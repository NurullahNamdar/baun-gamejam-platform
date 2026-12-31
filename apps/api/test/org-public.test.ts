import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as s from '../dist/db/schema/index.js';
import { MaintenanceService } from '../dist/modules/maintenance/maintenance.module.js';
import { Harness } from './harness.js';

const h = new Harness();
beforeAll(() => h.start());
afterAll(() => h.stop());
const HOUR = 3_600_000;

describe('Herkese açık sayfa ve arşiv', () => {
  it('taslak etkinlik görünmez; açık yanıtta kişisel veri, puan ve tutar yer almaz', async () => {
    const draft = await h.event('APPLICATION', 'DRAFT');
    expect((await h.anonymous().request('GET', `/public/events/${draft.slug}`)).status).toBe(404);
    expect((await (await h.member(draft.id, 'ORGANIZER')).request('GET', `/events/${draft.id}/preview`)).status).toBe(200);

    const event = await h.event('RESULTS', 'ARCHIVED');
    const dep = await h.department();
    const user = await h.user({ email: '202312345678@ogr.balikesir.edu.tr', fullName: 'Deniz Gizliyurt', phone: '0555 111 22 33' });
    await h.db.insert(s.memberships).values({ eventId: event.id, userId: user.id, role: 'PARTICIPANT' });
    await h.db.insert(s.applications).values({ eventId: event.id, applicantId: user.id, category: 'PROGRAMMER', status: 'CONFIRMED', fullName: user.fullName, studentNo: '202312345678', email: user.email, phone: user.phone!, departmentId: dep.id, classYear: 2, gpa: 3.77 });
    const [team] = await h.db.insert(s.teams).values({ eventId: event.id, name: 'Gizli Bahçe' }).returning();
    await h.db.insert(s.teamMembers).values({ teamId: team!.id, eventId: event.id, userId: user.id, role: 'PROGRAMMER' });
    await h.db.insert(s.sponsors).values({ eventId: event.id, name: 'Destekçi', supportKind: 'CASH', amountKurus: 7_654_321 });
    const page = JSON.stringify((await h.anonymous().request('GET', `/public/events/${event.slug}`)).body);
    expect(page).toContain('Gizli Bahçe');
    expect(page).toContain('Deniz G.');
    expect(page).not.toMatch(/Gizliyurt|202312345678|0555|3\.77|7654321/);
  });

  it('sonuçlar açıklanma zamanından önce hiçbir açık yanıtta görünmez', async () => {
    const event = await h.event('JAM');
    const [team] = await h.db.insert(s.teams).values({ eventId: event.id, name: 'A' }).returning();
    const [game] = await h.db.insert(s.games).values({ eventId: event.id, teamId: team!.id, slug: 'odullu-oyun', title: 'Oyun', status: 'PUBLISHED' }).returning();
    const [category] = await h.db.select().from(s.awardCategories).where(eq(s.awardCategories.eventId, event.id));
    await h.db.insert(s.awards).values({ categoryId: category!.id, gameId: game!.id, place: 1 });
    const read = async () => [(await h.anonymous().request('GET', `/public/events/${event.slug}`)).body.results.awards, (await h.anonymous().request('GET', '/public/games/odullu-oyun')).body.awards];
    expect(await read()).toEqual([[], []]);
    await h.db.update(s.events).set({ settings: { ...event.settings, results: { ...event.settings.results, publishAt: new Date(Date.now() - 1000).toISOString() } } }).where(eq(s.events.id, event.id));
    const [page, gamePage] = await read();
    expect(page.flatMap((a: any) => a.winners)).toHaveLength(1);
    expect(gamePage).toHaveLength(1);
  });

  it('arşivde yıla ve oyun adına göre arama yapılır', async () => {
    const event = await h.event('RESULTS', 'ARCHIVED');
    await h.db.update(s.events).set({ year: 2019 }).where(eq(s.events.id, event.id));
    const [team] = await h.db.insert(s.teams).values({ eventId: event.id, name: 'B' }).returning();
    await h.db.insert(s.games).values({ eventId: event.id, teamId: team!.id, slug: 'zurafa', title: 'Zürafanın Uykusu', status: 'PUBLISHED' });
    const find = async (query: string) => (await h.anonymous().request('GET', `/public/archive?${query}`)).body.items.map((i: any) => i.slug);
    expect(await find('year=2019')).toEqual([event.slug]);
    expect(await find('q=zürafa')).toEqual([event.slug]);
    expect(await find('q=yok%25')).toEqual([]);
  });
});

