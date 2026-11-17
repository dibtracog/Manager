// Mathematical ranking formula for Task Feed
// Completely offline, deterministic, zero-cost relevance scoring.

// Each downvote multiplies the score by this factor (1 → 30%, 2 → 9%, 3 → 2.7%).
// Multiplicative so scores never go negative and time decay keeps working
// (with a flat −15 penalty a downvoted task's negative score *rose* toward 0
// as it aged, and one downvote erased all other signals).
const DOWNVOTE_FACTOR = 0.3;

/**
 * @param {object} task
 * @param {number} [now=Date.now()] - pass a shared timestamp so a whole feed is scored consistently
 */
export function calculateRelevanceScore(task, now = Date.now()) {
  let score = 10.0; // Base score

  // 1. Cognitive State Flags (from Layer 2 Workstation)
  // Blocked / Waiting tasks are heavily suppressed from daily focus
  if (task.state === 'blocked') {
    return 0.1; // Drops off the daily focus feed completely
  }
  if (task.state === 'milestone') {
    score += 5.0; // Milestones get extra prominence
  }

  // 3. Information Weight (W) - Richness signals importance
  if (task.audioUrl || (task.audios && task.audios.length > 0)) score += 8.0;
  if (task.documents && task.documents.length > 0) score += 6.0;
  if (task.images && task.images.length > 0) score += 5.0;
  if (task.videoLink) score += 5.0;
  
  // Calculate subtasks from either phases or flat subtasks (single source of truth)
  const allSubtasks = (task.phases && task.phases.length > 0)
    ? task.phases.flatMap(p => p.subtasks || [])
    : (task.subtasks || []);
  const totalSubtasks = allSubtasks.length;
  const completedSubtasks = allSubtasks.filter(s => s.done).length;

  score += totalSubtasks * 1.5;

  // 4. Momentum Bonus (M) - The Zeigarnik Effect
  if (totalSubtasks > 0 && completedSubtasks > 0 && completedSubtasks < totalSubtasks) {
    score += 10.0; // High active momentum for started tasks
  }

  if (task.description) {
    score += Math.min(4.0, task.description.trim().length / 40);
  }

  // 5. Time Decay (T) - Cooling curve over days
  const lastActive = task.lastInteractedAt || task.createdAt || now;
  const deltaHours = Math.max(0, (now - lastActive) / (1000 * 60 * 60));

  // Power-law cooling curve
  const timeDecay = 1.0 / Math.pow(1.0 + (deltaHours / 48.0), 0.7);

  // 6. Downvotes: strong multiplicative demotion
  const downvotes = Math.max(0, task.downvotes || 0);
  const downvotePenalty = Math.pow(DOWNVOTE_FACTOR, downvotes);

  return score * timeDecay * downvotePenalty;
}

// Fixed display rules:
// If total active tasks <= 3: display all of them (minimum 3 if available)
// Maximum of 5 tasks displayed at any time.
export function calculateTopFocusCount(activeCount) {
  if (activeCount <= 3) return activeCount;
  return Math.min(5, activeCount);
}
