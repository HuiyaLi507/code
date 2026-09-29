const { request, upload } = require('../../utils/request')

// ── 问卷题库 ──────────────────────────────────────────────────────

const QUESTIONNAIRES = {
  phq9: {
    name: 'PHQ-9 抑郁症筛查量表',
    desc: '近两周内，以下情况多久困扰您？',
    options: ['完全没有', '有几天', '一半以上天数', '几乎每天'],
    scores: [0, 1, 2, 3],
    questions: [
      '做事提不起劲或没有兴趣',
      '心情低落、沮丧或绝望',
      '入睡困难、易醒或嗜睡',
      '感觉疲倦或没有活力',
      '食欲不振或吃太多',
      '觉得自己很糟或让家人失望',
      '注意力不集中（阅读、看视频时）',
      '动作或说话速度慢到别人能察觉',
      '有不如死掉或用某种方式伤害自己的念头',
    ],
    interpret(total) {
      if (total <= 4) return { level: '正常', levelClass: 'normal', desc: '无明显抑郁症状，建议保持良好生活习惯。' }
      if (total <= 9) return { level: '轻度', levelClass: 'attention', desc: '有轻度抑郁情绪，建议关注情绪变化，适当运动放松。' }
      if (total <= 14) return { level: '中度', levelClass: 'attention', desc: '中度抑郁倾向，建议预约心理咨询进行评估。' }
      if (total <= 19) return { level: '中重度', levelClass: 'warning', desc: '中重度抑郁倾向，强烈建议专业心理干预。' }
      return { level: '重度', levelClass: 'warning', desc: '重度抑郁倾向，请立即联系心理医生或精神科就诊。' }
    },
    suggestion: 'PHQ-9 并非临床诊断工具，仅作为初步筛查参考。如总分≥10 或第9题>0，建议转介专业心理机构。'
  },
  gad7: {
    name: 'GAD-7 广泛性焦虑障碍量表',
    desc: '近两周内，以下情况多久困扰您？',
    options: ['完全没有', '有几天', '一半以上天数', '几乎每天'],
    scores: [0, 1, 2, 3],
    questions: [
      '感觉紧张、焦虑或急躁',
      '无法停止或控制担忧',
      '过度担忧各种事情',
      '难以放松',
      '坐立不安，静不下来',
      '容易生气或烦躁',
      '害怕可能发生不好的事情',
    ],
    interpret(total) {
      if (total <= 4) return { level: '正常', levelClass: 'normal', desc: '无明显焦虑症状。' }
      if (total <= 9) return { level: '轻度', levelClass: 'attention', desc: '轻度焦虑，建议学习放松技巧，如深呼吸、正念冥想。' }
      if (total <= 14) return { level: '中度', levelClass: 'warning', desc: '中度焦虑，建议心理咨询介入，学习压力管理。' }
      return { level: '重度', levelClass: 'warning', desc: '重度焦虑，建议精神科评估，可能需要药物辅助治疗。' }
    },
    suggestion: 'GAD-7 为筛查工具，总分≥10 建议进一步临床评估。焦虑和抑郁常同时出现，可结合 PHQ-9 综合判断。'
  },
  adapt: {
    name: '中学生校园适应量表',
    desc: '请根据本学期实际情况，选择最符合的选项',
    options: ['完全不符', '不太符合', '一般符合', '比较符合', '完全符合'],
    scores: [0, 1, 2, 3, 4],
    questions: [
      '我能适应现在的学习节奏和课程安排',
      '我和班上同学关系融洽',
      '我能主动向老师请教问题',
      '我觉得学校环境让我感到安全',
      '我能在课堂上集中注意力',
      '我参与班级活动时感到自在',
      '遇到困难时我能找到人帮助',
      '我对自己的学习成绩感到满意',
      '我每天愿意来上学',
      '我觉得自己是班级的一员',
    ],
    interpret(total) {
      const avg = total / this.questions.length
      if (avg >= 3.5) return { level: '良好', levelClass: 'normal', desc: '校园适应状况良好，能较好地融入学习和社交环境。' }
      if (avg >= 2.5) return { level: '一般', levelClass: 'attention', desc: '校园适应处于中等水平，某些方面可能需要关注。' }
      if (avg >= 1.5) return { level: '需关注', levelClass: 'warning', desc: '校园适应存在一定困难，建议进行针对性辅导。' }
      return { level: '预警', levelClass: 'warning', desc: '校园适应存在明显困难，建议尽快安排心理评估和干预。' }
    },
    suggestion: '校园适应问题可能涉及学习压力、人际关系、自我认知等多方面。建议结合具体情况制定个性化支持方案。'
  }
}

