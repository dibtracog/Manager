// IndexedDB persistent storage utility for Manager
//
// Media (audio recordings, images, PDFs, videos) is stored as binary Blobs in a
// content-addressed `blobs` store instead of base64 data URLs inside each record:
//   • ~33% smaller than base64, and no encode/decode on every load
//   • the same file attached to a task AND registered in the Vault is stored once
//   • records stay small, so loading/saving tasks is fast
//
// The rest of the app keeps working with plain `url` strings: on load, each
// stored blob reference is turned into a stable `blob:` object URL (the same
// content always maps to the same URL, so URL equality checks still work), and
// on save, `data:`/`blob:` URLs are turned back into blob references.

import { dataUrlToBlob } from './lib/googleDrive.js';

const DB_NAME = 'ManagerDB';
const DB_VERSION = 3;
const STORE_NAME = 'tasks';
const VAULT_STORE = 'vault';
const BLOB_STORE = 'blobs';

const ASSET_LIST_KEYS = ['documents', 'images', 'audios', 'videos'];
// Single URL fields on a task that may hold local media
const TASK_URL_FIELDS = [
  ['audioUrl', 'audioBlobRef'],
  ['videoLink', 'videoLinkBlobRef'],
];

// ──────────────────────────────────────────────────────────────────────────
// Cross-tab notifications
//
// The app can be open more than once on a device (installed app + a browser
// tab, or two tabs). Each copy keeps tasks in memory, so without this a stale
// copy could overwrite an edit made in the other. Every write is announced on
// a BroadcastChannel; other copies reload just that record.
// (BroadcastChannel never delivers a message back to the tab that sent it.)
// ──────────────────────────────────────────────────────────────────────────
const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('manager-db') : null;

function announce(store, op, id) {
  try { channel?.postMessage({ store, op, id }); } catch { /* best effort */ }
}

/** cb({ store: 'tasks' | 'vault', op: 'put' | 'delete' | 'clear', id }) for writes made in other tabs. */
export function onOtherTabChange(cb) {
  if (!channel) return () => {};
  const handler = (e) => cb(e.data);
  channel.addEventListener('message', handler);
  return () => channel.removeEventListener('message', handler);
}

// ──────────────────────────────────────────────────────────────────────────
// Connection: opened once and reused (was: a new connection per call)
// ──────────────────────────────────────────────────────────────────────────
let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(VAULT_STORE)) {
        db.createObjectStore(VAULT_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(BLOB_STORE)) {
        db.createObjectStore(BLOB_STORE); // out-of-line key = content hash
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      // Another tab is upgrading the schema: release our handle so it can proceed
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      db.onclose = () => {
        dbPromise = null;
      };
      resolve(db);
    };
    request.onerror = () => {
      dbPromise = null;
      reject(request.error);
    };
    request.onblocked = () => {
      console.warn('IndexedDB upgrade blocked: close other Manager tabs to finish updating.');
    };
  });
  return dbPromise;
}

/** Runs `work(tx)` in one transaction; resolves with its return value on commit. */
async function withTx(storeNames, mode, work) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeNames, mode);
    let result;
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
    result = work(tx);
  });
}

