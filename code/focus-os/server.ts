import express from 'express';
import path from 'path';
import crypto from 'node:crypto';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  getDatabase,
  SafeUser,
  validateRegistrationInput,
  validateLoginInput,
  validateUsernameFormat,
  verifyPassword,
} from './server/db';

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // Helper to initialize Gemini safely
  function getGeminiClient(): GoogleGenAI | null {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) return null;
    return new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }

  // API 1: Health check
  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', hasGeminiKey: !!process.env.GEMINI_API_KEY });
  });

  // API 1b: Safe album cover & title resolver for Spotify and Apple Music links
  const musicMetadataCache = new Map<string, { title?: string; coverUrl?: string }>();
  app.get('/api/music/metadata', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl) {
      res.status(400).json({ error: 'Missing url parameter' });
      return;
    }

    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      res.status(400).json({ error: 'Invalid URL' });
      return;
    }

    const host = parsed.hostname.toLowerCase();
    const isSpotify = host === 'open.spotify.com';
    const isAppleMusic = host === 'music.apple.com';
    if (parsed.protocol !== 'https:' || (!isSpotify && !isAppleMusic)) {
      res.status(400).json({ error: 'Only open.spotify.com and music.apple.com URLs are supported' });
      return;
    }

    const cacheKey = parsed.toString();
    const cached = musicMetadataCache.get(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);

      if (isSpotify) {
        const oembedRes = await fetch(
          `https://open.spotify.com/oembed?url=${encodeURIComponent(cacheKey)}`,
          { signal: controller.signal }
        );
        clearTimeout(timeout);
        if (!oembedRes.ok) {
          res.status(502).json({ error: 'Unable to resolve Spotify metadata' });
          return;
        }
        const data: any = await oembedRes.json();
        const result = {
          title: typeof data?.title === 'string' ? data.title.trim() : undefined,
          coverUrl: typeof data?.thumbnail_url === 'string' ? data.thumbnail_url.trim() : undefined,
        };
        if (result.title || result.coverUrl) {
          musicMetadataCache.set(cacheKey, result);
        }
        res.json(result);
        return;
      }

      // Apple Music og:image / og:title extraction
      const appleRes = await fetch(cacheKey, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; focus.os/1.0)',
          Accept: 'text/html',
        },
      });
      clearTimeout(timeout);
      if (!appleRes.ok) {
        res.status(502).json({ error: 'Unable to resolve Apple Music metadata' });
        return;
      }
      const html = await appleRes.text();
      const ogImageMatch =
        html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ||
        html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);
      const ogTitleMatch =
        html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) ||
        html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i);

      const rawTitle = ogTitleMatch?.[1]?.trim();
      const cleanTitle = rawTitle
        ? rawTitle
            .replace(/\s*[-–—]\s*(Playlist|Album|Song)\s+by\s+.*$/i, '')
            .replace(/\s+on\s+Apple\s+Music$/i, '')
            .trim()
        : undefined;

      const result = {
        title: cleanTitle,
        coverUrl: ogImageMatch?.[1]?.trim(),
      };
      if (result.title || result.coverUrl) {
        musicMetadataCache.set(cacheKey, result);
      }
      res.json(result);
    } catch {
      res.status(502).json({ error: 'Metadata lookup timed out or failed' });
    }
  });

  // Database Service Initialization
  const db = getDatabase();

  // Types for authenticated requests
  interface AuthenticatedRequest extends express.Request {
    user?: SafeUser;
    sessionToken?: string;
  }

  // Authentication Middleware: Validates cryptographically random session tokens
  function requireAuth(req: AuthenticatedRequest, res: express.Response, next: express.NextFunction) {
    const authHeader = req.headers.authorization;
    let token = '';

    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.substring(7).trim();
    } else if (req.headers['x-auth-token']) {
      token = String(req.headers['x-auth-token']).trim();
    }

    if (!token) {
      res.status(401).json({ error: 'Authentication required. Please log in.' });
      return;
    }

    const user = db.validateSession(token);
    if (!user) {
      res.status(401).json({ error: 'Invalid or expired session. Please log in again.' });
      return;
    }

    req.user = user;
    req.sessionToken = token;
    next();
  }

  // Auth API: Live check for unique username availability
  app.get('/api/auth/check-username', (req, res) => {
    const rawUsername = typeof req.query.username === 'string' ? req.query.username : '';
    const formatError = validateUsernameFormat(rawUsername);
    if (formatError) {
      res.json({ valid: false, available: false, error: formatError });
      return;
    }

    const available = db.isUsernameAvailable(rawUsername);
    res.json({
      valid: true,
      available,
      error: available ? undefined : 'That username is already taken. Please choose another.',
    });
  });

  // Auth API: Register new user with strict input validation and crypto.scrypt password hashing
  app.post('/api/auth/register', async (req, res) => {
    const validation = validateRegistrationInput(req.body);
    if (!validation.valid) {
      res.status(400).json({
        error: 'Validation failed. Please check the entered fields.',
        details: validation.errors,
      });
      return;
    }

    const { username, name, email, password, studyMajor, dailyGoalMinutes } = req.body;
    const cleanUsername = String(username).trim().toLowerCase();
    const cleanEmail = String(email).trim().toLowerCase();

    // Check username and email uniqueness separately for precise field errors
    const existingByUsername = db.findUserByUsername(cleanUsername);
    const existingByEmail = db.findUserByEmail(cleanEmail);
    if (existingByUsername || existingByEmail) {
      const details: Record<string, string> = {};
      if (existingByUsername) {
        details.username = 'That username is already taken. Please choose another.';
      }
      if (existingByEmail) {
        details.email = 'An account with that email already exists.';
      }
      res.status(409).json({
        error: existingByUsername
          ? 'That username is already taken. Please choose another.'
          : 'An account with that email already exists.',
        details,
      });
      return;
    }

    try {
      // Securely hash password using crypto.scrypt
      const newUser = await db.createUser({
        username: cleanUsername,
        name: String(name).trim(),
        email: cleanEmail,
        password: String(password),
        studyMajor: studyMajor ? String(studyMajor).trim() : undefined,
        dailyGoalMinutes: Number(dailyGoalMinutes) || 45,
      });

      // Generate cryptographically random session token and store hashed token in database
      const userAgent = req.headers['user-agent'] || undefined;
      const { token } = db.createSession(newUser.id, userAgent);

      res.status(201).json({
        user: newUser,
        token,
        message: 'Account created and secured successfully with crypto.scrypt!',
      });
    } catch (err: any) {
      const errMsg = String(err?.message || '');
      if (
        err &&
        (err.code === 'SQLITE_CONSTRAINT' ||
          err.code === 'ERR_SQLITE_ERROR' ||
          errMsg.includes('UNIQUE constraint failed'))
      ) {
        const isEmailConflict = errMsg.includes('users.email');
        res.status(409).json({
          error: isEmailConflict
            ? 'An account with that email already exists.'
            : 'That username is already taken. Please choose another.',
          details: isEmailConflict
            ? { email: 'An account with that email already exists.' }
            : { username: 'That username is already taken. Please choose another.' },
        });
        return;
      }
      console.error('Registration database error:', err);
      res.status(500).json({ error: 'Internal server error while creating account.' });
    }
  });

  // Auth API: Login with timing-safe crypto.scrypt password verification
  app.post('/api/auth/login', async (req, res) => {
    const validation = validateLoginInput(req.body);
    if (!validation.valid) {
      res.status(400).json({
        error: 'Validation failed. Please provide your username/email and password.',
        details: validation.errors,
      });
      return;
    }

    const { identifier, password } = req.body;
    const userRecord = db.findUserByUsernameOrEmail(String(identifier).trim());

    if (!userRecord) {
      res.status(401).json({ error: 'Invalid username/email or password.' });
      return;
    }

    // Timing-safe crypto.scrypt password verification
    const isValidPassword = await verifyPassword(
      String(password),
      userRecord.password_salt,
      userRecord.password_hash
    );

    if (!isValidPassword) {
      res.status(401).json({ error: 'Invalid username/email or password.' });
      return;
    }

    // Create cryptographically random session in database
    const userAgent = req.headers['user-agent'] || undefined;
    const { token } = db.createSession(userRecord.id, userAgent);
    const safeUser = db.toSafeUser(userRecord);

    res.json({
      user: safeUser,
      token,
      message: 'Logged in successfully!',
    });
  });

  // Auth API: Verify currently active session
  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({
      user: req.user,
      token: req.sessionToken,
    });
  });

  // Auth API: Logout (invalidates and removes session record from database)
  app.post('/api/auth/logout', (req: AuthenticatedRequest, res) => {
    const authHeader = req.headers.authorization;
    let token = '';

    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.substring(7).trim();
    } else if (req.headers['x-auth-token']) {
      token = String(req.headers['x-auth-token']).trim();
    }

    if (token) {
      db.deleteSession(token);
    }

    res.json({ success: true, message: 'Logged out successfully. Session revoked.' });
  });

  // Auth API: Demo users list for quick prototype testing
  app.get('/api/auth/demo-users', (req, res) => {
    const demo = db.getDemoUsers().map((u) => ({
      username: u.username,
      name: u.name,
      email: u.email,
      studyMajor: u.studyMajor,
      demoPassword: 'password123',
    }));
    res.json({ demoUsers: demo });
  });

  // Protected API: Get User Tasks
  app.get('/api/tasks', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const tasks = db.getUserTasks(req.user!.id);
      res.json({ tasks });
    } catch (err) {
      console.error('Error fetching tasks:', err);
      res.status(500).json({ error: 'Failed to retrieve tasks.' });
    }
  });

  // Protected API: Sync/Save All User Tasks
  app.post('/api/tasks/sync', requireAuth, (req: AuthenticatedRequest, res) => {
    const { tasks } = req.body;
    if (!Array.isArray(tasks)) {
      res.status(400).json({ error: 'tasks array is required' });
      return;
    }

    try {
      db.saveAllUserTasks(req.user!.id, tasks);
      res.json({ success: true, count: tasks.length });
    } catch (err) {
      console.error('Error saving tasks:', err);
      res.status(500).json({ error: 'Failed to save tasks.' });
    }
  });

  // Protected API: Get User Routines
  app.get('/api/routines', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const routines = db.getUserRoutines(req.user!.id);
      res.json({ routines });
    } catch (err) {
      console.error('Error fetching routines:', err);
      res.status(500).json({ error: 'Failed to retrieve routines.' });
    }
  });

  // Protected API: Sync/Save All User Routines
  app.post('/api/routines/sync', requireAuth, (req: AuthenticatedRequest, res) => {
    const { routines } = req.body;
    if (!Array.isArray(routines)) {
      res.status(400).json({ error: 'routines array is required' });
      return;
    }

    try {
      db.saveAllUserRoutines(req.user!.id, routines);
      res.json({ success: true, count: routines.length });
    } catch (err) {
      console.error('Error saving routines:', err);
      res.status(500).json({ error: 'Failed to save routines.' });
    }
  });

  // Protected API: Get Companion Data
  app.get('/api/user/state', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const state = db.getUserCompanionData(req.user!.id);
      res.json({ state });
    } catch (err) {
      console.error('Error fetching companion state:', err);
      res.status(500).json({ error: 'Failed to retrieve state.' });
    }
  });

  // Protected API: Save Companion Data
  app.post('/api/user/state', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      db.saveUserCompanionData(req.user!.id, req.body);
      res.json({ success: true });
    } catch (err) {
      console.error('Error saving companion state:', err);
      res.status(500).json({ error: 'Failed to save state.' });
    }
  });

  // -------------------------------------------------------------------------
  // Spotify OAuth 2.0 & Web API Integration
  // -------------------------------------------------------------------------

  const SPOTIFY_SCOPES = [
    'user-read-private',
    'user-read-email',
    'playlist-read-private',
    'playlist-read-collaborative',
    'user-read-playback-state',
    'user-modify-playback-state',
    'user-read-currently-playing',
  ].join(' ');

  function getSpotifyCredentials(): { clientId: string; clientSecret?: string } | null {
    const clientId = (process.env.SPOTIFY_CLIENT_ID || '').trim();
    const clientSecret = (process.env.SPOTIFY_CLIENT_SECRET || '').trim();
    if (!clientId) return null;
    return { clientId, clientSecret: clientSecret || undefined };
  }

  function getSpotifyRedirectUri(): string {
    const rawAppUrl = (process.env.APP_URL || '').trim();
    const base =
      rawAppUrl && rawAppUrl !== 'MY_APP_URL'
        ? rawAppUrl.replace(/\/+$/, '')
        : 'http://localhost:3000';
    return `${base}/auth/spotify/callback`;
  }

  function escapeHtmlText(text: string): string {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function renderSpotifyCallbackHtml(ok: boolean, message: string): string {
    const safeText = escapeHtmlText(message);
    const payload = JSON.stringify({
      type: ok ? 'SPOTIFY_OAUTH_SUCCESS' : 'SPOTIFY_OAUTH_ERROR',
      message,
    });
    return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Spotify Connection - focus.os</title>
    <style>
      body { font-family: monospace; background: #FAF8F5; color: #2D3142; display: flex; align-items: center; justify-content: center; min-height: 100dvh; margin: 0; padding: 16px; box-sizing: border-box; }
      .card { background: #F2EFE9; border: 2px solid #2D3142; border-radius: 12px; padding: 20px; width: 100%; max-width: 420px; box-sizing: border-box; box-shadow: 3px 3px 0 #2D3142; }
      h1 { font-size: 16px; margin: 0 0 8px; }
      p { font-size: 13px; margin: 0; line-height: 1.5; }
    </style>
  </head>
  <body>
    <div class="card">
      <h1>${ok ? 'Spotify Connected!' : 'Spotify Connection Failed'}</h1>
      <p>${safeText}</p>
    </div>
    <script>
      (function () {
        var data = ${payload};
        try {
          if (window.opener) {
            window.opener.postMessage(data, '*');
          }
        } catch (e) {}
        setTimeout(function () {
          try { window.close(); } catch (e) {}
        }, ${ok ? 400 : 2500});
      })();
    </script>
  </body>
</html>`;
  }

  async function getValidSpotifyAccessToken(userId: string): Promise<string | null> {
    const conn = db.getSpotifyConnection(userId);
    if (!conn) return null;

    if (conn.expires_at > Date.now() + 60_000) {
      return conn.access_token;
    }

    const creds = getSpotifyCredentials();
    if (!creds || !conn.refresh_token) {
      return null;
    }

    const body = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: conn.refresh_token,
      client_id: creds.clientId,
    });

    const headers: Record<string, string> = {
      'Content-Type': 'application/x-www-form-urlencoded',
    };
    if (creds.clientSecret) {
      const basicAuth = Buffer.from(`${creds.clientId}:${creds.clientSecret}`).toString('base64');
      headers['Authorization'] = `Basic ${basicAuth}`;
    }

    try {
      const tokenRes = await fetch('https://accounts.spotify.com/api/token', {
        method: 'POST',
        headers,
        body: body.toString(),
      });

      if (!tokenRes.ok) {
        if (tokenRes.status === 400 || tokenRes.status === 401) {
          db.deleteSpotifyConnection(userId);
        }
        return null;
      }

      const data: any = await tokenRes.json();
      if (!data?.access_token) return null;
      const expiresInSec = Number(data.expires_in) || 3600;
      const expiresAt = Date.now() + expiresInSec * 1000;
      db.updateSpotifyTokens(userId, {
        accessToken: data.access_token,
        refreshToken: typeof data.refresh_token === 'string' ? data.refresh_token : null,
        expiresAt,
      });
      return data.access_token;
    } catch {
      return null;
    }
  }

  // Protected API: Check Spotify OAuth configuration & current user's connection status
  app.get('/api/spotify/status', requireAuth, (req: AuthenticatedRequest, res) => {
    const creds = getSpotifyCredentials();
    const redirectUri = getSpotifyRedirectUri();
    const conn = db.getSpotifyConnection(req.user!.id);

    res.json({
      configured: Boolean(creds),
      redirectUri,
      connected: Boolean(conn),
      profile: conn
        ? {
            spotifyUserId: conn.spotify_user_id,
            displayName: conn.display_name || conn.spotify_user_id,
            product: conn.product || 'free',
            avatarUrl: conn.avatar_url || undefined,
          }
        : null,
    });
  });

  // Protected API: Generate Spotify Authorization URL directly for popup OAuth flow (PKCE S256)
  app.get('/api/spotify/auth-url', requireAuth, (req: AuthenticatedRequest, res) => {
    const creds = getSpotifyCredentials();
    const redirectUri = getSpotifyRedirectUri();

    if (!creds) {
      res.status(503).json({
        configured: false,
        redirectUri,
        error:
          'Spotify OAuth is not enabled on this server yet. Add SPOTIFY_CLIENT_ID in Settings > Secrets.',
      });
      return;
    }

    const codeVerifier = crypto.randomBytes(32).toString('base64url');
    const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
    const state = db.createOAuthState(req.user!.id, redirectUri, codeVerifier);
    const params = new URLSearchParams({
      client_id: creds.clientId,
      response_type: 'code',
      redirect_uri: redirectUri,
      state,
      scope: SPOTIFY_SCOPES,
      code_challenge_method: 'S256',
      code_challenge: codeChallenge,
      show_dialog: 'true',
    });

    res.json({
      url: `https://accounts.spotify.com/authorize?${params.toString()}`,
      redirectUri,
    });
  });

  // OAuth Callback: Exchanges authorization code (PKCE / Secret) for tokens and notifies opener via postMessage
  app.get(['/auth/spotify/callback', '/auth/spotify/callback/'], async (req, res) => {
    const oauthError = typeof req.query.error === 'string' ? req.query.error : '';
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';

    if (oauthError) {
      const msg =
        oauthError === 'access_denied'
          ? 'Spotify authorization was cancelled.'
          : 'Spotify returned an authorization error. Please try again.';
      res.status(400).send(renderSpotifyCallbackHtml(false, msg));
      return;
    }

    if (!code || !state) {
      res
        .status(400)
        .send(renderSpotifyCallbackHtml(false, 'Missing authorization code or state parameter.'));
      return;
    }

    const stateRecord = db.consumeOAuthState(state);
    if (!stateRecord) {
      res
        .status(400)
        .send(
          renderSpotifyCallbackHtml(
            false,
            'Your Spotify authorization session expired or was invalid. Please try connecting again.'
          )
        );
      return;
    }

    const creds = getSpotifyCredentials();
    if (!creds) {
      res
        .status(503)
        .send(
          renderSpotifyCallbackHtml(
            false,
            'Spotify OAuth credentials are missing on the server.'
          )
        );
      return;
    }

    try {
      const tokenParams: Record<string, string> = {
        grant_type: 'authorization_code',
        code,
        redirect_uri: stateRecord.redirectUri,
        client_id: creds.clientId,
      };
      if (stateRecord.codeVerifier) {
        tokenParams.code_verifier = stateRecord.codeVerifier;
      }

      const headers: Record<string, string> = {
        'Content-Type': 'application/x-www-form-urlencoded',
      };
      if (creds.clientSecret) {
        const basicAuth = Buffer.from(`${creds.clientId}:${creds.clientSecret}`).toString('base64');
        headers['Authorization'] = `Basic ${basicAuth}`;
      }

      const tokenRes = await fetch('https://accounts.spotify.com/api/token', {
        method: 'POST',
        headers,
        body: new URLSearchParams(tokenParams).toString(),
      });

      if (!tokenRes.ok) {
        res
          .status(502)
          .send(
            renderSpotifyCallbackHtml(
              false,
              'Could not exchange Spotify authorization code. Double-check your Redirect URI in Spotify Dashboard.'
            )
          );
        return;
      }

      const tokenData: any = await tokenRes.json();
      if (!tokenData?.access_token) {
        res
          .status(502)
          .send(renderSpotifyCallbackHtml(false, 'Spotify did not return an access token.'));
        return;
      }

      const profileRes = await fetch('https://api.spotify.com/v1/me', {
        headers: {
          Authorization: `Bearer ${tokenData.access_token}`,
        },
      });

      if (!profileRes.ok) {
        res
          .status(502)
          .send(renderSpotifyCallbackHtml(false, 'Connected, but failed to load Spotify profile.'));
        return;
      }

      const profile: any = await profileRes.json();
      const expiresInSec = Number(tokenData.expires_in) || 3600;
      const avatarUrl =
        Array.isArray(profile?.images) && profile.images.length > 0 && typeof profile.images[0]?.url === 'string'
          ? profile.images[0].url
          : null;

      db.saveSpotifyConnection(stateRecord.userId, {
        spotifyUserId: String(profile.id),
        displayName: typeof profile.display_name === 'string' ? profile.display_name : String(profile.id),
        email: typeof profile.email === 'string' ? profile.email : null,
        product: typeof profile.product === 'string' ? profile.product : 'free',
        avatarUrl,
        accessToken: tokenData.access_token,
        refreshToken: typeof tokenData.refresh_token === 'string' ? tokenData.refresh_token : null,
        scope: typeof tokenData.scope === 'string' ? tokenData.scope : SPOTIFY_SCOPES,
        expiresAt: Date.now() + expiresInSec * 1000,
      });

      res.send(
        renderSpotifyCallbackHtml(
          true,
          'Your Spotify account is now connected to focus.os. Returning to the player...'
        )
      );
    } catch (err) {
      console.error('Spotify OAuth callback error:', err);
      res
        .status(500)
        .send(
          renderSpotifyCallbackHtml(
            false,
            'Unexpected error while completing Spotify connection. Please try again.'
          )
        );
    }
  });

  // Protected API: Disconnect Spotify
  app.post('/api/spotify/disconnect', requireAuth, (req: AuthenticatedRequest, res) => {
    db.deleteSpotifyConnection(req.user!.id);
    res.json({ success: true });
  });

  // Protected API: Fetch authenticated user's Spotify playlists
  app.get('/api/spotify/playlists', requireAuth, async (req: AuthenticatedRequest, res) => {
    const accessToken = await getValidSpotifyAccessToken(req.user!.id);
    if (!accessToken) {
      res.status(401).json({ error: 'Spotify is not connected or session expired.' });
      return;
    }

    try {
      const spRes = await fetch('https://api.spotify.com/v1/me/playlists?limit=24', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!spRes.ok) {
        res.status(spRes.status === 401 ? 401 : 502).json({
          error: 'Failed to load playlists from Spotify.',
        });
        return;
      }
      const data: any = await spRes.json();
      const items = Array.isArray(data?.items) ? data.items : [];
      const playlists = items
        .filter((pl: any) => pl && pl.id && pl.name)
        .map((pl: any) => ({
          id: String(pl.id),
          name: String(pl.name),
          uri: typeof pl.uri === 'string' ? pl.uri : `spotify:playlist:${pl.id}`,
          externalUrl:
            typeof pl.external_urls?.spotify === 'string'
              ? pl.external_urls.spotify
              : `https://open.spotify.com/playlist/${pl.id}`,
          embedSrc: `https://open.spotify.com/embed/playlist/${pl.id}?utm_source=generator&theme=0`,
          coverUrl:
            Array.isArray(pl.images) && pl.images.length > 0 && typeof pl.images[0]?.url === 'string'
              ? pl.images[0].url
              : undefined,
          trackCount: typeof pl.tracks?.total === 'number' ? pl.tracks.total : 0,
          ownerName: typeof pl.owner?.display_name === 'string' ? pl.owner.display_name : 'Spotify',
        }));

      res.json({ playlists });
    } catch {
      res.status(502).json({ error: 'Unable to reach Spotify API.' });
    }
  });

  // Protected API: Fetch currently playing track on Spotify
  app.get('/api/spotify/now-playing', requireAuth, async (req: AuthenticatedRequest, res) => {
    const accessToken = await getValidSpotifyAccessToken(req.user!.id);
    if (!accessToken) {
      res.status(401).json({ error: 'Spotify is not connected or session expired.' });
      return;
    }

    try {
      const spRes = await fetch('https://api.spotify.com/v1/me/player/currently-playing', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });

      if (spRes.status === 204) {
        res.json({ isPlaying: false, item: null });
        return;
      }

      if (!spRes.ok) {
        res.json({ isPlaying: false, item: null });
        return;
      }

      const data: any = await spRes.json();
      const track = data?.item;
      if (!track || typeof track.name !== 'string') {
        res.json({ isPlaying: false, item: null });
        return;
      }

      const artists = Array.isArray(track.artists)
        ? track.artists.map((a: any) => a?.name).filter(Boolean).join(', ')
        : '';
      const coverUrl =
        Array.isArray(track.album?.images) && track.album.images.length > 0
          ? track.album.images[0]?.url
          : undefined;

      res.json({
        isPlaying: Boolean(data.is_playing),
        item: {
          name: track.name,
          artist: artists || 'Spotify',
          album: track.album?.name || '',
          coverUrl,
          externalUrl: track.external_urls?.spotify,
        },
      });
    } catch {
      res.json({ isPlaying: false, item: null });
    }
  });

  // Protected API: Control active Spotify Connect playback (requires Premium + active Spotify device)
  app.post('/api/spotify/player/:action', requireAuth, async (req: AuthenticatedRequest, res) => {
    const action = req.params.action;
    if (!['play', 'pause', 'next', 'previous'].includes(action)) {
      res.status(400).json({ error: 'Unsupported playback action.' });
      return;
    }

    const accessToken = await getValidSpotifyAccessToken(req.user!.id);
    if (!accessToken) {
      res.status(401).json({ error: 'Spotify is not connected or session expired.' });
      return;
    }

    const endpointMap: Record<string, { method: string; url: string }> = {
      play: { method: 'PUT', url: 'https://api.spotify.com/v1/me/player/play' },
      pause: { method: 'PUT', url: 'https://api.spotify.com/v1/me/player/pause' },
      next: { method: 'POST', url: 'https://api.spotify.com/v1/me/player/next' },
      previous: { method: 'POST', url: 'https://api.spotify.com/v1/me/player/previous' },
    };

    const target = endpointMap[action];
    const contextUri =
      action === 'play' && typeof req.body?.contextUri === 'string' && req.body.contextUri.startsWith('spotify:')
        ? req.body.contextUri
        : undefined;

    try {
      const spRes = await fetch(target.url, {
        method: target.method,
        headers: {
          Authorization: `Bearer ${accessToken}`,
          ...(contextUri ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(contextUri ? { body: JSON.stringify({ context_uri: contextUri }) } : {}),
      });

      if (spRes.status === 204 || spRes.ok) {
        res.json({ success: true });
        return;
      }

      if (spRes.status === 404) {
        res.status(404).json({
          error: 'No active Spotify device found. Open Spotify on your phone or desktop, or use the deck embed above.',
        });
        return;
      }

      if (spRes.status === 403) {
        res.status(403).json({
          error: 'Remote Spotify Connect control requires Spotify Premium. You can still play via the embedded deck above.',
        });
        return;
      }

      res.status(502).json({ error: 'Unable to send playback command to Spotify.' });
    } catch {
      res.status(502).json({ error: 'Unable to reach Spotify playback API.' });
    }
  });


  // API 2: Custom AI Planning & Breakdown (answers a user's question/request with a tailored plan & micro-steps)
  app.post('/api/breakdown', async (req, res) => {
    const { taskTitle, userPrompt, totalMinutes, availableTime, existingSubtasks, mode } = req.body;
    const cleanTaskTitle = typeof taskTitle === 'string' ? taskTitle.trim().slice(0, 200) : '';
    const cleanUserPrompt = typeof userPrompt === 'string' ? userPrompt.trim().slice(0, 500) : '';

    if (!cleanTaskTitle && !cleanUserPrompt) {
      res.status(400).json({ error: 'Please write what you want to break down or plan.' });
      return;
    }

    const existingList: string[] = Array.isArray(existingSubtasks)
      ? existingSubtasks
          .filter((s: unknown): s is string => typeof s === 'string' && s.trim().length > 0)
          .map((s) => s.trim())
          .slice(0, 25)
      : [];
    const isAppendMode = mode === 'append' && existingList.length > 0;

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Gemini API key is not configured. Please check Settings > Secrets.',
      });
      return;
    }

    const taskContextLine = cleanTaskTitle ? `Task title: "${cleanTaskTitle}".\n` : '';
    const requestLine = cleanUserPrompt
      ? `User's request / question: "${cleanUserPrompt}".\n`
      : 'User wants a clear step-by-step action plan.\n';
    const timingLine = `Estimated total time: ${Number(totalMinutes) || 45} minutes. Available window right now: ${Number(availableTime) || 30} minutes.\n`;

    const prompt = isAppendMode
      ? `You are an ADHD-friendly productivity planner for the "focus.os" focus companion app.
${taskContextLine}${requestLine}${timingLine}
Existing steps already in the plan (DO NOT repeat or paraphrase these):
${existingList.map((s, i) => `${i + 1}. ${s}`).join('\n')}

Directly address the user's request/question above by generating a brief 1-sentence planSummary and 2 to 5 NEW, distinct, concrete, actionable micro-steps that complement or extend their existing steps. Each step title must start with a concrete action verb. Keep staminaPoints between 1 and 3 and estimatedMinutes between 2 and 30.`
      : `You are an ADHD-friendly productivity planner for the "focus.os" focus companion app.
${taskContextLine}${requestLine}${timingLine}
Directly address the user's request/question above. Provide a brief 1-sentence encouraging planSummary tailored to what they asked, plus 3 to 6 concrete, sequential, low-friction micro-steps they can immediately execute. Each step title must start with a concrete action verb (e.g. "Open lecture slides & outline 3 core concepts"). Keep staminaPoints between 1 and 3 and estimatedMinutes between 2 and 30.`;

    const runBreakdownModel = async (model: string) =>
      ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          abortSignal: AbortSignal.timeout(10000),
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              planSummary: {
                type: Type.STRING,
                description: 'Brief 1-sentence plan overview directly addressing the user request or question.',
              },
              subtasks: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: {
                      type: Type.STRING,
                      description: 'Clear, specific concrete micro-step starting with a verb.',
                    },
                    estimatedMinutes: {
                      type: Type.INTEGER,
                      description: 'Estimated minutes for this micro-step (2-30).',
                    },
                    staminaPoints: {
                      type: Type.INTEGER,
                      description: 'Effort level from 1 (easy) to 3 (heavy).',
                    },
                  },
                  required: ['title', 'estimatedMinutes', 'staminaPoints'],
                },
              },
            },
            required: ['planSummary', 'subtasks'],
          },
        },
      });

    const isRetryableError = (err: any) => {
      const status = typeof err?.status === 'number' ? err.status : 0;
      const msg = String(err?.message || '').toUpperCase();
      const name = String(err?.name || '').toUpperCase();
      return (
        status === 429 ||
        status === 500 ||
        status === 502 ||
        status === 503 ||
        status === 504 ||
        name.includes('TIMEOUT') ||
        name.includes('ABORT') ||
        msg.includes('TIMEOUT') ||
        msg.includes('ABORT') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('DEADLINE_EXCEEDED') ||
        msg.includes('RESOURCE_EXHAUSTED')
      );
    };

    const attempts: { model: string; delayMs: number }[] = [
      { model: 'gemini-4-hydrogen', delayMs: 0 },
      { model: 'gemini-3.1-flash-lite', delayMs: 400 },
    ];

    let lastError: any = null;
    try {
      let response: Awaited<ReturnType<typeof runBreakdownModel>> | null = null;

      for (const attempt of attempts) {
        if (attempt.delayMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, attempt.delayMs));
        }
        try {
          response = await runBreakdownModel(attempt.model);
          break;
        } catch (err: any) {
          lastError = err;
          if (!isRetryableError(err)) {
            throw err;
          }
        }
      }

      if (!response) {
        throw lastError;
      }

      const existingNormalized = new Set(existingList.map((s) => s.toLowerCase()));
      const text = (response.text ?? '').trim();
      const cleanJson = text.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      const parsed = JSON.parse(cleanJson || '{}');
      const rawSubtasks = Array.isArray(parsed) ? parsed : parsed?.subtasks;
      const planSummary =
        typeof parsed?.planSummary === 'string' && parsed.planSummary.trim()
          ? parsed.planSummary.trim()
          : undefined;

      if (Array.isArray(rawSubtasks) && rawSubtasks.length > 0) {
        const sanitized = rawSubtasks
          .filter((s: any) => s && typeof s.title === 'string' && s.title.trim())
          .map((s: any) => ({
            title: String(s.title).trim(),
            estimatedMinutes: Math.max(2, Math.min(60, Math.round(Number(s.estimatedMinutes) || 10))),
            staminaPoints: Math.max(1, Math.min(3, Math.round(Number(s.staminaPoints) || 1))) as 1 | 2 | 3,
          }))
          .filter((s) => !isAppendMode || !existingNormalized.has(s.title.toLowerCase()))
          .slice(0, 6);
        if (sanitized.length > 0) {
          res.json({ planSummary, subtasks: sanitized, source: 'gemini' });
          return;
        }
      }

      res.status(502).json({
        error: 'Gemini returned an empty plan. Please try rephrasing your request.',
      });
    } catch (err: any) {
      console.error('Gemini breakdown error:', err);
      const status = typeof err?.status === 'number' ? err.status : 502;
      const rawMessage = String(err?.message || '');
      if (status === 400 || status === 403 || rawMessage.includes('API_KEY_INVALID') || rawMessage.includes('PERMISSION_DENIED')) {
        res.status(status).json({
          error: 'Gemini API key error. Please verify your API key in Settings > Secrets.',
        });
        return;
      }
      if (status === 429 || rawMessage.includes('RESOURCE_EXHAUSTED')) {
        res.status(429).json({
          error: 'Gemini API rate limit reached. Please wait a moment and try again.',
        });
        return;
      }
      let safeDetail = '';
      try {
        const parsedErr = JSON.parse(rawMessage);
        if (typeof parsedErr?.error?.message === 'string') {
          safeDetail = parsedErr.error.message;
        }
      } catch {
        // Not JSON
      }
      res.status(status >= 400 && status < 600 ? status : 502).json({
        error: safeDetail
          ? `Gemini API error (${status}): ${safeDetail}`
          : 'Unable to break down task with Gemini right now. Please try again.',
      });
    }
  });

  // Vite middleware in dev
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`focus.os server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
