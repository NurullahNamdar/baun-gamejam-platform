import { APPLICATION_STATUS, CATEGORY, FIELD_TYPE, SELECTION_LIST } from '@gj/shared';
import { z } from 'zod';
import { AppError } from '../../common/errors.js';
import { Page, zOptionalUrl, zText } from '../../common/http.js';
import type { formFields } from '../../db/schema/index.js';

export const ApplicationBody = z.strictObject({
  fullName: zText(100, 3),
  studentNo: z.string().trim().regex(/^\d{9,12}$/, 'Öğrenci numarası 9–12 rakam olmalı.'),
  phone: z.string().trim().regex(/^\+?[\d ]{10,16}$/, 'Geçerli bir telefon girin.'),
  departmentId: z.uuid('Bölüm seçin.'),
  classYear: z.number().int().min(1).max(7),
  gpa: z.number({ error: 'Not ortalaması girin.' }).min(0).max(4, 'Not ortalaması 0–4 arasında olmalı.'),
  category: z.enum(CATEGORY),
  githubUsername: z.union([z.string().trim().regex(/^[a-zA-Z0-9-]{1,39}$/, 'Geçerli bir GitHub kullanıcı adı girin.'), z.literal('').transform(() => null), z.null()]).optional().transform((v) => v ?? null),
  portfolioUrl: zOptionalUrl,
  answers: z.record(z.string(), z.unknown()).default({}),
});
export type ApplicationBody = z.infer<typeof ApplicationBody>;

/** Dinamik alanların cevapları, o etkinliğin form tanımına göre doğrulanır. Tanımda olmayan anahtar reddedilir. */
export function parseAnswers(fields: (typeof formFields.$inferSelect)[], answers: Record<string, unknown>): Record<string, string | string[] | number> {
  const shape = Object.fromEntries(fields.map((f) => {
    const base = {
      TEXT: zText(200, f.isRequired ? 1 : 0), TEXTAREA: zText(3000, f.isRequired ? 1 : 0),
      URL: z.url({ protocol: /^https?$/, message: 'Geçerli bir bağlantı girin.' }).max(500),
      NUMBER: z.number(), SELECT: z.enum(f.options as [string, ...string[]]),
      MULTISELECT: z.array(z.enum(f.options as [string, ...string[]])).min(f.isRequired ? 1 : 0, 'En az bir seçim yapın.').max(f.options.length),
    }[f.type];
    return [f.key, f.isRequired ? base : z.union([z.literal('').transform(() => undefined), base]).optional()];
  }));
  const parsed = z.strictObject(shape).safeParse(answers);
  if (!parsed.success) {
    throw new AppError('VALIDATION', { fields: Object.fromEntries(parsed.error.issues.map((i) => [`answers.${i.path.join('.')}`, i.code === 'invalid_type' ? 'Bu alan zorunlu.' : i.message])) });
  }
  return Object.fromEntries(Object.entries(parsed.data).filter(([, v]) => v !== undefined)) as Record<string, string | string[] | number>;
}

export const ApplicationQuery = Page.extend({
  q: z.string().trim().max(100).default(''),
  category: z.enum(CATEGORY).optional(), status: z.enum(APPLICATION_STATUS).optional(),
  classYear: z.coerce.number().int().optional(), departmentId: z.uuid().optional(),
  priority: z.stringbool().optional(), priorRejected: z.stringbool().optional(), unreviewedByMe: z.stringbool().optional(),
  sort: z.enum(['score', 'gpa', 'name', 'submitted']).default('score'),
});
export type ApplicationQuery = z.infer<typeof ApplicationQuery>;

export const ReviewBody = z.strictObject({
  scores: z.record(z.uuid(), z.number().min(0)), privateNote: zText(3000, 0), submit: z.boolean(),
});
export const CriteriaBody = z.strictObject({
  criteria: z.array(z.strictObject({ name: zText(80), weight: z.number().positive().max(100), maxScore: z.number().int().min(1).max(100) })).min(1).max(15),
});
export const FieldsBody = z.strictObject({
  fields: z.array(z.strictObject({
    key: z.string().regex(/^[a-z][a-z0-9_]{1,40}$/, 'Anahtar küçük harfle başlamalı.'), label: zText(120), type: z.enum(FIELD_TYPE),
    isRequired: z.boolean(), options: z.array(zText(80)).max(40).default([]), isActive: z.boolean().default(true),
  }).refine((f) => !['SELECT', 'MULTISELECT'].includes(f.type) || f.options.length > 0, { path: ['options'], message: 'En az bir seçenek girin.' })).max(30)
    .refine((f) => new Set(f.map((x) => x.key)).size === f.length, 'Alan anahtarları tekrar edemez.'),
});
export const RunBody = z.strictObject({ waitlist: z.strictObject({ PROGRAMMER: z.number().int().min(0).max(200), DESIGNER: z.number().int().min(0).max(200) }) });
export const ManualBody = z.strictObject({ list: z.enum(SELECTION_LIST), reason: zText(500, 5) });
export const RespondBody = z.strictObject({ accept: z.boolean() });
export const ExportQuery = z.object({ format: z.enum(['xlsx', 'csv']).default('xlsx') });
