/**
 * Phase 15 — AI Budget Planner
 *
 * Tabs:
 *  💰 Overview      — KPIs, category progress bars, alerts banner
 *  📋 Set Budget    — income / savings-goal / per-category limit form
 *  🧾 Track Spending — log & list spend entries for the current month
 *  🤖 AI Insights   — Gemini suggestions, projected EOM, quick-win tip
 *  📈 History       — 6-month bar chart of budget adherence
 */
import { useEffect, useState, useCallback } from 'react'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Cell,
} from 'recharts'
import AppShell from '../components/AppShell'
import {
  getBudgetProfile, saveBudgetProfile,
  getBudgetStatus, getSpends, logSpend, deleteSpend,
  getAISuggestions, getBudgetHistory,
} from '../api/budget'

// ── Constants ─────────────────────────────────────────────────────────────────
const DEFAULT_CATEGORIES = [
  'Housing', 'Food & Dining', 'Transportation', 'Utilities',
  'Healthcare', 'Education', 'Entertainment', 'Shopping',
  'Personal Care', 'Insurance', 'Savings / Investment', 'Miscellaneous',
]

const CATEGORY_ICONS = {
  'Housing': '🏠', 'Food & Dining': '🍽️', 'Transportation': '🚗',
  'Utilities': '💡', 'Healthcare': '🏥', 'Education': '🎓',
  'Entertainment': '🎬', 'Shopping': '🛍️', 'Personal Care': '💆',
  'Insurance': '🛡️', 'Savings / Investment': '📈', 'Miscellaneous': '📦',
}

const TABS = [
  { id: 'overview',  label: '💰 Overview' },
  { id: 'setup',     label: '📋 Set Budget' },
  { id: 'spending',  label: '🧾 Track Spending' },
  { id: 'ai',        label: '🤖 AI Insights' },
  { id: 'history',   label: '📈 History' },
]

const fmt = (n) => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })
const fmtD = (ds) => new Date(ds).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })

// ── Primitives ────────────────────────────────────────────────────────────────
function Card({ children, className = '' }) {
  return (
    <div className={`fp-card p-5 ${className}`}>
      {children}
    </div>
  )
}

function KpiCard({ label, value, sub, color, icon }) {
  return (
    <div className="fp-card-sm p-4">
      <div className="flex items-center gap-2 mb-1">
        {icon && <span className="text-lg">{icon}</span>}
        <span className="text-xs uppercase tracking-wider" style={{ color: 'var(--fp-text-subtle)' }}>
          {label}
        </span>
      </div>
      <div className="text-xl font-bold" style={{ color: color || 'var(--fp-accent)' }}>{value}</div>
      {sub && <div className="text-xs mt-0.5" style={{ color: 'var(--fp-text-muted)' }}>{sub}</div>}
    </div>
  )
}

function Spinner({ label = 'Loading…' }) {
  return (
    <div className="flex flex-col items-center justify-center py-20 gap-3">
      <div className="fp-spinner" />
      <p className="text-sm" style={{ color: 'var(--fp-text-muted)' }}>{label}</p>
    </div>
  )
}

// Alert is imported from shared — local override below
function AlertLocal({ type = 'warn', children }) {
  const styles = {
    warn:  { backgroundColor: 'var(--fp-warning-light)', borderColor: 'color-mix(in srgb, var(--fp-warning) 30%, transparent)', color: 'var(--fp-warning)' },
    error: { backgroundColor: 'var(--fp-danger-light)', borderColor: 'color-mix(in srgb, var(--fp-danger) 30%, transparent)', color: 'var(--fp-danger)' },
    info:  { backgroundColor: 'var(--fp-accent-light)', borderColor: 'var(--fp-accent)', color: 'var(--fp-accent-text)' },
    ok:    { backgroundColor: 'var(--fp-success-light)', borderColor: 'color-mix(in srgb, var(--fp-success) 30%, transparent)', color: 'var(--fp-success)' },
  }
  const cls = { warn: "alert-warn", error: "alert-error", info: "alert-accent", ok: "alert-success" }
  return <div className={`alert ${cls[type] || "alert-warn"}`}>{children}</div>
}

