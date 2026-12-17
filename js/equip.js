// Equipment and the free-roam army:
//  - rope: throw a rope over a fort wall and climb it (either way)
//  - vaghnakh: silent tiger-claw takedown on an unaware or stunned enemy
//  - fire arrows: burn tents, blow up gunpowder, scare guards with fire
//  - disguise: wear a fallen enemy's clothes and walk among them
//  - army: call your mavale anywhere in the open world; more men as your rank grows
//  - riders: enemy sawar patrols and Maratha messengers ride the roads
import * as THREE from 'three';
import { G, RANKS } from './state.js';
import { H, FORTS, ROADS, OUTPOSTS, SITES, PI, TAU, clamp, lerp } from './util.js';
import { inGapF } from './world.js';
import { LOOKS, animateRig } from './chars.js';
import { kill, damagePlayer, createAlly, makeGuard, giveMount, takeMount, removeEntity, flatDist, alertGuard } from './actors.js';
import { sfx } from './audio.js';
import { toast, subtitle, addIzzat } from './hud.js';

const P = () => G.player;
const V = new THREE.Vector3();

// ---------------------------------------------------------------- fire
function fireTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 38, 2, 32, 36, 30);
  g.addColorStop(0, 'rgba(255,250,210,1)'); g.addColorStop(.25, 'rgba(255,190,70,.95)'); g.addColorStop(.6, 'rgba(230,80,20,.5)'); g.addColorStop(1, 'rgba(120,20,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
}
function smokeTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 2, 32, 32, 30); g.addColorStop(0, 'rgba(60,55,50,.55)'); g.addColorStop(1, 'rgba(60,55,50,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
}
let FIRE = null, SMOKE = null;
const fires = [];
function fireMat() { FIRE = FIRE || fireTex(); return new THREE.SpriteMaterial({ map: FIRE, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }); }
// a burning patch: flames + smoke, lasts `dur` seconds
function startFire(x, y, z, size, dur) {
  SMOKE = SMOKE || smokeTex();
  const grp = new THREE.Group(); grp.position.set(x, y, z); G.scene.add(grp);
  const flames = [], smoke = [];
  for (let i = 0; i < 6; i++) { const s = new THREE.Sprite(fireMat()); s.userData = { ox: (Math.random() - .5) * size, oz: (Math.random() - .5) * size, ph: Math.random() * 6 }; grp.add(s); flames.push(s); }
  for (let i = 0; i < 4; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: SMOKE, depthWrite: false, transparent: true })); s.userData = { t: i / 4 }; grp.add(s); smoke.push(s); }
  const f = { grp, flames, smoke, size, t: 0, dur }; fires.push(f); return f;
}
function updateFires(dt) {
  for (let i = fires.length - 1; i >= 0; i--) {
    const f = fires[i]; f.t += dt;
    const k = f.t < .5 ? f.t / .5 : f.t > f.dur - 3 ? Math.max(0, (f.dur - f.t) / 3) : 1;
    for (const s of f.flames) { const u = s.userData, fl = .75 + Math.sin(f.t * 13 + u.ph) * .2 + Math.sin(f.t * 7.3 + u.ph * 2) * .1; s.scale.setScalar(f.size * 1.1 * fl * k); s.position.set(u.ox, f.size * .55 * fl * k, u.oz); }
    for (const s of f.smoke) { const u = s.userData; u.t = (u.t + dt * .25) % 1; s.position.set(Math.sin(u.t * 9) * .4, f.size * (1 + u.t * 4), 0); s.scale.setScalar(f.size * (1 + u.t * 2.5)); s.material.opacity = (1 - u.t) * .8 * k; }
    if (f.t >= f.dur) { G.scene.remove(f.grp); fires.splice(i, 1); }
  }
}
// things that burn: tents in camps, and gunpowder barrels that explode
const flammables = [];
function powderStack(x, z) {
  const y = H(x, z), grp = new THREE.Group(); grp.position.set(x, y, z);
  const wood = new THREE.MeshLambertMaterial({ color: 0x3a2818 }), band = new THREE.MeshLambertMaterial({ color: 0x1a1a1a });
  for (const [bx, bz, by] of [[-.45, 0, 0], [.45, 0, 0], [0, .1, .8]]) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(.36, .36, .8, 10), wood); b.position.set(bx, .4 + by, bz); b.castShadow = true; grp.add(b);
    for (const yy of [.15, .65]) { const r = new THREE.Mesh(new THREE.CylinderGeometry(.37, .37, .06, 10), band); r.position.set(bx, yy + by, bz); grp.add(r); }
  }
  const mark = new THREE.Mesh(new THREE.BoxGeometry(.5, .5, .02), new THREE.MeshBasicMaterial({ color: 0xb2242a })); mark.position.set(-.45, .45, .37); grp.add(mark);
  G.scene.add(grp);
  flammables.push({ x, z, y: y + .6, r: 1.6, kind: 'powder', obj: grp });
}
function addTents() {
  // the world builder registers every tent in G.world.tents
  for (const t of G.world.tents || []) flammables.push({ x: t.x, z: t.z, y: t.y + 1, r: t.r + .6, kind: 'tent', obj: t.mesh });
}
function ignite(f) {
  if (f.burnt) return; f.burnt = true;
  if (f.kind === 'tent') {
    startFire(f.x, f.y - .4, f.z, f.r * 1.3, 28);
    if (f.obj && f.obj.material) { f.obj.material = f.obj.material.clone(); f.obj.material.color.set(0x2a1c12); }
    G.noises.push({ x: f.x, z: f.z, r: 20, by: null, distract: true });
    toast('The tent is on fire! Guards run to look', 'good'); addIzzat(30, 'Camp set on fire');
  } else if (f.kind === 'powder') {
    explode(f.x, f.y, f.z); f.obj.visible = false;
  }
}
function explode(x, y, z) {
  sfx.cannon(); G.cam.shake = .5;
  const fl = startFire(x, y, z, 5, 2.2);
  startFire(x, y - .4, z, 1.8, 18);
  void fl;
  let n = 0;
  for (const g of G.guards) { if (g.dead || !g.active) continue; const d = Math.hypot(g.pos.x - x, g.pos.z - z); if (d < 6) { kill(g, 'boom'); n++; } else if (d < 30) alertGuard(g, P()); }
  for (const a of G.allies) if (!a.dead && Math.hypot(a.pos.x - x, a.pos.z - z) < 5) { a.hp -= 60; if (a.hp <= 0) kill(a, 'boom'); }
  const pd = Math.hypot(P().pos.x - x, P().pos.z - z);
  if (pd < 6) damagePlayer({ pos: new THREE.Vector3(x, y, z), rig: null }, Math.round(45 * (1 - pd / 7)));
  for (const f of flammables) if (!f.burnt && Math.hypot(f.x - x, f.z - z) < 9) setTimeout(() => ignite(f), 300 + Math.random() * 600);
  G.noises.push({ x, z, r: 45, by: P() });
  if (n) addIzzat(40 * n, `Gunpowder blast: ${n} enemies`);
}
function setupFireHooks() {
  // a flame rides on each fire arrow
  G.hooks.fireArrow = m => { const s = new THREE.Sprite(fireMat()); s.scale.setScalar(.5); s.position.z = .45; m.add(s); };
  G.hooks.fireLand = (x, y, z, hit) => {
    let lit = false;
    for (const f of flammables) if (!f.burnt && Math.hypot(f.x - x, f.z - z) < f.r + .9 && Math.abs(y - f.y) < 3.5) { ignite(f); lit = true; }
    if (hit && !hit.dead && !hit.isTarget) { hit.hp -= 1; hit.hitT = .3; if (hit.hp <= 0) kill(hit, 'fight'); }
    if (!lit && !hit) { startFire(x, H(x, z) + .05, z, .7, 8); G.noises.push({ x, z, r: 12, by: null, distract: true }); }
  };
}

