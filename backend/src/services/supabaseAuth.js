// Verifies a Supabase Auth access token by asking Supabase who it belongs to.
// Works for every Supabase project (legacy HS256 or new asymmetric keys) and
// needs only the public anon/publishable key – no service-role key on the server.
const { isConfigured } = require('../config/env');

const httpError = (status, message, code) => {
  const err = new Error(message);
  err.statusCode = status;
  if (code) err.code = code;
  return err;
};

let fetchImpl = (...args) => fetch(...args);

const getSupabaseUser = async (accessToken) => {
  if (!isConfigured('supabase')) {
    throw httpError(503, 'Sign-in is not configured yet. Please try again later.', 'AUTH_NOT_CONFIGURED');
  }
  if (typeof accessToken !== 'string' || accessToken.length < 20 || accessToken.length > 8192) {
    throw httpError(401, 'Your sign-in session is invalid. Please sign in again.');
  }
  const base = process.env.SUPABASE_URL.trim().replace(/\/+$/, '');
  let res;
  try {
    res = await fetchImpl(`${base}/auth/v1/user`, {
      headers: { apikey: process.env.SUPABASE_ANON_KEY.trim(), Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw httpError(502, 'Could not reach the sign-in service. Please try again.');
  }
  if (res.status === 401 || res.status === 403) {
    throw httpError(401, 'Your sign-in session has expired. Please sign in again.');
  }
  if (!res.ok) throw httpError(502, 'The sign-in service returned an error. Please try again.');
  const user = await res.json();
  if (!user || typeof user.id !== 'string') throw httpError(401, 'Your sign-in session is invalid. Please sign in again.');
  return user;
};

module.exports = { getSupabaseUser, httpError, _setFetch: (fn) => { fetchImpl = fn; } };
