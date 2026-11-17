import { useEffect, useRef } from 'react';

const FOCUSABLE = [
  'a[href]', 'button:not([disabled])', 'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])', 'textarea:not([disabled])', '[tabindex]:not([tabindex="-1"])',
].join(',');

/**
 * Keeps keyboard focus inside a dialog while it's open, focuses it on open
 * (unless something inside already has focus, e.g. an autoFocus input) and
 * returns focus to where it was when it closes.
 */
export function useFocusTrap(ref, active) {
  // Remember what had focus before the dialog opened. Tracked with a focus
  // listener (focus changes don't re-render), ignoring focus inside dialogs:
  // an autoFocus input in the dialog takes focus before this effect runs.
  const opener = useRef(null);
  useEffect(() => {
    if (active) return;
    const record = (e) => {
      const el = e.target?.closest?.('button, a[href], input, select, textarea, [tabindex]') || e.target;
      if (!el || el.closest?.('[aria-modal="true"]')) return;
      opener.current = el;
    };
    if (document.activeElement && !document.activeElement.closest?.('[aria-modal="true"]')) {
      opener.current = document.activeElement;
    }
    // focusin covers keyboard; pointerdown covers taps/clicks (which may not move focus, e.g. Safari)
    document.addEventListener('focusin', record);
    document.addEventListener('pointerdown', record, true);
    return () => {
      document.removeEventListener('focusin', record);
      document.removeEventListener('pointerdown', record, true);
    };
  }, [active]);

  useEffect(() => {
    if (!active) return;
    const previouslyFocused = opener.current;
    const node = ref.current;
    if (!node) return;

    const focusables = () => [...node.querySelectorAll(FOCUSABLE)].filter(el => el.offsetParent !== null || el === document.activeElement);
    if (!node.contains(document.activeElement)) {
      (focusables()[0] || node).focus?.();
    }

    const onKeyDown = (e) => {
      if (e.key !== 'Tab') return;
      const items = focusables();
      if (items.length === 0) {
        e.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    node.addEventListener('keydown', onKeyDown);
    return () => {
      node.removeEventListener('keydown', onKeyDown);
      if (previouslyFocused && document.contains(previouslyFocused)) previouslyFocused.focus?.();
    };
  }, [active, ref]);
}
