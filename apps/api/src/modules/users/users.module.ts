import { EVENT_ROLE } from '@gj/shared';
import { Body, Controller, Delete, Get, HttpCode, Inject, Injectable, Module, Param, Patch, Post, Query } from '@nestjs/common';
import { and, asc, count, desc, eq, ilike, isNull, or } from 'drizzle-orm';
import { z } from 'zod';
import type { AuthUser, EventRow } from '../../common/context.js';
import { AppError, found } from '../../common/errors.js';
import { Can, Ev, GlobalCan, Me, Page, SignedIn, uuid, zEmail, zod, zOptionalUrl, zText, type Paged } from '../../common/http.js';
import type { Database, Executor } from '../../db/client.js';
import { auditLogs, departments, events, faculties, memberships, sessions, users } from '../../db/schema/index.js';
import { AuditService } from '../../infra/audit.service.js';
import { MailService } from '../../infra/mail.service.js';
import { DB } from '../../infra/tokens.js';
import { AuthModule } from '../auth/auth.module.js';
import { AuthService } from '../auth/auth.service.js';

const UserQuery = Page.extend({ q: z.string().trim().max(100).default('') });
const NewUser = z.strictObject({ email: zEmail, fullName: zText(100, 3) });
const PatchUser = z.strictObject({ isActive: z.boolean() });
const Profile = z.strictObject({
  fullName: zText(100, 3), phone: z.string().trim().regex(/^\+?[\d ]{10,16}$/, 'Geçerli bir telefon girin.').nullable(),
  githubUsername: z.string().trim().regex(/^[a-zA-Z0-9-]{1,39}$/, 'Geçerli bir GitHub kullanıcı adı girin.').nullable(), portfolioUrl: zOptionalUrl,
});
const NewMember = z.strictObject({
  email: zEmail, fullName: zText(100, 3), role: z.enum(EVENT_ROLE).exclude(['PARTICIPANT']),
  showOnSite: z.boolean().default(false), publicTitle: zText(80, 0).default(''), publicBio: zText(400, 0).default(''),
});
const PatchMember = NewMember.pick({ showOnSite: true, publicTitle: true, publicBio: true });

