/**
 * ThemeContext — manages light/dark theme preference.
 * Persists to localStorage. Applies data-theme attribute to <html>.
 */
import { createContext, useContext, useEffect, useState } from 'react'

const ThemeContext = createContext(null)

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(() => {
    try { return localStorage.getItem('fp-theme') || 'system' } catch { return 'system' }
  })

  useEffect(() => {
    const root = document.documentElement
    if (theme === 'dark') {
      root.setAttribute('data-theme', 'dark')
    } else if (theme === 'light') {
      root.setAttribute('data-theme', 'light')
    } else {
      root.removeAttribute('data-theme')
    }
    try { localStorage.setItem('fp-theme', theme) } catch {}
  }, [theme])

  const toggle = () => setTheme(t => {
    if (t === 'system') return 'light'
    if (t === 'light') return 'dark'
    return 'system'
  })

  return (
    <ThemeContext.Provider value={{ theme, setTheme, toggle }}>
      {children}
    </ThemeContext.Provider>
  )
}

export function useTheme() {
  return useContext(ThemeContext)
}
