import * as THREE from 'three';
import { G, RANKS, saveProgress } from './state.js';
import { PI, TAU, clamp, lerp, sstep, wrap, rng, H, FORT, FORTS, SITES, OUTPOSTS, KHIND, gatePoint } from './util.js';
import { MAT, setBeacon, flagPole } from './world.js';
import { makeRig, animateRig, LOOKS, makeCow, animateCow } from './chars.js';
import { los } from './world.js';
import { initEquip, updateEquip, dismissArmyNow, removeDisguise, armySize } from './equip.js';
import { createPlayer, makeGuard, clearGuards, createAlly, clearAllies, alertGuard, kill, flatDist, ensureHorse, mountHorse, removeEntity, makeBeast } from './actors.js';
import { sfx, musicLevel } from './audio.js';
import { toast, addIzzat, subtitle, chapter } from './hud.js';
import { voiceDur, speak } from './voice.js';

const $ = id => document.getElementById(id);
const P = () => G.player;
const near = (x, z, r) => Math.hypot(P().pos.x - x, P().pos.z - z) < r;
const threatNear = r => G.guards.some(g => !g.dead && g.active && g.state === 'chase' && flatDist(g.pos, P().pos) < r);
const alive = tag => G.guards.filter(g => !g.dead && g.tag === tag);
const arc = (cx, cz, a, r) => [cx + Math.sin(a) * r, cz + Math.cos(a) * r];

// ---------------- prompt + hold-to-use ----------------
let promptText = null, promptProg = -1, holdT = {};
function prompt(t, p = -1) { if (!promptText) { promptText = t; promptProg = p; } }
function holdUse(key, x, z, r, secs, label, threatR = 8, onTick) {
  if (!near(x, z, r)) { holdT[key] = Math.max(0, (holdT[key] || 0) - G.dt); return false; }
  if (threatR && threatNear(threatR)) { prompt('Deal with the enemies first'); holdT[key] = Math.max(0, (holdT[key] || 0) - G.dt); return false; }
  if (G.keys.KeyE) holdT[key] = (holdT[key] || 0) + G.dt; else holdT[key] = Math.max(0, (holdT[key] || 0) - G.dt * .5);
  const t = holdT[key] / secs;
  prompt(G.keys.KeyE ? label[1] : 'Hold E · ' + label[0], t);
  onTick && onTick(clamp(t, 0, 1));
  if (t >= 1) { holdT[key] = 0; return true; }
  return false;
}
function tapUse(x, z, r, label) { if (!near(x, z, r)) return false; prompt('E · ' + label); return !!G.pressed.KeyE; }

// ---------------- cutscenes ----------------
let cs = null;
export function playCutscene(def) {
  // stretch the scene so every Marathi line has time to finish
  if (def.subs && def.subs.length) {
    let shift = 0; const D0 = def.dur;
    def.subs.forEach((sb, i) => {
      sb.t += shift; const need = voiceDur(sb.who, sb.text) + .6, nx = def.subs[i + 1];
      const gap = (nx ? nx.t + shift : D0 + shift) - sb.t; if (need > gap) shift += need - gap;
      sb.dur = Math.max(sb.dur || 4.4, need);
    });
    if (shift > 0) { const k = (D0 + shift) / D0; def.keys = def.keys.map(q => Object.assign({}, q, { t: q.t * k })); def.dur = D0 + shift; }
  }
  cs = Object.assign({ time: 0, fired: 0 }, def); G.mode = 'cutscene'; $('skip').style.display = 'block'; }
export function updateCutscene(dt) {
  if (!cs) return;
  cs.time += dt;
  if (G.pressed.Enter || G.pressed.Space || G.pressed.Escape || G.pressed.attack) { cs.time = cs.dur; cs.fired = cs.subs.length; subtitle(null, null); }
  const k = cs.keys; let i = 0; while (i < k.length - 2 && cs.time > k[i + 1].t) i++;
  const a = k[i], b = k[i + 1], u = sstep((cs.time - a.t) / (b.t - a.t));
  G.camera.position.set(lerp(a.pos[0], b.pos[0], u), lerp(a.pos[1], b.pos[1], u), lerp(a.pos[2], b.pos[2], u));
  G.camera.lookAt(lerp(a.look[0], b.look[0], u), lerp(a.look[1], b.look[1], u), lerp(a.look[2], b.look[2], u));
  while (cs.fired < cs.subs.length && cs.time >= cs.subs[cs.fired].t) { const s = cs.subs[cs.fired++]; subtitle(s.who, s.text, s.dur || 4.4); }
  if (cs.time >= cs.dur) { const done = cs.onEnd; cs = null; $('skip').style.display = 'none'; done && done(); }
}
export const inCutscene = () => !!cs;
// orbit shot around a place, with narration
function orbitShot(cx, cz, lines, onEnd, { r = 40, h = 22, dur } = {}) {
  const times = []; let tt = .5; for (const l of lines) { times.push(tt); tt += Math.max(4.4, voiceDur(l[0], l[1]) + .7); }
  const y = H(cx, cz), D = dur || Math.max(8, tt + .5);
  playCutscene({
    dur: D,
    keys: [{ t: 0, pos: [cx + r, y + h, cz + r * .3], look: [cx, y + 3, cz] }, { t: D / 2, pos: [cx - r * .2, y + h * .8, cz + r], look: [cx, y + 4, cz] }, { t: D, pos: [cx - r, y + h * 1.2, cz + r * .2], look: [cx, y + 3, cz] }],
    subs: lines.map((l, i) => ({ t: times[i], who: l[0], text: l[1], dur: Math.max(4.4, voiceDur(l[0], l[1]) + .5) })), onEnd,
  });
}

// ---------------- dialogue ----------------
let talk = null;
function startTalk(npc, lines, onEnd) { talk = { npc, lines, i: -1, t: 0, onEnd }; G.mode = 'talk'; nextLine(); }
function nextLine() {
  talk.i++; talk.t = 0;
  if (talk.i >= talk.lines.length) { const e = talk.onEnd; talk = null; subtitle(null, null); G.mode = 'play'; e && e(); return; }
  const [who, text] = talk.lines[talk.i]; talk.vd = voiceDur(who, text); speak(who, text); subtitle(who, G.touchMode ? text.replace('Press G', 'Tap Army').replace('press H', 'tap Horse').replace('Press H', 'Tap Horse') : text, 30, false); sfx.ui();
}
export function updateTalk(dt) {
  if (!talk) return;
  talk.t += dt;
  const n = talk.npc, p = P().pos, a = n.pos;
  const yaw = Math.atan2(a.x - p.x, a.z - p.z);
  P().yaw = yaw; n.yaw = yaw + PI; G.cam.yaw = yaw;
  const mx = (p.x + a.x) / 2, mz = (p.z + a.z) / 2, my = (p.y + a.y) / 2;
  const side = yaw + PI / 2 + (talk.i % 2 ? .35 : -.2);
  const want = new THREE.Vector3(mx + Math.sin(side) * 3.6, my + 1.85, mz + Math.cos(side) * 3.6);
  G.camera.position.lerp(want, 1 - Math.exp(-3 * dt)); G.camera.lookAt(mx, my + 1.45, mz);
  if ((G.pressed.KeyE || G.pressed.Space || G.pressed.Enter || G.pressed.attack) && talk.t > .3) nextLine();
  else if (talk.t > Math.max(8, (talk.vd || 0) + 1.2)) nextLine();
}

// ---------------- NPCs (mission givers, villagers) ----------------
function makeNpc(look, x, z, yaw = 0, name = '') {
  const rig = makeRig(look); G.scene.add(rig.root);
  const n = { rig, pos: new THREE.Vector3(x, H(x, z), z), yaw, name, home: [x, z], wander: 0 };
  G.npcs.push(n); return n;
}
function removeNpc(n) { G.scene.remove(n.rig.root); const i = G.npcs.indexOf(n); if (i >= 0) G.npcs.splice(i, 1); }
function updateNpcs(dt) {
  for (const n of G.npcs) {
    let sp = 0;
    if (n.villager && G.mode === 'play') {
      n.wander -= dt;
      if (n.wander <= 0) { n.wander = 3 + Math.random() * 5; n.goal = [n.home[0] + (Math.random() - .5) * 10, n.home[1] + (Math.random() - .5) * 10]; }
      if (n.goal) { const dx = n.goal[0] - n.pos.x, dz = n.goal[1] - n.pos.z, d = Math.hypot(dx, dz); if (d > .4) { sp = 1.2; n.pos.x += dx / d * sp * dt; n.pos.z += dz / d * sp * dt; n.pos.y = H(n.pos.x, n.pos.z); n.yaw = Math.atan2(dx, dz); } }
    }
    n.rig.root.visible = flatDist(n.pos, P().pos) < 150;
    if (n.runTo) { const dx = n.runTo[0] - n.pos.x, dz = n.runTo[1] - n.pos.z, d = Math.hypot(dx, dz); if (d > 3) { sp = 6; n.pos.x += dx / d * sp * dt; n.pos.z += dz / d * sp * dt; n.pos.y = H(n.pos.x, n.pos.z); n.yaw = Math.atan2(dx, dz); } }
    animateRig(n.rig, Object.assign({ speed: sp }, sp ? {} : n.pose || {}), dt); n.rig.root.position.copy(n.pos); n.rig.root.rotation.y = n.yaw;
  }
}

// ---------------- pickups ----------------
const pickups = [];
function makePickups() {
  for (const p of pickups) G.scene.remove(p.m);
  pickups.length = 0;
  const bundleMat = new THREE.MeshLambertMaterial({ color: 0xe8d8b0 }), stoneMat = new THREE.MeshLambertMaterial({ color: 0x8a8070, flatShading: true });
  const add = (kind, x, z) => {
    const m = new THREE.Group(), y = H(x, z);
    if (kind === 'food') { const b = new THREE.Mesh(new THREE.SphereGeometry(.22, 8, 6), bundleMat); b.scale.y = .6; m.add(b); const k = new THREE.Mesh(new THREE.ConeGeometry(.08, .16, 5), new THREE.MeshLambertMaterial({ color: 0xff8a1e })); k.position.y = .14; m.add(k); }
    else if (kind === 'arrows') { for (let i = 0; i < 7; i++) { const s = new THREE.Mesh(new THREE.CylinderGeometry(.012, .012, .8, 4), bundleMat); s.rotation.z = PI / 2 + (i - 3) * .04; s.position.set(0, .05 + (i % 2) * .03, (i - 3) * .025); m.add(s); } const tie = new THREE.Mesh(new THREE.TorusGeometry(.06, .015, 4, 8), new THREE.MeshLambertMaterial({ color: 0xff8a1e })); tie.rotation.y = PI / 2; tie.position.y = .06; m.add(tie); }
    else for (let i = 0; i < 5; i++) { const s = new THREE.Mesh(new THREE.DodecahedronGeometry(.08), stoneMat); s.position.set((i % 3 - 1) * .12, .06 + (i > 2 ? .1 : 0), (i % 2) * .1); m.add(s); }
    m.position.set(x, y + .12, z); G.scene.add(m);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: MAT.glow, color: kind === 'food' ? 0xffd27a : 0xbfd4ff, blending: THREE.AdditiveBlending, depthWrite: false, opacity: .35, transparent: true }));
    glow.scale.set(1.2, 1.2, 1); glow.position.y = .2; m.add(glow);
    pickups.push({ kind, x, z, m, taken: false });
  };
  const h = SITES.hub;
  add('food', h.x + 6, h.z + 4); add('stones', h.x + 2, h.z + 6); add('arrows', h.x - 2, h.z + 6); add('arrows', h.x + 10, h.z + 8);
  add('arrows', -2, 46); add('arrows', 3, -44); add('arrows', 270, 102); add('arrows', -306, -244); add('arrows', 186, 374); add('arrows', -406, 198); add('arrows', 64, -380); add('arrows', -130, -268);
  add('food', -6.5, -22.5); add('food', 11.5, 12.2); add('food', 2.6, 74); add('food', -3, 40.5); add('stones', -4, -46); add('stones', 6, 18);
  for (const o of OUTPOSTS) { add('food', o.x - 1, o.z + 4.5); add('arrows', o.x + 1.5, o.z + 13); }
  const K = KHIND; add('food', lerp(K.ax, K.bx, .86), K.az + 2); add('food', lerp(K.ax, K.bx, .9), K.az - 2); add('stones', lerp(K.ax, K.bx, .88), K.az + 1);
  add('stones', 205, 382); add('food', 198, 385);
  add('food', -400, 190); add('food', 70, -378); add('food', 75, -380); add('food', -150 + Math.sin(.427) * 26, -330 + Math.cos(.427) * 26);
}
function updatePickups(dt) {
  const p = P();
  for (const k of pickups) {
    if (k.taken) continue;
    k.m.rotation.y += dt;
    if (near(k.x, k.z, 1.7)) {
      if (k.kind === 'food') {
        prompt(p.hp >= 100 ? 'Bhakri (you are at full health)' : 'E · Eat bhakri (+35 health)');
        if (G.pressed.KeyE && p.hp < 100) { p.hp = Math.min(100, p.hp + 35); k.taken = true; k.m.visible = false; sfx.eat(); toast('+35 health', 'good'); k.respawn = 120; }
      } else if (k.kind === 'arrows') {
        prompt('E · Pick up arrows');
        if (G.pressed.KeyE) { p.arrows = Math.min(24, p.arrows + 8); k.taken = true; k.m.visible = false; sfx.ui(); toast('Arrows: ' + p.arrows, 'good'); k.respawn = 120; }
      } else {
        prompt('E · Pick up sling stones');
        if (G.pressed.KeyE) { p.stones = Math.min(10, p.stones + 4); k.taken = true; k.m.visible = false; sfx.ui(); toast('Sling stones: ' + p.stones, 'good'); k.respawn = 120; }
      }
    }
  }
  for (const k of pickups) if (k.taken && k.respawn !== undefined && !G.mission) { k.respawn -= dt; if (k.respawn <= 0) { k.taken = false; k.m.visible = true; } }
}

