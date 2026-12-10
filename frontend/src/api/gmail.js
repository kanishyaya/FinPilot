/**
 * Gmail integration API client (read-only bill attachment import).
 * JWT is attached automatically by axiosClient.
 */
import axiosClient from './axiosClient'

export async function getGmailStatus() {
  const { data } = await axiosClient.get('/gmail/status')
  return data
}

export async function getGmailAuthUrl() {
  const { data } = await axiosClient.get('/gmail/auth-url')
  return data
}

export async function disconnectGmail() {
  const { data } = await axiosClient.delete('/gmail/disconnect')
  return data
}

export async function getGmailMessages({ pageToken = null, maxResults = 15, q = '' } = {}) {
  const params = { max_results: maxResults }
  if (pageToken) params.page_token = pageToken
  if (q && q.trim()) params.q = q.trim()
  const { data } = await axiosClient.get('/gmail/messages', { params })
  return data
}

export async function importGmailAttachment(messageId, attachmentId, { filename, mimeType }) {
  const { data } = await axiosClient.post(
    `/gmail/messages/${encodeURIComponent(messageId)}/attachments/${encodeURIComponent(attachmentId)}/import`,
    { filename, mime_type: mimeType }
  )
  return data
}
