// services/card_service.js
/**
 * 卡片存储服务
 * 封装卡片的云数据库增删改查逻辑
 * 迁移自本地存储，保持接口兼容（返回 Promise）
 */

const sm2 = require('../utils/sm2.js')

// 云数据库集合名称
const COLLECTION_NAME = 'mindisland_cards'

/**
 * 初始化云数据库实例
 * @returns {Object} 云数据库实例
 */
function getDB() {
  return wx.cloud.database()
}

/**
 * 获取当前用户 OpenID
 * @returns {string|null} 用户 OpenID
 */
function getOpenID() {
  const app = getApp()
  return app.globalData.openid || null
}

/**
 * 创建新卡片
 * @param {string} question - 问题
 * @param {string} answer - 答案
 * @returns {Promise<Object|null>} 创建的卡片对象，失败返回 null
 */
function createCard(question, answer) {
  return new Promise((resolve, reject) => {
    if (!question || !answer) {
      console.error('问题和答案不能为空')
      resolve(null)
      return
    }

    const openid = getOpenID()
    if (!openid) {
      console.error('用户未登录')
      resolve(null)
      return
    }

    const today = new Date().toISOString().split('T')[0]

    const newCard = {
      question,
      answer,
      interval: 1,           // 初始间隔为 1 天
      easiness: 2.5,         // 初始难度因子
      nextReviewDate: today, // 默认今天复习
      createdAt: new Date().toISOString()
    }

    getDB().collection(COLLECTION_NAME).add({
      data: newCard
    })
    .then(res => {
      resolve({
        _id: res._id,
        ...newCard
      })
    })
    .catch(err => {
      console.error('创建卡片失败:', err)
      resolve(null)
    })
  })
}

/**
 * 获取所有卡片
 * @returns {Promise<Array>} 卡片数组
 */
function getAllCards() {
  return new Promise((resolve) => {
    const openid = getOpenID()
    if (!openid) {
      console.error('用户未登录')
      resolve([])
      return
    }

    getDB().collection(COLLECTION_NAME)
      .where({
        _openid: openid
      })
      .orderBy('createdAt', 'desc')
      .get()
      .then(res => {
        const cards = res.data || []
        // 将 _id 映射为 id 以保持兼容
        const cardsWithId = cards.map(card => ({
          id: card._id,
          ...card
        }))
        resolve(cardsWithId)
      })
      .catch(err => {
        console.error('获取卡片失败:', err)
        resolve([])
      })
  })
}

/**
 * 根据 ID 获取单张卡片
 * @param {string} cardId - 卡片 ID
 * @returns {Promise<Object|null>} 卡片对象，不存在返回 null
 */
function getCardById(cardId) {
  return new Promise((resolve) => {
    const openid = getOpenID()
    if (!openid) {
      console.error('用户未登录')
      resolve(null)
      return
    }

    getDB().collection(COLLECTION_NAME)
      .where({
        _openid: openid,
        _id: cardId
      })
      .get()
      .then(res => {
        const cards = res.data || []
        if (cards.length > 0) {
          resolve({
            id: cards[0]._id,
            ...cards[0]
          })
        } else {
          resolve(null)
        }
      })
      .catch(err => {
        console.error('获取卡片失败:', err)
        resolve(null)
      })
  })
}

/**
 * 获取今日需要复习的卡片
 * @returns {Promise<Array>} 今日待复习卡片数组
 */
function getTodayCards() {
  return new Promise((resolve) => {
    const openid = getOpenID()
    if (!openid) {
      console.error('用户未登录')
      resolve([])
      return
    }

    const today = new Date().toISOString().split('T')[0]

    getDB().collection(COLLECTION_NAME)
      .where({
        _openid: openid,
        nextReviewDate: getDB().command.lte(today)
      })
      .orderBy('nextReviewDate', 'asc')
      .get()
      .then(res => {
        const cards = res.data || []
        // 将 _id 映射为 id 以保持兼容
        const cardsWithId = cards.map(card => ({
          id: card._id,
          ...card
        }))
        resolve(cardsWithId)
      })
      .catch(err => {
        console.error('获取今日卡片失败:', err)
        resolve([])
      })
  })
}

/**
 * 复习后更新卡片（调用 SM-2 算法）
 * @param {string} cardId - 卡片 ID
 * @param {number} quality - 复习质量评分 (0-5)
 * @returns {Promise<Object|null>} 更新后的卡片对象，失败返回 null
 */
