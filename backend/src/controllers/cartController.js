const mongoose = require('mongoose');
const asyncHandler = require('express-async-handler');
const Cart = require('../models/Cart');
const Book = require('../models/Book');
const PurchasedBook = require('../models/PurchasedBook');

const CART_FIELDS = 'title description price thumbnail author category';

const loadCart = async (userId) => {
  const cart = await Cart.findOne({ user: userId }).populate('items.book', CART_FIELDS);
  if (cart) {
    // Drop items whose book was removed from the catalogue
    const before = cart.items.length;
    cart.items = cart.items.filter((i) => i.book);
    if (cart.items.length !== before) await cart.save();
    return cart;
  }
  return Cart.create({ user: userId, items: [] });
};

// @desc    Get user's cart
// @route   GET /api/cart
// @access  Private
const getCart = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await loadCart(req.user._id) });
});

// @desc    Add item to cart
// @route   POST /api/cart/:bookId
// @access  Private
const addToCart = asyncHandler(async (req, res) => {
  const { bookId } = req.params;
  if (!mongoose.isValidObjectId(bookId) || !(await Book.exists({ _id: bookId }))) {
    res.status(404);
    throw new Error('Book not found');
  }
  if (await PurchasedBook.exists({ user: req.user._id, book: bookId })) {
    res.status(400);
    throw new Error('You already own this book');
  }

  // $addToSet-style guard: only push when not already in the cart
  await Cart.updateOne(
    { user: req.user._id, 'items.book': { $ne: bookId } },
    { $push: { items: { book: bookId } } },
    { upsert: false }
  );
  const exists = await Cart.exists({ user: req.user._id });
  if (!exists) await Cart.create({ user: req.user._id, items: [{ book: bookId }] });

  res.json({ success: true, message: 'Book added to cart', data: await loadCart(req.user._id) });
});

// @desc    Merge a guest (browser) cart into the user's cart after login
// @route   POST /api/cart/merge   body: { bookIds: [] }
// @access  Private
const mergeCart = asyncHandler(async (req, res) => {
  const ids = [...new Set((Array.isArray(req.body.bookIds) ? req.body.bookIds : [])
    .map(String).filter((id) => mongoose.isValidObjectId(id)))].slice(0, 100);

  if (ids.length) {
    const [books, owned] = await Promise.all([
      Book.find({ _id: { $in: ids } }).select('_id').lean(),
      PurchasedBook.find({ user: req.user._id, book: { $in: ids } }).select('book').lean(),
    ]);
    const ownedSet = new Set(owned.map((p) => String(p.book)));
    const valid = books.map((b) => String(b._id)).filter((id) => !ownedSet.has(id));

    const cart = (await Cart.findOne({ user: req.user._id })) || new Cart({ user: req.user._id, items: [] });
    const inCart = new Set(cart.items.map((i) => String(i.book)));
    valid.filter((id) => !inCart.has(id)).forEach((id) => cart.items.push({ book: id }));
    await cart.save();
  }

  res.json({ success: true, data: await loadCart(req.user._id) });
});

// @desc    Remove item from cart
// @route   DELETE /api/cart/:bookId
// @access  Private
const removeFromCart = asyncHandler(async (req, res) => {
  await Cart.updateOne({ user: req.user._id }, { $pull: { items: { book: req.params.bookId } } });
  res.json({ success: true, message: 'Book removed from cart', data: await loadCart(req.user._id) });
});

// @desc    Clear cart
// @route   DELETE /api/cart/clear
// @access  Private
const clearCart = asyncHandler(async (req, res) => {
  await Cart.updateOne({ user: req.user._id }, { $set: { items: [] } });
  res.json({ success: true, message: 'Cart cleared' });
});

module.exports = { getCart, addToCart, mergeCart, removeFromCart, clearCart };
