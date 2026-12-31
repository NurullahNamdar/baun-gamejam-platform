import { count } from 'drizzle-orm';
import { loadConfig } from '../config.js';
import { resetDemo } from '../demo/seed.js';
import { createDatabase, createPool } from './client.js';
import { users } from './schema/index.js';

/** pnpm db:seed → demo verisini baştan kurar. --if-empty: yalnızca veritabanı boşsa (konteyner ilk açılışı). */
const config = loadConfig();
const pool = createPool(config.DATABASE_URL, 2);
try {
  const db = createDatabase(pool);
  const [row] = await db.select({ n: count() }).from(users);
  if (process.argv.includes('--if-empty') && row!.n > 0) console.log('Veritabanı dolu, demo verisi atlandı.');
  else await resetDemo(db, config);
} finally {
  await pool.end();
}
