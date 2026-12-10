/**
 * Dashboard — FinPilot Phase 19 Redesign
 * Full premium SaaS layout with new design system tokens.
 */
import { useEffect, useState, useCallback } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell,
} from 'recharts'
import { getDashboardSummary } from '../api/dashboard'
import { getObligations } from '../api/obligations'
import { getForecast } from '../api/forecast'
import { useAuth } from '../context/AuthContext'
import AppShell from '../components/AppShell'
import { PageSpinner, PageError } from '../components/shared'

const CHART_COLORS = ['#6366F1','#8B5CF6','#06B6D4','#10B981','#F59E0B','#EC4899','#3B82F6','#F97316','#14B8A6','#84CC16']

const STATUS = {
  upcoming: { dot: '#3B82F6', badge: 'badge-blue',   label: 'Upcoming' },
  paid:     { dot: '#10B981', badge: 'badge-green',  label: 'Paid' },
  overdue:  { dot: '#EF4444', badge: 'badge-red',    label: 'Overdue' },
}

const fmt     = (n) => '₹' + Number(n).toLocaleString('en-IN', { maximumFractionDigits: 0 })
const fmtDate = (ds) => new Date(ds).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })

function daysUntil(ds) {
  const t = new Date(); t.setHours(0,0,0,0)
  const d = new Date(ds); d.setHours(0,0,0,0)
  return Math.round((d - t) / 86400000)
}

// ── KPI Card ──────────────────────────────────────────────────────────────────
function KpiCard({ label, value, sub, iconColor, children, trend }) {
  return (
    <div className="fp-card p-5 flex flex-col gap-4 hover:shadow-md transition-shadow">
      <div className="flex items-start justify-between gap-2">
        <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0" style={{ backgroundColor: iconColor + '18' }}>
          <div style={{ color: iconColor }}>{children}</div>
        </div>
        {trend !== undefined && (
          <span className={`badge ${trend >= 0 ? 'badge-green' : 'badge-red'}`}>
            {trend >= 0 ? '↑' : '↓'} {Math.abs(trend)}%
          </span>
        )}
      </div>
      <div>
        <p className="fp-stat-label mb-1.5">{label}</p>
        <p className="fp-stat-value">{value}</p>
        <p className="text-xs mt-0.5" style={{ color: 'var(--fp-text-subtle)' }}>{sub}</p>
      </div>
    </div>
  )
}

// ── Quick Actions ─────────────────────────────────────────────────────────────
function QuickActions() {
  const navigate = useNavigate()
  return (
    <div className="flex flex-wrap gap-2">
      <button onClick={() => navigate('/payments')} className="btn-primary text-sm py-2 px-4">
        <svg width="13" height="13" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M7 2v10M2 7h10"/></svg>
        Add Obligation
      </button>
      <button onClick={() => navigate('/payments')} className="btn-secondary text-sm">
        <svg width="13" height="13" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><rect x="1.5" y="3" width="11" height="8" rx="1"/><path d="M1.5 6h11"/><path d="M4 8.5h2"/></svg>
        Payments
      </button>
      <button onClick={() => navigate('/budget')} className="btn-ghost text-sm">
        📊 Budget
      </button>
    </div>
  )
}

