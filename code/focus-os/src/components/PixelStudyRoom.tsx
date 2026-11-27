import React, { useState, useEffect, useRef } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  CloudRain,
  Disc3,
  LampDesk,
  Sparkles,
  SunMoon,
  Maximize2,
  Minimize2,
  X,
  Check,
  FastForward,
  CheckCircle2,
  ListChecks,
  ChevronUp,
  ChevronDown,
  Wind,
  Heart,
  Shuffle,
  ListMusic,
  Music,
  ShieldAlert,
  Lock,
  Link2,
  Palette,
  Footprints,
} from 'lucide-react';
import {
  FocusQuestConfig,
  MusicStation,
  PetState,
  PlaylistTrackItem,
  QuestPhase,
  StudyRoomSky,
  StudyRoomThemeId,
  TaskItem,
} from '../types';
import { getCurrentPetStage, PET_SPECIES_CONFIGS } from '../data/petEvolutions';
import {
  SKY_ORDER,
  STUDY_ROOM_THEMES,
  STUDY_ROOM_THEME_EVENT,
  STUDY_ROOM_THEME_MAP,
  isValidStudyRoomTheme,
  loadSavedStudyRoomTheme,
  saveStudyRoomTheme,
} from '../data/studyRoomThemes';
import { playChiptuneBeep, playMechanicalClick, playQuestComplete } from '../utils/audio';
import {
  calculateZenPenaltyPreview,
  evaluateZenExitStatus,
  ZEN_EXIT_COOLDOWN_SECONDS,
} from '../utils/zenCommitment';
import cozyVinylFallback from '../assets/images/cozy_vinyl_fallback_1795383353650.jpg';

export type { StudyRoomSky };

interface PixelStudyRoomProps {
  isOpen: boolean;
  onClose: () => void;
  mode: 'music' | 'quest';
  pet: PetState;
  soundEnabled: boolean;
  ambientNoise: boolean;
  onToggleAmbient: () => void;
  roomTheme?: StudyRoomThemeId;
  onChangeRoomTheme?: (theme: StudyRoomThemeId) => void;
  activeStation: MusicStation | null;
  stations: MusicStation[];
  isMusicPlaying: boolean;
  onToggleMusic: () => void;
  onSelectStation: (stationId: string) => void;
  onStepStation: (direction: -1 | 1) => void;
  coverUrl?: string;
  showVinyl?: boolean;
  onToggleVinyl?: () => void;
  currentTrack?: PlaylistTrackItem | null;
  playlistTracks?: PlaylistTrackItem[];
  isLoadingTracks?: boolean;
  isShuffled?: boolean;
  onToggleShuffle?: () => void;
  onPlayTrack?: (track: PlaylistTrackItem) => void;
  onStepTrack?: (direction: -1 | 1) => void;
  onLoadLink?: (rawUrl: string) => { ok: boolean; error?: string };
  // Quest Zen Mode controls (used when mode === 'quest')
  questConfig?: FocusQuestConfig;
  currentPhase?: QuestPhase;
  currentPhaseIndex?: number;
  phaseSecondsLeft?: number;
  isTimerRunning?: boolean;
  zenTimerMode?: boolean;
  onToggleZenTimerMode?: () => void;
  onToggleTimer?: () => void;
  onAddFiveMin?: () => void;
  onAdvancePhase?: () => void;
  onInterruptQuest?: () => void;
  zenTimerCompleted?: boolean;
  onCompleteAndExitSafely?: () => void;
  onPenalizedExit?: () => void;
  activeTask?: TaskItem | null;
  onToggleSubtask?: (taskId: string, subtaskId: string) => void;
}


