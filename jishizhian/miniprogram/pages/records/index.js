const app = getApp()

// 演示数据（首次加载时写入）
if (!app.globalData.events) {
  app.globalData.events = [
    { id: 1, title: '行为分析结果（demo.mp4）', time: '2026-07-20 14:30', location: '操场', source: '行为分析', riskLevel: '中', status: '待判断', description: '检测到推搡行为' },
    { id: 2, title: '学生冲突', time: '2026-07-20 10:00', location: '教学楼3楼', source: '手动上报', riskLevel: '高', status: '确认霸凌', description: '两名学生发生肢体冲突' },
  ]
}

Page({
  data: {
    mode: 'warning',
    events: [],
    showVideoModal: false,
    currentVideo: '',
  },

  onLoad(options) {
    this.childName = options.child || ''
    const mode = options.mode || 'warning'
    this.setData({ mode })
    const title = mode === 'records' ? '事件记录' : mode === 'parent' ? `${this.childName}的行为记录` : '预警系统'
    wx.setNavigationBarTitle({ title })
  },

  onShow() {
    this.refresh()
  },

  refresh() {
    const all = app.globalData.events || []
    const mode = this.data.mode
    if (mode === 'parent') {
      // 家长模式：只看自己孩子的记录
      this.setData({ events: all.filter(e => e.description && e.description.includes(this.childName)) })
    } else if (mode === 'warning') {
      this.setData({ events: all.filter(e => e.status === '待判断') })
    } else {
      this.setData({ events: all.filter(e => e.status !== '待判断') })
    }
  },

  confirm(e) {
    const id = e.currentTarget.dataset.id
    const all = app.globalData.events || []
    const item = all.find(x => x.id === id)
    if (item) item.status = '确认霸凌'
    wx.showToast({ title: '已确认为霸凌', icon: 'success' })
    this.refresh()
  },

  reject(e) {
    const id = e.currentTarget.dataset.id
    const all = app.globalData.events || []
    const item = all.find(x => x.id === id)
    if (item) item.status = '误报'
    wx.showToast({ title: '已驳回', icon: 'success' })
    this.refresh()
  },

  playVideo(e) {
    const file = e.currentTarget.dataset.file
    if (!file) return
    this.setData({
      currentVideo: app.globalData.apiBase.replace('/api', '/uploads/') + file,
      showVideoModal: true
    })
  },

  closeVideo() { this.setData({ showVideoModal: false, currentVideo: '' }) },
})
