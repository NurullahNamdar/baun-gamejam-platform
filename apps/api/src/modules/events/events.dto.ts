import { PHASE_TYPE, ThemeLayout, ThemeTokens } from '@gj/shared';
import { z } from 'zod';
import { zDate, zEmail, zText } from '../../common/http.js';

export const NewEvent = z.strictObject({
  name: zText(100, 3), slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Yalnızca küçük harf, rakam ve tire.').max(60)
    .refine((v) => !['yonetim', 'profil', 'belgelerim', 'basvurularim'].includes(v), 'Bu adres panelde kullanılıyor, başka bir adres seçin.'),
  year: z.number().int().min(2020).max(2100), copyFromId: z.uuid().optional(),
});
export type NewEvent = z.infer<typeof NewEvent>;

export const EventPatch = z.strictObject({
  name: zText(100, 3), year: z.number().int().min(2020).max(2100), summary: zText(300, 0), descriptionMd: zText(10_000, 0),
  rulesMd: zText(10_000, 0), location: zText(200, 0), contactEmail: z.union([zEmail, z.literal('')]),
}).partial();
export type EventPatch = z.infer<typeof EventPatch>;

const Phase = z.strictObject({ type: z.enum(PHASE_TYPE), startsAt: zDate, endsAt: zDate });
export type PhaseInput = z.infer<typeof Phase>;
export const Phases = z.strictObject({
  phases: z.array(Phase).min(1).max(4).refine((p) => new Set(p.map((x) => x.type)).size === p.length, 'Aşama tekrar edemez.'),
});
export const QuotaBody = z.strictObject({ PROGRAMMER: z.number().int().min(0).max(500), DESIGNER: z.number().int().min(0).max(500) });
export const FaqBody = z.strictObject({ items: z.array(z.strictObject({ question: zText(200), answerMd: zText(3000) })).max(50) });
export const ThemeBody = z.strictObject({ tokens: ThemeTokens, layout: ThemeLayout });