function requestResult(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

// ──────────────────────────────────────────────────────────────────────────
// Blob references
// ──────────────────────────────────────────────────────────────────────────
const refToUrl = new Map();   // ref → blob: URL (stable per session)
const urlToRef = new Map();   // blob: URL → ref
const refToBlob = new Map();  // ref → Blob (already kept alive by its object URL)
const storedRefs = new Set(); // refs known to be persisted in BLOB_STORE
const sessionRefs = new Set(); // refs created this session (protected from GC)

function isLocalMediaUrl(url) {
  return typeof url === 'string' && (url.startsWith('data:') || url.startsWith('blob:'));
}

function urlForRef(ref, blob) {
  let url = refToUrl.get(ref);
  if (!url) {
    url = URL.createObjectURL(blob);
    refToUrl.set(ref, url);
    urlToRef.set(url, ref);
    refToBlob.set(ref, blob);
  }
  return url;
}

// Above this size, skip content hashing (it needs the whole file in memory at
// once) and use a unique id instead; such files are rarely attached twice.
const MAX_HASH_BYTES = 32 * 1024 * 1024;

async function hashBlob(blob) {
  if (blob.size > MAX_HASH_BYTES) {
    return 'big-' + blob.size + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }
  try {
    const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
    return 'sha256-' + Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
  } catch {
    // crypto.subtle needs a secure context; fall back to a unique (non-deduped) id
    return 'rand-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
  }
}

async function registerBlob(blob) {
  const ref = await hashBlob(blob);
  sessionRefs.add(ref);
  urlForRef(ref, blob);
  return ref;
}

/** Resolves a local media URL (data: or blob:) to a Blob, or null. */
export async function getBlobForUrl(url) {
  if (typeof url !== 'string') return null;
  if (url.startsWith('data:')) return dataUrlToBlob(url);
  if (url.startsWith('blob:')) {
    const ref = urlToRef.get(url) || aliasToRef.get(url);
    if (ref && refToBlob.has(ref)) return refToBlob.get(ref);
    try {
      return await (await fetch(url)).blob();
    } catch {
      return null;
    }
  }
  return null;
}

// Other URLs already resolved to a ref this session: the File object URLs made
// when attaching, and legacy data: URLs. Without this, every later save of the
// task would re-read and re-hash the whole file.
const aliasToRef = new Map();

/** Converts a local media URL to a blob reference (registering the blob). */
async function refForUrl(url) {
  if (url.startsWith('blob:') && urlToRef.has(url)) return urlToRef.get(url);
  if (aliasToRef.has(url)) return aliasToRef.get(url);
  const blob = await getBlobForUrl(url);
  if (!blob) return null;
  const ref = await registerBlob(blob);
  aliasToRef.set(url, ref);
  return ref;
}

/**
 * Persists a Blob (e.g. downloaded from Google Drive) and returns its stable
 * object URL, ready to use as an asset `url`.
 */
export async function storeBlob(blob) {
  const ref = await registerBlob(blob);
  if (!storedRefs.has(ref)) {
    await withTx([BLOB_STORE], 'readwrite', tx => tx.objectStore(BLOB_STORE).put(blob, ref));
    storedRefs.add(ref);
  }
  return refToUrl.get(ref);
}

// Swap local media URLs for blob refs before writing a record.
async function externalizeItem(item, urlKey, refKey, pending) {
  const url = item?.[urlKey];
  if (!isLocalMediaUrl(url)) return item;
  const ref = await refForUrl(url);
  if (!ref) return item; // unreadable: keep the URL as-is rather than lose it
  if (!storedRefs.has(ref)) pending.set(ref, refToBlob.get(ref));
  const out = { ...item, [refKey]: ref };
  delete out[urlKey];
  return out;
}

async function externalizeTask(task, pending) {
  let out = { ...task };
  for (const key of ASSET_LIST_KEYS) {
    if (Array.isArray(out[key])) {
      out[key] = await Promise.all(out[key].map(a => (a ? externalizeItem(a, 'url', 'blobRef', pending) : a)));
    }
  }
  for (const [urlKey, refKey] of TASK_URL_FIELDS) {
    out = await externalizeItem(out, urlKey, refKey, pending);
  }
  return out;
}

function externalizeVault(asset, pending) {
  return externalizeItem(asset, 'url', 'blobRef', pending);
}

function collectTaskRefs(task, into) {
  ASSET_LIST_KEYS.forEach(key => (task?.[key] || []).forEach(a => a?.blobRef && into.add(a.blobRef)));
  TASK_URL_FIELDS.forEach(([, refKey]) => task?.[refKey] && into.add(task[refKey]));
  return into;
}

function collectVaultRefs(asset, into) {
  if (asset?.blobRef) into.add(asset.blobRef);
  return into;
}

// Load any blobs we don't have object URLs for yet (one transaction).
async function ensureUrlsForRefs(refs) {
  const missing = [...refs].filter(ref => !refToUrl.has(ref));
  if (missing.length === 0) return;
  const blobs = await withTx([BLOB_STORE], 'readonly', tx => {
    const store = tx.objectStore(BLOB_STORE);
    return missing.map(ref => requestResult(store.get(ref)));
  }).then(reqs => Promise.all(reqs));
  missing.forEach((ref, i) => {
    if (blobs[i]) {
      storedRefs.add(ref);
      urlForRef(ref, blobs[i]);
    }
  });
}

function internalizeItem(item, urlKey, refKey) {
  if (!item?.[refKey]) return item;
  const out = { ...item, [urlKey]: refToUrl.get(item[refKey]) || '' };
  delete out[refKey];
  return out;
}

function internalizeTask(task) {
  let out = { ...task };
  ASSET_LIST_KEYS.forEach(key => {
    if (Array.isArray(out[key])) out[key] = out[key].map(a => (a ? internalizeItem(a, 'url', 'blobRef') : a));
  });
  TASK_URL_FIELDS.forEach(([urlKey, refKey]) => { out = internalizeItem(out, urlKey, refKey); });
  return out;
}

function internalizeVault(asset) {
  return internalizeItem(asset, 'url', 'blobRef');
}

async function internalizeAll(records, collect, internalize) {
  const refs = new Set();
  records.forEach(r => collect(r, refs));
  await ensureUrlsForRefs(refs);
  return records.map(internalize);
}

async function saveRecord(storeName, record, externalize) {
  const pending = new Map();
  const stored = await externalize(record, pending);
  await withTx([storeName, BLOB_STORE], 'readwrite', tx => {
    const blobStore = tx.objectStore(BLOB_STORE);
    pending.forEach((blob, ref) => blob && blobStore.put(blob, ref));
    tx.objectStore(storeName).put(stored);
  });
  pending.forEach((_, ref) => storedRefs.add(ref));
  announce(storeName, 'put', record.id);
}

async function readAll(storeName) {
  const rows = await withTx([storeName], 'readonly', tx => requestResult(tx.objectStore(storeName).getAll()));
  return rows || [];
}

async function readOne(storeName, id) {
  const row = await withTx([storeName], 'readonly', tx => requestResult(tx.objectStore(storeName).get(id)));
  return row || null;
}

async function deleteOne(storeName, id) {
  await withTx([storeName], 'readwrite', tx => tx.objectStore(storeName).delete(id));
  announce(storeName, 'delete', id);
}

// ──────────────────────────────────────────────────────────────────────────
// Tasks
// ──────────────────────────────────────────────────────────────────────────
export async function getAllTasksFromDB() {
  try {
    return await internalizeAll(await readAll(STORE_NAME), collectTaskRefs, internalizeTask);
  } catch (err) {
    console.error('Failed to load tasks from IndexedDB', err);
    return [];
  }
}

export async function getTaskFromDB(id) {
  try {
    const raw = await readOne(STORE_NAME, id);
    if (!raw) return null;
    return (await internalizeAll([raw], collectTaskRefs, internalizeTask))[0];
  } catch (err) {
    console.error('Failed to get task from IndexedDB', err);
    return null;
  }
}

export async function saveTaskToDB(task, { strict = false } = {}) {
  try {
    await saveRecord(STORE_NAME, task, externalizeTask);
  } catch (err) {
    if (strict) throw err;
    console.error('Failed to save task to IndexedDB', err);
  }
}

export async function deleteTaskFromDB(id) {
  try {
    await deleteOne(STORE_NAME, id);
  } catch (err) {
    console.error('Failed to delete task from IndexedDB', err);
  }
}

export async function clearAllTasksInDB() {
  try {
    await withTx([STORE_NAME], 'readwrite', tx => tx.objectStore(STORE_NAME).clear());
    announce(STORE_NAME, 'clear');
  } catch (err) {
    console.error('Failed to clear tasks', err);
  }
}

/** Another tab cleared storage: forget which files we believed were stored. */
export function forgetStoredBlobs() {
  storedRefs.clear();
}

/** Removes every task, Vault entry and stored file from this device. */
export async function clearAllLocalData() {
  await withTx([STORE_NAME, VAULT_STORE, BLOB_STORE], 'readwrite', tx => {
    tx.objectStore(STORE_NAME).clear();
    tx.objectStore(VAULT_STORE).clear();
    tx.objectStore(BLOB_STORE).clear();
  });
  refToUrl.forEach(url => URL.revokeObjectURL(url));
  refToUrl.clear();
  urlToRef.clear();
  refToBlob.clear();
  storedRefs.clear();
  aliasToRef.clear();
  announce(STORE_NAME, 'clear');
  announce(VAULT_STORE, 'clear');
}

// ──────────────────────────────────────────────────────────────────────────
// Vault
// ──────────────────────────────────────────────────────────────────────────
export async function getAllVaultAssetsFromDB() {
  try {
    return await internalizeAll(await readAll(VAULT_STORE), collectVaultRefs, internalizeVault);
  } catch (err) {
    console.error('Failed to load vault assets', err);
    return [];
  }
}

export async function getVaultAssetFromDB(id) {
  try {
    const raw = await readOne(VAULT_STORE, id);
    if (!raw) return null;
    return (await internalizeAll([raw], collectVaultRefs, internalizeVault))[0];
  } catch (err) {
    console.error('Failed to get vault asset from IndexedDB', err);
    return null;
  }
}

export async function saveVaultAssetToDB(asset, { strict = false } = {}) {
  try {
    await saveRecord(VAULT_STORE, asset, externalizeVault);
  } catch (err) {
    if (strict) throw err;
    console.error('Failed to save vault asset', err);
  }
}

export async function deleteVaultAssetFromDB(id) {
  try {
    await deleteOne(VAULT_STORE, id);
  } catch (err) {
    console.error('Failed to delete vault asset', err);
  }
}

// ──────────────────────────────────────────────────────────────────────────
// Maintenance
// ──────────────────────────────────────────────────────────────────────────
function hasInlineMedia(record, kind) {
  if (kind === 'vault') return typeof record?.url === 'string' && record.url.startsWith('data:');
  return ASSET_LIST_KEYS.some(key => (record?.[key] || []).some(a => typeof a?.url === 'string' && a.url.startsWith('data:'))) ||
    TASK_URL_FIELDS.some(([urlKey]) => typeof record?.[urlKey] === 'string' && record[urlKey].startsWith('data:'));
}

/**
 * One-time-per-record migration of base64 data URLs into the blob store,
 * followed by removal of blobs nothing references any more.
 * Safe to run on every start; does nothing once storage is migrated.
 */
export async function prepareStorage() {
  try {
    const [rawTasks, rawVault] = await Promise.all([readAll(STORE_NAME), readAll(VAULT_STORE)]);
    for (const t of rawTasks) if (hasInlineMedia(t, 'task')) await saveTaskToDB(t);
    for (const v of rawVault) if (hasInlineMedia(v, 'vault')) await saveVaultAssetToDB(v);

    // Garbage-collect in a single transaction so no save can interleave
    const removed = await withTx([STORE_NAME, VAULT_STORE, BLOB_STORE], 'readwrite', tx => {
      const deleted = [];
      const tasksReq = tx.objectStore(STORE_NAME).getAll();
      const vaultReq = tx.objectStore(VAULT_STORE).getAll();
      const keysReq = tx.objectStore(BLOB_STORE).getAllKeys();
      keysReq.onsuccess = () => {
        const live = new Set(sessionRefs);
        (tasksReq.result || []).forEach(t => collectTaskRefs(t, live));
        (vaultReq.result || []).forEach(v => collectVaultRefs(v, live));
        (keysReq.result || []).forEach(ref => {
          if (!live.has(ref)) {
            tx.objectStore(BLOB_STORE).delete(ref);
            deleted.push(ref);
          }
        });
      };
      return deleted;
    });

    removed.forEach(ref => {
      storedRefs.delete(ref);
      const url = refToUrl.get(ref);
      if (url) {
        URL.revokeObjectURL(url);
        urlToRef.delete(url);
      }
      refToUrl.delete(ref);
      refToBlob.delete(ref);
    });
    if (removed.length) console.info(`Storage cleanup: removed ${removed.length} unused file(s).`);
  } catch (err) {
    console.error('Storage preparation failed', err);
  }
}
