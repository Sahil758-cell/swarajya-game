import * as THREE from 'three';
import { PI, TAU, clamp, lerp } from './util.js';
import { MAT, glowTex } from './world.js';
import { G } from './state.js';
const mat = c => (G.q && G.q.detail) ? new THREE.MeshStandardMaterial({ color: c, roughness: .82, metalness: 0 }) : new THREE.MeshLambertMaterial({ color: c });

const cache = {};
const lam = c => cache[c] || (cache[c] = mat(c));
const mesh = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; return o; };
const grp = (x = 0, y = 0, z = 0) => { const o = new THREE.Group(); o.position.set(x, y, z); return o; };

// geometry shared by all characters
const GEO = {
  torso: new THREE.CylinderGeometry(.21, .27, .58, 10).translate(0, .29, 0),
  chest: new THREE.SphereGeometry(.24, 10, 8, 0, TAU, 0, PI / 2).translate(0, .52, 0),
  skirt: new THREE.CylinderGeometry(.27, .46, .52, 12, 1, true).translate(0, -.2, 0),
  sash: new THREE.CylinderGeometry(.25, .27, .1, 12),
  head: new THREE.SphereGeometry(.15, 14, 12),
  neck: new THREE.CylinderGeometry(.06, .07, .12, 8),
  nose: new THREE.ConeGeometry(.025, .06, 5),
  eye: new THREE.SphereGeometry(.018, 6, 4),
  must: new THREE.TorusGeometry(.06, .018, 5, 10, PI),
  pag: new THREE.CylinderGeometry(.17, .155, .15, 14),
  pagTop: new THREE.SphereGeometry(.175, 12, 6, 0, TAU, 0, PI / 2),
  pagBand: new THREE.TorusGeometry(.165, .028, 6, 16),
  turra: new THREE.ConeGeometry(.06, .16, 6),
  uArm: new THREE.CylinderGeometry(.065, .055, .3, 8).translate(0, -.15, 0),
  fArm: new THREE.CylinderGeometry(.052, .045, .27, 8).translate(0, -.135, 0),
  hand: new THREE.SphereGeometry(.05, 8, 6),
  thigh: new THREE.CylinderGeometry(.09, .075, .45, 8).translate(0, -.225, 0),
  shin: new THREE.CylinderGeometry(.072, .055, .44, 8).translate(0, -.22, 0),
  foot: new THREE.BoxGeometry(.1, .06, .22).translate(0, -.03, .05),
  blade: (() => { const s = new THREE.Shape(); s.moveTo(-.025, 0); s.lineTo(.025, 0); s.quadraticCurveTo(.06, .45, -.01, .86); s.quadraticCurveTo(.0, .45, -.025, 0); return new THREE.ExtrudeGeometry(s, { depth: .012, bevelEnabled: false }).translate(0, 0, -.006); })(),
  hilt: new THREE.BoxGeometry(.18, .035, .04),
  grip: new THREE.CylinderGeometry(.02, .02, .13, 6),
  shaft: new THREE.CylinderGeometry(.022, .022, 2.3, 6),
  tip: new THREE.ConeGeometry(.045, .28, 6),
  dhal: new THREE.SphereGeometry(.36, 16, 8, 0, TAU, 0, PI / 3.2).rotateX(PI / 2).translate(0, 0, -.3),
  boss: new THREE.SphereGeometry(.035, 6, 4),
  stick: new THREE.CylinderGeometry(.025, .032, .55, 6),
};
const steel = new THREE.MeshLambertMaterial({ color: 0xdde2ea, emissive: 0x1a1d24 });
const gold = new THREE.MeshLambertMaterial({ color: 0xd4a02a, emissive: 0x1a1000 });

