/**
 * Phase 11 — Financial Health Score API client
 */
import axiosClient from './axiosClient'

/**
 * Fetch the AI-computed financial health score for the current user.
 * @returns {Promise<HealthScoreResponse>}
 */
export async function getHealthScore() {
  const { data } = await axiosClient.get('/health-score')
  return data
}
