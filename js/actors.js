import * as THREE from 'three';
import { G } from './state.js';
import { PI, TAU, clamp, lerp, wrap, lerpAngle, H, grad, FORTS } from './util.js';
import { collide, los, lightAt, inGapF, gapHalf } from './world.js';
import { makeRig, animateRig, tint, LOOKS, makeHorse, animateHorse, makeTiger, animateTiger } from './chars.js';
import { sfx } from './audio.js';
import { toast, addIzzat, flash } from './hud.js';

const V1 = new THREE.Vector3(), V2 = new THREE.Vector3();
let nextId = 1;
const fwd = e => V1.set(Math.sin(e.yaw), 0, Math.cos(e.yaw));
export const flatDist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const ACTIVE_R = 150;

function base(kind, look, x, z, extra) {
  const rig = makeRig(look); G.scene.add(rig.root);
  const e = Object.assign({ kind, rig, pos: new THREE.Vector3(x, H(x, z), z), yaw: 0, hp: 100, maxHp: 100, dead: false, crouch: false, speed: 0, atk: null, atkCD: 0, block: false, stun: 0, hitT: 0, id: nextId++, running: false, active: true }, extra);
  rig.root.position.copy(e.pos);
  return e;
}
export function removeEntity(e) { G.scene.remove(e.rig.root); if (e.mount) { G.scene.remove(e.mount.rig.root); e.mount = null; } }

// ===================== PLAYER =====================
export function createPlayer(x, z, yaw) {
  if (G.player) removeEntity(G.player);
  G.player = base('player', LOOKS.player, x, z, { team: 0, st: 100, vy: 0, air: false, climbing: false, roll: null, combo: -1, comboT: 0, stones: 6, blockT: 0, wasBlock: false, slingCD: 0, stepT: 0, hurtT: 0, yaw, name: 'Raghoji', riding: false, weapon: 'sword', arrows: 12, aiming: false, bowCD: 0, aimInfo: null });
  addBow(G.player);
  return G.player;
}

