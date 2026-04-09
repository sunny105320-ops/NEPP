// pages/breathe/breathe.js
// 呼吸模式选择页
const breatheService = require('../../services/breathe_service.js')

Page({
  data: {
    // 可用的呼吸模式
    modes: [
      {
        key: breatheService.BREATH_MODES.BALANCE,
        ...breatheService.MODE_INFO.balance
      },
      {
        key: breatheService.BREATH_MODES.RELIEVE,
        ...breatheService.MODE_INFO.relieve
      }
    ],

    // 统计数据
    totalSessions: 0,
    todayMinutes: 0,
    todaySessions: 0,
    recentRecords: [],

    // 模式名称映射
    modeNames: {
      'balance': '平衡放松',
      'relieve': '舒缓解压'
    }
  },

  /**
   * 页面加载
   */
  onLoad() {
    this.loadStats()
  },

  /**
   * 页面显示时加载统计数据（确保从训练页面返回时数据刷新）
   */
  onShow() {
    this.loadStats()
  },

  /**
   * 选择呼吸模式
   * @param {Object} e - 事件对象
   */
  onModeSelect(e) {
    const mode = e.currentTarget.dataset.mode
    wx.navigateTo({
      url: `/pages/breathe-config/breathe-config?mode=${mode}`
    })
  },

  /**
   * 加载训练统计数据
   */
  loadStats() {
    // 获取统计数据
    const stats = breatheService.getTrainingStats()

    // 获取最近记录
    const records = breatheService.getRecentRecords(10)

    // 格式化记录日期
    const formattedRecords = records.map(record => ({
      ...record,
      createdAt: this.formatDate(record.createdAt)
    }))

    this.setData({
      totalSessions: stats.totalSessions,
      todayMinutes: stats.todayMinutes,
      todaySessions: stats.todaySessions,
      recentRecords: formattedRecords
    })
  },

  /**
   * 格式化日期显示
   * @param {string} isoString - ISO 日期字符串
   * @returns {string} 格式化后的日期
   */
  formatDate(isoString) {
    const date = new Date(isoString)
    const month = (date.getMonth() + 1).toString().padStart(2, '0')
    const day = date.getDate().toString().padStart(2, '0')
    const hours = date.getHours().toString().padStart(2, '0')
    const minutes = date.getMinutes().toString().padStart(2, '0')
    return `${month}-${day} ${hours}:${minutes}`
  },

  /**
   * 清空所有训练记录
   */
  onClearRecords() {
    wx.showModal({
      title: '确认清空',
      content: '确定要清空所有训练记录吗？',
      success: (res) => {
        if (res.confirm) {
          try {
            wx.removeStorageSync('breathe_records')
            this.loadStats()
            wx.showToast({
              title: '已清空',
              icon: 'success'
            })
          } catch (e) {
            wx.showToast({
              title: '清空失败',
              icon: 'error'
            })
          }
        }
      }
    })
  }
})
