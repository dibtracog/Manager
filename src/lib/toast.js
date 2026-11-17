// Tiny in-app notification bus (replaces blocking browser alert() popups).
// Call toast.success / toast.error / toast.info from anywhere; <Toaster/> renders them.

const listeners = new Set();
let nextId = 1;

export function notify(message, { type = 'info', duration = 4500 } = {}) {
  const item = { id: nextId++, message: String(message), type, duration };
  listeners.forEach(listener => listener(item));
  return item.id;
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
