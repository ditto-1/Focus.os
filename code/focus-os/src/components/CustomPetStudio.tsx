import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Pencil,
  Eraser,
  PaintBucket,
  Pipette,
  RotateCcw,
  Trash2,
  Check,
  Upload,
  RefreshCw,
  Sparkles,
  Smartphone,
  Monitor,
} from 'lucide-react';
import { playMechanicalClick, playChiptuneBeep, playQuestComplete } from '../utils/audio';

interface CustomPetStudioProps {
  customSpriteStages?: {
    stage1?: string;
    stage2?: string;
    stage3?: string;
    stage4?: string;
  };
  onSaveStageArt: (stage: 1 | 2 | 3 | 4, dataUrl: string | undefined) => void;
  soundEnabled: boolean;
}

const PALETTE = [
  '#2D3142', // Dark Navy / Outline
  '#7FB685', // Sprout Matcha Green
  '#A3CFAB', // Light Pastel Green
  '#4D908E', // Forest Teal
  '#F4A261', // Warm Apricot
  '#F8C390', // Cheerful Peach / Blush
  '#E76F51', // Flame Coral
  '#BA1A1A', // Ruby Red
  '#CADBFB', // Sky Blue
  '#70A9A1', // Aqua Ocean
  '#9B5DE5', // Radiant Violet
  '#D8B4E2', // Lavender Wisp
  '#FFE49E', // Butter Gold
  '#F15BB5', // Axolotl Pink
  '#8E4E14', // Chestnut Brown
  '#FFFFFF', // Sparkle White
];

const GRID_SIZE = 16; // 16x16 retro sprite resolution
const CANVAS_DISPLAY_SIZE = 256; // 256x256 CSS display pixels

const EMPTY_CUSTOM_SPRITE_STAGES: Record<string, string | undefined> = {};

