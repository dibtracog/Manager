// Asynchronously read multiple desktop files as base64 DataURLs (supports Ctrl+LMB multi-select)
export const readFilesAsDataURLs = async (fileList) => {
  const files = Array.from(fileList || []);
  return Promise.all(
    files.map(file => {
      return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = (ev) => {
          resolve({
            id: 'asset-' + Date.now().toString() + '-' + Math.random().toString(36).substring(2, 9),
            name: file.name,
            size: (file.size / 1024).toFixed(1) + ' KB',
            type: file.type || (file.name.endsWith('.pdf') ? 'application/pdf' : file.name.endsWith('.svg') ? 'image/svg+xml' : 'text/plain'),
            url: ev.target.result,
            createdAt: Date.now()
          });
        };
        reader.readAsDataURL(file);
      });
    })
  );
};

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
