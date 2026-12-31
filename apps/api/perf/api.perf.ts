import { spawn, type ChildProcess } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { cpus } from 'node:os';
import path from 'node:path';
import { count, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as s from '../dist/db/schema/index.js';
import { zipStore } from '../dist/demo/zip.js';
import { Harness, type Client } from '../test/harness.js';

/**
 * Yük, ayrı bir işlemde çalışan üretim kipindeki API'ye gerçek HTTP ile verilir.
 * Her istek farklı bir IP'den geliyormuş gibi gösterilir; hız sınırı ölçümü değil, sistemin kendisini ölçmek için.
 */
const h = new Harness();
let api: ChildProcess;
let ip = 0;
const from = () => { ip++; return { 'x-forwarded-for': `10.${(ip >> 16) & 255}.${(ip >> 8) & 255}.${ip & 255}` }; };
const report: string[] = [];
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF');

const at = (sorted: number[], p: number) => Math.round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))]! * 10) / 10;
function row(name: string, load: string, times: number[], seconds: number, failures: number) {
  const sorted = [...times].sort((a, b) => a - b);
  const result = { p50: at(sorted, 0.5), p95: at(sorted, 0.95), p99: at(sorted, 0.99), rps: Math.round(times.length / seconds) };
  report.push(`| ${name} | ${load} | ${times.length} | ${result.rps} | ${result.p50} | ${result.p95} | ${result.p99} | ${failures} |`);
  return result;
}
type Send = () => Promise<number>;
/** Sabit eş zamanlılıkla, süre dolana kadar istek gönderir. */
async function sustained(name: string, connections: number, seconds: number, send: Send) {
  const times: number[] = []; let failures = 0;
  const end = performance.now() + seconds * 1000;
  await Promise.all(Array.from({ length: connections }, async () => {
    while (performance.now() < end) { const t = performance.now(); if (await send() >= 400) failures++; times.push(performance.now() - t); }
  }));
  return { ...row(name, `${connections} bağlantı, ${seconds} sn`, times, seconds, failures), failures };
}
/** Bütün istekleri aynı anda gönderir. */
async function burst(name: string, sends: Send[], ok: number) {
  const start = performance.now(); const times: number[] = [];
  const statuses = await Promise.all(sends.map(async (send) => { const t = performance.now(); const status = await send(); times.push(performance.now() - t); return status; }));
  const failures = statuses.filter((x) => x !== ok).length;
  return { ...row(name, `${sends.length} istek aynı anda`, times, (performance.now() - start) / 1000, failures), statuses };
}
const get = (client: Client, url: string): Send => async () => (await client.request('GET', url, undefined, from())).status;

beforeAll(async () => {
  await h.start();
  const port = 3999;
  api = spawn(process.execPath, ['dist/main.js'], {
    stdio: 'ignore',
    env: { ...process.env, NODE_ENV: 'production', PORT: String(port), DATABASE_URL: h.config.DATABASE_URL, APP_URL: h.config.APP_URL, GAMES_URL: h.config.GAMES_URL, APP_SECRET: h.config.APP_SECRET, STORAGE_DIR: h.config.STORAGE_DIR, DEMO_MODE: 'false', PUBLIC_CACHE_SECONDS: '10' },
  });
  h.base = `http://127.0.0.1:${port}/api/v1`;
  for (let i = 0; i < 100; i++) { try { if ((await fetch(`${h.base}/health`)).ok) break; } catch { /* henüz açılmadı */ } await new Promise((r) => setTimeout(r, 100)); }
});
afterAll(async () => {
  api.kill(); await h.stop();
  const dir = path.join(import.meta.dirname, '../../../docs/olcumler'); mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, 'api.md'), `# API yük ölçümü

Bu dosya \`pnpm --filter @gj/api perf\` komutuyla üretilir. Son çalıştırma: ${new Date().toISOString().slice(0, 10)}, Node ${process.version}, ${cpus().length} çekirdek (${cpus()[0]!.model.trim()}). Yük üreteci, API ve PostgreSQL aynı makinede çalıştı; süreler milisaniyedir.

| Senaryo | Yük | İstek | İstek/sn | p50 | p95 | p99 | Hata |
|---|---|---:|---:|---:|---:|---:|---:|
${report.join('\n')}
`);
});