// o: { cloth, pants, pagadi, sash, skin, weapon: 'talwar'|'spear', shield, torch, beard, scale }
export function makeRig(o) {
  const skin = lam(o.skin ?? 0x8a5a3c);
  const cloth = mat(o.cloth);
  const pants = lam(o.pants), pag = lam(o.pagadi), sash = lam(o.sash), dark = lam(0x161210);
  const root = grp();
  const hips = grp(0, .97, 0); root.add(hips);
  const spine = grp(0, .02, 0); hips.add(spine);
  spine.add(mesh(GEO.torso, cloth), mesh(GEO.chest, cloth));
  const skirt = mesh(GEO.skirt, cloth); hips.add(skirt);
  hips.add(mesh(GEO.sash, sash, 0, .02, 0));
  const neck = grp(0, .62, 0); spine.add(neck);
  neck.add(mesh(GEO.neck, skin, 0, .04, 0));
  const head = grp(0, .19, 0); neck.add(head);
  head.add(mesh(GEO.head, skin));
  head.add(mesh(GEO.nose, skin, 0, -.01, .15).rotateX(PI / 2));
  for (const sx of [-.055, .055]) head.add(mesh(GEO.eye, dark, sx, .03, .132));
  if (o.beard !== false) { const m = mesh(GEO.must, dark, 0, -.045, .128); m.rotation.z = PI; head.add(m); }
  if (o.beard === 'full') head.add(mesh(new THREE.SphereGeometry(.1, 8, 6, 0, TAU, PI / 2, PI / 2), dark, 0, -.06, .07));
  const turban = grp(0, .08, 0); head.add(turban);
  turban.add(mesh(GEO.pag, pag, 0, .03, 0), mesh(GEO.pagTop, pag, 0, .1, 0));
  const band = mesh(GEO.pagBand, o.band ? lam(o.band) : pag, 0, .02, 0); band.rotation.x = PI / 2; turban.add(band);
  if (o.turra) { const t = mesh(GEO.turra, lam(o.turra), .14, .14, -.02); t.rotation.z = -.5; turban.add(t); }
  const arm = side => {
    const sh = grp(side * .27, .5, 0); spine.add(sh);
    sh.add(mesh(GEO.uArm, cloth));
    const el = grp(0, -.3, 0); sh.add(el);
    el.add(mesh(GEO.fArm, o.bare ? skin : cloth));
    const hand = grp(0, -.27, 0); el.add(hand); hand.add(mesh(GEO.hand, skin));
    sh.rotation.z = side * .08;
    return { sh, el, hand };
  };
  const L = arm(-1), R = arm(1);
  const leg = side => {
    const th = grp(side * .12, -.05, 0); hips.add(th);
    th.add(mesh(GEO.thigh, pants));
    const kn = grp(0, -.45, 0); th.add(kn); kn.add(mesh(GEO.shin, pants));
    const ft = grp(0, -.44, 0); kn.add(ft); ft.add(mesh(GEO.foot, o.feet ? lam(o.feet) : dark));
    return { th, kn, ft };
  };
  const LL = leg(-1), RL = leg(1);
  // weapons
  let weapon = null, shield = null, flame = null;
  if (o.weapon === 'talwar') {
    weapon = grp(0, -.02, 0); R.hand.add(weapon);
    weapon.add(mesh(GEO.grip, gold, 0, .02, 0), mesh(GEO.hilt, gold, 0, .09, 0));
    const b = mesh(GEO.blade, steel, 0, .1, 0); weapon.add(b);
    weapon.rotation.x = PI / 2 - .2;
    weapon.userData.blade = b;
  } else if (o.weapon === 'spear') {
    weapon = grp(0, 0, 0); R.hand.add(weapon);
    weapon.add(mesh(GEO.shaft, MAT.plainWood, 0, .35, 0), mesh(GEO.tip, steel, 0, 1.6, 0));
    weapon.rotation.x = PI / 2 - .25;
  }
  if (o.shield) {
    shield = grp(0, -.02, .06); L.hand.add(shield);
    const d = mesh(GEO.dhal, lam(0x3a2414), 0, 0, 0); shield.add(d);
    for (const [x, y] of [[0, .1], [.09, -.05], [-.09, -.05], [0, 0]]) shield.add(mesh(GEO.boss, gold, x, y, .07));
    shield.rotation.y = -PI / 2;
  }
  if (o.torch) {
    const st = mesh(GEO.stick, MAT.plainWood, 0, .12, .05); st.rotation.x = -.4; L.hand.add(st);
    flame = new THREE.Sprite(MAT.flameMat); flame.scale.set(.32, .6, 1); flame.position.set(0, .5, .16); L.hand.add(flame);
    const gl = new THREE.Sprite(MAT.glowMat); gl.scale.set(1.2, 1.2, 1); gl.position.set(0, .45, .16); L.hand.add(gl); flame.userData.glow = gl;
  }
  const s = o.scale ?? 1; root.scale.setScalar(s);
  return { root, hips, spine, neck, head, L, R, LL, RL, skirt, weapon, shield, flame, cloth, pag, sash, pants, phase: Math.random() * TAU, look: 0, deadT: 0 };
}

