import { describe, it, expect, beforeEach } from 'vitest';
import { api, safeStorage } from '../src/lib/api.ts';

describe('Phase 8: Spaced Repetition (SM-2 & Due Cards)', () => {
  const user1 = '00000000-0000-0000-0000-000000000001';
  const user2 = '00000000-0000-0000-0000-000000000002';

  beforeEach(() => {
    safeStorage.clear();
  });

  it('updates card interval_days, reps, and sets next due_at correctly', async () => {
    const note = await api.createNote(user1, {
      title: 'Operating Systems Deadlocks',
      body: 'Deadlock requires mutual exclusion, hold and wait, no preemption, and circular wait.',
    });

    const cards = await api.generateCards(user1, note.id);
    const card = cards[0];

    // Initial state
    expect(card.interval_days).toBe(0);
    expect(card.reps).toBe(0);

    // Review card with 3 days interval
    const reviewed = await api.reviewCard(user1, card.id, 3);
    expect(reviewed.interval_days).toBe(3);
    expect(reviewed.reps).toBe(1);

    // Verify due_at is approximately 3 days in the future
    const expectedFutureMs = Date.now() + 3 * 864e5;
    const actualDueMs = new Date(reviewed.due_at).getTime();
    expect(Math.abs(actualDueMs - expectedFutureMs)).toBeLessThan(5000);
  });

  it('adjusts ease factor using SM-2 style feedback', async () => {
    const note = await api.createNote(user1, {
      title: 'Thermodynamics',
      body: 'Entropy of an isolated system always increases over time.',
    });
    const cards = await api.generateCards(user1, note.id);
    const card = cards[0];

    // Card initial ease = 2.5
    expect(card.ease).toBe(2.5);

    // Review 1: interval 3d (> 0d) -> ease increases by 0.15 (2.5 -> 2.65)
    const rev1 = await api.reviewCard(user1, card.id, 3);
    expect(rev1.ease).toBe(2.65);

    // Review 2: interval 1d (<= 3d, student struggled) -> ease decreases by 0.15 (2.65 -> 2.50)
    const rev2 = await api.reviewCard(user1, card.id, 1);
    expect(rev2.ease).toBe(2.5);
  });

  it('filters cards by due_at <= now, excluding future due cards', async () => {
    const note = await api.createNote(user1, {
      title: 'Data Structures Trees',
      body: 'Red-Black tree is a self-balancing binary search tree.',
    });
    const cards = await api.generateCards(user1, note.id);
    const card1 = cards[0];

    // Initially cards are due right away (due_at = now)
    let dueCards = await api.getDueCards(user1);
    expect(dueCards.some((c) => c.id === card1.id)).toBe(true);

    // Review card1 with 7 days interval -> due in 7 days
    await api.reviewCard(user1, card1.id, 7);

    // Now card1 is no longer due today
    dueCards = await api.getDueCards(user1);
    expect(dueCards.some((c) => c.id === card1.id)).toBe(false);

    // User 2 should have no due cards
    const user2Due = await api.getDueCards(user2);
    expect(user2Due).toHaveLength(0);
  });
});
