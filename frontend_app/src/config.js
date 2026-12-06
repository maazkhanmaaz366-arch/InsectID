import axios from 'axios'

// Centralized environment-aware API configuration
export const API_BASE = import.meta.env.VITE_API_URL 
  ? import.meta.env.VITE_API_URL.replace(/\/+$/, '') 
  : ''

// Automatically bypass localtunnel/ngrok reminder interstitials
axios.defaults.headers.common['Bypass-Tunnel-Reminder'] = 'true'

// Public tunnels can briefly drop a request even while the API is healthy.
// Retry only safe reads; never replay writes that could create duplicate data.
const MAX_READ_RETRIES = 3
const RETRYABLE_STATUSES = new Set([408, 425, 429, 500, 502, 503, 504])

axios.interceptors.request.use(config => {
  const method = (config.method || 'get').toLowerCase()
  // A stalled tunnel request should time out so the retry handler can recover.
  if (['get', 'head'].includes(method) && !config.timeout) config.timeout = 20000
  return config
})

function waitForOnline(timeoutMs = 10000) {
  if (typeof navigator === 'undefined' || navigator.onLine !== false) {
    return Promise.resolve()
  }

  return new Promise(resolve => {
    let timer
    const finish = () => {
      window.removeEventListener('online', finish)
      clearTimeout(timer)
      resolve()
    }
    window.addEventListener('online', finish, { once: true })
    timer = setTimeout(finish, timeoutMs)
  })
}

axios.interceptors.response.use(undefined, async error => {
  const config = error.config
  if (!config || !['get', 'head'].includes((config.method || 'get').toLowerCase())) {
    return Promise.reject(error)
  }
  if (axios.isCancel(error) || config.signal?.aborted) return Promise.reject(error)

  const status = error.response?.status
  const retryable = !error.response || RETRYABLE_STATUSES.has(status)
  const retryCount = config.__readRetryCount || 0
  if (!retryable || retryCount >= MAX_READ_RETRIES) return Promise.reject(error)

  config.__readRetryCount = retryCount + 1
  const retryAfter = Number(error.response?.headers?.['retry-after'])
  const delay = Number.isFinite(retryAfter) && retryAfter > 0
    ? Math.min(retryAfter * 1000, 5000)
    : Math.min(600 * (2 ** retryCount) + Math.random() * 300, 5000)

  await waitForOnline()
  await new Promise(resolve => setTimeout(resolve, delay))
  return axios(config)
})
