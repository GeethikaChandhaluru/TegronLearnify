const mongoose = require('mongoose');

const orderSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    books: [
      {
        book:  { type: mongoose.Schema.Types.ObjectId, ref: 'Book', required: true },
        price: { type: Number, required: true },
      },
    ],
    totalAmount: { type: Number, required: true },
    status: {
      type: String,
      enum: ['pending', 'completed', 'failed'],
      default: 'completed',
    },
    paymentMethod: { type: String, default: 'online' },

    // Razorpay references (set for paid orders created after the secure checkout update)
    razorpayOrderId:   { type: String },
    razorpayPaymentId: { type: String },
    source: { type: String, enum: ['buy-now', 'cart'] },
  },
  { timestamps: true }
);

// Indexes — revenue aggregations filter on status + createdAt
orderSchema.index({ status: 1, createdAt: -1 });
// User orders list
orderSchema.index({ user: 1, createdAt: -1 });
// One order per Razorpay order / payment (prevents duplicate fulfilment)
orderSchema.index({ razorpayOrderId: 1 }, { unique: true, sparse: true });
orderSchema.index({ razorpayPaymentId: 1 }, { unique: true, sparse: true });

module.exports = mongoose.model('Order', orderSchema);
