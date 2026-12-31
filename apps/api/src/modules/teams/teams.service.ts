import { randomInt } from 'node:crypto';
import type { Category } from '@gj/shared';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { AuthUser, EventRow } from '../../common/context.js';
import { AppError, found } from '../../common/errors.js';
import type { Database, Executor } from '../../db/client.js';
import {
  applications, creativeDefs, creativeInputs, games, memberships, quotas, selectionResults, teamChanges, teamMembers, teamRuns, teams, users,
} from '../../db/schema/index.js';
import { AuditService } from '../../infra/audit.service.js';
import { FilesService } from '../../infra/files.service.js';
import { NotifyService } from '../../infra/notify.service.js';
import { DB } from '../../infra/tokens.js';
import { SelectionService } from '../applications/selection.service.js';
import { generateTeams, type Player } from './team-generator.js';

@Injectable()
export class TeamsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(NotifyService) private readonly notify: NotifyService,
    @Inject(FilesService) private readonly files: FilesService,
    @Inject(SelectionService) private readonly selection: SelectionService,
  ) {}

  /** Takım yetkisinin tek kaynağı: aktif üyelik. Her istekte sorgulanır (AT-12). */
  async activeTeam(ex: Executor, eventId: string, userId: string) {
    const [row] = await ex.select({ team: teams }).from(teamMembers).innerJoin(teams, eq(teams.id, teamMembers.teamId))
      .where(and(eq(teamMembers.eventId, eventId), eq(teamMembers.userId, userId), isNull(teamMembers.leftAt)));
    return row?.team;
  }

  async requireTeam(event: EventRow, me: AuthUser) {
    return found(await this.activeTeam(this.db, event.id, me.id));
  }

  async membersOf(teamIds: string[]) {
    if (teamIds.length === 0) return [];
    return this.db.select({ teamId: teamMembers.teamId, userId: users.id, fullName: users.fullName, role: teamMembers.role }).from(teamMembers)
      .innerJoin(users, eq(users.id, teamMembers.userId)).where(and(inArray(teamMembers.teamId, teamIds), isNull(teamMembers.leftAt))).orderBy(desc(teamMembers.role), users.fullName);
  }

  // ── Yaratıcı girdiler ───────────────────────────────────────────────────
  async creativeDefs(event: EventRow) {
    return this.db.select().from(creativeDefs).where(eq(creativeDefs.eventId, event.id)).orderBy(creativeDefs.sortOrder);
  }

  async replaceCreativeDefs(event: EventRow, defs: { label: string; type: 'CONCEPT' | 'COLOR' | 'SENTENCE' | 'TEXT'; count: number }[]): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [used] = await tx.select({ id: creativeInputs.id }).from(creativeInputs).innerJoin(creativeDefs, eq(creativeDefs.id, creativeInputs.defId)).where(eq(creativeDefs.eventId, event.id)).limit(1);
      if (used) throw new AppError('CONFLICT', { message: 'Katılımcılar girdi göndermeye başladığı için türler değiştirilemez.' });
      await tx.delete(creativeDefs).where(eq(creativeDefs.eventId, event.id));
      await tx.insert(creativeDefs).values(defs.map((d, sortOrder) => ({ ...d, sortOrder, eventId: event.id })));
    });
  }

  async myCreative(event: EventRow, me: AuthUser) {
    const defs = await this.creativeDefs(event);
    const inputs = await this.inputsOf(event.id, [me.id]);
    return { deadline: event.settings.jam.creativeDeadline, defs: defs.map((d) => ({ ...d, values: Array.from({ length: d.count }, (_, i) => inputs.find((x) => x.defId === d.id && x.idx === i)?.value ?? '') })) };
  }

  private async inputsOf(eventId: string, userIds: string[]) {
    if (userIds.length === 0) return [];
    return this.db.select({ defId: creativeInputs.defId, userId: creativeInputs.userId, idx: creativeInputs.idx, value: creativeInputs.value, label: creativeDefs.label, type: creativeDefs.type })
      .from(creativeInputs).innerJoin(creativeDefs, eq(creativeDefs.id, creativeInputs.defId))
      .where(and(eq(creativeDefs.eventId, eventId), inArray(creativeInputs.userId, userIds))).orderBy(creativeDefs.sortOrder, creativeInputs.idx);
  }

  async saveCreative(event: EventRow, me: AuthUser, values: Record<string, string[]>): Promise<void> {
    const defs = await this.creativeDefs(event);
    const rows: (typeof creativeInputs.$inferInsert)[] = [];
    const fields: Record<string, string> = {};
    for (const def of defs) {
      for (const [idx, raw] of (values[def.id] ?? []).slice(0, def.count).entries()) {
        const value = raw.trim();
        if (!value) continue;
        const limit = { CONCEPT: 40, COLOR: 7, SENTENCE: 240, TEXT: 1000 }[def.type];
        if (value.length > limit || (def.type === 'COLOR' && !/^#[0-9a-f]{6}$/i.test(value))) fields[`${def.id}.${idx}`] = def.type === 'COLOR' ? 'Bir renk seçin.' : `En fazla ${limit} karakter.`;
        rows.push({ defId: def.id, userId: me.id, idx, value });
      }
    }
    if (Object.keys(fields).length) throw new AppError('VALIDATION', { fields });
    await this.db.transaction(async (tx) => {
      const [open] = (await tx.execute(sql`select 1 where now() <= ${event.settings.jam.creativeDeadline}::timestamptz`)).rows;
      if (!open) throw new AppError('DEADLINE_PASSED');
      if (defs.length) await tx.delete(creativeInputs).where(and(eq(creativeInputs.userId, me.id), inArray(creativeInputs.defId, defs.map((d) => d.id))));
      if (rows.length) await tx.insert(creativeInputs).values(rows);
    });
  }

  /** Takım arkadaşlarının girdileri yalnızca aynı aktif takımın üyelerine görünür. */
  async teamCreative(event: EventRow, teamId: string) {
    const members = await this.membersOf([teamId]);
    const inputs = await this.inputsOf(event.id, members.map((m) => m.userId));
    return members.map((m) => ({ userId: m.userId, fullName: m.fullName, inputs: inputs.filter((i) => i.userId === m.userId).map(({ label, type, value }) => ({ label, type, value })) }));
  }

  async creativeOverview(event: EventRow) {
    const [defs, people] = [await this.creativeDefs(event), await this.participants(event)];
    const inputs = await this.inputsOf(event.id, people.map((p) => p.userId));
    const expected = defs.reduce((n, d) => n + d.count, 0);
    return people.map((p) => {
      const mine = inputs.filter((i) => i.userId === p.userId);
      return { userId: p.userId, fullName: p.fullName, inputs: mine.map(({ label, type, value }) => ({ label, type, value })), missing: expected - mine.length };
    });
  }

  // ── Katılımcılar ve takım üretimi ───────────────────────────────────────
  async participants(event: EventRow) {
    return this.db.select({
      userId: users.id, fullName: users.fullName, category: applications.category, classYear: applications.classYear,
      score: sql<number>`coalesce(${selectionResults.weightedScore} + ${selectionResults.priorityBonus}, 0)::float`, teamId: teamMembers.teamId, teamName: teams.name,
    }).from(memberships).innerJoin(users, eq(users.id, memberships.userId))
      .innerJoin(applications, and(eq(applications.applicantId, users.id), eq(applications.eventId, memberships.eventId), eq(applications.status, 'CONFIRMED')))
      .leftJoin(selectionResults, eq(selectionResults.applicationId, applications.id))
      .leftJoin(teamMembers, and(eq(teamMembers.userId, users.id), eq(teamMembers.eventId, memberships.eventId), isNull(teamMembers.leftAt))).leftJoin(teams, eq(teams.id, teamMembers.teamId))
      .where(and(eq(memberships.eventId, event.id), eq(memberships.role, 'PARTICIPANT'), isNull(memberships.revokedAt))).orderBy(asc(users.fullName));
  }

  async preview(event: EventRow, me: AuthUser, seed = randomInt(1, 2_000_000_000)) {
    const people = await this.participants(event);
    const players: Player[] = people.map((p) => ({ userId: p.userId, category: p.category, score: p.score })).sort((a, b) => a.userId.localeCompare(b.userId));
    const { teams: result, unassigned } = generateTeams(players, event.settings.teams, seed);
    const [run] = await this.db.insert(teamRuns).values({ eventId: event.id, seed, result, createdBy: me.id }).returning();
    return { ...run!, unassigned };
  }

  /** Onay tek transaction'dır. Oyun kaydı açıldıktan sonra takımlar yeniden üretilemez. */
  async commit(event: EventRow, runId: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`teams:${event.id}`}))`);
      const [run] = await tx.update(teamRuns).set({ status: 'COMMITTED', committedAt: new Date() }).where(and(eq(teamRuns.id, runId), eq(teamRuns.eventId, event.id), eq(teamRuns.status, 'PREVIEW'))).returning();
      const { result } = found(run);
      const [game] = await tx.select({ id: games.id }).from(games).where(eq(games.eventId, event.id)).limit(1);
      if (game) throw new AppError('CONFLICT', { message: 'Oyun kaydı açıldığı için takımlar yeniden oluşturulamaz; tek tek değişiklik yapın.' });
      const active = new Set((await tx.select({ userId: memberships.userId }).from(memberships)
        .where(and(eq(memberships.eventId, event.id), eq(memberships.role, 'PARTICIPANT'), isNull(memberships.revokedAt)))).map((m) => m.userId));
      if (result.some((t) => t.members.some((m) => !active.has(m.userId)))) throw new AppError('CONFLICT', { message: 'Ön izlemeden sonra katılımcı listesi değişti. Yeni bir ön izleme oluşturun.' });
      await tx.delete(teams).where(eq(teams.eventId, event.id));
      await tx.update(teamRuns).set({ status: 'DISCARDED' }).where(and(eq(teamRuns.eventId, event.id), eq(teamRuns.status, 'PREVIEW')));
      for (const draft of result) {
        const [team] = await tx.insert(teams).values({ eventId: event.id, name: draft.name }).returning();
        await tx.insert(teamMembers).values(draft.members.map((m) => ({ teamId: team!.id, eventId: event.id, userId: m.userId, role: m.role })));
      }
      await this.notify.users(tx, result.flatMap((t) => t.members.map((m) => m.userId)), { title: `${event.name}: takımınız belli oldu`, link: `/panel/${event.slug}/takimim` });
      await this.audit.record(tx, { action: 'teams.committed', entityType: 'event', entityId: event.id, eventId: event.id, detail: { run: runId, teams: result.length } });
    });
  }

  async overview(event: EventRow) {
    const list = await this.db.select().from(teams).where(eq(teams.eventId, event.id)).orderBy(sql`length(${teams.name})`, teams.name);
    const members = await this.membersOf(list.map((t) => t.id));
    const runs = await this.db.select({ id: teamRuns.id, seed: teamRuns.seed, status: teamRuns.status, createdAt: teamRuns.createdAt, createdBy: users.fullName }).from(teamRuns)
      .leftJoin(users, eq(users.id, teamRuns.createdBy)).where(eq(teamRuns.eventId, event.id)).orderBy(desc(teamRuns.createdAt)).limit(20);
    const changes = await this.db.execute(sql`select c.id, c.action, c.reason, c.created_at as "createdAt", t.name as team, u.full_name as "user", b.full_name as "by"
      from team_changes c join teams t on t.id = c.team_id join users u on u.id = c.user_id left join users b on b.id = c.changed_by where c.event_id = ${event.id} order by c.created_at desc limit 50`);
    return { rules: event.settings.teams, teams: list.map((t) => ({ ...t, members: members.filter((m) => m.teamId === t.id) })), participants: await this.participants(event), runs, changes: changes.rows };
  }

  /** Kişiyi takıma ekler; başka takımdaysa taşır. Gerekçe zorunludur ve geçmişe yazılır. */
  async assign(event: EventRow, me: AuthUser, teamId: string, userId: string, reason: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [team] = await tx.select().from(teams).where(and(eq(teams.id, teamId), eq(teams.eventId, event.id)));
      found(team);
      const [person] = await tx.select({ category: applications.category }).from(memberships)
        .innerJoin(applications, and(eq(applications.applicantId, memberships.userId), eq(applications.eventId, event.id)))
        .where(and(eq(memberships.eventId, event.id), eq(memberships.userId, userId), eq(memberships.role, 'PARTICIPANT'), isNull(memberships.revokedAt)));
      const { category } = found(person);
      const current = await this.activeTeam(tx, event.id, userId);
      if (current?.id === teamId) throw new AppError('CONFLICT', { message: 'Kişi zaten bu takımda.' });
      if (current) await tx.update(teamMembers).set({ leftAt: new Date() }).where(and(eq(teamMembers.eventId, event.id), eq(teamMembers.userId, userId), isNull(teamMembers.leftAt)));
      await tx.insert(teamMembers).values({ teamId, eventId: event.id, userId, role: category });
      await tx.insert(teamChanges).values({ eventId: event.id, teamId, userId, action: current ? 'MOVE' : 'ADD', reason, changedBy: me.id });
      await this.audit.record(tx, { action: 'team.member_assigned', entityType: 'team', entityId: teamId, eventId: event.id, detail: { userId, from: current?.id ?? null, reason } });
    });
  }

  private async leave(tx: Executor, event: EventRow, changedBy: string, userId: string, reason: string): Promise<boolean> {
    const [left] = await tx.update(teamMembers).set({ leftAt: new Date() }).where(and(eq(teamMembers.eventId, event.id), eq(teamMembers.userId, userId), isNull(teamMembers.leftAt))).returning();
    if (!left) return false;
    await tx.insert(teamChanges).values({ eventId: event.id, teamId: left.teamId, userId, action: 'REMOVE', reason, changedBy });
    return true;
  }

  async unassign(event: EventRow, me: AuthUser, userId: string, reason: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      if (!(await this.leave(tx, event, me.id, userId, reason))) throw new AppError('NOT_FOUND');
      await this.audit.record(tx, { action: 'team.member_removed', entityType: 'user', entityId: userId, eventId: event.id, detail: { reason } });
    });
  }

  /** Katılımcı etkinlikten ayrılır: rolü ve takım üyeliği aynı anda düşer, kontenjan boşalır, sıradaki yedek davet edilir. */
  async removeParticipant(event: EventRow, me: AuthUser, userId: string, reason: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [membership] = await tx.update(memberships).set({ revokedAt: new Date() })
        .where(and(eq(memberships.eventId, event.id), eq(memberships.userId, userId), eq(memberships.role, 'PARTICIPANT'), isNull(memberships.revokedAt))).returning();
      found(membership);
      await this.leave(tx, event, me.id, userId, reason);
      const [app] = await tx.update(applications).set({ status: 'DECLINED' }).where(and(eq(applications.eventId, event.id), eq(applications.applicantId, userId), eq(applications.status, 'CONFIRMED'))).returning();
      if (app) {
        await tx.update(quotas).set({ confirmedCount: sql`${quotas.confirmedCount} - 1` }).where(and(eq(quotas.eventId, event.id), eq(quotas.category, app.category as Category), sql`${quotas.confirmedCount} > 0`));
        if (event.settings.selection.autoInviteWaitlist) await this.selection.inviteNext(tx, event, app.category);
      }
      await this.audit.record(tx, { action: 'participant.removed', entityType: 'user', entityId: userId, eventId: event.id, detail: { reason } });
    });
  }

  async updateProfile(event: EventRow, me: AuthUser, body: { name: string; bio: string; githubUrl: string | null }): Promise<void> {
    const team = await this.requireTeam(event, me);
    await this.db.update(teams).set(body).where(eq(teams.id, team.id));
  }

  async setLogo(event: EventRow, me: AuthUser, upload: Express.Multer.File | undefined) {
    const team = await this.requireTeam(event, me);
    const file = await this.files.store(upload, { kind: 'image', bucket: 'PUBLIC', ownerId: me.id, maxMb: 5, quotaMb: event.settings.storage.userQuotaMb });
    await this.db.update(teams).set({ logoFileId: file.id }).where(eq(teams.id, team.id));
    return { fileId: file.id };
  }
}
