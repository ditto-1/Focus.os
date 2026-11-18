import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  ExternalLink,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  ChevronDown,
  ChevronUp,
  Radio,
  Link2,
  Unlink,
  RefreshCw,
  Disc3,
  Music,
  AlertCircle,
  CheckCircle2,
  Sparkles,
} from 'lucide-react';
import {
  MusicDeckControlHandle,
  MusicDeckSnapshot,
  MusicStation,
  PetState,
} from '../types';
import { CURATED_MUSIC_STATIONS } from '../data/initialData';
import { playMechanicalClick } from '../utils/audio';
import { extractSpotifyUri } from '../utils/musicLinkParser';
import {
  spotifyApi,
  SpotifyStatusResponse,
  SpotifyPlaylistItem,
  SpotifyNowPlayingResponse,
} from '../services/apiClient';
import { SpotifyConnectModal } from './SpotifyConnectModal';
import { PixelStudyRoom } from './PixelStudyRoom';
import cozyVinylFallback from '../assets/images/cozy_vinyl_fallback_1795383353650.jpg';

interface SpotifyPlaybackUpdateEvent {
  data: {
    position: number;
    duration: number;
    isBuffering: boolean;
    isPaused: boolean;
    playingURI?: string;
  };
}

interface SpotifyEmbedController {
  play: () => void;
  pause: () => void;
  resume: () => void;
  togglePlay: () => void;
  loadUri: (uri: string) => void;
  destroy?: () => void;
  addListener: (event: string, cb: (e: SpotifyPlaybackUpdateEvent) => void) => void;
}

interface SpotifyIFrameAPI {
  createController: (
    element: HTMLElement,
    options: { width?: string | number; height?: string | number; uri: string },
    callback: (controller: SpotifyEmbedController) => void
  ) => void;
}

declare global {
  interface Window {
    onSpotifyIframeApiReady?: (IFrameAPI: SpotifyIFrameAPI) => void;
    __spotifyIFrameAPI?: SpotifyIFrameAPI;
  }
}

interface MusicControllerProps {
  soundEnabled: boolean;
  isRetroLofiActive: boolean;
  onToggleRetroLofi: (active: boolean) => void;
  onPlayingStateChange?: (playing: boolean) => void;
  userName?: string;
  pet?: PetState;
  ambientNoise?: boolean;
  onToggleAmbient?: () => void;
  deckRef?: React.MutableRefObject<MusicDeckControlHandle | null>;
  onDeckSnapshotChange?: (snapshot: MusicDeckSnapshot) => void;
}

const DEFAULT_ROOM_PET: PetState = {
  id: 'sprout',
  name: 'Sprout',
  level: 1,
  exp: 0,
  maxExp: 30,
  mood: 'happy',
  berriesAvailable: 0,
  berriesFed: 0,
};

const ACTIVE_STATION_STORAGE_KEY = 'cozy_pixel_active_station_v1';
const COVERS_CACHE_STORAGE_KEY = 'cozy_pixel_music_covers_v1';
const SHOW_VINYL_STORAGE_KEY = 'cozy_pixel_show_vinyl_v1';

