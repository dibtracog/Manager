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

// Inline Markdown formatter for text elements
export function formatInlineMarkdown(text) {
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
