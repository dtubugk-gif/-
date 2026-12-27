/* Glassfall sound: all synthesised, nothing to download.
   Each tower rings its own note as the marble goes through, so every solution plays its own tune. */
(function (root) {
  'use strict';
  const A = root.Sound = { on: true }; let ctx, out, wet, roll, rollGain, rollFilter, voices = 0;
  const SCALE = [0, 2, 4, 7, 9]; // major pentatonic: any order sounds fine
  const freq = n => 261.63 * Math.pow(2, (SCALE[((n % 5) + 5) % 5] + 12 * Math.floor(n / 5)) / 12);

  function start() { // browsers only allow sound after a tap
    if (ctx) { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return; }
    const C = root.AudioContext || root.webkitAudioContext; if (!C) return;
    try { ctx = new C(); } catch (e) { return; }
    const comp = ctx.createDynamicsCompressor(); comp.connect(ctx.destination);
    out = ctx.createGain(); out.gain.value = A.on ? .8 : 0; out.connect(comp);
    const len = ctx.sampleRate * 1.6, ir = ctx.createBuffer(2, len, ctx.sampleRate); // a small bright room
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
    const rv = ctx.createConvolver(); rv.buffer = ir; wet = ctx.createGain(); wet.gain.value = .22; wet.connect(rv); rv.connect(out);
    const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), nd = nb.getChannelData(0); let b = 0; for (let i = 0; i < nd.length; i++) { b = b * .96 + (Math.random() * 2 - 1) * .04; nd[i] = b * 6; }
    roll = ctx.createBufferSource(); roll.buffer = nb; roll.loop = true; rollFilter = ctx.createBiquadFilter(); rollFilter.type = 'bandpass'; rollFilter.Q.value = 1.4; rollGain = ctx.createGain(); rollGain.gain.value = 0; roll.connect(rollFilter); rollFilter.connect(rollGain); rollGain.connect(out); roll.start();
    A.noise = nb;
  }
  function tone(f, t, len, vol, type, echo) {
    if (voices > 26) return; voices++;
    const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type || 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .004); g.gain.exponentialRampToValueAtTime(.0001, t + len);
    o.connect(g); g.connect(out); if (echo) g.connect(wet); o.start(t); o.stop(t + len + .05); o.onended = () => { voices--; g.disconnect(); };
  }
  const glass = (n, t, vol) => { const f = freq(n); tone(f, t, 1.5, vol, 'sine', 1); tone(f * 2.76, t, .5, vol * .35, 'sine', 1); tone(f * 5.4, t, .16, vol * .22, 'sine', 1); }; // partials of a struck glass bar
  function puff(t, len, vol, f, q) { const s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = A.noise; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q || 1; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + len); s.connect(b); b.connect(g); g.connect(out); s.start(t, Math.random()); s.stop(t + len + .02); s.onended = () => g.disconnect(); }
  const play = f => (...a) => { if (!A.on || !ctx || ctx.state !== 'running') return; f(ctx.currentTime + .001, ...a); };

  A.start = start;
  A.set = v => { A.on = v; if (ctx) out.gain.setTargetAtTime(v ? .8 : 0, ctx.currentTime, .03); };
  A.note = play((t, n, v) => glass(n, t, v || .16));
  A.lift = play(t => { puff(t, .07, .5, 1900); tone(520, t, .10, .05, 'sine'); });
  A.place = play((t, h) => { puff(t, .06, 1.1, 900); tone(190 - (h || 1) * 14, t, .13, .22, 'sine'); tone(1450, t, .05, .04, 'sine', 1); });
  A.turn = play(t => { puff(t, .05, .8, 2600, 2); tone(880, t + .05, .05, .03, 'triangle'); });
  A.no = play(t => { tone(150, t, .16, .16, 'triangle'); tone(142, t + .07, .16, .12, 'triangle'); });
  A.tap = play(t => { puff(t, .04, .6, 1500, 2); });
  A.spring = play(t => { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(170, t); o.frequency.exponentialRampToValueAtTime(760, t + .16); g.gain.setValueAtTime(.2, t); g.gain.exponentialRampToValueAtTime(.0001, t + .32); o.connect(g); g.connect(out); g.connect(wet); o.start(t); o.stop(t + .34); });
  A.flip = play(t => { tone(620, t, .05, .1, 'square'); tone(410, t + .06, .06, .08, 'square'); });
  A.knock = play((t, v) => { const k = Math.min(1, v / 6); puff(t, .05, 1.6 * k, 1250, 2.4); tone(300, t, .09, .2 * k, 'sine'); });
  A.miss = play(t => { tone(196, t, .4, .12, 'triangle', 1); tone(165, t + .14, .55, .12, 'triangle', 1); });
  A.goal = play((t, notes) => { // the notes of this run, played back as a music box, then a chord
    glass(5, t, .16); const l = notes.slice(-9); l.forEach((n, i) => glass(n + 5, t + .22 + i * .11, .10)); const e = t + .28 + l.length * .11; [0, 2, 4, 5, 7].forEach((n, i) => glass(n + 5, e + i * .045, .13));
  });
  A.star = play((t, i) => glass(7 + i * 2, t, .14));
  A.rolling = (v, air) => { if (!ctx) return; const q = !A.on ? 0 : air ? 0 : Math.min(.5, v * .075); rollGain.gain.setTargetAtTime(q, ctx.currentTime, .03); rollFilter.frequency.setTargetAtTime(260 + v * 190, ctx.currentTime, .04); };
})(self);
