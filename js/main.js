import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { G, RANKS, loadProgress, resetProgress, saveProgress } from './state.js';
import { PI, clamp, lerp, wrap, H, FORTS, buildHeightGrid } from './util.js';
import { buildWorld, updateWorld, MOON_DIR, SUN_DIR, LIGHT_DIR, setTime, lightAt, inGapF, los, inCrown } from './world.js';
import { updateActors, aimRay } from './actors.js';
import { startGame, updateMission, updateCutscene, updateTalk, inCutscene, objectiveTarget, onPlayerDied, onAlarm, retryCheckpoint, abandonMission, respawnFree, continueAfterEnd, bonusList, MISSION_LIST } from './mission.js';
import { initAudio, setMuted, tickMusic, A } from './audio.js';
import { toast } from './hud.js';
import { TOUCH, initTouch, updateTouchUI } from './touch.js';
import { initMinimap, updateMinimap } from './minimap.js';
import { initVoice, toggleVoice, voiceOn, pauseVoice } from './voice.js';
import { setWeapon } from './actors.js';
import { debugSpawnRider } from './equip.js';
import { toggleMap, initMap, mapOpen } from './map.js';

const $ = id => document.getElementById(id);
G.touchMode = TOUCH;
// ---------- graphics quality ----------
function gpuName() {
  try { const c = document.createElement('canvas').getContext('webgl2') || document.createElement('canvas').getContext('webgl'); const e = c.getExtension('WEBGL_debug_renderer_info'); return e ? c.getParameter(e.UNMASKED_RENDERER_WEBGL) : ''; } catch (e) { return ''; }
}
function autoQuality() {
  if (!TOUCH) return 'high';
  const g = gpuName(), mem = navigator.deviceMemory || 4, cores = navigator.hardwareConcurrency || 4;
  const strongGpu = /Adreno \(TM\) (7[3-9]\d|8\d\d)|Adreno.*(73|74|75|8\d)0|Immortalis|Mali-G7[1-9]|Mali-G[89]\d|Apple GPU|Xclipse 9/i.test(g);
  return strongGpu || (mem >= 8 && cores >= 8) ? 'high' : 'low';
}
const PRESETS = {
  low: { name: 'Fast', pr: 1, shadow: 0, grass: 3500, far: 420, fog: .0078, detail: false, treeStep: 11, bloom: false, msaa: 0, grid: 2.5, lights: 5 },
  high: { name: 'Best', pr: TOUCH ? 1.75 : 1.5, shadow: 2048, grass: 9000, far: 600, fog: .006, detail: true, treeStep: 8.5, bloom: true, msaa: 4, grid: 2, lights: 9 },
  ultra: { name: 'Ultra', pr: TOUCH ? 2.25 : 2, shadow: 4096, grass: 14000, far: 800, fog: .0047, detail: true, treeStep: 7.2, bloom: true, msaa: 4, grid: 2, lights: 12 },
};
let qName = null;
try { qName = localStorage.getItem('swarajya-quality'); } catch (e) { }
if (!PRESETS[qName]) qName = autoQuality();
const Q = G.q = PRESETS[qName];
const loading = t => { const l = $('loading'); if (l) l.textContent = t; };

// ---------- renderer ----------
const renderer = new THREE.WebGLRenderer({ antialias: Q.msaa > 0, powerPreference: 'high-performance' });
let prNow = Math.min(devicePixelRatio, Q.pr);
renderer.setPixelRatio(prNow);
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = Q.shadow > 0; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.2;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
const FAR = Q.far;
scene.fog = new THREE.FogExp2(0x101a3c, Q.fog);
const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, .1, FAR);
camera.position.set(90, 70, 90); camera.lookAt(0, 40, 0);
Object.assign(G, { scene, camera, renderer });
G.hooks.playerDied = onPlayerDied;
G.hooks.alarm = onAlarm;
let composer = null, ready = false;

