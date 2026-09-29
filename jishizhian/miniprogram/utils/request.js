const { apiBase } = getApp().globalData

/**
 * JSON 请求（wx.request 封装）
 * @param {string} url       API 路径
 * @param {string} method    请求方法
 * @param {Object} data      请求数据
 * @param {number} timeout   超时时间(ms)，默认 120s
 */
function request(url, method = 'GET', data = {}, timeout = 120000) {
  return new Promise((resolve, reject) => {
    wx.request({
      url: `${apiBase}${url}`,
      method,
      data: method === 'GET' ? data : JSON.stringify(data),
      header: { 'Content-Type': 'application/json', Authorization: wx.getStorageSync('cloudAuthorization') || '' },
      timeout,
      success: (res) => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(res.data)
          return
        }
        reject(res.data || res)
      },
      fail: reject
    })
  })
}

/**
 * 文件上传（wx.uploadFile 封装）
 * @param {string} url       API 路径（如 /api/upload）
 * @param {string} filePath  临时文件路径（从 chooseMedia 等获得）
 * @param {string} name      表单字段名（默认 file）
 * @param {Object} formData  额外表单字段
 * @returns {Promise}
 */
function upload(url, filePath, name = 'file', formData = {}) {
  return new Promise((resolve, reject) => {
    wx.uploadFile({
      url: `${apiBase}${url}`,
      filePath,
      name,
      formData,
      header: { Authorization: wx.getStorageSync('cloudAuthorization') || '' },
      success: (res) => {
        try {
          // uploadFile 的返回数据是字符串，需自行 parse
          const data = JSON.parse(res.data)
          if (res.statusCode >= 200 && res.statusCode < 300) {
            resolve(data)
          } else {
            reject(data || res)
          }
        } catch (e) {
          reject(res)
        }
      },
      fail: reject
    })
  })
}

module.exports = {
  request,
  upload
}
