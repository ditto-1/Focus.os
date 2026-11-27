import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import util from 'node:util';
import path from 'node:path';
import fs from 'node:fs';
import { validateEmailFormat } from './emailValidation';

const scryptAsync = util.promisify(crypto.scrypt);

export interface UserRecord {
  id: string;
  username: string;
  name: string;
  email: string;
  password_hash: string;
  password_salt: string;
  study_major: string;
  daily_goal_minutes: number;
  created_at: number;
  updated_at: number;
}

export interface SafeUser {
  id: string;
  username: string;
  name: string;
  email: string;
  studyMajor: string;
  dailyGoalMinutes: number;
  createdAt: number;
}

export interface SessionRecord {
  token: string;
  user_id: string;
  created_at: number;
  expires_at: number;
  user_agent?: string;
}

export interface TaskRecord {
  id: string;
  user_id: string;
  title: string;
  priority: 'urgent' | 'high' | 'normal' | 'low';
  deadline: string;
  estimated_minutes: number;
  remaining_minutes: number | null;
  stamina_points: number;
  completed: number;
  category: 'academic' | 'project' | 'life' | 'wellness';
  status: 'pending' | 'in_progress' | 'interrupted' | 'postponed' | 'completed';
  postpone_count: number;
  last_postponed_at: number | null;
  interrupted_at: number | null;
  actual_minutes_spent: number;
  last_interruption_elapsed: number | null;
  notes: string | null;
  completed_at: number | null;
  created_at: number;
  updated_at: number;
}

export interface SubtaskRecord {
  id: string;
  task_id: string;
  user_id: string;
  title: string;
  estimated_minutes: number;
  stamina_points: number;
  completed: number;
  sort_order: number;
}

export interface RoutineRecord {
  id: string;
  user_id: string;
  title: string;
  time_of_day: 'morning' | 'afternoon' | 'evening';
  icon_name: string;
  streak: number;
  completed_today: number;
  stamina_reward: number;
  created_at: number;
}

export interface CompanionDataRecord {
  user_id: string;
  available_minutes: number;
  pet_data: string;
  activity_log: string;
  scratchpad: string | null;
  archive_retention?: string | null;
  milestone_deadlines?: string | null;
  study_room_theme?: string | null;
  updated_at: number;
}

export interface SpotifyConnectionRecord {
  user_id: string;
  spotify_user_id: string;
  display_name: string | null;
  email: string | null;
  product: string | null;
  avatar_url: string | null;
  access_token: string;
  refresh_token: string | null;
  scope: string | null;
  expires_at: number;
  updated_at: number;
}

// ---------------------------------------------------------------------------
// Security & Cryptographic Helpers using crypto.scrypt
// ---------------------------------------------------------------------------

/**
 * Hash password asynchronously using Node.js crypto.scrypt with a 128-bit random salt
 */
export async function hashPassword(password: string): Promise<{ salt: string; hash: string }> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = (await scryptAsync(password, salt, 64)) as Buffer;
  return { salt, hash: derivedKey.toString('hex') };
}

/**
 * Timing-safe password verification using async crypto.scrypt to protect against timing attacks.
 * Assures constant-time comparison even on mismatching lengths.
 */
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

/**
 * Generate cryptographically random 256-bit raw session token (returned to client)
 */
export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('hex'); // 64 hex characters (256 bits)
}

/**
 * Compute SHA-256 hash of a session token for secure database storage.
 * The database never stores the raw bearer token.
 */
export function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

// ---------------------------------------------------------------------------
// Validation Helpers
// ---------------------------------------------------------------------------

export interface ValidationResult {
  valid: boolean;
  errors: Record<string, string>;
}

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

  const username = typeof body.username === 'string' ? body.username.trim() : '';
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const studyMajor = typeof body.studyMajor === 'string' ? body.studyMajor.trim() : '';
  const dailyGoalMinutes = Number(body.dailyGoalMinutes);

  // Username validation: 3-30 characters, alphanumeric + underscore + hyphen
  const usernameError = validateUsernameFormat(username);
  if (usernameError) {
    errors.username = usernameError;
  }

  // Name validation: 2-50 characters
  if (!name) {
    errors.name = 'Full name is required.';
  } else if (name.length < 2 || name.length > 50) {
    errors.name = 'Name must be between 2 and 50 characters.';
  }

  // Strict email format & disposable/placeholder domain validation
  const emailCheck = validateEmailFormat(email);
  if (!emailCheck.valid) {
    errors.email = emailCheck.error || 'Please provide a valid email address.';
  }

  // Password validation: at least 8 characters
  if (!password) {
    errors.password = 'Password is required.';
  } else if (password.length < 8) {
    errors.password = 'Password must be at least 8 characters long.';
  } else if (password.length > 128) {
    errors.password = 'Password cannot exceed 128 characters.';
  }

  // Optional daily goal validation
  if (body.dailyGoalMinutes !== undefined && (isNaN(dailyGoalMinutes) || dailyGoalMinutes < 5 || dailyGoalMinutes > 720)) {
    errors.dailyGoalMinutes = 'Daily focus goal must be between 5 and 720 minutes.';
  }

  // Optional study major length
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

  const identifier = typeof body.identifier === 'string' ? body.identifier.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';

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
// Database Class
// ---------------------------------------------------------------------------

export class DatabaseService {
  private db: DatabaseSync;
  private didAddMilestoneCol = false;

  constructor(dbPath: string = path.resolve(process.cwd(), 'focus_os.sqlite')) {
    // If directory doesn't exist, create it
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    this.db = new DatabaseSync(dbPath);
    this.initTables();
    this.seedDemoUsers();
  }

  private initTables(): void {
    // Enable WAL mode, foreign keys & busy timeout for safe concurrent writes
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.db.exec('PRAGMA busy_timeout = 5000;');

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        username TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        password_salt TEXT NOT NULL,
        study_major TEXT DEFAULT 'General Studies',
        daily_goal_minutes INTEGER DEFAULT 45,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL,
        user_agent TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
      CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);
    `);

    // Migration safety: if an existing DB had token column instead of token_hash
    try {
      const tableInfo = this.db.prepare("PRAGMA table_info(sessions)").all() as Array<{ name: string }>;
      const hasTokenCol = tableInfo.some((col) => col.name === 'token');
      const hasTokenHashCol = tableInfo.some((col) => col.name === 'token_hash');
      if (hasTokenCol && !hasTokenHashCol) {
        this.db.exec(`
          ALTER TABLE sessions RENAME TO sessions_old;
          CREATE TABLE sessions (
            token_hash TEXT PRIMARY KEY,
            user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            created_at INTEGER NOT NULL,
            expires_at INTEGER NOT NULL,
            user_agent TEXT
          );
          DROP TABLE sessions_old;
        `);
      }
    } catch {
      // Ignore migration errors if table is already current
    }

    this.db.exec(`

      CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        priority TEXT NOT NULL,
        deadline TEXT NOT NULL,
        estimated_minutes INTEGER NOT NULL,
        remaining_minutes INTEGER,
        stamina_points INTEGER NOT NULL DEFAULT 1,
        completed INTEGER NOT NULL DEFAULT 0,
        category TEXT NOT NULL DEFAULT 'academic',
        status TEXT NOT NULL DEFAULT 'pending',
        postpone_count INTEGER NOT NULL DEFAULT 0,
        last_postponed_at INTEGER,
        interrupted_at INTEGER,
        actual_minutes_spent INTEGER NOT NULL DEFAULT 0,
        last_interruption_elapsed INTEGER,
        notes TEXT,
        completed_at INTEGER,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_tasks_user_id ON tasks(user_id);

