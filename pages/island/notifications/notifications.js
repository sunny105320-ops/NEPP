Page({
  data: {
    notifications: [],
    displayNotifications: [], // 过滤后显示的消息
    loading: true,
    hasMore: true,
    pageNo: 1,
    pageSize: 20,
    currentTab: 'all', // all, interaction, comment
    // 未读数统计
    unreadAll: 0,
    unreadInteraction: 0, // 互动消息未读数
    unreadComment: 0      // 评论回复未读数
  },

  onLoad() {
    this.loadNotifications()
    this.markAllAsRead()
  },

  onShow() {
    // 刷新列表
    if (this.data.notifications.length > 0) {
      this.loadNotifications(true)
    }
  },

  onPullDownRefresh() {
    this.loadNotifications(true)
    setTimeout(() => wx.stopPullDownRefresh(), 1000)
  },

  onReachBottom() {
    if (this.data.hasMore && !this.data.loading) {
      this.loadNotifications()
    }
  },

  /**
   * 切换分类
   */
  switchTab(e) {
    const tab = e.currentTarget.dataset.tab
    this.setData({ currentTab: tab })
    this.filterNotifications()
  },

  /**
   * 过滤消息列表
   */
  filterNotifications() {
    const { notifications, currentTab } = this.data
    let filtered = notifications

    if (currentTab === 'interaction') {
      // 只显示点赞和收藏
      filtered = notifications.filter(n => n.type === 'like' || n.type === 'favorite')
    } else if (currentTab === 'comment') {
      // 只显示评论和回复
      filtered = notifications.filter(n => n.type === 'comment' || n.type === 'reply')
    }

    this.setData({ displayNotifications: filtered })
  },

  /**
   * 加载通知列表
   */
  async loadNotifications(refresh = false) {
    if (refresh) {
      this.setData({ pageNo: 1, hasMore: true })
    }

    this.setData({ loading: true })

    try {
      const app = getApp()
      const openid = await app.getOpenID()

      if (!openid) {
        this.setData({ loading: false })
        return
      }

      const db = wx.cloud.database()

      // 查询通知列表
      const res = await db.collection('notifications')
        .where({ receiverOpenId: openid })
        .orderBy('createTime', 'desc')
        .skip((this.data.pageNo - 1) * this.data.pageSize)
        .limit(this.data.pageSize)
        .get()

      const cloudNotifications = res.data || []

      // 批量加载发送者信息
      const senderOpenids = [...new Set(cloudNotifications.map(n => n.senderOpenId))]
      const userInfoMap = await this.batchLoadUserInfo(senderOpenids)

      // 格式化通知数据
      const formattedNotifications = cloudNotifications.map(notification => {
        const senderInfo = userInfoMap[notification.senderOpenId] || notification.senderInfo || {}
        const actionText = this.getActionText(notification.type)

        return {
          ...notification,
          senderAvatar: senderInfo.avatarUrl || '',
          senderNickname: senderInfo.nickName || senderInfo.nickname || '岛友',
          actionText: actionText,
          relativeTime: this.formatTime(notification.createTime),
          postSnippet: this.getPostSnippet(notification.content)
        }
      })

      // 合并或替换数据
      const notifications = refresh
        ? formattedNotifications
        : [...this.data.notifications, ...formattedNotifications]

      // 统计未读数
      this.calculateUnreadCount(notifications)

      this.setData({
        notifications,
        loading: false,
        hasMore: formattedNotifications.length === this.data.pageSize,
        pageNo: this.data.pageNo + 1
      }, () => {
        this.filterNotifications()
      })
    } catch (error) {
      console.error('加载通知失败:', error)
      this.setData({ loading: false })
      wx.showToast({
        title: '加载失败',
        icon: 'none'
      })
    }
  },

  /**
   * 计算各分类未读数
   */
  calculateUnreadCount(notifications) {
    const unreadAll = notifications.filter(n => !n.isRead).length
    const unreadInteraction = notifications.filter(n =>
      !n.isRead && (n.type === 'like' || n.type === 'favorite')
    ).length
    const unreadComment = notifications.filter(n =>
      !n.isRead && (n.type === 'comment' || n.type === 'reply')
    ).length

    this.setData({
      unreadAll,
      unreadInteraction,
      unreadComment
    })
  },

  /**
   * 批量加载用户信息
   */
  async batchLoadUserInfo(openids) {
    if (!openids || openids.length === 0) {
      return {}
    }

    const userInfoMap = {}
    const batchSize = 20

    try {
      for (let i = 0; i < openids.length; i += batchSize) {
        const batch = openids.slice(i, i + batchSize)
        const db = wx.cloud.database()

        const res = await db.collection('users')
          .where({
            _openid: db.command.in(batch)
          })
          .get()

        if (res.data && res.data.length > 0) {
          res.data.forEach(user => {
            userInfoMap[user._openid] = {
              avatarUrl: user.avatarUrl || '',
              nickname: user.nickName || user.nickname || '心屿岛民'
            }
          })
        }
      }

      return userInfoMap
    } catch (error) {
      console.error('批量加载用户信息失败:', error)
      return {}
    }
  },

  /**
   * 批量标记已读
   */
  async markAllAsRead() {
    try {
      const app = getApp()
      const openid = await app.getOpenID()

      if (!openid) return

      const db = wx.cloud.database()

      // 查询未读消息
      const unreadRes = await db.collection('notifications')
        .where({ receiverOpenId: openid, isRead: false })
        .get()

      if (unreadRes.data.length === 0) return

      // 批量更新已读状态
      const ids = unreadRes.data.map(n => n._id)
      for (const id of ids) {
        await db.collection('notifications').doc(id).update({
          data: { isRead: true }
        })
      }

      // 更新缓存
      wx.setStorageSync('notification_unread_count', 0)
    } catch (error) {
      console.error('标记已读失败:', error)
    }
  },

  /**
   * 点击通知跳转到帖子详情
   */
  onNotificationTap(e) {
    const targetId = e.currentTarget.dataset.targetId

    wx.navigateTo({
      url: `/pages/island/detail/detail?id=${targetId}`
    })
  },

  /**
   * 获取操作描述文本
   */
  getActionText(type) {
    const typeMap = {
      like: '抱抱了你的帖子',
      favorite: '收藏了你的帖子',
      comment: '评论了你的帖子',
      reply: '回复了你的评论'
    }
    return typeMap[type] || '和你的帖子互动了'
  },

  /**
   * 获取帖子文字截取
   */
  getPostSnippet(content) {
    if (!content || typeof content !== 'string') return '原帖'
    return content.length > 30 ? content.substring(0, 30) + '...' : content
  },

  /**
   * 格式化相对时间
   */
  formatTime(timestamp) {
    if (!timestamp) return ''

    const date = new Date(timestamp)
    const now = new Date()
    const diff = now - date
    const minutes = Math.floor(diff / 60000)
    const hours = Math.floor(diff / 3600000)
    const days = Math.floor(diff / 86400000)

    if (minutes < 1) return '刚刚'
    if (minutes < 60) return `${minutes}分钟前`
    if (hours < 24) return `${hours}小时前`
    if (days < 7) return `${days}天前`

    const month = date.getMonth() + 1
    const day = date.getDate()
    return `${month}月${day}日`
  }
})
