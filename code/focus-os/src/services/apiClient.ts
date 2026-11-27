import { signInWithPopup, signOut } from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase';
import {
  AuthUser,
  TaskItem,
  RoutineItem,
  PetState,
  DayActivity,
  MilestoneDeadline,
  PlaylistTrackItem,
  StudyRoomThemeId,
} from '../types';

const LEGACY_TOKEN_KEY = 'cozy_pixel_auth_token';
const USER_KEY = 'cozy_pixel_current_user';

// Auth tokens (Firebase ID tokens or opaque DB session tokens) stay strictly in memory (never localStorage).
let inMemoryToken: string | null = null;

try {
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.removeItem(LEGACY_TOKEN_KEY);
  }
} catch {
  // Ignore storage access errors
}

export function getStoredToken(): string | null {
  return inMemoryToken;
}

export function setStoredToken(token: string | null): void {
  inMemoryToken = token || null;
}

export function getStoredUser(): AuthUser | null {
  try {
    const data = localStorage.getItem(USER_KEY);
    if (!data) return null;
    return JSON.parse(data);
  } catch {
    return null;
  }
}

export function setStoredUser(user: AuthUser | null): void {
  try {
    if (user) {
      localStorage.setItem(USER_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(USER_KEY);
    }
  } catch {
    // Ignore storage access errors
  }
}

async function resolveAuthToken(): Promise<string | null> {
  if (auth.currentUser) {
    try {
      const fresh = await auth.currentUser.getIdToken();
      inMemoryToken = fresh;
      return fresh;
    } catch {
      return inMemoryToken;
    }
  }
  return inMemoryToken;
}

async function getAuthHeaders(): Promise<HeadersInit> {
  const token = await resolveAuthToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

export interface AuthResponse {
  user: AuthUser;
  token: string;
}

export const authApi = {
  async checkUsername(
    username: string
  ): Promise<{ available: boolean; valid: boolean; error?: string }> {
    try {
      const res = await fetch(
        `/api/auth/check-username?username=${encodeURIComponent(username.trim())}`
      );
      if (!res.ok) {
        return { available: false, valid: false, error: 'Unable to verify username right now.' };
      }
      return await res.json();
    } catch {
      return { available: false, valid: false, error: 'Network error checking username.' };
    }
  },

  async checkEmail(email: string): Promise<{
    available: boolean;
    valid: boolean;
    normalizedEmail?: string;
    suggestion?: string;
    dnsVerified?: boolean;
    error?: string;
  }> {
    try {
      const res = await fetch(`/api/auth/check-email?email=${encodeURIComponent(email.trim())}`);
      if (!res.ok) {
        return { available: false, valid: false, error: 'Unable to verify email right now.' };
      }
      return await res.json();
    } catch {
      return { available: false, valid: false, error: 'Network error verifying email.' };
    }
  },

  async register(payload: {
    username: string;
    name: string;
    email: string;
    password: string;
    studyMajor?: string;
    dailyGoalMinutes?: number;
  }): Promise<{
    ok: boolean;
    data?: AuthResponse;
    error?: string;
    fields?: Record<string, string>;
    suggestion?: string;
  }> {
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.user || !data?.token) {
        return {
          ok: false,
          error: data?.error || 'Unable to create your account.',
          fields: data?.fields,
          suggestion: data?.suggestion,
        };
      }
      inMemoryToken = data.token;
      setStoredUser(data.user);
      return {
        ok: true,
        data: {
          user: data.user,
          token: data.token,
        },
      };
    } catch {
      return { ok: false, error: 'Network error creating your account.' };
    }
  },

  async login(
    identifier: string,
    password: string
  ): Promise<{ ok: boolean; data?: AuthResponse; error?: string }> {
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ identifier, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.user || !data?.token) {
        return {
          ok: false,
          error: data?.error || 'Invalid username/email or password.',
        };
      }
      inMemoryToken = data.token;
      setStoredUser(data.user);
      return {
        ok: true,
        data: {
          user: data.user,
          token: data.token,
        },
      };
    } catch {
      return { ok: false, error: 'Network error while signing in.' };
    }
  },

  async signInWithGoogle(profileHints?: {
    studyMajor?: string;
    dailyGoalMinutes?: number;
  }): Promise<{ ok: boolean; data?: AuthResponse; error?: string }> {
    try {
      const credential = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await credential.user.getIdToken();
      inMemoryToken = idToken;

      const meRes = await fetch('/api/auth/me', {
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
      });
      const meData = await meRes.json().catch(() => ({}));
      if (!meRes.ok || !meData?.user) {
        return {
          ok: false,
          error: meData?.error || 'Failed to sync your account with the database.',
        };
      }

      let syncedUser: AuthUser = meData.user;
      const wantsProfilePatch =
        Boolean(profileHints?.studyMajor?.trim()) ||
        (profileHints?.dailyGoalMinutes !== undefined &&
          Number.isFinite(Number(profileHints.dailyGoalMinutes)));

      if (wantsProfilePatch) {
        const patchRes = await fetch('/api/auth/profile', {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            studyMajor: profileHints?.studyMajor?.trim() || undefined,
            dailyGoalMinutes: profileHints?.dailyGoalMinutes,
          }),
        });
        if (patchRes.ok) {
          const patched = await patchRes.json().catch(() => null);
          if (patched?.user) {
            syncedUser = patched.user;
          }
        }
      }

      setStoredUser(syncedUser);
      return {
        ok: true,
        data: {
          user: syncedUser,
          token: idToken,
        },
      };
    } catch (err: any) {
      const code = String(err?.code || '');
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return { ok: false, error: 'Google sign-in popup was closed before completing.' };
      }
      if (code === 'auth/popup-blocked') {
        return {
          ok: false,
          error: 'Sign-in popup was blocked by your browser. Please allow popups and try again.',
        };
      }
      return {
        ok: false,
        error: err?.message || 'Unable to sign in with Google right now.',
      };
    }
  },

  async logout(): Promise<void> {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: await getAuthHeaders(),
      });
    } catch {
      // Ignore network errors during logout
    }
    try {
      await signOut(auth);
    } catch {
      // Ignore Firebase signOut errors
    } finally {
      inMemoryToken = null;
      setStoredUser(null);
    }
  },

  async verifySession(): Promise<{ ok: boolean; user?: AuthUser }> {
    try {
      const res = await fetch('/api/auth/me', {
        headers: await getAuthHeaders(),
      });
      if (!res.ok) {
        inMemoryToken = null;
        setStoredUser(null);
        return { ok: false };
      }
      const data = await res.json();
      if (data.user) {
        setStoredUser(data.user);
        return { ok: true, user: data.user };
      }
      return { ok: false };
    } catch {
      return { ok: false };
    }
  },

  async updateProfile(updates: {
    name?: string;
    studyMajor?: string;
    dailyGoalMinutes?: number;
  }): Promise<{ ok: boolean; user?: AuthUser; error?: string }> {
    try {
      const res = await fetch('/api/auth/profile', {
        method: 'PATCH',
        headers: await getAuthHeaders(),
        body: JSON.stringify(updates),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.user) {
        return { ok: false, error: data?.error || 'Failed to update profile.' };
      }
      setStoredUser(data.user);
      return { ok: true, user: data.user };
    } catch {
      return { ok: false, error: 'Network error updating profile.' };
    }
  },
};

