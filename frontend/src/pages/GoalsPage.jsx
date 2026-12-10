/**
 * Phase 13 — Financial Goal Manager Page
 *
 * Tabs:
 *  🎯 My Goals     — CRUD list of goals, progress rings, add/edit form
 *  📊 Progress     — Visual progress charts, timeline, projections
 *  🤖 AI Plan      — Gemini-powered savings plan and recommendations
 */
import { useEffect, useState, useCallback } from 'react'
import { RadialBarChart, RadialBar, ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from 'recharts'
import AppShell from '../components/AppShell'
import { getGoals, createGoal, updateGoal, deleteGoal, depositToGoal, getSavingsPlan } from '../api/goals'

// ── Constants ──────────────────────────────────────────────────────────────
const GOAL_CATEGORIES = [
  { value: 'car',        label: '🚗 Buy a Car' },
  { value: 'house',      label: '🏠 Buy a House' },
  { value: 'emergency',  label: '🛡️ Emergency Fund' },
  { value: 'investment', label: '📈 Investments' },
  { value: 'education',  label: '🎓 Education' },
  { value: 'travel',     label: '✈️ Travel' },
  { value: 'wedding',    label: '💍 Wedding' },
  { value: 'retirement', label: '🏖️ Retirement' },
  { value: 'business',   label: '🏢 Business' },
  { value: 'other',      label: '📄 Other' },
]

const CATEGORY_ICONS = {
  car: '🚗', house: '🏠', emergency: '🛡️', investment: '📈',
  education: '🎓', travel: '✈️', wedding: '💍', retirement: '🏖️',
  business: '🏢', other: '📄',
}

const CATEGORY_COLORS = {
  car: '#22d3ee', house: '#6366F1', emergency: '#f59e0b', investment: '#10b981',
  education: '#a78bfa', travel: '#f97316', wedding: '#ec4899', retirement: '#14b8a6',
  business: '#3b82f6', other: '#94a3b8',
}

const PRIORITY_LABELS = { 1: 'High', 2: 'Medium', 3: 'Low' }
const PRIORITY_COLORS = { 1: '#ef4444', 2: '#f59e0b', 3: '#22d3ee' }
const STATUS_COLORS = { active: '#6366F1', completed: '#10b981', paused: '#94a3b8' }

const fmt = (n) => '₹' + Number(n).toLocaleString('en-IN', { maximumFractionDigits: 0 })

// ── UI Primitives ─────────────────────────────────────────────────────────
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

function Spinner({ label = 'Loading…' }) {
  return (
    <div className="flex flex-col items-center justify-center py-20 gap-3">
      <div className="fp-spinner" />
      <p className="text-muted-dyn text-sm">{label}</p>
    </div>
  )
}

// ── Progress Ring ─────────────────────────────────────────────────────────
function ProgressRing({ pct, color, size = 80, stroke = 8 }) {
  const r = (size - stroke) / 2
  const circ = 2 * Math.PI * r
  const dash = (pct / 100) * circ
  return (
    <svg width={size} height={size} className="rotate-[-90deg]">
      <circle cx={size/2} cy={size/2} r={r} fill="none" stroke="var(--fp-border)" strokeWidth={stroke} />
      <circle cx={size/2} cy={size/2} r={r} fill="none" stroke={color} strokeWidth={stroke}
        strokeDasharray={`${dash} ${circ}`} strokeLinecap="round"
        style={{ transition: 'stroke-dasharray 0.6s ease' }} />
    </svg>
  )
}

// ── Empty State ───────────────────────────────────────────────────────────
function EmptyGoals({ onAdd }) {
  return (
    <div className="flex flex-col items-center justify-center py-20 gap-4 text-center">
      <div className="text-6xl">🎯</div>
      <div>
        <p className="text-body-dyn text-lg font-semibold">No goals yet</p>
        <p className="text-subtle-dyn text-sm mt-1">Create your first financial goal to start tracking your progress.</p>
      </div>
      <button onClick={onAdd}
        className="btn-primary px-5 py-2.5   rounded-xl text-sm font-medium transition-colors">
        + Add First Goal
      </button>
    </div>
  )
}

// ── Goal Form ─────────────────────────────────────────────────────────────
const EMPTY_FORM = {
  name: '', category: 'other', description: '',
  target_amount: '', current_savings: '', monthly_contribution: '',
  target_date: '', priority: 2, notes: '',
}

function GoalForm({ initial = EMPTY_FORM, onSave, onCancel, saving }) {
  const [form, setForm] = useState({ ...EMPTY_FORM, ...initial })
  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }))

  function handleSubmit(e) {
    e.preventDefault()
    const payload = {
      name: form.name.trim(),
      category: form.category,
      description: form.description.trim() || null,
      target_amount: parseFloat(form.target_amount),
      current_savings: parseFloat(form.current_savings || 0),
      monthly_contribution: parseFloat(form.monthly_contribution || 0),
      target_date: form.target_date || null,
      priority: parseInt(form.priority),
      notes: form.notes.trim() || null,
    }
    if (!payload.name || isNaN(payload.target_amount) || payload.target_amount <= 0) {
      alert('Goal name and a valid target amount are required.')
      return
    }
    onSave(payload)
  }

  const inp = "w-full bg-surface2-dyn border border-border2-dyn rounded-lg px-3 py-2 text-sm text-primary-dyn focus:outline-none focus:border-indigo-500"
  const lbl = "text-xs text-muted-dyn mb-1 block"

  return (
    <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {/* Name */}
      <div className="md:col-span-2">
        <label className={lbl}>Goal Name *</label>
        <input className={inp} value={form.name} onChange={set('name')} placeholder="e.g. Buy a Honda City" required />
      </div>

      {/* Category */}
      <div>
        <label className={lbl}>Category</label>
        <select className={inp} value={form.category} onChange={set('category')}>
          {GOAL_CATEGORIES.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select>
      </div>

      {/* Priority */}
      <div>
        <label className={lbl}>Priority</label>
        <select className={inp} value={form.priority} onChange={set('priority')}>
          <option value={1}>🔴 High</option>
          <option value={2}>🟡 Medium</option>
          <option value={3}>🔵 Low</option>
        </select>
      </div>

      {/* Target Amount */}
      <div>
        <label className={lbl}>Target Amount (₹) *</label>
        <input type="number" min="1" step="0.01" className={inp} value={form.target_amount}
          onChange={set('target_amount')} placeholder="1500000" required />
      </div>

      {/* Current Savings */}
      <div>
        <label className={lbl}>Current Savings (₹)</label>
        <input type="number" min="0" step="0.01" className={inp} value={form.current_savings}
          onChange={set('current_savings')} placeholder="0" />
      </div>

      {/* Monthly Contribution */}
      <div>
        <label className={lbl}>Monthly Contribution (₹)</label>
        <input type="number" min="0" step="0.01" className={inp} value={form.monthly_contribution}
          onChange={set('monthly_contribution')} placeholder="10000" />
      </div>

      {/* Target Date */}
      <div>
        <label className={lbl}>Target Date</label>
        <input type="date" className={inp} value={form.target_date} onChange={set('target_date')}
          min={new Date().toISOString().split('T')[0]} />
      </div>

      {/* Description */}
      <div className="md:col-span-2">
        <label className={lbl}>Description</label>
        <input className={inp} value={form.description} onChange={set('description')}
          placeholder="Brief description of this goal…" />
      </div>

      {/* Notes */}
      <div className="md:col-span-2">
        <label className={lbl}>Notes</label>
        <textarea className={inp + ' resize-none'} rows={2} value={form.notes} onChange={set('notes')}
          placeholder="Any extra notes…" />
      </div>

      {/* Buttons */}
      <div className="md:col-span-2 flex gap-3 justify-end pt-2">
        <button type="button" onClick={onCancel} className="px-4 py-2 rounded-lg bg-surface2-dyn hover:bg-border-dyn text-sm transition-colors">
          Cancel
        </button>
        <button type="submit" disabled={saving}
          className="btn-primary px-5 py-2 rounded-lg   text-sm font-medium transition-colors disabled:opacity-50">
          {saving ? 'Saving…' : 'Save Goal'}
        </button>
      </div>
    </form>
  )
}

