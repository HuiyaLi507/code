const app = getApp()

Page({
  data: {
    title: '',
    place: '',
    description: '',
    level: '中风险',
    levels: ['低风险', '中风险', '高风险'],
    submitting: false
  },

  onTitle(e) { this.setData({ title: e.detail.value }) },
  onPlace(e) { this.setData({ place: e.detail.value }) },
  onDesc(e) { this.setData({ description: e.detail.value }) },

  selectLevel(e) {
    this.setData({ level: e.currentTarget.dataset.level })
  },

  submit() {
    if (!this.data.title.trim()) {
      wx.showToast({ title: '请填写事件标题', icon: 'none' })
      return
    }
    this.setData({ submitting: true })

    if (!app.globalData.events) app.globalData.events = []
    app.globalData.events.unshift({
      id: Date.now(),
      title: this.data.title.trim(),
      time: new Date().toLocaleString('zh-CN', { hour12: false }).replace(/\//g, '-'),
      location: this.data.place.trim() || '未指定',
      source: '手动上报',
      riskLevel: this.data.level.replace('风险', ''),
      status: '确认霸凌',
      description: this.data.description.trim(),
    })

    this.setData({ title: '', place: '', description: '', level: '中风险', submitting: false })
    wx.showToast({ title: '上报成功', icon: 'success' })
  }
})
