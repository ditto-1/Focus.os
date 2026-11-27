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
  Shuffle,
  X,
} from 'lucide-react';
import {
  MusicDeckControlHandle,
  MusicDeckSnapshot,
  MusicStation,
  PetState,
  PlaylistTrackItem,
  StudyRoomThemeId,
} from '../types';
import { STUDY_ROOM_THEME_MAP, loadSavedStudyRoomTheme } from '../data/studyRoomThemes';
import { playMechanicalClick } from '../utils/audio';
import {
  buildCustomStationFromLink,
  extractSpotifyUri,
  parseMusicLink,
} from '../utils/musicLinkParser';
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
  playFromStart?: () => void;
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
  roomTheme?: StudyRoomThemeId;
  onChangeRoomTheme?: (theme: StudyRoomThemeId) => void;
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
const CUSTOM_STATION_STORAGE_KEY = 'cozy_pixel_custom_station_v1';
const COVERS_CACHE_STORAGE_KEY = 'cozy_pixel_music_covers_v1';
const SHOW_VINYL_STORAGE_KEY = 'cozy_pixel_show_vinyl_v1';

function extractPlaylistIdFromUri(uri: string | null): string | null {
  if (!uri) return null;
  const match = uri.match(/^spotify:playlist:([A-Za-z0-9]+)$/);
  return match ? match[1] : null;
}

