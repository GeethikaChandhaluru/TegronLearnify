const express = require('express');
const { protect, requireVerified } = require('../middleware/authMiddleware');
const { createOrder, verifyPayment, cancelPayment } = require('../controllers/paymentController');

const router = express.Router();

// Payments are only available to signed-in customers with a verified email.
// (The webhook is mounted separately in app.js because it needs the raw body.)
router.use(protect);

router.post('/create-order', requireVerified, createOrder);
router.post('/verify-payment', requireVerified, verifyPayment);
router.post('/cancel', cancelPayment);

module.exports = router;
