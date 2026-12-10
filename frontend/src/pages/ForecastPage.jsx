/**
 * Phase 7 — Cash Flow Forecasting & AI Insights Page
 *
 * Sections:
 *  1. AI Insights cards (severity-coloured, with icons)
 *  2. 30-day daily cash flow area chart
 *  3. Weekly outflow bar chart (8 weeks)
 *  4. Monthly forecast bar chart (6 months)
 *  5. High-value upcoming payments table
 *  6. Expandable weekly detail accordion
 */
import { useEffect, useState } from 'react'
import {
  AreaChart, Area,
  BarChart, Bar,
  XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, ReferenceLine,
} from 'recharts'
import AppShell from '../components/AppShell'
import { getForecast } from '../api/forecast'

// ── formatting helpers ────────────────────────────────────────────────────────
const fmt = (n) =>
  '₹' + Number(n).toLocaleString('en-IN', { maximumFractionDigits: 0 })

const fmtDate = (ds) =>
  new Date(ds + 'T00:00:00').toLocaleDateString('en-IN', {
    day: 'numeric', month: 'short',
  })

// ── severity styles ───────────────────────────────────────────────────────────
const SEVERITY = {
  alert:   { border: 'border-red-300',    bg: 'bg-red-50',    text: 'text-red-600',    badge: 'bg-red-50 text-red-600' },
  warning: { border: 'border-amber-600',  bg: 'bg-amber-50/25',  text: 'text-amber-600',  badge: 'bg-amber-800 text-amber-600' },
  info:    { border: 'border-indigo-500', bg: 'bg-indigo-50', text: 'text-accent-dyn', badge: 'bg-indigo-100 text-accent-dyn' },
}

// ── custom tooltip ────────────────────────────────────────────────────────────
function ChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  return (
    <div className="fp-card rounded-xl px-3 py-2 text-sm shadow-xl">
      <p className="text-body-dyn font-medium mb-1">{label}</p>
      {payload.map((p, i) => (
        <p key={i} style={{ color: p.color }} className="font-semibold">
          {fmt(p.value)}
        </p>
      ))}
    </div>
  )
}

