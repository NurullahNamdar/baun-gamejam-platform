import 'reflect-metadata';
import { createApp } from './app.js';
import { log } from './common/logger.js';
import { loadConfig } from './config.js';

const config = loadConfig();
const app = await createApp(config);
await app.listen(config.PORT);
log('info', 'api.started', { port: config.PORT });
