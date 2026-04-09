// pages/chat-list/list.js
Page({
  data: {
    sessions: [],
    isLoading: false
  },

  onLoad() {
    console.log('🔍 [会话列表] 页面 onLoad 生命周期触发')
    console.log('🔍 [会话列表] 初始数据状态:', this.data)
    console.log('🚨 [暴力调试] 测试数据已设置，sessions.length =', this.data.sessions.length)

    // 启用 loadSessions，但已有保护措施
    this.loadSessions()
  },

  onShow() {
    // 从对话页返回时刷新列表
    console.log('🔍 [会话列表] onShow 生命周期触发，准备刷新列表...')
    console.log('🔍 [会话列表] 当前会话数量:', this.data.sessions.length)

    this.loadSessions()
  },

  onPullDownRefresh() {
    this.loadSessions().then(() => {
      wx.stopPullDownRefresh()
    })
  },

  // 加载会话列表
  async loadSessions() {
    if (this.data.isLoading) return

    console.log('🔍 [会话列表] 开始加载会话列表...')

    this.setData({ isLoading: true })

    try {
      console.log('🔍 [会话列表] 调用云函数 chatSession...')

      const res = await wx.cloud.callFunction({
        name: 'chatSession',
        data: {
          action: 'getUserSessions',
          limit: 50
        }
      })

      console.log('✅ [会话列表] 云函数完整返回:', JSON.stringify(res))
      console.log('✅ [会话列表] res.result:', res.result)
      console.log('✅ [会话列表] res.result?.sessions:', res.result?.sessions)
      console.log('✅ [会话列表] res.result?.total:', res.result?.total)

      const sessions = res.result?.sessions || []
      console.log('✅ [会话列表] 解析到的会话数量:', sessions.length)
      console.log('✅ [会话列表] total:', res.result?.total)

      // 🚨 关键修复：只有当云函数返回有效数据时才更新界面
      // 如果云函数失败或返回空数组，保留现有的测试数据
      if (sessions.length > 0) {
        console.log('🔍 [会话列表] 会话数据:', sessions)

        // 格式化时间显示
        sessions.forEach(s => {
          s.updateTimeText = this.formatTime(s.updateTime)
        })

        console.log('🔍 [会话列表] 准备更新界面数据...')
        this.setData({ sessions })
        console.log('🔍 [会话列表] 界面数据已更新')
      } else {
        console.log('⚠️ [会话列表] 云函数返回空数据，保留现有数据')
      }

    } catch (err) {
      console.error('❌ [会话列表] 加载会话失败:', err)
      console.error('❌ [会话列表] 错误详情:', err.errMsg || err.message)
      console.log('⚠️ [会话列表] 发生错误，保留现有数据')
      wx.showToast({ title: '加载失败', icon: 'none' })
    } finally {
      this.setData({ isLoading: false })
    }
  },

  // 跳转到对话详情页
  goToChat(e) {
    const sessionId = e.currentTarget.dataset.id
    wx.navigateTo({
      url: `/pages/chat/chat?sessionId=${sessionId}`
    })
  },

  // 创建新对话
  createNewChat() {
    wx.navigateTo({
      url: '/pages/chat/chat'
    })
  },

  // 长按显示删除确认
  showDeleteConfirm(e) {
    const sessionId = e.currentTarget.dataset.id
    const title = e.currentTarget.dataset.title

    wx.showModal({
      title: '确认删除',
      content: `删除"${title}"后将无法恢复`,
      confirmText: '删除',
      confirmColor: '#FF6B6B',
      success: (res) => {
        if (res.confirm) {
          this.deleteSession(sessionId)
        }
      }
    })
  },

  // 删除会话
  async deleteSession(sessionId) {
    wx.showLoading({ title: '删除中...' })

    try {
      await wx.cloud.callFunction({
        name: 'chatSession',
        data: {
          action: 'deleteSession',
          sessionId: sessionId
        }
      })

      wx.showToast({ title: '已删除', icon: 'success' })
      this.loadSessions()
    } catch (err) {
      console.error('删除失败:', err)
      wx.showToast({ title: '删除失败', icon: 'none' })
    } finally {
      wx.hideLoading()
    }
  },

  // 格式化时间（月-日 时:分）
  formatTime(timestamp) {
    if (!timestamp) return ''

    const date = new Date(timestamp)
    const now = new Date()
    const diff = now - date

    // 今天的消息显示具体时间
    if (diff < 86400000 && date.getDate() === now.getDate() && date.getMonth() === now.getMonth()) {
      if (diff < 60000) return '刚刚'
      if (diff < 3600000) return `${Math.floor(diff / 60000)}分钟前`

      const hours = date.getHours()
      const minutes = date.getMinutes()
      return `${hours}:${minutes.toString().padStart(2, '0')}`
    }

    // 今天的消息显示时:分
    if (diff < 86400000) {
      const hours = date.getHours()
      const minutes = date.getMinutes()
      return `${hours}:${minutes.toString().padStart(2, '0')}`
    }

    // 昨天及之前的消息显示月-日 时:分
    const month = date.getMonth() + 1
    const day = date.getDate()
    const hours = date.getHours()
    const minutes = date.getMinutes().toString().padStart(2, '0')

    // 判断是否是昨天
    const yesterday = new Date(now)
    yesterday.setDate(yesterday.getDate() - 1)
    if (date.getDate() === yesterday.getDate() && date.getMonth() === yesterday.getMonth()) {
      return `昨天 ${hours}:${minutes}`
    }

    return `${month}月${day}日 ${hours}:${minutes}`
  }
})
