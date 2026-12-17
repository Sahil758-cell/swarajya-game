// World map screen with fast travel
import { G, RANKS } from './state.js';
import { HALF, FORTS, SITES, OUTPOSTS, H, PI } from './util.js';
import { mapCanvas } from './world.js';
import { objectiveTarget, MISSION_LIST, advMarkers, advArea } from './mission.js';
import { mountHorse } from './actors.js';
import { toast } from './hud.js';

const $ = id => document.getElementById(id);
let base = null;
export function mapOpen() { return $('mapScreen').style.display === 'grid'; }
export function toggleMap(force) {
  const open = force !== undefined ? force : !mapOpen();
  if (open && G.mode !== 'play') return;
  $('mapScreen').style.display = open ? 'grid' : 'none';
  G.paused = open;
  if (open) { try { document.exitPointerLock(); } catch (e) { } draw(); }
}
function draw() {
  if (!base) base = mapCanvas(512);
  const c = $('mapCanvas'), x = c.getContext('2d'), S = c.width;
  x.drawImage(base, 0, 0, S, S);
  const P = (wx, wz) => [(wx + HALF) / (HALF * 2) * S, (wz + HALF) / (HALF * 2) * S];
  const label = (t, px, py, col = '#f3ead8') => { x.font = '600 13px Mukta, sans-serif'; x.textAlign = 'center'; x.lineWidth = 3; x.strokeStyle = 'rgba(5,7,20,.85)'; x.strokeText(t, px, py); x.fillStyle = col; x.fillText(t, px, py); };
  const done = G.progress.done;
  const ownFort = id => { const i = MISSION_LIST.findIndex(m => m.id === id); return i >= 0 && done > i; };
  for (const f of FORTS) {
    const [px, py] = P(f.x, f.z), own = ownFort(f.id) || (f.id === 'torna' && done >= 1);
    x.fillStyle = own ? '#ff8a1e' : '#3e7a3a'; x.strokeStyle = '#111'; x.lineWidth = 2;
    x.beginPath(); x.arc(px, py, 7, 0, PI * 2); x.fill(); x.stroke();
    label(f.name, px, py - 12, own ? '#ffc46b' : '#f3ead8');
  }
  for (const o of OUTPOSTS) { const [px, py] = P(o.x, o.z), own = G.progress.outposts.includes(o.id); x.fillStyle = own ? '#ff8a1e' : '#c0392b'; x.fillRect(px - 4, py - 4, 8, 8); }
  for (const k of ['hub', 'khind', 'salher', 'jawali']) { const s = SITES[k], [px, py] = P(s.x, s.z); label(s.name, px, py + (k === 'hub' ? 18 : 4), '#d9d2c2'); }
  { const [px, py] = P(SITES.hub.x, SITES.hub.z); x.fillStyle = '#ffc46b'; x.beginPath(); x.moveTo(px, py - 7); x.lineTo(px + 7, py); x.lineTo(px + 5, py + 6); x.lineTo(px - 5, py + 6); x.lineTo(px - 7, py); x.fill(); }
  for (const a of advMarkers()) { const [px, py] = P(a.x, a.z); x.fillStyle = '#ffc46b'; x.strokeStyle = '#140c04'; x.lineWidth = 2; x.beginPath(); x.arc(px, py, 7, 0, PI * 2); x.fill(); x.stroke(); x.fillStyle = '#140c04'; x.font = 'bold 11px sans-serif'; x.textAlign = 'center'; x.fillText('!', px, py + 4); }
  { const [px, py] = P(-205, 118); if (!(G.progress.adv || {}).tiger && G.progress.done >= 2) label('Kumbhe forest', px, py, '#e8a060'); }
  { const ar = advArea(); if (ar) { const [px, py] = P(ar.x, ar.z); x.strokeStyle = '#ff8a1e'; x.setLineDash([5, 4]); x.lineWidth = 2; x.beginPath(); x.arc(px, py, Math.max(8, ar.r * S / 1280), 0, PI * 2); x.stroke(); x.setLineDash([]); } }
  const t = objectiveTarget();
  if (t) { const [px, py] = P(t.x, t.z); x.strokeStyle = '#ff8a1e'; x.lineWidth = 3; x.beginPath(); x.arc(px, py, 11 + Math.sin(performance.now() / 200) * 2, 0, PI * 2); x.stroke(); }
  const p = G.player, [px, py] = P(p.pos.x, p.pos.z);
  x.save(); x.translate(px, py); x.rotate(-p.yaw + PI); x.fillStyle = '#fff'; x.strokeStyle = '#000'; x.lineWidth = 1.5;
  x.beginPath(); x.moveTo(0, -9); x.lineTo(6, 7); x.lineTo(0, 3); x.lineTo(-6, 7); x.closePath(); x.fill(); x.stroke(); x.restore();
  // fast travel list
  const list = $('travel'); list.innerHTML = '';
  const can = !G.mission && !G.guards.some(g => !g.dead && g.active && g.state === 'chase');
  $('travelNote').textContent = G.mission ? 'Fast travel is closed during a mission.' : can ? 'Fast travel to a place you know:' : 'You can\'t travel while enemies are chasing you.';
  const spots = [['Maval village', SITES.hub.x + 4, SITES.hub.z + 10]];
  const next = MISSION_LIST[done];
  if (next) { const a = next.giver.at(); spots.push([`Next mission: ${next.place}`, a.x + 3, a.z + 3]); }
  for (const f of FORTS) if (ownFort(f.id)) { const r = f.rw - 4, a = f.gate; spots.push([f.name, f.x + Math.sin(a) * r, f.z + Math.cos(a) * r]); }
  for (const o of OUTPOSTS) if (G.progress.outposts.includes(o.id)) spots.push([o.name, o.x, o.z + 12]);
  for (const [name, tx, tz] of spots) {
    const b = document.createElement('button'); b.className = 'go alt'; b.textContent = name; b.disabled = !can;
    b.onclick = () => { if (G.player.riding) mountHorse(false); G.player.pos.set(tx, H(tx, tz), tz); if (G.horse) G.horse.rig.root.visible = false; toggleMap(false); toast('Arrived: ' + name, 'good'); };
    list.appendChild(b);
  }
  $('mapRank').textContent = `${RANKS[done]} · Izzat ${G.izzat} · Missions ${done}/8 · Outposts ${G.progress.outposts.length}/${OUTPOSTS.length}`;
}
export function initMap() {
  $('mapClose').onclick = () => toggleMap(false);
  setInterval(() => { if (mapOpen()) draw(); }, 400);
}
