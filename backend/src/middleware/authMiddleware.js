const jwt = require('jsonwebtoken');
const asyncHandler = require('express-async-handler');
const User = require('../models/User');

const protect = asyncHandler(async (req, res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;

  if (!token) {
    res.status(401);
    throw new Error('Not authorized, no token provided');
  }

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch (error) {
    res.status(401);
    throw new Error(error.name === 'TokenExpiredError'
      ? 'Your session has expired. Please sign in again.'
      : 'Not authorized, token failed');
  }

  req.user = await User.findById(decoded.id).select('-password');
  if (!req.user) {
    res.status(401);
    throw new Error('User not found');
  }
  next();
});

// Blocks purchases from accounts whose email is not yet verified.
// Accounts created before email verification existed have no flag and pass.
const requireVerified = (req, res, next) => {
  if (req.user && req.user.isVerified === false) {
    return res.status(403).json({
      success: false,
      code: 'EMAIL_NOT_VERIFIED',
      message: 'Please verify your email address before purchasing.',
    });
  }
  next();
};

module.exports = { protect, requireVerified };