// ---------- input ----------
const cvs = renderer.domElement;
addEventListener('keydown', e => {
  if (['Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Tab'].includes(e.code)) e.preventDefault();
  if (!e.repeat) G.pressed[e.code] = true;
  G.keys[e.code] = true;
  if (e.repeat) return;
  if (e.code === 'KeyC' && G.mode === 'play' && G.player && !G.player.riding) G.player.crouch = !G.player.crouch;
  if (e.code === 'KeyN') { setMuted(!A.muted); toast(A.muted ? 'Sound off' : 'Sound on', 'good'); }
  if (e.code === 'KeyM' && (G.mode === 'play') && !$('pause').style.display.includes('grid')) toggleMap();
  if ((e.code === 'Escape' || e.code === 'KeyP') && G.mode === 'play') { if (mapOpen()) toggleMap(false); else if (!G.locked) togglePause(); }
});
addEventListener('keyup', e => { G.keys[e.code] = false; });
addEventListener('blur', () => { G.keys = {}; G.mouse.r = false; });
cvs.addEventListener('contextmenu', e => e.preventDefault());
cvs.addEventListener('mousedown', e => {
  if (G.touchMode || !ready) return;
  if (G.mode === 'menu' || G.mode === 'end' || G.paused) return;
  if (!G.locked) tryLock();
  if (e.button === 0) G.pressed.attack = true;
  if (e.button === 2) G.mouse.r = true;
});
addEventListener('mouseup', e => { if (e.button === 2) G.mouse.r = false; });
addEventListener('mousemove', e => {
  if (G.paused || !(G.mode === 'play' || G.mode === 'dead')) return;
  const k = G.player && G.player.aiming ? .5 : 1;
  if (G.locked || lockFailed || e.buttons) { G.cam.yaw -= e.movementX * .0025 * k; const [p0, p1] = G.pitchRange(); G.cam.pitch = clamp(G.cam.pitch + e.movementY * .0021 * k, p0, p1); }
});
let lockFailed = false;
document.addEventListener('pointerlockerror', () => { lockFailed = true; });
function tryLock() { if (G.touchMode) return; try { const p = cvs.requestPointerLock(); if (p && p.catch) p.catch(() => { lockFailed = true; }); } catch (err) { lockFailed = true; } }
document.addEventListener('pointerlockchange', () => {
  const was = G.locked; G.locked = document.pointerLockElement === cvs;
  if (was && !G.locked && G.mode === 'play' && !mapOpen()) togglePause(true);
});
function togglePause(force) {
  G.paused = force === true ? true : !G.paused;
  pauseVoice(G.paused);
  $('pause').style.display = G.paused ? 'grid' : 'none';
  $('leaveBtn').style.display = G.mission ? '' : 'none';
  $('cpBtn').style.display = G.mission ? '' : 'none';
  if (!G.paused) { tryLock(); last = performance.now(); }
}
$('resumeBtn').onclick = () => togglePause(false);
function applyGfx() { $('gfxBtn').textContent = 'Graphics: ' + Q.name + ' (tap to change)'; }
$('gfxBtn').onclick = () => {
  const order = ['low', 'high', 'ultra'], next = order[(order.indexOf(qName) + 1) % 3];
  try { localStorage.setItem('swarajya-quality', next); saveProgress(); } catch (e) { }
  $('gfxBtn').textContent = 'Switching to ' + PRESETS[next].name + '…';
  setTimeout(() => location.reload(), 300);
};
$('voiceBtn').onclick = () => { $('voiceBtn').textContent = 'Voice: ' + (toggleVoice() ? 'Marathi' : 'Off'); };
$('voiceBtn').textContent = 'Voice: ' + (voiceOn() ? 'Marathi' : 'Off');
$('soundBtn').onclick = () => { setMuted(!A.muted); $('soundBtn').textContent = 'Sound: ' + (A.muted ? 'Off' : 'On'); };
$('cpBtn').onclick = () => { togglePause(false); retryCheckpoint(); };
$('leaveBtn').onclick = () => { togglePause(false); abandonMission(); };
$('deadCp').onclick = () => { if (G.mission) retryCheckpoint(); else respawnFree(); tryLock(); };
$('deadRestart').onclick = () => { if (G.player.dead || !G.mission) respawnFree(); else { $('dead').style.display = 'none'; abandonMission(); } tryLock(); };
$('againBtn').onclick = () => { continueAfterEnd(); tryLock(); };
function begin(fresh) {
  initAudio(); $('intro').style.display = 'none';
  if (TOUCH) { try { const r = document.documentElement.requestFullscreen?.(); r && r.catch(() => { }); } catch (e) { } try { screen.orientation?.lock?.('landscape').catch(() => { }); } catch (e) { } }
  if (fresh) resetProgress();
  startGame(fresh); tryLock();
}
let confirmNew = false;
$('startBtn').onclick = () => {
  if (G.progress.done > 0 && !confirmNew) { confirmNew = true; $('startBtn').textContent = 'Tap again to erase your progress'; return; }
  begin(true);
};
$('contBtn').onclick = () => begin(false);
if (TOUCH) initTouch(() => { if (G.mode === 'play') togglePause(true); }, () => { if (G.mode === 'play') toggleMap(); });
initMap();

