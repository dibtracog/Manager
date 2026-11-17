import { describe, it, expect } from 'vitest';
import {
  hasRealPhases,
  getTaskPhases,
  getAllSteps,
  withPhases,
  toggleStep,
  getActivePhase,
  getFeedSteps,
  isTaskWaiting,
  resumeIfDue,
  snoozeOptions,
  snoozeTask,
  TASK_STATES,
  getTaskMedia,
  stripTaskMedia,
  mergeTasks,
  relinkAttachmentIds,
  normalizeTag,
  extractHashtags,
  stripTrailingHashtags,
  nextDueFrom,
  isRepeatDue,
  reopenRepeatingTask,
  repeatBadge,
} from './taskModel.js';

const step = (id, done = false) => ({ id, title: id, done });
const phased = () => ({
  id: 't',
  title: 'Project',
  phases: [
    { id: 'p1', name: 'Plan', subtasks: [step('a', true)] },
    { id: 'p2', name: 'Build', subtasks: [step('b'), step('c')] },
  ],
  subtasks: [step('a', true), step('b'), step('c')],
});

describe('phases', () => {
  it('treats a lone implicit "Checkpoints" phase as plain steps', () => {
    const t = { phases: [{ id: 'default-p1', name: 'Checkpoints', subtasks: [step('a')] }], subtasks: [step('a')] };
    expect(hasRealPhases(t)).toBe(false);
    expect(getTaskPhases(t)[0].id).toBe('default-p1');
  });

  it('withPhases keeps plain steps plain when editing the implicit phase', () => {
    const t = { subtasks: [step('a')] };
    const out = withPhases(t, [{ id: 'default-p1', name: 'Checkpoints', subtasks: [step('a'), step('b')] }]);
    expect(out.phases).toEqual([]);
    expect(out.subtasks.map(s => s.id)).toEqual(['a', 'b']);
  });

  it('toggleStep updates the phase and the flattened list together', () => {
    const out = toggleStep(phased(), 'b');
    expect(out.phases[1].subtasks[0].done).toBe(true);
    expect(out.subtasks.find(s => s.id === 'b').done).toBe(true);
  });

  it('toggleStep does not mutate the original task', () => {
    const t = phased();
    toggleStep(t, 'b');
    expect(t.phases[1].subtasks[0].done).toBe(false);
  });

  it('feed shows only the first phase with open steps', () => {
    const { steps, activePhase } = getFeedSteps(phased());
    expect(activePhase.index).toBe(1);
    expect(steps.map(s => s.id)).toEqual(['b', 'c']);
  });

  it('active phase is null once every step is done', () => {
    let t = phased();
    t = toggleStep(toggleStep(t, 'b'), 'c');
    expect(getActivePhase(t)).toBeNull();
    expect(getAllSteps(t).every(s => s.done)).toBe(true);
  });
});

