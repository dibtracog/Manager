import React, { useState, useRef, useEffect } from 'react';
import {
  Paperclip,
  Download,
  X,
  Maximize2,
  Minimize2,
  Move,
  GripVertical,
  ExternalLink,
  Volume2
} from 'lucide-react';
import { dataUrlToBlobUrl } from '../lib/media.js';

// Desktop-Grade Dynamic Floating Studio Window (Movable, Resizable, Fullscreen, Native Blob URL for large PDFs)
export function FloatingStudioWindow({ item, onClose }) {
  const [pos, setPos] = useState({ x: 80, y: 50 });
  const [size, setSize] = useState({ width: 880, height: 600 });
  const [isMaximized, setIsMaximized] = useState(false);
  const [blobUrl, setBlobUrl] = useState(null);
  const [isInteracting, setIsInteracting] = useState(null); // 'drag' | 'resize' | null
  const rafRef = useRef(null);

  useEffect(() => {
    if (item?.url) {
      const safeUrl = dataUrlToBlobUrl(item.url);
      setBlobUrl(safeUrl);
      return () => {
        // Only revoke URLs created here. Stored media already uses shared blob:
        // URLs owned by db.js, and revoking those would break them app-wide.
        if (safeUrl && safeUrl !== item.url && safeUrl.startsWith('blob:')) {
          URL.revokeObjectURL(safeUrl);
        }
      };
    }
  }, [item?.url]);

  // Center window on initial appearance
  useEffect(() => {
    const defaultW = Math.min(920, window.innerWidth - 60);
    const defaultH = Math.min(680, window.innerHeight - 80);
    setSize({ width: defaultW, height: defaultH });
    setPos({
      x: Math.max(20, Math.floor((window.innerWidth - defaultW) / 2)),
      y: Math.max(30, Math.floor((window.innerHeight - defaultH) / 2))
    });
  }, []);

  // Draggable Titlebar (with requestAnimationFrame and pointer event isolation)
  const handleMouseDownDrag = (e) => {
    if (isMaximized) return;
    if (e.target.closest('button') || e.target.closest('a')) return;
    e.preventDefault();
    setIsInteracting('drag');

    const startX = e.clientX;
    const startY = e.clientY;
    const startPosX = pos.x;
    const startPosY = pos.y;

    const handleMouseMove = (moveEvent) => {
      const dx = moveEvent.clientX - startX;
      const dy = moveEvent.clientY - startY;
      const nextX = Math.max(10, Math.min(window.innerWidth - 120, startPosX + dx));
      const nextY = Math.max(10, Math.min(window.innerHeight - 80, startPosY + dy));
      
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(() => {
        setPos({ x: nextX, y: nextY });
      });
    };

    const handleMouseUp = () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      setIsInteracting(null);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };

    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    window.addEventListener('mouseup', handleMouseUp);
  };

  // Resizable Corner & Edges (Fluid 60fps with requestAnimationFrame and iframe pointer shields)
  const handleMouseDownResize = (e, direction = 'both') => {
    if (isMaximized) return;
    e.preventDefault();
    e.stopPropagation();
    setIsInteracting('resize');

    const startX = e.clientX;
    const startY = e.clientY;
    const startW = size.width;
    const startH = size.height;

    const handleMouseMove = (moveEvent) => {
      const dx = moveEvent.clientX - startX;
      const dy = moveEvent.clientY - startY;
      
      const nextW = (direction === 'vertical') 
        ? startW 
        : Math.max(380, Math.min(window.innerWidth - pos.x - 20, startW + dx));
      const nextH = (direction === 'horizontal') 
        ? startH 
        : Math.max(260, Math.min(window.innerHeight - pos.y - 20, startH + dy));

      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(() => {
        setSize({ width: nextW, height: nextH });
      });
    };

    const handleMouseUp = () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      setIsInteracting(null);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };

    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    window.addEventListener('mouseup', handleMouseUp);
  };

  if (!item) return null;

  const activeUrl = blobUrl || item.url;
  const isPdf = item.name?.toLowerCase().endsWith('.pdf') || item.type?.includes('pdf');
  const isSvg = item.name?.toLowerCase().endsWith('.svg') || item.type?.includes('svg');
  const isImage = isSvg || item.type?.includes('image') || /\.(png|jpe?g|webp|gif)$/i.test(item.name || '');
  const isVideo = item.type?.includes('video') || /\.(mp4|webm|mov)$/i.test(item.name || '') || item.isVideo;
  const isAudio = item.type?.includes('audio') || /\.(mp3|wav|ogg|m4a|weba)$/i.test(item.name || '') || item.isAudio;

  return (
    <>
      {/* Fullscreen Transparent Shield during Drag / Resize so iframes/PDFs cannot intercept mouse events */}
      {isInteracting && (
        <div 
          className={`fixed inset-0 z-[60] select-none ${
            isInteracting === 'drag' ? 'cursor-move' : 'cursor-se-resize'
          }`} 
        />
      )}

      <div 
        className={`fixed z-50 flex flex-col bg-neutral-950 border border-neutral-700/80 rounded-2xl shadow-2xl overflow-hidden backdrop-blur-xl ${
          isMaximized ? 'inset-3 w-auto h-auto' : ''
        }`}
        style={!isMaximized ? { left: `${pos.x}px`, top: `${pos.y}px`, width: `${size.width}px`, height: `${size.height}px` } : {}}
      >
        {/* Dynamic Draggable Header */}
        <div 
          onMouseDown={handleMouseDownDrag}
          className="flex items-center justify-between px-4 py-3 bg-neutral-900 border-b border-neutral-800 cursor-move select-none shrink-0"
        >
          <div className="flex items-center gap-2.5 min-w-0 pr-3">
            <Move size={14} className="text-neutral-500 shrink-0" />
            <Paperclip size={15} className="text-neutral-400 shrink-0" />
            <span className="font-bold text-xs sm:text-sm text-white truncate max-w-xs sm:max-w-md">
              {item.name || 'Document Studio'}
            </span>
            {item.size && (
              <span className="text-[10px] bg-neutral-800 text-neutral-400 px-2 py-0.5 rounded font-mono shrink-0 hidden sm:inline">
                {item.size}
              </span>
            )}
          </div>

          {/* Window Controls */}
          <div className="flex items-center gap-1.5 shrink-0">
            {activeUrl && (
              <button
                onClick={() => window.open(activeUrl, '_blank')}
                title="Open in Native Browser Tab"
                className="p-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white transition flex items-center gap-1 text-xs"
              >
                <ExternalLink size={13} />
                <span className="hidden md:inline text-[11px]">New Tab</span>
              </button>
            )}

            {activeUrl && (
              <a
                href={activeUrl}
                download={item.name || 'download'}
                title="Download File"
                className="p-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white transition flex items-center gap-1 text-xs"
              >
                <Download size={13} />
              </a>
            )}

            <button
              onClick={() => setIsMaximized(!isMaximized)}
              title={isMaximized ? "Restore Window" : "Maximize Window"}
              className="p-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white transition"
            >
              {isMaximized ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
            </button>

            <button
              onClick={onClose}
              title="Close Window"
              className="p-1.5 rounded-lg bg-neutral-800 hover:bg-red-500/20 text-neutral-400 hover:text-red-400 transition"
            >
              <X size={14} />
            </button>
          </div>
        </div>

        {/* Window Content Canvas - Protected with pointer-events-none during dragging or resizing */}
        <div className={`flex-1 bg-black p-3 overflow-hidden flex items-center justify-center relative ${
          isInteracting ? 'pointer-events-none select-none' : ''
        }`}>
          {isPdf ? (
            <object 
              data={activeUrl} 
              type="application/pdf" 
              className="w-full h-full rounded-xl bg-neutral-900 border border-neutral-800"
            >
              <iframe 
                src={activeUrl} 
                title={item.name} 
                className="w-full h-full rounded-xl border-0 bg-neutral-900" 
              />
              <div className="text-center p-6 text-neutral-400 text-xs">
                <p>Previewing large PDF document.</p>
                <a 
                  href={activeUrl} 
                  target="_blank" 
                  rel="noreferrer" 
                  className="mt-2 inline-flex items-center gap-1 text-white underline font-semibold"
                >
                  <ExternalLink size={12} /> Open in browser tab
                </a>
              </div>
            </object>
          ) : isImage ? (
            <div className="w-full h-full flex items-center justify-center overflow-auto p-2">
              <img 
                src={activeUrl} 
                alt={item.name} 
                className="max-w-full max-h-full object-contain rounded-lg shadow-2xl" 
              />
            </div>
          ) : isVideo ? (
            <div className="w-full h-full flex items-center justify-center p-2">
              <video 
                controls 
                src={activeUrl} 
                className="max-w-full max-h-full rounded-xl border border-neutral-800 shadow-2xl" 
              />
            </div>
          ) : isAudio ? (
            <div className="flex flex-col items-center justify-center gap-4 p-8 text-center">
              <Volume2 size={48} className="text-white" />
              <h4 className="text-base font-bold text-white">{item.name || 'Audio Memo'}</h4>
              <audio controls src={activeUrl} className="w-full max-w-md h-10" />
            </div>
          ) : (
            <iframe 
              src={activeUrl} 
              title={item.name} 
              className="w-full h-full rounded-xl border border-neutral-800 bg-neutral-950" 
            />
          )}
        </div>

        {/* Resizing Edge & Corner Handles */}
        {!isMaximized && (
          <>
            {/* Right Edge Handle */}
            <div 
              onMouseDown={(e) => handleMouseDownResize(e, 'horizontal')}
              className="absolute top-12 bottom-6 right-0 w-2 cursor-e-resize hover:bg-white/20 transition select-none"
              title="Drag right to resize"
            />
            {/* Bottom Edge Handle */}
            <div 
              onMouseDown={(e) => handleMouseDownResize(e, 'vertical')}
              className="absolute bottom-0 left-4 right-6 h-2 cursor-s-resize hover:bg-white/20 transition select-none"
              title="Drag bottom to resize"
            />
            {/* Corner Handle */}
            <div 
              onMouseDown={(e) => handleMouseDownResize(e, 'both')}
              className="absolute bottom-1 right-1 p-2 text-neutral-500 hover:text-white cursor-se-resize select-none transition group"
              title="Drag corner to resize window"
            >
              <GripVertical size={16} className="rotate-45 group-hover:scale-110 transition-transform" />
            </div>
          </>
        )}
      </div>
    </>
  );
}
