import { createClient } from '@supabase/supabase-js';
import { rememberProviderToken, clearProviderToken, readDriveTokenRecord, renewDriveToken } from './driveToken.js';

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

// Drive token tracking lives in driveToken.js (re-exported for existing imports)
export {
  rememberProviderToken,
  markProviderTokenExpired,
  clearProviderToken,
  isDriveTokenUsable,
  onDriveTokenChange,
} from './driveToken.js';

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
  // Expired: swap the stored refresh token for a new one (null if we can't).
  return renewDriveToken(supabaseAccessToken);
}

async function supabaseAccessToken() {
  const { data: { session } } = await supabase.auth.getSession();
  return session?.access_token || null;
}

/**
 * Tries to restore Drive access without a sign-in (Reconnect button).
 * Returns true on success; false means a Google sign-in is needed.
 */
export async function renewGoogleDriveAccess() {
  if (!supabase) return false;
  return Boolean(await renewDriveToken(supabaseAccessToken, { force: true }));
}
