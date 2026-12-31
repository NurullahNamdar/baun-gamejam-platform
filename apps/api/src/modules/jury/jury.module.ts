import { AWARD_SOURCE } from '@gj/shared';
import { Body, Controller, Get, HttpCode, Inject, Injectable, Module, Param, Post, Put } from '@nestjs/common';
import { and, asc, count, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { AuthUser, EventRow } from '../../common/context.js';
import { hmac } from '../../common/crypto.js';
import { AppError, found } from '../../common/errors.js';
import { Can, Ev, Ip, Limit, Me, SignedIn, uuid, zod, zText } from '../../common/http.js';
import type { Config } from '../../config.js';
import type { Database, Executor } from '../../db/client.js';
import { awardCategories, awards, events, gameBuilds, games, juryCriteria, juryEvaluations, juryScores, memberships, publicVotes, teams, users } from '../../db/schema/index.js';
import { AuditService } from '../../infra/audit.service.js';
import { CONFIG, DB } from '../../infra/tokens.js';
import { round2, weightsValid } from '../applications/scoring.js';
import { JamModule } from '../jam/jam.module.js';
import { JamService } from '../jam/jam.service.js';
import { TeamsService } from '../teams/teams.service.js';
import { evaluationScore, rankGames } from './ranking.js';

const Criteria = z.strictObject({
  criteria: z.array(z.strictObject({ name: zText(80), minScore: z.number().int().min(0).max(99), maxScore: z.number().int().min(1).max(100), weight: z.number().positive().max(100) })).min(1).max(15),
});
const EvaluationBody = z.strictObject({ scores: z.record(z.uuid(), z.number()), feedback: zText(5000, 0), submit: z.boolean() });
const Categories = z.strictObject({
  categories: z.array(z.strictObject({ id: z.uuid().optional(), name: zText(80), source: z.enum(AWARD_SOURCE), places: z.number().int().min(1).max(10) })).min(1).max(15),
});
const ManualAward = z.strictObject({ gameId: z.uuid(), place: z.number().int().min(1).max(10), note: zText(300, 0).default('') });
const Vote = z.strictObject({ gameId: z.uuid() });

@Injectable()
export class JuryService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(CONFIG) private readonly config: Config,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(TeamsService) private readonly teamsService: TeamsService,
    @Inject(JamService) private readonly jam: JamService,
  ) {}

  static resultsVisible(event: Pick<EventRow, 'settings'>): boolean {
    return Date.parse(event.settings.results.publishAt) <= Date.now();
  }

  async criteria(eventId: string) {
    return this.db.select().from(juryCriteria).where(eq(juryCriteria.eventId, eventId)).orderBy(juryCriteria.sortOrder);
  }

  async replaceCriteria(event: EventRow, body: z.infer<typeof Criteria>): Promise<void> {
    if (!weightsValid(body.criteria.map((c) => c.weight)) || body.criteria.some((c) => c.minScore >= c.maxScore)) throw new AppError('WEIGHTS_INVALID');
    await this.db.transaction(async (tx) => {
      const [used] = await tx.select({ id: juryEvaluations.id }).from(juryEvaluations).where(eq(juryEvaluations.eventId, event.id)).limit(1);
      if (used) throw new AppError('CRITERIA_LOCKED');
      await tx.delete(juryCriteria).where(eq(juryCriteria.eventId, event.id));
      await tx.insert(juryCriteria).values(body.criteria.map((c, sortOrder) => ({ ...c, sortOrder, eventId: event.id })));
      await this.audit.record(tx, { action: 'jury_criteria.changed', entityType: 'event', entityId: event.id, eventId: event.id });
    });
  }

  private async finalGames(ex: Executor, eventId: string) {
    return ex.select({ id: games.id, title: games.title, slug: games.slug, status: games.status, team: teams.name, teamId: games.teamId, coverFileId: games.coverFileId, buildId: gameBuilds.id, html5Path: gameBuilds.html5Path, downloadUrl: gameBuilds.downloadUrl, submittedAt: gameBuilds.createdAt })
      .from(games).innerJoin(teams, eq(teams.id, games.teamId)).innerJoin(gameBuilds, and(eq(gameBuilds.gameId, games.id), eq(gameBuilds.isFinal, true))).where(eq(games.eventId, eventId)).orderBy(asc(games.title));
  }

  private async scoresOf(evaluationIds: string[]) {
    const rows = evaluationIds.length ? await this.db.select().from(juryScores).where(inArray(juryScores.evaluationId, evaluationIds)) : [];
    return (id: string) => new Map(rows.filter((r) => r.evaluationId === id).map((r) => [r.criterionId, r.score]));
  }

  /** Jüri yalnızca kendi değerlendirmesini görür; başkasının puanı hiçbir jüri uç noktasından dönmez. */
  async myEvaluations(event: EventRow, me: AuthUser) {
    const [criteria, list] = [await this.criteria(event.id), await this.finalGames(this.db, event.id)];
    const mine = await this.db.select().from(juryEvaluations).where(and(eq(juryEvaluations.eventId, event.id), eq(juryEvaluations.juryId, me.id)));
    const scores = await this.scoresOf(mine.map((e) => e.id));
    return {
      criteria,
      games: list.map(({ html5Path, ...g }) => {
        const own = mine.find((e) => e.gameId === g.id);
        return { ...g, playUrl: this.jam.playUrl(html5Path), evaluation: own ? { status: own.status, feedback: own.feedback, submittedAt: own.submittedAt, scores: Object.fromEntries(scores(own.id)) } : null };
      }),
    };
  }

  async evaluate(event: EventRow, me: AuthUser, gameId: string, body: z.infer<typeof EvaluationBody>): Promise<void> {
    if (JuryService.resultsVisible(event)) throw new AppError('CONFLICT', { message: 'Sonuçlar açıklandığı için değerlendirme yapılamaz.' });
    const criteria = await this.criteria(event.id);
    const fields: Record<string, string> = {};
    for (const c of criteria) {
      const score = body.scores[c.id];
      if (score === undefined ? body.submit : score < c.minScore || score > c.maxScore) fields[`scores.${c.id}`] = `${c.minScore}–${c.maxScore} arası bir puan verin.`;
    }
    if (Object.keys(body.scores).some((id) => !criteria.some((c) => c.id === id))) fields._ = 'Bilinmeyen kriter.';
    if (Object.keys(fields).length) throw new AppError('VALIDATION', { fields });
    await this.db.transaction(async (tx) => {
      if (!(await this.finalGames(tx, event.id)).some((g) => g.id === gameId)) throw new AppError('NOT_FOUND');
      await tx.insert(juryEvaluations).values({ eventId: event.id, juryId: me.id, gameId }).onConflictDoNothing();
      const [own] = await tx.select().from(juryEvaluations).where(and(eq(juryEvaluations.juryId, me.id), eq(juryEvaluations.gameId, gameId))).for('update');
      if (own!.status === 'SUBMITTED') throw new AppError('REVIEW_LOCKED');
      await tx.delete(juryScores).where(eq(juryScores.evaluationId, own!.id));
      const rows = Object.entries(body.scores).map(([criterionId, score]) => ({ evaluationId: own!.id, criterionId, score }));
      if (rows.length) await tx.insert(juryScores).values(rows);
      await tx.update(juryEvaluations).set({ feedback: body.feedback, ...(body.submit && { status: 'SUBMITTED' as const, submittedAt: new Date() }) }).where(eq(juryEvaluations.id, own!.id));
      if (body.submit) await this.audit.record(tx, { action: 'jury.submitted', entityType: 'game', entityId: gameId, eventId: event.id });
    });
  }

  // ── Organizatör: izleme ve sonuç ────────────────────────────────────────
  private async ranking(ex: Executor, event: EventRow) {
    const [criteria, list] = [await this.criteria(event.id), await this.finalGames(ex, event.id)];
    const submitted = await ex.select().from(juryEvaluations).where(and(eq(juryEvaluations.eventId, event.id), eq(juryEvaluations.status, 'SUBMITTED')));
    const scores = await this.scoresOf(submitted.map((e) => e.id));
    const ranked = rankGames(list, criteria, submitted.map((e) => ({ gameId: e.gameId, scores: scores(e.id) })), event.settings.results.tieBreakers);
    return { criteria, list, submitted, scores, ranked: ranked.filter((r) => submitted.some((e) => e.gameId === r.gameId)) };
  }

  async monitor(event: EventRow) {
    const { criteria, list, submitted, scores, ranked } = await this.ranking(this.db, event);
    const jury = await this.db.select({ id: users.id, fullName: users.fullName }).from(memberships).innerJoin(users, eq(users.id, memberships.userId))
      .where(and(eq(memberships.eventId, event.id), eq(memberships.role, 'JURY'), isNull(memberships.revokedAt))).orderBy(users.fullName);
    const all = await this.db.select({ juryId: juryEvaluations.juryId, gameId: juryEvaluations.gameId, status: juryEvaluations.status }).from(juryEvaluations).where(eq(juryEvaluations.eventId, event.id));
    const votes = await this.db.select({ gameId: publicVotes.gameId, n: count(), suspicious: count(sql`case when ${publicVotes.suspicious} then 1 end`) }).from(publicVotes).where(eq(publicVotes.eventId, event.id)).groupBy(publicVotes.gameId);
    return {
      criteria, publishAt: event.settings.results.publishAt, published: JuryService.resultsVisible(event),
      jury: jury.map((j) => ({ ...j, done: all.filter((e) => e.juryId === j.id && e.status === 'SUBMITTED').length, missing: list.filter((g) => !all.some((e) => e.juryId === j.id && e.gameId === g.id && e.status === 'SUBMITTED')).map((g) => g.title) })),
      games: list.map((g) => {
        const rank = ranked.find((r) => r.gameId === g.id);
        const vote = votes.find((v) => v.gameId === g.id);
        return { id: g.id, title: g.title, team: g.team, place: rank?.place ?? null, score: rank ? round2(rank.score) : null, note: rank?.note ?? '', votes: vote?.n ?? 0, suspiciousVotes: vote?.suspicious ?? 0,
          evaluations: submitted.filter((e) => e.gameId === g.id).map((e) => ({ jury: jury.find((j) => j.id === e.juryId)?.fullName ?? 'Ayrılan jüri', score: round2(evaluationScore(criteria, scores(e.id))), feedback: e.feedback })) };
      }),
      awards: await this.awardList(event.id),
    };
  }

  async awardList(eventId: string) {
    const categories = await this.db.select().from(awardCategories).where(eq(awardCategories.eventId, eventId)).orderBy(awardCategories.sortOrder);
    const rows = categories.length ? await this.db.select({ id: awards.id, categoryId: awards.categoryId, place: awards.place, score: awards.score, note: awards.note, gameId: games.id, title: games.title, slug: games.slug, team: teams.name, coverFileId: games.coverFileId })
      .from(awards).innerJoin(games, eq(games.id, awards.gameId)).innerJoin(teams, eq(teams.id, games.teamId)).where(inArray(awards.categoryId, categories.map((c) => c.id))).orderBy(awards.place) : [];
    return categories.map((c) => ({ ...c, winners: rows.filter((r) => r.categoryId === c.id) }));
  }

  /** Jüri ve oylama kaynaklı ödülleri hesaplayıp yazar. Manuel kategorilere dokunmaz. */
  async compute(event: EventRow): Promise<void> {
    if (JuryService.resultsVisible(event)) throw new AppError('CONFLICT', { message: 'Açıklanmış sonuçlar yeniden hesaplanamaz.' });
    await this.db.transaction(async (tx) => {
      const { ranked } = await this.ranking(tx, event);
      if (ranked.length === 0) throw new AppError('CONFLICT', { message: 'Gönderilmiş jüri değerlendirmesi yok.' });
      const votes = await tx.select({ gameId: publicVotes.gameId, n: count() }).from(publicVotes).where(and(eq(publicVotes.eventId, event.id), eq(publicVotes.suspicious, false))).groupBy(publicVotes.gameId).orderBy(desc(count()), asc(publicVotes.gameId));
      for (const category of await tx.select().from(awardCategories).where(eq(awardCategories.eventId, event.id))) {
        if (category.source === 'MANUAL') continue;
        await tx.delete(awards).where(eq(awards.categoryId, category.id));
        const winners = category.source === 'JURY' ? ranked.map((r) => ({ gameId: r.gameId, score: round2(r.score), note: r.note })) : votes.map((v) => ({ gameId: v.gameId, score: v.n, note: '' }));
        const rows = winners.slice(0, category.places).map((w, i) => ({ ...w, categoryId: category.id, place: i + 1 }));
        if (rows.length) await tx.insert(awards).values(rows);
      }
      await this.audit.record(tx, { action: 'results.computed', entityType: 'event', entityId: event.id, eventId: event.id });
    });
  }

  async replaceCategories(event: EventRow, body: z.infer<typeof Categories>): Promise<void> {
    await this.db.transaction(async (tx) => {
      const existing = await tx.select().from(awardCategories).where(eq(awardCategories.eventId, event.id));
      const removed = existing.filter((e) => !body.categories.some((c) => c.id === e.id)).map((e) => e.id);
      if (removed.length) await tx.delete(awardCategories).where(inArray(awardCategories.id, removed));
      for (const [sortOrder, { id, ...c }] of body.categories.entries()) {
        if (id) found((await tx.update(awardCategories).set({ ...c, sortOrder }).where(and(eq(awardCategories.id, id), eq(awardCategories.eventId, event.id))).returning())[0]);
        else await tx.insert(awardCategories).values({ ...c, sortOrder, eventId: event.id });
      }
    });
  }

  async setManualAward(event: EventRow, categoryId: string, body: z.infer<typeof ManualAward>): Promise<void> {
    await this.db.transaction(async (tx) => {
      const category = found((await tx.select().from(awardCategories).where(and(eq(awardCategories.id, categoryId), eq(awardCategories.eventId, event.id), eq(awardCategories.source, 'MANUAL'))))[0]);
      if (body.place > category.places) throw new AppError('VALIDATION', { fields: { place: `Bu kategoride ${category.places} derece var.` } });
      found((await tx.select().from(games).where(and(eq(games.id, body.gameId), eq(games.eventId, event.id))))[0]);
      await tx.delete(awards).where(and(eq(awards.categoryId, categoryId), eq(awards.place, body.place)));
      await tx.insert(awards).values({ ...body, categoryId });
      await this.audit.record(tx, { action: 'award.assigned', entityType: 'award_category', entityId: categoryId, eventId: event.id, detail: { gameId: body.gameId, place: body.place } });
    });
  }

  /** Yazılı geri bildirim, sonuçlar açıklandıktan sonra yalnızca o oyunun takımına görünür. */
  async feedbackForTeam(event: EventRow, me: AuthUser) {
    if (!JuryService.resultsVisible(event)) throw new AppError('RESULTS_HIDDEN');
    const team = await this.teamsService.requireTeam(event, me);
    const { ranked } = await this.ranking(this.db, event);
    const [game] = await this.db.select().from(games).where(eq(games.teamId, team.id));
    if (!game) return { place: null, score: null, feedback: [] };
    const rows = await this.db.select({ feedback: juryEvaluations.feedback }).from(juryEvaluations).where(and(eq(juryEvaluations.gameId, game.id), eq(juryEvaluations.status, 'SUBMITTED')));
    const rank = ranked.find((r) => r.gameId === game.id);
    return { place: rank?.place ?? null, score: rank ? round2(rank.score) : null, feedback: rows.map((r) => r.feedback).filter(Boolean) };
  }

  // ── Halkın favorisi ─────────────────────────────────────────────────────
  async voteState(slug: string, me: AuthUser | undefined) {
    const event = found((await this.db.select().from(events).where(eq(events.slug, slug)))[0]);
    const { enabled, opensAt, closesAt } = event.settings.voting;
    const now = Date.now();
    const [mine] = me ? await this.db.select({ gameId: publicVotes.gameId }).from(publicVotes).where(and(eq(publicVotes.eventId, event.id), eq(publicVotes.voterId, me.id))) : [];
    return { isOpen: enabled && event.status === 'PUBLISHED' && Date.parse(opensAt) <= now && Date.parse(closesAt) >= now, opensAt, closesAt, votedFor: mine?.gameId ?? null };
  }

  /** Kişi başına tek oy veritabanı kısıtıyla korunur; aynı ağdan çok sayıda oy şüpheli işaretlenir ve sonuca katılmaz (AT-24). */
  async vote(slug: string, me: AuthUser, gameId: string, ip: string): Promise<void> {
    if (!me.emailVerified) throw new AppError('FORBIDDEN', { message: 'Oy vermek için e-postanızı doğrulayın.' });
    const state = await this.voteState(slug, me);
    if (!state.isOpen) throw new AppError('VOTING_CLOSED');
    if (state.votedFor) throw new AppError('ALREADY_VOTED');
    const [row] = await this.db.select({ game: games }).from(games).innerJoin(events, eq(events.id, games.eventId)).where(and(eq(games.id, gameId), eq(events.slug, slug), eq(games.status, 'PUBLISHED')));
    const { game } = found(row);
    if ((await this.teamsService.activeTeam(this.db, game.eventId, me.id))?.id === game.teamId) throw new AppError('OWN_TEAM_VOTE');
    const ipHash = hmac(this.config.APP_SECRET, `vote:${ip}`);
    await this.db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`vote:${game.eventId}:${ipHash}`}))`);
      const [same] = await tx.select({ n: count() }).from(publicVotes).where(and(eq(publicVotes.eventId, game.eventId), eq(publicVotes.ipHash, ipHash)));
      await tx.insert(publicVotes).values({ eventId: game.eventId, gameId, voterId: me.id, ipHash, suspicious: same!.n >= 20 });
    });
  }
}

@Controller('events/:event')
export class JuryController {
  constructor(@Inject(JuryService) private readonly service: JuryService) {}

  @Get('jury/criteria') @Can('jury.manage')
  criteria(@Ev() event: EventRow) { return this.service.criteria(event.id); }

  @Put('jury/criteria') @Can('jury.manage') @HttpCode(204)
  setCriteria(@Ev() event: EventRow, @Body(zod(Criteria)) body: z.infer<typeof Criteria>) { return this.service.replaceCriteria(event, body); }

  @Get('jury/mine') @Can('jury.evaluate')
  mine(@Ev() event: EventRow, @Me() me: AuthUser) { return this.service.myEvaluations(event, me); }

  @Put('jury/mine/:gameId') @Can('jury.evaluate') @HttpCode(204)
  evaluate(@Ev() event: EventRow, @Me() me: AuthUser, @Param('gameId', uuid) gameId: string, @Body(zod(EvaluationBody)) body: z.infer<typeof EvaluationBody>) { return this.service.evaluate(event, me, gameId, body); }

  @Get('results') @Can('jury.monitor')
  monitor(@Ev() event: EventRow) { return this.service.monitor(event); }

  @Post('results/compute') @Can('results.manage') @HttpCode(204)
  compute(@Ev() event: EventRow) { return this.service.compute(event); }

  @Put('award-categories') @Can('results.manage') @HttpCode(204)
  categories(@Ev() event: EventRow, @Body(zod(Categories)) body: z.infer<typeof Categories>) { return this.service.replaceCategories(event, body); }

  @Put('award-categories/:id/manual') @Can('results.manage') @HttpCode(204)
  manual(@Ev() event: EventRow, @Param('id', uuid) id: string, @Body(zod(ManualAward)) body: z.infer<typeof ManualAward>) { return this.service.setManualAward(event, id, body); }

  @Get('team/feedback') @Can('team.workspace')
  feedback(@Ev() event: EventRow, @Me() me: AuthUser) { return this.service.feedbackForTeam(event, me); }
}

@Controller('votes')
export class VotesController {
  constructor(@Inject(JuryService) private readonly service: JuryService) {}

  @Get(':slug') @SignedIn()
  state(@Param('slug') slug: string, @Me() me: AuthUser) { return this.service.voteState(slug, me); }

  @Post(':slug') @SignedIn() @Limit(10, 60) @HttpCode(204)
  vote(@Param('slug') slug: string, @Me() me: AuthUser, @Ip() ip: string, @Body(zod(Vote)) body: z.infer<typeof Vote>) { return this.service.vote(slug, me, body.gameId, ip); }
}

@Module({ imports: [JamModule], controllers: [JuryController, VotesController], providers: [JuryService], exports: [JuryService, JamModule] })
export class JuryModule {}
