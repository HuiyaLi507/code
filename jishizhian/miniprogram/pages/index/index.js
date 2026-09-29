const homeModules = [
  [
    { title: '家长通讯录', icon: '👨‍👩‍👧', path: '/pages/contacts/index', className: 'light' },
    { title: '查看监控', icon: '📹', path: '/pages/monitor/index', className: 'blue' },
    { title: '预警系统', icon: '🚨', path: '/pages/records/index?mode=warning', className: 'light' },
    { title: '我的班级', icon: '🏫', path: '/pages/class/index', className: 'blue' }
  ],
  [
    { title: '事件上报', icon: '📌', path: '/pages/report/index', className: 'light' },
    { title: '事件记录', icon: '🗂', path: '/pages/records/index?mode=records', className: 'blue' },
    { title: '统计分析', icon: '📊', path: '/pages/stats/index', className: 'light' },
    { title: '处置跟踪', icon: '✅', path: '/pages/tracking/index', className: 'blue' }
  ],
  [
    { title: '心理状态监测', icon: '🧠', path: '/pages/mental/index', className: 'orange' },
    { title: '行为分析', icon: '🎬', path: '/pages/behavior/index', className: 'deep-orange' },
    { title: '心理健康评估', icon: '🎨', path: '/pages/assessment/index', className: 'orange' },
    { title: '情绪识别', icon: '🎤', path: '/pages/audio/index', className: 'deep-orange' }
  ],
  [
    { title: '嫌疑人员检测', icon: '🚨', path: '/pages/face/index', className: 'light' },
    { title: '文本检测', icon: '📝', path: '/pages/text/index', className: 'blue' },
    { title: '趋势分析', icon: '📈', path: '/pages/trends/index', className: 'light' },
    { title: '规则配置', icon: '⚙️', path: '/pages/profile/index', className: 'blue' }
  ],
  [
    { title: '用户管理', icon: '👤', path: '/pages/users/index', className: 'light' },
    { title: '权限管理', icon: '🔐', path: '/pages/permissions/index', className: 'blue' },
    { title: '系统设置', icon: '🛠', path: '/pages/profile/index', className: 'light' },
    { title: '退出登录', icon: '↩️', path: '/pages/login/index', className: 'blue' }
  ]
]

Page({
  data: {
    now: '',
    modules: homeModules,
    stats: [
      { value: '17.21%', label: '同比增长率' },
      { value: '9.40s', label: '平均响应时间' }
    ],
    navItems: [
      { label: '首页', icon: '🏠', path: '/pages/index/index' },
      { label: '我的班级', icon: '🏫', path: '/pages/class/index' },
      { label: '我的', icon: '👤', path: '/pages/profile/index' }
    ],
    activeNav: '/pages/index/index'
  },

  onShow() {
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
    if (path === '/pages/login/index') {
      wx.reLaunch({ url: path })
      return
    }
    wx.navigateTo({ url: path })
  },

  switchTab(event) {
    const { path } = event.currentTarget.dataset
    if (path === this.data.activeNav) {
      return
    }
    wx.redirectTo({ url: path })
  }
})
