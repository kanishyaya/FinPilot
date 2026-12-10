/**
 * Sidebar — FinPilot Phase 19 redesign.
 * Clean, premium dark sidebar with group labels, active indicator, and smooth collapse.
 */
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

const NAV_GROUPS = [
  {
    label: 'Overview',
    items: [
      { path: '/dashboard', label: 'Dashboard',  icon: IconGrid },
      { path: '/analytics', label: 'Analytics',  icon: IconChart },
      { path: '/forecast',  label: 'Forecast',   icon: IconTrend },
    ],
  },
  {
    label: 'Finance',
    items: [
      { path: '/payments',   label: 'Payments',   icon: IconCard },
      { path: '/budget',     label: 'Budget',     icon: IconBudget },
      { path: '/debt',       label: 'Debt',       icon: IconDebt },
      { path: '/goals',      label: 'Goals',      icon: IconTarget },
      { path: '/net-worth',  label: 'Net Worth',  icon: IconBalance },
    ],
  },
  {
    label: 'Tools',
    items: [
      { path: '/health-score',  label: 'Health Score', icon: IconHeart },
      { path: '/simulator',     label: 'Simulator',    icon: IconSim },
      { path: '/notifications', label: 'Alerts',       icon: IconBell },
      { path: '/chat',          label: 'AI Chat',      icon: IconChat },
    ],
  },
]

export default function Sidebar({ collapsed, onToggle }) {
  const { pathname } = useLocation()
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  const handleLogout = () => { logout(); navigate('/login') }

  return (
    <>
      {/* Mobile backdrop */}
      {!collapsed && (
        <div
          className="fixed inset-0 z-30 lg:hidden"
          style={{ background: 'rgba(0,0,0,0.55)', backdropFilter: 'blur(2px)' }}
          onClick={onToggle}
        />
      )}

      <aside
        style={{
          backgroundColor: 'var(--fp-sidebar-bg)',
          borderRight: '1px solid var(--fp-sidebar-border)',
          width: collapsed ? '0' : '220px',
        }}
        className={`
          fixed top-0 left-0 h-full z-40 flex flex-col overflow-hidden
          transition-all duration-300 ease-in-out
          lg:relative lg:flex-shrink-0
          ${collapsed ? '-translate-x-full lg:translate-x-0 lg:w-16' : 'w-[220px]'}
        `}
      >
        {/* Logo row */}
        <div
          className="flex items-center gap-3 px-3 h-14 flex-shrink-0"
          style={{ borderBottom: '1px solid var(--fp-sidebar-border)' }}
        >
          <div
            className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0"
            style={{ background: 'linear-gradient(135deg, #6366F1, #8B5CF6)' }}
          >
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
              <path d="M2 12L5.5 6.5L8.5 9.5L12 4L14 7" stroke="white" strokeWidth="2.2"
                strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </div>
          {!collapsed && (
            <span className="font-bold text-sm tracking-tight" style={{ color: '#fff', letterSpacing: '-0.01em' }}>
              Fin<span style={{ color: '#818CF8' }}>Pilot</span>
            </span>
          )}
          <button
            onClick={onToggle}
            className="ml-auto w-7 h-7 flex items-center justify-center rounded-md transition-colors flex-shrink-0"
            style={{ color: 'rgba(255,255,255,0.4)' }}
            onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.08)'}
            onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
            title={collapsed ? 'Expand' : 'Collapse'}
          >
            <svg width="13" height="13" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              {collapsed
                ? <><path d="M2 4h10M2 7h10M2 10h10"/></>
                : <><path d="M3 4l4 3-4 3"/><path d="M9 4h3M9 7h3M9 10h3"/></>
              }
            </svg>
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto py-3 px-2 scrollbar-none" style={{ gap: '1.25rem', display: 'flex', flexDirection: 'column' }}>
          {NAV_GROUPS.map((group) => (
            <div key={group.label}>
              {!collapsed && (
                <p
                  className="text-[10px] font-semibold tracking-widest uppercase px-2 mb-1"
                  style={{ color: 'rgba(255,255,255,0.22)' }}
                >
                  {group.label}
                </p>
              )}
              {collapsed && <div className="h-px mx-2 mb-2" style={{ background: 'rgba(255,255,255,0.07)' }} />}
              <ul style={{ display: 'flex', flexDirection: 'column', gap: '1px' }}>
                {group.items.map(({ path, label, icon: Icon }) => {
                  const active = pathname === path
                  return (
                    <li key={path}>
                      <Link
                        to={path}
                        title={collapsed ? label : undefined}
                        className="flex items-center gap-2.5 px-2 py-2 rounded-lg text-sm font-medium transition-all duration-150"
                        style={{
                          color: active ? '#A5B4FC' : 'rgba(255,255,255,0.5)',
                          background: active ? 'rgba(99,102,241,0.15)' : 'transparent',
                          justifyContent: collapsed ? 'center' : undefined,
                        }}
                        onMouseEnter={e => { if (!active) { e.currentTarget.style.color = '#fff'; e.currentTarget.style.background = 'rgba(255,255,255,0.07)' } }}
                        onMouseLeave={e => { if (!active) { e.currentTarget.style.color = 'rgba(255,255,255,0.5)'; e.currentTarget.style.background = 'transparent' } }}
                      >
                        <Icon active={active} />
                        {!collapsed && <span className="truncate leading-none">{label}</span>}
                      </Link>
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </nav>

        {/* User footer */}
        <div
          className="flex-shrink-0 p-2.5"
          style={{ borderTop: '1px solid var(--fp-sidebar-border)' }}
        >
          <div
            className="flex items-center gap-2.5 rounded-lg px-2 py-2"
            style={{ justifyContent: collapsed ? 'center' : undefined }}
          >
            <div
              className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0"
              style={{ background: 'linear-gradient(135deg, #6366F1, #8B5CF6)', color: '#fff' }}
            >
              {user?.name?.[0]?.toUpperCase() ?? 'U'}
            </div>
            {!collapsed && (
              <>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-medium truncate" style={{ color: '#fff' }}>{user?.name}</p>
                  <p className="text-[10px] truncate" style={{ color: 'rgba(255,255,255,0.35)' }}>{user?.email}</p>
                </div>
                <button
                  onClick={handleLogout}
                  title="Sign out"
                  className="w-6 h-6 flex items-center justify-center rounded-md flex-shrink-0 transition-colors"
                  style={{ color: 'rgba(255,255,255,0.35)' }}
                  onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.1)'; e.currentTarget.style.color = '#f87171' }}
                  onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'rgba(255,255,255,0.35)' }}
                >
                  <svg width="13" height="13" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M5 7h7M9 4l3 3-3 3"/><path d="M5 2H2.5A.5.5 0 002 2.5v9a.5.5 0 00.5.5H5"/>
                  </svg>
                </button>
              </>
            )}
          </div>
          {collapsed && (
            <button
              onClick={handleLogout}
              className="w-full mt-1 h-7 flex items-center justify-center rounded-lg transition-colors"
              style={{ color: 'rgba(255,255,255,0.3)' }}
              onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.08)'; e.currentTarget.style.color = '#f87171' }}
              onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'rgba(255,255,255,0.3)' }}
              title="Sign out"
            >
              <svg width="13" height="13" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 7h7M9 4l3 3-3 3"/><path d="M5 2H2.5A.5.5 0 002 2.5v9a.5.5 0 00.5.5H5"/>
              </svg>
            </button>
          )}
        </div>
      </aside>
    </>
  )
}