// ---------------------------------------------------------------- rope
let rope = null; const ropes = [];
const ropeMat = new THREE.MeshLambertMaterial({ color: 0xc9b48a });
function wallTop(f, a) { const x = f.x + Math.sin(a) * f.rw, z = f.z + Math.cos(a) * f.rw; return { x, z, y: H(x, z) + (f.flat ? 4.2 : 5.2) }; }
function ropeSpot(p) {
  if (p.riding || p.air || p.dead) return null;
  for (const f of FORTS) {
    const dx = p.pos.x - f.x, dz = p.pos.z - f.z, r = Math.hypot(dx, dz), gap = Math.abs(r - f.rw);
    if (gap < .5 || gap > 2.6) continue;
    const a = Math.atan2(dx, dz); if (inGapF(f, a)) continue;
    const out = r > f.rw, rx = dx / r, rz = dz / r;
    // facing the wall, by body or by camera
    const face = y => out ? -(Math.sin(y) * rx + Math.cos(y) * rz) : Math.sin(y) * rx + Math.cos(y) * rz;
    if (Math.max(face(p.yaw), face(G.cam.yaw)) < .35) continue;
    return { f, a, out };
  }
  return null;
}
function startRope(s) {
  const p = P(), top = wallTop(s.f, s.a), sgn = s.out ? 1 : -1;
  const from = { x: s.f.x + Math.sin(s.a) * (s.f.rw + sgn * .9), z: s.f.z + Math.cos(s.a) * (s.f.rw + sgn * .9) };
  const to = { x: s.f.x + Math.sin(s.a) * (s.f.rw - sgn * 1.7), z: s.f.z + Math.cos(s.a) * (s.f.rw - sgn * 1.7) };
  from.y = H(from.x, from.z); to.y = H(to.x, to.z);
  // the rope hangs from a hook on the wall top
  const len = Math.max(.5, top.y - from.y), m = new THREE.Mesh(new THREE.CylinderGeometry(.025, .025, len, 4), ropeMat);
  m.position.set(lerp(top.x, from.x, .45), from.y + len / 2, lerp(top.z, from.z, .45)); m.visible = false; G.scene.add(m);
  const hook = new THREE.Mesh(new THREE.TorusGeometry(.12, .025, 4, 8, PI), new THREE.MeshLambertMaterial({ color: 0x6a6a6a })); hook.position.set(top.x, top.y + .05, top.z); hook.rotation.y = s.a; hook.visible = false; G.scene.add(hook);
  rope = { s, top, from, to, t: 0, m, hook, yaw: Math.atan2(top.x - from.x, top.z - from.z) };
  p.rope = true; p.pos.set(from.x, from.y, from.z); p.yaw = rope.yaw; p.crouch = false;
  G.noises.push({ x: from.x, z: from.z, r: 9, by: p, soft: true });
  sfx.ui();
}
// while on the rope the player is moved here instead of walking
function ropePlayer(p, dt) {
  if (!rope) { p.rope = false; return false; }
  const R = rope; R.t += dt; const t = R.t;
  let pose = { climb: true, speed: 2 };
  if (t < .7) { pose = { throwAim: true }; if (t > .45) { R.m.visible = true; R.hook.visible = true; } }
  else if (t < 3.6) { const k = (t - .7) / 2.9; p.pos.set(lerp(R.from.x, R.top.x, .55 * k), lerp(R.from.y, R.top.y - 1.3, k), lerp(R.from.z, R.top.z, .55 * k)); }
  else if (t < 4.2) { const k = (t - 3.6) / .6; p.pos.set(lerp(R.top.x * .55 + R.from.x * .45, R.top.x, k), R.top.y - 1.3 + Math.sin(k * PI) * 1.4 + k * .3, lerp(R.top.z * .55 + R.from.z * .45, R.top.z, k)); pose = { climb: true, speed: 1 }; }
  else if (t < 4.7) { const k = (t - 4.2) / .5; p.pos.set(lerp(R.top.x, R.to.x, k), lerp(R.top.y - 1, R.to.y, k * k), lerp(R.top.z, R.to.z, k)); pose = { air: true }; }
  else {
    p.pos.set(R.to.x, R.to.y, R.to.z); p.rope = false; rope = null; p.air = false; p.vy = 0;
    ropes.push({ m: R.m, hook: R.hook, t: 90 });
    // your men climb after you
    const men = G.allies.filter(a => !a.dead && (a.squad || a.army) && flatDist(a.pos, R.from) < 30);
    men.forEach((a, i) => setTimeout(() => { if (a.dead) return; const ang = R.s.a + (i % 2 ? .04 : -.04) * (1 + i); const rr = R.s.f.rw - (R.s.out ? 2.5 : -2.5); a.pos.set(R.s.f.x + Math.sin(ang) * rr, 0, R.s.f.z + Math.cos(ang) * rr); a.pos.y = H(a.pos.x, a.pos.z); }, 900 + i * 500));
    if (men.length) toast('Your men climb up after you', 'good');
    return false;
  }
  p.yaw = R.yaw;
  // a guard who sees you on the rope cuts it
  if (t > .7 && t < 3.6 && G.guards.some(g => !g.dead && g.active && !g.beast && g.state === 'chase' && flatDist(g.pos, R.top) < 26)) {
    toast('They cut your rope!', 'bad'); sfx.hurt();
    G.scene.remove(R.m); G.scene.remove(R.hook); rope = null; p.rope = false;
    p.pos.set(R.from.x, R.from.y, R.from.z); p.air = false;
    damagePlayer({ pos: p.pos.clone().add(new THREE.Vector3(Math.sin(p.yaw), 0, Math.cos(p.yaw))), rig: null }, 22);
    return false;
  }
  const r = p.rig;
  animateRig(r, pose, dt);
  r.root.position.copy(p.pos); r.root.rotation.y = p.yaw;
  return true;
}

