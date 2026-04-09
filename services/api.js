// services/api.js
// API 基础配置 - 开发环境使用本地服务，生产环境请修改为实际域名
const BASE_URL = 'http://localhost:8000'

/**
 * 发送聊天消息到 AI 服务
 * @param {string} message - 用户消息
 * @param {Array} history - 对话历史（可选）
 * @returns {Promise} 返回 AI 响应
 */
function sendChatMessage(message, history = []) {
  return new Promise((resolve, reject) => {
    wx.request({
      url: `${BASE_URL}/api/chat`,
      method: 'POST',
      header: {
        'content-type': 'application/json'
      },
      data: {
        message: message,
        history: history
      },
      success: (res) => {
        if (res.statusCode === 200) {
          resolve(res.data)
        } else {
          reject(new Error(`请求失败: ${res.statusCode}`))
        }
      },
      fail: (err) => {
        reject(err)
      }
    })
  })
}

/**
 * 流式聊天（如果服务器支持 SSE）
 * @param {string} message - 用户消息
 * @param {Function} onMessage - 接收消息的回调函数
 */
function sendChatStream(message, onMessage) {
  // TODO: 如果服务器支持流式响应，可以使用 wx.connectSocket 实现
  return sendChatMessage(message).then(onMessage)
}

module.exports = {
  sendChatMessage,
  sendChatStream,
  BASE_URL
}
