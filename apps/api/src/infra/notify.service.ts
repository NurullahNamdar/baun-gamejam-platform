import type { EventRole } from '@gj/shared';
import { Injectable } from '@nestjs/common';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import type { Executor } from '../db/client.js';
import { memberships, notifications, users } from '../db/schema/index.js';

export interface Notice { title: string; body?: string; link?: string; dedupeKey?: string }

@Injectable()
export class NotifyService {
  async users(ex: Executor, userIds: readonly string[], notice: Notice): Promise<void> {
    if (userIds.length === 0) return;
    await ex.insert(notifications).values([...new Set(userIds)].map((userId) => ({ userId, ...notice }))).onConflictDoNothing();
  }

  async recipients(ex: Executor, eventId: string, roles: readonly EventRole[]): Promise<{ id: string; email: string; fullName: string }[]> {
    if (roles.length === 0) return [];
    return ex.selectDistinct({ id: users.id, email: users.email, fullName: users.fullName }).from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(and(eq(memberships.eventId, eventId), inArray(memberships.role, [...roles]), isNull(memberships.revokedAt), eq(users.isActive, true)));
  }

  async roles(ex: Executor, eventId: string, roles: readonly EventRole[], notice: Notice): Promise<void> {
    await this.users(ex, (await this.recipients(ex, eventId, roles)).map((u) => u.id), notice);
  }
}
