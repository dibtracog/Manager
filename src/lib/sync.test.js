import { describe, it, expect } from 'vitest';
import { sanitizeTaskForCloud, reattachLocalBlobs, taskFromRow, taskTimestamp } from './sync.js';

describe('sanitizeTaskForCloud', () => {
  it('never sends local files or local-only fields to the cloud', () => {
    const out = sanitizeTaskForCloud({
      id: 't',
      _syncedAt: 123,
      images: [{ id: 'i1', url: 'blob:abc' }, { id: 'i2', url: 'https://example.com/a.png' }],
      documents: [{ id: 'd1', url: 'data:application/pdf;base64,AA==' }],
      audioUrl: 'blob:audio',
      videoLink: 'blob:video',
    });
    expect(out._syncedAt).toBeUndefined();
    expect(out.images[0]).toEqual({ id: 'i1', hasLocalBlob: true });
    expect(out.images[1].url).toBe('https://example.com/a.png');
    expect(out.documents[0]).toEqual({ id: 'd1', hasLocalBlob: true });
    expect(out.audioUrl).toBe('');
    expect(out.hasLocalAudio).toBe(true);
    expect(out.videoLink).toBe('');
    expect(out.hasLocalVideoLink).toBe(true);
  });
});

describe('reattachLocalBlobs', () => {
  it("keeps the cloud's list (adds/removals) but restores files held locally", () => {
    const local = { images: [{ id: 'i1', url: 'blob:local-1' }, { id: 'gone', url: 'blob:old' }] };
    const cloud = { images: [{ id: 'i1', hasLocalBlob: true }, { id: 'i3', hasLocalBlob: true }] };
    const out = reattachLocalBlobs(cloud, local);
    expect(out.images.map(i => i.id)).toEqual(['i1', 'i3']); // "gone" was removed on another device
    expect(out.images[0].url).toBe('blob:local-1');
    expect(out.images[0].hasLocalBlob).toBeUndefined();
    expect(out.images[1].url).toBeUndefined(); // not on this device
  });

  it('restores the legacy audio and local video link', () => {
    const out = reattachLocalBlobs(
      { audioUrl: '', hasLocalAudio: true, videoLink: '', hasLocalVideoLink: true },
      { audioUrl: 'blob:a', videoLink: 'blob:v' }
    );
    expect(out.audioUrl).toBe('blob:a');
    expect(out.videoLink).toBe('blob:v');
  });
});

describe('taskFromRow', () => {
  it('builds a local task from a cloud row and marks it synced', () => {
    const row = { id: 't', title: 'Title', status: 'todo', relevance_score: 1, updated_at: '2026-11-18T10:00:00.000Z', data: { description: 'd', _syncedAt: 1 } };
    const out = taskFromRow(row, { createdAt: 42 });
    const ts = new Date(row.updated_at).getTime();
    expect(out.title).toBe('Title');
    expect(out.description).toBe('d');
    expect(out.createdAt).toBe(42); // keeps the local creation time
    expect(out.updatedAt).toBe(ts);
    expect(out._syncedAt).toBe(ts);
  });
});

describe('taskTimestamp', () => {
  it('prefers updatedAt, then lastInteractedAt, then createdAt', () => {
    expect(taskTimestamp({ updatedAt: 3, lastInteractedAt: 2, createdAt: 1 })).toBe(3);
    expect(taskTimestamp({ lastInteractedAt: 2, createdAt: 1 })).toBe(2);
    expect(taskTimestamp({ createdAt: 1 })).toBe(1);
    expect(taskTimestamp(null)).toBe(0);
  });
});
