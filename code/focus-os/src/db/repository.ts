import crypto from 'node:crypto';
import { and, asc, eq, inArray, lt } from 'drizzle-orm';
import { db } from './index.ts';
import {
  oauthStates,
  routines,
  spotifyConnections,
  subtasks,
  tasks,
  userCompanionData,
} from './schema.ts';

const ALLOWED_STUDY_ROOM_THEMES = new Set([
  'cozy_loft',
  'rainy_cafe',
  'greenhouse',
  'arcane_library',
  'space_observatory',
]);

const ALLOWED_MILESTONE_KINDS = new Set([
  'exam',
  'lab_eval',
  'quiz',
  'submission',
  'other',
]);

// ---------------------------------------------------------------------------
// Tasks & Subtasks
// ---------------------------------------------------------------------------

export async function getUserTasks(userId: string, database: typeof db = db): Promise<any[]> {
  try {
    const [taskRows, subtaskRows] = await Promise.all([
      database
        .select()
        .from(tasks)
        .where(eq(tasks.userId, userId))
        .orderBy(asc(tasks.createdAt)),
      database
        .select()
        .from(subtasks)
        .where(eq(subtasks.userId, userId))
        .orderBy(asc(subtasks.sortOrder)),
    ]);

    const subtasksByTask = new Map<string, any[]>();
    for (const s of subtaskRows) {
      if (!subtasksByTask.has(s.taskId)) {
        subtasksByTask.set(s.taskId, []);
      }
      subtasksByTask.get(s.taskId)!.push({
        id: s.id,
        title: s.title,
        estimatedMinutes: s.estimatedMinutes,
        staminaPoints: s.staminaPoints,
        completed: Boolean(s.completed),
      });
    }

    return taskRows.map((t) => ({
      id: t.id,
      title: t.title,
      priority: t.priority,
      deadline: t.deadline,
      estimatedMinutes: t.estimatedMinutes,
      remainingMinutes: t.remainingMinutes !== null ? t.remainingMinutes : undefined,
      staminaPoints: t.staminaPoints,
      completed: Boolean(t.completed),
      category: t.category,
      status: t.status,
      postponeCount: t.postponeCount,
      lastPostponedAt: t.lastPostponedAt !== null ? t.lastPostponedAt : undefined,
      interruptedAt: t.interruptedAt !== null ? t.interruptedAt : undefined,
      actualMinutesSpent: t.actualMinutesSpent,
      lastInterruptionElapsed:
        t.lastInterruptionElapsed !== null ? t.lastInterruptionElapsed : undefined,
      notes: t.notes !== null ? t.notes : undefined,
      completedAt: t.completedAt !== null ? t.completedAt : undefined,
      createdAt: t.createdAt,
      subtasks: subtasksByTask.get(t.id) || [],
    }));
  } catch (error) {
    console.error('Database query getUserTasks failed:', error);
    throw new Error('Failed to load tasks from database.', { cause: error });
  }
}

