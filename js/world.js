import * as THREE from 'three';
import { G } from './state.js';
import { PI, TAU, clamp, lerp, sstep, wrap, rng, hash, fbm, H, grad, pathW, roadW, khindInfo, HALF, GRID, SITES, FORTS, FORT, OUTPOSTS, ROADS, gatePoint } from './util.js';

export const MOON_DIR = new THREE.Vector3(30, 80, 70).normalize();
export const SUN_DIR = new THREE.Vector3(0, 1, 0);
export const LIGHT_DIR = new THREE.Vector3().copy(MOON_DIR);   // the light that casts shadows now
export const WATER = -1.6;
export const SKY = { day: 0, dusk: 0 };
const V = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), S3 = new THREE.Vector3();

// ---------- spatial grid ----------
function makeGrid(cell) {
  const m = new Map();
  const key = (i, j) => i * 100003 + j;
  return {
    add(o) { const k = key(Math.floor(o.x / cell), Math.floor(o.z / cell)); let a = m.get(k); if (!a) m.set(k, a = []); a.push(o); },
    query(x, z, r, cb) {
      const i0 = Math.floor((x - r) / cell), i1 = Math.floor((x + r) / cell), j0 = Math.floor((z - r) / cell), j1 = Math.floor((z + r) / cell);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const a = m.get(key(i, j)); if (a) for (const o of a) cb(o); }
    },
    clear() { m.clear(); },
  };
}
G.cgrid = makeGrid(16); G.bgrid = makeGrid(24); G.tgrid = makeGrid(24); G.crgrid = makeGrid(16);
export function addCircle(x, z, cr, lr, ht, extra = {}) { const c = Object.assign({ x, z, cr, lr, ht, yb: H(x, z) }, extra); G.cgrid.add(c); return c; }
export function addBox(x, z, hw, hd) { const b = { x, z, hw, hd }; G.bgrid.add(b); return b; }

// ---------- textures ----------
function canvasTex(size, draw, repeat = 1) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function detailTex() {
  return canvasTex(256, (x, s) => {
    const img = x.createImageData(s, s);
    for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) {
      const n = fbm(i * .06, j * .06, 3) * .6 + hash(i, j) * .4, v = 190 + n * 65, k = (j * s + i) * 4;
      img.data[k] = v; img.data[k + 1] = v; img.data[k + 2] = v; img.data[k + 3] = 255;
    }
    x.putImageData(img, 0, 0);
  }, 1);
}
function stoneTex() {
  return canvasTex(256, (x, s) => {
    x.fillStyle = '#3c3a38'; x.fillRect(0, 0, s, s);
    const r = rng(7); let y = 0;
    while (y < s) {
      const h = 22 + r() * 14; let xx = -r() * 40;
      while (xx < s) {
        const w = 34 + r() * 40, g = 92 + r() * 40, tint = r() * 12;
        x.fillStyle = `rgb(${g + tint},${g + tint * .6},${g - 4})`;
        x.beginPath(); x.roundRect ? x.roundRect(xx + 2, y + 2, w - 4, h - 4, 4) : x.rect(xx + 2, y + 2, w - 4, h - 4); x.fill();
        x.fillStyle = 'rgba(0,0,0,.12)'; x.fillRect(xx + 2, y + h - 8, w - 4, 6);
        xx += w;
      }
      y += h;
    }
  });
}
function woodTex() {
  return canvasTex(128, (x, s) => {
    x.fillStyle = '#5a3b22'; x.fillRect(0, 0, s, s);
    for (let i = 0; i < s; i += 16) {
      x.fillStyle = i % 32 ? '#62432a' : '#553722'; x.fillRect(i, 0, 15, s);
      x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(i + 15, 0, 1, s);
    }
    x.fillStyle = '#2b2b2e'; for (const yy of [18, 64, 110]) { x.fillRect(0, yy, s, 6); for (let i = 6; i < s; i += 16) { x.beginPath(); x.arc(i, yy + 3, 3, 0, TAU); x.fill(); } }
  });
}
function clothTex(base, stripe) {
  return canvasTex(64, (x, s) => { x.fillStyle = base; x.fillRect(0, 0, s, s); x.fillStyle = stripe; for (let i = 0; i < s; i += 16) x.fillRect(i, 0, 6, s); });
}
export function glowTex(inner = 'rgba(255,240,200,1)', mid = 'rgba(255,150,40,.6)') {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 1, 32, 32, 32);
  g.addColorStop(0, inner); g.addColorStop(.3, mid); g.addColorStop(1, 'rgba(255,100,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
function flameTex() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 128;
  const x = c.getContext('2d'), g = x.createRadialGradient(32, 92, 2, 32, 80, 60);
  g.addColorStop(0, 'rgba(255,255,220,1)'); g.addColorStop(.2, 'rgba(255,200,80,.95)'); g.addColorStop(.5, 'rgba(255,110,20,.6)'); g.addColorStop(1, 'rgba(200,40,0,0)');
  x.fillStyle = g; x.beginPath(); x.moveTo(32, 4); x.quadraticCurveTo(62, 80, 32, 124); x.quadraticCurveTo(2, 80, 32, 4); x.fill();
  return new THREE.CanvasTexture(c);
}

