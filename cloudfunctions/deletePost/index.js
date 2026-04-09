// cloudfunctions/deletePost/index.js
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
    // 获取当前用户信息
    const wxContext = cloud.getWXContext()
    const requesterOpenid = wxContext.OPENID

    if (!requesterOpenid) {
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

    // 安全校验：在云端再次验证请求者是否为帖子创建者
    if (post._openid !== requesterOpenid) {
      return {
        success: false,
        errorMsg: '无权限删除此帖子'
      }
    }

    // 收集需要删除的云存储图片
    const imagesToDelete = []

    // 收集帖子中的图片
    if (post.images && Array.isArray(post.images)) {
      imagesToDelete.push(...post.images)
    }

    // 收集回复中的图片
    if (post.replies && Array.isArray(post.replies)) {
      post.replies.forEach(reply => {
        if (reply.images && Array.isArray(reply.images)) {
          imagesToDelete.push(...reply.images)
        }
      })
    }

    // 删除云存储中的图片
    if (imagesToDelete.length > 0) {
      const deletePromises = imagesToDelete.map(fileId => {
        return new Promise((resolve) => {
          cloud.deleteFile({
            fileList: [fileId]
          }).then(res => {
            if (res.fileList && res.fileList.length > 0) {
              if (res.fileList[0].status === 0) {
                console.log(`删除图片成功: ${fileId}`)
              } else {
                console.error(`删除图片失败: ${fileId}, code: ${res.fileList[0].status}`)
              }
            }
            resolve()
          }).catch(err => {
            console.error(`删除图片异常: ${fileId}`, err)
            resolve() // 继续执行，不因图片删除失败而中断
          })
        })
      })
      await Promise.all(deletePromises)
    }

    // 删除帖子记录
    await db.collection('island_posts').doc(postId).remove()

    return {
      success: true,
      data: {
        message: '帖子已删除'
      }
    }
  } catch (error) {
    console.error('删除帖子失败:', error)
    return {
      success: false,
      errorMsg: error.errMsg || '删除失败'
    }
  }
}