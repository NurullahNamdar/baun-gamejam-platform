import { CATEGORY, LABELS } from '@gj/shared';
import { Body, Controller, Get, HttpCode, Inject, Module, Param, Post, Put, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { z } from 'zod';
import type { AuthUser, EventRow } from '../../common/context.js';
import { AppError } from '../../common/errors.js';
import { Can, Ev, Limit, Me, Public, SignedIn, uuid, zod } from '../../common/http.js';
import { sendTable } from '../../infra/export.js';
import { FilesService } from '../../infra/files.service.js';
import { AuthModule } from '../auth/auth.module.js';
import { ApplicantService } from './applicant.service.js';
import { ApplicationBody, ApplicationQuery, CriteriaBody, ExportQuery, FieldsBody, ManualBody, RespondBody, ReviewBody, RunBody } from './applications.dto.js';
import { GithubService } from './github.service.js';
import { ReviewService } from './review.service.js';
import { SelectionService } from './selection.service.js';

/** Çok parçalı istekte alanlar "data" içinde JSON olarak gelir; aynı zod şemasından geçer. */
function parseData(raw: unknown): ApplicationBody {
  let json: unknown;
  try { json = JSON.parse(String((raw as { data?: string } | undefined)?.data ?? '')); } catch { throw new AppError('VALIDATION'); }
  return zod(ApplicationBody).transform(json);
}

@Controller()
export class ApplicantController {
  constructor(@Inject(ApplicantService) private readonly service: ApplicantService, @Inject(SelectionService) private readonly selection: SelectionService, @Inject(FilesService) private readonly files: FilesService) {}

  @Get('public/events/:slug/form') @Public()
  form(@Param('slug') slug: string) { return this.service.form(slug); }

  @Post('apply/:slug') @SignedIn() @Limit(20, 600) @UseInterceptors(FileInterceptor('transcript'))
  submit(@Me() me: AuthUser, @Param('slug') slug: string, @Body() body: unknown, @UploadedFile() file: Express.Multer.File | undefined) { return this.service.submit(me, slug, parseData(body), file); }

  @Get('me/applications') @SignedIn()
  mine(@Me() me: AuthUser) { return this.service.mine(me); }

  @Get('me/applications/:id') @SignedIn()
  detail(@Me() me: AuthUser, @Param('id', uuid) id: string) { return this.service.detail(me, id); }

  @Put('me/applications/:id') @SignedIn() @HttpCode(204) @UseInterceptors(FileInterceptor('transcript'))
  update(@Me() me: AuthUser, @Param('id', uuid) id: string, @Body() body: unknown, @UploadedFile() file: Express.Multer.File | undefined) { return this.service.update(me, id, parseData(body), file); }

  @Post('me/applications/:id/withdraw') @SignedIn() @HttpCode(204)
  withdraw(@Me() me: AuthUser, @Param('id', uuid) id: string) { return this.service.withdraw(me, id); }

  @Post('me/applications/:id/respond') @SignedIn() @HttpCode(204)
  respond(@Me() me: AuthUser, @Param('id', uuid) id: string, @Body(zod(RespondBody)) body: z.infer<typeof RespondBody>) { return this.selection.respond(me, id, body.accept); }

  @Get('me/applications/:id/transcript') @SignedIn()
  async transcript(@Me() me: AuthUser, @Param('id', uuid) id: string, @Res() res: Response) { this.files.send(res, await this.service.transcript(me, id)); }
}

@Controller('events/:event')
export class ApplicationsController {
  constructor(@Inject(ReviewService) private readonly reviews: ReviewService, @Inject(SelectionService) private readonly selection: SelectionService, @Inject(FilesService) private readonly files: FilesService) {}

  @Get('applications') @Can('application.list')
  list(@Ev() event: EventRow, @Me() me: AuthUser, @Query(zod(ApplicationQuery)) query: ApplicationQuery) { return this.reviews.list(event, me, query); }

  @Get('applications/:id') @Can('application.list')
  detail(@Ev() event: EventRow, @Me() me: AuthUser, @Param('id', uuid) id: string) { return this.reviews.detail(event, me, id); }

  @Get('applications/:id/transcript') @Can('transcript.read')
  async transcript(@Ev() event: EventRow, @Param('id', uuid) id: string, @Res() res: Response) { this.files.send(res, await this.reviews.transcript(event, id), { inline: true }); }

  @Get('applications/:id/github') @Can('application.review')
  github(@Ev() event: EventRow, @Param('id', uuid) id: string) { return this.reviews.github(event, id); }

  @Put('applications/:id/review') @Can('application.review') @HttpCode(204)
  review(@Ev() event: EventRow, @Me() me: AuthUser, @Param('id', uuid) id: string, @Body(zod(ReviewBody)) body: z.infer<typeof ReviewBody>) { return this.reviews.saveReview(event, me, id, body); }

  @Get('review-criteria') @Can('application.config')
  criteria(@Ev() event: EventRow) { return this.reviews.criteria(event); }

  @Put('review-criteria') @Can('application.config') @HttpCode(204)
  setCriteria(@Ev() event: EventRow, @Body(zod(CriteriaBody)) body: z.infer<typeof CriteriaBody>) { return this.reviews.replaceCriteria(event, body); }

  @Get('form-fields') @Can('application.config')
  fields(@Ev() event: EventRow) { return this.reviews.fields(event); }

  @Put('form-fields') @Can('application.config') @HttpCode(204)
  setFields(@Ev() event: EventRow, @Body(zod(FieldsBody)) body: z.infer<typeof FieldsBody>) { return this.reviews.replaceFields(event, body); }

  @Get('selection') @Can('selection.manage')
  overview(@Ev() event: EventRow) { return this.selection.overview(event); }

  @Post('selection/run') @Can('selection.manage') @HttpCode(200)
  run(@Ev() event: EventRow, @Me() me: AuthUser, @Body(zod(RunBody)) body: z.infer<typeof RunBody>) { return this.selection.run(event, me, body); }

  @Put('selection/:id') @Can('selection.manage') @HttpCode(204)
  manual(@Ev() event: EventRow, @Me() me: AuthUser, @Param('id', uuid) id: string, @Body(zod(ManualBody)) body: z.infer<typeof ManualBody>) { return this.selection.setManual(event, me, id, body); }

  @Post('selection/announce') @Can('invitation.manage') @HttpCode(200)
  announce(@Ev() event: EventRow) { return this.selection.announce(event); }

  @Post('selection/invite-next/:category') @Can('invitation.manage') @HttpCode(204)
  inviteNext(@Ev() event: EventRow, @Param('category') category: string) {
    const parsed = z.enum(CATEGORY).safeParse(category);
    if (!parsed.success) throw new AppError('NOT_FOUND');
    return this.selection.inviteNextManually(event, parsed.data);
  }

  @Get('selection/export') @Can('selection.manage')
  async export(@Ev() event: EventRow, @Query(zod(ExportQuery)) query: z.infer<typeof ExportQuery>, @Res() res: Response) {
    const { rows } = await this.selection.overview(event);
    await sendTable(res, query.format, `${event.slug}-secim-listesi`, [
      { header: 'Liste', value: (r) => ({ PRIMARY: 'Asil', WAITLIST: 'Yedek', REJECTED: 'Ret' })[r.list] }, { header: 'Sıra', width: 8, value: (r) => r.rank },
      { header: 'Ad Soyad', width: 28, value: (r) => r.fullName }, { header: 'Öğrenci No', value: (r) => r.studentNo }, { header: 'Kategori', value: (r) => LABELS.category[r.category] },
      { header: 'Bölüm', width: 32, value: (r) => r.department }, { header: 'Sınıf', width: 8, value: (r) => r.classYear }, { header: 'Puan', width: 10, value: (r) => r.score }, { header: 'Öncelik', width: 10, value: (r) => r.bonus },
      { header: 'Durum', value: (r) => LABELS.application[r.status] }, { header: 'E-posta', width: 34, value: (r) => r.email }, { header: 'Telefon', value: (r) => r.phone }, { header: 'Manuel gerekçe', width: 40, value: (r) => r.manualReason },
    ], rows);
  }

  @Get('mails') @Can('invitation.manage')
  mails(@Ev() event: EventRow) { return this.selection.mails(event); }

  @Post('mails/:id/retry') @Can('invitation.manage') @HttpCode(204)
  retry(@Ev() event: EventRow, @Param('id', uuid) id: string) { return this.selection.retryMail(event, id); }
}

@Module({ imports: [AuthModule], controllers: [ApplicantController, ApplicationsController], providers: [ApplicantService, ReviewService, SelectionService, GithubService], exports: [SelectionService] })
export class ApplicationsModule {}
