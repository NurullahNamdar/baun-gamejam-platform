import type { EventRole } from '@gj/shared';
import { Inject, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { and, eq, gt, isNull, or } from 'drizzle-orm';
import { z } from 'zod';
import type { Config } from '../config.js';
import type { Database } from '../db/client.js';
import { events, memberships, sessions, users } from '../db/schema/index.js';
import { CONFIG, DB } from '../infra/tokens.js';
import { AuthUser, requestContext, type AppRequest } from './context.js';
import { safeEqual, sha256 } from './crypto.js';
import { AppError } from './errors.js';
import { ACCESS, RATE, type Access } from './http.js';

export const sessionCookie = (config: Config) => (config.APP_URL.startsWith('https:') ? '__Host-gj' : 'gj_session');
export const SESSION_IDLE_MS = 24 * 60 * 60 * 1000;
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Tek API süreci için bellek içi sabit pencere sayacı (bkz. ADR-0002). */
class RateLimiter {
  private readonly hits = new Map<string, { count: number; resetAt: number }>();
  check(key: string, max: number, seconds: number): void {
    const now = Date.now();
    if (this.hits.size > 50_000) for (const [k, v] of this.hits) if (v.resetAt < now) this.hits.delete(k);
    const entry = this.hits.get(key);
    if (!entry || entry.resetAt < now) { this.hits.set(key, { count: 1, resetAt: now + seconds * 1000 }); return; }
    if (++entry.count > max) throw new AppError('RATE_LIMITED');
  }
}

/** Bütün istekler buradan geçer: hız sınırı → oturum → CSRF → rol ve etkinlik kapsamı. Kaynak sahipliği servislerdedir. */
@Injectable()
export class AccessGuard implements CanActivate {
  private readonly limiter = new RateLimiter();

  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(CONFIG) private readonly config: Config,
    @Inject(Reflector) private readonly reflector: Reflector,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<AppRequest>();
    const targets = [ctx.getHandler(), ctx.getClass()];
    const access = this.reflector.getAllAndOverride<Access | undefined>(ACCESS, targets) ?? { kind: 'user' };
    const writing = !SAFE_METHODS.has(req.method);

    if (this.config.NODE_ENV !== 'test') this.limiter.check(`ip:${req.ip}`, 3000, 60); // kampüs ağında yüzlerce kişi tek IP'den çıkabilir
    req.user = await this.loadUser(req);
    if (req.user) {
      requestContext.setUser(req.user.id);
      if (this.config.NODE_ENV !== 'test') this.limiter.check(`user:${req.user.id}`, 600, 60);
    }
    const rate = this.reflector.getAllAndOverride<{ max: number; seconds: number } | undefined>(RATE, targets);
    if (rate) this.limiter.check(`${ctx.getClass().name}.${ctx.getHandler().name}:${req.user?.id ?? req.ip}`, rate.max, rate.seconds);

    if (writing) this.checkCsrf(req);
    if (access.kind === 'public') return true;

    const user = req.user;
    if (!user) throw new AppError('UNAUTHENTICATED');
    if (user.mustChangePassword && writing && !req.path.includes('/auth/')) throw new AppError('PASSWORD_CHANGE_REQUIRED');
    if (access.kind === 'global') {
      if (!user.isSystemAdmin) throw new AppError('FORBIDDEN');
      return true;
    }
    if (access.kind === 'event') {
      const event = await this.loadEvent(String(req.params.event ?? ''));
      // Etkinlikte hiç rolü olmayana kaynağın varlığı bildirilmez.
      if (!event || user.rolesIn(event.id).length === 0) throw new AppError('NOT_FOUND');
      if (!access.anyOf.some((p) => user.can(event.id, p))) throw new AppError('FORBIDDEN');
      if (writing && event.status === 'ARCHIVED' && !access.allowArchived) throw new AppError('EVENT_ARCHIVED');
      req.event = event;
    }
    return true;
  }

  private async loadEvent(ref: string) {
    const match = z.uuid().safeParse(ref).success ? eq(events.id, ref) : eq(events.slug, ref);
    return (await this.db.select().from(events).where(match).limit(1))[0];
  }

  private async loadUser(req: AppRequest): Promise<AuthUser | undefined> {
    const token = (req.cookies as Record<string, string> | undefined)?.[sessionCookie(this.config)];
    if (!token) return undefined;
    const now = new Date();
    const [row] = await this.db.select({ session: sessions, user: users }).from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .where(and(
        eq(sessions.tokenHash, sha256(token)), isNull(sessions.revokedAt), eq(users.isActive, true),
        gt(sessions.expiresAt, now), gt(sessions.lastSeenAt, new Date(now.getTime() - SESSION_IDLE_MS)),
      )).limit(1);
    if (!row) return undefined;
    if (now.getTime() - row.session.lastSeenAt.getTime() > 60_000) {
      await this.db.update(sessions).set({ lastSeenAt: now }).where(eq(sessions.id, row.session.id));
    }
    const roles = new Map<string, EventRole[]>();
    const active = await this.db.select({ eventId: memberships.eventId, role: memberships.role }).from(memberships)
      .where(and(eq(memberships.userId, row.user.id), or(isNull(memberships.revokedAt))));
    for (const m of active) roles.set(m.eventId, [...(roles.get(m.eventId) ?? []), m.role]);
    const u = row.user;
    return new AuthUser(
      u.id, u.email, u.fullName, u.isSystemAdmin, u.mustChangePassword, u.emailVerifiedAt !== null, u.passwordHash !== null,
      row.session.id, row.session.csrfToken, roles,
    );
  }

  /** Origin her yazma isteğinde, oturuma bağlı belirteç ise oturum varken zorunludur. */
  private checkCsrf(req: AppRequest): void {
    const origin = req.get('origin');
    if (origin && origin !== new URL(this.config.APP_URL).origin) throw new AppError('CSRF');
    if (req.user && !safeEqual(req.get('x-csrf-token') ?? '', req.user.csrfToken)) throw new AppError('CSRF');
  }
}