export const MAT = {};
function makeMats() {
  MAT.stone = new THREE.MeshLambertMaterial({ color: 0xb8b0a6, map: stoneTex() });
  MAT.darkStone = new THREE.MeshLambertMaterial({ color: 0x5c5650, flatShading: true });
  MAT.wood = new THREE.MeshLambertMaterial({ color: 0xffffff, map: woodTex() });
  MAT.plainWood = new THREE.MeshLambertMaterial({ color: 0x5a3b22 });
  MAT.roof = new THREE.MeshLambertMaterial({ color: 0x7a3a22, flatShading: true });
  MAT.plaster = new THREE.MeshLambertMaterial({ color: 0xa89c88 });
  MAT.redPlaster = new THREE.MeshLambertMaterial({ color: 0x9a4a36 });
  MAT.iron = new THREE.MeshLambertMaterial({ color: 0x2a2a2e });
  MAT.hay = new THREE.MeshLambertMaterial({ color: 0x8c7a3c, flatShading: true });
  MAT.tentRed = new THREE.MeshLambertMaterial({ color: 0xffffff, map: clothTex('#7a1f1f', '#8f2a22'), side: THREE.DoubleSide, flatShading: true });
  MAT.tentWhite = new THREE.MeshLambertMaterial({ color: 0xffffff, map: clothTex('#b8ad96', '#a39880'), side: THREE.DoubleSide, flatShading: true });
  MAT.tentGreen = new THREE.MeshLambertMaterial({ color: 0xffffff, map: clothTex('#2d4a2a', '#35502c'), side: THREE.DoubleSide, flatShading: true });
  MAT.tentSaffron = new THREE.MeshLambertMaterial({ color: 0x8a5a2a, side: THREE.DoubleSide, flatShading: true });
  MAT.flame = flameTex(); MAT.glow = glowTex();
  MAT.flameMat = new THREE.SpriteMaterial({ map: MAT.flame, blending: THREE.AdditiveBlending, depthWrite: false });
  MAT.glowMat = new THREE.SpriteMaterial({ map: MAT.glow, blending: THREE.AdditiveBlending, depthWrite: false, opacity: .5, transparent: true });
  G.world.wind = { value: 0 };
  const wave = mat => {
    mat.onBeforeCompile = sh => {
      sh.uniforms.uTime = G.world.wind;
      sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        float k = max(position.x,0.);
        transformed.z += sin(position.x*2.6 - uTime*5.5) * .16 * k + sin(position.y*3. - uTime*3.) * .05 * k;`);
    };
    return mat;
  };
  MAT.bhagwa = wave(new THREE.MeshLambertMaterial({ color: 0xff7410, side: THREE.DoubleSide, emissive: 0x3a1600 }));
  MAT.enemyFlag = wave(new THREE.MeshLambertMaterial({ color: 0x1d5a2a, side: THREE.DoubleSide }));
  MAT.mughalFlag = wave(new THREE.MeshLambertMaterial({ color: 0x8a1a1a, side: THREE.DoubleSide }));
}

// ---------- walls, gaps, collision, sight ----------
const HALF_OF = { ajar: .036, open: .13, shut: 0 };
export function gapHalf(f, g) { return g[1] === 'gate' ? HALF_OF[f.gateState || 'open'] : g[1]; }
export function inGapF(f, a) { for (const g of f.gaps) if (Math.abs(wrap(a - g[0])) < gapHalf(f, g)) return true; return false; }
export function collide(p, px, pz, rad = .35) {
  for (const f of FORTS) {
    const dx = p.x - f.x, dz = p.z - f.z;
    if (Math.abs(dx) > f.rw + 4 || Math.abs(dz) > f.rw + 4) continue;
    const r = Math.hypot(dx, dz), t = .7 + rad;
    if (r > f.rw - t && r < f.rw + t) {
      const a = Math.atan2(dx, dz), wasIn = Math.hypot(px - f.x, pz - f.z) < f.rw;
      if (!inGapF(f, a)) { const tr = wasIn ? f.rw - t : f.rw + t; p.x = f.x + dx * tr / r; p.z = f.z + dz * tr / r; }
      else for (const g of f.gaps) { // stay inside the opening
        if (Math.abs(wrap(a - g[0])) > .25) continue;
        const half = gapHalf(f, g) * f.rw - rad, s = Math.sin(g[0]), c = Math.cos(g[0]);
        const lat = dx * c - dz * s;
        if (Math.abs(lat) > half) { const fix = Math.sign(lat) * Math.max(half, 0) - lat; p.x += fix * c; p.z -= fix * s; }
      }
    }
  }
  G.cgrid.query(p.x, p.z, 5, c => {
    if (!c.cr) return;
    const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), rr = c.cr + rad;
    if (d < rr && d > 1e-4) { p.x = c.x + dx / d * rr; p.z = c.z + dz / d * rr; }
  });
  G.bgrid.query(p.x, p.z, 14, b => {
    const dx = p.x - b.x, dz = p.z - b.z, hw = b.hw + rad, hd = b.hd + rad;
    if (Math.abs(dx) < hw && Math.abs(dz) < hd) {
      if (hw - Math.abs(dx) < hd - Math.abs(dz)) p.x = b.x + Math.sign(dx || 1) * hw; else p.z = b.z + Math.sign(dz || 1) * hd;
    }
  });
  const e = HALF - 25;
  p.x = clamp(p.x, -e, e); p.z = clamp(p.z, -e, e);
}
export function los(ax, ay, az, bx, by, bz) {
  for (const f of FORTS) {
    const ra = Math.hypot(ax - f.x, az - f.z), rb = Math.hypot(bx - f.x, bz - f.z);
    if ((ra < f.rw) === (rb < f.rw)) continue;
    let lo = 0, hi = 1;
    for (let i = 0; i < 10; i++) { const m = (lo + hi) / 2, r = Math.hypot(lerp(ax, bx, m) - f.x, lerp(az, bz, m) - f.z); if ((r < f.rw) === (ra < f.rw)) lo = m; else hi = m; }
    const x = lerp(ax, bx, lo), z = lerp(az, bz, lo), y = lerp(ay, by, lo);
    if (!inGapF(f, Math.atan2(x - f.x, z - f.z)) && y < H(x, z) + (f.flat ? 4.2 : 4.6)) return false;
  }
  const n = 12;
  for (let i = 1; i < n; i++) { const t = i / n, x = lerp(ax, bx, t), z = lerp(az, bz, t); if (H(x, z) > lerp(ay, by, t) - .1) return false; }
  const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1, L = Math.sqrt(L2);
  let blocked = false;
  const steps = Math.ceil(L / 12);
  for (let s = 0; s <= steps && !blocked; s++) {
    const cx = lerp(ax, bx, s / steps), cz = lerp(az, bz, s / steps);
    G.cgrid.query(cx, cz, 8, c => {
      if (blocked || !c.lr || c._q === G.losQ) return; c._q = G.losQ;
      const t = clamp(((c.x - ax) * dx + (c.z - az) * dz) / L2, 0, 1);
      if (t < .05 || t > .95) return;
      const px = ax + dx * t - c.x, pz = az + dz * t - c.z;
      if (px * px + pz * pz < c.lr * c.lr) { const ly = lerp(ay, by, t); if (ly < c.yb + c.ht && ly > c.yb + (c.lb || 0)) blocked = true; }
    });
  }
  G.losQ = (G.losQ || 0) + 1;
  if (blocked) return false;
  // tree crowns: the line must not pass through the thick of the leaves
  for (let s = 0; s <= steps && !blocked; s++) {
    const cx = lerp(ax, bx, s / steps), cz = lerp(az, bz, s / steps);
    G.crgrid.query(cx, cz, 8, c => {
      if (blocked || c._q === G.losQ) return; c._q = G.losQ;
      // squash the crown into a sphere and test the segment against its inner part
      const sx = 1 / (c.r * .75), sy = 1 / (c.ry * .75);
      const ox = (ax - c.x) * sx, oy = (ay - c.y) * sy, oz = (az - c.z) * sx, vx = dx * sx, vy = (by - ay) * sy, vz = dz * sx;
      const vv = vx * vx + vy * vy + vz * vz || 1e-6, t = clamp(-(ox * vx + oy * vy + oz * vz) / vv, 0, 1);
      if (t < .03 || t > .97) return;
      const qx = ox + vx * t, qy = oy + vy * t, qz = oz + vz * t;
      if (qx * qx + qy * qy + qz * qz < 1) blocked = true;
    });
  }
  G.losQ = (G.losQ || 0) + 1;
  return !blocked;
}
// is this point inside the leaves of a tree? (keeps the camera out of tree crowns)
export function inCrown(x, y, z, pad = .5) {
  let hit = false;
  G.crgrid.query(x, z, 6, c => { if (hit) return; const dx = (x - c.x) / (c.r + pad), dy = (y - c.y) / (c.ry + pad), dz = (z - c.z) / (c.r + pad); if (dx * dx + dy * dy + dz * dz < 1) hit = true; });
  return hit;
}
export function lightAt(x, y, z) {
  const g = grad(x, z); V.set(-g.x, 1, -g.z).normalize();
  let L = .1 + .2 * Math.max(0, V.dot(LIGHT_DIR)) * (1 - SKY.day) + SKY.day * .8;
  G.tgrid.query(x, z, 15, t => { const d = Math.hypot(t.x - x, t.y - y, t.z - z); if (d < t.reach) L += (1 - d / t.reach) * .85; });
  for (const gd of G.guards) if (gd.torch && !gd.dead && gd.active) { const d = Math.hypot(gd.pos.x - x, gd.pos.z - z); if (d < 7) L += (1 - d / 7) * .5; }
  return clamp(L, 0, 1);
}

// ---------- sky ----------
function sky(scene) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { moonDir: { value: MOON_DIR }, sunDir: { value: SUN_DIR }, day: { value: 0 }, dusk: { value: 0 } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `varying vec3 vP; uniform vec3 moonDir; uniform vec3 sunDir; uniform float day; uniform float dusk;
      void main(){ float h = clamp(vP.y,0.,1.);
        vec3 zen = mix(vec3(.002,.004,.014), vec3(.05,.16,.48), day), hor = mix(vec3(.016,.024,.07), vec3(.42,.56,.76), day);
        vec3 c = mix(hor, zen, pow(h,.5)); c += vec3(.07,.04,.06) * pow(1.-h, 8.) * .35 * (1.-day);
        vec2 sh = normalize(sunDir.xz + 1e-4), vh = normalize(vP.xz + 1e-4);
        float sa = max(dot(sh, vh), 0.);
        c += vec3(.95,.38,.12) * dusk * pow(1.-h, 3.5) * (.25 + .9*pow(sa, 3.));
        float s = max(dot(vP, sunDir), 0.);
        c += vec3(1.,.86,.62) * pow(s, 900.) * 6. * step(-.04, sunDir.y) + vec3(.7,.5,.3) * pow(s, 10.) * .3 * max(day, dusk);
        float m = max(dot(vP, moonDir), 0.); c += vec3(.06,.08,.14) * pow(m, 14.) * (1.-day);
        gl_FragColor = vec4(c,1.); }`
  });
  const s = new THREE.Mesh(new THREE.SphereGeometry(1400, 32, 16), mat); s.renderOrder = -10; scene.add(s); G.world.sky = s;
  const n = 1800, p = new Float32Array(n * 3), cols = new Float32Array(n * 3), r = rng(3);
  for (let i = 0; i < n; i++) {
    const th = r() * TAU, ph = Math.acos(1 - (r() * .92 + .06));
    p.set([Math.sin(ph) * Math.cos(th) * 1300, Math.cos(ph) * 1300, Math.sin(ph) * Math.sin(th) * 1300], i * 3);
    const b = .5 + r() * .5; cols.set([b, b, b * (1 + r() * .2)], i * 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  const stars = new THREE.Points(g, new THREE.PointsMaterial({ size: 1.7, sizeAttenuation: false, fog: false, vertexColors: true, transparent: true }));
  scene.add(stars); G.world.stars = stars;
  const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex('rgba(255,252,240,1)', 'rgba(200,215,255,.35)'), fog: false, depthWrite: false }));
  moon.scale.set(220, 220, 1); scene.add(moon); G.world.moon = moon;
  const disc = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex('rgba(255,253,245,1)', 'rgba(250,250,240,1)'), fog: false, depthWrite: false }));
  disc.scale.set(46, 46, 1); scene.add(disc); G.world.moonDisc = disc;
}

function cloudTex() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const x = c.getContext('2d'), r = rng(5);
  for (let i = 0; i < 26; i++) {
    const cx = 40 + r() * 176, cy = 50 + r() * 40, rad = 18 + r() * 34, g = x.createRadialGradient(cx, cy, 2, cx, cy, rad);
    g.addColorStop(0, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 256, 128);
  }
  return new THREE.CanvasTexture(c);
}
function clouds(sc) {
  const tex = cloudTex(), list = [], r = rng(8);
  for (let i = 0; i < 24; i++) {
    const m = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false, opacity: .7 });
    const s = new THREE.Sprite(m); const k = 90 + r() * 120; s.scale.set(k * 2, k, 1);
    s.userData = { ox: (r() - .5) * 1000, oz: (r() - .5) * 1000, y: 150 + r() * 90, sp: .6 + r() * .8 };
    sc.add(s); list.push(s);
  }
  G.world.clouds = list;
}
function waterNormals() {
  const n = 128, c = document.createElement('canvas'); c.width = c.height = n;
  const x = c.getContext('2d'), img = x.createImageData(n, n), h = (i, j) => fbm(i * .09, j * .09, 3) + Math.sin(i * .3) * .05;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const dx = h(i + 1, j) - h(i - 1, j), dz = h(i, j + 1) - h(i, j - 1), k = (j * n + i) * 4;
    img.data[k] = 128 - dx * 300; img.data[k + 1] = 128 - dz * 300; img.data[k + 2] = 255; img.data[k + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(70, 70); return t;
}
function water(sc) {
  const nm = waterNormals();
  const mat = new THREE.MeshPhongMaterial({ color: 0x1e3c4c, specular: 0x9ab0c8, shininess: 110, transparent: true, opacity: .86, normalMap: nm, normalScale: new THREE.Vector2(.6, .6) });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2, HALF * 2).rotateX(-PI / 2), mat);
  m.position.y = WATER; m.receiveShadow = true; sc.add(m); G.world.water = { m, nm };
}
function sunSprites(sc) {
  const sun = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex('rgba(255,250,230,1)', 'rgba(255,200,120,.45)'), fog: false, depthWrite: false, transparent: true }));
  sun.scale.set(240, 240, 1); sc.add(sun); G.world.sun = sun;
}

// ---------- day and night ----------
const C1 = new THREE.Color(), C2 = new THREE.Color();
const NIGHT_FOG = new THREE.Color(0x101a3c), DAY_FOG = new THREE.Color(0x9fb8d4), DUSK_FOG = new THREE.Color(0xc0886a);
export function setTime(hour) {
  const ang = (hour - 6) / 24 * TAU;
  SUN_DIR.set(Math.cos(ang) * .92, Math.sin(ang), .38).normalize();
  MOON_DIR.set(-SUN_DIR.x, Math.max(-SUN_DIR.y, .12), .3).normalize();
  const day = sstep((SUN_DIR.y + .06) / .3), dusk = clamp(1 - Math.abs(SUN_DIR.y + .02) / .22, 0, 1);
  SKY.day = day; SKY.dusk = dusk;
  const w = G.world, L = w.moonLight;
  if (SUN_DIR.y > -.03) { LIGHT_DIR.copy(SUN_DIR); L.intensity = lerp(.35, 2.7, day); L.color.copy(C1.set(0xffa860).lerp(C2.set(0xfff0dc), day)); }
  else { LIGHT_DIR.copy(MOON_DIR); L.intensity = 1.2 * (1 - dusk * .6); L.color.set(0xbccbff); }
  w.hemi.color.copy(C1.set(0x6a80cc).lerp(C2.set(0xb8d4ff), day));
  w.hemi.groundColor.copy(C1.set(0x1c1610).lerp(C2.set(0x5a4c34), day));
  w.hemi.intensity = lerp(.8, 1.15, day);
  const fog = G.scene.fog; fog.color.copy(NIGHT_FOG).lerp(DAY_FOG, day).lerp(DUSK_FOG, dusk * .45);
  fog.density = G.q.fog * lerp(1, .72, day);
  w.sky.material.uniforms.day.value = day; w.sky.material.uniforms.dusk.value = dusk;
  w.stars.material.opacity = 1 - Math.max(day, dusk * .7);
  w.moon.material.opacity = w.moonDisc.material.opacity = 1 - day;
  w.sun.visible = SUN_DIR.y > -.1; w.sun.material.opacity = clamp((SUN_DIR.y + .1) * 6, 0, 1);
  w.night = 1 - day * .9;
  if (MAT.glowMat) { MAT.glowMat.opacity = (MAT.glowBase ??= MAT.glowMat.opacity) * (1 - day * .8); }
  for (const c of w.clouds) { c.material.color.copy(C1.set(0x252c48).lerp(C2.set(0xffffff), day).lerp(C2.set(0xffa070), dusk * .5)); c.material.opacity = lerp(.45, .75, day); }
}

// ---------- terrain in chunks ----------
const C_GRASS = new THREE.Color(.16, .25, .11), C_LUSH = new THREE.Color(.12, .22, .1), C_DRY = new THREE.Color(.22, .2, .12),
  C_ROCK = new THREE.Color(.24, .22, .21), C_RED = new THREE.Color(.34, .2, .13), C_PATH = new THREE.Color(.21, .17, .13), C_FARM = new THREE.Color(.27, .24, .12), C_MUD = new THREE.Color(.26, .22, .16);
function terrainColor(x, z, y, c) {
  const g = grad(x, z), s = Math.hypot(g.x, g.z);
  let plateau = 0;
  for (const f of FORTS) { const r = Math.hypot(x - f.x, z - f.z); if (!f.flat && r < f.rp) plateau = 1; else if (f.flat && r < f.rw) plateau = .8; }
  c.copy(C_GRASS).lerp(C_LUSH, fbm(x * .03, z * .03));
  c.lerp(C_DRY, clamp((y - 16) / 28, 0, 1) * .55 + plateau * .4);
  c.lerp(C_RED, sstep((fbm(x * .05 + 9, z * .05) - .55) * 4) * .5);
  const dp = Math.hypot(x - SITES.pune.x, z - SITES.pune.z); if (dp < 170) c.lerp(C_FARM, (1 - dp / 170) * .5 * (fbm(x * .08, z * .02) > .5 ? 1 : .4));
  c.lerp(C_ROCK, sstep((s - .5) / .55));
  if (y < WATER + 1.2) c.lerp(C_MUD, clamp((WATER + 1.2 - y) / 1.2, 0, 1) * .8);
  const pw = Math.max(pathW(x, z), roadW(x, z) * .9); if (pw > .25) c.lerp(C_PATH, (pw - .25) * 1.2);
  const dh = Math.hypot(x - SITES.hub.x, z - SITES.hub.z); if (dh < 22) c.lerp(C_PATH, (1 - dh / 22) * .55);
  c.multiplyScalar(.88 + hash(Math.round(x * 3), Math.round(z * 3)) * .24);
}
function terrain(scene) {
  const CH = 128, seg = Math.round(CH / GRID.step), nC = Math.ceil(HALF * 2 / CH);
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, map: detailTex() });
  mat.map.repeat.set(CH / 4.2, CH / 4.2);
  const c = new THREE.Color();
  for (let cj = 0; cj < nC; cj++) for (let ci = 0; ci < nC; ci++) {
    const x0 = -HALF + ci * CH, z0 = -HALF + cj * CH;
    const g = new THREE.PlaneGeometry(CH, CH, seg, seg); g.rotateX(-PI / 2); g.translate(x0 + CH / 2, 0, z0 + CH / 2);
    const pos = g.attributes.position, col = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i), y = H(x, z); pos.setY(i, y);
      terrainColor(x, z, y, c); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals(); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; scene.add(m);
  }
}

// ---------- grass that follows the player ----------
function grass(scene) {
  const blades = 6, pos = [], col = [], r = rng(11);
  for (let b = 0; b < blades; b++) {
    const a = r() * TAU, d = r() * .25, h = .35 + r() * .45, w = .05 + r() * .03, lean = (r() - .5) * .3;
    const bx = Math.cos(a) * d, bz = Math.sin(a) * d, px = Math.cos(a + PI / 2) * w, pz = Math.sin(a + PI / 2) * w;
    pos.push(bx - px, 0, bz - pz, bx + px, 0, bz + pz, bx + Math.cos(a) * lean, h, bz + Math.sin(a) * lean);
    col.push(.35, .4, .3, .35, .4, .3, 1, 1, .85);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  mat.onBeforeCompile = sh => {
    sh.uniforms.uTime = G.world.wind;
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec4 ip = instanceMatrix * vec4(0.,0.,0.,1.);
      float sw = sin(uTime*1.6 + ip.x*.31 + ip.z*.23) * .16 * position.y + sin(uTime*3.1 + ip.x) * .03 * position.y;
      transformed.x += sw; transformed.z += sw*.5;`);
  };
  const N = G.q.grass;
  const im = new THREE.InstancedMesh(g, mat, N); im.frustumCulled = false; im.receiveShadow = true;
  scene.add(im); G.world.grass = { im, N, cx: 1e9, cz: 1e9 };
}
function scatterGrass(cx, cz) {
  const gr = G.world.grass, im = gr.im, R = 56, r = rng(Math.abs(Math.round(cx * 7 + cz * 13)) + 5), c = new THREE.Color();
  let n = 0;
  for (let i = 0; i < gr.N * 4 && n < gr.N; i++) {
    const x = cx + (r() - .5) * R * 2, z = cz + (r() - .5) * R * 2;
    const gd = grad(x, z); if (Math.hypot(gd.x, gd.z) > .8 || pathW(x, z) > .4 || roadW(x, z) > .5) continue;
    if (fbm(x * .05 + 2, z * .05) < .36) continue;
    if (FORTS.some(f => Math.hypot(x - f.x, z - f.z) < f.rw + 1.5 && (Math.hypot(x - f.x, z - f.z) > f.rw - 2 || r() < .7))) continue;
    if (Math.hypot(x - SITES.hub.x, z - SITES.hub.z) < 16) continue;
    const k = .7 + r() * .8, y = H(x, z);
    if (y < WATER + .25) continue;
    M4.compose(V.set(x, y - .03, z), Q.setFromAxisAngle(UP, r() * TAU), S3.set(k, k * (.8 + r() * .6), k)); im.setMatrixAt(n, M4);
    const dry = y > 34 ? .5 : 0;
    c.setRGB(.2 + r() * .08 + dry * .15, .3 + r() * .1, .12 + r() * .05); im.setColorAt(n, c);
    n++;
  }
  im.count = n; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
  gr.cx = cx; gr.cz = cz;
}

