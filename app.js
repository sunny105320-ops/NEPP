// app.js
App({
  onLaunch() {
    // 初始化云开发环境
    wx.cloud.init({
      env: 'cloud1-3graohot8ef2d5ef', // 【重要】请在微信云开发控制台获取你的环境ID并替换此处的占位符
      traceUser: true
    })

    // 获取用户 OpenID 并检查注册状态
    this.checkUserRegistration()
  },

  // 获取 OpenID 并存入 globalData（返回 Promise）
  getOpenID() {
    // 如果已经存在 OpenID，直接返回
    if (this.globalData.openid) {
      return Promise.resolve(this.globalData.openid)
    }

    // 否则发起云函数请求
    return new Promise((resolve, reject) => {
      wx.cloud.callFunction({
        name: 'login',
        data: {},
        success: res => {
          this.globalData.openid = res.result.openid
          console.log('OpenID 获取成功:', this.globalData.openid)
          resolve(this.globalData.openid)
        },
        fail: err => {
          console.error('OpenID 获取失败:', err)
          reject(err)
        }
      })
    })
  },

  /**
   * ✅ 从云端获取并缓存用户信息
   * 优先从云端数据库获取最新数据，降级到本地缓存
   */
  async fetchAndCacheUserInfo() {
    try {
      const openid = await this.getOpenID()
      if (!openid) {
        console.log('未获取到 OpenID，无法获取云端用户信息')
        return null
      }

      const db = wx.cloud.database()

      // 从云端获取用户信息
      const res = await db.collection('users')
        .where({
          _openid: openid
        })
        .get()

      if (res.data && res.data.length > 0) {
        const cloudUserInfo = res.data[0]
        console.log('✅ 从云端获取到用户信息:', cloudUserInfo)

        // 更新 globalData
        this.globalData.userInfo = cloudUserInfo

        // 缓存到本地存储
        const userInfo = {
          avatarUrl: cloudUserInfo.avatarUrl || '',
          nickName: cloudUserInfo.nickName || cloudUserInfo.nickname || '心屿岛民'
        }
        wx.setStorageSync('user_info', userInfo)

        return userInfo
      } else {
        console.log('⚠️ 云端没有用户信息')
        // 尝试从本地缓存读取
        const localUserInfo = wx.getStorageSync('user_info')
        if (localUserInfo) {
          console.log('✅ 从本地缓存读取用户信息:', localUserInfo)
          this.globalData.userInfo = localUserInfo
          return localUserInfo
        }
        return null
      }
    } catch (e) {
      console.error('❌ 获取云端用户信息失败:', e)
      // 降级到本地缓存
      try {
        const localUserInfo = wx.getStorageSync('user_info')
        if (localUserInfo) {
          console.log('✅ 从本地缓存读取用户信息（降级）:', localUserInfo)
          this.globalData.userInfo = localUserInfo
          return localUserInfo
        }
      } catch (cacheErr) {
        console.error('读取本地缓存也失败:', cacheErr)
      }
      return null
    }
  },

  /**
   * 同步微信头像昵称到云端
   * 使用 wx.getUserProfile 获取用户授权
   */
  async syncWechatUserInfo() {
    return new Promise((resolve, reject) => {
      wx.getUserProfile({
        desc: '用于完善会员资料',
        success: (res) => {
          console.log('✅ 获取微信用户信息成功:', res.userInfo)

          const userInfo = {
            avatarUrl: res.userInfo.avatarUrl,
            nickName: res.userInfo.nickName
          }

          // 更新 globalData
          this.globalData.userInfo = userInfo

          // 缓存到本地存储
          wx.setStorageSync('user_info', userInfo)

          // 同步到云端
          this.saveUserInfoToCloud(userInfo).then(() => {
            resolve(userInfo)
          }).catch((err) => {
            // 即使云端同步失败，本地也已经更新
            console.error('云端同步失败，但本地已更新:', err)
            resolve(userInfo)
          })
        },
        fail: (err) => {
          console.error('❌ 获取微信用户信息失败:', err)
          reject(err)
        }
      })
    })
  },

  /**
   * 保存用户信息到云端数据库
   */
  async saveUserInfoToCloud(userInfo) {
    try {
      const openid = await this.getOpenID()
      if (!openid) {
        throw new Error('未获取到 OpenID')
      }

      const db = wx.cloud.database()

      // 先查询是否存在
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
        console.log('✅ 用户信息已更新到云端')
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
        console.log('✅ 新用户记录已创建')
      }
    } catch (e) {
      console.error('❌ 保存用户信息到云端失败:', e)
      throw e
    }
  },

  /**
   * 检查是否需要注册，如果需要则跳转注册页
   * @returns {Promise<boolean>} true表示已注册，false表示需要注册
   */
  async requireRegistration() {
    // 如果已注册，直接返回
    if (this.globalData.isRegistered) {
      return true
    }

    // 重新检查一次注册状态
    await this.checkUserRegistration()

    // 如果检查后显示已注册，返回true
    if (this.globalData.isRegistered) {
      return true
    }

    // 未注册，跳转到注册页
    this.redirectToRegister()
    return false
  },

  /**
   * 静默检查用户注册状态（不强制跳转）
   */
  async checkUserRegistration() {
    try {
      // 获取当前页面路径
      const pages = getCurrentPages()
      const currentPage = pages[pages.length - 1]
      const currentRoute = currentPage ? currentPage.route : ''

      // 如果当前已经在注册页面，不做处理
      if (currentRoute.includes('register/index')) {
        return
      }

      const openid = await this.getOpenID()
      if (!openid) {
        console.log('未获取到 OpenID，稍后重试')
        return
      }

      const db = wx.cloud.database()

      // 查询用户注册状态
      const res = await db.collection('users')
        .where({
          _openid: openid
        })
        .field({
          isRegistered: true,
          nickName: true,
          avatarUrl: true
        })
        .get()

      if (res.data && res.data.length > 0) {
        const user = res.data[0]

        // 检查是否已注册
        if (user.isRegistered) {
          console.log('✅ 用户已注册')
          this.globalData.isRegistered = true
          return
        }

        // 如果有头像和昵称但没有注册标记，自动标记为已注册（兼容老用户）
        if (user.nickName && user.avatarUrl) {
          console.log('⚠️ 检测到老用户，自动标记为已注册')
          await db.collection('users').doc(user._id).update({
            data: {
              isRegistered: true,
              registeredAt: new Date().toISOString()
            }
          })
          this.globalData.isRegistered = true
          return
        }

        // 未注册，仅标记状态但不跳转（让用户先浏览）
        console.log('ℹ️ 用户未注册，允许浏览')
        this.globalData.isRegistered = false
      } else {
        // 用户记录不存在，创建记录但不跳转
        console.log('ℹ️ 用户记录不存在，创建记录')
        try {
          await db.collection('users').add({
            data: {
              isRegistered: false,
              createTime: new Date().toISOString()
            }
          })
        } catch (e) {
          console.error('创建用户记录失败:', e)
        }
        this.globalData.isRegistered = false
      }
    } catch (e) {
      console.error('❌ 检查用户注册状态失败:', e)
      // 静默失败，不影响正常使用
    }
  },

  /**
   * 跳转到注册页面
   */
  redirectToRegister() {
    const pages = getCurrentPages()
    const currentPage = pages[pages.length - 1]

    // 如果当前已经在注册页，不重复跳转
    if (currentPage && currentPage.route && currentPage.route.includes('register/index')) {
      return
    }

    // 使用 reLaunch 清空页面栈，防止用户返回
    wx.reLaunch({
      url: '/pages/register/index'
    })
  },

  /**
   * 标记用户为已注册
   */
  async markUserAsRegistered() {
    try {
      const openid = await this.getOpenID()
      if (!openid) {
        throw new Error('未获取到 OpenID')
      }

      const db = wx.cloud.database()

      // 查询用户记录
      const res = await db.collection('users')
        .where({
          _openid: openid
        })
        .get()

      if (res.data && res.data.length > 0) {
        await db.collection('users').doc(res.data[0]._id).update({
          data: {
            isRegistered: true,
            registeredAt: new Date().toISOString()
          }
        })
        console.log('✅ 用户已标记为注册')
        this.globalData.isRegistered = true
      }
    } catch (e) {
      console.error('❌ 标记用户注册失败:', e)
      throw e
    }
  },

  onShow() {
    // 不再自动检查注册状态，让用户先浏览
    // 仅在需要使用功能时才检查
  },
  onHide() {
    // 应用隐藏
  },
  globalData: {
    userInfo: null,
    openid: null, // 存储用户 OpenID
    isRegistered: false // 用户是否已注册
  }
})
