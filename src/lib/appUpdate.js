// Keeps an open copy of the app working across deploys.
//
// Parts of the app are downloaded on first use (editor, file viewer, Vault,
// Projects, cloud sync). Every deploy gives those files new names, so a copy
// that was left open (common for the installed app on a phone) asks for names
// that no longer exist. Instead of crashing, it saves any typing and reloads
// once to pick up the new version.

import { toast } from './toast.js';

const RELOAD_KEY = 'manager_update_reload_at';
const RELOAD_COOLDOWN_MS = 60 * 1000; // never loop: at most one automatic reload a minute

let beforeReload = null;

/** Registers work to finish before an automatic reload (e.g. saving typing). */
export function setBeforeReload(fn) {
  beforeReload = fn;
}

/** True for "this chunk no longer exists" style errors. */
export function isChunkLoadError(err) {
  const msg = String(err?.message || err || '');
  return /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Loading chunk [\w-]+ failed|Unable to preload CSS/i.test(msg);
}

function recentlyReloaded() {
  try {
    return Date.now() - Number(sessionStorage.getItem(RELOAD_KEY) || 0) < RELOAD_COOLDOWN_MS;
  } catch {
    return false;
  }
}

/** Saves pending work, then reloads. Returns false when a reload just happened (to avoid loops). */
export async function reloadForUpdate({ force = false } = {}) {
  if (!force && recentlyReloaded()) return false;
  try { sessionStorage.setItem(RELOAD_KEY, String(Date.now())); } catch { /* ignore */ }
  if (beforeReload) {
    // Don't let a stuck save block the reload forever
    await Promise.race([Promise.resolve().then(beforeReload).catch(() => {}), new Promise(r => setTimeout(r, 1500))]);
  }
  window.location.reload();
  return true;
}

/**
 * Wraps a dynamic import: if the file is gone (new deploy), reload once.
 * If it still fails right after a reload, the error is passed on.
 */
export function importWithReload(loader) {
  return () => loader().catch(async (err) => {
    if (isChunkLoadError(err) && (await reloadForUpdate())) {
      return new Promise(() => {}); // page is reloading
    }
    throw err;
  });
}

let updateToastShown = false;
function announceUpdate() {
  if (updateToastShown) return;
  updateToastShown = true;
  toast.info('A new version of Manager is ready.', {
    duration: 0,
    action: { label: 'Reload', onClick: () => reloadForUpdate({ force: true }) },
  });
}

/** Registers the service worker and tells the user when a new version is live. */
export function registerServiceWorker() {
  // Vite reports failed preloads of code-split files here
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    reloadForUpdate().then(reloaded => { if (!reloaded) announceUpdate(); });
  });

  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const hadController = !!navigator.serviceWorker.controller;
  // A new service worker took over: this page is still running the old version
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) announceUpdate();
  });
  window.addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('/sw.js');
      // Check for a new deploy whenever the app comes back to the screen
      let lastCheck = Date.now();
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && Date.now() - lastCheck > 10 * 60 * 1000) {
          lastCheck = Date.now();
          reg.update().catch(() => {});
        }
      });
    } catch (err) {
      console.warn('Service worker registration failed:', err);
    }
  });
}
