// Shared math, noise, world layout and terrain height
export const PI = Math.PI, TAU = PI * 2;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const sstep = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export const wrap = a => ((a + PI) % TAU + TAU) % TAU - PI;
export const lerpAngle = (a, b, t) => a + wrap(b - a) * t;
export function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }
export function hash(x, z) { const h = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return h - Math.floor(h); }
export function vnoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, z, o = 4) { let s = 0, a = 1, f = 1, n = 0; for (let i = 0; i < o; i++) { s += a * vnoise(x * f, z * f); n += a; a *= .5; f *= 2; } return s / n; }
export function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, t = clamp(((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz), 0, 1);
  return Math.hypot(px - ax - dx * t, pz - az - dz * t);
}

// ---------------- world layout ----------------
export const HALF = 640;                      // the map runs from -640 to 640
export const SITES = {
  hub: { x: -60, z: 230, name: 'Maval village' },
  torna: { x: 0, z: 0, name: 'Torna' },
  jawali: { x: 330, z: 40, name: 'Jawali jungle' },
  pratapgad: { x: 470, z: -170, name: 'Pratapgad' },
  khind: { x: -390, z: -250, name: 'Pavan Khind' },
  pune: { x: 300, z: 420, name: 'Lal Mahal, Pune' },
  sinhagad: { x: -360, z: 200, name: 'Sinhagad' },
  salher: { x: 70, z: -480, name: 'Salher' },
  raigad: { x: -150, z: -330, name: 'Raigad' },
};
// forts on hills (and one walled compound on flat ground)
export const FORTS = [
  { id: 'torna', name: 'Torna', x: 0, z: 0, plat: 40, rp: 30, rw: 27, cliffH: 18, cliffW: 12, skirtW: 68, gate: 0, gaps: [[0, 'gate'], [PI, .11]], doors: true },
  { id: 'sinhagad', name: 'Sinhagad', x: -360, z: 200, plat: 50, rp: 28, rw: 25, cliffH: 26, cliffW: 13, skirtW: 72, gate: 1.471, gaps: [[1.471, .13], [-1.67, .09]] },
  { id: 'raigad', name: 'Raigad', x: -150, z: -330, plat: 46, rp: 34, rw: 31, cliffH: 24, cliffW: 12, skirtW: 66, gate: .427, gaps: [[.427, 'gate']], doors: true },
  { id: 'pratapgad', name: 'Pratapgad', x: 470, z: -170, plat: 34, rp: 24, rw: 21, cliffH: 16, cliffW: 11, skirtW: 58, gate: -.588, gaps: [[-.588, .14]] },
  { id: 'lalmahal', name: 'Lal Mahal', x: 300, z: 420, flat: true, rw: 18, gate: -2.06, gaps: [[-2.06, .14], [1.08, .07]] },
];
export const FORT = Object.fromEntries(FORTS.map(f => [f.id, f]));
const PLAINS = [
  { x: -60, z: 230, r: 40, h: null },
  { x: 300, z: 420, r: 165, h: 3 },
  { x: 70, z: -480, r: 150, h: 2 },
];
export const KHIND = { ax: -480, az: -250, bx: -300, bz: -250 };
export const ROADS = [
  [[-60, 230], [-30, 170], [0, 108]],
  [[-60, 230], [-160, 240], [-259, 210]],
  [[-60, 230], [80, 300], [200, 380], [272, 404]],
  [[0, 108], [120, 112], [220, 108], [330, 40], [420, -60], [424, -101]],
  [[-60, 230], [-130, 80], [-150, -40], [-120, -150], [-108, -237]],
  [[-108, -237], [-20, -300], [40, -400], [70, -470]],
  [[-108, -237], [-200, -236], [-250, -250], [-300, -250]],
];
export const OUTPOSTS = [
  { id: 'o1', x: 150, z: 215, name: 'Ghod river camp' },
  { id: 'o2', x: -255, z: 55, name: 'Velhe watch post' },
  { id: 'o3', x: 205, z: -170, name: 'Koyna ford camp' },
  { id: 'o4', x: -300, z: -90, name: 'Bhor ghat post' },
  { id: 'o5', x: 450, z: 244, name: 'Saswad toll post' },
  { id: 'o6', x: 200, z: -370, name: 'Nashik road camp' },
];

