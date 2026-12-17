// One shared game state object, filled in by the other modules
export const G = {
  // how far the camera may tilt: much further while aiming, so you can shoot up at walls or down into valleys
  pitchRange() { return this.player && this.player.aiming ? [-1.35, 1.35] : [-.35, 1.2]; },
  scene: null, camera: null, renderer: null,
  keys: {}, mouse: { l: false, r: false }, locked: false, pressed: {},
  cam: { yaw: 0, pitch: .3, dist: 6.2, shake: 0 },
  mode: 'menu',          // menu | cutscene | talk | play | dead | won | end | map
  paused: false,
  time: 0, clock: 0,
  player: null, horse: null,
  guards: [], allies: [], npcs: [], projectiles: [],
  torches: [],
  alarm: false, bell: false, gateOpened: false,
  izzat: 0,
  stats: { silent: 0, kills: 0, parries: 0, stones: 0, lostAllies: 0 },
  mission: null,         // the running mission, or null in free roam
  progress: { done: 0, izzat: 0, outposts: [], horse: false, best: {} },
  squadMode: 'follow',
  noises: [], world: {}, hooks: {},
  attackTokens: 0, slowmo: 0,
  touchMode: false, touchMove: { x: 0, y: 0 },
  tod: 20.5,             // time of day in hours
};
export const RANKS = ['Mavala', 'Naik', 'Havaldar', 'Jumledar', 'Subhedar', 'Hazari', 'Panch-Hazari', 'Sarnobat', 'Sarsenapati'];
export function saveProgress() {
  G.progress.izzat = G.izzat; G.progress.tod = G.tod; G.progress.v = 2;
  try { localStorage.setItem('swarajya-save', JSON.stringify(G.progress)); } catch (e) { }
}
export function loadProgress() {
  try { const s = JSON.parse(localStorage.getItem('swarajya-save') || 'null'); if (s && typeof s.done === 'number') { if (!s.v) { if (s.done >= 2) s.done++; s.v = 2; } Object.assign(G.progress, s); G.izzat = s.izzat || 0; if (typeof s.tod === 'number') G.tod = s.tod; return true; } } catch (e) { }
  return false;
}
export function resetProgress() {
  G.progress = { done: 0, izzat: 0, outposts: [], horse: false, best: {} }; G.izzat = 0;
  try { localStorage.removeItem('swarajya-save'); } catch (e) { }
}
