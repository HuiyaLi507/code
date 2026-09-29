const { request } = require('../../utils/request')

Page({
  data: {
    cameras: [],
    stats: { online: 0, offline: 0, total: 0, alerts: 0 },
    previewCamera: null,
    liveTime: '',
    gateway: null,       // 边缘网关状态
  },

  onLoad() {
    this.loadCameras()
    this.loadGateway()
    this._timer = setInterval(() => {
      if (this.data.previewCamera) {
        this.setData({
          liveTime: new Date().toLocaleTimeString('zh-CN', { hour12: false })
        })
      }
    }, 1000)
  },

  onUnload() {
    if (this._timer) clearInterval(this._timer)
  },

  /** 加载边缘网关状态 */
  async loadGateway() {
    try {
      const g = await request('/gateway/status')
      this.setData({ gateway: g })
    } catch (e) {
      // 网关未连接
    }
  },

  /** 加载摄像头列表（优先请求后端，失败用模拟数据） */
  async loadCameras() {
    try {
      const data = await request('/monitor/cameras')
      if (data && data.cameras) {
        this.setCameras(data.cameras, data.stats)
        return
      }
    } catch (e) {
      // 后端无接口，使用模拟数据
    }
    this.useMockData()
  },

  useMockData() {
    const mockCameras = [
      { id: 1, name: '校门主入口', location: '南门', icon: '🏛️', online: true },
      { id: 2, name: '教学楼大厅', location: 'A栋1层', icon: '📚', online: true },
      { id: 3, name: '操场全景', location: '田径场', icon: '🏟️', online: true },
      { id: 4, name: '食堂入口', location: '食堂南门', icon: '🍱', online: false },
      { id: 5, name: '图书馆', location: '图书馆大厅', icon: '📖', online: true },
      { id: 6, name: '宿舍区通道', location: '3号宿舍楼', icon: '🏠', online: true },
      { id: 7, name: '停车场', location: '地下车库', icon: '🚗', online: false },
      { id: 8, name: '实验室走廊', location: 'B栋3层', icon: '🔬', online: true },
    ]
    const online = mockCameras.filter(c => c.online).length
    this.setCameras(mockCameras, {
      online,
      offline: mockCameras.length - online,
      total: mockCameras.length,
      alerts: 2
    })
  },

  setCameras(cameras, stats) {
    this.setData({ cameras, stats })
  },

  /** 打开摄像头全屏预览 */
  openPreview(e) {
    const id = e.currentTarget.dataset.id
    const camera = this.data.cameras.find(c => c.id === id)
    if (!camera) return
    if (!camera.online) {
      wx.showToast({ title: '该摄像头离线', icon: 'none' })
      return
    }
    this.setData({
      previewCamera: camera,
      liveTime: new Date().toLocaleTimeString('zh-CN', { hour12: false })
    })
  },

  closePreview() {
    this.setData({ previewCamera: null })
  }
})
