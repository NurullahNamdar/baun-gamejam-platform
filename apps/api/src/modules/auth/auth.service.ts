import { Inject, Injectable } from '@nestjs/common';
import { and, count, desc, eq, gt, isNull, lt, ne, sql } from 'drizzle-orm';
import type { CookieOptions } from 'express';
import { sessionCookie } from '../../common/access.guard.js';
import type { AuthUser } from '../../common/context.js';
import { hashPassword, hmac, randomToken, sha256, sixDigitCode, verifyPassword } from '../../common/crypto.js';
import { AppError } from '../../common/errors.js';
import type { Config } from '../../config.js';
import type { Database, Executor } from '../../db/client.js';
import { authTokens, events, loginAttempts, memberships, sessions, users } from '../../db/schema/index.js';
import { DEMO_ACCOUNTS, type DemoKey } from '../../demo/accounts.js';
import { AuditService } from '../../infra/audit.service.js';
import { MailService } from '../../infra/mail.service.js';
import { CONFIG, DB } from '../../infra/tokens.js';

const MINUTE = 60_000;
const SESSION_MS = 7 * 24 * 60 * MINUTE;
const CODE_ATTEMPTS = 5;
export interface NewSession { token: string; csrfToken: string }
type LinkPurpose = 'ACTIVATION' | 'PASSWORD_RESET';

