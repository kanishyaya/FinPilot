/**
 * NotificationsPage — Phase 5
 *
 * Sections:
 *  1. Channel toggles  (email / WhatsApp on/off)
 *  2. Phone number input (for WhatsApp)
 *  3. Reminder schedule  (which days-before to send)
 *  4. Test notification  (pick obligation + channel → fire immediately)
 *  5. Notification history log
 */
import { useEffect, useState } from 'react'
import AppShell from '../components/AppShell'
import {
  getNotificationPrefs,
  updateNotificationPrefs,
  getNotificationLogs,
  sendTestNotification,
  triggerScan,
} from '../api/notifications'
import { getObligations } from '../api/obligations'

// ── Helpers ───────────────────────────────────────────────────────────────────
const PRESET_DAYS = [
  { label: '30 days', value: 30 },
  { label: '14 days', value: 14 },
  { label: '7 days',  value: 7 },
  { label: '3 days',  value: 3 },
  { label: '1 day',   value: 1 },
  { label: 'On due date', value: 0 },
]

function parseDays(str) {
  return (str || '').split(',').map(s => parseInt(s.trim(), 10)).filter(n => !isNaN(n))
}

function serializeDays(arr) {
  return [...new Set(arr)].sort((a, b) => b - a).join(',')
}

function fmtTime(iso) {
  return new Date(iso).toLocaleString('en-IN', {
    day: 'numeric', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  })
}

const CHANNEL_ICON = { email: '📧', whatsapp: '💬' }
const TRIGGER_LABEL = {
  on_due: 'On due date',
  test: 'Test notification',
}
function triggerLabel(key) {
  if (TRIGGER_LABEL[key]) return TRIGGER_LABEL[key]
  if (key.endsWith('d_before')) return `${key.replace('d_before', '')} days before`
  if (key.startsWith('overdue_')) return `${key.replace('overdue_', '')} days overdue`
  return key
}

