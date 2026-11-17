import React, { useEffect, useRef, useState } from 'react';
import { Globe, ExternalLink, Pencil, X } from 'lucide-react';
import { normalizeLinkUrl, suggestLinkName, linkHost, faviconUrl } from '../lib/links.js';

const stop = (e) => e.stopPropagation();

/** The site's icon, or a globe when it can't be loaded. */
export function LinkFavicon({ url, size = 16, className = '' }) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const src = faviconUrl(url, size > 20 ? 64 : 32);
  useEffect(() => { setFailed(false); setLoaded(false); }, [src]);
  if (!src || failed) return <Globe size={size} className={`shrink-0 text-neutral-500 ${className}`} />;
  // The globe shows until the icon has loaded, so there's never an empty box
  return (
    <span className={`relative shrink-0 inline-flex ${className}`} style={{ width: size, height: size }}>
      {!loaded && <Globe size={size} className="absolute inset-0 text-neutral-600" />}
      <img
        src={src}
        alt=""
        width={size}
        height={size}
        referrerPolicy="no-referrer"
        onLoad={() => setLoaded(true)}
        onError={() => setFailed(true)}
        className={`relative rounded-[3px] transition-opacity ${loaded ? 'opacity-100' : 'opacity-0'}`}
        style={{ width: size, height: size }}
      />
    </span>
  );
}

/**
 * Address + optional name. The name defaults to the site ("YouTube").
 * @param {{ initial?: {url?: string, name?: string}, submitLabel?: string,
 *           onSubmit: (link: {url: string, name: string}) => void, onCancel?: () => void,
 *           autoFocus?: boolean }} props
 */
export function LinkForm({ initial, submitLabel = 'Add link', onSubmit, onCancel, autoFocus = true }) {
  const [url, setUrl] = useState(initial?.url || '');
  const [name, setName] = useState(initial?.name || '');
  const [error, setError] = useState('');
  const urlRef = useRef(null);
  const clean = normalizeLinkUrl(url);
  const suggestion = clean ? suggestLinkName(clean) : '';

  useEffect(() => {
    if (autoFocus) urlRef.current?.focus();
  }, [autoFocus]);

  const submit = (e) => {
    e?.preventDefault();
    e?.stopPropagation();
    if (!clean) {
      setError(url.trim() ? "That doesn't look like a web address." : 'Paste or type a link first.');
      urlRef.current?.focus();
      return;
    }
    onSubmit({ url: clean, name: name.trim() || suggestion });
  };

  const onKeyDown = (e) => {
    if (e.key === 'Escape' && onCancel) {
      e.preventDefault();
      e.stopPropagation();
      onCancel();
    }
  };

  const field = 'w-full h-10 bg-black text-sm text-white placeholder-neutral-600 px-3 rounded-xl border border-neutral-800 focus:outline-none focus:border-neutral-500 transition';

  return (
    <form onSubmit={submit} onKeyDown={onKeyDown} className="flex flex-col gap-2" noValidate>
      <div className="relative">
        <span className="absolute left-3 top-1/2 -translate-y-1/2 flex">
          {clean ? <LinkFavicon url={clean} size={15} /> : <Globe size={15} className="text-neutral-600" />}
        </span>
        <input
          ref={urlRef}
          type="url"
          inputMode="url"
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={url}
          onChange={(e) => { setUrl(e.target.value); setError(''); }}
          placeholder="Paste a link, e.g. youtube.com"
          aria-label="Link address"
          aria-invalid={Boolean(error)}
          className={`${field} pl-9`}
        />
      </div>
      <input
        type="text"
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder={suggestion ? `Name (${suggestion})` : 'Name (optional)'}
        aria-label="Link name"
        maxLength={200}
        className={field}
      />
      {error && <p className="text-xs text-red-400 px-0.5">{error}</p>}
      <div className="flex justify-end gap-2">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="h-9 px-3.5 rounded-xl text-[13px] text-neutral-400 hover:text-white hover:bg-neutral-900 transition"
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          className="h-9 px-3.5 rounded-xl text-[13px] font-semibold bg-white text-black hover:bg-neutral-200 transition"
        >
          {submitLabel}
        </button>
      </div>
    </form>
  );
}

