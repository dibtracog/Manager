import {
  supabase,
  isSupabaseConfigured,
  getGoogleProviderToken,
  markProviderTokenExpired,
} from './supabase.js';
import {
  uploadToDriveAppData,
  downloadFromDriveAppData,
  deleteFromDriveAppData,
  listAppDataFiles,
  DriveAuthError,
} from './googleDrive.js';
import { getKeepFilesOffline, setKeepFilesOffline } from './settings.js';
import {
  getBlobForUrl,
  storeBlob,
  getAllTasksFromDB,
  getTaskFromDB,
  saveTaskToDB,
  deleteTaskFromDB,
  getAllVaultAssetsFromDB,
  getVaultAssetFromDB,
  saveVaultAssetToDB,
  deleteVaultAssetFromDB
} from '../db.js';

const HEAVY_ASSET_KEYS = ['documents', 'images', 'audios', 'videos'];

// ── Events for the UI: backup failures and successful sync activity ──
const syncListeners = new Set();
/** cb({ kind: 'upload-failed', name } | { kind: 'synced', at }) */
export function onSyncEvent(cb) {
  syncListeners.add(cb);
  return () => syncListeners.delete(cb);
}
function emitSync(event) {
  syncListeners.forEach(cb => {
    try { cb(event); } catch { /* UI listener errors must not break sync */ }
  });
}

// ── "Keep all files offline" (otherwise Drive files download when opened) ──
export { getKeepFilesOffline, setKeepFilesOffline };

// Local-only bookkeeping fields that must never be written to the cloud.
// `_syncedAt` = the cloud `updated_at` (ms) this record last matched.
const LOCAL_ONLY_KEYS = ['_syncedAt'];

/**
 * The moment a task was last changed locally. `updatedAt` is stamped on every
 * save by persistTask; older records fall back to lastInteractedAt/createdAt.
 */
export function taskTimestamp(task) {
  if (!task) return 0;
  return task.updatedAt || task.lastInteractedAt || task.createdAt || 0;
}

function assetTimestamp(asset) {
  if (!asset) return 0;
  return asset.updatedAt || asset.registeredAt || asset.createdAt || 0;
}

function rowTimestamp(row) {
  return row?.updated_at ? new Date(row.updated_at).getTime() : 0;
}

/** data: (legacy/in-flight) and blob: (IndexedDB-backed) URLs only exist on this device. */
function isLocalMediaUrl(url) {
  return typeof url === 'string' && (url.startsWith('data:') || url.startsWith('blob:'));
}

function stripLocalOnly(obj) {
  const clean = { ...obj };
  LOCAL_ONLY_KEYS.forEach(k => delete clean[k]);
  return clean;
}

/**
 * Strips heavy data URLs from task document/image references before syncing to Supabase.
 * Keeps light metadata + driveFileId so Supabase stays well within free tier limits.
 */
export function sanitizeTaskForCloud(task) {
  const clean = stripLocalOnly(task);
  const stripAsset = (asset) => {
    if (!asset) return asset;
    const { url, ...rest } = asset;
    // Local media never goes into Supabase JSON (it lives in IndexedDB / Drive)
    if (isLocalMediaUrl(url)) {
      return { ...rest, hasLocalBlob: true };
    }
    return asset;
  };

  HEAVY_ASSET_KEYS.forEach(key => {
    if (Array.isArray(clean[key])) clean[key] = clean[key].map(stripAsset);
  });
  if (isLocalMediaUrl(clean.audioUrl)) {
    clean.audioUrl = '';
    clean.hasLocalAudio = true;
  }
  if (isLocalMediaUrl(clean.videoLink)) {
    clean.videoLink = '';
    clean.hasLocalVideoLink = true;
  }

  return clean;
}

/**
 * The cloud copy of a task has its data URLs stripped. When accepting a cloud
 * version, keep the cloud's structure (so added/removed attachments on another
 * device are respected) but re-attach any blob we still hold locally, by id.
 */
