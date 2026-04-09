// services/comment_service.js
/**
 * 评论服务
 * 封装云数据库评论的 CRUD 操作
 * 支持嵌套评论、点赞切换、递归删除
 */

const db = wx.cloud.database()
const commentsCollection = db.collection('comments')
const _ = db.command

/**
 * 获取帖子的所有评论（平级列表）
 * @param {string} postId - 帖子 ID
 * @returns {Promise<Array>} 评论列表
 */
async function getComments(postId) {
  try {
    const res = await commentsCollection
      .where({
        postId: postId,
        isDeleted: false
      })
      .orderBy('createdAt', 'desc')
      .limit(100)
      .get()

    return res.data
  } catch (error) {
    console.error('获取评论失败:', error)
    throw error
  }
}

/**
 * 获取评论树（按楼层分组，扁平结构）
 * @param {string} postId - 帖子ID
 * @param {string} openid - 当前用户openid（用于判断点赞状态）
 * @returns {Promise<Array>} 楼层列表 [{ rootComment, replies: [...] }]
 */
async function getCommentsTree(postId, openid) {
  try {
    // 查询所有未删除的评论
    const allRes = await commentsCollection
      .where({
        postId: postId,
        isDeleted: false
      })
      .orderBy('createdAt', 'asc')
      .limit(500) // 增加限制以支持更多评论
      .get()

    const allComments = allRes.data || []

    // 为每条评论标记点赞状态
    allComments.forEach(comment => {
      comment.liked = openid && comment.likedBy && comment.likedBy.includes(openid)
    })

    // 分离顶级评论和子评论
    const rootComments = [] // 顶级评论（楼层主）
    const replyMap = {} // 按 rootCommentId 分组的回复

    allComments.forEach(comment => {
      if (!comment.parentCommentId) {
        // 顶级评论（楼层主）
        rootComments.push(comment)
        replyMap[comment._id] = [] // ✅ 初始化为空数组，不包含楼层主本身
      } else {
        // 子评论，根据 rootCommentId 分组
        const rootId = comment.rootCommentId
        if (rootId) {
          if (!replyMap[rootId]) {
            replyMap[rootId] = []
          }
          replyMap[rootId].push(comment)
        }
      }
    })

    // 构建被回复者信息映射
    const commentInfoMap = {}
    allComments.forEach(comment => {
      commentInfoMap[comment._id] = {
        _id: comment._id,
        nickname: comment.authorInfo?.nickName || comment.authorInfo?.nickname || comment.authorNickname || '匿名岛友',
        avatarUrl: comment.authorInfo?.avatarUrl || ''
      }
    })

    // 为每个楼层构建回复列表（包含被回复者信息）
    const floors = []

    for (const rootComment of rootComments) {
      const replies = replyMap[rootComment._id] || []

      // 为每条回复添加被回复者信息
      const enrichedReplies = replies.map(reply => {
        let replyToInfo = null

        // 如果是回复（不是楼层主），查找被回复者信息
        if (reply.parentCommentId && commentInfoMap[reply.parentCommentId]) {
          replyToInfo = commentInfoMap[reply.parentCommentId]
        }

        return {
          ...reply,
          replyToInfo: replyToInfo
        }
      })

      floors.push({
        rootComment: {
          ...rootComment,
          replyToInfo: null // 楼层主没有被回复者
        },
        replies: enrichedReplies
      })
    }

    // 按楼层主的创建时间排序
    floors.sort((a, b) => {
      const timeA = a.rootComment.createdAt ? new Date(a.rootComment.createdAt).getTime() : 0
      const timeB = b.rootComment.createdAt ? new Date(b.rootComment.createdAt).getTime() : 0
      return timeA - timeA
    })

    return floors
  } catch (error) {
    console.error('获取评论树失败:', error)
    throw error
  }
}

/**
 * 获取指定评论的子评论
 * @param {string} parentCommentId - 父评论ID
 * @param {string} openid - 当前用户openid
 * @returns {Promise<Array>} 子评论列表
 */
async function getChildComments(parentCommentId, openid) {
  try {
    const res = await commentsCollection
      .where({
        parentCommentId: parentCommentId,
        isDeleted: false
      })
      .orderBy('createdAt', 'asc')
      .limit(50)
      .get()

    const comments = res.data || []
    // 标记点赞状态
    return comments.map(c => ({
      ...c,
      liked: openid && c.likedBy && c.likedBy.includes(openid)
    }))
  } catch (error) {
    console.error('获取子评论失败:', error)
    throw error
  }
}

/**
 * 添加评论（支持嵌套和图片）
 * @param {Object} data - { postId, content, images, parentCommentId, authorInfo, authorOpenid }
 * @returns {Promise<Object>} 创建的评论对象
 */
