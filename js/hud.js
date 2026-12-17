import { speak, stopVoice } from './voice.js';
import { G } from './state.js';
const $ = id => document.getElementById(id);

export function toast(t, cls = '') {
  const box = $('msgs'); if (!box) return;
  if (box.childElementCount > 3) box.firstElementChild.remove();
  const d = document.createElement('div'); d.className = 'msg ' + cls; d.textContent = t; box.appendChild(d);
  setTimeout(() => d.remove(), 2600);
}
export function addIzzat(n, why) {
  G.izzat = Math.max(0, G.izzat + n);
  $('izzat').textContent = G.izzat;
  if (why) toast((n > 0 ? '+' : '−') + Math.abs(n) + ' Izzat · ' + why, n > 0 ? 'good' : 'bad');
}
let subT = null;
export function subtitle(who, text, dur = 4, voice = true) {
  const s = $('sub');
  if (voice) { if (text) { const vd = speak(who, text); if (vd) dur = Math.max(dur, vd + .4); } else stopVoice(); }
  s.innerHTML = '';
  if (!text) { s.style.opacity = 0; return; }
  if (who) { const b = document.createElement('b'); b.textContent = who; s.appendChild(b); }
  s.appendChild(document.createTextNode(text));
  s.style.opacity = 1;
  clearTimeout(subT); subT = setTimeout(() => { s.style.opacity = 0; }, dur * 1000);
}
export function flash(kind) {
  const el = $(kind === 'parry' ? 'parryFx' : 'hurt');
  el.style.transition = 'none'; el.style.opacity = kind === 'parry' ? .55 : .85;
  requestAnimationFrame(() => { el.style.transition = 'opacity .45s'; el.style.opacity = 0; });
}

// big centred title when a mission or adventure starts
let chT = null;
export function chapter(kind, title, line = '', dur = 4.5) {
  const el = document.getElementById('chapter'); if (!el) return;
  document.getElementById('chKind').textContent = kind; document.getElementById('chTitle').textContent = title; document.getElementById('chLine').textContent = line;
  el.classList.add('on'); clearTimeout(chT); chT = setTimeout(() => el.classList.remove('on'), dur * 1000);
}
