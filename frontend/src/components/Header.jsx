/**
 * Header — FinPilot Phase 19 redesign.
 * Clean top bar: page title, search, theme toggle, notifications, profile.
 */
import { useState, useRef, useEffect } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'

const PAGE_LABELS = {
  '/dashboard':     'Dashboard',
  '/analytics':     'Analytics',
  '/forecast':      'Forecast',
  '/payments':      'Payments',
  '/budget':        'Budget',
  '/debt':          'Debt Optimizer',
  '/goals':         'Goals',
  '/net-worth':     'Net Worth',
  '/health-score':  'Health Score',
  '/simulator':     'Simulator',
  '/notifications': 'Alerts',
  '/chat':          'AI Chat',
}

const QUICK_LINKS = [
  { label: 'Dashboard',    path: '/dashboard' },
  { label: 'Payments',     path: '/payments' },
  { label: 'Budget',       path: '/budget' },
  { label: 'Goals',        path: '/goals' },
  { label: 'AI Chat',      path: '/chat' },
  { label: 'Health Score', path: '/health-score' },
  { label: 'Forecast',     path: '/forecast' },
  { label: 'Net Worth',    path: '/net-worth' },
  { label: 'Analytics',    path: '/analytics' },
  { label: 'Simulator',    path: '/simulator' },
  { label: 'Debt',         path: '/debt' },
  { label: 'Alerts',       path: '/notifications' },
]

function ThemeIcon({ theme }) {
  if (theme === 'dark') return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
      <path d="M13.5 10A5.5 5.5 0 016 2.5a6 6 0 100 11 5.48 5.48 0 007.5-3.5z"/>
    </svg>
  )
  if (theme === 'light') return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
      <circle cx="8" cy="8" r="3"/><path d="M8 1v1.5M8 13.5V15M1 8h1.5M13.5 8H15M3.05 3.05l1.06 1.06M11.89 11.89l1.06 1.06M3.05 12.95l1.06-1.06M11.89 4.11l1.06-1.06"/>
    </svg>
  )
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
      <rect x="1" y="2" width="14" height="10" rx="1.5"/><path d="M5 14h6M8 12v2"/>
    </svg>
  )
}

