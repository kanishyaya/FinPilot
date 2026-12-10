/**
 * Analytics API client — Phase 9
 * Fetches the /api/analytics/overview endpoint.
 */
import axiosClient from './axiosClient'

export async function getAnalyticsOverview() {
  const { data } = await axiosClient.get('/analytics/overview')
  return data
}