// ---------------------------------------------------------------- vaghnakh
const clawsUnlocked = () => G.progress.done >= 2;
function clawTarget() {
  const p = P(); if (p.riding || p.rope || p.dead) return null;
  let best = null, bd = 1.9;
  for (const g of G.guards) {
    if (g.dead || !g.active || g.beast || g.isTarget) continue;
    const d = flatDist(g.pos, p.pos); if (d > bd) continue;
    const unaware = g.state !== 'chase' && g.detect < .75;
    if (g.type === 'boss' ? g.stun > 0 : (unaware || g.stun > 0)) { bd = d; best = g; }
  }
  return best;
}
function clawKill(g) {
  const p = P();
  p.yaw = Math.atan2(g.pos.x - p.pos.x, g.pos.z - p.pos.z);
  p.atk = { kind: 3, t: 0, dur: .45, hit: true };
  kill(g, 'silent'); sfx.kill(); G.cam.shake = .12;
  G.stats.claws = (G.stats.claws || 0) + 1;
  if (G.stats.claws === 1) subtitle('', 'The vaghnakh: silent, like the tiger it is named after.', 3);
}

// ---------------------------------------------------------------- disguise
let origColors = null;
function wearDisguise(g) {
  const p = P(), r = p.rig, fac = g.fac || 'adil';
  const look = LOOKS.guard(g.gid || 1, 'sword', fac);
  if (!origColors) origColors = { cloth: r.cloth.color.getHex(), pag: r.pag.color.getHex(), sash: r.sash.color.getHex() };
  r.cloth.color.setHex(look.cloth); r.pag.color.setHex(look.pagadi); r.sash.color.setHex(look.sash);
  p.disguise = { fac }; g.stripped = true;
  toast(`Disguised as ${fac === 'mughal' ? 'a Mughal' : fac === 'siddi' ? 'a Siddi' : 'an Adil Shahi'} soldier. Walk, don't run, and keep your distance`, 'good');
  sfx.ui();
}
export function removeDisguise(why) {
  const p = P(); if (!p || !p.disguise) return;
  const r = p.rig; if (origColors) { r.cloth.color.setHex(origColors.cloth); r.pag.color.setHex(origColors.pag); r.sash.color.setHex(origColors.sash); }
  p.disguise = null;
  if (why) toast(why, why.startsWith('They') ? 'bad' : '');
}

