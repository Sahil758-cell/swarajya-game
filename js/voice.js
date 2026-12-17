// Marathi voice acting (made with Sarvam Bulbul): every story line has a voice file.
// The text on screen stays as it is; the voice speaks the Marathi version.
import { G } from './state.js';
let index = null, cur = null, on = true;
try { on = localStorage.getItem('swarajya-voice') !== 'off'; } catch (e) { }
export async function initVoice() {
  try { const r = await fetch('voice/index.json'); index = await r.json(); } catch (e) { index = null; }
  if (window.__VOICE_INDEX) index = window.__VOICE_INDEX;
}
const norm = t => (t || '').replace(/^"|"$/g, '').trim();
function find(who, text) {
  if (!index) return null;
  const d = index[norm(text)] || index[text]; if (!d) return null;
  return d[who || ''] || Object.values(d)[0];
}
export function voiceDur(who, text) { const f = find(who, text); return f ? f[1] : 0; }
export function speak(who, text) {
  stopVoice();
  if (!on || !text) return 0;
  const f = find(who, text); if (!f) return 0;
  const src = (window.__VOICE_BASE || 'voice/') + f[0];
  cur = new Audio(src); cur.volume = .95;
  // keep the voice in step with slow-motion and pauses
  cur.play().catch(() => { });
  return f[1];
}
export function stopVoice() { if (cur) { cur.pause(); cur = null; } }
export function pauseVoice(p) { if (cur) { if (p) cur.pause(); else cur.play().catch(() => { }); } }
export function voiceOn() { return on; }
export function toggleVoice() { on = !on; try { localStorage.setItem('swarajya-voice', on ? 'on' : 'off'); } catch (e) { } if (!on) stopVoice(); return on; }
void G;
