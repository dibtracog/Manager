import { supabase, isSupabaseConfigured, getGoogleProviderToken } from './supabase.js';
import { 
  uploadToDriveAppData, 
  downloadFromDriveAppData, 
  deleteFromDriveAppData,
  blobToDataUrl,
  dataUrlToBlob
} from './googleDrive.js';
import {
  getAllTasksFromDB,
  saveTaskToDB,
  deleteTaskFromDB,
  getAllVaultAssetsFromDB,
  saveVaultAssetToDB,
  deleteVaultAssetFromDB
} from '../db.js';

/**
 * Strips heavy data URLs from task document/image references before syncing to Supabase.
 * Keeps light metadata + driveFileId so Supabase stays well within free tier limits.
 */
function sanitizeTaskForCloud(task) {
  const clean = { ...task };
  const stripAsset = (asset) => {
    if (!asset) return asset;
    const { url, ...rest } = asset;
    // If it's a data URL, we don't store megabytes of base64 in Supabase JSON
    if (typeof url === 'string' && url.startsWith('data:')) {
      return { ...rest, hasLocalBlob: true };
    }
    return asset;
  };

  if (Array.isArray(clean.documents)) clean.documents = clean.documents.map(stripAsset);
  if (Array.isArray(clean.images)) clean.images = clean.images.map(stripAsset);
  if (Array.isArray(clean.audios)) clean.audios = clean.audios.map(stripAsset);
  if (Array.isArray(clean.videos)) clean.videos = clean.videos.map(stripAsset);
  if (typeof clean.audioUrl === 'string' && clean.audioUrl.startsWith('data:')) {
    clean.audioUrl = '';
    clean.hasLocalAudio = true;
  }

  return clean;
}

/**
 * Synchronizes local IndexedDB tasks and vault with Supabase & Google Drive.
 */
