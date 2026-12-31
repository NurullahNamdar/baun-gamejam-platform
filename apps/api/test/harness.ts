import 'reflect-metadata';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { EventRole } from '@gj/shared';
import { eq } from 'drizzle-orm';
import pg from 'pg';
import { createApp } from '../dist/app.js';
import { hashPassword, randomToken, sha256 } from '../dist/common/crypto.js';
import { loadConfig, type Config } from '../dist/config.js';
import type { Database } from '../dist/db/client.js';
import { runMigrations } from '../dist/db/migrate.js';
import * as s from '../dist/db/schema/index.js';
import { DB } from '../dist/infra/tokens.js';
import { datesFrom, insertDefaults, settingsFor } from '../dist/modules/events/event-defaults.js';

const ADMIN_URL = process.env.TEST_DATABASE_URL ?? 'postgres://gamejam@localhost:5433/gamejam';
const DAY = 86_400_000;

export interface Client {
  userId: string;
  request: (method: string, url: string, body?: unknown, headers?: Record<string, string>) => Promise<{ status: number; body: any; headers: Headers }>;
}

/** Her test dosyası kendi geçici veritabanında, gerçek HTTP üzerinden çalışır. */
export class Harness {
  app!: NestExpressApplication;
  db!: Database;
  config!: Config;
  base!: string;
  private name = `gj_test_${randomBytes(6).toString('hex')}`;
  private storage!: string;
  private n = 0;

  async start(env: Record<string, string> = {}): Promise<this> {
    const admin = new pg.Client({ connectionString: ADMIN_URL });
    await admin.connect();
    await admin.query(`create database ${this.name}`);
    await admin.end();
    const url = new URL(ADMIN_URL);
    url.pathname = `/${this.name}`;
    await runMigrations(url.toString());
    this.storage = await mkdtemp(path.join(tmpdir(), 'gj-'));
    this.config = loadConfig({
      NODE_ENV: 'test', DATABASE_URL: url.toString(), APP_URL: 'http://localhost:3000', GAMES_URL: 'http://games.localhost:3001',
      APP_SECRET: 'x'.repeat(40), STORAGE_DIR: this.storage, DEMO_MODE: 'false', PUBLIC_CACHE_SECONDS: '0', ...env,
    });
    process.env.NODE_ENV = 'test';
    this.app = await createApp(this.config);
    await this.app.listen(0, '127.0.0.1');
    this.base = `http://127.0.0.1:${(this.app.getHttpServer().address() as { port: number }).port}/api/v1`;
    this.db = this.app.get<Database>(DB);
    return this;
  }

  async stop(): Promise<void> {
    await this.app.close();
    const admin = new pg.Client({ connectionString: ADMIN_URL });
    await admin.connect();
    await admin.query(`drop database if exists ${this.name} with (force)`);
    await admin.end();
    await rm(this.storage, { recursive: true, force: true });
  }

  anonymous(): Client { return { userId: '', request: this.requester({}) }; }

  private requester(auth: Record<string, string>): Client['request'] {
    return async (method, url, body, headers = {}) => {
      const isForm = body instanceof FormData;
      const res = await fetch(`${this.base}${url}`, {
        method, redirect: 'manual', headers: { ...auth, ...(body !== undefined && !isForm && { 'content-type': 'application/json' }), ...headers },
        body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
      });
      const text = await res.text();
      let parsed: unknown = text;
      try { parsed = text ? JSON.parse(text) : null; } catch { /* metin yanıt */ }
      return { status: res.status, body: parsed, headers: res.headers };
    };
  }

  async user(overrides: Partial<typeof s.users.$inferInsert> = {}, password?: string) {
    const i = ++this.n;
    const [row] = await this.db.insert(s.users).values({
      email: `kisi${i}@gamejam.test`, fullName: `Kişi ${i}`, emailVerifiedAt: new Date(), passwordHash: password ? await hashPassword(password) : 'argon2id$x', ...overrides,
    }).returning();
    return row!;
  }

  async as(user: { id: string }): Promise<Client> {
    const token = randomToken();
    const csrfToken = randomToken();
    await this.db.insert(s.sessions).values({ userId: user.id, tokenHash: sha256(token), csrfToken, expiresAt: new Date(Date.now() + DAY) });
    return { userId: user.id, request: this.requester({ cookie: `gj_session=${token}`, 'x-csrf-token': csrfToken }) };
  }

  async member(eventId: string, ...roles: EventRole[]): Promise<Client> {
    const user = await this.user();
    for (const role of roles) await this.db.insert(s.memberships).values({ eventId, userId: user.id, role });
    return this.as(user);
  }

  /** phase: etkinliğin şu anda hangi aşamada olacağını belirler. */
  async event(phase: 'APPLICATION' | 'TRAINING' | 'JAM' | 'RESULTS' = 'APPLICATION', status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED' = 'PUBLISHED') {
    const offset = { APPLICATION: 1, TRAINING: 25, JAM: 44, RESULTS: 51 }[phase];
    const dates = datesFrom(new Date(Date.now() - offset * DAY));
    const [event] = await this.db.insert(s.events).values({ slug: `etkinlik-${++this.n}`, name: `Etkinlik ${this.n}`, year: 2026, status, settings: settingsFor(dates) }).returning();
    await insertDefaults(this.db, event!.id, dates, null);
    if (status !== 'DRAFT') await this.db.update(s.eventThemes).set({ status: status === 'ARCHIVED' ? 'FROZEN' : 'PUBLISHED' }).where(eq(s.eventThemes.eventId, event!.id));
    return event!;
  }

  async department() {
    const [faculty] = await this.db.insert(s.faculties).values({ name: `Fakülte ${++this.n}` }).returning();
    return (await this.db.insert(s.departments).values({ facultyId: faculty!.id, name: `Bölüm ${this.n}` }).returning())[0]!;
  }
}
