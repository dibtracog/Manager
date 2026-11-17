import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

// Singleton Supabase client instance
export const supabase = isSupabaseConfigured 
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      }
    })
  : null;

/**
 * Initiates Google OAuth sign-in flow.
 * Requests Google Drive AppData scope to allow zero-cost storage of user media blobs.
 */
export async function signInWithGoogle() {
  if (!supabase) {
    throw new Error('Supabase is not configured. Please set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your .env or hosting environment.');
  }

  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: window.location.origin,
      scopes: 'https://www.googleapis.com/auth/drive.appdata',
      queryParams: {
        access_type: 'offline',
        prompt: 'consent',
      },
    },
  });

  if (error) throw error;
}

/**
 * Signs the current user out.
 */
export async function signOut() {
  if (!supabase) return;
  clearProviderToken();
  const { error } = await supabase.auth.signOut();
  if (error) {
    console.error('Supabase signOut error:', error);
    throw error;
  }
}

/**
 * Retrieves the active session, if any.
 */
export async function getSession() {
  if (!supabase) return null;
  const { data: { session } } = await supabase.auth.getSession();
  return session;
}

/**
 * Subscribes to authentication state changes (SIGNED_IN, SIGNED_OUT, TOKEN_REFRESHED).
 */
export function onAuthStateChange(callback) {
  if (!supabase) {
    return { data: { subscription: { unsubscribe: () => {} } } };
  }
  return supabase.auth.onAuthStateChange(callback);
}

// ──────────────────────────────────────────────────────────────────────────
// Google Drive access-token lifecycle
//
// Supabase stores Google's `provider_token` from the OAuth callback but never
// refreshes it. Google access tokens expire after ~1 hour, after which every
// Drive call fails with 401. We track when we first saw each token so we can
// stop using it before it expires and tell the UI to offer "Reconnect Drive".
// ──────────────────────────────────────────────────────────────────────────
const DRIVE_TOKEN_KEY = 'manager_google_drive_token_v1';
const DRIVE_TOKEN_TTL_MS = 50 * 60 * 1000; // Google issues 60 min; keep a safety margin
const driveTokenListeners = new Set();

function readDriveTokenRecord() {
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
  driveTokenListeners.forEach(cb => {
    try { cb(); } catch { /* listener errors must not break sync */ }
  });
}

/** Records a newly issued provider token (call on SIGNED_IN). */
export function rememberProviderToken(session) {
  const token = session?.provider_token;
  if (!token) return;
  const existing = readDriveTokenRecord();
  if (existing?.token === token) return; // same token, keep original issue time
  writeDriveTokenRecord({ token, expiresAt: Date.now() + DRIVE_TOKEN_TTL_MS });
}

/** Marks the current provider token as unusable (Google returned 401). */
export function markProviderTokenExpired() {
  const existing = readDriveTokenRecord();
  if (existing && existing.expiresAt === 0) return;
  writeDriveTokenRecord({ token: existing?.token || null, expiresAt: 0 });
}

export function clearProviderToken() {
  writeDriveTokenRecord(null);
}

/** True if we hold a Drive token that has not expired. */
export function isDriveTokenUsable() {
  const rec = readDriveTokenRecord();
  return Boolean(rec?.token && rec.expiresAt > Date.now());
}

/** Subscribe to Drive token state changes (stored / expired / cleared). */
export function onDriveTokenChange(cb) {
  driveTokenListeners.add(cb);
  return () => driveTokenListeners.delete(cb);
}

/**
 * Returns a still-valid Google access token for Drive, or null if the user
 * needs to reconnect. Never returns a token we know has expired.
 */
export async function getGoogleProviderToken() {
  if (!supabase) return null;

  const { data: { session } } = await supabase.auth.getSession();
  // A token we haven't seen yet means a fresh OAuth round-trip just happened.
  if (session?.provider_token) rememberProviderToken(session);

  const rec = readDriveTokenRecord();
  if (rec?.token && rec.expiresAt > Date.now()) return rec.token;
  return null;
}
