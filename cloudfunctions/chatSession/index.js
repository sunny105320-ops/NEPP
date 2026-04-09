// 云函数入口文件
const cloud = require('wx-server-sdk')

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

const db = cloud.database()
const _ = db.command

/**
 * 会话管理云函数
 * 功能：创建会话、获取会话列表、删除会话、获取消息、保存消息
 */
exports.main = async (event, context) => {
  const { action, ...params } = event
  const wxContext = cloud.getWXContext()
  const openid = wxContext.OPENID

  console.log('chatSession 云函数调用:', { action, params, openid })

  try {
    switch (action) {
      case 'createSession':
        return await createSession(openid, params)

      case 'getUserSessions':
        return await getUserSessions(openid, params)

      case 'deleteSession':
        return await deleteSession(openid, params)

      case 'getSessionMessages':
        return await getSessionMessages(openid, params)

      case 'saveMessage':
        return await saveMessage(openid, params)

      default:
        return {
          success: false,
          errorMsg: 'Invalid action'
        }
    }
  } catch (error) {
    console.error('chatSession 云函数错误:', error)
    return {
      success: false,
      errorMsg: error.message || '操作失败'
    }
  }
}

/**
 * 创建新会话
 */
async function createSession(openid, params) {
  const { title, firstMessage } = params

  console.log('✅ [云函数] createSession 开始执行')
  console.log('✅ [云函数] 当前用户 openid:', openid)
  console.log('✅ [云函数] 会话标题:', title)
  console.log('✅ [云函数] 首条消息:', firstMessage)

  // ⚠️ 核心修复：显式传递 _openid 字段
  // 在微信云开发中，通过云函数操作数据库时，_openid 不会自动添加
  // 必须显式传递 openid 作为 _openid 字段
  const sessionData = {
    _openid: openid,  // ⚠️ 关键修复：显式设置 _openid
    title: title || '新对话',
    lastMessage: firstMessage || '',
    messageCount: 1,
    updateTime: new Date(),
    createTime: new Date(),
    aiModel: 'glm-4-flash',
    status: 'active'
  }

  console.log('✅ [云函数] 准备插入数据库的数据:', JSON.stringify(sessionData))

  const sessionRes = await db.collection('chat_sessions').add({
    data: sessionData
  })

  const sessionId = sessionRes._id

  console.log('✅ [云函数] 会话创建成功！sessionId:', sessionId)
  console.log('✅ [云函数] 会话已存入 chat_sessions 集合，_openid:', openid)

  // 保存第一条用户消息
  await db.collection('chat_messages').add({
    data: {
      sessionId: sessionId,
      role: 'user',
      content: firstMessage || '',
      type: 'text',
      createTime: new Date()
    }
  })

  return {
    success: true,
    sessionId: sessionId
  }
}

/**
 * 获取用户会话列表
 */
async function getUserSessions(openid, params) {
  const { limit = 50, offset = 0 } = params

  const res = await db.collection('chat_sessions')
    .where({
      _openid: openid,
      status: 'active'
    })
    .orderBy('updateTime', 'desc')
    .skip(offset)
    .limit(limit)
    .get()

  // 获取总数
  const countRes = await db.collection('chat_sessions')
    .where({
      _openid: openid,
      status: 'active'
    })
    .count()

  return {
    success: true,
    sessions: res.data || [],
    total: countRes.total || 0
  }
}

/**
 * 删除会话（级联删除所有消息）
 */
async function deleteSession(openid, params) {
  const { sessionId } = params

  // 验证会话归属
  const sessionRes = await db.collection('chat_sessions').doc(sessionId).get()
  if (!sessionRes.data) {
    return {
      success: false,
      errorMsg: '会话不存在'
    }
  }

  if (sessionRes.data._openid !== openid) {
    return {
      success: false,
      errorMsg: '无权限删除此会话'
    }
  }

  // 删除会话下的所有消息
  const deleteMsgRes = await db.collection('chat_messages')
    .where({
      sessionId: sessionId
    })
    .remove()

  const deletedCount = deleteMsgRes.stats?.removed || 0

  // 删除会话记录
  await db.collection('chat_sessions').doc(sessionId).remove()

  return {
    success: true,
    deletedCount: deletedCount + 1 // 会话 + 消息数量
  }
}

/**
 * 获取会话的消息历史
 */
async function getSessionMessages(openid, params) {
  const { sessionId, limit = 100 } = params

  // 验证会话归属
  const sessionRes = await db.collection('chat_sessions').doc(sessionId).get()
  if (!sessionRes.data) {
    return {
      success: false,
      errorMsg: '会话不存在'
    }
  }

  if (sessionRes.data._openid !== openid) {
    return {
      success: false,
      errorMsg: '无权限访问此会话'
    }
  }

  // 获取消息列表
  const res = await db.collection('chat_messages')
    .where({
      sessionId: sessionId
    })
    .orderBy('createTime', 'asc')
    .limit(limit)
    .get()

  return {
    success: true,
    messages: res.data || [],
    hasMore: false
  }
}

/**
 * 保存单条消息并更新会话
 */
async function saveMessage(openid, params) {
  const { sessionId, role, content, type = 'text', audioPath, audioText, createTime } = params

  // 验证会话归属
  const sessionRes = await db.collection('chat_sessions').doc(sessionId).get()
  if (!sessionRes.data) {
    return {
      success: false,
      errorMsg: '会话不存在'
    }
  }

  if (sessionRes.data._openid !== openid) {
    return {
      success: false,
      errorMsg: '无权限操作此会话'
    }
  }

  // 保存消息
  const messageData = {
    sessionId: sessionId,
    role: role,
    content: content || '',
    type: type,
    createTime: new Date(createTime || Date.now())
  }

  // 语音消息特殊处理
  if (type === 'voice') {
    messageData.audioPath = audioPath || ''
    messageData.audioText = audioText || ''
  }

  // AI 消息记录模型
  if (role === 'ai') {
    messageData.aiModel = 'glm-4-flash'
  }

  const msgRes = await db.collection('chat_messages').add({
    data: messageData
  })

  // 更新会话信息
  const updateData = {
    lastMessage: content || '',
    updateTime: new Date()
  }

  // 原子增加消息计数
  await db.collection('chat_sessions').doc(sessionId).update({
    data: {
      ...updateData,
      messageCount: _.inc(1)
    }
  })

  return {
    success: true,
    messageId: msgRes._id
  }
}
