import assert from 'node:assert';
import { MilestoneDeadline, TaskItem } from '../src/types';
import {
  isTaskArchived,
  sortCompletedTasksByDate,
  groupCompletedTasksByMonth,
  formatDeadlineDisplay,
} from '../src/utils/archive';
import { parseDeadlineToUrgency } from '../src/utils/adaptiveScheduler';
import { calculateDailyStreak } from '../src/utils/streak';
import { NEW_USER_WEEK_ACTIVITY } from '../src/data/initialData';
import {
  resolveDeadlineToLocalDate,
  getCountdownBadge,
  extractWorkDeadlines,
  formatLocalDateKey,
  isMilestonePast,
  isMilestoneArchived,
} from '../src/utils/deadlines';

console.log('🧪 Starting FOCUS.OS Archive, Calendar Deadlines & Zero-Streak Test Suite...\n');

let testsPassed = 0;
let testsTotal = 0;

function runTest(name: string, fn: () => void) {
  testsTotal++;
  try {
    fn();
    testsPassed++;
    console.log(`  ✅ PASS: ${name}`);
  } catch (err: any) {
    console.error(`  ❌ FAIL: ${name}`);
    console.error(`     Error: ${err.message || err}`);
    if (err.stack) {
      console.error(err.stack.split('\n').slice(1, 4).join('\n'));
    }
  }
}

function makeTask(overrides: Partial<TaskItem>): TaskItem {
  return {
    id: `t-${Math.random().toString(36).slice(2, 8)}`,
    title: 'Sample Task',
    priority: 'normal',
    deadline: 'Today',
    estimatedMinutes: 20,
    staminaPoints: 2,
    completed: true,
    category: 'academic',
    subtasks: [],
    createdAt: Date.now(),
    status: 'completed',
    ...overrides,
  };
}

runTest('Test 1: Completed tasks archive after 7 days (week) or 30 days (month)', () => {
  const now = new Date(2026, 10, 22, 12, 0, 0).getTime();
  const DAY = 24 * 60 * 60 * 1000;

  const recentTask = makeTask({ completedAt: now - 3 * DAY });
  const tenDayTask = makeTask({ completedAt: now - 10 * DAY });
  const oldTask = makeTask({ completedAt: now - 35 * DAY });
  const pendingTask = makeTask({ completed: false, status: 'pending', completedAt: now - 40 * DAY });

  assert.strictEqual(isTaskArchived(recentTask, 'week', now), false, '3-day-old task stays visible under 1 week');
  assert.strictEqual(isTaskArchived(tenDayTask, 'week', now), true, '10-day-old task archives under 1 week');
  assert.strictEqual(isTaskArchived(tenDayTask, 'month', now), false, '10-day-old task stays visible under 1 month');
  assert.strictEqual(isTaskArchived(oldTask, 'month', now), true, '35-day-old task archives under 1 month');
  assert.strictEqual(isTaskArchived(pendingTask, 'week', now), false, 'Pending tasks never archive');
});

runTest('Test 2: Completed tasks sort by date and group by month cleanly', () => {
  const oct1 = makeTask({ id: 'oct-1', title: 'Oct Start', completedAt: new Date(2026, 9, 4, 10, 0).getTime() });
  const nov1 = makeTask({ id: 'nov-1', title: 'Nov Early', completedAt: new Date(2026, 10, 2, 14, 0).getTime() });
  const nov2 = makeTask({ id: 'nov-2', title: 'Nov Latest', completedAt: new Date(2026, 10, 20, 18, 0).getTime() });

  const descSorted = sortCompletedTasksByDate([oct1, nov1, nov2], 'desc');
  assert.deepStrictEqual(
    descSorted.map((t) => t.id),
    ['nov-2', 'nov-1', 'oct-1'],
    'Newest first sorting works'
  );

  const ascSorted = sortCompletedTasksByDate([nov2, oct1, nov1], 'asc');
  assert.deepStrictEqual(
    ascSorted.map((t) => t.id),
    ['oct-1', 'nov-1', 'nov-2'],
    'Oldest first sorting works'
  );

  const groups = groupCompletedTasksByMonth([oct1, nov1, nov2], 'desc');
  assert.strictEqual(groups.length, 2, 'Two monthly groups created');
  assert.strictEqual(groups[0].monthKey, '2026-11');
  assert.deepStrictEqual(
    groups[0].tasks.map((t) => t.id),
    ['nov-2', 'nov-1']
  );
  assert.strictEqual(groups[1].monthKey, '2026-10');
});

runTest('Test 3: Local calendar deadlines with optional time parse accurately', () => {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const todayStr = `${yyyy}-${mm}-${dd}`;

  const todayNoTime = parseDeadlineToUrgency(todayStr);
  assert.strictEqual(todayNoTime.isOverdue, false, 'Today calendar date without optional time should not be overdue');
  assert.strictEqual(todayNoTime.isApproaching, true, 'Today calendar date should be marked approaching');

  const pastDate = parseDeadlineToUrgency('2020-01-15 09:30');
  assert.strictEqual(pastDate.isOverdue, true, 'Past calendar date with time is marked overdue');

  assert.strictEqual(formatDeadlineDisplay('Today'), 'Today', 'Natural language deadline preserved');
  assert.ok(formatDeadlineDisplay('2026-11-25').includes('Nov 25'), 'Date string formatted cleanly');
  assert.ok(formatDeadlineDisplay('2026-11-25 17:30').includes('Nov 25'), 'Date + time formatted cleanly');
});

