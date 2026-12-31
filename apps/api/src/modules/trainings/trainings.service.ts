import type { AttendanceStatus } from '@gj/shared';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, gt, inArray, isNull, sql } from 'drizzle-orm';
import QRCode from 'qrcode';
import type { AuthUser, EventRow } from '../../common/context.js';
import { hmac, safeEqual } from '../../common/crypto.js';
import { AppError, found } from '../../common/errors.js';
import type { Config } from '../../config.js';
import type { Database, Executor } from '../../db/client.js';
import {
  attendance, attendanceChanges, files, materials, memberships, qrWindows, trainingFeedback, trainingQuestions, trainings, trainingStaff, users,
} from '../../db/schema/index.js';
import { AuditService } from '../../infra/audit.service.js';
import { trDate } from '../../infra/export.js';
import { FilesService } from '../../infra/files.service.js';
import { NotifyService } from '../../infra/notify.service.js';
import { CONFIG, DB } from '../../infra/tokens.js';
import type { MaterialInput, TrainingInput } from './trainings.dto.js';

type Training = typeof trainings.$inferSelect;
export interface AttendanceRate { userId: string; fullName: string; attended: number; late: number; excused: number; absent: number; total: number; percent: number | null }

@Injectable()
export class TrainingsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(CONFIG) private readonly config: Config,
    @Inject(FilesService) private readonly files: FilesService,
    @Inject(NotifyService) private readonly notify: NotifyService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  async training(event: EventRow, id: string): Promise<Training> {
    return found((await this.db.select().from(trainings).where(and(eq(trainings.id, id), eq(trainings.eventId, event.id))))[0]);
  }

  /** Organizatör her eğitimde, eğitmen ve yardımcısı yalnızca atandığı eğitimde işlem yapar. */
  private async assertStaff(event: EventRow, me: AuthUser, trainingId: string): Promise<Training> {
    const training = await this.training(event, trainingId);
    if (me.rolesIn(event.id).includes('ORGANIZER')) return training;
    const [staff] = await this.db.select({ id: trainingStaff.id }).from(trainingStaff).where(and(eq(trainingStaff.trainingId, trainingId), eq(trainingStaff.userId, me.id)));
    if (!staff) throw new AppError('FORBIDDEN', { message: 'Bu eğitime atanmadınız.' });
    return training;
  }

  async list(event: EventRow, me: AuthUser) {
    const rows = await this.db.select().from(trainings).where(eq(trainings.eventId, event.id)).orderBy(asc(trainings.startsAt));
    const staff = await this.staffOf(rows.map((r) => r.id));
    const mine = await this.db.select().from(attendance).where(eq(attendance.userId, me.id));
    return rows.map((r) => ({ ...r, staff: staff.filter((s) => s.trainingId === r.id), isStaff: staff.some((s) => s.trainingId === r.id && s.userId === me.id), myAttendance: mine.find((a) => a.trainingId === r.id)?.status ?? null }));
  }

  private async staffOf(ids: string[]) {
    if (ids.length === 0) return [];
    return this.db.select({ id: trainingStaff.id, trainingId: trainingStaff.trainingId, userId: users.id, fullName: users.fullName, role: trainingStaff.role }).from(trainingStaff)
      .innerJoin(users, eq(users.id, trainingStaff.userId)).where(inArray(trainingStaff.trainingId, ids)).orderBy(trainingStaff.role, users.fullName);
  }

  async detail(event: EventRow, me: AuthUser, id: string) {
    const training = await this.training(event, id);
    const staff = await this.staffOf([id]);
    const canManage = me.rolesIn(event.id).includes('ORGANIZER') || staff.some((s) => s.userId === me.id);
    const materialRows = me.can(event.id, 'material.read')
      ? await this.db.select({ id: materials.id, type: materials.type, title: materials.title, url: materials.url, fileName: files.originalName, sizeBytes: files.sizeBytes, createdAt: materials.createdAt })
        .from(materials).leftJoin(files, eq(files.id, materials.fileId)).where(eq(materials.trainingId, id)).orderBy(materials.createdAt) : [];
    const questions = await this.db.execute(sql`select q.id, q.body, q.answer, q.created_at as "createdAt", q.answered_at as "answeredAt", a.full_name as "askedBy", b.full_name as "answeredBy"
      from training_questions q join users a on a.id = q.asked_by left join users b on b.id = q.answered_by where q.training_id = ${id} order by q.created_at desc`);
    const feedback = await this.db.select({ userId: trainingFeedback.userId, rating: trainingFeedback.rating, comment: trainingFeedback.comment }).from(trainingFeedback).where(eq(trainingFeedback.trainingId, id));
    const mine = feedback.find((f) => f.userId === me.id);
    return {
      ...training, staff, canManage, materials: materialRows, questions: questions.rows, myFeedback: mine ? { rating: mine.rating, comment: mine.comment } : null,
      // Değerlendirmeler eğitmene isimsiz gösterilir.
      feedback: canManage ? { count: feedback.length, average: feedback.length ? feedback.reduce((n, f) => n + f.rating, 0) / feedback.length : null, comments: feedback.map((f) => f.comment).filter(Boolean) } : null,
    };
  }

  private async replaceStaff(tx: Executor, event: EventRow, trainingId: string, staff: TrainingInput['staff']): Promise<void> {
    for (const s of staff) {
      const [member] = await tx.select({ id: memberships.id }).from(memberships).where(and(eq(memberships.eventId, event.id), eq(memberships.userId, s.userId), eq(memberships.role, s.role), isNull(memberships.revokedAt)));
      if (!member) throw new AppError('VALIDATION', { fields: { staff: 'Yalnızca bu etkinliğe atanmış eğitmen ve yardımcılar seçilebilir.' } });
    }
    const existing = await tx.select().from(trainingStaff).where(eq(trainingStaff.trainingId, trainingId));
    const removed = existing.filter((e) => !staff.some((s) => s.userId === e.userId));
    if (removed.some((r) => r.durationStatus !== 'NOT_SUBMITTED')) throw new AppError('CONFLICT', { message: 'Süre bildirmiş eğitmen eğitimden çıkarılamaz.' });
    if (removed.length) await tx.delete(trainingStaff).where(inArray(trainingStaff.id, removed.map((r) => r.id)));
    if (staff.length) await tx.insert(trainingStaff).values(staff.map((s) => ({ ...s, trainingId }))).onConflictDoNothing();
  }

  async create(event: EventRow, body: TrainingInput) {
    return this.db.transaction(async (tx) => {
      const { staff, ...values } = body;
      const [row] = await tx.insert(trainings).values({ ...values, eventId: event.id }).returning();
      await this.replaceStaff(tx, event, row!.id, staff);
      await this.notify.users(tx, staff.map((s) => s.userId), { title: `Eğitime atandınız: ${row!.title}`, body: trDate(row!.startsAt), link: `/panel/${event.slug}/egitimler/${row!.id}` });
      return { id: row!.id };
    });
  }

  /** Saat veya yer değişirse katılımcılar ve eğitmenler bilgilendirilir. */
  async update(event: EventRow, id: string, body: TrainingInput): Promise<void> {
    const before = await this.training(event, id);
    const { staff, ...values } = body;
    const moved = before.startsAt.getTime() !== body.startsAt.getTime() || before.endsAt.getTime() !== body.endsAt.getTime() || before.location !== body.location;
    await this.db.transaction(async (tx) => {
      await tx.update(trainings).set({ ...values, ...(moved && { status: 'CHANGED' as const }) }).where(eq(trainings.id, id));
      await this.replaceStaff(tx, event, id, staff);
      if (moved) {
        const notice = { title: `Program değişti: ${body.title}`, body: `${trDate(body.startsAt)} · ${body.location}`, link: `/panel/${event.slug}/egitimler/${id}` };
        await this.notify.roles(tx, event.id, ['PARTICIPANT'], notice);
        await this.notify.users(tx, staff.map((s) => s.userId), notice);
      }
    });
  }

  async cancel(event: EventRow, id: string): Promise<void> {
    const training = await this.training(event, id);
    await this.db.transaction(async (tx) => {
      await tx.update(trainings).set({ status: 'CANCELLED' }).where(eq(trainings.id, id));
      await this.notify.roles(tx, event.id, ['PARTICIPANT', 'INSTRUCTOR', 'ASSISTANT'], { title: `Eğitim iptal edildi: ${training.title}`, link: `/panel/${event.slug}/egitimler` });
      await this.audit.record(tx, { action: 'training.cancelled', entityType: 'training', entityId: id, eventId: event.id });
    });
  }

  // ── Materyal, soru, değerlendirme ───────────────────────────────────────
  async addMaterial(event: EventRow, me: AuthUser, id: string, body: MaterialInput, upload: Express.Multer.File | undefined): Promise<void> {
    await this.assertStaff(event, me, id);
    if (Boolean(upload) === Boolean(body.url)) throw new AppError('VALIDATION', { fields: { file: 'Bir dosya yükleyin ya da bağlantı girin.' } });
    const file = upload && await this.files.store(upload, { kind: 'material', bucket: 'PRIVATE', ownerId: me.id, maxMb: 50, quotaMb: event.settings.storage.userQuotaMb });
    await this.db.insert(materials).values({ trainingId: id, uploadedBy: me.id, type: body.type, title: body.title, fileId: file?.id, url: file ? null : body.url });
  }

  async material(event: EventRow, id: string) {
    const [row] = await this.db.select({ fileId: materials.fileId }).from(materials).innerJoin(trainings, eq(trainings.id, materials.trainingId)).where(and(eq(materials.id, id), eq(trainings.eventId, event.id)));
    return found(row?.fileId ? await this.files.find(row.fileId) : undefined);
  }

  async removeMaterial(event: EventRow, me: AuthUser, id: string): Promise<void> {
    const [row] = await this.db.select({ material: materials }).from(materials).innerJoin(trainings, eq(trainings.id, materials.trainingId)).where(and(eq(materials.id, id), eq(trainings.eventId, event.id)));
    const { material } = found(row);
    await this.assertStaff(event, me, material.trainingId);
    await this.db.delete(materials).where(eq(materials.id, id));
    if (material.fileId) await this.files.remove(this.db, material.fileId);
  }

  async ask(event: EventRow, me: AuthUser, id: string, body: string): Promise<void> {
    const training = await this.training(event, id);
    await this.db.transaction(async (tx) => {
      await tx.insert(trainingQuestions).values({ trainingId: id, askedBy: me.id, body });
      await this.notify.users(tx, (await this.staffOf([id])).map((s) => s.userId), { title: `Yeni soru: ${training.title}`, body: body.slice(0, 140), link: `/panel/${event.slug}/egitimler/${id}` });
    });
  }

  async answer(event: EventRow, me: AuthUser, questionId: string, answer: string): Promise<void> {
    const [row] = await this.db.select({ q: trainingQuestions, eventId: trainings.eventId }).from(trainingQuestions).innerJoin(trainings, eq(trainings.id, trainingQuestions.trainingId)).where(and(eq(trainingQuestions.id, questionId), eq(trainings.eventId, event.id)));
    const { q } = found(row);
    await this.assertStaff(event, me, q.trainingId);
    await this.db.transaction(async (tx) => {
      await tx.update(trainingQuestions).set({ answer, answeredBy: me.id, answeredAt: new Date() }).where(eq(trainingQuestions.id, questionId));
      await this.notify.users(tx, [q.askedBy], { title: 'Sorunuz cevaplandı', body: q.body.slice(0, 140), link: `/panel/${event.slug}/egitimler/${q.trainingId}` });
    });
  }

  async rate(event: EventRow, me: AuthUser, id: string, body: { rating: number; comment: string }): Promise<void> {
    const training = await this.training(event, id);
    if (training.startsAt > new Date()) throw new AppError('CONFLICT', { message: 'Eğitim başlamadan değerlendirilemez.' });
    await this.db.insert(trainingFeedback).values({ ...body, trainingId: id, userId: me.id }).onConflictDoUpdate({ target: [trainingFeedback.trainingId, trainingFeedback.userId], set: body });
  }

  // ── QR yoklama ──────────────────────────────────────────────────────────
  /** Kod kısa ömürlüdür ve HMAC ile imzalıdır; ekran görüntüsü süresi dolunca işe yaramaz (AT-08). */
  signQr(trainingId: string, windowId: string, expiresAt: number): string {
    const signature = hmac(this.config.APP_SECRET, `qr:${trainingId}.${windowId}.${expiresAt}`).slice(0, 22); // 132 bit; kısa tutulur ki kod uzaktan da okunsun
    return `${Buffer.from(windowId.replaceAll('-', ''), 'hex').toString('base64url')}.${expiresAt}.${signature}`;
  }

  async openQr(event: EventRow, me: AuthUser, id: string, minutes: number): Promise<void> {
    const training = await this.assertStaff(event, me, id);
    if (training.status === 'CANCELLED') throw new AppError('CONFLICT', { message: 'İptal edilen eğitimde yoklama açılamaz.' });
    await this.db.transaction(async (tx) => {
      await tx.update(qrWindows).set({ closesAt: new Date() }).where(and(eq(qrWindows.trainingId, id), gt(qrWindows.closesAt, new Date())));
      await tx.insert(qrWindows).values({ trainingId: id, openedBy: me.id, closesAt: new Date(Date.now() + minutes * 60_000) });
    });
  }

  async currentQr(event: EventRow, me: AuthUser, id: string) {
    await this.assertStaff(event, me, id);
    const [window] = await this.db.select().from(qrWindows).where(and(eq(qrWindows.trainingId, id), gt(qrWindows.closesAt, new Date()))).orderBy(desc(qrWindows.opensAt)).limit(1);
    const [checkedIn] = await this.db.select({ n: sql<number>`count(*)::int` }).from(attendance).where(and(eq(attendance.trainingId, id), inArray(attendance.status, ['PRESENT', 'LATE'])));
    if (!window) return { open: false, checkedIn: checkedIn!.n };
    const expiresAt = Date.now() + event.settings.attendance.qrRotateSeconds * 1000;
    const url = `${this.config.APP_URL}/panel/${event.slug}/yoklama?k=${encodeURIComponent(this.signQr(id, window.id, expiresAt))}`;
    return { open: true, checkedIn: checkedIn!.n, closesAt: window.closesAt, expiresAt: new Date(expiresAt), refreshMs: Math.round(event.settings.attendance.qrRotateSeconds * 700), svg: await QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }) };
  }

  async checkIn(event: EventRow, me: AuthUser, token: string) {
    const [encoded = '', expires = '', signature = ''] = token.split('.');
    const hex = Buffer.from(encoded, 'base64url').toString('hex');
    const windowId = hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
    const [window] = hex.length === 32 ? await this.db.select().from(qrWindows).where(eq(qrWindows.id, windowId)) : [];
    if (!window || !safeEqual(token, this.signQr(window.trainingId, windowId, Number(expires))) || !signature) throw new AppError('QR_EXPIRED', { message: 'QR kod geçersiz.' });
    if (Number(expires) < Date.now()) throw new AppError('QR_EXPIRED');
    const { trainingId } = window;
    const training = await this.training(event, trainingId);
    if (window.closesAt <= new Date()) throw new AppError('QR_EXPIRED', { message: 'Yoklama kapandı.' });
    const late = Date.now() > training.startsAt.getTime() + event.settings.attendance.lateAfterMinutes * 60_000;
    const status: AttendanceStatus = late ? 'LATE' : 'PRESENT';
    await this.db.insert(attendance).values({ trainingId, userId: me.id, status, method: 'QR', checkedInAt: new Date() }); // tekrar okutma unique kısıtına takılır (AT-09)
    return { training: training.title, status, at: new Date() };
  }

  async roster(event: EventRow, me: AuthUser, id: string) {
    await this.assertStaff(event, me, id);
    const people = await this.notify.recipients(this.db, event.id, ['PARTICIPANT']);
    const rows = await this.db.select().from(attendance).where(eq(attendance.trainingId, id));
    const changes = await this.db.execute(sql`select c.id, c.old_status as "oldStatus", c.new_status as "newStatus", c.reason, c.created_at as "createdAt", u.full_name as "user", b.full_name as "by"
      from attendance_changes c join attendance a on a.id = c.attendance_id join users u on u.id = a.user_id left join users b on b.id = c.changed_by where a.training_id = ${id} order by c.created_at desc limit 100`);
    return {
      people: people.sort((a, b) => a.fullName.localeCompare(b.fullName, 'tr')).map((p) => {
        const row = rows.find((r) => r.userId === p.id);
        return { userId: p.id, fullName: p.fullName, status: row?.status ?? null, method: row?.method ?? null, checkedInAt: row?.checkedInAt ?? null, note: row?.note ?? '' };
      }), changes: changes.rows,
    };
  }

  /** Manuel kayıt ve düzeltme. İlk kayıt da değişiklik de geçmişe yazılır. */
  async setAttendance(event: EventRow, me: AuthUser, id: string, body: { userId: string; status: AttendanceStatus; note: string; reason: string }): Promise<void> {
    await this.assertStaff(event, me, id);
    await this.db.transaction(async (tx) => {
      const [member] = await tx.select({ id: memberships.id }).from(memberships).where(and(eq(memberships.eventId, event.id), eq(memberships.userId, body.userId), eq(memberships.role, 'PARTICIPANT'), isNull(memberships.revokedAt)));
      found(member);
      const [old] = await tx.select().from(attendance).where(and(eq(attendance.trainingId, id), eq(attendance.userId, body.userId))).for('update');
      const [row] = await tx.insert(attendance).values({ trainingId: id, userId: body.userId, status: body.status, method: 'MANUAL', note: body.note, recordedBy: me.id })
        .onConflictDoUpdate({ target: [attendance.trainingId, attendance.userId], set: { status: body.status, method: 'MANUAL', note: body.note, recordedBy: me.id } }).returning();
      await tx.insert(attendanceChanges).values({ attendanceId: row!.id, oldStatus: old?.status ?? null, newStatus: body.status, changedBy: me.id, reason: body.reason });
    });
  }

  /** Bitmiş ve iptal edilmemiş oturumlar üzerinden; kaydı olmayan oturum mazeretsiz devamsızlıktır. */
  async rates(ex: Executor, event: Pick<EventRow, 'id' | 'settings'>): Promise<AttendanceRate[]> {
    const excusedCounts = event.settings.attendance.excusedCountsAsPresent;
    const { rows } = await ex.execute<Omit<AttendanceRate, 'percent' | 'absent'>>(sql`
      with done as (select id from trainings where event_id = ${event.id} and status <> 'CANCELLED' and ends_at <= now())
      select u.id as "userId", u.full_name as "fullName", (select count(*)::int from done) as total,
        count(a.id) filter (where a.status in ('PRESENT', 'LATE'))::int as attended, count(a.id) filter (where a.status = 'LATE')::int as late, count(a.id) filter (where a.status = 'EXCUSED')::int as excused
      from memberships m join users u on u.id = m.user_id left join attendance a on a.user_id = u.id and a.training_id in (select id from done)
      where m.event_id = ${event.id} and m.role = 'PARTICIPANT' and m.revoked_at is null group by u.id, u.full_name order by u.full_name`);
    return rows.map((r) => {
      const counted = r.attended + (excusedCounts ? r.excused : 0);
      return { ...r, absent: r.total - r.attended - r.excused, percent: r.total ? Math.round((counted / r.total) * 1000) / 10 : null };
    });
  }

  async report(event: EventRow) {
    const { requiredPercent, warnBelowPercent } = event.settings.attendance;
    return { requiredPercent, warnBelowPercent, people: (await this.rates(this.db, event)).map((r) => ({ ...r, state: r.percent === null ? 'NONE' : r.percent < requiredPercent ? 'FAILING' : r.percent < warnBelowPercent ? 'WARNING' : 'OK' })) };
  }

  async mine(event: EventRow, me: AuthUser) {
    const rate = (await this.rates(this.db, event)).find((r) => r.userId === me.id);
    const sessions = await this.list(event, me);
    return { ...event.settings.attendance, rate: rate ?? null, sessions: sessions.filter((s) => s.status !== 'CANCELLED').map((s) => ({ id: s.id, title: s.title, startsAt: s.startsAt, endsAt: s.endsAt, location: s.location, status: s.myAttendance ?? (s.endsAt <= new Date() ? 'ABSENT' : null) })) };
  }
}
