/**
 * Phase 6 — AI Financial Assistant Chat Page
 *
 * Conversational interface for asking natural-language questions about
 * the authenticated user's financial data.
 *
 * Features:
 * - Full conversation history (session-scoped, not persisted)
 * - Suggested starter prompts
 * - Loading skeleton while waiting for AI reply
 * - Error handling with user-friendly messages
 * - Auto-scroll to latest message
 * - Keyboard shortcut: Enter to send, Shift+Enter for newline
 */
import { useState, useRef, useEffect, useCallback } from 'react'
import AppShell from '../components/AppShell'
import GmailImportModal from '../components/GmailImportModal'
import { sendChatMessage, extractBills, confirmBills } from '../api/chat'
import { getCategories } from '../api/categories'
import { getGmailStatus, getGmailAuthUrl, disconnectGmail } from '../api/gmail'

// ── Suggested prompts shown when the chat is empty ───────────────────────────
const SUGGESTED_PROMPTS = [
  "What payments are coming up this month?",
  "Do I have any overdue bills?",
  "How much did I spend in October?",
  "What's my total outstanding balance?",
  "Show me my spending by category",
  "What's my payment history?",
]

// ── Individual message bubble ─────────────────────────────────────────────────
function MessageBubble({ role, content, isLoading }) {
  const isUser = role === 'user'

  if (isLoading) {
    return (
      <div className="flex gap-3 items-start">
        <div className="w-8 h-8 rounded-full bg-indigo-600 flex items-center justify-center flex-shrink-0 text-sm">
          🤖
        </div>
        <div className="rounded-2xl rounded-tl-sm border px-4 py-3 max-w-[80%]">
          <div className="flex gap-1 items-center h-5">
            <span className="w-2 h-2 bg-indigo-500 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
            <span className="w-2 h-2 bg-indigo-500 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
            <span className="w-2 h-2 bg-indigo-500 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className={`flex gap-3 items-start ${isUser ? 'flex-row-reverse' : ''}`}>
      {/* Avatar */}
      <div className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 text-sm font-semibold
        ${isUser ? 'bg-surface2-dyn text-muted-dyn' : 'bg-indigo-600 text-white'}`}>
        {isUser ? '👤' : '🤖'}
      </div>

      {/* Bubble */}
      <div className={`px-4 py-3 rounded-2xl max-w-[80%] text-sm leading-relaxed whitespace-pre-wrap
        ${isUser
          ? 'bg-indigo-600 text-white rounded-tr-sm'
          : 'bg-surface2-dyn text-primary-dyn rounded-tl-sm'
        }`}>
        {content}
      </div>
    </div>
  )
}

function extractErrorDetail(err) {
  const rawDetail = err?.response?.data?.detail
  if (typeof rawDetail === 'string') return rawDetail
  if (Array.isArray(rawDetail)) {
    return rawDetail.map((d) => d?.msg || JSON.stringify(d)).join(', ')
  }
  if (rawDetail != null) return JSON.stringify(rawDetail)
  return err?.message || 'Unknown error'
}

const FREQUENCIES = ['one_time', 'weekly', 'monthly', 'quarterly', 'yearly']
const STATUSES = ['upcoming', 'paid', 'overdue']

// ── Bill Review Panel ─────────────────────────────────────────────────────────
function BillReviewPanel({
  items,
  warnings,
  categories,
  isConfirming,
  onChangeItem,
  onToggleSelect,
  onConfirm,
  onCancel,
}) {
  const selectedCount = items.filter((i) => i.selected).length
  const hasIncompleteSelected = items.some(
    (i) => i.selected && (!i.name?.trim() || !i.amount || Number(i.amount) <= 0 || !i.due_date || !i.currency?.trim() || !i.frequency)
  )

  return (
    <div className="fp-card p-4 space-y-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <h3 className="fp-section-title">Review Extracted Obligations ({items.length})</h3>
          <p className="text-xs text-muted-dyn">
            Verify all fields before saving. Already-paid bills and potential duplicates are unchecked by default.
          </p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          disabled={isConfirming}
          className="text-xs text-muted-dyn hover:text-white px-2 py-1"
        >
          Dismiss
        </button>
      </div>

      {warnings.length > 0 && (
        <div className="alert alert-warn text-xs space-y-1">
          {warnings.map((w, idx) => (
            <p key={idx}>⚠️ {w}</p>
          ))}
        </div>
      )}

      <div className="space-y-3">
        {items.map((item) => {
          const isMissing = (field) => item.missing_fields?.includes(field) || !item[field]
          return (
            <div
              key={item.temp_id}
              className={`rounded-xl border p-3 space-y-2.5 transition-colors ${
                item.selected
                  ? 'bg-surface2-dyn border-border2-dyn'
                  : 'bg-surface2-dyn border-border-dyn opacity-70'
              }`}
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label className="flex items-center gap-2 text-sm font-medium cursor-pointer" style={{ color: "var(--fp-text-primary)" }}>
                  <input
                    type="checkbox"
                    checked={item.selected}
                    onChange={() => onToggleSelect(item.temp_id)}
                    className="rounded border-border2-dyn bg-surface-dyn text-accent-dyn"
                  />
                  <span>Include this obligation</span>
                </label>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {item.is_paid_in_statement && (
                    <span className="badge badge-green text-[11px]">
                      Already Paid
                    </span>
                  )}
                  {item.is_potential_duplicate && (
                    <span
                      title={item.duplicate_reason || 'Potential duplicate'}
                      className="text-[11px] px-2 py-0.5 rounded-full bg-amber-900/40 border border-amber-700 text-amber-300"
                    >
                      Possible Duplicate
                    </span>
                  )}
                  {item.needs_review && (
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-indigo-900/40 border border-indigo-200 text-accent-dyn">
                      Needs Review
                    </span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <div>
                  <label className="block text-muted-dyn mb-1">Name *</label>
                  <input
                    type="text"
                    value={item.name}
                    onChange={(e) => onChangeItem(item.temp_id, 'name', e.target.value)}
                    className="input text-xs py-1.5"
                  />
                </div>
                <div>
                  <label className="block text-muted-dyn mb-1">
                    Amount * {isMissing('amount') && <span className="text-amber-400">(missing)</span>}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={item.amount ?? ''}
                    onChange={(e) => onChangeItem(item.temp_id, 'amount', e.target.value)}
                    placeholder="Enter amount"
                    className={`w-full bg-surface-dyn border rounded-lg px-2.5 py-1.5 text-primary-dyn ${
                      isMissing('amount') ? 'border-amber-500' : 'border-border2-dyn'
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-muted-dyn mb-1">
                    Currency * {isMissing('currency') && <span className="text-amber-400">(missing)</span>}
                  </label>
                  <input
                    type="text"
                    maxLength={10}
                    value={item.currency ?? ''}
                    onChange={(e) => onChangeItem(item.temp_id, 'currency', e.target.value.toUpperCase())}
                    placeholder="e.g. INR"
                    className={`w-full bg-surface-dyn border rounded-lg px-2.5 py-1.5 text-primary-dyn ${
                      isMissing('currency') ? 'border-amber-500' : 'border-border2-dyn'
                    }`}
                  />
                </div>

                <div>
                  <label className="block text-muted-dyn mb-1">
                    Due Date * {isMissing('due_date') && <span className="text-amber-400">(missing)</span>}
                  </label>
                  <input
                    type="date"
                    value={item.due_date ?? ''}
                    onChange={(e) => onChangeItem(item.temp_id, 'due_date', e.target.value)}
                    className={`w-full bg-surface-dyn border rounded-lg px-2.5 py-1.5 text-primary-dyn ${
                      isMissing('due_date') ? 'border-amber-500' : 'border-border2-dyn'
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-muted-dyn mb-1">
                    Frequency * {isMissing('frequency') && <span className="text-amber-400">(missing)</span>}
                  </label>
                  <select
                    value={item.frequency ?? ''}
                    onChange={(e) => onChangeItem(item.temp_id, 'frequency', e.target.value)}
                    className={`w-full bg-surface-dyn border rounded-lg px-2.5 py-1.5 text-primary-dyn ${
                      isMissing('frequency') ? 'border-amber-500' : 'border-border2-dyn'
                    }`}
                  >
                    <option value="">Select frequency…</option>
                    {FREQUENCIES.map((f) => (
                      <option key={f} value={f}>{f.replace('_', '-')}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-muted-dyn mb-1">Status</label>
                  <select
                    value={item.status}
                    onChange={(e) => onChangeItem(item.temp_id, 'status', e.target.value)}
                    className="input text-xs py-1.5"
                  >
                    {STATUSES.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-muted-dyn mb-1">
                    Category {item.suggested_category && !item.category_id ? `(suggested: ${item.suggested_category})` : ''}
                  </label>
                  <select
                    value={item.category_id ?? ''}
                    onChange={(e) => onChangeItem(item.temp_id, 'category_id', e.target.value ? Number(e.target.value) : null)}
                    className="input text-xs py-1.5"
                  >
                    <option value="">Uncategorized</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>{c.icon} {c.name}</option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-muted-dyn mb-1">Description</label>
                  <input
                    type="text"
                    value={item.description ?? ''}
                    onChange={(e) => onChangeItem(item.temp_id, 'description', e.target.value)}
                    placeholder="Optional note"
                    className="input text-xs py-1.5"
                  />
                </div>
              </div>
            </div>
          )
        })}
      </div>

      <div className="flex items-center justify-between gap-3 pt-2 border-t border-border-dyn flex-wrap">
        <span className="text-xs text-muted-dyn">
          {selectedCount} of {items.length} selected
          {hasIncompleteSelected && ' · Fill all highlighted (*) fields before confirming'}
        </span>
        <div className="flex gap-2">
          <button type="button" onClick={onCancel} disabled={isConfirming} className="btn-secondary text-xs py-1.5">
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isConfirming || selectedCount === 0 || hasIncompleteSelected}
            className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {isConfirming ? 'Saving…' : `Confirm & Save (${selectedCount})`}
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function ChatPage() {
  const [messages, setMessages] = useState([])  // [{role, content}]
  const [input, setInput] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState(null)

  // Bill extraction & review state
  const [showBillPanel, setShowBillPanel] = useState(false)
  const [statementText, setStatementText] = useState('')
  const [selectedFile, setSelectedFile] = useState(null)
  const [isExtracting, setIsExtracting] = useState(false)
  const [extractedItems, setExtractedItems] = useState([])
  const [extractWarnings, setExtractWarnings] = useState([])
  const [isConfirming, setIsConfirming] = useState(false)
  const [categories, setCategories] = useState([])

  // Gmail integration state
  const [gmailStatus, setGmailStatus] = useState({ connected: false, email: null })
  const [gmailBusy, setGmailBusy] = useState(false)
  const [showGmailModal, setShowGmailModal] = useState(false)
  const [gmailNotice, setGmailNotice] = useState(null)

  const bottomRef = useRef(null)
  const inputRef = useRef(null)
  const fileInputRef = useRef(null)

  useEffect(() => {
    getCategories().then(setCategories).catch(() => {})
    getGmailStatus().then(setGmailStatus).catch(() => {})

    const params = new URLSearchParams(window.location.search)
    const connected = params.get('gmail_connected')
    const gmailErr = params.get('gmail_error')
    if (connected === '1') {
      setGmailNotice('Gmail connected successfully. Click "Import from Gmail" to browse bill attachments.')
      window.history.replaceState({}, '', window.location.pathname)
    } else if (gmailErr) {
      setError(gmailErr)
      window.history.replaceState({}, '', window.location.pathname)
    }
  }, [])

  // Auto-scroll to latest message
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, isLoading])

  // Focus input on mount
  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  const sendMessage = useCallback(async (text) => {
    const message = text.trim()
    if (!message || isLoading) return

    setError(null)
    setInput('')

    // Append user message immediately for responsiveness
    const userMsg = { role: 'user', content: message }
    setMessages(prev => [...prev, userMsg])
    setIsLoading(true)

    try {
      // Send current messages (before this one) as history
      const history = messages  // snapshot before state update
      const { reply } = await sendChatMessage(message, history)

      setMessages(prev => [...prev, { role: 'assistant', content: reply }])
    } catch (err) {
      const detail = extractErrorDetail(err)
      if (detail.includes('GEMINI_API_KEY')) {
        setError('The AI assistant is not configured yet. Please add your GEMINI_API_KEY to the root .env file.')
      } else if (err?.response?.status === 503) {
        setError(`AI service unavailable: ${detail}`)
      } else {
        setError('Failed to get a response. Please try again.')
      }
      // Remove the user message on failure so they can retry
      setMessages(prev => prev.slice(0, -1))
      setInput(message)  // restore input
    } finally {
      setIsLoading(false)
      inputRef.current?.focus()
    }
  }, [isLoading, messages])

  function handleFileChange(e) {
    const file = e.target.files?.[0] || null
    if (!file) return
    if (file.size > 5 * 1024 * 1024) {
      setError('File exceeds the 5 MB upload limit.')
      e.target.value = ''
      return
    }
    setError(null)
    setSelectedFile(file)
  }

  async function handleExtractBills(e) {
    e.preventDefault()
    if ((!selectedFile && !statementText.trim()) || isExtracting) return
    setError(null)
    setIsExtracting(true)

    try {
      const data = await extractBills({ file: selectedFile, statementText })
      if (!data.items || data.items.length === 0) {
        setError('No financial obligations were found in the provided bill or statement.')
        return
      }
      setExtractedItems(
        data.items.map((item) => ({
          ...item,
          selected: !item.is_paid_in_statement && !item.is_potential_duplicate,
        }))
      )
      setExtractWarnings(data.warnings || [])
      setShowBillPanel(false)
      setSelectedFile(null)
      setStatementText('')
      if (fileInputRef.current) fileInputRef.current.value = ''
    } catch (err) {
      setError(extractErrorDetail(err))
    } finally {
      setIsExtracting(false)
    }
  }

  function handleChangeExtractedItem(tempId, field, value) {
    setExtractedItems((prev) =>
      prev.map((item) => (item.temp_id === tempId ? { ...item, [field]: value } : item))
    )
  }

  function handleToggleSelectItem(tempId) {
    setExtractedItems((prev) =>
      prev.map((item) => (item.temp_id === tempId ? { ...item, selected: !item.selected } : item))
    )
  }

  async function handleConfirmBills() {
    if (isConfirming) return
    const selected = extractedItems.filter((i) => i.selected)
    if (selected.length === 0) return

    setError(null)
    setIsConfirming(true)

    try {
      const payload = selected.map((i) => ({
        name: i.name.trim(),
        description: i.description?.trim() || null,
        amount: Number(i.amount),
        currency: (i.currency || 'INR').trim().toUpperCase(),
        due_date: i.due_date,
        frequency: i.frequency,
        status: i.status || 'upcoming',
        category_id: i.category_id || null,
      }))

      const res = await confirmBills(payload)
      setExtractedItems([])
      setExtractWarnings([])
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: `✅ ${res.message}` },
      ])
      if (typeof BroadcastChannel !== 'undefined') {
        const bc = new BroadcastChannel('fp_obligations')
        bc.postMessage('refresh')
        bc.close()
      }
    } catch (err) {
      setError(extractErrorDetail(err))
    } finally {
      setIsConfirming(false)
    }
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      sendMessage(input)
    }
  }

  function handleSuggestedPrompt(prompt) {
    sendMessage(prompt)
  }

  async function handleConnectGmail() {
    if (gmailBusy) return
    setError(null)
    setGmailNotice(null)
    setGmailBusy(true)
    try {
      const { auth_url } = await getGmailAuthUrl()
      window.location.href = auth_url
    } catch (err) {
      setError(extractErrorDetail(err))
      setGmailBusy(false)
    }
  }

  async function handleDisconnectGmail() {
    if (gmailBusy) return
    setError(null)
    setGmailNotice(null)
    setGmailBusy(true)
    try {
      await disconnectGmail()
      setGmailStatus({ connected: false, email: null })
      setShowGmailModal(false)
      setGmailNotice('Gmail account disconnected.')
    } catch (err) {
      setError(extractErrorDetail(err))
    } finally {
      setGmailBusy(false)
    }
  }

  function handleGmailExtracted(data) {
    setError(null)
    setGmailNotice(null)
    setExtractedItems(
      data.items.map((item) => ({
        ...item,
        selected: !item.is_paid_in_statement && !item.is_potential_duplicate,
      }))
    )
    setExtractWarnings(data.warnings || [])
    setShowBillPanel(false)
  }

  const isEmpty = messages.length === 0 && !isLoading

  return (
    <AppShell>

      {/* Page header */}
      <div className="border-b border-border-dyn px-6 py-4 bg-surface-dyn">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 flex items-center justify-center text-lg">
              🤖
            </div>
            <div>
              <h1 className="font-semibold text-white">AI Financial Assistant</h1>
              <p className="text-xs text-muted-dyn">Powered by your real financial data · Answers are data-grounded</p>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {gmailStatus.connected ? (
              <>
                <span className="text-[11px] text-emerald-300 bg-emerald-950/60 border border-emerald-700/50 px-2.5 py-1 rounded-lg">
                  Gmail: {gmailStatus.email}
                </span>
                <button
                  type="button"
                  onClick={() => setShowGmailModal(true)}
                  className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white transition-colors"
                >
                  📧 Import from Gmail
                </button>
                <button
                  type="button"
                  onClick={handleDisconnectGmail}
                  disabled={gmailBusy}
                  className="px-2.5 py-1.5 rounded-xl bg-surface2-dyn hover:bg-border-dyn border border-border2-dyn text-xs text-body-dyn disabled:opacity-40 transition-colors"
                >
                  Disconnect
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={handleConnectGmail}
                disabled={gmailBusy}
                className="px-3 py-1.5 rounded-xl bg-surface2-dyn hover:bg-border-dyn border border-border2-dyn text-xs font-medium text-primary-dyn disabled:opacity-40 transition-colors"
              >
                {gmailBusy ? 'Connecting…' : '📧 Connect Gmail'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowBillPanel((v) => !v)}
              className="px-3 py-1.5 rounded-xl bg-surface2-dyn hover:bg-border-dyn border border-border2-dyn text-xs font-medium text-primary-dyn transition-colors"
            >
              {showBillPanel ? '✕ Close Bill Import' : '📎 Upload / Paste Bill'}
            </button>
          </div>
        </div>
      </div>

      {/* Bill Upload / Paste Panel */}
      {showBillPanel && (
        <div className="border-b border-border-dyn bg-surface-dyn px-4 py-4">
          <form onSubmit={handleExtractBills} className="max-w-3xl mx-auto space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <p className="text-xs font-medium text-primary-dyn">
                Upload a PDF bill, bill image (PNG/JPG/WEBP, max 5 MB), or paste a billing statement
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,image/png,image/jpeg,image/webp"
                onChange={handleFileChange}
                className="text-xs text-body-dyn file:mr-3 file:py-1 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-medium file:bg-indigo-600 file:text-white hover:file:bg-indigo-500"
              />
            </div>

            {selectedFile && (
              <div className="flex items-center justify-between text-xs bg-surface2-dyn border border-border-dyn rounded-lg px-3 py-1.5 text-body-dyn">
                <span>Selected file: {selectedFile.name} ({(selectedFile.size / 1024).toFixed(1)} KB)</span>
                <button
                  type="button"
                  onClick={() => { setSelectedFile(null); if (fileInputRef.current) fileInputRef.current.value = '' }}
                  className="text-muted-dyn hover:text-red-400"
                >
                  Remove
                </button>
              </div>
            )}

            <textarea
              value={statementText}
              onChange={(e) => setStatementText(e.target.value)}
              rows={3}
              placeholder="Paste billing statement text here (optional if uploading a file)…"
              className="w-full bg-surface2-dyn border border-border2-dyn rounded-xl px-3 py-2 text-xs text-primary-dyn placeholder:text-subtle-dyn focus:outline-none focus:border-indigo-500"
            />

            <div className="flex items-center justify-between gap-3 flex-wrap">
              <p className="text-[11px] text-muted-dyn">
                🔒 Privacy notice: Bill content is processed by Google Gemini to extract obligations. Review all fields before saving.
              </p>
              <button
                type="submit"
                disabled={isExtracting || (!selectedFile && !statementText.trim())}
                className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-medium text-white"
              >
                {isExtracting ? 'Extracting…' : 'Extract Obligations'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Chat area */}
      <div className="flex-1 overflow-y-auto px-4 py-6">
        <div className="max-w-3xl mx-auto space-y-5">

          {/* Welcome / empty state */}
          {isEmpty && (
            <div className="text-center py-10">
              <div className="text-5xl mb-4">💰</div>
              <h2 className="text-xl font-semibold text-white mb-2">Ask about your finances</h2>
              <p className="text-muted-dyn text-sm mb-8 max-w-md mx-auto">
                I can answer questions about your upcoming payments, overdue bills,
                spending patterns, and payment history — using your actual data.
              </p>

              {/* Suggested prompts */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-w-xl mx-auto">
                {SUGGESTED_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    onClick={() => handleSuggestedPrompt(prompt)}
                    className="text-left px-4 py-3 rounded-xl bg-surface-dyn hover:bg-surface2-dyn
                               border border-border-dyn hover:border-indigo-500 text-sm text-body-dyn
                               hover:text-white transition-all duration-150"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Messages */}
          {messages.map((msg, i) => (
            <MessageBubble key={i} role={msg.role} content={msg.content} />
          ))}

          {/* Loading indicator */}
          {isLoading && <MessageBubble role="assistant" isLoading />}

          {/* Extracted obligations review panel */}
          {extractedItems.length > 0 && (
            <BillReviewPanel
              items={extractedItems}
              warnings={extractWarnings}
              categories={categories}
              isConfirming={isConfirming}
              onChangeItem={handleChangeExtractedItem}
              onToggleSelect={handleToggleSelectItem}
              onConfirm={handleConfirmBills}
              onCancel={() => { setExtractedItems([]); setExtractWarnings([]) }}
            />
          )}

          {/* Error banner */}
          {error && (
            <div className="flex gap-3 items-start bg-red-900/40 border border-red-700/50
                            rounded-xl px-4 py-3 text-sm text-red-300">
              <span className="flex-shrink-0">⚠️</span>
              <span>{error}</span>
            </div>
          )}

          {/* Gmail success / info banner */}
          {gmailNotice && (
            <div className="flex gap-3 items-center justify-between bg-emerald-900/30 border border-emerald-700/50
                            rounded-xl px-4 py-3 text-sm text-emerald-200">
              <span>✅ {gmailNotice}</span>
              <button
                type="button"
                onClick={() => setGmailNotice(null)}
                className="text-xs text-emerald-300 hover:text-white"
              >
                Dismiss
              </button>
            </div>
          )}

          <div ref={bottomRef} />
        </div>
      </div>

      {/* Input area */}
      <div className="border-t border-border-dyn bg-surface-dyn backdrop-blur px-4 py-4">
        <div className="max-w-3xl mx-auto">
          <div className="flex gap-3 items-end">
            <div className="flex-1 bg-surface2-dyn rounded-xl border border-border2-dyn
                            focus-within:border-indigo-500 transition-colors">
              <textarea
                ref={inputRef}
                value={input}
                onChange={e => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Ask about your finances… (Enter to send, Shift+Enter for new line)"
                rows={1}
                disabled={isLoading}
                className="w-full bg-transparent text-primary-dyn placeholder:text-subtle-dyn text-sm
                           px-4 py-3 resize-none focus:outline-none leading-relaxed
                           max-h-32 overflow-y-auto disabled:opacity-50"
                style={{ minHeight: '48px' }}
                onInput={e => {
                  e.target.style.height = 'auto'
                  e.target.style.height = Math.min(e.target.scrollHeight, 128) + 'px'
                }}
              />
            </div>

            <button
              onClick={() => sendMessage(input)}
              disabled={isLoading || !input.trim()}
              className="w-11 h-11 flex-shrink-0 rounded-xl bg-indigo-600 hover:bg-indigo-500
                         disabled:opacity-40 disabled:cursor-not-allowed transition-all
                         flex items-center justify-center text-white font-medium"
              aria-label="Send message"
            >
              {isLoading ? (
                <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
              ) : (
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                </svg>
              )}
            </button>
          </div>

          <p className="text-xs text-subtle-dyn mt-2 text-center">
            Answers are based on your financial data only. Never fabricated.
          </p>
        </div>
      </div>

      <GmailImportModal
        isOpen={showGmailModal}
        gmailEmail={gmailStatus.email}
        onClose={() => setShowGmailModal(false)}
        onDisconnect={handleDisconnectGmail}
        onExtracted={handleGmailExtracted}
      />
    </AppShell>
  )
}
