// Helpers for sending visitors to sign in and returning them afterwards.

// Accept only same-site relative paths (prevents open redirects)
export const safeRedirect = (value) => {
  if (typeof value !== 'string') return '';
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return '';
  return value;
};

// "/login?redirect=/books/123%3Fbuy%3D1"
export const loginPath = (redirect, page = '/login') => {
  const r = safeRedirect(redirect);
  return r ? `${page}?redirect=${encodeURIComponent(r)}` : page;
};

// Where to go after a successful sign-in
export const postLoginPath = (redirect, user) =>
  safeRedirect(redirect) || (user?.role === 'admin' ? '/admin' : '/');
