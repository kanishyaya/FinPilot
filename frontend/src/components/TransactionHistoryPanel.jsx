/**
 * TransactionHistoryPanel — FinPilot Phase 19 redesign.
 * Slide-in panel showing all payment records.
 */
import { useEffect, useState } from 'react'
import { getPaymentHistory } from '../api/payments'

const STATUS_CLS = {
  success:   'badge-green',
  initiated: 'badge-amber',
  failed:    'badge-red',
  refunded:  'badge-indigo',
}
const METHOD_ICON = { upi: '📲', card: '💳', netbanking: '🏦', wallet: '👛', razorpay: '💰' }

function fmt(amount) { return Number(amount).toLocaleString('en-IN', { minimumFractionDigits: 2 }) }
function fmtDate(dt) {
  if (!dt) return '—'
  return new Date(dt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

export default function TransactionHistoryPanel({ obligations, onClose }) {
  const [records, setRecords] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError]     = useState(null)

  useEffect(() => {
    getPaymentHistory()
      .then(setRecords)
      .catch(() => setError('Failed to load transaction history'))
      .finally(() => setLoading(false))
  }, [])

  const obMap = Object.fromEntries((obligations ?? []).map((o) => [o.id, o.name]))

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      style={{ background: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(4px)' }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg h-full overflow-y-auto p-6"
        style={{
          backgroundColor: 'var(--fp-surface)',
          borderLeft: '1px solid var(--fp-border)',
          boxShadow: 'var(--fp-shadow-lg)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <h3 className="text-base font-semibold" style={{ color: 'var(--fp-text-primary)' }}>Transaction History</h3>
            <p className="text-xs mt-0.5" style={{ color: 'var(--fp-text-muted)' }}>All payment records</p>
          </div>
          <button onClick={onClose} className="btn-icon">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M2 2l10 10M12 2L2 12"/>
            </svg>
          </button>
        </div>

        {loading && (
          <div className="flex flex-col items-center py-16 gap-3">
            <div className="fp-spinner" />
            <p className="text-sm" style={{ color: 'var(--fp-text-muted)' }}>Loading transactions…</p>
          </div>
        )}

        {error && <div className="alert alert-error">{error}</div>}

        {!loading && !error && records.length === 0 && (
          <div className="text-center py-16">
            <div className="text-3xl mb-3">🧾</div>
            <p className="text-sm font-medium mb-1" style={{ color: 'var(--fp-text-primary)' }}>No transactions yet</p>
            <p className="text-xs" style={{ color: 'var(--fp-text-muted)' }}>Payment history will appear here after your first transaction.</p>
          </div>
        )}

        {!loading && !error && records.length > 0 && (
          <div className="flex flex-col gap-3">
            {records.map((r) => (
              <div key={r.id} className="fp-card-sm p-4">
                <div className="flex items-start justify-between gap-2 mb-2">
                  <p className="font-semibold text-sm truncate" style={{ color: 'var(--fp-text-primary)' }}>
                    {obMap[r.obligation_id] ?? `Obligation #${r.obligation_id}`}
                  </p>
                  <span className={`badge ${STATUS_CLS[r.payment_status] ?? 'badge-neutral'} flex-shrink-0 capitalize`}>
                    {r.payment_status}
                  </span>
                </div>

                <p className="font-bold text-lg mb-2" style={{ color: 'var(--fp-accent)' }}>
                  ₹{fmt(r.amount_paid)}
                </p>

                <div className="text-xs flex flex-wrap gap-x-3 gap-y-0.5" style={{ color: 'var(--fp-text-muted)' }}>
                  {r.paid_on && <span>Paid {fmtDate(r.paid_on)}</span>}
                  {r.payment_method && (
                    <span>{METHOD_ICON[r.payment_method] ?? '💳'} {r.payment_method}</span>
                  )}
                  {r.razorpay_payment_id && (
                    <span className="font-mono truncate max-w-[180px]" title={r.razorpay_payment_id}>
                      {r.razorpay_payment_id}
                    </span>
                  )}
                  {!r.razorpay_payment_id && r.transaction_ref && (
                    <span className="font-mono">{r.transaction_ref}</span>
                  )}
                </div>

                {r.note && (
                  <p className="text-xs mt-1 italic" style={{ color: 'var(--fp-text-subtle)' }}>{r.note}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
