import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  Plus,
  Wind,
  Coffee,
  Zap,
  Brain,
  Check,
  Disc,
  ExternalLink,
  Flame,
  Award,
  Sparkles,
  ChevronRight,
  Maximize2,
  Minimize2,
  CloudRain,
  Volume2,
  VolumeX,
  Target,
  Shield,
  HelpCircle,
  X,
  FastForward,
  CheckCircle2,
  Lock,
} from 'lucide-react';
import {
  FocusMode,
  TaskItem,
  PetState,
  StreakInfo,
  QuestDifficulty,
  QuestPhase,
  FocusQuestConfig,
  Subtask,
  MusicDeckControlHandle,
  MusicDeckSnapshot,
  StudyRoomThemeId,
} from '../types';
import {
  playMechanicalClick,
  playChiptuneBeep,
  playVictoryFanfare,
  playQuestComplete,
  playPenaltyTone,
} from '../utils/audio';
import { getCurrentPetStage } from '../data/petEvolutions';
import { generateAdaptivePhases, calculateQuestDifficulty, buildQuestFromTask } from '../utils/questPlanner';
import { PixelStudyRoom } from './PixelStudyRoom';

interface FocusScreenProps {
  soundEnabled: boolean;
  onSessionComplete: (minutes: number) => void;
  onQuestComplete: (questConfig: FocusQuestConfig, minutes: number, taskId?: string) => void;
  isTimerRunning: boolean;
  setIsTimerRunning: (running: boolean) => void;
  activeTask: TaskItem | null;
  tasks: TaskItem[];
  onSelectActiveTask: (task: TaskItem) => void;
  onClearActiveTask: () => void;
  onToggleSubtask: (taskId: string, subtaskId: string) => void;
  onCompleteTask: (taskId: string) => void;
  pet: PetState;
  onFeedBerry: () => void;
  streakInfo: StreakInfo;
  ambientNoise: boolean;
  onToggleAmbient: () => void;
  isRetroLofiActive: boolean;
  onToggleRetroLofi: (active: boolean) => void;
  onOpenMusicTab: () => void;
  onInterruptTask?: (taskId: string, elapsedMinutes?: number, remainingMinutes?: number) => void;
  onRecordPartialFocus?: (minutes: number) => void;
  onZenModeChange?: (isZen: boolean) => void;
  onZenEarlyExitPenalty?: () => { expLost: number; treatsLost: number; petName: string };
  musicDeck?: MusicDeckSnapshot | null;
  musicControlRef?: React.MutableRefObject<MusicDeckControlHandle | null>;
  roomTheme?: StudyRoomThemeId;
  onChangeRoomTheme?: (theme: StudyRoomThemeId) => void;
}

const CLASSIC_MODES: Record<Exclude<FocusMode, 'quest'>, { label: string; minutes: number; desc: string; icon: React.ReactNode }> = {
  deep: {
    label: 'DEEP WORK',
    minutes: 25,
    desc: 'Classic 25-minute Pomodoro sprint for structured flow.',
    icon: <Brain className="w-4 h-4" />,
  },
  sprint: {
    label: 'MICRO BURST',
    minutes: 10,
    desc: 'ADHD low-friction starter. Overcome task paralysis.',
    icon: <Zap className="w-4 h-4" />,
  },
  breathe: {
    label: 'BOX BREATHING',
    minutes: 5,
    desc: '4-4-4-4 sensory calm pace to lower cortisol.',
    icon: <Wind className="w-4 h-4" />,
  },
  rest: {
    label: 'COZY BREAK',
    minutes: 5,
    desc: 'Step away from the screen, stretch, and sip water.',
    icon: <Coffee className="w-4 h-4" />,
  },
};

const DEFAULT_QUEST_CONFIG: FocusQuestConfig = {
  id: 'quest-default',
  title: 'Focused Work Sprint',
  estimatedMinutes: 45,
  difficulty: 'Medium',
  goalDescription: 'Deep focus and momentum',
  phases: generateAdaptivePhases(45),
  xpReward: 50,
  petHappinessReward: 10,
};

interface QuestCheckpoint {
  questConfig: FocusQuestConfig;
  phaseIndex: number;
  phaseSecondsLeft: number;
  totalQuestSecondsElapsed: number;
  focusSecondsElapsed: number;
  loggedFocusMinutes: number;
  savedAt: number;
}

const CHECKPOINT_STORAGE_KEY = 'cozy_pixel_quest_checkpoints_v1';

function loadStoredCheckpoints(): {
  free: QuestCheckpoint | null;
  byTask: Record<string, QuestCheckpoint>;
} {
  try {
    const raw = localStorage.getItem(CHECKPOINT_STORAGE_KEY);
    if (!raw) return { free: null, byTask: {} };
    const parsed = JSON.parse(raw);
    return {
      free: parsed?.free || null,
      byTask: parsed?.byTask || {},
    };
  } catch {
    return { free: null, byTask: {} };
  }
}

