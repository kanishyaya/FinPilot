import { useEffect, useState, useCallback } from 'react'
import { getGmailMessages, importGmailAttachment } from '../api/gmail'

function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function getErrMessage(err) {
  const detail = err?.response?.data?.detail
  if (typeof detail === 'string' && detail.trim()) return detail
  return err?.message || 'Something went wrong.'
}

export default function GmailImportModal({
  isOpen,
  gmailEmail,
  onClose,
  onDisconnect,
  onExtracted,
}) {
  const [messages, setMessages] = useState([])
  const [nextPageToken, setNextPageToken] = useState(null)
  const [pageHistory, setPageHistory] = useState([])
  const [currentPageToken, setCurrentPageToken] = useState(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [loading, setLoading] = useState(false)
  const [importingKey, setImportingKey] = useState(null)
  const [error, setError] = useState(null)

  const fetchMessages = useCallback(async (pageToken = null, query = '') => {
    setLoading(true)
    setError(null)
    try {
      const data = await getGmailMessages({
        pageToken,
        maxResults: 15,
        q: query,
      })
      setMessages(data.messages || [])
      setNextPageToken(data.next_page_token || null)
      setCurrentPageToken(pageToken)
    } catch (err) {
      setError(getErrMessage(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!isOpen) return
    setPageHistory([])
    fetchMessages(null, searchQuery)
  }, [isOpen]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!isOpen) return null

  function handleSearchSubmit(e) {
    e.preventDefault()
    setPageHistory([])
    fetchMessages(null, searchQuery)
  }

  function handleRefresh() {
    fetchMessages(currentPageToken, searchQuery)
  }

  function handleNextPage() {
    if (!nextPageToken) return
    setPageHistory((prev) => [...prev, currentPageToken])
    fetchMessages(nextPageToken, searchQuery)
  }

  function handlePrevPage() {
    if (pageHistory.length === 0) return
    const prevToken = pageHistory[pageHistory.length - 1]
    setPageHistory((prev) => prev.slice(0, -1))
    fetchMessages(prevToken, searchQuery)
  }

  async function handleImport(messageId, attachment) {
    const key = `${messageId}:${attachment.attachment_id}`
    setImportingKey(key)
    setError(null)
    try {
      const data = await importGmailAttachment(messageId, attachment.attachment_id, {
        filename: attachment.filename,
        mimeType: attachment.mime_type,
      })
      if (!data.items || data.items.length === 0) {
        setError(`No financial obligations were found in "${attachment.filename}".`)
        return
      }
      onExtracted(data)
      onClose()
    } catch (err) {
      setError(getErrMessage(err))
    } finally {
      setImportingKey(null)
    }
  }

  return (
    <div className="fp-modal-overlay">
      <div style={{ backgroundColor: "var(--fp-surface)", border: "1px solid var(--fp-border)", borderRadius: "1.25rem", width: "100%", maxWidth: "56rem", maxHeight: "85vh", display: "flex", flexDirection: "column", boxShadow: "var(--fp-shadow-lg)" }}>
        {/* Header */}
        <div className="px-5 py-4 flex items-center justify-between gap-3 flex-wrap" style={{ borderBottom: "1px solid var(--fp-border)" }}>
          <div>
            <h2 className="fp-section-title">Import Bill from Gmail</h2>
            <p className="text-xs text-muted-dyn">
              Connected as <span style={{ color: "var(--fp-accent)", fontWeight: 500 }}>{gmailEmail}</span> · Read-only access
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleRefresh}
              disabled={loading || Boolean(importingKey)}
              className="px-3 py-1.5 rounded-lg bg-surface2-dyn hover:bg-border-dyn text-xs text-primary-dyn disabled:opacity-40"
            >
              ↻ Refresh
            </button>
            <button
              type="button"
              onClick={onDisconnect}
              disabled={loading || Boolean(importingKey)}
              className="px-3 py-1.5 rounded-lg bg-red-50/50 hover:bg-red-50/60 border border-red-200/50 text-xs text-red-600 disabled:opacity-40"
            >
              Disconnect
            </button>
            <button
              type="button"
              onClick={onClose}
              disabled={Boolean(importingKey)}
              className="px-2.5 py-1.5 rounded-lg bg-surface2-dyn hover:bg-border-dyn text-xs text-body-dyn disabled:opacity-40"
              aria-label="Close modal"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Search bar */}
        <form onSubmit={handleSearchSubmit} className="px-5 py-3 border-b border-border-dyn flex gap-2">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter emails (e.g. has:attachment, invoice, electricity)…"
            className="flex-1 bg-surface2-dyn border border-border2-dyn rounded-lg px-3 py-1.5 text-xs text-primary-dyn placeholder:text-subtle-dyn focus:outline-none focus:border-indigo-500"
          />
          <button
            type="submit"
            disabled={loading}
            className="btn-primary px-3 py-1.5 rounded-lg   text-xs font-medium text-white disabled:opacity-40"
          >
            Search
          </button>
        </form>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
          {error && (
            <div className="bg-red-50/40 border border-red-200/50 rounded-xl px-4 py-2.5 text-xs text-red-600">
              ⚠️ {error}
            </div>
          )}

          {loading ? (
            <div className="py-12 text-center text-sm text-muted-dyn">
              Fetching recent emails from Gmail…
            </div>
          ) : messages.length === 0 ? (
            <div className="py-12 text-center text-sm text-muted-dyn">
              No emails found. Try clearing your filter or refreshing.
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className="bg-surface2-dyn border border-border-dyn rounded-xl p-3.5 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-primary-dyn truncate">{msg.subject}</p>
                    <p className="text-xs text-muted-dyn truncate">{msg.sender}</p>
                  </div>
                  <span className="text-[11px] text-subtle-dyn flex-shrink-0">{msg.date}</span>
                </div>

                {msg.attachments.length > 0 ? (
                  <div className="pt-1 space-y-1.5">
                    {msg.attachments.map((att) => {
                      const key = `${msg.id}:${att.attachment_id}`
                      const isImporting = importingKey === key
                      return (
                        <div
                          key={att.attachment_id}
                          className="flex items-center justify-between gap-2 bg-surface-dyn border border-border-dyn rounded-lg px-3 py-2"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-primary-dyn truncate">
                              📎 {att.filename}
                            </p>
                            <p className="text-[11px] text-muted-dyn">
                              {att.mime_type} · {formatBytes(att.size)}
                            </p>
                          </div>
                          {att.supported ? (
                            <button
                              type="button"
                              onClick={() => handleImport(msg.id, att)}
                              disabled={Boolean(importingKey)}
                              className="btn-primary px-3 py-1 rounded-lg   disabled:opacity-40 text-xs font-medium text-white flex-shrink-0"
                            >
                              {isImporting ? 'Extracting…' : 'Import'}
                            </button>
                          ) : (
                            <span className="text-[11px] text-subtle-dyn px-2 py-0.5 rounded bg-surface2-dyn border border-border-dyn flex-shrink-0">
                              Unsupported
                            </span>
                          )}
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <p className="text-[11px] text-subtle-dyn">No attachments</p>
                )}
              </div>
            ))
          )}
        </div>

        {/* Footer / Pagination */}
        <div className="px-5 py-3 border-t border-border-dyn flex items-center justify-between text-xs text-muted-dyn">
          <span>Select a PDF or image attachment to extract obligations for review.</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrevPage}
              disabled={loading || pageHistory.length === 0 || Boolean(importingKey)}
              className="px-3 py-1.5 rounded-lg bg-surface2-dyn hover:bg-border-dyn text-primary-dyn disabled:opacity-40"
            >
              ← Prev
            </button>
            <button
              type="button"
              onClick={handleNextPage}
              disabled={loading || !nextPageToken || Boolean(importingKey)}
              className="px-3 py-1.5 rounded-lg bg-surface2-dyn hover:bg-border-dyn text-primary-dyn disabled:opacity-40"
            >
              Next →
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
