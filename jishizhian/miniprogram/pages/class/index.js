Page({
  data: {
    // 用户信息
    user: {
      avatar: '',
      name: '王老师',
      school: '学校',
      className: '七年级二班'
    },
    // 霸凌日期（极低频率：几个月一次）
    bullyingDates: [],           // 本月无霸凌
    bullyingHistory: {           // 历史霸凌（按年月记录）
      "2026-03": { count: 1, days: [15] },
      "2026-06": { count: 1, days: [8] },
    },
    // 日历
    calendar: [],
    year: 0,
    month: 0,
    monthLabel: '',
    weekDays: ['日', '一', '二', '三', '四', '五', '六'],
    // 霸凌日期（模拟——实际应从后端获取）
    bullyingDates: [3, 7, 12, 19, 25],
    // 编辑弹窗
    showEditModal: false,
    editForm: { name: '', school: '', className: '' },
    // 底部导航
    navItems: [
      { label: '首页', icon: '🏠', path: '/pages/index/index' },
      { label: '我的班级', icon: '🏫', path: '/pages/class/index' },
      { label: '我的', icon: '👤', path: '/pages/profile/index' }
    ],
    activeNav: '/pages/class/index'
  },

  onLoad() {
    this.generateCalendar()
    this.loadUserInfo()
  },

  onShow() {
    this.setData({ activeNav: '/pages/class/index' })
  },

  /* ===== 用户信息 ===== */

  /** 从全局加载用户信息 */
  loadUserInfo() {
    const app = getApp()
    if (app.globalData) {
      const updates = {}
      if (app.globalData.userInfo) {
        updates['user.name'] = app.globalData.userInfo.name || this.data.user.name
        updates['user.school'] = app.globalData.userInfo.school || this.data.user.school
        updates['user.className'] = app.globalData.userInfo.className || this.data.user.className
      }
      if (app.globalData.avatarUrl) {
        updates['user.avatar'] = app.globalData.avatarUrl
      }
      if (Object.keys(updates).length) {
        this.setData(updates)
      }
    }
  },

  /** 更换头像（本地相册/拍照） */
  changeAvatar() {
    wx.chooseImage({
      count: 1,
      sizeType: ['compressed'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        this.setData({ 'user.avatar': res.tempFilePaths[0] })
        wx.showToast({ title: '头像已更新', icon: 'success' })
      }
    })
  },

  /** 打开编辑信息弹窗 */
  openEditInfo() {
    this.setData({
      showEditModal: true,
      editForm: {
        name: this.data.user.name,
        school: this.data.user.school,
        className: this.data.user.className
      }
    })
  },

  /** 关闭编辑弹窗 */
  closeEditModal() {
    this.setData({ showEditModal: false })
  },

  /** 编辑框输入 */
  onEditInput(e) {
    const { field } = e.currentTarget.dataset
    this.setData({ [`editForm.${field}`]: e.detail.value })
  },

  /** 保存信息编辑 */
  saveEditInfo() {
    const { name, school, className } = this.data.editForm
    if (!name.trim() || !school.trim() || !className.trim()) {
      wx.showToast({ title: '请完整填写信息', icon: 'none' })
      return
    }
    this.setData({
      'user.name': name.trim(),
      'user.school': school.trim(),
      'user.className': className.trim(),
      showEditModal: false
    })
    // 同步到全局
    const app = getApp()
    if (app.globalData) {
      if (!app.globalData.userInfo) app.globalData.userInfo = {}
      app.globalData.userInfo.name = name.trim()
      app.globalData.userInfo.school = school.trim()
      app.globalData.userInfo.className = className.trim()
    }
    wx.showToast({ title: '信息已更新', icon: 'success' })
  },

  /* ===== 日历（支持翻页） ===== */

  generateCalendar(year, month) {
    const now = new Date()
    year = year || now.getFullYear()
    month = month || now.getMonth() + 1

    const firstDay = new Date(year, month - 1, 1).getDay()
    const daysInMonth = new Date(year, month, 0).getDate()

    const monthLabel = `${year}年${month}月`
    const today = now.getDate()
    const thisYear = now.getFullYear()
    const thisMonth = now.getMonth() + 1

    const calendar = []
    let id = 0
    for (let i = 0; i < firstDay; i++) {
      calendar.push({ id: id++, empty: true })
    }
    // 取当前月的历史霸凌日期
    const key = `${year}-${String(month).padStart(2, '0')}`
    const history = this.data.bullyingHistory[key] || { days: [] }

    for (let d = 1; d <= daysInMonth; d++) {
      const isFuture = year > thisYear || (year === thisYear && month > thisMonth) || (year === thisYear && month === thisMonth && d > today)
      calendar.push({
        id: id++,
        day: d,
        isToday: year === thisYear && month === thisMonth && d === today,
        isFuture,
        isBullying: !isFuture && history.days.includes(d),
      })
    }
    // 计算统计
    const monthlyIncidents = history.count || 0
    // 连续安全天数：最近一次霸凌距今
    let lastBullyDate = 0
    for (const [k, h] of Object.entries(this.data.bullyingHistory)) {
      const [y, m] = k.split('-').map(Number)
      for (const d of h.days) {
        const ts = new Date(y, m - 1, d).getTime()
        if (ts > lastBullyDate) lastBullyDate = ts
      }
    }
    const safeDays = lastBullyDate > 0
      ? Math.floor((now.getTime() - lastBullyDate) / 86400000)
      : today

    this.setData({ calendar, year, month, monthLabel, stats: { checkInDays: today, safeDays, monthlyIncidents } })
  },

  /** 上个月 */
  prevMonth() {
    let { year, month } = this.data
    month--
    if (month < 1) { month = 12; year-- }
    this.generateCalendar(year, month)
  },

  /** 下个月 */
  nextMonth() {
    let { year, month } = this.data
    month++
    if (month > 12) { month = 1; year++ }
    this.generateCalendar(year, month)
  },

  /** 切换底部导航 */
  switchTab(event) {
    const { path } = event.currentTarget.dataset
    if (path === this.data.activeNav) return
    wx.redirectTo({ url: path })
  }
})
