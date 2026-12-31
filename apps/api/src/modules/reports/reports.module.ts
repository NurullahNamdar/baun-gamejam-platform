import { LABELS } from '@gj/shared';
import { Controller, Get, Inject, Injectable, Module, Param, Query, Res } from '@nestjs/common';
import { inArray, ne, sql } from 'drizzle-orm';
import type { Response } from 'express';
import { z } from 'zod';
import type { AuthUser, EventRow } from '../../common/context.js';
import { AppError } from '../../common/errors.js';
import { Can, Ev, Me, zod } from '../../common/http.js';
import type { Database } from '../../db/client.js';
import { events } from '../../db/schema/index.js';
import { sendTable, tl, trDate } from '../../infra/export.js';
import { DB } from '../../infra/tokens.js';
import { renderReport } from '../certificates/certificate-pdf.js';
import { JuryModule, JuryService } from '../jury/jury.module.js';
import { OrgModule, OrgService } from '../org/org.module.js';
import { TrainingsModule } from '../trainings/trainings.module.js';
import { TrainingsService } from '../trainings/trainings.service.js';

const money = (kurus: number) => `${(kurus / 100).toLocaleString('tr-TR', { minimumFractionDigits: 2 })} TL`;
const Filter = z.object({ category: z.enum(['PROGRAMMER', 'DESIGNER']).optional(), classYear: z.coerce.number().int().min(1).max(7).optional() });
const Format = z.object({ format: z.enum(['xlsx', 'csv', 'pdf']).default('xlsx') });
interface Bucket extends Record<string, unknown> { label: string; n: number; accepted: number }

@Injectable()
export class ReportsService {
  constructor(
    @Inject(DB) private readonly db: Database, @Inject(OrgService) private readonly org: OrgService,
    @Inject(TrainingsService) private readonly trainings: TrainingsService, @Inject(JuryService) private readonly jury: JuryService,
  ) {}

  /** Grafiklerin tamamı veritabanında gruplanmış sayılardan oluşur; kişi bilgisi içermez. */
  async applications(event: EventRow, filter: z.infer<typeof Filter>) {
    const where = sql`a.event_id = ${event.id} and a.status <> 'WITHDRAWN' ${filter.category ? sql`and a.category = ${filter.category}::category` : sql``} ${filter.classYear ? sql`and a.class_year = ${filter.classYear}` : sql``}`;
    const group = async (label: ReturnType<typeof sql>, order = sql`2 desc, 1`) => (await this.db.execute<Bucket>(sql`
      select ${label} as label, count(*)::int as n, count(*) filter (where a.status in ('SELECTED', 'CONFIRMED'))::int as accepted
      from applications a join departments d on d.id = a.department_id join faculties f on f.id = d.faculty_id where ${where} group by 1 order by ${order}`)).rows;
    const [byStatus, byCategory, byFaculty, byDepartment, byClassYear, byRepeat] = await Promise.all([
      group(sql`a.status::text`), group(sql`a.category::text`), group(sql`f.name`), group(sql`d.name`), group(sql`a.class_year || '. sınıf'`, sql`1`), group(sql`case when a.prior_rejections > 0 then 'Tekrar başvuran' else 'İlk başvuru' end`),
    ]);
    const daily = (await this.db.execute<{ day: string; n: number }>(sql`select to_char(a.submitted_at at time zone 'Europe/Istanbul', 'YYYY-MM-DD') as day, count(*)::int as n from applications a where ${where} group by 1 order by 1`)).rows;
    return { total: byStatus.reduce((n, b) => n + b.n, 0), byStatus, byCategory, byFaculty, byDepartment, byClassYear, byRepeat, daily };
  }

