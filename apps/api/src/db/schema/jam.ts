import { AWARD_SOURCE, CREATIVE_TYPE, GAME_STATUS, REVIEW_STATUS, RUN_STATUS, TASK_STATUS, TEAM_CHANGE_ACTION, TICKET_STATUS } from '@gj/shared';
import { sql } from 'drizzle-orm';
import { boolean, check, index, integer, jsonb, numeric, pgEnum, pgTable, primaryKey, text, unique, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { at, createdAt, id, updatedAt } from './_columns.js';
import { category, reviewStatus } from './applications.js';
import { events, files, users } from './core.js';

export const creativeType = pgEnum('creative_type', CREATIVE_TYPE);
export const runStatus = pgEnum('run_status', RUN_STATUS);
export const teamChangeAction = pgEnum('team_change_action', TEAM_CHANGE_ACTION);
export const taskStatus = pgEnum('task_status', TASK_STATUS);
export const ticketStatus = pgEnum('ticket_status', TICKET_STATUS);
export const gameStatus = pgEnum('game_status', GAME_STATUS);
export const awardSource = pgEnum('award_source', AWARD_SOURCE);

export const creativeDefs = pgTable('creative_defs', {
  id: id(),
  eventId: uuid().notNull().references(() => events.id, { onDelete: 'cascade' }),
  label: text().notNull(),
  type: creativeType().notNull(),
  count: integer().notNull().default(1),
  sortOrder: integer().notNull().default(0),
}, (t) => [index().on(t.eventId), check('creative_defs_count', sql`${t.count} between 1 and 10`)]);

export const creativeInputs = pgTable('creative_inputs', {
  id: id(),
  defId: uuid().notNull().references(() => creativeDefs.id, { onDelete: 'cascade' }),
  userId: uuid().notNull().references(() => users.id, { onDelete: 'cascade' }),
  idx: integer().notNull(),
  value: text().notNull(),
  updatedAt: updatedAt(),
}, (t) => [unique().on(t.defId, t.userId, t.idx), index().on(t.userId)]);

export const teams = pgTable('teams', {
  id: id(),
  eventId: uuid().notNull().references(() => events.id, { onDelete: 'cascade' }),
  name: text().notNull(),
  bio: text().notNull().default(''),
  logoFileId: uuid().references(() => files.id),
  githubUrl: text(),
  createdAt: createdAt(),
}, (t) => [unique().on(t.eventId, t.name)]);

/** Yetki her istekte aktif üyelikten (left_at null) türetilir; ayrılan kişi anında erişimini kaybeder (AT-12). */
export const teamMembers = pgTable('team_members', {
  id: id(),
  teamId: uuid().notNull().references(() => teams.id, { onDelete: 'cascade' }),
  eventId: uuid().notNull().references(() => events.id, { onDelete: 'cascade' }),
  userId: uuid().notNull().references(() => users.id),
  role: category().notNull(),
  joinedAt: createdAt(),
  leftAt: at(),
}, (t) => [
  uniqueIndex('team_members_one_active').on(t.eventId, t.userId).where(sql`${t.leftAt} is null`),
  index().on(t.teamId),
]);

export interface TeamDraft { name: string; members: { userId: string; role: 'PROGRAMMER' | 'DESIGNER' }[] }
export const teamRuns = pgTable('team_runs', {
  id: id(),
  eventId: uuid().notNull().references(() => events.id, { onDelete: 'cascade' }),
  seed: integer().notNull(),
  result: jsonb().$type<TeamDraft[]>().notNull(),
  status: runStatus().notNull().default('PREVIEW'),
  createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
  committedAt: at(),
}, (t) => [index().on(t.eventId, t.createdAt)]);

export const teamChanges = pgTable('team_changes', {
  id: id(),
  eventId: uuid().notNull().references(() => events.id, { onDelete: 'cascade' }),
  teamId: uuid().notNull().references(() => teams.id, { onDelete: 'cascade' }),
  userId: uuid().notNull().references(() => users.id),
  action: teamChangeAction().notNull(),
  reason: text().notNull(),
  changedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
}, (t) => [index().on(t.eventId, t.createdAt), check('team_changes_reason', sql`length(trim(${t.reason})) > 0`)]);

export const jamThemes = pgTable('jam_themes', {
  eventId: uuid().primaryKey().references(() => events.id, { onDelete: 'cascade' }),
  title: text().notNull(),
  descriptionMd: text().notNull().default(''),
  revealAt: at().notNull(),
});

export const jamExtensions = pgTable('jam_extensions', {
  id: id(),
  eventId: uuid().notNull().references(() => events.id, { onDelete: 'cascade' }),
  teamId: uuid().references(() => teams.id, { onDelete: 'cascade' }), // null: bütün takımlar
  newDeadline: at().notNull(),
  reason: text().notNull(),
  grantedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
}, (t) => [index().on(t.eventId)]);

export const teamTasks = pgTable('team_tasks', {
  id: id(),
  teamId: uuid().notNull().references(() => teams.id, { onDelete: 'cascade' }),
  title: text().notNull(),
  assigneeId: uuid().references(() => users.id, { onDelete: 'set null' }),
  status: taskStatus().notNull().default('TODO'),
  createdAt: createdAt(),
}, (t) => [index().on(t.teamId)]);

export const devlogs = pgTable('devlogs', {
  id: id(),
  teamId: uuid().notNull().references(() => teams.id, { onDelete: 'cascade' }),
  authorId: uuid().notNull().references(() => users.id),
  title: text().notNull(),
  bodyMd: text().notNull(),
  createdAt: createdAt(),
}, (t) => [index().on(t.teamId, t.createdAt)]);

export const tickets = pgTable('tickets', {
  id: id(),
  teamId: uuid().notNull().references(() => teams.id, { onDelete: 'cascade' }),
  openedBy: uuid().notNull().references(() => users.id),
  assigneeId: uuid().references(() => users.id, { onDelete: 'set null' }),
  subject: text().notNull(),
  status: ticketStatus().notNull().default('OPEN'),
  createdAt: createdAt(),
}, (t) => [index().on(t.teamId), index().on(t.status)]);

export const ticketMessages = pgTable('ticket_messages', {
  id: id(),
  ticketId: uuid().notNull().references(() => tickets.id, { onDelete: 'cascade' }),
  authorId: uuid().notNull().references(() => users.id),
  body: text().notNull(),
  createdAt: createdAt(),
}, (t) => [index().on(t.ticketId, t.createdAt)]);

export const games = pgTable('games', {
  id: id(),
  eventId: uuid().notNull().references(() => events.id, { onDelete: 'cascade' }),
  teamId: uuid().notNull().unique().references(() => teams.id),
  slug: text().notNull().unique(),
  title: text().notNull(),
  descriptionMd: text().notNull().default(''),
  genre: text().notNull().default(''),
  engine: text().notNull().default(''),
  technologies: text().array().notNull().default(sql`'{}'::text[]`),
  howToPlay: text().notNull().default(''),
  videoUrl: text(),
  githubUrl: text(),
  coverFileId: uuid().references(() => files.id),
  screenshotIds: uuid().array().notNull().default(sql`'{}'::uuid[]`),
  credits: jsonb().$type<{ userId: string; role: string }[]>().notNull().default([]),
  status: gameStatus().notNull().default('DRAFT'),
  publishedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
  publishedAt: at(),
  updatedAt: updatedAt(),
}, (t) => [index().on(t.eventId, t.status)]);

export const gameBuilds = pgTable('game_builds', {
  id: id(),
  gameId: uuid().notNull().references(() => games.id, { onDelete: 'cascade' }),
  versionNo: integer().notNull(),
  notes: text().notNull().default(''),
  fileId: uuid().references(() => files.id),
  html5Path: text(), // games alanındaki klasör; doluysa tarayıcıda oynanır
  downloadUrl: text(),
  createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
  isFinal: boolean().notNull().default(false),
  finalizedAt: at(),
}, (t) => [
  unique().on(t.gameId, t.versionNo),
  uniqueIndex('game_builds_one_final').on(t.gameId).where(sql`${t.isFinal}`),
  check('game_builds_source', sql`${t.fileId} is not null or ${t.downloadUrl} is not null`),
]);

// ── Jüri, ödül, oylama ────────────────────────────────────────────────────
export const juryCriteria = pgTable('jury_criteria', {
  id: id(),
  eventId: uuid().notNull().references(() => events.id, { onDelete: 'cascade' }),
  name: text().notNull(),
  minScore: integer().notNull().default(0),
  maxScore: integer().notNull().default(10),
  weight: numeric({ precision: 5, scale: 2, mode: 'number' }).notNull(),
  sortOrder: integer().notNull().default(0),
}, (t) => [
  unique().on(t.eventId, t.name),
  check('jury_criteria_range', sql`${t.minScore} < ${t.maxScore} and ${t.weight} > 0 and ${t.weight} <= 100`),
]);

export const juryEvaluations = pgTable('jury_evaluations', {
  id: id(),
  eventId: uuid().notNull().references(() => events.id, { onDelete: 'cascade' }),
  juryId: uuid().notNull().references(() => users.id),
  gameId: uuid().notNull().references(() => games.id, { onDelete: 'cascade' }),
  status: reviewStatus().notNull().default('DRAFT'),
  feedback: text().notNull().default(''),
  submittedAt: at(),
  updatedAt: updatedAt(),
}, (t) => [unique().on(t.juryId, t.gameId), index().on(t.eventId, t.status)]);

export const juryScores = pgTable('jury_scores', {
  evaluationId: uuid().notNull().references(() => juryEvaluations.id, { onDelete: 'cascade' }),
  criterionId: uuid().notNull().references(() => juryCriteria.id),
  score: numeric({ precision: 5, scale: 2, mode: 'number' }).notNull(),
}, (t) => [primaryKey({ columns: [t.evaluationId, t.criterionId] })]);

export const awardCategories = pgTable('award_categories', {
  id: id(),
  eventId: uuid().notNull().references(() => events.id, { onDelete: 'cascade' }),
  name: text().notNull(),
  source: awardSource().notNull(),
  places: integer().notNull().default(1),
  sortOrder: integer().notNull().default(0),
}, (t) => [unique().on(t.eventId, t.name), check('award_categories_places', sql`${t.places} between 1 and 10`)]);

export const awards = pgTable('awards', {
  id: id(),
  categoryId: uuid().notNull().references(() => awardCategories.id, { onDelete: 'cascade' }),
  gameId: uuid().notNull().references(() => games.id, { onDelete: 'cascade' }),
  place: integer().notNull(),
  score: numeric({ precision: 8, scale: 2, mode: 'number' }),
  note: text().notNull().default(''),
}, (t) => [unique().on(t.categoryId, t.place), unique().on(t.categoryId, t.gameId)]);

export const publicVotes = pgTable('public_votes', {
  id: id(),
  eventId: uuid().notNull().references(() => events.id, { onDelete: 'cascade' }),
  gameId: uuid().notNull().references(() => games.id, { onDelete: 'cascade' }),
  voterId: uuid().notNull().references(() => users.id),
  ipHash: text().notNull(),
  suspicious: boolean().notNull().default(false),
  createdAt: createdAt(),
}, (t) => [unique('public_votes_once').on(t.eventId, t.voterId), index().on(t.gameId), index().on(t.eventId, t.ipHash)]);
