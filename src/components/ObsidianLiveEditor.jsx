import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  Plus,
  ArrowDown,
  Eye,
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
  Minus
} from 'lucide-react';

// Inline Markdown (bold, italic, code, links…) shared with the feed preview
import { formatInlineMarkdown } from '../lib/inlineMarkdown.jsx';
export { formatInlineMarkdown };

// Obsidian-Grade Live Preview Scratchpad (Updates in real time; active line shows raw markdown; inactive lines show styled preview; NO horizontal rules under headings)
export function ObsidianLiveEditor({ value, onChange }) {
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
            className="check mt-0.5"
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
    <div className="flex flex-col gap-2 pt-4 border-t border-neutral-800/70">
      
      {/* Header: label, formatting, preview / markdown switch */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-baseline gap-2">
          <h3 className="text-sm font-semibold text-white">Notes</h3>
          {words > 0 && <span className="text-[11px] text-neutral-600 tabular-nums">{words} word{words === 1 ? '' : 's'}</span>}
        </div>

        <div className="flex items-center gap-2 flex-wrap justify-end">
          <div className="flex items-center bg-black p-0.5 rounded-lg border border-neutral-800 text-[12px]" role="tablist" aria-label="Notes view">
            <button
              role="tab"
              aria-selected={!isFullSourceMode}
              onClick={() => setIsFullSourceMode(false)}
              className={`flex items-center gap-1.5 h-7 px-2.5 rounded-md font-medium transition ${
                !isFullSourceMode ? 'bg-neutral-800 text-white' : 'text-neutral-500 hover:text-white'
              }`}
              title="Formatted view: click a line to edit it"
            >
              <Eye size={12} />
              <span>Preview</span>
            </button>
            <button
              role="tab"
              aria-selected={isFullSourceMode}
              onClick={() => setIsFullSourceMode(true)}
              className={`flex items-center gap-1.5 h-7 px-2.5 rounded-md font-medium transition ${
                isFullSourceMode ? 'bg-neutral-800 text-white' : 'text-neutral-500 hover:text-white'
              }`}
              title="Edit the raw Markdown"
            >
              <Pencil size={12} />
              <span>Markdown</span>
            </button>
          </div>
        </div>
      </div>
      {!isFullSourceMode && (
        <div className="-ml-1.5 flex items-center flex-wrap text-neutral-500" role="toolbar" aria-label="Formatting">
            {[
              { icon: Bold, title: 'Bold', run: () => insertToolbarFormat('**', '**', 'bold') },
              { icon: Italic, title: 'Italic', run: () => insertToolbarFormat('*', '*', 'italic') },
              { icon: Heading1, title: 'Heading', run: () => insertToolbarFormat('# ', '', 'Heading 1') },
              { icon: Heading2, title: 'Subheading', run: () => insertToolbarFormat('## ', '', 'Heading 2') },
              { icon: CheckSquare, title: 'Checklist item', run: () => insertToolbarFormat('- [ ] ', '', 'New task') },
              { icon: List, title: 'Bullet list', run: () => insertToolbarFormat('- ', '', 'List item') },
              { icon: ListOrdered, title: 'Numbered list', run: () => insertToolbarFormat('1. ', '', 'Numbered item') },
              { icon: Quote, title: 'Quote', run: () => insertToolbarFormat('> ', '', 'Quote') },
              { icon: Code, title: 'Code', run: () => insertToolbarFormat('`', '`', 'code') },
              { icon: Minus, title: 'Divider', run: () => insertToolbarFormat('\n---\n', '', '') },
            ].map(({ icon: Icon, title, run }) => (
              <button
                key={title}
                type="button"
                onClick={run}
                title={title}
                aria-label={title}
                disabled={isFullSourceMode}
                className="h-8 w-8 flex items-center justify-center rounded-lg hover:bg-neutral-900 hover:text-white transition disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-neutral-500"
              >
                <Icon size={14} />
              </button>
            ))}
          </div>
      )}

      {/* Editor Body */}
      {isFullSourceMode ? (
        <textarea 
          ref={rawTextareaRef}
          value={value || ''}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Type markdown notes, thoughts, checklists (- [ ]), or headings (#)..."
          rows={10}
          className="w-full bg-black text-white placeholder-neutral-600 text-[13px] p-4 rounded-xl border border-neutral-800 focus:outline-none focus:border-neutral-500 leading-relaxed resize-y min-h-[220px] font-mono"
        />
      ) : (
        <div 
          className="w-full bg-black min-h-[160px] max-h-[60vh] overflow-y-auto p-4 rounded-xl border border-neutral-800 hover:border-neutral-700 transition flex flex-col gap-0.5 cursor-text"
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
                  <span className="text-[10px] text-neutral-600 font-mono select-none w-5 text-right shrink-0 hidden sm:block">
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
                <span className="text-[10px] text-neutral-700 font-mono select-none w-5 text-right shrink-0 hidden sm:block opacity-0 group-hover/line:opacity-100 transition pt-1">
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
