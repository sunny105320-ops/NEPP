// pages/profile/profile.js
Page({
  data: {
    // 用户信息
    userInfo: {
      avatarUrl: '',         // 微信头像 URL
      nickName: '心屿岛民',    // 昵称（统一使用微信标准 nickName）
      userId: ''             // User ID
    },
    // 统计数据
    stats: {
      focusTime: 0,          // 累计专注时长（分钟）
      cardsCount: 0,         // 掌握卡片数量
      postsCount: 0,         // 发帖数量
      likesCount: 0          // 获得的点赞/抱抱总数
    },
    currentOpenid: '',        // 当前用户的 OpenID
    isLoading: false,         // 防止重复加载
    unreadCount: 0,           // 未读消息数量
    isRegistered: false       // 是否已注册
  },

  onLoad() {
    this.checkRegistrationStatus()
    this.loadUserProfile()
    this.loadUserStats()
    this.loadUnreadCount()
  },

  onShow() {
    // 每次显示时检查注册状态
    this.checkRegistrationStatus()

    // ✅ 优先从本地缓存刷新用户信息，避免云端覆盖本地修改
    this.refreshUserInfo()

    // 从缓存读取最新未读数
    const cachedCount = wx.getStorageSync('notification_unread_count')
    if (cachedCount !== undefined && cachedCount !== null) {
      this.setData({ unreadCount: cachedCount })
    }

    // 同步掌握卡片数量（从本地缓存读取）
    this.syncCardsCount()

    // 同步累计专注时长（从本地缓存读取）
    this.syncFocusTime()
  },

  /**
   * 刷新用户信息（轻量级，仅从本地存储读取）
   */
  refreshUserInfo() {
    try {
      const savedUserInfo = wx.getStorageSync('user_info')
      if (savedUserInfo) {
        this.setData({
          userInfo: {
            avatarUrl: savedUserInfo.avatarUrl || '',
            nickName: savedUserInfo.nickName || savedUserInfo.nickname || '心屿岛民',
            userId: this.data.userInfo.userId
          }
        })
        console.log('主页：用户信息已刷新')
      }
    } catch (e) {
      console.log('刷新用户信息失败:', e)
    }
  },

  /**
   * 加载用户基本信息
   */
  async loadUserProfile() {
    try {
      const app = getApp()

      // 获取 OpenID
      let openid = ''
      try {
        openid = await app.getOpenID()
        this.setData({ currentOpenid: openid })
      } catch (e) {
        console.log('获取 OpenID 失败:', e)
      }

      // 设置 User ID
      this.setData({
        'userInfo.userId': openid ? openid.substring(0, 8) + '...' : '未知'
      })

      // 从本地存储加载用户信息（优先使用缓存的最新数据）
      try {
        const savedUserInfo = wx.getStorageSync('user_info')
        console.log('主页：从缓存读取用户信息:', savedUserInfo)
        if (savedUserInfo) {
          // 完整更新 userInfo 对象，确保所有字段都同步
          this.setData({
            userInfo: {
              avatarUrl: savedUserInfo.avatarUrl || '',
              nickName: savedUserInfo.nickName || savedUserInfo.nickname || '心屿岛民',
              userId: this.data.userInfo.userId
            }
          })
          console.log('主页：用户信息已更新到页面:', this.data.userInfo)
        }
      } catch (e) {
        console.log('加载本地用户信息失败:', e)
      }

    } catch (e) {
      console.error('加载用户信息失败:', e)
    }
  },

  /**
   * ✅ 从云端加载用户信息（新增）
   */
  async loadUserProfileFromCloud() {
    try {
      const app = getApp()

      // 获取 OpenID
      let openid = ''
      try {
        openid = await app.getOpenID()
        this.setData({ currentOpenid: openid })
      } catch (e) {
        console.log('获取 OpenID 失败:', e)
      }

      if (!openid) {
        console.log('⚠️ 未获取到 OpenID，无法从云端获取用户信息')
        return
      }

      // 调用 app.js 的方法从云端获取用户信息
      const userInfo = await app.fetchAndCacheUserInfo()

      if (userInfo) {
        // 更新页面显示（添加容错转换）
        this.setData({
          userInfo: {
            avatarUrl: userInfo.avatarUrl || '',
            nickName: userInfo.nickName || userInfo.nickname || '心屿岛民',
            userId: this.data.userInfo.userId
          }
        })
        console.log('✅ [主页] 用户信息已从云端更新:', userInfo)
      } else {
        console.log('⚠️ [主页] 云端没有用户信息，保持默认状态')
        // 显示默认状态，等待用户同步
        this.setData({
          userInfo: {
            avatarUrl: '',
            nickName: '心屿岛民',
            userId: this.data.userInfo.userId
          }
        })
      }
    } catch (e) {
      console.error('❌ [主页] 从云端加载用户信息失败:', e)
    }
  },

  /**
   * 加载用户统计数据
   */
  async loadUserStats() {
    // 防止重复加载
    if (this.data.isLoading) {
      console.log('正在加载中，跳过重复请求')
      return
    }

    this.setData({ isLoading: true })
    wx.showLoading({ title: '加载中...' })

    try {
      const app = getApp()
      let openid = ''

      try {
        openid = await app.getOpenID()
        this.setData({ currentOpenid: openid })
      } catch (e) {
        console.log('获取 OpenID 失败，仅加载本地数据')
      }

      // 1. 加载累计专注时长（优先从云数据库，降级到本地存储）
      let focusTime = 0

      if (openid) {
        try {
          const db = wx.cloud.database()

          // 从云数据库查询所有专注记录
          const recordsRes = await db.collection('study_records')
            .where({
              _openid: openid
            })
            .get()

          const cloudRecords = recordsRes.data || []

          // 计算云数据库中的总专注时长（秒 -> 分钟）
          const cloudFocusTime = cloudRecords.reduce((sum, record) => {
            return sum + (record.duration || 0)
          }, 0)

          // 同时读取本地存储的记录（降级数据）
          const localRecords = wx.getStorageSync('study_records') || []
          const localFocusTime = localRecords.reduce((sum, record) => {
            return sum + (record.duration || 0)
          }, 0)

          // 取两者之和（避免重复，实际应该以云端为准）
          focusTime = Math.floor((cloudFocusTime + localFocusTime) / 60) // 转换为分钟

          console.log('云端专注时长（秒）:', cloudFocusTime, '本地专注时长（秒）:', localFocusTime, '总计（分钟）:', focusTime)
        } catch (e) {
          console.error('从云数据库加载专注记录失败，使用本地数据:', e)
          // 降级到本地存储
          const studyRecords = wx.getStorageSync('study_records') || []
          focusTime = Math.floor(studyRecords.reduce((sum, record) => {
            return sum + (record.duration || 0)
          }, 0) / 60)
        }
      } else {
        // 没有 openid，仅使用本地存储
        const studyRecords = wx.getStorageSync('study_records') || []
        focusTime = Math.floor(studyRecords.reduce((sum, record) => {
          return sum + (record.duration || 0)
        }, 0) / 60)
      }

      // 2. 加载掌握卡片数量（从本地缓存读取已掌握的卡片 ID）
      const masteredIds = wx.getStorageSync('mastered_card_ids') || []
      const cardsCount = masteredIds.length

      // 3. 加载帖子统计（从云数据库）
      let postsCount = 0
      let likesCount = 0

      if (openid) {
        try {
          const db = wx.cloud.database()

          // 查询用户发布的帖子数量
          const postsRes = await db.collection('island_posts')
            .where({
              _openid: openid
            })
            .count()

          postsCount = postsRes.total || 0

          // 查询用户所有帖子，计算获得的点赞总数
          const postsListRes = await db.collection('island_posts')
            .where({
              _openid: openid
            })
            .field({
              hugsCount: true
            })
            .get()

          const postsList = postsListRes.data || []
          likesCount = postsList.reduce((sum, post) => {
            return sum + (post.hugsCount || 0)
          }, 0)

        } catch (e) {
          console.error('从云数据库加载帖子统计失败:', e)
        }
      }

      // 更新数据
      this.setData({
        'stats.focusTime': focusTime,
        'stats.cardsCount': cardsCount,
        'stats.postsCount': postsCount,
        'stats.likesCount': likesCount
      })

    } catch (e) {
      console.error('加载统计数据失败:', e)
    } finally {
      wx.hideLoading()
      this.setData({ isLoading: false })
    }
  },

  /**
   * 跳转到个人信息编辑页面
   */
  goToProfile() {
    wx.navigateTo({
      url: '/pages/my/profile/profile'
    })
  },

  /**
   * 选择头像（已废弃，功能移至个人信息编辑页）
   */
  onChooseAvatar(e) {
    // 不再需要在此处理，已移至个人信息编辑页
  },

  /**
   * 昵称输入失焦（已废弃，功能移至个人信息编辑页）
   */
  onNicknameBlur(e) {
    // 不再需要在此处理，已移至个人信息编辑页
  },

  /**
   * 保存用户信息到云数据库
   */
  async saveUserInfoToCloud(userInfo) {
    try {
      const openid = this.data.currentOpenid
      if (!openid) {
        console.log('未获取到 OpenID，跳过云端保存')
        return
      }

      const db = wx.cloud.database()

      // 检查用户记录是否已存在
      const existingRes = await db.collection('users')
        .where({
          _openid: openid
        })
        .get()

      if (existingRes.data && existingRes.data.length > 0) {
        // 更新现有记录
        await db.collection('users')
          .doc(existingRes.data[0]._id)
          .update({
            data: {
              avatarUrl: userInfo.avatarUrl,
              nickName: userInfo.nickName || userInfo.nickname,
              updateTime: new Date().toISOString()
            }
          })
        console.log('用户信息已更新到云端')
      } else {
        // 创建新记录
        await db.collection('users')
          .add({
            data: {
              avatarUrl: userInfo.avatarUrl,
              nickName: userInfo.nickName || userInfo.nickname,
              createTime: new Date().toISOString(),
              updateTime: new Date().toISOString()
            }
          })
        console.log('用户信息已保存到云端')
      }
    } catch (e) {
      console.error('保存用户信息到云端失败:', e)
    }
  },

  /**
   * 加载未读消息数量
   */
  async loadUnreadCount() {
    try {
      const app = getApp()
      const openid = await app.getOpenID()

      if (!openid) return

      // 先从缓存读取
      const cachedCount = wx.getStorageSync('notification_unread_count')
      if (cachedCount !== undefined && cachedCount !== null) {
        this.setData({ unreadCount: cachedCount })
      }

      // 从数据库查询最新数据
      const db = wx.cloud.database()
      const res = await db.collection('notifications')
        .where({
          receiverOpenId: openid,
          isRead: false
        })
        .count()

      const unreadCount = res.total || 0
      this.setData({ unreadCount })

      // 更新缓存
      wx.setStorageSync('notification_unread_count', unreadCount)
    } catch (e) {
      console.error('加载未读消息数量失败:', e)
    }
  },

  /**
   * 跳转到消息中心
   */
  goToNotifications() {
    wx.navigateTo({
      url: '/pages/island/notifications/notifications'
    })
  },

  /**
   * 跳转到我的帖子页面
   */
  goToMyPosts() {
    wx.navigateTo({
      url: '/pages/island/my-posts/my-posts'
    })
  },

  /**
   * 跳转到我的收藏页面
   */
  goToMyFavorites() {
    wx.navigateTo({
      url: '/pages/island/my-favorites/my-favorites'
    })
  },

  /**
   * 跳转到设置页
   */
  goToSettings() {
    wx.navigateTo({
      url: '/pages/profile/settings'
    })
  },

  /**
   * 跳转到数据导出页
   */
  goToExport() {
    wx.navigateTo({
      url: '/pages/profile/export'
    })
  },

  /**
   * 同步掌握卡片数量（从本地缓存读取）
   */
  syncCardsCount() {
    try {
      const masteredIds = wx.getStorageSync('mastered_card_ids') || []
      this.setData({
        'stats.cardsCount': masteredIds.length
      })
    } catch (e) {
      console.log('同步掌握卡片数量失败:', e)
    }
  },

  /**
   * 同步累计专注时长（优先从云数据库，降级到本地缓存）
   */
  async syncFocusTime() {
    try {
      const app = getApp()
      let focusTime = 0

      // 尝试从云数据库读取
      try {
        const openid = await app.getOpenID()
        if (openid) {
          const db = wx.cloud.database()

          const recordsRes = await db.collection('study_records')
            .where({
              _openid: openid
            })
            .get()

          const cloudRecords = recordsRes.data || []
          const cloudFocusTime = cloudRecords.reduce((sum, record) => {
            return sum + (record.duration || 0)
          }, 0)

          // 同时读取本地存储的记录
          const localRecords = wx.getStorageSync('study_records') || []
          const localFocusTime = localRecords.reduce((sum, record) => {
            return sum + (record.duration || 0)
          }, 0)

          // 计算总时长（秒转分钟）
          focusTime = Math.floor((cloudFocusTime + localFocusTime) / 60)

          console.log('同步专注时长 - 云端:', cloudFocusTime, '秒, 本地:', localFocusTime, '秒, 总计:', focusTime, '分钟')
        }
      } catch (e) {
        console.log('从云数据库同步专注时长失败，使用本地数据:', e)

        // 降级到本地存储
        const studyRecords = wx.getStorageSync('study_records') || []
        focusTime = Math.floor(studyRecords.reduce((sum, record) => {
          return sum + (record.duration || 0)
        }, 0) / 60)
      }

      // 更新页面数据
      this.setData({
        'stats.focusTime': focusTime
      })

      console.log('累计专注时长已同步:', focusTime, '分钟')
    } catch (e) {
      console.log('同步累计专注时长失败:', e)
    }
  },

  /**
   * 跳转到已掌握卡片页面
   */
  goToMasteredCards() {
    wx.navigateTo({
      url: '/pages/profile/mastered-cards/mastered-cards'
    })
  },

  /**
   * 检查注册状态
   */
  async checkRegistrationStatus() {
    try {
      const app = getApp()
      const isRegistered = app.globalData.isRegistered

      if (isRegistered !== undefined) {
        this.setData({ isRegistered })
      }
    } catch (e) {
      console.log('检查注册状态失败:', e)
    }
  },

  /**
   * 跳转到注册页面
   */
  goToRegister() {
    wx.navigateTo({
      url: '/pages/register/index'
    })
  }
})
