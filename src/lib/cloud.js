// Thin, lightweight facade over cloud sync (sync.js + supabase.js).
//
// The Supabase library is the largest dependency (~220 KB). Your tasks come
// from IndexedDB, so the app doesn't need it to draw the feed: this module
// loads it in the background (or not at all when Supabase isn't configured)
// and forwards calls once it's ready.

import { importWithReload } from './appUpdate.js';

export const isSupabaseConfigured = Boolean(
  import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY
);

// After a deploy the old file names are gone: reload once instead of
// leaving sync silently broken until the app is restarted.
let syncModule = null;
const loadSync = () => (syncModule ||= importWithReload(() => import('./sync.js'))().catch(err => {
  syncModule = null; // let the next call try again
  throw err;
}));
const loadAuth = importWithReload(() => import('./supabase.js'));

// Start fetching right away (in parallel with the first render) when configured
if (isSupabaseConfigured) loadSync();

/** Wraps a sync.js function: no-op (returns `fallback`) when Supabase isn't configured. */
const forward = (name, fallback) => async (...args) => {
  if (!isSupabaseConfigured) return typeof fallback === 'function' ? fallback(...args) : fallback;
  const mod = await loadSync();
  return mod[name](...args);
};

export const syncAllData = forward('syncAllData', { success: true, mode: 'local', driveReady: false });
export const syncSingleTaskUpsert = forward('syncSingleTaskUpsert');
export const syncSingleTaskDelete = forward('syncSingleTaskDelete');
export const syncSingleVaultUpsert = forward('syncSingleVaultUpsert', (asset) => asset);
export const syncSingleVaultDelete = forward('syncSingleVaultDelete');
export const cancelPendingDeletes = forward('cancelPendingDeletes');
export const getPendingChangeCount = forward('getPendingChangeCount', 0);
export const downloadVaultAsset = forward('downloadVaultAsset', () => {
  throw new Error('Cloud sync is not configured.');
});
export const getDriveUsage = forward('getDriveUsage', () => {
  throw new Error('Cloud sync is not configured.');
});
export const deleteDriveFiles = forward('deleteDriveFiles', 0);
export const deleteAllCloudData = forward('deleteAllCloudData');

/** Subscribes to sync.js events; works before the module has loaded. */
export function onSyncEvent(cb) {
  let unsubscribe = null;
  let cancelled = false;
  if (isSupabaseConfigured) {
    loadSync().then(mod => {
      if (!cancelled) unsubscribe = mod.onSyncEvent(cb);
    });
  }
  return () => {
    cancelled = true;
    unsubscribe?.();
  };
}

/** Realtime cross-device updates; returns { unsubscribe } immediately. */
export function subscribeToCloudChanges(user, handlers) {
  let sub = null;
  let cancelled = false;
  if (isSupabaseConfigured && user) {
    loadSync().then(mod => {
      if (!cancelled) sub = mod.subscribeToCloudChanges(user, handlers);
    });
  }
  return {
    unsubscribe: () => {
      cancelled = true;
      sub?.unsubscribe();
    },
  };
}

// ── Auth ──

export async function signInWithGoogle() {
  const mod = await loadAuth();
  return mod.signInWithGoogle();
}

/** Restores Drive access without a sign-in when possible; false = sign in. */
export async function renewGoogleDriveAccess() {
  if (!isSupabaseConfigured) return false;
  const mod = await loadAuth();
  return mod.renewGoogleDriveAccess();
}

/** Renews an expired Drive token in the background (rate-limited inside). */
export async function ensureDriveToken() {
  if (!isSupabaseConfigured) return null;
  const mod = await loadAuth();
  return mod.getGoogleProviderToken();
}

export async function signOut() {
  if (!isSupabaseConfigured) return;
  const mod = await loadAuth();
  return mod.signOut();
}

/** Same shape as supabase.auth.onAuthStateChange: { data: { subscription } }. */
export function onAuthStateChange(callback) {
  let subscription = null;
  let cancelled = false;
  if (isSupabaseConfigured) {
    loadAuth().then(mod => {
      if (cancelled) return;
      subscription = mod.onAuthStateChange(callback)?.data?.subscription || null;
    });
  }
  return {
    data: {
      subscription: {
        unsubscribe: () => {
          cancelled = true;
          subscription?.unsubscribe?.();
        },
      },
    },
  };
}
