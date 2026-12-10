/**
 * Phase 11 — What-If Financial Simulator API client
 */
import axiosClient from './axiosClient'

/**
 * Run a what-if financial simulation.
 * @param {object} payload  { scenario_type, params, horizon_months }
 * @returns {Promise<SimulatorResponse>}
 */
export async function runSimulation(payload) {
  const { data } = await axiosClient.post('/simulator/run', payload)
  return data
}
