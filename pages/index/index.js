// pages/index/index.js
Page({
  data: {
    // 问候语列表
    greetings: [
      '今天也要好好照顾自己哦',
      '深呼吸，你比想象中更坚强',
      '给自己一个拥抱吧'
    ],
    // 当前显示的问候语
    greeting: '',
    // 心灵鸡汤
    quote: '愿你眼里的星星，永远闪亮；愿你心里的光芒，温暖如初。'
  },

  onLoad(options) {
    // 随机选择一句问候语
    this.setRandomGreeting()
  },

  onReady() {
    // 页面初次渲染完成
  },

  onShow() {
    // 页面显示
  },

  onHide() {
    // 页面隐藏
  },

  onUnload() {
    // 页面卸载
  },

  // 随机设置问候语
  setRandomGreeting() {
    const greetings = this.data.greetings
    const randomIndex = Math.floor(Math.random() * greetings.length)
    this.setData({ greeting: greetings[randomIndex] })
  },

  // 点击放松按钮，跳转到呼吸页面
  onBreatheTap() {
    wx.navigateTo({
      url: '/pages/breathe/breathe'
    })
  },

  // 跳转到研友日历
  onCalendarTap() {
    wx.navigateTo({
      url: '/pages/calendar/calendar'
    })
  }
})
