// services/island_service.js
/**
 * 互助岛服务
 * 封装社区帖子的本地增删改查逻辑，使用微信小程序本地存储
 */

// 存储键名
const STORAGE_KEY = 'island_posts'

// 帖子分类
const CATEGORIES = {
  TREE_HOLE: '树洞',
  HELP: '求助',
  SUCCESS: '上岸'
}

/**
 * 生成唯一 ID
 * @returns {string} 唯一标识符
 */
function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).substr(2)
}

/**
 * 获取所有帖子
 * @returns {Array} 帖子数组
 */
function getPosts() {
  try {
    const posts = wx.getStorageSync(STORAGE_KEY)
    if (posts && posts.length > 0) {
      return posts
    }
    // 如果本地缓存为空，初始化 Mock 数据
    return initMockData()
  } catch (error) {
    console.error('获取帖子失败:', error)
    return []
  }
}

/**
 * 初始化 Mock 数据
 * @returns {Array} 初始化的帖子数组
 */
function initMockData() {
  const now = new Date().toISOString()
  const mockPosts = [
    {
      _id: generateId(),
      id: generateId(),
      content: '今天心情很低落，考研复习进度一直跟不上，感觉有点迷茫。不知道自己能不能坚持下去...',
      category: CATEGORIES.TREE_HOLE,
      isFolded: false,
      hugsCount: 3,
      createdAt: now
    },
    {
      _id: generateId(),
      id: generateId(),
      content: '请问有上岸的学长学姐吗？想了解一下复试的准备经验，在线等，挺急的。',
      category: CATEGORIES.HELP,
      isFolded: false,
      hugsCount: 0,
      createdAt: now
    },
    {
      _id: generateId(),
      id: generateId(),
      content: '哈哈，我上岸了！985录取！分数400+！我太强了！',
      category: CATEGORIES.SUCCESS,
      isFolded: true,
      hugsCount: 0,
      createdAt: now
    }
  ]
  try {
    wx.setStorageSync(STORAGE_KEY, mockPosts)
    return mockPosts
  } catch (error) {
    console.error('初始化 Mock 数据失败:', error)
    return []
  }
}

/**
 * 发布新帖子
 * @param {Object} post - 帖子对象 { content, category, images }
 * @returns {Object|null} 创建的帖子对象，失败返回 null
 */
async function addPost(post) {
  if (!post || !post.content || !post.category) {
    console.error('帖子内容和分类不能为空')
    return null
  }

  // 检查分类是否有效
  if (!Object.values(CATEGORIES).includes(post.category)) {
    console.error('无效的帖子分类:', post.category)
    return null
  }

  const newId = generateId()
  const newPost = {
    _id: newId,  // 使用 _id 与云数据库保持一致
    id: newId,   // 保留 id 字段兼容旧数据
    content: post.content,
    category: post.category,
    isFolded: post.category === CATEGORIES.SUCCESS, // 上岸帖默认折叠
    hugsCount: 0,  // 明确设置初始抱抱量为 0
    createdAt: new Date().toISOString(),
    replies: [], // 初始化回复数组
    images: post.images || [] // 添加图片数组
  }

  try {
    // 1. 保存到本地存储
    const posts = getPosts()
    posts.unshift(newPost) // 新帖子放在最前面
    wx.setStorageSync(STORAGE_KEY, posts)

    // 2. 异步保存到云数据库（不阻塞本地保存）
    saveToCloud(newPost).catch(err => {
      console.log('云端保存失败（不影响本地使用）:', err)
    })

    return newPost
  } catch (error) {
    console.error('保存帖子失败:', error)
    return null
  }
}

/**
 * 保存帖子到云数据库
 * @param {Object} post - 帖子对象
 * @returns {Promise} 保存结果
 */
async function saveToCloud(post) {
  try {
    const db = wx.cloud.database()
    await db.collection('island_posts').add({
      data: {
        _id: post._id, // 使用本地生成的 _id
        content: post.content,
        category: post.category,
        isFolded: post.isFolded,
        hugsCount: 0,  // 明确设置初始抱抱量为 0
        createTime: post.createdAt,
        replies: post.replies || [],
        images: post.images || [] // 添加图片数组
      }
    })
    console.log('帖子已保存到云端')
  } catch (error) {
    // 如果是文档已存在错误，说明已经保存过了，不算错误
    if (error.errCode !== -501001) {
      throw error
    }
  }
}

/**
 * 给帖子点赞/抱抱
 * @param {string} postId - 帖子 ID
 * @returns {Object|null} 更新后的帖子对象，失败返回 null
 */
function addHug(postId) {
  if (!postId) {
    console.error('帖子 ID 不能为空')
    return null
  }

  try {
    const posts = getPosts()
    const index = posts.findIndex(post => post.id === postId)

    if (index === -1) {
      console.error('帖子不存在:', postId)
      return null
    }

    posts[index].hugsCount += 1
    wx.setStorageSync(STORAGE_KEY, posts)
    return posts[index]
  } catch (error) {
    console.error('点赞失败:', error)
    return null
  }
}

/**
 * 根据 ID 获取单个帖子
 * @param {string} postId - 帖子 ID
 * @returns {Object|null} 帖子对象，不存在返回 null
 */
function getPostById(postId) {
  const posts = getPosts()
  return posts.find(post => post.id === postId) || null
}

/**
 * 切换帖子的折叠状态
 * @param {string} postId - 帖子 ID
 * @returns {Object|null} 更新后的帖子对象，失败返回 null
 */
function toggleFold(postId) {
  if (!postId) {
    console.error('帖子 ID 不能为空')
    return null
  }

  try {
    const posts = getPosts()
    const index = posts.findIndex(post => post.id === postId)

    if (index === -1) {
      console.error('帖子不存在:', postId)
      return null
    }

    posts[index].isFolded = !posts[index].isFolded
    wx.setStorageSync(STORAGE_KEY, posts)
    return posts[index]
  } catch (error) {
    console.error('切换折叠状态失败:', error)
    return null
  }
}

/**
 * 删除帖子
 * @param {string} postId - 帖子 ID
 * @returns {boolean} 删除成功返回 true，失败返回 false
 */
function deletePost(postId) {
  if (!postId) {
    console.error('帖子 ID 不能为空')
    return false
  }

  try {
    const posts = getPosts()
    const filteredPosts = posts.filter(post => post.id !== postId)

    if (filteredPosts.length === posts.length) {
      console.error('帖子不存在:', postId)
      return false
    }

    wx.setStorageSync(STORAGE_KEY, filteredPosts)
    return true
  } catch (error) {
    console.error('删除帖子失败:', error)
    return false
  }
}

module.exports = {
  getPosts,
  addPost,
  addHug,
  getPostById,
  toggleFold,
  deletePost,
  CATEGORIES
}
