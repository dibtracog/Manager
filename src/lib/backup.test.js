import { describe, it, expect } from 'vitest';
import { parseBackup, BackupError } from './backup.js';

describe('parseBackup', () => {
  it('reads the current format (tasks + vault)', () => {
    const out = parseBackup(JSON.stringify({ version: 2, tasks: [{ id: 't1', _syncedAt: 5 }], vault: [{ id: 'v1' }] }));
    expect(out.tasks).toEqual([{ id: 't1' }]); // local-only fields dropped
    expect(out.vault).toHaveLength(1);
    expect(out.skipped).toBe(0);
  });

  it('reads legacy files (a bare list of tasks)', () => {
    const out = parseBackup(JSON.stringify([{ id: 1 }, { id: 'a' }]));
    expect(out.tasks).toHaveLength(2);
    expect(out.vault).toEqual([]);
  });

  it('skips invalid entries and counts them', () => {
    const out = parseBackup(JSON.stringify([{ id: 't1' }, { nope: true }, 'x', null]));
    expect(out.tasks).toHaveLength(1);
    expect(out.skipped).toBe(3);
  });

  it('rejects files that are not backups', () => {
    expect(() => parseBackup('not json')).toThrow(BackupError);
    expect(() => parseBackup(JSON.stringify({ foo: 1 }))).toThrow(/not a Manager backup/);
    expect(() => parseBackup(JSON.stringify([{ nope: 1 }]))).toThrow(/no valid/);
  });
});