export const MusicController: React.FC<MusicControllerProps> = ({
  soundEnabled,
  isRetroLofiActive,
  onToggleRetroLofi,
  onPlayingStateChange,
  userName,
  pet,
  ambientNoise = false,
  onToggleAmbient,
  deckRef,
  onDeckSnapshotChange,
}) => {
  const [isStudyRoomOpen, setIsStudyRoomOpen] = useState<boolean>(false);
  const [showVinyl, setShowVinyl] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(SHOW_VINYL_STORAGE_KEY);
      return saved === 'false' ? false : true;
    } catch {
      return true;
    }
  });
  const [coverCache, setCoverCache] = useState<
    Record<string, { coverUrl?: string; title?: string }>
  >(() => {
    try {
      const saved = localStorage.getItem(COVERS_CACHE_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch {
      // Ignore malformed cache
    }
    return {};
  });

  const [failedCoverUrls, setFailedCoverUrls] = useState<Record<string, boolean>>({});

  // Spotify OAuth & Account Connection State
  const [spotifyStatus, setSpotifyStatus] = useState<SpotifyStatusResponse | null>(null);
  const [isLoadingStatus, setIsLoadingStatus] = useState<boolean>(true);
  const [isConnectModalOpen, setIsConnectModalOpen] = useState<boolean>(false);
  const [spotifyPlaylists, setSpotifyPlaylists] = useState<SpotifyPlaylistItem[]>([]);
  const [isLoadingPlaylists, setIsLoadingPlaylists] = useState<boolean>(false);
  const [nowPlaying, setNowPlaying] = useState<SpotifyNowPlayingResponse>({ isPlaying: false, item: null });
  const [spotifyMessage, setSpotifyMessage] = useState<{ type: 'error' | 'info' | 'success'; text: string } | null>(null);
  const [connectedActiveStation, setConnectedActiveStation] = useState<MusicStation | null>(null);

  // Curated stations: strictly Lofi Girl and Deep Focus of Spotify
  const curatedStations = CURATED_MUSIC_STATIONS;

  const availableDeckStations = useMemo<MusicStation[]>(() => {
    if (connectedActiveStation && !curatedStations.some((s) => s.id === connectedActiveStation.id)) {
      return [...curatedStations, connectedActiveStation];
    }
    return curatedStations;
  }, [curatedStations, connectedActiveStation]);

  const [activeStationId, setActiveStationId] = useState<string>(() => {
    const saved = localStorage.getItem(ACTIVE_STATION_STORAGE_KEY);
    if (saved && CURATED_MUSIC_STATIONS.some((s) => s.id === saved)) {
      return saved;
    }
    return CURATED_MUSIC_STATIONS[0].id;
  });

  const activeStation = useMemo(() => {
    return (
      availableDeckStations.find((s) => s.id === activeStationId) ||
      curatedStations[0]
    );
  }, [availableDeckStations, curatedStations, activeStationId]);

  const [isSpotifyPlaying, setIsSpotifyPlaying] = useState<boolean>(false);
  const [showDeckBridge, setShowDeckBridge] = useState<boolean>(true);

  // Spotify Embed IFrame API state & refs
  const [spotifyIframeApi, setSpotifyIframeApi] = useState<SpotifyIFrameAPI | null>(() =>
    typeof window !== 'undefined' && window.__spotifyIFrameAPI ? window.__spotifyIFrameAPI : null
  );
  const [spotifyFallbackMode, setSpotifyFallbackMode] = useState<boolean>(false);
  const spotifyHostRef = useRef<HTMLDivElement | null>(null);
  const spotifyControllerRef = useRef<SpotifyEmbedController | null>(null);
  const spotifyReadyRef = useRef<boolean>(false);
  const loadedSpotifyUriRef = useRef<string | null>(null);
  const pendingPlayRef = useRef<boolean>(false);
  const attemptedMetadataUrlsRef = useRef<Set<string>>(new Set());

  // Persist active station (curated only across reload) and cover cache
  useEffect(() => {
    if (curatedStations.some((s) => s.id === activeStation.id)) {
      localStorage.setItem(ACTIVE_STATION_STORAGE_KEY, activeStation.id);
    }
  }, [activeStation, curatedStations]);

  useEffect(() => {
    try {
      localStorage.setItem(COVERS_CACHE_STORAGE_KEY, JSON.stringify(coverCache));
    } catch {
      // Ignore quota errors
    }
  }, [coverCache]);

  useEffect(() => {
    try {
      localStorage.setItem(SHOW_VINYL_STORAGE_KEY, String(showVinyl));
    } catch {
      // Ignore storage errors
    }
  }, [showVinyl]);

  // Turn off built-in retro synth if it was previously active
  useEffect(() => {
    if (isRetroLofiActive) {
      onToggleRetroLofi(false);
    }
  }, [isRetroLofiActive, onToggleRetroLofi]);

  // Load Spotify Embed IFrame API script once
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.__spotifyIFrameAPI) {
      setSpotifyIframeApi(window.__spotifyIFrameAPI);
      return;
    }

    const prevReady = window.onSpotifyIframeApiReady;
    window.onSpotifyIframeApiReady = (IFrameAPI: SpotifyIFrameAPI) => {
      window.__spotifyIFrameAPI = IFrameAPI;
      setSpotifyIframeApi(IFrameAPI);
      if (prevReady) prevReady(IFrameAPI);
    };

    if (!document.querySelector('script[src="https://open.spotify.com/embed/iframe-api/v1"]')) {
      const script = document.createElement('script');
      script.src = 'https://open.spotify.com/embed/iframe-api/v1';
      script.async = true;
      script.onerror = () => setSpotifyFallbackMode(true);
      document.head.appendChild(script);
    }

    const fallbackTimer = setTimeout(() => {
      if (!window.__spotifyIFrameAPI) {
        setSpotifyFallbackMode(true);
      }
    }, 5000);

    return () => clearTimeout(fallbackTimer);
  }, []);

  // Load Spotify OAuth connection status & user playlists
  const refreshSpotifyData = useCallback(async () => {
    setIsLoadingStatus(true);
    const status = await spotifyApi.getStatus();
    setSpotifyStatus(status);
    setIsLoadingStatus(false);

    if (status?.connected) {
      setIsLoadingPlaylists(true);
      const [plRes, npRes] = await Promise.all([
        spotifyApi.getPlaylists(),
        spotifyApi.getNowPlaying(),
      ]);
      setIsLoadingPlaylists(false);
      if (plRes.ok) {
        setSpotifyPlaylists(plRes.playlists);
      } else if (plRes.error) {
        setSpotifyMessage({ type: 'error', text: plRes.error });
      }
      setNowPlaying(npRes);
    } else {
      setSpotifyPlaylists([]);
      setNowPlaying({ isPlaying: false, item: null });
    }
  }, []);

  useEffect(() => {
    refreshSpotifyData();
  }, [refreshSpotifyData]);

  // Resolve real album covers for Lofi Girl and Deep Focus
  const fetchCoverForUrl = useCallback(
    async (externalUrl: string) => {
      if (!externalUrl) return;
      if (coverCache[externalUrl]?.coverUrl || attemptedMetadataUrlsRef.current.has(externalUrl)) {
        return;
      }
      attemptedMetadataUrlsRef.current.add(externalUrl);
      try {
        const res = await fetch(`/api/music/metadata?url=${encodeURIComponent(externalUrl)}`);
        if (!res.ok) return;
        const data = await res.json();
        if (data?.coverUrl || data?.title) {
          setCoverCache((prev) => ({
            ...prev,
            [externalUrl]: {
              coverUrl: data.coverUrl || prev[externalUrl]?.coverUrl,
              title: data.title || prev[externalUrl]?.title,
            },
          }));
        }
      } catch {
        // Silent fallback
      }
    },
    [coverCache]
  );

  useEffect(() => {
    curatedStations.forEach((station) => {
      if (
        station.externalUrl &&
        !coverCache[station.externalUrl]?.coverUrl &&
        !attemptedMetadataUrlsRef.current.has(station.externalUrl)
      ) {
        fetchCoverForUrl(station.externalUrl);
      }
    });
  }, [curatedStations, coverCache, fetchCoverForUrl]);

  // Mount or update Spotify EmbedController
  const activeSpotifyUri = useMemo(() => extractSpotifyUri(activeStation), [activeStation]);

  useEffect(() => {
    if (!activeSpotifyUri || !spotifyIframeApi || spotifyFallbackMode) {
      return;
    }

    const host = spotifyHostRef.current;
    if (!host) return;

    if (spotifyControllerRef.current) {
      if (loadedSpotifyUriRef.current !== activeSpotifyUri) {
        loadedSpotifyUriRef.current = activeSpotifyUri;
        spotifyControllerRef.current.loadUri(activeSpotifyUri);
        if (pendingPlayRef.current) {
          pendingPlayRef.current = false;
          setTimeout(() => {
            spotifyControllerRef.current?.resume();
          }, 150);
        }
      }
      return;
    }

    const innerMount = document.createElement('div');
    host.innerHTML = '';
    host.appendChild(innerMount);
    loadedSpotifyUriRef.current = activeSpotifyUri;
    spotifyReadyRef.current = false;

    spotifyIframeApi.createController(
      innerMount,
      {
        width: '100%',
        height: 80,
        uri: activeSpotifyUri,
      },
      (controller) => {
        spotifyControllerRef.current = controller;

        controller.addListener('ready', () => {
          spotifyReadyRef.current = true;
          if (pendingPlayRef.current) {
            pendingPlayRef.current = false;
            controller.resume();
          }
        });

        controller.addListener('playback_update', (e) => {
          if (e?.data && typeof e.data.isPaused === 'boolean') {
            setIsSpotifyPlaying(!e.data.isPaused);
          }
        });
      }
    );
  }, [activeSpotifyUri, spotifyIframeApi, spotifyFallbackMode]);

  useEffect(() => {
    return () => {
      try {
        spotifyControllerRef.current?.destroy?.();
      } catch {
        // Ignore cleanup errors
      }
    };
  }, []);

  useEffect(() => {
    onPlayingStateChange?.(isSpotifyPlaying);
  }, [isSpotifyPlaying, onPlayingStateChange]);

  const resolveStationCover = (station: MusicStation): string => {
    const urlCandidate =
      station.coverUrl ||
      (station.externalUrl ? coverCache[station.externalUrl]?.coverUrl : undefined);
    if (urlCandidate && !failedCoverUrls[urlCandidate]) {
      return urlCandidate;
    }
    return cozyVinylFallback;
  };

  const handleSelectStation = (station: MusicStation, autoPlay = true) => {
    playMechanicalClick(soundEnabled);
    setActiveStationId(station.id);
    setShowDeckBridge(true);

    const nextUri = extractSpotifyUri(station);
    if (autoPlay && nextUri) {
      if (spotifyControllerRef.current && spotifyReadyRef.current) {
        if (loadedSpotifyUriRef.current === nextUri) {
          spotifyControllerRef.current.resume();
          setIsSpotifyPlaying(true);
        } else {
          pendingPlayRef.current = true;
          setIsSpotifyPlaying(true);
        }
      } else {
        pendingPlayRef.current = true;
        setIsSpotifyPlaying(true);
      }
    }
  };

  const handleTogglePlaySpin = () => {
    playMechanicalClick(soundEnabled);
    if (isSpotifyPlaying) {
      pendingPlayRef.current = false;
      spotifyControllerRef.current?.pause();
      setIsSpotifyPlaying(false);
    } else {
      if (spotifyControllerRef.current && spotifyReadyRef.current) {
        spotifyControllerRef.current.resume();
        setIsSpotifyPlaying(true);
      } else {
        pendingPlayRef.current = true;
        setIsSpotifyPlaying(true);
      }
    }
  };

  const handleStepStation = (direction: -1 | 1) => {
    const idx = availableDeckStations.findIndex((s) => s.id === activeStation.id);
    const safeIdx = idx === -1 ? 0 : idx;
    const nextIdx = (safeIdx + direction + availableDeckStations.length) % availableDeckStations.length;
    handleSelectStation(availableDeckStations[nextIdx], true);
  };

  const handleOpenConnectModal = () => {
    playMechanicalClick(soundEnabled);
    setSpotifyMessage(null);
    setIsConnectModalOpen(true);
  };

  const handleDisconnectSpotify = async () => {
    playMechanicalClick(soundEnabled);
    setSpotifyMessage(null);
    const ok = await spotifyApi.disconnect();
    if (ok) {
      setConnectedActiveStation(null);
      if (!curatedStations.some((s) => s.id === activeStationId)) {
        setActiveStationId(curatedStations[0].id);
      }
      await refreshSpotifyData();
      setSpotifyMessage({ type: 'info', text: 'Spotify account disconnected.' });
    }
  };

  const handleSelectConnectedPlaylist = (pl: SpotifyPlaylistItem) => {
    const station: MusicStation = {
      id: `sp-user-${pl.id}`,
      name: pl.name,
      service: 'spotify',
      type: 'embed',
      embedSrc: pl.embedSrc,
      externalUrl: pl.externalUrl,
      spotifyUri: pl.uri,
      coverUrl: pl.coverUrl,
      entityType: 'Playlist',
      curator: `${pl.ownerName} · Spotify`,
      tag: `${pl.trackCount} TRACKS`,
    };
    setConnectedActiveStation(station);
    handleSelectStation(station, true);
  };

  const handleRemoteControl = async (action: 'play' | 'pause' | 'next' | 'previous') => {
    playMechanicalClick(soundEnabled);
    const res = await spotifyApi.controlPlayback(
      action,
      action === 'play' ? activeSpotifyUri || undefined : undefined
    );
    if (!res.ok && res.error) {
      setSpotifyMessage({ type: 'info', text: res.error });
    } else {
      setTimeout(async () => {
        const np = await spotifyApi.getNowPlaying();
        setNowPlaying(np);
      }, 350);
    }
  };

  const activeCoverSrc = resolveStationCover(activeStation);

  const selectStationById = (stationId: string) => {
    const target = availableDeckStations.find((s) => s.id === stationId);
    if (target) {
      handleSelectStation(target, true);
    }
  };

  const handleToggleShowVinyl = () => {
    playMechanicalClick(soundEnabled);
    setShowVinyl((prev) => !prev);
  };

  // Expose live deck control handle to App / Zen Mode
  const latestDeckActionsRef = useRef<MusicDeckControlHandle>({
    togglePlay: handleTogglePlaySpin,
    selectStation: selectStationById,
    stepStation: handleStepStation,
    toggleShowVinyl: handleToggleShowVinyl,
  });
  latestDeckActionsRef.current = {
    togglePlay: handleTogglePlaySpin,
    selectStation: selectStationById,
    stepStation: handleStepStation,
    toggleShowVinyl: handleToggleShowVinyl,
  };

  useEffect(() => {
    if (!deckRef) return;
    deckRef.current = {
      togglePlay: () => latestDeckActionsRef.current.togglePlay(),
      selectStation: (id: string) => latestDeckActionsRef.current.selectStation(id),
      stepStation: (dir: -1 | 1) => latestDeckActionsRef.current.stepStation(dir),
      toggleShowVinyl: () => latestDeckActionsRef.current.toggleShowVinyl?.(),
    };
    return () => {
      deckRef.current = null;
    };
  }, [deckRef]);

  useEffect(() => {
    onDeckSnapshotChange?.({
      activeStation,
      stations: availableDeckStations,
      isPlaying: isSpotifyPlaying,
      coverUrl: activeCoverSrc,
      showVinyl,
    });
  }, [activeStation, availableDeckStations, isSpotifyPlaying, activeCoverSrc, showVinyl, onDeckSnapshotChange]);

  return (
    <div className="w-full space-y-4">
      {/* ===================================================================== */}
      {/* 1. SPOTIFY FOCUS DECK (Lofi Girl & Deep Focus)                        */}
      {/* ===================================================================== */}
      <section className="bg-[#FAF8F5] border-2 border-[#2D3142] rounded-xl p-4 sm:p-6 pixel-shadow">
        {/* Top Deck Header */}
        <div className="border-b-2 border-[#2D3142] pb-3 mb-4 sm:mb-5 space-y-2.5 sm:space-y-0 sm:flex sm:flex-wrap sm:items-center sm:justify-between sm:gap-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Radio className="w-4 h-4 text-[#2D3142] shrink-0" />
              <h2 className="font-mono text-sm sm:text-base font-bold text-[#2D3142] truncate">
                Spotify Focus Deck
              </h2>
            </div>

            <button
              type="button"
              id="toggle-vinyl-view-btn"
              onClick={handleToggleShowVinyl}
              aria-pressed={showVinyl}
              title={showVinyl ? 'Hide vinyl turntable' : 'Show vinyl turntable'}
              className={`sm:hidden pixel-btn min-h-[44px] inline-flex items-center gap-1.5 px-3 py-1.5 border-2 border-[#2D3142] rounded-lg font-mono text-xs font-bold transition-colors shrink-0 ${
                showVinyl
                  ? 'bg-[#CADBFB] text-[#2D3142]'
                  : 'bg-[#F2EFE9] text-[#2D3142]/75 hover:bg-[#FAF8F5]'
              }`}
            >
              <Disc3 className="w-3.5 h-3.5 shrink-0" />
              <span>{showVinyl ? 'Vinyl: On' : 'Vinyl: Off'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 sm:gap-2.5 text-xs font-mono text-[#2D3142]/75">
            <button
              type="button"
              onClick={handleToggleShowVinyl}
              aria-pressed={showVinyl}
              title={showVinyl ? 'Hide vinyl turntable' : 'Show vinyl turntable'}
              className={`hidden sm:inline-flex pixel-btn items-center gap-1.5 px-2.5 py-1 border-2 border-[#2D3142] rounded-lg font-mono text-[11px] font-bold transition-colors ${
                showVinyl
                  ? 'bg-[#CADBFB] text-[#2D3142]'
                  : 'bg-[#F2EFE9] text-[#2D3142]/75 hover:bg-[#FAF8F5]'
              }`}
            >
              <Disc3 className="w-3.5 h-3.5" />
              <span>{showVinyl ? 'Vinyl: On' : 'Vinyl: Off'}</span>
            </button>

            <span className="text-[11px] sm:text-xs">
              {showVinyl
                ? isSpotifyPlaying
                  ? 'Spinning · 33⅓ RPM'
                  : 'Paused · Tonearm Parked'
                : isSpotifyPlaying
                ? 'Playing'
                : 'Paused'}
            </span>

            <div className="flex items-center gap-2">
              {!spotifyStatus?.connected ? (
                <button
                  type="button"
                  id="deck-connect-spotify-btn"
                  onClick={handleOpenConnectModal}
                  className="pixel-btn min-h-[40px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 sm:px-2.5 py-1.5 sm:py-1 bg-[#7FB685] hover:bg-[#A3CFAB] border border-[#2D3142] rounded-md font-mono text-[11px] font-bold text-[#2D3142] whitespace-nowrap"
                >
                  <Link2 className="w-3 h-3 shrink-0" />
                  <span>Connect Spotify</span>
                </button>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-1 sm:py-0.5 bg-[#EBF3EC] border border-[#2D3142] rounded-md font-mono text-[11px] font-bold text-[#35693F] max-w-[140px]">
                  <CheckCircle2 className="w-3 h-3 shrink-0" />
                  <span className="truncate">{spotifyStatus.profile?.displayName}</span>
                </span>
              )}

              {activeStation.externalUrl && (
                <a
                  href={activeStation.externalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[40px] sm:min-h-0 inline-flex items-center gap-1 px-1 font-bold text-[#2D3142] underline hover:text-[#35693F] whitespace-nowrap"
                >
                  <span>Open Spotify</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          </div>
        </div>

        {/* Deck Chassis Grid (Optional Vinyl Turntable + Controls) */}
        <div
          className={
            showVinyl
              ? 'grid grid-cols-1 md:grid-cols-[276px_1fr] gap-5 sm:gap-6 items-center'
              : 'grid grid-cols-1 gap-4'
          }
        >
          {showVinyl && (
            /* Interactive Smooth Vinyl Platter & Tonearm */
            <div className="relative w-64 h-64 sm:w-68 sm:h-68 mx-auto bg-[#F2EFE9] border-2 border-[#2D3142] rounded-2xl pixel-inset flex items-center justify-center p-3 sm:p-4 select-none">
              <span className="absolute top-2.5 left-2.5 w-2 h-2 rounded-full bg-[#2D3142]/25 border border-[#2D3142]/45" />
              <span className="absolute top-2.5 right-2.5 w-2 h-2 rounded-full bg-[#2D3142]/25 border border-[#2D3142]/45" />
              <span className="absolute bottom-2.5 left-2.5 w-2 h-2 rounded-full bg-[#2D3142]/25 border border-[#2D3142]/45" />
              <span className="absolute bottom-2.5 right-2.5 w-2 h-2 rounded-full bg-[#2D3142]/25 border border-[#2D3142]/45" />

              {/* Circular Platter Mat */}
              <div className="relative w-[204px] h-[204px] sm:w-[216px] sm:h-[216px] rounded-full bg-[#DFD9CC] border border-[#2D3142]/35 flex items-center justify-center shadow-inner">
                <button
                  type="button"
                  id="vinyl-disc-toggle-btn"
                  onClick={handleTogglePlaySpin}
                  aria-label={isSpotifyPlaying ? 'Pause vinyl record' : 'Spin vinyl record'}
                  className="relative w-[188px] h-[188px] sm:w-[200px] sm:h-[200px] rounded-full border-2 border-[#2D3142] overflow-hidden flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2D3142] shrink-0 shadow-[0_6px_16px_rgba(45,49,66,0.22)]"
                >
                  <span
                    className="relative block w-full h-full rounded-full overflow-hidden"
                    style={{
                      animation: 'spin 7s linear infinite',
                      animationPlayState: isSpotifyPlaying ? 'running' : 'paused',
                    }}
                  >
                    <img
                      src={activeCoverSrc}
                      alt={`${activeStation.name} album cover`}
                      referrerPolicy="no-referrer"
                      onError={() => {
                        if (activeCoverSrc !== cozyVinylFallback) {
                          setFailedCoverUrls((prev) => ({ ...prev, [activeCoverSrc]: true }));
                        }
                      }}
                      className="w-full h-full object-cover block"
                    />

                    <span
                      aria-hidden="true"
                      className="absolute inset-0 rounded-full pointer-events-none"
                      style={{
                        background:
                          'repeating-radial-gradient(circle at center, transparent 0px, transparent 5px, rgba(21,23,32,0.16) 5.5px, transparent 6.5px)',
                      }}
                    />

                    <span
                      aria-hidden="true"
                      className="absolute inset-0 rounded-full pointer-events-none"
                      style={{
                        background:
                          'conic-gradient(from 35deg, rgba(255,255,255,0.22) 0deg, transparent 42deg, transparent 145deg, rgba(255,255,255,0.16) 180deg, transparent 225deg, transparent 325deg, rgba(255,255,255,0.22) 360deg)',
                        boxShadow: 'inset 0 0 0 2px rgba(21,23,32,0.3)',
                      }}
                    />

                    <span
                      aria-hidden="true"
                      className="absolute inset-0 flex items-center justify-center pointer-events-none"
                    >
                      <span className="w-7 h-7 rounded-full bg-[#2D3142]/75 flex items-center justify-center shadow-sm">
                        <span className="w-5 h-5 rounded-full bg-[#FAF8F5] border border-[#2D3142] flex items-center justify-center">
                          <span className="w-2 h-2 rounded-full bg-[#2D3142]" />
                        </span>
                      </span>
                    </span>
                  </span>
                </button>
              </div>

              {/* Interactive Mechanical Tonearm (44px+ hit zone on mobile) */}
              <button
                type="button"
                onClick={handleTogglePlaySpin}
                title={isSpotifyPlaying ? 'Lift tonearm to pause' : 'Drop tonearm onto vinyl'}
                aria-label="Toggle tonearm"
                className="absolute top-1.5 right-1.5 sm:top-2.5 sm:right-2.5 z-20 min-w-[44px] min-h-[44px] p-1.5 flex flex-col items-end cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2D3142] rounded-full"
              >
                <div className="w-8 h-8 rounded-full bg-[#FAF8F5] border-2 border-[#2D3142] shadow-sm flex items-center justify-center">
                  <div className="w-3 h-3 rounded-full bg-[#2D3142]" />
                </div>
                <div
                  className="origin-top-right transition-transform duration-300 ease-out pointer-events-none"
                  style={{
                    transform: isSpotifyPlaying ? 'rotate(24deg)' : 'rotate(-6deg)',
                    marginTop: '-12px',
                    marginRight: '12px',
                  }}
                >
                  <div className="w-1.5 h-24 sm:h-28 rounded-full bg-[#FAF8F5] border border-[#2D3142] mx-auto shadow-xs" />
                  <div className="w-3.5 h-5 rounded-sm bg-[#2D3142] mx-auto -mt-0.5 flex items-end justify-center pb-0.5">
                    <div className="w-1.5 h-1 rounded-full bg-[#F4A261]" />
                  </div>
                </div>
              </button>

              <div className="absolute bottom-2.5 left-3 font-mono text-[10px] font-bold text-[#2D3142]/75 tabular-nums">
                {isSpotifyPlaying ? '33⅓ RPM' : 'STOP'}
              </div>
            </div>
          )}

          {/* Right: Station Switcher (Lofi Girl / Deep Focus), Transport Bar & Embed */}
          <div className="min-w-0 flex flex-col justify-between space-y-4">
            <div className="flex items-center sm:items-start gap-3.5">
              <div
                className={`${
                  showVinyl ? 'hidden sm:block' : 'block'
                } w-14 h-14 sm:w-16 sm:h-16 rounded-lg border-2 border-[#2D3142] overflow-hidden shrink-0 pixel-shadow-sm bg-[#F2EFE9]`}
              >
                <img
                  src={activeCoverSrc}
                  alt={activeStation.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs text-[#2D3142]/75 mb-1">
                  <span className="font-bold text-[#2D3142]">Spotify</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeStation.entityType || 'Playlist'}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeStation.curator}</span>
                </div>

                <h3 className="font-mono text-base sm:text-xl font-bold text-[#2D3142] leading-snug break-words">
                  {activeStation.name}
                </h3>
              </div>
            </div>

            {/* Direct 2-Station Selector: Lofi Girl & Deep Focus */}
            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
              {curatedStations.map((station) => {
                const isSelected = activeStation.id === station.id;
                const shortLabel = station.id === 'sp-lofi' ? 'Lofi Girl' : 'Deep Focus';
                return (
                  <button
                    key={station.id}
                    type="button"
                    id={`station-btn-${station.id}`}
                    onClick={() => handleSelectStation(station, true)}
                    className={`pixel-btn min-h-[44px] sm:min-h-0 px-3 py-2 sm:py-1.5 border-2 border-[#2D3142] rounded-lg font-mono text-xs font-bold inline-flex items-center justify-center sm:justify-start gap-1.5 transition-all ${
                      isSelected
                        ? 'bg-[#CADBFB] text-[#2D3142] pixel-shadow-sm'
                        : 'bg-[#F2EFE9] hover:bg-[#FAF8F5] text-[#2D3142]/80'
                    }`}
                  >
                    <Disc3 className={`w-3.5 h-3.5 shrink-0 ${isSelected && isSpotifyPlaying ? 'animate-spin' : ''}`} />
                    <span className="whitespace-nowrap">{shortLabel}</span>
                  </button>
                );
              })}
            </div>

            {/* Tactile Transport Bar */}
            <div className="grid grid-cols-[44px_1fr_44px] sm:flex sm:flex-wrap items-center gap-2.5">
              <button
                type="button"
                id="vinyl-prev-btn"
                onClick={() => handleStepStation(-1)}
                title="Previous station"
                aria-label="Previous station"
                className="pixel-btn min-h-[44px] min-w-[44px] px-3 bg-[#F2EFE9] hover:bg-[#FAF8F5] border-2 border-[#2D3142] rounded-lg flex items-center justify-center text-[#2D3142]"
              >
                <SkipBack className="w-4 h-4" />
              </button>

              <button
                type="button"
                id="vinyl-play-pause-btn"
                onClick={handleTogglePlaySpin}
                className={`pixel-btn min-h-[44px] px-4 sm:px-5 py-2 border-2 border-[#2D3142] rounded-lg font-mono text-xs sm:text-sm font-bold flex items-center justify-center gap-2 whitespace-nowrap ${
                  isSpotifyPlaying
                    ? 'bg-[#F4A261] text-[#2D3142] pixel-shadow-sm'
                    : 'bg-[#7FB685] hover:bg-[#A3CFAB] text-[#2D3142] pixel-shadow-sm'
                }`}
              >
                {isSpotifyPlaying ? (
                  <>
                    <Pause className="w-4 h-4 shrink-0" />
                    <span>{showVinyl ? 'Pause Vinyl' : 'Pause'}</span>
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4 fill-current shrink-0" />
                    <span>{showVinyl ? 'Spin Record' : 'Play Track'}</span>
                  </>
                )}
              </button>

              <button
                type="button"
                id="vinyl-next-btn"
                onClick={() => handleStepStation(1)}
                title="Next station"
                aria-label="Next station"
                className="pixel-btn min-h-[44px] min-w-[44px] px-3 bg-[#F2EFE9] hover:bg-[#FAF8F5] border-2 border-[#2D3142] rounded-lg flex items-center justify-center text-[#2D3142]"
              >
                <SkipForward className="w-4 h-4" />
              </button>

              <button
                type="button"
                id="open-study-room-btn"
                onClick={() => {
                  playMechanicalClick(soundEnabled);
                  setIsStudyRoomOpen(true);
                }}
                title="Open interactive full-screen Pixel Study Room"
                className="col-span-3 sm:col-span-1 pixel-btn min-h-[44px] px-4 py-2 bg-[#CADBFB] hover:bg-[#B4C5E4] border-2 border-[#2D3142] rounded-lg font-mono text-xs sm:text-sm font-bold text-[#2D3142] pixel-shadow-sm inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>Study Room</span>
              </button>
            </div>

            {/* Streaming Audio Deck (kept mounted for Spotify IFrame API sync across tabs) */}
            <div className="bg-[#F2EFE9] border-2 border-[#2D3142] rounded-lg p-2.5 pixel-inset-soft">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <span className="font-mono text-[11px] font-bold text-[#2D3142] truncate">
                  Spotify Deck · Plays across tabs
                </span>
                <button
                  type="button"
                  id="toggle-stream-bridge-btn"
                  onClick={() => {
                    playMechanicalClick(soundEnabled);
                    setShowDeckBridge((prev) => !prev);
                  }}
                  className="min-h-[36px] sm:min-h-0 px-1.5 font-mono text-[11px] font-bold text-[#2D3142] hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  <span>{showDeckBridge ? 'Minimize' : 'Show Deck'}</span>
                  {showDeckBridge ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>

              <div
                className={
                  showDeckBridge
                    ? 'w-full overflow-hidden rounded-md border border-[#2D3142] bg-[#FAF8F5]'
                    : 'h-0 overflow-hidden opacity-0 pointer-events-none'
                }
              >
                <div className={!spotifyFallbackMode ? 'block' : 'hidden'}>
                  <div ref={spotifyHostRef} className="w-full min-h-[80px]" />
                </div>

                {spotifyFallbackMode && (
                  <iframe
                    key={activeStation.embedSrc}
                    src={activeStation.embedSrc}
                    width="100%"
                    height={80}
                    frameBorder="0"
                    allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
                    title={`${activeStation.name} Spotify player`}
                    className="w-full block"
                  />
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* 2. SPOTIFY ACCOUNT CONNECTION (In-App Authorization & Playlists)       */}
      {/* ===================================================================== */}
      <section className="bg-[#FAF8F5] border-2 border-[#2D3142] rounded-xl p-4 sm:p-5 pixel-shadow">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#2D3142] pb-3 mb-4">
          <div className="flex items-center gap-2">
            <Music className="w-4 h-4 text-[#2D3142]" />
            <h3 className="font-mono text-sm font-bold text-[#2D3142]">
              Spotify Account
            </h3>
          </div>

          <span
            className={`font-mono text-[11px] font-bold px-2 py-0.5 border border-[#2D3142] rounded-xs ${
              spotifyStatus?.connected
                ? 'bg-[#7FB685] text-[#2D3142]'
                : 'bg-[#F2EFE9] text-[#2D3142]/75'
            }`}
          >
            {isLoadingStatus
              ? 'Checking...'
              : spotifyStatus?.connected
              ? 'Connected'
              : 'Not Connected'}
          </span>
        </div>

        {/* Status / Info Banner */}
        {spotifyMessage && (
          <div
            className={`mb-4 p-3 rounded-lg border-2 flex items-start gap-2.5 text-xs ${
              spotifyMessage.type === 'error'
                ? 'bg-[#FFF1F0] border-[#BA1A1A] text-[#2D3142]'
                : spotifyMessage.type === 'success'
                ? 'bg-[#EAF5EC] border-[#35693F] text-[#2D3142]'
                : 'bg-[#F2EFE9] border-[#2D3142] text-[#2D3142]'
            }`}
          >
            {spotifyMessage.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-[#35693F] shrink-0 mt-0.5" />
            ) : (
              <AlertCircle
                className={`w-4 h-4 shrink-0 mt-0.5 ${
                  spotifyMessage.type === 'error' ? 'text-[#BA1A1A]' : 'text-[#2D3142]'
                }`}
              />
            )}
            <span className="font-sans leading-relaxed">{spotifyMessage.text}</span>
          </div>
        )}

        {!spotifyStatus?.connected ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-[#F2EFE9] border-2 border-[#2D3142] rounded-xl p-4 pixel-inset-soft">
            <div className="space-y-1">
              <div className="font-mono text-xs sm:text-sm font-bold text-[#2D3142]">
                Authorize your Spotify account
              </div>
              <p className="font-sans text-xs text-[#2D3142]/80 leading-relaxed">
                Connect Spotify to access your personal focus playlists, see what is currently playing, and control active playback.
              </p>
            </div>

            <button
              type="button"
              id="connect-spotify-btn"
              onClick={handleOpenConnectModal}
              disabled={isLoadingStatus}
              className="pixel-btn min-h-[44px] w-full sm:w-auto px-4 py-2 bg-[#7FB685] hover:bg-[#A3CFAB] disabled:opacity-60 border-2 border-[#2D3142] rounded-lg font-mono text-xs font-bold text-[#2D3142] pixel-shadow-sm inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
            >
              <Link2 className="w-4 h-4" />
              <span>Connect Spotify</span>
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Connected Profile Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#F2EFE9] border-2 border-[#2D3142] rounded-xl p-3.5 pixel-inset-soft">
              <div className="flex items-center gap-3 min-w-0">
                {spotifyStatus.profile?.avatarUrl ? (
                  <img
                    src={spotifyStatus.profile.avatarUrl}
                    alt={spotifyStatus.profile.displayName}
                    referrerPolicy="no-referrer"
                    className="w-10 h-10 rounded-lg border-2 border-[#2D3142] object-cover shrink-0"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-lg bg-[#7FB685] border-2 border-[#2D3142] flex items-center justify-center font-mono font-bold text-sm shrink-0">
                    ♫
                  </div>
                )}
                <div className="min-w-0">
                  <div className="font-mono text-xs sm:text-sm font-bold text-[#2D3142] truncate">
                    {spotifyStatus.profile?.displayName}
                  </div>
                  <div className="font-mono text-[10px] text-[#2D3142]/70 uppercase">
                    Spotify {spotifyStatus.profile?.product === 'premium' ? 'Premium' : 'Free'} · Linked
                  </div>
                </div>
              </div>

              <div className="w-full sm:w-auto grid grid-cols-2 sm:flex items-center gap-2">
                <button
                  type="button"
                  id="refresh-spotify-btn"
                  onClick={() => {
                    playMechanicalClick(soundEnabled);
                    refreshSpotifyData();
                  }}
                  className="pixel-btn min-h-[44px] sm:min-h-0 px-3 py-1.5 bg-[#FAF8F5] hover:bg-[#CADBFB] border-2 border-[#2D3142] rounded-lg font-mono text-xs font-bold text-[#2D3142] inline-flex items-center justify-center gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingPlaylists ? 'animate-spin' : ''}`} />
                  <span>Sync</span>
                </button>
                <button
                  type="button"
                  id="disconnect-spotify-btn"
                  onClick={handleDisconnectSpotify}
                  className="pixel-btn min-h-[44px] sm:min-h-0 px-3 py-1.5 bg-[#FAF8F5] hover:bg-[#ffdad6] border-2 border-[#2D3142] rounded-lg font-mono text-xs font-bold text-[#ba1a1a] inline-flex items-center justify-center gap-1.5"
                >
                  <Unlink className="w-3.5 h-3.5" />
                  <span>Disconnect</span>
                </button>
              </div>
            </div>

            {/* Active Spotify Now Playing & Remote Connect Controls */}
            {nowPlaying.item && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#CADBFB]/45 border-2 border-[#2D3142] rounded-xl p-3">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  {nowPlaying.item.coverUrl && (
                    <img
                      src={nowPlaying.item.coverUrl}
                      alt={nowPlaying.item.name}
                      referrerPolicy="no-referrer"
                      className="w-10 h-10 rounded-md border border-[#2D3142] object-cover shrink-0"
                    />
                  )}
                  <div className="min-w-0">
                    <div className="font-mono text-[10px] font-bold text-[#35693F] uppercase">
                      {nowPlaying.isPlaying ? 'Now Playing on Spotify' : 'Paused on Spotify'}
                    </div>
                    <div className="font-mono text-xs font-bold text-[#2D3142] truncate">
                      {nowPlaying.item.name} — {nowPlaying.item.artist}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-3 sm:flex items-center gap-2 sm:gap-1.5 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => handleRemoteControl('previous')}
                    title="Previous track on Spotify device"
                    aria-label="Previous track on Spotify device"
                    className="pixel-btn min-h-[44px] sm:min-h-[34px] sm:min-w-[34px] p-1.5 bg-[#FAF8F5] border border-[#2D3142] rounded-md flex items-center justify-center"
                  >
                    <SkipBack className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoteControl(nowPlaying.isPlaying ? 'pause' : 'play')}
                    title={nowPlaying.isPlaying ? 'Pause Spotify device' : 'Play on Spotify device'}
                    aria-label={nowPlaying.isPlaying ? 'Pause Spotify device' : 'Play on Spotify device'}
                    className="pixel-btn min-h-[44px] sm:min-h-[34px] sm:min-w-[34px] p-1.5 bg-[#7FB685] border border-[#2D3142] rounded-md flex items-center justify-center"
                  >
                    {nowPlaying.isPlaying ? (
                      <Pause className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                    ) : (
                      <Play className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoteControl('next')}
                    title="Next track on Spotify device"
                    aria-label="Next track on Spotify device"
                    className="pixel-btn min-h-[44px] sm:min-h-[34px] sm:min-w-[34px] p-1.5 bg-[#FAF8F5] border border-[#2D3142] rounded-md flex items-center justify-center"
                  >
                    <SkipForward className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* User's Personal Spotify Playlists (Load onto Deck) */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="font-mono text-xs font-bold text-[#2D3142]">
                  Your Spotify Playlists ({spotifyPlaylists.length})
                </span>
                <span className="font-mono text-[10px] text-[#2D3142]/70">
                  Tap to load onto deck
                </span>
              </div>

              {isLoadingPlaylists ? (
                <div className="font-mono text-xs text-[#2D3142]/70 py-4 text-center bg-[#F2EFE9] border border-[#2D3142] rounded-lg">
                  Loading your Spotify playlists...
                </div>
              ) : spotifyPlaylists.length === 0 ? (
                <div className="font-sans text-xs text-[#2D3142]/75 py-4 px-3 text-center bg-[#F2EFE9] border border-[#2D3142] rounded-lg">
                  No playlists found on this Spotify account yet. You can still spin Lofi Girl or Deep Focus above!
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-60 overflow-y-auto pr-1">
                  {spotifyPlaylists.map((pl) => {
                    const isLoaded = activeStation.id === `sp-user-${pl.id}`;
                    return (
                      <button
                        key={pl.id}
                        type="button"
                        onClick={() => handleSelectConnectedPlaylist(pl)}
                        className={`pixel-btn min-h-[56px] p-2.5 border-2 border-[#2D3142] rounded-lg text-left flex items-center gap-2.5 transition-all ${
                          isLoaded
                            ? 'bg-[#CADBFB] pixel-shadow-sm font-bold'
                            : 'bg-[#F2EFE9] hover:bg-[#FAF8F5]'
                        }`}
                      >
                        <img
                          src={pl.coverUrl || cozyVinylFallback}
                          alt={pl.name}
                          referrerPolicy="no-referrer"
                          className="w-9 h-9 rounded-md border border-[#2D3142] object-cover shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="font-mono text-xs font-bold text-[#2D3142] truncate">
                            {pl.name}
                          </div>
                          <div className="font-mono text-[10px] text-[#2D3142]/70 truncate">
                            {pl.trackCount} tracks · {pl.ownerName}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* In-App Spotify Authorization Modal */}
      <SpotifyConnectModal
        isOpen={isConnectModalOpen}
        onClose={() => setIsConnectModalOpen(false)}
        onAuthorized={() => {
          setSpotifyMessage({
            type: 'success',
            text: 'Spotify authorized! Your playlists are ready below.',
          });
          refreshSpotifyData();
        }}
        soundEnabled={soundEnabled}
        userName={userName}
      />

      {/* Full-Screen Interactive Pixel Study Room */}
      <PixelStudyRoom
        isOpen={isStudyRoomOpen}
        onClose={() => setIsStudyRoomOpen(false)}
        mode="music"
        pet={pet || DEFAULT_ROOM_PET}
        soundEnabled={soundEnabled}
        ambientNoise={ambientNoise}
        onToggleAmbient={onToggleAmbient || (() => {})}
        activeStation={activeStation}
        stations={availableDeckStations}
        isMusicPlaying={isSpotifyPlaying}
        onToggleMusic={handleTogglePlaySpin}
        onSelectStation={selectStationById}
        onStepStation={handleStepStation}
        coverUrl={activeCoverSrc}
        showVinyl={showVinyl}
        onToggleVinyl={handleToggleShowVinyl}
      />
    </div>
  );
};
