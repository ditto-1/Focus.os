import { DayActivity } from '../types';

export interface StreakInfo {
  currentStreak: number;
  isTodayTargetMet: boolean;
  todayMinutes: number;
  targetMinutes: number;
  minutesRemaining: number;
  streakDays: boolean[]; // true/false for recent days
}

const STREAK_KEY_PREFIX = 'cozy_pocket_daily_streak_count';
const LAST_DATE_KEY_PREFIX = 'cozy_pocket_streak_last_achieved_date';

function getStreakKey(userId?: string): string {
  return userId ? `${STREAK_KEY_PREFIX}_${userId}` : STREAK_KEY_PREFIX;
}

function getLastDateKey(userId?: string): string {
  return userId ? `${LAST_DATE_KEY_PREFIX}_${userId}` : LAST_DATE_KEY_PREFIX;
}

export function calculateDailyStreak(
  activityLog: DayActivity[],
  targetMinutes: number = 30,
  userId?: string
): StreakInfo {
  const todayIdx = activityLog.length - 1;
  const today =
    todayIdx >= 0
      ? activityLog[todayIdx]
      : { minutesFocused: 0, date: 'Today', questsCompleted: 0, level: 0 as const };
  const todayMinutes = today.minutesFocused;
  const isTodayTargetMet = todayMinutes >= targetMinutes;
  const minutesRemaining = Math.max(0, targetMinutes - todayMinutes);

  // Calculate streak from activity log history
  // Walk backwards from today or yesterday
  let streakFromLog = 0;

  if (isTodayTargetMet) {
    streakFromLog = 1;
    // Check backwards from yesterday
    for (let i = todayIdx - 1; i >= 0; i--) {
      if (activityLog[i].minutesFocused >= targetMinutes) {
        streakFromLog++;
      } else {
        break;
      }
    }
  } else {
    // Today not met yet, check backwards from yesterday to see active streak
    for (let i = todayIdx - 1; i >= 0; i--) {
      if (activityLog[i].minutesFocused >= targetMinutes) {
        streakFromLog++;
      } else {
        break;
      }
    }
  }

  // Also check stored streak count to preserve prior earned days if log only spans 7 days
  let storedStreak = 0;
  try {
    const raw = localStorage.getItem(getStreakKey(userId));
    if (raw) {
      storedStreak = parseInt(raw, 10) || 0;
    }
  } catch {
    // fallback
  }

  // Never synthesize a fake non-zero streak when both log and storage are 0
  const effectiveStreak = Math.max(streakFromLog, storedStreak);

  // Recent days status (last 5-7 days)
  const streakDays = activityLog.map((day) => day.minutesFocused >= targetMinutes);

  return {
    currentStreak: effectiveStreak,
    isTodayTargetMet,
    todayMinutes,
    targetMinutes,
    minutesRemaining,
    streakDays,
  };
}

export function recordStreakTargetMet(newStreak: number, userId?: string): void {
  try {
    const todayStr = new Date().toISOString().split('T')[0];
    localStorage.setItem(getStreakKey(userId), newStreak.toString());
    localStorage.setItem(getLastDateKey(userId), todayStr);
  } catch {
    // Ignore
  }
}

export function resetStreakStorage(userId?: string): void {
  try {
    localStorage.removeItem(STREAK_KEY_PREFIX);
    localStorage.removeItem(LAST_DATE_KEY_PREFIX);
    if (userId) {
      localStorage.removeItem(getStreakKey(userId));
      localStorage.removeItem(getLastDateKey(userId));
    }
  } catch {
    // Ignore
  }
}
