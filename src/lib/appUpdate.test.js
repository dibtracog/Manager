import { describe, it, expect, vi, afterEach } from 'vitest';
import { isChunkLoadError, importWithReload, setBeforeReload } from './appUpdate.js';
import { safeHref, markdownToPlainText } from './inlineMarkdown.jsx';

describe('isChunkLoadError', () => {
  it('recognises missing-file errors from Chrome, Firefox and Safari', () => {
    expect(isChunkLoadError(new TypeError('Failed to fetch dynamically imported module: https://x/assets/a-123.js'))).toBe(true);
    expect(isChunkLoadError(new Error('error loading dynamically imported module'))).toBe(true);
    expect(isChunkLoadError(new Error('Importing a module script failed.'))).toBe(true);
    expect(isChunkLoadError(new Error('Cannot read properties of undefined'))).toBe(false);
  });
});

describe('importWithReload', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    setBeforeReload(null);
  });

  it('passes other errors through untouched', async () => {
    const load = importWithReload(() => Promise.reject(new Error('boom')));
    await expect(load()).rejects.toThrow('boom');
  });

  it('saves pending work and reloads once when a file is gone', async () => {
    const reload = vi.fn();
    const store = new Map();
    vi.stubGlobal('window', { location: { reload } });
    vi.stubGlobal('sessionStorage', { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) });
    const save = vi.fn();
    setBeforeReload(save);

    const missing = () => Promise.reject(new TypeError('Failed to fetch dynamically imported module'));
    importWithReload(missing)(); // never settles: the page is reloading
    await new Promise(r => setTimeout(r, 0));
    expect(save).toHaveBeenCalledTimes(1);
    expect(reload).toHaveBeenCalledTimes(1);

    // A second failure right after the reload is reported instead of looping
    await expect(importWithReload(missing)()).rejects.toThrow('dynamically imported');
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

describe('safeHref', () => {
  it('only allows web and mail links', () => {
    expect(safeHref('https://a.com')).toBe('https://a.com');
    expect(safeHref('www.a.com')).toBe('https://www.a.com');
    expect(safeHref('mailto:x@y.z')).toBe('mailto:x@y.z');
    expect(safeHref('javascript:alert(1)')).toBe(null);
    expect(safeHref('data:text/html,hi')).toBe(null);
  });
});

describe('markdownToPlainText', () => {
  it('drops Markdown symbols', () => {
    expect(markdownToPlainText('## Plan\n- [ ] **Book** [flights](https://x.com)\n> quote')).toBe('Plan\nBook flights\nquote');
  });
});
