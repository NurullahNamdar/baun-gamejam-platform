import type { EventPermission, GlobalPermission } from '@gj/shared';
import { createParamDecorator, SetMetadata, type ExecutionContext, type PipeTransform } from '@nestjs/common';
import { z, ZodError } from 'zod';
import type { AppRequest, AuthUser, EventRow } from './context.js';
import { AppError, zodFields } from './errors.js';

export const ACCESS = 'gj:access';
export const RATE = 'gj:rate';
export type Access =
  | { kind: 'public' }
  | { kind: 'user' }
  | { kind: 'global'; permission: GlobalPermission }
  | { kind: 'event'; anyOf: EventPermission[]; allowArchived: boolean };

/** Oturum gerektirmez. Belirtilmeyen her uç nokta oturum ister. */
export const Public = () => SetMetadata(ACCESS, { kind: 'public' } satisfies Access);
/** Yalnızca oturum yeterli; kaynak sahipliğini servis denetler. */
export const SignedIn = () => SetMetadata(ACCESS, { kind: 'user' } satisfies Access);
export const GlobalCan = (permission: GlobalPermission) => SetMetadata(ACCESS, { kind: 'global', permission } satisfies Access);
/** Rotadaki :event etkinliğinde bu izinlerden en az biri gerekir. */
export const Can = (...anyOf: EventPermission[]) => SetMetadata(ACCESS, { kind: 'event', anyOf, allowArchived: false } satisfies Access);
/** Arşivlenmiş etkinlikte de yazılabilen istisnalar (ör. belge iptali). */
export const CanEvenArchived = (...anyOf: EventPermission[]) => SetMetadata(ACCESS, { kind: 'event', anyOf, allowArchived: true } satisfies Access);
/** Uç noktaya özel sınır: pencere (saniye) başına istek. Kullanıcı varsa kullanıcıya, yoksa IP'ye göre. */
export const Limit = (max: number, seconds: number) => SetMetadata(RATE, { max, seconds });

const request = (ctx: ExecutionContext) => ctx.switchToHttp().getRequest<AppRequest>();
export const Me = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser | undefined => request(ctx).user);
export const Ev = createParamDecorator((_: unknown, ctx: ExecutionContext): EventRow | undefined => request(ctx).event);
export const Ip = createParamDecorator((_: unknown, ctx: ExecutionContext): string => request(ctx).ip ?? 'unknown');

class ZodPipe<S extends z.ZodType> implements PipeTransform<unknown, z.output<S>> {
  constructor(private readonly schema: S) {}
  transform(value: unknown): z.output<S> {
    const result = this.schema.safeParse(value ?? {});
    if (!result.success) throw new AppError('VALIDATION', { fields: zodFields(result.error as ZodError) });
    return result.data;
  }
}
export const zod = <S extends z.ZodType>(schema: S) => new ZodPipe(schema);

class UuidPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (!z.uuid().safeParse(value).success) throw new AppError('NOT_FOUND');
    return value;
  }
}
export const uuid = new UuidPipe();

export const Page = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export interface Paged<T> { items: T[]; total: number; page: number; pageSize: number }

export const zText = (max: number, min = 1) => z.string().trim().min(min, min ? 'Bu alan zorunlu.' : undefined).max(max);
export const zUrl = z.url({ protocol: /^https?$/, message: 'Geçerli bir http(s) bağlantısı girin.' }).max(500);
export const zOptionalUrl = z.union([zUrl, z.literal('').transform(() => null), z.null()]).optional().transform((v) => v ?? null);
export const zDate = z.iso.datetime({ offset: true }).transform((v) => new Date(v));
export const zEmail = z.string().trim().toLowerCase().pipe(z.email('Geçerli bir e-posta girin.')).pipe(z.string().max(254));
export const zPassword = z.string().min(10, 'Parola en az 10 karakter olmalı.').max(200);
export const zMoney = z.number().min(0).max(10_000_000).transform((tl) => Math.round(tl * 100));