// ── Payment Calendar ──────────────────────────────────────────────────────────
function PaymentCalendar({ obligations }) {
  const today = new Date()
  const [viewDate, setViewDate] = useState(new Date(today.getFullYear(), today.getMonth(), 1))
  const year = viewDate.getFullYear()
  const month = viewDate.getMonth()
  const firstDay = new Date(year, month, 1).getDay()
  const daysInMonth = new Date(year, month + 1, 0).getDate()

  const dayMap = {}
  for (const ob of obligations) {
    const d = new Date(ob.due_date)
    if (d.getFullYear() === year && d.getMonth() === month) {
      const k = d.getDate()
      if (!dayMap[k]) dayMap[k] = []
      dayMap[k].push(ob)
    }
  }

  const cells = []
  for (let i = 0; i < firstDay; i++) cells.push(null)
  for (let d = 1; d <= daysInMonth; d++) cells.push(d)

  const DAYS = ['Su','Mo','Tu','We','Th','Fr','Sa']

  return (
    <div className="fp-card p-5 h-full">
      <div className="flex items-center justify-between mb-4">
        <h3 className="fp-section-title">Payment Calendar</h3>
        <div className="flex items-center gap-1">
          <button
            onClick={() => setViewDate(new Date(year, month - 1, 1))}
            className="btn-icon w-6 h-6 text-sm"
          >‹</button>
          <span className="text-xs font-medium w-24 text-center" style={{ color: 'var(--fp-text-body)' }}>
            {viewDate.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}
          </span>
          <button
            onClick={() => setViewDate(new Date(year, month + 1, 1))}
            className="btn-icon w-6 h-6 text-sm"
          >›</button>
        </div>
      </div>

      <div className="grid grid-cols-7 mb-1">
        {DAYS.map(d => (
          <div key={d} className="text-center text-[10px] font-medium py-1" style={{ color: 'var(--fp-text-subtle)' }}>{d}</div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-px">
        {cells.map((day, idx) => {
          if (!day) return <div key={`e-${idx}`} />
          const isToday = today.getFullYear() === year && today.getMonth() === month && today.getDate() === day
          const obs = dayMap[day] || []
          return (
            <div
              key={day}
              className="relative flex flex-col items-center py-1.5 rounded-lg min-h-[2rem] cursor-default"
              style={{
                background: isToday ? 'var(--fp-accent-light)' : obs.length ? 'var(--fp-surface-2)' : 'transparent',
                border: isToday ? '1.5px solid var(--fp-accent)' : '1.5px solid transparent',
              }}
            >
              <span className="text-[11px] font-medium" style={{ color: isToday ? 'var(--fp-accent)' : 'var(--fp-text-body)' }}>
                {day}
              </span>
              {obs.length > 0 && (
                <div className="flex flex-wrap justify-center gap-px mt-0.5">
                  {obs.slice(0, 2).map((ob, i) => (
                    <span key={i} className="w-1 h-1 rounded-full" style={{ backgroundColor: STATUS[ob.status]?.dot || '#94a3b8' }} title={`${ob.name} — ${fmt(ob.amount)}`} />
                  ))}
                  {obs.length > 2 && <span className="text-[8px]" style={{ color: 'var(--fp-text-subtle)' }}>+{obs.length - 2}</span>}
                </div>
              )}
            </div>
          )
        })}
      </div>

      <div className="flex gap-3 mt-3 pt-3" style={{ borderTop: '1px solid var(--fp-border)' }}>
        {Object.entries(STATUS).map(([key, s]) => (
          <div key={key} className="flex items-center gap-1 text-[10px] capitalize" style={{ color: 'var(--fp-text-muted)' }}>
            <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: s.dot }} />
            {key}
          </div>
        ))}
      </div>
    </div>
  )
}

// ── Custom Tooltips ───────────────────────────────────────────────────────────
function ChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  return (
    <div className="fp-card p-3 text-xs" style={{ boxShadow: 'var(--fp-shadow-md)' }}>
      <p className="font-semibold mb-1.5" style={{ color: 'var(--fp-text-primary)' }}>{label}</p>
      {payload.map((p) => (
        <p key={p.dataKey} style={{ color: p.color }}>{p.name}: {fmt(p.value)}</p>
      ))}
    </div>
  )
}

function CatTooltip({ active, payload }) {
  if (!active || !payload?.length) return null
  const d = payload[0].payload
  return (
    <div className="fp-card p-3 text-xs" style={{ boxShadow: 'var(--fp-shadow-md)' }}>
      <p className="font-semibold" style={{ color: 'var(--fp-text-primary)' }}>{d.icon} {d.name}</p>
      <p style={{ color: 'var(--fp-text-muted)' }}>{fmt(d.total)} · {d.count} item{d.count !== 1 ? 's' : ''}</p>
    </div>
  )
}