// ── insight card ──────────────────────────────────────────────────────────────
function InsightCard({ insight }) {
  const s = SEVERITY[insight.severity] || SEVERITY.info
  return (
    <div className={`border ${s.border} ${s.bg} rounded-2xl p-4 flex gap-3`}>
      <span className="text-2xl flex-shrink-0 mt-0.5">{insight.icon}</span>
      <div className="flex-1 min-w-0">
        <div className="flex items-start justify-between gap-2 mb-1">
          <p className={`font-semibold text-sm ${s.text} leading-snug`}>{insight.title}</p>
          <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium uppercase tracking-wide flex-shrink-0 ${s.badge}`}>
            {insight.severity}
          </span>
        </div>
        <p className="text-muted-dyn text-xs leading-relaxed">{insight.detail}</p>
      </div>
    </div>
  )
}

// ── high-value payment row ────────────────────────────────────────────────────
function HighValueRow({ entry, index }) {
  const daysTo = Math.round(
    (new Date(entry.projected_date + 'T00:00:00') - new Date().setHours(0,0,0,0)) / 86400000
  )
  const urgency = daysTo <= 3 ? 'text-red-700' : daysTo <= 7 ? 'text-amber-700' : 'text-body-dyn'
  return (
    <tr className={`border-t border-border-dyn ${index % 2 === 0 ? '' : 'bg-surface-dyn'}`}>
      <td className="py-3 px-4">
        <div className="flex items-center gap-2">
          <span className="text-base">{entry.category_icon || '📦'}</span>
          <div>
            <p className="text-sm font-medium text-primary-dyn">{entry.name}</p>
            {entry.category_name && (
              <p className="text-xs text-subtle-dyn">{entry.category_name}</p>
            )}
          </div>
        </div>
      </td>
      <td className="py-3 px-4 text-right">
        <span className="text-sm font-bold text-primary-dyn">{fmt(entry.amount)}</span>
      </td>
      <td className="py-3 px-4 text-right">
        <span className={`text-sm font-medium ${urgency}`}>
          {fmtDate(entry.projected_date)}
        </span>
      </td>
      <td className="py-3 px-4 text-right">
        <span className={`text-xs font-medium ${urgency}`}>
          {daysTo === 0 ? 'Today' : daysTo === 1 ? 'Tomorrow' : `${daysTo}d`}
        </span>
      </td>
    </tr>
  )
}

// ── weekly accordion ──────────────────────────────────────────────────────────
function WeeklyAccordion({ weeks }) {
  const [open, setOpen] = useState(null)
  return (
    <div className="space-y-1.5">
      {weeks.map((week, i) => (
        <div key={i} className="border border-border-dyn rounded-xl overflow-hidden">
          <button
            onClick={() => setOpen(open === i ? null : i)}
            className="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-surface2-dyn transition-colors"
          >
            <div className="flex items-center gap-3">
              <span className="text-sm font-medium text-primary-dyn">{week.week_label}</span>
              {week.entry_count > 0 && (
                <span className="text-xs bg-surface2-dyn text-body-dyn px-2 py-0.5 rounded-full">
                  {week.entry_count} payment{week.entry_count !== 1 ? 's' : ''}
                </span>
              )}
            </div>
            <div className="flex items-center gap-3">
              <span className={`text-sm font-bold ${week.total > 0 ? 'text-accent-dyn' : 'text-subtle-dyn'}`}>
                {week.total > 0 ? fmt(week.total) : '—'}
              </span>
              <span className="text-subtle-dyn text-xs">{open === i ? '▲' : '▼'}</span>
            </div>
          </button>
          {open === i && week.entries.length > 0 && (
            <div className="border-t border-border-dyn bg-surface-dyn">
              {week.entries.map((e, j) => (
                <div
                  key={j}
                  className="flex items-center justify-between px-4 py-2.5 border-b border-border-dyn last:border-0"
                >
                  <div className="flex items-center gap-2">
                    <span className="text-sm">{e.category_icon || '📦'}</span>
                    <div>
                      <p className="text-sm text-primary-dyn">{e.name}</p>
                      <p className="text-xs text-subtle-dyn">{fmtDate(e.projected_date)}</p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-semibold text-primary-dyn">{fmt(e.amount)}</p>
                    {e.is_overdue && (
                      <p className="text-[10px] text-red-700 font-medium">OVERDUE</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
          {open === i && week.entries.length === 0 && (
            <div className="border-t border-border-dyn px-4 py-3 text-subtle-dyn text-sm text-center">
              No payments this week
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

// ── empty state ───────────────────────────────────────────────────────────────
function EmptyState({ icon = '📭', title, sub }) {
  return (
    <div className="flex flex-col items-center justify-center py-12 text-center">
      <div className="text-4xl mb-3">{icon}</div>
      <p className="text-body-dyn font-medium mb-1">{title}</p>
      {sub && <p className="text-subtle-dyn text-sm max-w-xs">{sub}</p>}
    </div>
  )
}

// ── loading skeleton ──────────────────────────────────────────────────────────
function Skeleton({ className = '' }) {
  return <div className={`bg-surface2-dyn rounded-xl animate-pulse ${className}`} />
}

// ── main page ─────────────────────────────────────────────────────────────────
export default function ForecastPage() {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  useEffect(() => {
    getForecast()
      .then(setData)
      .catch((err) => setError(err?.response?.data?.detail || 'Failed to load forecast'))
      .finally(() => setLoading(false))
  }, [])

  // ── loading state ───────────────────────────────────────────────────────────
  if (loading) {
    return (
      <AppShell>
        <main className="max-w-6xl mx-auto px-4 py-8 space-y-6">
          <div>
            <Skeleton className="h-7 w-56 mb-1" />
            <Skeleton className="h-4 w-80" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1,2,3].map(i => <Skeleton key={i} className="h-28" />)}
          </div>
          <Skeleton className="h-64" />
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Skeleton className="h-72" />
            <Skeleton className="h-72" />
          </div>
        </main>
      </AppShell>
    )
  }

  // ── error state ─────────────────────────────────────────────────────────────
  if (error) {
    return (
      <AppShell>
        <div className="max-w-6xl mx-auto px-4 py-8">
          <div className="bg-red-50 border border-red-200 rounded-2xl p-6 text-center">
            <p className="text-red-600 font-medium mb-1">Failed to load forecast</p>
            <p className="text-red-700 text-sm">{error}</p>
          </div>
        </div>
      </AppShell>
    )
  }

  const { weekly, monthly, daily_30, high_value_upcoming, insights } = data

  // Summary KPIs from monthly forecast
  const thisMonthTotal = monthly[0]?.total ?? 0
  const nextMonthTotal = monthly[1]?.total ?? 0
  const next30Total = daily_30.reduce((s, d) => s + d.total, 0)

  return (
    <AppShell>

      <main className="max-w-6xl mx-auto px-4 py-8 space-y-8">

        {/* ── Page header ───────────────────────────────────────────────── */}
        <div>
          <h1 className="text-2xl font-bold text-primary-dyn mb-1">Cash Flow Forecast</h1>
          <p className="text-muted-dyn text-sm">
            Projected outflows based on your actual payment obligations · All figures are real data.
          </p>
        </div>

        {/* ── KPI summary row ───────────────────────────────────────────── */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="fp-card p-5">
            <p className="text-xs text-muted-dyn font-medium mb-1">This Month Forecast</p>
            <p className="text-2xl font-bold text-accent-dyn">{fmt(thisMonthTotal)}</p>
            <p className="text-xs text-subtle-dyn mt-1">{monthly[0]?.month_label}</p>
          </div>
          <div className="fp-card p-5">
            <p className="text-xs text-muted-dyn font-medium mb-1">Next Month Forecast</p>
            <p className="text-2xl font-bold text-cyan-700">{fmt(nextMonthTotal)}</p>
            <p className="text-xs text-subtle-dyn mt-1">{monthly[1]?.month_label}</p>
          </div>
          <div className="fp-card p-5">
            <p className="text-xs text-muted-dyn font-medium mb-1">Next 30 Days Total</p>
            <p className="text-2xl font-bold text-violet-300">{fmt(next30Total)}</p>
            <p className="text-xs text-subtle-dyn mt-1">
              {daily_30.filter(d => d.total > 0).length} payment day{daily_30.filter(d => d.total > 0).length !== 1 ? 's' : ''}
            </p>
          </div>
        </div>

        {/* ── AI Insights ───────────────────────────────────────────────── */}
        {insights.length > 0 && (
          <section>
            <h2 className="text-base font-semibold text-primary-dyn mb-3 flex items-center gap-2">
              <span>🧠</span> Financial Insights
            </h2>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {insights.map((ins, i) => (
                <InsightCard key={i} insight={ins} />
              ))}
            </div>
          </section>
        )}

        {/* ── 30-day daily area chart ────────────────────────────────────── */}
        <section className="fp-card p-5">
          <h2 className="text-base font-semibold text-primary-dyn mb-4">Daily Cash Flow — Next 30 Days</h2>
          {daily_30.some(d => d.total > 0) ? (
            <ResponsiveContainer width="100%" height={220}>
              <AreaChart data={daily_30} margin={{ top: 5, right: 8, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%"  stopColor="#6366F1" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#6366F1" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--fp-border)" />
                <XAxis
                  dataKey="label"
                  tick={{ fill: 'var(--fp-text-muted)', fontSize: 11 }}
                  interval={4}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  tick={{ fill: 'var(--fp-text-muted)', fontSize: 11 }}
                  tickFormatter={(v) => v >= 1000 ? `₹${(v/1000).toFixed(0)}k` : `₹${v}`}
                  tickLine={false}
                  axisLine={false}
                  width={52}
                />
                <Tooltip content={<ChartTooltip />} />
                <Area
                  type="monotone"
                  dataKey="total"
                  stroke="#6366F1"
                  strokeWidth={2}
                  fill="url(#areaGrad)"
                  dot={false}
                  activeDot={{ r: 4, fill: '#6366F1' }}
                />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <EmptyState icon="🗓️" title="No payments in the next 30 days" />
          )}
        </section>

        {/* ── Weekly + Monthly charts side by side ────────────────────────── */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

          {/* Weekly forecast */}
          <section className="fp-card p-5">
            <h2 className="text-base font-semibold text-primary-dyn mb-4">Weekly Forecast — Next 8 Weeks</h2>
            {weekly.some(w => w.total > 0) ? (
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={weekly} margin={{ top: 5, right: 8, left: 0, bottom: 30 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--fp-border)" />
                  <XAxis
                    dataKey="week_label"
                    tick={{ fill: 'var(--fp-text-muted)', fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    angle={-35}
                    textAnchor="end"
                    interval={0}
                    height={50}
                  />
                  <YAxis
                    tick={{ fill: 'var(--fp-text-muted)', fontSize: 11 }}
                    tickFormatter={(v) => v >= 1000 ? `₹${(v/1000).toFixed(0)}k` : `₹${v}`}
                    tickLine={false}
                    axisLine={false}
                    width={52}
                  />
                  <Tooltip
                    content={({ active, payload, label }) => {
                      if (!active || !payload?.length) return null
                      const week = weekly.find(w => w.week_label === label)
                      return (
                        <div className="fp-card rounded-xl px-3 py-2 text-sm shadow-xl">
                          <p className="text-body-dyn font-medium mb-1">{label}</p>
                          <p className="text-accent-dyn font-bold">{fmt(payload[0].value)}</p>
                          {week && <p className="text-subtle-dyn text-xs">{week.entry_count} payment{week.entry_count !== 1 ? 's' : ''}</p>}
                        </div>
                      )
                    }}
                  />
                  <Bar dataKey="total" fill="#6366F1" radius={[4, 4, 0, 0]} maxBarSize={40} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <EmptyState icon="📅" title="No upcoming payments in 8 weeks" />
            )}
          </section>

          {/* Monthly forecast */}
          <section className="fp-card p-5">
            <h2 className="text-base font-semibold text-primary-dyn mb-4">Monthly Forecast — Next 6 Months</h2>
            {monthly.some(m => m.total > 0) ? (
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={monthly} margin={{ top: 5, right: 8, left: 0, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--fp-border)" />
                  <XAxis
                    dataKey="month_label"
                    tick={{ fill: 'var(--fp-text-muted)', fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    tick={{ fill: 'var(--fp-text-muted)', fontSize: 11 }}
                    tickFormatter={(v) => v >= 1000 ? `₹${(v/1000).toFixed(0)}k` : `₹${v}`}
                    tickLine={false}
                    axisLine={false}
                    width={52}
                  />
                  <Tooltip
                    content={({ active, payload, label }) => {
                      if (!active || !payload?.length) return null
                      const m = monthly.find(x => x.month_label === label)
                      return (
                        <div className="fp-card rounded-xl px-3 py-2 text-sm shadow-xl">
                          <p className="text-body-dyn font-medium mb-1">{label}</p>
                          <p className="text-cyan-700 font-bold">{fmt(payload[0].value)}</p>
                          {m && <p className="text-subtle-dyn text-xs">{m.entry_count} obligation{m.entry_count !== 1 ? 's' : ''}</p>}
                        </div>
                      )
                    }}
                  />
                  <Bar dataKey="total" fill="#8B5CF6" radius={[4, 4, 0, 0]} maxBarSize={48} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <EmptyState icon="📊" title="No obligations in the next 6 months" />
            )}
          </section>
        </div>

        {/* ── High-value upcoming payments ──────────────────────────────────── */}
        {high_value_upcoming.length > 0 && (
          <section className="fp-card rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-border-dyn">
              <h2 className="text-base font-semibold text-primary-dyn flex items-center gap-2">
                <span>💰</span> High-Value Upcoming Payments
              </h2>
              <p className="text-xs text-muted-dyn mt-0.5">Top payments by amount in the next 60 days</p>
            </div>
            <table className="w-full">
              <thead>
                <tr className="text-xs text-subtle-dyn uppercase tracking-wide">
                  <th className="py-2 px-4 text-left font-medium">Payment</th>
                  <th className="py-2 px-4 text-right font-medium">Amount</th>
                  <th className="py-2 px-4 text-right font-medium">Due Date</th>
                  <th className="py-2 px-4 text-right font-medium">In</th>
                </tr>
              </thead>
              <tbody>
                {high_value_upcoming.map((e, i) => (
                  <HighValueRow key={i} entry={e} index={i} />
                ))}
              </tbody>
            </table>
          </section>
        )}

        {/* ── Weekly detail accordion ───────────────────────────────────────── */}
        <section>
          <h2 className="text-base font-semibold text-primary-dyn mb-3 flex items-center gap-2">
            <span>📋</span> Weekly Payment Detail
          </h2>
          {weekly.length > 0 ? (
            <WeeklyAccordion weeks={weekly} />
          ) : (
            <EmptyState
              icon="🎉"
              title="No upcoming payments"
              sub="Add obligations to start forecasting your cash flow."
            />
          )}
        </section>

        {/* ── Footer note ───────────────────────────────────────────────────── */}
        <p className="text-xs text-subtle-dyn text-center pb-4">
          Forecasts are computed from your actual obligation records. Recurring payments are
          projected forward using their configured frequency. No values are fabricated.
        </p>

      </main>
    </AppShell>
  )
}