// ---------- camera ----------
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
function wallBlocks(ax, az, bx, bz, y) {
  for (const f of FORTS) {
    const ra = Math.hypot(ax - f.x, az - f.z), rb = Math.hypot(bx - f.x, bz - f.z);
    if (ra > f.rw + 12 && rb > f.rw + 12) continue;
    if ((ra < f.rw + .9) === (rb < f.rw + .9) && (ra < f.rw - .9) === (rb < f.rw - .9)) continue;
    for (let t = 0; t <= 1; t += .1) { const x = lerp(ax, bx, t), z = lerp(az, bz, t), r = Math.hypot(x - f.x, z - f.z); if (Math.abs(r - f.rw) < .9 && !inGapF(f, Math.atan2(x - f.x, z - f.z)) && y < H(x, z) + 5.4) return true; }
  }
  return false;
}
function inBox(x, z, y) {
  let hit = false;
  G.bgrid.query(x, z, 14, b => { if (!hit && Math.abs(x - b.x) < b.hw + .3 && Math.abs(z - b.z) < b.hd + .3 && y < H(b.x, b.z) + 6.5) hit = true; });
  return hit;
}
function followCamera(dt) {
  const p = G.player, c = G.cam, riding = p.riding;
  const aim = p.aiming;
  const target = camLook.set(p.pos.x, p.pos.y + (riding ? 2.6 : aim ? 1.65 : p.crouch ? 1.15 : 1.55), p.pos.z);
  const want = riding ? 8.5 : aim ? 2.4 : p.crouch ? 5 : c.dist;
  const sh = aim ? .85 : .55, sx = -Math.cos(c.yaw) * sh, sz = Math.sin(c.yaw) * sh;
  // after aiming, ease the camera back into its normal tilt
  if (!aim) { const [p0, p1] = G.pitchRange(); if (c.pitch < p0 || c.pitch > p1) c.pitch = lerp(c.pitch, clamp(c.pitch, p0, p1), 1 - Math.exp(-8 * dt)); }
  let d = want, x, y, z;
  for (; d > 1.2; d -= .3) {
    x = target.x + sx - Math.sin(c.yaw) * Math.cos(c.pitch) * d;
    z = target.z + sz - Math.cos(c.yaw) * Math.cos(c.pitch) * d;
    y = target.y + Math.sin(c.pitch) * d;
    if (!wallBlocks(target.x, target.z, x, z, y) && !inBox(x, z, y) && !inCrown(x, y, z) && !inCrown((x + target.x) / 2, (y + target.y) / 2, (z + target.z) / 2, 0)) break;
  }
  y = Math.max(y, H(x, z) + .6, H((x + target.x) / 2, (z + target.z) / 2) + .8);
  camPos.set(x, y, z);
  if (c.shake > 0) { camPos.x += (Math.random() - .5) * c.shake; camPos.y += (Math.random() - .5) * c.shake; c.shake = Math.max(0, c.shake - dt * 1.2); }
  camera.position.lerp(camPos, 1 - Math.exp(-22 * dt));
  if (aim) {
    // free aim: the view points exactly where yaw and pitch say, even straight up a fort wall or down a cliff
    const cp = Math.cos(c.pitch);
    camera.lookAt(camera.position.x + Math.sin(c.yaw) * cp * 50, camera.position.y - Math.sin(c.pitch) * 50, camera.position.z + Math.cos(c.yaw) * cp * 50);
  } else camera.lookAt(target.x + sx, target.y, target.z + sz);
  const fov = aim ? 46 : p.running ? (riding ? 72 : 68) : 62;
  camera.fov = lerp(camera.fov, fov, 1 - Math.exp(-4 * dt)); camera.updateProjectionMatrix();
}
function menuCamera(t) {
  const a = t * .04, y = H(0, 0);
  camera.position.set(Math.sin(a) * 95, y + 30, Math.cos(a) * 95);
  camera.lookAt(0, y + 4, 0);
}

