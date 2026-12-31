import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { and, eq, isNull } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as s from '../dist/db/schema/index.js';
import { JamService } from '../dist/modules/jam/jam.service.js';
import { rankGames } from '../dist/modules/jury/ranking.js';
import { generateTeams } from '../dist/modules/teams/team-generator.js';
import { Harness, type Client } from './harness.js';

const h = new Harness();
beforeAll(() => h.start());
afterAll(() => h.stop());

function zip(files: Record<string, string>): Buffer {
  const dir = mkdtempSync(path.join(tmpdir(), 'zip-'));
  writeFileSync(path.join(dir, 'files.json'), JSON.stringify(files));
  execFileSync('python3', ['-c', 'import json,zipfile,sys\nz=zipfile.ZipFile("o.zip","w")\n[z.writestr(k,v) for k,v in json.load(open("files.json")).items()]\nz.close()'], { cwd: dir });
  return readFileSync(path.join(dir, 'o.zip'));
}
const buildForm = (bytes: Buffer, name = 'oyun.zip') => { const f = new FormData(); f.set('notes', 'ilk sürüm'); f.set('file', new Blob([bytes as BlobPart]), name); return f; };

async function participant(eventId: string, category: 'PROGRAMMER' | 'DESIGNER'): Promise<Client> {
  const dep = await h.department();
  const user = await h.user();
  await h.db.insert(s.applications).values({ eventId, applicantId: user.id, category, status: 'CONFIRMED', fullName: user.fullName, studentNo: user.id.slice(0, 12), email: user.email, phone: '0', departmentId: dep.id, classYear: 2, gpa: 3 });
  await h.db.insert(s.memberships).values({ eventId, userId: user.id, role: 'PARTICIPANT' });
  return h.as(user);
}
async function teamOf(event: { id: string }, name: string, ...members: Client[]) {
  const [team] = await h.db.insert(s.teams).values({ eventId: event.id, name }).returning();
  for (const m of members) await h.db.insert(s.teamMembers).values({ teamId: team!.id, eventId: event.id, userId: m.userId, role: 'PROGRAMMER' });
  return team!;
}
const game = (title = 'Yıldız Avı') => ({ title, descriptionMd: '', genre: 'Platform', engine: 'Godot', technologies: ['GDScript'], howToPlay: 'Ok tuşları', videoUrl: null, githubUrl: null, credits: [] });
async function finalGame(event: { id: string }, title: string, status: 'PUBLISHED' | 'PENDING_APPROVAL' = 'PUBLISHED') {
  const team = await teamOf(event, `${title} Takımı`);
  const [g] = await h.db.insert(s.games).values({ eventId: event.id, teamId: team.id, slug: team.id, title, status }).returning();
  await h.db.insert(s.gameBuilds).values({ gameId: g!.id, versionNo: 1, downloadUrl: 'https://example.com/a.zip', isFinal: true });
  return g!;
}

