import { LABELS } from '@gj/shared';
import { Body, Controller, Delete, Get, HttpCode, Inject, Module, Param, Post, Put, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { z } from 'zod';
import type { AuthUser, EventRow } from '../../common/context.js';
import { Can, Ev, Limit, Me, uuid, zod } from '../../common/http.js';
import { sendTable, tl, trDate } from '../../infra/export.js';
import { FilesService } from '../../infra/files.service.js';
import { PayoutsService } from './payouts.service.js';
import { AdjustInput, AttendanceInput, CheckIn, FeedbackInput, MaterialInput, Minutes, PayoutStatusInput, QrInput, TariffInput, TextInput, TrainingInput } from './trainings.dto.js';
import { TrainingsService } from './trainings.service.js';

const Format = z.object({ format: z.enum(['xlsx', 'csv']).default('xlsx') });

@Controller('events/:event')
export class TrainingsController {
  constructor(@Inject(TrainingsService) private readonly service: TrainingsService, @Inject(FilesService) private readonly files: FilesService) {}

  @Get('trainings') @Can('training.view')
  list(@Ev() event: EventRow, @Me() me: AuthUser) { return this.service.list(event, me); }

  @Post('trainings') @Can('training.manage')
  create(@Ev() event: EventRow, @Body(zod(TrainingInput)) body: TrainingInput) { return this.service.create(event, body); }

  @Get('trainings/:id') @Can('training.view')
  detail(@Ev() event: EventRow, @Me() me: AuthUser, @Param('id', uuid) id: string) { return this.service.detail(event, me, id); }

  @Put('trainings/:id') @Can('training.manage') @HttpCode(204)
  update(@Ev() event: EventRow, @Param('id', uuid) id: string, @Body(zod(TrainingInput)) body: TrainingInput) { return this.service.update(event, id, body); }

  @Post('trainings/:id/cancel') @Can('training.manage') @HttpCode(204)
  cancel(@Ev() event: EventRow, @Param('id', uuid) id: string) { return this.service.cancel(event, id); }

  @Post('trainings/:id/materials') @Can('material.manage') @HttpCode(204) @UseInterceptors(FileInterceptor('file'))
  addMaterial(@Ev() event: EventRow, @Me() me: AuthUser, @Param('id', uuid) id: string, @Body(zod(MaterialInput)) body: MaterialInput, @UploadedFile() file: Express.Multer.File | undefined) { return this.service.addMaterial(event, me, id, body, file); }

  @Get('materials/:id/download') @Can('material.read')
  async download(@Ev() event: EventRow, @Param('id', uuid) id: string, @Res() res: Response) { this.files.send(res, await this.service.material(event, id)); }

  @Delete('materials/:id') @Can('material.manage') @HttpCode(204)
  removeMaterial(@Ev() event: EventRow, @Me() me: AuthUser, @Param('id', uuid) id: string) { return this.service.removeMaterial(event, me, id); }

  @Post('trainings/:id/questions') @Can('training.participate') @Limit(20, 600) @HttpCode(204)
  ask(@Ev() event: EventRow, @Me() me: AuthUser, @Param('id', uuid) id: string, @Body(zod(TextInput)) body: z.infer<typeof TextInput>) { return this.service.ask(event, me, id, body.body); }

  @Post('questions/:id/answer') @Can('training.answer') @HttpCode(204)
  answer(@Ev() event: EventRow, @Me() me: AuthUser, @Param('id', uuid) id: string, @Body(zod(TextInput)) body: z.infer<typeof TextInput>) { return this.service.answer(event, me, id, body.body); }

  @Put('trainings/:id/feedback') @Can('training.participate') @HttpCode(204)
  rate(@Ev() event: EventRow, @Me() me: AuthUser, @Param('id', uuid) id: string, @Body(zod(FeedbackInput)) body: z.infer<typeof FeedbackInput>) { return this.service.rate(event, me, id, body); }

  @Post('trainings/:id/qr') @Can('attendance.open') @HttpCode(204)
  openQr(@Ev() event: EventRow, @Me() me: AuthUser, @Param('id', uuid) id: string, @Body(zod(QrInput)) body: z.infer<typeof QrInput>) { return this.service.openQr(event, me, id, body.minutes); }

  @Get('trainings/:id/qr') @Can('attendance.open')
  qr(@Ev() event: EventRow, @Me() me: AuthUser, @Param('id', uuid) id: string) { return this.service.currentQr(event, me, id); }

  @Get('trainings/:id/attendance') @Can('attendance.manage')
  roster(@Ev() event: EventRow, @Me() me: AuthUser, @Param('id', uuid) id: string) { return this.service.roster(event, me, id); }

  @Put('trainings/:id/attendance') @Can('attendance.manage') @HttpCode(204)
  setAttendance(@Ev() event: EventRow, @Me() me: AuthUser, @Param('id', uuid) id: string, @Body(zod(AttendanceInput)) body: z.infer<typeof AttendanceInput>) { return this.service.setAttendance(event, me, id, body); }

  @Post('attendance/check-in') @Can('attendance.checkin') @Limit(20, 60) @HttpCode(200)
  checkIn(@Ev() event: EventRow, @Me() me: AuthUser, @Body(zod(CheckIn)) body: z.infer<typeof CheckIn>) { return this.service.checkIn(event, me, body.token); }

  @Get('attendance/mine') @Can('attendance.self')
  mine(@Ev() event: EventRow, @Me() me: AuthUser) { return this.service.mine(event, me); }

  @Get('attendance/report') @Can('attendance.report')
  report(@Ev() event: EventRow) { return this.service.report(event); }
}

@Controller('events/:event')
export class PayoutsController {
  constructor(@Inject(PayoutsService) private readonly service: PayoutsService) {}

  @Get('payouts/mine') @Can('payout.self')
  mine(@Ev() event: EventRow, @Me() me: AuthUser) { return this.service.mine(event, me); }

  @Post('trainings/:id/duration') @Can('duration.submit') @HttpCode(204)
  submit(@Ev() event: EventRow, @Me() me: AuthUser, @Param('id', uuid) id: string, @Body(zod(Minutes)) body: z.infer<typeof Minutes>) { return this.service.submitDuration(event, me, id, body.minutes); }

  @Get('payouts') @Can('payout.manage')
  overview(@Ev() event: EventRow) { return this.service.overview(event); }

  @Get('payouts/export') @Can('payout.manage')
  async export(@Ev() event: EventRow, @Query(zod(Format)) query: z.infer<typeof Format>, @Res() res: Response) {
    await sendTable(res, query.format, `${event.slug}-hakedisler`, [
      { header: 'Kişi', width: 28, value: (r) => r.fullName }, { header: 'Rol', value: (r) => LABELS.role[r.role] }, { header: 'Eğitim', width: 36, value: (r) => r.training }, { header: 'Tarih', width: 26, value: (r) => trDate(new Date(r.startsAt)) },
      { header: 'Planlanan (dk)', value: (r) => r.plannedMinutes }, { header: 'Onaylanan (dk)', value: (r) => r.approvedMinutes }, { header: 'Düzeltme (dk)', value: (r) => r.adjustedMinutes },
      { header: 'Saat ücreti (TL)', value: (r) => (r.hourlyRateKurus === null ? null : tl(r.hourlyRateKurus)) }, { header: 'Net tutar (TL)', value: (r) => (r.amountKurus === null ? null : tl(r.amountKurus + r.adjustedKurus)) },
      { header: 'Durum', value: (r) => (r.status ? LABELS.payout[r.status] : 'Süre onayı bekliyor') }, { header: 'Ödeme tarihi', value: (r) => r.paidOn }, { header: 'Açıklama', width: 36, value: (r) => r.paymentNote },
    ], await this.service.rows(event.id));
  }

  @Post('staff/:id/approve-duration') @Can('duration.approve') @HttpCode(204)
  approve(@Ev() event: EventRow, @Me() me: AuthUser, @Param('id', uuid) id: string, @Body(zod(Minutes)) body: z.infer<typeof Minutes>) { return this.service.approveDuration(event, me, id, body.minutes); }

  @Post('payouts/:id/status') @Can('payout.manage') @HttpCode(204)
  status(@Ev() event: EventRow, @Me() me: AuthUser, @Param('id', uuid) id: string, @Body(zod(PayoutStatusInput)) body: z.infer<typeof PayoutStatusInput>) { return this.service.setStatus(event, me, id, body); }

  @Post('payouts/:id/adjustments') @Can('payout.manage') @HttpCode(204)
  adjust(@Ev() event: EventRow, @Me() me: AuthUser, @Param('id', uuid) id: string, @Body(zod(AdjustInput)) body: z.infer<typeof AdjustInput>) { return this.service.adjust(event, me, id, body); }

  @Get('tariffs') @Can('tariff.manage')
  tariffs(@Ev() event: EventRow) { return this.service.tariffs(event); }

  @Put('tariffs') @Can('tariff.manage') @HttpCode(204)
  setTariff(@Ev() event: EventRow, @Body(zod(TariffInput)) body: z.infer<typeof TariffInput>) { return this.service.setTariff(event, body); }

  @Delete('tariffs/:id') @Can('tariff.manage') @HttpCode(204)
  removeTariff(@Ev() event: EventRow, @Param('id', uuid) id: string) { return this.service.removeTariff(event, id); }
}

@Module({ controllers: [PayoutsController, TrainingsController], providers: [TrainingsService, PayoutsService], exports: [TrainingsService, PayoutsService] })
export class TrainingsModule {}
