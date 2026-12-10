/**
 * Phase 11 — Financial Health Score Page
 *
 * Displays:
 *  - Animated SVG gauge (0–100)
 *  - Health category badge with colour
 *  - Contributing factors breakdown with progress bars
 *  - AI-generated personalised improvement suggestions
 *  - Raw metrics transparency panel
 */
import { useEffect, useState } from 'react'
import AppShell from '../components/AppShell'
import { getHealthScore } from '../api/healthScore'

// ── Gauge SVG component ───────────────────────────────────────────────────────
function ScoreGauge({ score, color, category }) {
  const [animated, setAnimated] = useState(0)

  useEffect(() => {
    // Animate score from 0 to actual value
    let frame
    let current = 0
    const step = () => {
      current += 1.5
      if (current >= score) {
        setAnimated(score)
      } else {
        setAnimated(Math.round(current))
        frame = requestAnimationFrame(step)
      }
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [score])

  // SVG gauge settings
  const size = 220
  const cx = size / 2
  const cy = size / 2
  const r = 85
  const strokeWidth = 18
  const startAngle = -220  // degrees (bottom-left start)
  const endAngle = 40      // degrees (bottom-right end)
  const totalArc = endAngle - startAngle  // 260°

  const toRad = (d) => (d * Math.PI) / 180

  const arcPath = (from, to) => {
    const x1 = cx + r * Math.cos(toRad(from))
    const y1 = cy + r * Math.sin(toRad(from))
    const x2 = cx + r * Math.cos(toRad(to))
    const y2 = cy + r * Math.sin(toRad(to))
    const large = Math.abs(to - from) > 180 ? 1 : 0
    return `M ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2}`
  }

  const scoreEnd = startAngle + (animated / 100) * totalArc

  // Tick marks
  const ticks = [0, 25, 50, 75, 100]

  return (
    <div className="flex flex-col items-center">
      <svg width={size} height={size + 10} viewBox={`0 0 ${size} ${size + 10}`}>
        {/* Background arc */}
        <path
          d={arcPath(startAngle, endAngle)}
          fill="none"
          stroke="var(--fp-border)"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
        />
        {/* Gradient segments */}
        {[
          { from: startAngle, to: startAngle + totalArc * 0.3, color: '#ef4444' },
          { from: startAngle + totalArc * 0.3, to: startAngle + totalArc * 0.5, color: '#f97316' },
          { from: startAngle + totalArc * 0.5, to: startAngle + totalArc * 0.7, color: '#f59e0b' },
          { from: startAngle + totalArc * 0.7, to: startAngle + totalArc * 0.85, color: '#22d3ee' },
          { from: startAngle + totalArc * 0.85, to: endAngle, color: '#10b981' },
        ].map((seg, i) => (
          <path
            key={i}
            d={arcPath(seg.from, seg.to)}
            fill="none"
            stroke={seg.color}
            strokeWidth={strokeWidth - 4}
            strokeLinecap="butt"
            opacity="0.25"
          />
        ))}
        {/* Score arc */}
        {animated > 0 && (
          <path
            d={arcPath(startAngle, scoreEnd)}
            fill="none"
            stroke={color}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            style={{ filter: `drop-shadow(0 0 8px ${color}80)` }}
          />
        )}
        {/* Tick marks */}
        {ticks.map((t) => {
          const angle = startAngle + (t / 100) * totalArc
          const inner = r - strokeWidth / 2 - 6
          const outer = r + strokeWidth / 2 + 2
          const x1 = cx + inner * Math.cos(toRad(angle))
          const y1 = cy + inner * Math.sin(toRad(angle))
          const x2 = cx + outer * Math.cos(toRad(angle))
          const y2 = cy + outer * Math.sin(toRad(angle))
          return <line key={t} x1={x1} y1={y1} x2={x2} y2={y2} stroke="var(--fp-border)" strokeWidth={2} />
        })}
        {/* Score number */}
        <text
          x={cx}
          y={cy - 8}
          textAnchor="middle"
          fontSize="42"
          fontWeight="800"
          fill={color}
          fontFamily="system-ui"
          style={{ filter: `drop-shadow(0 0 12px ${color}60)` }}
        >
          {animated}
        </text>
        <text x={cx} y={cy + 16} textAnchor="middle" fontSize="13" fill="var(--fp-text-subtle)" fontFamily="system-ui">
          out of 100
        </text>
        {/* Labels */}
        <text x={18} y={cy + 42} textAnchor="middle" fontSize="10" fill="var(--fp-text-muted)">0</text>
        <text x={size - 18} y={cy + 42} textAnchor="middle" fontSize="10" fill="var(--fp-text-muted)">100</text>
      </svg>
      {/* Category badge */}
      <span
        className="mt-2 px-5 py-1.5 rounded-full text-sm font-bold tracking-wide"
        style={{ background: `${color}22`, color, border: `1.5px solid ${color}55` }}
      >
        {category}
      </span>
    </div>
  )
}

// ── Factor bar ────────────────────────────────────────────────────────────────
function FactorBar({ factor }) {
  const statusConfig = {
    good:     { color: '#10b981', bg: 'bg-emerald-500', label: 'Good' },
    warning:  { color: '#f59e0b', bg: 'bg-amber-500',   label: 'Fair' },
    critical: { color: '#ef4444', bg: 'bg-red-500',     label: 'Needs Work' },
  }
  const cfg = statusConfig[factor.status] || statusConfig.warning

  return (
    <div className="fp-card-sm p-4">
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <span
            className="text-xs font-semibold px-2 py-0.5 rounded-full"
            style={{ background: `${cfg.color}20`, color: cfg.color }}
          >
            {cfg.label}
          </span>
          <span className="text-sm text-primary-dyn font-medium">{factor.name}</span>
        </div>
        <span className="text-sm font-bold" style={{ color: cfg.color }}>
          {factor.score.toFixed(0)}/100
        </span>
      </div>
      {/* Progress bar */}
      <div className="fp-progress mb-2">
        <div className="fp-progress-bar" style={{ width: `${factor.score}%`, backgroundColor: cfg.color, transition: "width 1s ease" }} />
      </div>
      <p className="text-xs text-subtle-dyn">{factor.detail}</p>
      <p className="text-xs text-subtle-dyn mt-0.5">Weight: {(factor.weight * 100).toFixed(0)}%</p>
    </div>
  )
}

// ── Suggestion card ───────────────────────────────────────────────────────────
const SUGGESTION_ICONS = ['💡', '🎯', '📈', '🛡️', '⚡']

function SuggestionCard({ text, index }) {
  return (
    <div className="fp-card-sm p-4 flex gap-3 items-start hover:shadow-md transition-shadow">
      <span className="text-xl mt-0.5 flex-shrink-0">{SUGGESTION_ICONS[index % SUGGESTION_ICONS.length]}</span>
      <p className="text-sm text-primary-dyn leading-relaxed">{text}</p>
    </div>
  )
}

// ── Metric pill ───────────────────────────────────────────────────────────────
function MetricPill({ label, value }) {
  return (
    <div className="fp-card-sm px-3 py-2.5 text-center">
      <div className="text-xs text-subtle-dyn mb-0.5">{label}</div>
      <div className="text-sm font-semibold text-primary-dyn">{value}</div>
    </div>
  )
}

const fmt = (n) => '₹' + Number(n).toLocaleString('en-IN', { maximumFractionDigits: 0 })
const pct = (n) => `${Number(n).toFixed(1)}%`

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function HealthScorePage() {
  const [data, setData]       = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError]     = useState('')
  const [showMetrics, setShowMetrics] = useState(false)

  useEffect(() => {
    getHealthScore()
      .then(setData)
      .catch((e) => setError(e?.response?.data?.detail || 'Failed to load health score'))
      .finally(() => setLoading(false))
  }, [])

  return (
    <AppShell>

      <div className="fp-page mx-auto space-y-6" style={{ maxWidth: "1050px" }}>
        {/* Page header */}
        <div className="fp-page-header" style={{ marginBottom: 0 }}>
          <div>
            <h1 className="fp-page-title">🏦 Financial Health Score</h1>
            <p className="fp-page-sub">AI-powered analysis of your financial wellbeing based on your real data</p>
          </div>
        </div>

        {loading && (
          <div className="flex flex-col items-center justify-center py-24 gap-4">
            <div className="fp-spinner" />
            <p className="text-muted-dyn text-sm">Computing your financial health score…</p>
          </div>
        )}

        {error && <div className="alert alert-error text-sm">{error}</div>}

        {data && (
          <div className="space-y-8">
            {/* ── Score + Factors row ─────────────────────────────────────── */}
            <div className="grid grid-cols-1 md:grid-cols-5 gap-6">
              {/* Gauge card */}
              <div className="md:col-span-2 fp-card p-6 flex flex-col items-center justify-center" style={{ background: "linear-gradient(135deg, var(--fp-surface-2), var(--fp-surface))" }}>
                <ScoreGauge
                  score={data.overall_score}
                  color={data.category_color}
                  category={data.category}
                />
                <p className="text-xs text-subtle-dyn mt-3 text-center">
                  Computed on {new Date(data.computed_at).toLocaleDateString('en-IN', {
                    day: 'numeric', month: 'long', year: 'numeric'
                  })}
                </p>
              </div>

              {/* Factors */}
              <div className="md:col-span-3 space-y-3">
                <h2 className="fp-section-title mb-3">Contributing Factors</h2>
                {data.factors.map((f) => (
                  <FactorBar key={f.name} factor={f} />
                ))}
              </div>
            </div>

            {/* ── AI Suggestions ──────────────────────────────────────────── */}
            <div className="fp-card p-6" style={{ background: "linear-gradient(135deg, var(--fp-accent-light), var(--fp-surface))" }}>
              <div className="flex items-center gap-2 mb-4">
                <span className="text-lg">🤖</span>
                <h2 className="text-base font-semibold text-primary-dyn">AI-Personalised Recommendations</h2>
                <span className="text-xs bg-indigo-50/60 text-accent-dyn px-2 py-0.5 rounded-full border border-indigo-300/50">
                  Powered by FinPilot AI
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {data.suggestions.map((s, i) => (
                  <SuggestionCard key={i} text={s} index={i} />
                ))}
              </div>
            </div>

            {/* ── Metrics transparency ─────────────────────────────────────── */}
            <div className="fp-card overflow-hidden" style={{ padding: 0 }}>
              <button
                onClick={() => setShowMetrics(!showMetrics)}
                className="w-full flex items-center justify-between px-6 py-4 hover:bg-surface2-dyn transition-colors"
              >
                <span className="text-sm font-medium text-body-dyn flex items-center gap-2">
                  <span>📊</span> Raw Metrics (Transparency)
                </span>
                <span className="text-subtle-dyn text-sm">{showMetrics ? '▲ Hide' : '▼ Show'}</span>
              </button>

              {showMetrics && (
                <div className="px-6 pb-6">
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                    <MetricPill label="Payment Success Rate" value={pct(data.metrics.payment_success_rate)} />
                    <MetricPill label="Overdue Obligations" value={data.metrics.overdue_count} />
                    <MetricPill label="Overdue Amount" value={fmt(data.metrics.overdue_amount)} />
                    <MetricPill label="Due in 30 Days" value={fmt(data.metrics.upcoming_30d_amount)} />
                    <MetricPill label="Monthly Burden" value={fmt(data.metrics.recurring_monthly_burden)} />
                    <MetricPill label="Total Obligations" value={data.metrics.total_obligations} />
                    <MetricPill label="Total Paid (All Time)" value={fmt(data.metrics.total_paid)} />
                    <MetricPill label="Savings Score" value={`${data.metrics.savings_score.toFixed(0)}/100`} />
                  </div>
                </div>
              )}
            </div>

            {/* ── Score legend ─────────────────────────────────────────────── */}
            <div className="grid grid-cols-5 gap-2 text-center text-xs">
              {[
                { label: 'Critical', range: '0–29', color: '#ef4444' },
                { label: 'At Risk', range: '30–49', color: '#f97316' },
                { label: 'Fair', range: '50–69', color: '#f59e0b' },
                { label: 'Good', range: '70–84', color: '#22d3ee' },
                { label: 'Excellent', range: '85–100', color: '#10b981' },
              ].map((s) => (
                <div
                  key={s.label}
                  className="rounded-lg py-2 px-1"
                  style={{ background: `${s.color}18`, border: `1px solid ${s.color}30` }}
                >
                  <div style={{ color: s.color }} className="font-semibold">{s.label}</div>
                  <div className="text-subtle-dyn mt-0.5">{s.range}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  )
}
