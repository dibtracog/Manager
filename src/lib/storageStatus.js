// Browser storage durability.
//
// By default a site's IndexedDB is "best effort": Chrome may clear it when the
// device is low on space, and Safari on iOS can clear a website's data after
// ~7 days without a visit (installed home-screen apps are exempt). Asking for
// persistent storage protects anything not yet synced (or everything, when
// the app is used without signing in).

const supported = () => typeof navigator !== 'undefined' && !!navigator.storage;

/** { supported, persisted, usage, quota } (bytes; null when unknown) */
export async function getStorageStatus() {
  if (!supported()) return { supported: false, persisted: false, usage: null, quota: null };
  const [estimate, persisted] = await Promise.all([
    navigator.storage.estimate?.().catch(() => null),
    navigator.storage.persisted?.().catch(() => false),
  ]);
  return {
    supported: true,
    persisted: Boolean(persisted),
    usage: estimate?.usage ?? null,
    quota: estimate?.quota ?? null,
  };
}

/** Asks the browser to keep this site's data. Resolves to true when granted. */
export async function requestPersistentStorage() {
  if (!supported() || !navigator.storage.persist) return false;
  try {
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

/**
 * Asks once at startup where that's silent (Chromium decides automatically,
 * and grants it to installed apps). Firefox shows a permission prompt, so
 * there it's only requested from the Settings button.
 */
export async function requestPersistenceQuietly() {
  if (!supported()) return false;
  if (await navigator.storage.persisted?.().catch(() => false)) return true;
  const isFirefox = /firefox/i.test(navigator.userAgent || '');
  if (isFirefox) return false;
  return requestPersistentStorage();
}

export function formatStorage(bytes) {
  if (bytes == null) return '—';
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  if (bytes >= 1024 ** 2) return `${Math.round(bytes / 1024 ** 2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