  async operations(event: EventRow) {
    const rates = await this.trainings.rates(this.db, event);
    const known = rates.filter((r) => r.percent !== null);
    const sessions = (await this.db.execute<{ title: string; startsAt: Date; attended: number }>(sql`select t.title, t.starts_at as "startsAt", count(a.id) filter (where a.status in ('PRESENT', 'LATE'))::int as attended
      from trainings t left join attendance a on a.training_id = t.id where t.event_id = ${event.id} and t.status <> 'CANCELLED' and t.ends_at <= now() group by t.id order by t.starts_at`)).rows;
    const [teams] = (await this.db.execute<{ total: number; submitted: number; finalized: number; published: number }>(sql`select count(t.id)::int as total, count(distinct b.game_id)::int as submitted,
      count(distinct b.game_id) filter (where b.is_final)::int as finalized, count(distinct g.id) filter (where g.status = 'PUBLISHED')::int as published from teams t left join games g on g.team_id = t.id left join game_builds b on b.game_id = g.id where t.event_id = ${event.id}`)).rows;
    const staff = (await this.db.execute<{ fullName: string; role: string; sessions: number; minutes: number }>(sql`select u.full_name as "fullName", s.role::text, count(*)::int as sessions, coalesce(sum(p.approved_minutes + coalesce((select sum(delta_minutes) from payout_adjustments x where x.payout_id = p.id), 0)), 0)::int as minutes
      from training_staff s join trainings t on t.id = s.training_id join users u on u.id = s.user_id left join payouts p on p.staff_id = s.id where t.event_id = ${event.id} and t.status <> 'CANCELLED' group by u.id, s.role order by minutes desc, u.full_name`)).rows;
    const jury = await this.jury.monitor(event);
    const { entries: _entries, ...budget } = await this.org.budget(event.id);
    return {
      attendance: { average: known.length ? Math.round(known.reduce((n, r) => n + r.percent!, 0) / known.length * 10) / 10 : null, below: known.filter((r) => r.percent! < event.settings.attendance.requiredPercent).length, people: rates.length, sessions },
      teams: teams!, staff, jury: { members: jury.jury.map((j) => ({ fullName: j.fullName, done: j.done, total: jury.games.length })), games: jury.games.length }, budget,
    };
  }

  /** Yıllar arası karşılaştırma: kullanıcının raporlarını görebildiği etkinlikler; sistem yöneticisi hepsini görür. */
  async compare(me: AuthUser) {
    const ids = me.eventIds().filter((id) => me.can(id, 'report.view'));
    const list = await this.db.select({ id: events.id, name: events.name, year: events.year, status: events.status, slug: events.slug }).from(events)
      .where(me.isSystemAdmin ? ne(events.status, 'DRAFT') : inArray(events.id, ids.length ? ids : ['00000000-0000-0000-0000-000000000000'])).orderBy(events.year, events.createdAt);
    const rows = (await this.db.execute<{ id: string; applications: number; participants: number; teams: number; games: number; trainingMinutes: number }>(sql`select e.id,
      (select count(*)::int from applications a where a.event_id = e.id and a.status <> 'WITHDRAWN') as applications, (select count(*)::int from memberships m where m.event_id = e.id and m.role = 'PARTICIPANT' and m.revoked_at is null) as participants,
      (select count(*)::int from teams t where t.event_id = e.id) as teams, (select count(*)::int from games g where g.event_id = e.id and g.status = 'PUBLISHED') as games,
      (select coalesce(sum(extract(epoch from t.ends_at - t.starts_at) / 60), 0)::int from trainings t where t.event_id = e.id and t.status <> 'CANCELLED') as "trainingMinutes" from events e`)).rows;
    return Promise.all(list.map(async (e) => {
      const { id: _id, ...numbers } = rows.find((r) => r.id === e.id)!;
      const { incomeKurus, expenseKurus } = await this.org.budget(e.id);
      return { ...e, ...numbers, incomeKurus, expenseKurus };
    }));
  }

  async summaryPdf(event: EventRow, kind: 'maliyet' | 'degerlendirme'): Promise<Buffer> {
    const stamp = `${event.name} · ${trDate(new Date())}`;
    if (kind === 'maliyet') {
      const b = await this.org.budget(event.id);
      const lines = (d: string): [string, string][] => b.lines.filter((l) => l.direction === d).map((l) => [l.category, money(l.kurus)]);
      return renderReport('Etkinlik maliyet raporu', stamp, [
        { heading: 'Gelirler', rows: [...lines('INCOME'), ['Toplam gelir', money(b.incomeKurus)]] }, { heading: 'Giderler', rows: [...lines('EXPENSE'), ['Toplam gider', money(b.expenseKurus)]] },
        { heading: 'Sonuç', rows: [['Bakiye', money(b.balanceKurus)], ['Ayni destek (bakiyeye dahil değil)', money(b.inKindKurus)]] },
      ]);
    }
    const r = await this.jury.monitor(event);
    return renderReport('Jüri değerlendirme raporu', stamp, [
      { heading: 'Kriterler', rows: r.criteria.map((c) => [`${c.name} (${c.minScore}–${c.maxScore})`, `%${c.weight}`]) },
      { heading: 'Sıralama', rows: [...r.games].sort((a, b) => (a.place ?? 99) - (b.place ?? 99)).map((g) => [`${g.place ?? '–'}. ${g.title} · ${g.team}${g.note ? ` (${g.note})` : ''}`, g.score === null ? 'Puan yok' : g.score.toLocaleString('tr-TR')]) },
      { heading: 'Jüri ilerlemesi', rows: r.jury.map((j) => [j.fullName, `${j.done} / ${r.games.length}`]) },
    ]);
  }
}

