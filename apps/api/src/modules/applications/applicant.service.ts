import { Inject, Injectable } from '@nestjs/common';
import { and, asc, count, desc, eq, ne, sql } from 'drizzle-orm';
import type { AuthUser, EventRow } from '../../common/context.js';
import { AppError, found } from '../../common/errors.js';
import type { Config } from '../../config.js';
import type { Database, Executor } from '../../db/client.js';
import { applications, departments, eventPhases, events, faculties, formFields, invitations, users } from '../../db/schema/index.js';
import { AuditService } from '../../infra/audit.service.js';
import { FilesService } from '../../infra/files.service.js';
import { MailService } from '../../infra/mail.service.js';
import { CONFIG, DB } from '../../infra/tokens.js';
import { parseAnswers, type ApplicationBody } from './applications.dto.js';

/** Başvuru sahibinin gördüğü alanlar. Organizatör notu ve puanlar burada hiç yer almaz. */
@Injectable()
export class ApplicantService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(CONFIG) private readonly config: Config,
    @Inject(FilesService) private readonly files: FilesService,
    @Inject(MailService) private readonly mail: MailService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  private async publishedEvent(slug: string): Promise<EventRow> {
    return found((await this.db.select().from(events).where(and(eq(events.slug, slug), eq(events.status, 'PUBLISHED'))))[0]);
  }

  /** Süre kontrolü istemci saatine değil veritabanı saatine göre yapılır. */
  private async assertOpen(ex: Executor, eventId: string): Promise<void> {
    const [open] = await ex.select({ id: eventPhases.id }).from(eventPhases)
      .where(and(eq(eventPhases.eventId, eventId), eq(eventPhases.type, 'APPLICATION'), sql`now() between ${eventPhases.startsAt} and ${eventPhases.endsAt}`));
    if (!open) throw new AppError('PHASE_CLOSED', { message: 'Başvuru dönemi açık değil.' });
  }

  async catalog() {
    const rows = await this.db.select({ id: departments.id, name: departments.name, faculty: faculties.name }).from(departments)
      .innerJoin(faculties, eq(faculties.id, departments.facultyId)).where(and(eq(departments.isActive, true), eq(faculties.isActive, true))).orderBy(asc(faculties.name), asc(departments.name));
    return rows;
  }

  async form(slug: string) {
    const event = await this.publishedEvent(slug);
    const [phase] = await this.db.select().from(eventPhases).where(and(eq(eventPhases.eventId, event.id), eq(eventPhases.type, 'APPLICATION')));
    const fields = await this.db.select().from(formFields).where(and(eq(formFields.eventId, event.id), eq(formFields.isActive, true))).orderBy(formFields.sortOrder);
    const now = Date.now();
    return {
      event: { slug: event.slug, name: event.name }, phase: phase ?? null, isOpen: Boolean(phase && phase.startsAt.getTime() <= now && phase.endsAt.getTime() >= now),
      allowedEmailDomains: event.settings.application.allowedEmailDomains, transcriptMaxMb: event.settings.application.transcriptMaxMb,
      fields: fields.map(({ key, label, type, isRequired, options }) => ({ key, label, type, isRequired, options })), departments: await this.catalog(),
    };
  }

  /** OBS entegrasyonu yoktur: doğrulanmış öğrenci e-postası + numara eşleşmesi + organizatörün transkript incelemesi. */
  private assertStudent(me: AuthUser, event: EventRow, studentNo: string): void {
    const rules = event.settings.application;
    const [local, domain] = me.email.split('@') as [string, string];
    if (!rules.allowedEmailDomains.includes(domain)) throw new AppError('EMAIL_DOMAIN');
    if (!me.emailVerified) throw new AppError('STUDENT_NOT_VERIFIED');
    if (rules.emailMustMatchStudentNo && local !== studentNo) throw new AppError('STUDENT_NO_MISMATCH', { fields: { studentNo: 'Numara, e-posta adresinizle eşleşmiyor.' } });
  }

  private async values(ex: Executor, me: AuthUser, event: EventRow, body: ApplicationBody) {
    this.assertStudent(me, event, body.studentNo);
    const [department] = await ex.select({ id: departments.id }).from(departments).where(and(eq(departments.id, body.departmentId), eq(departments.isActive, true)));
    if (!department) throw new AppError('VALIDATION', { fields: { departmentId: 'Bölüm seçin.' } });
    const fields = await ex.select().from(formFields).where(and(eq(formFields.eventId, event.id), eq(formFields.isActive, true)));
    const [prior] = await ex.select({ n: count() }).from(applications)
      .where(and(eq(applications.studentNo, body.studentNo), eq(applications.status, 'REJECTED'), ne(applications.eventId, event.id)));
    return { ...body, answers: parseAnswers(fields, body.answers), email: me.email, priorRejections: prior!.n };
  }

  async submit(me: AuthUser, slug: string, body: ApplicationBody, upload: Express.Multer.File | undefined) {
    const event = await this.publishedEvent(slug);
    await this.assertOpen(this.db, event.id);
    this.assertStudent(me, event, body.studentNo);
    const [existing] = await this.db.select({ id: applications.id }).from(applications).where(and(eq(applications.eventId, event.id), eq(applications.applicantId, me.id)));
    if (existing) throw new AppError('DUPLICATE_APPLICATION');
    if (!upload) throw new AppError('VALIDATION', { fields: { transcript: 'Transkriptinizi PDF olarak yükleyin.' } });
    const transcript = await this.files.store(upload, { kind: 'transcript', bucket: 'PRIVATE', ownerId: me.id, maxMb: event.settings.application.transcriptMaxMb });
    try {
      return await this.db.transaction(async (tx) => {
        await this.assertOpen(tx, event.id);
        const values = await this.values(tx, me, event, body);
        const [row] = await tx.insert(applications).values({ ...values, eventId: event.id, applicantId: me.id, transcriptFileId: transcript.id }).returning();
        await tx.update(users).set({ fullName: body.fullName, phone: body.phone, studentNo: body.studentNo, departmentId: body.departmentId, classYear: body.classYear, githubUsername: body.githubUsername, portfolioUrl: body.portfolioUrl })
          .where(eq(users.id, me.id));
        await this.mail.queue(tx, {
          to: me.email, template: 'application.received', eventId: event.id, relatedType: 'application', relatedId: row!.id,
          vars: { ad: body.fullName, etkinlik: event.name, baglanti: `${this.config.APP_URL}/panel/basvurularim/${row!.id}` },
        });
        return { id: row!.id };
      });
    } catch (error) {
      await this.files.remove(this.db, transcript.id); // kayıt oluşmadıysa transkript diskte kalmaz
      throw error;
    }
  }

  async update(me: AuthUser, id: string, body: ApplicationBody, upload: Express.Multer.File | undefined): Promise<void> {
    const { application, event } = await this.own(me, id);
    await this.assertOpen(this.db, event.id);
    if (application.status !== 'SUBMITTED') throw new AppError('CONFLICT', { message: 'Bu başvuru artık düzenlenemez.' });
    const transcript = upload && await this.files.store(upload, { kind: 'transcript', bucket: 'PRIVATE', ownerId: me.id, maxMb: event.settings.application.transcriptMaxMb });
    await this.db.transaction(async (tx) => {
      await this.assertOpen(tx, event.id);
      await tx.update(applications).set({ ...(await this.values(tx, me, event, body)), ...(transcript && { transcriptFileId: transcript.id }) }).where(eq(applications.id, id));
    });
    if (transcript && application.transcriptFileId) await this.files.remove(this.db, application.transcriptFileId);
  }

  private async own(me: AuthUser, id: string) {
    const [row] = await this.db.select({ application: applications, event: events }).from(applications)
      .innerJoin(events, eq(events.id, applications.eventId)).where(and(eq(applications.id, id), eq(applications.applicantId, me.id)));
    return found(row);
  }

  async mine(me: AuthUser) {
    return this.db.select({ id: applications.id, status: applications.status, category: applications.category, submittedAt: applications.submittedAt, event: events.name, slug: events.slug, year: events.year })
      .from(applications).innerJoin(events, eq(events.id, applications.eventId)).where(eq(applications.applicantId, me.id)).orderBy(desc(applications.submittedAt));
  }

  async detail(me: AuthUser, id: string) {
    const { application, event } = await this.own(me, id);
    const [invitation] = await this.db.select().from(invitations).where(eq(invitations.applicationId, id)).orderBy(desc(invitations.sentAt)).limit(1);
    const transcript = application.transcriptFileId ? await this.files.find(application.transcriptFileId) : undefined;
    // Seçim kesinleşmeden (davetler gönderilmeden) asil/yedek bilgisi başvuru sahibine gösterilmez.
    const [announced] = await this.db.select({ id: invitations.id }).from(invitations).innerJoin(applications, eq(applications.id, invitations.applicationId)).where(eq(applications.eventId, event.id)).limit(1);
    const status = announced || !['SELECTED', 'WAITLISTED', 'REJECTED'].includes(application.status) ? application.status : 'SUBMITTED';
    const { transcriptFileId: _file, priorRejections: _prior, ...visible } = application;
    return {
      ...visible, status, form: await this.form(event.slug), transcript: transcript ? { name: transcript.originalName, sizeBytes: transcript.sizeBytes } : null,
      invitation: invitation ? { status: invitation.status, expiresAt: invitation.expiresAt } : null,
    };
  }

  async transcript(me: AuthUser, id: string) {
    const { application } = await this.own(me, id);
    return found(application.transcriptFileId ? await this.files.find(application.transcriptFileId) : undefined);
  }

  async withdraw(me: AuthUser, id: string): Promise<void> {
    const { application, event } = await this.own(me, id);
    await this.db.transaction(async (tx) => {
      const [row] = await tx.update(applications).set({ status: 'WITHDRAWN' }).where(and(eq(applications.id, id), eq(applications.status, 'SUBMITTED'))).returning();
      if (!row) throw new AppError('CONFLICT', { message: 'Bu aşamada başvuru geri çekilemez.' });
      await this.audit.record(tx, { action: 'application.withdrawn', entityType: 'application', entityId: application.id, eventId: event.id });
    });
  }
}
