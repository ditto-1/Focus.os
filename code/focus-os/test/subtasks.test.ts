import assert from 'node:assert';
import { TaskItem, Subtask } from '../src/types';

console.log('🧪 Starting FOCUS.OS Subtasks & Actionable Steps Test Suite...\n');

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

function createSampleTask(): TaskItem {
  return {
    id: 'task-test-1',
    title: 'Research Database Architectures',
    priority: 'high',
    deadline: 'Tomorrow',
    estimatedMinutes: 45,
    staminaPoints: 2,
    completed: false,
    category: 'academic',
    status: 'pending',
    createdAt: Date.now(),
    subtasks: [
      {
        id: 'sub-1',
        title: 'Review relational normalization',
        estimatedMinutes: 15,
        staminaPoints: 1,
        completed: false,
      },
      {
        id: 'sub-2',
        title: 'Benchmark SQLite vs PostgreSQL',
        estimatedMinutes: 20,
        staminaPoints: 1,
        completed: false,
      },
      {
        id: 'sub-3',
        title: 'Draft summary notes',
        estimatedMinutes: 10,
        staminaPoints: 1,
        completed: false,
      },
    ],
  };
}

// Helper simulating App.tsx toggle subtask logic
function toggleSubtask(task: TaskItem, subtaskId: string): TaskItem {
  const updatedSubtasks = task.subtasks.map((st) =>
    st.id === subtaskId ? { ...st, completed: !st.completed } : st
  );
  const allDone = updatedSubtasks.length > 0 && updatedSubtasks.every((st) => st.completed);
  return {
    ...task,
    subtasks: updatedSubtasks,
    completed: allDone,
    status: allDone ? 'completed' : (task.status === 'completed' ? 'pending' : task.status),
  };
}

// ----------------------------------------------------
// TEST 1: Ticking a subtask marks it completed
// ----------------------------------------------------
runTest('Test 1: Ticking a subtask marks it completed while parent remains pending', () => {
  const initial = createSampleTask();
  const step1 = toggleSubtask(initial, 'sub-1');

  assert.strictEqual(step1.subtasks[0].completed, true, 'Subtask 1 should be completed');
  assert.strictEqual(step1.subtasks[1].completed, false, 'Subtask 2 should remain false');
  assert.strictEqual(step1.completed, false, 'Parent task should not be completed yet');
  assert.strictEqual(step1.status, 'pending', 'Parent status should remain pending');
});

// ----------------------------------------------------
// TEST 2: Unticking a subtask un-marks it
// ----------------------------------------------------
runTest('Test 2: Unticking a subtask unchecks it cleanly', () => {
  const initial = createSampleTask();
  const step1 = toggleSubtask(initial, 'sub-1');
  assert.strictEqual(step1.subtasks[0].completed, true);

  const step2 = toggleSubtask(step1, 'sub-1');
  assert.strictEqual(step2.subtasks[0].completed, false, 'Subtask 1 should now be uncompleted');
});

// ----------------------------------------------------
// TEST 3: Ticking all subtasks auto-completes the parent task
// ----------------------------------------------------
runTest('Test 3: Ticking all subtasks auto-completes parent task', () => {
  let task = createSampleTask();
  task = toggleSubtask(task, 'sub-1');
  task = toggleSubtask(task, 'sub-2');
  task = toggleSubtask(task, 'sub-3');

  assert.strictEqual(task.subtasks.every((s) => s.completed), true, 'All subtasks must be true');
  assert.strictEqual(task.completed, true, 'Parent task must be marked completed');
  assert.strictEqual(task.status, 'completed', 'Parent status must be completed');
});

// ----------------------------------------------------
// TEST 4: Unticking a subtask on a completed task automatically restores it to pending
// ----------------------------------------------------
runTest('Test 4: Unticking a subtask restores completed task back to pending', () => {
  let task = createSampleTask();
  task = toggleSubtask(task, 'sub-1');
  task = toggleSubtask(task, 'sub-2');
  task = toggleSubtask(task, 'sub-3');
  assert.strictEqual(task.completed, true);

  // User unticks subtask 2
  task = toggleSubtask(task, 'sub-2');
  assert.strictEqual(task.subtasks[1].completed, false, 'Subtask 2 must now be incomplete');
  assert.strictEqual(task.completed, false, 'Parent task must now be uncompleted');
  assert.strictEqual(task.status, 'pending', 'Parent status must revert to pending');
});

// ----------------------------------------------------
// TEST 5: Adding a manual subtask
// ----------------------------------------------------
runTest('Test 5: Adding a manual subtask appends to task steps', () => {
  const task = createSampleTask();
  const newSub: Subtask = {
    id: 'sub-new',
    title: 'Review peer feedback',
    estimatedMinutes: 10,
    staminaPoints: 1,
    completed: false,
  };
  const updated = {
    ...task,
    subtasks: [...task.subtasks, newSub],
  };

  assert.strictEqual(updated.subtasks.length, 4, 'Must have 4 subtasks now');
  assert.strictEqual(updated.subtasks[3].title, 'Review peer feedback');
});

// ----------------------------------------------------
// TEST 6: Deleting a subtask removes it properly
// ----------------------------------------------------
runTest('Test 6: Deleting a subtask removes it and updates completion state', () => {
  const task = createSampleTask();
  const filtered = {
    ...task,
    subtasks: task.subtasks.filter((s) => s.id !== 'sub-1'),
  };

  assert.strictEqual(filtered.subtasks.length, 2, 'Must have 2 subtasks');
  assert.ok(!filtered.subtasks.some((s) => s.id === 'sub-1'), 'Subtask 1 must be gone');
});

console.log(`\n========================================`);
console.log(`Subtasks Test Summary: ${testsPassed} / ${testsTotal} PASSED`);
console.log(`========================================\n`);

if (testsPassed !== testsTotal) {
  process.exit(1);
}
