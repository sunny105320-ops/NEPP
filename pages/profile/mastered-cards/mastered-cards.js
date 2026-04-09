// pages/profile/mastered-cards/mastered-cards.js
/**
 * 已掌握卡片页面
 * 展示用户在口袋卡片模块中已掌握的所有卡片
 */

Page({
  data: {
    // 学科分类名称映射
    categoryNames: {
      politics: '政治',
      english: '英语',
      math: '数学'
    },

    // 学科分类图标映射
    categoryIcons: {
      politics: '🏛️',
      english: '📚',
      math: '🔢'
    },

    // 已掌握的卡片列表
    masteredCards: [],

    // 总卡片库（与 cards.js 保持一致）
    cardLibrary: [
      // 政治卡片
      {
        id: 'politics_001',
        category: 'politics',
        front: '马克思主义的物质观是什么？',
        back: '物质是标志客观实在的哲学范畴，这种客观实在是人通过感觉感知的，它不依赖于我们的感觉而存在，为我们的感觉所复写、摄影、反映。',
        mastered: false
      },
      {
        id: 'politics_002',
        category: 'politics',
        front: '矛盾普遍性和特殊性的关系是什么？',
        back: '矛盾的普遍性是指矛盾存在于一切事物发展过程中，每一事物的发展过程中存在着自始至终的矛盾运动。矛盾的特殊性是指具体事物在其运动中的矛盾及每一矛盾的各个方面都有其特点。\n\n关系：普遍性寓于特殊性之中，特殊性包含普遍性。',
        mastered: false
      },
      {
        id: 'politics_003',
        category: 'politics',
        front: '实践在认识中的决定作用有哪些？',
        back: '1. 实践是认识的来源\n2. 实践是认识发展的动力\n3. 实践是检验认识真理性的唯一标准\n4. 实践是认识的目的',
        mastered: false
      },

      // 英语卡片
      {
        id: 'english_001',
        category: 'english',
        front: 'abandon',
        back: 'v. 放弃，抛弃\n\n例句：He abandoned his wife and children.\n他抛弃了妻儿。\n\n同义词：desert, forsake',
        mastered: false
      },
      {
        id: 'english_002',
        category: 'english',
        front: 'capacity',
        back: 'n. 容量，能力\n\n例句：This theater has a seating capacity of 500.\n这家剧院有500个座位。\n\n同义词：ability, capability',
        mastered: false
      },
      {
        id: 'english_003',
        category: 'english',
        front: 'decline',
        back: 'v. 下降，衰退；婉拒\n\n例句：Birth rates have declined.\n出生率下降了。\n\n同义词：decrease, refuse',
        mastered: false
      },

      // 数学卡片
      {
        id: 'math_001',
        category: 'math',
        front: '求极限 lim(x→0) (sin x / x) = ?',
        back: '= 1\n\n这是重要极限之一，证明可以使用夹逼准则（ squeeze theorem ）或洛必达法则。\n\n应用：在求三角函数相关的极限时经常用到。',
        mastered: false
      },
      {
        id: 'math_002',
        category: 'math',
        front: '导数的定义是什么？',
        back: "f'(x₀) = lim(Δx→0) [f(x₀+Δx) - f(x₀)] / Δx\n\n几何意义：函数曲线在该点的切线斜率\n\n物理意义：瞬时变化率",
        mastered: false
      },
      {
        id: 'math_003',
        category: 'math',
        front: '不定积分 ∫xⁿ dx 的公式（n≠-1）',
        back: '= xⁿ⁺¹/(n+1) + C\n\n注意：n = -1 时，∫x⁻¹ dx = ln|x| + C\n\nC 为任意常数，不定积分的结果是一族函数。',
        mastered: false
      }
    ]
  },

  /**
   * 生命周期函数--监听页面显示
   */
  onShow() {
    this.loadMasteredCards()
  },

  /**
   * 加载已掌握的卡片（从云数据库）
   */
  loadMasteredCards() {
    wx.showLoading({ title: '加载中...' })

    try {
      // 1. 从本地缓存获取已掌握的卡片 ID 列表
      const masteredIds = wx.getStorageSync('mastered_card_ids') || []

      if (masteredIds.length === 0) {
        this.setData({ masteredCards: [] })
        wx.hideLoading()
        return
      }

      // 2. 从云数据库查询已掌握的卡片详情
      const db = wx.cloud.database()

      // 云数据库的 in 查询最多支持 20 个，需要分批查询
      const batchSize = 20
      const batches = []
      for (let i = 0; i < masteredIds.length; i += batchSize) {
        batches.push(masteredIds.slice(i, i + batchSize))
      }

      let allCards = []

      // 依次查询每一批
      const _ = db.command
      Promise.all(batches.map(batch => {
        return new Promise((resolve, reject) => {
          db.collection('cards_library')
            .where({
              _id: _.in(batch)
            })
            .get()
            .then(res => {
              resolve(res.data)
            })
            .catch(err => {
              console.error('查询卡片失败:', err)
              resolve([])
            })
        })
      }))
      .then(results => {
        // 合并所有查询结果
        results.forEach(batch => {
          allCards = allCards.concat(batch)
        })

        // 3. 按学科分类并排序
        const categoryOrder = { politics: 1, english: 2, math: 3 }
        allCards.sort((a, b) => {
          if (categoryOrder[a.category] !== categoryOrder[b.category]) {
            return categoryOrder[a.category] - categoryOrder[b.category]
          }
          return 0
        })

        // 4. 更新页面数据
        this.setData({
          masteredCards: allCards
        })

        console.log('✅ 已加载已掌握卡片:', allCards.length, '张')
        wx.hideLoading()
      })
      .catch(err => {
        console.error('❌ 加载已掌握卡片失败:', err)
        wx.hideLoading()
        wx.showToast({
          title: '加载失败',
          icon: 'none'
        })
      })

    } catch (e) {
      console.error('❌ 加载已掌握卡片异常:', e)
      wx.hideLoading()
      wx.showToast({
        title: '加载失败',
        icon: 'none'
      })
    }
  },

  /**
   * 跳转到口袋卡片页面
   */
  goToCards() {
    wx.switchTab({
      url: '/pages/cards/cards'
    })
  }
})