@Injectable()
export class AuthService {
  private readonly dummyHash = hashPassword(randomToken());

  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(CONFIG) private readonly config: Config,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(MailService) private readonly mail: MailService,
  ) {}

  cookie(): { name: string; options: CookieOptions } {
    const secure = this.config.APP_URL.startsWith('https:');
    return { name: sessionCookie(this.config), options: { httpOnly: true, secure, sameSite: 'lax', path: '/', maxAge: SESSION_MS } };
  }

  /** Hesabın var olup olmadığı ne mesajdan ne yanıt süresinden anlaşılır. */
  async login(email: string, password: string, ip: string, userAgent?: string): Promise<NewSession> {
    const ipHash = hmac(this.config.APP_SECRET, ip);
    await this.assertLoginAllowed(email, ipHash);
    const [user] = await this.db.select().from(users).where(eq(users.email, email)).limit(1);
    const matches = await verifyPassword(password, user?.passwordHash ?? await this.dummyHash);
    const success = Boolean(matches && user?.passwordHash && user.isActive);
    await this.db.insert(loginAttempts).values({ email, ipHash, success });
    if (!success || !user) {
      await this.audit.record(this.db, { action: 'auth.login_failed', entityType: 'user', entityId: user?.id });
      throw new AppError('INVALID_CREDENTIALS');
    }
    return this.openSession(this.db, user.id, userAgent);
  }

  private async assertLoginAllowed(email: string, ipHash: string): Promise<void> {
    const since = new Date(Date.now() - 15 * MINUTE);
    const failures = async (match: ReturnType<typeof eq>) => (await this.db.select({ n: count() }).from(loginAttempts)
      .where(and(match, eq(loginAttempts.success, false), gt(loginAttempts.createdAt, since))))[0]!.n;
    if (await failures(eq(loginAttempts.email, email)) >= 5 || await failures(eq(loginAttempts.ipHash, ipHash)) >= 30) {
      throw new AppError('RATE_LIMITED');
    }
  }

  async openSession(ex: Executor, userId: string, userAgent?: string): Promise<NewSession> {
    const token = randomToken();
    const csrfToken = randomToken(24);
    await ex.insert(sessions).values({
      userId, tokenHash: sha256(token), csrfToken, userAgent: userAgent?.slice(0, 200), expiresAt: new Date(Date.now() + SESSION_MS),
    });
    await ex.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, userId));
    return { token, csrfToken };
  }

  async logout(user: AuthUser, everywhere: boolean): Promise<void> {
    await this.db.update(sessions).set({ revokedAt: new Date() })
      .where(and(everywhere ? eq(sessions.userId, user.id) : eq(sessions.id, user.sessionId), isNull(sessions.revokedAt)));
  }

  async describe(user: AuthUser) {
    const rows = await this.db.select({ eventId: events.id, slug: events.slug, name: events.name, status: events.status, year: events.year, role: memberships.role })
      .from(memberships).innerJoin(events, eq(events.id, memberships.eventId))
      .where(and(eq(memberships.userId, user.id), isNull(memberships.revokedAt))).orderBy(desc(events.year), events.name);
    const byEvent = new Map<string, Omit<(typeof rows)[number], 'role'> & { roles: string[] }>();
    for (const { role, ...event } of rows) {
      const entry = byEvent.get(event.eventId) ?? { ...event, roles: [] };
      entry.roles.push(role);
      byEvent.set(event.eventId, entry);
    }
    return {
      id: user.id, email: user.email, fullName: user.fullName, isSystemAdmin: user.isSystemAdmin, hasPassword: user.hasPassword,
      emailVerified: user.emailVerified, mustChangePassword: user.mustChangePassword, csrfToken: user.csrfToken, events: [...byEvent.values()],
    };
  }

  // ── Parolasız giriş: başvuru sahipleri ve oy kullanan ziyaretçiler ──────
  async requestCode(email: string): Promise<void> {
    const [user] = await this.db.select().from(users).where(eq(users.email, email)).limit(1);
    if (user && (user.passwordHash || !user.isActive)) return; // parolası olan hesap koda düşürülemez; yanıt yine aynıdır
    const [recent] = await this.db.select({ n: count() }).from(authTokens)
      .where(and(eq(authTokens.email, email), eq(authTokens.purpose, 'EMAIL_VERIFY'), gt(authTokens.createdAt, new Date(Date.now() - 60 * MINUTE))));
    if (recent!.n >= 5) throw new AppError('RATE_LIMITED');
    const code = sixDigitCode();
    await this.db.transaction(async (tx) => {
      await tx.update(authTokens).set({ usedAt: new Date() })
        .where(and(eq(authTokens.email, email), eq(authTokens.purpose, 'EMAIL_VERIFY'), isNull(authTokens.usedAt)));
      await tx.insert(authTokens).values({
        email, userId: user?.id, purpose: 'EMAIL_VERIFY', tokenHash: hmac(this.config.APP_SECRET, `${email}:${code}`), expiresAt: new Date(Date.now() + 10 * MINUTE),
      });
      await this.mail.queue(tx, { to: email, template: 'auth.code', vars: { kod: code } });
    });
  }

  async verifyCode(email: string, code: string, fullName: string | undefined, userAgent?: string): Promise<NewSession> {
    // Deneme sayısı kontrolden önce atomik artar; paralel istekler sınırı aşamaz.
    const [attempt] = await this.db.update(authTokens).set({ attempts: sql`${authTokens.attempts} + 1` })
      .where(and(eq(authTokens.email, email), eq(authTokens.purpose, 'EMAIL_VERIFY'), isNull(authTokens.usedAt),
        gt(authTokens.expiresAt, sql`now()`), lt(authTokens.attempts, CODE_ATTEMPTS))).returning();
    if (!attempt || attempt.tokenHash !== hmac(this.config.APP_SECRET, `${email}:${code}`)) throw new AppError('TOKEN_INVALID', { message: 'Kod hatalı veya süresi dolmuş.' });
    return this.db.transaction(async (tx) => {
      const [used] = await tx.update(authTokens).set({ usedAt: new Date() }).where(and(eq(authTokens.id, attempt.id), isNull(authTokens.usedAt))).returning();
      if (!used) throw new AppError('TOKEN_INVALID');
      await tx.insert(users).values({ email, fullName: fullName ?? email.split('@')[0]! }).onConflictDoNothing({ target: users.email });
      const [user] = await tx.update(users).set({ emailVerifiedAt: sql`coalesce(${users.emailVerifiedAt}, now())` }).where(eq(users.email, email)).returning();
      if (!user?.isActive || user.passwordHash) throw new AppError('TOKEN_INVALID');
      return this.openSession(tx, user.id, userAgent);
    });
  }

  // ── Tek kullanımlık bağlantılar ─────────────────────────────────────────
  async createLink(ex: Executor, user: { id: string; email: string }, purpose: LinkPurpose, hours: number): Promise<string> {
    await ex.update(authTokens).set({ usedAt: new Date() }).where(and(eq(authTokens.userId, user.id), eq(authTokens.purpose, purpose), isNull(authTokens.usedAt)));
    const token = randomToken();
    await ex.insert(authTokens).values({ userId: user.id, email: user.email, purpose, tokenHash: sha256(token), expiresAt: new Date(Date.now() + hours * 60 * MINUTE) });
    return `${this.config.APP_URL}/${purpose === 'ACTIVATION' ? 'etkinlestir' : 'parola-yenile'}?t=${token}`;
  }

  async requestReset(email: string): Promise<void> {
    const [user] = await this.db.select().from(users).where(and(eq(users.email, email), eq(users.isActive, true))).limit(1);
    if (!user?.passwordHash || this.isDemoAccount(user.email)) return;
    const [recent] = await this.db.select({ n: count() }).from(authTokens)
      .where(and(eq(authTokens.userId, user.id), eq(authTokens.purpose, 'PASSWORD_RESET'), gt(authTokens.createdAt, new Date(Date.now() - 60 * MINUTE))));
    if (recent!.n >= 3) return;
    await this.db.transaction(async (tx) => {
      const link = await this.createLink(tx, user, 'PASSWORD_RESET', 1);
      await this.mail.queue(tx, { to: user.email, template: 'auth.reset', vars: { ad: user.fullName, baglanti: link } });
    });
  }

  /** Koşullu UPDATE bağlantıyı tek seferde tüketir: aynı bağlantı ikinci kez, eş zamanlı bile kullanılamaz (AT-05). */
  async setPasswordWithToken(token: string, purpose: LinkPurpose, password: string, userAgent?: string): Promise<NewSession> {
    const passwordHash = await hashPassword(password);
    return this.db.transaction(async (tx) => {
      const [used] = await tx.update(authTokens).set({ usedAt: new Date() })
        .where(and(eq(authTokens.tokenHash, sha256(token)), eq(authTokens.purpose, purpose), isNull(authTokens.usedAt), gt(authTokens.expiresAt, sql`now()`))).returning();
      if (!used?.userId) throw new AppError('TOKEN_INVALID');
      const [user] = await tx.update(users).set({ passwordHash, mustChangePassword: false, emailVerifiedAt: sql`coalesce(${users.emailVerifiedAt}, now())` })
        .where(and(eq(users.id, used.userId), eq(users.isActive, true))).returning();
      if (!user) throw new AppError('TOKEN_INVALID');
      await tx.update(sessions).set({ revokedAt: new Date() }).where(and(eq(sessions.userId, user.id), isNull(sessions.revokedAt)));
      await this.audit.record(tx, { action: purpose === 'ACTIVATION' ? 'auth.activated' : 'auth.password_reset', entityType: 'user', entityId: user.id });
      return this.openSession(tx, user.id, userAgent);
    });
  }

  async changePassword(user: AuthUser, current: string, next: string): Promise<void> {
    this.assertNotDemoAccount(user.email);
    const [row] = await this.db.select().from(users).where(eq(users.id, user.id));
    if (!row?.passwordHash || !(await verifyPassword(current, row.passwordHash))) {
      throw new AppError('INVALID_CREDENTIALS', { message: 'Mevcut parola hatalı.', fields: { current: 'Mevcut parola hatalı.' } });
    }
    const passwordHash = await hashPassword(next);
    await this.db.transaction(async (tx) => {
      await tx.update(users).set({ passwordHash, mustChangePassword: false }).where(eq(users.id, user.id));
      await tx.update(sessions).set({ revokedAt: new Date() }).where(and(eq(sessions.userId, user.id), ne(sessions.id, user.sessionId), isNull(sessions.revokedAt)));
      await this.audit.record(tx, { action: 'auth.password_changed', entityType: 'user', entityId: user.id });
    });
  }

  // ── Demo ────────────────────────────────────────────────────────────────
  /** Ortak demo hesapları bir ziyaretçinin parola değiştirmesiyle ya da pasifleştirmesiyle kilitlenmesin. */
  private isDemoAccount(email: string): boolean {
    return this.config.DEMO_MODE && DEMO_ACCOUNTS.some((a) => a.email === email);
  }

  assertNotDemoAccount(email: string): void {
    if (this.isDemoAccount(email)) throw new AppError('CONFLICT', { message: 'Ortak demo hesabında bu işlem kapalı.' });
  }

  demoAccounts() {
    return this.config.DEMO_MODE ? DEMO_ACCOUNTS.map(({ key, label, name, hint, path }) => ({ key, label, name, hint, path })) : [];
  }

  async demoLogin(key: DemoKey, userAgent?: string): Promise<NewSession> {
    const account = this.config.DEMO_MODE ? DEMO_ACCOUNTS.find((a) => a.key === key) : undefined;
    const [user] = account ? await this.db.select().from(users).where(and(eq(users.email, account.email), eq(users.isActive, true))) : [];
    if (!user) throw new AppError('NOT_FOUND');
    return this.openSession(this.db, user.id, userAgent);
  }
}
