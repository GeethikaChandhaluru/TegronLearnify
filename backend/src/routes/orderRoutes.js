const express = require('express');
const router = express.Router();
const {
  buyNow,
  checkoutCart,
  getMyOrders,
  getPurchasedBooks,
  getBookAccess,
  streamBookFile,
} = require('../controllers/orderController');
const { protect, requireVerified } = require('../middleware/authMiddleware');

// Opened directly by the PDF reader (iframe / download): authorised by a short-lived read token
router.get('/library/file', streamBookFile);

router.use(protect);

router.post('/buy-now/:bookId', requireVerified, buyNow);
router.post('/checkout', requireVerified, checkoutCart);
router.get('/', getMyOrders);
router.get('/purchased', getPurchasedBooks);
router.get('/library/:bookId/access', getBookAccess);

module.exports = router;
