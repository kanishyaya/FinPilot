/**
 * Phase 12 — AI Debt Optimization Page
 *
 * Tabs:
 *  💳 My Debts     — CRUD list of debt accounts, add/edit form
 *  📊 Analysis     — Snowball vs Avalanche comparison, payoff timeline chart
 *  🤖 AI Insights  — Gemini-powered personalised advice + extra payment calculator
 */
import { useEffect, useState, useCallback } from 'react'
import {
  AreaChart, Area, BarChart, Bar,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend,
  ResponsiveContainer, ReferenceLine,
} from 'recharts'
import AppShell from '../components/AppShell'
import {
  getDebtAccounts, createDebtAccount, updateDebtAccount,
  deleteDebtAccount, getDebtAnalysis,
} from '../api/debt'

// ── Constants ─────────────────────────────────────────────────────────────────
const DEBT_TYPES = [
  { value: 'home_loan',      label: '🏠 Home Loan' },
  { value: 'car_loan',       label: '🚗 Car Loan' },
  { value: 'personal_loan',  label: '💰 Personal Loan' },
  { value: 'credit_card',    label: '💳 Credit Card' },
  { value: 'education_loan', label: '🎓 Education Loan' },
  { value: 'business_loan',  label: '🏢 Business Loan' },
  { value: 'emi',            label: '📱 EMI' },
  { value: 'other',          label: '📄 Other' },
]

const DEBT_ICONS = {
  home_loan: '🏠', car_loan: '🚗', personal_loan: '💰',
  credit_card: '💳', education_loan: '🎓', business_loan: '🏢',
  emi: '📱', other: '📄',
}

const TYPE_COLORS = {
  home_loan: '#6366F1', car_loan: '#22d3ee', personal_loan: '#f59e0b',
  credit_card: '#ef4444', education_loan: '#a78bfa', business_loan: '#10b981',
  emi: '#f97316', other: '#94a3b8',
}

const STRATEGY_COLORS = { Avalanche: '#6366F1', Snowball: '#10b981', 'Minimum Only': '#ef4444' }
const STRATEGY_ICONS  = { Avalanche: '❄️', Snowball: '⚡', 'Minimum Only': '🐌' }

// ── Helpers ───────────────────────────────────────────────────────────────────
const fmt  = (n) => '₹' + Number(n).toLocaleString('en-IN', { maximumFractionDigits: 0 })
const fmtD = (n) => n >= 0 ? `+${fmt(n)}` : `-${fmt(Math.abs(n))}`
const pct  = (n) => `${Number(n).toFixed(1)}%`

// ── Shared UI ─────────────────────────────────────────────────────────────────
function Card({ children, className = '' }) {
  return (
    <div className={`fp-card p-5 ${className}`}>
      {children}
    </div>
  )
}

function KpiCard({ label, value, sub, color = '#6366F1', icon }) {
  return (
    <div className="fp-card-sm p-4">
      <div className="flex items-center gap-2 mb-1">
        {icon && <span className="text-lg">{icon}</span>}
        <span className="text-xs text-subtle-dyn uppercase tracking-wider">{label}</span>
      </div>
      <div className="text-xl font-bold" style={{ color }}>{value}</div>
      {sub && <div className="text-xs text-subtle-dyn mt-0.5">{sub}</div>}
    </div>
  )
}

function Spinner() {
  return (
    <div className="flex flex-col items-center justify-center py-24 gap-3">
      <div className="fp-spinner" />
      <p className="text-muted-dyn text-sm">Computing debt optimization…</p>
    </div>
  )
}

// ── Debt Form ─────────────────────────────────────────────────────────────────
const EMPTY_FORM = {
  name: '', debt_type: 'personal_loan', outstanding_balance: '',
  original_principal: '', annual_interest_rate: '', minimum_monthly_payment: '',
  tenure_months: '', notes: '',
}