@Injectable()
export class UsersService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(MailService) private readonly mail: MailService,
  ) {}

  async list(query: z.infer<typeof UserQuery>): Promise<Paged<unknown>> {
    const term = `%${query.q.replace(/[%_\\]/g, '\\$&')}%`;
    const where = query.q ? or(ilike(users.fullName, term), ilike(users.email, term)) : undefined;
    const items = await this.db.select({
      id: users.id, email: users.email, fullName: users.fullName, isActive: users.isActive, isSystemAdmin: users.isSystemAdmin,
      lastLoginAt: users.lastLoginAt, createdAt: users.createdAt,
    }).from(users).where(where).orderBy(asc(users.fullName)).limit(query.pageSize).offset((query.page - 1) * query.pageSize);
    const [total] = await this.db.select({ n: count() }).from(users).where(where);
    return { items, total: total!.n, page: query.page, pageSize: query.pageSize };
  }

  /** Hesap yoksa açar ve süreli etkinleştirme bağlantısı gönderir. */
  async ensureUser(ex: Executor, email: string, fullName: string): Promise<{ id: string; email: string; fullName: string }> {
    const [created] = await ex.insert(users).values({ email, fullName }).onConflictDoNothing({ target: users.email }).returning();
    if (created) {
      const link = await this.auth.createLink(ex, created, 'ACTIVATION', 72);
      await this.mail.queue(ex, { to: email, template: 'auth.activation', vars: { ad: fullName, baglanti: link } });
      return created;
    }
    return found((await ex.select().from(users).where(eq(users.email, email)))[0]);
  }

  async create(body: z.infer<typeof NewUser>) {
    return this.db.transaction(async (tx) => {
      const [existing] = await tx.select({ id: users.id }).from(users).where(eq(users.email, body.email));
      if (existing) throw new AppError('CONFLICT', { fields: { email: 'Bu e-postayla bir hesap var.' } });
      const user = await this.ensureUser(tx, body.email, body.fullName);
      await this.audit.record(tx, { action: 'user.created', entityType: 'user', entityId: user.id });
      return { id: user.id };
    });
  }

  async setActive(me: AuthUser, id: string, isActive: boolean): Promise<void> {
    if (me.id === id) throw new AppError('FORBIDDEN', { message: 'Kendi hesabınızı pasifleştiremezsiniz.' });
    await this.db.transaction(async (tx) => {
      this.auth.assertNotDemoAccount(found((await tx.update(users).set({ isActive }).where(eq(users.id, id)).returning())[0]).email);
      if (!isActive) await tx.update(sessions).set({ revokedAt: new Date() }).where(and(eq(sessions.userId, id), isNull(sessions.revokedAt)));
      await this.audit.record(tx, { action: isActive ? 'user.activated' : 'user.deactivated', entityType: 'user', entityId: id });
    });
  }

  async profile(me: AuthUser) {
    const [row] = await this.db.select({
      email: users.email, fullName: users.fullName, phone: users.phone, studentNo: users.studentNo, classYear: users.classYear,
      githubUsername: users.githubUsername, portfolioUrl: users.portfolioUrl, departmentId: users.departmentId, department: departments.name, faculty: faculties.name,
    }).from(users).leftJoin(departments, eq(departments.id, users.departmentId)).leftJoin(faculties, eq(faculties.id, departments.facultyId)).where(eq(users.id, me.id));
    return found(row);
  }

  async updateProfile(me: AuthUser, body: z.infer<typeof Profile>): Promise<void> {
    await this.db.update(users).set(body).where(eq(users.id, me.id));
  }

  async members(event: EventRow) {
    return this.db.select({
      id: memberships.id, userId: users.id, fullName: users.fullName, email: users.email, role: memberships.role, activated: users.passwordHash,
      showOnSite: memberships.showOnSite, publicTitle: memberships.publicTitle, publicBio: memberships.publicBio,
    }).from(memberships).innerJoin(users, eq(users.id, memberships.userId))
      .where(and(eq(memberships.eventId, event.id), isNull(memberships.revokedAt))).orderBy(memberships.role, users.fullName)
      .then((rows) => rows.map((r) => ({ ...r, activated: r.activated !== null })));
  }

  async addMember(eventId: string, body: z.infer<typeof NewMember>, grantedBy: string) {
    return this.db.transaction(async (tx) => {
      const user = await this.ensureUser(tx, body.email, body.fullName);
      const [member] = await tx.insert(memberships).values({
        eventId, userId: user.id, role: body.role, grantedBy, showOnSite: body.showOnSite, publicTitle: body.publicTitle, publicBio: body.publicBio,
      }).returning();
      await this.audit.record(tx, { action: 'membership.granted', entityType: 'membership', entityId: member!.id, eventId, detail: { role: body.role, userId: user.id } });
      return { id: member!.id };
    });
  }

  async updateMember(event: EventRow, id: string, body: z.infer<typeof PatchMember>): Promise<void> {
    found((await this.db.update(memberships).set(body).where(and(eq(memberships.id, id), eq(memberships.eventId, event.id), isNull(memberships.revokedAt))).returning())[0]);
  }

  async revokeMember(event: EventRow, id: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [member] = await tx.update(memberships).set({ revokedAt: new Date() })
        .where(and(eq(memberships.id, id), eq(memberships.eventId, event.id), isNull(memberships.revokedAt))).returning();
      found(member);
      if (member!.role === 'ORGANIZER') {
        const [left] = await tx.select({ n: count() }).from(memberships).where(and(eq(memberships.eventId, event.id), eq(memberships.role, 'ORGANIZER'), isNull(memberships.revokedAt)));
        if (left!.n === 0) throw new AppError('CONFLICT', { message: 'Etkinlikte en az bir organizatör kalmalı.' });
      }
      await this.audit.record(tx, { action: 'membership.revoked', entityType: 'membership', entityId: id, eventId: event.id, detail: { role: member!.role, userId: member!.userId } });
    });
  }

  async auditTrail(query: z.infer<typeof Page>, eventId?: string): Promise<Paged<unknown>> {
    const where = eventId ? eq(auditLogs.eventId, eventId) : undefined;
    const items = await this.db.select({
      id: auditLogs.id, action: auditLogs.action, entityType: auditLogs.entityType, entityId: auditLogs.entityId, detail: auditLogs.detail,
      createdAt: auditLogs.createdAt, actor: users.fullName, event: events.name,
    }).from(auditLogs).leftJoin(users, eq(users.id, auditLogs.actorId)).leftJoin(events, eq(events.id, auditLogs.eventId))
      .where(where).orderBy(desc(auditLogs.createdAt)).limit(query.pageSize).offset((query.page - 1) * query.pageSize);
    const [total] = await this.db.select({ n: count() }).from(auditLogs).where(where);
    return { items, total: total!.n, page: query.page, pageSize: query.pageSize };
  }
}

