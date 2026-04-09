// pages/breathe-practice/breathe-practice.js
// 呼吸训练页
const breatheService = require('../../services/breathe_service.js')

Page({
  data: {
    // 训练配置
    mode: '',
    modeInfo: null,
    durationMinutes: 0,
    pacePerMinute: 0,
    phaseConfig: {},
    totalSeconds: 0,

    // 当前状态
    currentPhase: 'inhale',
    phaseCountdown: 0,
    elapsedSeconds: 0,
    completedCycles: 0,

    // UI状态
    isActive: false,
    isPaused: false,
    circleScale: 1,
    breathText: '',
    progressPercent: 0,
    isCompleted: false
  },

  // 定时器
  phaseTimer: null,
  totalTimer: null,

  /**
   * 页面加载
   */
  onLoad(options) {
    const { mode, duration, pace } = options

    // 创建训练会话
    const session = breatheService.createTrainingSession({
      mode: mode,
      durationMinutes: parseInt(duration),
      pacePerMinute: parseInt(pace)
    })

    // 获取模式信息
    const modeInfo = breatheService.MODE_INFO[mode]

    // 初始阶段
    const firstPhase = modeInfo.phases[0]
    const firstPhaseDuration = session.phaseConfig[firstPhase]

    this.setData({
      mode: mode,
      modeInfo: modeInfo,
      durationMinutes: session.durationMinutes,
      pacePerMinute: session.pacePerMinute,
      phaseConfig: session.phaseConfig,
      totalSeconds: session.totalSeconds,
      currentPhase: firstPhase,
      phaseCountdown: firstPhaseDuration,
      breathText: breatheService.getPhaseText(firstPhase)
    })

    // 自动开始训练
    setTimeout(() => {
      this.startTraining()
    }, 500)
  },

  /**
   * 开始训练
   */
  startTraining() {
    if (this.data.isActive) return

    this.setData({
      isActive: true,
      isPaused: false,
      circleScale: this.data.currentPhase === 'inhale' ? 1.3 : 1
    })

    // 开始阶段计时
    this.startPhaseTimer()

    // 开始总计时
    this.startTotalTimer()

    // 启动动画
    this.updateCircleAnimation()
  },

  /**
   * 暂停/继续训练
   */
  onTogglePause() {
    if (this.data.isCompleted) return

    if (this.data.isPaused) {
      // 继续
      this.setData({ isPaused: false })
      this.startPhaseTimer()
      this.startTotalTimer()
    } else {
      // 暂停
      this.setData({ isPaused: true })
      this.clearTimers()
    }
  },

  /**
   * 结束训练
   */
  onEndTraining() {
    this.clearTimers()
    wx.navigateBack()
  },

  /**
   * 开始阶段计时器
   */
  startPhaseTimer() {
    this.clearPhaseTimer()

    this.phaseTimer = setInterval(() => {
      const countdown = this.data.phaseCountdown - 1

      if (countdown > 0) {
        this.setData({ phaseCountdown: countdown })
      } else {
        // 阶段结束，进入下一阶段
        this.nextPhase()
      }
    }, 1000)
  },

  /**
   * 开始总计时器
   */
  startTotalTimer() {
    this.clearTotalTimer()

    this.totalTimer = setInterval(() => {
      const elapsed = this.data.elapsedSeconds + 1

      if (elapsed >= this.data.totalSeconds) {
        // 训练完成
        this.completeTraining()
      } else {
        this.setData({
          elapsedSeconds: elapsed,
          progressPercent: Math.floor((elapsed / this.data.totalSeconds) * 100)
        })
      }
    }, 1000)
  },

  /**
   * 进入下一阶段
   */
  nextPhase() {
    const nextPhase = breatheService.getNextPhase(
      this.data.currentPhase,
      this.data.mode
    )

    const nextDuration = this.data.phaseConfig[nextPhase]

    // 检查是否完成一个周期（回到吸气阶段）
    let newCompletedCycles = this.data.completedCycles
    if (nextPhase === 'inhale' && this.data.currentPhase !== 'inhale') {
      // 从非吸气阶段回到吸气，说明完成了一个周期
      newCompletedCycles += 1
    }

    this.setData({
      currentPhase: nextPhase,
      phaseCountdown: nextDuration,
      breathText: breatheService.getPhaseText(nextPhase),
      completedCycles: newCompletedCycles
    })

    // 更新动画
    this.updateCircleAnimation()

    // 重新开始阶段计时
    this.startPhaseTimer()
  },

  /**
   * 更新圆圈动画
   */
  updateCircleAnimation() {
    const { currentPhase } = this.data

    // 根据阶段设置缩放
    const scaleConfig = {
      inhale: 1.3,
      hold: 1.3,
      exhale: 1.0
    }

    this.setData({
      circleScale: scaleConfig[currentPhase] || 1
    })
  },

  /**
   * 完成训练
   */
  completeTraining() {
    this.clearTimers()

    // 保存训练记录
    breatheService.saveTrainingRecord({
      mode: this.data.mode,
      durationMinutes: this.data.durationMinutes,
      pacePerMinute: this.data.pacePerMinute,
      completed: true,
      startTime: new Date(Date.now() - this.data.elapsedSeconds * 1000).toISOString(),
      createdAt: new Date().toISOString()
    })

    // 显示完成状态
    this.setData({
      isCompleted: true,
      isActive: false,
      progressPercent: 100
    })

    // 延迟返回
    setTimeout(() => {
      wx.showToast({
        title: '训练完成！',
        icon: 'success',
        duration: 2000
      })

      setTimeout(() => {
        wx.navigateBack()
      }, 2000)
    }, 500)
  },

  /**
   * 清除阶段计时器
   */
  clearPhaseTimer() {
    if (this.phaseTimer) {
      clearInterval(this.phaseTimer)
      this.phaseTimer = null
    }
  },

  /**
   * 清除总计时器
   */
  clearTotalTimer() {
    if (this.totalTimer) {
      clearInterval(this.totalTimer)
      this.totalTimer = null
    }
  },

  /**
   * 清除所有计时器
   */
  clearTimers() {
    this.clearPhaseTimer()
    this.clearTotalTimer()
  },

  /**
   * 页面隐藏时暂停
   */
  onHide() {
    if (this.data.isActive && !this.data.isPaused && !this.data.isCompleted) {
      this.setData({ isPaused: true })
      this.clearTimers()
    }
  },

  /**
   * 页面卸载时清理
   */
  onUnload() {
    this.clearTimers()
  }
})