// ===================== BOW =====================
const bowMat = new THREE.MeshLambertMaterial({ color: 0xa8743a, emissive: 0x1a0c00 }), stringMat = new THREE.MeshBasicMaterial({ color: 0xd8d0c0 });
function addBow(p) {
  const g = new THREE.Group();
  const arcG = new THREE.TorusGeometry(.5, .032, 6, 20, PI * .86).rotateZ(PI + PI * .07).rotateY(-PI / 2).translate(0, .5, 0);
  g.add(new THREE.Mesh(arcG, bowMat));
  const str = new THREE.Mesh(new THREE.CylinderGeometry(.005, .005, .96, 3).rotateX(PI / 2), stringMat); str.position.set(0, .62, 0); g.add(str);
  // an arrow sits on the bow while you aim
  const nock = new THREE.Group();
  nock.add(new THREE.Mesh(new THREE.CylinderGeometry(.008, .008, .78, 4).rotateX(PI / 2), new THREE.MeshLambertMaterial({ color: 0xd8c8a0 })));
  const tip = new THREE.Mesh(new THREE.ConeGeometry(.02, .07, 4).rotateX(PI / 2), new THREE.MeshLambertMaterial({ color: 0x8a8a8a })); tip.position.z = .42; nock.add(tip);
  nock.position.set(0, .5, -.05); nock.visible = false; g.add(nock); p.nock = nock;
  g.rotation.x = .2; g.visible = false; p.rig.L.hand.add(g); p.bow = g;
  // the sword goes into a scabbard on the hip and the shield onto the back when you use the bow or sling
  const sheath = new THREE.Group(), gold = new THREE.MeshLambertMaterial({ color: 0xd4a02a });
  const sc = new THREE.Mesh(new THREE.CylinderGeometry(.03, .022, .78, 6), new THREE.MeshLambertMaterial({ color: 0x3a2414 })); sc.position.y = -.39; sheath.add(sc);
  const hilt = new THREE.Mesh(new THREE.CylinderGeometry(.025, .025, .16, 6), gold); hilt.position.y = .08; sheath.add(hilt);
  const guard = new THREE.Mesh(new THREE.BoxGeometry(.14, .025, .04), gold); sheath.add(guard);
  sheath.position.set(-.2, .05, .02); sheath.rotation.set(.5, 0, .25); sheath.visible = false; p.rig.hips.add(sheath); p.sheath = sheath;
  const backShield = p.rig.shield.clone(); backShield.position.set(0, .32, -.2); backShield.rotation.set(0, PI, 0); backShield.visible = false; p.rig.spine.add(backShield); p.backShield = backShield;
  // the sling: a rope with a leather pouch and a stone in it
  const sling = new THREE.Group(), rope = new THREE.MeshLambertMaterial({ color: 0xc9b48a });
  const r1 = new THREE.Mesh(new THREE.CylinderGeometry(.007, .007, .42, 3), rope); r1.position.set(-.035, -.21, 0); r1.rotation.z = .08; sling.add(r1);
  const r2 = r1.clone(); r2.position.x = .035; r2.rotation.z = -.08; sling.add(r2);
  const pouch = new THREE.Mesh(new THREE.SphereGeometry(.055, 8, 6, 0, TAU, 0, PI * .6), new THREE.MeshLambertMaterial({ color: 0x5a3a22, side: THREE.DoubleSide })); pouch.position.y = -.44; pouch.rotation.x = PI; sling.add(pouch);
  const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(.04), new THREE.MeshLambertMaterial({ color: 0x8a8478 })); stone.position.y = -.43; sling.add(stone); p.slingStone = stone;
  sling.visible = false; p.rig.R.hand.add(sling); p.sling = sling;
  const quiver = new THREE.Group();
  const q = new THREE.Mesh(new THREE.CylinderGeometry(.07, .06, .6, 8), bowMat); quiver.add(q);
  for (let i = 0; i < 5; i++) { const s = new THREE.Mesh(new THREE.CylinderGeometry(.008, .008, .3, 3), new THREE.MeshLambertMaterial({ color: 0xd8c8a0 })); s.position.set((i % 3 - 1) * .03, .38, (i % 2 - .5) * .03); quiver.add(s); }
  quiver.position.set(.13, .38, -.24); quiver.rotation.set(-.25, 0, -.35); p.rig.spine.add(quiver);
}
export const WEAPONS = ['sword', 'bow', 'sling'];
// what the player holds is always visible on the body
function showWeapon(p, dt) {
  const w = p.weapon, sword = w === 'sword';
  p.rig.weapon.visible = p.rig.shield.visible = sword;
  p.sheath.visible = p.backShield.visible = !sword;
  p.bow.visible = w === 'bow';
  p.nock.visible = w === 'bow' && p.aiming && p.arrows > 0 && p.bowCD <= .15;
  p.sling.visible = w === 'sling';
  if (p.sling.visible) {
    // whirl the sling around the hand while aiming, let it hang otherwise
    if (p.aiming) { p.sling.rotation.y += dt * 16; p.sling.rotation.x = PI * .55; }
    else { p.sling.rotation.y = 0; p.sling.rotation.x = lerp(p.sling.rotation.x, 0, Math.min(1, dt * 8)); }
    p.slingStone.visible = p.stones > 0 && p.slingCD <= 0;
  }
}
export function setWeapon(w) {
  const p = G.player; if (!p || p.dead) return;
  if (w === 'fire') { if (p.fireArrows === undefined) { toast('You have no fire arrows yet'); return; } if (p.weapon === 'bow' && p.fireArrow) return; p.weapon = 'bow'; p.fireArrow = true; }
  else { if (p.weapon === w && !p.fireArrow) return; p.weapon = w; p.fireArrow = false; }
  announceWeapon();
}
function announceWeapon() {
  const p = G.player;
  toast(p.weapon === 'bow' && p.fireArrow ? `Fire arrows · ${p.fireArrows}. Shoot tents to burn them, red barrels to blow them up` : p.weapon === 'bow' ? `Bow · ${p.arrows} arrows. ${G.touchMode ? 'Hold Aim+Shoot, slide to aim, lift to fire' : 'Hold right-click to aim, click to shoot'}` : p.weapon === 'sling' ? `Sling · ${p.stones} stones. Aim to throw a distraction` : 'Sword', 'good');
  sfx.ui();
}
function cycleWeapon() {
  // sword → bow → fire arrows (once you have them) → sling
  const p = G.player;
  if (p.weapon === 'bow' && !p.fireArrow && p.fireArrows !== undefined) { p.fireArrow = true; announceWeapon(); return; }
  p.fireArrow = false; p.weapon = WEAPONS[(WEAPONS.indexOf(p.weapon) + 1) % 3];
  announceWeapon();
}
// what the centre of the screen points at
const RD = new THREE.Vector3(), RO = new THREE.Vector3(), RQ = new THREE.Vector3();
// things you can shoot: enemies, plus archery targets
const aimables = () => { const out = []; for (const g of G.guards) if (!g.dead && g.active) out.push(g); for (const t of G.targets || []) if (!t.dead) out.push(t); return out; };
const hOf = g => g.beast ? 1.2 : g.isTarget ? 1.7 : 2.05;
export function aimRay(maxD) {
  const cam = G.camera; cam.getWorldDirection(RD); RO.copy(cam.position);
  const skip = cam.position.distanceTo(G.player.pos) + .5;
  // how far the shot can travel before ground, walls, trees or bushes stop it
  let free = maxD, blocked = false, lastS = skip;
  for (let s = skip; s < maxD; s += s < 40 ? .4 : .8) {
    RQ.copy(RO).addScaledVector(RD, s);
    if (RQ.y < H(RQ.x, RQ.z)) { free = s; break; }
    if (s - lastS > 2.5) {
      const ax = RO.x + RD.x * lastS, ay = RO.y + RD.y * lastS, az = RO.z + RD.z * lastS;
      if (!los(ax, ay, az, RQ.x, RQ.y, RQ.z)) { free = s; blocked = true; break; }
      lastS = s;
    }
  }
  // the enemy closest to the crosshair (with a little help, like most action games)
  let best = null, bs = 1e9;
  for (const g of aimables()) {
    const h = hOf(g), cx = g.pos.x - RO.x, cz = g.pos.z - RO.z;
    const along = cx * RD.x + (g.pos.y + h * .6 - RO.y) * RD.y + cz * RD.z;
    if (along < skip || along > free + 1.5 || along > maxD) continue;
    const ry = RO.y + RD.y * along, rx = RO.x + RD.x * along, rz = RO.z + RD.z * along;
    const lat = Math.hypot(rx - g.pos.x, rz - g.pos.z);
    const below = g.pos.y + .1 - ry, above = ry - (g.pos.y + h);
    const vert = Math.max(0, below, above);
    const miss = Math.hypot(Math.max(0, lat - .45), vert);
    const allow = Math.max(.6, along * .04);
    if (miss > allow) continue;
    const score = miss / allow + along * .001;
    if (score < bs) { bs = score; best = { g, along, direct: miss === 0, head: miss === 0 && !g.isTarget && ry > g.pos.y + (g.beast ? .8 : 1.55), ry: clamp(ry, g.pos.y + .3, g.pos.y + h - .1) }; }
  }
  if (best) {
    const sx = RO.x + RD.x * skip, sy = RO.y + RD.y * skip, sz = RO.z + RD.z * skip;
    const aimY = best.direct ? best.ry : best.g.pos.y + hOf(best.g) * .62;
    if (los(sx, sy, sz, best.g.pos.x, aimY, best.g.pos.z) || best.along < 4)
      return { point: new THREE.Vector3(best.g.pos.x, aimY, best.g.pos.z), guard: best.g.isTarget ? null : best.g, target: best.g.isTarget ? best.g : null, head: best.head, d: best.along, assist: !best.direct };
  }
  return { point: RO.clone().addScaledVector(RD, free), guard: null, d: free, blocked };
}
const arrowGeo = (() => { const g = new THREE.CylinderGeometry(.012, .012, .85, 4).rotateX(PI / 2); return g; })();
const tipGeo = new THREE.ConeGeometry(.03, .1, 4).rotateX(PI / 2).translate(0, 0, .47), fletchGeo = new THREE.BoxGeometry(.06, .005, .12).translate(0, 0, -.38);
const arrowMat = new THREE.MeshLambertMaterial({ color: 0xc8b48a }), tipMat = new THREE.MeshLambertMaterial({ color: 0x9aa0a8 }), fletchMat = new THREE.MeshLambertMaterial({ color: 0xff8a1e });
G.arrows = [];
function shootArrow() {
  const p = G.player;
  if (p.fireArrow && (p.fireArrows || 0) <= 0) { p.fireArrow = false; toast('No fire arrows left', 'bad'); }
  if (!p.fireArrow && p.arrows <= 0) { toast('No arrows left. Find a bundle or rest at home'); return; }
  if (p.bowCD > 0 || p.roll) return;
  p.bowCD = .7; if (p.fireArrow) p.fireArrows--; else p.arrows--; G.stats.arrows = (G.stats.arrows || 0) + 1;
  const info = aimRay(140), aim = info.point;
  const cam = G.camera, cd = new THREE.Vector3(); cam.getWorldDirection(cd);
  const start = cam.position.clone().addScaledVector(cd, cam.position.distanceTo(p.pos) + .3);
  if (start.y < H(start.x, start.z) + .8) start.y = H(start.x, start.z) + .8;
  const f = new THREE.Vector3(aim.x - start.x, 0, aim.z - start.z).normalize();
  const dist = start.distanceTo(aim), T = Math.max(.05, dist / 70), g = 3;
  const vel = new THREE.Vector3((aim.x - start.x) / T, (aim.y - start.y) / T + .5 * g * T, (aim.z - start.z) / T);
  const m = new THREE.Group(); m.add(new THREE.Mesh(arrowGeo, arrowMat), new THREE.Mesh(tipGeo, tipMat), new THREE.Mesh(fletchGeo, fletchMat));
  m.position.copy(start); G.scene.add(m);
  const ar = { m, vel, t: 0, stuck: 0 };
  if (p.fireArrow) { ar.fire = true; ar.noPick = true; G.hooks.fireArrow?.(m); }
  G.arrows.push(ar);
  if (!p.riding) p.yaw = Math.atan2(f.x, f.z);
  sfx.bow();
}
const AP = new THREE.Vector3();
let picked = 0, pickT = 0;
const ARROW_STAY = 180;
function updateArrows(dt) {
  const p = G.player;
  if (pickT > 0) { pickT -= dt; if (pickT <= 0 && picked) { toast(`Picked up ${picked} arrow${picked > 1 ? 's' : ''} · ${p.arrows} in quiver`, 'good'); sfx.ui(); picked = 0; } }
  // keep the world tidy: at most 60 arrows lying around
  let n = 0; for (const a of G.arrows) if (a.stuck) n++;
  if (n > 60) { const old = G.arrows.findIndex(a => a.stuck); if (old >= 0) { const a = G.arrows[old]; a.m.parent && a.m.parent.remove(a.m); G.arrows.splice(old, 1); } }
  for (let i = G.arrows.length - 1; i >= 0; i--) {
    const a = G.arrows[i];
    if (a.stuck) {
      a.stuck -= dt;
      // arrows stay where they land for a few minutes: walk over one to take it back
      const host = a.on, canTake = !a.noPick && (!host || host.dead);
      if (canTake && p && !p.dead) {
        a.m.getWorldPosition(AP);
        if (Math.abs(AP.x - p.pos.x) < 1.6 && Math.abs(AP.z - p.pos.z) < 1.6 && Math.abs(AP.y - p.pos.y - .6) < 2.2) {
          if (p.arrows < 40) { p.arrows++; picked++; pickT = .6; a.stuck = 0; }
        }
      }
      if (a.stuck <= 0) { a.m.parent && a.m.parent.remove(a.m); G.arrows.splice(i, 1); }
      continue;
    }
    a.t += dt;
    const px = a.m.position.x, py = a.m.position.y, pz = a.m.position.z;
    a.vel.y -= 3 * dt; a.m.position.addScaledVector(a.vel, dt);
    const q = a.m.position;
    AP.copy(q).add(a.vel); a.m.lookAt(AP);
    // did it hit someone?
    let hit = null, head = false;
    const sx = q.x - px, sz = q.z - pz, L2 = sx * sx + sz * sz || 1e-6;
    for (const g of aimables()) {
      if (Math.abs(g.pos.x - q.x) > 8 || Math.abs(g.pos.z - q.z) > 8) continue;
      const t = clamp(((g.pos.x - px) * sx + (g.pos.z - pz) * sz) / L2, 0, 1);
      const hx = px + sx * t - g.pos.x, hz = pz + sz * t - g.pos.z, hy = py + (q.y - py) * t, h = hOf(g);
      if (hx * hx + hz * hz < .3 && hy > g.pos.y && hy < g.pos.y + h + .1) { hit = g; head = !g.isTarget && hy > g.pos.y + (g.beast ? .8 : 1.55); break; }
    }
    if (hit) {
      if (hit.isTarget) { G.hooks.targetHit?.(hit); sfx.thud(); a.stuck = 25; a.noPick = true; continue; }
      arrowHit(hit, head);
      if (a.fire) G.hooks.fireLand?.(a.m.position.x, a.m.position.y, a.m.position.z, hit);
      // the arrow stays in the body; you can pull it out once the enemy is down
      const root = hit.rig && hit.rig.root;
      if (root) { root.updateMatrixWorld(); root.worldToLocal(a.m.position); const q0 = a.m.quaternion.clone(); a.m.quaternion.copy(root.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(q0)); root.add(a.m); a.on = hit; a.stuck = ARROW_STAY; }
      else { G.scene.remove(a.m); G.arrows.splice(i, 1); }
      continue;
    }
    if (q.y < H(q.x, q.z) || !los(px, py, pz, q.x, q.y, q.z) || a.t > 4) {
      G.lastArrowStop = [Math.round(q.x), +q.y.toFixed(1), Math.round(q.z), q.y < H(q.x, q.z) ? 'ground' : a.t > 4 ? 'time' : 'blocked'];
      a.stuck = ARROW_STAY; sfx.thud(); G.noises.push({ x: q.x, z: q.z, r: 4, by: null, soft: true });
      if (a.fire) G.hooks.fireLand?.(q.x, q.y, q.z, null);
      // an arrow that hits a wall or tree high up drops to the ground below it
      const gy = H(q.x, q.z);
      if (q.y > gy + 2.2) { q.set(px, H(px, pz) + .15, pz); a.m.rotation.set(PI / 2 - .25, Math.random() * 6, 0); }
      else if (q.y < gy) q.y = gy + .05;
    }
  }
}
function arrowHit(g, head) {
  const p = G.player;
  const unaware = g.state !== 'chase' && g.detect < .75 && g.type !== 'boss' && !g.beast;
  if (unaware) { kill(g, 'silent'); if (head) addIzzat(20, 'Headshot'); return; }
  const up = G.progress.bowUp ? 2 : 1;
  const dmg = head ? (g.type === 'boss' || g.beast ? 4 * up : 99) : 2 * up;
  g.hp -= dmg; g.hitT = .3; sfx.hit();
  alertGuard(g, p);
  if (g.hp <= 0) { kill(g, 'fight'); if (head) addIzzat(20, 'Headshot'); }
}
let ring = null;
function aimRing(pt) {
  if (!ring) { ring = new THREE.Mesh(new THREE.RingGeometry(.55, .8, 24).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: 0xffc46b, transparent: true, opacity: .8, depthWrite: false, fog: false })); G.scene.add(ring); }
  if (!pt) { ring.visible = false; return; }
  ring.visible = true; ring.position.set(pt.x, H(pt.x, pt.z) + .08, pt.z); ring.scale.setScalar(1 + Math.sin(performance.now() / 150) * .08);
}

