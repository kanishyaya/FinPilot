/**
 * Shared UI primitives — FinPilot Phase 19 design system.
 * All components use CSS variables for theming.
 */

export function PageSpinner({ label = 'Loading…' }) {
  return (
    <div className="flex flex-col items-center justify-center py-24 gap-3">
      <div className="fp-spinner" />
      <p className="text-sm" style={{ color: 'var(--fp-text-muted)' }}>{label}</p>
    </div>
  )
}

export function PageError({ message }) {
  return (
    <div className="flex items-center justify-center py-16 px-4">
      <div className="alert alert-error max-w-sm text-center">
        <p className="font-medium mb-1">Something went wrong</p>
        <p className="text-xs opacity-80">{message}</p>
      </div>
    </div>
  )
}

export function EmptyState({ icon = '📭', title, sub, action }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 gap-3 text-center">
      <div
        className="w-14 h-14 rounded-2xl flex items-center justify-center text-2xl"
        style={{ backgroundColor: 'var(--fp-surface-2)', border: '1px solid var(--fp-border)' }}
      >
        {icon}
      </div>
      <div>
        <p className="font-semibold text-sm mb-1" style={{ color: 'var(--fp-text-primary)' }}>{title}</p>
        {sub && <p className="text-xs" style={{ color: 'var(--fp-text-muted)' }}>{sub}</p>}
      </div>
      {action}
    </div>
  )
}

export function SectionHeader({ title, children }) {
  return (
    <div className="fp-section-header">
      <h2 className="fp-section-title">{title}</h2>
      {children && <div className="flex items-center gap-2">{children}</div>}
    </div>
  )
}

export function TabBar({ tabs, active, onChange }) {
  return (
    <div className="tab-bar flex-wrap">
      {tabs.map(tab => (
        <button
          key={tab.id}
          onClick={() => onChange(tab.id)}
          className={`tab-btn ${active === tab.id ? 'active' : ''}`}
        >
          {tab.label}
        </button>
      ))}
    </div>
  )
}

export function Alert({ type = 'warn', children }) {
  const cls = {
    warn:    'alert-warn',
    error:   'alert-error',
    success: 'alert-success',
    info:    'alert-info',
    accent:  'alert-accent',
  }
  return <div className={`alert ${cls[type] ?? 'alert-warn'}`}>{children}</div>
}

export function Card({ children, className = '', padding = true }) {
  return (
    <div className={`fp-card ${padding ? 'p-5' : ''} ${className}`}>
      {children}
    </div>
  )
}

export function KpiCard({ label, value, sub, icon, iconBg, trend, trendDir }) {
  return (
    <div className="fp-card p-5 flex flex-col gap-4">
      <div className="flex items-center justify-between">
        {icon && (
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center text-xl"
            style={{ backgroundColor: iconBg || 'var(--fp-accent-light)' }}
          >
            {icon}
          </div>
        )}
        {trend !== undefined && (
          <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${trendDir !== false ? 'fp-trend-up' : 'fp-trend-down'}`}>
            {trendDir !== false ? '↑' : '↓'} {Math.abs(trend)}%
          </span>
        )}
      </div>
      <div>
        <p className="fp-stat-label mb-1">{label}</p>
        <p className="fp-stat-value">{value}</p>
        {sub && <p className="text-xs mt-0.5" style={{ color: 'var(--fp-text-subtle)' }}>{sub}</p>}
      </div>
    </div>
  )
}

export function Badge({ children, variant = 'neutral' }) {
  const cls = {
    blue:    'badge-blue',
    green:   'badge-green',
    red:     'badge-red',
    amber:   'badge-amber',
    indigo:  'badge-indigo',
    neutral: 'badge-neutral',
  }
  return <span className={`badge ${cls[variant] ?? 'badge-neutral'}`}>{children}</span>
}

export function Divider() {
  return <hr className="fp-divider" />
}

export function Modal({ title, onClose, children, footer }) {
  return (
    <div className="fp-modal-overlay" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="fp-modal">
        {title && (
          <div
            className="flex items-center justify-between px-6 py-4"
            style={{ borderBottom: '1px solid var(--fp-border)' }}
          >
            <h2 className="font-semibold text-base" style={{ color: 'var(--fp-text-primary)' }}>{title}</h2>
            <button onClick={onClose} className="btn-icon">
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M2 2l10 10M12 2L2 12"/>
              </svg>
            </button>
          </div>
        )}
        <div className="p-6">{children}</div>
        {footer && (
          <div className="px-6 py-4" style={{ borderTop: '1px solid var(--fp-border)' }}>
            {footer}
          </div>
        )}
      </div>
    </div>
  )
}