describe('Okuma', () => {
  it('vitrin ve etkinlik sayfası verisi', async () => {
    const event = await h.event();
    const home = await sustained('Ana sayfa verisi (`public/home`)', 100, 8, get(h.anonymous(), '/public/home'));
    const page = await sustained('Etkinlik sayfası verisi (`public/events/:slug`)', 100, 8, get(h.anonymous(), `/public/events/${event.slug}`));
    expect(home.failures + page.failures).toBe(0);
    expect(home.p95).toBeLessThan(300); expect(page.p95).toBeLessThan(300);
  });

  it('2.000 başvuruda sayfalı, filtreli ve puana göre sıralı liste', async () => {
    const event = await h.event(); const dep = await h.department();
    await h.db.execute(sql`with u as (insert into users (email, full_name, password_hash, email_verified_at) select 'toplu' || i || '@gamejam.test', 'Toplu Aday ' || i, 'x', now() from generate_series(1, 2000) i returning id, full_name, email)
      insert into applications (event_id, applicant_id, category, status, full_name, student_no, email, phone, department_id, class_year, gpa)
      select ${event.id}, id, (case when random() < 0.6 then 'PROGRAMMER' else 'DESIGNER' end)::category, 'SUBMITTED', full_name, substr(id::text, 1, 12), email, '0', ${dep.id}, 1 + floor(random() * 4), round((2 + random() * 2)::numeric, 2) from u`);
    const organizers = await Promise.all(Array.from({ length: 20 }, () => h.member(event.id, 'ORGANIZER')));
    const organizer = organizers[0]!;
    let turn = 0;
    const list = (query: string): Send => () => get(organizers[turn++ % 20]!, `/events/${event.id}/applications?pageSize=25${query}`)(); // kişi başı hız sınırına takılmamak için 20 hesap
    const criteria = await h.db.select().from(s.reviewCriteria).where(eq(s.reviewCriteria.eventId, event.id));
    await h.db.execute(sql`insert into application_reviews (application_id, reviewer_id, status) select id, ${organizer.userId}, 'SUBMITTED' from applications where event_id = ${event.id}`);
    for (const c of criteria) await h.db.execute(sql`insert into review_scores (review_id, criterion_id, score) select ar.id, ${c.id}, floor(random() * ${c.maxScore}) from application_reviews ar join applications a on a.id = ar.application_id where a.event_id = ${event.id}`);
    await h.db.execute(sql`analyze`);
    const plain = await sustained('Başvuru listesi, 2.000 kayıt, puana göre', 20, 6, list('&sort=score'));
    const filtered = await sustained('Aynı liste, kategori + sınıf süzgeci ve arama', 20, 6, list('&sort=gpa&category=DESIGNER&classYear=2&q=Aday%201'));
    expect(plain.failures + filtered.failures).toBe(0);
    expect(plain.p95).toBeLessThan(1000);
  });
});

