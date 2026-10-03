// Mathematical ranking formula for Task Feed
// Completely offline, deterministic, zero-cost relevance scoring.

export function calculateRelevanceScore(task) {
  let score = 10.0; // Base score

  // 1. Downvotes: Direct, powerful impact
  // Each downvote dramatically drops the task's priority so it demotes immediately
  if (task.downvotes && task.downvotes > 0) {
    score -= task.downvotes * 15.0;
  }

  // 2. Information Weight (W) - Richness signals importance
  if (task.audioUrl) score += 8.0;
  if (task.documents && task.documents.length > 0) score += 6.0;
  if (task.images && task.images.length > 0) score += 5.0;
  if (task.videoLink) score += 5.0;
  
  const subtasks = task.subtasks || [];
  score += subtasks.length * 1.5;

  // 3. Momentum Bonus (M) - The Zeigarnik Effect
  // If at least one subtask is checked off and some remain incomplete
  const completedSubtasks = subtasks.filter(s => s.done).length;
  if (subtasks.length > 0 && completedSubtasks > 0 && completedSubtasks < subtasks.length) {
    score += 10.0; // High active momentum for started tasks
  }

  if (task.description) {
    score += Math.min(4.0, task.description.trim().length / 40);
  }

  // 4. Time Decay (T) - Cooling curve over days
  const now = Date.now();
  const lastActive = task.lastInteractedAt || task.createdAt || now;
  const deltaHours = Math.max(0, (now - lastActive) / (1000 * 60 * 60));
  
  // Power-law cooling curve
  const timeDecay = 1.0 / Math.pow(1.0 + (deltaHours / 48.0), 0.7);

  return score * timeDecay;
}

// Fixed display rules:
// If total active tasks <= 3: display all of them (minimum 3 if available)
// Maximum of 5 tasks displayed at any time.
export function calculateTopFocusCount(activeCount) {
  if (activeCount <= 3) return activeCount;
  return Math.min(5, activeCount);
}