// ===================== HORSE =====================
export function ensureHorse(x, z) {
  if (!G.horse) { const rig = makeHorse(); G.scene.add(rig.root); G.horse = { rig, pos: new THREE.Vector3(), yaw: 0, speed: 0, mounted: false, coming: false }; }
  const h = G.horse; h.pos.set(x, H(x, z), z); h.mounted = false; h.coming = false; h.speed = 0; h.rig.root.visible = true;
  return h;
}
export function callHorse() {
  const p = G.player; if (!G.progress.horse || p.riding) return;
  const h = G.horse && G.horse.rig.root.visible ? G.horse : null;
  if (h && flatDist(h.pos, p.pos) < 40) { h.coming = true; sfx.whistle(); toast('Your horse is coming'); return; }
  const a = p.yaw + PI + .6, x = p.pos.x + Math.sin(a) * 30, z = p.pos.z + Math.cos(a) * 30;
  ensureHorse(x, z).coming = true; sfx.whistle(); toast('Your horse is coming');
}
export function mountHorse(on) {
  const p = G.player, h = G.horse; if (!h) return;
  if (on) { p.riding = true; h.mounted = true; h.coming = false; p.crouch = false; p.yaw = h.yaw; sfx.neigh(); }
  else {
    p.riding = false; h.mounted = false; h.speed = 0;
    const s = h.yaw + PI / 2; p.pos.set(h.pos.x + Math.sin(s) * 1.3, 0, h.pos.z + Math.cos(s) * 1.3); collide(p.pos, h.pos.x, h.pos.z); p.pos.y = H(p.pos.x, p.pos.z);
  }
}
function updateHorse(dt, dx, dz, moving, runKey) {
  const h = G.horse; if (!h || !h.rig.root.visible) return;
  const p = G.player;
  if (h.mounted) {
    const want = moving ? (runKey ? 14 : 6) : 0;
    h.speed += (want - h.speed) * Math.min(1, dt * (want > h.speed ? 1.6 : 3));
    if (moving) h.yaw = lerpAngle(h.yaw, Math.atan2(dx, dz), 1 - Math.exp(-3.2 * dt));
    const nx = h.pos.x + Math.sin(h.yaw) * h.speed * dt, nz = h.pos.z + Math.cos(h.yaw) * h.speed * dt;
    const rise = (H(nx, nz) - H(h.pos.x, h.pos.z)) / Math.max(.01, h.speed * dt);
    if (rise > .85 && h.speed > .5) { h.speed *= .3; if (Math.random() < dt * 2) toast('Too steep for the horse'); }
    else { const px = h.pos.x, pz = h.pos.z; h.pos.x = nx; h.pos.z = nz; collide(h.pos, px, pz, .9); }
    h.pos.y = H(h.pos.x, h.pos.z);
    p.pos.copy(h.pos); p.yaw = h.yaw; p.speed = h.speed; p.running = h.speed > 8;
    if (h.speed > 6) { h.stepT = (h.stepT || 0) - dt * h.speed / 4; if (h.stepT <= 0) { h.stepT = 1; sfx.hoof(); G.noises.push({ x: h.pos.x, z: h.pos.z, r: 16, by: p, soft: true }); } }
  } else if (h.coming) {
    const d = flatDist(h.pos, p.pos);
    if (d > 3) { const sp = d > 12 ? 12 : 4; h.yaw = lerpAngle(h.yaw, Math.atan2(p.pos.x - h.pos.x, p.pos.z - h.pos.z), 1 - Math.exp(-4 * dt)); const px = h.pos.x, pz = h.pos.z; h.pos.x += Math.sin(h.yaw) * sp * dt; h.pos.z += Math.cos(h.yaw) * sp * dt; collide(h.pos, px, pz, .9); h.pos.y = H(h.pos.x, h.pos.z); h.speed = sp; }
    else { h.coming = false; h.speed = 0; }
  } else h.speed = 0;
  animateHorse(h.rig, h.speed, dt);
  h.rig.root.position.copy(h.pos); h.rig.root.rotation.y = h.yaw;
}

