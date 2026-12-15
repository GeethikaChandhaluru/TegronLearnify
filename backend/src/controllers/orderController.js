const path = require('path');
const fs = require('fs');
const { Readable } = require('stream');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const asyncHandler = require('express-async-handler');
const Order = require('../models/Order');
const Book = require('../models/Book');
const PurchasedBook = require('../models/PurchasedBook');
const { clientOrigins } = require('../config/env');
const { resolvePurchase, completeFreeOrder, httpError } = require('../services/purchaseService');

// Free checkout shared by the two legacy endpoints below. Paid books must go
// through /api/payments (server-priced Razorpay order + signature check).
const freeCheckout = async (req, res, source) => {
  const { items, totalAmount } = await resolvePurchase(req.user._id, { source, bookId: req.params.bookId });
  if (totalAmount > 0) throw httpError(402, 'Payment is required for this purchase');
  const order = await completeFreeOrder(req.user._id, source, items);
  res.status(201).json({ success: true, message: 'Purchase successful!', data: order });
};

// @desc    Get a free book instantly
// @route   POST /api/orders/buy-now/:bookId
// @access  Private (verified)
const buyNow = asyncHandler((req, res) => freeCheckout(req, res, 'buy-now'));

// @desc    Check out a cart that contains only free books
// @route   POST /api/orders/checkout
// @access  Private (verified)
const checkoutCart = asyncHandler((req, res) => freeCheckout(req, res, 'cart'));

// @desc    Get user's orders
// @route   GET /api/orders
// @access  Private
const getMyOrders = asyncHandler(async (req, res) => {
  const orders = await Order.find({ user: req.user._id })
    .populate('books.book', 'title thumbnail author price')
    .sort({ createdAt: -1 })
    .lean();

  res.json({ success: true, count: orders.length, data: orders });
});

// @desc    Get purchased books (file locations are never included here)
// @route   GET /api/orders/purchased
// @access  Private
const getPurchasedBooks = asyncHandler(async (req, res) => {
  const purchased = await PurchasedBook.find({ user: req.user._id })
    .populate('book', 'title description thumbnail author category pdfFile bookUrl price')
    .sort({ purchasedAt: -1 })
    .lean();

  const data = purchased.map((p) => {
    if (!p.book) return { ...p, book: null }; // book was removed from the catalogue
    const { pdfFile, bookUrl, ...book } = p.book;
    return { ...p, book: { ...book, hasPdfFile: Boolean(pdfFile), hasBookUrl: Boolean(bookUrl) } };
  });

  const totalSpent = purchased.reduce((sum, p) => sum + (p.pricePaid || 0), 0);
  res.json({ success: true, count: data.length, totalSpent, data });
});

// ── Library access ─────────────────────────────────────────
const READ_TOKEN_TTL = '10m';

const canAccess = async (user, bookId) =>
  user.role === 'admin' || Boolean(await PurchasedBook.exists({ user: user._id, book: bookId }));

// @desc    Get access to a purchased book: a short-lived read link (PDF) or the external link
// @route   GET /api/orders/library/:bookId/access
// @access  Private (owner or admin)
const getBookAccess = asyncHandler(async (req, res) => {
  const { bookId } = req.params;
  if (!mongoose.isValidObjectId(bookId)) throw httpError(400, 'Invalid book');
  if (!(await canAccess(req.user, bookId))) throw httpError(403, 'You have not purchased this book');

  const book = await Book.findById(bookId).select('title pdfFile bookUrl').lean();
  if (!book) throw httpError(404, 'This book is no longer available');

  if (book.pdfFile) {
    const token = jwt.sign({ uid: String(req.user._id), bid: String(book._id), p: 'read' }, process.env.JWT_SECRET, {
      expiresIn: READ_TOKEN_TTL,
    });
    const filePath = `/orders/library/file?token=${encodeURIComponent(token)}`;
    return res.json({
      success: true,
      data: { type: 'pdf', title: book.title, readPath: filePath, downloadPath: `${filePath}&download=1` },
    });
  }
  if (book.bookUrl) {
    return res.json({ success: true, data: { type: 'link', title: book.title, url: book.bookUrl } });
  }
  throw httpError(404, 'No file is attached to this book yet');
});

// @desc    Stream a purchased PDF (read inline or download)
// @route   GET /api/orders/library/file?token=...&download=1
// @access  Holder of a valid read token for a book they own
const streamBookFile = asyncHandler(async (req, res) => {
  let claims;
  try {
    claims = jwt.verify(String(req.query.token || ''), process.env.JWT_SECRET);
  } catch {
    throw httpError(401, 'This reading link has expired. Please open the book again from My Books.');
  }
  if (claims.p !== 'read') throw httpError(401, 'Invalid reading link');

  const owner = await mongoose.model('User').findById(claims.uid).select('role').lean();
  if (!owner || !(await canAccess(owner, claims.bid))) throw httpError(403, 'You have not purchased this book');

  const book = await Book.findById(claims.bid).select('title pdfFile').lean();
  if (!book?.pdfFile) throw httpError(404, 'File not found');

  const safeName = `${(book.title || 'book').replace(/[^\w.-]+/g, '_').slice(0, 80)}.pdf`;
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `${req.query.download === '1' ? 'attachment' : 'inline'}; filename="${safeName}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  // Allow the frontend (another origin) to embed the PDF reader
  res.removeHeader('X-Frame-Options');
  res.setHeader('Content-Security-Policy', `frame-ancestors 'self' ${clientOrigins().join(' ')} https://tegron-learnify-a1d1.vercel.app https://tegronlearnify-6vzp.vercel.app`);

  // Cloudinary (or other https) file
  if (/^https?:\/\//i.test(book.pdfFile)) {
    const upstream = await fetch(book.pdfFile);
    if (!upstream.ok || !upstream.body) throw httpError(502, 'Could not load the file. Please try again.');
    return Readable.fromWeb(upstream.body).pipe(res);
  }

  // Legacy local upload (uploads/pdfs/...)
  const uploadsDir = path.resolve(__dirname, '..', '..', 'uploads');
  const localPath = path.resolve(uploadsDir, book.pdfFile.replace(/^\/?uploads\//, ''));
  if (!localPath.startsWith(uploadsDir + path.sep) || !fs.existsSync(localPath)) throw httpError(404, 'File not found');
  res.sendFile(localPath);
});

module.exports = { buyNow, checkoutCart, getMyOrders, getPurchasedBooks, getBookAccess, streamBookFile };
