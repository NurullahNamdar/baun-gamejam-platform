import { Controller, Get, Header, Inject, Injectable, Module, Param, Query } from '@nestjs/common';
import { and, asc, count, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { EventRow } from '../../common/context.js';
import { found } from '../../common/errors.js';
import { Can, Ev, Public, zod } from '../../common/http.js';
import { TtlCache } from '../../common/ttl-cache.js';
import type { Config } from '../../config.js';
import type { Database } from '../../db/client.js';
import { eventPhases, events, eventThemes, faqItems, gameBuilds, games, memberships, quotas, sponsors, teamMembers, teams, trainings, trainingStaff, users } from '../../db/schema/index.js';
import { CONFIG, DB } from '../../infra/tokens.js';
import { JamService } from '../jam/jam.service.js';
import { JuryModule, JuryService } from '../jury/jury.module.js';

const ArchiveQuery = z.object({ year: z.coerce.number().int().optional(), q: z.string().trim().max(80).default('') });

/** Genel arşivde soyadı yayımlanmaz: "Elif Aydın" → "Elif A." */
const shortName = (name: string) => name.split(/\s+/).map((p, i, all) => (i === all.length - 1 && i > 0 ? `${p[0]}.` : p)).join(' ');

/**
 * Oturum açmadan görülebilen her şey buradan çıkar. Alanlar tek tek seçilir; tablo satırı olduğu gibi dönmez.
 * E-posta, telefon, öğrenci numarası, transkript, puan ayrıntısı ve ücret hiçbir yanıtta yer almaz.
 */
@Injectable()
export class ShowcaseService {
  private readonly cache: TtlCache;

  constructor(
    @Inject(DB) private readonly db: Database, @Inject(CONFIG) config: Config,
    @Inject(JamService) private readonly jam: JamService, @Inject(JuryService) private readonly jury: JuryService,
  ) {
    this.cache = new TtlCache(config.PUBLIC_CACHE_SECONDS * 1000);
  }

  private visible = inArray(events.status, ['PUBLISHED', 'ARCHIVED']);

  /** Ana sayfa: yayındaki etkinliklerden başvurusu açık olan, yoksa en yakını öne çıkar. */
  home() {
    return this.cache.get('home', async () => {
      const list = await this.cards(eq(events.status, 'PUBLISHED'));
      const now = Date.now();
      const phaseOf = (e: (typeof list)[number]) => e.phases.find((p) => p.startsAt.getTime() <= now && p.endsAt.getTime() >= now)?.type;
      const featured = list.find((e) => phaseOf(e) === 'APPLICATION') ?? list[0];
      const [totals] = (await this.db.execute<{ events: number; games: number; participants: number }>(sql`select (select count(*)::int from events where status = 'ARCHIVED') as events,
        (select count(*)::int from games g join events e on e.id = g.event_id where g.status = 'PUBLISHED' and e.status <> 'DRAFT') as games, (select count(distinct m.user_id)::int from memberships m join events e on e.id = m.event_id where m.role = 'PARTICIPANT' and e.status <> 'DRAFT' and m.revoked_at is null) as participants`)).rows;
      return { featured: featured ? await this.page(featured.slug) : null, others: list.filter((e) => e.slug !== featured?.slug), archive: await this.cards(eq(events.status, 'ARCHIVED')), games: await this.gameCards(undefined, 6), totals: totals! };
    });
  }

  private async cards(where: ReturnType<typeof eq> | ReturnType<typeof and>) {
    const rows = await this.db.select({ id: events.id, slug: events.slug, name: events.name, year: events.year, status: events.status, summary: events.summary, tokens: eventThemes.tokens, layout: eventThemes.layout, coverFileId: eventThemes.coverFileId })
      .from(events).innerJoin(eventThemes, and(eq(eventThemes.eventId, events.id), inArray(eventThemes.status, ['PUBLISHED', 'FROZEN']))).where(where).orderBy(desc(events.year), desc(events.createdAt));
    if (!rows.length) return [];
    const ids = rows.map((r) => r.id);
    const phases = await this.db.select().from(eventPhases).where(inArray(eventPhases.eventId, ids)).orderBy(eventPhases.startsAt);
    const stats = (await this.db.execute<{ id: string; participants: number; teams: number; games: number; jamTheme: string | null }>(sql`select e.id, (select count(*)::int from memberships m where m.event_id = e.id and m.role = 'PARTICIPANT' and m.revoked_at is null) as participants,
      (select count(*)::int from teams t where t.event_id = e.id) as teams, (select count(*)::int from games g where g.event_id = e.id and g.status = 'PUBLISHED') as games, (select title from jam_themes j where j.event_id = e.id and j.reveal_at <= now()) as "jamTheme" from events e where e.id in ${ids}`)).rows;
    return rows.map(({ id, ...r }) => { const { id: _id, ...stat } = stats.find((s) => s.id === id)!; return { ...r, ...stat, phases: phases.filter((p) => p.eventId === id).map(({ type, startsAt, endsAt }) => ({ type, startsAt, endsAt })) }; });
  }

  async archive(query: z.infer<typeof ArchiveQuery>) {
    const term = `%${query.q.replace(/[%_\\]/g, '\\$&')}%`;
    const items = await this.cards(and(this.visible, query.year ? eq(events.year, query.year) : undefined, query.q ? or(
      sql`${events.name} ilike ${term}`, sql`exists (select 1 from games g where g.event_id = ${events}.id and g.status = 'PUBLISHED' and g.title ilike ${term})`, sql`exists (select 1 from jam_themes j where j.event_id = ${events}.id and j.reveal_at <= now() and j.title ilike ${term})`,
    ) : undefined)!);
    const years = await this.db.selectDistinct({ year: events.year }).from(events).where(this.visible).orderBy(desc(events.year));
    return { items, years: years.map((y) => y.year) };
  }

  page(slug: string) {
    return this.cache.get(`page:${slug}`, async () => {
      const event = found((await this.db.select().from(events).where(and(eq(events.slug, slug), this.visible)))[0]);
      return this.build(event, ['PUBLISHED', 'FROZEN']);
    });
  }

  /** Organizatör ön izlemesi: taslak tema ve yayınlanmamış etkinlik yalnızca yetkili uç noktadan görülür. */
  preview(event: EventRow) {
    return this.build(event, ['DRAFT', 'PUBLISHED', 'FROZEN']);
  }

  private async build(event: EventRow, themeStatuses: ('DRAFT' | 'PUBLISHED' | 'FROZEN')[]) {
    const id = event.id;
    const [theme] = await this.db.select().from(eventThemes).where(and(eq(eventThemes.eventId, id), inArray(eventThemes.status, themeStatuses))).orderBy(sql`${eventThemes.status} <> 'DRAFT'`).limit(1);
    const showResults = JuryService.resultsVisible(event);
    const [phases, quotaRows, faq, sponsorRows, program, staff, people, gameList, teamRows, jamTheme, deadline, awards, stats] = await Promise.all([
      this.db.select({ type: eventPhases.type, startsAt: eventPhases.startsAt, endsAt: eventPhases.endsAt }).from(eventPhases).where(eq(eventPhases.eventId, id)).orderBy(eventPhases.startsAt),
      this.db.select({ category: quotas.category, capacity: quotas.capacity }).from(quotas).where(eq(quotas.eventId, id)).orderBy(quotas.category),
      this.db.select({ question: faqItems.question, answerMd: faqItems.answerMd }).from(faqItems).where(eq(faqItems.eventId, id)).orderBy(faqItems.sortOrder),
      this.db.select({ name: sponsors.name, url: sponsors.url, tier: sponsors.tier, logoFileId: sponsors.logoFileId }).from(sponsors).where(eq(sponsors.eventId, id)).orderBy(sponsors.sortOrder, sponsors.name),
      this.db.select({ id: trainings.id, title: trainings.title, descriptionMd: trainings.descriptionMd, startsAt: trainings.startsAt, endsAt: trainings.endsAt, location: trainings.location, status: trainings.status }).from(trainings).where(and(eq(trainings.eventId, id), sql`${trainings.status} <> 'CANCELLED'`)).orderBy(asc(trainings.startsAt)),
      this.db.select({ trainingId: trainingStaff.trainingId, name: users.fullName }).from(trainingStaff).innerJoin(trainings, eq(trainings.id, trainingStaff.trainingId)).innerJoin(users, eq(users.id, trainingStaff.userId))
        .innerJoin(memberships, and(eq(memberships.userId, users.id), eq(memberships.eventId, id), eq(memberships.showOnSite, true), isNull(memberships.revokedAt), sql`${memberships.role}::text = ${trainingStaff.role}::text`)).where(eq(trainings.eventId, id)),
      this.db.select({ name: users.fullName, role: memberships.role, title: memberships.publicTitle, bio: memberships.publicBio }).from(memberships).innerJoin(users, eq(users.id, memberships.userId))
        .where(and(eq(memberships.eventId, id), eq(memberships.showOnSite, true), isNull(memberships.revokedAt), sql`${memberships.role} <> 'PARTICIPANT'`)).orderBy(memberships.role, users.fullName),
      this.gameCards(id), this.teamCards(id), this.jam.revealedTheme(id), this.jam.deadline(this.db, event, null), showResults ? this.jury.awardList(id) : [],
      this.db.execute<{ applications: number; participants: number; trainingHours: number; photos: number }>(sql`select (select count(*)::int from applications a where a.event_id = ${id} and a.status <> 'WITHDRAWN') as applications, (select count(*)::int from memberships m where m.event_id = ${id} and m.role = 'PARTICIPANT' and m.revoked_at is null) as participants,
        (select round(coalesce(sum(extract(epoch from ends_at - starts_at) / 3600), 0))::int from trainings where event_id = ${id} and status <> 'CANCELLED') as "trainingHours", (select count(*)::int from media_items i where i.event_id = ${id} and i.visibility = 'PUBLIC' and i.moderation = 'VISIBLE') as photos`),
    ]);
    const { settings } = event;
    return {
      event: { slug: event.slug, name: event.name, year: event.year, status: event.status, summary: event.summary, descriptionMd: event.descriptionMd, rulesMd: event.rulesMd, location: event.location, contactEmail: event.contactEmail },
      theme: { tokens: theme!.tokens, layout: theme!.layout, logoFileId: theme!.logoFileId, coverFileId: theme!.coverFileId, version: theme!.version }, phases, quotas: quotaRows, faq, sponsors: sponsorRows,
      program: program.map((t) => ({ ...t, staff: staff.filter((s) => s.trainingId === t.id).map((s) => s.name) })), people,
      jam: { revealAt: jamTheme?.revealAt ?? null, title: jamTheme?.title ?? null, descriptionMd: jamTheme?.descriptionMd ?? null, deadline }, teams: teamRows, games: gameList,
      results: { publishAt: settings.results.publishAt, published: showResults, awards: awards.map(({ name, source, winners }) => ({ name, source, winners: winners.map(({ place, title, slug, team, coverFileId }) => ({ place, title, slug, team, coverFileId })) })) },
      eligibility: { classYears: settings.selection.priorityClassYears, emailDomains: settings.application.allowedEmailDomains, teamComposition: settings.teams.composition, attendancePercent: settings.attendance.requiredPercent },
      stats: { ...stats.rows[0]!, teams: teamRows.length, games: gameList.length },
    };
  }

  private async gameCards(eventId?: string, limit = 200) {
    const rows = await this.db.select({ id: games.id, slug: games.slug, title: games.title, genre: games.genre, engine: games.engine, coverFileId: games.coverFileId, team: teams.name, event: events.name, eventSlug: events.slug, year: events.year, html5Path: gameBuilds.html5Path })
      .from(games).innerJoin(teams, eq(teams.id, games.teamId)).innerJoin(events, eq(events.id, games.eventId)).leftJoin(gameBuilds, and(eq(gameBuilds.gameId, games.id), eq(gameBuilds.isFinal, true)))
      .where(and(eq(games.status, 'PUBLISHED'), this.visible, eventId ? eq(games.eventId, eventId) : undefined)).orderBy(desc(events.year), sql`${gameBuilds.html5Path} is null`, asc(games.title)).limit(limit);
    return rows.map(({ html5Path, ...r }) => ({ ...r, playable: Boolean(html5Path) }));
  }

  private async teamCards(eventId: string) {
    const rows = await this.db.select({ teamId: teams.id, name: teams.name, bio: teams.bio, logoFileId: teams.logoFileId, member: users.fullName, role: teamMembers.role }).from(teams)
      .leftJoin(teamMembers, and(eq(teamMembers.teamId, teams.id), isNull(teamMembers.leftAt))).leftJoin(users, eq(users.id, teamMembers.userId)).where(eq(teams.eventId, eventId)).orderBy(sql`length(${teams.name})`, teams.name, desc(teamMembers.role));
    return [...new Map(rows.map((r) => [r.teamId, r])).values()].map((t) => ({ name: t.name, bio: t.bio, logoFileId: t.logoFileId, members: rows.filter((r) => r.teamId === t.teamId && r.member).map((r) => ({ name: shortName(r.member!), role: r.role })) }));
  }

  game(slug: string) {
    return this.cache.get(`game:${slug}`, async () => {
      const [row] = await this.db.select({ game: games, team: teams, event: events }).from(games).innerJoin(teams, eq(teams.id, games.teamId)).innerJoin(events, eq(events.id, games.eventId)).where(and(eq(games.slug, slug), eq(games.status, 'PUBLISHED'), this.visible));
      const { game, team, event } = found(row);
      const [theme] = await this.db.select({ tokens: eventThemes.tokens }).from(eventThemes).where(and(eq(eventThemes.eventId, event.id), inArray(eventThemes.status, ['PUBLISHED', 'FROZEN'])));
      const [build] = await this.db.select().from(gameBuilds).where(and(eq(gameBuilds.gameId, game.id), eq(gameBuilds.isFinal, true)));
      const versions = await this.db.select({ n: count() }).from(gameBuilds).where(eq(gameBuilds.gameId, game.id));
      const members = await this.db.select({ userId: users.id, name: users.fullName, role: teamMembers.role }).from(teamMembers).innerJoin(users, eq(users.id, teamMembers.userId)).where(and(eq(teamMembers.teamId, team.id), isNull(teamMembers.leftAt))).orderBy(desc(teamMembers.role));
      const awards = JuryService.resultsVisible(event) ? (await this.jury.awardList(event.id)).flatMap((c) => c.winners.filter((w) => w.gameId === game.id).map((w) => ({ name: c.name, place: w.place, places: c.places }))) : [];
      return {
        id: game.id, slug: game.slug, title: game.title, descriptionMd: game.descriptionMd, genre: game.genre, engine: game.engine, technologies: game.technologies, howToPlay: game.howToPlay, videoUrl: game.videoUrl, githubUrl: game.githubUrl, coverFileId: game.coverFileId, screenshotIds: game.screenshotIds,
        team: { name: team.name, bio: team.bio, members: members.map((m) => ({ name: shortName(m.name), role: m.role, credit: game.credits.find((c) => c.userId === m.userId)?.role ?? null })) },
        event: { slug: event.slug, name: event.name, year: event.year, status: event.status }, tokens: theme!.tokens, awards, versions: versions[0]!.n,
        build: build ? { id: build.id, versionNo: build.versionNo, playUrl: this.jam.playUrl(build.html5Path), hasDownload: Boolean(build.fileId), downloadUrl: build.downloadUrl } : null,
      };
    });
  }
}

const PUBLIC_CACHE = 'public, max-age=15, stale-while-revalidate=60';

@Controller()
export class ShowcaseController {
  constructor(@Inject(ShowcaseService) private readonly service: ShowcaseService) {}

  @Get('public/home') @Public() @Header('Cache-Control', PUBLIC_CACHE)
  home() { return this.service.home(); }
  @Get('public/archive') @Public() @Header('Cache-Control', PUBLIC_CACHE)
  archive(@Query(zod(ArchiveQuery)) query: z.infer<typeof ArchiveQuery>) { return this.service.archive(query); }
  @Get('public/events/:slug') @Public() @Header('Cache-Control', PUBLIC_CACHE)
  page(@Param('slug') slug: string) { return this.service.page(slug); }
  @Get('public/games/:slug') @Public() @Header('Cache-Control', PUBLIC_CACHE)
  game(@Param('slug') slug: string) { return this.service.game(slug); }
  @Get('events/:event/preview') @Can('theme.manage')
  preview(@Ev() event: EventRow) { return this.service.preview(event); }
}

@Module({ imports: [JuryModule], controllers: [ShowcaseController], providers: [ShowcaseService] })
export class ShowcaseModule {}
