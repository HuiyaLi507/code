const app = getApp()
const { request, upload } = require('../../utils/request')

Page({
  data: {
    mode: 'upload',
    audioFile: null,
    loading: false,
    uploading: false,
    result: null,
    gateway: { online: false },
    realtimeLogs: [],
    // 播放器
    playing: false,
    playPct: 0,
    playTime: '00:00',
  },

  onUnload() {
    this.destroyPlayer()
    if (this._gatewayTimer) clearInterval(this._gatewayTimer)
  },

  /** 切换模式 */
  switchMode(e) {
    const mode = e.currentTarget.dataset.mode
    this.destroyPlayer()
    this.setData({ mode, audioFile: null, result: null })
    if (mode === 'realtime') {
      this.pollGateway()
      this._gatewayTimer = setInterval(() => this.pollGateway(), 10000)
    } else {
      if (this._gatewayTimer) clearInterval(this._gatewayTimer)
    }
  },

  pollGateway() {
    try { request('/gateway/status', 'GET').then(g => this.setData({ gateway: g })) } catch (e) {}
  },

  /** 选择音频 */
  chooseAudio() {
    wx.chooseMedia({
      count: 1,
      mediaType: ['audio'],
      sourceType: ['album', 'microphone'],
      success: (res) => {
        this.destroyPlayer()
        const temp = res.tempFiles[0]
        this.setData({
          audioFile: {
            path: temp.tempFilePath,
            name: temp.name || `音频_${Date.now()}.wav`,
            duration: Math.floor(temp.duration) + 's',
            size: (temp.size / 1024).toFixed(1) + 'KB'
          },
          result: null,
          playing: false, playPct: 0, playTime: '00:00',
        })
      }
    })
  },

  // ── 音频播放 ──────────────────────────────────────────────────

  togglePlay() {
    const file = this.data.audioFile
    if (!file) return

    if (this._innerAudio && this.data.playing) {
      this._innerAudio.pause()
      this.setData({ playing: false })
      return
    }

    if (!this._innerAudio) {
      this._innerAudio = wx.createInnerAudioContext()
      this._innerAudio.src = file.path
      this._innerAudio.onPlay(() => this.setData({ playing: true }))
      this._innerAudio.onPause(() => this.setData({ playing: false }))
      this._innerAudio.onStop(() => this.setData({ playing: false, playPct: 0, playTime: '00:00' }))
      this._innerAudio.onError(() => {
        wx.showToast({ title: '播放失败', icon: 'none' })
        this.setData({ playing: false })
      })
      this._innerAudio.onTimeUpdate(() => {
        const pct = this._innerAudio.duration ? Math.round(this._innerAudio.currentTime / this._innerAudio.duration * 100) : 0
        const cur = this._innerAudio.currentTime || 0
        const m = Math.floor(cur / 60), s = Math.floor(cur % 60)
        this.setData({ playPct: pct, playTime: `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}` })
      })
      this._innerAudio.onEnded(() => this.setData({ playing: false, playPct: 100 }))
    }
    this._innerAudio.play()
  },

  destroyPlayer() {
    if (this._innerAudio) { this._innerAudio.destroy(); this._innerAudio = null }
  },

  // ── 上传分析 ──────────────────────────────────────────────────

  async submit() {
    const file = this.data.audioFile
    if (!file) { wx.showToast({ title: '请先选择音频', icon: 'none' }); return }
    this.setData({ uploading: true, loading: true })
    try {
      const uploadRes = await upload('/upload', file.path, 'file')
      const fileName = uploadRes.fileName
      const result = await request('/analyze/audio', 'POST', { fileName })
      this.setData({ result })
    } catch (error) {
      console.error('语音分析失败:', error)
      wx.showToast({ title: (error && error.errMsg) || '请检查后端是否启动', icon: 'none', duration: 3000 })
    } finally {
      this.setData({ uploading: false, loading: false })
    }
  }
})
