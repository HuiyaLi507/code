Page({
  data: {
    stats: [
      { label: '本月事件', value: 12, color: '#ff4d4f' },
      { label: '高风险', value: 3, color: '#ff4d4f' },
      { label: '中风险', value: 5, color: '#ffa940' },
      { label: '已处置', value: 8, color: '#00d95a' },
    ],
    events: [
      { type: '语言冲突', count: 6, trend: '+2' },
      { type: '肢体冲突', count: 3, trend: '-1' },
      { type: '情绪异常', count: 2, trend: '0' },
      { type: '其他', count: 1, trend: '+1' },
    ]
  }
})