// ---------- HUD ----------
let hudT = 0;
const V = new THREE.Vector3();
// weapon bar: tap or click a slot, or press 1 / 2 / 3
document.querySelectorAll('#wslots button').forEach(b => b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); setWeapon(b.dataset.w); }));
addEventListener('keydown', e => { if (G.mode !== 'play' || G.paused) return; const w = { Digit1: 'sword', Digit2: 'bow', Digit3: 'sling', Digit4: 'fire' }[e.code]; if (w) setWeapon(w); });
function updateHUD() {
  const p = G.player;
  document.body.classList.toggle('show-ws', G.mode === 'play' && !G.paused && !inCutscene());
  for (const b of document.querySelectorAll('#wslots button')) b.classList.toggle('on', b.dataset.w === 'fire' ? p.weapon === 'bow' && !!p.fireArrow : b.dataset.w === p.weapon && !(b.dataset.w === 'bow' && p.fireArrow));
  $('wsFireBtn').style.display = p.fireArrows === undefined ? 'none' : ''; $('wsF').textContent = p.fireArrows || 0;
  $('wsA').textContent = p.arrows; $('wsS').textContent = p.stones;
  $('wsA').parentElement.parentElement.classList.toggle('empty', p.arrows <= 0); $('wsS').parentElement.parentElement.classList.toggle('empty', p.stones <= 0);
  $('hp').firstElementChild.style.width = Math.max(0, p.hp) + '%'; $('hpn').textContent = Math.max(0, Math.round(p.hp));
  $('st').firstElementChild.style.width = p.st + '%'; $('stn').textContent = Math.round(p.st);
  $('weap').textContent = p.weapon === 'bow' ? `Bow · ${p.arrows} arrows` : p.weapon === 'sling' ? `Sling · ${p.stones} stones` : 'Sword';
  const rt = $('reticle'), ai = p.aimInfo;
  rt.style.display = p.aiming ? 'block' : 'none';
  rt.className = p.aiming && ai && ai.guard ? (ai.guard.state !== 'chase' && ai.guard.detect < .75 && ai.guard.type !== 'boss' && !ai.guard.beast ? 'kill' : 'hit') : p.aiming && ai && ai.target ? 'hit' : '';
  $('reticleTxt').textContent = p.aiming && ai ? (ai.target ? 'Target · ' + Math.round(ai.d - 2) + ' m' : ai.guard ? (rt.className === 'kill' ? 'Silent kill' : ai.head ? 'Head' : 'Body') + ' · ' + Math.round(ai.d - 2) + ' m' : ai.blocked && ai.d < 40 ? 'Blocked (bush, tree or wall)' : p.weapon === 'sling' ? 'Throw here to distract' : '') : '';
  const L = lightAt(p.pos.x, p.pos.y + 1, p.pos.z), v = (.3 + .9 * L) * (p.crouch ? .55 : 1) * (p.running ? 1.35 : 1) * (p.riding ? 1.7 : 1);
  const vs = clamp((v - .2) / .9, 0, 1), vt = vs < .36 ? ['Hidden', '#8fd18a'] : vs < .68 ? ['Visible', '#ffc46b'] : ['Exposed', '#ff6a55'];
  $('vis').textContent = vt[0]; $('vis').style.color = vt[1];
  const tgt = objectiveTarget();
  const items = [['N', PI], ['E', PI / 2], ['S', 0], ['W', -PI / 2]];
  let html = '', mrel = null;
  if (tgt) mrel = wrap(Math.atan2(tgt.x - p.pos.x, tgt.z - p.pos.z) - G.cam.yaw);
  for (const [lab, a] of items) {
    const rel = wrap(a - G.cam.yaw); if (Math.abs(rel) > PI / 2) continue;
    if (mrel !== null && Math.abs(rel - mrel) < .15) continue;
    html += `<span style="left:${50 - rel / (PI / 2) * 46}%">${lab}</span>`;
  }
  if (mrel !== null) { html += `<span class="mk" style="left:${50 - clamp(mrel / (PI / 2), -1, 1) * 46}%">◆</span><span class="dist">${Math.round(Math.hypot(tgt.x - p.pos.x, tgt.z - p.pos.z))} m</span>`; }
  $('compass').innerHTML = html;
  hudT -= 1;
  if (hudT <= 0) {
    hudT = 12;
    const rk = RANKS[G.progress.done], nx = RANKS[G.progress.done + 1];
    $('rankName').textContent = rk;
    const hh = Math.floor(G.tod), mm = Math.floor((G.tod % 1) * 60), clock = `${hh}:${String(mm).padStart(2, '0')} ${G.tod > 6.5 && G.tod < 18.5 ? 'day' : 'night'}`;
    $('rankSub').textContent = (G.mission ? '' : clock + ' · ') + (G.mission ? `${G.mission.def.year} · ${G.mission.def.title}` : nx ? `Izzat ${G.izzat} · next rank: ${nx}` : `Izzat ${G.izzat} · Commander of Swarajya`);
    const box = $('objs'); box.textContent = '';
    const now = document.createElement('div'); now.className = 'now'; now.textContent = G.objText || ''; box.appendChild(now);
    if (G.objHint) { const hd = document.createElement('div'); hd.className = 'hint'; hd.textContent = G.objHint; box.appendChild(hd); }
    for (const b of bonusList()) { const d = document.createElement('div'); d.className = 'bonus ' + (b.state === 'fail' ? 'fail' : 'ok'); d.textContent = (b.state === 'fail' ? '✕ ' : '· ') + 'Bonus: ' + b.text; box.appendChild(d); }
    const sq = G.allies.filter(a => a.squad);
    const alive = sq.filter(a => !a.dead), isArmy = sq.some(a => a.army);
    $('squad').innerHTML = sq.length ? `<div class="lbl" style="margin-bottom:3px"><span>${isArmy ? 'Army · ' + alive.length + ' men' : 'Squad'}</span><span class="mode">${G.squadMode === 'follow' ? 'Following' : 'Holding'} · G</span></div>` +
      (sq.length > 3 ? `<div class="row"><span>${alive.length} of ${sq.length} fit to fight</span><div class="bar"><i style="width:${alive.reduce((s, a) => s + Math.max(0, a.hp / a.maxHp), 0) / sq.length * 100}%"></i></div></div>`
        : sq.map(a => `<div class="row ${a.dead ? 'dead' : ''}"><span>${a.name}</span><div class="bar"><i style="width:${Math.max(0, a.hp / a.maxHp * 100)}%"></i></div></div>`).join('')) : '';
    if (!G.touchMode) { const bl = document.querySelector('.bl'); if (bl) $('wslots').style.bottom = (bl.offsetHeight + 28) + 'px'; }
    $('squad').style.display = sq.length ? 'block' : 'none';
    const boss = G.guards.find(g => (g.type === 'boss' || g.cmd || (g.name && g.type === 'officer')) && !g.dead && g.active && g.state === 'chase' && Math.hypot(g.pos.x - p.pos.x, g.pos.z - p.pos.z) < 30);
    $('bossBar').style.display = boss ? 'block' : 'none';
    if (boss) { $('bossName').textContent = boss.name || 'Commander'; $('bossHp').style.width = Math.max(0, boss.hp / boss.maxHp * 100) + '%'; }
  }
  const live = G.guards.filter(g => !g.dead && g.active && g.stun < 50 && (g.detect > .04 || g.state === 'chase') && Math.hypot(g.pos.x - p.pos.x, g.pos.z - p.pos.z) < 45);
  const mk = $('markers');
  while (mk.childElementCount < live.length) { const e = document.createElement('div'); e.className = 'gm'; mk.appendChild(e); }
  [...mk.children].forEach((e, i) => {
    const g = live[i]; if (!g) { e.style.display = 'none'; return; }
    V.copy(g.pos); V.y += 2.55; V.project(camera);
    if (V.z > 1) { e.style.display = 'none'; return; }
    e.style.display = 'grid';
    e.style.left = clamp((V.x * .5 + .5) * innerWidth, 18, innerWidth - 18) + 'px';
    e.style.top = clamp((-V.y * .5 + .5) * innerHeight, 18, innerHeight - 18) + 'px';
    const chase = g.state === 'chase';
    e.textContent = g.stun > 0 ? '✶' : chase ? '!' : '?';
    const bell = chase && G.bell && !G.alarm && !g.noBell && g.bellT > 0;
    const pc = bell ? g.bellT / (g.type === 'officer' ? 2.4 : 3.3) * 100 : g.detect * 100;
    e.style.setProperty('--p', pc.toFixed(0)); e.style.setProperty('--c', chase ? '#ff4a3a' : '#ffc46b');
  });
}

