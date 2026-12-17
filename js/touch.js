// Touch controls for phones and tablets
import { G } from './state.js';
import { armySize } from './equip.js';

export const TOUCH = matchMedia('(pointer: coarse)').matches;

const $ = id => document.getElementById(id);
let stick = null;            // { id, ox, oy }
const looks = new Map();     // pointerId -> {x, y}
const R = 52;                // joystick radius in px

function setStick(x, y) {
  const dx = x - stick.ox, dy = y - stick.oy, d = Math.hypot(dx, dy), k = d > R ? R / d : 1;
  const kx = dx * k, ky = dy * k;
  $('knob').style.transform = `translate(${kx}px,${ky}px)`;
  G.touchMove.x = kx / R; G.touchMove.y = ky / R;
}
function releaseStick() {
  stick = null; G.touchMove.x = 0; G.touchMove.y = 0;
  $('knob').style.transform = ''; $('stick').classList.remove('on');
  const s = $('stick'); if (G.stickHome) { s.style.left = G.stickHome.x + 'px'; s.style.top = G.stickHome.y + 'px'; } else { s.style.left = s.style.top = ''; }
}

// With the bow or sling, the big button is AIM + SHOOT in one, like a shooter game:
// press and hold to aim, slide your thumb to move the aim, lift it to fire.
// Slide off the button (more than 120 px away) before you lift to cancel the shot.
let aimHold = null; // { id, x, y, sx, sy }
const ranged = () => G.player && G.player.weapon !== 'sword';
const BUTTONS = {
  atk: {
    down: e => {
      if (ranged()) { aimHold = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY }; G.keys.KeyQ = true; $('b_atk').classList.add('aimingBtn'); }
      else G.pressed.attack = true;
    },
    up: () => {
      if (!aimHold) return;
      const cancel = aimHold.cancel; aimHold = null; $('b_atk').classList.remove('aimingBtn', 'cancel');
      if (!cancel) G.pressed.attack = true;
      setTimeout(() => { if (!aimHold) G.keys.KeyQ = false; }, 140);
    },
  },
  blk: { down: () => { G.keys.KeyQ = true; }, up: () => { G.keys.KeyQ = false; } },
  roll: { down: () => { G.pressed.KeyF = true; } },
  weapon: { down: () => { G.pressed.KeyB = true; } },
  use: { down: () => { G.keys.KeyE = true; G.pressed.KeyE = true; }, up: () => { G.keys.KeyE = false; } },
  squad: { down: () => { G.pressed.KeyG = true; G.keys.KeyG = true; }, up: () => { G.keys.KeyG = false; } },
  horse: { down: () => { G.pressed.KeyH = true; } },
  map: { down: () => { BUTTONS.map.cb && BUTTONS.map.cb(); } },
  crouch: { down: () => { if (G.mode === 'play' && G.player && !G.player.riding) G.player.crouch = !G.player.crouch; } },
};

