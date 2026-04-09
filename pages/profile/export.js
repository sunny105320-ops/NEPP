// pages/profile/export.js
Page({
  data: {
    // 导出中状态
    isExporting: false
  },

  /**
   * 导出数据
   */
  exportData() {
    if (this.data.isExporting) return

    this.setData({ isExporting: true })

    try {
      // 收集所有数据
      const exportData = {
        records: wx.getStorageSync('study_records') || [],
        posts: wx.getStorageSync('island_posts') || [],
        settings: wx.getStorageSync('user_settings') || {},
        exportTime: new Date().toLocaleString('zh-CN')
      }

      // 转换为 JSON 字符串
      const jsonData = JSON.stringify(exportData, null, 2)

      // 复制到剪贴板
      wx.setClipboardData({
        data: jsonData,
        success: () => {
          wx.showModal({
            title: '导出成功！',
            content: '数据已复制到剪贴板，您可以粘贴到备忘录中妥善保存。',
            showCancel: false,
            confirmText: '我知道了'
          })
        },
        fail: () => {
          wx.showToast({
            title: '导出失败',
            icon: 'none'
          })
        },
        complete: () => {
          this.setData({ isExporting: false })
        }
      })
    } catch (e) {
      console.error('导出数据失败:', e)
      wx.showToast({
        title: '导出失败',
        icon: 'none'
      })
      this.setData({ isExporting: false })
    }
  }
})
