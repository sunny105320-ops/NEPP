// pages/profile/settings.js
Page({
  data: {
    // 接收温柔推送
    gentlePush: true,
    // AI 陪伴性格选项
    personalityOptions: ['温暖倾听者', '理性分析师', '阳光鼓励师'],
    // 当前选中的性格索引
    personalityIndex: 0
  },

  onLoad() {
    this.loadSettings()
  },

  /**
   * 加载设置
   */
  loadSettings() {
    try {
      const settings = wx.getStorageSync('user_settings') || {}
      const personality = settings.aiPersonality || '温暖倾听者'
      const personalityIndex = this.data.personalityOptions.indexOf(personality)

      this.setData({
        nightMode: settings.nightMode || false,
        gentlePush: settings.gentlePush !== false,
        personalityIndex: personalityIndex >= 0 ? personalityIndex : 0
      })
    } catch (e) {
      console.error('读取设置失败:', e)
    }
  },

  /**
   * 保存设置
   */
  saveSettings() {
    try {
      wx.setStorageSync('user_settings', {
        gentlePush: this.data.gentlePush,
        aiPersonality: this.data.personalityOptions[this.data.personalityIndex]
      })
    } catch (e) {
      console.error('保存设置失败:', e)
    }
  },

  /**
   * 切换温柔推送
   */
  toggleGentlePush(e) {
    this.setData({
      gentlePush: e.detail.value
    })
    this.saveSettings()
  },

  /**
   * 选择 AI 陪伴性格
   */
  pickPersonality(e) {
    this.setData({
      personalityIndex: e.detail.value
    })
    this.saveSettings()
  }
})
