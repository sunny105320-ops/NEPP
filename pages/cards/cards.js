// pages/cards/cards.js
/**
 * 口袋卡片页面 - 考研知识记忆闪卡
 */

Page({
  /**
   * 页面的初始数据
   */
  data: {
    // 学科分类名称映射
    categoryNames: {
      politics: '政治',
      english: '英语',
      math: '数学'
    },

    // 当前选中的学科分类
    currentCategory: 'politics',

    // 卡片数据库（运行时初始化）
    cardLibrary: [],

    // 当前显示的卡片列表（过滤后）
    displayCards: [],

    // 当前卡片索引
    currentIndex: 0,

    // 当前显示的卡片
    currentCard: null,

    // 是否翻转（显示背面）
    isFlipped: false,

    // 是否显示按钮组
    showButtons: false,

    // 已掌握的卡片数量
    masteredCount: 0
  },

  /**
   * 生命周期函数--监听页面加载
   */
  onLoad(options) {
    // 1. 从本地缓存读取已掌握的卡片 ID 列表
    const masteredIds = wx.getStorageSync('mastered_card_ids') || []

    // 2. 从云数据库同步已掌握卡片 ID（如果有）
    this.syncMasteredCardsFromCloud(masteredIds)
  },

  /**
   * 生命周期函数--监听页面显示
   */
  onShow() {
    // 每次显示页面时重新同步数据（确保最新状态）
    const masteredIds = wx.getStorageSync('mastered_card_ids') || []
    this.syncMasteredCardsFromCloud(masteredIds)
  },

  /**
   * 从云端同步已掌握卡片 ID 并初始化卡片库
   * @param {Array} localMasteredIds - 本地缓存的已掌握卡片 ID
   */
  syncMasteredCardsFromCloud(localMasteredIds) {
    const db = wx.cloud.database()
    const app = getApp()

    // 合并本地和云端的已掌握卡片 ID
    let masteredIds = [...localMasteredIds]

    // 如果有 openid，从云端获取
    if (app.globalData.openid) {
      db.collection('user_stats').where({
        _openid: app.globalData.openid
      }).field({
        masteredCardIds: true,
        masteredCardsCount: true
      }).get({
        success: res => {
          if (res.data.length > 0) {
            const cloudMasteredIds = res.data[0].masteredCardIds || []
            const cloudCount = res.data[0].masteredCardsCount || 0

            // 合并云端和本地的 ID（去重）
            masteredIds = [...new Set([...localMasteredIds, ...cloudMasteredIds])]

            // 如果云端有新的数据，更新本地缓存
            if (cloudMasteredIds.length > 0) {
              wx.setStorageSync('mastered_card_ids', masteredIds)
            }

            // 更新统计
            this.setData({
              masteredCount: cloudCount
            })
          }
          // 初始化卡片库（从云端拉取当前分类）
          this.loadCardsFromCloud(this.data.currentCategory, masteredIds)
        },
        fail: err => {
          console.error('获取云端数据失败:', err)
          // 【修改这里】云端获取失败，依然尝试拉取题库
          this.loadCardsFromCloud(this.data.currentCategory, masteredIds)
        }
      })
    } else {
      // 没有 openid，直接拉取题库
      this.loadCardsFromCloud(this.data.currentCategory, masteredIds)
    }
  },

  /**
   * 初始化卡片库（根据已掌握 ID 同步状态）
   * @param {Array} masteredIds - 已掌握的卡片 ID 列表
   */
  /**
   * 从云端题库随机抽取 20 张卡片
   * @param {String} category - 当前学科分类
   * @param {Array} masteredIds - 已掌握的卡片 ID 列表
   */
  loadCardsFromCloud(category, masteredIds) {
    wx.showLoading({ title: '抽取题库中...' })
    const db = wx.cloud.database()

    db.collection('cards_library')
      .aggregate()
      .match({ category: category })
      .sample({ size: 20 }) // 每次随机抽 20 题
      .end()
      .then(res => {
        // 同步掌握状态，并兼容云数据库的 _id 字段
        const syncedList = res.list.map(card => {
          const cardId = card._id || card.id
          return {
            ...card,
            id: cardId, 
            mastered: masteredIds.includes(cardId)
          }
        })

        // 过滤出未掌握的卡片用于展示
        const filteredCards = syncedList.filter(card => !card.mastered)

        // 更新 data
        this.setData({
          cardLibrary: syncedList,
          currentCategory: category,
          displayCards: filteredCards,
          currentIndex: 0,
          currentCard: filteredCards.length > 0 ? filteredCards[0] : null,
          isFlipped: false,
          showButtons: false
        })
        wx.hideLoading()
      })
      .catch(err => {
        console.error('获取题库失败:', err)
        wx.hideLoading()
        wx.showModal({
          title: '题库加载失败',
          content: '失败原因：' + (err.errMsg || err.message || JSON.stringify(err)),
          showCancel: false,
          confirmText: '知道了'
        })
      })
  },
  /**
   * 切换学科分类
   * @param {Object} e - 事件对象
   */
  switchCategory(e) {
    const category = e.currentTarget.dataset.category
    const masteredIds = wx.getStorageSync('mastered_card_ids') || []
    
    // 切换分类时，直接去云端重新抽取该分类的 20 道题
    this.loadCardsFromCloud(category, masteredIds)
  },

  /**
   * 点击卡片 - 翻转显示答案
   */
  onCardTap() {
    const { currentCard, showButtons } = this.data

    if (!currentCard || showButtons) return

    this.setData({
      isFlipped: true,
      showButtons: true
    })
  },

  /**
   * 已掌握按钮
   */
  onMastered() {
    const { currentCard, currentIndex, displayCards, cardLibrary, masteredCount } = this.data

    if (!currentCard) return

    // 1. 标记卡片为已掌握
    const updatedLibrary = cardLibrary.map(card => {
      if (card.id === currentCard.id) {
        return { ...card, mastered: true }
      }
      return card
    })

    // 2. 保存到本地缓存（持久化）
    const masteredIds = wx.getStorageSync('mastered_card_ids') || []
    if (!masteredIds.includes(currentCard.id)) {
      masteredIds.push(currentCard.id)
      wx.setStorageSync('mastered_card_ids', masteredIds)
    }

    // 3. 更新云数据库统计（同步到云端）
    this.updateMasteredCount(masteredCount + 1)

    // 4. 显示提示并切换到下一张
    wx.showToast({
      title: '🎉 已掌握！',
      icon: 'success',
      duration: 1000
    })

    // 延迟后切换到下一张
    setTimeout(() => {
      this.goToNextCard(updatedLibrary)
    }, 800)
  },

  /**
   * 需复习按钮
   */
  onNeedReview() {
    const { cardLibrary } = this.data

    // 重置翻转状态，直接切换到下一张
    wx.showToast({
      title: '🔄 继续加油',
      icon: 'none',
      duration: 1000
    })

    setTimeout(() => {
      this.goToNextCard(cardLibrary)
    }, 800)
  },

  /**
   * 切换到下一张卡片
   * @param {Array} updatedLibrary - 更新后的卡片库
   */
  goToNextCard(updatedLibrary) {
    const { currentIndex, displayCards, currentCategory } = this.data

    const nextIndex = currentIndex + 1
    const nextCard = displayCards[nextIndex] || null

    if (nextCard) {
      this.setData({
        cardLibrary: updatedLibrary,
        currentIndex: nextIndex,
        currentCard: nextCard,
        isFlipped: false,
        showButtons: false
      })
    } else {
      // 当前分类的卡片全部完成
      this.setData({
        cardLibrary: updatedLibrary,
        currentCard: null,
        displayCards: [],
        currentIndex: 0,
        isFlipped: false,
        showButtons: false
      })

      wx.showModal({
        title: '🎊 太棒了！',
        content: `${this.data.categoryNames[currentCategory]}卡片全部完成！\n\n试试其他学科吧？`,
        showCancel: true,
        confirmText: '切换学科',
        cancelText: '留在本页',
        success: (res) => {
          if (res.confirm) {
            // 切换到下一个学科
            const categories = ['politics', 'english', 'math']
            const currentIndex_cat = categories.indexOf(currentCategory)
            const nextCategory = categories[(currentIndex_cat + 1) % 3]
            this.switchCategory({ currentTarget: { dataset: { category: nextCategory } } })
          }
        }
      })
    }
  },

  /**
   * 更新云数据库中的已掌握统计
   * @param {number} count - 新的掌握数量
   */
  updateMasteredCount(count) {
    const db = wx.cloud.database()
    const app = getApp()

    if (!app.globalData.openid) {
      console.warn('未获取到 openid，无法更新统计')
      return
    }

    // 获取当前本地已掌握的卡片 ID 列表
    const masteredIds = wx.getStorageSync('mastered_card_ids') || []

    db.collection('user_stats').where({
      _openid: app.globalData.openid
    }).update({
      data: {
        masteredCardsCount: count,
        masteredCardIds: masteredIds,
        lastUpdateTime: new Date()
      },
      success: () => {
        this.setData({
          masteredCount: count
        })
      },
      fail: err => {
        console.error('更新统计数据失败:', err)

        // 如果记录不存在，尝试创建
        db.collection('user_stats').add({
          data: {
            masteredCardsCount: count,
            masteredCardIds: masteredIds,
            lastUpdateTime: new Date()
          },
          success: () => {
            this.setData({
              masteredCount: count
            })
          }
        })
      }
    })
  }
})
