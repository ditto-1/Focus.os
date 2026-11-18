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
} from 'lucide-react';
import {
  FocusQuestConfig,
  MusicStation,
  PetState,
  QuestPhase,
  TaskItem,
} from '../types';
import { getCurrentPetStage, PET_SPECIES_CONFIGS } from '../data/petEvolutions';
import { playChiptuneBeep, playMechanicalClick, playQuestComplete } from '../utils/audio';
import cozyVinylFallback from '../assets/images/cozy_vinyl_fallback_1795383353650.jpg';

export type StudyRoomSky = 'twilight' | 'midnight' | 'dusk' | 'dawn';

interface PixelStudyRoomProps {
  isOpen: boolean;
  onClose: () => void;
  mode: 'music' | 'quest';
  pet: PetState;
  soundEnabled: boolean;
  ambientNoise: boolean;
  onToggleAmbient: () => void;
  activeStation: MusicStation;
  stations: MusicStation[];
  isMusicPlaying: boolean;
  onToggleMusic: () => void;
  onSelectStation: (stationId: string) => void;
  onStepStation: (direction: -1 | 1) => void;
  coverUrl?: string;
  showVinyl?: boolean;
  onToggleVinyl?: () => void;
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
  activeTask?: TaskItem | null;
  onToggleSubtask?: (taskId: string, subtaskId: string) => void;
}

const SKY_ORDER: StudyRoomSky[] = ['twilight', 'midnight', 'dusk', 'dawn'];

const SKY_PALETTES: Record<
  StudyRoomSky,
  {
    label: string;
    skyTop: string;
    skyBottom: string;
    wallTint: string;
    floorTint: string;
    showStars: boolean;
    celestial: 'crescent' | 'fullmoon' | 'sunset' | 'sunbeams';
  }
> = {
  twilight: {
    label: 'Twilight',
    skyTop: '#262B4D',
    skyBottom: '#5D527C',
    wallTint: '#363A52',
    floorTint: '#4A3832',
    showStars: true,
    celestial: 'crescent',
  },
  midnight: {
    label: 'Midnight',
    skyTop: '#161930',
    skyBottom: '#2B325C',
    wallTint: '#292D42',
    floorTint: '#3D2E2A',
    showStars: true,
    celestial: 'fullmoon',
  },
  dusk: {
    label: 'Dusk',
    skyTop: '#6C597A',
    skyBottom: '#E9A089',
    wallTint: '#4B4457',
    floorTint: '#594238',
    showStars: false,
    celestial: 'sunset',
  },
  dawn: {
    label: 'Morning',
    skyTop: '#8FB9DC',
    skyBottom: '#FBE0B4',
    wallTint: '#62697D',
    floorTint: '#6B5242',
    showStars: false,
    celestial: 'sunbeams',
  },
};

const STUDY_NOTES = [
  'Single-task gently — one quiet block at a time.',
  'Unclench your jaw and drop your shoulders.',
  'Progress beats perfection. Keep steady pace.',
  'Hydrate first, then dive back into your flow.',
  'Small 10-minute bursts unlock big momentum.',
];

const RAIN_DROPS = [
  { x: 35, delay: '0s', h: 7 },
  { x: 46, delay: '0.35s', h: 6 },
  { x: 58, delay: '0.7s', h: 8 },
  { x: 69, delay: '0.18s', h: 6 },
  { x: 80, delay: '0.52s', h: 7 },
  { x: 91, delay: '0.88s', h: 6 },
  { x: 41, delay: '0.62s', h: 7 },
  { x: 63, delay: '0.96s', h: 6 },
  { x: 85, delay: '0.28s', h: 7 },
];

