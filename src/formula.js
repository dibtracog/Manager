// Mathematical ranking formula for Task Feed
// Completely offline, deterministic, zero-cost relevance scoring.

export function calculateRelevanceScore(task) {
  let score = 10.0; // Base score

  // 1. Cognitive State Flags (from Layer 2 Workstation)
  // Blocked / Waiting tasks are heavily suppressed from daily focus
  if (task.state === 'blocked') {
    return 0.1; // Drops off the daily focus feed completely
  }
  if (task.state === 'milestone') {
    score += 5.0; // Milestones get extra prominence
  }

  // 2. Downvotes: Direct, powerful impact
  if (task.downvotes && task.downvotes > 0) {
    score -= task.downvotes * 15.0;
  }

  // 3. Information Weight (W) - Richness signals importance
  if (task.audioUrl) score += 8.0;
  if (task.documents && task.documents.length > 0) score += 6.0;
  if (task.images && task.images.length > 0) score += 5.0;
  if (task.videoLink) score += 5.0;
  
  // Calculate subtasks from either phases or flat subtasks
  let totalSubtasks = (task.subtasks || []).length;
  let completedSubtasks = (task.subtasks || []).filter(s => s.done).length;

  if (task.phases && task.phases.length > 0) {
    task.phases.forEach(p => {
      if (p.subtasks) {
        totalSubtasks += p.subtasks.length;
        completedSubtasks += p.subtasks.filter(s => s.done).length;
      }
    });
  }

  score += totalSubtasks * 1.5;

  // 4. Momentum Bonus (M) - The Zeigarnik Effect
  if (totalSubtasks > 0 && completedSubtasks > 0 && completedSubtasks < totalSubtasks) {
    score += 10.0; // High active momentum for started tasks
  }

  if (task.description) {
    score += Math.min(4.0, task.description.trim().length / 40);
  }

  // 5. Time Decay (T) - Cooling curve over days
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
