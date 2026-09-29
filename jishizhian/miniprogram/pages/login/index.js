const { request } = require('../../utils/request')
const app = getApp()

// 测试账号
const DEMO_TEACHER = { account: 'admin', password: '123456' }
const DEMO_PARENT = { childName: '小明', childId: '2024001' }

Page({
  data: {
    role: 'teacher',
    agreeNotice: true,
    account: DEMO_TEACHER.account,
    password: DEMO_TEACHER.password,
    childName: DEMO_PARENT.childName,
    childId: DEMO_PARENT.childId,
  },

  switchRole(e) {
    this.setData({ role: e.currentTarget.dataset.role })
  },

  onInput(e) {
    const { field } = e.currentTarget.dataset
    this.setData({ [field]: e.detail.value })
  },

  toggleNotice() {
    this.setData({ agreeNotice: !this.data.agreeNotice })
  },

  async login() {
    const { role, account, password, childName, childId } = this.data

    if (role === 'teacher') {
      if (!account || !password) {
        wx.showToast({ title: '请输入账号和密码', icon: 'none' })
        return
      }
    } else {
      if (!childName || !childId) {
        wx.showToast({ title: '请输入孩子姓名和学号', icon: 'none' })
        return
      }
    }

    wx.showLoading({ title: '登录中...' })

    // 本地验证测试账号
    if (role === 'teacher') {
      if (account === DEMO_TEACHER.account && password === DEMO_TEACHER.password) {
        // 本地模拟登录成功
        app.globalData.userInfo = {
          name: account, role: '教师', school: '学校',
          className: '七年级二班', phone: '138****2026'
        }
        app.globalData.userRole = 'teacher'
        app.globalData.token = 'demo_tk_' + Date.now()
        wx.hideLoading()
        wx.reLaunch({ url: '/pages/index/index' })
        return
      }
    } else {
      if (childName === DEMO_PARENT.childName && childId === DEMO_PARENT.childId) {
        app.globalData.userInfo = {
          name: childName + '家长', role: '家长', school: '学校',
          className: '七年级二班', childName, childId
        }
        app.globalData.userRole = 'parent'
        app.globalData.token = 'demo_tk_' + Date.now()
        wx.hideLoading()
        wx.reLaunch({ url: '/pages/parent/index/index' })
        return
      }
    }

    // 非测试账号→调后端验证
    try {
      const payload = role === 'teacher'
        ? { role, account }
        : { role, childName, childId }

      const res = await request('/login', 'POST', payload)

      app.globalData.userInfo = res.user
      app.globalData.userRole = role
      app.globalData.token = res.token

      wx.hideLoading()

      const target = role === 'teacher' ? '/pages/index/index' : '/pages/parent/index/index'
      wx.reLaunch({ url: target })

    } catch (error) {
      wx.hideLoading()
      wx.showToast({ title: '登录失败，请检查信息', icon: 'none' })
    }
  }
})
