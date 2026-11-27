import { Request, Response, NextFunction } from 'express';
import { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { AppUser, getOrCreateGoogleUser, validateDbSession } from '../db/users.ts';

export const SESSION_COOKIE_NAME = 'focus_os_session';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  appUser?: AppUser;
  userId?: string;
  sessionToken?: string;
}

function parseSessionCookie(cookieHeader: string | undefined): string {
  if (!cookieHeader) return '';
  const pairs = cookieHeader.split(';');
  for (const part of pairs) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const name = part.slice(0, idx).trim();
    if (name === SESSION_COOKIE_NAME) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim());
      } catch {
        return '';
      }
    }
  }
  return '';
}


function isOriginSafeForCookieMutation(req: Request): boolean {
  const origin = req.headers.origin;
  const targetHost = String(
    req.headers['x-forwarded-host'] || req.headers.host || ''
  ).toLowerCase();

  if (!origin || !targetHost) return false;

  try {
    const parsedOrigin = new URL(origin);

    return (
      ['http:', 'https:'].includes(parsedOrigin.protocol) &&
      parsedOrigin.host.toLowerCase() === targetHost
    );
  } catch {
    return false;
  }
}


export function extractRequestToken(req: Request): { token: string; viaCookie: boolean } {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.substring(7).trim();
    if (bearer) {
      return { token: bearer, viaCookie: false };
    }
  }
  const cookieToken = parseSessionCookie(req.headers.cookie);
  if (cookieToken) {
    return { token: cookieToken, viaCookie: true };
  }
  return { token: '', viaCookie: false };
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const { token, viaCookie } = extractRequestToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const isMutation = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase());
  if (viaCookie && isMutation && !isOriginSafeForCookieMutation(req)) {
    res.status(403).json({ error: 'Forbidden: Invalid request origin.' });
    return;
  }

  // Firebase ID tokens are 3-segment JWTs; opaque DB session tokens are 64-char hex strings
  if (token.split('.').length === 3) {
    let decodedToken: DecodedIdToken;
    try {
      decodedToken = await adminAuth.verifyIdToken(token);
    } catch (error) {
      console.error('Error verifying Firebase ID token:', error);
      res.status(401).json({ error: 'Unauthorized: Invalid token' });
      return;
    }

    try {
      const appUser = await getOrCreateGoogleUser({
        uid: decodedToken.uid,
        email: decodedToken.email,
        emailVerified: Boolean(decodedToken.email_verified),
        name: typeof decodedToken.name === 'string' ? decodedToken.name : undefined,
        photoUrl: typeof decodedToken.picture === 'string' ? decodedToken.picture : undefined,
      });
      req.user = decodedToken;
      req.appUser = appUser;
      req.userId = appUser.id;
      req.sessionToken = token;
      next();
    } catch (error: any) {
      console.error('Failed to sync authenticated Google user:', error);
      res.status(500).json({ error: error?.message || 'Authentication database sync failed.' });
    }
    return;
  }

  try {
    const appUser = await validateDbSession(token);
    if (!appUser) {
      res.status(401).json({ error: 'Invalid or expired session. Please sign in again.' });
      return;
    }
    req.appUser = appUser;
    req.userId = appUser.id;
    req.sessionToken = token;
    next();
  } catch (error: any) {
    console.error('Failed to validate session:', error);
    res.status(500).json({ error: error?.message || 'Authentication check failed.' });
  }
};

export async function verifyOptionalAuth(req: Request): Promise<string | null> {
  const { token } = extractRequestToken(req);
  if (!token) return null;

  if (token.split('.').length === 3) {
    try {
      const decoded = await adminAuth.verifyIdToken(token);
      const appUser = await getOrCreateGoogleUser({
        uid: decoded.uid,
        email: decoded.email,
        emailVerified: Boolean(decoded.email_verified),
        name: typeof decoded.name === 'string' ? decoded.name : undefined,
      });
      return appUser.id;
    } catch {
      return null;
    }
  }

  try {
    const appUser = await validateDbSession(token);
    return appUser ? appUser.id : null;
  } catch {
    return null;
  }
}
