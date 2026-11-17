// Pure helpers for reading and transforming tasks.
// Phases are the source of truth for steps when a task has them; `subtasks`
// is kept as their flattened copy so older code paths and sync stay consistent.

const MEDIA_LIST_KEYS = ['documents', 'images', 'audios', 'videos'];
const DEFAULT_PHASE_NAME = 'Checkpoints';
const DEFAULT_PHASE_ID = 'default-p1';

// The Workstation shows plain steps inside an implicit "Checkpoints" phase.
// Older versions saved that implicit phase as a real one; treat it as plain steps.
const isImplicitPhaseList = (phases) => phases.length === 1 && phases[0]?.id === DEFAULT_PHASE_ID;

export function hasRealPhases(task) {
  return Array.isArray(task?.phases) && task.phases.length > 0 && !isImplicitPhaseList(task.phases);
}

/** Phases to display: real phases, or a single implicit phase built from flat subtasks. */
export function getTaskPhases(task) {
  if (hasRealPhases(task)) return task.phases;
  return task?.subtasks?.length ? [{ id: DEFAULT_PHASE_ID, name: DEFAULT_PHASE_NAME, subtasks: task.subtasks }] : [];
}

/** Every step of the task (from phases when present). */
export function getAllSteps(task) {
  return hasRealPhases(task)
    ? task.phases.flatMap(p => p.subtasks || [])
    : (task?.subtasks || []);
}

/**
 * Returns a copy of the task with `phases` replaced and `subtasks` re-flattened.
 * Editing the implicit "Checkpoints" phase keeps the task as plain steps.
 */
export function withPhases(task, phases) {
  if (isImplicitPhaseList(phases)) return { ...task, phases: [], subtasks: phases[0].subtasks || [] };
  return { ...task, phases, subtasks: phases.flatMap(p => p.subtasks || []) };
}

/** Toggles one step by id, wherever it lives (phase or flat list). Immutable. */
export function toggleStep(task, stepId) {
  const flip = s => (s.id === stepId ? { ...s, done: !s.done } : s);
  if (hasRealPhases(task)) {
    return withPhases(task, task.phases.map(p => ({ ...p, subtasks: (p.subtasks || []).map(flip) })));
  }
  return { ...task, subtasks: (task.subtasks || []).map(flip) };
}

/**
 * The phase the feed should surface: the first phase that still has an open
 * step. Null when the task has no real phases (the feed then shows flat steps).
 */
export function getActivePhase(task) {
  if (!hasRealPhases(task)) return null;
  const index = task.phases.findIndex(p => (p.subtasks || []).some(s => !s.done));
  if (index === -1) return null;
  return { phase: task.phases[index], index, total: task.phases.length };
}

/** Steps shown on a feed card: only the active phase's steps for phased tasks. */
export function getFeedSteps(task) {
  if (!hasRealPhases(task)) return { steps: task?.subtasks || [], activePhase: null };
  const active = getActivePhase(task);
  return { steps: active ? active.phase.subtasks || [] : [], activePhase: active };
}

// ── Cognitive state ──
// state: undefined | 'active' | 'blocked' (shown as "Waiting") | 'milestone'
export const TASK_STATES = {
  active: 'active',
  waiting: 'blocked', // stored as 'blocked' to match the ranking formula / PRD
  milestone: 'milestone',
};

/** Waiting tasks stay out of the feed until their optional resume date passes. */
export function isTaskWaiting(task, now = Date.now()) {
  if (task?.state !== TASK_STATES.waiting) return false;
  return !task.resumeAt || task.resumeAt > now;
}

export function isPinned(task) {
  return Boolean(task?.pinnedAt);
}

/**
 * A waiting/snoozed task whose resume date has passed goes back to Active
 * (otherwise the Workstation would keep showing "Waiting" after it returned).
 * Returns the updated task, or the same object when nothing changes.
 */
export function resumeIfDue(task, now = Date.now()) {
  if (task?.state !== TASK_STATES.waiting || !task.resumeAt || task.resumeAt > now) return task;
  return { ...task, state: TASK_STATES.active, resumeAt: null, waitingOn: '', snoozed: false, lastInteractedAt: task.resumeAt };
}

// ── Snooze (a one-tap "Waiting until …") ──

/** Snooze presets relative to `now` (local time). Each: { key, label, until }. */
export function snoozeOptions(now = Date.now()) {
  const at = (daysAhead, hour) => {
    const d = new Date(now);
    d.setDate(d.getDate() + daysAhead);
    d.setHours(hour, 0, 0, 0);
    return d.getTime();
  };
  const options = [];
  const laterToday = now + 3 * 60 * 60 * 1000;
  if (new Date(laterToday).getDate() === new Date(now).getDate() && new Date(now).getHours() < 20) {
    options.push({ key: 'later', label: 'Later today', until: laterToday });
  }
  options.push({ key: 'tomorrow', label: 'Tomorrow', until: at(1, 8) });
  const day = new Date(now).getDay(); // 0 = Sun … 6 = Sat
  if (day >= 1 && day <= 4) {
    options.push({ key: 'weekend', label: 'This weekend', until: at(6 - day, 9) });
  }
  const daysToMonday = ((8 - day) % 7) || 7;
  options.push({ key: 'next-week', label: 'Next week', until: at(daysToMonday, 8) });
  return options;
}

