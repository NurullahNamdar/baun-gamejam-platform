'use strict';
/* BAÜN Game Jam örnek oyunları için küçük çerçeve: sabit çözünürlük, klavye + dokunmatik, ses, menü ve skor.
   Oyunlar opak origin'de çalıştığı için çerez veya localStorage kullanılmaz; en iyi skor yalnızca bellekte tutulur. */
window.Oyun = function Oyun(ayar) {
  const G = 480, Y = 300;
  const tuval = document.createElement('canvas');
  tuval.width = G; tuval.height = Y;
  tuval.setAttribute('role', 'img');
  tuval.setAttribute('aria-label', `${ayar.baslik}. ${ayar.ipucu}`);
  tuval.tabIndex = 0;
  document.body.append(tuval);
  document.title = ayar.baslik;
  const c = tuval.getContext('2d');
  const girdi = { tus: new Set(), x: G / 2, y: Y / 2, basili: false, vurus: false };
  let durum = 'menu', skor = 0, eniyi = 0, son = 0, sarsinti = 0, ses = null;

  const bip = (frekans, sure = 0.08, tur = 'square', guc = 0.04) => {
    if (!ses) return;
    const o = ses.createOscillator(), g = ses.createGain();
    o.type = tur; o.frequency.value = frekans; g.gain.value = guc;
    g.gain.exponentialRampToValueAtTime(0.0001, ses.currentTime + sure);
    o.connect(g).connect(ses.destination); o.start(); o.stop(ses.currentTime + sure);
  };
  const oyun = {
    G, Y, c, girdi, bip,
    puan(n) { skor += n; }, get skor() { return skor; },
    salla(n) { sarsinti = n; },
    bitir() { if (durum !== 'oyun') return; durum = 'bitti'; eniyi = Math.max(eniyi, Math.floor(skor)); sarsinti = 10; bip(110, 0.4, 'sawtooth', 0.06); },
    rasgele: (a, b) => a + Math.random() * (b - a),
    dikdortgen(renk, x, y, w, h) { c.fillStyle = renk; c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); },
    daire(renk, x, y, r) { c.fillStyle = renk; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); },
    yazi(metin, x, y, boy, renk = '#ECEBFA', hiza = 'center') { c.font = `700 ${boy}px ui-monospace, Consolas, monospace`; c.textAlign = hiza; c.fillStyle = renk; c.fillText(metin, x, y); },
    yon() { const t = girdi.tus; return { x: (t.has('ArrowRight') || t.has('KeyD')) - (t.has('ArrowLeft') || t.has('KeyA')), y: (t.has('ArrowDown') || t.has('KeyS')) - (t.has('ArrowUp') || t.has('KeyW')) }; },
  };
  const eylem = () => {
    if (!ses) { try { ses = new AudioContext(); } catch { /* ses yoksa oyun sessiz çalışır */ } }
    if (durum !== 'oyun') { skor = 0; durum = 'oyun'; ayar.baslat(oyun); bip(440); } else girdi.vurus = true;
  };
  addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (!e.repeat && (e.code === 'Space' || e.code === 'Enter')) eylem();
    girdi.tus.add(e.code);
  });
  addEventListener('keyup', (e) => girdi.tus.delete(e.code));
  addEventListener('blur', () => girdi.tus.clear());
  const konum = (e) => { const r = tuval.getBoundingClientRect(); girdi.x = (e.clientX - r.left) / r.width * G; girdi.y = (e.clientY - r.top) / r.height * Y; };
  tuval.addEventListener('pointerdown', (e) => { konum(e); girdi.basili = true; eylem(); tuval.focus(); });
  tuval.addEventListener('pointermove', konum);
  addEventListener('pointerup', () => { girdi.basili = false; });

  const kare = (an) => {
    const dt = Math.min(0.033, (an - son) / 1000 || 0); son = an;
    c.save();
    if (sarsinti > 0.2) { c.translate((Math.random() - 0.5) * sarsinti, (Math.random() - 0.5) * sarsinti); sarsinti *= 0.88; }
    if (durum === 'oyun') { ayar.adim(oyun, dt); girdi.vurus = false; }
    ayar.ciz(oyun, an / 1000);
    c.restore();
    oyun.yazi(String(Math.floor(skor)).padStart(4, '0'), G - 14, 24, 18, ayar.renk, 'right');
    if (durum !== 'oyun') {
      oyun.dikdortgen('rgba(11,10,31,.78)', 0, 0, G, Y);
      oyun.yazi(durum === 'menu' ? ayar.baslik : 'Oyun bitti', G / 2, 112, 32, ayar.renk);
      const satirlar = durum === 'menu' ? ayar.ipucu.split(/(?<=\.) /) : [`Skor ${Math.floor(skor)}  ·  En iyi ${eniyi}`];
      satirlar.forEach((satir, i) => oyun.yazi(satir, G / 2, 146 + i * 19, 13));
      if (Math.floor(an / 500) % 2) oyun.yazi('Başlamak için boşluk tuşuna bas veya dokun', G / 2, 196, 13, '#B9BAD3');
    }
    requestAnimationFrame(kare);
  };
  ayar.hazirla?.(oyun);
  requestAnimationFrame(kare);
};
