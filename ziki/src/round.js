// One round of any game: asks questions, scores answers, reports to the engine, drives the HUD.
import { Picker } from './engine.js';
import * as A from './audio.js';

export class Round {
  constructor({ engine, pool, game, hud, secs = 60, onEnd, test = null }) {
    Object.assign(this, { e: engine, game, hud, secs, onEnd, test }); this.pick = new Picker(engine, pool);
    this.t = 0; this.flies = 0; this.combo = 0; this.top = 0; this.right = 0; this.asked = 0; this.log = {}; this.q = null; this.over = false; this.score = 0; hud.start(this);
  }
  get left() { return Math.max(0, this.secs - this.t); }
  tick(dt) { if (this.over) return; if (this.q || this.running) this.t += dt; this.hud.time(this.test ? 1 - this.asked / this.test.total : this.left / this.secs); if (!this.test && this.t >= this.secs && !this.hold) this.end(); }
  end() { if (this.over) return; this.over = true; A.setHeat(0); this.onEnd(this); }
  /* max/min: how many choices this game can show. Returns { id, opts, mode, limit }. */
  ask({ min = 2, max = 5, skill, mode } = {}) {
    if (this.over) return null; let id;
    if (this.test) { id = this.test.next(); if (!id) { this.end(); return null; } } else id = this.pick.next();
    const n = Math.max(min, this.test ? 4 : this.e.optionCount(this.game, max)); mode ??= this.test ? 'L' : this.e.mode(id);
    this.asked++; this.q = { id, opts: this.e.options(id, Math.min(n, max), this.game), mode, t0: this.t, limit: this.test ? 9 : this.e.limit(this.game), tries: 0, hint: false, skill: skill ?? (mode === 'R' || mode === 'W' ? 'R' : 'L') };
    this.hud.prompt(this.q); this.speak(); return this.q;
  }
  speak() { const q = this.q; if (q && (q.mode[0] === 'L' || q.tries)) return A.say(q.id); if (q?.mode === 'R' || q?.mode === 'W') A.fx('tap'); }
  waited() { return this.q ? this.t - this.q.t0 : 0; }
  needsHint() { const q = this.q; if (q && !this.test && !q.hint && !q.tries && this.waited() > q.limit) { q.hint = true; if (q.mode[0] === 'L') A.say(q.id, true); return true; } return false; }
  /* Only the first try counts for learning; the child then gets to put it right. */
  guess(picked, at, { hint } = {}) {
    const q = this.q; if (!q) return false; const ok = picked === q.id, first = !q.tries++;
    if (first) {
      if (this.test) this.test.result(q.id, ok); else { this.e.record(q.id, { ok, rt: this.waited() * 1000, game: this.game, skill: q.skill, picked, hint: hint || q.hint }); this.pick.result(q.id, ok); }
      const l = this.log[q.id] ??= [0, 0]; l[ok ? 0 : 1]++;
    }
    if (ok) this.good(first && !q.hint, at); else this.bad(); return ok;
  }
  good(clean, at, n = 1) {
    if (clean) { this.combo++; this.right++; this.top = Math.max(this.top, this.combo); } const gain = clean ? n + (this.combo >= 9 ? 2 : this.combo >= 4 ? 1 : 0) : 1;
    this.earn(gain, at); A.fx('right', this.combo); this.hud.combo(this.combo); A.setHeat(Math.min(8, this.combo)); if (this.combo && this.combo % 5 === 0) { A.fx('combo', this.combo); A.praise(); } this.q = null;
  }
  bad() { this.combo = 0; A.setHeat(0); A.fx('wrong'); this.hud.combo(0); if (this.q) setTimeout(() => this.q && !this.over && A.say(this.q.id, true), 350); }
  earn(n, at) { this.flies += n; this.hud.flies(this.flies, n, at); }
}
