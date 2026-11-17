// Small per-device preferences (no heavy imports).

const KEEP_OFFLINE_KEY = 'manager_keep_files_offline';

/** "Keep all files offline": otherwise Drive files download when first opened. */
export function getKeepFilesOffline() {
  try { return localStorage.getItem(KEEP_OFFLINE_KEY) === '1'; } catch { return false; }
}

export function setKeepFilesOffline(value) {
  try { localStorage.setItem(KEEP_OFFLINE_KEY, value ? '1' : '0'); } catch { /* ignore */ }
}
