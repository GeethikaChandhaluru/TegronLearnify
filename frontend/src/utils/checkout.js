import toast from 'react-hot-toast';
import { createPaymentOrder, verifyRazorpayPayment, cancelPayment, invalidateCache } from '../services/api';

const loadRazorpay = () => new Promise((resolve, reject) => {
  if (window.Razorpay) return resolve(window.Razorpay);
  const existing = document.querySelector('script[src*="checkout.razorpay.com"]');
  const script = existing || Object.assign(document.createElement('script'), {
    src: 'https://checkout.razorpay.com/v1/checkout.js', async: true,
  });
  script.addEventListener('load', () => resolve(window.Razorpay));
  script.addEventListener('error', () => reject(new Error('Payment system failed to load. Check your connection.')));
  if (!existing) document.body.appendChild(script);
});

/**
 * Runs a purchase end to end.
 * request: { source: 'buy-now', bookId } or { source: 'cart' }
 * Resolves to 'success' | 'cancelled' | 'failed'. Success is only reported
 * after the server has verified the payment (or confirmed a free order).
 */
export async function startCheckout(request, { user, description = 'Book purchase' } = {}) {
  let created;
  try {
    ({ data: created } = await createPaymentOrder(request));
  } catch (err) {
    toast.error(err.response?.data?.message || 'Could not start checkout. Please try again.');
    return 'failed';
  }

  if (created.free) {
    invalidateCache('/orders/purchased');
    return 'success';
  }

  let Razorpay;
  try { Razorpay = await loadRazorpay(); }
  catch (e) { toast.error(e.message); return 'failed'; }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (result) => { if (!settled) { settled = true; resolve(result); } };

    const rzp = new Razorpay({
      key: created.key,
      amount: created.order.amount,
      currency: created.order.currency,
      order_id: created.order.id,
      name: 'TegronLearnify',
      description,
      prefill: { name: user?.username, email: user?.email },
      theme: { color: '#1BBDD4' },
      handler: async (response) => {
        try {
          await verifyRazorpayPayment(response);
          finish('success');
        } catch (err) {
          toast.error(err.response?.data?.message || 'Payment verification failed. If money was deducted, it will be reconciled automatically or refunded by Razorpay.');
          finish('failed');
        }
      },
      modal: {
        ondismiss: () => {
          if (settled) return;
          cancelPayment(created.order.id).catch(() => {});
          toast('Payment cancelled. You have not been charged.');
          finish('cancelled');
        },
      },
    });
    rzp.on('payment.failed', (resp) => {
      toast.error(resp?.error?.description || 'Payment failed. You can try again.');
    });
    rzp.open();
  });
}