// ---------------------------------------------------------------- army
const ARMY_NAMES = ['Sakharam', 'Yesaji', 'Kanhoji', 'Bapuji', 'Tukoji', 'Ranoji', 'Bhimaji', 'Santaji', 'Godaji', 'Mankoji', 'Suryaji', 'Hiroji', 'Dattaji', 'Malhari'];
export function armySize() {
  const rank = G.progress.done;
  if (rank < 1) return 0;
  return clamp(1 + rank + Math.floor(G.izzat / 1500), 2, 12);
}
const army = () => G.allies.filter(a => a.army);
function slotFor(i) { const row = Math.floor(i / 3), col = i % 3; return [(col - 1) * 2.3 + (row % 2 ? 1.1 : 0), -2.2 - row * 2.2]; }
function callArmy() {
  const n = armySize();
  if (!n) { toast('You have no men yet. Win your first mission to lead a squad'); return; }
  if (G.mission) { toast('During a mission you fight with the men Raje gave you'); return; }
  const p = P(), have = army().filter(a => !a.dead && !a.leaving).length, add = n - have;
  if (add <= 0) return;
  // they come running (or riding) from behind you
  const back = p.yaw + PI;
  for (let i = 0; i < add; i++) {
    const idx = have + i, ang = back + (i - add / 2) * .12, d = 28 + Math.random() * 6;
    let x = p.pos.x + Math.sin(ang) * d, z = p.pos.z + Math.cos(ang) * d;
    if (H(x, z) < -1.4) { x = p.pos.x - Math.sin(ang) * 3; z = p.pos.z - Math.cos(ang) * 3; }
    const a = createAlly(ARMY_NAMES[idx % ARMY_NAMES.length], idx + 1, x, z, { slot: slotFor(idx), yaw: p.yaw, extra: true, hp: 90 + G.progress.done * 10 });
    a.squad = true; a.army = true;
    if (p.riding) giveMount(a, 1);
  }
  G.squadMode = 'follow';
  sfx.horn();
  toast(`${n} mavale answer your call! G: follow / hold · hold G: send them home`, 'good');
}
function dismissArmy(instant) {
  const list = army(); if (!list.length) return;
  if (instant) { for (const a of list) { removeEntity(a); G.allies.splice(G.allies.indexOf(a), 1); } return; }
  for (const a of list) { a.leaving = 4 + Math.random(); a.squad = false; a.mode = 'leave'; }
  toast('Your men return to their villages. Jai Bhavani!', 'good');
}
export function dismissArmyNow() { dismissArmy(true); }
let gHeld = 0, gUsed = false;
function updateArmy(dt) {
  const p = P();
  // G: call / switch follow-hold; hold G: dismiss
  if (!G.mission) {
    if (G.keys.KeyG) { gHeld += dt; if (gHeld > .8 && !gUsed) { gUsed = true; dismissArmy(false); } }
    else { if (gHeld > 0 && !gUsed) { if (!army().some(a => !a.dead && !a.leaving)) callArmy(); else { G.squadMode = G.squadMode === 'follow' ? 'hold' : 'follow'; toast(G.squadMode === 'hold' ? 'Army: hold here and stay low' : 'Army: follow me', 'good'); sfx.ui(); } } gHeld = 0; gUsed = false; }
  }
  for (let i = G.allies.length - 1; i >= 0; i--) {
    const a = G.allies[i]; if (!a.army) continue;
    if (a.leaving !== undefined) {
      a.leaving -= dt;
      if (a.leaving <= 0) { removeEntity(a); G.allies.splice(i, 1); }
      continue;
    }
    if (a.dead) { a.deadT = (a.deadT || 0) + dt; if (a.deadT > 40) { removeEntity(a); G.allies.splice(i, 1); } continue; }
    // ride when you ride, walk when you walk
    if (p.riding && !(a.mount && a.mount.on)) { a.dismountT = 0; if (flatDist(a.pos, p.pos) < 60) giveMount(a, 1); }
    else if (!p.riding && a.mount && a.mount.on) { a.dismountT = (a.dismountT || 0) + dt; if (a.dismountT > 1.2) { takeMount(a); a.dismountT = 0; } }
  }
}