runTest('Test 4: New user zero activity yields 0 streak days', () => {
  const streak = calculateDailyStreak(NEW_USER_WEEK_ACTIVITY, 30, 'usr-brand-new');
  assert.strictEqual(streak.currentStreak, 0, 'Fresh user streak must be 0');
  assert.strictEqual(streak.todayMinutes, 0, 'Fresh user today minutes must be 0');
  assert.strictEqual(streak.isTodayTargetMet, false, 'Fresh user daily goal is not yet met');
});

runTest('Test 5: Deadlines Radar resolves calendar & natural deadlines with accurate countdown badges', () => {
  const fixedNow = new Date(2026, 10, 22, 10, 0, 0);
  const todayKey = formatLocalDateKey(fixedNow);

  const calWithTime = resolveDeadlineToLocalDate(`${todayKey} 17:30`, fixedNow);
  assert.strictEqual(calWithTime.dateKey, todayKey);
  assert.ok(calWithTime.timeLabel && calWithTime.timeLabel.includes('5:30'), 'Formatted 17:30 cleanly');
  const todayBadge = getCountdownBadge(calWithTime.dateKey, calWithTime.timestamp, fixedNow);
  assert.strictEqual(todayBadge.label, 'Today');
  assert.strictEqual(todayBadge.tone, 'today');

  const tomorrowNatural = resolveDeadlineToLocalDate('Tomorrow 2 PM', fixedNow);
  assert.strictEqual(tomorrowNatural.dateKey, '2026-11-23');
  const tmrwBadge = getCountdownBadge(tomorrowNatural.dateKey, tomorrowNatural.timestamp, fixedNow);
  assert.strictEqual(tmrwBadge.label, 'Tomorrow');
  assert.strictEqual(tmrwBadge.tone, 'soon');

  const pastCal = resolveDeadlineToLocalDate('2026-11-19', fixedNow);
  const overdueBadge = getCountdownBadge(pastCal.dateKey, pastCal.timestamp, fixedNow);
  assert.strictEqual(overdueBadge.label, '3d overdue');
  assert.strictEqual(overdueBadge.tone, 'overdue');
});

runTest('Test 6: Completing Work deadlines exclude completed tasks and sort earliest due first', () => {
  const fixedNow = new Date(2026, 10, 22, 10, 0, 0);
  const laterWork = makeTask({ id: 'w-later', completed: false, status: 'pending', deadline: '2026-11-26' });
  const earlierWork = makeTask({ id: 'w-early', completed: false, status: 'pending', deadline: '2026-11-23 14:00' });
  const doneWork = makeTask({ id: 'w-done', completed: true, status: 'completed', deadline: '2026-11-22' });
  const flexWork = makeTask({ id: 'w-flex', completed: false, status: 'pending', deadline: 'Someday' });

  const workList = extractWorkDeadlines([laterWork, doneWork, flexWork, earlierWork], fixedNow);
  assert.deepStrictEqual(
    workList.map((w) => w.task.id),
    ['w-early', 'w-later', 'w-flex'],
    'Completed tasks excluded and active work sorted chronologically with flexible last'
  );
});

runTest('Test 7: Exams, lab evals & quizzes auto-archive once scheduled date and time pass', () => {
  const nowAt1405 = new Date(2026, 10, 27, 14, 5, 0).getTime();

  const pastTimedQuiz: MilestoneDeadline = {
    id: 'ms-1',
    title: 'DBMS Quiz 4',
    kind: 'quiz',
    date: '2026-11-27',
    time: '14:00',
    createdAt: nowAt1405 - 60000,
  };
  const futureTimedLab: MilestoneDeadline = {
    id: 'ms-2',
    title: 'OS Lab Eval #3',
    kind: 'lab_eval',
    date: '2026-11-27',
    time: '15:30',
    createdAt: nowAt1405 - 60000,
  };
  const allDayTodayExam: MilestoneDeadline = {
    id: 'ms-3',
    title: 'Algorithms Exam',
    kind: 'exam',
    date: '2026-11-27',
    createdAt: nowAt1405 - 60000,
  };
  const yesterdayExam: MilestoneDeadline = {
    id: 'ms-4',
    title: 'Networks Quiz',
    kind: 'quiz',
    date: '2026-11-26',
    createdAt: nowAt1405 - 120000,
  };

  assert.strictEqual(isMilestonePast(pastTimedQuiz, nowAt1405), true, '14:00 quiz is past at 14:05');
  assert.strictEqual(isMilestoneArchived(pastTimedQuiz, nowAt1405), true, 'Past timed quiz moves to archive');
  assert.strictEqual(isMilestonePast(futureTimedLab, nowAt1405), false, '15:30 lab eval is still upcoming at 14:05');
  assert.strictEqual(isMilestoneArchived(futureTimedLab, nowAt1405), false, 'Upcoming lab eval stays in active list');
  assert.strictEqual(isMilestonePast(allDayTodayExam, nowAt1405), false, 'All-day today exam stays active until end of day');
  assert.strictEqual(isMilestonePast(yesterdayExam, nowAt1405), true, 'Yesterday exam is past and archived');
});

console.log(`\n========================================`);
console.log(`Archive & Deadline Test Summary: ${testsPassed} / ${testsTotal} PASSED`);
console.log(`========================================\n`);

if (testsPassed !== testsTotal) {
  process.exit(1);
}