export function reattachLocalBlobs(incoming, local) {
  if (!local) return incoming;
  const merged = { ...incoming };

  HEAVY_ASSET_KEYS.forEach(key => {
    if (!Array.isArray(merged[key])) return;
    const localById = new Map((local[key] || []).filter(a => a?.id).map(a => [a.id, a]));
    merged[key] = merged[key].map(item => {
      if (!item || item.url) return item;
      const localItem = item.id ? localById.get(item.id) : null;
      if (localItem?.url) {
        const { hasLocalBlob, ...rest } = item;
        return { ...rest, url: localItem.url };
      }
      return item;
    });
  });

  if (!merged.audioUrl && merged.hasLocalAudio && local.audioUrl) {
    merged.audioUrl = local.audioUrl;
    delete merged.hasLocalAudio;
  }
  if (!merged.videoLink && merged.hasLocalVideoLink && local.videoLink) {
    merged.videoLink = local.videoLink;
    delete merged.hasLocalVideoLink;
  }

  return merged;
}

export function taskFromRow(row, local) {
  const cloudTs = rowTimestamp(row);
  const fromCloud = {
    id: row.id,
    title: row.title,
    status: row.status,
    relevanceScore: row.relevance_score,
    ...stripLocalOnly(row.data || {}),
    createdAt: local?.createdAt || row.data?.createdAt || new Date(row.created_at || Date.now()).getTime(),
    updatedAt: cloudTs,
    _syncedAt: cloudTs,
  };
  return reattachLocalBlobs(fromCloud, local);
}

export function vaultFromRow(row, local) {
  const cloudTs = rowTimestamp(row);
  return {
    ...stripLocalOnly(row.metadata || {}),
    id: row.id,
    name: row.name,
    type: row.type,
    category: row.category,
    size: row.size,
    driveFileId: row.drive_file_id,
    sourceTask: row.source_task,
    // Files come back without a URL (their content is in Drive); web links keep theirs
    url: row.metadata?.webUrl || local?.url || '',
    createdAt: local?.createdAt || row.metadata?.createdAt || new Date(row.created_at || Date.now()).getTime(),
    updatedAt: cloudTs,
    _syncedAt: cloudTs,
  };
}

function taskRow(task, user, ts) {
  return {
    id: task.id,
    user_id: user.id,
    title: task.title || 'Untitled Task',
    status: task.status || 'todo',
    relevance_score: task.relevanceScore || task.relevance || 0,
    data: sanitizeTaskForCloud(task),
    updated_at: new Date(ts).toISOString(),
  };
}

