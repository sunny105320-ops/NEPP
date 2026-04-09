// pages/breathe-config/breathe-config.js
// 参数设置页
const breatheService = require('../../services/breathe_service.js')

Page({
  data: {
    // 从URL参数获取的模式
    mode: '',

    // 模式信息
    modeInfo: null,

    // 训练时长选项
    durationOptions: [1, 2, 3],

    // 呼吸节奏选项
    paceOptions: [6, 7, 8],

    // 当前选择的值
    selectedDuration: 2,      // 默认2分钟
    selectedPace: 7,          // 默认7次/分

    // 选择器显示的索引
    durationIndex: 1,         // 默认选中2分钟（索引1）
    paceIndex: 1,             // 默认选中7次/分（索引1）

    // 阶段时长预览
    phasePreview: {},

    // 总周期数
    totalCycles: 0
  },

  /**
   * 页面加载
   */
  onLoad(options) {
    const mode = options.mode || breatheService.BREATH_MODES.BALANCE
    const modeInfo = breatheService.MODE_INFO[mode] || breatheService.MODE_INFO[breatheService.BREATH_MODES.BALANCE]

    this.setData({
      mode: mode,
      modeInfo: modeInfo
    })

    // 计算并显示阶段时长预览
    this.updatePhasePreview()
  },

  /**
   * 更新阶段时长预览
   */
  updatePhasePreview() {
    const phaseDurations = breatheService.calculatePhaseDurations(
      this.data.mode,
      this.data.selectedPace
    )

    const totalCycles = Math.floor(this.data.selectedDuration * this.data.selectedPace)

    this.setData({
      phasePreview: phaseDurations,
      totalCycles: totalCycles
    })
  },

  /**
   * 训练时长选择器变化
   */
  onDurationChange(e) {
    const index = parseInt(e.detail.value)
    const duration = this.data.durationOptions[index]

    this.setData({
      durationIndex: index,
      selectedDuration: duration
    })

    this.updatePhasePreview()
  },

  /**
   * 呼吸节奏选择器变化
   */
  onPaceChange(e) {
    const index = parseInt(e.detail.value)
    const pace = this.data.paceOptions[index]

    this.setData({
      paceIndex: index,
      selectedPace: pace
    })

    this.updatePhasePreview()
  },

  /**
   * 开始训练
   */
  onStartTraining() {
    const params = {
      mode: this.data.mode,
      duration: this.data.selectedDuration,
      pace: this.data.selectedPace
    }

    wx.navigateTo({
      url: `/pages/breathe-practice/breathe-practice?mode=${params.mode}&duration=${params.duration}&pace=${params.pace}`
    })
  }
})