export async function syncAllData(user) {
  if (!isSupabaseConfigured || !supabase || !user) {
    return { success: true, mode: 'local' };
  }

  try {
    const providerToken = await getGoogleProviderToken();

    // ==========================================
    // 1. Sync Tasks
    // ==========================================
    const localTasks = await getAllTasksFromDB();
    const { data: cloudTasks, error: taskErr } = await supabase
      .from('manager_tasks')
      .select('*')
      .or(`user_id.eq.${user.id},user_id.is.null`);

    if (taskErr) {
      console.warn('Error fetching cloud tasks:', taskErr);
    } else {
      const cloudTaskMap = new Map((cloudTasks || []).map(t => [t.id, t]));
      const localTaskMap = new Map(localTasks.map(t => [t.id, t]));

      // Merge Cloud into Local (if cloud is newer)
      for (const cloudRow of cloudTasks || []) {
        const local = localTaskMap.get(cloudRow.id);
        const cloudUpdated = new Date(cloudRow.updated_at || 0).getTime();
        const localUpdated = local ? (local.updatedAt || local.createdAt || 0) : 0;

        if (!local || cloudUpdated > localUpdated) {
          const mergedTask = {
            id: cloudRow.id,
            title: cloudRow.title,
            status: cloudRow.status,
            relevanceScore: cloudRow.relevance_score,
            ...(cloudRow.data || {}),
            createdAt: local?.createdAt || new Date(cloudRow.created_at || Date.now()).getTime(),
            updatedAt: cloudUpdated,
          };
          // Preserve local heavy blobs if present
          if (local) {
            if (local.documents) mergedTask.documents = local.documents;
            if (local.images) mergedTask.images = local.images;
            if (local.audios) mergedTask.audios = local.audios;
            if (local.videos) mergedTask.videos = local.videos;
            if (local.audioUrl) mergedTask.audioUrl = local.audioUrl;
          }
          await saveTaskToDB(mergedTask);
        }
      }

      // Push Local into Cloud (if local is newer or missing in cloud)
      for (const local of localTasks) {
        const cloudRow = cloudTaskMap.get(local.id);
        const cloudUpdated = cloudRow ? new Date(cloudRow.updated_at || 0).getTime() : 0;
        const localUpdated = local.updatedAt || local.createdAt || Date.now();

        if (!cloudRow || localUpdated > cloudUpdated) {
          const sanitized = sanitizeTaskForCloud(local);
          await supabase.from('manager_tasks').upsert({
            id: local.id,
            user_id: user.id,
            title: local.title || 'Untitled Task',
            status: local.status || 'todo',
            relevance_score: local.relevanceScore || local.relevance || 0,
            data: sanitized,
            updated_at: new Date(localUpdated).toISOString(),
          });
        }
      }
    }

    // ==========================================
    // 2. Sync Vault Assets (with Google Drive)
    // ==========================================
    const localVault = await getAllVaultAssetsFromDB();
    const { data: cloudVault, error: vaultErr } = await supabase
      .from('manager_vault')
      .select('*')
      .or(`user_id.eq.${user.id},user_id.is.null`);

    if (vaultErr) {
      console.warn('Error fetching cloud vault assets:', vaultErr);
    } else {
      const cloudVaultMap = new Map((cloudVault || []).map(v => [v.id, v]));
      const localVaultMap = new Map(localVault.map(v => [v.id, v]));

      // Merge Cloud into Local
      for (const cloudRow of cloudVault || []) {
        const local = localVaultMap.get(cloudRow.id);
        if (!local) {
          // Asset exists in cloud but not locally: save metadata
          const newAsset = {
            id: cloudRow.id,
            name: cloudRow.name,
            type: cloudRow.type,
            category: cloudRow.category,
            size: cloudRow.size,
            driveFileId: cloudRow.drive_file_id,
            sourceTask: cloudRow.source_task,
            ...(cloudRow.metadata || {}),
            createdAt: new Date(cloudRow.created_at || Date.now()).getTime(),
            updatedAt: new Date(cloudRow.updated_at || Date.now()).getTime(),
          };

          // Download blob from Google Drive if providerToken is present
          if (cloudRow.drive_file_id && providerToken) {
            try {
              const blob = await downloadFromDriveAppData(cloudRow.drive_file_id, providerToken);
              const dataUrl = await blobToDataUrl(blob);
              newAsset.url = dataUrl;
            } catch (err) {
              console.warn(`Could not preload Drive asset ${cloudRow.name}:`, err);
            }
          }

          await saveVaultAssetToDB(newAsset);
        }
      }

      // Sync Local Assets to Google Drive & Cloud
      for (const local of localVault) {
        let driveFileId = local.driveFileId;

        // If local asset has dataUrl and no driveFileId, upload to Google Drive AppData
        if (!driveFileId && local.url && local.url.startsWith('data:') && providerToken) {
          try {
            const uploaded = await uploadToDriveAppData({
              content: local.url,
              name: local.name || `asset-${local.id}`,
              mimeType: local.type,
              providerToken,
            });
            driveFileId = uploaded.fileId;
            local.driveFileId = driveFileId;
            await saveVaultAssetToDB(local);
          } catch (driveErr) {
            console.warn(`Failed to upload ${local.name} to Google Drive:`, driveErr);
          }
        }

        // Upsert metadata to Supabase
        const cloudRow = cloudVaultMap.get(local.id);
        const cloudUpdated = cloudRow ? new Date(cloudRow.updated_at || 0).getTime() : 0;
        const localUpdated = local.updatedAt || local.createdAt || Date.now();

        if (!cloudRow || localUpdated > cloudUpdated || (driveFileId && !cloudRow.drive_file_id)) {
          const { url, ...metadataWithoutLargeBlob } = local;
          await supabase.from('manager_vault').upsert({
            id: local.id,
            user_id: user.id,
            name: local.name || 'Untitled Asset',
            type: local.type || 'document',
            category: local.category || 'documents',
            size: local.size || '',
            drive_file_id: driveFileId || null,
            source_task: local.sourceTask || '',
            metadata: metadataWithoutLargeBlob,
            updated_at: new Date(localUpdated).toISOString(),
          });
        }
      }
    }

    return { success: true, mode: 'cloud' };
  } catch (err) {
    console.error('Error during full sync:', err);
    return { success: false, error: err };
  }
}

/**
 * Realtime listener for cross-device changes.
 */
