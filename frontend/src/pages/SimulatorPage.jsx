/**
 * Phase 11 — What-If Financial Simulator Page
 *
 * Sections:
 *  1. Scenario selector (6 scenario types)
 *  2. Dynamic param form per scenario
 *  3. Results: KPI delta cards, AI explanation, recommendations
 *  4. Monthly projection chart (Recharts AreaChart)
 *  5. Warnings panel
 */
import { useState } from 'react'
import {
  AreaChart, Area,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend,
  ResponsiveContainer, ReferenceLine,
} from 'recharts'
import AppShell from '../components/AppShell'
import { runSimulation } from '../api/simulator'
import { getObligations } from '../api/obligations'
import { useEffect } from 'react'

// ── Helpers ───────────────────────────────────────────────────────────────────
const fmt = (n) => '₹' + Number(n).toLocaleString('en-IN', { maximumFractionDigits: 0 })
const fmtDelta = (n) => (n >= 0 ? `+${fmt(n)}` : `-${fmt(Math.abs(n))}`)

// ── Scenario definitions ──────────────────────────────────────────────────────
const SCENARIOS = [
  {
    id: 'salary_change',
    icon: '💼',
    label: 'Salary Change',
    description: 'Simulate a raise, promotion, or pay cut',
    color: '#6366F1',
  },
  {
    id: 'new_loan',
    icon: '🏦',
    label: 'New Loan / EMI',
    description: 'Add a home loan, car loan, or personal loan',
    color: '#22d3ee',
  },
  {
    id: 'major_purchase',
    icon: '🛒',
    label: 'Major Purchase',
    description: 'One-time big expense like a vehicle or appliance',
    color: '#f59e0b',
  },
  {
    id: 'emi_prepayment',
    icon: '⚡',
    label: 'EMI Prepayment',
    description: 'Pay off an existing loan ahead of schedule',
    color: '#10b981',
  },
  {
    id: 'investment',
    icon: '📈',
    label: 'Investment Plan',
    description: 'Model SIP, mutual fund, or recurring investment',
    color: '#a78bfa',
  },
  {
    id: 'expense_reduction',
    icon: '✂️',
    label: 'Expense Reduction',
    description: 'Cut a recurring expense and see the savings impact',
    color: '#f43f5e',
  },
]

// ── Form field component ──────────────────────────────────────────────────────
function Field({ label, hint, children }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-sm font-medium text-body-dyn">{label}</label>
      {hint && <p className="text-xs text-subtle-dyn -mt-1">{hint}</p>}
      {children}
    </div>
  )
}

function Input({ type = 'number', value, onChange, placeholder, min, max, step }) {
  return (
    <input
      type={type}
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      min={min}
      max={max}
      step={step}
      className="input text-primary-dyn
                 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/40
                 placeholder:text-subtle-dyn w-full transition-colors"
    />
  )
}

// ── Scenario param forms ──────────────────────────────────────────────────────
function SalaryForm({ params, setParams }) {
  return (
    <Field label="New Monthly Take-Home Salary (₹)" hint="Enter your projected monthly income after tax">
      <Input
        value={params.new_monthly_income || ''}
        onChange={(e) => setParams({ ...params, new_monthly_income: parseFloat(e.target.value) || null })}
        placeholder="e.g. 85000"
        min={0}
      />
    </Field>
  )
}

function LoanForm({ params, setParams }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
      <Field label="Loan Amount (₹)">
        <Input
          value={params.loan_amount || ''}
          onChange={(e) => setParams({ ...params, loan_amount: parseFloat(e.target.value) || null })}
          placeholder="e.g. 1500000"
        />
      </Field>
      <Field label="Tenure (months)">
        <Input
          value={params.loan_tenure_months || ''}
          onChange={(e) => setParams({ ...params, loan_tenure_months: parseInt(e.target.value) || null })}
          placeholder="e.g. 60"
          min={1}
          max={360}
        />
      </Field>
      <Field label="Interest Rate (% p.a.)">
        <Input
          value={params.loan_interest_rate || ''}
          onChange={(e) => setParams({ ...params, loan_interest_rate: parseFloat(e.target.value) || null })}
          placeholder="e.g. 10.5"
          min={0}
          max={50}
          step={0.1}
        />
      </Field>
    </div>
  )
}

