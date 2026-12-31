import 'reflect-metadata';
import { setTimeout as sleep } from 'node:timers/promises';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.js';
import { log } from './common/logger.js';
import { loadConfig } from './config.js';
import { MaintenanceService } from './modules/maintenance/maintenance.module.js';

/** API'den ayrı süreç: e-posta, hatırlatma, süre dolması ve gece işleri. HTTP dinlemez. */
const app = await NestFactory.createApplicationContext(AppModule.forRoot(loadConfig()), { logger: ['error', 'warn'] });
const service = app.get(MaintenanceService);
const stopping = new AbortController();
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => stopping.abort());

async function loop(name: string, everyMs: number, run: () => Promise<void>): Promise<void> {
  while (!stopping.signal.aborted) {
    // Tek turdaki hata döngüyü durdurmaz; bir sonraki turda yeniden denenir.
    try { await run(); } catch (error) { log('error', 'worker.loop_failed', { loop: name, error: error instanceof Error ? error.message : 'Error' }); }
    await sleep(everyMs, undefined, { signal: stopping.signal }).catch(() => undefined);
  }
}

log('info', 'worker.started');
await Promise.all([loop('frequent', 3_000, () => service.frequent()), loop('periodic', 60_000, () => service.periodic())]);
await app.close();
log('info', 'worker.stopped');
