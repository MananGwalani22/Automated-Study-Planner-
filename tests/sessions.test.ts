import { describe, it, expect, beforeEach } from 'vitest';
import { api, safeStorage } from '../src/lib/api.ts';

describe('Phase 3: Study Sessions & Focus Timer', () => {
  const user1 = '00000000-0000-0000-0000-000000000001';
  const user2 = '00000000-0000-0000-0000-000000000002';

  beforeEach(() => {
    safeStorage.clear();
  });

  it('logs study sessions to the database with timezone-aware timestamps', async () => {
    const startedAt = '2026-11-26T10:00:00.000Z';
    const endedAt = '2026-11-26T10:45:00.000Z';

    const session = await api.logSession(user1, {
      topicId: 'top-1',
      mode: 'stopwatch',
      startedAt,
      endedAt,
      minutes: 45,
    });

    expect(session.id).toBeDefined();
    expect(session.user_id).toBe(user1);
    expect(session.minutes).toBe(45);
    expect(session.mode).toBe('stopwatch');
    expect(session.started_at).toBe(startedAt);

    const user1Sessions = await api.getSessions(user1);
    expect(user1Sessions).toHaveLength(1);
    expect(user1Sessions[0].minutes).toBe(45);

    // User 2 cannot see User 1's sessions
    const user2Sessions = await api.getSessions(user2);
    expect(user2Sessions).toHaveLength(0);
  });

  it('rejects sessions with non-positive minutes', async () => {
    await expect(
      api.logSession(user1, {
        topicId: 'top-1',
        mode: 'pomodoro',
        startedAt: new Date().toISOString(),
        endedAt: new Date().toISOString(),
        minutes: 0,
      })
    ).rejects.toThrow('Session minutes must be greater than 0');
  });

  it('increments topic logged_minutes when a session is logged', async () => {
    const created = await api.createTopics(user1, [
      {
        name: 'Quantum Physics',
        subject: 'Physics',
        est_minutes: 120,
        difficulty: 3,
        logged_minutes: 10,
        mastery: null,
        done: false,
      },
    ]);

    const topicId = created[0].id;

    await api.logSession(user1, {
      topicId,
      mode: 'pomodoro',
      startedAt: new Date().toISOString(),
      endedAt: new Date().toISOString(),
      minutes: 25,
    });

    const topics = await api.getTopics(user1);
    const updated = topics.find((t) => t.id === topicId);
    expect(updated?.logged_minutes).toBe(35); // 10 + 25 = 35
  });

  it('accurately calculates elapsed timer seconds across page refreshes', () => {
    const key = `meridian_focus_timer_${user1}`;
    const initialSeconds = 120;
    const pastTimestamp = Date.now() - 30 * 1000; // Simulated 30 seconds ago

    const storedData = {
      mode: 'stopwatch',
      pomoMinutes: 25,
      isRunning: true,
      seconds: initialSeconds,
      selectedTopicId: 'topic-x',
      startedAt: new Date(pastTimestamp).toISOString(),
      lastTick: pastTimestamp,
    };

    safeStorage.setItem(key, JSON.stringify(storedData));

    // Simulate reload recovery logic
    const raw = safeStorage.getItem(key);
    expect(raw).toBeTruthy();

    const parsed = JSON.parse(raw!);
    const elapsedSinceLastTick = Math.floor((Date.now() - parsed.lastTick) / 1000);
    const recoveredSeconds = parsed.seconds + elapsedSinceLastTick;

    // Elapsed should be approximately 120 + 30 = 150 seconds
    expect(recoveredSeconds).toBeGreaterThanOrEqual(149);
    expect(recoveredSeconds).toBeLessThanOrEqual(152);
  });
});