// ── Main component ────────────────────────────────────────────────────────────
export default function NotificationsPage() {
  const [prefs, setPrefs]           = useState(null)
  const [logs, setLogs]             = useState([])
  const [obligations, setObligations] = useState([])
  const [loading, setLoading]       = useState(true)
  const [saving, setSaving]         = useState(false)
  const [saveMsg, setSaveMsg]       = useState(null)  // {type:'ok'|'err', text}

  // Form state (mirrors prefs)
  const [emailOn,    setEmailOn]    = useState(true)
  const [waOn,       setWaOn]       = useState(false)
  const [phone,      setPhone]      = useState('')
  const [selDays,    setSelDays]    = useState([7, 1, 0])

  // Test notification
  const [testObId,   setTestObId]   = useState('')
  const [testChan,   setTestChan]   = useState('email')
  const [testStatus, setTestStatus] = useState(null)   // {type, text}
  const [testLoading, setTestLoading] = useState(false)

  // Scan
  const [scanStatus, setScanStatus] = useState(null)

  // ── Load ──────────────────────────────────────────────────────────────────
  useEffect(() => {
    Promise.all([getNotificationPrefs(), getNotificationLogs(), getObligations()])
      .then(([p, l, obs]) => {
        setPrefs(p)
        setEmailOn(p.email_notifications)
        setWaOn(p.whatsapp_notifications)
        setPhone(p.phone_number || '')
        setSelDays(parseDays(p.reminder_days))
        setLogs(l)
        setObligations(obs)
        if (obs.length && !testObId) setTestObId(String(obs[0].id))
      })
      .catch(() => setSaveMsg({ type: 'err', text: 'Failed to load notification settings.' }))
      .finally(() => setLoading(false))
  }, [])

  // ── Toggle reminder day ───────────────────────────────────────────────────
  function toggleDay(val) {
    setSelDays(prev =>
      prev.includes(val) ? prev.filter(d => d !== val) : [...prev, val]
    )
  }

  // ── Save preferences ──────────────────────────────────────────────────────
  async function handleSave(e) {
    e.preventDefault()
    setSaving(true)
    setSaveMsg(null)
    try {
      const updated = await updateNotificationPrefs({
        email_notifications: emailOn,
        whatsapp_notifications: waOn,
        phone_number: phone || null,
        reminder_days: serializeDays(selDays),
      })
      setPrefs(updated)
      setSaveMsg({ type: 'ok', text: 'Preferences saved successfully.' })
    } catch (err) {
      const detail = err.response?.data?.detail
      setSaveMsg({ type: 'err', text: Array.isArray(detail) ? detail[0]?.msg : (detail || 'Save failed.') })
    } finally {
      setSaving(false)
    }
  }

  // ── Test notification ─────────────────────────────────────────────────────
  async function handleTest() {
    if (!testObId) return
    setTestLoading(true)
    setTestStatus(null)
    try {
      await sendTestNotification(Number(testObId), testChan)
      setTestStatus({ type: 'ok', text: `Test ${testChan} notification queued! Check your inbox.` })
      // Refresh logs after a short delay
      setTimeout(() => getNotificationLogs().then(setLogs), 3000)
    } catch (err) {
      const detail = err.response?.data?.detail
      setTestStatus({ type: 'err', text: detail || 'Test notification failed.' })
    } finally {
      setTestLoading(false)
    }
  }

  // ── Manual scan trigger ───────────────────────────────────────────────────
  async function handleScan() {
    setScanStatus(null)
    try {
      await triggerScan()
      setScanStatus({ type: 'ok', text: 'Reminder scan queued. Notifications will fire shortly.' })
      setTimeout(() => getNotificationLogs().then(setLogs), 4000)
    } catch {
      setScanStatus({ type: 'err', text: 'Failed to trigger scan.' })
    }
  }

  if (loading) return (
    <AppShell>
      <div className="flex justify-center items-center h-64">
        <div className="fp-spinner" />
      </div>
    </AppShell>
  )

  return (
    <AppShell>

      <div className="fp-page mx-auto space-y-6" style={{ maxWidth: "800px" }}>

        <div className="fp-page-header" style={{ marginBottom: 0 }}>
          <div>
            <h1 className="fp-page-title">🔔 Notification Settings</h1>
            <p className="fp-page-sub">Configure when and how FinPilot reminds you about upcoming payments.</p>
          </div>
        </div>

        {/* ── Save status ───────────────────────────────────────────────── */}
        {saveMsg && (
          <div className={`alert ${saveMsg.type === 'ok' ? 'alert-success' : 'alert-error'}`}>
            {saveMsg.text}
          </div>
        )}

        {/* ── Preferences form ──────────────────────────────────────────── */}
        <form onSubmit={handleSave} className="space-y-6">

          {/* Channel toggles */}
          <Section title="Notification Channels" icon="📡">
            <div className="space-y-4">
              <ToggleRow
                icon="📧"
                title="Email Notifications"
                subtitle={`Reminders sent to ${prefs?.email}`}
                checked={emailOn}
                onChange={setEmailOn}
              />
              <ToggleRow
                icon="💬"
                title="WhatsApp Notifications"
                subtitle="Requires a valid phone number in E.164 format"
                checked={waOn}
                onChange={setWaOn}
              />
            </div>

            {/* Phone number */}
            {waOn && (
              <div className="mt-4">
                <label className="label">WhatsApp / Phone Number</label>
                <input
                  type="tel"
                  value={phone}
                  onChange={e => setPhone(e.target.value)}
                  placeholder="+919876543210"
                  className="input"
                />
                <p className="text-xs text-subtle-dyn mt-1">
                  E.164 format: country code + number, no spaces (e.g. +919876543210)
                </p>
              </div>
            )}
          </Section>

          {/* Reminder schedule */}
          <Section title="Reminder Schedule" icon="🗓️">
            <p className="text-muted-dyn text-sm mb-4">
              Choose when to receive reminders before each due date. Overdue alerts are always sent.
            </p>
            <div className="flex flex-wrap gap-2">
              {PRESET_DAYS.map(({ label, value }) => {
                const active = selDays.includes(value)
                return (
                  <button
                    key={value}
                    type="button"
                    onClick={() => toggleDay(value)}
                    className={`px-3 py-1.5 rounded-lg text-sm border font-medium transition-all ${
                      active ? 'text-white' : 'text-body-dyn'
                    }`}
                    style={active
                      ? { backgroundColor: 'var(--fp-accent)', borderColor: 'var(--fp-accent)' }
                      : { backgroundColor: 'var(--fp-surface-2)', borderColor: 'var(--fp-border-2)' }}
                  >
                    {label}
                  </button>
                )
              })}
            </div>
            {selDays.length === 0 && (
              <p className="text-amber-700 text-xs mt-2">Select at least one reminder interval.</p>
            )}
            <p className="text-subtle-dyn text-xs mt-3">
              Active: {selDays.length > 0
                ? [...selDays].sort((a,b)=>b-a).map(d => d === 0 ? 'on due date' : `${d}d before`).join(', ')
                : 'none selected'}
            </p>
          </Section>

          {/* How overdue alerts work */}
          <Section title="Overdue Alerts" icon="⚠️">
            <div className="fp-card-sm p-4 text-sm space-y-1" style={{ color: "var(--fp-text-body)" }}>
              <p>Overdue alerts fire automatically when an obligation passes its due date.</p>
              <p className="text-muted-dyn text-xs mt-2">
                Alert schedule: <span className="text-body-dyn">1 day · 3 days · 7 days · 14 days · 30 days</span> after the due date.
                Each alert fires once (duplicates are suppressed).
              </p>
            </div>
          </Section>

          <button type="submit" disabled={saving || selDays.length === 0} className="btn-primary w-full justify-center py-2.5">
            {saving ? <span className="flex items-center gap-2 justify-center"><span className="fp-spinner-sm"/> Saving…</span> : 'Save Preferences'}
          </button>
        </form>

        {/* ── Test Notification ─────────────────────────────────────────── */}
        <Section title="Send a Test Notification" icon="🧪">
          <p className="text-muted-dyn text-sm mb-4">
            Fire a notification immediately using a real obligation from your account.
            This bypasses deduplication and is for testing credentials only.
          </p>
          <div className="flex flex-col sm:flex-row gap-3">
            <select
              value={testObId}
              onChange={e => setTestObId(e.target.value)}
              className="input flex-1"
            >
              {obligations.length === 0
                ? <option value="">No obligations yet</option>
                : obligations.map(ob => (
                    <option key={ob.id} value={ob.id}>
                      {ob.name} — ₹{Number(ob.amount).toLocaleString('en-IN')}
                    </option>
                  ))
              }
            </select>
            <select
              value={testChan}
              onChange={e => setTestChan(e.target.value)}
              className="input w-full sm:w-36"
            >
              <option value="email">📧 Email</option>
              <option value="whatsapp">💬 WhatsApp</option>
            </select>
            <button
              onClick={handleTest}
              disabled={testLoading || !testObId}
              className="btn-primary px-5 py-2 rounded-xl shrink-0 disabled:opacity-50"
            >
              {testLoading ? 'Sending…' : 'Send Test'}
            </button>
          </div>
          {testStatus && (
            <div className={`alert text-sm mt-3 ${testStatus.type === 'ok' ? 'alert-success' : 'alert-error'}`}>
              {testStatus.text}
            </div>
          )}
        </Section>

        {/* ── Manual scan (dev tool) ────────────────────────────────────── */}
        <Section title="Manual Trigger (Dev)" icon="⚡">
          <p className="text-muted-dyn text-sm mb-3">
            Manually run the reminder scan right now. Useful during development
            without waiting for the hourly Celery Beat schedule.
          </p>
          <button onClick={handleScan} className="btn-secondary text-sm">
            ▶ Run Reminder Scan Now
          </button>
          {scanStatus && (
            <div className={`alert text-sm mt-3 ${scanStatus.type === 'ok' ? 'alert-success' : 'alert-error'}`}>
              {scanStatus.text}
            </div>
          )}
        </Section>

        {/* ── Notification log ──────────────────────────────────────────── */}
        <Section title="Notification History" icon="📋">
          {logs.length === 0 ? (
            <p className="text-subtle-dyn text-sm text-center py-6">No notifications sent yet.</p>
          ) : (
            <ul className="">
              {logs.map(log => (
                <li key={log.id} className="py-3 flex items-start gap-3" style={{ borderBottom: "1px solid var(--fp-border)" }}>
                  <span className="text-lg mt-0.5">{CHANNEL_ICON[log.channel] || '📣'}</span>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-primary-dyn">
                      {triggerLabel(log.trigger_key)}
                      <span className={`badge ml-2 ${log.success ? 'badge-green' : 'badge-red'}`}>
                        {log.success ? '✓ sent' : '✗ failed'}
                      </span>
                    </p>
                    <p className="text-xs text-subtle-dyn mt-0.5">
                      {log.channel} · obligation #{log.obligation_id} · {fmtTime(log.sent_at)}
                    </p>
                    {!log.success && log.error_message && (
                      <p className="text-xs text-red-700 mt-1 truncate">{log.error_message}</p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Section>

      </div>
    </AppShell>
  )
}

// ── Sub-components ────────────────────────────────────────────────────────────

function Section({ title, icon, children }) {
  return (
    <div className="fp-card p-5 space-y-4">
      <h3 className="font-semibold text-sm flex items-center gap-2">
        <span>{icon}</span> {title}
      </h3>
      {children}
    </div>
  )
}

function ToggleRow({ icon, title, subtitle, checked, onChange }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="flex items-center gap-3">
        <span className="text-xl">{icon}</span>
        <div>
          <p className="text-sm font-medium text-primary-dyn">{title}</p>
          <p className="text-xs text-subtle-dyn">{subtitle}</p>
        </div>
      </div>
      <button
        type="button"
        onClick={() => onChange(!checked)}
        className="relative inline-flex h-6 w-11 items-center rounded-full transition-colors"
        style={{ backgroundColor: checked ? 'var(--fp-accent)' : 'var(--fp-border-2)' }}
      >
        <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-6' : 'translate-x-1'
        }`} />
      </button>
    </div>
  )
}
