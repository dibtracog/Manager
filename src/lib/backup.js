// Backup file format (v2): { app, version, exportedAt, tasks: [...], vault: [...] }
// Legacy v1 files (a bare array of tasks) are still accepted on import.
// Media is embedded as data URLs so a backup is self-contained and portable.

import { getBlobForUrl } from '../db.js';
import { blobToDataUrl } from './googleDrive.js';

const ASSET_LIST_KEYS = ['documents', 'images', 'audios', 'videos'];
const LOCAL_ONLY_KEYS = ['_syncedAt'];

export class BackupError extends Error {}

function stripLocalOnly(record) {
  const out = { ...record };
  LOCAL_ONLY_KEYS.forEach(k => delete out[k]);
  return out;
}

/** Returns a function that turns in-app blob: URLs into data URLs (memoised per URL). */
function makeEmbedder() {
  const cache = new Map();
  return async (url) => {
    if (typeof url !== 'string' || !url.startsWith('blob:')) return url;
    if (!cache.has(url)) {
      cache.set(url, (async () => {
        const blob = await getBlobForUrl(url);
        return blob ? blobToDataUrl(blob) : '';
      })());
    }
    return cache.get(url);
  };
}

async function embedTask(task, embed) {
  const out = stripLocalOnly(task);
  for (const key of ASSET_LIST_KEYS) {
    if (Array.isArray(out[key])) {
      out[key] = await Promise.all(out[key].map(async a => (a?.url ? { ...a, url: await embed(a.url) } : a)));
    }
  }
  if (out.audioUrl) out.audioUrl = await embed(out.audioUrl);
  if (out.videoLink) out.videoLink = await embed(out.videoLink);
  return out;
}

async function embedVault(asset, embed) {
  const out = stripLocalOnly(asset);
  if (out.url) out.url = await embed(out.url);
  return out;
}

/** Builds the downloadable backup Blob. */
export async function buildBackupBlob(tasks, vault) {
  const embed = makeEmbedder();
  const payload = {
    app: 'manager',
    version: 2,
    exportedAt: new Date().toISOString(),
    tasks: await Promise.all(tasks.map(t => embedTask(t, embed))),
    vault: await Promise.all(vault.map(v => embedVault(v, embed))),
  };
  return new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const isRecord = (r) =>
  r && typeof r === 'object' && !Array.isArray(r) &&
  ((typeof r.id === 'string' && r.id.length > 0) || typeof r.id === 'number');

/**
 * Parses and validates backup file text.
 * @returns {{ tasks: object[], vault: object[], skipped: number }}
 * @throws {BackupError} with a user-facing message
 */
export function parseBackup(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new BackupError('Import failed: the file is not valid JSON.');
  }

  const rawTasks = Array.isArray(parsed) ? parsed : parsed?.tasks;
  const rawVault = Array.isArray(parsed) ? [] : (parsed?.vault ?? []);
  if (!Array.isArray(rawTasks) || !Array.isArray(rawVault)) {
    throw new BackupError('Import failed: this is not a Manager backup file.');
  }

  const tasks = rawTasks.filter(isRecord).map(stripLocalOnly);
  const vault = rawVault.filter(isRecord).map(stripLocalOnly);
  const skipped = (rawTasks.length - tasks.length) + (rawVault.length - vault.length);

  if (tasks.length === 0 && vault.length === 0) {
    throw new BackupError('Import failed: no valid tasks or vault items found in this file.');
  }
  return { tasks, vault, skipped };
}
