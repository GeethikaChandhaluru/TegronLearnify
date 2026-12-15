const mongoose = require('mongoose');
const Book = require('../models/Book');
const Cart = require('../models/Cart');
const Order = require('../models/Order');
const PurchasedBook = require('../models/PurchasedBook');

const httpError = (status, message) => Object.assign(new Error(message), { statusCode: status });

// Works out what the user is buying, using prices from the database only.
// source: 'buy-now' (one bookId) or 'cart' (the user's saved cart)
const resolvePurchase = async (userId, { source, bookId }) => {
  let books;
  if (source === 'buy-now') {
    if (!mongoose.isValidObjectId(bookId)) throw httpError(400, 'Invalid book');
    const book = await Book.findById(bookId).select('title price').lean();
    if (!book) throw httpError(404, 'Book not found');
    books = [book];
  } else if (source === 'cart') {
    const cart = await Cart.findOne({ user: userId }).populate('items.book', 'title price').lean();
    books = (cart?.items || []).map((i) => i.book).filter(Boolean);
    if (!books.length) throw httpError(400, 'Your cart is empty');
  } else {
    throw httpError(400, 'Invalid checkout request');
  }

  const owned = await PurchasedBook.find({ user: userId, book: { $in: books.map((b) => b._id) } })
    .select('book').lean();
  const ownedIds = new Set(owned.map((p) => String(p.book)));
  const items = books
    .filter((b) => !ownedIds.has(String(b._id)))
    .map((b) => ({ book: b._id, title: b.title, price: Number(b.price) || 0 }));

  if (!items.length) {
    throw httpError(400, source === 'buy-now'
      ? 'You have already purchased this book'
      : 'All books in your cart are already purchased');
  }

  const totalAmount = Math.round(items.reduce((s, i) => s + i.price, 0) * 100) / 100;
  return { items, totalAmount };
};

// Grants access to the books of a completed order and clears them from the cart.
// Safe to call more than once for the same order.
const grantAccess = async (order) => {
  const ops = order.books.map(({ book, price }) => ({
    updateOne: {
      filter: { user: order.user, book },
      update: { $setOnInsert: { user: order.user, book, order: order._id, pricePaid: price } },
      upsert: true,
    },
  }));
  if (ops.length) await PurchasedBook.bulkWrite(ops);
  await Cart.updateOne(
    { user: order.user },
    { $pull: { items: { book: { $in: order.books.map((b) => b.book) } } } }
  );
};

// Atomically moves a paid order to "completed" exactly once, then grants access.
// Returns the completed order (or null if no matching order exists).
const completePaidOrder = async ({ razorpayOrderId, razorpayPaymentId, userId }) => {
  const filter = { razorpayOrderId };
  if (userId) filter.user = userId;

  const order = await Order.findOneAndUpdate(
    { ...filter, status: { $ne: 'completed' } },
    { $set: { status: 'completed', razorpayPaymentId } },
    { new: true }
  );
  if (order) {
    await grantAccess(order);
    return order;
  }
  // Already completed earlier (duplicate verify / webhook): nothing to do
  return Order.findOne(filter);
};

// Free items never touch the payment gateway
const completeFreeOrder = async (userId, source, items) => {
  const order = await Order.create({
    user: userId,
    books: items.map(({ book, price }) => ({ book, price })),
    totalAmount: 0,
    status: 'completed',
    paymentMethod: 'free',
    source,
  });
  await grantAccess(order);
  return order;
};

module.exports = { resolvePurchase, completePaidOrder, completeFreeOrder, grantAccess, httpError };
