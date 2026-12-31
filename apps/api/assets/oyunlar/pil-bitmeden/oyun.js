'use strict';
/* El feneri sürekli küçülür. Ateşböcekleri ışığı tazeler, gölgeler karanlıkta hızlanır. */
let ben, isik, bocek, golge, sure;
const yerlestir = (o) => ({ x: o.rasgele(24, 456), y: o.rasgele(34, 276) });
Oyun({
  baslik: 'Pil Bitmeden', ipucu: 'Ateşböceklerini topla, gölgelerden kaç. Ok tuşları veya dokun', renk: '#9BE15D',
  hazirla() { ben = { x: 240, y: 150 }; isik = 90; bocek = [{ x: 150, y: 90 }, { x: 330, y: 200 }]; golge = []; sure = 0; },
  baslat(o) { ben = { x: 240, y: 150 }; isik = 110; sure = 0; bocek = [yerlestir(o), yerlestir(o), yerlestir(o)]; golge = [{ x: 20, y: 20 }]; },
  adim(o, dt) {
    sure += dt;
    let { x, y } = o.yon();
    if (!x && !y && o.girdi.basili) { const u = Math.hypot(o.girdi.x - ben.x, o.girdi.y - ben.y); if (u > 6) { x = (o.girdi.x - ben.x) / u; y = (o.girdi.y - ben.y) / u; } }
    const n = Math.hypot(x, y) || 1;
    ben.x = Math.max(8, Math.min(472, ben.x + x / n * 130 * dt)); ben.y = Math.max(8, Math.min(292, ben.y + y / n * 130 * dt));
    isik -= (5 + sure * 0.09) * dt;
    if (isik < 16) o.bitir();
    bocek.forEach((b, i) => {
      b.x += Math.sin(sure * 2 + i * 9) * 18 * dt; b.y += Math.cos(sure * 1.7 + i * 5) * 18 * dt;
      if (Math.hypot(b.x - ben.x, b.y - ben.y) < 13) { Object.assign(b, yerlestir(o)); isik = Math.min(130, isik + 17); o.puan(5); o.bip(720 + isik, 0.1, 'triangle', 0.08); }
    });
    if (golge.length < 1 + sure / 14) golge.push({ x: Math.random() < 0.5 ? -10 : 490, y: o.rasgele(0, 300) });
    for (const g of golge) {
      const u = Math.hypot(ben.x - g.x, ben.y - g.y), hiz = u < isik ? 26 : 62;
      g.x += (ben.x - g.x) / u * hiz * dt; g.y += (ben.y - g.y) / u * hiz * dt;
      if (u < 12) { isik -= 30; g.x = ben.x < 240 ? 480 : 0; g.y = o.rasgele(0, 300); o.salla(9); o.bip(120, 0.2, 'sawtooth'); }
    }
    o.puan(dt);
  },
  ciz(o, t) {
    const { c } = o;
    for (let y = 0; y < 300; y += 20) for (let x = 0; x < 480; x += 20) o.dikdortgen((x + y) % 40 ? '#1D2B2A' : '#22332F', x, y, 20, 20);
    for (let i = 0; i < 26; i++) { const x = (i * 131) % 470, y = (i * 79) % 290; o.dikdortgen('#2E4A3A', x, y, 3, 8); o.dikdortgen('#3B6048', x + 3, y + 3, 3, 6); }
    c.save();
    const r = isik + Math.sin(t * 9) * 1.5, g = c.createRadialGradient(ben.x, ben.y, r * 0.25, ben.x, ben.y, r);
    g.addColorStop(0, 'rgba(7,6,20,0)'); g.addColorStop(1, 'rgba(7,6,20,.96)');
    c.fillStyle = g; c.fillRect(0, 0, 480, 300); c.restore();
    for (const b of bocek) { o.daire('rgba(155,225,93,.22)', b.x, b.y, 9 + Math.sin(t * 6 + b.x) * 2); o.dikdortgen('#D9FF9E', b.x - 2, b.y - 2, 4, 4); }
    for (const s of golge) { o.daire('#05040F', s.x, s.y, 10); o.dikdortgen('#C4321F', s.x - 5, s.y - 2, 3, 3); o.dikdortgen('#C4321F', s.x + 2, s.y - 2, 3, 3); }
    o.dikdortgen('#F28F25', ben.x - 5, ben.y - 4, 10, 11); o.dikdortgen('#FFE0B8', ben.x - 4, ben.y - 10, 8, 7);
    o.dikdortgen('#ECEBFA', 14, 12, 44, 14); o.dikdortgen('#ECEBFA', 58, 16, 4, 6); o.dikdortgen('#0B0A1F', 16, 14, 40, 10); o.dikdortgen(isik < 45 ? '#F28F25' : '#9BE15D', 17, 15, 38 * Math.max(0, isik - 16) / 114, 8);
  },
});