// ── Deposit Modal ─────────────────────────────────────────────────────────
function DepositModal({ goal, onDeposit, onClose }) {
  const [amount, setAmount] = useState('')
  const remaining = goal.target_amount - goal.current_savings
  const quickAmounts = [1000, 5000, 10000, 25000].filter(a => a <= remaining)

  function handleSubmit(e) {
    e.preventDefault()
    const val = parseFloat(amount)
    if (!val || val <= 0) { alert('Enter a valid amount'); return }
    onDeposit(goal.id, val)
  }

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="fp-card rounded-2xl p-6 w-full max-w-sm">
        <h3 className="text-lg font-semibold mb-1">Add Savings</h3>
        <p className="text-muted-dyn text-sm mb-4">Goal: <span className="text-primary-dyn">{goal.name}</span></p>

        <div className="bg-surface2-dyn rounded-xl p-3 mb-4 text-sm">
          <div className="flex justify-between text-muted-dyn">
            <span>Remaining</span>
            <span className="text-primary-dyn font-medium">{fmt(remaining)}</span>
          </div>
          <div className="mt-1.5 h-2 bg-surface2-dyn rounded-full overflow-hidden">
            <div className="fp-progress-bar" style={{ backgroundColor: "var(--fp-accent)" }} style={{ width: `${goal.progress_pct}%` }} />
          </div>
          <div className="text-right text-xs text-subtle-dyn mt-1">{goal.progress_pct.toFixed(1)}% complete</div>
        </div>

        {quickAmounts.length > 0 && (
          <div className="flex flex-wrap gap-2 mb-3">
            {quickAmounts.map(a => (
              <button key={a} onClick={() => setAmount(String(a))}
                className="px-3 py-1 rounded-lg bg-surface2-dyn hover:bg-border-dyn text-xs transition-colors">
                {fmt(a)}
              </button>
            ))}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <input type="number" min="1" step="0.01" value={amount} onChange={e => setAmount(e.target.value)}
            placeholder="Enter amount (₹)" required
            className="bg-surface2-dyn border border-border2-dyn rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-indigo-500" />
          <div className="flex gap-3">
            <button type="button" onClick={onClose}
              className="flex-1 py-2 rounded-lg bg-surface2-dyn hover:bg-border-dyn text-sm transition-colors">Cancel</button>
            <button type="submit"
              className="btn-primary flex-1 py-2 rounded-lg   text-sm font-medium transition-colors">Add</button>
          </div>
        </form>
      </div>
    </div>
  )
}

// ── Goal Card ─────────────────────────────────────────────────────────────
function GoalCard({ goal, onEdit, onDelete, onDeposit }) {
  const color = CATEGORY_COLORS[goal.category] || '#6366F1'
  const icon = CATEGORY_ICONS[goal.category] || '📄'
  const remaining = goal.target_amount - goal.current_savings

  return (
    <div className="fp-card p-5 flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-xl flex items-center justify-center text-2xl flex-shrink-0"
            style={{ background: color + '22' }}>
            {icon}
          </div>
          <div className="min-w-0">
            <h3 className="font-semibold text-primary-dyn truncate">{goal.name}</h3>
            <div className="flex items-center gap-2 mt-0.5">
              <span className="text-xs px-2 py-0.5 rounded-full" style={{ background: PRIORITY_COLORS[goal.priority] + '22', color: PRIORITY_COLORS[goal.priority] }}>
                {PRIORITY_LABELS[goal.priority]}
              </span>
              <span className="text-xs px-2 py-0.5 rounded-full" style={{ background: STATUS_COLORS[goal.status] + '22', color: STATUS_COLORS[goal.status] }}>
                {goal.status}
              </span>
              {!goal.on_track && goal.status === 'active' && (
                <span className="text-xs text-amber-700">⚠️ Behind</span>
              )}
            </div>
          </div>
        </div>

        {/* Progress Ring */}
        <div className="relative flex-shrink-0">
          <ProgressRing pct={goal.progress_pct} color={color} size={64} stroke={6} />
          <div className="absolute inset-0 flex items-center justify-center">
            <span className="text-xs font-bold" style={{ color }}>{Math.round(goal.progress_pct)}%</span>
          </div>
        </div>
      </div>

      {/* Amounts */}
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="bg-surface2-dyn rounded-lg p-2">
          <div className="text-xs text-subtle-dyn">Target</div>
          <div className="text-sm font-semibold text-primary-dyn">{fmt(goal.target_amount)}</div>
        </div>
        <div className="bg-surface2-dyn rounded-lg p-2">
          <div className="text-xs text-subtle-dyn">Saved</div>
          <div className="text-sm font-semibold" style={{ color }}>{fmt(goal.current_savings)}</div>
        </div>
        <div className="bg-surface2-dyn rounded-lg p-2">
          <div className="text-xs text-subtle-dyn">Remaining</div>
          <div className="text-sm font-semibold text-body-dyn">{fmt(Math.max(0, remaining))}</div>
        </div>
      </div>

      {/* Progress Bar */}
      <div>
        <div className="h-2 bg-surface2-dyn rounded-full overflow-hidden">
          <div className="h-full rounded-full transition-all duration-500"
            style={{ width: `${Math.min(goal.progress_pct, 100)}%`, background: color }} />
        </div>
        <div className="flex justify-between text-xs text-subtle-dyn mt-1">
          <span>₹{(goal.monthly_contribution).toLocaleString('en-IN')}/mo</span>
          {goal.months_to_goal != null && <span>{goal.months_to_goal} months to go</span>}
          {goal.target_date && <span>{new Date(goal.target_date).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}</span>}
        </div>
      </div>

      {/* Actions */}
      <div className="flex gap-2">
        {goal.status !== 'completed' && (
          <button onClick={() => onDeposit(goal)}
            className="flex-1 py-2 rounded-xl text-sm font-medium transition-colors"
            style={{ background: color + '22', color }}>
            + Add Savings
          </button>
        )}
        <button onClick={() => onEdit(goal)}
          className="px-3 py-2 rounded-xl text-sm bg-surface2-dyn hover:bg-border-dyn transition-colors">✏️</button>
        <button onClick={() => onDelete(goal.id)}
          className="px-3 py-2 rounded-xl text-sm bg-surface2-dyn hover:bg-red-50/50 hover:text-red-700 transition-colors">🗑️</button>
      </div>
    </div>
  )
}

// ── Progress Tab ──────────────────────────────────────────────────────────
function ProgressTab({ goals }) {
  const active = goals.filter(g => g.status === 'active')
  const completed = goals.filter(g => g.status === 'completed')

  const chartData = goals.map(g => ({
    name: g.name.length > 12 ? g.name.slice(0, 12) + '…' : g.name,
    Saved: Math.round(g.current_savings),
    Remaining: Math.max(0, Math.round(g.target_amount - g.current_savings)),
    color: CATEGORY_COLORS[g.category],
  }))

  const totalTarget = goals.reduce((s, g) => s + g.target_amount, 0)
  const totalSaved = goals.reduce((s, g) => s + g.current_savings, 0)
  const totalMonthly = goals.reduce((s, g) => s + g.monthly_contribution, 0)
  const overallPct = totalTarget > 0 ? (totalSaved / totalTarget) * 100 : 0

  if (goals.length === 0) {
    return <div className="text-center py-16 text-subtle-dyn">No goals to display. Create your first goal!</div>
  }

  return (
    <div className="space-y-6">
      {/* KPI row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <KpiCard label="Total Goals" value={goals.length} sub={`${completed.length} completed`} icon="🎯" />
        <KpiCard label="Overall Progress" value={`${overallPct.toFixed(1)}%`} sub={`${fmt(totalSaved)} saved`} color="#10b981" icon="📈" />
        <KpiCard label="Total Target" value={fmt(totalTarget)} sub="across all goals" color="#6366F1" icon="🏁" />
        <KpiCard label="Monthly Commitment" value={fmt(totalMonthly)} sub="per month" color="#f59e0b" icon="📅" />
      </div>

      {/* Bar chart */}
      {chartData.length > 0 && (
        <Card>
          <h3 className="text-sm font-semibold text-body-dyn mb-4">Goal Progress Breakdown</h3>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={chartData} margin={{ top: 0, right: 10, bottom: 0, left: 10 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--fp-border)" />
              <XAxis dataKey="name" tick={{ fill: 'var(--fp-text-muted)', fontSize: 11 }} />
              <YAxis tickFormatter={v => `₹${(v/1000).toFixed(0)}k`} tick={{ fill: 'var(--fp-text-muted)', fontSize: 11 }} />
              <Tooltip formatter={(v) => fmt(v)} contentStyle={{ background: '#fff', border: '1px solid #E5E7EB', borderRadius: '8px', color: '#111827', fontSize: '12px' }} />
              <Legend wrapperStyle={{ fontSize: 12, color: '#94a3b8' }} />
              <Bar dataKey="Saved" fill="#6366F1" radius={[4,4,0,0]} />
              <Bar dataKey="Remaining" fill="#C7D2FE" radius={[4,4,0,0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>
      )}

      {/* Goal-by-goal timeline */}
      <Card>
        <h3 className="text-sm font-semibold text-body-dyn mb-4">Goals at a Glance</h3>
        <div className="space-y-4">
          {goals.map(g => {
            const color = CATEGORY_COLORS[g.category]
            const remaining = Math.max(0, g.target_amount - g.current_savings)
            return (
              <div key={g.id}>
                <div className="flex justify-between items-center mb-1">
                  <div className="flex items-center gap-2">
                    <span>{CATEGORY_ICONS[g.category]}</span>
                    <span className="text-sm text-body-dyn">{g.name}</span>
                    {!g.on_track && g.status === 'active' && (
                      <span className="text-xs text-amber-700 bg-amber-50/30 px-2 py-0.5 rounded-full">Behind schedule</span>
                    )}
                  </div>
                  <span className="text-xs text-muted-dyn">{fmt(g.current_savings)} / {fmt(g.target_amount)}</span>
                </div>
                <div className="h-2.5 bg-surface2-dyn rounded-full overflow-hidden">
                  <div className="h-full rounded-full transition-all duration-700"
                    style={{ width: `${Math.min(g.progress_pct, 100)}%`, background: color }} />
                </div>
                <div className="flex justify-between text-xs text-subtle-dyn mt-0.5">
                  <span>{g.progress_pct.toFixed(1)}%</span>
                  {g.months_to_goal != null && <span>{g.months_to_goal} months remaining</span>}
                </div>
              </div>
            )
          })}
        </div>
      </Card>
    </div>
  )
}

// ── AI Plan Tab ───────────────────────────────────────────────────────────
function AIPlanTab({ goals }) {
  const [plan, setPlan] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  const fetchPlan = useCallback(async () => {
    setLoading(true); setError(null)
    try {
      const data = await getSavingsPlan()
      setPlan(data)
    } catch (e) {
      setError('Could not load savings plan. Please try again.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { fetchPlan() }, [fetchPlan])

  if (loading) return <Spinner label="Generating your personalised savings plan…" />
  if (error) return (
    <div className="text-center py-16">
      <p className="text-red-700 mb-4">{error}</p>
      <button onClick={fetchPlan} className="px-4 py-2  rounded-lg text-sm">Retry</button>
    </div>
  )
  if (!plan) return null

  const activeGoals = goals.filter(g => g.status === 'active')

  return (
    <div className="space-y-5">
      {/* AI Insights */}
      <Card>
        <div className="flex items-center gap-2 mb-3">
          <span className="text-xl">🤖</span>
          <h3 className="text-sm font-semibold text-body-dyn">AI Savings Analysis</h3>
          <span className="badge badge-indigo ml-auto">Powered by Gemini</span>
        </div>
        <p className="text-body-dyn text-sm leading-relaxed">{plan.insights}</p>
      </Card>

      {/* Recommendations */}
      {plan.recommendations?.length > 0 && (
        <Card>
          <h3 className="text-sm font-semibold text-body-dyn mb-3">Personalised Recommendations</h3>
          <ol className="space-y-3">
            {plan.recommendations.map((rec, i) => (
              <li key={i} className="flex gap-3 items-start">
                <span className="w-6 h-6 rounded-full text-xs flex items-center justify-center flex-shrink-0 font-bold">
                  {i + 1}
                </span>
                <p className="text-sm text-body-dyn leading-relaxed">{rec}</p>
              </li>
            ))}
          </ol>
        </Card>
      )}

      {/* Suggested Contributions */}
      {plan.suggested_contributions && Object.keys(plan.suggested_contributions).length > 0 && (
        <Card>
          <h3 className="text-sm font-semibold text-body-dyn mb-3">Suggested Monthly Contributions</h3>
          <div className="space-y-3">
            {Object.entries(plan.suggested_contributions).map(([name, amount]) => {
              const goal = activeGoals.find(g => g.name === name)
              const color = goal ? CATEGORY_COLORS[goal.category] : '#6366F1'
              const current = goal?.monthly_contribution ?? 0
              const diff = amount - current
              return (
                <div key={name} className="flex items-center gap-3 p-3 rounded-xl bg-surface2-dyn">
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-primary-dyn truncate">{name}</div>
                    <div className="text-xs text-subtle-dyn mt-0.5">
                      Current: {fmt(current)} → Suggested: <span style={{ color }}>{fmt(amount)}</span>
                    </div>
                  </div>
                  {diff !== 0 && (
                    <span className={`text-xs font-medium px-2 py-1 rounded-lg ${diff > 0 ? 'bg-emerald-50/30 text-emerald-700' : 'bg-red-50 text-red-700'}`}>
                      {diff > 0 ? '+' : ''}{fmt(diff)}/mo
                    </span>
                  )}
                </div>
              )
            })}
          </div>
        </Card>
      )}

      <button onClick={fetchPlan}
        className="w-full py-2.5 rounded-xl border border-border2-dyn hover:border-indigo-500 text-sm text-muted-dyn hover:text-primary-dyn transition-colors">
        🔄 Refresh AI Plan
      </button>
    </div>
  )
}

// ── Main Page ─────────────────────────────────────────────────────────────
const TABS = [
  { id: 'goals',    label: '🎯 My Goals' },
  { id: 'progress', label: '📊 Progress' },
  { id: 'ai',       label: '🤖 AI Plan' },
]

export default function GoalsPage() {
  const [goals, setGoals] = useState([])
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState('goals')
  const [showForm, setShowForm] = useState(false)
  const [editGoal, setEditGoal] = useState(null)
  const [saving, setSaving] = useState(false)
  const [depositGoal, setDepositGoal] = useState(null)
  const [filter, setFilter] = useState('all')  // all | active | completed | paused

  const loadGoals = useCallback(async () => {
    setLoading(true)
    try {
      const data = await getGoals()
      setGoals(data)
    } catch (e) {
      console.error(e)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { loadGoals() }, [loadGoals])

  async function handleSave(payload) {
    setSaving(true)
    try {
      if (editGoal) {
        await updateGoal(editGoal.id, payload)
      } else {
        await createGoal(payload)
      }
      setShowForm(false); setEditGoal(null)
      await loadGoals()
    } catch (e) {
      alert('Failed to save goal.')
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete(id) {
    if (!confirm('Delete this goal?')) return
    try {
      await deleteGoal(id)
      await loadGoals()
    } catch (e) {
      alert('Failed to delete goal.')
    }
  }

  async function handleDeposit(goalId, amount) {
    try {
      await depositToGoal(goalId, amount)
      setDepositGoal(null)
      await loadGoals()
    } catch (e) {
      alert('Failed to record deposit.')
    }
  }

  function openEdit(goal) {
    setEditGoal(goal)
    setShowForm(true)
  }

  const filteredGoals = goals.filter(g => filter === 'all' || g.status === filter)

  const tabBtn = (id) =>
    `px-4 py-2 rounded-lg text-sm font-medium transition-colors ${activeTab === id ? 'bg-surface2-dyn text-primary-dyn' : 'text-muted-dyn hover:text-primary-dyn'}`

  return (
    <AppShell>

      <div className="fp-page mx-auto space-y-5" style={{ maxWidth: "1100px" }}>
        {/* Page header */}
        <div className="fp-page flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">Financial Goals</h1>
            <p className="text-muted-dyn text-sm mt-0.5">Track your savings, hit your milestones.</p>
          </div>
          {activeTab === 'goals' && (
            <button onClick={() => { setEditGoal(null); setShowForm(true) }}
              className="btn-primary px-5 py-2.5   rounded-xl text-sm font-medium transition-colors">
              + New Goal
            </button>
          )}
        </div>

        {/* Tabs */}
        <div className="flex gap-2 fp-card rounded-xl p-1 w-fit">
          {TABS.map(t => (
            <button key={t.id} onClick={() => setActiveTab(t.id)} className={tabBtn(t.id)}>
              {t.label}
            </button>
          ))}
        </div>

        {/* Tab: My Goals */}
        {activeTab === 'goals' && (
          <div className="space-y-5">
            {/* Filter */}
            {goals.length > 0 && (
              <div className="flex gap-2 flex-wrap">
                {['all', 'active', 'completed', 'paused'].map(f => (
                  <button key={f} onClick={() => setFilter(f)}
                    className={`px-3 py-1 rounded-lg text-xs capitalize transition-colors ${filter === f ? ' text-white' : 'bg-surface-dyn text-muted-dyn hover:text-primary-dyn'}`}>
                    {f} {f === 'all' ? `(${goals.length})` : `(${goals.filter(g => g.status === f).length})`}
                  </button>
                ))}
              </div>
            )}

            {/* Add/Edit Form */}
            {showForm && (
              <Card>
                <h3 className="text-base font-semibold mb-4">{editGoal ? 'Edit Goal' : 'New Financial Goal'}</h3>
                <GoalForm
                  initial={editGoal ? {
                    name: editGoal.name, category: editGoal.category,
                    description: editGoal.description || '',
                    target_amount: editGoal.target_amount,
                    current_savings: editGoal.current_savings,
                    monthly_contribution: editGoal.monthly_contribution,
                    target_date: editGoal.target_date || '',
                    priority: editGoal.priority,
                    notes: editGoal.notes || '',
                  } : EMPTY_FORM}
                  onSave={handleSave}
                  onCancel={() => { setShowForm(false); setEditGoal(null) }}
                  saving={saving}
                />
              </Card>
            )}

            {/* Goals Grid */}
            {loading ? <Spinner /> : filteredGoals.length === 0 && !showForm ? (
              <EmptyGoals onAdd={() => { setEditGoal(null); setShowForm(true) }} />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {filteredGoals.map(g => (
                  <GoalCard key={g.id} goal={g}
                    onEdit={openEdit}
                    onDelete={handleDelete}
                    onDeposit={setDepositGoal} />
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab: Progress */}
        {activeTab === 'progress' && (
          loading ? <Spinner /> : <ProgressTab goals={goals} />
        )}

        {/* Tab: AI Plan */}
        {activeTab === 'ai' && <AIPlanTab goals={goals} />}
      </div>

      {/* Deposit Modal */}
      {depositGoal && (
        <DepositModal
          goal={depositGoal}
          onDeposit={handleDeposit}
          onClose={() => setDepositGoal(null)}
        />
      )}
    </AppShell>
  )
}
