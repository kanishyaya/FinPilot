/**
 * Top navigation bar — Phase 15 + Budget Planner.
 */
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

const NAV_LINKS = [
  { path: '/dashboard',    label: 'Dashboard',      short: '🏠' },
  { path: '/payments',     label: 'Payments',       short: '💳' },
  { path: '/notifications',label: 'Alerts',         short: '🔔' },
  { path: '/forecast',     label: 'Forecast',       short: '📈' },
  { path: '/analytics',    label: 'Analytics',      short: '📊' },
  { path: '/health-score', label: 'Health Score',   short: '🏦' },
  { path: '/debt',         label: 'Debt Optimizer', short: '💸' },
  { path: '/simulator',    label: 'Simulator',      short: '🔮' },
  { path: '/goals',        label: 'Goals',          short: '🎯' },
  { path: '/net-worth',    label: 'Net Worth',      short: '💎' },
  { path: '/budget',       label: 'Budget',         short: '💰' },
  { path: '/chat',         label: 'AI Chat',        short: '🤖' },
]

export default function Navbar() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const { pathname } = useLocation()

  const handleLogout = () => { logout(); navigate('/login') }

  const navClass = (path) =>
    pathname === path
      ? 'text-indigo-600 font-semibold border-b-2 border-indigo-600 pb-0.5 text-sm transition-colors'
      : 'text-muted-dyn hover:text-primary-dyn text-sm transition-colors'

  return (
    <nav className="bg-surface-dyn border-b border-border-dyn px-4 py-3
                    flex items-center justify-between sticky top-0 z-40 gap-3 shadow-sm">
      {/* Brand */}
      <Link to="/dashboard" className="text-xl font-bold tracking-tight flex-shrink-0 text-primary-dyn">
        Fin<span className="text-indigo-600">Pilot</span>
      </Link>

      {/* Links */}
      <div className="flex items-center gap-4 overflow-x-auto scrollbar-none flex-1 justify-center min-w-0">
        {NAV_LINKS.map(({ path, label, short }) => (
          <Link key={path} to={path} className={navClass(path)}>
            <span className="hidden xl:inline">{label}</span>
            <span className="xl:hidden text-base" title={label}>{short}</span>
          </Link>
        ))}
      </div>

      {/* User + logout */}
      <div className="flex items-center gap-2 flex-shrink-0">
        <span className="text-muted-dyn text-sm hidden 2xl:block truncate max-w-[90px]">
          {user?.name}
        </span>
        <button onClick={handleLogout}
          className="text-sm bg-surface2-dyn hover:bg-border-dyn text-body-dyn px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap border border-border-dyn">
          Logout
        </button>
      </div>
    </nav>
  )
}
