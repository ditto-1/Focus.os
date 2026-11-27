import { MilestoneDeadline, MilestoneKind, TaskItem } from '../types';

export interface ResolvedDeadlineDate {
  dateKey: string | null; // YYYY-MM-DD in local timezone
  timestamp: number | null;
  timeLabel?: string;
}

export function formatLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatTime24ToDisplay(time?: string): string | undefined {
  if (!time || !/^\d{2}:\d{2}$/.test(time.trim())) return undefined;
  const [hh, mm] = time.trim().split(':').map(Number);
  const d = new Date(2026, 0, 1, hh, mm, 0);
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

/**
 * Resolves either calendar date strings ('2026-11-24', '2026-11-24 17:30') or common
 * natural language deadlines ('Today', 'Tomorrow 5 PM', 'Friday') into a local date key.
 */
export function resolveDeadlineToLocalDate(
  deadlineStr: string | undefined,
  now: Date = new Date()
): ResolvedDeadlineDate {
  if (!deadlineStr || typeof deadlineStr !== 'string' || !deadlineStr.trim()) {
    return { dateKey: null, timestamp: null };
  }

  const trimmed = deadlineStr.trim();

  // 1. Explicit calendar date YYYY-MM-DD with optional HH:mm
  const calMatch = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2}))?$/.exec(trimmed);
  if (calMatch) {
    const year = Number(calMatch[1]);
    const month = Number(calMatch[2]) - 1;
    const day = Number(calMatch[3]);
    const hasTime = calMatch[4] !== undefined && calMatch[5] !== undefined;
    const hour = hasTime ? Number(calMatch[4]) : 23;
    const minute = hasTime ? Number(calMatch[5]) : 59;
    const dateObj = new Date(year, month, day, hour, minute, hasTime ? 0 : 59);
    if (!isNaN(dateObj.getTime())) {
      return {
        dateKey: `${calMatch[1]}-${calMatch[2]}-${calMatch[3]}`,
        timestamp: dateObj.getTime(),
        timeLabel: hasTime ? formatTime24ToDisplay(`${calMatch[4]}:${calMatch[5]}`) : undefined,
      };
    }
  }

  const lower = trimmed.toLowerCase();
  const baseDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);

  const extractNaturalTime = (): { hour: number; minute: number; label?: string } => {
    const timeMatch = /(\d{1,2})(?::(\d{2}))?\s*(am|pm)/i.exec(trimmed);
    if (!timeMatch) return { hour: 23, minute: 59 };
    let hh = Number(timeMatch[1]);
    const mm = Number(timeMatch[2] || 0);
    const meridiem = timeMatch[3].toLowerCase();
    if (meridiem === 'pm' && hh < 12) hh += 12;
    if (meridiem === 'am' && hh === 12) hh = 0;
    const tmp = new Date(2026, 0, 1, hh, mm);
    return {
      hour: hh,
      minute: mm,
      label: tmp.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }),
    };
  };

  if (lower.includes('today') || lower.includes('tonight')) {
    const t = extractNaturalTime();
    const d = new Date(baseDay.getFullYear(), baseDay.getMonth(), baseDay.getDate(), t.hour, t.minute, 0);
    return { dateKey: formatLocalDateKey(d), timestamp: d.getTime(), timeLabel: t.label };
  }

  if (lower.includes('yesterday')) {
    const d = new Date(baseDay.getFullYear(), baseDay.getMonth(), baseDay.getDate() - 1, 23, 59, 59);
    return { dateKey: formatLocalDateKey(d), timestamp: d.getTime() };
  }

  if (lower.includes('tomorrow') || lower.includes('in 1 day')) {
    const t = extractNaturalTime();
    const d = new Date(baseDay.getFullYear(), baseDay.getMonth(), baseDay.getDate() + 1, t.hour, t.minute, 0);
    return { dateKey: formatLocalDateKey(d), timestamp: d.getTime(), timeLabel: t.label };
  }

  const inDaysMatch = /in\s+(\d+)\s+days?/i.exec(lower);
  if (inDaysMatch) {
    const offset = Number(inDaysMatch[1]) || 0;
    const d = new Date(baseDay.getFullYear(), baseDay.getMonth(), baseDay.getDate() + offset, 23, 59, 59);
    return { dateKey: formatLocalDateKey(d), timestamp: d.getTime() };
  }

  const weekdayNames = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  for (let idx = 0; idx < weekdayNames.length; idx++) {
    if (lower.includes(weekdayNames[idx])) {
      const todayDow = now.getDay();
      let delta = (idx - todayDow + 7) % 7;
      if (delta === 0) delta = 7;
      const t = extractNaturalTime();
      const d = new Date(baseDay.getFullYear(), baseDay.getMonth(), baseDay.getDate() + delta, t.hour, t.minute, 0);
      return { dateKey: formatLocalDateKey(d), timestamp: d.getTime(), timeLabel: t.label };
    }
  }

  const parsedFallback = Date.parse(trimmed);
  if (!isNaN(parsedFallback)) {
    const d = new Date(parsedFallback);
    return { dateKey: formatLocalDateKey(d), timestamp: d.getTime() };
  }

  return { dateKey: null, timestamp: null };
}

