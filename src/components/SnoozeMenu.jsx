import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { snoozeOptions } from '../lib/taskModel.js';

export function formatSnoozeUntil(ts, now = Date.now()) {
  const d = new Date(ts);
  const sameDay = d.toDateString() === new Date(now).toDateString();
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return sameDay ? time : `${d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}, ${time}`;
}

/**
 * Snooze picker anchored to a button. Uses fixed positioning so it isn't
 * clipped by the card (which hides overflow for the swipe animation).
 */
export function SnoozeMenu({ anchorEl, onSnooze, onClose }) {
  const menuRef = useRef(null);
  const [pos, setPos] = useState(null);
  const options = snoozeOptions();

  useLayoutEffect(() => {
    if (!anchorEl) return;
    const place = () => {
      const r = anchorEl.getBoundingClientRect();
      const width = 220;
      const left = Math.min(Math.max(8, r.right - width), window.innerWidth - width - 8);
      const below = r.bottom + 6;
      const height = menuRef.current?.offsetHeight || 220;
      const top = below + height > window.innerHeight - 8 ? Math.max(8, r.top - height - 6) : below;
      setPos({ top, left, width });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [anchorEl]);

  useEffect(() => {
    const onDown = (e) => {
      if (menuRef.current?.contains(e.target) || anchorEl?.contains(e.target)) return;
      onClose();
    };
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [anchorEl, onClose]);

  const todayInput = (() => {
    const d = new Date(Date.now() + 864e5);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  })();

  return (
    <div
      ref={menuRef}
      role="menu"
      style={pos ? { top: pos.top, left: pos.left, width: pos.width } : { visibility: 'hidden' }}
      className="fixed z-[130] bg-neutral-950 border border-neutral-800 rounded-xl shadow-2xl p-1.5 text-sm"
    >
      <div className="px-2.5 pt-1.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-neutral-500">Snooze until</div>
      {options.map(o => (
        <button
          key={o.key}
          role="menuitem"
          onClick={() => onSnooze(o.until)}
          className="w-full flex items-center justify-between gap-3 px-2.5 py-2.5 sm:py-2 rounded-lg hover:bg-neutral-900 text-left text-neutral-200 hover:text-white transition"
        >
          <span>{o.label}</span>
          <span className="text-[11px] text-neutral-500">{formatSnoozeUntil(o.until)}</span>
        </button>
      ))}
      <label className="flex items-center gap-2 px-2.5 py-2 mt-0.5 border-t border-neutral-900 text-neutral-300">
        <CalendarDays size={14} className="text-neutral-500 shrink-0" />
        <span className="text-xs shrink-0">Pick a date</span>
        <input
          type="date"
          min={todayInput}
          onChange={(e) => {
            if (!e.target.value) return;
            const [y, m, d] = e.target.value.split('-').map(Number);
            onSnooze(new Date(y, m - 1, d, 8).getTime());
          }}
          className="flex-1 min-w-0 bg-black text-xs text-white px-2 py-1.5 rounded-lg border border-neutral-800 focus:outline-none focus:border-white [color-scheme:dark]"
        />
      </label>
    </div>
  );
}