function updateCardAfterReview(cardId, quality) {
  return new Promise((resolve) => {
    const openid = getOpenID()
    if (!openid) {
      console.error('用户未登录')
      resolve(null)
      return
    }

    // 先获取当前卡片数据
    getDB().collection(COLLECTION_NAME)
      .where({
        _openid: openid,
        _id: cardId
      })
      .get()
      .then(res => {
        const cards = res.data || []
        if (cards.length === 0) {
          console.error('卡片不存在:', cardId)
          resolve(null)
          return
        }

        const card = cards[0]

        // 调用 SM-2 算法计算下一次复习时间
        const result = sm2.calculateNextReview(quality, card.interval, card.easiness)

        // 更新卡片数据
        const updateData = {
          interval: result.nextInterval,
          easiness: result.newEasiness,
          nextReviewDate: result.nextReviewDate,
          lastReviewAt: new Date().toISOString()
        }

        return getDB().collection(COLLECTION_NAME).doc(cardId).update({
          data: updateData
        })
      })
      .then(() => {
        // 返回更新后的卡片
        return getCardById(cardId)
      })
      .then(updatedCard => {
        resolve(updatedCard)
      })
      .catch(err => {
        console.error('更新卡片失败:', err)
        resolve(null)
      })
  })
}

/**
 * 更新卡片内容
 * @param {string} cardId - 卡片 ID
 * @param {Object} data - 要更新的数据
 * @returns {Promise<Object|null>} 更新后的卡片对象，失败返回 null
 */
function updateCard(cardId, data) {
  return new Promise((resolve) => {
    const openid = getOpenID()
    if (!openid) {
      console.error('用户未登录')
      resolve(null)
      return
    }

    // 只允许更新特定字段
    const allowedFields = ['question', 'answer']
    const updateData = {}

    for (const field of allowedFields) {
      if (data[field] !== undefined) {
        updateData[field] = data[field]
      }
    }

    if (Object.keys(updateData).length === 0) {
      console.error('没有有效的更新字段')
      resolve(null)
      return
    }

    getDB().collection(COLLECTION_NAME).doc(cardId).update({
      data: updateData
    })
    .then(() => {
      // 返回更新后的卡片
      return getCardById(cardId)
    })
    .then(updatedCard => {
      resolve(updatedCard)
    })
    .catch(err => {
      console.error('更新卡片失败:', err)
      resolve(null)
    })
  })
}

/**
 * 删除卡片
 * @param {string} cardId - 卡片 ID
 * @returns {Promise<boolean>} 删除成功返回 true，失败返回 false
 */
function deleteCard(cardId) {
  return new Promise((resolve) => {
    const openid = getOpenID()
    if (!openid) {
      console.error('用户未登录')
      resolve(false)
      return
    }

    getDB().collection(COLLECTION_NAME).doc(cardId).remove()
      .then(() => {
        resolve(true)
      })
      .catch(err => {
        console.error('删除卡片失败:', err)
        resolve(false)
      })
  })
}

/**
 * 获取卡片统计信息
 * @returns {Promise<Object>} 统计数据
 */
function getCardStats() {
  return new Promise((resolve) => {
    const openid = getOpenID()
    if (!openid) {
      console.error('用户未登录')
      resolve({
        total: 0,
        todayReview: 0,
        newCards: 0,
        learning: 0,
        mastered: 0
      })
      return
    }

    const today = new Date().toISOString().split('T')[0]

    // 获取所有卡片
    getDB().collection(COLLECTION_NAME)
      .where({
        _openid: openid
      })
      .get()
      .then(res => {
        const cards = res.data || []

        // 计算今日需要复习的卡片
        const todayCards = cards.filter(c => c.nextReviewDate <= today)

        const stats = {
          total: cards.length,
          todayReview: todayCards.length,
          newCards: cards.filter(c => c.interval === 1 && !c.lastReviewAt).length,
          learning: cards.filter(c => c.interval > 1 && c.interval < 7).length,
          mastered: cards.filter(c => c.interval >= 7).length
        }

        resolve(stats)
      })
      .catch(err => {
        console.error('获取统计失败:', err)
        resolve({
          total: 0,
          todayReview: 0,
          newCards: 0,
          learning: 0,
          mastered: 0
        })
      })
  })
}

module.exports = {
  createCard,
  getAllCards,
  getCardById,
  getTodayCards,
  updateCardAfterReview,
  updateCard,
  deleteCard,
  getCardStats
}
