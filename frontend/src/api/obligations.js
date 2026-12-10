/**
 * Obligation (payment) API calls.
 * All requests are authenticated via the token in axiosClient.
 */
import axiosClient from './axiosClient'

/** List all obligations. Pass `status` ('upcoming'|'paid'|'overdue') to filter. */
export async function getObligations(status = null) {
  const params = status ? { status } : {}
  const { data } = await axiosClient.get('/obligations', { params })
  return data
}

/** Create a new obligation. */
export async function createObligation(payload) {
  const { data } = await axiosClient.post('/obligations', payload)
  return data
}

/** Update an obligation by ID. Only include fields you want to change. */
export async function updateObligation(id, payload) {
  const { data } = await axiosClient.put(`/obligations/${id}`, payload)
  return data
}

/** Quickly flip the status of an obligation (e.g. mark as Paid). */
export async function updateObligationStatus(id, newStatus) {
  const { data } = await axiosClient.patch(`/obligations/${id}/status`, null, {
    params: { new_status: newStatus },
  })
  return data
}

/** Delete an obligation permanently. */
export async function deleteObligation(id) {
  await axiosClient.delete(`/obligations/${id}`)
}