export async function saveAllUserTasks(userId: string, incomingTasks: any[], database: typeof db=db): Promise<void> {
  try {
    await database.transaction(async (tx) => {
      const now = Date.now();
      const validTasks = incomingTasks.filter(
        (t) => t && typeof t.id === 'string' && t.id.trim() && typeof t.title === 'string'
      );
      const keepIds = new Set(validTasks.map((t) => t.id.trim()));

      const existingRows = await tx
        .select({ id: tasks.id })
        .from(tasks)
        .where(eq(tasks.userId, userId));

      const toDelete = existingRows
        .map((r) => r.id)
        .filter((id) => !keepIds.has(id));

      if (toDelete.length > 0) {
        await tx
          .delete(tasks)
          .where(and(eq(tasks.userId, userId), inArray(tasks.id, toDelete)));
      }

      for (const task of validTasks) {
        const taskId = task.id.trim();

        // Ownership guard: never overwrite another user's task ID
        const [ownerRow] = await tx
          .select({ userId: tasks.userId })
          .from(tasks)
          .where(eq(tasks.id, taskId));
        if (ownerRow && ownerRow.userId !== userId) {
          continue;
        }

        const resolvedCompletedAt = task.completed ? task.completedAt || now : null;
        await tx
          .insert(tasks)
          .values({
            id: taskId,
            userId,
            title: task.title,
            priority: task.priority || 'normal',
            deadline: task.deadline || 'Today',
            estimatedMinutes: Number(task.estimatedMinutes) || 25,
            remainingMinutes:
              task.remainingMinutes !== undefined && task.remainingMinutes !== null
                ? Number(task.remainingMinutes)
                : null,
            staminaPoints: Number(task.staminaPoints) || 1,
            completed: Boolean(task.completed),
            category: task.category || 'academic',
            status: task.status || (task.completed ? 'completed' : 'pending'),
            postponeCount: Number(task.postponeCount) || 0,
            lastPostponedAt: task.lastPostponedAt || null,
            interruptedAt: task.interruptedAt || null,
            actualMinutesSpent: Number(task.actualMinutesSpent) || 0,
            lastInterruptionElapsed:
              task.lastInterruptionElapsed !== undefined && task.lastInterruptionElapsed !== null
                ? Number(task.lastInterruptionElapsed)
                : null,
            notes: task.notes || null,
            completedAt: resolvedCompletedAt,
            createdAt: Number(task.createdAt) || now,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: tasks.id,
            set: {
              title: task.title,
              priority: task.priority || 'normal',
              deadline: task.deadline || 'Today',
              estimatedMinutes: Number(task.estimatedMinutes) || 25,
              remainingMinutes:
                task.remainingMinutes !== undefined && task.remainingMinutes !== null
                  ? Number(task.remainingMinutes)
                  : null,
              staminaPoints: Number(task.staminaPoints) || 1,
              completed: Boolean(task.completed),
              category: task.category || 'academic',
              status: task.status || (task.completed ? 'completed' : 'pending'),
              postponeCount: Number(task.postponeCount) || 0,
              lastPostponedAt: task.lastPostponedAt || null,
              interruptedAt: task.interruptedAt || null,
              actualMinutesSpent: Number(task.actualMinutesSpent) || 0,
              lastInterruptionElapsed:
                task.lastInterruptionElapsed !== undefined && task.lastInterruptionElapsed !== null
                  ? Number(task.lastInterruptionElapsed)
                  : null,
              notes: task.notes || null,
              completedAt: resolvedCompletedAt,
              updatedAt: now,
            },
          });

        if (Array.isArray(task.subtasks)) {
          await tx
            .delete(subtasks)
            .where(and(eq(subtasks.taskId, taskId), eq(subtasks.userId, userId)));

          const seenSubIds = new Set<string>();
          const rowsToInsert: (typeof subtasks.$inferInsert)[] = [];

          for (let idx = 0; idx < task.subtasks.length; idx++) {
            const st = task.subtasks[idx];
            if (!st || typeof st.title !== 'string') continue;

            let subId =
              typeof st.id === 'string' && st.id.trim()
                ? st.id.trim()
                : `sub-${Date.now()}-${idx}-${crypto.randomBytes(4).toString('hex')}`;

            while (seenSubIds.has(subId)) {
              subId = `${userId}-${subId}-${idx}-${crypto.randomBytes(3).toString('hex')}`;
            }

            const [existingSub] = await tx
              .select({ id: subtasks.id })
              .from(subtasks)
              .where(eq(subtasks.id, subId));

            if (existingSub) {
              subId = `${userId}-${subId}-${idx}-${crypto.randomBytes(3).toString('hex')}`;
            }

            seenSubIds.add(subId);
            rowsToInsert.push({
              id: subId,
              taskId,
              userId,
              title: st.title,
              estimatedMinutes: Number(st.estimatedMinutes) || 10,
              staminaPoints: Number(st.staminaPoints) || 1,
              completed: Boolean(st.completed),
              sortOrder: idx,
            });
          }

          if (rowsToInsert.length > 0) {
            await tx.insert(subtasks).values(rowsToInsert);
          }
        }
      }
    });
  } catch (error) {
    console.error('Database query saveAllUserTasks failed:', error);
    throw new Error('Failed to save tasks to database.', { cause: error });
  }
}

