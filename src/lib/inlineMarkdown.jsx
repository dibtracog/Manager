import React from 'react';

// Small Markdown renderer shared by the notes editor and the feed preview.
// Inline: `code`, **bold**, *italic* / _italic_, ~~strike~~, [text](url), bare links.

const LINK_CLASS = 'text-sky-300 underline decoration-sky-300/40 underline-offset-2 hover:decoration-sky-300 break-words';

/** Only http(s) / mailto links become clickable (never javascript: etc.). */
export function safeHref(url) {
  const trimmed = String(url || '').trim();
  if (/^(https?:\/\/|mailto:)/i.test(trimmed)) return trimmed;
  if (/^www\./i.test(trimmed)) return `https://${trimmed}`;
  return null;
}

const Link = ({ href, children }) => (
  <a
    href={href}
    target="_blank"
    rel="noopener noreferrer"
    className={LINK_CLASS}
    onClick={(e) => e.stopPropagation()} // don't also open the line for editing / the task
  >
    {children}
  </a>
);

const BARE_URL = /^(?:https?:\/\/|www\.)[^\s<>()]+[^\s<>().,;:!?'"]/i;

export function formatInlineMarkdown(text) {
  if (!text) return text;
  const parts = [];
  let remaining = text;
  let key = 0;

  while (remaining) {
    const codeMatch = remaining.match(/^`([^`]+)`/);
    if (codeMatch) {
      parts.push(<code key={key++} className="bg-neutral-900 text-neutral-200 px-1.5 py-0.5 rounded font-mono text-[0.85em] border border-neutral-800">{codeMatch[1]}</code>);
      remaining = remaining.substring(codeMatch[0].length);
      continue;
    }
    const linkMatch = remaining.match(/^\[([^\]]+)\]\(([^)\s]+)\)/);
    if (linkMatch) {
      const href = safeHref(linkMatch[2]);
      parts.push(href ? <Link key={key++} href={href}>{linkMatch[1]}</Link> : linkMatch[1]);
      remaining = remaining.substring(linkMatch[0].length);
      continue;
    }
    const urlMatch = remaining.match(BARE_URL);
    if (urlMatch) {
      parts.push(<Link key={key++} href={safeHref(urlMatch[0])}>{urlMatch[0].replace(/^https?:\/\//i, '')}</Link>);
      remaining = remaining.substring(urlMatch[0].length);
      continue;
    }
    const boldMatch = remaining.match(/^\*\*([^*]+)\*\*/);
    if (boldMatch) {
      parts.push(<strong key={key++} className="text-white font-semibold">{boldMatch[1]}</strong>);
      remaining = remaining.substring(boldMatch[0].length);
      continue;
    }
    const italicMatch = remaining.match(/^\*([^*\s][^*]*)\*/) || remaining.match(/^_([^_\s][^_]*)_(?![\p{L}\p{N}])/u);
    if (italicMatch) {
      parts.push(<em key={key++} className="italic">{italicMatch[1]}</em>);
      remaining = remaining.substring(italicMatch[0].length);
      continue;
    }
    const strikeMatch = remaining.match(/^~~([^~]+)~~/);
    if (strikeMatch) {
      parts.push(<del key={key++} className="line-through text-neutral-500">{strikeMatch[1]}</del>);
      remaining = remaining.substring(strikeMatch[0].length);
      continue;
    }

    // Plain text up to the next character that could start formatting
    const nextSpecial = remaining.slice(1).search(/[`*_~[]|https?:\/\/|www\./i);
    const cut = nextSpecial === -1 ? remaining.length : nextSpecial + 1;
    parts.push(remaining.substring(0, cut));
    remaining = remaining.substring(cut);
  }
  return parts;
}

/** Turns notes into plain text (for search / one-line summaries). */
export function markdownToPlainText(text) {
  return String(text || '')
    .replace(/^\s*#{1,6}\s+/gm, '')
    .replace(/^\s*[-*]\s*\[[ xX]\]\s*/gm, '')
    .replace(/^\s*[-*]\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/(\*\*|__|~~|`)/g, '')
    .replace(/(^|\s)[*_]([^*_]+)[*_]/g, '$1$2')
    .trim();
}
