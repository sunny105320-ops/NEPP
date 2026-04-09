// pages/calendar/calendar.js
/**
 * AI研友日历
 * 反内卷的专注足迹记录页
 */

Page({
  /**
   * 页面的初始数据
   */
  data: {
    // 当前选中的日期 YYYY-MM-DD
    selectedDate: '',
    // 格式化后的日期显示 MM月DD日 星期X
    displayDate: '',
    // 当天的专注记录列表
    dayRecords: [],
    // 当天总专注时长（分钟）
    totalMinutes: 0,
    // 当天专注次数
    recordCount: 0,
    // AI 研友来信
    aiMessage: '',
    // AI 研友头像/图标
    aiAvatar: '🌱',
    // 随笔记相关
    noteContent: '',
    noteLength: 0,
    noteLoading: false,
    noteSaving: false,
    // 日历网格相关
    currentYear: new Date().getFullYear(),
    currentMonth: new Date().getMonth() + 1,
    weekdays: ['日', '一', '二', '三', '四', '五', '六'],
    calendarDays: [],
    // 周视图/月视图切换状态
    isWeekView: false
  },

  /**
   * 生命周期函数--监听页面加载
   */
  onLoad(options) {
    // 初始化云数据库
    this.db = wx.cloud.database()

    // 默认显示今天
    const today = new Date()
    const todayStr = this.formatDate(today)

    // 先设置基础数据，让页面快速渲染
    this.setData({
      selectedDate: todayStr,
      currentYear: today.getFullYear(),
      currentMonth: today.getMonth() + 1
    })

    // 立即生成日历数据（同步操作，很快）
    this.refreshCalendar()

    // 使用 setTimeout 将数据加载推迟到下一帧，避免阻塞页面渲染
    setTimeout(() => {
      this.loadDayRecords(todayStr)
      this.loadDayNote(todayStr)
    }, 50)
  },

  /**
   * 生命周期函数--监听页面显示
   * 每次显示页面时刷新数据
   */
  onShow() {
    const { selectedDate } = this.data
    if (selectedDate) {
      this.loadDayRecords(selectedDate)
      this.loadDayNote(selectedDate)
    }
  },

  /**
   * 回到今天
   */
  onBackToToday() {
    const today = new Date()
    const todayStr = this.formatDate(today)

    this.setData({
      selectedDate: todayStr,
      currentYear: today.getFullYear(),
      currentMonth: today.getMonth() + 1
    })

    this.refreshCalendar()
    this.loadDayRecords(todayStr)
    this.loadDayNote(todayStr)
  },

  /**
   * 生成日历网格数据
   */
  generateCalendarDays(year, month) {
    const firstDay = new Date(year, month - 1, 1)
    const lastDay = new Date(year, month, 0)
    const startWeekday = firstDay.getDay()
    const daysInMonth = lastDay.getDate()

    const today = new Date()
    const todayStr = this.formatDate(today)

    const { selectedDate } = this.data
    const days = []

    // 填充上月的日期
    const prevMonthLastDay = new Date(year, month - 1, 0).getDate()
    for (let i = startWeekday - 1; i >= 0; i--) {
      days.push({
        day: prevMonthLastDay - i,
        dateStr: this.formatDate(new Date(year, month - 2, prevMonthLastDay - i)),
        isToday: false,
        isSelected: false,
        isOtherMonth: true
      })
    }

    // 填充当月日期
    for (let i = 1; i <= daysInMonth; i++) {
      const dateStr = this.formatDate(new Date(year, month - 1, i))
      days.push({
        day: i,
        dateStr: dateStr,
        isToday: dateStr === todayStr,
        isSelected: dateStr === selectedDate,
        isOtherMonth: false
      })
    }

    // 填充下月日期
    const remainingCells = 42 - days.length
    for (let i = 1; i <= remainingCells; i++) {
      days.push({
        day: i,
        dateStr: this.formatDate(new Date(year, month, i)),
        isToday: false,
        isSelected: false,
        isOtherMonth: true
      })
    }

    return days
  },

  /**
   * 生成周视图数据（基于选中日期，支持跨月/跨年）
   */
  generateWeekDays(selectedDate) {
    const selectedDateObj = new Date(selectedDate)
    const today = new Date()
    const todayStr = this.formatDate(today)

    // 计算选中日期所在周的周日（getDay() 返回 0-6，0是周日）
    const dayOfWeek = selectedDateObj.getDay()
    const sundayDate = new Date(selectedDateObj)
    sundayDate.setDate(selectedDateObj.getDate() - dayOfWeek)

    const days = []
    const oneDayMs = 24 * 60 * 60 * 1000

    // 生成一周的7天数据
    for (let i = 0; i < 7; i++) {
      const currentDate = new Date(sundayDate.getTime() + i * oneDayMs)
      const dateStr = this.formatDate(currentDate)

      days.push({
        day: currentDate.getDate(),
        dateStr: dateStr,
        isToday: dateStr === todayStr,
        isSelected: dateStr === selectedDate,
        isOtherMonth: currentDate.getMonth() !== selectedDateObj.getMonth()
      })
    }

    return days
  },

  /**
   * 刷新日历网格
   */
  refreshCalendar() {
    const { currentYear, currentMonth, isWeekView, selectedDate } = this.data
    let calendarDays

    if (isWeekView) {
      // 周视图：基于选中日期生成周数据
      calendarDays = this.generateWeekDays(selectedDate)
    } else {
      // 月视图：渲染整月
      calendarDays = this.generateCalendarDays(currentYear, currentMonth)
    }

    this.setData({ calendarDays })
  },

  /**
   * 上个月
   */
  onPrevMonth() {
    let { currentYear, currentMonth } = this.data
    currentMonth--
    if (currentMonth < 1) {
      currentMonth = 12
      currentYear--
    }
    this.setData({ currentYear, currentMonth })
    this.refreshCalendar()
  },

  /**
   * 下个月
   */
  onNextMonth() {
    let { currentYear, currentMonth } = this.data
    currentMonth++
    if (currentMonth > 12) {
      currentMonth = 1
      currentYear++
    }
    this.setData({ currentYear, currentMonth })
    this.refreshCalendar()
  },

  /**
   * 选择日期
   */
  onSelectDay(e) {
    const dateStr = e.currentTarget.dataset.date
    this.setData({ selectedDate: dateStr })

    this.refreshCalendar()

    this.loadDayRecords(dateStr)
    this.loadDayNote(dateStr)
  },

  /**
   * 切换日历视图（周视图/月视图）
   */
  toggleCalendarView() {
    const newWeekView = !this.data.isWeekView
    this.setData({
      isWeekView: newWeekView
    })
    this.refreshCalendar()
  },

  /**
   * 触摸开始 - 记录起始 X 坐标
   */
  onTouchStart(e) {
    this.touchStartX = e.touches[0].pageX
  },

  /**
   * 触摸结束 - 判断横向滑动（仅在周视图下生效）
   */
  onTouchEnd(e) {
    const { isWeekView } = this.data

    // 只在周视图模式下响应横向滑动
    if (!isWeekView) {
      return
    }

    const touchEndX = e.changedTouches[0].pageX
    const deltaX = touchEndX - this.touchStartX

    // 向左滑动超过 50px → 下一周
    if (deltaX < -50) {
      this.goToNextWeek()
    }
    // 向右滑动超过 50px → 上一周
    else if (deltaX > 50) {
      this.goToPrevWeek()
    }
  },

  /**
   * 切换到下一周
   */
  goToNextWeek() {
    const { selectedDate } = this.data
    const currentDate = new Date(selectedDate)
    currentDate.setDate(currentDate.getDate() + 7)
    const newDateStr = this.formatDate(currentDate)

    // 同步更新年月（跨月时自动调整）
    const newYear = currentDate.getFullYear()
    const newMonth = currentDate.getMonth() + 1

    this.setData({
      selectedDate: newDateStr,
      currentYear: newYear,
      currentMonth: newMonth
    })
    this.refreshCalendar()
    this.loadDayRecords(newDateStr)
    this.loadDayNote(newDateStr)
  },

  /**
   * 切换到上一周
   */
  goToPrevWeek() {
    const { selectedDate } = this.data
    const currentDate = new Date(selectedDate)
    currentDate.setDate(currentDate.getDate() - 7)
    const newDateStr = this.formatDate(currentDate)

    // 同步更新年月（跨月时自动调整）
    const newYear = currentDate.getFullYear()
    const newMonth = currentDate.getMonth() + 1

    this.setData({
      selectedDate: newDateStr,
      currentYear: newYear,
      currentMonth: newMonth
    })
    this.refreshCalendar()
    this.loadDayRecords(newDateStr)
    this.loadDayNote(newDateStr)
  },

  /**
   * 加载指定日期的专注记录
   * @param {string} dateStr - 日期字符串 YYYY-MM-DD
   */
  loadDayRecords(dateStr) {
    const app = getApp()
    const openid = app.globalData.openid

    if (!openid) {
      console.error('OpenID 未获取，请稍后再试')
      wx.showToast({
        title: '请稍后再试',
        icon: 'none'
      })
      return
    }

    // 从云数据库获取专注记录
    this.db.collection('study_records')
      .where({
        _openid: openid,
        date: dateStr
      })
      .get()
      .then(res => {
        const dayRecords = res.data || []

        // 计算总时长（分钟）
        const totalSeconds = dayRecords.reduce((sum, record) => sum + (record.duration || 0), 0)
        const totalMinutes = Math.round(totalSeconds / 60)

        // 获取星期几
        const dateObj = new Date(dateStr)
        const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
        const weekday = weekdays[dateObj.getDay()]

        // 格式化日期显示
        const month = dateObj.getMonth() + 1
        const day = dateObj.getDate()
        const displayDate = `${month}月${day}日 · ${weekday}`

        // 生成 AI 研友来信
        const { aiMessage, aiAvatar } = this.generateAIMessage(totalMinutes, dayRecords.length)

        this.setData({
          dayRecords,
          totalMinutes,
          recordCount: dayRecords.length,
          displayDate,
          aiMessage,
          aiAvatar
        })
      })
      .catch(err => {
        console.error('加载记录失败:', err)
        // 如果云数据库获取失败，尝试从本地获取
        this.loadLocalRecords(dateStr)
      })
  },

  /**
   * 从本地存储加载记录（备用方案）
   */
  loadLocalRecords(dateStr) {
    try {
      const allRecords = wx.getStorageSync('study_records') || []
      const dayRecords = allRecords.filter(record => record.date === dateStr)

      const totalSeconds = dayRecords.reduce((sum, record) => sum + record.duration, 0)
      const totalMinutes = Math.round(totalSeconds / 60)

      const dateObj = new Date(dateStr)
      const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
      const weekday = weekdays[dateObj.getDay()]

      const month = dateObj.getMonth() + 1
      const day = dateObj.getDate()
      const displayDate = `${month}月${day}日 · ${weekday}`

      const { aiMessage, aiAvatar } = this.generateAIMessage(totalMinutes, dayRecords.length)

      this.setData({
        dayRecords,
        totalMinutes,
        recordCount: dayRecords.length,
        displayDate,
        aiMessage,
        aiAvatar
      })
    } catch (error) {
      console.error('加载本地记录失败:', error)
    }
  },

  /**
   * 根据专注时长生成 AI 研友鼓励语
   * @param {number} minutes - 专注时长（分钟）
   * @param {number} count - 专注次数
   * @returns {Object} { aiMessage, aiAvatar }
   */
  generateAIMessage(minutes, count) {
    let aiMessage = ''
    let aiAvatar = '🌱'

    if (minutes === 0) {
      // 没有专注记录
      const restMessages = [
        '今天休息也是为了更好地出发~',
        '给自己放个假，明天又是新的一天',
        '偶尔停下来，看看身边的风景',
        '休息是成长的一部分，别有压力',
        '今天的状态也很棒，明天继续'
      ]
      aiMessage = restMessages[Math.floor(Math.random() * restMessages.length)]
      aiAvatar = '🌙'
    } else if (minutes < 15) {
      // 15分钟以内
      const warmMessages = [
        '开始就是进步，每分钟都值得骄傲',
        '小步前进也是一种成长',
        '今天迈出了第一步，真棒！',
        '专注的时光会慢慢积累成习惯',
        '点点滴滴，都是向上的力量'
      ]
      aiMessage = warmMessages[Math.floor(Math.random() * warmMessages.length)]
      aiAvatar = '🌱'
    } else if (minutes < 30) {
      // 15-30分钟
      const encourageMessages = [
        '不错的开始！保持这个节奏',
        '专注的感觉很棒，对吧？',
        '今天的状态在线，继续加油~',
        '你在慢慢培养专注的习惯',
        '这份坚持，时间会给你答案'
      ]
      aiMessage = encourageMessages[Math.floor(Math.random() * encourageMessages.length)]
      aiAvatar = '🌿'
    } else if (minutes < 60) {
      // 30-60分钟
      const praiseMessages = [
        '今天的专注力值得掌声',
        '这种沉浸的感觉真好',
        '你在为自己的目标默默努力',
        '专注的你是闪闪发光的',
        '这份投入，终将变成你的底气'
      ]
      aiMessage = praiseMessages[Math.floor(Math.random() * praiseMessages.length)]
      aiAvatar = '🌳'
    } else if (minutes < 120) {
      // 1-2小时
      const amazingMessages = [
        '你的专注力像繁星一样闪耀',
        '今天的你超出了自己的预期',
        '这种深度思考的状态很珍贵',
        '你正在成为更好的自己',
        '每一次专注都在积累未来的光芒'
      ]
      aiMessage = amazingMessages[Math.floor(Math.random() * amazingMessages.length)]
      aiAvatar = '⭐'
    } else {
      // 2小时以上
      const legendaryMessages = [
        '今天的你简直是专注大师！',
        '这种投入程度，想不进步都难',
        '你在用行动诠释坚持的意义',
        '星辰大海，始于足下的专注',
        '今天的努力，是未来惊喜的伏笔'
      ]
      aiMessage = legendaryMessages[Math.floor(Math.random() * legendaryMessages.length)]
      aiAvatar = '🌟'
    }

    return { aiMessage, aiAvatar }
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
   * 格式化时长显示
   * @param {number} seconds - 秒数
   * @returns {string} 格式化后的时长
   */
  formatDuration(seconds) {
    const minutes = Math.floor(seconds / 60)
    const secs = seconds % 60

    if (minutes > 0) {
      return secs > 0 ? `${minutes}分${secs}秒` : `${minutes}分钟`
    }
    return `${secs}秒`
  },

  /**
   * 格式化时间显示
   * @param {number} timestamp - 时间戳
   * @returns {string} 格式化后的时间
   */
  formatTime(timestamp) {
    const date = new Date(timestamp)
    const hours = String(date.getHours()).padStart(2, '0')
    const minutes = String(date.getMinutes()).padStart(2, '0')
    return `${hours}:${minutes}`
  },

  /**
   * 下拉刷新
   */
  onPullDownRefresh() {
    const { selectedDate } = this.data
    this.loadDayRecords(selectedDate)
    this.loadDayNote(selectedDate)
    wx.stopPullDownRefresh()
  },

  /**
   * 加载指定日期的随笔记
   * @param {string} dateStr - 日期字符串 YYYY-MM-DD
   */
  loadDayNote(dateStr) {
    const app = getApp()
    const openid = app.globalData.openid

    if (!openid) {
      return
    }

    this.setData({ noteLoading: true })

    // 从云数据库获取随笔记
    this.db.collection('user_notes')
      .where({
        _openid: openid,
        date: dateStr
      })
      .get()
      .then(res => {
        const noteData = res.data && res.data.length > 0 ? res.data[0] : null
        const noteContent = noteData ? (noteData.content || '') : ''
        this.setData({
          noteContent,
          noteLoading: false
        })
      })
      .catch(err => {
        console.error('加载随笔记失败:', err)
        this.setData({ noteLoading: false })
      })
  },

  /**
   * 随笔记内容变化
   */
  onNoteInput(e) {
    const value = e.detail.value
    this.setData({
      noteContent: value,
      noteLength: value.length
    })
  },

  /**
   * 保存随笔记
   */
  onSaveNote() {
    const app = getApp()
    const openid = app.globalData.openid
    const { selectedDate, noteContent } = this.data

    if (!openid) {
      wx.showToast({
        title: '请稍后再试',
        icon: 'none'
      })
      return
    }

    this.setData({ noteSaving: true })

    // 先查询是否已有该日期的笔记
    this.db.collection('user_notes')
      .where({
        _openid: openid,
        date: selectedDate
      })
      .get()
      .then(res => {
        if (res.data && res.data.length > 0) {
          // 更新已有笔记
          const noteId = res.data[0]._id
          return this.db.collection('user_notes').doc(noteId).update({
            data: {
              content: noteContent,
              updateTime: new Date()
            }
          })
        } else {
          // 创建新笔记
          return this.db.collection('user_notes').add({
            data: {
              date: selectedDate,
              content: noteContent,
              createTime: new Date(),
              updateTime: new Date()
            }
          })
        }
      })
      .then(() => {
        this.setData({ noteSaving: false })
        wx.showToast({
          title: '保存成功',
          icon: 'success'
        })
      })
      .catch(err => {
        console.error('保存随笔记失败:', err)
        this.setData({ noteSaving: false })
        wx.showToast({
          title: '保存失败',
          icon: 'none'
        })
      })
  }
})
