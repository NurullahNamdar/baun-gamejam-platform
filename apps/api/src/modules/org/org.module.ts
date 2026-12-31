import { BUDGET_DIRECTION, SUPPORT_KIND, TASK_STATUS } from '@gj/shared';
import { Body, Controller, Delete, Get, HttpCode, Inject, Injectable, Module, Param, Patch, Post, Put, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { AuthUser, EventRow } from '../../common/context.js';
import { AppError, found } from '../../common/errors.js';
import { Can, Ev, Me, uuid, zDate, zMoney, zod, zOptionalUrl, zText } from '../../common/http.js';
import type { Database } from '../../db/client.js';
import { budgetEntries, equipment, equipmentAssignments, mealPlans, orgTasks, sponsors, teams, users } from '../../db/schema/index.js';
import { AuditService } from '../../infra/audit.service.js';
import { FilesService } from '../../infra/files.service.js';
import { NotifyService } from '../../infra/notify.service.js';
import { DB } from '../../infra/tokens.js';

const Sponsor = z.strictObject({ name: zText(100), url: zOptionalUrl, tier: zText(40), supportKind: z.enum(SUPPORT_KIND), amount: zMoney, supportNote: zText(300, 0), sortOrder: z.number().int().min(0).max(999).default(0) });
const Budget = z.strictObject({ direction: z.enum(BUDGET_DIRECTION), category: zText(60), amount: zMoney.refine((k) => k > 0, 'Tutar sıfırdan büyük olmalı.'), entryDate: z.iso.date(), description: zText(300, 0) });
const Equipment = z.strictObject({ name: zText(100), kind: zText(50), serialNo: zText(60) });
const Assignment = z.strictObject({ equipmentId: z.uuid(), teamId: z.uuid().nullable(), workspace: zText(100, 0), fromAt: zDate, toAt: zDate }).refine((a) => a.toAt > a.fromAt, { path: ['toAt'], message: 'Bitiş başlangıçtan sonra olmalı.' });
const Meal = z.strictObject({ day: z.iso.date(), meal: zText(60), headcount: z.number().int().min(1).max(5000), note: zText(300, 0) });
const Task = z.strictObject({ title: zText(200), assigneeId: z.uuid().nullable(), dueOn: z.iso.date().nullable() });
const TaskPatch = Task.extend({ status: z.enum(TASK_STATUS) }).partial();

@Injectable()
export class OrgService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(FilesService) private readonly files: FilesService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(NotifyService) private readonly notify: NotifyService,
  ) {}

  /** Gelir ve gider tek yerde toplanır: elle girilen kalemler + nakdi sponsor desteği + onaylı hakedişler (düzeltmeler dahil). */
  async budget(eventId: string) {
    const entries = await this.db.select().from(budgetEntries).where(eq(budgetEntries.eventId, eventId)).orderBy(desc(budgetEntries.entryDate));
    const lines = (await this.db.execute<{ direction: 'INCOME' | 'EXPENSE'; category: string; kurus: number; automatic: boolean }>(sql`
      select direction::text, category, sum(amount_kurus)::int as kurus, false as automatic from budget_entries where event_id = ${eventId} group by direction, category
      union all select 'INCOME', 'Sponsor desteği (nakdi)', sum(amount_kurus)::int, true from sponsors where event_id = ${eventId} and support_kind = 'CASH' and amount_kurus > 0 having count(*) > 0
      union all select 'EXPENSE', 'Eğitmen hakedişleri', sum(p.amount_kurus + coalesce((select sum(delta_kurus) from payout_adjustments a where a.payout_id = p.id), 0))::int, true
        from payouts p join training_staff s on s.id = p.staff_id join trainings t on t.id = s.training_id where t.event_id = ${eventId} having count(*) > 0
      order by 1, 3 desc`)).rows;
    const [inKind] = (await this.db.execute<{ kurus: number }>(sql`select coalesce(sum(amount_kurus), 0)::int as kurus from sponsors where event_id = ${eventId} and support_kind = 'IN_KIND'`)).rows;
    const total = (d: 'INCOME' | 'EXPENSE') => lines.filter((l) => l.direction === d).reduce((n, l) => n + l.kurus, 0);
    return { entries, lines, incomeKurus: total('INCOME'), expenseKurus: total('EXPENSE'), balanceKurus: total('INCOME') - total('EXPENSE'), inKindKurus: inKind!.kurus };
  }

  async addEntry(event: EventRow, me: AuthUser, { amount, ...body }: z.infer<typeof Budget>): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [row] = await tx.insert(budgetEntries).values({ ...body, amountKurus: amount, eventId: event.id, createdBy: me.id }).returning();
      await this.audit.record(tx, { action: 'budget.added', entityType: 'budget_entry', entityId: row!.id, eventId: event.id, detail: { direction: body.direction, category: body.category, amountKurus: amount } });
    });
  }

  async removeEntry(event: EventRow, id: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [row] = await tx.delete(budgetEntries).where(and(eq(budgetEntries.id, id), eq(budgetEntries.eventId, event.id))).returning();
      const entry = found(row);
      await this.audit.record(tx, { action: 'budget.removed', entityType: 'budget_entry', entityId: id, eventId: event.id, detail: { direction: entry.direction, category: entry.category, amountKurus: entry.amountKurus } });
    });
  }

  async sponsors(event: EventRow) {
    return this.db.select().from(sponsors).where(eq(sponsors.eventId, event.id)).orderBy(sponsors.sortOrder, sponsors.name);
  }

  async saveSponsor(event: EventRow, { amount, ...body }: z.infer<typeof Sponsor>, id?: string) {
    const values = { ...body, amountKurus: amount };
    if (id) { found((await this.db.update(sponsors).set(values).where(and(eq(sponsors.id, id), eq(sponsors.eventId, event.id))).returning())[0]); return { id }; }
    const [row] = await this.db.insert(sponsors).values({ ...values, eventId: event.id }).returning();
    return { id: row!.id };
  }

  async sponsorLogo(event: EventRow, me: AuthUser, id: string, upload: Express.Multer.File | undefined): Promise<void> {
    found((await this.db.select().from(sponsors).where(and(eq(sponsors.id, id), eq(sponsors.eventId, event.id))))[0]);
    const file = await this.files.store(upload, { kind: 'image', bucket: 'PUBLIC', ownerId: me.id, maxMb: 5 });
    await this.db.update(sponsors).set({ logoFileId: file.id }).where(eq(sponsors.id, id));
  }

  async removeSponsor(event: EventRow, id: string): Promise<void> {
    found((await this.db.delete(sponsors).where(and(eq(sponsors.id, id), eq(sponsors.eventId, event.id))).returning())[0]);
  }

  async logistics(event: EventRow) {
    const items = await this.db.select().from(equipment).where(eq(equipment.isActive, true)).orderBy(equipment.kind, equipment.name);
    const assignments = await this.db.select({ id: equipmentAssignments.id, equipmentId: equipment.id, equipment: equipment.name, serialNo: equipment.serialNo, team: teams.name, workspace: equipmentAssignments.workspace, fromAt: equipmentAssignments.fromAt, toAt: equipmentAssignments.toAt })
      .from(equipmentAssignments).innerJoin(equipment, eq(equipment.id, equipmentAssignments.equipmentId)).leftJoin(teams, eq(teams.id, equipmentAssignments.teamId)).where(eq(equipmentAssignments.eventId, event.id)).orderBy(asc(equipmentAssignments.fromAt), equipment.name);
    const meals = await this.db.select().from(mealPlans).where(eq(mealPlans.eventId, event.id)).orderBy(mealPlans.day, mealPlans.meal);
    const teamList = await this.db.select({ id: teams.id, name: teams.name }).from(teams).where(eq(teams.eventId, event.id)).orderBy(sql`length(${teams.name})`, teams.name);
    return { equipment: items, assignments, meals, teams: teamList };
  }

  async addEquipment(body: z.infer<typeof Equipment>): Promise<void> {
    await this.db.insert(equipment).values(body);
  }

  /** Aynı ekipmanın çakışan tahsisini veritabanındaki EXCLUDE kısıtı reddeder. */
  async assign(event: EventRow, body: z.infer<typeof Assignment>): Promise<void> {
    if (body.teamId) found((await this.db.select().from(teams).where(and(eq(teams.id, body.teamId), eq(teams.eventId, event.id))))[0]);
    if (!body.teamId && !body.workspace) throw new AppError('VALIDATION', { fields: { workspace: 'Takım seçin veya çalışma alanı yazın.' } });
    await this.db.insert(equipmentAssignments).values({ ...body, eventId: event.id });
  }

  async removeRow(event: EventRow, table: typeof equipmentAssignments | typeof mealPlans | typeof orgTasks, id: string): Promise<void> {
    found((await this.db.delete(table).where(and(eq(table.id, id), eq(table.eventId, event.id))).returning())[0]);
  }

  async saveMeal(event: EventRow, body: z.infer<typeof Meal>): Promise<void> {
    await this.db.insert(mealPlans).values({ ...body, eventId: event.id }).onConflictDoUpdate({ target: [mealPlans.eventId, mealPlans.day, mealPlans.meal], set: { headcount: body.headcount, note: body.note } });
  }

  async tasks(event: EventRow) {
    const items = await this.db.select({ id: orgTasks.id, title: orgTasks.title, status: orgTasks.status, dueOn: orgTasks.dueOn, assigneeId: orgTasks.assigneeId, assignee: users.fullName }).from(orgTasks)
      .leftJoin(users, eq(users.id, orgTasks.assigneeId)).where(eq(orgTasks.eventId, event.id)).orderBy(sql`${orgTasks.dueOn} nulls last`, orgTasks.createdAt);
    return { items, organizers: (await this.notify.recipients(this.db, event.id, ['ORGANIZER'])).map(({ id, fullName }) => ({ id, fullName })) };
  }

  private async assertOrganizer(event: EventRow, userId: string | null | undefined): Promise<void> {
    if (userId && !(await this.notify.recipients(this.db, event.id, ['ORGANIZER'])).some((o) => o.id === userId)) throw new AppError('VALIDATION', { fields: { assigneeId: 'Bir organizatör seçin.' } });
  }

  async addTask(event: EventRow, body: z.infer<typeof Task>): Promise<void> {
    await this.assertOrganizer(event, body.assigneeId);
    await this.db.transaction(async (tx) => {
      await tx.insert(orgTasks).values({ ...body, eventId: event.id });
      if (body.assigneeId) await this.notify.users(tx, [body.assigneeId], { title: 'Size görev atandı', body: body.title, link: `/panel/${event.slug}/organizasyon` });
    });
  }

  async patchTask(event: EventRow, id: string, body: z.infer<typeof TaskPatch>): Promise<void> {
    await this.assertOrganizer(event, body.assigneeId);
    found((await this.db.update(orgTasks).set(body).where(and(eq(orgTasks.id, id), eq(orgTasks.eventId, event.id))).returning())[0]);
  }
}

