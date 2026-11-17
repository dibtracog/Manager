/**
 * Google Drive AppData Storage Engine
 * Stores large media files (PDFs, voice recordings, images, videos) directly
 * in the user's Google Drive AppData hidden folder (15 GB free tier, zero hosting cost).
 */

const DRIVE_UPLOAD_URL = 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart';
const DRIVE_FILES_URL = 'https://www.googleapis.com/drive/v3/files';

/**
 * Thrown when Google rejects the access token (expired / revoked).
 * Google access tokens live ~1 hour and Supabase does not refresh them,
 * so callers should treat this as "user needs to reconnect Google Drive".
 */
export class DriveAuthError extends Error {
  constructor(message) {
    super(message);
    this.name = 'DriveAuthError';
  }
}

async function throwForResponse(response, action) {
  const errorText = await response.text().catch(() => '');
  if (response.status === 401) {
    throw new DriveAuthError(`Google Drive ${action} unauthorized (token expired or revoked)`);
  }
  throw new Error(`Google Drive ${action} failed (${response.status}): ${errorText}`);
}

/**
 * Converts a base64 DataURL to a Blob.
 */
export function dataUrlToBlob(dataUrl) {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  if (!dataUrl.startsWith('data:')) {
    // If it's already an object URL or raw URL, return null
    return null;
  }
  try {
    const parts = dataUrl.split(',');
    const mimeMatch = parts[0].match(/:(.*?);/);
    const mime = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
    const bstr = atob(parts[1]);
    let n = bstr.length;
    const u8arr = new Uint8Array(n);
    while (n--) {
      u8arr[n] = bstr.charCodeAt(n);
    }
    return new Blob([u8arr], { type: mime });
  } catch (err) {
    console.error('Failed to convert dataURL to Blob:', err);
    return null;
  }
}

/**
 * Converts a Blob to a base64 DataURL for persistent IndexedDB storage.
 */
export function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    if (!blob) return resolve('');
    const reader = new FileReader();
    reader.onload = (e) => resolve(e.target.result);
    reader.onerror = (e) => reject(e);
    reader.readAsDataURL(blob);
  });
}

/**
 * Uploads a file (Blob or DataURL) to the user's Google Drive AppData folder.
 * @param {Object} params
 * @param {Blob|string} params.content - Blob or base64 DataURL
 * @param {string} params.name - File name
 * @param {string} params.mimeType - MIME type
 * @param {string} params.providerToken - Google OAuth Access Token
 * @returns {Promise<{ fileId: string, name: string }>}
 */
export async function uploadToDriveAppData({ content, name, mimeType, providerToken }) {
  if (!providerToken) {
    throw new Error('Google OAuth access token is required for Drive upload.');
  }

  let blob = content instanceof Blob ? content : dataUrlToBlob(content);
  if (!blob) {
    throw new Error('Invalid content provided for Google Drive upload.');
  }

  const fileMime = mimeType || blob.type || 'application/octet-stream';
  const metadata = {
    name: name || `manager-file-${Date.now()}`,
    parents: ['appDataFolder'],
    mimeType: fileMime,
  };

  // Google documents multipart upload for files up to 5 MB; larger files use
  // a resumable session (one PUT of the whole file).
  if (blob.size > MULTIPART_MAX_BYTES) {
    return resumableUpload({ blob, metadata, fileMime, providerToken });
  }

  const boundary = '-------314159265358979323846';
  const delimiter = `\r\n--${boundary}\r\n`;
  const closeDelimiter = `\r\n--${boundary}--`;

  const metadataPart = `${delimiter}Content-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}`;
  const mediaHeader = `${delimiter}Content-Type: ${fileMime}\r\n\r\n`;

  // Combine metadata and media bytes (the Blob is referenced, not copied)
  const multipartBlob = new Blob([
    metadataPart,
    mediaHeader,
    blob,
    closeDelimiter
  ], { type: `multipart/related; boundary=${boundary}` });

  const response = await fetch(DRIVE_UPLOAD_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${providerToken}`,
    },
    body: multipartBlob,
  });

  if (!response.ok) {
    await throwForResponse(response, 'upload');
  }

  const result = await response.json();
  return {
    fileId: result.id,
    name: result.name,
  };
}

const MULTIPART_MAX_BYTES = 5 * 1024 * 1024;
const DRIVE_RESUMABLE_URL = 'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable';

async function resumableUpload({ blob, metadata, fileMime, providerToken }) {
  // 1. Open an upload session; Google returns its URL in the Location header
  const init = await fetch(DRIVE_RESUMABLE_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${providerToken}`,
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Type': fileMime,
      'X-Upload-Content-Length': String(blob.size),
    },
    body: JSON.stringify(metadata),
  });
  if (!init.ok) await throwForResponse(init, 'upload');
  const sessionUrl = init.headers.get('Location');
  if (!sessionUrl) throw new Error('Google Drive did not return an upload session URL.');

  // 2. Send the file
  const response = await fetch(sessionUrl, {
    method: 'PUT',
    headers: { 'Content-Type': fileMime },
    body: blob,
  });
  if (!response.ok) await throwForResponse(response, 'upload');
  const result = await response.json();
  return { fileId: result.id, name: result.name };
}

/**
 * Downloads a file from Google Drive AppData folder as a Blob.
 * @param {string} fileId - Google Drive File ID
 * @param {string} providerToken - Google OAuth Access Token
 * @returns {Promise<Blob>}
 */
export async function downloadFromDriveAppData(fileId, providerToken) {
  if (!providerToken) {
    throw new Error('Google OAuth access token is required for Drive download.');
  }

  const response = await fetch(`${DRIVE_FILES_URL}/${fileId}?alt=media`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${providerToken}`,
    },
  });

  if (!response.ok) {
    await throwForResponse(response, 'download');
  }

  return await response.blob();
}

/**
 * Lists every file in the app's hidden Drive folder: [{ id, name, size, createdTime }].
 * (Only Manager can see this folder; it doesn't touch the rest of your Drive.)
 */
export async function listAppDataFiles(providerToken) {
  if (!providerToken) throw new DriveAuthError('Google OAuth access token is required.');
  const files = [];
  let pageToken = '';
  do {
    const params = new URLSearchParams({
      spaces: 'appDataFolder',
      fields: 'nextPageToken,files(id,name,size,createdTime)',
      pageSize: '1000',
    });
    if (pageToken) params.set('pageToken', pageToken);
    const response = await fetch(`${DRIVE_FILES_URL}?${params}`, {
      headers: { Authorization: `Bearer ${providerToken}` },
    });
    if (!response.ok) await throwForResponse(response, 'list');
    const page = await response.json();
    for (const f of page.files || []) {
      files.push({ id: f.id, name: f.name, size: Number(f.size || 0), createdTime: f.createdTime ? Date.parse(f.createdTime) : 0 });
    }
    pageToken = page.nextPageToken || '';
  } while (pageToken);
  return files;
}

/**
 * Deletes a file from Google Drive AppData folder.
 * Resolves when the file is gone (404 counts as gone). Throws otherwise
 * (DriveAuthError on an expired token) so callers can retry later.
 * @param {string} fileId - Google Drive File ID
 * @param {string} providerToken - Google OAuth Access Token
 */
export async function deleteFromDriveAppData(fileId, providerToken) {
  if (!fileId) return;
  if (!providerToken) {
    throw new DriveAuthError('Google OAuth access token is required for Drive delete.');
  }

  const response = await fetch(`${DRIVE_FILES_URL}/${fileId}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${providerToken}`,
    },
  });

  if (!response.ok && response.status !== 404) {
    await throwForResponse(response, 'delete');
  }
}
