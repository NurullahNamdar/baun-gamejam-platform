import { ERRORS, type ApiErrorBody, type ErrorCode } from '@gj/shared';
import { Catch, HttpException, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import multer from 'multer';
import { ZodError } from 'zod';
import { pgError } from '../db/client.js';
import type { AppRequest } from './context.js';
import { log } from './logger.js';

export class AppError extends Error {
  constructor(readonly code: ErrorCode, readonly options: { message?: string; fields?: Record<string, string> } = {}) {
    super(options.message ?? ERRORS[code][1]);
  }
}

/** Kayıt yoksa ya da başka etkinliğe aitse aynı yanıt döner; varlık bilgisi sızmaz. */
export function found<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new AppError('NOT_FOUND');
  return value;
}

export function zodFields(error: ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) fields[issue.path.join('.') || '_'] ??= issue.message;
  return fields;
}

const PG_CODES: Record<string, ErrorCode> = {
  GJ001: 'THEME_LOCKED', GJ002: 'PAYOUT_LOCKED', GJ003: 'REVIEW_LOCKED', GJ004: 'BUILD_FINALIZED', GJ005: 'FORBIDDEN',
  '23505': 'CONFLICT', '23503': 'CONFLICT', '23P01': 'CONFLICT', '23514': 'VALIDATION', '22P02': 'NOT_FOUND', '40001': 'CONFLICT',
};
const CONSTRAINTS: Record<string, ErrorCode> = {
  applications_one_per_user: 'DUPLICATE_APPLICATION', applications_one_per_student: 'DUPLICATE_APPLICATION',
  attendance_once: 'ALREADY_CHECKED_IN', public_votes_once: 'ALREADY_VOTED', quotas_not_exceeded: 'QUOTA_FULL',
};
const HTTP_CODES: Record<number, ErrorCode> = {
  400: 'VALIDATION', 401: 'UNAUTHENTICATED', 403: 'FORBIDDEN', 404: 'NOT_FOUND', 413: 'FILE_TOO_LARGE', 429: 'RATE_LIMITED',
};

function toAppError(error: unknown): AppError | null {
  if (error instanceof AppError) return error;
  if (error instanceof ZodError) return new AppError('VALIDATION', { fields: zodFields(error) });
  if (error instanceof multer.MulterError) return new AppError(error.code === 'LIMIT_FILE_SIZE' ? 'FILE_TOO_LARGE' : 'VALIDATION');
  const pg = pgError(error);
  if (pg) {
    const code = (pg.constraint && CONSTRAINTS[pg.constraint]) || PG_CODES[pg.code];
    if (code) return new AppError(code);
  }
  if (error instanceof HttpException) {
    const code = HTTP_CODES[error.getStatus()];
    if (code) return new AppError(code);
  }
  return null;
}

/** Merkezi hata yönetimi: istemciye yalnızca kod, Türkçe mesaj ve istek numarası gider. */
@Catch()
export class ErrorFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost): void {
    const req = host.switchToHttp().getRequest<AppRequest>();
    const res = host.switchToHttp().getResponse<Response>();
    let known = toAppError(error);
    if (!known) {
      known = new AppError('INTERNAL');
      log('error', 'unhandled', { requestId: req.requestId, error: error instanceof Error ? error.stack : String(error) });
    }
    if (res.headersSent) { res.end(); return; }
    const body: ApiErrorBody = {
      code: known.code, message: known.message, requestId: req.requestId,
      ...(known.options.fields && { fields: known.options.fields }),
    };
    res.status(ERRORS[known.code][0]).json(body);
  }
}