describe('Bütçe, lojistik ve raporlar', () => {
  it('bütçe sponsor ve hakedişi kaynağından toplar; çakışan ekipman tahsisi reddedilir', async () => {
    const event = await h.event('JAM');
    const organizer = await h.member(event.id, 'ORGANIZER');
    const post = (url: string, body: object) => organizer.request('POST', `/events/${event.id}/${url}`, body);
    await post('sponsors', { name: 'S', url: null, tier: 'Ana', supportKind: 'CASH', amount: 1000, supportNote: '' });
    await post('sponsors', { name: 'T', url: null, tier: 'İkram', supportKind: 'IN_KIND', amount: 500, supportNote: '' });
    await post('budget', { direction: 'EXPENSE', category: 'Yemek', amount: 250.5, entryDate: '2026-12-30', description: '' });
    const [t] = await h.db.insert(s.trainings).values({ eventId: event.id, title: 'E', startsAt: new Date(Date.now() - 9 * HOUR), endsAt: new Date(Date.now() - 7 * HOUR) }).returning();
    const [staff] = await h.db.insert(s.trainingStaff).values({ trainingId: t!.id, userId: organizer.userId, role: 'INSTRUCTOR' }).returning();
    const [payout] = await h.db.insert(s.payouts).values({ staffId: staff!.id, approvedMinutes: 60, hourlyRateKurus: 20_000, amountKurus: 20_000 }).returning();
    await h.db.insert(s.payoutAdjustments).values({ payoutId: payout!.id, deltaMinutes: -15, deltaKurus: -5_000, reason: 'Ara' });
    const budget = (await organizer.request('GET', `/events/${event.id}/budget`)).body;
    expect(budget).toMatchObject({ incomeKurus: 100_000, expenseKurus: 40_050, balanceKurus: 59_950, inKindKurus: 50_000 });

    await post('equipment', { name: 'Tablet', kind: 'Tablet', serialNo: 'X-1' });
    const [item] = await h.db.select().from(s.equipment);
    const assign = (from: number, to: number) => post('equipment-assignments', { equipmentId: item!.id, teamId: null, workspace: 'Salon', fromAt: new Date(from * HOUR).toISOString(), toAt: new Date(to * HOUR).toISOString() });
    expect((await assign(10, 20)).status).toBe(204);
    expect((await assign(15, 25)).status).toBe(409);
    expect((await assign(20, 25)).status).toBe(204);
  });

  it('rapor sayıları tutarlıdır; CSV ve PDF iner; formül içeren hücre etkisizleşir', async () => {
    const event = await h.event('TRAINING');
    const organizer = await h.member(event.id, 'ORGANIZER');
    const dep = await h.department();
    for (let i = 0; i < 3; i++) {
      const u = await h.user();
      await h.db.insert(s.applications).values({ eventId: event.id, applicantId: u.id, category: i ? 'PROGRAMMER' : 'DESIGNER', status: i === 1 ? 'CONFIRMED' : 'REJECTED', fullName: u.fullName, studentNo: `20231234567${i}`, email: u.email, phone: '0', departmentId: dep.id, classYear: 2 + i, gpa: 3, priorRejections: i === 2 ? 1 : 0 });
    }
    const r = (await organizer.request('GET', `/events/${event.id}/reports/applications`)).body;
    expect(r.total).toBe(3);
    expect(r.byCategory).toEqual([{ label: 'PROGRAMMER', n: 2, accepted: 1 }, { label: 'DESIGNER', n: 1, accepted: 0 }]);
    expect(r.byRepeat).toEqual(expect.arrayContaining([{ label: 'Tekrar başvuran', n: 1, accepted: 0 }]));
    expect((await organizer.request('GET', `/events/${event.id}/reports/applications?category=DESIGNER`)).body.total).toBe(1);
    await organizer.request('POST', `/events/${event.id}/budget`, { direction: 'EXPENSE', category: '=HYPERLINK("x")', amount: 1, entryDate: '2026-12-30', description: '' });
    const csv = await organizer.request('GET', `/events/${event.id}/reports/export/maliyet?format=csv`);
    expect(csv.body).toContain(`"'=HYPERLINK`);
    expect((await organizer.request('GET', `/events/${event.id}/reports/export/maliyet?format=pdf`)).headers.get('content-type')).toBe('application/pdf');
    expect((await organizer.request('GET', `/events/${event.id}/reports/compare`)).body.map((e: any) => e.id)).toEqual([event.id]);
  });
});

