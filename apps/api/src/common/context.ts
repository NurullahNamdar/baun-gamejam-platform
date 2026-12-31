import { AsyncLocalStorage } from 'node:async_hooks';
import type { EventPermission, EventRole } from '@gj/shared';
import { rolesHavePermission } from '@gj/shared';
import type { Request } from 'express';
import type { events } from '../db/schema/index.js';

export type EventRow = typeof events.$inferSelect;

/** İstek başına bir kez, veritabanından yüklenir; rol veya üyelik değişikliği bir sonraki istekte geçerlidir. */
export class AuthUser {
  constructor(
    readonly id: string,
    readonly email: string,
    readonly fullName: string,
    readonly isSystemAdmin: boolean,
    readonly mustChangePassword: boolean,
    readonly emailVerified: boolean,
    readonly hasPassword: boolean,
    readonly sessionId: string,
    readonly csrfToken: string,
    private readonly rolesByEvent: ReadonlyMap<string, readonly EventRole[]>,
  ) {}

  rolesIn(eventId: string): readonly EventRole[] {
    return this.rolesByEvent.get(eventId) ?? [];
  }

  can(eventId: string, permission: EventPermission): boolean {
    return rolesHavePermission(this.rolesIn(eventId), permission);
  }

  eventIds(): string[] {
    return [...this.rolesByEvent.keys()];
  }
}

export interface AppRequest extends Request {
  requestId: string;
  user?: AuthUser;
  event?: EventRow;
}

interface Store { requestId: string; userId?: string }
const storage = new AsyncLocalStorage<Store>();

/** Denetim kaydı ve loglar, isteğin kimliğine parametre taşımadan buradan ulaşır. */
export const requestContext = {
  run: <T>(store: Store, fn: () => T): T => storage.run(store, fn),
  get: (): Store | undefined => storage.getStore(),
  setUser(userId: string): void {
    const store = storage.getStore();
    if (store) store.userId = userId;
  },
};