export function updatePlayer(dt) {
  const p = G.player, live = G.mode === 'play', k = live ? G.keys : {}, pr = live ? G.pressed : {}, pos = p.pos;
  if (p.dead) { if (p.riding) mountHorse(false); animateRig(p.rig, { dead: true }, dt); p.rig.root.position.copy(pos); return; }
  if (G.hooks.playerOverride && G.hooks.playerOverride(p, dt)) return;
  const cy = G.cam.yaw, f = V1.set(Math.sin(cy), 0, Math.cos(cy)), r = V2.set(-Math.cos(cy), 0, Math.sin(cy));
  let dx = 0, dz = 0;
  if (k.KeyW) { dx += f.x; dz += f.z; } if (k.KeyS) { dx -= f.x; dz -= f.z; }
  if (k.KeyD) { dx += r.x; dz += r.z; } if (k.KeyA) { dx -= r.x; dz -= r.z; }
  const tm = live ? G.touchMove : null;
  if (tm && Math.hypot(tm.x, tm.y) > .2) { dx += r.x * tm.x - f.x * tm.y; dz += r.z * tm.x - f.z * tm.y; }
  const moving = dx !== 0 || dz !== 0; if (moving) { const l = Math.hypot(dx, dz); dx /= l; dz /= l; }
  const runKey = k.ShiftLeft || k.ShiftRight || (tm && !p.crouch && Math.hypot(tm.x, tm.y) > .92);
  if (pr.KeyH) callHorse();
  // ---- on horseback ----
  if (p.riding) {
    updateHorse(dt, dx, dz, moving, runKey);
    p.block = false; p.climbing = false; p.air = false;
    // you can draw the bow on horseback too
    p.aiming = p.weapon === 'bow' && ((G.mouse.r && !G.touchMode) || k.KeyQ);
    p.aimInfo = p.aiming ? aimRay(140) : null; aimRing(null);
    if (pr.KeyB) cycleWeapon();
    if (p.bowCD > 0) p.bowCD -= dt;
    if (pr.attack) { if (p.weapon === 'bow') shootArrow(); else if (p.weapon === 'sling') throwStone(); else startPlayerAttack(); }
    tickAttack(dt);
    p.st = Math.min(100, p.st + 10 * dt);
    showWeapon(p, dt);
    if (p.slingCD > 0) p.slingCD -= dt;
    animateRig(p.rig, { ride: true, speed: 0, aim: p.aiming, bowCarry: p.weapon === 'bow', slingCarry: p.weapon === 'sling', aimPitch: p.aiming ? G.cam.pitch - .15 : 0, attack: p.atk ? { kind: p.atk.kind, p: p.atk.t / p.atk.dur } : null }, dt);
    const s = G.horse;
    p.rig.root.position.set(s.pos.x, s.rig.body.position.y + s.pos.y + .1 - .97 + .52, s.pos.z); p.rig.root.rotation.y = p.yaw;
    return;
  }
  updateHorse(dt, 0, 0, false, false);
  if (pr.KeyB) cycleWeapon();
  const ranged = p.weapon !== 'sword', holdR = (live && G.mouse.r) || k.KeyQ;
  p.aiming = ranged && holdR && !p.roll && !p.climbing;
  p.aimInfo = p.aiming ? aimRay(p.weapon === 'bow' ? 140 : 40) : null;
  aimRing(p.weapon === 'sling' && p.aiming ? p.aimInfo.point : null);
  if (p.bowCD > 0) p.bowCD -= dt;
  const wantBlock = !ranged && holdR && !p.roll && !p.atk;
  if (wantBlock && !p.wasBlock) p.blockT = 0; else p.blockT += dt;
  p.wasBlock = wantBlock; p.block = wantBlock && p.st > 0;
  if (pr.KeyF && !p.roll && !p.air && p.st >= 18 && !p.climbing) {
    p.roll = { t: 0, dx: moving ? dx : Math.sin(p.yaw), dz: moving ? dz : Math.cos(p.yaw) }; p.st -= 18; p.atk = null; sfx.roll();
  }
  const g = grad(pos.x, pos.z), steep = Math.hypot(g.x, g.z);
  const uphill = moving ? g.x * dx + g.z * dz : 0;
  const onSteep = steep > .95 && !p.air;
  let speed = p.crouch ? 2.3 : 4.3, drain = 0;
  p.climbing = false; p.running = false;
  if (moving && uphill > .95 && !p.air) { p.climbing = true; speed = 2.1; drain = 12; if (p.st <= 0) speed = 0; }
  else if (moving && runKey && !p.crouch && p.st > 0 && !p.block) { speed = 7.6; drain = 13; p.running = true; }
  if (p.block) speed = Math.min(speed, 2);
  if (p.aiming) { speed = Math.min(speed, 2.2); p.running = false; }
  if (p.atk) speed *= .35;
  if (onSteep && !p.climbing) drain = Math.max(drain, moving && uphill < -.5 ? 0 : 4);
  if (drain > 0) p.st = Math.max(0, p.st - drain * dt);
  else if (!p.block && !onSteep && !p.roll) p.st = Math.min(100, p.st + 18 * dt);
  const px = pos.x, pz = pos.z;
  if (p.roll) {
    p.roll.t += dt;
    const sp = 8.5 * (1 - p.roll.t / .55);
    pos.x += p.roll.dx * sp * dt; pos.z += p.roll.dz * sp * dt; p.yaw = Math.atan2(p.roll.dx, p.roll.dz);
    if (p.roll.t >= .55) p.roll = null;
  } else if (moving && speed > 0) {
    pos.x += dx * speed * dt; pos.z += dz * speed * dt;
    if (!p.atk && !p.block) p.yaw = lerpAngle(p.yaw, Math.atan2(dx, dz), 1 - Math.exp(-12 * dt));
  }
  if (p.aiming) p.yaw = lerpAngle(p.yaw, cy, 1 - Math.exp(-20 * dt));
  else if (p.block || p.atk) {
    const t = nearestEnemy(p, 4);
    const want = t ? Math.atan2(t.pos.x - pos.x, t.pos.z - pos.z) : cy;
    p.yaw = lerpAngle(p.yaw, want, 1 - Math.exp(-14 * dt));
  }
  if (onSteep && p.st <= 0) {
    pos.x -= g.x / steep * 4 * dt; pos.z -= g.z / steep * 4 * dt;
    if (Math.random() < dt * 1.5) toast('Too tired! You are slipping', 'bad');
  }
  collide(pos, px, pz);
  const gy = H(pos.x, pos.z);
  if (pr.Space && !p.air && !p.climbing && !p.roll && p.st > 10) { p.vy = 6.2; p.air = true; p.st -= 10; }
  if (p.air) { p.vy -= 18 * dt; pos.y += p.vy * dt; if (pos.y <= gy) { pos.y = gy; p.air = false; p.vy = 0; sfx.step(true); } }
  else pos.y = gy;
  p.speed = p.roll ? 0 : (moving ? speed : 0);
  p.stepT -= dt * (p.speed > 0 ? p.speed / 2.2 : 0);
  if (p.stepT <= 0 && p.speed > 0 && !p.air) { p.stepT = 1; sfx.step(p.running); if (p.running) G.noises.push({ x: pos.x, z: pos.z, r: 7, by: p, soft: true }); }
  if (pr.attack) { if (p.weapon === 'bow') shootArrow(); else if (p.weapon === 'sling') throwStone(); else startPlayerAttack(); }
  tickAttack(dt);
  if (p.hurtT > 0) p.hurtT -= dt;
  if (p.slingCD > 0) p.slingCD -= dt;
  if (pr.KeyR) throwStone();
  showWeapon(p, dt);
  animateRig(p.rig, { aim: p.aiming && p.weapon === 'bow', throwAim: p.aiming && p.weapon === 'sling', bowCarry: p.weapon === 'bow', slingCarry: p.weapon === 'sling', aimPitch: p.aiming ? G.cam.pitch - .15 : 0, speed: p.speed, crouch: p.crouch, climb: p.climbing, air: p.air, block: p.block, attack: p.atk ? { kind: p.atk.kind, p: p.atk.t / p.atk.dur } : null, roll: p.roll ? p.roll.t / .55 : 0, hit: p.hurtT > 0 ? p.hurtT / .3 : 0 }, dt);
  p.rig.root.position.copy(pos); p.rig.root.rotation.y = p.yaw;
}
function tickAttack(dt) {
  const p = G.player;
  if (p.comboT > 0) p.comboT -= dt;
  if (p.atkCD > 0) p.atkCD -= dt;
  if (p.atk) {
    const a = p.atk; a.t += dt;
    if (!a.hit && a.t / a.dur >= .42) { a.hit = true; resolvePlayerStrike(a); }
    if (a.t >= a.dur) { p.atk = null; p.comboT = .5; p.atkCD = a.kind === 2 ? .45 : .06; }
  }
}

function startPlayerAttack() {
  const p = G.player;
  if (p.atk || p.roll || p.atkCD > 0 || p.st < 8 || p.block) return;
  let near = null, nd = p.riding ? 4 : 3.2;
  for (const g of G.guards) { if (g.dead || !g.active) continue; const d = flatDist(g.pos, p.pos); if (d < nd && Math.abs(g.pos.y - p.pos.y) < 1.7) { nd = d; near = g; } }
  if (near && !p.riding) p.yaw = Math.atan2(near.pos.x - p.pos.x, near.pos.z - p.pos.z);
  const t = p.riding ? near : targetInFront(p, 2.7);
  let kind;
  if (t && !p.riding && (t.stun > 0 || isUnawareFromBehind(t))) kind = 3;
  else { p.combo = p.comboT > 0 ? (p.combo + 1) % 3 : 0; kind = p.riding ? 1 : [1, 0, 2][p.combo]; }
  const dur = kind === 3 ? .75 : [.5, .44, .5][kind];
  p.atk = { kind, t: 0, dur, hit: false, target: kind === 3 || p.riding ? t : null };
  p.st -= kind === 0 ? 12 : 8;
  sfx.swing();
}
function isUnawareFromBehind(g) {
  if (g.kind !== 'guard' || g.dead || g.type === 'boss' || g.beast) return false;
  if (g.state === 'chase' || g.detect > .75) return false;
  const p = G.player, gf = fwd(g), tx = p.pos.x - g.pos.x, tz = p.pos.z - g.pos.z, d = Math.hypot(tx, tz) || 1;
  return gf.x * tx / d + gf.z * tz / d < -.15 || p.crouch || g.state === 'sleep';
}
function targetInFront(e, reach) {
  const f = fwd(e), fx = f.x, fz = f.z;
  let best = null, bd = 1e9;
  for (const g of G.guards) {
    if (g.dead || !g.active) continue;
    const dx = g.pos.x - e.pos.x, dz = g.pos.z - e.pos.z, d = Math.hypot(dx, dz);
    if (d > reach || Math.abs(g.pos.y - e.pos.y) > 1.7) continue;
    if ((fx * dx + fz * dz) / (d || 1) < .25 && d > .9) continue;
    if (d < bd) { bd = d; best = g; }
  }
  return best;
}
function nearestEnemy(e, range) {
  let best = null, bd = range;
  for (const g of G.guards) { if (g.dead || !g.active) continue; const d = flatDist(g.pos, e.pos); if (d < bd && (g.state === 'chase' || e.atk)) { bd = d; best = g; } }
  return best;
}
const team0 = () => [G.player, ...G.allies];

function resolvePlayerStrike(a) {
  const p = G.player;
  let g = (a.kind === 3 || p.riding) && a.target && !a.target.dead ? a.target : targetInFront(p, a.kind === 2 ? 2.9 : 2.6);
  if (p.riding && g && flatDist(g.pos, p.pos) > 4) g = null;
  if (!g) return;
  if (a.kind === 3) { kill(g, g.state !== 'chase' ? 'silent' : 'finisher'); G.cam.shake = .25; return; }
  if (!p.riding && isUnawareFromBehind(g)) { kill(g, 'silent'); return; }
  const gf = fwd(g), facing = gf.x * (p.pos.x - g.pos.x) + gf.z * (p.pos.z - g.pos.z) > 0;
  const blockChance = g.beast ? 0 : g.type === 'boss' ? .5 : g.type === 'officer' ? .45 : .26;
  if (g.state === 'chase' && !g.atk && g.stun <= 0 && facing && Math.random() < blockChance) {
    sfx.clang(); g.blockT = .35; p.atkCD = .35; p.st = Math.max(0, p.st - 6); return;
  }
  const dmg = a.kind === 0 ? 2 : p.riding ? 2 : 1;
  g.hp -= dmg; g.hitT = .3; sfx.hit(); G.cam.shake = .12;
  if (g.atk && (dmg > 1 || Math.random() < .5) && g.type !== 'boss') { g.atk = null; tint(g.rig, 0); }
  alertGuard(g, p);
  makeNoise(p.pos.x, p.pos.z, 14, p);
  if (g.hp <= 0) kill(g, 'fight');
}

