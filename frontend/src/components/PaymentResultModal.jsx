/**
 * PaymentResultModal — FinPilot Phase 19 redesign.
 */
export default function PaymentResultModal({ result, onClose, onRetry }) {
  if (!result) return null
  const success = result.success

  return (
    <div className="fp-modal-overlay">
      <div className="fp-modal p-7 text-center max-w-xs">
        <div
          className="w-16 h-16 rounded-full flex items-center justify-center text-3xl mx-auto mb-4"
          style={{
            backgroundColor: success ? 'var(--fp-success-light)' : 'var(--fp-danger-light)',
            border: `2px solid ${success ? 'var(--fp-success)' : 'var(--fp-danger)'}`,
          }}
        >
          {success ? '✓' : '✕'}
        </div>

        <h3 className="text-base font-semibold mb-1" style={{ color: success ? 'var(--fp-success)' : 'var(--fp-danger)' }}>
          {success ? 'Payment Successful' : 'Payment Failed'}
        </h3>
        <p className="text-sm mb-4" style={{ color: 'var(--fp-text-muted)' }}>{result.message}</p>

        {success && result.paymentHistoryId && (
          <div className="fp-card-sm p-3 text-xs text-left mb-5" style={{ gap: '0.5rem', display: 'flex', flexDirection: 'column' }}>
            <div className="flex justify-between gap-2">
              <span style={{ color: 'var(--fp-text-muted)' }}>Transaction ref</span>
              <span className="font-mono" style={{ color: 'var(--fp-text-primary)' }}>
                {result.razorpayPaymentId ?? `#${result.paymentHistoryId}`}
              </span>
            </div>
            {result.obligationName && (
              <div className="flex justify-between gap-2">
                <span style={{ color: 'var(--fp-text-muted)' }}>Obligation</span>
                <span style={{ color: 'var(--fp-text-primary)' }}>{result.obligationName}</span>
              </div>
            )}
          </div>
        )}

        <div className="flex gap-3">
          {!success && onRetry && (
            <button onClick={onRetry} className="btn-primary flex-1 justify-center">Retry</button>
          )}
          <button
            onClick={onClose}
            className="flex-1 py-2 rounded-lg text-sm font-medium transition-colors"
            style={success
              ? { backgroundColor: 'var(--fp-success)', color: '#fff' }
              : { backgroundColor: 'var(--fp-surface-2)', color: 'var(--fp-text-body)', border: '1px solid var(--fp-border)' }
            }
          >
            {success ? 'Done' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  )
}
