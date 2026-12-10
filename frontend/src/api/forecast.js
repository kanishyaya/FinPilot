/**
 * Phase 7 — Forecast API client
 */
import axiosClient from './axiosClient'

/** Fetch the full cash flow forecast + insights for the current user. */
export async function getForecast() {
  const { data } = await axiosClient.get('/forecast')
  return data
}
