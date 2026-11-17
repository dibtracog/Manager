import React, { useState, useRef, useEffect, useMemo } from 'react';
import { 
  Plus, 
  Mic, 
  Square,
  Paperclip, 
  Image as ImageIcon, 
  ArrowDown, 
  CheckCircle2, 
  Settings, 
  Download, 
  Upload, 
  Trash2,
  Check,
  Search,
  Hash,
  X,
  Play,
  Pause,
  Video,
  ListPlus,
  Eye,
  PanelRightClose,
  PanelRightOpen,
  Maximize2,
  Minimize2,
  Move,
  GripVertical,
  ExternalLink,
  Link2Off,
  Pencil,
  Bold,
  Italic,
  Heading1,
  Heading2,
  List,
  ListOrdered,
  CheckSquare,
  Quote,
  Code,
  FileText,
  Volume2,
  Minus,
  Link,
  Filter,
  HardDrive,
  LayoutGrid,
  ListFilter,
  Cloud,
  CloudOff,
  RefreshCw,
  LogOut,
  User as UserIcon
} from 'lucide-react';
import { 
  getAllTasksFromDB, 
  saveTaskToDB, 
  deleteTaskFromDB, 
  clearAllTasksInDB,
  getAllVaultAssetsFromDB,
  saveVaultAssetToDB,
  deleteVaultAssetFromDB
} from './db.js';
import { calculateRelevanceScore, calculateTopFocusCount } from './formula.js';
import { 
  isSupabaseConfigured, 
  signInWithGoogle, 
  signOut,
  onAuthStateChange,
  rememberProviderToken,
  isDriveTokenUsable,
  onDriveTokenChange
} from './lib/supabase.js';
import { 
  syncAllData, 
  subscribeToCloudChanges, 
  syncSingleTaskUpsert, 
  syncSingleTaskDelete, 
  syncSingleVaultUpsert,
  syncSingleVaultDelete,
  cancelPendingDeletes
} from './lib/sync.js';
import { GoogleIcon } from './components/GoogleIcon.jsx';

// Asynchronously read multiple desktop files as base64 DataURLs (supports Ctrl+LMB multi-select)
const readFilesAsDataURLs = async (fileList) => {
  const files = Array.from(fileList || []);
  return Promise.all(
    files.map(file => {
      return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = (ev) => {
          resolve({
            id: 'asset-' + Date.now().toString() + '-' + Math.random().toString(36).substring(2, 9),
            name: file.name,
            size: (file.size / 1024).toFixed(1) + ' KB',
            type: file.type || (file.name.endsWith('.pdf') ? 'application/pdf' : file.name.endsWith('.svg') ? 'image/svg+xml' : 'text/plain'),
            url: ev.target.result,
            createdAt: Date.now()
          });
        };
        reader.readAsDataURL(file);
      });
    })
  );
};

// Convert Base64 DataURL to memory-safe Blob Object URL (fixes large PDF Chrome 2MB URL length limit)
export function dataUrlToBlobUrl(dataUrl) {
  if (!dataUrl || typeof dataUrl !== 'string') return dataUrl;
  if (!dataUrl.startsWith('data:')) return dataUrl;
  try {
    const parts = dataUrl.split(',');
    const mimeMatch = parts[0].match(/:(.*?);/);
    const mime = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
    const bstr = atob(parts[1]);
    let n = bstr.length;
    const u8arr = new Uint8Array(n);
    while (n--) {
      u8arr[n] = bstr.charCodeAt(n);
    }
    const blob = new Blob([u8arr], { type: mime });
    return URL.createObjectURL(blob);
  } catch (err) {
    console.error('Failed to convert dataURL to blobURL', err);
    return dataUrl;
  }
}

// Inline Markdown formatter for text elements
function formatInlineMarkdown(text) {
  if (!text) return text;
  const parts = [];
  let remaining = text;
  let key = 0;

  while (remaining) {
    const codeMatch = remaining.match(/^`([^`]+)`/);
    if (codeMatch) {
      parts.push(<code key={key++} className="bg-neutral-900 text-neutral-200 px-1.5 py-0.5 rounded font-mono text-xs border border-neutral-800">{codeMatch[1]}</code>);
      remaining = remaining.substring(codeMatch[0].length);
      continue;
    }
    const boldMatch = remaining.match(/^\*\*([^*]+)\*\*/);
    if (boldMatch) {
      parts.push(<strong key={key++} className="text-white font-bold">{boldMatch[1]}</strong>);
      remaining = remaining.substring(boldMatch[0].length);
      continue;
    }
    const italicMatch = remaining.match(/^\*([^*]+)\*/);
    if (italicMatch) {
      parts.push(<em key={key++} className="text-neutral-300 italic">{italicMatch[1]}</em>);
      remaining = remaining.substring(italicMatch[0].length);
      continue;
    }
    const strikeMatch = remaining.match(/^~~([^~]+)~~/);
    if (strikeMatch) {
      parts.push(<del key={key++} className="line-through text-neutral-500">{strikeMatch[1]}</del>);
      remaining = remaining.substring(strikeMatch[0].length);
      continue;
    }

    const nextSpecial = remaining.search(/[`*_~]/);
    if (nextSpecial === -1) {
      parts.push(remaining);
      break;
    } else if (nextSpecial === 0) {
      parts.push(remaining[0]);
      remaining = remaining.substring(1);
    } else {
      parts.push(remaining.substring(0, nextSpecial));
      remaining = remaining.substring(nextSpecial);
    }
  }
  return parts;
}

// Obsidian-Grade Live Preview Scratchpad (Updates in real time; active line shows raw markdown; inactive lines show styled preview; NO horizontal rules under headings)
function ObsidianLiveEditor({ value, onChange }) {
  const [activeLineIndex, setActiveLineIndex] = useState(null);
  const [isFullSourceMode, setIsFullSourceMode] = useState(false);
  const lineInputRefs = useRef({});
  const rawTextareaRef = useRef(null);

  const lines = useMemo(() => {
    const val = value || '';
    const splitLines = val.split('\n');
    return splitLines.length > 0 ? splitLines : [''];
  }, [value]);

  const words = (value || '').trim() ? (value || '').trim().split(/\s+/).length : 0;
  const chars = (value || '').length;

  // Auto-focus input when activeLineIndex changes
  useEffect(() => {
    if (activeLineIndex !== null && lineInputRefs.current[activeLineIndex]) {
      const el = lineInputRefs.current[activeLineIndex];
      el.focus();
    }
  }, [activeLineIndex]);

  const updateLine = (index, newText) => {
    const newLines = [...lines];
    newLines[index] = newText;
    onChange(newLines.join('\n'));
  };

  const toggleCheckbox = (index) => {
    const line = lines[index];
    if (!line) return;
    let updatedLine = line;
    if (/^\s*-\s*\[ \]/.test(line)) {
      updatedLine = line.replace(/(\s*-\s*\[) \]/, '$1x]');
    } else if (/^\s*-\s*\[[xX]\]/.test(line)) {
      updatedLine = line.replace(/(\s*-\s*\[)[xX]\]/, '$1 ]');
    }
    updateLine(index, updatedLine);
  };

  const handleLineKeyDown = (e, index) => {
    const input = e.target;
    const val = input.value;
    const start = input.selectionStart;

    // Smart Enter list & checklist continuation
    if (e.key === 'Enter') {
      e.preventDefault();
      const currentLine = val;
      const leftPart = currentLine.substring(0, start);
      const rightPart = currentLine.substring(start);

      let nextPrefix = '';
      const checkMatch = leftPart.match(/^(\s*)-\s*\[([ xX])\]\s*(.*)$/);
      if (checkMatch) {
        const indent = checkMatch[1] || '';
        const content = checkMatch[3];
        if (!content.trim() && !rightPart.trim()) {
          // Empty checkbox on Enter -> clear checkbox prefix
          updateLine(index, '');
          return;
        }
        nextPrefix = `${indent}- [ ] `;
      } else {
        const bulletMatch = leftPart.match(/^(\s*)[-*]\s+(.*)$/);
        if (bulletMatch) {
          const indent = bulletMatch[1] || '';
          const content = bulletMatch[2];
          if (!content.trim() && !rightPart.trim()) {
            updateLine(index, '');
            return;
          }
          nextPrefix = `${indent}- `;
        } else {
          const numMatch = leftPart.match(/^(\s*)(\d+)\.\s+(.*)$/);
          if (numMatch) {
            const indent = numMatch[1] || '';
            const num = parseInt(numMatch[2], 10);
            const content = numMatch[3];
            if (!content.trim() && !rightPart.trim()) {
              updateLine(index, '');
              return;
            }
            nextPrefix = `${indent}${num + 1}. `;
          } else {
            const quoteMatch = leftPart.match(/^(\s*)>\s+(.*)$/);
            if (quoteMatch) {
              const indent = quoteMatch[1] || '';
              const content = quoteMatch[2];
              if (!content.trim() && !rightPart.trim()) {
                updateLine(index, '');
                return;
              }
              nextPrefix = `${indent}> `;
            }
          }
        }
      }

      const newLines = [...lines];
      newLines[index] = leftPart;
      newLines.splice(index + 1, 0, nextPrefix + rightPart);
      onChange(newLines.join('\n'));
      setActiveLineIndex(index + 1);
      return;
    }

    // Backspace: merge with previous line if at start
    if (e.key === 'Backspace' && start === 0) {
      if (index > 0) {
        e.preventDefault();
        const prevLine = lines[index - 1];
        const prevLen = prevLine.length;
        const newLines = [...lines];
        newLines[index - 1] = prevLine + val;
        newLines.splice(index, 1);
        onChange(newLines.join('\n'));
        setActiveLineIndex(index - 1);
        setTimeout(() => {
          const prevEl = lineInputRefs.current[index - 1];
          if (prevEl) prevEl.setSelectionRange(prevLen, prevLen);
        }, 10);
      }
      return;
    }

    // Arrow navigation between lines
    if (e.key === 'ArrowUp') {
      if (index > 0) {
        e.preventDefault();
        setActiveLineIndex(index - 1);
      }
      return;
    }
    if (e.key === 'ArrowDown') {
      if (index < lines.length - 1) {
        e.preventDefault();
        setActiveLineIndex(index + 1);
      }
      return;
    }

    // Tab / Shift+Tab indentation
    if (e.key === 'Tab') {
      e.preventDefault();
      if (e.shiftKey) {
        if (val.startsWith('  ')) {
          updateLine(index, val.substring(2));
        }
      } else {
        updateLine(index, '  ' + val);
      }
      return;
    }

    // Ctrl+B / Cmd+B for bold
    if ((e.ctrlKey || e.metaKey) && (e.key === 'b' || e.key === 'B')) {
      e.preventDefault();
      const end = input.selectionEnd;
      const selected = val.substring(start, end) || 'bold';
      const replacement = `**${selected}**`;
      updateLine(index, val.substring(0, start) + replacement + val.substring(end));
      return;
    }

    // Ctrl+I / Cmd+I for italic
    if ((e.ctrlKey || e.metaKey) && (e.key === 'i' || e.key === 'I')) {
      e.preventDefault();
      const end = input.selectionEnd;
      const selected = val.substring(start, end) || 'italic';
      const replacement = `*${selected}*`;
      updateLine(index, val.substring(0, start) + replacement + val.substring(end));
      return;
    }

    // Escape to blur and show rendered output
    if (e.key === 'Escape') {
      setActiveLineIndex(null);
    }
  };

  const insertToolbarFormat = (prefix, suffix = '', placeholder = '') => {
    const targetIdx = activeLineIndex !== null ? activeLineIndex : lines.length - 1;
    const currentText = lines[targetIdx] || '';
    const newText = currentText ? `${currentText}\n${prefix}${placeholder}${suffix}` : `${prefix}${placeholder}${suffix}`;
    
    if (activeLineIndex !== null) {
      updateLine(targetIdx, `${prefix}${currentText || placeholder}${suffix}`);
    } else {
      const newLines = [...lines, `${prefix}${placeholder}${suffix}`];
      onChange(newLines.join('\n'));
      setActiveLineIndex(newLines.length - 1);
    }
  };

  // Render inactive preview for a specific line
  const renderInactiveLine = (line, idx) => {
    // Empty line click target
    if (!line || !line.trim()) {
      return (
        <div 
          onClick={() => setActiveLineIndex(idx)}
          className="h-6 w-full hover:bg-neutral-900/40 rounded cursor-text transition-colors"
          title="Click to write here"
        />
      );
    }

    // Divider
    if (/^(\s*[-*_]\s*){3,}$/.test(line)) {
      return (
        <div onClick={() => setActiveLineIndex(idx)} className="cursor-text py-1 group">
          <hr className="border-neutral-800 group-hover:border-neutral-600 transition" />
        </div>
      );
    }

    // Headings (NO horizontal rule / border-b)
    if (line.startsWith('# ')) {
      return (
        <h1 
          onClick={() => setActiveLineIndex(idx)}
          className="text-xl font-bold text-white py-1 cursor-text hover:text-neutral-100 transition"
        >
          {formatInlineMarkdown(line.slice(2))}
        </h1>
      );
    }

    if (line.startsWith('## ')) {
      return (
        <h2 
          onClick={() => setActiveLineIndex(idx)}
          className="text-lg font-bold text-neutral-100 py-1 cursor-text hover:text-white transition"
        >
          {formatInlineMarkdown(line.slice(3))}
        </h2>
      );
    }

    if (line.startsWith('### ')) {
      return (
        <h3 
          onClick={() => setActiveLineIndex(idx)}
          className="text-base font-semibold text-neutral-200 py-0.5 cursor-text hover:text-white transition"
        >
          {formatInlineMarkdown(line.slice(4))}
        </h3>
      );
    }

    // Interactive Checklist
    const checkMatch = line.match(/^(\s*)-\s*\[([ xX])\]\s*(.*)$/);
    if (checkMatch) {
      const isChecked = checkMatch[2].toLowerCase() === 'x';
      return (
        <div 
          onClick={() => setActiveLineIndex(idx)}
          className="flex items-start gap-2.5 py-0.5 group cursor-text"
        >
          <input 
            type="checkbox"
            checked={isChecked}
            onChange={(e) => {
              e.stopPropagation();
              toggleCheckbox(idx);
            }}
            onClick={(e) => e.stopPropagation()}
            className="mt-1 h-3.5 w-3.5 rounded border-neutral-700 bg-black text-white cursor-pointer accent-white"
          />
          <span className={`text-xs sm:text-sm leading-relaxed transition ${isChecked ? 'line-through text-neutral-500' : 'text-neutral-200 group-hover:text-white'}`}>
            {formatInlineMarkdown(checkMatch[3])}
          </span>
        </div>
      );
    }

    // Bullet item
    const bulletMatch = line.match(/^(\s*)[-*]\s+(.*)$/);
    if (bulletMatch) {
      return (
        <div 
          onClick={() => setActiveLineIndex(idx)}
          className="flex items-start gap-2 py-0.5 pl-2 cursor-text group"
        >
          <span className="text-neutral-500 select-none text-xs leading-relaxed">•</span>
          <span className="text-xs sm:text-sm text-neutral-200 group-hover:text-white leading-relaxed">
            {formatInlineMarkdown(bulletMatch[2])}
          </span>
        </div>
      );
    }

    // Numbered item
    const numMatch = line.match(/^(\s*)(\d+)\.\s+(.*)$/);
    if (numMatch) {
      return (
        <div 
          onClick={() => setActiveLineIndex(idx)}
          className="flex items-start gap-2 py-0.5 pl-2 cursor-text group"
        >
          <span className="text-neutral-500 select-none text-xs font-mono">{numMatch[2]}.</span>
          <span className="text-xs sm:text-sm text-neutral-200 group-hover:text-white leading-relaxed">
            {formatInlineMarkdown(numMatch[3])}
          </span>
        </div>
      );
    }

    // Blockquote
    if (line.startsWith('>')) {
      return (
        <blockquote 
          onClick={() => setActiveLineIndex(idx)}
          className="border-l-2 border-neutral-600 pl-3 py-1 my-1 text-neutral-300 italic bg-neutral-900/30 rounded-r text-xs sm:text-sm cursor-text hover:border-neutral-400 transition"
        >
          {formatInlineMarkdown(line.slice(1).trim())}
        </blockquote>
      );
    }

    // Regular line
    return (
      <p 
        onClick={() => setActiveLineIndex(idx)}
        className="text-xs sm:text-sm text-neutral-300 leading-relaxed py-0.5 cursor-text hover:text-white transition"
      >
        {formatInlineMarkdown(line)}
      </p>
    );
  };

  return (
    <div className="flex flex-col gap-2 pt-2 border-t border-neutral-800/80">
      
      {/* Obsidian Header Toolbar */}
      <div className="flex items-center justify-between gap-2 flex-wrap pb-1">
        
        {/* Left: Live Status & Source Mode Switcher */}
        <div className="flex items-center gap-3">
          <div className="flex items-center bg-neutral-950 p-1 rounded-xl border border-neutral-800 text-xs">
            <button
              onClick={() => setIsFullSourceMode(false)}
              className={`flex items-center gap-1.5 px-3 py-1 rounded-lg font-semibold transition ${
                !isFullSourceMode ? 'bg-white text-black shadow' : 'text-neutral-400 hover:text-white'
              }`}
              title="Obsidian Live Preview: Active line is raw source; inactive lines are rendered output"
            >
              <Eye size={12} />
              <span>Live Preview</span>
            </button>
            <button
              onClick={() => setIsFullSourceMode(true)}
              className={`flex items-center gap-1.5 px-3 py-1 rounded-lg font-semibold transition ${
                isFullSourceMode ? 'bg-white text-black shadow' : 'text-neutral-400 hover:text-white'
              }`}
              title="Full Raw Markdown Editor"
            >
              <Pencil size={12} />
              <span>Source</span>
            </button>
          </div>

          <div className="text-[11px] text-neutral-500 font-mono hidden sm:inline">
            {words} words • {chars} chars
          </div>
        </div>

        {/* Right: Formatting Tools */}
        <div className="flex items-center gap-1 bg-neutral-950 p-1 rounded-xl border border-neutral-800 text-neutral-400">
          <button 
            onClick={() => insertToolbarFormat('**', '**', 'bold')} 
            title="Bold (Ctrl+B)" 
            className="p-1.5 rounded-lg hover:bg-neutral-900 hover:text-white transition"
          >
            <Bold size={13} />
          </button>
          <button 
            onClick={() => insertToolbarFormat('*', '*', 'italic')} 
            title="Italic (Ctrl+I)" 
            className="p-1.5 rounded-lg hover:bg-neutral-900 hover:text-white transition"
          >
            <Italic size={13} />
          </button>
          <button 
            onClick={() => insertToolbarFormat('# ', '', 'Heading 1')} 
            title="Heading 1" 
            className="p-1.5 rounded-lg hover:bg-neutral-900 hover:text-white transition"
          >
            <Heading1 size={13} />
          </button>
          <button 
            onClick={() => insertToolbarFormat('## ', '', 'Heading 2')} 
            title="Heading 2" 
            className="p-1.5 rounded-lg hover:bg-neutral-900 hover:text-white transition"
          >
            <Heading2 size={13} />
          </button>
          <button 
            onClick={() => insertToolbarFormat('- [ ] ', '', 'New task')} 
            title="Task Checklist" 
            className="p-1.5 rounded-lg hover:bg-neutral-900 hover:text-white transition"
          >
            <CheckSquare size={13} />
          </button>
          <button 
            onClick={() => insertToolbarFormat('- ', '', 'List item')} 
            title="Bullet List" 
            className="p-1.5 rounded-lg hover:bg-neutral-900 hover:text-white transition"
          >
            <List size={13} />
          </button>
          <button 
            onClick={() => insertToolbarFormat('1. ', '', 'Numbered item')} 
            title="Numbered List" 
            className="p-1.5 rounded-lg hover:bg-neutral-900 hover:text-white transition"
          >
            <ListOrdered size={13} />
          </button>
          <button 
            onClick={() => insertToolbarFormat('> ', '', 'Quote')} 
            title="Blockquote" 
            className="p-1.5 rounded-lg hover:bg-neutral-900 hover:text-white transition"
          >
            <Quote size={13} />
          </button>
          <button 
            onClick={() => insertToolbarFormat('`', '`', 'code')} 
            title="Inline Code" 
            className="p-1.5 rounded-lg hover:bg-neutral-900 hover:text-white transition"
          >
            <Code size={13} />
          </button>
          <button 
            onClick={() => insertToolbarFormat('\n---\n', '', '')} 
            title="Divider" 
            className="p-1.5 rounded-lg hover:bg-neutral-900 hover:text-white transition"
          >
            <Minus size={13} />
          </button>
        </div>

      </div>

      {/* Editor Body */}
      {isFullSourceMode ? (
        <textarea 
          ref={rawTextareaRef}
          value={value || ''}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Type markdown notes, thoughts, checklists (- [ ]), or headings (#)..."
          rows={10}
          className="w-full bg-neutral-950 text-white placeholder-neutral-600 text-xs sm:text-sm p-4 rounded-xl border border-neutral-800 focus:outline-none focus:border-white leading-relaxed resize-none font-mono"
        />
      ) : (
        <div 
          className="w-full bg-neutral-950 min-h-[220px] max-h-[460px] overflow-y-auto p-4 rounded-xl border border-neutral-800 flex flex-col gap-0.5"
          onClick={(e) => {
            // If clicking empty container padding at bottom, focus last line or append
            if (e.target === e.currentTarget) {
              if (lines.length === 0 || (lines.length === 1 && !lines[0])) {
                setActiveLineIndex(0);
              } else {
                const newLines = [...lines, ''];
                onChange(newLines.join('\n'));
                setActiveLineIndex(newLines.length - 1);
              }
            }
          }}
        >
          {lines.map((line, idx) => {
            const isActive = activeLineIndex === idx;

            if (isActive) {
              return (
                <div key={idx} className="w-full py-0.5 flex items-center gap-2">
                  <span className="text-[10px] text-neutral-600 font-mono select-none w-5 text-right shrink-0">
                    {idx + 1}
                  </span>
                  <input
                    ref={(el) => (lineInputRefs.current[idx] = el)}
                    type="text"
                    value={line}
                    onChange={(e) => updateLine(idx, e.target.value)}
                    onKeyDown={(e) => handleLineKeyDown(e, idx)}
                    onBlur={() => {
                      // Slight timeout so click on another line registers before blur resets
                      setTimeout(() => {
                        setActiveLineIndex((current) => (current === idx ? null : current));
                      }, 150);
                    }}
                    className="flex-1 bg-black text-white font-mono text-xs sm:text-sm px-2.5 py-1 rounded-lg border border-neutral-700 focus:border-white focus:outline-none"
                    placeholder="Type markdown or text..."
                  />
                </div>
              );
            }

            return (
              <div key={idx} className="w-full group/line flex items-start gap-2">
                <span className="text-[10px] text-neutral-700 font-mono select-none w-5 text-right shrink-0 opacity-0 group-hover/line:opacity-100 transition pt-1">
                  {idx + 1}
                </span>
                <div className="flex-1 min-w-0">
                  {renderInactiveLine(line, idx)}
                </div>
              </div>
            );
          })}

          {/* Bottom click area to append new line */}
          <div 
            onClick={() => {
              const newLines = [...lines, ''];
              onChange(newLines.join('\n'));
              setActiveLineIndex(newLines.length - 1);
            }}
            className="py-3 text-neutral-600 hover:text-neutral-400 text-xs cursor-text flex items-center gap-1.5 mt-2 transition"
          >
            <Plus size={12} />
            <span>Click to add line or note...</span>
          </div>
        </div>
      )}

    </div>
  );
}

// Dynamic In-App Delete Confirmation Button (tick / confirm? on second click, zero browser popups)
function ConfirmDeleteButton({ 
  onConfirm, 
  title = "Delete", 
  confirmTitle = "Click tick to confirm deletion",
  className = "p-1.5 rounded-lg bg-neutral-900 hover:bg-red-500/20 text-neutral-500 hover:text-red-400 transition",
  confirmClassName = "p-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white transition animate-pulse shadow-md shadow-red-950",
  iconSize = 13,
  showText = false,
  confirmText = "Confirm?",
  defaultText = "Delete",
  timeoutMs = 4000,
  children
}) {
  const [isConfirming, setIsConfirming] = useState(false);
  const timerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const handleClick = (e) => {
    e.preventDefault();
    e.stopPropagation();

    if (isConfirming) {
      if (timerRef.current) clearTimeout(timerRef.current);
      setIsConfirming(false);
      onConfirm();
    } else {
      setIsConfirming(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        setIsConfirming(false);
      }, timeoutMs);
    }
  };

  return (
    <button
      onClick={handleClick}
      title={isConfirming ? confirmTitle : title}
      className={isConfirming ? confirmClassName : className}
    >
      {isConfirming ? (
        showText || children ? (
          <span className="flex items-center gap-1.5 font-bold text-xs">
            <Check size={iconSize} className="stroke-[3]" />
            <span>{confirmText}</span>
          </span>
        ) : (
          <Check size={iconSize} className="stroke-[3]" />
        )
      ) : children ? (
        children
      ) : showText ? (
        <span className="flex items-center gap-1.5 font-medium text-xs">
          <Trash2 size={iconSize} />
          <span>{defaultText}</span>
        </span>
      ) : (
        <Trash2 size={iconSize} />
      )}
    </button>
  );
}

