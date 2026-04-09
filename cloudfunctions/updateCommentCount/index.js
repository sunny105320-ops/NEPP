// cloudfunctions/updateCommentCount/index.js
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

const db = cloud.database()
const _ = db.command

exports.main = async (event) => {
  const { postId, delta = 1 } = event

  if (!postId) {
    return {
      success: false,
      errorMsg: 'postId 不能为空'
    }
  }

  try {
    const result = await db.collection('island_posts')
      .doc(postId)
      .update({
        data: {
          commentsCount: _.inc(delta),
          updatedAt: new Date()
        }
      })

    console.log(`✅ 帖子 ${postId} 评论数已 ${delta > 0 ? '+' : ''}${delta}`)

    return {
      success: true,
      data: {
        updated: result.stats?.updated || 0
      }
    }
  } catch (error) {
    console.error('❌ 更新评论数失败:', error)
    return {
      success: false,
      errorMsg: error.errMsg || '更新失败'
    }
  }
}
