import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as s from '../dist/db/schema/index.js';
import { MailService } from '../dist/infra/mail.service.js';
import { SelectionService } from '../dist/modules/applications/selection.service.js';
import { Harness, type Client } from './harness.js';

const h = new Harness();
let github: Server;
let githubUp = true;
beforeAll(async () => {
  github = createServer((req, res) => {
    if (!githubUp) { res.writeHead(503).end(); return; }
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify(req.url!.includes('/repos') ? [{ name: 'oyun', description: null, language: 'C#', stargazers_count: 3, html_url: 'https://github.com/x/oyun', fork: false }] : { name: 'X', public_repos: 5, followers: 2 }));
  }).listen(0, '127.0.0.1');
  await new Promise((r) => github.once('listening', r));
  await h.start({ GITHUB_API_URL: `http://127.0.0.1:${(github.address() as AddressInfo).port}`, SMTP_URL: 'smtp://127.0.0.1:1' });
});
afterAll(async () => { await h.stop(); github.close(); });

const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF');
let serial = 202300000;
async function student() {
  const no = String(++serial);
  const user = await h.user({ email: `${no}@ogr.balikesir.edu.tr`, passwordHash: null });
  return { no, user, client: await h.as(user) };
}
function form(data: object, file: Buffer | null = PDF, name = 'transkript.pdf') {
  const f = new FormData();
  f.set('data', JSON.stringify(data));
  if (file) f.set('transcript', new Blob([file as BlobPart]), name);
  return f;
}
const body = (no: string, departmentId: string, extra: object = {}) => ({
  fullName: 'Aday Öğrenci', studentNo: no, phone: '0555 111 22 33', departmentId, classYear: 2, gpa: 3.1, category: 'PROGRAMMER', answers: { motivasyon: 'Oyun yapmak istiyorum' }, ...extra,
});
async function apply(event: { id: string; slug: string }, departmentId: string, extra: object = {}) {
  const st = await student();
  const res = await st.client.request('POST', `/apply/${event.slug}`, form(body(st.no, departmentId, extra)));
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return { ...st, id: res.body.id as string };
}
async function score(organizer: Client, eventId: string, applicationId: string, value: number) {
  const criteria = (await organizer.request('GET', `/events/${eventId}/review-criteria`)).body as { id: string }[];
  const res = await organizer.request('PUT', `/events/${eventId}/applications/${applicationId}/review`, { scores: Object.fromEntries(criteria.map((c) => [c.id, value])), privateNote: 'gizli not', submit: true });
  expect(res.status, JSON.stringify(res.body)).toBe(204);
}