export function getCountdownBadge(dateKey: string | null, timestamp: number | null, now: Date = new Date()): {
  label: string;
  tone: 'overdue' | 'today' | 'soon' | 'upcoming' | 'none';
} {
  if (!dateKey || timestamp === null) {
    return { label: 'Flexible', tone: 'none' };
  }
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const [y, m, d] = dateKey.split('-').map(Number);
  const targetStart = new Date(y, m - 1, d).getTime();
  const dayDiff = Math.round((targetStart - todayStart) / (24 * 60 * 60 * 1000));

  if (timestamp < now.getTime() || dayDiff < 0) {
    if (dayDiff === 0) return { label: 'Past time today', tone: 'overdue' };
    return { label: `${Math.abs(dayDiff)}d overdue`, tone: 'overdue' };
  }
  if (dayDiff === 0) return { label: 'Today', tone: 'today' };
  if (dayDiff === 1) return { label: 'Tomorrow', tone: 'soon' };
  if (dayDiff <= 4) return { label: `In ${dayDiff} days`, tone: 'soon' };
  return { label: `In ${dayDiff} days`, tone: 'upcoming' };
}

export function getMilestoneTimestamp(m: MilestoneDeadline): number {
  const [y, mo, d] = m.date.split('-').map(Number);
  const hasTime = Boolean(m.time && /^\d{2}:\d{2}$/.test(m.time));
  const [hh, mm] = hasTime ? m.time!.split(':').map(Number) : [23, 59];
  return new Date(y, (mo || 1) - 1, d || 1, hh, mm, hasTime ? 0 : 59).getTime();
}

/**
 * Returns true once the current local time has passed the milestone's scheduled date and time
 * (or end of day 23:59:59 if no specific time was given).
 */
export function isMilestonePast(m: MilestoneDeadline, nowMs: number = Date.now()): boolean {
  return nowMs > getMilestoneTimestamp(m);
}

/**
 * A milestone moves out of the active list into its dedicated archive once its date & time pass.
 */
export function isMilestoneArchived(m: MilestoneDeadline, nowMs: number = Date.now()): boolean {
  return Boolean(m.archivedAt) || isMilestonePast(m, nowMs);
}

export const MILESTONE_KIND_META: Record<
  MilestoneKind,
  { label: string; shortLabel: string; badgeBg: string; badgeText: string }
> = {
  exam: {
    label: 'Exam',
    shortLabel: 'EXAM',
    badgeBg: 'bg-[#ffdad6]',
    badgeText: 'text-[#93000a]',
  },
  lab_eval: {
    label: 'Lab Eval',
    shortLabel: 'LAB EVAL',
    badgeBg: 'bg-[#F8C390]',
    badgeText: 'text-[#6D3608]',
  },
  quiz: {
    label: 'Quiz',
    shortLabel: 'QUIZ',
    badgeBg: 'bg-[#F4A261]',
    badgeText: 'text-[#2D3142]',
  },
  submission: {
    label: 'Submission / Demo',
    shortLabel: 'DEMO',
    badgeBg: 'bg-[#E9D8FD]',
    badgeText: 'text-[#44337A]',
  },
  other: {
    label: 'Event Deadline',
    shortLabel: 'EVENT',
    badgeBg: 'bg-[#E4DFD5]',
    badgeText: 'text-[#2D3142]',
  },
};

export interface WorkDeadlineEntry {
  task: TaskItem;
  dateKey: string | null;
  timestamp: number | null;
  timeLabel?: string;
}

export function extractWorkDeadlines(tasks: TaskItem[], now: Date = new Date()): WorkDeadlineEntry[] {
  return tasks
    .filter((t) => !t.completed)
    .map((task) => {
      const resolved = resolveDeadlineToLocalDate(task.deadline, now);
      return {
        task,
        dateKey: resolved.dateKey,
        timestamp: resolved.timestamp,
        timeLabel: resolved.timeLabel,
      };
    })
    .sort((a, b) => {
      const ta = a.timestamp ?? Number.MAX_SAFE_INTEGER;
      const tb = b.timestamp ?? Number.MAX_SAFE_INTEGER;
      return ta - tb;
    });
}
