import { EVENT_ROLE, MODERATION, VISIBILITY } from '@gj/shared';
import { Body, Controller, Delete, Get, HttpCode, Inject, Injectable, Module, Param, Post, Put, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { and, count, desc, eq, gte, inArray, isNull, lt, lte, sql, type SQL } from 'drizzle-orm';
import type { Response } from 'express';
import { z } from 'zod';
import type { AuthUser, EventRow } from '../../common/context.js';
import { AppError, found } from '../../common/errors.js';
import { Can, Ev, Limit, Me, Page, Public, SignedIn, uuid, zDate, zod, zText } from '../../common/http.js';
import type { Database } from '../../db/client.js';
import { announcements, contentReports, emailTemplates, events, files, mediaAlbums, mediaComments, mediaItems, mediaLikes, mediaTags, memberships, notifications, teams, users } from '../../db/schema/index.js';
import { AuditService } from '../../infra/audit.service.js';
import { FilesService } from '../../infra/files.service.js';
import { MailService } from '../../infra/mail.service.js';
import { MAIL_TEMPLATES, type MailTemplateKey } from '../../infra/mail.templates.js';
import { NotifyService } from '../../infra/notify.service.js';
import { DB } from '../../infra/tokens.js';

const Announcement = z.strictObject({ title: zText(140, 3), body: zText(5000, 3), targetRoles: z.array(z.enum(EVENT_ROLE)).min(1, 'En az bir rol seçin.'), publishAt: zDate, sendEmail: z.boolean() });
const Template = z.strictObject({ subject: zText(200), body: zText(5000) });
const MediaQuery = Page.extend({ albumId: z.uuid().optional(), day: z.iso.date().optional() });
const MediaInput = z.object({ caption: zText(500, 0).default(''), altText: zText(200, 0).default(''), visibility: z.enum(VISIBILITY), albumId: z.union([z.uuid(), z.literal('').transform(() => undefined)]).optional(), teamIds: z.string().default('').transform((v) => v.split(',').filter(Boolean)).pipe(z.array(z.uuid()).max(10)), userIds: z.string().default('').transform((v) => v.split(',').filter(Boolean)).pipe(z.array(z.uuid()).max(20)) });
const Comment = z.strictObject({ body: zText(600) });
const Report = z.strictObject({ reason: zText(500, 5), commentId: z.uuid().nullable().default(null) });
const Moderate = z.strictObject({ moderation: z.enum(MODERATION) });
const ReadBody = z.strictObject({ ids: z.array(z.uuid()).max(200).optional() });

@Injectable()
export class CommunityService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(FilesService) private readonly files: FilesService,
    @Inject(MailService) private readonly mail: MailService,
    @Inject(NotifyService) private readonly notify: NotifyService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  // ── Duyuru ve bildirim ──────────────────────────────────────────────────
  async announcements(event: EventRow) {
    return this.db.select().from(announcements).where(eq(announcements.eventId, event.id)).orderBy(desc(announcements.publishAt));
  }

  async announce(event: EventRow, me: AuthUser, body: z.infer<typeof Announcement>): Promise<void> {
    await this.db.insert(announcements).values({ ...body, eventId: event.id, createdBy: me.id });
    await this.dispatchDue();
  }

  async cancelAnnouncement(event: EventRow, id: string): Promise<void> {
    const [row] = await this.db.delete(announcements).where(and(eq(announcements.id, id), eq(announcements.eventId, event.id), isNull(announcements.dispatchedAt))).returning();
    if (!row) throw new AppError('CONFLICT', { message: 'Yayınlanmış duyuru silinemez.' });
  }

  /** Zamanı gelen duyuruları dağıtır. Koşullu UPDATE sayesinde aynı duyuru iki kez gönderilmez. */
  async dispatchDue(): Promise<number> {
    const due = await this.db.select({ id: announcements.id }).from(announcements).where(and(isNull(announcements.dispatchedAt), lte(announcements.publishAt, new Date())));
    for (const { id } of due) {
      await this.db.transaction(async (tx) => {
        const [a] = await tx.update(announcements).set({ dispatchedAt: new Date() }).where(and(eq(announcements.id, id), isNull(announcements.dispatchedAt))).returning();
        if (!a?.eventId) return;
        const [event] = await tx.select().from(events).where(eq(events.id, a.eventId));
        const people = await this.notify.recipients(tx, a.eventId, a.targetRoles);
        await this.notify.users(tx, people.map((p) => p.id), { title: a.title, body: a.body, link: `/panel/${event!.slug}` });
        if (a.sendEmail) for (const p of people) await this.mail.queue(tx, { to: p.email, template: 'announcement', eventId: a.eventId, dedupeKey: `announcement:${a.id}:${p.id}`, vars: { ad: p.fullName, etkinlik: event!.name, baslik: a.title, metin: a.body } });
      });
    }
    return due.length;
  }

  async notifications(me: AuthUser) {
    const items = await this.db.select().from(notifications).where(eq(notifications.userId, me.id)).orderBy(desc(notifications.createdAt)).limit(50);
    const [unread] = await this.db.select({ n: count() }).from(notifications).where(and(eq(notifications.userId, me.id), isNull(notifications.readAt)));
    return { items, unread: unread!.n };
  }

  async markRead(me: AuthUser, ids?: string[]): Promise<void> {
    await this.db.update(notifications).set({ readAt: new Date() }).where(and(eq(notifications.userId, me.id), isNull(notifications.readAt), ids ? inArray(notifications.id, ids.length ? ids : ['00000000-0000-0000-0000-000000000000']) : undefined));
  }

  async templates(event: EventRow) {
    const custom = await this.db.select().from(emailTemplates).where(eq(emailTemplates.eventId, event.id));
    return Object.entries(MAIL_TEMPLATES).filter(([key]) => !key.startsWith('auth.')).map(([key, t]) => {
      const own = custom.find((c) => c.key === key);
      return { key, label: t.label, vars: t.vars, subject: own?.subject ?? t.subject, body: own?.body ?? t.body, isCustom: Boolean(own) };
    });
  }

  async saveTemplate(event: EventRow, key: string, body: z.infer<typeof Template>): Promise<void> {
    if (!(key in MAIL_TEMPLATES) || key.startsWith('auth.')) throw new AppError('NOT_FOUND');
    const allowed = new Set<string>(MAIL_TEMPLATES[key as MailTemplateKey].vars);
    const unknown = [...`${body.subject} ${body.body}`.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]!).filter((v) => !allowed.has(v));
    if (unknown.length) throw new AppError('VALIDATION', { fields: { body: `Bilinmeyen değişken: ${unknown.join(', ')}` } });
    await this.db.insert(emailTemplates).values({ ...body, key, eventId: event.id }).onConflictDoUpdate({ target: [emailTemplates.eventId, emailTemplates.key], set: body });
  }

  async resetTemplate(event: EventRow, key: string): Promise<void> {
    await this.db.delete(emailTemplates).where(and(eq(emailTemplates.eventId, event.id), eq(emailTemplates.key, key)));
  }

  // ── Medya ───────────────────────────────────────────────────────────────
  private async mediaPage(where: SQL | undefined, query: z.infer<typeof Page>, me?: AuthUser) {
    const rows = await this.db.select({
      id: mediaItems.id, kind: mediaItems.kind, caption: mediaItems.caption, altText: mediaItems.altText, visibility: mediaItems.visibility, moderation: mediaItems.moderation, createdAt: mediaItems.createdAt, album: mediaAlbums.title, uploader: users.fullName, uploaderId: mediaItems.uploaderId,
      likes: sql<number>`(select count(*)::int from media_likes l where l.item_id = ${mediaItems}.id)`, likedByMe: me ? sql<boolean>`exists (select 1 from media_likes l where l.item_id = ${mediaItems}.id and l.user_id = ${me.id})` : sql<boolean>`false`,
    }).from(mediaItems).leftJoin(users, eq(users.id, mediaItems.uploaderId)).leftJoin(mediaAlbums, eq(mediaAlbums.id, mediaItems.albumId)).where(where).orderBy(desc(mediaItems.createdAt)).limit(query.pageSize).offset((query.page - 1) * query.pageSize);
    const [total] = await this.db.select({ n: count() }).from(mediaItems).where(where);
    const ids = rows.map((r) => r.id);
    const comments = ids.length ? await this.db.select({ id: mediaComments.id, itemId: mediaComments.itemId, body: mediaComments.body, createdAt: mediaComments.createdAt, author: users.fullName }).from(mediaComments).innerJoin(users, eq(users.id, mediaComments.authorId)).where(and(inArray(mediaComments.itemId, ids), eq(mediaComments.moderation, 'VISIBLE'))).orderBy(mediaComments.createdAt) : [];
    const tags = ids.length ? await this.db.select({ itemId: mediaTags.itemId, team: teams.name, user: users.fullName }).from(mediaTags).leftJoin(teams, eq(teams.id, mediaTags.teamId)).leftJoin(users, eq(users.id, mediaTags.userId)).where(inArray(mediaTags.itemId, ids)) : [];
    return { items: rows.map((r) => ({ ...r, comments: comments.filter((c) => c.itemId === r.id), tags: tags.filter((t) => t.itemId === r.id).map((t) => t.team ?? t.user) })), total: total!.n, page: query.page, pageSize: query.pageSize };
  }

  async list(event: EventRow, me: AuthUser, query: z.infer<typeof MediaQuery>) {
    const day = query.day ? new Date(`${query.day}T00:00:00+03:00`) : undefined;
    const albums = await this.db.select().from(mediaAlbums).where(eq(mediaAlbums.eventId, event.id)).orderBy(mediaAlbums.title);
    const where = and(eq(mediaItems.eventId, event.id), me.can(event.id, 'media.moderate') ? sql`${mediaItems.moderation} <> 'REMOVED'` : eq(mediaItems.moderation, 'VISIBLE'), query.albumId ? eq(mediaItems.albumId, query.albumId) : undefined, day ? and(gte(mediaItems.createdAt, day), lt(mediaItems.createdAt, new Date(day.getTime() + 86_400_000))) : undefined);
    return { ...(await this.mediaPage(where, query, me)), albums };
  }

  /** Herkese açık galeri ve canlı duvar: yalnızca PUBLIC görünürlükte ve moderasyondan geçmiş içerik. */
  async publicMedia(slug: string, query: z.infer<typeof Page>) {
    const event = found((await this.db.select({ id: events.id }).from(events).where(and(eq(events.slug, slug), inArray(events.status, ['PUBLISHED', 'ARCHIVED']))))[0]);
    const page = await this.mediaPage(and(eq(mediaItems.eventId, event.id), eq(mediaItems.moderation, 'VISIBLE'), eq(mediaItems.visibility, 'PUBLIC')), query);
    return { ...page, items: page.items.map(({ uploaderId: _u, moderation: _m, visibility: _v, likedByMe: _l, ...item }) => item) };
  }

  async upload(event: EventRow, me: AuthUser, body: z.infer<typeof MediaInput>, upload: Express.Multer.File | undefined) {
    if (body.albumId) found((await this.db.select().from(mediaAlbums).where(and(eq(mediaAlbums.id, body.albumId), eq(mediaAlbums.eventId, event.id))))[0]);
    const file = await this.files.store(upload, { kind: 'media', bucket: 'PRIVATE', ownerId: me.id, maxMb: 100, quotaMb: event.settings.storage.userQuotaMb });
    return this.db.transaction(async (tx) => {
      const [item] = await tx.insert(mediaItems).values({ eventId: event.id, uploaderId: me.id, fileId: file.id, kind: file.mime.startsWith('video/') ? 'VIDEO' : 'PHOTO', caption: body.caption, altText: body.altText || body.caption, visibility: body.visibility, albumId: body.albumId }).returning();
      const teamRows = body.teamIds.length ? await tx.select({ id: teams.id }).from(teams).where(and(eq(teams.eventId, event.id), inArray(teams.id, body.teamIds))) : [];
      const userRows = body.userIds.length ? await tx.selectDistinct({ id: memberships.userId }).from(memberships).where(and(eq(memberships.eventId, event.id), inArray(memberships.userId, body.userIds), isNull(memberships.revokedAt))) : [];
      const tags = [...teamRows.map((t) => ({ itemId: item!.id, teamId: t.id })), ...userRows.map((u) => ({ itemId: item!.id, userId: u.id }))];
      if (tags.length) await tx.insert(mediaTags).values(tags);
      return { id: item!.id };
    });
  }

  async file(me: AuthUser | undefined, id: string) {
    const [row] = await this.db.select({ item: mediaItems, file: files }).from(mediaItems).innerJoin(files, eq(files.id, mediaItems.fileId)).where(eq(mediaItems.id, id));
    const { item, file } = found(row);
    const moderator = me?.can(item.eventId, 'media.moderate') ?? false;
    const visible = item.moderation === 'VISIBLE' && (item.visibility === 'PUBLIC' || (me?.can(item.eventId, 'media.view') ?? false));
    if (!visible && !(moderator && item.moderation !== 'REMOVED')) throw new AppError('NOT_FOUND');
    return file;
  }

  private async item(event: EventRow, id: string) {
    return found((await this.db.select().from(mediaItems).where(and(eq(mediaItems.id, id), eq(mediaItems.eventId, event.id), sql`${mediaItems.moderation} <> 'REMOVED'`)))[0]);
  }

  async like(event: EventRow, me: AuthUser, id: string): Promise<void> {
    await this.item(event, id);
    const removed = await this.db.delete(mediaLikes).where(and(eq(mediaLikes.itemId, id), eq(mediaLikes.userId, me.id))).returning();
    if (!removed.length) await this.db.insert(mediaLikes).values({ itemId: id, userId: me.id }).onConflictDoNothing();
  }

  async comment(event: EventRow, me: AuthUser, id: string, body: string): Promise<void> {
    await this.item(event, id);
    await this.db.insert(mediaComments).values({ itemId: id, authorId: me.id, body });
  }

  async report(event: EventRow, me: AuthUser, id: string, body: z.infer<typeof Report>): Promise<void> {
    await this.item(event, id);
    if (body.commentId) found((await this.db.select().from(mediaComments).where(and(eq(mediaComments.id, body.commentId), eq(mediaComments.itemId, id))))[0]);
    await this.db.transaction(async (tx) => {
      await tx.insert(contentReports).values({ itemId: id, commentId: body.commentId, reporterId: me.id, reason: body.reason }).onConflictDoNothing();
      await this.notify.roles(tx, event.id, ['ORGANIZER'], { title: 'İçerik bildirildi', body: body.reason, link: `/panel/${event.slug}/medya` });
    });
  }

  async reports(event: EventRow) {
    return (await this.db.execute(sql`select r.id, r.reason, r.status, r.created_at as "createdAt", r.item_id as "itemId", r.comment_id as "commentId", c.body as comment, i.caption, i.moderation, u.full_name as reporter
      from content_reports r join media_items i on i.id = r.item_id left join media_comments c on c.id = r.comment_id join users u on u.id = r.reporter_id where i.event_id = ${event.id} order by r.status = 'OPEN' desc, r.created_at desc limit 100`)).rows;
  }

  /** Kararı uygular ve o içerikle ilgili açık bildirimleri kapatır. */
  async moderate(event: EventRow, me: AuthUser, id: string, status: (typeof MODERATION)[number], commentId?: string): Promise<void> {
    await this.item(event, id);
    await this.db.transaction(async (tx) => {
      if (commentId) found((await tx.update(mediaComments).set({ moderation: status }).where(and(eq(mediaComments.id, commentId), eq(mediaComments.itemId, id))).returning())[0]);
      else await tx.update(mediaItems).set({ moderation: status }).where(eq(mediaItems.id, id));
      await tx.update(contentReports).set({ status: status === 'VISIBLE' ? 'DISMISSED' : 'ACTIONED', resolvedBy: me.id }).where(and(eq(contentReports.itemId, id), eq(contentReports.status, 'OPEN'), commentId ? eq(contentReports.commentId, commentId) : isNull(contentReports.commentId)));
      await this.audit.record(tx, { action: 'media.moderated', entityType: commentId ? 'media_comment' : 'media_item', entityId: commentId ?? id, eventId: event.id, detail: { status } });
    });
  }

  async addAlbum(event: EventRow, title: string): Promise<void> {
    await this.db.insert(mediaAlbums).values({ eventId: event.id, title });
  }
}

