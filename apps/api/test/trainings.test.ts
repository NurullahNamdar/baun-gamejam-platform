import { and, eq } from 'drizzle-orm';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as s from '../dist/db/schema/index.js';
import { TrainingsService } from '../dist/modules/trainings/trainings.service.js';
import { payoutAmount } from '../dist/modules/trainings/payouts.service.js';
import { Harness, type Client } from './harness.js';

const h = new Harness();
beforeAll(() => h.start());
afterAll(() => h.stop());
const HOUR = 3_600_000;

async function training(eventId: string, startsInHours: number, instructor?: Client, role: 'INSTRUCTOR' | 'ASSISTANT' = 'INSTRUCTOR') {
  const startsAt = new Date(Date.now() + startsInHours * HOUR);
  const [row] = await h.db.insert(s.trainings).values({ eventId, title: 'Unity', location: 'Lab', startsAt, endsAt: new Date(startsAt.getTime() + 2 * HOUR) }).returning();
  if (instructor) await h.db.insert(s.trainingStaff).values({ trainingId: row!.id, userId: instructor.userId, role });
  return row!;
}

describe('Yoklama', () => {
  it('AT-08 ve AT-09: süresi dolmuş, sahte ve tekrar okutulan QR reddedilir', async () => {
    const event = await h.event('TRAINING');
    const [teacher, student] = [await h.member(event.id, 'INSTRUCTOR'), await h.member(event.id, 'PARTICIPANT')];
    const t = await training(event.id, -0.1, teacher);
    expect((await teacher.request('POST', `/events/${event.id}/trainings/${t.id}/qr`, { minutes: 10 })).status).toBe(204);
    const qr = (await teacher.request('GET', `/events/${event.id}/trainings/${t.id}/qr`)).body;
    expect(qr.open).toBe(true);
    const service = h.app.get(TrainingsService);
    const [window] = await h.db.select().from(s.qrWindows).where(eq(s.qrWindows.trainingId, t.id));
    const check = (token: string, who = student) => who.request('POST', `/events/${event.id}/attendance/check-in`, { token });
    expect((await check(service.signQr(t.id, window!.id, Date.now() - 1000))).body.code).toBe('QR_EXPIRED');
    const good = service.signQr(t.id, window!.id, Date.now() + 30_000);
    expect((await check(good.replace(/\.(\d+)\./, (_, n) => `.${Number(n) + 99_999}.`))).body.code).toBe('QR_EXPIRED');
    const results = await Promise.all(Array.from({ length: 5 }, () => check(good)));
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.filter((r) => r.body.code === 'ALREADY_CHECKED_IN')).toHaveLength(4);
    await h.db.update(s.qrWindows).set({ closesAt: new Date(Date.now() - 1) });
    expect((await check(good, await h.member(event.id, 'PARTICIPANT'))).body.code).toBe('QR_EXPIRED');
  });

  it('atanmamış eğitmen yoklama açamaz; manuel düzeltme geçmişe yazılır; devam oranı hesaplanır', async () => {
    const event = await h.event('TRAINING');
    const [teacher, stranger, student, organizer] = [await h.member(event.id, 'INSTRUCTOR'), await h.member(event.id, 'INSTRUCTOR'), await h.member(event.id, 'PARTICIPANT'), await h.member(event.id, 'ORGANIZER')];
    const past = [await training(event.id, -30, teacher), await training(event.id, -20, teacher), await training(event.id, -10, teacher), await training(event.id, -5, teacher)];
    await training(event.id, 24, teacher);
    expect((await stranger.request('POST', `/events/${event.id}/trainings/${past[0]!.id}/qr`, { minutes: 5 })).status).toBe(403);
    const set = (i: number, status: string) => teacher.request('PUT', `/events/${event.id}/trainings/${past[i]!.id}/attendance`, { userId: student.userId, status, note: '', reason: 'Listeden işlendi' });
    for (const [i, status] of (['PRESENT', 'LATE', 'EXCUSED'] as const).entries()) expect((await set(i, status)).status).toBe(204);
    expect((await student.request('GET', `/events/${event.id}/attendance/mine`)).body.rate).toMatchObject({ total: 4, attended: 2, excused: 1, absent: 1, percent: 50 });
    await set(2, 'PRESENT');
    const roster = (await teacher.request('GET', `/events/${event.id}/trainings/${past[2]!.id}/attendance`)).body;
    expect(roster.changes.map((c: any) => [c.oldStatus, c.newStatus])).toEqual([['EXCUSED', 'PRESENT'], [null, 'EXCUSED']]);
    expect((await organizer.request('GET', `/events/${event.id}/attendance/report`)).body.people[0]).toMatchObject({ percent: 75, state: 'FAILING' });
  });
});

