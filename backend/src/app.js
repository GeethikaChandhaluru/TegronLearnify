const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const path = require('path');
const compression = require('compression');

const { clientOrigins } = require('./config/env');
const { errorHandler, notFound } = require('./middleware/errorMiddleware');
const { sanitizeRequest } = require('./middleware/sanitizeMiddleware');

const authRoutes    = require('./routes/authRoutes');
const bookRoutes    = require('./routes/bookRoutes');
const cartRoutes    = require('./routes/cartRoutes');
const orderRoutes   = require('./routes/orderRoutes');
const adminRoutes   = require('./routes/adminRoutes');
const paymentRoutes = require('./routes/paymentRoutes');
const { razorpayWebhook } = require('./controllers/paymentController');

const app = express();

// Render/Vercel sit behind a proxy: needed for client IPs (rate limits) and req.secure
app.set('trust proxy', 1);
app.disable('x-powered-by');

// ── Security headers ───────────────────────────────────────
app.use(helmet({
  // Thumbnails under /uploads are displayed by the frontend on another origin
  crossOriginResourcePolicy: { policy: 'cross-origin' },
}));

// ── CORS ───────────────────────────────────────────────────
const allowedOrigins = new Set([
  ...clientOrigins(),
  'https://tegron-learnify-a1d1.vercel.app',
  'https://tegronlearnify-6vzp.vercel.app',
  'http://localhost:5173',
]);
app.use(cors({
  origin: (origin, cb) => cb(null, !origin || allowedOrigins.has(origin)),
  methods: ['GET', 'POST', 'PUT', 'DELETE'],
  credentials: true,
}));

// ── Gzip compression ───────────────────────────────────────
app.use(compression({
  level: 6,
  threshold: 1024,
  filter: (req, res) => (req.headers['x-no-compression'] ? false : compression.filter(req, res)),
}));

// Razorpay webhook needs the raw body for signature verification
app.post('/api/payments/webhook', express.raw({ type: 'application/json', limit: '1mb' }), razorpayWebhook);

// ── Body parsers + NoSQL-injection guard ───────────────────
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(sanitizeRequest);

// ── Static files ───────────────────────────────────────────
// Only cover images are public. PDFs under uploads/pdfs are served solely
// through the purchase-checked library endpoint.
app.use('/uploads/thumbnails', express.static(path.join(__dirname, '..', 'uploads', 'thumbnails'), {
  maxAge: '7d', etag: true, lastModified: true,
}));

function cacheFor(seconds) {
  return (_req, res, next) => {
    res.set('Cache-Control', `public, max-age=${seconds}, s-maxage=${seconds}`);
    next();
  };
}

// ── Routes ─────────────────────────────────────────────────
app.use('/api/auth',     authRoutes);
app.use('/api/books',    cacheFor(30), bookRoutes);
app.use('/api/cart',     cartRoutes);
app.use('/api/orders',   orderRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/admin',    adminRoutes);

// ── Health check ───────────────────────────────────────────
app.get('/', (_req, res) => res.status(200).json({ message: 'Tegron Learnify API is running' }));
app.get('/api/health', (_req, res) => {
  const mongoose = require('mongoose');
  const dbUp = mongoose.connection.readyState === 1;
  res.status(dbUp ? 200 : 503).json({ success: dbUp, database: dbUp ? 'connected' : 'disconnected' });
});

app.use(notFound);
app.use(errorHandler);

module.exports = app;
