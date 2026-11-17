import { describe, it, expect, vi, afterEach } from 'vitest';
import { newId } from './ids.js';
import { listAppDataFiles } from './googleDrive.js';

describe('newId', () => {
  it('is unique and keeps the prefix', () => {
    const ids = new Set(Array.from({ length: 2000 }, () => newId('task')));
    expect(ids.size).toBe(2000);
    expect([...ids][0]).toMatch(/^task-[0-9a-f-]{36}$/);
    expect(newId()).not.toContain('undefined');
  });
});

describe('listAppDataFiles', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('follows Drive pagination and normalises sizes', async () => {
    const pages = {
      '': { files: [{ id: 'a', name: 'a.mp3', size: '100', createdTime: '2026-01-01T00:00:00Z' }], nextPageToken: 'p2' },
      p2: { files: [{ id: 'b', name: 'b.pdf' }] },
    };
    const fetchMock = vi.fn(async (url) => {
      const token = new URL(url).searchParams.get('pageToken') || '';
      expect(new URL(url).searchParams.get('spaces')).toBe('appDataFolder');
      return new Response(JSON.stringify(pages[token]), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const files = await listAppDataFiles('tok');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(files).toEqual([
      { id: 'a', name: 'a.mp3', size: 100, createdTime: Date.parse('2026-01-01T00:00:00Z') },
      { id: 'b', name: 'b.pdf', size: 0, createdTime: 0 },
    ]);
  });

  it('reports an expired token as DriveAuthError', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('unauthorized', { status: 401 })));
    await expect(listAppDataFiles('expired')).rejects.toMatchObject({ name: 'DriveAuthError' });
  });
});
