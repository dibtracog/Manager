import React from 'react';
import {
  Download,
  Video,
  Eye,
  List,
  FileText,
  Volume2,
  Link,
  CloudDownload
} from 'lucide-react';
import { ConfirmDeleteButton } from './ConfirmDeleteButton.jsx';
import { CloudFilePlaceholder } from './CloudFilePlaceholder.jsx';
import { AudioPlayer } from './AudioPlayer.jsx';

// Unified Vault Asset Card (Grid View)
export function VaultAssetCard({ item, onPreview, onDelete, onLinkToTask, onJumpToTask }) {
  const isDoc = item.category === 'document';
  const isAudio = item.category === 'audio';
  const isImg = item.category === 'image';
  const isVid = item.category === 'video';

  return (
    <div className="bg-black border border-neutral-800 hover:border-neutral-700 rounded-xl overflow-hidden flex flex-col justify-between transition group shadow-sm hover:shadow-md">
      
      {/* Media / Visual Preview Header */}
      <div className="relative bg-neutral-950 border-b border-neutral-800/80">
        {!item.url && (isImg || isAudio) ? (
          <CloudFilePlaceholder name={item.name} onOpen={onPreview} className="h-36 w-full rounded-none border-0" />
        ) : isImg ? (
          <div className="h-36 overflow-hidden cursor-pointer relative" onClick={onPreview}>
            <img src={item.url} alt={item.name} className="w-full h-full object-cover group-hover:scale-105 transition duration-300" />
            <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center text-xs font-semibold text-white transition">
              Preview
            </div>
          </div>
        ) : isVid ? (
          <div className="h-36 flex flex-col items-center justify-center p-3 cursor-pointer bg-neutral-900/40" onClick={onPreview}>
            <Video size={32} className="text-neutral-400 group-hover:text-white transition mb-1" />
            <span className="text-[11px] text-neutral-400 font-mono">Video Link / File</span>
          </div>
        ) : isAudio ? (
          <div className="p-3.5 flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[10px] uppercase font-bold tracking-wider text-neutral-400 flex items-center gap-1">
                <Volume2 size={12} />
                <span>Voice Memo</span>
              </span>
              {item.duration > 0 && (
                <span className="text-[10px] font-mono text-neutral-400 bg-neutral-900 px-1.5 py-0.5 rounded">
                  {item.duration}s
                </span>
              )}
            </div>
            <AudioPlayer src={item.url} name={item.name || 'Voice memo'} duration={item.duration} className="mt-1 !p-2" />
          </div>
        ) : (
          <div className="h-32 flex flex-col items-center justify-center p-4 cursor-pointer bg-neutral-900/30" onClick={onPreview}>
            <FileText size={32} className="text-neutral-400 group-hover:text-white transition mb-1" />
            <span className="text-[11px] font-medium text-neutral-400 font-mono">{item.size || 'Document'}</span>
          </div>
        )}
      </div>

      {/* Card Info & Details */}
      <div className="p-3.5 flex flex-col gap-2.5 flex-1">
        <div className="min-w-0">
          <div 
            onClick={onPreview}
            className="text-xs font-bold text-white truncate cursor-pointer hover:underline" 
            title={item.name}
          >
            {item.name || 'Untitled Asset'}
          </div>
          <div className="text-[10px] text-neutral-500 mt-0.5 flex items-center gap-1.5">
            <span className="capitalize">{item.category}</span>
            {item.size && <span>• {item.size}</span>}
          </div>
        </div>

        {/* Linked Tasks Badges */}
        <div className="flex flex-wrap gap-1 mt-auto pt-1">
          {item.linkedTasks && item.linkedTasks.length > 0 ? (
            item.linkedTasks.map(t => (
              <button
                key={t.id}
                onClick={() => onJumpToTask(t.id)}
                className="text-[10px] bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white px-2 py-0.5 rounded border border-neutral-800 flex items-center gap-1 transition max-w-full truncate"
                title={`Linked to task "${t.title}". Click to open in Workstation.`}
              >
                <Link size={9} className="shrink-0 text-neutral-400" />
                <span className="truncate">{t.title}</span>
              </button>
            ))
          ) : (
            <span className="text-[10px] bg-amber-500/10 text-amber-300/90 px-2 py-0.5 rounded border border-amber-500/20 font-medium">
              Unlinked (Vault only)
            </span>
          )}
        </div>
      </div>

      {/* Card Footer Actions */}
      <div className="px-3.5 py-2.5 bg-neutral-950/60 border-t border-neutral-800/80 flex items-center justify-between text-xs">
        <div className="flex items-center gap-1">
          <button
            onClick={onPreview}
            className="p-1.5 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white transition"
            title="Preview in Floating Studio"
          >
            <Eye size={12} />
          </button>
          {item.url && (
            <a
              href={item.url}
              download={item.name || 'vault-asset'}
              className="p-1.5 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white transition flex items-center"
              title="Download file"
            >
              <Download size={12} />
            </a>
          )}
          <button
            onClick={onLinkToTask}
            className="p-1.5 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white transition flex items-center gap-1 text-[11px]"
            title="Link this asset to an active task"
          >
            <Link size={12} />
            <span className="hidden sm:inline">Link</span>
          </button>
        </div>

        <ConfirmDeleteButton
          onConfirm={onDelete}
          title="Delete permanently from Vault"
          confirmTitle="Click tick to confirm deletion"
          className="p-1.5 rounded-lg bg-neutral-900 hover:bg-red-500/20 text-neutral-500 hover:text-red-400 transition"
          confirmClassName="p-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white transition animate-pulse shadow-md shadow-red-950"
          iconSize={12}
        />
      </div>

    </div>
  );
}

// Unified Vault Asset Row (List View)
export function VaultAssetRow({ item, onPreview, onDelete, onLinkToTask, onJumpToTask }) {
  const isDoc = item.category === 'document';
  const isAudio = item.category === 'audio';
  const isImg = item.category === 'image';
  const isVid = item.category === 'video';

  return (
    <div className="p-3 bg-black border border-neutral-800 hover:border-neutral-700 rounded-xl flex items-center justify-between gap-3 text-xs transition">
      
      {/* Icon & Title */}
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <div 
          onClick={onPreview}
          className="w-10 h-10 rounded-lg bg-neutral-950 border border-neutral-800 flex items-center justify-center shrink-0 cursor-pointer hover:border-neutral-600 transition overflow-hidden"
        >
          {isImg && item.url ? (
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
            {item.name || 'Untitled Asset'}
          </div>
          <div className="text-[11px] text-neutral-500 flex items-center gap-2 mt-0.5">
            <span className="capitalize">{item.category}</span>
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
        ) : (
          <span className="text-[10px] bg-amber-500/10 text-amber-300/90 px-2 py-0.5 rounded border border-amber-500/20 font-medium">
            Unlinked
          </span>
        )}
      </div>

      {/* Row Actions */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          onClick={onPreview}
          className="p-1.5 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white transition"
          title="Preview in Studio"
        >
          <Eye size={13} />
        </button>
        {item.url && (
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
