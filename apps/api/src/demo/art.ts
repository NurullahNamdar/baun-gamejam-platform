import sharp from 'sharp';

/**
 * Örnek etkinliklerin görselleri kodla çizilir: düşük çözünürlüklü tuval, sınırlı palet, en yakın komşu büyütme.
 * Hazır fotoğraf veya üçüncü taraf görseli kullanılmadığı için telif sorunu yoktur; hepsi özgün piksel çizimdir.
 */
type Rgb = [number, number, number];
const rgb = (hex: string): Rgb => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];

class Pixels {
  readonly data: Buffer;
  private state: number;
  constructor(readonly w: number, readonly h: number, seed: number) {
    this.data = Buffer.alloc(w * h * 3);
    this.state = seed;
  }
  rnd(min = 0, max = 1): number {
    this.state = (this.state * 1_664_525 + 1_013_904_223) >>> 0;
    return min + (this.state / 4_294_967_296) * (max - min);
  }
  dot(x: number, y: number, color: string, alpha = 1): void {
    const [px, py] = [Math.round(x), Math.round(y)];
    if (px < 0 || py < 0 || px >= this.w || py >= this.h) return;
    const i = (py * this.w + px) * 3;
    rgb(color).forEach((v, k) => { this.data[i + k] = this.data[i + k]! * (1 - alpha) + v * alpha; });
  }
  rect(color: string, x: number, y: number, w: number, h: number, alpha = 1): void {
    for (let j = Math.round(y); j < Math.round(y + h); j++) for (let i = Math.round(x); i < Math.round(x + w); i++) this.dot(i, j, color, alpha);
  }
  disc(color: string, cx: number, cy: number, r: number, alpha = 1): void {
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r) this.dot(cx + x, cy + y, color, alpha);
  }
  /** Renk geçişi yerine Bayer taramalı bantlar: piksel sanatında beklenen doku. */
  sky(colors: string[], y0 = 0, y1 = this.h): void {
    const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
    for (let y = y0; y < y1; y++) for (let x = 0; x < this.w; x++) {
      const t = ((y - y0) / (y1 - y0)) * (colors.length - 1);
      const step = Math.min(colors.length - 1, Math.floor(t + (bayer[(y % 4) * 4 + (x % 4)]! + 0.5) / 16));
      this.dot(x, y, colors[step]!);
    }
  }
  stars(n: number, maxY: number, color = '#ECEBFA'): void {
    for (let i = 0; i < n; i++) this.dot(this.rnd(0, this.w), this.rnd(0, maxY), color, this.rnd(0.4, 1));
  }
  hills(color: string, base: number, height: number, rough: number): void {
    const [a, b, c] = [this.rnd(0, 9), this.rnd(0, 9), this.rnd(0, 9)];
    for (let x = 0; x < this.w; x++) {
      const y = base - height * (0.5 + 0.28 * Math.sin(x / rough + a) + 0.16 * Math.sin(x / (rough * 0.43) + b) + 0.06 * Math.sin(x / (rough * 0.17) + c));
      this.rect(color, x, y, 1, this.h - y);
    }
  }
  city(color: string, light: string, base: number, min: number, max: number): void {
    for (let x = -4; x < this.w;) {
      const [w, h] = [Math.round(this.rnd(9, 20)), Math.round(this.rnd(min, max))];
      this.rect(color, x, base - h, w, h);
      for (let j = base - h + 3; j < base - 3; j += 5) for (let i = x + 2; i < x + w - 2; i += 4) if (this.rnd() < 0.42) this.rect(light, i, j, 2, 2, 0.9);
      x += w + Math.round(this.rnd(0, 3));
    }
  }
  sea(top: number, dark: string, mid: string, shine: string): void {
    for (let y = top; y < this.h; y++) {
      this.rect((y - top) % 5 < 2 ? mid : dark, 0, y, this.w, 1);
      for (let i = 0; i < 3; i++) this.rect(shine, this.rnd(0, this.w), y, this.rnd(3, 5 + (y - top) / 3), 1, 0.45);
    }
  }
  person(x: number, y: number, body: string, hair = '#2A1A12', skin = '#E8B88F'): void {
    this.rect(body, x - 3, y - 9, 7, 9); this.rect(skin, x - 2, y - 15, 5, 6); this.rect(hair, x - 3, y - 17, 7, 3);
  }
  pine(x: number, y: number, size: number, color: string): void {
    for (let i = 0; i < size; i++) this.rect(color, x - i / 2.4, y - size + i, i / 1.2 + 1, 1);
    this.rect('#2A1A12', x - 1, y, 2, size / 5);
  }
}

