import { z } from 'zod';

const Env = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(3001),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  /** Kullanıcının tarayıcıda gördüğü adres; Origin kontrolü ve e-posta bağlantıları bunu kullanır. */
  APP_URL: z.url(),
  /** HTML5 oyunların sunulduğu ayrı origin. APP_URL ile aynı olamaz. */
  GAMES_URL: z.url(),
  /** QR kod ve IP özetleri için HMAC anahtarı. */
  APP_SECRET: z.string().min(32),
  STORAGE_DIR: z.string().min(1).default('./.storage'),
  SMTP_URL: z.string().optional(),
  MAIL_FROM: z.string().default('BAÜN Game Jam <no-reply@gamejam.test>'),
  GITHUB_API_URL: z.url().default('https://api.github.com'),
  GITHUB_TOKEN: z.string().optional(),
  /** Herkese açık sayfaların API içindeki önbellek süresi (saniye). 0 kapatır. */
  PUBLIC_CACHE_SECONDS: z.coerce.number().int().min(0).default(10),
  DEMO_MODE: z.stringbool().default(false),
  DEMO_PASSWORD: z.string().min(10).optional(),
}).refine((e) => new URL(e.APP_URL).origin !== new URL(e.GAMES_URL).origin, {
  path: ['GAMES_URL'], message: 'Oyunlar ana siteden ayrı bir origin üzerinden sunulmalı.',
}).refine((e) => !e.DEMO_MODE || e.DEMO_PASSWORD, { path: ['DEMO_PASSWORD'], message: 'DEMO_MODE açıkken zorunlu.' });

export type Config = z.infer<typeof Env>;

/** Eksik veya geçersiz ortam değişkeninde uygulama başlamaz; değerler hata mesajına yazılmaz. */
export function loadConfig(source: NodeJS.ProcessEnv = process.env): Config {
  const parsed = Env.safeParse(Object.fromEntries(Object.entries(source).filter(([, value]) => value !== ''))); // boş değer = tanımsız
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Ortam değişkenleri geçersiz:\n${lines.join('\n')}`);
  }
  return parsed.data;
}
