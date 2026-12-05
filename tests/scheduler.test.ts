import { describe, it, expect } from 'vitest';
import { generatePlan, layoutBlocks } from '../src/lib/scheduler.ts';
import { Topic } from '../src/lib/types.ts';

describe('Phase 4: Scheduler Unit Tests (Written before implementation)', () => {
  const baseTopic = (overrides: Partial<Topic> = {}): Topic => ({
    id: 'top-1',
    user_id: 'user-1',
    name: 'Sample Topic',
    subject: 'General',
    est_minutes: 90,
    difficulty: 2,
    mastery: null,
    done: false,
    logged_minutes: 0,
    ...overrides,
  });

  it('handles empty topic list gracefully', () => {
    const plan = generatePlan({
      topics: [],
      dailyHours: 4,
      peakHour: 20,
      hardInPeak: true,
      daysUntilExam: 14,
      loggedTodayMinutes: 0,
    });

    expect(plan.days).toHaveLength(14);
    expect(plan.left).toBe(0);
    expect(plan.days.every((d) => d.blocks.length === 0)).toBe(true);
    expect(plan.days.every((d) => d.totalMins === 0)).toBe(true);
  });

  it('schedules a single topic with 1, 3, and 7 day reviews', () => {
    const topic = baseTopic({
      id: 'topic-bio',
      name: 'Cell Biology',
      est_minutes: 60,
      difficulty: 1,
    });

    const plan = generatePlan({
      topics: [topic],
      dailyHours: 4,
      peakHour: 20,
      hardInPeak: true,
      daysUntilExam: 14,
      loggedTodayMinutes: 0,
    });

    // Day 0: Study Cell Biology
    const day0 = plan.days[0];
    expect(day0.blocks.length).toBeGreaterThan(0);
    const studyBlock = day0.blocks.find((b) => b.kind === 'study');
    expect(studyBlock).toBeDefined();
    expect(studyBlock?.topic.name).toBe('Cell Biology');

    // Review blocks should land on D+1, D+3, D+7
    const reviewDay1 = plan.days[1].blocks.find((b) => b.kind === 'review' && b.tag === 'Review D+1');
    const reviewDay3 = plan.days[3].blocks.find((b) => b.kind === 'review' && b.tag === 'Review D+3');
    const reviewDay7 = plan.days[7].blocks.find((b) => b.kind === 'review' && b.tag === 'Review D+7');

    expect(reviewDay1).toBeDefined();
    expect(reviewDay1?.mins).toBe(20);
    expect(reviewDay3).toBeDefined();
    expect(reviewDay3?.mins).toBe(20);
    expect(reviewDay7).toBeDefined();
    expect(reviewDay7?.mins).toBe(20);
  });

  it('detects when a plan will not fit before the exam (left > 0)', () => {
    // 20 heavy topics with only 2 days left and 2h/day cap
    const topics: Topic[] = Array.from({ length: 20 }, (_, i) =>
      baseTopic({
        id: `topic-${i}`,
        name: `Heavy Topic ${i}`,
        est_minutes: 180,
        difficulty: 3,
      })
    );

    const plan = generatePlan({
      topics,
      dailyHours: 2,
      peakHour: 20,
      hardInPeak: true,
      daysUntilExam: 2,
      loggedTodayMinutes: 0,
    });

    expect(plan.days).toHaveLength(2);
    expect(plan.left).toBeGreaterThan(0); // Won't fit warning condition
  });

  it('enforces the daily budget cap (never exceeds min(8, daily_hours) * 60)', () => {
    const topics: Topic[] = Array.from({ length: 10 }, (_, i) =>
      baseTopic({
        id: `topic-${i}`,
        name: `Topic ${i}`,
        est_minutes: 150,
        difficulty: 2,
      })
    );

    const requestedDailyHours = 12; // Intentionally asking for > 8h
    const plan = generatePlan({
      topics,
      dailyHours: requestedDailyHours,
      peakHour: 20,
      hardInPeak: true,
      daysUntilExam: 10,
      loggedTodayMinutes: 0,
    });

    const maxBudgetMinutes = 8 * 60; // Hard cap at 8h
    for (const day of plan.days) {
      expect(day.totalMins).toBeLessThanOrEqual(maxBudgetMinutes);
    }
  });

  it("reduces today's budget by what is already logged today", () => {
    const topic = baseTopic({
      est_minutes: 240,
      difficulty: 2,
    });

    const dailyBudgetMinutes = 4 * 60; // 240 minutes
    const loggedToday = 150; // Already studied 150m today

    const plan = generatePlan({
      topics: [topic],
      dailyHours: 4,
      peakHour: 20,
      hardInPeak: true,
      daysUntilExam: 5,
      loggedTodayMinutes: loggedToday,
    });

    const day0 = plan.days[0];
    // Remaining budget for today is 240 - 150 = 90 mins
    expect(day0.totalMins).toBeLessThanOrEqual(dailyBudgetMinutes - loggedToday);
  });

  it('places hard topics at the peak hour and regular topics starting at 9:00 AM (540m)', () => {
    const hardTopic = baseTopic({
      id: 'hard-1',
      name: 'Advanced Quantum Mechanics',
      est_minutes: 90,
      difficulty: 3,
    });

    const normalTopic = baseTopic({
      id: 'normal-1',
      name: 'History of Computing',
      est_minutes: 60,
      difficulty: 1,
    });

    const blocks = layoutBlocks(
      [
        { topic: normalTopic, mins: 60, kind: 'study', hard: false },
        { topic: hardTopic, mins: 90, kind: 'study', hard: true },
      ],
      20 * 60 // Peak hour 8:00 PM (1200 mins from midnight)
    );

    const normalBlock = blocks.find((b) => b.topic.id === 'normal-1');
    const hardBlock = blocks.find((b) => b.topic.id === 'hard-1');

    expect(normalBlock).toBeDefined();
    expect(hardBlock).toBeDefined();

    // Normal topic starts at 9:00 AM (540 mins)
    expect(normalBlock?.startMinutes).toBe(540);
    // Hard topic starts at peak hour 8:00 PM (1200 mins)
    expect(hardBlock?.startMinutes).toBe(1200);
  });

  it('burnout guard caps weekday study to user configured max and schedules outside commitment hours', () => {
    const topics: Topic[] = Array.from({ length: 8 }, (_, i) =>
      baseTopic({
        id: `topic-${i}`,
        name: `Algorithm ${i}`,
        est_minutes: 120,
        difficulty: 2,
      })
    );

    // Monday as start date (e.g. 2026-11-30 is Monday)
    const monday = new Date('2026-11-30T10:00:00Z');

    const plan = generatePlan({
      topics,
      dailyHours: 6, // User requested 6 hours, but Burnout Guard should protect them!
      peakHour: 14,  // 2:00 PM during work hours
      hardInPeak: true,
      daysUntilExam: 7,
      startDate: monday,
      burnoutGuard: true,
      workStartMinutes: 9 * 60,  // 09:00 (540)
      workEndMinutes: 17 * 60,   // 17:00 (1020)
      workDays: [1, 2, 3, 4, 5], // Mon-Fri
      maxWeekdayHours: 2.0,      // Max 2h/day on workdays
    });

    // Check Monday (Day 0 - Workday)
    const day0 = plan.days[0];
    expect(day0.totalMins).toBeLessThanOrEqual(120); // Capped at 2h (120m) instead of 6h (360m)!

    // Verify no study blocks land during 9-5 work hours (540 to 1020)
    for (const block of day0.blocks) {
      const blockEnd = block.startMinutes + block.mins;
      const overlapsWork =
        (block.startMinutes >= 540 && block.startMinutes < 1020) ||
        (blockEnd > 540 && blockEnd <= 1020);
      expect(overlapsWork).toBe(false);
    }
  });

  it('adjusts workload downwards when high screen time fatigue is reported', () => {
    const topic = baseTopic({
      id: 'fatigue-topic',
      name: 'High Focus Topic',
      est_minutes: 180,
      difficulty: 2,
    });

    const planWithFatigue = generatePlan({
      topics: [topic],
      dailyHours: 4, // 240 mins
      peakHour: 20,
      hardInPeak: false,
      daysUntilExam: 3,
      screenTimeFatigueReduction: 0.35, // 35% reduction due to 7h screen time
    });

    // 240 * (1 - 0.35) = 156 mins max
    expect(planWithFatigue.days[0].totalMins).toBeLessThanOrEqual(160);
  });
});
