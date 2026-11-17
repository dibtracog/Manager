import { newId } from './ids.js';
import { getShrinkPhotos } from './settings.js';

export function formatFileSize(bytes) {
  if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  return (bytes / 1024).toFixed(1) + ' KB';
}

function guessType(file) {
  if (file.type) return file.type;
  const name = file.name.toLowerCase();
  if (name.endsWith('.pdf')) return 'application/pdf';
  if (name.endsWith('.svg')) return 'image/svg+xml';
  return 'application/octet-stream';
}

/**
 * Turns picked/dropped/pasted files into attachment objects.
 *
 * The file stays binary: `url` is an object URL pointing at the File itself,
 * so nothing is read into memory here (a 100 MB video used to become a
 * ~133 MB base64 string). db.js stores the bytes when the task is saved.
 * (Supports Ctrl+click multi-select.)
 */
export async function readFilesAsAssets(fileList, { shrinkPhotos = getShrinkPhotos() } = {}) {
  const files = Array.from(fileList || []);
  return Promise.all(files.map(async (original) => {
    const file = shrinkPhotos ? await shrinkPhoto(original) : original;
    const asset = {
      id: newId('asset'),
      name: file.name || 'Pasted file',
      size: formatFileSize(file.size),
      type: guessType(file),
      url: URL.createObjectURL(file),
      createdAt: Date.now()
    };
    if (file !== original) asset.originalSize = formatFileSize(original.size);
    return asset;
  }));
}

// ── Photo shrinking ──
// Phone photos are 3–12 MB. Resized to at most 2560 px on the long side and
// re-encoded as JPEG (quality 0.85) they're typically ~10x smaller with no
// visible difference for notes and receipts. Only camera-style formats are
// touched: PNG screenshots, GIFs and SVGs keep their exact pixels.
const SHRINK_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/webp', 'image/heic', 'image/heif']);
const SHRINK_MIN_BYTES = 1024 * 1024;
const MAX_EDGE = 2560;
const JPEG_QUALITY = 0.85;

async function shrinkPhoto(file) {
  if (!SHRINK_TYPES.has((file.type || '').toLowerCase()) || file.size < SHRINK_MIN_BYTES) return file;
  if (typeof createImageBitmap !== 'function') return file;
  let bitmap;
  try {
    // Applies the photo's EXIF rotation so portrait shots stay upright
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    return file; // format this browser can't decode (e.g. HEIC outside Safari)
  }
  try {
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const blob = await drawToJpeg(bitmap, width, height);
    if (!blob || blob.size >= file.size) return file; // never make it bigger
    const name = (file.name || 'photo').replace(/\.(jpe?g|webp|heic|heif)$/i, '') + '.jpg';
    return new File([blob], name, { type: 'image/jpeg', lastModified: file.lastModified });
  } catch {
    return file;
  } finally {
    bitmap.close?.();
  }
}

async function drawToJpeg(bitmap, width, height) {
  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(width, height);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, width, height);
    return canvas.convertToBlob({ type: 'image/jpeg', quality: JPEG_QUALITY });
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d').drawImage(bitmap, 0, 0, width, height);
  return new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY));
}

// Convert Base64 DataURL to memory-safe Blob Object URL (fixes large PDF Chrome 2MB URL length limit)
export function dataUrlToBlobUrl(dataUrl) {
  if (!dataUrl || typeof dataUrl !== 'string') return dataUrl;
  if (!dataUrl.startsWith('data:')) return dataUrl;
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
    const blob = new Blob([u8arr], { type: mime });
    return URL.createObjectURL(blob);
  } catch (err) {
    console.error('Failed to convert dataURL to blobURL', err);
    return dataUrl;
  }
}
