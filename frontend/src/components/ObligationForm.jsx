/**
 * ObligationForm — FinPilot Phase 19 redesign.
 * Reusable form for creating and editing obligations.
 */
import { useState } from 'react'

const FREQUENCIES = [
  { value: 'one_time',  label: 'One-time' },
  { value: 'weekly',    label: 'Weekly' },
  { value: 'monthly',   label: 'Monthly' },
  { value: 'quarterly', label: 'Quarterly' },
  { value: 'yearly',    label: 'Yearly' },
]

const STATUSES = [
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'paid',     label: 'Paid' },
  { value: 'overdue',  label: 'Overdue' },
]

const DEFAULT = {
  name: '', description: '', amount: '', currency: 'INR',
  due_date: '', frequency: 'monthly', status: 'upcoming', category_id: '',
}

export default function ObligationForm({ initialData, categories, onSubmit, onCancel, loading }) {
  const init = { ...DEFAULT, ...initialData }
  if (init.category_id === null) init.category_id = ''
  if (init.amount !== '') init.amount = String(init.amount)

  const [form, setForm] = useState(init)

  function handleChange(e) {
    const { name, value } = e.target
    setForm((prev) => ({ ...prev, [name]: value }))
  }

  function handleSubmit(e) {
    e.preventDefault()
    const payload = {
      ...form,
      amount: parseFloat(form.amount),
      category_id: form.category_id ? parseInt(form.category_id) : null,
    }
    onSubmit(payload)
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div>
        <label className="label">Name</label>
        <input name="name" required value={form.name} onChange={handleChange} className="input" placeholder="e.g. Home Loan EMI"/>
      </div>

      <div>
        <label className="label">Description <span style={{ color: 'var(--fp-text-subtle)', fontWeight: 400 }}>(optional)</span></label>
        <input name="description" value={form.description} onChange={handleChange} className="input" placeholder="Any notes"/>
      </div>

      <div className="flex gap-3">
        <div className="flex-1">
          <label className="label">Amount</label>
          <input name="amount" type="number" min="0" step="0.01" required value={form.amount} onChange={handleChange} className="input" placeholder="5000"/>
        </div>
        <div className="w-24">
          <label className="label">Currency</label>
          <input name="currency" value={form.currency} onChange={handleChange} className="input" maxLength={10}/>
        </div>
      </div>

      <div>
        <label className="label">Due date</label>
        <input name="due_date" type="date" required value={form.due_date} onChange={handleChange} className="input"/>
      </div>

      <div>
        <label className="label">Frequency</label>
        <select name="frequency" value={form.frequency} onChange={handleChange} className="input">
          {FREQUENCIES.map((f) => (
            <option key={f.value} value={f.value}>{f.label}</option>
          ))}
        </select>
      </div>

      {initialData && (
        <div>
          <label className="label">Status</label>
          <select name="status" value={form.status} onChange={handleChange} className="input">
            {STATUSES.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>
        </div>
      )}

      <div>
        <label className="label">Category <span style={{ color: 'var(--fp-text-subtle)', fontWeight: 400 }}>(optional)</span></label>
        <select name="category_id" value={form.category_id} onChange={handleChange} className="input">
          <option value="">— No category —</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>{c.icon} {c.name}</option>
          ))}
        </select>
      </div>

      <div className="flex gap-3 pt-2">
        <button type="submit" disabled={loading} className="btn-primary flex-1 justify-center">
          {loading ? (
            <span className="flex items-center gap-2"><span className="fp-spinner-sm"/> Saving…</span>
          ) : initialData ? 'Save changes' : 'Add obligation'}
        </button>
        <button type="button" onClick={onCancel} className="btn-secondary flex-1 justify-center">Cancel</button>
      </div>
    </form>
  )
}