function PurchaseForm({ params, setParams }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <Field label="Purchase Name">
        <Input
          type="text"
          value={params.purchase_name || ''}
          onChange={(e) => setParams({ ...params, purchase_name: e.target.value })}
          placeholder="e.g. New Car, Laptop"
        />
      </Field>
      <Field label="Total Amount (₹)">
        <Input
          value={params.purchase_amount || ''}
          onChange={(e) => setParams({ ...params, purchase_amount: parseFloat(e.target.value) || null })}
          placeholder="e.g. 250000"
          min={0}
        />
      </Field>
    </div>
  )
}

function PrepayForm({ params, setParams, obligations }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <Field label="Select Obligation to Prepay" hint="Choose the loan/EMI to clear early">
        <select
          value={params.obligation_id || ''}
          onChange={(e) => setParams({ ...params, obligation_id: parseInt(e.target.value) || null })}
          className="input text-primary-dyn
                     focus:outline-none focus:border-indigo-500 w-full transition-colors"
        >
          <option value="">Select an obligation…</option>
          {obligations
            .filter((o) => o.status !== 'paid')
            .map((o) => (
              <option key={o.id} value={o.id}>
                {o.name} — ₹{Number(o.amount).toLocaleString('en-IN')}
              </option>
            ))}
        </select>
      </Field>
      <Field label="Prepayment Amount (₹)" hint="Amount you'll pay upfront to close early">
        <Input
          value={params.prepayment_amount || ''}
          onChange={(e) => setParams({ ...params, prepayment_amount: parseFloat(e.target.value) || null })}
          placeholder="e.g. 50000"
          min={0}
        />
      </Field>
    </div>
  )
}

function InvestmentForm({ params, setParams }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
      <Field label="Monthly Investment (₹)">
        <Input
          value={params.monthly_investment || ''}
          onChange={(e) => setParams({ ...params, monthly_investment: parseFloat(e.target.value) || null })}
          placeholder="e.g. 10000"
          min={0}
        />
      </Field>
      <Field label="Expected Annual Return (%)">
        <Input
          value={params.investment_return_rate || ''}
          onChange={(e) => setParams({ ...params, investment_return_rate: parseFloat(e.target.value) || null })}
          placeholder="e.g. 12"
          min={0}
          max={100}
          step={0.5}
        />
      </Field>
      <Field label="Investment Horizon (months)">
        <Input
          value={params.investment_horizon_months || ''}
          onChange={(e) => setParams({ ...params, investment_horizon_months: parseInt(e.target.value) || null })}
          placeholder="e.g. 36"
          min={1}
          max={600}
        />
      </Field>
    </div>
  )
}

function ExpenseForm({ params, setParams }) {
  return (
    <Field label="Monthly Expense Reduction (₹)" hint="How much less you plan to spend per month">
      <Input
        value={params.monthly_saving || ''}
        onChange={(e) => setParams({ ...params, monthly_saving: parseFloat(e.target.value) || null })}
        placeholder="e.g. 5000"
        min={0}
      />
    </Field>
  )
}

// ── Delta KPI card ────────────────────────────────────────────────────────────
function DeltaCard({ label, baseline, projected, isCurrency = true, isPositiveGood = true }) {
  const delta = projected - baseline
  const isPositive = delta >= 0
  const isGood = isPositiveGood ? isPositive : !isPositive
  const color = delta === 0 ? '#94a3b8' : isGood ? '#10b981' : '#ef4444'
  const bg    = delta === 0 ? '#1e293b' : isGood ? '#10b98115' : '#ef444415'
  const border= delta === 0 ? '#334155' : isGood ? '#10b98130' : '#ef444430'

  const display = (v) => isCurrency ? fmt(v) : v.toFixed(1)

  return (
    <div className="rounded-xl p-4 flex flex-col gap-1" style={{ background: bg, border: `1px solid ${border}` }}>
      <span className="text-xs text-subtle-dyn uppercase tracking-wider">{label}</span>
      <span className="text-xl font-bold text-primary-dyn">{display(projected)}</span>
      <div className="flex items-center gap-1.5 text-xs font-semibold" style={{ color }}>
        <span>{isPositive ? '▲' : '▼'}</span>
        <span>{isCurrency ? fmtDelta(delta) : (delta >= 0 ? `+${delta.toFixed(1)}` : delta.toFixed(1))}/mo</span>
        <span className="font-normal text-subtle-dyn">vs current</span>
      </div>
      <span className="text-xs text-subtle-dyn">Current: {display(baseline)}</span>
    </div>
  )
}

