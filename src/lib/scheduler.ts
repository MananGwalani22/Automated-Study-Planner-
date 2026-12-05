import { Topic } from './types.ts';

export interface ScheduledBlock {
  topic: Topic;
  mins: number;
  kind: 'study' | 'review';
  hard?: boolean;
  tag?: string;
  startMinutes: number; // Minutes from midnight (e.g. 540 = 9:00 AM)
}

export interface ScheduledDay {
  date: Date;
  blocks: ScheduledBlock[];
  totalMins: number;
}

export interface SchedulePlan {
  days: ScheduledDay[];
  left: number; // Topics remaining that did not fit before exam
}

export interface SchedulerInput {
  topics: Topic[];
  dailyHours: number;
  peakHour: number;
  hardInPeak: boolean;
  daysUntilExam: number;
  loggedTodayMinutes?: number;
  startDate?: Date;
  // Burnout Guard & Work Schedule
  burnoutGuard?: boolean;
  workStartMinutes?: number; // e.g. 540 = 09:00
  workEndMinutes?: number;   // e.g. 1020 = 17:00
  workDays?: number[];       // e.g. [1, 2, 3, 4, 5] (Monday to Friday)
  maxWeekdayHours?: number;  // Capped weekday study (e.g. 2.0 h)
  screenTimeFatigueReduction?: number; // 0.0 to 0.5 (e.g. 0.35 for 35% reduction)
}

interface RawBlock {
  topic: Topic;
  mins: number;
  kind: 'study' | 'review';
  hard?: boolean;
  tag?: string;
}

export interface LayoutOptions {
  workStartMinutes?: number;
  workEndMinutes?: number;
  isWorkDay?: boolean;
}

/**
 * Pure layout function: places hard topics at peak hour and regular topics
 * starting at 9:00 AM (540m) or in evening post-work if work schedule is active.
 */
export function layoutBlocks(
  items: RawBlock[],
  peakMinutes: number,
  options?: LayoutOptions
): ScheduledBlock[] {
  const isWorkDay = options?.isWorkDay ?? false;
  const workStart = options?.workStartMinutes;
  const workEnd = options?.workEndMinutes;
  const hasWorkWindow = isWorkDay && workStart !== undefined && workEnd !== undefined && workEnd > workStart;

  // If working today, adjust default starting time and peak time to avoid work hours (e.g. 9-5)
  let effectivePeak = peakMinutes;
  let currentNormal = 540; // 9:00 AM default

  if (hasWorkWindow) {
    // If peak falls within work hours, move to post-work evening (e.g. 19:00 / 7:00 PM)
    if (effectivePeak >= workStart && effectivePeak < workEnd) {
      effectivePeak = Math.max(workEnd + 60, 1140); // 19:00 (7 PM)
    }
    // Normal study sessions start after work + 60m decompression dinner break
    currentNormal = Math.max(workEnd + 60, 1110); // 18:30 (6:30 PM)
  }

  const hardItems = items.filter((x) => x.hard);
  const otherItems = items.filter((x) => !x.hard);
  const hardDuration = hardItems.reduce((acc, x) => acc + x.mins + 15, 0);

  let currentPeak = effectivePeak;
  const laidOutHard: ScheduledBlock[] = hardItems.map((x) => {
    // Avoid work window if active
    if (hasWorkWindow && currentPeak >= workStart && currentPeak < workEnd) {
      currentPeak = workEnd + 60;
    }
    const block: ScheduledBlock = { ...x, startMinutes: currentPeak };
    currentPeak += x.mins + 15;
    return block;
  });

  const laidOutOther: ScheduledBlock[] = otherItems.map((x) => {
    // Avoid work window if active
    if (hasWorkWindow && currentNormal >= workStart && currentNormal < workEnd) {
      currentNormal = workEnd + 60;
    }
    // If regular blocks collide with the peak window, skip ahead past it
    if (
      currentNormal < effectivePeak + hardDuration &&
      currentNormal + x.mins > effectivePeak
    ) {
      currentNormal = effectivePeak + hardDuration;
    }
    // Check again after skipping peak window
    if (hasWorkWindow && currentNormal >= workStart && currentNormal < workEnd) {
      currentNormal = workEnd + 60;
    }
    const block: ScheduledBlock = { ...x, startMinutes: currentNormal };
    currentNormal += x.mins + 15;
    return block;
  });

  return [...laidOutHard, ...laidOutOther].sort(
    (a, b) => a.startMinutes - b.startMinutes
  );
}

