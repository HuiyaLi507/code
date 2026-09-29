Page({
  data: {
    studentNames: ['李明', '王芳', '张强', '陈静', '刘洋'],
    selectedStudentIndex: 0,
    timeDimension: '周',
    chartWidth: 690,
    chartHeight: 350,
    // 每日数据（近7天）
    dailyRecords: [
      { time: '07/14', level: '正常', levelClass: 'normal', emotion: '愉悦', score: 82,
        desc: '课堂互动积极，情绪稳定', suggestion: '' },
      { time: '07/15', level: '正常', levelClass: 'normal', emotion: '平静', score: 78,
        desc: '认真完成作业，与同学关系融洽', suggestion: '' },
      { time: '07/16', level: '需关注', levelClass: 'attention', emotion: '焦虑', score: 55,
        desc: '课间独自坐在角落，回避交流',
        suggestion: '建议进行一对一谈话，了解近期压力来源' },
      { time: '07/17', level: '预警', levelClass: 'warning', emotion: '低落', score: 35,
        desc: '上课注意力不集中，多次发呆，眼眶泛红',
        suggestion: '立即联系家长沟通，安排心理辅导老师介入' },
      { time: '07/18', level: '需关注', levelClass: 'attention', emotion: '烦躁', score: 52,
        desc: '与同学发生口角，情绪波动较大',
        suggestion: '建议情绪疏导，了解冲突原因' },
      { time: '07/19', level: '正常', levelClass: 'normal', emotion: '平稳', score: 72,
        desc: '情绪有所缓和，参与小组活动', suggestion: '' },
      { time: '07/20', level: '正常', levelClass: 'normal', emotion: '愉悦', score: 85,
        desc: '主动发言，面带笑容', suggestion: '' },
    ],
    // 每周数据（近5周）
    weeklyRecords: [
      { time: '第27周', level: '正常', levelClass: 'normal', emotion: '平稳', score: 76,
        desc: '本周整体情绪稳定，学习状态良好', suggestion: '' },
      { time: '第28周', level: '需关注', levelClass: 'attention', emotion: '焦虑', score: 58,
        desc: '期中考试压力较大，出现紧张情绪',
        suggestion: '建议进行考前心理疏导，缓解焦虑' },
      { time: '第29周', level: '预警', levelClass: 'warning', emotion: '低落', score: 38,
        desc: '考试后情绪明显低落，自我评价偏低',
        suggestion: '建议进行心理评估，关注是否存在抑郁倾向' },
      { time: '第30周', level: '需关注', levelClass: 'attention', emotion: '波动', score: 60,
        desc: '情绪逐步恢复，但偶有低落', suggestion: '持续关注，保持沟通' },
      { time: '第31周', level: '正常', levelClass: 'normal', emotion: '愉悦', score: 80,
        desc: '本周表现良好，参加班级活动积极', suggestion: '' },
    ],
    // 每月数据（近6个月）
    monthlyRecords: [
      { time: '2月', level: '正常', levelClass: 'normal', emotion: '平稳', score: 78,
        desc: '开学适应良好，无异常表现', suggestion: '' },
      { time: '3月', level: '正常', levelClass: 'normal', emotion: '愉悦', score: 82,
        desc: '学习状态稳步提升', suggestion: '' },
      { time: '4月', level: '需关注', levelClass: 'attention', emotion: '焦虑', score: 60,
        desc: '期中考试前后出现焦虑情绪',
        suggestion: '安排定期心理谈话' },
      { time: '5月', level: '预警', levelClass: 'warning', emotion: '低落', score: 40,
        desc: '持续情绪低落，社交活动减少',
        suggestion: '建议专业心理咨询介入' },
      { time: '6月', level: '需关注', levelClass: 'attention', emotion: '波动', score: 55,
        desc: '经干预后有所好转，仍需关注', suggestion: '持续跟踪，巩固干预效果' },
      { time: '7月', level: '正常', levelClass: 'normal', emotion: '愉悦', score: 80,
        desc: '状态明显好转，积极参与班级活动', suggestion: '' },
    ],
  },

  onLoad() {
    this.setDisplayRecords()
    this.drawChart()
  },

  /** 当前维度对应的记录 */
  setDisplayRecords() {
    const dim = this.data.timeDimension
    const records = dim === '日' ? this.data.dailyRecords
      : dim === '月' ? this.data.monthlyRecords
      : this.data.weeklyRecords
    this.setData({ displayRecords: records })
  },

  onStudentChange(e) {
    this.setData({ selectedStudentIndex: parseInt(e.detail.value) })
    this.loadMentalData()
  },

  changeTimeDimension(e) {
    const value = e.currentTarget.dataset.value
    this.setData({ timeDimension: value })
    this.loadMentalData()
  },

  loadMentalData() {
    wx.showLoading({ title: '加载中...' })
    setTimeout(() => {
      this.setDisplayRecords()
      wx.hideLoading()
      this.drawChart()
      wx.showToast({ title: '数据已更新', icon: 'success' })
    }, 300)
  },

  drawChart() {
    const sys = wx.getSystemInfoSync()
    const dpr = sys.pixelRatio
    const scale = sys.windowWidth / 750
    const W = 690 * scale
    const H = 350 * scale

    this.setData({ chartWidth: 690, chartHeight: 350 })

    const query = wx.createSelectorQuery()
    query.select('#mentalChart')
      .fields({ node: true, size: true })
      .exec((res) => {
        if (!res || !res[0]) return
        const canvas = res[0].node
        const ctx = canvas.getContext('2d')
        canvas.width = W * dpr
        canvas.height = H * dpr
        ctx.scale(dpr, dpr)
        this._renderChart(ctx, W, H, this.data.displayRecords)
      })
  },

  _renderChart(ctx, W, H, records) {
    const pad = { top: 30, right: 30, bottom: 50, left: 60 }
    const chartW = W - pad.left - pad.right
    const chartH = H - pad.top - pad.bottom

    ctx.clearRect(0, 0, W, H)

    ctx.fillStyle = 'rgba(6,15,32,0.5)'
    ctx.beginPath()
    try { ctx.roundRect(0, 0, W, H, 16) } catch (e) { ctx.rect(0, 0, W, H) }
    ctx.fill()

    const ySteps = [100, 75, 50, 25, 0]
    const zoneColors = ['rgba(255,87,87,0.06)', 'rgba(255,193,7,0.06)', 'rgba(64,224,208,0.06)']
    const zoneLabels = [' 预警 ', ' 需关注 ', ' 正常 ']

    ctx.font = '20rpx sans-serif'
    ctx.textAlign = 'right'

    ySteps.forEach((v, i) => {
      const y = pad.top + (chartH * (100 - v)) / 100
      if (i < 3) {
        const nextY = pad.top + (chartH * (100 - ySteps[i + 1])) / 100
        ctx.fillStyle = zoneColors[i]
        ctx.fillRect(pad.left, y, chartW, nextY - y)
        ctx.fillStyle = 'rgba(255,255,255,0.15)'
        ctx.font = '18rpx sans-serif'
        ctx.textAlign = 'left'
        ctx.fillText(zoneLabels[i], pad.left + 8, y + 28)
        ctx.textAlign = 'right'
      }
      ctx.strokeStyle = 'rgba(151,188,255,0.1)'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(pad.left, y)
      ctx.lineTo(pad.left + chartW, y)
      ctx.stroke()
      ctx.fillStyle = '#9db6d8'
      ctx.font = '20rpx sans-serif'
      ctx.textAlign = 'right'
      ctx.fillText(v, pad.left - 12, y + 6)
    })

    const n = records.length
    ctx.textAlign = 'center'
    ctx.fillStyle = '#9db6d8'
    ctx.font = '20rpx sans-serif'
    records.forEach((r, i) => {
      const x = pad.left + (chartW * (i + 0.5)) / n
      ctx.fillText(r.time, x, H - pad.bottom + 32)
    })

    const points = records.map((r, i) => ({
      x: pad.left + (chartW * (i + 0.5)) / n,
      y: pad.top + (chartH * (100 - Math.min(100, Math.max(0, r.score || 50)))) / 100,
      score: r.score || 50,
      level: r.level
    }))

    ctx.beginPath()
    ctx.moveTo(points[0].x, pad.top + chartH)
    points.forEach((p) => ctx.lineTo(p.x, p.y))
    ctx.lineTo(points[points.length - 1].x, pad.top + chartH)
    ctx.closePath()
    const grad = ctx.createLinearGradient(0, pad.top, 0, pad.top + chartH)
    grad.addColorStop(0, 'rgba(78, 207, 255, 0.25)')
    grad.addColorStop(1, 'rgba(78, 207, 255, 0.02)')
    ctx.fillStyle = grad
    ctx.fill()

    ctx.beginPath()
    ctx.strokeStyle = '#4ecfff'
    ctx.lineWidth = 4
    ctx.lineJoin = 'round'
    points.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y))
    ctx.stroke()

    points.forEach((p) => {
      ctx.beginPath()
      ctx.arc(p.x, p.y, 12, 0, Math.PI * 2)
      ctx.fillStyle = 'rgba(78, 207, 255, 0.2)'
      ctx.fill()
      ctx.beginPath()
      ctx.arc(p.x, p.y, 7, 0, Math.PI * 2)
      const pointColor = p.level === '预警' ? '#ff4d4f'
        : p.level === '需关注' ? '#ffa940'
        : '#00d95a'
      ctx.fillStyle = pointColor
      ctx.fill()
      ctx.beginPath()
      ctx.arc(p.x, p.y, 3, 0, Math.PI * 2)
      ctx.fillStyle = '#fff'
      ctx.fill()
      ctx.fillStyle = '#fff'
      ctx.font = 'bold 22rpx sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText(p.score, p.x, p.y - 18)
    })
  },

  exportReport() {
    wx.showToast({ title: '报告生成中', icon: 'loading' })
  },

  addIntervention() {
    wx.showModal({
      title: '添加干预记录',
      content: '请记录本次干预的时间、方式和效果',
      editable: true,
      placeholderText: '输入干预内容...',
      success: (res) => {
        if (res.confirm) {
          wx.showToast({ title: '记录已保存', icon: 'success' })
        }
      }
    })
  }
})
