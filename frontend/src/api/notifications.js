/**
 * Notification preference and log API calls.
 */
import axiosClient from './axiosClient'

export async function getNotificationPrefs() {
  const { data } = await axiosClient.get('/notifications/preferences')
  return data
}

export async function updateNotificationPrefs(payload) {
  const { data } = await axiosClient.put('/notifications/preferences', payload)
  return data
}

export async function getNotificationLogs(limit = 50) {
  const { data } = await axiosClient.get('/notifications/logs', { params: { limit } })
  return data
}

export async function sendTestNotification(obligationId, channel) {
  const { data } = await axiosClient.post('/notifications/test', null, {
    params: { obligation_id: obligationId, channel },
  })
  return data
}

export async function triggerScan() {
  const { data } = await axiosClient.post('/notifications/scan')
  return data
}