// ---------- trees, bushes, rocks ----------
function avoidZone(x, z, pad = 0) {
  for (const f of FORTS) { const r = Math.hypot(x - f.x, z - f.z); if (f.flat ? r < f.rw + 8 + pad : r < f.rp + f.cliffW + 2 + pad) return true; }
  if (pathW(x, z) > .05 || roadW(x, z) > .15) return true;
  if (H(x, z) < WATER + .5) return true;
  for (const s of [SITES.hub]) if (Math.hypot(x - s.x, z - s.z) < 30 + pad) return true;
  for (const o of OUTPOSTS) if (Math.hypot(x - o.x, z - o.z) < 16) return true;
  const k = khindInfo(x, z); if (k.d < 9 && k.t > -.1 && k.t < 1.1) return true;
  return false;
}
function vegetation(scene) {
  const r = rng(12345), mobile = !G.q.detail;
  const T = [], B = [];
  const step = G.q.treeStep;
  for (let gz = -HALF + 10; gz < HALF - 10; gz += step) for (let gx = -HALF + 10; gx < HALF - 10; gx += step) {
    const x = gx + (r() - .5) * step, z = gz + (r() - .5) * step;
    let dens = fbm(x * .02 + 5, z * .02) + (fbm(x * .004 - 3, z * .004) - .5) * .4;
    const dj = Math.hypot(x - SITES.jawali.x, z - SITES.jawali.z); if (dj < 190) dens += .3 * (1 - dj / 190);
    for (const p of [SITES.pune, SITES.salher]) { const d = Math.hypot(x - p.x, z - p.z); if (d < 170) dens -= .35 * (1 - d / 170); }
    if (dens < .5) { if (dens > .4 && r() < .25 && !avoidZone(x, z)) B.push({ x, z, s: .7 + r() * .6 }); continue; }
    if (avoidZone(x, z)) continue;
    const g = grad(x, z); if (Math.hypot(g.x, g.z) > .75) continue;
    T.push({ x, z, s: .8 + r() * .7, rot: r() * TAU, kind: r() < .22 ? 1 : 0 });
    if (r() < .35) B.push({ x: x + (r() - .5) * 5, z: z + (r() - .5) * 5, s: .6 + r() * .5 });
  }
  // extra bushes around fort cliffs, for cover on the climbs
  for (const f of FORTS) {
    if (f.flat) continue;
    for (let i = 0; i < 70; i++) { const a = r() * TAU, rr = f.rp + f.cliffW + 2 + r() * 25, x = f.x + Math.sin(a) * rr, z = f.z + Math.cos(a) * rr; if (!avoidZone(x, z, -20)) B.push({ x, z, s: .7 + r() * .6 }); }
  }
  // group by region so hidden parts are not drawn
  const RG = 4, cell = HALF * 2 / RG, groups = Array.from({ length: RG * RG }, () => ({ T: [], B: [] }));
  const gi = (x, z) => clamp(Math.floor((z + HALF) / cell), 0, RG - 1) * RG + clamp(Math.floor((x + HALF) / cell), 0, RG - 1);
  for (const t of T) groups[gi(t.x, t.z)].T.push(t);
  for (const b of B) groups[gi(b.x, b.z)].B.push(b);
  const trunkG = new THREE.CylinderGeometry(.16, .3, 3, 5).translate(0, 1.5, 0);
  const tallG = new THREE.CylinderGeometry(.12, .22, 6, 5).translate(0, 3, 0);
  const crownG = new THREE.IcosahedronGeometry(1.6, mobile ? 0 : 1);
  const bushG = new THREE.IcosahedronGeometry(1, mobile ? 0 : 1);
  const trunkM = new THREE.MeshLambertMaterial({ color: 0x3a281a }), tallM = new THREE.MeshLambertMaterial({ color: 0x4a3524 });
  const leafM = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
  const c = new THREE.Color();
  for (const grp of groups) {
    if (!grp.T.length && !grp.B.length) continue;
    const trunk = new THREE.InstancedMesh(trunkG, trunkM, grp.T.length), tall = new THREE.InstancedMesh(tallG, tallM, grp.T.length), crown = new THREE.InstancedMesh(crownG, leafM, grp.T.length * 2);
    let ti = 0, li = 0, ci = 0;
    for (const t of grp.T) {
      const y = H(t.x, t.z); Q.setFromAxisAngle(UP, t.rot);
      if (t.kind === 0) {
        M4.compose(V.set(t.x, y - .1, t.z), Q, S3.set(t.s, t.s, t.s)); trunk.setMatrixAt(ti++, M4);
        for (let k = 0; k < 2; k++) {
          const ox = (hash(t.x, k) - .5) * 1.8 * t.s, oz = (hash(k, t.z) - .5) * 1.8 * t.s, oy = (3.4 + k * .8) * t.s, ks = t.s * (1 + hash(k + t.x, t.z) * .5);
          M4.compose(V.set(t.x + ox, y + oy, t.z + oz), Q, S3.set(ks * 1.2, ks * .85, ks * 1.2)); crown.setMatrixAt(ci, M4);
          G.crgrid.add({ x: t.x + ox, y: y + oy, z: t.z + oz, r: 1.6 * ks * 1.2, ry: 1.6 * ks * .85 });
          c.setRGB(.1 + hash(t.x, t.z + k) * .06, .18 + hash(t.z, t.x) * .09, .08); crown.setColorAt(ci++, c);
        }
      } else {
        M4.compose(V.set(t.x, y - .1, t.z), Q, S3.set(t.s, t.s, t.s)); tall.setMatrixAt(li++, M4);
        M4.compose(V.set(t.x, y + 6.3 * t.s, t.z), Q, S3.set(t.s * 1.5, t.s * .7, t.s * 1.5)); crown.setMatrixAt(ci, M4);
        G.crgrid.add({ x: t.x, y: y + 6.3 * t.s, z: t.z, r: 1.6 * t.s * 1.5, ry: 1.6 * t.s * .7 });
        c.setRGB(.14, .2, .08); crown.setColorAt(ci++, c);
      }
      // for sight and arrows: a thin trunk up to the leaves (the leaves themselves are checked as crowns)
      addCircle(t.x, t.z, .35 * t.s, .45 * t.s, (t.kind ? 5.2 : 2.9) * t.s, { lb: 0 });
    }
    trunk.count = ti; tall.count = li; crown.count = ci;
    const bush = new THREE.InstancedMesh(bushG, leafM, Math.max(1, grp.B.length));
    grp.B.forEach((b, i) => {
      const y = H(b.x, b.z);
      M4.compose(V.set(b.x, y + .35 * b.s, b.z), Q.setFromAxisAngle(UP, hash(b.x, b.z) * 6), S3.set(b.s * 1.2, b.s * .75, b.s * 1.2)); bush.setMatrixAt(i, M4);
      c.setRGB(.1 + hash(b.z, b.x) * .05, .2 + hash(b.x, b.z) * .07, .08); bush.setColorAt(i, c);
      addCircle(b.x, b.z, 0, 1.05 * b.s, 1.05 * b.s, { lb: 0 });
    });
    bush.count = grp.B.length;
    for (const im of [trunk, tall, crown, bush]) { im.castShadow = !mobile; im.receiveShadow = true; im.computeBoundingSphere(); scene.add(im); }
  }
  // rocks
  const NR = mobile ? 350 : 700, rocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1), MAT.darkStone, NR);
  let n = 0;
  for (let i = 0; i < NR * 3 && n < NR; i++) {
    const x = (r() - .5) * (HALF * 2 - 60), z = (r() - .5) * (HALF * 2 - 60);
    if (avoidZone(x, z) && !(khindInfo(x, z).d > 9)) continue;
    if (roadW(x, z) > .1 || pathW(x, z) > .1) continue;
    const k = .4 + r() * 1.5;
    M4.compose(V.set(x, H(x, z) + k * .25, z), Q.setFromEuler(new THREE.Euler(r(), r(), r())), S3.set(k, k * .7, k));
    rocks.setMatrixAt(n, M4); c.setRGB(.6 + r() * .25, .58 + r() * .2, .55 + r() * .2); rocks.setColorAt(n, c); n++;
    if (k > 1) addCircle(x, z, k * .8, k * .9, k * .9);
  }
  rocks.count = n; rocks.castShadow = !mobile; rocks.receiveShadow = true; scene.add(rocks);
}