describe('waiting & snooze', () => {
  const now = new Date(2026, 10, 18, 10, 0).getTime(); // Wed 18 Nov 2026, 10:00

  it('waiting without a date stays hidden; with a past date it returns', () => {
    expect(isTaskWaiting({ state: TASK_STATES.waiting }, now)).toBe(true);
    expect(isTaskWaiting({ state: TASK_STATES.waiting, resumeAt: now + 1 }, now)).toBe(true);
    expect(isTaskWaiting({ state: TASK_STATES.waiting, resumeAt: now - 1 }, now)).toBe(false);
  });

  it('resumeIfDue switches a due task back to Active and leaves others alone', () => {
    const due = { state: TASK_STATES.waiting, resumeAt: now - 1000, snoozed: true, waitingOn: 'x' };
    const out = resumeIfDue(due, now);
    expect(out.state).toBe(TASK_STATES.active);
    expect(out.resumeAt).toBeNull();
    expect(out.snoozed).toBe(false);
    const notDue = { state: TASK_STATES.waiting, resumeAt: now + 1000 };
    expect(resumeIfDue(notDue, now)).toBe(notDue);
  });

  it('snooze options are in the future and include tomorrow and next week', () => {
    const opts = snoozeOptions(now);
    expect(opts.every(o => o.until > now)).toBe(true);
    const keys = opts.map(o => o.key);
    expect(keys).toEqual(expect.arrayContaining(['later', 'tomorrow', 'weekend', 'next-week']));
    const tomorrow = new Date(opts.find(o => o.key === 'tomorrow').until);
    expect(tomorrow.getDate()).toBe(19);
    expect(tomorrow.getHours()).toBe(8);
    expect(new Date(opts.find(o => o.key === 'next-week').until).getDay()).toBe(1); // Monday
  });

  it('no "later today" late in the evening', () => {
    const late = new Date(2026, 10, 18, 22, 0).getTime();
    expect(snoozeOptions(late).map(o => o.key)).not.toContain('later');
  });

  it('snoozeTask hides the task until the chosen time', () => {
    const t = snoozeTask({ id: 'x' }, now + 5000);
    expect(isTaskWaiting(t, now)).toBe(true);
    expect(isTaskWaiting(t, now + 6000)).toBe(false);
  });
});

describe('recurring tasks', () => {
  it('computes the next round at 06:00 local', () => {
    const from = new Date(2026, 0, 31, 15, 30).getTime();
    expect(new Date(nextDueFrom(from, { every: 1, unit: 'day' }))).toEqual(new Date(2026, 1, 1, 6));
    expect(new Date(nextDueFrom(from, { every: 2, unit: 'week' }))).toEqual(new Date(2026, 1, 14, 6));
    expect(new Date(nextDueFrom(from, { every: 1, unit: 'month' })).getMonth()).toBe(2); // Jan 31 + 1 month rolls into March
  });

  it('reopens with steps unticked and counts completions', () => {
    const now = Date.now();
    const t = { ...phased(), completed: true, completedAt: now - 10, repeat: { every: 1, unit: 'week' }, nextDueAt: now - 1, downvotes: 2 };
    expect(isRepeatDue(t, now)).toBe(true);
    const out = reopenRepeatingTask(t, now);
    expect(out.completed).toBe(false);
    expect(getAllSteps(out).some(s => s.done)).toBe(false);
    expect(out.completionCount).toBe(1);
    expect(out.downvotes).toBe(0);
    expect(out.nextDueAt).toBeNull();
  });

  it('badge text', () => {
    expect(repeatBadge({ every: 1, unit: 'week' })).toBe('Weekly');
    expect(repeatBadge({ every: 12, unit: 'month' })).toBe('Yearly');
    expect(repeatBadge({ every: 3, unit: 'day' })).toBe('Every 3 days');
  });
});

describe('media', () => {
  const task = {
    images: [{ id: 'i1', url: 'blob:local/1' }, { id: 'i2', url: 'https://example.com/x.png' }],
    documents: [{ id: 'd1', url: 'data:application/pdf;base64,AA==' }],
    audioUrl: 'blob:local/a',
    audios: [{ id: 'a1', url: 'blob:local/a' }],
    videoLink: 'https://youtu.be/abc',
  };

  it('finds only local files (no web links), without duplicates', () => {
    const urls = getTaskMedia(task).map(m => m.url);
    expect(urls).toHaveLength(3);
    expect(urls).toEqual(expect.arrayContaining(['blob:local/1', 'data:application/pdf;base64,AA==', 'blob:local/a']));
  });

  it('stripTaskMedia keeps web links and notes', () => {
    const out = stripTaskMedia({ ...task, description: 'keep me' });
    expect(out.images).toEqual([{ id: 'i2', url: 'https://example.com/x.png' }]);
    expect(out.documents).toEqual([]);
    expect(out.audios).toEqual([]);
    expect(out.audioUrl).toBeNull();
    expect(out.videoLink).toBe('https://youtu.be/abc');
    expect(out.description).toBe('keep me');
  });
});

