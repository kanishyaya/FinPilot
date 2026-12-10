/**
 * PaymentsPage — Phase 8: Payment Gateway Integration.
 *
 * New features (Phase 8):
 *  - "Pay Now" button on unpaid obligations → opens Razorpay Checkout
 *  - Payment result modal (success / failed state)
 *  - "Transaction History" slide-in panel showing all payment records
 *
 * Preserved from Phase 1–7:
 *  - Obligation list with status badges and filters
 *  - Add / Edit / Delete obligations
 *  - Quick "Mark as Paid" (manual)
 *  - Category management
 *  - BroadcastChannel refresh signal to Dashboard
 */
import { useEffect, useState } from 'react'
import AppShell from '../components/AppShell'
import ObligationForm from '../components/ObligationForm'
import PaymentResultModal from '../components/PaymentResultModal'
import TransactionHistoryPanel from '../components/TransactionHistoryPanel'
import { useRazorpay } from '../hooks/useRazorpay'
import { useAuth } from '../context/AuthContext'
import {
  getObligations,
  createObligation,
  updateObligation,
  updateObligationStatus,
  deleteObligation,
} from '../api/obligations'
import {
  getCategories,
  createCategory,
  deleteCategory,
} from '../api/categories'

const STATUS_BADGE = {
  upcoming: 'text-blue-700 bg-blue-50 border-blue-200',
  paid:     'text-emerald-700 bg-emerald-50/30 border-emerald-200',
  overdue:  'text-red-700 bg-red-50 border-red-200',
}

const FILTER_TABS = ['all', 'upcoming', 'overdue', 'paid']

