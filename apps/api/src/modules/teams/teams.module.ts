import { CREATIVE_TYPE } from '@gj/shared';
import { Body, Controller, Delete, Get, HttpCode, Inject, Module, Param, Patch, Post, Put, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { z } from 'zod';
import type { AuthUser, EventRow } from '../../common/context.js';
import { Can, Ev, Me, uuid, zod, zOptionalUrl, zText } from '../../common/http.js';
import { ApplicationsModule } from '../applications/applications.module.js';
import { TeamsService } from './teams.service.js';

const Defs = z.strictObject({ defs: z.array(z.strictObject({ label: zText(60), type: z.enum(CREATIVE_TYPE), count: z.number().int().min(1).max(10) })).min(1).max(10) });
const Creative = z.strictObject({ values: z.record(z.uuid(), z.array(z.string().max(1000)).max(10)) });
const Preview = z.strictObject({ seed: z.number().int().positive().max(2_000_000_000).optional() });
const Reason = z.strictObject({ reason: zText(500, 5) });
const Assign = Reason.extend({ userId: z.uuid() });
const Profile = z.strictObject({ name: zText(60, 2), bio: zText(600, 0), githubUrl: zOptionalUrl });

@Controller('events/:event')
export class TeamsController {
  constructor(@Inject(TeamsService) private readonly service: TeamsService) {}

  @Get('creative/defs') @Can('creative.manage')
  defs(@Ev() event: EventRow) { return this.service.creativeDefs(event); }

  @Put('creative/defs') @Can('creative.manage') @HttpCode(204)
  setDefs(@Ev() event: EventRow, @Body(zod(Defs)) body: z.infer<typeof Defs>) { return this.service.replaceCreativeDefs(event, body.defs); }

  @Get('creative') @Can('creative.manage')
  creativeOverview(@Ev() event: EventRow) { return this.service.creativeOverview(event); }

  @Get('creative/mine') @Can('creative.self')
  mine(@Ev() event: EventRow, @Me() me: AuthUser) { return this.service.myCreative(event, me); }

  @Put('creative/mine') @Can('creative.self') @HttpCode(204)
  save(@Ev() event: EventRow, @Me() me: AuthUser, @Body(zod(Creative)) body: z.infer<typeof Creative>) { return this.service.saveCreative(event, me, body.values); }

  @Get('teams') @Can('team.manage')
  overview(@Ev() event: EventRow) { return this.service.overview(event); }

  @Post('teams/preview') @Can('team.manage')
  preview(@Ev() event: EventRow, @Me() me: AuthUser, @Body(zod(Preview)) body: z.infer<typeof Preview>) { return this.service.preview(event, me, body.seed); }

  @Post('teams/runs/:id/commit') @Can('team.manage') @HttpCode(204)
  commit(@Ev() event: EventRow, @Param('id', uuid) id: string) { return this.service.commit(event, id); }

  @Post('teams/:id/members') @Can('team.manage') @HttpCode(204)
  assign(@Ev() event: EventRow, @Me() me: AuthUser, @Param('id', uuid) id: string, @Body(zod(Assign)) body: z.infer<typeof Assign>) { return this.service.assign(event, me, id, body.userId, body.reason); }

  @Post('teams/unassign/:userId') @Can('team.manage') @HttpCode(204)
  unassign(@Ev() event: EventRow, @Me() me: AuthUser, @Param('userId', uuid) userId: string, @Body(zod(Reason)) body: z.infer<typeof Reason>) { return this.service.unassign(event, me, userId, body.reason); }

  @Delete('participants/:userId') @Can('team.manage') @HttpCode(204)
  remove(@Ev() event: EventRow, @Me() me: AuthUser, @Param('userId', uuid) userId: string, @Body(zod(Reason)) body: z.infer<typeof Reason>) { return this.service.removeParticipant(event, me, userId, body.reason); }

  @Patch('team') @Can('team.workspace') @HttpCode(204)
  profile(@Ev() event: EventRow, @Me() me: AuthUser, @Body(zod(Profile)) body: z.infer<typeof Profile>) { return this.service.updateProfile(event, me, body); }

  @Post('team/logo') @Can('team.workspace') @UseInterceptors(FileInterceptor('file'))
  logo(@Ev() event: EventRow, @Me() me: AuthUser, @UploadedFile() file: Express.Multer.File | undefined) { return this.service.setLogo(event, me, file); }
}

@Module({ imports: [ApplicationsModule], controllers: [TeamsController], providers: [TeamsService], exports: [TeamsService] })
export class TeamsModule {}
