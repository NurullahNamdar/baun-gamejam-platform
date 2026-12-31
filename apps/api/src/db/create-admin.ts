import { z } from 'zod';
import { randomToken, sha256 } from '../common/crypto.js';
import { loadConfig } from '../config.js';
import { createDatabase, createPool } from './client.js';
import { authTokens, users } from './schema/index.js';

/** Demo olmayan kurulumda ilk yönetici: node dist/db/create-admin.js eposta "Ad Soyad". Parola yazdırılmaz; tek kullanımlık bağlantı verir. */
const [email, fullName] = z.tuple([z.email().toLowerCase(), z.string().min(3)]).parse(process.argv.slice(2, 4));
const config = loadConfig();
const pool = createPool(config.DATABASE_URL, 1);
try {
  const db = createDatabase(pool);
  const [user] = await db.insert(users).values({ email, fullName, isSystemAdmin: true, emailVerifiedAt: new Date() }).returning();
  const token = randomToken();
  await db.insert(authTokens).values({ userId: user!.id, email, purpose: 'ACTIVATION', tokenHash: sha256(token), expiresAt: new Date(Date.now() + 72 * 3_600_000) });
  console.log(`Hesap açıldı. 72 saat geçerli etkinleştirme bağlantısı:\n${config.APP_URL}/etkinlestir?t=${token}`);
} finally {
  await pool.end();
}
