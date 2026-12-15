const asyncHandler = require('express-async-handler');
const Order = require('../models/Order');
const logger = require('../utils/logger');
const {
  createRazorpayOrder,
  verifyCheckoutSignature,
  verifyWebhookSignature,
} = require('../services/paymentService');
const {
  resolvePurchase,
  completePaidOrder,
  completeFreeOrder,
  httpError,
} = require('../services/purchaseService');

const orderSummary = (order) => ({
  _id: order._id,
  status: order.status,
  totalAmount: order.totalAmount,
  books: order.books,
});

// @desc    Start checkout. The amount is calculated here from database prices.
// @route   POST /api/payments/create-order   body: { source: 'buy-now', bookId } | { source: 'cart' }
// @access  Private (verified)
const createOrder = asyncHandler(async (req, res) => {
  const source = req.body.source === 'cart' ? 'cart' : 'buy-now';
  const { items, totalAmount } = await resolvePurchase(req.user._id, { source, bookId: req.body.bookId });

  // Free books: no payment needed
  if (totalAmount <= 0) {
    const order = await completeFreeOrder(req.user._id, source, items);
    return res.status(201).json({ success: true, free: true, message: 'Order confirmed', order: orderSummary(order) });
  }

  const amountPaise = Math.round(totalAmount * 100);
  const order = new Order({
    user: req.user._id,
    books: items.map(({ book, price }) => ({ book, price })),
    totalAmount,
    status: 'pending',
    paymentMethod: 'razorpay',
    source,
  });

  const rzpOrder = await createRazorpayOrder({
    amountPaise,
    receipt: `order_${order._id}`,
    notes: { orderId: String(order._id), userId: String(req.user._id) },
  });
  if (rzpOrder.amount !== amountPaise || rzpOrder.currency !== 'INR') {
    throw httpError(502, 'Payment gateway returned an unexpected order. Please try again.');
  }

  order.razorpayOrderId = rzpOrder.id;
  await order.save();

  res.status(201).json({
    success: true,
    free: false,
    key: process.env.RAZORPAY_KEY_ID,
    order: { id: rzpOrder.id, amount: rzpOrder.amount, currency: rzpOrder.currency },
    items: items.map(({ book, title, price }) => ({ book, title, price })),
  });
});

// @desc    Verify the Razorpay signature and fulfil the order (idempotent)
// @route   POST /api/payments/verify-payment
// @access  Private (verified)
const verifyPayment = asyncHandler(async (req, res) => {
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;

  const valid = verifyCheckoutSignature({
    orderId: String(razorpay_order_id || ''),
    paymentId: String(razorpay_payment_id || ''),
    signature: String(razorpay_signature || ''),
  });
  if (!valid) {
    logger.warn('Rejected payment with invalid signature', { user: String(req.user._id) });
    throw httpError(400, 'Payment verification failed');
  }

  const order = await completePaidOrder({
    razorpayOrderId: String(razorpay_order_id),
    razorpayPaymentId: String(razorpay_payment_id),
    userId: req.user._id,
  });
  if (!order) throw httpError(404, 'Order not found');

  res.json({ success: true, message: 'Payment verified. Your books are ready in My Books.', order: orderSummary(order) });
});

// @desc    Mark a pending order as failed when the customer closes or fails checkout
// @route   POST /api/payments/cancel
// @access  Private
const cancelPayment = asyncHandler(async (req, res) => {
  await Order.updateOne(
    { razorpayOrderId: String(req.body.razorpay_order_id || ''), user: req.user._id, status: 'pending' },
    { $set: { status: 'failed' } }
  );
  res.json({ success: true, message: 'Payment was not completed. You have not been charged.' });
});

// @desc    Razorpay webhook: fulfils paid orders even if the browser closed early
// @route   POST /api/payments/webhook   (raw body; requires RAZORPAY_WEBHOOK_SECRET)
// @access  Razorpay only (signature checked)
const razorpayWebhook = async (req, res) => {
  try {
    if (!process.env.RAZORPAY_WEBHOOK_SECRET) return res.status(503).json({ success: false });
    if (!verifyWebhookSignature(req.body, req.headers['x-razorpay-signature'])) {
      return res.status(400).json({ success: false });
    }
    const event = JSON.parse(req.body.toString('utf8'));
    const payment = event?.payload?.payment?.entity;
    if (['payment.captured', 'order.paid'].includes(event.event) && payment?.order_id) {
      await completePaidOrder({ razorpayOrderId: payment.order_id, razorpayPaymentId: payment.id });
    }
    res.json({ success: true });
  } catch (err) {
    logger.error('Webhook processing failed', { error: err.message });
    res.status(500).json({ success: false });
  }
};

module.exports = { createOrder, verifyPayment, cancelPayment, razorpayWebhook };
