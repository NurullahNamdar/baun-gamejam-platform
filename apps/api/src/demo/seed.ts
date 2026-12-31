import { createHash, randomUUID } from 'node:crypto';
import { cp, mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AttendanceStatus, Category, EventRole, EventSettings, FileBucket } from '@gj/shared';
import { and, eq, getTableName, is, sql } from 'drizzle-orm';
import { PgTable } from 'drizzle-orm/pg-core';
import { hashPassword } from '../common/crypto.js';
import { log } from '../common/logger.js';
import type { Config } from '../config.js';
import type { Database, Executor } from '../db/client.js';
import * as s from '../db/schema/index.js';
import { AuditService } from '../infra/audit.service.js';
import type { FilesService } from '../infra/files.service.js';
import { NotifyService } from '../infra/notify.service.js';
import { renderReport } from '../modules/certificates/certificate-pdf.js';
import { CertificatesService } from '../modules/certificates/certificates.module.js';
import { insertDefaults, settingsFor, type EventDates } from '../modules/events/event-defaults.js';
import { rankGames } from '../modules/jury/ranking.js';
import { TrainingsService } from '../modules/trainings/trainings.service.js';
import { payoutAmount } from '../modules/trainings/payouts.service.js';
import { round2 } from '../modules/applications/scoring.js';
import { DEMO_ACCOUNTS } from './accounts.js';
import { drawCover, drawScene, SCENE_KEYS, type SceneKey } from './art.js';
import { COLORS, CONCEPTS, GAMES, RULES, SENTENCES, THEMES, TRAININGS } from './content.js';
import { EXPERIENCES, FACULTIES, MOTIVATIONS, people, Random, REVIEW_NOTES, type Person } from './people.js';
import { zipStore } from './zip.js';

type Event = typeof s.events.$inferSelect;
type User = typeof s.users.$inferSelect;
const DAY = 86_400_000;
const HOUR = 3_600_000;
const GAMES_DIR = fileURLToPath(new URL('../../assets/oyunlar', import.meta.url));

/** Türkiye saatine göre bugünden n gün sonra, verilen saatte. Yaz saati uygulanmadığı için fark sabit +03:00'tür. */
function day(n: number, hour = 9, minute = 0): Date {
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Istanbul' }).format(new Date());
  return new Date(Date.parse(`${today}T00:00:00+03:00`) + n * DAY + hour * HOUR + minute * 60_000);
}
const on = (date: string, hour = 9) => new Date(Date.parse(`${date}T00:00:00+03:00`) + hour * HOUR);

/**
 * Demo verisini baştan kurar: bütün tablolar boşaltılır, beş etkinlik ve sentetik kişiler eklenir.
 * Tek transaction'dır; yarıda kesilirse eski veri aynen kalır. Diskteki eski dosyalar ancak başarıdan sonra silinir.
 */
export async function resetDemo(db: Database, config: Config, jobKey: string | null = null): Promise<void> {
  if (!config.DEMO_MODE) throw new Error('Demo verisi yalnızca DEMO_MODE açıkken yüklenir.');
  const started = Date.now();
  const kept = await db.transaction(async (tx) => {
    const tables = (Object.values(s) as unknown[]).filter((t): t is PgTable => is(t, PgTable)).map((t) => sql.identifier(getTableName(t)));
    await tx.execute(sql`truncate ${sql.join(tables, sql`, `)} restart identity cascade`);
    const seeder = new Seeder(tx, config);
    await seeder.run();
    if (jobKey) await tx.insert(s.jobs).values({ kind: 'demo.reset', dedupeKey: jobKey, status: 'DONE', finishedAt: new Date() });
    return seeder.kept;
  }, { isolationLevel: 'read committed' });
  await removeOrphans(config, kept);
  log('info', 'demo.reset_done', { ms: Date.now() - started });
}

async function removeOrphans(config: Config, kept: Set<string>): Promise<void> {
  for (const bucket of ['private', 'public', 'games']) {
    const root = path.resolve(config.STORAGE_DIR, bucket);
    for (const entry of await readdir(root, { recursive: true, withFileTypes: true }).catch(() => [])) {
      const file = path.join(entry.parentPath, entry.name);
      const key = `${bucket}/${path.relative(root, file).split(path.sep).join('/')}`;
      const isKept = [...kept].some((k) => key === k || key.startsWith(`${k}/`));
      if (entry.isFile() && !isKept && Date.now() - (await stat(file)).mtimeMs > 1000) await rm(file, { force: true });
    }
  }
}

interface EventPlan {
  slug: string; name: string; year: number; theme: keyof typeof THEMES; status: 'PUBLISHED' | 'ARCHIVED'; dates: EventDates; summary: string; description: string;
  cover: Parameters<typeof drawCover>[0]; settings?: (s: EventSettings) => EventSettings;
}

class Seeder {
  readonly kept = new Set<string>();
  private readonly random = new Random(20_270_103);
  private readonly pool = people(new Random(1453));
  private readonly departments = new Map<string, string>();
  private readonly staff = {} as Record<(typeof DEMO_ACCOUNTS)[number]['key'], User>;
  private readonly team: Record<string, User> = {};
  private readonly art = new Map<string, string>();

  constructor(private readonly db: Executor, private readonly config: Config) {}

  async run(): Promise<void> {
    await this.catalog();
    await this.accounts();
    const e2024 = await this.archived2024();
    const { rejected } = await this.archived2025();
    await this.trainingStage();
    await this.jamStage();
    await this.applicationStage(rejected);
    await this.db.update(s.events).set({ copiedFromId: e2024.id }).where(eq(s.events.year, 2025));
  }

