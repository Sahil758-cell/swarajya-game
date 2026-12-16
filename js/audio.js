// All sound is synthesised with Web Audio, no files needed
export const A = { ctx: null, master: null, music: null, amb: null, muted: false, tension: 0, drumT: 0, started: false };

export function initAudio() {
  if (A.ctx) { if (A.ctx.state === 'suspended') A.ctx.resume(); return; }
  try { A.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
  const c = A.ctx;
  A.master = c.createGain(); A.master.gain.value = .8; A.master.connect(c.destination);
  A.music = c.createGain(); A.music.gain.value = .0; A.music.connect(A.master);
  A.amb = c.createGain(); A.amb.gain.value = .5; A.amb.connect(A.master);
  startAmbience(); startDrone();
}
export function setMuted(m) { A.muted = m; if (A.master) A.master.gain.setTargetAtTime(m ? 0 : .8, A.ctx.currentTime, .05); }

function noiseBuf(sec) {
  const c = A.ctx, b = c.createBuffer(1, c.sampleRate * sec, c.sampleRate), d = b.getChannelData(0);
  let last = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; last = last * .98 + w * .02; d[i] = w * .5 + last * 4; }
  return b;
}
function startAmbience() {
  const c = A.ctx;
  // wind
  const w = c.createBufferSource(); w.buffer = noiseBuf(4); w.loop = true;
  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420;
  const wg = c.createGain(); wg.gain.value = .18;
  const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = .08; lg.gain.value = .1; lfo.connect(lg).connect(wg.gain); lfo.start();
  w.connect(lp).connect(wg).connect(A.amb); w.start();
  // crickets: short chirps scheduled forever
  const chirp = () => {
    if (!A.ctx) return;
    const t = c.currentTime;
    for (let k = 0; k < 3; k++) {
      const o = c.createOscillator(), g = c.createGain();
      o.frequency.value = 4300 + Math.random() * 500; o.type = 'sine';
      const s = t + k * .075; g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(.025, s + .01); g.gain.linearRampToValueAtTime(0, s + .05);
      const p = c.createStereoPanner ? c.createStereoPanner() : null;
      if (p) { p.pan.value = Math.random() * 2 - 1; o.connect(g).connect(p).connect(A.amb); } else o.connect(g).connect(A.amb);
      o.start(s); o.stop(s + .06);
    }
    setTimeout(chirp, 300 + Math.random() * 900);
  };
  chirp();
}
function startDrone() {
  // tanpura-like drone on Sa and Pa
  const c = A.ctx;
  for (const [f, v] of [[110, .05], [164.8, .035], [220, .03], [55, .05]]) {
    const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 600; lp.Q.value = 6;
    const lf = c.createOscillator(), lg = c.createGain(); lf.frequency.value = .2 + Math.random() * .3; lg.gain.value = 300; lf.connect(lg).connect(lp.frequency); lf.start();
    const g = c.createGain(); g.gain.value = v;
    o.connect(lp).connect(g).connect(A.music); o.start();
  }
}
export function musicLevel(v, tension) {
  if (!A.ctx) return;
  A.music.gain.setTargetAtTime(v, A.ctx.currentTime, .8);
  A.tension = tension;
}
// called every frame: dhol beats when there is a fight
export function tickMusic(dt) {
  if (!A.ctx || A.muted) return;
  if (A.tension <= 0) return;
  A.drumT -= dt;
  if (A.drumT <= 0) {
    const beat = A.tension > .6 ? .23 : .42;
    A.drumT += beat;
    A.step = (A.step || 0) + 1;
    const s = A.step % 8;
    if (s === 0 || s === 3 || s === 6) dhol(true); else if (A.tension > .6 || s % 2 === 0) dhol(false);
  }
}
function dhol(low) {
  const c = A.ctx, t = c.currentTime;
  const o = c.createOscillator(), g = c.createGain();
  o.frequency.setValueAtTime(low ? 95 : 220, t); o.frequency.exponentialRampToValueAtTime(low ? 48 : 140, t + .18);
  g.gain.setValueAtTime(low ? .35 * A.tension : .12 * A.tension, t); g.gain.exponentialRampToValueAtTime(.0001, t + (low ? .35 : .12));
  o.connect(g).connect(A.master); o.start(t); o.stop(t + .4);
  if (!low) noise(.05, 2500, .08 * A.tension);
}

