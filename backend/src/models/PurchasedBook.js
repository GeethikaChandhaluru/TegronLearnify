const mongoose = require('mongoose');

const purchasedBookSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    book: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Book',
      required: true,
    },
    order: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
    },
    pricePaid:   { type: Number, required: true },
    purchasedAt: { type: Date,   default: Date.now },
  },
  { timestamps: true }
);

// Unique purchase guard (existing)
purchasedBookSchema.index({ user: 1, book: 1 }, { unique: true });

// Speeds up "my purchased books" query
purchasedBookSchema.index({ user: 1, purchasedAt: -1 });

// Speeds up admin top-books aggregation on PurchasedBook
purchasedBookSchema.index({ book: 1 });

module.exports = mongoose.model('PurchasedBook', purchasedBookSchema);
