import { PetState, QuestPhase, TaskItem } from '../types';

export const ZEN_EARLY_EXIT_EXP_PENALTY = 20;
export const ZEN_EARLY_EXIT_TREAT_PENALTY = 1;
export const ZEN_EXIT_COOLDOWN_SECONDS = 5;

export type ZenSafeExitReason =
  | 'timer_complete'
  | 'break_phase'
  | 'all_subtasks_done'
  | 'in_progress';

export interface ZenExitStatus {
  isDone: boolean;
  reason: ZenSafeExitReason;
  canMarkTaskDone: boolean;
  remainingSeconds: number;
  doneSubtasks: number;
  remainingSubtasks: number;
  totalSubtasks: number;
}

export interface ZenPenaltyPreview {
  expLost: number;
  treatsLost: number;
  nextMood: 'hungry';
}

export interface ZenPenaltyOutcome extends ZenPenaltyPreview {
  nextPet: PetState;
}

export function evaluateZenExitStatus(params: {
  zenTimerCompleted: boolean;
  currentPhase?: QuestPhase | null;
  phaseSecondsLeft: number;
  activeTask?: TaskItem | null;
}): ZenExitStatus {
  const { zenTimerCompleted, currentPhase, phaseSecondsLeft, activeTask } = params;
  const subtasks = activeTask?.subtasks || [];
  const totalSubtasks = subtasks.length;
  const doneSubtasks = subtasks.filter((s) => s.completed).length;
  const remainingSubtasks = Math.max(0, totalSubtasks - doneSubtasks);
  const safeSecondsLeft = Math.max(0, Math.floor(phaseSecondsLeft));
  const hasActiveTask = Boolean(activeTask && !activeTask.completed);

  if (zenTimerCompleted) {
    return {
      isDone: true,
      reason: 'timer_complete',
      canMarkTaskDone: hasActiveTask,
      remainingSeconds: 0,
      doneSubtasks,
      remainingSubtasks,
      totalSubtasks,
    };
  }

  if (totalSubtasks > 0 && remainingSubtasks === 0) {
    return {
      isDone: true,
      reason: 'all_subtasks_done',
      canMarkTaskDone: hasActiveTask,
      remainingSeconds: safeSecondsLeft,
      doneSubtasks,
      remainingSubtasks: 0,
      totalSubtasks,
    };
  }

  if (currentPhase?.type === 'break') {
    return {
      isDone: true,
      reason: 'break_phase',
      canMarkTaskDone: hasActiveTask,
      remainingSeconds: safeSecondsLeft,
      doneSubtasks,
      remainingSubtasks,
      totalSubtasks,
    };
  }

  return {
    isDone: false,
    reason: 'in_progress',
    canMarkTaskDone: hasActiveTask,
    remainingSeconds: safeSecondsLeft,
    doneSubtasks,
    remainingSubtasks,
    totalSubtasks,
  };
}

export function calculateZenPenaltyPreview(pet: PetState): ZenPenaltyPreview {
  const safeExp = Math.max(0, Math.floor(pet.exp || 0));
  const safeTreats = Math.max(0, Math.floor(pet.berriesAvailable || 0));
  return {
    expLost: Math.min(safeExp, ZEN_EARLY_EXIT_EXP_PENALTY),
    treatsLost: safeTreats >= ZEN_EARLY_EXIT_TREAT_PENALTY ? ZEN_EARLY_EXIT_TREAT_PENALTY : 0,
    nextMood: 'hungry',
  };
}

export function applyZenEarlyExitPenalty(pet: PetState): ZenPenaltyOutcome {
  const preview = calculateZenPenaltyPreview(pet);
  const nextPet: PetState = {
    ...pet,
    exp: Math.max(0, (pet.exp || 0) - preview.expLost),
    berriesAvailable: Math.max(0, (pet.berriesAvailable || 0) - preview.treatsLost),
    mood: preview.nextMood,
  };
  return {
    ...preview,
    nextPet,
  };
}
