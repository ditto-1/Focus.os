import React, { useState, useEffect, useRef } from 'react';
import { ConsoleHeader } from './components/ConsoleHeader';
import { NavigationTabs } from './components/NavigationTabs';
import { PixelPet } from './components/PixelPet';
import { FocusScreen } from './components/FocusScreen';
import { WhatShouldIDoNow } from './components/WhatShouldIDoNow';
import { TaskPlanner } from './components/TaskPlanner';
import { RoutinesScreen } from './components/RoutinesScreen';
import { MusicController } from './components/MusicController';
import { CartridgeMemoryScreen } from './components/CartridgeMemoryScreen';
import { AuthScreen } from './components/AuthScreen';
import { StartPage } from './components/StartPage';
import { SettingsModal } from './components/SettingsModal';
import { ScreenTab, TaskItem, RoutineItem, DayActivity, PetState, Subtask, AuthUser, FontSettings, FocusQuestConfig, ArchiveRetention, MilestoneDeadline, MilestoneKind, MusicDeckControlHandle, MusicDeckSnapshot, StudyRoomThemeId } from './types';
import { isValidStudyRoomTheme, loadSavedStudyRoomTheme, saveStudyRoomTheme } from './data/studyRoomThemes';
import {
  INITIAL_TASKS,
  INITIAL_ROUTINES,
  INITIAL_WEEK_ACTIVITY,
  NEW_USER_ROUTINES,
  NEW_USER_WEEK_ACTIVITY,
} from './data/initialData';
import {
  setAmbientWhiteNoise,
  toggleRetroLofi,
  playVictoryFanfare,
  playMechanicalClick,
  playQuestComplete,
} from './utils/audio';
import { loadFontSettings, saveFontSettings, applyFontSettingsToDOM } from './utils/fontSettings';
import { getCurrentPetStage } from './data/petEvolutions';
import { calculateDailyStreak, recordStreakTargetMet, resetStreakStorage } from './utils/streak';
import { ScheduleChangeEvent } from './types';
import { createScheduleEvent } from './utils/adaptiveScheduler';
import { getMilestoneTimestamp, isMilestonePast } from './utils/deadlines';
import { applyZenEarlyExitPenalty, calculateZenPenaltyPreview } from './utils/zenCommitment';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from './lib/firebase';
import { authApi, dataApi, setStoredToken, setStoredUser } from './services/apiClient';


function scopeRoutinesForUser(list: RoutineItem[], userId: string): RoutineItem[] {
  return list.map((r) => ({
    ...r,
    id: r.id.startsWith(`${userId}-`) ? r.id : `${userId}-${r.id}`,
  }));
}

