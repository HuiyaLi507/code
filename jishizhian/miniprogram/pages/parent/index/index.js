const app = getApp()

const parentModules = [
  [
    { title: '我的孩子', icon: '👶', path: '/pages/parent/child/index', color: 'blue' },
    { title: '心理状态', icon: '🧠', path: '/pages/mental/index', color: 'orange' },
    { title: '行为记录', icon: '📋', path: '/pages/records/index', color: 'light' },
    { title: '心理评估', icon: '🎨', path: '/pages/assessment/index', color: 'orange' },
  ],
  [
    { title: '家长通讯录', icon: '👨‍👩‍👧', path: '/pages/parent/contacts/index', color: 'light' },
    { title: '通知消息', icon: '💬', path: '/pages/messages/index', color: 'blue' },
    { title: '联系老师', icon: '✉️', path: '/pages/contacts/index?action=contact', color: 'light' },
    { title: '个人设置', icon: '⚙️', path: '/pages/parent/profile/index', color: 'blue' },
  ],
]

Page({
  data: {
    userInfo: null,
    now: '',
    modules: parentModules,
    navItems: [
      { label: '首页', icon: '🏠', path: '/pages/parent/index/index' },
      { label: '我的孩子', icon: '👶', path: '/pages/parent/child/index' },
      { label: '我的', icon: '👤', path: '/pages/parent/profile/index' }
    ],
    activeNav: '/pages/parent/index/index'
  },

  onShow() {
    this.setData({ userInfo: app.globalData.userInfo })
    this.updateTime()
  },

  updateTime() {
    const date = new Date()
    const week = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][date.getDay()]
    const pad = (n) => String(n).padStart(2, '0')
    this.setData({
      now: `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${week} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
    })
  },

  goPage(event) {
    const { path } = event.currentTarget.dataset
    wx.navigateTo({ url: path })
  },

  switchTab(event) {
    const { path } = event.currentTarget.dataset
    if (path === this.data.activeNav) return
    wx.redirectTo({ url: path })
  }
})
