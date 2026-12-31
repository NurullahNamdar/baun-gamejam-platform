import {
  BUDGET_DIRECTION, CERTIFICATE_STATUS, CERTIFICATE_TYPE, MEDIA_KIND, MODERATION, REPORT_STATUS, SUPPORT_KIND, VISIBILITY,
} from '@gj/shared';
import { sql } from 'drizzle-orm';
import { boolean, check, date, index, integer, jsonb, pgEnum, pgTable, primaryKey, text, unique, uuid } from 'drizzle-orm/pg-core';
import { at, createdAt, id } from './_columns.js';
import { eventRole, events, files, users } from './core.js';
import { awards, taskStatus, teams } from './jam.js';

export const mediaKind = pgEnum('media_kind', MEDIA_KIND);
export const visibility = pgEnum('visibility', VISIBILITY);
export const moderation = pgEnum('moderation', MODERATION);
export const reportStatus = pgEnum('report_status', REPORT_STATUS);
export const certificateType = pgEnum('certificate_type', CERTIFICATE_TYPE);
export const certificateStatus = pgEnum('certificate_status', CERTIFICATE_STATUS);
export const supportKind = pgEnum('support_kind', SUPPORT_KIND);
export const budgetDirection = pgEnum('budget_direction', BUDGET_DIRECTION);

export const announcements = pgTable('announcements', {
  id: id(),
  eventId: uuid().references(() => events.id, { onDelete: 'cascade' }),
  title: text().notNull(),
  body: text().notNull(),
  targetRoles: eventRole().array().notNull(),
  publishAt: createdAt(),
  sendEmail: boolean().notNull().default(false),
  dispatchedAt: at(),
  createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
}, (t) => [index().on(t.eventId, t.publishAt)]);

export const notifications = pgTable('notifications', {
  id: id(),
  userId: uuid().notNull().references(() => users.id, { onDelete: 'cascade' }),
  title: text().notNull(),
  body: text().notNull().default(''),
  link: text(),
  dedupeKey: text(),
  createdAt: createdAt(),
  readAt: at(),
}, (t) => [unique().on(t.userId, t.dedupeKey), index().on(t.userId, t.readAt, t.createdAt)]);

export const mediaAlbums = pgTable('media_albums', {
  id: id(),
  eventId: uuid().notNull().references(() => events.id, { onDelete: 'cascade' }),
  title: text().notNull(),
  createdAt: createdAt(),
}, (t) => [unique().on(t.eventId, t.title)]);

export const mediaItems = pgTable('media_items', {
  id: id(),
  eventId: uuid().notNull().references(() => events.id, { onDelete: 'cascade' }),
  albumId: uuid().references(() => mediaAlbums.id, { onDelete: 'set null' }),
  uploaderId: uuid().references(() => users.id, { onDelete: 'set null' }),
  kind: mediaKind().notNull(),
  fileId: uuid().notNull().references(() => files.id),
  caption: text().notNull().default(''),
  altText: text().notNull().default(''),
  visibility: visibility().notNull().default('EVENT'),
  moderation: moderation().notNull().default('VISIBLE'),
  createdAt: createdAt(),
}, (t) => [index().on(t.eventId, t.moderation, t.createdAt)]);

export const mediaLikes = pgTable('media_likes', {
  itemId: uuid().notNull().references(() => mediaItems.id, { onDelete: 'cascade' }),
  userId: uuid().notNull().references(() => users.id, { onDelete: 'cascade' }),
}, (t) => [primaryKey({ columns: [t.itemId, t.userId] })]);

export const mediaComments = pgTable('media_comments', {
  id: id(),
  itemId: uuid().notNull().references(() => mediaItems.id, { onDelete: 'cascade' }),
  authorId: uuid().notNull().references(() => users.id),
  body: text().notNull(),
  moderation: moderation().notNull().default('VISIBLE'),
  createdAt: createdAt(),
}, (t) => [index().on(t.itemId, t.createdAt)]);

export const mediaTags = pgTable('media_tags', {
  id: id(),
  itemId: uuid().notNull().references(() => mediaItems.id, { onDelete: 'cascade' }),
  userId: uuid().references(() => users.id, { onDelete: 'cascade' }),
  teamId: uuid().references(() => teams.id, { onDelete: 'cascade' }),
}, (t) => [
  unique().on(t.itemId, t.userId, t.teamId).nullsNotDistinct(),
  check('media_tags_target', sql`(${t.userId} is null) <> (${t.teamId} is null)`),
]);

export const contentReports = pgTable('content_reports', {
  id: id(),
  itemId: uuid().notNull().references(() => mediaItems.id, { onDelete: 'cascade' }),
  commentId: uuid().references(() => mediaComments.id, { onDelete: 'cascade' }),
  reporterId: uuid().notNull().references(() => users.id),
  reason: text().notNull(),
  status: reportStatus().notNull().default('OPEN'),
  resolvedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
}, (t) => [unique().on(t.itemId, t.commentId, t.reporterId).nullsNotDistinct(), index().on(t.status)]);