// ---------------------------------------------------------------------------
// Routines
// ---------------------------------------------------------------------------

export async function getUserRoutines(userId: string): Promise<any[]> {
  try {
    const rows = await db
      .select()
      .from(routines)
      .where(eq(routines.userId, userId))
      .orderBy(asc(routines.createdAt));

    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      timeOfDay: r.timeOfDay,
      iconName: r.iconName,
      streak: r.streak,
      completedToday: Boolean(r.completedToday),
      staminaReward: r.staminaReward,
    }));
  } catch (error) {
    console.error('Database query getUserRoutines failed:', error);
    throw new Error('Failed to load routines from database.', { cause: error });
  }
}

export async function saveAllUserRoutines(userId: string, incomingRoutines: any[]): Promise<void> {
  try {
    await db.transaction(async (tx) => {
      const now = Date.now();
      const validRoutines = incomingRoutines.filter(
        (r) => r && typeof r.id === 'string' && r.id.trim() && typeof r.title === 'string'
      );
      const keepIds = new Set(validRoutines.map((r) => r.id.trim()));

      const existingRows = await tx
        .select({ id: routines.id })
        .from(routines)
        .where(eq(routines.userId, userId));

      const toDelete = existingRows
        .map((r) => r.id)
        .filter((id) => !keepIds.has(id));

      if (toDelete.length > 0) {
        await tx
          .delete(routines)
          .where(and(eq(routines.userId, userId), inArray(routines.id, toDelete)));
      }

      for (const routine of validRoutines) {
        const routineId = routine.id.trim();
        const [ownerRow] = await tx
          .select({ userId: routines.userId })
          .from(routines)
          .where(eq(routines.id, routineId));
        if (ownerRow && ownerRow.userId !== userId) {
          continue;
        }

        await tx
          .insert(routines)
          .values({
            id: routineId,
            userId,
            title: routine.title,
            timeOfDay: routine.timeOfDay || 'morning',
            iconName: routine.iconName || 'sparkles',
            streak: Number(routine.streak) || 0,
            completedToday: Boolean(routine.completedToday),
            staminaReward: Number(routine.staminaReward) || 1,
            createdAt: Number(routine.createdAt) || now,
          })
          .onConflictDoUpdate({
            target: routines.id,
            set: {
              title: routine.title,
              timeOfDay: routine.timeOfDay || 'morning',
              iconName: routine.iconName || 'sparkles',
              streak: Number(routine.streak) || 0,
              completedToday: Boolean(routine.completedToday),
              staminaReward: Number(routine.staminaReward) || 1,
            },
          });
      }
    });
  } catch (error) {
    console.error('Database query saveAllUserRoutines failed:', error);
    throw new Error('Failed to save routines to database.', { cause: error });
  }
}

// ---------------------------------------------------------------------------
// Companion State
// ---------------------------------------------------------------------------

export async function getUserCompanionData(userId: string, database: typeof db = db): Promise<any | null> {
  try {
    const [row] = await database
      .select()
      .from(userCompanionData)
      .where(eq(userCompanionData.userId, userId));

    if (!row) return null;

    let milestoneDeadlines: any[] = [];
    try {
      const parsed = row.milestoneDeadlines ? JSON.parse(row.milestoneDeadlines) : [];
      if (Array.isArray(parsed)) milestoneDeadlines = parsed;
    } catch {
      milestoneDeadlines = [];
    }

    return {
      availableMinutes: row.availableMinutes,
      pet: JSON.parse(row.petData),
      activityLog: JSON.parse(row.activityLog),
      scratchpad: row.scratchpad,
      archiveRetention: row.archiveRetention === 'month' ? 'month' : 'week',
      milestoneDeadlines,
      studyRoomTheme: ALLOWED_STUDY_ROOM_THEMES.has(row.studyRoomTheme)
        ? row.studyRoomTheme
        : 'cozy_loft',
    };
  } catch (error) {
    console.error('Database query getUserCompanionData failed:', error);
    throw new Error('Failed to load companion state from database.', { cause: error });
  }
}