describe('Başvuru', () => {
  it('AT-01: mükerrer başvuru eş zamanlı gelse bile tek kayıt oluşur', async () => {
    const event = await h.event();
    const dep = await h.department();
    const st = await student();
    const results = await Promise.all(Array.from({ length: 6 }, () => st.client.request('POST', `/apply/${event.slug}`, form(body(st.no, dep.id)))));
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.body.code === 'DUPLICATE_APPLICATION')).toHaveLength(5);
    expect(await h.db.select().from(s.applications).where(eq(s.applications.eventId, event.id))).toHaveLength(1);
    expect(await h.db.select().from(s.files).where(eq(s.files.ownerId, st.user.id))).toHaveLength(1);
  });

  it('yalnızca doğrulanmış BAÜN e-postası, eşleşen numara ve açık dönem kabul edilir', async () => {
    const event = await h.event();
    const dep = await h.department();
    const outsider = await h.as(await h.user({ email: 'biri@gmail.com' }));
    expect((await outsider.request('POST', `/apply/${event.slug}`, form(body('202300001', dep.id)))).body.code).toBe('EMAIL_DOMAIN');
    const st = await student();
    expect((await st.client.request('POST', `/apply/${event.slug}`, form(body('202399999', dep.id)))).body.code).toBe('STUDENT_NO_MISMATCH');
    const closed = await h.event('TRAINING');
    expect((await st.client.request('POST', `/apply/${closed.slug}`, form(body(st.no, dep.id)))).body.code).toBe('PHASE_CLOSED');
  });

  it('zorunlu dinamik alan, bilinmeyen alan ve PDF olmayan transkript reddedilir', async () => {
    const event = await h.event();
    const dep = await h.department();
    const st = await student();
    const send = (data: object, file?: Buffer) => st.client.request('POST', `/apply/${event.slug}`, form(data, file));
    expect((await send(body(st.no, dep.id, { answers: {} }))).body.fields['answers.motivasyon']).toBeTruthy();
    expect((await send(body(st.no, dep.id, { answers: { motivasyon: 'x', yetkisiz: 1 } }))).status).toBe(400);
    expect((await send(body(st.no, dep.id), Buffer.from('merhaba'))).body.code).toBe('FILE_TYPE');
    expect((await send(body(st.no, dep.id), Buffer.from('%PDF-1.4\n<</OpenAction<</S/JavaScript/JS(app.alert(1))>>>>\n%%EOF'))).body.code).toBe('FILE_UNSAFE');
    expect(await h.db.select().from(s.files).where(eq(s.files.ownerId, st.user.id))).toHaveLength(0);
  });

  it('AT-06: transkripti yalnızca sahibi ve o etkinliğin organizatörü açar; görüntüleme denetlenir', async () => {
    const [event, other] = [await h.event(), await h.event()];
    const dep = await h.department();
    const owner = await apply(event, dep.id);
    const stranger = await student();
    const organizer = await h.member(event.id, 'ORGANIZER');
    const otherOrganizer = await h.member(other.id, 'ORGANIZER');
    expect((await owner.client.request('GET', `/me/applications/${owner.id}/transcript`)).status).toBe(200);
    expect((await stranger.client.request('GET', `/me/applications/${owner.id}/transcript`)).status).toBe(404);
    expect((await stranger.client.request('GET', `/events/${event.id}/applications/${owner.id}/transcript`)).status).toBe(404);
    expect((await otherOrganizer.request('GET', `/events/${other.id}/applications/${owner.id}/transcript`)).status).toBe(404);
    const ok = await organizer.request('GET', `/events/${event.id}/applications/${owner.id}/transcript`);
    expect(ok.status).toBe(200);
    expect(ok.headers.get('cache-control')).toContain('no-store');
    expect(await h.db.select().from(s.auditLogs).where(and(eq(s.auditLogs.action, 'transcript.viewed'), eq(s.auditLogs.entityId, owner.id)))).toHaveLength(1);
  });

  it('organizatör notu ve puanı başvuru sahibine gösterilmez; diğer organizatörün puanı kendi puanından önce gizlidir', async () => {
    const event = await h.event();
    const app = await apply(event, (await h.department()).id);
    const [a, b] = [await h.member(event.id, 'ORGANIZER'), await h.member(event.id, 'ORGANIZER')];
    await score(a, event.id, app.id, 9);
    expect(JSON.stringify((await app.client.request('GET', `/me/applications/${app.id}`)).body)).not.toMatch(/gizli not|scores|priorRejections/);
    const before = (await b.request('GET', `/events/${event.id}/applications/${app.id}`)).body;
    expect([before.otherReviews.length, before.otherReviewCount]).toEqual([0, 1]);
    await score(b, event.id, app.id, 7);
    expect((await b.request('GET', `/events/${event.id}/applications/${app.id}`)).body.otherReviews).toHaveLength(1);
  });

  it('AT-21: GitHub kesintisinde önbellekteki veri "eski" işaretiyle döner', async () => {
    const event = await h.event();
    const app = await apply(event, (await h.department()).id, { githubUsername: 'ornek-aday' });
    const organizer = await h.member(event.id, 'ORGANIZER');
    const get = async () => (await organizer.request('GET', `/events/${event.id}/applications/${app.id}/github`));
    expect((await get()).body.status).toBe('fresh');
    await h.db.update(s.githubCache).set({ fetchedAt: new Date(Date.now() - 86_400_000) });
    githubUp = false;
    const stale = await get();
    expect([stale.status, stale.body.status, stale.body.data.repos.length]).toEqual([200, 'stale', 1]);
    githubUp = true;
  });
});

