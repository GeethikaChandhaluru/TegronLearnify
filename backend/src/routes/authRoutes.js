const express = require('express');
const { rateLimit } = require('express-rate-limit');
const router = express.Router();
const { supabaseLogin, getMe } = require('../controllers/authController');
const { protect } = require('../middleware/authMiddleware');

// Sign-up, password sign-in, Google sign-in and password reset run through
// Supabase Auth in the browser; this route turns a Supabase session into an
// app session.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { success: false, message: 'Too many sign-in attempts. Please try again in a few minutes.' },
});

router.post('/supabase', authLimiter, supabaseLogin);
router.get('/me', protect, getMe);

module.exports = router;