/** Metin izinli değişkenler içerir: {{ad}} {{etkinlik}} {{tarih}} {{odul}} {{oyun}}. minAttendance null ise devam aranmaz. */
export const certificateTemplates = pgTable('certificate_templates', {
  id: id(),
  eventId: uuid().notNull().references(() => events.id, { onDelete: 'cascade' }),
  type: certificateType().notNull(),
  title: text().notNull(),
  body: text().notNull(),
  signatory: text().notNull().default(''),
  minAttendance: integer(),
  requireFinalBuild: boolean().notNull().default(false),
}, (t) => [unique().on(t.eventId, t.type)]);

export const certificates = pgTable('certificates', {
  id: id(),
  eventId: uuid().notNull().references(() => events.id, { onDelete: 'cascade' }),
  userId: uuid().notNull().references(() => users.id),
  type: certificateType().notNull(),
  awardId: uuid().references(() => awards.id, { onDelete: 'set null' }),
  serialNo: text().notNull().unique(),
  verifyCode: text().notNull().unique(),
  status: certificateStatus().notNull().default('VALID'),
  snapshot: jsonb().$type<{ name: string; title: string; body: string; signatory: string }>().notNull(),
  issuedAt: createdAt(),
  revokedAt: at(),
  revokeReason: text(),
}, (t) => [
  unique('certificates_once').on(t.eventId, t.userId, t.type, t.awardId).nullsNotDistinct(),
  check('certificates_revoke_reason', sql`${t.status} = 'VALID' or length(trim(${t.revokeReason})) > 0`),
]);

export const sponsors = pgTable('sponsors', {
  id: id(),
  eventId: uuid().notNull().references(() => events.id, { onDelete: 'cascade' }),
  name: text().notNull(),
  url: text(),
  tier: text().notNull().default('Destekçi'),
  logoFileId: uuid().references(() => files.id),
  supportKind: supportKind().notNull(),
  amountKurus: integer().notNull().default(0),
  supportNote: text().notNull().default(''),
  sortOrder: integer().notNull().default(0),
}, (t) => [unique().on(t.eventId, t.name), check('sponsors_amount', sql`${t.amountKurus} >= 0`)]);

/** Sponsor nakdi ve hakediş maliyeti burada tekrar edilmez; rapor sorgusu onları kaynağından toplar. */
export const budgetEntries = pgTable('budget_entries', {
  id: id(),
  eventId: uuid().notNull().references(() => events.id, { onDelete: 'cascade' }),
  direction: budgetDirection().notNull(),
  category: text().notNull(),
  amountKurus: integer().notNull(),
  entryDate: date().notNull(),
  description: text().notNull().default(''),
  createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
}, (t) => [index().on(t.eventId, t.entryDate), check('budget_entries_amount', sql`${t.amountKurus} > 0`)]);

export const equipment = pgTable('equipment', {
  id: id(),
  name: text().notNull(),
  kind: text().notNull(),
  serialNo: text().notNull().unique(),
  isActive: boolean().notNull().default(true),
});

/** Aynı ekipmanın çakışan tahsisi EXCLUDE kısıtıyla engellenir (0001_guards.sql). */
export const equipmentAssignments = pgTable('equipment_assignments', {
  id: id(),
  equipmentId: uuid().notNull().references(() => equipment.id),
  eventId: uuid().notNull().references(() => events.id, { onDelete: 'cascade' }),
  teamId: uuid().references(() => teams.id, { onDelete: 'set null' }),
  workspace: text().notNull().default(''),
  fromAt: at().notNull(),
  toAt: at().notNull(),
}, (t) => [index().on(t.eventId), check('equipment_assignments_order', sql`${t.toAt} > ${t.fromAt}`)]);

export const mealPlans = pgTable('meal_plans', {
  id: id(),
  eventId: uuid().notNull().references(() => events.id, { onDelete: 'cascade' }),
  day: date().notNull(),
  meal: text().notNull(),
  headcount: integer().notNull(),
  note: text().notNull().default(''),
}, (t) => [unique().on(t.eventId, t.day, t.meal), check('meal_plans_headcount', sql`${t.headcount} > 0`)]);

export const orgTasks = pgTable('org_tasks', {
  id: id(),
  eventId: uuid().notNull().references(() => events.id, { onDelete: 'cascade' }),
  title: text().notNull(),
  assigneeId: uuid().references(() => users.id, { onDelete: 'set null' }),
  status: taskStatus().notNull().default('TODO'),
  dueOn: date(),
  createdAt: createdAt(),
}, (t) => [index().on(t.eventId, t.status)]);