// ---------------- the squad ----------------
const SQUAD = [{ name: 'Sakharam', look: 0, slot: [-1.7, -1.9] }, { name: 'Yesaji', look: 2, slot: [1.7, -2.1] }];
function makeSquad() {
  for (const s of SQUAD) {
    const p = P(), ang = p.yaw + PI + (s.look ? .7 : -.7);
    const a = createAlly(s.name, s.look, p.pos.x + Math.sin(ang) * 2.2, p.pos.z + Math.cos(ang) * 2.2, { slot: s.slot, yaw: p.yaw });
    a.squad = true;
  }
}
const hero = (name, look, x, z, opts = {}) => createAlly(name, 0, x, z, Object.assign({ look, hero: true, extra: true, hp: 400 }, opts));
const men = (n, x, z, opts = {}, spread = 3) => { const out = []; for (let i = 0; i < n; i++) out.push(createAlly(['Kanhoji', 'Bapuji', 'Tukoji', 'Ranoji', 'Bhimaji', 'Santaji', 'Godaji', 'Mankoji', 'Suryaji', 'Hiroji', 'Dattaji', 'Malhari', 'Kondaji', 'Bahiroji'][i % 14], i + 1, x + (i % 4 - 1.5) * spread, z + Math.floor(i / 4) * spread, Object.assign({ extra: true }, opts))); return out; };

// ===================================================================
//                              MISSIONS
// ===================================================================
const TF = FORT.torna;
function tornaGuards() {
  const A = (a, r) => arc(0, 0, a, r), RW = TF.rw;
  return [
    { id: 1, type: 'sword', torch: true, wps: [[4.5, 4.5], [-4.5, 4.5], [-4.5, -4.5], [4.5, -4.5]] },
    { id: 2, type: 'officer', wps: [[3.3, -4]], yaw: PI * .8 },
    { id: 3, type: 'spear', wps: [[0, -21.5], [9, -19], [0, -21.5], [-9, -19]] },
    { id: 4, type: 'sword', torch: true, wps: [[-9, 13], [8, 13], [8, 3.5], [-9, 3.5]] },
    { id: 5, type: 'sword', wps: [[-1.6, -8.6]], yaw: PI / 2, chat: 6 },
    { id: 6, type: 'spear', wps: [[.6, -8.6]], yaw: -PI / 2, chat: 5 },
    { id: 7, type: 'sword', wps: [[-1.8, RW + 3.2]], yaw: 0 },
    { id: 8, type: 'spear', wps: [[1.8, RW + 3.2]], yaw: 0 },
    { id: 9, type: 'spear', torch: true, wps: [[0, 52], [0, 92]] },
    { id: 10, type: 'sword', wps: [A(PI - .55, 49), A(PI, 46.5), A(PI + .55, 49), A(PI, 46.5)] },
    { id: 11, type: 'sword', torch: true, wps: [A(1.25, 63), A(1.9, 64), A(2.45, 66)] },
    { id: 12, type: 'spear', wps: [A(-1.3, 61), A(-1.95, 62)] },
    { id: 13, type: 'sword', wps: [[12.6, 10.4]], yaw: -2.4, sleep: true },
    { id: 14, type: 'sword', torch: true, wps: [[-30, 112], [-14, 104], [-30, 112], [-36, 126]] },
    { id: 15, type: 'spear', wps: [[-3.5, RW - 4]], yaw: PI },
  ];
}
function spawn(defs, tag, fac) { defs.forEach((d, i) => { d.tag = tag; if (fac && !d.fac) d.fac = fac; if (!G.mission?.data.dead?.includes(d.id)) makeGuard(d, i); }); }

