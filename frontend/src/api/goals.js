/**
 * Phase 13 — Financial Goal Manager API client
 */
import axiosClient from './axiosClient'

/** List all goals */
export async function getGoals() {
  const { data } = await axiosClient.get('/goals')
  return data
}

/** Create a new goal */
export async function createGoal(payload) {
  const { data } = await axiosClient.post('/goals', payload)
  return data
}

/** Update a goal */
export async function updateGoal(id, payload) {
  const { data } = await axiosClient.put(`/goals/${id}`, payload)
  return data
}

/** Delete a goal */
export async function deleteGoal(id) {
  await axiosClient.delete(`/goals/${id}`)
}

/** Add savings deposit to a goal */
export async function depositToGoal(id, amount) {
  const { data } = await axiosClient.post(`/goals/${id}/deposit`, { amount })
  return data
}

/** Get AI savings plan for all active goals */
export async function getSavingsPlan() {
  const { data } = await axiosClient.get('/goals/plan')
  return data
}