function formatMMSS(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const PixelStudyRoom: React.FC<PixelStudyRoomProps> = ({
  isOpen,
  onClose,
  mode,
  pet,
  soundEnabled,
  ambientNoise,
  onToggleAmbient,
  activeStation,
  stations,
  isMusicPlaying,
  onToggleMusic,
  onSelectStation,
  onStepStation,
  coverUrl,
  showVinyl = true,
  onToggleVinyl,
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
  activeTask,
  onToggleSubtask,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneScrollRef = useRef<HTMLDivElement | null>(null);
  const [sky, setSky] = useState<StudyRoomSky>('twilight');
  const [lampOn, setLampOn] = useState<boolean>(true);
  const [fairyLightsOn, setFairyLightsOn] = useState<boolean>(true);
  const [teaSips, setTeaSips] = useState<number>(0);
  const [noteIndex, setNoteIndex] = useState<number>(0);
  const [petHeartBurst, setPetHeartBurst] = useState<boolean>(false);
  const [showMobileDeckDrawer, setShowMobileDeckDrawer] = useState<boolean>(mode === 'music');
  const [roomToast, setRoomToast] = useState<string>(
    mode === 'quest'
      ? 'Zen Study Room · Swipe room & tap props to customize'
      : 'Pixel Study Room · Swipe room & tap turntable, window, or pet'
  );
  const [isNativeFullscreen, setIsNativeFullscreen] = useState<boolean>(false);
  const [showSubtasksDrawer, setShowSubtasksDrawer] = useState<boolean>(false);

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const announce = (msg: string) => {
    setRoomToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setRoomToast(
        mode === 'quest'
          ? `Zen Study Room · ${questConfig?.title || 'Focused Sprint'}`
          : `Now tuned to ${activeStation.name}`
      );
    }, 3600);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // On mobile portrait viewports, center the room panorama on the window, pet cushion, and turntable
  useEffect(() => {
    if (!isOpen) return;
    setShowMobileDeckDrawer(mode === 'music');
    const timer = setTimeout(() => {
      const el = sceneScrollRef.current;
      if (!el || typeof window === 'undefined') return;
      if (window.innerWidth < 768 && el.scrollWidth > el.clientWidth) {
        el.scrollLeft = Math.round((el.scrollWidth - el.clientWidth) * 0.3);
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

  // Escape key exits Study Room (when not in native fullscreen or after exiting)
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (document.fullscreenElement) {
          document.exitFullscreen?.().catch(() => {});
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const skyTheme = SKY_PALETTES[sky];
  const speciesConfig = PET_SPECIES_CONFIGS[pet.id] || PET_SPECIES_CONFIGS.sprout;
  const petStage = getCurrentPetStage(pet.id, pet.level);
  const customPetSprite =
    pet.customSpriteStages?.[`stage${petStage.stage}` as keyof typeof pet.customSpriteStages];

  const handleCycleSky = () => {
    playMechanicalClick(soundEnabled);
    const nextIdx = (SKY_ORDER.indexOf(sky) + 1) % SKY_ORDER.length;
    const nextSky = SKY_ORDER[nextIdx];
    setSky(nextSky);
    announce(`Window sky shifted to ${SKY_PALETTES[nextSky].label}`);
  };

  const handleToggleLamp = () => {
    playMechanicalClick(soundEnabled);
    setLampOn((prev) => {
      const next = !prev;
      announce(next ? 'Warm desk lamp switched on' : 'Desk lamp dimmed for stargazing');
      return next;
    });
  };

  const handleToggleFairyLights = () => {
    playMechanicalClick(soundEnabled);
    setFairyLightsOn((prev) => {
      const next = !prev;
      announce(next ? 'Fairy lights twinkling' : 'Fairy lights turned off');
      return next;
    });
  };

  const handleBrewTea = () => {
    playChiptuneBeep(587.33, soundEnabled);
    setTeaSips((prev) => prev + 1);
    announce(`Warm matcha brewed · Sip #${teaSips + 1} · Stay hydrated`);
  };

  const handleCycleStudyNote = () => {
    playMechanicalClick(soundEnabled);
    const next = (noteIndex + 1) % STUDY_NOTES.length;
    setNoteIndex(next);
    announce(`Notebook: "${STUDY_NOTES[next]}"`);
  };

  const handlePetInteract = () => {
    playChiptuneBeep(659.25, soundEnabled);
    setTimeout(() => playChiptuneBeep(880, soundEnabled), 90);
    setPetHeartBurst(true);
    setTimeout(() => setPetHeartBurst(false), 1200);
    const speech = isMusicPlaying
      ? `${pet.name} sways gently to ${activeStation.name}`
      : isTimerRunning
      ? `${pet.name}: "Quiet focus mode — right here beside you!"`
      : `${pet.name} gives your ankle a cheerful nudge!`;
    announce(speech);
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
    playMechanicalClick(soundEnabled);
    if (typeof document !== 'undefined' && document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
    onClose();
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
      aria-label="Interactive Pixel Study Room"
      className="fixed inset-0 h-[100dvh] z-50 bg-[#1B1E2E] text-[#FAF8F5] flex flex-col justify-between overflow-hidden select-none"
    >
      {/* ===================================================================== */}
      {/* 1. TOP FLOATING ROOM CONTROLS HUD (Unobstructed above mobile scene)   */}
      {/* ===================================================================== */}
      <header className="relative z-20 shrink-0 px-3 pt-[max(0.65rem,env(safe-area-inset-top))] pb-2 sm:p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 bg-[#16192C]/95 md:bg-transparent md:bg-gradient-to-b md:from-[#16192C]/90 md:via-[#16192C]/65 md:to-transparent border-b border-[#FAF8F5]/10 md:border-b-0">
        <div className="flex items-center justify-between gap-2 min-w-0 sm:flex-1">
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex items-center gap-2 font-mono text-xs sm:text-sm font-bold text-[#FAF8F5]">
              <span className="inline-block w-2 h-2 rounded-full bg-[#7FB685] shrink-0" />
              <span className="truncate">
                {mode === 'quest' ? 'Zen Study Room' : 'Pixel Study Room'}
              </span>
            </div>
            <p className="font-mono text-[11px] text-[#CADBFB] truncate">{roomToast}</p>
          </div>

          <button
            type="button"
            onClick={handleExitRoom}
            className="sm:hidden pixel-btn min-h-[44px] px-3 py-1.5 bg-[#FAF8F5] hover:bg-[#F2EFE9] border-2 border-[#2D3142] rounded-lg font-mono text-xs font-bold text-[#2D3142] inline-flex items-center gap-1 pixel-shadow-sm shrink-0"
          >
            <X className="w-4 h-4 shrink-0" />
            <span>{mode === 'quest' ? 'Exit Zen' : 'Exit'}</span>
          </button>
        </div>

        {/* Interactive Atmosphere Controls (44px mobile touch targets) */}
        <div className="grid grid-cols-4 sm:flex sm:flex-wrap items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            id="room-sky-btn"
            onClick={handleCycleSky}
            className="pixel-btn min-h-[44px] sm:min-h-[40px] px-2 sm:px-2.5 py-1.5 bg-[#24283F]/90 hover:bg-[#313757] border border-[#FAF8F5]/35 rounded-lg font-mono text-[11px] font-bold text-[#FAF8F5] inline-flex items-center justify-center gap-1 min-w-0"
          >
            <SunMoon className="w-3.5 h-3.5 text-[#F8C390] shrink-0" />
            <span className="truncate">{skyTheme.label}</span>
          </button>

          <button
            type="button"
            id="room-lamp-btn"
            onClick={handleToggleLamp}
            className={`pixel-btn min-h-[44px] sm:min-h-[40px] px-2 sm:px-2.5 py-1.5 border rounded-lg font-mono text-[11px] font-bold inline-flex items-center justify-center gap-1 ${
              lampOn
                ? 'bg-[#F8C390] text-[#2D3142] border-[#2D3142]'
                : 'bg-[#24283F]/90 text-[#FAF8F5] border-[#FAF8F5]/35 hover:bg-[#313757]'
            }`}
          >
            <LampDesk className="w-3.5 h-3.5 shrink-0" />
            <span>Lamp</span>
          </button>

          <button
            type="button"
            id="room-lights-btn"
            onClick={handleToggleFairyLights}
            className={`pixel-btn min-h-[44px] sm:min-h-[40px] px-2 sm:px-2.5 py-1.5 border rounded-lg font-mono text-[11px] font-bold inline-flex items-center justify-center gap-1 ${
              fairyLightsOn
                ? 'bg-[#CADBFB] text-[#2D3142] border-[#2D3142]'
                : 'bg-[#24283F]/90 text-[#FAF8F5] border-[#FAF8F5]/35 hover:bg-[#313757]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>Lights</span>
          </button>

          <button
            type="button"
            id="room-rain-btn"
            onClick={() => {
              playMechanicalClick(soundEnabled);
              onToggleAmbient();
              announce(ambientNoise ? 'Window rain cleared' : 'Soft rain outside window');
            }}
            className={`pixel-btn min-h-[44px] sm:min-h-[40px] px-2 sm:px-2.5 py-1.5 border rounded-lg font-mono text-[11px] font-bold inline-flex items-center justify-center gap-1 ${
              ambientNoise
                ? 'bg-[#7FB685] text-[#2D3142] border-[#2D3142]'
                : 'bg-[#24283F]/90 text-[#FAF8F5] border-[#FAF8F5]/35 hover:bg-[#313757]'
            }`}
          >
            <CloudRain className="w-3.5 h-3.5 shrink-0" />
            <span>Rain</span>
          </button>

          <button
            type="button"
            id="room-native-fullscreen-btn"
            onClick={handleToggleNativeFullscreen}
            title={isNativeFullscreen ? 'Exit browser fullscreen' : 'Expand browser fullscreen'}
            aria-label={isNativeFullscreen ? 'Exit browser fullscreen' : 'Enter browser fullscreen'}
            className="hidden sm:inline-flex pixel-btn min-h-[40px] min-w-[40px] px-2.5 py-1.5 bg-[#24283F]/90 hover:bg-[#313757] border border-[#FAF8F5]/35 rounded-lg text-[#FAF8F5] items-center justify-center"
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
            className="hidden sm:inline-flex pixel-btn min-h-[40px] px-3 py-1.5 bg-[#FAF8F5] hover:bg-[#F2EFE9] border-2 border-[#2D3142] rounded-lg font-mono text-xs font-bold text-[#2D3142] items-center gap-1.5 pixel-shadow-sm"
          >
            <X className="w-4 h-4" />
            <span>{mode === 'quest' ? 'Exit Zen' : 'Exit Room'}</span>
          </button>
        </div>
      </header>

      {/* ===================================================================== */}
      {/* 2. INTERACTIVE PIXEL ART ROOM SCENE (Pannable stage on mobile; full-bleed on md+) */}
      {/* ===================================================================== */}
      <div
        className="relative flex-1 min-h-0 md:flex-none md:absolute md:inset-0 md:z-0 bg-[#161928]"
        style={{ containerType: 'size' }}
      >
        <div
          ref={sceneScrollRef}
          className="w-full h-full overflow-x-auto overflow-y-auto md:overflow-hidden touch-auto no-scrollbar flex items-start md:items-center md:justify-center"
        >
          <div
            className="relative shrink-0"
            style={{
              width: 'max(100cqw, 177.78cqh)',
              height: 'max(100cqh, 56.25cqw)',
            }}
          >
          <svg
            viewBox="0 0 320 180"
            preserveAspectRatio="none"
            shapeRendering="crispEdges"
            className="w-full h-full block"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="studyRoomSkyGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={skyTheme.skyTop} />
                <stop offset="100%" stopColor={skyTheme.skyBottom} />
              </linearGradient>
              <linearGradient id="lampConeGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#FFE19C" stopOpacity="0.48" />
                <stop offset="100%" stopColor="#F4A261" stopOpacity="0.06" />
              </linearGradient>
              <clipPath id="windowGlassClip">
                <rect x="30" y="28" width="68" height="62" />
              </clipPath>
            </defs>

            {/* BACK WALL */}
            <rect x="0" y="0" width="320" height="132" fill={skyTheme.wallTint} />
            {/* Subtle warm wallpaper paneling when lamp is on */}
            {lampOn && (
              <rect x="0" y="0" width="320" height="132" fill="#F8C390" opacity="0.1" />
            )}
            {/* Subtle vertical plank texture */}
            <rect x="14" y="0" width="1" height="132" fill="#202336" opacity="0.28" />
            <rect x="122" y="0" width="1" height="132" fill="#202336" opacity="0.28" />
            <rect x="218" y="0" width="1" height="132" fill="#202336" opacity="0.28" />
            <rect x="302" y="0" width="1" height="132" fill="#202336" opacity="0.28" />
            {/* Wall baseboard */}
            <rect x="0" y="124" width="320" height="8" fill="#5E4639" />
            <rect x="0" y="124" width="320" height="2" fill="#816350" />
            <rect x="0" y="131" width="320" height="1" fill="#2D3142" />

            {/* WOODEN FLOOR */}
            <rect x="0" y="132" width="320" height="48" fill={skyTheme.floorTint} />
            {lampOn && (
              <rect x="0" y="132" width="320" height="48" fill="#F4A261" opacity="0.08" />
            )}
            <rect x="0" y="142" width="320" height="1" fill="#2D3142" opacity="0.35" />
            <rect x="0" y="153" width="320" height="1" fill="#2D3142" opacity="0.35" />
            <rect x="0" y="165" width="320" height="1" fill="#2D3142" opacity="0.35" />
            {/* Floor board joins */}
            <rect x="52" y="132" width="1" height="10" fill="#2D3142" opacity="0.3" />
            <rect x="148" y="143" width="1" height="10" fill="#2D3142" opacity="0.3" />
            <rect x="94" y="154" width="1" height="11" fill="#2D3142" opacity="0.3" />
            <rect x="242" y="143" width="1" height="10" fill="#2D3142" opacity="0.3" />

            {/* WOVEN STUDY RUG */}
            <rect x="46" y="144" width="128" height="26" fill="#E6DDD0" />
            <rect x="48" y="146" width="124" height="22" fill="#CADBFB" opacity="0.65" />
            <rect x="52" y="149" width="116" height="16" fill="#7FB685" opacity="0.55" />
            <rect x="46" y="144" width="128" height="1" fill="#2D3142" />
            <rect x="46" y="169" width="128" height="1" fill="#2D3142" />
            {/* Rug tassels */}
            <rect x="43" y="146" width="3" height="2" fill="#FAF8F5" />
            <rect x="43" y="151" width="3" height="2" fill="#FAF8F5" />
            <rect x="43" y="156" width="3" height="2" fill="#FAF8F5" />
            <rect x="43" y="161" width="3" height="2" fill="#FAF8F5" />
            <rect x="43" y="166" width="3" height="2" fill="#FAF8F5" />
            <rect x="174" y="146" width="3" height="2" fill="#FAF8F5" />
            <rect x="174" y="151" width="3" height="2" fill="#FAF8F5" />
            <rect x="174" y="156" width="3" height="2" fill="#FAF8F5" />
            <rect x="174" y="161" width="3" height="2" fill="#FAF8F5" />
            <rect x="174" y="166" width="3" height="2" fill="#FAF8F5" />

            {/* =============================================================== */}
            {/* WINDOW WITH DYNAMIC SKY & ANIMATED RAIN                         */}
            {/* =============================================================== */}
            {/* Window outer frame */}
            <rect x="25" y="23" width="78" height="72" fill="#2D3142" />
            <rect x="27" y="25" width="74" height="68" fill="#8B6851" />
            <rect x="29" y="27" width="70" height="64" fill="#2D3142" />

            {/* Sky Glass Scene */}
            <g clipPath="url(#windowGlassClip)">
              <rect x="30" y="28" width="68" height="62" fill="url(#studyRoomSkyGrad)" />

              {/* Stars at night / twilight */}
              {skyTheme.showStars && (
                <g>
                  <rect x="36" y="34" width="2" height="2" fill="#FAF8F5" className="pixel-twinkle-slow" />
                  <rect x="48" y="42" width="1" height="1" fill="#FFE6A7" />
                  <rect x="59" y="32" width="2" height="2" fill="#CADBFB" className="pixel-twinkle-offset" />
                  <rect x="74" y="48" width="1" height="1" fill="#FAF8F5" />
                  <rect x="88" y="37" width="2" height="2" fill="#FFE6A7" className="pixel-twinkle-slow" />
                  <rect x="42" y="57" width="1" height="1" fill="#CADBFB" />
                </g>
              )}

              {/* Celestial body */}
              {skyTheme.celestial === 'crescent' && (
                <g>
                  <rect x="78" y="33" width="9" height="9" fill="#FFF3C4" />
                  <rect x="81" y="33" width="6" height="6" fill={skyTheme.skyTop} />
                </g>
              )}
              {skyTheme.celestial === 'fullmoon' && (
                <g>
                  <rect x="76" y="33" width="10" height="10" fill="#FAF8F5" />
                  <rect x="78" y="35" width="2" height="2" fill="#DCE4F7" />
                  <rect x="82" y="39" width="2" height="2" fill="#DCE4F7" />
                </g>
              )}
              {skyTheme.celestial === 'sunset' && (
                <g>
                  <rect x="54" y="64" width="20" height="10" fill="#F8C390" />
                  <rect x="33" y="45" width="18" height="4" fill="#F4A261" opacity="0.6" />
                  <rect x="68" y="39" width="20" height="4" fill="#E8998D" opacity="0.6" />
                </g>
              )}
              {skyTheme.celestial === 'sunbeams' && (
                <g>
                  <rect x="77" y="33" width="11" height="11" fill="#FFF3B0" />
                  <rect x="34" y="41" width="18" height="5" fill="#FAF8F5" opacity="0.85" />
                  <rect x="38" y="38" width="10" height="3" fill="#FAF8F5" opacity="0.85" />
                  <rect x="62" y="52" width="20" height="5" fill="#FAF8F5" opacity="0.7" />
                </g>
              )}

              {/* Distant pixel rooftops / silhouette */}
              <rect x="30" y="75" width="18" height="15" fill="#20253A" />
              <rect x="46" y="70" width="22" height="20" fill="#1B2034" />
              <rect x="51" y="74" width="3" height="3" fill="#F8C390" opacity="0.85" />
              <rect x="57" y="74" width="3" height="3" fill="#F8C390" opacity="0.85" />
              <rect x="68" y="77" width="30" height="13" fill="#20253A" />
              {/* Distant cypress trees */}
              <rect x="34" y="69" width="6" height="6" fill="#355843" />
              <rect x="82" y="71" width="8" height="6" fill="#355843" />

              {/* Animated pixel rain outside when ambientNoise is ON */}
              {ambientNoise && (
                <g>
                  {RAIN_DROPS.map((drop, i) => (
                    <rect
                      key={i}
                      x={drop.x}
                      y="26"
                      width="1"
                      height={drop.h}
                      fill="#CADBFB"
                      className="pixel-rain-drop"
                      style={{ animationDelay: drop.delay }}
                    />
                  ))}
                </g>
              )}
            </g>

            {/* Window mullions (crossbars) */}
            <rect x="63" y="28" width="2" height="62" fill="#8B6851" />
            <rect x="30" y="58" width="68" height="2" fill="#8B6851" />
            {/* Cozy Sage Window Curtains */}
            <rect x="29" y="27" width="8" height="64" fill="#7FB685" />
            <rect x="35" y="27" width="2" height="64" fill="#5A8C61" />
            <rect x="91" y="27" width="8" height="64" fill="#7FB685" />
            <rect x="91" y="27" width="2" height="64" fill="#5A8C61" />
            {/* Curtain rod */}
            <rect x="21" y="21" width="86" height="2" fill="#2D3142" />
            {/* Window sill + mini succulent */}
            <rect x="22" y="94" width="84" height="5" fill="#A67C5E" />
            <rect x="22" y="98" width="84" height="2" fill="#2D3142" />
            <rect x="42" y="88" width="7" height="6" fill="#E08B5E" />
            <rect x="43" y="83" width="5" height="5" fill="#7FB685" />
            <rect x="45" y="81" width="2" height="2" fill="#A3CFAB" />

            {/* =============================================================== */}
            {/* FAIRY LIGHTS GARLAND (Click to toggle)                          */}
            {/* =============================================================== */}
            <path
              d="M 10 10 Q 80 26 160 12 Q 240 26 310 10"
              fill="none"
              stroke="#2D3142"
              strokeWidth="1.5"
            />
            {[
              { x: 24, y: 15, cls: 'pixel-twinkle-slow', c: '#FFE599' },
              { x: 56, y: 20, cls: 'pixel-twinkle-offset', c: '#F8C390' },
              { x: 92, y: 21, cls: 'pixel-twinkle-slow', c: '#CADBFB' },
              { x: 128, y: 16, cls: 'pixel-twinkle-offset', c: '#FFE599' },
              { x: 164, y: 13, cls: 'pixel-twinkle-slow', c: '#A3CFAB' },
              { x: 200, y: 18, cls: 'pixel-twinkle-offset', c: '#FFE599' },
              { x: 238, y: 21, cls: 'pixel-twinkle-slow', c: '#F8C390' },
              { x: 274, y: 18, cls: 'pixel-twinkle-offset', c: '#CADBFB' },
              { x: 300, y: 13, cls: 'pixel-twinkle-slow', c: '#FFE599' },
            ].map((bulb, i) => (
              <g key={i}>
                <rect
                  x={bulb.x}
                  y={bulb.y}
                  width="3"
                  height="4"
                  fill={fairyLightsOn ? bulb.c : '#4C5069'}
                  className={fairyLightsOn ? bulb.cls : undefined}
                />
                {fairyLightsOn && (
                  <rect
                    x={bulb.x - 1}
                    y={bulb.y - 1}
                    width="5"
                    height="6"
                    fill={bulb.c}
                    opacity="0.25"
                    className={bulb.cls}
                  />
                )}
              </g>
            ))}

            {/* =============================================================== */}
            {/* FLOATING BOOKSHELF & TRAILING IVY (Right-Center Wall)           */}
            {/* =============================================================== */}
            {/* Shelf plank */}
            <rect x="132" y="48" width="84" height="4" fill="#8B6851" />
            <rect x="132" y="52" width="84" height="2" fill="#2D3142" />
            <rect x="142" y="54" width="3" height="5" fill="#2D3142" />
            <rect x="202" y="54" width="3" height="5" fill="#2D3142" />
            {/* Pixel books */}
            <rect x="137" y="34" width="6" height="14" fill="#7FB685" />
            <rect x="143" y="32" width="5" height="16" fill="#CADBFB" />
            <rect x="148" y="36" width="6" height="12" fill="#F4A261" />
            <rect x="154" y="35" width="5" height="13" fill="#FAF8F5" />
            <rect x="160" y="37" width="6" height="11" fill="#E08B5E" />
            {/* Leaning book */}
            <rect x="167" y="39" width="4" height="9" fill="#9CB4DD" />
            {/* Small clock / cassette trinket */}
            <rect x="176" y="38" width="12" height="10" fill="#FAF8F5" />
            <rect x="178" y="40" width="8" height="6" fill="#2D3142" />
            <rect x="180" y="42" width="4" height="2" fill="#7FB685" />
            {/* Potted hanging vine */}
            <rect x="195" y="39" width="12" height="9" fill="#D98A63" />
            <rect x="194" y="37" width="14" height="3" fill="#E8A07D" />
            <rect x="196" y="32" width="10" height="6" fill="#5A8C61" />
            <rect x="198" y="30" width="6" height="4" fill="#7FB685" />
            <rect x="205" y="42" width="3" height="10" fill="#7FB685" />
            <rect x="207" y="50" width="3" height="9" fill="#5A8C61" />

            {/* =============================================================== */}
            {/* CORKBOARD WITH NOTES & CALENDAR (Far Right Wall)                */}
            {/* =============================================================== */}
            <rect x="234" y="34" width="62" height="42" fill="#2D3142" />
            <rect x="236" y="36" width="58" height="38" fill="#8B6851" />
            <rect x="238" y="38" width="54" height="34" fill="#D6A97A" />
            {/* Sticky notes */}
            <rect x="242" y="42" width="14" height="13" fill="#FFF3B0" />
            <rect x="248" y="41" width="2" height="2" fill="#BA1A1A" />
            <rect x="244" y="46" width="9" height="1" fill="#2D3142" opacity="0.5" />
            <rect x="244" y="49" width="7" height="1" fill="#2D3142" opacity="0.5" />

            <rect x="260" y="44" width="14" height="14" fill="#CADBFB" />
            <rect x="266" y="43" width="2" height="2" fill="#35693F" />
            <rect x="262" y="49" width="9" height="1" fill="#2D3142" opacity="0.5" />
            <rect x="262" y="52" width="8" height="1" fill="#2D3142" opacity="0.5" />

            <rect x="246" y="58" width="16" height="10" fill="#FAF8F5" />
            <rect x="246" y="58" width="16" height="3" fill="#7FB685" />

            <rect x="277" y="43" width="11" height="16" fill="#F8C390" />
            <rect x="279" y="47" width="7" height="6" fill="#7FB685" />

            {/* =============================================================== */}
            {/* OAK STUDY DESK & CHAIR                                          */}
            {/* =============================================================== */}
            {/* Desk shadow on floor */}
            <rect x="122" y="148" width="166" height="4" fill="#202336" opacity="0.35" />

            {/* Wooden Study Chair tucked gently behind/left of desk */}
            <rect x="164" y="92" width="28" height="22" fill="#A67C5E" />
            <rect x="166" y="94" width="24" height="8" fill="#8B6851" />
            <rect x="162" y="114" width="32" height="5" fill="#7FB685" />
            <rect x="166" y="119" width="3" height="24" fill="#5E4639" />
            <rect x="187" y="119" width="3" height="24" fill="#5E4639" />

            {/* Desk legs & drawers */}
            <rect x="124" y="109" width="7" height="40" fill="#6E4E3B" />
            <rect x="276" y="109" width="7" height="40" fill="#6E4E3B" />
            {/* Right side drawer cabinet */}
            <rect x="240" y="109" width="37" height="36" fill="#8B6851" />
            <rect x="242" y="112" width="33" height="9" fill="#A67C5E" />
            <rect x="255" y="116" width="7" height="2" fill="#FAF8F5" />
            <rect x="242" y="124" width="33" height="9" fill="#A67C5E" />
            <rect x="255" y="128" width="7" height="2" fill="#FAF8F5" />
            <rect x="242" y="136" width="33" height="7" fill="#A67C5E" />

            {/* Main Desktop Plank */}
            <rect x="118" y="103" width="168" height="7" fill="#B58969" />
            <rect x="118" y="103" width="168" height="2" fill="#CEA384" />
            <rect x="118" y="109" width="168" height="2" fill="#2D3142" />

            {/* WARM DESK LAMP + LIGHT CONE */}
            {lampOn && (
              <polygon
                points="250,78 264,78 292,106 218,106"
                fill="url(#lampConeGrad)"
              />
            )}
            {/* Lamp base & arm */}
            <rect x="255" y="100" width="14" height="3" fill="#2D3142" />
            <rect x="261" y="83" width="3" height="17" fill="#5E6478" />
            <rect x="254" y="75" width="9" height="8" fill="#5E6478" />
            {/* Lamp shade */}
            <polygon points="247,78 263,78 259,70 251,70" fill={lampOn ? '#F8C390' : '#A8B0C2'} />
            <rect x="251" y="78" width="8" height="2" fill={lampOn ? '#FFF3B0' : '#7B8296'} />

            {/* OPEN STUDY NOTEBOOK & PEN */}
            <rect x="166" y="98" width="32" height="6" fill="#FAF8F5" />
            <rect x="166" y="103" width="32" height="1" fill="#2D3142" />
            <rect x="181" y="98" width="2" height="6" fill="#CADBFB" />
            <rect x="169" y="100" width="9" height="1" fill="#2D3142" opacity="0.45" />
            <rect x="185" y="100" width="10" height="1" fill="#2D3142" opacity="0.45" />
            {/* Fountain pen */}
            <rect x="200" y="101" width="8" height="2" fill="#35693F" />

            {/* STEAMING MATCHA / TEA MUG */}
            <rect x="208" y="94" width="9" height="9" fill="#FAF8F5" />
            <rect x="209" y="95" width="7" height="2" fill="#7FB685" />
            <rect x="217" y="96" width="3" height="5" fill="#FAF8F5" />
            <rect x="217" y="97" width="2" height="3" fill={skyTheme.wallTint} />
            {/* Animated pixel steam puffs */}
            <g className="pixel-steam-1">
              <rect x="210" y="89" width="2" height="3" fill="#FAF8F5" />
              <rect x="212" y="87" width="2" height="2" fill="#FAF8F5" />
            </g>
            <g className="pixel-steam-2">
              <rect x="214" y="88" width="2" height="3" fill="#CADBFB" />
            </g>

            {/* INTERACTIVE DESK PIXEL VINYL TURNTABLE (Optional) */}
            {showVinyl && (
              <g>
                {/* Turntable wood/cream plinth */}
                <rect x="124" y="92" width="34" height="11" fill="#F2EFE9" />
                <rect x="124" y="92" width="34" height="2" fill="#FAF8F5" />
                <rect x="124" y="101" width="34" height="2" fill="#2D3142" />
                {/* Vinyl disc platter */}
                <rect x="128" y="87" width="22" height="5" fill="#2D3142" />
                <rect
                  x="130"
                  y="88"
                  width="18"
                  height="2"
                  fill={activeStation.id === 'sp-deepfocus' ? '#CADBFB' : '#F4A261'}
                />
                {/* Center spindle */}
                <rect x="138" y="85" width="2" height="3" fill="#FAF8F5" />
                {/* Tonearm */}
                <rect x="152" y="88" width="3" height="4" fill="#2D3142" />
                <rect
                  x={isMusicPlaying ? 144 : 153}
                  y="88"
                  width={isMusicPlaying ? 9 : 2}
                  height="2"
                  fill="#7FB685"
                />
                {/* Power LED */}
                <rect
                  x="127"
                  y="96"
                  width="2"
                  height="2"
                  fill={isMusicPlaying ? '#7FB685' : '#F4A261'}
                />

                {/* Floating music notes while Spotify audio is playing */}
                {isMusicPlaying && (
                  <g>
                    <g className="pixel-note-1">
                      <rect x="134" y="75" width="2" height="6" fill="#CADBFB" />
                      <rect x="134" y="75" width="5" height="2" fill="#CADBFB" />
                      <rect x="132" y="80" width="3" height="2" fill="#CADBFB" />
                    </g>
                    <g className="pixel-note-2">
                      <rect x="145" y="71" width="2" height="6" fill="#F8C390" />
                      <rect x="145" y="71" width="4" height="2" fill="#F8C390" />
                      <rect x="143" y="76" width="3" height="2" fill="#F8C390" />
                    </g>
                  </g>
                )}
              </g>
            )}

            {/* LARGE FLOOR POT PLANT (Left Corner) */}
            <rect x="10" y="127" width="16" height="14" fill="#D98A63" />
            <rect x="8" y="124" width="20" height="4" fill="#E8A07D" />
            <rect x="14" y="110" width="4" height="14" fill="#46724D" />
            <rect x="7" y="106" width="10" height="8" fill="#7FB685" />
            <rect x="16" y="101" width="12" height="9" fill="#5A8C61" />
            <rect x="11" y="96" width="9" height="7" fill="#A3CFAB" />

            {/* FLOOR CUSHION FOR COMPANION PET */}
            <rect x="72" y="150" width="38" height="9" fill="#F8C390" />
            <rect x="74" y="148" width="34" height="4" fill="#FCE0BE" />
            <rect x="72" y="158" width="38" height="2" fill="#2D3142" />
          </svg>

          {/* COMPANION PET SPRITE PLACED ON FLOOR CUSHION */}
          <button
            type="button"
            id="study-room-pet-hotspot"
            onClick={handlePetInteract}
            title={`Pat ${pet.name} (${speciesConfig.defaultName})`}
            aria-label={`Interact with companion ${pet.name}`}
            style={{ left: '28.5%', top: '76%' }}
            className="absolute -translate-x-1/2 -translate-y-1/2 w-20 h-20 sm:w-24 sm:h-24 flex items-center justify-center rounded-xl cursor-pointer hover:scale-105 active:scale-95 transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FAF8F5] group"
          >
            {petHeartBurst && (
              <span className="absolute -top-3 left-1/2 -translate-x-1/2 flex items-center gap-1 px-2 py-0.5 bg-[#F8C390] border border-[#2D3142] rounded-xs font-mono text-[10px] font-bold text-[#2D3142] animate-bounce pointer-events-none">
                <Heart className="w-3 h-3 fill-[#8E4E14] text-[#8E4E14]" />
                <span>{pet.name}</span>
              </span>
            )}
            <div className="w-16 h-16 sm:w-20 sm:h-20 flex items-center justify-center [&>svg]:w-full [&>svg]:h-full [&>img]:w-full [&>img]:h-full filter drop-shadow-[2px_2px_0px_rgba(22,25,40,0.65)]">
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
          </button>

          {/* INTERACTIVE IN-SCENE HOTSPOT BUTTONS (ALIGNED OVER PIXEL PROPS) */}
          <button
            type="button"
            id="study-room-window-hotspot"
            onClick={handleCycleSky}
            title="Cycle window time of day"
            aria-label="Window sky cycle"
            style={{ left: '8%', top: '13%', width: '24%', height: '40%' }}
            className="absolute cursor-pointer rounded-md hover:ring-2 hover:ring-[#CADBFB]/70 focus-visible:ring-2 focus-visible:ring-[#FAF8F5] transition-all"
          />
          {showVinyl && (
            <button
              type="button"
              id="study-room-turntable-hotspot"
              onClick={() => {
                onToggleMusic();
                announce(isMusicPlaying ? 'Vinyl paused' : `Spinning ${activeStation.name}`);
              }}
              title={isMusicPlaying ? 'Pause Spotify vinyl' : 'Spin Spotify vinyl'}
              aria-label="Desk vinyl turntable"
              style={{ left: '38.5%', top: '46.5%', width: '11.5%', height: '11.5%' }}
              className="absolute cursor-pointer rounded-md hover:ring-2 hover:ring-[#7FB685]/80 focus-visible:ring-2 focus-visible:ring-[#FAF8F5] transition-all"
            />
          )}
          <button
            type="button"
            id="study-room-notebook-hotspot"
            onClick={handleCycleStudyNote}
            title="Read study note"
            aria-label="Study notebook"
            style={{ left: '51.5%', top: '51%', width: '11%', height: '9%' }}
            className="absolute cursor-pointer rounded-md hover:ring-2 hover:ring-[#FAF8F5]/75 focus-visible:ring-2 focus-visible:ring-[#FAF8F5] transition-all"
          />
          <button
            type="button"
            id="study-room-tea-hotspot"
            onClick={handleBrewTea}
            title="Sip warm matcha"
            aria-label="Warm matcha mug"
            style={{ left: '63.5%', top: '46%', width: '7%', height: '12%' }}
            className="absolute cursor-pointer rounded-md hover:ring-2 hover:ring-[#7FB685]/80 focus-visible:ring-2 focus-visible:ring-[#FAF8F5] transition-all"
          />
          <button
            type="button"
            id="study-room-lamp-hotspot"
            onClick={handleToggleLamp}
            title={lampOn ? 'Turn off desk lamp' : 'Turn on desk lamp'}
            aria-label="Desk lamp"
            style={{ left: '76.5%', top: '38.5%', width: '8.5%', height: '19%' }}
            className="absolute cursor-pointer rounded-md hover:ring-2 hover:ring-[#F8C390]/85 focus-visible:ring-2 focus-visible:ring-[#FAF8F5] transition-all"
          />
          </div>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* 3. BOTTOM FLOATING DECK + QUEST ZEN HUD                               */}
      {/* ===================================================================== */}
      <footer className="relative z-20 shrink-0 px-2.5 pt-2 pb-[max(0.65rem,env(safe-area-inset-bottom))] sm:p-4 bg-[#141728]/95 md:bg-transparent md:bg-gradient-to-t md:from-[#141728]/95 md:via-[#141728]/80 md:to-transparent border-t border-[#FAF8F5]/10 md:border-t-0 space-y-2 sm:space-y-2.5">
        {/* Expandable Subtasks Drawer during Quest Zen Mode */}
        {mode === 'quest' && activeTask && totalSubtasks > 0 && showSubtasksDrawer && (
          <div className="max-w-3xl mx-auto bg-[#FAF8F5]/95 text-[#2D3142] border-2 border-[#2D3142] rounded-xl p-3 pixel-shadow max-h-40 sm:max-h-48 overflow-y-auto space-y-2">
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
          <div className="max-w-5xl mx-auto bg-[#FAF8F5]/95 text-[#2D3142] border-2 border-[#2D3142] rounded-xl p-2.5 sm:p-4 pixel-shadow flex flex-col lg:flex-row lg:items-center justify-between gap-2 sm:gap-3">
            {/* Quest Info & Countdown / Zen Flow Display */}
            <div className="flex items-center justify-between gap-2.5 sm:gap-4 min-w-0 flex-1">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1 sm:gap-1.5 font-mono text-[10px] sm:text-[11px] text-[#2D3142]/75">
                  <span className="font-bold text-[#35693F]">
                    {currentPhase.type === 'focus' ? 'Focus' : 'Break'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {currentPhaseIndex + 1}/{questConfig.phases.length}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{isTimerRunning ? 'Active' : 'Paused'}</span>
                </div>
                <div className="font-mono text-xs sm:text-base font-bold text-[#2D3142] truncate">
                  {questConfig.title}
                </div>
              </div>

              {/* Timer readout + Digits/Flow switcher */}
              <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
                {!zenTimerMode ? (
                  <div className="font-mono text-xl sm:text-3xl font-black tabular-nums text-[#2D3142] bg-[#EBF3EC] border-2 border-[#2D3142] rounded-lg px-2.5 sm:px-3 py-1">
                    {formatMMSS(phaseSecondsLeft)}
                  </div>
                ) : (
                  <div className="w-28 sm:w-52 bg-[#EBF3EC] border-2 border-[#2D3142] rounded-lg px-2 sm:px-2.5 py-1.5 space-y-1">
                    <div className="flex items-center justify-between font-mono text-[10px] font-bold text-[#2D3142]">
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
                    className="pixel-btn min-h-[44px] sm:min-h-[40px] px-2.5 py-1 bg-[#F2EFE9] hover:bg-[#CADBFB] border border-[#2D3142] rounded-lg font-mono text-[11px] font-bold text-[#2D3142]"
                  >
                    {zenTimerMode ? 'Digits' : 'Flow'}
                  </button>
                )}
              </div>
            </div>

            {/* Quest Action Buttons */}
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
              {activeTask && totalSubtasks > 0 && (
                <button
                  type="button"
                  id="study-room-subtasks-btn"
                  onClick={() => {
                    playMechanicalClick(soundEnabled);
                    setShowSubtasksDrawer((prev) => !prev);
                  }}
                  className="pixel-btn min-h-[44px] sm:min-h-[40px] px-2.5 sm:px-3 py-1.5 bg-[#F2EFE9] hover:bg-[#CADBFB] border-2 border-[#2D3142] rounded-lg font-mono text-xs font-bold text-[#2D3142] inline-flex items-center gap-1"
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
                className={`pixel-btn flex-1 sm:flex-initial min-h-[44px] sm:min-h-[40px] px-3 sm:px-3.5 py-1.5 border-2 border-[#2D3142] rounded-lg font-mono text-xs font-bold inline-flex items-center justify-center gap-1.5 ${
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
                  className="pixel-btn min-h-[44px] sm:min-h-[40px] px-2.5 py-1.5 bg-[#F2EFE9] hover:bg-[#FAF8F5] border-2 border-[#2D3142] rounded-lg font-mono text-xs font-bold text-[#2D3142]"
                >
                  +5m
                </button>
              )}

              {onInterruptQuest && (
                <button
                  type="button"
                  id="study-room-interrupt-btn"
                  onClick={onInterruptQuest}
                  className="pixel-btn min-h-[44px] sm:min-h-[40px] px-2.5 sm:px-3 py-1.5 bg-[#FFF1E6] hover:bg-[#F8C390] border-2 border-[#2D3142] rounded-lg font-mono text-xs font-bold text-[#8E4E14]"
                >
                  Interrupt
                </button>
              )}

              {onAdvancePhase && (
                <button
                  type="button"
                  id="study-room-advance-btn"
                  onClick={onAdvancePhase}
                  className="pixel-btn min-h-[44px] sm:min-h-[40px] px-2.5 sm:px-3 py-1.5 bg-[#CADBFB] hover:bg-[#B4C5E4] border-2 border-[#2D3142] rounded-lg font-mono text-xs font-bold text-[#2D3142] inline-flex items-center gap-1.5"
                >
                  {currentPhaseIndex < questConfig.phases.length - 1 ? (
                    <>
                      <FastForward className="w-3.5 h-3.5 shrink-0" />
                      <span className="sm:hidden">Next</span>
                      <span className="hidden sm:inline">Next Phase</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#35693F] shrink-0" />
                      <span className="sm:hidden">Finish</span>
                      <span className="hidden sm:inline">Finish Quest</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Spotify Focus Deck Mini Bar */}
        <div className="max-w-5xl mx-auto bg-[#22263B]/92 border border-[#FAF8F5]/25 backdrop-blur-xs rounded-xl px-2.5 sm:px-3 py-2 sm:py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-3">
          {/* Primary Compact Row: Cover + Track + Mobile Transport + Deck Drawer Toggle */}
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-2.5 min-w-0">
              {showVinyl ? (
                <div className="relative w-10 h-10 rounded-full border-2 border-[#FAF8F5]/75 overflow-hidden shrink-0">
                  <img
                    src={coverUrl || activeStation.coverUrl || cozyVinylFallback}
                    alt={activeStation.name}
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
                    src={coverUrl || activeStation.coverUrl || cozyVinylFallback}
                    alt={activeStation.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              )}

              <div className="min-w-0">
                <div className="font-mono text-[10px] text-[#CADBFB] flex items-center gap-1.5">
                  <span>Spotify</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {isMusicPlaying
                      ? showVinyl
                        ? '33⅓ RPM'
                        : 'Playing'
                      : 'Paused'}
                  </span>
                </div>
                <div className="font-mono text-xs sm:text-sm font-bold text-[#FAF8F5] truncate">
                  {activeStation.name}
                </div>
              </div>
            </div>

            {/* Mobile Transport & Station Drawer Toggle */}
            <div className="flex sm:hidden items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => onStepStation(-1)}
                aria-label="Previous Spotify station"
                className="pixel-btn min-h-[44px] min-w-[44px] bg-[#2E3452] hover:bg-[#3A4166] border border-[#FAF8F5]/35 rounded-lg flex items-center justify-center text-[#FAF8F5]"
              >
                <SkipBack className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onToggleMusic}
                aria-label={isMusicPlaying ? 'Pause Spotify station' : 'Play Spotify station'}
                className={`pixel-btn min-h-[44px] px-3 py-1.5 border border-[#2D3142] rounded-lg font-mono text-xs font-bold inline-flex items-center gap-1 ${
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
                onClick={() => onStepStation(1)}
                aria-label="Next Spotify station"
                className="pixel-btn min-h-[44px] min-w-[44px] bg-[#2E3452] hover:bg-[#3A4166] border border-[#FAF8F5]/35 rounded-lg flex items-center justify-center text-[#FAF8F5]"
              >
                <SkipForward className="w-4 h-4" />
              </button>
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
                  className="pixel-btn min-h-[44px] min-w-[44px] bg-[#2E3452] border border-[#FAF8F5]/35 rounded-lg flex items-center justify-center text-[#CADBFB]"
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

          {/* Deck Option Strip + Desktop Transport */}
          <div
            className={`${
              showMobileDeckDrawer ? 'flex' : 'hidden sm:flex'
            } flex-wrap items-center gap-1.5 sm:gap-2`}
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
                className={`pixel-btn min-h-[44px] sm:min-h-[38px] px-2.5 py-1 border rounded-lg font-mono text-[11px] font-bold inline-flex items-center gap-1.5 ${
                  showVinyl
                    ? 'bg-[#CADBFB] text-[#2D3142] border-[#2D3142]'
                    : 'bg-[#2E3452] hover:bg-[#3A4166] text-[#FAF8F5] border-[#FAF8F5]/30'
                }`}
              >
                <Disc3 className="w-3 h-3 shrink-0" />
                <span>{showVinyl ? 'Vinyl: On' : 'Vinyl: Off'}</span>
              </button>
            )}

            {/* Quick Station Switcher */}
            {stations.map((station) => {
              const selected = station.id === activeStation.id;
              const shortLabel =
                station.id === 'sp-lofi'
                  ? 'Lofi Girl'
                  : station.id === 'sp-deepfocus'
                  ? 'Deep Focus'
                  : station.name;
              return (
                <button
                  key={station.id}
                  type="button"
                  id={`study-room-station-${station.id}`}
                  onClick={() => {
                    onSelectStation(station.id);
                    announce(`Tuned deck to ${shortLabel}`);
                  }}
                  className={`pixel-btn min-h-[44px] sm:min-h-[38px] px-2.5 py-1 border rounded-lg font-mono text-[11px] font-bold inline-flex items-center gap-1.5 max-w-[150px] ${
                    selected
                      ? 'bg-[#CADBFB] text-[#2D3142] border-[#2D3142]'
                      : 'bg-[#2E3452] hover:bg-[#3A4166] text-[#FAF8F5] border-[#FAF8F5]/30'
                  }`}
                >
                  <Disc3 className={`w-3 h-3 shrink-0 ${selected && isMusicPlaying ? 'animate-spin' : ''}`} />
                  <span className="truncate">{shortLabel}</span>
                </button>
              );
            })}

            <div className="hidden sm:flex items-center gap-1.5 ml-1">
              <button
                type="button"
                id="study-room-music-prev-btn"
                onClick={() => onStepStation(-1)}
                aria-label="Previous Spotify station"
                className="pixel-btn min-h-[40px] min-w-[40px] bg-[#2E3452] hover:bg-[#3A4166] border border-[#FAF8F5]/35 rounded-lg flex items-center justify-center text-[#FAF8F5]"
              >
                <SkipBack className="w-4 h-4" />
              </button>
              <button
                type="button"
                id="study-room-music-toggle-btn"
                onClick={onToggleMusic}
                className={`pixel-btn min-h-[40px] px-3.5 py-1.5 border border-[#2D3142] rounded-lg font-mono text-xs font-bold inline-flex items-center gap-1.5 ${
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
                onClick={() => onStepStation(1)}
                aria-label="Next Spotify station"
                className="pixel-btn min-h-[40px] min-w-[40px] bg-[#2E3452] hover:bg-[#3A4166] border border-[#FAF8F5]/35 rounded-lg flex items-center justify-center text-[#FAF8F5]"
              >
                <SkipForward className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
};
