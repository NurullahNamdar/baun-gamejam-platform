import { EventSettings } from '@gj/shared';
import { Body, Controller, Get, HttpCode, Inject, Param, Patch, Post, Put, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { z } from 'zod';
import type { AuthUser, EventRow } from '../../common/context.js';
import { AppError } from '../../common/errors.js';
import { Can, Ev, GlobalCan, Me, zod } from '../../common/http.js';
import { EventPatch, FaqBody, NewEvent, Phases, QuotaBody, ThemeBody } from './events.dto.js';
import { EventsService } from './events.service.js';

@Controller('events')
export class EventsController {
  constructor(@Inject(EventsService) private readonly service: EventsService) {}

  @Get() @GlobalCan('event.create')
  list() { return this.service.listAll(); }

  @Post() @GlobalCan('event.create')
  create(@Me() me: AuthUser, @Body(zod(NewEvent)) body: NewEvent) { return this.service.create(me, body); }

  @Get(':event') @Can('event.manage')
  detail(@Ev() event: EventRow) { return this.service.detail(event); }

  @Patch(':event') @Can('event.manage') @HttpCode(204)
  update(@Ev() event: EventRow, @Body(zod(EventPatch)) body: EventPatch) { return this.service.update(event, body); }

  @Put(':event/settings') @Can('event.manage') @HttpCode(204)
  settings(@Ev() event: EventRow, @Body(zod(EventSettings)) body: EventSettings) { return this.service.updateSettings(event, body); }

  @Put(':event/phases') @Can('event.manage') @HttpCode(204)
  phases(@Ev() event: EventRow, @Body(zod(Phases)) body: z.infer<typeof Phases>) { return this.service.updatePhases(event, body.phases); }

  @Put(':event/quotas') @Can('event.manage') @HttpCode(204)
  quotas(@Ev() event: EventRow, @Body(zod(QuotaBody)) body: z.infer<typeof QuotaBody>) { return this.service.updateQuotas(event, body); }

  @Put(':event/faq') @Can('event.manage') @HttpCode(204)
  faq(@Ev() event: EventRow, @Body(zod(FaqBody)) body: z.infer<typeof FaqBody>) { return this.service.replaceFaq(event, body.items); }

  @Post(':event/publish') @Can('event.publish') @HttpCode(204)
  publish(@Ev() event: EventRow) { return this.service.publish(event); }

  @Post(':event/archive') @Can('event.publish') @HttpCode(204)
  archive(@Ev() event: EventRow) { return this.service.archive(event); }

  @Get(':event/themes') @Can('theme.manage')
  themes(@Ev() event: EventRow) { return this.service.themes(event); }

  @Put(':event/themes/draft') @Can('theme.manage')
  saveTheme(@Ev() event: EventRow, @Me() me: AuthUser, @Body(zod(ThemeBody)) body: z.infer<typeof ThemeBody>) {
    return this.service.saveDraftTheme(event, me, body.tokens, body.layout);
  }

  @Post(':event/themes/draft/:slot') @Can('theme.manage') @UseInterceptors(FileInterceptor('file'))
  themeImage(@Ev() event: EventRow, @Me() me: AuthUser, @Param('slot') slot: string, @UploadedFile() file: Express.Multer.File | undefined) {
    if (slot !== 'logo' && slot !== 'cover') throw new AppError('NOT_FOUND');
    return this.service.setThemeImage(event, me, slot, file);
  }

  @Post(':event/themes/publish') @Can('theme.manage') @HttpCode(204)
  publishTheme(@Ev() event: EventRow) { return this.service.publishTheme(event); }
}
