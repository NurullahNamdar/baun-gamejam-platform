import { DEFAULT_LAYOUT, DEFAULT_THEME } from '@gj/shared';
import { eq } from 'drizzle-orm';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as s from '../dist/db/schema/index.js';
import { AuthService } from '../dist/modules/auth/auth.service.js';
import { Harness } from './harness.js';

const h = new Harness();
beforeAll(() => h.start());
afterAll(() => h.stop());

describe('Kimlik ve oturum', () => {
  it('doğru parolayla oturum açar, HttpOnly çerez verir; çıkıştan sonra oturum geçersizdir', async () => {
    const user = await h.user({}, 'cok-gizli-parola');
    const res = await h.anonymous().request('POST', '/auth/login', { email: user.email, password: 'cok-gizli-parola' });
    expect(res.status).toBe(200);
    const cookie = res.headers.get('set-cookie')!;
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
    const auth = { cookie: cookie.split(';')[0]!, 'x-csrf-token': res.body.csrfToken };
    expect((await h.anonymous().request('GET', '/auth/me', undefined, auth)).body.user.email).toBe(user.email);
    expect((await h.anonymous().request('POST', '/auth/logout', {}, auth)).status).toBe(204);
    expect((await h.anonymous().request('GET', '/auth/me', undefined, auth)).body.user).toBeNull();
  });

  it('beş hatalı denemeden sonra doğru parola da beklemeye takılır', async () => {
    const user = await h.user({}, 'cok-gizli-parola');
    for (let i = 0; i < 5; i++) expect((await h.anonymous().request('POST', '/auth/login', { email: user.email, password: 'yanlis' })).status).toBe(401);
    expect((await h.anonymous().request('POST', '/auth/login', { email: user.email, password: 'cok-gizli-parola' })).status).toBe(429);
  });

  it('hesabın var olup olmadığı yanıttan anlaşılmaz', async () => {
    const user = await h.user({}, 'cok-gizli-parola');
    const a = await h.anonymous().request('POST', '/auth/login', { email: user.email, password: 'yanlis' });
    const b = await h.anonymous().request('POST', '/auth/login', { email: 'yok@gamejam.test', password: 'yanlis' });
    expect([a.status, a.body.code, a.body.message]).toEqual([b.status, b.body.code, b.body.message]);
  });

  it('AT-05: etkinleştirme bağlantısı eş zamanlı 10 istekte bile yalnızca bir kez kullanılabilir', async () => {
    const user = await h.user({ passwordHash: null });
    const link = await h.app.get(AuthService).createLink(h.db, user, 'ACTIVATION', 72);
    const token = new URL(link).searchParams.get('t');
    const results = await Promise.all(Array.from({ length: 10 }, () => h.anonymous().request('POST', '/auth/activate', { token, password: 'yeni-parola-123' })));
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.filter((r) => r.body.code === 'TOKEN_INVALID')).toHaveLength(9);
  });

  it('e-posta kodu yanlış denemelerle tüketilir ve parolalı hesaba koda düşürülemez', async () => {
    const email = 'aday@ogr.balikesir.edu.tr';
    await h.anonymous().request('POST', '/auth/code', { email });
    const [mail] = await h.db.select().from(s.emailOutbox).where(eq(s.emailOutbox.toEmail, email));
    const code = /\d{6}/.exec(mail!.subject)![0];
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) expect((await h.anonymous().request('POST', '/auth/code/verify', { email, code: wrong })).status).toBe(400);
    expect((await h.anonymous().request('POST', '/auth/code/verify', { email, code })).status).toBe(400);
    const staff = await h.user({}, 'cok-gizli-parola');
    expect((await h.anonymous().request('POST', '/auth/code', { email: staff.email })).status).toBe(202);
    expect(await h.db.select().from(s.emailOutbox).where(eq(s.emailOutbox.toEmail, staff.email))).toHaveLength(0);
  });

  it('CSRF: belirteçsiz veya yabancı kaynaklı yazma isteği reddedilir', async () => {
    const me = await h.as(await h.user());
    const body = { fullName: 'Yeni Ad', phone: null, githubUsername: null, portfolioUrl: null };
    expect((await me.request('PATCH', '/me/profile', body, { 'x-csrf-token': 'sahte' })).body.code).toBe('CSRF');
    expect((await me.request('PATCH', '/me/profile', body, { origin: 'https://kotu.example' })).body.code).toBe('CSRF');
    expect((await me.request('PATCH', '/me/profile', body, { origin: 'http://localhost:3000' })).status).toBe(204);
  });

  it('pasifleştirilen hesabın açık oturumu düşer', async () => {
    const admin = await h.as(await h.user({ isSystemAdmin: true }));
    const target = await h.user();
    const client = await h.as(target);
    expect((await client.request('GET', '/me/profile')).status).toBe(200);
    expect((await admin.request('PATCH', `/admin/users/${target.id}`, { isActive: false })).status).toBe(204);
    expect((await client.request('GET', '/me/profile')).status).toBe(401);
  });
});

