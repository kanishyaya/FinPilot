/**
 * Central Axios instance used by all API modules.
 *
 * - Automatically sets the base URL to /api (proxied to FastAPI by Vite)
 * - Attaches the JWT token from localStorage to every request
 * - On 401 responses, clears the stored token so the UI can redirect to login
 */
import axios from 'axios'

const axiosClient = axios.create({
  baseURL: '/api',
  headers: { 'Content-Type': 'application/json' },
})

// ── Request interceptor: add Authorization header ────────────────────────────
axiosClient.interceptors.request.use((config) => {
  const token = localStorage.getItem('fp_token')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

// ── Response interceptor: clear token on 401 ────────────────────────────────
axiosClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('fp_token')
      localStorage.removeItem('fp_user')
      window.location.href = '/login'
    }
    return Promise.reject(error)
  }
)

export default axiosClient
