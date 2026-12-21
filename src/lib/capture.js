// Keep capture and search semantics independent of the view and persistence layer.
export function appendNotes(previous, title, notes) {
  return [previous, title.trim(), notes.trim()].filter(Boolean).join('\n\n');
}

export function captureSteps(steps, input, newId) {
  const title = input.trim();
  return title ? [...steps, { id: newId(), title, done: false }] : steps;
}

export function matchesTask(task, query) {
  const terms = query.toLowerCase().trim().split(/\s+/);
  const steps = [...(task.subtasks || []), ...(task.phases || []).flatMap(p => p.subtasks || [])];
  const fields = [
    task.title, task.description, ...(task.tags || []).map(t => '#' + t),
    ...steps.map(step => step.title)
  ].filter(Boolean).join('\n').toLowerCase();
  return terms.every(term => fields.includes(term));
}
