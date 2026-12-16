// Touch controls for phones and tablets
import { G } from './state.js';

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
}

const BUTTONS = {
  atk: { down: () => { G.pressed.attack = true; } },
  blk: { down: () => { G.keys.KeyQ = true; }, up: () => { G.keys.KeyQ = false; } },
  roll: { down: () => { G.pressed.KeyF = true; } },
  weapon: { down: () => { G.pressed.KeyB = true; } },
  use: { down: () => { G.keys.KeyE = true; G.pressed.KeyE = true; }, up: () => { G.keys.KeyE = false; } },
  squad: { down: () => { G.pressed.KeyG = true; } },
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
    if (stick && e.pointerId === stick.id) { setStick(e.clientX, e.clientY); return; }
    const l = looks.get(e.pointerId);
    if (l) {
      const k = G.player && G.player.aiming ? .4 : 1;
      G.cam.yaw -= (e.clientX - l.x) * .0065 * k;
      G.cam.pitch = Math.max(-.35, Math.min(1.2, G.cam.pitch + (e.clientY - l.y) * .005 * k));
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
      b.held = e.pointerId; el.classList.add('down'); b.down();
    });
  }
  // tap anywhere to skip a cutscene or move on in a conversation
  $('tapZone').addEventListener('pointerdown', e => { e.preventDefault(); G.pressed.Space = true; G.pressed.KeyE = true; });
  $('tPause').addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); onPause(); });
  addEventListener('blur', () => { releaseStick(); looks.clear(); G.keys.KeyQ = false; G.keys.KeyE = false; });
}

// called every frame: show the right layer and the state of toggles
export function updateTouchUI() {
  const play = G.mode === 'play' && !G.paused;
  const b = document.body;
  b.classList.toggle('t-play', play);
  b.classList.toggle('t-tap', (G.mode === 'cutscene' || G.mode === 'talk') && !G.paused);
  if (!play && stick) releaseStick();
  if (!play) looks.clear();
  if (G.player) {
    $('b_crouch').classList.toggle('on', !!G.player.crouch);
    $('b_squad').querySelector('small').textContent = G.squadMode === 'hold' ? 'Hold' : 'Follow';
    const pl = G.player, w = pl.weapon;
    $('b_weapon').firstChild.nodeValue = w === 'bow' ? 'Bow' : w === 'sling' ? 'Sling' : 'Sword';
    $('b_weapon').querySelector('small').textContent = w === 'bow' ? pl.arrows : w === 'sling' ? pl.stones : 'switch';
    $('b_blk').textContent = w === 'sword' ? 'Shield' : 'Aim';
    $('b_atk').textContent = w === 'bow' ? 'Shoot' : w === 'sling' ? 'Throw' : 'Strike';
    $('b_horse').style.visibility = G.progress.horse ? 'visible' : 'hidden';
    $('b_squad').style.visibility = G.allies.some(a => a.squad) ? 'visible' : 'hidden';
  }
  b.classList.toggle('portrait', innerHeight > innerWidth);
  b.classList.toggle('t-use', !!G.promptOn);
  b.classList.toggle('no-stones', !G.player || G.player.stones <= 0);
}