describe('Takım oluşturma', () => {
  const rules = { teamCount: 8, composition: { PROGRAMMER: 2, DESIGNER: 1 }, balanceByScore: true };
  const people = (p: number, d: number) => [...Array.from({ length: p }, (_, i) => ({ userId: `p${i}`, category: 'PROGRAMMER' as const, score: 50 + i * 3 })), ...Array.from({ length: d }, (_, i) => ({ userId: `d${i}`, category: 'DESIGNER' as const, score: 50 + i * 5 }))];

  it('AT-10: tasarımcı yetersizse hiçbir takım üretilmez', async () => {
    expect(() => generateTeams(people(16, 7), rules, 1)).toThrow(/tasarımcı: 8 gerekli, 7 var/);
    const event = await h.event('JAM');
    const organizer = await h.member(event.id, 'ORGANIZER');
    for (let i = 0; i < 2; i++) await participant(event.id, 'PROGRAMMER');
    const res = await organizer.request('POST', `/events/${event.id}/teams/preview`, {});
    expect(res.body.code).toBe('TEAM_RULES_UNSATISFIABLE');
    expect(await h.db.select().from(s.teamRuns).where(eq(s.teamRuns.eventId, event.id))).toHaveLength(0);
  });

  it('16 programcı + 8 tasarımcı: her takım 2+1, herkes bir kez; aynı tohum aynı sonucu, farklı tohum farklı sonucu verir', () => {
    const pool = people(16, 8);
    const { teams } = generateTeams(pool, rules, 42);
    expect(teams).toHaveLength(8);
    for (const t of teams) expect(t.members.map((m) => m.role).sort()).toEqual(['DESIGNER', 'PROGRAMMER', 'PROGRAMMER']);
    expect(new Set(teams.flatMap((t) => t.members.map((m) => m.userId))).size).toBe(24);
    expect(generateTeams(pool, rules, 42).teams).toEqual(teams);
    expect(generateTeams(pool, rules, 43).teams).not.toEqual(teams);
    const totals = teams.map((t) => t.members.reduce((n, m) => n + pool.find((p) => p.userId === m.userId)!.score, 0));
    expect(Math.max(...totals) - Math.min(...totals)).toBeLessThanOrEqual(20); // havuzdaki tekil fark 45'e kadar çıkıyor
  });

  it('ön izleme onaylanınca takımlar yazılır; gerekçesiz değişiklik reddedilir', async () => {
    const event = await h.event('JAM');
    await h.db.update(s.events).set({ settings: { ...event.settings, teams: { teamCount: 2, composition: { PROGRAMMER: 1, DESIGNER: 1 }, balanceByScore: false } } }).where(eq(s.events.id, event.id));
    const organizer = await h.member(event.id, 'ORGANIZER');
    const people = [await participant(event.id, 'PROGRAMMER'), await participant(event.id, 'PROGRAMMER'), await participant(event.id, 'DESIGNER'), await participant(event.id, 'DESIGNER')];
    const run = (await organizer.request('POST', `/events/${event.id}/teams/preview`, { seed: 7 })).body;
    expect((await people[0]!.request('GET', `/events/${event.id}/team`)).body.team).toBeNull();
    expect((await organizer.request('POST', `/events/${event.id}/teams/runs/${run.id}/commit`)).status).toBe(204);
    expect((await people[0]!.request('GET', `/events/${event.id}/team`)).body.members).toHaveLength(2);
    const { teams } = (await organizer.request('GET', `/events/${event.id}/teams`)).body;
    const target = teams.find((t: any) => !t.members.some((m: any) => m.userId === people[0]!.userId));
    expect((await organizer.request('POST', `/events/${event.id}/teams/${target.id}/members`, { userId: people[0]!.userId, reason: '' })).status).toBe(400);
    expect((await organizer.request('POST', `/events/${event.id}/teams/${target.id}/members`, { userId: people[0]!.userId, reason: 'Deneyim dengesi için' })).status).toBe(204);
  });
});

describe('Yaratıcı girdiler', () => {
  it('takım arkadaşı olmayan kimse göremez; geçersiz renk reddedilir', async () => {
    const event = await h.event('TRAINING');
    const [a, b, c] = [await participant(event.id, 'PROGRAMMER'), await participant(event.id, 'DESIGNER'), await participant(event.id, 'DESIGNER')];
    const { defs } = (await a.request('GET', `/events/${event.id}/creative/mine`)).body;
    const [concept, color] = [defs.find((d: any) => d.type === 'CONCEPT'), defs.find((d: any) => d.type === 'COLOR')];
    expect((await a.request('PUT', `/events/${event.id}/creative/mine`, { values: { [color.id]: ['mavi'] } })).status).toBe(400);
    expect((await a.request('PUT', `/events/${event.id}/creative/mine`, { values: { [concept.id]: ['deniz feneri', 'pusula'], [color.id]: ['#31B7BC'] } })).status).toBe(204);
    expect((await b.request('GET', `/events/${event.id}/creative`)).status).toBe(403);
    await teamOf(event, 'A', a, b);
    await teamOf(event, 'B', c);
    expect(JSON.stringify((await b.request('GET', `/events/${event.id}/team`)).body.creative)).toContain('deniz feneri');
    expect(JSON.stringify((await c.request('GET', `/events/${event.id}/team`)).body)).not.toContain('deniz feneri');
  });
});