export const dataApi = {
  async fetchTasks(): Promise<TaskItem[] | null> {
    try {
      const res = await fetch('/api/tasks', { headers: await getAuthHeaders() });
      if (!res.ok) return null;
      const data = await res.json();
      return Array.isArray(data.tasks) ? data.tasks : null;
    } catch {
      return null;
    }
  },

  async syncTasks(tasks: TaskItem[]): Promise<boolean> {
    try {
      const res = await fetch('/api/tasks/sync', {
        method: 'POST',
        headers: await getAuthHeaders(),
        body: JSON.stringify({ tasks }),
      });
      return res.ok;
    } catch {
      return false;
    }
  },

  async fetchRoutines(): Promise<RoutineItem[] | null> {
    try {
      const res = await fetch('/api/routines', { headers: await getAuthHeaders() });
      if (!res.ok) return null;
      const data = await res.json();
      return Array.isArray(data.routines) ? data.routines : null;
    } catch {
      return null;
    }
  },

  async syncRoutines(routines: RoutineItem[]): Promise<boolean> {
    try {
      const res = await fetch('/api/routines/sync', {
        method: 'POST',
        headers: await getAuthHeaders(),
        body: JSON.stringify({ routines }),
      });
      return res.ok;
    } catch {
      return false;
    }
  },

  async fetchCompanionState(): Promise<{
    availableMinutes?: number;
    pet?: PetState;
    activityLog?: DayActivity[];
    scratchpad?: string;
    archiveRetention?: 'week' | 'month';
    milestoneDeadlines?: MilestoneDeadline[];
    studyRoomTheme?: StudyRoomThemeId;
  } | null> {
    try {
      const res = await fetch('/api/user/state', { headers: await getAuthHeaders() });
      if (!res.ok) return null;
      const data = await res.json();
      return data.state || null;
    } catch {
      return null;
    }
  },

  async saveCompanionState(state: {
    availableMinutes?: number;
    pet?: PetState;
    activityLog?: DayActivity[];
    scratchpad?: string;
    archiveRetention?: 'week' | 'month';
    milestoneDeadlines?: MilestoneDeadline[];
    studyRoomTheme?: StudyRoomThemeId;
  }): Promise<boolean> {
    try {
      const res = await fetch('/api/user/state', {
        method: 'POST',
        headers: await getAuthHeaders(),
        body: JSON.stringify(state),
      });
      return res.ok;
    } catch {
      return false;
    }
  },
};

