import { EventSettings, type PhaseType, type ThemeLayout, type ThemeTokens } from '@gj/shared';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, inArray, isNull, max, sql } from 'drizzle-orm';
import type { AuthUser, EventRow } from '../../common/context.js';
import { AppError, found } from '../../common/errors.js';
import type { Database, Executor } from '../../db/client.js';
import {
  awardCategories, certificateTemplates, creativeDefs, eventPhases, events, eventThemes, faqItems, feeTariffs, formFields, juryCriteria, memberships, quotas, reviewCriteria,
} from '../../db/schema/index.js';
import { AuditService } from '../../infra/audit.service.js';
import { FilesService } from '../../infra/files.service.js';
import { DB } from '../../infra/tokens.js';
import { datesFrom, insertDefaults, settingsFor } from './event-defaults.js';
import type { EventPatch, NewEvent, PhaseInput } from './events.dto.js';

/** Yıl farkı kadar kaydırır; ISO metin ve Date alanlarında aynı kural geçerlidir. */
export function shiftYears(date: Date, years: number): Date {
  const next = new Date(date);
  next.setUTCFullYear(next.getUTCFullYear() + years);
  return next;
}

@Injectable()
export class EventsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(FilesService) private readonly files: FilesService,
  ) {}

  async listAll() {
    return this.db.select({ id: events.id, slug: events.slug, name: events.name, year: events.year, status: events.status, createdAt: events.createdAt })
      .from(events).orderBy(desc(events.year), desc(events.createdAt));
  }

  async create(me: AuthUser, body: NewEvent) {
    return this.db.transaction(async (tx) => {
      const dates = datesFrom(new Date(Date.now() + 7 * 86_400_000));
      const [event] = await tx.insert(events).values({ slug: body.slug, name: body.name, year: body.year, settings: settingsFor(dates), copiedFromId: body.copyFromId }).returning();
      if (body.copyFromId) await this.copyConfiguration(tx, body.copyFromId, event!, me.id);
      else await insertDefaults(tx, event!.id, dates, me.id);
      await tx.insert(memberships).values({ eventId: event!.id, userId: me.id, role: 'ORGANIZER', grantedBy: me.id });
      await this.audit.record(tx, { action: 'event.created', entityType: 'event', entityId: event!.id, eventId: event!.id, detail: { copiedFrom: body.copyFromId ?? null } });
      return { id: event!.id, slug: event!.slug };
    });
  }

  /** Yalnızca yapılandırma kopyalanır; kişi, başvuru, takım ve puan gibi kayıtlar kopyalanmaz. */
  private async copyConfiguration(tx: Executor, sourceId: string, target: EventRow, userId: string): Promise<void> {
    const source = found((await tx.select().from(events).where(eq(events.id, sourceId)))[0]);
    const years = target.year - source.year;
    const iso = (value: string) => shiftYears(new Date(value), years).toISOString();
    const s = source.settings;
    await tx.update(events).set({
      summary: source.summary, descriptionMd: source.descriptionMd, rulesMd: source.rulesMd, location: source.location, contactEmail: source.contactEmail,
      settings: {
        ...s, jam: { ...s.jam, submissionDeadline: iso(s.jam.submissionDeadline), creativeDeadline: iso(s.jam.creativeDeadline) },
        results: { ...s.results, publishAt: iso(s.results.publishAt) }, voting: { ...s.voting, opensAt: iso(s.voting.opensAt), closesAt: iso(s.voting.closesAt) },
      },
    }).where(eq(events.id, target.id));

    const phases = await tx.select().from(eventPhases).where(eq(eventPhases.eventId, sourceId));
    if (phases.length) await tx.insert(eventPhases).values(phases.map((p) => ({ eventId: target.id, type: p.type, startsAt: shiftYears(p.startsAt, years), endsAt: shiftYears(p.endsAt, years) })));
    const copied = <T extends { id: string; eventId: string }>(rows: T[]) => rows.map(({ id: _id, eventId: _event, ...rest }) => ({ ...rest, eventId: target.id }));
    const quotaRows = await tx.select().from(quotas).where(eq(quotas.eventId, sourceId));
    if (quotaRows.length) await tx.insert(quotas).values(copied(quotaRows).map((q) => ({ ...q, confirmedCount: 0 })));
    const fields = await tx.select().from(formFields).where(eq(formFields.eventId, sourceId));
    if (fields.length) await tx.insert(formFields).values(copied(fields));
    const review = await tx.select().from(reviewCriteria).where(eq(reviewCriteria.eventId, sourceId));
    if (review.length) await tx.insert(reviewCriteria).values(copied(review));
    const jury = await tx.select().from(juryCriteria).where(eq(juryCriteria.eventId, sourceId));
    if (jury.length) await tx.insert(juryCriteria).values(copied(jury));
    const creative = await tx.select().from(creativeDefs).where(eq(creativeDefs.eventId, sourceId));
    if (creative.length) await tx.insert(creativeDefs).values(copied(creative));
    const awards = await tx.select().from(awardCategories).where(eq(awardCategories.eventId, sourceId));
    if (awards.length) await tx.insert(awardCategories).values(copied(awards));
    const templates = await tx.select().from(certificateTemplates).where(eq(certificateTemplates.eventId, sourceId));
    if (templates.length) await tx.insert(certificateTemplates).values(copied(templates));
    const faq = await tx.select().from(faqItems).where(eq(faqItems.eventId, sourceId));
    if (faq.length) await tx.insert(faqItems).values(copied(faq));
    const tariffs = await tx.select().from(feeTariffs).where(and(eq(feeTariffs.eventId, sourceId), isNull(feeTariffs.userId), isNull(feeTariffs.trainingId)));
    if (tariffs.length) await tx.insert(feeTariffs).values(copied(tariffs));
    const [theme] = await tx.select().from(eventThemes).where(and(eq(eventThemes.eventId, sourceId), inArray(eventThemes.status, ['PUBLISHED', 'FROZEN', 'DRAFT'])))
      .orderBy(sql`${eventThemes.status} = 'DRAFT'`).limit(1);
    if (theme) await tx.insert(eventThemes).values({ eventId: target.id, version: 1, tokens: theme.tokens, layout: theme.layout, logoFileId: theme.logoFileId, coverFileId: theme.coverFileId, createdBy: userId });
  }

  async detail(event: EventRow) {
    const [phases, quotaRows, faq] = await Promise.all([
      this.db.select().from(eventPhases).where(eq(eventPhases.eventId, event.id)).orderBy(eventPhases.startsAt),
      this.db.select().from(quotas).where(eq(quotas.eventId, event.id)).orderBy(quotas.category),
      this.db.select().from(faqItems).where(eq(faqItems.eventId, event.id)).orderBy(faqItems.sortOrder),
    ]);
    return { ...event, phases, quotas: quotaRows, faq };
  }

  async update(event: EventRow, body: EventPatch): Promise<void> {
    await this.db.update(events).set(body).where(eq(events.id, event.id));
  }

  async updateSettings(event: EventRow, settings: EventSettings): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.update(events).set({ settings: EventSettings.parse(settings) }).where(eq(events.id, event.id));
      await this.audit.record(tx, { action: 'event.settings_changed', entityType: 'event', entityId: event.id, eventId: event.id });
    });
  }

  async updatePhases(event: EventRow, phases: PhaseInput[]): Promise<void> {
    const sorted = [...phases].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
    for (const p of phases) if (p.endsAt <= p.startsAt) throw new AppError('VALIDATION', { fields: { [p.type]: 'Bitiş başlangıçtan sonra olmalı.' } });
    const order: PhaseType[] = ['APPLICATION', 'TRAINING', 'JAM', 'RESULTS'];
    if (sorted.some((p, i) => p.type !== order.filter((o) => phases.some((x) => x.type === o))[i])) throw new AppError('VALIDATION', { fields: { _: 'Aşamalar başvuru, eğitim, Jam, sonuç sırasıyla ilerlemeli.' } });
    await this.db.transaction(async (tx) => {
      await tx.delete(eventPhases).where(eq(eventPhases.eventId, event.id));
      await tx.insert(eventPhases).values(phases.map((p) => ({ ...p, eventId: event.id })));
      await this.audit.record(tx, { action: 'event.phases_changed', entityType: 'event', entityId: event.id, eventId: event.id });
    });
  }

  async updateQuotas(event: EventRow, body: Record<'PROGRAMMER' | 'DESIGNER', number>): Promise<void> {
    await this.db.transaction(async (tx) => {
      for (const category of ['PROGRAMMER', 'DESIGNER'] as const) {
        // Onaylanmış katılımcı sayısının altına inilirse CHECK kısıtı reddeder.
        await tx.insert(quotas).values({ eventId: event.id, category, capacity: body[category] })
          .onConflictDoUpdate({ target: [quotas.eventId, quotas.category], set: { capacity: body[category] } });
      }
      await this.audit.record(tx, { action: 'quota.changed', entityType: 'event', entityId: event.id, eventId: event.id, detail: body });
    });
  }

  async replaceFaq(event: EventRow, items: { question: string; answerMd: string }[]): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.delete(faqItems).where(eq(faqItems.eventId, event.id));
      if (items.length) await tx.insert(faqItems).values(items.map((item, sortOrder) => ({ ...item, sortOrder, eventId: event.id })));
    });
  }

  async publish(event: EventRow): Promise<void> {
    if (event.status !== 'DRAFT') throw new AppError('CONFLICT', { message: 'Yalnızca taslak etkinlik yayınlanabilir.' });
    await this.db.transaction(async (tx) => {
      const phases = await tx.select().from(eventPhases).where(eq(eventPhases.eventId, event.id));
      if (phases.length < 4) throw new AppError('CONFLICT', { message: 'Yayınlamadan önce dört aşamanın tarihlerini girin.' });
      const [live] = await tx.select({ id: eventThemes.id }).from(eventThemes).where(and(eq(eventThemes.eventId, event.id), eq(eventThemes.status, 'PUBLISHED')));
      if (!live) await this.publishDraftTheme(tx, event);
      await tx.update(events).set({ status: 'PUBLISHED', publishedAt: new Date() }).where(eq(events.id, event.id));
      await this.audit.record(tx, { action: 'event.published', entityType: 'event', entityId: event.id, eventId: event.id });
    });
  }

  /** Arşivlenen etkinliğin teması dondurulur ve kayıtları salt okunur olur. */
  async archive(event: EventRow): Promise<void> {
    if (event.status !== 'PUBLISHED') throw new AppError('CONFLICT', { message: 'Yalnızca yayındaki etkinlik arşivlenebilir.' });
    if (Date.parse(event.settings.results.publishAt) > Date.now()) throw new AppError('CONFLICT', { message: 'Sonuçlar açıklanmadan etkinlik arşivlenemez.' });
    await this.db.transaction(async (tx) => {
      await tx.update(events).set({ status: 'ARCHIVED', archivedAt: new Date() }).where(eq(events.id, event.id));
      await tx.update(eventThemes).set({ status: 'FROZEN' }).where(and(eq(eventThemes.eventId, event.id), eq(eventThemes.status, 'PUBLISHED')));
      await this.audit.record(tx, { action: 'event.archived', entityType: 'event', entityId: event.id, eventId: event.id });
    });
  }

  // ── Tema ────────────────────────────────────────────────────────────────
  async themes(event: EventRow) {
    return this.db.select().from(eventThemes).where(eq(eventThemes.eventId, event.id)).orderBy(desc(eventThemes.version));
  }

  /** Taslak varsa onu, yoksa yayındaki sürümün kopyasını düzenler. Yayındaki sürüme dokunulmaz (AT-20). */
  private async ensureDraft(tx: Executor, event: EventRow, userId: string) {
    const [draft] = await tx.select().from(eventThemes).where(and(eq(eventThemes.eventId, event.id), eq(eventThemes.status, 'DRAFT'))).for('update');
    if (draft) return draft;
    const [live] = await tx.select().from(eventThemes).where(and(eq(eventThemes.eventId, event.id), eq(eventThemes.status, 'PUBLISHED')));
    const base = found(live);
    const [last] = await tx.select({ v: max(eventThemes.version) }).from(eventThemes).where(eq(eventThemes.eventId, event.id));
    const [created] = await tx.insert(eventThemes).values({
      eventId: event.id, version: (last?.v ?? 0) + 1, tokens: base.tokens, layout: base.layout, logoFileId: base.logoFileId, coverFileId: base.coverFileId, createdBy: userId,
    }).returning();
    return created!;
  }

  async saveDraftTheme(event: EventRow, me: AuthUser, tokens: ThemeTokens, layout: ThemeLayout) {
    return this.db.transaction(async (tx) => {
      const draft = await this.ensureDraft(tx, event, me.id);
      return (await tx.update(eventThemes).set({ tokens, layout }).where(eq(eventThemes.id, draft.id)).returning())[0]!;
    });
  }

  async setThemeImage(event: EventRow, me: AuthUser, slot: 'logo' | 'cover', upload: Express.Multer.File | undefined) {
    const file = await this.files.store(upload, { kind: 'image', bucket: 'PUBLIC', ownerId: me.id, maxMb: 5 });
    return this.db.transaction(async (tx) => {
      const draft = await this.ensureDraft(tx, event, me.id);
      return (await tx.update(eventThemes).set(slot === 'logo' ? { logoFileId: file.id } : { coverFileId: file.id }).where(eq(eventThemes.id, draft.id)).returning())[0]!;
    });
  }

  async publishTheme(event: EventRow): Promise<void> {
    await this.db.transaction(async (tx) => {
      await this.publishDraftTheme(tx, event);
      await this.audit.record(tx, { action: 'theme.published', entityType: 'event', entityId: event.id, eventId: event.id });
    });
  }

  private async publishDraftTheme(tx: Executor, event: EventRow): Promise<void> {
    const [draft] = await tx.select().from(eventThemes).where(and(eq(eventThemes.eventId, event.id), eq(eventThemes.status, 'DRAFT'))).orderBy(asc(eventThemes.version));
    if (!draft) throw new AppError('CONFLICT', { message: 'Yayınlanacak taslak tema yok.' });
    await tx.update(eventThemes).set({ status: 'SUPERSEDED' }).where(and(eq(eventThemes.eventId, event.id), eq(eventThemes.status, 'PUBLISHED')));
    await tx.update(eventThemes).set({ status: 'PUBLISHED', publishedAt: new Date() }).where(eq(eventThemes.id, draft.id));
  }
}