// ---------------- height function ----------------
function land(x, z) {
  let y = (fbm(x * .011 + 3.1, z * .011 + 7.7) - .35) * 46 + (fbm(x * .0032 + 11, z * .0032 - 4) - .45) * 26;
  const e = Math.max(Math.abs(x), Math.abs(z));
  if (e > 540) y += (e - 540) * 1.1 + (fbm(x * .03, z * .03) - .3) * (e - 540) * .4;
  return y;
}
function fortProfile(f, r) {
  if (r <= f.rp) return f.plat;
  if (r <= f.rp + f.cliffW) return f.plat - f.cliffH * sstep((r - f.rp) / f.cliffW);
  const base = f.plat - f.cliffH;
  return base * (1 - sstep((r - f.rp - f.cliffW) / f.skirtW));
}
// stone path up a fort's spur, weight 0..1
export function spurW(f, x, z) {
  if (f.flat) return 0;
  const dx = x - f.x, dz = z - f.z, r = Math.hypot(dx, dz);
  if (r < f.rp - 1 || r > f.rp + f.cliffW + f.skirtW + 12) return 0;
  const s = Math.sin(f.gate), c = Math.cos(f.gate), along = dx * s + dz * c;
  if (along <= 0) return 0;
  const lat = Math.abs(dx * c - dz * s);
  return Math.exp(-((lat / 5) ** 2)) * sstep((r - f.rp + 1) / 3);
}
export function pathW(x, z) { let w = 0; for (const f of FORTS) { const d = Math.abs(x - f.x) + Math.abs(z - f.z); if (d < 260) w = Math.max(w, spurW(f, x, z)); } return w; }
export function roadW(x, z) {
  let d = 1e9;
  for (const r of ROADS) for (let i = 0; i < r.length - 1; i++) {
    const [ax, az] = r[i], [bx, bz] = r[i + 1];
    if (x < Math.min(ax, bx) - 10 || x > Math.max(ax, bx) + 10 || z < Math.min(az, bz) - 10 || z > Math.max(az, bz) + 10) continue;
    d = Math.min(d, segDist(x, z, ax, az, bx, bz));
  }
  return d > 12 ? 0 : Math.exp(-((d / 2.6) ** 2));
}
export function khindInfo(x, z) {
  const K = KHIND, dx = K.bx - K.ax, dz = K.bz - K.az, L = Math.hypot(dx, dz);
  const t = ((x - K.ax) * dx + (z - K.az) * dz) / (L * L);
  // distance across the gorge (not to its end points), so both mouths stay open
  const d = Math.abs((x - K.ax) * dz - (z - K.az) * dx) / L;
  return { t, d };
}
export function Hraw(x, z) {
  let y = land(x, z);
  for (const p of PLAINS) {
    const d = Math.hypot(x - p.x, z - p.z); if (d > p.r + 45) continue;
    if (p.h === null) p.h = land(p.x, p.z);
    y = lerp(p.h + (fbm(x * .05, z * .05) - .5) * 1.2, y, sstep((d - p.r) / 45));
  }
  // the narrow gorge of Pavan Khind
  const k = khindInfo(x, z);
  if (k.d < 70 && k.t > -.25 && k.t < 1.25) {
    const tt = clamp(k.t, 0, 1), floor = 8 + tt * 14 + (fbm(x * .2, z * .2) - .5) * 1.2;
    const flare = Math.max(0, k.t - 1, -k.t) * 90; // the mouths open out like a funnel
    const ridge = floor + 34 * sstep((k.d - 4.5 - flare) / 12) + (fbm(x * .07, z * .07) - .5) * 6 * sstep((k.d - 6 - flare) / 10);
    const m = (1 - sstep((k.d - 45) / 25)) * (1 - sstep((Math.abs(k.t - .5) - .5) / .25));
    y = lerp(y, Math.max(ridge, k.d > 18 ? y : -99), m);
  }
  for (const f of FORTS) {
    if (f.flat) continue;
    const dx = x - f.x, dz = z - f.z, r = Math.hypot(dx, dz);
    const outer = f.rp + f.cliffW + f.skirtW;
    if (r > outer + 70) continue;
    if (r <= f.rp) { y = f.plat + (fbm(x * .2, z * .2) - .5) * .4; break; }
    const w = sstep((r - f.rp - f.cliffW - 13) / 90);
    const hills = y;
    let v = fortProfile(f, r) + hills * w;
    const cliff = clamp(1 - Math.abs(r - f.rp - f.cliffW / 2) / 8, 0, 1);
    v += (fbm(x * .06, z * .06) - .5) * 4 * clamp((r - f.rp) / 12, 0, 1) + (fbm(x * .3, z * .3) - .5) * 1.2 * cliff;
    const pw = spurW(f, x, z);
    if (pw > 0) {
      const slope = f.plat / (f.cliffW + f.skirtW);
      const g = Math.max(0, f.plat - (r - f.rp) * slope) + hills * w * .5;
      const st = Math.floor((r - f.rp) / 2.4) * 2.4 * slope;
      const stepped = lerp(g, Math.max(0, f.plat - st) + hills * w * .5, .55);
      v = lerp(v, r < outer ? stepped : g, pw);
    }
    y = v; break;
  }
  const rw = roadW(x, z); if (rw > .05) y -= rw * .25;
  if (y < -1.6) y = -1.6 - (-1.6 - y) * .18; // lakes stay shallow
  return y;
}

// ---------------- fast height grid ----------------
export const GRID = { step: 2, n: 0, data: null };
export function buildHeightGrid(step, onProgress) {
  GRID.step = step; GRID.n = Math.floor(HALF * 2 / step) + 1;
  const n = GRID.n, d = new Float32Array(n * n);
  let j = 0;
  return new Promise(res => {
    const work = () => {
      const t0 = performance.now();
      for (; j < n && performance.now() - t0 < 40; j++) {
        const z = -HALF + j * step;
        for (let i = 0; i < n; i++) d[j * n + i] = Hraw(-HALF + i * step, z);
      }
      onProgress && onProgress(j / n);
      if (j < n) setTimeout(work, 0); else { GRID.data = d; res(); }
    };
    work();
  });
}
export function H(x, z) {
  const g = GRID; if (!g.data) return Hraw(x, z);
  const fx = clamp((x + HALF) / g.step, 0, g.n - 1.001), fz = clamp((z + HALF) / g.step, 0, g.n - 1.001);
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, n = g.n, d = g.data;
  const a = d[j * n + i], b = d[j * n + i + 1], c = d[(j + 1) * n + i], e = d[(j + 1) * n + i + 1];
  return a + (b - a) * u + (c - a) * v + (a - b - c + e) * u * v;
}
export function grad(x, z) { const e = .5; return { x: (H(x + e, z) - H(x - e, z)) / (2 * e), z: (H(x, z + e) - H(x, z - e)) / (2 * e) }; }
// position of a fort's gate, inside or outside
export function gatePoint(f, out = 2.5, angle = f.gate) { const r = f.rw + out; return { x: f.x + Math.sin(angle) * r, z: f.z + Math.cos(angle) * r }; }
export const fortAt = (x, z, pad = 6) => FORTS.find(f => Math.hypot(x - f.x, z - f.z) < f.rw + pad);