const MISSIONS = [
  // -------------------------------------------------- 1. TORNA
  {
    id: 'torna', title: 'Torna by Moonlight', year: 1646, place: 'Torna', rank: 1, time: 22.5, bell: true, stealthy: true, keepDead: true,
    giver: { name: 'Aaba', look: LOOKS.aaba, at: () => ({ x: SITES.hub.x + 1, z: SITES.hub.z + 2.5 }), hub: true },
    brief: [
      ['Aaba', 'Raje\'s orders, Raghoji. Torna must fly the bhagwa before sunrise.'],
      ['Aaba', 'His main force waits below the south path. But the gate is shut and watched.'],
      ['Aaba', 'Get inside, turn the winch and open the main gate for them. Then raise our flag.'],
      ['Aaba', 'Take Sakharam and Yesaji. Press G to make them hold still or follow you.'],
      ['Aaba', 'The north cliff is dark but steep. Start the climb with full stamina. And if a guard runs for the bell, cut him down first.'],
    ],
    bonuses: [{ id: 'bell', text: 'The bell never rings', pts: 250 }, { id: 'squad', text: 'Bring your squad home', pts: 100 }],
    setup(cp) {
      spawn(tornaGuards(), 'm', 'adil');
      TF.gateState = cp >= 3 ? 'open' : 'ajar'; TF.flag.set(0);
      makeSquad();
      if (cp >= 3) { this.raje(true); for (const g of alive('m')) alertGuard(g, P()); }
    },
    raje(near) {
      const g = gatePoint(TF, near ? 4 : 30);
      men(8, g.x, g.z, { mode: 'assault' }, 2.2);
    },
    stages: [
      { text: 'Reach the foot of Torna', at: () => ({ x: 0, z: 60 }), update: () => flatDist(P().pos, TF) < 78 },
      { text: 'Get inside: the guarded south gate, or the broken wall above the dark north cliff', cp: true, at: () => TF, update: () => flatDist(P().pos, TF) < TF.rw - 1.6 && P().pos.y > 38 },
      {
        text: 'Turn the winch by the gate to open it for Raje\'s men', cp: true, at: () => G.world.WINCH,
        update(dt) {
          const W = G.world.WINCH;
          const done = holdUse('winch', W.x, W.z, 2, 3, ['Turn the winch', 'Turning the winch…'], 8, () => { if (G.keys.KeyE) { G.world.winch.drum.rotation.x += dt * 4; G.world.winch.handle.rotation.x += dt * 4; } });
          if (done) {
            TF.gateState = 'open'; G.bell = false; sfx.creak(); setTimeout(() => sfx.horn(), 1200);
            addIzzat(150, 'Gate opened'); MISSIONS[0].raje(false);
            subtitle('Mavale', 'Har Har Mahadev! Raje\'s men are coming through!', 4);
            for (const g of alive('m')) if (flatDist(g.pos, TF) < 45) alertGuard(g, P());
          }
          return done;
        }
      },
      { text: 'Raise the bhagwa at the heart of the fort', cp: true, at: () => TF, update: () => raiseFlag(TF.flag, 'torna') },
    ],
    outro: ['torna', [['Mavale', 'Har Har Mahadev!'], ['', 'By sunrise the bhagwa flies over Torna. Raje names it Prachandagad, the mighty fort.'], ['', 'Gold found in its walls will pay for a new capital: Rajgad.']]],
    reward: () => { G.progress.horse = true; return 'Raje gifts you a horse. Press H to call it anywhere in free roam.'; },
  },
  // -------------------------------------------------- 2. PRATAPGAD
  {
    id: 'pratapgad', title: 'The Tiger\'s Claws', year: 1659, place: 'Pratapgad', rank: 2, time: 14.5, stealthy: true,
    giver: { name: 'Moropant Pingle', look: LOOKS.ally(1), at: () => ({ x: 372, z: -28 }) },
    brief: [
      ['Moropant Pingle', 'Afzal Khan has marched here with a huge army to crush Raje. Now he asks to meet him alone, below Pratapgad.'],
      ['Moropant Pingle', 'Raje knows the Khan\'s tricks. He goes wearing armour under his clothes, with the vaghnakh, the tiger claws, hidden in his fist.'],
      ['Moropant Pingle', 'Our men hide all over this jungle. When the cannon on Pratapgad fires, we fall on the Khan\'s camp below.'],
      ['Moropant Pingle', 'Until then, take your bow and silence their sentries one by one. Nobody must raise the alarm early.'],
    ],
    bonuses: [{ id: 'sentries', text: 'Silence 3 sentries before the signal', pts: 150 }],
    camp: { x: 416, z: -82 },
    setup(cp) {
      const c = this.camp;
      hero('Moropant Pingle', LOOKS.ally(1), 380, -40, { mode: 'hold', holdPos: [380, -40], hp: 400 });
      for (let i = 0; i < 8; i++) { const x = 368 + (i % 4) * 6, z = -36 - Math.floor(i / 4) * 6; createAlly('Mavala', i + 2, x, z, { extra: true, mode: 'hold', holdPos: [x, z], hp: 110 }); }
      const defs = []; let id = 1100;
      for (let i = 0; i < 4; i++) { const a = -.6 + i * .5; const [x, z] = arc(c.x, c.z, a + PI, 24); defs.push({ id: id++, type: i % 2 ? 'spear' : 'sword', wps: [[x, z]], yaw: a + PI, sentry: true }); }
      for (let i = 0; i < 10; i++) { const a = i / 10 * TAU, r = 6 + (i % 3) * 5; defs.push({ id: id++, type: i % 3 === 2 ? 'spear' : 'sword', torch: i % 4 === 0, wps: [arc(c.x, c.z, a, r), arc(c.x, c.z, a + .6, r + 2)] }); }
      defs.push({ id: id++, type: 'officer', name: 'Khan\'s commander', wps: [[c.x + 2, c.z - 3]], yaw: 0 }, { id: id++, type: 'officer', name: 'Camp captain', wps: [[c.x - 4, c.z + 4]], yaw: 1 });
      spawn(defs, 'm', 'adil');
      for (const g of G.guards) if (g.tag === 'm' && g.gid < 1104) g.sentry = true;
      if (cp >= 2) this.charge();
    },
    charge() {
      for (const a of G.allies) if (a.extra) a.mode = 'assault';
      for (const g of alive('m')) { alertGuard(g, P()); g.relentless = true; }
    },
    stages: [
      { text: 'Hide in the jungle with Moropant\'s men and crouch', at: () => ({ x: 378, z: -42 }), update: () => near(378, -42, 9) && P().crouch },
      {
        text: 'Silence the sentries quietly while you wait for the signal', cp: true, at: () => MISSIONS[1].camp,
        enter() { G.mission.data.t = 0; G.mission.data.line = 0; },
        update(dt) {
          const D = G.mission.data; D.t += dt;
          const L = [[8, '', 'Below the fort, in a fine tent, Afzal Khan opens his arms to embrace Raje...'], [17, '', '...and stabs at his back with a hidden dagger!'], [25, '', 'The armour holds. Raje strikes with the vaghnakh and tears into the giant Khan.'], [34, '', 'Boom! The cannon on Pratapgad. That is the signal!']];
          while (D.line < L.length && D.t >= L[D.line][0]) { const [, who, txt] = L[D.line++]; subtitle(who, txt, 6); if (D.line === 4) sfx.cannon(); }
          G.objText = `Silence the sentries quietly while you wait for the signal (${G.guards.filter(g => g.sentry && g.dead).length}/4 sentries down)`;
          const spotted = alive('m').some(g => g.state === 'chase');
          if (spotted && D.t < 34) { failBonus('sentries'); subtitle('Moropant Pingle', 'They have seen us! Attack now!', 3); return true; }
          if (D.t >= 36) { if (G.guards.filter(g => g.sentry && g.dead).length < 3) failBonus('sentries'); return true; }
          return false;
        }
      },
      {
        text: 'Destroy Afzal Khan\'s camp', cp: true, at: () => MISSIONS[1].camp,
        enter() { MISSIONS[1].charge(); subtitle('Moropant Pingle', 'Har Har Mahadev! Jai Bhavani!', 3); sfx.horn(); },
        update() { G.objText = `Destroy Afzal Khan's camp (${alive('m').length} enemies left)`; return alive('m').length === 0; }
      },
    ],
    outro: ['pratapgad', [['', 'Afzal Khan is dead, and his great camp below Pratapgad is broken.'], ['', 'All over the Sahyadri, the story spreads: the young Raje defeated a giant with tiger claws.']]],
  },
  // -------------------------------------------------- 2. JAWALI AMBUSH
  {
    id: 'jawali', title: 'Ambush in the Jawali Jungle', year: 1659, place: 'Jawali jungle', rank: 3, time: 5.2, timeRate: .012, stealthy: true,
    giver: { name: 'Netaji Palkar', look: LOOKS.ally(3), at: () => ({ x: 250, z: 40 }) },
    brief: [
      ['Netaji Palkar', 'Afzal Khan is dead, but what is left of his army is fleeing through Jawali before dawn, with their supply carts.'],
      ['Netaji Palkar', 'My men hide on the slope above the road. Join them and wait. The column will come down the road from the west, on your right.'],
      ['Netaji Palkar', 'Strike first, and we will fall on them like the monsoon. Their sardar must not escape to Bijapur.'],
    ],
    bonuses: [{ id: 'unseen', text: 'Strike before they see you', pts: 150 }],
    killZone: { x: 282, z: 72 },
    setup(cp) {
      // the hiding line runs along the slope SOUTH of the road, everyone facing the road
      const face = Math.atan2(.53, .85), line = [[254, 69], [261, 65], [268, 60], [281, 52], [288, 48], [295, 44]];
      hero('Netaji Palkar', LOOKS.ally(3), 274.5, 56, { mode: 'hold', holdPos: [274.5, 56], holdYaw: face, yaw: face });
      line.forEach(([x, z], i) => createAlly('Mavala', i + 1, x, z, { extra: true, mode: 'hold', holdPos: [x, z], holdYaw: face, yaw: face }));
      this.data().carts = [];
    },
    data: () => G.mission.data,
    column() {
      const path = [[120, 112], [220, 108], [330, 40], [420, -60], [424, -101]];
      const defs = [];
      for (let i = 0; i < 9; i++) {
        const off = i * 3.2, st = [120 - off, 112 + (i % 2 ? .8 : -.8)];
        defs.push({ id: 200 + i, type: i === 4 ? 'officer' : i % 3 === 1 ? 'spear' : 'sword', torch: i % 3 === 0, wps: [st], march: { path, speed: 1.9 }, noBell: true, name: i === 4 ? 'the sardar' : undefined, hp: i === 4 ? 7 : undefined });
      }
      spawn(defs, 'm', 'adil');
      G.mission.data.sardar = G.guards.find(g => g.gid === 204);
      // supply carts follow the column
      const D = G.mission.data; D.carts = [];
      for (const lead of [202, 206]) {
        const g = new THREE.Group(), body = new THREE.Mesh(new THREE.BoxGeometry(1.4, .7, 2.4), MAT.wood); body.position.y = .9; g.add(body);
        const load = new THREE.Mesh(new THREE.BoxGeometry(1.2, .6, 2), MAT.hay); load.position.y = 1.5; g.add(load);
        for (const [x, z] of [[-.8, .7], [.8, .7], [-.8, -.7], [.8, -.7]]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(.42, .42, .12, 10), MAT.plainWood); w.rotation.z = PI / 2; w.position.set(x, .42, z); g.add(w); }
        g.traverse(o => o.castShadow = true); G.scene.add(g);
        D.carts.push({ g, lead: G.guards.find(x => x.gid === lead) });
      }
    },
    cleanup() { for (const c of G.mission.data.carts || []) G.scene.remove(c.g); },
    tick(dt) {
      for (const c of G.mission.data.carts || []) { const l = c.lead; if (!l) continue; if (!l.dead) { const back = 2.2; c.g.position.set(l.pos.x - Math.sin(l.yaw) * back, H(l.pos.x, l.pos.z), l.pos.z - Math.cos(l.yaw) * back); c.g.rotation.y = l.yaw; } }
    },
    stages: [
      { text: 'Join Netaji\'s men on the slope above the road and crouch', at: () => ({ x: 276, z: 58 }), update: () => near(276, 58, 9) && P().crouch },
      {
        text: 'Wait for the column to reach the bend, then strike first', cp: true, at: () => { const s = G.mission.data.sardar; return s && !s.dead && flatDist(s.pos, MISSIONS[2].killZone) > 25 ? s.pos : MISSIONS[2].killZone; },
        enter() {
          MISSIONS[2].column();
          // turn the player and camera to face the road, looking up the road toward the column
          const yaw = Math.atan2(.53, .85) - .8; P().yaw = yaw; G.cam.yaw = yaw; G.cam.pitch = .25;
          toast('The column is coming down the road from your right. Stay low.', 'good');
        },
        update() {
          const D = G.mission.data, s = D.sardar, kz = MISSIONS[2].killZone;
          if (!D.hinted && s && flatDist(s.pos, kz) < 22) { D.hinted = true; toast('Now! Strike!', 'good'); sfx.horn(); }
          const spotted = alive('m').some(g => g.state === 'chase'), struck = G.guards.some(g => g.tag === 'm' && (g.dead || g.hitT > 0));
          if (spotted && !struck) failBonus('unseen');
          if (spotted || struck) {
            for (const a of G.allies) if (a.extra) a.mode = 'assault';
            for (const g of alive('m')) { if (g !== s) { alertGuard(g, P()); g.relentless = true; g.march = null; } }
            if (s && !s.dead) { s.march.speed = 5.4; s.state = 'patrol'; s.detect = 0; s.flee = true; }
            subtitle('Netaji Palkar', 'Now! Har Har Mahadev!', 3);
            return true;
          }
          return false;
        }
      },
      {
        text: 'Defeat the column. The sardar is running for Pratapgad: catch him!', at: () => { const s = G.mission.data.sardar; return s && !s.dead ? s.pos : MISSIONS[2].killZone; },
        update() {
          const s = G.mission.data.sardar;
          if (s && !s.dead && s.flee) { s.state = 'patrol'; s.detect = 0; if (flatDist(s.pos, P().pos) < 3) { s.flee = false; alertGuard(s, P()); s.march = null; } }
          return alive('m').length === 0;
        }
      },
    ],
    hooks: { marchEnd(g) { if (g === G.mission.data.sardar && !g.dead) failMission('The sardar escaped to Bijapur with the news.'); } },
    outro: ['jawali', [['', 'The last of Afzal Khan\'s army is destroyed in the Jawali jungle.'], ['', 'Its horses, guns and treasure now serve Swarajya.']]],
  },
  // -------------------------------------------------- 3. PAVAN KHIND
  {
    id: 'khind', title: 'The Pass of Ghod Khind', year: 1660, place: 'Pavan Khind', rank: 4, time: 21,
    giver: { name: 'Baji Prabhu Deshpande', look: LOOKS.baji, at: () => ({ x: -300, z: -246 }) },
    brief: [
      ['Baji Prabhu', 'Raje has broken out of the siege of Panhala. He rides for Vishalgad tonight.'],
      ['Baji Prabhu', 'Siddi Jauhar\'s soldiers are right behind him. This narrow khind is the only way through.'],
      ['Baji Prabhu', 'We hold it, three hundred against thousands, until we hear five cannon shots from Vishalgad.'],
      ['Baji Prabhu', 'Not one of them passes, Raghoji. Not one.'],
    ],
    bonuses: [{ id: 'hp', text: 'Finish with more than half your health', pts: 100 }],
    setup(cp) {
      const L = G.world.khindLine;
      hero('Baji Prabhu', LOOKS.baji, L.x - 1.5, L.z, { mode: 'guard', holdPos: [L.x - 1.5, L.z], hp: 900, range: 10 });
      [[-1.5, 2.2], [-1.5, -2.2], [1, 3.5], [1, -3.5], [1.5, 0]].forEach(([dx, dz], i) => createAlly('Bandal mavala', i + 1, L.x + dx, L.z + dz, { extra: true, mode: 'guard', holdPos: [L.x + dx, L.z + dz], range: 9, hp: 120 }));
      G.mission.data.t = 0; G.mission.data.wave = 0;
    },
    waves: [[3, 4], [28, 5], [55, 6, 1], [82, 6, 1], [110, 7, 1], [138, 8, 2]],
    stages: [
      { text: 'Take your place at the barricade beside Baji Prabhu', at: () => G.world.khindLine, update: () => near(G.world.khindLine.x, G.world.khindLine.z, 5) },
      {
        text: 'Hold the khind until the cannon signal', cp: true, at: () => ({ x: KHIND.ax + 20, z: KHIND.az }),
        enter() { G.mission.data.t = 0; G.mission.data.wave = 0; sfx.drums(); },
        update(dt) {
          const D = G.mission.data, W = MISSIONS[3].waves;
          D.t += dt;
          const left = Math.max(0, 170 - D.t);
          G.objText = `Hold the khind until the cannon signal · ${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`;
          while (D.wave < W.length && D.t >= W[D.wave][0]) {
            const [, n, off] = W[D.wave++], defs = [];
            for (let i = 0; i < n; i++) defs.push({ id: 300 + D.wave * 10 + i, type: i < (off || 0) ? 'officer' : i % 3 === 2 ? 'spear' : 'sword', fac: 'siddi', torch: i === 0, wps: [[KHIND.ax + 6 + Math.floor(i / 3) * 3, KHIND.az + (i % 3 - 1) * 2.2]], state: 'chase', noBell: true });
            spawn(defs, 'm', 'siddi'); for (const g of alive('m')) g.relentless = true;
            toast(D.wave === W.length ? 'The last and biggest wave!' : 'Siddi Jauhar\'s men are charging!', 'bad'); sfx.drums();
          }
          if (D.t >= 170 && !D.cannons) { D.cannons = 1; for (let k = 0; k < 5; k++) setTimeout(() => sfx.cannon(), k * 900); subtitle('Baji Prabhu', 'Five shots! Raje has reached Vishalgad!', 5); }
          return D.cannons && D.t > 175;
        }
      },
    ],
    finish() { if (P().hp <= 50) failBonus('hp'); },
    outro: ['khind', [['', 'Five cannon shots from Vishalgad. Raje is safe.'], ['', 'Baji Prabhu Deshpande held the pass to his last breath.'], ['', 'From that night, Ghod Khind is called Pavan Khind: the sacred pass.']]],
  },
  // -------------------------------------------------- 4. LAL MAHAL
  {
    id: 'lalmahal', title: 'Night Raid on Lal Mahal', year: 1663, place: 'Lal Mahal, Pune', rank: 5, time: 1, bell: true, stealthy: true, keepDead: true,
    giver: { name: 'Bahirji Naik', look: LOOKS.ally(1), at: () => ({ x: 190, z: 372 }) },
    brief: [
      ['Bahirji Naik', 'Shaista Khan has taken Raje\'s own childhood home, Lal Mahal, and fills Pune with his army.'],
      ['Bahirji Naik', 'Tonight Raje strikes at the Khan himself. You go first, alone and unseen.'],
      ['Bahirji Naik', 'Cross the camp to the small kitchen door on the far side of the walls. If the drums sound, the raid is lost.'],
      ['Bahirji Naik', 'Once inside, break into the haveli. Then run, and don\'t stop.'],
    ],
    bonuses: [{ id: 'clean', text: 'No one is killed on the way in', pts: 150 }],
    setup(cp) {
      const p = SITES.pune, f = FORT.lalmahal, r = rng(91), defs = [];
      let id = 400;
      for (let i = 0; i < 9; i++) {
        const a0 = i / 9 * TAU + r() * .4, rr = 45 + r() * 60, w = [];
        for (let k = 0; k < 3; k++) w.push(arc(p.x, p.z, a0 + k * .25, rr + (k % 2) * 8));
        defs.push({ id: id++, type: i % 3 ? 'sword' : 'spear', torch: i % 2 === 0, wps: w });
      }
      for (let i = 0; i < 7; i++) defs.push({ id: id++, type: 'spear', torch: i % 2 === 0, wps: [arc(p.x, p.z, i / 7 * TAU + .3, 28 + r() * 40)], yaw: r() * TAU });
      const k = gatePoint(f, 3, f.gaps[1][0]), g = gatePoint(f, 3, f.gate);
      defs.push({ id: id++, type: 'sword', wps: [[k.x + 2, k.z + 1]], sleep: true });
      defs.push({ id: id++, type: 'officer', torch: true, wps: [[g.x + 1.6, g.z]], yaw: f.gate });
      defs.push({ id: id++, type: 'spear', torch: true, wps: [[g.x - 1.6, g.z]], yaw: f.gate });
      for (let i = 0; i < 3; i++) { const a = f.gate + PI * .5 + i * PI * .5; defs.push({ id: id++, type: 'sword', wps: [arc(f.x, f.z, a, 11), arc(f.x, f.z, a + .7, 11)] }); }
      spawn(defs, 'm', 'mughal');
      if (cp >= 2) this.escape();
    },
    escape() {
      const p = SITES.pune, defs = [];
      for (let i = 0; i < 10; i++) defs.push({ id: 480 + i, type: i % 3 ? 'sword' : 'spear', fac: 'mughal', torch: i % 2 === 0, wps: [arc(p.x, p.z, i / 10 * TAU, 60 + (i % 3) * 20)], state: 'chase', noBell: true });
      spawn(defs, 'm2', 'mughal'); for (const g of alive('m2')) g.relentless = true;
      G.bell = false; G.alarm = true;
    },
    stages: [
      { text: 'Slip through the Mughal camp to the kitchen door of Lal Mahal', at: () => G.world.kitchenDoor, update: () => flatDist(P().pos, FORT.lalmahal) < FORT.lalmahal.rw - 1.5 },
      { text: 'Break into the haveli', cp: true, at: () => G.world.haveliDoor, update: () => holdUse('haveli', G.world.haveliDoor.x, G.world.haveliDoor.z, 2.2, 3, ['Break in', 'Breaking in…'], 7) },
      {
        text: 'Escape! Get out of the camp', cp: true, at: () => ({ x: 105, z: 335 }),
        enter() { subtitle('', 'Shaista Khan escapes through a window, wounded by Raje\'s sword. The camp wakes in panic!', 5); sfx.drums(); if (!G.mission.data.escaped) MISSIONS[4].escape(); },
        update: () => flatDist(P().pos, SITES.pune) > 175,
      },
    ],
    hooks: {
      alarm() { if (G.mission.stage < 2) failMission('The drums are beating. The camp is awake and the raid has failed.'); },
      guardDown(g, how) { if (G.mission.stage < 2) failBonus('clean'); },
    },
    outro: ['pune', [['', 'Shaista Khan flees Pune in shame. The great Mughal general was beaten in his own bedroom.'], ['', 'All of the Deccan now speaks of Raje\'s daring.']]],
  },
  // -------------------------------------------------- 5. SINHAGAD
  {
    id: 'sinhagad', title: 'The Lion of Sinhagad', year: 1670, place: 'Sinhagad', rank: 6, time: 2.5, keepDead: true,
    giver: { name: 'Tanaji Malusare', look: LOOKS.tanaji, at: () => { const f = FORT.sinhagad, a = -1.67, r = f.rp + f.cliffW + 14; return { x: f.x + Math.sin(a) * r, z: f.z + Math.cos(a) * r }; } },
    brief: [
      ['Tanaji Malusare', 'Kondhana must be ours again. Udaybhan Rathod holds it for the Mughals.'],
      ['Tanaji Malusare', 'My son\'s wedding can wait. First Kondhana, then the wedding.'],
      ['Tanaji Malusare', 'We climb the Kalyan cliff tonight, where no guard expects anyone. Stay close to me.'],
    ],
    bonuses: [{ id: 'fast', text: 'Take the fort in under 6 minutes', pts: 120 }],
    setup(cp) {
      const f = FORT.sinhagad, s = this.giver.at();
      if (cp < 3) {
        const t = hero('Tanaji Malusare', LOOKS.tanaji, s.x + 1, s.z + 1, { mode: 'follow', slot: [-1.5, -1.5], hp: 500 }); G.mission.data.tanaji = t;
        men(6, s.x - 2, s.z + 2, { mode: 'follow' }, 1.6).forEach((m, i) => { m.slot = [(i % 3 - 1) * 2, -3 - Math.floor(i / 3) * 2]; });
      }
      const defs = []; let id = 500;
      for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, rr = 8 + (i % 3) * 5; defs.push({ id: id++, type: i % 3 === 2 ? 'spear' : 'sword', torch: i % 2 === 0, wps: [arc(f.x, f.z, a, rr), arc(f.x, f.z, a + .5, rr + 2)] }); }
      defs.push({ id: id++, type: 'sword', torch: true, wps: [arc(f.x, f.z, -1.67, f.rw - 3)], yaw: -1.67 });
      if (cp < 3) spawn(defs, 'm', 'mughal');
      if (cp >= 1) for (const g of alive('m')) { alertGuard(g, P()); g.relentless = true; }
      G.mission.data.t = G.mission.data.t || 0;
    },
    boss() {
      const f = FORT.sinhagad;
      spawn([{ id: 590, type: 'boss', name: 'Udaybhan Rathod', hp: 16, wps: [[f.x, f.z - 10]], state: 'chase', noBell: true }], 'boss', 'mughal');
      for (const g of alive('boss')) { g.relentless = true; g.vigilant = true; }
    },
    tick(dt) { G.mission.data.t = (G.mission.data.t || 0) + dt; },
    stages: [
      { text: 'Climb the Kalyan cliff with Tanaji and his men', at: () => gatePoint(FORT.sinhagad, -2, -1.67), update: () => flatDist(P().pos, FORT.sinhagad) < FORT.sinhagad.rw - 1.5 },
      { text: 'Fight through the fort', cp: true, at: () => FORT.sinhagad, enter() { for (const g of alive('m')) { alertGuard(g, P()); g.relentless = true; } subtitle('Tanaji Malusare', 'Har Har Mahadev!', 3); }, update: () => alive('m').length <= 2 },
      {
        text: 'Defeat Udaybhan Rathod', cp: true, at: () => FORT.sinhagad,
        enter() { MISSIONS[5].boss(); subtitle('Udaybhan', 'Who dares climb my fort?', 3); },
        update() {
          const D = G.mission.data, b = alive('boss')[0];
          if (b && b.hp <= 8 && !D.fell) {
            D.fell = true; if (D.tanaji && !D.tanaji.dead) kill(D.tanaji);
            subtitle('', 'Tanaji has fallen! The mavale waver. Fight on for him, Raghoji!', 5); sfx.drums();
          }
          return !b && G.guards.some(g => g.tag === 'boss');
        }
      },
      { text: 'Raise the bhagwa over Sinhagad', cp: true, at: () => FORT.sinhagad, update: () => raiseFlag(FORT.sinhagad.flag, 'sinhagad') },
    ],
    finish() { if (G.mission.data.t >= 360) failBonus('fast'); },
    outro: ['sinhagad', [['', 'The fort is won, but Tanaji Malusare is gone.'], ['Raje', '"Gad aala, pan Sinha gela." The fort came, but the lion went.'], ['', 'From that day Kondhana is called Sinhagad: the Lion\'s fort.']]],
  },
  // -------------------------------------------------- 6. SALHER
  {
    id: 'salher', title: 'The Battle of Salher', year: 1672, place: 'Salher', rank: 7, time: 9.5,
    giver: { name: 'Prataprao Gujar', look: LOOKS.ally(5), at: () => ({ x: 70, z: -376 }) },
    brief: [
      ['Prataprao Gujar', 'The Mughals have sent a great army to the plain below Salher.'],
      ['Prataprao Gujar', 'Today we don\'t hide in the hills. Today we meet them in the open field.'],
      ['Prataprao Gujar', 'Break their three commanders and the whole army will run. Lead the charge with me.'],
    ],
    bonuses: [{ id: 'army', text: 'Lose fewer than 6 of your men', pts: 150 }],
    setup(cp) {
      const s = SITES.salher, start = { x: 70, z: -388 };
      G.mission.data.army = [hero('Prataprao Gujar', LOOKS.ally(5), start.x, start.z, { mode: 'guard', holdPos: [start.x, start.z], hp: 500 }), ...men(12, start.x - 9, start.z - 4, { mode: 'guard', hp: 110 }, 2.4)];
      for (const a of G.mission.data.army) a.holdPos = a.pos.clone();
      G.mission.data.cmd = 0; G.mission.data.wave = 0;
      if (cp >= 1) this.charge();
    },
    charge() { for (const a of G.mission.data.army) a.mode = 'assault'; this.wave(); },
    wave() {
      const D = G.mission.data, s = SITES.salher, w = D.wave++, defs = [];
      const n = [8, 9, 10][w];
      for (let i = 0; i < n; i++) defs.push({ id: 600 + w * 20 + i, type: i % 3 === 2 ? 'spear' : 'sword', fac: 'mughal', torch: i % 4 === 0, wps: [[s.x - 16 + (i % 6) * 6, s.z - 80 - Math.floor(i / 6) * 4]], state: 'chase', noBell: true });
      defs.push(w < 2 ? { id: 600 + w * 20 + 19, type: 'officer', fac: 'mughal', name: ['Commander Muhkam Singh', 'Commander Bahlol'][w], hp: 8, wps: [[s.x, s.z - 92]], state: 'chase', noBell: true, cmd: true }
        : { id: 659, type: 'boss', fac: 'mughal', name: 'Ikhlas Khan', hp: 16, wps: [[s.x, s.z - 95]], state: 'chase', noBell: true, cmd: true });
      spawn(defs, 'm', 'mughal');
      for (const g of alive('m')) g.relentless = true;
      G.guards.filter(g => g.gid === defs[defs.length - 1].id).forEach(g => { g.cmd = true; });
      toast(w === 2 ? 'Ikhlas Khan leads the last charge!' : 'A Mughal wave charges!', 'bad'); sfx.drums();
    },
    stages: [
      { text: 'Join Prataprao\'s army at the north edge of the plain', at: () => ({ x: 70, z: -388 }), update: () => near(70, -388, 9) },
      {
        text: 'Defeat the three Mughal commanders', cp: true, at: () => { const c = G.guards.find(g => g.cmd && !g.dead); return c ? c.pos : SITES.salher; },
        enter() { MISSIONS[6].charge(); subtitle('Prataprao Gujar', 'Charge! Har Har Mahadev!', 3); sfx.horn(); },
        update() {
          const D = G.mission.data, cmdsDead = G.guards.filter(g => g.cmd && g.dead).length;
          G.objText = `Defeat the three Mughal commanders (${cmdsDead}/3)`;
          if (D.wave < 3 && (cmdsDead >= D.wave || alive('m').length < 4)) MISSIONS[6].wave();
          return cmdsDead >= 3 && D.wave >= 3;
        }
      },
    ],
    finish() { if (G.mission.data.army.filter(a => a.dead).length >= 6) failBonus('army'); },
    outro: ['salher', [['', 'The Mughal army breaks and runs from the field of Salher.'], ['', 'It is the greatest open battle Swarajya has ever won. Prataprao Gujar becomes Sarnobat, and you stand beside him.']]],
  },
  // -------------------------------------------------- 7. RAIGAD
  {
    id: 'raigad', title: 'Dawn over Raigad', year: 1674, place: 'Raigad', rank: 8, time: 3.6, timeRate: .022,
    giver: { name: 'Hambirrao Mohite', look: LOOKS.ally(6), at: () => gatePoint(FORT.raigad, -5) },
    brief: [
      ['Hambirrao Mohite', 'In three days Raje will be crowned Chhatrapati here at Raigad. Every eye in Hindustan watches.'],
      ['Hambirrao Mohite', 'Our spies say the Siddi will try a night attack up the main path, to shame us before the coronation.'],
      ['Hambirrao Mohite', 'You command the gate tonight, Raghoji. Hold it until dawn.'],
    ],
    bonuses: [{ id: 'gate', text: 'No raider gets inside the walls', pts: 200 }],
    setup(cp) {
      const f = FORT.raigad, g = gatePoint(f, -4);
      hero('Hambirrao Mohite', LOOKS.ally(6), g.x, g.z, { mode: 'guard', holdPos: [g.x, g.z], hp: 500, range: 12 });
      for (let i = 0; i < 8; i++) { const a = f.gate + (i % 4 - 1.5) * .05, rr = f.rw + (i < 4 ? 3 : -3); const x = f.x + Math.sin(a) * rr, z = f.z + Math.cos(a) * rr; createAlly('Defender', i, x, z, { extra: true, mode: 'guard', holdPos: [x, z], hp: 110, range: 12 }); }
      f.gateState = 'open'; G.mission.data.t = 0; G.mission.data.wave = 0;
    },
    stages: [
      { text: 'Take command at Raigad\'s main gate', at: () => gatePoint(FORT.raigad, 4), update: () => near(gatePoint(FORT.raigad, 4).x, gatePoint(FORT.raigad, 4).z, 7) },
      {
        text: 'Hold the gate until dawn', cp: true, at: () => gatePoint(FORT.raigad, 30),
        enter() { G.mission.data.t = 0; G.mission.data.wave = 0; },
        update(dt) {
          const D = G.mission.data, f = FORT.raigad; D.t += dt;
          const times = [2, 30, 58, 86];
          if (D.wave < 4 && D.t >= times[D.wave]) {
            const w = D.wave++, defs = [], n = 6 + w * 2;
            for (let i = 0; i < n; i++) { const p = gatePoint(f, 55 + Math.floor(i / 4) * 3); defs.push({ id: 700 + w * 20 + i, type: w === 3 && i === 0 ? 'boss' : i < w ? 'officer' : i % 3 === 2 ? 'spear' : 'sword', name: w === 3 && i === 0 ? 'Siddi raid leader' : undefined, fac: 'siddi', torch: i % 3 === 0, wps: [[p.x + (i % 4 - 1.5) * 2, p.z]], state: 'chase', noBell: true }); }
            spawn(defs, 'm', 'siddi'); for (const g of alive('m')) g.relentless = true;
            toast(w === 3 ? 'The last raid, with their leader!' : 'Siddi raiders on the path!', 'bad'); sfx.drums();
          }
          if (alive('m').some(g => flatDist(g.pos, f) < f.rw - 3)) failBonus('gate');
          G.objText = `Hold the gate until dawn · wave ${D.wave} of 4`;
          return D.wave >= 4 && alive('m').length === 0;
        }
      },
    ],
    outro: ['raigad', [['', 'June 1674. At Raigad, with the sun rising over the Sahyadri, Shivaji Maharaj is crowned Chhatrapati.'], ['', 'Swarajya is now a kingdom, with its own throne, its own coins and its own calendar.'], ['', 'And Raghoji, the boy from Maval who climbed Torna by moonlight, is named Sarsenapati of Swarajya.']]],
  },
];
export const MISSION_LIST = MISSIONS;