export default function App() {
  // Active Screen Tab
  const [currentTab, setCurrentTab] = useState<ScreenTab>('whatnow');

  // Font & Settings modal state
  const [fontSettings, setFontSettings] = useState<FontSettings>(() => loadFontSettings());
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<'fonts' | 'pet' | 'rewards' | 'sound' | 'archive'>('fonts');
  const [isQuestZenMode, setIsQuestZenMode] = useState<boolean>(false);
  const [musicDeckSnapshot, setMusicDeckSnapshot] = useState<MusicDeckSnapshot | null>(null);
  const musicControlRef = useRef<MusicDeckControlHandle | null>(null);
  const [archiveRetention, setArchiveRetention] = useState<ArchiveRetention>(() => {
    const saved = localStorage.getItem('cozy_pixel_archive_retention');
    return saved === 'month' ? 'month' : 'week';
  });
  const [studyRoomTheme, setStudyRoomTheme] = useState<StudyRoomThemeId>(() => loadSavedStudyRoomTheme());
  const [evolutionToast, setEvolutionToast] = useState<{
    title: string;
    petName: string;
    species: string;
    level: number;
  } | null>(null);
  const [streakToast, setStreakToast] = useState<{
    streak: number;
    minutes: number;
    target: number;
  } | null>(null);

  // Start Page & Authenticated User Portal state
  const [hasEnteredApp, setHasEnteredApp] = useState<boolean>(false);
  const [initialAuthMode, setInitialAuthMode] = useState<'login' | 'signup'>('login');
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [isAuthReady, setIsAuthReady] = useState<boolean>(false);

  const [logoutNotice, setLogoutNotice] = useState<string | null>(null);
  const [breakdownError, setBreakdownError] = useState<string | null>(null);
  const isCloudHydratedRef = useRef<boolean>(false);
  const skipNextTaskSyncRef = useRef<boolean>(false);
  const skipNextRoutineSyncRef = useRef<boolean>(false);
  const skipNextCompanionSyncRef = useRef<boolean>(false);
  const activeLoginUserIdRef = useRef<string | null>(null);

  const hydrateUserWorkspace = async (user: AuthUser) => {
    activeLoginUserIdRef.current = user.id;
    isCloudHydratedRef.current = false;
    setCurrentUser(user);

    const [dbTasks, dbRoutines, dbState] = await Promise.all([
      dataApi.fetchTasks(),
      dataApi.fetchRoutines(),
      dataApi.fetchCompanionState(),
    ]);

    if (activeLoginUserIdRef.current !== user.id) return;

    if (dbTasks !== null) {
      skipNextTaskSyncRef.current = true;
      setTasks(dbTasks);
      setActiveFocusTask(dbTasks.find((t) => !t.completed) || null);
    }

    if (dbRoutines && dbRoutines.length > 0) {
      skipNextRoutineSyncRef.current = true;
      setRoutines(dbRoutines);
    } else if (dbRoutines !== null) {
      const baseRoutines = scopeRoutinesForUser(NEW_USER_ROUTINES, user.id);
      skipNextRoutineSyncRef.current = true;
      setRoutines(baseRoutines);
      await dataApi.syncRoutines(baseRoutines);
    }

    if (dbState) {
      skipNextCompanionSyncRef.current = true;
      if (dbState.availableMinutes !== undefined) setAvailableMinutes(dbState.availableMinutes);
      if (dbState.pet) setPet(dbState.pet);
      if (dbState.activityLog) setActivityLog(dbState.activityLog);
      if (dbState.scratchpad !== undefined) setScratchpad(dbState.scratchpad);
      if (dbState.archiveRetention) setArchiveRetention(dbState.archiveRetention);
      if (dbState.studyRoomTheme && isValidStudyRoomTheme(dbState.studyRoomTheme)) {
        setStudyRoomTheme(dbState.studyRoomTheme);
      }
      setMilestoneDeadlines(Array.isArray(dbState.milestoneDeadlines) ? dbState.milestoneDeadlines : []);
    } else {
      resetStreakStorage(user.id);
      const freshPet: PetState = {
        id: 'sprout',
        name: 'Sprout',
        level: 0,
        exp: 0,
        maxExp: 30,
        mood: 'sleeping',
        berriesAvailable: 0,
        berriesFed: 0,
        totalWorkExpEarned: 0,
      };
      const baseNote = `• Welcome to focus.os, ${user.name}!\n• Academic focus: ${user.studyMajor || 'Your studies'}\n• Daily Target: ${user.dailyGoalMinutes || 30} minutes\n• Fresh Level 0 Cartridge initialized with daily routines as your base. Add a task in Planner when ready!`;

      skipNextCompanionSyncRef.current = true;
      setPet(freshPet);
      setActivityLog(NEW_USER_WEEK_ACTIVITY);
      setArchiveRetention('week');
      setStudyRoomTheme('cozy_loft');
      setMilestoneDeadlines([]);
      setScratchpad(baseNote);
      localStorage.removeItem('cozy_pixel_milestones_v1');

      await dataApi.saveCompanionState({
        availableMinutes: 30,
        pet: freshPet,
        activityLog: NEW_USER_WEEK_ACTIVITY,
        scratchpad: baseNote,
        archiveRetention: 'week',
        studyRoomTheme: 'cozy_loft',
        milestoneDeadlines: [],
      });
    }

    isCloudHydratedRef.current = true;
  };

  // Restore active session (Firebase Google ID token or HttpOnly password session cookie) on initialization
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      try {
        if (firebaseUser) {
          const idToken = await firebaseUser.getIdToken();
          setStoredToken(idToken);
        }

        const { ok, user } = await authApi.verifySession();
        if (ok && user) {
          if (activeLoginUserIdRef.current !== user.id) {
            await hydrateUserWorkspace(user);
          }
        } else {
          activeLoginUserIdRef.current = null;
          isCloudHydratedRef.current = false;
          setStoredToken(null);
          setStoredUser(null);
          setCurrentUser(null);
        }
      } catch {
        activeLoginUserIdRef.current = null;
        isCloudHydratedRef.current = false;
        setStoredToken(null);
        setCurrentUser(null);
      } finally {
        setIsAuthReady(true);
      }
    });

    return () => unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Audio settings
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    const saved = localStorage.getItem('cozy_pixel_sound');
    return saved !== null ? JSON.parse(saved) : true;
  });

  const [ambientNoise, setAmbientNoise] = useState<boolean>(false);
  const [isRetroLofiActive, setIsRetroLofiActive] = useState<boolean>(false);
  const [isMusicPlaying, setIsMusicPlaying] = useState<boolean>(false);

  // Tasks & Responsibilities (Adaptive Task Matrix)
  const [tasks, setTasks] = useState<TaskItem[]>(() => {
    const saved = localStorage.getItem('cozy_pixel_tasks_v2');
    return saved ? JSON.parse(saved) : INITIAL_TASKS;
  });

  // Available Time Window (Adaptive Scheduling)
  const [availableMinutes, setAvailableMinutes] = useState<number>(() => {
    const saved = localStorage.getItem('cozy_pixel_available_mins');
    return saved ? JSON.parse(saved) : 30;
  });

  // Last Schedule Disruption Event for explainable rescheduling
  const [lastScheduleEvent, setLastScheduleEvent] = useState<ScheduleChangeEvent | null>(() =>
    createScheduleEvent('initial', 'Schedule initialized based on current priority and duration')
  );

  // Recurring Daily Routines
  const [routines, setRoutines] = useState<RoutineItem[]>(() => {
    const saved = localStorage.getItem('cozy_pixel_routines_v2');
    return saved ? JSON.parse(saved) : INITIAL_ROUTINES;
  });

  // Currently focused task
  const [activeFocusTask, setActiveFocusTask] = useState<TaskItem | null>(() => {
    const saved = localStorage.getItem('cozy_pixel_active_task');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed && !parsed.completed) return parsed;
      } catch {
        // Fallback below
      }
    }
    return INITIAL_TASKS.find((t) => !t.completed) || null;
  });

  // AI Breakdown loading state
  const [isBreakingDownId, setIsBreakingDownId] = useState<string | null>(null);

  // Focus timer running state
  const [isTimerRunning, setIsTimerRunning] = useState<boolean>(false);

  // 7-day activity log
  const [activityLog, setActivityLog] = useState<DayActivity[]>(() => {
    const saved = localStorage.getItem('cozy_pixel_activity_v2');
    return saved ? JSON.parse(saved) : INITIAL_WEEK_ACTIVITY;
  });

  // Pet state with migration for species, evolutions, and work-to-feed inventory
  const [pet, setPet] = useState<PetState>(() => {
    const saved = localStorage.getItem('cozy_pixel_pet_v2');
    if (saved) {
      try {
        const p = JSON.parse(saved);
        return {
          id: p.id || 'sprout',
          name: p.name || 'Sprout',
          level: typeof p.level === 'number' ? p.level : 2,
          exp: typeof p.exp === 'number' ? p.exp : 30,
          maxExp: p.maxExp || 100,
          mood: p.mood || 'happy',
          berriesAvailable: typeof p.berriesAvailable === 'number' ? p.berriesAvailable : Math.max(1, p.berriesFed || 2),
          berriesFed: p.berriesFed || 0,
          totalWorkExpEarned: p.totalWorkExpEarned || 0,
        };
      } catch {
        // Fallback below
      }
    }
    return {
      id: 'sprout',
      name: 'Sprout',
      level: 2,
      exp: 40,
      maxExp: 100,
      mood: 'happy',
      berriesAvailable: 2,
      berriesFed: 3,
      totalWorkExpEarned: 50,
    };
  });

  // Scratchpad
  const [scratchpad, setScratchpad] = useState<string>(() => {
    return (
      localStorage.getItem('cozy_pixel_scratchpad_v2') ||
      '• Remember to take gentle breaths.\n• You do not have to finish everything right now.\n• One small micro-step creates momentum.'
    );
  });

  // Fixed Academic / Milestone Deadlines (Exams, Lab Evals, Quizzes, Demos)
  const [milestoneDeadlines, setMilestoneDeadlines] = useState<MilestoneDeadline[]>(() => {
    try {
      const saved = localStorage.getItem('cozy_pixel_milestones_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore malformed cached milestones
    }
    return [];
  });

  // Apply and persist typography font settings
  useEffect(() => {
    applyFontSettingsToDOM(fontSettings);
    saveFontSettings(fontSettings);
  }, [fontSettings]);

  // Persistence to localStorage
  useEffect(() => {
    localStorage.setItem('cozy_pixel_sound', JSON.stringify(soundEnabled));
  }, [soundEnabled]);

  useEffect(() => {
    localStorage.setItem('cozy_pixel_tasks_v2', JSON.stringify(tasks));
  }, [tasks]);

  useEffect(() => {
    localStorage.setItem('cozy_pixel_routines_v2', JSON.stringify(routines));
  }, [routines]);

  useEffect(() => {
    localStorage.setItem('cozy_pixel_active_task', JSON.stringify(activeFocusTask));
  }, [activeFocusTask]);

  useEffect(() => {
    localStorage.setItem('cozy_pixel_activity_v2', JSON.stringify(activityLog));
  }, [activityLog]);

  useEffect(() => {
    localStorage.setItem('cozy_pixel_pet_v2', JSON.stringify(pet));
  }, [pet]);

  useEffect(() => {
    localStorage.setItem('cozy_pixel_scratchpad_v2', scratchpad);
  }, [scratchpad]);

  useEffect(() => {
    localStorage.setItem('cozy_pixel_available_mins', JSON.stringify(availableMinutes));
  }, [availableMinutes]);

  useEffect(() => {
    localStorage.setItem('cozy_pixel_archive_retention', archiveRetention);
  }, [archiveRetention]);

  useEffect(() => {
    saveStudyRoomTheme(studyRoomTheme);
  }, [studyRoomTheme]);

  useEffect(() => {
    localStorage.setItem('cozy_pixel_milestones_v1', JSON.stringify(milestoneDeadlines));
  }, [milestoneDeadlines]);

  // Automatically archive exams, lab evals & quizzes once their scheduled date & time passes
  useEffect(() => {
    const sweepPastMilestones = () => {
      const nowMs = Date.now();
      setMilestoneDeadlines((prev) => {
        let changed = false;
        const next = prev.map((m) => {
          if (!m.archivedAt && isMilestonePast(m, nowMs)) {
            changed = true;
            return { ...m, archivedAt: getMilestoneTimestamp(m) };
          }
          return m;
        });
        return changed ? next : prev;
      });
    };

    sweepPastMilestones();
    const timer = window.setInterval(sweepPastMilestones, 15000);
    window.addEventListener('focus', sweepPastMilestones);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', sweepPastMilestones);
    };
  }, [milestoneDeadlines.length]);

  // Synchronize tasks to persistent database whenever changed while logged in
  useEffect(() => {
    if (currentUser && isCloudHydratedRef.current) {
      if (skipNextTaskSyncRef.current) {
        skipNextTaskSyncRef.current = false;
        return;
      }
      dataApi.syncTasks(tasks);
    }
  }, [tasks, currentUser]);

  // Synchronize routines to persistent database
  useEffect(() => {
    if (currentUser && isCloudHydratedRef.current) {
      if (skipNextRoutineSyncRef.current) {
        skipNextRoutineSyncRef.current = false;
        return;
      }
      dataApi.syncRoutines(routines);
    }
  }, [routines, currentUser]);

  // Synchronize companion data to persistent database
  useEffect(() => {
    if (currentUser && isCloudHydratedRef.current) {
      if (skipNextCompanionSyncRef.current) {
        skipNextCompanionSyncRef.current = false;
        return;
      }
      dataApi.saveCompanionState({
        availableMinutes,
        pet,
        activityLog,
        scratchpad,
        archiveRetention,
        studyRoomTheme,
        milestoneDeadlines,
      });
    }
  }, [availableMinutes, pet, activityLog, scratchpad, archiveRetention, studyRoomTheme, milestoneDeadlines, currentUser]);

  // Ambient rain noise handler
  const handleToggleAmbient = () => {
    const next = !ambientNoise;
    setAmbientNoise(next);
    setAmbientWhiteNoise(next);
  };

  // 8-bit lofi audio handler
  const handleToggleRetroLofi = (active: boolean) => {
    setIsRetroLofiActive(active);
    toggleRetroLofi(active);
  };

  // Complete a focus session (timer finished) -> Rewards work XP & Harvests treats into bag!
  const handleSessionComplete = (minutes: number) => {
    const treatsEarned = minutes >= 20 ? 2 : 1;
    const workXp = minutes * 2;

    setPet((prev) => {
      const expGain = workXp;
      const newExp = prev.exp + expGain;
      const nextLevel = newExp >= prev.maxExp ? prev.level + 1 : prev.level;
      const evolved = nextLevel > prev.level;

      if (evolved) {
        playVictoryFanfare(soundEnabled);
        const stage = getCurrentPetStage(prev.id, nextLevel);
        setEvolutionToast({
          title: stage.title,
          petName: prev.name,
          species: prev.id,
          level: nextLevel,
        });
        setTimeout(() => setEvolutionToast(null), 4500);
      }

      return {
        ...prev,
        level: nextLevel,
        exp: newExp >= prev.maxExp ? newExp - prev.maxExp : newExp,
        maxExp: evolved ? Math.round(prev.maxExp * 1.35) : prev.maxExp,
        mood: 'celebrating',
        berriesAvailable: prev.berriesAvailable + treatsEarned,
        totalWorkExpEarned: (prev.totalWorkExpEarned || 0) + workXp,
      };
    });

    // Update today's activity log and track daily focus target
    const dailyTarget = currentUser?.dailyGoalMinutes || 30;
    setActivityLog((prev) => {
      const copy = [...prev];
      const todayIdx = copy.length - 1;
      if (todayIdx >= 0) {
        const today = copy[todayIdx];
        const prevMins = today.minutesFocused;
        const newMins = prevMins + minutes;
        copy[todayIdx] = {
          ...today,
          minutesFocused: newMins,
          level: newMins >= 60 ? 3 : newMins >= 30 ? 2 : 1,
        };

        // If today just met or exceeded the daily focus target:
        if (prevMins < dailyTarget && newMins >= dailyTarget) {
          playVictoryFanfare(soundEnabled);
          const computed = calculateDailyStreak(copy, dailyTarget, currentUser?.id);
          recordStreakTargetMet(computed.currentStreak, currentUser?.id);
          setStreakToast({
            streak: computed.currentStreak,
            minutes: newMins,
            target: dailyTarget,
          });
          setTimeout(() => setStreakToast(null), 5000);
        }
      }
      return copy;
    });
  };

  // Complete a Focus Quest session -> Awards +50 XP, +10 Happiness (+2 treats), and Maintains Streak!
  const handleQuestComplete = (questConfig: FocusQuestConfig, minutes: number, taskId?: string) => {
    const xpReward = questConfig.xpReward || 50;
    const treatsEarned = 2; // +10 Pet Happiness gives +2 treats harvested into bag!

    setPet((prev) => {
      const newExp = prev.exp + xpReward;
      const nextLevel = newExp >= prev.maxExp ? prev.level + 1 : prev.level;
      const evolved = nextLevel > prev.level;

      if (evolved) {
        playVictoryFanfare(soundEnabled);
        const stage = getCurrentPetStage(prev.id, nextLevel);
        setEvolutionToast({
          title: stage.title,
          petName: prev.name,
          species: prev.id,
          level: nextLevel,
        });
        setTimeout(() => setEvolutionToast(null), 4500);
      }

      return {
        ...prev,
        level: nextLevel,
        exp: newExp >= prev.maxExp ? newExp - prev.maxExp : newExp,
        maxExp: evolved ? Math.round(prev.maxExp * 1.35) : prev.maxExp,
        mood: 'celebrating',
        berriesAvailable: prev.berriesAvailable + treatsEarned,
        totalWorkExpEarned: (prev.totalWorkExpEarned || 0) + xpReward,
      };
    });

    // Update today's activity log and maintain streak
    const dailyTarget = currentUser?.dailyGoalMinutes || 30;
    setActivityLog((prev) => {
      const copy = [...prev];
      const todayIdx = copy.length - 1;
      if (todayIdx >= 0) {
        const today = copy[todayIdx];
        const prevMins = today.minutesFocused;
        const newMins = prevMins + minutes;
        copy[todayIdx] = {
          ...today,
          minutesFocused: newMins,
          questsCompleted: (today.questsCompleted || 0) + 1,
          level: newMins >= 60 ? 3 : newMins >= 30 ? 2 : 1,
        };

        const computed = calculateDailyStreak(copy, dailyTarget, currentUser?.id);
        recordStreakTargetMet(computed.currentStreak, currentUser?.id);

        if (prevMins < dailyTarget && newMins >= dailyTarget) {
          playVictoryFanfare(soundEnabled);
          setStreakToast({
            streak: computed.currentStreak,
            minutes: newMins,
            target: dailyTarget,
          });
          setTimeout(() => setStreakToast(null), 5000);
        }
      }
      return copy;
    });

    // Mark task completed if specified
    if (taskId) {
      const finishedAt = Date.now();
      setTasks((prev) =>
        prev.map((t) => {
          if (t.id === taskId) {
            return {
              ...t,
              completed: true,
              completedAt: finishedAt,
              status: 'completed',
              remainingMinutes: 0,
              actualMinutesSpent: (t.actualMinutesSpent || 0) + minutes,
              subtasks: t.subtasks.map((s) => ({ ...s, completed: true })),
            };
          }
          return t;
        })
      );
      // Once a task is finished - ITS DONE! Clear from active focus quest
      setActiveFocusTask((prev) => (prev?.id === taskId ? null : prev));
    }
  };

  // Start focus on a selected task (always use freshest task data)
  const handleStartFocusOnTask = (task: TaskItem) => {
    const freshTask = tasks.find((t) => t.id === task.id) || task;
    setActiveFocusTask(freshTask);
    setCurrentTab('focus');
  };

  // Update Available Window & Trigger Rescheduling
  const handleUpdateAvailableMinutes = (minutes: number) => {
    const prev = availableMinutes;
    setAvailableMinutes(minutes);
    setLastScheduleEvent(
      createScheduleEvent('time_changed', `Available time window changed from ${prev}m to ${minutes}m`, {
        previousMinutes: prev,
        newMinutes: minutes,
      })
    );
  };

  // Postpone task -> Demotes task and recalculates next best recommendation
  const handlePostponeTask = (taskId: string) => {
    const target = tasks.find((t) => t.id === taskId);
    if (!target) return;
    const nextCount = (target.postponeCount || 0) + 1;

    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId
          ? {
              ...t,
              status: 'postponed',
              postponeCount: nextCount,
              lastPostponedAt: Date.now(),
            }
          : t
      )
    );

    setActiveFocusTask((prev) =>
      prev && prev.id === taskId
        ? {
            ...prev,
            status: 'postponed',
            postponeCount: nextCount,
            lastPostponedAt: Date.now(),
          }
        : prev
    );

    setLastScheduleEvent(
      createScheduleEvent(
        'task_postponed',
        `"${target.title}" was postponed (${nextCount}x); schedule recalculated`,
        { taskId, taskTitle: target.title }
      )
    );
  };

  // Record partial focused minutes (used by interrupted sprints so daily streak, log, and pet stay consistent)
  const recordFocusedMinutes = (minutes: number) => {
    if (minutes <= 0) return;

    const expGain = Math.max(1, minutes * 2);
    setPet((prev) => {
      const newExp = prev.exp + expGain;
      const nextLevel = newExp >= prev.maxExp ? prev.level + 1 : prev.level;
      const evolved = nextLevel > prev.level;

      if (evolved) {
        playVictoryFanfare(soundEnabled);
        const stage = getCurrentPetStage(prev.id, nextLevel);
        setEvolutionToast({
          title: stage.title,
          petName: prev.name,
          species: prev.id,
          level: nextLevel,
        });
        setTimeout(() => setEvolutionToast(null), 4500);
      }

      return {
        ...prev,
        level: nextLevel,
        exp: newExp >= prev.maxExp ? newExp - prev.maxExp : newExp,
        maxExp: evolved ? Math.round(prev.maxExp * 1.35) : prev.maxExp,
        totalWorkExpEarned: (prev.totalWorkExpEarned || 0) + expGain,
      };
    });

    const dailyTarget = currentUser?.dailyGoalMinutes || 30;
    setActivityLog((prev) => {
      const copy = [...prev];
      const todayIdx = copy.length - 1;
      if (todayIdx >= 0) {
        const today = copy[todayIdx];
        const prevMins = today.minutesFocused;
        const newMins = prevMins + minutes;
        copy[todayIdx] = {
          ...today,
          minutesFocused: newMins,
          level: newMins >= 60 ? 3 : newMins >= 30 ? 2 : 1,
        };

        if (prevMins < dailyTarget && newMins >= dailyTarget) {
          playVictoryFanfare(soundEnabled);
          const computed = calculateDailyStreak(copy, dailyTarget, currentUser?.id);
          recordStreakTargetMet(computed.currentStreak, currentUser?.id);
          setStreakToast({
            streak: computed.currentStreak,
            minutes: newMins,
            target: dailyTarget,
          });
          setTimeout(() => setStreakToast(null), 5000);
        }
      }
      return copy;
    });
  };

  // Interrupt task -> Preserves remaining work, logs elapsed focus progress, and makes task eligible for recommendations
  const handleInterruptTask = (taskId: string, elapsedMinutes?: number, remainingMinutes?: number) => {
    const target = tasks.find((t) => t.id === taskId);
    if (!target) return;
    const elapsed = Math.max(0, elapsedMinutes || 0);
    const estimated = target.estimatedMinutes || 25;
    const currentRemaining = target.remainingMinutes ?? estimated;
    const finalRemaining =
      remainingMinutes !== undefined
        ? Math.max(1, remainingMinutes)
        : Math.max(1, currentRemaining - elapsed);
    const interruptedTime = Date.now();

    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId
          ? {
              ...t,
              status: 'interrupted',
              remainingMinutes: finalRemaining,
              interruptedAt: interruptedTime,
              actualMinutesSpent: (t.actualMinutesSpent || 0) + elapsed,
              lastInterruptionElapsed: elapsed,
            }
          : t
      )
    );

    setActiveFocusTask((prev) =>
      prev && prev.id === taskId
        ? {
            ...prev,
            status: 'interrupted',
            remainingMinutes: finalRemaining,
            interruptedAt: interruptedTime,
            actualMinutesSpent: (prev.actualMinutesSpent || 0) + elapsed,
            lastInterruptionElapsed: elapsed,
          }
        : prev
    );

    if (elapsed > 0) {
      recordFocusedMinutes(elapsed);
    }

    setLastScheduleEvent(
      createScheduleEvent(
        'task_interrupted',
        elapsed > 0
          ? `"${target.title}" interrupted after ${elapsed}m; ~${finalRemaining}m left`
          : `"${target.title}" interrupted; ~${finalRemaining}m work preserved`,
        { taskId, taskTitle: target.title, newMinutes: finalRemaining }
      )
    );
  };

  // Toggle task complete -> Rewards work XP & Harvests 1 Treat into bag!
  const handleToggleTask = (id: string) => {
    setTasks((prev) =>
      prev.map((t) => {
        if (t.id === id) {
          const nextCompleted = !t.completed;
          if (nextCompleted) {
            playQuestComplete(soundEnabled);
            const workXp = t.staminaPoints * 25;

            setPet((p) => {
              const expGain = 15;
              const newExp = p.exp + expGain;
              const nextLevel = newExp >= p.maxExp ? p.level + 1 : p.level;
              const evolved = nextLevel > prevLevel(p, nextLevel);

              if (evolved) {
                playVictoryFanfare(soundEnabled);
                const stage = getCurrentPetStage(p.id, nextLevel);
                setEvolutionToast({
                  title: stage.title,
                  petName: p.name,
                  species: p.id,
                  level: nextLevel,
                });
                setTimeout(() => setEvolutionToast(null), 4500);
              }

              return {
                ...p,
                exp: newExp >= p.maxExp ? newExp - p.maxExp : newExp,
                level: nextLevel,
                maxExp: evolved ? Math.round(p.maxExp * 1.35) : p.maxExp,
                berriesAvailable: p.berriesAvailable + 1, // Harvest 1 treat from finished work!
                totalWorkExpEarned: (p.totalWorkExpEarned || 0) + workXp,
              };
            });

            // Increment activity log
            setActivityLog((act) => {
              const copy = [...act];
              const todayIdx = copy.length - 1;
              if (todayIdx >= 0) {
                copy[todayIdx] = {
                  ...copy[todayIdx],
                  questsCompleted: copy[todayIdx].questsCompleted + 1,
                };
              }
              return copy;
            });

            // Trigger Adaptive Rescheduling recalculation for task completion
            setLastScheduleEvent(
              createScheduleEvent('task_completed', `Completed "${t.title}"; next priority scheduled`, {
                taskId: t.id,
                taskTitle: t.title,
              })
            );
          } else {
            // Re-opened task
            setLastScheduleEvent(
              createScheduleEvent('task_uncompleted', `Re-opened "${t.title}" in schedule`, {
                taskId: t.id,
                taskTitle: t.title,
              })
            );
          }
          const updatedSubtasks = nextCompleted
            ? t.subtasks.map((st) => ({ ...st, completed: true }))
            : t.subtasks;
          return {
            ...t,
            completed: nextCompleted,
            completedAt: nextCompleted ? Date.now() : undefined,
            status: nextCompleted ? 'completed' : 'pending',
            remainingMinutes: nextCompleted
              ? 0
              : t.remainingMinutes && t.remainingMinutes > 0
              ? t.remainingMinutes
              : t.estimatedMinutes,
            subtasks: updatedSubtasks,
          };
        }
        return t;
      })
    );

    setActiveFocusTask((prev) => {
      if (prev && prev.id === id) {
        const nextCompleted = !prev.completed;
        if (nextCompleted) {
          // Once a task is finished - ITS DONE! Clear from active focus quest
          return null;
        }
        return {
          ...prev,
          completed: false,
          status: 'pending',
        };
      }
      return prev;
    });
  };

  // Helper for evolution check
  function prevLevel(p: PetState, nextLevel: number) {
    return p.level;
  }

  // Toggle subtask complete / incomplete
  const handleToggleSubtask = (taskId: string, subtaskId: string) => {
    let updatedParentTask: TaskItem | null = null;

    setTasks((prev) =>
      prev.map((t) => {
        if (t.id === taskId) {
          const updatedSubtasks = t.subtasks.map((st) => {
            if (st.id === subtaskId) {
              const nextDone = !st.completed;
              if (nextDone) {
                // Reward pet exp for finishing an actionable micro-step
                setPet((p) => ({
                  ...p,
                  exp: p.exp + 5,
                  totalWorkExpEarned: (p.totalWorkExpEarned || 0) + 10,
                }));
              }
              return { ...st, completed: nextDone };
            }
            return st;
          });

          const allDone = updatedSubtasks.length > 0 && updatedSubtasks.every((st) => st.completed);
          if (allDone && !t.completed) {
            playQuestComplete(soundEnabled);
            setPet((p) => ({
              ...p,
              berriesAvailable: p.berriesAvailable + 1,
              exp: p.exp + 15,
            }));
          }

          const updated: TaskItem = {
            ...t,
            subtasks: updatedSubtasks,
          };
          updatedParentTask = updated;
          return updated;
        }
        return t;
      })
    );

    // Keep activeFocusTask synchronized so FocusScreen reflects subtask tick/untick immediately!
    setActiveFocusTask((prev) => {
      if (prev && prev.id === taskId) {
        if (updatedParentTask) return updatedParentTask;
        const updatedSubtasks = prev.subtasks.map((st) =>
          st.id === subtaskId ? { ...st, completed: !st.completed } : st
        );
        return {
          ...prev,
          subtasks: updatedSubtasks,
        };
      }
      return prev;
    });
  };

  // Add a manual subtask to a task
  const handleAddSubtask = (taskId: string, title: string, estimatedMinutes = 10) => {
    if (!title.trim()) return;
    const newSub: Subtask = {
      id: `sub-${Date.now()}-${Math.random().toString(36).substring(7)}`,
      title: title.trim(),
      estimatedMinutes: Math.max(1, estimatedMinutes),
      staminaPoints: 1,
      completed: false,
    };

    setTasks((prev) =>
      prev.map((t) => {
        if (t.id === taskId) {
          const updatedSubtasks = [...t.subtasks, newSub];
          return {
            ...t,
            subtasks: updatedSubtasks,
            completed: false,
            status: t.status === 'completed' ? 'pending' : t.status,
          };
        }
        return t;
      })
    );

    setActiveFocusTask((prev) => {
      if (prev && prev.id === taskId) {
        return {
          ...prev,
          subtasks: [...prev.subtasks, newSub],
          completed: false,
          status: prev.status === 'completed' ? 'pending' : prev.status,
        };
      }
      return prev;
    });
  };

  // Delete a subtask from a task
  const handleDeleteSubtask = (taskId: string, subtaskId: string) => {
    setTasks((prev) =>
      prev.map((t) => {
        if (t.id === taskId) {
          const updatedSubtasks = t.subtasks.filter((st) => st.id !== subtaskId);
          const allDone = updatedSubtasks.length > 0 && updatedSubtasks.every((st) => st.completed);
          return {
            ...t,
            subtasks: updatedSubtasks,
            completed: allDone ? true : (updatedSubtasks.length === 0 ? t.completed : false),
            status: allDone ? 'completed' : (updatedSubtasks.length === 0 ? t.status : 'pending'),
          };
        }
        return t;
      })
    );

    setActiveFocusTask((prev) => {
      if (prev && prev.id === taskId) {
        const updatedSubtasks = prev.subtasks.filter((st) => st.id !== subtaskId);
        const allDone = updatedSubtasks.length > 0 && updatedSubtasks.every((st) => st.completed);
        return {
          ...prev,
          subtasks: updatedSubtasks,
          completed: allDone ? true : (updatedSubtasks.length === 0 ? prev.completed : false),
          status: allDone ? 'completed' : (updatedSubtasks.length === 0 ? prev.status : 'pending'),
        };
      }
      return prev;
    });
  };

  // Add new task (with optional initial subtasks)
  const handleAddTask = (
    title: string,
    priority: 'urgent' | 'high' | 'normal' | 'low',
    deadline: string,
    estimatedMinutes: number,
    staminaPoints: 1 | 2 | 3,
    category: 'academic' | 'project' | 'life' | 'wellness',
    initialSubtasks?: { title: string; estimatedMinutes?: number; staminaPoints?: 1 | 2 | 3 }[]
  ) => {
    const taskId = `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const builtSubtasks: Subtask[] = Array.isArray(initialSubtasks)
      ? initialSubtasks
          .filter((s) => s && typeof s.title === 'string' && s.title.trim())
          .map((s, idx) => ({
            id: `sub-${taskId}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
            title: s.title.trim(),
            estimatedMinutes: Math.max(2, Math.min(60, Math.round(Number(s.estimatedMinutes) || 10))),
            staminaPoints: (s.staminaPoints || 1) as 1 | 2 | 3,
            completed: false,
          }))
      : [];

    const newTask: TaskItem = {
      id: taskId,
      title,
      priority,
      deadline,
      estimatedMinutes,
      remainingMinutes: estimatedMinutes,
      staminaPoints,
      completed: false,
      category,
      subtasks: builtSubtasks,
      createdAt: Date.now(),
      status: 'pending',
      postponeCount: 0,
    };
    setTasks((prev) => [newTask, ...prev]);

    setLastScheduleEvent(
      createScheduleEvent('task_added', `New task added: "${title}"`, {
        taskId: newTask.id,
        taskTitle: title,
      })
    );
  };

  // Restore a completed/archived task back to active schedule
  const handleRestoreTask = (taskId: string) => {
    const target = tasks.find((t) => t.id === taskId);
    if (!target) return;
    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId
          ? {
              ...t,
              completed: false,
              completedAt: undefined,
              status: 'pending',
              remainingMinutes: t.estimatedMinutes,
            }
          : t
      )
    );
    setLastScheduleEvent(
      createScheduleEvent('task_uncompleted', `Restored "${target.title}" from archive`, {
        taskId,
        taskTitle: target.title,
      })
    );
  };

  // Delete task
  const handleDeleteTask = (id: string) => {
    setTasks((prev) => prev.filter((t) => t.id !== id));
    if (activeFocusTask?.id === id) {
      setActiveFocusTask(null);
    }
    setLastScheduleEvent(
      createScheduleEvent('task_deleted', 'Task removed from schedule', {
        taskId: id,
      })
    );
  };

  // AI Custom Plan & Breakdown (/api/breakdown) - driven by user question/request
  const handleBreakdownTask = async (
    taskId: string,
    mode: 'replace' | 'append' = 'replace',
    userPrompt?: string
  ): Promise<{ ok: boolean; planSummary?: string }> => {
    const task = tasks.find((t) => t.id === taskId);
    if (!task) return { ok: false };

    const existingTitles = task.subtasks.map((s) => s.title);
    const effectiveMode = mode === 'append' && existingTitles.length > 0 ? 'append' : 'replace';

    setBreakdownError(null);
    setIsBreakingDownId(taskId);
    try {
      const res = await fetch('/api/breakdown', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taskTitle: task.title,
          userPrompt: userPrompt?.trim() || undefined,
          totalMinutes: task.remainingMinutes ?? task.estimatedMinutes,
          availableTime: availableMinutes,
          existingSubtasks: existingTitles,
          mode: effectiveMode,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data.subtasks) && data.subtasks.length > 0) {
        const batchPrefix = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        const generated: Subtask[] = data.subtasks.map((s: any, idx: number) => ({
          id: `sub-${batchPrefix}-${idx}`,
          title: s.title,
          estimatedMinutes: s.estimatedMinutes || 10,
          staminaPoints: s.staminaPoints || 1,
          completed: false,
        }));

        setTasks((prev) =>
          prev.map((t) => {
            if (t.id !== taskId) return t;
            const nextSubs = effectiveMode === 'append' ? [...t.subtasks, ...generated] : generated;
            return { ...t, subtasks: nextSubs };
          })
        );
        if (activeFocusTask?.id === taskId) {
          setActiveFocusTask((prev) => {
            if (!prev) return null;
            const nextSubs = effectiveMode === 'append' ? [...prev.subtasks, ...generated] : generated;
            return { ...prev, subtasks: nextSubs };
          });
        }
        playVictoryFanfare(soundEnabled);
        return { ok: true, planSummary: typeof data.planSummary === 'string' ? data.planSummary : undefined };
      } else {
        setBreakdownError(data?.error || 'Could not generate AI plan right now. Please try again.');
        setTimeout(() => setBreakdownError(null), 5500);
        return { ok: false };
      }
    } catch (err) {
      console.error('Task breakdown error:', err);
      setBreakdownError('Network error while asking AI to plan. Please try again.');
      setTimeout(() => setBreakdownError(null), 5500);
      return { ok: false };
    } finally {
      setIsBreakingDownId(null);
    }
  };

  // Toggle routine -> Rewards work XP & Harvests 1 Treat into bag!
  const handleToggleRoutine = (id: string) => {
    setRoutines((prev) =>
      prev.map((r) => {
        if (r.id === id) {
          const nextDone = !r.completedToday;
          if (nextDone) {
            playQuestComplete(soundEnabled);
            setPet((p) => ({
              ...p,
              exp: p.exp + r.staminaReward * 10,
              berriesAvailable: p.berriesAvailable + 1, // Routine rewards 1 treat in bag!
              totalWorkExpEarned: (p.totalWorkExpEarned || 0) + r.staminaReward * 20,
            }));
          }
          return {
            ...r,
            completedToday: nextDone,
            streak: nextDone ? r.streak + 1 : Math.max(0, r.streak - 1),
          };
        }
        return r;
      })
    );
  };

  // Add routine
  const handleAddRoutine = (title: string, timeOfDay: 'morning' | 'afternoon' | 'evening') => {
    const newR: RoutineItem = {
      id: `rt-${Date.now()}`,
      title,
      timeOfDay,
      iconName: 'sparkles',
      streak: 0,
      completedToday: false,
      staminaReward: 1,
    };
    setRoutines((prev) => [...prev, newR]);
  };

  // Fixed Exam / Lab Eval / Quiz / Demo Deadlines CRUD
  const handleAddMilestone = (params: {
    title: string;
    kind: MilestoneKind;
    date: string;
    time?: string;
    courseOrNote?: string;
  }) => {
    const nowMs = Date.now();
    const draft: MilestoneDeadline = {
      id: `ms-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
      title: params.title.trim(),
      kind: params.kind,
      date: params.date,
      time: params.time || undefined,
      courseOrNote: params.courseOrNote?.trim() || undefined,
      completed: false,
      createdAt: nowMs,
    };
    const newMilestone: MilestoneDeadline = isMilestonePast(draft, nowMs)
      ? { ...draft, archivedAt: getMilestoneTimestamp(draft) }
      : draft;
    setMilestoneDeadlines((prev) => [...prev, newMilestone]);
  };

  const handleUpdateMilestone = (
    id: string,
    updates: {
      title: string;
      kind: MilestoneKind;
      date: string;
      time?: string;
      courseOrNote?: string;
    }
  ) => {
    const nowMs = Date.now();
    setMilestoneDeadlines((prev) =>
      prev.map((m) => {
        if (m.id !== id) return m;
        const next: MilestoneDeadline = {
          ...m,
          title: updates.title.trim(),
          kind: updates.kind,
          date: updates.date,
          time: updates.time || undefined,
          courseOrNote: updates.courseOrNote?.trim() || undefined,
        };
        const past = isMilestonePast(next, nowMs);
        return {
          ...next,
          archivedAt: past ? (m.archivedAt ?? getMilestoneTimestamp(next)) : undefined,
        };
      })
    );
  };

  const handleToggleMilestone = (id: string) => {
    setMilestoneDeadlines((prev) =>
      prev.map((m) => (m.id === id ? { ...m, completed: !m.completed } : m))
    );
  };

  const handleDeleteMilestone = (id: string) => {
    setMilestoneDeadlines((prev) => prev.filter((m) => m.id !== id));
  };

  // Feed treat to pet - ONLY works when user has earned treats from work!
  const handleFeedBerry = () => {
    setPet((prev) => {
      if (prev.berriesAvailable <= 0) {
        return prev;
      }
      const newExp = prev.exp + 30; // Feeding gives high pet growth XP
      const nextLevel = newExp >= prev.maxExp ? prev.level + 1 : prev.level;
      const evolved = nextLevel > prev.level;

      if (evolved) {
        playVictoryFanfare(soundEnabled);
        const stage = getCurrentPetStage(prev.id, nextLevel);
        setEvolutionToast({
          title: stage.title,
          petName: prev.name,
          species: prev.id,
          level: nextLevel,
        });
        setTimeout(() => setEvolutionToast(null), 4500);
      }

      return {
        ...prev,
        level: nextLevel,
        exp: newExp >= prev.maxExp ? newExp - prev.maxExp : newExp,
        maxExp: evolved ? Math.round(prev.maxExp * 1.35) : prev.maxExp,
        berriesAvailable: prev.berriesAvailable - 1,
        berriesFed: prev.berriesFed + 1,
        mood: 'happy',
      };
    });
  };

  // Penalty when user leaves Zen Mode Study Room before completing their task or timer
  const handleZenEarlyExitPenalty = () => {
    const preview = calculateZenPenaltyPreview(pet);
    const petName = pet.name;
    setPet((prev) => applyZenEarlyExitPenalty(prev).nextPet);
    return {
      expLost: preview.expLost,
      treatsLost: preview.treatsLost,
      petName,
    };
  };

  // Reset data to defaults
  const handleResetData = () => {
    localStorage.clear();
    setTasks(INITIAL_TASKS);
    setRoutines(INITIAL_ROUTINES);
    setActiveFocusTask(INITIAL_TASKS[0]);
    setActivityLog(INITIAL_WEEK_ACTIVITY);
    setPet({
      id: 'sprout',
      name: 'Sprout',
      level: 1,
      exp: 0,
      maxExp: 100,
      mood: 'happy',
      berriesAvailable: 2,
      berriesFed: 0,
      totalWorkExpEarned: 0,
    });
    setScratchpad('• Take gentle breaths.\n• You do not have to do everything at once.');
    setMilestoneDeadlines([]);
    setStudyRoomTheme('cozy_loft');
  };

  // User Authentication Handlers
  const handleLogout = async () => {
    const prevUserId = currentUser?.id;
    activeLoginUserIdRef.current = null;
    isCloudHydratedRef.current = false;
    try {
      await authApi.logout();
    } catch {
      // Offline fallback
    }
    setStoredUser(null);
    setStoredToken(null);
    setIsTimerRunning(false);
    setIsQuestZenMode(false);
    setActiveFocusTask(null);
    setMilestoneDeadlines([]);
    localStorage.removeItem('cozy_pixel_milestones_v1');
    localStorage.removeItem('cozy_pixel_quest_checkpoints_v1');
    resetStreakStorage(prevUserId);
    setCurrentUser(null);
    setLogoutNotice('Cartridge ejected safely! Your progress has been saved.');
    playMechanicalClick(soundEnabled);
  };

  const handleLoginSuccess = async (user: AuthUser, isNewUser: boolean, token?: string) => {
    setStoredUser(user);
    if (token) {
      setStoredToken(token);
    }
    setLogoutNotice(null);
    setIsQuestZenMode(false);
    setIsTimerRunning(false);

    if (isNewUser) {
      activeLoginUserIdRef.current = user.id;
      isCloudHydratedRef.current = false;
      resetStreakStorage(user.id);

      const baseRoutines = scopeRoutinesForUser(NEW_USER_ROUTINES, user.id);
      const freshPet: PetState = {
        id: 'sprout',
        name: 'Sprout',
        level: 0,
        exp: 0,
        maxExp: 30,
        mood: 'sleeping',
        berriesAvailable: 0,
        berriesFed: 0,
        totalWorkExpEarned: 0,
      };
      const baseNote = `• Welcome to focus.os, ${user.name}!\n• Academic focus: ${user.studyMajor || 'Your studies'}\n• Daily Target: ${user.dailyGoalMinutes || 30} minutes\n• Fresh Level 0 Cartridge initialized with daily routines as your base. Add a task in Planner when ready!`;

      skipNextTaskSyncRef.current = true;
      skipNextRoutineSyncRef.current = true;
      skipNextCompanionSyncRef.current = true;

      setCurrentUser(user);
      setTasks([]);
      setActiveFocusTask(null);
      setRoutines(baseRoutines);
      setAvailableMinutes(30);
      setPet(freshPet);
      setActivityLog(NEW_USER_WEEK_ACTIVITY);
      setArchiveRetention('week');
      setStudyRoomTheme('cozy_loft');
      setMilestoneDeadlines([]);
      setScratchpad(baseNote);
      localStorage.removeItem('cozy_pixel_milestones_v1');

      await Promise.all([
        dataApi.syncTasks([]),
        dataApi.syncRoutines(baseRoutines),
        dataApi.saveCompanionState({
          availableMinutes: 30,
          pet: freshPet,
          activityLog: NEW_USER_WEEK_ACTIVITY,
          scratchpad: baseNote,
          archiveRetention: 'week',
          studyRoomTheme: 'cozy_loft',
          milestoneDeadlines: [],
        }),
      ]);
      isCloudHydratedRef.current = true;
    } else if (activeLoginUserIdRef.current !== user.id || !isCloudHydratedRef.current) {
      await hydrateUserWorkspace(user);
    }

    setCurrentTab('whatnow');
  };

  // Animated Start Splash shown on app launch before Login / Workspace
  if (!hasEnteredApp) {
    return (
      <StartPage
        soundEnabled={soundEnabled}
        onComplete={() => {
          setInitialAuthMode('login');
          setHasEnteredApp(true);
        }}
      />
    );
  }

  if (!isAuthReady) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] text-[#2D3142] flex items-center justify-center p-6 font-mono text-xs font-bold">
        Opening your cartridge...
      </div>
    );
  }

  // If user is not authenticated, show standalone Login page
  if (!currentUser) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] text-[#2D3142] flex flex-col font-sans selection:bg-[#B4C5E4]">
        <AuthScreen
          onLoginSuccess={(user, isNew, token) => {
            setHasEnteredApp(true);
            handleLoginSuccess(user, isNew, token);
          }}
          soundEnabled={soundEnabled}
          onToggleSound={() => setSoundEnabled(!soundEnabled)}
          logoutNotice={logoutNotice}
          initialAuthMode={initialAuthMode}
        />
      </div>
    );
  }

  const activeTasksCount = tasks.filter((t) => !t.completed).length;
  const dailyTargetMinutes = currentUser?.dailyGoalMinutes || 30;
  const streakInfo = calculateDailyStreak(activityLog, dailyTargetMinutes, currentUser?.id);
  const hideChromeForZen = isQuestZenMode && currentTab === 'focus';

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#2D3142] flex flex-col font-sans selection:bg-[#B4C5E4] max-w-full overflow-x-hidden">
      {/* Handheld Console Chassis Bezel Outer Shell */}
      <div className="flex-1 flex flex-col max-w-full overflow-x-hidden">
        {/* Top Hardware Bezel Header (hidden during active Quest Zen Mode) */}
        {!hideChromeForZen && (
          <ConsoleHeader
            soundEnabled={soundEnabled}
            onToggleSound={() => setSoundEnabled(!soundEnabled)}
            ambientNoise={ambientNoise}
            onToggleAmbient={handleToggleAmbient}
            currentUser={currentUser}
            onOpenAuth={handleLogout}
            onLogout={handleLogout}
            onOpenSettings={() => {
              setSettingsInitialTab('fonts');
              setIsSettingsOpen(true);
            }}
          />
        )}

        {/* Floating Pet Evolution Notification Toast */}
        {evolutionToast && (
          <div className="fixed top-3 inset-x-3 sm:inset-x-auto sm:right-6 sm:w-96 z-50 p-3.5 bg-[#FAF8F5] border-3 border-[#2D3142] rounded-xl pixel-shadow-lg animate-in slide-in-from-top-4 duration-300">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-[#F8C390] border-2 border-[#2D3142] flex items-center justify-center text-xl shrink-0 animate-bounce">
                ✨
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] font-bold text-[#35693F] uppercase tracking-wider">
                    COMPANION EVOLUTION!
                  </span>
                  <span className="font-mono text-[9px] px-1 bg-[#7FB685] border border-[#2D3142] text-[#2D3142] rounded-xs font-bold">
                    LVL {evolutionToast.level}
                  </span>
                </div>
                <div className="font-mono text-xs font-bold text-[#2D3142] truncate mt-0.5">
                  {evolutionToast.petName} grew into {evolutionToast.title}!
                </div>
                <div className="font-sans text-[11px] text-[#2D3142]/75">
                  A glorious new form unlocked through your focused work!
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Floating Daily Streak Target Achievement Toast */}
        {streakToast && (
          <div className="fixed top-3 inset-x-3 sm:inset-x-auto sm:right-6 sm:w-96 z-50 p-3.5 bg-[#FAF8F5] border-3 border-[#2D3142] rounded-xl pixel-shadow-lg animate-in slide-in-from-top-4 duration-300">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-[#F4A261] border-2 border-[#2D3142] flex items-center justify-center text-xl shrink-0 animate-bounce">
                🔥
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] font-bold text-[#8E4E14] uppercase tracking-wider">
                    DAILY TARGET ACHIEVED!
                  </span>
                  <span className="font-mono text-[9px] px-1.5 py-0.2 bg-[#7FB685] border border-[#2D3142] text-[#2D3142] rounded-xs font-bold">
                    {streakToast.streak}-DAY STREAK
                  </span>
                </div>
                <div className="font-mono text-xs font-bold text-[#2D3142] truncate mt-0.5">
                  Daily focus goal achieved ({streakToast.minutes}/{streakToast.target}m)!
                </div>
                <div className="font-sans text-[11px] text-[#2D3142]/75">
                  Your daily focus streak is now extended to {streakToast.streak} consecutive days!
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Floating Breakdown API Error Toast */}
        {breakdownError && (
          <div className="fixed top-3 inset-x-3 sm:inset-x-auto sm:right-6 sm:w-96 z-50 p-3 bg-[#FFF1F0] border-2 border-[#BA1A1A] rounded-lg pixel-shadow-sm flex items-start justify-between gap-2.5">
            <div className="min-w-0 flex-1">
              <div className="font-mono text-[10px] font-bold text-[#BA1A1A] uppercase tracking-wider">
                Task Breakdown Error
              </div>
              <div className="font-sans text-xs text-[#2D3142] mt-0.5 break-words">
                {breakdownError}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setBreakdownError(null)}
              aria-label="Dismiss breakdown error"
              className="px-1.5 py-0.5 font-mono text-xs font-bold text-[#BA1A1A] hover:bg-[#ffdad6] rounded-xs shrink-0"
            >
              ×
            </button>
          </div>
        )}

        {/* Console Main Body Area */}
        <main className={`flex-1 max-w-4xl w-full mx-auto px-2.5 sm:px-6 py-2.5 sm:py-4 flex flex-col space-y-3 sm:space-y-4 ${hideChromeForZen ? 'pb-6 justify-center' : 'pb-28 md:pb-8'}`}>
          {/* Navigation Tabs (hidden during active Quest Zen Mode) */}
          {!hideChromeForZen && (
            <NavigationTabs
              currentTab={currentTab}
              onSelectTab={(tab) => setCurrentTab(tab)}
              soundEnabled={soundEnabled}
              activeTasksCount={activeTasksCount}
              isTimerRunning={isTimerRunning}
              isMusicActive={isMusicPlaying || isRetroLofiActive}
              ambientNoise={ambientNoise}
              onToggleAmbient={handleToggleAmbient}
              onToggleSound={() => setSoundEnabled((prev) => !prev)}
              currentUser={currentUser}
              onOpenAuth={() => setCurrentUser(null)}
              onLogout={handleLogout}
              onOpenSettings={() => {
                setSettingsInitialTab('fonts');
                setIsSettingsOpen(true);
              }}
            />
          )}

          {/* Virtual Companion Pet - Shown on other tabs; hidden on Focus tab */}
          {currentTab !== 'focus' && !hideChromeForZen && (
            <PixelPet
              pet={pet}
              onFeedBerry={handleFeedBerry}
              onOpenPetSettings={() => {
                setSettingsInitialTab('pet');
                setIsSettingsOpen(true);
              }}
              soundEnabled={soundEnabled}
              isFocusActive={isTimerRunning}
              streakInfo={streakInfo}
            />
          )}

          {/* Active Screen Display Area */}
          <div className="w-full transition-all">
            {/* Screen 1: Focus Engine & Objective (kept mounted so running/paused sprints stay alive across tabs) */}
            <div className={currentTab === 'focus' ? 'block' : 'hidden'}>
              <FocusScreen
                soundEnabled={soundEnabled}
                onSessionComplete={handleSessionComplete}
                onQuestComplete={handleQuestComplete}
                isTimerRunning={isTimerRunning}
                setIsTimerRunning={setIsTimerRunning}
                activeTask={activeFocusTask}
                tasks={tasks}
                onSelectActiveTask={(task) => setActiveFocusTask(task)}
                onClearActiveTask={() => setActiveFocusTask(null)}
                onToggleSubtask={handleToggleSubtask}
                onCompleteTask={handleToggleTask}
                pet={pet}
                onFeedBerry={handleFeedBerry}
                streakInfo={streakInfo}
                ambientNoise={ambientNoise}
                onToggleAmbient={handleToggleAmbient}
                isRetroLofiActive={isRetroLofiActive}
                onToggleRetroLofi={handleToggleRetroLofi}
                onOpenMusicTab={() => setCurrentTab('music')}
                onInterruptTask={handleInterruptTask}
                onRecordPartialFocus={recordFocusedMinutes}
                onZenModeChange={setIsQuestZenMode}
                onZenEarlyExitPenalty={handleZenEarlyExitPenalty}
                musicDeck={musicDeckSnapshot}
                musicControlRef={musicControlRef}
                roomTheme={studyRoomTheme}
                onChangeRoomTheme={setStudyRoomTheme}
              />
            </div>

            {/* Screen 2: "What Should I Do Now?" Adaptive Prioritization Recommender */}
            {currentTab === 'whatnow' && (
              <WhatShouldIDoNow
                tasks={tasks}
                onStartFocusOnTask={handleStartFocusOnTask}
                onBreakdownTask={handleBreakdownTask}
                isBreakingDownId={isBreakingDownId}
                onPostponeTask={handlePostponeTask}
                onInterruptTask={handleInterruptTask}
                onCompleteTask={handleToggleTask}
                onToggleSubtask={handleToggleSubtask}
                availableMinutes={availableMinutes}
                onUpdateAvailableMinutes={handleUpdateAvailableMinutes}
                lastScheduleEvent={lastScheduleEvent}
                milestones={milestoneDeadlines}
                onAddMilestone={handleAddMilestone}
                onUpdateMilestone={handleUpdateMilestone}
                onToggleMilestone={handleToggleMilestone}
                onDeleteMilestone={handleDeleteMilestone}
                soundEnabled={soundEnabled}
              />
            )}

            {/* Screen 3: Adaptive Task Planner & AI Breakdown */}
            {currentTab === 'planner' && (
              <TaskPlanner
                tasks={tasks}
                onToggleTask={handleToggleTask}
                onToggleSubtask={handleToggleSubtask}
                onAddSubtask={handleAddSubtask}
                onDeleteSubtask={handleDeleteSubtask}
                onAddTask={handleAddTask}
                onDeleteTask={handleDeleteTask}
                onBreakdownTask={handleBreakdownTask}
                onStartFocusOnTask={handleStartFocusOnTask}
                onPostponeTask={handlePostponeTask}
                onInterruptTask={handleInterruptTask}
                soundEnabled={soundEnabled}
                isBreakingDownId={isBreakingDownId}
                availableMinutes={availableMinutes}
                archiveRetention={archiveRetention}
                onOpenArchiveSettings={() => {
                  setSettingsInitialTab('archive');
                  setIsSettingsOpen(true);
                }}
              />
            )}

            {/* Screen 4: Recurring Routines & Habit Tracker */}
            {currentTab === 'routines' && (
              <RoutinesScreen
                routines={routines}
                onToggleRoutine={handleToggleRoutine}
                onAddRoutine={handleAddRoutine}
                soundEnabled={soundEnabled}
              />
            )}

            {/* Screen 5: Vinyl Music Deck (kept mounted offscreen with full dimensions when inactive so Spotify iframe never glitches or stops across tabs) */}
            <div
              className={
                currentTab === 'music'
                  ? 'block'
                  : 'fixed -left-[9999px] top-0 w-[440px] h-[360px] pointer-events-none'
              }
              aria-hidden={currentTab !== 'music'}
            >
              <MusicController
                soundEnabled={soundEnabled}
                isRetroLofiActive={isRetroLofiActive}
                onToggleRetroLofi={handleToggleRetroLofi}
                onPlayingStateChange={setIsMusicPlaying}
                userName={currentUser.name}
                pet={pet}
                ambientNoise={ambientNoise}
                onToggleAmbient={handleToggleAmbient}
                deckRef={musicControlRef}
                onDeckSnapshotChange={setMusicDeckSnapshot}
                roomTheme={studyRoomTheme}
                onChangeRoomTheme={setStudyRoomTheme}
              />
            </div>

            {/* Screen 7: Memory Cartridge, Activity Heatmap & Brain Dump */}
            {currentTab === 'cartridge' && (
              <CartridgeMemoryScreen
                activityLog={activityLog}
                pet={pet}
                scratchpad={scratchpad}
                onUpdateScratchpad={setScratchpad}
                soundEnabled={soundEnabled}
                onResetData={handleResetData}
                currentUser={currentUser}
                onLogout={handleLogout}
                onSwitchAccount={handleLogout}
                onOpenSettings={() => {
                  setSettingsInitialTab('archive');
                  setIsSettingsOpen(true);
                }}
                streakInfo={streakInfo}
              />
            )}
          </div>
        </main>

        {/* Global Settings & Font Configuration Modal */}
        <SettingsModal
          isOpen={isSettingsOpen}
          onClose={() => setIsSettingsOpen(false)}
          fontSettings={fontSettings}
          onUpdateFontSettings={setFontSettings}
          pet={pet}
          onUpdatePet={(updated) => setPet((prev) => ({ ...prev, ...updated }))}
          soundEnabled={soundEnabled}
          onToggleSound={() => setSoundEnabled((prev) => !prev)}
          ambientNoise={ambientNoise}
          onToggleAmbient={handleToggleAmbient}
          initialTab={settingsInitialTab}
          tasks={tasks}
          archiveRetention={archiveRetention}
          onUpdateArchiveRetention={setArchiveRetention}
          onRestoreTask={handleRestoreTask}
          onDeleteTask={handleDeleteTask}
          userName={currentUser.name}
        />
      </div>
    </div>
  );
}
