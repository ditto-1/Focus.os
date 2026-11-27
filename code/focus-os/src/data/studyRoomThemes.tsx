import React from 'react';
import { StudyRoomSky, StudyRoomThemeId } from '../types';

export const STUDY_ROOM_THEME_STORAGE_KEY = 'cozy_pixel_study_room_theme_v1';
export const STUDY_ROOM_THEME_EVENT = 'cozy-pixel-study-room-theme-change';

export const SKY_ORDER: StudyRoomSky[] = ['twilight', 'midnight', 'dusk', 'dawn'];

export const SKY_PALETTES: Record<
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

export const RAIN_DROPS = [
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

export interface StudyRoomSceneRenderArgs {
  sky: StudyRoomSky;
  lampOn: boolean;
  lightsOn: boolean;
  ambientNoise: boolean;
  showVinyl: boolean;
  isMusicPlaying: boolean;
  idPrefix: string;
}

export interface StudyRoomHotspotRect {
  left: string;
  top: string;
  width: string;
  height: string;
}

export interface StudyRoomThemeConfig {
  id: StudyRoomThemeId;
  name: string;
  shortName: string;
  tagline: string;
  swatchColors: [string, string, string];
  chrome: {
    overlayBg: string;
    headerBg: string;
    stageBg: string;
    footerBg: string;
    deckBg: string;
    controlBg: string;
    controlHoverBg: string;
    accentSoft: string;
  };
  labels: {
    skyButtonLabels: Record<StudyRoomSky, string>;
    skyShiftToast: (sky: StudyRoomSky) => string;
    lampLabel: string;
    lampOnToast: string;
    lampOffToast: string;
    lightsLabel: string;
    lightsOnToast: string;
    lightsOffToast: string;
    rainLabel: string;
    rainOnToast: string;
    rainOffToast: string;
    drinkAriaLabel: string;
    drinkTitle: string;
    drinkToast: (sipCount: number) => string;
    notebookAriaLabel: string;
    notebookTitle: string;
    notes: string[];
    petIdleSpeech: (petName: string) => string;
    windowTitle: string;
  };
  hotspots: {
    pet: { left: string; top: string };
    window: StudyRoomHotspotRect;
    vinyl: StudyRoomHotspotRect;
    notebook: StudyRoomHotspotRect;
    drink: StudyRoomHotspotRect;
    lamp: StudyRoomHotspotRect;
  };
  renderScene: (args: StudyRoomSceneRenderArgs) => React.ReactNode;
}

const VALID_THEME_IDS: ReadonlySet<string> = new Set([
  'cozy_loft',
  'rainy_cafe',
  'greenhouse',
  'arcane_library',
  'space_observatory',
]);

export function isValidStudyRoomTheme(value: unknown): value is StudyRoomThemeId {
  return typeof value === 'string' && VALID_THEME_IDS.has(value);
}

export function loadSavedStudyRoomTheme(): StudyRoomThemeId {
  if (typeof window === 'undefined') return 'cozy_loft';
  try {
    const saved = window.localStorage.getItem(STUDY_ROOM_THEME_STORAGE_KEY);
    return isValidStudyRoomTheme(saved) ? saved : 'cozy_loft';
  } catch {
    return 'cozy_loft';
  }
}

export function saveStudyRoomTheme(themeId: StudyRoomThemeId): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STUDY_ROOM_THEME_STORAGE_KEY, themeId);
    window.dispatchEvent(new CustomEvent(STUDY_ROOM_THEME_EVENT, { detail: themeId }));
  } catch {
    // Ignore storage errors
  }
}

