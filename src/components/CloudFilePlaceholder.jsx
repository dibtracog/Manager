import React from 'react';
import { CloudDownload } from 'lucide-react';

/**
 * Shown where an attachment isn't on this device yet (it lives in Google Drive
 * and downloads when opened). Clicking it opens / downloads the file.
 */
export function CloudFilePlaceholder({ name, onOpen, className = '' }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      title={`${name || 'File'} is in Google Drive. Tap to download.`}
      className={`flex flex-col items-center justify-center gap-1.5 bg-neutral-900/60 border border-dashed border-neutral-700 hover:border-neutral-500 text-neutral-400 hover:text-white transition rounded-xl text-[11px] ${className}`}
    >
      <CloudDownload size={18} />
      <span className="px-2 truncate max-w-full">Tap to load</span>
    </button>
  );
}
