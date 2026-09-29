const app = getApp()
const { request } = require('../../utils/request')

Page({
  data: {
    messages: [],
    userInfo: null,
  },

  onShow() {
    this.setData({ userInfo: app.globalData.userInfo })
    this.loadMessages()
  },

  async loadMessages() {
    const user = app.globalData.userInfo
    // 从后端加载
    try {
      const data = await request('/messages?child=' + (user.childName || ''), 'GET')
      if (data && data.length > 0) {
        this.setData({ messages: data })
        return
      }
    } catch (e) {}
    // 降级到本地
    const all = wx.getStorageSync('messages') || []
    const mine = all.filter(m => m.to === user.name || m.child === user.childName)
    this.setData({ messages: mine })
  },
})
