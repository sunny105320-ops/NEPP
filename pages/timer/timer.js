// pages/timer/timer.js
/**
 * 专注计时器
 * 极简设计，宁静专注
 * 升级版：支持项目管理、正计时/倒计时模式、云数据库存储
 */

Page({
  /**
   * 页面的初始数据
   */
  data: {
    // 显示的时间字符串 HH:MM:SS
    displayTime: '00:00:00',
    // 累计秒数
    totalSeconds: 0,
    // 初始秒数（倒计时模式使用）
    initialSeconds: 0,
    // 计时器状态：idle-空闲, running-运行中, paused-已暂停
    status: 'idle',
    // 开始时间戳
    startTime: null,
    // 当前项目
    currentProject: {
      _id: '',
      name: '默认专注',
      mode: 'countup',
      countdownMinutes: 25
    },
    // 项目列表
    projectList: [],
    // 今日专注次数
    todayCount: 0,
    // 项目列表弹窗显示状态
    showProjectModal: false,
    // 创建/编辑项目弹窗显示状态
    showCreateModal: false,
    // 是否为编辑模式
    isEditMode: false,
    // 当前编辑的项目ID
    editingProjectId: null,
    // 项目表单数据
    projectForm: {
      name: '',
      mode: 'countup',
      countdownMinutes: 25
    }
  },

  /**
   * 计时器 ID
   */
  timerId: null,

  /**
   * 云数据库实例
   */
  db: null,

  /**
   * 生命周期函数--监听页面加载
   */
  async onLoad(options) {
    // 初始化云数据库
    this.db = wx.cloud.database()

    // 等待获取 OpenID 后再加载数据
    try {
      await getApp().getOpenID()
      await this.loadProjects()  // 等待项目加载完成

      // 检查 currentProject 是否已设置
      console.log('onLoad - 当前项目 ID:', this.data.currentProject._id)

      // 加载今日统计
      this.loadTodayStats()
    } catch (err) {
      console.error('获取 OpenID 失败:', err)
    }
  },

  /**
   * 生命周期函数--监听页面显示
   */
  async onShow() {
    // 等待获取 OpenID 后再刷新今日统计
    try {
      await getApp().getOpenID()

      // 如果 currentProject 还没有加载，先加载项目列表
      if (!this.data.currentProject._id) {
        console.log('onShow - 项目未加载，开始加载项目列表')
        await this.loadProjects()
        console.log('onShow - 项目加载完成，当前项目 ID:', this.data.currentProject._id)
      }

      // 加载今日统计
      this.loadTodayStats()
    } catch (err) {
      console.error('获取 OpenID 失败:', err)
    }
  },

  /**
   * 生命周期函数--监听页面卸载
   * 清除定时器，防止内存泄漏
   */
  onUnload() {
    this.clearTimer()
  },

  /**
   * 生命周期函数--监听页面隐藏
   * 页面隐藏时暂停计时
   */
  onHide() {
    if (this.data.status === 'running') {
      this.onPause()
    }
  },

  /**
   * 加载项目列表
   */
  async loadProjects() {
    const app = getApp()
    const openid = app.globalData.openid

    if (!openid) {
      console.error('OpenID 未获取')
      // 使用默认项目
      return
    }

    try {
      const res = await this.db.collection('focus_projects')
        .where({
          _openid: openid
        })
        .orderBy('lastUsedAt', 'desc')
        .orderBy('createdAt', 'desc')
        .get()

      const projectList = res.data || []

      // 如果没有项目，创建默认项目
      if (projectList.length === 0) {
        await this.createDefaultProject()
        return
      }

      // 设置当前项目（第一个项目）
      const currentProject = projectList[0]

      // 使用 Promise 包装 setData，确保完成后再继续
      await new Promise(resolve => {
        this.setData({
          projectList,
          currentProject
        }, resolve)
      })

      // 根据项目模式初始化时间显示
      this.initTimeDisplay()

      console.log('✅ 项目加载完成，当前项目:', currentProject.name, 'ID:', currentProject._id)
    } catch (err) {
      console.error('加载项目失败:', err)
      // 使用本地默认项目
    }
  },

  /**
   * 创建默认项目
   */
  async createDefaultProject() {
    const app = getApp()
    const openid = app.globalData.openid

    if (!openid) return

    try {
      const defaultProject = {
        name: '默认专注',
        mode: 'countup',
        countdownMinutes: 25,
        createdAt: new Date(),
        lastUsedAt: new Date()
      }

      const res = await this.db.collection('focus_projects').add({
        data: defaultProject
      })

      const newProject = {
        _id: res._id,
        ...defaultProject
      }

      // 使用 Promise 包装 setData
      await new Promise(resolve => {
        this.setData({
          projectList: [newProject],
          currentProject: newProject
        }, resolve)
      })

      this.initTimeDisplay()

      console.log('✅ 默认项目创建完成，ID:', newProject._id)
    } catch (err) {
      console.error('创建默认项目失败:', err)
    }
  },

  /**
   * 初始化时间显示
   */
  initTimeDisplay() {
    const { currentProject } = this.data

    if (currentProject.mode === 'countdown') {
      // 倒计时模式：显示设定的时间
      const seconds = currentProject.countdownMinutes * 60
      this.setData({
        initialSeconds: seconds,
        totalSeconds: seconds,
        displayTime: this.formatTime(seconds)
      })
    } else {
      // 正计时模式：从 0 开始
      this.setData({
        initialSeconds: 0,
        totalSeconds: 0,
        displayTime: '00:00:00'
      })
    }
  },

  /**
   * 加载今日统计
   */
  async loadTodayStats() {
    const app = getApp()
    const openid = app.globalData.openid
    const { currentProject } = this.data

    if (!openid) {
      console.log('OpenID 未获取，无法加载今日统计')
      return
    }

    if (!currentProject._id) {
      console.log('当前项目未设置，无法加载今日统计')
      this.setData({ todayCount: 0 })
      return
    }

    try {
      // 使用与 saveRecord 相同的日期格式
      const today = new Date().toISOString().split('T')[0]

      console.log('查询今日专注统计:', {
        openid: openid.substring(0, 8) + '...',
        projectId: currentProject._id,
        date: today
      })

      const res = await this.db.collection('study_records')
        .where({
          _openid: openid,
          projectId: currentProject._id,
          date: today
        })
        .count()

      console.log('今日专注次数查询结果:', res.total)

      this.setData({
        todayCount: res.total || 0
      })
    } catch (err) {
      console.error('加载今日统计失败:', err)
      this.setData({ todayCount: 0 })
    }
  },

  /**
   * 开始专注
   */
  onStart() {
    const { currentProject } = this.data
    const startTime = Date.now()

    // 更新项目最后使用时间
    this.updateProjectLastUsed()

    this.setData({
      status: 'running',
      startTime
    })

    // 启动定时器，每秒更新一次
    this.timerId = setInterval(() => {
      this.tick()
    }, 1000)
  },

  /**
   * 计时心跳
   */
  tick() {
    const now = Date.now()
    const elapsed = Math.floor((now - this.data.startTime) / 1000)

    if (this.data.currentProject.mode === 'countdown') {
      // 倒计时模式
      const remaining = Math.max(0, this.data.initialSeconds - elapsed)
      this.setData({
        totalSeconds: remaining,
        displayTime: this.formatTime(remaining)
      })

      // 倒计时结束
      if (remaining === 0) {
        this.onCountdownFinish()
      }
    } else {
      // 正计时模式（原有逻辑）
      this.setData({
        totalSeconds: elapsed,
        displayTime: this.formatTime(elapsed)
      })
    }
  },

  /**
   * 暂停
   */
  onPause() {
    this.clearTimer()
    this.setData({
      status: 'paused'
    })
  },

  /**
   * 继续计时
   */
  onResume() {
    const { currentProject, totalSeconds } = this.data

    if (currentProject.mode === 'countdown') {
      // 倒计时模式：重新计算开始时间
      const startTime = Date.now() - (this.data.initialSeconds - totalSeconds) * 1000
      this.setData({
        status: 'running',
        startTime
      })
    } else {
      // 正计时模式（原有逻辑）
      const startTime = Date.now() - (totalSeconds * 1000)
      this.setData({
        status: 'running',
        startTime
      })
    }

    this.timerId = setInterval(() => {
      this.tick()
    }, 1000)
  },

  /**
   * 结束并记录
   */
  async onFinish() {
    this.clearTimer()

    const { totalSeconds, startTime, currentProject, todayCount } = this.data
    const minutes = Math.floor(totalSeconds / 60)

    // 如果时间太短，提示用户
    if (totalSeconds < 10) {
      wx.showToast({
        title: '时间太短啦，再坚持一下~',
        icon: 'none'
      })
      this.setData({
        status: 'paused'
      })
      return
    }

    // 保存记录到云数据库
    await this.saveRecord(startTime, totalSeconds)

    // 直接更新今日计数（比重新查询更可靠）
    this.setData({
      todayCount: todayCount + 1
    })

    // 异步刷新今日统计（可能有延迟）
    setTimeout(async () => {
      await this.loadTodayStats()
    }, 500)

    // 显示完成提示
    wx.showModal({
      title: '🌟 专注完成',
      content: `真棒！又积累了 ${minutes} 分钟的专注时光\n\n该项目今日专注总次数：${todayCount + 1} 次`,
      showCancel: false,
      confirmText: '继续加油',
      success: () => {
        // 重置计时器
        this.reset()
      }
    })
  },

  /**
   * 倒计时结束
   */
  async onCountdownFinish() {
    this.clearTimer()

    const { initialSeconds, currentProject, todayCount } = this.data
    const minutes = Math.floor(initialSeconds / 60)
    const startTime = Date.now() - initialSeconds * 1000

    // 震动提醒
    wx.vibrateShort({
      type: 'heavy'
    })

    // 保存记录到云数据库
    await this.saveRecord(startTime, initialSeconds)

    // 直接更新今日计数（比重新查询更可靠）
    this.setData({
      todayCount: todayCount + 1
    })

    // 异步刷新今日统计（可能有延迟）
    setTimeout(async () => {
      await this.loadTodayStats()
    }, 500)

    // 显示完成提示
    wx.showModal({
      title: '🍅 番茄钟完成',
      content: `专注 ${minutes} 分钟结束！休息一下吧~\n\n该项目今日专注总次数：${todayCount + 1} 次`,
      showCancel: false,
      confirmText: '继续加油',
      success: () => {
        // 重置计时器
        this.reset()
      }
    })
  },

  /**
   * 保存专注记录到云数据库
   * @param {number} startTime - 开始时间戳
   * @param {number} duration - 持续时长（秒）
   */
  async saveRecord(startTime, duration) {
    const app = getApp()
    const openid = app.globalData.openid
    const { currentProject } = this.data

    if (!openid) {
      // 降级到本地存储
      this.saveRecordToLocal(startTime, duration)
      return
    }

    try {
      const today = new Date(startTime).toISOString().split('T')[0]

      await this.db.collection('study_records').add({
        data: {
          projectId: currentProject._id,
          projectName: currentProject.name,
          mode: currentProject.mode,
          duration: duration,
          startTime: new Date(startTime),
          date: today
        }
      })

      console.log('专注记录已保存到云数据库')
    } catch (err) {
      console.error('保存记录失败，降级到本地存储:', err)
      // 降级到本地存储
      this.saveRecordToLocal(startTime, duration)
    }
  },

  /**
   * 保存专注记录到本地存储（降级方案）
   */
  saveRecordToLocal(startTime, duration) {
    try {
      const { currentProject } = this.data
      let records = wx.getStorageSync('study_records') || []

      const record = {
        id: Date.now().toString(),
        projectId: currentProject._id,
        projectName: currentProject.name,
        mode: currentProject.mode,
        duration: duration,
        startTime: startTime,
        date: new Date(startTime).toISOString().split('T')[0]
      }

      records.push(record)

      // 只保留最近 100 条记录
      if (records.length > 100) {
        records = records.slice(-100)
      }

      wx.setStorageSync('study_records', records)
      console.log('专注记录已保存到本地存储:', record)
    } catch (error) {
      console.error('保存本地记录失败:', error)
    }
  },

  /**
   * 清除定时器
   */
  clearTimer() {
    if (this.timerId) {
      clearInterval(this.timerId)
      this.timerId = null
    }
  },

  /**
   * 重置计时器
   */
  reset() {
    this.clearTimer()
    this.initTimeDisplay()
    this.setData({
      status: 'idle',
      startTime: null
    })
  },

  /**
   * 格式化时间为 HH:MM:SS
   * @param {number} seconds - 总秒数
   * @returns {string} 格式化后的时间字符串
   */
  formatTime(seconds) {
    const hours = Math.floor(seconds / 3600)
    const minutes = Math.floor((seconds % 3600) / 60)
    const secs = seconds % 60

    const pad = (num) => num.toString().padStart(2, '0')

    return `${pad(hours)}:${pad(minutes)}:${pad(secs)}`
  },

  /**
   * 获取今天的日期 YYYY-MM-DD
   */
  getTodayDate() {
    const today = new Date()
    const year = today.getFullYear()
    const month = String(today.getMonth() + 1).padStart(2, '0')
    const day = String(today.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
  },

  /**
   * 更新项目最后使用时间
   */
  async updateProjectLastUsed() {
    const { currentProject } = this.data
    if (!currentProject._id) return

    try {
      await this.db.collection('focus_projects').doc(currentProject._id).update({
        data: {
          lastUsedAt: new Date()
        }
      })
    } catch (err) {
      console.error('更新项目使用时间失败:', err)
    }
  },

  /* ==================== 项目管理功能 ==================== */

  /**
   * 显示项目列表弹窗
   */
  onShowProjectList() {
    this.setData({
      showProjectModal: true
    })
  },

  /**
   * 关闭项目列表弹窗
   */
  onCloseProjectModal() {
    this.setData({
      showProjectModal: false
    })
  },

  /**
   * 选择项目
   */
  async onSelectProject(e) {
    const id = e.currentTarget.dataset.id
    const project = this.data.projectList.find(p => p._id === id)

    if (!project) return

    // 如果正在计时，不允许切换
    if (this.data.status === 'running' || this.data.status === 'paused') {
      wx.showToast({
        title: '请先结束当前专注',
        icon: 'none'
      })
      return
    }

    this.setData({
      currentProject: project,
      showProjectModal: false
    })

    // 更新项目使用时间
    await this.updateProjectLastUsed()

    // 重新初始化时间显示
    this.initTimeDisplay()

    // 刷新今日统计
    this.loadTodayStats()
  },

  /**
   * 创建项目按钮点击
   */
  onCreateProject() {
    this.setData({
      showCreateModal: true,
      isEditMode: false,
      editingProjectId: null,
      projectForm: {
        name: '',
        mode: 'countup',
        countdownMinutes: 25
      }
    })
  },

  /**
   * 编辑项目
   */
  onEditProject(e) {
    const id = e.currentTarget.dataset.id
    const project = this.data.projectList.find(p => p._id === id)

    if (!project) return

    this.setData({
      showCreateModal: true,
      showProjectModal: false,
      isEditMode: true,
      editingProjectId: id,
      projectForm: {
        name: project.name,
        mode: project.mode,
        countdownMinutes: project.countdownMinutes || 25
      }
    })
  },

  /**
   * 删除项目
   */
  onDeleteProject(e) {
    const id = e.currentTarget.dataset.id
    const project = this.data.projectList.find(p => p._id === id)

    if (!project) return

    // 如果是当前项目，不允许删除
    if (project._id === this.data.currentProject._id) {
      wx.showToast({
        title: '无法删除当前项目',
        icon: 'none'
      })
      return
    }

    // 确认删除
    wx.showModal({
      title: '确认删除',
      content: `确定要删除项目"${project.name}"吗？`,
      confirmText: '删除',
      confirmColor: '#EF5350',
      success: async (res) => {
        if (res.confirm) {
          try {
            await this.db.collection('focus_projects').doc(id).remove()

            // 更新本地列表
            const updatedList = this.data.projectList.filter(p => p._id !== id)
            this.setData({
              projectList: updatedList
            })

            wx.showToast({
              title: '已删除',
              icon: 'success'
            })
          } catch (err) {
            console.error('删除项目失败:', err)
            wx.showToast({
              title: '删除失败',
              icon: 'none'
            })
          }
        }
      }
    })
  },

  /**
   * 关闭创建项目弹窗
   */
  onCloseCreateModal() {
    this.setData({
      showCreateModal: false,
      isEditMode: false,
      editingProjectId: null
    })
  },

  /**
   * 项目名称输入
   */
  onProjectNameInput(e) {
    this.setData({
      'projectForm.name': e.detail.value
    })
  },

  /**
   * 模式选择
   */
  onModeChange(e) {
    const mode = e.currentTarget.dataset.mode
    this.setData({
      'projectForm.mode': mode
    })
  },

  /**
   * 时长选择
   */
  onTimeChange(e) {
    const time = parseInt(e.currentTarget.dataset.time)
    this.setData({
      'projectForm.countdownMinutes': time
    })
  },

  /**
   * 自定义时长输入
   */
  onCustomTimeInput(e) {
    const inputValue = e.detail.value.trim()

    // 如果输入为空，暂时设为 0（不做限制，允许用户继续输入）
    if (inputValue === '') {
      this.setData({
        'projectForm.countdownMinutes': 0
      })
      return
    }

    // 解析数字并限制范围 1-120 分钟
    let value = parseInt(inputValue)
    if (isNaN(value)) {
      value = 25  // 无效输入时使用默认值
    } else {
      value = Math.max(1, Math.min(120, value))
    }

    this.setData({
      'projectForm.countdownMinutes': value
    })
  },

  /**
   * 确认创建/编辑项目
   */
  async onConfirmProject() {
    const { projectForm, isEditMode, editingProjectId } = this.data

    if (!projectForm.name.trim()) {
      wx.showToast({
        title: '请输入项目名称',
        icon: 'none'
      })
      return
    }

    // 处理倒计时时长：如果为 0 或无效，使用默认值 25
    const countdownMinutes = projectForm.mode === 'countdown'
      ? (projectForm.countdownMinutes > 0 ? projectForm.countdownMinutes : 25)
      : 25

    wx.showLoading({
      title: isEditMode ? '保存中...' : '创建中...',
      mask: true
    })

    try {
      if (isEditMode) {
        // 编辑模式
        await this.db.collection('focus_projects').doc(editingProjectId).update({
          data: {
            name: projectForm.name.trim(),
            mode: projectForm.mode,
            countdownMinutes: countdownMinutes
          }
        })

        // 更新本地列表
        const updatedList = this.data.projectList.map(p => {
          if (p._id === editingProjectId) {
            return {
              ...p,
              name: projectForm.name.trim(),
              mode: projectForm.mode,
              countdownMinutes: countdownMinutes
            }
          }
          return p
        })

        this.setData({
          projectList: updatedList
        })

        // 如果编辑的是当前项目，更新当前项目
        if (editingProjectId === this.data.currentProject._id) {
          const updatedProject = updatedList.find(p => p._id === editingProjectId)
          this.setData({
            currentProject: updatedProject
          })
          this.initTimeDisplay()
        }

        wx.hideLoading()
        wx.showToast({
          title: '保存成功',
          icon: 'success'
        })
      } else {
        // 创建模式
        const res = await this.db.collection('focus_projects').add({
          data: {
            name: projectForm.name.trim(),
            mode: projectForm.mode,
            countdownMinutes: countdownMinutes,
            createdAt: new Date(),
            lastUsedAt: new Date()
          }
        })

        const newProject = {
          _id: res._id,
          name: projectForm.name.trim(),
          mode: projectForm.mode,
          countdownMinutes: countdownMinutes,
          createdAt: new Date(),
          lastUsedAt: new Date()
        }

        // 添加到列表
        const updatedList = [newProject, ...this.data.projectList]
        this.setData({
          projectList: updatedList
        })

        wx.hideLoading()
        wx.showToast({
          title: '创建成功',
          icon: 'success'
        })
      }

      // 关闭弹窗
      this.setData({
        showCreateModal: false,
        isEditMode: false,
        editingProjectId: null
      })
    } catch (err) {
      console.error('保存项目失败:', err)
      wx.hideLoading()
      wx.showToast({
        title: '操作失败',
        icon: 'none'
      })
    }
  },

  /**
   * 阻止冒泡
   */
  onStopPropagation() {
    // 空函数，仅用于阻止事件冒泡
  }
})
