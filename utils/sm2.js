// utils/sm2.js
/**
 * SM-2 间隔重复算法（简化版）
 * 用于计算卡片复习的最佳时间间隔
 * 基于 SuperMemo 2 算法的核心思想
 */

/**
 * 计算下一次复习时间
 * @param {number} quality - 复习质量评分 (0-5)
 *   0: 完全忘记，1: 错误但有印象，2: 错误但容易想起
 *   3: 回答困难，4: 回答有些犹豫，5: 完美掌握
 * @param {number} currentInterval - 当前复习间隔（天）
 * @param {number} easiness - 难度因子，建议初始值 2.5，最小值 1.3
 * @returns {Object} 包含以下属性的对象：
 *   - nextInterval: 下一复习间隔（天）
 *   - newEasiness: 更新后的难度因子
 *   - nextReviewDate: 下次复习日期（ISO 字符串）
 */
function calculateNextReview(quality, currentInterval = 1, easiness = 2.5) {
  // 参数校验
  if (quality < 0 || quality > 5) {
    throw new Error('quality 必须在 0-5 之间')
  }
  if (currentInterval < 0) {
    throw new Error('currentInterval 不能为负数')
  }
  if (easiness < 1.3) {
    easiness = 1.3
  }

  let nextInterval
  let newEasiness = easiness

  // 如果评分低于 3，重置间隔为 1 天
  if (quality < 3) {
    nextInterval = 1
  } else {
    // 更新难度因子
    // 公式: EF' = EF + 0.1 - (5 - q) * 0.08
    // 其中 EF 是当前的 easiness factor，q 是 quality
    newEasiness = easiness + 0.1 - (5 - quality) * 0.08
    // 最小难度因子为 1.3
    newEasiness = Math.max(1.3, newEasiness)

    // 计算下一间隔
    nextInterval = currentInterval * newEasiness
    // 最大间隔不超过 30 天
    nextInterval = Math.min(30, Math.floor(nextInterval))

    // 至少为 1 天
    nextInterval = Math.max(1, nextInterval)
  }

  // 计算下次复习日期
  const nextReviewDate = new Date()
  nextReviewDate.setDate(nextReviewDate.getDate() + nextInterval)
  // 返回 ISO 格式日期字符串（只取日期部分）
  const nextReviewDateStr = nextReviewDate.toISOString().split('T')[0]

  return {
    nextInterval,
    newEasiness,
    nextReviewDate: nextReviewDateStr
  }
}

module.exports = {
  calculateNextReview
}