describe('Eş zamanlı yazma', () => {
  it('200 öğrenci aynı anda başvurur; 40 mükerrer istek tek kayıt oluşturur', async () => {
    const event = await h.event(); const dep = await h.department();
    const student = async (n: number) => { const no = String(202400000 + n); return { no, client: await h.as(await h.user({ email: `${no}@ogr.balikesir.edu.tr` })) }; };
    const send = ({ no, client }: Awaited<ReturnType<typeof student>>): Send => async () => {
      const f = new FormData();
      f.set('data', JSON.stringify({ fullName: 'Aday Öğrenci', studentNo: no, phone: '0555 111 22 33', departmentId: dep.id, classYear: 2, gpa: 3.1, category: 'PROGRAMMER', answers: { motivasyon: 'Oyun yapmak istiyorum' } }));
      f.set('transcript', new Blob([PDF]), 'transkript.pdf');
      return (await client.request('POST', `/apply/${event.slug}`, f, from())).status;
    };
    const students = await Promise.all(Array.from({ length: 200 }, (_, i) => student(i)));
    const all = await burst('Başvuru gönderme (transkript dahil)', students.map(send), 201);
    expect(all.statuses.every((x) => x === 201)).toBe(true);
    const twice = await student(900);
    const duplicate = await Promise.all(Array.from({ length: 15 }, () => send(twice)()));
    expect(duplicate.filter((x) => x === 201)).toHaveLength(1);
    const [rows] = await h.db.select({ n: count() }).from(s.applications).where(eq(s.applications.eventId, event.id));
    expect(rows!.n).toBe(201);
  });

  it('40 takım aynı anda HTML5 sürüm yükler, 300 kişi aynı anda oy verir', async () => {
    const event = await h.event('JAM');
    const pack = zipStore({ 'index.html': Buffer.from('<!doctype html><title>oyun</title>'), 'oyun.js': Buffer.alloc(2_000_000, 'x') });
    const teams = await Promise.all(Array.from({ length: 40 }, async (_, i) => {
      const client = await h.member(event.id, 'PARTICIPANT');
      const [team] = await h.db.insert(s.teams).values({ eventId: event.id, name: `Takım ${i}` }).returning();
      await h.db.insert(s.teamMembers).values({ teamId: team!.id, eventId: event.id, userId: client.userId, role: 'PROGRAMMER' });
      const saved = await client.request('PUT', `/events/${event.id}/team/game`, { title: `Oyun ${i}`, descriptionMd: '', genre: 'Platform', engine: 'Godot', technologies: [], howToPlay: 'Oklar', videoUrl: null, githubUrl: null, credits: [] }, from());
      expect(saved.status, JSON.stringify(saved.body)).toBeLessThan(300);
      return { client, team: team! };
    }));
    const uploads = await burst('HTML5 oyun yükleme (2 MB, açma ve denetim dahil)', teams.map(({ client }) => async () => {
      const f = new FormData(); f.set('notes', 'yük testi'); f.set('file', new Blob([pack as BlobPart]), 'oyun.zip');
      return (await client.request('POST', `/events/${event.id}/team/game/builds`, f, from())).status;
    }), 201);
    expect(uploads.statuses.every((x) => x === 201)).toBe(true);

    const results = await h.event('RESULTS');
    const voting = { enabled: true, opensAt: new Date(Date.now() - 1000).toISOString(), closesAt: new Date(Date.now() + 3_600_000).toISOString() };
    await h.db.update(s.events).set({ settings: { ...results.settings, voting } }).where(eq(s.events.id, results.id));
    const targets = await Promise.all(Array.from({ length: 4 }, async (_, i) => {
      const [team] = await h.db.insert(s.teams).values({ eventId: results.id, name: `Aday ${i}` }).returning();
      const [game] = await h.db.insert(s.games).values({ eventId: results.id, teamId: team!.id, slug: `aday-${i}`, title: `Aday ${i}`, status: 'PUBLISHED' }).returning();
      await h.db.insert(s.gameBuilds).values({ gameId: game!.id, versionNo: 1, downloadUrl: 'https://example.com/a.zip', isFinal: true });
      return game!.id;
    }));
    const voters = await Promise.all(Array.from({ length: 300 }, async () => h.as(await h.user())));
    const votes = await burst('Halk oyu', voters.map((v, i) => async () => (await v.request('POST', `/votes/${results.slug}`, { gameId: targets[i % 4] }, from())).status), 204);
    expect(votes.statuses.filter((x) => x === 204)).toHaveLength(300);
    const [stored] = await h.db.select({ n: count() }).from(s.publicVotes).where(eq(s.publicVotes.eventId, results.id));
    expect(stored!.n).toBe(300);
  });
});
