// pages/my/profile/profile.js
Page({
  data: {
    userInfo: {
      avatarUrl: '',
      nickName: '心屿岛民'
    },
    phoneNumber: ''
  },

  onLoad() {
    this.loadUserInfo()
  },

  onShow() {
    // 只在需要时刷新，避免频繁调用
    this.refreshUserInfo()
  },

  /**
   * 轻量级刷新（仅更新数据，不重复加载）
   */
  refreshUserInfo() {
    try {
      const savedUserInfo = wx.getStorageSync('user_info')
      if (savedUserInfo) {
        // 只在数据变化时更新
        const currentNickname = this.data.userInfo.nickName
        const currentAvatar = this.data.userInfo.avatarUrl

        if (savedUserInfo.nickName !== currentNickname || savedUserInfo.avatarUrl !== currentAvatar) {
          this.setData({
            userInfo: {
              avatarUrl: savedUserInfo.avatarUrl || '',
              nickName: savedUserInfo.nickName || savedUserInfo.nickname || '心屿岛民'
            }
          })
        }
      }
    } catch (e) {
      console.error('刷新用户信息失败:', e)
    }
  },

  /**
   * 加载用户信息（优先从云端获取最新数据）
   */
  async loadUserInfo() {
    try {
      // ✅ 优先从云端获取最新用户信息
      const app = getApp()
      let cloudUserInfo = null

      try {
        const openid = await app.getOpenID()
        if (openid) {
          const db = wx.cloud.database()
          const res = await db.collection('users')
            .where({
              _openid: openid
            })
            .get()

          if (res.data && res.data.length > 0) {
            cloudUserInfo = {
              avatarUrl: res.data[0].avatarUrl || '',
              nickName: res.data[0].nickName || res.data[0].nickname || '心屿岛民'
            }
            console.log('✅ 从云端获取到最新用户信息:', cloudUserInfo)

            // 同步到本地存储
            wx.setStorageSync('user_info', cloudUserInfo)

            // 同步到 app.globalData
            app.globalData.userInfo = cloudUserInfo
          }
        }
      } catch (e) {
        console.log('从云端获取用户信息失败，降级到本地缓存:', e)
      }

      // 降级：从本地存储加载用户信息
      if (!cloudUserInfo) {
        const savedUserInfo = wx.getStorageSync('user_info')
        if (savedUserInfo) {
          cloudUserInfo = {
            avatarUrl: savedUserInfo.avatarUrl || '',
            nickName: savedUserInfo.nickName || savedUserInfo.nickname || '心屿岛民'
          }
          console.log('从本地缓存加载用户信息:', cloudUserInfo)
        }
      }

      // 更新页面显示
      if (cloudUserInfo) {
        this.setData({
          userInfo: cloudUserInfo
        })
      }

      // 从本地存储加载手机号
      const savedPhone = wx.getStorageSync('user_phone')
      if (savedPhone) {
        this.setData({
          phoneNumber: savedPhone
        })
      }
    } catch (e) {
      console.error('加载用户信息失败:', e)
    }
  },

  /**
   * 选择头像并上传到云存储
   */
  async onChooseAvatar(e) {
    const { avatarUrl } = e.detail

    console.log('选择了头像，临时路径:', avatarUrl)

    // 先更新本地显示
    this.setData({
      'userInfo.avatarUrl': avatarUrl
    })

    // 显示上传中提示
    wx.showLoading({ title: '上传中...' })

    try {
      // 上传头像到云存储
      const cloudPath = `avatars/${Date.now()}_${Math.random().toString(36).substring(2, 11)}.jpg`

      const uploadRes = await wx.cloud.uploadFile({
        cloudPath: cloudPath,
        filePath: avatarUrl
      })

      console.log('头像上传成功，FileID:', uploadRes.fileID)

      // 更新为云存储的 FileID
      const cloudAvatarUrl = uploadRes.fileID

      this.setData({
        'userInfo.avatarUrl': cloudAvatarUrl
      })

      // 保存到本地存储
      const userInfo = {
        avatarUrl: cloudAvatarUrl,
        nickName: this.data.userInfo.nickName || '心屿岛民'
      }
      wx.setStorageSync('user_info', userInfo)

      console.log('头像已保存到缓存:', userInfo)

      // 同步到云数据库
      await this.saveUserInfoToCloud(userInfo)

      // ✅ 同步到 app.globalData
      const app = getApp()
      app.globalData.userInfo = userInfo

      wx.showToast({
        title: '头像已更新',
        icon: 'success',
        duration: 1500
      })
    } catch (e) {
      console.error('❌ 上传头像失败:', e)
      console.error('错误码:', e.errCode)
      console.error('错误信息:', e.errMsg)

      // 即使上传失败，也保存临时路径到本地
      const userInfo = {
        avatarUrl: avatarUrl,
        nickName: this.data.userInfo.nickName || '心屿岛民'
      }
      wx.setStorageSync('user_info', userInfo)

      wx.showToast({
        title: '上传失败，已保存本地',
        icon: 'none',
        duration: 2000
      })
    } finally {
      wx.hideLoading()
    }
  },

  /**
   * 昵称输入失焦
   */
  async onNicknameBlur(e) {
    // 【核心修复】从 e.detail.value 获取用户输入的最新值
    const newNickname = e.detail.value?.trim() || ''

    console.log('🔍 [昵称修改] 用户输入的昵称:', newNickname)
    console.log('🔍 [昵称修改] 当前昵称:', this.data.userInfo.nickName)

    if (!newNickname) {
      wx.showToast({
        title: '昵称不能为空',
        icon: 'none'
      })
      return
    }

    // 如果新昵称和旧昵称一样，就不重复同步了
    if (newNickname === this.data.userInfo.nickName) {
      console.log('⏭️ [昵称修改] 昵称未变化，跳过同步')
      return
    }

    console.log('🔄 [昵称修改] 检测到昵称变化，准备更新为:', newNickname)

    // 1. 先同步更新本地 data 状态，确保 UI 和后续逻辑拿到的是新值
    this.setData({
      'userInfo.nickName': newNickname
    })

    // 2. 保存到本地存储（防止断网丢失）
    try {
      const userInfo = {
        avatarUrl: this.data.userInfo.avatarUrl || '',
        nickName: newNickname
      }
      wx.setStorageSync('user_info', userInfo)
      console.log('✅ [昵称修改] 已保存到本地存储:', userInfo)

      // 3. 显示同步状态
      wx.showLoading({ title: '同步中...' })

      // 4. 同步到云数据库
      await this.saveUserInfoToCloud(userInfo)

      // ✅ 同步到 app.globalData
      const app = getApp()
      app.globalData.userInfo = userInfo

      wx.hideLoading()
      wx.showToast({
        title: '昵称已更新',
        icon: 'success',
        duration: 1500
      })
    } catch (e) {
      wx.hideLoading()
      console.error('❌ [昵称修改] 保存昵称失败:', e)
      wx.showToast({
        title: '同步失败',
        icon: 'none',
        duration: 2000
      })
    }
  },
  
  /**
   * 获取手机号
   */
  onGetPhoneNumber(e) {
    const { code } = e.detail

    if (code) {
      // 获取到授权码，需要发送到后端解密
      console.log('获取手机号授权码成功:', code)

      // TODO: 调用云函数或后端接口，将 code 发送到后端解密
      // const cloudRes = await wx.cloud.callFunction({
      //   name: 'getPhoneNumber',
      //   data: { code }
      // })

      wx.showToast({
        title: '获取授权码成功，待后端解密',
        icon: 'success',
        duration: 2000
      })

      // 模拟手机号绑定成功（实际应从后端获取）
      setTimeout(() => {
        this.setData({
          phoneNumber: '138****8888'
        })
        wx.setStorageSync('user_phone', '138****8888')
      }, 2000)
    } else {
      wx.showToast({
        title: '授权失败',
        icon: 'none'
      })
    }
  },

  /**
   * 保存用户信息到云数据库
   */
  async saveUserInfoToCloud(userInfo) {
    try {
      const app = getApp()
      let openid = ''

      // 获取当前用户的 OpenID
      try {
        openid = await app.getOpenID()
        console.log('获取到 OpenID:', openid)
      } catch (e) {
        console.error('获取 OpenID 失败:', e)
        wx.showToast({
          title: '云端同步失败',
          icon: 'none'
        })
        return
      }

      if (!openid) {
        console.error('OpenID 为空，无法同步到云端')
        wx.showToast({
          title: '云端同步失败',
          icon: 'none'
        })
        return
      }

      const db = wx.cloud.database()

      // 使用 where 条件直接更新（不依赖 _id）
      try {
        const result = await db.collection('users')
          .where({
            _openid: openid
          })
          .update({
            data: {
              avatarUrl: userInfo.avatarUrl || '',
              nickName: userInfo.nickName || userInfo.nickname || '心屿岛民',
              updateTime: new Date().toISOString()
            }
          })

        console.log('云端更新结果:', {
          stats: result.stats,
          errMsg: result.errMsg
        })

        // 检查更新是否成功
        if (result.stats && result.stats.updated > 0) {
          console.log('✅ 用户信息已成功更新到云端')
        } else if (result.stats && result.stats.updated === 0) {
          // 没有更新任何记录，可能是首次创建
          console.log('⚠️ 云端没有找到用户记录，尝试创建新记录')
          await this.createNewUserRecord(db, openid, userInfo)
        }
      } catch (dbError) {
        console.error('❌ 云数据库更新失败:', dbError)
        console.error('错误码:', dbError.errCode)
        console.error('错误信息:', dbError.errMsg)

        // 如果是权限错误或记录不存在，尝试创建新记录
        if (dbError.errCode === -1 || dbError.errMsg && dbError.errMsg.includes('record not found')) {
          console.log('尝试创建新用户记录')
          await this.createNewUserRecord(db, openid, userInfo)
        } else {
          wx.showToast({
            title: '云端同步失败: ' + (dbError.errMsg || '未知错误'),
            icon: 'none',
            duration: 2000
          })
        }
      }

    } catch (e) {
      console.error('❌ 保存用户信息到云端失败:', e)
      wx.showToast({
        title: '云端同步失败',
        icon: 'none'
      })
    }
  },

  /**
   * 创建新用户记录
   */
  async createNewUserRecord(db, openid, userInfo) {
    try {
      await db.collection('users').add({
        data: {
          avatarUrl: userInfo.avatarUrl || '',
          nickName: userInfo.nickName || userInfo.nickname || '心屿岛民',
          createTime: new Date().toISOString(),
          updateTime: new Date().toISOString()
        }
      })
      console.log('✅ 新用户记录已创建')
    } catch (e) {
      console.error('❌ 创建用户记录失败:', e)
      throw e
    }
  }
})
