// pages/study/study.js
/**
 * 拾贝页面
 * 包含工具箱入口和待办清单功能
 */

Page({
  /**
   * 页面的初始数据
   */
  data: {
    // 待办任务列表
    todoList: [],
    // 弹窗显示状态
    showModal: false,
    // 是否为编辑模式
    isEditMode: false,
    // 当前编辑的任务ID
    editingId: null,
    // 新任务表单数据
    newTodo: {
      title: '',
      dueDate: '',
      urgency: 'medium' // high/medium/low
    },
    // 今天的日期（用于日期选择器的起始日期）
    today: ''
  },

  /**
   * 生命周期函数--监听页面加载
   */
  async onLoad(options) {
    // 初始化云数据库
    this.db = wx.cloud.database()

    // 设置今天日期
    const today = this.formatDate(new Date())
    this.setData({
      today,
      'newTodo.dueDate': today
    })

    // 等待获取 OpenID 后再加载待办列表
    try {
      await getApp().getOpenID()
      this.loadTodoList()
    } catch (err) {
      console.error('获取 OpenID 失败:', err)
      wx.showToast({
        title: '请稍后再试',
        icon: 'none'
      })
    }
  },

  /**
   * 生命周期函数--监听页面显示
   * 每次显示页面时刷新数据
   */
  async onShow() {
    // 等待获取 OpenID 后再加载待办列表
    try {
      await getApp().getOpenID()
      this.loadTodoList()
    } catch (err) {
      console.error('获取 OpenID 失败:', err)
    }
  },

  /**
   * 加载待办任务列表
   */
  loadTodoList() {
    const app = getApp()
    const openid = app.globalData.openid

    if (!openid) {
      console.error('OpenID 未获取')
      wx.showToast({
        title: '请稍后再试',
        icon: 'none'
      })
      return
    }

    // 从云数据库获取待办任务
    this.db.collection('todos')
      .where({
        _openid: openid
      })
      .orderBy('completed', 'asc')
      .orderBy('createdAt', 'desc')
      .get()
      .then(res => {
        const todoList = res.data || []
        this.setData({ todoList })
      })
      .catch(err => {
        console.error('加载待办失败:', err)
        wx.showToast({
          title: '加载失败',
          icon: 'none'
        })
      })
  },

  /**
   * 点击工具箱 - 口袋卡片
   */
  onCardsTap() {
    wx.navigateTo({
      url: '/pages/cards/cards'
    })
  },

  /**
   * 点击工具箱 - 专注空间
   */
  onTimerTap() {
    wx.navigateTo({
      url: '/pages/timer/timer'
    })
  },

  /**
   * 点击添加任务按钮
   */
  onAddTodo() {
    // 重置表单数据
    const today = this.formatDate(new Date())
    this.setData({
      showModal: true,
      isEditMode: false,
      editingId: null,
      newTodo: {
        title: '',
        dueDate: today,
        urgency: 'medium'
      }
    })
  },

  /**
   * 点击编辑任务
   */
  onEditTodo(e) {
    const id = e.currentTarget.dataset.id
    const todo = this.data.todoList.find(item => item._id === id)

    if (!todo) return

    this.setData({
      showModal: true,
      isEditMode: true,
      editingId: id,
      newTodo: {
        title: todo.title,
        dueDate: todo.dueDate,
        urgency: todo.urgency
      }
    })
  },

  /**
   * 关闭弹窗
   */
  onCloseModal() {
    this.setData({
      showModal: false,
      isEditMode: false,
      editingId: null
    })
  },

  /**
   * 阻止冒泡（防止点击弹窗内容时关闭弹窗）
   */
  onStopPropagation() {
    // 空函数，仅用于阻止事件冒泡
  },

  /**
   * 任务名称输入
   */
  onTitleInput(e) {
    this.setData({
      'newTodo.title': e.detail.value
    })
  },

  /**
   * 日期选择
   */
  onDateChange(e) {
    this.setData({
      'newTodo.dueDate': e.detail.value
    })
  },

  /**
   * 紧急程度选择
   */
  onUrgencyChange(e) {
    const urgency = e.currentTarget.dataset.urgency
    this.setData({
      'newTodo.urgency': urgency
    })
  },

  /**
   * 确认添加/保存任务
   */
  onConfirmSave() {
    const { newTodo, isEditMode, editingId } = this.data

    if (!newTodo.title.trim()) {
      wx.showToast({
        title: '请输入任务名称',
        icon: 'none'
      })
      return
    }

    // 显示加载提示
    wx.showLoading({
      title: isEditMode ? '保存中...' : '添加中...',
      mask: true
    })

    if (isEditMode) {
      // 编辑模式：更新现有任务
      this.db.collection('todos').doc(editingId).update({
        data: {
          title: newTodo.title.trim(),
          dueDate: newTodo.dueDate,
          urgency: newTodo.urgency
        }
      })
      .then(() => {
        wx.hideLoading()
        wx.showToast({
          title: '保存成功',
          icon: 'success'
        })
        // 关闭弹窗
        this.setData({ showModal: false, isEditMode: false, editingId: null })
        // 刷新列表
        this.loadTodoList()
      })
      .catch(err => {
        console.error('更新任务失败:', err)
        wx.hideLoading()
        wx.showToast({
          title: '保存失败',
          icon: 'none'
        })
      })
    } else {
      // 添加模式：创建新任务
      this.db.collection('todos').add({
        data: {
          title: newTodo.title.trim(),
          dueDate: newTodo.dueDate,
          urgency: newTodo.urgency,
          completed: false,
          createdAt: new Date(),
          completedAt: null
        }
      })
      .then(res => {
        wx.hideLoading()
        wx.showToast({
          title: '添加成功',
          icon: 'success'
        })
        // 关闭弹窗
        this.setData({ showModal: false })
        // 刷新列表
        this.loadTodoList()
      })
      .catch(err => {
        console.error('添加任务失败:', err)
        wx.hideLoading()
        wx.showToast({
          title: '添加失败',
          icon: 'none'
        })
      })
    }
  },

  /**
   * 切换任务完成状态
   */
  onToggleTodo(e) {
    const id = e.currentTarget.dataset.id

    // 根据当前状态确定新的完成状态
    const todo = this.data.todoList.find(item => item._id === id)
    if (!todo) return

    const newCompletedStatus = !todo.completed

    // 构建更新数据，只包含必要字段
    const updateData = {
      completed: newCompletedStatus
    }

    // 只有标记为完成时才设置 completedAt
    if (newCompletedStatus) {
      updateData.completedAt = new Date()
    }

    // 执行更新
    this.db.collection('todos').doc(id).update({
      data: updateData
    })
    .then(() => {
      this.loadTodoList()
      wx.showToast({
        title: newCompletedStatus ? '已完成' : '已恢复',
        icon: 'success',
        duration: 1500
      })
    })
    .catch(err => {
      console.error('更新任务失败:', err)
      wx.showToast({
        title: '操作失败',
        icon: 'none'
      })
    })
  },

  /**
   * 删除任务
   */
  onDeleteTodo(e) {
    const id = e.currentTarget.dataset.id

    // 确认删除
    wx.showModal({
      title: '确认删除',
      content: '确定要删除这个任务吗？',
      confirmText: '删除',
      confirmColor: '#EF5350',
      success: (res) => {
        if (res.confirm) {
          // 从云数据库删除
          this.db.collection('todos').doc(id).remove()
            .then(() => {
              // 更新本地数据
              const updatedList = this.data.todoList.filter(item => item._id !== id)
              this.setData({ todoList: updatedList })

              wx.showToast({
                title: '已删除',
                icon: 'success'
              })
            })
            .catch(err => {
              console.error('删除任务失败:', err)
              wx.showToast({
                title: '删除失败',
                icon: 'none'
              })
            })
        }
      }
    })
  },

  /**
   * 格式化日期为 YYYY-MM-DD
   * @param {Date} date - 日期对象
   * @returns {string} 格式化后的日期字符串
   */
  formatDate(date) {
    const year = date.getFullYear()
    const month = String(date.getMonth() + 1).padStart(2, '0')
    const day = String(date.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
  },

  /**
   * 下拉刷新
   */
  onPullDownRefresh() {
    this.loadTodoList()
    wx.stopPullDownRefresh()
  }
})