// st: { speed, crouch, climb, air, block, attack: {kind,p}|null, hit, dead, roll, ride }
export function animateRig(r, st, dt) {
  const sp = st.speed || 0, cr = st.crouch ? 1 : 0;
  r.phase += dt * (sp > 0.1 ? (1.9 + sp * .55) : 0) * (st.climb ? .7 : 1);
  const ph = r.phase, amp = clamp(sp / 4, 0, 1), run = clamp((sp - 4.5) / 3, 0, 1);
  const t = performance.now() / 1000;
  const k = 1 - Math.exp(-18 * dt);
  const set = (obj, x, y, z) => { obj.rotation.x += (x - obj.rotation.x) * k; obj.rotation.y += (y - obj.rotation.y) * k; obj.rotation.z += (z - obj.rotation.z) * k; };
  if (st.dead) {
    r.deadT = Math.min(1, r.deadT + dt * 2.2);
    const d = r.deadT * r.deadT;
    r.hips.position.y = lerp(.97, .18, d);
    r.hips.rotation.x = lerp(0, -1.45, d);
    set(r.LL.th, -.6 * d, 0, -.15); set(r.RL.th, -.2 * d, 0, .15); set(r.LL.kn, 1.2 * d, 0, 0); set(r.RL.kn, .4 * d, 0, 0);
    set(r.L.sh, -2.6 * d, 0, -.4); set(r.R.sh, -2.4 * d, 0, .6); set(r.neck, -.3 * d, .5 * d, 0);
    return;
  }
  r.deadT = 0; r.hips.rotation.x = 0;
  // legs
  let thL = -Math.sin(ph) * .62 * amp * (1 + run * .35), thR = Math.sin(ph) * .62 * amp * (1 + run * .35);
  let knL = Math.max(0, Math.sin(ph + 1.4)) * (.9 + run * .6) * amp + .05, knR = Math.max(0, Math.sin(ph + PI + 1.4)) * (.9 + run * .6) * amp + .05;
  let hipY = .97 - Math.abs(Math.cos(ph)) * .04 * amp - cr * .34;
  let lean = run * .22 + cr * .35;
  thL -= cr * .95; thR -= cr * .95; knL += cr * 1.5; knR += cr * 1.5;
  if (st.air) { thL = -.9; thR = -.3; knL = 1.4; knR = .9; }
  if (st.ride) { thL = thR = -1.35; knL = knR = 1.5; hipY = .97; lean = .1 + clamp(sp / 10, 0, 1) * .25; }
  if (st.climb) { thL = -.9 - Math.sin(ph) * .5; thR = -.9 + Math.sin(ph) * .5; knL = 1.3 + Math.sin(ph) * .4; knR = 1.3 - Math.sin(ph) * .4; lean = .5; hipY = .85; }
  if (st.roll) { const p = st.roll; thL = thR = -1.6; knL = knR = 2.2; hipY = .55; r.hips.rotation.x = p * TAU; }
  else r.hips.rotation.x = 0;
  r.hips.position.y += (hipY - r.hips.position.y) * k;
  set(r.LL.th, thL, 0, st.ride ? -.35 : 0); set(r.RL.th, thR, 0, st.ride ? .35 : 0); set(r.LL.kn, knL, 0, 0); set(r.RL.kn, knR, 0, 0);
  set(r.LL.ft, -knL * .4, 0, 0); set(r.RL.ft, -knR * .4, 0, 0);
  // torso and head
  const breath = Math.sin(t * 2 + r.phase * .1) * .02;
  let spX = lean + breath, spY = 0, spZ = 0;
  if (st.hit) spX -= st.hit * .5;
  // arms: walk swing
  let lsx = Math.sin(ph) * .55 * amp, lsz = -.08, lex = .25 + amp * .3;
  let rsx = -Math.sin(ph) * .55 * amp, rsz = .08, rex = .3 + amp * .3;
  if (st.carry === 'spear') { rsx = -.35; rex = 1.1; }
  if (st.guard) { rsx = -.7; rex = 1.4; lsx = -.5; lex = 1.3; }
  if (st.block) { lsx = -1.35; lsz = .55; lex = 1.35; }
  if (st.climb) { lsx = -2.7 + Math.sin(ph) * .45; rsx = -2.7 - Math.sin(ph) * .45; lex = .3; rex = .3; lsz = -.1; rsz = .1; }
  if (st.torch && !st.block) { lsx = -.95; lex = 1.15; }
  if (st.bowCarry && !st.aim) { lsx = -.55 + Math.sin(ph) * .15 * amp; lsz = -.12; lex = .9; }
  if (st.slingCarry && !st.throwAim) { rsx = -.25 + Math.sin(ph) * .2 * amp; rex = .5; }
  if (st.aim) { lsx = -1.55; lsz = .05; lex = 0; rsx = -1.5; rsz = -.2; rex = 2.3; spY = .35; }
  if (st.throwAim) { rsx = -2.75; rsz = .15; rex = .35; lsx = -1.15; lex = .25; spY = -.2; }
  // lean the upper body toward where you aim (up or down)
  if ((st.aim || st.throwAim) && st.aimPitch) { const k = clamp(st.aimPitch, -1.2, 1.2); spX += k * .55; lsx += k * .55; rsx += k * .55; }
  const a = st.attack;
  if (a) {
    const p = a.p, w = .32; // windup fraction
    const u = p < w ? p / w : (p - w) / (1 - w);
    if (a.kind === 0) { // overhead chop
      if (p < w) { rsx = lerp(-.3, -2.9, u); rex = lerp(.3, 1.3, u); spX -= .15 * u; }
      else { rsx = lerp(-2.9, .5, Math.min(1, u * 1.7)); rex = lerp(1.3, .1, u); spX += .35 * Math.min(1, u * 1.7); }
    } else if (a.kind === 1) { // side slash
      rsz = p < w ? lerp(.1, 1.5, u) : lerp(1.5, -.6, Math.min(1, u * 1.6));
      rsx = -1.4; rex = .3; spY = p < w ? lerp(0, .6, u) : lerp(.6, -.7, Math.min(1, u * 1.6));
    } else if (a.kind === 2) { // thrust (also spear)
      rsx = p < w ? lerp(-.5, -1.2, u) : -1.55; rex = p < w ? lerp(.6, 1.9, u) : lerp(1.9, 0, Math.min(1, u * 2)); spY = p < w ? .4 * u : lerp(.4, -.2, u);
      spX += p < w ? 0 : .2;
    } else if (a.kind === 3) { // finisher: two-hand downward stab
      rsx = p < w ? lerp(-.5, -3.0, u) : lerp(-3.0, -.6, Math.min(1, u * 2)); rex = .4; lsx = rsx; lex = .4; lsz = .4; spX += p < w ? -.2 : .6 * Math.min(1, u * 2);
    }
  }
  set(r.spine, spX, spY, spZ);
  set(r.neck, -spX * .5 + (st.lookX || 0), (st.lookY || 0) - spY * .6, 0);
  set(r.L.sh, lsx, 0, lsz); set(r.L.el, -lex, 0, 0);
  set(r.R.sh, rsx, 0, rsz); set(r.R.el, -rex, 0, 0);
  r.skirt.scale.set(1 + run * .08, 1 - cr * .25, 1 + run * .08);
  if (r.flame) { const f = 1 + Math.sin(t * 19 + r.phase) * .12; r.flame.scale.set(.32 / f, .6 * f, 1); }
}

