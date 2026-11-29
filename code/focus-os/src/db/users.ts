import crypto from 'node:crypto';
import util from 'node:util';
import { eq, or } from 'drizzle-orm';
import { db } from './index.ts';
import { sessions, users } from './schema.ts';
import { validateEmailFormat } from '../../server/emailValidation.ts';

type TestableDatabase = typeof db;

const scryptAsync = util.promisify(crypto.scrypt);

export interface AppUser {
  id: string;
  username: string;
  name: string;
  email: string;
  studyMajor: string;
  dailyGoalMinutes: number;
  createdAt: number;
}

export interface ValidationResult {
  valid: boolean;
  errors: Record<string, string>;
}

// ---------------------------------------------------------------------------
// Password & Session Crypto Helpers
// ---------------------------------------------------------------------------

export async function hashPassword(password: string): Promise<{ salt: string; hash: string }> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = (await scryptAsync(password, salt, 64)) as Buffer;
  return { salt, hash: derivedKey.toString('hex') };
}

export async function verifyPassword(
  password: string,
  salt: string,
  expectedHash: string
): Promise<boolean> {
  try {
    const derivedKey = (await scryptAsync(password, salt, 64)) as Buffer;
    const expectedBuf = Buffer.from(expectedHash, 'hex');
    if (derivedKey.length !== expectedBuf.length) {
      return false;
    }
    return crypto.timingSafeEqual(derivedKey, expectedBuf);
  } catch {
    return false;
  }
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

// ---------------------------------------------------------------------------
// Input Validation Helpers
// ---------------------------------------------------------------------------

export function validateUsernameFormat(username: string): string | null {
  const clean = username.trim();
  if (!clean) {
    return 'Username is required.';
  }
  if (clean.length < 3 || clean.length > 30) {
    return 'Username must be between 3 and 30 characters.';
  }
  if (!/^[a-zA-Z0-9_-]+$/.test(clean)) {
    return 'Username can only contain letters, numbers, underscores, and hyphens.';
  }
  return null;
}

export function validateRegistrationInput(body: any): ValidationResult {
  const errors: Record<string, string> = {};

  const username = typeof body?.username === 'string' ? body.username.trim() : '';
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body?.password === 'string' ? body.password : '';
  const studyMajor = typeof body?.studyMajor === 'string' ? body.studyMajor.trim() : '';
  const dailyGoalMinutes = Number(body?.dailyGoalMinutes);

  const usernameError = validateUsernameFormat(username);
  if (usernameError) {
    errors.username = usernameError;
  }

  if (!name) {
    errors.name = 'Full name is required.';
  } else if (name.length < 2 || name.length > 50) {
    errors.name = 'Name must be between 2 and 50 characters.';
  }

  const emailCheck = validateEmailFormat(email);
  if (!emailCheck.valid) {
    errors.email = emailCheck.error || 'Please provide a valid email address.';
  }

  if (!password) {
    errors.password = 'Password is required.';
  } else if (password.length < 8) {
    errors.password = 'Password must be at least 8 characters long.';
  } else if (password.length > 128) {
    errors.password = 'Password cannot exceed 128 characters.';
  }

  if (
    body?.dailyGoalMinutes !== undefined &&
    (Number.isNaN(dailyGoalMinutes) || dailyGoalMinutes < 5 || dailyGoalMinutes > 720)
  ) {
    errors.dailyGoalMinutes = 'Daily focus goal must be between 5 and 720 minutes.';
  }

  if (studyMajor && studyMajor.length > 100) {
    errors.studyMajor = 'Field of study cannot exceed 100 characters.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function validateLoginInput(body: any): ValidationResult {
  const errors: Record<string, string> = {};

  const identifier = typeof body?.identifier === 'string' ? body.identifier.trim() : '';
  const password = typeof body?.password === 'string' ? body.password : '';

  if (!identifier) {
    errors.identifier = 'Username or email is required.';
  }

  if (!password) {
    errors.password = 'Password is required.';
  } else if (password.length < 8) {
    errors.password = 'Password must be at least 8 characters long.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

// ---------------------------------------------------------------------------
// Internal Helpers
// ---------------------------------------------------------------------------

function buildDefaultUsername(email: string, uid: string): string {
  const localPart = (email.split('@')[0] || 'scholar')
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_')
    .slice(0, 22);
  const base = localPart.length >= 3 ? localPart : `user_${localPart}`;
  return `${base}_${uid.slice(0, 5).toLowerCase()}`;
}

function mapUserRow(row: typeof users.$inferSelect): AppUser {
  return {
    id: row.uid,
    username: row.username,
    name: row.name,
    email: row.email,
    studyMajor: row.studyMajor,
    dailyGoalMinutes: row.dailyGoalMinutes,
    createdAt: row.createdAt,
  };
}

// ---------------------------------------------------------------------------
// User & Session Cloud SQL Repository Functions
// ---------------------------------------------------------------------------

export async function getOrCreateGoogleUser(params: {
  uid: string;
  email?: string | null;
  emailVerified?: boolean;
  name?: string | null;
  photoUrl?: string | null;
}): Promise<AppUser> {
  const now = Date.now();

  const verifiedEmail =
  params.emailVerified && params.email
    ? params.email.trim().toLowerCase()
    : null;

  const cleanEmail = verifiedEmail || `${params.uid}@firebase.local`;

  const cleanName = (params.name || cleanEmail.split('@')[0] || 'Scholar').trim().slice(0, 80);

  try {
    // 1. Check by Firebase UID
    const [existingByFirebase] = await db
      .select()
      .from(users)
      .where(or(eq(users.firebaseUid, params.uid), eq(users.uid, params.uid)));
    if (existingByFirebase) {
      const updateData: Partial<typeof users.$inferInsert> = {
        firebaseUid: params.uid,
        photoUrl: params.photoUrl ?? existingByFirebase.photoUrl,
        updatedAt: now,
      };

      // Only update the account email when Firebase confirms it is verified.
      if (params.emailVerified && params.email) {
        updateData.email = cleanEmail;
      }

      const [updated] = await db
        .update(users)
        .set(updateData)
        .where(eq(users.uid, existingByFirebase.uid))
        .returning();

      return mapUserRow(updated);
    }


    // 2. Link existing email/password account if Google email is verified
    if (params.emailVerified && params.email) {
      const [existingByEmail] = await db
        .select()
        .from(users)
        .where(eq(users.email, cleanEmail));

      if (existingByEmail) {
        const [linked] = await db
          .update(users)
          .set({
            firebaseUid: params.uid,
            photoUrl: params.photoUrl ?? existingByEmail.photoUrl,
            updatedAt: now,
          })
          .where(eq(users.uid, existingByEmail.uid))
          .returning();
        return mapUserRow(linked);
      }
    }

    // 3. Create new Google user with guaranteed unique username
    let candidateUsername = buildDefaultUsername(cleanEmail, params.uid);
    const [takenUsername] = await db
      .select({ uid: users.uid })
      .from(users)
      .where(eq(users.username, candidateUsername));

    if (takenUsername) {
      candidateUsername = `${candidateUsername.slice(0, 20)}_${crypto.randomBytes(3).toString('hex')}`;
    }

    const [created] = await db
      .insert(users)
      .values({
        uid: params.uid,
        firebaseUid: params.uid,
        username: candidateUsername,
        name: cleanName,
        email: cleanEmail,
        photoUrl: params.photoUrl ?? null,
        authProvider: 'google',
        studyMajor: 'General Studies',
        dailyGoalMinutes: 30,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          firebaseUid: params.uid,
          email: cleanEmail,
          photoUrl: params.photoUrl ?? null,
          updatedAt: now,
        },
      })
      .returning();

    return mapUserRow(created);
  } catch (error) {
    console.error('Database Google user sync failed:', error);
    throw new Error('Failed to synchronize user account. Please try again later.', {
      cause: error,
    });
  }
}

export async function isUsernameAvailable(username: string, database: TestableDatabase = db): Promise<boolean> {
  try {
    const clean = username.trim().toLowerCase();
    const [row] = await database
      .select({ uid: users.uid })
      .from(users)
      .where(eq(users.username, clean));
    return !row;
  } catch (error) {
    console.error('Database username check failed:', error);
    throw new Error('Failed to check username availability.', { cause: error });
  }
}

export async function isEmailAvailable(email: string): Promise<boolean> {
  try {
    const clean = email.trim().toLowerCase();
    const [row] = await db
      .select({ uid: users.uid })
      .from(users)
      .where(eq(users.email, clean));
    return !row;
  } catch (error) {
    console.error('Database email check failed:', error);
    throw new Error('Failed to check email availability.', { cause: error });
  }
}

export async function findUserByUsernameOrEmail(identifier: string) {
  try {
    const clean = identifier.trim().toLowerCase();
    const [row] = await db
      .select()
      .from(users)
      .where(or(eq(users.username, clean), eq(users.email, clean)));
    return row || null;
  } catch (error) {
    console.error('Database user lookup failed:', error);
    throw new Error('Failed to verify credentials.', { cause: error });
  }
}

export async function createPasswordUser(
  params: {
    username: string;
    name: string;
    email: string;
    password: string;
    studyMajor?: string;
    dailyGoalMinutes?: number;
  },
  database: TestableDatabase = db
): Promise<AppUser> {
  const uid = `usr-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const cleanUsername = params.username.trim().toLowerCase();
  const cleanEmail = params.email.trim().toLowerCase();
  const { salt, hash } = await hashPassword(params.password);
  const now = Date.now();
  const major = params.studyMajor ? params.studyMajor.trim().slice(0, 100) : 'General Studies';
  const goal = Number(params.dailyGoalMinutes) || 30;

  try {
    const [created] = await database
      .insert(users)
      .values({
        uid,
        username: cleanUsername,
        name: params.name.trim(),
        email: cleanEmail,
        passwordHash: hash,
        passwordSalt: salt,
        authProvider: 'password',
        studyMajor: major,
        dailyGoalMinutes: goal,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    return mapUserRow(created);
  } catch (error) {
    console.error('Database createPasswordUser failed:', error);
    throw error;
  }
}

export function toAppUser(row: typeof users.$inferSelect): AppUser {
  return mapUserRow(row);
}

export async function createDbSession(
  userId: string,
  userAgent?: string,
  durationDays = 30,
  database: TestableDatabase = db
): Promise<{ token: string; expiresAt: number }> {
  try {
    const rawToken = generateSessionToken();
    const tokenHash = hashSessionToken(rawToken);
    const now = Date.now();
    const expiresAt = now + durationDays * 24 * 60 * 60 * 1000;

    await database.insert(sessions).values({
      tokenHash,
      userId,
      createdAt: now,
      expiresAt,
      userAgent: userAgent || null,
    });

    return { token: rawToken, expiresAt };
  } catch (error) {
    console.error('Database createDbSession failed:', error);
    throw new Error('Failed to create session.', { cause: error });
  }
}

export async function validateDbSession(rawToken: string, database: TestableDatabase = db): Promise<AppUser | null> {
  if (!rawToken || typeof rawToken !== 'string') return null;

  try {
    const tokenHash = hashSessionToken(rawToken);
    const [row] = await database
      .select({
        sessionExpiresAt: sessions.expiresAt,
        user: users,
      })
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.uid))
      .where(eq(sessions.tokenHash, tokenHash));

    if (!row) return null;

    if (row.sessionExpiresAt < Date.now()) {
      await database.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
      return null;
    }

    return mapUserRow(row.user);
  } catch (error) {
    console.error('Database validateDbSession failed:', error);
    throw new Error('Failed to validate session.', { cause: error });
  }
}

export async function deleteDbSession(rawToken: string, database: TestableDatabase = db): Promise<void> {
  if (!rawToken) return;
  try {
    const tokenHash = hashSessionToken(rawToken);
    await database.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
  } catch (error) {
    console.error('Database deleteDbSession failed:', error);
  }
}

export async function updateUserProfile(
  uid: string,
  updates: {
    name?: string;
    studyMajor?: string;
    dailyGoalMinutes?: number;
  }
): Promise<AppUser | null> {
  try {
    const patch: Partial<typeof users.$inferInsert> = {
      updatedAt: Date.now(),
    };
    if (typeof updates.name === 'string' && updates.name.trim().length >= 2) {
      patch.name = updates.name.trim().slice(0, 80);
    }
    if (typeof updates.studyMajor === 'string' && updates.studyMajor.trim()) {
      patch.studyMajor = updates.studyMajor.trim().slice(0, 100);
    }
    if (updates.dailyGoalMinutes !== undefined) {
      const mins = Math.round(Number(updates.dailyGoalMinutes));
      if (Number.isFinite(mins) && mins >= 5 && mins <= 480) {
        patch.dailyGoalMinutes = mins;
      }
    }

    const [row] = await db
      .update(users)
      .set(patch)
      .where(eq(users.uid, uid))
      .returning();

    return row ? mapUserRow(row) : null;
  } catch (error) {
    console.error('Database profile update failed:', error);
    throw new Error('Failed to update profile settings. Please try again later.', {
      cause: error,
    });
  }
}
