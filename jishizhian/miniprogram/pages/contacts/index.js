const app = getApp()
const { request } = require('../../utils/request')

Page({
  data: {
    role: '',
    isContactTeacher: false,
    contacts: [
      { name: '小明家长', child: '小明', phone: '138****0001' },
      { name: '小红家长', child: '小红', phone: '138****0002' },
      { name: '小刚家长', child: '小刚', phone: '138****0003' },
      { name: '小丽家长', child: '小丽', phone: '138****0004' },
      { name: '小华家长', child: '小华', phone: '138****0005' },
    ],
    showMsgModal: false,
    msgTarget: null,
    msgContent: '',
    msgList: [],
  },

  onLoad(options) {
    if (options && options.action === 'contact') {
      this.setData({ isContactTeacher: true })
    }
  },

  onShow() {
    const role = app.globalData.userRole || 'teacher'
    this.setData({ role })
    this.loadMessages()
  },

  openMsg(e) {
    const idx = e.currentTarget.dataset.idx
    if (this.data.role === 'teacher') {
      this.setData({ showMsgModal: true, msgTarget: this.data.contacts[idx], msgContent: '' })
    }
  },

  contactTeacher() {
    const user = app.globalData.userInfo
    this.setData({
      showMsgModal: true,
      msgTarget: { name: '王老师', child: user.childName || '我的孩子' },
      msgContent: '',
    })
  },

  closeMsg() {
    this.setData({ showMsgModal: false, msgContent: '' })
  },

  onMsgInput(e) {
    this.setData({ msgContent: e.detail.value })
  },

  async sendMsg() {
    const { msgTarget, msgContent, role } = this.data
    if (!msgContent.trim()) {
      wx.showToast({ title: '请输入消息内容', icon: 'none' })
      return
    }
    const user = app.globalData.userInfo
    const isTeacher = role === 'teacher'
    const msg = {
      id: Date.now(),
      from: isTeacher ? '王老师' : user.name,
      to: isTeacher ? msgTarget.name : '王老师',
      child: msgTarget.child,
      content: msgContent.trim(),
      time: new Date().toLocaleString('zh-CN'),
      type: isTeacher ? 'teacher' : 'parent',
    }
    try { await request('/messages/send', 'POST', msg) } catch (e) {}
    let list = wx.getStorageSync('messages') || []
    list.unshift(msg)
    wx.setStorageSync('messages', list)
    this.loadMessages()
    this.setData({ showMsgModal: false, msgContent: '' })
    wx.showToast({ title: '消息已发送', icon: 'success' })
  },

  async loadMessages() {
    try {
      const data = await request('/messages', 'GET')
      if (data && data.length > 0) { this.setData({ msgList: data }); return }
    } catch (e) {}
    const list = wx.getStorageSync('messages') || []
    this.setData({ msgList: list })
  },
})
