import { Inject, Injectable } from '@nestjs/common';
import { and, eq, isNull, or, sql } from 'drizzle-orm';
import nodemailer, { type Transporter } from 'nodemailer';
import { log } from '../common/logger.js';
import type { Config } from '../config.js';
import type { Database, Executor } from '../db/client.js';
import { emailOutbox, emailTemplates } from '../db/schema/index.js';
import { MAIL_TEMPLATES, type MailTemplateKey } from './mail.templates.js';
import { CONFIG, DB } from './tokens.js';

export interface QueueMail {
  to: string;
  template: MailTemplateKey;
  vars: Record<string, string>;
  eventId?: string | null;
  dedupeKey?: string;
  relatedType?: string;
  relatedId?: string;
}

const MAX_ATTEMPTS = 5;
export const renderTemplate = (text: string, vars: Record<string, string>) =>
  text.replace(/\{\{\s*([\w]+)\s*\}\}/g, (_, key: string) => vars[key] ?? '');
/** Gönderilen e-postanın kopyasında tek kullanımlık kod ve bağlantı belirteci kalmaz; veritabanında yalnızca özetleri durur. */
export const withoutSecrets = (text: string) => text.replace(/([?&]t=)[\w-]+/g, '$1[gizlendi]').replace(/\b\d{6}\b/g, '[gizlendi]');
const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

@Injectable()
export class MailService {
  private transport?: Transporter;

  constructor(@Inject(DB) private readonly db: Database, @Inject(CONFIG) private readonly config: Config) {}

  /**
   * Outbox deseni: e-posta, onu doğuran işlemle aynı transaction'da kuyruğa yazılır ve worker tarafından gönderilir.
   * Gönderim hatası işlemi geri almaz (AT-04).
   */
  async queue(ex: Executor, mail: QueueMail): Promise<void> {
    const [custom] = await ex.select().from(emailTemplates)
      .where(and(eq(emailTemplates.key, mail.template), mail.eventId ? or(eq(emailTemplates.eventId, mail.eventId), isNull(emailTemplates.eventId)) : isNull(emailTemplates.eventId)))
      .orderBy(sql`${emailTemplates.eventId} nulls last`).limit(1);
    const template = custom ?? MAIL_TEMPLATES[mail.template];
    await ex.insert(emailOutbox).values({
      eventId: mail.eventId ?? null, toEmail: mail.to, templateKey: mail.template,
      subject: renderTemplate(template.subject, mail.vars), body: renderTemplate(template.body, mail.vars),
      dedupeKey: mail.dedupeKey, relatedType: mail.relatedType, relatedId: mail.relatedId,
    }).onConflictDoNothing({ target: emailOutbox.dedupeKey });
  }

  /** Worker çağırır. SKIP LOCKED sayesinde iki worker aynı e-postayı almaz. */
  async deliverPending(limit = 20): Promise<number> {
    const claimed = await this.db.execute<{ id: string }>(sql`
      update email_outbox set status = 'SENDING', attempts = attempts + 1, next_attempt_at = now() + interval '5 minutes'
      where id in (
        select id from email_outbox where status in ('PENDING', 'SENDING') and next_attempt_at <= now()
        order by next_attempt_at limit ${limit} for update skip locked
      ) returning id`);
    for (const { id } of claimed.rows) {
      const [mail] = await this.db.select().from(emailOutbox).where(eq(emailOutbox.id, id));
      if (!mail) continue;
      try {
        await this.send(mail.toEmail, mail.subject, mail.body);
        await this.db.update(emailOutbox).set({ status: 'SENT', sentAt: new Date(), lastError: null, ...(this.config.SMTP_URL && { subject: withoutSecrets(mail.subject), body: withoutSecrets(mail.body) }) }).where(eq(emailOutbox.id, id));
      } catch (error) {
        const failed = mail.attempts >= MAX_ATTEMPTS;
        await this.db.update(emailOutbox).set({
          status: failed ? 'FAILED' : 'PENDING',
          nextAttemptAt: new Date(Date.now() + 2 ** mail.attempts * 60_000),
          lastError: error instanceof Error ? (error as { code?: string }).code ?? error.name : 'UNKNOWN',
        }).where(eq(emailOutbox.id, id));
        log('warn', 'mail.failed', { outboxId: id, attempts: mail.attempts, final: failed });
      }
    }
    return claimed.rows.length;
  }

  private async send(to: string, subject: string, body: string): Promise<void> {
    if (!this.config.SMTP_URL) return; // demo: dışarıya gerçek e-posta gitmez, içerik kuyrukta görülebilir
    this.transport ??= nodemailer.createTransport(this.config.SMTP_URL);
    const html = escapeHtml(body).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>').replace(/\n/g, '<br>');
    await this.transport.sendMail({ from: this.config.MAIL_FROM, to, subject, text: body, html: `<div style="font:16px/1.6 sans-serif">${html}</div>` });
  }
}