function formatMMSS(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatTrackDuration(ms?: number): string {
  if (!ms || ms <= 0) return '--:--';
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export const PixelStudyRoom: React.FC<PixelStudyRoomProps> = ({
  isOpen,
  onClose,
  mode,
  pet,
  soundEnabled,
  ambientNoise,
  onToggleAmbient,
  roomTheme,
  onChangeRoomTheme,
  activeStation,
  stations,
  isMusicPlaying,
  onToggleMusic,
  onSelectStation,
  onStepStation,
  coverUrl,
  showVinyl = true,
  onToggleVinyl,
  currentTrack = null,
  playlistTracks = [],
  isLoadingTracks = false,
  isShuffled = false,
  onToggleShuffle,
  onPlayTrack,
  onStepTrack,
  onLoadLink,
  questConfig,
  currentPhase,
  currentPhaseIndex = 0,
  phaseSecondsLeft = 0,
  isTimerRunning = false,
  zenTimerMode = false,
  onToggleZenTimerMode,
  onToggleTimer,
  onAddFiveMin,
  onAdvancePhase,
  onInterruptQuest,
  zenTimerCompleted = false,
  onCompleteAndExitSafely,
  onPenalizedExit,
  activeTask,
  onToggleSubtask,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneScrollRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [localRoomTheme, setLocalRoomTheme] = useState<StudyRoomThemeId>(() =>
    roomTheme && isValidStudyRoomTheme(roomTheme) ? roomTheme : loadSavedStudyRoomTheme()
  );
  const [showThemePicker, setShowThemePicker] = useState<boolean>(false);
  const [sky, setSky] = useState<StudyRoomSky>('twilight');
  const [lampOn, setLampOn] = useState<boolean>(true);
  const [fairyLightsOn, setFairyLightsOn] = useState<boolean>(true);
  const [teaSips, setTeaSips] = useState<number>(0);
  const [noteIndex, setNoteIndex] = useState<number>(0);
  const [petHeartBurst, setPetHeartBurst] = useState<boolean>(false);
  const [showMobileDeckDrawer, setShowMobileDeckDrawer] = useState<boolean>(mode === 'music');
  const [showPlaylistDrawer, setShowPlaylistDrawer] = useState<boolean>(false);
  const [roomToast, setRoomToast] = useState<string>(
    mode === 'quest'
      ? 'Zen Study Room · Tap floor or Walk to move pet'
      : 'Pixel Study Room · Tap props, theme, or floor to move pet'
  );
  const [isNativeFullscreen, setIsNativeFullscreen] = useState<boolean>(false);
  const [showSubtasksDrawer, setShowSubtasksDrawer] = useState<boolean>(false);
  const [showExitGuardModal, setShowExitGuardModal] = useState<boolean>(false);
  const [exitCooldownSec, setExitCooldownSec] = useState<number>(0);
  const [showLinkForm, setShowLinkForm] = useState<boolean>(false);
  const [roomLinkInput, setRoomLinkInput] = useState<string>('');
  const [roomLinkError, setRoomLinkError] = useState<string | null>(null);

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const activeThemeId: StudyRoomThemeId =
    roomTheme && isValidStudyRoomTheme(roomTheme) ? roomTheme : localRoomTheme;
  const activeTheme = STUDY_ROOM_THEME_MAP[activeThemeId] || STUDY_ROOM_THEMES[0];

  const homePetX = Number.parseFloat(activeTheme.hotspots.pet.left) || 28.5;
  const homePetY = Number.parseFloat(activeTheme.hotspots.pet.top) || 76;

  const [petPos, setPetPos] = useState<{ x: number; y: number }>({ x: homePetX, y: homePetY });
  const [petTarget, setPetTarget] = useState<{ x: number; y: number } | null>(null);
  const [petFacing, setPetFacing] = useState<'left' | 'right'>('right');
  const [isPetWalking, setIsPetWalking] = useState<boolean>(false);
  const [walkMarker, setWalkMarker] = useState<{ x: number; y: number } | null>(null);
  const [walkSpotIndex, setWalkSpotIndex] = useState<number>(0);
  const petPosRef = useRef<{ x: number; y: number }>({ x: homePetX, y: homePetY });
  const ignoreAutoCenterScrollRef = useRef<boolean>(false);

  useEffect(() => {
    petPosRef.current = petPos;
  }, [petPos]);

  // Reset pet to theme's resting cushion when switching room themes or opening room
  useEffect(() => {
    const resetPos = { x: homePetX, y: homePetY };
    petPosRef.current = resetPos;
    setPetPos(resetPos);
    setPetTarget(null);
    setIsPetWalking(false);
    setWalkMarker(null);
    setWalkSpotIndex(0);
  }, [activeThemeId, homePetX, homePetY, isOpen]);

  // Lock page-level browser scrollbars while the full-screen Study Room is open
  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') return;
    const html = document.documentElement;
    const body = document.body;
    const prevHtmlOverflow = html.style.overflow;
    const prevBodyOverflow = body.style.overflow;
    html.style.overflow = 'hidden';
    body.style.overflow = 'hidden';
    return () => {
      html.style.overflow = prevHtmlOverflow;
      body.style.overflow = prevBodyOverflow;
    };
  }, [isOpen]);

  // Smooth frame-based walking loop toward target coordinates
  useEffect(() => {
    if (!isOpen || !petTarget) {
      setIsPetWalking(false);
      return;
    }

    let rafId = 0;
    let lastTime = performance.now();
    const speedPctPerSec = 26;

    const step = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.004, (now - lastTime) / 1000));
      lastTime = now;

      const cur = petPosRef.current;
      const dx = petTarget.x - cur.x;
      const dy = petTarget.y - cur.y;
      const dist = Math.hypot(dx, dy);

      if (Math.abs(dx) > 0.2) {
        setPetFacing(dx < 0 ? 'left' : 'right');
      }

      if (dist <= 0.4) {
        petPosRef.current = petTarget;
        setPetPos(petTarget);
        setPetTarget(null);
        setIsPetWalking(false);
        setWalkMarker(null);
        return;
      }

      setIsPetWalking(true);
      const stepDist = Math.min(dist, speedPctPerSec * dt);
      const next = {
        x: cur.x + (dx / dist) * stepDist,
        y: cur.y + (dy / dist) * stepDist,
      };
      petPosRef.current = next;
      setPetPos(next);
      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [isOpen, petTarget]);

  useEffect(() => {
    if (roomTheme && isValidStudyRoomTheme(roomTheme)) {
      setLocalRoomTheme(roomTheme);
    }
  }, [roomTheme]);

  useEffect(() => {
    const onThemeSync = (e: Event) => {
      const next = (e as CustomEvent<StudyRoomThemeId>).detail;
      if (isValidStudyRoomTheme(next)) {
        setLocalRoomTheme(next);
      }
    };
    window.addEventListener(STUDY_ROOM_THEME_EVENT, onThemeSync);
    return () => window.removeEventListener(STUDY_ROOM_THEME_EVENT, onThemeSync);
  }, []);

  const exitStatus = evaluateZenExitStatus({
    zenTimerCompleted,
    currentPhase,
    phaseSecondsLeft,
    activeTask,
  });
  const penaltyPreview = calculateZenPenaltyPreview(pet);

  const announce = (msg: string) => {
    setRoomToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setRoomToast(
        mode === 'quest'
          ? `${activeTheme.name} · ${questConfig?.title || 'Focused Sprint'}`
          : activeStation
          ? `${activeTheme.name} · Tuned to ${activeStation.name}`
          : `${activeTheme.name} · Click floor or Walk to move ${pet.name}`
      );
    }, 3600);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Reset exit guard modal and theme drawer when room closes
  useEffect(() => {
    if (!isOpen) {
      setShowExitGuardModal(false);
      setShowThemePicker(false);
      setExitCooldownSec(0);
    }
  }, [isOpen]);

  // 5-second mindfulness reflection countdown before allowing an early penalized exit
  useEffect(() => {
    if (!showExitGuardModal || exitStatus.isDone || exitCooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      setExitCooldownSec((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [showExitGuardModal, exitStatus.isDone, exitCooldownSec]);

  // On mobile portrait viewports, center the room panorama on the window, pet cushion, and turntable
  useEffect(() => {
    if (!isOpen) return;
    setShowMobileDeckDrawer(mode === 'music');
    const timer = setTimeout(() => {
      const el = sceneScrollRef.current;
      if (!el || typeof window === 'undefined') return;
      if (window.innerWidth < 768 && el.scrollWidth > el.clientWidth) {
        ignoreAutoCenterScrollRef.current = true;
        el.scrollLeft = Math.round((el.scrollWidth - el.clientWidth) * 0.3);
        window.setTimeout(() => {
          ignoreAutoCenterScrollRef.current = false;
        }, 120);
      }
    }, 60);
    return () => clearTimeout(timer);
  }, [isOpen, mode]);

  // Track native browser fullscreen state safely
  useEffect(() => {
    if (!isOpen) return;
    const onFsChange = () => {
      setIsNativeFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, [isOpen]);

  const releaseBrowserFullscreen = () => {
    if (typeof document !== 'undefined' && document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const triggerAttemptExit = () => {
    playMechanicalClick(soundEnabled);
    if (mode !== 'quest') {
      releaseBrowserFullscreen();
      onClose();
      return;
    }

    if (exitStatus.reason === 'timer_complete') {
      releaseBrowserFullscreen();
      if (onCompleteAndExitSafely) {
        onCompleteAndExitSafely();
      } else {
        onClose();
      }
      return;
    }

    if (exitStatus.reason === 'break_phase') {
      releaseBrowserFullscreen();
      if (onInterruptQuest) {
        onInterruptQuest();
      } else {
        onClose();
      }
      return;
    }

    // Either all subtasks are done (safe exit prompt) or still in progress (commitment guard + cooldown)
    setExitCooldownSec(exitStatus.isDone ? 0 : ZEN_EXIT_COOLDOWN_SECONDS);
    setShowExitGuardModal(true);
  };

  // Escape key respects Zen Commitment Guard; Arrow keys walk the companion pet across the floor
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showExitGuardModal) {
          setShowExitGuardModal(false);
          return;
        }
        if (document.fullscreenElement) {
          document.exitFullscreen?.().catch(() => {});
          return;
        }
        if (mode !== 'quest') {
          onClose();
        } else if (exitStatus.reason === 'timer_complete') {
          if (onCompleteAndExitSafely) onCompleteAndExitSafely();
          else onClose();
        } else if (exitStatus.reason === 'break_phase') {
          if (onInterruptQuest) onInterruptQuest();
          else onClose();
        } else {
          setExitCooldownSec(exitStatus.isDone ? 0 : ZEN_EXIT_COOLDOWN_SECONDS);
          setShowExitGuardModal(true);
        }
        return;
      }

      if (showExitGuardModal) return;
      const targetTag = (e.target as HTMLElement | null)?.tagName;
      if (targetTag === 'INPUT' || targetTag === 'TEXTAREA' || targetTag === 'SELECT') return;

      let dx = 0;
      let dy = 0;
      if (e.key === 'ArrowLeft') dx = -6;
      else if (e.key === 'ArrowRight') dx = 6;
      else if (e.key === 'ArrowUp') dy = -4;
      else if (e.key === 'ArrowDown') dy = 4;

      if (dx !== 0 || dy !== 0) {
        e.preventDefault();
        setPetTarget((prev) => {
          const base = prev || petPosRef.current;
          const next = {
            x: Math.min(92, Math.max(8, base.x + dx)),
            y: Math.min(86, Math.max(66, base.y + dy)),
          };
          setWalkMarker(null);
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isOpen,
    mode,
    showExitGuardModal,
    exitStatus.isDone,
    exitStatus.reason,
    onClose,
    onCompleteAndExitSafely,
    onInterruptQuest,
  ]);

  if (!isOpen) return null;

  const speciesConfig = PET_SPECIES_CONFIGS[pet.id] || PET_SPECIES_CONFIGS.sprout;
  const petStage = getCurrentPetStage(pet.id, pet.level);
  const customPetSprite =
    pet.customSpriteStages?.[`stage${petStage.stage}` as keyof typeof pet.customSpriteStages];

  const handleSelectTheme = (nextThemeId: StudyRoomThemeId) => {
    playMechanicalClick(soundEnabled);
    playChiptuneBeep(784, soundEnabled);
    setLocalRoomTheme(nextThemeId);
    saveStudyRoomTheme(nextThemeId);
    onChangeRoomTheme?.(nextThemeId);
    setShowThemePicker(false);
    const chosen = STUDY_ROOM_THEME_MAP[nextThemeId];
    announce(`Switched room to ${chosen.name}`);
  };

  const handleCycleSky = () => {
    playMechanicalClick(soundEnabled);
    const nextIdx = (SKY_ORDER.indexOf(sky) + 1) % SKY_ORDER.length;
    const nextSky = SKY_ORDER[nextIdx];
    setSky(nextSky);
    announce(activeTheme.labels.skyShiftToast(nextSky));
  };

  const handleToggleLamp = () => {
    playMechanicalClick(soundEnabled);
    setLampOn((prev) => {
      const next = !prev;
      announce(next ? activeTheme.labels.lampOnToast : activeTheme.labels.lampOffToast);
      return next;
    });
  };

  const handleToggleFairyLights = () => {
    playMechanicalClick(soundEnabled);
    setFairyLightsOn((prev) => {
      const next = !prev;
      announce(next ? activeTheme.labels.lightsOnToast : activeTheme.labels.lightsOffToast);
      return next;
    });
  };

  const handleBrewTea = () => {
    playChiptuneBeep(587.33, soundEnabled);
    const nextSips = teaSips + 1;
    setTeaSips(nextSips);
    announce(activeTheme.labels.drinkToast(nextSips));
  };

  const handleCycleStudyNote = () => {
    playMechanicalClick(soundEnabled);
    const notes = activeTheme.labels.notes;
    const next = (noteIndex + 1) % notes.length;
    setNoteIndex(next);
    announce(`Note: "${notes[next]}"`);
  };

  const handlePetInteract = () => {
    playChiptuneBeep(659.25, soundEnabled);
    setTimeout(() => playChiptuneBeep(880, soundEnabled), 90);
    setPetHeartBurst(true);
    setTimeout(() => setPetHeartBurst(false), 1200);
    const speech = isMusicPlaying && activeStation
      ? `${pet.name} sways gently to ${activeStation.name}`
      : isTimerRunning
      ? `${pet.name}: "Quiet focus mode — right here beside you!"`
      : activeTheme.labels.petIdleSpeech(pet.name);
    announce(speech);
  };

  const handleTellPetToWalk = () => {
    playChiptuneBeep(587.33, soundEnabled);
    const spots = [
      { x: 18, y: 74, msg: `${pet.name} walked over toward the window` },
      { x: 50, y: 78, msg: `${pet.name} padded onto the center floor` },
      { x: 74, y: 74, msg: `${pet.name} trotted over beside the desk` },
      { x: homePetX, y: homePetY, msg: `${pet.name} returned to its cozy spot` },
    ];
    const nextIdx = (walkSpotIndex + 1) % spots.length;
    const nextSpot = spots[nextIdx];
    setWalkSpotIndex(nextIdx);
    setWalkMarker({ x: nextSpot.x, y: nextSpot.y });
    setPetTarget({ x: nextSpot.x, y: nextSpot.y });
    announce(`${nextSpot.msg} · Click floor anytime to guide`);
  };

  const handleStageClickToWalk = (e: React.MouseEvent<HTMLDivElement>) => {
    const targetEl = e.target as HTMLElement | null;
    if (targetEl?.closest('button')) return;
    const stageEl = stageRef.current;
    if (!stageEl) return;
    const rect = stageEl.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const rawX = ((e.clientX - rect.left) / rect.width) * 100;
    const rawY = ((e.clientY - rect.top) / rect.height) * 100;
    const x = Math.min(92, Math.max(8, rawX));
    const y = Math.min(86, Math.max(66, rawY));
    playChiptuneBeep(523.25, soundEnabled);
    setWalkMarker({ x, y });
    setPetTarget({ x, y });
    announce(`${pet.name} is walking over!`);
  };

  const handleSceneScroll = () => {
    if (ignoreAutoCenterScrollRef.current) return;
    const el = sceneScrollRef.current;
    if (!el || el.scrollWidth <= el.clientWidth + 4) return;
    const centerPct = ((el.scrollLeft + el.clientWidth * 0.5) / el.scrollWidth) * 100;
    const clampedX = Math.min(90, Math.max(10, centerPct));
    setWalkMarker(null);
    setPetTarget({ x: clampedX, y: homePetY });
  };

  const handleToggleNativeFullscreen = () => {
    playMechanicalClick(soundEnabled);
    if (typeof document === 'undefined') return;
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    } else if (containerRef.current?.requestFullscreen) {
      containerRef.current.requestFullscreen().catch(() => {
        announce('Expanded to full window study view');
      });
    }
  };

  const handleExitRoom = () => {
    triggerAttemptExit();
  };

  const handleConfirmCompleteAndExit = () => {
    playQuestComplete(soundEnabled);
    setShowExitGuardModal(false);
    releaseBrowserFullscreen();
    if (onCompleteAndExitSafely) {
      onCompleteAndExitSafely();
    } else {
      onClose();
    }
  };

  const handleConfirmPenalizedExit = () => {
    if (exitCooldownSec > 0) return;
    setShowExitGuardModal(false);
    releaseBrowserFullscreen();
    if (onPenalizedExit) {
      onPenalizedExit();
    } else if (onInterruptQuest) {
      onInterruptQuest();
    } else {
      onClose();
    }
  };

  const handleConfirmBreakSafeExit = () => {
    playMechanicalClick(soundEnabled);
    setShowExitGuardModal(false);
    releaseBrowserFullscreen();
    if (onInterruptQuest) {
      onInterruptQuest();
    } else {
      onClose();
    }
  };

  const currentPhaseTotalSec = (currentPhase?.minutes || 25) * 60;
  const currentPhaseRatio =
    currentPhaseTotalSec > 0
      ? Math.min(1, Math.max(0, (currentPhaseTotalSec - phaseSecondsLeft) / currentPhaseTotalSec))
      : 0;

  const doneSubtasks = activeTask?.subtasks.filter((s) => s.completed).length || 0;
  const totalSubtasks = activeTask?.subtasks.length || 0;

  return (
    <div
      ref={containerRef}
      id="pixel-study-room-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={`Interactive Pixel Study Room - ${activeTheme.name}`}
      style={{ backgroundColor: activeTheme.chrome.overlayBg }}
      className="fixed inset-0 w-screen h-[100dvh] z-50 text-[#FAF8F5] overflow-hidden select-none transition-colors duration-300"
    >
      {/* ===================================================================== */}
      {/* 1. FULL-SCREEN INTERACTIVE PIXEL ART ROOM SCENE (Edge-to-edge 100%)   */}
      {/* ===================================================================== */}
      <div
        style={{ backgroundColor: activeTheme.chrome.stageBg, containerType: 'size' }}
        className="absolute inset-0 w-full h-full z-0 overflow-hidden transition-colors duration-300"
      >
        <div
          ref={sceneScrollRef}
          onScroll={handleSceneScroll}
          className="w-full h-full overflow-x-auto overflow-y-hidden md:overflow-hidden touch-pan-x no-scrollbar flex items-center md:justify-center"
        >
          <div
            ref={stageRef}
            onClick={handleStageClickToWalk}
            title={`Click anywhere on the floor to tell ${pet.name} to walk there`}
            className="study-room-stage relative shrink-0 cursor-pointer"
          >
            {activeTheme.renderScene({
              sky,
              lampOn,
              lightsOn: fairyLightsOn,
              ambientNoise,
              showVinyl,
              isMusicPlaying,
              idPrefix: 'main',
            })}

            {/* WALK DESTINATION WAYPOINT MARKER */}
            {walkMarker && isPetWalking && (
              <span
                aria-hidden="true"
                style={{ left: `${walkMarker.x}%`, top: `${walkMarker.y + 4}%` }}
                className="absolute -translate-x-1/2 -translate-y-1/2 w-5 h-2.5 rounded-full border-2 border-[#FAF8F5]/80 bg-[#7FB685]/45 animate-ping pointer-events-none"
              />
            )}

            {/* COMPANION PET SPRITE (Walks on mobile pan & when commanded on laptop) */}
            <button
              type="button"
              id="study-room-pet-hotspot"
              onClick={(e) => {
                e.stopPropagation();
                handlePetInteract();
              }}
              title={`Pat ${pet.name} (${speciesConfig.defaultName}) · Click floor to move`}
              aria-label={`Interact with companion ${pet.name}`}
              style={{ left: `${petPos.x}%`, top: `${petPos.y}%` }}
              className="absolute -translate-x-1/2 -translate-y-1/2 w-[9.5%] aspect-square min-w-[68px] flex items-center justify-center rounded-xl cursor-pointer hover:scale-105 active:scale-95 transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FAF8F5] group z-10"
            >
              {petHeartBurst && (
                <span className="absolute -top-3 left-1/2 -translate-x-1/2 flex items-center gap-1 px-2 py-0.5 bg-[#F8C390] border border-[#2D3142] rounded-xs font-mono text-[10px] font-bold text-[#2D3142] animate-bounce pointer-events-none">
                  <Heart className="w-3 h-3 fill-[#8E4E14] text-[#8E4E14]" />
                  <span>{pet.name}</span>
                </span>
              )}
              <span
                aria-hidden="true"
                className="absolute bottom-[8%] left-1/2 -translate-x-1/2 w-[58%] h-[12%] rounded-full bg-black/30 pointer-events-none"
              />
              <div
                style={{
                  transform: petFacing === 'left' ? 'scaleX(-1)' : 'scaleX(1)',
                }}
                className="w-[82%] h-[82%] flex items-center justify-center transition-transform duration-150"
              >
                <div
                  className={`w-full h-full flex items-center justify-center [&>svg]:w-full [&>svg]:h-full [&>img]:w-full [&>img]:h-full filter drop-shadow-[2px_2px_0px_rgba(22,25,40,0.65)] ${
                    isPetWalking ? 'pixel-pet-walk' : ''
                  }`}
                >
                  {customPetSprite ? (
                    <img
                      src={customPetSprite}
                      alt={pet.name}
                      className="w-full h-full object-contain"
                      style={{ imageRendering: 'pixelated' }}
                    />
                  ) : (
                    petStage.renderSprite({
                      isFocusActive: isTimerRunning || isMusicPlaying,
                      mood: isTimerRunning ? 'focusing' : pet.mood,
                      level: pet.level,
                    })
                  )}
                </div>
              </div>
            </button>

            {/* INTERACTIVE IN-SCENE HOTSPOT BUTTONS (ALIGNED PER THEME) */}
            <button
              type="button"
              id="study-room-window-hotspot"
              onClick={handleCycleSky}
              title={activeTheme.labels.windowTitle}
              aria-label="Window sky cycle"
              style={activeTheme.hotspots.window}
              className="absolute cursor-pointer rounded-md hover:ring-2 hover:ring-[#CADBFB]/70 focus-visible:ring-2 focus-visible:ring-[#FAF8F5] transition-all"
            />
            {showVinyl && (
              <button
                type="button"
                id="study-room-turntable-hotspot"
                onClick={() => {
                  onToggleMusic();
                  announce(
                    isMusicPlaying
                      ? 'Vinyl paused'
                      : activeStation
                      ? `Spinning ${activeStation.name}`
                      : 'Paste a Spotify link below to spin'
                  );
                }}
                title={isMusicPlaying ? 'Pause Spotify vinyl' : 'Spin Spotify vinyl'}
                aria-label="Desk vinyl turntable"
                style={activeTheme.hotspots.vinyl}
                className="absolute cursor-pointer rounded-md hover:ring-2 hover:ring-[#7FB685]/80 focus-visible:ring-2 focus-visible:ring-[#FAF8F5] transition-all"
              />
            )}
            <button
              type="button"
              id="study-room-notebook-hotspot"
              onClick={handleCycleStudyNote}
              title={activeTheme.labels.notebookTitle}
              aria-label={activeTheme.labels.notebookAriaLabel}
              style={activeTheme.hotspots.notebook}
              className="absolute cursor-pointer rounded-md hover:ring-2 hover:ring-[#FAF8F5]/75 focus-visible:ring-2 focus-visible:ring-[#FAF8F5] transition-all"
            />
            <button
              type="button"
              id="study-room-tea-hotspot"
              onClick={handleBrewTea}
              title={activeTheme.labels.drinkTitle}
              aria-label={activeTheme.labels.drinkAriaLabel}
              style={activeTheme.hotspots.drink}
              className="absolute cursor-pointer rounded-md hover:ring-2 hover:ring-[#7FB685]/80 focus-visible:ring-2 focus-visible:ring-[#FAF8F5] transition-all"
            />
            <button
              type="button"
              id="study-room-lamp-hotspot"
              onClick={handleToggleLamp}
              title={lampOn ? 'Turn off desk light' : 'Turn on desk light'}
              aria-label={activeTheme.labels.lampLabel}
              style={activeTheme.hotspots.lamp}
              className="absolute cursor-pointer rounded-md hover:ring-2 hover:ring-[#F8C390]/85 focus-visible:ring-2 focus-visible:ring-[#FAF8F5] transition-all"
            />
          </div>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* 2. FLOATING TOP ROOM CONTROLS HUD (Overlays top edge without shrinking) */}
      {/* ===================================================================== */}
      <header
        className="absolute top-0 inset-x-0 z-30 pointer-events-none px-2 pt-[max(0.4rem,env(safe-area-inset-top))] pb-2 sm:px-5 sm:pt-3 bg-gradient-to-b from-black/50 via-black/15 to-transparent"
      >
        <div
          style={{ backgroundColor: activeTheme.chrome.headerBg }}
          className="pointer-events-auto max-w-6xl mx-auto w-full px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-xl border border-[#FAF8F5]/20 backdrop-blur-md shadow-xl flex flex-col md:flex-row md:items-center md:justify-between gap-1.5 sm:gap-2"
        >
          <div className="flex items-center justify-between gap-2 min-w-0 md:flex-1">
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex items-center gap-1.5 sm:gap-2 font-mono text-xs sm:text-sm font-bold text-[#FAF8F5]">
                <span className="truncate">
                  {mode === 'quest' ? 'Zen Study Room' : 'Pixel Study Room'}
                </span>
                <span aria-hidden="true" className="text-[#FAF8F5]/40">·</span>
                <span style={{ color: activeTheme.chrome.accentSoft }} className="truncate">
                  {activeTheme.name}
                </span>
              </div>
              <p className="font-mono text-[10px] sm:text-[11px] truncate opacity-90" style={{ color: activeTheme.chrome.accentSoft }}>
                {roomToast}
              </p>
            </div>

            <button
              type="button"
              onClick={handleExitRoom}
              aria-label={mode === 'quest' ? 'Exit Zen Study Room' : 'Exit Study Room'}
              className="md:hidden pixel-btn min-h-[36px] px-2.5 py-1 bg-[#FAF8F5] hover:bg-[#F2EFE9] border-2 border-[#2D3142] rounded-lg font-mono text-[11px] font-bold text-[#2D3142] inline-flex items-center gap-1 pixel-shadow-sm shrink-0"
            >
              <X className="w-3.5 h-3.5 shrink-0" />
              <span>Exit</span>
            </button>
          </div>

          {/* Interactive Room Theme + Atmosphere Controls (clean icon sign buttons on mobile, icon+label on sm+) */}
          <div className="grid grid-cols-6 gap-1.5 sm:flex sm:flex-wrap sm:items-center sm:gap-2">
            <button
              type="button"
              id="room-theme-btn"
              onClick={() => {
                playMechanicalClick(soundEnabled);
                setShowThemePicker((prev) => !prev);
              }}
              aria-expanded={showThemePicker}
              aria-controls="study-room-theme-picker"
              aria-label={`Room theme: ${activeTheme.name}`}
              title={`Theme: ${activeTheme.name}`}
              className={`pixel-btn min-h-[36px] sm:min-h-[38px] px-1.5 sm:px-2.5 py-1 border rounded-lg font-mono text-[11px] font-bold inline-flex items-center justify-center sm:gap-1 min-w-0 ${
                showThemePicker
                  ? 'bg-[#FAF8F5] text-[#2D3142] border-[#2D3142]'
                  : 'bg-[#24283F]/90 text-[#FAF8F5] border-[#FAF8F5]/35 hover:bg-[#313757]'
              }`}
            >
              <Palette className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" style={{ color: showThemePicker ? '#2D3142' : activeTheme.chrome.accentSoft }} />
              <span className="hidden sm:inline truncate">{activeTheme.shortName}</span>
            </button>

            <button
              type="button"
              id="room-sky-btn"
              onClick={handleCycleSky}
              aria-label={`Time of day: ${activeTheme.labels.skyButtonLabels[sky]}`}
              title={`Time of day: ${activeTheme.labels.skyButtonLabels[sky]}`}
              className="pixel-btn min-h-[36px] sm:min-h-[38px] px-1.5 sm:px-2.5 py-1 bg-[#24283F]/90 hover:bg-[#313757] border border-[#FAF8F5]/35 rounded-lg font-mono text-[11px] font-bold text-[#FAF8F5] inline-flex items-center justify-center sm:gap-1 min-w-0"
            >
              <SunMoon className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-[#F8C390] shrink-0" />
              <span className="hidden sm:inline truncate">{activeTheme.labels.skyButtonLabels[sky]}</span>
            </button>

            <button
              type="button"
              id="room-lamp-btn"
              onClick={handleToggleLamp}
              aria-pressed={lampOn}
              aria-label={`Toggle ${activeTheme.labels.lampLabel}`}
              title={activeTheme.labels.lampLabel}
              className={`pixel-btn min-h-[36px] sm:min-h-[38px] px-1.5 sm:px-2.5 py-1 border rounded-lg font-mono text-[11px] font-bold inline-flex items-center justify-center sm:gap-1 min-w-0 ${
                lampOn
                  ? 'bg-[#F8C390] text-[#2D3142] border-[#2D3142]'
                  : 'bg-[#24283F]/90 text-[#FAF8F5] border-[#FAF8F5]/35 hover:bg-[#313757]'
              }`}
            >
              <LampDesk className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />
              <span className="hidden sm:inline truncate">{activeTheme.labels.lampLabel}</span>
            </button>

            <button
              type="button"
              id="room-lights-btn"
              onClick={handleToggleFairyLights}
              aria-pressed={fairyLightsOn}
              aria-label={`Toggle ${activeTheme.labels.lightsLabel}`}
              title={activeTheme.labels.lightsLabel}
              className={`pixel-btn min-h-[36px] sm:min-h-[38px] px-1.5 sm:px-2.5 py-1 border rounded-lg font-mono text-[11px] font-bold inline-flex items-center justify-center sm:gap-1 min-w-0 ${
                fairyLightsOn
                  ? 'bg-[#CADBFB] text-[#2D3142] border-[#2D3142]'
                  : 'bg-[#24283F]/90 text-[#FAF8F5] border-[#FAF8F5]/35 hover:bg-[#313757]'
              }`}
            >
              <Sparkles className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />
              <span className="hidden sm:inline truncate">{activeTheme.labels.lightsLabel}</span>
            </button>

            <button
              type="button"
              id="room-rain-btn"
              onClick={() => {
                playMechanicalClick(soundEnabled);
                onToggleAmbient();
                announce(
                  ambientNoise
                    ? activeTheme.labels.rainOffToast
                    : activeTheme.labels.rainOnToast
                );
              }}
              aria-pressed={ambientNoise}
              aria-label={`Toggle ${activeTheme.labels.rainLabel}`}
              title={activeTheme.labels.rainLabel}
              className={`pixel-btn min-h-[36px] sm:min-h-[38px] px-1.5 sm:px-2.5 py-1 border rounded-lg font-mono text-[11px] font-bold inline-flex items-center justify-center sm:gap-1 min-w-0 ${
                ambientNoise
                  ? 'bg-[#7FB685] text-[#2D3142] border-[#2D3142]'
                  : 'bg-[#24283F]/90 text-[#FAF8F5] border-[#FAF8F5]/35 hover:bg-[#313757]'
              }`}
            >
              <CloudRain className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />
              <span className="hidden sm:inline truncate">{activeTheme.labels.rainLabel}</span>
            </button>

            <button
              type="button"
              id="room-walk-btn"
              onClick={handleTellPetToWalk}
              aria-label={`Move ${pet.name} around the room`}
              title={`Tell ${pet.name} to walk around the room (or click the floor / use arrow keys)`}
              className={`pixel-btn min-h-[36px] sm:min-h-[38px] px-1.5 sm:px-2.5 py-1 border rounded-lg font-mono text-[11px] font-bold inline-flex items-center justify-center sm:gap-1 min-w-0 ${
                isPetWalking
                  ? 'bg-[#F8C390] text-[#2D3142] border-[#2D3142]'
                  : 'bg-[#24283F]/90 text-[#FAF8F5] border-[#FAF8F5]/35 hover:bg-[#313757]'
              }`}
            >
              <Footprints className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />
              <span className="hidden sm:inline truncate">Walk</span>
            </button>

            <button
              type="button"
              id="room-native-fullscreen-btn"
              onClick={handleToggleNativeFullscreen}
              title={isNativeFullscreen ? 'Exit browser fullscreen' : 'Expand browser fullscreen'}
              aria-label={isNativeFullscreen ? 'Exit browser fullscreen' : 'Enter browser fullscreen'}
              className="hidden md:inline-flex pixel-btn min-h-[38px] min-w-[38px] px-2.5 py-1.5 bg-[#24283F]/90 hover:bg-[#313757] border border-[#FAF8F5]/35 rounded-lg text-[#FAF8F5] items-center justify-center"
            >
              {isNativeFullscreen ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
            </button>

            <button
              type="button"
              id="exit-study-room-btn"
              onClick={handleExitRoom}
              className="hidden md:inline-flex pixel-btn min-h-[38px] px-3 py-1.5 bg-[#FAF8F5] hover:bg-[#F2EFE9] border-2 border-[#2D3142] rounded-lg font-mono text-xs font-bold text-[#2D3142] items-center gap-1.5 pixel-shadow-sm"
            >
              <X className="w-4 h-4" />
              <span>{mode === 'quest' ? 'Exit Zen' : 'Exit Room'}</span>
            </button>
          </div>
        </div>

        {/* Interactive 5-Theme Visual Switcher Drawer (floats over scene) */}
        {showThemePicker && (
          <div
            id="study-room-theme-picker"
            style={{ backgroundColor: activeTheme.chrome.headerBg }}
            className="pointer-events-auto max-w-6xl mx-auto mt-2 p-3 rounded-xl border border-[#FAF8F5]/25 backdrop-blur-md shadow-2xl"
          >
            <div className="flex items-center justify-between mb-2">
              <span className="font-mono text-[11px] font-bold text-[#FAF8F5]">
                Choose Study Room Environment (5 Themes)
              </span>
              <button
                type="button"
                onClick={() => setShowThemePicker(false)}
                className="font-mono text-[11px] px-2 py-0.5 rounded-md border border-[#FAF8F5]/30 text-[#FAF8F5]/85 hover:bg-[#FAF8F5]/10"
              >
                Close
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 max-h-[42dvh] overflow-y-auto no-scrollbar pr-0.5">
              {STUDY_ROOM_THEMES.map((theme) => {
                const isSelected = theme.id === activeTheme.id;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    id={`study-room-theme-option-${theme.id}`}
                    onClick={() => handleSelectTheme(theme.id)}
                    aria-pressed={isSelected}
                    className={`pixel-btn text-left p-2 rounded-xl border-2 transition-all flex flex-col gap-1.5 ${
                      isSelected
                        ? 'bg-[#FAF8F5] text-[#2D3142] border-[#2D3142] ring-2 ring-[#7FB685]'
                        : 'bg-[#1F2337]/90 hover:bg-[#2A2F4A] text-[#FAF8F5] border-[#FAF8F5]/25'
                    }`}
                  >
                    <div className="relative w-full aspect-video rounded-md overflow-hidden border border-[#2D3142] bg-[#161928]">
                      {theme.renderScene({
                        sky,
                        lampOn: true,
                        lightsOn: true,
                        ambientNoise: false,
                        showVinyl: true,
                        isMusicPlaying: false,
                        idPrefix: `thumb-${theme.id}`,
                      })}
                      {isSelected && (
                        <span className="absolute top-1 right-1 w-5 h-5 rounded-full bg-[#7FB685] border border-[#2D3142] flex items-center justify-center text-[#2D3142]">
                          <Check className="w-3 h-3 stroke-[3]" />
                        </span>
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-mono text-xs font-bold truncate">
                          {theme.name}
                        </span>
                        <span className="flex items-center gap-0.5 shrink-0" aria-hidden="true">
                          {theme.swatchColors.map((hex, i) => (
                            <span
                              key={i}
                              className="w-2 h-2 rounded-2xs border border-black/30"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </span>
                      </div>
                      <p
                        className={`font-sans text-[10px] leading-snug line-clamp-2 mt-0.5 ${
                          isSelected ? 'text-[#2D3142]/75' : 'text-[#FAF8F5]/70'
                        }`}
                      >
                        {theme.tagline}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </header>

      {/* ===================================================================== */}
      {/* 3. FLOATING BOTTOM DECK + QUEST ZEN HUD (Overlays bottom without shrinking) */}
      {/* ===================================================================== */}
      <footer
        className="absolute bottom-0 inset-x-0 z-20 pointer-events-none px-2.5 pt-4 pb-[max(0.65rem,env(safe-area-inset-bottom))] sm:px-5 sm:pb-3 space-y-2 max-h-[65dvh] overflow-y-auto no-scrollbar bg-gradient-to-t from-black/60 via-black/20 to-transparent"
      >
        {/* Expandable Subtasks Drawer during Quest Zen Mode */}
        {mode === 'quest' && activeTask && totalSubtasks > 0 && showSubtasksDrawer && (
          <div className="pointer-events-auto max-w-3xl mx-auto bg-[#FAF8F5]/95 text-[#2D3142] border-2 border-[#2D3142] rounded-xl p-3 pixel-shadow max-h-40 sm:max-h-48 overflow-y-auto no-scrollbar space-y-2">
            <div className="flex items-center justify-between font-mono text-xs font-bold border-b border-[#2D3142]/20 pb-1.5">
              <span>
                Quest Subtasks ({doneSubtasks}/{totalSubtasks})
              </span>
              <button
                type="button"
                onClick={() => setShowSubtasksDrawer(false)}
                className="min-h-[32px] px-2 font-mono text-[11px] underline text-[#2D3142]/75"
              >
                Hide
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {activeTask.subtasks.map((sub) => (
                <button
                  type="button"
                  key={sub.id}
                  onClick={() => {
                    if (!sub.completed) playQuestComplete(soundEnabled);
                    else playMechanicalClick(soundEnabled);
                    onToggleSubtask?.(activeTask.id, sub.id);
                  }}
                  className={`pixel-btn min-h-[44px] sm:min-h-[40px] text-left px-2.5 py-1.5 border border-[#2D3142] rounded-md font-sans text-xs flex items-center gap-2 ${
                    sub.completed
                      ? 'bg-[#E4DFD5] text-[#2D3142]/60 line-through'
                      : 'bg-[#FAF8F5] hover:bg-[#CADBFB] text-[#2D3142]'
                  }`}
                >
                  <span
                    className={`w-4 h-4 rounded-xs border border-[#2D3142] flex items-center justify-center shrink-0 ${
                      sub.completed ? 'bg-[#7FB685]' : 'bg-white'
                    }`}
                  >
                    {sub.completed && <Check className="w-3 h-3 stroke-[3]" />}
                  </span>
                  <span className="truncate flex-1">{sub.title}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Quest Live HUD Card (Only when launched from Focus Quest Zen Mode) */}
        {mode === 'quest' && questConfig && currentPhase && (
          <div className="pointer-events-auto max-w-4xl mx-auto bg-[#FAF8F5]/95 text-[#2D3142] border-2 border-[#2D3142] rounded-xl p-2.5 sm:p-3.5 pixel-shadow flex flex-col lg:flex-row lg:items-center justify-between gap-2 sm:gap-3">
            {/* Quest Info & Countdown / Zen Flow Display */}
            <div className="flex items-center justify-between gap-2.5 sm:gap-4 min-w-0 flex-1">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1 sm:gap-1.5 font-mono text-[10px] sm:text-[11px] text-[#2D3142]/75">
                  <span className="font-bold text-[#35693F]">
                    {zenTimerCompleted
                      ? 'Session Complete'
                      : currentPhase.type === 'focus'
                      ? 'Focus'
                      : 'Break'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {currentPhaseIndex + 1}/{questConfig.phases.length}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {zenTimerCompleted
                      ? 'Safe to exit'
                      : exitStatus.reason === 'all_subtasks_done'
                      ? 'All subtasks done'
                      : currentPhase.type === 'break'
                      ? 'Break · Safe to pause'
                      : isTimerRunning
                      ? 'Locked in'
                      : 'Paused'}
                  </span>
                </div>
                <div className="font-mono text-xs sm:text-base font-bold text-[#2D3142] truncate">
                  {questConfig.title}
                </div>
              </div>

              {/* Timer readout + Digits/Flow switcher */}
              {!zenTimerCompleted && (
                <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
                  {!zenTimerMode ? (
                    <div className="font-mono text-xl sm:text-3xl font-black tabular-nums text-[#2D3142] bg-[#EBF3EC] border-2 border-[#2D3142] rounded-lg px-2.5 sm:px-3 py-1">
                      {formatMMSS(phaseSecondsLeft)}
                    </div>
                  ) : (
                    <div className="w-28 sm:w-52 bg-[#EBF3EC] border-2 border-[#2D3142] rounded-lg px-2 sm:px-2.5 py-1.5 space-y-1">
                      <div className="flex items-center justify-between font-mono text-[10px] font-bold text-[#2D3142] tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <Wind className="w-3 h-3 text-[#35693F]" />
                          <span>~{Math.max(1, Math.ceil(phaseSecondsLeft / 60))}m</span>
                        </span>
                        <span>{Math.round(currentPhaseRatio * 100)}%</span>
                      </div>
                      <div className="w-full h-2 bg-[#FAF8F5] border border-[#2D3142] rounded-xs overflow-hidden">
                        <div
                          className="h-full bg-[#7FB685] transition-all duration-1000 ease-linear"
                          style={{ width: `${Math.round(currentPhaseRatio * 100)}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {onToggleZenTimerMode && (
                    <button
                      type="button"
                      id="study-room-timer-style-btn"
                      onClick={() => {
                        playMechanicalClick(soundEnabled);
                        onToggleZenTimerMode();
                      }}
                      title="Switch between countdown digits and soft zen bar"
                      className="pixel-btn min-h-[44px] sm:min-h-[40px] px-2.5 py-1 bg-[#F2EFE9] hover:bg-[#CADBFB] border border-[#2D3142] rounded-lg font-mono text-[11px] font-bold text-[#2D3142] whitespace-nowrap shrink-0"
                    >
                      {zenTimerMode ? 'Digits' : 'Flow'}
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Quest Action Buttons */}
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
              {zenTimerCompleted ? (
                <button
                  type="button"
                  id="study-room-safe-exit-claim-btn"
                  onClick={handleConfirmCompleteAndExit}
                  className="pixel-btn min-h-[44px] sm:min-h-[40px] px-4 py-1.5 bg-[#7FB685] hover:bg-[#A3CFAB] border-2 border-[#2D3142] rounded-lg font-mono text-xs font-bold text-[#2D3142] inline-flex items-center gap-1.5 pixel-shadow-sm whitespace-nowrap shrink-0"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Exit Safely &amp; Claim Rewards</span>
                </button>
              ) : (
                <>
                  {activeTask && totalSubtasks > 0 && (
                    <button
                      type="button"
                      id="study-room-subtasks-btn"
                      onClick={() => {
                        playMechanicalClick(soundEnabled);
                        setShowSubtasksDrawer((prev) => !prev);
                      }}
                      className="pixel-btn min-h-[44px] sm:min-h-[40px] px-2.5 sm:px-3 py-1.5 bg-[#F2EFE9] hover:bg-[#CADBFB] border-2 border-[#2D3142] rounded-lg font-mono text-xs font-bold text-[#2D3142] inline-flex items-center gap-1 tabular-nums whitespace-nowrap shrink-0"
                    >
                      <ListChecks className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {doneSubtasks}/{totalSubtasks}
                      </span>
                      {showSubtasksDrawer ? (
                        <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    id="study-room-quest-toggle-btn"
                    onClick={onToggleTimer}
                    className={`pixel-btn flex-1 sm:flex-initial min-h-[44px] sm:min-h-[40px] px-3 sm:px-3.5 py-1.5 border-2 border-[#2D3142] rounded-lg font-mono text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 ${
                      isTimerRunning
                        ? 'bg-[#F8C390] hover:bg-[#F4A261] text-[#2D3142]'
                        : 'bg-[#7FB685] hover:bg-[#A3CFAB] text-[#2D3142]'
                    }`}
                  >
                    {isTimerRunning ? (
                      <>
                        <Pause className="w-3.5 h-3.5 shrink-0" />
                        <span>Pause</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5 fill-current shrink-0" />
                        <span>Resume</span>
                      </>
                    )}
                  </button>

                  {onAddFiveMin && (
                    <button
                      type="button"
                      id="study-room-add-five-btn"
                      onClick={onAddFiveMin}
                      className="pixel-btn min-h-[44px] sm:min-h-[40px] px-2.5 py-1.5 bg-[#F2EFE9] hover:bg-[#FAF8F5] border-2 border-[#2D3142] rounded-lg font-mono text-xs font-bold text-[#2D3142] whitespace-nowrap shrink-0"
                    >
                      +5m
                    </button>
                  )}

                  {currentPhase.type === 'break' && onAdvancePhase && (
                    <button
                      type="button"
                      id="study-room-advance-btn"
                      onClick={onAdvancePhase}
                      className="pixel-btn min-h-[44px] sm:min-h-[40px] px-2.5 sm:px-3 py-1.5 bg-[#CADBFB] hover:bg-[#B4C5E4] border-2 border-[#2D3142] rounded-lg font-mono text-xs font-bold text-[#2D3142] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      <FastForward className="w-3.5 h-3.5 shrink-0" />
                      <span>Next Focus</span>
                    </button>
                  )}

                  {activeTask && !activeTask.completed && (
                    <button
                      type="button"
                      id="study-room-task-done-btn"
                      onClick={() => {
                        if (exitStatus.reason === 'all_subtasks_done' || totalSubtasks === 0) {
                          handleConfirmCompleteAndExit();
                        } else {
                          playMechanicalClick(soundEnabled);
                          setExitCooldownSec(0);
                          setShowExitGuardModal(true);
                        }
                      }}
                      className="pixel-btn min-h-[44px] sm:min-h-[40px] px-2.5 sm:px-3 py-1.5 bg-[#7FB685] hover:bg-[#A3CFAB] border-2 border-[#2D3142] rounded-lg font-mono text-xs font-bold text-[#2D3142] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {exitStatus.reason === 'all_subtasks_done' ? 'Exit Safely' : 'Task Done'}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    id="study-room-interrupt-btn"
                    onClick={handleExitRoom}
                    className="pixel-btn min-h-[44px] sm:min-h-[40px] px-2.5 sm:px-3 py-1.5 bg-[#FFF1E6] hover:bg-[#F8C390] border-2 border-[#2D3142] rounded-lg font-mono text-xs font-bold text-[#8E4E14] whitespace-nowrap shrink-0"
                  >
                    {currentPhase.type === 'break' ? 'Pause & Exit' : 'Leave'}
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {/* Maximized Spotify Playlist Drawer (5 songs at once per scroll) */}
        {showPlaylistDrawer && activeStation && (
          <div
            id="study-room-playlist-drawer"
            className="pointer-events-auto max-w-4xl mx-auto bg-[#1B1F33]/95 text-[#FAF8F5] border-2 border-[#CADBFB]/55 rounded-xl overflow-hidden pixel-shadow backdrop-blur-md"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[#22263B] border-b border-[#FAF8F5]/20">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <img
                  src={coverUrl || activeStation.coverUrl || cozyVinylFallback}
                  alt={activeStation.name}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-md border border-[#FAF8F5]/50 object-cover shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 font-mono text-xs font-bold text-[#FAF8F5] truncate">
                    <ListMusic className="w-3.5 h-3.5 text-[#7FB685] shrink-0" />
                    <span className="truncate">{activeStation.name}</span>
                    <span className="font-mono text-[10px] font-bold px-1.5 py-0.2 bg-[#2E3452] border border-[#FAF8F5]/25 rounded-xs text-[#CADBFB] shrink-0">
                      {playlistTracks.length} songs · 5/scroll
                    </span>
                  </div>
                  <div className="font-mono text-[10px] text-[#CADBFB] truncate">
                    {currentTrack
                      ? `♪ ${currentTrack.name} — ${currentTrack.artist}`
                      : playlistTracks[0]
                      ? `Up next: ${playlistTracks[0].name} — ${playlistTracks[0].artist}`
                      : activeStation.curator}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {onToggleShuffle && (
                  <button
                    type="button"
                    id="study-room-drawer-shuffle-btn"
                    onClick={() => {
                      onToggleShuffle();
                      announce(isShuffled ? 'Shuffle disabled' : 'Playlist shuffled');
                    }}
                    className={`pixel-btn min-h-[34px] px-2.5 py-1 border rounded-lg font-mono text-[11px] font-bold inline-flex items-center gap-1 ${
                      isShuffled
                        ? 'bg-[#F8C390] text-[#2D3142] border-[#2D3142]'
                        : 'bg-[#2E3452] hover:bg-[#3A4166] text-[#FAF8F5] border-[#FAF8F5]/30'
                    }`}
                  >
                    <Shuffle className="w-3 h-3" />
                    <span>{isShuffled ? 'Shuffled' : 'Shuffle'}</span>
                  </button>
                )}
                {onStepTrack && (
                  <button
                    type="button"
                    onClick={() => onStepTrack(1)}
                    className="pixel-btn min-h-[34px] px-2.5 py-1 bg-[#2E3452] hover:bg-[#3A4166] border border-[#FAF8F5]/30 rounded-lg font-mono text-[11px] font-bold text-[#FAF8F5] inline-flex items-center gap-1"
                  >
                    <SkipForward className="w-3 h-3" />
                    <span>Next</span>
                  </button>
                )}
                <button
                  type="button"
                  id="study-room-playlist-minimize-btn"
                  onClick={() => {
                    playMechanicalClick(soundEnabled);
                    setShowPlaylistDrawer(false);
                  }}
                  aria-label="Minimize playlist drawer"
                  className="pixel-btn min-h-[34px] px-2.5 py-1 bg-[#2E3452] hover:bg-[#3A4166] border border-[#FAF8F5]/30 rounded-lg font-mono text-[11px] font-bold text-[#FAF8F5] inline-flex items-center gap-1"
                >
                  <Minimize2 className="w-3 h-3" />
                  <span>Minimize</span>
                </button>
              </div>
            </div>

            {isLoadingTracks ? (
              <div className="h-[240px] flex items-center justify-center font-mono text-xs text-[#CADBFB]">
                Loading playlist songs...
              </div>
            ) : playlistTracks.length === 0 ? (
              <div className="h-[110px] flex items-center justify-center px-4 text-center font-sans text-xs text-[#FAF8F5]/75">
                Tracklist unavailable for this playlist right now. Playback controls remain active below.
              </div>
            ) : (
              <div className="h-[240px] overflow-y-auto no-scrollbar divide-y divide-[#FAF8F5]/10 snap-y snap-mandatory">
                {playlistTracks.map((track, idx) => {
                  const isCurrent = Boolean(
                    currentTrack &&
                      ((currentTrack.uri && track.uri === currentTrack.uri) ||
                        (currentTrack.name === track.name && currentTrack.artist === track.artist))
                  );
                  return (
                    <button
                      key={`${track.id}-${idx}`}
                      type="button"
                      onClick={() => {
                        onPlayTrack?.(track);
                        announce(`Playing ${track.name}`);
                      }}
                      className={`w-full h-[48px] px-3 flex items-center justify-between gap-2.5 text-left snap-start transition-colors shrink-0 ${
                        isCurrent
                          ? 'bg-[#CADBFB] text-[#2D3142]'
                          : 'bg-[#1B1F33]/80 hover:bg-[#2E3452] text-[#FAF8F5]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <span
                          className={`w-6 font-mono text-[11px] font-bold tabular-nums shrink-0 text-center ${
                            isCurrent ? 'text-[#2D3142]' : 'text-[#CADBFB]/80'
                          }`}
                        >
                          {isCurrent && isMusicPlaying ? (
                            <Disc3 className="w-3.5 h-3.5 text-[#35693F] animate-spin mx-auto" />
                          ) : (
                            String(idx + 1).padStart(2, '0')
                          )}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="font-mono text-xs font-bold truncate leading-tight">
                            {track.name}
                          </div>
                          <div
                            className={`font-sans text-[11px] truncate leading-tight ${
                              isCurrent ? 'text-[#2D3142]/80' : 'text-[#FAF8F5]/70'
                            }`}
                          >
                            {track.artist}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {isCurrent && (
                          <span className="font-mono text-[9px] font-bold px-1.5 py-0.5 bg-[#7FB685] border border-[#2D3142] rounded-xs text-[#2D3142] uppercase">
                            {isMusicPlaying ? 'Playing' : 'Selected'}
                          </span>
                        )}
                        <span
                          className={`font-mono text-[11px] tabular-nums ${
                            isCurrent ? 'text-[#2D3142]/80' : 'text-[#CADBFB]/75'
                          }`}
                        >
                          {formatTrackDuration(track.durationMs)}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Optional Inline Custom Link Bar inside Study Room */}
        {onLoadLink && showLinkForm && (
          <form
            id="study-room-link-form"
            onSubmit={(e) => {
              e.preventDefault();
              const res = onLoadLink(roomLinkInput);
              if (res.ok) {
                setRoomLinkInput('');
                setRoomLinkError(null);
                setShowLinkForm(false);
                announce('Loaded custom music link onto deck');
              } else {
                setRoomLinkError(res.error || 'Enter a valid Spotify playlist, album, or track link.');
              }
            }}
            className="pointer-events-auto max-w-4xl mx-auto bg-[#1B1F33]/95 border border-[#CADBFB]/45 rounded-xl p-2.5 space-y-1.5 backdrop-blur-md"
          >
            <div className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Link2 className="w-3.5 h-3.5 text-[#CADBFB]/70 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  id="study-room-link-input"
                  value={roomLinkInput}
                  onChange={(e) => {
                    setRoomLinkInput(e.target.value);
                    if (roomLinkError) setRoomLinkError(null);
                  }}
                  placeholder="Paste Spotify playlist, album, or track link..."
                  className="w-full min-h-[38px] pl-8 pr-2.5 py-1 bg-[#141728] border border-[#FAF8F5]/30 rounded-lg font-mono text-xs text-[#FAF8F5] placeholder:text-[#FAF8F5]/45 focus:outline-none focus:border-[#CADBFB]"
                />
              </div>
              <button
                type="submit"
                id="study-room-link-submit-btn"
                className="pixel-btn min-h-[38px] px-3 py-1 bg-[#7FB685] hover:bg-[#A3CFAB] border border-[#2D3142] rounded-lg font-mono text-xs font-bold text-[#2D3142] shrink-0"
              >
                Load
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowLinkForm(false);
                  setRoomLinkError(null);
                }}
                aria-label="Close link input"
                className="pixel-btn min-h-[38px] min-w-[38px] bg-[#2E3452] border border-[#FAF8F5]/25 rounded-lg flex items-center justify-center text-[#FAF8F5] shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {roomLinkError && (
              <p className="font-mono text-[11px] text-[#F8C390]">{roomLinkError}</p>
            )}
          </form>
        )}

        {/* Spotify Focus Deck Mini Bar */}
        <div
          style={{ backgroundColor: activeTheme.chrome.deckBg }}
          className="pointer-events-auto max-w-4xl mx-auto border border-[#FAF8F5]/25 backdrop-blur-md rounded-xl px-2.5 sm:px-3 py-2 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2 sm:gap-3 shadow-xl"
        >
          {/* Primary Compact Row: Clickable Playlist Space + Current Song + Mobile Transport */}
          <div className="flex items-center justify-between gap-2 min-w-0 flex-1">
            <button
              type="button"
              id="study-room-playlist-space-btn"
              onClick={() => {
                playMechanicalClick(soundEnabled);
                if (activeStation) {
                  setShowPlaylistDrawer((prev) => !prev);
                } else if (onLoadLink) {
                  setShowLinkForm((prev) => !prev);
                }
              }}
              title={
                activeStation
                  ? showPlaylistDrawer
                    ? 'Minimize Spotify playlist'
                    : 'Maximize Spotify playlist (5 songs)'
                  : 'Paste a Spotify link'
              }
              className="flex items-center gap-2.5 min-w-0 flex-1 text-left rounded-lg p-1 -m-1 hover:bg-[#2E3452]/70 transition-colors group"
            >
              {showVinyl ? (
                <div className="relative w-10 h-10 rounded-full border-2 border-[#FAF8F5]/75 overflow-hidden shrink-0">
                  <img
                    src={coverUrl || activeStation?.coverUrl || cozyVinylFallback}
                    alt={activeStation?.name || 'Focus Deck'}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                    style={{
                      animation: 'spin 7s linear infinite',
                      animationPlayState: isMusicPlaying ? 'running' : 'paused',
                    }}
                  />
                  <span className="absolute inset-0 flex items-center justify-center pointer-events-none">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#FAF8F5] border border-[#2D3142]" />
                  </span>
                </div>
              ) : (
                <div className="w-10 h-10 rounded-lg border-2 border-[#FAF8F5]/75 overflow-hidden shrink-0">
                  <img
                    src={coverUrl || activeStation?.coverUrl || cozyVinylFallback}
                    alt={activeStation?.name || 'Focus Deck'}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              )}

              <div className="min-w-0 flex-1">
                <div className="font-mono text-[10px] text-[#CADBFB] flex items-center gap-1.5 truncate">
                  <span className="font-bold text-[#FAF8F5] truncate">
                    {activeStation ? activeStation.name : 'Focus Audio'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="shrink-0">
                    {activeStation
                      ? isMusicPlaying
                        ? showVinyl
                          ? '33⅓ RPM'
                          : 'Playing'
                        : 'Paused'
                      : 'No link'}
                  </span>
                  {playlistTracks.length > 0 && (
                    <>
                      <span aria-hidden="true" className="hidden sm:inline">·</span>
                      <span className="hidden sm:inline text-[#7FB685] font-bold shrink-0">
                        {playlistTracks.length} songs
                      </span>
                    </>
                  )}
                </div>
                <div className="font-mono text-xs font-bold text-[#FAF8F5] truncate flex items-center gap-1.5">
                  <Music className="w-3 h-3 text-[#7FB685] shrink-0" />
                  <span className="truncate group-hover:underline">
                    {activeStation
                      ? currentTrack
                        ? `${currentTrack.name} — ${currentTrack.artist}`
                        : playlistTracks[0]
                        ? `${playlistTracks[0].name} — ${playlistTracks[0].artist}`
                        : activeStation.name
                      : 'Tap to paste a Spotify link'}
                  </span>
                </div>
              </div>
            </button>

            {/* Mobile Transport + Maximize Playlist + Station Drawer Toggle */}
            <div className="flex sm:hidden items-center gap-1 shrink-0">
              {activeStation && (
                <>
                  <button
                    type="button"
                    onClick={() => (onStepTrack ? onStepTrack(-1) : onStepStation(-1))}
                    aria-label="Previous Spotify track"
                    className="pixel-btn min-h-[42px] min-w-[40px] bg-[#2E3452] hover:bg-[#3A4166] border border-[#FAF8F5]/35 rounded-lg flex items-center justify-center text-[#FAF8F5]"
                  >
                    <SkipBack className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={onToggleMusic}
                    aria-label={isMusicPlaying ? 'Pause Spotify' : 'Play Spotify'}
                    className={`pixel-btn min-h-[42px] px-2.5 py-1.5 border border-[#2D3142] rounded-lg font-mono text-xs font-bold inline-flex items-center gap-1 ${
                      isMusicPlaying
                        ? 'bg-[#F4A261] text-[#2D3142]'
                        : 'bg-[#7FB685] hover:bg-[#A3CFAB] text-[#2D3142]'
                    }`}
                  >
                    {isMusicPlaying ? (
                      <Pause className="w-4 h-4" />
                    ) : (
                      <Play className="w-4 h-4 fill-current" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => (onStepTrack ? onStepTrack(1) : onStepStation(1))}
                    aria-label="Next Spotify track"
                    className="pixel-btn min-h-[42px] min-w-[40px] bg-[#2E3452] hover:bg-[#3A4166] border border-[#FAF8F5]/35 rounded-lg flex items-center justify-center text-[#FAF8F5]"
                  >
                    <SkipForward className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      playMechanicalClick(soundEnabled);
                      setShowPlaylistDrawer((prev) => !prev);
                    }}
                    aria-label={showPlaylistDrawer ? 'Minimize playlist' : 'Maximize playlist'}
                    className={`pixel-btn min-h-[42px] min-w-[40px] border rounded-lg flex items-center justify-center ${
                      showPlaylistDrawer
                        ? 'bg-[#CADBFB] text-[#2D3142] border-[#2D3142]'
                        : 'bg-[#2E3452] text-[#FAF8F5] border-[#FAF8F5]/35'
                    }`}
                  >
                    {showPlaylistDrawer ? (
                      <Minimize2 className="w-4 h-4" />
                    ) : (
                      <Maximize2 className="w-4 h-4" />
                    )}
                  </button>
                </>
              )}
              {mode === 'quest' && (
                <button
                  type="button"
                  id="study-room-mobile-deck-toggle"
                  onClick={() => {
                    playMechanicalClick(soundEnabled);
                    setShowMobileDeckDrawer((prev) => !prev);
                  }}
                  aria-label={showMobileDeckDrawer ? 'Hide deck options' : 'Show deck options'}
                  aria-expanded={showMobileDeckDrawer}
                  className="pixel-btn min-h-[42px] min-w-[40px] bg-[#2E3452] border border-[#FAF8F5]/35 rounded-lg flex items-center justify-center text-[#CADBFB]"
                >
                  {showMobileDeckDrawer ? (
                    <ChevronDown className="w-4 h-4" />
                  ) : (
                    <ChevronUp className="w-4 h-4" />
                  )}
                </button>
              )}
            </div>
          </div>

          {/* Deck Option Strip + Paste Link + Playlist Maximize + Shuffle + Desktop Transport */}
          <div
            className={`${
              showMobileDeckDrawer ? 'flex' : 'hidden sm:flex'
            } flex-wrap items-center gap-1.5 sm:gap-2 shrink-0`}
          >
            {onToggleVinyl && (
              <button
                type="button"
                id="study-room-toggle-vinyl-btn"
                onClick={() => {
                  onToggleVinyl();
                  announce(showVinyl ? 'Vinyl turntable hidden' : 'Vinyl turntable shown');
                }}
                aria-pressed={showVinyl}
                className={`pixel-btn min-h-[40px] sm:min-h-[38px] px-2.5 py-1 border rounded-lg font-mono text-[11px] font-bold inline-flex items-center gap-1.5 ${
                  showVinyl
                    ? 'bg-[#CADBFB] text-[#2D3142] border-[#2D3142]'
                    : 'bg-[#2E3452] hover:bg-[#3A4166] text-[#FAF8F5] border-[#FAF8F5]/30'
                }`}
              >
                <Disc3 className="w-3 h-3 shrink-0" />
                <span>{showVinyl ? 'Vinyl: On' : 'Vinyl: Off'}</span>
              </button>
            )}

            {onLoadLink && (
              <button
                type="button"
                id="study-room-paste-link-btn"
                onClick={() => {
                  playMechanicalClick(soundEnabled);
                  setShowLinkForm((prev) => !prev);
                }}
                aria-expanded={showLinkForm}
                className={`pixel-btn min-h-[40px] sm:min-h-[38px] px-2.5 py-1 border rounded-lg font-mono text-[11px] font-bold inline-flex items-center gap-1.5 ${
                  showLinkForm
                    ? 'bg-[#CADBFB] text-[#2D3142] border-[#2D3142]'
                    : 'bg-[#2E3452] hover:bg-[#3A4166] text-[#FAF8F5] border-[#FAF8F5]/30'
                }`}
              >
                <Link2 className="w-3 h-3 shrink-0" />
                <span>Paste Link</span>
              </button>
            )}

            {stations.length > 1 &&
              stations.map((station) => {
                const selected = station.id === activeStation?.id;
                return (
                  <button
                    key={station.id}
                    type="button"
                    id={`study-room-station-${station.id}`}
                    onClick={() => {
                      onSelectStation(station.id);
                      announce(`Tuned deck to ${station.name}`);
                    }}
                    className={`pixel-btn min-h-[40px] sm:min-h-[38px] px-2.5 py-1 border rounded-lg font-mono text-[11px] font-bold inline-flex items-center gap-1.5 max-w-[140px] ${
                      selected
                        ? 'bg-[#CADBFB] text-[#2D3142] border-[#2D3142]'
                        : 'bg-[#2E3452] hover:bg-[#3A4166] text-[#FAF8F5] border-[#FAF8F5]/30'
                    }`}
                  >
                    <Disc3 className={`w-3 h-3 shrink-0 ${selected && isMusicPlaying ? 'animate-spin' : ''}`} />
                    <span className="truncate">{station.name}</span>
                  </button>
                );
              })}

            {activeStation && onToggleShuffle && playlistTracks.length > 1 && (
              <button
                type="button"
                id="study-room-shuffle-btn"
                onClick={() => {
                  onToggleShuffle();
                  announce(isShuffled ? 'Shuffle off' : 'Playlist shuffled');
                }}
                aria-pressed={isShuffled}
                className={`pixel-btn min-h-[40px] sm:min-h-[38px] px-2.5 py-1 border rounded-lg font-mono text-[11px] font-bold inline-flex items-center gap-1.5 ${
                  isShuffled
                    ? 'bg-[#F8C390] text-[#2D3142] border-[#2D3142]'
                    : 'bg-[#2E3452] hover:bg-[#3A4166] text-[#FAF8F5] border-[#FAF8F5]/30'
                }`}
              >
                <Shuffle className="w-3 h-3 shrink-0" />
                <span>{isShuffled ? 'Shuffled' : 'Shuffle'}</span>
              </button>
            )}

            {activeStation && (
              <button
                type="button"
                id="study-room-playlist-maximize-btn"
                onClick={() => {
                  playMechanicalClick(soundEnabled);
                  setShowPlaylistDrawer((prev) => !prev);
                }}
                aria-expanded={showPlaylistDrawer}
                title={showPlaylistDrawer ? 'Minimize playlist' : 'Maximize playlist (5 songs view)'}
                className={`pixel-btn min-h-[40px] sm:min-h-[38px] px-2.5 py-1 border rounded-lg font-mono text-[11px] font-bold inline-flex items-center gap-1.5 ${
                  showPlaylistDrawer
                    ? 'bg-[#CADBFB] text-[#2D3142] border-[#2D3142]'
                    : 'bg-[#2E3452] hover:bg-[#3A4166] text-[#FAF8F5] border-[#FAF8F5]/30'
                }`}
              >
                {showPlaylistDrawer ? (
                  <>
                    <Minimize2 className="w-3 h-3 shrink-0" />
                    <span>Minimize</span>
                  </>
                ) : (
                  <>
                    <Maximize2 className="w-3 h-3 shrink-0" />
                    <span>Playlist</span>
                  </>
                )}
              </button>
            )}

            {activeStation && (
              <div className="hidden sm:flex items-center gap-1.5 ml-1">
                <button
                  type="button"
                  id="study-room-music-prev-btn"
                  onClick={() => (onStepTrack ? onStepTrack(-1) : onStepStation(-1))}
                  aria-label={onStepTrack ? 'Previous song' : 'Previous station'}
                  className="pixel-btn min-h-[38px] min-w-[38px] bg-[#2E3452] hover:bg-[#3A4166] border border-[#FAF8F5]/35 rounded-lg flex items-center justify-center text-[#FAF8F5]"
                >
                  <SkipBack className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  id="study-room-music-toggle-btn"
                  onClick={onToggleMusic}
                  className={`pixel-btn min-h-[38px] px-3 py-1.5 border border-[#2D3142] rounded-lg font-mono text-xs font-bold inline-flex items-center gap-1.5 ${
                    isMusicPlaying
                      ? 'bg-[#F4A261] text-[#2D3142]'
                      : 'bg-[#7FB685] hover:bg-[#A3CFAB] text-[#2D3142]'
                  }`}
                >
                  {isMusicPlaying ? (
                    <>
                      <Pause className="w-4 h-4" />
                      <span>Pause</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4 fill-current" />
                      <span>{showVinyl ? 'Spin' : 'Play'}</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  id="study-room-music-next-btn"
                  onClick={() => (onStepTrack ? onStepTrack(1) : onStepStation(1))}
                  aria-label={onStepTrack ? 'Next song' : 'Next station'}
                  className="pixel-btn min-h-[38px] min-w-[38px] bg-[#2E3452] hover:bg-[#3A4166] border border-[#FAF8F5]/35 rounded-lg flex items-center justify-center text-[#FAF8F5]"
                >
                  <SkipForward className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        </div>
      </footer>

      {/* ===================================================================== */}
      {/* 4. ZEN COMMITMENT GUARD / SAFE EXIT MODAL (Quest Mode Only)           */}
      {/* ===================================================================== */}
      {mode === 'quest' && showExitGuardModal && (
        <div
          id="zen-exit-guard-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="zen-exit-guard-title"
          className="fixed inset-0 z-40 bg-[#141728]/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
        >
          <div className="w-full max-w-md bg-[#FAF8F5] text-[#2D3142] border-2 border-[#2D3142] rounded-xl p-4 sm:p-5 pixel-shadow-lg space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-1.5 font-mono text-xs font-bold text-[#2D3142]">
                  {exitStatus.isDone ? (
                    <CheckCircle2 className="w-4 h-4 text-[#35693F] shrink-0" />
                  ) : (
                    <Lock className="w-4 h-4 text-[#8E4E14] shrink-0" />
                  )}
                  <h2 id="zen-exit-guard-title" className="text-base font-bold">
                    {exitStatus.isDone ? 'Ready to Exit Safely' : 'Stay in Zen Focus'}
                  </h2>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs text-[#2D3142]/75 tabular-nums">
                  <span>{formatMMSS(exitStatus.remainingSeconds)} left in sprint</span>
                  {exitStatus.totalSubtasks > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>
                        {exitStatus.doneSubtasks}/{exitStatus.totalSubtasks} subtasks done
                      </span>
                    </>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowExitGuardModal(false)}
                aria-label="Stay in Zen Study Room"
                className="min-h-[36px] min-w-[36px] p-1.5 hover:bg-[#E4DFD5] border border-[#2D3142]/30 rounded-lg flex items-center justify-center text-[#2D3142]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="font-sans text-sm text-[#2D3142]/85 leading-relaxed">
              {exitStatus.isDone
                ? `All subtasks are complete. Finish and claim your rewards to exit Zen Mode safely, or pause for now.`
                : `${pet.name} is focusing alongside you. Stay until the timer or task finishes to keep your XP and treats intact.`}
            </p>

            {/* Primary Safe Options */}
            <div className="space-y-2">
              {!exitStatus.isDone && (
                <button
                  type="button"
                  id="zen-guard-stay-btn"
                  onClick={() => {
                    playMechanicalClick(soundEnabled);
                    setShowExitGuardModal(false);
                  }}
                  className="pixel-btn w-full min-h-[44px] px-4 py-2 bg-[#7FB685] hover:bg-[#A3CFAB] border-2 border-[#2D3142] rounded-lg font-mono text-xs font-bold text-[#2D3142] whitespace-nowrap"
                >
                  Stay &amp; Keep Focusing
                </button>
              )}

              {exitStatus.canMarkTaskDone && (
                <button
                  type="button"
                  id="zen-guard-complete-task-btn"
                  onClick={handleConfirmCompleteAndExit}
                  className={`pixel-btn w-full min-h-[44px] px-4 py-2 border-2 border-[#2D3142] rounded-lg font-mono text-xs font-bold text-[#2D3142] inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${
                    exitStatus.isDone
                      ? 'bg-[#7FB685] hover:bg-[#A3CFAB]'
                      : 'bg-[#CADBFB] hover:bg-[#B4C5E4]'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Complete Task &amp; Exit Safely</span>
                </button>
              )}

              {exitStatus.isDone && (
                <button
                  type="button"
                  id="zen-guard-pause-safe-btn"
                  onClick={handleConfirmBreakSafeExit}
                  className="pixel-btn w-full min-h-[44px] px-4 py-2 bg-[#F2EFE9] hover:bg-[#E4DFD5] border-2 border-[#2D3142] rounded-lg font-mono text-xs font-bold text-[#2D3142] whitespace-nowrap"
                >
                  Pause &amp; Exit Safely (No Penalty)
                </button>
              )}
            </div>

            {/* Early Exit Penalty Zone (only shown when neither task nor timer is done) */}
            {!exitStatus.isDone && (
              <div className="pt-3 border-t border-[#2D3142]/20 space-y-2.5">
                <div className="flex items-start gap-2 text-xs text-[#BA1A1A] font-sans">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <div className="font-mono font-bold text-[11px]">Early Exit Penalty</div>
                    <p className="text-[#2D3142]/80 leading-snug">
                      Leaving now forfeits the completion bonus,{' '}
                      {penaltyPreview.expLost > 0
                        ? `deducts ${penaltyPreview.expLost} EXP`
                        : 'drains focus energy'}
                      {penaltyPreview.treatsLost > 0
                        ? ` and ${penaltyPreview.treatsLost} ${speciesConfig.foodName.toLowerCase()}`
                        : ''}
                      , and leaves {pet.name} hungry.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  id="zen-guard-penalty-exit-btn"
                  disabled={exitCooldownSec > 0}
                  onClick={handleConfirmPenalizedExit}
                  className={`pixel-btn w-full min-h-[44px] px-4 py-2 border-2 rounded-lg font-mono text-xs font-bold tabular-nums whitespace-nowrap transition-colors ${
                    exitCooldownSec > 0
                      ? 'bg-[#E4DFD5] border-[#2D3142]/40 text-[#2D3142]/60 cursor-not-allowed'
                      : 'bg-[#FFF1F0] hover:bg-[#FFDAD6] border-[#BA1A1A] text-[#BA1A1A]'
                  }`}
                >
                  {exitCooldownSec > 0
                    ? `Reflect before leaving (${exitCooldownSec}s)...`
                    : penaltyPreview.expLost > 0
                    ? `Leave Early (-${penaltyPreview.expLost} XP${penaltyPreview.treatsLost > 0 ? ', -1 Treat' : ''})`
                    : 'Leave Early (Pet Becomes Hungry)'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