describe('Hakediş', () => {
  it('AT-16, 17, 18: onaylı tutar tarifeden etkilenmez, düzeltme ayrı kayıttır, başkasının ücreti görünmez', async () => {
    const event = await h.event('TRAINING');
    const [organizer, a, b] = [await h.member(event.id, 'ORGANIZER'), await h.member(event.id, 'INSTRUCTOR'), await h.member(event.id, 'INSTRUCTOR')];
    const t = await training(event.id, -5, a);
    const tariff = (body: object) => organizer.request('PUT', `/events/${event.id}/tariffs`, { role: 'INSTRUCTOR', userId: null, trainingId: null, ...body });
    expect((await tariff({ userId: a.userId, hourlyRate: 1000 })).status).toBe(204);
    expect((await a.request('POST', `/events/${event.id}/trainings/${t.id}/duration`, { minutes: 90 })).status).toBe(204);
    const [staff] = await h.db.select().from(s.trainingStaff).where(eq(s.trainingStaff.trainingId, t.id));
    expect((await a.request('POST', `/events/${event.id}/staff/${staff!.id}/approve-duration`, { minutes: 900 })).status).toBe(403);
    expect((await organizer.request('POST', `/events/${event.id}/staff/${staff!.id}/approve-duration`, { minutes: 90 })).status).toBe(204);
    const row = async () => (await organizer.request('GET', `/events/${event.id}/payouts`)).body.rows[0];
    const { payoutId } = await row();
    expect(await row()).toMatchObject({ hourlyRateKurus: 100_000, amountKurus: 150_000, status: 'PENDING_PAYMENT' });
    expect((await organizer.request('POST', `/events/${event.id}/payouts/${payoutId}/status`, { status: 'APPROVED' })).status).toBe(204);
    await tariff({ userId: a.userId, hourlyRate: 9999 });
    expect(await row()).toMatchObject({ hourlyRateKurus: 100_000, amountKurus: 150_000 });
    await expect(h.db.update(s.payouts).set({ amountKurus: 1 }).where(eq(s.payouts.id, payoutId))).rejects.toThrow();

    expect((await organizer.request('POST', `/events/${event.id}/payouts/${payoutId}/adjustments`, { deltaMinutes: -30, reason: '' })).status).toBe(400);
    expect((await organizer.request('POST', `/events/${event.id}/payouts/${payoutId}/adjustments`, { deltaMinutes: -30, reason: 'Süre fazla girilmiş' })).status).toBe(204);
    expect(await row()).toMatchObject({ amountKurus: 150_000, adjustedMinutes: -30, adjustedKurus: -50_000 });
    expect(await h.db.select().from(s.auditLogs).where(and(eq(s.auditLogs.action, 'payout.adjusted'), eq(s.auditLogs.entityId, payoutId)))).toHaveLength(1);

    expect((await a.request('GET', `/events/${event.id}/payouts/mine`)).body.totals.totalKurus).toBe(100_000);
    expect((await b.request('GET', `/events/${event.id}/payouts/mine`)).body.rows).toHaveLength(0);
    expect((await b.request('GET', `/events/${event.id}/payouts`)).status).toBe(403);
    expect((await b.request('GET', `/events/${event.id}/payouts/export`)).status).toBe(403);
  });

  it('kuruş hesabı kayan nokta hatası vermez', () => {
    expect(payoutAmount(50, 33_333)).toBe(27_778);
    expect(payoutAmount(-30, 100_000)).toBe(-50_000);
  });
});