/** The task snoozed until `until`: hidden from the feed, back as Active then. */
export function snoozeTask(task, until) {
  return { ...task, state: TASK_STATES.waiting, resumeAt: until, snoozed: true };
}

// ── Tags ──

/** "#Home Repair" → "home-repair" */
export function normalizeTag(raw) {
  return String(raw || '')
    .trim()
    .replace(/^#+/, '')
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^\p{L}\p{M}\p{N}_-]/gu, '')
    .slice(0, 32);
}

// A #tag starts a word: "#home", "(#dev)"; not "site.com/#section", "C#" or "issue #12"
const HASHTAG_RE = /(^|[\s([{,;])#([\p{L}\p{M}\p{N}_-]+)/gu;
const URL_RE = /\b(?:https?:\/\/|www\.)\S+/gi;

/** Tags typed while capturing, normalised like tags added in the Workstation. */
export function extractHashtags(text) {
  const withoutLinks = String(text || '').replace(URL_RE, ' ');
  const tags = [];
  for (const m of withoutLinks.matchAll(HASHTAG_RE)) {
    const tag = normalizeTag(m[2]);
    if (tag && !/^\d+$/.test(tag)) tags.push(tag); // "#12" is a number, not a tag
  }
  return [...new Set(tags)];
}

/** "Fix the sink #home #urgent" → "Fix the sink" (tags in the middle stay as written). */
export function stripTrailingHashtags(title) {
  const text = String(title || '');
  const stripped = text.replace(/(?:\s+#[\p{L}\p{M}\p{N}_-]*[\p{L}_-][\p{L}\p{M}\p{N}_-]*)+\s*$/u, '').trim();
  return stripped || text.trim(); // a title that's only tags keeps them
}

// ── Recurring tasks ──
// repeat: { every: number >= 1, unit: 'day' | 'week' | 'month' }
// Completing a repeating task sets `nextDueAt`; when that time passes the task
// comes back to the feed with its steps unticked.

export const REPEAT_PRESETS = [
  { key: 'off', label: "Doesn't repeat", repeat: null },
  { key: '1-day', label: 'Every day', repeat: { every: 1, unit: 'day' } },
  { key: '1-week', label: 'Every week', repeat: { every: 1, unit: 'week' } },
  { key: '2-week', label: 'Every 2 weeks', repeat: { every: 2, unit: 'week' } },
  { key: '1-month', label: 'Every month', repeat: { every: 1, unit: 'month' } },
  { key: '3-month', label: 'Every 3 months', repeat: { every: 3, unit: 'month' } },
  { key: '6-month', label: 'Every 6 months', repeat: { every: 6, unit: 'month' } },
  { key: '12-month', label: 'Every year', repeat: { every: 12, unit: 'month' } },
];

export function repeatKey(repeat) {
  return repeat ? `${repeat.every}-${repeat.unit}` : 'off';
}

export function repeatLabel(repeat) {
  if (!repeat) return '';
  const preset = REPEAT_PRESETS.find(p => p.key === repeatKey(repeat));
  if (preset) return preset.label;
  return `Every ${repeat.every} ${repeat.unit}${repeat.every === 1 ? '' : 's'}`;
}

/** Short badge text: "Daily", "Weekly", "Every 2 weeks", "Monthly"… */
export function repeatBadge(repeat) {
  if (!repeat) return '';
  const { every, unit } = repeat;
  if (every === 1) return { day: 'Daily', week: 'Weekly', month: 'Monthly' }[unit];
  if (every === 12 && unit === 'month') return 'Yearly';
  return `Every ${every} ${unit}s`;
}

/** When a task completed at `from` comes back (start of that day, 6:00 local). */
export function nextDueFrom(from, repeat) {
  const d = new Date(from);
  if (repeat.unit === 'day') d.setDate(d.getDate() + repeat.every);
  else if (repeat.unit === 'week') d.setDate(d.getDate() + 7 * repeat.every);
  else d.setMonth(d.getMonth() + repeat.every);
  d.setHours(6, 0, 0, 0);
  return d.getTime();
}

/** True when a completed repeating task is due to come back. */
export function isRepeatDue(task, now = Date.now()) {
  return Boolean(task?.completed && task.repeat && task.nextDueAt && task.nextDueAt <= now);
}

/** The task as it comes back for its next round: steps unticked, fresh in the feed. */
export function reopenRepeatingTask(task, now = Date.now()) {
  const untick = s => ({ ...s, done: false });
  const base = hasRealPhases(task)
    ? withPhases(task, task.phases.map(p => ({ ...p, subtasks: (p.subtasks || []).map(untick) })))
    : { ...task, subtasks: (task.subtasks || []).map(untick) };
  return {
    ...base,
    completed: false,
    completedAt: null,
    lastCompletedAt: task.completedAt || now,
    completionCount: (task.completionCount || 0) + 1,
    nextDueAt: null,
    downvotes: 0,
    lastInteractedAt: now,
  };
}

// ── Media ──

/** Local media attached to a task: [{ id, url, kind }] (YouTube/web links excluded). */
export function getTaskMedia(task) {
  const isLocal = url => typeof url === 'string' && (url.startsWith('blob:') || url.startsWith('data:'));
  const items = [];
  const seen = new Set();
  const add = (id, url, kind) => {
    if (!isLocal(url) || seen.has(url)) return;
    seen.add(url);
    items.push({ id, url, kind });
  };
  MEDIA_LIST_KEYS.forEach(key => (task?.[key] || []).forEach(a => a && add(a.id, a.url, key)));
  add(null, task?.audioUrl, 'audios');
  add(null, task?.videoLink, 'videos');
  return items;
}

/** Copy of the task with all local media removed (notes, steps and web links kept). */
export function stripTaskMedia(task) {
  const isLocal = url => typeof url === 'string' && (url.startsWith('blob:') || url.startsWith('data:'));
  const out = { ...task };
  MEDIA_LIST_KEYS.forEach(key => {
    if (Array.isArray(out[key])) out[key] = out[key].filter(a => a && !isLocal(a.url));
  });
  if (isLocal(out.audioUrl)) {
    out.audioUrl = out.audios?.[0]?.url || null;
    out.audioDuration = out.audios?.[0]?.duration || 0;
  }
  if (isLocal(out.videoLink)) out.videoLink = '';
  return out;
}

/**
 * Repairs attachments whose id differs from their Vault entry (older "Append"
 * voice memos got two different ids). Matches by local file URL, which is the
 * same for identical stored content, and adopts the Vault id.
 * Returns a Map of taskId → fixed task (only tasks that changed).
 */
export function relinkAttachmentIds(tasks, vaultAssets) {
  const vaultIds = new Set(vaultAssets.map(v => v.id));
  const vaultIdByUrl = new Map(
    vaultAssets.filter(v => typeof v.url === 'string' && v.url.startsWith('blob:')).map(v => [v.url, v.id])
  );
  const fixes = new Map();
  for (const task of tasks) {
    let changed = false;
    const out = { ...task };
    for (const key of MEDIA_LIST_KEYS) {
      if (!Array.isArray(task[key])) continue;
      out[key] = task[key].map(item => {
        if (!item || vaultIds.has(item.id)) return item;
        const vaultId = vaultIdByUrl.get(item.url);
        if (!vaultId) return item;
        changed = true;
        return { ...item, id: vaultId };
      });
    }
    if (changed) fixes.set(task.id, out);
  }
  return fixes;
}

// ── Merge ──

function concatUnique(a = [], b = []) {
  const seen = new Set();
  return [...a, ...b].filter(item => {
    if (!item) return false;
    const key = item.id || item.url || JSON.stringify(item);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Folds `source` into `target`; the result keeps target's id and title. */
export function mergeTasks(target, source, now = Date.now()) {
  const sourceNotes = [source.title, source.description].filter(Boolean).join('\n\n');
  const description = [target.description, sourceNotes && `---\nMerged from "${source.title}":\n${source.description || ''}`.trimEnd()]
    .filter(Boolean)
    .join('\n\n');

  let merged = {
    ...target,
    description,
    images: concatUnique(target.images, source.images),
    documents: concatUnique(target.documents, source.documents),
    videos: concatUnique(target.videos, source.videos),
    links: concatUnique(target.links, source.links),
    videoLink: target.videoLink || source.videoLink || '',
    tags: [...new Set([...(target.tags || []), ...(source.tags || [])])],
    downvotes: Math.min(target.downvotes || 0, source.downvotes || 0),
    pinnedAt: target.pinnedAt || source.pinnedAt || null,
    createdAt: Math.min(target.createdAt || now, source.createdAt || now),
    lastInteractedAt: now,
  };

  // Audio: legacy single audioUrl counts as one memo
  const audiosOf = t => (t.audios?.length ? t.audios : (t.audioUrl ? [{ id: 'audio-legacy-' + t.id, name: 'Voice Memo', url: t.audioUrl, duration: t.audioDuration || 1 }] : []));
  const audios = concatUnique(audiosOf(target), audiosOf(source));
  merged.audios = audios;
  merged.audioUrl = audios[0]?.url || null;
  merged.audioDuration = audios[0]?.duration || 0;

  // Steps: keep phases when either side uses them
  if (hasRealPhases(target) || hasRealPhases(source)) {
    const sourcePhases = getTaskPhases(source).map(p => (
      p.id === DEFAULT_PHASE_ID ? { ...p, id: 'phase-merged-' + source.id, name: `From "${source.title}"` } : p
    ));
    const targetPhases = getTaskPhases(target).map(p => (
      p.id === DEFAULT_PHASE_ID ? { ...p, id: 'phase-steps-' + target.id } : p
    ));
    merged = withPhases(merged, [...targetPhases, ...sourcePhases]);
  } else {
    merged.subtasks = concatUnique(target.subtasks, source.subtasks);
  }

  return merged;
}
