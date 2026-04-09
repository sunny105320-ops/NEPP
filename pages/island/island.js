// pages/island/island.js
const islandService = require('../../services/island_service.js')
const app = getApp()

// 简易防抖函数
function debounce(fn, interval = 500) {
  let timeout;
  return function (...args) {
    clearTimeout(timeout);
    timeout = setTimeout(() => fn.apply(this, args), interval);
  };
}

Page({
  data: {
    posts: [],
    filteredPosts: [],
    activeTab: '全部',
    categories: islandService.CATEGORIES,
    expandedPostIds: [], 
    searchKeyword: '',
    currentOpenid: '',
    filterMode: '',
    // --- 分页与状态控制 ---
    page: 0,
    pageSize: 10,
    hasMore: true,
    isLoading: false
  },

  onLoad(options) {
    this._initFilter(options);
    this.loadPosts(true); 
  },

  onShow() {
    // 每次回到列表都重置加载，确保看到的是全量用户更新后的最新评论数
    this.loadPosts(true);
  },

  _initFilter(options) {
    const { filter } = options;
    let title = '心屿岛';
    let mode = '';
    let tab = '全部';

    if (filter === 'my_posts') {
      mode = 'my_posts'; tab = '我的帖子'; title = '我的帖子';
    } else if (filter === 'my_favorites') {
      mode = 'my_favorites'; tab = '我的收藏'; title = '我的收藏';
    }

    this.setData({ filterMode: mode, activeTab: tab });
    wx.setNavigationBarTitle({ title });
  },

  async loadPosts(isRefresh = false) {
    console.log('=== loadPosts 开始 ===', 'isRefresh:', isRefresh, 'isLoading:', this.data.isLoading, 'hasMore:', this.data.hasMore);

    if (this.data.isLoading || (!isRefresh && !this.data.hasMore)) return;

    console.log('开始加载帖子...');
    this.setData({ isLoading: true });
    if (isRefresh) {
      this.setData({ page: 0, hasMore: true });
      wx.showNavigationBarLoading();
    }

    try {
      const db = wx.cloud.database();
      const { page, pageSize, searchKeyword, filterMode } = this.data;

      if (!this.data.currentOpenid) {
        const openid = await app.getOpenID().catch(() => '');
        this.setData({ currentOpenid: openid });
      }

      let whereCondition = {};
      if (searchKeyword) {
        whereCondition.content = db.RegExp({ regexp: searchKeyword, options: 'i' });
      }
      if (filterMode === 'my_posts' && this.data.currentOpenid) {
        whereCondition._openid = this.data.currentOpenid;
      } else if (filterMode === 'my_favorites' && this.data.currentOpenid) {
        whereCondition.favBy = this.data.currentOpenid;
      }

      const res = await db.collection('island_posts')
        .where(whereCondition)
        .orderBy('createTime', 'desc')
        .skip(page * pageSize)
        .limit(pageSize)
        .get();

      const cloudPosts = res.data || [];
      const uniqueOpenids = [...new Set(cloudPosts.map(p => p._openid))];
      console.log('提取到的 openid 数量:', uniqueOpenids.length, uniqueOpenids);

      const userInfoMap = await this.batchLoadUserInfo(uniqueOpenids);
      console.log('查询到的用户信息:', Object.keys(userInfoMap).length, '个', userInfoMap);

      const formattedPosts = cloudPosts.map(post => this._formatPostItem(post, userInfoMap));

      const newList = isRefresh ? formattedPosts : [...this.data.posts, ...formattedPosts];
      this.setData({
        posts: newList,
        page: page + 1,
        hasMore: cloudPosts.length === pageSize
      }, () => {
        console.log('=== 分页信息 ===');
        console.log('当前页:', this.data.page, '返回数量:', cloudPosts.length, 'pageSize:', pageSize, 'hasMore:', cloudPosts.length === pageSize);
        console.log('帖子总数:', newList.length);
        this.filterPosts();
      });

    } catch (error) {
      console.error('加载失败:', error);
    } finally {
      this.setData({ isLoading: false });
      wx.hideNavigationBarLoading();
      if (isRefresh) wx.stopPullDownRefresh();
    }
  },

  /**
   * 格式化逻辑：这里的 repliesCount 是全量计数的关键
   */
  _formatPostItem(post, userInfoMap = {}) {
    const { currentOpenid } = this.data;
    const userInfo = userInfoMap[post._openid] || { nickname: '心屿岛民', avatarUrl: '' };
    const author = post.authorInfo || userInfo;

    // 调试日志
    if (!userInfoMap[post._openid]) {
      console.log('⚠️ 帖子作者未在 userInfoMap 中找到:', post._openid);
      console.log('使用默认值:', author);
    } else {
      console.log('✅ 帖子作者信息已找到:', post._openid, userInfoMap[post._openid]);
    }

    // ✅ 修复逻辑：
    // 这个 commentsCount 必须是数据库里所有用户评论后通过 _.inc(1) 累加出来的总数
    let finalRepliesCount = 0;
    if (post.commentsCount !== undefined && post.commentsCount !== null) {
      finalRepliesCount = Number(post.commentsCount);
    } else if (post.replies && Array.isArray(post.replies)) {
      // 兼容没有 commentsCount 字段的老帖子
      finalRepliesCount = post.replies.length;
    }

    const result = {
      ...post,
      _id: post._id || post.id,
      createdAt: this.formatTime(post.createTime || post.createdAt),
      categoryClass: this.getCategoryClass(post.category),
      repliesCount: finalRepliesCount,
      images: Array.isArray(post.images) ? post.images : [], // 确保 images 字段是有效数组
      isHugged: currentOpenid && (post.huggedBy || []).includes(currentOpenid),
      isFavorited: currentOpenid && (post.favBy || []).includes(currentOpenid),
      isCreator: currentOpenid && post._openid === currentOpenid,
      authorAvatar: author.avatarUrl || author.avatar,
      authorNickname: author.nickName || author.nickname || '心屿岛民'
    };

    console.log('最终格式化结果 - authorAvatar:', result.authorAvatar, 'authorNickname:', result.authorNickname);

    return result;
  },

  async _toggleAction(postId, field, countField, cloudFunc) {
    const index = this.data.posts.findIndex(p => p._id === postId);
    if (index === -1) return;

    const post = this.data.posts[index];
    const oldStatus = post[field];
    const oldCount = post[countField] || 0;

    const updateData = {
      [`posts[${index}].${field}`]: !oldStatus,
      [`posts[${index}].${countField}`]: oldStatus ? Math.max(0, oldCount - 1) : oldCount + 1
    };
    this.setData(updateData, () => this.filterPosts());

    try {
      const res = await wx.cloud.callFunction({
        name: cloudFunc,
        data: { postId }
      });
      if (!res.result.success) throw new Error();
      this.setData({
        [`posts[${index}].${field}`]: res.result.data[field],
        [`posts[${index}].${countField}`]: res.result.data[countField]
      }, () => this.filterPosts());
    } catch (e) {
      wx.showToast({ title: '操作未成功', icon: 'none' });
      this.setData({
        [`posts[${index}].${field}`]: oldStatus,
        [`posts[${index}].${countField}`]: oldCount
      }, () => this.filterPosts());
    }
  },

  onHug(e) {
    this._toggleAction(e.currentTarget.dataset.id, 'isHugged', 'hugsCount', 'toggleHug');
  },

  onToggleFavorite(e) {
    this._toggleAction(e.currentTarget.dataset.id, 'isFavorited', 'favCount', 'toggleFavorite');
  },

  onPullDownRefresh() { this.loadPosts(true); },
  onReachBottom() {
    console.log('=== onReachBottom 触发 ===');
    console.log('当前 hasMore:', this.data.hasMore, 'isLoading:', this.data.isLoading);
    this.loadPosts();
  },

  onSearchInput: debounce(function(e) {
    this.setData({ searchKeyword: e.detail.value });
  }, 500),

  onSearch() { this.loadPosts(true); },
  clearSearch() { this.setData({ searchKeyword: '' }); this.loadPosts(true); },

  async batchLoadUserInfo(openids) {
    if (!openids || openids.length === 0) {
      return {};
    }

    console.log('batchLoadUserInfo 开始查询:', openids.length, '个用户');
    const userInfoMap = {};
    const db = wx.cloud.database();
    const _ = db.command;
    const batchSize = 20;

    try {
      // 分批处理，支持超过 20 个 openid 的情况
      for (let i = 0; i < openids.length; i += batchSize) {
        const batch = openids.slice(i, i + batchSize);
        console.log(`查询第 ${i / batchSize + 1} 批:`, batch);

        const res = await db.collection('users').where({
          _openid: _.in(batch)
        }).get();

        console.log(`第 ${i / batchSize + 1} 批查询结果:`, res.data.length, '条');

        res.data.forEach(u => {
          console.log('用户数据:', u._openid, 'nickName:', u.nickName, 'nickname:', u.nickname, 'avatarUrl:', u.avatarUrl);
          const nickname = u.nickName || u.nickname;
          const avatarUrl = u.avatarUrl;

          // 只保留有有效数据的记录，避免空数据覆盖有效数据
          if (nickname || avatarUrl) {
            // 如果已存在且有数据，优先保留有数据的记录
            if (!userInfoMap[u._openid] || (!userInfoMap[u._openid].nickname && !userInfoMap[u._openid].avatarUrl)) {
              userInfoMap[u._openid] = {
                avatarUrl: avatarUrl,
                nickname: nickname
              };
            }
          }
        });
      }

      console.log('batchLoadUserInfo 最终返回:', Object.keys(userInfoMap).length, '个用户');
      return userInfoMap;
    } catch (e) {
      console.error('batchLoadUserInfo 失败:', e);
      return {};
    }
  },

  filterPosts() {
    const { posts, activeTab, expandedPostIds } = this.data;
    let filtered = posts;

    // 调试：打印前3个帖子的作者信息
    console.log('=== filterPosts 调试 ===');
    posts.slice(0, 3).forEach((p, i) => {
      console.log(`帖子${i + 1}:`, {
        _openid: p._openid,
        authorAvatar: p.authorAvatar,
        authorNickname: p.authorNickname,
        hasAuthorInfo: !!p.authorInfo
      });
    });

    if (activeTab !== '全部' && activeTab !== '我的帖子' && activeTab !== '我的收藏') {
      const cat = activeTab === '上岸故事' ? '上岸' : activeTab;
      filtered = posts.filter(p => p.category === cat);
    }
    filtered = filtered.map(p => ({ ...p, expanded: expandedPostIds.includes(p._id) }));
    this.setData({ filteredPosts: filtered });
  },

  onTabChange(e) {
    this.setData({ activeTab: e.currentTarget.dataset.tab }, () => { this.filterPosts(); });
  },

  onPostTap(e) {
    const { id } = e.currentTarget.dataset;
    const post = this.data.posts.find(p => p._id === id);
    if (post?.isFolded && !this.data.expandedPostIds.includes(id)) {
      this.setData({ expandedPostIds: [...this.data.expandedPostIds, id] }, () => this.filterPosts());
    } else {
      wx.navigateTo({ url: `/pages/island/detail/detail?id=${id}` });
    }
  },

  getCategoryClass(cat) {
    const map = { '树洞': 'category-treehole', '求助': 'category-help', '上岸': 'category-success' };
    return map[cat] || '';
  },

  onPublish() { wx.navigateTo({ url: '/pages/island/publish' }); },
  onPreviewImage(e) {
    const { urls, current } = e.currentTarget.dataset;
    wx.previewImage({ urls, current: current || urls[0] });
  },

  formatTime(iso) {
    if (!iso) return '';
    const date = new Date(iso);
    const diff = (new Date() - date) / 1000;
    if (diff < 60) return '刚刚';
    if (diff < 3600) return `${Math.floor(diff / 60)}分钟前`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}小时前`;
    if (diff < 604800) return `${Math.floor(diff / 86400)}天前`;
    return `${date.getMonth() + 1}月${date.getDate()}日`;
  }
})