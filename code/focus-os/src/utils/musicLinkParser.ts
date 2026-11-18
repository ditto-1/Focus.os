import { MusicStation } from '../types';

export interface ParsedMusicLink {
  service: 'spotify' | 'applemusic';
  serviceLabel: string;
  entityType: string;
  title: string;
  embedSrc: string;
  externalUrl: string;
  spotifyUri?: string;
}

const SPOTIFY_ENTITY_LABELS: Record<string, string> = {
  playlist: 'Playlist',
  album: 'Album',
  track: 'Track',
  artist: 'Artist',
  episode: 'Episode',
  show: 'Podcast',
};

const APPLE_ENTITY_LABELS: Record<string, string> = {
  playlist: 'Playlist',
  album: 'Album',
  station: 'Radio Station',
  song: 'Song',
  artist: 'Artist',
  'music-video': 'Music Video',
};

function formatSlugTitle(slug: string): string {
  return decodeURIComponent(slug)
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

/**
 * Automatically detects whether a pasted URL or URI belongs to Spotify or Apple Music
 * and normalizes it into embed + external URLs with a clean readable title.
 */
export function parseMusicLink(rawInput: string): ParsedMusicLink | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  // Support spotify:playlist:<id> URI syntax
  const spotifyUriMatch = trimmed.match(/^spotify:(playlist|album|track|artist|episode|show):([a-zA-Z0-9]+)$/i);
  if (spotifyUriMatch) {
    const type = spotifyUriMatch[1].toLowerCase();
    const id = spotifyUriMatch[2];
    const entityType = SPOTIFY_ENTITY_LABELS[type] || 'Stream';
    return {
      service: 'spotify',
      serviceLabel: 'Spotify',
      entityType,
      title: `Spotify ${entityType}`,
      embedSrc: `https://open.spotify.com/embed/${type}/${id}?utm_source=generator&theme=0`,
      externalUrl: `https://open.spotify.com/${type}/${id}`,
      spotifyUri: `spotify:${type}:${id}`,
    };
  }

  let parsedUrl: URL;
  try {
    const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    parsedUrl = new URL(withProtocol);
  } catch {
    return null;
  }

  const host = parsedUrl.hostname.toLowerCase();
  const segments = parsedUrl.pathname.split('/').filter(Boolean);

  // 1. Spotify detection
  if (host === 'open.spotify.com' || host.endsWith('.spotify.com')) {
    const cleanedSegments = segments.filter(
      (seg) => seg.toLowerCase() !== 'embed' && !/^intl-[a-z-]+$/i.test(seg)
    );
    if (cleanedSegments.length >= 2) {
      const rawType = cleanedSegments[0].toLowerCase();
      const id = cleanedSegments[1];
      if (SPOTIFY_ENTITY_LABELS[rawType] && id) {
        const entityType = SPOTIFY_ENTITY_LABELS[rawType];
        return {
          service: 'spotify',
          serviceLabel: 'Spotify',
          entityType,
          title: `Spotify ${entityType}`,
          embedSrc: `https://open.spotify.com/embed/${rawType}/${id}?utm_source=generator&theme=0`,
          externalUrl: `https://open.spotify.com/${rawType}/${id}`,
          spotifyUri: `spotify:${rawType}:${id}`,
        };
      }
    }
    return null;
  }

  // 2. Apple Music detection
  if (host === 'music.apple.com' || host === 'embed.music.apple.com') {
    if (segments.length < 2) return null;

    const hasStorefront = /^[a-z]{2}$/i.test(segments[0]);
    const pathAfterStore = hasStorefront ? segments.slice(1) : segments;
    const rawType = (pathAfterStore[0] || '').toLowerCase();

    if (!APPLE_ENTITY_LABELS[rawType]) {
      const cleanPath = parsedUrl.pathname + parsedUrl.search;
      return {
        service: 'applemusic',
        serviceLabel: 'Apple Music',
        entityType: 'Mix',
        title: 'Apple Music Mix',
        embedSrc: `https://embed.music.apple.com${cleanPath}`,
        externalUrl: `https://music.apple.com${cleanPath}`,
      };
    }

    const entityType = APPLE_ENTITY_LABELS[rawType];
    const slugCandidate = pathAfterStore.length >= 3 ? pathAfterStore[1] : '';
    const readableSlug =
      slugCandidate && !/^(pl\.|ra\.|id)?[0-9a-z.-]{16,}$/i.test(slugCandidate)
        ? formatSlugTitle(slugCandidate)
        : '';

    const cleanPath = parsedUrl.pathname + parsedUrl.search;
    return {
      service: 'applemusic',
      serviceLabel: 'Apple Music',
      entityType,
      title: readableSlug || `Apple Music ${entityType}`,
      embedSrc: `https://embed.music.apple.com${cleanPath}`,
      externalUrl: `https://music.apple.com${cleanPath}`,
    };
  }

  return null;
}

export function extractSpotifyUri(station: MusicStation): string | null {
  if (station.service !== 'spotify') return null;
  if (station.spotifyUri) return station.spotifyUri;
  const candidate = station.externalUrl || station.embedSrc;
  if (!candidate) return null;
  const parsed = parseMusicLink(candidate);
  return parsed?.spotifyUri || null;
}

export function buildCustomStationFromLink(parsed: ParsedMusicLink, customTitle?: string): MusicStation {
  return {
    id: `custom-${parsed.service}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: customTitle?.trim() || parsed.title,
    service: parsed.service,
    type: 'embed',
    embedSrc: parsed.embedSrc,
    externalUrl: parsed.externalUrl,
    spotifyUri: parsed.spotifyUri,
    entityType: parsed.entityType,
    isCustom: true,
    curator: parsed.serviceLabel,
    tag: `${parsed.serviceLabel.toUpperCase()} · ${parsed.entityType.toUpperCase()}`,
  };
}