describe('Belgeler', () => {
  it('AT-22: koşulu sağlayana belge üretilir, iptal edilen belge doğrulamada geçersizdir ve indirilemez', async () => {
    const event = await h.event('RESULTS');
    const [organizer, good, bad] = [await h.member(event.id, 'ORGANIZER'), await h.member(event.id, 'PARTICIPANT'), await h.member(event.id, 'PARTICIPANT')];
    const t = await training(event.id, -5);
    await h.db.insert(s.attendance).values({ trainingId: t.id, userId: good.userId, status: 'PRESENT', method: 'QR' });
    expect((await organizer.request('POST', `/events/${event.id}/certificates/issue`)).body).toEqual({ PARTICIPANT: 1 });
    expect((await organizer.request('POST', `/events/${event.id}/certificates/issue`)).body).toEqual({});
    expect((await bad.request('GET', '/me/certificates')).body).toHaveLength(0);
    const [cert] = (await good.request('GET', '/me/certificates')).body;
    const pdf = await good.request('GET', `/certificates/${cert.id}/pdf`);
    expect(pdf.headers.get('content-type')).toBe('application/pdf');
    expect((await bad.request('GET', `/certificates/${cert.id}/pdf`)).status).toBe(404);
    const verify = () => h.anonymous().request('GET', `/public/certificates/${cert.verifyCode}`);
    const valid = await verify();
    expect(valid.body.status).toBe('VALID');
    expect(JSON.stringify(valid.body)).not.toMatch(/@|userId/);
    expect((await organizer.request('POST', `/events/${event.id}/certificates/${cert.id}/revoke`, { reason: 'Yanlış düzenlendi' })).status).toBe(204);
    expect((await verify()).body.status).toBe('REVOKED');
    expect((await good.request('GET', `/certificates/${cert.id}/pdf`)).status).toBe(409);
  });
});

describe('Medya ve duyuru', () => {
  it('etkinliğe özel ve gizlenen fotoğraf dışarıya açılmaz', async () => {
    const event = await h.event('JAM');
    const [organizer, member] = [await h.member(event.id, 'ORGANIZER'), await h.member(event.id, 'PARTICIPANT')];
    const outsider = await h.as(await h.user());
    const image = await sharp({ create: { width: 30, height: 30, channels: 3, background: '#F28F25' } }).jpeg().toBuffer();
    const post = async (visibility: string) => {
      const f = new FormData();
      f.set('visibility', visibility); f.set('caption', 'Kamp'); f.set('file', new Blob([image as BlobPart]), 'a.jpg');
      return (await member.request('POST', `/events/${event.id}/media`, f)).body.id as string;
    };
    const [secret, open] = [await post('EVENT'), await post('PUBLIC')];
    const status = async (who: Client, id: string) => (await who.request('GET', `/media/${id}/file`)).status;
    expect([await status(member, secret), await status(outsider, secret), await status(h.anonymous(), secret), await status(h.anonymous(), open)]).toEqual([200, 404, 404, 200]);
    expect((await h.anonymous().request('GET', `/public/events/${event.slug}/media`)).body.items.map((i: any) => i.id)).toEqual([open]);
    await member.request('POST', `/events/${event.id}/media/${open}/report`, { reason: 'Uygunsuz içerik' });
    expect((await organizer.request('PUT', `/events/${event.id}/media/${open}/moderation`, { moderation: 'HIDDEN' })).status).toBe(204);
    expect(await status(h.anonymous(), open)).toBe(404);
    expect((await organizer.request('GET', `/events/${event.id}/media-reports`)).body[0].status).toBe('ACTIONED');
  });

  it('duyuru yalnızca hedef role ve zamanı gelince ulaşır', async () => {
    const event = await h.event('JAM');
    const [organizer, member, jury] = [await h.member(event.id, 'ORGANIZER'), await h.member(event.id, 'PARTICIPANT'), await h.member(event.id, 'JURY')];
    const send = (publishAt: Date) => organizer.request('POST', `/events/${event.id}/announcements`, { title: 'Servis saati', body: 'Servis 9.30’da kalkıyor', targetRoles: ['PARTICIPANT'], publishAt: publishAt.toISOString(), sendEmail: true });
    await send(new Date(Date.now() + HOUR));
    expect((await member.request('GET', '/me/notifications')).body.unread).toBe(0);
    await send(new Date(Date.now() - 1000));
    expect((await member.request('GET', '/me/notifications')).body.unread).toBe(1);
    expect((await jury.request('GET', '/me/notifications')).body.unread).toBe(0);
    await member.request('POST', '/me/notifications/read', {});
    expect((await member.request('GET', '/me/notifications')).body.unread).toBe(0);
  });
});