export function vaultRow(asset, user, driveFileId, ts) {
  const { url, ...metadataWithoutLargeBlob } = stripLocalOnly(asset);
  return {
    id: asset.id,
    user_id: user.id,
    name: asset.name || 'Untitled Asset',
    type: asset.type || 'document',
    category: asset.category || 'documents',
    size: asset.size || '',
    drive_file_id: driveFileId || null,
    source_task: asset.sourceTask || '',
    metadata: {
      ...metadataWithoutLargeBlob,
      driveFileId: driveFileId || null,
      // A web link (Vault "Links") is just its address: keep it in the cloud copy
      ...(typeof url === 'string' && /^https?:\/\//i.test(url) ? { webUrl: url } : {}),
    },
    updated_at: new Date(ts).toISOString(),
  };
}

// ══════════════════════════════════════════════════════════════════════════
// Delete outbox
//
// Deletes are recorded locally first and only removed from the outbox once
// the cloud (and Drive) confirm. This means deletes made offline, while
// signed out, or while the Drive token is expired are retried on the next
// sync instead of being resurrected from the cloud copy.
// ══════════════════════════════════════════════════════════════════════════
const OUTBOX_KEY = 'manager_delete_outbox_v1';

function readOutbox() {
  try {
    const parsed = JSON.parse(localStorage.getItem(OUTBOX_KEY) || '{}');
    return {
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
      vault: Array.isArray(parsed.vault) ? parsed.vault : [],
      driveFiles: Array.isArray(parsed.driveFiles) ? parsed.driveFiles : [],
    };
  } catch {
    return { tasks: [], vault: [], driveFiles: [] };
  }
}

function writeOutbox(outbox) {
  try {
    localStorage.setItem(OUTBOX_KEY, JSON.stringify(outbox));
  } catch (err) {
    console.warn('Could not persist delete outbox:', err);
  }
}

function updateOutbox(mutator) {
  const outbox = readOutbox();
  mutator(outbox);
  writeOutbox(outbox);
}

function enqueueTaskDelete(taskId) {
  updateOutbox(o => {
    if (!o.tasks.includes(taskId)) o.tasks.push(taskId);
  });
}

function enqueueVaultDelete(assetId, driveFileId) {
  updateOutbox(o => {
    if (assetId) {
      const existing = o.vault.find(v => v.id === assetId);
      if (existing) {
        if (driveFileId && !existing.driveFileId) existing.driveFileId = driveFileId;
      } else {
        o.vault.push({ id: assetId, driveFileId: driveFileId || null });
      }
    } else if (driveFileId && !o.driveFiles.includes(driveFileId)) {
      o.driveFiles.push(driveFileId);
    }
  });
}

async function flushTaskDelete(taskId) {
  const { error } = await supabase.from('manager_tasks').delete().eq('id', taskId);
  if (error) throw error;
  updateOutbox(o => { o.tasks = o.tasks.filter(id => id !== taskId); });
}

/**
 * Deletes the Supabase row, then queues the Drive file separately so a
 * missing/expired Drive token never blocks the row delete.
 */
async function flushVaultDelete(entry, providerToken) {
  let driveFileId = entry.driveFileId;
  if (!driveFileId) {
    const { data } = await supabase
      .from('manager_vault')
      .select('drive_file_id')
      .eq('id', entry.id)
      .maybeSingle();
    driveFileId = data?.drive_file_id || null;
  }

  const { error } = await supabase.from('manager_vault').delete().eq('id', entry.id);
  if (error) throw error;

  updateOutbox(o => {
    o.vault = o.vault.filter(v => v.id !== entry.id);
    if (driveFileId && !o.driveFiles.includes(driveFileId)) o.driveFiles.push(driveFileId);
  });

  if (driveFileId) await flushDriveDelete(driveFileId, providerToken);
}

async function flushDriveDelete(fileId, providerToken) {
  if (!providerToken) return; // stays queued until Drive is reconnected
  try {
    await deleteFromDriveAppData(fileId, providerToken);
    updateOutbox(o => { o.driveFiles = o.driveFiles.filter(id => id !== fileId); });
  } catch (err) {
    handleDriveError(err);
    console.warn(`Drive delete for ${fileId} deferred:`, err);
  }
}

async function flushOutbox(providerToken) {
  const outbox = readOutbox();
  let failures = 0;
  for (const taskId of outbox.tasks) {
    try { await flushTaskDelete(taskId); } catch (err) { failures++; console.warn('Deferred task delete:', err); }
  }
  for (const entry of outbox.vault) {
    try { await flushVaultDelete(entry, providerToken); } catch (err) { failures++; console.warn('Deferred vault delete:', err); }
  }
  for (const fileId of readOutbox().driveFiles) {
    await flushDriveDelete(fileId, providerToken);
  }
  return failures;
}

/**
 * Drops queued deletes for records that are being restored (e.g. backup import),
 * so a stale delete doesn't remove them again on the next sync.
 */
export function cancelPendingDeletes({ taskIds = [], vaultIds = [] } = {}) {
  const tSet = new Set(taskIds);
  const vSet = new Set(vaultIds);
  updateOutbox(o => {
    o.tasks = o.tasks.filter(id => !tSet.has(id));
    o.vault = o.vault.filter(v => !vSet.has(v.id));
  });
}

/** True if there are Drive files waiting to be deleted (needs a valid token). */
export function hasPendingDriveDeletes() {
  return readOutbox().driveFiles.length > 0;
}

function handleDriveError(err) {
  if (err instanceof DriveAuthError) markProviderTokenExpired();
}

// ══════════════════════════════════════════════════════════════════════════
// Full sync
// ══════════════════════════════════════════════════════════════════════════

// Supabase returns at most 1000 rows per request, so lists are paged. (Before
// paging, rows past the first 1000 looked "deleted elsewhere" to the sync.)
const PAGE_SIZE = 1000;
const ID_CHUNK = 100;

async function fetchAllRows(table, columns, userId) {
  const rows = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from(table)
      .select(columns)
      .eq('user_id', userId)
      .order('id')
      .range(from, from + PAGE_SIZE - 1);
    if (error) return { data: null, error };
    rows.push(...(data || []));
    if (!data || data.length < PAGE_SIZE) break;
  }
  return { data: rows, error: null };
}