@Controller('events/:event/reports')
export class ReportsController {
  constructor(@Inject(ReportsService) private readonly service: ReportsService, @Inject(OrgService) private readonly org: OrgService, @Inject(TrainingsService) private readonly trainings: TrainingsService) {}

  @Get('applications') @Can('report.view')
  applications(@Ev() event: EventRow, @Query(zod(Filter)) filter: z.infer<typeof Filter>) { return this.service.applications(event, filter); }

  @Get('operations') @Can('report.view')
  operations(@Ev() event: EventRow) { return this.service.operations(event); }

  @Get('compare') @Can('report.view')
  compare(@Me() me: AuthUser) { return this.service.compare(me); }

  @Get('export/:name') @Can('report.view')
  async export(@Ev() event: EventRow, @Param('name') name: string, @Query(zod(Format)) { format }: z.infer<typeof Format>, @Res() res: Response): Promise<void> {
    if (format === 'pdf') {
      if (name !== 'maliyet' && name !== 'degerlendirme') throw new AppError('NOT_FOUND');
      res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${event.slug}-${name}.pdf"`, 'Cache-Control': 'private, no-store' }).send(await this.service.summaryPdf(event, name));
      return;
    }
    const file = `${event.slug}-${name}`;
    if (name === 'basvuru') {
      const r = await this.service.applications(event, {});
      const rows = [
        ...r.byStatus.map((b) => ({ ...b, label: LABELS.application[b.label as keyof typeof LABELS.application], group: 'Durum' })), ...r.byCategory.map((b) => ({ ...b, label: LABELS.category[b.label as keyof typeof LABELS.category], group: 'Kategori' })),
        ...r.byFaculty.map((b) => ({ ...b, group: 'Fakülte' })), ...r.byDepartment.map((b) => ({ ...b, group: 'Bölüm' })), ...r.byClassYear.map((b) => ({ ...b, group: 'Sınıf' })), ...r.byRepeat.map((b) => ({ ...b, group: 'Tekrar başvuru' })),
      ];
      return sendTable(res, format, file, [{ header: 'Grup', value: (b) => b.group }, { header: 'Değer', width: 36, value: (b) => b.label }, { header: 'Başvuru', value: (b) => b.n }, { header: 'Kabul', value: (b) => b.accepted }], rows);
    }
    if (name === 'devam') {
      const { people } = await this.trainings.report(event);
      const state = { NONE: 'Oturum yok', FAILING: 'Eşiğin altında', WARNING: 'Riskli', OK: 'Yeterli' };
      return sendTable(res, format, file, [
        { header: 'Ad Soyad', width: 28, value: (p) => p.fullName }, { header: 'Oturum', value: (p) => p.total }, { header: 'Katıldı', value: (p) => p.attended }, { header: 'Geç kaldı', value: (p) => p.late },
        { header: 'Mazeretli', value: (p) => p.excused }, { header: 'Mazeretsiz', value: (p) => p.absent }, { header: 'Devam %', value: (p) => p.percent }, { header: 'Durum', value: (p) => state[p.state as keyof typeof state] },
      ], people);
    }
    if (name === 'maliyet') {
      const b = await this.org.budget(event.id);
      return sendTable(res, format, file, [{ header: 'Tür', value: (l) => (l.direction === 'INCOME' ? 'Gelir' : 'Gider') }, { header: 'Kategori', width: 36, value: (l) => l.category }, { header: 'Tutar (TL)', value: (l) => tl(l.kurus) }, { header: 'Kaynak', width: 24, value: (l) => (l.automatic ? 'Otomatik' : 'Elle giriş') }], b.lines);
    }
    throw new AppError('NOT_FOUND');
  }
}

@Module({ imports: [OrgModule, JuryModule, TrainingsModule], controllers: [ReportsController], providers: [ReportsService], exports: [ReportsService] })
export class ReportsModule {}
