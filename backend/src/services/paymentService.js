const crypto = require('crypto');
const Razorpay = require('razorpay');
const { isConfigured } = require('../config/env');

// The Razorpay SDK throws "key_id or oauthToken is mandatory" when constructed
// without keys. Creating it lazily keeps the server running (payments report
// "not configured") instead of crashing on startup.
let client = null;
const getClient = () => {
  if (!isConfigured('razorpay')) {
    const err = new Error('Online payments are not configured on the server.');
    err.statusCode = 503;
    throw err;
  }
  if (!client) {
    client = new Razorpay({
      key_id: process.env.RAZORPAY_KEY_ID,
      key_secret: process.env.RAZORPAY_KEY_SECRET,
    });
  }
  return client;
};

const safeEqualHex = (a, b) => {
  const x = Buffer.from(String(a || ''), 'utf8');
  const y = Buffer.from(String(b || ''), 'utf8');
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

// Signature returned to the browser by Checkout: HMAC(order_id|payment_id)
const verifyCheckoutSignature = ({ orderId, paymentId, signature }) => {
  if (!orderId || !paymentId || !signature || !process.env.RAZORPAY_KEY_SECRET) return false;
  const expected = crypto
    .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
  return safeEqualHex(expected, signature);
};

// Webhook signature: HMAC(raw body) with the webhook secret
const verifyWebhookSignature = (rawBody, signature) => {
  if (!process.env.RAZORPAY_WEBHOOK_SECRET || !signature) return false;
  const expected = crypto
    .createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET)
    .update(rawBody)
    .digest('hex');
  return safeEqualHex(expected, signature);
};

const createRazorpayOrder = async ({ amountPaise, receipt, notes }) => {
  const rzp = getClient();
  try {
    return await rzp.orders.create({ amount: amountPaise, currency: 'INR', receipt, notes });
  } catch (e) {
    // The SDK rejects with plain objects such as { statusCode, error: { description } }
    require('../utils/logger').error('Razorpay order creation failed', {
      status: e?.statusCode, reason: e?.error?.description || e?.message,
    });
    const err = new Error('Could not start the payment. Please try again in a moment.');
    err.statusCode = 502;
    throw err;
  }
};

module.exports = {
  getClient,
  verifyCheckoutSignature,
  verifyWebhookSignature,
  createRazorpayOrder,
  // test hook: lets the automated tests replace the Razorpay client
  _setClient: (c) => { client = c; },
};
