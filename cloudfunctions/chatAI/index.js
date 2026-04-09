// 云函数入口文件
const cloud = require('wx-server-sdk')
const axios = require('axios')

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

// 💝 友好的错误回复（当AI调用失败时使用）
const FRIENDLY_ERRORS = {
  API_TIMEOUT: [
    "哎呀，这个问题让我想得太久，头都晕了~ 我们换个话题吧？",
    "抱歉，我思考得太入神了，忘记回复你啦...",
    "这个问题有点复杂，我需要再想想~"
  ],
  NETWORK_ERROR: [
    "网络有点卡，我好像听不太清楚你的话...",
    "信号不太好，能再说一遍吗？",
    "抱歉，我刚才走神了，你能再重复一遍吗？"
  ],
  API_ERROR: [
    "我还在学习中，这个问题对我来说有点难呢...",
    "有时候我也会想不出合适的话，希望你能理解~",
    "这个问题让我有点困惑，我们要不聊聊别的？"
  ],
  RATE_LIMIT: [
    "我说得太快有点累了，让我歇一会儿好吗？",
    "抱歉，我需要一点时间整理思绪...",
    "聊得太开心，我需要深呼吸一下~"
  ],
  API_KEY_MISSING: [
    "服务配置有点问题，请联系开发者哦~"
  ],
  DEFAULT: [
    "嗯...让我想想该怎么回答~",
    "这个问题有点深奥，我需要再思考一下...",
    "抱歉，我刚才走神了，能再说一遍吗？"
  ]
}

/**
 * 获取随机友好错误回复
 */
function getRandomFriendlyReply(errorType) {
  const messages = FRIENDLY_ERRORS[errorType] || FRIENDLY_ERRORS.DEFAULT
  return messages[Math.floor(Math.random() * messages.length)]
}

// 智谱GLM API配置
const GLM_CONFIG = {
  // API地址
  baseURL: 'https://open.bigmodel.cn/api/paas/v4/chat/completions',
  // 模型选择
  // GLM-4-Flash: 免费版，速度快
  // GLM-4: 标准版，质量高
  // GLM-4-Plus: 增强版，能力最强
  model: 'glm-4-flash',
  // API密钥（请在云开发环境变量中配置，名称为 ZHIPU_API_KEY）
  apiKey: process.env.ZHIPU_API_KEY || ''
}

/**
 * 调用智谱GLM API
 * @param {string} message - 用户消息
 * @param {Array} history - 历史对话
 * @returns {Promise<string>} AI回复
 */
async function callGLMAPI(message, history = []) {
  if (!GLM_CONFIG.apiKey) {
    throw new Error('智谱API密钥未配置，请在云开发环境变量中设置 ZHIPU_API_KEY')
  }

  // 构建消息列表
  const messages = [
    {
      role: 'system',
      content: '你是一位温暖、善解人意的情绪陪伴助手。你的名字叫"小屿"。请用温柔、关怀的语气与用户交流，多倾听、少说教，给予情感支持和鼓励。回复要简洁自然，像朋友聊天一样。'
    },
    ...history.map(msg => ({
      role: msg.role === 'ai' ? 'assistant' : 'user',
      content: msg.content
    })),
    {
      role: 'user',
      content: message
    }
  ]

  try {
    console.log('🤖 [云函数] 开始调用智谱 API，模型:', GLM_CONFIG.model)
    console.log('🤖 [云函数] 消息数量:', messages.length)

    const response = await axios.post(
      GLM_CONFIG.baseURL,
      {
        model: GLM_CONFIG.model,
        messages: messages,
        temperature: 0.8,
        top_p: 0.7,
        max_tokens: 500
      },
      {
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${GLM_CONFIG.apiKey}`
        },
        timeout: 55000  // 设置 55 秒超时，略小于云函数的 60 秒
      }
    )

    console.log('✅ [云函数] 智谱 API 调用成功')

    if (response.data && response.data.choices && response.data.choices[0]) {
      const reply = response.data.choices[0].message.content.trim()
      console.log('✅ [云函数] AI 回复生成成功，长度:', reply.length)
      return reply
    }

    throw new Error('API返回格式异常')
  } catch (error) {
    console.error('❌ [云函数] 智谱API调用失败:', error.message)
    console.error('❌ [云函数] 错误详情:', JSON.stringify({
      code: error.code,
      message: error.message,
      response: error.response?.data
    }))

    // 区分不同类型的错误
    if (error.code === 'ECONNABORTED' || error.message.includes('timeout')) {
      console.error('❌ [云函数] API 请求超时')
      throw new Error('API_TIMEOUT')
    }

    if (error.code === 'ENOTFOUND' || error.code === 'ECONNREFUSED') {
      console.error('❌ [云函数] 网络连接失败')
      throw new Error('NETWORK_ERROR')
    }

    if (error.response?.status === 429) {
      console.error('❌ [云函数] API 调用频率限制')
      throw new Error('RATE_LIMIT')
    }

    if (error.response?.status >= 500) {
      console.error('❌ [云函数] API 服务器错误')
      throw new Error('API_ERROR')
    }

    throw error
  }
}

// 云函数入口函数
exports.main = async (event, context) => {
  const { message, history = [] } = event

  console.log('🚀 [云函数入口] chatAI 云函数被调用')
  console.log('🚀 [云函数入口] 用户消息长度:', message.length)
  console.log('🚀 [云函数入口] 历史消息数量:', history.length)

  try {
    // 调用智谱GLM API
    const reply = await callGLMAPI(message, history)

    console.log('✅ [云函数入口] AI 服务调用成功')
    return {
      reply: reply,
      success: true
    }
  } catch (error) {
    console.error('❌ [云函数入口] AI服务异常:', error.message)

    // 根据错误类型返回不同的友好提示
    let friendlyMessage
    let errorType = 'DEFAULT'

    if (error.message === 'API_TIMEOUT') {
      errorType = 'API_TIMEOUT'
    } else if (error.message === 'NETWORK_ERROR') {
      errorType = 'NETWORK_ERROR'
    } else if (error.message === 'RATE_LIMIT') {
      errorType = 'RATE_LIMIT'
    } else if (error.message === 'API_ERROR') {
      errorType = 'API_ERROR'
    } else if (error.message.includes('API密钥未配置')) {
      errorType = 'API_KEY_MISSING'
    }

    // 获取随机友好回复
    friendlyMessage = getRandomFriendlyReply(errorType)

    console.log('💝 [云函数入口] 返回友好错误:', errorType, '→', friendlyMessage)

    return {
      reply: friendlyMessage,
      success: false,
      error: error.message,
      errorType: errorType
    }
  }
}