// ── Custom tooltip ────────────────────────────────────────────────────────────
function CustomTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  return (
    <div className="fp-card rounded-xl p-3 text-xs shadow-xl">
      <p className="text-body-dyn font-semibold mb-2">{label}</p>
      {payload.map((p) => (
        <div key={p.dataKey} className="flex items-center gap-2 mb-1">
          <span className="w-2 h-2 rounded-full" style={{ background: p.color }} />
          <span className="text-muted-dyn">{p.name}:</span>
          <span className="text-primary-dyn font-medium">{fmt(p.value)}</span>
        </div>
      ))}
    </div>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function SimulatorPage() {
  const [selectedScenario, setSelectedScenario] = useState(null)
  const [params, setParams]                     = useState({})
  const [horizon, setHorizon]                   = useState(12)
  const [loading, setLoading]                   = useState(false)
  const [result, setResult]                     = useState(null)
  const [error, setError]                       = useState('')
  const [obligations, setObligations]           = useState([])

  // Load obligations for the prepayment dropdown
  useEffect(() => {
    getObligations().then(setObligations).catch(() => {})
  }, [])

  const scenarioMeta = SCENARIOS.find((s) => s.id === selectedScenario)

  function resetScenario(id) {
    setSelectedScenario(id)
    setParams({})
    setResult(null)
    setError('')
  }

  async function handleRun() {
    if (!selectedScenario) return
    setLoading(true)
    setError('')
    setResult(null)
    try {
      const res = await runSimulation({
        scenario_type: selectedScenario,
        params,
        horizon_months: horizon,
      })
      setResult(res)
    } catch (e) {
      setError(e?.response?.data?.detail || 'Simulation failed. Please check your inputs.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <AppShell>

      <main className="max-w-5xl mx-auto px-4 py-8">
        {/* Page header */}
        <div className="mb-8">
          <h1 className="text-2xl font-bold text-primary-dyn flex items-center gap-2">
            <span>🔮</span> What-If Financial Simulator
          </h1>
          <p className="text-muted-dyn text-sm mt-1">
            Model life scenarios and get AI-powered projections using your real financial data
          </p>
        </div>

        {/* ── Scenario Selector ──────────────────────────────────────────── */}
        <div className="mb-6">
          <h2 className="text-xs font-semibold text-subtle-dyn uppercase tracking-wider mb-3">
            Choose a Scenario
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {SCENARIOS.map((s) => {
              const active = selectedScenario === s.id
              return (
                <button
                  key={s.id}
                  onClick={() => resetScenario(s.id)}
                  className="text-left rounded-xl p-4 border transition-all duration-200"
                  style={{
                    background: active ? `${s.color}15` : 'rgba(30,41,59,0.6)',
                    borderColor: active ? `${s.color}60` : '#334155',
                    boxShadow: active ? `0 0 0 1px ${s.color}30` : 'none',
                  }}
                >
                  <div className="text-2xl mb-2">{s.icon}</div>
                  <div className="font-semibold text-sm text-primary-dyn">{s.label}</div>
                  <div className="text-xs text-subtle-dyn mt-0.5 leading-snug">{s.description}</div>
                </button>
              )
            })}
          </div>
        </div>

        {/* ── Params Form ────────────────────────────────────────────────── */}
        {selectedScenario && (
          <div
            className="rounded-2xl border p-6 mb-6 space-y-5"
            style={{
              background: `${scenarioMeta.color}08`,
              borderColor: `${scenarioMeta.color}30`,
            }}
          >
            <div className="flex items-center gap-2 mb-1">
              <span className="text-xl">{scenarioMeta.icon}</span>
              <h2 className="font-semibold text-primary-dyn">{scenarioMeta.label} Parameters</h2>
            </div>

            {selectedScenario === 'salary_change'    && <SalaryForm    params={params} setParams={setParams} />}
            {selectedScenario === 'new_loan'         && <LoanForm      params={params} setParams={setParams} />}
            {selectedScenario === 'major_purchase'   && <PurchaseForm  params={params} setParams={setParams} />}
            {selectedScenario === 'emi_prepayment'   && <PrepayForm    params={params} setParams={setParams} obligations={obligations} />}
            {selectedScenario === 'investment'       && <InvestmentForm params={params} setParams={setParams} />}
            {selectedScenario === 'expense_reduction'&& <ExpenseForm   params={params} setParams={setParams} />}

            {/* Horizon */}
            <Field label="Projection Horizon" hint="How many months to project forward">
              <div className="flex items-center gap-4">
                <input
                  type="range"
                  min={3}
                  max={60}
                  step={3}
                  value={horizon}
                  onChange={(e) => setHorizon(parseInt(e.target.value))}
                  className="flex-1 accent-indigo-500"
                />
                <span
                  className="text-sm font-bold px-3 py-1 rounded-lg min-w-[72px] text-center"
                  style={{ background: `${scenarioMeta.color}25`, color: scenarioMeta.color }}
                >
                  {horizon} months
                </span>
              </div>
            </Field>

            {/* Run button */}
            <button
              onClick={handleRun}
              disabled={loading}
              className="w-full py-3 rounded-xl font-bold text-sm transition-all duration-200
                         disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              style={{
                background: loading ? '#334155' : scenarioMeta.color,
                color: '#fff',
              }}
            >
              {loading ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                  <span>Running simulation…</span>
                </>
              ) : (
                <>
                  <span>🔮</span>
                  <span>Run Simulation</span>
                </>
              )}
            </button>
          </div>
        )}

        {/* Error */}
        {error && (
          <div className="bg-red-50 border border-red-200/60 text-red-600 rounded-xl p-4 text-sm mb-6">
            ⚠️ {error}
          </div>
        )}

        {/* ── Results ───────────────────────────────────────────────────── */}
        {result && (
          <div className="space-y-6">
            {/* Warnings */}
            {result.warnings?.length > 0 && (
              <div className="bg-amber-50/25 border border-amber-200/50 rounded-xl p-4 space-y-2">
                <div className="flex items-center gap-2 text-amber-700 font-semibold text-sm mb-1">
                  <span>⚠️</span> Warnings
                </div>
                {result.warnings.map((w, i) => (
                  <p key={i} className="text-amber-600/80 text-sm pl-6">{w}</p>
                ))}
              </div>
            )}

            {/* KPI delta cards */}
            <div>
              <h2 className="text-xs font-semibold text-subtle-dyn uppercase tracking-wider mb-3">
                Impact Summary
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <DeltaCard
                  label="Monthly Burden"
                  baseline={result.baseline_monthly_burden}
                  projected={result.projected_monthly_burden}
                  isPositiveGood={false}
                />
                <DeltaCard
                  label="Monthly Cash Flow"
                  baseline={result.baseline_monthly_cash_flow}
                  projected={result.projected_monthly_cash_flow}
                />
                <div className="rounded-xl p-4 flex flex-col gap-1 fp-card">
                  <span className="text-xs text-subtle-dyn uppercase tracking-wider">Cash Flow Delta</span>
                  <span
                    className="text-xl font-bold"
                    style={{ color: result.cash_flow_delta >= 0 ? '#10b981' : '#ef4444' }}
                  >
                    {fmtDelta(result.cash_flow_delta)}
                  </span>
                  <span className="text-xs text-subtle-dyn">per month</span>
                </div>
                <div className="rounded-xl p-4 flex flex-col gap-1 fp-card">
                  <span className="text-xs text-subtle-dyn uppercase tracking-wider">
                    {result.horizon_months}m Savings Impact
                  </span>
                  <span
                    className="text-xl font-bold"
                    style={{ color: result.total_savings_delta >= 0 ? '#10b981' : '#ef4444' }}
                  >
                    {fmtDelta(result.total_savings_delta)}
                  </span>
                  <span className="text-xs text-subtle-dyn">cumulative over horizon</span>
                </div>
              </div>
            </div>

            {/* Projection chart */}
            <div className="fp-card p-5">
              <h2 className="text-sm font-semibold text-body-dyn mb-4">
                📉 {result.horizon_months}-Month Cash Flow Projection
              </h2>
              <ResponsiveContainer width="100%" height={260}>
                <AreaChart
                  data={result.monthly_projections}
                  margin={{ top: 4, right: 8, left: 0, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="cfGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#6366F1" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#6366F1" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="savGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--fp-border)" />
                  <XAxis
                    dataKey="month"
                    tick={{ fill: '#64748b', fontSize: 10 }}
                    interval={Math.floor(result.monthly_projections.length / 6)}
                  />
                  <YAxis
                    tick={{ fill: '#64748b', fontSize: 10 }}
                    tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`}
                  />
                  <Tooltip content={<CustomTooltip />} />
                  <Legend
                    wrapperStyle={{ fontSize: 12, color: '#94a3b8' }}
                  />
                  <ReferenceLine y={0} stroke="var(--fp-border)" strokeDasharray="4 2" />
                  <Area
                    type="monotone"
                    dataKey="cash_flow"
                    name="Monthly Cash Flow"
                    stroke="#6366F1"
                    fill="url(#cfGrad)"
                    strokeWidth={2}
                    dot={false}
                  />
                  <Area
                    type="monotone"
                    dataKey="cumulative_savings"
                    name="Cumulative Savings"
                    stroke="#10b981"
                    fill="url(#savGrad)"
                    strokeWidth={2}
                    dot={false}
                  />
                  <Area
                    type="monotone"
                    dataKey="total_liabilities"
                    name="Monthly Liabilities"
                    stroke="#f43f5e"
                    fill="none"
                    strokeWidth={1.5}
                    strokeDasharray="5 3"
                    dot={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>

            {/* AI Analysis */}
            <div className="bg-gradient-to-br from-indigo-50/60 to-white/60 border border-indigo-200/40 rounded-2xl p-6 space-y-5">
              <div className="flex items-center gap-2">
                <span className="text-lg">🤖</span>
                <h2 className="font-semibold text-primary-dyn text-base">AI Financial Analysis</h2>
                <span className="text-xs bg-indigo-50/60 text-accent-dyn px-2 py-0.5 rounded-full border border-indigo-300/50">
                  Powered by FinPilot AI
                </span>
              </div>

              {/* Explanation */}
              <div className="bg-surface-dyn rounded-xl p-4">
                <p className="text-sm text-primary-dyn leading-relaxed">{result.ai_explanation}</p>
              </div>

              {/* Recommendations */}
              <div>
                <h3 className="text-xs text-subtle-dyn font-semibold uppercase tracking-wider mb-3">
                  Recommendations
                </h3>
                <div className="space-y-2">
                  {result.ai_recommendations.map((r, i) => (
                    <div
                      key={i}
                      className="flex gap-3 items-start bg-surface-dyn border border-indigo-200/30 rounded-xl p-3
                                 hover:border-indigo-300/50 transition-colors"
                    >
                      <span className="text-accent-dyn font-bold text-sm flex-shrink-0 mt-0.5">
                        {i + 1}.
                      </span>
                      <p className="text-sm text-primary-dyn leading-relaxed">{r}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Try another */}
            <div className="text-center pt-2">
              <button
                onClick={() => { setResult(null); setSelectedScenario(null); setParams({}) }}
                className="text-sm text-subtle-dyn hover:text-accent-dyn transition-colors underline underline-offset-2"
              >
                ← Try a different scenario
              </button>
            </div>
          </div>
        )}

        {/* Empty state */}
        {!selectedScenario && !result && (
          <div className="text-center py-16 text-subtle-dyn">
            <div className="text-5xl mb-4">🔮</div>
            <p className="text-muted-dyn text-sm">Select a scenario above to begin your simulation</p>
            <p className="text-subtle-dyn text-xs mt-2">Your real financial data will be used as the baseline</p>
          </div>
        )}
      </main>
    </AppShell>
  )
}
