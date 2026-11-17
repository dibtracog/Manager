import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { refreshGoogleToken } from '../../api/google-refresh.js';

const json = (status, body) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json' },
});

let store;
let mod;
beforeEach(async () => {
  store = new Map();
  vi.stubGlobal('localStorage', {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: k => store.delete(k),
  });
  vi.resetModules();
  mod = await import('./driveToken.js');
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const signedIn = { provider_token: 'tok-1', provider_refresh_token: 'refresh-1' };
const getAccess = async () => 'supabase-jwt';

describe('Drive token renewal (client)', () => {
  it('keeps the refresh token from sign-in, so an expired token is not "needs reconnect"', () => {
    mod.rememberProviderToken(signedIn);
    expect(mod.isDriveTokenUsable()).toBe(true);
    mod.markProviderTokenExpired();
    expect(mod.isDriveTokenUsable()).toBe(false);
    expect(mod.hasDriveRenewal()).toBe(true);
    expect(mod.driveNeedsReconnect()).toBe(false);
  });

  it('without a refresh token an expired token needs reconnecting', () => {
    mod.rememberProviderToken({ provider_token: 'tok-1' });
    mod.markProviderTokenExpired();
    expect(mod.driveNeedsReconnect()).toBe(true);
  });

  it('renews through the API and stores the new token', async () => {
    mod.rememberProviderToken(signedIn);
    mod.markProviderTokenExpired();
    const fetchImpl = vi.fn(async () => json(200, { access_token: 'tok-2', expires_in: 3599 }));
    await expect(mod.renewDriveToken(getAccess, { fetchImpl })).resolves.toBe('tok-2');
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('/api/google-refresh');
    expect(init.headers.Authorization).toBe('Bearer supabase-jwt');
    expect(JSON.parse(init.body)).toEqual({ refresh_token: 'refresh-1' });
    expect(mod.isDriveTokenUsable()).toBe(true);
    expect(mod.readDriveTokenRecord().token).toBe('tok-2');
  });

  it('does not let the stale sign-in token overwrite a renewed one', async () => {
    mod.rememberProviderToken(signedIn);
    mod.markProviderTokenExpired();
    await mod.renewDriveToken(getAccess, { fetchImpl: async () => json(200, { access_token: 'tok-2', expires_in: 3599 }) });
    // Supabase keeps reporting the original provider_token on later auth events
    mod.rememberProviderToken(signedIn);
    expect(mod.readDriveTokenRecord().token).toBe('tok-2');
  });

  it('shares one request between concurrent callers', async () => {
    mod.rememberProviderToken(signedIn);
    mod.markProviderTokenExpired();
    const fetchImpl = vi.fn(async () => json(200, { access_token: 'tok-2', expires_in: 3599 }));
    const [a, b] = await Promise.all([
      mod.renewDriveToken(getAccess, { fetchImpl }),
      mod.renewDriveToken(getAccess, { fetchImpl }),
    ]);
    expect(a).toBe('tok-2');
    expect(b).toBe('tok-2');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('a revoked refresh token is dropped and asks for a sign-in', async () => {
    mod.rememberProviderToken(signedIn);
    mod.markProviderTokenExpired();
    await expect(mod.renewDriveToken(getAccess, { fetchImpl: async () => json(400, { error: 'invalid_grant' }) })).resolves.toBeNull();
    expect(mod.hasDriveRenewal()).toBe(false);
    expect(mod.driveNeedsReconnect()).toBe(true);
  });

  it('a server problem keeps the refresh token, shows reconnect, and backs off', async () => {
    mod.rememberProviderToken(signedIn);
    mod.markProviderTokenExpired();
    const fetchImpl = vi.fn(async () => json(500, { error: 'not_configured' }));
    await mod.renewDriveToken(getAccess, { fetchImpl });
    expect(mod.hasDriveRenewal()).toBe(true);
    expect(mod.driveNeedsReconnect()).toBe(true);
    await mod.renewDriveToken(getAccess, { fetchImpl }); // within back-off: no request
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    await mod.renewDriveToken(getAccess, { fetchImpl, force: true }); // Reconnect button
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('sign-out clears the refresh token', () => {
    mod.rememberProviderToken(signedIn);
    mod.clearProviderToken();
    expect(mod.hasDriveRenewal()).toBe(false);
    expect(mod.readDriveTokenRecord()).toBeNull();
  });
});

describe('/api/google-refresh', () => {
  const env = {
    GOOGLE_CLIENT_ID: 'cid',
    GOOGLE_CLIENT_SECRET: 'secret',
    VITE_SUPABASE_URL: 'https://proj.supabase.co/',
    VITE_SUPABASE_ANON_KEY: 'anon',
  };

  it('reports missing configuration', async () => {
    const r = await refreshGoogleToken({ refreshToken: 'r', supabaseAccessToken: 'jwt', env: {}, fetchImpl: vi.fn() });
    expect(r).toEqual({ status: 500, body: { error: 'not_configured' } });
  });

  it('rejects callers who are not signed in to Supabase', async () => {
    const fetchImpl = vi.fn(async () => json(401, {}));
    const r = await refreshGoogleToken({ refreshToken: 'r', supabaseAccessToken: 'bad', env, fetchImpl });
    expect(r.status).toBe(401);
    expect(fetchImpl).toHaveBeenCalledTimes(1); // never reached Google
    expect(fetchImpl.mock.calls[0][0]).toBe('https://proj.supabase.co/auth/v1/user');
  });

  it('exchanges the refresh token with Google', async () => {
    const fetchImpl = vi.fn(async (url) => (url.includes('supabase')
      ? json(200, { id: 'u1' })
      : json(200, { access_token: 'new', expires_in: 3599, scope: 'x' })));
    const r = await refreshGoogleToken({ refreshToken: 'r1', supabaseAccessToken: 'jwt', env, fetchImpl });
    expect(r).toEqual({ status: 200, body: { access_token: 'new', expires_in: 3599 } });
    const [url, init] = fetchImpl.mock.calls[1];
    expect(url).toBe('https://oauth2.googleapis.com/token');
    const params = new URLSearchParams(init.body);
    expect(params.get('client_secret')).toBe('secret');
    expect(params.get('refresh_token')).toBe('r1');
    expect(params.get('grant_type')).toBe('refresh_token');
  });

  it('passes invalid_grant through so the app asks for a sign-in', async () => {
    const fetchImpl = vi.fn(async (url) => (url.includes('supabase') ? json(200, {}) : json(400, { error: 'invalid_grant' })));
    const r = await refreshGoogleToken({ refreshToken: 'r1', supabaseAccessToken: 'jwt', env, fetchImpl });
    expect(r).toEqual({ status: 400, body: { error: 'invalid_grant' } });
  });
});
