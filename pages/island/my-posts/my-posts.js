// pages/island/my-posts/my-posts.js
Page({
  data: {
    posts: [],
    loading: true,
    currentOpenid: '',
    expandedPostIds: []
  },

  onLoad() {
    this.loadMyPosts()
  },

  onShow() {
    // 从详情页返回时刷新列表
    this.loadMyPosts()
  },

  /**
   * 加载我的帖子
   */
  async loadMyPosts() {
    wx.showLoading({ title: '加载中...' })

    try {
      const app = getApp()
      let currentOpenid = ''

      try {
        currentOpenid = await app.getOpenID()
      } catch (e) {
        console.log('获取 OpenID 失败:', e)
        wx.hideLoading()
        wx.showToast({
          title: '获取用户信息失败',
          icon: 'none'
        })
        return
      }

      const db = wx.cloud.database()

      // 查询当前用户发布的帖子
      const res = await db.collection('island_posts')
        .where({
          _openid: currentOpenid
        })
        .orderBy('createTime', 'desc')
        .limit(100)
        .get()

      const cloudPosts = res.data || []

      // 批量加载用户信息
      const uniqueOpenids = [...new Set(cloudPosts.map(post => post._openid))]
      const userInfoMap = await this.batchLoadUserInfo(uniqueOpenids)

      // 格式化帖子数据
      const formattedPosts = cloudPosts.map(post => {
        const huggedBy = post.huggedBy || []
        const isHugged = currentOpenid && huggedBy.includes(currentOpenid)
        const favBy = post.favBy || []
        const isFavorited = currentOpenid && favBy.includes(currentOpenid)

        // 获取用户信息
        const userInfo = userInfoMap[post._openid] || {
          avatarUrl: '',
          nickname: '心屿岛民'
        }

        // 优先使用帖子中存储的作者信息
        const authorInfo = post.authorInfo || userInfo

        // 优先使用新系统的 commentsCount（云函数累加），降级兼容旧数据
        let finalRepliesCount = 0;
        if (post.commentsCount !== undefined && post.commentsCount !== null) {
          finalRepliesCount = Number(post.commentsCount);
        } else if (post.replies && Array.isArray(post.replies)) {
          finalRepliesCount = post.replies.length;
        }

        return {
          ...post,
          _id: post._id || post.id,
          id: post.id || post._id,
          createdAt: this.formatTime(post.createTime || post.createdAt),
          categoryClass: this.getCategoryClass(post.category),
          repliesCount: finalRepliesCount,
          createTime: post.createTime || post.createdAt,
          isFolded: post.isFolded || false,
          hugsCount: Number(post.hugsCount) || 0,
          isHugged: isHugged,
          favCount: favBy.length,
          isFavorited: isFavorited,
          // 新增：作者信息
          authorAvatar: authorInfo.avatarUrl || '',
          authorNickname: authorInfo.nickName || authorInfo.nickname || '心屿岛民'
        }
      })

      this.setData({
        posts: formattedPosts,
        loading: false,
        currentOpenid
      })

      wx.hideLoading()
    } catch (error) {
      console.error('加载帖子失败:', error)
      wx.hideLoading()
      this.setData({ loading: false })
      wx.showToast({
        title: '加载失败',
        icon: 'none'
      })
    }
  },

  /**
   * 批量加载用户信息
   * @param {Array<string>} openids - 用户 openid 数组
   * @returns {Promise<Object>} 用户信息映射 { openid: { avatarUrl, nickname } }
   */
  async batchLoadUserInfo(openids) {
    if (!openids || openids.length === 0) {
      return {}
    }

    const userInfoMap = {}
    const batchSize = 20 // 微信云数据库 in 查询限制

    try {
      for (let i = 0; i < openids.length; i += batchSize) {
        const batch = openids.slice(i, i + batchSize)
        const db = wx.cloud.database()

        const res = await db.collection('users')
          .where({
            _openid: db.command.in(batch)
          })
          .get()

        // 构建用户信息映射
        if (res.data && res.data.length > 0) {
          res.data.forEach(user => {
            userInfoMap[user._openid] = {
              avatarUrl: user.avatarUrl || '',
              nickname: user.nickName || user.nickname || '心屿岛民'
            }
          })
        }
      }

      console.log('批量加载用户信息完成，共', Object.keys(userInfoMap).length, '个用户')
      return userInfoMap
    } catch (error) {
      console.error('批量加载用户信息失败:', error)
      return {}
    }
  },

  /**
   * 获取分类对应的 CSS 类名
   */
  getCategoryClass(category) {
    const classMap = {
      '树洞': 'category-treehole',
      '求助': 'category-help',
      '上岸': 'category-success'
    }
    return classMap[category] || ''
  },

  /**
   * 点击帖子卡片
   */
  onPostTap(e) {
    const postId = e.currentTarget.dataset.id
    const post = this.data.posts.find(p => p._id === postId)

    // 如果是折叠状态且未展开，则展开
    if (post && post.isFolded) {
      const expandedPostIds = [...this.data.expandedPostIds, postId]
      this.setData({ expandedPostIds })
      return
    }

    // 跳转到详情页
    wx.navigateTo({
      url: `/pages/island/detail/detail?id=${postId}`
    })
  },

  /**
   * 给帖子点赞/取消点赞
   */
  async onHug(e) {
    const postId = e.currentTarget.dataset.id

    try {
      const res = await wx.cloud.callFunction({
        name: 'toggleHug',
        data: { postId }
      })

      if (res.result.success) {
        const { isHugged, hugsCount } = res.result.data

        // 更新本地显示
        const posts = this.data.posts.map(post => {
          if (post._id === postId) {
            return {
              ...post,
              hugsCount: hugsCount,
              isHugged: isHugged
            }
          }
          return post
        })

        this.setData({ posts })

        wx.showToast({
          title: isHugged ? '已点赞' : '已取消',
          icon: isHugged ? 'success' : 'none',
          duration: 1000
        })
      } else {
        throw new Error(res.result.errorMsg || '操作失败')
      }
    } catch (error) {
      console.error('点赞操作失败:', error)
      wx.showToast({
        title: '操作失败',
        icon: 'none'
      })
    }
  },

  /**
   * 收藏/取消收藏帖子
   */
  async onToggleFavorite(e) {
    const postId = e.currentTarget.dataset.id
    const index = this.data.posts.findIndex(p => p._id === postId)

    if (index === -1) return

    const post = this.data.posts[index]
    const oldFav = post.isFavorited

    // 乐观更新
    this.setData({
      [`posts[${index}].isFavorited`]: !oldFav,
      [`posts[${index}].favCount`]: oldFav ? Math.max(0, post.favCount - 1) : post.favCount + 1
    })

    try {
      const res = await wx.cloud.callFunction({
        name: 'toggleFavorite',
        data: { postId }
      })

      if (res.result.success) {
        const { isFavorited } = res.result.data

        // 使用服务器返回的准确值微调
        this.setData({
          [`posts[${index}].isFavorited`]: isFavorited,
          [`posts[${index}].favCount`]: isFavorited ? Math.max(0, post.favCount + 1) : Math.max(0, post.favCount - 1)
        })

        wx.showToast({
          title: isFavorited ? '已收藏' : '已取消',
          icon: isFavorited ? 'success' : 'none',
          duration: 1000
        })
      } else {
        throw new Error(res.result.errorMsg || '操作失败')
      }
    } catch (error) {
      // 回滚UI状态
      this.setData({
        [`posts[${index}].isFavorited`]: oldFav,
        [`posts[${index}].favCount`]: post.favCount
      })

      console.error('收藏操作失败:', error)
      wx.showToast({
        title: '操作失败',
        icon: 'none'
      })
    }
  },

  /**
   * 跳转到发布页面
   */
  onPublish() {
    wx.navigateTo({
      url: '/pages/island/publish'
    })
  },

  /**
   * 格式化时间显示
   */
  formatTime(isoString) {
    if (!isoString) return ''

    const date = new Date(isoString)
    const now = new Date()
    const diff = now - date
    const minutes = Math.floor(diff / 60000)
    const hours = Math.floor(diff / 3600000)
    const days = Math.floor(diff / 86400000)

    if (minutes < 1) return '刚刚'
    if (minutes < 60) return `${minutes}分钟前`
    if (hours < 24) return `${hours}小时前`
    if (days < 7) return `${days}天前`

    const month = date.getMonth() + 1
    const day = date.getDate()
    return `${month}月${day}日`
  }
})