// ============================================================================
// 1. COZY BEDROOM (Current signature room preserved faithfully)
// ============================================================================
function renderCozyLoftScene({
  sky,
  lampOn,
  lightsOn,
  ambientNoise,
  showVinyl,
  isMusicPlaying,
  idPrefix,
}: StudyRoomSceneRenderArgs) {
  const skyTheme = SKY_PALETTES[sky];
  const skyGradId = `${idPrefix}-loft-sky`;
  const lampGradId = `${idPrefix}-loft-lamp`;
  const winClipId = `${idPrefix}-loft-win-clip`;

  return (
    <svg
      viewBox="0 0 320 180"
      preserveAspectRatio="xMidYMid meet"
      shapeRendering="crispEdges"
      className="w-full h-full block"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={skyGradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={skyTheme.skyTop} />
          <stop offset="100%" stopColor={skyTheme.skyBottom} />
        </linearGradient>
        <linearGradient id={lampGradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFE19C" stopOpacity="0.48" />
          <stop offset="100%" stopColor="#F4A261" stopOpacity="0.06" />
        </linearGradient>
        <clipPath id={winClipId}>
          <rect x="30" y="28" width="68" height="62" />
        </clipPath>
      </defs>

      {/* BACK WALL */}
      <rect x="0" y="0" width="320" height="132" fill={skyTheme.wallTint} />
      {lampOn && <rect x="0" y="0" width="320" height="132" fill="#F8C390" opacity="0.1" />}
      <rect x="14" y="0" width="1" height="132" fill="#202336" opacity="0.28" />
      <rect x="122" y="0" width="1" height="132" fill="#202336" opacity="0.28" />
      <rect x="218" y="0" width="1" height="132" fill="#202336" opacity="0.28" />
      <rect x="302" y="0" width="1" height="132" fill="#202336" opacity="0.28" />
      <rect x="0" y="124" width="320" height="8" fill="#5E4639" />
      <rect x="0" y="124" width="320" height="2" fill="#816350" />
      <rect x="0" y="131" width="320" height="1" fill="#2D3142" />

      {/* WOODEN FLOOR */}
      <rect x="0" y="132" width="320" height="48" fill={skyTheme.floorTint} />
      {lampOn && <rect x="0" y="132" width="320" height="48" fill="#F4A261" opacity="0.08" />}
      <rect x="0" y="142" width="320" height="1" fill="#2D3142" opacity="0.35" />
      <rect x="0" y="153" width="320" height="1" fill="#2D3142" opacity="0.35" />
      <rect x="0" y="165" width="320" height="1" fill="#2D3142" opacity="0.35" />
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
      {[146, 151, 156, 161, 166].map((y) => (
        <React.Fragment key={y}>
          <rect x="43" y={y} width="3" height="2" fill="#FAF8F5" />
          <rect x="174" y={y} width="3" height="2" fill="#FAF8F5" />
        </React.Fragment>
      ))}

      {/* WINDOW */}
      <rect x="25" y="23" width="78" height="72" fill="#2D3142" />
      <rect x="27" y="25" width="74" height="68" fill="#8B6851" />
      <rect x="29" y="27" width="70" height="64" fill="#2D3142" />

      <g clipPath={`url(#${winClipId})`}>
        <rect x="30" y="28" width="68" height="62" fill={`url(#${skyGradId})`} />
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
        <rect x="30" y="75" width="18" height="15" fill="#20253A" />
        <rect x="46" y="70" width="22" height="20" fill="#1B2034" />
        <rect x="51" y="74" width="3" height="3" fill="#F8C390" opacity="0.85" />
        <rect x="57" y="74" width="3" height="3" fill="#F8C390" opacity="0.85" />
        <rect x="68" y="77" width="30" height="13" fill="#20253A" />
        <rect x="34" y="69" width="6" height="6" fill="#355843" />
        <rect x="82" y="71" width="8" height="6" fill="#355843" />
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

      <rect x="63" y="28" width="2" height="62" fill="#8B6851" />
      <rect x="30" y="58" width="68" height="2" fill="#8B6851" />
      <rect x="29" y="27" width="8" height="64" fill="#7FB685" />
      <rect x="35" y="27" width="2" height="64" fill="#5A8C61" />
      <rect x="91" y="27" width="8" height="64" fill="#7FB685" />
      <rect x="91" y="27" width="2" height="64" fill="#5A8C61" />
      <rect x="21" y="21" width="86" height="2" fill="#2D3142" />
      <rect x="22" y="94" width="84" height="5" fill="#A67C5E" />
      <rect x="22" y="98" width="84" height="2" fill="#2D3142" />
      <rect x="42" y="88" width="7" height="6" fill="#E08B5E" />
      <rect x="43" y="83" width="5" height="5" fill="#7FB685" />
      <rect x="45" y="81" width="2" height="2" fill="#A3CFAB" />

      {/* FAIRY LIGHTS GARLAND */}
      <path d="M 10 10 Q 80 26 160 12 Q 240 26 310 10" fill="none" stroke="#2D3142" strokeWidth="1.5" />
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
            fill={lightsOn ? bulb.c : '#4C5069'}
            className={lightsOn ? bulb.cls : undefined}
          />
          {lightsOn && (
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

      {/* FLOATING BOOKSHELF & IVY */}
      <rect x="132" y="48" width="84" height="4" fill="#8B6851" />
      <rect x="132" y="52" width="84" height="2" fill="#2D3142" />
      <rect x="142" y="54" width="3" height="5" fill="#2D3142" />
      <rect x="202" y="54" width="3" height="5" fill="#2D3142" />
      <rect x="137" y="34" width="6" height="14" fill="#7FB685" />
      <rect x="143" y="32" width="5" height="16" fill="#CADBFB" />
      <rect x="148" y="36" width="6" height="12" fill="#F4A261" />
      <rect x="154" y="35" width="5" height="13" fill="#FAF8F5" />
      <rect x="160" y="37" width="6" height="11" fill="#E08B5E" />
      <rect x="167" y="39" width="4" height="9" fill="#9CB4DD" />
      <rect x="176" y="38" width="12" height="10" fill="#FAF8F5" />
      <rect x="178" y="40" width="8" height="6" fill="#2D3142" />
      <rect x="180" y="42" width="4" height="2" fill="#7FB685" />
      <rect x="195" y="39" width="12" height="9" fill="#D98A63" />
      <rect x="194" y="37" width="14" height="3" fill="#E8A07D" />
      <rect x="196" y="32" width="10" height="6" fill="#5A8C61" />
      <rect x="198" y="30" width="6" height="4" fill="#7FB685" />
      <rect x="205" y="42" width="3" height="10" fill="#7FB685" />
      <rect x="207" y="50" width="3" height="9" fill="#5A8C61" />

      {/* CORKBOARD */}
      <rect x="234" y="34" width="62" height="42" fill="#2D3142" />
      <rect x="236" y="36" width="58" height="38" fill="#8B6851" />
      <rect x="238" y="38" width="54" height="34" fill="#D6A97A" />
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

      {/* DESK & CHAIR */}
      <rect x="122" y="148" width="166" height="4" fill="#202336" opacity="0.35" />
      <rect x="164" y="92" width="28" height="22" fill="#A67C5E" />
      <rect x="166" y="94" width="24" height="8" fill="#8B6851" />
      <rect x="162" y="114" width="32" height="5" fill="#7FB685" />
      <rect x="166" y="119" width="3" height="24" fill="#5E4639" />
      <rect x="187" y="119" width="3" height="24" fill="#5E4639" />
      <rect x="124" y="109" width="7" height="40" fill="#6E4E3B" />
      <rect x="276" y="109" width="7" height="40" fill="#6E4E3B" />
      <rect x="240" y="109" width="37" height="36" fill="#8B6851" />
      <rect x="242" y="112" width="33" height="9" fill="#A67C5E" />
      <rect x="255" y="116" width="7" height="2" fill="#FAF8F5" />
      <rect x="242" y="124" width="33" height="9" fill="#A67C5E" />
      <rect x="255" y="128" width="7" height="2" fill="#FAF8F5" />
      <rect x="242" y="136" width="33" height="7" fill="#A67C5E" />
      <rect x="118" y="103" width="168" height="7" fill="#B58969" />
      <rect x="118" y="103" width="168" height="2" fill="#CEA384" />
      <rect x="118" y="109" width="168" height="2" fill="#2D3142" />

      {/* LAMP */}
      {lampOn && <polygon points="250,78 264,78 292,106 218,106" fill={`url(#${lampGradId})`} />}
      <rect x="255" y="100" width="14" height="3" fill="#2D3142" />
      <rect x="261" y="83" width="3" height="17" fill="#5E6478" />
      <rect x="254" y="75" width="9" height="8" fill="#5E6478" />
      <polygon points="247,78 263,78 259,70 251,70" fill={lampOn ? '#F8C390' : '#A8B0C2'} />
      <rect x="251" y="78" width="8" height="2" fill={lampOn ? '#FFF3B0' : '#7B8296'} />

      {/* NOTEBOOK */}
      <rect x="166" y="98" width="32" height="6" fill="#FAF8F5" />
      <rect x="166" y="103" width="32" height="1" fill="#2D3142" />
      <rect x="181" y="98" width="2" height="6" fill="#CADBFB" />
      <rect x="169" y="100" width="9" height="1" fill="#2D3142" opacity="0.45" />
      <rect x="185" y="100" width="10" height="1" fill="#2D3142" opacity="0.45" />
      <rect x="200" y="101" width="8" height="2" fill="#35693F" />

      {/* MATCHA MUG */}
      <rect x="208" y="94" width="9" height="9" fill="#FAF8F5" />
      <rect x="209" y="95" width="7" height="2" fill="#7FB685" />
      <rect x="217" y="96" width="3" height="5" fill="#FAF8F5" />
      <rect x="217" y="97" width="2" height="3" fill={skyTheme.wallTint} />
      <g className="pixel-steam-1">
        <rect x="210" y="89" width="2" height="3" fill="#FAF8F5" />
        <rect x="212" y="87" width="2" height="2" fill="#FAF8F5" />
      </g>
      <g className="pixel-steam-2">
        <rect x="214" y="88" width="2" height="3" fill="#CADBFB" />
      </g>

      {/* VINYL TURNTABLE */}
      {showVinyl && (
        <g>
          <rect x="124" y="92" width="34" height="11" fill="#F2EFE9" />
          <rect x="124" y="92" width="34" height="2" fill="#FAF8F5" />
          <rect x="124" y="101" width="34" height="2" fill="#2D3142" />
          <rect x="128" y="87" width="22" height="5" fill="#2D3142" />
          <rect x="130" y="88" width="18" height="2" fill={isMusicPlaying ? '#CADBFB' : '#F4A261'} />
          <rect x="138" y="85" width="2" height="3" fill="#FAF8F5" />
          <rect x="152" y="88" width="3" height="4" fill="#2D3142" />
          <rect x={isMusicPlaying ? 144 : 153} y="88" width={isMusicPlaying ? 9 : 2} height="2" fill="#7FB685" />
          <rect x="127" y="96" width="2" height="2" fill={isMusicPlaying ? '#7FB685' : '#F4A261'} />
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

      {/* FLOOR PLANT */}
      <rect x="10" y="127" width="16" height="14" fill="#D98A63" />
      <rect x="8" y="124" width="20" height="4" fill="#E8A07D" />
      <rect x="14" y="110" width="4" height="14" fill="#46724D" />
      <rect x="7" y="106" width="10" height="8" fill="#7FB685" />
      <rect x="16" y="101" width="12" height="9" fill="#5A8C61" />
      <rect x="11" y="96" width="9" height="7" fill="#A3CFAB" />

      {/* PET CUSHION */}
      <rect x="72" y="150" width="38" height="9" fill="#F8C390" />
      <rect x="74" y="148" width="34" height="4" fill="#FCE0BE" />
      <rect x="72" y="158" width="38" height="2" fill="#2D3142" />
    </svg>
  );
}

// ============================================================================
// 2. CORNER CAFÉ (Warm Brick Coffeehouse Booth, Espresso Bar & Cobblestone Window)
// ============================================================================
function renderRainyCafeScene({
  sky,
  lampOn,
  lightsOn,
  ambientNoise,
  showVinyl,
  isMusicPlaying,
  idPrefix,
}: StudyRoomSceneRenderArgs) {
  const skyTheme = SKY_PALETTES[sky];
  const skyGradId = `${idPrefix}-cafe-sky`;
  const lampGradId = `${idPrefix}-cafe-lamp`;
  const winClipId = `${idPrefix}-cafe-win-clip`;

  const brickColors = ['#693B32', '#7B463B', '#5A322A'];

  return (
    <svg
      viewBox="0 0 320 180"
      preserveAspectRatio="xMidYMid meet"
      shapeRendering="crispEdges"
      className="w-full h-full block"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={skyGradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={skyTheme.skyTop} />
          <stop offset="100%" stopColor={skyTheme.skyBottom} />
        </linearGradient>
        <linearGradient id={lampGradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFE4A3" stopOpacity="0.52" />
          <stop offset="100%" stopColor="#F4A261" stopOpacity="0.06" />
        </linearGradient>
        <clipPath id={winClipId}>
          <path d="M 22 90 L 22 44 Q 22 24 57 24 Q 92 24 92 44 L 92 90 Z" />
        </clipPath>
      </defs>

      {/* BRICK UPPER WALL */}
      <rect x="0" y="0" width="320" height="88" fill="#4D2B24" />
      {[0, 8, 16, 24, 32, 40, 48, 56, 64, 72, 80].map((y, rowIdx) =>
        Array.from({ length: 17 }).map((_, colIdx) => {
          const x = colIdx * 20 - (rowIdx % 2 === 0 ? 0 : 10);
          const fill = brickColors[(rowIdx + colIdx) % brickColors.length];
          return <rect key={`${rowIdx}-${colIdx}`} x={x} y={y} width="18" height="6" fill={fill} />;
        })
      )}

      {/* CEILING TIMBER BEAM */}
      <rect x="0" y="0" width="320" height="8" fill="#2A1B18" />
      <rect x="0" y="7" width="320" height="2" fill="#1B110E" />
      {[42, 128, 214, 296].map((x) => (
        <rect key={x} x={x} y="0" width="8" height="11" fill="#3B251F" />
      ))}

      {/* LOWER WALNUT WAINSCOT PANELING */}
      <rect x="0" y="88" width="320" height="44" fill="#4B2F25" />
      <rect x="0" y="86" width="320" height="3" fill="#734A3B" />
      <rect x="0" y="128" width="320" height="4" fill="#2D1C17" />
      {[12, 100, 172, 232, 298].map((x) => (
        <rect key={x} x={x} y="92" width="2" height="34" fill="#352019" />
      ))}

      {lampOn && <rect x="0" y="0" width="320" height="132" fill="#FFCA85" opacity="0.09" />}

      {/* CHECKERBOARD CAFÉ TILE FLOOR */}
      <rect x="0" y="132" width="320" height="48" fill="#4E382F" />
      {[132, 144, 156, 168].map((y, rIdx) =>
        Array.from({ length: 20 }).map((_, cIdx) => {
          const isLight = (rIdx + cIdx) % 2 === 0;
          return (
            <rect
              key={`tile-${rIdx}-${cIdx}`}
              x={cIdx * 16}
              y={y}
              width="16"
              height="12"
              fill={isLight ? '#D7C8B3' : '#5E4438'}
              opacity={isLight ? 0.85 : 0.9}
            />
          );
        })
      )}
      {lampOn && <rect x="0" y="132" width="320" height="48" fill="#F4A261" opacity="0.08" />}

      {/* ARCHED STOREFRONT WINDOW */}
      <path d="M 18 94 L 18 42 Q 18 19 57 19 Q 96 19 96 42 L 96 94 Z" fill="#241816" />
      <path d="M 20 92 L 20 43 Q 20 22 57 22 Q 94 22 94 43 L 94 92 Z" fill="#7D543D" />

      <g clipPath={`url(#${winClipId})`}>
        <rect x="22" y="24" width="70" height="66" fill={`url(#${skyGradId})`} />
        {skyTheme.showStars && (
          <g>
            <rect x="30" y="34" width="2" height="2" fill="#FAF8F5" className="pixel-twinkle-slow" />
            <rect x="49" y="30" width="1" height="1" fill="#FFE6A7" />
            <rect x="75" y="37" width="2" height="2" fill="#CADBFB" className="pixel-twinkle-offset" />
          </g>
        )}
        {skyTheme.celestial === 'crescent' && (
          <g>
            <rect x="74" y="31" width="8" height="8" fill="#FFF3C4" />
            <rect x="77" y="31" width="5" height="5" fill={skyTheme.skyTop} />
          </g>
        )}
        {skyTheme.celestial === 'fullmoon' && <rect x="73" y="31" width="9" height="9" fill="#FAF8F5" />}
        {skyTheme.celestial === 'sunset' && (
          <g>
            <rect x="46" y="60" width="18" height="9" fill="#F8C390" />
            <rect x="28" y="42" width="16" height="3" fill="#F4A261" opacity="0.65" />
          </g>
        )}
        {skyTheme.celestial === 'sunbeams' && (
          <g>
            <rect x="72" y="31" width="10" height="10" fill="#FFF3B0" />
            <rect x="30" y="42" width="18" height="4" fill="#FAF8F5" opacity="0.8" />
          </g>
        )}

        {/* Opposite shopfront across cobblestone street */}
        <rect x="22" y="66" width="26" height="24" fill="#2A2433" />
        <rect x="27" y="72" width="5" height="6" fill="#F8C390" opacity="0.9" />
        <rect x="36" y="72" width="5" height="6" fill="#F8C390" opacity="0.7" />
        <rect x="64" y="62" width="28" height="28" fill="#231E2B" />
        <rect x="70" y="70" width="6" height="7" fill="#FFE19C" opacity="0.8" />
        {/* Striped café awning visible outside upper edge */}
        {[22, 30, 38, 46, 54, 62, 70, 78, 86].map((ax, idx) => (
          <rect key={ax} x={ax} y="24" width="8" height="5" fill={idx % 2 === 0 ? '#A84236' : '#FAF8F5'} />
        ))}
        {/* Vintage iron streetlamp */}
        <rect x="55" y="54" width="2" height="36" fill="#1C1D28" />
        <rect x="52" y="51" width="8" height="4" fill="#FFE599" />
        <rect x="50" y="49" width="12" height="10" fill="#FFE599" opacity="0.22" />
        {/* Cobblestone street line */}
        <rect x="22" y="86" width="70" height="4" fill="#3B3A47" />

        {ambientNoise && (
          <g>
            {RAIN_DROPS.map((drop, i) => (
              <rect
                key={i}
                x={Math.max(24, drop.x - 4)}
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

      {/* Window mullions & wooden sill */}
      <rect x="56" y="24" width="2" height="66" fill="#7D543D" />
      <rect x="22" y="61" width="70" height="2" fill="#7D543D" />
      <rect x="16" y="92" width="82" height="5" fill="#8E5E44" />
      <rect x="16" y="96" width="82" height="2" fill="#241816" />
      {/* Tiny coffee jar on window sill */}
      <rect x="28" y="85" width="7" height="7" fill="#D8CBB8" opacity="0.85" />
      <rect x="29" y="88" width="5" height="4" fill="#5E3A28" />
      <rect x="27" y="83" width="9" height="2" fill="#7D543D" />

      {/* CHALKBOARD CAFÉ MENU */}
      <rect x="108" y="22" width="54" height="38" fill="#241816" />
      <rect x="110" y="24" width="50" height="34" fill="#8B6851" />
      <rect x="112" y="26" width="46" height="30" fill="#23292E" />
      <rect x="117" y="30" width="24" height="2" fill="#F8C390" />
      <rect x="117" y="36" width="32" height="1" fill="#FAF8F5" opacity="0.8" />
      <rect x="117" y="41" width="26" height="1" fill="#7FB685" opacity="0.85" />
      <rect x="117" y="46" width="30" height="1" fill="#FAF8F5" opacity="0.7" />
      <rect x="117" y="51" width="20" height="1" fill="#CADBFB" opacity="0.8" />

      {/* BRASS WALL CLOCK & VINYL POSTER */}
      <rect x="171" y="26" width="16" height="16" fill="#D9A760" />
      <rect x="173" y="28" width="12" height="12" fill="#FAF8F5" />
      <rect x="178" y="30" width="2" height="5" fill="#2D3142" />
      <rect x="178" y="33" width="4" height="2" fill="#2D3142" />

      <rect x="196" y="24" width="24" height="28" fill="#241816" />
      <rect x="198" y="26" width="20" height="24" fill="#FAF8F5" />
      <rect x="202" y="30" width="12" height="12" fill="#2D3142" />
      <rect x="206" y="34" width="4" height="4" fill="#F4A261" />

      {/* HANGING EDISON PENDANT BULBS (Lights Toggle) */}
      {[
        { x: 56, len: 14, cls: 'pixel-twinkle-slow' },
        { x: 135, len: 12, cls: 'pixel-twinkle-offset' },
        { x: 214, len: 15, cls: 'pixel-twinkle-slow' },
        { x: 280, len: 13, cls: 'pixel-twinkle-offset' },
      ].map((p, idx) => (
        <g key={idx}>
          <rect x={p.x} y="8" width="1" height={p.len} fill="#1B110E" />
          <rect x={p.x - 1} y={8 + p.len} width="3" height="3" fill="#B88746" />
          <rect
            x={p.x - 1}
            y={11 + p.len}
            width="3"
            height="4"
            fill={lightsOn ? '#FFE19C' : '#554A46'}
            className={lightsOn ? p.cls : undefined}
          />
          {lightsOn && (
            <rect
              x={p.x - 3}
              y={10 + p.len}
              width="7"
              height="7"
              fill="#F8C390"
              opacity="0.24"
              className={p.cls}
            />
          )}
        </g>
      ))}

      {/* ESPRESSO & PASTRY BAR COUNTER (Left-Center) */}
      <rect x="104" y="96" width="64" height="36" fill="#5D3A2D" />
      <rect x="102" y="94" width="68" height="4" fill="#8C5B44" />
      <rect x="104" y="102" width="28" height="24" fill="#472B21" />
      <rect x="136" y="102" width="28" height="24" fill="#472B21" />
      {/* Copper/Chrome Espresso Machine */}
      <rect x="108" y="74" width="24" height="20" fill="#B5BFC9" />
      <rect x="108" y="72" width="24" height="4" fill="#D98A63" />
      <rect x="112" y="83" width="16" height="9" fill="#2D3142" />
      <rect x="115" y="87" width="4" height="5" fill="#FAF8F5" />
      <rect x="122" y="87" width="4" height="5" fill="#FAF8F5" />
      {/* Stacked Cups & Croissant Cloche */}
      <rect x="136" y="86" width="6" height="8" fill="#FAF8F5" />
      <rect x="137" y="80" width="5" height="6" fill="#CADBFB" />
      <rect x="146" y="82" width="16" height="12" fill="#DCE8F5" opacity="0.45" />
      <rect x="149" y="88" width="10" height="5" fill="#E39B56" />
      <rect x="145" y="92" width="18" height="2" fill="#8B6851" />

      {/* PLUSH VELVET BOOTH SEAT (Far Right) */}
      <rect x="276" y="68" width="38" height="64" fill="#2C5444" />
      <rect x="278" y="72" width="32" height="36" fill="#3B6E59" />
      <rect x="284" y="80" width="2" height="2" fill="#203D31" />
      <rect x="296" y="80" width="2" height="2" fill="#203D31" />
      <rect x="284" y="94" width="2" height="2" fill="#203D31" />
      <rect x="296" y="94" width="2" height="2" fill="#203D31" />
      <rect x="266" y="110" width="48" height="12" fill="#7D4E38" />
      <rect x="268" y="122" width="46" height="10" fill="#3B251F" />

      {/* BISTRO PEDESTAL STUDY TABLE */}
      <rect x="186" y="146" width="90" height="4" fill="#1B110E" opacity="0.35" />
      <rect x="227" y="108" width="8" height="38" fill="#36221C" />
      <rect x="215" y="143" width="32" height="4" fill="#B88746" />
      <rect x="180" y="102" width="108" height="6" fill="#9E6A4B" />
      <rect x="180" y="102" width="108" height="2" fill="#BE8764" />
      <rect x="180" y="108" width="108" height="2" fill="#241816" />

      {/* CAFÉ TABLE LAMP */}
      {lampOn && <polygon points="266,80 282,80 302,104 242,104" fill={`url(#${lampGradId})`} />}
      <rect x="269" y="99" width="12" height="3" fill="#B88746" />
      <rect x="274" y="81" width="2" height="18" fill="#D9A760" />
      <polygon points="264,81 284,81 280,73 268,73" fill={lampOn ? '#F8C390' : '#7D7470'} />
      <rect x="268" y="81" width="12" height="2" fill={lampOn ? '#FFF3B0' : '#57504D'} />

      {/* LEATHER CAFÉ JOURNAL & PEN */}
      <rect x="220" y="97" width="26" height="5" fill="#FAF8F5" />
      <rect x="219" y="101" width="28" height="2" fill="#6E3B2E" />
      <rect x="232" y="97" width="2" height="5" fill="#F4A261" />
      <rect x="222" y="99" width="8" height="1" fill="#2D3142" opacity="0.45" />
      <rect x="236" y="99" width="7" height="1" fill="#2D3142" opacity="0.45" />

      {/* STEAMING LATTE CUP */}
      <rect x="251" y="94" width="9" height="8" fill="#FAF8F5" />
      <rect x="252" y="95" width="7" height="2" fill="#C48F65" />
      <rect x="254" y="95" width="3" height="1" fill="#FAF8F5" />
      <rect x="260" y="96" width="3" height="4" fill="#FAF8F5" />
      <rect x="250" y="101" width="11" height="1" fill="#D8CBB8" />
      <g className="pixel-steam-1">
        <rect x="253" y="88" width="2" height="3" fill="#FAF8F5" />
        <rect x="255" y="86" width="2" height="2" fill="#FAF8F5" />
      </g>
      <g className="pixel-steam-2">
        <rect x="257" y="87" width="2" height="3" fill="#F8C390" />
      </g>

      {/* VINYL TURNTABLE */}
      {showVinyl && (
        <g>
          <rect x="184" y="92" width="32" height="10" fill="#5D3A2D" />
          <rect x="184" y="92" width="32" height="2" fill="#B88746" />
          <rect x="188" y="87" width="20" height="5" fill="#1F1C1E" />
          <rect x="190" y="88" width="16" height="2" fill={isMusicPlaying ? '#F8C390' : '#7FB685'} />
          <rect x="197" y="85" width="2" height="3" fill="#FAF8F5" />
          <rect x="210" y="88" width="3" height="4" fill="#D9A760" />
          <rect x={isMusicPlaying ? 203 : 211} y="88" width={isMusicPlaying ? 8 : 2} height="2" fill="#FAF8F5" />
          <rect x="187" y="96" width="2" height="2" fill={isMusicPlaying ? '#7FB685' : '#F4A261'} />
          {isMusicPlaying && (
            <g>
              <g className="pixel-note-1">
                <rect x="194" y="75" width="2" height="6" fill="#F8C390" />
                <rect x="194" y="75" width="4" height="2" fill="#F8C390" />
                <rect x="192" y="80" width="3" height="2" fill="#F8C390" />
              </g>
              <g className="pixel-note-2">
                <rect x="204" y="71" width="2" height="6" fill="#CADBFB" />
                <rect x="204" y="71" width="4" height="2" fill="#CADBFB" />
                <rect x="202" y="76" width="3" height="2" fill="#CADBFB" />
              </g>
            </g>
          )}
        </g>
      )}

      {/* CAFÉ FLOOR RUG & PET CUSHION */}
      <rect x="34" y="145" width="76" height="22" fill="#A84236" opacity="0.8" />
      <rect x="37" y="148" width="70" height="16" fill="#D7C8B3" opacity="0.7" />
      <rect x="50" y="150" width="38" height="9" fill="#E8B987" />
      <rect x="52" y="148" width="34" height="4" fill="#FAF0E1" />
      <rect x="50" y="158" width="38" height="2" fill="#241816" />
    </svg>
  );
}

// ============================================================================
// 3. SUNLIT CONSERVATORY (Panoramic Glasshouse, Terracotta & Hanging Plants)
// ============================================================================
function renderGreenhouseScene({
  sky,
  lampOn,
  lightsOn,
  ambientNoise,
  showVinyl,
  isMusicPlaying,
  idPrefix,
}: StudyRoomSceneRenderArgs) {
  const skyTheme = SKY_PALETTES[sky];
  const skyGradId = `${idPrefix}-gh-sky`;
  const lampGradId = `${idPrefix}-gh-lamp`;
  const glassClipId = `${idPrefix}-gh-glass-clip`;

  return (
    <svg
      viewBox="0 0 320 180"
      preserveAspectRatio="xMidYMid meet"
      shapeRendering="crispEdges"
      className="w-full h-full block"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={skyGradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={skyTheme.skyTop} />
          <stop offset="100%" stopColor={skyTheme.skyBottom} />
        </linearGradient>
        <linearGradient id={lampGradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFE8A3" stopOpacity="0.48" />
          <stop offset="100%" stopColor="#F4A261" stopOpacity="0.06" />
        </linearGradient>
        <clipPath id={glassClipId}>
          <rect x="8" y="12" width="304" height="96" />
        </clipPath>
      </defs>

      {/* PANORAMIC GARDEN SKY THROUGH GLASSHOUSE PANES */}
      <g clipPath={`url(#${glassClipId})`}>
        <rect x="8" y="12" width="304" height="96" fill={`url(#${skyGradId})`} />

        {skyTheme.showStars && (
          <g>
            <rect x="34" y="22" width="2" height="2" fill="#FAF8F5" className="pixel-twinkle-slow" />
            <rect x="88" y="30" width="1" height="1" fill="#FFE6A7" />
            <rect x="148" y="20" width="2" height="2" fill="#CADBFB" className="pixel-twinkle-offset" />
            <rect x="218" y="26" width="2" height="2" fill="#FFE6A7" className="pixel-twinkle-slow" />
            <rect x="278" y="22" width="1" height="1" fill="#FAF8F5" />
          </g>
        )}

        {skyTheme.celestial === 'crescent' && (
          <g>
            <rect x="68" y="24" width="9" height="9" fill="#FFF3C4" />
            <rect x="71" y="24" width="6" height="6" fill={skyTheme.skyTop} />
          </g>
        )}
        {skyTheme.celestial === 'fullmoon' && <rect x="66" y="24" width="10" height="10" fill="#FAF8F5" />}
        {skyTheme.celestial === 'sunset' && (
          <g>
            <rect x="52" y="64" width="22" height="10" fill="#F8C390" />
            <rect x="110" y="38" width="26" height="4" fill="#E8998D" opacity="0.55" />
            <rect x="216" y="44" width="24" height="4" fill="#F4A261" opacity="0.5" />
          </g>
        )}
        {skyTheme.celestial === 'sunbeams' && (
          <g>
            <rect x="66" y="24" width="12" height="12" fill="#FFF3B0" />
            <rect x="128" y="30" width="24" height="5" fill="#FAF8F5" opacity="0.75" />
            <rect x="234" y="36" width="26" height="5" fill="#FAF8F5" opacity="0.65" />
          </g>
        )}

        {/* Distant rolling garden hills & foliage silhouettes */}
        <rect x="8" y="84" width="90" height="24" fill="#3B5D4A" />
        <rect x="78" y="78" width="120" height="30" fill="#314E3E" />
        <rect x="176" y="82" width="136" height="26" fill="#3B5D4A" />
        {/* Cypress & hedge crowns outside glass */}
        <rect x="26" y="68" width="14" height="16" fill="#2A4435" />
        <rect x="52" y="74" width="18" height="10" fill="#467258" />
        <rect x="114" y="64" width="16" height="16" fill="#2A4435" />
        <rect x="256" y="68" width="18" height="16" fill="#2A4435" />

        {/* Garden rain/mist outside glass */}
        {ambientNoise && (
          <g>
            {[...RAIN_DROPS, { x: 145, delay: '0.25s', h: 7 }, { x: 205, delay: '0.6s', h: 6 }, { x: 265, delay: '0.4s', h: 7 }].map(
              (drop, i) => (
                <rect
                  key={i}
                  x={drop.x}
                  y="14"
                  width="1"
                  height={drop.h}
                  fill="#CADBFB"
                  className="pixel-rain-drop"
                  style={{ animationDelay: drop.delay }}
                />
              )
            )}
          </g>
        )}
      </g>

      {/* IRON & SAGE GLASSHOUSE FRAME & RAFTERS */}
      <rect x="0" y="0" width="320" height="12" fill="#2C4238" />
      <rect x="0" y="10" width="320" height="3" fill="#476658" />
      <rect x="0" y="12" width="8" height="96" fill="#2C4238" />
      <rect x="312" y="12" width="8" height="96" fill="#2C4238" />
      {[82, 160, 238].map((x) => (
        <g key={x}>
          <rect x={x} y="12" width="4" height="96" fill="#3B574B" />
          <rect x={x + 1} y="12" width="1" height="96" fill="#577A6B" />
        </g>
      ))}
      <rect x="8" y="54" width="304" height="2" fill="#3B574B" />

      {/* LIMESTONE KNEE-WALL */}
      <rect x="0" y="106" width="320" height="26" fill="#7D7366" />
      <rect x="0" y="105" width="320" height="3" fill="#A69B8C" />
      {[0, 32, 64, 96, 128, 160, 192, 224, 256, 288].map((x, idx) => (
        <React.Fragment key={x}>
          <rect x={x + 2} y="110" width="28" height="8" fill={idx % 2 === 0 ? '#918677' : '#857A6C'} />
          <rect x={x + 14} y="120" width="28" height="9" fill={idx % 2 === 0 ? '#857A6C' : '#968B7C'} />
        </React.Fragment>
      ))}
      <rect x="0" y="131" width="320" height="1" fill="#2C4238" />

      {lampOn && <rect x="0" y="0" width="320" height="132" fill="#FFE6A7" opacity="0.08" />}

      {/* TERRACOTTA CONSERVATORY FLOOR */}
      <rect x="0" y="132" width="320" height="48" fill="#8C513C" />
      {[132, 144, 156, 168].map((y, rIdx) =>
        Array.from({ length: 16 }).map((_, cIdx) => (
          <rect
            key={`paver-${rIdx}-${cIdx}`}
            x={cIdx * 20 + (rIdx % 2 === 0 ? 1 : 10)}
            y={y + 1}
            width="18"
            height="10"
            fill={(rIdx + cIdx) % 2 === 0 ? '#A66249' : '#94553E'}
          />
        ))
      )}
      {lampOn && <rect x="0" y="132" width="320" height="48" fill="#F4A261" opacity="0.07" />}

      {/* OVERHANGING VINES & HANGING MACRAMÉ PLANTERS */}
      {[18, 56, 112, 186, 266, 294].map((x, idx) => (
        <g key={x}>
          <rect x={x} y="12" width="18" height="5" fill="#46724D" />
          <rect x={x + 4} y="16" width="8" height={idx % 2 === 0 ? 8 : 5} fill="#7FB685" />
        </g>
      ))}
      {[
        { x: 42, y: 30 },
        { x: 122, y: 26 },
        { x: 256, y: 28 },
      ].map((hp, i) => (
        <g key={i}>
          <rect x={hp.x + 5} y="12" width="1" height={hp.y - 12} fill="#D6C3A5" />
          <rect x={hp.x} y={hp.y} width="12" height="7" fill="#D98A63" />
          <rect x={hp.x - 2} y={hp.y - 4} width="16" height="5" fill="#5A8C61" />
          <rect x={hp.x + 2} y={hp.y + 6} width="3" height="8" fill="#7FB685" />
          <rect x={hp.x + 8} y={hp.y + 6} width="2" height="6" fill="#A3CFAB" />
        </g>
      ))}

      {/* HANGING TERRARIUM FAIRY LANTERNS (Lights Toggle) */}
      {[
        { x: 24, y: 22, cls: 'pixel-twinkle-slow' },
        { x: 84, y: 25, cls: 'pixel-twinkle-offset' },
        { x: 158, y: 21, cls: 'pixel-twinkle-slow' },
        { x: 204, y: 26, cls: 'pixel-twinkle-offset' },
        { x: 240, y: 20, cls: 'pixel-twinkle-slow' },
        { x: 296, y: 24, cls: 'pixel-twinkle-offset' },
      ].map((orb, i) => (
        <g key={i}>
          <rect x={orb.x + 1} y="12" width="1" height={orb.y - 12} fill="#2C4238" />
          <rect
            x={orb.x}
            y={orb.y}
            width="4"
            height="5"
            fill={lightsOn ? '#FFF3B0' : '#566A60'}
            className={lightsOn ? orb.cls : undefined}
          />
          {lightsOn && (
            <rect
              x={orb.x - 2}
              y={orb.y - 1}
              width="8"
              height="7"
              fill="#A3CFAB"
              opacity="0.25"
              className={orb.cls}
            />
          )}
        </g>
      ))}

      {/* IRON CORNER PLANT STAND (Far Left) */}
      <rect x="10" y="96" width="26" height="3" fill="#2C4238" />
      <rect x="12" y="99" width="2" height="34" fill="#2C4238" />
      <rect x="32" y="99" width="2" height="34" fill="#2C4238" />
      <rect x="12" y="116" width="22" height="2" fill="#2C4238" />
      <rect x="13" y="88" width="9" height="8" fill="#D98A63" />
      <rect x="11" y="79" width="12" height="9" fill="#7FB685" />
      <rect x="16" y="76" width="3" height="3" fill="#F8C390" />
      <rect x="24" y="90" width="8" height="6" fill="#E08B5E" />
      <rect x="23" y="83" width="10" height="7" fill="#5A8C61" />
      <rect x="18" y="109" width="10" height="7" fill="#D98A63" />
      <rect x="19" y="103" width="8" height="6" fill="#A3CFAB" />

      {/* CEDAR POTTING & STUDY WORKBENCH */}
      <rect x="142" y="148" width="154" height="4" fill="#2C4238" opacity="0.3" />
      <rect x="146" y="109" width="6" height="40" fill="#7A5234" />
      <rect x="284" y="109" width="6" height="40" fill="#7A5234" />
      {/* Lower slatted shelf + watering can + clay pots */}
      <rect x="146" y="132" width="144" height="4" fill="#8A5E3B" />
      <rect x="162" y="122" width="12" height="10" fill="#D98A63" />
      <rect x="178" y="124" width="10" height="8" fill="#E08B5E" />
      <rect x="256" y="121" width="14" height="11" fill="#C97B4B" />
      <rect x="248" y="123" width="8" height="2" fill="#C97B4B" />
      <rect x="270" y="123" width="4" height="6" fill="#C97B4B" />

      {/* Main cedar tabletop */}
      <rect x="140" y="102" width="156" height="7" fill="#B88456" />
      <rect x="140" y="102" width="156" height="2" fill="#D4A375" />
      <rect x="140" y="108" width="156" height="2" fill="#2C4238" />

      {/* BRASS SUN LANTERN */}
      {lampOn && <polygon points="255,80 272,80 294,104 234,104" fill={`url(#${lampGradId})`} />}
      <rect x="257" y="99" width="13" height="3" fill="#2C4238" />
      <rect x="258" y="80" width="11" height="19" fill={lampOn ? '#FFF3B0' : '#7E8E85'} />
      <rect x="257" y="79" width="2" height="20" fill="#B88746" />
      <rect x="268" y="79" width="2" height="20" fill="#B88746" />
      <polygon points="255,79 272,79 267,73 260,73" fill="#B88746" />

      {/* SMALL GLASS TERRARIUM DOME ON RIGHT */}
      <rect x="278" y="90" width="12" height="12" fill="#DCE8F5" opacity="0.5" />
      <rect x="280" y="94" width="8" height="6" fill="#7FB685" />
      <rect x="278" y="100" width="12" height="2" fill="#7A5234" />

      {/* BOTANICAL FIELD JOURNAL & PRESSED LEAF */}
      <rect x="186" y="97" width="30" height="5" fill="#FAF8F5" />
      <rect x="186" y="101" width="30" height="1" fill="#2C4238" />
      <rect x="200" y="97" width="2" height="5" fill="#7FB685" />
      <rect x="190" y="98" width="6" height="3" fill="#A3CFAB" />
      <rect x="205" y="99" width="8" height="1" fill="#2C4238" opacity="0.45" />

      {/* STEAMING CHAMOMILE TEAPOT & CUP */}
      <rect x="223" y="93" width="10" height="9" fill="#7FB685" />
      <rect x="225" y="91" width="6" height="2" fill="#A3CFAB" />
      <rect x="235" y="96" width="6" height="6" fill="#FAF8F5" />
      <rect x="236" y="97" width="4" height="1" fill="#FFE19C" />
      <g className="pixel-steam-1">
        <rect x="236" y="90" width="2" height="3" fill="#FAF8F5" />
      </g>
      <g className="pixel-steam-2">
        <rect x="238" y="88" width="2" height="3" fill="#FFF3B0" />
      </g>

      {/* VINYL TURNTABLE */}
      {showVinyl && (
        <g>
          <rect x="146" y="92" width="32" height="10" fill="#E8DFCE" />
          <rect x="146" y="92" width="32" height="2" fill="#FAF8F5" />
          <rect x="150" y="87" width="20" height="5" fill="#2C4238" />
          <rect x="152" y="88" width="16" height="2" fill={isMusicPlaying ? '#A3CFAB' : '#F4A261'} />
          <rect x="159" y="85" width="2" height="3" fill="#FAF8F5" />
          <rect x="172" y="88" width="3" height="4" fill="#2C4238" />
          <rect x={isMusicPlaying ? 165 : 173} y="88" width={isMusicPlaying ? 8 : 2} height="2" fill="#7FB685" />
          <rect x="149" y="96" width="2" height="2" fill={isMusicPlaying ? '#7FB685' : '#F4A261'} />
          {isMusicPlaying && (
            <g>
              <g className="pixel-note-1">
                <rect x="156" y="75" width="2" height="6" fill="#FFF3B0" />
                <rect x="156" y="75" width="4" height="2" fill="#FFF3B0" />
                <rect x="154" y="80" width="3" height="2" fill="#FFF3B0" />
              </g>
              <g className="pixel-note-2">
                <rect x="166" y="71" width="2" height="6" fill="#A3CFAB" />
                <rect x="166" y="71" width="4" height="2" fill="#A3CFAB" />
                <rect x="164" y="76" width="3" height="2" fill="#A3CFAB" />
              </g>
            </g>
          )}
        </g>
      )}

      {/* JUTE MAT & WILLOW PET BASKET */}
      <rect x="42" y="144" width="94" height="24" fill="#D2BC95" />
      <rect x="45" y="147" width="88" height="18" fill="#BFA47A" />
      <rect x="64" y="150" width="38" height="9" fill="#9E764E" />
      <rect x="66" y="148" width="34" height="4" fill="#A3CFAB" />
      <rect x="64" y="158" width="38" height="2" fill="#2C4238" />
    </svg>
  );
}

// ============================================================================
// 4. MIDNIGHT LIBRARY (Gothic Tower Archive, Rolling Ladder & Banker's Lamp)
// ============================================================================
function renderArcaneLibraryScene({
  sky,
  lampOn,
  lightsOn,
  ambientNoise,
  showVinyl,
  isMusicPlaying,
  idPrefix,
}: StudyRoomSceneRenderArgs) {
  const skyTheme = SKY_PALETTES[sky];
  const skyGradId = `${idPrefix}-lib-sky`;
  const lampGradId = `${idPrefix}-lib-lamp`;
  const winClipId = `${idPrefix}-lib-win-clip`;

  const tomeColors = ['#9E3B42', '#3F7054', '#3D5685', '#B5893C', '#6E4C7A', '#C26B46'];

  return (
    <svg
      viewBox="0 0 320 180"
      preserveAspectRatio="xMidYMid meet"
      shapeRendering="crispEdges"
      className="w-full h-full block"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={skyGradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={skyTheme.skyTop} />
          <stop offset="100%" stopColor={skyTheme.skyBottom} />
        </linearGradient>
        <linearGradient id={lampGradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFE19C" stopOpacity="0.5" />
          <stop offset="100%" stopColor="#F4A261" stopOpacity="0.06" />
        </linearGradient>
        <clipPath id={winClipId}>
          <path d="M 27 92 L 27 44 L 56 22 L 85 44 L 85 92 Z" />
        </clipPath>
      </defs>

      {/* DEEP STONE & MAHOGANY LIBRARY WALL */}
      <rect x="0" y="0" width="320" height="132" fill="#232132" />
      {[12, 34, 56, 78, 100].map((y, rIdx) =>
        [0, 32, 64, 96, 234, 266, 298].map((x, cIdx) => (
          <rect
            key={`stone-${rIdx}-${cIdx}`}
            x={x + (rIdx % 2 === 0 ? 1 : 6)}
            y={y}
            width="28"
            height="18"
            fill="#2B283C"
            opacity="0.6"
          />
        ))
      )}
      <rect x="0" y="114" width="320" height="18" fill="#3C2621" />
      <rect x="0" y="113" width="320" height="2" fill="#593A31" />
      <rect x="0" y="131" width="320" height="1" fill="#171320" />
      {lampOn && <rect x="0" y="0" width="320" height="132" fill="#F8C390" opacity="0.08" />}

      {/* DARK WALNUT FLOOR */}
      <rect x="0" y="132" width="320" height="48" fill="#32201B" />
      <rect x="0" y="143" width="320" height="1" fill="#1B1210" opacity="0.5" />
      <rect x="0" y="155" width="320" height="1" fill="#1B1210" opacity="0.5" />
      <rect x="0" y="167" width="320" height="1" fill="#1B1210" opacity="0.5" />
      {lampOn && <rect x="0" y="132" width="320" height="48" fill="#F4A261" opacity="0.07" />}

      {/* PERSIAN SCHOLAR'S CARPET */}
      <rect x="38" y="143" width="130" height="27" fill="#7D293B" />
      <rect x="41" y="146" width="124" height="21" fill="#D9A760" opacity="0.65" />
      <rect x="45" y="149" width="116" height="15" fill="#591B29" />
      <rect x="92" y="153" width="22" height="7" fill="#D9A760" opacity="0.7" />
      <rect x="38" y="143" width="130" height="1" fill="#1B1210" />
      <rect x="38" y="169" width="130" height="1" fill="#1B1210" />

      {/* GOTHIC POINTED-ARCH WINDOW */}
      <path d="M 22 94 L 22 43 L 56 17 L 90 43 L 90 94 Z" fill="#171422" />
      <path d="M 25 92 L 25 44 L 56 20 L 87 44 L 87 92 Z" fill="#5B4C62" />

      <g clipPath={`url(#${winClipId})`}>
        <rect x="27" y="22" width="58" height="70" fill={`url(#${skyGradId})`} />
        {skyTheme.showStars && (
          <g>
            <rect x="38" y="42" width="2" height="2" fill="#FAF8F5" className="pixel-twinkle-slow" />
            <rect x="55" y="32" width="2" height="2" fill="#FFE6A7" className="pixel-twinkle-offset" />
            <rect x="72" y="46" width="1" height="1" fill="#CADBFB" />
          </g>
        )}
        {skyTheme.celestial === 'crescent' && (
          <g>
            <rect x="65" y="34" width="8" height="8" fill="#FFF3C4" />
            <rect x="68" y="34" width="5" height="5" fill={skyTheme.skyTop} />
          </g>
        )}
        {skyTheme.celestial === 'fullmoon' && <rect x="64" y="34" width="9" height="9" fill="#FAF8F5" />}
        {skyTheme.celestial === 'sunset' && (
          <g>
            <rect x="47" y="64" width="18" height="9" fill="#F8C390" />
            <rect x="34" y="48" width="18" height="3" fill="#E8998D" opacity="0.6" />
          </g>
        )}
        {skyTheme.celestial === 'sunbeams' && (
          <g>
            <rect x="64" y="34" width="10" height="10" fill="#FFF3B0" />
            <rect x="34" y="46" width="16" height="4" fill="#FAF8F5" opacity="0.75" />
          </g>
        )}
        {/* Misty mountain peaks */}
        <polygon points="27,92 43,66 59,92" fill="#23243B" />
        <polygon points="48,92 67,62 85,92" fill="#1C1E33" />
        {ambientNoise && (
          <g>
            {RAIN_DROPS.slice(0, 7).map((drop, i) => (
              <rect
                key={i}
                x={Math.max(29, drop.x - 6)}
                y="24"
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

      {/* Gothic stone tracery & velvet drapes */}
      <rect x="55" y="24" width="2" height="68" fill="#463B4D" />
      <rect x="27" y="59" width="58" height="2" fill="#463B4D" />
      <rect x="25" y="42" width="7" height="50" fill="#7D293B" />
      <rect x="30" y="42" width="2" height="50" fill="#591B29" />
      <rect x="80" y="42" width="7" height="50" fill="#7D293B" />
      <rect x="80" y="42" width="2" height="50" fill="#591B29" />
      <rect x="21" y="92" width="70" height="5" fill="#4E3F54" />

      {/* FLOOR-TO-CEILING MAHOGANY BOOKCASE + ROLLING LADDER */}
      <rect x="108" y="10" width="114" height="122" fill="#42261E" />
      <rect x="112" y="14" width="106" height="114" fill="#2A1713" />
      {[38, 64, 90, 114].map((sy) => (
        <rect key={sy} x="110" y={sy} width="110" height="4" fill="#6B3E2E" />
      ))}
      {/* Row 1 books + astrolabe */}
      {[116, 123, 129, 136, 143, 150, 157, 164].map((bx, i) => (
        <rect
          key={`r1-${bx}`}
          x={bx}
          y={20 + (i % 3)}
          width="5"
          height={18 - (i % 3)}
          fill={tomeColors[i % tomeColors.length]}
        />
      ))}
      <rect x="178" y="24" width="10" height="10" fill="#D9A760" />
      <rect x="180" y="26" width="6" height="6" fill="#2A1713" />
      <rect x="182" y="34" width="2" height="4" fill="#D9A760" />
      {/* Row 2 books + hourglass */}
      {[116, 122, 129, 136, 142, 149, 156, 163, 170, 177].map((bx, i) => (
        <rect
          key={`r2-${bx}`}
          x={bx}
          y={46 + ((i + 1) % 3)}
          width="5"
          height={18 - ((i + 1) % 3)}
          fill={tomeColors[(i + 2) % tomeColors.length]}
        />
      ))}
      <rect x="190" y="50" width="7" height="14" fill="#D9A760" />
      <rect x="192" y="52" width="3" height="10" fill="#CADBFB" />
      {/* Row 3 books + scrolls */}
      {[116, 123, 130, 137, 144, 151, 158].map((bx, i) => (
        <rect
          key={`r3-${bx}`}
          x={bx}
          y={72 + (i % 2)}
          width="6"
          height={18 - (i % 2)}
          fill={tomeColors[(i + 4) % tomeColors.length]}
        />
      ))}
      <rect x="172" y="83" width="18" height="5" fill="#F2E4C9" />
      <rect x="174" y="78" width="16" height="5" fill="#E6D2AE" />
      {/* Brass ladder rail + diagonal rolling ladder */}
      <rect x="108" y="16" width="114" height="2" fill="#D9A760" />
      <line x1="205" y1="18" x2="188" y2="132" stroke="#8C5942" strokeWidth="3" />
      <line x1="217" y1="18" x2="200" y2="132" stroke="#8C5942" strokeWidth="3" />
      {[32, 48, 64, 80, 96, 112].map((ry, idx) => (
        <rect key={ry} x={203 - idx * 2} y={ry} width="12" height="2" fill="#D9A760" />
      ))}

      {/* WALL CANDLE SCONCES & ENCHANTED STAR-MOTES (Lights Toggle) */}
      {[96, 232].map((sx) => (
        <g key={sx}>
          <rect x={sx} y="54" width="6" height="3" fill="#B88746" />
          <rect x={sx + 2} y="46" width="2" height="8" fill="#FAF8F5" />
          {lightsOn && (
            <g className="pixel-twinkle-slow">
              <rect x={sx + 2} y="42" width="2" height="4" fill="#FFE19C" />
              <rect x={sx} y="40" width="6" height="7" fill="#F8C390" opacity="0.28" />
            </g>
          )}
        </g>
      ))}
      {lightsOn &&
        [
          { x: 36, y: 12, cls: 'pixel-twinkle-slow', c: '#FFE599' },
          { x: 96, y: 18, cls: 'pixel-twinkle-offset', c: '#CADBFB' },
          { x: 158, y: 8, cls: 'pixel-twinkle-slow', c: '#FFE599' },
          { x: 244, y: 16, cls: 'pixel-twinkle-offset', c: '#F8C390' },
          { x: 274, y: 26, cls: 'pixel-twinkle-slow', c: '#FFE599' },
          { x: 298, y: 14, cls: 'pixel-twinkle-offset', c: '#CADBFB' },
        ].map((mote, i) => (
          <g key={i} className={mote.cls}>
            <rect x={mote.x} y={mote.y} width="2" height="2" fill={mote.c} />
            <rect x={mote.x - 1} y={mote.y - 1} width="4" height="4" fill={mote.c} opacity="0.25" />
          </g>
        ))}

      {/* WALL TAPESTRY / STAR CHART (Far Right Wall) */}
      <rect x="248" y="34" width="46" height="40" fill="#171422" />
      <rect x="250" y="36" width="42" height="36" fill="#2A2640" />
      <rect x="252" y="38" width="38" height="32" fill="#1F2238" />
      <rect x="268" y="48" width="6" height="6" fill="#D9A760" />
      <rect x="258" y="44" width="2" height="2" fill="#CADBFB" />
      <rect x="282" y="56" width="2" height="2" fill="#FFE599" />
      <rect x="262" y="62" width="2" height="2" fill="#FAF8F5" />

      {/* SCHOLAR'S DESK & VELVET CHAIR */}
      <rect x="142" y="148" width="158" height="4" fill="#171320" opacity="0.4" />
      <rect x="184" y="82" width="28" height="32" fill="#6B3E2E" />
      <rect x="187" y="85" width="22" height="22" fill="#7D293B" />
      <rect x="148" y="109" width="8" height="40" fill="#4A2B20" />
      <rect x="286" y="109" width="8" height="40" fill="#4A2B20" />
      <rect x="252" y="109" width="35" height="36" fill="#593326" />
      <rect x="255" y="112" width="29" height="10" fill="#6B3E2E" />
      <rect x="266" y="116" width="6" height="2" fill="#D9A760" />
      <rect x="255" y="125" width="29" height="10" fill="#6B3E2E" />
      <rect x="266" y="129" width="6" height="2" fill="#D9A760" />

      <rect x="144" y="102" width="154" height="7" fill="#7D4936" />
      <rect x="144" y="102" width="154" height="2" fill="#995D47" />
      <rect x="144" y="108" width="154" height="2" fill="#1B1210" />

      {/* EMERALD-SHADED BANKER'S LAMP */}
      {lampOn && <polygon points="252,81 271,81 294,104 230,104" fill={`url(#${lampGradId})`} />}
      <rect x="255" y="99" width="13" height="3" fill="#B88746" />
      <rect x="260" y="82" width="3" height="17" fill="#D9A760" />
      <polygon points="250,82 273,82 269,74 254,74" fill={lampOn ? '#438A5E' : '#324B3C'} />
      <rect x="253" y="82" width="17" height="2" fill={lampOn ? '#FFF3B0' : '#4C5E53'} />

      {/* DESKTOP BRASS GLOBE */}
      <rect x="281" y="99" width="10" height="3" fill="#593326" />
      <rect x="285" y="96" width="2" height="3" fill="#D9A760" />
      <rect x="280" y="84" width="12" height="12" fill="#3B6285" />
      <rect x="282" y="86" width="5" height="4" fill="#7FB685" />
      <rect x="287" y="90" width="4" height="4" fill="#7FB685" />

      {/* ILLUMINATED GRIMOIRE & QUILL */}
      <rect x="188" y="97" width="32" height="6" fill="#F2E4C9" />
      <rect x="187" y="102" width="34" height="2" fill="#7D293B" />
      <rect x="203" y="97" width="2" height="7" fill="#B83B4B" />
      <rect x="191" y="99" width="9" height="1" fill="#2D3142" opacity="0.5" />
      <rect x="208" y="99" width="9" height="1" fill="#2D3142" opacity="0.5" />
      {/* Feather quill */}
      <rect x="220" y="92" width="2" height="8" fill="#FAF8F5" />
      <rect x="221" y="90" width="3" height="3" fill="#CADBFB" />

      {/* STEAMING SPICED CHAI GOBLET */}
      <rect x="227" y="94" width="9" height="8" fill="#D9A760" />
      <rect x="228" y="95" width="7" height="2" fill="#F4A261" />
      <rect x="236" y="96" width="2" height="4" fill="#D9A760" />
      <g className="pixel-steam-1">
        <rect x="229" y="89" width="2" height="3" fill="#FAF8F5" />
      </g>
      <g className="pixel-steam-2">
        <rect x="232" y="87" width="2" height="3" fill="#F8C390" />
      </g>

      {/* VINYL TURNTABLE */}
      {showVinyl && (
        <g>
          <rect x="148" y="92" width="32" height="10" fill="#42261E" />
          <rect x="148" y="92" width="32" height="2" fill="#D9A760" />
          <rect x="152" y="87" width="20" height="5" fill="#1B1926" />
          <rect x="154" y="88" width="16" height="2" fill={isMusicPlaying ? '#D9A760' : '#CADBFB'} />
          <rect x="161" y="85" width="2" height="3" fill="#FAF8F5" />
          <rect x="174" y="88" width="3" height="4" fill="#D9A760" />
          <rect x={isMusicPlaying ? 167 : 175} y="88" width={isMusicPlaying ? 8 : 2} height="2" fill="#7FB685" />
          <rect x="151" y="96" width="2" height="2" fill={isMusicPlaying ? '#7FB685' : '#F4A261'} />
          {isMusicPlaying && (
            <g>
              <g className="pixel-note-1">
                <rect x="158" y="75" width="2" height="6" fill="#FFE599" />
                <rect x="158" y="75" width="4" height="2" fill="#FFE599" />
                <rect x="156" y="80" width="3" height="2" fill="#FFE599" />
              </g>
              <g className="pixel-note-2">
                <rect x="168" y="71" width="2" height="6" fill="#CADBFB" />
                <rect x="168" y="71" width="4" height="2" fill="#CADBFB" />
                <rect x="166" y="76" width="3" height="2" fill="#CADBFB" />
              </g>
            </g>
          )}
        </g>
      )}

      {/* ROYAL PLUM PET CUSHION */}
      <rect x="64" y="150" width="38" height="9" fill="#6D3252" />
      <rect x="66" y="148" width="34" height="4" fill="#9E567C" />
      <rect x="64" y="158" width="38" height="2" fill="#1B1210" />
      <rect x="62" y="154" width="2" height="3" fill="#D9A760" />
      <rect x="102" y="154" width="2" height="3" fill="#D9A760" />
    </svg>
  );
}

// ============================================================================
// 5. ORBITAL POD (Retro-Future Space Station Study Cabin & Ringed Planet View)
// ============================================================================
function renderSpaceObservatoryScene({
  sky,
  lampOn,
  lightsOn,
  ambientNoise,
  showVinyl,
  isMusicPlaying,
  idPrefix,
}: StudyRoomSceneRenderArgs) {
  const skyGradId = `${idPrefix}-space-sky`;
  const lampGradId = `${idPrefix}-space-lamp`;
  const portClipId = `${idPrefix}-space-port-clip`;

  const spacePalettes: Record<
    StudyRoomSky,
    { top: string; bottom: string; planet: string; ring: string; horizon: string }
  > = {
    twilight: {
      top: '#0D1326',
      bottom: '#2C2859',
      planet: '#9BB1E8',
      ring: '#F8C390',
      horizon: '#6A83C9',
    },
    midnight: {
      top: '#070A17',
      bottom: '#141B36',
      planet: '#C2D0F2',
      ring: '#CADBFB',
      horizon: '#475A91',
    },
    dusk: {
      top: '#241838',
      bottom: '#7A3D58',
      planet: '#F4A261',
      ring: '#FFE599',
      horizon: '#E8998D',
    },
    dawn: {
      top: '#172D4F',
      bottom: '#D49A6A',
      planet: '#8EC5B6',
      ring: '#FFF3C4',
      horizon: '#FBE0B4',
    },
  };

  const sp = spacePalettes[sky];

  return (
    <svg
      viewBox="0 0 320 180"
      preserveAspectRatio="xMidYMid meet"
      shapeRendering="crispEdges"
      className="w-full h-full block"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={skyGradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={sp.top} />
          <stop offset="100%" stopColor={sp.bottom} />
        </linearGradient>
        <linearGradient id={lampGradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFF0B8" stopOpacity="0.48" />
          <stop offset="100%" stopColor="#F4A261" stopOpacity="0.06" />
        </linearGradient>
        <clipPath id={portClipId}>
          <circle cx="64" cy="58" r="33" />
        </clipPath>
      </defs>

      {/* BRUSHED TITANIUM BULKHEAD + WARM TEAK ACOUSTIC SLATS */}
      <rect x="0" y="0" width="320" height="132" fill="#2A3346" />
      <rect x="0" y="0" width="320" height="12" fill="#1D2433" />
      {/* Chamfered hull ribs */}
      <rect x="112" y="12" width="4" height="120" fill="#1E2536" />
      <rect x="234" y="12" width="4" height="120" fill="#1E2536" />
      {/* Cozy teak wood lower acoustic paneling */}
      <rect x="0" y="98" width="320" height="34" fill="#6E4E3B" />
      <rect x="0" y="96" width="320" height="3" fill="#8B6851" />
      {[12, 24, 36, 124, 136, 248, 260, 272, 284, 296, 308].map((sx) => (
        <rect key={sx} x={sx} y="100" width="2" height="30" fill="#4E3527" />
      ))}
      <rect x="0" y="131" width="320" height="1" fill="#151A26" />
      {lampOn && <rect x="0" y="0" width="320" height="132" fill="#F8C390" opacity="0.07" />}

      {/* RECESSED OVERHEAD CABIN LED STRIPS (Lights Toggle) */}
      <rect
        x="18"
        y="9"
        width="88"
        height="3"
        fill={lightsOn ? '#A8E6CF' : '#404B61'}
      />
      <rect
        x="128"
        y="9"
        width="96"
        height="3"
        fill={lightsOn ? '#CADBFB' : '#404B61'}
      />
      <rect
        x="246"
        y="9"
        width="56"
        height="3"
        fill={lightsOn ? '#F8C390' : '#404B61'}
      />
      {lightsOn && (
        <g opacity="0.16">
          <rect x="18" y="12" width="88" height="10" fill="#A8E6CF" />
          <rect x="128" y="12" width="96" height="10" fill="#CADBFB" />
          <rect x="246" y="12" width="56" height="10" fill="#F8C390" />
        </g>
      )}

      {/* RIVETED ORBITAL DECK FLOOR */}
      <rect x="0" y="132" width="320" height="48" fill="#202738" />
      <rect x="0" y="144" width="320" height="1" fill="#141824" />
      <rect x="0" y="157" width="320" height="1" fill="#141824" />
      <rect x="0" y="170" width="320" height="1" fill="#141824" />
      {[40, 120, 200, 280].map((fx) => (
        <rect key={fx} x={fx} y="132" width="1" height="48" fill="#141824" />
      ))}
      {lampOn && <rect x="0" y="132" width="320" height="48" fill="#F4A261" opacity="0.06" />}

      {/* WOVEN COBALT & SAGE CABIN RUG */}
      <rect x="42" y="144" width="102" height="24" fill="#354563" />
      <rect x="45" y="147" width="96" height="18" fill="#CADBFB" opacity="0.45" />
      <rect x="49" y="150" width="88" height="12" fill="#7FB685" opacity="0.55" />
      <rect x="42" y="144" width="102" height="1" fill="#141824" />
      <rect x="42" y="167" width="102" height="1" fill="#141824" />

      {/* REINFORCED CIRCULAR ORBITAL VIEWPORT */}
      <circle cx="64" cy="58" r="38" fill="#181E2B" />
      <circle cx="64" cy="58" r="36" fill="#52607A" />
      <circle cx="64" cy="58" r="34" fill="#181E2B" />

      <g clipPath={`url(#${portClipId})`}>
        <rect x="28" y="22" width="72" height="72" fill={`url(#${skyGradId})`} />
        {/* Twinkling stars */}
        <rect x="38" y="34" width="2" height="2" fill="#FAF8F5" className="pixel-twinkle-slow" />
        <rect x="82" y="36" width="2" height="2" fill="#FFE6A7" className="pixel-twinkle-offset" />
        <rect x="74" y="54" width="1" height="1" fill="#CADBFB" />
        <rect x="40" y="64" width="1" height="1" fill="#FAF8F5" />
        <rect x="86" y="62" width="2" height="2" fill="#CADBFB" className="pixel-twinkle-slow" />
        <rect x="64" y="32" width="1" height="1" fill="#FAF8F5" />

        {/* Pixel Ringed Planet */}
        <rect x="45" y="42" width="16" height="16" fill={sp.planet} />
        <rect x="47" y="44" width="10" height="4" fill="#FAF8F5" opacity="0.35" />
        <rect x="38" y="49" width="30" height="2" fill={sp.ring} />
        <rect x="42" y="51" width="22" height="1" fill={sp.ring} opacity="0.7" />

        {/* Curved Orbital Horizon Glow */}
        <rect x="28" y="81" width="72" height="13" fill={sp.horizon} opacity="0.85" />
        <rect x="28" y="85" width="72" height="10" fill="#18223D" />

        {/* Cosmic star-drift / meteor streaks when Ambient / Rain toggle is ON */}
        {ambientNoise && (
          <g>
            {RAIN_DROPS.slice(0, 7).map((drop, i) => (
              <rect
                key={i}
                x={Math.max(32, Math.min(92, drop.x))}
                y="26"
                width="1"
                height={drop.h}
                fill="#A8E6CF"
                className="pixel-rain-drop"
                style={{ animationDelay: drop.delay }}
              />
            ))}
          </g>
        )}
      </g>

      {/* Viewport Rivets & Specular Glint */}
      {[24, 92].map((vy) =>
        [64].map((vx) => <rect key={`${vx}-${vy}`} x={vx - 1} y={vy} width="2" height="2" fill="#9AA8C2" />)
      )}
      <rect x="30" y="57" width="2" height="2" fill="#9AA8C2" />
      <rect x="96" y="57" width="2" height="2" fill="#9AA8C2" />

      {/* RETRO CRT TELEMETRY MONITOR */}
      <rect x="122" y="28" width="40" height="30" fill="#181E2B" />
      <rect x="124" y="30" width="36" height="26" fill="#D5DCE8" />
      <rect x="127" y="33" width="30" height="18" fill="#162826" />
      <rect x="130" y="41" width="6" height="2" fill="#7FB685" />
      <rect x="136" y="38" width="6" height="2" fill="#7FB685" />
      <rect x="142" y="42" width="6" height="2" fill="#7FB685" />
      <rect x="148" y="37" width="5" height="2" fill="#A8E6CF" />
      <rect x="150" y="46" width="3" height="2" fill="#F8C390" />

      {/* FLOATING CABIN SHELF + BIO-DOME FERN + HOLO PROJECTOR */}
      <rect x="168" y="56" width="62" height="4" fill="#8B6851" />
      <rect x="168" y="60" width="62" height="2" fill="#181E2B" />
      {/* Bio-Dome Space Fern */}
      <rect x="174" y="42" width="14" height="14" fill="#CADBFB" opacity="0.45" />
      <rect x="176" y="46" width="10" height="7" fill="#7FB685" />
      <rect x="178" y="44" width="6" height="4" fill="#A3CFAB" />
      <rect x="173" y="53" width="16" height="3" fill="#52607A" />
      {/* Mini Holographic Star Projector */}
      <rect x="195" y="52" width="12" height="4" fill="#52607A" />
      {lightsOn && (
        <g className="pixel-twinkle-slow">
          <rect x="199" y="41" width="4" height="4" fill="#A8E6CF" />
          <rect x="195" y="44" width="2" height="2" fill="#CADBFB" />
          <rect x="205" y="45" width="2" height="2" fill="#F8C390" />
        </g>
      )}
      {/* Star-atlas binders */}
      <rect x="213" y="42" width="5" height="14" fill="#F4A261" />
      <rect x="218" y="40" width="5" height="16" fill="#CADBFB" />
      <rect x="223" y="43" width="4" height="13" fill="#7FB685" />

      {/* MISSION PATCH & CONSTELLATION PINBOARD (Right Wall) */}
      <rect x="244" y="28" width="54" height="40" fill="#181E2B" />
      <rect x="246" y="30" width="50" height="36" fill="#39465E" />
      <rect x="250" y="35" width="14" height="12" fill="#FAF8F5" />
      <rect x="253" y="38" width="8" height="6" fill="#7FB685" />
      <rect x="268" y="36" width="12" height="12" fill="#F8C390" />
      <rect x="272" y="40" width="4" height="4" fill="#2D3142" />
      <rect x="283" y="37" width="9" height="14" fill="#CADBFB" />
      <rect x="252" y="51" width="22" height="10" fill="#202738" />
      <rect x="256" y="55" width="2" height="2" fill="#FFE599" />
      <rect x="264" y="53" width="2" height="2" fill="#A8E6CF" />
      <rect x="270" y="57" width="2" height="2" fill="#CADBFB" />

      {/* CANTILEVERED CONSOLE DESK & POD CHAIR */}
      <rect x="136" y="148" width="158" height="4" fill="#141824" opacity="0.45" />
      <rect x="180" y="86" width="28" height="24" fill="#46546E" />
      <rect x="183" y="89" width="22" height="14" fill="#7FB685" />
      <rect x="138" y="109" width="7" height="40" fill="#3E4B63" />
      <rect x="284" y="109" width="7" height="40" fill="#3E4B63" />
      <rect x="134" y="102" width="160" height="7" fill="#D5DCE8" />
      <rect x="134" y="102" width="160" height="2" fill="#FAF8F5" />
      <rect x="134" y="108" width="160" height="2" fill="#8B6851" />

      {/* ARTICULATED STUDIO TASK LIGHT */}
      {lampOn && <polygon points="250,80 268,80 292,104 226,104" fill={`url(#${lampGradId})`} />}
      <rect x="257" y="99" width="13" height="3" fill="#3E4B63" />
      <rect x="263" y="82" width="2" height="17" fill="#9AA8C2" />
      <rect x="250" y="75" width="16" height="5" fill="#52607A" />
      <rect x="251" y="79" width="14" height="2" fill={lampOn ? '#FFE599' : '#3E4B63'} />

      {/* E-INK MISSION LOGPAD */}
      <rect x="182" y="97" width="32" height="5" fill="#3E4B63" />
      <rect x="184" y="98" width="28" height="3" fill="#D4F0E2" />
      <rect x="186" y="99" width="12" height="1" fill="#2D3142" opacity="0.55" />
      <rect x="200" y="99" width="8" height="1" fill="#35693F" opacity="0.7" />

      {/* INSULATED SPACE MUG */}
      <rect x="222" y="93" width="9" height="9" fill="#F4A261" />
      <rect x="222" y="93" width="9" height="2" fill="#FAF8F5" />
      <rect x="231" y="95" width="2" height="4" fill="#D5DCE8" />
      <g className="pixel-steam-1">
        <rect x="224" y="88" width="2" height="3" fill="#FAF8F5" />
      </g>
      <g className="pixel-steam-2">
        <rect x="227" y="86" width="2" height="3" fill="#CADBFB" />
      </g>

      {/* VINYL / CASSETTE DECK MODULE */}
      {showVinyl && (
        <g>
          <rect x="140" y="92" width="34" height="10" fill="#52607A" />
          <rect x="140" y="92" width="34" height="2" fill="#9AA8C2" />
          <rect x="144" y="87" width="20" height="5" fill="#181E2B" />
          <rect x="146" y="88" width="16" height="2" fill={isMusicPlaying ? '#A8E6CF' : '#CADBFB'} />
          <rect x="153" y="85" width="2" height="3" fill="#FAF8F5" />
          <rect x="166" y="88" width="3" height="4" fill="#D5DCE8" />
          <rect x={isMusicPlaying ? 159 : 167} y="88" width={isMusicPlaying ? 8 : 2} height="2" fill="#F4A261" />
          <rect x="143" y="96" width="2" height="2" fill={isMusicPlaying ? '#7FB685' : '#F4A261'} />
          {isMusicPlaying && (
            <g>
              <g className="pixel-note-1">
                <rect x="150" y="75" width="2" height="6" fill="#A8E6CF" />
                <rect x="150" y="75" width="4" height="2" fill="#A8E6CF" />
                <rect x="148" y="80" width="3" height="2" fill="#A8E6CF" />
              </g>
              <g className="pixel-note-2">
                <rect x="160" y="71" width="2" height="6" fill="#F8C390" />
                <rect x="160" y="71" width="4" height="2" fill="#F8C390" />
                <rect x="158" y="76" width="3" height="2" fill="#F8C390" />
              </g>
            </g>
          )}
        </g>
      )}

      {/* ORBITAL DOCKING PET BED */}
      <rect x="64" y="150" width="38" height="9" fill="#52607A" />
      <rect x="66" y="148" width="34" height="4" fill="#CADBFB" />
      <rect x="64" y="158" width="38" height="2" fill="#181E2B" />
      <rect x="67" y="153" width="4" height="2" fill="#7FB685" />
    </svg>
  );
}

export const STUDY_ROOM_THEMES: StudyRoomThemeConfig[] = [
  {
    id: 'cozy_loft',
    name: 'Cozy Bedroom',
    shortName: 'Bedroom',
    tagline: 'Warm wood loft, fairy lights & oak study desk',
    swatchColors: ['#363A52', '#B58969', '#7FB685'],
    chrome: {
      overlayBg: '#1B1E2E',
      headerBg: 'rgba(22, 25, 44, 0.95)',
      stageBg: '#161928',
      footerBg: 'rgba(20, 23, 40, 0.95)',
      deckBg: 'rgba(34, 38, 59, 0.92)',
      controlBg: 'rgba(36, 40, 63, 0.9)',
      controlHoverBg: '#313757',
      accentSoft: '#CADBFB',
    },
    labels: {
      skyButtonLabels: {
        twilight: 'Twilight',
        midnight: 'Midnight',
        dusk: 'Dusk',
        dawn: 'Morning',
      },
      skyShiftToast: (sky) => `Window sky shifted to ${SKY_PALETTES[sky].label}`,
      lampLabel: 'Lamp',
      lampOnToast: 'Warm desk lamp switched on',
      lampOffToast: 'Desk lamp dimmed for stargazing',
      lightsLabel: 'Lights',
      lightsOnToast: 'Fairy lights twinkling',
      lightsOffToast: 'Fairy lights turned off',
      rainLabel: 'Rain',
      rainOnToast: 'Soft rain outside window',
      rainOffToast: 'Window rain cleared',
      drinkAriaLabel: 'Warm matcha mug',
      drinkTitle: 'Sip warm matcha',
      drinkToast: (sipCount) => `Warm matcha brewed · Sip #${sipCount} · Stay hydrated`,
      notebookAriaLabel: 'Study notebook',
      notebookTitle: 'Read study note',
      notes: [
        'Single-task gently — one quiet block at a time.',
        'Unclench your jaw and drop your shoulders.',
        'Progress beats perfection. Keep steady pace.',
        'Hydrate first, then dive back into your flow.',
        'Small 10-minute bursts unlock big momentum.',
      ],
      petIdleSpeech: (petName) => `${petName} gives your ankle a cheerful nudge!`,
      windowTitle: 'Cycle window time of day',
    },
    hotspots: {
      pet: { left: '28.5%', top: '76%' },
      window: { left: '8%', top: '13%', width: '24%', height: '40%' },
      vinyl: { left: '38.5%', top: '46.5%', width: '11.5%', height: '11.5%' },
      notebook: { left: '51.5%', top: '51%', width: '11%', height: '9%' },
      drink: { left: '63.5%', top: '46%', width: '7%', height: '12%' },
      lamp: { left: '76.5%', top: '38.5%', width: '8.5%', height: '19%' },
    },
    renderScene: renderCozyLoftScene,
  },
  {
    id: 'rainy_cafe',
    name: 'Corner Café',
    shortName: 'Café',
    tagline: 'Brick coffeehouse booth, espresso bar & streetlamp',
    swatchColors: ['#693B32', '#9E6A4B', '#3B6E59'],
    chrome: {
      overlayBg: '#1F1512',
      headerBg: 'rgba(30, 19, 16, 0.96)',
      stageBg: '#18100E',
      footerBg: 'rgba(26, 17, 14, 0.96)',
      deckBg: 'rgba(46, 31, 26, 0.92)',
      controlBg: 'rgba(54, 36, 30, 0.9)',
      controlHoverBg: '#4A3128',
      accentSoft: '#F8C390',
    },
    labels: {
      skyButtonLabels: {
        twilight: 'Twilight',
        midnight: 'Late Night',
        dusk: 'Golden',
        dawn: 'Morning',
      },
      skyShiftToast: (sky) => `Café window shifted to ${SKY_PALETTES[sky].label}`,
      lampLabel: 'Lamp',
      lampOnToast: 'Brass café table lamp switched on',
      lampOffToast: 'Table lamp dimmed to streetlight glow',
      lightsLabel: 'Bulbs',
      lightsOnToast: 'Edison pendant bulbs glowing warmly',
      lightsOffToast: 'Edison bulbs switched off',
      rainLabel: 'Rain',
      rainOnToast: 'Steady rain tapping on café glass',
      rainOffToast: 'Sidewalk rain cleared outside',
      drinkAriaLabel: 'Steaming café latte',
      drinkTitle: 'Sip warm latte',
      drinkToast: (sipCount) => `Fresh latte sipped · Cup #${sipCount} · Cozy café flow`,
      notebookAriaLabel: 'Leather café journal',
      notebookTitle: 'Read café journal note',
      notes: [
        'Find your corner booth rhythm — unhurried and steady.',
        'One page at a time, like savoring a warm espresso.',
        'Let the soft hum of the room carry your focus.',
        'Check one small item off before your next sip.',
        'No rush — calm consistency wins the afternoon.',
      ],
      petIdleSpeech: (petName) => `${petName} curls up beside your café booth!`,
      windowTitle: 'Cycle café street time of day',
    },
    hotspots: {
      pet: { left: '21.8%', top: '76%' },
      window: { left: '5.5%', top: '11%', width: '24.5%', height: '41.5%' },
      vinyl: { left: '57.5%', top: '47%', width: '10.5%', height: '10%' },
      notebook: { left: '68.5%', top: '51.5%', width: '9%', height: '7.5%' },
      drink: { left: '77.5%', top: '48%', width: '5.5%', height: '9.5%' },
      lamp: { left: '82.5%', top: '38.5%', width: '7.5%', height: '19%' },
    },
    renderScene: renderRainyCafeScene,
  },
  {
    id: 'greenhouse',
    name: 'Conservatory',
    shortName: 'Botanical',
    tagline: 'Sunlit glasshouse garden, terracotta & trailing vines',
    swatchColors: ['#3B574B', '#B88456', '#A3CFAB'],
    chrome: {
      overlayBg: '#13201A',
      headerBg: 'rgba(17, 30, 24, 0.96)',
      stageBg: '#0F1A15',
      footerBg: 'rgba(15, 27, 22, 0.96)',
      deckBg: 'rgba(28, 47, 39, 0.92)',
      controlBg: 'rgba(32, 54, 44, 0.9)',
      controlHoverBg: '#2B4A3C',
      accentSoft: '#A3CFAB',
    },
    labels: {
      skyButtonLabels: {
        twilight: 'Twilight',
        midnight: 'Stargaze',
        dusk: 'Sunset',
        dawn: 'Sunlit',
      },
      skyShiftToast: (sky) => `Glasshouse sky shifted to ${SKY_PALETTES[sky].label}`,
      lampLabel: 'Lantern',
      lampOnToast: 'Brass garden lantern lit',
      lampOffToast: 'Lantern dimmed for moonlight',
      lightsLabel: 'Orbs',
      lightsOnToast: 'Terrarium fairy orbs glowing',
      lightsOffToast: 'Terrarium orbs turned off',
      rainLabel: 'Rain',
      rainOnToast: 'Warm rain pattering on the glass roof',
      rainOffToast: 'Garden skies cleared above',
      drinkAriaLabel: 'Chamomile teapot and cup',
      drinkTitle: 'Pour chamomile tea',
      drinkToast: (sipCount) => `Chamomile tea poured · Cup #${sipCount} · Breathe easy`,
      notebookAriaLabel: 'Botanical field journal',
      notebookTitle: 'Read field journal note',
      notes: [
        'Growth happens quietly — nurture one small root today.',
        'Take a deep breath of fresh air between blocks.',
        'Tend your focus like a garden: gentle, regular care.',
        'Clear one stray task, then let your mind bloom.',
        'Sunlit progress counts even in small 10-minute bursts.',
      ],
      petIdleSpeech: (petName) => `${petName} sniffs the blooming herbs happily!`,
      windowTitle: 'Cycle conservatory sky',
    },
    hotspots: {
      pet: { left: '26.2%', top: '76%' },
      window: { left: '5%', top: '8%', width: '32%', height: '51%' },
      vinyl: { left: '45.5%', top: '47%', width: '11%', height: '10%' },
      notebook: { left: '58%', top: '51.5%', width: '10.5%', height: '7.5%' },
      drink: { left: '69%', top: '47.5%', width: '7%', height: '10%' },
      lamp: { left: '79%', top: '38.5%', width: '7.5%', height: '19%' },
    },
    renderScene: renderGreenhouseScene,
  },
  {
    id: 'arcane_library',
    name: 'Midnight Library',
    shortName: 'Library',
    tagline: 'Gothic tower archive, rolling ladder & banker lamp',
    swatchColors: ['#2B283C', '#7D4936', '#D9A760'],
    chrome: {
      overlayBg: '#171324',
      headerBg: 'rgba(20, 16, 33, 0.96)',
      stageBg: '#120E1D',
      footerBg: 'rgba(18, 14, 29, 0.96)',
      deckBg: 'rgba(34, 27, 52, 0.92)',
      controlBg: 'rgba(40, 32, 61, 0.9)',
      controlHoverBg: '#372C54',
      accentSoft: '#FFE599',
    },
    labels: {
      skyButtonLabels: {
        twilight: 'Twilight',
        midnight: 'Midnight',
        dusk: 'Dusk',
        dawn: 'Dawn',
      },
      skyShiftToast: (sky) => `Tower window shifted to ${SKY_PALETTES[sky].label}`,
      lampLabel: 'Lamp',
      lampOnToast: "Emerald banker's lamp glowing",
      lampOffToast: "Banker's lamp switched off",
      lightsLabel: 'Candles',
      lightsOnToast: 'Candle sconces & star-motes lit',
      lightsOffToast: 'Sconces & star-motes dimmed',
      rainLabel: 'Storm',
      rainOnToast: 'Rain sweeping past the gothic tower',
      rainOffToast: 'Tower skies calm and clear',
      drinkAriaLabel: 'Spiced chai goblet',
      drinkTitle: 'Sip spiced chai',
      drinkToast: (sipCount) => `Warm spiced chai · Sip #${sipCount} · Mind sharpened`,
      notebookAriaLabel: 'Illuminated study tome',
      notebookTitle: 'Read scholar tome note',
      notes: [
        'Deep study belongs to the patient — turn one page now.',
        'Silence the noise; keep only the chapter in front of you.',
        'Every masterwork started as one rough outline.',
        'Sip something warm and revisit your main question.',
        'Steady attention turns tough concepts into clarity.',
      ],
      petIdleSpeech: (petName) => `${petName} guards your stack of study tomes!`,
      windowTitle: 'Cycle gothic window sky',
    },
    hotspots: {
      pet: { left: '26.2%', top: '76%' },
      window: { left: '6.5%', top: '10%', width: '21.5%', height: '43.5%' },
      vinyl: { left: '46%', top: '47%', width: '11%', height: '10%' },
      notebook: { left: '58.5%', top: '51%', width: '10.5%', height: '8%' },
      drink: { left: '70%', top: '48%', width: '5.5%', height: '9.5%' },
      lamp: { left: '77.8%', top: '38.5%', width: '8.5%', height: '19%' },
    },
    renderScene: renderArcaneLibraryScene,
  },
  {
    id: 'space_observatory',
    name: 'Orbital Pod',
    shortName: 'Orbital',
    tagline: 'Cozy retro-future station cabin & ringed planet viewport',
    swatchColors: ['#2A3346', '#6E4E3B', '#A8E6CF'],
    chrome: {
      overlayBg: '#101726',
      headerBg: 'rgba(13, 19, 32, 0.96)',
      stageBg: '#0C121E',
      footerBg: 'rgba(11, 16, 28, 0.96)',
      deckBg: 'rgba(26, 35, 54, 0.92)',
      controlBg: 'rgba(30, 41, 64, 0.9)',
      controlHoverBg: '#2A3A59',
      accentSoft: '#A8E6CF',
    },
    labels: {
      skyButtonLabels: {
        twilight: 'Nebula',
        midnight: 'Deep Space',
        dusk: 'Amber Drift',
        dawn: 'Sunrise',
      },
      skyShiftToast: (sky) => {
        const names: Record<StudyRoomSky, string> = {
          twilight: 'Nebula Orbit',
          midnight: 'Deep Space',
          dusk: 'Amber Drift',
          dawn: 'Orbital Sunrise',
        };
        return `Viewport orbit shifted to ${names[sky]}`;
      },
      lampLabel: 'Task Light',
      lampOnToast: 'Console task light switched on',
      lampOffToast: 'Console light dimmed for stargazing',
      lightsLabel: 'Cabin LED',
      lightsOnToast: 'Cabin strips & star hologram active',
      lightsOffToast: 'Cabin LEDs dimmed to standby',
      rainLabel: 'Meteors',
      rainOnToast: 'Soft cosmic drift outside viewport',
      rainOffToast: 'Viewport drift cleared',
      drinkAriaLabel: 'Insulated zero-G thermos',
      drinkTitle: 'Sip warm cocoa',
      drinkToast: (sipCount) => `Warm cocoa thermos · Sip #${sipCount} · Systems nominal`,
      notebookAriaLabel: 'E-ink mission logpad',
      notebookTitle: 'Read mission log note',
      notes: [
        'Mission focus: lock onto one clear objective.',
        'Gravity off, shoulders relaxed — steady orbital cruise.',
        'Small course corrections beat huge leaps.',
        'Check telemetry, hydrate, and clear one milestone.',
        'Quiet cabin, clear horizon — keep drifting forward.',
      ],
      petIdleSpeech: (petName) => `${petName} floats happily in the docking pod!`,
      windowTitle: 'Cycle orbital viewport cosmos',
    },
    hotspots: {
      pet: { left: '26.2%', top: '76%' },
      window: { left: '8%', top: '11%', width: '24%', height: '42%' },
      vinyl: { left: '43.5%', top: '47%', width: '11%', height: '10%' },
      notebook: { left: '56.5%', top: '51.5%', width: '10.5%', height: '7.5%' },
      drink: { left: '68.8%', top: '48%', width: '5%', height: '9.5%' },
      lamp: { left: '77.5%', top: '38.5%', width: '8.5%', height: '19%' },
    },
    renderScene: renderSpaceObservatoryScene,
  },
];

export const STUDY_ROOM_THEME_MAP: Record<StudyRoomThemeId, StudyRoomThemeConfig> =
  STUDY_ROOM_THEMES.reduce((acc, theme) => {
    acc[theme.id] = theme;
    return acc;
  }, {} as Record<StudyRoomThemeId, StudyRoomThemeConfig>);
