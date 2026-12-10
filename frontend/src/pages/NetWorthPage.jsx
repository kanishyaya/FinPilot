/**
 * Net Worth Tracker — Phase 14
 *
 * Sections:
 *  1. Hero KPI strip — Total Assets / Total Liabilities / Net Worth / MoM change
 *  2. Asset vs Liability donut charts
 *  3. Net worth trend line chart (monthly snapshots)
 *  4. Asset list with inline edit / delete
 *  5. Liability list (from DebtAccount, read-only — link to /debt)
 *  6. Add / Edit asset modal
 */
import { useEffect, useState, useCallback } from 'react'
import {
  PieChart, Pie, Cell, Tooltip as PieTip, Legend,
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip as AreaTip, ResponsiveContainer,
} from 'recharts'
import {
  getNetWorthSummary, getAssets, createAsset, updateAsset, deleteAsset,
  saveSnapshot, getHistory,
} from '../api/netWorth'
import AppShell from '../components/AppShell'

// ── Palette ───────────────────────────────────────────────────────────────────
const ASSET_COLORS = [
  '#6366F1', '#22d3ee', '#34d399', '#a78bfa', '#f472b6',
  '#fb923c', '#facc15', '#60a5fa', '#4ade80', '#f87171', '#38bdf8', '#e879f9',
]
const LIABILITY_COLORS = ['#f87171', '#fca5a5', '#fb923c', '#fcd34d', '#f43f5e', '#f97316']

const ASSET_TYPES = [
  { value: 'bank_account',  label: '🏦 Bank / Cash' },
  { value: 'fixed_deposit', label: '📋 Fixed Deposit' },
  { value: 'mutual_fund',   label: '📈 Mutual Funds' },
  { value: 'stocks',        label: '📊 Stocks / Equity' },
  { value: 'ppf_epf',       label: '🏛️ PPF / EPF' },
  { value: 'nps',           label: '🛡️ NPS' },
  { value: 'crypto',        label: '₿ Crypto' },
  { value: 'property',      label: '🏠 Property / Real Estate' },
  { value: 'vehicle',       label: '🚗 Vehicle' },
  { value: 'gold',          label: '🥇 Gold / Jewellery' },
  { value: 'insurance',     label: '🔐 Insurance (Value)' },
  { value: 'other',         label: '💼 Other' },
]

// ── Helpers ───────────────────────────────────────────────────────────────────
const fmt = (n) =>
  '₹' + Number(n).toLocaleString('en-IN', { maximumFractionDigits: 0 })

const fmtCompact = (n) => {
  const abs = Math.abs(n)
  if (abs >= 1e7) return (n >= 0 ? '' : '-') + '₹' + (abs / 1e7).toFixed(2) + 'Cr'
  if (abs >= 1e5) return (n >= 0 ? '' : '-') + '₹' + (abs / 1e5).toFixed(2) + 'L'
  return fmt(n)
}

const pctChange = (curr, prev) => {
  if (!prev || prev === 0) return null
  return ((curr - prev) / Math.abs(prev) * 100).toFixed(1)
}

// ── Stat Card ─────────────────────────────────────────────────────────────────
function StatCard({ label, value, prev, accent, icon }) {
  const change = prev !== undefined ? pctChange(value, prev) : null
  const up = change > 0
  return (
    <div className="fp-card p-5 flex flex-col gap-1">
      <div className="flex items-center gap-2 text-muted-dyn text-sm">
        <span>{icon}</span><span>{label}</span>
      </div>
      <div className="text-2xl font-bold text-primary-dyn">{fmtCompact(value)}</div>
      {change !== null && (
        <div className={`text-xs font-medium ${up ? 'text-emerald-700' : 'text-red-700'}`}>
          {up ? '▲' : '▼'} {Math.abs(change)}% vs last month
        </div>
      )}
    </div>
  )
}

// ── Custom Pie label ──────────────────────────────────────────────────────────
const renderCustomLabel = ({ name, percent }) =>
  percent > 0.04 ? `${(percent * 100).toFixed(0)}%` : ''

// ── Asset Form Modal ──────────────────────────────────────────────────────────
const EMPTY_FORM = {
  name: '', asset_type: 'bank_account', current_value: '',
  purchase_value: '', purchase_date: '', notes: '',
}