@Controller('events/:event')
export class OrgController {
  constructor(@Inject(OrgService) private readonly service: OrgService) {}

  @Get('budget') @Can('org.manage')
  budget(@Ev() event: EventRow) { return this.service.budget(event.id); }
  @Post('budget') @Can('org.manage') @HttpCode(204)
  addEntry(@Ev() event: EventRow, @Me() me: AuthUser, @Body(zod(Budget)) body: z.infer<typeof Budget>) { return this.service.addEntry(event, me, body); }
  @Delete('budget/:id') @Can('org.manage') @HttpCode(204)
  removeEntry(@Ev() event: EventRow, @Param('id', uuid) id: string) { return this.service.removeEntry(event, id); }

  @Get('sponsors') @Can('org.manage')
  sponsors(@Ev() event: EventRow) { return this.service.sponsors(event); }
  @Post('sponsors') @Can('org.manage')
  addSponsor(@Ev() event: EventRow, @Body(zod(Sponsor)) body: z.infer<typeof Sponsor>) { return this.service.saveSponsor(event, body); }
  @Put('sponsors/:id') @Can('org.manage')
  saveSponsor(@Ev() event: EventRow, @Param('id', uuid) id: string, @Body(zod(Sponsor)) body: z.infer<typeof Sponsor>) { return this.service.saveSponsor(event, body, id); }
  @Post('sponsors/:id/logo') @Can('org.manage') @HttpCode(204) @UseInterceptors(FileInterceptor('file'))
  logo(@Ev() event: EventRow, @Me() me: AuthUser, @Param('id', uuid) id: string, @UploadedFile() file: Express.Multer.File | undefined) { return this.service.sponsorLogo(event, me, id, file); }
  @Delete('sponsors/:id') @Can('org.manage') @HttpCode(204)
  removeSponsor(@Ev() event: EventRow, @Param('id', uuid) id: string) { return this.service.removeSponsor(event, id); }