// ---------------- flag raising ----------------
function raiseFlag(fp, key) {
  const done = holdUse('flag' + key, fp.x, fp.z, 3.6, 4, ['Lower their flag and raise the bhagwa', 'Raising the bhagwa…'], 9, t => fp.set(t));
  return done;
}

// ---------------- bonuses ----------------
function failBonus(id) { const b = G.mission?.bonus[id]; if (b && b.state !== 'fail') { b.state = 'fail'; } }
function completeBonus(id) { const b = G.mission?.bonus[id]; if (b && b.state !== 'fail') b.state = 'done'; }

// ---------------- mission flow ----------------
let giver = null;
function placeGiver() {
  if (giver && giver !== G.world.aaba) removeNpc(giver);
  giver = null;
  const def = MISSIONS[G.progress.done];
  if (!def) { setBeacon(null); return; }
  const at = def.giver.at();
  if (def.giver.hub && G.world.aaba) { giver = G.world.aaba; setBeacon(at); return; }
  giver = makeNpc(def.giver.look, at.x, at.z, 0, def.giver.name);
  setBeacon(at);
}
function cleanupMission() {
  const m = G.mission; if (!m) return;
  m.def.cleanup && m.def.cleanup();
  for (let i = G.guards.length - 1; i >= 0; i--) { const g = G.guards[i]; if (g.tag && !g.tag.startsWith('o:')) { removeEntity(g); G.guards.splice(i, 1); } }
  clearAllies(); G.attackTokens = 0;
  G.hooks.marchEnd = null; G.hooks.guardDown = null; G.hooks.mAlarm = null;
}
function startMission(def, cp = 0, dead = []) {
  abandonAdventure(); dismissArmyNow(); removeDisguise(); G.objHint = '';
  if (!cp) setTimeout(() => chapter(def.year + ' · ' + def.place, def.title, def.stages[0].text), 600);
  cleanupMission();
  const first = !G.mission || G.mission.def !== def;
  G.mission = G.mission && G.mission.def === def ? Object.assign(G.mission, { stage: cp, data: { dead: def.keepDead ? dead : [] } }) : { def, stage: cp, cp, data: { dead: [] }, bonus: Object.fromEntries((def.bonuses || []).map(b => [b.id, { ...b, state: 'ok' }])), saved: null };
  G.bell = !!def.bell; G.alarm = false; $('alarm').style.display = 'none';
  if (def.time !== undefined) G.tod = def.time;
  if (first) { G.stats = { silent: 0, kills: 0, parries: 0, stones: 0, lostAllies: 0 }; G.mission.startIzzat = G.izzat; G.mission.time = 0; }
  if (P().riding) mountHorse(false);
  if (G.horse) G.horse.rig.root.visible = false;
  setBeacon(null);
  def.setup(cp);
  G.hooks.marchEnd = def.hooks?.marchEnd || null;
  G.hooks.guardDown = def.hooks?.guardDown || null;
  G.hooks.mAlarm = def.hooks?.alarm || null;
  const st = def.stages[cp]; st.enter && st.enter();
  if (first) saveCp();
  G.mode = 'play';
}
function saveCp() {
  const m = G.mission, p = P();
  m.saved = { dead: G.guards.filter(g => g.dead && g.tag === 'm').map(g => g.gid), stage: m.stage, x: p.pos.x, z: p.pos.z, yaw: p.yaw, izzat: G.izzat, stats: { ...G.stats }, bonus: JSON.parse(JSON.stringify(m.bonus)), data: { t: m.data.t } };
}
export function retryCheckpoint() {
  const m = G.mission; if (!m) return respawnFree();
  const s = m.saved;
  $('dead').style.display = 'none';
  createPlayer(s.x, s.z, s.yaw); G.cam.yaw = s.yaw; G.cam.pitch = .3;
  G.izzat = s.izzat; $('izzat').textContent = G.izzat; G.stats = { ...s.stats }; m.bonus = JSON.parse(JSON.stringify(s.bonus));
  startMission(m.def, s.stage, s.dead);
  if (s.data.t !== undefined) G.mission.data.t = s.data.t;
}
export function abandonMission() {
  if (!G.mission) return;
  G.izzat = G.mission.startIzzat; $('izzat').textContent = G.izzat;
  cleanupMission(); G.mission = null; G.bell = false; G.alarm = false; $('alarm').style.display = 'none';
  FORT.torna.gateState = 'ajar';
  enterFreeRoam();
}
export function failMission(reason) {
  removeDisguise();
  if (G.mode !== 'play') return;
  G.mode = 'dead';
  setTimeout(() => {
    try { document.exitPointerLock(); } catch (e) { }
    $('deadTitle').textContent = 'पराभव'; $('deadSub').textContent = 'Mission failed'; $('deadText').textContent = reason;
    $('deadCp').textContent = 'Retry from checkpoint'; $('deadRestart').textContent = 'Leave the mission';
    $('dead').style.display = 'grid';
  }, 900);
}
export function onPlayerDied() {
  G.mode = 'dead';
  setTimeout(() => {
    try { document.exitPointerLock(); } catch (e) { }
    $('deadTitle').textContent = 'वीरगती'; $('deadSub').textContent = G.mission ? 'You fell at ' + G.mission.def.place : 'You fell in battle';
    $('deadText').textContent = 'Stay in the dark, use the sling to pull guards away, and block just as a strike lands to parry it.';
    $('deadCp').textContent = G.mission ? 'Retry from checkpoint' : 'Wake up in the village';
    $('deadRestart').textContent = G.mission ? 'Leave the mission' : 'Wake up in the village';
    $('dead').style.display = 'grid';
  }, 1500);
}
export function onAlarm() {
  $('alarm').style.display = 'block';
  if (G.hooks.mAlarm) { G.hooks.mAlarm(); return; }
  failBonus('bell');
  toast('The bell! The whole fort is awake', 'bad');
  if (G.mission?.def.id === 'torna') {
    TF.gateState = 'shut';
    const defs = []; for (let i = 0; i < 6; i++) defs.push({ id: 100 + i, type: i % 3 === 0 ? 'spear' : 'sword', torch: i % 2 === 0, wps: [[-4 + i * 1.6, -9.5]], state: 'chase', vigilant: true });
    spawn(defs, 'm', 'adil');
  }
}
function winMission() {
  removeDisguise();
  const m = G.mission, def = m.def;
  G.mode = 'won';
  def.finish && def.finish();
  if (def.id === 'torna') { if (G.alarm) failBonus('bell'); if (G.stats.lostAllies > 0) failBonus('squad'); }
  for (const b of Object.values(m.bonus)) if (b.state === 'ok') b.state = 'done';
  addIzzat(300, def.title + ' complete');
  for (const b of Object.values(m.bonus)) if (b.state === 'done') addIzzat(b.pts, b.text);
  for (const g of G.guards) if (!g.dead && g.tag && !g.tag.startsWith('o:')) { g.stun = 99; g.atk = null; }
  sfx.win();
  const [site, lines] = def.outro, c = site === 'torna' ? FORT.torna : site === 'sinhagad' ? FORT.sinhagad : site === 'raigad' ? FORT.raigad : site === 'pune' ? SITES.pune : site === 'khind' ? G.world.khindLine : site === 'jawali' ? MISSIONS[2].killZone : site === 'pratapgad' ? MISSIONS[1].camp : SITES[site];
  setTimeout(() => orbitShot(c.x, c.z, lines, () => showRankUp()), 900);
}
function showRankUp() {
  const m = G.mission, def = m.def;
  G.progress.done = Math.max(G.progress.done, MISSIONS.indexOf(def) + 1);
  const reward = def.reward ? def.reward() : '';
  G.progress.best[def.id] = Math.max(G.progress.best[def.id] || 0, G.izzat - m.startIzzat);
  saveProgress();
  cleanupMission(); G.mission = null; G.bell = false; G.alarm = false; $('alarm').style.display = 'none';
  G.mode = 'end'; sfx.rankup();
  try { document.exitPointerLock(); } catch (e) { }
  const rank = RANKS[G.progress.done], last = G.progress.done >= MISSIONS.length;
  $('endTitle').textContent = last ? 'सरसेनापती' : 'विजय';
  $('endSub').textContent = `${def.title} complete. You are now ${rank}.`;
  const s = G.stats, rows = [['Silent takedowns', s.silent], ['Enemies defeated', s.kills], ['Perfect parries', s.parries], ...Object.values(m.bonus).map(b => [b.text, b.state === 'done' ? '+' + b.pts : 'missed']), ['Izzat now', G.izzat]];
  $('endText').textContent = (last ? 'You rose from a village mavala to the commander-in-chief of Swarajya. The campaign is complete. Free roam stays open: capture every outpost.' : 'Raje is pleased. ') + (reward ? ' ' + reward : '') + (last ? '' : ` Next: ${MISSIONS[G.progress.done].title} at ${MISSIONS[G.progress.done].place}.`);
  const box = $('endStats'); box.innerHTML = '';
  for (const [a, b] of rows) { const x = document.createElement('span'), y = document.createElement('span'); x.textContent = a; y.textContent = b; box.append(x, y); }
  $('againBtn').textContent = 'Continue';
  $('hud').style.display = 'none'; $('end').style.display = 'grid';
}
export function continueAfterEnd() {
  $('end').style.display = 'none'; $('hud').style.display = 'block';
  if (FORT.torna.gateState !== 'open' && G.progress.done >= 1) FORT.torna.gateState = 'open';
  enterFreeRoam(); G.mode = 'play';
}

