/**
 * payments.js — Phase 8 Razorpay integration API calls.
 *
 * All calls go through axiosClient which attaches the JWT Authorization header.
 * The Razorpay secret key is NEVER stored or logged here — only the public
 * KEY_ID returned from /create-order is used on the frontend.
 */
import api from './axiosClient'

/**
 * Step 1: Ask the backend to create a Razorpay order for an obligation.
 * Returns: { razorpay_order_id, amount_paise, amount_inr, currency,
 *            key_id, obligation_name, payment_history_id }
 */
export async function createPaymentOrder(obligationId, note = null) {
  const { data } = await api.post('/payments/create-order', {
    obligation_id: obligationId,
    note,
  })
  return data
}

/**
 * Step 3: After Razorpay Checkout succeeds, send the 3-part signature
 * to our backend for HMAC verification.
 * Returns: { success, message, payment_history_id, obligation_id }
 */
export async function verifyPayment(payload) {
  const { data } = await api.post('/payments/verify', payload)
  return data
}

/** Fetch all payment records for the logged-in user (newest first). */
export async function getPaymentHistory() {
  const { data } = await api.get('/payments/history')
  return data
}

/** Fetch a single payment record by ID. */
export async function getPaymentRecord(paymentId) {
  const { data } = await api.get(`/payments/history/${paymentId}`)
  return data
}