async function addComment(data) {
  try {
    const openid = data.authorOpenid

    // 获取用户信息（如果未提供）
    let authorInfo = data.authorInfo
    if (!authorInfo) {
      try {
        const userRes = await db.collection('users')
          .where({ _openid: openid })
          .get()

        if (userRes.data && userRes.data[0]) {
          authorInfo = {
            avatarUrl: userRes.data[0].avatarUrl || '',
            nickname: userRes.data[0].nickName || userRes.data[0].nickname || '心屿岛民'
          }
        } else {
          authorInfo = { avatarUrl: '', nickname: '心屿岛民' }
        }
      } catch (err) {
        console.error('获取用户信息失败:', err)
        authorInfo = { avatarUrl: '', nickname: '心屿岛民' }
      }
    }

    // 准备评论数据
    const commentData = {
      postId: data.postId,
      content: data.content || '',
      images: data.images || [],
      authorOpenid: openid,
      authorInfo: authorInfo,
      parentCommentId: data.parentCommentId || null,
      rootCommentId: null,
      likesCount: 0,
      likedBy: [],
      replyCount: 0,
      isDeleted: false,
      createdAt: new Date(),
      updatedAt: new Date()
    }

    // 如果是回复，获取父评论信息
    if (data.parentCommentId) {
      try {
        const parentRes = await commentsCollection.doc(data.parentCommentId).get()
        if (parentRes.data) {
          commentData.rootCommentId = parentRes.data.rootCommentId || parentRes.data._id

          // 更新父评论的 replyCount
          await commentsCollection.doc(data.parentCommentId).update({
            data: {
              replyCount: _.inc(1),
              updatedAt: new Date()
            }
          })
        }
      } catch (err) {
        console.error('获取父评论失败:', err)
        commentData.rootCommentId = null
      }
    }

    // 创建评论
    const res = await commentsCollection.add({ data: commentData })

    // 如果是顶级评论，设置 rootCommentId 为自己的 _id
    if (!data.parentCommentId) {
      await commentsCollection.doc(res._id).update({
        data: { rootCommentId: res._id }
      })
      commentData.rootCommentId = res._id
    }

    commentData._id = res._id
    commentData.liked = false

    // ✅ 使用云函数更新帖子的评论总数（避免权限问题）
    try {
      const updateRes = await wx.cloud.callFunction({
        name: 'updateCommentCount',
        data: {
          postId: data.postId,
          delta: 1
        }
      })

      if (updateRes.result.success) {
        console.log('✅ [评论服务] 帖子评论数已 +1')
      } else {
        console.error('❌ [评论服务] 云函数更新失败:', updateRes.result.errorMsg)
      }
    } catch (updateErr) {
      console.error('❌ [评论服务] 更新帖子评论数失败:', updateErr)
      // 不影响评论创建主流程，静默失败
    }

    // ✅ 创建通知逻辑
    try {
      let receiverOpenId = null
      let notificationType = 'comment'

      if (data.parentCommentId) {
        // 回复评论：通知被回复的评论作者
        try {
          const parentRes = await commentsCollection.doc(data.parentCommentId).get()
          if (parentRes.data && parentRes.data.authorOpenid !== openid) {
            receiverOpenId = parentRes.data.authorOpenid
            notificationType = 'reply'
          }
        } catch (err) {
          console.error('获取父评论作者失败:', err)
        }
      } else {
        // 顶级评论：通知帖主
        try {
          const postRes = await db.collection('island_posts').doc(data.postId).get()
          if (postRes.data && postRes.data._openid !== openid) {
            receiverOpenId = postRes.data._openid
          }
        } catch (err) {
          console.error('获取帖主失败:', err)
        }
      }

      // 创建通知（如果有接收者且不是自己）
      if (receiverOpenId) {
        await db.collection('notifications').add({
          data: {
            receiverOpenId: receiverOpenId,
            senderOpenId: openid,
            senderInfo: {
              avatarUrl: authorInfo.avatarUrl || '',
              nickname: authorInfo.nickName || authorInfo.nickname || '心屿岛民'
            },
            type: notificationType,
            targetId: data.postId,
            content: (data.content || '').substring(0, 50),
            isRead: false,
            createTime: new Date()
          }
        })
        console.log(`✅ [评论服务] ${notificationType === 'reply' ? '回复' : '评论'}通知已创建`)
      }
    } catch (notifyErr) {
      console.error('❌ [评论服务] 创建通知失败:', notifyErr)
      // 不影响评论创建主流程，静默失败
    }

    return commentData
  } catch (error) {
    console.error('添加评论失败:', error)
    throw error
  }
}

/**
 * 切换评论点赞状态
 * @param {string} commentId - 评论ID
 * @param {string} openid - 用户openid
 * @returns {Promise<Object>} { isLiked: boolean, likesCount: number }
 */