// Progress bar for a category
function CategoryBar({ cat }) {
  const pct    = Math.min(cat.pct_used, 100)
  const over   = cat.pct_used > 100
  const warn   = !over && cat.pct_used >= 80
  const color  = over ? '#ef4444' : warn ? '#f59e0b' : '#6366f1'
  const icon   = CATEGORY_ICONS[cat.category] || '📌'

  return (
    <div className="bg-surface-dyn border border-border-dyn rounded-xl p-4">
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <span className="text-base">{icon}</span>
          <span className="text-sm font-medium text-primary-dyn">{cat.category}</span>
          {over && <span className="text-xs bg-red-500/20 text-red-700 px-1.5 py-0.5 rounded">OVER</span>}
          {warn && !over && <span className="text-xs bg-yellow-500/20 text-yellow-700 px-1.5 py-0.5 rounded">ALERT</span>}
        </div>
        <div className="text-right">
          <span className="text-sm font-semibold" style={{ color }}>
            {fmt(cat.spent)}
          </span>
          {cat.limit > 0 && (
            <span className="text-xs text-subtle-dyn"> / {fmt(cat.limit)}</span>
          )}
        </div>
      </div>
      {cat.limit > 0 ? (
        <div className="h-2 bg-surface2-dyn rounded-full overflow-hidden">
          <div
            className="h-full rounded-full transition-all"
            style={{ width: `${Math.min(cat.pct_used, 100)}%`, backgroundColor: color }}
          />
        </div>
      ) : (
        <div className="text-xs text-subtle-dyn">No limit set — click "Set Budget" to add one</div>
      )}
      {cat.limit > 0 && (
        <div className="flex justify-between text-xs text-subtle-dyn mt-1">
          <span>{cat.pct_used.toFixed(0)}% used</span>
          <span>{fmt(cat.remaining)} left</span>
        </div>
      )}
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
// Tab: Overview
// ═══════════════════════════════════════════════════════════════════════════════
function OverviewTab({ status, onRefresh }) {
  if (!status) return <Spinner label="Loading budget status…" />

  const alerts = status.categories.filter(c => c.alert)
  const totalBudgetPct = status.total_budget > 0
    ? Math.round(status.total_spent / status.total_budget * 100)
    : 0

  return (
    <div className="space-y-6">
      {/* Alert banner */}
      {alerts.length > 0 && (
        <AlertLocal type="warn">
          <span className="font-semibold">⚠️ Budget Alerts ({alerts.length}): </span>
          {alerts.map(c => c.category).join(', ')} {alerts.length === 1 ? 'is' : 'are'} approaching or over the limit.
        </AlertLocal>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <KpiCard icon="💵" label="Monthly Income"
          value={fmt(status.monthly_income)} color="#22d3ee" />
        <KpiCard icon="🧾" label={`Total Spent (${status.month})`}
          value={fmt(status.total_spent)}
          sub={`${totalBudgetPct}% of budget`}
          color={totalBudgetPct > 100 ? '#ef4444' : totalBudgetPct > 80 ? '#f59e0b' : '#4ade80'} />
        <KpiCard icon="💰" label="Spendable Budget"
          value={fmt(status.total_budget)}
          sub={`After ${status.savings_goal_pct}% savings`}
          color="#6366F1" />
        <KpiCard icon="🏦" label="Savings Goal"
          value={fmt(status.savings_goal_amt)}
          sub={`${status.savings_goal_pct}% of income`}
          color="#a78bfa" />
      </div>

      {/* Overall bar */}
      <Card>
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-semibold text-sm">Overall Budget Usage</h3>
          <span className="text-xs text-muted-dyn">{status.month}</span>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex-1 h-4 bg-surface2-dyn rounded-full overflow-hidden">
            <div
              className="h-full rounded-full transition-all"
              style={{
                width: `${Math.min(totalBudgetPct, 100)}%`,
                backgroundColor: totalBudgetPct > 100 ? '#ef4444' : totalBudgetPct > 80 ? '#f59e0b' : '#6366F1',
              }}
            />
          </div>
          <span className="text-sm font-bold w-12 text-right"
            style={{ color: totalBudgetPct > 100 ? '#ef4444' : '#fff' }}>
            {totalBudgetPct}%
          </span>
        </div>
        <div className="flex justify-between text-xs text-subtle-dyn mt-2">
          <span>Spent: {fmt(status.total_spent)}</span>
          <span>Budget: {fmt(status.total_budget)}</span>
          <span>Remaining: {fmt(Math.max(status.total_budget - status.total_spent, 0))}</span>
        </div>
      </Card>

      {/* Category bars */}
      <div>
        <h3 className="font-semibold text-sm text-body-dyn mb-3">Category Breakdown</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {status.categories.map(cat => (
            <CategoryBar key={cat.category} cat={cat} />
          ))}
        </div>
      </div>

      {status.unallocated !== 0 && (
        <AlertLocal type={status.unallocated < 0 ? 'error' : 'info'}>
          {status.unallocated >= 0
            ? `ℹ️ You have ${fmt(status.unallocated)} in unallocated budget. Consider adding it to a category or savings.`
            : `⚠️ Your category limits (${fmt(status.total_limit)}) exceed your spendable budget (${fmt(status.total_budget)}) by ${fmt(-status.unallocated)}.`}
        </AlertLocal>
      )}
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
// Tab: Set Budget
// ═══════════════════════════════════════════════════════════════════════════════
function SetupTab({ profile, onSaved }) {
  const [income, setIncome]       = useState(profile?.monthly_income || '')
  const [savPct, setSavPct]       = useState(profile?.savings_goal_pct || 20)
  const [limits, setLimits]       = useState(() => {
    const base = {}
    DEFAULT_CATEGORIES.forEach(c => { base[c] = profile?.category_limits?.[c] || 0 })
    if (profile?.category_limits) {
      Object.keys(profile.category_limits).forEach(k => {
        if (!base[k]) base[k] = profile.category_limits[k]
      })
    }
    return base
  })
  const [saving, setSaving] = useState(false)
  const [err, setErr]       = useState('')
  const [ok, setOk]         = useState(false)

  const spendable   = Number(income) * (1 - savPct / 100)
  const totalLimits = Object.values(limits).reduce((a, v) => a + Number(v || 0), 0)
  const remaining   = spendable - totalLimits

  const handleSave = async () => {
    if (!income || Number(income) <= 0) { setErr('Please enter your monthly income.'); return }
    setSaving(true); setErr(''); setOk(false)
    try {
      await saveBudgetProfile({
        monthly_income:   Number(income),
        savings_goal_pct: Number(savPct),
        category_limits:  Object.fromEntries(Object.entries(limits).map(([k, v]) => [k, Number(v || 0)])),
      })
      setOk(true)
      onSaved()
    } catch (e) {
      setErr(e?.response?.data?.detail || 'Failed to save budget.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-6 max-w-2xl">
      <Card>
        <h3 className="font-semibold mb-4">Income & Savings Goal</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-muted-dyn mb-1">Monthly Income (₹)</label>
            <input
              type="number" value={income} onChange={e => setIncome(e.target.value)}
              placeholder="e.g. 80000"
              className="w-full input rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-indigo-500"
            />
          </div>
          <div>
            <label className="block text-xs text-muted-dyn mb-1">Savings Goal (%)</label>
            <div className="flex items-center gap-3">
              <input
                type="range" min="0" max="80" step="1" value={savPct}
                onChange={e => setSavPct(Number(e.target.value))}
                className="flex-1 accent-indigo-500"
              />
              <span className="text-sm font-bold text-accent-dyn w-12 text-right">{savPct}%</span>
            </div>
            <div className="text-xs text-subtle-dyn mt-1">
              = {fmt(Number(income) * savPct / 100)} / month saved
            </div>
          </div>
        </div>

        {income > 0 && (
          <div className="mt-4 bg-surface2-dyn rounded-xl p-3">
            <div className="flex justify-between text-sm">
              <span className="text-muted-dyn">Spendable budget:</span>
              <span className="font-semibold text-accent-dyn">{fmt(spendable)}</span>
            </div>
            <div className="flex justify-between text-sm mt-1">
              <span className="text-muted-dyn">Allocated to categories:</span>
              <span className={`font-semibold ${totalLimits > spendable ? 'text-red-700' : 'text-primary-dyn'}`}>
                {fmt(totalLimits)}
              </span>
            </div>
            <div className="flex justify-between text-sm mt-1">
              <span className="text-muted-dyn">Unallocated:</span>
              <span className={`font-semibold ${remaining < 0 ? 'text-red-700' : 'text-emerald-700'}`}>
                {fmt(remaining)}
              </span>
            </div>
          </div>
        )}
      </Card>

      <Card>
        <h3 className="font-semibold mb-4">Category Spending Limits</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {Object.entries(limits).map(([cat, val]) => (
            <div key={cat}>
              <label className="block text-xs text-muted-dyn mb-1">
                {CATEGORY_ICONS[cat] || '📌'} {cat}
              </label>
              <input
                type="number" value={val === 0 ? '' : val}
                placeholder="0 = no limit"
                onChange={e => setLimits(prev => ({ ...prev, [cat]: e.target.value }))}
                className="w-full input rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-indigo-500"
              />
            </div>
          ))}
        </div>
      </Card>

      {err && <AlertLocal type="error">{err}</AlertLocal>}
      {ok  && <AlertLocal type="ok">✅ Budget saved successfully!</AlertLocal>}

      <button
        onClick={handleSave} disabled={saving}
        className="btn-primary w-full   disabled:opacity-50 py-2.5 rounded-xl font-semibold transition-colors"
      >
        {saving ? 'Saving…' : '💾 Save Budget'}
      </button>
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
// Tab: Track Spending
// ═══════════════════════════════════════════════════════════════════════════════
function SpendingTab({ profile, onSpendLogged }) {
  const [spends,  setSpends]  = useState(null)
  const [loading, setLoading] = useState(true)
  const [form,    setForm]    = useState({ category: DEFAULT_CATEGORIES[0], description: '', amount: '', spend_date: new Date().toISOString().split('T')[0] })
  const [saving,  setSaving]  = useState(false)
  const [err,     setErr]     = useState('')

  const categories = profile?.category_limits
    ? Object.keys(profile.category_limits)
    : DEFAULT_CATEGORIES

  const load = useCallback(async () => {
    setLoading(true)
    try { setSpends(await getSpends()) } finally { setLoading(false) }
  }, [])

  useEffect(() => { load() }, [load])

  const handleLog = async () => {
    if (!form.amount || Number(form.amount) <= 0) { setErr('Enter a valid amount.'); return }
    setSaving(true); setErr('')
    try {
      await logSpend({ ...form, amount: Number(form.amount) })
      setForm(f => ({ ...f, amount: '', description: '' }))
      await load()
      onSpendLogged()
    } catch (e) {
      setErr(e?.response?.data?.detail || 'Failed to log spend.')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (id) => {
    if (!confirm('Delete this entry?')) return
    await deleteSpend(id)
    await load()
    onSpendLogged()
  }

  const total = (spends || []).reduce((s, e) => s + e.amount, 0)

  return (
    <div className="space-y-6">
      {/* Log form */}
      <Card>
        <h3 className="font-semibold mb-4">Log a Spend</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-muted-dyn mb-1">Category</label>
            <select
              value={form.category}
              onChange={e => setForm(f => ({ ...f, category: e.target.value }))}
              className="w-full input rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-indigo-500"
            >
              {categories.map(c => (
                <option key={c} value={c}>{CATEGORY_ICONS[c] || '📌'} {c}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-muted-dyn mb-1">Amount (₹)</label>
            <input
              type="number" value={form.amount} placeholder="e.g. 1200"
              onChange={e => setForm(f => ({ ...f, amount: e.target.value }))}
              className="w-full input rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-indigo-500"
            />
          </div>
          <div>
            <label className="block text-xs text-muted-dyn mb-1">Description (optional)</label>
            <input
              type="text" value={form.description} placeholder="e.g. Grocery run"
              onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
              className="w-full input rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-indigo-500"
            />
          </div>
          <div>
            <label className="block text-xs text-muted-dyn mb-1">Date</label>
            <input
              type="date" value={form.spend_date}
              onChange={e => setForm(f => ({ ...f, spend_date: e.target.value }))}
              className="w-full input rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-indigo-500"
            />
          </div>
        </div>
        {err && <AlertLocal type="error" className="mt-3">{err}</AlertLocal>}
        <button
          onClick={handleLog} disabled={saving}
          className="btn-primary mt-4 w-full   disabled:opacity-50 py-2.5 rounded-xl font-semibold transition-colors"
        >
          {saving ? 'Logging…' : '+ Log Spend'}
        </button>
      </Card>

      {/* Spend list */}
      <Card>
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-semibold">This Month's Spends</h3>
          {spends && (
            <span className="text-sm font-bold text-accent-dyn">{fmt(total)} total</span>
          )}
        </div>
        {loading
          ? <Spinner label="Loading spends…" />
          : !spends || spends.length === 0
            ? <p className="text-center text-subtle-dyn py-10">No spends logged this month yet.</p>
            : (
              <div className="space-y-2">
                {spends.map(s => (
                  <div key={s.id}
                    className="flex items-center justify-between bg-surface2-dyn rounded-xl px-4 py-3 gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="text-lg flex-shrink-0">{CATEGORY_ICONS[s.category] || '📌'}</span>
                      <div className="min-w-0">
                        <div className="text-sm font-medium truncate">{s.category}</div>
                        {s.description && (
                          <div className="text-xs text-subtle-dyn truncate">{s.description}</div>
                        )}
                        <div className="text-xs text-subtle-dyn">{fmtD(s.spend_date)}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 flex-shrink-0">
                      <span className="text-sm font-bold text-red-700">{fmt(s.amount)}</span>
                      <button
                        onClick={() => handleDelete(s.id)}
                        className="text-subtle-dyn hover:text-red-700 transition-colors text-xs px-2 py-1 rounded-lg hover:bg-red-50/20"
                        title="Delete"
                      >✕</button>
                    </div>
                  </div>
                ))}
              </div>
            )
        }
      </Card>
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
// Tab: AI Insights
// ═══════════════════════════════════════════════════════════════════════════════
function AITab() {
  const [data,    setData]    = useState(null)
  const [loading, setLoading] = useState(true)
  const [err,     setErr]     = useState('')

  useEffect(() => {
    setLoading(true)
    getAISuggestions()
      .then(d => { setData(d); setLoading(false) })
      .catch(e => { setErr(e?.response?.data?.detail || 'AI unavailable'); setLoading(false) })
  }, [])

  if (loading) return <Spinner label="Analysing your budget with Gemini AI…" />
  if (err)     return <AlertLocal type="error">{err}</AlertLocal>
  if (!data)   return null

  return (
    <div className="space-y-5">
      {/* Hard alerts */}
      {data.alerts?.length > 0 && (
        <div className="space-y-2">
          {data.alerts.map((a, i) => (
            <AlertLocal key={i} type={a.startsWith('🚨') ? 'error' : 'warn'}>{a}</AlertLocal>
          ))}
        </div>
      )}
      {data.alerts?.length === 0 && (
        <AlertLocal type="ok">✅ All categories are within budget — great discipline!</AlertLocal>
      )}

      {/* Insight paragraph */}
      <Card>
        <div className="flex items-center gap-2 mb-3">
          <span className="text-accent-dyn text-xl">🤖</span>
          <h3 className="font-semibold">AI Analysis</h3>
          <span className="text-xs text-subtle-dyn ml-auto">Powered by Gemini 2.0 Flash</span>
        </div>
        <p className="text-sm text-body-dyn leading-relaxed">{data.insights}</p>
      </Card>

      {/* Projected EOM + days */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <KpiCard icon="📅" label="Days Elapsed"
          value={data.days_elapsed} sub="this month" color="#22d3ee" />
        <KpiCard icon="⏳" label="Days Remaining"
          value={data.days_remaining} sub="to month-end" color="#a78bfa" />
        <KpiCard icon="📊" label="Projected EOM Spend"
          value={fmt(data.projected_eom)} color="#f59e0b" />
      </div>

      {/* Recommendations */}
      <Card>
        <h3 className="font-semibold mb-4">💡 AI Recommendations</h3>
        <ol className="space-y-3">
          {(data.recommendations || []).map((r, i) => (
            <li key={i} className="flex items-start gap-3 bg-surface2-dyn rounded-xl p-3">
              <span className="text-accent-dyn font-bold text-sm flex-shrink-0 mt-0.5">{i + 1}.</span>
              <span className="text-sm text-body-dyn leading-relaxed">{r}</span>
            </li>
          ))}
        </ol>
      </Card>

      {/* Quick win */}
      {data.quick_win && (
        <Card>
          <div className="flex items-start gap-3">
            <span className="text-2xl flex-shrink-0">⚡</span>
            <div>
              <h3 className="font-semibold mb-1">Quick Win for Today</h3>
              <p className="text-sm text-body-dyn">{data.quick_win}</p>
            </div>
          </div>
        </Card>
      )}
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
// Tab: History
// ═══════════════════════════════════════════════════════════════════════════════
function HistoryTab() {
  const [history, setHistory] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    getBudgetHistory(6).then(d => { setHistory(d); setLoading(false) })
  }, [])

  if (loading) return <Spinner label="Loading budget history…" />
  if (!history || history.length === 0) {
    return <p className="text-center text-subtle-dyn py-20">No history yet — start tracking to see trends.</p>
  }

  return (
    <div className="space-y-6">
      <Card>
        <h3 className="font-semibold mb-4">6-Month Budget vs Spending</h3>
        <ResponsiveContainer width="100%" height={300}>
          <BarChart data={history} barCategoryGap="20%">
            <CartesianGrid strokeDasharray="3 3" stroke="var(--fp-border)" />
            <XAxis dataKey="label" tick={{ fill: 'var(--fp-text-muted)', fontSize: 11 }} />
            <YAxis tick={{ fill: 'var(--fp-text-muted)', fontSize: 11 }}
              tickFormatter={v => `₹${(v / 1000).toFixed(0)}k`} />
            <Tooltip
              formatter={(v, n) => [fmt(v), n]}
              contentStyle={{ background: '#fff', border: '1px solid #E5E7EB', borderRadius: '8px', color: '#111827', fontSize: '12px' }}
              labelStyle={{ color: '#e2e8f0' }}
            />
            <Bar dataKey="budget" name="Budget" fill="#6366F1" radius={[4, 4, 0, 0]} />
            <Bar dataKey="spent"  name="Spent"  radius={[4, 4, 0, 0]}>
              {history.map((h, i) => (
                <Cell key={i} fill={h.within_budget ? '#4ade80' : '#ef4444'} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
        <div className="flex gap-4 mt-3 justify-center text-xs text-muted-dyn">
          <div className="flex items-center gap-1.5">
            <div className="w-3 h-3 rounded-sm" style={{ backgroundColor: "var(--fp-accent)" }} /> Budget
          </div>
          <div className="flex items-center gap-1.5">
            <div className="w-3 h-3 rounded-sm bg-emerald-500" /> Within Budget
          </div>
          <div className="flex items-center gap-1.5">
            <div className="w-3 h-3 rounded-sm bg-red-100" /> Over Budget
          </div>
        </div>
      </Card>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-xs text-subtle-dyn uppercase border-b border-border-dyn">
              <th className="text-left pb-2 pr-4">Month</th>
              <th className="text-right pb-2 pr-4">Budget</th>
              <th className="text-right pb-2 pr-4">Spent</th>
              <th className="text-right pb-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {history.map((h, i) => (
              <tr key={i} className="border-b border-border-dyn">
                <td className="py-2.5 pr-4 font-medium">{h.label}</td>
                <td className="py-2.5 pr-4 text-right text-accent-dyn">{fmt(h.budget)}</td>
                <td className="py-2.5 pr-4 text-right">{fmt(h.spent)}</td>
                <td className="py-2.5 text-right">
                  <span className={`text-xs px-2 py-0.5 rounded-full ${h.within_budget ? 'bg-emerald-50/30 text-emerald-700' : 'bg-red-50 text-red-700'}`}>
                    {h.within_budget ? '✓ On Track' : '✗ Over'}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
// Main Page
// ═══════════════════════════════════════════════════════════════════════════════
export default function BudgetPage() {
  const [activeTab, setActiveTab] = useState('overview')
  const [profile,   setProfile]   = useState(null)
  const [status,    setStatus]    = useState(null)
  const [loadingProfile, setLoadingProfile] = useState(true)

  const loadProfile = useCallback(async () => {
    try {
      const p = await getBudgetProfile()
      setProfile(p)
    } finally {
      setLoadingProfile(false)
    }
  }, [])

  const loadStatus = useCallback(async () => {
    try {
      const s = await getBudgetStatus()
      setStatus(s)
    } catch { /* ignore */ }
  }, [])

  useEffect(() => {
    loadProfile()
    loadStatus()
  }, [loadProfile, loadStatus])

  const handleSaved = () => {
    loadProfile()
    loadStatus()
    setActiveTab('overview')
  }

  const handleSpendLogged = () => {
    loadStatus()
  }

  return (
    <AppShell>

      <div className="fp-page mx-auto space-y-5" style={{ maxWidth: "1200px" }}>
        {/* Header */}
        <div className="mb-6">
          <h1 className="text-2xl font-bold">
            💰 AI Budget Planner
          </h1>
          <p className="text-muted-dyn text-sm mt-1">
            Set limits, track spending, and get personalised AI suggestions powered by Gemini.
          </p>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 fp-card rounded-xl p-1 mb-6 overflow-x-auto">
          {TABS.map(t => (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className={`flex-shrink-0 px-4 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                activeTab === t.id
                  ? ' text-white shadow'
                  : 'text-muted-dyn hover:text-primary-dyn'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Tab content */}
        {loadingProfile
          ? <Spinner label="Loading budget profile…" />
          : (
            <>
              {activeTab === 'overview'  && <OverviewTab status={status} onRefresh={loadStatus} />}
              {activeTab === 'setup'     && <SetupTab profile={profile} onSaved={handleSaved} />}
              {activeTab === 'spending'  && <SpendingTab profile={profile} onSpendLogged={handleSpendLogged} />}
              {activeTab === 'ai'        && <AITab />}
              {activeTab === 'history'   && <HistoryTab />}
            </>
          )
        }
      </div>
    </AppShell>
  )
}