// tint for wind-up warnings and hits
export function tint(r, v) { r.cloth.emissive.setRGB(v, v * .12, 0); if (r.weapon && r.weapon.userData.blade) r.weapon.userData.blade.material.emissiveIntensity = 1; }

export const LOOKS = {
  player: { cloth: 0xece3cc, pants: 0xe0d6bf, pagadi: 0xff8a1e, band: 0xd4a02a, sash: 0xff8a1e, weapon: 'talwar', shield: true, turra: 0xff8a1e },
  ally: (i) => ({ cloth: [0xd9cfb6, 0xbfae8e, 0xe4dccb, 0xa88c66][i % 4], pants: 0xcfc5ad, pagadi: [0xd94a1e, 0xffffff, 0xff8a1e, 0xb2242a][i % 4], sash: [0xff8a1e, 0x7a1f1f, 0xd4a02a, 0xff8a1e][i % 4], weapon: i % 3 === 2 ? 'spear' : 'talwar', shield: i % 3 !== 2, beard: i % 2 ? 'full' : true }),
  aaba: { cloth: 0xf0ead8, pants: 0xe6dfcc, pagadi: 0xffffff, band: 0xff8a1e, sash: 0xff8a1e, weapon: 'talwar', beard: 'full', scale: .97 },
  guard: (i, kind, fac = 'adil') => {
    const F = {
      adil: { cloth: [0x2d4a2a, 0x2a4433, 0x35502c], pag: [0xe6e0cf, 0x1d3320, 0xe6e0cf], band: 0x1d3320, sash: 0x7a1f1f },
      mughal: { cloth: [0x7a2a22, 0x6a1f1f, 0x8a3a26], pag: [0xf0e8d8, 0xd4a02a, 0xf0e8d8], band: 0xd4a02a, sash: 0xd4a02a },
      siddi: { cloth: [0x1d2440, 0x20283f, 0x2a2f4a], pag: [0x111111, 0xe0d8c8, 0x111111], band: 0x8a8a8a, sash: 0x3a6a8a },
      bandit: { cloth: [0x3a3026, 0x2a2420, 0x4a3a2a], pag: [0x1a1410, 0x5a2a1a, 0x1a1410], band: 0x111111, sash: 0x5a1a1a },
    }[fac] || {};
    const off = kind === 'officer';
    return { cloth: off ? (fac === 'mughal' ? 0x3a1a4a : 0x2a3f6a) : F.cloth[i % 3], pants: 0xcfc6b0, pagadi: off ? 0xe8e0d0 : F.pag[i % 3], band: off ? 0xd4a02a : F.band, sash: off ? 0xb2242a : F.sash,
      weapon: kind === 'spear' ? 'spear' : 'talwar', shield: kind !== 'spear', beard: i % 2 ? 'full' : true, scale: off ? 1.08 : kind === 'boss' ? 1.18 : 1, skin: fac === 'siddi' ? 0x4a2e20 : undefined, turra: off ? 0xd4a02a : undefined };
  },
  baji: { cloth: 0xf2ecdc, pants: 0xe6dfcc, pagadi: 0xff8a1e, band: 0xd4a02a, sash: 0xb2242a, weapon: 'talwar', shield: true, beard: 'full', scale: 1.12, turra: 0xff8a1e },
  tanaji: { cloth: 0xe8dcc0, pants: 0xddd2b8, pagadi: 0xd94a1e, band: 0xd4a02a, sash: 0xff8a1e, weapon: 'talwar', shield: true, beard: 'full', scale: 1.1, turra: 0xd4a02a },
  villager: (i) => ({ cloth: [0xd9cfb6, 0x9a6a4a, 0xc4b08a, 0x7a5a8a][i % 4], pants: 0xd8cfb8, pagadi: [0xffffff, 0xd94a1e, 0xe8c040, 0xffffff][i % 4], sash: 0x7a1f1f, beard: i % 2 ? 'full' : true }),
};

