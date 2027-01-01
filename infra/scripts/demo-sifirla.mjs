#!/usr/bin/env node
/** Demo verisini başlangıç haline döndürür. Kullanım: node infra/scripts/demo-sifirla.mjs https://gamejam.ornek.com (yalnızca DEMO_MODE açık kurulumda çalışır) */
const app = new URL(process.argv[2] ?? '').origin;
const json = { 'content-type': 'application/json', origin: app };
const login = await fetch(`${app}/api/v1/auth/demo`, { method: 'POST', headers: json, body: JSON.stringify({ key: 'yonetici' }) });
if (!login.ok) throw new Error(`giriş HTTP ${login.status}`);
const cookie = login.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
const { csrfToken } = await login.json();
const reset = await fetch(`${app}/api/v1/admin/demo/reset`, { method: 'POST', headers: { origin: app, cookie, 'x-csrf-token': csrfToken } });
if (!reset.ok) throw new Error(`sıfırlama HTTP ${reset.status}: ${await reset.text()}`);
// Sıfırlama arka planda çalışır: önce eski oturumlar düşer, sonra örnek etkinlikler yeniden yüklenir.
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const gone = async () => (await fetch(`${app}/api/v1/admin/users`, { headers: { cookie } })).status === 401;
for (let i = 0; i < 60 && !(await gone().catch(() => false)); i++) await wait(2000);
if (!(await gone())) throw new Error('sıfırlama 2 dakikada başlamadı');
await wait(30_000);
const home = JSON.stringify(await (await fetch(`${app}/api/v1/public/home`)).json());
if (!home.includes('baun-game-jam-2027')) throw new Error('örnek etkinlikler yüklenmedi');
console.log('Demo verisi başlangıç halinde.');