export function kill(e, how) {
  if (e.dead) return;
  e.dead = true; e.hp = 0; e.atk = null; tint(e.rig, 0);
  if (e.token) { e.token = false; G.attackTokens--; }
  if (e.kind === 'guard') {
    sfx.kill(); G.stats.kills++;
    if (e.rig.flame) { e.rig.flame.visible = false; e.rig.flame.userData.glow.visible = false; }
    if (how === 'silent') { G.stats.silent++; addIzzat(60, 'Silent takedown'); }
    else if (how === 'finisher') addIzzat(40, 'Finisher');
    else if (how === 'fight') addIzzat(e.type === 'boss' ? 150 : 25, e.type === 'boss' ? e.name + ' defeated' : 'Enemy defeated');
    G.hooks.guardDown?.(e, how);
  } else if (e.kind === 'ally') {
    if (!e.extra) { G.stats.lostAllies++; addIzzat(-50, e.name + ' has fallen'); }
    G.hooks.allyDown?.(e);
  }
}

export function damagePlayer(src, dmg) {
  const p = G.player; if (p.dead || G.mode !== 'play') return;
  if (p.roll && p.roll.t < .42) return;
  const f = fwd(p), tx = src.pos.x - p.pos.x, tz = src.pos.z - p.pos.z, d = Math.hypot(tx, tz) || 1;
  const facing = (f.x * tx + f.z * tz) / d > .15;
  if (p.block && facing) {
    if (p.blockT < .24) {
      src.stun = src.type === 'boss' ? 1.1 : 1.6; src.atk = null; tint(src.rig, 0);
      sfx.parry(); flash('parry'); G.slowmo = .5; G.stats.parries++;
      addIzzat(15, 'Perfect parry'); return;
    }
    if (p.st >= 16) { p.st -= 16; sfx.clang(); G.cam.shake = .08; return; }
    p.st = 0; dmg *= .6; toast('Guard broken!', 'bad');
  }
  p.hp -= dmg; p.hurtT = .3; sfx.hurt(); flash('hurt'); G.cam.shake = .3;
  if (p.atk && Math.random() < .5) p.atk = null;
  if (p.riding && Math.random() < .35) { mountHorse(false); toast('Knocked off your horse!', 'bad'); }
  if (p.hp <= 0) { p.hp = 0; p.dead = true; G.hooks.playerDied?.(); }
}

// ===================== SLING =====================
const stoneGeo = new THREE.SphereGeometry(.07, 6, 4), stoneMat = new THREE.MeshLambertMaterial({ color: 0x8a8070 });
function throwStone() {
  const p = G.player;
  if (p.stones <= 0) { toast('No sling stones left'); return; }
  if (p.slingCD > 0 || p.atk || p.roll) return;
  p.slingCD = 1.2; p.stones--; G.stats.stones++;
  const cam = G.camera, dir = new THREE.Vector3(); cam.getWorldDirection(dir);
  const start = p.pos.clone(); start.y += 1.7;
  const aim = aimRay(40).point;
  const dist = flatDist(aim, start), T = clamp(dist / 20, .25, 1.6);
  const vel = new THREE.Vector3((aim.x - start.x) / T, (aim.y - start.y + .5 * 14 * T * T) / T, (aim.z - start.z) / T);
  const m = new THREE.Mesh(stoneGeo, stoneMat); m.position.copy(start); G.scene.add(m);
  G.projectiles.push({ m, vel, t: 0 });
  if (!p.riding) p.yaw = Math.atan2(dir.x, dir.z);
  sfx.sling();
}
function updateProjectiles(dt) {
  for (let i = G.projectiles.length - 1; i >= 0; i--) {
    const s = G.projectiles[i]; s.t += dt;
    s.vel.y -= 14 * dt; s.m.position.addScaledVector(s.vel, dt);
    const q = s.m.position;
    let done = q.y < H(q.x, q.z) || s.t > 3;
    for (const g of G.guards) {
      if (g.dead || !g.active) continue;
      if (Math.hypot(q.x - g.pos.x, q.z - g.pos.z) < .45 && q.y > g.pos.y + 1.2 && q.y < g.pos.y + 2.1) {
        g.stun = Math.max(g.stun, g.type === 'boss' ? .5 : 1.3); g.hitT = .3; sfx.hit(); alertGuard(g, G.player, .8); done = true; toast('Stone hit! He is dazed', 'good'); break;
      }
    }
    if (done) { G.scene.remove(s.m); G.projectiles.splice(i, 1); sfx.thud(); G.noises.push({ x: q.x, z: q.z, r: 14, by: null, distract: true }); }
  }
}
export function makeNoise(x, z, r, by) { G.noises.push({ x, z, r, by }); }

// ===================== GUARDS =====================
// def: { id, type: sword|spear|officer|boss, fac, torch, wps:[[x,z]...], yaw, chat, sleep, march:{path,speed}, state, name, hp }
export function clearGuards() { for (const g of G.guards) removeEntity(g); G.guards.length = 0; G.attackTokens = 0; }
export function spawnGuards(defs, deadIds = []) { defs.forEach((d, i) => { if (!deadIds.includes(d.id)) makeGuard(d, i); }); }
export function makeGuard(d, i = 0) {
  const look = LOOKS.guard(i, d.type, d.fac || 'adil'); look.torch = !!d.torch;
  const [x, z] = d.wps[0];
  const hp = d.hp ?? (d.type === 'boss' ? 12 : d.type === 'officer' ? 5 : 3);
  const g = base('guard', look, x, z, {
    team: 1, gid: d.id, type: d.type, fac: d.fac || 'adil', name: d.name, torch: !!d.torch, wps: d.wps.map(([x, z]) => new THREE.Vector3(x, H(x, z), z)), wpi: 0, wait: 0,
    yaw: d.yaw ?? 0, baseYaw: d.yaw ?? 0, hp, maxHp: hp, state: d.state || (d.sleep ? 'sleep' : d.chat ? 'chat' : 'patrol'), chatWith: d.chat || 0,
    detect: d.state === 'chase' ? 1 : 0, target: null, lastSeen: new THREE.Vector3(), lostT: 0, susT: 0, bellT: 0, searchT: 0, searchTarget: null, vigilant: !!d.vigilant,
    ph: Math.random() * 10, found: false, token: false, strafe: Math.random() < .5 ? 1 : -1, blockT: 0, reach: d.type === 'spear' ? 2.6 : d.type === 'boss' ? 2.5 : 2.15,
    march: d.march ? { path: d.march.path.map(([x, z]) => ({ x, z })), i: 0, speed: d.march.speed || 1.8 } : null, tag: d.tag, noBell: !!d.noBell,
  });
  if (g.wps.length > 1) g.yaw = Math.atan2(g.wps[1].x - g.wps[0].x, g.wps[1].z - g.wps[0].z);
  if (g.state === 'chase') { g.target = G.player; g.lastSeen.copy(G.player ? G.player.pos : g.pos); }
  G.guards.push(g); return g;
}