/**
 * Deterministic scheduling algorithm ported from the prototype fullPlan()
 */
export function generatePlan(input: SchedulerInput): SchedulePlan {
  const numDays = Math.min(Math.max(1, input.daysUntilExam), 60);
  const cappedDailyHours = Math.min(8, Math.max(1, input.dailyHours || 4));
  const dailyBudgetMinutes = cappedDailyHours * 60;
  const peakMinutes = Math.max(480, Math.min(1200, (input.peakHour ?? 20) * 60));

  // Sort open topics by difficulty
  const queue = input.topics
    .filter((t) => !t.done)
    .sort((a, b) => (input.hardInPeak ? b.difficulty - a.difficulty : a.difficulty - b.difficulty))
    .map((t) => ({
      topic: t,
      remainingMinutes: Math.max(30, t.est_minutes - (t.logged_minutes || 0)),
    }));

  const firstStudyDayMap: Record<number, Topic[]> = {};
  const scheduledDays: ScheduledDay[] = [];
  const baseDate = input.startDate || new Date();
  const workDays = input.workDays || [1, 2, 3, 4, 5];
  const maxWeekdayBudget = (input.maxWeekdayHours ?? 2.0) * 60;

  for (let i = 0; i < numDays; i++) {
    const dayDate = new Date(baseDate.getTime() + i * 864e5);
    const dayOfWeek = dayDate.getDay();
    const isWorkDay = Boolean(input.burnoutGuard && workDays.includes(dayOfWeek));

    // If Burnout Guard is on and today is a work day, cap study at healthy weekday limit (e.g. 2h max)
    let dayBudget = isWorkDay
      ? Math.min(maxWeekdayBudget, dailyBudgetMinutes)
      : dailyBudgetMinutes;

    if (i === 0) {
      dayBudget = Math.max(0, dayBudget - (input.loggedTodayMinutes || 0));
      // Adjust workload if user has high screen time today
      if (input.screenTimeFatigueReduction && input.screenTimeFatigueReduction > 0) {
        dayBudget = Math.round(dayBudget * (1 - Math.min(0.6, input.screenTimeFatigueReduction)));
      }
    }

    const dayBlocks: RawBlock[] = [];
    let usedMinutes = 0;

    // Spaced review blocks (1, 3, and 7 days after first study)
    // Capped at 30% of day's budget
    [1, 3, 7].forEach((gap) => {
      const pastTopics = firstStudyDayMap[i - gap] || [];
      pastTopics.forEach((t) => {
        if (usedMinutes + 35 <= dayBudget * 0.3) {
          dayBlocks.push({
            topic: t,
            mins: 20,
            kind: 'review',
            tag: `Review D+${gap}`,
          });
          usedMinutes += 35; // 20m review + 15m buffer
        }
      });
    });

    // Schedule main study blocks (at most 90m per chunk)
    while (queue.length > 0 && usedMinutes + 30 <= dayBudget) {
      const current = queue[0];
      const blockMinutes = Math.min(current.remainingMinutes, 90, dayBudget - usedMinutes);

      dayBlocks.push({
        topic: current.topic,
        mins: blockMinutes,
        kind: 'study',
        hard: current.topic.difficulty === 3 && input.hardInPeak,
      });

      current.remainingMinutes -= blockMinutes;
      usedMinutes += blockMinutes + 15;

      const firstList = (firstStudyDayMap[i] = firstStudyDayMap[i] || []);
      if (!firstList.some((t) => t.id === current.topic.id)) {
        firstList.push(current.topic);
      }

      if (current.remainingMinutes <= 0) {
        queue.shift();
      } else {
        // Rotate in round-robin fashion so multiple topics get progressive study
        queue.push(queue.shift()!);
        if (queue.length === 1) break;
      }
    }

    const laidOut = layoutBlocks(dayBlocks, peakMinutes, {
      isWorkDay,
      workStartMinutes: input.workStartMinutes,
      workEndMinutes: input.workEndMinutes,
    });
    const totalStudyMins = dayBlocks.reduce((acc, x) => acc + x.mins, 0);

    scheduledDays.push({
      date: dayDate,
      blocks: laidOut,
      totalMins: totalStudyMins,
    });
  }

  return {
    days: scheduledDays,
    left: queue.length,
  };
}
