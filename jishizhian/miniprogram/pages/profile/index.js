const { request } = require('../../utils/request')

Page({
  data: {
    modelInfo: null,
    profile: {
      school: '学校',
      role: '班主任',
      className: '七年级二班',
      account: '王老师',
      avatar: '王',
      phone: '138****2026'
    },
    navItems: [
      { label: '首页', icon: '🏠', path: '/pages/index/index' },
      { label: '我的班级', icon: '🏫', path: '/pages/class/index' },
      { label: '我的', icon: '👤', path: '/pages/profile/index' }
    ],
    activeNav: '/pages/profile/index'
  },

  onShow() {
    this.loadModels()
  },

  async loadModels() {
    try {
      const modelInfo = await request('/models')
      this.setData({ modelInfo })
    } catch (error) {
      wx.showToast({ title: '模型状态获取失败', icon: 'none' })
    }
  },

  switchTab(event) {
    const { path } = event.currentTarget.dataset
    if (path === this.data.activeNav) {
      return
    }
    wx.redirectTo({ url: path })
  }
})