const QUESTIONNAIRE_KEYS = Object.keys(QUESTIONNAIRES)

// ── 页面 ──────────────────────────────────────────────────────────

Page({
  data: {
    selectedMethod: 'htp',
    // HTP
    htpImage: '',
    htpPreview: null,
    // 问卷
    QS: QUESTIONNAIRES,  // 供 WXML 访问
    qKeys: QUESTIONNAIRE_KEYS,
    qKey: 'phq9',
    qAnswers: [],
    qFinished: false,
    qResult: null,
    // 评估记录
    assessmentResults: [
      { id: 1, studentName: '李明', time: '2026-07-01 15:30', method: 'HTP 绘画测试', score: 78, scoreClass: 'good', result: '整体心理状态良好', suggestion: '继续保持' },
    ],
  },

  // ── 切换评估方式 ────────────────────────────────────────────────

  selectMethod(e) {
    this.setData({ selectedMethod: e.currentTarget.dataset.method })
  },

  // ── HTP ─────────────────────────────────────────────────────────

  chooseImage() {
    wx.chooseMedia({
      count: 1, mediaType: ['image'], sourceType: ['album', 'camera'],
      success: (res) => { this.setData({ htpImage: res.tempFiles[0].tempFilePath, htpPreview: null }) }
    })
  },

  async analyzeDrawing() {
    if (!this.data.htpImage) { wx.showToast({ title: '请先上传绘画图片', icon: 'none' }); return }
    this.setData({ loading: true })
    wx.showLoading({ title: '深度推理分析中...' })
    try {
      const uploadRes = await upload('/upload', this.data.htpImage, 'file')
      const analysis = await request('/analyze/htp', 'POST', { fileName: uploadRes.fileName })
      const dims = analysis.dimensions || []
      const newResult = {
        id: Date.now(), studentName: '新学生',
        time: new Date().toLocaleString('zh-CN', { hour12: false }).replace(/\//g, '-'),
        method: 'HTP 绘画测试（深度视觉推理）', score: analysis.score || 50,
        scoreClass: (analysis.score || 50) < 60 ? 'attention' : 'good',
        result: analysis.summary || '',
        suggestion: dims.map(d => `${d.name}:${d.score}分 ${d.suggestion || ''}`).join('；'),
        details: analysis.details || {},
        _dims: dims,
      }
      this.setData({ assessmentResults: [newResult, ...this.data.assessmentResults], htpImage: '', htpPreview: analysis, loading: false })
      wx.hideLoading()
      wx.showToast({ title: '分析完成', icon: 'success' })
    } catch (e) {
      wx.hideLoading(); this.setData({ loading: false })
      console.error('HTP分析失败:', e)
      let msg = typeof e === 'string' ? e : ''
      if (e && e.error) msg = e.error
      else if (e && e.errMsg) msg = e.errMsg
      else if (!msg) msg = '未知错误，查看控制台'
      wx.showModal({ title: '分析失败', content: msg, showCancel: false })
    }
  },

  viewDetail(e) {
    const idx = e.currentTarget.dataset.idx
    const record = this.data.assessmentResults[idx]
    const details = record.details && Object.keys(record.details).length > 0
      ? record.details
      : { overview: { title: '分析结果', items: [record.result || ''] } }
    this.setData({ htpPreview: { details, score: record.score, dimensions: record._dims || [] } })
  },

  closeDetail() { this.setData({ htpPreview: null }) },

  // ── 问卷 ─────────────────────────────────────────────────────────

  /** 选择问卷 */
  selectQuestionnaire(e) {
    const key = e.currentTarget.dataset.key
    this.setData({
      qKey: key,
      qAnswers: new Array(QUESTIONNAIRES[key].questions.length).fill(-1),
      qFinished: false,
      qResult: null,
    })
  },

  /** 选择答案 */
  selectAnswer(e) {
    const idx = e.currentTarget.dataset.idx
    const val = parseInt(e.currentTarget.dataset.val)
    const answers = [...this.data.qAnswers]
    answers[idx] = val
    this.setData({ qAnswers: answers })
  },

  /** 提交问卷 */
  submitQuestionnaire() {
    const { qKey, qAnswers } = this.data
    const q = QUESTIONNAIRES[qKey]
    // 检查是否全部作答
    if (qAnswers.some(a => a < 0)) {
      wx.showToast({ title: '请完成所有题目', icon: 'none' })
      return
    }
    // 计分
    const total = qAnswers.reduce((sum, idx) => sum + q.scores[idx], 0)
    const maxScore = q.scores[q.scores.length - 1] * q.questions.length
    const pct = Math.round(total / maxScore * 100)
    const result = q.interpret(total)

    const record = {
      id: Date.now(),
      studentName: '新学生',
      time: new Date().toLocaleString('zh-CN', { hour12: false }).replace(/\//g, '-'),
      method: q.name,
      score: pct,
      scoreClass: result.levelClass === 'normal' ? 'good' : 'attention',
      result: `${q.name}：总分${total}分，${result.level} - ${result.desc}`,
      suggestion: q.suggestion,
    }

    this.setData({
      qFinished: true,
      qResult: { total, pct, level: result.level, levelClass: result.levelClass, desc: result.desc, suggestion: q.suggestion },
      assessmentResults: [record, ...this.data.assessmentResults],
    })
  },

  /** 重新作答 */
  resetQuestionnaire() {
    const q = QUESTIONNAIRES[this.data.qKey]
    this.setData({
      qAnswers: new Array(q.questions.length).fill(-1),
      qFinished: false,
      qResult: null,
    })
  },
})

// ── HTP 分析模拟 ──────────────────────────────────────────────────

function analyzeHTP() {
  return {
    score: 45, level: '需关注',
    dimensions: [
      { name: '安全感', score: 35, suggestion: '安全感不足，内心孤独，建议创造稳定支持环境' },
      { name: '家庭关系', score: 30, suggestion: '与家庭情感疏离，建议尝试温和沟通建立边界' },
      { name: '社交状态', score: 40, suggestion: '社交联结偏弱，可从浅度兴趣社交开始尝试' },
      { name: '情绪状态', score: 38, suggestion: '情绪偏低落，建议建立规律的放松习惯' },
      { name: '自我认知', score: 42, suggestion: '自我价值感偏低，鼓励记录每日小成就' },
    ],
    summary: '来访者当下安全感不足、孤独感强烈，和原生家庭情感疏离，对外界社交抱有防备，习惯封闭自我、独自消化负面情绪；近期情绪偏低落、内心渴望安稳，却很难从家庭、亲友处获取情感支撑。',
    details: {
      overall: {
        title: '一、整体画面特征',
        items: ['留白极大、画面空旷，说明内心孤独，内在情绪空虚', '线条松散轻淡，代表情绪内敛，习惯压抑内心感受', '厚重涂黑的地平线，是安全感匮乏的典型信号', '左上角弯月（夜晚场景），代表情绪低落、有失落感']
      },
      house: {
        title: '二、房屋部分（代表家庭、归属感、人际接纳）',
        items: ['房屋数量多、形态扁平、距人物遥远，心理距离很远', '房屋绘制简略、缺少门窗，封闭内心，家庭沟通受阻']
      },
      tree: {
        title: '三、树木部分（代表成长经历、社会支持、生命力）',
        items: ['左右两侧各有树木，枝干纤细，社会关系无法给予实质情感支撑', '枝干瘦弱稀疏，心理抗压能力有限']
      },
      figure: {
        title: '四、人物部分（自我认知、自我状态）',
        items: ['人物背对观察者、无面部，极强自我回避', '短发、穿带兜帽上衣，习惯自我包裹', '身形单薄、独立站在角落，遇事习惯独自承受']
      },
      suggestion: {
        title: '五、综合参考建议',
        items: ['家庭层面：降低对家庭情感供给的期待，从小规模温和沟通入手', '社交层面：先发展少量浅度兴趣社交', '情绪层面：固定睡前放松流程，减少独处空想']
      }
    }
  }
}
