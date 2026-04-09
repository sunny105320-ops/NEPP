// pages/register/index.js
Page({
  data: {
    avatarUrl: '', // 用户选择的头像
    nickName: '', // 用户输入的昵称
    submitting: false // 提交中状态
  },

  /**
   * 选择头像
   */
  onChooseAvatar(e) {
    const { avatarUrl } = e.detail
    this.setData({ avatarUrl })
    console.log('选择头像:', avatarUrl)
  },

  /**
   * 昵称输入
   */
  onNicknameInput(e) {
    this.setData({ nickName: e.detail.value })
  },

  /**
   * 提交注册
   */
  async onSubmit() {
    const { avatarUrl, nickName } = this.data

    // 表单验证
    if (!avatarUrl) {
      wx.showToast({
        title: '请选择头像',
        icon: 'none'
      })
      return
    }

    if (!nickName || nickName.trim().length === 0) {
      wx.showToast({
        title: '请输入昵称',
        icon: 'none'
      })
      return
    }

    if (nickName.trim().length > 20) {
      wx.showToast({
        title: '昵称不能超过20个字符',
        icon: 'none'
      })
      return
    }

    this.setData({ submitting: true })

    try {
      const app = getApp()
      const openid = await app.getOpenID()

      if (!openid) {
        throw new Error('获取用户信息失败')
      }

      const db = wx.cloud.database()

      // 上传头像到云存储
      let cloudAvatarUrl = avatarUrl
      if (avatarUrl.startsWith('wxfile://')) {
        // 临时文件路径，需要上传到云存储
        try {
          const uploadRes = await wx.cloud.uploadFile({
            cloudPath: `avatars/${openid}_${Date.now()}.jpg`,
            filePath: avatarUrl
          })
          cloudAvatarUrl = uploadRes.fileID
          console.log('头像上传成功:', cloudAvatarUrl)
        } catch (uploadErr) {
          console.error('头像上传失败:', uploadErr)
          throw new Error('头像上传失败，请重试')
        }
      }

      // 更新用户信息
      const queryRes = await db.collection('users')
        .where({
          _openid: openid
        })
        .get()

      if (queryRes.data && queryRes.data.length > 0) {
        // 更新现有记录
        await db.collection('users').doc(queryRes.data[0]._id).update({
          data: {
            avatarUrl: cloudAvatarUrl,
            nickName: nickName.trim(),
            isRegistered: true,
            registeredAt: new Date().toISOString(),
            updateTime: new Date().toISOString()
          }
        })
      } else {
        // 创建新记录
        await db.collection('users').add({
          data: {
            avatarUrl: cloudAvatarUrl,
            nickName: nickName.trim(),
            isRegistered: true,
            registeredAt: new Date().toISOString(),
            createTime: new Date().toISOString(),
            updateTime: new Date().toISOString()
          }
        })
      }

      // 更新 globalData
      app.globalData.isRegistered = true
      app.globalData.userInfo = {
        avatarUrl: cloudAvatarUrl,
        nickName: nickName.trim()
      }

      // 缓存到本地
      wx.setStorageSync('user_info', {
        avatarUrl: cloudAvatarUrl,
        nickName: nickName.trim()
      })

      wx.showToast({
        title: '注册成功',
        icon: 'success'
      })

      // 延迟跳转到首页
      setTimeout(() => {
        wx.switchTab({
          url: '/pages/index/index'
        })
      }, 1500)

    } catch (error) {
      console.error('注册失败:', error)
      wx.showToast({
        title: error.message || '注册失败，请重试',
        icon: 'none'
      })
    } finally {
      this.setData({ submitting: false })
    }
  }
})
