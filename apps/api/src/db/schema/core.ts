import {
  EVENT_ROLE, EVENT_STATUS, FILE_BUCKET, JOB_STATUS, OUTBOX_STATUS, PHASE_TYPE, THEME_STATUS, TOKEN_PURPOSE,
  type EventSettings, type ThemeLayout, type ThemeTokens,
} from '@gj/shared';
import { sql } from 'drizzle-orm';
import { bigint, boolean, check, index, integer, jsonb, pgEnum, pgTable, text, unique, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { at, createdAt, id, updatedAt } from './_columns.js';

export const eventStatus = pgEnum('event_status', EVENT_STATUS);
export const phaseType = pgEnum('phase_type', PHASE_TYPE);
export const themeStatus = pgEnum('theme_status', THEME_STATUS);
export const eventRole = pgEnum('event_role', EVENT_ROLE);
export const tokenPurpose = pgEnum('token_purpose', TOKEN_PURPOSE);
export const fileBucket = pgEnum('file_bucket', FILE_BUCKET);
export const outboxStatus = pgEnum('outbox_status', OUTBOX_STATUS);
export const jobStatus = pgEnum('job_status', JOB_STATUS);

// ── Kimlik ────────────────────────────────────────────────────────────────
export const faculties = pgTable('faculties', { id: id(), name: text().notNull().unique(), isActive: boolean().notNull().default(true) });

export const departments = pgTable('departments', {
  id: id(),
  facultyId: uuid().notNull().references(() => faculties.id),
  name: text().notNull(),
  isActive: boolean().notNull().default(true),
}, (t) => [unique().on(t.facultyId, t.name)]);

export const users = pgTable('users', {
  id: id(),
  email: text().notNull().unique(),
  passwordHash: text(), // null: hesap henüz etkinleştirilmedi
  fullName: text().notNull(),
  phone: text(),
  studentNo: text().unique(),
  departmentId: uuid().references(() => departments.id),
  classYear: integer(),
  githubUsername: text(),
  portfolioUrl: text(),
  isActive: boolean().notNull().default(true),
  isSystemAdmin: boolean().notNull().default(false),
  mustChangePassword: boolean().notNull().default(false),
  emailVerifiedAt: at(),
  lastLoginAt: at(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [check('users_email_lower', sql`${t.email} = lower(${t.email})`)]);

export const sessions = pgTable('sessions', {
  id: id(),
  userId: uuid().notNull().references(() => users.id, { onDelete: 'cascade' }),
  tokenHash: text().notNull().unique(),
  csrfToken: text().notNull(),
  userAgent: text(),
  createdAt: createdAt(),
  lastSeenAt: createdAt(),
  expiresAt: at().notNull(),
  revokedAt: at(),
}, (t) => [index().on(t.userId).where(sql`${t.revokedAt} is null`)]);

export const authTokens = pgTable('auth_tokens', {
  id: id(),
  userId: uuid().references(() => users.id, { onDelete: 'cascade' }),
  email: text().notNull(),
  purpose: tokenPurpose().notNull(),
  tokenHash: text().notNull(),
  attempts: integer().notNull().default(0),
  createdAt: createdAt(),
  expiresAt: at().notNull(),
  usedAt: at(),
}, (t) => [index().on(t.tokenHash), index().on(t.email, t.purpose)]);

export const loginAttempts = pgTable('login_attempts', {
  id: id(),
  email: text().notNull(),
  ipHash: text().notNull(),
  success: boolean().notNull(),
  createdAt: createdAt(),
}, (t) => [index().on(t.email, t.createdAt), index().on(t.ipHash, t.createdAt)]);

// ── Dosyalar ──────────────────────────────────────────────────────────────
export const files = pgTable('files', {
  id: id(),
  bucket: fileBucket().notNull(),
  objectKey: text().notNull().unique(),
  originalName: text().notNull(),
  mime: text().notNull(),
  sizeBytes: bigint({ mode: 'number' }).notNull(),
  sha256: text().notNull(),
  ownerId: uuid().references(() => users.id, { onDelete: 'set null' }),
  thumbKey: text(),
  createdAt: createdAt(),
}, (t) => [index().on(t.ownerId), check('files_size_positive', sql`${t.sizeBytes} > 0`)]);

// ── Etkinlik ──────────────────────────────────────────────────────────────
export const events = pgTable('events', {
  id: id(),
  slug: text().notNull().unique(),
  name: text().notNull(),
  year: integer().notNull(),
  status: eventStatus().notNull().default('DRAFT'),
  summary: text().notNull().default(''),
  descriptionMd: text().notNull().default(''),
  rulesMd: text().notNull().default(''),
  location: text().notNull().default(''),
  contactEmail: text().notNull().default(''),
  settings: jsonb().$type<EventSettings>().notNull(),
  copiedFromId: uuid(),
  publishedAt: at(),
  archivedAt: at(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  index().on(t.status, t.year),
  check('events_slug_format', sql`${t.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`),
]);

export const eventPhases = pgTable('event_phases', {
  id: id(),
  eventId: uuid().notNull().references(() => events.id, { onDelete: 'cascade' }),
  type: phaseType().notNull(),
  startsAt: at().notNull(),
  endsAt: at().notNull(),
}, (t) => [unique().on(t.eventId, t.type), check('event_phases_order', sql`${t.endsAt} > ${t.startsAt}`)]);

/** Yayınlanan sürüm değişmez; düzenleme yeni taslak açar. Tetikleyici: drizzle/0001_guards.sql */
export const eventThemes = pgTable('event_themes', {
  id: id(),
  eventId: uuid().notNull().references(() => events.id, { onDelete: 'cascade' }),
  version: integer().notNull(),
  status: themeStatus().notNull().default('DRAFT'),
  tokens: jsonb().$type<ThemeTokens>().notNull(),
  layout: jsonb().$type<ThemeLayout>().notNull(),
  logoFileId: uuid().references(() => files.id),
  coverFileId: uuid().references(() => files.id),
  createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
  publishedAt: at(),
}, (t) => [
  unique().on(t.eventId, t.version),
  uniqueIndex('event_themes_one_live').on(t.eventId).where(sql`${t.status} in ('PUBLISHED', 'FROZEN')`),
  uniqueIndex('event_themes_one_draft').on(t.eventId).where(sql`${t.status} = 'DRAFT'`),
]);

export const faqItems = pgTable('faq_items', {
  id: id(),
  eventId: uuid().notNull().references(() => events.id, { onDelete: 'cascade' }),
  question: text().notNull(),
  answerMd: text().notNull(),
  sortOrder: integer().notNull().default(0),
}, (t) => [index().on(t.eventId, t.sortOrder)]);

export const memberships = pgTable('memberships', {
  id: id(),
  eventId: uuid().notNull().references(() => events.id, { onDelete: 'cascade' }),
  userId: uuid().notNull().references(() => users.id, { onDelete: 'cascade' }),
  role: eventRole().notNull(),
  grantedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
  showOnSite: boolean().notNull().default(false),
  publicTitle: text(),
  publicBio: text(),
  photoFileId: uuid().references(() => files.id),
  createdAt: createdAt(),
  revokedAt: at(),
}, (t) => [
  uniqueIndex('memberships_active_role').on(t.eventId, t.userId, t.role).where(sql`${t.revokedAt} is null`),
  index().on(t.userId).where(sql`${t.revokedAt} is null`),
]);

// ── Denetim, e-posta kuyruğu, arka plan işleri ────────────────────────────
export const auditLogs = pgTable('audit_logs', {
  id: id(),
  actorId: uuid().references(() => users.id, { onDelete: 'set null' }),
  eventId: uuid().references(() => events.id, { onDelete: 'cascade' }),
  action: text().notNull(),
  entityType: text().notNull(),
  entityId: text(),
  detail: jsonb().$type<Record<string, unknown>>(),
  requestId: text(),
  createdAt: createdAt(),
}, (t) => [index().on(t.eventId, t.createdAt), index().on(t.entityType, t.entityId)]);

export const emailTemplates = pgTable('email_templates', {
  id: id(),
  eventId: uuid().references(() => events.id, { onDelete: 'cascade' }), // null: sistem varsayılanı
  key: text().notNull(),
  subject: text().notNull(),
  body: text().notNull(),
  updatedAt: updatedAt(),
}, (t) => [unique('email_templates_scope').on(t.eventId, t.key).nullsNotDistinct()]);

export const emailOutbox = pgTable('email_outbox', {
  id: id(),
  eventId: uuid().references(() => events.id, { onDelete: 'cascade' }),
  toEmail: text().notNull(),
  templateKey: text().notNull(),
  subject: text().notNull(),
  body: text().notNull(),
  dedupeKey: text().unique(),
  relatedType: text(),
  relatedId: uuid(),
  status: outboxStatus().notNull().default('PENDING'),
  attempts: integer().notNull().default(0),
  nextAttemptAt: createdAt(),
  lastError: text(),
  createdAt: createdAt(),
  sentAt: at(),
}, (t) => [index().on(t.status, t.nextAttemptAt), index().on(t.relatedType, t.relatedId)]);

export const jobs = pgTable('jobs', {
  id: id(),
  kind: text().notNull(),
  payload: jsonb().$type<Record<string, unknown>>().notNull().default({}),
  dedupeKey: text().unique(),
  status: jobStatus().notNull().default('PENDING'),
  attempts: integer().notNull().default(0),
  runAt: createdAt(),
  lastError: text(),
  createdAt: createdAt(),
  finishedAt: at(),
}, (t) => [index().on(t.status, t.runAt)]);