// ---------- torches ----------
export function torch(x, z, hy, { light = false, wall = false, reach = 13, big = 1, y: yy } = {}) {
  const scene = G.scene, gy = yy ?? H(x, z), y = gy + hy;
  if (!wall) { const post = new THREE.Mesh(new THREE.CylinderGeometry(.06, .09, hy, 6), MAT.plainWood); post.position.set(x, gy + hy / 2, z); scene.add(post); }
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(.16, .08, .22, 8), MAT.iron); cup.position.set(x, y, z); scene.add(cup);
  const f = new THREE.Sprite(MAT.flameMat); f.scale.set(.55 * big, 1.05 * big, 1); f.position.set(x, y + .45 * big, z); scene.add(f);
  const gl = new THREE.Sprite(MAT.glowMat); gl.scale.setScalar(3.2 * Math.sqrt(big)); gl.position.set(x, y + .4, z); scene.add(gl);
  const t = { x, y, z, f, gl, lit: light, ph: Math.random() * 10, reach, big };
  G.torches.push(t); G.tgrid.add(t); return t;
}
function lightPool(scene) {
  const n = G.q.lights; G.world.lights = [];
  for (let i = 0; i < n; i++) { const L = new THREE.PointLight(0xff9440, 0, 24, 2); scene.add(L); G.world.lights.push(L); }
}
function assignLights(focus) {
  const cand = [];
  G.tgrid.query(focus.x, focus.z, 70, t => { if (t.lit) cand.push([Math.hypot(t.x - focus.x, t.z - focus.z), t]); });
  cand.sort((a, b) => a[0] - b[0]);
  G.world.lights.forEach((L, i) => { const t = cand[i] && cand[i][1]; L.userData.t = t || null; if (t) L.position.set(t.x, t.y + .9, t.z); else L.intensity = 0; });
}

