import { Inject, Injectable } from '@nestjs/common';
import { and, asc, count, desc, eq, exists, gt, ilike, inArray, ne, notExists, or, sql, type SQL } from 'drizzle-orm';
import type { z } from 'zod';
import type { AuthUser, EventRow } from '../../common/context.js';
import { AppError, found } from '../../common/errors.js';
import type { Paged } from '../../common/http.js';
import type { Database } from '../../db/client.js';
import { applicationReviews, applications, departments, events, faculties, formFields, reviewCriteria, reviewScores, selectionResults, users } from '../../db/schema/index.js';
import { AuditService } from '../../infra/audit.service.js';
import { FilesService } from '../../infra/files.service.js';
import { DB } from '../../infra/tokens.js';
import type { ApplicationQuery, CriteriaBody, FieldsBody, ReviewBody } from './applications.dto.js';
import { GithubService } from './github.service.js';
import { priorityBonus, round2, weightsValid } from './scoring.js';

const maskStudentNo = (no: string) => `${no.slice(0, 4)}•••••${no.slice(-3)}`;

@Injectable()
export class ReviewService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(FilesService) private readonly files: FilesService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(GithubService) private readonly githubApi: GithubService,
  ) {}

  /** Gönderilmiş değerlendirmelerin ortalama ağırlıklı puanı (0–100); tek sorguda, veritabanında hesaplanır. */
  scoreSql(): SQL<number | null> {
    return sql<number | null>`(select avg(t.total) from (
      select sum(rs.score / rc.max_score * rc.weight) as total from application_reviews ar
      join review_scores rs on rs.review_id = ar.id join review_criteria rc on rc.id = rs.criterion_id
      where ar.application_id = ${applications}.id and ar.status = 'SUBMITTED' group by ar.id) t)::float`;
  }

  async list(event: EventRow, me: AuthUser, query: ApplicationQuery): Promise<Paged<unknown> & { progress: unknown }> {
    const myReview = this.db.select({ x: sql`1` }).from(applicationReviews)
      .where(and(eq(applicationReviews.applicationId, applications.id), eq(applicationReviews.reviewerId, me.id), eq(applicationReviews.status, 'SUBMITTED')));
    const term = `%${query.q.replace(/[%_\\]/g, '\\$&')}%`;
    const years = event.settings.selection.priorityClassYears;
    const where = and(
      eq(applications.eventId, event.id), query.status ? eq(applications.status, query.status) : ne(applications.status, 'WITHDRAWN'),
      query.category ? eq(applications.category, query.category) : undefined, query.classYear ? eq(applications.classYear, query.classYear) : undefined,
      query.departmentId ? eq(applications.departmentId, query.departmentId) : undefined,
      query.priority && years.length ? inArray(applications.classYear, years) : undefined,
      query.priorRejected ? gt(applications.priorRejections, 0) : undefined, query.unreviewedByMe ? notExists(myReview) : undefined,
      query.q ? or(ilike(applications.fullName, term), ilike(applications.studentNo, term)) : undefined,
    );
    // Etkinliğin bütün puanları bir kez toplanır; satır başına alt sorgu 2.000 başvuruda iki kat yavaştı (docs/olcumler).
    const totals = this.db.select({ applicationId: applicationReviews.applicationId, total: sql<number>`sum(${reviewScores.score} / ${reviewCriteria.maxScore} * ${reviewCriteria.weight})`.as('total') })
      .from(applicationReviews).innerJoin(applications, eq(applications.id, applicationReviews.applicationId)).innerJoin(reviewScores, eq(reviewScores.reviewId, applicationReviews.id)).innerJoin(reviewCriteria, eq(reviewCriteria.id, reviewScores.criterionId))
      .where(and(eq(applications.eventId, event.id), eq(applicationReviews.status, 'SUBMITTED'))).groupBy(applicationReviews.id).as('totals');
    const scores = this.db.select({ applicationId: totals.applicationId, score: sql<number>`avg(${totals.total})::float`.as('score') }).from(totals).groupBy(totals.applicationId).as('scores');
    const score = scores.score;
    const order = { score: [sql`${score} desc nulls last`, desc(applications.gpa)], gpa: [desc(applications.gpa)], name: [asc(applications.fullName)], submitted: [desc(applications.submittedAt)] }[query.sort];
    const rows = await this.db.select({
      id: applications.id, fullName: applications.fullName, studentNo: applications.studentNo, category: applications.category, classYear: applications.classYear, gpa: applications.gpa,
      department: departments.name, status: applications.status, priorRejections: applications.priorRejections, submittedAt: applications.submittedAt, score,
      reviewedByMe: sql<boolean>`exists ${myReview}`, list: selectionResults.list, rank: selectionResults.rank, isManual: selectionResults.isManual,
    }).from(applications).innerJoin(departments, eq(departments.id, applications.departmentId)).leftJoin(selectionResults, eq(selectionResults.applicationId, applications.id))
      .leftJoin(scores, eq(scores.applicationId, applications.id)).where(where).orderBy(...order, asc(applications.id)).limit(query.pageSize).offset((query.page - 1) * query.pageSize);
    const [total] = await this.db.select({ n: count() }).from(applications).where(where);
    const base = and(eq(applications.eventId, event.id), ne(applications.status, 'WITHDRAWN'));
    const [all] = await this.db.select({ n: count() }).from(applications).where(base);
    const [mine] = await this.db.select({ n: count() }).from(applications).where(and(base, exists(myReview)));
    return {
      items: rows.map((r) => ({ ...r, studentNo: maskStudentNo(r.studentNo), score: r.score === null ? null : round2(r.score), isPriority: years.includes(r.classYear), bonus: priorityBonus(r, event.settings.selection) })),
      total: total!.n, page: query.page, pageSize: query.pageSize, progress: { reviewed: mine!.n, total: all!.n },
    };
  }

  private async application(event: EventRow, id: string) {
    return found((await this.db.select().from(applications).where(and(eq(applications.id, id), eq(applications.eventId, event.id))))[0]);
  }

  async detail(event: EventRow, me: AuthUser, id: string) {
    const app = await this.application(event, id);
    const [department] = await this.db.select({ department: departments.name, faculty: faculties.name }).from(departments)
      .innerJoin(faculties, eq(faculties.id, departments.facultyId)).where(eq(departments.id, app.departmentId));
    const criteria = await this.criteria(event);
    const fields = await this.db.select().from(formFields).where(eq(formFields.eventId, event.id)).orderBy(formFields.sortOrder);
    const reviews = await this.db.select({ review: applicationReviews, reviewer: users.fullName }).from(applicationReviews)
      .innerJoin(users, eq(users.id, applicationReviews.reviewerId)).where(eq(applicationReviews.applicationId, id));
    const scores = reviews.length ? await this.db.select().from(reviewScores).where(inArray(reviewScores.reviewId, reviews.map((r) => r.review.id))) : [];
    const withScores = reviews.map(({ review, reviewer }) => ({
      id: review.id, reviewer, isMine: review.reviewerId === me.id, status: review.status, privateNote: review.privateNote, submittedAt: review.submittedAt,
      scores: Object.fromEntries(scores.filter((s) => s.reviewId === review.id).map((s) => [s.criterionId, s.score])),
    }));
    const history = await this.db.select({ event: events.name, year: events.year, status: applications.status }).from(applications)
      .innerJoin(events, eq(events.id, applications.eventId)).where(and(eq(applications.studentNo, app.studentNo), ne(applications.eventId, event.id))).orderBy(desc(events.year));
    const transcript = app.transcriptFileId ? await this.files.find(app.transcriptFileId) : undefined;
    const [selection] = await this.db.select().from(selectionResults).where(eq(selectionResults.applicationId, id));
    return {
      ...app, ...department, criteria, history, selection: selection ?? null, bonus: priorityBonus(app, event.settings.selection),
      answers: fields.filter((f) => app.answers[f.key] !== undefined).map((f) => ({ label: f.label, value: app.answers[f.key] })),
      transcript: transcript ? { name: transcript.originalName, sizeBytes: transcript.sizeBytes } : null,
      myReview: withScores.find((r) => r.isMine) ?? null,
      // Bağımsız değerlendirme: diğer organizatörlerin puanı, kendi değerlendirmeni gönderdikten sonra görünür.
      otherReviews: withScores.some((r) => r.isMine && r.status === 'SUBMITTED') ? withScores.filter((r) => !r.isMine && r.status === 'SUBMITTED') : [],
      otherReviewCount: withScores.filter((r) => !r.isMine && r.status === 'SUBMITTED').length,
    };
  }

  async transcript(event: EventRow, id: string) {
    const app = await this.application(event, id);
    const file = found(app.transcriptFileId ? await this.files.find(app.transcriptFileId) : undefined);
    await this.audit.record(this.db, { action: 'transcript.viewed', entityType: 'application', entityId: id, eventId: event.id });
    return file;
  }

  async github(event: EventRow, id: string) {
    const app = await this.application(event, id);
    return app.githubUsername ? this.githubApi.profile(app.githubUsername) : { status: 'not_found' as const };
  }

  async saveReview(event: EventRow, me: AuthUser, id: string, body: z.infer<typeof ReviewBody>): Promise<void> {
    const app = await this.application(event, id);
    if (app.applicantId === me.id) throw new AppError('FORBIDDEN', { message: 'Kendi başvurunuzu değerlendiremezsiniz.' });
    const criteria = await this.criteria(event);
    const fields: Record<string, string> = {};
    for (const c of criteria) {
      const score = body.scores[c.id];
      if (score === undefined ? body.submit : score > c.maxScore) fields[`scores.${c.id}`] = `0–${c.maxScore} arası bir puan verin.`;
    }
    if (Object.keys(body.scores).some((key) => !criteria.some((c) => c.id === key))) fields._ = 'Bilinmeyen kriter.';
    if (Object.keys(fields).length) throw new AppError('VALIDATION', { fields });
    await this.db.transaction(async (tx) => {
      if (await this.selectionAnnounced(event.id)) throw new AppError('CONFLICT', { message: 'Seçim sonuçları gönderildiği için puanlar değiştirilemez.' });
      const values = { privateNote: body.privateNote, status: body.submit ? 'SUBMITTED' as const : 'DRAFT' as const, submittedAt: body.submit ? new Date() : null };
      const [review] = await tx.insert(applicationReviews).values({ applicationId: id, reviewerId: me.id, ...values })
        .onConflictDoUpdate({ target: [applicationReviews.applicationId, applicationReviews.reviewerId], set: values }).returning();
      await tx.delete(reviewScores).where(eq(reviewScores.reviewId, review!.id));
      const rows = Object.entries(body.scores).map(([criterionId, score]) => ({ reviewId: review!.id, criterionId, score }));
      if (rows.length) await tx.insert(reviewScores).values(rows);
    });
  }

  private async selectionAnnounced(eventId: string): Promise<boolean> {
    const result = await this.db.execute(sql`select 1 from invitations i join applications a on a.id = i.application_id where a.event_id = ${eventId} limit 1`);
    return result.rows.length > 0;
  }

  async criteria(event: EventRow) {
    return this.db.select().from(reviewCriteria).where(eq(reviewCriteria.eventId, event.id)).orderBy(reviewCriteria.sortOrder);
  }

  async replaceCriteria(event: EventRow, body: z.infer<typeof CriteriaBody>): Promise<void> {
    if (!weightsValid(body.criteria.map((c) => c.weight))) throw new AppError('WEIGHTS_INVALID');
    await this.db.transaction(async (tx) => {
      const [used] = await tx.select({ id: applicationReviews.id }).from(applicationReviews).innerJoin(applications, eq(applications.id, applicationReviews.applicationId)).where(eq(applications.eventId, event.id)).limit(1);
      if (used) throw new AppError('CRITERIA_LOCKED');
      await tx.delete(reviewCriteria).where(eq(reviewCriteria.eventId, event.id));
      await tx.insert(reviewCriteria).values(body.criteria.map((c, sortOrder) => ({ ...c, sortOrder, eventId: event.id })));
      await this.audit.record(tx, { action: 'review_criteria.changed', entityType: 'event', entityId: event.id, eventId: event.id });
    });
  }

  async fields(event: EventRow) {
    return this.db.select().from(formFields).where(eq(formFields.eventId, event.id)).orderBy(formFields.sortOrder);
  }

  /** Listeden çıkarılan alan silinmez, pasifleştirilir; eski cevaplar okunabilir kalır. */
  async replaceFields(event: EventRow, body: z.infer<typeof FieldsBody>): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.update(formFields).set({ isActive: false }).where(eq(formFields.eventId, event.id));
      for (const [sortOrder, f] of body.fields.entries()) {
        const set = { label: f.label, type: f.type, isRequired: f.isRequired, options: f.options, isActive: f.isActive, sortOrder };
        await tx.insert(formFields).values({ ...set, key: f.key, eventId: event.id }).onConflictDoUpdate({ target: [formFields.eventId, formFields.key], set });
      }
      await this.audit.record(tx, { action: 'form_fields.changed', entityType: 'event', entityId: event.id, eventId: event.id });
    });
  }
}