// ── Icons ─────────────────────────────────────────────────────────────────────
function Ico({ children, active }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none"
      stroke={active ? '#A5B4FC' : 'currentColor'}
      strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  )
}
function IconGrid({ active })    { return <Ico active={active}><rect x="1.5" y="1.5" width="5" height="5" rx="1"/><rect x="9.5" y="1.5" width="5" height="5" rx="1"/><rect x="1.5" y="9.5" width="5" height="5" rx="1"/><rect x="9.5" y="9.5" width="5" height="5" rx="1"/></Ico> }
function IconChart({ active })   { return <Ico active={active}><path d="M2 11.5l3-4.5 3 2.5L12 5l2 2.5"/><path d="M14 2v12H2"/></Ico> }
function IconTrend({ active })   { return <Ico active={active}><path d="M2 10.5l3.5-5 3 3L12 4l2 3"/><circle cx="12" cy="4" r="1.2" fill={active ? '#A5B4FC' : 'currentColor'} stroke="none"/></Ico> }
function IconCard({ active })    { return <Ico active={active}><rect x="1.5" y="4" width="13" height="9" rx="1.5"/><path d="M1.5 7h13"/><path d="M4.5 10.5h2.5"/></Ico> }
function IconBudget({ active })  { return <Ico active={active}><circle cx="8" cy="8" r="6"/><path d="M8 5v6M6.5 7h2.5a1.5 1.5 0 010 3H6.5"/></Ico> }
function IconDebt({ active })    { return <Ico active={active}><path d="M13 5l-5 5.5-2.5-2.5L2 11.5"/><path d="M10 5h3v3"/></Ico> }
function IconTarget({ active })  { return <Ico active={active}><circle cx="8" cy="8" r="6.5"/><circle cx="8" cy="8" r="2.5"/><path d="M8 1.5V4M8 12v2.5M1.5 8H4M12 8h2.5"/></Ico> }
function IconBalance({ active }) { return <Ico active={active}><path d="M2 13l3-5.5 2.5 2.5L11 4.5l3 4"/><path d="M2 2v11h12"/></Ico> }
function IconHeart({ active })   { return <Ico active={active}><path d="M8 13.5C4 11 1.5 9 1.5 6.5A3.2 3.2 0 018 4.2a3.2 3.2 0 016.5 2.3C14.5 9 12 11 8 13.5z"/><path d="M5.5 7h1.8l1-2.2 2 4.4 1-2.2H13"/></Ico> }
function IconSim({ active })     { return <Ico active={active}><path d="M2 2h4.5v4.5H2zM9.5 2H14v4.5H9.5zM2 9.5h4.5V14H2z"/><path d="M9.5 11.75h4.5M11.75 9.5V14"/></Ico> }
function IconBell({ active })    { return <Ico active={active}><path d="M8 2a4.5 4.5 0 014.5 4.5c0 2.5.8 4 1.5 5H2c.7-1 1.5-2.5 1.5-5A4.5 4.5 0 018 2z"/><path d="M6.5 13.5a1.5 1.5 0 003 0"/></Ico> }
function IconChat({ active })    { return <Ico active={active}><path d="M2 2h12a1 1 0 011 1v8a1 1 0 01-1 1H5l-3 2V3a1 1 0 011-1z"/><path d="M5 6.5h6M5 9.5h4"/></Ico> }
