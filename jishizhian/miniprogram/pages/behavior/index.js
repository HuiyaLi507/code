const app = getApp()
const { request, upload } = require('../../utils/request')

Page({
  data: {
    mode: 'upload',        // upload | realtime
    videos: [],
    analysisResults: [],
    uploading: false,
    showVideoModal: false,
    currentVideo: '',
    analyzingId: null,
    progress: 0,
    progressMsg: '',
    showProgress: false,
    // 实时分析（边缘网关）
    detecting: false,
    statusText: '',
    result: {},
    logs: [],
    frameA: '', frameB: '', showA: true,
  },

  onLoad() {
    const saved = wx.getStorageSync('behavior_videos') || []
    const results = (wx.getStorageSync('behavior_results') || []).filter(r => r.classification)
    this.setData({ videos: saved, analysisResults: results })
  },

  onUnload() {
    this.stopDetection()
    this._unloaded = true
  },

  onHide() { this.stopDetection() },

  /** 切换上传/实时模式 */
  switchMode(e) {
    this.stopDetection()
    this.setData({ mode: e.currentTarget.dataset.mode })
    if (e.currentTarget.dataset.mode === 'realtime') {
      this.loadModel()
    }
  },

  /** 加载视频分析模型 */
  async loadModel() {
    try {
      const r = await request('/model/load/video', 'POST')
      console.log('[模型]', r.note || '已就绪')
    } catch (e) {
      console.error('[模型] 加载失败', e)
    }
  },

  /** 开始/停止检测 */
  toggleDetection() {
    if (this.data.detecting) {
      this.stopDetection()
    } else {
      this.startDetection()
    }
  },

  /** 开始检测 */
  async startDetection() {
    this._stopFlag = false
    const apiBase = app.globalData.apiBase
    this.setData({
      detecting: true,
      statusText: '连接中...',
      result: {}, logs: [],
      frameA: '',
      frameB: '',
      showA: true,
    })
    try {
      await request('/realtime/start', 'POST', {}, 5000)
      if (!this._stopFlag) {
        this.loadFrame('frameA')
        this.startAnalyze()
      }
    } catch (e) {
      this.stopDetection()
      this.setData({ statusText: '无法连接后端，请先启动5006服务' })
    }
  },

  onFrameError() {
    if (this._stopFlag) return
    this.setData({ statusText: '未收到画面，请检查摄像头或网关连接' })
    clearTimeout(this._frameRetry)
    this._frameRetry = setTimeout(() => {
      if (!this._stopFlag) this.loadFrame('frameA')
    }, 3000)
  },

  loadFrame(key) {
    const session = this._detectSession
    wx.downloadFile({
      url: app.globalData.apiBase + '/camera/snapshot?t=' + Date.now(),
      header: { Authorization: wx.getStorageSync('cloudAuthorization') || '' },
      timeout: 5000,
      success: res => {
        if (this._stopFlag || session !== this._detectSession) return
        if (res.statusCode !== 200) { this.onFrameError(); return }
        const previous = this.data[key]
        this.setData({ [key]: res.tempFilePath })
        if (previous && !previous.startsWith('http')) wx.getFileSystemManager().unlink({ filePath: previous })
      },
      fail: () => { if (!this._stopFlag && session === this._detectSession) this.onFrameError() }
    })
  },

  /** frameA 加载完 → 显示它 → 同时 frameB 开始加载下一帧 */
  onFrameA() {
    if (this._stopFlag) return
    const apiBase = app.globalData.apiBase
    this.setData({ showA: true })
    clearTimeout(this._frameRetry)
    this._frameRetry = setTimeout(() => {
      if (!this._stopFlag) this.loadFrame('frameB')
    }, 250)
  },

  /** frameB 加载完 → 显示它 → 同时 frameA 开始加载下一帧 */
  onFrameB() {
    if (this._stopFlag) return
    const apiBase = app.globalData.apiBase
    this.setData({ showA: false })
    clearTimeout(this._frameRetry)
    this._frameRetry = setTimeout(() => {
      if (!this._stopFlag) this.loadFrame('frameA')
    }, 250)
  },

  /** 停止 */
  stopDetection() {
    if (this.data.detecting) request('/realtime/stop', 'POST', {}, 5000).catch(() => {})
    this._stopFlag = true
    clearTimeout(this._frameRetry)
    this._detectSession = (this._detectSession || 0) + 1
    this.setData({ detecting: false })
  },

  /** 开始分析循环（轮询后端实时分析结果） */
  async startAnalyze() {
    const session = this._detectSession
    while (!this._stopFlag && session === this._detectSession) {
      try {
        await new Promise(r => setTimeout(r, 3000))
        if (this._stopFlag || session !== this._detectSession) return
        const s = await request('/realtime/status', 'GET', {}, 5000)
        if (this._stopFlag || session !== this._detectSession) return
        const online = s.online || false
        const risk = s.riskLevel || ''
        const desc = s.description || ''
        if (risk === '检测中') {
          this.setData({ result: {}, statusText: online ? '正在分析网关画面' : desc })
          continue
        }
        this.setData({
          result: online && s.classification && s.classification !== 'error' ? s : {},
          statusText: desc || (online ? '正在接收网关画面' : '等待网关连接'),
          logs: s.events || [],
        })
        if (online && s.isViolent === true && this._lastAlert !== s.lastDetect) {
          this._lastAlert = s.lastDetect
          wx.showModal({ title: `⚠️ 检测到${risk}风险`, content: desc || '', showCancel: false })
        }
      } catch (e) {
        console.error('检测失败:', e)
        if (session !== this._detectSession) return
        this.stopDetection()
        this.setData({ statusText: '后端连接中断，请检查服务后重新连接' })
      }
    }
  },

  /** 选择视频 */
  chooseVideo() {
    wx.chooseMedia({
      count: 1,
      mediaType: ['video'],
      sourceType: ['album', 'camera'],
      maxDuration: 60,
      success: (res) => {
        const tempFile = res.tempFiles[0]
        if (tempFile.size > 50 * 1024 * 1024 || tempFile.duration > 120) {
          wx.showToast({ title: '请选择120秒以内、50MB以内的视频', icon: 'none' })
          return
        }
        const video = {
          id: Date.now(),
          name: tempFile.name || `视频_${this.data.videos.length + 1}.mp4`,
          path: tempFile.tempFilePath,
          serverFile: '',   // 上传后填入
          duration: Math.floor(tempFile.duration) + 's',
          size: (tempFile.size / 1024 / 1024).toFixed(2) + 'MB'
        }
        const videos = [...this.data.videos, video]
        this.setData({ videos })
        wx.setStorageSync('behavior_videos', videos)
        wx.showToast({ title: '视频已添加', icon: 'success' })
      }
    })
  },

  /** 播放视频（优先用服务端地址，兜底本地路径） */
  playVideo(e) {
    const idx = e.currentTarget.dataset.idx
    const video = this.data.videos[idx]
    if (!video) return
    const apiBase = app.globalData.apiBase.replace('/api', '')
    const url = video.serverFile
      ? apiBase + '/uploads/' + video.serverFile
      : video.path
    this.setData({ currentVideo: url, showVideoModal: true })
  },

  closeVideo() {
    this.setData({ showVideoModal: false, currentVideo: '' })
  },

  /** 删除视频 */
  deleteVideo(e) {
    const id = e.currentTarget.dataset.id
    wx.showModal({
      title: '确认删除',
      content: '确定要删除这个视频吗？',
      success: (res) => {
        if (res.confirm) {
          const videos = this.data.videos.filter(v => v.id !== id)
          const results = this.data.analysisResults.filter(r => r.videoId !== id)
          this.setData({ videos, analysisResults: results })
          wx.setStorageSync('behavior_videos', videos)
          wx.setStorageSync('behavior_results', results)
        }
      }
    })
  },

  /** 分析单个视频 — 异步 + 进度轮询 */
  async analyzeVideo(e) {
    if (this.data.uploading) return
    const id = e.currentTarget.dataset.id
    const video = this.data.videos.find(v => v.id === id)
    if (!video) return

    this.setData({ analyzingId: id, showProgress: true, progress: 0, progressMsg: '上传文件中...', uploading: true })

    try {
      const uploadRes = await upload('/upload', video.path, 'file')
      const fileName = uploadRes.fileName

      // 保存服务端文件名，后续播放走服务端
      const videos = this.data.videos.map(v => v.id === id ? { ...v, serverFile: fileName } : v)
      this.setData({ videos, progressMsg: '分析中...' })
      wx.setStorageSync('behavior_videos', videos)

      const { taskId } = await request('/analyze/behavior', 'POST', { fileName })
      this.setData({ progressMsg: '分析中...' })
      await this._pollTask(id, video.name, taskId)
    } catch (error) {
      console.error('行为分析失败:', error)
      const msg = (error && (error.errMsg || error.error || error.message)) || '请检查后端是否启动'
      this.setData({ progressMsg: `失败: ${msg}` })
      wx.showToast({ title: msg, icon: 'none', duration: 3000 })
    } finally {
      this.setData({ uploading: false, analyzingId: null })
    }
  },

  /** 轮询任务进度 */
  async _pollTask(videoId, videoName, taskId) {
    return new Promise((resolve, reject) => {
      const started = Date.now()
      let busy = false
      let failures = 0
      const timer = setInterval(async () => {
        if (busy) return
        if (this._unloaded || Date.now() - started > 300000) {
          clearInterval(timer)
          reject({ errMsg: this._unloaded ? '已离开页面' : '分析超时，请稍后重试' })
          return
        }
        busy = true
        try {
          const task = await request('/task/' + taskId, 'GET', {}, 10000)
          failures = 0
          this.setData({ progress: task.progress || 0, progressMsg: task.message || '处理中...' })

          if (task.status === 'completed') {
            clearInterval(timer)
            const result = task.result
            const analysisResult = {
              videoId, videoName,
              classification: result.classification,
              label: result.label,
              riskLevel: result.riskLevel || '低',
              riskLevelClass: result.riskLevel === '高' ? 'high' : result.riskLevel === '中' ? 'medium' : 'low',
              confidence: result.confidence ? Math.round(result.confidence * 100) : 0,
              description: result.description || '',
              clips: result.clips || [],
              behaviorTags: result.behaviorTags || []
            }
            const results = [...this.data.analysisResults.filter(r => r.videoId !== videoId), analysisResult]
            this.setData({ analysisResults: results, progress: 100, progressMsg: '分析完成' })
            wx.setStorageSync('behavior_results', results)
            // 创建事件进入预警系统
            this.createEventFromAnalysis(result, videoName)
            wx.showToast({ title: result.isViolent ? '发现暴力，已加入预警' : result.label || '分析完成', icon: 'none' })
            resolve()
          } else if (task.status === 'error') {
            clearInterval(timer)
            this.setData({ progressMsg: '分析失败' })
            reject({ errMsg: task.message || '分析失败' })
          }
        } catch (e) {
          failures += 1
          if (failures >= 3) {
            clearInterval(timer)
            reject({ errMsg: '无法获取分析结果，请检查后端连接' })
          }
        } finally { busy = false }
      }, 2000)
    })
  },

  /** 分析完成 → 创建事件（进入预警系统） */
  createEventFromAnalysis(result, videoName) {
    if (result.isViolent !== true) return
    if (!app.globalData.events) app.globalData.events = []
    app.globalData.events.unshift({
      id: Date.now(),
      title: `行为分析结果（${videoName}）`,
      time: new Date().toLocaleString('zh-CN', { hour12: false }).replace(/\//g, '-'),
      location: '监控区域',
      source: '行为分析',
      riskLevel: result.riskLevel || '低',
      status: '待判断',
      videoFile: result.fileName || '',
      description: result.description || '',
    })
  },

  /** 批量分析全部视频 */
  async batchAnalyze() {
    if (this.data.uploading) return
    const videos = this.data.videos
    if (videos.length === 0) {
      wx.showToast({ title: '请先添加视频', icon: 'none' })
      return
    }
    this.setData({ uploading: true })
    let failed = 0
    for (const video of videos) {
      if (this.data.analysisResults.some(r => r.videoId === video.id)) continue
      this.setData({ analyzingId: video.id, showProgress: true, progress: 0, progressMsg: `正在分析: ${video.name}` })
      try {
        const uploadRes = await upload('/upload', video.path, 'file')
        const videos2 = this.data.videos.map(v => v.id === video.id ? { ...v, serverFile: uploadRes.fileName } : v)
        this.setData({ videos: videos2 })
        wx.setStorageSync('behavior_videos', videos2)
        const { taskId } = await request('/analyze/behavior', 'POST', { fileName: uploadRes.fileName })
        await this._pollTask(video.id, video.name, taskId)
      } catch (error) {
        failed += 1
        console.error('批量分析失败:', video.name, error)
      }
    }
    this.setData({ showProgress: false, analyzingId: null, uploading: false })
    wx.showToast({ title: failed ? `${failed}个视频分析失败，请重试` : '批量分析完成', icon: failed ? 'none' : 'success' })
  }
})