export interface SpotifyProfile {
  spotifyUserId: string;
  displayName: string;
  product: string;
  avatarUrl?: string;
}

export interface SpotifyStatusResponse {
  configured: boolean;
  redirectUri: string;
  connected: boolean;
  profile: SpotifyProfile | null;
}

export interface SpotifyPlaylistItem {
  id: string;
  name: string;
  uri: string;
  externalUrl: string;
  embedSrc: string;
  coverUrl?: string;
  trackCount: number | null;
  ownerName: string;
}

export interface SpotifyNowPlayingResponse {
  isPlaying: boolean;
  item: {
    name: string;
    artist: string;
    album: string;
    coverUrl?: string;
    externalUrl?: string;
  } | null;
}

export const spotifyApi = {
  async getStatus(): Promise<SpotifyStatusResponse | null> {
    try {
      const res = await fetch('/api/spotify/status', { headers: await getAuthHeaders() });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  },

  async getAuthUrl(): Promise<{
    ok: boolean;
    url?: string;
    error?: string;
    redirectUri?: string;
    configured?: boolean;
  }> {
    try {
      const res = await fetch('/api/spotify/auth-url', { headers: await getAuthHeaders() });
      const data = await res.json();
      if (!res.ok) {
        return {
          ok: false,
          error: data.error || 'Unable to start Spotify connection.',
          redirectUri: data.redirectUri,
          configured: data.configured,
        };
      }
      return { ok: true, url: data.url, redirectUri: data.redirectUri };
    } catch {
      return { ok: false, error: 'Network error contacting Spotify auth endpoint.' };
    }
  },

  async disconnect(): Promise<boolean> {
    try {
      const res = await fetch('/api/spotify/disconnect', {
        method: 'POST',
        headers: await getAuthHeaders(),
      });
      return res.ok;
    } catch {
      return false;
    }
  },

  async getPlaylists(): Promise<{ ok: boolean; playlists: SpotifyPlaylistItem[]; error?: string }> {
    try {
      const res = await fetch('/api/spotify/playlists', { headers: await getAuthHeaders() });
      const data = await res.json();
      if (!res.ok) {
        return {
          ok: false,
          playlists: [],
          error: data.error || 'Could not load Spotify playlists.',
        };
      }
      return { ok: true, playlists: Array.isArray(data.playlists) ? data.playlists : [] };
    } catch {
      return { ok: false, playlists: [], error: 'Network error loading Spotify playlists.' };
    }
  },

  async getNowPlaying(): Promise<SpotifyNowPlayingResponse> {
    try {
      const res = await fetch('/api/spotify/now-playing', { headers: await getAuthHeaders() });
      if (!res.ok) return { isPlaying: false, item: null };
      return await res.json();
    } catch {
      return { isPlaying: false, item: null };
    }
  },

  async controlPlayback(
    action: 'play' | 'pause' | 'next' | 'previous',
    contextUri?: string
  ): Promise<{ ok: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/spotify/player/${action}`, {
        method: 'POST',
        headers: await getAuthHeaders(),
        body: JSON.stringify(contextUri ? { contextUri } : {}),
      });
      if (res.ok) return { ok: true };
      const data = await res.json().catch(() => ({}));
      return { ok: false, error: data.error || 'Playback command failed.' };
    } catch {
      return { ok: false, error: 'Network error sending playback command.' };
    }
  },

  async setShuffle(state: boolean): Promise<boolean> {
    try {
      const res = await fetch('/api/spotify/player/shuffle', {
        method: 'POST',
        headers: await getAuthHeaders(),
        body: JSON.stringify({ state }),
      });
      return res.ok;
    } catch {
      return false;
    }
  },

  async getPlaylistTracks(playlistId: string): Promise<PlaylistTrackItem[]> {
    try {
      const res = await fetch(`/api/spotify/playlist-tracks?id=${encodeURIComponent(playlistId)}`, {
        headers: await getAuthHeaders(),
      });
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data?.tracks) ? data.tracks : [];
    } catch {
      return [];
    }
  },
};
