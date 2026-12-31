import { readdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { Controller, Get, HttpCode, Inject, Injectable, Module, Post, Query } from '@nestjs/common';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { AppError } from '../../common/errors.js';
import { GlobalCan, Limit, Public, zEmail, zod } from '../../common/http.js';
import { log } from '../../common/logger.js';
import type { Config } from '../../config.js';
import type { Database } from '../../db/client.js';
import { emailOutbox, events, jobs, users } from '../../db/schema/index.js';
import { resetDemo } from '../../demo/seed.js';
import { trDate } from '../../infra/export.js';
import { FilesService } from '../../infra/files.service.js';
import { MailService } from '../../infra/mail.service.js';
import { NotifyService } from '../../infra/notify.service.js';
import { CONFIG, DB } from '../../infra/tokens.js';
import { ApplicationsModule } from '../applications/applications.module.js';
import { SelectionService } from '../applications/selection.service.js';
import { CommunityModule, CommunityService } from '../community/community.module.js';
import { JamModule } from '../jam/jam.module.js';
import { JamService } from '../jam/jam.service.js';
import { TrainingsModule } from '../trainings/trainings.module.js';
import { TrainingsService } from '../trainings/trainings.service.js';

const HOUR = 3_600_000;
interface Reminder extends Record<string, unknown> { userId: string; email: string; fullName: string; entity: string; eventId: string; event: string; title: string; text: string; link: string }

/** Zamanlanmış işler. Hepsi tekrar çalıştırılabilir: yinelenmeyi veritabanındaki tekillik kısıtları ve koşullu UPDATE'ler önler. */
@Injectable()
export class MaintenanceService {
  constructor(
    @Inject(DB) private readonly db: Database, @Inject(CONFIG) private readonly config: Config, @Inject(MailService) private readonly mail: MailService, @Inject(FilesService) private readonly files: FilesService,
    @Inject(NotifyService) private readonly notify: NotifyService, @Inject(SelectionService) private readonly selection: SelectionService, @Inject(JamService) private readonly jam: JamService, @Inject(CommunityService) private readonly community: CommunityService, @Inject(TrainingsService) private readonly trainings: TrainingsService,
  ) {}

  /** Birkaç saniyede bir. */
  async frequent(): Promise<void> {
    await this.mail.deliverPending();
    await this.community.dispatchDue();
    await this.runJobs();
  }

  /** Dakikada bir. */
  async periodic(): Promise<void> {
    await this.selection.expireInvitations();
    await this.jam.finalizeExpired();
    await this.sendReminders();
    await this.scheduleNightly();
  }

  // ── Hatırlatmalar (gereksinim 14) ───────────────────────────────────────
  async sendReminders(): Promise<number> {
    const base = sql`e.id as "eventId", e.name as event, u.id as "userId", u.email, u.full_name as "fullName"`;
    const live = sql`e.status = 'PUBLISHED' and u.is_active`;
    const queries = {
      application: sql`select ${base}, e.id::text as entity, 'Başvuru süresi doluyor' as title, 'Başvurular ' || to_char(p.ends_at at time zone 'Europe/Istanbul', 'DD.MM.YYYY HH24:MI') || ' itibarıyla kapanıyor. Henüz başvurmadınız.' as text, '/etkinlik/' || e.slug || '/basvuru' as link
        from events e join event_phases p on p.event_id = e.id and p.type = 'APPLICATION' and p.ends_at between now() and now() + interval '48 hours' join users u on u.email_verified_at is not null and u.password_hash is null
        where ${live} and split_part(u.email, '@', 2) in (select jsonb_array_elements_text(e.settings #> '{application,allowedEmailDomains}')) and not exists (select 1 from applications a where a.event_id = e.id and a.applicant_id = u.id)`,
      invitation: sql`select ${base}, i.id::text as entity, 'Davetinizi yanıtlayın' as title, 'Kabul davetinizin süresi ' || to_char(i.expires_at at time zone 'Europe/Istanbul', 'DD.MM.YYYY HH24:MI') || ' itibarıyla doluyor.' as text, '/panel/basvurularim/' || a.id as link
        from invitations i join applications a on a.id = i.application_id join events e on e.id = a.event_id join users u on u.id = a.applicant_id where ${live} and i.status = 'SENT' and i.expires_at between now() and now() + interval '24 hours'`,
      training: sql`select ${base}, t.id::text as entity, 'Yarın: ' || t.title as title, to_char(t.starts_at at time zone 'Europe/Istanbul', 'DD.MM.YYYY HH24:MI') || ' · ' || t.location as text, '/panel/' || e.slug || '/egitimler/' || t.id as link
        from trainings t join events e on e.id = t.event_id join memberships m on m.event_id = e.id and m.role = 'PARTICIPANT' and m.revoked_at is null join users u on u.id = m.user_id where ${live} and t.status <> 'CANCELLED' and t.starts_at between now() and now() + interval '24 hours'`,
      submission: sql`select ${base}, t.id::text as entity, 'Oyun teslimi için son gün' as title, 'Jüriye gidecek sürümü henüz kesinleştirmediniz. Süre dolunca son yüklediğiniz sürüm gönderilir.' as text, '/panel/' || e.slug || '/takimim' as link
        from teams t join events e on e.id = t.event_id join team_members m on m.team_id = t.id and m.left_at is null join users u on u.id = m.user_id where ${live} and (e.settings #>> '{jam,submissionDeadline}')::timestamptz between now() and now() + interval '24 hours'
        and not exists (select 1 from games g join game_builds b on b.game_id = g.id and b.is_final where g.team_id = t.id)`,
      jury: sql`select ${base}, e.id::text as entity, 'Değerlendirilecek oyunlar var' as title, 'Sonuçlar ' || to_char((e.settings #>> '{results,publishAt}')::timestamptz at time zone 'Europe/Istanbul', 'DD.MM.YYYY HH24:MI') || ' tarihinde açıklanacak.' as text, '/panel/' || e.slug || '/juri' as link
        from events e join memberships m on m.event_id = e.id and m.role = 'JURY' and m.revoked_at is null join users u on u.id = m.user_id where ${live} and (e.settings #>> '{results,publishAt}')::timestamptz between now() and now() + interval '48 hours'
        and exists (select 1 from games g join game_builds b on b.game_id = g.id and b.is_final where g.event_id = e.id and not exists (select 1 from jury_evaluations v where v.game_id = g.id and v.jury_id = u.id and v.status = 'SUBMITTED'))`,
    };
    let sent = 0;
    for (const [kind, query] of Object.entries(queries)) {
      for (const r of (await this.db.execute<Reminder>(query)).rows) { await this.remind(kind, r); sent++; }
    }
    for (const r of await this.attendanceWarnings()) { await this.remind('attendance', r); sent++; }
    return sent;
  }

  /** Aynı anahtarla ikinci kez çağrılırsa ne bildirim ne e-posta yinelenir. */
  private async remind(kind: string, r: Reminder): Promise<void> {
    const dedupeKey = `reminder:${kind}:${r.entity}`;
    await this.db.transaction(async (tx) => {
      await this.notify.users(tx, [r.userId], { title: r.title, body: r.text, link: r.link, dedupeKey });
      await this.mail.queue(tx, { to: r.email, template: 'reminder', eventId: r.eventId, dedupeKey: `${dedupeKey}:${r.userId}`, vars: { ad: r.fullName, etkinlik: r.event, baslik: r.title, metin: r.text, baglanti: `${this.config.APP_URL}${r.link}` } });
    });
  }

  /** Devam oranı uyarı eşiğinin, sonra da belge eşiğinin altına inen katılımcıya birer kez haber verilir (gereksinim 08). */
  private async attendanceWarnings(): Promise<Reminder[]> {
    const active = await this.db.select().from(events).where(and(eq(events.status, 'PUBLISHED'), sql`exists (select 1 from trainings t where t.event_id = ${events}.id and t.status <> 'CANCELLED' and t.ends_at between now() - interval '3 days' and now())`));
    const list: Reminder[] = [];
    for (const event of active) {
      const { requiredPercent, warnBelowPercent } = event.settings.attendance;
      const low = (await this.trainings.rates(this.db, event)).filter((r) => r.percent !== null && r.percent < Math.max(warnBelowPercent, requiredPercent));
      const people = low.length ? await this.db.select({ id: users.id, email: users.email }).from(users).where(and(inArray(users.id, low.map((r) => r.userId)), eq(users.isActive, true))) : [];
      for (const { id, email } of people) {
        const rate = low.find((r) => r.userId === id)!; const failing = rate.percent! < requiredPercent;
        list.push({
          userId: id, email, fullName: rate.fullName, eventId: event.id, event: event.name, entity: `${event.id}:${failing ? 'altinda' : 'yaklasti'}`, link: `/panel/${event.slug}/devamim`,
          title: failing ? 'Devam koşulunun altındasınız' : 'Devam oranınız sınıra yaklaştı',
          text: `Devam oranınız %${String(rate.percent).replace('.', ',')}. Katılım belgesi için en az %${String(requiredPercent).replace('.', ',')} gerekiyor.`,
        });
      }
    }
    return list;
  }

  // ── Kuyruk ──────────────────────────────────────────────────────────────
  private async scheduleNightly(): Promise<void> {
    const local = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Istanbul', dateStyle: 'short', timeStyle: 'short' }).format(new Date());
    const [day, time] = local.split(' ') as [string, string];
    if (time < '04:00' || time > '04:30') return;
    const kinds = ['retention', ...(this.config.DEMO_MODE ? ['demo.reset'] : [])];
    await this.db.insert(jobs).values(kinds.map((kind) => ({ kind, dedupeKey: `${kind}:${day}` }))).onConflictDoNothing({ target: jobs.dedupeKey });
  }

  async runJobs(): Promise<void> {
    const claimed = await this.db.execute<{ id: string; kind: string; dedupe_key: string | null }>(sql`
      update jobs set status = 'RUNNING', attempts = attempts + 1, run_at = now() + interval '10 minutes'
      where id in (select id from jobs where status in ('PENDING', 'RUNNING') and attempts < 3 and run_at <= now() order by run_at limit 1 for update skip locked) returning id, kind, dedupe_key`);
    for (const job of claimed.rows) {
      try {
        if (job.kind === 'retention') await this.applyRetention();
        else if (job.kind === 'demo.reset') await resetDemo(this.db, this.config, job.dedupe_key);
        await this.db.update(jobs).set({ status: 'DONE', finishedAt: new Date(), lastError: null }).where(eq(jobs.id, job.id));
        log('info', 'job.done', { kind: job.kind });
      } catch (error) {
        const message = error instanceof Error ? error.name : 'Error';
        log('error', 'job.failed', { kind: job.kind, error: message });
        await this.db.update(jobs).set({ status: sql`case when attempts >= 3 then 'FAILED'::job_status else 'PENDING'::job_status end`, lastError: message, runAt: new Date(Date.now() + HOUR / 12) }).where(eq(jobs.id, job.id));
      }
    }
  }

  /** Saklama politikası: transkriptler sonuçlardan N gün sonra silinir; oturum, belirteç, deneme ve e-posta kayıtları kısa süre tutulur. */
  async applyRetention(): Promise<{ transcripts: number }> {
    const { rows } = await this.db.execute<{ fileId: string }>(sql`select a.transcript_file_id as "fileId" from applications a join events e on e.id = a.event_id
      where a.transcript_file_id is not null and (e.settings #>> '{results,publishAt}')::timestamptz + make_interval(days => (e.settings #>> '{retention,transcriptDays}')::int) < now()`);
    for (const { fileId } of rows) await this.files.remove(this.db, fileId);
    await this.db.execute(sql`delete from sessions where expires_at < now() - interval '30 days' or revoked_at < now() - interval '30 days'`);
    await this.db.execute(sql`delete from auth_tokens where expires_at < now() - interval '7 days'`);
    await this.db.execute(sql`delete from login_attempts where created_at < now() - interval '30 days'`);
    await this.db.execute(sql`delete from email_outbox where status = 'SENT' and sent_at < now() - interval '90 days'`);
    const tmp = FilesService.tmpDir(this.config.STORAGE_DIR);
    for (const name of await readdir(tmp).catch(() => [])) {
      const file = path.join(tmp, name);
      if (Date.now() - (await stat(file)).mtimeMs > 24 * HOUR) await rm(file, { force: true, recursive: true });
    }
    return { transcripts: rows.length };
  }
}

const MailQuery = z.object({ email: zEmail });

/** Yalnızca DEMO_MODE: gerçek e-posta sunucusu olmadan akışların denenebilmesi için giden kutusu. */
@Controller()
export class DemoController {
  constructor(@Inject(DB) private readonly db: Database, @Inject(CONFIG) private readonly config: Config) {}

  @Get('demo/mails') @Public() @Limit(60, 60)
  async mails(@Query(zod(MailQuery)) { email }: z.infer<typeof MailQuery>) {
    if (!this.config.DEMO_MODE) throw new AppError('NOT_FOUND');
    const rows = await this.db.select({ id: emailOutbox.id, subject: emailOutbox.subject, body: emailOutbox.body, status: emailOutbox.status, createdAt: emailOutbox.createdAt, event: events.name }).from(emailOutbox)
      .leftJoin(events, eq(events.id, emailOutbox.eventId)).where(and(eq(emailOutbox.toEmail, email))).orderBy(desc(emailOutbox.createdAt)).limit(20);
    return rows.map((r) => ({ ...r, when: trDate(r.createdAt) }));
  }

  @Post('admin/demo/reset') @GlobalCan('user.manage') @Limit(3, 3600) @HttpCode(202)
  async reset() {
    if (!this.config.DEMO_MODE) throw new AppError('NOT_FOUND');
    await this.db.insert(jobs).values({ kind: 'demo.reset' });
    return { ok: true };
  }
}

@Module({ imports: [ApplicationsModule, JamModule, CommunityModule, TrainingsModule], controllers: [DemoController], providers: [MaintenanceService], exports: [MaintenanceService] })
export class MaintenanceModule {}
