// services/breathe_service.js
// 呼吸业务逻辑服务

/**
 * 呼吸模式枚举
 */
const BREATH_MODES = {
  BALANCE: 'balance',   // 平衡放松（2阶段）
  RELIEVE: 'relieve'    // 舒缓解压（3阶段）
}

/**
 * 模式信息配置
 */
const MODE_INFO = {
  balance: {
    name: '平衡放松',
    description: '简单的呼吸节奏，帮助身心平衡',
    phases: ['inhale', 'exhale'],
    icon: '🌸'
  },
  relieve: {
    name: '舒缓解压',
    description: '带屏气的深度呼吸，更彻底的放松',
    phases: ['inhale', 'hold', 'exhale'],
    icon: '🌊'
  }
}

/**
 * 阶段文字映射
 */
const PHASE_TEXTS = {
  inhale: '吸气',
  hold: '屏气',
  exhale: '呼气'
}

/**
 * 训练时长选项（分钟）
 */
const DURATION_OPTIONS = [1, 2, 3]

/**
 * 呼吸节奏选项（次/分钟）
 */
const PACE_OPTIONS = [6, 7, 8]

/**
 * 生成唯一ID
 */
function generateId() {
  return 'breathe_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9)
}

/**
 * 计算各阶段时长（秒）
 * 按比例分配：平衡模式吸气/呼气各50%，舒缓模式吸气40%/屏气20%/呼气40%
 * @param {string} mode - 呼吸模式 'balance' 或 'relieve'
 * @param {number} pacePerMinute - 每分钟呼吸次数
 * @returns {Object} 各阶段时长配置
 */
function calculatePhaseDurations(mode, pacePerMinute) {
  // 每个呼吸周期的总秒数
  const cycleSeconds = 60 / pacePerMinute

  if (mode === BREATH_MODES.BALANCE) {
    // 平衡模式：吸气50%，呼气50%
    return {
      inhale: Math.round(cycleSeconds * 0.5),
      exhale: Math.round(cycleSeconds * 0.5)
    }
  } else {
    // 舒缓模式：吸气40%，屏气20%，呼气40%
    return {
      inhale: Math.round(cycleSeconds * 0.4),
      hold: Math.round(cycleSeconds * 0.2),
      exhale: Math.round(cycleSeconds * 0.4)
    }
  }
}

/**
 * 获取下一个呼吸阶段
 * @param {string} currentPhase - 当前阶段
 * @param {string} mode - 呼吸模式
 * @returns {string} 下一阶段名称
 */
function getNextPhase(currentPhase, mode) {
  const phases = MODE_INFO[mode].phases
  const currentIndex = phases.indexOf(currentPhase)
  const nextIndex = (currentIndex + 1) % phases.length
  return phases[nextIndex]
}

/**
 * 获取阶段显示文字
 * @param {string} phase - 阶段名称
 * @returns {string} 阶段文字
 */
function getPhaseText(phase) {
  return PHASE_TEXTS[phase] || ''
}

/**
 * 创建训练会话对象
 * @param {Object} params - 训练参数
 * @param {string} params.mode - 呼吸模式
 * @param {number} params.durationMinutes - 训练时长（分钟）
 * @param {number} params.pacePerMinute - 每分钟呼吸次数
 * @returns {Object} 训练会话对象
 */
function createTrainingSession(params) {
  const { mode, durationMinutes, pacePerMinute } = params

  // 计算阶段时长
  const phaseConfig = calculatePhaseDurations(mode, pacePerMinute)

  // 计算总周期数（向下取整）
  const totalCycles = Math.floor(durationMinutes * pacePerMinute)

  return {
    id: generateId(),
    mode: mode,
    durationMinutes: durationMinutes,
    pacePerMinute: pacePerMinute,
    phaseConfig: phaseConfig,
    totalCycles: totalCycles,
    totalSeconds: durationMinutes * 60,
    startTime: null,
    endTime: null,
    completed: false,
    createdAt: new Date().toISOString()
  }
}

/**
 * 保存训练记录
 * @param {Object} session - 训练会话对象
 * @returns {boolean} 是否保存成功
 */
function saveTrainingRecord(session) {
  try {
    const records = wx.getStorageSync('breathe_records') || []

    // 添加完成时间
    const record = {
      ...session,
      endTime: new Date().toISOString()
    }

    records.push(record)

    // 只保留最近100条
    if (records.length > 100) {
      records.splice(0, records.length - 100)
    }

    wx.setStorageSync('breathe_records', records)
    return true
  } catch (error) {
    console.error('保存训练记录失败:', error)
    return false
  }
}

/**
 * 获取训练统计数据
 * @returns {Object} 统计数据
 */
function getTrainingStats() {
  try {
    const records = wx.getStorageSync('breathe_records') || []
    const today = new Date().toISOString().split('T')[0]

    // 筛选今天的记录
    const todayRecords = records.filter(r => r.createdAt.startsWith(today))

    return {
      totalSessions: records.length,
      todayMinutes: todayRecords.reduce((sum, r) => sum + r.durationMinutes, 0),
      todaySessions: todayRecords.length
    }
  } catch (error) {
    console.error('获取训练统计失败:', error)
    return { totalSessions: 0, todayMinutes: 0, todaySessions: 0 }
  }
}

/**
 * 获取最近的训练记录
 * @param {number} limit - 返回记录数量
 * @returns {Array} 训练记录列表
 */
function getRecentRecords(limit = 10) {
  try {
    const records = wx.getStorageSync('breathe_records') || []
    // 返回最近的记录（倒序）
    return records.slice(-limit).reverse()
  } catch (error) {
    console.error('获取训练记录失败:', error)
    return []
  }
}

module.exports = {
  BREATH_MODES,
  MODE_INFO,
  DURATION_OPTIONS,
  PACE_OPTIONS,

  // 核心方法
  calculatePhaseDurations,
  getNextPhase,
  getPhaseText,
  createTrainingSession,
  saveTrainingRecord,
  getTrainingStats,
  getRecentRecords
}
