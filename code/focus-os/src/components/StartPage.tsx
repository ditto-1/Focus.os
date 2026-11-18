import React, { useEffect, useRef, useState } from 'react';
import { playChiptuneBeep } from '../utils/audio';

interface StartPageProps {
  soundEnabled: boolean;
  onComplete: () => void;
}

const SPLASH_DURATION_MS = 2300;
const FADE_OUT_MS = 340;

export const StartPage: React.FC<StartPageProps> = ({
  soundEnabled,
  onComplete,
}) => {
  const [isExiting, setIsExiting] = useState(false);
  const completedRef = useRef(false);

  const finishSplash = () => {
    if (completedRef.current) return;
    completedRef.current = true;
    setIsExiting(true);
    setTimeout(() => {
      onComplete();
    }, FADE_OUT_MS);
  };

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    // Gentle retro boot chime once on mount if sound is enabled
    const chimeTimer = setTimeout(() => {
      if (soundEnabled && !prefersReduced) {
        playChiptuneBeep(523.25, true);
        setTimeout(() => playChiptuneBeep(659.25, true), 95);
        setTimeout(() => playChiptuneBeep(783.99, true), 190);
      }
    }, 180);

    const exitTimer = setTimeout(
      () => {
        finishSplash();
      },
      prefersReduced ? 700 : SPLASH_DURATION_MS
    );

    return () => {
      clearTimeout(chimeTimer);
      clearTimeout(exitTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      id="animated-start-splash"
      onClick={finishSplash}
      role="status"
      aria-label="Opening focus.os"
      className={`min-h-[100dvh] bg-[#FAF8F5] text-[#2D3142] flex flex-col items-center justify-center p-6 select-none font-sans overflow-hidden cursor-pointer transition-all duration-300 ease-out ${
        isExiting ? 'opacity-0 scale-[0.98]' : 'opacity-100 scale-100'
      }`}
    >
      <div className="flex flex-col items-center text-center">
        {/* Animated Tactile App Emblem */}
        <div className="splash-emblem-enter relative w-28 h-28 sm:w-32 sm:h-32 mb-6 bg-[#F2EFE9] border-3 border-[#2D3142] rounded-3xl pixel-shadow-lg flex items-center justify-center">
          {/* Corner console screw accents */}
          <span className="absolute top-2.5 left-2.5 w-1.5 h-1.5 rounded-full bg-[#2D3142]/25" />
          <span className="absolute top-2.5 right-2.5 w-1.5 h-1.5 rounded-full bg-[#2D3142]/25" />
          <span className="absolute bottom-2.5 left-2.5 w-1.5 h-1.5 rounded-full bg-[#2D3142]/25" />
          <span className="absolute bottom-2.5 right-2.5 w-1.5 h-1.5 rounded-full bg-[#2D3142]/25" />

          {/* Living Pixel Sprout Symbol */}
          <svg
            viewBox="0 0 32 32"
            className="w-20 h-20 sm:w-22 sm:h-22"
            style={{ shapeRendering: 'crispEdges' }}
            aria-hidden="true"
          >
            {/* Inner handheld LCD screen backdrop */}
            <rect x="4" y="4" width="24" height="24" rx="2" fill="#EBF3EC" />
            <rect x="4" y="4" width="24" height="2" fill="#CADBFB" />

            {/* Subtle twinkling pixel sparkles */}
            <rect x="6" y="8" width="1" height="1" fill="#F4A261" className="pixel-twinkle-slow" />
            <rect x="25" y="10" width="1" height="1" fill="#7FB685" className="pixel-twinkle-offset" />

            <g className="splash-sprout-hop">
              {/* Swaying double leaf crest */}
              <g className="splash-leaf-sway">
                <rect x="15" y="7" width="2" height="5" fill="#35693F" />
                <rect x="10" y="6" width="5" height="3" fill="#7FB685" />
                <rect x="12" y="5" width="3" height="1" fill="#A3CFAB" />
                <rect x="17" y="5" width="5" height="3" fill="#A3CFAB" />
                <rect x="17" y="4" width="3" height="1" fill="#7FB685" />
              </g>

              {/* Companion body */}
              <rect x="9" y="12" width="14" height="12" fill="#7FB685" />
              <rect x="11" y="11" width="10" height="1" fill="#7FB685" />
              <rect x="11" y="24" width="10" height="1" fill="#7FB685" />

              {/* Blinking pixel eyes */}
              <g className="splash-eye-blink">
                <rect x="12" y="16" width="2" height="2" fill="#2D3142" />
                <rect x="18" y="16" width="2" height="2" fill="#2D3142" />
              </g>

              {/* Rosy cheeks */}
              <rect x="10" y="18" width="2" height="2" fill="#F8C390" />
              <rect x="20" y="18" width="2" height="2" fill="#F8C390" />

              {/* Feet */}
              <rect x="11" y="25" width="3" height="2" fill="#35693F" />
              <rect x="18" y="25" width="3" height="2" fill="#35693F" />
            </g>
          </svg>
        </div>

        {/* Wordmark */}
        <div className="splash-wordmark-in space-y-1.5">
          <h1 className="font-mono text-3xl sm:text-4xl font-bold tracking-tight text-[#2D3142]">
            focus.os
          </h1>
          <p className="font-sans text-xs sm:text-sm text-[#2D3142]/65">
            Calm planning &amp; pixel study companion
          </p>
        </div>

        {/* Stepped Retro Cartridge Loading Blocks */}
        <div
          className="mt-7 flex items-center gap-2"
          aria-hidden="true"
        >
          {[
            { color: '#7FB685', delay: '0.35s' },
            { color: '#CADBFB', delay: '0.68s' },
            { color: '#F8C390', delay: '1.02s' },
            { color: '#7FB685', delay: '1.36s' },
            { color: '#CADBFB', delay: '1.70s' },
          ].map((block, idx) => (
            <span
              key={idx}
              className="splash-dot-fill w-3.5 h-3.5 rounded-xs border-2 border-[#2D3142]"
              style={{
                backgroundColor: block.color,
                animationDelay: block.delay,
              }}
            />
          ))}
        </div>
      </div>
    </div>
  );
};
