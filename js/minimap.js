// Rotating minimap: terrain, roads, forts, objective, enemies as pointers, allies, horse and adventure givers
import * as THREE from 'three';
import { G } from './state.js';
import { HALF, PI, clamp } from './util.js';
import { mapCanvas } from './world.js';
import { objectiveTarget, advMarkers, advArea } from './mission.js';

const V = new THREE.Vector3();
let base = null, cv = null, ctx = null, acc = 0, rangeIdx = 0;
const RANGES = [70, 130];
const BASE = 768;
export function initMinimap() {
  cv = document.getElementById('minimap'); ctx = cv.getContext('2d');
  cv.addEventListener('click', () => { rangeIdx = (rangeIdx + 1) % RANGES.length; });
  base = mapCanvas(BASE);
}
export function updateMinimap(dt) {
  if (!cv || G.mode === 'menu' || !G.player || !base) return;
  acc += dt; if (acc < 1 / 20) return; acc = 0;
  const S = cv.width, R = S / 2, range = RANGES[rangeIdx], k = R / range; // pixels per metre
  const p = G.player.pos, yaw = G.cam.yaw;
  ctx.clearRect(0, 0, S, S);
  ctx.save();
  ctx.beginPath(); ctx.arc(R, R, R - 2, 0, PI * 2); ctx.clip();
  ctx.fillStyle = '#16202a'; ctx.fillRect(0, 0, S, S);
  ctx.translate(R, R);
  const rot = -PI / 2 - Math.atan2(Math.cos(yaw), Math.sin(yaw)); // camera forward points up
  ctx.rotate(rot);
  // terrain image, positioned so the player is at the centre
  const mpp = HALF * 2 / BASE; // metres per base pixel
  const sx = (p.x + HALF) / mpp, sz = (p.z + HALF) / mpp;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(base, -sx * mpp * k, -sz * mpp * k, BASE * mpp * k, BASE * mpp * k);
  // daylight tint
  ctx.fillStyle = `rgba(8,12,30,${.28 * (G.world.night ?? 1)})`; ctx.fillRect(-S, -S, S * 2, S * 2);
  const W = (x, z) => [(x - p.x) * k, (z - p.z) * k];
  const inside = (x, y, m = 0) => x * x + y * y < (R - m) ** 2;
  // arrows you can pick up
  ctx.fillStyle = '#f3e2b8';
  for (const a of G.arrows) { if (!a.stuck || a.noPick || (a.on && !a.on.dead)) continue; a.m.getWorldPosition(V); const [x, y] = W(V.x, V.z); if (inside(x, y, 3)) ctx.fillRect(x - 1.2, y - 1.2, 2.4, 2.4); }
  // search area for adventures like the tiger hunt
  const ar = advArea();
  if (ar) { const [x, y] = W(ar.x, ar.z); ctx.fillStyle = 'rgba(255,138,30,.14)'; ctx.strokeStyle = 'rgba(255,138,30,.8)'; ctx.setLineDash([4, 3]); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, ar.r * k, 0, PI * 2); ctx.fill(); ctx.stroke(); ctx.setLineDash([]); }
  // allies
  for (const a of G.allies) { if (a.dead) continue; const [x, y] = W(a.pos.x, a.pos.z); if (!inside(x, y, 4)) continue; ctx.fillStyle = a.hero ? '#ffd27a' : '#6ee07a'; ctx.beginPath(); ctx.arc(x, y, a.hero ? 3.6 : 2.6, 0, PI * 2); ctx.fill(); }
  // horse
  if (G.horse && G.horse.rig.root.visible && !G.player.riding) { const [x, y] = W(G.horse.pos.x, G.horse.pos.z); if (inside(x, y, 4)) { ctx.fillStyle = '#d8b48a'; ctx.fillRect(x - 3, y - 3, 6, 6); } }
  // adventure givers
  for (const m of advMarkers()) { const [x, y] = W(m.x, m.z); if (!inside(x, y, 6)) continue; ctx.save(); ctx.translate(x, y); ctx.rotate(-rot); ctx.fillStyle = '#ffc46b'; ctx.beginPath(); ctx.arc(0, 0, 5.5, 0, PI * 2); ctx.fill(); ctx.fillStyle = '#140c04'; ctx.font = 'bold 9px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('!', 0, 3.3); ctx.restore(); }
  // enemies: pointers that show which way they face; orange when searching, red when they have seen you
  for (const g of G.guards) {
    if (g.dead || !g.active) continue;
    const [x, y] = W(g.pos.x, g.pos.z); if (!inside(x, y, 5)) continue;
    const col = g.state === 'chase' ? '#ff3b2f' : g.state === 'search' || g.state === 'suspicious' || g.detect > .35 ? '#ffa23a' : '#e8e2d4';
    ctx.save(); ctx.translate(x, y); ctx.rotate(Math.atan2(Math.cos(g.yaw), Math.sin(g.yaw)) - PI / 2);
    // sight cone for calm guards
    if (g.state !== 'chase' && !g.beast && !g.sleep) { ctx.fillStyle = 'rgba(255,230,160,.13)'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 14 * k * (g.torch ? 1.2 : 1) * 1.1, PI / 2 - .55, PI / 2 + .55); ctx.closePath(); ctx.fill(); }
    ctx.fillStyle = col; ctx.strokeStyle = '#140c04'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(0, 6.5); ctx.lineTo(4.2, -4); ctx.lineTo(0, -1.6); ctx.lineTo(-4.2, -4); ctx.closePath(); ctx.fill(); ctx.stroke();
    if (g.type === 'boss' || g.beast) { ctx.strokeStyle = col; ctx.beginPath(); ctx.arc(0, 0, 8, 0, PI * 2); ctx.stroke(); }
    ctx.restore();
  }
  // objective: a diamond, pinned to the edge when it is far away
  const t = objectiveTarget();
  if (t) {
    let [x, y] = W(t.x, t.z); const d = Math.hypot(x, y), lim = R - 9;
    const edge = d > lim; if (edge) { x *= lim / d; y *= lim / d; }
    ctx.save(); ctx.translate(x, y); ctx.rotate(-rot + PI / 4);
    ctx.fillStyle = '#ff8a1e'; ctx.strokeStyle = '#140c04'; ctx.lineWidth = 2; ctx.fillRect(-5, -5, 10, 10); ctx.strokeRect(-5, -5, 10, 10);
    ctx.restore();
  }
  ctx.restore();
  // player arrow (always pointing the way the player faces, relative to the camera)
  ctx.save(); ctx.translate(R, R); ctx.rotate(-(G.player.yaw - yaw));
  ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#140c04'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(5.5, 6); ctx.lineTo(0, 3); ctx.lineTo(-5.5, 6); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
  // ring, north marker and scale
  ctx.strokeStyle = 'rgba(240,226,200,.55)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(R, R, R - 2, 0, PI * 2); ctx.stroke();
  const na = rot - PI / 2; // world -z is north on the map
  const nx = R + Math.cos(na) * (R - 9), ny = R + Math.sin(na) * (R - 9);
  ctx.fillStyle = '#140c04'; ctx.beginPath(); ctx.arc(nx, ny, 7, 0, PI * 2); ctx.fill();
  ctx.fillStyle = '#ffc46b'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('N', nx, ny + 3.5);
  ctx.fillStyle = 'rgba(240,226,200,.8)'; ctx.font = '600 9px sans-serif'; ctx.fillText(range + ' m', R, S - 7);
}