// ---------------------------------------------------------------- road riders
const riders = [];
let riderT = 8;
function roadPath(k) { const r = ROADS[k % ROADS.length]; return r.map(([x, z]) => [x, z]); }
function spawnRider(enemy) {
  const p = P();
  // pick a road point 70-140 m away that is not in front of the camera
  const cands = [];
  ROADS.forEach((r, ri) => r.forEach(([x, z], pi) => { const d = Math.hypot(x - p.pos.x, z - p.pos.z); if (d > 70 && d < 160) cands.push([ri, pi, x, z]); }));
  if (!cands.length) return;
  const [ri, pi, x, z] = cands[Math.floor(Math.random() * cands.length)];
  const path = roadPath(ri), dir = pi === 0 ? 1 : pi === path.length - 1 ? -1 : (Math.random() < .5 ? 1 : -1);
  const wps = []; for (let i = pi; i >= 0 && i < path.length; i += dir) wps.push(path[i]);
  if (wps.length < 2) wps.push(path[pi - dir] || path[0]);
  if (enemy) {
    const fac = Math.random() < .5 ? 'adil' : 'mughal', n = Math.random() < .5 ? 2 : 3, list = [];
    for (let i = 0; i < n; i++) {
      const g = makeGuard({ id: 1700 + riders.length * 4 + i, type: i ? 'spear' : 'sword', fac, wps: wps.map(([wx, wz]) => [wx + (i - 1) * 2, wz + i * 3]), tag: 'sawar', noBell: true }, i);
      giveMount(g, 2.6); list.push(g);
    }
    riders.push({ enemy: true, list });
  } else {
    const a = createAlly(['Harkara Mahadji', 'Messenger Kondaji', 'Rider Bahiroji'][riders.length % 3], 4, x, z, { mode: 'travel', extra: true, hp: 120 });
    a.travel = { pts: wps, i: 1, sp: 8 }; giveMount(a, 1);
    riders.push({ enemy: false, list: [a] });
  }
}
function updateRiders(dt) {
  const p = P();
  for (let i = riders.length - 1; i >= 0; i--) {
    const R = riders[i];
    const alive = R.list.filter(e => !e.dead);
    const far = alive.every(e => flatDist(e.pos, p.pos) > 220);
    const done = R.enemy ? alive.length === 0 : alive.length === 0;
    if (far || done || G.mission) {
      for (const e of R.list) { removeEntity(e); const arr = R.enemy ? G.guards : G.allies, k = arr.indexOf(e); if (k >= 0) arr.splice(k, 1); }
      riders.splice(i, 1);
      if (R.enemy && !far && alive.length === 0) addIzzat(80, 'Enemy riders defeated');
    }
  }
  if (G.mission || G.progress.done < 1) return;
  riderT -= dt;
  if (riderT <= 0) {
    riderT = 35 + Math.random() * 30;
    const e = riders.filter(r => r.enemy).length, f = riders.length - e;
    if (e < 2 && Math.random() < .55) spawnRider(true); else if (f < 2) spawnRider(false);
  }
}