// ---------- building helpers ----------
const scene = () => G.scene;
function box(x, y, z, w, h, d, mat, ry = 0, cast = true) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = cast; m.receiveShadow = true; scene().add(m); return m; }
export function building(x, z, w, h, d, roofH, { mat = MAT.stone, roofMat = MAT.roof, ry = 0, door = true, collide = true } = {}) {
  const y = H(x, z);
  box(x, y + h / 2 - .3, z, w, h, d, mat, ry);
  const rf = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * .76, roofH, 4, 1), roofMat);
  rf.position.set(x, y + h + roofH / 2 - .3, z); rf.rotation.y = PI / 4 + ry; rf.scale.set(w / Math.max(w, d), 1, d / Math.max(w, d)); rf.castShadow = true; scene().add(rf);
  if (door) { const dz = d / 2 + .05; const dr = box(x + Math.sin(ry) * dz, y + .95, z + Math.cos(ry) * dz, 1.2, 1.9, .1, MAT.wood, ry, false); }
  if (collide) {
    const rot = Math.abs(Math.sin(ry)) > .7; addBox(x, z, (rot ? d : w) / 2, (rot ? w : d) / 2);
    addCircle(x, z, 0, Math.min(w, d) / 2 + .3, h + roofH * .5);
  }
  return y;
}
function tent(x, z, r, h, mat, ry = 0) {
  const y = H(x, z);
  const t = new THREE.Mesh(new THREE.ConeGeometry(r, h, 8, 1, true), mat); t.position.set(x, y + h / 2, z); t.rotation.y = ry; t.castShadow = true; scene().add(t);
  const top = new THREE.Mesh(new THREE.SphereGeometry(.12, 6, 4), new THREE.MeshLambertMaterial({ color: 0xd4a02a })); top.position.set(x, y + h + .05, z); scene().add(top);
  addCircle(x, z, r * .85, r * .8, h * .8);
  (G.world.tents = G.world.tents || []).push({ x, z, y, r, mesh: t });
}
function flagGeo(w = 3.4, h = 2.5) {
  const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(w, -h * .3); sh.lineTo(w / 2, -h * .5); sh.lineTo(w, -h * .7); sh.lineTo(0, -h); sh.lineTo(0, 0);
  return subdivide(new THREE.ShapeGeometry(sh));
}
function subdivide(g) {
  const src = g.toNonIndexed(), p = src.attributes.position, out = [];
  const sub = (a, b, c, d) => {
    if (d === 0) { out.push(...a, ...b, ...c); return; }
    const ab = a.map((v, i) => (v + b[i]) / 2), bc = b.map((v, i) => (v + c[i]) / 2), ca = c.map((v, i) => (v + a[i]) / 2);
    sub(a, ab, ca, d - 1); sub(ab, b, bc, d - 1); sub(ca, bc, c, d - 1); sub(ab, bc, ca, d - 1);
  };
  for (let i = 0; i < p.count; i += 3) sub([p.getX(i), p.getY(i), 0], [p.getX(i + 1), p.getY(i + 1), 0], [p.getX(i + 2), p.getY(i + 2), 0], 3);
  const ng = new THREE.BufferGeometry(); ng.setAttribute('position', new THREE.Float32BufferAttribute(out, 3)); ng.computeVertexNormals(); return ng;
}
// a flag pole that can show the enemy flag or the bhagwa
export function flagPole(x, z, h = 10, enemyMat = MAT.enemyFlag, size = 1) {
  const y = H(x, z);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(.08 * size, .11 * size, h, 8), new THREE.MeshLambertMaterial({ color: 0xc9b48a })); pole.position.set(x, y + h / 2, z); pole.castShadow = true; scene().add(pole);
  const bh = new THREE.Mesh(flagGeo(3.4 * size, 2.5 * size), MAT.bhagwa), en = new THREE.Mesh(new THREE.PlaneGeometry(2.8 * size, 1.8 * size, 14, 6).translate(1.4 * size, -.9 * size, 0), enemyMat);
  bh.position.set(x + .1, y + 1.4, z); en.position.set(x + .1, y + h - .1, z); bh.visible = false;
  scene().add(bh, en);
  const fp = { x, z, y, h, bh, en, t: 0, set(t) { this.t = t; en.position.y = y + h - .1 - clamp(t * 2, 0, 1) * (h - 1.7); en.visible = t < .5; bh.visible = t >= .5; bh.position.y = y + 1.4 + clamp((t - .5) * 2, 0, 1) * (h - 1.5); } };
  return fp;
}

