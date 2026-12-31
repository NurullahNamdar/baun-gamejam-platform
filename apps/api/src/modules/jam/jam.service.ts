import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, count, desc, eq, inArray, isNull, max, or, sql } from 'drizzle-orm';
import type { AuthUser, EventRow } from '../../common/context.js';
import { AppError, found } from '../../common/errors.js';
import type { Config } from '../../config.js';
import type { Database, Executor } from '../../db/client.js';
import {
  devlogs, events, files, gameBuilds, games, jamExtensions, jamThemes, teamMembers, teams, teamTasks, ticketMessages, tickets, users,
} from '../../db/schema/index.js';
import { AuditService } from '../../infra/audit.service.js';
import { FilesService } from '../../infra/files.service.js';
import { NotifyService } from '../../infra/notify.service.js';
import { CONFIG, DB } from '../../infra/tokens.js';
import { TeamsService } from '../teams/teams.service.js';
import { unpackHtml5 } from './game-hosting.js';
import type { BuildInput, GameInput } from './jam.dto.js';

const slugify = (text: string) => text.toLocaleLowerCase('tr').replace(/ı/g, 'i').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'oyun';

@Injectable()
export class JamService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(CONFIG) private readonly config: Config,
    @Inject(TeamsService) private readonly teamsService: TeamsService,
    @Inject(FilesService) private readonly files: FilesService,
    @Inject(NotifyService) private readonly notify: NotifyService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  // ── Yarışma teması ──────────────────────────────────────────────────────
  /** Zaman kontrolü sorgunun içindedir: açıklanma zamanı gelmeden başlık veritabanından hiç okunmaz (AT-11). */
  async revealedTheme(eventId: string) {
    const [row] = (await this.db.execute<{ revealAt: string; revealed: boolean; title: string | null; descriptionMd: string | null }>(sql`
      select reveal_at as "revealAt", reveal_at <= now() as revealed,
        case when reveal_at <= now() then title end as title, case when reveal_at <= now() then description_md end as "descriptionMd"
      from jam_themes where event_id = ${eventId}`)).rows;
    return row ?? null;
  }

  async themeForOrganizer(event: EventRow) {
    return (await this.db.select().from(jamThemes).where(eq(jamThemes.eventId, event.id)))[0] ?? null;
  }

  async setTheme(event: EventRow, body: { title: string; descriptionMd: string; revealAt: Date }): Promise<void> {
    await this.db.transaction(async (tx) => {
      const current = await this.revealedTheme(event.id);
      if (current?.revealed) throw new AppError('CONFLICT', { message: 'Açıklanmış tema değiştirilemez.' });
      await tx.insert(jamThemes).values({ eventId: event.id, ...body }).onConflictDoUpdate({ target: jamThemes.eventId, set: body });
      await this.audit.record(tx, { action: 'jam.theme_set', entityType: 'event', entityId: event.id, eventId: event.id, detail: { revealAt: body.revealAt.toISOString() } });
    });
  }

  // ── Süre ────────────────────────────────────────────────────────────────
  /** Ayardaki son tarih ile (herkese ya da takıma verilen) uzatmaların en geç olanı. */
  async deadline(ex: Executor, event: Pick<EventRow, 'id' | 'settings'>, teamId: string | null): Promise<Date> {
    const [row] = await ex.select({ latest: max(jamExtensions.newDeadline) }).from(jamExtensions)
      .where(and(eq(jamExtensions.eventId, event.id), teamId ? or(isNull(jamExtensions.teamId), eq(jamExtensions.teamId, teamId)) : isNull(jamExtensions.teamId)));
    const base = new Date(event.settings.jam.submissionDeadline);
    return row?.latest && row.latest > base ? row.latest : base;
  }

  private async assertBeforeDeadline(ex: Executor, event: EventRow, teamId: string): Promise<void> {
    const limit = await this.deadline(ex, event, teamId);
    const [open] = (await ex.execute(sql`select 1 where now() <= ${limit.toISOString()}::timestamptz`)).rows;
    if (!open) throw new AppError('DEADLINE_PASSED', { message: 'Teslim süresi doldu.' });
  }

  async extend(event: EventRow, me: AuthUser, body: { teamId: string | null; newDeadline: Date; reason: string }): Promise<void> {
    await this.db.transaction(async (tx) => {
      if (body.teamId) found((await tx.select().from(teams).where(and(eq(teams.id, body.teamId), eq(teams.eventId, event.id))))[0]);
      if (body.newDeadline <= await this.deadline(tx, event, body.teamId)) throw new AppError('VALIDATION', { fields: { newDeadline: 'Yeni tarih mevcut son tarihten sonra olmalı.' } });
      await tx.insert(jamExtensions).values({ ...body, eventId: event.id, grantedBy: me.id });
      const members = await tx.select({ userId: teamMembers.userId }).from(teamMembers).where(and(eq(teamMembers.eventId, event.id), isNull(teamMembers.leftAt), body.teamId ? eq(teamMembers.teamId, body.teamId) : undefined));
      await this.notify.users(tx, members.map((m) => m.userId), { title: `${event.name}: teslim süresi uzatıldı`, body: body.reason, link: `/panel/${event.slug}/takimim` });
      await this.audit.record(tx, { action: 'jam.extended', entityType: 'team', entityId: body.teamId ?? undefined, eventId: event.id, detail: { newDeadline: body.newDeadline.toISOString(), reason: body.reason } });
    });
  }

  // ── Takım çalışma alanı ─────────────────────────────────────────────────
  async workspace(event: EventRow, me: AuthUser) {
    const team = await this.teamsService.activeTeam(this.db, event.id, me.id);
    if (!team) return { team: null };
    const [members, creative, tasks, logs, support, game, theme, deadline] = await Promise.all([
      this.teamsService.membersOf([team.id]), this.teamsService.teamCreative(event, team.id),
      this.db.select().from(teamTasks).where(eq(teamTasks.teamId, team.id)).orderBy(teamTasks.createdAt),
      this.db.select({ id: devlogs.id, title: devlogs.title, bodyMd: devlogs.bodyMd, createdAt: devlogs.createdAt, author: users.fullName }).from(devlogs).innerJoin(users, eq(users.id, devlogs.authorId)).where(eq(devlogs.teamId, team.id)).orderBy(desc(devlogs.createdAt)),
      this.ticketList(eq(tickets.teamId, team.id)), this.gameOfTeam(team.id), this.revealedTheme(event.id), this.deadline(this.db, event, team.id),
    ]);
    return { team, members, creative, tasks, devlogs: logs, tickets: support, game, theme, deadline, now: new Date() };
  }

  async addTask(event: EventRow, me: AuthUser, body: { title: string; assigneeId: string | null }): Promise<void> {
    const team = await this.teamsService.requireTeam(event, me);
    await this.assertTeammate(team.id, body.assigneeId);
    await this.db.insert(teamTasks).values({ ...body, teamId: team.id });
  }

  private async assertTeammate(teamId: string, userId: string | null): Promise<void> {
    if (userId && !(await this.teamsService.membersOf([teamId])).some((m) => m.userId === userId)) throw new AppError('VALIDATION', { fields: { assigneeId: 'Takım üyesi seçin.' } });
  }

  async updateTask(event: EventRow, me: AuthUser, id: string, body: { status?: 'TODO' | 'DOING' | 'DONE'; assigneeId?: string | null }): Promise<void> {
    const team = await this.teamsService.requireTeam(event, me);
    if (body.assigneeId) await this.assertTeammate(team.id, body.assigneeId);
    found((await this.db.update(teamTasks).set(body).where(and(eq(teamTasks.id, id), eq(teamTasks.teamId, team.id))).returning())[0]);
  }

  async deleteTask(event: EventRow, me: AuthUser, id: string): Promise<void> {
    const team = await this.teamsService.requireTeam(event, me);
    found((await this.db.delete(teamTasks).where(and(eq(teamTasks.id, id), eq(teamTasks.teamId, team.id))).returning())[0]);
  }

  async addDevlog(event: EventRow, me: AuthUser, body: { title: string; bodyMd: string }): Promise<void> {
    const team = await this.teamsService.requireTeam(event, me);
    await this.db.insert(devlogs).values({ ...body, teamId: team.id, authorId: me.id });
  }

  // ── Destek talepleri ────────────────────────────────────────────────────
  private async ticketList(where: ReturnType<typeof eq>) {
    const rows = await this.db.select({ id: tickets.id, subject: tickets.subject, status: tickets.status, createdAt: tickets.createdAt, team: teams.name, openedBy: users.fullName, assigneeId: tickets.assigneeId })
      .from(tickets).innerJoin(teams, eq(teams.id, tickets.teamId)).innerJoin(users, eq(users.id, tickets.openedBy)).where(where).orderBy(sql`${tickets.status} = 'RESOLVED'`, desc(tickets.createdAt));
    const messages = rows.length ? await this.db.select({ ticketId: ticketMessages.ticketId, body: ticketMessages.body, createdAt: ticketMessages.createdAt, author: users.fullName }).from(ticketMessages)
      .innerJoin(users, eq(users.id, ticketMessages.authorId)).where(inArray(ticketMessages.ticketId, rows.map((r) => r.id))).orderBy(asc(ticketMessages.createdAt)) : [];
    return rows.map((r) => ({ ...r, messages: messages.filter((m) => m.ticketId === r.id) }));
  }

  async openTicket(event: EventRow, me: AuthUser, body: { subject: string; body: string }): Promise<void> {
    const team = await this.teamsService.requireTeam(event, me);
    await this.db.transaction(async (tx) => {
      const [ticket] = await tx.insert(tickets).values({ teamId: team.id, openedBy: me.id, subject: body.subject }).returning();
      await tx.insert(ticketMessages).values({ ticketId: ticket!.id, authorId: me.id, body: body.body });
      await this.notify.roles(tx, event.id, ['INSTRUCTOR', 'ASSISTANT'], { title: `${team.name} destek istiyor`, body: body.subject, link: `/panel/${event.slug}/destek` });
    });
  }

  async allTickets(event: EventRow) {
    return this.ticketList(eq(teams.eventId, event.id));
  }

  /** Talebi açan takımın üyesi ya da o etkinliğin eğitmen/organizatörü yazabilir. */
  async replyTicket(event: EventRow, me: AuthUser, id: string, body: { body: string; status?: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' }): Promise<void> {
    const [row] = await this.db.select({ ticket: tickets }).from(tickets).innerJoin(teams, eq(teams.id, tickets.teamId)).where(and(eq(tickets.id, id), eq(teams.eventId, event.id)));
    const { ticket } = found(row);
    const isStaff = me.can(event.id, 'support.handle');
    if (!isStaff && (await this.teamsService.activeTeam(this.db, event.id, me.id))?.id !== ticket.teamId) throw new AppError('NOT_FOUND');
    await this.db.transaction(async (tx) => {
      await tx.insert(ticketMessages).values({ ticketId: id, authorId: me.id, body: body.body });
      await tx.update(tickets).set({ status: body.status ?? (isStaff ? 'IN_PROGRESS' : 'OPEN'), ...(isStaff && { assigneeId: me.id }) }).where(eq(tickets.id, id));
      if (isStaff) await this.notify.users(tx, [ticket.openedBy], { title: 'Destek talebiniz yanıtlandı', body: ticket.subject, link: `/panel/${event.slug}/takimim` });
    });
  }

  // ── Oyun ────────────────────────────────────────────────────────────────
  private async gameOfTeam(teamId: string) {
    const [game] = await this.db.select().from(games).where(eq(games.teamId, teamId));
    return game ? { ...game, builds: await this.builds(game.id) } : null;
  }

  async builds(gameId: string) {
    return this.db.select({
      id: gameBuilds.id, versionNo: gameBuilds.versionNo, notes: gameBuilds.notes, html5Path: gameBuilds.html5Path, downloadUrl: gameBuilds.downloadUrl, createdAt: gameBuilds.createdAt, isFinal: gameBuilds.isFinal,
      finalizedAt: gameBuilds.finalizedAt, createdBy: users.fullName, fileName: files.originalName, sizeBytes: files.sizeBytes,
    }).from(gameBuilds).leftJoin(users, eq(users.id, gameBuilds.createdBy)).leftJoin(files, eq(files.id, gameBuilds.fileId)).where(eq(gameBuilds.gameId, gameId)).orderBy(desc(gameBuilds.versionNo));
  }

  async saveGame(event: EventRow, me: AuthUser, body: GameInput) {
    const team = await this.teamsService.requireTeam(event, me);
    const members = await this.teamsService.membersOf([team.id]);
    if (body.credits.some((c) => !members.some((m) => m.userId === c.userId))) throw new AppError('VALIDATION', { fields: { credits: 'Yalnızca takım üyeleri eklenebilir.' } });
    return this.db.transaction(async (tx) => {
      await this.assertBeforeDeadline(tx, event, team.id);
      const [existing] = await tx.select().from(games).where(eq(games.teamId, team.id)).for('update');
      if (existing) {
        await tx.update(games).set(body).where(eq(games.id, existing.id));
        return { id: existing.id };
      }
      const [created] = await tx.insert(games).values({ ...body, eventId: event.id, teamId: team.id, slug: `${slugify(body.title)}-${randomUUID().slice(0, 6)}` }).returning();
      return { id: created!.id };
    });
  }

  private async myGame(event: EventRow, me: AuthUser) {
    const team = await this.teamsService.requireTeam(event, me);
    const [game] = await this.db.select().from(games).where(eq(games.teamId, team.id));
    if (!game) throw new AppError('CONFLICT', { message: 'Önce oyun bilgilerini kaydedin.' });
    return { team, game };
  }

  async addImage(event: EventRow, me: AuthUser, slot: 'cover' | 'screenshot', upload: Express.Multer.File | undefined): Promise<void> {
    const { team, game } = await this.myGame(event, me);
    await this.assertBeforeDeadline(this.db, event, team.id);
    if (slot === 'screenshot' && game.screenshotIds.length >= 8) throw new AppError('CONFLICT', { message: 'En fazla 8 ekran görüntüsü eklenebilir.' });
    const file = await this.files.store(upload, { kind: 'image', bucket: 'PUBLIC', ownerId: me.id, maxMb: 8, quotaMb: event.settings.storage.userQuotaMb });
    await this.db.update(games).set(slot === 'cover' ? { coverFileId: file.id } : { screenshotIds: sql`array_append(${games.screenshotIds}, ${file.id}::uuid)` }).where(eq(games.id, game.id));
  }

  /** Yeni sürüm. Süre kontrolü yükleme bittikten sonra, kayıtla aynı transaction'da tekrar yapılır (AT-13). */
  async addBuild(event: EventRow, me: AuthUser, body: BuildInput, upload: Express.Multer.File | undefined) {
    const { team, game } = await this.myGame(event, me);
    await this.assertBeforeDeadline(this.db, event, team.id);
    if (!upload && !body.downloadUrl) throw new AppError('VALIDATION', { fields: { file: 'ZIP dosyası yükleyin veya indirme bağlantısı girin.' } });
    const file = upload && await this.files.store(upload, { kind: 'build', bucket: 'PRIVATE', ownerId: me.id, maxMb: event.settings.jam.buildMaxMb, quotaMb: event.settings.storage.teamQuotaMb });
    const html5Path = `${game.id}/${randomUUID()}`;
    try {
      const playable = file ? await unpackHtml5(this.files.pathOf('PRIVATE', file.objectKey), this.files.pathOf('GAMES', html5Path), event.settings.jam.buildMaxMb * 4 * 1024 * 1024) : false;
      return await this.db.transaction(async (tx) => {
        await tx.select({ id: games.id }).from(games).where(eq(games.id, game.id)).for('update');
        await this.assertBeforeDeadline(tx, event, team.id);
        const [state] = await tx.select({ last: max(gameBuilds.versionNo), finals: count(sql`case when ${gameBuilds.isFinal} then 1 end`) }).from(gameBuilds).where(eq(gameBuilds.gameId, game.id));
        if (state!.finals > 0) throw new AppError('BUILD_FINALIZED');
        const [build] = await tx.insert(gameBuilds).values({ gameId: game.id, versionNo: (state!.last ?? 0) + 1, notes: body.notes, fileId: file?.id, downloadUrl: body.downloadUrl, html5Path: playable ? html5Path : null, createdBy: me.id }).returning();
        return { id: build!.id, versionNo: build!.versionNo, playable };
      });
    } catch (error) {
      if (file) await this.files.remove(this.db, file.id);
      throw error;
    }
  }

  async finalize(event: EventRow, me: AuthUser, buildId: string): Promise<void> {
    const { team, game } = await this.myGame(event, me);
    await this.db.transaction(async (tx) => {
      await this.assertBeforeDeadline(tx, event, team.id);
      const [build] = await tx.update(gameBuilds).set({ isFinal: true, finalizedAt: new Date() }).where(and(eq(gameBuilds.id, buildId), eq(gameBuilds.gameId, game.id))).returning();
      found(build);
      await tx.update(games).set({ status: 'PENDING_APPROVAL' }).where(and(eq(games.id, game.id), eq(games.status, 'DRAFT')));
      await this.audit.record(tx, { action: 'game.finalized', entityType: 'game', entityId: game.id, eventId: event.id, detail: { version: build!.versionNo } });
    });
  }

  /** Worker: süre dolduğunda kesinleştirilmemiş oyunların son sürümü jüriye gider. */
  async finalizeExpired(): Promise<number> {
    const open = await this.db.select({ game: games, event: events }).from(games).innerJoin(events, eq(events.id, games.eventId))
      .where(and(eq(events.status, 'PUBLISHED'), sql`not exists (select 1 from game_builds b where b.game_id = ${games.id} and b.is_final)`, sql`exists (select 1 from game_builds b where b.game_id = ${games.id})`));
    let done = 0;
    for (const { game, event } of open) {
      if (await this.deadline(this.db, event, game.teamId) > new Date()) continue;
      await this.db.transaction(async (tx) => {
        const [last] = await tx.select({ id: gameBuilds.id }).from(gameBuilds).where(eq(gameBuilds.gameId, game.id)).orderBy(desc(gameBuilds.versionNo)).limit(1);
        await tx.update(gameBuilds).set({ isFinal: true, finalizedAt: new Date() }).where(eq(gameBuilds.id, last!.id));
        await tx.update(games).set({ status: 'PENDING_APPROVAL' }).where(and(eq(games.id, game.id), eq(games.status, 'DRAFT')));
        await this.audit.record(tx, { action: 'game.auto_finalized', entityType: 'game', entityId: game.id, eventId: event.id });
      });
      done++;
    }
    return done;
  }

  async publishGame(event: EventRow, me: AuthUser, id: string, publish: boolean): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [final] = await tx.select({ id: gameBuilds.id }).from(gameBuilds).innerJoin(games, eq(games.id, gameBuilds.gameId)).where(and(eq(games.id, id), eq(games.eventId, event.id), eq(gameBuilds.isFinal, true)));
      if (publish && !final) throw new AppError('CONFLICT', { message: 'Kesinleşmiş sürümü olmayan oyun yayınlanamaz.' });
      found((await tx.update(games).set(publish ? { status: 'PUBLISHED', publishedBy: me.id, publishedAt: new Date() } : { status: 'PENDING_APPROVAL', publishedBy: null, publishedAt: null }).where(and(eq(games.id, id), eq(games.eventId, event.id))).returning())[0]);
      await this.audit.record(tx, { action: publish ? 'game.published' : 'game.unpublished', entityType: 'game', entityId: id, eventId: event.id });
    });
  }

  /** Organizatör izleme panosu: her takımın geliştirme ve teslim durumu. */
  async monitor(event: EventRow) {
    const rows = await this.db.execute(sql`
      select t.id, t.name, g.id as "gameId", g.title, g.slug, g.status, (select max(version_no) from game_builds b where b.game_id = g.id) as versions,
        exists(select 1 from game_builds b where b.game_id = g.id and b.is_final) as finalized, (select max(created_at) from game_builds b where b.game_id = g.id) as "lastBuildAt",
        (select html5_path is not null from game_builds b where b.game_id = g.id order by version_no desc limit 1) as playable,
        (select count(*)::int from team_tasks k where k.team_id = t.id) as tasks, (select count(*)::int from team_tasks k where k.team_id = t.id and k.status = 'DONE') as "tasksDone",
        (select count(*)::int from devlogs d where d.team_id = t.id) as devlogs, (select count(*)::int from tickets s where s.team_id = t.id and s.status <> 'RESOLVED') as "openTickets"
      from teams t left join games g on g.team_id = t.id where t.event_id = ${event.id} order by length(t.name), t.name`);
    const extensions = await this.db.select().from(jamExtensions).where(eq(jamExtensions.eventId, event.id)).orderBy(desc(jamExtensions.createdAt));
    return { teams: rows.rows, theme: await this.themeForOrganizer(event), deadline: await this.deadline(this.db, event, null), extensions };
  }

  /** İndirilebilir sürüm: takım üyesi, organizatör ve jüri her zaman; diğerleri yalnızca yayınlanmış oyunun kesin sürümünü alır. */
  async download(me: AuthUser | undefined, buildId: string) {
    const [row] = await this.db.select({ build: gameBuilds, game: games }).from(gameBuilds).innerJoin(games, eq(games.id, gameBuilds.gameId)).where(eq(gameBuilds.id, buildId));
    const { build, game } = found(row);
    const isPublic = game.status === 'PUBLISHED' && build.isFinal;
    const privileged = me && (me.can(game.eventId, 'game.monitor') || (build.isFinal && me.can(game.eventId, 'jury.evaluate')) || (await this.teamsService.activeTeam(this.db, game.eventId, me.id))?.id === game.teamId);
    if (!isPublic && !privileged) throw new AppError('NOT_FOUND');
    return found(build.fileId ? await this.files.find(build.fileId) : undefined);
  }

  playUrl(html5Path: string | null): string | null {
    return html5Path && `${this.config.GAMES_URL}/${html5Path}/index.html`;
  }
}
