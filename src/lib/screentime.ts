import type { ScreenTimeReport } from './types';

const STORAGE_KEY_PREFIX = 'meridian_screentime_';

export function getStoredScreenTime(userId: string): ScreenTimeReport {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined' || !window.localStorage) {
    return calculateReport('granted', 390); // default 6.5h for SSR/testing
  }

  try {
    const raw = window.localStorage.getItem(`${STORAGE_KEY_PREFIX}${userId}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      return calculateReport(
        parsed.permission || 'prompt',
        parsed.today_minutes ?? 390
      );
    }
  } catch {
    // fallback
  }

  // Default initial state: prompt user
  return calculateReport('prompt', 360);
}

export function saveStoredScreenTime(
  userId: string,
  permission: 'prompt' | 'granted' | 'denied',
  todayMinutes: number
): ScreenTimeReport {
  const report = calculateReport(permission, todayMinutes);
  if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(
        `${STORAGE_KEY_PREFIX}${userId}`,
        JSON.stringify({
          permission,
          today_minutes: todayMinutes,
          updated_at: new Date().toISOString(),
        })
      );
    } catch {
      // safe fallback
    }
  }
  return report;
}

export function calculateReport(
  permission: 'prompt' | 'granted' | 'denied',
  todayMinutes: number
): ScreenTimeReport {
  const minutes = Math.max(0, todayMinutes);

  // Breakdown simulation based on total minutes
  const workRatio = 0.55;
  const socialRatio = 0.30;
  const studyRatio = 0.15;

  const category_breakdown = {
    work_tools_minutes: Math.round(minutes * workRatio),
    social_entertainment_minutes: Math.round(minutes * socialRatio),
    study_reading_minutes: Math.round(minutes * studyRatio),
    other_minutes: Math.max(0, minutes - Math.round(minutes * (workRatio + socialRatio + studyRatio))),
  };

  let fatigue_level: 'low' | 'moderate' | 'high' | 'severe' = 'low';
  let workload_reduction_pct = 0;
  let recommendation = 'Low screen exposure. Your cognitive energy is fresh for standard study blocks.';

  if (minutes > 480) {
    // Over 8 hours
    fatigue_level = 'severe';
    workload_reduction_pct = 45;
    recommendation =
      'Severe screen time overload (>8h). High eye strain and cognitive depletion detected. Workload reduced by 45%. We strongly recommend screen-free 20-minute audio reviews.';
  } else if (minutes >= 360) {
    // 6 to 8 hours
    fatigue_level = 'high';
    workload_reduction_pct = 30;
    recommendation =
      'Heavy screen time detected (6-8h). Eye strain and mental fatigue are elevated. Workload reduced by 30% to protect retention and prevent burnout.';
  } else if (minutes >= 240) {
    // 4 to 6 hours
    fatigue_level = 'moderate';
    workload_reduction_pct = 15;
    recommendation =
      'Moderate screen time. Workload adjusted down by 15% to maintain optimal pace with frequent 5-minute eye breaks.';
  }

  // If user denied access, do not apply reduction automatically
  if (permission === 'denied') {
    workload_reduction_pct = 0;
    recommendation = 'Screen time access disabled. Standard workload pacing applied.';
  }

  return {
    permission,
    today_minutes: minutes,
    category_breakdown,
    fatigue_level,
    workload_reduction_pct,
    recommendation,
  };
}
