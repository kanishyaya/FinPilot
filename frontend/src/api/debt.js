/**
 * Phase 12 — Debt Optimization API client
 */
import axiosClient from './axiosClient'

/** List all debt accounts */
export async function getDebtAccounts() {
  const { data } = await axiosClient.get('/debt')
  return data
}

/** Add a new debt account */
export async function createDebtAccount(payload) {
  const { data } = await axiosClient.post('/debt', payload)
  return data
}

/** Update a debt account */
export async function updateDebtAccount(id, payload) {
  const { data } = await axiosClient.put(`/debt/${id}`, payload)
  return data
}

/** Soft-delete a debt account */
export async function deleteDebtAccount(id) {
  await axiosClient.delete(`/debt/${id}`)
}

/** Get full optimization analysis */
export async function getDebtAnalysis(extraMonthly = 0) {
  const { data } = await axiosClient.get('/debt/analysis', {
    params: { extra_monthly: extraMonthly },
  })
  return data
}