export const CustomPetStudio: React.FC<CustomPetStudioProps> = ({
  customSpriteStages = EMPTY_CUSTOM_SPRITE_STAGES,
  onSaveStageArt,
  soundEnabled,
}) => {
  const [selectedStage, setSelectedStage] = useState<1 | 2 | 3 | 4>(1);
  const [studioMode, setStudioMode] = useState<'draw' | 'upload'>('draw');
  const [selectedColor, setSelectedColor] = useState<string>(PALETTE[1]);
  const [activeTool, setActiveTool] = useState<'pen' | 'eraser' | 'bucket' | 'picker'>('pen');
  const [showGrid, setShowGrid] = useState<boolean>(true);
  const [hoverCoord, setHoverCoord] = useState<{ x: number; y: number } | null>(null);
  const [savedToast, setSavedToast] = useState<string | null>(null);
  const [autosaveStatus, setAutosaveStatus] = useState<'idle' | 'saving' | 'saved'>('idle');

  // 16x16 pixel matrix: '' represents transparent / blank
  const [pixels, setPixels] = useState<string[][]>(() =>
    Array(GRID_SIZE).fill(null).map(() => Array(GRID_SIZE).fill(''))
  );

  // Mutable refs to always have latest state during rapid drag events, stage switches, or unmount
  const pixelsRef = useRef<string[][]>(pixels);
  pixelsRef.current = pixels;
  const selectedStageRef = useRef<1 | 2 | 3 | 4>(selectedStage);
  selectedStageRef.current = selectedStage;
  const onSaveStageArtRef = useRef(onSaveStageArt);
  onSaveStageArtRef.current = onSaveStageArt;
  const isDirtyRef = useRef<boolean>(false);
  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Track the stage and art that was last loaded into pixels to avoid erasing active drawings
  const lastLoadedStageRef = useRef<number | null>(null);
  const lastLoadedArtRef = useRef<string | undefined>(undefined);

  // Undo history stack
  const historyRef = useRef<string[][][]>([]);
  const isPointerDownRef = useRef<boolean>(false);

  // Canvas element refs
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const hasAnyPixels = useCallback((grid: string[][]): boolean => {
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        if (grid[y]?.[x]) return true;
      }
    }
    return false;
  }, []);

  const gridToPngDataUrl = useCallback((grid: string[][]): string => {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    ctx.imageSmoothingEnabled = false;

    const scale = 64 / GRID_SIZE;
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const color = grid[y]?.[x];
        if (color) {
          ctx.fillStyle = color;
          ctx.fillRect(x * scale, y * scale, scale, scale);
        }
      }
    }
    return canvas.toDataURL('image/png');
  }, []);

  const flushAutosave = useCallback(
    (stageToSave: 1 | 2 | 3 | 4 = selectedStageRef.current, gridToSave: string[][] = pixelsRef.current) => {
      if (autosaveTimerRef.current) {
        clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
      if (!isDirtyRef.current) return;
      isDirtyRef.current = false;

      const hasPixels = hasAnyPixels(gridToSave);
      if (!hasPixels && !lastLoadedArtRef.current) {
        setAutosaveStatus('idle');
        return;
      }

      const nextDataUrl = hasPixels ? gridToPngDataUrl(gridToSave) : undefined;
      if (stageToSave === selectedStageRef.current) {
        // Prevent the prop reload effect from overwriting or flickering the active canvas
        lastLoadedArtRef.current = nextDataUrl;
      }
      onSaveStageArtRef.current(stageToSave, nextDataUrl);
      setAutosaveStatus('saved');
    },
    [gridToPngDataUrl, hasAnyPixels]
  );

  const scheduleAutosave = useCallback(
    (immediate = false) => {
      isDirtyRef.current = true;
      if (autosaveTimerRef.current) {
        clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
      if (immediate) {
        flushAutosave(selectedStageRef.current, pixelsRef.current);
        return;
      }
      setAutosaveStatus('saving');
      autosaveTimerRef.current = setTimeout(() => {
        flushAutosave(selectedStageRef.current, pixelsRef.current);
      }, 250);
    },
    [flushAutosave]
  );

  // Helper: push state to undo stack
  const pushHistory = (currentPixels: string[][]) => {
    historyRef.current = [...historyRef.current.slice(-15), currentPixels.map((r) => [...r])];
  };

  const handleUndo = () => {
    if (historyRef.current.length === 0) return;
    playMechanicalClick(soundEnabled);
    const prev = historyRef.current.pop();
    if (prev) {
      pixelsRef.current = prev;
      setPixels(prev);
      scheduleAutosave(true);
    }
  };

  // Render pixels onto the HTML5 canvas
  const renderCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Clear canvas
    ctx.clearRect(0, 0, GRID_SIZE, GRID_SIZE);

    // Draw pixels
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const color = pixels[y]?.[x];
        if (color) {
          ctx.fillStyle = color;
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
  }, [pixels]);

  // Keep canvas rendering synced whenever pixel matrix changes
  useEffect(() => {
    renderCanvas();
  }, [renderCanvas]);

  // Release pointer drag globally and flush any unsaved drawing on pointer up or unmount
  useEffect(() => {
    const handleGlobalPointerUp = () => {
      if (isPointerDownRef.current) {
        isPointerDownRef.current = false;
        flushAutosave(selectedStageRef.current, pixelsRef.current);
      }
    };
    window.addEventListener('pointerup', handleGlobalPointerUp);
    return () => {
      window.removeEventListener('pointerup', handleGlobalPointerUp);
      flushAutosave(selectedStageRef.current, pixelsRef.current);
    };
  }, [flushAutosave]);

  // Current stage's saved art string (primitive or undefined)
  const currentStageArt = customSpriteStages[`stage${selectedStage}` as keyof typeof customSpriteStages];

  // Load existing art for the selected stage if available or when stage changes
  useEffect(() => {
    // Only reload if the selected stage changed OR the stage's saved art string changed externally
    const stageChanged = lastLoadedStageRef.current !== selectedStage;
    const artChanged = lastLoadedArtRef.current !== currentStageArt;

    if (!stageChanged && !artChanged) {
      return;
    }

    lastLoadedStageRef.current = selectedStage;
    lastLoadedArtRef.current = currentStageArt;
    isDirtyRef.current = false;
    historyRef.current = [];
    setAutosaveStatus(currentStageArt ? 'saved' : 'idle');

    const targetStage = selectedStage;
    const expectedArt = currentStageArt;

    if (expectedArt && expectedArt.startsWith('data:image')) {
      const img = new Image();
      img.onload = () => {
        if (selectedStageRef.current !== targetStage || lastLoadedArtRef.current !== expectedArt) {
          return;
        }
        const tempCanvas = document.createElement('canvas');
        tempCanvas.width = GRID_SIZE;
        tempCanvas.height = GRID_SIZE;
        const ctx = tempCanvas.getContext('2d');
        if (ctx) {
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(img, 0, 0, GRID_SIZE, GRID_SIZE);
          const imgData = ctx.getImageData(0, 0, GRID_SIZE, GRID_SIZE).data;
          const newGrid: string[][] = [];
          for (let y = 0; y < GRID_SIZE; y++) {
            const row: string[] = [];
            for (let x = 0; x < GRID_SIZE; x++) {
              const idx = (y * GRID_SIZE + x) * 4;
              const a = imgData[idx + 3];
              if (a > 30) {
                const r = imgData[idx].toString(16).padStart(2, '0');
                const g = imgData[idx + 1].toString(16).padStart(2, '0');
                const b = imgData[idx + 2].toString(16).padStart(2, '0');
                row.push(`#${r}${g}${b}`);
              } else {
                row.push('');
              }
            }
            newGrid.push(row);
          }
          pixelsRef.current = newGrid;
          setPixels(newGrid);
        }
      };
      img.src = expectedArt;
    } else {
      // Clear grid for fresh stage
      const blankGrid = Array(GRID_SIZE).fill(null).map(() => Array(GRID_SIZE).fill(''));
      pixelsRef.current = blankGrid;
      setPixels(blankGrid);
    }
  }, [selectedStage, currentStageArt]);

  // Flood fill algorithm
  const floodFill = (startX: number, startY: number, targetColor: string, fillColor: string) => {
    if (targetColor === fillColor) return;
    const gridCopy = pixelsRef.current.map((r) => [...r]);
    const queue: [number, number][] = [[startX, startY]];
    const seen = new Set<string>();

    while (queue.length > 0) {
      const [x, y] = queue.pop()!;
      const key = `${x},${y}`;
      if (seen.has(key)) continue;
      seen.add(key);

      if (x < 0 || x >= GRID_SIZE || y < 0 || y >= GRID_SIZE) continue;
      if (gridCopy[y][x] !== targetColor) continue;

      gridCopy[y][x] = fillColor;
      queue.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
    }
    pushHistory(pixelsRef.current);
    pixelsRef.current = gridCopy;
    setPixels(gridCopy);
    scheduleAutosave(true);
  };

  // Coordinate mapper from pointer event to (x, y) 0..15
  const getCoordinates = (e: React.PointerEvent<HTMLCanvasElement>): { x: number; y: number } | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const clientX = e.clientX;
    const clientY = e.clientY;

    const x = Math.floor(((clientX - rect.left) / rect.width) * GRID_SIZE);
    const y = Math.floor(((clientY - rect.top) / rect.height) * GRID_SIZE);

    if (x >= 0 && x < GRID_SIZE && y >= 0 && y < GRID_SIZE) {
      return { x, y };
    }
    return null;
  };

  // Perform paint or tool action at coordinate
  const applyToolAtCoord = (x: number, y: number, isInitialClick = false) => {
    if (activeTool === 'picker') {
      const picked = pixelsRef.current[y]?.[x];
      if (picked) {
        setSelectedColor(picked);
        setActiveTool('pen');
        playChiptuneBeep(620, soundEnabled);
      }
      return;
    }

    if (activeTool === 'bucket') {
      if (isInitialClick) {
        const targetColor = pixelsRef.current[y]?.[x] || '';
        const fillColor = selectedColor;
        floodFill(x, y, targetColor, fillColor);
        playChiptuneBeep(780, soundEnabled);
      }
      return;
    }

    const newColor = activeTool === 'pen' ? selectedColor : '';
    if (pixelsRef.current[y]?.[x] === newColor) return; // No change needed

    if (isInitialClick) {
      pushHistory(pixelsRef.current);
      playChiptuneBeep(activeTool === 'pen' ? 740 : 380, soundEnabled);
    }

    // Immediately update ref so rapid pointer events don't get out of sync
    const nextMatrix = pixelsRef.current.map((row, rY) =>
      rY === y ? row.map((cell, cX) => (cX === x ? newColor : cell)) : [...row]
    );
    pixelsRef.current = nextMatrix;

    setPixels(nextMatrix);
    scheduleAutosave(false);
  };

  // Pointer event handlers on the canvas
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    isPointerDownRef.current = true;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}

    const coord = getCoordinates(e);
    if (coord) {
      applyToolAtCoord(coord.x, coord.y, true);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const coord = getCoordinates(e);
    setHoverCoord(coord);

    if (isPointerDownRef.current && coord) {
      e.preventDefault();
      applyToolAtCoord(coord.x, coord.y, false);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    isPointerDownRef.current = false;
    flushAutosave(selectedStageRef.current, pixelsRef.current);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}
  };

  const handleSelectStage = (nextStage: 1 | 2 | 3 | 4) => {
    if (nextStage === selectedStage) return;
    playMechanicalClick(soundEnabled);
    // Flush any active drawing on the current stage before switching!
    flushAutosave(selectedStage, pixelsRef.current);
    setSelectedStage(nextStage);
  };

  const handleClearCanvas = () => {
    playMechanicalClick(soundEnabled);
    pushHistory(pixelsRef.current);
    const blank = Array(GRID_SIZE).fill(null).map(() => Array(GRID_SIZE).fill(''));
    pixelsRef.current = blank;
    setPixels(blank);
    scheduleAutosave(true);
  };

  // Save current art to companion state
  const handleApplyArt = () => {
    playQuestComplete(soundEnabled);
    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    isDirtyRef.current = false;
    const dataUrl = hasAnyPixels(pixelsRef.current) ? gridToPngDataUrl(pixelsRef.current) : undefined;
    lastLoadedArtRef.current = dataUrl;
    onSaveStageArt(selectedStage, dataUrl);
    setAutosaveStatus(dataUrl ? 'saved' : 'idle');
    setSavedToast(
      dataUrl
        ? `✓ Stage ${selectedStage} art saved & applied to companion!`
        : `Stage ${selectedStage} cleared.`
    );
    setTimeout(() => setSavedToast(null), 3000);
  };

  // Reset current stage to default
  const handleResetStage = (stg: 1 | 2 | 3 | 4) => {
    playMechanicalClick(soundEnabled);
    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    isDirtyRef.current = false;
    const blank = Array(GRID_SIZE).fill(null).map(() => Array(GRID_SIZE).fill(''));
    historyRef.current = [];
    pixelsRef.current = blank;
    setPixels(blank);
    lastLoadedArtRef.current = undefined;
    onSaveStageArt(stg, undefined);
    setAutosaveStatus('idle');
    setSavedToast(`Stage ${stg} reset to default creature sprite.`);
    setTimeout(() => setSavedToast(null), 3000);
  };

  // Handle image upload
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const result = event.target?.result as string;
      if (result) {
        onSaveStageArt(selectedStage, result);
        playQuestComplete(soundEnabled);
        setSavedToast(`✓ Image uploaded and applied to Stage ${selectedStage}!`);
        setTimeout(() => setSavedToast(null), 3500);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const STAGE_LABELS: Record<1 | 2 | 3 | 4, { title: string; badge: string }> = {
    1: { title: 'Baby / Sprout', badge: 'LV. 0' },
    2: { title: 'Juvenile', badge: 'LV. 2' },
    3: { title: 'Bloom Spirit', badge: 'LV. 4' },
    4: { title: 'Ascended Form', badge: 'LV. 6' },
  };

  const currentCustomArt = customSpriteStages[`stage${selectedStage}` as keyof typeof customSpriteStages];

  return (
    <div className="p-3 sm:p-4 bg-[#FAF8F5] border-2 border-[#2D3142] rounded-xl space-y-3.5 select-none max-w-full overflow-hidden">
      {/* Hidden File Input */}
      <input
        type="file"
        ref={fileInputRef}
        accept="image/*"
        onChange={handleFileUpload}
        className="hidden"
      />

      {/* Top Banner & Mode Tabs */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 border-b-2 border-[#2D3142]/20 pb-2.5">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-bold px-2 py-0.5 bg-[#CADBFB] border border-[#2D3142] text-[#2D3142] rounded-xs">
              PET STUDIO
            </span>
            <span className="font-mono text-xs font-bold text-[#2D3142]">
              CUSTOM SPRITE LAB
            </span>
          </div>
          <p className="font-sans text-[11px] text-[#2D3142]/70 mt-0.5">
            Draw pixel-by-pixel with real-time brush & fill tools, or upload your own companion art!
          </p>
        </div>

        {/* Mode Switcher Tabs */}
        <div className="flex items-center gap-1 bg-[#F2EFE9] border border-[#2D3142] p-0.5 rounded-xs shrink-0">
          <button
            type="button"
            id="studio-mode-draw-btn"
            onClick={() => {
              playMechanicalClick(soundEnabled);
              setStudioMode('draw');
            }}
            className={`pixel-btn px-2.5 py-1 font-mono text-[10px] font-bold rounded-xs hidden md:flex items-center gap-1 transition-colors ${
              studioMode === 'draw'
                ? 'bg-[#7FB685] text-[#2D3142] border border-[#2D3142] shadow-xs'
                : 'text-[#2D3142]/70 hover:bg-[#FAF8F5]'
            }`}
          >
            <Pencil className="w-3 h-3" />
            <span>Draw Canvas (Desktop)</span>
          </button>
          <button
            type="button"
            id="studio-mode-upload-btn"
            onClick={() => {
              playMechanicalClick(soundEnabled);
              setStudioMode('upload');
            }}
            className={`pixel-btn px-2.5 py-1 font-mono text-[10px] font-bold rounded-xs flex items-center gap-1 transition-colors ${
              studioMode === 'upload'
                ? 'bg-[#CADBFB] text-[#2D3142] border border-[#2D3142] shadow-xs'
                : 'text-[#2D3142]/70 hover:bg-[#FAF8F5]'
            }`}
          >
            <Upload className="w-3 h-3" />
            <span>Upload Image</span>
          </button>
        </div>
      </div>

      {/* Mobile Notice: Pixel canvas supported on bigger size devices, upload available on mobile */}
      <div className="md:hidden p-2.5 bg-[#EBF3EC] border border-[#2D3142] rounded-md flex items-center gap-2">
        <Smartphone className="w-4 h-4 text-[#2D3142] shrink-0" />
        <div className="text-[11px] font-sans text-[#2D3142] leading-snug">
          <span className="font-bold">Mobile View:</span> Pixel canvas drawing is supported on desktop & larger devices. On mobile, use our fast image uploader below!
        </div>
      </div>

      {/* Stage Selector Tabs (1, 2, 3, 4) */}
      <div>
        <label className="block font-mono text-[10px] font-bold text-[#2D3142] uppercase mb-1">
          CHOOSE EVOLUTION STAGE TO CUSTOMIZE:
        </label>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {([1, 2, 3, 4] as const).map((stg) => {
            const isSelected = selectedStage === stg;
            const customArt = customSpriteStages[`stage${stg}` as keyof typeof customSpriteStages];
            const meta = STAGE_LABELS[stg];

            return (
              <button
                key={stg}
                type="button"
                id={`pet-studio-stage-${stg}`}
                onClick={() => handleSelectStage(stg)}
                className={`pixel-btn p-2 rounded-lg border-2 border-[#2D3142] text-left transition-all ${
                  isSelected
                    ? 'bg-[#7FB685] font-bold pixel-shadow'
                    : 'bg-[#F2EFE9] hover:bg-[#FAF8F5]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold text-[#2D3142]">
                    Stage {stg}
                  </span>
                  <span className="font-mono text-[9px] px-1 bg-[#FAF8F5] border border-[#2D3142] rounded-xs">
                    {meta.badge}
                  </span>
                </div>
                <div className="font-sans text-[11px] text-[#2D3142]/80 truncate mt-0.5">
                  {meta.title}
                </div>
                <div className="flex items-center justify-between gap-1 mt-1 font-mono text-[9px]">
                  <span className={customArt ? 'text-[#35693F] font-bold' : 'text-[#2D3142]/60'}>
                    {customArt ? '★ Custom Art' : 'Default Sprite'}
                  </span>
                  {customArt && (
                    <img
                      src={customArt}
                      alt={`Stage ${stg}`}
                      className="w-5 h-5 rounded-xs border border-[#2D3142] bg-[#FAF8F5] image-render-pixel object-contain"
                    />
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Success / Status Banner */}
      {savedToast && (
        <div className="p-2 bg-[#EBF3EC] border border-[#35693F] text-[#35693F] font-mono text-xs font-bold rounded-xs flex items-center gap-1.5 animate-in fade-in duration-200">
          <Sparkles className="w-4 h-4 text-[#7FB685] shrink-0" />
          <span>{savedToast}</span>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODE 1: INTERACTIVE HTML5 CANVAS PIXEL ART STUDIO                        */}
      {/* ========================================================================= */}
      {studioMode === 'draw' && (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-start">
          {/* Left / Center: Interactive HTML5 Pixel Drawing Board */}
          <div className="md:col-span-7 flex flex-col items-center">
            {/* Canvas Outer Bezel */}
            <div className="relative p-2.5 bg-[#E4DFD5] border-3 border-[#2D3142] rounded-xl pixel-shadow select-none">
              <div
                className="relative bg-[#FAF8F5] border-2 border-[#2D3142] overflow-hidden"
                style={{
                  width: `${CANVAS_DISPLAY_SIZE}px`,
                  height: `${CANVAS_DISPLAY_SIZE}px`,
                }}
              >
                {/* Checkerboard Background for Transparency */}
                <div
                  className="absolute inset-0 pointer-events-none opacity-20"
                  style={{
                    backgroundImage: `
                      linear-gradient(45deg, #2D3142 25%, transparent 25%),
                      linear-gradient(-45deg, #2D3142 25%, transparent 25%),
                      linear-gradient(45deg, transparent 75%, #2D3142 75%),
                      linear-gradient(-45deg, transparent 75%, #2D3142 75%)
                    `,
                    backgroundSize: '16px 16px',
                    backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
                  }}
                />

                {/* Real HTML5 Drawing Canvas */}
                <canvas
                  ref={canvasRef}
                  width={GRID_SIZE}
                  height={GRID_SIZE}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerLeave={() => {
                    if (isPointerDownRef.current) {
                      isPointerDownRef.current = false;
                      flushAutosave(selectedStageRef.current, pixelsRef.current);
                    }
                    setHoverCoord(null);
                  }}
                  className="w-full h-full cursor-crosshair relative z-10 touch-none block"
                  style={{
                    imageRendering: 'pixelated',
                  }}
                />

                {/* Pixel Grid Overlay (Toggleable) */}
                {showGrid && (
                  <div
                    className="absolute inset-0 pointer-events-none z-20"
                    style={{
                      backgroundImage: `
                        linear-gradient(to right, rgba(45,49,66,0.18) 1px, transparent 1px),
                        linear-gradient(to bottom, rgba(45,49,66,0.18) 1px, transparent 1px)
                      `,
                      backgroundSize: `${CANVAS_DISPLAY_SIZE / GRID_SIZE}px ${CANVAS_DISPLAY_SIZE / GRID_SIZE}px`,
                    }}
                  />
                )}

                {/* Hover Cursor Box Indicator */}
                {hoverCoord && (
                  <div
                    className="absolute pointer-events-none z-30 border border-[#2D3142] shadow-xs"
                    style={{
                      width: `${CANVAS_DISPLAY_SIZE / GRID_SIZE}px`,
                      height: `${CANVAS_DISPLAY_SIZE / GRID_SIZE}px`,
                      left: `${hoverCoord.x * (CANVAS_DISPLAY_SIZE / GRID_SIZE)}px`,
                      top: `${hoverCoord.y * (CANVAS_DISPLAY_SIZE / GRID_SIZE)}px`,
                      backgroundColor:
                        activeTool === 'eraser'
                          ? 'rgba(255, 0, 0, 0.25)'
                          : selectedColor,
                      opacity: 0.8,
                    }}
                  />
                )}
              </div>
            </div>

            {/* Canvas Sub-Controls Row */}
            <div className="flex items-center justify-between w-full max-w-[280px] mt-1.5 px-1 font-mono text-[10px] text-[#2D3142]/70">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowGrid(!showGrid)}
                  className="hover:underline font-bold"
                >
                  {showGrid ? 'Hide Grid' : 'Show Grid'}
                </button>
                <span>·</span>
                <span>
                  {hoverCoord ? `${hoverCoord.x}, ${hoverCoord.y}` : '16x16'}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleUndo}
                  title="Undo last stroke"
                  className="hover:text-[#2D3142] font-bold flex items-center gap-0.5 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Undo</span>
                </button>
                <span>·</span>
                <button
                  type="button"
                  onClick={handleClearCanvas}
                  title="Clear canvas"
                  className="hover:text-[#BA1A1A] font-bold flex items-center gap-0.5 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Clear</span>
                </button>
              </div>
            </div>
          </div>

          {/* Right / Controls: Tools, Palette, Preview & Save */}
          <div className="md:col-span-5 space-y-3">
            {/* Tool Selector Bar */}
            <div>
              <label className="block font-mono text-[10px] font-bold text-[#2D3142] uppercase mb-1">
                BRUSH TOOLS:
              </label>
              <div className="grid grid-cols-4 gap-1.5">
                <button
                  type="button"
                  id="tool-pencil-btn"
                  onClick={() => {
                    playMechanicalClick(soundEnabled);
                    setActiveTool('pen');
                  }}
                  className={`pixel-btn py-1.5 px-1 border-2 border-[#2D3142] font-mono text-[11px] font-bold flex flex-col items-center justify-center gap-0.5 rounded-xs ${
                    activeTool === 'pen'
                      ? 'bg-[#7FB685] text-[#2D3142] pixel-shadow-sm font-black'
                      : 'bg-[#FAF8F5] text-[#2D3142]/80 hover:bg-[#F2EFE9]'
                  }`}
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>PEN</span>
                </button>

                <button
                  type="button"
                  id="tool-eraser-btn"
                  onClick={() => {
                    playMechanicalClick(soundEnabled);
                    setActiveTool('eraser');
                  }}
                  className={`pixel-btn py-1.5 px-1 border-2 border-[#2D3142] font-mono text-[11px] font-bold flex flex-col items-center justify-center gap-0.5 rounded-xs ${
                    activeTool === 'eraser'
                      ? 'bg-[#F8C390] text-[#2D3142] pixel-shadow-sm font-black'
                      : 'bg-[#FAF8F5] text-[#2D3142]/80 hover:bg-[#F2EFE9]'
                  }`}
                >
                  <Eraser className="w-3.5 h-3.5" />
                  <span>ERASER</span>
                </button>

                <button
                  type="button"
                  id="tool-bucket-btn"
                  onClick={() => {
                    playMechanicalClick(soundEnabled);
                    setActiveTool('bucket');
                  }}
                  title="Flood fill area"
                  className={`pixel-btn py-1.5 px-1 border-2 border-[#2D3142] font-mono text-[11px] font-bold flex flex-col items-center justify-center gap-0.5 rounded-xs ${
                    activeTool === 'bucket'
                      ? 'bg-[#CADBFB] text-[#2D3142] pixel-shadow-sm font-black'
                      : 'bg-[#FAF8F5] text-[#2D3142]/80 hover:bg-[#F2EFE9]'
                  }`}
                >
                  <PaintBucket className="w-3.5 h-3.5" />
                  <span>FILL</span>
                </button>

                <button
                  type="button"
                  id="tool-picker-btn"
                  onClick={() => {
                    playMechanicalClick(soundEnabled);
                    setActiveTool('picker');
                  }}
                  title="Eyedropper sample color"
                  className={`pixel-btn py-1.5 px-1 border-2 border-[#2D3142] font-mono text-[11px] font-bold flex flex-col items-center justify-center gap-0.5 rounded-xs ${
                    activeTool === 'picker'
                      ? 'bg-[#FFE49E] text-[#2D3142] pixel-shadow-sm font-black'
                      : 'bg-[#FAF8F5] text-[#2D3142]/80 hover:bg-[#F2EFE9]'
                  }`}
                >
                  <Pipette className="w-3.5 h-3.5" />
                  <span>PICK</span>
                </button>
              </div>
            </div>

            {/* Color Palette Swatches */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block font-mono text-[10px] font-bold text-[#2D3142] uppercase">
                  COLOR SWATCHES:
                </label>
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-[9px] text-[#2D3142]/70">CUSTOM:</span>
                  <input
                    type="color"
                    id="pet-studio-custom-color"
                    value={selectedColor}
                    onChange={(e) => {
                      setSelectedColor(e.target.value);
                      if (activeTool !== 'pen' && activeTool !== 'bucket') {
                        setActiveTool('pen');
                      }
                    }}
                    className="w-5 h-5 rounded-xs border border-[#2D3142] cursor-pointer p-0 bg-transparent"
                  />
                </div>
              </div>

              <div className="grid grid-cols-8 gap-1 p-1.5 bg-[#FAF8F5] border-2 border-[#2D3142] rounded-md">
                {PALETTE.map((color) => {
                  const isSelected = selectedColor.toLowerCase() === color.toLowerCase() && activeTool !== 'eraser';
                  return (
                    <button
                      key={color}
                      type="button"
                      onClick={() => {
                        playMechanicalClick(soundEnabled);
                        setSelectedColor(color);
                        if (activeTool === 'eraser' || activeTool === 'picker') {
                          setActiveTool('pen');
                        }
                      }}
                      style={{ backgroundColor: color }}
                      title={color}
                      className={`w-6 h-6 rounded-xs border-2 border-[#2D3142] transition-transform ${
                        isSelected
                          ? 'scale-115 ring-2 ring-[#2D3142] z-10'
                          : 'hover:scale-105 opacity-95'
                      }`}
                    />
                  );
                })}
              </div>
            </div>

            {/* Live Stage Preview Card + Autosave Status */}
            <div className="p-2.5 bg-[#EBF3EC] border-2 border-[#2D3142] rounded-lg flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-[10px] font-bold text-[#35693F]">
                    STAGE {selectedStage} PREVIEW
                  </span>
                  <span className="font-mono text-[9px] font-bold px-1.5 py-0.2 bg-[#FAF8F5] border border-[#35693F]/40 text-[#35693F] rounded-xs">
                    {autosaveStatus === 'saving'
                      ? 'AUTOSAVING...'
                      : autosaveStatus === 'saved' || currentCustomArt
                      ? 'AUTOSAVED'
                      : 'AUTOSAVE ON'}
                  </span>
                </div>
                <div className="font-sans text-[11px] text-[#2D3142]/80 truncate mt-0.5">
                  {currentCustomArt ? 'Saved to stage · safe to switch tabs' : 'Strokes autosave automatically'}
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {/* Stage sprite box */}
                <div className="w-10 h-10 rounded-md border-2 border-[#2D3142] bg-[#FAF8F5] flex items-center justify-center p-0.5">
                  {currentCustomArt ? (
                    <img
                      src={currentCustomArt}
                      alt={`Stage ${selectedStage}`}
                      className="w-full h-full object-contain image-render-pixel"
                    />
                  ) : (
                    <span className="font-mono text-[9px] text-[#2D3142]/50 text-center">
                      Default
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Save & Reset Actions */}
            <div className="space-y-1.5 pt-1">
              <button
                type="button"
                id="apply-pet-art-btn"
                onClick={handleApplyArt}
                className="pixel-btn w-full min-h-[42px] px-3 py-2 bg-[#7FB685] hover:bg-[#A3CFAB] border-2 border-[#2D3142] font-mono text-xs font-bold text-[#2D3142] pixel-shadow-sm flex items-center justify-center gap-1.5"
              >
                <Check className="w-4 h-4 stroke-[3]" />
                <span>APPLY ART TO STAGE {selectedStage}</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="pixel-btn flex-1 py-1.5 px-2 bg-[#FAF8F5] hover:bg-[#CADBFB] border border-[#2D3142] font-mono text-[10px] font-bold text-[#2D3142] flex items-center justify-center gap-1"
                >
                  <Upload className="w-3 h-3" />
                  <span>Upload Image Instead</span>
                </button>

                {currentCustomArt && (
                  <button
                    type="button"
                    onClick={() => handleResetStage(selectedStage)}
                    className="pixel-btn py-1.5 px-2 bg-[#FAF8F5] hover:bg-[#ffdad6] border border-[#2D3142] font-mono text-[10px] font-bold text-[#ba1a1a] flex items-center justify-center gap-1 shrink-0"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Reset</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODE 2: IMAGE UPLOAD DIRECTLY FOR THIS STAGE                              */}
      {/* ========================================================================= */}
      {studioMode === 'upload' && (
        <div className="p-4 bg-[#EBF3EC] border-2 border-[#2D3142] rounded-xl space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <div className="font-mono text-xs font-bold text-[#35693F]">
                Upload Sprite for Stage {selectedStage}: {STAGE_LABELS[selectedStage].title}
              </div>
              <p className="font-sans text-[11px] text-[#2D3142]/80 mt-0.5">
                Upload any PNG, JPG, or pixel art sprite from your computer or phone.
              </p>
            </div>
          </div>

          <div className="p-3 bg-[#FAF8F5] border-2 border-[#2D3142] rounded-lg flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="font-mono text-xs font-bold text-[#2D3142]">
                Active Image for Stage {selectedStage}
              </div>
              <div className="font-sans text-[11px] text-[#2D3142]/70">
                {currentCustomArt ? 'Custom art currently active' : 'Default species art currently active'}
              </div>
            </div>

            {currentCustomArt ? (
              <img
                src={currentCustomArt}
                alt={`Stage ${selectedStage}`}
                className="w-12 h-12 rounded-md border-2 border-[#2D3142] bg-[#FAF8F5] object-contain image-render-pixel shrink-0"
              />
            ) : (
              <div className="w-12 h-12 rounded-md border-2 border-dashed border-[#2D3142]/40 bg-[#F2EFE9] flex items-center justify-center font-mono text-[9px] text-[#2D3142]/60 text-center shrink-0">
                Default Sprite
              </div>
            )}
          </div>

          <div className="flex flex-col sm:flex-row gap-2 pt-1">
            <button
              type="button"
              id="choose-custom-image-btn"
              onClick={() => fileInputRef.current?.click()}
              className="pixel-btn flex-1 min-h-[42px] px-4 py-2 bg-[#7FB685] hover:bg-[#A3CFAB] border-2 border-[#2D3142] font-mono text-xs font-bold text-[#2D3142] rounded-xs flex items-center justify-center gap-2 pixel-shadow-sm"
            >
              <Upload className="w-4 h-4" />
              <span>CHOOSE & UPLOAD IMAGE FILE</span>
            </button>

            {currentCustomArt && (
              <button
                type="button"
                onClick={() => handleResetStage(selectedStage)}
                className="pixel-btn min-h-[42px] px-3 py-2 bg-[#FAF8F5] hover:bg-[#ffdad6] border-2 border-[#2D3142] font-mono text-xs font-bold text-[#ba1a1a] rounded-xs flex items-center justify-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Reset to Default</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