// ---------- horse ----------
export function makeHorse(coat = 0x5a3a22) {
  const m = mat(coat), dark = lam(0x1a120c), cloth = lam(0xff8a1e), goldM = gold;
  const root = grp(), body = grp(0, 1.32, 0); root.add(body);
  const torso = mesh(new THREE.CylinderGeometry(.36, .4, 1.6, 10), m); torso.rotation.x = PI / 2; body.add(torso);
  body.add(mesh(new THREE.SphereGeometry(.38, 10, 8), m, 0, 0, .78), mesh(new THREE.SphereGeometry(.4, 10, 8), m, 0, .02, -.78));
  const neck = grp(0, .2, .85); body.add(neck);
  const nk = mesh(new THREE.CylinderGeometry(.16, .26, .9, 8), m, 0, .38, .12); nk.rotation.x = .6; neck.add(nk);
  const head = grp(0, .8, .42); neck.add(head);
  const hd = mesh(new THREE.BoxGeometry(.24, .26, .62), m, 0, 0, .18); hd.rotation.x = .5; head.add(hd);
  for (const sx of [-.08, .08]) head.add(mesh(new THREE.ConeGeometry(.05, .16, 5), m, sx, .2, -.04));
  const mane = mesh(new THREE.BoxGeometry(.06, .7, .2), dark, 0, .45, -.02); mane.rotation.x = .6; neck.add(mane);
  const tail = mesh(new THREE.ConeGeometry(.1, .9, 6), dark, 0, -.25, -1.12); tail.rotation.x = -2.5; body.add(tail);
  const saddle = mesh(new THREE.BoxGeometry(.82, .1, .8), cloth, 0, .4, -.05); body.add(saddle);
  body.add(mesh(new THREE.BoxGeometry(.86, .32, .5), cloth, 0, .18, -.05));
  const legs = [];
  for (const [x, z] of [[-.22, .68], [.22, .68], [-.22, -.68], [.22, -.68]]) {
    const th = grp(x, -.2, z); body.add(th);
    th.add(mesh(new THREE.CylinderGeometry(.11, .08, .6, 6).translate(0, -.3, 0), m));
    const kn = grp(0, -.6, 0); th.add(kn); kn.add(mesh(new THREE.CylinderGeometry(.06, .05, .55, 6).translate(0, -.27, 0), m));
    kn.add(mesh(new THREE.CylinderGeometry(.07, .08, .08, 6), dark, 0, -.56, 0));
    legs.push({ th, kn });
  }
  return { root, body, neck, head, legs, tail, phase: 0 };
}
export function animateHorse(h, speed, dt) {
  const gal = clamp(speed / 10, 0, 1), walk = clamp(speed / 3, 0, 1);
  h.phase += dt * (speed > .2 ? 4 + speed * .7 : 0);
  const p = h.phase;
  const offs = gal > .5 ? [0, .4, 2.6, 3.0] : [0, PI, PI / 2, PI * 1.5];
  h.legs.forEach((l, i) => {
    const s = Math.sin(p + offs[i]);
    l.th.rotation.x = s * (.35 + gal * .35) * walk;
    l.kn.rotation.x = Math.max(0, Math.sin(p + offs[i] + 1.2)) * (.6 + gal * .5) * walk;
  });
  h.body.position.y = 1.32 + Math.abs(Math.sin(p)) * .07 * walk * (1 + gal);
  h.body.rotation.x = Math.sin(p) * .05 * gal;
  h.neck.rotation.x = Math.sin(p + .5) * .12 * walk - gal * .15;
  h.tail.rotation.z = Math.sin(performance.now() / 400) * .15;
}

