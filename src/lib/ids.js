// Collision-free ids. Timestamp ids (Date.now()) could clash when two devices
// create something in the same millisecond.

export function newId(prefix = '') {
  let uuid;
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    uuid = crypto.randomUUID();
  } else {
    // Fallback for very old browsers / insecure contexts
    uuid = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 10);
  }
  return prefix ? `${prefix}-${uuid}` : uuid;
}