// Desktop-Grade Dynamic Floating Studio Window (Movable, Resizable, Fullscreen, Native Blob URL for large PDFs)
function FloatingStudioWindow({ item, onClose }) {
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
        if (safeUrl && safeUrl.startsWith('blob:')) {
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

// Unified Vault Asset Card (Grid View)
function VaultAssetCard({ item, onPreview, onDelete, onLinkToTask, onJumpToTask }) {
  const isDoc = item.category === 'document';
  const isAudio = item.category === 'audio';
  const isImg = item.category === 'image';
  const isVid = item.category === 'video';

  return (
    <div className="bg-black border border-neutral-800 hover:border-neutral-700 rounded-xl overflow-hidden flex flex-col justify-between transition group shadow-sm hover:shadow-md">
      
      {/* Media / Visual Preview Header */}
      <div className="relative bg-neutral-950 border-b border-neutral-800/80">
        {isImg ? (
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
            <audio controls src={item.url} className="w-full h-8 mt-1" />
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
function VaultAssetRow({ item, onPreview, onDelete, onLinkToTask, onJumpToTask }) {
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
          {isImg ? (
            <img src={item.url} alt="" className="w-full h-full object-cover" />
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

export default function App() {
  const [activeTab, setActiveTab] = useState('feed'); // 'feed' | 'workstation' | 'vault'
  const [tasks, setTasks] = useState([]);
  const [isDirectoryOpen, setIsDirectoryOpen] = useState(false); // Toggleable directory

  // Settings menu state
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const settingsRef = useRef(null);

  // Input states
  const [inputText, setInputText] = useState('');
  const [descriptionText, setDescriptionText] = useState('');
  const [subtasksDraft, setSubtasksDraft] = useState([]);
  const [newSubtaskInput, setNewSubtaskInput] = useState('');
  const [imagesDraft, setImagesDraft] = useState([]);
  const [docsDraft, setDocsDraft] = useState([]);
  const [videoLinkDraft, setVideoLinkDraft] = useState('');
  const [showAdvancedInputs, setShowAdvancedInputs] = useState(false);

  // Append mode state
  const [appendTaskId, setAppendTaskId] = useState('');
  const [showAppendPicker, setShowAppendPicker] = useState(false);

  // Audio Recording State
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [audioDraft, setAudioDraft] = useState(null); // { url, duration }
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const recordingTimerRef = useRef(null);
  const recordingStartTimeRef = useRef(0);
  const canvasRef = useRef(null);
  const audioContextRef = useRef(null);
  const animationFrameRef = useRef(null);

  // Directory Search and Filter state
  const [directorySearch, setDirectorySearch] = useState('');
  const [directoryFilter, setDirectoryFilter] = useState('active'); // 'all' | 'active' | 'completed'

  // Playing audio in feed
  const [playingAudioId, setPlayingAudioId] = useState(null);
  const audioPlayerRef = useRef(null);

  // Lightbox modal for image preview
  const [lightboxImageUrl, setLightboxImageUrl] = useState(null);

  // Selected task for Workstation inspection
  const [selectedTaskId, setSelectedTaskId] = useState(null);

  // Workstation specific states
  const [isWorkstationSidebarOpen, setIsWorkstationSidebarOpen] = useState(true);
  const [isAddingPhase, setIsAddingPhase] = useState(false);
  const [newPhaseName, setNewPhaseName] = useState('');
  const [isVaultPickerOpen, setIsVaultPickerOpen] = useState(false);
  const [viewerDoc, setViewerDoc] = useState(null);

  // Dynamic Floating Studio Window item (PDFs, docs, images, videos)
  const [studioItem, setStudioItem] = useState(null);

  // Column Resizing state
  const [workstationSidebarWidth, setWorkstationSidebarWidth] = useState(290);
  const [feedDirectoryWidth, setFeedDirectoryWidth] = useState(380);

  // Vault Assets state (IndexedDB persistent vault store)
  const [vaultAssets, setVaultAssets] = useState([]);

  // Vault specific filter, search and action states
  const [vaultSearchQuery, setVaultSearchQuery] = useState('');
  const [vaultCategoryFilter, setVaultCategoryFilter] = useState('all'); // 'all' | 'documents' | 'audio' | 'images' | 'videos' | 'unlinked'
  const [vaultSortBy, setVaultSortBy] = useState('newest'); // 'newest' | 'oldest' | 'name'
  const [vaultViewMode, setVaultViewMode] = useState('grid'); // 'grid' | 'list'
  const [linkingAsset, setLinkingAsset] = useState(null);
  const [linkingTaskSearch, setLinkingTaskSearch] = useState('');
  const [isVaultRecording, setIsVaultRecording] = useState(false);
  const [vaultRecordSeconds, setVaultRecordSeconds] = useState(0);
  const vaultMediaRecorderRef = useRef(null);
  const vaultAudioChunksRef = useRef([]);
  const vaultTimerRef = useRef(null);
  const vaultRecordStartRef = useRef(0);
  const vaultDirectUploadInputRef = useRef(null);

  // Hidden file inputs
  const imageInputRef = useRef(null);
  const docInputRef = useRef(null);

  // User Authentication & Cloud Sync State
  const [user, setUser] = useState(null);
  const [syncStatus, setSyncStatus] = useState('local'); // 'local' | 'syncing' | 'synced' | 'error'
  const [isAuthMenuOpen, setIsAuthMenuOpen] = useState(false);
  const [isConfigModalOpen, setIsConfigModalOpen] = useState(false);
  const userRef = useRef(null);

  // Load tasks & vault assets on mount from IndexedDB
  useEffect(() => {
    async function loadData() {
      const data = await getAllTasksFromDB();
      setTasks(data);
      const vaultData = await getAllVaultAssetsFromDB();
      setVaultAssets(vaultData);
    }
    loadData();
  }, []);

  // Single-flight full sync: concurrent callers share one run so the same
  // asset is never uploaded to Drive twice.
  const syncInFlightRef = useRef(null);
  const runFullSync = (activeUser) => {
    if (!activeUser) return Promise.resolve();
    if (syncInFlightRef.current) return syncInFlightRef.current;
    setSyncStatus('syncing');
    const run = (async () => {
      try {
        const result = await syncAllData(activeUser);
        setTasks(await getAllTasksFromDB());
        setVaultAssets(await getAllVaultAssetsFromDB());
        setSyncStatus(result?.success ? 'synced' : 'error');
        if (!result?.success) console.warn('Sync finished with errors:', result?.error);
      } catch (err) {
        console.warn('Sync error:', err);
        setSyncStatus('error');
      } finally {
        syncInFlightRef.current = null;
      }
    })();
    syncInFlightRef.current = run;
    return run;
  };

  // Initialize Auth listener and Supabase sync.
  // supabase-js v2 emits INITIAL_SESSION on subscribe, which covers app start.
  useEffect(() => {
    const { data: { subscription } } = onAuthStateChange((event, session) => {
      if (session?.user) {
        rememberProviderToken(session);
        const activeUser = session.user;
        const isNewUser = userRef.current?.id !== activeUser.id;
        setUser(activeUser);
        userRef.current = activeUser;
        // Token refreshes don't need a full re-sync; realtime keeps us current.
        if (event !== 'TOKEN_REFRESHED' || isNewUser) {
          runFullSync(activeUser);
        }
      } else if (event === 'SIGNED_OUT') {
        setUser(null);
        userRef.current = null;
        setSyncStatus('local');
      }
    });

    return () => {
      if (subscription?.unsubscribe) subscription.unsubscribe();
    };
  }, []);

  // Google Drive token health: Google access tokens expire after ~1h and
  // Supabase can't refresh them, so surface a "Reconnect Drive" prompt.
  const [driveNeedsReconnect, setDriveNeedsReconnect] = useState(false);
  useEffect(() => {
    if (!user) {
      setDriveNeedsReconnect(false);
      return;
    }
    const check = () => setDriveNeedsReconnect(!isDriveTokenUsable());
    check();
    const unsubscribe = onDriveTokenChange(check);
    const interval = setInterval(check, 60 * 1000);
    return () => {
      unsubscribe();
      clearInterval(interval);
    };
  }, [user]);

  const reconnectGoogleDrive = async () => {
    try {
      // Re-running Google OAuth issues a fresh Drive token; SIGNED_IN then
      // triggers a full sync that uploads/deletes anything that was deferred.
      await signInWithGoogle();
    } catch (err) {
      console.error('Drive reconnect error:', err);
      alert(err.message);
    }
  };

  // Realtime updates subscription
  useEffect(() => {
    if (!user) return;
    const sub = subscribeToCloudChanges(user, {
      onTasksChange: (freshTasks) => setTasks(freshTasks),
      onVaultChange: (freshVault) => setVaultAssets(freshVault),
    });
    return () => {
      if (sub?.unsubscribe) sub.unsubscribe();
    };
  }, [user]);

  // Every local save stamps `updatedAt`; sync uses it to decide which side is newer.
  const persistTask = async (task) => {
    const stamped = { ...task, updatedAt: Date.now() };
    await saveTaskToDB(stamped);
    if (userRef.current) {
      syncSingleTaskUpsert(stamped, userRef.current);
    }
    return stamped;
  };

  const removeTask = async (id) => {
    await deleteTaskFromDB(id);
    setTasks(prev => prev.filter(t => t.id !== id));
    if (selectedTaskId === id) setSelectedTaskId(null);
    // Queued even when signed out, so the cloud copy can't resurrect it later
    syncSingleTaskDelete(id, userRef.current);
  };

  const registerAssetToVault = async (asset, taskTitle = '') => {
    const vaultItem = {
      ...asset,
      sourceTask: taskTitle || 'Quick Capture',
      registeredAt: Date.now(),
      updatedAt: Date.now(),
    };
    await saveVaultAssetToDB(vaultItem);
    setVaultAssets(prev => {
      const filtered = prev.filter(v => (v.id ? v.id !== asset.id : v.url !== asset.url));
      return [...filtered, vaultItem];
    });
    if (userRef.current) {
      syncSingleVaultUpsert(vaultItem, userRef.current);
    }
  };

  // ── Backup export / import ──
  // Format v2: { app, version, exportedAt, tasks: [...], vault: [...] }.
  // Import also accepts the legacy v1 format (a bare array of tasks).
  const handleExportBackup = async () => {
    const [allTasks, allVault] = await Promise.all([getAllTasksFromDB(), getAllVaultAssetsFromDB()]);
    const stripLocal = ({ _syncedAt, ...rest }) => rest;
    const payload = {
      app: 'manager',
      version: 2,
      exportedAt: new Date().toISOString(),
      tasks: allTasks.map(stripLocal),
      vault: allVault.map(stripLocal),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `manager-backup-${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleImportBackup = async (file) => {
    let parsed;
    try {
      parsed = JSON.parse(await file.text());
    } catch {
      alert('Import failed: the file is not valid JSON.');
      return;
    }

    const rawTasks = Array.isArray(parsed) ? parsed : parsed?.tasks;
    const rawVault = Array.isArray(parsed) ? [] : (parsed?.vault ?? []);
    if (!Array.isArray(rawTasks) || !Array.isArray(rawVault)) {
      alert('Import failed: this is not a Manager backup file.');
      return;
    }

    const isRecord = (r) =>
      r && typeof r === 'object' && !Array.isArray(r) &&
      ((typeof r.id === 'string' && r.id.length > 0) || typeof r.id === 'number');
    const validTasks = rawTasks.filter(isRecord);
    const validVault = rawVault.filter(isRecord);
    const skipped = (rawTasks.length - validTasks.length) + (rawVault.length - validVault.length);

    if (validTasks.length === 0 && validVault.length === 0) {
      alert('Import failed: no valid tasks or vault items found in this file.');
      return;
    }

    cancelPendingDeletes({
      taskIds: validTasks.map(t => t.id),
      vaultIds: validVault.map(v => v.id),
    });

    // persistTask stamps updatedAt = now, so restored data wins over older cloud copies
    const savedTasks = [];
    for (const { _syncedAt, ...task } of validTasks) {
      savedTasks.push(await persistTask(task));
    }

    const savedVault = [];
    for (const { _syncedAt, ...asset } of validVault) {
      const stamped = { ...asset, updatedAt: Date.now() };
      await saveVaultAssetToDB(stamped);
      savedVault.push(stamped);
      if (userRef.current) syncSingleVaultUpsert(stamped, userRef.current);
    }

    // Merge into existing state instead of replacing it
    const mergeById = (prev, incoming) => {
      const map = new Map(prev.map(item => [item.id, item]));
      incoming.forEach(item => map.set(item.id, item));
      return [...map.values()];
    };
    setTasks(prev => mergeById(prev, savedTasks));
    if (savedVault.length) setVaultAssets(prev => mergeById(prev, savedVault));

    alert(
      `Imported ${savedTasks.length} task(s)` +
      (savedVault.length ? ` and ${savedVault.length} vault item(s)` : '') +
      (skipped ? `. Skipped ${skipped} invalid entr${skipped === 1 ? 'y' : 'ies'}.` : '.')
    );
  };

  // Helper to determine which tasks currently reference a given asset
  const getAssetLinkedTasks = (asset) => {
    const targetId = asset.id;
    const targetUrl = asset.url;
    return tasks.filter(t => {
      const hasDoc = (t.documents || []).some(d => (targetId && d.id === targetId) || (targetUrl && d.url === targetUrl));
      const hasImg = (t.images || []).some(im => (targetId && im.id === targetId) || (targetUrl && im.url === targetUrl));
      const hasAud = (t.audios || []).some(a => (targetId && a.id === targetId) || (targetUrl && a.url === targetUrl)) || (t.audioUrl && t.audioUrl === targetUrl);
      const hasVid = t.videoLink === targetUrl || (t.videos || []).some(v => (targetId && v.id === targetId) || (targetUrl && v.url === targetUrl));
      return hasDoc || hasImg || hasAud || hasVid;
    });
  };

  // Unified Vault asset collections combining persistent vaultAssets with any task references
  const allVaultAudios = useMemo(() => {
    const audioMap = new Map();
    (vaultAssets || []).filter(v => 
      v.category === 'audio' || 
      v.type === 'audio' || 
      v.type?.includes('audio') || 
      v.isAudio || 
      v.duration !== undefined || 
      v.name?.includes('Voice Memo') || 
      /\.(mp3|wav|ogg|m4a|weba|aac|flac)$/i.test(v.name || '')
    ).forEach(a => {
      audioMap.set(a.id || a.url, { ...a, category: 'audio', isAudio: true });
    });
    tasks.forEach(t => {
      const list = (t.audios && t.audios.length > 0) ? t.audios : (t.audioUrl ? [{ id: t.id + '-audio', name: 'Voice Memo', url: t.audioUrl, duration: t.audioDuration }] : []);
      list.forEach(a => {
        const key = a.id || a.url;
        if (!audioMap.has(key)) {
          audioMap.set(key, { ...a, category: 'audio', isAudio: true, sourceTask: t.title, taskId: t.id });
        }
      });
    });
    return Array.from(audioMap.values());
  }, [vaultAssets, tasks]);

  const allVaultImages = useMemo(() => {
    const imgMap = new Map();
    (vaultAssets || []).filter(v => 
      v.category === 'image' || 
      v.type === 'image' || 
      v.type?.includes('image') || 
      /\.(png|jpe?g|webp|gif|svg|bmp|ico|tiff)$/i.test(v.name || '') || 
      v.url?.startsWith('data:image/')
    ).forEach(img => {
      imgMap.set(img.id || img.url, { ...img, category: 'image' });
    });
    tasks.forEach(t => {
      (t.images || []).forEach(img => {
        const key = img.id || img.url;
        if (!imgMap.has(key)) {
          imgMap.set(key, { ...img, category: 'image', sourceTask: t.title, taskId: t.id });
        }
      });
    });
    return Array.from(imgMap.values());
  }, [vaultAssets, tasks]);

  const allVaultVideos = useMemo(() => {
    const videoMap = new Map();
    (vaultAssets || []).filter(v => 
      v.category === 'video' || 
      v.type === 'video' || 
      v.type?.includes('video') || 
      v.isVideo || 
      /\.(mp4|mov|avi|mkv)$/i.test(v.name || '') || 
      (v.name?.endsWith('.webm') && !v.duration && !v.isAudio)
    ).forEach(v => {
      videoMap.set(v.id || v.url, { ...v, category: 'video', isVideo: true });
    });
    tasks.forEach(t => {
      if (t.videoLink) {
        const id = 'video-link-' + t.id;
        if (!videoMap.has(t.videoLink)) {
          videoMap.set(t.videoLink, {
            id,
            name: t.title ? `Video: ${t.title}` : 'Video Link',
            url: t.videoLink,
            isVideo: true,
            category: 'video',
            sourceTask: t.title,
            taskId: t.id
          });
        }
      }
      (t.videos || []).forEach(v => {
        const key = v.id || v.url;
        if (!videoMap.has(key)) {
          videoMap.set(key, { ...v, category: 'video', isVideo: true, sourceTask: t.title, taskId: t.id });
        }
      });
    });
    return Array.from(videoMap.values());
  }, [vaultAssets, tasks]);

  const allVaultDocs = useMemo(() => {
    const docMap = new Map();
    (vaultAssets || []).filter(v => {
      const isAudio = v.category === 'audio' || v.type === 'audio' || v.type?.includes('audio') || v.isAudio || v.duration !== undefined || v.name?.includes('Voice Memo') || /\.(mp3|wav|ogg|m4a|weba|aac|flac)$/i.test(v.name || '');
      const isImage = v.category === 'image' || v.type === 'image' || v.type?.includes('image') || /\.(png|jpe?g|webp|gif|svg|bmp|ico|tiff)$/i.test(v.name || '') || v.url?.startsWith('data:image/');
      const isVideo = v.category === 'video' || v.type === 'video' || v.type?.includes('video') || v.isVideo || /\.(mp4|mov|avi|mkv)$/i.test(v.name || '');
      return !isAudio && !isImage && !isVideo;
    }).forEach(d => {
      docMap.set(d.id || d.url, { ...d, category: 'document' });
    });
    tasks.forEach(t => {
      (t.documents || []).forEach(d => {
        const key = d.id || d.url;
        if (!docMap.has(key)) {
          docMap.set(key, { ...d, category: 'document', sourceTask: t.title, taskId: t.id });
        }
      });
    });
    return Array.from(docMap.values());
  }, [vaultAssets, tasks]);

  // Unified list of all assets across all 4 categories with linked task metadata
  const allVaultUnified = useMemo(() => {
    const all = [
      ...allVaultDocs,
      ...allVaultAudios,
      ...allVaultImages,
      ...allVaultVideos
    ];
    return all.map(item => {
      const linked = getAssetLinkedTasks(item);
      return {
        ...item,
        linkedTasks: linked,
        isUnlinked: linked.length === 0
      };
    });
  }, [allVaultDocs, allVaultAudios, allVaultImages, allVaultVideos, tasks]);

  // Filtered & Sorted Vault Items based on user selections
  const filteredAndSortedVaultItems = useMemo(() => {
    let result = [...allVaultUnified];

    if (vaultCategoryFilter === 'documents') {
      result = result.filter(item => item.category === 'document');
    } else if (vaultCategoryFilter === 'audio') {
      result = result.filter(item => item.category === 'audio');
    } else if (vaultCategoryFilter === 'images') {
      result = result.filter(item => item.category === 'image');
    } else if (vaultCategoryFilter === 'videos') {
      result = result.filter(item => item.category === 'video');
    } else if (vaultCategoryFilter === 'unlinked') {
      result = result.filter(item => item.isUnlinked);
    }

    if (vaultSearchQuery.trim()) {
      const q = vaultSearchQuery.toLowerCase();
      result = result.filter(item => 
        (item.name || '').toLowerCase().includes(q) ||
        (item.sourceTask || '').toLowerCase().includes(q) ||
        item.linkedTasks?.some(t => t.title.toLowerCase().includes(q))
      );
    }

    result.sort((a, b) => {
      if (vaultSortBy === 'name') {
        return (a.name || '').localeCompare(b.name || '');
      } else if (vaultSortBy === 'oldest') {
        return (a.createdAt || a.registeredAt || 0) - (b.createdAt || b.registeredAt || 0);
      }
      return (b.createdAt || b.registeredAt || 0) - (a.createdAt || a.registeredAt || 0);
    });

    return result;
  }, [allVaultUnified, vaultCategoryFilter, vaultSearchQuery, vaultSortBy]);

  const unlinkedVaultCount = useMemo(() => {
    return allVaultUnified.filter(item => item.isUnlinked).length;
  }, [allVaultUnified]);

  // Link any Vault asset to an active task
  const handleLinkAssetToTask = (asset, targetTaskId) => {
    const targetTask = tasks.find(t => t.id === targetTaskId);
    if (!targetTask) return;

    let updated = { ...targetTask, lastInteractedAt: Date.now() };
    const cat = asset.category || (asset.isAudio ? 'audio' : asset.type?.includes('image') ? 'image' : asset.type?.includes('video') ? 'video' : 'document');

    if (cat === 'audio' || asset.isAudio || asset.duration !== undefined) {
      const curAudios = (targetTask.audios && targetTask.audios.length > 0)
        ? targetTask.audios
        : (targetTask.audioUrl ? [{ id: 'audio-legacy-' + targetTask.id, name: 'Voice Memo', url: targetTask.audioUrl, duration: targetTask.audioDuration || 1, createdAt: Date.now() }] : []);
      const newAudios = [
        ...curAudios,
        {
          id: asset.id || ('audio-vault-' + Date.now()),
          name: asset.name || `Voice Memo`,
          url: asset.url,
          duration: asset.duration || 1,
          createdAt: Date.now()
        }
      ];
      updated.audios = newAudios;
      updated.audioUrl = newAudios[0]?.url || null;
      updated.audioDuration = newAudios[0]?.duration || 0;
    } else if (cat === 'image') {
      const curImages = targetTask.images || [];
      updated.images = [...curImages, { id: asset.id || ('img-' + Date.now()), name: asset.name, url: asset.url, size: asset.size }];
    } else if (cat === 'video') {
      if (!targetTask.videoLink) {
        updated.videoLink = asset.url;
      }
      const curVideos = targetTask.videos || [];
      updated.videos = [...curVideos, { id: asset.id || ('vid-' + Date.now()), name: asset.name, url: asset.url }];
    } else {
      // Document
      const curDocs = targetTask.documents || [];
      updated.documents = [...curDocs, { id: asset.id || ('doc-' + Date.now()), name: asset.name, url: asset.url, size: asset.size, type: asset.type }];
    }

    persistTask(updated);
    setTasks(prev => prev.map(t => t.id === targetTaskId ? updated : t));
    setLinkingAsset(null);
  };

  // Jump from Vault item directly to Workstation with task selected
  const handleJumpToTask = (taskId) => {
    setSelectedTaskId(taskId);
    setActiveTab('workstation');
  };

  // Direct file upload to Vault
  const handleDirectVaultUpload = async (fileList) => {
    if (!fileList || fileList.length === 0) return;
    const parsedFiles = await readFilesAsDataURLs(fileList);
    for (const file of parsedFiles) {
      await registerAssetToVault(file, 'Vault Direct');
    }
  };

  // Direct audio memo recording into Vault
  const startVaultAudioRecord = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      vaultMediaRecorderRef.current = mediaRecorder;
      vaultAudioChunksRef.current = [];

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) vaultAudioChunksRef.current.push(e.data);
      };

      mediaRecorder.onstop = () => {
        const audioBlob = new Blob(vaultAudioChunksRef.current, { type: 'audio/webm' });
        // Measured from a ref: `vaultRecordSeconds` here would be the stale value (0)
        // captured when recording started.
        const elapsed = Math.max(1, Math.round((Date.now() - vaultRecordStartRef.current) / 1000));
        const reader = new FileReader();
        reader.onloadend = async () => {
          const base64Url = reader.result;
          const newVaultAudio = {
            id: 'vault-audio-' + Date.now(),
            name: `Vault Memo ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
            url: base64Url,
            duration: elapsed,
            type: 'audio',
            isAudio: true,
            createdAt: Date.now()
          };
          await registerAssetToVault(newVaultAudio, 'Vault Direct');
        };
        reader.readAsDataURL(audioBlob);
        stream.getTracks().forEach(track => track.stop());
      };

      mediaRecorder.start();
      vaultRecordStartRef.current = Date.now();
      setIsVaultRecording(true);
      setVaultRecordSeconds(0);
      vaultTimerRef.current = setInterval(() => {
        setVaultRecordSeconds(sec => sec + 1);
      }, 1000);
    } catch (err) {
      console.error("Microphone access error in Vault:", err);
      alert("Microphone permission denied or not available.");
    }
  };

  const stopVaultAudioRecord = () => {
    if (vaultMediaRecorderRef.current && isVaultRecording) {
      vaultMediaRecorderRef.current.stop();
      setIsVaultRecording(false);
      clearInterval(vaultTimerRef.current);
    }
  };

  // Purge all unlinked assets from Vault
  const handlePurgeUnlinkedAssets = async () => {
    const unlinked = allVaultUnified.filter(i => i.isUnlinked);
    if (unlinked.length === 0) {
      return;
    }

    for (const item of unlinked) {
      if (item.id) {
        await deleteVaultAssetFromDB(item.id);
        syncSingleVaultDelete(item, userRef.current);
      }
    }
    const unlinkedIds = new Set(unlinked.map(u => u.id).filter(Boolean));
    const unlinkedUrls = new Set(unlinked.map(u => u.url).filter(Boolean));
    setVaultAssets(prev => prev.filter(v => !unlinkedIds.has(v.id) && !unlinkedUrls.has(v.url)));
  };

  // Permanent Delete asset from Vault & any task referencing it
  const handleDeleteVaultAsset = async (asset, category = 'any') => {
    const targetId = asset.id;
    const targetUrl = asset.url;
    if (targetId) {
      await deleteVaultAssetFromDB(targetId);
      setVaultAssets(prev => prev.filter(v => v.id !== targetId));
      syncSingleVaultDelete(asset, userRef.current);
    } else {
      setVaultAssets(prev => prev.filter(v => v.url !== targetUrl));
    }
    // Remove reference from all tasks
    setTasks(prev => prev.map(t => {
      let changed = false;
      let updatedTask = { ...t };
      
      const filteredAudios = (t.audios || []).filter(a => (targetId ? a.id !== targetId : a.url !== targetUrl));
      if (filteredAudios.length !== (t.audios || []).length || t.audioUrl === targetUrl) {
        changed = true;
        updatedTask.audios = filteredAudios;
        updatedTask.audioUrl = filteredAudios[0]?.url || null;
        updatedTask.audioDuration = filteredAudios[0]?.duration || 0;
      }
      
      const filteredDocs = (t.documents || []).filter(d => (targetId ? d.id !== targetId : (d.url !== targetUrl && d.name !== asset.name)));
      if (filteredDocs.length !== (t.documents || []).length) {
        changed = true;
        updatedTask.documents = filteredDocs;
      }
      
      const filteredImgs = (t.images || []).filter(im => (targetId ? im.id !== targetId : im.url !== targetUrl));
      if (filteredImgs.length !== (t.images || []).length) {
        changed = true;
        updatedTask.images = filteredImgs;
      }

      const filteredVideos = (t.videos || []).filter(v => (targetId ? v.id !== targetId : v.url !== targetUrl));
      if (filteredVideos.length !== (t.videos || []).length || t.videoLink === targetUrl) {
        changed = true;
        updatedTask.videos = filteredVideos;
        if (t.videoLink === targetUrl) updatedTask.videoLink = '';
      }

      if (changed) persistTask(updatedTask);
      return updatedTask;
    }));
  };

  const handleSidebarResizeStart = (e) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = workstationSidebarWidth;
    const handleMouseMove = (moveEvent) => {
      const newWidth = Math.max(200, Math.min(520, startWidth + (moveEvent.clientX - startX)));
      setWorkstationSidebarWidth(newWidth);
    };
    const handleMouseUp = () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
  };

  const handleFeedDirectoryResizeStart = (e) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = feedDirectoryWidth;
    const handleMouseMove = (moveEvent) => {
      const newWidth = Math.max(280, Math.min(650, startWidth + (startX - moveEvent.clientX)));
      setFeedDirectoryWidth(newWidth);
    };
    const handleMouseUp = () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
  };

  // Close settings on outside click
  useEffect(() => {
    function handleClickOutside(event) {
      if (settingsRef.current && !settingsRef.current.contains(event.target)) {
        setIsSettingsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Global clipboard paste for screenshots
  useEffect(() => {
    const handlePaste = (e) => {
      const items = e.clipboardData?.items;
      if (!items) return;

      for (let i = 0; i < items.length; i++) {
        if (items[i].type.indexOf('image') !== -1) {
          const file = items[i].getAsFile();
          if (file) {
            const reader = new FileReader();
            reader.onload = (event) => {
              setImagesDraft(prev => [...prev, {
                id: Date.now().toString() + Math.random().toString(),
                name: `Screenshot_${new Date().toLocaleTimeString().replace(/:/g, '-')}.png`,
                url: event.target.result
              }]);
            };
            reader.readAsDataURL(file);
          }
        }
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, []);

  // Live Audio Visualizer
  const startAudioVisualizer = (stream) => {
    try {
      const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      audioContextRef.current = audioCtx;
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 64;
      const source = audioCtx.createMediaStreamSource(stream);
      source.connect(analyser);

      const bufferLength = analyser.frequencyBinCount;
      const dataArray = new Uint8Array(bufferLength);

      const draw = () => {
        if (!canvasRef.current) return;
        const canvas = canvasRef.current;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        animationFrameRef.current = requestAnimationFrame(draw);
        analyser.getByteFrequencyData(dataArray);

        ctx.clearRect(0, 0, canvas.width, canvas.height);
        const barWidth = (canvas.width / 16) - 2;
        let x = 1;

        for (let i = 0; i < 16; i++) {
          const val = dataArray[i * 2] || 0;
          const barHeight = Math.max(3, (val / 255) * canvas.height);
          
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.roundRect(x, canvas.height - barHeight, barWidth, barHeight, 2);
          ctx.fill();

          x += barWidth + 3;
        }
      };

      draw();
    } catch (e) {
      console.error('Audio visualizer failed', e);
    }
  };

  // Audio recording handlers
  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioChunksRef.current = [];
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        const elapsed = Math.max(1, Math.round((Date.now() - recordingStartTimeRef.current) / 1000));
        
        // Convert blob to base64 DataURL so it persists reliably
        const reader = new FileReader();
        reader.onloadend = () => {
          setAudioDraft({
            url: reader.result,
            duration: elapsed
          });
        };
        reader.readAsDataURL(audioBlob);

        stream.getTracks().forEach(track => track.stop());
        if (audioContextRef.current) {
          audioContextRef.current.close();
        }
        if (animationFrameRef.current) {
          cancelAnimationFrame(animationFrameRef.current);
        }
      };

      mediaRecorder.start();
      setIsRecording(true);
      recordingStartTimeRef.current = Date.now();
      setRecordingSeconds(0);
      recordingTimerRef.current = setInterval(() => {
        setRecordingSeconds(prev => prev + 1);
      }, 1000);

      startAudioVisualizer(stream);
    } catch (err) {
      alert('Microphone access is required to record voice notes.');
      console.error(err);
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      clearInterval(recordingTimerRef.current);
    }
  };

  const cancelRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      clearInterval(recordingTimerRef.current);
      setAudioDraft(null);
    }
  };

  // Image Upload handler (supports Ctrl+LMB multiple files)
  const handleImageUpload = async (e) => {
    const fileList = e.target.files;
    if (fileList && fileList.length > 0) {
      const parsed = await readFilesAsDataURLs(fileList);
      setImagesDraft(prev => [...prev, ...parsed]);
    }
    e.target.value = '';
  };

  // Document Upload handler (supports Ctrl+LMB multiple files)
  const handleDocUpload = async (e) => {
    const fileList = e.target.files;
    if (fileList && fileList.length > 0) {
      const parsed = await readFilesAsDataURLs(fileList);
      setDocsDraft(prev => [...prev, ...parsed]);
    }
    e.target.value = '';
  };

  // Add draft subtask
  const handleAddDraftSubtask = () => {
    if (!newSubtaskInput.trim()) return;
    setSubtasksDraft(prev => [...prev, {
      id: Date.now().toString() + Math.random().toString(),
      title: newSubtaskInput.trim(),
      done: false
    }]);
    setNewSubtaskInput('');
  };

  // Submit / Add Task or Append
  const handleCreateTask = async () => {
    if (!inputText.trim() && !audioDraft && imagesDraft.length === 0 && docsDraft.length === 0 && !videoLinkDraft.trim()) {
      return;
    }

    // Append to existing task mode
    if (appendTaskId) {
      const target = tasks.find(t => t.id === appendTaskId);
      if (target) {
        const existingAudios = (target.audios && target.audios.length > 0)
          ? target.audios
          : (target.audioUrl ? [{ id: 'audio-legacy-' + target.id, name: 'Voice Memo', url: target.audioUrl, duration: target.audioDuration || 1, createdAt: target.createdAt || Date.now() }] : []);

        const appendedAudios = audioDraft ? [
          ...existingAudios,
          {
            id: 'audio-' + Date.now(),
            name: `Voice Memo ${existingAudios.length + 1}`,
            url: audioDraft.url,
            duration: audioDraft.duration,
            createdAt: Date.now()
          }
        ] : existingAudios;

        const updated = {
          ...target,
          lastInteractedAt: Date.now(),
          description: target.description 
            ? `${target.description}\n\n${inputText.trim()}`
            : inputText.trim(),
          subtasks: [...(target.subtasks || []), ...subtasksDraft],
          images: [...(target.images || []), ...imagesDraft],
          documents: [...(target.documents || []), ...docsDraft],
          videoLink: videoLinkDraft.trim() || target.videoLink,
          audios: appendedAudios,
          audioUrl: appendedAudios[0]?.url || null,
          audioDuration: appendedAudios[0]?.duration || 0
        };
        await persistTask(updated);
        setTasks(prev => prev.map(t => t.id === appendTaskId ? updated : t));

        // Register to Vault
        for (const doc of docsDraft) await registerAssetToVault(doc, target.title);
        for (const img of imagesDraft) await registerAssetToVault(img, target.title);
        if (audioDraft) await registerAssetToVault({ id: 'audio-' + Date.now(), name: `Voice Memo`, url: audioDraft.url, duration: audioDraft.duration }, target.title);

        resetInputs();
        return;
      }
    }

    // New task creation
    const newAudios = audioDraft ? [{
      id: 'audio-' + Date.now(),
      name: 'Voice Memo 1',
      url: audioDraft.url,
      duration: audioDraft.duration,
      createdAt: Date.now()
    }] : [];

    const newTask = {
      id: Date.now().toString(),
      title: inputText.trim() || 'Quick Capture',
      description: descriptionText.trim(),
      createdAt: Date.now(),
      lastInteractedAt: Date.now(),
      completed: false,
      completedAt: null,
      downvotes: 0,
      subtasks: subtasksDraft,
      images: imagesDraft,
      documents: docsDraft,
      videoLink: videoLinkDraft.trim(),
      audioUrl: audioDraft ? audioDraft.url : null,
      audioDuration: audioDraft ? audioDraft.duration : 0,
      audios: newAudios,
      tags: extractTags(inputText + ' ' + descriptionText)
    };

    await persistTask(newTask);
    setTasks(prev => [newTask, ...prev]);

    // Register to Vault
    for (const doc of docsDraft) await registerAssetToVault(doc, newTask.title);
    for (const img of imagesDraft) await registerAssetToVault(img, newTask.title);
    for (const aud of newAudios) await registerAssetToVault(aud, newTask.title);

    resetInputs();
  };

  const extractTags = (text) => {
    const matches = text.match(/#(\w+)/g);
    return matches ? matches.map(m => m.slice(1).toLowerCase()) : [];
  };

  const resetInputs = () => {
    setInputText('');
    setDescriptionText('');
    setSubtasksDraft([]);
    setNewSubtaskInput('');
    setImagesDraft([]);
    setDocsDraft([]);
    setVideoLinkDraft('');
    setAudioDraft(null);
    setAppendTaskId('');
    setShowAppendPicker(false);
    setShowAdvancedInputs(false);
  };

  // Downvote / Demote Task
  const handleDownvote = async (taskId) => {
    const updatedTasks = tasks.map(t => {
      if (t.id === taskId) {
        const updated = {
          ...t,
          downvotes: (t.downvotes || 0) + 1,
          lastInteractedAt: Date.now()
        };
        persistTask(updated);
        return updated;
      }
      return t;
    });
    setTasks(updatedTasks);
  };

  // Toggle Complete Task
  const handleToggleComplete = async (taskId) => {
    const updatedTasks = tasks.map(t => {
      if (t.id === taskId) {
        const isDone = !t.completed;
        const updated = {
          ...t,
          completed: isDone,
          completedAt: isDone ? Date.now() : null,
          lastInteractedAt: Date.now()
        };
        persistTask(updated);
        return updated;
      }
      return t;
    });
    setTasks(updatedTasks);
  };

  // Toggle Subtask Checkbox
  const handleToggleSubtask = async (taskId, subtaskId) => {
    const updatedTasks = tasks.map(t => {
      if (t.id === taskId) {
        const updatedSubtasks = t.subtasks.map(s => 
          s.id === subtaskId ? { ...s, done: !s.done } : s
        );
        const updated = {
          ...t,
          subtasks: updatedSubtasks,
          lastInteractedAt: Date.now()
        };
        persistTask(updated);
        return updated;
      }
      return t;
    });
    setTasks(updatedTasks);
  };

  // Audio Playback
  const togglePlayAudio = (taskId, audioUrl) => {
    if (playingAudioId === taskId) {
      if (audioPlayerRef.current) {
        audioPlayerRef.current.pause();
      }
      setPlayingAudioId(null);
    } else {
      if (audioPlayerRef.current) {
        audioPlayerRef.current.pause();
      }
      const audio = new Audio(audioUrl);
      audioPlayerRef.current = audio;
      audio.play();
      setPlayingAudioId(taskId);
      audio.onended = () => setPlayingAudioId(null);
    }
  };

  // Helper for YouTube embed
  const getYouTubeId = (url) => {
    if (!url) return null;
    const match = url.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=))([\w-]{11})/);
    return match ? match[1] : null;
  };

  // ══════════════ FORMULA CALCULATIONS & DISPLAY SLICE ══════════════
  const activeTasks = useMemo(() => {
    return tasks.filter(t => !t.completed);
  }, [tasks]);

  const scoredActiveTasks = useMemo(() => {
    return activeTasks
      .map(t => ({
        ...t,
        _score: calculateRelevanceScore(t)
      }))
      .sort((a, b) => b._score - a._score);
  }, [activeTasks]);

  // Feed count: Minimum 3 (if available) and Maximum 5 tasks displayed
  const displayLimit = useMemo(() => {
    return calculateTopFocusCount(scoredActiveTasks.length);
  }, [scoredActiveTasks.length]);

  const feedTasks = useMemo(() => {
    return scoredActiveTasks.slice(0, displayLimit);
  }, [scoredActiveTasks, displayLimit]);

  // Directory Filtered Tasks
  const directoryTasks = useMemo(() => {
    return tasks
      .filter(t => {
        if (directoryFilter === 'active') return !t.completed;
        if (directoryFilter === 'completed') return t.completed;
        return true;
      })
      .filter(t => {
        if (!directorySearch.trim()) return true;
        const q = directorySearch.toLowerCase();
        return t.title.toLowerCase().includes(q) || 
               (t.description && t.description.toLowerCase().includes(q)) ||
               (t.tags && t.tags.some(tag => tag.toLowerCase().includes(q)));
      })
      .sort((a, b) => (b.lastInteractedAt || 0) - (a.lastInteractedAt || 0));
  }, [tasks, directoryFilter, directorySearch]);

  return (
    <div className="min-h-screen bg-black text-white flex flex-col font-sans selection:bg-white selection:text-black">
      
      {/* ────────────────── BALANCED CLEAN HEADER ────────────────── */}
      <header className="border-b border-neutral-800 bg-black/90 backdrop-blur sticky top-0 z-50 px-6 py-3">
        <div className="relative max-w-6xl mx-auto flex items-center justify-between min-h-[44px]">
          
          {/* Left Brand container & Sync Status Indicator */}
          <div className="flex items-center gap-2.5 z-10">
            {user ? (
              <div className="flex items-center gap-1.5">
                {syncStatus === 'error' ? (
                  <button
                    onClick={() => runFullSync(userRef.current)}
                    className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-red-500/10 border border-red-500/20 text-red-400 hover:text-red-300 text-[11px] font-medium transition"
                    title="Some changes failed to sync (see console). Click to retry."
                  >
                    <CloudOff size={11} />
                    <span>Sync error · Retry</span>
                  </button>
                ) : (
                  <div
                    className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-[11px] font-medium"
                    title="Supabase synced"
                  >
                    {syncStatus === 'syncing' ? (
                      <RefreshCw size={11} className="animate-spin text-emerald-400" />
                    ) : (
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                    )}
                    <span>{syncStatus === 'syncing' ? 'Syncing...' : 'Synced'}</span>
                  </div>
                )}
                {driveNeedsReconnect && (
                  <button
                    onClick={reconnectGoogleDrive}
                    className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-400 hover:text-amber-300 text-[11px] font-medium transition"
                    title="Google Drive access expired. New media won't back up until you reconnect."
                  >
                    <GoogleIcon size={11} />
                    <span>Reconnect Drive</span>
                  </button>
                )}
              </div>
            ) : (
              <div 
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-neutral-900 border border-neutral-800 text-neutral-400 text-[11px] font-medium"
                title="Local Offline Mode (IndexedDB persistent)"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-neutral-500"></span>
                <span>Local</span>
              </div>
            )}
          </div>

          {/* Centered Segmented Navigation - Absolutely centered so it NEVER moves */}
          <nav className="absolute left-1/2 -translate-x-1/2 flex items-center gap-1 bg-neutral-950 p-1.5 rounded-xl border border-neutral-800 shadow-sm z-20">
            <button 
              onClick={() => setActiveTab('feed')}
              className={`px-4 py-2 rounded-lg text-sm font-semibold transition ${
                activeTab === 'feed' 
                  ? 'bg-white text-black shadow' 
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              Task Feed
            </button>

            <button 
              onClick={() => setActiveTab('workstation')}
              className={`px-4 py-2 rounded-lg text-sm font-semibold transition ${
                activeTab === 'workstation' 
                  ? 'bg-white text-black shadow' 
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              Workstation
            </button>

            <button 
              onClick={() => setActiveTab('vault')}
              className={`px-4 py-2 rounded-lg text-sm font-semibold transition ${
                activeTab === 'vault' 
                  ? 'bg-white text-black shadow' 
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              Vault
            </button>
          </nav>

          {/* Right Header Actions */}
          <div className="flex items-center gap-2 z-10">
            {/* Toggle Directory Button */}
            {activeTab === 'feed' && (
              <button 
                onClick={() => setIsDirectoryOpen(!isDirectoryOpen)}
                title={isDirectoryOpen ? "Hide Directory" : "Show Directory"}
                className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold border transition ${
                  isDirectoryOpen 
                    ? 'bg-neutral-800 text-white border-neutral-700' 
                    : 'bg-neutral-950 hover:bg-neutral-900 text-neutral-400 hover:text-white border-neutral-800'
                }`}
              >
                {isDirectoryOpen ? <PanelRightClose size={16} /> : <PanelRightOpen size={16} />}
                <span className="hidden sm:inline">Directory ({tasks.length})</span>
              </button>
            )}

            {/* Cloud Sync & Google Auth Profile */}
            {user ? (
              <div className="relative">
                <button
                  onClick={() => setIsAuthMenuOpen(!isAuthMenuOpen)}
                  className="flex items-center gap-2 p-1 pl-2.5 pr-1.5 rounded-xl bg-neutral-950 hover:bg-neutral-900 border border-neutral-800 hover:border-neutral-700 transition text-xs"
                  title={`Signed in as ${user.email}`}
                >
                  <span className="text-neutral-300 font-medium max-w-[100px] truncate hidden md:inline">
                    {user.user_metadata?.full_name || user.email?.split('@')[0]}
                  </span>
                  {user.user_metadata?.avatar_url || user.user_metadata?.picture ? (
                    <img 
                      src={user.user_metadata.avatar_url || user.user_metadata.picture} 
                      alt="Avatar" 
                      className="w-6 h-6 rounded-lg object-cover border border-neutral-700" 
                    />
                  ) : (
                    <div className="w-6 h-6 rounded-lg bg-neutral-800 flex items-center justify-center text-[11px] font-bold text-white">
                      {(user.email?.[0] || 'U').toUpperCase()}
                    </div>
                  )}
                </button>

                {isAuthMenuOpen && (
                  <div className="absolute right-0 mt-2 w-64 bg-neutral-950 border border-neutral-800 rounded-2xl shadow-2xl p-2 z-50 text-xs">
                    <div className="px-3 py-2 border-b border-neutral-800/80 mb-1">
                      <div className="font-semibold text-white truncate">{user.user_metadata?.full_name || 'User'}</div>
                      <div className="text-neutral-400 text-[11px] truncate">{user.email}</div>
                      {driveNeedsReconnect ? (
                        <div className="flex items-center gap-1.5 mt-1.5 text-[10px] text-amber-400">
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-400"></span>
                          <span>Supabase active · Drive needs reconnect</span>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5 mt-1.5 text-[10px] text-emerald-400">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                          <span>Supabase + Drive Active</span>
                        </div>
                      )}
                    </div>

                    {driveNeedsReconnect && (
                      <button
                        onClick={() => {
                          setIsAuthMenuOpen(false);
                          reconnectGoogleDrive();
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-neutral-900 text-left text-amber-300 hover:text-amber-200 transition"
                      >
                        <GoogleIcon size={14} />
                        <span>Reconnect Google Drive</span>
                      </button>
                    )}

                    <button
                      onClick={async () => {
                        setIsAuthMenuOpen(false);
                        await runFullSync(user);
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-neutral-900 text-left text-neutral-200 hover:text-white transition"
                    >
                      <RefreshCw size={14} className={syncStatus === 'syncing' ? 'animate-spin' : ''} />
                      <span>Sync Now</span>
                    </button>

                    <button
                      onClick={async () => {
                        await signOut();
                        setIsAuthMenuOpen(false);
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-red-950/40 text-left text-red-400 hover:text-red-300 transition"
                    >
                      <LogOut size={14} />
                      <span>Sign Out</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <button
                onClick={async () => {
                  if (isSupabaseConfigured) {
                    try {
                      await signInWithGoogle();
                    } catch (err) {
                      console.error('Sign in error:', err);
                      alert(err.message);
                    }
                  } else {
                    setIsConfigModalOpen(true);
                  }
                }}
                className="flex items-center gap-2 px-3 py-2 rounded-xl bg-neutral-950 hover:bg-neutral-900 border border-neutral-800 hover:border-neutral-700 text-xs font-semibold text-white transition shadow-sm"
                title="Sign in with Google to sync across devices"
              >
                <GoogleIcon size={14} />
                <span className="hidden sm:inline">Sign In</span>
              </button>
            )}

            {/* Settings Cog Menu */}
            <div className="relative" ref={settingsRef}>
              <button 
                onClick={() => setIsSettingsOpen(!isSettingsOpen)}
                title="Settings"
                className="p-2.5 rounded-xl bg-neutral-950 hover:bg-neutral-900 border border-neutral-800 hover:border-neutral-700 text-neutral-400 hover:text-white transition"
              >
                <Settings size={18} />
              </button>

              {isSettingsOpen && (
                <div className="absolute right-0 mt-2 w-72 bg-neutral-950 border border-neutral-800 rounded-2xl shadow-2xl p-2 z-50 text-sm">
                  <div className="px-3 py-2 text-xs font-bold uppercase tracking-wider text-neutral-400 border-b border-neutral-800/80 mb-1">
                    Options & Data
                  </div>

                  <button 
                    onClick={() => {
                      handleExportBackup();
                      setIsSettingsOpen(false);
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl hover:bg-neutral-900 text-left text-neutral-200 hover:text-white transition"
                  >
                    <Download size={16} />
                    <div>
                      <div className="font-medium">Export Local Backup</div>
                      <div className="text-xs text-neutral-400">Save tasks + vault as JSON</div>
                    </div>
                  </button>

                  <label className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl hover:bg-neutral-900 text-left text-neutral-200 hover:text-white cursor-pointer transition">
                    <Upload size={16} />
                    <div>
                      <div className="font-medium">Import Backup</div>
                      <div className="text-xs text-neutral-400">Restore from JSON</div>
                    </div>
                    <input 
                      type="file" 
                      accept=".json"
                      className="hidden" 
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        // Reset so picking the same file again still fires onChange
                        e.target.value = '';
                        if (file) handleImportBackup(file);
                        setIsSettingsOpen(false);
                      }}
                    />
                  </label>

                  <ConfirmDeleteButton
                    onConfirm={async () => {
                      await clearAllTasksInDB();
                      setTasks([]);
                      setIsSettingsOpen(false);
                    }}
                    title="Clear All Data"
                    confirmTitle="Click tick to confirm clear all data"
                    confirmText="Confirm Clear All?"
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl hover:bg-red-950/40 text-left text-red-400 hover:text-red-300 transition"
                    confirmClassName="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-red-600 text-left text-white transition animate-pulse shadow-md shadow-red-950"
                    iconSize={16}
                  >
                    <div className="flex items-center gap-2.5">
                      <Trash2 size={16} />
                      <div>
                        <div className="font-medium">Clear All Data</div>
                        <div className="text-xs text-neutral-500">Reset workspace</div>
                      </div>
                    </div>
                  </ConfirmDeleteButton>
                </div>
              )}
            </div>
          </div>

        </div>
      </header>

      {/* ────────────────── MAIN SCREEN ────────────────── */}
      <main className="flex-1 max-w-6xl w-full mx-auto p-4 sm:p-6">

        {/* ═══════════ TAB 1: TASK FEED ═══════════ */}
        {activeTab === 'feed' && (
          <div className={isDirectoryOpen ? "flex flex-col lg:flex-row gap-6 items-start w-full" : "max-w-2xl mx-auto flex flex-col gap-6 w-full"}>
            
            {/* Primary Column: Input Box & Feed Cards */}
            <div className="flex-1 min-w-0 flex flex-col gap-6 w-full">

              {/* Complete Input Box */}
              <div className="bg-neutral-950 border border-neutral-800 rounded-2xl p-5 shadow-lg flex flex-col gap-3">
                
                {/* Append Banner if active */}
                {appendTaskId && (
                  <div className="flex items-center justify-between bg-neutral-900 border border-neutral-800 px-3 py-1.5 rounded-xl text-xs text-neutral-300">
                    <span>
                      Appending to: <strong className="text-white">{tasks.find(t => t.id === appendTaskId)?.title}</strong>
                    </span>
                    <button onClick={() => setAppendTaskId('')} className="text-neutral-400 hover:text-white">
                      <X size={14} />
                    </button>
                  </div>
                )}

                {/* Primary Input Line */}
                <input 
                  type="text" 
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !showAdvancedInputs) {
                      handleCreateTask();
                    }
                  }}
                  placeholder={appendTaskId ? "Add details or attachments to append..." : "Add a task or thought..."}
                  className="w-full bg-black text-white placeholder-neutral-500 text-base px-4 py-3 rounded-xl border border-neutral-800 focus:outline-none focus:border-white transition"
                />

                {/* Optional Extended Details Drawer */}
                {showAdvancedInputs && (
                  <div className="flex flex-col gap-3 pt-2 border-t border-neutral-900">
                    <textarea 
                      value={descriptionText}
                      onChange={(e) => setDescriptionText(e.target.value)}
                      placeholder="Add extended notes (optional)..."
                      rows={2}
                      className="w-full bg-black text-white placeholder-neutral-600 text-sm px-3.5 py-2.5 rounded-xl border border-neutral-800 focus:outline-none focus:border-white resize-none"
                    />

                    {/* Subtask Input */}
                    <div className="space-y-2">
                      <div className="flex gap-2">
                        <input 
                          type="text"
                          value={newSubtaskInput}
                          onChange={(e) => setNewSubtaskInput(e.target.value)}
                          onKeyDown={(e) => e.key === 'Enter' && handleAddDraftSubtask()}
                          placeholder="Add checklist step..."
                          className="flex-1 bg-black text-xs text-white placeholder-neutral-600 px-3 py-2 rounded-lg border border-neutral-800 focus:outline-none focus:border-white"
                        />
                        <button 
                          onClick={handleAddDraftSubtask}
                          className="px-3 py-2 bg-neutral-900 hover:bg-neutral-800 text-white rounded-lg text-xs font-semibold"
                        >
                          Add Step
                        </button>
                      </div>

                      {subtasksDraft.length > 0 && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          {subtasksDraft.map((st, i) => (
                            <div key={st.id} className="flex items-center gap-1.5 bg-neutral-900 px-2.5 py-1 rounded-lg text-xs text-neutral-300 border border-neutral-800">
                              <span>• {st.title}</span>
                              <button 
                                onClick={() => setSubtasksDraft(prev => prev.filter((_, idx) => idx !== i))}
                                className="text-neutral-500 hover:text-white"
                              >
                                <X size={12} />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Video URL Input */}
                    <div className="flex items-center gap-2">
                      <input 
                        type="text" 
                        value={videoLinkDraft}
                        onChange={(e) => setVideoLinkDraft(e.target.value)}
                        placeholder="Paste YouTube or Loom video URL..."
                        className="flex-1 bg-black text-xs text-white placeholder-neutral-600 px-3 py-2 rounded-lg border border-neutral-800 focus:outline-none focus:border-white"
                      />
                    </div>
                  </div>
                )}

                {/* Draft Attachments Preview */}
                {(imagesDraft.length > 0 || docsDraft.length > 0 || audioDraft) && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {audioDraft && (
                      <div className="flex items-center gap-2 bg-neutral-900 border border-neutral-800 px-3 py-1.5 rounded-xl text-xs text-white">
                        <Mic size={14} className="text-neutral-400" />
                        <span>Voice Note ({audioDraft.duration}s)</span>
                        <button onClick={() => setAudioDraft(null)} className="text-neutral-500 hover:text-white ml-1">
                          <X size={13} />
                        </button>
                      </div>
                    )}

                    {imagesDraft.map((img, i) => (
                      <div key={img.id} className="flex items-center gap-2 bg-neutral-900 border border-neutral-800 px-2.5 py-1.5 rounded-xl text-xs text-white">
                        <img src={img.url} alt="" className="h-5 w-5 object-cover rounded" />
                        <span className="truncate max-w-[100px]">{img.name}</span>
                        <button onClick={() => setImagesDraft(prev => prev.filter((_, idx) => idx !== i))} className="text-neutral-500 hover:text-white ml-1">
                          <X size={13} />
                        </button>
                      </div>
                    ))}

                    {docsDraft.map((doc, i) => (
                      <div key={doc.id} className="flex items-center gap-2 bg-neutral-900 border border-neutral-800 px-3 py-1.5 rounded-xl text-xs text-white">
                        <Paperclip size={14} className="text-neutral-400" />
                        <span className="truncate max-w-[100px]">{doc.name}</span>
                        <button onClick={() => setDocsDraft(prev => prev.filter((_, idx) => idx !== i))} className="text-neutral-500 hover:text-white ml-1">
                          <X size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {/* Live Audio Recording Visualizer & Status */}
                {isRecording && (
                  <div className="flex items-center justify-between bg-neutral-900 border border-neutral-800 p-3 rounded-xl">
                    <div className="flex items-center gap-3">
                      <div className="flex items-center gap-2 text-xs text-white font-medium">
                        <span className="h-2.5 w-2.5 rounded-full bg-red-500 animate-pulse"></span>
                        <span>{recordingSeconds}s</span>
                      </div>
                      {/* Real-time Web Audio API Canvas Visualizer */}
                      <canvas ref={canvasRef} width={140} height={24} className="rounded bg-black/40 px-1" />
                    </div>
                    
                    <div className="flex items-center gap-2">
                      <button 
                        onClick={stopRecording}
                        className="px-3 py-1 bg-white text-black text-xs font-bold rounded-lg hover:bg-neutral-200 transition"
                      >
                        Finish
                      </button>
                      <button 
                        onClick={cancelRecording}
                        className="px-2.5 py-1 text-xs text-neutral-400 hover:text-white transition"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                {/* Input Action Toolbar */}
                <div className="flex items-center justify-between pt-2">
                  <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                    
                    {/* Voice Memo Button */}
                    <button 
                      onClick={() => {
                        if (isRecording) stopRecording();
                        else startRecording();
                      }}
                      title="Record Voice Memo"
                      className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border transition ${
                        isRecording 
                          ? 'bg-red-500/20 text-red-400 border-red-500/30' 
                          : 'bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white border-neutral-800'
                      }`}
                    >
                      {isRecording ? <Square size={14} /> : <Mic size={15} />}
                      <span className="hidden sm:inline">{isRecording ? 'Stop' : 'Voice'}</span>
                    </button>

                    {/* Screenshot / Image Button */}
                    <button 
                      onClick={() => imageInputRef.current?.click()}
                      title="Attach image or paste screenshot (Ctrl+V)"
                      className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white text-xs font-medium border border-neutral-800 transition"
                    >
                      <ImageIcon size={15} />
                      <span className="hidden sm:inline">Image</span>
                    </button>
                    <input 
                      type="file" 
                      ref={imageInputRef} 
                      onChange={handleImageUpload} 
                      accept="image/*" 
                      multiple 
                      className="hidden" 
                    />

                    {/* Document / PDF Button */}
                    <button 
                      onClick={() => docInputRef.current?.click()}
                      title="Attach document or PDF"
                      className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white text-xs font-medium border border-neutral-800 transition"
                    >
                      <Paperclip size={15} />
                      <span className="hidden sm:inline">Document</span>
                    </button>
                    <input 
                      type="file" 
                      ref={docInputRef} 
                      onChange={handleDocUpload} 
                      accept=".pdf,.doc,.docx,.txt" 
                      multiple 
                      className="hidden" 
                    />

                    {/* Details / Subtask expander */}
                    <button 
                      onClick={() => setShowAdvancedInputs(!showAdvancedInputs)}
                      title="Add details or checklist"
                      className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border transition ${
                        showAdvancedInputs 
                          ? 'bg-neutral-800 text-white border-neutral-700' 
                          : 'bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white border-neutral-800'
                      }`}
                    >
                      <ListPlus size={15} />
                      <span className="hidden sm:inline">Details</span>
                    </button>

                    {/* Append Shortcut Button */}
                    <div className="relative">
                      <button 
                        onClick={() => setShowAppendPicker(!showAppendPicker)}
                        title="Append note to an existing task"
                        className={`flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-medium border transition ${
                          appendTaskId 
                            ? 'bg-white text-black border-white' 
                            : 'bg-neutral-900 hover:bg-neutral-800 text-neutral-400 hover:text-white border-neutral-800'
                        }`}
                      >
                        <Hash size={14} />
                        <span className="hidden sm:inline">Append</span>
                      </button>

                      {showAppendPicker && (
                        <div className="absolute left-0 mt-2 w-64 bg-neutral-950 border border-neutral-800 rounded-xl shadow-2xl p-2 z-50 text-xs">
                          <div className="font-bold text-neutral-400 px-2 py-1 uppercase tracking-wider text-[10px]">
                            Append to:
                          </div>
                          <div className="max-h-48 overflow-y-auto space-y-1 mt-1">
                            {tasks.filter(t => !t.completed).map(t => (
                              <button 
                                key={t.id}
                                onClick={() => {
                                  setAppendTaskId(t.id);
                                  setShowAppendPicker(false);
                                }}
                                className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-neutral-900 text-neutral-200 hover:text-white truncate transition"
                              >
                                {t.title}
                              </button>
                            ))}
                            {tasks.filter(t => !t.completed).length === 0 && (
                              <div className="text-neutral-500 p-2 text-center">No active tasks</div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                  </div>

                  {/* Centered, Premium Add Button */}
                  <button 
                    onClick={handleCreateTask}
                    className="px-6 py-2.5 bg-white text-black font-semibold text-sm rounded-xl shadow-lg hover:bg-neutral-200 active:scale-95 transition-all flex items-center justify-center gap-2"
                  >
                    <Plus size={16} />
                    <span>{appendTaskId ? "Append" : "Add"}</span>
                  </button>
                </div>

              </div>

              {/* Feed Cards List (Clean, No Headings) */}
              <div className="flex flex-col gap-4">
                {feedTasks.map((task) => (
                  <article 
                    key={task.id}
                    className="bg-neutral-950 border border-neutral-800 hover:border-neutral-700 rounded-2xl p-5 transition flex gap-3.5 items-start group shadow-sm"
                  >
                    {/* Compact, Non-Stretched Downvote Button */}
                    <button 
                      onClick={() => handleDownvote(task.id)}
                      title="Demote / Lower in feed"
                      className="self-start p-2 rounded-xl bg-black border border-neutral-800 hover:border-neutral-700 text-neutral-400 hover:text-white transition flex items-center justify-center"
                    >
                      <ArrowDown size={16} />
                    </button>

                    {/* Card Main Body */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-3">
                        <span className="text-xs text-neutral-400">
                          {formatTimeAgo(task.createdAt)}
                        </span>

                        <div className="flex items-center gap-1.5">
                          <button 
                            onClick={() => {
                              setSelectedTaskId(task.id);
                              setActiveTab('workstation');
                            }}
                            title="Inspect in Workstation"
                            className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-900 transition"
                          >
                            <Eye size={16} />
                          </button>
                          <button 
                            onClick={() => handleToggleComplete(task.id)}
                            title="Mark Complete"
                            className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-900 transition"
                          >
                            <CheckCircle2 size={18} />
                          </button>
                        </div>
                      </div>

                      <h3 className="text-lg font-bold text-white mt-1 leading-snug">
                        {task.title}
                      </h3>

                      {task.description && (
                        <p className="text-sm text-neutral-400 mt-1.5 line-clamp-3 leading-relaxed whitespace-pre-wrap">
                          {task.description}
                        </p>
                      )}

                      {/* YouTube Embed Player */}
                      {task.videoLink && getYouTubeId(task.videoLink) && (
                        <div className="mt-3 rounded-xl overflow-hidden aspect-video border border-neutral-800 bg-black">
                          <iframe 
                            src={`https://www.youtube.com/embed/${getYouTubeId(task.videoLink)}`}
                            title="Video"
                            className="w-full h-full"
                            allowFullScreen
                          />
                        </div>
                      )}

                      {/* Other Video Link */}
                      {task.videoLink && !getYouTubeId(task.videoLink) && (
                        <div className="mt-2.5">
                          <a 
                            href={task.videoLink} 
                            target="_blank" 
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-neutral-900 border border-neutral-800 text-xs text-neutral-300 hover:text-white underline"
                          >
                            <Video size={13} />
                            <span>Open Video Link</span>
                          </a>
                        </div>
                      )}

                      {/* Working Audio Waveform Player / Audio Memos */}
                      {((task.audios && task.audios.length > 0) || task.audioUrl) && (() => {
                        const feedAudios = (task.audios && task.audios.length > 0)
                          ? task.audios
                          : [{ id: 'audio-legacy-' + task.id, name: 'Voice Note', url: task.audioUrl, duration: task.audioDuration || 1 }];
                        return (
                          <div className="mt-3 space-y-2">
                            {feedAudios.map((aItem, aIdx) => {
                              const audioKey = aItem.id || `${task.id}-aud-${aIdx}`;
                              const isPlaying = playingAudioId === audioKey;
                              return (
                                <div key={audioKey} className="p-3 bg-black border border-neutral-800 rounded-xl flex items-center justify-between gap-3">
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <button 
                                      onClick={() => togglePlayAudio(audioKey, aItem.url)}
                                      className="p-2 rounded-lg bg-white text-black hover:bg-neutral-200 transition shrink-0"
                                    >
                                      {isPlaying ? <Pause size={14} /> : <Play size={14} />}
                                    </button>
                                    <div className="text-xs truncate">
                                      <span className="font-semibold text-white truncate">{aItem.name || 'Voice Note'}</span>
                                      {aItem.duration > 0 && <span className="text-neutral-500 ml-2 font-mono">({aItem.duration}s)</span>}
                                    </div>
                                  </div>
                                  <span className="text-[11px] text-neutral-500 font-mono shrink-0">
                                    {isPlaying ? 'Playing...' : 'Audio ready'}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        );
                      })()}

                      {/* Real Image Thumbnails in Feed */}
                      {task.images && task.images.length > 0 && (
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-3">
                          {task.images.map((img, idx) => (
                            <img 
                              key={idx} 
                              src={img.url} 
                              alt={img.name} 
                              onClick={() => setStudioItem({ ...img, type: 'image' })}
                              className="h-28 w-full object-cover rounded-xl border border-neutral-800 hover:border-neutral-600 cursor-pointer transition"
                            />
                          ))}
                        </div>
                      )}

                      {/* Document Attachments */}
                      {task.documents && task.documents.length > 0 && (
                        <div className="flex items-center gap-2 mt-2.5 flex-wrap">
                          {task.documents.map((doc, idx) => (
                            <div 
                              key={idx}
                              onClick={() => setStudioItem(doc)}
                              className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-neutral-900 border border-neutral-800 hover:border-neutral-700 text-neutral-200 hover:text-white text-xs font-medium cursor-pointer transition"
                            >
                              <Paperclip size={13} />
                              <span className="truncate max-w-[140px]">{doc.name}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Tags */}
                      {task.tags && task.tags.length > 0 && (
                        <div className="flex items-center gap-1.5 mt-2.5 flex-wrap">
                          {task.tags.map((t) => (
                            <span key={t} className="text-xs text-neutral-400 bg-neutral-900 px-2 py-0.5 rounded-md border border-neutral-800">
                              #{t}
                            </span>
                          ))}
                        </div>
                      )}

                      {/* Inline Subtasks */}
                      {task.subtasks && task.subtasks.length > 0 && (
                        <div className="mt-3.5 pt-3 border-t border-neutral-800/80 space-y-2">
                          {task.subtasks.map((sub) => (
                            <div key={sub.id} className="flex items-center gap-2.5 text-sm text-neutral-300">
                              <input 
                                type="checkbox" 
                                checked={sub.done} 
                                onChange={() => handleToggleSubtask(task.id, sub.id)}
                                className="h-4 w-4 rounded border-neutral-700 bg-black text-white cursor-pointer" 
                              />
                              <span className={sub.done ? 'line-through text-neutral-500' : ''}>
                                {sub.title}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                    </div>
                  </article>
                ))}

                {/* Empty State */}
                {feedTasks.length === 0 && (
                  <div className="bg-neutral-950 border border-dashed border-neutral-800 rounded-2xl p-10 text-center flex flex-col items-center justify-center gap-3">
                    <CheckCircle2 size={32} className="text-neutral-600" />
                    <div>
                      <h3 className="font-bold text-white text-base">Your feed is clear</h3>
                      <p className="text-sm text-neutral-500 mt-1 max-w-sm">
                        Capture a task, voice memo, or screenshot above. Important tasks float here automatically.
                      </p>
                    </div>
                  </div>
                )}
              </div>

            </div>

            {/* ── RIGHT COLUMN: TOGGLEABLE & RESIZABLE TASK DIRECTORY ── */}
            {isDirectoryOpen && (
              <>
                {/* Draggable Vertical Splitter Divider */}
                <div 
                  onMouseDown={handleFeedDirectoryResizeStart}
                  className="w-1.5 hover:w-2 bg-neutral-800 hover:bg-neutral-600 active:bg-white cursor-col-resize rounded-full self-stretch select-none transition-all hidden lg:block shrink-0"
                  title="Drag to resize directory column width"
                />

                <div style={{ width: `${feedDirectoryWidth}px` }} className="shrink-0 flex flex-col gap-4 max-w-full">
                  <div className="bg-neutral-950 border border-neutral-800 rounded-2xl p-5 flex flex-col gap-3.5 sticky top-20">
                    
                    {/* Search Bar */}
                    <div className="relative">
                      <Search size={16} className="absolute left-3.5 top-3 text-neutral-500" />
                      <input 
                        type="text" 
                        value={directorySearch}
                        onChange={(e) => setDirectorySearch(e.target.value)}
                        placeholder="Search directory..."
                        className="w-full bg-black text-white placeholder-neutral-500 text-sm pl-10 pr-4 py-2.5 rounded-xl border border-neutral-800 focus:outline-none focus:border-white transition"
                      />
                    </div>

                    {/* Filter Tabs */}
                    <div className="flex items-center gap-1.5 bg-black p-1 rounded-xl border border-neutral-800 text-xs">
                      <button 
                        onClick={() => setDirectoryFilter('active')}
                        className={`flex-1 py-1.5 rounded-lg font-medium transition ${
                          directoryFilter === 'active' ? 'bg-neutral-800 text-white' : 'text-neutral-400 hover:text-white'
                        }`}
                      >
                        Active ({activeTasks.length})
                      </button>
                      <button 
                        onClick={() => setDirectoryFilter('completed')}
                        className={`flex-1 py-1.5 rounded-lg font-medium transition ${
                          directoryFilter === 'completed' ? 'bg-neutral-800 text-white' : 'text-neutral-400 hover:text-white'
                        }`}
                      >
                        Done ({tasks.filter(t => t.completed).length})
                      </button>
                      <button 
                        onClick={() => setDirectoryFilter('all')}
                        className={`flex-1 py-1.5 rounded-lg font-medium transition ${
                          directoryFilter === 'all' ? 'bg-neutral-800 text-white' : 'text-neutral-400 hover:text-white'
                        }`}
                      >
                        All ({tasks.length})
                      </button>
                    </div>

                    {/* Task List */}
                    <div className="flex flex-col gap-2 max-h-[550px] overflow-y-auto pr-1">
                      {directoryTasks.map((t) => (
                        <div 
                          key={t.id}
                          className="bg-black border border-neutral-800/80 hover:border-neutral-700 rounded-xl p-3 flex items-start justify-between gap-3 transition group"
                        >
                          <div className="flex items-start gap-2.5 min-w-0">
                            <button 
                              onClick={() => handleToggleComplete(t.id)}
                              className="mt-0.5 text-neutral-500 hover:text-white"
                            >
                              <CheckCircle2 size={16} className={t.completed ? 'text-white' : ''} />
                            </button>
                            <div className="min-w-0">
                              <h4 className={`text-sm font-semibold truncate ${t.completed ? 'line-through text-neutral-500' : 'text-neutral-200'}`}>
                                {t.title}
                              </h4>
                              <div className="flex items-center gap-2 mt-1 text-[11px] text-neutral-500">
                                <span>{formatTimeAgo(t.createdAt)}</span>
                                {t.audioUrl && <span>• Voice</span>}
                                {t.images?.length > 0 && <span>• Image</span>}
                                {t.documents?.length > 0 && <span>• Doc</span>}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 opacity-80 group-hover:opacity-100">
                            {!t.completed && (
                              <button 
                                onClick={() => handleDownvote(t.id)}
                                title="Demote"
                                className="p-1 rounded hover:bg-neutral-900 text-neutral-500 hover:text-white"
                              >
                                <ArrowDown size={14} />
                              </button>
                            )}
                            <button 
                              onClick={() => {
                                setSelectedTaskId(t.id);
                                setActiveTab('workstation');
                              }}
                              title="Open in Workstation"
                              className="p-1 rounded hover:bg-neutral-900 text-neutral-500 hover:text-white"
                            >
                              <Eye size={14} />
                            </button>
                            <ConfirmDeleteButton 
                              onConfirm={() => removeTask(t.id)}
                              title="Delete"
                              confirmTitle="Click tick to confirm delete"
                              className="p-1 rounded hover:bg-neutral-900 text-neutral-500 hover:text-red-400 transition"
                              confirmClassName="p-1 rounded bg-red-600 text-white animate-pulse transition"
                              iconSize={14}
                            />
                          </div>
                        </div>
                      ))}

                      {directoryTasks.length === 0 && (
                        <div className="text-center py-8 text-neutral-500 text-xs">
                          No tasks found in directory
                        </div>
                      )}
                    </div>

                  </div>
                </div>
              </>
            )}

          </div>
        )}

        {/* ═══════════ TAB 2: WORKSTATION VIEW (DEEP STUDIO) ═══════════ */}
        {activeTab === 'workstation' && (
          <div className="bg-neutral-950 border border-neutral-800 rounded-2xl p-4 sm:p-6 min-h-[720px] flex flex-col gap-5 shadow-2xl">
            
            {/* Top Bar inside Workstation (Clean, No Redundant Headings) */}
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <button 
                onClick={() => setIsWorkstationSidebarOpen(!isWorkstationSidebarOpen)}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                  isWorkstationSidebarOpen 
                    ? 'bg-neutral-800 text-white border-neutral-700' 
                    : 'bg-neutral-900 hover:bg-neutral-800 text-neutral-400 hover:text-white border-neutral-800'
                }`}
              >
                {isWorkstationSidebarOpen ? <PanelRightClose size={15} /> : <PanelRightOpen size={15} />}
                <span>Tasks ({tasks.length})</span>
              </button>

              <button 
                onClick={() => setActiveTab('feed')}
                className="px-4 py-1.5 bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 hover:border-neutral-700 rounded-xl text-xs sm:text-sm font-semibold transition"
              >
                Back to Feed
              </button>
            </div>

            {/* Main Workstation Layout (Resizable Columns & Dynamic Splitters) */}
            <div className="flex flex-col lg:flex-row gap-4 flex-1 items-start w-full">
              
              {/* ── PANEL 1: TASK SELECTOR (TOGGLEABLE & RESIZABLE) ── */}
              {isWorkstationSidebarOpen && (
                <>
                  <div 
                    style={{ width: `${workstationSidebarWidth}px` }}
                    className="shrink-0 bg-black border border-neutral-800 rounded-xl p-3 flex flex-col gap-2.5 sticky top-20 max-h-[640px]"
                  >
                  
                  {/* Task search (no redundant heading) */}
                  <div className="relative">
                    <Search size={14} className="absolute left-3 top-2.5 text-neutral-500" />
                    <input 
                      type="text" 
                      value={directorySearch}
                      onChange={(e) => setDirectorySearch(e.target.value)}
                      placeholder="Search tasks..."
                      className="w-full bg-neutral-950 text-white placeholder-neutral-500 text-xs pl-8 pr-3 py-2 rounded-lg border border-neutral-800 focus:outline-none focus:border-white transition"
                    />
                  </div>

                  {/* Filter chips */}
                  <div className="flex items-center gap-1 text-[11px] bg-neutral-950 p-1 rounded-lg border border-neutral-800">
                    <button 
                      onClick={() => setDirectoryFilter('active')}
                      className={`flex-1 py-1 rounded font-medium transition ${
                        directoryFilter === 'active' ? 'bg-neutral-800 text-white' : 'text-neutral-400 hover:text-white'
                      }`}
                    >
                      Active
                    </button>
                    <button 
                      onClick={() => setDirectoryFilter('completed')}
                      className={`flex-1 py-1 rounded font-medium transition ${
                        directoryFilter === 'completed' ? 'bg-neutral-800 text-white' : 'text-neutral-400 hover:text-white'
                      }`}
                    >
                      Done
                    </button>
                    <button 
                      onClick={() => setDirectoryFilter('all')}
                      className={`flex-1 py-1 rounded font-medium transition ${
                        directoryFilter === 'all' ? 'bg-neutral-800 text-white' : 'text-neutral-400 hover:text-white'
                      }`}
                    >
                      All
                    </button>
                  </div>

                  {/* Task List */}
                  <div className="flex flex-col gap-1.5 overflow-y-auto max-h-[480px] pr-1">
                    {directoryTasks.map(t => {
                      const isSelected = selectedTaskId === t.id;
                      const tSteps = (t.phases && t.phases.length > 0)
                        ? t.phases.flatMap(p => p.subtasks || [])
                        : (t.subtasks || []);
                      const totalSteps = tSteps.length;
                      const doneSteps = tSteps.filter(s => s.done).length;
                      
                      return (
                        <button
                          key={t.id}
                          onClick={() => setSelectedTaskId(t.id)}
                          className={`text-left p-2.5 rounded-lg border transition flex flex-col gap-1 ${
                            isSelected 
                              ? 'bg-neutral-900 border-white text-white shadow-sm' 
                              : 'bg-neutral-950/70 border-neutral-800/80 hover:border-neutral-700 text-neutral-300'
                          }`}
                        >
                          <span className={`text-xs font-semibold truncate ${t.completed ? 'line-through text-neutral-500' : ''}`}>
                            {t.title}
                          </span>

                          <div className="flex items-center justify-between text-[10px] text-neutral-500">
                            <span>{formatTimeAgo(t.createdAt)}</span>
                            {totalSteps > 0 && (
                              <span className="font-mono">{doneSteps}/{totalSteps} steps</span>
                            )}
                          </div>
                        </button>
                      );
                    })}

                    {directoryTasks.length === 0 && (
                      <div className="text-center py-6 text-neutral-500 text-xs">
                        No tasks in this filter
                      </div>
                    )}
                  </div>
                </div>

                {/* Draggable Vertical Splitter Handle */}
                <div 
                  onMouseDown={handleSidebarResizeStart}
                  className="w-1.5 hover:w-2 bg-neutral-800 hover:bg-neutral-600 active:bg-white cursor-col-resize rounded-full self-stretch select-none transition-all hidden lg:block shrink-0"
                  title="Drag to resize task sidebar"
                />
              </>
            )}

              {/* ── PANEL 2 & 3: ACTIVE TASK WORKBENCH ── */}
              {selectedTaskId ? (
                (() => {
                  const current = tasks.find(t => t.id === selectedTaskId);
                  if (!current) return <p className="flex-1 text-neutral-500">Task not found.</p>;

                  // Initialize phases if none exist
                  const taskPhases = (current.phases && current.phases.length > 0)
                    ? current.phases
                    : (current.subtasks && current.subtasks.length > 0 ? [
                        { id: 'default-p1', name: 'Checkpoints', subtasks: current.subtasks }
                      ] : []);

                  // Overall progress: Single source of truth from taskPhases (or current.subtasks if no phases)
                  const allSubtasks = taskPhases.length > 0
                    ? taskPhases.flatMap(p => p.subtasks || [])
                    : (current.subtasks || []);
                  const totalSubtasks = allSubtasks.length;
                  const completedSubtasks = allSubtasks.filter(s => s.done).length;
                  const progressPct = totalSubtasks > 0 ? Math.round((completedSubtasks / totalSubtasks) * 100) : 0;

                  // Update task helper
                  const updateCurrentTask = (patch) => {
                    const updated = {
                      ...current,
                      ...patch,
                      lastInteractedAt: Date.now()
                    };
                    persistTask(updated);
                    setTasks(prev => prev.map(t => t.id === current.id ? updated : t));
                  };

                  // Update phases helper: keeps phases & subtasks perfectly in sync with zero ghost steps
                  const updatePhases = (updatedPhases) => {
                    const flattened = updatedPhases.flatMap(p => p.subtasks || []);
                    updateCurrentTask({
                      phases: updatedPhases,
                      subtasks: flattened
                    });
                  };

                  return (
                    <div className="flex-1 min-w-0 grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
                      
                      {/* CENTER: ACTION & PHASED ROADMAPS */}
                      <div className="xl:col-span-7 bg-black border border-neutral-800 rounded-xl p-5 flex flex-col gap-5 shadow-sm">
                        
                        {/* Task Title & Mark Done Button on the Top Right */}
                        <div className="flex items-center justify-between gap-3 border-b border-neutral-800/80 pb-3 flex-wrap sm:flex-nowrap">
                          
                          {/* Clear, Prominent Editable Task Name Container */}
                          <div className="flex-1 flex items-center gap-2.5 bg-neutral-950 hover:bg-neutral-900 focus-within:bg-neutral-900 border border-neutral-800 hover:border-neutral-700 focus-within:border-white rounded-xl px-3.5 py-2 transition group shadow-sm min-w-[240px]">
                            <Pencil size={16} className="text-neutral-500 group-hover:text-white group-focus-within:text-white shrink-0 transition" />
                            <input 
                              type="text" 
                              value={current.title}
                              onChange={(e) => updateCurrentTask({ title: e.target.value })}
                              placeholder="Task Name (click to edit)..."
                              className="w-full bg-transparent text-lg sm:text-xl font-bold text-white placeholder-neutral-500 focus:outline-none"
                            />
                          </div>

                          <button 
                            onClick={() => updateCurrentTask({ completed: !current.completed, completedAt: !current.completed ? Date.now() : null })}
                            className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold border transition shrink-0 ${
                              current.completed 
                                ? 'bg-white text-black border-white shadow' 
                                : 'bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white border-neutral-800'
                            }`}
                          >
                            <CheckCircle2 size={16} />
                            <span>{current.completed ? "Done" : "Mark Done"}</span>
                          </button>
                        </div>

                        {/* Overall Progress Bar */}
                        {totalSubtasks > 0 && (
                          <div className="flex flex-col gap-1.5">
                            <div className="flex items-center justify-between text-xs text-neutral-400">
                              <span>Overall Progress</span>
                              <span className="font-mono text-white font-semibold">{completedSubtasks} of {totalSubtasks} steps ({progressPct}%)</span>
                            </div>
                            <div className="w-full bg-neutral-900 h-1.5 rounded-full overflow-hidden">
                              <div 
                                className="bg-white h-full transition-all duration-300"
                                style={{ width: `${progressPct}%` }}
                              ></div>
                            </div>
                          </div>
                        )}

                        {/* Phased Roadmaps Section */}
                        <div className="flex flex-col gap-3.5">
                          <div className="flex items-center justify-between">
                            <h3 className="font-bold text-sm text-white uppercase tracking-wider">
                              Phased Roadmaps
                            </h3>

                            {!isAddingPhase && (
                              <button 
                                onClick={() => setIsAddingPhase(true)}
                                className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white border border-neutral-800 transition flex items-center gap-1"
                              >
                                <Plus size={13} />
                                <span>Add Phase</span>
                              </button>
                            )}
                          </div>

                          {/* In-App Phase Creator (No Browser Prompt) */}
                          {isAddingPhase && (
                            <div className="bg-neutral-900 border border-neutral-700 p-2.5 rounded-xl flex items-center gap-2">
                              <input 
                                type="text"
                                autoFocus
                                value={newPhaseName}
                                onChange={(e) => setNewPhaseName(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' && newPhaseName.trim()) {
                                    const updatedPhases = [
                                      ...taskPhases,
                                      { id: 'phase-' + Date.now(), name: newPhaseName.trim(), subtasks: [] }
                                    ];
                                    updatePhases(updatedPhases);
                                    setNewPhaseName('');
                                    setIsAddingPhase(false);
                                  }
                                  if (e.key === 'Escape') {
                                    setIsAddingPhase(false);
                                    setNewPhaseName('');
                                  }
                                }}
                                placeholder="Phase title (e.g. Phase 2: Execution)..."
                                className="flex-1 bg-black text-xs text-white px-3 py-1.5 rounded-lg border border-neutral-800 focus:outline-none focus:border-white"
                              />
                              <button 
                                onClick={() => {
                                  if (newPhaseName.trim()) {
                                    const updatedPhases = [
                                      ...taskPhases,
                                      { id: 'phase-' + Date.now(), name: newPhaseName.trim(), subtasks: [] }
                                    ];
                                    updatePhases(updatedPhases);
                                    setNewPhaseName('');
                                    setIsAddingPhase(false);
                                  }
                                }}
                                className="px-3 py-1.5 bg-white text-black text-xs font-bold rounded-lg hover:bg-neutral-200"
                              >
                                Add
                              </button>
                              <button 
                                onClick={() => {
                                  setIsAddingPhase(false);
                                  setNewPhaseName('');
                                }}
                                className="px-2 py-1.5 text-xs text-neutral-400 hover:text-white"
                              >
                                Cancel
                              </button>
                            </div>
                          )}

                          {/* Phases List */}
                          <div className="space-y-4">
                            {taskPhases.map((phase, pIdx) => {
                              const pTotal = phase.subtasks?.length || 0;
                              const pDone = phase.subtasks?.filter(s => s.done)?.length || 0;

                              return (
                                <div key={phase.id || pIdx} className="bg-neutral-950 border border-neutral-800 rounded-xl p-3.5 flex flex-col gap-3">
                                  <div className="flex items-center justify-between border-b border-neutral-900 pb-2">
                                    <div className="flex items-center gap-2">
                                      <span className="font-semibold text-xs text-white">{phase.name}</span>
                                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-neutral-900 text-neutral-400">
                                        {pDone}/{pTotal}
                                      </span>
                                    </div>
                                    <ConfirmDeleteButton 
                                      onConfirm={() => {
                                        const updatedPhases = taskPhases.filter((_, idx) => idx !== pIdx);
                                        updatePhases(updatedPhases);
                                      }}
                                      title={`Remove phase "${phase.name}"`}
                                      confirmTitle="Click tick to confirm phase removal"
                                      className="text-neutral-500 hover:text-red-400 p-1 transition"
                                      confirmClassName="bg-red-600 text-white rounded p-1 animate-pulse transition"
                                      iconSize={12}
                                    />
                                  </div>

                                  {/* Subtasks inside this phase */}
                                  <div className="space-y-2">
                                    {(phase.subtasks || []).map((st, sIdx) => (
                                      <div key={st.id || sIdx} className="flex items-center justify-between gap-2 text-xs text-neutral-300 group">
                                        <div className="flex items-center gap-2 min-w-0">
                                          <input 
                                            type="checkbox"
                                            checked={st.done}
                                            onChange={() => {
                                              const updatedPhases = [...taskPhases];
                                              updatedPhases[pIdx].subtasks[sIdx].done = !st.done;
                                              updatePhases(updatedPhases);
                                            }}
                                            className="h-3.5 w-3.5 rounded border-neutral-700 bg-black text-white cursor-pointer"
                                          />
                                          <span className={st.done ? 'line-through text-neutral-500 truncate' : 'truncate'}>
                                            {st.title}
                                          </span>
                                        </div>

                                        <button 
                                          onClick={() => {
                                            const updatedPhases = [...taskPhases];
                                            updatedPhases[pIdx].subtasks = updatedPhases[pIdx].subtasks.filter((_, idx) => idx !== sIdx);
                                            updatePhases(updatedPhases);
                                          }}
                                          className="text-neutral-600 hover:text-red-400 opacity-0 group-hover:opacity-100 transition p-0.5"
                                        >
                                          <X size={12} />
                                        </button>
                                      </div>
                                    ))}

                                    {/* Add step input */}
                                    <div className="flex gap-1.5 pt-1">
                                      <input 
                                        type="text" 
                                        placeholder={`Add step to ${phase.name}...`}
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter' && e.target.value.trim()) {
                                            const updatedPhases = [...taskPhases];
                                            if (!updatedPhases[pIdx].subtasks) updatedPhases[pIdx].subtasks = [];
                                            updatedPhases[pIdx].subtasks.push({
                                              id: Date.now().toString() + Math.random().toString(),
                                              title: e.target.value.trim(),
                                              done: false
                                            });
                                            updatePhases(updatedPhases);
                                            e.target.value = '';
                                          }
                                        }}
                                        className="flex-1 bg-black text-xs text-white placeholder-neutral-600 px-2.5 py-1.5 rounded-lg border border-neutral-800 focus:outline-none focus:border-white"
                                      />
                                    </div>
                                  </div>
                                </div>
                              );
                            })}

                            {taskPhases.length === 0 && (
                              <div className="text-center py-4 text-xs text-neutral-500 border border-dashed border-neutral-800 rounded-xl">
                                No phases added. Click "Add Phase" above to organize steps.
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Obsidian-Style Live Preview Scratchpad & Notes */}
                        <ObsidianLiveEditor 
                          value={current.description || ''} 
                          onChange={(val) => updateCurrentTask({ description: val })} 
                        />

                      </div>

                      {/* RIGHT: INTERACTIVE REFERENCE DOCK */}
                      <div className="xl:col-span-5 bg-black border border-neutral-800 rounded-xl p-5 flex flex-col gap-5 sticky top-20 max-h-[640px] overflow-y-auto">
                        
                        {/* Reference Dock Header with "+ Add Reference" from Vault */}
                        <div className="flex items-center justify-between border-b border-neutral-800 pb-2.5">
                          <h3 className="font-bold text-sm text-white uppercase tracking-wider flex items-center gap-2">
                            <Paperclip size={15} />
                            <span>Reference Dock</span>
                          </h3>

                          <button 
                            onClick={() => setIsVaultPickerOpen(true)}
                            title="Add existing reference from Vault"
                            className="px-2.5 py-1 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white border border-neutral-800 rounded-lg text-xs font-medium transition flex items-center gap-1.5"
                          >
                            <Plus size={13} />
                            <span>Add Reference</span>
                          </button>
                        </div>

                        {/* Normalized taskAudios list */}
                        {(() => {
                          const taskAudios = (current.audios && current.audios.length > 0)
                            ? current.audios
                            : (current.audioUrl ? [{
                                id: 'audio-legacy-' + current.id,
                                name: 'Voice Memo',
                                url: current.audioUrl,
                                duration: current.audioDuration || 1,
                                createdAt: current.createdAt || Date.now()
                              }] : []);

                          return (
                            <>
                              {/* Audio Memos in Dock (Multi-Audio Support with Unlink vs Delete) */}
                              <div className="flex flex-col gap-2.5">
                                <div className="flex items-center justify-between text-xs font-semibold text-neutral-400">
                                  <span>Audio Memos ({taskAudios.length})</span>
                                  
                                  <div className="flex items-center gap-1.5">
                                    {/* Upload Audio File(s) */}
                                    <label className="cursor-pointer px-2 py-1 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white border border-neutral-800 rounded-md text-[11px] font-medium transition">
                                      + Upload
                                      <input 
                                        type="file" 
                                        accept="audio/*" 
                                        multiple
                                        className="hidden"
                                        onChange={async (e) => {
                                          const fileList = e.target.files;
                                          if (fileList && fileList.length > 0) {
                                            const parsed = await readFilesAsDataURLs(fileList);
                                            const newItems = parsed.map((f, idx) => ({
                                              id: 'audio-up-' + Date.now() + '-' + idx,
                                              name: f.name,
                                              url: f.url,
                                              duration: 0,
                                              createdAt: Date.now()
                                            }));
                                            const updatedAudios = [...taskAudios, ...newItems];
                                            updateCurrentTask({
                                              audios: updatedAudios,
                                              audioUrl: updatedAudios[0]?.url || null,
                                              audioDuration: updatedAudios[0]?.duration || 0
                                            });
                                            for (const item of newItems) {
                                              await registerAssetToVault(item, current.title);
                                            }
                                          }
                                          e.target.value = '';
                                        }}
                                      />
                                    </label>

                                    {/* Record Live Audio */}
                                    <button 
                                      onClick={() => {
                                        if (isRecording) {
                                          stopRecording();
                                        } else {
                                          startRecording();
                                        }
                                      }}
                                      className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition ${
                                        isRecording 
                                          ? 'bg-red-500/20 text-red-400 border-red-500/40' 
                                          : 'bg-neutral-900 text-neutral-300 hover:text-white border-neutral-800'
                                      }`}
                                    >
                                      <Mic size={12} />
                                      <span>{isRecording ? "Stop" : "+ Record"}</span>
                                    </button>
                                  </div>
                                </div>

                                {isRecording && (
                                  <div className="p-2.5 bg-neutral-950 border border-neutral-800 rounded-lg flex items-center justify-between text-xs text-white animate-pulse">
                                    <span>Recording ({recordingSeconds}s)...</span>
                                    <button 
                                      onClick={() => {
                                        stopRecording();
                                        setTimeout(async () => {
                                          if (audioDraft) {
                                            const newAudioItem = {
                                              id: 'audio-rec-' + Date.now(),
                                              name: `Voice Memo ${taskAudios.length + 1}`,
                                              url: audioDraft.url,
                                              duration: audioDraft.duration,
                                              createdAt: Date.now()
                                            };
                                            const updatedAudios = [...taskAudios, newAudioItem];
                                            updateCurrentTask({
                                              audios: updatedAudios,
                                              audioUrl: updatedAudios[0]?.url || null,
                                              audioDuration: updatedAudios[0]?.duration || 0
                                            });
                                            await registerAssetToVault(newAudioItem, current.title);
                                          }
                                        }, 300);
                                      }} 
                                      className="text-xs bg-white text-black px-2 py-0.5 rounded font-bold"
                                    >
                                      Save
                                    </button>
                                  </div>
                                )}

                                {taskAudios.length > 0 ? (
                                  <div className="space-y-2">
                                    {taskAudios.map((audio, aIdx) => (
                                      <div key={audio.id || aIdx} className="p-3 bg-neutral-950 border border-neutral-800 rounded-xl flex flex-col gap-2">
                                        <div className="flex items-center justify-between text-xs text-white">
                                          <div className="flex items-center gap-2 truncate">
                                            <Volume2 size={13} className="text-neutral-400 shrink-0" />
                                            <span className="font-semibold truncate">{audio.name || `Voice Memo ${aIdx + 1}`}</span>
                                            {audio.duration > 0 && <span className="text-neutral-500 shrink-0 font-mono">({audio.duration}s)</span>}
                                          </div>
                                          
                                          {/* Unlink vs Delete Buttons */}
                                          <div className="flex items-center gap-1 shrink-0">
                                            <button 
                                              onClick={() => {
                                                // Unlink from this task (keeps in Vault)
                                                const updated = taskAudios.filter((_, idx) => idx !== aIdx);
                                                updateCurrentTask({
                                                  audios: updated,
                                                  audioUrl: updated[0]?.url || null,
                                                  audioDuration: updated[0]?.duration || 0
                                                });
                                              }}
                                              className="p-1 rounded text-neutral-400 hover:text-white hover:bg-neutral-900 transition flex items-center gap-1 text-[11px]"
                                              title="Unlink from task (keeps in Vault)"
                                            >
                                              <Link2Off size={13} />
                                              <span className="hidden sm:inline">Unlink</span>
                                            </button>
                                            <ConfirmDeleteButton 
                                              onConfirm={async () => {
                                                // Delete permanently from Vault & all tasks
                                                const updated = taskAudios.filter((_, idx) => idx !== aIdx);
                                                updateCurrentTask({
                                                  audios: updated,
                                                  audioUrl: updated[0]?.url || null,
                                                  audioDuration: updated[0]?.duration || 0
                                                });
                                                const aId = audio.id;
                                                setTasks(prev => prev.map(t => {
                                                  if (t.id === current.id) return { ...t, audios: updated, audioUrl: updated[0]?.url || null };
                                                  const filtered = (t.audios || []).filter(a => a.id !== aId && a.url !== audio.url);
                                                  if (filtered.length !== (t.audios || []).length) {
                                                    const up = { ...t, audios: filtered, audioUrl: filtered[0]?.url || null };
                                                    persistTask(up);
                                                    return up;
                                                  }
                                                  return t;
                                                }));
                                                if (aId) {
                                                  await deleteVaultAssetFromDB(aId);
                                                  setVaultAssets(prev => prev.filter(v => v.id !== aId));
                                                  syncSingleVaultDelete(aId, userRef.current);
                                                }
                                              }}
                                              className="p-1 rounded text-neutral-500 hover:text-red-400 hover:bg-red-500/10 transition"
                                              confirmClassName="p-1 rounded bg-red-600 text-white animate-pulse transition"
                                              title="Delete permanently from Vault"
                                              confirmTitle="Click tick to confirm deletion"
                                              iconSize={13}
                                            />
                                          </div>
                                        </div>
                                        <audio controls src={audio.url} className="w-full h-8" />
                                      </div>
                                    ))}
                                  </div>
                                ) : (
                                  <p className="text-[11px] text-neutral-500">No audio memos attached.</p>
                                )}
                              </div>

                              {/* Documents & PDFs with In-App Studio Viewer & Unlink vs Delete */}
                              <div className="flex flex-col gap-2.5 pt-2 border-t border-neutral-900">
                                <div className="flex items-center justify-between text-xs font-semibold text-neutral-400">
                                  <span>Documents & PDFs ({current.documents?.length || 0})</span>
                                  <label className="cursor-pointer px-2 py-1 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white border border-neutral-800 rounded-md text-[11px] font-medium transition">
                                    + Upload Doc
                                    <input 
                                      type="file" 
                                      accept=".pdf,.doc,.docx,.txt,.svg"
                                      multiple
                                      className="hidden"
                                      onChange={async (e) => {
                                        const fileList = e.target.files;
                                        if (fileList && fileList.length > 0) {
                                          const parsedDocs = await readFilesAsDataURLs(fileList);
                                          const updatedDocs = [
                                            ...(current.documents || []),
                                            ...parsedDocs
                                          ];
                                          updateCurrentTask({ documents: updatedDocs });
                                          for (const doc of parsedDocs) {
                                            await registerAssetToVault(doc, current.title);
                                          }
                                        }
                                        e.target.value = '';
                                      }}
                                    />
                                  </label>
                                </div>

                                {current.documents && current.documents.length > 0 ? (
                                  <div className="space-y-2">
                                    {current.documents.map((doc, idx) => (
                                      <div 
                                        key={idx} 
                                        className="p-2.5 bg-neutral-950 border border-neutral-800 hover:border-neutral-700 rounded-lg flex items-center justify-between text-xs transition group"
                                      >
                                        <div 
                                          onClick={() => setStudioItem(doc)}
                                          className="flex items-center gap-2 min-w-0 cursor-pointer flex-1"
                                          title="Click to view in Studio"
                                        >
                                          <Paperclip size={13} className="text-neutral-400 shrink-0 group-hover:text-white" />
                                          <span className="truncate text-white font-medium group-hover:underline">{doc.name}</span>
                                          {doc.size && <span className="text-[10px] text-neutral-500 font-mono shrink-0">({doc.size})</span>}
                                        </div>

                                        {/* Unlink vs Delete Buttons */}
                                        <div className="flex items-center gap-1 shrink-0 ml-2">
                                          <button 
                                            onClick={() => {
                                              // Unlink from this task (keeps in Vault)
                                              const updatedDocs = current.documents.filter((_, dIdx) => dIdx !== idx);
                                              updateCurrentTask({ documents: updatedDocs });
                                            }}
                                            className="p-1 rounded text-neutral-400 hover:text-white hover:bg-neutral-900 transition flex items-center gap-1 text-[11px]"
                                            title="Unlink from task (keeps in Vault)"
                                          >
                                            <Link2Off size={13} />
                                            <span className="hidden sm:inline">Unlink</span>
                                          </button>
                                          <ConfirmDeleteButton 
                                            onConfirm={async () => {
                                              // Delete permanently from Vault & all tasks
                                              const updatedDocs = current.documents.filter((_, dIdx) => dIdx !== idx);
                                              updateCurrentTask({ documents: updatedDocs });
                                              const docId = doc.id;
                                              setTasks(prev => prev.map(t => {
                                                if (t.id === current.id) return { ...t, documents: updatedDocs };
                                                const filtered = (t.documents || []).filter(d => (docId ? d.id !== docId : d.name !== doc.name));
                                                if (filtered.length !== (t.documents || []).length) {
                                                  const up = { ...t, documents: filtered };
                                                  persistTask(up);
                                                  return up;
                                                }
                                                return t;
                                              }));
                                              if (docId) {
                                                await deleteVaultAssetFromDB(docId);
                                                setVaultAssets(prev => prev.filter(v => v.id !== docId));
                                                syncSingleVaultDelete(docId, userRef.current);
                                              }
                                            }}
                                            className="p-1 rounded text-neutral-500 hover:text-red-400 hover:bg-red-500/10 transition"
                                            confirmClassName="p-1 rounded bg-red-600 text-white animate-pulse transition"
                                            title="Delete permanently from Vault"
                                            confirmTitle="Click tick to confirm deletion"
                                            iconSize={13}
                                          />
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                ) : (
                                  <p className="text-[11px] text-neutral-500">No documents attached.</p>
                                )}
                              </div>

                              {/* Images & Photos in Dock with Studio Viewer & Unlink vs Delete */}
                              <div className="flex flex-col gap-2.5 pt-2 border-t border-neutral-900">
                                <div className="flex items-center justify-between text-xs font-semibold text-neutral-400">
                                  <span>Images & Photos ({current.images?.length || 0})</span>
                                  <label className="cursor-pointer px-2 py-1 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white border border-neutral-800 rounded-md text-[11px] font-medium transition">
                                    + Upload Image
                                    <input 
                                      type="file" 
                                      accept="image/*,.svg"
                                      multiple
                                      className="hidden"
                                      onChange={async (e) => {
                                        const fileList = e.target.files;
                                        if (fileList && fileList.length > 0) {
                                          const parsedImages = await readFilesAsDataURLs(fileList);
                                          const updatedImages = [
                                            ...(current.images || []),
                                            ...parsedImages
                                          ];
                                          updateCurrentTask({ images: updatedImages });
                                          for (const img of parsedImages) {
                                            await registerAssetToVault(img, current.title);
                                          }
                                        }
                                        e.target.value = '';
                                      }}
                                    />
                                  </label>
                                </div>

                                {current.images && current.images.length > 0 ? (
                                  <div className="grid grid-cols-2 gap-2">
                                    {current.images.map((img, idx) => (
                                      <div key={idx} className="relative group rounded-xl overflow-hidden border border-neutral-800 hover:border-neutral-600 bg-neutral-950">
                                        <img 
                                          src={img.url} 
                                          alt={img.name} 
                                          onClick={() => setStudioItem({ ...img, type: 'image' })} 
                                          className="h-28 w-full object-cover cursor-pointer transition group-hover:scale-105 duration-200"
                                        />
                                        
                                        {/* Hover Overlay with Studio View, Unlink, and Delete */}
                                        <div className="absolute inset-0 bg-black/70 opacity-0 group-hover:opacity-100 transition flex items-center justify-center gap-2 p-1">
                                          <button
                                            onClick={() => setStudioItem({ ...img, type: 'image' })}
                                            className="p-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-white"
                                            title="View in Studio"
                                          >
                                            <Eye size={13} />
                                          </button>
                                          <button
                                            onClick={() => {
                                              // Unlink from this task (keeps in Vault)
                                              const updatedImages = current.images.filter((_, iIdx) => iIdx !== idx);
                                              updateCurrentTask({ images: updatedImages });
                                            }}
                                            className="p-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white"
                                            title="Unlink from task (keeps in Vault)"
                                          >
                                            <Link2Off size={13} />
                                          </button>
                                          <ConfirmDeleteButton
                                            onConfirm={async () => {
                                              // Delete permanently from Vault & all tasks
                                              const updatedImages = current.images.filter((_, iIdx) => iIdx !== idx);
                                              updateCurrentTask({ images: updatedImages });
                                              const imgId = img.id;
                                              setTasks(prev => prev.map(t => {
                                                if (t.id === current.id) return { ...t, images: updatedImages };
                                                const filtered = (t.images || []).filter(item => (imgId ? item.id !== imgId : item.url !== img.url));
                                                if (filtered.length !== (t.images || []).length) {
                                                  const up = { ...t, images: filtered };
                                                  persistTask(up);
                                                  return up;
                                                }
                                                return t;
                                              }));
                                              if (imgId) {
                                                await deleteVaultAssetFromDB(imgId);
                                                setVaultAssets(prev => prev.filter(v => v.id !== imgId));
                                                syncSingleVaultDelete(imgId, userRef.current);
                                              }
                                            }}
                                            className="p-1.5 rounded-lg bg-red-950/80 hover:bg-red-900 text-red-300 transition"
                                            confirmClassName="p-1.5 rounded-lg bg-red-600 text-white animate-pulse transition"
                                            title="Delete permanently from Vault"
                                            confirmTitle="Click tick to confirm deletion"
                                            iconSize={13}
                                          />
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                ) : (
                                  <p className="text-[11px] text-neutral-500">No images attached.</p>
                                )}
                              </div>
                            </>
                          );
                        })()}

                        {/* Video Links in Dock */}
                        <div className="flex flex-col gap-2.5 pt-2 border-t border-neutral-900">
                          <div className="flex items-center justify-between text-xs font-semibold text-neutral-400">
                            <span>Video Reference</span>
                            <button 
                              onClick={() => {
                                const link = prompt('Enter YouTube or Loom video URL:');
                                if (link && link.trim()) {
                                  updateCurrentTask({ videoLink: link.trim() });
                                }
                              }}
                              className="px-2 py-1 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white border border-neutral-800 rounded-md text-[11px] font-medium transition"
                            >
                              {current.videoLink ? "Edit Link" : "+ Add Link"}
                            </button>
                          </div>

                          {current.videoLink && getYouTubeId(current.videoLink) && (
                            <div className="rounded-lg overflow-hidden aspect-video border border-neutral-800 bg-black">
                              <iframe 
                                src={`https://www.youtube.com/embed/${getYouTubeId(current.videoLink)}`}
                                title="Video"
                                className="w-full h-full"
                                allowFullScreen
                              />
                            </div>
                          )}

                          {current.videoLink && !getYouTubeId(current.videoLink) && (
                            <a 
                              href={current.videoLink} 
                              target="_blank" 
                              rel="noopener noreferrer"
                              className="text-xs text-neutral-300 hover:text-white underline truncate"
                            >
                              {current.videoLink}
                            </a>
                          )}

                          {!current.videoLink && (
                            <p className="text-[11px] text-neutral-500">No video attached.</p>
                          )}
                        </div>

                      </div>

                    </div>
                  );
                })()
              ) : (
                <div className="flex-1 min-w-0 flex flex-col items-center justify-center text-neutral-500 gap-3 border border-dashed border-neutral-800 rounded-xl p-16 text-center">
                  <Eye size={36} className="text-neutral-600" />
                  <p className="text-base font-semibold text-white">Select a task from the list</p>
                  <p className="text-xs text-neutral-400 max-w-sm">Choose any task on the left to review its phases, notes, and references.</p>
                </div>
              )}

            </div>
          </div>
        )}

        {/* ═══════════ TAB 3: VAULT VIEW ═══════════ */}
        {activeTab === 'vault' && (
          <div className="bg-neutral-950 border border-neutral-800 rounded-2xl p-6 min-h-[700px] flex flex-col gap-6">
            
            {/* Vault Header */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-neutral-800 pb-5">
              <div>
                <div className="flex items-center gap-3">
                  <h2 className="text-2xl font-bold text-white tracking-tight">Vault</h2>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-white/10 text-white border border-neutral-700">
                    {allVaultUnified.length} Assets
                  </span>
                  {unlinkedVaultCount > 0 && (
                    <button
                      onClick={() => setVaultCategoryFilter(vaultCategoryFilter === 'unlinked' ? 'all' : 'unlinked')}
                      className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border transition ${
                        vaultCategoryFilter === 'unlinked'
                          ? 'bg-amber-400 text-black border-amber-400 font-bold'
                          : 'bg-amber-500/15 text-amber-300 border-amber-500/30 hover:bg-amber-500/25'
                      }`}
                      title="Toggle filter for unlinked assets"
                    >
                      {unlinkedVaultCount} Unlinked
                    </button>
                  )}
                </div>
              </div>

              {/* Header Actions */}
              <div className="flex items-center gap-2.5 flex-wrap">
                {/* Direct Upload to Vault */}
                <input 
                  ref={vaultDirectUploadInputRef}
                  type="file" 
                  multiple 
                  className="hidden" 
                  onChange={(e) => {
                    handleDirectVaultUpload(e.target.files);
                    e.target.value = '';
                  }}
                />
                <button
                  onClick={() => vaultDirectUploadInputRef.current?.click()}
                  className="px-3.5 py-2 bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 hover:border-neutral-500 rounded-xl text-xs font-semibold text-white transition flex items-center gap-2 shadow-sm"
                  title="Upload documents, images, or files directly into Vault"
                >
                  <Upload size={14} />
                  <span>+ Upload to Vault</span>
                </button>

                {/* Direct Audio Recording to Vault */}
                {isVaultRecording ? (
                  <button
                    onClick={stopVaultAudioRecord}
                    className="px-3.5 py-2 bg-red-600 hover:bg-red-500 text-white rounded-xl text-xs font-semibold transition flex items-center gap-2 animate-pulse shadow-lg shadow-red-950"
                  >
                    <Square size={13} className="fill-white" />
                    <span>Stop ({vaultRecordSeconds}s)</span>
                  </button>
                ) : (
                  <button
                    onClick={startVaultAudioRecord}
                    className="px-3.5 py-2 bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 hover:border-neutral-500 rounded-xl text-xs font-semibold text-white transition flex items-center gap-2 shadow-sm"
                    title="Record a voice memo directly into Vault"
                  >
                    <Mic size={14} />
                    <span>Record Memo</span>
                  </button>
                )}

                {/* Purge Unlinked if any */}
                {unlinkedVaultCount > 0 && (
                  <ConfirmDeleteButton
                    onConfirm={handlePurgeUnlinkedAssets}
                    title="Permanently remove all unlinked assets from Vault"
                    confirmTitle="Click tick to confirm purging unlinked assets"
                    confirmText="Confirm Purge?"
                    defaultText="Purge Unlinked"
                    showText={true}
                    className="px-3 py-2 bg-neutral-900 hover:bg-red-500/20 text-neutral-400 hover:text-red-400 border border-neutral-800 hover:border-red-500/40 rounded-xl text-xs font-medium transition flex items-center gap-1.5"
                    confirmClassName="px-3 py-2 bg-red-600 hover:bg-red-500 text-white border border-red-500 rounded-xl text-xs font-bold transition flex items-center gap-1.5 animate-pulse shadow-md shadow-red-950"
                    iconSize={13}
                  />
                )}

                <button 
                  onClick={() => setActiveTab('feed')}
                  className="px-4 py-2 bg-white text-black hover:bg-neutral-200 rounded-xl text-xs font-bold transition shadow"
                >
                  Back to Feed
                </button>
              </div>
            </div>

            {/* Vault Filter Cards */}
            <div className={`grid grid-cols-2 sm:grid-cols-3 ${unlinkedVaultCount > 0 ? 'lg:grid-cols-6' : 'lg:grid-cols-5'} gap-3`}>
              <div 
                onClick={() => setVaultCategoryFilter('all')}
                className={`p-3.5 rounded-xl border cursor-pointer transition flex items-center justify-between ${
                  vaultCategoryFilter === 'all' 
                    ? 'bg-neutral-900 border-white text-white shadow-sm' 
                    : 'bg-black border-neutral-800 text-neutral-400 hover:border-neutral-700'
                }`}
              >
                <div>
                  <div className="text-[11px] font-medium uppercase tracking-wider text-neutral-400">All Assets</div>
                  <div className="text-xl font-bold text-white mt-0.5">{allVaultUnified.length}</div>
                </div>
                <HardDrive size={20} className={vaultCategoryFilter === 'all' ? 'text-white' : 'text-neutral-500'} />
              </div>

              <div 
                onClick={() => setVaultCategoryFilter('documents')}
                className={`p-3.5 rounded-xl border cursor-pointer transition flex items-center justify-between ${
                  vaultCategoryFilter === 'documents' 
                    ? 'bg-neutral-900 border-white text-white shadow-sm' 
                    : 'bg-black border-neutral-800 text-neutral-400 hover:border-neutral-700'
                }`}
              >
                <div>
                  <div className="text-[11px] font-medium uppercase tracking-wider text-neutral-400">Docs & PDFs</div>
                  <div className="text-xl font-bold text-white mt-0.5">{allVaultDocs.length}</div>
                </div>
                <FileText size={20} className={vaultCategoryFilter === 'documents' ? 'text-white' : 'text-neutral-500'} />
              </div>

              <div 
                onClick={() => setVaultCategoryFilter('audio')}
                className={`p-3.5 rounded-xl border cursor-pointer transition flex items-center justify-between ${
                  vaultCategoryFilter === 'audio' 
                    ? 'bg-neutral-900 border-white text-white shadow-sm' 
                    : 'bg-black border-neutral-800 text-neutral-400 hover:border-neutral-700'
                }`}
              >
                <div>
                  <div className="text-[11px] font-medium uppercase tracking-wider text-neutral-400">Voice Memos</div>
                  <div className="text-xl font-bold text-white mt-0.5">{allVaultAudios.length}</div>
                </div>
                <Volume2 size={20} className={vaultCategoryFilter === 'audio' ? 'text-white' : 'text-neutral-500'} />
              </div>

              <div 
                onClick={() => setVaultCategoryFilter('images')}
                className={`p-3.5 rounded-xl border cursor-pointer transition flex items-center justify-between ${
                  vaultCategoryFilter === 'images' 
                    ? 'bg-neutral-900 border-white text-white shadow-sm' 
                    : 'bg-black border-neutral-800 text-neutral-400 hover:border-neutral-700'
                }`}
              >
                <div>
                  <div className="text-[11px] font-medium uppercase tracking-wider text-neutral-400">Images</div>
                  <div className="text-xl font-bold text-white mt-0.5">{allVaultImages.length}</div>
                </div>
                <ImageIcon size={20} className={vaultCategoryFilter === 'images' ? 'text-white' : 'text-neutral-500'} />
              </div>

              <div 
                onClick={() => setVaultCategoryFilter('videos')}
                className={`p-3.5 rounded-xl border cursor-pointer transition flex items-center justify-between ${
                  vaultCategoryFilter === 'videos' 
                    ? 'bg-neutral-900 border-white text-white shadow-sm' 
                    : 'bg-black border-neutral-800 text-neutral-400 hover:border-neutral-700'
                }`}
              >
                <div>
                  <div className="text-[11px] font-medium uppercase tracking-wider text-neutral-400">Videos</div>
                  <div className="text-xl font-bold text-white mt-0.5">{allVaultVideos.length}</div>
                </div>
                <Video size={20} className={vaultCategoryFilter === 'videos' ? 'text-white' : 'text-neutral-500'} />
              </div>

              {unlinkedVaultCount > 0 && (
                <div 
                  onClick={() => setVaultCategoryFilter('unlinked')}
                  className={`p-3.5 rounded-xl border cursor-pointer transition flex items-center justify-between ${
                    vaultCategoryFilter === 'unlinked' 
                      ? 'bg-amber-500/20 border-amber-400 text-amber-300 shadow-sm' 
                      : 'bg-black border-neutral-800 text-neutral-400 hover:border-amber-500/40'
                  }`}
                >
                  <div>
                    <div className="text-[11px] font-medium uppercase tracking-wider text-amber-400/90">Unlinked</div>
                    <div className="text-xl font-bold text-amber-300 mt-0.5">{unlinkedVaultCount}</div>
                  </div>
                  <Link2Off size={20} className={vaultCategoryFilter === 'unlinked' ? 'text-amber-300' : 'text-amber-500/60'} />
                </div>
              )}
            </div>

            {/* Vault Filter & Search Toolbar */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-black border border-neutral-800 p-3 rounded-xl">
              
              {/* Search Box */}
              <div className="relative flex-1 min-w-[200px]">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500" />
                <input 
                  type="text"
                  value={vaultSearchQuery}
                  onChange={(e) => setVaultSearchQuery(e.target.value)}
                  placeholder="Search assets by file name, task, or type..."
                  className="w-full bg-neutral-950 border border-neutral-800 rounded-lg pl-9 pr-8 py-2 text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-white transition"
                />
                {vaultSearchQuery && (
                  <button 
                    onClick={() => setVaultSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-white"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              {/* Sort & View Mode */}
              <div className="flex items-center gap-2 shrink-0">
                <select
                  value={vaultSortBy}
                  onChange={(e) => setVaultSortBy(e.target.value)}
                  className="bg-neutral-950 border border-neutral-800 rounded-lg px-2.5 py-1.5 text-xs text-neutral-300 focus:outline-none focus:border-white cursor-pointer"
                >
                  <option value="newest">Newest First</option>
                  <option value="oldest">Oldest First</option>
                  <option value="name">Name (A–Z)</option>
                </select>

                <div className="flex items-center bg-neutral-950 border border-neutral-800 rounded-lg p-0.5">
                  <button
                    onClick={() => setVaultViewMode('grid')}
                    className={`p-1.5 rounded transition ${vaultViewMode === 'grid' ? 'bg-white text-black' : 'text-neutral-400 hover:text-white'}`}
                    title="Grid View"
                  >
                    <LayoutGrid size={13} />
                  </button>
                  <button
                    onClick={() => setVaultViewMode('list')}
                    className={`p-1.5 rounded transition ${vaultViewMode === 'list' ? 'bg-white text-black' : 'text-neutral-400 hover:text-white'}`}
                    title="List View"
                  >
                    <List size={13} />
                  </button>
                </div>
              </div>

            </div>

            {/* Asset Items Display */}
            {filteredAndSortedVaultItems.length > 0 ? (
              vaultViewMode === 'grid' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                  {filteredAndSortedVaultItems.map((item, idx) => (
                    <VaultAssetCard 
                      key={item.id || item.url || idx}
                      item={item}
                      onPreview={() => setStudioItem(item)}
                      onDelete={() => handleDeleteVaultAsset(item, item.category)}
                      onLinkToTask={() => setLinkingAsset(item)}
                      onJumpToTask={handleJumpToTask}
                    />
                  ))}
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredAndSortedVaultItems.map((item, idx) => (
                    <VaultAssetRow 
                      key={item.id || item.url || idx}
                      item={item}
                      onPreview={() => setStudioItem(item)}
                      onDelete={() => handleDeleteVaultAsset(item, item.category)}
                      onLinkToTask={() => setLinkingAsset(item)}
                      onJumpToTask={handleJumpToTask}
                    />
                  ))}
                </div>
              )
            ) : (
              <div className="bg-black border border-dashed border-neutral-800 rounded-2xl p-16 flex flex-col items-center justify-center text-center gap-3">
                <HardDrive size={36} className="text-neutral-600" />
                <h4 className="font-semibold text-white text-base">No assets found</h4>
                <p className="text-xs text-neutral-400 max-w-sm">
                  {vaultSearchQuery 
                    ? `No assets match your search "${vaultSearchQuery}". Try clearing the search query.`
                    : vaultCategoryFilter === 'unlinked'
                    ? "All vault assets are currently linked to active tasks!"
                    : "Your vault is empty. Upload files or record memos to get started."}
                </p>
                {vaultSearchQuery && (
                  <button 
                    onClick={() => setVaultSearchQuery('')}
                    className="px-3 py-1.5 bg-neutral-900 border border-neutral-800 rounded-lg text-xs text-white hover:bg-neutral-800 transition"
                  >
                    Clear Search
                  </button>
                )}
              </div>
            )}

          </div>
        )}

      </main>

      {/* ────────────────── LIGHTBOX IMAGE MODAL ────────────────── */}
      {lightboxImageUrl && (
        <div 
          onClick={() => setLightboxImageUrl(null)}
          className="fixed inset-0 bg-black/90 backdrop-blur-sm z-50 flex items-center justify-center p-4 cursor-zoom-out"
        >
          <div className="relative max-w-4xl max-h-[90vh]">
            <img src={lightboxImageUrl} alt="Full view" className="max-w-full max-h-[90vh] object-contain rounded-xl border border-neutral-800 shadow-2xl" />
            <button 
              onClick={() => setLightboxImageUrl(null)}
              className="absolute -top-3 -right-3 p-1.5 bg-white text-black rounded-full hover:bg-neutral-200"
            >
              <X size={18} />
            </button>
          </div>
        </div>
      )}

      {/* ────────────────── DESKTOP-GRADE DYNAMIC FLOATING STUDIO WINDOW ────────────────── */}
      {(studioItem || viewerDoc) && (
        <FloatingStudioWindow 
          item={studioItem || viewerDoc} 
          onClose={() => { 
            setStudioItem(null); 
            setViewerDoc(null); 
          }} 
        />
      )}

      {/* ────────────────── VAULT REFERENCE PICKER MODAL ────────────────── */}
      {isVaultPickerOpen && (
        <div 
          className="fixed inset-0 bg-black/85 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          onClick={() => setIsVaultPickerOpen(false)}
        >
          <div 
            className="bg-neutral-950 border border-neutral-800 rounded-2xl w-full max-w-xl max-h-[85vh] flex flex-col overflow-hidden shadow-2xl p-5 gap-4"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <div>
                <h3 className="font-bold text-base text-white">Add Reference from Vault</h3>
                <p className="text-xs text-neutral-400 mt-0.5">Select any existing file or recording to link to this task</p>
              </div>
              <button 
                onClick={() => setIsVaultPickerOpen(false)}
                className="p-1.5 text-neutral-400 hover:text-white"
              >
                <X size={16} />
              </button>
            </div>

            {/* Vault items list */}
            <div className="flex-1 overflow-y-auto space-y-4 max-h-[460px] pr-1">
              
              {/* Documents in Vault */}
              <div>
                <span className="text-xs font-bold text-neutral-400 uppercase tracking-wider block mb-2">Documents & PDFs ({allVaultDocs.length})</span>
                <div className="space-y-1.5">
                  {allVaultDocs.map((doc, idx) => (
                    <button
                      key={doc.id || idx}
                      onClick={() => {
                        if (selectedTaskId) {
                          const current = tasks.find(t => t.id === selectedTaskId);
                          if (current) {
                            const updatedDocs = [...(current.documents || []), doc];
                            const updated = { ...current, documents: updatedDocs, lastInteractedAt: Date.now() };
                            persistTask(updated);
                            setTasks(prev => prev.map(t => t.id === current.id ? updated : t));
                          }
                        }
                        setIsVaultPickerOpen(false);
                      }}
                      className="w-full text-left p-2.5 bg-black border border-neutral-800 hover:border-neutral-600 rounded-xl flex items-center justify-between text-xs transition group"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Paperclip size={13} className="text-neutral-400 group-hover:text-white shrink-0" />
                        <span className="font-medium text-white truncate">{doc.name}</span>
                        {doc.sourceTask && <span className="text-[10px] text-neutral-500 truncate">from {doc.sourceTask}</span>}
                      </div>
                      <span className="text-[11px] text-indigo-400 font-semibold shrink-0 ml-2 group-hover:underline">+ Link</span>
                    </button>
                  ))}

                  {allVaultDocs.length === 0 && (
                    <p className="text-[11px] text-neutral-600 pl-1">No documents in vault</p>
                  )}
                </div>
              </div>

              {/* Images in Vault */}
              <div className="pt-2 border-t border-neutral-900">
                <span className="text-xs font-bold text-neutral-400 uppercase tracking-wider block mb-2">Images & Photos ({allVaultImages.length})</span>
                <div className="grid grid-cols-3 gap-2">
                  {allVaultImages.map((img, idx) => (
                    <div 
                      key={img.id || idx}
                      onClick={() => {
                        if (selectedTaskId) {
                          const current = tasks.find(t => t.id === selectedTaskId);
                          if (current) {
                            const updatedImgs = [...(current.images || []), img];
                            const updated = { ...current, images: updatedImgs, lastInteractedAt: Date.now() };
                            persistTask(updated);
                            setTasks(prev => prev.map(t => t.id === current.id ? updated : t));
                          }
                        }
                        setIsVaultPickerOpen(false);
                      }}
                      className="relative group cursor-pointer border border-neutral-800 hover:border-neutral-600 rounded-lg overflow-hidden h-20"
                    >
                      <img src={img.url} alt="" className="w-full h-full object-cover" />
                      <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center text-xs font-bold text-white transition">
                        + Link
                      </div>
                    </div>
                  ))}

                  {allVaultImages.length === 0 && (
                    <p className="text-[11px] text-neutral-600 pl-1 col-span-3">No images in vault</p>
                  )}
                </div>
              </div>

              {/* Audio Memos in Vault */}
              <div className="pt-2 border-t border-neutral-900">
                <span className="text-xs font-bold text-neutral-400 uppercase tracking-wider block mb-2">Voice Memos ({allVaultAudios.length})</span>
                <div className="space-y-1.5">
                  {allVaultAudios.map((aud, idx) => (
                    <button
                      key={aud.id || idx}
                      onClick={() => {
                        if (selectedTaskId) {
                          const current = tasks.find(t => t.id === selectedTaskId);
                          if (current) {
                            const curAudios = (current.audios && current.audios.length > 0)
                              ? current.audios
                              : (current.audioUrl ? [{ id: 'audio-legacy-' + current.id, name: 'Voice Memo', url: current.audioUrl, duration: current.audioDuration || 1, createdAt: current.createdAt || Date.now() }] : []);
                            const updatedAudios = [
                              ...curAudios,
                              {
                                id: aud.id || ('audio-vault-' + Date.now() + '-' + idx),
                                name: aud.name || `Memo from ${aud.sourceTask || 'Vault'}`,
                                url: aud.url,
                                duration: aud.duration || 1,
                                createdAt: Date.now()
                              }
                            ];
                            const updated = { 
                              ...current, 
                              audios: updatedAudios,
                              audioUrl: updatedAudios[0]?.url || null,
                              audioDuration: updatedAudios[0]?.duration || 0,
                              lastInteractedAt: Date.now() 
                            };
                            persistTask(updated);
                            setTasks(prev => prev.map(item => item.id === current.id ? updated : item));
                          }
                        }
                        setIsVaultPickerOpen(false);
                      }}
                      className="w-full text-left p-2.5 bg-black border border-neutral-800 hover:border-neutral-600 rounded-xl flex items-center justify-between text-xs transition group"
                    >
                      <div className="flex items-center gap-2 truncate">
                        <Volume2 size={13} className="text-neutral-400 group-hover:text-white shrink-0" />
                        <span className="font-medium text-white truncate">{aud.name || 'Voice Memo'} {aud.duration > 0 ? `(${aud.duration}s)` : ''}</span>
                        {aud.sourceTask && <span className="text-[10px] text-neutral-500 truncate">from {aud.sourceTask}</span>}
                      </div>
                      <span className="text-[11px] text-indigo-400 font-semibold shrink-0 ml-2 group-hover:underline">+ Link</span>
                    </button>
                  ))}

                  {allVaultAudios.length === 0 && (
                    <p className="text-[11px] text-neutral-600 pl-1">No audio recordings in vault</p>
                  )}
                </div>
              </div>

            </div>
          </div>
        </div>
      )}

      {/* ────────────────── LINK VAULT ASSET TO TASK MODAL ────────────────── */}
      {linkingAsset && (
        <div 
          className="fixed inset-0 bg-black/85 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          onClick={() => setLinkingAsset(null)}
        >
          <div 
            className="bg-neutral-950 border border-neutral-800 rounded-2xl w-full max-w-lg max-h-[85vh] flex flex-col overflow-hidden shadow-2xl p-5 gap-4"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <div>
                <h3 className="font-bold text-base text-white">Link Asset to Task</h3>
                <p className="text-xs text-neutral-400 mt-0.5 truncate max-w-sm">
                  Attach <strong className="text-white">"{linkingAsset.name || 'this asset'}"</strong> to an existing task
                </p>
              </div>
              <button 
                onClick={() => setLinkingAsset(null)}
                className="p-1.5 text-neutral-400 hover:text-white"
              >
                <X size={16} />
              </button>
            </div>

            {/* Task Search */}
            <div className="relative">
              <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500" />
              <input 
                type="text"
                value={linkingTaskSearch}
                onChange={(e) => setLinkingTaskSearch(e.target.value)}
                placeholder="Search tasks..."
                className="w-full bg-black border border-neutral-800 rounded-xl pl-8 pr-3 py-2 text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-white"
              />
            </div>

            {/* Tasks list */}
            <div className="flex-1 overflow-y-auto space-y-2 max-h-[380px] pr-1">
              {tasks
                .filter(t => !linkingTaskSearch.trim() || t.title.toLowerCase().includes(linkingTaskSearch.toLowerCase()))
                .map(t => {
                  const isAlreadyLinked = (linkingAsset.linkedTasks || []).some(lt => lt.id === t.id);
                  return (
                    <div
                      key={t.id}
                      className="p-3 bg-black border border-neutral-800 hover:border-neutral-700 rounded-xl flex items-center justify-between text-xs transition"
                    >
                      <div className="min-w-0 pr-2">
                        <div className="font-semibold text-white truncate">{t.title}</div>
                        <div className="text-[10px] text-neutral-500 flex items-center gap-1.5 mt-0.5">
                          <span>{t.subtasks?.length || 0} subtasks</span>
                          <span>•</span>
                          <span>{t.documents?.length || 0} docs</span>
                          <span>•</span>
                          <span>{t.images?.length || 0} images</span>
                        </div>
                      </div>

                      <button
                        onClick={() => handleLinkAssetToTask(linkingAsset, t.id)}
                        disabled={isAlreadyLinked}
                        className={`px-3 py-1.5 rounded-lg font-semibold text-xs transition shrink-0 ${
                          isAlreadyLinked 
                            ? 'bg-neutral-900 text-neutral-500 cursor-not-allowed'
                            : 'bg-white text-black hover:bg-neutral-200'
                        }`}
                      >
                        {isAlreadyLinked ? 'Already Linked' : '+ Link to Task'}
                      </button>
                    </div>
                  );
                })}

              {tasks.length === 0 && (
                <p className="text-center text-xs text-neutral-500 py-6">No tasks available</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ────────────────── CLOUD SETUP & SYNC INFO MODAL ────────────────── */}
      {isConfigModalOpen && (
        <div 
          className="fixed inset-0 bg-black/85 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          onClick={() => setIsConfigModalOpen(false)}
        >
          <div 
            className="bg-neutral-950 border border-neutral-800 rounded-2xl w-full max-w-lg flex flex-col overflow-hidden shadow-2xl p-6 gap-5"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-white">
                  <Cloud size={20} />
                </div>
                <div>
                  <h3 className="font-bold text-white text-base">Cloud Sync & Backup Ready</h3>
                  <p className="text-xs text-neutral-400 mt-0.5">Zero-cost multi-device sync for laptop & phone</p>
                </div>
              </div>
              <button 
                onClick={() => setIsConfigModalOpen(false)}
                className="p-1.5 text-neutral-400 hover:text-white rounded-lg hover:bg-neutral-900 transition"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-3.5 text-xs text-neutral-300 leading-relaxed">
              <div className="p-3 bg-neutral-900/60 border border-neutral-800/80 rounded-xl flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-400 font-bold flex items-center justify-center shrink-0 text-[11px]">✓</span>
                <div>
                  <span className="font-semibold text-white">Offline Mode Active: </span>
                  Your tasks, checklists, and vault items are securely saved locally in browser IndexedDB right now.
                </div>
              </div>

              <div className="space-y-2">
                <p className="font-semibold text-white text-xs">To activate Google Sign-In & cross-device sync:</p>
                <ol className="list-decimal pl-4 space-y-1.5 text-neutral-400">
                  <li>Deploy repository to <strong className="text-neutral-200">Vercel</strong> (or create <code className="text-neutral-200 bg-neutral-900 px-1 py-0.5 rounded">.env</code> locally).</li>
                  <li>In your Supabase project SQL Editor, run <code className="text-neutral-200 bg-neutral-900 px-1 py-0.5 rounded">supabase-schema.sql</code>.</li>
                  <li>Set <code className="text-neutral-200 bg-neutral-900 px-1 py-0.5 rounded">VITE_SUPABASE_URL</code> and <code className="text-neutral-200 bg-neutral-900 px-1 py-0.5 rounded">VITE_SUPABASE_ANON_KEY</code>.</li>
                </ol>
              </div>

              <div className="p-3 bg-neutral-900/40 border border-neutral-800 rounded-xl text-neutral-400 text-[11px]">
                <strong className="text-neutral-200">Bring-Your-Own-Storage (Path A): </strong>
                Large media files (PDFs, voice memos, photos) are stored privately in your personal Google Drive AppData (15 GB free tier) without consuming Supabase limits.
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <button
                onClick={() => setIsConfigModalOpen(false)}
                className="px-4 py-2 bg-white text-black hover:bg-neutral-200 font-bold text-xs rounded-xl transition shadow"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

function formatTimeAgo(timestamp) {
  if (!timestamp) return 'Just now';
  const diffMinutes = Math.floor((Date.now() - timestamp) / 60000);
  if (diffMinutes < 1) return 'Just now';
  if (diffMinutes < 60) return `${diffMinutes}m ago`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays}d ago`;
}
