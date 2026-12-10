/**
 * AuthContext — global authentication state.
 *
 * Provides:
 *  - user:    { id, name, email } or null when logged out
 *  - token:   JWT string or null
 *  - login()  — store token + user after a successful API call
 *  - logout() — clear everything
 *
 * Token and user info are persisted in localStorage so the session
 * survives a page refresh.
 */
import { createContext, useContext, useState } from 'react'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  // Restore session from localStorage on initial load
  const [token, setToken] = useState(() => localStorage.getItem('fp_token'))
  const [user, setUser] = useState(() => {
    try {
      const raw = localStorage.getItem('fp_user')
      return raw ? JSON.parse(raw) : null
    } catch {
      return null
    }
  })

  /**
   * Call this after a successful register or login API response.
   * @param {object} data  — { access_token, user_id, name, email }
   */
  function login(data) {
    const userInfo = { id: data.user_id, name: data.name, email: data.email }
    localStorage.setItem('fp_token', data.access_token)
    localStorage.setItem('fp_user', JSON.stringify(userInfo))
    setToken(data.access_token)
    setUser(userInfo)
  }

  function logout() {
    localStorage.removeItem('fp_token')
    localStorage.removeItem('fp_user')
    setToken(null)
    setUser(null)
  }

  return (
    <AuthContext.Provider value={{ user, token, login, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

/** Hook — use inside any component to access auth state. */
export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}
