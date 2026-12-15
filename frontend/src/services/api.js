import axios from 'axios';
import { supabase } from './supabase';

// ── Axios instance ─────────────────────────────────────────
const API = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'https://tegronlearnify-2.onrender.com/api',
  timeout: 15000,          // fail fast after 15 s instead of hanging forever
});

// Attach JWT token
API.interceptors.request.use((config) => {
  const token = localStorage.getItem('tn_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  if (config.data instanceof FormData) delete config.headers['Content-Type'];
  return config;
});

// ── Session renewal ────────────────────────────────────────
// Our own session token is issued from a Supabase sign-in. When it expires, the
// Supabase session (which refreshes itself) is exchanged once for a new one.
let renewing = null;
export const renewSession = () => {
  if (!renewing) {
    renewing = (async () => {
      if (!supabase) return null;
      const { data } = await supabase.auth.getSession();
      if (!data.session) return null;
      const res = await API.post('/auth/supabase', { accessToken: data.session.access_token }, { _noRenew: true });
      localStorage.setItem('tn_token', res.data.data.token);
      return res.data.data;
    })()
      .catch(() => null)
      .finally(() => { renewing = null; });
  }
  return renewing;
};

export const SESSION_EXPIRED_EVENT = 'tl:session-expired';

API.interceptors.response.use(undefined, async (error) => {
  const cfg = error.config || {};
  const hadToken = Boolean(cfg.headers?.Authorization);
  if (error.response?.status === 401 && hadToken && !cfg._noRenew) {
    if (!cfg._retried) {
      const user = await renewSession();
      if (user) {
        cfg._retried = true;
        cfg.headers.Authorization = `Bearer ${user.token}`;
        return API.request(cfg);
      }
    }
    localStorage.removeItem('tn_token');
    window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
  }
  return Promise.reject(error);
});

// Network failures (server down, offline, timeout) have no response object.
// Give them a clear message so pages never show a vague "Something went wrong".
API.interceptors.response.use(undefined, (error) => {
  if (!error.response) {
    error.response = {
      status: 0,
      data: {
        message: error.code === 'ECONNABORTED'
          ? 'The server is taking too long to respond. Please try again.'
          : 'Cannot reach the server. Please check your connection and try again.',
      },
    };
  }
  return Promise.reject(error);
});

// ── Simple in-memory cache ─────────────────────────────────
// Avoids re-fetching the same GET endpoint repeatedly within
// the same session (e.g. navigating back to Home).
const cache    = new Map();   // key → { data, ts }
const CACHE_MS = 60_000;      // 60-second TTL

function cachedGet(url, params) {
  const key = url + (params ? JSON.stringify(params) : '');
  const hit  = cache.get(key);
  if (hit && Date.now() - hit.ts < CACHE_MS) return Promise.resolve(hit.data);

  const req = API.get(url, params ? { params } : undefined).then(res => {
    cache.set(key, { data: res, ts: Date.now() });
    return res;
  });
  return req;
}

// Call this after any write that invalidates cached data
export function invalidateCache(prefix) {
  for (const k of cache.keys()) {
    if (k.startsWith(prefix)) cache.delete(k);
  }
}

// ── Request deduplication ──────────────────────────────────
// If the same GET is in-flight, return the same Promise rather
// than firing two parallel requests.
const inFlight = new Map();

function deduped(key, fn) {
  if (inFlight.has(key)) return inFlight.get(key);
  const p = fn().finally(() => inFlight.delete(key));
  inFlight.set(key, p);
  return p;
}

// ── AUTH ───────────────────────────────────────────────────
export const getMe          = ()     => deduped('me', () => API.get('/auth/me'));
// Sign-in itself happens in Supabase; this swaps the Supabase session for ours
export const supabaseExchange = (accessToken) => API.post('/auth/supabase', { accessToken });


// ── BOOKS ──────────────────────────────────────────────────
export const getAllBooks  = ()         => deduped('books', () => cachedGet('/books'));
export const getBook      = (id)       => deduped(`book:${id}`, () => cachedGet(`/books/${id}`));
export const addBook      = (formData) => API.post('/books', formData).then(r => { invalidateCache('/books'); return r; });
export const updateBook   = (id, fd)   => API.put(`/books/${id}`, fd).then(r => { invalidateCache('/books'); return r; });
export const deleteBook   = (id)       => API.delete(`/books/${id}`).then(r => { invalidateCache('/books'); return r; });

// ── CART ───────────────────────────────────────────────────
export const getCart        = ()    => deduped('cart', () => API.get('/cart'));
export const addToCart      = (id)  => API.post(`/cart/${id}`);
export const removeFromCart = (id)  => API.delete(`/cart/${id}`);
export const clearCart      = ()    => API.delete('/cart/clear');
export const mergeCart      = (bookIds) => API.post('/cart/merge', { bookIds });

// ── ORDERS ─────────────────────────────────────────────────
export const buyNow          = (id) => API.post(`/orders/buy-now/${id}`).then(r => { invalidateCache('/orders/purchased'); return r; });
export const checkoutCart    = ()   => API.post('/orders/checkout').then(r => { invalidateCache('/orders/purchased'); return r; });
export const getMyOrders     = ()   => API.get('/orders');
export const getPurchasedBooks = ()  => deduped('purchased', () => cachedGet('/orders/purchased'));
export const getBookAccess   = (bookId) => API.get(`/orders/library/${bookId}/access`);
// Absolute URL for a backend path such as /orders/library/file?token=...
export const apiUrl = (path) => `${(API.defaults.baseURL || '').replace(/\/+$/, '')}${path}`;

// ── PAYMENTS ───────────────────────────────────────────────
// The server prices the order itself; only *what* is being bought is sent.
export const createPaymentOrder    = (data) => API.post('/payments/create-order', data);
export const verifyRazorpayPayment = (data) => API.post('/payments/verify-payment', data)
  .then(r => { invalidateCache('/orders/purchased'); return r; });
export const cancelPayment         = (razorpay_order_id) => API.post('/payments/cancel', { razorpay_order_id });

// ── ADMIN ──────────────────────────────────────────────────
export const getAdminStats    = ()         => deduped('admin:stats',    () => cachedGet('/admin/stats'));
export const getAdminRevenue  = (params)   => API.get('/admin/revenue', { params });
export const getAdminUsers    = ()         => deduped('admin:users',    () => cachedGet('/admin/users'));
export const getAdminOrders   = ()         => deduped('admin:orders',   () => cachedGet('/admin/orders'));
export const getAdminPurchased = ()        => API.get('/admin/purchased');
export const getAdminPayments  = ()        => deduped('admin:payments', () => cachedGet('/admin/payments'));

// For tests
export const _api = API;
