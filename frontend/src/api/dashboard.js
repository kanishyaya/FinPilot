/**
 * Dashboard API — fetches aggregated financial summary from the backend.
 */
import axiosClient from './axiosClient'

/** Fetch full dashboard summary (stats, monthly chart, category breakdown, next obligations). */
export async function getDashboardSummary() {
  const { data } = await axiosClient.get('/dashboard/summary')
  return data
}
