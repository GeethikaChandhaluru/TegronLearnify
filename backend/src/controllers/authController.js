const asyncHandler = require('express-async-handler');
const crypto = require('crypto');
const User = require('../models/User');
const generateToken = require('../utils/generateToken');
const { getSupabaseUser, httpError } = require('../services/supabaseAuth');
const logger = require('../utils/logger');

// Sign-up, sign-in, Google sign-in, email confirmation and password reset are
// handled by Supabase Auth in the browser. The backend only exchanges a
// verified Supabase session for this app's own token, so customers, orders,
// purchases and admin roles stay in MongoDB exactly as before.

const authPayload = (user) => ({
  _id: user._id,
  username: user.username,
  email: user.email,
  role: user.role,
  token: generateToken(user._id, user.role),
});

const providersOf = (su) => [
  ...(Array.isArray(su.app_metadata?.providers) ? su.app_metadata.providers : []),
  su.app_metadata?.provider,
].filter(Boolean);

// Linking a Supabase login to an EXISTING Tegron account (matched by email)
// is only safe if the person proved they own the inbox: Google verified it,
// or Supabase actually emailed them (sign-up confirmation or password reset).
// An auto-confirmed email sign-up proves nothing, so it may not take over
// an existing account (e.g. the admin's).
const ownsInbox = (su) =>
  providersOf(su).some((p) => p !== 'email') ||
  Boolean(su.confirmation_sent_at || su.recovery_sent_at);

const displayName = (su) => {
  const meta = su.user_metadata || {};
  let name = String(meta.full_name || meta.name || su.email.split('@')[0] || '').trim().slice(0, 50);
  if (name.length < 3) name = (name + ' User').trim();
  return name;
};

// @desc    Exchange a Supabase session for a Tegron Learnify session
// @route   POST /api/auth/supabase   body: { accessToken }
// @access  Public (rate limited)
const supabaseLogin = asyncHandler(async (req, res) => {
  const su = await getSupabaseUser(req.body?.accessToken);

  const email = String(su.email || '').trim().toLowerCase();
  if (!email) throw httpError(400, 'Your sign-in account has no email address.');
  if (!su.email_confirmed_at) {
    throw httpError(403, 'Please confirm your email address first. Check your inbox for the confirmation link.', 'EMAIL_NOT_VERIFIED');
  }

  let user = await User.findOne({ supabaseId: su.id });

  if (!user) {
    const existing = await User.findOne({ email });
    if (existing) {
      if (existing.supabaseId && existing.supabaseId !== su.id) {
        throw httpError(409, 'This email is already linked to a different sign-in. Please contact support.');
      }
      if (!ownsInbox(su)) {
        throw httpError(409, 'An account with this email already exists. Please confirm your email or sign in with Google.');
      }
      existing.supabaseId = su.id;
      existing.isVerified = true;
      user = await existing.save();
      logger.info('Existing account linked to Supabase sign-in', { userId: String(user._id) });
    } else {
      try {
        user = await User.create({
          username: displayName(su),
          email,
          supabaseId: su.id,
          isVerified: true,
          // Not usable for signing in (Supabase handles passwords); keeps the
          // schema's password rules satisfied for older code paths.
          password: crypto.randomBytes(32).toString('hex'),
        });
      } catch (err) {
        if (err.code === 11000) {
          // Two simultaneous first logins – use the account the other request made
          user = await User.findOne({ supabaseId: su.id });
          if (!user) throw err;
        } else {
          throw err;
        }
      }
    }
  } else if (user.isVerified === false) {
    user.isVerified = true;
    await user.save();
  }

  res.json({ success: true, data: authPayload(user) });
});

// @route   GET /api/auth/me
// @access  Private
const getMe = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).select('-password -resetPasswordToken -resetPasswordExpire');
  res.json({ success: true, data: user });
});

module.exports = { supabaseLogin, getMe };
