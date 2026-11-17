import React, { useMemo } from 'react';
import { formatInlineMarkdown } from '../lib/inlineMarkdown.jsx';

// Fades only the last line when the notes continue
const FADE = 'linear-gradient(to bottom, #000 calc(100% - 1.6em), rgb(0 0 0 / 0.25))';

/**
 * Compact, read-only view of a task's Markdown notes for feed cards:
 * headings, checklists, bullets, quotes and clickable links instead of raw
 * symbols. Shows the first few lines and fades out when there's more.
 */
export function NotesPreview({ text, maxLines = 4, className = '' }) {
  const { lines, more } = useMemo(() => {
    const all = String(text || '')
      .split('\n')
      .map(l => l.replace(/\s+$/, ''))
      .filter(l => l.trim() && !/^(\s*[-*_]\s*){3,}$/.test(l)); // drop blank lines and dividers
    return { lines: all.slice(0, maxLines), more: all.length > maxLines };
  }, [text, maxLines]);

  if (!lines.length) return null;

  return (
    <div
      className={`text-sm text-neutral-400 leading-relaxed space-y-0.5 break-words ${className}`}
      style={more ? { WebkitMaskImage: FADE, maskImage: FADE } : undefined}
    >
      {lines.map((line, i) => {
        const heading = line.match(/^\s*#{1,6}\s+(.*)$/);
        if (heading) {
          return <p key={i} className="font-semibold text-neutral-200">{formatInlineMarkdown(heading[1])}</p>;
        }
        const check = line.match(/^\s*[-*]\s*\[([ xX])\]\s*(.*)$/);
        if (check) {
          const done = check[1].toLowerCase() === 'x';
          return (
            <div key={i} className="flex items-start gap-2">
              <span
                aria-hidden="true"
                className={`mt-[0.3em] h-3.5 w-3.5 shrink-0 rounded-[4px] border flex items-center justify-center ${done ? 'bg-neutral-300 border-neutral-300' : 'border-neutral-600'}`}
              >
                {done && (
                  <svg viewBox="0 0 12 12" className="h-2.5 w-2.5 text-black" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M2.5 6.2 5 8.5l4.5-5" /></svg>
                )}
              </span>
              <span className={done ? 'line-through text-neutral-600' : ''}>
                <span className="sr-only">{done ? 'Done: ' : 'To do: '}</span>
                {formatInlineMarkdown(check[2])}
              </span>
            </div>
          );
        }
        const bullet = line.match(/^\s*[-*+]\s+(.*)$/);
        if (bullet) {
          return (
            <div key={i} className="flex items-start gap-2">
              <span aria-hidden="true" className="mt-[0.6em] h-1 w-1 shrink-0 rounded-full bg-neutral-500" />
              <span>{formatInlineMarkdown(bullet[1])}</span>
            </div>
          );
        }
        const numbered = line.match(/^\s*(\d+)[.)]\s+(.*)$/);
        if (numbered) {
          return (
            <div key={i} className="flex items-start gap-2">
              <span className="shrink-0 tabular-nums text-neutral-500">{numbered[1]}.</span>
              <span>{formatInlineMarkdown(numbered[2])}</span>
            </div>
          );
        }
        if (/^\s*>/.test(line)) {
          return <p key={i} className="border-l-2 border-neutral-700 pl-2.5 italic">{formatInlineMarkdown(line.replace(/^\s*>\s?/, ''))}</p>;
        }
        return <p key={i}>{formatInlineMarkdown(line)}</p>;
      })}
    </div>
  );
}
