const { request } = require('../../utils/request')

Page({
  data: {
    content: '放学后你别走，我见你一次打你一次。',
    loading: false,
    result: null
  },

  onInput(event) {
    this.setData({ content: event.detail.value })
  },

  async submit() {
    if (!this.data.content.trim()) {
      wx.showToast({ title: '请输入文本', icon: 'none' })
      return
    }
    this.setData({ loading: true })
    try {
      const result = await request('/analyze/text', 'POST', { content: this.data.content })
      this.setData({ result })
    } catch (error) {
      console.error('文本检测请求失败:', error)
      const msg = (error && error.errMsg) || '请检查后端是否启动'
      wx.showToast({ title: msg, icon: 'none', duration: 3000 })
    } finally {
      this.setData({ loading: false })
    }
  }
})
