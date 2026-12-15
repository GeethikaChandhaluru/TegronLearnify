const path = require('path');
const dotenv = require('dotenv');

// Always load backend/.env, whatever directory the process was started from.
// (Starting from another folder previously left variables such as
// RAZORPAY_KEY_ID undefined and crashed the server.)
dotenv.config({ path: path.join(__dirname, '..', '..', '.env') });

const has = (name) => Boolean(process.env[name] && String(process.env[name]).trim());

// Needed for the API to work at all
const CORE = ['MONGO_URI', 'JWT_SECRET'];

// Each integration is optional in development; the related feature reports
// "not configured" instead of crashing the whole server.
const INTEGRATIONS = {
  razorpay:   ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET'],
  cloudinary: ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'],
  // Supabase Auth: sign-up, sign-in, Google sign-in, password reset
  supabase:   ['SUPABASE_URL', 'SUPABASE_ANON_KEY'],
};

// Everything a production deployment must have (checked by `npm run check:env`)
const PRODUCTION_REQUIRED = [...CORE, 'CLIENT_URL', ...Object.values(INTEGRATIONS).flat()];

const isConfigured = (integration) => INTEGRATIONS[integration].every(has);

const isProduction = () => process.env.NODE_ENV === 'production';

// Frontend origins: CLIENT_URL may hold several comma-separated origins.
// (Allowed by CORS.)
const clientOrigins = () =>
  String(process.env.CLIENT_URL || 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);

const clientUrl = () => clientOrigins()[0];

// Returns { missingCore, missingIntegrations } without printing any values
const checkEnv = () => ({
  missingCore: CORE.filter((n) => !has(n)),
  missingIntegrations: Object.entries(INTEGRATIONS)
    .filter(([, vars]) => !vars.every(has))
    .map(([name, vars]) => ({ name, missing: vars.filter((v) => !has(v)) })),
});

module.exports = {
  has,
  isConfigured,
  isProduction,
  clientOrigins,
  clientUrl,
  checkEnv,
  PRODUCTION_REQUIRED,
};
