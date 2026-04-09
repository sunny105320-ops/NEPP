// pages/chat/chat.js
// 引入 AI 服务
const aiService = require('../../services/ai_service.js')

Page({
  data: {
    // 消息列表：[{id, role: 'user'|'ai', content, timestamp}]
    messages: [],
    inputValue: '',
    isLoading: false,
    // 当前滚动到的消息ID
    scrollIntoView: '',
    // 键盘高度
    keyboardHeight: 0,
    // 会话相关
    sessionId: null,
    sessionTitle: ''
  },

  onLoad(options) {
    // 接收 sessionId 参数
    const { sessionId } = options
    if (sessionId) {
      this.setData({ sessionId })
      this.loadSessionHistory()
    } else {
      // 无 sessionId 时，使用默认欢迎消息
      this.setData({
        messages: [{
          id: Date.now(),
          role: 'ai',
          content: '你好，我是听风者。有什么想说的，我在这里倾听~',
          timestamp: Date.now()
        }]
      })
    }
  },

  /**
   * 发送消息
   */
  async handleSend() {
    const message = this.data.inputValue.trim()
    if (!message || this.data.isLoading) {
      return
    }

    // 🛡️ 敏感词检查（微信内容安全检测）
    try {
      console.log('🛡️ [对话详情] 开始内容安全检查...')
      const checkResult = await wx.cloud.callFunction({
        name: 'checkContent',
        data: {
          content: message
        }
      })

      if (checkResult.result && checkResult.result.risk) {
        console.warn('⚠️ [对话详情] 内容安全检查未通过')
        // 添加 AI 友好提示
        const warningMessage = {
          id: Date.now(),
          role: 'ai',
          content: '这个话题有点严肃，我不知道该怎么接了，我们要不换个轻松的话题？',
          timestamp: Date.now()
        }
        this.setData({
          messages: [...this.data.messages, warningMessage],
          inputValue: '',
          scrollIntoView: 'msg-' + warningMessage.id
        })
        return
      }
      console.log('✅ [对话详情] 内容安全检查通过')
    } catch (err) {
      // 安全检查失败时不阻止发送，只记录日志
      console.warn('⚠️ [对话详情] 内容安全检查失败，跳过检查:', err)
    }

    // 添加用户消息
    const userMessage = {
      id: Date.now(),
      role: 'user',
      content: message,
      timestamp: Date.now()
    }

    this.setData({
      messages: [...this.data.messages, userMessage],
      inputValue: '',
      isLoading: true,
      scrollIntoView: 'msg-' + userMessage.id
    })

    // 首次发送时创建会话
    if (!this.data.sessionId) {
      console.log('✅ [对话详情] 首次发送，准备创建会话')
      await this.createSession(message)
    }

    // 保存用户消息到数据库
    await this.saveMessage(userMessage)

    // 调用 AI 服务获取回复
    try {
      const reply = await this.getAIReply(message)
      const aiMessage = {
        id: Date.now(),
        role: 'ai',
        content: reply,
        timestamp: Date.now()
      }

      this.setData({
        messages: [...this.data.messages, aiMessage],
        isLoading: false,
        scrollIntoView: 'msg-' + aiMessage.id
      })

      // 保存 AI 消息到数据库
      await this.saveMessage(aiMessage)

    } catch (error) {
      console.error('❌ [对话详情] AI 回复失败:', error)

      // 调用失败时显示友好的错误消息（AI服务已经返回了友好回复）
      // 如果错误中有消息，使用它；否则使用通用友好消息
      let friendlyContent = error.message || '抱歉，我暂时无法回复。能稍后再试吗？'

      // 如果是网络错误，使用更友好的提示
      if (error.message && error.message.includes('网络')) {
        friendlyContent = '网络好像有点问题，我能再试一次吗？'
      }

      const errorMessage = {
        id: Date.now(),
        role: 'ai',
        content: friendlyContent,
        timestamp: Date.now()
      }

      this.setData({
        messages: [...this.data.messages, errorMessage],
        isLoading: false,
        scrollIntoView: 'msg-' + errorMessage.id
      })

      console.log('💝 [对话详情] 已显示友好错误消息:', friendlyContent)
    }
  },

  /**
   * 获取 AI 回复
   * 调用 ai_service 中的 sendMessageToAI 方法
   */
  async getAIReply(userMessage) {
    // 获取历史消息（最近10条）
    const history = this.data.messages
      .slice(-10)
      .map(msg => ({
        role: msg.role === 'ai' ? 'assistant' : 'user',
        content: msg.content
      }))

    // 调用 AI 服务
    return await aiService.sendMessageToAI(userMessage, history)
  },

  /**
   * 输入框变化
   */
  handleInput(e) {
    this.setData({
      inputValue: e.detail.value
    })
  },

  /**
   * 输入框获得焦点 - 键盘弹出
   */
  handleInputFocus(e) {
    const keyboardHeight = e.detail.height || 0
    this.setData({
      keyboardHeight: keyboardHeight
    })
  },

  /**
   * 输入框失去焦点 - 键盘收起
   */
  handleInputBlur() {
    this.setData({
      keyboardHeight: 0
    })
  },

  /**
   * 清空对话
   */
  handleClear() {
    if (this.data.sessionId) {
      // 有会话时，删除会话
      wx.showModal({
        title: '确认删除',
        content: '删除当前会话后将无法恢复',
        confirmText: '删除',
        confirmColor: '#FF6B6B',
        success: (res) => {
          if (res.confirm) {
            this.deleteCurrentSession()
          }
        }
      })
    } else {
      // 未创建会话时，仅清空界面
      wx.showModal({
        title: '确认清空',
        content: '确定要清空对话吗？',
        success: (res) => {
          if (res.confirm) {
            this.setData({
              messages: [{
                id: Date.now(),
                role: 'ai',
                content: '你好，我是听风者。有什么想说的，我在这里倾听~',
                timestamp: Date.now()
              }]
            })
          }
        }
      })
    }
  },

  /**
   * 加载会话历史
   */
  async loadSessionHistory() {
    if (!this.data.sessionId) return

    wx.showLoading({ title: '加载中...' })

    try {
      const res = await wx.cloud.callFunction({
        name: 'chatSession',
        data: {
          action: 'getSessionMessages',
          sessionId: this.data.sessionId,
          limit: 100
        }
      })

      const messages = res.result.messages || []
      // 转换数据格式以适配现有UI
      const formattedMessages = messages.map(msg => ({
        id: msg._id,
        role: msg.role,
        content: msg.content,
        timestamp: msg.createTime ? new Date(msg.createTime).getTime() : Date.now()
      }))

      // 从第一条用户消息提取会话标题
      const firstUserMsg = messages.find(m => m.role === 'user')
      const title = firstUserMsg
        ? (firstUserMsg.content || '').substring(0, 15)
        : '对话'

      this.setData({
        messages: formattedMessages,
        sessionTitle: title
      })

      // 滚动到底部
      this.scrollToBottom()

    } catch (err) {
      console.error('❌ [对话详情] 加载历史失败:', err)
      wx.showToast({ title: '加载失败', icon: 'none' })
    } finally {
      wx.hideLoading()
    }
  },

  /**
   * 创建新会话
   */
  async createSession(firstMessage) {
    try {
      console.log('✅ [对话详情] ===== 开始创建新会话 =====')
      console.log('✅ [对话详情] 首条消息:', firstMessage)

      const res = await wx.cloud.callFunction({
        name: 'chatSession',
        data: {
          action: 'createSession',
          title: firstMessage.substring(0, 15),
          firstMessage: firstMessage
        }
      })

      console.log('✅ [对话详情] 云函数返回:', res.result)

      if (!res.result || !res.result.sessionId) {
        console.error('❌ [对话详情] 云函数返回无效！res.result =', res.result)
        wx.showModal({
          title: '会话创建失败',
          content: '云函数返回数据异常',
          showCancel: false
        })
        return
      }

      this.setData({
        sessionId: res.result.sessionId,
        sessionTitle: firstMessage.substring(0, 15)
      })

      console.log('✅ [对话详情] 会话创建成功！sessionId:', res.result.sessionId)
      console.log('✅ [对话详情] ===== 会话创建结束 =====')

    } catch (err) {
      console.error('❌ [对话详情] 创建会话失败:', err)
      wx.showModal({
        title: '会话创建失败',
        content: err.errMsg || err.message,
        showCancel: false
      })
    }
  },

  /**
   * 保存消息到数据库
   */
  async saveMessage(messageObj) {
    if (!this.data.sessionId) {
      console.log('⚠️ [对话详情] 未找到 sessionId，跳过保存')
      return
    }

    try {
      await wx.cloud.callFunction({
        name: 'chatSession',
        data: {
          action: 'saveMessage',
          sessionId: this.data.sessionId,
          role: messageObj.role,
          content: messageObj.content,
          type: 'text',
          createTime: messageObj.timestamp
        }
      })

      console.log('✅ [对话详情] 消息保存成功')

    } catch (err) {
      console.error('❌ [对话详情] 保存消息失败:', err)
    }
  },

  /**
   * 删除当前会话
   */
  async deleteCurrentSession() {
    wx.showLoading({ title: '删除中...' })

    try {
      await wx.cloud.callFunction({
        name: 'chatSession',
        data: {
          action: 'deleteSession',
          sessionId: this.data.sessionId
        }
      })

      wx.showToast({ title: '已删除', icon: 'success' })

      // 返回会话列表
      setTimeout(() => {
        wx.navigateBack()
      }, 1500)

    } catch (err) {
      console.error('❌ [对话详情] 删除失败:', err)
      wx.showToast({ title: '删除失败', icon: 'none' })
    } finally {
      wx.hideLoading()
    }
  },

  /**
   * 滚动到底部
   */
  scrollToBottom() {
    const lastMsg = this.data.messages[this.data.messages.length - 1]
    if (lastMsg) {
      this.setData({ scrollIntoView: 'msg-' + lastMsg.id })
    }
  },

  /**
   * 返回会话列表
   */
  onBackToList() {
    wx.navigateBack()
  }
})
