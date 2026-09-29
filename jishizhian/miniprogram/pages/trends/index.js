Page({
  data: {
    months: ['3月', '4月', '5月', '6月'],
    weekly: [
      { week: '第1周', events: 2 },
      { week: '第2周', events: 4 },
      { week: '第3周', events: 1 },
      { week: '第4周', events: 3 },
    ],
    categories: [
      { name: '语言冲突', count: 6, color: '#4ecfff' },
      { name: '肢体冲突', count: 3, color: '#ff4d4f' },
      { name: '心理异常', count: 2, color: '#ffa940' },
      { name: '其他事件', count: 1, color: '#9db6d8' },
    ]
  }
})