      CREATE TABLE IF NOT EXISTS subtasks (
        id TEXT PRIMARY KEY,
        task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        estimated_minutes INTEGER NOT NULL DEFAULT 10,
        stamina_points INTEGER NOT NULL DEFAULT 1,
        completed INTEGER NOT NULL DEFAULT 0,
        sort_order INTEGER NOT NULL DEFAULT 0
      );

      CREATE INDEX IF NOT EXISTS idx_subtasks_task_id ON subtasks(task_id);

      CREATE TABLE IF NOT EXISTS routines (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        time_of_day TEXT NOT NULL,
        icon_name TEXT NOT NULL DEFAULT 'sparkles',
        streak INTEGER NOT NULL DEFAULT 0,
        completed_today INTEGER NOT NULL DEFAULT 0,
        stamina_reward INTEGER NOT NULL DEFAULT 1,
        created_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_routines_user_id ON routines(user_id);

      CREATE TABLE IF NOT EXISTS user_companion_data (
        user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        available_minutes INTEGER NOT NULL DEFAULT 30,
        pet_data TEXT NOT NULL,
        activity_log TEXT NOT NULL,
        scratchpad TEXT,
        archive_retention TEXT NOT NULL DEFAULT 'week',
        milestone_deadlines TEXT NOT NULL DEFAULT '[]',
        study_room_theme TEXT NOT NULL DEFAULT 'cozy_loft',
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS oauth_states (
        state TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        redirect_uri TEXT NOT NULL,
        code_verifier TEXT,
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS spotify_connections (
        user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        spotify_user_id TEXT NOT NULL,
        display_name TEXT,
        email TEXT,
        product TEXT,
        avatar_url TEXT,
        access_token TEXT NOT NULL,
        refresh_token TEXT,
        scope TEXT,
        expires_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
    `);

    // Safe column migrations for existing SQLite databases
    try {
      const oauthCols = this.db.prepare('PRAGMA table_info(oauth_states)').all() as Array<{ name: string }>;
      if (!oauthCols.some((c) => c.name === 'code_verifier')) {
        this.db.exec('ALTER TABLE oauth_states ADD COLUMN code_verifier TEXT;');
      }
      const taskCols = this.db.prepare('PRAGMA table_info(tasks)').all() as Array<{ name: string }>;
      if (!taskCols.some((c) => c.name === 'completed_at')) {
        this.db.exec('ALTER TABLE tasks ADD COLUMN completed_at INTEGER;');
      }
      const companionCols = this.db.prepare('PRAGMA table_info(user_companion_data)').all() as Array<{ name: string }>;
      if (!companionCols.some((c) => c.name === 'archive_retention')) {
        this.db.exec("ALTER TABLE user_companion_data ADD COLUMN archive_retention TEXT NOT NULL DEFAULT 'week';");
      }
      if (!companionCols.some((c) => c.name === 'milestone_deadlines')) {
        this.db.exec("ALTER TABLE user_companion_data ADD COLUMN milestone_deadlines TEXT NOT NULL DEFAULT '[]';");
        this.didAddMilestoneCol = true;
      }
      if (!companionCols.some((c) => c.name === 'study_room_theme')) {
        this.db.exec("ALTER TABLE user_companion_data ADD COLUMN study_room_theme TEXT NOT NULL DEFAULT 'cozy_loft';");
      }
    } catch {
      // Ignore if columns already exist
    }
  }

  private async seedDemoUsers(): Promise<void> {
    const demoUsers = [
      {
        id: 'usr-demo-0',
        username: 'student',
        name: 'Taylor Reed (Newbie)',
        email: 'student@study.local',
        password: 'password123',
        studyMajor: 'Cognitive Science & Psychology',
        dailyGoalMinutes: 30,
      },
      {
        id: 'usr-demo-1',
        username: 'alex',
        name: 'Alex Chen',
        email: 'alex@example.com',
        password: 'password123',
        studyMajor: 'Computer Science (B.Tech)',
        dailyGoalMinutes: 60,
      },
      {
        id: 'usr-demo-2',
        username: 'sam',
        name: 'Sam Rivera',
        email: 'sam@example.com',
        password: 'password123',
        studyMajor: 'Design & Engineering',
        dailyGoalMinutes: 45,
      },
    ];

    const checkStmt = this.db.prepare('SELECT id FROM users WHERE id = ?');
    const insertStmt = this.db.prepare(`
      INSERT INTO users (id, username, name, email, password_hash, password_salt, study_major, daily_goal_minutes, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const demo of demoUsers) {
      const existing = checkStmt.get(demo.id);
      if (!existing) {
        const { salt, hash } = await hashPassword(demo.password);
        const now = Date.now();
        insertStmt.run(
          demo.id,
          demo.username,
          demo.name,
          demo.email,
          hash,
          salt,
          demo.studyMajor,
          demo.dailyGoalMinutes,
          now,
          now
        );
      }
    }

    this.seedDemoShowcaseData();
  }

  private seedDemoShowcaseData(): void {
    const now = Date.now();
    const DAY = 24 * 60 * 60 * 1000;

    const toLocalDateStr = (offsetDays: number): string => {
      const d = new Date(now + offsetDays * DAY);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    };

    const countTasksStmt = this.db.prepare('SELECT COUNT(*) as cnt FROM tasks WHERE user_id = ?');
    const checkCompanionStmt = this.db.prepare('SELECT 1 FROM user_companion_data WHERE user_id = ?');

    const alexHasTasks = ((countTasksStmt.get('usr-demo-1') as { cnt: number } | undefined)?.cnt || 0) > 0;
    const alexHasCompanion = Boolean(checkCompanionStmt.get('usr-demo-1'));

    if (!alexHasTasks && !alexHasCompanion) {
      const alexTasks = [
        // NEW / ACTIVE TASKS
        {
          id: 'alex-task-active-1',
          title: 'Finish DBMS B+ Tree Indexing & Lab Report',
          priority: 'urgent',
          deadline: `${toLocalDateStr(0)} 21:00`,
          estimatedMinutes: 45,
          staminaPoints: 3,
          completed: false,
          category: 'academic',
          status: 'pending',
          notes: 'Start Quest to unlock steps and test Zen Mode, or ask AI for + More Steps.',
          createdAt: now - 3 * 60 * 60 * 1000,
          subtasks: [
            { id: 'alex-sub-1', title: 'Sketch B+ Tree leaf node split example', estimatedMinutes: 12, staminaPoints: 1, completed: true },
            { id: 'alex-sub-2', title: 'Write SQL EXPLAIN ANALYZE comparison', estimatedMinutes: 18, staminaPoints: 2, completed: false },
            { id: 'alex-sub-3', title: 'Export benchmark table to lab PDF', estimatedMinutes: 15, staminaPoints: 1, completed: false },
          ],
        },
        {
          id: 'alex-task-interrupted-1',
          title: 'Implement OAuth Token Refresh Middleware',
          priority: 'high',
          deadline: toLocalDateStr(1),
          estimatedMinutes: 40,
          remainingMinutes: 18,
          staminaPoints: 3,
          completed: false,
          category: 'project',
          status: 'interrupted',
          interruptedAt: now - 55 * 60 * 1000,
          actualMinutesSpent: 22,
          lastInterruptionElapsed: 22,
          notes: 'Interrupted mid-sprint with 18m remaining — resume seamlessly right where you left off.',
          createdAt: now - 8 * 60 * 60 * 1000,
          subtasks: [
            { id: 'alex-sub-4', title: 'Inspect token expiry error codes', estimatedMinutes: 10, staminaPoints: 1, completed: true },
            { id: 'alex-sub-5', title: 'Handle silent refresh retry queue', estimatedMinutes: 18, staminaPoints: 2, completed: false },
          ],
        },
        {
          id: 'alex-task-quick-1',
          title: 'Reply to capstone mentor feedback email',
          priority: 'high',
          deadline: `${toLocalDateStr(0)} 18:30`,
          estimatedMinutes: 10,
          staminaPoints: 1,
          completed: false,
          category: 'life',
          status: 'pending',
          notes: 'Quick win for a 15m available window.',
          createdAt: now - 2 * 60 * 60 * 1000,
          subtasks: [],
        },
        {
          id: 'alex-task-upcoming-1',
          title: 'Operating Systems Deadlock & Banker Algorithm Notes',
          priority: 'normal',
          deadline: toLocalDateStr(3),
          estimatedMinutes: 35,
          staminaPoints: 2,
          completed: false,
          category: 'academic',
          status: 'pending',
          notes: 'Calendar date only (optional time omitted). Try clicking Break Down with AI.',
          createdAt: now - 16 * 60 * 60 * 1000,
          subtasks: [],
        },
        {
          id: 'alex-task-postponed-1',
          title: 'Clean mechanical keyboard & organize desk cables',
          priority: 'low',
          deadline: toLocalDateStr(5),
          estimatedMinutes: 15,
          staminaPoints: 1,
          completed: false,
          category: 'wellness',
          status: 'postponed',
          postponeCount: 1,
          lastPostponedAt: now - 5 * 60 * 60 * 1000,
          notes: 'Postponed once earlier today so adaptive scheduler ranks urgent work higher.',
          createdAt: now - 28 * 60 * 60 * 1000,
          subtasks: [],
        },
        // RECENTLY COMPLETED (< 7 DAYS -> Visible in Planner Completed & Archive)
        {
          id: 'alex-task-done-today',
          title: 'Morning Algorithms Warmup: Two-Pointer Problems',
          priority: 'normal',
          deadline: toLocalDateStr(0),
          estimatedMinutes: 25,
          remainingMinutes: 0,
          actualMinutesSpent: 25,
          staminaPoints: 2,
          completed: true,
          completedAt: now - 2 * 60 * 60 * 1000,
          category: 'academic',
          status: 'completed',
          notes: 'Solved 3 medium sliding-window problems.',
          createdAt: now - 5 * 60 * 60 * 1000,
          subtasks: [
            { id: 'alex-sub-6', title: 'Review invariant template', estimatedMinutes: 8, staminaPoints: 1, completed: true },
            { id: 'alex-sub-7', title: 'Submit clean solutions', estimatedMinutes: 17, staminaPoints: 1, completed: true },
          ],
        },
        {
          id: 'alex-task-done-3d',
          title: 'Build SQLite WAL Migration Script',
          priority: 'high',
          deadline: toLocalDateStr(-3),
          estimatedMinutes: 30,
          remainingMinutes: 0,
          actualMinutesSpent: 32,
          staminaPoints: 2,
          completed: true,
          completedAt: now - 3 * DAY,
          category: 'project',
          status: 'completed',
          notes: 'Completed 3 days ago — stays visible in Planner Completed under 1 Week retention.',
          createdAt: now - 4 * DAY,
          subtasks: [],
        },
        // MID-AGE COMPLETED (10-19 DAYS -> Archived under 1 Week, Visible under 1 Month!)
        {
          id: 'alex-task-done-10d',
          title: 'Midterm Computer Networks Packet Lab',
          priority: 'urgent',
          deadline: toLocalDateStr(-10),
          estimatedMinutes: 50,
          remainingMinutes: 0,
          actualMinutesSpent: 48,
          staminaPoints: 3,
          completed: true,
          completedAt: now - 10 * DAY,
          category: 'academic',
          status: 'completed',
          notes: 'Completed 10 days ago — switch Settings > Archive retention between 1 Week & 1 Month to toggle!',
          createdAt: now - 12 * DAY,
          subtasks: [],
        },
        {
          id: 'alex-task-done-19d',
          title: 'Refactor React Timer Hook & Checkpoint Persistence',
          priority: 'high',
          deadline: toLocalDateStr(-19),
          estimatedMinutes: 40,
          remainingMinutes: 0,
          actualMinutesSpent: 40,
          staminaPoints: 3,
          completed: true,
          completedAt: now - 19 * DAY,
          category: 'project',
          status: 'completed',
          notes: 'Completed 19 days ago — hidden on 1 Week retention, shown on 1 Month retention.',
          createdAt: now - 21 * DAY,
          subtasks: [],
        },
        // OLD ARCHIVED COMPLETED TASKS ACROSS MULTIPLE PAST MONTHS
        {
          id: 'alex-task-old-oct-1',
          title: 'Draft Distributed Consensus (Raft) Summary',
          priority: 'high',
          deadline: toLocalDateStr(-36),
          estimatedMinutes: 45,
          remainingMinutes: 0,
          actualMinutesSpent: 45,
          staminaPoints: 3,
          completed: true,
          completedAt: now - 36 * DAY,
          category: 'academic',
          status: 'completed',
          notes: 'Historical task from last month — viewable in Settings > Archive.',
          createdAt: now - 38 * DAY,
          subtasks: [],
        },
        {
          id: 'alex-task-old-oct-2',
          title: 'Submit Hackathon Team Pitch Deck',
          priority: 'urgent',
          deadline: toLocalDateStr(-48),
          estimatedMinutes: 60,
          remainingMinutes: 0,
          actualMinutesSpent: 55,
          staminaPoints: 3,
          completed: true,
          completedAt: now - 48 * DAY,
          category: 'project',
          status: 'completed',
          notes: 'Presented architecture & prototype demo.',
          createdAt: now - 50 * DAY,
          subtasks: [],
        },
        {
          id: 'alex-task-old-sep',
          title: 'Set Up Linux Dotfiles & Pomodoro Workflow',
          priority: 'normal',
          deadline: toLocalDateStr(-72),
          estimatedMinutes: 30,
          remainingMinutes: 0,
          actualMinutesSpent: 30,
          staminaPoints: 2,
          completed: true,
          completedAt: now - 72 * DAY,
          category: 'life',
          status: 'completed',
          notes: 'Archived sprint from 2+ months ago.',
          createdAt: now - 74 * DAY,
          subtasks: [],
        },
        {
          id: 'alex-task-old-aug',
          title: 'Pre-Semester Linear Algebra Refresher',
          priority: 'normal',
          deadline: toLocalDateStr(-105),
          estimatedMinutes: 35,
          remainingMinutes: 0,
          actualMinutesSpent: 35,
          staminaPoints: 2,
          completed: true,
          completedAt: now - 105 * DAY,
          category: 'academic',
          status: 'completed',
          notes: 'Archived sprint from 3+ months ago.',
          createdAt: now - 106 * DAY,
          subtasks: [],
        },
      ];

      this.saveAllUserTasks('usr-demo-1', alexTasks);

      this.saveAllUserRoutines('usr-demo-1', [
        { id: 'alex-rt-1', title: 'Morning Hydration & Desk Reset', timeOfDay: 'morning', iconName: 'droplets', streak: 6, completedToday: true, staminaReward: 1, createdAt: now - 10 * DAY },
        { id: 'alex-rt-2', title: '10-Min LeetCode Warmup', timeOfDay: 'morning', iconName: 'sparkles', streak: 4, completedToday: false, staminaReward: 2, createdAt: now - 10 * DAY },
        { id: 'alex-rt-3', title: 'Afternoon Eye Rest & Stretch', timeOfDay: 'afternoon', iconName: 'sun', streak: 5, completedToday: false, staminaReward: 1, createdAt: now - 10 * DAY },
        { id: 'alex-rt-4', title: 'Evening Shutdown & Tomorrow Top-3', timeOfDay: 'evening', iconName: 'moon', streak: 8, completedToday: false, staminaReward: 2, createdAt: now - 10 * DAY },
      ]);

      this.saveUserCompanionData('usr-demo-1', {
        availableMinutes: 40,
        pet: {
          id: 'sprout',
          name: 'Sprout',
          level: 3,
          exp: 65,
          maxExp: 135,
          mood: 'happy',
          berriesAvailable: 3,
          berriesFed: 5,
          totalWorkExpEarned: 240,
        },
        activityLog: [
          { date: 'Mon', minutesFocused: 65, questsCompleted: 2, level: 3 },
          { date: 'Tue', minutesFocused: 70, questsCompleted: 3, level: 3 },
          { date: 'Wed', minutesFocused: 60, questsCompleted: 2, level: 2 },
          { date: 'Thu', minutesFocused: 75, questsCompleted: 3, level: 3 },
          { date: 'Fri', minutesFocused: 62, questsCompleted: 2, level: 3 },
          { date: 'Sat', minutesFocused: 68, questsCompleted: 2, level: 3 },
          { date: 'Sun (Today)', minutesFocused: 45, questsCompleted: 1, level: 2 },
        ],
        scratchpad:
          '• Showcase Demo (Alex Chen)\n• Active tasks include calendar+time deadlines, subtasks, an interrupted sprint (18m left), and postponed work.\n• Completed tasks span today, 3d, 10d, 19d, and 3+ past months so you can test 1-Week vs 1-Month Archive & Restore in Settings!',
        archiveRetention: 'week',
        milestoneDeadlines: [
          {
            id: 'alex-ms-1',
            title: 'DBMS Quiz 3: B+ Trees & Indexing',
            kind: 'quiz',
            date: toLocalDateStr(1),
            time: '10:30',
            courseOrNote: 'CS301 • Hall B',
            completed: false,
            createdAt: now - 2 * DAY,
          },
          {
            id: 'alex-ms-2',
            title: 'Operating Systems Lab Eval #2',
            kind: 'lab_eval',
            date: toLocalDateStr(4),
            time: '14:00',
            courseOrNote: 'CS304 • Systems Lab 2',
            completed: false,
            createdAt: now - 3 * DAY,
          },
          {
            id: 'alex-ms-3',
            title: 'Computer Networks Midterm Exam',
            kind: 'exam',
            date: toLocalDateStr(8),
            time: '09:00',
            courseOrNote: 'CS308 • Main Auditorium',
            completed: false,
            createdAt: now - 5 * DAY,
          },
          {
            id: 'alex-ms-4',
            title: 'Software Engineering Milestone Demo',
            kind: 'submission',
            date: toLocalDateStr(12),
            time: '16:00',
            courseOrNote: 'CS310 • Live Evaluation',
            completed: false,
            createdAt: now - 4 * DAY,
          },
        ],
      });
    } else if (this.didAddMilestoneCol) {
      this.saveUserCompanionData('usr-demo-1', {
        milestoneDeadlines: [
          {
            id: 'alex-ms-1',
            title: 'DBMS Quiz 3: B+ Trees & Indexing',
            kind: 'quiz',
            date: toLocalDateStr(1),
            time: '10:30',
            courseOrNote: 'CS301 • Hall B',
            completed: false,
            createdAt: now - 2 * DAY,
          },
          {
            id: 'alex-ms-2',
            title: 'Operating Systems Lab Eval #2',
            kind: 'lab_eval',
            date: toLocalDateStr(4),
            time: '14:00',
            courseOrNote: 'CS304 • Systems Lab 2',
            completed: false,
            createdAt: now - 3 * DAY,
          },
          {
            id: 'alex-ms-3',
            title: 'Computer Networks Midterm Exam',
            kind: 'exam',
            date: toLocalDateStr(8),
            time: '09:00',
            courseOrNote: 'CS308 • Main Auditorium',
            completed: false,
            createdAt: now - 5 * DAY,
          },
          {
            id: 'alex-ms-4',
            title: 'Software Engineering Milestone Demo',
            kind: 'submission',
            date: toLocalDateStr(12),
            time: '16:00',
            courseOrNote: 'CS310 • Live Evaluation',
            completed: false,
            createdAt: now - 4 * DAY,
          },
        ],
      });
    }

    const samHasTasks = ((countTasksStmt.get('usr-demo-2') as { cnt: number } | undefined)?.cnt || 0) > 0;
    const samHasCompanion = Boolean(checkCompanionStmt.get('usr-demo-2'));

    if (!samHasTasks && !samHasCompanion) {
      const samTasks = [
        {
          id: 'sam-task-active-1',
          title: 'Prototype Interactive Accessibility Audit Cards',
          priority: 'urgent',
          deadline: `${toLocalDateStr(0)} 20:00`,
          estimatedMinutes: 30,
          staminaPoints: 2,
          completed: false,
          category: 'project',
          status: 'pending',
          notes: 'Focus on contrast ratios and keyboard focus rings.',
          createdAt: now - 4 * 60 * 60 * 1000,
          subtasks: [
            { id: 'sam-sub-1', title: 'Audit palette contrast in WCAG checker', estimatedMinutes: 10, staminaPoints: 1, completed: false },
            { id: 'sam-sub-2', title: 'Refine focus states on pixel buttons', estimatedMinutes: 20, staminaPoints: 2, completed: false },
          ],
        },
        {
          id: 'sam-task-active-2',
          title: 'Sketch Ergonomic Desk Lamp CAD Concept',
          priority: 'normal',
          deadline: toLocalDateStr(2),
          estimatedMinutes: 45,
          staminaPoints: 2,
          completed: false,
          category: 'academic',
          status: 'pending',
          createdAt: now - 12 * 60 * 60 * 1000,
          subtasks: [],
        },
        {
          id: 'sam-task-done-recent',
          title: 'Export Portfolio Case Study Thumbnails',
          priority: 'high',
          deadline: toLocalDateStr(-2),
          estimatedMinutes: 25,
          remainingMinutes: 0,
          actualMinutesSpent: 25,
          staminaPoints: 2,
          completed: true,
          completedAt: now - 2 * DAY,
          category: 'project',
          status: 'completed',
          createdAt: now - 3 * DAY,
          subtasks: [],
        },
        {
          id: 'sam-task-done-14d',
          title: 'User Interview Affinity Mapping Session',
          priority: 'high',
          deadline: toLocalDateStr(-14),
          estimatedMinutes: 40,
          remainingMinutes: 0,
          actualMinutesSpent: 42,
          staminaPoints: 3,
          completed: true,
          completedAt: now - 14 * DAY,
          category: 'academic',
          status: 'completed',
          createdAt: now - 15 * DAY,
          subtasks: [],
        },
        {
          id: 'sam-task-done-42d',
          title: 'Studio Print Typography Specimen Book',
          priority: 'normal',
          deadline: toLocalDateStr(-42),
          estimatedMinutes: 50,
          remainingMinutes: 0,
          actualMinutesSpent: 50,
          staminaPoints: 3,
          completed: true,
          completedAt: now - 42 * DAY,
          category: 'academic',
          status: 'completed',
          createdAt: now - 44 * DAY,
          subtasks: [],
        },
      ];

      this.saveAllUserTasks('usr-demo-2', samTasks);

      this.saveAllUserRoutines('usr-demo-2', [
        { id: 'sam-rt-1', title: '15-Min Morning Sketchbook Warmup', timeOfDay: 'morning', iconName: 'sparkles', streak: 3, completedToday: true, staminaReward: 1, createdAt: now - 7 * DAY },
        { id: 'sam-rt-2', title: 'Midday Walk & Sunlight Break', timeOfDay: 'afternoon', iconName: 'sun', streak: 4, completedToday: false, staminaReward: 1, createdAt: now - 7 * DAY },
      ]);

      this.saveUserCompanionData('usr-demo-2', {
        availableMinutes: 30,
        pet: {
          id: 'lumi',
          name: 'Lumi',
          level: 2,
          exp: 40,
          maxExp: 100,
          mood: 'happy',
          berriesAvailable: 2,
          berriesFed: 3,
          totalWorkExpEarned: 140,
        },
        activityLog: [
          { date: 'Mon', minutesFocused: 45, questsCompleted: 2, level: 2 },
          { date: 'Tue', minutesFocused: 50, questsCompleted: 2, level: 2 },
          { date: 'Wed', minutesFocused: 20, questsCompleted: 1, level: 1 },
          { date: 'Thu', minutesFocused: 55, questsCompleted: 2, level: 2 },
          { date: 'Fri', minutesFocused: 45, questsCompleted: 2, level: 2 },
          { date: 'Sat', minutesFocused: 50, questsCompleted: 2, level: 2 },
          { date: 'Sun (Today)', minutesFocused: 30, questsCompleted: 1, level: 2 },
        ],
        scratchpad:
          '• Showcase Demo (Sam Rivera)\n• Includes active design sprint, 2-day completed task, 14-day task (toggles with Week/Month archive), and 42-day archived project.',
        archiveRetention: 'week',
        milestoneDeadlines: [
          {
            id: 'sam-ms-1',
            title: 'Human Factors Studio Critique',
            kind: 'lab_eval',
            date: toLocalDateStr(3),
            time: '13:30',
            courseOrNote: 'DES204 • Studio C',
            completed: false,
            createdAt: now - 2 * DAY,
          },
          {
            id: 'sam-ms-2',
            title: 'Materials & Statics Written Quiz',
            kind: 'quiz',
            date: toLocalDateStr(6),
            time: '11:00',
            courseOrNote: 'ENG202',
            completed: false,
            createdAt: now - 3 * DAY,
          },
        ],
      });
    } else if (this.didAddMilestoneCol) {
      this.saveUserCompanionData('usr-demo-2', {
        milestoneDeadlines: [
          {
            id: 'sam-ms-1',
            title: 'Human Factors Studio Critique',
            kind: 'lab_eval',
            date: toLocalDateStr(3),
            time: '13:30',
            courseOrNote: 'DES204 • Studio C',
            completed: false,
            createdAt: now - 2 * DAY,
          },
          {
            id: 'sam-ms-2',
            title: 'Materials & Statics Written Quiz',
            kind: 'quiz',
            date: toLocalDateStr(6),
            time: '11:00',
            courseOrNote: 'ENG202',
            completed: false,
            createdAt: now - 3 * DAY,
          },
        ],
      });
    }
  }

  // -------------------------------------------------------------------------
  // User Management
  // -------------------------------------------------------------------------

  public findUserById(id: string): UserRecord | null {
    const stmt = this.db.prepare('SELECT * FROM users WHERE id = ?');
    const row = stmt.get(id);
    return (row as unknown as UserRecord) || null;
  }

  public findUserByUsername(username: string): UserRecord | null {
    const clean = username.trim().toLowerCase();
    const stmt = this.db.prepare('SELECT * FROM users WHERE LOWER(username) = ?');
    const row = stmt.get(clean);
    return (row as unknown as UserRecord) || null;
  }

  public findUserByEmail(email: string): UserRecord | null {
    const clean = email.trim().toLowerCase();
    const stmt = this.db.prepare('SELECT * FROM users WHERE LOWER(email) = ?');
    const row = stmt.get(clean);
    return (row as unknown as UserRecord) || null;
  }

  public isUsernameAvailable(username: string): boolean {
    const clean = username.trim().toLowerCase();
    const stmt = this.db.prepare('SELECT 1 FROM users WHERE LOWER(username) = ?');
    const row = stmt.get(clean);
    return !row;
  }

  public isEmailAvailable(email: string): boolean {
    const clean = email.trim().toLowerCase();
    const stmt = this.db.prepare('SELECT 1 FROM users WHERE LOWER(email) = ?');
    const row = stmt.get(clean);
    return !row;
  }

  public findUserByUsernameOrEmail(identifier: string): UserRecord | null {
    const clean = identifier.trim().toLowerCase();
    const stmt = this.db.prepare('SELECT * FROM users WHERE LOWER(username) = ? OR LOWER(email) = ?');
    const row = stmt.get(clean, clean);
    return (row as unknown as UserRecord) || null;
  }

  public async createUser(params: {
    username: string;
    name: string;
    email: string;
    password: string;
    studyMajor?: string;
    dailyGoalMinutes?: number;
  }): Promise<SafeUser> {
    const id = `usr-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    const cleanUsername = params.username.trim().toLowerCase();
    const cleanEmail = params.email.trim().toLowerCase();
    const { salt, hash } = await hashPassword(params.password);
    const now = Date.now();
    const major = params.studyMajor ? params.studyMajor.trim() : 'General Studies';
    const goal = Number(params.dailyGoalMinutes) || 45;

    const stmt = this.db.prepare(`
      INSERT INTO users (id, username, name, email, password_hash, password_salt, study_major, daily_goal_minutes, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    stmt.run(id, cleanUsername, params.name.trim(), cleanEmail, hash, salt, major, goal, now, now);

    return {
      id,
      username: cleanUsername,
      name: params.name.trim(),
      email: cleanEmail,
      studyMajor: major,
      dailyGoalMinutes: goal,
      createdAt: now,
    };
  }

  public toSafeUser(user: UserRecord): SafeUser {
    return {
      id: user.id,
      username: user.username,
      name: user.name,
      email: user.email,
      studyMajor: user.study_major,
      dailyGoalMinutes: user.daily_goal_minutes,
      createdAt: user.created_at,
    };
  }

  public getDemoUsers(): { username: string; name: string; email: string; studyMajor: string }[] {
    const stmt = this.db.prepare(`
      SELECT username, name, email, study_major as studyMajor
      FROM users
      WHERE id IN ('usr-demo-0', 'usr-demo-1', 'usr-demo-2')
      ORDER BY id ASC
    `);
    return stmt.all() as any[];
  }

  // -------------------------------------------------------------------------
  // Session Management (Token Hashing)
  // -------------------------------------------------------------------------

  public createSession(userId: string, userAgent?: string, durationDays = 30): { token: string; expiresAt: number } {
    const rawToken = generateSessionToken();
    const tokenHash = hashSessionToken(rawToken);
    const now = Date.now();
    const expiresAt = now + durationDays * 24 * 60 * 60 * 1000;

    const stmt = this.db.prepare(`
      INSERT INTO sessions (token_hash, user_id, created_at, expires_at, user_agent)
      VALUES (?, ?, ?, ?, ?)
    `);

    stmt.run(tokenHash, userId, now, expiresAt, userAgent || null);

    return { token: rawToken, expiresAt };
  }

  public validateSession(rawToken: string): SafeUser | null {
    if (!rawToken || typeof rawToken !== 'string') return null;

    const tokenHash = hashSessionToken(rawToken);
    const stmt = this.db.prepare(`
      SELECT s.token_hash, s.expires_at, u.*
      FROM sessions s
      JOIN users u ON s.user_id = u.id
      WHERE s.token_hash = ?
    `);

    const row = stmt.get(tokenHash) as any;
    if (!row) return null;

    const now = Date.now();
    if (row.expires_at < now) {
      // Session expired, delete it using the hash
      this.deleteSession(rawToken);
      return null;
    }

    return {
      id: row.id,
      username: row.username,
      name: row.name,
      email: row.email,
      studyMajor: row.study_major,
      dailyGoalMinutes: row.daily_goal_minutes,
      createdAt: row.created_at,
    };
  }

  public deleteSession(rawToken: string): boolean {
    if (!rawToken) return false;
    const tokenHash = hashSessionToken(rawToken);
    const stmt = this.db.prepare('DELETE FROM sessions WHERE token_hash = ?');
    stmt.run(tokenHash);
    return true;
  }

  public deleteUserSessions(userId: string): void {
    const stmt = this.db.prepare('DELETE FROM sessions WHERE user_id = ?');
    stmt.run(userId);
  }

  public cleanExpiredSessions(): number {
    const now = Date.now();
    const stmt = this.db.prepare('DELETE FROM sessions WHERE expires_at < ?');
    stmt.run(now);
    return 0;
  }

  // -------------------------------------------------------------------------
  // Tasks & Subtasks Management
  // -------------------------------------------------------------------------

  public getUserTasks(userId: string): any[] {
    const taskStmt = this.db.prepare(`
      SELECT * FROM tasks WHERE user_id = ? ORDER BY created_at ASC
    `);
    const subtaskStmt = this.db.prepare(`
      SELECT * FROM subtasks WHERE user_id = ? ORDER BY sort_order ASC
    `);

    const taskRows = taskStmt.all(userId) as unknown as TaskRecord[];
    const subtaskRows = subtaskStmt.all(userId) as unknown as SubtaskRecord[];

    const subtasksByTask = new Map<string, any[]>();
    for (const s of subtaskRows) {
      if (!subtasksByTask.has(s.task_id)) {
        subtasksByTask.set(s.task_id, []);
      }
      subtasksByTask.get(s.task_id)!.push({
        id: s.id,
        title: s.title,
        estimatedMinutes: s.estimated_minutes,
        staminaPoints: s.stamina_points,
        completed: Boolean(s.completed),
      });
    }

    return taskRows.map((t) => ({
      id: t.id,
      title: t.title,
      priority: t.priority,
      deadline: t.deadline,
      estimatedMinutes: t.estimated_minutes,
      remainingMinutes: t.remaining_minutes !== null ? t.remaining_minutes : undefined,
      staminaPoints: t.stamina_points,
      completed: Boolean(t.completed),
      category: t.category,
      status: t.status,
      postponeCount: t.postpone_count,
      lastPostponedAt: t.last_postponed_at !== null ? t.last_postponed_at : undefined,
      interruptedAt: t.interrupted_at !== null ? t.interrupted_at : undefined,
      actualMinutesSpent: t.actual_minutes_spent,
      lastInterruptionElapsed: t.last_interruption_elapsed !== null ? t.last_interruption_elapsed : undefined,
      notes: t.notes !== null ? t.notes : undefined,
      completedAt: t.completed_at !== null && t.completed_at !== undefined ? t.completed_at : undefined,
      createdAt: t.created_at,
      subtasks: subtasksByTask.get(t.id) || [],
    }));
  }

  private writeUserTaskRows(userId: string, task: any): void {
    if (!task || typeof task.id !== 'string' || !task.id.trim() || typeof task.title !== 'string') {
      return;
    }

    // Ownership guard: never overwrite or attach subtasks to another user's task
    const existingTaskOwner = this.db
      .prepare('SELECT user_id FROM tasks WHERE id = ?')
      .get(task.id) as { user_id: string } | undefined;
    if (existingTaskOwner && existingTaskOwner.user_id !== userId) {
      return;
    }

    const now = Date.now();
    const taskStmt = this.db.prepare(`
      INSERT INTO tasks (
        id, user_id, title, priority, deadline, estimated_minutes, remaining_minutes,
        stamina_points, completed, category, status, postpone_count, last_postponed_at,
        interrupted_at, actual_minutes_spent, last_interruption_elapsed, notes, completed_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        priority = excluded.priority,
        deadline = excluded.deadline,
        estimated_minutes = excluded.estimated_minutes,
        remaining_minutes = excluded.remaining_minutes,
        stamina_points = excluded.stamina_points,
        completed = excluded.completed,
        category = excluded.category,
        status = excluded.status,
        postpone_count = excluded.postpone_count,
        last_postponed_at = excluded.last_postponed_at,
        interrupted_at = excluded.interrupted_at,
        actual_minutes_spent = excluded.actual_minutes_spent,
        last_interruption_elapsed = excluded.last_interruption_elapsed,
        notes = excluded.notes,
        completed_at = excluded.completed_at,
        updated_at = excluded.updated_at
      WHERE tasks.user_id = excluded.user_id
    `);

    const resolvedCompletedAt = task.completed ? (task.completedAt || now) : null;

    taskStmt.run(
      task.id,
      userId,
      task.title,
      task.priority || 'normal',
      task.deadline || 'Today',
      task.estimatedMinutes || 25,
      task.remainingMinutes !== undefined ? task.remainingMinutes : null,
      task.staminaPoints || 1,
      task.completed ? 1 : 0,
      task.category || 'academic',
      task.status || (task.completed ? 'completed' : 'pending'),
      task.postponeCount || 0,
      task.lastPostponedAt || null,
      task.interruptedAt || null,
      task.actualMinutesSpent || 0,
      task.lastInterruptionElapsed || null,
      task.notes || null,
      resolvedCompletedAt,
      task.createdAt || now,
      now
    );

    // Sync subtasks safely (handle intra-payload duplicates and cross-user seed ID collisions)
    if (Array.isArray(task.subtasks)) {
      this.db.prepare('DELETE FROM subtasks WHERE task_id = ? AND user_id = ?').run(task.id, userId);

      const findSubStmt = this.db.prepare('SELECT id FROM subtasks WHERE id = ?');
      const subtaskStmt = this.db.prepare(`
        INSERT INTO subtasks (id, task_id, user_id, title, estimated_minutes, stamina_points, completed, sort_order)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);

      const seenIds = new Set<string>();
      task.subtasks.forEach((st: any, idx: number) => {
        if (!st || typeof st.title !== 'string') return;
        let subId =
          typeof st.id === 'string' && st.id.trim()
            ? st.id.trim()
            : `sub-${Date.now()}-${idx}-${crypto.randomBytes(4).toString('hex')}`;

        // Ensure unique within this task's payload and across existing rows (other tasks or users)
        while (seenIds.has(subId) || findSubStmt.get(subId)) {
          subId = `${userId}-${subId}-${idx}-${crypto.randomBytes(3).toString('hex')}`;
        }

        seenIds.add(subId);
        subtaskStmt.run(
          subId,
          task.id,
          userId,
          st.title,
          st.estimatedMinutes || 10,
          st.staminaPoints || 1,
          st.completed ? 1 : 0,
          idx
        );
      });
    }
  }

  public saveUserTask(userId: string, task: any): void {
    const spName = `sp_task_${crypto.randomBytes(4).toString('hex')}`;
    this.db.exec(`SAVEPOINT ${spName}`);
    try {
      this.writeUserTaskRows(userId, task);
      this.db.exec(`RELEASE SAVEPOINT ${spName}`);
    } catch (err) {
      this.db.exec(`ROLLBACK TO SAVEPOINT ${spName}`);
      this.db.exec(`RELEASE SAVEPOINT ${spName}`);
      throw err;
    }
  }

  public deleteUserTask(userId: string, taskId: string): boolean {
    const stmt = this.db.prepare('DELETE FROM tasks WHERE id = ? AND user_id = ?');
    stmt.run(taskId, userId);
    return true;
  }

  public saveAllUserTasks(userId: string, tasks: any[]): void {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const existingIds = new Set(tasks.map((t) => t?.id).filter(Boolean));
      const currentTasks = this.getUserTasks(userId);
      for (const ct of currentTasks) {
        if (!existingIds.has(ct.id)) {
          this.deleteUserTask(userId, ct.id);
        }
      }
      for (const t of tasks) {
        this.writeUserTaskRows(userId, t);
      }
      this.db.exec('COMMIT');
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Ignore rollback error if no active tx
      }
      throw err;
    }
  }

  // -------------------------------------------------------------------------
  // Routines Management
  // -------------------------------------------------------------------------

  public getUserRoutines(userId: string): any[] {
    const stmt = this.db.prepare('SELECT * FROM routines WHERE user_id = ? ORDER BY created_at ASC');
    const rows = stmt.all(userId) as unknown as RoutineRecord[];
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      timeOfDay: r.time_of_day,
      iconName: r.icon_name,
      streak: r.streak,
      completedToday: Boolean(r.completed_today),
      staminaReward: r.stamina_reward,
    }));
  }

  public saveUserRoutine(userId: string, routine: any): void {
    if (!routine || typeof routine.id !== 'string' || !routine.id.trim() || typeof routine.title !== 'string') {
      return;
    }

    const existingOwner = this.db
      .prepare('SELECT user_id FROM routines WHERE id = ?')
      .get(routine.id) as { user_id: string } | undefined;
    if (existingOwner && existingOwner.user_id !== userId) {
      return;
    }

    const stmt = this.db.prepare(`
      INSERT INTO routines (id, user_id, title, time_of_day, icon_name, streak, completed_today, stamina_reward, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        time_of_day = excluded.time_of_day,
        icon_name = excluded.icon_name,
        streak = excluded.streak,
        completed_today = excluded.completed_today,
        stamina_reward = excluded.stamina_reward
      WHERE routines.user_id = excluded.user_id
    `);

    stmt.run(
      routine.id,
      userId,
      routine.title,
      routine.timeOfDay,
      routine.iconName || 'sparkles',
      routine.streak || 0,
      routine.completedToday ? 1 : 0,
      routine.staminaReward || 1,
      routine.createdAt || Date.now()
    );
  }

  public deleteUserRoutine(userId: string, routineId: string): boolean {
    const stmt = this.db.prepare('DELETE FROM routines WHERE id = ? AND user_id = ?');
    stmt.run(routineId, userId);
    return true;
  }

  public saveAllUserRoutines(userId: string, routines: any[]): void {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const existingIds = new Set(routines.map((r) => r?.id).filter(Boolean));
      const current = this.getUserRoutines(userId);
      for (const cr of current) {
        if (!existingIds.has(cr.id)) {
          this.deleteUserRoutine(userId, cr.id);
        }
      }
      for (const r of routines) {
        this.saveUserRoutine(userId, r);
      }
      this.db.exec('COMMIT');
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Ignore rollback error if no active tx
      }
      throw err;
    }
  }

  // -------------------------------------------------------------------------
  // User Companion State (Pet, Activity Log, Available Window, Scratchpad)
  // -------------------------------------------------------------------------

  public getUserCompanionData(userId: string): any | null {
    const stmt = this.db.prepare('SELECT * FROM user_companion_data WHERE user_id = ?');
    const row = stmt.get(userId) as CompanionDataRecord | undefined;
    if (!row) return null;

    try {
      let milestoneDeadlines: any[] = [];
      try {
        const parsed = row.milestone_deadlines ? JSON.parse(row.milestone_deadlines) : [];
        if (Array.isArray(parsed)) milestoneDeadlines = parsed;
      } catch {
        milestoneDeadlines = [];
      }

      const allowedThemes = new Set([
        'cozy_loft',
        'rainy_cafe',
        'greenhouse',
        'arcane_library',
        'space_observatory',
      ]);

      return {
        availableMinutes: row.available_minutes,
        pet: JSON.parse(row.pet_data),
        activityLog: JSON.parse(row.activity_log),
        scratchpad: row.scratchpad,
        archiveRetention: row.archive_retention === 'month' ? 'month' : 'week',
        milestoneDeadlines,
        studyRoomTheme:
          typeof row.study_room_theme === 'string' && allowedThemes.has(row.study_room_theme)
            ? row.study_room_theme
            : 'cozy_loft',
      };
    } catch {
      return null;
    }
  }

  public saveUserCompanionData(
    userId: string,
    data: {
      availableMinutes?: number;
      pet?: any;
      activityLog?: any[];
      scratchpad?: string;
      archiveRetention?: 'week' | 'month';
      milestoneDeadlines?: any[];
      studyRoomTheme?: string;
    }
  ): void {
    const now = Date.now();
    const existing = this.getUserCompanionData(userId);

    const availableMinutes =
      data.availableMinutes !== undefined ? data.availableMinutes : (existing?.availableMinutes ?? 30);
    const petStr = data.pet
      ? JSON.stringify(data.pet)
      : JSON.stringify(
          existing?.pet || {
            id: 'sprout',
            name: 'Sprout',
            level: 0,
            exp: 0,
            maxExp: 30,
            mood: 'sleeping',
            berriesAvailable: 0,
            berriesFed: 0,
            totalWorkExpEarned: 0,
          }
        );
    const actStr = data.activityLog ? JSON.stringify(data.activityLog) : JSON.stringify(existing?.activityLog || []);
    const scratch = data.scratchpad !== undefined ? data.scratchpad : (existing?.scratchpad ?? '');
    const archiveRetention =
      data.archiveRetention === 'month' || data.archiveRetention === 'week'
        ? data.archiveRetention
        : (existing?.archiveRetention ?? 'week');
    const allowedThemes = new Set([
      'cozy_loft',
      'rainy_cafe',
      'greenhouse',
      'arcane_library',
      'space_observatory',
    ]);
    const studyRoomTheme =
      typeof data.studyRoomTheme === 'string' && allowedThemes.has(data.studyRoomTheme)
        ? data.studyRoomTheme
        : (existing?.studyRoomTheme ?? 'cozy_loft');
    const allowedKinds = new Set(['exam', 'lab_eval', 'quiz', 'submission', 'other']);
    const sanitizedMilestones = Array.isArray(data.milestoneDeadlines)
      ? data.milestoneDeadlines
          .slice(0, 200)
          .filter((m) => m && typeof m.title === 'string' && m.title.trim() && typeof m.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(m.date.trim()))
          .map((m) => ({
            id: typeof m.id === 'string' && m.id.trim() ? m.id.trim().slice(0, 80) : `ms-${now}-${Math.random().toString(36).slice(2, 6)}`,
            title: m.title.trim().slice(0, 160),
            kind: allowedKinds.has(m.kind) ? m.kind : 'other',
            date: m.date.trim(),
            time: typeof m.time === 'string' && /^\d{2}:\d{2}$/.test(m.time.trim()) ? m.time.trim() : undefined,
            courseOrNote: typeof m.courseOrNote === 'string' && m.courseOrNote.trim() ? m.courseOrNote.trim().slice(0, 120) : undefined,
            completed: Boolean(m.completed),
            archivedAt: typeof m.archivedAt === 'number' && Number.isFinite(m.archivedAt) ? m.archivedAt : undefined,
            createdAt: typeof m.createdAt === 'number' && Number.isFinite(m.createdAt) ? m.createdAt : now,
          }))
      : null;

    const milestonesStr = sanitizedMilestones
      ? JSON.stringify(sanitizedMilestones)
      : JSON.stringify(existing?.milestoneDeadlines || []);

    const stmt = this.db.prepare(`
      INSERT INTO user_companion_data (user_id, available_minutes, pet_data, activity_log, scratchpad, archive_retention, milestone_deadlines, study_room_theme, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET
        available_minutes = excluded.available_minutes,
        pet_data = excluded.pet_data,
        activity_log = excluded.activity_log,
        scratchpad = excluded.scratchpad,
        archive_retention = excluded.archive_retention,
        milestone_deadlines = excluded.milestone_deadlines,
        study_room_theme = excluded.study_room_theme,
        updated_at = excluded.updated_at
    `);

    stmt.run(userId, availableMinutes, petStr, actStr, scratch, archiveRetention, milestonesStr, studyRoomTheme, now);
  }

  // -------------------------------------------------------------------------
  // Spotify OAuth State & Connection Management
  // -------------------------------------------------------------------------

  public createOAuthState(
    userId: string,
    redirectUri: string,
    codeVerifier?: string,
    ttlMs = 10 * 60 * 1000
  ): string {
    const now = Date.now();
    this.db.prepare('DELETE FROM oauth_states WHERE expires_at < ?').run(now);
    const state = crypto.randomBytes(24).toString('hex');
    this.db
      .prepare(
        'INSERT INTO oauth_states (state, user_id, redirect_uri, code_verifier, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .run(state, userId, redirectUri, codeVerifier ?? null, now, now + ttlMs);
    return state;
  }

  public consumeOAuthState(state: string): { userId: string; redirectUri: string; codeVerifier?: string } | null {
    if (!state || typeof state !== 'string') return null;
    const row = this.db
      .prepare('SELECT state, user_id, redirect_uri, code_verifier, expires_at FROM oauth_states WHERE state = ?')
      .get(state) as
      | { state: string; user_id: string; redirect_uri: string; code_verifier: string | null; expires_at: number }
      | undefined;
    if (!row) return null;
    this.db.prepare('DELETE FROM oauth_states WHERE state = ?').run(state);
    if (row.expires_at < Date.now()) {
      return null;
    }
    return {
      userId: row.user_id,
      redirectUri: row.redirect_uri,
      codeVerifier: row.code_verifier || undefined,
    };
  }

  public saveSpotifyConnection(
    userId: string,
    conn: {
      spotifyUserId: string;
      displayName?: string | null;
      email?: string | null;
      product?: string | null;
      avatarUrl?: string | null;
      accessToken: string;
      refreshToken?: string | null;
      scope?: string | null;
      expiresAt: number;
    }
  ): void {
    const now = Date.now();
    this.db
      .prepare(
        `
        INSERT INTO spotify_connections (
          user_id, spotify_user_id, display_name, email, product, avatar_url,
          access_token, refresh_token, scope, expires_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET
          spotify_user_id = excluded.spotify_user_id,
          display_name = excluded.display_name,
          email = excluded.email,
          product = excluded.product,
          avatar_url = excluded.avatar_url,
          access_token = excluded.access_token,
          refresh_token = COALESCE(excluded.refresh_token, spotify_connections.refresh_token),
          scope = excluded.scope,
          expires_at = excluded.expires_at,
          updated_at = excluded.updated_at
      `
      )
      .run(
        userId,
        conn.spotifyUserId,
        conn.displayName ?? null,
        conn.email ?? null,
        conn.product ?? null,
        conn.avatarUrl ?? null,
        conn.accessToken,
        conn.refreshToken ?? null,
        conn.scope ?? null,
        conn.expiresAt,
        now
      );
  }

  public getSpotifyConnection(userId: string): SpotifyConnectionRecord | null {
    const row = this.db
      .prepare('SELECT * FROM spotify_connections WHERE user_id = ?')
      .get(userId) as SpotifyConnectionRecord | undefined;
    return row || null;
  }

  public updateSpotifyTokens(
    userId: string,
    tokens: { accessToken: string; refreshToken?: string | null; expiresAt: number }
  ): void {
    const now = Date.now();
    this.db
      .prepare(
        `
        UPDATE spotify_connections
        SET access_token = ?,
            refresh_token = COALESCE(?, refresh_token),
            expires_at = ?,
            updated_at = ?
        WHERE user_id = ?
      `
      )
      .run(tokens.accessToken, tokens.refreshToken ?? null, tokens.expiresAt, now, userId);
  }

  public deleteSpotifyConnection(userId: string): void {
    this.db.prepare('DELETE FROM spotify_connections WHERE user_id = ?').run(userId);
  }
}

// Global singleton instance
let dbInstance: DatabaseService | null = null;

export function getDatabase(): DatabaseService {
  if (!dbInstance) {
    dbInstance = new DatabaseService();
  }
  return dbInstance;
}
