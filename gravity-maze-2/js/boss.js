/* Boss fights, played with nothing but the ball: pick up three orbs, and the ball is charged. Then ram the monster. */
(function (root) {
  'use strict';
  const { R, clamp } = root.K, TAU = Math.PI * 2;
  const NAMES = ['שומר הענבר', 'לב הקרח', 'עין הלבה', 'עין הסערה', 'פי התהום', 'כספת המקדש', 'מסדרון הזוהר', 'מבוך הצללים', 'פעימת הליבה', 'לב האינסוף'];
  // hp, seconds between attacks, attacks, how far it roams
  const KIND = [[3, 2.6, ['aim'], .9], [3, 2.8, ['ring', 'aim'], 1.1], [3, 2.5, ['strike'], .8], [4, 2.5, ['strike', 'aim'], 1.5], [4, 2.4, ['aim', 'ring'], 0], [4, 2.5, ['beam', 'aim'], .5], [4, 2.3, ['spiral', 'aim'], 1.5], [4, 2.3, ['aim', 'strike', 'ring'], 1.6], [5, 2.3, ['beam', 'ring', 'strike'], .8], [5, 2.2, ['spiral', 'strike', 'beam', 'ring'], 1.3]];

  class Boss {
    constructor(sim, o) {
      const k = KIND[o.w]; this.s = sim; this.w = o.w; this.name = NAMES[o.w]; this.max = this.hp = k[0]; this.gap = k[1]; this.moves = k[2]; this.roam = k[3]; this.r = 1; this.x = 3.5; this.y = 1.45; this.t = 0; this.mode = 'intro'; this.left = sim.opt.quick ? .2 : 2.4;
      this.hearts = this.maxHearts = sim.opt.hearts || 3; this.safe = 0; this.orbs = []; this.got = 0; this.shots = []; this.strikes = []; this.beams = []; this.next = 1.4; this.turn = 0; this.queue = []; this.seed = 7 + o.w * 13 + Math.floor((sim.opt.t0 || 0) * 1000); this.hits = 0;
    }
    rnd() { this.seed = this.seed * 1103515245 + 12345 & 0x7fffffff; return this.seed / 0x7fffffff; }
    get charged() { return this.mode === 'open'; }
    spawnOrbs() { const m = this.s.map, b = this.s.b, l = []; this.got = 0; for (let t = 0; t < 300 && l.length < 3; t++) { const x = 1.1 + this.rnd() * 4.8, y = 3.9 + this.rnd() * 5.7; if (Math.hypot(x - b.x, y - b.y) < 1.4 || l.some(o => Math.hypot(o.x - x, o.y - y) < 2.1) || m.holes.some(h => Math.hypot(h[0] - x, h[1] - y) < .75) || m.bumpers.concat(m.spinners).some(h => Math.hypot(h.x - x, h.y - y) < (h.len ? 1.5 : .8)) || m.portals.some(p => p.some(q => Math.hypot(q[0] - x, q[1] - y) < .8)) || m.doors.some(d => x > d.x0 - .5 && x < d.x1 + .5 && y > d.y0 - .5 && y < d.y1 + .5) || m.crumble.some(c => c[0] === (x | 0) && c[1] === (y | 0)) || !m.mask[(x | 0) + (y | 0) * m.w]) continue; l.push({ x, y, got: false }); } this.orbs = l; this.s.emit('orbs', {}); }
    shot(a, v, r) { if (this.shots.length < 40) this.shots.push({ x: this.x + Math.cos(a) * this.r * .8, y: this.y + Math.sin(a) * this.r * .8, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: r || .2, life: 6 }); }
    attack(kind) {
      const b = this.s.b, rage = 1 - this.hp / this.max, a = Math.atan2(b.y - this.y, b.x - this.x), v = 2.5 + rage * .8 + this.w * .06, later = (t, f) => this.queue.push({ t, f }); this.s.emit('attack', { kind });
      if (kind === 'aim') { const n = rage > .5 ? 3 : 1 + (this.w > 2 ? 1 : 0); for (let i = 0; i < n; i++) later(.35 + i * .32, () => this.shot(Math.atan2(b.y - this.y, b.x - this.x), v * 1.15, .22)); }
      if (kind === 'ring') { const n = 9 + (rage > .5 ? 3 : 0), o = this.rnd(); later(.45, () => { for (let i = 0; i < n; i++) this.shot((i + o) / n * TAU, v * .85); }); }
      if (kind === 'spiral') for (let i = 0; i < 9; i++) later(.3 + i * .17, () => { this.shot(.35 + i * .3, v * .85); if (rage > .6 && i % 2) this.shot(Math.PI - .35 - i * .3, v * .85); });
      if (kind === 'strike') { const n = 3 + Math.round(rage * 3); for (let i = 0; i < n; i++) later(.1 + i * .28, () => this.strikes.push(i % 2 ? { x: .9 + this.rnd() * 5.2, y: 3.6 + this.rnd() * 6.4, r: .72, t: 0, d: 1.15 } : { x: clamp(b.x + b.vx * .3, .7, 6.3), y: clamp(b.y + b.vy * .3, 3.2, 10.3), r: .72, t: 0, d: 1.15 })); }
      if (kind === 'beam') { const side = this.side = -(this.side || 1), w = (.42 + rage * .22) * side; this.beams.push({ a: Math.PI / 2 - side * 1.25, w, t: 0, warm: .9, d: 1.4 / Math.abs(w) + .9 }); } // it stops past the middle, so one side is always safe
      void a;
    }
    step(dt) {
      const s = this.s, b = s.b; this.t += dt; if (this.safe > 0) this.safe -= dt; this.left -= dt;
      if (this.mode === 'intro') { if (this.left <= 0) { this.mode = 'guard'; this.spawnOrbs(); } return; }
      if (this.mode === 'dying') { if (this.left <= 0) { s.state = 'won'; s.wait = 0; s.emit('win', { x: b.x, y: b.y }); } return; }
      if (this.mode === 'stun') { if (this.left <= 0) { this.mode = 'guard'; this.spawnOrbs(); this.next = 1.2; } }
      else {
        const rage = 1 - this.hp / this.max; if (this.w === 4) { const p = [1.7, 5.3, 3.5][Math.floor(this.t / 5) % 3]; if (Math.abs(p - this.x) > .01) { this.x = p; s.emit('blink', { x: p, y: this.y }); } } else this.x = 3.5 + Math.sin(this.t * (.6 + rage * .35)) * this.roam;
        this.next -= dt; if (this.next <= 0) { this.attack(this.moves[this.turn++ % this.moves.length]); this.next = this.gap * (1 - rage * .3) * (this.charged ? 1.35 : 1); }
      }
      for (const q of this.queue) if ((q.t -= dt) <= 0) q.f(); this.queue = this.queue.filter(q => q.t > 0);
      for (const o of this.orbs) if (!o.got && Math.hypot(o.x - b.x, o.y - b.y) < .5) { o.got = true; this.got++; s.emit('orb', { x: o.x, y: o.y, n: this.got }); if (this.got === this.orbs.length) { this.mode = 'open'; s.emit('charged', { x: b.x, y: b.y }); } }
      for (const o of this.shots) { o.x += o.vx * dt; o.y += o.vy * dt; o.life -= dt; if (o.x < .1 || o.x > 6.9 || o.y > 10.9 || o.y < .05) o.life = 0; if (Math.hypot(o.x - b.x, o.y - b.y) < o.r + R - .05 && b.z < .9) { o.life = 0; this.ouch('shot'); } }
      this.shots = this.shots.filter(o => o.life > 0);
      for (const o of this.strikes) { o.t += dt; if (!o.hit && o.t >= o.d) { o.hit = true; s.emit('strike', { x: o.x, y: o.y }); if (Math.hypot(o.x - b.x, o.y - b.y) < o.r) this.ouch('strike'); } } this.strikes = this.strikes.filter(o => o.t < o.d + .35);
      for (const o of this.beams) { o.t += dt; if (o.t > o.warm) { o.a += o.w * dt; const c = Math.cos(o.a), n = Math.sin(o.a), u = (b.x - this.x) * c + (b.y - this.y) * n; if (u > 0 && Math.abs(-(b.x - this.x) * n + (b.y - this.y) * c) < .2) this.ouch('beam'); } } this.beams = this.beams.filter(o => o.t < o.d);
      const dx = b.x - this.x, dy = b.y - this.y, d = Math.hypot(dx, dy) || 1; if (d < this.r + R) {
        const nx = dx / d, ny = dy / d; b.x = this.x + nx * (this.r + R); b.y = this.y + ny * (this.r + R);
        if (this.mode === 'open') { this.hp--; this.shots = []; this.beams = []; this.strikes = []; this.queue = []; this.orbs = []; this.mode = this.hp ? 'stun' : 'dying'; this.left = this.hp ? 1.7 : 2.2; this.safe = 1.5; b.vx = nx * 6; b.vy = Math.max(4, ny * 7); s.emit(this.hp ? 'bossHit' : 'bossDie', { x: this.x, y: this.y, hp: this.hp }); }
        else { b.vx = nx * 4.5; b.vy = ny * 4.5; s.emit('bump', { x: b.x, y: b.y, i: -1 }); }
      }
      for (const w of s.map.wind) if (w.swing) w.dx = Math.sin(this.t * .5) > 0 ? 1 : -1;
    }
    ouch(why) { if (this.safe > 0 || this.mode === 'stun' || this.mode === 'dying') return; this.hits++; this.safe = 1.6; this.hearts--; this.s.falls++; this.s.emit('ouch', { why, x: this.s.b.x, y: this.s.b.y }); if (this.hearts <= 0 && !this.s.opt.immortal) { this.s.state = 'lost'; this.s.wait = 0; this.s.emit('lost', {}); } }
    hurt(why) { this.ouch(why); if (this.s.state !== 'play') return true; if (why === 'fall') { this.s.place(this.s.map.start[0], this.s.map.start[1]); this.s.emit('spawn', { x: this.s.b.x, y: this.s.b.y }); } return true; } // true: the fight goes on
  }
  root.Boss = Boss; root.BOSS_NAMES = NAMES;
})(typeof window !== 'undefined' ? window : globalThis);
