import { Injectable } from '@nestjs/common';
import { requestContext } from '../common/context.js';
import { redact } from '../common/logger.js';
import type { Executor } from '../db/client.js';
import { auditLogs } from '../db/schema/index.js';

export interface AuditEntry {
  action: string;
  entityType: string;
  entityId?: string;
  eventId?: string | null;
  detail?: Record<string, unknown>;
}

@Injectable()
export class AuditService {
  /** Denetlenen işlemle aynı transaction'da yazılır: işlem geri alınırsa kayıt da geri alınır. */
  async record(ex: Executor, entry: AuditEntry): Promise<void> {
    const ctx = requestContext.get();
    await ex.insert(auditLogs).values({
      action: entry.action, entityType: entry.entityType, entityId: entry.entityId, eventId: entry.eventId ?? null,
      detail: entry.detail && (redact(entry.detail) as Record<string, unknown>),
      actorId: ctx?.userId ?? null, requestId: ctx?.requestId,
    });
  }
}
