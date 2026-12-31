'use strict';
/* İki dünya arasında tek tuşla geçiş: yer çekimi ters döner, engeller hızlanır. */
let y, hizY, alt, engeller, bekleme, hiz, yol, parca;
const ORTA = 150;
Oyun({
  baslik: 'Ters Yüz', ipucu: 'Boşluk veya dokunuşla öteki dünyaya geç', renk: '#31B7BC',
  hazirla() { y = ORTA - 12; hizY = 0; alt = false; engeller = []; hiz = 150; yol = 0; parca = []; },
  baslat() { y = ORTA - 12; hizY = 0; alt = false; engeller = []; bekleme = 0.8; hiz = 160; yol = 0; parca = []; },
  adim(o, dt) {
    hiz += 3.2 * dt; yol += hiz * dt;
    if (o.girdi.vurus) { alt = !alt; o.bip(alt ? 260 : 520); for (let i = 0; i < 8; i++) parca.push({ x: 92, y: ORTA, hx: o.rasgele(-60, 60), hy: o.rasgele(-90, 90), omur: 0.4 }); }
    const hedef = alt ? ORTA + 12 : ORTA - 12;
    hizY += (hedef - y) * 60 * dt - hizY * 11 * dt; y += hizY * dt * 12;
    bekleme -= dt;
    if (bekleme <= 0) {
      const a = Math.random() < 0.5, yildiz = Math.random() < 0.35;
      engeller.push({ x: 500, alt: a, boy: o.rasgele(16, 34), yildiz });
      if (!yildiz && Math.random() < 0.25) engeller.push({ x: 500 + o.rasgele(95, 130), alt: !a, boy: o.rasgele(16, 30) });
      bekleme = Math.max(0.55, 1.35 - hiz / 520) + Math.random() * 0.4;
    }
    for (const e of engeller) {
      e.x -= hiz * dt;
      if (e.x < 104 && e.x > 76 && e.alt === (y > ORTA)) {
        if (e.yildiz) { e.x = -99; o.puan(15); o.bip(880, 0.12, 'triangle', 0.08); } else o.bitir();
      }
    }
    engeller = engeller.filter((e) => e.x > -30);
    for (const p of parca) { p.x += p.hx * dt; p.y += p.hy * dt; p.omur -= dt; }
    parca = parca.filter((p) => p.omur > 0);
    o.puan(dt * 6);
  },
  ciz(o, t) {
    o.dikdortgen('#14123A', 0, 0, 480, ORTA); o.dikdortgen('#F6E7D8', 0, ORTA, 480, ORTA);
    for (let i = 0; i < 30; i++) o.dikdortgen('#8F86E8', ((i * 83 - yol * 0.15) % 480 + 480) % 480, (i * 37) % 120, 2, 2);
    for (let i = 0; i < 9; i++) {
      const x = ((i * 74 - yol * 0.4) % 560 + 560) % 560 - 60, b = 26 + (i * 41) % 50;
      o.dikdortgen('#221F5C', x, ORTA - b, 46, b); o.dikdortgen('#E9B98C', x, ORTA, 46, b);
      for (let k = 0; k < 3; k++) { o.dikdortgen('#F2C94C', x + 8 + k * 12, ORTA - b + 8, 4, 5); o.dikdortgen('#C97B4A', x + 8 + k * 12, ORTA + b - 13, 4, 5); }
    }
    o.dikdortgen('#31B7BC', 0, ORTA - 1, 480, 3);
    for (const e of engeller) {
      const yon = e.alt ? 1 : -1;
      if (e.yildiz) { const s = 5 + Math.sin(t * 8) * 1.5; o.daire(e.alt ? '#C4321F' : '#F2C94C', e.x, ORTA + yon * 16, s); }
      else for (let k = 0; k < 4; k++) o.dikdortgen(e.alt ? '#302768' : '#F28F25', e.x - 10 + k * 2.5, e.alt ? ORTA + k * e.boy / 4 : ORTA - (k + 1) * e.boy / 4, 20 - k * 5, e.boy / 4 + 1);
    }
    for (const p of parca) o.dikdortgen('#31B7BC', p.x, p.y, 3, 3);
    const a = y > ORTA, ayak = Math.floor(yol / 14) % 2 * 3;
    o.dikdortgen(a ? '#302768' : '#ECEBFA', 84, y - 9, 16, 18); o.dikdortgen(a ? '#F6E7D8' : '#14123A', 93, y - (a ? -1 : 5), 4, 4);
    o.dikdortgen(a ? '#302768' : '#ECEBFA', 85 + ayak, a ? y - 12 : y + 9, 4, 3); o.dikdortgen(a ? '#302768' : '#ECEBFA', 95 - ayak, a ? y - 12 : y + 9, 4, 3);
  },
});