export async function saveUserCompanionData(
  userId: string,
  data: {
    availableMinutes?: number;
    pet?: any;
    activityLog?: any[];
    scratchpad?: string;
    archiveRetention?: 'week' | 'month';
    milestoneDeadlines?: any[];
    studyRoomTheme?: string;
  },
  database: typeof db = db
): Promise<void> {
  try {
    const now = Date.now();
    const existing = await getUserCompanionData(userId, database);

    const availableMinutes =
      data.availableMinutes !== undefined
        ? Number(data.availableMinutes) || 30
        : (existing?.availableMinutes ?? 30);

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

    const actStr = data.activityLog
      ? JSON.stringify(data.activityLog)
      : JSON.stringify(existing?.activityLog || []);

    const scratchpad =
      data.scratchpad !== undefined ? String(data.scratchpad) : (existing?.scratchpad ?? '');

    const archiveRetention =
      data.archiveRetention === 'month' || data.archiveRetention === 'week'
        ? data.archiveRetention
        : (existing?.archiveRetention ?? 'week');

    const studyRoomTheme =
      typeof data.studyRoomTheme === 'string' && ALLOWED_STUDY_ROOM_THEMES.has(data.studyRoomTheme)
        ? data.studyRoomTheme
        : (existing?.studyRoomTheme ?? 'cozy_loft');

    const sanitizedMilestones = Array.isArray(data.milestoneDeadlines)
      ? data.milestoneDeadlines
          .slice(0, 200)
          .filter(
            (m) =>
              m &&
              typeof m.title === 'string' &&
              m.title.trim() &&
              typeof m.date === 'string' &&
              /^\d{4}-\d{2}-\d{2}$/.test(m.date.trim())
          )
          .map((m) => ({
            id:
              typeof m.id === 'string' && m.id.trim()
                ? m.id.trim().slice(0, 80)
                : `ms-${now}-${Math.random().toString(36).slice(2, 6)}`,
            title: m.title.trim().slice(0, 160),
            kind: ALLOWED_MILESTONE_KINDS.has(m.kind) ? m.kind : 'other',
            date: m.date.trim(),
            time:
              typeof m.time === 'string' && /^\d{2}:\d{2}$/.test(m.time.trim())
                ? m.time.trim()
                : undefined,
            courseOrNote:
              typeof m.courseOrNote === 'string' && m.courseOrNote.trim()
                ? m.courseOrNote.trim().slice(0, 120)
                : undefined,
            completed: Boolean(m.completed),
            archivedAt:
              typeof m.archivedAt === 'number' && Number.isFinite(m.archivedAt)
                ? m.archivedAt
                : undefined,
            createdAt:
              typeof m.createdAt === 'number' && Number.isFinite(m.createdAt)
                ? m.createdAt
                : now,
          }))
      : null;

    const milestonesStr = sanitizedMilestones
      ? JSON.stringify(sanitizedMilestones)
      : JSON.stringify(existing?.milestoneDeadlines || []);

    await database
      .insert(userCompanionData)
      .values({
        userId,
        availableMinutes,
        petData: petStr,
        activityLog: actStr,
        scratchpad,
        archiveRetention,
        milestoneDeadlines: milestonesStr,
        studyRoomTheme,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: userCompanionData.userId,
        set: {
          availableMinutes,
          petData: petStr,
          activityLog: actStr,
          scratchpad,
          archiveRetention,
          milestoneDeadlines: milestonesStr,
          studyRoomTheme,
          updatedAt: now,
        },
      });
  } catch (error) {
    console.error('Database query saveUserCompanionData failed:', error);
    throw new Error('Failed to save companion state to database.', { cause: error });
  }
}

// ---------------------------------------------------------------------------
// Spotify OAuth State & Connection Management
// ---------------------------------------------------------------------------

