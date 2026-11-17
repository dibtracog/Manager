import React, { useEffect, useState } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { subscribeToToasts } from '../lib/toast.js';

const STYLES = {
  success: { icon: CheckCircle2, className: 'border-emerald-500/30 text-emerald-300' },
  error: { icon: AlertCircle, className: 'border-red-500/30 text-red-300' },
  info: { icon: Info, className: 'border-neutral-700 text-neutral-200' },
};

/** Renders notifications from lib/toast.js in the bottom-right corner. */
export function Toaster() {
  const [items, setItems] = useState([]);

  useEffect(() => subscribeToToasts(item => {
    setItems(prev => [...prev.slice(-3), item]); // keep at most 4 on screen
    if (item.duration > 0) {
      setTimeout(() => setItems(prev => prev.filter(t => t.id !== item.id)), item.duration);
    }
  }), []);

  const dismiss = (id) => setItems(prev => prev.filter(t => t.id !== id));

  return (
    <div
      className="fixed bottom-4 right-4 left-4 sm:left-auto z-[200] flex flex-col items-stretch sm:items-end gap-2 pointer-events-none"
      role="status"
      aria-live="polite"
    >
      {items.map(item => {
        const { icon: Icon, className } = STYLES[item.type] || STYLES.info;
        return (
          <div
            key={item.id}
            className={`pointer-events-auto flex items-start gap-2.5 sm:max-w-sm px-3.5 py-2.5 rounded-xl bg-neutral-950/95 backdrop-blur border shadow-2xl text-xs ${className}`}
          >
            <Icon size={15} className="shrink-0 mt-px" />
            <span className="flex-1 leading-relaxed text-neutral-200">{item.message}</span>
            <button
              onClick={() => dismiss(item.id)}
              className="shrink-0 text-neutral-500 hover:text-white transition"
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
