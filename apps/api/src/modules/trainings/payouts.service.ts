import { Inject, Injectable } from '@nestjs/common';
import { and, eq, isNull, or, sql } from 'drizzle-orm';
import type { AuthUser, EventRow } from '../../common/context.js';
import { AppError, found } from '../../common/errors.js';
import type { Database, Executor } from '../../db/client.js';
import { feeTariffs, payoutAdjustments, payouts, trainings, trainingStaff, users } from '../../db/schema/index.js';
import { AuditService } from '../../infra/audit.service.js';
import { NotifyService } from '../../infra/notify.service.js';
import { DB } from '../../infra/tokens.js';

/** Kuruş cinsinden; yarım kuruş yukarı yuvarlanır. */
export const payoutAmount = (minutes: number, hourlyRateKurus: number): number => Math.round((minutes * hourlyRateKurus) / 60);

interface PayoutRow extends Record<string, unknown> {
  staffId: string; userId: string; fullName: string; role: 'INSTRUCTOR' | 'ASSISTANT'; trainingId: string; training: string; startsAt: Date; plannedMinutes: number; actualMinutes: number | null;
  durationStatus: 'NOT_SUBMITTED' | 'SUBMITTED' | 'APPROVED'; payoutId: string | null; approvedMinutes: number | null; hourlyRateKurus: number | null; amountKurus: number | null;
  adjustedMinutes: number; adjustedKurus: number; status: 'PENDING_PAYMENT' | 'APPROVED' | 'PAID' | null; paidOn: string | null; paymentNote: string | null;
}

@Injectable()
export class PayoutsService {
  constructor(@Inject(DB) private readonly db: Database, @Inject(AuditService) private readonly audit: AuditService, @Inject(NotifyService) private readonly notify: NotifyService) {}

  /** Tek sorgu hem organizatör listesini hem kişinin kendi hakedişini üretir; userId verilirse yalnızca o kişinin satırları döner. */
  async rows(eventId: string, userId?: string): Promise<PayoutRow[]> {
    const { rows } = await this.db.execute<PayoutRow>(sql`
      select s.id as "staffId", u.id as "userId", u.full_name as "fullName", s.role, t.id as "trainingId", t.title as training, t.starts_at as "startsAt",
        round(extract(epoch from t.ends_at - t.starts_at) / 60)::int as "plannedMinutes", s.actual_minutes as "actualMinutes", s.duration_status as "durationStatus",
        p.id as "payoutId", p.approved_minutes as "approvedMinutes", p.hourly_rate_kurus as "hourlyRateKurus", p.amount_kurus as "amountKurus", p.status, p.paid_on::text as "paidOn", p.payment_note as "paymentNote",
        coalesce(a.minutes, 0)::int as "adjustedMinutes", coalesce(a.kurus, 0)::int as "adjustedKurus"
      from training_staff s join trainings t on t.id = s.training_id join users u on u.id = s.user_id left join payouts p on p.staff_id = s.id
      left join (select payout_id, sum(delta_minutes) as minutes, sum(delta_kurus) as kurus from payout_adjustments group by payout_id) a on a.payout_id = p.id
      where t.event_id = ${eventId} and t.status <> 'CANCELLED' ${userId ? sql`and s.user_id = ${userId}` : sql``} order by t.starts_at, u.full_name`);
    return rows;
  }

  private totals(rows: PayoutRow[]) {
    const net = (r: PayoutRow) => (r.amountKurus ?? 0) + r.adjustedKurus;
    const paid = rows.filter((r) => r.payoutId);
    return { minutes: paid.reduce((n, r) => n + (r.approvedMinutes ?? 0) + r.adjustedMinutes, 0), totalKurus: paid.reduce((n, r) => n + net(r), 0), paidKurus: paid.filter((r) => r.status === 'PAID').reduce((n, r) => n + net(r), 0) };
  }

  async mine(event: EventRow, me: AuthUser) {
    const rows = await this.rows(event.id, me.id);
    return { rows, totals: this.totals(rows) };
  }

  async overview(event: EventRow) {
    const rows = await this.rows(event.id);
    const people = [...new Set(rows.map((r) => r.userId))].map((id) => { const own = rows.filter((r) => r.userId === id); return { userId: id, fullName: own[0]!.fullName, sessions: own.length, ...this.totals(own) }; });
    const adjustments = await this.db.execute(sql`select a.id, a.payout_id as "payoutId", a.delta_minutes as "deltaMinutes", a.delta_kurus as "deltaKurus", a.reason, a.created_at as "createdAt", u.full_name as "by"
      from payout_adjustments a join payouts p on p.id = a.payout_id join training_staff s on s.id = p.staff_id join trainings t on t.id = s.training_id left join users u on u.id = a.created_by where t.event_id = ${event.id} order by a.created_at desc`);
    return { rows, people, totals: this.totals(rows), adjustments: adjustments.rows };
  }

