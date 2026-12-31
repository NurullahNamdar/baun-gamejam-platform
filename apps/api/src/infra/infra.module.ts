import { mkdirSync } from 'node:fs';
import { Global, Inject, Module, type DynamicModule, type OnApplicationShutdown } from '@nestjs/common';
import type pg from 'pg';
import type { Config } from '../config.js';
import { createDatabase, createPool } from '../db/client.js';
import { AuditService } from './audit.service.js';
import { FilesService } from './files.service.js';
import { MailService } from './mail.service.js';
import { NotifyService } from './notify.service.js';
import { CONFIG, DB, POOL } from './tokens.js';

@Global()
@Module({})
export class InfraModule implements OnApplicationShutdown {
  constructor(@Inject(POOL) private readonly pool: pg.Pool) {}

  static forRoot(config: Config): DynamicModule {
    mkdirSync(FilesService.tmpDir(config.STORAGE_DIR), { recursive: true });
    const services = [AuditService, MailService, FilesService, NotifyService];
    return {
      module: InfraModule,
      providers: [
        { provide: CONFIG, useValue: config },
        { provide: POOL, useFactory: () => createPool(config.DATABASE_URL, 20) },
        { provide: DB, useFactory: createDatabase, inject: [POOL] },
        ...services,
      ],
      exports: [CONFIG, DB, POOL, ...services],
    };
  }

  async onApplicationShutdown(): Promise<void> {
    await this.pool.end();
  }
}