// ---------- forts ----------
const BUILDINGS = {
  torna: [[0, -14, 12, 5, 6, 2.4, 'p'], [-15, 6, 5, 3.4, 8, 1.7], [15.5, 4, 5, 3.4, 6.5, 1.7], [-8, 18, 4, 3, 4, 1.6, 'p', PI]],
  sinhagad: [[0, -11, 10, 4.6, 6, 2.2, 'p'], [-12, 4, 5, 3.2, 7, 1.6], [12, 6, 6, 3.2, 5, 1.6], [6, 14, 4, 3, 4, 1.5, 'p', PI]],
  raigad: [[0, -16, 16, 6, 7, 2.8, 'p'], [-17, -2, 6, 4, 9, 2], [17, -2, 6, 4, 9, 2], [-10, 15, 5, 3.4, 5, 1.7, 'p', PI], [10, 15, 5, 3.4, 5, 1.7, 'p', PI]],
  pratapgad: [[0, -9, 9, 4.4, 5, 2.2, 'p'], [-10, 4, 4, 3, 6, 1.5], [9, 6, 5, 3, 4, 1.5, 'p', PI]],
};
function fort(f) {
  const sc = scene(), N = Math.round(TAU * f.rw / 2.25), seg = TAU * f.rw / N + .28;
  const wallH = f.flat ? 4.2 : 5.2;
  const wallG = new THREE.BoxGeometry(seg, wallH, 1.5), merG = new THREE.BoxGeometry(.9, .9, 1.55), mers = [];
  for (let i = 0; i < N; i++) {
    const a = (i + .5) / N * TAU - PI;
    let skip = false, breach = false;
    for (const g of f.gaps) { const half = g[1] === 'gate' ? .15 : g[1] + .02; if (Math.abs(wrap(a - g[0])) < half) { skip = true; breach = g[1] !== 'gate' && f.id === 'torna'; } }
    const x = f.x + Math.sin(a) * f.rw, z = f.z + Math.cos(a) * f.rw, y = H(x, z);
    if (skip) {
      if (breach) {
        box(x, y + .4, z, seg, .8 + hash(i, 1) * 1.2, 1.5, MAT.stone, a);
        for (let k = 0; k < 4; k++) { const rb = new THREE.Mesh(new THREE.DodecahedronGeometry(.35 + hash(i, k) * .5), MAT.darkStone); rb.position.set(x + (hash(k, i) - .5) * 3, y + .2, z + (hash(i + 3, k) - .5) * 3); rb.castShadow = true; sc.add(rb); }
      }
      continue;
    }
    const w = new THREE.Mesh(wallG, f.flat ? MAT.redPlaster : MAT.stone); w.position.set(x, y + wallH / 2 - .3, z); w.rotation.y = a; w.castShadow = w.receiveShadow = true; sc.add(w);
    for (const off of [-.75, .75]) mers.push([x + Math.cos(a) * off, y + wallH - .2, z - Math.sin(a) * off, a]);
  }
  const mi = new THREE.InstancedMesh(merG, f.flat ? MAT.redPlaster : MAT.stone, mers.length);
  mers.forEach(([x, y, z, a], i) => { M4.compose(V.set(x, y, z), Q.setFromAxisAngle(UP, a), S3.set(1, 1, 1)); mi.setMatrixAt(i, M4); });
  mi.castShadow = true; sc.add(mi);
  // bastions
  if (!f.flat) {
    const nb = Math.max(6, Math.round(f.rw / 3.6));
    for (let k = 0; k < nb; k++) {
      const a = (k + .5) / nb * TAU - PI;
      if (f.gaps.some(g => Math.abs(wrap(a - g[0])) < .32)) continue;
      const x = f.x + Math.sin(a) * (f.rw + .5), z = f.z + Math.cos(a) * (f.rw + .5), y = H(x, z);
      const t = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 3, 7.4, 14), MAT.stone); t.position.set(x, y + 3.2, z); t.castShadow = t.receiveShadow = true; sc.add(t);
      for (let m = 0; m < 8; m++) { const b = m / 8 * TAU, mm = new THREE.Mesh(merG, MAT.stone); mm.position.set(x + Math.cos(b) * 2.3, y + 7.3, z + Math.sin(b) * 2.3); mm.rotation.y = -b; sc.add(mm); }
      addCircle(x, z, 3, 3, 8);
    }
  }
  // gate towers + arch
  const ga = f.gate, gx = f.x + Math.sin(ga) * f.rw, gz = f.z + Math.cos(ga) * f.rw, gy = H(gx, gz);
  const s = Math.sin(ga), c = Math.cos(ga);
  for (const side of [-1, 1]) {
    const bx = gx + c * side * (f.flat ? 3.8 : 5.4), bz = gz - s * side * (f.flat ? 3.8 : 5.4);
    if (f.flat) box(bx, H(bx, bz) + 2.8, bz, 1.6, 6, 1.6, MAT.redPlaster, ga);
    else { const t = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.9, 8, 14), MAT.stone); t.position.set(bx, H(bx, bz) + 3.6, bz); t.castShadow = true; sc.add(t); addCircle(bx, bz, 2.9, 3, 9); }
  }
  box(gx, gy + 6.4, gz, 9.4, 1.5, 2.1, f.flat ? MAT.redPlaster : MAT.stone, ga);
  if (f.doors) {
    const doorG = new THREE.BoxGeometry(3.4, 5, .3).translate(1.7, 2.5, 0);
    const hL = new THREE.Group(), hR = new THREE.Group();
    const ix = gx - s * .2, iz = gz - c * .2;
    hL.position.set(ix - c * 3.45, gy, iz + s * 3.45); hR.position.set(ix + c * 3.45, gy, iz - s * 3.45);
    hL.rotation.y = ga; hR.rotation.y = ga;
    const dL = new THREE.Mesh(doorG, MAT.wood), dR = new THREE.Mesh(doorG, MAT.wood); dR.scale.x = -1; dL.castShadow = dR.castShadow = true;
    const pL = new THREE.Group(), pR = new THREE.Group(); pL.add(dL); pR.add(dR); hL.add(pL); hR.add(pR);
    for (const [pg, sg] of [[pL, 1], [pR, -1]]) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { const sp = new THREE.Mesh(new THREE.ConeGeometry(.07, .35, 5), MAT.iron); sp.rotation.x = PI / 2; sp.position.set(sg * (.6 + i * 1.1), 1.2 + j * 1.3, .3); pg.add(sp); }
    sc.add(hL, hR);
    f.doorObj = { pL, pR, angle: f.gateState === 'shut' ? 0 : f.gateState === 'ajar' ? .3 : 1.45 };
  }
  // flag and buildings
  if (!f.flat) {
    const py = H(f.x, f.z);
    const plat = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.8, .7, 20), MAT.stone); plat.position.set(f.x, py + .3, f.z); plat.receiveShadow = true; sc.add(plat);
    addCircle(f.x, f.z, 2.6, 0, 0);
    f.flag = flagPole(f.x, f.z, 10);
    for (const [bx, bz, w, h, d, rh, p, ry] of BUILDINGS[f.id] || []) building(f.x + bx, f.z + bz, w, h, d, rh, { mat: p ? MAT.plaster : MAT.stone, ry: ry || 0 });
    torch(f.x + 2.8, f.z + 2.8, 2.3, { light: true });
    torch(gx - s * 3.2 + c * 3.4, gz - c * 3.2 - s * 3.4, 2.2, {});
    torch(gx + s * 1.8 + c * 5, gz + c * 1.8 - s * 5, 2.4, { light: true });
    torch(gx + s * 1.8 - c * 5, gz + c * 1.8 + s * 5, 2.4, { light: true });
    // torches down the spur
    for (const rr of [f.rw + 18, f.rw + 40, f.rw + 62]) { const tx = f.x + Math.sin(ga) * rr + c * 1.8, tz = f.z + Math.cos(ga) * rr - s * 1.8; torch(tx, tz, 2.3, { light: rr === f.rw + 40 }); }
  }
}
function tornaExtras() {
  const f = FORT.torna;
  // winch by the gate
  const W = G.world.WINCH = { x: 2.6, z: f.rw - 3.2 };
  const wy = H(W.x, W.z), winch = new THREE.Group(); winch.position.set(W.x, wy, W.z);
  for (const sx of [-.7, .7]) { const p = new THREE.Mesh(new THREE.BoxGeometry(.2, 1.3, .2), MAT.plainWood); p.position.set(sx, .65, 0); winch.add(p); }
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(.3, .3, 1.3, 10), MAT.wood); drum.rotation.z = PI / 2; drum.position.y = 1.1; winch.add(drum);
  const handle = new THREE.Mesh(new THREE.BoxGeometry(.08, .8, .08), MAT.plainWood); handle.position.set(.75, 1.1, 0); winch.add(handle);
  winch.traverse(o => o.castShadow = true); scene().add(winch); G.world.winch = { drum, handle };
  addBox(W.x, W.z, .8, .25);
  // sadar veranda
  const sy = H(0, -14);
  for (let i = -5; i <= 5; i += 2) { const p = new THREE.Mesh(new THREE.CylinderGeometry(.18, .2, 3.4, 8), MAT.plainWood); p.position.set(i, sy + 1.7, -10.4); p.castShadow = true; scene().add(p); }
  box(0, sy + 3.5, -10.2, 12.4, .3, 2.2, MAT.plainWood);
  temple(10, -6, true);
  // well, hay, crates
  const wx = -10, wz = -4, wy2 = H(wx, wz);
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.5, .9, 16, 1, true), MAT.stone); ring.material.side = THREE.DoubleSide; ring.position.set(wx, wy2 + .45, wz); scene().add(ring);
  addCircle(wx, wz, 1.5, 0, 0);
  for (const [x, z] of [[17, -9], [18.5, -6.5], [-18, -6]]) { const hs = new THREE.Mesh(new THREE.ConeGeometry(1.4, 2.4, 8), MAT.hay); hs.position.set(x, H(x, z) + 1.1, z); hs.castShadow = true; scene().add(hs); addCircle(x, z, 1.3, 1.3, 2.2); }
  for (const [x, z] of [[12, 9], [13, 9.2], [-11, 13], [-12, 12.6], [6, 16]]) { box(x, H(x, z) + .5, z, 1, 1, 1, MAT.wood, hash(x, z) * 2); addCircle(x, z, .7, .7, 1.1); }
  torch(-2.8, -9.6, 2.3, { light: true }); torch(14, 8.2, 2.1, {}); torch(-13, 11, 2.1, {});
}
function temple(x, z, deepmal) {
  const ty = H(x, z);
  box(x, ty + .3, z, 4, .6, 4, MAT.stone); box(x, ty + 1.9, z, 3, 2.6, 3, MAT.stone);
  for (let k = 0; k < 4; k++) box(x, ty + 3.5 + k * .7, z, 2.8 - k * .6, .7, 2.8 - k * .6, MAT.plaster);
  const kalash = new THREE.Mesh(new THREE.SphereGeometry(.28, 10, 8), new THREE.MeshLambertMaterial({ color: 0xd4a02a, emissive: 0x2a1800 })); kalash.position.set(x, ty + 6.4, z); scene().add(kalash);
  addBox(x, z, 2, 2); addCircle(x, z, 0, 1.8, 7);
  if (!deepmal) return;
  const dx = x - 4, dz = z + 3.5, dy = H(dx, dz);
  const dm = new THREE.Mesh(new THREE.CylinderGeometry(.35, .55, 4.2, 10), MAT.stone); dm.position.set(dx, dy + 2.1, dz); dm.castShadow = true; scene().add(dm);
  const lampMat = new THREE.SpriteMaterial({ map: MAT.glow, blending: THREE.AdditiveBlending, depthWrite: false, color: 0xffb050 });
  for (let k = 0; k < 5; k++) for (let j = 0; j < 6; j++) {
    const a = j / 6 * TAU + k * .5, rr = .6 - k * .04, y0 = dy + .8 + k * .75;
    const l = new THREE.Sprite(lampMat); l.scale.set(.5, .5, 1); l.position.set(dx + Math.cos(a) * rr, y0 + .12, dz + Math.sin(a) * rr); scene().add(l);
  }
  addBox(dx, dz, .55, .55);
  torch(dx, dz, 4.45, { light: true, wall: true, reach: 9, big: .7 });
}

