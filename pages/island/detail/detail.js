// pages/island/detail.js
const CommentService = require('../../../services/comment_service.js');
const app = getApp();

Page({
  data: {
    post: null,
    postId: '',
    categoryClass: '',
    comments: [], // 统一使用新的楼层结构
    currentOpenid: '',
    
    // 统计数据
    repliesCount: 0,
    hugsCount: 0,
    favCount: 0,

    // 回复面板状态
    isReplying: false,
    replyText: '',
    tempImages: [],
    replyingTo: null, // { id, nickname } 
    
    // UI 状态
    floatingHearts: [],
    hugAnimating: false,
    submittingReply: false,
    isLoading: false
  },

  onLoad(options) {
    const { id } = options;
    if (id) {
      this.setData({ postId: id });
      this.initData(id);
    } else {
      this.handleMissingPost();
    }
  },

  onShow() {
    // 仅在已有 postId 且不是首次加载时刷新（避免 onLoad 和 onShow 重复请求）
    if (this.data.postId && this.data.post) {
      this.loadPostData(this.data.postId);
    }
  },

  /**
   * 初始化数据入口
   */
  async initData(postId) {
    wx.showLoading({ title: '加载中...' });
    await this.loadPostData(postId);
    wx.hideLoading();
  },

  /**
   * 核心：加载帖子与评论数据
   */
  async loadPostData(postId) {
    if (this.data.isLoading) return;
    this.setData({ isLoading: true });

    try {
      const db = wx.cloud.database();
      
      // 1. 获取用户信息
      const openid = await app.getOpenID().catch(() => '');
      this.setData({ currentOpenid: openid });

      // 2. 获取帖子详情
      const res = await db.collection('island_posts').doc(postId).get();
      if (!res.data) throw new Error('PostNotFound');

      const cloudPost = res.data;

      // 3. 并行加载：作者信息 & 评论树
      const [authorInfo, commentFloors] = await Promise.all([
        this.getAuthorProfile(cloudPost._openid),
        CommentService.getCommentsTree(postId, openid).catch(err => {
          console.warn('评论树加载失败，尝试降级逻辑', err);
          return this.getFallbackComments(cloudPost);
        })
      ]);

      // 4. 格式化评论与统计
      const formattedFloors = this.formatCommentFloors(commentFloors);

      /**
       * ✅ 修正统计口径：
       * 每个 floor 代表一个“评论楼层”
       * floor.rootComment 是主评论 (算1个)
       * floor.replies 是该楼层下的回复 (算N个)
       */
      const totalCommentsOnly = formattedFloors.reduce((sum, floor) => {
        const rootCount = 1; // 这是一条评论
        const childCount = floor.replies ? floor.replies.length : 0; // 这是评论下的回复
        return sum + rootCount + childCount;
      }, 0);

      // 5. 更新状态
      this.setData({
        post: {
          ...cloudPost,
          createdAt: this.formatTime(cloudPost.createTime || cloudPost.createdAt),
          isHugged: openid && (cloudPost.huggedBy || []).includes(openid),
          isFavorited: openid && (cloudPost.favBy || []).includes(openid),
          isCreator: openid && cloudPost._openid === openid,
          authorAvatar: authorInfo.avatarUrl,
          authorNickname: authorInfo.nickname
        },
        categoryClass: this.getCategoryClass(cloudPost.category),
        comments: formattedFloors,
        repliesCount: totalCommentsOnly,
        hugsCount: cloudPost.hugsCount || 0,
        favCount: (cloudPost.favBy || []).length
      });

    } catch (error) {
      console.error('加载详情失败:', error);
      this.handleMissingPost();
    } finally {
      this.setData({ isLoading: false });
    }
  },

  /**
   * 获取作者简要信息（含头像首字母兜底）
   */
  async getAuthorProfile(openid) {
    const info = await this.loadAuthorInfo(openid);
    return {
      avatarUrl: info.avatarUrl || '',
      nickname: info.nickname || '心屿岛民'
    };
  },

  /**
   * 格式化评论楼层
   */
  formatCommentFloors(floors) {
    return (floors || []).map(floor => {
      const processComment = (c) => {
        const name = c.authorInfo?.nickName || c.authorInfo?.nickname || '匿名岛友';
        return {
          ...c,
          createdAt: this.formatTime(c.createdAt),
          isAuthor: c.authorOpenid === this.data.currentOpenid,
          authorInfo: { ...c.authorInfo, nickname: name, avatarFirstChar: name.charAt(0) }
        };
      };

      return {
        ...floor,
        rootComment: processComment(floor.rootComment),
        replies: (floor.replies || []).map(processComment),
        isExpanded: false,
        displayCount: 2
      };
    });
  },

  /**
   * 提交回复（防抖+乐观刷新）
   */
  async submitReply() {
  const { replyText, tempImages, postId, replyingTo, submittingReply } = this.data;
  if (submittingReply || (!replyText.trim() && !tempImages.length)) return;

  // 检查是否已注册
  const app = getApp()
  const isRegistered = await app.requireRegistration()
  if (!isRegistered) {
    return // 用户被跳转到注册页，直接返回
  }

  this.setData({ submittingReply: true });
  wx.showLoading({ title: '发送中...' });

  try {
    // 1. 上传并发送评论 (逻辑保持不变)
    let imageIDs = [];
    if (tempImages.length > 0) { imageIDs = await this.uploadImages(tempImages); }
    const openid = await app.getOpenID();
    const userInfo = await this.loadAuthorInfo(openid);

    await CommentService.addComment({
      postId,
      content: replyText.trim() || '[图片]',
      images: imageIDs,
      parentCommentId: replyingTo ? replyingTo.id : null,
      authorOpenid: openid,
      authorInfo: { avatarUrl: userInfo.avatarUrl, nickname: userInfo.nickname }
    });

    // 重新加载数据，显示最新评论
    await this.loadPostData(postId);

    this.closeReplyBox();
    this.scrollToBottom();
    wx.showToast({ title: '温暖已送达', icon: 'success' });

  } catch (error) {
    console.error('发送失败:', error);
    wx.showToast({ title: '发送失败', icon: 'none' });
  } finally {
    this.setData({ submittingReply: false });
    wx.hideLoading();
  }
},

  /**
   * 抱抱/点赞（深度乐观更新）
   */
  async onHug() {
    const { post, postId } = this.data;
    if (!post || this.data.isLoading) return;

    const oldIsHugged = post.isHugged;
    const oldHugsCount = post.hugsCount;

    // 1. 立即更新 UI
    this.setData({
      'post.isHugged': !oldIsHugged,
      'post.hugsCount': oldIsHugged ? oldHugsCount - 1 : oldHugsCount + 1
    });

    if (!oldIsHugged) {
      this.createFloatingHeart();
      this.triggerButtonAnimation();
    }

    try {
      const res = await wx.cloud.callFunction({ name: 'toggleHug', data: { postId } });
      if (!res.result.success) throw new Error();
      
      // 2. 用服务器数据微调
      this.setData({
        'post.isHugged': res.result.data.isHugged,
        'post.hugsCount': res.result.data.hugsCount
      });
    } catch (err) {
      // 3. 失败回滚
      this.setData({ 'post.isHugged': oldIsHugged, 'post.hugsCount': oldHugsCount });
      wx.showToast({ title: '操作失败', icon: 'none' });
    }
  },

  /**
   * 收藏功能（乐观更新）
   */
  async onToggleFavorite() {
    const { post, postId, favCount } = this.data;
    if (!post) return;

    const oldFav = post.isFavorited;
    this.setData({
      'post.isFavorited': !oldFav,
      favCount: oldFav ? Math.max(0, favCount - 1) : favCount + 1
    });

    try {
      const res = await wx.cloud.callFunction({ name: 'toggleFavorite', data: { postId } });
      if (!res.result.success) throw new Error();
    } catch (err) {
      this.setData({ 'post.isFavorited': oldFav, favCount });
      wx.showToast({ title: '操作失败', icon: 'none' });
    }
  },

  /**
   * 预览帖子图片
   */
  previewPostImage(e) {
    const { url, urls } = e.currentTarget.dataset;
    wx.previewImage({ current: url, urls });
  },

  /**
   * 举报帖子
   */
  onReportPost() {
    const reasons = ['违规内容', '人身攻击', '垃圾信息', '虚假信息', '其他'];
    wx.showActionSheet({
      itemList: reasons,
      success: async (res) => {
        if (res.tapIndex === undefined) return;
        wx.showLoading({ title: '提交中...' });
        try {
          await wx.cloud.callFunction({
            name: 'reportPost',
            data: { postId: this.data.postId, reason: reasons[res.tapIndex] }
          });
          wx.hideLoading();
          wx.showToast({ title: '感谢监督', icon: 'success' });
        } catch (e) {
          wx.hideLoading();
          wx.showToast({ title: '举报失败', icon: 'none' });
        }
      }
    });
  },

  /**
   * 删除帖子
   */
  async onDeletePost() {
    wx.showModal({
      title: '确认删除',
      content: '删除后无法恢复',
      success: async (res) => {
        if (!res.confirm) return;
        wx.showLoading({ title: '删除中...' });
        try {
          await wx.cloud.callFunction({ name: 'deletePost', data: { postId: this.data.postId } });
          wx.hideLoading();
          wx.showToast({ title: '删除成功', icon: 'success' });
          setTimeout(() => wx.navigateBack(), 1500);
        } catch (e) {
          console.error('删除帖子失败:', e);
          wx.hideLoading();
          wx.showToast({ title: '删除失败', icon: 'none' });
        }
      }
    });
  },

  /**
   * 滚动到评论区
   */
  scrollToComments() {
    wx.createSelectorQuery().select('.comments-section').boundingClientRect((rect) => {
      if (rect) wx.pageScrollTo({ scrollTop: rect.top - 20, duration: 300 });
    }).exec();
  },

  /**
   * 预览评论图片
   */
  previewImage(e) {
    const { url, urls } = e.currentTarget.dataset;
    wx.previewImage({ current: url, urls });
  },

  /**
   * 评论点赞
   */
  async onCommentLike(e) {
    const { id } = e.currentTarget.dataset;
    if (!this.data.currentOpenid) return wx.showToast({ title: '请先登录', icon: 'none' });

    try {
      const result = await CommentService.toggleCommentLike(id, this.data.currentOpenid);
      this.updateCommentLike(id, result);
      wx.showToast({ title: result.isLiked ? '已点赞' : '已取消', icon: 'success', duration: 1000 });
    } catch (e) {
      wx.showToast({ title: '操作失败', icon: 'none' });
    }
  },

  /**
   * 更新评论点赞状态
   */
  updateCommentLike(commentId, { isLiked, likesCount }) {
    const comments = this.data.comments.map(floor => {
      if (floor.rootComment._id === commentId) {
        return { ...floor, rootComment: { ...floor.rootComment, liked: isLiked, likesCount } };
      }
      const updatedReplies = floor.replies.map(r =>
        r._id === commentId ? { ...r, liked: isLiked, likesCount } : r
      );
      return { ...floor, replies: updatedReplies };
    });
    this.setData({ comments });
  },

  /**
   * 删除评论
   */
  async onDeleteComment(e) {
    const { id } = e.currentTarget.dataset;
    if (!this.data.currentOpenid) return wx.showToast({ title: '请先登录', icon: 'none' });

    wx.showModal({
      title: '确认删除',
      content: '删除后无法恢复',
      success: async (res) => {
        if (!res.confirm) return;
        wx.showLoading({ title: '删除中...' });
        try {
          await CommentService.deleteCommentRecursive(id, this.data.currentOpenid);
          wx.hideLoading();
          wx.showToast({ title: '删除成功', icon: 'success' });
          await this.loadPostData(this.data.postId);
        } catch (e) {
          wx.hideLoading();
          wx.showToast({ title: '删除失败', icon: 'none' });
        }
      }
    });
  },

  /**
   * 删除临时图片
   */
  deleteImage(e) {
    const { index } = e.currentTarget.dataset;
    const tempImages = [...this.data.tempImages];
    tempImages.splice(index, 1);
    this.setData({ tempImages });
  },

  /**
   * 选择图片
   */
  chooseImage() {
    const remainCount = 3 - this.data.tempImages.length;
    if (remainCount <= 0) return wx.showToast({ title: '最多3张', icon: 'none' });

    wx.chooseMedia({
      count: remainCount,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        const newImages = res.tempFiles.map(f => f.tempFilePath);
        this.setData({ tempImages: [...this.data.tempImages, ...newImages] });
      },
      fail: (err) => {
        console.error('选择图片失败:', err);
        wx.showToast({ title: '选择图片失败', icon: 'none' });
      }
    });
  },

  /**
   * 降级评论加载
   */
  getFallbackComments(cloudPost) {
    const replyAuthors = [...new Set((cloudPost.replies || []).map(r => r.authorOpenid).filter(Boolean))];
    return Promise.all(replyAuthors.map(openid => this.loadAuthorInfo(openid).then(info => ({ openid, info }))))
      .then(authors => {
        const authorMap = Object.fromEntries(authors.map(a => [a.openid, a.info]));
        return (cloudPost.replies || []).map(reply => ({
          rootComment: {
            ...reply,
            _id: reply.createTime?.toString() || Date.now().toString(),
            createdAt: this.formatTime(reply.createTime),
            liked: false,
            authorInfo: { ...authorMap[reply.authorOpenid], avatarFirstChar: (authorMap[reply.authorOpenid]?.nickname || '匿').charAt(0) }
          },
          replies: []
        }));
      });
  },

  // --- UI 控制辅助 ---

  stopPropagation() {
    // 阻止事件冒泡，防止点击回复面板时关闭
  },

  openReplyBox() { this.setData({ isReplying: true }); },

  onReplyInput(e) {
    this.setData({ replyText: e.detail.value });
  },

  closeReplyBox() {
    this.setData({ isReplying: false, replyText: '', tempImages: [], replyingTo: null });
  },

  onReplyComment(e) {
    const { id, nickname } = e.currentTarget.dataset;
    this.setData({ replyingTo: { id, nickname }, isReplying: true });
  },

  toggleExpand(e) {
    const { id } = e.currentTarget.dataset;
    const comments = this.data.comments.map(f => 
      f.rootComment._id === id ? { ...f, isExpanded: !f.isExpanded } : f
    );
    this.setData({ comments });
  },

  // --- 通用工具 ---

  handleMissingPost() {
    wx.showToast({ title: '帖子不存在', icon: 'none' });
    setTimeout(() => wx.navigateBack(), 1500);
  },

  getCategoryClass(cat) {
    const map = { '树洞': 'treehole', '求助': 'help', '上岸': 'success' };
    return map[cat] || '';
  },

  formatTime(iso) {
    if (!iso) return '';
    const date = new Date(iso);
    const diff = (new Date() - date) / 1000;
    if (diff < 60) return '刚刚';
    if (diff < 3600) return `${Math.floor(diff / 60)}分钟前`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}小时前`;
    const m = date.getMonth() + 1;
    const d = date.getDate();
    return `${m}月${d}日 ${date.getHours().toString().padStart(2, '0')}:${date.getMinutes().toString().padStart(2, '0')}`;
  },

  scrollToBottom() {
    wx.pageScrollTo({ scrollTop: 99999, duration: 300 });
  },

  // --- 原有逻辑保留并微调 ---

  async uploadImages(tempPaths) {
    const tasks = tempPaths.map(path => {
      return new Promise((resolve) => {
        const cloudPath = `island_replies/${Date.now()}-${Math.random().toString(36).slice(-6)}.jpg`;

        wx.cloud.uploadFile({
          cloudPath: cloudPath,
          filePath: path,
          success: (res) => {
            // 204 是微信云存储的成功响应码（No Content）
            if (res.statusCode === 200 || res.statusCode === 204) {
              console.log('图片上传成功:', res.fileID);
              resolve(res.fileID);
            } else {
              console.error('图片上传失败:', res);
              resolve(null);
            }
          },
          fail: (err) => {
            console.error('图片上传失败:', err);
            resolve(null);
          }
        });
      });
    });

    const results = await Promise.all(tasks);
    const successCount = results.filter(r => r !== null).length;

    if (successCount < results.length) {
      wx.showToast({
        title: `${successCount}/${results.length}张图片上传成功`,
        icon: 'none',
        duration: 2000
      });
    }

    return results.filter(r => r !== null);
  },

  async loadAuthorInfo(openid) {
    try {
      const res = await wx.cloud.database().collection('users').where({ _openid: openid }).get();
      const user = res.data?.[0] || {};
      return {
        avatarUrl: user.avatarUrl || '',
        nickname: user.nickName || user.nickname || '心屿岛民'
      };
    } catch (e) {
      return { avatarUrl: '', nickname: '心屿岛民' };
    }
  },

  onHeartAnimationEnd(e) {
    this.setData({ floatingHearts: this.data.floatingHearts.filter(h => h.id !== e.currentTarget.dataset.id) });
  },

  createFloatingHeart() {
    const id = Date.now();
    const newHeart = {
      id,
      text: ['❤', '💖', '💗', '🤗'][Math.floor(Math.random() * 4)],
      startX: 150 + Math.random() * 100,
      endX: 150 + (Math.random() - 0.5) * 160,
      duration: 1500 + Math.random() * 500,
      scale: 0.8 + Math.random() * 0.4
    };
    this.setData({ floatingHearts: [...this.data.floatingHearts, newHeart] });
  },

  triggerButtonAnimation() {
    this.setData({ hugAnimating: true });
    setTimeout(() => this.setData({ hugAnimating: false }), 400);
  },

  onShareAppMessage() {
    return {
      title: this.data.post?.content ? this.data.post.content.slice(0, 30) + '...' : '分享一个温暖的帖子',
      path: `/pages/island/detail/detail?id=${this.data.postId}`
    };
  }
});