  @Get('logistics') @Can('org.manage')
  logistics(@Ev() event: EventRow) { return this.service.logistics(event); }
  @Post('equipment') @Can('org.manage') @HttpCode(204)
  addEquipment(@Body(zod(Equipment)) body: z.infer<typeof Equipment>) { return this.service.addEquipment(body); }
  @Post('equipment-assignments') @Can('org.manage') @HttpCode(204)
  assign(@Ev() event: EventRow, @Body(zod(Assignment)) body: z.infer<typeof Assignment>) { return this.service.assign(event, body); }
  @Delete('equipment-assignments/:id') @Can('org.manage') @HttpCode(204)
  unassign(@Ev() event: EventRow, @Param('id', uuid) id: string) { return this.service.removeRow(event, equipmentAssignments, id); }
  @Put('meals') @Can('org.manage') @HttpCode(204)
  meal(@Ev() event: EventRow, @Body(zod(Meal)) body: z.infer<typeof Meal>) { return this.service.saveMeal(event, body); }
  @Delete('meals/:id') @Can('org.manage') @HttpCode(204)
  removeMeal(@Ev() event: EventRow, @Param('id', uuid) id: string) { return this.service.removeRow(event, mealPlans, id); }

  @Get('org-tasks') @Can('org.manage')
  tasks(@Ev() event: EventRow) { return this.service.tasks(event); }
  @Post('org-tasks') @Can('org.manage') @HttpCode(204)
  addTask(@Ev() event: EventRow, @Body(zod(Task)) body: z.infer<typeof Task>) { return this.service.addTask(event, body); }
  @Patch('org-tasks/:id') @Can('org.manage') @HttpCode(204)
  patchTask(@Ev() event: EventRow, @Param('id', uuid) id: string, @Body(zod(TaskPatch)) body: z.infer<typeof TaskPatch>) { return this.service.patchTask(event, id, body); }
  @Delete('org-tasks/:id') @Can('org.manage') @HttpCode(204)
  removeTask(@Ev() event: EventRow, @Param('id', uuid) id: string) { return this.service.removeRow(event, orgTasks, id); }
}

@Module({ controllers: [OrgController], providers: [OrgService], exports: [OrgService] })
export class OrgModule {}