// ---------- loop ----------
let last = performance.now(), fpsAcc = 0, fpsN = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const real = Math.min(.05, (now - last) / 1000); last = now;
  if (!ready) return;
  tick(real);
  if (composer && Q.bloom) composer.render(); else renderer.render(scene, camera);
  // keep the game smooth: lower the resolution a little if the phone struggles
  fpsAcc += real; fpsN++;
  if (fpsAcc > 3) { const fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0;
    if (G.mode === 'play' && fps < 27 && prNow > 1) { prNow = Math.max(1, prNow - .25); renderer.setPixelRatio(prNow); if (composer) composer.setPixelRatio(prNow); }
  }
}
function tick(real) {
  G.clock += real;
  let dt = real;
  if (G.slowmo > 0) { G.slowmo -= real; dt *= .3; }
  const focus = G.player && G.mode !== 'menu' ? G.player.pos : camLook.set(0, 40, 0);
  // the clock: 24 hours pass in 20 minutes of free roam; missions set their own time
  if (G.mode === 'play' && !G.paused) { const rate = G.mission ? (G.mission.def.timeRate || 0) : 24 / 1200; G.tod = (G.tod + dt * rate) % 24; }
  setTime(G.tod);
  updateWorld(dt, G.clock, focus);
  if (!G.paused) {
    if (G.mode === 'menu') menuCamera(G.clock);
    else if (G.mode === 'cutscene') { updateActors(dt); updateMission(dt); updateCutscene(real); }
    else if (G.mode === 'talk') { updateActors(dt); updateMission(dt); updateTalk(dt); }
    else if (G.mode === 'play' || G.mode === 'dead' || G.mode === 'won') {
      if (G.mode === 'play') G.time += dt;
      updateActors(dt);
      updateMission(dt);
      followCamera(dt);
    }
    if (G.mode !== 'menu' && G.mode !== 'end' && G.player) updateHUD();
    tickMusic(real);
  }
  document.body.classList.toggle('cine', inCutscene());
  if (G.touchMode) updateTouchUI();
  updateMinimap(dt);
  $('hud').classList.toggle('cine', inCutscene() || G.mode === 'talk');
  G.world.moonLight.position.copy(focus).addScaledVector(LIGHT_DIR, 140); G.world.moonLight.target.position.copy(focus);
  G.world.sun.position.copy(camera.position).addScaledVector(SUN_DIR, FAR * .8);
  G.world.sky.position.copy(camera.position); G.world.stars.position.copy(camera.position);
  G.world.moon.position.copy(camera.position).addScaledVector(MOON_DIR, FAR * .8);
  G.world.moonDisc.position.copy(camera.position).addScaledVector(MOON_DIR, FAR * .79);
  G.pressed = {};
}
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight); if (composer) composer.setSize(innerWidth, innerHeight);
});
requestAnimationFrame(frame);