export default function PaymentsPage() {
  const { user } = useAuth()
  const { openCheckout } = useRazorpay()

  const [obligations, setObligations] = useState([])
  const [categories,  setCategories]  = useState([])
  const [filter,      setFilter]      = useState('all')
  const [loading,     setLoading]     = useState(true)
  const [error,       setError]       = useState(null)

  // Form panel
  const [showForm,    setShowForm]    = useState(false)
  const [editTarget,  setEditTarget]  = useState(null)
  const [formLoading, setFormLoading] = useState(false)
  const [formError,   setFormError]   = useState(null)

  // Delete confirmation
  const [deleteId, setDeleteId] = useState(null)

  // Category quick-add
  const [showCatForm, setShowCatForm] = useState(false)
  const [catName,     setCatName]     = useState('')
  const [catIcon,     setCatIcon]     = useState('💳')
  const [catLoading,  setCatLoading]  = useState(false)

  // ── Phase 8: Payment gateway state ───────────────────────────────────────
  const [payingId,      setPayingId]      = useState(null)   // obligation being paid
  const [paymentResult, setPaymentResult] = useState(null)   // result modal data
  const [showHistory,   setShowHistory]   = useState(false)  // transaction panel

  // ── Load data ─────────────────────────────────────────────────────────────
  function notifyDashboard() {
    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel('fp_obligations')
      bc.postMessage('refresh')
      bc.close()
    }
  }

  async function loadAll() {
    try {
      const [obs, cats] = await Promise.all([getObligations(), getCategories()])
      setObligations(obs)
      setCategories(cats)
    } catch {
      setError('Failed to load data')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { loadAll() }, [])

  // ── Filtered view ─────────────────────────────────────────────────────────
  const filtered = filter === 'all'
    ? obligations
    : obligations.filter((o) => o.status === filter)

  // ── Obligation CRUD ───────────────────────────────────────────────────────
  async function handleFormSubmit(payload) {
    setFormLoading(true)
    setFormError(null)
    try {
      if (editTarget) {
        const updated = await updateObligation(editTarget.id, payload)
        setObligations((prev) => prev.map((o) => (o.id === updated.id ? updated : o)))
      } else {
        const created = await createObligation(payload)
        setObligations((prev) => [...prev, created])
      }
      setShowForm(false)
      setEditTarget(null)
      notifyDashboard()
    } catch (err) {
      setFormError(err.response?.data?.detail ?? 'Save failed')
    } finally {
      setFormLoading(false)
    }
  }

  async function handleMarkPaid(id) {
    try {
      const updated = await updateObligationStatus(id, 'paid')
      setObligations((prev) => prev.map((o) => (o.id === updated.id ? updated : o)))
      notifyDashboard()
    } catch {
      alert('Failed to update status')
    }
  }

  async function handleDelete(id) {
    try {
      await deleteObligation(id)
      setObligations((prev) => prev.filter((o) => o.id !== id))
      notifyDashboard()
    } catch {
      alert('Delete failed')
    } finally {
      setDeleteId(null)
    }
  }

  // ── Category handlers ─────────────────────────────────────────────────────
  async function handleAddCategory(e) {
    e.preventDefault()
    if (!catName.trim()) return
    setCatLoading(true)
    try {
      const cat = await createCategory({ name: catName.trim(), icon: catIcon })
      setCategories((prev) => [...prev, cat])
      setCatName('')
      setCatIcon('💳')
      setShowCatForm(false)
    } catch {
      alert('Failed to add category')
    } finally {
      setCatLoading(false)
    }
  }

  async function handleDeleteCategory(id) {
    if (!confirm('Delete this category? Obligations using it will become uncategorized.')) return
    try {
      await deleteCategory(id)
      setCategories((prev) => prev.filter((c) => c.id !== id))
    } catch {
      alert('Failed to delete category')
    }
  }

  function catLabel(catId) {
    const c = categories.find((c) => c.id === catId)
    return c ? `${c.icon} ${c.name}` : null
  }

  // ── Phase 8: Razorpay payment handler ────────────────────────────────────
  async function handlePayNow(ob) {
    setPayingId(ob.id)
    setPaymentResult(null)

    const result = await openCheckout({
      obligationId: ob.id,
      userName:    user?.name  ?? '',
      userEmail:   user?.email ?? '',
      userContact: '',
    })

    setPayingId(null)

    // Enrich result with the obligation name for the modal
    const enriched = { ...result, obligationName: ob.name }
    setPaymentResult(enriched)

    // If payment succeeded, refresh obligations (status → paid)
    if (result.success) {
      await loadAll()
      notifyDashboard()
    }
  }

  const STATUS_BADGE_CLS = {
    upcoming: 'badge-blue',
    paid:     'badge-green',
    overdue:  'badge-red',
  }

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <AppShell>
      <div className="fp-page mx-auto space-y-5" style={{ maxWidth: '900px' }}>

        {/* Page header */}
        <div className="fp-page-header">
          <div>
            <h1 className="fp-page-title">Payment Obligations</h1>
            <p className="fp-page-sub">Manage and track all your recurring payments</p>
          </div>
          <div className="flex gap-2">
            <button onClick={() => setShowHistory(true)} className="btn-secondary text-sm">
              📋 Transactions
            </button>
            <button
              onClick={() => { setEditTarget(null); setFormError(null); setShowForm(true) }}
              className="btn-primary"
            >
              + Add Obligation
            </button>
          </div>
        </div>

        {/* Category chips */}
        <div className="fp-card p-4">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-medium mr-1" style={{ color: 'var(--fp-text-muted)' }}>Categories:</span>
            {categories.map((c) => (
              <span key={c.id} className="badge badge-neutral flex items-center gap-1 py-1">
                {c.icon} {c.name}
                <button
                  onClick={() => handleDeleteCategory(c.id)}
                  className="ml-0.5 hover:text-red-500 transition-colors leading-none"
                  style={{ color: 'var(--fp-text-subtle)' }}
                >×</button>
              </span>
            ))}
            <button
              onClick={() => setShowCatForm((v) => !v)}
              className="badge badge-indigo py-1 cursor-pointer hover:opacity-80 transition-opacity"
            >
              + Add Category
            </button>
          </div>

          {showCatForm && (
            <form onSubmit={handleAddCategory} className="mt-3 pt-3 flex items-center gap-3 flex-wrap" style={{ borderTop: '1px solid var(--fp-border)' }}>
              <input value={catIcon} onChange={(e) => setCatIcon(e.target.value)} className="input w-14 text-center text-lg" maxLength={4} placeholder="💳" />
              <input value={catName} onChange={(e) => setCatName(e.target.value)} className="input flex-1 min-w-[150px]" placeholder="Category name" required />
              <button type="submit" disabled={catLoading} className="btn-primary">{catLoading ? 'Adding…' : 'Add'}</button>
              <button type="button" onClick={() => setShowCatForm(false)} className="btn-ghost">Cancel</button>
            </form>
          )}
        </div>

        {/* Filter tabs */}
        <div className="flex gap-2 flex-wrap">
          {FILTER_TABS.map((tab) => (
            <button
              key={tab}
              onClick={() => setFilter(tab)}
              className="px-4 py-2 rounded-lg text-sm capitalize transition-colors font-medium"
              style={filter === tab
                ? { backgroundColor: 'var(--fp-accent)', color: '#fff' }
                : { backgroundColor: 'var(--fp-surface)', color: 'var(--fp-text-muted)', border: '1px solid var(--fp-border)' }
              }
            >
              {tab}
            </button>
          ))}
        </div>

        {/* Loading / error */}
        {loading && (
          <div className="flex items-center gap-3 py-8 justify-center">
            <div className="fp-spinner" />
            <span className="text-sm" style={{ color: 'var(--fp-text-muted)' }}>Loading obligations…</span>
          </div>
        )}
        {error && <div className="alert alert-error">{error}</div>}

        {/* Obligation list */}
        {!loading && !error && (
          <>
            {filtered.length === 0 ? (
              <div className="fp-card p-10 text-center">
                <div className="text-3xl mb-3">📭</div>
                <p className="font-medium text-sm mb-1" style={{ color: 'var(--fp-text-primary)' }}>
                  No {filter === 'all' ? '' : filter} obligations
                </p>
                <p className="text-xs" style={{ color: 'var(--fp-text-muted)' }}>
                  {filter === 'all' ? 'Add your first obligation to get started.' : `You have no ${filter} obligations right now.`}
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {filtered.map((ob) => (
                  <div key={ob.id} className="fp-card p-4 flex flex-col sm:flex-row sm:items-center gap-4 hover:shadow-md transition-shadow">
                    <div className="w-10 h-10 rounded-xl flex items-center justify-center text-xl flex-shrink-0" style={{ background: 'var(--fp-surface-2)' }}>
                      {ob.category_icon || '💳'}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <p className="font-semibold text-sm truncate" style={{ color: 'var(--fp-text-primary)' }}>{ob.name}</p>
                        <span className={`badge ${STATUS_BADGE_CLS[ob.status] || 'badge-neutral'}`}>{ob.status}</span>
                      </div>
                      <div className="text-xs flex flex-wrap gap-x-3 gap-y-0.5" style={{ color: 'var(--fp-text-muted)' }}>
                        <span>Due {new Date(ob.due_date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                        <span className="capitalize">{ob.frequency.replace('_', '-')}</span>
                        {ob.category_id && <span>{catLabel(ob.category_id)}</span>}
                        {ob.description && <span className="italic opacity-70">{ob.description}</span>}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0 flex-wrap">
                      <span className="font-bold text-base" style={{ color: 'var(--fp-text-primary)' }}>
                        {ob.currency} {Number(ob.amount).toLocaleString('en-IN')}
                      </span>
                      {ob.status !== 'paid' && (
                        <button onClick={() => handlePayNow(ob)} disabled={payingId === ob.id} className="btn-primary text-xs py-1.5 px-3">
                          {payingId === ob.id ? 'Opening…' : '💳 Pay Now'}
                        </button>
                      )}
                      {ob.status !== 'paid' && (
                        <button onClick={() => handleMarkPaid(ob.id)} className="btn-secondary text-xs py-1.5 px-3">
                          ✓ Paid
                        </button>
                      )}
                      <button onClick={() => { setEditTarget(ob); setFormError(null); setShowForm(true) }} className="btn-ghost text-xs py-1.5 px-2.5">
                        Edit
                      </button>
                      <button onClick={() => setDeleteId(ob.id)} className="btn-danger text-xs py-1.5 px-2.5">
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {/* Slide-in obligation form */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex justify-end" style={{ background: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(4px)' }} onClick={() => setShowForm(false)}>
          <div
            className="h-full overflow-y-auto p-6 w-full max-w-md"
            style={{ backgroundColor: 'var(--fp-surface)', borderLeft: '1px solid var(--fp-border)', boxShadow: 'var(--fp-shadow-lg)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-lg font-semibold" style={{ color: 'var(--fp-text-primary)' }}>{editTarget ? 'Edit Obligation' : 'New Obligation'}</h3>
              <button onClick={() => setShowForm(false)} className="btn-icon">
                <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M2 2l10 10M12 2L2 12"/></svg>
              </button>
            </div>
            {formError && <div className="alert alert-error mb-4 text-sm">{formError}</div>}
            <ObligationForm
              initialData={editTarget}
              categories={categories}
              onSubmit={handleFormSubmit}
              onCancel={() => { setShowForm(false); setEditTarget(null) }}
              loading={formLoading}
            />
          </div>
        </div>
      )}

      {/* Delete confirmation modal */}
      {deleteId && (
        <div className="fp-modal-overlay">
          <div className="fp-modal p-6">
            <h3 className="text-base font-semibold mb-2" style={{ color: 'var(--fp-text-primary)' }}>Delete obligation?</h3>
            <p className="text-sm mb-5" style={{ color: 'var(--fp-text-muted)' }}>
              This will permanently delete the obligation and all associated payment history. This cannot be undone.
            </p>
            <div className="flex gap-3">
              <button onClick={() => handleDelete(deleteId)} className="btn-danger flex-1 justify-center">Yes, delete</button>
              <button onClick={() => setDeleteId(null)} className="btn-secondary flex-1 justify-center">Cancel</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Phase 8: Payment Result Modal ── */}
      <PaymentResultModal
        result={paymentResult}
        onClose={() => setPaymentResult(null)}
        onRetry={paymentResult && !paymentResult.success
          ? () => {
              const ob = obligations.find((o) => o.name === paymentResult.obligationName)
              if (ob) { setPaymentResult(null); handlePayNow(ob) }
            }
          : null}
      />

      {/* ── Phase 8: Transaction History Panel ── */}
      {showHistory && (
        <TransactionHistoryPanel
          obligations={obligations}
          onClose={() => setShowHistory(false)}
        />
      )}
    </AppShell>
  )
}
