// Voice clips (embedded), synthesised effects and music. No network.
import { WORDS } from './engine.js';
let ctx, master, music, voice, conf = { sfx: true, music: true, heb: true, slow: false }, cur, buf = new Map();
const CLIPS = () => window.__AUDIO || {};
const slug = w => w.toLowerCase().replace(/[^a-z]+/g, '_');
export const setAudio = s => { conf = s; if (music) music.gain.setTargetAtTime(s.music ? .16 : 0, ctx.currentTime, .1); };
export function unlock() {
  if (!ctx) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return; ctx = new C(); master = ctx.createDynamicsCompressor(); master.connect(ctx.destination); voice = ctx.createGain(); voice.gain.value = 1.25; voice.connect(master); music = ctx.createGain(); music.gain.value = conf.music ? .16 : 0; music.connect(master); }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
}
export const pause = on => { if (!ctx) return; on ? ctx.suspend().catch(() => {}) : ctx.resume().catch(() => {}); if (on && window.speechSynthesis) speechSynthesis.cancel(); };
async function clip(name) {
  if (buf.has(name)) return buf.get(name);
  const s = CLIPS()[name]; if (!s) return null; const b = Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const a = await ctx.decodeAudioData(b.buffer); buf.set(name, a); return a;
}
let turn = 0;
export async function play(name) { // resolves when the clip has finished or been replaced
  if (!ctx) return; const me = ++turn; let a; try { a = await clip(name); } catch { return; } if (!a || me !== turn) return;
  try { cur?.stop(); } catch { } const n = ctx.createBufferSource(); n.buffer = a; n.connect(voice); cur = n;
  if (conf.music) { music.gain.setTargetAtTime(.05, ctx.currentTime, .04); music.gain.setTargetAtTime(.16, ctx.currentTime + a.duration, .3); }
  await new Promise(r => { n.onended = r; n.start(); setTimeout(r, a.duration * 1000 + 400); });
}
export function speak(text, lang = 'en-US', rate = .85) {
  const S = window.speechSynthesis; if (!S || (lang.startsWith('he') && !conf.heb)) return false;
  const vs = S.getVoices(), l = lang.slice(0, 2), v = vs.find(v => v.lang.toLowerCase().startsWith(l) || (l === 'he' && v.lang.toLowerCase().startsWith('iw'))); if (l === 'he' && !v) return false;
  S.cancel(); const u = new SpeechSynthesisUtterance(text); u.lang = lang; u.rate = rate; if (v) u.voice = v; S.speak(u); return true;
}
export const hasHebrew = () => !!window.speechSynthesis?.getVoices().some(v => /^(he|iw)/i.test(v.lang));
export function say(id, slow = conf.slow) { const n = slug(id); if (CLIPS()[n]) return play(slow ? n + '~slow' : n); speak(WORDS[id]?.en ?? id, 'en-US', slow ? .6 : .85); return Promise.resolve(); }
export const praise = () => play('p-good' + (1 + Math.random() * 6 | 0));

