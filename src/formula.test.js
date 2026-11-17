import { describe, it, expect } from 'vitest';
import { calculateRelevanceScore, calculateTopFocusCount } from './formula.js';

const now = Date.now();
const base = { title: 'x', createdAt: now, lastInteractedAt: now };
const score = (t) => calculateRelevanceScore({ ...base, ...t }, now);

describe('calculateRelevanceScore', () => {
  it('a fresh, empty task scores the base 10', () => {
    expect(score({})).toBeCloseTo(10);
  });

  it('downvotes demote multiplicatively and never go negative', () => {
    const s = [0, 1, 2, 5].map(d => score({ downvotes: d }));
    expect(s[1]).toBeCloseTo(s[0] * 0.3);
    expect(s[2]).toBeCloseTo(s[0] * 0.09);
    expect(s.every(v => v > 0)).toBe(true);
  });

  it('older tasks score lower (time decay)', () => {
    expect(score({ lastInteractedAt: now - 7 * 864e5 })).toBeLessThan(score({}));
  });

  it('waiting tasks are suppressed until their resume date', () => {
    expect(score({ state: 'blocked' })).toBe(0.1);
    expect(score({ state: 'blocked', resumeAt: now - 1 })).toBeGreaterThan(1);
  });

  it('milestones and rich context rank higher', () => {
    expect(score({ state: 'milestone' })).toBeGreaterThan(score({}));
    expect(score({ documents: [{ id: 'd' }] })).toBeGreaterThan(score({}));
  });

  it('started work gets a momentum bonus (steps read from phases)', () => {
    const phased = {
      phases: [{ id: 'p', name: 'P', subtasks: [{ id: 'a', done: true }, { id: 'b', done: false }] }],
      subtasks: [],
    };
    const notStarted = { subtasks: [{ id: 'a', done: false }, { id: 'b', done: false }] };
    expect(score(phased)).toBeGreaterThan(score(notStarted));
  });
});

describe('calculateTopFocusCount', () => {
  it('shows all of up to 3, and at most 5', () => {
    expect(calculateTopFocusCount(0)).toBe(0);
    expect(calculateTopFocusCount(3)).toBe(3);
    expect(calculateTopFocusCount(4)).toBe(4);
    expect(calculateTopFocusCount(50)).toBe(5);
  });
});