function AssetModal({ editing, onClose, onSave }) {
  const [form, setForm] = useState(editing ? {
    name: editing.name,
    asset_type: editing.asset_type,
    current_value: editing.current_value,
    purchase_value: editing.purchase_value ?? '',
    purchase_date: editing.purchase_date ?? '',
    notes: editing.notes ?? '',
  } : EMPTY_FORM)
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  async function handleSubmit(e) {
    e.preventDefault()
    if (!form.name.trim()) return setErr('Name is required')
    if (!form.current_value || Number(form.current_value) < 0) return setErr('Enter a valid current value')
    setSaving(true)
    setErr('')
    try {
      const payload = {
        name: form.name.trim(),
        asset_type: form.asset_type,
        current_value: Number(form.current_value),
        purchase_value: form.purchase_value ? Number(form.purchase_value) : null,
        purchase_date: form.purchase_date || null,
        notes: form.notes || null,
      }
      await onSave(payload)
      onClose()
    } catch (ex) {
      setErr(ex?.response?.data?.detail || 'Failed to save asset')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-surface-dyn rounded-2xl p-6 w-full max-w-md border border-border-dyn shadow-2xl"
           onClick={e => e.stopPropagation()}>
        <h2 className="text-lg font-semibold text-primary-dyn mb-4">
          {editing ? 'Edit Asset' : 'Add Asset'}
        </h2>
        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          {/* Name */}
          <div>
            <label className="text-xs text-muted-dyn mb-1 block">Asset Name *</label>
            <input className="input"
              value={form.name} onChange={e => set('name', e.target.value)} placeholder="e.g. SBI Savings Account" />
          </div>
          {/* Type */}
          <div>
            <label className="text-xs text-muted-dyn mb-1 block">Asset Type *</label>
            <select className="input"
              value={form.asset_type} onChange={e => set('asset_type', e.target.value)}>
              {ASSET_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </div>
          {/* Current value */}
          <div>
            <label className="text-xs text-muted-dyn mb-1 block">Current Value (₹) *</label>
            <input type="number" min="0" step="0.01"
              className="input"
              value={form.current_value} onChange={e => set('current_value', e.target.value)}
              placeholder="e.g. 250000" />
          </div>
          {/* Purchase value + date */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-muted-dyn mb-1 block">Purchase Value (₹)</label>
              <input type="number" min="0" step="0.01"
                className="input"
                value={form.purchase_value} onChange={e => set('purchase_value', e.target.value)}
                placeholder="Optional" />
            </div>
            <div>
              <label className="text-xs text-muted-dyn mb-1 block">Purchase Date</label>
              <input type="date"
                className="input"
                value={form.purchase_date} onChange={e => set('purchase_date', e.target.value)} />
            </div>
          </div>
          {/* Notes */}
          <div>
            <label className="text-xs text-muted-dyn mb-1 block">Notes</label>
            <textarea rows={2}
              className="w-full bg-surface2-dyn rounded-lg px-3 py-2 text-primary-dyn text-sm outline-none focus:ring-1 focus:ring-indigo-500 resize-none"
              value={form.notes} onChange={e => set('notes', e.target.value)} placeholder="Optional" />
          </div>
          {err && <p className="text-red-700 text-xs">{err}</p>}
          <div className="flex gap-3 pt-1">
            <button type="button" onClick={onClose}
              className="flex-1 py-2 rounded-lg bg-surface2-dyn hover:bg-border-dyn text-sm text-body-dyn transition-colors">
              Cancel
            </button>
            <button type="submit" disabled={saving}
              className="btn-primary flex-1 py-2 rounded-lg   text-sm text-white font-medium transition-colors disabled:opacity-50">
              {saving ? 'Saving…' : editing ? 'Update' : 'Add Asset'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function NetWorthPage() {
  const [summary, setSummary]     = useState(null)
  const [assets, setAssets]       = useState([])
  const [history, setHistory]     = useState([])
  const [loading, setLoading]     = useState(true)
  const [modal, setModal]         = useState(null)   // null | 'add' | asset obj
  const [snapping, setSnapping]   = useState(false)
  const [snapMsg, setSnapMsg]     = useState('')

  const load = useCallback(async () => {
    try {
      const [s, a, h] = await Promise.all([
        getNetWorthSummary(), getAssets(), getHistory(12),
      ])
      setSummary(s)
      setAssets(a)
      setHistory(h)
    } catch (err) {
      console.error('Net worth load error', err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  const handleSave = useCallback(async (payload) => {
    if (modal && modal !== 'add') {
      await updateAsset(modal.id, payload)
    } else {
      await createAsset(payload)
    }
    await load()
  }, [modal, load])

  const handleDelete = useCallback(async (id) => {
    if (!confirm('Remove this asset?')) return
    await deleteAsset(id)
    await load()
  }, [load])

  const handleSnapshot = async () => {
    setSnapping(true)
    setSnapMsg('')
    try {
      const snap = await saveSnapshot()
      setSnapMsg(`Snapshot saved for ${new Date(snap.snapshot_date).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}`)
      await load()
    } catch {
      setSnapMsg('Failed to save snapshot')
    } finally {
      setSnapping(false)
    }
  }

  // Previous month net worth for change calculation
  const prevNetWorth = history.length >= 2 ? history[history.length - 2]?.net_worth : undefined
  const prevAssets   = history.length >= 2 ? history[history.length - 2]?.total_assets : undefined
  const prevLiab     = history.length >= 2 ? history[history.length - 2]?.total_liabilities : undefined

  if (loading) {
    return (
      <AppShell>
        <div className="flex items-center justify-center h-64">
          <div className="fp-spinner" />
        </div>
      </AppShell>
    )
  }

  const nw = summary?.net_worth ?? 0
  const nwColor = nw >= 0 ? 'text-emerald-700' : 'text-red-700'
  const nwBorder = nw >= 0 ? 'border-emerald-200' : 'border-red-200'

  // Group assets for the table
  const assetGroups = {}
  for (const a of assets) {
    if (!assetGroups[a.group]) assetGroups[a.group] = []
    assetGroups[a.group].push(a)
  }
  const GROUP_LABELS = {
    liquid: 'Liquid & Deposits',
    investments: 'Investments',
    retirement: 'Retirement',
    physical: 'Physical Assets',
    other: 'Other',
  }

  return (
    <AppShell>

      <div className="max-w-7xl mx-auto px-4 py-8 space-y-8">

        {/* ── Page Header ─────────────────────────────────────────────── */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">Net Worth Tracker</h1>
            <p className="text-muted-dyn text-sm mt-0.5">
              Your complete financial picture — assets, liabilities & net worth
            </p>
          </div>
          <div className="flex gap-3 flex-wrap">
            <button onClick={handleSnapshot} disabled={snapping}
              className="text-sm px-4 py-2 bg-surface2-dyn hover:bg-border-dyn rounded-lg transition-colors disabled:opacity-50">
              {snapping ? '⏳ Saving…' : '📸 Save Monthly Snapshot'}
            </button>
            <button onClick={() => setModal('add')}
              className="btn-primary text-sm px-4 py-2   rounded-lg transition-colors font-medium">
              + Add Asset
            </button>
          </div>
        </div>
        {snapMsg && (
          <p className="text-sm text-emerald-700 -mt-4">{snapMsg}</p>
        )}

        {/* ── KPI Cards ───────────────────────────────────────────────── */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard label="Total Assets" value={summary?.total_assets ?? 0}
            prev={prevAssets} accent="border-indigo-200" icon="💰" />
          <StatCard label="Total Liabilities" value={summary?.total_liabilities ?? 0}
            prev={prevLiab} accent="border-red-900" icon="📉" />
          <div className={`bg-surface-dyn rounded-xl p-5 border ${nwBorder} col-span-2 flex flex-col gap-1`}>
            <div className="flex items-center gap-2 text-muted-dyn text-sm">
              <span>🏆</span><span>Net Worth</span>
            </div>
            <div className={`text-3xl font-bold ${nwColor}`}>{fmtCompact(nw)}</div>
            {prevNetWorth !== undefined && (() => {
              const ch = pctChange(nw, prevNetWorth)
              const up = ch > 0
              return (
                <div className={`text-xs font-medium ${up ? 'text-emerald-700' : 'text-red-700'}`}>
                  {up ? '▲' : '▼'} {Math.abs(ch)}% vs last month
                  &nbsp;·&nbsp;{nw >= 0 ? 'Positive net worth 🎉' : 'Work toward positive net worth'}
                </div>
              )
            })()}
          </div>
        </div>

        {/* ── Charts row ──────────────────────────────────────────────── */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

          {/* Asset donut */}
          <div className="bg-surface-dyn rounded-xl p-5 border border-border-dyn">
            <h2 className="text-sm font-semibold text-body-dyn mb-3">Asset Breakdown</h2>
            {summary?.asset_breakdown?.length ? (
              <ResponsiveContainer width="100%" height={220}>
                <PieChart>
                  <Pie data={summary.asset_breakdown} dataKey="value" nameKey="name"
                    cx="50%" cy="50%" innerRadius={55} outerRadius={85}
                    labelLine={false} label={renderCustomLabel}>
                    {summary.asset_breakdown.map((_, i) => (
                      <Cell key={i} fill={ASSET_COLORS[i % ASSET_COLORS.length]} />
                    ))}
                  </Pie>
                  <PieTip formatter={(v) => fmt(v)} contentStyle={{ background: '#fff', border: '1px solid #E5E7EB', borderRadius: '8px', color: '#111827', fontSize: '12px' }} />
                  <Legend iconType="circle" iconSize={8}
                    formatter={(v) => <span style={{ color: 'var(--fp-text-subtle)', fontSize: 11 }}>{v}</span>} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-[220px] flex items-center justify-center text-subtle-dyn text-sm">
                No assets added yet
              </div>
            )}
          </div>

          {/* Liability donut */}
          <div className="bg-surface-dyn rounded-xl p-5 border border-border-dyn">
            <h2 className="text-sm font-semibold text-body-dyn mb-3">Liability Breakdown</h2>
            {summary?.liability_breakdown?.length ? (
              <ResponsiveContainer width="100%" height={220}>
                <PieChart>
                  <Pie data={summary.liability_breakdown} dataKey="value" nameKey="name"
                    cx="50%" cy="50%" innerRadius={55} outerRadius={85}
                    labelLine={false} label={renderCustomLabel}>
                    {summary.liability_breakdown.map((_, i) => (
                      <Cell key={i} fill={LIABILITY_COLORS[i % LIABILITY_COLORS.length]} />
                    ))}
                  </Pie>
                  <PieTip formatter={(v) => fmt(v)} contentStyle={{ background: '#fff', border: '1px solid #E5E7EB', borderRadius: '8px', color: '#111827', fontSize: '12px' }} />
                  <Legend iconType="circle" iconSize={8}
                    formatter={(v) => <span style={{ color: 'var(--fp-text-subtle)', fontSize: 11 }}>{v}</span>} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-[220px] flex items-center justify-center text-subtle-dyn text-sm">
                No active debts
              </div>
            )}
          </div>

          {/* Asset vs Liability bar legend / quick summary */}
          <div className="bg-surface-dyn rounded-xl p-5 border border-border-dyn flex flex-col justify-between">
            <h2 className="text-sm font-semibold text-body-dyn mb-3">Assets vs Liabilities</h2>
            {summary && (
              <>
                {/* Visual bar */}
                <div className="space-y-3">
                  {[
                    { label: 'Assets', value: summary.total_assets, color: '' },
                    { label: 'Liabilities', value: summary.total_liabilities, color: 'bg-red-500' },
                  ].map(({ label, value, color }) => {
                    const max = Math.max(summary.total_assets, summary.total_liabilities, 1)
                    const pct = Math.min(100, (value / max) * 100)
                    return (
                      <div key={label}>
                        <div className="flex justify-between text-xs text-muted-dyn mb-1">
                          <span>{label}</span><span>{fmtCompact(value)}</span>
                        </div>
                        <div className="h-3 bg-surface2-dyn rounded-full overflow-hidden">
                          <div className={`h-full ${color} rounded-full transition-all`} style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    )
                  })}
                </div>
                <div className="mt-4 pt-4 border-t border-border-dyn">
                  <p className="text-xs text-muted-dyn">Debt-to-Asset Ratio</p>
                  <p className="text-xl font-bold text-primary-dyn mt-0.5">
                    {summary.total_assets > 0
                      ? ((summary.total_liabilities / summary.total_assets) * 100).toFixed(1) + '%'
                      : '—'}
                  </p>
                  <p className="text-xs text-subtle-dyn mt-1">
                    {summary.total_assets > 0
                      ? summary.total_liabilities / summary.total_assets < 0.4
                        ? '✅ Healthy — below 40%'
                        : '⚠️ Consider reducing debts'
                      : 'Add assets to calculate'}
                  </p>
                </div>
              </>
            )}
          </div>
        </div>

        {/* ── Trend chart ─────────────────────────────────────────────── */}
        <div className="bg-surface-dyn rounded-xl p-5 border border-border-dyn">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-body-dyn">Net Worth Trend (12 months)</h2>
            <span className="text-xs text-subtle-dyn">Save snapshots monthly to build history</span>
          </div>
          {history.length >= 2 ? (
            <ResponsiveContainer width="100%" height={220}>
              <AreaChart data={history} margin={{ top: 5, right: 10, left: 10, bottom: 0 }}>
                <defs>
                  <linearGradient id="nwGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#6366F1" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#6366F1" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="assetGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#34d399" stopOpacity={0.2} />
                    <stop offset="95%" stopColor="#34d399" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="liabGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#f87171" stopOpacity={0.2} />
                    <stop offset="95%" stopColor="#f87171" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--fp-border)" />
                <XAxis dataKey="month" tick={{ fill: 'var(--fp-text-muted)', fontSize: 11 }} />
                <YAxis tickFormatter={v => fmtCompact(v)} tick={{ fill: 'var(--fp-text-muted)', fontSize: 11 }} width={70} />
                <AreaTip
                  formatter={(v) => fmt(v)}
                  contentStyle={{ background: '#fff', border: '1px solid #E5E7EB', borderRadius: '8px', color: '#111827', fontSize: '12px' }}
                  labelStyle={{ color: '#e2e8f0' }}
                />
                <Area type="monotone" dataKey="total_assets" name="Assets"
                  stroke="#34d399" fill="url(#assetGrad)" strokeWidth={2} dot={false} />
                <Area type="monotone" dataKey="total_liabilities" name="Liabilities"
                  stroke="#f87171" fill="url(#liabGrad)" strokeWidth={2} dot={false} />
                <Area type="monotone" dataKey="net_worth" name="Net Worth"
                  stroke="#6366F1" fill="url(#nwGrad)" strokeWidth={2.5} dot={{ r: 4, fill: '#6366F1' }} />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-[220px] flex flex-col items-center justify-center text-subtle-dyn gap-2">
              <span className="text-3xl">📸</span>
              <p className="text-sm">Save at least 2 monthly snapshots to see the trend</p>
              <button onClick={handleSnapshot} disabled={snapping}
                className="btn-primary text-xs px-3 py-1.5   rounded-lg text-white transition-colors mt-1">
                {snapping ? 'Saving…' : 'Save First Snapshot'}
              </button>
            </div>
          )}
        </div>

        {/* ── Asset List ──────────────────────────────────────────────── */}
        <div className="bg-surface-dyn rounded-xl border border-border-dyn">
          <div className="flex items-center justify-between p-5 border-b border-border-dyn">
            <h2 className="font-semibold text-primary-dyn">Your Assets</h2>
            <button onClick={() => setModal('add')}
              className="btn-primary text-sm px-3 py-1.5   rounded-lg transition-colors">
              + Add
            </button>
          </div>

          {assets.length === 0 ? (
            <div className="p-10 flex flex-col items-center gap-3 text-subtle-dyn">
              <span className="text-4xl">💰</span>
              <p className="text-sm">No assets yet — add your first one</p>
              <button onClick={() => setModal('add')}
                className="btn-primary text-sm px-4 py-2   rounded-lg text-white transition-colors">
                Add Asset
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-700">
              {Object.entries(GROUP_LABELS).map(([grp, grpLabel]) => {
                const grpAssets = assetGroups[grp]
                if (!grpAssets?.length) return null
                const grpTotal = grpAssets.reduce((s, a) => s + a.current_value, 0)
                return (
                  <div key={grp}>
                    <div className="px-5 py-2 bg-surface2-dyn flex items-center justify-between">
                      <span className="text-xs font-semibold text-muted-dyn uppercase tracking-wider">{grpLabel}</span>
                      <span className="text-xs text-muted-dyn">{fmtCompact(grpTotal)}</span>
                    </div>
                    {grpAssets.map(asset => (
                      <div key={asset.id}
                        className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-surface2-dyn transition-colors">
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="text-xl flex-shrink-0">{asset.icon}</span>
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-primary-dyn truncate">{asset.name}</p>
                            <p className="text-xs text-subtle-dyn">{asset.label}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-6 flex-shrink-0">
                          <div className="text-right">
                            <p className="text-sm font-semibold text-primary-dyn">{fmt(asset.current_value)}</p>
                            {asset.unrealised_gain !== null && (
                              <p className={`text-xs ${asset.unrealised_gain >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                                {asset.unrealised_gain >= 0 ? '+' : ''}{fmt(asset.unrealised_gain)}
                                &nbsp;({asset.unrealised_gain_pct > 0 ? '+' : ''}{asset.unrealised_gain_pct}%)
                              </p>
                            )}
                          </div>
                          <div className="flex gap-1">
                            <button onClick={() => setModal(asset)}
                              className="text-xs px-2.5 py-1 bg-surface2-dyn hover:bg-border-dyn rounded-lg text-body-dyn transition-colors">
                              Edit
                            </button>
                            <button onClick={() => handleDelete(asset.id)}
                              className="text-xs px-2.5 py-1 bg-red-50/40 hover:bg-red-50/70 rounded-lg text-red-700 transition-colors">
                              ✕
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )
              })}
            </div>
          )}

          {/* Asset total row */}
          {assets.length > 0 && (
            <div className="px-5 py-3 border-t border-border-dyn flex justify-between">
              <span className="text-sm font-semibold text-body-dyn">Total Assets</span>
              <span className="text-sm font-bold text-emerald-700">{fmt(summary?.total_assets ?? 0)}</span>
            </div>
          )}
        </div>

        {/* ── Liabilities (from Debt Accounts) ───────────────────────── */}
        <div className="bg-surface-dyn rounded-xl border border-border-dyn">
          <div className="flex items-center justify-between p-5 border-b border-border-dyn">
            <div>
              <h2 className="font-semibold text-primary-dyn">Liabilities (from Debt Tracker)</h2>
              <p className="text-xs text-subtle-dyn mt-0.5">Manage these in Debt Optimizer</p>
            </div>
            <a href="/debt"
              className="text-xs px-3 py-1.5 bg-surface2-dyn hover:bg-border-dyn rounded-lg text-body-dyn transition-colors">
              Manage Debts →
            </a>
          </div>

          {!summary?.liability_breakdown?.length ? (
            <div className="p-8 text-center text-subtle-dyn text-sm">
              No active debts — great financial health! 🎉
            </div>
          ) : (
            <div className="divide-y divide-slate-700">
              {summary.liability_breakdown.map((item, i) => (
                <div key={i} className="px-5 py-3.5 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <span className="text-lg">💳</span>
                    <span className="text-sm text-primary-dyn">{item.name}</span>
                  </div>
                  <span className="text-sm font-semibold text-red-700">{fmt(item.value)}</span>
                </div>
              ))}
            </div>
          )}

          {summary?.total_liabilities > 0 && (
            <div className="px-5 py-3 border-t border-border-dyn flex justify-between">
              <span className="text-sm font-semibold text-body-dyn">Total Liabilities</span>
              <span className="text-sm font-bold text-red-700">{fmt(summary.total_liabilities)}</span>
            </div>
          )}
        </div>

        {/* ── Net Worth summary footer ─────────────────────────────────── */}
        <div className={`rounded-xl p-5 border ${nw >= 0 ? 'border-emerald-200 bg-emerald-50/20' : 'border-red-200 bg-red-50/20'} flex items-center justify-between`}>
          <div>
            <p className="text-sm text-muted-dyn">Your Net Worth</p>
            <p className={`text-3xl font-bold mt-0.5 ${nwColor}`}>{fmtCompact(nw)}</p>
          </div>
          <div className="text-right text-sm text-muted-dyn space-y-1">
            <p>Assets &minus; Liabilities</p>
            <p>{fmtCompact(summary?.total_assets ?? 0)} &minus; {fmtCompact(summary?.total_liabilities ?? 0)}</p>
          </div>
        </div>

      </div>

      {/* ── Modal ───────────────────────────────────────────────────────── */}
      {modal && (
        <AssetModal
          editing={modal !== 'add' ? modal : null}
          onClose={() => setModal(null)}
          onSave={handleSave}
        />
      )}
    </AppShell>
  )
}
