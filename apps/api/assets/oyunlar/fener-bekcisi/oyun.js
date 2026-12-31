'use strict';
/* Işığı gemilere tut. Yeterince aydınlanan gemi limana döner; karanlıkta kalan kayalıklara çarpar. */
let aci, gemiler, bekleme, can, dalga;
const M = { x: 240, y: 268 };
Oyun({
  baslik: 'Fener Bekçisi', ipucu: 'Işığı fareyle, parmağınla veya ok tuşlarıyla çevir', renk: '#F2C94C',
  hazirla() { aci = -1.57; gemiler = []; can = 3; dalga = 0; },
  baslat() { aci = -1.57; gemiler = []; bekleme = 0.6; can = 3; dalga = 0; },
  adim(o, dt) {
    const yon = o.yon().x;
    if (yon) aci += yon * 2.4 * dt;
    else if (!o.girdi.tus.size) aci += (Math.atan2(o.girdi.y - M.y, o.girdi.x - M.x) - aci) * Math.min(1, 10 * dt);
    aci = Math.max(-3.05, Math.min(-0.09, aci));
    dalga += dt;
    bekleme -= dt;
    if (bekleme <= 0) {
      const sol = Math.random() < 0.5;
      gemiler.push({ x: sol ? -20 : 500, y: o.rasgele(60, 170), hx: (sol ? 1 : -1) * o.rasgele(20, 30 + dalga * 0.6), isik: 0, donuyor: false });
      bekleme = Math.max(0.7, 2.6 - dalga * 0.03);
    }
    for (const g of gemiler) {
      if (g.donuyor) { g.x -= Math.sign(g.hx) * 90 * dt; g.y -= 14 * dt; continue; }
      const hedef = Math.atan2(M.y - 20 - g.y, M.x - g.x), hiz = Math.abs(g.hx) + 8;
      g.x += Math.cos(hedef) * hiz * dt; g.y += Math.sin(hedef) * hiz * 0.7 * dt;
      const fark = Math.abs(Math.atan2(g.y - M.y, g.x - M.x) - aci);
      g.isik = Math.max(0, g.isik + (fark < 0.16 ? 1.5 : -0.35) * dt);
      if (g.isik >= 1) { g.donuyor = true; o.puan(10); o.bip(660); }
      else if (Math.hypot(g.x - M.x, g.y - M.y) < 62) { g.bitti = true; o.salla(8); o.bip(140, 0.25, 'sawtooth'); if (--can === 0) o.bitir(); }
    }
    gemiler = gemiler.filter((g) => !g.bitti && g.x > -40 && g.x < 520);
  },
  ciz(o, t) {
    const { c } = o;
    ['#0B0A1F', '#121040', '#1B1A5A', '#24307A'].forEach((r, i) => o.dikdortgen(r, 0, i * 22, 480, 22));
    for (let i = 0; i < 40; i++) o.dikdortgen('#B9BAD3', (i * 97) % 480, (i * 53) % 80, 1 + (i % 3 === 0), 1);
    for (let y = 88; y < 300; y += 6) { o.dikdortgen(y % 12 ? '#0E2A44' : '#103252', 0, y, 480, 6); o.dikdortgen('#1B5A73', (Math.sin(t + y) * 40 + y * 13) % 480, y, 26, 1); }
    c.save(); c.globalCompositeOperation = 'lighter';
    const g = c.createRadialGradient(M.x, M.y - 34, 10, M.x, M.y - 34, 300);
    g.addColorStop(0, 'rgba(255,224,130,.75)'); g.addColorStop(1, 'rgba(255,224,130,0)');
    c.fillStyle = g; c.beginPath(); c.moveTo(M.x, M.y - 34); c.arc(M.x, M.y - 34, 330, aci - 0.16, aci + 0.16); c.fill(); c.restore();
    for (const s of gemiler) {
      const x = s.x, y = s.y + Math.sin(t * 3 + s.x) * 1.5, r = s.isik > 0.05 || s.donuyor ? '#ECEBFA' : '#5B5F7A';
      o.dikdortgen('#7A2E1D', x - 12, y, 24, 5); o.dikdortgen('#7A2E1D', x - 9, y + 5, 18, 3); o.dikdortgen(r, x - 1, y - 16, 2, 16); o.dikdortgen(r, x + 1, y - 14, 9, 10);
      if (!s.donuyor) { o.dikdortgen('#2B2858', x - 12, y + 12, 24, 3); o.dikdortgen('#F2C94C', x - 12, y + 12, 24 * Math.min(1, s.isik), 3); }
    }
    for (const [x, w] of [[196, 88], [178, 26], [280, 28]]) o.dikdortgen('#2A2440', x, 272, w, 28);
    for (let i = 0; i < 6; i++) o.dikdortgen(i % 2 ? '#C4321F' : '#ECEBFA', 230 + i * 0.6 - 2, 238 + i * 7, 24 - i * 1.2 + 4, 7);
    o.dikdortgen('#F2C94C', 231, 226, 18, 11); o.dikdortgen('#302768', 228, 221, 24, 5);
    for (let i = 0; i < 3; i++) o.dikdortgen(i < can ? '#F28F25' : '#2B2858', 14 + i * 14, 14, 10, 10);
  },
});