export function initTouch(onPause, onMap) {
  document.body.classList.add('touch');
  BUTTONS.map.cb = onMap;
  G.touchMove = { x: 0, y: 0 };
  const ui = $('touchUI');
  // joystick: appears wherever the left thumb lands
  $('stickZone').addEventListener('pointerdown', e => {
    e.preventDefault();
    if (stick) return;
    stick = { id: e.pointerId, ox: e.clientX, oy: e.clientY };
    const s = $('stick'); s.style.left = e.clientX + 'px'; s.style.top = e.clientY + 'px'; s.classList.add('on');
    setStick(e.clientX, e.clientY);
  });
  // look: drag on the right side
  $('lookZone').addEventListener('pointerdown', e => { e.preventDefault(); looks.set(e.pointerId, { x: e.clientX, y: e.clientY }); });
  ui.addEventListener('pointermove', e => {
    if (editing) return;
    if (stick && e.pointerId === stick.id) { setStick(e.clientX, e.clientY); return; }
    if (aimHold && e.pointerId === aimHold.id) {
      G.cam.yaw -= (e.clientX - aimHold.x) * .0065 * .4;
      { const [p0, p1] = G.pitchRange(); G.cam.pitch = Math.max(p0, Math.min(p1, G.cam.pitch + (e.clientY - aimHold.y) * .005 * .4)); }
      aimHold.x = e.clientX; aimHold.y = e.clientY;
      aimHold.cancel = Math.hypot(e.clientX - aimHold.sx, e.clientY - aimHold.sy) > 120;
      $('b_atk').classList.toggle('cancel', aimHold.cancel);
      return;
    }
    const l = looks.get(e.pointerId);
    if (l) {
      const k = G.player && G.player.aiming ? .4 : 1;
      G.cam.yaw -= (e.clientX - l.x) * .0065 * k;
      { const [p0, p1] = G.pitchRange(); G.cam.pitch = Math.max(p0, Math.min(p1, G.cam.pitch + (e.clientY - l.y) * .005 * k)); }
      l.x = e.clientX; l.y = e.clientY;
    }
  });
  const end = e => {
    if (stick && e.pointerId === stick.id) releaseStick();
    looks.delete(e.pointerId);
    for (const [k, b] of Object.entries(BUTTONS)) if (b.held === e.pointerId) { b.held = null; b.up && b.up(); $('b_' + k).classList.remove('down'); }
  };
  ui.addEventListener('pointerup', end); ui.addEventListener('pointercancel', end);
  // buttons
  for (const [k, b] of Object.entries(BUTTONS)) {
    const el = $('b_' + k);
    el.addEventListener('pointerdown', e => {
      e.preventDefault(); e.stopPropagation();
      try { el.releasePointerCapture(e.pointerId); } catch (err) { }
      if (editing) return;
      b.held = e.pointerId; el.classList.add('down'); b.down(e);
    });
  }
  // tap anywhere to skip a cutscene or move on in a conversation
  $('tapZone').addEventListener('pointerdown', e => { e.preventDefault(); G.pressed.Space = true; G.pressed.KeyE = true; });
  $('tPause').addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); onPause(); });
  addEventListener('blur', () => { releaseStick(); looks.clear(); aimHold = null; G.keys.KeyQ = false; G.keys.KeyE = false; });
  initLayout();
}

// called every frame: show the right layer and the state of toggles
export function updateTouchUI() {
  const play = G.mode === 'play' && !G.paused;
  const b = document.body;
  b.classList.toggle('t-play', play);
  b.classList.toggle('t-tap', (G.mode === 'cutscene' || G.mode === 'talk') && !G.paused);
  if (!play && stick) releaseStick();
  if (!play) { looks.clear(); if (aimHold) { aimHold = null; G.keys.KeyQ = false; $('b_atk').classList.remove('aimingBtn', 'cancel'); } }
  if (G.player) {
    $('b_crouch').classList.toggle('on', !!G.player.crouch);
    $('b_squad').querySelector('small').textContent = !G.allies.some(a => a.squad && !a.dead) ? 'Call' : G.squadMode === 'hold' ? 'Hold' : 'Follow';
    const pl = G.player, w = pl.weapon;
    $('b_weapon').firstChild.nodeValue = w === 'bow' ? 'Bow' : w === 'sling' ? 'Sling' : 'Sword';
    $('b_weapon').querySelector('small').textContent = w === 'bow' ? pl.arrows : w === 'sling' ? pl.stones : 'switch';
    $('b_blk').textContent = 'Shield';
    b.classList.toggle('t-ranged', w !== 'sword');
    const lbl = w === 'sword' ? 'Strike' : aimHold ? (aimHold.cancel ? 'Cancel' : (w === 'bow' ? 'Release' : 'Throw')) : (w === 'bow' ? 'Aim+Shoot' : 'Aim+Throw');
    if ($('b_atk').textContent !== lbl) $('b_atk').textContent = lbl;
    $('b_horse').style.visibility = G.progress.horse ? 'visible' : 'hidden';
    $('b_squad').style.visibility = G.allies.some(a => a.squad) || (!G.mission && armySize() > 0) ? 'visible' : 'hidden';
  }
  b.classList.toggle('portrait', innerHeight > innerWidth);
  b.classList.toggle('t-use', !!G.promptOn);
  b.classList.toggle('no-stones', !G.player || G.player.stones <= 0);
}