async function fetchRowsByIds(table, ids, userId) {
  const rows = [];
  for (let i = 0; i < ids.length; i += ID_CHUNK) {
    const { data, error } = await supabase
      .from(table)
      .select('*')
      .eq('user_id', userId)
      .in('id', ids.slice(i, i + ID_CHUNK));
    if (error) return { data: rows, error };
    rows.push(...(data || []));
  }
  return { data: rows, error: null };
}

/**
 * Synchronizes local IndexedDB tasks and vault with Supabase & Google Drive.
 *
 * Conflict rule: per record, the side with the newer timestamp wins.
 * A record that exists locally, is missing in the cloud, and has not been
 * edited since it was last synced was deleted on another device → removed
 * locally instead of being pushed back up.
 *
 * Returns { success, mode, driveReady, error? }.
 */
export async function syncAllData(user) {
  if (!isSupabaseConfigured || !supabase || !user) {
    return { success: true, mode: 'local', driveReady: false };
  }

  let failures = 0;

  try {
    let providerToken = await getGoogleProviderToken();

    failures += await flushOutbox(providerToken);
    const pending = readOutbox();
    const pendingTaskDeletes = new Set(pending.tasks);
    const pendingVaultDeletes = new Set(pending.vault.map(v => v.id));

    // ==========================================
    // 1. Sync Tasks
    // ==========================================
    // Fetch only ids + timestamps for everything (paged), then full rows just
    // for what changed. Downloading every task's data on each sync grew forever.
    const localTasks = await getAllTasksFromDB();
    const { data: cloudTasks, error: taskErr } = await fetchAllRows('manager_tasks', 'id, updated_at', user.id);

    if (taskErr) {
      failures++;
      console.warn('Error fetching cloud tasks:', taskErr);
    } else {
      const cloudTaskMap = new Map(cloudTasks.map(t => [t.id, t]));
      const localTaskMap = new Map(localTasks.map(t => [t.id, t]));

      const changedIds = cloudTasks
        .filter(row => !pendingTaskDeletes.has(row.id))
        .filter(row => {
          const local = localTaskMap.get(row.id);
          return !local || rowTimestamp(row) > taskTimestamp(local);
        })
        .map(row => row.id);
      const { data: fullRows, error: fullErr } = await fetchRowsByIds('manager_tasks', changedIds, user.id);
      if (fullErr) {
        failures++;
        console.warn('Error fetching changed tasks:', fullErr);
      }
      const fullById = new Map((fullRows || []).map(r => [r.id, r]));

      // Pull: cloud → local when cloud is newer
      for (const cloudRow of cloudTasks) {
        if (pendingTaskDeletes.has(cloudRow.id)) continue;
        const local = localTaskMap.get(cloudRow.id);
        const cloudTs = rowTimestamp(cloudRow);
        if (!local || cloudTs > taskTimestamp(local)) {
          const full = fullById.get(cloudRow.id);
          if (full) await saveTaskToDB(taskFromRow(full, local));
        } else if (cloudTs === taskTimestamp(local) && local._syncedAt !== cloudTs) {
          await saveTaskToDB({ ...local, _syncedAt: cloudTs });
        }
      }

      // Push: local → cloud when local is newer / new; drop remote deletes
      for (const local of localTasks) {
        if (pendingTaskDeletes.has(local.id)) continue;
        const cloudRow = cloudTaskMap.get(local.id);
        const localTs = taskTimestamp(local) || Date.now();

        if (!cloudRow) {
          const deletedElsewhere = local._syncedAt && localTs <= local._syncedAt;
          if (deletedElsewhere) {
            await deleteTaskFromDB(local.id);
            continue;
          }
        } else if (localTs <= rowTimestamp(cloudRow)) {
          continue;
        }

        const { error } = await supabase.from('manager_tasks').upsert(taskRow(local, user, localTs));
        if (error) {
          failures++;
          console.warn(`Failed to push task ${local.id}:`, error);
        } else {
          await saveTaskToDB({ ...local, _syncedAt: localTs });
        }
      }
    }

    // ==========================================
    // 2. Sync Vault Assets (with Google Drive)
    // ==========================================
    const localVault = await getAllVaultAssetsFromDB();
    const { data: cloudVault, error: vaultErr } = await fetchAllRows('manager_vault', 'id, updated_at, drive_file_id', user.id);

    if (vaultErr) {
      failures++;
      console.warn('Error fetching cloud vault assets:', vaultErr);
    } else {
      const cloudVaultMap = new Map(cloudVault.map(v => [v.id, v]));
      const localVaultMap = new Map(localVault.map(v => [v.id, v]));

      const changedVaultIds = cloudVault
        .filter(row => !pendingVaultDeletes.has(row.id))
        .filter(row => {
          const local = localVaultMap.get(row.id);
          return !local || rowTimestamp(row) > assetTimestamp(local);
        })
        .map(row => row.id);
      const { data: fullVaultRows, error: fullVaultErr } = await fetchRowsByIds('manager_vault', changedVaultIds, user.id);
      if (fullVaultErr) {
        failures++;
        console.warn('Error fetching changed vault assets:', fullVaultErr);
      }
      const fullVaultById = new Map((fullVaultRows || []).map(r => [r.id, r]));

      // Pull: cloud → local
      for (const metaRow of cloudVault) {
        if (pendingVaultDeletes.has(metaRow.id)) continue;
        const local = localVaultMap.get(metaRow.id);
        const cloudTs = rowTimestamp(metaRow);

        if (!local || cloudTs > assetTimestamp(local)) {
          const cloudRow = fullVaultById.get(metaRow.id);
          if (!cloudRow) continue;
          const merged = vaultFromRow(cloudRow, local);

          // Fetch the blob from Drive now only if "keep all files offline" is on;
          // otherwise it downloads when first opened (saves mobile data).
          if (!merged.url && cloudRow.drive_file_id && providerToken && getKeepFilesOffline()) {
            try {
              const blob = await downloadFromDriveAppData(cloudRow.drive_file_id, providerToken);
              merged.url = await storeBlob(blob);
            } catch (err) {
              handleDriveError(err);
              if (err instanceof DriveAuthError) providerToken = null;
              console.warn(`Could not preload Drive asset ${cloudRow.name}:`, err);
            }
          }
          await saveVaultAssetToDB(merged);
          localVaultMap.set(merged.id, merged);
        }
      }

      // Push: local → Drive + cloud
      for (const original of localVault) {
        if (pendingVaultDeletes.has(original.id)) continue;
        const local = localVaultMap.get(original.id) || original;
        const cloudRow = cloudVaultMap.get(local.id);
        const localTs = assetTimestamp(local) || Date.now();

        if (!cloudRow && local._syncedAt && localTs <= local._syncedAt) {
          // Deleted on another device: drop locally (Drive file was removed there)
          await deleteVaultAssetFromDB(local.id);
          continue;
        }

        let driveFileId = local.driveFileId;
        let uploadedNow = false;

        if (!driveFileId && isLocalMediaUrl(local.url) && providerToken) {
          try {
            const uploaded = await uploadToDriveAppData({
              content: await getBlobForUrl(local.url),
              name: local.name || `asset-${local.id}`,
              mimeType: local.type,
              providerToken,
            });
            driveFileId = uploaded.fileId;
            uploadedNow = true;
          } catch (driveErr) {
            handleDriveError(driveErr);
            if (driveErr instanceof DriveAuthError) providerToken = null;
            else emitSync({ kind: 'upload-failed', name: local.name || 'A file' });
            console.warn(`Failed to upload ${local.name} to Google Drive:`, driveErr);
          }
        }

        const cloudTs = cloudRow ? rowTimestamp(cloudRow) : 0;
        const needsPush = !cloudRow || localTs > cloudTs || (driveFileId && !cloudRow.drive_file_id);
        if (!needsPush) continue;

        // An upload attaches new data, so it must beat the cloud timestamp.
        const pushTs = uploadedNow ? Math.max(Date.now(), localTs) : localTs;
        const { error } = await supabase.from('manager_vault').upsert(vaultRow(local, user, driveFileId, pushTs));
        if (error) {
          failures++;
          console.warn(`Failed to push vault asset ${local.id}:`, error);
        } else {
          await saveVaultAssetToDB({ ...local, driveFileId: driveFileId || local.driveFileId, updatedAt: pushTs, _syncedAt: pushTs });
        }
      }
    }

    const driveReady = Boolean(await getGoogleProviderToken());
    if (failures === 0) emitSync({ kind: 'synced', at: Date.now() });
    return failures === 0
      ? { success: true, mode: 'cloud', driveReady }
      : { success: false, mode: 'cloud', driveReady, error: new Error(`${failures} sync operation(s) failed`) };
  } catch (err) {
    console.error('Error during full sync:', err);
    return { success: false, mode: 'cloud', driveReady: false, error: err };
  }
}

