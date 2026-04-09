// services/ai_service.js
/**
 * AI 对话服务
 * 使用云函数调用 AI 接口
 * 支持自动重试和友好的错误处理
 */

// 🔄 重试配置
const RETRY_CONFIG = {
  maxRetries: 2,              // 最大重试次数
  retryDelay: 1000,           // 初始重试延迟（毫秒）
  maxRetryDelay: 5000,        // 最大重试延迟
  retryableErrors: [          // 可重试的错误类型
    'timeout',
    'ECONNABORTED',
    'network',
    'ENOTFOUND',
    'ETIMEDOUT',
    'AI_TIMEOUT',
    'API_ERROR'
  ]
}

// 💝 友好的占位回复（当AI失败时使用）
const FALLBACK_REPLIES = [
  "嗯...让我想想该怎么回答~",
  "这个问题有点深奥，我需要再思考一下...",
  "抱歉，我刚才走神了，能再说一遍吗？",
  "有时候我也会想不出合适的话，希望你能理解~",
  "我还在学习中，这个问题对我来说有点难呢...",
  "天气这么好，要不要聊点轻松的话题？",
  "你愿意告诉我更多关于你的想法吗？",
  "我想更认真地回答你，但可能需要一点时间..."
]

/**
 * 获取一个随机的友好占位回复
 */
function getRandomFallbackReply() {
  return FALLBACK_REPLIES[Math.floor(Math.random() * FALLBACK_REPLIES.length)]
}

/**
 * 延迟函数（用于重试间隔）
 */
function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

/**
 * 判断错误是否可以重试
 */
function isRetryableError(error) {
  const errorMessage = error.message || error.errMsg || ''

  for (const retryableError of RETRY_CONFIG.retryableErrors) {
    if (errorMessage.includes(retryableError)) {
      return true
    }
  }

  // 检查错误码
  if (error.errCode === -504003 || error.errCode === -504001) {
    return true
  }

  return false
}

/**
 * 发送消息到 AI（带重试逻辑）
 * @param {string} message - 用户发送的消息
 * @param {Array} history - 历史对话记录，格式：[{ role: 'user'|'assistant', content: string }]
 * @param {Object} options - 额外配置
 * @returns {Promise<string>} AI 的回复内容
 */
async function sendMessageToAI(message, history = [], options = {}) {
  console.log('🤖 [AI服务] 准备调用 AI，消息长度:', message.length)

  let lastError = null
  let attemptCount = 0

  // 🔄 重试循环
  for (let attempt = 0; attempt <= RETRY_CONFIG.maxRetries; attempt++) {
    attemptCount = attempt + 1

    if (attempt > 0) {
      const retryDelay = Math.min(
        RETRY_CONFIG.retryDelay * Math.pow(2, attempt - 1),
        RETRY_CONFIG.maxRetryDelay
      )
      console.log(`🔄 [AI服务] 第 ${attempt} 次重试，等待 ${retryDelay}ms...`)
      await delay(retryDelay)
    }

    try {
      console.log(`🤖 [AI服务] 第 ${attemptCount} 次尝试调用云函数...`)

      // 调用云函数
      const res = await wx.cloud.callFunction({
        name: 'chatAI',
        data: {
          message,
          history,
          ...options
        },
        timeout: 60000  // 60 秒超时
      })

      console.log('✅ [AI服务] 云函数返回成功:', res)

      // 根据云函数返回结构提取回复内容
      if (res.result && res.result.reply) {
        console.log(`✅ [AI服务] AI 回复成功，长度: ${res.result.reply.length}，尝试次数: ${attemptCount}`)
        return res.result.reply
      }

      console.warn('⚠️ [AI服务] 云函数返回格式异常')

      // 返回格式异常时的友好回复
      if (attempt < RETRY_CONFIG.maxRetries) {
        console.log('🔄 [AI服务] 返回格式异常，准备重试...')
        continue
      }

      return getRandomFallbackReply()

    } catch (error) {
      lastError = error
      console.error(`❌ [AI服务] 第 ${attemptCount} 次尝试失败:`, error)

      // 判断是否可以重试
      if (attempt < RETRY_CONFIG.maxRetries && isRetryableError(error)) {
        console.log('🔄 [AI服务] 错误可重试，准备重试...')
        continue
      }

      // 最后一次尝试或不可重试的错误
      if (attempt >= RETRY_CONFIG.maxRetries) {
        console.error('❌ [AI服务] 已达到最大重试次数，放弃重试')
        return getRandomFallbackReply()
      }

      // 不可重试的错误，直接抛出
      throw error
    }
  }

  // 理论上不会到达这里，但作为最后的安全网
  console.error('❌ [AI服务] 未知错误，返回占位回复')
  return getRandomFallbackReply()
}

module.exports = {
  sendMessageToAI,
  getRandomFallbackReply
}
