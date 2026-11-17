import React from 'react';
import {
  Download,
  Video,
  Eye,
  List,
  FileText,
  Volume2,
  Link,
  CloudDownload,
  ExternalLink,
  Pencil
} from 'lucide-react';
import { ConfirmDeleteButton } from './ConfirmDeleteButton.jsx';
import { CloudFilePlaceholder } from './CloudFilePlaceholder.jsx';
import { AudioPlayer } from './AudioPlayer.jsx';
import { LinkFavicon } from './Links.jsx';
import { linkHost } from '../lib/links.js';

const youTubeId = (url) => (String(url || '').match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|shorts\/|watch\?v=|watch\?.+&v=))([\w-]{11})/) || [])[1] || null;

const iconBtn = 'h-8 w-8 flex items-center justify-center rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-900 transition';

// Unified Vault Asset Card (Grid View): every card has the same preview height
export function VaultAssetCard({ item, onPreview, onDelete, onLinkToTask, onJumpToTask, onEdit }) {
  const isAudio = item.category === 'audio';
  const isImg = item.category === 'image';
  const isVid = item.category === 'video';
  const isLink = item.category === 'link';
  const ytId = isVid || isLink ? youTubeId(item.url) : null;
  const linked = item.linkedTasks || [];

  return (
    <div className="bg-neutral-950 border border-neutral-800 hover:border-neutral-700 rounded-2xl overflow-hidden flex flex-col transition group">

      {/* Preview (fixed 4:3 so the grid lines up) */}
      <div className="relative aspect-[4/3] bg-neutral-900/50 border-b border-neutral-800/80">
        {isLink ? (
          <a
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Open ${item.name || 'link'} in the browser`}
            className="absolute inset-0 flex flex-col items-center justify-center gap-2 overflow-hidden text-neutral-400 hover:text-white transition"
          >
            {ytId ? (
              <>
                <img src={`https://i.ytimg.com/vi/${ytId}/mqdefault.jpg`} alt="" loading="lazy" className="absolute inset-0 w-full h-full object-cover opacity-80 group-hover:opacity-100 transition" />
                <span className="relative h-10 w-10 rounded-full bg-black/70 border border-white/20 flex items-center justify-center text-white"><ExternalLink size={16} /></span>
              </>
            ) : (
              <>
                <span className="h-12 w-12 rounded-2xl bg-neutral-950 border border-neutral-800 flex items-center justify-center shadow-sm">
                  <LinkFavicon url={item.url} size={24} />
                </span>
                <span className="max-w-[85%] truncate text-[11px] text-neutral-500">{linkHost(item.url)}</span>
              </>
            )}
          </a>
        ) : !item.url && (isImg || isAudio) ? (
          <CloudFilePlaceholder name={item.name} onOpen={onPreview} className="absolute inset-0 w-full h-full rounded-none border-0" />
        ) : isImg ? (
          <button type="button" onClick={onPreview} aria-label={`Open ${item.name || 'image'}`} className="absolute inset-0 overflow-hidden">
            <img src={item.url} alt="" loading="lazy" className="w-full h-full object-cover group-hover:scale-[1.03] transition duration-300" />
          </button>
        ) : isAudio ? (
          <div className="absolute inset-0 flex flex-col justify-between p-2.5">
            <div className="flex-1 flex items-center justify-center text-neutral-600">
              <Volume2 size={28} />
            </div>
            <AudioPlayer src={item.url} name={item.name || 'Voice memo'} duration={item.duration} className="!p-1.5 !gap-1.5 !bg-black/60" />
          </div>
        ) : (
          <button type="button" onClick={onPreview} aria-label={`Open ${item.name || 'file'}`} className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 text-neutral-500 hover:text-white transition overflow-hidden">
            {ytId ? (
              <>
                <img src={`https://i.ytimg.com/vi/${ytId}/mqdefault.jpg`} alt="" loading="lazy" className="absolute inset-0 w-full h-full object-cover opacity-80 group-hover:opacity-100 transition" />
                <span className="relative h-10 w-10 rounded-full bg-black/70 border border-white/20 flex items-center justify-center text-white"><Video size={16} /></span>
              </>
            ) : isVid ? (
              <Video size={28} />
            ) : (
              <>
                <FileText size={28} />
                <span className="text-[11px] uppercase tracking-wider text-neutral-600">{(item.name?.match(/\.(\w{2,5})$/)?.[1] || 'file')}</span>
              </>
            )}
          </button>
        )}
      </div>

      {/* Name + where it's used */}
      <div className="p-3 flex flex-col gap-2 flex-1 min-w-0">
        <button
          type="button"
          onClick={onPreview}
          className="text-left text-[13px] font-medium text-white truncate hover:underline"
          title={item.name}
        >
          {item.name || (isLink ? linkHost(item.url) : 'Untitled file')}
        </button>

        <div className="mt-auto flex items-center gap-1 min-w-0">
          {linked.length > 0 ? (
            <>
              <button
                onClick={() => onJumpToTask(linked[0].id)}
                className="min-w-0 text-[11px] text-neutral-400 hover:text-white flex items-center gap-1 transition"
                title={`Used in "${linked[0].title}". Open it in the Workstation.`}
              >
                <Link size={10} className="shrink-0" />
                <span className="truncate">{linked[0].title}</span>
              </button>
              {linked.length > 1 && (
                <span className="shrink-0 text-[11px] text-neutral-600" title={linked.slice(1).map(t => t.title).join(', ')}>+{linked.length - 1}</span>
              )}
            </>
          ) : isLink ? (
            <span className="text-[11px] text-neutral-500">Saved link</span>
          ) : (
            <span className="text-[11px] text-amber-300/80">Not in any task</span>
          )}
        </div>
      </div>

      {/* Actions */}
      <div className="px-1.5 pb-1.5 flex items-center justify-between">
        <div className="flex items-center">
          {isLink ? (
            <>
              <a href={item.url} target="_blank" rel="noopener noreferrer" className={iconBtn} title="Open in the browser" aria-label="Open in the browser">
                <ExternalLink size={14} />
              </a>
              {onEdit && (
                <button onClick={onEdit} className={iconBtn} title="Rename or change the address" aria-label="Edit link">
                  <Pencil size={13} />
                </button>
              )}
            </>
          ) : (
            <>
              <button onClick={onPreview} className={iconBtn} title="Open" aria-label="Open">
                <Eye size={14} />
              </button>
              {item.url && (
                <a href={item.url} download={item.name || 'vault-file'} className={iconBtn} title="Download" aria-label="Download">
                  <Download size={14} />
                </a>
              )}
            </>
          )}
          <button onClick={onLinkToTask} className={iconBtn} title="Attach to a task" aria-label="Attach to a task">
            <Link size={14} />
          </button>
        </div>

        <ConfirmDeleteButton
          onConfirm={onDelete}
          title={isLink ? 'Delete this link from the Vault and every task' : 'Delete permanently from the Vault'}
          confirmTitle="Tap the tick to delete for good"
          className="h-8 w-8 flex items-center justify-center rounded-lg text-neutral-600 hover:text-red-400 hover:bg-red-500/10 transition"
          confirmClassName="h-8 w-8 flex items-center justify-center rounded-lg bg-red-600 text-white transition"
          iconSize={14}
        />
      </div>

    </div>
  );
}
// Unified Vault Asset Row (List View)
export function VaultAssetRow({ item, onPreview, onDelete, onLinkToTask, onJumpToTask, onEdit }) {
  const isAudio = item.category === 'audio';
  const isImg = item.category === 'image';
  const isVid = item.category === 'video';
  const isLink = item.category === 'link';

  return (
    <div className="p-2.5 pr-2 bg-neutral-950 border border-neutral-800 hover:border-neutral-700 rounded-xl flex items-center justify-between gap-3 text-xs transition">
      
      {/* Icon & Title */}
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <div 
          onClick={onPreview}
          className="w-10 h-10 rounded-lg bg-neutral-950 border border-neutral-800 flex items-center justify-center shrink-0 cursor-pointer hover:border-neutral-600 transition overflow-hidden"
        >
          {isLink ? (
            <LinkFavicon url={item.url} size={18} />
          ) : isImg && item.url ? (
            <img src={item.url} alt="" loading="lazy" className="w-full h-full object-cover" />
          ) : isImg ? (
            <CloudDownload size={16} className="text-neutral-500" />
          ) : isAudio ? (
            <Volume2 size={16} className="text-neutral-400" />
          ) : isVid ? (
            <Video size={16} className="text-neutral-400" />
          ) : (
            <FileText size={16} className="text-neutral-400" />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div 
            onClick={onPreview}
            className="font-semibold text-white truncate cursor-pointer hover:underline"
          >
            {item.name || (isLink ? linkHost(item.url) : 'Untitled Asset')}
          </div>
          <div className="text-[11px] text-neutral-500 flex items-center gap-2 mt-0.5 min-w-0">
            <span className={isLink ? 'truncate' : 'capitalize'}>{isLink ? linkHost(item.url) : item.category}</span>
            {item.size && <span>• {item.size}</span>}
            {item.duration > 0 && <span>• {item.duration}s</span>}
          </div>
        </div>
      </div>

      {/* Linked Task badge */}
      <div className="hidden md:flex items-center gap-1 shrink-0 max-w-[200px] truncate">
        {item.linkedTasks && item.linkedTasks.length > 0 ? (
          item.linkedTasks.map(t => (
            <button
              key={t.id}
              onClick={() => onJumpToTask(t.id)}
              className="text-[10px] bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white px-2 py-0.5 rounded border border-neutral-800 flex items-center gap-1 transition truncate"
            >
              <Link size={9} />
              <span className="truncate">{t.title}</span>
            </button>
          ))
        ) : isLink ? (
          <span className="text-[10px] text-neutral-500 px-2 py-0.5">Saved link</span>
        ) : (
          <span className="text-[10px] bg-amber-500/10 text-amber-300/90 px-2 py-0.5 rounded border border-amber-500/20 font-medium">
            Not in any task
          </span>
        )}
      </div>

      {/* Row Actions */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          onClick={onPreview}
          className="p-1.5 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white transition"
          title={isLink ? 'Open in the browser' : 'Preview in Studio'}
        >
          {isLink ? <ExternalLink size={13} /> : <Eye size={13} />}
        </button>
        {isLink && onEdit && (
          <button
            onClick={onEdit}
            className="p-1.5 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white transition"
            title="Rename or change the address"
            aria-label="Edit link"
          >
            <Pencil size={13} />
          </button>
        )}
        {item.url && !isLink && (
          <a
            href={item.url}
            download={item.name || 'vault-asset'}
            className="p-1.5 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white transition"
            title="Download file"
          >
            <Download size={13} />
          </a>
        )}
        <button
          onClick={onLinkToTask}
          className="px-2 py-1 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white transition flex items-center gap-1 text-[11px]"
          title="Link to Task"
        >
          <Link size={11} />
          <span className="hidden sm:inline">Link</span>
        </button>
        <ConfirmDeleteButton
          onConfirm={onDelete}
          title="Delete from Vault"
          confirmTitle="Click tick to confirm deletion"
          className="p-1.5 rounded-lg bg-neutral-900 hover:bg-red-500/20 text-neutral-500 hover:text-red-400 transition"
          confirmClassName="p-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white transition animate-pulse shadow-md shadow-red-950"
          iconSize={13}
        />
      </div>

    </div>
  );
}
