// cloudfunctions/reportPost/index.js
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

const db = cloud.database()

exports.main = async (event, context) => {
  const { postId, reason } = event

  // 参数校验
  if (!postId || !reason) {
    return {
      success: false,
      errorMsg: '参数不完整'
    }
  }

  try {
    // 获取当前用户信息
    const wxContext = cloud.getWXContext()
    const openid = wxContext.OPENID

    if (!openid) {
      return {
        success: false,
        errorMsg: '获取用户信息失败'
      }
    }

    // 验证帖子是否存在
    const postRes = await db.collection('island_posts').doc(postId).get()
    if (!postRes.data) {
      return {
        success: false,
        errorMsg: '帖子不存在'
      }
    }

    // 生成举报者昵称
    const reporterNickname = `岛友${openid.slice(-6)}`

    // 添加举报记录到 reports 集合
    await db.collection('reports').add({
      data: {
        postId: postId,
        postContent: postRes.data.content || '', // 保存帖子内容快照
        reporterOpenid: openid,
        reporterNickname: reporterNickname,
        reason: reason,
        reportTime: new Date(),
        status: 'pending' // 待处理状态
      }
    })

    return {
      success: true,
      data: {
        message: '举报已提交，感谢监督'
      }
    }
  } catch (error) {
    console.error('举报操作失败:', error)
    return {
      success: false,
      errorMsg: error.errMsg || '举报失败'
    }
  }
}
