import { TASK_STATUS, TICKET_STATUS } from '@gj/shared';
import { z } from 'zod';
import { zDate, zOptionalUrl, zText } from '../../common/http.js';

export const ThemeInput = z.strictObject({ title: zText(120), descriptionMd: zText(5000, 0), revealAt: zDate });
export const ExtendInput = z.strictObject({ teamId: z.uuid().nullable().default(null), newDeadline: zDate, reason: zText(500, 5) });
export const TaskInput = z.strictObject({ title: zText(160), assigneeId: z.uuid().nullable().default(null) });
export const TaskPatch = z.strictObject({ status: z.enum(TASK_STATUS), assigneeId: z.uuid().nullable() }).partial();
export const DevlogInput = z.strictObject({ title: zText(120), bodyMd: zText(8000) });
export const TicketInput = z.strictObject({ subject: zText(160, 3), body: zText(3000, 3) });
export const TicketReply = z.strictObject({ body: zText(3000), status: z.enum(TICKET_STATUS).optional() });
export const GameInput = z.strictObject({
  title: zText(80, 2), descriptionMd: zText(8000, 0), genre: zText(60, 0), engine: zText(60, 0), technologies: z.array(zText(40)).max(15),
  howToPlay: zText(2000, 0), videoUrl: zOptionalUrl, githubUrl: zOptionalUrl,
  credits: z.array(z.strictObject({ userId: z.uuid(), role: zText(80) })).max(20),
});
export type GameInput = z.infer<typeof GameInput>;
export const BuildInput = z.object({ notes: zText(2000, 0).default(''), downloadUrl: zOptionalUrl });
export type BuildInput = z.infer<typeof BuildInput>;
