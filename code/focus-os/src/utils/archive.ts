import { ArchiveRetention, TaskItem } from '../types';

const DAY_MS = 24 * 60 * 60 * 1000;

export function getArchiveRetentionMs(retention: ArchiveRetention): number {
  return retention === 'month' ? 30 * DAY_MS : 7 * DAY_MS;
}

export function getTaskCompletionTimestamp(task: TaskItem): number {
  return task.completedAt ?? task.createdAt;
}

/**
 * Returns true when a completed task has aged past the user's chosen retention
 * window (1 week or 1 month) and should move out of the Planner Completed tab
 * into the Settings Archive.
 */
export function isTaskArchived(
  task: TaskItem,
  retention: ArchiveRetention = 'week',
  now: number = Date.now()
): boolean {
  if (!task.completed) return false;
  const completedAt = getTaskCompletionTimestamp(task);
  return now - completedAt >= getArchiveRetentionMs(retention);
}

export function sortCompletedTasksByDate(
  tasks: TaskItem[],
  direction: 'desc' | 'asc' = 'desc'
): TaskItem[] {
  const completed = tasks.filter((t) => t.completed);
  return [...completed].sort((a, b) => {
    const diff = getTaskCompletionTimestamp(a) - getTaskCompletionTimestamp(b);
    return direction === 'asc' ? diff : -diff;
  });
}

export interface MonthArchiveGroup {
  monthKey: string; // e.g. '2026-11'
  monthLabel: string; // e.g. 'November 2026'
  tasks: TaskItem[];
}

export function groupCompletedTasksByMonth(
  tasks: TaskItem[],
  direction: 'desc' | 'asc' = 'desc'
): MonthArchiveGroup[] {
  const sorted = sortCompletedTasksByDate(tasks, direction);
  const groupsMap = new Map<string, MonthArchiveGroup>();

  for (const task of sorted) {
    const d = new Date(getTaskCompletionTimestamp(task));
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const monthKey = `${year}-${month}`;
    const monthLabel = d.toLocaleDateString('en-US', {
      month: 'long',
      year: 'numeric',
    });

    if (!groupsMap.has(monthKey)) {
      groupsMap.set(monthKey, { monthKey, monthLabel, tasks: [] });
    }
    groupsMap.get(monthKey)!.tasks.push(task);
  }

  return Array.from(groupsMap.values());
}

/**
 * Formats calendar date / optional time strings (e.g. '2026-11-25' or '2026-11-25 17:00')
 * cleanly for display while leaving natural language strings ('Today', 'Tomorrow') untouched.
 */
export function formatDeadlineDisplay(deadline: string | undefined): string {
  if (!deadline || !deadline.trim()) return 'No deadline';
  const trimmed = deadline.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2}))?$/.exec(trimmed);
  if (!match) return trimmed;

  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const dateObj = new Date(year, month, day, match[4] ? Number(match[4]) : 12, match[5] ? Number(match[5]) : 0);

  const dateLabel = dateObj.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: year !== new Date().getFullYear() ? 'numeric' : undefined,
  });

  if (match[4] !== undefined && match[5] !== undefined) {
    const timeLabel = dateObj.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
    });
    return `${dateLabel}, ${timeLabel}`;
  }

  return dateLabel;
}