describe('Zamanlanmış işler', () => {
  it('hatırlatma tekrar çalışsa da aynı kişiye bir kez gider', async () => {
    const event = await h.event('TRAINING');
    const member = await h.member(event.id, 'PARTICIPANT');
    await h.db.insert(s.trainings).values({ eventId: event.id, title: 'Yarınki ders', startsAt: new Date(Date.now() + 5 * HOUR), endsAt: new Date(Date.now() + 7 * HOUR) });
    const service = h.app.get(MaintenanceService);
    await service.sendReminders();
    await service.sendReminders();
    expect(await h.db.select().from(s.notifications).where(eq(s.notifications.userId, member.userId))).toHaveLength(1);
    expect((await h.db.select().from(s.emailOutbox)).filter((m) => m.templateKey === 'reminder' && m.dedupeKey?.endsWith(member.userId))).toHaveLength(1);
  });

  it('devam oranı düşen katılımcı uyarı eşiğinde ve belge eşiğinde birer kez uyarılır', async () => {
    const event = await h.event('TRAINING');
    const [absent, present] = [await h.member(event.id, 'PARTICIPANT'), await h.member(event.id, 'PARTICIPANT')];
    const sessions = await h.db.insert(s.trainings).values([1, 2, 3, 4, 5, 6].map((n) => ({ eventId: event.id, title: `Ders ${n}`, startsAt: new Date(Date.now() - (n + 1) * HOUR), endsAt: new Date(Date.now() - n * HOUR) }))).returning();
    await h.db.insert(s.attendance).values([...sessions.map((t) => ({ trainingId: t.id, userId: present.userId })), ...sessions.slice(0, 5).map((t) => ({ trainingId: t.id, userId: absent.userId }))].map((r) => ({ ...r, status: 'PRESENT' as const, method: 'MANUAL' as const })));
    const service = h.app.get(MaintenanceService);
    const titles = async (userId: string) => (await h.db.select().from(s.notifications).where(eq(s.notifications.userId, userId))).map((n) => n.title).sort();
    await service.sendReminders(); await service.sendReminders();
    expect(await titles(absent.userId)).toEqual(['Devam oranınız sınıra yaklaştı']); // 5/6 = %83,3; eşikler %85 ve %80
    await h.db.update(s.attendance).set({ status: 'ABSENT' }).where(and(eq(s.attendance.userId, absent.userId), eq(s.attendance.trainingId, sessions[0]!.id)));
    await service.sendReminders(); await service.sendReminders();
    expect(await titles(absent.userId)).toEqual(['Devam koşulunun altındasınız', 'Devam oranınız sınıra yaklaştı']);
    expect(await titles(present.userId)).toEqual([]);
  });

  it('saklama süresi dolan transkript silinir, başvuru kaydı kalır', async () => {
    const event = await h.event('RESULTS', 'ARCHIVED');
    const dep = await h.department();
    const user = await h.user();
    const [file] = await h.db.insert(s.files).values({ bucket: 'PRIVATE', objectKey: 'x/y.pdf', originalName: 'y.pdf', mime: 'application/pdf', sizeBytes: 5, sha256: 'x' }).returning();
    await h.db.insert(s.applications).values({ eventId: event.id, applicantId: user.id, category: 'DESIGNER', fullName: 'A', studentNo: '1', email: user.email, phone: '0', departmentId: dep.id, classYear: 2, gpa: 3, transcriptFileId: file!.id });
    const service = h.app.get(MaintenanceService);
    expect((await service.applyRetention()).transcripts).toBe(0);
    await h.db.update(s.events).set({ settings: { ...event.settings, results: { ...event.settings.results, publishAt: new Date(Date.now() - 181 * 24 * HOUR).toISOString() } } }).where(eq(s.events.id, event.id));
    expect((await service.applyRetention()).transcripts).toBe(1);
    const [app] = await h.db.select().from(s.applications).where(eq(s.applications.applicantId, user.id));
    expect(app!.transcriptFileId).toBeNull();
  });

  it('demo modu kapalıyken demo uç noktaları yoktur', async () => {
    expect((await h.anonymous().request('GET', '/demo/mails?email=a@b.com')).status).toBe(404);
    expect((await h.anonymous().request('POST', '/auth/demo', { key: 'yonetici' })).status).toBe(404);
    expect((await h.anonymous().request('GET', '/auth/demo')).body).toEqual([]);
  });
});