@Controller()
export class CommunityController {
  constructor(@Inject(CommunityService) private readonly service: CommunityService, @Inject(FilesService) private readonly files: FilesService) {}

  @Get('events/:event/announcements') @Can('announcement.manage')
  announcements(@Ev() event: EventRow) { return this.service.announcements(event); }
  @Post('events/:event/announcements') @Can('announcement.manage') @HttpCode(204)
  announce(@Ev() event: EventRow, @Me() me: AuthUser, @Body(zod(Announcement)) body: z.infer<typeof Announcement>) { return this.service.announce(event, me, body); }
  @Delete('events/:event/announcements/:id') @Can('announcement.manage') @HttpCode(204)
  cancel(@Ev() event: EventRow, @Param('id', uuid) id: string) { return this.service.cancelAnnouncement(event, id); }

  @Get('events/:event/mail-templates') @Can('announcement.manage')
  templates(@Ev() event: EventRow) { return this.service.templates(event); }
  @Put('events/:event/mail-templates/:key') @Can('announcement.manage') @HttpCode(204)
  saveTemplate(@Ev() event: EventRow, @Param('key') key: string, @Body(zod(Template)) body: z.infer<typeof Template>) { return this.service.saveTemplate(event, key, body); }
  @Delete('events/:event/mail-templates/:key') @Can('announcement.manage') @HttpCode(204)
  resetTemplate(@Ev() event: EventRow, @Param('key') key: string) { return this.service.resetTemplate(event, key); }

