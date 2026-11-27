import { relations } from 'drizzle-orm';
import { bigint, boolean, integer, pgTable, text } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  uid: text('uid').primaryKey(),
  firebaseUid: text('firebase_uid').unique(),
  username: text('username').notNull().unique(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  photoUrl: text('photo_url'),
  passwordHash: text('password_hash'),
  passwordSalt: text('password_salt'),
  authProvider: text('auth_provider').notNull().default('password'),
  studyMajor: text('study_major').notNull().default('General Studies'),
  dailyGoalMinutes: integer('daily_goal_minutes').notNull().default(45),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const sessions = pgTable('sessions', {
  tokenHash: text('token_hash').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => users.uid, { onDelete: 'cascade' }),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  expiresAt: bigint('expires_at', { mode: 'number' }).notNull(),
  userAgent: text('user_agent'),
});

export const tasks = pgTable('tasks', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => users.uid, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  priority: text('priority').notNull().default('normal'),
  deadline: text('deadline').notNull().default('Today'),
  estimatedMinutes: integer('estimated_minutes').notNull().default(25),
  remainingMinutes: integer('remaining_minutes'),
  staminaPoints: integer('stamina_points').notNull().default(1),
  completed: boolean('completed').notNull().default(false),
  category: text('category').notNull().default('academic'),
  status: text('status').notNull().default('pending'),
  postponeCount: integer('postpone_count').notNull().default(0),
  lastPostponedAt: bigint('last_postponed_at', { mode: 'number' }),
  interruptedAt: bigint('interrupted_at', { mode: 'number' }),
  actualMinutesSpent: integer('actual_minutes_spent').notNull().default(0),
  lastInterruptionElapsed: integer('last_interruption_elapsed'),
  notes: text('notes'),
  completedAt: bigint('completed_at', { mode: 'number' }),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const subtasks = pgTable('subtasks', {
  id: text('id').primaryKey(),
  taskId: text('task_id')
    .notNull()
    .references(() => tasks.id, { onDelete: 'cascade' }),
  userId: text('user_id')
    .notNull()
    .references(() => users.uid, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  estimatedMinutes: integer('estimated_minutes').notNull().default(10),
  staminaPoints: integer('stamina_points').notNull().default(1),
  completed: boolean('completed').notNull().default(false),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const routines = pgTable('routines', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => users.uid, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  timeOfDay: text('time_of_day').notNull(),
  iconName: text('icon_name').notNull().default('sparkles'),
  streak: integer('streak').notNull().default(0),
  completedToday: boolean('completed_today').notNull().default(false),
  staminaReward: integer('stamina_reward').notNull().default(1),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
});

export const userCompanionData = pgTable('user_companion_data', {
  userId: text('user_id')
    .primaryKey()
    .references(() => users.uid, { onDelete: 'cascade' }),
  availableMinutes: integer('available_minutes').notNull().default(30),
  petData: text('pet_data').notNull(),
  activityLog: text('activity_log').notNull(),
  scratchpad: text('scratchpad').notNull().default(''),
  archiveRetention: text('archive_retention').notNull().default('week'),
  milestoneDeadlines: text('milestone_deadlines').notNull().default('[]'),
  studyRoomTheme: text('study_room_theme').notNull().default('cozy_loft'),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const spotifyConnections = pgTable('spotify_connections', {
  userId: text('user_id')
    .primaryKey()
    .references(() => users.uid, { onDelete: 'cascade' }),
  spotifyUserId: text('spotify_user_id').notNull(),
  displayName: text('display_name'),
  email: text('email'),
  product: text('product'),
  avatarUrl: text('avatar_url'),
  accessToken: text('access_token').notNull(),
  refreshToken: text('refresh_token'),
  scope: text('scope'),
  expiresAt: bigint('expires_at', { mode: 'number' }).notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const oauthStates = pgTable('oauth_states', {
  state: text('state').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => users.uid, { onDelete: 'cascade' }),
  redirectUri: text('redirect_uri').notNull(),
  codeVerifier: text('code_verifier'),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  expiresAt: bigint('expires_at', { mode: 'number' }).notNull(),
});

export const usersRelations = relations(users, ({ many, one }) => ({
  sessions: many(sessions),
  tasks: many(tasks),
  subtasks: many(subtasks),
  routines: many(routines),
  companionData: one(userCompanionData, {
    fields: [users.uid],
    references: [userCompanionData.userId],
  }),
  spotifyConnection: one(spotifyConnections, {
    fields: [users.uid],
    references: [spotifyConnections.userId],
  }),
  oauthStates: many(oauthStates),
}));

export const sessionsRelations = relations(sessions, ({ one }) => ({
  user: one(users, {
    fields: [sessions.userId],
    references: [users.uid],
  }),
}));

export const tasksRelations = relations(tasks, ({ one, many }) => ({
  user: one(users, {
    fields: [tasks.userId],
    references: [users.uid],
  }),
  subtasks: many(subtasks),
}));

export const subtasksRelations = relations(subtasks, ({ one }) => ({
  task: one(tasks, {
    fields: [subtasks.taskId],
    references: [tasks.id],
  }),
  user: one(users, {
    fields: [subtasks.userId],
    references: [users.uid],
  }),
}));

export const routinesRelations = relations(routines, ({ one }) => ({
  user: one(users, {
    fields: [routines.userId],
    references: [users.uid],
  }),
}));

export const userCompanionDataRelations = relations(userCompanionData, ({ one }) => ({
  user: one(users, {
    fields: [userCompanionData.userId],
    references: [users.uid],
  }),
}));

export const spotifyConnectionsRelations = relations(spotifyConnections, ({ one }) => ({
  user: one(users, {
    fields: [spotifyConnections.userId],
    references: [users.uid],
  }),
}));

export const oauthStatesRelations = relations(oauthStates, ({ one }) => ({
  user: one(users, {
    fields: [oauthStates.userId],
    references: [users.uid],
  }),
}));
