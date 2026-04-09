// pages/breathe-stats/breathe-stats.js
// 呼吸训练统计页
const breatheService = require('../../services/breathe_service.js')

Page({
  data: {
    // 统计数据
    totalSessions: 0,
    todayMinutes: 0,
    todaySessions: 0,

    // 最近记录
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
    this.loadData()
  },

  /**
   * 页面显示时重新加载数据
   */
  onShow() {
    this.loadData()
  },

  /**
   * 加载统计数据
   */
  loadData() {
    // 获取统计数据
    const stats = breatheService.getTrainingStats()

    // 获取最近记录
    const records = breatheService.getRecentRecords(10)

    this.setData({
      totalSessions: stats.totalSessions,
      todayMinutes: stats.todayMinutes,
      todaySessions: stats.todaySessions,
      recentRecords: records
    })
  },

  /**
   * 清空所有记录
   */
  onClearRecords() {
    wx.showModal({
      title: '确认清空',
      content: '确定要清空所有训练记录吗？',
      success: (res) => {
        if (res.confirm) {
          try {
            wx.removeStorageSync('breathe_records')
            this.loadData()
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