// ---------------- free roam ----------------
export function enterFreeRoam() {
  G.mission = null; G.bell = false; G.mode = 'play';
  for (const f of FORTS) if (f.flag) f.flag.set(capturedFort(f.id) ? 1 : 0);
  if (G.progress.done >= 1) FORT.torna.gateState = 'open';
  spawnOutposts();
  placeGiver();
  placeAdvGivers();
}
function capturedFort(id) { const i = MISSIONS.findIndex(m => m.id === id); return i >= 0 && G.progress.done > i; }
function spawnOutposts() {
  for (let i = G.guards.length - 1; i >= 0; i--) { const g = G.guards[i]; if (g.tag && g.tag.startsWith('o:')) { removeEntity(g); G.guards.splice(i, 1); } }
  OUTPOSTS.forEach((o, k) => {
    const taken = G.progress.outposts.includes(o.id);
    o.flag.set(taken ? 1 : 0);
    if (taken) return;
    const fac = k % 2 ? 'mughal' : 'adil';
    const defs = [
      { id: 900 + k * 10, type: 'sword', torch: true, wps: [[o.x - 5, o.z + 5], [o.x + 5, o.z + 5], [o.x + 5, o.z - 5], [o.x - 5, o.z - 5]] },
      { id: 901 + k * 10, type: 'spear', wps: [[o.x + 2, o.z + 9.5]], yaw: Math.atan2(SITES.hub.x - o.x, SITES.hub.z - o.z) },
      { id: 902 + k * 10, type: 'sword', wps: [[o.x - 1, o.z + 1.5]], sleep: true },
      { id: 903 + k * 10, type: k > 2 ? 'officer' : 'sword', wps: [[o.x + 1.5, o.z - 4.5]], yaw: PI },
    ];
    if (k >= 3) defs.push({ id: 904 + k * 10, type: 'spear', torch: true, wps: [[o.x - 14, o.z], [o.x, o.z - 14], [o.x + 14, o.z], [o.x, o.z + 14]] });
    defs.forEach((d, i) => { d.tag = 'o:' + o.id; d.fac = fac; d.noBell = true; makeGuard(d, i); });
  });
}
function updateOutposts() {
  for (const o of OUTPOSTS) {
    if (G.progress.outposts.includes(o.id)) continue;
    if (!near(o.x, o.z, 30)) continue;
    const left = G.guards.filter(g => g.tag === 'o:' + o.id && !g.dead).length;
    if (left > 0) { if (near(o.flag.x, o.flag.z, 3)) prompt(`Defeat the guards first (${left} left)`); continue; }
    if (holdUse('o' + o.id, o.flag.x, o.flag.z, 3, 3, ['Raise the bhagwa over ' + o.name, 'Raising the bhagwa…'], 0, t => o.flag.set(t))) {
      G.progress.outposts.push(o.id); addIzzat(150, o.name + ' captured'); sfx.rankup(); saveProgress();
      toast(`Outposts captured: ${G.progress.outposts.length}/${OUTPOSTS.length}`, 'good');
    }
  }
}
export function respawnFree() {
  $('dead').style.display = 'none';
  if (G.mission) abandonMission();
  abandonAdventure();
  const h = SITES.hub;
  createPlayer(h.x + 3, h.z + 7, PI);
  G.izzat = Math.max(0, G.izzat - 30); $('izzat').textContent = G.izzat;
  enterFreeRoam();
}