// ---------------------------------------------------------------- init + update
let ready = false;
export function debugSpawnRider(enemy) { spawnRider(enemy); return riders.length; }
export function initEquip() {
  if (ready) return; ready = true;
  addTents();
  for (const o of OUTPOSTS) powderStack(o.x + 4.5, o.z + 3.5);
  powderStack(416 - 3, -82 + 7); powderStack(416 + 7, -82 - 2); // Afzal Khan's camp
  powderStack(SITES.salher.x + 14, SITES.salher.z - 10);
  setupFireHooks();
  G.hooks.playerOverride = (p, dt) => p.rope ? ropePlayer(p, dt) : false;
}
// called by the mission system every frame of play, with its prompt helpers
export function updateEquip(dt, ui) {
  const p = P();
  updateFires(dt);
  for (let i = ropes.length - 1; i >= 0; i--) { const r = ropes[i]; r.t -= dt; if (r.t <= 0) { G.scene.remove(r.m); G.scene.remove(r.hook); ropes.splice(i, 1); } }
  updateArmy(dt);
  updateRiders(dt);
  if (p.dead || G.mode !== 'play') return;
  // fire arrows come from the Jawali loot onwards
  if (G.progress.done >= 3 && p.fireArrows === undefined) p.fireArrows = 6;
  // disguise is lost when someone sees through it
  if (p.disguise && G.guards.some(g => !g.dead && g.active && g.state === 'chase' && g.target === p)) removeDisguise('They saw through your disguise!');
  if (rope || p.rope) return;
  if (ui.hasPrompt()) return;
  // vaghnakh takedown
  if (clawsUnlocked()) { const g = clawTarget(); if (g) { ui.prompt('E · Vaghnakh takedown (silent)'); if (G.pressed.KeyE) clawKill(g); return; } }
  // take a fallen enemy's clothes
  if (!p.disguise && !p.riding) {
    const body = G.guards.find(g => g.dead && !g.beast && !g.stripped && g.kind === 'guard' && !g.mount && flatDist(g.pos, p.pos) < 1.8);
    if (body && !G.guards.some(g => !g.dead && g.state === 'chase')) { if (ui.holdUse('disguise', body.pos.x, body.pos.z, 1.8, 1.6, ['Wear his clothes (disguise)', 'Changing clothes…'], 0)) wearDisguise(body); return; }
  }
  // rope over the fort wall
  const s = ropeSpot(p);
  if (s) { ui.prompt(s.out ? 'E · Throw rope and climb the wall' : 'E · Climb down the wall by rope'); if (G.pressed.KeyE) startRope(s); }
}