@Controller('admin')
export class AdminController {
  constructor(@Inject(UsersService) private readonly service: UsersService) {}

  @Get('users') @GlobalCan('user.manage')
  list(@Query(zod(UserQuery)) query: z.infer<typeof UserQuery>) { return this.service.list(query); }

  @Post('users') @GlobalCan('user.manage')
  create(@Body(zod(NewUser)) body: z.infer<typeof NewUser>) { return this.service.create(body); }

  @Patch('users/:id') @GlobalCan('user.manage') @HttpCode(204)
  patch(@Me() me: AuthUser, @Param('id', uuid) id: string, @Body(zod(PatchUser)) body: z.infer<typeof PatchUser>) { return this.service.setActive(me, id, body.isActive); }

  @Post('events/:id/members') @GlobalCan('membership.assign')
  assign(@Me() me: AuthUser, @Param('id', uuid) id: string, @Body(zod(NewMember)) body: z.infer<typeof NewMember>) { return this.service.addMember(id, body, me.id); }

  @Get('audit') @GlobalCan('audit.global')
  audit(@Query(zod(Page)) query: z.infer<typeof Page>) { return this.service.auditTrail(query); }
}

@Controller('me')
export class ProfileController {
  constructor(@Inject(UsersService) private readonly service: UsersService) {}

  @Get('profile') @SignedIn()
  profile(@Me() me: AuthUser) { return this.service.profile(me); }

  @Patch('profile') @SignedIn() @HttpCode(204)
  update(@Me() me: AuthUser, @Body(zod(Profile)) body: z.infer<typeof Profile>) { return this.service.updateProfile(me, body); }
}

@Controller('events/:event')
export class MembersController {
  constructor(@Inject(UsersService) private readonly service: UsersService) {}

  @Get('members') @Can('membership.manage')
  members(@Ev() event: EventRow) { return this.service.members(event); }

  @Post('members') @Can('membership.manage')
  add(@Ev() event: EventRow, @Me() me: AuthUser, @Body(zod(NewMember)) body: z.infer<typeof NewMember>) { return this.service.addMember(event.id, body, me.id); }

  @Patch('members/:id') @Can('membership.manage') @HttpCode(204)
  update(@Ev() event: EventRow, @Param('id', uuid) id: string, @Body(zod(PatchMember)) body: z.infer<typeof PatchMember>) { return this.service.updateMember(event, id, body); }

  @Delete('members/:id') @Can('membership.manage') @HttpCode(204)
  revoke(@Ev() event: EventRow, @Param('id', uuid) id: string) { return this.service.revokeMember(event, id); }

  @Get('audit') @Can('audit.read')
  audit(@Ev() event: EventRow, @Query(zod(Page)) query: z.infer<typeof Page>) { return this.service.auditTrail(query, event.id); }
}

@Module({ imports: [AuthModule], controllers: [AdminController, ProfileController, MembersController], providers: [UsersService], exports: [UsersService] })
export class UsersModule {}
