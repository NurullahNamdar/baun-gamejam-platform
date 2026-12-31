import { CERTIFICATE_TYPE, LABELS } from '@gj/shared';
import { Body, Controller, Get, HttpCode, Inject, Injectable, Module, Param, Post, Put, Res } from '@nestjs/common';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import type { Response } from 'express';
import { z } from 'zod';
import type { AuthUser, EventRow } from '../../common/context.js';
import { randomToken } from '../../common/crypto.js';
import { AppError, found } from '../../common/errors.js';
import { Can, CanEvenArchived, Ev, Limit, Me, Public, SignedIn, uuid, zod, zText } from '../../common/http.js';
import type { Config } from '../../config.js';
import type { Database, Executor } from '../../db/client.js';
import { certificates, certificateTemplates, events, eventThemes, users } from '../../db/schema/index.js';
import { AuditService } from '../../infra/audit.service.js';
import { renderTemplate } from '../../infra/mail.service.js';
import { NotifyService } from '../../infra/notify.service.js';
import { CONFIG, DB } from '../../infra/tokens.js';
import { TrainingsModule } from '../trainings/trainings.module.js';
import { TrainingsService } from '../trainings/trainings.service.js';
import { renderCertificate } from './certificate-pdf.js';

const Templates = z.strictObject({
  templates: z.array(z.strictObject({ type: z.enum(CERTIFICATE_TYPE), title: zText(80), body: zText(500), signatory: zText(100, 0), minAttendance: z.number().int().min(0).max(100).nullable(), requireFinalBuild: z.boolean() }))
    .min(1).refine((t) => new Set(t.map((x) => x.type)).size === t.length, 'Belge türü tekrar edemez.'),
});
const Revoke = z.strictObject({ reason: zText(300, 5) });
interface Candidate { userId: string; name: string; awardId: string | null; vars: Record<string, string> }

