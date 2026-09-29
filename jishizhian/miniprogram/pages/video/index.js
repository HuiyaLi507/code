const { request, upload } = require('../../utils/request')

Page({
  data: {
    videoFile: null,
    loading: false,
    uploading: false,
    result: null,
    // 进度追踪
    taskId: null,
    progress: 0,
    progressMsg: '',
    showProgress: false,
  },

  /** 选择视频 */
  chooseVideo() {
    wx.chooseMedia({
      count: 1,
      mediaType: ['video'],
      sourceType: ['album', 'camera'],
      maxDuration: 60,
      success: (res) => {
        const temp = res.tempFiles[0]
        this.setData({
          videoFile: {
            path: temp.tempFilePath,
            name: temp.name || `视频_${Date.now()}.mp4`,
            duration: Math.floor(temp.duration) + 's',
            size: (temp.size / 1024 / 1024).toFixed(2) + 'MB'
          },
          result: null,
          progress: 0,
          progressMsg: '',
          showProgress: false,
        })
      }
    })
  },

  /** 上传并分析（异步 + 进度轮询） */
  async submit() {
    const file = this.data.videoFile
    if (!file) {
      wx.showToast({ title: '请先选择视频', icon: 'none' })
      return
    }

    this.setData({ uploading: true, loading: true, showProgress: true, progress: 0, progressMsg: '上传文件中...' })

    try {
      // 1. 上传文件
      const uploadRes = await upload('/upload', file.path, 'file')
      const fileName = uploadRes.fileName
      this.setData({ progressMsg: '文件上传完成，开始分析...' })

      // 2. 发起分析（异步，返回 taskId）
      const { taskId } = await request('/analyze/video', 'POST', { fileName })
      this.setData({ taskId, progressMsg: '分析中...' })

      // 3. 轮询进度
      await this._pollTask(taskId)

    } catch (error) {
      console.error('视频分析失败:', error)
      const msg = (error && error.errMsg) || '请检查后端是否启动'
      this.setData({ progressMsg: `失败: ${msg}` })
      wx.showToast({ title: msg, icon: 'none', duration: 3000 })
    } finally {
      this.setData({ uploading: false, loading: false })
    }
  },

  /** 轮询任务进度 */
  async _pollTask(taskId) {
    return new Promise((resolve, reject) => {
      const timer = setInterval(async () => {
        try {
          const task = await request('/task/' + taskId, 'GET')
          this.setData({
            progress: task.progress || 0,
            progressMsg: task.message || '处理中...',
          })

          if (task.status === 'completed') {
            clearInterval(timer)
            this.setData({ result: task.result, progress: 100, progressMsg: '分析完成' })
            resolve()
          } else if (task.status === 'error') {
            clearInterval(timer)
            reject({ errMsg: task.message || '分析失败' })
          }
        } catch (e) {
          // 轮询失败继续等
        }
      }, 2000)
    })
  }
})
