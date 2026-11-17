import React, { useEffect, useState } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { subscribeToToasts } from '../lib/toast.js';

const STYLES = {
  success: { icon: CheckCircle2, className: 'border-emerald-500/30 text-emerald-300' },
  error: { icon: AlertCircle, className: 'border-red-500/30 text-red-300' },
  info: { icon: Info, className: 'border-neutral-700 text-neutral-200' },
};

/** Renders notifications from lib/toast.js (above the mobile tab bar on phones). */
export function Toaster() {
  const [items, setItems] = useState([]);

  const dismiss = (id) => setItems(prev => prev.filter(t => t.id !== id));

  useEffect(() => subscribeToToasts(event => {
    if (event.kind === 'dismiss') {
      dismiss(event.id);
      return;
    }
    const { item } = event;
    setItems(prev => [...prev.slice(-3), item]); // keep at most 4 on screen
    if (item.duration > 0) setTimeout(() => dismiss(item.id), item.duration);
  }), []);

  return (
    <div
      className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] lg:bottom-4 right-4 left-4 sm:left-auto z-[200] flex flex-col items-stretch sm:items-end gap-2 pointer-events-none"
      role="status"
      aria-live="polite"
    >
      {items.map(item => {
        const { icon: Icon, className } = STYLES[item.type] || STYLES.info;
        return (
          <div
            key={item.id}
            className={`toast-in pointer-events-auto flex items-center gap-2.5 sm:max-w-sm pl-3.5 pr-2 py-2 rounded-xl bg-neutral-950/95 backdrop-blur border shadow-2xl text-xs ${className}`}
          >
            <Icon size={15} className="shrink-0" />
            <span className="flex-1 leading-relaxed text-neutral-200 py-0.5">{item.message}</span>
            {item.action && (
              <button
                onClick={() => {
                  dismiss(item.id);
                  item.action.onClick();
                }}
                className="shrink-0 px-2.5 py-1.5 rounded-lg bg-white text-black font-semibold hover:bg-neutral-200 transition"
              >
                {item.action.label}
              </button>
            )}
            <button
              onClick={() => dismiss(item.id)}
              className="shrink-0 p-1.5 text-neutral-500 hover:text-white transition"
              title="Dismiss"
            >
              <X size={13} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
