import { Body, Controller, Delete, Get, HttpCode, Inject, Module, Param, Patch, Post, Put, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import type { z } from 'zod';
import type { AuthUser, EventRow } from '../../common/context.js';
import { AppError } from '../../common/errors.js';
import { Can, Ev, Limit, Me, Public, uuid, zod } from '../../common/http.js';
import { FilesService } from '../../infra/files.service.js';
import { TeamsModule } from '../teams/teams.module.js';
import { BuildInput, DevlogInput, ExtendInput, GameInput, TaskInput, TaskPatch, ThemeInput, TicketInput, TicketReply } from './jam.dto.js';
import { JamService } from './jam.service.js';

@Controller('events/:event')
export class JamController {
  constructor(@Inject(JamService) private readonly service: JamService) {}

  @Get('jam') @Can('game.monitor')
  monitor(@Ev() event: EventRow) { return this.service.monitor(event); }

  @Put('jam/theme') @Can('jam.manage') @HttpCode(204)
  setTheme(@Ev() event: EventRow, @Body(zod(ThemeInput)) body: z.infer<typeof ThemeInput>) { return this.service.setTheme(event, body); }

  @Post('jam/extensions') @Can('jam.manage') @HttpCode(204)
  extend(@Ev() event: EventRow, @Me() me: AuthUser, @Body(zod(ExtendInput)) body: z.infer<typeof ExtendInput>) { return this.service.extend(event, me, body); }

  @Post('games/:id/publish') @Can('game.publish') @HttpCode(204)
  publish(@Ev() event: EventRow, @Me() me: AuthUser, @Param('id', uuid) id: string) { return this.service.publishGame(event, me, id, true); }

  @Post('games/:id/unpublish') @Can('game.publish') @HttpCode(204)
  unpublish(@Ev() event: EventRow, @Me() me: AuthUser, @Param('id', uuid) id: string) { return this.service.publishGame(event, me, id, false); }

  @Get('team') @Can('team.workspace')
  workspace(@Ev() event: EventRow, @Me() me: AuthUser) { return this.service.workspace(event, me); }

  @Post('team/tasks') @Can('team.workspace') @HttpCode(204)
  addTask(@Ev() event: EventRow, @Me() me: AuthUser, @Body(zod(TaskInput)) body: z.infer<typeof TaskInput>) { return this.service.addTask(event, me, body); }

  @Patch('team/tasks/:id') @Can('team.workspace') @HttpCode(204)
  updateTask(@Ev() event: EventRow, @Me() me: AuthUser, @Param('id', uuid) id: string, @Body(zod(TaskPatch)) body: z.infer<typeof TaskPatch>) { return this.service.updateTask(event, me, id, body); }

  @Delete('team/tasks/:id') @Can('team.workspace') @HttpCode(204)
  deleteTask(@Ev() event: EventRow, @Me() me: AuthUser, @Param('id', uuid) id: string) { return this.service.deleteTask(event, me, id); }

  @Post('team/devlogs') @Can('team.workspace') @HttpCode(204)
  devlog(@Ev() event: EventRow, @Me() me: AuthUser, @Body(zod(DevlogInput)) body: z.infer<typeof DevlogInput>) { return this.service.addDevlog(event, me, body); }

  @Post('team/tickets') @Can('support.create') @HttpCode(204)
  openTicket(@Ev() event: EventRow, @Me() me: AuthUser, @Body(zod(TicketInput)) body: z.infer<typeof TicketInput>) { return this.service.openTicket(event, me, body); }

  @Get('tickets') @Can('support.handle')
  tickets(@Ev() event: EventRow) { return this.service.allTickets(event); }

  @Post('tickets/:id/messages') @Can('support.handle', 'support.create') @HttpCode(204)
  reply(@Ev() event: EventRow, @Me() me: AuthUser, @Param('id', uuid) id: string, @Body(zod(TicketReply)) body: z.infer<typeof TicketReply>) { return this.service.replyTicket(event, me, id, body); }

  @Put('team/game') @Can('game.submit')
  saveGame(@Ev() event: EventRow, @Me() me: AuthUser, @Body(zod(GameInput)) body: GameInput) { return this.service.saveGame(event, me, body); }

  @Post('team/game/images/:slot') @Can('game.submit') @HttpCode(204) @UseInterceptors(FileInterceptor('file'))
  image(@Ev() event: EventRow, @Me() me: AuthUser, @Param('slot') slot: string, @UploadedFile() file: Express.Multer.File | undefined) {
    if (slot !== 'cover' && slot !== 'screenshot') throw new AppError('NOT_FOUND');
    return this.service.addImage(event, me, slot, file);
  }

  @Post('team/game/builds') @Can('game.submit') @Limit(30, 3600) @UseInterceptors(FileInterceptor('file'))
  build(@Ev() event: EventRow, @Me() me: AuthUser, @Body(zod(BuildInput)) body: BuildInput, @UploadedFile() file: Express.Multer.File | undefined) { return this.service.addBuild(event, me, body, file); }

  @Post('team/game/builds/:id/finalize') @Can('game.submit') @HttpCode(204)
  finalize(@Ev() event: EventRow, @Me() me: AuthUser, @Param('id', uuid) id: string) { return this.service.finalize(event, me, id); }
}

@Controller('builds')
export class BuildsController {
  constructor(@Inject(JamService) private readonly service: JamService, @Inject(FilesService) private readonly files: FilesService) {}
  @Get(':id/download') @Public()
  async download(@Me() me: AuthUser | undefined, @Param('id', uuid) id: string, @Res() res: Response) { this.files.send(res, await this.service.download(me, id)); }
}

@Module({ imports: [TeamsModule], controllers: [JamController, BuildsController], providers: [JamService], exports: [JamService, TeamsModule] })
export class JamModule {}
