import { describe, expect, it } from 'vitest';
import { matchesTask, captureSteps, appendNotes } from './capture.js';

describe('quick capture', () => {
  it('preserves old notes, the new thought and extended notes in order', () => {
    expect(appendNotes('Original',' Note ',' Details ')).toBe('Original\n\nNote\n\nDetails');
    expect(appendNotes('Keep',' ','')).toBe('Keep');
  });
  it('keeps unfinished checklist text without mutating saved steps', () => {
    const prior = [{ id: 'a', title: 'Read', done: true }];
    expect(captureSteps(prior,' Review ', () => 'b')).toEqual([...prior, { id: 'b', title: 'Review', done: false }]);
    expect(captureSteps(prior, ' ', () => 'never')).toBe(prior);
    expect(prior).toHaveLength(1);
  });
  it('matches mixed tag, title and phase checklist searches', () => {
    const task = { title:'Lab report', tags:['PHY'], phases:[{ subtasks:[{ title:'Graphs' }] }] };
    expect(matchesTask(task,'#phy REPORT graphs')).toBe(true);
    expect(matchesTask(task,'#phy missing')).toBe(false);
    expect(matchesTask({title:'Only title'},'target')).toBe(false);
  });
});
