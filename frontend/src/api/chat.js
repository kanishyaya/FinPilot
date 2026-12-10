/**
 * Phase 6 — AI Chat API client
 *
 * Sends messages to the FinPilot AI assistant and receives responses.
 * The JWT is attached automatically by axiosClient's request interceptor.
 */
import axiosClient from './axiosClient'

/**
 * Send a chat message to the AI assistant.
 *
 * @param {string} message        The user's natural-language question
 * @param {Array}  history        Previous turns [{role, content}, ...]
 * @returns {Promise<{reply: string, context_used: boolean}>}
 */
export async function sendChatMessage(message, history = []) {
  const { data } = await axiosClient.post('/chat/message', { message, history })
  return data
}

/**
 * Check if the AI assistant is configured and ready.
 * @returns {Promise<{status: string, ai_configured: boolean, message: string}>}
 */
export async function getChatHealth() {
  const { data } = await axiosClient.get('/chat/health')
  return data
}

/**
 * Extract candidate obligations from a bill file (PDF/image) or pasted text.
 * @param {{ file?: File|null, statementText?: string }} params
 */
export async function extractBills({ file = null, statementText = '' }) {
  const formData = new FormData()
  if (file) formData.append('file', file)
  if (statementText && statementText.trim()) {
    formData.append('statement_text', statementText.trim())
  }
  const { data } = await axiosClient.post('/chat/extract-bills', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
  return data
}

/**
 * Confirm and create reviewed obligations in the database.
 * @param {Array} items
 */
export async function confirmBills(items) {
  const { data } = await axiosClient.post('/chat/confirm-bills', { items })
  return data
}