describe('relinkAttachmentIds', () => {
  it('adopts the Vault id for an attachment with the same local file', () => {
    const tasks = [{ id: 't1', audios: [{ id: 'audio-1', url: 'blob:x/1' }] }];
    const vault = [{ id: 'audio-2', url: 'blob:x/1' }];
    const fixes = relinkAttachmentIds(tasks, vault);
    expect(fixes.get('t1').audios[0].id).toBe('audio-2');
  });

  it('leaves attachments that already match, or have no local file', () => {
    const tasks = [
      { id: 't1', audios: [{ id: 'audio-2', url: 'blob:x/1' }] },
      { id: 't2', images: [{ id: 'img-9' }] },
    ];
    expect(relinkAttachmentIds(tasks, [{ id: 'audio-2', url: 'blob:x/1' }]).size).toBe(0);
  });
});

describe('mergeTasks', () => {
  it('combines notes, steps, attachments and tags, keeping the target id/title', () => {
    const target = { id: 'T', title: 'Target', description: 'target notes', subtasks: [step('t1')], tags: ['a'], images: [{ id: 'i1' }], downvotes: 2, createdAt: 200 };
    const source = { id: 'S', title: 'Source', description: 'source notes', subtasks: [step('s1')], tags: ['b', 'a'], images: [{ id: 'i1' }, { id: 'i2' }], downvotes: 0, createdAt: 100 };
    const m = mergeTasks(target, source, 999);
    expect(m.id).toBe('T');
    expect(m.title).toBe('Target');
    expect(m.description).toContain('target notes');
    expect(m.description).toContain('source notes');
    expect(m.subtasks.map(s => s.id)).toEqual(['t1', 's1']);
    expect(m.tags).toEqual(['a', 'b']);
    expect(m.images.map(i => i.id)).toEqual(['i1', 'i2']);
    expect(m.downvotes).toBe(0);
    expect(m.createdAt).toBe(100);
  });

  it('keeps phases when either side has them', () => {
    const m = mergeTasks(phased(), { id: 'S', title: 'Extra', subtasks: [step('x')] });
    expect(m.phases.map(p => p.name)).toEqual(['Plan', 'Build', 'From "Extra"']);
    expect(m.subtasks.map(s => s.id)).toEqual(['a', 'b', 'c', 'x']);
  });
});

describe('normalizeTag', () => {
  it('lowercases, strips # and joins words', () => {
    expect(normalizeTag('#Home Repair')).toBe('home-repair');
    expect(normalizeTag('  ##dev ')).toBe('dev');
    expect(normalizeTag('!!!')).toBe('');
  });
});

describe('extractHashtags', () => {
  it('keeps hyphens and non-English letters, dedupes', () => {
    expect(extractHashtags('Fix tap #home-repair #Home-Repair #घर #काम')).toEqual(['home-repair', 'घर', 'काम']);
  });
  it('ignores links, numbers and words like C#', () => {
    expect(extractHashtags('see https://site.com/#section and www.x.com/#a, issue #12, learn C# #dev')).toEqual(['dev']);
  });
  it('finds tags at line starts and after brackets', () => {
    expect(extractHashtags('#work\n(#urgent) notes')).toEqual(['work', 'urgent']);
  });
});

describe('stripTrailingHashtags', () => {
  it('removes tags typed at the end of the title only', () => {
    expect(stripTrailingHashtags('Fix the sink #home #urgent')).toBe('Fix the sink');
    expect(stripTrailingHashtags('Read #dev book')).toBe('Read #dev book');
    expect(stripTrailingHashtags('Close issue #12')).toBe('Close issue #12');
  });
  it('keeps a title that is only tags', () => {
    expect(stripTrailingHashtags('#home')).toBe('#home');
  });
});
