const app = getApp()
const { request } = require('../../../utils/request')

Page({
  data: {
    user: null,
    stats: {
      checkInDays: 128,
      safeDays: 45,
      monthlyIncidents: 3
    },
    recentEvents: [
      { title: '课堂表现良好', time: '2026-07-13', type: '正常' },
      { title: '与同学发生口角', time: '2026-07-10', type: '需关注' },
    ],
    navItems: [
      { label: '首页', icon: '🏠', path: '/pages/parent/index/index' },
      { label: '我的孩子', icon: '👶', path: '/pages/parent/child/index' },
      { label: '我的', icon: '👤', path: '/pages/parent/profile/index' }
    ],
    activeNav: '/pages/parent/child/index'
  },

  onShow() {
    this.setData({ user: app.globalData.userInfo })
  },

  goPage(e) {
    const { path } = e.currentTarget.dataset
    wx.navigateTo({ url: path })
  },

  switchTab(event) {
    const { path } = event.currentTarget.dataset
    if (path === this.data.activeNav) return
    wx.redirectTo({ url: path })
  }
})