// ══════════════════════════════════════════════════════════════════════════
// Realtime
// ══════════════════════════════════════════════════════════════════════════

/**
 * Realtime listener for cross-device changes (scoped to this user's rows).
 */
export function subscribeToCloudChanges(user, { onTasksChange, onVaultChange }) {
  if (!isSupabaseConfigured || !supabase || !user) {
    return { unsubscribe: () => {} };
  }

  // DELETE payloads may carry only the primary key under RLS, so a missing
  // user_id is accepted (ids are random and only ever exist for this user locally).
  const isMine = (row) => !row?.user_id || row.user_id === user.id;
  const ownRows = `user_id=eq.${user.id}`;

  const onTaskUpsert = async ({ new: row }) => {
    if (!row || !isMine(row)) return;
    if (readOutbox().tasks.includes(row.id)) return;
    const local = await getTaskFromDB(row.id);
    // Ignore echoes of our own writes and stale updates
    if (local && taskTimestamp(local) >= rowTimestamp(row)) return;
    await saveTaskToDB(taskFromRow(row, local));
    if (onTasksChange) onTasksChange(await getAllTasksFromDB());
  };

  const onTaskDelete = async ({ old }) => {
    if (!old?.id || !isMine(old)) return;
    await deleteTaskFromDB(old.id);
    if (onTasksChange) onTasksChange(await getAllTasksFromDB());
  };

  const onVaultUpsert = async ({ new: row }) => {
    if (!row || !isMine(row)) return;
    if (readOutbox().vault.some(v => v.id === row.id)) return;
    const local = await getVaultAssetFromDB(row.id);
    if (local && assetTimestamp(local) >= rowTimestamp(row)) return;
    await saveVaultAssetToDB(vaultFromRow(row, local));
    if (onVaultChange) onVaultChange(await getAllVaultAssetsFromDB());
  };

  const onVaultDelete = async ({ old }) => {
    if (!old?.id || !isMine(old)) return;
    await deleteVaultAssetFromDB(old.id);
    if (onVaultChange) onVaultChange(await getAllVaultAssetsFromDB());
  };

  // Row filters are not applied to DELETE events, so deletes are subscribed unfiltered.
  const channel = supabase.channel(`manager-realtime-${user.id}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'manager_tasks', filter: ownRows }, onTaskUpsert)
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'manager_tasks', filter: ownRows }, onTaskUpsert)
    .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'manager_tasks' }, onTaskDelete)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'manager_vault', filter: ownRows }, onVaultUpsert)
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'manager_vault', filter: ownRows }, onVaultUpsert)
    .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'manager_vault' }, onVaultDelete)
    .subscribe();

  return {
    unsubscribe: () => {
      supabase.removeChannel(channel);
    }
  };
}

// ══════════════════════════════════════════════════════════════════════════
// Single-record background sync
// ══════════════════════════════════════════════════════════════════════════

/**
 * Upserts a single task to Supabase in the background.
 */
export async function syncSingleTaskUpsert(task, user) {
  if (!isSupabaseConfigured || !supabase || !user) return;
  try {
    const ts = taskTimestamp(task) || Date.now();
    const { error } = await supabase.from('manager_tasks').upsert(taskRow(task, user, ts));
    if (error) throw error;
    emitSync({ kind: 'synced', at: Date.now() });
    // Only record the sync if the local copy wasn't edited again meanwhile
    const current = await getTaskFromDB(task.id);
    if (current && taskTimestamp(current) === ts) {
      await saveTaskToDB({ ...current, _syncedAt: ts });
    }
  } catch (err) {
    // Left unsynced: the next full sync pushes it (local timestamp is newer)
    console.warn('Background task sync error:', err);
  }
}

/**
 * Deletes a single task from Supabase. Always queued first so the delete
 * survives being offline / signed out.
 */
export async function syncSingleTaskDelete(taskId, user) {
  if (!isSupabaseConfigured || !supabase || !taskId) return;
  enqueueTaskDelete(taskId);
  if (!user) return;
  try {
    await flushTaskDelete(taskId);
  } catch (err) {
    console.warn('Task delete deferred to next sync:', err);
  }
}

/**
 * Upserts a single vault asset to Google Drive (if blob) and Supabase.
 */
export async function syncSingleVaultUpsert(asset, user) {
  if (!isSupabaseConfigured || !supabase || !user) return asset;
  try {
    let driveFileId = asset.driveFileId;
    const providerToken = await getGoogleProviderToken();

    if (!driveFileId && isLocalMediaUrl(asset.url) && providerToken) {
      try {
        const uploaded = await uploadToDriveAppData({
          content: await getBlobForUrl(asset.url),
          name: asset.name || `asset-${asset.id}`,
          mimeType: asset.type,
          providerToken,
        });
        driveFileId = uploaded.fileId;
        // Keep the in-memory (React state) object in step so later deletes/re-saves know the Drive id
        asset.driveFileId = driveFileId;
      } catch (err) {
        handleDriveError(err);
        if (!(err instanceof DriveAuthError)) emitSync({ kind: 'upload-failed', name: asset.name || 'A file' });
        console.warn('Drive upload error:', err);
      }
    }

    const ts = assetTimestamp(asset) || Date.now();
    const { error } = await supabase.from('manager_vault').upsert(vaultRow(asset, user, driveFileId, ts));
    if (error) throw error;

    const current = await getVaultAssetFromDB(asset.id);
    if (current) {
      const updated = { ...current, driveFileId: driveFileId || current.driveFileId };
      if (assetTimestamp(current) === ts) updated._syncedAt = ts;
      await saveVaultAssetToDB(updated);
      return updated;
    }
    return { ...asset, driveFileId };
  } catch (err) {
    console.warn('Background vault sync error:', err);
    return asset;
  }
}

/**
 * Downloads a Vault file from Google Drive on demand, stores it on this device
 * and returns its local URL. Throws DriveAuthError when Drive needs reconnecting.
 */
export async function downloadVaultAsset(asset) {
  if (!asset?.driveFileId) throw new Error('This file has no Google Drive copy.');
  const providerToken = await getGoogleProviderToken();
  if (!providerToken) throw new DriveAuthError('Google Drive needs to be reconnected.');
  try {
    const blob = await downloadFromDriveAppData(asset.driveFileId, providerToken);
    const url = await storeBlob(blob);
    const current = (await getVaultAssetFromDB(asset.id)) || asset;
    // Same timestamps: having the file locally isn't a change to sync
    await saveVaultAssetToDB({ ...current, url });
    return url;
  } catch (err) {
    handleDriveError(err);
    throw err;
  }
}

// ── Google Drive usage & clean-up ──
const ORPHAN_MIN_AGE_MS = 60 * 60 * 1000; // never touch files uploaded in the last hour

/**
 * Drive space used by Manager, plus files nothing refers to any more
 * (left behind by failed uploads or deletes from before the delete queue).
 * Returns { totalBytes, fileCount, orphans: [{ id, name, size }], orphanBytes }.
 */
export async function getDriveUsage(user) {
  const providerToken = await getGoogleProviderToken();
  if (!providerToken) throw new DriveAuthError('Google Drive needs to be reconnected.');
  try {
    const files = await listAppDataFiles(providerToken);
    // Files referenced by the cloud Vault, this device's Vault, or queued for deletion
    const referenced = new Set();
    const { data: rows, error } = await fetchAllRows('manager_vault', 'id, drive_file_id', user.id);
    if (error) throw error;
    rows.forEach(r => r.drive_file_id && referenced.add(r.drive_file_id));
    (await getAllVaultAssetsFromDB()).forEach(v => v.driveFileId && referenced.add(v.driveFileId));
    readOutbox().vault.forEach(v => v.driveFileId && referenced.add(v.driveFileId));
    const now = Date.now();
    const orphans = files.filter(f => !referenced.has(f.id) && (!f.createdTime || now - f.createdTime > ORPHAN_MIN_AGE_MS));
    return {
      totalBytes: files.reduce((sum, f) => sum + f.size, 0),
      fileCount: files.length,
      orphans,
      orphanBytes: orphans.reduce((sum, f) => sum + f.size, 0),
    };
  } catch (err) {
    handleDriveError(err);
    throw err;
  }
}

/** Deletes the given Drive file ids; returns how many were removed. */
export async function deleteDriveFiles(fileIds) {
  const providerToken = await getGoogleProviderToken();
  if (!providerToken) throw new DriveAuthError('Google Drive needs to be reconnected.');
  let removed = 0;
  for (const id of fileIds) {
    try {
      await deleteFromDriveAppData(id, providerToken);
      removed++;
    } catch (err) {
      handleDriveError(err);
      if (err instanceof DriveAuthError) throw err;
      console.warn(`Could not delete Drive file ${id}:`, err);
    }
  }
  return removed;
}

/**
 * Deletes ALL of this user's Manager data in the cloud: tasks, Vault rows and
 * every file in the app's Drive folder. Other signed-in devices clear theirs
 * through realtime delete events. The caller clears this device afterwards.
 */
export async function deleteAllCloudData(user) {
  if (!isSupabaseConfigured || !supabase || !user) return;
  const providerToken = await getGoogleProviderToken();
  if (!providerToken) throw new DriveAuthError('Reconnect Google Drive first, so its files can be deleted too.');

  const files = await listAppDataFiles(providerToken).catch(err => {
    handleDriveError(err);
    throw err;
  });
  for (const f of files) await deleteFromDriveAppData(f.id, providerToken);

  const { error: tasksErr } = await supabase.from('manager_tasks').delete().eq('user_id', user.id);
  if (tasksErr) throw tasksErr;
  const { error: vaultErr } = await supabase.from('manager_vault').delete().eq('user_id', user.id);
  if (vaultErr) throw vaultErr;

  writeOutbox({ tasks: [], vault: [], driveFiles: [] });
}

/** Number of local changes not yet confirmed by the cloud (edits + queued deletes). */
export async function getPendingChangeCount() {
  const [tasks, vault] = await Promise.all([getAllTasksFromDB(), getAllVaultAssetsFromDB()]);
  const outbox = readOutbox();
  const unsyncedTasks = tasks.filter(t => taskTimestamp(t) > (t._syncedAt || 0)).length;
  const unsyncedVault = vault.filter(v => assetTimestamp(v) > (v._syncedAt || 0)).length;
  return unsyncedTasks + unsyncedVault + outbox.tasks.length + outbox.vault.length;
}

/**
 * Deletes a single vault asset from Supabase and Google Drive. Queued first
 * so an expired Drive token or being offline doesn't orphan the Drive file.
 */
export async function syncSingleVaultDelete(asset, user) {
  if (!isSupabaseConfigured || !supabase) return;
  const assetId = typeof asset === 'string' ? asset : asset?.id;
  const driveFileId = typeof asset === 'object' ? (asset?.driveFileId || asset?.drive_file_id || null) : null;
  if (!assetId && !driveFileId) return;

  enqueueVaultDelete(assetId, driveFileId);
  if (!user) return;

  try {
    const providerToken = await getGoogleProviderToken();
    if (assetId) {
      const entry = readOutbox().vault.find(v => v.id === assetId) || { id: assetId, driveFileId };
      await flushVaultDelete(entry, providerToken);
    } else {
      await flushDriveDelete(driveFileId, providerToken);
    }
  } catch (err) {
    console.warn('Vault delete deferred to next sync:', err);
  }
}