// ---------- other places ----------
function village() {
  const h = SITES.hub;
  const houses = [[-14, -10, 0], [-16, 6, PI / 2], [12, -12, 0], [16, 4, -PI / 2], [-6, 16, PI], [8, 16, PI], [-24, -2, PI / 2], [22, -6, -PI / 2]];
  houses.forEach(([dx, dz, ry], i) => building(h.x + dx, h.z + dz, 5.5, 3, 4.5, 1.8, { mat: i % 3 ? MAT.plaster : MAT.redPlaster, ry }));
  temple(h.x + 2, h.z - 18, false);
  const wy = H(h.x - 4, h.z + 4);
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.4, .9, 14, 1, true), MAT.stone); ring.material.side = THREE.DoubleSide; ring.position.set(h.x - 4, wy + .45, h.z + 4); scene().add(ring); addCircle(h.x - 4, h.z + 4, 1.4, 0, 0);
  // chowk fire where Aaba sits
  for (let k = 0; k < 4; k++) { const lg = new THREE.Mesh(new THREE.CylinderGeometry(.1, .12, 1.1, 6), MAT.plainWood); lg.rotation.set(PI / 2.4, k * PI / 2, 0); lg.position.set(h.x + 4 + Math.cos(k * PI / 2) * .3, H(h.x + 4, h.z + 2) + .2, h.z + 2 + Math.sin(k * PI / 2) * .3); scene().add(lg); }
  G.world.fire = torch(h.x + 4, h.z + 2, .25, { light: true, wall: true, reach: 10, big: 1.25 });
  addCircle(h.x + 4, h.z + 2, .9, 0, 0);
  for (const [dx, dz] of [[-10, 2], [10, 2], [0, -8], [0, 10]]) torch(h.x + dx, h.z + dz, 2.2, { light: dx === 0 });
  for (const [dx, dz] of [[20, 12], [22, 15], [-20, 14]]) { const hs = new THREE.Mesh(new THREE.ConeGeometry(1.4, 2.4, 8), MAT.hay); hs.position.set(h.x + dx, H(h.x + dx, h.z + dz) + 1.1, h.z + dz); hs.castShadow = true; scene().add(hs); addCircle(h.x + dx, h.z + dz, 1.3, 1.3, 2.2); }
  // stable
  const sx = h.x + 18, sz = h.z + 20, sy = H(sx, sz);
  for (const [px, pz] of [[-3, -2], [3, -2], [-3, 2], [3, 2]]) box(sx + px, sy + 1.4, sz + pz, .25, 2.8, .25, MAT.plainWood);
  box(sx, sy + 2.9, sz, 7, .2, 5, MAT.roof);
  G.world.stable = { x: sx, z: sz };
  flagPole(h.x + 4, h.z - 4, 8).set(1);
}
function puneCamp() {
  const p = SITES.pune, f = FORT.lalmahal, r = rng(77);
  // haveli
  building(f.x, f.z, 14, 6.5, 10, 2.5, { mat: MAT.redPlaster, ry: f.gate });
  G.world.haveliDoor = { x: f.x + Math.sin(f.gate) * 5.6, z: f.z + Math.cos(f.gate) * 5.6 };
  G.world.kitchenDoor = gatePoint(f, -2, f.gaps[1][0]);
  torch(f.x + Math.sin(f.gate) * 6, f.z + Math.cos(f.gate) * 6 + 1.6, 2.2, { light: true });
  for (let i = 0; i < 4; i++) { const a = f.gate + PI / 2 * i + PI / 4; torch(f.x + Math.sin(a) * 13, f.z + Math.cos(a) * 13, 2.2, {}); }
  // Mughal tents
  let n = 0;
  for (let i = 0; i < 300 && n < 46; i++) {
    const a = r() * TAU, rr = 30 + r() * 100, x = p.x + Math.sin(a) * rr, z = p.z + Math.cos(a) * rr;
    if (roadW(x, z) > .2) continue;
    let ok = true; G.cgrid.query(x, z, 7, c => { if (c.tent && Math.hypot(c.x - x, c.z - z) < 7) ok = false; }); if (!ok) continue;
    const big = r() < .2;
    tent(x, z, big ? 3.6 : 2.4, big ? 4.4 : 3.2, big ? MAT.tentRed : MAT.tentWhite, r() * TAU);
    G.cgrid.add({ x, z, tent: true });
    if (r() < .35) torch(x + 3, z + 1, 2.1, { light: r() < .3 });
    n++;
  }
  flagPole(p.x + 40, p.z + 40, 12, MAT.mughalFlag);
}
function khindDressing() {
  const r = rng(31), K = { ax: -480, az: -250, bx: -300, bz: -250 };
  for (let i = 0; i < 26; i++) {
    const t = .1 + r() * .8, x = lerp(K.ax, K.bx, t), z = K.az + (r() - .5) * 7;
    const k = .6 + r() * .9; const m = new THREE.Mesh(new THREE.DodecahedronGeometry(k), MAT.darkStone); m.position.set(x, H(x, z) + k * .4, z); m.rotation.set(r(), r(), r()); m.castShadow = true; scene().add(m);
    addCircle(x, z, k * .8, k * .9, k * 1.2);
  }
  // Baji Prabhu's barricade near the east end
  const bx = lerp(K.ax, K.bx, .8);
  for (let i = -2; i <= 2; i++) { const lg = new THREE.Mesh(new THREE.CylinderGeometry(.22, .22, 2.4, 6), MAT.plainWood); lg.rotation.z = PI / 2; lg.rotation.y = PI / 2; lg.position.set(bx, H(bx, K.az + i * 1.2) + .3, K.az + i * 1.2); scene().add(lg); }
  torch(bx + 3, K.az - 3, 2.2, { light: true }); torch(lerp(K.ax, K.bx, .35), K.az + 3, 2.2, { light: true });
  G.world.khindLine = { x: bx, z: K.az };
}
function afzalCamp() {
  // Afzal Khan's war camp below Pratapgad (the Tiger's Claws mission)
  const c = { x: 416, z: -82 }, r = rng(77);
  for (let i = 0; i < 9; i++) { const a = i / 9 * TAU + r() * .3, rr = 11 + r() * 5; tent(c.x + Math.sin(a) * rr, c.z + Math.cos(a) * rr, 2.3, 3, MAT.tentGreen, a + PI); }
  tent(c.x - 6, c.z - 7, 3.8, 4.6, MAT.tentRed, .4);
  flagPole(c.x + 4, c.z - 9, 9, MAT.enemyFlag, .9).set(1);
  torch(c.x + 5, c.z + 4, 2.2, { light: true }); torch(c.x - 6, c.z + 2, 2.2, { light: true });
}
function salherField() {
  const s = SITES.salher, r = rng(55);
  for (let i = 0; i < 14; i++) { const a = PI * .8 + r() * PI * .4, rr = 90 + r() * 30; tent(s.x + Math.sin(a) * rr, s.z + Math.cos(a) * rr, 2.6, 3.4, MAT.tentRed, r() * 6); }
  for (let i = 0; i < 8; i++) { const x = s.x - 40 + i * 11, z = s.z + 95; flagPole(x, z, 6, MAT.enemyFlag, .6).set(1); }
  flagPole(s.x, s.z - 110, 11, MAT.mughalFlag);
  torch(s.x - 20, s.z + 90, 2.4, { light: true }); torch(s.x + 20, s.z + 90, 2.4, { light: true }); torch(s.x, s.z - 95, 2.4, { light: true });
}
function outposts() {
  for (const o of OUTPOSTS) {
    const y = H(o.x, o.z), r = rng(o.x * 3 + o.z);
    for (let i = 0; i < 22; i++) {
      const a = i / 22 * TAU; if (Math.abs(wrap(a - Math.atan2(SITES.hub.x - o.x, SITES.hub.z - o.z))) < .3) continue;
      const x = o.x + Math.sin(a) * 9, z = o.z + Math.cos(a) * 9;
      const st = new THREE.Mesh(new THREE.CylinderGeometry(.14, .16, 2.4, 5), MAT.plainWood); st.position.set(x, H(x, z) + 1, z); st.rotation.z = (r() - .5) * .15; scene().add(st);
      addCircle(x, z, .45, .3, 2.2);
    }
    tent(o.x - 3, o.z - 2.5, 2.3, 3, MAT.tentGreen, r() * 6); tent(o.x + 3.2, o.z - 1.5, 2, 2.8, MAT.tentGreen, r() * 6);
    for (let k = 0; k < 4; k++) { const lg = new THREE.Mesh(new THREE.CylinderGeometry(.1, .12, 1.1, 6), MAT.plainWood); lg.rotation.set(PI / 2.4, k * PI / 2, 0); lg.position.set(o.x + Math.cos(k * PI / 2) * .3, y + .2, o.z + 3 + Math.sin(k * PI / 2) * .3); scene().add(lg); }
    torch(o.x, o.z + 3, .25, { light: true, wall: true, reach: 9, big: 1.1 });
    o.flag = flagPole(o.x + 1.5, o.z + 6, 7);
  }
}