@Injectable()
export class CertificatesService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(CONFIG) private readonly config: Config,
    @Inject(TrainingsService) private readonly trainings: TrainingsService,
    @Inject(NotifyService) private readonly notify: NotifyService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  async templates(event: EventRow) {
    return this.db.select().from(certificateTemplates).where(eq(certificateTemplates.eventId, event.id));
  }

  async saveTemplates(event: EventRow, body: z.infer<typeof Templates>): Promise<void> {
    await this.db.transaction(async (tx) => {
      for (const t of body.templates) await tx.insert(certificateTemplates).values({ ...t, eventId: event.id }).onConflictDoUpdate({ target: [certificateTemplates.eventId, certificateTemplates.type], set: t });
    });
  }

  private async eligible(tx: Executor, event: EventRow, template: typeof certificateTemplates.$inferSelect): Promise<Candidate[]> {
    const base = { etkinlik: event.name, tarih: new Date().toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul', dateStyle: 'long' }) };
    const plain = (rows: { id: string; name: string }[]): Candidate[] => rows.map((r) => ({ userId: r.id, name: r.name, awardId: null, vars: { ...base, ad: r.name } }));
    if (template.type === 'PARTICIPANT') {
      const rates = await this.trainings.rates(tx, event);
      const passed = rates.filter((r) => template.minAttendance === null || (r.percent !== null && r.percent >= template.minAttendance)).map((r) => r.userId);
      if (!passed.length) return [];
      return plain((await tx.execute<{ id: string; name: string }>(sql`select u.id, u.full_name as name from users u where u.id in ${passed}
        ${template.requireFinalBuild ? sql`and exists (select 1 from team_members m join games g on g.team_id = m.team_id join game_builds b on b.game_id = g.id and b.is_final where m.user_id = u.id and m.event_id = ${event.id} and m.left_at is null)` : sql``}`)).rows);
    }
    if (template.type === 'JURY') {
      return plain((await tx.execute<{ id: string; name: string }>(sql`select distinct u.id, u.full_name as name from jury_evaluations e join users u on u.id = e.jury_id where e.event_id = ${event.id} and e.status = 'SUBMITTED'`)).rows);
    }
    if (template.type === 'AWARD') {
      if (Date.parse(event.settings.results.publishAt) > Date.now()) return [];
      const { rows } = await tx.execute<{ id: string; name: string; awardId: string; category: string; place: number; places: number; game: string }>(sql`
        select u.id, u.full_name as name, a.id as "awardId", c.name as category, a.place, c.places, g.title as game from awards a join award_categories c on c.id = a.category_id join games g on g.id = a.game_id
        join team_members m on m.team_id = g.team_id and m.left_at is null join users u on u.id = m.user_id where c.event_id = ${event.id}`);
      return rows.map((r) => ({ userId: r.id, name: r.name, awardId: r.awardId, vars: { ...base, ad: r.name, oyun: r.game, odul: r.places > 1 ? `${r.category} ${r.place}.liğini` : `“${r.category}” ödülünü` } }));
    }
    return plain((await tx.execute<{ id: string; name: string }>(sql`select distinct u.id, u.full_name as name from training_staff s join trainings t on t.id = s.training_id join users u on u.id = s.user_id
      where t.event_id = ${event.id} and t.status <> 'CANCELLED' and t.ends_at <= now() and s.role = ${template.type}::staff_role`)).rows);
  }

  /** Koşulu sağlayan herkese belge tanımlar. Tekrar çalıştırmak güvenlidir: var olan belge yeniden üretilmez. */
  async issue(event: EventRow) {
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('certificates'))`);
      const counts: Record<string, number> = {};
      for (const template of await tx.select().from(certificateTemplates).where(eq(certificateTemplates.eventId, event.id))) {
        for (const c of await this.eligible(tx, event, template)) {
          const [{ next }] = (await tx.execute<{ next: number }>(sql`select count(*)::int + 1 as next from certificates`)).rows as [{ next: number }];
          const [row] = await tx.insert(certificates).values({
            eventId: event.id, userId: c.userId, type: template.type, awardId: c.awardId, serialNo: `BAUN-GJ-${event.year}-${String(next).padStart(6, '0')}`, verifyCode: randomToken(12),
            snapshot: { name: c.name, title: template.title, body: renderTemplate(template.body, c.vars), signatory: template.signatory },
          }).onConflictDoNothing().returning();
          if (!row) continue;
          counts[template.type] = (counts[template.type] ?? 0) + 1;
          await this.notify.users(tx, [c.userId], { title: `${LABELS.certificate[template.type]} hazır`, body: event.name, link: '/panel/belgelerim' });
        }
      }
      await this.audit.record(tx, { action: 'certificates.issued', entityType: 'event', entityId: event.id, eventId: event.id, detail: counts });
      return counts;
    });
  }

  async list(event: EventRow) {
    return this.db.select({ id: certificates.id, serialNo: certificates.serialNo, type: certificates.type, status: certificates.status, snapshot: certificates.snapshot, issuedAt: certificates.issuedAt, revokeReason: certificates.revokeReason, verifyCode: certificates.verifyCode })
      .from(certificates).where(eq(certificates.eventId, event.id)).orderBy(desc(certificates.issuedAt), certificates.serialNo);
  }

  async mine(me: AuthUser) {
    return this.db.select({ id: certificates.id, serialNo: certificates.serialNo, type: certificates.type, status: certificates.status, snapshot: certificates.snapshot, issuedAt: certificates.issuedAt, event: events.name, verifyCode: certificates.verifyCode })
      .from(certificates).innerJoin(events, eq(events.id, certificates.eventId)).where(eq(certificates.userId, me.id)).orderBy(desc(certificates.issuedAt));
  }

  async revoke(event: EventRow, id: string, reason: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [row] = await tx.update(certificates).set({ status: 'REVOKED', revokedAt: new Date(), revokeReason: reason }).where(and(eq(certificates.id, id), eq(certificates.eventId, event.id), eq(certificates.status, 'VALID'))).returning();
      found(row);
      await this.audit.record(tx, { action: 'certificate.revoked', entityType: 'certificate', entityId: id, eventId: event.id, detail: { reason } });
    });
  }

  async pdf(me: AuthUser, id: string) {
    const [row] = await this.db.select({ c: certificates, event: events.name }).from(certificates).innerJoin(events, eq(events.id, certificates.eventId)).where(eq(certificates.id, id));
    const { c, event } = found(row);
    if (c.userId !== me.id && !me.can(c.eventId, 'certificate.manage')) throw new AppError('NOT_FOUND');
    if (c.status === 'REVOKED') throw new AppError('CONFLICT', { message: 'İptal edilmiş belge indirilemez.' });
    const [theme] = await this.db.select().from(eventThemes).where(and(eq(eventThemes.eventId, c.eventId), inArray(eventThemes.status, ['PUBLISHED', 'FROZEN'])));
    return { name: `${c.serialNo}.pdf`, bytes: await renderCertificate({ ...c.snapshot, serialNo: c.serialNo, eventName: event, issuedAt: c.issuedAt, verifyUrl: `${this.config.APP_URL}/dogrula/${c.verifyCode}`, accent: theme?.tokens.accent2 ?? '#F28F25' }) };
  }

  /** Herkese açık doğrulama: yalnızca kısaltılmış ad, tür, etkinlik ve geçerlilik (AT-22). */
  async verify(code: string) {
    const [row] = await this.db.select({ c: certificates, event: events.name, name: users.fullName }).from(certificates).innerJoin(events, eq(events.id, certificates.eventId)).innerJoin(users, eq(users.id, certificates.userId)).where(eq(certificates.verifyCode, code));
    const { c, event } = found(row);
    const parts = c.snapshot.name.split(/\s+/);
    return { status: c.status, serialNo: c.serialNo, type: LABELS.certificate[c.type], event, issuedAt: c.issuedAt, revokedAt: c.revokedAt, name: parts.map((p, i) => (i === parts.length - 1 && parts.length > 1 ? `${p[0]}.` : p)).join(' ') };
  }
}

@Controller()
export class CertificatesController {
  constructor(@Inject(CertificatesService) private readonly service: CertificatesService) {}

  @Get('events/:event/certificate-templates') @Can('certificate.manage')
  templates(@Ev() event: EventRow) { return this.service.templates(event); }

  @Put('events/:event/certificate-templates') @Can('certificate.manage') @HttpCode(204)
  save(@Ev() event: EventRow, @Body(zod(Templates)) body: z.infer<typeof Templates>) { return this.service.saveTemplates(event, body); }

  @Post('events/:event/certificates/issue') @Can('certificate.manage') @HttpCode(200)
  issue(@Ev() event: EventRow) { return this.service.issue(event); }

  @Get('events/:event/certificates') @Can('certificate.manage')
  list(@Ev() event: EventRow) { return this.service.list(event); }

  @Post('events/:event/certificates/:id/revoke') @CanEvenArchived('certificate.manage') @HttpCode(204)
  revoke(@Ev() event: EventRow, @Param('id', uuid) id: string, @Body(zod(Revoke)) body: z.infer<typeof Revoke>) { return this.service.revoke(event, id, body.reason); }

  @Get('me/certificates') @SignedIn()
  mine(@Me() me: AuthUser) { return this.service.mine(me); }

  @Get('certificates/:id/pdf') @SignedIn() @Limit(30, 60)
  async pdf(@Me() me: AuthUser, @Param('id', uuid) id: string, @Res() res: Response) {
    const { name, bytes } = await this.service.pdf(me, id);
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${name}"`, 'Cache-Control': 'private, no-store' }).send(bytes);
  }

  @Get('public/certificates/:code') @Public() @Limit(60, 60)
  verify(@Param('code') code: string) { return this.service.verify(code); }
}

@Module({ imports: [TrainingsModule], controllers: [CertificatesController], providers: [CertificatesService], exports: [CertificatesService, TrainingsModule] })
export class CertificatesModule {}