  async submitDuration(event: EventRow, me: AuthUser, trainingId: string, minutes: number): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [training] = await tx.select().from(trainings).where(and(eq(trainings.id, trainingId), eq(trainings.eventId, event.id)));
      if (found(training).endsAt > new Date()) throw new AppError('CONFLICT', { message: 'Süre, eğitim bittikten sonra bildirilir.' });
      const [staff] = await tx.select().from(trainingStaff).where(and(eq(trainingStaff.trainingId, trainingId), eq(trainingStaff.userId, me.id))).for('update');
      if (found(staff).durationStatus === 'APPROVED') throw new AppError('PAYOUT_LOCKED');
      await tx.update(trainingStaff).set({ actualMinutes: minutes, durationStatus: 'SUBMITTED' }).where(eq(trainingStaff.id, staff!.id));
      await this.notify.roles(tx, event.id, ['ORGANIZER'], { title: 'Eğitim süresi onay bekliyor', body: `${me.fullName} · ${training!.title} · ${minutes} dk`, link: `/panel/${event.slug}/hakedisler` });
    });
  }

  /** En özel tarife kazanır: kişi+eğitim → kişi → eğitim → rol varsayılanı. */
  private async rate(ex: Executor, eventId: string, staff: typeof trainingStaff.$inferSelect): Promise<number> {
    const [tariff] = await ex.select().from(feeTariffs).where(and(
      eq(feeTariffs.eventId, eventId), eq(feeTariffs.role, staff.role), or(isNull(feeTariffs.userId), eq(feeTariffs.userId, staff.userId)), or(isNull(feeTariffs.trainingId), eq(feeTariffs.trainingId, staff.trainingId)),
    )).orderBy(sql`(${feeTariffs.userId} is not null)::int * 2 + (${feeTariffs.trainingId} is not null)::int desc`).limit(1);
    if (!tariff) throw new AppError('TARIFF_MISSING');
    return tariff.hourlyRateKurus;
  }

  /** Süre onayı hakedişi o anki tarifenin görüntüsüyle oluşturur; tarife sonradan değişse de kayıt aynı kalır (AT-16). */
  async approveDuration(event: EventRow, me: AuthUser, staffId: string, minutes: number): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [row] = await tx.select({ staff: trainingStaff }).from(trainingStaff).innerJoin(trainings, eq(trainings.id, trainingStaff.trainingId)).where(and(eq(trainingStaff.id, staffId), eq(trainings.eventId, event.id))).for('update', { of: trainingStaff });
      const { staff } = found(row);
      if (staff.durationStatus === 'APPROVED') throw new AppError('PAYOUT_LOCKED');
      if (staff.durationStatus !== 'SUBMITTED') throw new AppError('CONFLICT', { message: 'Eğitmen henüz gerçekleşen süreyi bildirmedi.' });
      const hourlyRateKurus = await this.rate(tx, event.id, staff);
      await tx.update(trainingStaff).set({ durationStatus: 'APPROVED', approvedBy: me.id, approvedAt: new Date() }).where(eq(trainingStaff.id, staffId));
      const [payout] = await tx.insert(payouts).values({ staffId, approvedMinutes: minutes, hourlyRateKurus, amountKurus: payoutAmount(minutes, hourlyRateKurus) }).returning();
      await this.audit.record(tx, { action: 'duration.approved', entityType: 'payout', entityId: payout!.id, eventId: event.id, detail: { submitted: staff.actualMinutes, approved: minutes, hourlyRateKurus, amountKurus: payout!.amountKurus } });
    });
  }

  private async payout(ex: Executor, event: EventRow, id: string) {
    const [row] = await ex.select({ payout: payouts, userId: trainingStaff.userId }).from(payouts).innerJoin(trainingStaff, eq(trainingStaff.id, payouts.staffId)).innerJoin(trainings, eq(trainings.id, trainingStaff.trainingId))
      .where(and(eq(payouts.id, id), eq(trainings.eventId, event.id))).for('update', { of: payouts });
    return found(row);
  }

  async setStatus(event: EventRow, me: AuthUser, id: string, body: { status: 'APPROVED' | 'PAID'; paidOn?: string; paymentNote: string }): Promise<void> {
    await this.db.transaction(async (tx) => {
      const { payout, userId } = await this.payout(tx, event, id);
      const expected = body.status === 'APPROVED' ? 'PENDING_PAYMENT' : 'APPROVED';
      if (payout.status !== expected) throw new AppError('CONFLICT', { message: 'Hakediş durumu bu adıma uygun değil.' });
      if (body.status === 'PAID' && !body.paidOn) throw new AppError('VALIDATION', { fields: { paidOn: 'Ödeme tarihini girin.' } });
      await tx.update(payouts).set(body.status === 'APPROVED' ? { status: 'APPROVED', approvedBy: me.id, approvedAt: new Date() } : { status: 'PAID', paidOn: body.paidOn, paymentNote: body.paymentNote }).where(eq(payouts.id, id));
      await this.notify.users(tx, [userId], { title: body.status === 'PAID' ? 'Hakedişiniz ödendi' : 'Hakedişiniz onaylandı', link: `/panel/${event.slug}/hakedisim` });
      await this.audit.record(tx, { action: body.status === 'PAID' ? 'payout.paid' : 'payout.approved', entityType: 'payout', entityId: id, eventId: event.id });
    });
  }

  /** Onaylı kayıt değişmez; fark ayrı satır olarak, gerekçesi ve yapan kişiyle birlikte eklenir (AT-17). */
  async adjust(event: EventRow, me: AuthUser, id: string, body: { deltaMinutes: number; reason: string }): Promise<void> {
    await this.db.transaction(async (tx) => {
      const { payout } = await this.payout(tx, event, id);
      const [sum] = await tx.select({ minutes: sql<number>`coalesce(sum(${payoutAdjustments.deltaMinutes}), 0)::int` }).from(payoutAdjustments).where(eq(payoutAdjustments.payoutId, id));
      if (payout.approvedMinutes + sum!.minutes + body.deltaMinutes < 0) throw new AppError('VALIDATION', { fields: { deltaMinutes: 'Toplam süre sıfırın altına inemez.' } });
      const deltaKurus = payoutAmount(body.deltaMinutes, payout.hourlyRateKurus);
      await tx.insert(payoutAdjustments).values({ payoutId: id, deltaMinutes: body.deltaMinutes, deltaKurus, reason: body.reason, createdBy: me.id });
      await this.audit.record(tx, { action: 'payout.adjusted', entityType: 'payout', entityId: id, eventId: event.id, detail: { deltaMinutes: body.deltaMinutes, deltaKurus, reason: body.reason } });
    });
  }

  async tariffs(event: EventRow) {
    return this.db.select({ id: feeTariffs.id, role: feeTariffs.role, userId: feeTariffs.userId, trainingId: feeTariffs.trainingId, hourlyRateKurus: feeTariffs.hourlyRateKurus, user: users.fullName, training: trainings.title })
      .from(feeTariffs).leftJoin(users, eq(users.id, feeTariffs.userId)).leftJoin(trainings, eq(trainings.id, feeTariffs.trainingId)).where(eq(feeTariffs.eventId, event.id)).orderBy(feeTariffs.role, sql`${users.fullName} nulls first`);
  }

  async setTariff(event: EventRow, body: { role: 'INSTRUCTOR' | 'ASSISTANT'; userId: string | null; trainingId: string | null; hourlyRate: number }): Promise<void> {
    await this.db.transaction(async (tx) => {
      const { hourlyRate: hourlyRateKurus, ...scope } = body;
      if (scope.trainingId) found((await tx.select().from(trainings).where(and(eq(trainings.id, scope.trainingId), eq(trainings.eventId, event.id))))[0]);
      await tx.insert(feeTariffs).values({ ...scope, eventId: event.id, hourlyRateKurus })
        .onConflictDoUpdate({ target: [feeTariffs.eventId, feeTariffs.role, feeTariffs.userId, feeTariffs.trainingId], set: { hourlyRateKurus } });
      await this.audit.record(tx, { action: 'tariff.changed', entityType: 'event', entityId: event.id, eventId: event.id, detail: { ...scope, hourlyRateKurus } });
    });
  }

  async removeTariff(event: EventRow, id: string): Promise<void> {
    found((await this.db.delete(feeTariffs).where(and(eq(feeTariffs.id, id), eq(feeTariffs.eventId, event.id))).returning())[0]);
  }
}
