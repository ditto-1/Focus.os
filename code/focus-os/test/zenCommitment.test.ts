import assert from 'node:assert';
import {
  applyZenEarlyExitPenalty,
  calculateZenPenaltyPreview,
  evaluateZenExitStatus,
} from '../src/utils/zenCommitment';
import { PetState, QuestPhase, TaskItem } from '../src/types';

console.log('🧪 Starting FOCUS.OS Zen Study Room Commitment & Penalty Test Suite...\n');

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

const focusPhase: QuestPhase = {
  id: 'p-1',
  type: 'focus',
  label: 'Focus Sprint',
  minutes: 25,
};

const breakPhase: QuestPhase = {
  id: 'p-2',
  type: 'break',
  label: 'Recharge Break',
  minutes: 5,
};

function createTask(allDone: boolean): TaskItem {
  return {
    id: 'task-zen-1',
    title: 'Finish OS Lab Report',
    priority: 'high',
    deadline: 'Today',
    estimatedMinutes: 30,
    staminaPoints: 2,
    completed: false,
    category: 'academic',
    createdAt: Date.now(),
    subtasks: [
      { id: 's1', title: 'Run benchmarks', estimatedMinutes: 15, staminaPoints: 1, completed: true },
      { id: 's2', title: 'Write conclusion', estimatedMinutes: 15, staminaPoints: 1, completed: allDone },
    ],
  };
}

function createPet(overrides: Partial<PetState> = {}): PetState {
  return {
    id: 'mochi',
    name: 'Mochi',
    level: 2,
    exp: 45,
    maxExp: 100,
    mood: 'focusing',
    berriesAvailable: 3,
    berriesFed: 2,
    ...overrides,
  };
}

runTest('Test 1: Active focus phase with unfinished subtasks requires commitment guard', () => {
  const status = evaluateZenExitStatus({
    zenTimerCompleted: false,
    currentPhase: focusPhase,
    phaseSecondsLeft: 900,
    activeTask: createTask(false),
  });
  assert.strictEqual(status.isDone, false);
  assert.strictEqual(status.reason, 'in_progress');
  assert.strictEqual(status.canMarkTaskDone, true);
  assert.strictEqual(status.remainingSubtasks, 1);
});

runTest('Test 2: Free focus sprint (no task) blocks penalty-free exit while timer is running', () => {
  const status = evaluateZenExitStatus({
    zenTimerCompleted: false,
    currentPhase: focusPhase,
    phaseSecondsLeft: 600,
    activeTask: null,
  });
  assert.strictEqual(status.isDone, false);
  assert.strictEqual(status.reason, 'in_progress');
  assert.strictEqual(status.canMarkTaskDone, false);
});

runTest('Test 3: Completing the timer unlocks safe penalty-free exit', () => {
  const status = evaluateZenExitStatus({
    zenTimerCompleted: true,
    currentPhase: focusPhase,
    phaseSecondsLeft: 0,
    activeTask: createTask(false),
  });
  assert.strictEqual(status.isDone, true);
  assert.strictEqual(status.reason, 'timer_complete');
});

runTest('Test 4: Completing all subtasks unlocks safe penalty-free exit', () => {
  const status = evaluateZenExitStatus({
    zenTimerCompleted: false,
    currentPhase: focusPhase,
    phaseSecondsLeft: 720,
    activeTask: createTask(true),
  });
  assert.strictEqual(status.isDone, true);
  assert.strictEqual(status.reason, 'all_subtasks_done');
  assert.strictEqual(status.remainingSubtasks, 0);
});

runTest('Test 5: Break phase after focus block permits safe pause/exit without penalty', () => {
  const status = evaluateZenExitStatus({
    zenTimerCompleted: false,
    currentPhase: breakPhase,
    phaseSecondsLeft: 240,
    activeTask: createTask(false),
  });
  assert.strictEqual(status.isDone, true);
  assert.strictEqual(status.reason, 'break_phase');
});

runTest('Test 6: Early Zen exit penalty deducts 20 EXP, 1 treat, and sets pet mood to hungry', () => {
  const pet = createPet({ exp: 45, berriesAvailable: 3, mood: 'focusing' });
  const preview = calculateZenPenaltyPreview(pet);
  assert.strictEqual(preview.expLost, 20);
  assert.strictEqual(preview.treatsLost, 1);
  assert.strictEqual(preview.nextMood, 'hungry');

  const outcome = applyZenEarlyExitPenalty(pet);
  assert.strictEqual(outcome.nextPet.exp, 25);
  assert.strictEqual(outcome.nextPet.berriesAvailable, 2);
  assert.strictEqual(outcome.nextPet.mood, 'hungry');
  assert.strictEqual(outcome.nextPet.level, pet.level);
});

runTest('Test 7: Early exit penalty clamps EXP and treats safely at zero without de-leveling', () => {
  const lowPet = createPet({ level: 1, exp: 7, berriesAvailable: 0, mood: 'happy' });
  const outcome = applyZenEarlyExitPenalty(lowPet);
  assert.strictEqual(outcome.expLost, 7);
  assert.strictEqual(outcome.treatsLost, 0);
  assert.strictEqual(outcome.nextPet.exp, 0);
  assert.strictEqual(outcome.nextPet.berriesAvailable, 0);
  assert.strictEqual(outcome.nextPet.level, 1);
  assert.strictEqual(outcome.nextPet.mood, 'hungry');
});

console.log('\n========================================');
console.log(`Zen Commitment Test Summary: ${testsPassed} / ${testsTotal} PASSED`);
console.log('========================================\n');

if (testsPassed !== testsTotal) {
  process.exit(1);
}