// ---------------- setup of the whole game ----------------
export function startGame(fresh) {
  clearGuards(); clearAllies();
  for (const n of [...G.npcs]) removeNpc(n);
  adv = null; raid = null; advNpcs = []; for (const t of G.targets || []) G.scene.remove(t.m); G.targets = [];
  const h = SITES.hub;
  createPlayer(h.x + 3, h.z + 8, PI);
  G.cam.yaw = P().yaw; G.cam.pitch = .3;
  // villagers and Aaba at the chowk
  G.world.aaba = makeNpc(LOOKS.aaba, h.x + 1, h.z + 2.5, 1, 'Aaba');
  for (let i = 0; i < 5; i++) { const n = makeNpc(LOOKS.villager(i), h.x + [-10, 9, -4, 14, -14][i], h.z + [4, -4, -10, 8, -2][i], i, 'Villager'); n.villager = true; }
  makePickups(); makeVillageLife(); initEquip();
  $('izzat').textContent = G.izzat;
  if (G.progress.horse) { const s = G.world.stable; ensureHorse(s.x, s.z); }
  enterFreeRoam();
  $('hud').style.display = 'block';
  if (fresh) introCutscene(); else { G.mode = 'play'; toast('Welcome back, ' + RANKS[G.progress.done] + ' Raghoji', 'good'); }
}
function introCutscene() {
  const h = SITES.hub, hy = H(h.x, h.z);
  playCutscene({
    dur: 24,
    keys: [
      { t: 0, pos: [70, 78, -95], look: [0, 40, 0] },
      { t: 7, pos: [-55, 66, -70], look: [0, 42, 0] },
      { t: 13, pos: [-40, 60, 120], look: [h.x, hy + 4, h.z] },
      { t: 19, pos: [h.x + 12, hy + 6, h.z + 14], look: [h.x, hy + 1.5, h.z] },
      { t: 24, pos: [h.x + 9, hy + 3.5, h.z + 11], look: [h.x + 1, hy + 1.4, h.z + 2] },
    ],
    subs: [
      { t: .6, who: '', text: '1646. The Sahyadri hills, under foreign rule.' },
      { t: 5, who: '', text: 'A young Shivaji Raje dreams of Swarajya: rule by our own people.' },
      { t: 9.5, who: '', text: 'Torna, Sinhagad, Raigad... every fort on these hills will one day fly the bhagwa.' },
      { t: 14, who: '', text: 'In the village of Maval, a shepherd\'s son named Raghoji is about to join that dream.' },
      { t: 19.5, who: 'Aaba', text: 'Raghoji! Come here, son. Raje has sent word.', dur: 3.5 },
    ],
    onEnd: () => { G.mode = 'play'; },
  });
}

