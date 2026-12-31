'use strict';
/* Tek girdiyle iki karakter: soldaki sağa giderken sağdaki sola gider. Aynı renkteki ışıkları yakala, taşlardan kaç. */
let ofs, dusen, bekleme, can, sure;
Oyun({
  baslik: 'İkiz', ipucu: 'Sol-sağ: ikizler zıt yönde hareket eder. Işıkları topla, taşlardan kaç', renk: '#F28F25',
  hazirla() { ofs = 60; dusen = []; can = 3; sure = 0; },
  baslat() { ofs = 60; dusen = []; bekleme = 0.7; can = 3; sure = 0; },
  adim(o, dt) {
    sure += dt;
    const yon = o.yon().x;
    if (yon) ofs += yon * 230 * dt;
    else if (o.girdi.basili) { const h = o.girdi.x < 240 ? o.girdi.x : 480 - o.girdi.x; ofs += Math.sign(h - ofs) * Math.min(Math.abs(h - ofs), 260 * dt); }
    ofs = Math.max(16, Math.min(224, ofs));
    bekleme -= dt;
    if (bekleme <= 0) { dusen.push({ sag: Math.random() < 0.5, x: o.rasgele(18, 222), y: -10, tas: Math.random() < 0.38 }); bekleme = Math.max(0.32, 1.05 - sure * 0.011); }
    for (const d of dusen) {
      d.y += (92 + sure * 1.6) * dt;
      const x = d.sag ? 480 - d.x : d.x, ben = d.sag ? 480 - ofs : ofs;
      if (d.y > 246 && d.y < 272 && Math.abs(x - ben) < 19) {
        d.y = 999;
        if (d.tas) { o.salla(8); o.bip(130, 0.2, 'sawtooth'); if (--can === 0) o.bitir(); } else { o.puan(10); o.bip(d.sag ? 780 : 620, 0.09, 'triangle', 0.08); }
      }
    }
    dusen = dusen.filter((d) => d.y < 310);
  },
  ciz(o, t) {
    o.dikdortgen('#1A1140', 0, 0, 240, 300); o.dikdortgen('#0B3540', 240, 0, 240, 300);
    for (let i = 0; i < 24; i++) { const y = (i * 47 + t * 12) % 280; o.dikdortgen('#3A2A78', (i * 61) % 236, y, 2, 2); o.dikdortgen('#1B6470', 242 + (i * 67) % 236, 280 - y, 2, 2); }
    o.dikdortgen('#2D1F63', 0, 270, 240, 30); o.dikdortgen('#0F4B57', 240, 270, 240, 30); o.dikdortgen('#ECEBFA', 239, 0, 2, 300);
    for (const d of dusen) {
      const x = d.sag ? 480 - d.x : d.x;
      if (d.tas) { o.dikdortgen('#8B8FA8', x - 9, d.y - 6, 18, 13); o.dikdortgen('#6A6E88', x - 6, d.y - 9, 11, 3); o.dikdortgen('#B9BAD3', x - 6, d.y - 4, 5, 3); }
      else { o.daire(d.sag ? 'rgba(49,183,188,.3)' : 'rgba(242,143,37,.3)', x, d.y, 11); o.daire(d.sag ? '#6FE3E7' : '#FFC078', x, d.y, 5); }
    }
    for (const [x, govde, sac] of [[ofs, '#F28F25', '#5A2B0A'], [480 - ofs, '#31B7BC', '#083B40']]) {
      const z = Math.abs(Math.sin(t * 8)) * 2;
      o.dikdortgen(govde, x - 8, 250 - z, 16, 14); o.dikdortgen('#FFE0B8', x - 7, 238 - z, 14, 12); o.dikdortgen(sac, x - 8, 234 - z, 16, 6);
      o.dikdortgen('#16133A', x - 4, 243 - z, 2, 3); o.dikdortgen('#16133A', x + 3, 243 - z, 2, 3); o.dikdortgen(sac, x - 7, 264, 5, 6); o.dikdortgen(sac, x + 2, 264, 5, 6);
    }
    for (let i = 0; i < 3; i++) o.dikdortgen(i < can ? '#ECEBFA' : '#2B2858', 14 + i * 14, 14, 10, 10);
  },
});
