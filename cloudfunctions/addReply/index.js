// cloudfunctions/addReply/index.js
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

const db = cloud.database()

exports.main = async (event, context) => {
  const { postId, reply } = event

  // 参数校验
  if (!postId || !reply) {
    return {
      success: false,
      errorMsg: '参数不完整'
    }
  }

  // 允许纯图片回复（content可以为空）
  if (!reply.content && (!reply.images || reply.images.length === 0)) {
    return {
      success: false,
      errorMsg: '回复内容不能为空'
    }
  }

  try {
    // 获取微信上下文（用于获取调用者的 openid）
    const wxContext = cloud.getWXContext()

    // 构造完整的回复对象
    const fullReply = {
      content: reply.content || '',
      images: reply.images || [],
      authorOpenid: wxContext.OPENID,
      authorNickname: reply.authorNickname || '匿名岛友',
      createTime: reply.createTime || new Date(),
      likesCount: 0,
      isAnonymous: reply.isAnonymous !== undefined ? reply.isAnonymous : true
    }

    // 使用云函数的 admin 权限更新帖子
    const res = await db.collection('island_posts').doc(postId).update({
      data: {
        replies: db.command.push(fullReply)
      }
    })

    // 创建评论通知
    try {
      // 获取帖子信息以获取作者OpenID
      const postRes = await db.collection('island_posts').doc(postId).get()
      const targetPost = postRes.data

      // 如果帖子存在且不是自己评论自己的帖子，创建通知
      if (targetPost && targetPost._openid !== wxContext.OPENID) {
        // 获取当前用户信息
        const userRes = await db.collection('users')
          .where({ _openid: wxContext.OPENID })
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
            receiverOpenId: targetPost._openid,
            senderOpenId: wxContext.OPENID,
            senderInfo: senderInfo,
            type: 'comment',
            targetId: postId,
            content: fullReply.content.substring(0, 50), // 只保存前50个字符
            isRead: false,
            createTime: new Date()
          }
        })
      }
    } catch (notifyError) {
      console.error('创建通知失败:', notifyError)
    }

    return {
      success: true,
      data: fullReply,
      updatedAt: new Date()
    }
  } catch (error) {
    console.error('添加回复失败:', error)
    return {
      success: false,
      errorMsg: error.errMsg || '添加回复失败'
    }
  }
}
