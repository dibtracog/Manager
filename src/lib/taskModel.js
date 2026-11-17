// Pure helpers for reading and transforming tasks.
// Phases are the source of truth for steps when a task has them; `subtasks`
// is kept as their flattened copy so older code paths and sync stay consistent.

const MEDIA_LIST_KEYS = ['documents', 'images', 'audios', 'videos'];
const DEFAULT_PHASE_NAME = 'Checkpoints';

export function hasRealPhases(task) {
  return Array.isArray(task?.phases) && task.phases.length > 0;
}

/** Phases to display: real phases, or a single implicit phase built from flat subtasks. */
export function getTaskPhases(task) {
  if (hasRealPhases(task)) return task.phases;
  return task?.subtasks?.length ? [{ id: 'default-p1', name: DEFAULT_PHASE_NAME, subtasks: task.subtasks }] : [];
}

/** Every step of the task (from phases when present). */
export function getAllSteps(task) {
  return hasRealPhases(task)
    ? task.phases.flatMap(p => p.subtasks || [])
    : (task?.subtasks || []);
}

/** Returns a copy of the task with `phases` replaced and `subtasks` re-flattened. */
export function withPhases(task, phases) {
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
      p.id === 'default-p1' ? { ...p, id: 'phase-merged-' + source.id, name: `From "${source.title}"` } : p
    ));
    merged = withPhases(merged, [...getTaskPhases(target), ...sourcePhases]);
  } else {
    merged.subtasks = concatUnique(target.subtasks, source.subtasks);
  }

  return merged;
}
