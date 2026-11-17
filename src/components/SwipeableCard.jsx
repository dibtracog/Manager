import React, { useRef, useState } from 'react';
import { CheckCircle2, Clock } from 'lucide-react';

/**
 * Touch-only horizontal swipe actions for a feed card.
 *  • swipe right → onSwipeRight (complete)
 *  • swipe left  → onSwipeLeft  (snooze)
 * Vertical scrolling is untouched (touch-action: pan-y), mouse/pen input is
 * ignored, and a tap after a swipe doesn't trigger buttons inside the card.
 */
export function SwipeableCard({ children, onSwipeRight, onSwipeLeft, rightLabel = 'Done', leftLabel = 'Snooze', className = '', ...rest }) {
  const ref = useRef(null);
  const gesture = useRef(null);
  const suppressClick = useRef(false);
  const [dx, setDx] = useState(0);
  const [phase, setPhase] = useState('idle'); // 'idle' | 'dragging' | 'settling' | 'leaving'

  const threshold = () => Math.min(120, (ref.current?.offsetWidth || 300) * 0.33);
  // A tick when the swipe passes the point where letting go will count (Android; iPhones ignore it)
  const crossed = useRef(false);
  const buzz = (pattern) => {
    try { navigator.vibrate?.(pattern); } catch { /* not supported */ }
  };

  const onPointerDown = (e) => {
    if (e.pointerType !== 'touch' || phase === 'leaving') return;
    gesture.current = { id: e.pointerId, x: e.clientX, y: e.clientY, axis: null };
  };

  const onPointerMove = (e) => {
    const g = gesture.current;
    if (!g || e.pointerId !== g.id) return;
    const mx = e.clientX - g.x;
    const my = e.clientY - g.y;
    if (!g.axis) {
      if (Math.abs(mx) > 10 && Math.abs(mx) > Math.abs(my) * 1.3) {
        g.axis = 'x';
        try { ref.current?.setPointerCapture?.(e.pointerId); } catch { /* capture is best-effort */ }
        setPhase('dragging');
      } else if (Math.abs(my) > 10) {
        g.axis = 'y'; // let the page scroll
        gesture.current = null;
        return;
      }
    }
    if (g.axis === 'x') {
      setDx(mx);
      const past = Math.abs(mx) > threshold();
      if (past !== crossed.current) {
        crossed.current = past;
        if (past) buzz(12);
      }
    }
  };

  const finish = (e) => {
    const g = gesture.current;
    gesture.current = null;
    if (!g || g.axis !== 'x' || (e && e.pointerId !== g.id)) return;
    suppressClick.current = true;
    crossed.current = false;
    const width = ref.current?.offsetWidth || 300;
    const action = dx > threshold() ? onSwipeRight : dx < -threshold() ? onSwipeLeft : null;
    if (action) {
      buzz(22);
      setPhase('leaving');
      setDx(dx > 0 ? width : -width);
      setTimeout(() => {
        action();
        setPhase('idle');
        setDx(0);
      }, 200);
    } else {
      setPhase('settling');
      setDx(0);
      setTimeout(() => setPhase('idle'), 200);
    }
  };

  const onClickCapture = (e) => {
    if (suppressClick.current) {
      suppressClick.current = false;
      e.stopPropagation();
      e.preventDefault();
    }
  };

  const past = Math.abs(dx) > threshold();
  const showRight = dx > 0;

  return (
    <div className={`relative rounded-2xl ${className}`} {...rest}>
      {/* Action revealed underneath */}
      {dx !== 0 && (
        <div
          aria-hidden="true"
          className={`absolute inset-0 rounded-2xl flex items-center px-6 text-sm font-semibold transition-colors ${
            showRight
              ? `justify-start ${past ? 'bg-emerald-500 text-black' : 'bg-emerald-500/25 text-emerald-200'}`
              : `justify-end ${past ? 'bg-sky-500 text-black' : 'bg-sky-500/25 text-sky-200'}`
          }`}
        >
          <span className="flex items-center gap-2">
            {showRight ? <CheckCircle2 size={18} /> : <Clock size={18} />}
            {showRight ? rightLabel : leftLabel}
          </span>
        </div>
      )}
      <div
        ref={ref}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={finish}
        onPointerCancel={finish}
        onClickCapture={onClickCapture}
        style={{
          transform: dx ? `translateX(${dx}px)` : undefined,
          transition: phase === 'dragging' ? 'none' : 'transform 200ms ease-out',
          touchAction: 'pan-y',
        }}
        className="relative"
      >
        {children}
      </div>
    </div>
  );
}
