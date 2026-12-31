import { z } from 'zod';

const isoDate = z.iso.datetime({ offset: true });
const count = z.number().int().min(0);

/** Etkinliğe özel eşik ve anahtarlar (gereksinim 20). Yönetim panelinden düzenlenir, sunucuda bu şemayla doğrulanır. */
export const EventSettings = z.strictObject({
  schemaVersion: z.literal(1),
  application: z.strictObject({
    allowedEmailDomains: z.array(z.string().regex(/^[a-z0-9.-]+\.[a-z]{2,}$/)).min(1),
    emailMustMatchStudentNo: z.boolean(),
    transcriptMaxMb: z.number().int().min(1).max(10),
  }),
  selection: z.strictObject({
    priorityClassYears: z.array(z.number().int().min(1).max(7)),
    priorityClassBonus: z.number().min(0).max(50),
    priorRejectionBonus: z.number().min(0).max(50),
    invitationResponseHours: z.number().int().min(1).max(720),
    autoInviteWaitlist: z.boolean(),
  }),
  attendance: z.strictObject({
    requiredPercent: z.number().min(0).max(100),
    warnBelowPercent: z.number().min(0).max(100),
    lateAfterMinutes: count.max(240),
    excusedCountsAsPresent: z.boolean(),
    qrRotateSeconds: z.number().int().min(10).max(300),
  }),
  teams: z.strictObject({
    teamCount: z.number().int().min(1).max(100),
    composition: z.strictObject({ PROGRAMMER: count.max(20), DESIGNER: count.max(20) })
      .refine((c) => c.PROGRAMMER + c.DESIGNER > 0, 'Takımda en az bir kişi olmalı.'),
    balanceByScore: z.boolean(),
  }),
  jam: z.strictObject({
    submissionDeadline: isoDate,
    creativeDeadline: isoDate,
    requireAttendance: z.boolean(),
    buildMaxMb: z.number().int().min(1).max(200),
  }),
  results: z.strictObject({
    publishAt: isoDate,
    tieBreakers: z.array(z.enum(['TOP_CRITERION', 'EARLIER_SUBMISSION'])),
  }),
  voting: z.strictObject({ enabled: z.boolean(), opensAt: isoDate, closesAt: isoDate })
    .refine((v) => Date.parse(v.closesAt) > Date.parse(v.opensAt), 'Oylama bitişi başlangıçtan sonra olmalı.'),
  storage: z.strictObject({ userQuotaMb: z.number().int().min(1), teamQuotaMb: z.number().int().min(1) }),
  retention: z.strictObject({ transcriptDays: count }),
});
export type EventSettings = z.infer<typeof EventSettings>;
