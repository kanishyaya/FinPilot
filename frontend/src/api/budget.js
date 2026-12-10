/**
 * Phase 15 — AI Budget Planner API client
 *
 * All requests go through axiosClient which attaches the JWT automatically.
 */
import axiosClient from './axiosClient'

/** Fetch the user's saved budget profile (income + category limits). */
export async function getBudgetProfile() {
  const { data } = await axiosClient.get('/budget/profile')
  return data
}

/** Save / update the budget profile. */
export async function saveBudgetProfile(payload) {
  const { data } = await axiosClient.post('/budget/profile', payload)
  return data
}

/** Get current-month spending vs limits per category. */
export async function getBudgetStatus(year, month) {
  const params = {}
  if (year)  params.year  = year
  if (month) params.month = month
  const { data } = await axiosClient.get('/budget/status', { params })
  return data
}

/** List spend entries for a month (defaults to current month). */
export async function getSpends(year, month) {
  const params = {}
  if (year)  params.year  = year
  if (month) params.month = month
  const { data } = await axiosClient.get('/budget/spending', { params })
  return data
}

/** Log a new spend entry. */
export async function logSpend(payload) {
  const { data } = await axiosClient.post('/budget/spending', payload)
  return data
}

/** Delete a spend entry. */
export async function deleteSpend(id) {
  await axiosClient.delete(`/budget/spending/${id}`)
}

/** Fetch Gemini AI suggestions + alerts. */
export async function getAISuggestions() {
  const { data } = await axiosClient.get('/budget/ai-suggestions')
  return data
}

/** Fetch month-by-month budget history. */
export async function getBudgetHistory(months = 6) {
  const { data } = await axiosClient.get('/budget/history', { params: { months } })
  return data
}