type Scene = (p: Pixels) => void;
const W = 192, H = 108;

const COVERS = {
  fener: (p) => {
    p.sky(['#0B0A1F', '#1A1650', '#2B2F7A', '#3E5F9A'], 0, 62); p.stars(60, 48); p.sea(62, '#0E2A44', '#123A58', '#7FB9CF');
    for (let i = 0; i < 120; i++) p.rect('#FFE082', 132 - i, 34 - i * 0.12 - i * 0.09, 1, 3 + i * 0.2, 0.55 - i * 0.004);
    p.hills('#1B1730', 104, 18, 12); p.rect('#1B1730', 108, 82, 52, 26);
    for (let i = 0; i < 9; i++) p.rect(i % 2 ? '#C4321F' : '#ECEBFA', 128 - i * 0.4, 42 + i * 5, 11 + i * 0.8, 5);
    p.rect('#FFE082', 128, 33, 11, 7); p.rect('#302768', 126, 29, 15, 4); p.rect('#302768', 126, 40, 15, 2);
    p.rect('#7A2E1D', 40, 72, 20, 4); p.rect('#ECEBFA', 49, 58, 1, 14); p.rect('#ECEBFA', 50, 60, 7, 8);
  },
  pil: (p) => {
    p.sky(['#070614', '#10231E', '#17372C']); for (let i = 0; i < 14; i++) p.pine(p.rnd(0, W), p.rnd(80, 112), p.rnd(34, 66), i % 2 ? '#0C1A17' : '#0F211C');
    for (let r = 40; r > 0; r -= 4) p.disc('#E8F59B', 98, 74, r, 0.06);
    p.person(98, 88, '#F28F25'); p.rect('#5B5F7A', 102, 81, 5, 3);
    for (let i = 0; i < 22; i++) { const [x, y] = [p.rnd(8, 184), p.rnd(16, 96)]; p.disc('#9BE15D', x, y, 3, 0.25); p.rect('#E9FFC2', x, y, 2, 2); }
    p.rect('#C4321F', 26, 60, 3, 2); p.rect('#C4321F', 33, 60, 3, 2); p.rect('#C4321F', 163, 48, 3, 2); p.rect('#C4321F', 170, 48, 3, 2);
  },
  ters: (p) => {
    p.sky(['#0F0D33', '#221B66', '#4A2F86'], 0, 54); p.stars(40, 34); p.city('#1A1650', '#F2C94C', 54, 12, 34);
    for (let y = 54; y < H; y++) p.rect(y % 3 ? '#F6D7B0' : '#F3CDA0', 0, y, W, 1);
    for (let x = 0; x < W;) { const [w, h] = [Math.round(p.rnd(9, 20)), Math.round(p.rnd(12, 34))]; p.rect('#D98E58', x, 54, w, h); for (let j = 58; j < 54 + h - 3; j += 5) for (let i = x + 2; i < x + w - 2; i += 4) if (p.rnd() < 0.4) p.rect('#A85A30', i, j, 2, 2); x += w + 2; }
    p.rect('#31B7BC', 0, 53, W, 2); p.person(70, 53, '#31B7BC'); p.rect('#302768', 118, 55, 7, 9); p.rect('#E8B88F', 119, 64, 5, 6); p.rect('#2A1A12', 118, 69, 7, 3);
  },
  ikiz: (p) => {
    p.sky(['#1A1140', '#3A2070', '#7A3A7A', '#E07A4A'], 0, H); for (let y = 0; y < H; y++) for (let x = W / 2; x < W; x++) p.dot(x, y, ['#083B40', '#0F5560', '#1B7A80', '#6FD0C8'][Math.min(3, Math.floor(y / 27))]!);
    p.disc('#FFC078', 48, 40, 15); p.disc('#ECEBFA', 144, 40, 15); p.disc('#0F5560', 151, 36, 13);
    p.rect('#2D1238', 0, 90, 96, 18); p.rect('#06282C', 96, 90, 96, 18); p.rect('#ECEBFA', 95, 0, 2, H);
    p.person(82, 90, '#F28F25'); p.person(110, 90, '#31B7BC', '#083B40'); p.rect('#E8B88F', 86, 82, 9, 2); p.rect('#E8B88F', 97, 82, 9, 2);
  },
  filiz: (p) => {
    p.sky(['#8CC7D9', '#B8E0E6'], 0, 30); p.rect('#5D9C46', 0, 28, W, 5); for (let y = 33; y < H; y++) p.rect(y % 7 < 3 ? '#4A3020' : '#412A1C', 0, y, W, 1);
    for (let i = 0; i < 40; i++) p.disc('#5E4433', p.rnd(0, W), p.rnd(38, H), Math.round(p.rnd(1, 3)));
    const branch = (x: number, y: number, a: number, n: number, w: number): void => { for (let i = 0; i < n; i++) { a += p.rnd(-0.16, 0.16); x += Math.cos(a); y += Math.max(0.3, Math.sin(a)); p.rect(w > 2 ? '#E0B15E' : '#B98544', x, y, w, w); if (w > 1 && p.rnd() < 0.05) branch(x, y, a + (p.rnd() < 0.5 ? -0.8 : 0.8), n * 0.55, w - 1); } };
    branch(95, 32, 1.57, 74, 4); branch(94, 34, 2.4, 60, 3); branch(97, 34, 0.8, 60, 3);
    p.rect('#4C8A3A', 95, 12, 3, 18); p.disc('#7CC25E', 89, 12, 5); p.disc('#7CC25E', 103, 9, 6); for (const [x, y] of [[40, 86], [150, 92], [104, 101]] as const) { p.disc('#4FB4E0', x, y, 4); p.rect('#D6F1FC', x - 2, y - 1, 1, 2); }
  },
  vapur: (p) => {
    p.sky(['#2B1B52', '#7A2F63', '#E0704A', '#F6C177'], 0, 60); p.disc('#FFE7B0', 140, 46, 13); p.hills('#4A2550', 62, 20, 26); p.city('#2B1B3F', '#F6C177', 62, 5, 16); p.sea(62, '#3A2A5C', '#5A3A6A', '#F6C177');
    p.rect('#ECEBFA', 44, 58, 62, 8); p.rect('#302768', 40, 66, 70, 8); p.rect('#ECEBFA', 54, 48, 40, 10); p.rect('#C4321F', 70, 36, 9, 12); p.rect('#16133A', 70, 36, 9, 3); for (let i = 0; i < 9; i++) p.rect('#F2C94C', 48 + i * 6, 60, 3, 3); for (let i = 0; i < 8; i++) p.disc('#C9B8D6', 78 + i * 6, 32 - i * 3, 2 + Math.floor(i / 3), 0.5);
  },
  uzay: (p) => {
    p.sky(['#05040F', '#0F0D33', '#1B1450']); p.stars(120, H); p.disc('#F28F25', 138, 44, 25); for (let y = 24; y < 66; y += 6) for (let x = 110; x < 166; x++) if ((x - 138) ** 2 + (y - 44) ** 2 < 600) p.rect('#C96A12', x, y, 1, 3);
    for (let x = 100; x < 178; x++) p.rect('#FFD9A8', x, 47 + (x - 138) * 0.18, 1, 2); p.rect('#ECEBFA', 46, 62, 22, 9); p.rect('#31B7BC', 60, 58, 8, 6); p.rect('#C4321F', 40, 60, 6, 13); for (let i = 0; i < 16; i++) p.rect(i < 7 ? '#F2C94C' : '#F28F25', 38 - i * 1.6, 65, 2, 4, 1 - i * 0.055);
  },
  orman: (p) => {
    p.sky(['#1E3A5A', '#3F7A8A', '#A8D5B0'], 0, 76); p.hills('#2E5E5A', 82, 32, 30); p.hills('#214A44', 92, 24, 18); for (let i = 0; i < 20; i++) p.pine(p.rnd(0, W), p.rnd(88, 106), p.rnd(22, 46), i % 2 ? '#15332E' : '#1B3F37');
    p.rect('#7A4A2A', 84, 80, 26, 16); for (let i = 0; i < 12; i++) p.rect('#A34A2A', 80 + i * 1.5, 80 - i, 34 - i * 3, 1); p.rect('#F2C94C', 94, 86, 6, 10); p.person(122, 98, '#F2C94C');
  },
  kule: (p) => {
    p.sky(['#120D2E', '#3B1F5C', '#8A2F5E', '#F28F25'], 0, 88); p.stars(30, 30); p.hills('#1E1238', 98, 20, 22); for (let i = 0; i < 13; i++) p.rect(i % 3 ? '#2E2150' : '#3B2C66', 84 - i * 0.6, 18 + i * 6, 26 + i * 1.2, 6); for (let i = 0; i < 5; i++) p.rect('#2E2150', 82 + i * 7, 13, 4, 5);
    for (let i = 0; i < 6; i++) p.rect('#F2C94C', 92 + (i % 2) * 7, 28 + i * 11, 4, 5); p.rect('#120D2E', 0, 96, W, 12); p.person(58, 97, '#31B7BC'); p.rect('#ECEBFA', 62, 82, 1, 10);
  },
  tren: (p) => {
    p.sky(['#0E2A44', '#1B5A73', '#F6C177'], 0, 66); p.hills('#16384A', 72, 26, 34); p.hills('#0F2835', 82, 16, 16); p.rect('#0A1B24', 0, 80, W, 28); p.rect('#5B5F7A', 0, 90, W, 2); for (let i = 0; i < 24; i++) p.rect('#3A2418', i * 8, 92, 4, 3);
    for (let i = 0; i < 4; i++) { p.rect(i ? '#C4321F' : '#302768', 20 + i * 38, 72, 35, 15); for (let k = 0; k < 4; k++) p.rect('#FFE7B0', 24 + i * 38 + k * 8, 75, 5, 5); p.disc('#16133A', 28 + i * 38, 88, 3); p.disc('#16133A', 46 + i * 38, 88, 3); }
  },
  kamp: (p) => {
    p.sky(['#0E1B3D', '#274A7A', '#6E8FC0', '#F2C9A8'], 0, 74); p.stars(46, 40); p.hills('#8FA9CF', 78, 34, 32); p.hills('#D8E4F2', 88, 18, 20); p.rect('#EEF4FA', 0, 84, W, 24);
    for (let i = 0; i < 12; i++) { const [x, y, size] = [p.rnd(0, W), p.rnd(84, 98), p.rnd(20, 38)]; if (x > 52 && x < 146) continue; p.pine(x, y, size, '#20433F'); for (let k = 2; k < size; k += 5) p.rect('#EEF4FA', x - k / 2.4, y - size + k, k / 2.6, 1); }
    for (const [x, c, d] of [[62, '#C4321F', '#8E2114'], [122, '#0E7C80', '#0A5558']] as const) for (let i = 0; i < 22; i++) { p.rect(c, x - i * 0.8, 74 + i, i * 1.6, 1); p.rect(d, x - i * 0.22, 74 + i, i * 0.44, 1); }
    for (let r = 15; r > 0; r -= 3) p.disc('#F2C94C', 92, 90, r, 0.12); p.rect('#5A3A1E', 85, 95, 15, 2); p.rect('#F28F25', 89, 86, 7, 9); p.rect('#F2C94C', 91, 89, 3, 6); p.person(78, 99, '#F2C94C'); p.person(107, 99, '#8F86E8');
    for (let i = 0; i < 60; i++) p.dot(p.rnd(0, W), p.rnd(0, H), '#FFFFFF', 0.9);
  },
  bulut: (p) => {
    p.sky(['#3D6CB9', '#7FB0E0', '#D5ECF7']); for (let i = 0; i < 7; i++) { const [x, y] = [p.rnd(0, W), p.rnd(20, 96)]; for (let k = 0; k < 6; k++) p.disc('#FFFFFF', x + k * 6 - 15, y + Math.abs(k - 2.5) * 1.5, Math.round(p.rnd(4, 9)), 0.92); }
    p.rect('#7CC25E', 72, 56, 48, 5); for (let i = 0; i < 14; i++) p.rect('#6A4A30', 74 + i * 1.6, 61 + i, 44 - i * 3.2, 1); p.pine(82, 55, 18, '#3B7A46'); p.person(104, 56, '#C4321F'); p.rect('#F2C94C', 114, 44, 2, 12); p.rect('#C4321F', 116, 44, 8, 5);
  },
} satisfies Record<string, Scene>;