function visibilityOf(e) {
  const L = lightAt(e.pos.x, e.pos.y + 1, e.pos.z);
  return (.3 + .9 * L) * (e.crouch ? .55 : 1) * (e.running ? 1.35 : 1) * (e.climbing ? .85 : 1) * (e.riding ? 1.7 : 1);
}
function disguiseMul(g) {
  const p = G.player, d = flatDist(g.pos, p.pos);
  if (p.atk || p.aiming || p.rope || (p.running && d < 14) || p.crouch && d < 10) return 1; // acting strange gives you away
  if (d < (g.type === 'officer' || g.type === 'boss' ? 6 : 3)) return .9;               // too close: they look at your face
  return .05;
}
function sees(g, e, vis) {
  if (e.dead) return -1;
  const dx = e.pos.x - g.pos.x, dz = e.pos.z - g.pos.z, d = Math.hypot(dx, dz);
  if (d < 1.5 && Math.abs(e.pos.y - g.pos.y) < 2) return 0;
  let range = 17 * vis * (g.vigilant ? 1.3 : 1) * (G.alarm ? 1.35 : 1);
  if (g.state === 'chat') range *= .55;
  if (g.state === 'sleep') range = Math.min(range, 2.5);
  if (d > range) return -1;
  const f = fwd(g), c = (f.x * dx + f.z * dz) / d;
  if (c < (d < 5 ? -.1 : .5)) return -1;
  const eye = g.pos.y + 1.7, ty = e.pos.y + (e.riding ? 2.3 : e.crouch ? .8 : 1.45);
  if (!los(g.pos.x, eye, g.pos.z, e.pos.x, ty, e.pos.z)) return -1;
  return clamp(d / range + (c < .5 ? .35 : 0), 0, 1);
}
// ===================== TIGER =====================
export function makeBeast(x, z, opts = {}) {
  const rig = makeTiger(); G.scene.add(rig.root);
  const hp = opts.hp || 12;
  const g = { kind: 'guard', beast: true, type: 'beast', team: 1, rig, pos: new THREE.Vector3(x, H(x, z), z), yaw: 0, hp, maxHp: hp, dead: false, speed: 0, atk: null, atkCD: 0, stun: 0, hitT: 0, id: nextId++, active: true,
    state: 'patrol', detect: 0, target: null, lastSeen: new THREE.Vector3(), home: [x, z], wanderT: 0, goal: null, pounce: 0, name: opts.name || 'Man-eater', tag: opts.tag, gid: opts.id || 0, found: true, token: false, wps: [], lostT: 0 };
  rig.root.position.copy(g.pos); G.guards.push(g); return g;
}
function updateBeast(g, dt) {
  const r = g.rig, p = G.player;
  if (g.dead) { animateTiger(r, 0, dt, 0, true); r.root.position.copy(g.pos); return; }
  if (g.stun > 0) g.stun -= dt; if (g.hitT > 0) g.hitT -= dt; if (g.atkCD > 0) g.atkCD -= dt;
  const d = flatDist(g.pos, p.pos);
  if (g.state !== 'chase' && !p.dead) {
    const sense = (p.crouch ? 9 : 16) * (p.running ? 1.5 : 1) * (p.riding ? 1.4 : 1);
    if (d < sense) { g.state = 'chase'; g.target = p; sfx.roar && sfx.roar(); }
  }
  let sp = 0;
  if (g.stun > 0) { }
  else if (g.state === 'chase' && !p.dead) {
    if (g.pounce > 0) {
      g.pounce -= dt; const f = fwd(g); g.pos.x += f.x * 9 * dt; g.pos.z += f.z * 9 * dt; sp = 9;
      if (!g.atk && g.pounce < .3 && d < 2.2) { g.atk = true; damagePlayer(g, 22); }
    } else if (d < 4.5 && g.atkCD <= 0) { g.pounce = .55; g.atkCD = 2.2; g.atk = null; g.yaw = Math.atan2(p.pos.x - g.pos.x, p.pos.z - g.pos.z); sfx.roar && sfx.roar(); }
    else if (d > 2) { moveTo(g, p.pos.x, p.pos.z, g.atkCD > 1.2 ? 3 : 8.5, dt); sp = g.atkCD > 1.2 ? 3 : 8.5; }
    if (d > 90) { g.state = 'patrol'; }
  } else {
    g.wanderT -= dt;
    if (g.wanderT <= 0) { g.wanderT = 4 + Math.random() * 6; g.goal = [g.home[0] + (Math.random() - .5) * 30, g.home[1] + (Math.random() - .5) * 30]; }
    if (g.goal && !moveTo(g, g.goal[0], g.goal[1], 1.6, dt)) sp = 1.6;
  }
  g.pos.y = H(g.pos.x, g.pos.z);
  animateTiger(r, sp, dt, g.pounce > 0 ? Math.sin(clamp(g.pounce / .55, 0, 1) * PI) : 0);
  r.root.position.copy(g.pos); r.root.rotation.y = g.yaw;
  r.cloth.emissive.setRGB(g.hitT > 0 ? .5 : 0, 0, 0);
}
// ===================== RIDERS =====================
// any ally or guard can ride: the horse is drawn under them and they move faster
export function giveMount(e, mul = 2.4) {
  if (!e.mount) { const rig = makeHorse(); G.scene.add(rig.root); e.mount = { rig, mul, on: true, yaw: e.yaw, pos: e.pos.clone() }; }
  e.mount.on = true; e.mount.mul = mul; e.mount.fleeT = 0; e.mount.rig.root.visible = true; e.mount.pos.copy(e.pos);
}
export function takeMount(e) { if (e.mount) { e.mount.on = false; e.mount.rig.root.visible = false; } }
function drawMount(e, dt) {
  const m = e.mount; if (!m.on) return;
  m.rig.root.visible = e.rig.root.visible;
  m.pos.copy(e.pos); m.yaw = e.yaw;
  animateHorse(m.rig, e.speed || 0, dt);
  m.rig.root.position.copy(m.pos); m.rig.root.rotation.y = m.yaw;
  // the rider sits in the saddle
  animateRig(e.rig, { ride: true, speed: 0, attack: e.atk ? { kind: e.atk.kind, p: e.atk.t / e.atk.dur } : null, hit: e.hitT > 0 ? e.hitT / .3 : 0 }, dt);
  e.rig.root.position.set(m.pos.x, m.rig.body.position.y + m.pos.y + .1 - .97 + .52, m.pos.z); e.rig.root.rotation.y = e.yaw;
}
function dropMount(e, dt) {
  const m = e.mount; if (!m.on) return;
  // the rider falls off and the horse bolts
  m.fleeT = (m.fleeT || 0) + dt;
  if (m.fleeT < 4) { m.pos.x += Math.sin(m.yaw) * 9 * dt; m.pos.z += Math.cos(m.yaw) * 9 * dt; m.pos.y = H(m.pos.x, m.pos.z); animateHorse(m.rig, 9, dt); m.rig.root.position.copy(m.pos); m.rig.root.rotation.y = m.yaw; }
  else takeMount(e);
}
export function alertGuard(g, who, level = 1) {
  if (g.dead) return;
  g.detect = Math.max(g.detect, level); g.lastSeen.copy(who.pos); g.target = who;
  if (g.detect >= 1 && g.state !== 'chase') enterChase(g, who);
}
function enterChase(g, who) {
  g.state = 'chase'; g.detect = 1; g.target = who; g.lostT = 0;
  if (G.bell && !G.alarm && !g.noBell) { g.bellT = g.type === 'officer' ? 2.4 : 3.3; sfx.spot(); toast('Spotted! Stop him before the bell rings', 'bad'); }
  else if (!G.mission || G.mission.stealthy) sfx.spot();
  G.hooks.spotted?.(g);
  for (const o of G.guards) if (!o.dead && o.active && o !== g && o.state !== 'chase' && flatDist(o.pos, g.pos) < 10) { o.detect = Math.max(o.detect, .7); o.lastSeen.copy(who.pos); if (o.state !== 'search') o.state = 'suspicious'; o.susT = 0; }
}
export function triggerAlarm() {
  if (G.alarm) return;
  G.alarm = true; sfx.bell(); addIzzat(-150, 'The bell rang');
  for (const g of G.guards) g.vigilant = true;
  G.hooks.alarm?.();
}

// route through a gate when the target is on the other side of a fort wall
function navPoint(from, tx, tz) {
  for (const f of FORTS) {
    const ri = Math.hypot(from.x - f.x, from.z - f.z) < f.rw, rt = Math.hypot(tx - f.x, tz - f.z) < f.rw;
    if (ri === rt) continue;
    if (Math.hypot(from.x - f.x, from.z - f.z) > f.rw + 60 && Math.hypot(tx - f.x, tz - f.z) > f.rw + 60) continue;
    let best = null, bd = 1e9;
    for (const gp of f.gaps) {
      if (gapHalf(f, gp) <= .01) continue;
      const s = Math.sin(gp[0]), c = Math.cos(gp[0]);
      const ix = f.x + s * (f.rw - 2.2), iz = f.z + c * (f.rw - 2.2), ox = f.x + s * (f.rw + 2.6), oz = f.z + c * (f.rw + 2.6);
      const [nx, nz, fx, fz] = ri ? [ix, iz, ox, oz] : [ox, oz, ix, iz];
      const d = Math.hypot(from.x - nx, from.z - nz) + Math.hypot(fx - tx, fz - tz);
      if (d < bd) { bd = d; best = [nx, nz, fx, fz]; }
    }
    if (!best) return [tx, tz];
    if (Math.hypot(from.x - best[0], from.z - best[1]) > 1.2) return [best[0], best[1]];
    return [best[2], best[3]];
  }
  return [tx, tz];
}
export function moveTo(e, tx, tz, speed, dt, face = true) {
  if (e.mount && e.mount.on) speed *= e.mount.mul;
  [tx, tz] = navPoint(e.pos, tx, tz);
  const dx = tx - e.pos.x, dz = tz - e.pos.z, d = Math.hypot(dx, dz);
  if (d < .25) { e.speed = 0; return true; }
  if (face) e.yaw = lerpAngle(e.yaw, Math.atan2(dx, dz), 1 - Math.exp(-7 * dt));
  const px = e.pos.x, pz = e.pos.z, s = Math.min(speed, d / dt);
  e.pos.x += dx / d * s * dt; e.pos.z += dz / d * s * dt;
  collide(e.pos, px, pz, .32); e.pos.y = H(e.pos.x, e.pos.z); e.speed = speed;
  return false;
}
function faceTo(e, x, z, dt, k = 6) { e.yaw = lerpAngle(e.yaw, Math.atan2(x - e.pos.x, z - e.pos.z), 1 - Math.exp(-k * dt)); }
function separate(list) {
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i], b = list[j]; if (a.dead || b.dead) continue;
    const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z; if (dx > 1 || dx < -1 || dz > 1 || dz < -1) continue;
    const d = Math.hypot(dx, dz);
    if (d < .75 && d > 1e-3) { const push = (.75 - d) / 2; a.pos.x -= dx / d * push; a.pos.z -= dz / d * push; b.pos.x += dx / d * push; b.pos.z += dz / d * push; }
  }
}