export async function createOAuthState(
  userId: string,
  redirectUri: string,
  codeVerifier?: string,
  ttlMs = 10 * 60 * 1000
): Promise<string> {
  try {
    const now = Date.now();
    await db.delete(oauthStates).where(lt(oauthStates.expiresAt, now));
    const state = crypto.randomBytes(24).toString('hex');
    await db.insert(oauthStates).values({
      state,
      userId,
      redirectUri,
      codeVerifier: codeVerifier ?? null,
      createdAt: now,
      expiresAt: now + ttlMs,
    });
    return state;
  } catch (error) {
    console.error('Database query createOAuthState failed:', error);
    throw new Error('Failed to initialize Spotify authorization state.', { cause: error });
  }
}


export async function consumeOAuthState(
  state: string
): Promise<{ userId: string; redirectUri: string; codeVerifier?: string } | null> {
  if (!state || typeof state !== 'string') return null;

  try {
    const [row] = await db
      .delete(oauthStates)
      .where(eq(oauthStates.state, state))
      .returning();

    if (!row || row.expiresAt < Date.now()) {
      return null;
    }

    return {
      userId: row.userId,
      redirectUri: row.redirectUri,
      codeVerifier: row.codeVerifier || undefined,
    };
  } catch (error) {
    console.error('Database query consumeOAuthState failed:', error);
    throw new Error('Failed to verify Spotify authorization state.', { cause: error });
  }
}


export async function saveSpotifyConnection(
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
): Promise<void> {
  try {
    const now = Date.now();
    const existing = await getSpotifyConnection(userId);
    const resolvedRefreshToken = conn.refreshToken ?? existing?.refreshToken ?? null;

    await db
      .insert(spotifyConnections)
      .values({
        userId,
        spotifyUserId: conn.spotifyUserId,
        displayName: conn.displayName ?? null,
        email: conn.email ?? null,
        product: conn.product ?? null,
        avatarUrl: conn.avatarUrl ?? null,
        accessToken: conn.accessToken,
        refreshToken: resolvedRefreshToken,
        scope: conn.scope ?? null,
        expiresAt: conn.expiresAt,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: spotifyConnections.userId,
        set: {
          spotifyUserId: conn.spotifyUserId,
          displayName: conn.displayName ?? null,
          email: conn.email ?? null,
          product: conn.product ?? null,
          avatarUrl: conn.avatarUrl ?? null,
          accessToken: conn.accessToken,
          refreshToken: resolvedRefreshToken,
          scope: conn.scope ?? null,
          expiresAt: conn.expiresAt,
          updatedAt: now,
        },
      });
  } catch (error) {
    console.error('Database query saveSpotifyConnection failed:', error);
    throw new Error('Failed to save Spotify connection.', { cause: error });
  }
}

export async function getSpotifyConnection(userId: string) {
  try {
    const [row] = await db
      .select()
      .from(spotifyConnections)
      .where(eq(spotifyConnections.userId, userId));
    return row || null;
  } catch (error) {
    console.error('Database query getSpotifyConnection failed:', error);
    throw new Error('Failed to load Spotify connection.', { cause: error });
  }
}

export async function updateSpotifyTokens(
  userId: string,
  tokens: { accessToken: string; refreshToken?: string | null; expiresAt: number }
): Promise<void> {
  try {
    const now = Date.now();
    const existing = await getSpotifyConnection(userId);
    await db
      .update(spotifyConnections)
      .set({
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken ?? existing?.refreshToken ?? null,
        expiresAt: tokens.expiresAt,
        updatedAt: now,
      })
      .where(eq(spotifyConnections.userId, userId));
  } catch (error) {
    console.error('Database query updateSpotifyTokens failed:', error);
    throw new Error('Failed to refresh Spotify tokens.', { cause: error });
  }
}

export async function deleteSpotifyConnection(userId: string): Promise<void> {
  try {
    await db
      .delete(spotifyConnections)
      .where(eq(spotifyConnections.userId, userId));
  } catch (error) {
    console.error('Database query deleteSpotifyConnection failed:', error);
    throw new Error('Failed to disconnect Spotify.', { cause: error });
  }
}
