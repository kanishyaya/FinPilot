/**
 * useRazorpay — loads the Razorpay checkout.js script on-demand and
 * exposes an `openCheckout` function that handles the full payment flow:
 *
 *   1. Calls /api/payments/create-order  → gets order details + KEY_ID
 *   2. Opens the Razorpay modal
 *   3. On success → calls /api/payments/verify  (HMAC check on the server)
 *   4. Returns { success, message, paymentHistoryId, obligationId }
 *
 * Security notes:
 *   - KEY_ID is read from the create-order response (not hardcoded).
 *   - The secret key never touches the frontend at any point.
 *   - Verification is always done server-side before marking anything paid.
 */
import { useCallback, useRef } from 'react'
import { createPaymentOrder, verifyPayment } from '../api/payments'

const RAZORPAY_SCRIPT = 'https://checkout.razorpay.com/v1/checkout.js'

function loadScript(src) {
  return new Promise((resolve) => {
    if (document.querySelector(`script[src="${src}"]`)) {
      resolve(true)
      return
    }
    const script = document.createElement('script')
    script.src = src
    script.onload = () => resolve(true)
    script.onerror = () => resolve(false)
    document.body.appendChild(script)
  })
}

export function useRazorpay() {
  const rzpRef = useRef(null)

  /**
   * openCheckout({ obligationId, userName, userEmail, userContact, note })
   *
   * Returns a Promise that resolves to:
   *   { success: true,  message, paymentHistoryId, obligationId }  on success
   *   { success: false, message }                                   on failure
   */
  const openCheckout = useCallback(async ({
    obligationId,
    userName = '',
    userEmail = '',
    userContact = '',
    note = null,
  }) => {
    // ── 1. Load checkout.js ───────────────────────────────────────────────
    const loaded = await loadScript(RAZORPAY_SCRIPT)
    if (!loaded) {
      return { success: false, message: 'Failed to load Razorpay checkout script.' }
    }

    // ── 2. Create order on our backend ────────────────────────────────────
    let orderData
    try {
      orderData = await createPaymentOrder(obligationId, note)
    } catch (err) {
      const msg = err.response?.data?.detail ?? 'Could not create payment order.'
      return { success: false, message: msg }
    }

    // ── 3. Open Razorpay modal ────────────────────────────────────────────
    return new Promise((resolve) => {
      const options = {
        key: orderData.key_id,          // public key only
        amount: orderData.amount_paise,
        currency: orderData.currency,
        name: 'FinPilot',
        description: orderData.obligation_name,
        order_id: orderData.razorpay_order_id,
        prefill: {
          name: userName,
          email: userEmail,
          contact: userContact,
        },
        theme: { color: '#6366f1' },    // indigo-500

        // ── 4a. Payment success → verify on backend ───────────────────────
        handler: async (response) => {
          try {
            const result = await verifyPayment({
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            })
            resolve({
              success: result.success,
              message: result.message,
              paymentHistoryId: result.payment_history_id,
              obligationId: result.obligation_id,
            })
          } catch (err) {
            resolve({
              success: false,
              message: 'Verification request failed. Please contact support.',
            })
          }
        },

        // ── 4b. Modal dismissed without payment ───────────────────────────
        modal: {
          ondismiss: () => {
            resolve({ success: false, message: 'Payment cancelled by user.' })
          },
        },
      }

      rzpRef.current = new window.Razorpay(options)
      rzpRef.current.on('payment.failed', (resp) => {
        resolve({
          success: false,
          message: resp.error?.description ?? 'Payment failed.',
        })
      })
      rzpRef.current.open()
    })
  }, [])

  return { openCheckout }
}