function guardAttack(g, t, dt) {
  const a = g.atk; a.t += dt;
  const p = a.t / a.dur;
  tint(g.rig, p < .6 ? p / .6 * .55 : 0);
  if (!a.hit && p >= .62) {
    a.hit = true;
    const d = flatDist(g.pos, t.pos), f = fwd(g);
    if (d < g.reach + .35 && (f.x * (t.pos.x - g.pos.x) + f.z * (t.pos.z - g.pos.z)) / (d || 1) > .3) {
      const dmg = g.type === 'boss' ? 34 : g.type === 'officer' ? 30 : g.type === 'spear' ? 25 : 22;
      if (t === G.player) damagePlayer(g, dmg);
      else if (Math.random() < (t.hero ? .35 : .55)) { t.hp -= dmg * .7; t.hitT = .3; sfx.hit(); if (t.hp <= 0) kill(t); } else sfx.clang();
    }
  }
  if (a.t >= a.dur) { g.atk = null; g.atkCD = (g.type === 'boss' ? .55 : g.type === 'officer' ? .8 : 1.1) + Math.random() * .7; tint(g.rig, 0); if (g.token) { g.token = false; G.attackTokens--; g.tokenCD = .8; } }
}

export function updateGuards(dt) {
  const t0 = team0().filter(e => !e.dead);
  const vis = new Map(t0.map(e => [e, visibilityOf(e)]));
  const pp = G.player.pos;
  for (const g of G.guards) {
    const d = flatDist(g.pos, pp);
    g.active = d < ACTIVE_R || g.state === 'chase' && d < 250 || !!g.march;
    g.rig.root.visible = d < 190;
  }
  for (const n of G.noises) for (const g of G.guards) {
    if (g.dead || !g.active || g.state === 'chase') continue;
    const d = Math.hypot(g.pos.x - n.x, g.pos.z - n.z); if (d > n.r) continue;
    if (n.soft && g.state === 'sleep' && d > 3) continue;
    g.lastSeen.set(n.x, H(n.x, n.z), n.z);
    g.detect = Math.max(g.detect, n.soft ? .4 : .55);
    if (g.state !== 'search') { if (g.state !== 'suspicious') sfx.huh(); g.state = 'suspicious'; g.susT = 0; }
    if (n.distract && !n.told) { n.told = true; toast('A guard heard it and goes to look', 'good'); }
  }
  for (const g of G.guards) {
    const r = g.rig;
    if (!g.active) continue;
    if (g.beast) { updateBeast(g, dt); continue; }
    if (g.dead) { if (g.mount) dropMount(g, dt); animateRig(r, { dead: true }, dt); r.root.position.copy(g.pos); r.root.rotation.y = g.yaw; continue; }
    if (g.stun > 0) g.stun -= dt;
    if (g.hitT > 0) g.hitT -= dt;
    if (g.blockT > 0) g.blockT -= dt;
    if (g.tokenCD > 0) g.tokenCD -= dt;
    let best = null, bs = 2;
    for (const e of t0) { if (Math.abs(e.pos.x - g.pos.x) > 40 || Math.abs(e.pos.z - g.pos.z) > 40) continue; const s = sees(g, e, vis.get(e)); if (s >= 0 && s < bs) { bs = s; best = e; } }
    if (best) {
      g.lastSeen.copy(best.pos); g.lostT = 0;
      if (g.state !== 'chase') g.target = best;
      const gain = (1.8 * (1 - bs) + .3) * (g.state === 'search' ? 1.5 : 1) * (g.state === 'sleep' ? .5 : 1) * (best === G.player && G.player.disguise ? disguiseMul(g) : 1);
      g.detect = Math.min(1, g.detect + dt * gain);
      if (g.state === 'sleep' && g.detect > .3) { g.state = 'suspicious'; g.susT = 0; sfx.huh(); }
    } else {
      g.lostT += dt;
      if (g.state === 'patrol' || g.state === 'chat' || (g.state === 'suspicious' && g.susT > 4)) g.detect = Math.max(0, g.detect - dt * .16);
    }
    if (g.state !== 'chase' && g.state !== 'sleep') for (const b of G.guards) {
      if (!b.dead || b.found || !b.active) continue;
      const bd = flatDist(g.pos, b.pos); if (bd > 13 || bd < .1) continue;
      const f = fwd(g);
      if ((f.x * (b.pos.x - g.pos.x) + f.z * (b.pos.z - g.pos.z)) / bd > .45 && los(g.pos.x, g.pos.y + 1.7, g.pos.z, b.pos.x, b.pos.y + .3, b.pos.z)) {
        b.found = true; g.vigilant = true; g.state = 'search'; g.searchT = 10; g.lastSeen.copy(b.pos); g.searchTarget = null; g.detect = Math.max(g.detect, .6);
        toast('A guard found a body!', 'bad'); sfx.huh();
      }
    }
    if (g.detect >= 1 && g.state !== 'chase') enterChase(g, g.target || G.player);
    else if ((g.state === 'patrol' || g.state === 'chat') && g.detect > .35) { g.state = 'suspicious'; g.susT = 0; sfx.huh(); }
    g.speed = 0;
    let guardPose = false;
    if (g.stun > 0) { }
    else if (g.state === 'patrol' || g.state === 'chat' || g.state === 'sleep') {
      if (g.state === 'sleep') { }
      else if (g.march) {
        const m = g.march, w = m.path[m.i];
        if (w && moveTo(g, w.x, w.z, m.speed, dt)) { m.i++; if (m.i >= m.path.length) { G.hooks.marchEnd?.(g); m.i = m.path.length - 1; } }
      }
      else if (g.wps.length === 1) {
        if (moveTo(g, g.wps[0].x, g.wps[0].z, 1.4, dt)) {
          if (g.state === 'chat') { const o = G.guards.find(x => x.gid === g.chatWith && !x.dead); if (o) faceTo(g, o.pos.x, o.pos.z, dt, 3); else g.state = 'patrol'; }
          else g.yaw = lerpAngle(g.yaw, g.baseYaw + Math.sin(G.time * .42 + g.ph) * 1.0, dt * 2);
        }
      } else if (g.wait > 0) { g.wait -= dt; g.yaw += Math.sin(G.time * 1.2 + g.ph) * dt * .9; }
      else { const w = g.wps[g.wpi]; if (moveTo(g, w.x, w.z, 1.6, dt)) { g.wpi = (g.wpi + 1) % g.wps.length; g.wait = 1.3 + Math.random() * 1.8; } }
    } else if (g.state === 'suspicious') {
      g.susT += dt;
      if (g.susT < 1.3) faceTo(g, g.lastSeen.x, g.lastSeen.z, dt, 4);
      else if (moveTo(g, g.lastSeen.x, g.lastSeen.z, 1.6, dt)) g.yaw += dt * 1.5;
      if (g.susT > 9 || (g.detect < .1 && g.susT > 2)) g.state = g.chatWith ? 'chat' : 'patrol';
    } else if (g.state === 'search') {
      g.searchT -= dt;
      if (!g.searchTarget || moveTo(g, g.searchTarget.x, g.searchTarget.z, 2.5, dt)) g.searchTarget = { x: g.lastSeen.x + (Math.random() - .5) * 12, z: g.lastSeen.z + (Math.random() - .5) * 12 };
      if (g.searchT <= 0) { g.state = 'patrol'; g.detect = .25; }
    } else if (g.state === 'chase') {
      if (G.bell && !G.alarm && !g.noBell && g.bellT > 0) { g.bellT -= dt; if (g.bellT <= 0) triggerAlarm(); }
      let t = g.target;
      if (!t || t.dead) { t = g.target = t0.slice().sort((a, b) => flatDist(a.pos, g.pos) - flatDist(b.pos, g.pos))[0] || null; }
      // switch to a closer ally attacking us
      if (t && Math.random() < dt * .5) { for (const a of G.allies) if (!a.dead && a.target === g && flatDist(a.pos, g.pos) < flatDist(t.pos, g.pos) - 1) { t = g.target = a; break; } }
      if (!t) { g.state = 'search'; g.searchT = 6; }
      else {
        const d = flatDist(g.pos, t.pos), seen = g.lostT === 0 || t !== G.player;
        guardPose = true;
        if (g.atk) { faceTo(g, t.pos.x, t.pos.z, dt, 5); guardAttack(g, t, dt); }
        else {
          if (g.atkCD > 0) g.atkCD -= dt;
          const isP = t === G.player, maxTok = g.type === 'boss' ? 9 : 2;
          if (isP && !g.token && d < 4 && (G.attackTokens < 2 || g.type === 'boss') && !(g.tokenCD > 0)) { g.token = true; G.attackTokens++; }
          if (isP && g.token && d > 6) { g.token = false; G.attackTokens--; }
          const canAttack = !isP || g.token;
          if (canAttack && d < g.reach && g.atkCD <= 0) { g.atk = { t: 0, dur: g.type === 'spear' ? 1.0 : g.type === 'boss' ? .8 : .9, hit: false }; faceTo(g, t.pos.x, t.pos.z, dt, 9); }
          else if (!canAttack && d < 5) {
            const ang = Math.atan2(g.pos.x - t.pos.x, g.pos.z - t.pos.z) + g.strafe * dt * .5;
            moveTo(g, t.pos.x + Math.sin(ang) * 3.4, t.pos.z + Math.cos(ang) * 3.4, 2.2, dt, false); faceTo(g, t.pos.x, t.pos.z, dt, 8);
          } else if (d > (canAttack ? g.reach * .8 : 3.4)) {
            const tx = seen ? t.pos.x : g.lastSeen.x, tz = seen ? t.pos.z : g.lastSeen.z;
            moveTo(g, tx, tz, d > 6 ? (t.riding ? 6.5 : 5.3) : 3.5, dt);
          } else faceTo(g, t.pos.x, t.pos.z, dt, 8);
        }
        if (g.lostT > 6 && !g.relentless) { g.state = 'search'; g.searchT = 9; g.searchTarget = null; g.detect = .6; if (g.token) { g.token = false; G.attackTokens--; } }
      }
    }
    animateRig(r, {
      speed: g.speed, attack: g.atk ? { kind: g.type === 'spear' ? 2 : (g.gid % 2 ? 0 : 1), p: g.atk.t / g.atk.dur } : null,
      block: g.blockT > 0, hit: g.hitT > 0 ? g.hitT / .3 : 0, guard: guardPose && !g.atk && g.blockT <= 0, torch: g.torch, carry: g.type === 'spear' ? 'spear' : null,
      crouch: g.state === 'sleep', lookX: g.stun > 0 ? Math.sin(G.time * 6) * .3 : 0
    }, dt);
    r.root.position.copy(g.pos); r.root.rotation.y = g.yaw;
    if (g.mount) drawMount(g, dt);
    if (g.state === 'sleep') r.root.position.y -= .25;
  }
  separate([...G.guards.filter(g => g.active), ...t0]);
}

