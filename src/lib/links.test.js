import { describe, it, expect } from 'vitest';
import { normalizeLinkUrl, looksLikeLink, suggestLinkName, linkHost, makeLink, isLinkAsset, linkToVaultAsset } from './links.js';
import { vaultRow, vaultFromRow, sanitizeTaskForCloud } from './sync.js';
import { mergeTasks } from './taskModel.js';

describe('normalizeLinkUrl', () => {
  it('accepts bare domains and full addresses', () => {
    expect(normalizeLinkUrl('youtube.com')).toBe('https://youtube.com/');
    expect(normalizeLinkUrl('  www.example.com/a?b=1  ')).toBe('https://www.example.com/a?b=1');
    expect(normalizeLinkUrl('http://localhost:5173/x')).toBe('http://localhost:5173/x');
    expect(normalizeLinkUrl('https://docs.google.com/document/d/abc/edit')).toBe('https://docs.google.com/document/d/abc/edit');
  });

  it('rejects things that are not web pages', () => {
    for (const bad of ['', 'hello', 'not a link', 'javascript:alert(1)', 'data:text/html,hi', 'file:///C:/x', 'mailto:a@b.c', 'https://', 'https://.com', 'ftp://example.com']) {
      expect(normalizeLinkUrl(bad)).toBeNull();
    }
  });
});

describe('looksLikeLink (paste detection)', () => {
  it('only treats a single address with a scheme or www. as a link', () => {
    expect(looksLikeLink('https://youtube.com/watch?v=abc')).toBe(true);
    expect(looksLikeLink('www.example.com')).toBe(true);
    expect(looksLikeLink('notes.txt')).toBe(false);
    expect(looksLikeLink('see https://example.com')).toBe(false);
  });
});

describe('suggestLinkName', () => {
  it('names well-known sites', () => {
    expect(suggestLinkName('https://www.youtube.com/watch?v=x')).toBe('YouTube');
    expect(suggestLinkName('https://youtu.be/x')).toBe('YouTube');
    expect(suggestLinkName('https://docs.google.com/spreadsheets/d/1')).toBe('Google Sheets');
    expect(suggestLinkName('https://docs.google.com/document/d/1')).toBe('Google Docs');
    expect(suggestLinkName('https://github.com/a/b')).toBe('GitHub');
    expect(suggestLinkName('https://en.wikipedia.org/wiki/X')).toBe('Wikipedia');
  });

  it('falls back to the host', () => {
    expect(suggestLinkName('https://www.nptel.ac.in/courses')).toBe('nptel.ac.in');
    expect(linkHost('https://www.nptel.ac.in/courses')).toBe('nptel.ac.in');
  });
});

describe('makeLink', () => {
  it('uses the typed name, or the site name', () => {
    expect(makeLink({ url: 'youtube.com', name: '  Lecture  ' }, () => 'id1')).toMatchObject({ id: 'id1', name: 'Lecture', url: 'https://youtube.com/' });
    expect(makeLink({ url: 'youtube.com' }, () => 'id2').name).toBe('YouTube');
    expect(makeLink({ url: 'nope' }, () => 'x')).toBeNull();
  });
});

describe('links in sync, Vault and merge', () => {
  const link = { id: 'link-1', name: 'YouTube', url: 'https://youtube.com/', createdAt: 1 };

  it('keeps a Vault link address in the cloud copy and restores it on another device', () => {
    const asset = linkToVaultAsset(link);
    expect(isLinkAsset(asset)).toBe(true);
    const row = vaultRow(asset, { id: 'u' }, null, 1000);
    expect(row.category).toBe('link');
    expect(row.metadata.webUrl).toBe('https://youtube.com/');
    const back = vaultFromRow({ ...row, updated_at: new Date(1000).toISOString() }, null);
    expect(back.url).toBe('https://youtube.com/');
    expect(back.name).toBe('YouTube');
  });

  it('never stores a local file address as a web link', () => {
    const row = vaultRow({ id: 'f', name: 'a.pdf', url: 'blob:abc', category: 'documents' }, { id: 'u' }, 'drive-1', 1000);
    expect(row.metadata.webUrl).toBeUndefined();
  });

  it('task links sync as they are', () => {
    expect(sanitizeTaskForCloud({ id: 't', links: [link] }).links).toEqual([link]);
  });

  it('merging tasks keeps both sets of links without duplicates', () => {
    const other = { id: 'link-2', name: 'Docs', url: 'https://docs.google.com/', createdAt: 2 };
    const merged = mergeTasks({ id: 'a', title: 'A', links: [link] }, { id: 'b', title: 'B', links: [link, other] });
    expect(merged.links.map(l => l.id)).toEqual(['link-1', 'link-2']);
  });
});
