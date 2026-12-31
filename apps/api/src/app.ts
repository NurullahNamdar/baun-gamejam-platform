import { randomUUID } from 'node:crypto';
import { Controller, Get, Inject, Module, type DynamicModule } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, NestFactory } from '@nestjs/core';
import { MulterModule } from '@nestjs/platform-express';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import type { NextFunction, Response } from 'express';
import helmet from 'helmet';
import type pg from 'pg';
import { AccessGuard } from './common/access.guard.js';
import { requestContext, type AppRequest } from './common/context.js';
import { ErrorFilter } from './common/errors.js';
import { Public } from './common/http.js';
import { log } from './common/logger.js';
import type { Config } from './config.js';
import { FilesService } from './infra/files.service.js';
import { InfraModule } from './infra/infra.module.js';
import { POOL } from './infra/tokens.js';
import { FEATURE_MODULES } from './modules/index.js';
import { gamesHost } from './modules/jam/game-hosting.js';

@Controller('health')
class HealthController {
  constructor(@Inject(POOL) private readonly pool: pg.Pool) {}
  @Get() @Public()
  async health() {
    await this.pool.query('select 1');
    return { status: 'ok' };
  }
}

@Module({})
export class AppModule {
  static forRoot(config: Config): DynamicModule {
    return {
      module: AppModule,
      imports: [
        InfraModule.forRoot(config),
        // Yüklemeler önce geçici klasöre akar; mutlak üst sınır burada, türe özel sınır FilesService'tedir.
        { ...MulterModule.register({ dest: FilesService.tmpDir(config.STORAGE_DIR), limits: { fileSize: 200 * 1024 * 1024, files: 1, fields: 20 } }), global: true },
        ...FEATURE_MODULES,
      ],
      controllers: [HealthController],
      providers: [{ provide: APP_GUARD, useClass: AccessGuard }, { provide: APP_FILTER, useClass: ErrorFilter }],
    };
  }
}

export async function createApp(config: Config): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.forRoot(config), { logger: ['error', 'warn'] });
  app.set('trust proxy', 1);
  app.set('query parser', 'simple');
  app.use(gamesHost(config)); // oyun adresinden gelen istek API'ye hiç ulaşmaz
  app.use((req: AppRequest, res: Response, next: NextFunction) => {
    req.requestId = randomUUID();
    res.setHeader('X-Request-Id', req.requestId);
    const started = performance.now();
    requestContext.run({ requestId: req.requestId }, () => {
      res.on('finish', () => {
        // Sorgu metni yazılmaz: içinde arama terimi veya belirteç olabilir.
        log('info', 'request', { requestId: req.requestId, method: req.method, path: req.path, status: res.statusCode, ms: Math.round(performance.now() - started), userId: req.user?.id });
      });
      next();
    });
  });
  app.use(helmet({
    contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
    crossOriginResourcePolicy: { policy: 'same-origin' },
  }));
  app.use(cookieParser());
  app.setGlobalPrefix('api/v1');
  app.enableShutdownHooks();
  return app;
}