  // ── Dosyalar ────────────────────────────────────────────────────────────
  private async put(bucket: FileBucket, bytes: Buffer, mime: string, extension: string, originalName: string, ownerId: string | null, thumb?: Buffer): Promise<string> {
    const key = `demo/${randomUUID()}`;
    const write = async (name: string, data: Buffer) => {
      const target = path.resolve(this.config.STORAGE_DIR, bucket.toLowerCase(), name);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, data);
      this.kept.add(`${bucket.toLowerCase()}/${name}`);
    };
    await write(`${key}.${extension}`, bytes);
    if (thumb) await write(`${key}.thumb.webp`, thumb);
    const [row] = await this.db.insert(s.files).values({ bucket, objectKey: `${key}.${extension}`, thumbKey: thumb ? `${key}.thumb.webp` : null, mime, sizeBytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), originalName, ownerId }).returning();
    return row!.id;
  }

  private async cover(key: Parameters<typeof drawCover>[0], seed = 7): Promise<string> {
    const cached = this.art.get(`${key}:${seed}`);
    if (cached) return cached;
    const { full, thumb } = await drawCover(key, seed);
    const id = await this.put('PUBLIC', full, 'image/webp', 'webp', `${key}.webp`, null, thumb);
    this.art.set(`${key}:${seed}`, id);
    return id;
  }

  private transcript(p: Person, gpa: number): Promise<Buffer> {
    const courses = ['Matematik I', 'Fizik I', 'Programlamaya Giriş', 'Temel Tasarım', 'Veri Yapıları', 'Türk Dili', 'İngilizce'];
    return renderReport('Transkript (sentetik örnek)', 'Demo verisidir; gerçek bir öğrenciye ait değildir.', [
      { heading: 'Öğrenci', rows: [['Ad Soyad', p.fullName], ['Öğrenci No', p.studentNo], ['Bölüm', p.department], ['Sınıf', String(p.classYear)], ['Genel not ortalaması', gpa.toFixed(2)]] },
      { heading: 'Dersler', rows: courses.map((c) => [c, this.random.pick(['AA', 'BA', 'BB', 'BB', 'CB', 'CC'])]) },
    ]);
  }

  // ── Temel kayıtlar ──────────────────────────────────────────────────────
  private async catalog(): Promise<void> {
    for (const [name, list] of Object.entries(FACULTIES)) {
      const [faculty] = await this.db.insert(s.faculties).values({ name }).returning();
      for (const d of await this.db.insert(s.departments).values(list.map((department) => ({ facultyId: faculty!.id, name: department }))).returning()) this.departments.set(d.name, d.id);
    }
    await this.db.insert(s.equipment).values([
      ...Array.from({ length: 12 }, (_, i) => ({ name: `Dizüstü bilgisayar ${i + 1}`, kind: 'Bilgisayar', serialNo: `LT-${String(i + 1).padStart(3, '0')}` })), ...Array.from({ length: 4 }, (_, i) => ({ name: `Grafik tablet ${i + 1}`, kind: 'Tablet', serialNo: `GT-${String(i + 1).padStart(3, '0')}` })),
      { name: 'Projeksiyon', kind: 'Sunum', serialNo: 'PR-001' }, { name: 'Ses kayıt seti', kind: 'Ses', serialNo: 'SK-001' },
    ]);
  }

  private async accounts(): Promise<void> {
    const passwordHash = await hashPassword(this.config.DEMO_PASSWORD!);
    const verified = { emailVerifiedAt: day(-300), passwordHash };
    for (const a of DEMO_ACCOUNTS) {
      const student = a.key === 'basvuran' || a.key === 'katilimci';
      const [user] = await this.db.insert(s.users).values({
        ...verified, email: a.email, fullName: a.name, isSystemAdmin: a.key === 'yonetici',
        ...(student && { studentNo: a.email.split('@')[0], departmentId: this.departments.get(a.key === 'basvuran' ? 'Grafik' : 'Bilgisayar Mühendisliği'), classYear: a.key === 'basvuran' ? 2 : 3, phone: '0500 000 00 00' }),
        ...(a.key === 'basvuran' && { passwordHash: null, portfolioUrl: 'https://example.com/portfolyo/elifaydin' }),
      }).returning();
      this.staff[a.key] = user!;
    }
    const others = { org2: 'Baran Yücel', org3: 'Nilay Ersoy', egitmen2: 'Pınar Çelik', yardimci: 'Tolga Şimşek', yardimci2: 'Gamze Özer', juri2: 'Orhan Tezcan', juri3: 'Melek Sarı' };
    for (const [key, fullName] of Object.entries(others)) {
      const [user] = await this.db.insert(s.users).values({ ...verified, email: `${key}@gamejam.test`, fullName }).returning();
      this.team[key] = user!;
    }
  }

  private async addStudents(n: number, want?: (p: Person) => boolean): Promise<{ user: User; person: Person }[]> {
    const chosen: Person[] = [];
    while (chosen.length < n) { const p = this.pool.next().value; if (!want || want(p)) chosen.push(p); }
    const rows = await this.db.insert(s.users).values(chosen.map((p) => ({ email: p.email, fullName: p.fullName, phone: p.phone, studentNo: p.studentNo, departmentId: this.departments.get(p.department)!, classYear: p.classYear, githubUsername: p.github, portfolioUrl: p.portfolio, emailVerifiedAt: new Date(), passwordHash: null }))).returning();
    return chosen.map((person) => ({ person, user: rows.find((r) => r.email === person.email)! }));
  }

  private async event(plan: EventPlan): Promise<Event> {
    const settings = settingsFor(plan.dates);
    const [event] = await this.db.insert(s.events).values({
      slug: plan.slug, name: plan.name, year: plan.year, status: 'DRAFT', summary: plan.summary, descriptionMd: plan.description, rulesMd: RULES, location: 'Balıkesir Üniversitesi, Çağış Yerleşkesi', contactEmail: 'gamejam@gamejam.test',
      settings: plan.settings ? plan.settings(settings) : settings, createdAt: new Date(plan.dates.application[0].getTime() - 20 * DAY),
    }).returning();
    await insertDefaults(this.db, event!.id, plan.dates, this.staff.organizator.id);
    const theme = THEMES[plan.theme]!;
    await this.db.update(s.eventThemes).set({ ...theme, coverFileId: await this.cover(plan.cover), status: plan.status === 'ARCHIVED' ? 'FROZEN' : 'PUBLISHED', publishedAt: plan.dates.application[0] }).where(eq(s.eventThemes.eventId, event!.id));
    const [row] = await this.db.update(s.events).set({ status: plan.status, publishedAt: plan.dates.application[0], archivedAt: plan.status === 'ARCHIVED' ? new Date(plan.dates.results[1]) : null }).where(eq(s.events.id, event!.id)).returning();
    await this.crew(row!);
    return row!;
  }

  private async crew(event: Event): Promise<void> {
    const at = event.publishedAt!;
    const member = (user: User, role: EventRole, publicTitle: string, publicBio: string) => ({ eventId: event.id, userId: user.id, role, showOnSite: true, publicTitle, publicBio, createdAt: at });
    await this.db.insert(s.memberships).values([
      member(this.staff.organizator, 'ORGANIZER', 'Etkinlik organizatörü', 'Başvurudan kapanışa bütün süreci yürütüyor.'), member(this.team.org2!, 'ORGANIZER', 'Program sorumlusu', 'Eğitim takvimini ve eğitmenleri planlıyor.'), member(this.team.org3!, 'ORGANIZER', 'İletişim ve lojistik', 'Sponsorlar, ekipman ve ikramla ilgileniyor.'),
      member(this.staff.egitmen, 'INSTRUCTOR', 'Oyun programlama', 'Bağımsız oyun geliştiricisi. Oyun motorları ve mimari üzerine çalışıyor.'), member(this.team.egitmen2!, 'INSTRUCTOR', 'Oyun sanatı', 'Piksel sanatçısı. Renk ve animasyon atölyeleri veriyor.'),
      member(this.team.yardimci!, 'ASSISTANT', 'Teknik destek', 'Atölyelerde birebir destek veriyor.'), member(this.team.yardimci2!, 'ASSISTANT', 'Ses atölyesi', 'Efekt ve müzik üretiminde yardımcı oluyor.'),
      member(this.staff.juri, 'JURY', 'Oyun tasarımcısı', 'Oynanış ve seviye tasarımı.'), member(this.team.juri2!, 'JURY', 'Yazılım mühendisi', 'Teknik kalite ve performans.'), member(this.team.juri3!, 'JURY', 'Sanat yönetmeni', 'Görsel dil ve ses.'),
    ]);
  }

  // ── Başvuru ve seçim ────────────────────────────────────────────────────
  private async apply(event: Event, list: { user: User; person: Person }[], options: { from: Date; to: Date; transcripts: number; prior?: Set<string> }) {
    const rows = [];
    for (const [i, { user, person }] of list.entries()) {
      const gpa = round2(this.random.next(2.1, 3.95));
      const transcriptFileId = i < options.transcripts ? await this.put('PRIVATE', await this.transcript(person, gpa), 'application/pdf', 'pdf', `transkript-${person.studentNo}.pdf`, user.id) : null;
      const submittedAt = new Date(options.from.getTime() + (options.to.getTime() - options.from.getTime()) * Math.min(0.99, ((i + this.random.next()) / list.length) ** 0.8));
      rows.push({
        eventId: event.id, applicantId: user.id, category: (person.isDesigner ? 'DESIGNER' : 'PROGRAMMER') as Category, fullName: person.fullName, studentNo: person.studentNo, email: person.email, phone: person.phone, departmentId: this.departments.get(person.department)!, classYear: person.classYear, gpa, transcriptFileId,
        githubUsername: person.github, portfolioUrl: person.portfolio, priorRejections: options.prior?.has(user.id) ? 1 : 0, submittedAt, updatedAt: submittedAt,
        answers: { deneyim: this.random.pick(EXPERIENCES), motivasyon: this.random.pick(MOTIVATIONS), teknolojiler: person.isDesigner ? ['Photoshop', 'Aseprite'] : [this.random.pick(['Unity', 'Godot', 'Unreal Engine']), this.random.pick(['C#', 'C++', 'JavaScript'])] },
      });
    }
    return this.db.insert(s.applications).values(rows).returning();
  }

  private async review(event: Event, apps: (typeof s.applications.$inferSelect)[], reviewers: { user: User; share: number }[], strong = new Set<string>()): Promise<Map<string, number>> {
    const criteria = await this.db.select().from(s.reviewCriteria).where(eq(s.reviewCriteria.eventId, event.id));
    const totals = new Map<string, number[]>();
    for (const { user, share } of reviewers) {
      const chosen = apps.slice(0, Math.round(apps.length * share));
      if (!chosen.length) continue;
      const reviews = await this.db.insert(s.applicationReviews).values(chosen.map((a) => ({ applicationId: a.id, reviewerId: user.id, status: 'SUBMITTED' as const, privateNote: this.random.chance(0.4) ? this.random.pick(REVIEW_NOTES) : '', submittedAt: new Date(Math.min(Date.now(), a.submittedAt.getTime() + DAY)) }))).returning();
      const scores = reviews.flatMap((r) => { const level = strong.has(chosen.find((a) => a.id === r.applicationId)!.applicantId) ? 9.4 : this.random.next(4.6, 9.2); return criteria.map((c) => ({ reviewId: r.id, criterionId: c.id, score: Math.max(1, Math.min(10, Math.round(level + this.random.next(-1.8, 1.8)))) })); });
      await this.db.insert(s.reviewScores).values(scores);
      for (const r of reviews) totals.set(r.applicationId, [...(totals.get(r.applicationId) ?? []), scores.filter((x) => x.reviewId === r.id).reduce((n, x) => n + (x.score / 10) * criteria.find((c) => c.id === x.criterionId)!.weight, 0)]);
    }
    return new Map([...totals].map(([id, v]) => [id, round2(v.reduce((a, b) => a + b, 0) / v.length)]));
  }

  /** Puana göre asil, yedek ve ret; asiller katılımını onaylamış olur. forced listesindekiler her zaman asildir. */
  private async select(event: Event, apps: (typeof s.applications.$inferSelect)[], scores: Map<string, number>, capacity: Record<Category, number>, waitlist: number, forced = new Set<string>()) {
    const confirmed: (typeof s.applications.$inferSelect)[] = [];
    const rejected: (typeof s.applications.$inferSelect)[] = [];
    const decidedAt = new Date(event.settings.jam.creativeDeadline).getTime() - 30 * DAY;
    for (const category of ['PROGRAMMER', 'DESIGNER'] as const) {
      const ranked = apps.filter((a) => a.category === category).sort((a, b) => Number(forced.has(b.applicantId)) - Number(forced.has(a.applicantId)) || (scores.get(b.id) ?? 0) - (scores.get(a.id) ?? 0));
      for (const [i, a] of ranked.entries()) {
        const list = i < capacity[category] ? 'PRIMARY' as const : i < capacity[category] + waitlist ? 'WAITLIST' as const : 'REJECTED' as const;
        await this.db.insert(s.selectionResults).values({ applicationId: a.id, list, rank: i + 1, weightedScore: scores.get(a.id) ?? 60, priorityBonus: [2, 3].includes(a.classYear) ? 5 : 0, decidedBy: this.staff.organizator.id, decidedAt: new Date(decidedAt) });
        await this.db.update(s.applications).set({ status: list === 'PRIMARY' ? 'CONFIRMED' : list === 'WAITLIST' ? 'WAITLISTED' : 'REJECTED' }).where(eq(s.applications.id, a.id));
        if (list === 'PRIMARY') {
          confirmed.push(a);
          await this.db.insert(s.invitations).values({ applicationId: a.id, status: 'ACCEPTED', sentAt: new Date(decidedAt), respondedAt: new Date(decidedAt + 9 * HOUR), expiresAt: new Date(decidedAt + 72 * HOUR) });
        } else rejected.push(a);
      }
      const taken = Math.min(capacity[category], ranked.length);
      await this.db.update(s.quotas).set({ capacity: capacity[category], confirmedCount: taken }).where(and(eq(s.quotas.eventId, event.id), eq(s.quotas.category, category)));
    }
    if (confirmed.length) await this.db.insert(s.memberships).values(confirmed.map((a) => ({ eventId: event.id, userId: a.applicantId, role: 'PARTICIPANT' as const, createdAt: new Date(decidedAt + 9 * HOUR) })));
    return { confirmed, rejected };
  }

  // ── Eğitim, yoklama, hakediş ────────────────────────────────────────────
  private async trainings(event: Event, starts: { at: Date; hours: number; title?: string; text?: string; place?: string }[], participants: { applicantId: string }[], options: { paid: 'ALL' | 'SOME'; steady?: Set<string> }) {
    const rows = await this.db.insert(s.trainings).values(starts.map((t, i) => ({ eventId: event.id, title: t.title ?? TRAININGS[i % TRAININGS.length]![0], descriptionMd: t.text ?? TRAININGS[i % TRAININGS.length]![1], location: t.place ?? this.random.pick(['Bilgisayar Laboratuvarı 2', 'Mühendislik Amfi 1', 'Tasarım Stüdyosu']), startsAt: t.at, endsAt: new Date(t.at.getTime() + t.hours * HOUR) }))).returning();
    const instructors = [this.staff.egitmen, this.team.egitmen2!];
    const [byRole] = [await this.db.select().from(s.feeTariffs).where(eq(s.feeTariffs.eventId, event.id))];
    const done = rows.filter((r) => r.endsAt <= new Date());
    for (const [i, t] of rows.entries()) {
      const past = t.endsAt <= new Date();
      const planned = (t.endsAt.getTime() - t.startsAt.getTime()) / 60_000;
      const approved = past && (options.paid === 'ALL' || i < done.length - 2);
      const staff = await this.db.insert(s.trainingStaff).values([{ user: /Piksel|Seviye/.test(t.title) ? instructors[1]! : instructors[0]!, role: 'INSTRUCTOR' as const }, { user: i % 2 ? this.team.yardimci2! : this.team.yardimci!, role: 'ASSISTANT' as const }].map(({ user, role }) => ({
        trainingId: t.id, userId: user.id, role, actualMinutes: past ? planned + (i === 2 ? 30 : 0) : null, durationStatus: approved ? 'APPROVED' as const : past ? 'SUBMITTED' as const : 'NOT_SUBMITTED' as const, approvedBy: approved ? this.team.org2!.id : null, approvedAt: approved ? t.endsAt : null,
      }))).returning();
      if (approved) {
        const status = options.paid === 'ALL' ? 'PAID' as const : i < done.length - 4 ? 'PAID' as const : i < done.length - 3 ? 'APPROVED' as const : 'PENDING_PAYMENT' as const;
        const payouts = await this.db.insert(s.payouts).values(staff.map((x) => { const rate = byRole.find((f) => f.role === x.role)!.hourlyRateKurus; return { staffId: x.id, approvedMinutes: x.actualMinutes!, hourlyRateKurus: rate, amountKurus: payoutAmount(x.actualMinutes!, rate), status, approvedBy: status === 'PENDING_PAYMENT' ? null : this.team.org2!.id, approvedAt: status === 'PENDING_PAYMENT' ? null : t.endsAt, paidOn: status === 'PAID' ? new Date(t.endsAt.getTime() + 5 * DAY).toISOString().slice(0, 10) : null, paymentNote: status === 'PAID' ? 'Banka havalesi' : '' }; })).returning();
        if (i === 2) await this.db.insert(s.payoutAdjustments).values({ payoutId: payouts[0]!.id, deltaMinutes: -30, deltaKurus: payoutAmount(-30, payouts[0]!.hourlyRateKurus), reason: 'Ara süresi yanlışlıkla dahil edilmiş.', createdBy: this.team.org2!.id });
      }
      if (past && participants.length) {
        const statusOf = (id: string): AttendanceStatus => { const r = this.random.next(); if (options.steady?.has(id)) return r < 0.12 ? 'LATE' : 'PRESENT'; return r < 0.83 ? 'PRESENT' : r < 0.91 ? 'LATE' : r < 0.95 ? 'EXCUSED' : 'ABSENT'; };
        await this.db.insert(s.attendance).values(participants.map((p) => { const status = statusOf(p.applicantId); const seen = status === 'PRESENT' || status === 'LATE'; return { trainingId: t.id, userId: p.applicantId, status, method: seen ? 'QR' as const : 'MANUAL' as const, checkedInAt: seen ? new Date(t.startsAt.getTime() + (status === 'LATE' ? 22 : 4) * 60_000) : null, recordedBy: seen ? null : this.staff.egitmen.id, note: status === 'EXCUSED' ? 'Sağlık raporu' : '' }; }));
        await this.db.insert(s.trainingFeedback).values(participants.filter(() => this.random.chance(0.4)).slice(0, 12).map((p) => ({ trainingId: t.id, userId: p.applicantId, rating: this.random.pick([4, 5, 5, 5, 3]), comment: this.random.chance(0.4) ? this.random.pick(['Örnekler çok açıktı.', 'Biraz daha uygulama yapılabilirdi.', 'Hızlıydı ama verimliydi.', 'Slaytlar sonradan çok işime yaradı.']) : '' })));
      }
      await this.db.insert(s.materials).values([{ trainingId: t.id, type: 'LINK' as const, title: 'Kaynak listesi', url: 'https://example.com/kaynaklar', uploadedBy: this.staff.egitmen.id }]);
      if (i < 3) {
        const pdf = await renderReport(t.title, `${event.name} · ders notu (sentetik örnek)`, [{ heading: 'Konu özeti', rows: [[t.descriptionMd, '']] }, { heading: 'Hazırlık', rows: [['Bilgisayarınızda motorun kurulu olduğundan emin olun.', ''], ['Bir önceki dersin projesini açıp çalıştırın.', '']] }]);
        await this.db.insert(s.materials).values({ trainingId: t.id, type: 'PDF', title: 'Ders notu', fileId: await this.put('PRIVATE', pdf, 'application/pdf', 'pdf', `ders-notu-${i + 1}.pdf`, this.staff.egitmen.id), uploadedBy: this.staff.egitmen.id });
      }
    }
    if (participants.length > 3 && rows[1]) await this.db.insert(s.trainingQuestions).values([
      { trainingId: rows[1].id, askedBy: participants[1]!.applicantId, body: 'Çarpışma algılama neden bazen kaçırıyor?', answer: 'Hızlı nesneler bir karede engelin içinden geçebilir. Sürekli çarpışma algılamayı açın ya da hareketi küçük adımlara bölün.', answeredBy: this.staff.egitmen.id, answeredAt: new Date(rows[1].endsAt) },
      { trainingId: rows[1].id, askedBy: participants[2]!.applicantId, body: 'Kendi bilgisayarım yavaş, laboratuvarı ders dışında kullanabilir miyiz?' },
    ]);
    return rows;
  }

  private async creative(event: Event, participants: { applicantId: string }[], share: number): Promise<void> {
    const defs = await this.db.select().from(s.creativeDefs).where(eq(s.creativeDefs.eventId, event.id));
    const values = participants.slice(0, Math.round(participants.length * share)).flatMap((p) => defs.flatMap((d) => Array.from({ length: d.count }, (_, idx) => ({ defId: d.id, userId: p.applicantId, idx, value: this.random.pick(d.type === 'COLOR' ? COLORS : d.type === 'SENTENCE' ? SENTENCES : CONCEPTS) }))));
    if (values.length) await this.db.insert(s.creativeInputs).values(values);
  }

  // ── Takım, oyun, jüri ───────────────────────────────────────────────────
  private async teams(event: Event, participants: (typeof s.applications.$inferSelect)[], names: string[], bios: string[]) {
    const pool = { PROGRAMMER: participants.filter((p) => p.category === 'PROGRAMMER'), DESIGNER: participants.filter((p) => p.category === 'DESIGNER') };
    const drafts = names.map((name, i) => ({ name, members: [...pool.PROGRAMMER.slice(i * 2, i * 2 + 2), ...pool.DESIGNER.slice(i, i + 1)].map((p) => ({ userId: p.applicantId, role: p.category })) }));
    const at = new Date(Date.parse(event.settings.jam.submissionDeadline) - 4 * DAY);
    await this.db.insert(s.teamRuns).values({ eventId: event.id, seed: 20_270_103, result: drafts, status: 'COMMITTED', createdBy: this.staff.organizator.id, createdAt: at, committedAt: at });
    const rows = await this.db.insert(s.teams).values(names.map((name, i) => ({ eventId: event.id, name, bio: bios[i]!, createdAt: at }))).returning();
    await this.db.insert(s.teamMembers).values(rows.flatMap((t) => drafts.find((d) => d.name === t.name)!.members.map((m) => ({ ...m, teamId: t.id, eventId: event.id, joinedAt: at }))));
    return names.map((name) => ({ ...rows.find((r) => r.name === name)!, members: drafts.find((d) => d.name === name)!.members }));
  }

  private async game(event: Event, team: { id: string; members: { userId: string; role: Category }[] }, key: string, options: { status: 'DRAFT' | 'PENDING_APPROVAL' | 'PUBLISHED'; versions: number; submittedAt: Date; builds?: boolean }) {
    const g = GAMES[key]!;
    const [row] = await this.db.insert(s.games).values({
      eventId: event.id, teamId: team.id, slug: `${key}-${event.year}`, title: g.title, descriptionMd: g.text, genre: g.genre, engine: g.engine, technologies: g.tech, howToPlay: g.how, coverFileId: await this.cover(g.cover), screenshotIds: [await this.cover(g.cover, 21), await this.cover(g.cover, 99)],
      credits: team.members.map((m, i) => ({ userId: m.userId, role: m.role === 'DESIGNER' ? 'Görsel ve ses' : i ? 'Oynanış' : 'Programlama' })), status: options.status, publishedBy: options.status === 'PUBLISHED' ? this.staff.organizator.id : null, publishedAt: options.status === 'PUBLISHED' ? options.submittedAt : null, githubUrl: 'https://example.com/kaynak-kod',
    }).returning();
    if (options.builds === false) return row!;
    let html5Path: string | null = null;
    const source: Record<string, Buffer> = { 'OKU.txt': Buffer.from(`${g.title}\n\nBu paket demo verisidir. Gerçek teslimde takımın hazırladığı oyun dosyaları yer alır.\n`) };
    if (g.play) {
      html5Path = `${row!.id}/${randomUUID()}`;
      const target = path.resolve(this.config.STORAGE_DIR, 'games', html5Path);
      await mkdir(target, { recursive: true });
      await cp(path.join(GAMES_DIR, g.play), target, { recursive: true });
      await cp(path.join(GAMES_DIR, 'motor.js'), path.join(target, 'motor.js'));
      this.kept.add(`games/${html5Path}`);
    }
    for (let v = 1; v <= options.versions; v++) {
      const last = v === options.versions, createdAt = new Date(options.submittedAt.getTime() - (options.versions - v) * 7 * HOUR);
      const fileId = await this.put('PRIVATE', zipStore({ ...source, 'SURUM.txt': Buffer.from(String(v)) }), 'application/zip', 'zip', `${key}-v${v}.zip`, team.members[0]!.userId);
      await this.db.insert(s.gameBuilds).values({ gameId: row!.id, versionNo: v, notes: ['İlk oynanabilir sürüm', 'Ses ve menü eklendi', 'Zorluk ayarı ve hata düzeltmeleri'][v - 1] ?? 'Son rötuşlar', fileId, html5Path: last ? html5Path : null, createdBy: team.members[0]!.userId, createdAt, isFinal: last && options.status !== 'DRAFT', finalizedAt: last && options.status !== 'DRAFT' ? createdAt : null });
    }
    return row!;
  }

  private async evaluate(event: Event, games: { id: string; title: string }[], jury: User[], complete: (jury: number, game: number) => boolean): Promise<void> {
    const criteria = await this.db.select().from(s.juryCriteria).where(eq(s.juryCriteria.eventId, event.id));
    const at = new Date(Math.min(Date.now(), Date.parse(event.settings.results.publishAt) - DAY));
    for (const [g, game] of games.entries()) {
      const level = this.random.next(5.6, 9.1);
      for (const [j, user] of jury.entries()) {
        if (!complete(j, g)) continue;
        const [row] = await this.db.insert(s.juryEvaluations).values({ eventId: event.id, juryId: user.id, gameId: game.id, feedback: this.random.pick(['Fikir ilk dakikada anlaşılıyor, zorluk eğrisi iyi kurulmuş. Ses geri bildirimi biraz daha belirgin olabilir.', 'Görsel dil tutarlı. Menü ile oyun arasındaki geçiş daha hızlı olabilirdi.', 'Temayı oynanışın içine yerleştirmişsiniz. Son bölümde tekrar hissi var.', 'Kısa ama bitmiş bir oyun; kapsam kararı doğru verilmiş.']) }).returning();
        await this.db.insert(s.juryScores).values(criteria.map((c) => ({ evaluationId: row!.id, criterionId: c.id, score: Math.max(2, Math.min(10, Math.round(level + this.random.next(-1.4, 1.4)))) })));
        await this.db.update(s.juryEvaluations).set({ status: 'SUBMITTED', submittedAt: at }).where(eq(s.juryEvaluations.id, row!.id));
      }
    }
  }

  private async votes(event: Event, games: { id: string; teamId: string }[], voters: User[], at: Date): Promise<void> {
    const members = await this.db.select().from(s.teamMembers).where(eq(s.teamMembers.eventId, event.id));
    const rows = voters.map((v, i) => {
      const own = members.find((m) => m.userId === v.id)?.teamId;
      const choices = games.filter((g) => g.teamId !== own); // kendi takımına oy verilemez
      return { eventId: event.id, gameId: choices[Math.floor(this.random.next() ** 1.6 * choices.length)]!.id, voterId: v.id, ipHash: createHash('sha256').update(`demo-${i}`).digest('hex'), createdAt: at };
    });
    if (rows.length) await this.db.insert(s.publicVotes).values(rows);
  }

  private async results(event: Event, games: (typeof s.games.$inferSelect)[]): Promise<void> {
    const criteria = await this.db.select().from(s.juryCriteria).where(eq(s.juryCriteria.eventId, event.id));
    const evaluations = await this.db.select().from(s.juryEvaluations).where(eq(s.juryEvaluations.eventId, event.id));
    const scores = (await this.db.execute<{ evaluationId: string; criterionId: string; score: number }>(sql`select evaluation_id as "evaluationId", criterion_id as "criterionId", score::float from jury_scores`)).rows;
    const builds = await this.db.select().from(s.gameBuilds).where(eq(s.gameBuilds.isFinal, true));
    const ranked = rankGames(games.map((g) => ({ id: g.id, submittedAt: builds.find((b) => b.gameId === g.id)!.createdAt })), criteria, evaluations.map((e) => ({ gameId: e.gameId, scores: new Map(scores.filter((x) => x.evaluationId === e.id).map((x) => [x.criterionId, x.score])) })), event.settings.results.tieBreakers);
    const favourite = (await this.db.execute<{ gameId: string; n: number }>(sql`select game_id as "gameId", count(*)::int as n from public_votes where event_id = ${event.id} group by 1 order by 2 desc, 1 limit 1`)).rows[0];
    for (const c of await this.db.select().from(s.awardCategories).where(eq(s.awardCategories.eventId, event.id))) {
      if (c.source === 'JURY') await this.db.insert(s.awards).values(ranked.slice(0, c.places).map((r) => ({ categoryId: c.id, gameId: r.gameId, place: r.place, score: round2(r.score), note: r.note })));
      else if (c.source === 'PUBLIC_VOTE' && favourite) await this.db.insert(s.awards).values({ categoryId: c.id, gameId: favourite.gameId, place: 1, score: favourite.n });
      else if (c.source === 'MANUAL') await this.db.insert(s.awards).values({ categoryId: c.id, gameId: ranked[Math.min(2, ranked.length - 1)]!.gameId, place: 1, note: 'Organizatör ve jüri ortak kararı' });
    }
  }

  // ── Sosyal alan ve organizasyon ─────────────────────────────────────────
  private async media(event: Event, authors: { applicantId: string }[], scenes: SceneKey[], start: Date): Promise<void> {
    const captions: Record<SceneKey, string> = { amfi: 'Açılış konuşması. Salon doldu.', masa: 'İlk prototipler ekranlarda.', kampus: 'Gece yarısı kampüs. Mühendislik binasının ışıkları açık.', odul: 'Kazanan takımlar sahnede.', tahta: 'Fikir duvarı. Turuncu kartlar elendi.', gece: 'Saat 03.40. Kahve bitti, kod bitmedi.', sunum: 'Oyununu ilk kez başkasının oynadığını izlemek.', mola: 'Çay molası, en iyi hata ayıklama yöntemi.' };
    const albums = await this.db.insert(s.mediaAlbums).values([{ eventId: event.id, title: 'Eğitim kampı' }, { eventId: event.id, title: 'Jam günleri' }]).returning();
    for (const [i, key] of scenes.entries()) {
      const { full, thumb } = await drawScene(key, 7 + event.year);
      const uploaderId = authors[i % authors.length]!.applicantId, createdAt = new Date(Math.min(Date.now() - (scenes.length - i) * 5 * 60_000, start.getTime() + i * 9 * HOUR));
      const [item] = await this.db.insert(s.mediaItems).values({ eventId: event.id, albumId: albums[['amfi', 'tahta', 'mola'].includes(key) ? 0 : 1]!.id, uploaderId, kind: 'PHOTO', fileId: await this.put('PRIVATE', full, 'image/webp', 'webp', `${key}.webp`, uploaderId, thumb), caption: captions[key], altText: `Piksel çizim: ${captions[key]}`, visibility: 'PUBLIC', createdAt }).returning();
      const fans = authors.filter(() => this.random.chance(0.45));
      if (fans.length) await this.db.insert(s.mediaLikes).values(fans.map((f) => ({ itemId: item!.id, userId: f.applicantId })));
      if (authors[i + 1]) await this.db.insert(s.mediaComments).values({ itemId: item!.id, authorId: authors[i + 1]!.applicantId, body: this.random.pick(['Bu anı unutmam.', 'Arkadaki afişi kim yaptı, çok güzel.', 'O masada altı saat oturduk.', 'Seneye yine buradayız.']), createdAt });
    }
  }

  private async organization(event: Event, scale: number, done: boolean): Promise<void> {
    const kurus = (tl: number) => Math.round(tl * scale) * 100;
    await this.db.insert(s.sponsors).values([
      { eventId: event.id, name: 'Pikselhane', tier: 'Ana destekçi', supportKind: 'CASH', amountKurus: kurus(40_000), url: 'https://example.com/pikselhane', sortOrder: 1 }, { eventId: event.id, name: 'Körfez Bilişim', tier: 'Teknoloji', supportKind: 'CASH', amountKurus: kurus(15_000), url: 'https://example.com/korfez-bilisim', sortOrder: 2 },
      { eventId: event.id, name: 'Ada Kahve', tier: 'İkram', supportKind: 'IN_KIND', amountKurus: kurus(9_000), supportNote: 'Jam boyunca sınırsız filtre kahve', url: 'https://example.com/ada-kahve', sortOrder: 3 }, { eventId: event.id, name: 'Zeytinlik Yayınları', tier: 'Ödül', supportKind: 'IN_KIND', amountKurus: kurus(6_000), supportNote: 'Kazananlara kitap seti', sortOrder: 4 },
    ]);
    const date = (n: number) => new Date(event.publishedAt!.getTime() + n * DAY).toISOString().slice(0, 10);
    await this.db.insert(s.budgetEntries).values([
      { eventId: event.id, direction: 'INCOME', category: 'Üniversite desteği', amountKurus: kurus(25_000), entryDate: date(2), description: 'Etkinlik ödeneği', createdBy: this.team.org3!.id }, { eventId: event.id, direction: 'EXPENSE', category: 'Yemek ve ikram', amountKurus: kurus(21_500), entryDate: date(14), description: 'Kamp ve Jam günleri', createdBy: this.team.org3!.id },
      { eventId: event.id, direction: 'EXPENSE', category: 'Baskı ve afiş', amountKurus: kurus(4_200), entryDate: date(4), description: 'Afiş, yaka kartı, belge kâğıdı', createdBy: this.team.org3!.id }, { eventId: event.id, direction: 'EXPENSE', category: 'Ulaşım', amountKurus: kurus(3_600), entryDate: date(16), description: 'Jüri ulaşımı', createdBy: this.team.org3!.id }, { eventId: event.id, direction: 'EXPENSE', category: 'Ödül', amountKurus: kurus(9_000), entryDate: date(20), description: 'İlk üç takım', createdBy: this.team.org3!.id },
    ]);
    const jamStart = new Date(Date.parse(event.settings.jam.submissionDeadline) - 3 * DAY);
    await this.db.insert(s.mealPlans).values([0, 1, 2].flatMap((n) => ['Kahvaltı', 'Öğle', 'Akşam'].map((meal) => ({ eventId: event.id, day: new Date(jamStart.getTime() + n * DAY).toISOString().slice(0, 10), meal, headcount: 34, note: meal === 'Akşam' ? '4 vejetaryen' : '' }))));
    await this.db.insert(s.orgTasks).values([
      { title: 'Laboratuvar rezervasyonu', user: this.team.org2!, status: 'DONE' as const, n: 3 }, { title: 'Yaka kartlarını bastır', user: this.team.org3!, status: done ? 'DONE' as const : 'DOING' as const, n: 18 }, { title: 'Jüri davetlerini gönder', user: this.staff.organizator, status: done ? 'DONE' as const : 'DOING' as const, n: 22 },
      { title: 'Jam günleri yemek siparişi', user: this.team.org3!, status: done ? 'DONE' as const : 'TODO' as const, n: 30 }, { title: 'Kapanış sunumunu hazırla', user: this.staff.organizator, status: done ? 'DONE' as const : 'TODO' as const, n: 40 },
    ].map(({ user, n, ...t }) => ({ ...t, eventId: event.id, assigneeId: user.id, dueOn: date(n) })));
  }

  private async certificates(event: Event): Promise<void> {
    const db = this.db as Database;
    const [audit, notify] = [new AuditService(), new NotifyService()];
    await new CertificatesService(db, this.config, new TrainingsService(db, this.config, undefined as unknown as FilesService, notify, audit), notify, audit).issue(event);
    await this.db.update(s.certificates).set({ issuedAt: new Date(Date.parse(event.settings.results.publishAt) + DAY) }).where(eq(s.certificates.eventId, event.id));
  }

  // ── Etkinlikler ─────────────────────────────────────────────────────────
  private async archived2024(): Promise<Event> {
    const dates: EventDates = { application: [on('2024-03-04'), on('2024-03-18', 23)], training: [on('2024-03-25'), on('2024-04-19', 18)], jam: [on('2024-04-26', 10), on('2024-04-28', 20)], results: [on('2024-05-02', 18), on('2024-05-31', 18)] };
    const event = await this.event({ slug: 'baun-game-jam-2024', name: 'BAÜN Game Jam 2024', year: 2024, theme: 'kok', status: 'ARCHIVED', dates, cover: 'filiz', summary: 'Üniversitenin ilk Game Jam’i. On beş öğrenci, beş takım, tek tema: Kök Salmak.', description: 'İlk yıl küçük başladık. Dört haftalık kampın ardından beş takım üç günde beş oyun çıkardı.', settings: (x) => ({ ...x, teams: { ...x.teams, teamCount: 5 } }) });
    const students = await this.addStudents(27);
    const apps = await this.apply(event, students, { from: dates.application[0], to: dates.application[1], transcripts: 0 });
    const scores = await this.review(event, apps, [{ user: this.staff.organizator, share: 1 }]);
    const { confirmed } = await this.select(event, apps, scores, { PROGRAMMER: 10, DESIGNER: 5 }, 3);
    await this.trainings(event, [0, 3, 7, 10, 14, 18].map((n) => ({ at: new Date(dates.training[0].getTime() + n * DAY + 5 * HOUR), hours: 2 })), confirmed, { paid: 'ALL' });
    await this.creative(event, confirmed, 1);
    await this.db.insert(s.jamThemes).values({ eventId: event.id, title: 'Kök Salmak', descriptionMd: 'Bir yere ait olmak, derine inmek, tutunmak.', revealAt: dates.jam[0] });
    const keys = ['filiz', 'bulut', 'orman', 'uzay', 'tren'];
    const teams = await this.teams(event, confirmed, ['Domates', 'Yetmiş Kare', 'Patika', 'Kaçış Hızı', 'Üç İstasyon'], keys.map((k) => GAMES[k]!.bio));
    const games = [];
    for (const [i, t] of teams.entries()) games.push(await this.game(event, t, keys[i]!, { status: 'PUBLISHED', versions: 2, submittedAt: new Date(dates.jam[1].getTime() - (i + 1) * 40 * 60_000) }));
    await this.evaluate(event, games, [this.staff.juri, this.team.juri2!, this.team.juri3!], () => true);
    await this.votes(event, games, students.map((x) => x.user), new Date(dates.jam[1].getTime() + DAY));
    await this.results(event, games);
    await this.media(event, confirmed, ['tahta', 'masa', 'odul'], dates.jam[0]);
    await this.organization(event, 0.55, true);
    await this.certificates(event);
    return event;
  }

  private async archived2025(): Promise<{ rejected: { user: User; person: Person }[] }> {
    const dates: EventDates = { application: [on('2025-03-03'), on('2025-03-17', 23)], training: [on('2025-03-24'), on('2025-04-20', 18)], jam: [on('2025-04-25', 10), on('2025-04-27', 20)], results: [on('2025-05-01', 18), on('2025-05-31', 18)] };
    const event = await this.event({ slug: 'baun-game-jam-2025', name: 'BAÜN Game Jam 2025', year: 2025, theme: 'isik', status: 'ARCHIVED', dates, cover: 'fener', summary: 'Sekiz takım, 58 saat, sekiz bitmiş oyun. Tema: Son Işık.', description: 'İkinci yılda kontenjan yirmi dörde çıktı, halk oylaması ilk kez yapıldı. Kazanan oyunlar aşağıda; ikisini tarayıcıda hemen oynayabilirsin.' });
    const mert = { user: this.staff.katilimci, person: this.asPerson(this.staff.katilimci, false) }, elif = { user: this.staff.basvuran, person: this.asPerson(this.staff.basvuran, true) };
    const students = [mert, ...await this.addStudents(45), elif];
    const apps = await this.apply(event, students, { from: dates.application[0], to: dates.application[1], transcripts: 0 });
    const scores = await this.review(event, apps, [{ user: this.staff.organizator, share: 1 }, { user: this.team.org2!, share: 1 }], new Set([mert.user.id]));
    scores.set(apps.find((a) => a.applicantId === elif.user.id)!.id, 41);
    const { confirmed, rejected } = await this.select(event, apps, scores, { PROGRAMMER: 16, DESIGNER: 8 }, 3, new Set([mert.user.id]));
    await this.trainings(event, [0, 3, 7, 10, 14, 17, 21, 24].map((n) => ({ at: new Date(dates.training[0].getTime() + n * DAY + 5 * HOUR), hours: 3 })), confirmed, { paid: 'ALL', steady: new Set([mert.user.id]) });
    await this.creative(event, confirmed, 1);
    await this.db.insert(s.jamThemes).values({ eventId: event.id, title: 'Son Işık', descriptionMd: 'Her şey söndüğünde geriye ne kalır?', revealAt: dates.jam[0] });
    const keys = ['fener', 'pil', 'vapur', 'kule', 'uzay', 'tren', 'orman', 'bulut'];
    const titles: Record<string, Partial<(typeof GAMES)[string]>> = { uzay: { title: 'Sönen Yıldız', text: 'Güneşi tükenen bir gezegenden ayrılan son gemi. Yakıtın mı, yolcuların mı?' }, tren: { title: 'Son İstasyon', text: 'Karanlık bir hatta istasyonların ışıklarını sırayla yakan bir bulmaca.' }, orman: { title: 'Kor', text: 'Kamp ateşini sabaha kadar canlı tut. Odun az, rüzgâr çok.' }, bulut: { title: 'Fanus', text: 'Bir cam fanusun içindeki bulutları süpürerek güneşe yol açıyorsun.' } };
    const teams = await this.teams(event, confirmed, ['Kayalık', 'Gölge Etme', 'İskele', 'Fitil', 'Süpernova', 'Makas', 'Köz', 'Camaltı'], keys.map((k) => GAMES[k]!.bio));
    const games = [];
    for (const [i, t] of teams.entries()) {
      const g = await this.game(event, t, keys[i]!, { status: 'PUBLISHED', versions: 1 + (i % 3), submittedAt: new Date(dates.jam[1].getTime() - (i + 1) * 25 * 60_000) });
      const own = titles[keys[i]!];
      if (own) await this.db.update(s.games).set({ title: own.title!, descriptionMd: own.text! }).where(eq(s.games.id, g.id));
      games.push(g);
    }
    await this.evaluate(event, games, [this.staff.juri, this.team.juri2!, this.team.juri3!], () => true);
    await this.votes(event, games, students.map((x) => x.user).filter((u) => u.id !== mert.user.id), new Date(dates.jam[1].getTime() + DAY));
    await this.results(event, games);
    await this.media(event, confirmed, [...SCENE_KEYS], dates.jam[0]);
    await this.organization(event, 1, true);
    await this.certificates(event);
    return { rejected: students.filter((x) => rejected.some((r) => r.applicantId === x.user.id) && x.user.id !== elif.user.id) };
  }

  private asPerson(user: User, isDesigner: boolean): Person {
    return { fullName: user.fullName, studentNo: user.studentNo!, email: user.email, phone: user.phone!, classYear: user.classYear!, isDesigner, department: isDesigner ? 'Grafik' : 'Bilgisayar Mühendisliği', github: isDesigner ? null : 'octocat', portfolio: user.portfolioUrl };
  }

  /** Eğitim aşaması: bugün açık bir oturum vardır (QR yoklama denenebilir), takımlar henüz üretilmemiştir. */
  private async trainingStage(): Promise<void> {
    const dates: EventDates = { application: [day(-60), day(-46, 23)], training: [day(-24), day(12, 18)], jam: [day(17, 10), day(19, 20)], results: [day(24, 18), day(54, 18)] };
    const event = await this.event({ slug: 'kis-kampi-2027', name: 'BAÜN Kış Kampı 2027', year: 2027, theme: 'atolye', status: 'PUBLISHED', dates, cover: 'kamp', summary: 'Sıfırdan başlayanlar için altı haftalık atölye. Kampın sonunda üç günlük Jam var.', description: 'Kış Kampı, oyun geliştirmeye yeni başlayanlara göre hazırlandı. Her hafta iki oturum yapılıyor, materyaller oturumdan sonra panelde paylaşılıyor.', settings: (x) => ({ ...x, attendance: { ...x.attendance, requiredPercent: 75, warnBelowPercent: 85, lateAfterMinutes: 240 } }) });
    const mert = { user: this.staff.katilimci, person: this.asPerson(this.staff.katilimci, false) };
    const students = [mert, ...await this.addStudents(38)];
    const apps = await this.apply(event, students, { from: dates.application[0], to: dates.application[1], transcripts: 12 });
    const scores = await this.review(event, apps, [{ user: this.staff.organizator, share: 1 }], new Set([mert.user.id]));
    const { confirmed } = await this.select(event, apps, scores, { PROGRAMMER: 16, DESIGNER: 8 }, 3, new Set([mert.user.id]));
    await this.trainings(event, [
      ...[-24, -21, -17, -14, -10, -7, -3].map((n) => ({ at: day(n, 14), hours: 3 })), { at: day(0, 9), hours: 14.5, title: 'Prototip günü (açık atölye)', text: 'Gün boyu açık stüdyo. Eğitmenler masaları dolaşıyor, her takım adayı bir oynanabilir prototip çıkarıyor. Yoklama QR kodla alınır.', place: 'Tasarım Stüdyosu' }, { at: day(4, 14), hours: 3, title: 'Tarayıcıya çıkarma ve paketleme', text: TRAININGS[7][1] }, { at: day(11, 14), hours: 3, title: 'Jam provası', text: 'Üç saatlik mini Jam: tema açıklanır, takımlar kurulur, oyun teslim edilir.' },
    ], confirmed, { paid: 'SOME', steady: new Set([mert.user.id]) });
    await this.creative(event, confirmed.filter((c) => c.applicantId !== mert.user.id), 0.7);
    await this.db.insert(s.jamThemes).values({ eventId: event.id, title: 'Tersine Akan Nehir', descriptionMd: 'Bu tema açıklanma zamanından önce hiçbir katılımcı yanıtında yer almaz.', revealAt: dates.jam[0] });
    await this.media(event, confirmed, ['amfi', 'tahta', 'mola'], day(-7, 15));
    await this.organization(event, 0.8, false);
    await this.db.insert(s.announcements).values([
      { eventId: event.id, title: 'Prototip günü bugün', body: 'Stüdyo 23.30’a kadar açık. Kendi kulaklığınızı getirin.', targetRoles: ['PARTICIPANT', 'INSTRUCTOR', 'ASSISTANT'], publishAt: day(0, 8), dispatchedAt: day(0, 8), createdBy: this.staff.organizator.id },
      { eventId: event.id, title: 'Jam haftası hatırlatması', body: 'Yaratıcı girdilerinizi göndermeyi unutmayın.', targetRoles: ['PARTICIPANT'], publishAt: day(9, 10), sendEmail: true, createdBy: this.staff.organizator.id },
    ]);
    await this.db.insert(s.notifications).values([{ userId: mert.user.id, title: 'Prototip günü bugün', body: 'Stüdyo 23.30’a kadar açık. Kendi kulaklığınızı getirin.', link: `/panel/${event.slug}/egitimler`, createdAt: day(0, 8) }, { userId: this.staff.organizator.id, title: 'Eğitim süresi onay bekliyor', body: 'Kerem Uslu · 180 dk', link: `/panel/${event.slug}/hakedisler`, createdAt: day(-1, 17) }, { userId: this.staff.egitmen.id, title: 'Yeni soru: Motorla ilk sahne', body: 'Kendi bilgisayarım yavaş, laboratuvarı ders dışında kullanabilir miyiz?', link: `/panel/${event.slug}/egitimler`, createdAt: day(-1, 12) }]);
  }

  /** Yarışma aşaması: Jam sürüyor, bazı oyunlar kesinleşti, jüri ve halk oylaması açık. */
  private async jamStage(): Promise<void> {
    const dates: EventDates = { application: [day(-75), day(-61, 23)], training: [day(-54), day(-5, 18)], jam: [day(-1, 10), day(2, 20)], results: [day(5, 18), day(35, 18)] };
    const event = await this.event({ slug: 'yilbasi-jami-2026', name: 'BAÜN Yılbaşı Jam’i 2026', year: 2026, theme: 'iki', status: 'PUBLISHED', dates, cover: 'ters', summary: 'Yılın son Jam’i sürüyor. Altı takım, iki dünya arasında bir oyun yapıyor.', description: 'Yılbaşı Jam’i üç gün sürüyor. Tamamlanan oyunları şimdiden oynayabilir, halkın favorisi için oy verebilirsin.', settings: (x) => ({ ...x, teams: { ...x.teams, teamCount: 6 }, jam: { ...x.jam, creativeDeadline: day(-3, 20).toISOString() }, voting: { enabled: true, opensAt: day(-1, 12).toISOString(), closesAt: day(5, 12).toISOString() } }) });
    const mert = { user: this.staff.katilimci, person: this.asPerson(this.staff.katilimci, false) };
    const students = [mert, ...await this.addStudents(31)];
    const apps = await this.apply(event, students, { from: dates.application[0], to: dates.application[1], transcripts: 0 });
    const scores = await this.review(event, apps, [{ user: this.staff.organizator, share: 1 }], new Set([mert.user.id]));
    const { confirmed } = await this.select(event, apps, scores, { PROGRAMMER: 12, DESIGNER: 6 }, 3, new Set([mert.user.id]));
    await this.trainings(event, [-54, -47, -40, -33, -26, -19, -12, -6].map((n) => ({ at: day(n, 14), hours: 2 })), confirmed, { paid: 'SOME', steady: new Set([mert.user.id]) });
    await this.creative(event, confirmed, 1);
    await this.db.insert(s.jamThemes).values({ eventId: event.id, title: 'İki Dünya Arasında', descriptionMd: 'Aynı anda iki yerde olmak, birinden ötekine geçmek ya da ikisine de ait olmamak.', revealAt: dates.jam[0] });
    confirmed.sort((a, b) => Number(b.applicantId === mert.user.id) - Number(a.applicantId === mert.user.id));
    const teams = await this.teams(event, confirmed, ['Eşik', 'Ters Köşe', 'Çift Vuruş', 'Pencere', 'Sınır Kapısı', 'Yankı'], ['Yılın son günlerini kapı eşiğinde geçiriyoruz.', GAMES.ters!.bio, GAMES.ikiz!.bio, 'Pencereden bakmak da bir oyundur.', 'Pasaportsuz geçiş uzmanları.', 'Her ses iki kez duyulur.']);
    const games = [await this.game(event, teams[1]!, 'ters', { status: 'PUBLISHED', versions: 3, submittedAt: day(-1, 23) }), await this.game(event, teams[2]!, 'ikiz', { status: 'PUBLISHED', versions: 2, submittedAt: day(-1, 22) })];
    const vapur = await this.game(event, teams[3]!, 'vapur', { status: 'PENDING_APPROVAL', versions: 2, submittedAt: day(-1, 21) });
    await this.db.update(s.games).set({ title: 'Karşı Kıyı', descriptionMd: 'Körfezin iki yakasında aynı gün iki farklı şekilde yaşanıyor. Vapur ikisinin arasında gidip geliyor.' }).where(eq(s.games.id, vapur.id));
    const [first] = teams;
    const [draft] = await this.db.insert(s.games).values({ eventId: event.id, teamId: first!.id, slug: `esik-${event.year}`, title: 'Eşik', descriptionMd: 'Bir evin her kapısı başka bir mevsime açılıyor.', genre: 'Keşif', engine: 'Godot', technologies: ['Godot', 'GDScript'], howToPlay: 'Yön tuşlarıyla yürü, kapıya yaklaşınca E.', coverFileId: await this.cover('kule', 33), credits: first!.members.map((m) => ({ userId: m.userId, role: m.role === 'DESIGNER' ? 'Görsel' : 'Programlama' })) }).returning();
    await this.db.insert(s.gameBuilds).values({ gameId: draft!.id, versionNo: 1, notes: 'İlk oynanabilir sürüm', fileId: await this.put('PRIVATE', zipStore({ 'OKU.txt': Buffer.from('Eşik, sürüm 1 (demo verisi)\n') }), 'application/zip', 'zip', 'esik-v1.zip', mert.user.id), createdBy: mert.user.id, createdAt: day(-1, 23) });
    await this.db.insert(s.teamTasks).values([['Kapı geçiş efekti', 'DONE'], ['Dört mevsim paleti', 'DONE'], ['Kış odası bulmacası', 'DOING'], ['Ayak sesi efektleri', 'DOING'], ['Bitiş ekranı', 'TODO'], ['HTML5 çıktısını dene', 'TODO']].map(([title, status], i) => ({ teamId: first!.id, title: title!, status: status as 'TODO', assigneeId: first!.members[i % 3]!.userId })));
    await this.db.insert(s.devlogs).values([{ teamId: first!.id, authorId: mert.user.id, title: 'Gece 1: kapılar açıldı', bodyMd: 'Tema açıklandıktan sonra üç fikir yazdık, ikisini eledik. Kapı mekaniği ilk denemede çalıştı.', createdAt: day(-1, 22) }, { teamId: first!.id, authorId: first!.members[2]!.userId, title: 'Palet kararı', bodyMd: 'Her mevsim yalnızca dört renk. Kış odası en zoru oldu.', createdAt: day(-1, 23) }]);
    const [ticket] = await this.db.insert(s.tickets).values({ teamId: first!.id, openedBy: mert.user.id, subject: 'HTML5 çıktısı siyah ekran veriyor', status: 'IN_PROGRESS', assigneeId: this.team.yardimci!.id, createdAt: day(-1, 23) }).returning();
    await this.db.insert(s.ticketMessages).values([{ ticketId: ticket!.id, authorId: mert.user.id, body: 'Masaüstünde sorun yok, tarayıcıda yükleme çubuğu doluyor ve siyah kalıyor.', createdAt: day(-1, 23) }, { ticketId: ticket!.id, authorId: this.team.yardimci!.id, body: 'Dışa aktarma ayarında iş parçacığı desteğini kapatıp yeniden dener misiniz? Olmazsa masanıza geliyorum.', createdAt: day(-1, 23, 20) }]);
    await this.db.insert(s.tickets).values({ teamId: teams[4]!.id, openedBy: teams[4]!.members[0]!.userId, subject: 'Grafik tablet ödünç alabilir miyiz?', createdAt: day(-1, 21) });
    const tablets = await this.db.select().from(s.equipment);
    await this.db.insert(s.equipmentAssignments).values([...teams.map((t, i) => ({ equipmentId: tablets.find((e) => e.serialNo === `LT-${String(i + 1).padStart(3, '0')}`)!.id, eventId: event.id, teamId: t.id, workspace: `Laboratuvar 2, masa ${i + 1}`, fromAt: dates.jam[0], toAt: dates.jam[1] })), { equipmentId: tablets.find((e) => e.serialNo === 'PR-001')!.id, eventId: event.id, teamId: null, workspace: 'Amfi 1', fromAt: dates.jam[0], toAt: dates.jam[1] }]);
    await this.evaluate(event, [...games, vapur], [this.staff.juri, this.team.juri2!, this.team.juri3!], (j, g) => (j === 1 && g < 2) || (j === 2 && g === 0));
    await this.votes(event, games, students.map((x) => x.user).filter((u) => u.id !== mert.user.id).slice(0, 14), day(-1, 23));
    await this.media(event, confirmed, ['gece', 'masa', 'kampus', 'mola', 'sunum'], day(-1, 11));
    await this.organization(event, 0.7, false);
    await this.db.insert(s.announcements).values({ eventId: event.id, title: 'Tema açıklandı: İki Dünya Arasında', body: 'Son teslim yarından sonra 20.00. HTML5 paketinde index.html kök dizinde olmalı.', targetRoles: ['PARTICIPANT', 'INSTRUCTOR', 'ASSISTANT', 'JURY'], publishAt: day(-1, 10), dispatchedAt: day(-1, 10), createdBy: this.staff.organizator.id });
    await this.db.insert(s.notifications).values([{ userId: mert.user.id, title: 'Destek talebiniz yanıtlandı', body: 'HTML5 çıktısı siyah ekran veriyor', link: `/panel/${event.slug}/takimim`, createdAt: day(-1, 23, 20) }, { userId: this.staff.juri.id, title: 'Değerlendirilecek oyunlar var', body: `${event.name}: üç oyun jüriye gönderildi.`, link: `/panel/${event.slug}/juri`, createdAt: day(-1, 23) }, { userId: this.staff.organizator.id, title: 'Onay bekleyen oyun: Karşı Kıyı', body: 'Pencere takımı sürümünü kesinleştirdi.', link: `/panel/${event.slug}/oyunlar`, createdAt: day(-1, 21) }]);
  }

  /** Başvurusu açık etkinlik: değerlendirme yarıda, geçen yıl reddedilenler yeniden başvurmuş. */
  private async applicationStage(returning: { user: User; person: Person }[]): Promise<void> {
    const dates: EventDates = { application: [day(-9), day(18, 23)], training: [day(25), day(46, 18)], jam: [day(50, 10), day(52, 20)], results: [day(57, 18), day(87, 18)] };
    const event = await this.event({ slug: 'baun-game-jam-2027', name: 'BAÜN Game Jam 2027', year: 2027, theme: 'gece', status: 'PUBLISHED', dates, cover: 'kule', summary: 'Üç hafta kamp, üç gün Jam, sekiz takım. Oyun fikrini bitmiş bir oyuna dönüştür.', description: 'Dördüncü yılında BAÜN Game Jam, programcı ve tasarımcıları aynı masada buluşturuyor. Deneyim şart değil: önce kampta birlikte öğreniyor, sonra üç gün boyunca tek bir temaya oyun yapıyoruz.\n\nTakımları sistem kuruyor. Her takımda iki programcı, bir tasarımcı var; tek başına gelmen sorun değil.' });
    const again = returning.slice(0, 6);
    const elif = { user: this.staff.basvuran, person: { ...this.asPerson(this.staff.basvuran, true), classYear: 2 } };
    const students = [...again, ...await this.addStudents(41), elif];
    const apps = await this.apply(event, students, { from: dates.application[0], to: new Date(Date.now() - 2 * HOUR), transcripts: students.length, prior: new Set([...again, elif].map((x) => x.user.id)) });
    await this.review(event, apps, [{ user: this.team.org2!, share: 0.6 }, { user: this.staff.organizator, share: 0.3 }]);
    await this.db.insert(s.trainings).values([0, 3, 7, 10, 14, 17].map((n, i) => ({ eventId: event.id, title: TRAININGS[i]![0], descriptionMd: TRAININGS[i]![1], location: i % 2 ? 'Tasarım Stüdyosu' : 'Bilgisayar Laboratuvarı 2', startsAt: day(25 + n, 14), endsAt: day(25 + n, 17) })));
    const rows = await this.db.select().from(s.trainings).where(eq(s.trainings.eventId, event.id));
    await this.db.insert(s.trainingStaff).values(rows.map((t) => ({ trainingId: t.id, userId: /Piksel|Seviye/.test(t.title) ? this.team.egitmen2!.id : this.staff.egitmen.id, role: 'INSTRUCTOR' as const })));
    await this.organization(event, 1.2, false);
    await this.db.insert(s.notifications).values([{ userId: elif.user.id, title: 'Başvurunuz alındı', body: 'Süre dolana kadar güncelleyebilirsiniz.', link: '/panel', createdAt: day(-2, 14) }, { userId: this.staff.organizator.id, title: `${apps.length} başvuru geldi`, body: 'Değerlendirmenizi bekleyen adaylar var.', link: `/panel/${event.slug}/basvurular`, createdAt: day(0, 8) }]);
  }
}
