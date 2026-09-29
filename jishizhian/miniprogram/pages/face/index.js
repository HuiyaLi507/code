const { request, upload } = require('../../utils/request')

Page({
  data: {
    imageFile: null,
    loading: false,
    uploading: false,
    previewUrl: '',
    result: null
  },

  /** 拍照或选择图片 */
  chooseImage() {
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        const temp = res.tempFiles[0]
        this.setData({
          imageFile: {
            path: temp.tempFilePath,
            name: temp.name || `图片_${Date.now()}.png`,
            size: (temp.size / 1024).toFixed(1) + 'KB'
          },
          previewUrl: temp.tempFilePath,
          result: null
        })
      }
    })
  },

  /** 上传并比对 */
  async submit() {
    const file = this.data.imageFile
    if (!file) {
      wx.showToast({ title: '请先选择图片', icon: 'none' })
      return
    }

    this.setData({ uploading: true, loading: true })

    try {
      const uploadRes = await upload('/upload', file.path, 'file')
      const fileName = uploadRes.fileName
      // 新接口字段: matchName, isSuspect, riskLevel, description, similarity
      const result = await request('/analyze/face', 'POST', { fileName })
      this.setData({ result })
    } catch (error) {
      console.error('比对请求失败:', error)
      const msg = (error && error.errMsg) || '请检查后端是否启动'
      wx.showToast({ title: msg, icon: 'none', duration: 3000 })
    } finally {
      this.setData({ uploading: false, loading: false })
    }
  }
})
