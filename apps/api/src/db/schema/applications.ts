import { APPLICATION_STATUS, CATEGORY, FIELD_TYPE, INVITATION_STATUS, REVIEW_STATUS, SELECTION_LIST } from '@gj/shared';
import { sql } from 'drizzle-orm';
import { boolean, check, index, integer, jsonb, numeric, pgEnum, pgTable, primaryKey, text, unique, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { at, createdAt, id, updatedAt } from './_columns.js';
import { departments, events, files, users } from './core.js';

export const category = pgEnum('category', CATEGORY);
export const fieldType = pgEnum('field_type', FIELD_TYPE);
export const applicationStatus = pgEnum('application_status', APPLICATION_STATUS);
export const reviewStatus = pgEnum('review_status', REVIEW_STATUS);
export const selectionList = pgEnum('selection_list', SELECTION_LIST);
export const invitationStatus = pgEnum('invitation_status', INVITATION_STATUS);

/** Etkinliğe özel ek form alanları. Çekirdek alanlar (ad, numara, transkript…) her başvuruda zorunludur. */
export const formFields = pgTable('form_fields', {
  id: id(),
  eventId: uuid().notNull().references(() => events.id, { onDelete: 'cascade' }),
  key: text().notNull(),
  label: text().notNull(),
  type: fieldType().notNull(),
  isRequired: boolean().notNull().default(false),
  options: jsonb().$type<string[]>().notNull().default([]),
  sortOrder: integer().notNull().default(0),
  isActive: boolean().notNull().default(true),
}, (t) => [unique().on(t.eventId, t.key)]);

/** Kişisel alanlar başvuru anının görüntüsüdür; profil sonradan değişse de başvuru aynı kalır. */
export const applications = pgTable('applications', {
  id: id(),
  eventId: uuid().notNull().references(() => events.id, { onDelete: 'cascade' }),
  applicantId: uuid().notNull().references(() => users.id),
  category: category().notNull(),
  status: applicationStatus().notNull().default('SUBMITTED'),
  fullName: text().notNull(),
  studentNo: text().notNull(),
  email: text().notNull(),
  phone: text().notNull(),
  departmentId: uuid().notNull().references(() => departments.id),
  classYear: integer().notNull(),
  gpa: numeric({ precision: 3, scale: 2, mode: 'number' }).notNull(),
  transcriptFileId: uuid().references(() => files.id, { onDelete: 'set null' }), // saklama süresi dolunca silinir
  githubUsername: text(),
  portfolioUrl: text(),
  answers: jsonb().$type<Record<string, string | string[] | number>>().notNull().default({}),
  priorRejections: integer().notNull().default(0),
  submittedAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  unique('applications_one_per_user').on(t.eventId, t.applicantId),
  unique('applications_one_per_student').on(t.eventId, t.studentNo),
  index().on(t.eventId, t.status, t.category),
  index().on(t.studentNo, t.status),
  check('applications_gpa', sql`${t.gpa} between 0 and 4`),
  check('applications_class_year', sql`${t.classYear} between 1 and 7`),
]);

export const reviewCriteria = pgTable('review_criteria', {
  id: id(),
  eventId: uuid().notNull().references(() => events.id, { onDelete: 'cascade' }),
  name: text().notNull(),
  weight: numeric({ precision: 5, scale: 2, mode: 'number' }).notNull(),
  maxScore: integer().notNull().default(10),
  sortOrder: integer().notNull().default(0),
}, (t) => [unique().on(t.eventId, t.name), check('review_criteria_weight', sql`${t.weight} > 0 and ${t.weight} <= 100`)]);

export const applicationReviews = pgTable('application_reviews', {
  id: id(),
  applicationId: uuid().notNull().references(() => applications.id, { onDelete: 'cascade' }),
  reviewerId: uuid().notNull().references(() => users.id),
  status: reviewStatus().notNull().default('DRAFT'),
  privateNote: text().notNull().default(''),
  submittedAt: at(),
  updatedAt: updatedAt(),
}, (t) => [unique().on(t.applicationId, t.reviewerId), index().on(t.reviewerId, t.status)]);

export const reviewScores = pgTable('review_scores', {
  reviewId: uuid().notNull().references(() => applicationReviews.id, { onDelete: 'cascade' }),
  criterionId: uuid().notNull().references(() => reviewCriteria.id, { onDelete: 'cascade' }),
  score: numeric({ precision: 5, scale: 2, mode: 'number' }).notNull(),
}, (t) => [primaryKey({ columns: [t.reviewId, t.criterionId] }), check('review_scores_min', sql`${t.score} >= 0`)]);

export const selectionResults = pgTable('selection_results', {
  applicationId: uuid().primaryKey().references(() => applications.id, { onDelete: 'cascade' }),
  list: selectionList().notNull(),
  rank: integer().notNull(),
  weightedScore: numeric({ precision: 6, scale: 2, mode: 'number' }).notNull(),
  priorityBonus: numeric({ precision: 5, scale: 2, mode: 'number' }).notNull().default(0),
  isManual: boolean().notNull().default(false),
  manualReason: text(),
  decidedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
  decidedAt: createdAt(),
}, (t) => [check('selection_manual_reason', sql`not ${t.isManual} or length(trim(${t.manualReason})) > 0`)]);

/** confirmed_count yalnızca koşullu UPDATE ile artar; CHECK ikinci güvencedir (AT-02). */
export const quotas = pgTable('quotas', {
  id: id(),
  eventId: uuid().notNull().references(() => events.id, { onDelete: 'cascade' }),
  category: category().notNull(),
  capacity: integer().notNull(),
  confirmedCount: integer().notNull().default(0),
}, (t) => [
  unique().on(t.eventId, t.category),
  check('quotas_not_exceeded', sql`${t.confirmedCount} >= 0 and ${t.confirmedCount} <= ${t.capacity}`),
]);

export const invitations = pgTable('invitations', {
  id: id(),
  applicationId: uuid().notNull().references(() => applications.id, { onDelete: 'cascade' }),
  status: invitationStatus().notNull().default('SENT'),
  sentAt: createdAt(),
  expiresAt: at().notNull(),
  respondedAt: at(),
}, (t) => [
  uniqueIndex('invitations_one_open').on(t.applicationId).where(sql`${t.status} = 'SENT'`),
  index().on(t.status, t.expiresAt),
]);

export const githubCache = pgTable('github_cache', {
  username: text().primaryKey(),
  data: jsonb().$type<{ name: string | null; publicRepos: number; followers: number; repos: { name: string; description: string | null; language: string | null; stars: number; url: string }[] }>().notNull(),
  fetchedAt: createdAt(),
});
