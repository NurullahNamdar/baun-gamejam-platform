'use strict';
/* Kök aşağı doğru kendiliğinden uzar; sen yönünü verirsin. Su damlaları besler, taşlar büyümeyi durdurur. */
let uc, aci, iz, derin, nesne, su, uretilen;
const uret = (o) => { while (uretilen < derin + 420) { uretilen += o.rasgele(20, 40); nesne.push({ x: o.rasgele(14, 466), y: uretilen, tas: Math.random() < Math.min(0.72, 0.42 + derin / 9000), r: o.rasgele(9, 19) }); } };
Oyun({
  baslik: 'Filiz', ipucu: 'Kökü sola ve sağa yönlendir, suya ulaş', renk: '#E0B15E',
  hazirla() { uc = { x: 240, y: 74 }; aci = 1.57; iz = [{ x: 240, y: 52 }, { x: 240, y: 74 }]; derin = 0; nesne = []; su = 1; uretilen = 130; },
  baslat(o) { uc = { x: 240, y: 74 }; aci = 1.57; iz = [{ x: 240, y: 52 }]; derin = 0; nesne = []; su = 1; uretilen = 130; uret(o); },
  adim(o, dt) {
    let yon = o.yon().x;
    if (!yon && o.girdi.basili) yon = Math.abs(o.girdi.x - uc.x) > 6 ? Math.sign(o.girdi.x - uc.x) : 0;
    aci = Math.max(0.25, Math.min(2.89, aci - yon * 3.4 * dt));
    const hiz = 74 + derin / 60;
    uc.x += Math.cos(aci) * hiz * dt; uc.y += Math.sin(aci) * hiz * dt;
    if (uc.x < 5 || uc.x > 475) { uc.x = Math.max(5, Math.min(475, uc.x)); aci = Math.PI - aci; }
    const s = iz[iz.length - 1];
    if (Math.hypot(s.x - uc.x, s.y - uc.y) > 4) iz.push({ ...uc });
    derin = Math.max(derin, uc.y - 150);
    su -= 0.075 * dt;
    uret(o);
    for (const n of nesne) {
      if (Math.hypot(n.x - uc.x, n.y - uc.y) > (n.tas ? n.r + 2 : 13)) continue;
      if (n.tas) { o.bitir(); return; }
      n.y = -999; su = Math.min(1, su + 0.24); o.puan(12); o.bip(540, 0.12, 'sine', 0.1);
    }
    nesne = nesne.filter((n) => n.y > derin - 60);
    if (su <= 0) o.bitir();
    o.puan(dt * 4);
  },
  ciz(o, t) {
    const { c } = o;
    for (let i = -1; i < 11; i++) { const k = Math.floor(derin / 30) + i, y = k * 30 - derin; o.dikdortgen(k % 2 ? '#3A2418' : '#412A1C', 0, y, 480, 30); for (let j = 0; j < 7; j++) o.dikdortgen('#54382A', (j * 71 + k * 37) % 480, y + (j * 13) % 26, 4, 3); }
    if (derin < 60) { o.dikdortgen('#8CC7D9', 0, -derin, 480, 44); o.dikdortgen('#5D9C46', 0, 44 - derin, 480, 9); o.dikdortgen('#5D9C46', 239, 22 - derin, 3, 26); o.dikdortgen('#7CC25E', 228, 18 - derin + Math.sin(t * 2), 12, 6); o.dikdortgen('#7CC25E', 241, 12 - derin - Math.sin(t * 2), 12, 6); }
    for (const n of nesne) {
      const y = n.y - derin;
      if (n.tas) { o.daire('#7D7A86', n.x, y, n.r); o.daire('#9A97A4', n.x - n.r * 0.25, y - n.r * 0.3, n.r * 0.55); }
      else { const s = 6 + Math.sin(t * 5 + n.x); o.daire('#4FB4E0', n.x, y + 2, s); c.beginPath(); c.moveTo(n.x - 5, y); c.lineTo(n.x, y - 11); c.lineTo(n.x + 5, y); c.fill(); o.dikdortgen('#D6F1FC', n.x - 3, y, 2, 3); }
    }
    c.lineCap = 'round'; c.lineJoin = 'round';
    for (const [renk, en] of [['#B98544', 8], ['#E0B15E', 4]]) { c.strokeStyle = renk; c.lineWidth = en; c.beginPath(); iz.forEach((p, i) => (i ? c.lineTo(p.x, p.y - derin) : c.moveTo(p.x, p.y - derin))); c.lineTo(uc.x, uc.y - derin); c.stroke(); }
    for (let i = 12; i < iz.length; i += 13) { const p = iz[i], s = i % 2 ? 1 : -1; o.dikdortgen('#B98544', p.x, p.y - derin, s * 11, 2); }
    o.dikdortgen('#0B0A1F', 14, 14, 84, 10); o.dikdortgen(su < 0.3 ? '#F28F25' : '#4FB4E0', 16, 16, 80 * Math.max(0, su), 6);
  },
});