  @Get('me/notifications') @SignedIn()
  notifications(@Me() me: AuthUser) { return this.service.notifications(me); }
  @Post('me/notifications/read') @SignedIn() @HttpCode(204)
  read(@Me() me: AuthUser, @Body(zod(ReadBody)) body: z.infer<typeof ReadBody>) { return this.service.markRead(me, body.ids); }

  @Get('events/:event/media') @Can('media.view')
  media(@Ev() event: EventRow, @Me() me: AuthUser, @Query(zod(MediaQuery)) query: z.infer<typeof MediaQuery>) { return this.service.list(event, me, query); }
  @Post('events/:event/media') @Can('media.post') @Limit(30, 600) @UseInterceptors(FileInterceptor('file'))
  upload(@Ev() event: EventRow, @Me() me: AuthUser, @Body(zod(MediaInput)) body: z.infer<typeof MediaInput>, @UploadedFile() file: Express.Multer.File | undefined) { return this.service.upload(event, me, body, file); }
  @Post('events/:event/media/:id/like') @Can('media.post') @HttpCode(204)
  like(@Ev() event: EventRow, @Me() me: AuthUser, @Param('id', uuid) id: string) { return this.service.like(event, me, id); }
  @Post('events/:event/media/:id/comments') @Can('media.post') @Limit(30, 600) @HttpCode(204)
  comment(@Ev() event: EventRow, @Me() me: AuthUser, @Param('id', uuid) id: string, @Body(zod(Comment)) body: z.infer<typeof Comment>) { return this.service.comment(event, me, id, body.body); }
  @Post('events/:event/media/:id/report') @Can('media.view') @HttpCode(204)
  report(@Ev() event: EventRow, @Me() me: AuthUser, @Param('id', uuid) id: string, @Body(zod(Report)) body: z.infer<typeof Report>) { return this.service.report(event, me, id, body); }
  @Get('events/:event/media-reports') @Can('media.moderate')
  reports(@Ev() event: EventRow) { return this.service.reports(event); }
  @Put('events/:event/media/:id/moderation') @Can('media.moderate') @HttpCode(204)
  moderate(@Ev() event: EventRow, @Me() me: AuthUser, @Param('id', uuid) id: string, @Body(zod(Moderate)) body: z.infer<typeof Moderate>) { return this.service.moderate(event, me, id, body.moderation); }
  @Put('events/:event/media/:id/comments/:commentId/moderation') @Can('media.moderate') @HttpCode(204)
  moderateComment(@Ev() event: EventRow, @Me() me: AuthUser, @Param('id', uuid) id: string, @Param('commentId', uuid) commentId: string, @Body(zod(Moderate)) body: z.infer<typeof Moderate>) { return this.service.moderate(event, me, id, body.moderation, commentId); }
  @Post('events/:event/albums') @Can('media.moderate') @HttpCode(204)
  album(@Ev() event: EventRow, @Body(zod(z.strictObject({ title: zText(80) }))) body: { title: string }) { return this.service.addAlbum(event, body.title); }

  @Get('public/events/:slug/media') @Public()
  publicMedia(@Param('slug') slug: string, @Query(zod(Page)) query: z.infer<typeof Page>) { return this.service.publicMedia(slug, query); }
  @Get('media/:id/file') @Public()
  async file(@Me() me: AuthUser | undefined, @Param('id', uuid) id: string, @Query('thumb') thumb: string | undefined, @Res() res: Response) { this.files.send(res, await this.service.file(me, id), { inline: true, thumb: thumb === '1' }); }
  /** Yalnızca PUBLIC alandaki dosyalar: logo, kapak, ekran görüntüsü. */
  @Get('files/:id') @Public()
  async publicFile(@Param('id', uuid) id: string, @Query('thumb') thumb: string | undefined, @Res() res: Response) {
    const file = await this.files.find(id);
    if (file?.bucket !== 'PUBLIC') throw new AppError('NOT_FOUND');
    this.files.send(res, file, { thumb: thumb === '1' });
  }
}

@Module({ controllers: [CommunityController], providers: [CommunityService], exports: [CommunityService] })
export class CommunityModule {}
