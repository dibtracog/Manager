// Tiny in-app notification bus (replaces blocking browser alert() popups).
// Call toast.success / toast.error / toast.info from anywhere; <Toaster/> renders them.
//
// Options: { duration, action: { label, onClick } }
// Each call returns an id that can be passed to dismissToast().

const listeners = new Set();
let nextId = 1;

const emit = (event) => listeners.forEach(listener => listener(event));

export function notify(message, { type = 'info', duration = 4500, action = null } = {}) {
  const item = { id: nextId++, message: String(message), type, duration, action };
  emit({ kind: 'add', item });
  return item.id;
}

export function dismissToast(id) {
  if (id != null) emit({ kind: 'dismiss', id });
}

export const toast = {
  info: (message, opts) => notify(message, { ...opts, type: 'info' }),
  success: (message, opts) => notify(message, { ...opts, type: 'success' }),
  error: (message, opts) => notify(message, { duration: 7000, ...opts, type: 'error' }),
};

export function subscribeToToasts(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
