import { ATTENDANCE_METHOD, ATTENDANCE_STATUS, DURATION_STATUS, MATERIAL_TYPE, PAYOUT_STATUS, SESSION_STATUS, STAFF_ROLE } from '@gj/shared';
import { sql } from 'drizzle-orm';
import { check, date, index, integer, pgEnum, pgTable, text, unique, uuid } from 'drizzle-orm/pg-core';
import { at, createdAt, id, updatedAt } from './_columns.js';
import { events, files, users } from './core.js';

export const sessionStatus = pgEnum('session_status', SESSION_STATUS);
export const staffRole = pgEnum('staff_role', STAFF_ROLE);
export const durationStatus = pgEnum('duration_status', DURATION_STATUS);
export const materialType = pgEnum('material_type', MATERIAL_TYPE);
export const attendanceStatus = pgEnum('attendance_status', ATTENDANCE_STATUS);
export const attendanceMethod = pgEnum('attendance_method', ATTENDANCE_METHOD);
export const payoutStatus = pgEnum('payout_status', PAYOUT_STATUS);

export const trainings = pgTable('trainings', {
  id: id(),
  eventId: uuid().notNull().references(() => events.id, { onDelete: 'cascade' }),
  title: text().notNull(),
  descriptionMd: text().notNull().default(''),
  location: text().notNull().default(''),
  startsAt: at().notNull(),
  endsAt: at().notNull(),
  status: sessionStatus().notNull().default('SCHEDULED'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [index().on(t.eventId, t.startsAt), check('trainings_order', sql`${t.endsAt} > ${t.startsAt}`)]);

export const trainingStaff = pgTable('training_staff', {
  id: id(),
  trainingId: uuid().notNull().references(() => trainings.id, { onDelete: 'cascade' }),
  userId: uuid().notNull().references(() => users.id),
  role: staffRole().notNull(),
  actualMinutes: integer(),
  durationStatus: durationStatus().notNull().default('NOT_SUBMITTED'),
  approvedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
  approvedAt: at(),
}, (t) => [
  unique().on(t.trainingId, t.userId),
  index().on(t.userId),
  check('training_staff_minutes', sql`${t.actualMinutes} is null or ${t.actualMinutes} between 1 and 1440`),
]);

export const materials = pgTable('materials', {
  id: id(),
  trainingId: uuid().notNull().references(() => trainings.id, { onDelete: 'cascade' }),
  uploadedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
  type: materialType().notNull(),
  title: text().notNull(),
  fileId: uuid().references(() => files.id),
  url: text(),
  createdAt: createdAt(),
}, (t) => [index().on(t.trainingId), check('materials_source', sql`(${t.fileId} is null) <> (${t.url} is null)`)]);

export const trainingQuestions = pgTable('training_questions', {
  id: id(),
  trainingId: uuid().notNull().references(() => trainings.id, { onDelete: 'cascade' }),
  askedBy: uuid().notNull().references(() => users.id),
  body: text().notNull(),
  answer: text(),
  answeredBy: uuid().references(() => users.id, { onDelete: 'set null' }),
  answeredAt: at(),
  createdAt: createdAt(),
}, (t) => [index().on(t.trainingId, t.createdAt)]);

export const trainingFeedback = pgTable('training_feedback', {
  id: id(),
  trainingId: uuid().notNull().references(() => trainings.id, { onDelete: 'cascade' }),
  userId: uuid().notNull().references(() => users.id),
  rating: integer().notNull(),
  comment: text().notNull().default(''),
  createdAt: createdAt(),
}, (t) => [unique().on(t.trainingId, t.userId), check('training_feedback_rating', sql`${t.rating} between 1 and 5`)]);

export const qrWindows = pgTable('qr_windows', {
  id: id(),
  trainingId: uuid().notNull().references(() => trainings.id, { onDelete: 'cascade' }),
  openedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
  opensAt: createdAt(),
  closesAt: at().notNull(),
}, (t) => [index().on(t.trainingId, t.closesAt)]);

export const attendance = pgTable('attendance', {
  id: id(),
  trainingId: uuid().notNull().references(() => trainings.id, { onDelete: 'cascade' }),
  userId: uuid().notNull().references(() => users.id),
  status: attendanceStatus().notNull(),
  method: attendanceMethod().notNull(),
  checkedInAt: at(),
  recordedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
  note: text().notNull().default(''),
  createdAt: createdAt(),
}, (t) => [unique('attendance_once').on(t.trainingId, t.userId), index().on(t.userId)]);

export const attendanceChanges = pgTable('attendance_changes', {
  id: id(),
  attendanceId: uuid().notNull().references(() => attendance.id, { onDelete: 'cascade' }),
  oldStatus: attendanceStatus(),
  newStatus: attendanceStatus().notNull(),
  changedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
  reason: text().notNull(),
  createdAt: createdAt(),
}, (t) => [index().on(t.attendanceId)]);

/** Para tutarları kuruş cinsinden tam sayıdır; kayan nokta kullanılmaz. */
export const feeTariffs = pgTable('fee_tariffs', {
  id: id(),
  eventId: uuid().notNull().references(() => events.id, { onDelete: 'cascade' }),
  role: staffRole().notNull(),
  userId: uuid().references(() => users.id, { onDelete: 'cascade' }),
  trainingId: uuid().references(() => trainings.id, { onDelete: 'cascade' }),
  hourlyRateKurus: integer().notNull(),
  updatedAt: updatedAt(),
}, (t) => [
  unique('fee_tariffs_scope').on(t.eventId, t.role, t.userId, t.trainingId).nullsNotDistinct(),
  check('fee_tariffs_rate', sql`${t.hourlyRateKurus} >= 0`),
]);

/** Onaydan sonra tutar alanları değişmez (tetikleyici: 0001_guards.sql); düzeltme payout_adjustments ile yapılır. */
export const payouts = pgTable('payouts', {
  id: id(),
  staffId: uuid().notNull().unique().references(() => trainingStaff.id),
  approvedMinutes: integer().notNull(),
  hourlyRateKurus: integer().notNull(),
  amountKurus: integer().notNull(),
  status: payoutStatus().notNull().default('PENDING_PAYMENT'),
  approvedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
  approvedAt: at(),
  paidOn: date(),
  paymentNote: text().notNull().default(''),
  createdAt: createdAt(),
}, (t) => [check('payouts_positive', sql`${t.approvedMinutes} > 0 and ${t.amountKurus} >= 0`)]);

export const payoutAdjustments = pgTable('payout_adjustments', {
  id: id(),
  payoutId: uuid().notNull().references(() => payouts.id),
  deltaMinutes: integer().notNull(),
  deltaKurus: integer().notNull(),
  reason: text().notNull(),
  createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
}, (t) => [index().on(t.payoutId), check('payout_adjustments_reason', sql`length(trim(${t.reason})) > 0`)]);