// ===================== ALLIES =====================
// opts: { slot, mode: follow|assault|hold|guard, look, hero, extra (not part of your squad), hp, name, holdPos }
export function createAlly(name, i, x, z, opts = {}) {
  const look = opts.look || LOOKS.ally(i);
  const a = base('ally', look, x, z, { team: 0, name, hp: opts.hp || 80, maxHp: opts.hp || 80, slot: opts.slot || [0, -2], mode: opts.mode || 'follow', extra: !!opts.extra, hero: !!opts.hero, holdPos: opts.holdPos ? new THREE.Vector3(opts.holdPos[0], 0, opts.holdPos[1]) : null, target: null, yaw: opts.yaw || 0, holdYaw: opts.holdYaw, range: opts.range || 14 });
  G.allies.push(a); return a;
}
export function clearAllies(keepSquad = false) {
  for (let i = G.allies.length - 1; i >= 0; i--) { const a = G.allies[i]; if (keepSquad && a.squad) continue; removeEntity(a); G.allies.splice(i, 1); }
}
export function updateAllies(dt) {
  const p = G.player;
  for (const a of G.allies) {
    const r = a.rig;
    const far = flatDist(a.pos, p.pos);
    r.root.visible = far < 190;
    if (a.dead) { if (a.mount) dropMount(a, dt); animateRig(r, { dead: true }, dt); r.root.position.copy(a.pos); r.root.rotation.y = a.yaw; continue; }
    if (a.hitT > 0) a.hitT -= dt;
    if (a.atkCD > 0) a.atkCD -= dt;
    a.speed = 0; a.running = false; a.climbing = false;
    const cine = G.mode === 'cutscene' || G.mode === 'talk';
    const mode = cine ? 'idle' : a.squad ? G.squadMode : a.mode;
    let t = a.target && !a.target.dead ? a.target : null;
    if (!cine && (!t || Math.random() < dt)) {
      const rng = mode === 'assault' ? 220 : a.range; let bd = rng; t = null;
      for (const g of G.guards) {
        if (g.dead || !g.active) continue;
        if (mode !== 'assault' && g.state !== 'chase') continue;
        const d = flatDist(g.pos, a.pos); if (d < bd) { bd = d; t = g; }
      }
      a.target = t;
    }
    if (t && !cine && (mode !== 'hold' || flatDist(t.pos, a.pos) < 6)) {
      const d = flatDist(a.pos, t.pos);
      if (a.atk) {
        a.atk.t += dt; faceTo(a, t.pos.x, t.pos.z, dt, 8);
        if (!a.atk.hit && a.atk.t / a.atk.dur > .45) {
          a.atk.hit = true;
          if (d < 2.6) {
            if (t.state !== 'chase' && t.stun <= 0 && t.type !== 'boss') { kill(t, 'ally'); if (a.squad) addIzzat(10, a.name + ' takes him down'); }
            else if (Math.random() < (t.stun > 0 ? .9 : a.hero ? .6 : t.type === 'boss' ? .2 : .42)) { t.hp -= a.hero ? 2 : 1; t.hitT = .3; sfx.hit(); alertGuard(t, a); if (t.hp <= 0) kill(t, 'ally'); }
            else { sfx.clang(); t.blockT = .3; }
          }
        }
        if (a.atk.t >= a.atk.dur) { a.atk = null; a.atkCD = (a.hero ? .6 : 1) + Math.random() * .9; }
      } else if (d > 1.9) { moveTo(a, t.pos.x, t.pos.z, d > 5 ? 6.6 : 4, dt); a.running = d > 5; }
      else if (a.atkCD <= 0) a.atk = { kind: Math.floor(Math.random() * 3), t: 0, dur: .55, hit: false };
      else faceTo(a, t.pos.x, t.pos.z, dt, 8);
      a.crouch = false;
    } else if (mode === 'hold' || mode === 'guard') {
      if (!a.holdPos) a.holdPos = a.pos.clone();
      moveTo(a, a.holdPos.x, a.holdPos.z, 2.3, dt); a.crouch = mode === 'hold';
      if (a.holdYaw !== undefined && flatDist(a.pos, a.holdPos) < .8) faceTo(a, a.pos.x + Math.sin(a.holdYaw), a.pos.z + Math.cos(a.holdYaw), dt, 4);
    } else if (mode === 'follow') {
      const s = Math.sin(p.yaw), c = Math.cos(p.yaw), [ox, oz] = a.slot;
      const back = p.riding ? 1.8 : 1;
      const tx = p.pos.x + c * ox + s * oz * back, tz = p.pos.z - s * ox + c * oz * back;
      const d = Math.hypot(tx - a.pos.x, tz - a.pos.z);
      a.crouch = p.crouch;
      if (d > 45 && !G.guards.some(g => !g.dead && g.active && sees(g, a, 1) >= 0)) a.pos.set(tx, H(tx, tz), tz);
      else if (d > .6) { const sp = d > 7 ? (p.riding ? Math.max(7.6, p.speed) : 7.4) : d > 3 ? (p.crouch ? 3 : 5.2) : (p.crouch ? 2.3 : Math.max(2, p.speed)); moveTo(a, tx, tz, sp, dt); a.running = sp > 6; }
      else a.yaw = lerpAngle(a.yaw, p.yaw, dt * 3);
      const gg = grad(a.pos.x, a.pos.z); a.climbing = a.speed > 0 && Math.hypot(gg.x, gg.z) > 1;
    } else if (mode === 'assault' && a.rally) { moveTo(a, a.rally.x, a.rally.z, 5, dt); }
    else if (mode === 'travel' && a.travel) {
      // riders and messengers on the roads
      if (a.travel.i >= a.travel.pts.length) { a.travel.pts.reverse(); a.travel.i = 1; }
      const w = a.travel.pts[a.travel.i];
      if (Math.hypot(w[0] - a.pos.x, w[1] - a.pos.z) < 2.5) a.travel.i++; else moveTo(a, w[0], w[1], a.travel.sp, dt);
    } else if (mode === 'leave') {
      // going home: walk away from the player
      const ang = Math.atan2(a.pos.x - p.pos.x, a.pos.z - p.pos.z); moveTo(a, a.pos.x + Math.sin(ang) * 10, a.pos.z + Math.cos(ang) * 10, 5.5, dt); a.running = true;
    }
    animateRig(r, { speed: a.speed, crouch: a.crouch, climb: a.climbing, attack: a.atk ? { kind: a.atk.kind, p: a.atk.t / a.atk.dur } : null, hit: a.hitT > 0 ? a.hitT / .3 : 0, guard: !!t && !a.atk && !cine, carry: r.shield ? null : 'spear' }, dt);
    r.root.position.copy(a.pos); r.root.rotation.y = a.yaw;
    if (a.mount) drawMount(a, dt);
  }
}

export function updateActors(dt) {
  updatePlayer(dt);
  updateAllies(dt);
  updateProjectiles(dt);
  updateArrows(dt);
  updateGuards(dt);
  G.noises.length = 0;
}
