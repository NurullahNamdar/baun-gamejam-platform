import { argon2, createHash, createHmac, randomBytes, randomInt, timingSafeEqual, type BinaryLike } from 'node:crypto';
import { promisify } from 'node:util';

const argon2Async = promisify(argon2) as (
  algorithm: 'argon2id',
  options: { message: BinaryLike; nonce: BinaryLike; parallelism: number; tagLength: number; memory: number; passes: number },
) => Promise<Buffer>;

/** OWASP önerisi: argon2id, 19 MiB bellek, 2 geçiş, 1 kanal. */
const PARAMS = { memory: 19_456, passes: 2, parallelism: 1, tagLength: 32 };

export async function hashPassword(password: string): Promise<string> {
  const nonce = randomBytes(16);
  const tag = await argon2Async('argon2id', { ...PARAMS, message: password, nonce });
  return ['argon2id', PARAMS.memory, PARAMS.passes, nonce.toString('base64url'), tag.toString('base64url')].join('$');
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [algorithm, memory, passes, nonce, tag] = stored.split('$');
  if (algorithm !== 'argon2id' || !nonce || !tag) return false;
  const expected = Buffer.from(tag, 'base64url');
  const actual = await argon2Async('argon2id', {
    ...PARAMS, memory: Number(memory), passes: Number(passes), message: password, nonce: Buffer.from(nonce, 'base64url'),
  });
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export const randomToken = (bytes = 32): string => randomBytes(bytes).toString('base64url');
export const sixDigitCode = (): string => randomInt(0, 1_000_000).toString().padStart(6, '0');
export const sha256 = (value: string): string => createHash('sha256').update(value).digest('hex');
export const hmac = (secret: string, value: string): string => createHmac('sha256', secret).update(value).digest('base64url');

export function safeEqual(a: string, b: string): boolean {
  const [x, y] = [Buffer.from(a), Buffer.from(b)];
  return x.length === y.length && timingSafeEqual(x, y);
}
