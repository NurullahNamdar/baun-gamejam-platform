import { ATTENDANCE_STATUS, MATERIAL_TYPE, STAFF_ROLE } from '@gj/shared';
import { z } from 'zod';
import { zDate, zMoney, zOptionalUrl, zText } from '../../common/http.js';

export const TrainingInput = z.strictObject({
  title: zText(140, 3), descriptionMd: zText(5000, 0), location: zText(200), startsAt: zDate, endsAt: zDate,
  staff: z.array(z.strictObject({ userId: z.uuid(), role: z.enum(STAFF_ROLE) })).max(20),
}).refine((t) => t.endsAt > t.startsAt, { path: ['endsAt'], message: 'Bitiş başlangıçtan sonra olmalı.' });
export type TrainingInput = z.infer<typeof TrainingInput>;
export const MaterialInput = z.object({ type: z.enum(MATERIAL_TYPE), title: zText(140), url: zOptionalUrl });
export type MaterialInput = z.infer<typeof MaterialInput>;
export const TextInput = z.strictObject({ body: zText(3000, 2) });
export const FeedbackInput = z.strictObject({ rating: z.number().int().min(1).max(5), comment: zText(2000, 0) });
export const QrInput = z.strictObject({ minutes: z.number().int().min(1).max(180) });
export const CheckIn = z.strictObject({ token: z.string().min(10).max(300) });
export const AttendanceInput = z.strictObject({ userId: z.uuid(), status: z.enum(ATTENDANCE_STATUS), note: zText(300, 0), reason: zText(300, 3) });
export const Minutes = z.strictObject({ minutes: z.number().int().min(1).max(1440) });
export const PayoutStatusInput = z.strictObject({ status: z.enum(['APPROVED', 'PAID']), paidOn: z.iso.date().optional(), paymentNote: zText(300, 0).default('') });
export const AdjustInput = z.strictObject({ deltaMinutes: z.number().int().min(-1440).max(1440).refine((n) => n !== 0, 'Sıfırdan farklı olmalı.'), reason: zText(500, 5) });
export const TariffInput = z.strictObject({ role: z.enum(STAFF_ROLE), userId: z.uuid().nullable(), trainingId: z.uuid().nullable(), hourlyRate: zMoney });