// ── Forecast Preview ──────────────────────────────────────────────────────────
function ForecastPreview({ forecast }) {
  const { monthly, insights } = forecast
  const alerts = insights.filter(i => i.severity === 'alert' || i.severity === 'warning').slice(0, 2)

  return (
    <div className="fp-card p-5">
      <div className="fp-section-header mb-4">
        <div>
          <h3 className="fp-section-title">Cash Flow Forecast</h3>
          <p className="text-xs mt-0.5" style={{ color: 'var(--fp-text-subtle)' }}>Next 6 months projection</p>
        </div>
        <Link to="/forecast" className="text-xs font-medium transition-colors" style={{ color: 'var(--fp-accent)' }}>
          Full forecast →
        </Link>
      </div>

      <ResponsiveContainer width="100%" height={110}>
        <BarChart data={monthly} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--fp-border)" vertical={false} />
          <XAxis dataKey="month_label" tick={{ fill: 'var(--fp-text-subtle)', fontSize: 10 }} tickLine={false} axisLine={false} />
          <YAxis tick={{ fill: 'var(--fp-text-subtle)', fontSize: 10 }} tickFormatter={v => v >= 1000 ? `₹${(v/1000).toFixed(0)}k` : `₹${v}`} tickLine={false} axisLine={false} width={40} />
          <Tooltip content={({ active, payload, label }) => {
            if (!active || !payload?.length) return null
            return (
              <div className="fp-card p-2.5 text-xs" style={{ boxShadow: 'var(--fp-shadow-md)' }}>
                <p style={{ color: 'var(--fp-text-muted)' }}>{label}</p>
                <p className="font-bold" style={{ color: 'var(--fp-accent)' }}>{fmt(payload[0].value)}</p>
              </div>
            )
          }} />
          <Bar dataKey="total" fill="var(--fp-accent)" radius={[3,3,0,0]} maxBarSize={32} />
        </BarChart>
      </ResponsiveContainer>

      {alerts.length > 0 && (
        <div className="mt-3 flex flex-col gap-2">
          {alerts.map((ins, i) => (
            <div key={i} className={`alert text-xs flex items-start gap-2 ${ins.severity === 'alert' ? 'alert-error' : 'alert-warn'}`}>
              <span>{ins.icon}</span>
              <p>{ins.title}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ── Main Dashboard ────────────────────────────────────────────────────────────
export default function DashboardPage() {
  const { user } = useAuth()
  const [summary, setSummary]           = useState(null)
  const [allObligations, setAllObs]     = useState([])
  const [forecast, setForecast]         = useState(null)
  const [loading, setLoading]           = useState(true)
  const [error, setError]               = useState(null)

  const loadData = useCallback(async () => {
    try {
      const [sum, obs, fc] = await Promise.all([
        getDashboardSummary(),
        getObligations(),
        getForecast().catch(() => null),
      ])
      setSummary(sum); setAllObs(obs); setForecast(fc); setError(null)
    } catch {
      setError('Failed to load dashboard data.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadData()
    const bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('fp_obligations') : null
    if (bc) bc.onmessage = loadData
    return () => bc?.close()
  }, [loadData])

  if (loading) return <AppShell><PageSpinner label="Loading your dashboard…" /></AppShell>
  if (error)   return <AppShell><PageError message={error} /></AppShell>

  const {
    total_upcoming, total_paid, total_overdue,
    count_upcoming, count_paid, count_overdue,
    next_obligations, monthly_breakdown, category_breakdown,
  } = summary

  const grandTotal = total_upcoming + total_paid + total_overdue
  const greeting = (() => {
    const h = new Date().getHours()
    if (h < 12) return 'Good morning'
    if (h < 17) return 'Good afternoon'
    return 'Good evening'
  })()

  return (
    <AppShell>
      <div className="fp-page space-y-5 mx-auto" style={{ maxWidth: '1400px' }}>

        {/* Welcome */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="fp-page-title">
              {greeting}, {user?.name?.split(' ')[0] ?? 'there'} 👋
            </h2>
            <p className="fp-page-sub">
              {new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}
            </p>
          </div>
          <QuickActions />
        </div>

        {/* Overdue alert */}
        {count_overdue > 0 && (
          <div className="alert alert-error flex items-center gap-3 py-3.5">
            <span className="w-8 h-8 rounded-xl flex items-center justify-center text-base flex-shrink-0" style={{ background: 'var(--fp-danger-light)' }}>⚠️</span>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold">
                {count_overdue} overdue obligation{count_overdue > 1 ? 's' : ''} — {fmt(total_overdue)} outstanding
              </p>
              <p className="text-xs opacity-80">Settle these to avoid penalties and protect your credit score.</p>
            </div>
            <Link to="/payments" className="btn-danger text-xs py-1.5 flex-shrink-0">
              Resolve now →
            </Link>
          </div>
        )}

        {/* KPI Cards */}
        <div className="fp-kpi-grid">
          <KpiCard label="Total Portfolio" value={fmt(grandTotal)} sub={`${count_upcoming + count_paid + count_overdue} obligations`} iconColor="#6366F1">
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="5" width="14" height="10" rx="1.5"/><path d="M6 5V4a2 2 0 014 0v1"/><path d="M9 10v2"/></svg>
          </KpiCard>
          <KpiCard label="Upcoming" value={fmt(total_upcoming)} sub={`${count_upcoming} item${count_upcoming !== 1 ? 's' : ''}`} iconColor="#2563EB">
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M9 2a7 7 0 100 14A7 7 0 009 2z"/><path d="M9 5v4l3 2"/></svg>
          </KpiCard>
          <KpiCard label="Paid" value={fmt(total_paid)} sub={`${count_paid} item${count_paid !== 1 ? 's' : ''}`} iconColor="#059669">
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M5 9l3 3 5-5"/><circle cx="9" cy="9" r="7"/></svg>
          </KpiCard>
          <KpiCard label="Overdue" value={fmt(total_overdue)} sub={`${count_overdue} item${count_overdue !== 1 ? 's' : ''}`} iconColor={count_overdue > 0 ? '#DC2626' : '#9BA5BC'}>
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M9 6v4"/><circle cx="9" cy="13" r="0.5" fill="currentColor"/><path d="M2 15L9 3l7 12H2z"/></svg>
          </KpiCard>
        </div>

        {/* Charts row */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Monthly bar */}
          <div className="lg:col-span-2 fp-card p-5">
            <div className="fp-section-header mb-4">
              <div>
                <h3 className="fp-section-title">Monthly Breakdown</h3>
                <p className="text-xs mt-0.5" style={{ color: 'var(--fp-text-subtle)' }}>Last 6 months by status</p>
              </div>
              <div className="flex items-center gap-3 text-[11px]" style={{ color: 'var(--fp-text-muted)' }}>
                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm inline-block" style={{ background: '#93C5FD' }} /> Upcoming</span>
                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm inline-block" style={{ background: '#6EE7B7' }} /> Paid</span>
                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm inline-block" style={{ background: '#FCA5A5' }} /> Overdue</span>
              </div>
            </div>
            {monthly_breakdown.length > 0 ? (
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={monthly_breakdown} barCategoryGap="30%">
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--fp-border)" vertical={false} />
                  <XAxis dataKey="month" tick={{ fill: 'var(--fp-text-subtle)', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tickFormatter={v => v >= 1000 ? `₹${(v/1000).toFixed(0)}k` : `₹${v}`} tick={{ fill: 'var(--fp-text-subtle)', fontSize: 11 }} axisLine={false} tickLine={false} width={48} />
                  <Tooltip content={<ChartTooltip />} cursor={{ fill: 'var(--fp-accent-light)', rx: 4 }} />
                  <Bar dataKey="upcoming" name="Upcoming" fill="#93C5FD" radius={[3,3,0,0]} />
                  <Bar dataKey="paid"     name="Paid"     fill="#6EE7B7" radius={[3,3,0,0]} />
                  <Bar dataKey="overdue"  name="Overdue"  fill="#FCA5A5" radius={[3,3,0,0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex items-center justify-center h-32 text-sm" style={{ color: 'var(--fp-text-subtle)' }}>No data for the last 6 months.</div>
            )}
          </div>

          {/* Category donut */}
          <div className="fp-card p-5">
            <div className="fp-section-header mb-3">
              <div>
                <h3 className="fp-section-title">By Category</h3>
                <p className="text-xs mt-0.5" style={{ color: 'var(--fp-text-subtle)' }}>Spend distribution</p>
              </div>
            </div>
            {category_breakdown.length > 0 ? (
              <>
                <ResponsiveContainer width="100%" height={148}>
                  <PieChart>
                    <Pie data={category_breakdown} dataKey="total" nameKey="name" cx="50%" cy="50%" innerRadius={42} outerRadius={66} paddingAngle={3}>
                      {category_breakdown.map((_, i) => (
                        <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip content={<CatTooltip />} />
                  </PieChart>
                </ResponsiveContainer>
                <ul className="mt-2 flex flex-col gap-1.5 max-h-36 overflow-y-auto pr-1">
                  {category_breakdown.map((cat, i) => (
                    <li key={cat.category_id ?? 'none'} className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: CHART_COLORS[i % CHART_COLORS.length] }} />
                        <span className="truncate" style={{ color: 'var(--fp-text-body)' }}>{cat.icon} {cat.name}</span>
                      </div>
                      <span className="font-medium ml-2 shrink-0" style={{ color: 'var(--fp-text-muted)' }}>{fmt(cat.total)}</span>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <div className="flex items-center justify-center h-32 text-sm" style={{ color: 'var(--fp-text-subtle)' }}>No category data yet.</div>
            )}
          </div>
        </div>

        {/* Obligations + Calendar */}
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
          {/* Upcoming obligations */}
          <div className="lg:col-span-3 fp-card overflow-hidden" style={{ padding: 0 }}>
            <div className="fp-section-header px-5 py-4" style={{ marginBottom: 0, borderBottom: '1px solid var(--fp-border)' }}>
              <div>
                <h3 className="fp-section-title">Upcoming & Overdue</h3>
                <p className="text-xs mt-0.5" style={{ color: 'var(--fp-text-subtle)' }}>Obligations needing attention</p>
              </div>
              <Link to="/payments" className="text-xs font-medium" style={{ color: 'var(--fp-accent)' }}>Manage all →</Link>
            </div>

            {next_obligations.length === 0 ? (
              <div className="px-5 py-12 text-center">
                <div className="w-12 h-12 rounded-2xl flex items-center justify-center mx-auto mb-3 text-2xl" style={{ background: 'var(--fp-success-light)' }}>🎉</div>
                <p className="text-sm font-medium" style={{ color: 'var(--fp-text-primary)' }}>All clear!</p>
                <p className="text-xs mt-1" style={{ color: 'var(--fp-text-subtle)' }}>No upcoming obligations right now.</p>
                <Link to="/payments" className="text-xs mt-2 inline-block" style={{ color: 'var(--fp-accent)' }}>Add an obligation →</Link>
              </div>
            ) : (
              <ul>
                {next_obligations.map((ob) => {
                  const days = daysUntil(ob.due_date)
                  const sc = STATUS[ob.status] || STATUS.upcoming
                  const urgColor = ob.status === 'overdue' ? 'var(--fp-danger)'
                    : days <= 3 ? '#F97316'
                    : days <= 7 ? 'var(--fp-warning)'
                    : 'var(--fp-text-subtle)'
                  return (
                    <li key={ob.id} className="px-5 py-3.5 flex items-center gap-3 transition-colors" style={{ borderBottom: '1px solid var(--fp-border)' }}
                      onMouseEnter={e => e.currentTarget.style.backgroundColor = 'var(--fp-surface-2)'}
                      onMouseLeave={e => e.currentTarget.style.backgroundColor = 'transparent'}
                    >
                      <div className="w-8 h-8 rounded-xl flex items-center justify-center text-sm flex-shrink-0" style={{ background: 'var(--fp-surface-2)' }}>
                        {ob.category_icon || '💳'}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate" style={{ color: 'var(--fp-text-primary)' }}>{ob.name}</p>
                        <p className="text-xs mt-0.5" style={{ color: urgColor }}>
                          {ob.status === 'overdue'
                            ? `Overdue by ${Math.abs(days)} day${Math.abs(days) !== 1 ? 's' : ''}`
                            : days === 0 ? 'Due today'
                            : days === 1 ? 'Due tomorrow'
                            : `Due in ${days} days`}
                          <span style={{ color: 'var(--fp-text-subtle)' }}> · {fmtDate(ob.due_date)}</span>
                        </p>
                      </div>
                      <div className="flex flex-col items-end gap-1.5 flex-shrink-0">
                        <span className="text-sm font-semibold" style={{ color: 'var(--fp-text-primary)' }}>{fmt(ob.amount)}</span>
                        <span className={`badge ${sc.badge}`}>{sc.label}</span>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>

          {/* Calendar */}
          <div className="lg:col-span-2">
            <PaymentCalendar obligations={allObligations} />
          </div>
        </div>

        {/* Financial summary */}
        <div className="fp-card p-5">
          <div className="fp-section-header mb-4">
            <h3 className="fp-section-title">Financial Summary</h3>
            <Link to="/analytics" className="text-xs font-medium" style={{ color: 'var(--fp-accent)' }}>Full analytics →</Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
            <SummaryBar label="Total Managed" value={fmt(grandTotal)} sub={`${count_upcoming + count_paid + count_overdue} obligations`} pct={100} color="var(--fp-accent)" />
            <SummaryBar label="Paid & Cleared" value={fmt(total_paid)} sub={grandTotal ? `${((total_paid/grandTotal)*100).toFixed(0)}% of total` : '0%'} pct={grandTotal ? (total_paid/grandTotal)*100 : 0} color="var(--fp-success)" />
            <SummaryBar label="Outstanding" value={fmt(total_upcoming + total_overdue)} sub={grandTotal ? `${(((total_upcoming+total_overdue)/grandTotal)*100).toFixed(0)}% of total` : '0%'} pct={grandTotal ? ((total_upcoming+total_overdue)/grandTotal)*100 : 0} color="var(--fp-info)" />
          </div>
        </div>

        {forecast && <ForecastPreview forecast={forecast} />}
      </div>
    </AppShell>
  )
}

function SummaryBar({ label, value, sub, pct, color }) {
  return (
    <div>
      <div className="flex items-baseline justify-between mb-2">
        <span className="text-xs font-medium" style={{ color: 'var(--fp-text-muted)' }}>{label}</span>
        <span className="text-sm font-bold" style={{ color: 'var(--fp-text-primary)' }}>{value}</span>
      </div>
      <div className="fp-progress">
        <div className="fp-progress-bar" style={{ width: `${Math.min(pct, 100)}%`, backgroundColor: color }} />
      </div>
      <p className="text-xs mt-1" style={{ color: 'var(--fp-text-subtle)' }}>{sub}</p>
    </div>
  )
}