export default function Header({ onMenuToggle }) {
  const { user, logout } = useAuth()
  const { theme, toggle } = useTheme()
  const navigate   = useNavigate()
  const { pathname } = useLocation()

  const [searchQuery, setSearchQuery] = useState('')
  const [searchOpen,  setSearchOpen]  = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [notifOpen,   setNotifOpen]   = useState(false)

  const searchRef  = useRef(null)
  const profileRef = useRef(null)
  const notifRef   = useRef(null)

  useEffect(() => {
    const handler = (e) => {
      if (!searchRef.current?.contains(e.target))  setSearchOpen(false)
      if (!profileRef.current?.contains(e.target)) setProfileOpen(false)
      if (!notifRef.current?.contains(e.target))   setNotifOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const filtered = QUICK_LINKS.filter(l =>
    l.label.toLowerCase().includes(searchQuery.toLowerCase())
  )
  const handleSearch = (path) => { navigate(path); setSearchOpen(false); setSearchQuery('') }
  const handleLogout = () => { logout(); navigate('/login') }
  const pageTitle = PAGE_LABELS[pathname] ?? 'FinPilot'

  const surface = { backgroundColor: 'var(--fp-surface)', border: '1px solid var(--fp-border)' }

  return (
    <header
      className="h-14 flex items-center gap-3 px-4 flex-shrink-0 z-20"
      style={{ backgroundColor: 'var(--fp-surface)', borderBottom: '1px solid var(--fp-border)' }}
    >
      {/* Mobile hamburger */}
      <button
        onClick={onMenuToggle}
        className="btn-icon lg:hidden"
        title="Menu"
      >
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <path d="M2 4h12M2 8h12M2 12h12"/>
        </svg>
      </button>

      {/* Page title */}
      <h1
        className="font-semibold text-sm hidden sm:block"
        style={{ color: 'var(--fp-text-primary)' }}
      >
        {pageTitle}
      </h1>

      <div className="flex-1" />

      {/* Search */}
      <div ref={searchRef} className="relative">
        <div
          className="flex items-center gap-2 rounded-lg px-3 h-8 w-44 md:w-56 cursor-text transition-colors"
          style={{ backgroundColor: 'var(--fp-surface-2)', border: '1.5px solid var(--fp-border)' }}
          onClick={() => { setSearchOpen(true); setTimeout(() => searchRef.current?.querySelector('input')?.focus(), 10) }}
        >
          <svg width="12" height="12" viewBox="0 0 13 13" fill="none" strokeWidth="1.8" strokeLinecap="round"
               style={{ stroke: 'var(--fp-text-subtle)', flexShrink: 0 }}>
            <circle cx="5.5" cy="5.5" r="4"/><path d="M9 9l2.5 2.5"/>
          </svg>
          <input
            type="text"
            placeholder="Search…"
            value={searchQuery}
            onChange={e => { setSearchQuery(e.target.value); setSearchOpen(true) }}
            onFocus={() => setSearchOpen(true)}
            className="bg-transparent text-xs outline-none flex-1 min-w-0"
            style={{ color: 'var(--fp-text-body)' }}
          />
          <kbd
            className="hidden md:inline text-[10px] rounded px-1 py-px flex-shrink-0"
            style={{ color: 'var(--fp-text-subtle)', backgroundColor: 'var(--fp-surface)', border: '1px solid var(--fp-border)' }}
          >⌘K</kbd>
        </div>

        {searchOpen && (
          <div
            className="absolute top-full right-0 mt-1.5 w-60 rounded-xl shadow-xl overflow-hidden z-50"
            style={surface}
          >
            <div className="px-3 py-2" style={{ borderBottom: '1px solid var(--fp-border)' }}>
              <p className="text-[10px] font-medium" style={{ color: 'var(--fp-text-subtle)' }}>Navigate</p>
            </div>
            <ul className="py-1 max-h-56 overflow-y-auto">
              {(searchQuery ? filtered : QUICK_LINKS).map(link => (
                <li key={link.path}>
                  <button
                    onClick={() => handleSearch(link.path)}
                    className="w-full text-left px-3 py-2 text-sm flex items-center gap-2 transition-colors"
                    style={{ color: pathname === link.path ? 'var(--fp-accent)' : 'var(--fp-text-body)' }}
                    onMouseEnter={e => { e.currentTarget.style.backgroundColor = 'var(--fp-accent-light)'; e.currentTarget.style.color = 'var(--fp-accent)' }}
                    onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'transparent'; e.currentTarget.style.color = pathname === link.path ? 'var(--fp-accent)' : 'var(--fp-text-body)' }}
                  >
                    <svg width="10" height="10" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
                      <path d="M2 6h8M6 2l4 4-4 4"/>
                    </svg>
                    {link.label}
                  </button>
                </li>
              ))}
              {searchQuery && filtered.length === 0 && (
                <li className="px-3 py-4 text-center text-xs" style={{ color: 'var(--fp-text-subtle)' }}>
                  No results found
                </li>
              )}
            </ul>
          </div>
        )}
      </div>

      {/* Theme toggle */}
      <button
        onClick={toggle}
        title={`Theme: ${theme}`}
        className="btn-icon"
      >
        <ThemeIcon theme={theme} />
      </button>

      {/* Notifications */}
      <div ref={notifRef} className="relative">
        <button
          onClick={() => { setNotifOpen(o => !o); setProfileOpen(false) }}
          className="btn-icon relative"
          title="Notifications"
        >
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <path d="M8 2a4.5 4.5 0 014.5 4.5c0 2.5.8 4 1.5 5H2c.7-1 1.5-2.5 1.5-5A4.5 4.5 0 018 2z"/>
            <path d="M6.5 13a1.5 1.5 0 003 0"/>
          </svg>
          <span
            className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full"
            style={{ backgroundColor: 'var(--fp-accent)' }}
          />
        </button>

        {notifOpen && (
          <div className="absolute top-full right-0 mt-1.5 w-72 rounded-xl shadow-xl overflow-hidden z-50" style={surface}>
            <div
              className="px-4 py-3 flex items-center justify-between"
              style={{ borderBottom: '1px solid var(--fp-border)' }}
            >
              <p className="text-sm font-semibold" style={{ color: 'var(--fp-text-primary)' }}>Notifications</p>
              <button className="text-xs font-medium transition-colors" style={{ color: 'var(--fp-accent)' }}>
                Mark all read
              </button>
            </div>
            <div className="py-1">
              <NotifItem icon="🔔" title="Payment due in 3 days" sub="EMI — ₹12,500" time="2h ago" />
              <NotifItem icon="✅" title="Obligation marked paid" sub="Electricity Bill" time="Yesterday" />
              <NotifItem icon="⚠️" title="Budget exceeded" sub="Food & Dining — 108%" time="2d ago" urgent />
            </div>
            <div className="px-4 py-2.5" style={{ borderTop: '1px solid var(--fp-border)' }}>
              <button
                onClick={() => { navigate('/notifications'); setNotifOpen(false) }}
                className="text-xs font-medium hover:underline"
                style={{ color: 'var(--fp-accent)' }}
              >
                View all alerts →
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Profile */}
      <div ref={profileRef} className="relative">
        <button
          onClick={() => { setProfileOpen(o => !o); setNotifOpen(false) }}
          className="flex items-center gap-2 rounded-lg transition-colors px-1.5 h-8"
          onMouseEnter={e => e.currentTarget.style.backgroundColor = 'var(--fp-surface-2)'}
          onMouseLeave={e => e.currentTarget.style.backgroundColor = 'transparent'}
        >
          <div
            className="w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold text-white"
            style={{ background: 'linear-gradient(135deg, #6366F1, #8B5CF6)' }}
          >
            {user?.name?.[0]?.toUpperCase() ?? 'U'}
          </div>
          <span
            className="hidden md:block text-xs font-medium max-w-[72px] truncate"
            style={{ color: 'var(--fp-text-body)' }}
          >
            {user?.name?.split(' ')[0]}
          </span>
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none" strokeWidth="1.6" strokeLinecap="round"
               className="hidden md:block" style={{ stroke: 'var(--fp-text-subtle)' }}>
            <path d="M2 3.5l3 3 3-3"/>
          </svg>
        </button>

        {profileOpen && (
          <div className="absolute top-full right-0 mt-1.5 w-52 rounded-xl shadow-xl overflow-hidden z-50" style={surface}>
            <div className="px-4 py-3" style={{ borderBottom: '1px solid var(--fp-border)' }}>
              <p className="text-sm font-semibold truncate" style={{ color: 'var(--fp-text-primary)' }}>{user?.name}</p>
              <p className="text-xs truncate" style={{ color: 'var(--fp-text-muted)' }}>{user?.email}</p>
            </div>
            <div className="py-1">
              <DropBtn onClick={() => { navigate('/dashboard');    setProfileOpen(false) }}>Dashboard</DropBtn>
              <DropBtn onClick={() => { navigate('/health-score'); setProfileOpen(false) }}>Health Score</DropBtn>
            </div>
            <div className="py-1" style={{ borderTop: '1px solid var(--fp-border)' }}>
              <button
                onClick={handleLogout}
                className="w-full text-left px-4 py-2 text-sm transition-colors"
                style={{ color: 'var(--fp-danger)' }}
                onMouseEnter={e => e.currentTarget.style.backgroundColor = 'var(--fp-danger-light)'}
                onMouseLeave={e => e.currentTarget.style.backgroundColor = 'transparent'}
              >
                Sign out
              </button>
            </div>
          </div>
        )}
      </div>
    </header>
  )
}

function NotifItem({ icon, title, sub, time, urgent }) {
  return (
    <div
      className="flex items-start gap-3 px-4 py-2.5 transition-colors cursor-default"
      onMouseEnter={e => e.currentTarget.style.backgroundColor = 'var(--fp-surface-2)'}
      onMouseLeave={e => e.currentTarget.style.backgroundColor = 'transparent'}
    >
      <span className="text-base mt-0.5">{icon}</span>
      <div className="flex-1 min-w-0">
        <p className="text-xs font-medium" style={{ color: 'var(--fp-text-primary)' }}>{title}</p>
        <p className="text-[11px]" style={{ color: 'var(--fp-text-muted)' }}>{sub}</p>
      </div>
      <span className="text-[10px] flex-shrink-0 mt-0.5" style={{ color: 'var(--fp-text-subtle)' }}>{time}</span>
    </div>
  )
}

function DropBtn({ onClick, children }) {
  return (
    <button
      onClick={onClick}
      className="w-full text-left px-4 py-2 text-sm transition-colors"
      style={{ color: 'var(--fp-text-body)' }}
      onMouseEnter={e => e.currentTarget.style.backgroundColor = 'var(--fp-surface-2)'}
      onMouseLeave={e => e.currentTarget.style.backgroundColor = 'transparent'}
    >
      {children}
    </button>
  )
}
