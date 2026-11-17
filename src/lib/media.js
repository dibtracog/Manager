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
export async function readFilesAsAssets(fileList) {
  return Array.from(fileList || []).map(file => ({
    id: 'asset-' + Date.now().toString() + '-' + Math.random().toString(36).substring(2, 9),
    name: file.name || 'Pasted file',
    size: formatFileSize(file.size),
    type: guessType(file),
    url: URL.createObjectURL(file),
    createdAt: Date.now()
  }));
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