// ---------- tiger and cattle ----------
function stripeTex() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 64; const x = c.getContext('2d');
  x.fillStyle = '#d9822b'; x.fillRect(0, 0, 128, 64);
  x.fillStyle = '#1a1008';
  for (let i = 0; i < 14; i++) { const px = i * 9.3 + 3; x.beginPath(); x.moveTo(px, 0); x.quadraticCurveTo(px + 5, 20, px - 2, 34); x.lineTo(px + 2, 34); x.quadraticCurveTo(px + 9, 18, px + 4, 0); x.fill(); }
  x.fillStyle = 'rgba(245,230,200,.9)'; x.fillRect(0, 48, 128, 16);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
let STRIPES = null;
export function makeTiger() {
  STRIPES = STRIPES || stripeTex();
  const m = mat(0xffffff); m.map = STRIPES; m.emissive = new THREE.Color(0);
  const pale = mat(0xf2e6cc), dark = lam(0x120a06);
  const root = grp(), body = grp(0, .78, 0); root.add(body);
  const torso = mesh(new THREE.CylinderGeometry(.3, .33, 1.5, 12), m); torso.rotation.x = PI / 2; body.add(torso);
  body.add(mesh(new THREE.SphereGeometry(.33, 10, 8), m, 0, 0, .72), mesh(new THREE.SphereGeometry(.32, 10, 8), m, 0, 0, -.72));
  const neck = grp(0, .1, .9); body.add(neck);
  const head = grp(0, .12, .12); neck.add(head);
  head.add(mesh(new THREE.SphereGeometry(.27, 12, 10), m));
  head.add(mesh(new THREE.BoxGeometry(.24, .17, .2), pale, 0, -.07, .24));
  head.add(mesh(new THREE.SphereGeometry(.035, 6, 5), dark, 0, -.02, .35));
  for (const sx of [-.15, .15]) { head.add(mesh(new THREE.SphereGeometry(.08, 6, 5), m, sx, .21, -.05)); head.add(mesh(new THREE.SphereGeometry(.03, 6, 5), lam(0xe8c040), sx * .6, .07, .24)); }
  const tail = grp(0, .08, -1.02); body.add(tail);
  const tl = mesh(new THREE.CylinderGeometry(.05, .035, .95, 6).translate(0, -.47, 0), m); tl.rotation.x = -2.3; tail.add(tl);
  const legs = [];
  for (const [x, z] of [[-.19, .62], [.19, .62], [-.19, -.62], [.19, -.62]]) {
    const th = grp(x, -.1, z); body.add(th);
    th.add(mesh(new THREE.CylinderGeometry(.1, .08, .38, 6).translate(0, -.19, 0), m));
    const kn = grp(0, -.38, 0); th.add(kn); kn.add(mesh(new THREE.CylinderGeometry(.07, .07, .3, 6).translate(0, -.15, 0), m));
    kn.add(mesh(new THREE.SphereGeometry(.085, 6, 5), pale, 0, -.3, .03));
    legs.push({ th, kn });
  }
  root.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return { root, body, neck, head, legs, tail, phase: 0, cloth: m, weapon: null, tiger: true };
}
export function animateTiger(h, speed, dt, pounce = 0, dead = false) {
  if (dead) { h.body.rotation.z = lerp(h.body.rotation.z, PI / 2, Math.min(1, dt * 5)); h.body.position.y = lerp(h.body.position.y, .32, Math.min(1, dt * 5)); return; }
  const run = clamp(speed / 8, 0, 1), walk = clamp(speed / 2, 0, 1);
  h.phase += dt * (speed > .2 ? 3 + speed * .9 : 0);
  const p = h.phase, offs = run > .5 ? [0, .3, 2.8, 3.1] : [0, PI, PI / 2, PI * 1.5];
  h.legs.forEach((l, i) => { const s = Math.sin(p + offs[i]); l.th.rotation.x = s * (.4 + run * .4) * walk - (i < 2 ? pounce * .9 : -pounce * .6); l.kn.rotation.x = Math.max(0, Math.sin(p + offs[i] + 1.2)) * .7 * walk; });
  h.body.position.y = .78 + Math.abs(Math.sin(p)) * .06 * walk + pounce * .5;
  h.body.rotation.x = Math.sin(p) * .07 * run - pounce * .35;
  h.neck.rotation.x = -run * .1;
  h.tail.rotation.z = Math.sin(performance.now() / 300) * .3; h.tail.rotation.x = run * .5;
}
export function makeCow(i = 0) {
  const m = mat([0xeae4d8, 0x8a6a4a, 0xd8cfc0, 0x5a4636][i % 4]), dark = lam(0x2a2018), horn = lam(0xd8ccb0);
  const root = grp(), body = grp(0, 1.0, 0); root.add(body);
  const t = mesh(new THREE.BoxGeometry(.6, .62, 1.4), m); body.add(t);
  body.add(mesh(new THREE.SphereGeometry(.24, 8, 6), m, 0, .36, .45)); // hump
  const head = grp(0, .1, .82); body.add(head);
  head.add(mesh(new THREE.BoxGeometry(.3, .34, .5), m, 0, 0, .12));
  for (const sx of [-1, 1]) { const h = mesh(new THREE.ConeGeometry(.045, .38, 5), horn, sx * .14, .3, 0); h.rotation.z = -sx * .5; head.add(h); }
  const legs = [];
  for (const [x, z] of [[-.2, .55], [.2, .55], [-.2, -.55], [.2, -.55]]) { const th = grp(x, -.3, z); body.add(th); th.add(mesh(new THREE.CylinderGeometry(.07, .06, .72, 6).translate(0, -.36, 0), m)); th.add(mesh(new THREE.CylinderGeometry(.065, .065, .08, 6), dark, 0, -.7, 0)); legs.push({ th }); }
  const tail = mesh(new THREE.CylinderGeometry(.025, .02, .7, 4).translate(0, -.35, 0), m, 0, .25, -.7); body.add(tail);
  root.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return { root, body, head, legs, tail, phase: 0 };
}
export function animateCow(c, speed, dt, graze) {
  c.phase += dt * speed * 3;
  c.legs.forEach((l, i) => { l.th.rotation.x = Math.sin(c.phase + (i % 3 ? PI : 0)) * .35 * clamp(speed, 0, 1); });
  c.head.rotation.x = lerp(c.head.rotation.x, graze ? .9 : 0, Math.min(1, dt * 2));
  c.tail.rotation.z = Math.sin(performance.now() / 500 + c.phase) * .25;
}
