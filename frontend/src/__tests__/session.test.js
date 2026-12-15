// Session renewal: an expired app token is renewed once from the Supabase
// session; if that is impossible the app signs the customer out.
import { describe, test, expect, vi, beforeEach } from 'vitest';

const getSession = vi.fn();
vi.mock('../services/supabase', () => ({ supabase: { auth: { getSession } } }));

const { _api, getMe, SESSION_EXPIRED_EVENT } = await import('../services/api');

const calls = [];
let reply;
_api.defaults.adapter = async (config) => {
  calls.push({ url: config.url, auth: config.headers.Authorization, data: config.data });
  const [status, data] = reply(config);
  if (status >= 400) {
    const err = new Error(`HTTP ${status}`);
    err.config = config; err.response = { status, data, config, headers: {} };
    throw err;
  }
  return { status, data, config, headers: {}, statusText: 'OK' };
};

beforeEach(() => { calls.length = 0; localStorage.clear(); getSession.mockReset(); });

describe('Expired session handling', () => {
  test('expired token is renewed from the Supabase session and the request retried', async () => {
    localStorage.setItem('tn_token', 'old');
    getSession.mockResolvedValue({ data: { session: { access_token: 'sb-fresh' } } });
    reply = (c) => {
      if (c.url === '/auth/supabase') return [200, { data: { token: 'new', username: 'R' } }];
      return c.headers.Authorization === 'Bearer new' ? [200, { data: { username: 'R' } }] : [401, { message: 'expired' }];
    };
    const res = await getMe();
    expect(res.data.data.username).toBe('R');
    expect(localStorage.getItem('tn_token')).toBe('new');
    expect(JSON.parse(calls.find((c) => c.url === '/auth/supabase').data)).toEqual({ accessToken: 'sb-fresh' });
  });

  test('without a Supabase session the customer is signed out', async () => {
    localStorage.setItem('tn_token', 'old');
    getSession.mockResolvedValue({ data: { session: null } });
    reply = () => [401, { message: 'expired' }];
    const expired = vi.fn();
    window.addEventListener(SESSION_EXPIRED_EVENT, expired);
    await expect(_api.get('/orders/purchased')).rejects.toThrow();
    expect(localStorage.getItem('tn_token')).toBeNull();
    expect(expired).toHaveBeenCalledTimes(1);
    expect(calls.filter((c) => c.url === '/auth/supabase')).toHaveLength(0);
  });

  test('a guest request that gets 401 does not trigger renewal', async () => {
    reply = () => [401, { message: 'no token' }];
    await expect(_api.get('/cart')).rejects.toThrow();
    expect(getSession).not.toHaveBeenCalled();
  });
});
