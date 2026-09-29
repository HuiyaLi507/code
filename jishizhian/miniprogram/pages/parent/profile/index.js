const app = getApp()

Page({
  data: {
    user: null,
    navItems: [
      { label: '首页', icon: '🏠', path: '/pages/parent/index/index' },
      { label: '我的孩子', icon: '👶', path: '/pages/parent/child/index' },
      { label: '我的', icon: '👤', path: '/pages/parent/profile/index' }
    ],
    activeNav: '/pages/parent/profile/index'
  },

  onShow() {
    this.setData({ user: app.globalData.userInfo })
  },

  switchTab(event) {
    const { path } = event.currentTarget.dataset
    if (path === this.data.activeNav) return
    wx.redirectTo({ url: path })
  },

  logout() {
    wx.showModal({
      title: '退出登录',
      content: '确定要退出当前账号吗？',
      success: (res) => {
        if (res.confirm) {
          app.globalData.userInfo = null
          app.globalData.userRole = ''
          wx.reLaunch({ url: '/pages/login/index' })
        }
      }
    })
  }
})