export function tone(freq, dur, type = 'sine', vol = .2, delay = 0, slide = 0) {
  const c = A.ctx; if (!c || A.muted) return;
  const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + delay;
  o.type = type; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  o.connect(g).connect(A.master); o.start(t); o.stop(t + dur + .05);
}
export function noise(dur, f, vol = .25, q = 1.5, delay = 0) {
  const c = A.ctx; if (!c || A.muted) return;
  const b = c.createBuffer(1, Math.max(1, c.sampleRate * dur), c.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2;
  const s = c.createBufferSource(), bp = c.createBiquadFilter(), g = c.createGain();
  s.buffer = b; bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q; g.gain.value = vol;
  s.connect(bp).connect(g).connect(A.master); s.start(c.currentTime + delay);
}
export const sfx = {
  step: (run) => noise(.07, run ? 900 : 600, run ? .09 : .045, .8),
  swing: () => noise(.2, 1500, .16, 1.2),
  clang: () => { tone(1250, .3, 'triangle', .12); tone(2350, .2, 'square', .03); noise(.1, 3200, .2); },
  parry: () => { tone(1700, .5, 'triangle', .16); tone(2600, .35, 'sine', .08); noise(.08, 4000, .2); },
  hit: () => { noise(.16, 380, .4); tone(120, .14, 'sine', .25, 0, .6); },
  kill: () => { noise(.22, 300, .45); tone(80, .3, 'sine', .3, 0, .5); },
  hurt: () => { tone(95, .3, 'sawtooth', .1, 0, .7); noise(.2, 260, .3); },
  bell: () => { for (let k = 0; k < 5; k++) { tone(523, 2.6, 'sine', .22, k * .85); tone(1318, 1.6, 'sine', .07, k * .85); tone(786, 2.1, 'triangle', .06, k * .85); } },
  spot: () => { tone(330, .1, 'square', .05); tone(495, .16, 'square', .05, .09); },
  huh: () => tone(260, .18, 'triangle', .05, 0, 1.4),
  sling: () => noise(.25, 700, .12, .6),
  bow: () => { tone(180, .12, 'triangle', .12, 0, .6); noise(.12, 2600, .12, 2); },
  thud: () => { noise(.12, 200, .3); tone(70, .12, 'sine', .15); },
  creak: () => { for (let k = 0; k < 6; k++) tone(90 + Math.random() * 40, .3, 'sawtooth', .04, k * .25, 1.3); noise(1.8, 160, .15, .5); },
  win: () => { [392, 494, 587, 784, 988].forEach((f, i) => tone(f, .9, 'sawtooth', .07, i * .2)); [196, 294].forEach(f => tone(f, 2.5, 'triangle', .1, .9)); },
  tutari: () => { tone(330, 1.2, 'sawtooth', .08, 0, 1.5); tone(495, 1.4, 'sawtooth', .06, .8, 1.2); },
  eat: () => { noise(.08, 1200, .1, 2, 0); noise(.08, 1100, .1, 2, .15); },
  roll: () => noise(.3, 400, .12, .6),
  ui: () => tone(660, .08, 'triangle', .06),
  checkpoint: () => { tone(523, .25, 'triangle', .08); tone(784, .35, 'triangle', .08, .12); },
  whistle: () => { tone(1800, .18, 'sine', .08, 0, 1.3); tone(2200, .25, 'sine', .08, .2, .8); },
  neigh: () => { for (let k = 0; k < 5; k++) tone(700 - k * 60, .12, 'sawtooth', .05, k * .09, 1.2); },
  hoof: () => { noise(.05, 300, .12, 1); noise(.05, 260, .1, 1, .08); },
  cannon: () => { noise(1.2, 90, .6, .5); tone(45, 1.2, 'sine', .4, 0, .5); },
  drums: () => { for (let k = 0; k < 8; k++) { tone(80, .3, 'sine', .3, k * .25, .5); noise(.08, 600, .1, 1, k * .25 + .12); } },
  horn: () => { tone(220, 1.6, 'sawtooth', .09, 0, 1.02); tone(330, 1.4, 'sawtooth', .06, .1, 1.02); },
  roar: () => { noise(1.1, 220, .35, .45); tone(110, 1, 'sawtooth', .09, 0, .55); tone(75, 1.1, 'sine', .25, 0, .6); },
  temple: () => { tone(880, 2.2, 'sine', .07); tone(1320, 1.4, 'sine', .03); tone(660, 2.6, 'triangle', .04, .02); },
  moo: () => { tone(140, .9, 'sawtooth', .05, 0, .8); tone(150, .5, 'sine', .08, .3, .9); },
  rankup: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, 1.2, 'triangle', .1, i * .15)); tone(262, 2.5, 'sawtooth', .05, .6); },
};