describe('Jam ve oyun teslimi', () => {
  it('AT-11: yarışma teması açıklanma zamanından önce hiçbir yanıtta yer almaz', async () => {
    const event = await h.event('JAM');
    const [organizer, member] = [await h.member(event.id, 'ORGANIZER'), await participant(event.id, 'PROGRAMMER')];
    await teamOf(event, 'A', member);
    const soon = new Date(Date.now() + 1500).toISOString();
    expect((await organizer.request('PUT', `/events/${event.id}/jam/theme`, { title: 'GIZLI-TEMA', descriptionMd: 'GIZLI-ACIKLAMA', revealAt: soon })).status).toBe(204);
    const before = await member.request('GET', `/events/${event.id}/team`);
    expect(before.body.theme).toMatchObject({ revealed: false, title: null });
    expect(JSON.stringify(before.body)).not.toContain('GIZLI');
    expect((await member.request('GET', `/events/${event.id}/jam`)).status).toBe(403);
    await new Promise((r) => setTimeout(r, 1700));
    expect((await member.request('GET', `/events/${event.id}/team`)).body.theme.title).toBe('GIZLI-TEMA');
    expect((await organizer.request('PUT', `/events/${event.id}/jam/theme`, { title: 'Yeni', descriptionMd: '', revealAt: soon })).status).toBe(409);
  });

  it('AT-12: takımdan ayrılan üye çalışma alanına ve teslime anında erişemez', async () => {
    const event = await h.event('JAM');
    const [organizer, a, b] = [await h.member(event.id, 'ORGANIZER'), await participant(event.id, 'PROGRAMMER'), await participant(event.id, 'DESIGNER')];
    await teamOf(event, 'A', a, b);
    expect((await a.request('PUT', `/events/${event.id}/team/game`, game())).status).toBe(200);
    expect((await organizer.request('DELETE', `/events/${event.id}/participants/${a.userId}`, { reason: 'Sağlık nedeniyle ayrıldı' })).status).toBe(204);
    expect((await a.request('GET', `/events/${event.id}/team`)).status).toBe(404);
    expect((await a.request('PUT', `/events/${event.id}/team/game`, game('Ele geçirildi'))).status).toBe(404);
    expect((await b.request('GET', `/events/${event.id}/team`)).body.game.title).toBe('Yıldız Avı');
    expect(await h.db.select().from(s.teamMembers).where(and(eq(s.teamMembers.eventId, event.id), isNull(s.teamMembers.leftAt)))).toHaveLength(1);
  });

  it('AT-13: süre sonrası teslim ve kesin sürümden sonra değişiklik engellenir; uzatma yalnızca o takıma açılır', async () => {
    const event = await h.event('JAM');
    const [organizer, a, b] = [await h.member(event.id, 'ORGANIZER'), await participant(event.id, 'PROGRAMMER'), await participant(event.id, 'PROGRAMMER')];
    const team = await teamOf(event, 'A', a);
    await teamOf(event, 'B', b);
    for (const m of [a, b]) await m.request('PUT', `/events/${event.id}/team/game`, game());
    const past = { ...event.settings, jam: { ...event.settings.jam, submissionDeadline: new Date(Date.now() - 60_000).toISOString() } };
    await h.db.update(s.events).set({ settings: past }).where(eq(s.events.id, event.id));
    const submit = (m: Client) => m.request('POST', `/events/${event.id}/team/game/builds`, buildForm(zip({ 'index.html': '<h1>oyun</h1>' })));
    expect((await submit(a)).body.code).toBe('DEADLINE_PASSED');
    expect((await organizer.request('POST', `/events/${event.id}/jam/extensions`, { teamId: team.id, newDeadline: new Date(Date.now() + 3_600_000).toISOString(), reason: 'Elektrik kesintisi' })).status).toBe(204);
    const first = await submit(a);
    expect([first.status, first.body.versionNo, first.body.playable]).toEqual([201, 1, true]);
    expect((await submit(b)).body.code).toBe('DEADLINE_PASSED');
    expect((await submit(a)).body.versionNo).toBe(2);
    expect((await a.request('POST', `/events/${event.id}/team/game/builds/${first.body.id}/finalize`)).status).toBe(204);
    expect((await submit(a)).body.code).toBe('BUILD_FINALIZED');
    await expect(h.db.update(s.gameBuilds).set({ notes: 'değişti' }).where(eq(s.gameBuilds.id, first.body.id))).rejects.toThrow();
  });

  it('süre dolunca kesinleştirilmemiş oyunun son sürümü otomatik jüriye gider', async () => {
    const event = await h.event('JAM');
    const team = await teamOf(event, 'A');
    const [g] = await h.db.insert(s.games).values({ eventId: event.id, teamId: team.id, slug: 'oto', title: 'Oto' }).returning();
    await h.db.insert(s.gameBuilds).values([1, 2].map((versionNo) => ({ gameId: g!.id, versionNo, downloadUrl: 'https://example.com/a.zip' })));
    await h.app.get(JamService).finalizeExpired();
    expect(await h.db.select().from(s.gameBuilds).where(and(eq(s.gameBuilds.gameId, g!.id), eq(s.gameBuilds.isFinal, true)))).toHaveLength(0);
    await h.db.update(s.events).set({ settings: { ...event.settings, jam: { ...event.settings.jam, submissionDeadline: new Date(Date.now() - 1000).toISOString() } } }).where(eq(s.events.id, event.id));
    await h.app.get(JamService).finalizeExpired();
    expect((await h.db.select().from(s.gameBuilds).where(and(eq(s.gameBuilds.gameId, g!.id), eq(s.gameBuilds.isFinal, true)))).map((b) => b.versionNo)).toEqual([2]);
  });

  it('AT-23: HTML5 oyun ayrı adresten sandbox ile sunulur, o adresten API açılmaz; tehlikeli paket reddedilir', async () => {
    const event = await h.event('JAM');
    const a = await participant(event.id, 'PROGRAMMER');
    await teamOf(event, 'A', a);
    await a.request('PUT', `/events/${event.id}/team/game`, game());
    const send = (files: Record<string, string>) => a.request('POST', `/events/${event.id}/team/game/builds`, buildForm(zip(files)));
    expect((await send({ 'index.html': 'x', '../../kacak.html': 'x' })).body.code).toBe('FILE_UNSAFE');
    expect((await send({ 'index.html': 'x', 'sunucu.php': '<?php' })).body.code).toBe('FILE_UNSAFE');
    expect((await send({ 'Oyun/index.html': '<h1>OYUN</h1>', 'Oyun/js/a.js': '1' })).body.playable).toBe(true);
    const [build] = await h.db.select().from(s.gameBuilds).innerJoin(s.games, eq(s.games.id, s.gameBuilds.gameId)).where(eq(s.games.eventId, event.id));
    const get = (url: string) => new Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }>((resolve) => {
      http.get(new URL(url, h.base), { headers: { host: 'games.localhost:3001' } }, (res) => { let body = ''; res.on('data', (c) => { body += c; }).on('end', () => resolve({ status: res.statusCode!, headers: res.headers, body })); });
    });
    const page = await get(`/${build!.game_builds.html5Path}/index.html`);
    expect([page.status, page.body]).toEqual([200, '<h1>OYUN</h1>']);
    expect(page.headers['content-security-policy']).toMatch(/^sandbox allow-scripts allow-pointer-lock;/);
    expect(page.headers['content-security-policy']).not.toContain('allow-same-origin');
    expect((await get('/api/v1/auth/me')).status).toBe(404);
    expect((await h.anonymous().request('GET', `/builds/${build!.game_builds.id}/download`)).status).toBe(404);
  });
});