function formatMMSS(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const FocusScreen: React.FC<FocusScreenProps> = ({
  soundEnabled,
  onSessionComplete,
  onQuestComplete,
  isTimerRunning,
  setIsTimerRunning,
  activeTask,
  tasks,
  onSelectActiveTask,
  onClearActiveTask,
  onToggleSubtask,
  onCompleteTask,
  pet,
  onFeedBerry,
  streakInfo,
  ambientNoise,
  onToggleAmbient,
  isRetroLofiActive,
  onToggleRetroLofi,
  onOpenMusicTab,
  onInterruptTask,
  onRecordPartialFocus,
  onZenModeChange,
  onZenEarlyExitPenalty,
  musicDeck,
  musicControlRef,
  roomTheme,
  onChangeRoomTheme,
}) => {
  // Mode: 'quest' is primary default!
  const [activeMode, setActiveMode] = useState<FocusMode>('quest');
  const [classicPreset, setClassicPreset] = useState<Exclude<FocusMode, 'quest'>>('deep');

  // Distraction-Free Zen Mode toggle during active quest
  const [isDistractionFree, setIsDistractionFree] = useState<boolean>(false);

  const setZenMode = (next: boolean) => {
    setIsDistractionFree(next);
    if (next) {
      setZenTimerMode(true);
    }
    onZenModeChange?.(next);
  };

  // Saved checkpoints so interrupting lets you resume from the exact second & phase
  const initialCheckpoints = useMemo(() => loadStoredCheckpoints(), []);
  const [freeCheckpoint, setFreeCheckpoint] = useState<QuestCheckpoint | null>(initialCheckpoints.free);
  const [taskCheckpoints, setTaskCheckpoints] = useState<Record<string, QuestCheckpoint>>(
    initialCheckpoints.byTask
  );

  // Quest State
  const [questConfig, setQuestConfig] = useState<FocusQuestConfig>(() => {
    if (activeTask && !activeTask.completed) {
      const cp = initialCheckpoints.byTask[activeTask.id];
      if (cp && (!activeTask.interruptedAt || activeTask.interruptedAt <= cp.savedAt + 1500)) {
        return cp.questConfig;
      }
      return buildQuestFromTask(activeTask);
    }
    if (initialCheckpoints.free) return initialCheckpoints.free.questConfig;
    return DEFAULT_QUEST_CONFIG;
  });

  // Track if Quest is actively in-progress
  const [isQuestActive, setIsQuestActive] = useState<boolean>(false);
  const [currentPhaseIndex, setCurrentPhaseIndex] = useState<number>(0);

  // Phase countdown timer
  const currentPhase = questConfig.phases[currentPhaseIndex] || questConfig.phases[0];
  const [phaseSecondsLeft, setPhaseSecondsLeft] = useState<number>(
    (currentPhase?.minutes || 25) * 60
  );
  const [totalQuestSecondsElapsed, setTotalQuestSecondsElapsed] = useState<number>(0);
  const [focusSecondsElapsed, setFocusSecondsElapsed] = useState<number>(0);
  const [loggedFocusMinutes, setLoggedFocusMinutes] = useState<number>(0);

  // Recent interruption banner state (allows easy resume or switching tasks after interrupting)
  const [interruptNotice, setInterruptNotice] = useState<{
    taskId?: string;
    taskTitle: string;
    elapsedMinutes: number;
    remainingSeconds: number;
    remainingMinutes?: number;
    timestamp: number;
  } | null>(null);

  // Completed Victory Modal state
  const [showVictoryModal, setShowVictoryModal] = useState<boolean>(false);
  const [completedQuestSummary, setCompletedQuestSummary] = useState<{
    title: string;
    minutes: number;
    subtasksCompleted: number;
    subtasksTotal: number;
  } | null>(null);

  // Soft visual anxiety-free timer mode toggle (Zen Flow vs Countdown Digits)
  const [zenTimerMode, setZenTimerMode] = useState<boolean>(false);

  // Accidental abort safeguard (Hold/Confirm before losing sprint)
  const [showAbortConfirm, setShowAbortConfirm] = useState<boolean>(false);

  // Zen Study Room completion hold & early-exit penalty feedback
  const [zenTimerCompleted, setZenTimerCompleted] = useState<boolean>(false);
  const [zenPenaltyNotice, setZenPenaltyNotice] = useState<{
    petName: string;
    expLost: number;
    treatsLost: number;
  } | null>(null);

  // Classic mode timer values
  const [classicTimeLeft, setClassicTimeLeft] = useState<number>(25 * 60);
  const [classicTotalSeconds, setClassicTotalSeconds] = useState<number>(25 * 60);
  const [classicLoggedMinutes, setClassicLoggedMinutes] = useState<number>(0);

  // Breathing pacer values
  const [breathPhase, setBreathPhase] = useState<'Inhale' | 'Hold' | 'Exhale' | 'Rest'>('Inhale');
  const [breathSeconds, setBreathSeconds] = useState(4);

  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const prevActiveTaskIdRef = useRef<string | null>(activeTask?.id ?? null);

  // Persist checkpoints across refreshes
  useEffect(() => {
    try {
      localStorage.setItem(
        CHECKPOINT_STORAGE_KEY,
        JSON.stringify({ free: freeCheckpoint, byTask: taskCheckpoints })
      );
    } catch {
      // ignore storage errors
    }
  }, [freeCheckpoint, taskCheckpoints]);

  // Clean out checkpoints for tasks that were deleted or completed
  useEffect(() => {
    setTaskCheckpoints((prev) => {
      const activeIds = new Set(tasks.filter((t) => !t.completed).map((t) => t.id));
      let changed = false;
      const next: Record<string, QuestCheckpoint> = {};
      for (const [id, cp] of Object.entries(prev)) {
        if (activeIds.has(id)) {
          next[id] = cp;
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [tasks]);

  // Resolve valid checkpoint for the currently selected task (or free sprint)
  const activeCheckpoint = useMemo<QuestCheckpoint | null>(() => {
    if (activeTask && !activeTask.completed) {
      const cp = taskCheckpoints[activeTask.id];
      if (!cp) return null;
      // If task was manually overridden in Guide after this checkpoint was saved, use fresh schedule
      if (activeTask.interruptedAt && activeTask.interruptedAt > cp.savedAt + 1500) {
        return null;
      }
      return cp;
    }
    return freeCheckpoint;
  }, [activeTask, taskCheckpoints, freeCheckpoint]);

  // Keep quest config synced cleanly when activeTask changes or updates
  useEffect(() => {
    const nextTaskId = activeTask && !activeTask.completed ? activeTask.id : null;
    const taskSwitched = prevActiveTaskIdRef.current !== nextTaskId;

    if (taskSwitched) {
      prevActiveTaskIdRef.current = nextTaskId;

      if (isQuestActive) {
        setIsTimerRunning(false);
        setIsQuestActive(false);
        setShowAbortConfirm(false);
        setZenMode(false);
      }
      setInterruptNotice(null);

      if (activeTask && !activeTask.completed) {
        const cp = taskCheckpoints[activeTask.id];
        const isValidCp = cp && (!activeTask.interruptedAt || activeTask.interruptedAt <= cp.savedAt + 1500);
        if (isValidCp) {
          const built = buildQuestFromTask(activeTask);
          setQuestConfig({
            ...cp.questConfig,
            title: built.title,
            goalDescription: built.goalDescription,
            difficulty: built.difficulty,
          });
          setCurrentPhaseIndex(cp.phaseIndex);
          setPhaseSecondsLeft(cp.phaseSecondsLeft);
          setTotalQuestSecondsElapsed(cp.totalQuestSecondsElapsed);
          setFocusSecondsElapsed(cp.focusSecondsElapsed);
          setLoggedFocusMinutes(cp.loggedFocusMinutes);
        } else {
          const built = buildQuestFromTask(activeTask);
          setQuestConfig(built);
          setPhaseSecondsLeft((built.phases[0]?.minutes || 25) * 60);
          setCurrentPhaseIndex(0);
          setTotalQuestSecondsElapsed(0);
          setFocusSecondsElapsed(0);
          setLoggedFocusMinutes(0);
        }
      } else if (freeCheckpoint) {
        setQuestConfig(freeCheckpoint.questConfig);
        setCurrentPhaseIndex(freeCheckpoint.phaseIndex);
        setPhaseSecondsLeft(freeCheckpoint.phaseSecondsLeft);
        setTotalQuestSecondsElapsed(freeCheckpoint.totalQuestSecondsElapsed);
        setFocusSecondsElapsed(freeCheckpoint.focusSecondsElapsed);
        setLoggedFocusMinutes(freeCheckpoint.loggedFocusMinutes);
      } else {
        setQuestConfig(DEFAULT_QUEST_CONFIG);
        const firstPhase = DEFAULT_QUEST_CONFIG.phases[0];
        setPhaseSecondsLeft(firstPhase ? firstPhase.minutes * 60 : 25 * 60);
        setCurrentPhaseIndex(0);
        setTotalQuestSecondsElapsed(0);
        setFocusSecondsElapsed(0);
        setLoggedFocusMinutes(0);
      }
      return;
    }

    if (!isQuestActive) {
      if (activeCheckpoint) {
        if (activeTask && !activeTask.completed) {
          const built = buildQuestFromTask(activeTask);
          setQuestConfig({
            ...activeCheckpoint.questConfig,
            title: built.title,
            goalDescription: built.goalDescription,
            difficulty: built.difficulty,
          });
        } else {
          setQuestConfig(activeCheckpoint.questConfig);
        }
        setCurrentPhaseIndex(activeCheckpoint.phaseIndex);
        setPhaseSecondsLeft(activeCheckpoint.phaseSecondsLeft);
        setTotalQuestSecondsElapsed(activeCheckpoint.totalQuestSecondsElapsed);
        setFocusSecondsElapsed(activeCheckpoint.focusSecondsElapsed);
        setLoggedFocusMinutes(activeCheckpoint.loggedFocusMinutes);
      } else if (activeTask && !activeTask.completed) {
        const built = buildQuestFromTask(activeTask);
        setQuestConfig(built);
        setPhaseSecondsLeft((built.phases[0]?.minutes || 25) * 60);
        setCurrentPhaseIndex(0);
        setTotalQuestSecondsElapsed(0);
        setFocusSecondsElapsed(0);
        setLoggedFocusMinutes(0);
      } else {
        setQuestConfig(DEFAULT_QUEST_CONFIG);
        const firstPhase = DEFAULT_QUEST_CONFIG.phases[0];
        setPhaseSecondsLeft(firstPhase ? firstPhase.minutes * 60 : 25 * 60);
        setCurrentPhaseIndex(0);
        setTotalQuestSecondsElapsed(0);
        setFocusSecondsElapsed(0);
        setLoggedFocusMinutes(0);
      }
    } else if (activeTask && !activeTask.completed) {
      // Same task during an active quest: keep metadata synced without resetting countdown
      const built = buildQuestFromTask(activeTask);
      setQuestConfig((prev) => {
        if (
          prev.title === built.title &&
          prev.goalDescription === built.goalDescription &&
          prev.difficulty === built.difficulty
        ) {
          return prev;
        }
        return {
          ...prev,
          title: built.title,
          goalDescription: built.goalDescription,
          difficulty: built.difficulty,
        };
      });
    }
  }, [activeTask, isQuestActive, activeCheckpoint, taskCheckpoints, freeCheckpoint, setIsTimerRunning]);

  // Compute total quest seconds
  const totalQuestSeconds = questConfig.phases.reduce((sum, p) => sum + p.minutes * 60, 0);

  // Current stage sprite
  const currentStage = getCurrentPetStage(pet.id, pet.level);
  const currentCustomSprite =
    pet.customSpriteStages?.[`stage${currentStage.stage}` as keyof typeof pet.customSpriteStages];

  const renderPetSprite = (extraProps = {}) => {
    if (currentCustomSprite) {
      return (
        <img
          src={currentCustomSprite}
          alt={pet.name}
          className="w-10 h-10 object-contain image-render-pixel filter drop-shadow-[1px_1px_0px_#2D3142]"
          style={{ imageRendering: 'pixelated' }}
        />
      );
    }
    return currentStage.renderSprite({
      isFocusActive: isTimerRunning,
      mood: pet.mood,
      level: pet.level,
      ...extraProps,
    });
  };

  // Quest progress percentage
  const questProgressRatio =
    totalQuestSeconds > 0
      ? Math.min(1, totalQuestSecondsElapsed / totalQuestSeconds)
      : 0;
  const questProgressPercent = Math.round(questProgressRatio * 100);

  // Current phase progress percentage
  const currentPhaseTotalSec = (currentPhase?.minutes || 25) * 60;
  const currentPhaseRatio =
    currentPhaseTotalSec > 0
      ? Math.min(1, (currentPhaseTotalSec - phaseSecondsLeft) / currentPhaseTotalSec)
      : 0;

  // Pet Reaction Dialogue Generator
  const getPetDialogue = () => {
    if (!isQuestActive) {
      return `Ready when you are! Let's conquer "${questConfig.title}" together!`;
    }
    if (!isTimerRunning) {
      return 'Session paused. Take a quick breath and press Resume whenever you feel steady.';
    }
    if (currentPhase.type === 'break') {
      return 'Recharge break! Unclench your jaw, drink some water, and stretch your arms.';
    }
    if (questProgressPercent < 25) {
      return `Locked in on ${questConfig.title}! We've got this first sprint!`;
    }
    if (questProgressPercent < 55) {
      return 'Great focus flow! You are building serious study momentum!';
    }
    if (questProgressPercent < 85) {
      return 'Over halfway! Look at that progress bar advancing!';
    }
    return 'Final stretch of the quest! Finish strong!';
  };

  // Launch or Resume Focus Quest from saved checkpoint
  const handleLaunchQuest = () => {
    playMechanicalClick(soundEnabled);
    playChiptuneBeep(659.25, soundEnabled);
    setInterruptNotice(null);
    setZenPenaltyNotice(null);
    setZenTimerCompleted(false);
    setShowAbortConfirm(false);

    if (activeCheckpoint) {
      setQuestConfig((prev) => ({
        ...activeCheckpoint.questConfig,
        title: prev.title || activeCheckpoint.questConfig.title,
        goalDescription: prev.goalDescription || activeCheckpoint.questConfig.goalDescription,
      }));
      setCurrentPhaseIndex(activeCheckpoint.phaseIndex);
      setPhaseSecondsLeft(activeCheckpoint.phaseSecondsLeft);
      setTotalQuestSecondsElapsed(activeCheckpoint.totalQuestSecondsElapsed);
      setFocusSecondsElapsed(activeCheckpoint.focusSecondsElapsed);
      setLoggedFocusMinutes(activeCheckpoint.loggedFocusMinutes);

      if (activeTask && !activeTask.completed) {
        setTaskCheckpoints((prev) => {
          const copy = { ...prev };
          delete copy[activeTask.id];
          return copy;
        });
      } else {
        setFreeCheckpoint(null);
      }
    } else {
      setCurrentPhaseIndex(0);
      const firstPhase = questConfig.phases[0];
      setPhaseSecondsLeft(firstPhase ? firstPhase.minutes * 60 : 25 * 60);
      setTotalQuestSecondsElapsed(0);
      setFocusSecondsElapsed(0);
      setLoggedFocusMinutes(0);
    }

    setIsQuestActive(true);
    setIsTimerRunning(true);
  };

  // Discard saved checkpoint to intentionally start over from Phase 1
  const handleResetCheckpoint = () => {
    playMechanicalClick(soundEnabled);
    setInterruptNotice(null);
    if (activeTask && !activeTask.completed) {
      setTaskCheckpoints((prev) => {
        const copy = { ...prev };
        delete copy[activeTask.id];
        return copy;
      });
      const built = buildQuestFromTask(activeTask);
      setQuestConfig(built);
      setPhaseSecondsLeft((built.phases[0]?.minutes || 25) * 60);
    } else {
      setFreeCheckpoint(null);
      setQuestConfig(DEFAULT_QUEST_CONFIG);
      const firstPhase = DEFAULT_QUEST_CONFIG.phases[0];
      setPhaseSecondsLeft(firstPhase ? firstPhase.minutes * 60 : 25 * 60);
    }
    setCurrentPhaseIndex(0);
    setTotalQuestSecondsElapsed(0);
    setFocusSecondsElapsed(0);
    setLoggedFocusMinutes(0);
  };

  // Toggle Quest Timer (Play / Pause)
  const handleToggleTimer = () => {
    playMechanicalClick(soundEnabled);
    if (!isTimerRunning) {
      playChiptuneBeep(659.25, soundEnabled);
      if (activeMode !== 'quest') {
        setInterruptNotice(null);
      }
    }
    setIsTimerRunning(!isTimerRunning);
  };

  // Advance to Next Phase manually or automatically
  const handleAdvancePhase = () => {
    playMechanicalClick(soundEnabled);
    const nextIdx = currentPhaseIndex + 1;
    if (nextIdx < questConfig.phases.length) {
      playChiptuneBeep(783.99, soundEnabled);
      setCurrentPhaseIndex(nextIdx);
      const nextPhase = questConfig.phases[nextIdx];
      setPhaseSecondsLeft(nextPhase.minutes * 60);
      setIsTimerRunning(true);
    } else {
      // Completed all phases! Finish Quest!
      finishQuestSession();
    }
  };

  // Finish Quest & Trigger Rewards
  const finishQuestSession = () => {
    setIsTimerRunning(false);
    setIsQuestActive(false);
    setZenTimerCompleted(false);
    setShowAbortConfirm(false);
    setInterruptNotice(null);
    setZenPenaltyNotice(null);
    setZenMode(false);
    playVictoryFanfare(soundEnabled);

    const measuredMins =
      focusSecondsElapsed > 0
        ? Math.max(1, Math.round(focusSecondsElapsed / 60))
        : Math.max(1, Math.round(totalQuestSecondsElapsed / 60));
    const totalMinutes = measuredMins || questConfig.estimatedMinutes;
    const unloggedMinutes = Math.max(0, totalMinutes - loggedFocusMinutes);
    const taskSubtasks = activeTask?.subtasks || [];
    const doneSubtasks = taskSubtasks.filter((s) => s.completed).length;

    setCompletedQuestSummary({
      title: questConfig.title,
      minutes: totalMinutes,
      subtasksCompleted: doneSubtasks,
      subtasksTotal: taskSubtasks.length,
    });

    const finishedTaskId = activeTask?.id;
    if (finishedTaskId) {
      setTaskCheckpoints((prev) => {
        const copy = { ...prev };
        delete copy[finishedTaskId];
        return copy;
      });
    } else {
      setFreeCheckpoint(null);
    }

    // Clear active focus task immediately - once a task is finished, IT'S DONE!
    onClearActiveTask();
    setQuestConfig(DEFAULT_QUEST_CONFIG);
    setCurrentPhaseIndex(0);
    setTotalQuestSecondsElapsed(0);
    setFocusSecondsElapsed(0);
    setLoggedFocusMinutes(0);

    // Award +50 XP, +10 Happiness (+2 treats), and Maintain Streak (without double-counting prior interrupt mins)
    onQuestComplete(questConfig, unloggedMinutes, finishedTaskId);
    setShowVictoryModal(true);
  };

  // Abort / Reset Quest with Accidental Click Guard
  const handleAbortQuest = () => {
    playMechanicalClick(soundEnabled);
    setShowAbortConfirm(true);
  };

  const handleAbortQuestConfirmed = () => {
    playMechanicalClick(soundEnabled);
    setShowAbortConfirm(false);
    setIsTimerRunning(false);
    setIsQuestActive(false);
    setZenTimerCompleted(false);
    setZenMode(false);
    setCurrentPhaseIndex(0);
    setInterruptNotice(null);
    if (activeTask?.id) {
      setTaskCheckpoints((prev) => {
        const copy = { ...prev };
        delete copy[activeTask.id];
        return copy;
      });
    } else {
      setFreeCheckpoint(null);
    }
    onClearActiveTask();
    setQuestConfig(DEFAULT_QUEST_CONFIG);
    const firstPhase = DEFAULT_QUEST_CONFIG.phases[0];
    setPhaseSecondsLeft(firstPhase ? firstPhase.minutes * 60 : 25 * 60);
    setTotalQuestSecondsElapsed(0);
    setFocusSecondsElapsed(0);
    setLoggedFocusMinutes(0);
  };

  // Interrupt Quest -> saves exact checkpoint so starting again resumes right where you left off
  const handleInterruptQuest = () => {
    playMechanicalClick(soundEnabled);
    setShowAbortConfirm(false);
    setIsTimerRunning(false);
    setIsQuestActive(false);
    setZenTimerCompleted(false);
    setZenMode(false);

    const totalRoundedMins = focusSecondsElapsed >= 30 ? Math.round(focusSecondsElapsed / 60) : 0;
    const deltaMins = Math.max(0, totalRoundedMins - loggedFocusMinutes);
    const updatedLoggedMins = loggedFocusMinutes + deltaMins;
    const savedPhaseSeconds = Math.max(1, phaseSecondsLeft);

    const checkpoint: QuestCheckpoint = {
      questConfig,
      phaseIndex: currentPhaseIndex,
      phaseSecondsLeft: savedPhaseSeconds,
      totalQuestSecondsElapsed,
      focusSecondsElapsed,
      loggedFocusMinutes: updatedLoggedMins,
      savedAt: Date.now(),
    };

    setLoggedFocusMinutes(updatedLoggedMins);

    if (activeTask && onInterruptTask) {
      const estimatedMins = activeTask.estimatedMinutes || questConfig.estimatedMinutes || 25;
      const currentRemaining = activeTask.remainingMinutes ?? estimatedMins;
      const newRemainingMins = Math.max(1, currentRemaining - deltaMins);

      setTaskCheckpoints((prev) => ({ ...prev, [activeTask.id]: checkpoint }));
      onInterruptTask(activeTask.id, deltaMins, newRemainingMins);

      setInterruptNotice({
        taskId: activeTask.id,
        taskTitle: activeTask.title,
        elapsedMinutes: deltaMins,
        remainingSeconds: savedPhaseSeconds,
        remainingMinutes: newRemainingMins,
        timestamp: Date.now(),
      });
    } else {
      setFreeCheckpoint(checkpoint);
      if (deltaMins > 0) {
        onRecordPartialFocus?.(deltaMins);
      }
      setInterruptNotice({
        taskTitle: questConfig.title,
        elapsedMinutes: deltaMins,
        remainingSeconds: savedPhaseSeconds,
        timestamp: Date.now(),
      });
    }
  };

  // Early exit from Zen Study Room before completing task or timer -> applies pet penalty & pauses sprint
  const handlePenalizedZenExit = () => {
    playPenaltyTone(soundEnabled);
    const outcome = onZenEarlyExitPenalty?.();
    handleInterruptQuest();
    setZenPenaltyNotice(
      outcome || {
        petName: pet.name,
        expLost: Math.min(pet.exp, 20),
        treatsLost: pet.berriesAvailable > 0 ? 1 : 0,
      }
    );
  };

  // Interrupt Classic Sprint -> keeps remaining MM:SS so clicking Resume continues where you left off
  const handleInterruptClassic = () => {
    playMechanicalClick(soundEnabled);
    setIsTimerRunning(false);

    const elapsedSecs = Math.max(0, classicTotalSeconds - classicTimeLeft);
    const totalRoundedMins = elapsedSecs >= 30 ? Math.round(elapsedSecs / 60) : 0;
    const deltaMins = Math.max(0, totalRoundedMins - classicLoggedMinutes);
    const updatedLoggedMins = classicLoggedMinutes + deltaMins;

    setClassicLoggedMinutes(updatedLoggedMins);

    if (activeTask && onInterruptTask) {
      const estimatedMins = activeTask.estimatedMinutes || CLASSIC_MODES[classicPreset].minutes;
      const currentRemaining = activeTask.remainingMinutes ?? estimatedMins;
      const newRemainingMins = Math.max(1, currentRemaining - deltaMins);
      onInterruptTask(activeTask.id, deltaMins, newRemainingMins);
      setInterruptNotice({
        taskId: activeTask.id,
        taskTitle: activeTask.title,
        elapsedMinutes: deltaMins,
        remainingSeconds: classicTimeLeft,
        remainingMinutes: newRemainingMins,
        timestamp: Date.now(),
      });
    } else {
      if (deltaMins > 0) {
        onRecordPartialFocus?.(deltaMins);
      }
      setInterruptNotice({
        taskTitle: CLASSIC_MODES[classicPreset].label,
        elapsedMinutes: deltaMins,
        remainingSeconds: classicTimeLeft,
        timestamp: Date.now(),
      });
    }
  };

  // Add 5 Min to current phase
  const handleAddFiveMin = () => {
    playMechanicalClick(soundEnabled);
    playChiptuneBeep(784, soundEnabled);
    if (activeMode === 'quest') {
      setPhaseSecondsLeft((prev) => prev + 300);
    } else {
      setClassicTimeLeft((prev) => prev + 300);
      setClassicTotalSeconds((prev) => prev + 300);
    }
  };

  // Main countdown timer interval (pure state ticks only)
  useEffect(() => {
    if (!isTimerRunning) {
      if (timerRef.current) clearInterval(timerRef.current);
      return;
    }

    timerRef.current = setInterval(() => {
      if (activeMode === 'quest' && isQuestActive) {
        setTotalQuestSecondsElapsed((prev) => prev + 1);
        if (currentPhase?.type === 'focus') {
          setFocusSecondsElapsed((prev) => prev + 1);
        }
        setPhaseSecondsLeft((prev) => Math.max(0, prev - 1));
      } else if (activeMode !== 'quest') {
        setClassicTimeLeft((prev) => Math.max(0, prev - 1));
      }
    }, 1000);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [isTimerRunning, activeMode, isQuestActive, currentPhase?.type]);

  // Handle quest phase completion cleanly outside setInterval
  useEffect(() => {
    if (!isTimerRunning || activeMode !== 'quest' || !isQuestActive) return;
    if (phaseSecondsLeft > 0) return;

    const nextIdx = currentPhaseIndex + 1;
    if (nextIdx < questConfig.phases.length) {
      playChiptuneBeep(880, soundEnabled);
      setCurrentPhaseIndex(nextIdx);
      setPhaseSecondsLeft(questConfig.phases[nextIdx].minutes * 60);
    } else if (isDistractionFree) {
      setIsTimerRunning(false);
      setZenTimerCompleted(true);
      playVictoryFanfare(soundEnabled);
    } else {
      finishQuestSession();
    }
  }, [phaseSecondsLeft, isTimerRunning, activeMode, isQuestActive, currentPhaseIndex, questConfig.phases, soundEnabled, isDistractionFree]);

  // Handle classic sprint completion cleanly outside setInterval
  useEffect(() => {
    if (!isTimerRunning || activeMode === 'quest') return;
    if (classicTimeLeft > 0) return;

    setIsTimerRunning(false);
    playVictoryFanfare(soundEnabled);
    const sessionMins = CLASSIC_MODES[classicPreset].minutes;
    const unloggedMins = Math.max(0, sessionMins - classicLoggedMinutes);
    if (unloggedMins > 0) {
      onSessionComplete(unloggedMins);
    } else {
      onSessionComplete(0);
    }
    setClassicLoggedMinutes(0);
    setClassicTimeLeft(sessionMins * 60);
    setClassicTotalSeconds(sessionMins * 60);
  }, [classicTimeLeft, isTimerRunning, activeMode, classicPreset, classicLoggedMinutes, soundEnabled]);

  // Breathing pacer cycle
  useEffect(() => {
    if (activeMode !== 'breathe' || !isTimerRunning) return;

    const breathInterval = setInterval(() => {
      setBreathSeconds((prev) => {
        if (prev <= 1) {
          setBreathPhase((curr) => {
            if (curr === 'Inhale') return 'Hold';
            if (curr === 'Hold') return 'Exhale';
            if (curr === 'Exhale') return 'Rest';
            return 'Inhale';
          });
          return 4;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(breathInterval);
  }, [activeMode, isTimerRunning]);

  // Format time MM:SS
  const displaySeconds = activeMode === 'quest' ? phaseSecondsLeft : classicTimeLeft;
  const minutes = Math.floor(displaySeconds / 60);
  const seconds = displaySeconds % 60;
  const timeFormatted = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;

  // Segmented progress blocks (16 discrete chunks)
  const totalBlocks = 16;
  const filledBlocks = Math.min(
    totalBlocks,
    Math.round(
      (activeMode === 'quest' ? currentPhaseRatio : (classicTotalSeconds - classicTimeLeft) / classicTotalSeconds) *
        totalBlocks
    )
  );

  return (
    <div className={`w-full space-y-3 sm:space-y-4 ${isDistractionFree ? 'bg-[#FAF8F5]' : ''}`}>
      {/* ========================================================================= */}
      {/* 1. TOP MODE SWITCHER: FOCUS QUEST (DEFAULT) vs CLASSIC SPRINTS           */}
      {/* ========================================================================= */}
      {!isQuestActive && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-1.5 bg-[#F2EFE9] border-2 border-[#2D3142] pixel-shadow">
          <div className="grid grid-cols-2 gap-1.5 sm:flex sm:items-center">
            <button
              id="mode-tab-quest-btn"
              onClick={() => {
                playMechanicalClick(soundEnabled);
                setActiveMode('quest');
              }}
              className={`pixel-btn px-2.5 sm:px-3 py-1.5 font-mono text-[11px] sm:text-xs font-bold border-2 border-[#2D3142] flex items-center justify-center gap-1.5 transition-all rounded-xs ${
                activeMode === 'quest'
                  ? 'bg-[#7FB685] text-[#2D3142] pixel-shadow-sm'
                  : 'bg-[#FAF8F5] text-[#2D3142]/70 hover:bg-[#CADBFB]'
              }`}
            >
              <span>🎮 FOCUS QUEST</span>
              <span className="hidden xs:inline text-[9px] px-1 bg-[#FAF8F5] border border-[#2D3142] rounded-xs">
                PLAYABLE
              </span>
            </button>

            <button
              id="mode-tab-classic-btn"
              onClick={() => {
                playMechanicalClick(soundEnabled);
                setActiveMode(classicPreset);
              }}
              className={`pixel-btn px-2.5 sm:px-3 py-1.5 font-mono text-[11px] sm:text-xs font-bold border-2 border-[#2D3142] flex items-center justify-center gap-1.5 transition-all rounded-xs ${
                activeMode !== 'quest'
                  ? 'bg-[#CADBFB] text-[#2D3142] pixel-shadow-sm'
                  : 'bg-[#FAF8F5] text-[#2D3142]/70 hover:bg-[#CADBFB]'
              }`}
            >
              <span>⏱ CLASSIC</span>
            </button>
          </div>

          <div className="font-mono text-[10px] text-[#2D3142]/80 px-1 text-center sm:text-right">
            {activeMode === 'quest'
              ? 'Adaptive Session • 25m Focus → 5m Break → 20m Focus'
              : 'Traditional Pomodoro / Box Breathing'}
          </div>
        </div>
      )}

      {/* Early Zen Exit Penalty Notice */}
      {!isQuestActive && zenPenaltyNotice && (
        <div
          id="zen-penalty-banner"
          className="bg-[#FFF1F0] border-2 border-[#BA1A1A] p-3 pixel-shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
        >
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="font-mono text-xs font-bold text-[#BA1A1A]">
              Left Zen Study Room Early
            </div>
            <p className="font-sans text-xs text-[#2D3142] break-words">
              {zenPenaltyNotice.petName}{' '}
              {zenPenaltyNotice.expLost > 0
                ? `lost ${zenPenaltyNotice.expLost} EXP`
                : 'lost focus momentum'}
              {zenPenaltyNotice.treatsLost > 0
                ? ` and ${zenPenaltyNotice.treatsLost} treat`
                : ''}
              {' '}and became Hungry. Finish a focus sprint or feed a treat to cheer them up!
            </p>
          </div>
          <button
            type="button"
            onClick={() => setZenPenaltyNotice(null)}
            aria-label="Dismiss early exit penalty notice"
            className="pixel-btn min-h-[36px] min-w-[36px] px-2.5 py-1 bg-[#FAF8F5] hover:bg-[#E4DFD5] border border-[#2D3142] font-mono text-xs font-bold text-[#2D3142] rounded-xs self-end sm:self-center shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Interruption Saved Confirmation & Quick Resume Banner */}
      {!isQuestActive && interruptNotice && (
        <div
          id="interrupt-saved-banner"
          className="bg-[#FFF7ED] border-2 border-[#2D3142] p-3 pixel-shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
        >
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex items-center gap-1.5 font-mono text-xs font-bold text-[#8E4E14]">
              <span>⏸ SPRINT PAUSED / INTERRUPTED</span>
              {interruptNotice.elapsedMinutes > 0 && (
                <span className="px-1.5 py-0.2 bg-[#7FB685] text-[#2D3142] border border-[#2D3142] rounded-2xs text-[10px]">
                  +{interruptNotice.elapsedMinutes}m logged
                </span>
              )}
            </div>
            <p className="font-sans text-xs text-[#2D3142]/85 truncate">
              &quot;{interruptNotice.taskTitle}&quot; paused at{' '}
              <span className="font-mono font-bold">{formatMMSS(interruptNotice.remainingSeconds)}</span> left
              {interruptNotice.remainingMinutes !== undefined
                ? ` · saved in Tasks & Guide (~${interruptNotice.remainingMinutes}m remaining).`
                : ' · ready to resume right where you left off.'}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              id="interrupt-quick-resume-btn"
              onClick={() => {
                if (activeMode === 'quest') {
                  handleLaunchQuest();
                } else {
                  handleToggleTimer();
                }
              }}
              className="pixel-btn min-h-[36px] px-3 py-1 bg-[#7FB685] hover:bg-[#A3CFAB] border-2 border-[#2D3142] font-mono text-xs font-bold text-[#2D3142] rounded-xs"
            >
              ▶ Resume ({formatMMSS(interruptNotice.remainingSeconds)})
            </button>
            <button
              type="button"
              onClick={() => setInterruptNotice(null)}
              aria-label="Dismiss interrupt notification"
              className="pixel-btn min-h-[36px] min-w-[36px] p-1.5 bg-[#FAF8F5] hover:bg-[#E4DFD5] border border-[#2D3142] text-[#2D3142] rounded-xs flex items-center justify-center"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 2. FOCUS QUEST: CLEAN UNIFIED BRIEFING CARD                               */}
      {/* ========================================================================= */}
      {activeMode === 'quest' && !isQuestActive && (
        <div className="bg-[#FAF8F5] border-2 border-[#2D3142] p-4 sm:p-6 pixel-shadow space-y-3.5">
          {/* Card Top Header */}
          <div className="flex items-center justify-between border-b-2 border-[#2D3142] pb-3">
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs sm:text-sm font-black px-2 py-0.5 bg-[#7FB685] border border-[#2D3142] text-[#2D3142]">
                🎮 FOCUS QUEST
              </span>
              <span className="font-mono text-xs text-[#2D3142]/70 font-bold hidden sm:inline">
                Adaptive Session
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="font-mono text-[10px] sm:text-xs font-bold px-2 py-0.5 bg-[#CADBFB] border border-[#2D3142] text-[#2D3142] rounded-xs">
                ⚔️ {questConfig.difficulty.toUpperCase()}
              </span>
              <span className="font-mono text-[10px] sm:text-xs font-bold px-2 py-0.5 bg-[#F8C390] border border-[#2D3142] text-[#2D3142] rounded-xs">
                ⭐ +50 XP
              </span>
            </div>
          </div>

          {/* Quest Core Info */}
          <div className="space-y-2">
            <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
              <div className="flex items-baseline gap-2 min-w-0">
                <span className="font-mono text-xs text-[#2D3142]/60 font-bold uppercase shrink-0">Quest:</span>
                <h2 className="font-mono text-base sm:text-lg font-bold text-[#2D3142] truncate">
                  {questConfig.title}
                </h2>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="font-mono text-xs font-bold text-[#2D3142] bg-[#EBF3EC] px-2 py-0.5 border border-[#2D3142]/30 rounded-xs">
                  ⏱ {questConfig.estimatedMinutes} min
                </span>
              </div>
            </div>

            {/* Task Switcher (clean inline) */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 pt-0.5 w-full">
              <label htmlFor="quest-task-select" className="font-mono text-[10px] text-[#2D3142]/70 uppercase font-bold shrink-0">
                Target Task:
              </label>
              <select
                id="quest-task-select"
                value={activeTask && !activeTask.completed ? activeTask.id : ''}
                onChange={(e) => {
                  const val = e.target.value;
                  if (!val) {
                    onClearActiveTask();
                    setQuestConfig(DEFAULT_QUEST_CONFIG);
                    return;
                  }
                  const selected = tasks.find((t) => t.id === val);
                  if (selected) {
                    playMechanicalClick(soundEnabled);
                    onSelectActiveTask(selected);
                  }
                }}
                className="w-full flex-1 max-w-full sm:max-w-sm px-2 py-1.5 bg-[#FAF8F5] border border-[#2D3142] font-mono text-xs text-[#2D3142] focus:outline-none rounded-xs truncate"
              >
                {tasks.filter((t) => !t.completed).length === 0 ? (
                  <option value="">No pending tasks • Free Focus Sprint</option>
                ) : (
                  <>
                    <option value="">-- Choose a Task for this Quest --</option>
                    {tasks
                      .filter((t) => !t.completed)
                      .map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.title} (~{t.remainingMinutes ?? t.estimatedMinutes}m{t.status === 'interrupted' ? ' • Interrupted' : ''})
                        </option>
                      ))}
                  </>
                )}
              </select>
            </div>
          </div>

          {/* Partner & Specs Banner */}
          <div className="p-3 bg-[#F2EFE9] border border-[#2D3142] rounded-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            {/* Mascot Readiness */}
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 bg-[#FAF8F5] border border-[#2D3142] rounded-md flex items-center justify-center shrink-0 overflow-hidden p-0.5 [&>svg]:w-full [&>svg]:h-full [&>img]:w-full [&>img]:h-full">
                {renderPetSprite({ isFocusActive: false })}
              </div>
              <div className="min-w-0">
                <div className="font-mono text-xs font-bold text-[#2D3142] flex items-center gap-1.5">
                  <span>🐾 Pixel Pet: Ready</span>
                  <span className="text-[10px] px-1 bg-[#7FB685] border border-[#2D3142] rounded-xs shrink-0">
                    {pet.name} Lv.{pet.level}
                  </span>
                </div>
                <p className="font-sans text-[11px] text-[#2D3142]/75 italic mt-0.5 line-clamp-1 truncate">
                  &quot;{getPetDialogue()}&quot;
                </p>
              </div>
            </div>

            {/* Goal badge */}
            <div className="font-mono text-xs font-bold text-[#2D3142] bg-[#FAF8F5] px-2.5 py-1 border border-[#2D3142] rounded-xs shrink-0 max-w-full truncate">
              🎯 Goal: {questConfig.goalDescription}
            </div>
          </div>

          {/* Adaptive Pacing Flow */}
          <div className="space-y-1.5">
            <div className="font-mono text-[11px] font-bold text-[#2D3142]/80 flex items-center justify-between gap-2">
              <span>Pacing Sequence</span>
              <span className="text-[10px] text-[#2D3142]/60">
                {activeCheckpoint
                  ? `Paused at Phase ${activeCheckpoint.phaseIndex + 1}/${questConfig.phases.length} · ${formatMMSS(activeCheckpoint.phaseSecondsLeft)} left`
                  : `${questConfig.phases.length} Phases`}
              </span>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar sm:flex-wrap">
              {questConfig.phases.map((phase, idx) => {
                const isDoneCheckpoint = activeCheckpoint && idx < activeCheckpoint.phaseIndex;
                const isPausedCheckpoint = activeCheckpoint && idx === activeCheckpoint.phaseIndex;
                return (
                  <div key={phase.id || idx} className="flex items-center gap-1.5 shrink-0">
                    <div
                      className={`px-3 py-1.5 border border-[#2D3142] font-mono text-xs font-bold flex items-center gap-1.5 rounded-xs ${
                        isDoneCheckpoint
                          ? 'bg-[#E4DFD5] text-[#2D3142]/50 line-through'
                          : isPausedCheckpoint
                          ? 'bg-[#F8C390] text-[#2D3142] pixel-shadow-sm'
                          : phase.type === 'focus'
                          ? 'bg-[#CADBFB] text-[#2D3142]'
                          : 'bg-[#F8C390] text-[#2D3142]'
                      }`}
                    >
                      {phase.type === 'focus' ? (
                        <Brain className="w-3.5 h-3.5" />
                      ) : (
                        <Coffee className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {isDoneCheckpoint ? '✓ ' : ''}
                        {isPausedCheckpoint
                          ? `${formatMMSS(activeCheckpoint.phaseSecondsLeft)} left`
                          : `${phase.minutes}m ${phase.type === 'focus' ? 'Focus' : 'Break'}`}
                      </span>
                    </div>

                    {idx < questConfig.phases.length - 1 && (
                      <span className="font-mono font-bold text-[#2D3142]/50 text-xs">→</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Locked Additional Steps Preview before Quest starts */}
          {activeTask && activeTask.subtasks.length > 0 && (
            <div className="p-3 bg-[#F2EFE9] border border-[#2D3142] rounded-xs space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-1.5 font-mono text-[11px] font-bold text-[#2D3142]">
                <span>
                  Additional Steps ({activeTask.subtasks.filter((s) => s.completed).length}/{activeTask.subtasks.length} done)
                </span>
                <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 bg-[#FAF8F5] border border-[#2D3142]/40 text-[#2D3142]/75 rounded-xs">
                  <Lock className="w-3 h-3 shrink-0" />
                  <span>Start sprint to unlock</span>
                </span>
              </div>
              <div className="space-y-1 opacity-80">
                {activeTask.subtasks.map((sub) => (
                  <div
                    key={sub.id}
                    aria-disabled="true"
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-[#FAF8F5]/75 border border-[#2D3142]/30 rounded-xs text-xs font-sans select-none"
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span className={`w-4 h-4 rounded-xs border border-[#2D3142]/50 flex items-center justify-center shrink-0 ${sub.completed ? 'bg-[#7FB685]' : 'bg-[#FAF8F5]'}`}>
                        {sub.completed ? <Check className="w-3 h-3 stroke-[3]" /> : <Lock className="w-2.5 h-2.5 text-[#2D3142]/45" />}
                      </span>
                      <span className={`truncate ${sub.completed ? 'line-through text-[#2D3142]/55' : 'text-[#2D3142]/80'}`}>
                        {sub.title}
                      </span>
                    </div>
                    <span className="font-mono text-[10px] text-[#2D3142]/60 shrink-0">~{sub.estimatedMinutes}m</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Sound Toggles & Primary Start Button */}
          <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            {/* Quick sound pills */}
            <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                id="quest-rain-toggle-btn"
                onClick={() => {
                  playMechanicalClick(soundEnabled);
                  onToggleAmbient();
                }}
                className={`pixel-btn min-h-[42px] px-3 py-2 border border-[#2D3142] font-mono text-xs font-bold flex items-center justify-center gap-1.5 rounded-xs transition-colors ${
                  ambientNoise
                    ? 'bg-[#7FB685] text-[#2D3142]'
                    : 'bg-[#FAF8F5] text-[#2D3142]/70 hover:bg-[#F2EFE9]'
                }`}
              >
                <CloudRain className="w-4 h-4 shrink-0" />
                <span>{ambientNoise ? 'Rain: On' : 'Rain: Off'}</span>
              </button>

              <button
                type="button"
                id="quest-lofi-toggle-btn"
                onClick={() => {
                  playMechanicalClick(soundEnabled);
                  onToggleRetroLofi(!isRetroLofiActive);
                }}
                className={`pixel-btn min-h-[42px] px-3 py-2 border border-[#2D3142] font-mono text-xs font-bold flex items-center justify-center gap-1.5 rounded-xs transition-colors ${
                  isRetroLofiActive
                    ? 'bg-[#F4A261] text-[#2D3142]'
                    : 'bg-[#FAF8F5] text-[#2D3142]/70 hover:bg-[#F2EFE9]'
                }`}
              >
                <Disc className={`w-4 h-4 shrink-0 ${isRetroLofiActive ? 'animate-spin' : ''}`} />
                <span>{isRetroLofiActive ? 'Lo-Fi: On' : '8-Bit Lo-Fi'}</span>
              </button>
            </div>

            {/* Clear Hero Start / Resume Button */}
            <div className="flex items-center gap-2 w-full sm:w-auto">
              {activeCheckpoint && (
                <button
                  type="button"
                  id="reset-quest-checkpoint-btn"
                  onClick={handleResetCheckpoint}
                  title="Discard paused position and reset sprint to full duration"
                  className="pixel-btn min-h-[48px] px-3 py-2.5 bg-[#F2EFE9] hover:bg-[#E4DFD5] border-2 border-[#2D3142] font-mono text-xs font-bold text-[#2D3142] rounded-xs flex items-center justify-center gap-1.5 shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                  <span>Reset</span>
                </button>
              )}

              <button
                type="button"
                id="launch-focus-quest-btn"
                onClick={handleLaunchQuest}
                className="pixel-btn pixel-btn-lg min-h-[48px] flex-1 sm:flex-initial flex items-center justify-center gap-2 px-3 sm:px-6 py-2.5 sm:py-3 bg-[#7FB685] hover:bg-[#A3CFAB] border-2 border-[#2D3142] font-mono text-xs sm:text-sm font-bold text-[#2D3142] pixel-shadow rounded-xs text-center"
              >
                <Play className="w-4 h-4 fill-current shrink-0" />
                {activeCheckpoint ? (
                  <>
                    <span className="xs:hidden">RESUME ({formatMMSS(activeCheckpoint.phaseSecondsLeft)})</span>
                    <span className="hidden xs:inline">RESUME SPRINT ({formatMMSS(activeCheckpoint.phaseSecondsLeft)})</span>
                  </>
                ) : (
                  <>
                    <span className="xs:hidden">START SPRINT ({questConfig.phases[0]?.minutes || 25}M)</span>
                    <span className="hidden xs:inline">START FOCUS SPRINT ({questConfig.phases[0]?.minutes || 25}M)</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 3. ACTIVE FOCUS QUEST: DISTRACTION-FREE IN-SESSION HUD                    */}
      {/* ========================================================================= */}
      {activeMode === 'quest' && isQuestActive && (
        <div
          className={`border-2 border-[#2D3142] pixel-shadow-lg relative space-y-4 transition-colors ${
            isDistractionFree
              ? 'bg-[#EBF3EC] p-5 sm:p-7 min-h-[52vh] flex flex-col justify-center'
              : 'bg-[#FAF8F5] p-4 sm:p-7'
          }`}
        >
          {/* Top Status & Controls */}
          <div className="flex items-center justify-between border-b-2 border-[#2D3142]/20 pb-2.5 gap-2">
            <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
              <span
                className={`font-mono text-[10px] sm:text-xs font-bold px-1.5 sm:px-2 py-0.5 border border-[#2D3142] rounded-xs shrink-0 ${
                  isDistractionFree
                    ? 'bg-[#CADBFB] text-[#2D3142]'
                    : currentPhase.type === 'focus'
                    ? 'bg-[#7FB685] text-[#2D3142]'
                    : 'bg-[#F8C390] text-[#2D3142]'
                }`}
              >
                {isDistractionFree
                  ? '🌿 Zen Mode'
                  : currentPhase.type === 'focus'
                  ? '⚔️ Focus'
                  : '☕ Break'}
              </span>
              <span className="font-mono text-xs sm:text-sm font-bold text-[#2D3142] truncate">
                {questConfig.title}
              </span>
              {!isDistractionFree && (
                <span className="hidden xs:inline font-mono text-[10px] sm:text-xs text-[#2D3142]/70 shrink-0">
                  (Phase {currentPhaseIndex + 1}/{questConfig.phases.length})
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                id="quest-zen-mode-btn"
                onClick={() => {
                  playMechanicalClick(soundEnabled);
                  setZenMode(!isDistractionFree);
                }}
                title={isDistractionFree ? 'Exit distraction-free Zen Mode' : 'Enter distraction-free Zen Mode'}
                className={`pixel-btn min-h-[40px] sm:min-h-0 px-2.5 py-1.5 sm:py-1 font-mono text-[11px] font-bold border border-[#2D3142] rounded-xs flex items-center gap-1 shrink-0 ${
                  isDistractionFree
                    ? 'bg-[#7FB685] text-[#2D3142] pixel-shadow-sm'
                    : 'bg-[#EBF3EC] hover:bg-[#CADBFB] text-[#2D3142]'
                }`}
              >
                <Wind className="w-3.5 h-3.5 sm:w-3 sm:h-3 shrink-0" />
                <span>{isDistractionFree ? 'Exit Zen' : 'Zen Mode'}</span>
              </button>
              <div className="font-mono text-[10px] sm:text-xs font-bold text-[#2D3142] flex items-center gap-1 sm:gap-1.5">
                <span
                  className={`w-2 h-2 rounded-full ${
                    isTimerRunning ? 'bg-[#7FB685] animate-ping' : 'bg-[#F4A261]'
                  }`}
                />
                <span className="hidden sm:inline">{isTimerRunning ? 'Active' : 'Paused'}</span>
              </div>
              <button
                type="button"
                onClick={handleAbortQuest}
                className="pixel-btn min-h-[40px] sm:min-h-0 px-2.5 py-1.5 sm:py-1 font-mono text-[11px] font-bold text-[#ba1a1a] hover:bg-[#ffdad6]/50 border border-[#ba1a1a]/40 rounded-xs shrink-0"
              >
                End [×]
              </button>
            </div>
          </div>

          {/* Accidental Click Guard Safeguard Banner */}
          {showAbortConfirm && (
            <div className="p-3 bg-[#FFF1F0] border-2 border-[#BA1A1A] rounded-xs flex flex-col md:flex-row items-center justify-between gap-2.5 pixel-shadow-sm">
              <div className="flex items-center gap-2 text-[#BA1A1A] font-mono text-xs font-bold">
                <span>⚠️ Pausing or ending session early?</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => setShowAbortConfirm(false)}
                  className="pixel-btn min-h-[38px] px-3 py-1.5 bg-[#FAF8F5] border-2 border-[#2D3142] font-mono text-xs font-bold text-[#2D3142] rounded-xs text-center"
                >
                  Keep Focusing
                </button>
                <button
                  type="button"
                  id="interrupt-and-save-btn"
                  onClick={handleInterruptQuest}
                  className="pixel-btn min-h-[38px] px-3 py-1.5 bg-[#F8C390] hover:bg-[#F4A261] border-2 border-[#2D3142] font-mono text-xs font-bold text-[#2D3142] rounded-xs text-center"
                  title="Interrupt sprint, save elapsed progress, and recalculate adaptive schedule"
                >
                  ⏸ Interrupt & Save
                </button>
                <button
                  type="button"
                  onClick={handleAbortQuestConfirmed}
                  className="pixel-btn min-h-[38px] px-3 py-1.5 bg-[#BA1A1A] text-white border-2 border-[#2D3142] font-mono text-xs font-bold rounded-xs text-center"
                >
                  Discard Sprint
                </button>
              </div>
            </div>
          )}

          {/* Phase Flow Indicator (hidden in calm Zen Mode) */}
          {!isDistractionFree && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
              {questConfig.phases.map((p, idx) => {
                const isCurrent = idx === currentPhaseIndex;
                const isDone = idx < currentPhaseIndex;
                return (
                  <div key={p.id || idx} className="flex items-center gap-1.5 shrink-0">
                    <div
                      className={`px-2.5 py-1 border font-mono text-[10px] sm:text-xs font-bold rounded-xs ${
                        isCurrent
                          ? p.type === 'focus'
                            ? 'bg-[#7FB685] border-[#2D3142] text-[#2D3142] pixel-shadow-sm'
                            : 'bg-[#F8C390] border-[#2D3142] text-[#2D3142] pixel-shadow-sm'
                          : isDone
                          ? 'bg-[#E4DFD5] border-transparent text-[#2D3142]/50 line-through'
                          : 'bg-[#FAF8F5] border-[#2D3142]/30 text-[#2D3142]/60'
                      }`}
                    >
                      {isDone ? '✓ ' : ''}
                      {p.minutes}m {p.type === 'focus' ? 'Focus' : 'Break'}
                    </div>
                    {idx < questConfig.phases.length - 1 && (
                      <span className="font-mono text-[#2D3142]/40 text-xs">→</span>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Hero Timer Display: Ticking Digits OR Soft Anxiety-Free Zen Bar */}
          <div className="py-2 flex flex-col items-center justify-center select-none">
            {!zenTimerMode ? (
              /* High-Contrast Digits Mode */
              <div className="font-mono text-6xl sm:text-7xl md:text-8xl font-black tracking-tight text-[#2D3142] filter drop-shadow-[2px_2px_0px_#CADBFB] sm:drop-shadow-[4px_4px_0px_#CADBFB]">
                {timeFormatted}
              </div>
            ) : (
              /* Soft Anxiety-Free Zen Flow Mode */
              <div className="w-full max-w-lg flex flex-col items-center justify-center py-4 px-3 bg-[#EBF3EC] border-2 border-[#2D3142] rounded-xs pixel-inset-soft text-center space-y-2">
                <div className="flex items-center gap-2 font-mono text-sm sm:text-base font-bold text-[#2D3142]">
                  <Wind className="w-4 h-4 text-[#7FB685] animate-pulse" />
                  <span>
                    ~{Math.max(1, Math.ceil(phaseSecondsLeft / 60))} min remaining in {currentPhase.type === 'focus' ? 'Focus Sprint' : 'Recharge Break'}
                  </span>
                </div>
                {/* Fluid pulsing bar */}
                <div className="w-full bg-[#FAF8F5] border-2 border-[#2D3142] p-1 h-5 rounded-xs overflow-hidden">
                  <div
                    className="h-full bg-[#7FB685] transition-all duration-1000 ease-linear rounded-xs"
                    style={{ width: `${Math.round(currentPhaseRatio * 100)}%` }}
                  />
                </div>
                <p className="font-sans text-xs text-[#2D3142]/80 italic">
                  {currentPhase.type === 'focus'
                    ? 'Deep focus flow · Single-tasking with calm clarity'
                    : 'Resting mind · Relax your eyes and breathe deeply'}
                </p>
              </div>
            )}

            {/* Timer Style Switcher (Digits vs Zen Flow) */}
            <div className="flex items-center justify-center gap-1 mt-2.5">
              <div className="inline-flex p-0.5 bg-[#F2EFE9] border border-[#2D3142] rounded-xs">
                <button
                  type="button"
                  id="timer-style-digits-btn"
                  onClick={() => {
                    playMechanicalClick(soundEnabled);
                    setZenTimerMode(false);
                  }}
                  className={`px-3 py-1 font-mono text-[10px] sm:text-xs font-bold rounded-xs transition-colors ${
                    !zenTimerMode
                      ? 'bg-[#7FB685] text-[#2D3142] pixel-shadow-sm'
                      : 'text-[#2D3142]/70 hover:text-[#2D3142]'
                  }`}
                >
                  ⏱ Countdown Digits
                </button>
                <button
                  type="button"
                  id="timer-style-zen-btn"
                  onClick={() => {
                    playMechanicalClick(soundEnabled);
                    setZenTimerMode(true);
                  }}
                  className={`px-3 py-1 font-mono text-[10px] sm:text-xs font-bold rounded-xs transition-colors ${
                    zenTimerMode
                      ? 'bg-[#7FB685] text-[#2D3142] pixel-shadow-sm'
                      : 'text-[#2D3142]/70 hover:text-[#2D3142]'
                  }`}
                >
                  🌊 Zen Flow Bar
                </button>
              </div>
            </div>
          </div>

          {/* Phase Progress Bar & Pet Reaction (tucked away in calm Zen Mode) */}
          {!isDistractionFree && (
            <>
              <div className="space-y-1">
                <div className="flex items-center justify-between font-mono text-[11px] sm:text-xs">
                  <span className="font-bold text-[#2D3142]">
                    {currentPhase.type === 'focus' ? 'Focus Sprint Progress' : 'Break Progress'}
                  </span>
                  <span className="font-bold text-[#2D3142]">
                    {Math.round(currentPhaseRatio * 100)}%
                  </span>
                </div>

                <div className="w-full bg-[#E4DFD5] border-2 border-[#2D3142] p-0.5 sm:p-1 h-4 sm:h-5 flex gap-0.5 sm:gap-1 pixel-inset">
                  {Array.from({ length: totalBlocks }).map((_, idx) => (
                    <div
                      key={idx}
                      className={`flex-1 h-full transition-colors ${
                        idx < filledBlocks
                          ? currentPhase.type === 'focus'
                            ? 'bg-[#7FB685]'
                            : 'bg-[#F4A261]'
                          : 'bg-transparent'
                      }`}
                    />
                  ))}
                </div>
              </div>

              {/* Pet Companion Live Reaction Banner */}
              <div className="p-3 bg-[#F2EFE9] border border-[#2D3142] rounded-xs flex items-center gap-3">
                <div className="w-10 h-10 sm:w-11 sm:h-11 bg-[#FAF8F5] border border-[#2D3142] rounded-md flex items-center justify-center shrink-0 overflow-hidden p-0.5 [&>svg]:w-full [&>svg]:h-full [&>img]:w-full [&>img]:h-full">
                  {renderPetSprite({
                    isFocusActive: isTimerRunning,
                    mood: isTimerRunning ? 'focusing' : 'happy',
                  })}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 font-mono text-[10px] sm:text-[11px] font-bold text-[#2D3142]">
                    <span>🐾 {pet.name}:</span>
                    <span className="text-[9px] px-1 bg-[#7FB685] border border-[#2D3142] rounded-xs">
                      {currentPhase.type === 'focus' ? 'FOCUSED' : 'RELAXED'}
                    </span>
                  </div>
                  <p className="font-sans text-xs text-[#2D3142] font-medium mt-0.5 truncate">
                    &quot;{getPetDialogue()}&quot;
                  </p>
                </div>
              </div>
            </>
          )}

          {/* In-Session Subtasks Checklist (Expanded Touch Targets) */}
          {activeTask && activeTask.subtasks.length > 0 && (
            <div className="p-3 bg-[#F2EFE9] border border-[#2D3142] rounded-xs space-y-2">
              <div className="font-mono text-[11px] font-bold text-[#2D3142]/80 flex items-center justify-between">
                <span>Subtasks ({activeTask.subtasks.filter((s) => s.completed).length}/{activeTask.subtasks.length} done)</span>
                <span className="text-[10px] text-[#2D3142]/60 font-sans">Tap row to check off</span>
              </div>
              <div className="w-full bg-[#E4DFD5] h-1.5 rounded-full overflow-hidden border border-[#2D3142]/30">
                <div
                  className="bg-[#7FB685] h-full transition-all duration-300"
                  style={{
                    width: `${Math.round(
                      (activeTask.subtasks.filter((s) => s.completed).length / activeTask.subtasks.length) * 100
                    )}%`,
                  }}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {activeTask.subtasks.map((sub) => (
                  <button
                    type="button"
                    key={sub.id}
                    onClick={() => {
                      if (!sub.completed) playQuestComplete(soundEnabled);
                      else playMechanicalClick(soundEnabled);
                      onToggleSubtask(activeTask.id, sub.id);
                    }}
                    className={`pixel-btn min-h-[44px] w-full text-left flex items-center gap-2.5 px-3 py-2 border border-[#2D3142] text-xs font-sans rounded-xs transition-colors ${
                      sub.completed ? 'bg-[#E4DFD5]/70 text-[#2D3142]/60' : 'bg-[#FAF8F5] hover:bg-[#CADBFB]'
                    }`}
                  >
                    <span className={`w-5 h-5 rounded-xs border-2 border-[#2D3142] flex items-center justify-center shrink-0 ${
                      sub.completed ? 'bg-[#7FB685] text-[#2D3142]' : 'bg-[#FAF8F5]'
                    }`}>
                      {sub.completed && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </span>
                    <span className={`truncate flex-1 font-medium ${sub.completed ? 'line-through' : ''}`}>
                      {sub.title}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Mechanical Action Dock & Quick Sound Toggles */}
          <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            {/* Audio Toggles */}
            <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                id="active-quest-rain-btn"
                onClick={() => {
                  playMechanicalClick(soundEnabled);
                  onToggleAmbient();
                }}
                className={`pixel-btn min-h-[42px] px-2.5 sm:px-3 py-2 border border-[#2D3142] font-mono text-xs font-bold rounded-xs flex items-center justify-center gap-1.5 ${
                  ambientNoise ? 'bg-[#7FB685] text-[#2D3142]' : 'bg-[#FAF8F5] text-[#2D3142]/70'
                }`}
              >
                <CloudRain className="w-4 h-4 shrink-0" />
                <span>{ambientNoise ? 'Rain: On' : 'Rain: Off'}</span>
              </button>

              <button
                type="button"
                id="active-quest-lofi-btn"
                onClick={() => {
                  playMechanicalClick(soundEnabled);
                  onToggleRetroLofi(!isRetroLofiActive);
                }}
                className={`pixel-btn min-h-[42px] px-2.5 sm:px-3 py-2 border border-[#2D3142] font-mono text-xs font-bold rounded-xs flex items-center justify-center gap-1.5 ${
                  isRetroLofiActive ? 'bg-[#F4A261] text-[#2D3142]' : 'bg-[#FAF8F5] text-[#2D3142]/70'
                }`}
              >
                <Disc className={`w-4 h-4 shrink-0 ${isRetroLofiActive ? 'animate-spin' : ''}`} />
                <span>{isRetroLofiActive ? 'Lo-Fi: On' : 'Lo-Fi: Off'}</span>
              </button>
            </div>

            {/* Primary Action Controls */}
            <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                id="quest-play-pause-btn"
                onClick={handleToggleTimer}
                className={`pixel-btn min-h-[44px] flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-5 py-2.5 border-2 border-[#2D3142] font-mono text-xs sm:text-sm font-bold rounded-xs ${
                  isTimerRunning
                    ? 'bg-[#F8C390] hover:bg-[#F4A261] text-[#2D3142] pixel-shadow-sm'
                    : 'bg-[#7FB685] hover:bg-[#A3CFAB] text-[#2D3142] pixel-shadow'
                }`}
              >
                {isTimerRunning ? (
                  <>
                    <Pause className="w-4 h-4 fill-[#2D3142] shrink-0" />
                    <span>Pause</span>
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4 fill-[#2D3142] shrink-0" />
                    <span>Resume</span>
                  </>
                )}
              </button>

              <button
                type="button"
                id="quest-interrupt-btn"
                onClick={handleInterruptQuest}
                title="Interrupt sprint, log progress so far, and keep remaining work in your schedule"
                className="pixel-btn min-h-[44px] flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2.5 bg-[#FFF1E6] hover:bg-[#F8C390] border-2 border-[#2D3142] font-mono text-xs sm:text-sm font-bold text-[#8E4E14] rounded-xs text-center"
              >
                <Pause className="w-3.5 h-3.5 shrink-0" />
                <span>Interrupt</span>
              </button>

              <button
                type="button"
                id="quest-add-time-btn"
                onClick={handleAddFiveMin}
                className="pixel-btn min-h-[44px] px-2.5 sm:px-3.5 py-2.5 bg-[#FAF8F5] hover:bg-[#F2EFE9] border-2 border-[#2D3142] font-mono text-xs sm:text-sm font-bold text-[#2D3142] rounded-xs text-center"
              >
                <span className="sm:hidden">+5m</span>
                <span className="hidden sm:inline">+5 Min</span>
              </button>

              <button
                type="button"
                id="quest-skip-phase-btn"
                onClick={handleAdvancePhase}
                className="pixel-btn min-h-[44px] px-2 sm:px-4 py-2.5 bg-[#CADBFB] hover:bg-[#B4C5E4] border-2 border-[#2D3142] font-mono text-xs sm:text-sm font-bold text-[#2D3142] rounded-xs text-center flex items-center justify-center gap-1.5"
              >
                {currentPhaseIndex < questConfig.phases.length - 1 ? (
                  <>
                    <FastForward className="w-3.5 h-3.5 text-[#2D3142] shrink-0" />
                    <span className="sm:hidden">Forward</span>
                    <span className="hidden sm:inline">Forward Phase</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#35693F] shrink-0" />
                    <span className="sm:hidden">Finish</span>
                    <span className="hidden sm:inline">Finish Quest</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 4. CLASSIC POMODORO / BOX BREATHING SCREEN (Fallback / Optional)         */}
      {/* ========================================================================= */}
      {activeMode !== 'quest' && (
        <div className="space-y-3">
          {/* Preset Selector */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-2 select-none">
            {(Object.keys(CLASSIC_MODES) as (Exclude<FocusMode, 'quest'>)[]).map((mode) => {
              const preset = CLASSIC_MODES[mode];
              const isSelected = classicPreset === mode;
              return (
                <button
                  key={mode}
                  id={`focus-mode-${mode}`}
                  onClick={() => {
                    playMechanicalClick(soundEnabled);
                    setClassicPreset(mode);
                    setActiveMode(mode);
                    setIsTimerRunning(false);
                    setClassicLoggedMinutes(0);
                    const mins = preset.minutes;
                    setClassicTimeLeft(mins * 60);
                    setClassicTotalSeconds(mins * 60);
                  }}
                  className={`pixel-btn flex items-center justify-between p-2 sm:p-2.5 border-2 border-[#2D3142] text-left transition-all rounded-xs ${
                    isSelected
                      ? 'bg-[#CADBFB] text-[#2D3142] pixel-shadow font-bold'
                      : 'bg-[#F2EFE9] text-[#2D3142]/70 hover:bg-[#FAF8F5] pixel-shadow-sm'
                  }`}
                >
                  <div>
                    <div className="font-mono text-[11px] sm:text-xs uppercase flex items-center gap-1">
                      <span>{isSelected ? '◆' : '◇'}</span>
                      <span>{preset.label}</span>
                    </div>
                    <div className="font-mono text-[10px] sm:text-[11px] text-[#2D3142]/80 mt-0.5">
                      {preset.minutes} MINS
                    </div>
                  </div>
                  <div className="text-[#2D3142]">{preset.icon}</div>
                </button>
              );
            })}
          </div>

          {/* Classic Timer Body */}
          <div className="bg-[#FAF8F5] border-2 border-[#2D3142] p-4 sm:p-8 pixel-shadow-lg relative overflow-hidden">
            <div className="flex items-center justify-between border-b-2 border-[#2D3142]/20 pb-2 mb-4">
              <span className="font-mono text-xs font-bold px-2 py-0.5 bg-[#7FB685] border border-[#2D3142] text-[#2D3142]">
                {CLASSIC_MODES[classicPreset].label}
              </span>
              <div className="font-mono text-xs font-bold text-[#2D3142]">
                {isTimerRunning ? 'RUNNING' : 'STANDBY'}
              </div>
            </div>

            <div className="flex flex-col items-center justify-center my-3 select-none">
              <div className="font-mono text-5xl sm:text-7xl md:text-8xl font-bold tracking-tight text-[#2D3142]">
                {timeFormatted}
              </div>
            </div>

            {/* Controls */}
            <div
              className={`mt-4 grid ${
                isTimerRunning || classicTimeLeft < classicTotalSeconds ? 'grid-cols-2' : 'grid-cols-3'
              } sm:flex items-center justify-center gap-2 select-none w-full`}
            >
              <button
                type="button"
                id="classic-play-pause-btn"
                onClick={handleToggleTimer}
                className={`pixel-btn min-h-[44px] px-3 sm:px-6 py-2.5 border-2 border-[#2D3142] font-mono text-xs sm:text-sm font-bold rounded-xs text-center ${
                  isTimerRunning ? 'bg-[#F8C390]' : 'bg-[#7FB685] pixel-shadow'
                }`}
              >
                <span className="sm:hidden">
                  {isTimerRunning
                    ? 'Pause'
                    : classicTimeLeft < classicTotalSeconds
                    ? 'Resume'
                    : 'Start'}
                </span>
                <span className="hidden sm:inline">
                  {isTimerRunning
                    ? 'Pause Sprint'
                    : classicTimeLeft < classicTotalSeconds
                    ? 'Resume Sprint'
                    : 'Start Sprint'}
                </span>
              </button>

              {(isTimerRunning || classicTimeLeft < classicTotalSeconds) && (
                <button
                  type="button"
                  id="classic-interrupt-btn"
                  onClick={handleInterruptClassic}
                  title="Interrupt sprint and log focus progress so far"
                  className="pixel-btn min-h-[44px] px-3 sm:px-4 py-2.5 bg-[#FFF1E6] hover:bg-[#F8C390] border-2 border-[#2D3142] font-mono text-xs sm:text-sm font-bold text-[#8E4E14] rounded-xs text-center flex items-center justify-center gap-1.5"
                >
                  <Pause className="w-3.5 h-3.5 shrink-0" />
                  <span>Interrupt</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleAddFiveMin}
                className="pixel-btn min-h-[44px] px-2 sm:px-3.5 py-2.5 bg-[#FAF8F5] hover:bg-[#F2EFE9] border-2 border-[#2D3142] font-mono text-xs font-bold rounded-xs text-center"
              >
                <span className="sm:hidden">+5m</span>
                <span className="hidden sm:inline">+5 Min</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  playMechanicalClick(soundEnabled);
                  setIsTimerRunning(false);
                  setClassicLoggedMinutes(0);
                  const mins = CLASSIC_MODES[classicPreset].minutes;
                  setClassicTimeLeft(mins * 60);
                  setClassicTotalSeconds(mins * 60);
                }}
                className="pixel-btn min-h-[44px] px-2 sm:px-3.5 py-2.5 bg-[#F2EFE9] hover:bg-[#E4DFD5] border-2 border-[#2D3142] font-mono text-xs font-bold rounded-xs text-center"
              >
                Reset
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 5. CANONICAL QUEST COMPLETE! CELEBRATION MODAL                           */}
      {/* ========================================================================= */}
      {showVictoryModal && completedQuestSummary && (
        <div className="fixed inset-0 z-50 bg-[#2D3142]/70 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-md max-h-[92vh] overflow-y-auto bg-[#FAF8F5] border-3 border-[#2D3142] pixel-shadow-lg p-4 sm:p-6 relative select-none">
            {/* Close Cross */}
            <button
              onClick={() => setShowVictoryModal(false)}
              className="absolute top-2.5 right-2.5 sm:top-3 sm:right-3 p-1 text-[#2D3142] hover:bg-[#E4DFD5] border border-[#2D3142] rounded-xs"
            >
              <X className="w-4 h-4" />
            </button>

            {/* Retro Trophy Banner */}
            <div className="text-center space-y-1 mb-4">
              <div className="w-12 h-12 mx-auto bg-[#CADBFB] border-2 border-[#2D3142] rounded-full flex items-center justify-center pixel-shadow-sm">
                <Award className="w-6 h-6 text-[#2D3142]" />
              </div>
              <div className="font-mono text-xs font-bold uppercase tracking-wider text-[#7FB685]">
                🎮 FOCUS QUEST
              </div>
              <h2 className="font-mono text-xl sm:text-2xl font-black text-[#2D3142] uppercase tracking-wide">
                QUEST COMPLETE!
              </h2>
              <p className="font-mono text-xs text-[#2D3142]/80 font-bold">
                ━━━━━━━━━━━━━━━━━━━━━━━━━━━━
              </p>
            </div>

            {/* Exactly Specified Rewards Summary Card */}
            <div className="bg-[#EBF3EC] border-2 border-[#2D3142] p-3.5 space-y-2 mb-4 pixel-inset-soft">
              <div className="flex items-center justify-between font-mono text-sm font-bold text-[#2D3142]">
                <span className="flex items-center gap-1.5 text-[#2D3142]">
                  <Sparkles className="w-4 h-4 text-[#F4A261] fill-[#F4A261]" />
                  <span>⭐ +50 XP</span>
                </span>
                <span className="text-[11px] text-[#35693F] bg-[#FAF8F5] px-1.5 py-0.5 border border-[#2D3142] rounded-xs">
                  AWARDED
                </span>
              </div>

              <div className="flex items-center justify-between font-mono text-sm font-bold text-[#2D3142]">
                <span className="flex items-center gap-1.5 text-[#2D3142]">
                  <span>🐾 Pet happiness +10</span>
                </span>
                <span className="text-[11px] text-[#2D3142] bg-[#FAF8F5] px-1.5 py-0.5 border border-[#2D3142] rounded-xs">
                  +2 TREATS HARVESTED
                </span>
              </div>

              <div className="flex items-center justify-between font-mono text-sm font-bold text-[#2D3142]">
                <span className="flex items-center gap-1.5 text-[#2D3142]">
                  <Flame className="w-4 h-4 text-[#BA1A1A] fill-[#F4A261]" />
                  <span>🔥 Streak maintained</span>
                </span>
                <span className="text-[11px] text-[#2D3142] bg-[#FAF8F5] px-1.5 py-0.5 border border-[#2D3142] rounded-xs">
                  {streakInfo.currentStreak} DAYS
                </span>
              </div>
            </div>

            {/* Quest Stats Overview */}
            <div className="bg-[#FAF8F5] border border-[#2D3142] p-3 mb-4 space-y-1 font-mono text-xs text-[#2D3142]">
              <div className="flex justify-between">
                <span className="text-[#2D3142]/70">Quest Title:</span>
                <span className="font-bold truncate max-w-[200px]">{completedQuestSummary.title}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#2D3142]/70">Total Focused:</span>
                <span className="font-bold">{completedQuestSummary.minutes} Minutes</span>
              </div>
              {completedQuestSummary.subtasksTotal > 0 && (
                <div className="flex justify-between">
                  <span className="text-[#2D3142]/70">Subtasks:</span>
                  <span className="font-bold">
                    {completedQuestSummary.subtasksCompleted} / {completedQuestSummary.subtasksTotal} Complete
                  </span>
                </div>
              )}
            </div>

            {/* Action Buttons */}
            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                id="victory-feed-pet-btn"
                onClick={() => {
                  playMechanicalClick(soundEnabled);
                  onFeedBerry();
                }}
                className="flex-1 pixel-btn px-3 py-2 bg-[#F8C390] hover:bg-[#F4A261] border-2 border-[#2D3142] font-mono text-xs font-bold text-[#2D3142] text-center rounded-xs"
              >
                🍓 FEED PET WITH TREAT
              </button>

              <button
                type="button"
                id="victory-continue-btn"
                onClick={() => {
                  playMechanicalClick(soundEnabled);
                  setShowVictoryModal(false);
                  onClearActiveTask();
                }}
                className="flex-1 pixel-btn px-3 py-2 bg-[#7FB685] hover:bg-[#A3CFAB] border-2 border-[#2D3142] font-mono text-xs font-bold text-[#2D3142] text-center rounded-xs"
              >
                ⚔️ ONWARD QUEST
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 6. ZEN MODE: FULL-SCREEN INTERACTIVE PIXEL STUDY ROOM                     */}
      {/* ========================================================================= */}
      <PixelStudyRoom
        isOpen={activeMode === 'quest' && isQuestActive && isDistractionFree}
        onClose={() => setZenMode(false)}
        mode="quest"
        pet={pet}
        soundEnabled={soundEnabled}
        ambientNoise={ambientNoise}
        onToggleAmbient={onToggleAmbient}
        roomTheme={roomTheme}
        onChangeRoomTheme={onChangeRoomTheme}
        activeStation={musicDeck?.activeStation ?? null}
        stations={musicDeck?.stations || []}
        isMusicPlaying={musicDeck?.isPlaying || false}
        onToggleMusic={() => musicControlRef?.current?.togglePlay()}
        onSelectStation={(id) => musicControlRef?.current?.selectStation(id)}
        onStepStation={(dir) => musicControlRef?.current?.stepStation(dir)}
        coverUrl={musicDeck?.coverUrl}
        showVinyl={musicDeck?.showVinyl ?? true}
        onToggleVinyl={() => musicControlRef?.current?.toggleShowVinyl?.()}
        currentTrack={musicDeck?.currentTrack ?? null}
        playlistTracks={musicDeck?.playlistTracks || []}
        isLoadingTracks={musicDeck?.isLoadingTracks ?? false}
        isShuffled={musicDeck?.isShuffled ?? false}
        onToggleShuffle={() => musicControlRef?.current?.toggleShuffle?.()}
        onPlayTrack={(track) => musicControlRef?.current?.playTrack?.(track)}
        onStepTrack={(dir) => musicControlRef?.current?.stepTrack?.(dir)}
        onLoadLink={(url) => musicControlRef?.current?.loadLink?.(url) || { ok: false, error: 'Deck is not ready yet.' }}
        questConfig={questConfig}
        currentPhase={currentPhase}
        currentPhaseIndex={currentPhaseIndex}
        phaseSecondsLeft={phaseSecondsLeft}
        isTimerRunning={isTimerRunning}
        zenTimerMode={zenTimerMode}
        onToggleZenTimerMode={() => setZenTimerMode((prev) => !prev)}
        onToggleTimer={handleToggleTimer}
        onAddFiveMin={handleAddFiveMin}
        onAdvancePhase={handleAdvancePhase}
        onInterruptQuest={handleInterruptQuest}
        zenTimerCompleted={zenTimerCompleted}
        onCompleteAndExitSafely={finishQuestSession}
        onPenalizedExit={handlePenalizedZenExit}
        activeTask={activeTask}
        onToggleSubtask={onToggleSubtask}
      />
    </div>
  );
};