/* effects */
function tone(f, t0, len, { type = 'sine', to = f, g = .2, at = 0 } = {}) { const o = ctx.createOscillator(), v = ctx.createGain(), t = ctx.currentTime + t0; o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + len); v.gain.setValueAtTime(.0001, t); v.gain.exponentialRampToValueAtTime(g, t + .008 + at); v.gain.exponentialRampToValueAtTime(.0001, t + len); o.connect(v).connect(master); o.start(t); o.stop(t + len + .02); }
let nb; function noise(t0, len, { f = 1200, to = f, q = 1, g = .25, type = 'bandpass' } = {}) { if (!nb) { nb = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } const n = ctx.createBufferSource(), b = ctx.createBiquadFilter(), v = ctx.createGain(), t = ctx.currentTime + t0; n.buffer = nb; n.loop = true; b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f, t); b.frequency.exponentialRampToValueAtTime(Math.max(30, to), t + len); v.gain.setValueAtTime(g, t); v.gain.exponentialRampToValueAtTime(.0001, t + len); n.connect(b).connect(v).connect(master); n.start(t); n.stop(t + len); }
const SCALE = [0, 2, 4, 7, 9], hz = n => 440 * 2 ** (n / 12);
const FX = {
  tap: () => tone(520, 0, .07, { type: 'triangle', to: 760, g: .12 }),
  right: k => { const b = -5 + Math.min(k, 10) * 1; [0, 4, 7].forEach((n, i) => tone(hz(b + n + 3), i * .055, .22, { type: 'triangle', g: .17 })); },
  wrong: () => { tone(220, 0, .28, { type: 'sawtooth', to: 90, g: .1 }); tone(160, .05, .25, { type: 'square', to: 70, g: .05 }); },
  tongue: () => { tone(260, 0, .1, { to: 1300, g: .16 }); tone(900, .13, .14, { to: 200, g: .12 }); },
  gulp: () => tone(300, 0, .16, { to: 90, g: .3 }),
  coin: () => { tone(988, 0, .07, { type: 'square', g: .05 }); tone(1319, .06, .16, { type: 'square', g: .05 }); },
  jump: () => tone(240, 0, .22, { to: 720, type: 'triangle', g: .14 }),
  land: () => { noise(0, .12, { f: 300, to: 90, g: .4, type: 'lowpass' }); tone(120, 0, .12, { to: 50, g: .3 }); },
  swoosh: () => noise(0, .2, { f: 700, to: 2600, g: .1 }),
  laser: () => { tone(1500, 0, .13, { type: 'sawtooth', to: 240, g: .07 }); tone(900, 0, .1, { type: 'square', to: 160, g: .04 }); },
  boom: () => { noise(0, .7, { f: 1600, to: 60, g: .6, type: 'lowpass', q: .4 }); tone(130, 0, .5, { to: 34, g: .5 }); },
  zap: () => { for (let i = 0; i < 5; i++) tone(200 + Math.random() * 900, i * .04, .05, { type: 'sawtooth', g: .07 }); },
  sizzle: () => noise(0, .6, { f: 5200, to: 2400, g: .22, q: .6 }),
  win: () => [0, 4, 7, 12, 16, 19, 24].forEach((n, i) => tone(hz(n - 5), i * .085, .5, { type: 'triangle', g: .15 })),
  open: () => [0, 7, 12, 19].forEach((n, i) => tone(hz(n), i * .06, .35, { g: .13 })),
  combo: k => { for (let i = 0; i < 5; i++) tone(hz(SCALE[i % 5] + 12 + (k > 8 ? 5 : 0)), i * .045, .18, { type: 'square', g: .05 }); },
  roar: () => { tone(90, 0, .8, { type: 'sawtooth', to: 48, g: .3 }); noise(0, .7, { f: 400, to: 140, g: .25 }); },
};
export const fx = (n, k = 0) => { if (ctx && conf.sfx && ctx.state === 'running') try { FX[n](k); } catch { } };

/* music: a small generative loop per place */
const TUNES = { coaster: [146, [-3, 0, 5, 7], 'sawtooth'], home: [96, [0, 9, 5, 7], 'triangle'], run: [138, [0, 0, 5, 7], 'square'], catch: [104, [-3, 0, 5, 2], 'sine'], space: [126, [-3, -3, 2, 4], 'sawtooth'], tower: [116, [0, 5, 9, 7], 'triangle'], lava: [132, [-3, 1, 0, 4], 'square'] };
let tune, timer, step = 0, next = 0, heat = 0; export const setHeat = k => heat = k;
export function setTune(n) { if (tune === n) return; tune = n; step = 0; if (!ctx) return; next = ctx.currentTime + .1; clearInterval(timer); if (n) timer = setInterval(sched, 60); }
export const startMusic = n => { unlock(); tune = null; setTune(n); };
function note(f, t, len, type, g) { const o = ctx.createOscillator(), v = ctx.createGain(); o.type = type; o.frequency.value = f; v.gain.setValueAtTime(.0001, t); v.gain.exponentialRampToValueAtTime(g, t + .01); v.gain.exponentialRampToValueAtTime(.0001, t + len); o.connect(v).connect(music); o.start(t); o.stop(t + len + .02); }
function sched() {
  if (!ctx || ctx.state !== 'running' || !conf.music) { next = ctx ? ctx.currentTime + .1 : 0; return; } if (next < ctx.currentTime - .3) next = ctx.currentTime;
  const [bpm, chords, type] = TUNES[tune] || TUNES.home, d = 60 / (bpm + heat * 3) / 4;
  while (next < ctx.currentTime + .2) {
    const s = step % 16, root = chords[(step >> 4) % 4], r = Math.sin(step * 12.9898 + (step >> 6) * 4.1) * 43758.5453, x = r - Math.floor(r);
    if (s % 8 === 0 || s === 6) note(hz(root - 24), next, d * 3.4, 'triangle', .75); if (s % 2 === 0 && x > .32) note(hz(root + SCALE[x * 97 % 5 | 0] + (x > .75 ? 12 : 0)), next, d * 2.2, type, type === 'triangle' || type === 'sine' ? .3 : .11);
    if (s % 4 === 2) note(hz(root + 4), next, d * 1.1, 'sine', .16); if (tune !== 'home' && s % 4 === 0) { const o = ctx.createOscillator(), v = ctx.createGain(); o.frequency.setValueAtTime(140, next); o.frequency.exponentialRampToValueAtTime(40, next + .1); v.gain.setValueAtTime(.7, next); v.gain.exponentialRampToValueAtTime(.001, next + .13); o.connect(v).connect(music); o.start(next); o.stop(next + .15); }
    next += d; step++;
  }
}
