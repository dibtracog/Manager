import React, { useEffect, useMemo, useState } from 'react';
import { MicOff, X } from 'lucide-react';
import { micUnblockSteps, detectPlatform, isInstalledApp, watchMicPermission, getMicPermissionState } from '../lib/micPermission.js';

const COPY = {
  blocked: {
    title: 'Microphone is blocked',
    body: "Your browser has blocked the microphone for Manager, so it won't show the \"Allow\" pop-up again. Websites can't re-open it themselves. Allow it in settings:",
  },
  dismissed: {
    title: 'Microphone pop-up was turned off',
    body: 'The permission pop-up was closed a few times, so the browser has stopped showing it for now. You can allow the microphone in settings instead:',
  },
  'no-device': {
    title: 'No microphone found',
    body: "This device doesn't seem to have a working microphone. Connect one (or check it isn't switched off) and try again.",
  },
  busy: {
    title: 'Microphone is in use',
    body: 'Another app is using the microphone (a call, a voice recorder or another browser tab). Close it and try again.',
  },
  insecure: {
    title: "Recording isn't available here",
    body: 'Browsers only allow the microphone on secure (https) pages. Open Manager from its https address to record.',
  },
  unsupported: {
    title: "This browser can't record",
    body: "This browser doesn't support recording audio. Try the latest Chrome, Edge, Safari or Firefox.",
  },
  unknown: {
    title: "Couldn't start the microphone",
    body: 'Something stopped the recording from starting. Check that the microphone is allowed for Manager, then try again:',
  },
};

const SHOW_STEPS = new Set(['blocked', 'dismissed', 'unknown']);
const CAN_RETRY = new Set(['blocked', 'dismissed', 'no-device', 'busy', 'unknown']);

/**
 * Explains why recording couldn't start and how to fix it.
 * @param {{ problem: { kind: string, retry?: () => void } | null, onClose: () => void }} props
 */
export default function MicHelpDialog({ problem, onClose }) {
  const kind = problem?.kind || 'unknown';
  const copy = COPY[kind] || COPY.unknown;
  // "denied" = blocked in site settings; otherwise the browser app's own
  // Android permission is the likely cause, so its step goes first.
  const [siteState, setSiteState] = useState('unknown');
  useEffect(() => {
    if (!problem) return;
    let live = true;
    getMicPermissionState().then(s => { if (live) setSiteState(s); });
    return () => { live = false; };
  }, [problem]);
  const steps = useMemo(() => (
    SHOW_STEPS.has(kind)
      ? micUnblockSteps(detectPlatform(), { installed: isInstalledApp(), host: window.location.host, siteState })
      : []
  ), [kind, siteState]);

  // Once it's allowed in settings, start recording right away.
  useEffect(() => {
    if (!problem || !SHOW_STEPS.has(kind)) return undefined;
    return watchMicPermission((state) => {
      if (state === 'granted') {
        onClose();
        problem.retry?.();
      }
    });
  }, [problem, kind, onClose]);

  useEffect(() => {
    if (!problem) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [problem, onClose]);

  if (!problem) return null;

  const retry = () => {
    onClose();
    problem.retry?.(); // called inside the click, so the browser treats it as a user action
  };

  return (
    <div
      className="fixed inset-0 z-[140] bg-black/85 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="mic-help-title"
        className="w-full sm:max-w-md max-h-[90vh] overflow-y-auto bg-neutral-950 border border-neutral-800 rounded-t-2xl sm:rounded-2xl shadow-2xl p-5 flex flex-col gap-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <div className="h-10 w-10 shrink-0 rounded-full bg-amber-500/10 text-amber-300 flex items-center justify-center">
            <MicOff size={18} />
          </div>
          <div className="flex-1 min-w-0">
            <h3 id="mic-help-title" className="font-bold text-white text-base leading-snug">{copy.title}</h3>
            <p className="text-sm text-neutral-400 mt-1.5 leading-relaxed">{copy.body}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="h-9 w-9 -mr-1 -mt-1 shrink-0 rounded-full flex items-center justify-center text-neutral-500 hover:text-white hover:bg-neutral-900 transition"
          >
            <X size={18} />
          </button>
        </div>

        {steps.length > 0 && (
          <ol className="flex flex-col gap-2.5">
            {steps.map((step, i) => (
              <li key={i} className="flex gap-3 text-sm text-neutral-200 leading-relaxed">
                <span className="h-6 w-6 shrink-0 rounded-full bg-neutral-900 border border-neutral-800 text-xs font-semibold text-neutral-300 flex items-center justify-center">
                  {i + 1}
                </span>
                <span className="pt-0.5">{step}</span>
              </li>
            ))}
          </ol>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="h-10 px-4 rounded-xl text-sm text-neutral-300 hover:text-white hover:bg-neutral-900 transition"
          >
            Close
          </button>
          {CAN_RETRY.has(kind) && problem.retry && (
            <button
              type="button"
              onClick={retry}
              className="h-10 px-4 rounded-xl text-sm font-semibold bg-white text-black hover:bg-neutral-200 transition"
            >
              Try again
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