/** Kamp ve Jam günlerini anlatan çizimler (galeri ve canlı duvar için). */
const SCENES = {
  amfi: (p) => {
    p.rect('#1B1A3F', 0, 0, W, H); p.rect('#ECEBFA', 46, 12, 100, 52); p.rect('#302768', 50, 16, 92, 44); p.rect('#31B7BC', 56, 24, 34, 4); p.rect('#B9BAD3', 56, 32, 52, 2); p.rect('#B9BAD3', 56, 37, 44, 2); p.rect('#F28F25', 112, 26, 22, 24); p.person(32, 76, '#F28F25');
    for (let r = 0; r < 3; r++) for (let i = 0; i < 12; i++) { const x = 8 + i * 16 + (r % 2) * 8, y = 78 + r * 12; p.disc(['#2A1A12', '#5A3A1E', '#16133A'][(i + r) % 3]!, x, y, 4); p.rect(['#C4321F', '#31B7BC', '#8F86E8', '#F2C94C'][(i * 3 + r) % 4]!, x - 6, y + 4, 13, 9); }
  },
  masa: (p) => {
    p.sky(['#2B2F5A', '#3A3F78'], 0, 70); p.rect('#4A3423', 0, 70, W, 38); for (let i = 0; i < 3; i++) { const x = 14 + i * 60; p.rect('#16133A', x, 36, 44, 28); p.rect(['#31B7BC', '#F28F25', '#9BE15D'][i]!, x + 3, 39, 38, 22); for (let k = 0; k < 4; k++) p.rect('#0B0A1F', x + 6, 42 + k * 5, p.rnd(12, 30), 2); p.rect('#16133A', x + 18, 64, 8, 6); p.rect('#8B8FA8', x + 6, 76, 30, 7); p.disc(['#5A3A1E', '#2A1A12', '#7A2E1D'][i]!, x + 22, 92, 9); p.rect(['#F2C94C', '#ECEBFA', '#C4321F'][i]!, x + 6, 100, 33, 8); }
  },
  kampus: (p) => {
    p.sky(['#0B0A1F', '#1A1650', '#3A2F7A'], 0, 78); p.stars(70, 50); p.disc('#F6E7D8', 154, 22, 9); p.rect('#1E1B4A', 28, 34, 136, 52); for (let j = 0; j < 4; j++) for (let i = 0; i < 15; i++) p.rect(p.rnd() < 0.6 ? '#F2C94C' : '#2B2858', 34 + i * 8.6, 40 + j * 11, 5, 6); p.rect('#F28F25', 88, 70, 16, 16); p.rect('#122A22', 0, 86, W, 22); for (let i = 0; i < 8; i++) p.pine(8 + i * 25, 94, 18, '#0C1F19'); p.person(80, 100, '#31B7BC'); p.person(92, 101, '#C4321F'); p.person(116, 100, '#8F86E8');
  },
  odul: (p) => {
    p.rect('#1A1140', 0, 0, W, H); for (let i = 0; i < 90; i++) p.rect(['#F2C94C', '#31B7BC', '#F28F25', '#C4321F'][i % 4]!, p.rnd(0, W), p.rnd(0, 84), 2, 2); for (const [x, h, c] of [[46, 22, '#8B8FA8'], [80, 34, '#F2C94C'], [114, 15, '#B97A3E']] as const) p.rect(c, x, 98 - h, 32, h); p.person(62, 76, '#31B7BC'); p.person(96, 64, '#C4321F'); p.person(130, 83, '#8F86E8'); p.rect('#F2C94C', 92, 38, 9, 7); p.rect('#F2C94C', 95, 45, 3, 4); p.rect('#0F0B28', 0, 98, W, 10);
  },
  tahta: (p) => {
    p.rect('#D5ECF7', 0, 0, W, H); p.rect('#FFFFFF', 24, 10, 144, 66); p.rect('#8B8FA8', 24, 76, 144, 3); for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) p.rect(['#F2C94C', '#F28F25', '#31B7BC', '#9BE15D'][(i + j) % 4]!, 32 + i * 26, 16 + j * 19, 18, 13); p.rect('#302768', 50, 22, 8, 1); p.rect('#302768', 76, 41, 8, 1); p.person(38, 104, '#C4321F'); p.person(150, 104, '#302768'); p.rect('#E8B88F', 140, 84, 8, 2);
  },
  gece: (p) => {
    p.rect('#0F0D24', 0, 0, W, H); p.rect('#1B1A3F', 120, 10, 58, 40); p.stars(26, 48); p.rect('#0F0D24', 148, 10, 2, 40); for (let i = 0; i < 4; i++) { const x = 12 + i * 44; p.disc('#31B7BC', x + 14, 62, 20, 0.12); p.rect('#0B0A1F', x, 50, 28, 18); p.rect('#6FE3E7', x + 2, 52, 24, 14); p.rect('#2A1A12', x - 6, 72, 42, 5); p.disc('#5A3A1E', x + 14, 84, 7); p.rect('#8F86E8', x + 3, 91, 23, 17); } p.rect('#ECEBFA', 54, 66, 5, 6); p.rect('#C4321F', 142, 66, 5, 6);
  },
  sunum: (p) => {
    p.rect('#241A4F', 0, 0, W, H); p.rect('#0B0A1F', 30, 10, 96, 56); p.sky(['#3D6CB9', '#7FB0E0'], 12, 40); p.rect('#241A4F', 0, 10, 30, 30); p.rect('#241A4F', 126, 10, 66, 30); p.rect('#7CC25E', 32, 40, 92, 10); p.rect('#4A3423', 32, 50, 92, 14); p.person(70, 41, '#C4321F'); p.person(144, 88, '#31B7BC'); p.person(158, 88, '#F28F25'); p.person(172, 88, '#ECEBFA'); for (let i = 0; i < 11; i++) p.disc('#120D2E', 6 + i * 18, 102, 7);
  },
  mola: (p) => {
    p.rect('#F6E7D8', 0, 0, W, H); p.rect('#E9C9A0', 0, 66, W, 42); p.rect('#8CC7D9', 116, 10, 60, 36); p.rect('#FFFFFF', 145, 10, 2, 36); p.rect('#7A4A2A', 28, 62, 122, 8); for (let i = 0; i < 7; i++) { const x = 38 + i * 16; p.rect(['#C4321F', '#302768', '#0E7C80'][i % 3]!, x, 54, 6, 8); p.rect('#FFFFFF', x + 1, 49 - (i % 2) * 2, 1, 4, 0.7); } p.person(48, 98, '#31B7BC'); p.person(88, 100, '#8F86E8'); p.person(128, 98, '#F28F25');
  },
} satisfies Record<string, Scene>;

export type CoverKey = keyof typeof COVERS;
export type SceneKey = keyof typeof SCENES;
export const SCENE_KEYS = Object.keys(SCENES) as SceneKey[];

async function render(scene: Scene, seed: number): Promise<{ full: Buffer; thumb: Buffer }> {
  const pixels = new Pixels(W, H, seed);
  scene(pixels);
  const image = (scale: number) => sharp(pixels.data, { raw: { width: W, height: H, channels: 3 } }).resize(W * scale, H * scale, { kernel: 'nearest' }).webp({ lossless: true }).toBuffer();
  return { full: await image(6), thumb: await image(3) };
}
export const drawCover = (key: CoverKey, seed = 7) => render(COVERS[key], seed);
export const drawScene = (key: SceneKey, seed = 7) => render(SCENES[key], seed);