describe('Seçim ve kabul', () => {
  it('AT-03: önceki yıl reddi tanınır, öncelik puanı sıralamayı etkiler; puanlanmamış aday varken liste oluşmaz', async () => {
    const [old, event] = [await h.event('RESULTS'), await h.event()];
    const dep = await h.department();
    const st = await student();
    await h.db.insert(s.applications).values({ eventId: old.id, applicantId: st.user.id, category: 'PROGRAMMER', status: 'REJECTED', fullName: 'A', studentNo: st.no, email: st.user.email, phone: '0', departmentId: dep.id, classYear: 1, gpa: 3 });
    const res = await st.client.request('POST', `/apply/${event.slug}`, form(body(st.no, dep.id, { classYear: 4 })));
    const rival = await apply(event, dep.id, { classYear: 4, gpa: 3.9 });
    const organizer = await h.member(event.id, 'ORGANIZER');
    const run = () => organizer.request('POST', `/events/${event.id}/selection/run`, { waitlist: { PROGRAMMER: 1, DESIGNER: 0 } });
    expect((await run()).status).toBe(409);
    await score(organizer, event.id, res.body.id, 8);
    await score(organizer, event.id, rival.id, 8);
    await h.db.update(s.quotas).set({ capacity: 1 }).where(eq(s.quotas.eventId, event.id));
    expect((await run()).body).toEqual({ PRIMARY: 1, WAITLIST: 1, REJECTED: 0 });
    const { rows } = (await organizer.request('GET', `/events/${event.id}/selection`)).body;
    expect(rows.map((r: any) => [r.id, r.list, r.score, r.bonus])).toEqual([[res.body.id, 'PRIMARY', 80, 5], [rival.id, 'WAITLIST', 80, 0]]);
    expect((await organizer.request('PUT', `/events/${event.id}/selection/${rival.id}`, { list: 'PRIMARY', reason: '' })).status).toBe(400);
  });

  it('AT-02: son kontenjana gelen eş zamanlı onaylardan yalnızca biri kabul edilir', async () => {
    const event = await h.event();
    const dep = await h.department();
    await h.db.update(s.quotas).set({ capacity: 1 }).where(eq(s.quotas.eventId, event.id));
    const candidates = [];
    for (let i = 0; i < 12; i++) {
      const app = await apply(event, dep.id);
      await h.db.update(s.applications).set({ status: 'SELECTED' }).where(eq(s.applications.id, app.id));
      await h.db.insert(s.invitations).values({ applicationId: app.id, expiresAt: new Date(Date.now() + 3_600_000) });
      candidates.push(app);
    }
    const results = await Promise.all(candidates.map((c) => c.client.request('POST', `/me/applications/${c.id}/respond`, { accept: true })));
    expect(results.filter((r) => r.status === 204)).toHaveLength(1);
    expect(results.filter((r) => r.body?.code === 'QUOTA_FULL')).toHaveLength(11);
    const [quota] = await h.db.select().from(s.quotas).where(and(eq(s.quotas.eventId, event.id), eq(s.quotas.category, 'PROGRAMMER')));
    expect(quota!.confirmedCount).toBe(1);
    expect(await h.db.select().from(s.memberships).where(and(eq(s.memberships.eventId, event.id), eq(s.memberships.role, 'PARTICIPANT')))).toHaveLength(1);
  });

  it('AT-04: SMTP hatasında kabul kaydı korunur, e-posta tekrar denenir; süresi dolan davetin yeri yedeğe geçer', async () => {
    const event = await h.event();
    const dep = await h.department();
    const [first, second] = [await apply(event, dep.id, { gpa: 3.9 }), await apply(event, dep.id, { gpa: 2.5 })];
    const organizer = await h.member(event.id, 'ORGANIZER');
    await score(organizer, event.id, first.id, 9);
    await score(organizer, event.id, second.id, 6);
    await h.db.update(s.quotas).set({ capacity: 1 }).where(eq(s.quotas.eventId, event.id));
    await organizer.request('POST', `/events/${event.id}/selection/run`, { waitlist: { PROGRAMMER: 5, DESIGNER: 5 } });
    expect((await first.client.request('GET', `/me/applications/${first.id}`)).body.status).toBe('SUBMITTED');
    expect((await organizer.request('POST', `/events/${event.id}/selection/announce`)).body).toEqual({ invited: 1 });
    expect((await organizer.request('POST', `/events/${event.id}/selection/announce`)).status).toBe(409);

    await h.db.update(s.emailOutbox).set({ status: 'SENT' }).where(eq(s.emailOutbox.templateKey, 'application.received'));
    await h.app.get(MailService).deliverPending(100);
    const mails = await h.db.select().from(s.emailOutbox).where(and(eq(s.emailOutbox.eventId, event.id), eq(s.emailOutbox.templateKey, 'application.accepted')));
    expect(mails.map((m) => [m.status, m.attempts])).toEqual([['PENDING', 1]]);
    expect(mails[0]!.lastError).toMatch(/^E[A-Z]+$/); // hata kodu kaydedilir, adres veya içerik kaydedilmez
    expect((await first.client.request('GET', `/me/applications/${first.id}`)).body.invitation.status).toBe('SENT');
    await h.db.update(s.emailOutbox).set({ status: 'FAILED' }).where(eq(s.emailOutbox.id, mails[0]!.id));
    expect((await organizer.request('POST', `/events/${event.id}/mails/${mails[0]!.id}/retry`)).status).toBe(204);
    const service = h.app.get(MailService) as unknown as { transport: unknown; deliverPending: (n: number) => Promise<number> };
    const real = service.transport; const delivered: string[] = [];
    service.transport = { sendMail: async (m: { text: string }) => { delivered.push(m.text); } };
    await service.deliverPending(100); service.transport = real;
    const [sent] = await h.db.select().from(s.emailOutbox).where(eq(s.emailOutbox.id, mails[0]!.id));
    expect(sent!.status).toBe('SENT');
    expect(delivered.join()).toMatch(/etkinlestir\?t=[\w-]{20,}/); // kişiye giden metinde bağlantı tam
    expect(sent!.body).toContain('?t=[gizlendi]'); // saklanan kopyada belirteç yok

    await h.db.update(s.invitations).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(s.invitations.applicationId, first.id));
    expect((await first.client.request('POST', `/me/applications/${first.id}/respond`, { accept: true })).body.code).toBe('INVITATION_EXPIRED');
    await h.app.get(SelectionService).expireInvitations();
    expect((await second.client.request('GET', `/me/applications/${second.id}`)).body).toMatchObject({ status: 'SELECTED', invitation: { status: 'SENT' } });
    expect((await second.client.request('POST', `/me/applications/${second.id}/respond`, { accept: true })).status).toBe(204);
  });

  it('seçim listesi Excel olarak iner; CSV içindeki formül etkisizleştirilir', async () => {
    const event = await h.event();
    const app = await apply(event, (await h.department()).id, { fullName: '=HYPERLINK("http://kotu")' });
    const organizer = await h.member(event.id, 'ORGANIZER');
    await score(organizer, event.id, app.id, 5);
    await organizer.request('POST', `/events/${event.id}/selection/run`, { waitlist: { PROGRAMMER: 0, DESIGNER: 0 } });
    const csv = await organizer.request('GET', `/events/${event.id}/selection/export?format=csv`);
    expect(csv.body).toContain(`"'=HYPERLINK(""http://kotu"")"`);
    expect((await organizer.request('GET', `/events/${event.id}/selection/export`)).headers.get('content-type')).toContain('spreadsheetml');
  });
});
