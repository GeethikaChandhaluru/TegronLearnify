const mongoose = require('mongoose');
const bcrypt   = require('bcryptjs');

const userSchema = new mongoose.Schema(
  {
    username: {
      type: String,
      required: [true, 'Username is required'],
      trim: true,
      minlength: [3, 'Username must be at least 3 characters'],
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,          // creates index automatically
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Please enter a valid email'],
    },
    // Not required for accounts created through Google sign-in
    password: {
      type: String,
      required: [function () { return !this.googleId && !this.supabaseId; }, 'Password is required'],
      minlength: [6, 'Password must be at least 6 characters'],
    },
    role: {
      type: String,
      enum: ['user', 'admin'],
      default: 'user',
    },

    // ── Supabase Auth (current sign-in system) ──────────────
    supabaseId: { type: String, index: { unique: true, sparse: true } },

    // ── Earlier sign-in fields, kept so existing data is untouched ──
    googleId: { type: String, index: { unique: true, sparse: true } },
    googleLoginCode:       { type: String, select: false },
    googleLoginCodeExpire: { type: Date,   select: false },

    // ── Email verification ───────────────────────────────────
    // No default on purpose: accounts created before email verification
    // existed have no value and keep working. New signups store `false`.
    isVerified: { type: Boolean },
    emailVerificationToken:  { type: String, select: false },
    emailVerificationExpire: { type: Date,   select: false },
    verificationEmailSentAt: { type: Date,   select: false },

    // ── Password reset ───────────────────────────────────────
    resetPasswordToken:  String,
    resetPasswordExpire: Date,
    resetEmailSentAt:    { type: Date, select: false },
  },
  { timestamps: true }
);

// Index for admin user list (role + createdAt)
userSchema.index({ role: 1, createdAt: -1 });

// Hash password before save
userSchema.pre('save', async function (next) {
  if (!this.isModified('password') || !this.password) return next();
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
  next();
});

userSchema.methods.matchPassword = async function (enteredPassword) {
  if (!this.password || !enteredPassword) return false;
  return bcrypt.compare(enteredPassword, this.password);
};

// Only an explicit `false` means unverified (older accounts have no value)
userSchema.methods.isEmailUnverified = function () {
  return this.isVerified === false;
};

module.exports = mongoose.model('User', userSchema);
