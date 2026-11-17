// ──────────────────────────────────────────────────────────────────────────
// Google Drive access-token lifecycle (no Supabase import, so the UI can use
// it without loading the Supabase library up front).
//
// Supabase stores Google's `provider_token` from the OAuth callback but never
// refreshes it. Google access tokens expire after ~1 hour. At sign-in Google
// also hands over a long-lived `provider_refresh_token`; we keep it on this
// device and swap it for fresh access tokens through /api/google-refresh
// (which holds the OAuth client secret). "Reconnect Drive" is only needed
// when that renewal is missing, revoked or not working.
// ──────────────────────────────────────────────────────────────────────────
const DRIVE_TOKEN_KEY = 'manager_google_drive_token_v1';
const DRIVE_REFRESH_KEY = 'manager_google_drive_refresh_v1';
const DRIVE_TOKEN_TTL_MS = 50 * 60 * 1000; // Google issues 60 min; keep a safety margin
const RENEW_MARGIN_S = 10 * 60; // renew 10 min before Google's expiry
const RENEW_RETRY_MS = 5 * 60 * 1000; // after a failed renewal, wait before trying again
export const DRIVE_REFRESH_ENDPOINT = '/api/google-refresh';

const driveTokenListeners = new Set();
let renewalFailing = false;
let nextRenewalAt = 0;
let renewalInFlight = null;

const notify = () => {
  driveTokenListeners.forEach(cb => {
    try { cb(); } catch { /* listener errors must not break sync */ }
  });
};

// Another tab renewed or reconnected: refresh this tab's banner state.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === DRIVE_TOKEN_KEY || e.key === DRIVE_REFRESH_KEY || e.key === null) {
      if (isDriveTokenUsable()) renewalFailing = false;
      notify();
    }
  });
}

export function readDriveTokenRecord() {
  try {
    const raw = localStorage.getItem(DRIVE_TOKEN_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeDriveTokenRecord(record) {
  try {
    if (record) localStorage.setItem(DRIVE_TOKEN_KEY, JSON.stringify(record));
    else localStorage.removeItem(DRIVE_TOKEN_KEY);
  } catch {
    // storage unavailable: token tracking degrades to session-only
  }
  notify();
}

function readRefreshToken() {
  try {
    return localStorage.getItem(DRIVE_REFRESH_KEY) || null;
  } catch {
    return null;
  }
}

function writeRefreshToken(token) {
  try {
    if (token) localStorage.setItem(DRIVE_REFRESH_KEY, token);
    else localStorage.removeItem(DRIVE_REFRESH_KEY);
  } catch {
    // storage unavailable: renewal won't survive a restart
  }
}

/**
 * Records the Drive tokens from a Supabase session (call on every auth event).
 * The session keeps returning the token from the original sign-in even after
 * we've renewed it, so we remember which session token we've already seen
 * (`sessionToken`) instead of comparing against the current token.
 */
export function rememberProviderToken(session) {
  const refresh = session?.provider_refresh_token;
  if (refresh && refresh !== readRefreshToken()) {
    writeRefreshToken(refresh);
    renewalFailing = false;
    nextRenewalAt = 0;
  }

  const token = session?.provider_token;
  if (!token) {
    if (refresh) notify();
    return;
  }
  const existing = readDriveTokenRecord();
  if ((existing?.sessionToken ?? existing?.token) === token) return; // already seen
  renewalFailing = false;
  writeDriveTokenRecord({ token, sessionToken: token, expiresAt: Date.now() + DRIVE_TOKEN_TTL_MS });
}

/** Stores an access token issued by /api/google-refresh. */
export function storeRenewedToken(token, expiresInSeconds) {
  const seconds = Math.max(60, (Number(expiresInSeconds) || 3600) - RENEW_MARGIN_S);
  const existing = readDriveTokenRecord();
  renewalFailing = false;
  nextRenewalAt = 0;
  writeDriveTokenRecord({
    token,
    sessionToken: existing?.sessionToken ?? existing?.token ?? null,
    expiresAt: Date.now() + seconds * 1000,
  });
}

/** Marks the current provider token as unusable (Google returned 401). */
export function markProviderTokenExpired() {
  const existing = readDriveTokenRecord();
  if (existing && existing.expiresAt === 0) return;
  writeDriveTokenRecord({
    token: existing?.token || null,
    sessionToken: existing?.sessionToken ?? existing?.token ?? null,
    expiresAt: 0,
  });
}

export function clearProviderToken() {
  writeRefreshToken(null);
  renewalFailing = false;
  nextRenewalAt = 0;
  writeDriveTokenRecord(null);
}

/** True if we hold a Drive token that has not expired. */
export function isDriveTokenUsable() {
  const rec = readDriveTokenRecord();
  return Boolean(rec?.token && rec.expiresAt > Date.now());
}

/** True if this device can renew Drive access without a new sign-in. */
export function hasDriveRenewal() {
  return Boolean(readRefreshToken());
}

/** True when the user has to sign in again for Drive to work. */
export function driveNeedsReconnect() {
  if (isDriveTokenUsable()) return false;
  return !hasDriveRenewal() || renewalFailing;
}

/**
 * Swaps the stored refresh token for a fresh access token.
 * Returns the token, or null (and flags "needs reconnect") when it can't.
 * Concurrent callers share one request; failures back off for 5 minutes
 * unless `force` is set (the user pressed Reconnect).
 *
 * @param {() => Promise<string|null>} getSupabaseAccessToken
 */
export function renewDriveToken(getSupabaseAccessToken, { force = false, fetchImpl } = {}) {
  const refreshToken = readRefreshToken();
  if (!refreshToken) return Promise.resolve(null);
  if (renewalInFlight) return renewalInFlight;
  if (!force && Date.now() < nextRenewalAt) return Promise.resolve(null);

  const doFetch = fetchImpl || ((...args) => fetch(...args));
  renewalInFlight = (async () => {
    try {
      const accessToken = await getSupabaseAccessToken();
      if (!accessToken) return null; // signed out: nothing to renew for
      const res = await doFetch(DRIVE_REFRESH_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({ refresh_token: refreshToken }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.access_token) {
        storeRenewedToken(data.access_token, data.expires_in);
        return data.access_token;
      }
      // Google revoked it (password change, removed access, 6 months unused,
      // or 7 days in an OAuth app still in "Testing"): only a sign-in helps.
      if (data.error === 'invalid_grant') writeRefreshToken(null);
      else console.warn('Drive renewal failed:', res.status, data.error || '');
      markRenewalFailed();
      return null;
    } catch (err) {
      console.warn('Drive renewal failed:', err?.message);
      markRenewalFailed();
      return null;
    } finally {
      renewalInFlight = null;
    }
  })();
  return renewalInFlight;
}

function markRenewalFailed() {
  renewalFailing = true;
  nextRenewalAt = Date.now() + RENEW_RETRY_MS;
  notify();
}

/** Subscribe to Drive token state changes (stored / expired / cleared). */
export function onDriveTokenChange(cb) {
  driveTokenListeners.add(cb);
  return () => driveTokenListeners.delete(cb);
}