describe('Jüri ve oylama', () => {
  it('AT-15: toplamı 100 olmayan ağırlık ve ters puan aralığı reddedilir', async () => {
    const event = await h.event('JAM');
    const organizer = await h.member(event.id, 'ORGANIZER');
    const put = (criteria: object[]) => organizer.request('PUT', `/events/${event.id}/jury/criteria`, { criteria });
    const c = (name: string, weight: number, minScore = 0, maxScore = 10) => ({ name, weight, minScore, maxScore });
    expect((await put([c('A', 60), c('B', 30)])).body.code).toBe('WEIGHTS_INVALID');
    expect((await put([c('A', 100, 10, 5)])).body.code).toBe('WEIGHTS_INVALID');
    expect((await put([c('A', 60), c('B', 40)])).status).toBe(204);
  });

  it('AT-14: jüri başkasının puanını göremez ve değiştiremez; gönderilen değerlendirme kilitlenir', async () => {
    const event = await h.event('JAM');
    const g = await finalGame(event, 'Kilit');
    const [a, b] = [await h.member(event.id, 'JURY'), await h.member(event.id, 'JURY')];
    const { criteria } = (await a.request('GET', `/events/${event.id}/jury/mine`)).body;
    const body = (value: number, submit: boolean, feedback = '') => ({ scores: Object.fromEntries(criteria.map((c: any) => [c.id, value])), feedback, submit });
    expect((await a.request('PUT', `/events/${event.id}/jury/mine/${g.id}`, body(11, true))).status).toBe(400);
    expect((await a.request('PUT', `/events/${event.id}/jury/mine/${g.id}`, body(8, true, 'A-NOTU'))).status).toBe(204);
    expect((await a.request('PUT', `/events/${event.id}/jury/mine/${g.id}`, body(10, true))).body.code).toBe('REVIEW_LOCKED');
    expect(JSON.stringify((await b.request('GET', `/events/${event.id}/jury/mine`)).body)).not.toContain('A-NOTU');
    expect((await b.request('GET', `/events/${event.id}/results`)).status).toBe(403);
    expect((await b.request('PUT', `/events/${event.id}/jury/mine/${g.id}`, body(4, true))).status).toBe(204);
    const rows = await h.db.select().from(s.juryEvaluations).where(eq(s.juryEvaluations.gameId, g.id));
    expect(rows).toHaveLength(2);
    await expect(h.db.update(s.juryScores).set({ score: 1 }).where(eq(s.juryScores.evaluationId, rows[0]!.id))).rejects.toThrow();
    const organizer = await h.member(event.id, 'ORGANIZER');
    expect((await organizer.request('GET', `/events/${event.id}/results`)).body.games[0].score).toBe(60);
  });

  it('eşit puanda ayardaki kural uygulanır ve not edilir', () => {
    const criteria = [{ id: 'x', minScore: 0, maxScore: 10, weight: 70 }, { id: 'y', minScore: 0, maxScore: 10, weight: 30 }];
    const games = [{ id: 'g1', submittedAt: new Date(2) }, { id: 'g2', submittedAt: new Date(1) }];
    const tie = [{ gameId: 'g1', scores: new Map([['x', 6], ['y', 6]]) }, { gameId: 'g2', scores: new Map([['x', 6], ['y', 6]]) }];
    const ranked = rankGames(games, criteria, tie, ['TOP_CRITERION', 'EARLIER_SUBMISSION']);
    expect(ranked.map((r) => r.gameId)).toEqual(['g2', 'g1']);
    expect(ranked[0]!.note).toContain('daha erken teslim');
  });

  it('AT-24: eş zamanlı oylardan biri sayılır; kendi takımına ve kapalı oylamada oy verilemez', async () => {
    const event = await h.event('JAM');
    const open = { ...event.settings, voting: { enabled: true, opensAt: new Date(Date.now() - 1000).toISOString(), closesAt: new Date(Date.now() + 3_600_000).toISOString() } };
    const [g1, g2] = [await finalGame(event, 'Bir'), await finalGame(event, 'İki')];
    const voter = await h.as(await h.user({ passwordHash: null }));
    const vote = (c: Client, gameId: string) => c.request('POST', `/votes/${event.slug}`, { gameId });
    expect((await vote(voter, g1.id)).body.code).toBe('VOTING_CLOSED');
    await h.db.update(s.events).set({ settings: open }).where(eq(s.events.id, event.id));
    const results = await Promise.all(Array.from({ length: 10 }, (_, i) => vote(voter, i % 2 ? g1.id : g2.id)));
    expect(results.filter((r) => r.status === 204)).toHaveLength(1);
    expect(await h.db.select().from(s.publicVotes).where(eq(s.publicVotes.eventId, event.id))).toHaveLength(1);
    const insider = await participant(event.id, 'PROGRAMMER');
    await h.db.insert(s.teamMembers).values({ teamId: g1.teamId, eventId: event.id, userId: insider.userId, role: 'PROGRAMMER' });
    expect((await vote(insider, g1.id)).body.code).toBe('OWN_TEAM_VOTE');
    const unverified = await h.as(await h.user({ emailVerifiedAt: null }));
    expect((await vote(unverified, g1.id)).status).toBe(403);
  });
});