// ===================== CUSTOM LAYOUT (drag, resize, transparency) =====================
const LAYOUT_KEY = 'swarajya-layout';
const MOVABLE = ['b_atk', 'b_blk', 'b_roll', 'b_weapon', 'b_use', 'b_crouch', 'b_squad', 'b_horse', 'b_map', 'tPause', 'minimap', 'stick'];
let editing = false, sel = null, drag = null, layout = {};
function loadLayout() { try { layout = JSON.parse(localStorage.getItem(LAYOUT_KEY) || '{}') || {}; } catch (e) { layout = {}; } }
function saveLayout() { try { localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout)); } catch (e) { } }
export function applyLayout() {
  const W = innerWidth, H = innerHeight;
  for (const id of MOVABLE) {
    const el = $(id); if (!el) continue;
    const L = layout[id];
    if (!L || L.x === undefined) { el.style.left = el.style.top = el.style.right = el.style.bottom = ''; if (id !== 'stick') el.style.margin = ''; }
    else if (id === 'stick') { el.style.left = (L.x * W) + 'px'; el.style.top = (L.y * H) + 'px'; }
    else {
      el.style.right = 'auto'; el.style.bottom = 'auto'; el.style.margin = '0';
      const w = el.offsetWidth || 56, h = el.offsetHeight || 56;
      el.style.left = Math.round(L.x * W - w / 2) + 'px'; el.style.top = Math.round(L.y * H - h / 2) + 'px';
    }
    el.style.scale = L && L.s ? String(L.s) : '';
  }
  document.documentElement.style.setProperty('--tbOpacity', String(layout._op ?? 1));
  G.stickHome = layout.stick && layout.stick.x !== undefined ? { x: layout.stick.x * W, y: layout.stick.y * H } : null;
}
function centre(el) { const r = el.getBoundingClientRect(); return { x: (r.left + r.width / 2) / innerWidth, y: (r.top + r.height / 2) / innerHeight }; }
function selectEl(id) {
  sel = id;
  for (const i of MOVABLE) $(i)?.classList.toggle('selEdit', i === id);
  const L = layout[id] || {};
  $('lySize').value = Math.round((L.s || 1) * 100); $('lySizeVal').textContent = $('lySize').value + '%';
  $('lyName').textContent = id === 'minimap' ? 'Minimap' : id === 'stick' ? 'Joystick' : id === 'tPause' ? 'Pause' : ($(id).childNodes[0]?.nodeValue || id).trim();
}
export function openLayoutEditor() {
  editing = true; document.body.classList.add('t-edit');
  $('pause').style.display = 'none'; $('layoutBar').style.display = 'flex';
  $('lyOp').value = Math.round((layout._op ?? 1) * 100); $('lyOpVal').textContent = $('lyOp').value + '%';
  selectEl('b_atk');
}
function closeLayoutEditor(save) {
  editing = false; document.body.classList.remove('t-edit');
  for (const i of MOVABLE) $(i)?.classList.remove('selEdit');
  $('layoutBar').style.display = 'none'; $('pause').style.display = '';
  if (save) saveLayout(); else { loadLayout(); }
  applyLayout();
}
function initLayout() {
  loadLayout();
  // in edit mode every button (and the minimap and joystick) can be dragged
  for (const id of MOVABLE) {
    const el = $(id); if (!el) continue;
    el.addEventListener('pointerdown', e => {
      if (!editing) return;
      e.preventDefault(); e.stopPropagation();
      selectEl(id);
      const c = id === 'stick' ? { x: parseFloat(el.style.left) / innerWidth || .12, y: parseFloat(el.style.top) / innerHeight || .8 } : centre(el);
      drag = { id, pid: e.pointerId, ox: e.clientX - c.x * innerWidth, oy: e.clientY - c.y * innerHeight };
    }, true);
  }
  addEventListener('pointermove', e => {
    if (!editing || !drag || e.pointerId !== drag.pid) return;
    const x = Math.min(.97, Math.max(.03, (e.clientX - drag.ox) / innerWidth)), y = Math.min(.97, Math.max(.03, (e.clientY - drag.oy) / innerHeight));
    layout[drag.id] = Object.assign(layout[drag.id] || {}, { x, y }); applyLayout();
  });
  addEventListener('pointerup', e => { if (drag && e.pointerId === drag.pid) drag = null; });
  $('lySize').addEventListener('input', () => { if (!sel) return; layout[sel] = Object.assign(layout[sel] || centre($(sel)), { s: $('lySize').value / 100 }); if (layout[sel].x === undefined) Object.assign(layout[sel], centre($(sel))); $('lySizeVal').textContent = $('lySize').value + '%'; applyLayout(); });
  $('lyOp').addEventListener('input', () => { layout._op = $('lyOp').value / 100; $('lyOpVal').textContent = $('lyOp').value + '%'; applyLayout(); });
  $('lySave').onclick = () => closeLayoutEditor(true);
  $('lyCancel').onclick = () => closeLayoutEditor(false);
  $('lyReset').onclick = () => { layout = {}; applyLayout(); selectEl(sel || 'b_atk'); };
  $('layoutBtn').onclick = openLayoutEditor;
  addEventListener('resize', () => setTimeout(applyLayout, 120));
  applyLayout();
}