// ---------- load ----------
(async () => {
  loading('Shaping the Sahyadri… 0%');
  await buildHeightGrid(Q.grid, f => loading(`Shaping the Sahyadri… ${Math.round(f * 100)}%`));
  loading('Building forts and villages…');
  await new Promise(r => setTimeout(r, 30));
  buildWorld();
  G.world.sky.scale.setScalar(FAR * .9 / 1400); G.world.stars.scale.setScalar(FAR * .85 / 1300);
  G.world.moon.scale.multiplyScalar(FAR * .8 / 800); G.world.moonDisc.scale.multiplyScalar(FAR * .8 / 800);
  try {
    const rt = new THREE.WebGLRenderTarget(innerWidth * prNow, innerHeight * prNow, { type: THREE.HalfFloatType, samples: Q.msaa });
    composer = new EffectComposer(renderer, rt); composer.setPixelRatio(prNow);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), qName === 'ultra' ? .65 : .55, .5, .82));
    composer.addPass(new OutputPass());
  } catch (e) { composer = null; }
  applyGfx();
  initMinimap(); initVoice();
  ready = true;
  const has = loadProgress();
  $('loading').remove();
  $('startBtn').disabled = false; $('startBtn').textContent = has && G.progress.done > 0 ? 'New game' : 'Begin the campaign';
  if (has && (G.progress.done > 0 || G.progress.outposts.length)) { $('contBtn').style.display = ''; $('contBtn').textContent = `Continue as ${RANKS[G.progress.done]}`; }
  window.__G = G; window.__H = H; window.__rider = debugSpawnRider;
  window.__audit = () => { const bad = []; const chk = (n, x, z) => { const h = H(x, z); if (h < -1.2) bad.push(`${n} in water at ${x | 0},${z | 0}`); if (Math.abs(x) > 630 || Math.abs(z) > 630) bad.push(`${n} off map`); }; for (const g of G.guards) if (!g.dead) chk('guard ' + (g.name || g.gid || g.id), g.pos.x, g.pos.z); for (const a of G.allies) chk('ally ' + a.name, a.pos.x, a.pos.z); for (const n of G.npcs) chk('npc ' + n.name, n.pos.x, n.pos.z); return bad; };
  window.__api = { startGame, retryCheckpoint, abandonMission, MISSION_LIST, objectiveTarget };
  window.__sim = (sec, step = 1 / 30) => { for (let t = 0; t < sec; t += step) tick(step); };
  window.__aimRay = aimRay; window.__los = los;
})();