describe('Etkinlik kapsamı', () => {
  it('AT-07: başka etkinliğin organizatörü 404, rolü yetmeyen üye 403 alır', async () => {
    const [mine, other] = [await h.event(), await h.event()];
    const organizer = await h.member(mine.id, 'ORGANIZER');
    const participant = await h.member(mine.id, 'PARTICIPANT');
    expect((await organizer.request('GET', `/events/${mine.slug}`)).status).toBe(200);
    expect((await organizer.request('GET', `/events/${other.id}`)).status).toBe(404);
    expect((await organizer.request('PATCH', `/events/${other.id}`, { name: 'Ele geçirildi' })).status).toBe(404);
    expect((await participant.request('GET', `/events/${mine.id}`)).status).toBe(403);
    expect((await h.anonymous().request('GET', `/events/${mine.id}`)).status).toBe(401);
  });

  it('sistem yöneticisi, organizatör olmadığı etkinliğin iç verisini göremez', async () => {
    const event = await h.event();
    const admin = await h.as(await h.user({ isSystemAdmin: true }));
    expect((await admin.request('GET', '/events')).status).toBe(200);
    expect((await admin.request('GET', `/events/${event.id}`)).status).toBe(404);
  });

  it('arşivlenmiş etkinliğe yazılamaz, okunabilir', async () => {
    const event = await h.event('RESULTS', 'ARCHIVED');
    const organizer = await h.member(event.id, 'ORGANIZER');
    expect((await organizer.request('GET', `/events/${event.id}`)).status).toBe(200);
    expect((await organizer.request('PATCH', `/events/${event.id}`, { name: 'Değişti' })).body.code).toBe('EVENT_ARCHIVED');
  });

  it('rolü kaldırılan organizatör bir sonraki istekte yetkisini kaybeder; son organizatör kaldırılamaz', async () => {
    const event = await h.event();
    const [a, b] = [await h.member(event.id, 'ORGANIZER'), await h.member(event.id, 'ORGANIZER')];
    const members = (await a.request('GET', `/events/${event.id}/members`)).body as { id: string; userId: string }[];
    const idOf = (userId: string) => members.find((m) => m.userId === userId)!.id;
    expect((await a.request('DELETE', `/events/${event.id}/members/${idOf(b.userId)}`)).status).toBe(204);
    expect((await b.request('GET', `/events/${event.id}`)).status).toBe(404);
    expect((await a.request('DELETE', `/events/${event.id}/members/${idOf(a.userId)}`)).status).toBe(409);
  });

  it('yapılandırma önceki etkinlikten kopyalanır, tarihler yeni yıla kayar, kişiler kopyalanmaz', async () => {
    const source = await h.event();
    await h.db.update(s.quotas).set({ capacity: 21, confirmedCount: 4 }).where(eq(s.quotas.eventId, source.id));
    const admin = await h.as(await h.user({ isSystemAdmin: true }));
    const res = await admin.request('POST', '/events', { name: 'Yeni Jam', slug: 'yeni-jam', year: 2027, copyFromId: source.id });
    expect(res.status).toBe(201);
    const copy = (await admin.request('GET', '/events/yeni-jam')).body;
    expect(copy.status).toBe('DRAFT');
    expect(copy.quotas.map((q: any) => [q.capacity, q.confirmedCount])).toEqual([[21, 0], [21, 0]]);
    const [phase] = await h.db.select().from(s.eventPhases).where(eq(s.eventPhases.eventId, source.id)).orderBy(s.eventPhases.startsAt);
    expect(new Date(copy.phases[0].startsAt).getUTCFullYear()).toBe(phase!.startsAt.getUTCFullYear() + 1);
    expect(await h.db.select().from(s.memberships).where(eq(s.memberships.eventId, res.body.id))).toHaveLength(1);
  });
});

