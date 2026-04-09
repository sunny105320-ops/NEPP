// 云函数入口文件 - 内容安全检查
const cloud = require('wx-server-sdk')

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

/**
 * 检查文本内容是否包含敏感信息
 * 使用微信内容安全 API
 */
exports.main = async (event, context) => {
  const { content } = event

  console.log('🛡️ [内容安全检查] 开始检查内容，长度:', content.length)

  try {
    // 调用微信内容安全 API
    const result = await cloud.openapi.security.msgSecCheck({
      content: content
    })

    console.log('✅ [内容安全检查] 检查完成:', result)

    // result.errCode === 0 表示内容安全
    // result.errCode === 87014 表示内容违规
    if (result.errCode === 0) {
      return {
        risk: false,
        message: '内容安全'
      }
    } else if (result.errCode === 87014) {
      console.warn('⚠️ [内容安全检查] 检测到违规内容')
      return {
        risk: true,
        message: '内容包含敏感信息'
      }
    } else {
      console.error('❌ [内容安全检查] 检查失败，错误码:', result.errCode)
      // 检查失败时不阻止发送
      return {
        risk: false,
        message: '检查失败，放行'
      }
    }
  } catch (err) {
    console.error('❌ [内容安全检查] 异常:', err)
    // 检查异常时不阻止发送
    return {
      risk: false,
      message: '检查异常，放行'
    }
  }
}
