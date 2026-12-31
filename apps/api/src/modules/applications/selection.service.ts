import { LABELS, type Category } from '@gj/shared';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, count, desc, eq, inArray, lte, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { AuthUser, EventRow } from '../../common/context.js';
import { AppError, found } from '../../common/errors.js';
import type { Config } from '../../config.js';
import type { Database, Executor } from '../../db/client.js';
import { applications, departments, emailOutbox, events, invitations, memberships, quotas, selectionResults, users } from '../../db/schema/index.js';
import { AuditService } from '../../infra/audit.service.js';
import { trDate } from '../../infra/export.js';
import { MailService } from '../../infra/mail.service.js';
import { NotifyService } from '../../infra/notify.service.js';
import { CONFIG, DB } from '../../infra/tokens.js';
import { AuthService } from '../auth/auth.service.js';
import type { ManualBody, RunBody } from './applications.dto.js';
import { ReviewService } from './review.service.js';
import { priorityBonus, rankCandidates, round2 } from './scoring.js';

const STATUS_OF = { PRIMARY: 'SELECTED', WAITLIST: 'WAITLISTED', REJECTED: 'REJECTED' } as const;
type EventRef = Pick<EventRow, 'id' | 'name' | 'settings'>;

@Injectable()
export class SelectionService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(CONFIG) private readonly config: Config,
    @Inject(ReviewService) private readonly reviews: ReviewService,
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(MailService) private readonly mail: MailService,
    @Inject(NotifyService) private readonly notify: NotifyService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  private async assertNotAnnounced(ex: Executor, eventId: string): Promise<void> {
    const [sent] = await ex.select({ id: invitations.id }).from(invitations).innerJoin(applications, eq(applications.id, invitations.applicationId)).where(eq(applications.eventId, eventId)).limit(1);
    if (sent) throw new AppError('CONFLICT', { message: 'Sonuçlar gönderildiği için liste yeniden oluşturulamaz.' });
  }

  /** Kategori bazında sıralar: kontenjan kadar asil, istenen kadar yedek, kalanı ret. Manuel kararlar korunur. */
  async run(event: EventRow, me: AuthUser, body: z.infer<typeof RunBody>) {
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`selection:${event.id}`}))`);
      await this.assertNotAnnounced(tx, event.id);
      const rows = await tx.select({ app: applications, score: this.reviews.scoreSql(), manual: selectionResults }).from(applications)
        .leftJoin(selectionResults, and(eq(selectionResults.applicationId, applications.id), eq(selectionResults.isManual, true)))
        .where(and(eq(applications.eventId, event.id), inArray(applications.status, ['SUBMITTED', 'SELECTED', 'WAITLISTED', 'REJECTED'])));
      const unscored = rows.filter((r) => r.score === null && !r.manual).length;
      if (unscored > 0) throw new AppError('CONFLICT', { message: `${unscored} aday henüz puanlanmadı. Listeyi oluşturmadan önce değerlendirmeleri tamamlayın.` });
      const summary: Record<string, number> = { PRIMARY: 0, WAITLIST: 0, REJECTED: 0 };
      for (const quota of await tx.select().from(quotas).where(eq(quotas.eventId, event.id))) {
        const candidates = rankCandidates(rows.filter((r) => r.app.category === quota.category).map((r) => {
          const bonus = priorityBonus(r.app, event.settings.selection);
          return { id: r.app.id, gpa: r.app.gpa, submittedAt: r.app.submittedAt, score: r.score ?? 0, bonus, total: (r.score ?? 0) + bonus, manual: r.manual };
        }));
        let primaryLeft = quota.capacity - candidates.filter((c) => c.manual?.list === 'PRIMARY').length;
        let waitlistLeft = body.waitlist[quota.category] - candidates.filter((c) => c.manual?.list === 'WAITLIST').length;
        for (const [index, c] of candidates.entries()) {
          const list = c.manual?.list ?? (primaryLeft-- > 0 ? 'PRIMARY' : waitlistLeft-- > 0 ? 'WAITLIST' : 'REJECTED');
          const values = { rank: index + 1, weightedScore: round2(c.score), priorityBonus: c.bonus };
          await tx.insert(selectionResults).values({ applicationId: c.id, list, decidedBy: me.id, ...values })
            .onConflictDoUpdate({ target: selectionResults.applicationId, set: { ...values, ...(!c.manual && { list, isManual: false, manualReason: null, decidedBy: me.id, decidedAt: new Date() }) } });
          await tx.update(applications).set({ status: STATUS_OF[list] }).where(eq(applications.id, c.id));
          summary[list]!++;
        }
      }
      await this.audit.record(tx, { action: 'selection.run', entityType: 'event', entityId: event.id, eventId: event.id, detail: summary });
      return summary;
    });
  }

  async setManual(event: EventRow, me: AuthUser, id: string, body: z.infer<typeof ManualBody>): Promise<void> {
    await this.db.transaction(async (tx) => {
      await this.assertNotAnnounced(tx, event.id);
      const [app] = await tx.select({ app: applications, score: this.reviews.scoreSql() }).from(applications).where(and(eq(applications.id, id), eq(applications.eventId, event.id)));
      const { app: row, score } = found(app);
      if (row.status === 'WITHDRAWN') throw new AppError('CONFLICT', { message: 'Geri çekilmiş başvuru seçilemez.' });
      const set = { list: body.list, isManual: true, manualReason: body.reason, decidedBy: me.id, decidedAt: new Date() };
      await tx.insert(selectionResults).values({ applicationId: id, rank: 0, weightedScore: round2(score ?? 0), priorityBonus: priorityBonus(row, event.settings.selection), ...set })
        .onConflictDoUpdate({ target: selectionResults.applicationId, set });
      await tx.update(applications).set({ status: STATUS_OF[body.list] }).where(eq(applications.id, id));
      await this.audit.record(tx, { action: 'selection.manual', entityType: 'application', entityId: id, eventId: event.id, detail: { list: body.list, reason: body.reason } });
    });
  }

  /** Asillere davet, yedek ve ret bildirimleri tek transaction'da kuyruğa girer. */
  async announce(event: EventRow) {
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`selection:${event.id}`}))`);
      await this.assertNotAnnounced(tx, event.id);
      const rows = await tx.select({ app: applications, list: selectionResults.list }).from(applications)
        .innerJoin(selectionResults, eq(selectionResults.applicationId, applications.id)).where(and(eq(applications.eventId, event.id), inArray(applications.status, ['SELECTED', 'WAITLISTED', 'REJECTED'])));
      if (!rows.some((r) => r.list === 'PRIMARY')) throw new AppError('CONFLICT', { message: 'Önce asil ve yedek listeyi oluşturun.' });
      for (const { app, list } of rows) {
        if (list === 'PRIMARY') { await this.invite(tx, event, app); continue; }
        const template = list === 'WAITLIST' ? 'application.waitlisted' as const : 'application.rejected' as const;
        await this.mail.queue(tx, { to: app.email, template, eventId: event.id, relatedType: 'application', relatedId: app.id, dedupeKey: `${template}:${app.id}`, vars: { ad: app.fullName, etkinlik: event.name } });
      }
      await this.audit.record(tx, { action: 'selection.announced', entityType: 'event', entityId: event.id, eventId: event.id, detail: { invited: rows.filter((r) => r.list === 'PRIMARY').length } });
      return { invited: rows.filter((r) => r.list === 'PRIMARY').length };
    });
  }

  private async invite(tx: Executor, event: EventRef, app: typeof applications.$inferSelect): Promise<void> {
    const expiresAt = new Date(Date.now() + event.settings.selection.invitationResponseHours * 3_600_000);
    const [invitation] = await tx.insert(invitations).values({ applicationId: app.id, expiresAt }).returning();
    await tx.update(applications).set({ status: 'SELECTED' }).where(eq(applications.id, app.id));
    const [user] = await tx.select().from(users).where(eq(users.id, app.applicantId));
    const next = `/panel/basvurularim/${app.id}`;
    const link = user!.passwordHash
      ? `${this.config.APP_URL}${next}`
      : `${await this.auth.createLink(tx, user!, 'ACTIVATION', event.settings.selection.invitationResponseHours)}&sonra=${encodeURIComponent(next)}`;
    await this.mail.queue(tx, {
      to: app.email, template: 'application.accepted', eventId: event.id, relatedType: 'invitation', relatedId: invitation!.id,
      vars: { ad: app.fullName, etkinlik: event.name, kategori: LABELS.category[app.category].toLocaleLowerCase('tr'), sonTarih: trDate(expiresAt), baglanti: link },
    });
    await this.notify.users(tx, [app.applicantId], { title: `${event.name}: kabul edildiniz`, body: `Son yanıt: ${trDate(expiresAt)}`, link: next });
  }

  /**
   * Davet yanıtı. Kontenjan koşullu tek UPDATE ile düşer: aynı anda gelen iki onaydan yalnızca biri satırı günceller (AT-02).
   */
  async respond(me: AuthUser, applicationId: string, accept: boolean): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [row] = await tx.select({ app: applications, event: events }).from(applications).innerJoin(events, eq(events.id, applications.eventId)).where(and(eq(applications.id, applicationId), eq(applications.applicantId, me.id)));
      const { app, event } = found(row);
      const [open] = await tx.select().from(invitations).where(and(eq(invitations.applicationId, app.id), eq(invitations.status, 'SENT'))).for('update');
      if (!open) throw new AppError('CONFLICT', { message: 'Yanıtlanacak açık bir davet yok.' });
      if (open.expiresAt.getTime() <= Date.now()) throw new AppError('INVITATION_EXPIRED');
      await tx.update(invitations).set({ status: accept ? 'ACCEPTED' : 'DECLINED', respondedAt: new Date() }).where(eq(invitations.id, open.id));
      await tx.update(applications).set({ status: accept ? 'CONFIRMED' : 'DECLINED' }).where(eq(applications.id, app.id));
      if (accept) {
        const [quota] = await tx.update(quotas).set({ confirmedCount: sql`${quotas.confirmedCount} + 1` })
          .where(and(eq(quotas.eventId, event.id), eq(quotas.category, app.category), sql`${quotas.confirmedCount} < ${quotas.capacity}`)).returning();
        if (!quota) throw new AppError('QUOTA_FULL');
        await tx.insert(memberships).values({ eventId: event.id, userId: me.id, role: 'PARTICIPANT' }).onConflictDoNothing();
      } else if (event.settings.selection.autoInviteWaitlist) {
        await this.inviteNext(tx, event, app.category);
      }
      await this.audit.record(tx, { action: accept ? 'invitation.accepted' : 'invitation.declined', entityType: 'application', entityId: app.id, eventId: event.id });
    });
  }

  /** Boş yer varsa sıradaki yedeği davet eder. Kontenjan satırı kilitlenir; aynı yer iki kişiye önerilmez. */
  async inviteNext(tx: Executor, event: EventRef, category: Category): Promise<boolean> {
    const [quota] = await tx.select().from(quotas).where(and(eq(quotas.eventId, event.id), eq(quotas.category, category))).for('update');
    if (!quota) return false;
    const [open] = await tx.select({ n: count() }).from(invitations).innerJoin(applications, eq(applications.id, invitations.applicationId))
      .where(and(eq(applications.eventId, event.id), eq(applications.category, category), eq(invitations.status, 'SENT')));
    if (quota.confirmedCount + open!.n >= quota.capacity) return false;
    const [next] = await tx.select({ app: applications }).from(applications).innerJoin(selectionResults, eq(selectionResults.applicationId, applications.id))
      .where(and(eq(applications.eventId, event.id), eq(applications.category, category), eq(applications.status, 'WAITLISTED'))).orderBy(asc(selectionResults.rank)).limit(1);
    if (!next) return false;
    await this.invite(tx, event, next.app);
    await this.audit.record(tx, { action: 'invitation.waitlist_invited', entityType: 'application', entityId: next.app.id, eventId: event.id });
    return true;
  }

  async inviteNextManually(event: EventRow, category: Category): Promise<void> {
    const invited = await this.db.transaction((tx) => this.inviteNext(tx, event, category));
    if (!invited) throw new AppError('CONFLICT', { message: 'Boş kontenjan veya bekleyen yedek aday yok.' });
  }

  /** Worker çağırır: süresi dolan davetleri kapatır, yerlerine yedek davet eder. */
  async expireInvitations(): Promise<number> {
    const due = await this.db.select({ id: invitations.id }).from(invitations).where(and(eq(invitations.status, 'SENT'), lte(invitations.expiresAt, new Date()))).limit(100);
    for (const { id } of due) {
      await this.db.transaction(async (tx) => {
        const [expired] = await tx.update(invitations).set({ status: 'EXPIRED' }).where(and(eq(invitations.id, id), eq(invitations.status, 'SENT'))).returning();
        if (!expired) return;
        const [app] = await tx.update(applications).set({ status: 'DECLINED' }).where(eq(applications.id, expired.applicationId)).returning();
        const [event] = await tx.select().from(events).where(eq(events.id, app!.eventId));
        await this.audit.record(tx, { action: 'invitation.expired', entityType: 'application', entityId: app!.id, eventId: event!.id });
        if (event!.status === 'PUBLISHED' && event!.settings.selection.autoInviteWaitlist) await this.inviteNext(tx, event!, app!.category);
      });
    }
    return due.length;
  }

  async overview(event: EventRow) {
    const rows = await this.db.select({
      id: applications.id, fullName: applications.fullName, category: applications.category, classYear: applications.classYear, department: departments.name, gpa: applications.gpa, status: applications.status,
      email: applications.email, phone: applications.phone, studentNo: applications.studentNo, priorRejections: applications.priorRejections,
      list: selectionResults.list, rank: selectionResults.rank, score: selectionResults.weightedScore, bonus: selectionResults.priorityBonus, isManual: selectionResults.isManual, manualReason: selectionResults.manualReason,
    }).from(selectionResults).innerJoin(applications, eq(applications.id, selectionResults.applicationId)).innerJoin(departments, eq(departments.id, applications.departmentId))
      .where(eq(applications.eventId, event.id)).orderBy(asc(applications.category), asc(selectionResults.list), asc(selectionResults.rank));
    const invites = await this.db.select({ id: invitations.id, applicationId: invitations.applicationId, status: invitations.status, expiresAt: invitations.expiresAt, mailStatus: emailOutbox.status, mailId: emailOutbox.id })
      .from(invitations).innerJoin(applications, eq(applications.id, invitations.applicationId)).leftJoin(emailOutbox, and(eq(emailOutbox.relatedType, 'invitation'), eq(emailOutbox.relatedId, invitations.id)))
      .where(eq(applications.eventId, event.id)).orderBy(desc(invitations.sentAt));
    const quotaRows = await this.db.select().from(quotas).where(eq(quotas.eventId, event.id)).orderBy(quotas.category);
    return { rows, invitations: invites, quotas: quotaRows, announced: invites.length > 0 };
  }

  async mails(event: EventRow) {
    return this.db.select({ id: emailOutbox.id, toEmail: emailOutbox.toEmail, subject: emailOutbox.subject, status: emailOutbox.status, attempts: emailOutbox.attempts, lastError: emailOutbox.lastError, createdAt: emailOutbox.createdAt, sentAt: emailOutbox.sentAt })
      .from(emailOutbox).where(eq(emailOutbox.eventId, event.id)).orderBy(desc(emailOutbox.createdAt)).limit(200);
  }

  async retryMail(event: EventRow, id: string): Promise<void> {
    found((await this.db.update(emailOutbox).set({ status: 'PENDING', attempts: 0, nextAttemptAt: new Date() }).where(and(eq(emailOutbox.id, id), eq(emailOutbox.eventId, event.id), eq(emailOutbox.status, 'FAILED'))).returning())[0]);
  }
}
