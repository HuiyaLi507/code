Page({
  data: {
    contacts: [
      { name: '小明家长', child: '小明', phone: '138****0001' },
      { name: '小红家长', child: '小红', phone: '138****0002' },
      { name: '小刚家长', child: '小刚', phone: '138****0003' },
      { name: '小丽家长', child: '小丽', phone: '138****0004' },
      { name: '小华家长', child: '小华', phone: '138****0005' },
      { name: '小强家长', child: '小强', phone: '138****0006' },
      { name: '小芳家长', child: '小芳', phone: '138****0007' },
    ],
  },

  callPhone(e) {
    const phone = e.currentTarget.dataset.phone
    if (phone) wx.makePhoneCall({ phoneNumber: phone })
  },
})
