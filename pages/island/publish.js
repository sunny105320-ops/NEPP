// pages/island/publish.js
const islandService = require('../../services/island_service.js')

Page({
  data: {
    content: '',
    selectedCategory: '',
    images: [], // 存储已上传的图片 URL
    uploadingImages: [] // 存储正在上传的临时路径
  },

  /**
   * 选择分类
   */
  onSelectCategory(e) {
    const category = e.currentTarget.dataset.category
    this.setData({ selectedCategory: category })
  },

  /**
   * 内容输入
   */
  onContentInput(e) {
    this.setData({ content: e.detail.value })
  },

  /**
   * 选择图片
   */
  async onChooseImage() {
    const remainCount = 4 - this.data.images.length

    try {
      const res = await wx.chooseMedia({
        count: remainCount,
        mediaType: ['image'],
        sourceType: ['album', 'camera'],
        sizeType: ['compressed'],
        camera: 'back'
      })

      if (res.tempFiles && res.tempFiles.length > 0) {
        wx.showLoading({ title: '上传中...' })

        // 上传所有选中的图片
        const uploadPromises = res.tempFiles.map(file => this.uploadImage(file.tempFilePath))

        try {
          const uploadedUrls = await Promise.all(uploadPromises)

          // 过滤掉上传失败的图片
          const validUrls = uploadedUrls.filter(url => url !== null)

          this.setData({
            images: [...this.data.images, ...validUrls]
          })

          wx.hideLoading()

          if (validUrls.length < res.tempFiles.length) {
            wx.showToast({
              title: '部分图片上传失败',
              icon: 'none'
            })
          } else {
            wx.showToast({
              title: '上传成功',
              icon: 'success',
              duration: 1000
            })
          }
        } catch (error) {
          console.error('图片上传失败:', error)
          wx.hideLoading()
          wx.showToast({
            title: '上传失败，请重试',
            icon: 'none'
          })
        }
      }
    } catch (error) {
      console.error('选择图片失败:', error)
    }
  },

  /**
   * 上传单张图片到云存储
   */
  uploadImage(tempFilePath) {
    return new Promise((resolve) => {
      const cloudPath = `island_images/${Date.now()}_${Math.random().toString(36).substr(2, 9)}.jpg`

      wx.cloud.uploadFile({
        cloudPath: cloudPath,
        filePath: tempFilePath,
        success: res => {
          // 200 或 204 都表示上传成功（204 No Content 是微信云存储的正常返回）
          if (res.statusCode === 200 || res.statusCode === 204) {
            console.log('图片上传成功:', res.fileID)
            resolve(res.fileID)
          } else {
            console.error('图片上传失败:', res)
            resolve(null)
          }
        },
        fail: err => {
          console.error('图片上传失败:', err)
          resolve(null)
        }
      })
    })
  },

  /**
   * 删除图片
   */
  onRemoveImage(e) {
    const index = e.currentTarget.dataset.index
    const images = [...this.data.images]
    images.splice(index, 1)
    this.setData({ images })
  },

  /**
   * 提交发布
   */
  async onSubmit() {
    // 检查是否已注册
    const app = getApp()
    const isRegistered = await app.requireRegistration()
    if (!isRegistered) {
      return // 用户被跳转到注册页，直接返回
    }
    const { content, selectedCategory, images } = this.data

    if (!selectedCategory) {
      wx.showToast({
        title: '请选择分类',
        icon: 'none'
      })
      return
    }

    if (!content.trim()) {
      wx.showToast({
        title: '请输入内容',
        icon: 'none'
      })
      return
    }

    wx.showLoading({ title: '发布中...' })

    // 发布帖子（包含图片）
    try {
      const newPost = await islandService.addPost({
        content,
        category: selectedCategory,
        images: images // 添加图片数组
      })

      if (newPost) {
        wx.hideLoading()
        wx.showToast({
          title: '发布成功',
          icon: 'success'
        })
        setTimeout(() => {
          wx.navigateBack()
        }, 1500)
      } else {
        wx.hideLoading()
        wx.showToast({
          title: '发布失败',
          icon: 'none'
        })
      }
    } catch (error) {
      console.error('发布失败:', error)
      wx.hideLoading()
      wx.showToast({
        title: '发布失败，请重试',
        icon: 'none'
      })
    }
  }
})