describe('Tema ve dosyalar', () => {
  it('AT-20: yeni tema sürümü yayındaki ve arşivlenmiş temayı değiştirmez', async () => {
    const archived = await h.event('RESULTS', 'ARCHIVED');
    const event = await h.event();
    const organizer = await h.member(event.id, 'ORGANIZER');
    const themeOf = async (id: string, status: 'PUBLISHED' | 'FROZEN') => (await h.db.select().from(s.eventThemes).where(eq(s.eventThemes.eventId, id))).find((t) => t.status === status);
    const frozenBefore = await themeOf(archived.id, 'FROZEN');
    const tokens = { ...DEFAULT_THEME, accent: '#EAEA92' };
    expect((await organizer.request('PUT', `/events/${event.id}/themes/draft`, { tokens, layout: DEFAULT_LAYOUT })).status).toBe(200);
    expect((await themeOf(event.id, 'PUBLISHED'))!.tokens.accent).toBe(DEFAULT_THEME.accent);
    expect((await organizer.request('POST', `/events/${event.id}/themes/publish`)).status).toBe(204);
    expect((await themeOf(event.id, 'PUBLISHED'))!.tokens.accent).toBe('#EAEA92');
    expect(await themeOf(archived.id, 'FROZEN')).toEqual(frozenBefore);
    await expect(h.db.update(s.eventThemes).set({ tokens }).where(eq(s.eventThemes.eventId, archived.id))).rejects.toThrow();
  });

  it('okunmayan renk çifti ve CSS enjeksiyonu denemesi reddedilir', async () => {
    const event = await h.event();
    const organizer = await h.member(event.id, 'ORGANIZER');
    const put = (tokens: object) => organizer.request('PUT', `/events/${event.id}/themes/draft`, { tokens, layout: DEFAULT_LAYOUT });
    const low = await put({ ...DEFAULT_THEME, text: '#222222' });
    expect(low.status).toBe(400);
    expect(low.body.fields['tokens.text']).toMatch(/Kontrast/);
    expect((await put({ ...DEFAULT_THEME, accent: 'red;}body{display:none' })).status).toBe(400);
  });

  it('AT-19: uzantısı değiştirilmiş, zararlı imzalı veya çok büyük dosya reddedilir; görsel yeniden kodlanır', async () => {
    const event = await h.event();
    const organizer = await h.member(event.id, 'ORGANIZER');
    const upload = (bytes: Uint8Array, name: string) => {
      const form = new FormData();
      form.set('file', new Blob([bytes as BlobPart]), name);
      return organizer.request('POST', `/events/${event.id}/themes/draft/logo`, form);
    };
    expect((await upload(Buffer.concat([Buffer.from('MZ'), Buffer.alloc(200)]), 'logo.png')).body.code).toBe('FILE_TYPE');
    expect((await upload(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), 'logo.svg')).body.code).toBe('FILE_TYPE');
    const png = await sharp({ create: { width: 40, height: 40, channels: 3, background: '#31B7BC' } }).withExif({ IFD0: { Artist: 'gizli-kisi' } }).png().toBuffer();
    expect((await upload(png, 'logo.exe')).body.code).toBe('FILE_TYPE');
    expect((await upload(Buffer.concat([png, Buffer.from('EICAR-STANDARD-ANTIVIRUS-TEST-FILE')]), 'logo.png')).body.code).toBe('FILE_UNSAFE');
    expect((await upload(Buffer.concat([png, Buffer.alloc(6 * 1024 * 1024)]), 'logo.png')).body.code).toBe('FILE_TOO_LARGE');
    const ok = await upload(png, '../../etc/logo.png');
    expect(ok.status).toBe(201);
    const [file] = await h.db.select().from(s.files).where(eq(s.files.id, ok.body.logoFileId));
    expect(file!.mime).toBe('image/webp');
    expect(file!.objectKey).toMatch(/^\d{4}\/[0-9a-f-]{36}\.webp$/);
    expect(file!.originalName).not.toContain('/');
  });
});