// ---------------- per frame ----------------
export function updateMission(dt) {
  G.dt = dt;
  updateNpcs(dt);
  if (G.mode !== 'play') { $('prompt').style.display = 'none'; G.promptOn = false; return; }
  promptText = null; promptProg = -1;
  const m = G.mission;
  if (m) {
    m.time += dt;
    const def = m.def, st = def.stages[m.stage];
    G.objText = st.text;
    def.tick && def.tick(dt);
    if (st.update(dt)) {
      if (G.mode !== 'play') return;
      m.stage++;
      if (m.stage >= def.stages.length) { winMission(); return; }
      const ns = def.stages[m.stage];
      ns.enter && ns.enter();
      if (ns.cp) { saveCp(); toast('Checkpoint', 'good'); sfx.checkpoint(); }
      else toast('New objective', 'good');
    }
  } else {
    const next = MISSIONS[G.progress.done];
    G.objText = next ? `Next mission: ${next.title}. Find ${next.giver.name} at ${next.giver.hub ? 'Maval village' : next.place} (follow the saffron light).` : `Swarajya is free. Outposts captured: ${G.progress.outposts.length}/${OUTPOSTS.length}`;
    if (giver && tapUse(giver.pos.x, giver.pos.z, 3.2, 'Talk to ' + giver.name)) {
      const def = next;
      startTalk(giver, def.brief, () => { if (giver !== G.world.aaba) removeNpc(giver); giver = null; startMission(def, 0); toast(def.year + ' · ' + def.title, 'good'); });
    }
    const aaba = G.world.aaba;
    if (aaba && (!giver || giver.name !== 'Aaba') && tapUse(aaba.pos.x, aaba.pos.z, 3, 'Talk to Aaba')) {
      startTalk(aaba, [['Aaba', next ? `Raje needs you at ${next.place}. ${next.giver.name} is waiting. Follow the saffron light.` : 'All of Swarajya sings of you, Sarsenapati.'], ['Aaba', 'Villagers with a ! over their heads need your help too: contests, hunts and rescues. And watch the roads for bandits.'], ['Aaba', G.touchMode ? 'Tap Map to see the whole land, and Horse to call your horse.' : 'Press M for the map. Press H to call your horse, once Raje has given you one.']]);
    }
    // rest at home
    const home = { x: SITES.hub.x - 14, z: SITES.hub.z - 7.6 };
    const dayNow = G.tod > 6 && G.tod < 18;
    if (tapUse(home.x, home.z, 2.2, `Rest at home: heal, save and sleep until ${dayNow ? 'night' : 'morning'}`)) { G.tod = dayNow ? 20.5 : 7; removeDisguise(); if (P().fireArrows !== undefined) P().fireArrows = Math.max(P().fireArrows, 6); P().hp = 100; P().stones = Math.max(P().stones, 6); P().arrows = Math.max(P().arrows, 12); saveProgress(); sfx.checkpoint(); toast(`You slept until ${dayNow ? 'night' : 'morning'}. Progress saved.`, 'good'); }
    updateOutposts();
    updateAdventures(dt);
  }
  updateVillageLife(dt);
  // horse
  const h = G.horse;
  if (h && h.rig.root.visible && !P().riding && flatDist(h.pos, P().pos) < 2.6 && !promptText) { prompt('E · Ride the horse'); if (G.pressed.KeyE) mountHorse(true); }
  else if (P().riding && !promptText) { prompt('E · Get off the horse'); if (G.pressed.KeyE) mountHorse(false); }
  updatePickups(dt);
  // squad orders
  // equipment actions win over the soft 'defeat the guards' style hints
  if (promptText && /^(Defeat the guards|Deal with|Bhakri \()/.test(promptText)) promptText = null;
  updateEquip(dt, { prompt, holdUse, hasPrompt: () => !!promptText });
  if (G.mission && G.pressed.KeyG && G.allies.some(a => a.squad && !a.dead)) { G.squadMode = G.squadMode === 'follow' ? 'hold' : 'follow'; toast(G.squadMode === 'hold' ? 'Squad: hold here and stay low' : 'Squad: follow me', 'good'); sfx.ui(); }
  // prompt ui
  G.promptOn = !!promptText && !/^(Bhakri \(|Deal with|Defeat the guards)/.test(promptText);
  const pr = $('prompt');
  if (promptText) { pr.style.display = 'block'; $('promptText').textContent = G.touchMode ? promptText.replace('Hold E', 'Hold Use').replace('E · ', 'Use · ') : promptText; $('prog').style.display = promptProg >= 0 ? 'block' : 'none'; $('prog').firstElementChild.style.width = clamp(promptProg * 100, 0, 100) + '%'; }
  else pr.style.display = 'none';
  // music
  const pp = P().pos;
  const chasing = G.guards.some(g => !g.dead && g.active && g.state === 'chase' && flatDist(g.pos, pp) < 30);
  const sus = G.guards.some(g => !g.dead && g.active && (g.state === 'suspicious' || g.state === 'search') && flatDist(g.pos, pp) < 30);
  musicLevel(.55, chasing ? (G.alarm || !G.bell ? 1 : .7) : sus ? .25 : 0);
}
export function objectiveTarget() {
  const m = G.mission;
  if (m) return m.def.stages[m.stage]?.at?.();
  const t = advTarget(); if (t) return t;
  return giver ? giver.pos : null;
}
export function bonusList() { return G.mission ? Object.values(G.mission.bonus) : []; }

// ======================================================================
// SIDE ADVENTURES: contests, rides, hunts, rescues and roadside raids
// ======================================================================
const ADV_LOOKS = {
  bahirji: { cloth: 0x4a3a2a, pants: 0xcfc5ad, pagadi: 0x7a1f1f, sash: 0xd4a02a, weapon: 'talwar', beard: 'full', scale: 1.02 },
  harkara: { cloth: 0xe8dcc0, pants: 0xddd2b8, pagadi: 0xff8a1e, sash: 0xff8a1e, weapon: 'talwar', beard: true },
  ganpat: { cloth: 0x9a6a4a, pants: 0xd8cfb8, pagadi: 0xffffff, sash: 0x7a1f1f, beard: 'full', scale: .96 },
  sakhu: { cloth: 0x8a2a4a, pants: 0x8a2a4a, pagadi: 0x8a2a4a, sash: 0xd4a02a, scale: .92 },
  trader: { cloth: 0xe0d0a0, pants: 0xd8cfb8, pagadi: 0xe8c040, sash: 0x7a1f1f, beard: 'full' },
  captive: { cloth: 0xc4b08a, pants: 0xd8cfb8, pagadi: 0xffffff, sash: 0x7a1f1f, beard: true },
};
let advNpcs = [], adv = null, cows = [], greetT = 0, banditT = 160, lastBellHour = -1;
const A = () => (G.progress.adv = G.progress.adv || {});
function bangTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  x.fillStyle = 'rgba(20,12,4,.8)'; x.beginPath(); x.arc(32, 32, 28, 0, TAU); x.fill();
  x.strokeStyle = '#ffc46b'; x.lineWidth = 4; x.stroke();
  x.fillStyle = '#ffc46b'; x.font = 'bold 42px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('!', 32, 34);
  return new THREE.CanvasTexture(c);
}
let BANG = null;
const ADVS = [
  {
    id: 'archery', title: 'Bahirji\'s archery contest', who: 'Bahirji Naik', look: 'bahirji', off: [18, 10], need: () => G.progress.done >= 1,
    talk: [['Bahirji Naik', 'Ha! So you are the one who took Torna. Let us see how good your eye is.'], ['Bahirji Naik', 'Five straw targets, some of them moving. You get 45 seconds and 10 arrows. Hit four and my own war bow is yours.']],
    start(a) {
      const g = a.npc.pos; a.shoot = { x: g.x + 1.5, z: g.z };
      let ang = 0, best = -1;
      for (let k = 0; k < 24 && best < 0; k++) {
        const t = k / 24 * TAU; let ok = true;
        for (const d of [14, 20, 26, 32, 38]) { const tx = a.shoot.x + Math.sin(t) * d, tz = a.shoot.z + Math.cos(t) * d; if (Math.abs(H(tx, tz) - H(a.shoot.x, a.shoot.z)) > 6 || !los(a.shoot.x, H(a.shoot.x, a.shoot.z) + 1.6, a.shoot.z, tx, H(tx, tz) + 1.2, tz)) { ok = false; break; } }
        if (ok) { best = t; }
      }
      ang = best < 0 ? 0 : best; a.ang = ang;
      G.targets = [];
      const straw = new THREE.MeshLambertMaterial({ color: 0xd8b85a }), red = new THREE.MeshLambertMaterial({ color: 0xb2242a }), wood = new THREE.MeshLambertMaterial({ color: 0x5a3a22 });
      [14, 20, 26, 32, 38].forEach((d, i) => {
        const side = (i - 2) * 3.2, x = a.shoot.x + Math.sin(ang) * d + Math.cos(ang) * side, z = a.shoot.z + Math.cos(ang) * d - Math.sin(ang) * side;
        const m = new THREE.Group(); const post = new THREE.Mesh(new THREE.CylinderGeometry(.06, .06, 1.3, 5), wood); post.position.y = .65; m.add(post);
        const disc = new THREE.Group(); disc.position.y = 1.25; m.add(disc);
        const s = new THREE.Mesh(new THREE.CylinderGeometry(.5, .5, .16, 16), straw); s.rotation.x = PI / 2; disc.add(s);
        const b = new THREE.Mesh(new THREE.CylinderGeometry(.18, .18, .17, 12), red); b.rotation.x = PI / 2; disc.add(b);
        m.traverse(o => { if (o.isMesh) o.castShadow = true; });
        m.position.set(x, H(x, z), z); m.rotation.y = ang + PI; G.scene.add(m);
        G.targets.push({ isTarget: true, pos: new THREE.Vector3(x, H(x, z), z), base: [x, z], m, disc, dead: false, moving: i >= 3, ph: i });
      });
      a.time = 45; a.hits = 0; a.keepArrows = P().arrows; P().arrows = 10; a.started = false;
      // a glowing ring marks where to stand
      a.ring = new THREE.Mesh(new THREE.RingGeometry(1.6, 2, 32).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: .8, fog: false })); a.ring.position.set(a.shoot.x, H(a.shoot.x, a.shoot.z) + .08, a.shoot.z); G.scene.add(a.ring);
      G.hooks.targetHit = t => { if (t.dead || !a.started) return; t.dead = true; a.hits++; sfx.thud(); toast(`Hit! ${a.hits}/5`, 'good'); };
    },
    at: a => a.started ? G.targets.find(t => !t.dead)?.pos : a.shoot,
    hint: a => !a.started ? 'Walk into the glowing ring next to Bahirji. The contest starts when you step in.' : (G.touchMode ? 'Hold Aim+Shoot, slide onto a straw target, lift to shoot.' : 'Hold right-click to aim, click to shoot.') + ' Lead the moving ones a little.',
    area: null,
    update(a, dt) {
      if (!a.started) { G.objText = 'Stand at the shooting mark next to Bahirji'; a.ring.material.opacity = .55 + Math.sin(G.clock * 4) * .3; if (near(a.shoot.x, a.shoot.z, 3)) { a.started = true; a.ring.visible = false; subtitle('Bahirji Naik', 'Begin! Hold aim, and lead the moving ones.', 3); sfx.horn(); if (P().weapon !== 'bow') { P().weapon = 'bow'; } } return; }
      a.time -= dt;
      for (const t of G.targets) {
        if (t.moving && !t.dead) { const s = Math.sin(G.clock * 1.4 + t.ph) * 4; t.pos.set(t.base[0] + Math.cos(a.ang) * s, t.pos.y, t.base[1] - Math.sin(a.ang) * s); t.m.position.x = t.pos.x; t.m.position.z = t.pos.z; }
        if (t.dead) t.disc.rotation.x = lerp(t.disc.rotation.x, -PI / 2, .15);
      }
      G.objText = `Archery contest: ${a.hits}/5 hits, ${Math.ceil(a.time)} s, ${P().arrows} arrows left (need 4)`;
      if (a.hits >= 4) return 'win';
      if (a.time <= 0 || (P().arrows <= 0 && !G.arrows.some(r => !r.stuck))) return 'fail';
    },
    win(a) { G.progress.bowUp = true; addIzzat(150, 'Archery contest won'); subtitle('Bahirji Naik', 'Shabaas! Take my war bow. Its arrows strike twice as hard.', 5); },
    fail() { subtitle('Bahirji Naik', 'Not bad, but not good enough. Come back and try again.', 4); },
    end(a) { if (a.ring) G.scene.remove(a.ring); for (const t of G.targets || []) G.scene.remove(t.m); G.targets = []; G.hooks.targetHit = null; P().arrows = Math.max(P().arrows, a.keepArrows || 12); },
  },
  {
    id: 'letter', title: 'Raje\'s urgent letter', who: 'Harkara Mahadji', look: 'harkara', off: [10, -14], need: () => G.progress.horse,
    talk: [['Harkara Mahadji', 'A letter from the Pune spies! The enemy moves tonight. It must reach Raje at Raigad before the sun moves a hand\'s width.'], ['Harkara Mahadji', 'My horse is lame. Take it and ride! Pass every signal fire on the road, or you will be too late.']],
    start(a) {
      const pts = [[-130, 80], [-150, -40], [-120, -150], [-108, -237], [-135.5, -297.9]];
      a.rings = pts.map(([x, z], i) => {
        const r = new THREE.Mesh(new THREE.TorusGeometry(3.2, .18, 8, 28), new THREE.MeshBasicMaterial({ color: i === pts.length - 1 ? 0xffd27a : 0xff8a1e, transparent: true, opacity: .85, fog: false }));
        r.position.set(x, H(x, z) + 3.4, z); G.scene.add(r); return { x, z, r };
      });
      a.i = 0; a.time = 115;
      if (!P().riding) { callHorseQuiet(); }
    },
    at: a => a.rings[a.i],
    hint: () => (P().riding ? 'Gallop' : (G.touchMode ? 'Tap Horse to call your horse, then ride' : 'Press H to call your horse, E to mount, Shift to gallop')) + ' through each glowing ring. Every ring adds 6 seconds.',
    update(a, dt) {
      a.time -= dt;
      const r = a.rings[a.i]; r.r.rotation.y += dt;
      for (const q of a.rings) q.r.lookAt(G.camera.position.x, q.r.position.y, G.camera.position.z);
      G.objText = `Ride to Raigad: signal fire ${a.i + 1}/${a.rings.length} · ${Math.ceil(a.time)} s left`;
      if (near(r.x, r.z, 7)) { G.scene.remove(r.r); a.i++; sfx.checkpoint(); a.time += a.i < a.rings.length ? 6 : 0; if (a.i >= a.rings.length) return 'win'; }
      if (a.time <= 0) return 'fail';
    },
    win() { addIzzat(200, 'The letter reached Raje in time'); subtitle('', 'Raje reads the letter and smiles. Because of you, the army moves before the enemy does.', 5); },
    fail() { subtitle('Harkara Mahadji', 'Too late... the enemy has moved. Come back to me and try again.', 4); },
    end(a) { for (const q of a.rings || []) G.scene.remove(q.r); },
  },
  {
    id: 'tiger', title: 'The man-eater of Kumbhe forest', who: 'Ganpat the shepherd', look: 'ganpat', off: [-18, 16], need: () => G.progress.done >= 2,
    talk: [['Ganpat the shepherd', 'Raghoji, save us! A man-eating tiger lives in the Kumbhe forest, west of the village. It took my goats, and last week a woodcutter.'], ['Ganpat the shepherd', 'It is fast, and it pounces. Use your bow from far away, and roll aside when it leaps. Hunt it best by day.']],
    start(a) { a.tiger = makeBeast(-205, 118, { hp: 14, name: 'Man-eater of Kumbhe', tag: 'adv' }); },
    at: a => a.tiger.state === 'chase' ? null : { x: -205, z: 118 },
    hint: a => a.tiger.state === 'chase' ? 'It is coming! Roll (' + (G.touchMode ? 'Roll' : 'F') + ') sideways when it leaps, then strike or shoot. Fire arrows work well.' : 'Search the orange circle on the map. Go by day if you can; crouch to get close, or shoot from far.',
    area: a => a.tiger.state === 'chase' ? null : { x: -205, z: 118, r: 30 },
    update(a) { G.objText = a.tiger.state === 'chase' ? 'Kill the man-eater! Roll (F) away from its pounce' : 'Hunt the man-eater in the Kumbhe forest'; if (a.tiger.dead) return 'win'; },
    win() { addIzzat(250, 'The man-eater is dead'); subtitle('', 'The man-eater is dead. Ganpat\'s village can sleep again. They will sing of you for years.', 5); },
    end(a) { if (a.tiger) setTimeout(() => { const i = G.guards.indexOf(a.tiger); if (i >= 0) { removeEntity(a.tiger); G.guards.splice(i, 1); } }, 20000); },
  },
  {
    id: 'captive', title: 'Sakhubai\'s son', who: 'Sakhubai', look: 'sakhu', off: [-6, 13], need: () => G.progress.done >= 3,
    talk: [['Sakhubai', 'Raghoji... the Khan\'s men took my son Tukaram. They keep him tied at the Koyna ford camp, to make him work for them.'], ['Sakhubai', 'If they see you coming, they may hurt him. Please, bring him home.']],
    start(a) {
      const o = OUTPOSTS[2]; a.o = o;
      if (G.progress.outposts.includes(o.id)) { a.easy = true; }
      const c = makeNpc(ADV_LOOKS.captive, o.x + 3.5, o.z - 1.5, PI, 'Tukaram'); c.pose = { crouch: true }; a.cap = c; advNpcs.push(c);
    },
    at: a => a.freed ? { x: SITES.hub.x - 6, z: SITES.hub.z + 13 } : a.cap.pos,
    hint: a => a.freed ? 'Tukaram runs home. Go back to Sakhubai in the village.' : 'He is tied up at the Koyna ford camp. Silence or drive off the guards, then hold ' + (G.touchMode ? 'Use' : 'E') + ' next to him to cut the ropes. A rope or a disguise can help you get in.',
    update(a) {
      const c = a.cap;
      if (!a.freed) {
        const close = G.guards.filter(g => g.tag === 'o:' + a.o.id && !g.dead);
        if (close.some(g => g.state === 'chase') && !a.warned) { a.warned = true; toast('They have seen you! Protect Tukaram!', 'bad'); }
        G.objText = 'Free Tukaram from the Koyna ford camp';
        if (close.length && near(c.pos.x, c.pos.z, 2.5)) { prompt(`Deal with the guards first (${close.length} left)`); return; }
        if (holdUse('cap', c.pos.x, c.pos.z, 2.2, 2, ['Cut the ropes', 'Cutting the ropes…'], 6)) { a.freed = true; c.pose = null; c.runTo = [SITES.hub.x - 4, SITES.hub.z + 12]; subtitle('Tukaram', 'Raghoji! I will run home to my mother. Jai Bhavani!', 4); addIzzat(60, 'Tukaram freed'); }
        return;
      }
      const h = SITES.hub;
      G.objText = 'Tukaram is running home. Meet Sakhubai in the village';
      if (near(h.x - 6, h.z + 13, 4)) return 'win';
    },
    win() { addIzzat(150, 'Tukaram is home'); subtitle('Sakhubai', 'My son! Raghoji, may Bhavani Mata always protect you.', 5); },
    end(a) { if (a.cap) { removeNpc(a.cap); advNpcs = advNpcs.filter(n => n !== a.cap); } },
  },
];
function callHorseQuiet() { if (G.progress.horse && !G.horse?.rig.root.visible) { G.pressed.KeyH = true; } }
function placeAdvGivers() {
  for (const n of advNpcs) if (n.advGiver) removeNpc(n);
  advNpcs = advNpcs.filter(n => !n.advGiver);
  BANG = BANG || bangTex();
  const h = SITES.hub;
  for (const d of ADVS) {
    if (A()[d.id] || !d.need()) continue;
    const n = makeNpc(ADV_LOOKS[d.look], h.x + d.off[0], h.z + d.off[1], Math.atan2(-d.off[0], -d.off[1]), d.who);
    n.advGiver = d; advNpcs.push(n);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: BANG, depthTest: false, transparent: true, fog: false, sizeAttenuation: false })); s.scale.set(.045, .045, 1); s.position.y = 2.45; n.rig.root.add(s); n.bang = s;
  }
}
function makeVillageLife() {
  for (const c of cows) G.scene.remove(c.rig.root); cows = [];
  const h = SITES.hub;
  for (let i = 0; i < 5; i++) {
    const rig = makeCow(i), x = h.x - 22 + i * 4, z = h.z + 22 + (i % 2) * 5; G.scene.add(rig.root);
    cows.push({ rig, pos: new THREE.Vector3(x, H(x, z), z), yaw: i, home: [x, z], t: i, goal: null });
  }
}
function updateVillageLife(dt) {
  const pp = P().pos, h = SITES.hub, nearHub = Math.hypot(pp.x - h.x, pp.z - h.z) < 140;
  for (const c of cows) {
    c.rig.root.visible = nearHub;
    if (!nearHub) continue;
    c.t -= dt; let sp = 0;
    if (c.t <= 0) { c.t = 5 + Math.random() * 9; c.goal = Math.random() < .5 ? [c.home[0] + (Math.random() - .5) * 14, c.home[1] + (Math.random() - .5) * 14] : null; if (Math.random() < .08 && flatDist(c.pos, pp) < 25) sfx.moo(); }
    if (c.goal) { const dx = c.goal[0] - c.pos.x, dz = c.goal[1] - c.pos.z, d = Math.hypot(dx, dz); if (d > .5) { sp = .7; c.pos.x += dx / d * sp * dt; c.pos.z += dz / d * sp * dt; c.yaw = lerpYaw(c.yaw, Math.atan2(dx, dz), dt * 3); } else c.goal = null; }
    c.pos.y = H(c.pos.x, c.pos.z);
    animateCow(c.rig, sp, dt, !c.goal); c.rig.root.position.copy(c.pos); c.rig.root.rotation.y = c.yaw;
  }
  // villagers greet you
  greetT -= dt;
  if (greetT <= 0 && G.mode === 'play') for (const n of G.npcs) {
    if (!n.villager || flatDist(n.pos, pp) > 3) continue;
    const lines = G.progress.done >= 3 ? ['Jai Bhavani, ' + RANKS[G.progress.done] + '!', 'Ram Ram, Raghoji! The whole village is proud of you.', 'Har Har Mahadev!', 'Our sons want to be mavale like you.'] : ['Ram Ram, Raghoji.', 'Jai Bhavani!', 'May Khandoba keep you safe.', 'The rains were good this year.'];
    subtitle('Villager', lines[Math.floor(Math.random() * lines.length)], 2.5); greetT = 14; break;
  }
  // temple bell at sunrise and sunset
  const hr = Math.floor(G.tod);
  if ((hr === 6 || hr === 18) && lastBellHour !== hr && nearHub) { lastBellHour = hr; sfx.temple(); setTimeout(() => sfx.temple(), 900); toast(hr === 6 ? 'Morning aarti bells ring in the village' : 'Evening aarti bells ring in the village'); }
  if (hr !== 6 && hr !== 18) lastBellHour = -1;
}
const lerpYaw = (a, b, k) => { let d = ((b - a + PI) % TAU + TAU) % TAU - PI; return a + d * Math.min(1, k); };
function startAdv(d, npc) {
  adv = { def: d, npc };
  d.start(adv);
  chapter('Side adventure', d.title, d.hint ? d.hint(adv) : '');
  if (npc.bang) npc.bang.visible = false;
}
function endAdv(result) {
  const a = adv; if (!a) return;
  if (result === 'win') { A()[a.def.id] = true; sfx.rankup(); a.def.win && a.def.win(a); saveProgress(); }
  else if (result === 'fail') { sfx.hurt(); toast('Adventure failed', 'bad'); a.def.fail && a.def.fail(a); }
  a.def.end && a.def.end(a);
  adv = null;
  placeAdvGivers();
}
export function abandonAdventure() { if (adv) endAdv('quit'); clearBandits(); }
// ---- roadside bandits ----
let raid = null;
function clearBandits() {
  if (!raid) return;
  for (let i = G.guards.length - 1; i >= 0; i--) { const g = G.guards[i]; if (g.tag === 'raid') { removeEntity(g); G.guards.splice(i, 1); } }
  if (raid.trader) removeNpc(raid.trader);
  raid = null;
}
function updateRaids(dt) {
  if (raid) {
    const left = G.guards.filter(g => g.tag === 'raid' && !g.dead).length, t = raid.trader;
    if (left === 0) {
      clearBandits(); addIzzat(100, 'Trader saved from bandits');
      subtitle('Trader', 'Shukriya, sardar! Take these arrows and bhakri for the road.', 4);
      P().arrows = Math.max(P().arrows, 20); P().hp = Math.min(100, P().hp + 30); return;
    }
    if (flatDist(t.pos, P().pos) > 160) { clearBandits(); return; }
    if (!adv) G.objText = `Bandits are robbing a trader! (${left} left)`;
    return;
  }
  if (G.progress.done < 1 || adv) return;
  banditT -= dt;
  const pp = P().pos;
  if (banditT > 0 || Math.hypot(pp.x - SITES.hub.x, pp.z - SITES.hub.z) < 70) return;
  banditT = 180 + Math.random() * 180;
  const f = { x: Math.sin(P().yaw), z: Math.cos(P().yaw) }, cx = pp.x + f.x * 32, cz = pp.z + f.z * 32;
  if (H(cx, cz) < -1 || Math.abs(cx) > 600 || Math.abs(cz) > 600) { banditT = 20; return; }
  raid = { x: cx, z: cz };
  raid.trader = makeNpc(ADV_LOOKS.trader, cx, cz, 0, 'Trader'); raid.trader.pose = { crouch: true };
  const n = 3 + Math.min(2, Math.floor(G.progress.done / 3)), defs = [];
  for (let i = 0; i < n; i++) { const [x, z] = arc(cx, cz, i / n * TAU, 2.6); defs.push({ id: 1500 + i, type: i === 0 && n > 3 ? 'officer' : i % 2 ? 'spear' : 'sword', name: i === 0 && n > 3 ? 'Bandit chief' : undefined, wps: [[x, z]], yaw: Math.atan2(cx - x, cz - z), chat: 1, tag: 'raid', fac: 'bandit', noBell: true }); }
  defs.forEach((d, i) => makeGuard(d, i));
  toast('Bandits ahead are robbing a trader!', 'bad'); sfx.spot();
}
export function advArea() { return adv && adv.def.area ? adv.def.area(adv) : null; }
export function advTarget() { if (adv) return adv.def.at(adv) || null; if (raid) return { x: raid.x, z: raid.z }; return null; }
export function advMarkers() { return advNpcs.filter(n => n.advGiver).map(n => ({ x: n.pos.x, z: n.pos.z, name: n.advGiver.title })); }
function updateAdventures(dt) {
  // the saffron light always points at what to do next, and a hint says how
  if (!G.mission) {
    const t = objectiveTarget(); setBeacon(t && Math.hypot(t.x - P().pos.x, t.z - P().pos.z) > 12 ? t : null);
    G.objHint = adv ? (adv.def.hint ? adv.def.hint(adv) : '') : raid ? 'Kill the bandits around the trader before they kill him.' : advNpcs.some(n => n.advGiver) ? `Side adventures: villagers with a yellow ! need help (see the minimap). ${G.touchMode ? 'Army button' : 'G'}: call your army.` : '';
  }
  if (G.mission) return;
  if (adv) {
    const r = adv.def.update(adv, dt);
    if (r) endAdv(r);
    else if (G.pressed.KeyX || G.pressed.Backspace) { toast('Adventure abandoned'); endAdv('quit'); }
  } else {
    for (const n of advNpcs) if (n.advGiver && tapUse(n.pos.x, n.pos.z, 3, 'Talk to ' + n.name + ' (adventure)')) {
      const d = n.advGiver; startTalk(n, d.talk, () => startAdv(d, n)); break;
    }
  }
  updateRaids(dt);
}
