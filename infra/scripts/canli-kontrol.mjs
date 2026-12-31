#!/usr/bin/env node
/**
 * Yayındaki siteyi dışarıdan denetler (yalnızca okur, bir kez demo oturumu açıp kapatır).
 * Kullanım: node infra/scripts/canli-kontrol.mjs https://gamejam.ornek.com https://oyun.ornek.com
 * Oturum adımları yalnızca DEMO_MODE açık kurulumda çalışır; kapalıysa --demosuz ekleyin.
 */
const [app, games] = process.argv.slice(2).filter((a) => !a.startsWith('--')).map((u) => new URL(u).origin);
if (!app || !games) { console.error('Kullanım: node infra/scripts/canli-kontrol.mjs <site adresi> <oyun adresi>'); process.exit(2); }
let failed = 0;
async function check(name, run) {
  try { const note = await run(); console.log(`✓ ${name}${note ? ` (${note})` : ''}`); }
  catch (error) { failed++; console.log(`✗ ${name}: ${error.cause?.code ?? error.message}`); }
}
const expect = (ok, message) => { if (!ok) throw new Error(message); };
const get = (url, init) => fetch(url, { redirect: 'manual', ...init });

await check('API ve veritabanı yanıt veriyor', async () => { const t = performance.now(); expect((await (await get(`${app}/api/v1/health`)).json()).status === 'ok', 'sağlıksız'); return `${Math.round(performance.now() - t)} ms`; });
await check('Ana sayfa, güvenlik başlıklarıyla açılıyor', async () => {
  const r = await get(`${app}/`); expect(r.status === 200, `HTTP ${r.status}`);
  const csp = r.headers.get('content-security-policy') ?? '';
  expect(/script-src 'self' 'nonce-/.test(csp) && !csp.includes('unsafe-eval'), 'betik politikası zayıf');
  expect(csp.includes(`frame-src ${games}`), 'oyun adresi politikada yok');
  expect(r.headers.get('x-frame-options') === 'DENY' && r.headers.get('x-content-type-options') === 'nosniff', 'başlık eksik');
});
if (app.startsWith('https:') && !app.includes('localhost')) {
  await check('HTTP isteği HTTPS adresine yönleniyor, HSTS açık', async () => {
    const r = await get(`http://${new URL(app).host}/`); expect([301, 308].includes(r.status) && r.headers.get('location')?.startsWith(app), `HTTP ${r.status}`);
    expect((await get(app)).headers.get('strict-transport-security'), 'HSTS yok');
  });
}
await check('Oturum açmadan korumalı uç nokta 401', async () => { const r = await get(`${app}/api/v1/admin/users`); expect(r.status === 401, `HTTP ${r.status}`); });
await check('Bozuk istekte iç ayrıntı sızmıyor', async () => {
  const text = await (await get(`${app}/api/v1/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json', origin: app }, body: '{bozuk' })).text();
  expect(!/at \w+.*\(|node_modules|select /i.test(text), 'yığın izi veya SQL göründü');
});
let slugs = [];
await check('Örnek etkinlikler yayında', async () => { const home = await (await get(`${app}/api/v1/public/home`)).json(); slugs = JSON.stringify(home).match(/"slug":"[^"]+"/g) ?? []; expect(slugs.length >= 3, `${slugs.length} kayıt`); });
await check('Oyun ayrı adreste ve sandbox içinde sunuluyor', async () => {
  const list = JSON.stringify(await (await get(`${app}/api/v1/public/home`)).json()); const slug = /"ters-2026"/.test(list) ? 'ters-2026' : 'fener-2025';
  const game = await (await get(`${app}/api/v1/public/games/${slug}`)).json();
  expect(game.build?.playUrl?.startsWith(games), 'oyun adresi yanlış');
  const r = await get(game.build.playUrl); expect(r.status === 200, `HTTP ${r.status}`);
  expect((r.headers.get('content-security-policy') ?? '').startsWith('sandbox '), 'sandbox yok');
});
await check('Oyun adresinden API erişilemiyor', async () => { const r = await get(`${games}/api/v1/health`); expect(r.status === 404, `HTTP ${r.status}`); });

if (!process.argv.includes('--demosuz')) {
  let cookie = '', csrf = '';
  await check('Demo oturumu açılıyor, çerez güvenli', async () => {
    const r = await get(`${app}/api/v1/auth/demo`, { method: 'POST', headers: { 'content-type': 'application/json', origin: app }, body: JSON.stringify({ key: 'organizator' }) });
    expect(r.ok, `HTTP ${r.status}`);
    const all = r.headers.getSetCookie(); cookie = all.map((c) => c.split(';')[0]).join('; ');
    const session = all.find((c) => c.startsWith('__Host-gj=')); expect(session && /HttpOnly/i.test(session) && /Secure/i.test(session) && /SameSite=/i.test(session), 'çerez nitelikleri eksik');
    csrf = (await r.json()).csrfToken;
  });
  await check('Panel açılıyor', async () => { const r = await get(`${app}/panel`, { headers: { cookie } }); expect(r.status === 200, `HTTP ${r.status}`); });
  await check('CSRF belirteci olmadan yazma reddediliyor', async () => { const r = await get(`${app}/api/v1/auth/logout`, { method: 'POST', headers: { cookie, origin: app } }); expect(r.status === 403, `HTTP ${r.status}`); });
  await check('Çıkıştan sonra oturum geçersiz', async () => {
    const out = await get(`${app}/api/v1/auth/logout`, { method: 'POST', headers: { cookie, origin: app, 'x-csrf-token': csrf } }); expect(out.ok, `çıkış HTTP ${out.status}`);
    const r = await get(`${app}/api/v1/admin/users`, { headers: { cookie } }); expect(r.status === 401, `HTTP ${r.status}`);
  });
}
console.log(failed ? `\n${failed} kontrol başarısız.` : '\nBütün kontroller geçti.');
process.exit(failed ? 1 : 0);