// ---------- beacon for the next goal ----------
function beacon(sc) {
  const g = new THREE.CylinderGeometry(1.1, 1.1, 160, 12, 1, true).translate(0, 80, 0);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xff8a1e, transparent: true, opacity: .22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  m.visible = false; sc.add(m); G.world.beacon = m;
}
export function setBeacon(p) { const b = G.world.beacon; if (!p) { b.visible = false; return; } b.visible = true; b.position.set(p.x, H(p.x, p.z), p.z); }

function particles(sc) {
  const n = 200, p = new Float32Array(n * 3), base = [];
  for (let i = 0; i < n; i++) base.push([Math.random() * 120 - 60, .6 + Math.random() * 2.4, Math.random() * 120 - 60, Math.random() * 10]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const pts = new THREE.Points(g, new THREE.PointsMaterial({ size: .35, map: glowTex('rgba(240,255,200,1)', 'rgba(180,255,120,.5)'), color: 0xcfff8a, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  pts.frustumCulled = false; sc.add(pts); G.world.fireflies = { pts, base };
  const en = 90, ep = new Float32Array(en * 3), d = [];
  for (let i = 0; i < en; i++) d.push({ life: Math.random() * 2, x: 0, y: -100, z: 0, vx: 0, vz: 0 });
  const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.BufferAttribute(ep, 3));
  const epts = new THREE.Points(eg, new THREE.PointsMaterial({ size: .07, map: MAT.glow, color: 0xffa040, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  epts.frustumCulled = false; sc.add(epts); G.world.embers = { pts: epts, d };
}

export function buildWorld(progress) {
  const sc = G.scene;
  makeMats();
  const hemi = new THREE.HemisphereLight(0x6a80cc, 0x1c1610, .8); sc.add(hemi); G.world.hemi = hemi;
  const moon = new THREE.DirectionalLight(0xbccbff, 1.2);
  moon.castShadow = G.q.shadow > 0; const sm = G.q.shadow || 512; moon.shadow.mapSize.set(sm, sm);
  const se = G.q.shadow >= 4096 ? 70 : 45; Object.assign(moon.shadow.camera, { left: -se, right: se, top: se, bottom: -se, near: 1, far: 330 });
  moon.shadow.bias = -.0005; moon.shadow.normalBias = .04;
  sc.add(moon, moon.target); G.world.moonLight = moon;
  sky(sc); sunSprites(sc); clouds(sc); progress && progress('Laying the Sahyadri');
  terrain(sc);
  for (const f of FORTS) { if (f.doors) f.gateState = f.id === 'torna' ? 'ajar' : 'open'; fort(f); }
  tornaExtras(); village(); puneCamp(); khindDressing(); salherField(); afzalCamp(); outposts();
  progress && progress('Growing the forests');
  vegetation(sc); grass(sc); water(sc); lightPool(sc); beacon(sc); particles(sc);
}

// ---------- per frame ----------
const doorTarget = { ajar: .3, open: 1.45, shut: 0 };
let lightT = 0;
export function updateWorld(dt, t, focus) {
  G.world.wind.value = t;
  const nf = G.world.night ?? 1;
  for (const L of G.world.lights) { const k = L.userData.t; if (k) L.intensity = (27 + Math.sin(t * 9 + k.ph) * 4 + Math.sin(t * 17 + k.ph) * 2.5) * k.big * nf; }
  if (G.world.water) { G.world.water.nm.offset.set(t * .004, t * .0025); }
  if (focus) for (const c of G.world.clouds) { const u = c.userData; let x = u.ox + t * u.sp * 2, z = u.oz; x = ((x - focus.x + 500) % 1000 + 1000) % 1000 - 500 + focus.x; z = ((z - focus.z + 500) % 1000 + 1000) % 1000 - 500 + focus.z; c.position.set(x, u.y, z); }
  lightT -= dt; if (lightT <= 0 && focus) { lightT = .5; assignLights(focus); }
  if (focus) {
    G.tgrid.query(focus.x, focus.z, 60, k => { const f = 1 + Math.sin(t * 13 + k.ph) * .08 + Math.sin(t * 23 + k.ph * 2) * .06; k.f.scale.set(.55 * k.big * (2 - f), 1.05 * k.big * f, 1); });
    const gr = G.world.grass; if (Math.hypot(focus.x - gr.cx, focus.z - gr.cz) > 18) scatterGrass(Math.round(focus.x / 6) * 6, Math.round(focus.z / 6) * 6);
    // fireflies around the player
    const ff = G.world.fireflies, pa = ff.pts.geometry.attributes.position;
    for (let i = 0; i < ff.base.length; i++) {
      const b = ff.base[i]; let x = b[0], z = b[2];
      if (Math.abs(x - focus.x) > 60) b[0] = x = focus.x + (Math.random() - .5) * 110;
      if (Math.abs(z - focus.z) > 60) b[2] = z = focus.z + (Math.random() - .5) * 110;
      const px = x + Math.sin(t * .4 + b[3]) * 1.5, pz = z + Math.cos(t * .33 + b[3]) * 1.5;
      pa.setXYZ(i, px, H(px, pz) + b[1] + Math.sin(t * .7 + b[3] * 2) * .5, pz);
    }
    pa.needsUpdate = true; ff.pts.material.opacity = .6 + Math.sin(t * 2.3) * .3;
    const lit = G.world.lights.map(L => L.userData.t).filter(Boolean);
    const em = G.world.embers, ep = em.pts.geometry.attributes.position;
    em.d.forEach((e, i) => {
      e.life -= dt;
      if (e.life <= 0) { const k = lit[i % Math.max(1, lit.length)]; e.life = 1 + Math.random() * 1.5; if (k) { e.x = k.x + (Math.random() - .5) * .3; e.y = k.y + .5; e.z = k.z + (Math.random() - .5) * .3; } else e.y = -100; e.vx = (Math.random() - .5) * .4; e.vz = (Math.random() - .5) * .4; }
      e.x += e.vx * dt; e.y += dt * 1.1; e.z += e.vz * dt; ep.setXYZ(i, e.x, e.y, e.z);
    });
    ep.needsUpdate = true;
  }
  for (const f of FORTS) if (f.doorObj) {
    const d = f.doorObj, target = doorTarget[f.gateState];
    d.angle += (target - d.angle) * Math.min(1, dt * (f.gateState === 'shut' ? 4 : 1.2));
    d.pL.rotation.y = -d.angle; d.pR.rotation.y = d.angle;
  }
  const b = G.world.beacon; if (b.visible) { const d = focus ? Math.hypot(focus.x - b.position.x, focus.z - b.position.z) : 99; b.material.opacity = (.16 + Math.sin(t * 2) * .06) * clamp((d - 6) / 30, 0, 1); }
}

// shaded map picture for the map screen
export function mapCanvas(size = 512) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d'), img = x.createImageData(size, size), col = new THREE.Color();
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const wx = -HALF + (i + .5) / size * HALF * 2, wz = -HALF + (j + .5) / size * HALF * 2, y = H(wx, wz);
    const g = grad(wx, wz), shade = clamp(.8 + (-g.x * .7 - g.z * .7) * .6 + (y - 15) * .006, .3, 1.5);
    terrainColor(wx, wz, y, col);
    if (y < WATER + .08) col.setRGB(.07, .16, .24);
    const k = (j * size + i) * 4;
    img.data[k] = clamp(col.r * 255 * shade * 1.6 + 18, 0, 255); img.data[k + 1] = clamp(col.g * 255 * shade * 1.6 + 16, 0, 255); img.data[k + 2] = clamp(col.b * 255 * shade * 1.6 + 22, 0, 255); img.data[k + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  x.strokeStyle = 'rgba(214,180,120,.8)'; x.lineWidth = 2;
  const P = (wx, wz) => [(wx + HALF) / (HALF * 2) * size, (wz + HALF) / (HALF * 2) * size];
  for (const r of ROADS) { x.beginPath(); r.forEach(([a, b], i) => { const [px, py] = P(a, b); i ? x.lineTo(px, py) : x.moveTo(px, py); }); x.stroke(); }
  return c;
}