function buildShuffledTracks(
  tracks: PlaylistTrackItem[],
  anchorUri?: string | null
): PlaylistTrackItem[] {
  if (tracks.length <= 1) return [...tracks];
  const anchor = anchorUri ? tracks.find((t) => t.uri === anchorUri) : undefined;
  const rest = anchor ? tracks.filter((t) => t.uri !== anchor.uri) : [...tracks];
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return anchor ? [anchor, ...rest] : rest;
}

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
  roomTheme,
  onChangeRoomTheme,
}) => {
  const activeRoomThemeInfo = STUDY_ROOM_THEME_MAP[roomTheme || loadSavedStudyRoomTheme()];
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
  const [customStation, setCustomStation] = useState<MusicStation | null>(() => {
    try {
      const saved = localStorage.getItem(CUSTOM_STATION_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object' && parsed.id && parsed.embedSrc) {
          return parsed as MusicStation;
        }
      }
    } catch {
      // Ignore malformed stored station
    }
    return null;
  });
  const [linkInput, setLinkInput] = useState<string>('');
  const [linkError, setLinkError] = useState<string | null>(null);
  const linkInputRef = useRef<HTMLInputElement | null>(null);

  const availableDeckStations = useMemo<MusicStation[]>(() => {
    const list: MusicStation[] = [];
    if (connectedActiveStation) list.push(connectedActiveStation);
    if (customStation && !list.some((s) => s.id === customStation.id)) {
      list.push(customStation);
    }
    return list;
  }, [connectedActiveStation, customStation]);

  const [activeStationId, setActiveStationId] = useState<string>(() => {
    const savedId = localStorage.getItem(ACTIVE_STATION_STORAGE_KEY);
    if (savedId) return savedId;
    try {
      const savedCustom = localStorage.getItem(CUSTOM_STATION_STORAGE_KEY);
      if (savedCustom) {
        const parsed = JSON.parse(savedCustom);
        if (parsed?.id) return parsed.id;
      }
    } catch {
      // Ignore
    }
    return '';
  });

  const activeStation = useMemo<MusicStation | null>(() => {
    if (availableDeckStations.length === 0) return null;
    return (
      availableDeckStations.find((s) => s.id === activeStationId) ||
      availableDeckStations[0] ||
      null
    );
  }, [availableDeckStations, activeStationId]);

  const [isSpotifyPlaying, setIsSpotifyPlaying] = useState<boolean>(false);
  const [deckPlayHint, setDeckPlayHint] = useState<string | null>(null);
  const [showDeckBridge, setShowDeckBridge] = useState<boolean>(true);
  const [playlistTracks, setPlaylistTracks] = useState<PlaylistTrackItem[]>([]);
  const [isLoadingTracks, setIsLoadingTracks] = useState<boolean>(false);
  const [playingTrackUri, setPlayingTrackUri] = useState<string | null>(null);
  const [playlistTrackIndex, setPlaylistTrackIndex] = useState<number>(0);
  const [isShuffled, setIsShuffled] = useState<boolean>(false);
  const [shuffledTracks, setShuffledTracks] = useState<PlaylistTrackItem[]>([]);

  // Spotify Embed IFrame API state & refs
  const [spotifyIframeApi, setSpotifyIframeApi] = useState<SpotifyIFrameAPI | null>(() =>
    typeof window !== 'undefined' && window.__spotifyIFrameAPI ? window.__spotifyIFrameAPI : null
  );
  const [spotifyFallbackMode, setSpotifyFallbackMode] = useState<boolean>(false);
  const spotifyHostRef = useRef<HTMLDivElement | null>(null);
  const spotifyControllerRef = useRef<SpotifyEmbedController | null>(null);
  const spotifyReadyRef = useRef<boolean>(false);
  const loadedSpotifyUriRef = useRef<string | null>(null);
  const hasStartedCurrentUriRef = useRef<boolean>(false);
  const pendingPlayRef = useRef<boolean>(false);
  const userPausedRef = useRef<boolean>(false);
  const trackEndTriggeredRef = useRef<boolean>(false);
  const playHintTimerRef = useRef<number | null>(null);
  const attemptedMetadataUrlsRef = useRef<Set<string>>(new Set());
  const tracksCacheRef = useRef<Record<string, PlaylistTrackItem[]>>({});
  const trackEndCallbackRef = useRef<() => void>(() => {});
  const isShuffledRef = useRef<boolean>(isShuffled);
  isShuffledRef.current = isShuffled;
  const shuffledTracksRef = useRef<PlaylistTrackItem[]>(shuffledTracks);
  shuffledTracksRef.current = shuffledTracks;
  const playlistTracksRef = useRef<PlaylistTrackItem[]>(playlistTracks);
  playlistTracksRef.current = playlistTracks;
  const playlistTrackIndexRef = useRef<number>(playlistTrackIndex);
  playlistTrackIndexRef.current = playlistTrackIndex;
  const embedTrackerRef = useRef<{
    lastPos: number;
    peakPos: number;
    lastDur: number;
    lastPlaying: boolean;
    lastAdvanceAt: number;
  }>({
    lastPos: 0,
    peakPos: 0,
    lastDur: 0,
    lastPlaying: false,
    lastAdvanceAt: 0,
  });
  const loadGenRef = useRef<number>(0);

  // Persist active station, custom pasted link, and cover cache
  useEffect(() => {
    try {
      if (activeStation?.id) {
        localStorage.setItem(ACTIVE_STATION_STORAGE_KEY, activeStation.id);
      } else {
        localStorage.removeItem(ACTIVE_STATION_STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  }, [activeStation]);

  useEffect(() => {
    try {
      if (customStation) {
        localStorage.setItem(CUSTOM_STATION_STORAGE_KEY, JSON.stringify(customStation));
      } else {
        localStorage.removeItem(CUSTOM_STATION_STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  }, [customStation]);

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
      setSpotifyFallbackMode(false);
      return;
    }

    const prevReady = window.onSpotifyIframeApiReady;
    window.onSpotifyIframeApiReady = (IFrameAPI: SpotifyIFrameAPI) => {
      window.__spotifyIFrameAPI = IFrameAPI;
      setSpotifyIframeApi(IFrameAPI);
      setSpotifyFallbackMode(false);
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

  // Resolve real album cover and title for any pasted link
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
          setCustomStation((prev) => {
            if (!prev || prev.externalUrl !== externalUrl) return prev;
            return {
              ...prev,
              name: data.title || prev.name,
              coverUrl: data.coverUrl || prev.coverUrl,
            };
          });
        }
      } catch {
        // Silent fallback
      }
    },
    [coverCache]
  );

  useEffect(() => {
    if (
      activeStation?.externalUrl &&
      !activeStation.coverUrl &&
      !coverCache[activeStation.externalUrl]?.coverUrl &&
      !attemptedMetadataUrlsRef.current.has(activeStation.externalUrl)
    ) {
      fetchCoverForUrl(activeStation.externalUrl);
    }
  }, [activeStation, coverCache, fetchCoverForUrl]);

  // Mount Spotify EmbedController once (StrictMode-safe) and switch URIs cleanly
  const activeSpotifyUri = useMemo(
    () => (activeStation ? extractSpotifyUri(activeStation) : null),
    [activeStation]
  );
  const hasActiveSpotifyUri = Boolean(activeSpotifyUri);
  const activeSpotifyUriRef = useRef<string | null>(activeSpotifyUri);
  activeSpotifyUriRef.current = activeSpotifyUri;
  const activePlaylistId = useMemo(
    () => extractPlaylistIdFromUri(activeSpotifyUri),
    [activeSpotifyUri]
  );

  // Fetch active playlist tracklist for Now Playing display, Shuffle queue, and Study Room 5-song scroll view
  useEffect(() => {
    setPlaylistTrackIndex(0);
    playlistTrackIndexRef.current = 0;
    embedTrackerRef.current = { lastPos: 0, peakPos: 0, lastDur: 0, lastPlaying: false, lastAdvanceAt: 0 };

    if (!activePlaylistId) {
      setPlaylistTracks([]);
      setShuffledTracks([]);
      setPlayingTrackUri(null);
      return;
    }

    setPlayingTrackUri(null);

    const cached = tracksCacheRef.current[activePlaylistId];
    if (cached && cached.length > 0) {
      setPlaylistTracks(cached);
      setShuffledTracks((prev) =>
        isShuffled ? buildShuffledTracks(cached) : prev.length ? cached : []
      );
      setIsLoadingTracks(false);
      return;
    }

    let cancelled = false;
    setIsLoadingTracks(true);
    spotifyApi.getPlaylistTracks(activePlaylistId).then((tracks) => {
      if (cancelled) return;
      setIsLoadingTracks(false);
      if (tracks.length > 0) {
        tracksCacheRef.current[activePlaylistId] = tracks;
      }
      setPlaylistTracks(tracks);
      setShuffledTracks(isShuffled ? buildShuffledTracks(tracks) : tracks);
    });

    return () => {
      cancelled = true;
    };
  }, [activePlaylistId, spotifyStatus?.connected]);

  // Keep connected Spotify account's Now Playing status synced as tracks change
  useEffect(() => {
    if (!spotifyStatus?.connected) return;
    let active = true;
    const pollNowPlaying = async () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      try {
        const np = await spotifyApi.getNowPlaying();
        if (active) setNowPlaying(np);
      } catch {
        // Ignore transient network errors
      }
    };
    const interval = window.setInterval(pollNowPlaying, 8000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [spotifyStatus?.connected]);

  const schedulePlayHintIfBlocked = useCallback(() => {
    if (playHintTimerRef.current) {
      window.clearTimeout(playHintTimerRef.current);
    }
    playHintTimerRef.current = window.setTimeout(() => {
      if (pendingPlayRef.current) {
        pendingPlayRef.current = false;
        setDeckPlayHint('Press Play inside the Spotify player below to start audio in your browser.');
      }
    }, 2400);
  }, []);

  useEffect(() => {
    return () => {
      if (playHintTimerRef.current) {
        window.clearTimeout(playHintTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!spotifyIframeApi || spotifyFallbackMode || !hasActiveSpotifyUri) {
      return;
    }
    const host = spotifyHostRef.current;
    const initialUri = activeSpotifyUriRef.current;
    if (!host || !initialUri) return;

    let cancelled = false;
    const innerMount = document.createElement('div');
    host.innerHTML = '';
    host.appendChild(innerMount);
    loadedSpotifyUriRef.current = initialUri;
    hasStartedCurrentUriRef.current = false;
    spotifyReadyRef.current = false;

    spotifyIframeApi.createController(
      innerMount,
      {
        width: '100%',
        height: 80,
        uri: initialUri,
      },
      (controller) => {
        if (cancelled) {
          try {
            controller.destroy?.();
          } catch {
            // Ignore cleanup of superseded StrictMode mount
          }
          return;
        }

        spotifyControllerRef.current = controller;

        if (activeSpotifyUriRef.current && activeSpotifyUriRef.current !== loadedSpotifyUriRef.current) {
          loadedSpotifyUriRef.current = activeSpotifyUriRef.current;
          hasStartedCurrentUriRef.current = false;
          try {
            controller.loadUri(activeSpotifyUriRef.current);
          } catch {
            // Ignore
          }
        }

        controller.addListener('ready', () => {
          if (cancelled) return;
          spotifyReadyRef.current = true;
          if (pendingPlayRef.current) {
            pendingPlayRef.current = false;
            try {
              if (hasStartedCurrentUriRef.current) {
                controller.resume();
              } else if (!isShuffledRef.current && loadedSpotifyUriRef.current?.startsWith('spotify:playlist:') && controller.playFromStart) {
                controller.playFromStart();
              } else {
                controller.play();
              }
            } catch {
              // Ignore if blocked
            }
          }
        });

        controller.addListener('playback_update', (e) => {
          if (cancelled) return;
          if (e?.data) {
            const uri = typeof e.data.playingURI === 'string' ? e.data.playingURI : '';
            if (uri.startsWith('spotify:track:')) {
              setPlayingTrackUri(uri);
            }

            const tracks = playlistTracksRef.current;
            const tracker = embedTrackerRef.current;
            const pos = typeof e.data.position === 'number' ? e.data.position : tracker.lastPos;
            const dur = typeof e.data.duration === 'number' ? e.data.duration : tracker.lastDur;
            const isBuffering = Boolean(e.data.isBuffering);
            const playingNow = typeof e.data.isPaused === 'boolean' ? !e.data.isPaused : tracker.lastPlaying;

            if (pos > tracker.peakPos) {
              tracker.peakPos = pos;
            }

            // Detect live song changes inside playlist embed playback (duration match + position reset across buffering)
            if (
              !uri.startsWith('spotify:track:') &&
              loadedSpotifyUriRef.current?.startsWith('spotify:playlist:') &&
              tracks.length > 0 &&
              (playingNow || pos > 0 || isBuffering)
            ) {
              const currentIdx = Math.min(playlistTrackIndexRef.current, tracks.length - 1);
              let matchedByDuration = -1;

              // Full-track playback reports exact track duration (> 35s) on each song change
              if (dur > 35000) {
                const currentTrackDur = tracks[currentIdx]?.durationMs || 0;
                const durChangedFromTrack = !currentTrackDur || Math.abs(dur - currentTrackDur) > 1500;
                const durChangedFromLast = tracker.lastDur === 0 || Math.abs(dur - tracker.lastDur) > 1500;

                if (durChangedFromTrack || durChangedFromLast) {
                  let bestDiff = Infinity;
                  for (let offset = 0; offset < tracks.length; offset++) {
                    const candidateIdx = (currentIdx + 1 + offset) % tracks.length;
                    const candidateDur = tracks[candidateIdx]?.durationMs;
                    if (!candidateDur) continue;
                    const diff = Math.abs(candidateDur - dur);
                    if (diff <= 1500 && diff + 200 < bestDiff) {
                      bestDiff = diff;
                      matchedByDuration = candidateIdx;
                    }
                  }
                }
              }

              if (matchedByDuration !== -1 && matchedByDuration !== currentIdx) {
                playlistTrackIndexRef.current = matchedByDuration;
                setPlaylistTrackIndex(matchedByDuration);
                tracker.peakPos = pos;
                tracker.lastAdvanceAt = Date.now();
              } else if (
                tracker.peakPos >= 500 &&
                pos < 500 &&
                Date.now() - tracker.lastAdvanceAt > 350 &&
                (dur <= 35000 || Math.abs(dur - tracker.lastDur) > 1200 || tracker.peakPos >= Math.max(0, tracker.lastDur - 2000))
              ) {
                const nextIdx = (currentIdx + 1) % tracks.length;
                playlistTrackIndexRef.current = nextIdx;
                setPlaylistTrackIndex(nextIdx);
                tracker.peakPos = pos;
                tracker.lastAdvanceAt = Date.now();
              }
            }

            tracker.lastPos = pos;
            tracker.lastDur = dur;
            tracker.lastPlaying = playingNow;

            if (typeof e.data.isPaused === 'boolean') {
              if (playingNow || pos > 0) {
                hasStartedCurrentUriRef.current = true;
              }
              // Avoid visual play/pause flicker while Spotify Embed buffers the next track
              if (playingNow || !isBuffering) {
                setIsSpotifyPlaying(playingNow);
              }
              if (playingNow) {
                userPausedRef.current = false;
                trackEndTriggeredRef.current = false;
                pendingPlayRef.current = false;
                setDeckPlayHint(null);
                if (playHintTimerRef.current) {
                  window.clearTimeout(playHintTimerRef.current);
                  playHintTimerRef.current = null;
                }
              } else if (
                loadedSpotifyUriRef.current?.startsWith('spotify:track:') &&
                !userPausedRef.current &&
                !trackEndTriggeredRef.current &&
                typeof e.data.duration === 'number' &&
                e.data.duration > 5000 &&
                typeof e.data.position === 'number' &&
                e.data.position >= e.data.duration - 1500
              ) {
                trackEndTriggeredRef.current = true;
                trackEndCallbackRef.current();
              }
            }
          }
        });
      }
    );

    return () => {
      cancelled = true;
      spotifyReadyRef.current = false;
      loadedSpotifyUriRef.current = null;
      hasStartedCurrentUriRef.current = false;
      const ctrl = spotifyControllerRef.current;
      spotifyControllerRef.current = null;
      if (ctrl) {
        try {
          ctrl.destroy?.();
        } catch {
          // Ignore cleanup errors
        }
      }
      if (host) {
        host.innerHTML = '';
      }
      setIsSpotifyPlaying(false);
    };
  }, [spotifyIframeApi, spotifyFallbackMode, hasActiveSpotifyUri]);

  useEffect(() => {
    if (!activeSpotifyUri || !spotifyControllerRef.current || spotifyFallbackMode) {
      return;
    }
    if (loadedSpotifyUriRef.current === activeSpotifyUri) {
      return;
    }

    loadGenRef.current += 1;
    loadedSpotifyUriRef.current = activeSpotifyUri;
    hasStartedCurrentUriRef.current = false;
    trackEndTriggeredRef.current = false;
    userPausedRef.current = false;
    embedTrackerRef.current = { lastPos: 0, peakPos: 0, lastDur: 0, lastPlaying: false, lastAdvanceAt: 0 };
    playlistTrackIndexRef.current = 0;
    setPlaylistTrackIndex(0);
    spotifyReadyRef.current = false;
    try {
      spotifyControllerRef.current.loadUri(activeSpotifyUri);
    } catch {
      spotifyReadyRef.current = true;
      return;
    }

    if (pendingPlayRef.current) {
      schedulePlayHintIfBlocked();
    }
  }, [activeSpotifyUri, spotifyFallbackMode, schedulePlayHintIfBlocked]);

  useEffect(() => {
    onPlayingStateChange?.(isSpotifyPlaying);
  }, [isSpotifyPlaying, onPlayingStateChange]);

  const orderedPlaylistTracks = useMemo<PlaylistTrackItem[]>(() => {
    if (isShuffled && shuffledTracks.length > 0) {
      return shuffledTracks;
    }
    return playlistTracks;
  }, [isShuffled, shuffledTracks, playlistTracks]);

  const currentTrack = useMemo<PlaylistTrackItem | null>(() => {
    if (playingTrackUri) {
      const matched = playlistTracks.find(
        (t) => t.uri === playingTrackUri || t.id === playingTrackUri.split(':').pop()
      );
      if (matched) return matched;
    }
    if (nowPlaying.isPlaying && nowPlaying.item) {
      const matchedInPlaylist = playlistTracks.find(
        (t) =>
          t.name.toLowerCase() === nowPlaying.item!.name.toLowerCase() &&
          t.artist.toLowerCase() === nowPlaying.item!.artist.toLowerCase()
      );
      if (matchedInPlaylist) return matchedInPlaylist;
      if (!isSpotifyPlaying) {
        return {
          id: nowPlaying.item.externalUrl?.split('/').pop() || 'now-playing',
          uri: '',
          name: nowPlaying.item.name,
          artist: nowPlaying.item.artist,
          durationMs: 0,
          coverUrl: nowPlaying.item.coverUrl,
        };
      }
    }
    if ((isSpotifyPlaying || hasStartedCurrentUriRef.current) && playlistTracks.length > 0) {
      const safeIdx = Math.max(0, Math.min(playlistTrackIndex, playlistTracks.length - 1));
      return playlistTracks[safeIdx];
    }
    return null;
  }, [playingTrackUri, playlistTracks, nowPlaying, isSpotifyPlaying, playlistTrackIndex]);

  const resolveStationCover = (station: MusicStation | null): string => {
    if (!station) return cozyVinylFallback;
    const urlCandidate =
      station.coverUrl ||
      (station.externalUrl ? coverCache[station.externalUrl]?.coverUrl : undefined);
    if (urlCandidate && !failedCoverUrls[urlCandidate]) {
      return urlCandidate;
    }
    return cozyVinylFallback;
  };

  const loadAndPlayTrack = useCallback(
    (track: PlaylistTrackItem) => {
      playMechanicalClick(soundEnabled);
      setDeckPlayHint(null);
      setPlayingTrackUri(track.uri);
      const playlistIdx = playlistTracksRef.current.findIndex(
        (t) => t.uri === track.uri || t.id === track.id
      );
      if (playlistIdx !== -1) {
        playlistTrackIndexRef.current = playlistIdx;
        setPlaylistTrackIndex(playlistIdx);
      }
      setShowDeckBridge(true);
      userPausedRef.current = false;
      trackEndTriggeredRef.current = false;

      if (spotifyFallbackMode || !spotifyControllerRef.current) {
        setDeckPlayHint('Press Play inside the Spotify player below to listen.');
        return;
      }

      loadGenRef.current += 1;
      const alreadyLoaded = loadedSpotifyUriRef.current === track.uri;
      loadedSpotifyUriRef.current = track.uri;
      hasStartedCurrentUriRef.current = false;
      embedTrackerRef.current = { lastPos: 0, peakPos: 0, lastDur: 0, lastPlaying: false, lastAdvanceAt: 0 };

      if (alreadyLoaded && spotifyReadyRef.current) {
        pendingPlayRef.current = false;
        try {
          if (spotifyControllerRef.current.playFromStart) {
            spotifyControllerRef.current.playFromStart();
          } else {
            spotifyControllerRef.current.play();
          }
        } catch {
          // Handled by hint timer
        }
        return;
      }

      // Let Spotify Embed's `ready` event call controller.play() cleanly once (no competing timer)
      pendingPlayRef.current = true;
      spotifyReadyRef.current = false;
      try {
        spotifyControllerRef.current.loadUri(track.uri);
      } catch {
        spotifyReadyRef.current = true;
        return;
      }
      schedulePlayHintIfBlocked();
    },
    [soundEnabled, spotifyFallbackMode, schedulePlayHintIfBlocked]
  );

  const handleSelectStation = (station: MusicStation, autoPlay = true) => {
    playMechanicalClick(soundEnabled);
    setDeckPlayHint(null);
    const sameStation = station.id === activeStationId;
    if (!sameStation) {
      setPlayingTrackUri(null);
    }
    setActiveStationId(station.id);
    setShowDeckBridge(true);

    const nextUri = extractSpotifyUri(station);
    if (autoPlay && nextUri) {
      if (spotifyFallbackMode) {
        setDeckPlayHint('Press Play inside the Spotify player below to start this playlist.');
        return;
      }
      userPausedRef.current = false;
      pendingPlayRef.current = true;
      if (spotifyControllerRef.current && spotifyReadyRef.current && loadedSpotifyUriRef.current === nextUri) {
        pendingPlayRef.current = false;
        try {
          if (sameStation && hasStartedCurrentUriRef.current) {
            spotifyControllerRef.current.resume();
          } else if (!isShuffled && spotifyControllerRef.current.playFromStart) {
            embedTrackerRef.current = { lastPos: 0, peakPos: 0, lastDur: 0, lastPlaying: false, lastAdvanceAt: 0 };
            playlistTrackIndexRef.current = 0;
            setPlaylistTrackIndex(0);
            spotifyControllerRef.current.playFromStart();
          } else {
            spotifyControllerRef.current.play();
          }
        } catch {
          // Handled by hint timer
        }
      } else {
        schedulePlayHintIfBlocked();
      }
    }
  };

  const handleTogglePlaySpin = () => {
    playMechanicalClick(soundEnabled);
    setDeckPlayHint(null);

    if (!activeStation) {
      setDeckPlayHint('Paste a Spotify link or pick one of your playlists first.');
      linkInputRef.current?.focus();
      return;
    }

    if (activeStation.service === 'applemusic') {
      setShowDeckBridge(true);
      setDeckPlayHint('Use the Apple Music player below to start or pause playback.');
      return;
    }

    if (spotifyFallbackMode) {
      setShowDeckBridge(true);
      setDeckPlayHint('Press Play inside the Spotify player below to start playback.');
      return;
    }

    if (isSpotifyPlaying) {
      userPausedRef.current = true;
      pendingPlayRef.current = false;
      try {
        spotifyControllerRef.current?.pause();
      } catch {
        // Ignore
      }
      setIsSpotifyPlaying(false);
    } else {
      userPausedRef.current = false;

      // On first play of a playlist: start from a shuffled track if Shuffle is ON,
      // otherwise start cleanly from the first song via playFromStart().
      if (!hasStartedCurrentUriRef.current) {
        if (isShuffled && shuffledTracks.length > 0 && loadedSpotifyUriRef.current === activeSpotifyUri) {
          loadAndPlayTrack(shuffledTracks[0]);
          return;
        }
        embedTrackerRef.current = { lastPos: 0, peakPos: 0, lastDur: 0, lastPlaying: false, lastAdvanceAt: 0 };
        playlistTrackIndexRef.current = 0;
        setPlaylistTrackIndex(0);
        if (spotifyControllerRef.current && spotifyReadyRef.current) {
          pendingPlayRef.current = false;
          try {
            if (!isShuffled && spotifyControllerRef.current.playFromStart) {
              spotifyControllerRef.current.playFromStart();
            } else {
              spotifyControllerRef.current.play();
            }
          } catch {
            // Handled by hint timer
          }
        } else {
          pendingPlayRef.current = true;
          schedulePlayHintIfBlocked();
        }
        return;
      }

      if (spotifyControllerRef.current && spotifyReadyRef.current) {
        pendingPlayRef.current = false;
        try {
          spotifyControllerRef.current.resume();
        } catch {
          // Handled by hint timer
        }
      } else {
        pendingPlayRef.current = true;
        schedulePlayHintIfBlocked();
      }
    }
  };

  const handleStepStation = (direction: -1 | 1) => {
    if (!activeStation || availableDeckStations.length === 0) return;
    const idx = availableDeckStations.findIndex((s) => s.id === activeStation.id);
    const safeIdx = idx === -1 ? 0 : idx;
    const nextIdx = (safeIdx + direction + availableDeckStations.length) % availableDeckStations.length;
    handleSelectStation(availableDeckStations[nextIdx], true);
  };

  const handleStepTrack = useCallback(
    (direction: -1 | 1) => {
      const queue = orderedPlaylistTracks;
      if (queue.length === 0) {
        handleStepStation(direction);
        return;
      }
      const activeUri =
        playingTrackUri ||
        (hasStartedCurrentUriRef.current ? playlistTracksRef.current[playlistTrackIndexRef.current]?.uri : undefined);
      const currentIndex = activeUri
        ? queue.findIndex((t) => t.uri === activeUri)
        : -1;
      const baseIndex = currentIndex === -1 ? (direction === 1 ? -1 : 0) : currentIndex;
      const nextIndex = (baseIndex + direction + queue.length) % queue.length;
      loadAndPlayTrack(queue[nextIndex]);
    },
    [orderedPlaylistTracks, playingTrackUri, loadAndPlayTrack]
  );

  trackEndCallbackRef.current = () => {
    handleStepTrack(1);
  };

  const handleToggleShuffle = useCallback(() => {
    playMechanicalClick(soundEnabled);
    setIsShuffled((prev) => {
      const next = !prev;
      if (next && playlistTracks.length > 0) {
        const nextQueue = buildShuffledTracks(playlistTracks, playingTrackUri);
        setShuffledTracks(nextQueue);
        // If nothing is started yet, immediately start a random track from the shuffled queue
        if (!isSpotifyPlaying && !playingTrackUri && nextQueue[0]) {
          window.setTimeout(() => loadAndPlayTrack(nextQueue[0]), 0);
        }
      } else {
        setShuffledTracks(playlistTracks);
        // When Shuffle is turned off and not actively playing a track, restore the playlist view in the Spotify Deck
        if (!isSpotifyPlaying && activeSpotifyUri && spotifyControllerRef.current && loadedSpotifyUriRef.current !== activeSpotifyUri) {
          loadedSpotifyUriRef.current = activeSpotifyUri;
          hasStartedCurrentUriRef.current = false;
          try {
            spotifyControllerRef.current.loadUri(activeSpotifyUri);
          } catch {
            // Ignore
          }
        }
      }

      if (spotifyStatus?.connected) {
        spotifyApi.setShuffle(next).catch(() => {});
      }
      return next;
    });
  }, [
    soundEnabled,
    playlistTracks,
    playingTrackUri,
    isSpotifyPlaying,
    activeSpotifyUri,
    loadAndPlayTrack,
    spotifyStatus?.connected,
  ]);

  const handleLoadCustomLink = useCallback(
    (rawUrl: string): { ok: boolean; error?: string } => {
      const parsed = parseMusicLink(rawUrl);
      if (!parsed) {
        const msg = 'Paste a valid Spotify playlist, album, or track link.';
        setLinkError(msg);
        return { ok: false, error: msg };
      }

      playMechanicalClick(soundEnabled);
      setLinkError(null);
      setDeckPlayHint(null);
      const cachedMeta = coverCache[parsed.externalUrl];
      const station = buildCustomStationFromLink(parsed, cachedMeta?.title);
      if (cachedMeta?.coverUrl) {
        station.coverUrl = cachedMeta.coverUrl;
      }

      setCustomStation(station);
      setPlayingTrackUri(null);
      setActiveStationId(station.id);
      setShowDeckBridge(true);
      setLinkInput('');

      if (station.externalUrl) {
        fetchCoverForUrl(station.externalUrl);
      }

      if (station.service === 'spotify' && !spotifyFallbackMode) {
        userPausedRef.current = false;
        pendingPlayRef.current = true;
        if (spotifyControllerRef.current && station.spotifyUri) {
          if (loadedSpotifyUriRef.current === station.spotifyUri && spotifyReadyRef.current) {
            pendingPlayRef.current = false;
            try {
              spotifyControllerRef.current.play();
            } catch {
              // Handled by hint timer
            }
          } else {
            schedulePlayHintIfBlocked();
          }
        }
      }

      return { ok: true };
    },
    [soundEnabled, coverCache, fetchCoverForUrl, spotifyFallbackMode, schedulePlayHintIfBlocked]
  );

  const handleClearStation = () => {
    playMechanicalClick(soundEnabled);
    try {
      spotifyControllerRef.current?.pause();
    } catch {
      // Ignore
    }
    pendingPlayRef.current = false;
    userPausedRef.current = false;
    hasStartedCurrentUriRef.current = false;
    setIsSpotifyPlaying(false);
    setPlayingTrackUri(null);
    setPlaylistTracks([]);
    setShuffledTracks([]);
    setDeckPlayHint(null);
    setLinkError(null);
    if (activeStation?.id === customStation?.id) {
      setCustomStation(null);
      setActiveStationId(connectedActiveStation?.id || '');
    } else if (activeStation?.id === connectedActiveStation?.id) {
      setConnectedActiveStation(null);
      setActiveStationId(customStation?.id || '');
    } else {
      setCustomStation(null);
      setConnectedActiveStation(null);
      setActiveStationId('');
    }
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
      if (activeStationId === connectedActiveStation?.id) {
        setActiveStationId(customStation?.id || '');
      }
      await refreshSpotifyData();
      setSpotifyMessage({ type: 'info', text: 'Spotify account disconnected.' });
    }
  };

  const handleSelectConnectedPlaylist = (pl: SpotifyPlaylistItem) => {
    const trackLabel =
      typeof pl.trackCount === 'number'
        ? `${pl.trackCount} ${pl.trackCount === 1 ? 'TRACK' : 'TRACKS'}`
        : 'PLAYLIST';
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
      tag: trackLabel,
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
    toggleShuffle: handleToggleShuffle,
    playTrack: loadAndPlayTrack,
    stepTrack: handleStepTrack,
    loadLink: handleLoadCustomLink,
  });
  latestDeckActionsRef.current = {
    togglePlay: handleTogglePlaySpin,
    selectStation: selectStationById,
    stepStation: handleStepStation,
    toggleShowVinyl: handleToggleShowVinyl,
    toggleShuffle: handleToggleShuffle,
    playTrack: loadAndPlayTrack,
    stepTrack: handleStepTrack,
    loadLink: handleLoadCustomLink,
  };

  useEffect(() => {
    if (!deckRef) return;
    deckRef.current = {
      togglePlay: () => latestDeckActionsRef.current.togglePlay(),
      selectStation: (id: string) => latestDeckActionsRef.current.selectStation(id),
      stepStation: (dir: -1 | 1) => latestDeckActionsRef.current.stepStation(dir),
      toggleShowVinyl: () => latestDeckActionsRef.current.toggleShowVinyl?.(),
      toggleShuffle: () => latestDeckActionsRef.current.toggleShuffle?.(),
      playTrack: (track: PlaylistTrackItem) => latestDeckActionsRef.current.playTrack?.(track),
      stepTrack: (dir: -1 | 1) => latestDeckActionsRef.current.stepTrack?.(dir),
      loadLink: (rawUrl: string) =>
        latestDeckActionsRef.current.loadLink?.(rawUrl) || { ok: false, error: 'Deck unavailable.' },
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
      currentTrack,
      playlistTracks: orderedPlaylistTracks,
      isLoadingTracks,
      isShuffled,
    });
  }, [
    activeStation,
    availableDeckStations,
    isSpotifyPlaying,
    activeCoverSrc,
    showVinyl,
    currentTrack,
    orderedPlaylistTracks,
    isLoadingTracks,
    isShuffled,
    onDeckSnapshotChange,
  ]);

  return (
    <div className="w-full space-y-4">
      {/* ===================================================================== */}
      {/* 1. SPOTIFY FOCUS DECK (Lofi Girl & Deep Focus)                        */}
      {/* ===================================================================== */}
      <section className="bg-[#FAF8F5] border-2 border-[#2D3142] rounded-xl p-3 sm:p-4 pixel-shadow">
        {/* Top Deck Header */}
        <div className="border-b-2 border-[#2D3142] pb-2 mb-3 space-y-2 sm:space-y-0 sm:flex sm:flex-wrap sm:items-center sm:justify-between sm:gap-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Radio className="w-4 h-4 text-[#2D3142] shrink-0" />
              <h2 className="font-mono text-xs sm:text-sm font-bold text-[#2D3142] truncate">
                Spotify Focus Deck
              </h2>
            </div>

            <button
              type="button"
              id="toggle-vinyl-view-btn"
              onClick={handleToggleShowVinyl}
              aria-pressed={showVinyl}
              title={showVinyl ? 'Hide vinyl turntable' : 'Show vinyl turntable'}
              className={`sm:hidden pixel-btn min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1 border-2 border-[#2D3142] rounded-lg font-mono text-[11px] font-bold transition-colors shrink-0 ${
                showVinyl
                  ? 'bg-[#CADBFB] text-[#2D3142]'
                  : 'bg-[#F2EFE9] text-[#2D3142]/75 hover:bg-[#FAF8F5]'
              }`}
            >
              <Disc3 className="w-3.5 h-3.5 shrink-0" />
              <span>{showVinyl ? 'Vinyl: On' : 'Vinyl: Off'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 text-xs font-mono text-[#2D3142]/75">
            <button
              type="button"
              onClick={handleToggleShowVinyl}
              aria-pressed={showVinyl}
              title={showVinyl ? 'Hide vinyl turntable' : 'Show vinyl turntable'}
              className={`hidden sm:inline-flex pixel-btn items-center gap-1.5 px-2 py-0.5 border-2 border-[#2D3142] rounded-lg font-mono text-[11px] font-bold transition-colors ${
                showVinyl
                  ? 'bg-[#CADBFB] text-[#2D3142]'
                  : 'bg-[#F2EFE9] text-[#2D3142]/75 hover:bg-[#FAF8F5]'
              }`}
            >
              <Disc3 className="w-3 h-3" />
              <span>{showVinyl ? 'Vinyl: On' : 'Vinyl: Off'}</span>
            </button>

            <span className="text-[11px]">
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
                  className="pixel-btn min-h-[36px] sm:min-h-0 inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#7FB685] hover:bg-[#A3CFAB] border border-[#2D3142] rounded-md font-mono text-[11px] font-bold text-[#2D3142] whitespace-nowrap"
                >
                  <Link2 className="w-3 h-3 shrink-0" />
                  <span>Connect Spotify</span>
                </button>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-[#EBF3EC] border border-[#2D3142] rounded-md font-mono text-[11px] font-bold text-[#35693F] max-w-[140px]">
                  <CheckCircle2 className="w-3 h-3 shrink-0" />
                  <span className="truncate">{spotifyStatus.profile?.displayName}</span>
                </span>
              )}

              {activeStation?.externalUrl && (
                <a
                  href={activeStation.externalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-1 text-[11px] font-bold text-[#2D3142] underline hover:text-[#35693F] whitespace-nowrap"
                >
                  <span>Open Spotify</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          </div>
        </div>

        {/* Deck Chassis Grid (Optional Compact Vinyl Turntable + Controls) */}
        <div
          className={
            showVinyl
              ? 'grid grid-cols-1 md:grid-cols-[204px_1fr] gap-4 items-center'
              : 'grid grid-cols-1 gap-3'
          }
        >
          {showVinyl && (
            /* Interactive Compact Vinyl Platter & Tonearm */
            <div className="relative w-44 h-44 sm:w-48 sm:h-48 mx-auto bg-[#F2EFE9] border-2 border-[#2D3142] rounded-2xl pixel-inset flex items-center justify-center p-2.5 select-none">
              <span className="absolute top-2 left-2 w-1.5 h-1.5 rounded-full bg-[#2D3142]/25 border border-[#2D3142]/45" />
              <span className="absolute top-2 right-2 w-1.5 h-1.5 rounded-full bg-[#2D3142]/25 border border-[#2D3142]/45" />
              <span className="absolute bottom-2 left-2 w-1.5 h-1.5 rounded-full bg-[#2D3142]/25 border border-[#2D3142]/45" />
              <span className="absolute bottom-2 right-2 w-1.5 h-1.5 rounded-full bg-[#2D3142]/25 border border-[#2D3142]/45" />

              {/* Circular Platter Mat */}
              <div className="relative w-[150px] h-[150px] sm:w-[162px] sm:h-[162px] rounded-full bg-[#DFD9CC] border border-[#2D3142]/35 flex items-center justify-center shadow-inner">
                <button
                  type="button"
                  id="vinyl-disc-toggle-btn"
                  onClick={handleTogglePlaySpin}
                  aria-label={isSpotifyPlaying ? 'Pause vinyl record' : 'Spin vinyl record'}
                  className="relative w-[138px] h-[138px] sm:w-[148px] sm:h-[148px] rounded-full border-2 border-[#2D3142] overflow-hidden flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2D3142] shrink-0 shadow-[0_4px_12px_rgba(45,49,66,0.2)]"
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
                      alt={activeStation ? `${activeStation.name} album cover` : 'Vinyl platter'}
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
                      <span className="w-6 h-6 rounded-full bg-[#2D3142]/75 flex items-center justify-center shadow-sm">
                        <span className="w-4 h-4 rounded-full bg-[#FAF8F5] border border-[#2D3142] flex items-center justify-center">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#2D3142]" />
                        </span>
                      </span>
                    </span>
                  </span>
                </button>
              </div>

              {/* Interactive Mechanical Tonearm */}
              <button
                type="button"
                onClick={handleTogglePlaySpin}
                title={isSpotifyPlaying ? 'Lift tonearm to pause' : 'Drop tonearm onto vinyl'}
                aria-label="Toggle tonearm"
                className="absolute top-1 right-1 z-20 min-w-[40px] min-h-[40px] p-1 flex flex-col items-end cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2D3142] rounded-full"
              >
                <div className="w-6 h-6 rounded-full bg-[#FAF8F5] border-2 border-[#2D3142] shadow-sm flex items-center justify-center">
                  <div className="w-2.5 h-2.5 rounded-full bg-[#2D3142]" />
                </div>
                <div
                  className="origin-top-right transition-transform duration-300 ease-out pointer-events-none"
                  style={{
                    transform: isSpotifyPlaying ? 'rotate(24deg)' : 'rotate(-6deg)',
                    marginTop: '-9px',
                    marginRight: '9px',
                  }}
                >
                  <div className="w-1 h-16 sm:h-18 rounded-full bg-[#FAF8F5] border border-[#2D3142] mx-auto shadow-xs" />
                  <div className="w-3 h-4 rounded-sm bg-[#2D3142] mx-auto -mt-0.5 flex items-end justify-center pb-0.5">
                    <div className="w-1 h-1 rounded-full bg-[#F4A261]" />
                  </div>
                </div>
              </button>

              <div className="absolute bottom-2 left-2.5 font-mono text-[9px] font-bold text-[#2D3142]/75 tabular-nums">
                {isSpotifyPlaying ? '33⅓ RPM' : activeStation ? 'STOP' : 'READY'}
              </div>
            </div>
          )}

            {/* Right: Loaded Station / Link Input / Transport Bar & Player */}
            <div className="min-w-0 flex flex-col justify-between space-y-2.5">
              {/* Active Track / Playlist Header (or clean Ready state) */}
              <div className="flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div
                    className={`${
                      showVinyl ? 'hidden sm:block' : 'block'
                    } w-11 h-11 sm:w-12 sm:h-12 rounded-lg border-2 border-[#2D3142] overflow-hidden shrink-0 pixel-shadow-sm bg-[#F2EFE9]`}
                  >
                    <img
                      src={activeCoverSrc}
                      alt={activeStation?.name || 'Focus Deck cover'}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>

                  <div className="min-w-0 flex-1">
                    {activeStation ? (
                      <>
                        <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-[#2D3142]/75 mb-0.5">
                          <span className="font-bold text-[#2D3142]">
                            {activeStation.service === 'applemusic' ? 'Apple Music' : 'Spotify'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{activeStation.entityType || 'Playlist'}</span>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">{activeStation.curator}</span>
                          {activeStation.tag && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="px-1.5 py-0.2 bg-[#EBF3EC] border border-[#2D3142]/40 rounded-xs text-[10px] font-bold text-[#35693F] lowercase">
                                {activeStation.tag}
                              </span>
                            </>
                          )}
                        </div>
                        <h3 className="font-mono text-sm sm:text-base font-bold text-[#2D3142] leading-snug truncate">
                          {activeStation.name}
                        </h3>
                      </>
                    ) : (
                      <>
                        <div className="font-mono text-[11px] font-bold text-[#2D3142]/70 uppercase tracking-wide">
                          No Link Loaded
                        </div>
                        <h3 className="font-mono text-sm font-bold text-[#2D3142] leading-snug">
                          Paste a Spotify link or choose a playlist
                        </h3>
                      </>
                    )}
                  </div>
                </div>

                {activeStation && (
                  <button
                    type="button"
                    id="deck-clear-station-btn"
                    onClick={handleClearStation}
                    title="Unload current link or playlist"
                    aria-label="Unload current link or playlist"
                    className="pixel-btn min-h-[32px] px-2 py-1 bg-[#F2EFE9] hover:bg-[#ffdad6] border border-[#2D3142] rounded-md font-mono text-[11px] font-bold text-[#2D3142] inline-flex items-center gap-1 shrink-0"
                  >
                    <X className="w-3 h-3" />
                    <span className="hidden xs:inline">Clear</span>
                  </button>
                )}
              </div>

              {/* Currently Playing Song Strip (shown only when a playlist/track is loaded) */}
              {activeStation && (
                <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-[#EBF3EC] border border-[#2D3142] rounded-lg">
                  <div className="flex items-center gap-2 min-w-0">
                    <Music
                      className={`w-3.5 h-3.5 shrink-0 text-[#35693F] ${
                        isSpotifyPlaying ? 'animate-pulse' : ''
                      }`}
                    />
                    <div className="min-w-0">
                      <span className="font-mono text-[10px] font-bold text-[#35693F] uppercase mr-1.5">
                        {currentTrack
                          ? isSpotifyPlaying
                            ? 'Now Playing'
                            : 'Track Ready'
                          : isSpotifyPlaying
                          ? 'Playing'
                          : 'Up Next'}
                      </span>
                      <span className="font-mono text-xs font-bold text-[#2D3142] truncate inline-block align-bottom max-w-full">
                        {currentTrack
                          ? `${currentTrack.name} — ${currentTrack.artist}`
                          : orderedPlaylistTracks[0]
                          ? `${orderedPlaylistTracks[0].name} — ${orderedPlaylistTracks[0].artist}`
                          : activeStation.name}
                      </span>
                    </div>
                  </div>
                  {isShuffled && (
                    <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 bg-[#FAF8F5] border border-[#2D3142] rounded-xs text-[#2D3142] shrink-0">
                      Shuffle
                    </span>
                  )}
                </div>
              )}

              {/* Clean Custom Link Input (Replaces Lofi Girl / Deep Focus preset clutter) */}
              <form
                id="deck-custom-link-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  handleLoadCustomLink(linkInput);
                }}
                className="space-y-1"
              >
                <div className="flex items-center gap-1.5">
                  <div className="relative flex-1 min-w-0">
                    <Link2 className="w-3.5 h-3.5 text-[#2D3142]/55 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      ref={linkInputRef}
                      type="text"
                      id="deck-custom-link-input"
                      value={linkInput}
                      onChange={(e) => {
                        setLinkInput(e.target.value);
                        if (linkError) setLinkError(null);
                      }}
                      placeholder="Paste Spotify playlist, album, or track link..."
                      aria-label="Paste Spotify or Apple Music link"
                      className="w-full min-h-[38px] pl-8 pr-2.5 py-1.5 bg-[#FAF8F5] border-2 border-[#2D3142] rounded-lg font-mono text-xs text-[#2D3142] placeholder:text-[#2D3142]/45 focus:outline-none focus:bg-white"
                    />
                  </div>
                  <button
                    type="submit"
                    id="deck-custom-link-btn"
                    className="pixel-btn min-h-[38px] px-3 py-1.5 bg-[#CADBFB] hover:bg-[#B4C5E4] border-2 border-[#2D3142] rounded-lg font-mono text-xs font-bold text-[#2D3142] whitespace-nowrap shrink-0"
                  >
                    Load
                  </button>
                </div>
                {linkError && (
                  <p className="font-mono text-[11px] text-[#BA1A1A] font-bold">{linkError}</p>
                )}
              </form>

              {/* Tactile Transport Bar */}
              <div className="flex flex-wrap items-center gap-2">
                {activeStation && activeStation.service === 'spotify' && (
                  <>
                    <button
                      type="button"
                      id="vinyl-prev-btn"
                      onClick={() => handleStepTrack(-1)}
                      title="Previous track"
                      aria-label="Previous track"
                      className="pixel-btn min-h-[38px] min-w-[38px] px-2.5 bg-[#F2EFE9] hover:bg-[#FAF8F5] border-2 border-[#2D3142] rounded-lg flex items-center justify-center text-[#2D3142]"
                    >
                      <SkipBack className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      id="vinyl-play-pause-btn"
                      onClick={handleTogglePlaySpin}
                      className={`pixel-btn flex-1 sm:flex-initial min-h-[38px] px-3.5 py-1.5 border-2 border-[#2D3142] rounded-lg font-mono text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap ${
                        isSpotifyPlaying
                          ? 'bg-[#F4A261] text-[#2D3142] pixel-shadow-sm'
                          : 'bg-[#7FB685] hover:bg-[#A3CFAB] text-[#2D3142] pixel-shadow-sm'
                      }`}
                    >
                      {isSpotifyPlaying ? (
                        <>
                          <Pause className="w-3.5 h-3.5 shrink-0" />
                          <span>{showVinyl ? 'Pause Vinyl' : 'Pause'}</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5 fill-current shrink-0" />
                          <span>{showVinyl ? 'Spin Record' : 'Play Track'}</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      id="vinyl-next-btn"
                      onClick={() => handleStepTrack(1)}
                      title="Next track"
                      aria-label="Next track"
                      className="pixel-btn min-h-[38px] min-w-[38px] px-2.5 bg-[#F2EFE9] hover:bg-[#FAF8F5] border-2 border-[#2D3142] rounded-lg flex items-center justify-center text-[#2D3142]"
                    >
                      <SkipForward className="w-4 h-4" />
                    </button>

                    {orderedPlaylistTracks.length > 1 && (
                      <button
                        type="button"
                        id="deck-shuffle-btn"
                        onClick={handleToggleShuffle}
                        aria-pressed={isShuffled}
                        title={isShuffled ? 'Shuffle On (click to turn off)' : 'Shuffle playlist'}
                        className={`pixel-btn min-h-[38px] px-2.5 py-1.5 border-2 border-[#2D3142] rounded-lg font-mono text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${
                          isShuffled
                            ? 'bg-[#F8C390] text-[#2D3142] pixel-shadow-sm'
                            : 'bg-[#F2EFE9] hover:bg-[#FAF8F5] text-[#2D3142]'
                        }`}
                      >
                        <Shuffle className="w-3.5 h-3.5 shrink-0" />
                        <span>{isShuffled ? 'Shuffled' : 'Shuffle'}</span>
                      </button>
                    )}
                  </>
                )}

                <button
                  type="button"
                  id="open-study-room-btn"
                  onClick={() => {
                    playMechanicalClick(soundEnabled);
                    setIsStudyRoomOpen(true);
                  }}
                  title={`Open interactive full-screen Pixel Study Room (${activeRoomThemeInfo.name})`}
                  className="pixel-btn min-h-[38px] px-3 py-1.5 bg-[#CADBFB] hover:bg-[#B4C5E4] border-2 border-[#2D3142] rounded-lg font-mono text-xs font-bold text-[#2D3142] pixel-shadow-sm inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span>Study Room</span>
                </button>
              </div>

              {deckPlayHint && !activeStation && (
                <div className="px-2.5 py-1.5 bg-[#FFF7ED] border border-[#F4A261] rounded-md font-sans text-xs text-[#2D3142]">
                  {deckPlayHint}
                </div>
              )}

              {/* Streaming Audio Deck (mounted whenever a link or Spotify playlist is loaded) */}
              {activeStation && (
                <div className="bg-[#F2EFE9] border-2 border-[#2D3142] rounded-lg p-2 pixel-inset-soft">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="font-mono text-[10px] font-bold text-[#2D3142] truncate">
                      {activeStation.service === 'applemusic'
                        ? 'Apple Music Player · Plays across tabs'
                        : 'Spotify Deck · Plays across tabs'}
                    </span>
                    <button
                      type="button"
                      id="toggle-stream-bridge-btn"
                      onClick={() => {
                        playMechanicalClick(soundEnabled);
                        setShowDeckBridge((prev) => !prev);
                      }}
                      className="px-1.5 font-mono text-[10px] font-bold text-[#2D3142] hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      <span>{showDeckBridge ? 'Minimize' : 'Show Deck'}</span>
                      {showDeckBridge ? (
                        <ChevronUp className="w-3 h-3" />
                      ) : (
                        <ChevronDown className="w-3 h-3" />
                      )}
                    </button>
                  </div>

                  {deckPlayHint && (
                    <div className="mb-1.5 px-2 py-1 bg-[#FFF7ED] border border-[#F4A261] rounded-xs font-sans text-[11px] text-[#2D3142]">
                      {deckPlayHint}
                    </div>
                  )}

                  <div
                    className={
                      showDeckBridge
                        ? 'w-full overflow-hidden rounded-md border border-[#2D3142] bg-[#FAF8F5]'
                        : 'fixed -left-[9999px] top-0 w-[400px] h-[80px] pointer-events-none'
                    }
                  >
                    {activeStation.service === 'applemusic' ? (
                      <iframe
                        key={activeStation.embedSrc}
                        src={activeStation.embedSrc}
                        width="100%"
                        height={152}
                        frameBorder="0"
                        sandbox="allow-forms allow-popups allow-same-origin allow-scripts allow-storage-access-by-user-activation allow-top-navigation-by-user-activation"
                        allow="autoplay *; encrypted-media *; fullscreen *; clipboard-write"
                        title={`${activeStation.name} Apple Music player`}
                        className="w-full block"
                      />
                    ) : (
                      <>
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
                      </>
                    )}
                  </div>
                </div>
              )}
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
                  No playlists found on this Spotify account yet. Paste any Spotify link into the deck above to listen!
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-60 overflow-y-auto pr-1">
                  {spotifyPlaylists.map((pl) => {
                    const isLoaded = activeStation?.id === `sp-user-${pl.id}`;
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
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-xs font-bold text-[#2D3142] truncate">
                              {pl.name}
                            </span>
                            {typeof pl.trackCount === 'number' && (
                              <span className="font-mono text-[10px] font-bold px-1.5 py-0.2 bg-[#FAF8F5] border border-[#2D3142]/40 rounded-xs text-[#2D3142] shrink-0">
                                {pl.trackCount} {pl.trackCount === 1 ? 'track' : 'tracks'}
                              </span>
                            )}
                          </div>
                          <div className="font-mono text-[10px] text-[#2D3142]/70 truncate mt-0.5">
                            {typeof pl.trackCount === 'number'
                              ? `${pl.trackCount} ${pl.trackCount === 1 ? 'track' : 'tracks'}`
                              : 'Playlist'}{' '}
                            · {pl.ownerName}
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
        roomTheme={roomTheme}
        onChangeRoomTheme={onChangeRoomTheme}
        activeStation={activeStation}
        stations={availableDeckStations}
        isMusicPlaying={isSpotifyPlaying}
        onToggleMusic={handleTogglePlaySpin}
        onSelectStation={selectStationById}
        onStepStation={handleStepStation}
        coverUrl={activeCoverSrc}
        showVinyl={showVinyl}
        onToggleVinyl={handleToggleShowVinyl}
        currentTrack={currentTrack}
        playlistTracks={orderedPlaylistTracks}
        isLoadingTracks={isLoadingTracks}
        isShuffled={isShuffled}
        onToggleShuffle={handleToggleShuffle}
        onPlayTrack={loadAndPlayTrack}
        onStepTrack={handleStepTrack}
        onLoadLink={handleLoadCustomLink}
      />
    </div>
  );
};