function DebtForm({ initial = EMPTY_FORM, onSave, onCancel, saving }) {
  const [form, setForm] = useState(initial)
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  function handleSubmit(e) {
    e.preventDefault()
    const payload = {
      name: form.name.trim(),
      debt_type: form.debt_type,
      outstanding_balance: parseFloat(form.outstanding_balance),
      original_principal: parseFloat(form.original_principal),
      annual_interest_rate: parseFloat(form.annual_interest_rate),
      minimum_monthly_payment: parseFloat(form.minimum_monthly_payment),
      tenure_months: form.tenure_months ? parseInt(form.tenure_months) : null,
      notes: form.notes || null,
    }
    onSave(payload)
  }

  const inputCls = `w-full bg-surface2-dyn border border-border2-dyn rounded-lg px-3 py-2.5 text-sm text-primary-dyn
    focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/40
    placeholder:text-subtle-dyn transition-colors`

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="text-xs text-muted-dyn mb-1 block">Debt Name *</label>
          <input className={inputCls} required value={form.name} onChange={set('name')}
            placeholder="e.g. HDFC Home Loan, SBI Car Loan" />
        </div>
        <div>
          <label className="text-xs text-muted-dyn mb-1 block">Debt Type *</label>
          <select className={inputCls} value={form.debt_type} onChange={set('debt_type')}>
            {DEBT_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
        </div>
        <div>
          <label className="text-xs text-muted-dyn mb-1 block">Outstanding Balance (₹) *</label>
          <input className={inputCls} type="number" required min="1" step="1"
            value={form.outstanding_balance} onChange={set('outstanding_balance')}
            placeholder="e.g. 1500000" />
        </div>
        <div>
          <label className="text-xs text-muted-dyn mb-1 block">Original Principal (₹) *</label>
          <input className={inputCls} type="number" required min="1" step="1"
            value={form.original_principal} onChange={set('original_principal')}
            placeholder="e.g. 2000000" />
        </div>
        <div>
          <label className="text-xs text-muted-dyn mb-1 block">Annual Interest Rate (%) *</label>
          <input className={inputCls} type="number" required min="0" max="100" step="0.1"
            value={form.annual_interest_rate} onChange={set('annual_interest_rate')}
            placeholder="e.g. 8.5" />
        </div>
        <div>
          <label className="text-xs text-muted-dyn mb-1 block">Min. Monthly Payment (₹) *</label>
          <input className={inputCls} type="number" required min="0" step="1"
            value={form.minimum_monthly_payment} onChange={set('minimum_monthly_payment')}
            placeholder="e.g. 18000" />
        </div>
        <div>
          <label className="text-xs text-muted-dyn mb-1 block">Remaining Tenure (months)</label>
          <input className={inputCls} type="number" min="1" step="1"
            value={form.tenure_months} onChange={set('tenure_months')}
            placeholder="e.g. 180" />
        </div>
        <div>
          <label className="text-xs text-muted-dyn mb-1 block">Notes</label>
          <input className={inputCls} value={form.notes} onChange={set('notes')}
            placeholder="Optional note" />
        </div>
      </div>

      <div className="flex gap-3 pt-2">
        <button type="submit" disabled={saving}
          className="btn-primary flex-1 py-2.5   disabled:opacity-50
                     rounded-xl text-sm font-semibold transition-colors flex items-center justify-center gap-2">
          {saving ? <><span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" /> Saving…</> : '💾 Save Debt'}
        </button>
        <button type="button" onClick={onCancel}
          className="px-5 py-2.5 bg-surface2-dyn hover:bg-border-dyn rounded-xl text-sm transition-colors">
          Cancel
        </button>
      </div>
    </form>
  )
}

// ── My Debts Tab ──────────────────────────────────────────────────────────────
function DebtsTab({ debts, onRefresh }) {
  const [showForm, setShowForm]   = useState(false)
  const [editing, setEditing]     = useState(null)
  const [saving, setSaving]       = useState(false)
  const [deleting, setDeleting]   = useState(null)
  const [formError, setFormError] = useState('')

  async function handleSave(payload) {
    setSaving(true); setFormError('')
    try {
      if (editing) await updateDebtAccount(editing.id, payload)
      else         await createDebtAccount(payload)
      setShowForm(false); setEditing(null)
      onRefresh()
    } catch (e) {
      setFormError(e?.response?.data?.detail || 'Failed to save')
    } finally { setSaving(false) }
  }

  async function handleDelete(id) {
    if (!window.confirm('Remove this debt account?')) return
    setDeleting(id)
    try { await deleteDebtAccount(id); onRefresh() }
    catch { alert('Failed to delete') }
    finally { setDeleting(null) }
  }

  const totalOutstanding = debts.reduce((s, d) => s + d.outstanding_balance, 0)
  const totalMin         = debts.reduce((s, d) => s + d.minimum_monthly_payment, 0)

  return (
    <div className="space-y-5">
      {/* Summary strip */}
      {debts.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <KpiCard label="Total Debt" value={fmt(totalOutstanding)} color="#ef4444" icon="💸" />
          <KpiCard label="Monthly Minimum" value={fmt(totalMin)} color="#f59e0b" icon="📅" />
          <KpiCard label="Accounts" value={debts.length} color="#6366F1" icon="📋" sub="active debts tracked" />
        </div>
      )}

      {/* Add button */}
      {!showForm && !editing && (
        <button onClick={() => setShowForm(true)}
          className="w-full py-3 border-2 border-dashed border-border2-dyn hover:border-indigo-500
                     rounded-xl text-muted-dyn hover:text-accent-dyn text-sm font-medium
                     transition-colors flex items-center justify-center gap-2">
          <span className="text-lg">+</span> Add Debt Account
        </button>
      )}

      {/* Add form */}
      {showForm && (
        <Card>
          <h3 className="text-sm font-semibold text-primary-dyn mb-4">➕ New Debt Account</h3>
          {formError && <p className="text-red-700 text-xs mb-3">{formError}</p>}
          <DebtForm onSave={handleSave} onCancel={() => setShowForm(false)} saving={saving} />
        </Card>
      )}

      {/* Debt cards */}
      {debts.length === 0 && !showForm ? (
        <div className="text-center py-16 text-subtle-dyn">
          <div className="text-5xl mb-3">💳</div>
          <p className="text-muted-dyn text-sm">No debt accounts yet.</p>
          <p className="text-subtle-dyn text-xs mt-1">Add your loans and credit cards to get started.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {debts.map((d) => {
            const repaid = d.original_principal - d.outstanding_balance
            const repaidPct = Math.min(100, (repaid / d.original_principal) * 100)
            const color = TYPE_COLORS[d.debt_type] || '#94a3b8'

            if (editing?.id === d.id) {
              return (
                <div key={d.id} className="md:col-span-2">
                  <Card>
                    <h3 className="text-sm font-semibold text-primary-dyn mb-4">✏️ Edit — {d.name}</h3>
                    {formError && <p className="text-red-700 text-xs mb-3">{formError}</p>}
                    <DebtForm
                      initial={{
                        name: d.name, debt_type: d.debt_type,
                        outstanding_balance: d.outstanding_balance,
                        original_principal: d.original_principal,
                        annual_interest_rate: d.annual_interest_rate,
                        minimum_monthly_payment: d.minimum_monthly_payment,
                        tenure_months: d.tenure_months || '',
                        notes: d.notes || '',
                      }}
                      onSave={handleSave}
                      onCancel={() => setEditing(null)}
                      saving={saving}
                    />
                  </Card>
                </div>
              )
            }

            return (
              <div key={d.id} className="fp-card p-5
                                          hover:border-border2-dyn transition-colors">
                {/* Header */}
                <div className="flex items-start justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <span className="text-2xl">{DEBT_ICONS[d.debt_type]}</span>
                    <div>
                      <h3 className="font-semibold text-primary-dyn text-sm leading-tight">{d.name}</h3>
                      <span className="text-xs px-2 py-0.5 rounded-full mt-0.5 inline-block"
                        style={{ background: `${color}20`, color }}>
                        {DEBT_TYPES.find(t => t.value === d.debt_type)?.label?.replace(/^.+ /, '') || d.debt_type}
                      </span>
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    <button onClick={() => setEditing(d)}
                      className="text-xs px-2.5 py-1.5 bg-surface2-dyn hover: rounded-lg transition-colors">
                      ✏️
                    </button>
                    <button onClick={() => handleDelete(d.id)} disabled={deleting === d.id}
                      className="text-xs px-2.5 py-1.5 bg-surface2-dyn hover:bg-red-600 rounded-lg transition-colors disabled:opacity-50">
                      🗑️
                    </button>
                  </div>
                </div>

                {/* Key numbers */}
                <div className="grid grid-cols-2 gap-3 mb-3">
                  <div>
                    <div className="text-xs text-subtle-dyn">Outstanding</div>
                    <div className="text-lg font-bold text-red-700">{fmt(d.outstanding_balance)}</div>
                  </div>
                  <div>
                    <div className="text-xs text-subtle-dyn">Interest Rate</div>
                    <div className="text-lg font-bold" style={{ color }}>{pct(d.annual_interest_rate)}</div>
                  </div>
                  <div>
                    <div className="text-xs text-subtle-dyn">Min. EMI</div>
                    <div className="text-sm font-semibold text-primary-dyn">{fmt(d.minimum_monthly_payment)}</div>
                  </div>
                  <div>
                    <div className="text-xs text-subtle-dyn">Tenure</div>
                    <div className="text-sm font-semibold text-primary-dyn">
                      {d.tenure_months ? `${d.tenure_months} months` : 'N/A'}
                    </div>
                  </div>
                </div>

                {/* Repayment progress bar */}
                <div>
                  <div className="flex justify-between text-xs text-subtle-dyn mb-1">
                    <span>Repaid: {fmt(repaid)}</span>
                    <span>{repaidPct.toFixed(0)}%</span>
                  </div>
                  <div className="h-2 bg-surface2-dyn rounded-full overflow-hidden">
                    <div className="fp-progress-bar transition-all duration-700"
                      style={{ width: `${repaidPct}%`, background: color }} />
                  </div>
                </div>

                {d.notes && (
                  <p className="text-xs text-subtle-dyn mt-2 italic">{d.notes}</p>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

// ── Analysis Tab ──────────────────────────────────────────────────────────────
function AnalysisTab({ analysis, extraMonthly, setExtraMonthly, onRerun, loading }) {
  if (!analysis) return null
  const { summary, strategies, recommended_strategy } = analysis

  const avalanche   = strategies.find(s => s.name === 'Avalanche')
  const snowball    = strategies.find(s => s.name === 'Snowball')
  const minOnly     = strategies.find(s => s.name === 'Minimum Only')

  // Chart data: merge timelines by month index
  const chartLength = Math.min(
    avalanche?.timeline?.length || 0,
    snowball?.timeline?.length  || 0,
    60,
  )
  const chartData = Array.from({ length: chartLength }, (_, i) => ({
    label: avalanche.timeline[i]?.label || `M${i + 1}`,
    Avalanche: avalanche.timeline[i]?.total_balance || 0,
    Snowball: snowball?.timeline[i]?.total_balance || 0,
    'Min Only': minOnly?.timeline[i]?.total_balance || avalanche.timeline[i]?.total_balance || 0,
  }))

  // Interest comparison bar data
  const interestData = strategies.map(s => ({
    name: s.name,
    interest: s.total_interest_paid,
    color: STRATEGY_COLORS[s.name],
  }))

  return (
    <div className="space-y-6">
      {/* Extra payment control */}
      <Card>
        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="flex-1">
            <label className="text-sm font-medium text-body-dyn block mb-1">
              💸 Extra Monthly Payment Above Minimums
            </label>
            <p className="text-xs text-subtle-dyn">
              How much extra can you pay beyond required minimums? This turbocharges both strategies.
            </p>
          </div>
          <div className="flex items-center gap-3 flex-shrink-0">
            <input
              type="range" min={0} max={50000} step={500}
              value={extraMonthly}
              onChange={(e) => setExtraMonthly(Number(e.target.value))}
              className="w-36 accent-indigo-500"
            />
            <span className="text-sm font-bold text-accent-dyn min-w-[90px] text-right">
              {fmt(extraMonthly)}/mo
            </span>
            <button onClick={onRerun} disabled={loading}
              className="btn-primary px-4 py-2   disabled:opacity-50
                         rounded-lg text-sm font-semibold transition-colors whitespace-nowrap">
              {loading ? '⏳' : '▶ Recalculate'}
            </button>
          </div>
        </div>
      </Card>

      {/* Strategy cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {strategies.map((s) => {
          const isRec = s.name === recommended_strategy
          const color = STRATEGY_COLORS[s.name]
          return (
            <div key={s.name}
              className="rounded-2xl p-5 border transition-all"
              style={{
                background: isRec ? `${color}12` : 'rgba(30,41,59,0.6)',
                borderColor: isRec ? `${color}50` : '#334155',
                boxShadow: isRec ? `0 0 0 1px ${color}30` : 'none',
              }}>
              <div className="flex items-center gap-2 mb-3">
                <span className="text-xl">{STRATEGY_ICONS[s.name]}</span>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-primary-dyn">{s.name}</span>
                    {isRec && (
                      <span className="text-xs px-2 py-0.5 rounded-full font-semibold"
                        style={{ background: `${color}30`, color }}>
                        ✓ Recommended
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <p className="text-xs text-subtle-dyn mb-4 leading-relaxed">{s.description}</p>

              <div className="space-y-2">
                <div className="flex justify-between text-sm">
                  <span className="text-subtle-dyn">Payoff by</span>
                  <span className="font-semibold text-primary-dyn">{s.payoff_date}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-subtle-dyn">Time to freedom</span>
                  <span className="font-semibold" style={{ color }}>{s.payoff_months} months</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-subtle-dyn">Total interest</span>
                  <span className="font-semibold text-red-700">{fmt(s.total_interest_paid)}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-subtle-dyn">Monthly payment</span>
                  <span className="font-semibold text-primary-dyn">{fmt(s.monthly_payment)}</span>
                </div>
                {s.interest_savings_vs_minimum > 0 && (
                  <div className="mt-3 pt-3 border-t border-border-dyn">
                    <div className="flex justify-between text-sm">
                      <span className="text-emerald-700 font-medium">Interest saved</span>
                      <span className="font-bold text-emerald-700">{fmt(s.interest_savings_vs_minimum)}</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-emerald-700 font-medium">Months saved</span>
                      <span className="font-bold text-emerald-700">{s.months_saved_vs_minimum} mo</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Payoff order */}
              {s.order?.length > 0 && (
                <div className="mt-4">
                  <div className="text-xs text-subtle-dyn mb-1">Payoff order:</div>
                  <div className="flex flex-wrap gap-1">
                    {s.order.map((name, i) => (
                      <span key={name}
                        className="text-xs px-2 py-0.5 rounded-full bg-surface2-dyn text-body-dyn">
                        {i + 1}. {name}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* Payoff timeline chart */}
      <Card>
        <h3 className="text-sm font-semibold text-body-dyn mb-4">📉 Debt Balance Over Time</h3>
        <ResponsiveContainer width="100%" height={280}>
          <AreaChart data={chartData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
            <defs>
              {Object.entries(STRATEGY_COLORS).map(([name, color]) => (
                <linearGradient key={name} id={`grad_${name.replace(' ', '')}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%"  stopColor={color} stopOpacity={0.25} />
                  <stop offset="95%" stopColor={color} stopOpacity={0} />
                </linearGradient>
              ))}
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--fp-border)" />
            <XAxis dataKey="label" tick={{ fill: '#64748b', fontSize: 10 }}
              interval={Math.floor(chartData.length / 6)} />
            <YAxis tick={{ fill: '#64748b', fontSize: 10 }}
              tickFormatter={(v) => `₹${(v / 100000).toFixed(0)}L`} />
            <Tooltip
              contentStyle={{ background: '#fff', border: '1px solid #E5E7EB', borderRadius: '8px', color: '#111827', fontSize: '12px' }}
              labelStyle={{ color: '#e2e8f0', fontSize: 12 }}
              formatter={(v, name) => [fmt(v), name]}
            />
            <Legend wrapperStyle={{ fontSize: 12, color: '#94a3b8' }} />
            <ReferenceLine y={0} stroke="var(--fp-border)" strokeDasharray="4 2" />
            {Object.entries(STRATEGY_COLORS).map(([name, color]) => (
              <Area key={name} type="monotone" dataKey={name} name={name}
                stroke={color} fill={`url(#grad_${name.replace(' ', '')})`}
                strokeWidth={name === recommended_strategy ? 2.5 : 1.5}
                strokeDasharray={name === 'Minimum Only' ? '5 3' : undefined}
                dot={false} />
            ))}
          </AreaChart>
        </ResponsiveContainer>
      </Card>

      {/* Interest comparison bar chart */}
      <Card>
        <h3 className="text-sm font-semibold text-body-dyn mb-4">💰 Total Interest Comparison</h3>
        <ResponsiveContainer width="100%" height={160}>
          <BarChart data={interestData} layout="vertical" margin={{ left: 20, right: 30 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--fp-border)" horizontal={false} />
            <XAxis type="number" tick={{ fill: '#64748b', fontSize: 10 }}
              tickFormatter={(v) => `₹${(v / 100000).toFixed(1)}L`} />
            <YAxis type="category" dataKey="name" tick={{ fill: 'var(--fp-text-muted)', fontSize: 11 }} width={90} />
            <Tooltip
              contentStyle={{ background: '#fff', border: '1px solid #E5E7EB', borderRadius: '8px', color: '#111827', fontSize: '12px' }}
              formatter={(v) => [fmt(v), 'Total Interest']}
            />
            <Bar dataKey="interest" radius={[0, 6, 6, 0]}>
              {interestData.map((entry, i) => (
                <rect key={i} fill={entry.color} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
        {/* Manual legend since cell colors need custom rendering */}
        <div className="flex gap-4 mt-3 justify-center">
          {interestData.map(e => (
            <div key={e.name} className="flex items-center gap-1.5 text-xs text-muted-dyn">
              <span className="w-3 h-3 rounded-sm" style={{ background: e.color }} />
              {e.name}: {fmt(e.interest)}
            </div>
          ))}
        </div>
      </Card>
    </div>
  )
}

// ── AI Insights Tab ───────────────────────────────────────────────────────────
function InsightsTab({ analysis }) {
  if (!analysis) return null
  const { ai_insights, ai_recommendations, extra_payment_suggestions, summary, recommended_strategy } = analysis

  const REC_ICONS = ['🎯', '⚡', '🛡️', '💡', '📈']

  return (
    <div className="space-y-6">
      {/* Gemini insights paragraph */}
      <div className="bg-gradient-to-br from-indigo-50/60 to-white/60 border border-indigo-200/40 rounded-2xl p-6">
        <div className="flex items-center gap-2 mb-4">
          <span className="text-2xl">✨</span>
          <h2 className="font-semibold text-primary-dyn text-base">Gemini AI Debt Analysis</h2>
          <span className="text-xs /60 text-accent-dyn px-2 py-0.5 rounded-full border border-indigo-300/50">
            Powered by Gemini 2.0 Flash
          </span>
        </div>
        <div className="bg-surface-dyn rounded-xl p-4 mb-5">
          <p className="text-sm text-primary-dyn leading-relaxed">{ai_insights}</p>
        </div>

        <h3 className="text-xs text-subtle-dyn uppercase tracking-wider font-semibold mb-3">
          Personalised Recommendations
        </h3>
        <div className="space-y-3">
          {ai_recommendations.map((r, i) => (
            <div key={i}
              className="flex gap-3 items-start bg-surface-dyn border border-indigo-200/30
                         rounded-xl p-4 hover:border-indigo-300/50 transition-colors">
              <span className="text-xl flex-shrink-0 mt-0.5">{REC_ICONS[i] || '💡'}</span>
              <p className="text-sm text-primary-dyn leading-relaxed">{r}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Extra payment impact table */}
      <Card>
        <h3 className="text-sm font-semibold text-body-dyn mb-1 flex items-center gap-2">
          <span>🧮</span> Extra Payment Impact Calculator
        </h3>
        <p className="text-xs text-subtle-dyn mb-4">
          See how paying even a little more each month dramatically reduces total interest.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border-dyn">
                <th className="text-left pb-3 text-xs text-subtle-dyn font-semibold uppercase tracking-wider">Extra/Month</th>
                <th className="text-right pb-3 text-xs text-subtle-dyn font-semibold uppercase tracking-wider">Payoff Time</th>
                <th className="text-right pb-3 text-xs text-subtle-dyn font-semibold uppercase tracking-wider">Total Interest</th>
                <th className="text-right pb-3 text-xs text-subtle-dyn font-semibold uppercase tracking-wider">Interest Saved</th>
                <th className="text-right pb-3 text-xs text-subtle-dyn font-semibold uppercase tracking-wider">Months Saved</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {/* Baseline row */}
              <tr className="text-subtle-dyn">
                <td className="py-3">₹0 (minimum only)</td>
                <td className="py-3 text-right">{analysis.strategies.find(s=>s.name==='Minimum Only')?.payoff_months} mo</td>
                <td className="py-3 text-right text-red-700">{fmt(summary.total_interest_if_minimum_only)}</td>
                <td className="py-3 text-right">—</td>
                <td className="py-3 text-right">—</td>
              </tr>
              {extra_payment_suggestions.map((s) => (
                <tr key={s.extra_amount} className="hover:bg-surface-dyn transition-colors">
                  <td className="py-3 text-accent-dyn font-semibold">{s.label}</td>
                  <td className="py-3 text-right text-primary-dyn">{s.payoff_months} mo</td>
                  <td className="py-3 text-right text-primary-dyn">{fmt(s.total_interest)}</td>
                  <td className="py-3 text-right text-emerald-700 font-semibold">
                    {s.interest_saved > 0 ? `+${fmt(s.interest_saved)} saved` : '—'}
                  </td>
                  <td className="py-3 text-right text-emerald-700 font-semibold">
                    {s.months_saved > 0 ? `${s.months_saved} faster` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Recommended strategy highlight */}
      <div className="bg-emerald-950/40 border border-emerald-800/40 rounded-2xl p-5 flex items-start gap-4">
        <span className="text-3xl flex-shrink-0">🏆</span>
        <div>
          <h3 className="font-bold text-emerald-700 text-sm mb-1">
            Recommended: {recommended_strategy} Method
          </h3>
          <p className="text-sm text-body-dyn leading-relaxed">
            {recommended_strategy === 'Avalanche'
              ? 'Target your highest-interest debt first. This saves the most money over time and is the mathematically superior approach for reducing total cost.'
              : 'Target your smallest balance first. Each debt you clear builds momentum and motivation, making you more likely to stay on track until you\'re debt-free.'}
          </p>
          <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
            {(() => {
              const s = analysis.strategies.find(st => st.name === recommended_strategy)
              return s ? (
                <>
                  <div><span className="text-subtle-dyn">Debt-free by:</span> <span className="text-primary-dyn font-semibold">{s.payoff_date}</span></div>
                  <div><span className="text-subtle-dyn">Interest saved:</span> <span className="text-emerald-700 font-semibold">{fmt(s.interest_savings_vs_minimum)}</span></div>
                </>
              ) : null
            })()}
          </div>
        </div>
      </div>
    </div>
  )
}

// ── Main Page ─────────────────────────────────────────────────────────────────
const TABS = [
  { id: 'debts',    label: '💳 My Debts' },
  { id: 'analysis', label: '📊 Strategy Analysis' },
  { id: 'insights', label: '🤖 AI Insights' },
]

export default function DebtPage() {
  const [activeTab, setActiveTab]       = useState('debts')
  const [debts, setDebts]               = useState([])
  const [analysis, setAnalysis]         = useState(null)
  const [extraMonthly, setExtraMonthly] = useState(0)
  const [loadingDebts, setLoadingDebts] = useState(true)
  const [loadingAnalysis, setLoadingAnalysis] = useState(false)
  const [analysisError, setAnalysisError]     = useState('')
  const [debtsError, setDebtsError]           = useState('')

  const fetchDebts = useCallback(async () => {
    setLoadingDebts(true); setDebtsError('')
    try { setDebts(await getDebtAccounts()) }
    catch (e) { setDebtsError(e?.response?.data?.detail || 'Failed to load debts') }
    finally { setLoadingDebts(false) }
  }, [])

  const fetchAnalysis = useCallback(async (extra = extraMonthly) => {
    setLoadingAnalysis(true); setAnalysisError('')
    try { setAnalysis(await getDebtAnalysis(extra)) }
    catch (e) { setAnalysisError(e?.response?.data?.detail || 'No debt accounts — add debts first.') }
    finally { setLoadingAnalysis(false) }
  }, [extraMonthly])

  useEffect(() => { fetchDebts() }, [fetchDebts])

  // Auto-load analysis when switching to those tabs
  useEffect(() => {
    if ((activeTab === 'analysis' || activeTab === 'insights') && !analysis && debts.length > 0) {
      fetchAnalysis()
    }
  }, [activeTab, debts.length])

  const handleRefreshDebts = async () => {
    await fetchDebts()
    setAnalysis(null)   // invalidate analysis so it reloads with fresh data
  }

  return (
    <AppShell>

      <div className="fp-page mx-auto space-y-5" style={{ maxWidth: "1100px" }}>
        {/* Page header */}
        <div className="mb-7">
          <h1 className="text-2xl font-bold text-primary-dyn flex items-center gap-2">
            <span>💸</span> AI Debt Optimization
          </h1>
          <p className="text-muted-dyn text-sm mt-1">
            Track all your debts, compare repayment strategies, and get Gemini-powered personalised advice
          </p>
        </div>

        {/* Tabs */}
        <div className="flex gap-2 mb-6 border-b border-border-dyn pb-0 overflow-x-auto">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-2.5 text-sm font-medium whitespace-nowrap transition-all border-b-2 -mb-px
                ${activeTab === tab.id
                  ? 'border-indigo-500 text-primary-dyn'
                  : 'border-transparent text-muted-dyn hover:text-primary-dyn hover:border-border2-dyn'}`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Tab content */}
        {activeTab === 'debts' && (
          <>
            {loadingDebts ? <Spinner /> : debtsError
              ? <div className="bg-red-50 border border-red-200/60 text-red-600 rounded-xl p-4 text-sm">{debtsError}</div>
              : <DebtsTab debts={debts} onRefresh={handleRefreshDebts} />}
          </>
        )}

        {activeTab === 'analysis' && (
          <>
            {loadingAnalysis && <Spinner />}
            {analysisError && !loadingAnalysis && (
              <div className="bg-amber-50/25 border border-amber-200/50 text-amber-600 rounded-xl p-5 text-sm text-center">
                <div className="text-3xl mb-2">⚠️</div>
                <p>{analysisError}</p>
                <button onClick={() => setActiveTab('debts')}
                  className="mt-3 text-accent-dyn hover:text-accent-dyn underline text-sm">
                  Add debts first →
                </button>
              </div>
            )}
            {analysis && !loadingAnalysis && (
              <AnalysisTab
                analysis={analysis}
                extraMonthly={extraMonthly}
                setExtraMonthly={setExtraMonthly}
                onRerun={() => fetchAnalysis(extraMonthly)}
                loading={loadingAnalysis}
              />
            )}
          </>
        )}

        {activeTab === 'insights' && (
          <>
            {loadingAnalysis && <Spinner />}
            {analysisError && !loadingAnalysis && (
              <div className="bg-amber-50/25 border border-amber-200/50 text-amber-600 rounded-xl p-5 text-sm text-center">
                <div className="text-3xl mb-2">⚠️</div>
                <p>{analysisError}</p>
                <button onClick={() => setActiveTab('debts')}
                  className="mt-3 text-accent-dyn hover:text-accent-dyn underline text-sm">
                  Add debts first →
                </button>
              </div>
            )}
            {analysis && !loadingAnalysis && <InsightsTab analysis={analysis} />}
          </>
        )}
      </div>
    </AppShell>
  )
}