/** A link in the Workstation: opens in the browser; can be renamed or removed. */
export function LinkRow({ link, onSave, onRemove, removeLabel = 'Remove from this task' }) {
  const [editing, setEditing] = useState(false);

  if (editing) {
    return (
      <div className="p-3 rounded-xl border border-neutral-700 bg-black">
        <LinkForm
          initial={link}
          submitLabel="Save"
          onSubmit={(next) => { onSave(next); setEditing(false); }}
          onCancel={() => setEditing(false)}
        />
      </div>
    );
  }

  return (
    <div className="group flex items-center rounded-xl border border-neutral-800 bg-black hover:border-neutral-700 transition">
      <a
        href={link.url}
        target="_blank"
        rel="noopener noreferrer"
        title={link.url}
        className="flex-1 min-w-0 flex items-center gap-3 pl-2.5 pr-2 py-2 rounded-xl"
      >
        <span className="h-8 w-8 rounded-lg bg-neutral-900 border border-neutral-800 flex items-center justify-center shrink-0">
          <LinkFavicon url={link.url} size={16} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-medium text-white truncate">{link.name || linkHost(link.url)}</span>
          <span className="block text-[11px] text-neutral-500 truncate">{linkHost(link.url)}</span>
        </span>
        <ExternalLink size={14} className="shrink-0 text-neutral-600 group-hover:text-neutral-300 transition" />
      </a>
      <div className="flex items-center pr-1 shrink-0">
        <button
          type="button"
          onClick={() => setEditing(true)}
          title="Rename or change the address"
          aria-label={`Edit ${link.name || 'link'}`}
          className="h-8 w-8 flex items-center justify-center rounded-lg text-neutral-500 hover:text-white hover:bg-neutral-900 transition"
        >
          <Pencil size={13} />
        </button>
        <button
          type="button"
          onClick={onRemove}
          title={removeLabel}
          aria-label={`Remove ${link.name || 'link'}`}
          className="h-8 w-8 flex items-center justify-center rounded-lg text-neutral-500 hover:text-red-300 hover:bg-red-500/10 transition"
        >
          <X size={14} />
        </button>
      </div>
    </div>
  );
}

/** Compact clickable link (feed cards, capture draft). */
export function LinkChip({ link, onRemove }) {
  return (
    <span className="inline-flex items-center max-w-full h-8 rounded-lg bg-neutral-900 border border-neutral-800 hover:border-neutral-700 transition">
      <a
        href={link.url}
        target="_blank"
        rel="noopener noreferrer"
        onClick={stop}
        title={link.url}
        className={`inline-flex items-center gap-2 min-w-0 h-full pl-2.5 ${onRemove ? 'pr-1.5' : 'pr-3'} text-xs font-medium text-neutral-200 hover:text-white`}
      >
        <LinkFavicon url={link.url} size={14} />
        <span className="truncate max-w-[200px]">{link.name || linkHost(link.url)}</span>
      </a>
      {onRemove && (
        <button
          type="button"
          onClick={(e) => { stop(e); onRemove(); }}
          aria-label={`Remove ${link.name || 'link'}`}
          className="h-full px-1.5 mr-0.5 text-neutral-500 hover:text-white"
        >
          <X size={13} />
        </button>
      )}
    </span>
  );
}

/** Modal used by the Vault to add or edit a link. */
export function LinkDialog({ open, title, initial, submitLabel, onSubmit, onClose }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-[140] bg-black/85 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="link-dialog-title"
        className="w-full sm:max-w-md bg-neutral-950 border border-neutral-800 rounded-t-2xl sm:rounded-2xl shadow-2xl p-5 flex flex-col gap-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]"
        onClick={stop}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 id="link-dialog-title" className="font-bold text-white text-base">{title}</h3>
            <p className="text-xs text-neutral-500 mt-1">Opens in your browser. Leave the name empty to use the site's name.</p>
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
        <LinkForm initial={initial} submitLabel={submitLabel} onSubmit={onSubmit} onCancel={onClose} />
      </div>
    </div>
  );
}
