// Supabase Auth client (sign-up, sign-in, Google sign-in, password reset).
// Only the public project URL and anon/publishable key belong here – never a
// service-role key.
import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const supabase = url && key
  ? createClient(url, key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
  : null;

export const AUTH_NOT_CONFIGURED = 'Sign-in is not available right now. Please try again later.';

export const getSupabase = () => {
  if (!supabase) throw new Error(AUTH_NOT_CONFIGURED);
  return supabase;
};

// Where Supabase sends people back after Google sign-in or email confirmation
export const authCallbackUrl = (redirect) =>
  `${window.location.origin}/auth/callback${redirect ? `?redirect=${encodeURIComponent(redirect)}` : ''}`;

export const resetPasswordUrl = () => `${window.location.origin}/reset-password`;

// Friendly wording for Supabase Auth errors
export const authErrorMessage = (err, fallback = 'Something went wrong. Please try again.') => {
  const code = err?.code || '';
  const msg = err?.message || '';
  if (code === 'invalid_credentials' || /invalid login credentials/i.test(msg)) {
    return 'Incorrect email or password.';
  }
  if (code === 'email_not_confirmed' || /email not confirmed/i.test(msg)) {
    return 'Please confirm your email address first. Check your inbox for the confirmation link.';
  }
  if (code === 'user_already_exists' || /already registered/i.test(msg)) {
    return 'An account with this email already exists. Please sign in instead.';
  }
  if (code === 'weak_password' || /password should/i.test(msg)) {
    return msg || 'Please choose a stronger password.';
  }
  // Per-address cooldown (about 60 seconds between emails to the same address).
  if (/only request this after/i.test(msg)) {
    return 'An email was just sent to this address. Please wait a minute before requesting another.';
  }
  // Project-wide hourly email limit.
  if (code === 'over_email_send_rate_limit' || /rate limit/i.test(msg)) {
    return 'We are sending too many emails right now. Please try again later.';
  }
  if (/failed to fetch|network/i.test(msg)) return 'Cannot reach the sign-in service. Check your connection and try again.';
  return err?.response?.data?.message || msg || fallback;
};

// Supabase reports link problems (expired/used link, cancelled Google sign-in)
// in the URL hash or query string.
export const authErrorFromUrl = (location = window.location) => {
  const params = new URLSearchParams((location.hash || '').replace(/^#/, ''));
  new URLSearchParams(location.search || '').forEach((v, k) => { if (!params.has(k)) params.set(k, v); });
  if (!params.get('error') && !params.get('error_description')) return '';
  const code = params.get('error_code') || params.get('error');
  if (code === 'otp_expired') return 'This link is invalid or has expired. Please request a new one.';
  if (code === 'access_denied' && !params.get('error_code')) return 'Sign-in was cancelled.';
  return params.get('error_description') || 'Sign-in failed. Please try again.';
};
