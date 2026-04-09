// utils/request.js
/**
 * 基于 wx.request 的 Promise 化网络请求封装
 * 提供统一的错误拦截、Loading 提示和响应处理
 */

/**
 * 基础配置
 */
const CONFIG = {
  // 基础域名 - 开发环境使用本地服务，生产环境请替换为真实域名
  baseURL: 'http://localhost:8000',
  // 请求超时时间
  timeout: 30000,
  // 是否显示 Loading 提示
  showLoading: true,
  // Loading 提示文字
  loadingText: '加载中...',
  // 是否显示错误提示
  showError: true
}

/**
 * 请求拦截器 - 在发送请求前执行
 * @param {Object} config - 请求配置
 * @returns {Object} 处理后的请求配置
 */
function requestInterceptor(config) {
  // 添加 token（如果有）
  const token = wx.getStorageSync('token')
  if (token) {
    config.header = {
      ...config.header,
      'Authorization': `Bearer ${token}`
    }
  }

  // 添加通用请求头
  config.header = {
    'Content-Type': 'application/json',
    ...config.header
  }

  return config
}

/**
 * 响应拦截器 - 处理响应数据
 * @param {Object} response - 响应对象
 * @returns {Object} 处理后的数据
 */
function responseInterceptor(response) {
  const { statusCode, data } = response

  // HTTP 状态码判断
  if (statusCode >= 200 && statusCode < 300) {
    // 业务状态码判断（根据实际后端返回结构调整）
    if (data.code === 0 || data.success === true) {
      return data.data || data
    } else {
      // 业务错误
      const errorMsg = data.message || data.msg || '请求失败'
      handleError(errorMsg)
      return Promise.reject(new Error(errorMsg))
    }
  } else if (statusCode === 401) {
    // 未授权，跳转登录
    handleError('登录已过期，请重新登录')
    // 清空 token 并跳转登录页
    wx.removeStorageSync('token')
    // TODO: 跳转到登录页
    // wx.navigateTo({ url: '/pages/login/login' })
    return Promise.reject(new Error('未授权'))
  } else if (statusCode === 403) {
    handleError('无权访问')
    return Promise.reject(new Error('无权访问'))
  } else if (statusCode === 404) {
    handleError('请求的资源不存在')
    return Promise.reject(new Error('资源不存在'))
  } else if (statusCode >= 500) {
    handleError('服务器错误，请稍后重试')
    return Promise.reject(new Error('服务器错误'))
  } else {
    handleError(`请求失败 (${statusCode})`)
    return Promise.reject(new Error(`HTTP ${statusCode}`))
  }
}

/**
 * 错误处理
 * @param {string} message - 错误信息
 */
function handleError(message) {
  if (CONFIG.showError) {
    wx.showToast({
      title: message,
      icon: 'none',
      duration: 3000
    })
  }
}

/**
 * 显示 Loading
 * @param {string} title - Loading 文字
 */
function showLoading(title) {
  if (CONFIG.showLoading) {
    wx.showLoading({
      title: title || CONFIG.loadingText,
      mask: true
    })
  }
}

/**
 * 隐藏 Loading
 */
function hideLoading() {
  if (CONFIG.showLoading) {
    wx.hideLoading()
  }
}

/**
 * 核心 Promise 化请求方法
 * @param {Object} options - 请求配置
 * @returns {Promise}
 */
function request(options) {
  // 合并配置
  const config = {
    url: CONFIG.baseURL + options.url,
    method: options.method || 'GET',
    data: options.data || {},
    header: options.header || {},
    timeout: options.timeout || CONFIG.timeout
  }

  // 请求拦截
  const interceptedConfig = requestInterceptor(config)

  // 显示 Loading
  if (!options.hideLoading) {
    showLoading(options.loadingText)
  }

  return new Promise((resolve, reject) => {
    wx.request({
      ...interceptedConfig,
      success: (response) => {
        hideLoading()
        responseInterceptor(response)
          .then(resolve)
          .catch(reject)
      },
      fail: (error) => {
        hideLoading()
        let errorMsg = '网络请求失败'

        // 网络错误判断
        if (error.errMsg.includes('timeout')) {
          errorMsg = '请求超时，请检查网络'
        } else if (error.errMsg.includes('fail')) {
          errorMsg = '网络连接失败'
        }

        handleError(errorMsg)
        reject(new Error(errorMsg))
      }
    })
  })
}

/**
 * GET 请求
 * @param {string} url - 请求地址
 * @param {Object} params - 请求参数
 * @param {Object} options - 额外配置
 * @returns {Promise}
 */
function get(url, params = {}, options = {}) {
  return request({
    url,
    method: 'GET',
    data: params,
    ...options
  })
}

/**
 * POST 请求
 * @param {string} url - 请求地址
 * @param {Object} data - 请求数据
 * @param {Object} options - 额外配置
 * @returns {Promise}
 */
function post(url, data = {}, options = {}) {
  return request({
    url,
    method: 'POST',
    data,
    ...options
  })
}

/**
 * PUT 请求
 * @param {string} url - 请求地址
 * @param {Object} data - 请求数据
 * @param {Object} options - 额外配置
 * @returns {Promise}
 */
function put(url, data = {}, options = {}) {
  return request({
    url,
    method: 'PUT',
    data,
    ...options
  })
}

/**
 * DELETE 请求
 * @param {string} url - 请求地址
 * @param {Object} data - 请求数据
 * @param {Object} options - 额外配置
 * @returns {Promise}
 */
function del(url, data = {}, options = {}) {
  return request({
    url,
    method: 'DELETE',
    data,
    ...options
  })
}

/**
 * 配置请求
 * @param {Object} options - 配置选项
 */
function setConfig(options) {
  Object.assign(CONFIG, options)
}

module.exports = {
  request,
  get,
  post,
  put,
  del,
  delete: del,
  setConfig
}