async function toggleCommentLike(commentId, openid) {
  try {
    if (!openid) {
      throw new Error('用户未登录')
    }

    // 获取评论当前状态
    const commentRes = await commentsCollection.doc(commentId).get()
    if (!commentRes.data) {
      throw new Error('评论不存在')
    }

    const comment = commentRes.data
    const likedBy = comment.likedBy || []
    const isLiked = likedBy.includes(openid)

    if (isLiked) {
      // 取消点赞
      await commentsCollection.doc(commentId).update({
        data: {
          likedBy: _.pull(openid),
          likesCount: _.inc(-1),
          updatedAt: new Date()
        }
      })
      return {
        isLiked: false,
        likesCount: Math.max(0, (comment.likesCount || 0) - 1)
      }
    } else {
      // 添加点赞
      await commentsCollection.doc(commentId).update({
        data: {
          likedBy: _.push(openid),
          likesCount: _.inc(1),
          updatedAt: new Date()
        }
      })
      return {
        isLiked: true,
        likesCount: (comment.likesCount || 0) + 1
      }
    }
  } catch (error) {
    console.error('切换点赞状态失败:', error)
    throw error
  }
}

/**
 * 递归删除评论（级联删除子评论）
 * @param {string} commentId - 评论ID
 * @param {string} openid - 用户openid（权限验证）
 * @returns {Promise<boolean>} 成功返回 true
 */
async function deleteCommentRecursive(commentId, openid) {
  try {
    // 获取评论信息验证权限
    const commentRes = await commentsCollection.doc(commentId).get()
    if (!commentRes.data) {
      throw new Error('评论不存在')
    }

    const comment = commentRes.data

    // 验证权限
    if (comment.authorOpenid !== openid) {
      throw new Error('无权限删除此评论')
    }

    // 递归查找所有子评论ID
    const allCommentIds = [commentId]

    async function findChildComments(parentId) {
      const res = await commentsCollection
        .where({
          parentCommentId: parentId,
          isDeleted: false
        })
        .field({ _id: true })
        .get()

      const children = res.data || []
      for (const child of children) {
        allCommentIds.push(child._id)
        await findChildComments(child._id) // 递归查找
      }
    }

    await findChildComments(commentId)

    // 批量软删除（逐个更新）
    for (const id of allCommentIds) {
      await commentsCollection.doc(id).update({
        data: {
          isDeleted: true,
          updatedAt: new Date()
        }
      })
    }

    // 更新父评论的 replyCount（如果有的话）
    if (comment.parentCommentId) {
      await commentsCollection.doc(comment.parentCommentId).update({
        data: {
          replyCount: _.inc(-(allCommentIds.length - 1)),
          updatedAt: new Date()
        }
      })
    }

    // ✅ 新增：更新帖子的评论总数（原子递减）
    try {
      await db.collection('island_posts').doc(comment.postId).update({
        data: {
          commentsCount: _.inc(-allCommentIds.length),
          updatedAt: new Date()
        }
      })
      console.log('✅ [评论服务] 帖子评论数已 -' + allCommentIds.length)
    } catch (updateErr) {
      console.error('❌ [评论服务] 更新帖子评论数失败:', updateErr)
      // 不影响评论删除主流程，静默失败
    }

    return true
  } catch (error) {
    console.error('删除评论失败:', error)
    throw error
  }
}

/**
 * 给评论点赞（保留兼容性）
 * @param {string} commentId - 评论 ID
 * @returns {Promise<boolean>} 成功返回 true
 */
async function likeComment(commentId) {
  try {
    const res = await commentsCollection.doc(commentId).get()
    if (!res.data) {
      throw new Error('评论不存在')
    }

    await commentsCollection.doc(commentId).update({
      data: {
        likesCount: _.inc(1),
        updatedAt: new Date()
      }
    })

    return true
  } catch (error) {
    console.error('点赞失败:', error)
    throw error
  }
}

/**
 * 取消评论点赞（保留兼容性）
 * @param {string} commentId - 评论 ID
 * @returns {Promise<boolean>} 成功返回 true
 */
async function unlikeComment(commentId) {
  try {
    const res = await commentsCollection.doc(commentId).get()
    if (!res.data) {
      throw new Error('评论不存在')
    }

    await commentsCollection.doc(commentId).update({
      data: {
        likesCount: _.inc(-1),
        updatedAt: new Date()
      }
    })

    return true
  } catch (error) {
    console.error('取消点赞失败:', error)
    throw error
  }
}

/**
 * 删除评论（软删除，保留兼容性）
 * @param {string} commentId - 评论 ID
 * @returns {Promise<boolean>} 成功返回 true
 */
async function deleteComment(commentId) {
  try {
    await commentsCollection.doc(commentId).update({
      data: {
        isDeleted: true,
        updatedAt: new Date()
      }
    })
    return true
  } catch (error) {
    console.error('删除评论失败:', error)
    throw error
  }
}

module.exports = {
  getComments,
  getCommentsTree,
  getChildComments,
  addComment,
  toggleCommentLike,
  deleteCommentRecursive,
  likeComment,
  unlikeComment,
  deleteComment
}
