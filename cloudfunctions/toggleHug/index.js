// cloudfunctions/toggleHug/index.js
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

const db = cloud.database()
const _ = db.command

exports.main = async (event, context) => {
  const { postId } = event

  // 参数校验
  if (!postId) {
    return {
      success: false,
      errorMsg: '帖子 ID 不能为空'
    }
  }

  try {
    // 获取当前用户的 OPENID
    const wxContext = cloud.getWXContext()
    const openid = wxContext.OPENID

    if (!openid) {
      return {
        success: false,
        errorMsg: '获取用户信息失败'
      }
    }

    // 查询帖子数据
    const postRes = await db.collection('island_posts').doc(postId).get()
    if (!postRes.data) {
      return {
        success: false,
        errorMsg: '帖子不存在'
      }
    }

    const post = postRes.data
    const huggedBy = post.huggedBy || []
    const isOpenidHugged = huggedBy.includes(openid)

    let updateResult = {
      isHugged: false,
      hugsCount: post.hugsCount || 0
    }

    if (isOpenidHugged) {
      // 取消点赞：从数组中移除 OPENID，减少计数
      await db.collection('island_posts').doc(postId).update({
        data: {
          huggedBy: _.pull(openid),
          hugsCount: _.inc(-1)
        }
      })
      updateResult.isHugged = false
      updateResult.hugsCount = Math.max((post.hugsCount || 0) - 1, 0)
    } else {
      // 点赞：将 OPENID 加入数组，增加计数
      await db.collection('island_posts').doc(postId).update({
        data: {
          huggedBy: _.addToSet(openid),
          hugsCount: _.inc(1)
        }
      })
      updateResult.isHugged = true
      updateResult.hugsCount = (post.hugsCount || 0) + 1

      // 如果是点赞且不是自己给自己的帖子点赞，创建通知
      if (post._openid !== openid) {
        try {
          // 获取当前用户信息
          const userRes = await db.collection('users')
            .where({ _openid: openid })
            .get()

          const senderInfo = userRes.data && userRes.data[0] ? {
            avatarUrl: userRes.data[0].avatarUrl || '',
            nickname: userRes.data[0].nickName || userRes.data[0].nickname || '心屿岛民'
          } : {
            avatarUrl: '',
            nickname: '心屿岛民'
          }

          // 创建通知
          await db.collection('notifications').add({
            data: {
              receiverOpenId: post._openid,
              senderOpenId: openid,
              senderInfo: senderInfo,
              type: 'like',
              targetId: postId,
              content: '',
              isRead: false,
              createTime: new Date()
            }
          })
        } catch (notifyError) {
          console.error('创建通知失败:', notifyError)
          // 不影响主流程，静默失败
        }
      }
    }

    return {
      success: true,
      data: updateResult
    }
  } catch (error) {
    console.error('点赞操作失败:', error)
    return {
      success: false,
      errorMsg: error.errMsg || '操作失败'
    }
  }
}