export function subscribeToCloudChanges(user, { onTasksChange, onVaultChange }) {
  if (!isSupabaseConfigured || !supabase || !user) {
    return { unsubscribe: () => {} };
  }

  const channel = supabase.channel('manager-realtime-channel')
    .on('postgres_changes', {
      event: '*',
      schema: 'public',
      table: 'manager_tasks'
    }, async (payload) => {
      if (payload.eventType === 'DELETE') {
        await deleteTaskFromDB(payload.old.id);
      } else if (payload.new) {
        const row = payload.new;
        const local = await getAllTasksFromDB().then(ts => ts.find(t => t.id === row.id));
        const updated = {
          id: row.id,
          title: row.title,
          status: row.status,
          relevanceScore: row.relevance_score,
          ...(row.data || {}),
          createdAt: local?.createdAt || new Date(row.created_at || Date.now()).getTime(),
          updatedAt: new Date(row.updated_at || Date.now()).getTime(),
        };
        await saveTaskToDB(updated);
      }
      if (onTasksChange) {
        const fresh = await getAllTasksFromDB();
        onTasksChange(fresh);
      }
    })
    .on('postgres_changes', {
      event: '*',
      schema: 'public',
      table: 'manager_vault'
    }, async (payload) => {
      if (payload.eventType === 'DELETE') {
        await deleteVaultAssetFromDB(payload.old.id);
      } else if (payload.new) {
        const row = payload.new;
        const local = await getAllVaultAssetsFromDB().then(vs => vs.find(v => v.id === row.id));
        const updated = {
          id: row.id,
          name: row.name,
          type: row.type,
          category: row.category,
          size: row.size,
          driveFileId: row.drive_file_id,
          sourceTask: row.source_task,
          ...(row.metadata || {}),
          url: local?.url || '',
          createdAt: local?.createdAt || new Date(row.created_at || Date.now()).getTime(),
          updatedAt: new Date(row.updated_at || Date.now()).getTime(),
        };
        await saveVaultAssetToDB(updated);
      }
      if (onVaultChange) {
        const fresh = await getAllVaultAssetsFromDB();
        onVaultChange(fresh);
      }
    })
    .subscribe();

  return {
    unsubscribe: () => {
      supabase.removeChannel(channel);
    }
  };
}

/**
 * Upserts a single task to Supabase in the background (fire-and-forget or awaited).
 */
export async function syncSingleTaskUpsert(task, user) {
  if (!isSupabaseConfigured || !supabase || !user) return;
  try {
    const sanitized = sanitizeTaskForCloud(task);
    await supabase.from('manager_tasks').upsert({
      id: task.id,
      user_id: user.id,
      title: task.title || 'Untitled Task',
      status: task.status || 'todo',
      relevance_score: task.relevanceScore || task.relevance || 0,
      data: sanitized,
      updated_at: new Date(task.updatedAt || Date.now()).toISOString(),
    });
  } catch (err) {
    console.warn('Background task sync error:', err);
  }
}

/**
 * Deletes a single task from Supabase in the background.
 */
export async function syncSingleTaskDelete(taskId, user) {
  if (!isSupabaseConfigured || !supabase || !user) return;
  try {
    await supabase.from('manager_tasks').delete().eq('id', taskId);
  } catch (err) {
    console.warn('Background task delete sync error:', err);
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

    if (!driveFileId && asset.url && asset.url.startsWith('data:') && providerToken) {
      try {
        const uploaded = await uploadToDriveAppData({
          content: asset.url,
          name: asset.name || `asset-${asset.id}`,
          mimeType: asset.type,
          providerToken,
        });
        driveFileId = uploaded.fileId;
        asset.driveFileId = driveFileId;
        await saveVaultAssetToDB(asset);
      } catch (err) {
        console.warn('Drive upload error:', err);
      }
    }

    const { url, ...metadataWithoutLargeBlob } = asset;
    await supabase.from('manager_vault').upsert({
      id: asset.id,
      user_id: user.id,
      name: asset.name || 'Untitled Asset',
      type: asset.type || 'document',
      category: asset.category || 'documents',
      size: asset.size || '',
      drive_file_id: driveFileId || null,
      source_task: asset.sourceTask || '',
      metadata: metadataWithoutLargeBlob,
      updated_at: new Date(asset.updatedAt || Date.now()).toISOString(),
    });
    return asset;
  } catch (err) {
    console.warn('Background vault sync error:', err);
    return asset;
  }
}

/**
 * Deletes a single vault asset from Google Drive and Supabase.
 */
export async function syncSingleVaultDelete(asset, user) {
  if (!isSupabaseConfigured || !supabase || !user) return;
  try {
    const assetId = typeof asset === 'string' ? asset : asset?.id;
    let driveId = typeof asset === 'object' ? (asset?.driveFileId || asset?.drive_file_id) : null;

    // If driveId wasn't passed directly, look it up from Supabase before deleting the row
    if (!driveId && assetId) {
      const { data } = await supabase
        .from('manager_vault')
        .select('drive_file_id')
        .eq('id', assetId)
        .maybeSingle();
      if (data?.drive_file_id) {
        driveId = data.drive_file_id;
      }
    }

    if (driveId) {
      const providerToken = await getGoogleProviderToken();
      if (providerToken) {
        await deleteFromDriveAppData(driveId, providerToken);
      }
    }

    if (assetId) {
      await supabase.from('manager_vault').delete().eq('id', assetId);
    }
  } catch (err) {
    console.warn('Background vault delete sync error:', err);
  }
}

