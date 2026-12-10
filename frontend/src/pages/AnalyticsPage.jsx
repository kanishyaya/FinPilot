/**
 * Phase 9 — Analytics Page
 *
 * Three tabbed sections:
 *  📊 Spending Analysis  — 12-month stacked bar, category bar, category donut, top-5 table
 *  💳 Payment Analytics  — area chart of paid amounts, method breakdown donut, outcome pie
 *  🔁 Recurring          — monthly-burden KPIs, horizontal bar chart, sortable table
 */
import { useEffect, useState } from 'react'
import {
  BarChart, Bar,
  AreaChart, Area,
  PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend,
  ResponsiveContainer,
} from 'recharts'
import AppShell from '../components/AppShell'
import { getAnalyticsOverview } from '../api/analytics'

// ── Colour palette ────────────────────────────────────────────────────────────
const PALETTE = ['#6366F1', '#22d3ee', '#f59e0b', '#10b981', '#f43f5e', '#a78bfa', '#34d399']

const STATUS_COLORS = {
  upcoming: '#6366F1',
  paid:     '#10b981',
  overdue:  '#f43f5e',
}

// ── Tiny helpers ──────────────────────────────────────────────────────────────
const fmt = (n) => `₹${Number(n).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
const pct = (n) => `${Number(n).toFixed(1)}%`

function KpiCard({ label, value, sub }) {
  return (
    <div className="bg-surface-dyn rounded-xl p-4 flex flex-col gap-1">
      <span className="text-muted-dyn text-xs uppercase tracking-wider">{label}</span>
      <span className="text-2xl font-bold text-primary-dyn">{value}</span>
      {sub && <span className="text-subtle-dyn text-xs">{sub}</span>}
    </div>
  )
}

function SectionHeader({ children }) {
  return <h2 className="fp-section-title mb-3">{children}</h2>
}

// ── Custom donut label ────────────────────────────────────────────────────────
function DonutLabel({ cx, cy, midAngle, innerRadius, outerRadius, name, percent }) {
  if (percent < 0.05) return null
  const RADIAN = Math.PI / 180
  const r = innerRadius + (outerRadius - innerRadius) * 0.5
  const x = cx + r * Math.cos(-midAngle * RADIAN)
  const y = cy + r * Math.sin(-midAngle * RADIAN)
  return (
    <text x={x} y={y} fill="white" textAnchor="middle" dominantBaseline="central" fontSize={11}>
      {`${(percent * 100).toFixed(0)}%`}
    </text>
  )
}

// ── Tab: Spending Analysis ────────────────────────────────────────────────────
function SpendingTab({ data }) {
  const { monthly_liability_trend, category_spending, top_obligations } = data

  return (
    <div className="space-y-8">
      {/* 12-month stacked bar */}
      <div>
        <SectionHeader>12-Month Liability Trend</SectionHeader>
        <div className="bg-surface-dyn rounded-xl p-4">
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={monthly_liability_trend} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--fp-border)" />
              <XAxis dataKey="month" tick={{ fill: 'var(--fp-text-muted)', fontSize: 11 }} />
              <YAxis tick={{ fill: 'var(--fp-text-muted)', fontSize: 11 }} tickFormatter={(v) => `₹${(v/1000).toFixed(0)}k`} />
              <Tooltip
                contentStyle={{ background: '#fff', border: '1px solid #E5E7EB', borderRadius: '8px', color: '#111827', fontSize: '12px' }}
                labelStyle={{ color: '#e2e8f0' }}
                formatter={(v) => fmt(v)}
              />
              <Legend wrapperStyle={{ color: '#94a3b8', fontSize: 12 }} />
              <Bar dataKey="upcoming" name="Upcoming" stackId="a" fill={STATUS_COLORS.upcoming} radius={[0,0,0,0]} />
              <Bar dataKey="paid"     name="Paid"     stackId="a" fill={STATUS_COLORS.paid} radius={[0,0,0,0]} />
              <Bar dataKey="overdue"  name="Overdue"  stackId="a" fill={STATUS_COLORS.overdue} radius={[4,4,0,0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Category breakdown — horizontal bars + donut */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div>
          <SectionHeader>Spending by Category</SectionHeader>
          <div className="bg-surface-dyn rounded-xl p-4">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart
                layout="vertical"
                data={category_spending.slice(0, 7)}
                margin={{ top: 4, right: 16, left: 8, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="var(--fp-border)" horizontal={false} />
                <XAxis type="number" tick={{ fill: 'var(--fp-text-muted)', fontSize: 11 }} tickFormatter={(v) => `₹${(v/1000).toFixed(0)}k`} />
                <YAxis dataKey="name" type="category" tick={{ fill: 'var(--fp-text-muted)', fontSize: 11 }} width={90} />
                <Tooltip
                  contentStyle={{ background: '#fff', border: '1px solid #E5E7EB', borderRadius: '8px', color: '#111827', fontSize: '12px' }}
                  formatter={(v) => fmt(v)}
                />
                <Bar dataKey="total_all_time" name="All-time" fill="#6366F1" radius={[0,4,4,0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div>
          <SectionHeader>Category Share</SectionHeader>
          <div className="bg-surface-dyn rounded-xl p-4 flex flex-col items-center">
            <ResponsiveContainer width="100%" height={200}>
              <PieChart>
                <Pie
                  data={category_spending.slice(0, 6)}
                  dataKey="total_all_time"
                  nameKey="name"
                  cx="50%" cy="50%"
                  innerRadius={55} outerRadius={85}
                  labelLine={false}
                  label={DonutLabel}
                >
                  {category_spending.slice(0, 6).map((_, i) => (
                    <Cell key={i} fill={PALETTE[i % PALETTE.length]} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{ background: '#fff', border: '1px solid #E5E7EB', borderRadius: '8px', color: '#111827', fontSize: '12px' }}
                  formatter={(v) => fmt(v)}
                />
                <Legend wrapperStyle={{ color: '#94a3b8', fontSize: 11 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Top 5 obligations table */}
      <div>
        <SectionHeader>Top 5 Obligations by Amount</SectionHeader>
        <div className="bg-surface-dyn rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-surface2-dyn text-muted-dyn text-xs uppercase">
                <th className="text-left px-4 py-3">Name</th>
                <th className="text-left px-4 py-3">Category</th>
                <th className="text-left px-4 py-3">Frequency</th>
                <th className="text-left px-4 py-3">Status</th>
                <th className="text-right px-4 py-3">Amount</th>
              </tr>
            </thead>
            <tbody>
              {top_obligations.map((ob, i) => (
                <tr key={ob.id} className={i % 2 === 0 ? 'bg-surface-dyn' : 'bg-surface-dyn'}>
                  <td className="px-4 py-3 text-primary-dyn font-medium">{ob.name}</td>
                  <td className="px-4 py-3 text-muted-dyn">
                    {ob.category_icon} {ob.category_name || 'Uncategorized'}
                  </td>
                  <td className="px-4 py-3 text-muted-dyn capitalize">{ob.frequency.replace('_', ' ')}</td>
                  <td className="px-4 py-3">
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium
                      ${ob.status === 'paid' ? 'bg-emerald-50/40 text-emerald-700' :
                        ob.status === 'overdue' ? 'bg-red-50/40 text-red-700' :
                        'bg-surface2-dyn text-accent-dyn'}`}>
                      {ob.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right text-primary-dyn font-semibold">{fmt(ob.amount)}</td>
                </tr>
              ))}
              {top_obligations.length === 0 && (
                <tr><td colSpan={5} className="px-4 py-8 text-center text-subtle-dyn">No obligations yet</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

// ── Tab: Payment Analytics ────────────────────────────────────────────────────
function PaymentTab({ data }) {
  const { payment_history_stats, payment_trend, status_distribution } = data
  const { total_payments, successful_payments, failed_payments, success_rate,
          total_paid, avg_payment, method_breakdown } = payment_history_stats

  return (
    <div className="space-y-8">
      {/* KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <KpiCard label="Total Payments" value={total_payments} />
        <KpiCard label="Successful" value={successful_payments} sub={`${pct(success_rate)} success rate`} />
        <KpiCard label="Total Paid" value={fmt(total_paid)} />
        <KpiCard label="Avg Payment" value={fmt(avg_payment)} />
      </div>

      {/* Area chart of monthly paid amounts */}
      <div>
        <SectionHeader>Monthly Paid Amounts (12 months)</SectionHeader>
        <div className="bg-surface-dyn rounded-xl p-4">
          <ResponsiveContainer width="100%" height={240}>
            <AreaChart data={payment_trend} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="paidGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%"  stopColor="#10b981" stopOpacity={0.4} />
                  <stop offset="95%" stopColor="#10b981" stopOpacity={0.05} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--fp-border)" />
              <XAxis dataKey="month" tick={{ fill: 'var(--fp-text-muted)', fontSize: 11 }} />
              <YAxis tick={{ fill: 'var(--fp-text-muted)', fontSize: 11 }} tickFormatter={(v) => `₹${(v/1000).toFixed(0)}k`} />
              <Tooltip
                contentStyle={{ background: '#fff', border: '1px solid #E5E7EB', borderRadius: '8px', color: '#111827', fontSize: '12px' }}
                formatter={(v, n) => n === 'amount_paid' ? fmt(v) : v}
              />
              <Area dataKey="amount_paid" name="Paid" stroke="#10b981" fill="url(#paidGrad)" strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Method donut + outcome pie */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div>
          <SectionHeader>Payment Method Breakdown</SectionHeader>
          <div className="bg-surface-dyn rounded-xl p-4">
            {method_breakdown.length === 0 ? (
              <p className="text-subtle-dyn text-sm py-8 text-center">No payment data yet</p>
            ) : (
              <ResponsiveContainer width="100%" height={200}>
                <PieChart>
                  <Pie
                    data={method_breakdown}
                    dataKey="total"
                    nameKey="method"
                    cx="50%" cy="50%"
                    innerRadius={50} outerRadius={80}
                    labelLine={false}
                    label={DonutLabel}
                  >
                    {method_breakdown.map((_, i) => (
                      <Cell key={i} fill={PALETTE[i % PALETTE.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{ background: '#fff', border: '1px solid #E5E7EB', borderRadius: '8px', color: '#111827', fontSize: '12px' }}
                    formatter={(v) => fmt(v)}
                  />
                  <Legend wrapperStyle={{ color: '#94a3b8', fontSize: 11 }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div>
          <SectionHeader>Obligation Status Distribution</SectionHeader>
          <div className="bg-surface-dyn rounded-xl p-4">
            {status_distribution.every(s => s.count === 0) ? (
              <p className="text-subtle-dyn text-sm py-8 text-center">No obligations yet</p>
            ) : (
              <ResponsiveContainer width="100%" height={200}>
                <PieChart>
                  <Pie
                    data={status_distribution}
                    dataKey="total_amount"
                    nameKey="status"
                    cx="50%" cy="50%"
                    outerRadius={80}
                    labelLine={false}
                    label={DonutLabel}
                  >
                    {status_distribution.map((s) => (
                      <Cell key={s.status} fill={STATUS_COLORS[s.status] || '#94a3b8'} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{ background: '#fff', border: '1px solid #E5E7EB', borderRadius: '8px', color: '#111827', fontSize: '12px' }}
                    formatter={(v) => fmt(v)}
                  />
                  <Legend wrapperStyle={{ color: '#94a3b8', fontSize: 11 }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Status table */}
      <div>
        <SectionHeader>Status Breakdown</SectionHeader>
        <div className="bg-surface-dyn rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-surface2-dyn text-muted-dyn text-xs uppercase">
                <th className="text-left px-4 py-3">Status</th>
                <th className="text-right px-4 py-3">Count</th>
                <th className="text-right px-4 py-3">% of total</th>
                <th className="text-right px-4 py-3">Amount</th>
                <th className="text-right px-4 py-3">% of total</th>
              </tr>
            </thead>
            <tbody>
              {status_distribution.map((s, i) => (
                <tr key={s.status} className={i % 2 === 0 ? 'bg-surface-dyn' : 'bg-surface-dyn'}>
                  <td className="px-4 py-3">
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium
                      ${s.status === 'paid' ? 'bg-emerald-50/40 text-emerald-700' :
                        s.status === 'overdue' ? 'bg-red-50/40 text-red-700' :
                        'bg-surface2-dyn text-accent-dyn'}`}>
                      {s.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right text-body-dyn">{s.count}</td>
                  <td className="px-4 py-3 text-right text-muted-dyn">{pct(s.count_pct)}</td>
                  <td className="px-4 py-3 text-right text-primary-dyn font-semibold">{fmt(s.total_amount)}</td>
                  <td className="px-4 py-3 text-right text-muted-dyn">{pct(s.amount_pct)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

// ── Tab: Recurring Obligations ────────────────────────────────────────────────
function RecurringTab({ data }) {
  const { expense_summary, recurring_obligations } = data
  const [sortKey, setSortKey] = useState('monthly_equivalent')

  const sorted = [...recurring_obligations].sort((a, b) => b[sortKey] - a[sortKey])

  const FREQ_LABELS = {
    weekly: 'Weekly', monthly: 'Monthly',
    quarterly: 'Quarterly', yearly: 'Yearly',
  }

  return (
    <div className="space-y-8">
      {/* KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <KpiCard label="Total Obligations" value={expense_summary.total_obligations} />
        <KpiCard label="Monthly Burden" value={fmt(expense_summary.recurring_monthly_burden)} sub="recurring only" />
        <KpiCard label="Largest" value={fmt(expense_summary.largest_obligation)} />
        <KpiCard label="Average" value={fmt(expense_summary.avg_obligation)} />
      </div>

      {/* Horizontal bar chart */}
      <div>
        <SectionHeader>Monthly Equivalent by Obligation</SectionHeader>
        <div className="bg-surface-dyn rounded-xl p-4">
          {recurring_obligations.length === 0 ? (
            <p className="text-subtle-dyn text-sm py-8 text-center">No recurring obligations yet</p>
          ) : (
            <ResponsiveContainer width="100%" height={Math.max(200, recurring_obligations.length * 40)}>
              <BarChart
                layout="vertical"
                data={recurring_obligations.slice(0, 10)}
                margin={{ top: 4, right: 16, left: 8, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="var(--fp-border)" horizontal={false} />
                <XAxis type="number" tick={{ fill: 'var(--fp-text-muted)', fontSize: 11 }} tickFormatter={(v) => `₹${(v/1000).toFixed(0)}k`} />
                <YAxis dataKey="name" type="category" tick={{ fill: 'var(--fp-text-muted)', fontSize: 11 }} width={110} />
                <Tooltip
                  contentStyle={{ background: '#fff', border: '1px solid #E5E7EB', borderRadius: '8px', color: '#111827', fontSize: '12px' }}
                  formatter={(v) => fmt(v)}
                />
                <Bar dataKey="monthly_equivalent" name="Monthly equiv." fill="#6366F1" radius={[0,4,4,0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Sortable table */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <SectionHeader>Recurring Obligations Detail</SectionHeader>
          <select
            value={sortKey}
            onChange={e => setSortKey(e.target.value)}
            className="bg-surface2-dyn text-body-dyn text-xs rounded-lg px-3 py-1.5 border border-border2-dyn"
          >
            <option value="monthly_equivalent">Sort: Monthly equiv.</option>
            <option value="amount">Sort: Amount</option>
          </select>
        </div>
        <div className="bg-surface-dyn rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-surface2-dyn text-muted-dyn text-xs uppercase">
                <th className="text-left px-4 py-3">Name</th>
                <th className="text-left px-4 py-3">Category</th>
                <th className="text-left px-4 py-3">Frequency</th>
                <th className="text-right px-4 py-3">Amount</th>
                <th className="text-right px-4 py-3">Monthly Equiv.</th>
                <th className="text-left px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((ob, i) => (
                <tr key={ob.id} className={i % 2 === 0 ? 'bg-surface-dyn' : 'bg-surface-dyn'}>
                  <td className="px-4 py-3 text-primary-dyn font-medium">{ob.name}</td>
                  <td className="px-4 py-3 text-muted-dyn">
                    {ob.category_icon} {ob.category_name || 'Uncategorized'}
                  </td>
                  <td className="px-4 py-3 text-muted-dyn">{FREQ_LABELS[ob.frequency] || ob.frequency}</td>
                  <td className="px-4 py-3 text-right text-primary-dyn">{fmt(ob.amount)}</td>
                  <td className="px-4 py-3 text-right text-accent-dyn font-semibold">{fmt(ob.monthly_equivalent)}</td>
                  <td className="px-4 py-3">
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium
                      ${ob.status === 'paid' ? 'bg-emerald-50/40 text-emerald-700' :
                        ob.status === 'overdue' ? 'bg-red-50/40 text-red-700' :
                        'bg-surface2-dyn text-accent-dyn'}`}>
                      {ob.status}
                    </span>
                  </td>
                </tr>
              ))}
              {sorted.length === 0 && (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-subtle-dyn">No recurring obligations</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

// ── Main Page ─────────────────────────────────────────────────────────────────
const TABS = [
  { id: 'spending',   label: '📊 Spending Analysis' },
  { id: 'payments',  label: '💳 Payment Analytics' },
  { id: 'recurring', label: '🔁 Recurring Obligations' },
]

export default function AnalyticsPage() {
  const [activeTab, setActiveTab] = useState('spending')
  const [data, setData]   = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  useEffect(() => {
    getAnalyticsOverview()
      .then(setData)
      .catch((err) => setError(err.response?.data?.detail || 'Failed to load analytics'))
      .finally(() => setLoading(false))
  }, [])

  return (
    <AppShell>

      <main className="max-w-7xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-primary-dyn">Analytics</h1>
          <p className="text-muted-dyn text-sm mt-1">
            Deep insights into your financial obligations and payment behaviour
          </p>
        </div>

        {loading && (
          <div className="flex items-center justify-center py-32">
            <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-indigo-400" />
          </div>
        )}

        {error && (
          <div className="bg-red-50 border border-red-200 text-red-600 rounded-xl px-5 py-4 text-sm">
            {error}
          </div>
        )}

        {data && !loading && (
          <>
            {/* Tabs */}
            <div className="flex gap-2 mb-6 border-b border-border-dyn pb-2 overflow-x-auto">
              {TABS.map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-4 py-2 rounded-t-lg text-sm font-medium whitespace-nowrap transition-colors
                    ${activeTab === tab.id
                      ? ' text-white'
                      : 'text-muted-dyn hover:text-primary-dyn hover:bg-surface-dyn'}`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Tab content */}
            {activeTab === 'spending'   && <SpendingTab  data={data} />}
            {activeTab === 'payments'  && <PaymentTab   data={data} />}
            {activeTab === 'recurring' && <RecurringTab data={data} />}
          </>
        )}
      </main>
    </AppShell>
  )
}
