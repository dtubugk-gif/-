import { T, mesh, geo, toon, flat, glow, sky, lights, sign, letterTex, wordTex, groundTex, Bits, CONFETTI, fly, curve, clock, damp, clamp, lerp, rand, calm } from './stage.js';
import { Ziki } from './ziki.js';
import { WORDS, sentences } from './engine.js';
import { makeCoaster } from './coaster.js';
import * as A from './audio.js';
const V = (x, y, z) => new T.Vector3(x, y, z), TAU = Math.PI * 2;
const COMBO = [[0, '#3fbf4e'], [3, '#ffb21f'], [5, '#ff4f9a'], [7, '#35b6ff']];

class Game {
  constructor(app, round) { Object.assign(this, { app, stage: app.stage, cam: app.stage.cam, round, e: app.engine, t: 0, scene: new T.Scene(), later: [], mouse: new T.Vector2(0, 0), ray: new T.Raycaster(), keys: {} }); curve.value = 0; this.cam.up.set(0, 1, 0); this.ziki = new Ziki(app.engine.s.wear); this.base = this.ziki.color.getStyle(); round.running = true; }
  view(fov = 50) { this.stage.fov = fov; this.stage.resize(); }
  after(s, f) { this.later.push([this.t + s, f]); }
  update(dt) {
    this.t += dt; clock.value += dt; const L = this.later; this.later = []; for (const x of L) x[0] <= this.t ? x[1]() : this.later.push(x);
    const c = this.round.combo; this.ziki.rainbow = c >= 9; if (c < 9) this.ziki.tint(COMBO.findLast(x => c >= x[0])[1]);
    this.round.tick(dt); this.step(dt); this.ziki.tick(dt); this.bits?.step(dt);
  }
  pointAt(z) { this.ray.setFromCamera(this.mouse, this.cam); const r = this.ray.ray, k = (z - r.origin.z) / r.direction.z; return r.origin.clone().addScaledVector(r.direction, k); }
  nearest(list, max = 120) { // most forgiving picking: closest on screen, with a generous reach
    let b = null, bd = 1e9; const mx = (this.mouse.x + 1) / 2 * innerWidth, my = (1 - this.mouse.y) / 2 * innerHeight;
    for (const o of list) { const w = o.getWorldPosition(V()), s = this.stage.screen(w), e = this.stage.screen(w.clone().add(V(0, o.reach || 1, 0))), r = Math.max(48, Math.abs(e.y - s.y)) * 1.25, d = Math.hypot(s.x - mx, s.y - my); if (d < Math.min(r, max * 3) && d < bd) { bd = d; b = o; } } return b;
  }
  down() { } move() { } key() { } swipe() { }
}

/* ------------------------------------------------------------------ 1. JUNGLE RUN */
class Scatter { // instanced scenery that recycles as the world rolls by
  constructor(scene, parts, n, place) { this.o = new T.Object3D(); this.n = n; this.items = Array.from({ length: n }, (_, i) => place(i)); this.ms = parts.map(([g, m, p, s, r]) => { const im = new T.InstancedMesh(g, m, n); im.castShadow = true; im.frustumCulled = false; im.l = new T.Matrix4().compose(V(...p), new T.Quaternion().setFromEuler(new T.Euler(...(r || [0, 0, 0]))), V(...(Array.isArray(s) ? s : [s, s, s]))); scene.add(im); return im; }); this.roll(0); }
  roll(d, near = 14, len = 150) { const w = new T.Matrix4(); this.items.forEach((q, i) => { q.z += d; if (q.z > near) q.z -= len; this.o.position.set(q.x, q.y || 0, q.z); this.o.rotation.set(0, q.r, q.tilt || 0); this.o.scale.setScalar(q.s); this.o.updateMatrix(); for (const m of this.ms) m.setMatrixAt(i, w.multiplyMatrices(this.o.matrix, m.l)); }); for (const m of this.ms) m.instanceMatrix.needsUpdate = true; }
}
const LANE = 2.7;
export class Run extends Game {
  constructor(app, round) {
    super(app, round); const s = this.scene; s.fog = new T.Fog('#ffc98f', 34, 105); s.add(sky('#2b6fd6', '#ffcf94', '#ff9d6b')); lights(s, { sky: '#fff1d6', ground: '#4d8a3a', amb: 1.7, sun: '#fff0c4', k: 2.3, at: [-8, 14, 6], size: 17 }); curve.value = .0021; this.view(56);
    const sun = mesh(geo.ball(32), flat('#fff3b0', { fog: false }), { s: 11, p: [16, 20, -150], cast: false, in: s }); sun.frustumCulled = false;
    this.path = groundTex('#e0a463', '#b97a41', 70, [2, 24]); this.grass = groundTex('#54b04a', '#2f8a3d', 110, [22, 24]);
    const G = (w, tex, y) => { const m = mesh(new T.PlaneGeometry(w, 170, 1, 80), toon('#ffffff', { map: tex, rim: 0 }), { r: [-Math.PI / 2, 0, 0], p: [0, y, -68], cast: false, recv: true, in: s }); m.frustumCulled = false; }; G(150, this.grass, -.03); G(LANE * 3 + 1.4, this.path, 0);
    const side = (a, b) => () => ({ x: (Math.random() < .5 ? -1 : 1) * rand(a, b), z: rand(-136, 14), r: rand(0, 6), s: rand(.8, 1.5), tilt: rand(-.08, .08) }), leaf = toon('#2f9e46'), leaf2 = toon('#7fce3f'), wood = toon('#8a5636');
    const palm = [[geo.cyl(.16, .28), wood, [0, 2.6, 0], [1, 5.2, 1]], [geo.ball(10), toon('#c9692b'), [.18, 5, .2], .26]]; for (let i = 0; i < 7; i++) { const a = i / 7 * TAU; palm.push([geo.ball(10), i % 2 ? leaf : leaf2, [Math.sin(a) * 1.15, 5.15, Math.cos(a) * 1.15], [.36, .1, 1.35], [.38, a, 0]]); }
    this.sc = [new Scatter(s, palm, 34, side(7.4, 26)),
      new Scatter(s, [[geo.cyl(.35, .5), wood, [0, 1.6, 0], [1, 3.2, 1]], [geo.rock(), leaf, [0, 4.1, 0], [2, 1.7, 2]], [geo.rock(), leaf2, [.9, 5, .4], 1.25]], 26, side(10, 34)),
      new Scatter(s, [[geo.cyl(.26, .36), toon('#fff0d2'), [0, .8, 0], [1, 1.6, 1]], [geo.ball(18), toon('#ff4f6d'), [0, 1.65, 0], [1.05, .7, 1.05]], ...[[.5, 2.1, .5], [-.6, 2.06, .3], [.1, 2.25, -.55], [-.2, 2.1, .78]].map(p => [geo.ball(8), toon('#fff8ee'), p, .17])], 20, side(5.9, 13)),
      new Scatter(s, Array.from({ length: 6 }, (_, i) => [geo.cone(6), i % 2 ? leaf : leaf2, [Math.sin(i) * .32, .5, Math.cos(i) * .32], [.15, 1.25, .15], [Math.cos(i) * .55, 0, -Math.sin(i) * .55]]), 70, side(5.3, 20)),
      new Scatter(s, [[geo.ball(8), toon('#ff8fc8'), [0, .4, 0], [.3, .18, .3]], [geo.ball(8), toon('#ffd21f'), [0, .5, 0], .13], [geo.cyl(.04, .04, 6), leaf, [0, .2, 0], [1, .4, 1]]], 60, side(5.1, 12))];
    for (let i = 0; i < 9; i++) mesh(geo.cone(7), flat(i % 2 ? '#8a7fc4' : '#a48fc9'), { s: [rand(14, 24), rand(20, 42), 14], p: [(i - 4) * 24 + rand(-6, 6), 0, -128], cast: false, in: s }).frustumCulled = false;
    // Ziki on a hoverboard
    this.rig = new T.Group(); s.add(this.rig); this.ziki.scale.setScalar(.78); this.ziki.rotation.y = Math.PI; this.ziki.position.y = .42; this.rig.add(this.ziki);
    const bd = this.board = new T.Group(); this.rig.add(bd); mesh(new T.CapsuleGeometry(.5, 1, 6, 18), toon('#5a35c9'), { r: [Math.PI / 2, 0, 0], s: [1, 1, .16], p: [0, .34, 0], in: bd }); mesh(new T.CapsuleGeometry(.4, 1, 6, 18), glow('#35e6ff', 1.3), { r: [Math.PI / 2, 0, 0], s: [1, 1, .1], p: [0, .24, 0], cast: false, in: bd });
    this.streak = Array.from({ length: 26 }, () => mesh(geo.box(), flat('#ffffff', { transparent: true, opacity: .5, fog: false }), { s: [.05, .05, 5], p: [rand(-9, 9), rand(.5, 8), rand(-50, 8)], cast: false, in: s }));
    this.bits = new Bits(s); this.lane = 1; this.x = 0; this.y = 0; this.vy = 0; this.v = 8; this.boost = 0; this.stun = 0; this.rows = []; this.coins = []; this.logs = []; this.nextGate = 1.6; this.spin = 0; this.cam.position.set(0, 5, 9);
  }
  pace() { return 11.5 + this.e.d('run') * .95; }
  gate() {
    const q = this.round.ask({ min: 3, max: 3 }); if (!q) return; const lead = clamp(q.limit * .48, 2.1, 4.6), g = new T.Group(); g.position.z = -this.pace() * lead; g.q = q; g.doors = q.opts.map((id, i) => {
      const d = new T.Group(); d.position.x = (i - 1) * LANE; const col = ['#ff4f9a', '#ffd21f', '#35d0ff'][i]; d.ring = mesh(geo.ring(.09), glow(col, 1.15), { s: 1.22, p: [0, 1.75, 0], cast: false, in: d }); mesh(geo.ring(.05), flat('#ffffff'), { s: 1.08, p: [0, 1.75, .05], cast: false, in: d });
      for (const k of [-1, 1]) mesh(geo.cyl(.09, .13), toon(col), { s: [1, .7, 1], p: [k * .62, .35, 0], in: d }); const sg = d.sign = sign(id, q.mode === 'W', q.mode === 'W' ? 1.8 : 2.1, '#ffffff'); sg.position.y = 1.75; d.add(sg); d.word = id; g.add(d); return d; });
    this.scene.add(g); this.rows.push(g); const gap = this.pace() * lead, d = this.e.d('run');
    const ln = Math.random() * 3 | 0; for (let i = 0; i < 5; i++) { const c = fly(1.15); c.position.set((ln - 1) * LANE, 1.1, -gap * .28 - i * 1.7); this.scene.add(c); this.coins.push(c); }
    if (d > 1.2 && Math.random() < .3 + d * .06) { const l = new T.Group(); mesh(geo.cyl(1, 1, 14), toon('#9a5f38'), { s: [.38, LANE * 3 + .8, .38], p: [0, .4, 0], r: [0, 0, Math.PI / 2], in: l }); for (const k of [-1, 1]) mesh(geo.cyl(1, 1, 14), toon('#f0c98d'), { s: [.3, .06, .3], p: [k * (LANE * 1.5 + .42), .4, 0], r: [0, 0, Math.PI / 2], in: l }); l.position.z = -gap * .2; this.scene.add(l); this.logs.push(l); }
    this.after(lead + .55, () => this.gate());
  }
  go(d) { const n = clamp(this.lane + d, 0, 2); if (n !== this.lane) { this.lane = n; A.fx('swoosh'); } }
  jump() { if (this.y <= .01) { this.vy = 9.4; this.spin = 1; A.fx('jump'); } }
  key(c) { if (c === 'ArrowLeft' || c === 'KeyA') this.go(-1); if (c === 'ArrowRight' || c === 'KeyD') this.go(1); if (c === 'Space' || c === 'ArrowUp' || c === 'KeyW') this.jump(); }
  down(m) { if (m.touch) return; const p = this.pointAt(-6).x / LANE; this.aim(clamp(Math.round(p) + 1, 0, 2)); } aim(l) { if (l === this.lane) this.jump(); else { this.lane = l; A.fx('swoosh'); } }
  swipe(d) { d === 'left' ? this.go(-1) : d === 'right' ? this.go(1) : d === 'up' ? this.jump() : 0; }
  step(dt) {
    if (this.nextGate > 0 && (this.nextGate -= dt) <= 0) this.gate();
    this.boost = damp(this.boost, 0, 1.4, dt); this.stun = Math.max(0, this.stun - dt); this.v = damp(this.v, this.pace() * (this.stun ? .55 : 1), 4, dt); const v = this.v + this.boost * 5, d = v * dt;
    this.path.offset.y += d * 24 / 170; this.grass.offset.y += d * 24 / 170; this.sc.forEach(s => s.roll(d));
    const px = this.x; this.x = damp(this.x, (this.lane - 1) * LANE, 13, dt); const vx = (this.x - px) / Math.max(dt, .001); this.vy -= 25 * dt; this.y = Math.max(0, this.y + this.vy * dt); if (!this.y && this.vy < -6) { A.fx('land'); this.vy = 0; } if (!this.y) this.vy = 0;
    this.spin = Math.max(0, this.spin - dt / .72); this.board.rotation.y = this.spin * TAU; this.rig.position.set(this.x, this.y + Math.sin(this.t * 5) * .06 + .1, 0); this.rig.rotation.z = -vx * .035; this.rig.rotation.y = -vx * .03; this.ziki.speed = 0; this.ziki.look.set(this.x * .6, 2.2, -40);
    if (Math.random() < .6 && this.stage.quality) this.bits.burst(V(this.x + rand(-.3, .3), this.y + .3, 1), ['#35e6ff', '#c9f7ff'], 1, { speed: 1, size: .12, g: 1, up: .2, life: .4 });
    for (const g of [...this.rows]) {
      g.position.z += d; for (const o of g.doors) { o.ring.rotation.z += dt * 1.5; const near = this.lane === g.doors.indexOf(o) && !g.done; o.sign.scale.setScalar(damp(o.sign.scale.x, o.pop ?? (near ? 1.1 : 1) + clamp((-g.position.z - 14) / 40, 0, .28), 10, dt)); if (g.done && !o.win) o.position.y = damp(o.position.y, -5, 3, dt); if (g.show === o) o.ring.scale.setScalar(1.22 + Math.sin(this.t * 14) * .12); }
      if (!g.done && g.position.z > -.4) {
        g.done = true; const o = g.doors[clamp(Math.round(this.x / LANE) + 1, 0, 2)], at = V(o.position.x, 1.9, -.5);
        if (this.round.guess(o.word, at)) { o.win = true; o.pop = 1.7; this.bits.burst(at, CONFETTI, 46, { speed: 9, size: .22, up: 4 }); this.boost = 1 + Math.min(1, this.round.combo * .12); this.ziki.feel('joy', .7); }
        else { const r = g.doors.find(x => x.word === g.q.id); r.win = true; r.pop = 1.5; g.show = r; this.stun = 1.3; this.stage.shake = 1; this.ziki.feel('dizzy', 1.4); this.bits.burst(at, ['#7b5cff', '#9fff5c'], 30, { speed: 6 }); this.app.hud.splat(); this.round.q = null; }
      }
      if (g.position.z > 11) { this.scene.remove(g); this.rows.splice(this.rows.indexOf(g), 1); }
    }
    for (const c of [...this.coins]) { c.position.z += d; c.tick(this.t); c.rotation.y += dt * 3; if (Math.abs(c.position.z) < .9 && Math.abs(c.position.x - this.x) < 1.1 && this.y < 1.7) { this.round.earn(1); A.fx('coin'); this.bits.burst(c.position, ['#ffd21f'], 5, { speed: 3, size: .1 }); c.position.z = 99; } if (c.position.z > 11) { this.scene.remove(c); this.coins.splice(this.coins.indexOf(c), 1); } }
    for (const l of [...this.logs]) { l.position.z += d; l.rotation.x += d * .0; if (!l.hit && Math.abs(l.position.z) < .55 && this.y < .62) { l.hit = 1; this.stun = .8; this.stage.shake = .8; A.fx('land'); this.ziki.feel('dizzy', .9); this.bits.burst(V(this.x, .6, 0), ['#9a5f38', '#f0c98d'], 22, { speed: 5 }); } if (l.position.z > 11) { this.scene.remove(l); this.logs.splice(this.logs.indexOf(l), 1); } }
    this.streak.forEach(b => { b.position.z += d * 2.2; if (b.position.z > 9) b.position.set(rand(-9, 9), rand(.5, 9), -50); b.material.opacity = clamp(this.boost * .5 + this.round.combo * .02, 0, .6); });
    const c = this.cam; c.position.x = damp(c.position.x, this.x * .55, 6, dt); c.position.y = damp(c.position.y, 4.7 + this.y * .25, 6, dt); c.position.z = damp(c.position.z, 8.2 + this.boost * .9, 4, dt); c.lookAt(this.x * .35, 1.15 + this.y * .15, -9);
  }
}

/* ------------------------------------------------------------------ 2. TONGUE CATCH */
export class Catch extends Game {
  constructor(app, round) {
    super(app, round); const s = this.scene; s.fog = new T.FogExp2('#143a4a', .03); s.add(sky('#0a1038', '#1c5a6e', '#0a2530', 1)); lights(s, { sky: '#9fd4ff', ground: '#1b5a3c', amb: 1.5, sun: '#cfe4ff', k: 2, at: [-5, 11, 8], size: 10 }); this.view(48);
    mesh(geo.ball(32), glow('#fff6d6', 1.5, { fog: false }), { s: 5, p: [-20, 19, -48], cast: false, in: s });
    const water = this.water = mesh(new T.PlaneGeometry(120, 90, 60, 45), toon('#1d7a80', { transparent: true, opacity: .93, rim: 1.2 }), { r: [-Math.PI / 2, 0, 0], p: [0, -.15, -14], cast: false, recv: true, in: s }); water.rest = water.geometry.attributes.position.array.slice();
    const lily = (x, z, r, f) => { const g = mesh(new T.CylinderGeometry(r, r * .92, .16, 30, 1, false, .3, TAU - .6), toon('#4fbf55'), { p: [x, 0, z], recv: true, in: s }); if (f) for (let i = 0; i < 8; i++) mesh(geo.ball(8), toon(i % 2 ? '#ff8fc8' : '#ffd0ea'), { s: [.12, .08, .32], p: [x + Math.sin(i / 8 * TAU) * .22, .2, z + Math.cos(i / 8 * TAU) * .22], r: [-.6, i / 8 * TAU, 0], in: s }); return g; };
    this.pad = lily(0, 0, 1.9); [[-4.6, 1.6, 1, 1], [4.9, .8, 1.2, 0], [6.8, -3.5, 1.5, 1], [-7.4, -3, 1.6, 0], [-3.4, -6, 1.2, 1], [3.2, -7, 1.4, 0], [9.5, 1.5, .9, 0]].forEach(a => lily(...a));
    const reed = toon('#2f7a3e'), cat = toon('#8a5231'); for (let i = 0; i < 54; i++) { const k = i % 2 ? 1 : -1, x = k * rand(5.5, 17), z = rand(-16, 1), h = rand(2, 5); mesh(geo.cyl(.03, .06, 6), reed, { s: [1, h, 1], p: [x, h / 2 - .2, z], r: [rand(-.1, .1), 0, rand(-.12, .12)], in: s }); if (i % 3 === 0) mesh(new T.CapsuleGeometry(.11, .5, 3, 8), cat, { p: [x, h, z], in: s }); }
    for (let i = 0; i < 12; i++) { const k = i % 2 ? 1 : -1, x = k * rand(10, 26), z = rand(-32, -12); mesh(geo.cyl(.5, 1.1), toon('#23405a'), { s: [1, 20, 1], p: [x, 9, z], in: s }); mesh(geo.rock(), toon('#1d6a55'), { s: [5, 3, 4], p: [x, 17, z], in: s }); }
    this.glows = Array.from({ length: 46 }, () => { const m = mesh(geo.ball(6), glow(['#eaff6b', '#8affd1'][Math.random() * 2 | 0], 2.2), { s: rand(.035, .08), cast: false, in: s }); m.o = [rand(-13, 13), rand(.4, 8), rand(-14, 3), rand(0, 9)]; return m; });
    this.ziki.scale.setScalar(1.12); this.ziki.position.set(0, .08, 0); s.add(this.ziki); this.bits = new Bits(s); this.bugs = []; this.cam.position.set(0, 3.1, 9.6); this.after(.8, () => this.wave());
  }
  bug(id, i, n, asWord) {
    const b = new T.Group(), hue = ['#ff7a3d', '#8f6bff', '#ff4f9a', '#28b6d6', '#ffc21f'][i % 5]; b.add(b.sg = sign(id, asWord, asWord ? 1.75 : 1.75, hue)); b.sg.position.z = .1; mesh(geo.ball(16), toon(hue, { rim: 1 }), { s: [.44, .36, .3], p: [0, asWord ? .52 : .98, -.05], in: b });
    for (const k of [-1, 1]) { mesh(geo.ball(10), flat('#fff'), { s: .11, p: [k * .15, asWord ? .6 : 1.06, .2], cast: false, in: b }); mesh(geo.ball(8), flat('#1a1230'), { s: .055, p: [k * .15, asWord ? .6 : 1.06, .3], cast: false, in: b }); mesh(geo.cyl(.018, .018, 5), toon(hue), { s: [1, .4, 1], p: [k * .16, asWord ? .98 : 1.44, -.05], r: [0, 0, -k * .4], in: b }); }
    b.w = [-1, 1].map(k => { const w = new T.Group(); w.position.set(k * .5, asWord ? .35 : .55, -.2); mesh(geo.ball(12), flat('#d8f7ff', { transparent: true, opacity: .6 }), { s: [.72, .3, .05], p: [k * .62, .22, 0], r: [0, 0, k * .4], cast: false, in: w }); b.add(w); return w; });
    const top = Math.ceil(n / 2), up = i < top, row = up ? top : n - top, j = up ? i : i - top, wide = Math.min(1, this.stage.aspect * .8), sp = asWord ? 3.1 : 2.75; b.home = V((j - (row - 1) / 2) * sp * wide * (up ? 1 : 1.35) + (!up && row === 1 ? 3.1 * wide : 0), up ? 4.35 : 2.3, up ? -.2 : 1.2); if (!up && row === 2) b.home.x = (j ? 1 : -1) * 3.3 * wide;
    b.position.set(b.home.x * 4, 9, -8); b.ph = rand(0, 9); b.word = id; b.reach = .95; this.scene.add(b); return b;
  }
  wave() { const q = this.round.ask({ max: 5 }); if (!q) return; this.bugs = q.opts.map((id, i) => this.bug(id, i, q.opts.length, q.mode === 'W')); this.busy = false; }
  down() { if (this.busy || !this.bugs.length) return; const b = this.nearest(this.bugs); if (b) this.take(b); }
  key(c) { const m = c.match(/^(Digit|Numpad)([1-5])$/); if (m && !this.busy) { const l = [...this.bugs].sort((a, b) => b.home.y - a.home.y || a.home.x - b.home.x)[m[2] - 1]; if (l) this.take(l); } }
  take(b) {
    this.busy = true; A.fx('tongue'); const at = b.getWorldPosition(V()), ok = b.word === this.round.q?.id; this.ziki.look.copy(at);
    this.ziki.shoot(at, ok ? b : null, () => { if (ok) this.scene.remove(b); }, { back: ok }); this.ziki.lick.onhit = () => {
      if (this.round.guess(b.word, at)) { b.caught = true; this.after(.2, () => A.fx('gulp')); this.bits.burst(at, CONFETTI, 34, { speed: 7, size: .15 }); this.bugs.filter(x => x !== b).forEach(x => x.home.set(x.home.x * 5, 11, -9)); const old = this.bugs; this.after(.55, () => { old.forEach(x => this.scene.remove(x)); this.ziki.feel(this.round.combo % 4 ? 'happy' : 'joy', 1); this.wave(); }); }
      else { A.fx('zap'); this.ziki.feel('dizzy', 1); this.stage.shake = .6; this.bits.burst(at, ['#fff36b', '#ffffff'], 18, { speed: 5, size: .1 }); b.out = true; b.home.set(b.home.x * 4, 11, -8); this.bugs = this.bugs.filter(x => x !== b); const g = b; this.after(1, () => this.scene.remove(g)); this.bugs.forEach(x => x.hint = x.word === this.round.q.id); if (this.round.test) { const o = this.bugs; this.bugs = []; this.round.q = null; o.forEach(x => x.home.set(x.home.x * 4, 11, -8)); this.after(.7, () => { o.forEach(x => this.scene.remove(x)); this.wave(); }); } else this.after(.3, () => this.busy = false); }
    };
  }
  step(dt) {
    if (this.round.needsHint()) this.bugs.forEach(b => b.hint = b.word === this.round.q.id); const d = this.e.d('catch'), h = this.busy ? null : this.nearest(this.bugs), all = this.scene.children.filter(o => o.home);
    for (const b of all) { if (b.caught) continue; const k = calm ? .2 : 1, t = this.t * (.8 + d * .13) + b.ph; b.position.x = damp(b.position.x, b.home.x + Math.sin(t) * .32 * k * (1 + d * .06), 5, dt); b.position.y = damp(b.position.y, b.home.y + Math.sin(t * 1.7) * .26 * k, 5, dt); b.position.z = damp(b.position.z, b.home.z, 5, dt); b.rotation.z = Math.sin(t * 1.3) * .07; b.w.forEach((w, i) => w.rotation.y = (i ? -1 : 1) * (.2 + Math.sin(this.t * 38) * .75)); const z = b === h ? 1.14 : b.hint ? 1.08 + Math.sin(this.t * 10) * .09 : 1; b.scale.setScalar(damp(b.scale.x, z, 12, dt)); }
    if (!this.ziki.lick) this.ziki.look.lerp(h ? h.position : this.pointAt(3), 1 - Math.exp(-10 * dt)); document.body.style.cursor = h ? 'pointer' : '';
    this.glows.forEach(m => { const [x, y, z, p] = m.o, t = this.t * .5 + p; m.position.set(x + Math.sin(t) * 1.2, y + Math.cos(t * 1.4) * .6, z + Math.sin(t * .8)); m.visible = Math.sin(t * 3) > -.6; });
    const P = this.water.geometry.attributes.position, r = this.water.rest; for (let i = 0; i < P.count; i++) P.setZ(i, Math.sin(r[i * 3] * .8 + this.t * 1.3) * .07 + Math.cos(r[i * 3 + 1] * .9 + this.t) * .07); P.needsUpdate = true;
    this.cam.position.x = damp(this.cam.position.x, this.mouse.x * .5, 3, dt); this.cam.position.y = damp(this.cam.position.y, 3.1 + this.mouse.y * .2, 3, dt); this.cam.lookAt(0, 3.05, 0);
  }
}

/* ------------------------------------------------------------------ 3. SPACE BLASTER */
export class Space extends Game {
  constructor(app, round) {
    super(app, round); const s = this.scene; s.add(sky('#12063d', '#3b1170', '#0a0630', 1)); lights(s, { sky: '#c9b8ff', ground: '#4a1f8a', amb: 1.5, sun: '#fff1dd', k: 2.4, at: [7, 9, 10], size: 9 }); this.view(58);
    const planet = (c, r, p, ring) => { const g = new T.Group(); g.position.set(...p); mesh(geo.ball(40), toon(new T.Color(c).lerp(new T.Color('#2a1066'), .45), { rim: 1.1 }), { s: r, cast: false, in: g }); for (let i = 0; i < 5; i++) mesh(geo.ball(20), toon(new T.Color(c).lerp(new T.Color('#2a1066'), .6)), { s: r * rand(.2, .36), p: [rand(-.5, .5) * r, rand(-.5, .6) * r, r * .72], cast: false, in: g }); if (ring) mesh(new T.RingGeometry(r * 1.35, r * 2.1, 60), flat(ring, { side: T.DoubleSide, transparent: true, opacity: .4 }), { r: [1.25, .35, 0], cast: false, in: g }); s.add(g); return g; };
    this.planets = [planet('#ff8a4f', 11, [-44, 13, -90], '#ffd89a'), planet('#4fc3ff', 6, [36, 22, -80]), planet('#b6ff6b', 4, [27, -13, -60]), planet('#ff5fa8', 16, [60, -24, -125], '#ffb3dc')];
    this.warp = 0; this.stars = Array.from({ length: 90 }, () => mesh(geo.box(), glow(['#ffffff', '#9fe8ff', '#ffc9f2'][Math.random() * 3 | 0], 1.6), { s: [.05, .05, .5], p: [rand(-32, 32), rand(-20, 20), rand(-95, 8)], cast: false, in: s }));
    const S = this.ship = new T.Group(); s.add(S); const hull = toon('#dfe3f7', { rim: .15 }), red = toon('#ff4f6d'), blue = toon('#4f6bff');
    mesh(geo.ball(28), hull, { s: [1.05, .5, 1.75], in: S }); mesh(geo.cone(20), red, { s: [.42, .9, .42], p: [0, 0, -1.95], r: [-Math.PI / 2, 0, 0], in: S }); mesh(geo.ring(.16), blue, { s: [.68, .7, .7], p: [0, .34, .1], r: [Math.PI / 2, 0, 0], in: S });
    for (const k of [-1, 1]) { mesh(geo.soft(), red, { s: [1.5, .14, .9], p: [k * 1.35, -.05, .55], r: [0, k * -.35, k * .16], in: S }); mesh(new T.CapsuleGeometry(.17, 1, 4, 12), blue, { p: [k * 2.02, .08, .4], r: [Math.PI / 2, 0, 0], in: S }); mesh(geo.cyl(.3, .22), toon('#8b90b5'), { s: [1, .5, 1], p: [k * .55, 0, 1.55], r: [Math.PI / 2, 0, 0], in: S }); }
    this.jets = [-.55, .55].map(k => mesh(geo.cone(12), glow('#59e1ff', 2.4), { s: [.22, 1.4, .22], p: [k, 0, 2.4], r: [Math.PI / 2, 0, 0], cast: false, in: S }));
    this.ziki.scale.setScalar(.62); this.ziki.rotation.y = Math.PI; this.ziki.position.set(0, -.12, .35); S.add(this.ziki); S.scale.setScalar(.78); S.position.set(0, -1.6, 0);
    this.aim = V(0, 1, -18); this.ret = new T.Group(); mesh(geo.ring(.05), glow('#59ffd0', 1.8, { depthTest: false }), { s: 1.35, cast: false, in: this.ret }); for (let i = 0; i < 4; i++) mesh(geo.box(), glow('#59ffd0', 1.8, { depthTest: false }), { s: [.09, .5, .09], p: [Math.sin(i * Math.PI / 2) * 1.35, Math.cos(i * Math.PI / 2) * 1.35, 0], r: [0, 0, i * Math.PI / 2], cast: false, in: this.ret }); s.add(this.ret);
    this.rocks = []; this.shots = []; this.bits = new Bits(s, 420); this.cam.position.set(0, 1.6, 8.2); this.busy = true; this.after(.9, () => this.wave());
  }
  wave() {
    if (!this.boss && !this.beaten && this.round.t > this.round.secs * .5) this.summon(); const q = this.round.ask({ max: 5 }); if (!q) return; const n = q.opts.length, wide = clamp(this.stage.aspect / 1.6, .42, 1);
    this.rocks = q.opts.map((id, i) => { const g = new T.Group(), c = ['#ff9a4f', '#8f7bff', '#ff6fae', '#4fd6c8', '#ffd24f'][i % 5]; g.rock = mesh(geo.rock(2), toon(c, { rim: 1.2 }), { s: [1.75, 1.7, 1.3], p: [0, 0, -.9], in: g }); for (let k = 0; k < 4; k++) mesh(geo.ball(10), toon(new T.Color(c).offsetHSL(0, 0, -.13)), { s: rand(.18, .34), p: [rand(-1, 1), rand(-1, 1), .25].map((x, j) => j < 2 ? x * .85 : x), in: g.rock }); const w = q.mode === 'W'; g.add(sign(id, w, w ? 2.3 : 2.75, '#ffffff')); g.children.at(-1).position.z = .9; const a = n === 1 ? 0 : (i / (n - 1) - .5) * 2; g.home = V(a * (2.6 + n * 1.25) * wide, (n > 3 ? (i % 2 ? 4.1 : .5) : 2 + Math.cos(a * 1.4) * 1.1) + (this.boss ? -.7 : 0), -13.5 + Math.abs(a) * 1.5); g.position.set(g.home.x * 2.6, g.home.y * 2 + rand(-4, 4), -100 - i * 6); g.word = id; g.ph = rand(0, 9); g.reach = 1.6; this.scene.add(g); return g; }); this.busy = false; this.warp = 1;
  }
  summon() {
    const b = this.boss = new T.Group(); b.hp = b.max = 4; b.position.set(0, 26, -40); const m = toon('#5a2fd0', { rim: 1.6 }); mesh(geo.ball(40), m, { s: [8, 2, 8], in: b }); mesh(geo.ring(.12, 60), glow('#ff4fd8', 1.7), { s: [7.4, 7.4, 5], r: [Math.PI / 2, 0, 0], cast: false, in: b }); mesh(geo.ball(32), toon('#9affc0', { transparent: true, opacity: .42, rim: 2 }), { s: [4, 4, 4], p: [0, 1.4, 0], cast: false, in: b });
    const al = b.al = new T.Group(); al.position.y = 1.4; b.add(al); mesh(geo.ball(28), toon('#7ee04a', { rim: 1 }), { s: [2.2, 2, 2], p: [0, .9, 0], in: al }); b.eyes = [-1, 0, 1].map(k => { mesh(geo.ball(18), flat('#fff'), { s: .66, p: [k * 1.15, 1.35 + (k ? 0 : .5), 1.6], cast: false, in: al }); return mesh(geo.ball(12), flat('#1a1230'), { s: .32, p: [k * 1.15, 1.35 + (k ? 0 : .5), 2.12], cast: false, in: al }); }); b.mouth = mesh(geo.ball(16), flat('#4a0f3a'), { s: [1, .32, .3], p: [0, .15, 1.95], cast: false, in: al }); for (const k of [-1, 1]) { mesh(geo.cone(8), flat('#fff'), { s: [.14, .3, .1], p: [k * .4, .2, 2.2], r: [Math.PI, 0, 0], cast: false, in: al }); mesh(geo.ball(10), glow('#ff4fd8', 2), { s: .3, p: [k * 1.4, 3.7, 0], cast: false, in: al }); mesh(geo.cyl(.07, .07, 6), toon('#7ee04a'), { s: [1, 1.4, 1], p: [k * 1.2, 3, 0], r: [0, 0, -k * .3], in: al }); }
    this.scene.add(b); A.fx('roar'); this.stage.shake = 1; this.round.hold = true; this.app.hud.boss(1); this.app.hud.toast('הבוס הגיע! כל תשובה נכונה פוגעת בו');
  }
  fire() {
    if (this.over) return; const t = this.busy ? null : this.lock; A.fx('laser'); const k = this.side = -(this.side || 1), from = this.ship.localToWorld(V(k * 2, .1, -.4)); const m = mesh(new T.CapsuleGeometry(.09, 1.5, 3, 8), glow(t ? '#59ffd0' : '#ffd24f', 2.6), { p: from.toArray(), cast: false, in: this.scene }); m.to = t; m.dir = (t ? t.position : this.aim).clone().sub(from).normalize(); m.life = 1.4; this.shots.push(m); if (t) this.busy = true;
  }
  hit(g) {
    const at = g.position.clone(); if (this.round.guess(g.word, at)) {
      A.fx('boom'); this.stage.shake = .9; this.bits.burst(at, ['#ffb04f', '#fff07a', '#ff5f4f', '#59e1ff'], 90, { speed: 15, size: .4, g: 0, up: 0, life: 1.1, bright: 2 }); this.scene.remove(g); this.rocks.filter(x => x !== g).forEach(x => x.home.set(x.home.x * 5, x.home.y * 3, 20)); const old = this.rocks; this.rocks = []; this.after(1, () => old.forEach(x => this.scene.remove(x))); this.ziki.feel('joy', .6);
      const b = this.boss; if (b) { const m = mesh(geo.ball(14), glow('#59ffd0', 3), { s: .8, p: at.toArray(), cast: false, in: this.scene }); m.t = 0; m.from = at; this.bolt = m; this.after(.45, () => { this.scene.remove(m); this.bolt = null; b.hp--; b.hurt = 1; this.app.hud.boss(b.hp / b.max); A.fx('boom'); this.stage.shake = 1.4; this.bits.burst(b.position.clone().add(V(0, 0, 7)), ['#ff4fd8', '#fff', '#ffd24f'], 60, { speed: 16, size: .5, g: 0, up: 0, bright: 2 }); if (b.hp <= 0) this.kill(); else this.after(.5, () => this.wave()); }); } else this.after(.75, () => this.wave());
    } else { A.fx('zap'); this.stage.shake = .5; this.ziki.feel('dizzy', 1); this.bits.burst(at.clone().setZ(at.z + 1.5), ['#8fa0ff'], 20, { speed: 7, size: .2, g: 0, bright: 1.6 }); g.dead = 1; g.home.set(g.home.x * 4 + 12, 14, -30); this.rocks = this.rocks.filter(x => x !== g); this.rocks.forEach(x => x.hint = x.word === this.round.q.id); this.after(1.2, () => this.scene.remove(g)); this.after(.35, () => this.busy = false); if (this.boss) { this.boss.laugh = 1.2; A.fx('roar'); this.app.hud.splat('slime'); } }
  }
  kill() { const b = this.boss; this.boss = null; this.beaten = this.over = true; this.app.hud.boss(null); this.app.hud.toast('ניצחון! הבוס התפוצץ'); for (let i = 0; i < 7; i++) this.after(i * .2, () => { A.fx('boom'); this.stage.shake = 1.6; this.bits.burst(b.position.clone().add(V(rand(-6, 6), rand(-2, 4), 5)), CONFETTI, 60, { speed: 18, size: .55, g: 2, bright: 1.7, life: 1.4 }); }); this.after(1.3, () => { this.scene.remove(b); A.fx('win'); this.round.earn(15); }); this.after(3, () => this.round.end()); }
  down() { this.fire(); } key(c) { if (c === 'Space') this.fire(); }
  step(dt) {
    if (this.round.needsHint()) this.rocks.forEach(g => g.hint = g.word === this.round.q.id);
    const K = this.keys, kx = (K.ArrowRight || K.KeyD ? 1 : 0) - (K.ArrowLeft || K.KeyA ? 1 : 0), ky = (K.ArrowUp || K.KeyW ? 1 : 0) - (K.ArrowDown || K.KeyS ? 1 : 0); if (kx || ky) { this.mouse.x = clamp(this.mouse.x + kx * dt * 1.5, -1, 1); this.mouse.y = clamp(this.mouse.y + ky * dt * 1.5, -1, 1); }
    this.lock = this.nearest(this.rocks.filter(g => g.position.z > -40)); const p = this.lock ? this.lock.position.clone().setZ(this.lock.position.z + 1.4) : this.pointAt(-13.5); this.aim.lerp(p, 1 - Math.exp(-18 * dt)); this.ret.position.copy(this.aim); this.ret.rotation.z += dt * (this.lock ? 4 : 1); this.ret.scale.setScalar(damp(this.ret.scale.x, this.lock ? 1.45 : .8, 12, dt));
    const S = this.ship, tx = clamp(this.aim.x * .33, -4.5, 4.5), ty = clamp(this.aim.y * .22 - 2, -3.1, .2), vx = tx - S.position.x; S.position.x = damp(S.position.x, tx, 6, dt); S.position.y = damp(S.position.y, ty + Math.sin(this.t * 2) * .1, 6, dt); S.rotation.set((this.aim.y - 1) * .018, -vx * .1 - S.position.x * .02, -vx * .28); this.ziki.look.copy(this.aim); this.jets.forEach(j => j.scale.y = 1.2 + Math.random() * .6 + this.warp * 2);
    this.warp = damp(this.warp, 0, 1.6, dt); const v = (14 + this.warp * 110) * dt; this.stars.forEach(o => { o.position.z += v; o.scale.z = .5 + this.warp * 9; if (o.position.z > 9) o.position.set(rand(-32, 32), rand(-20, 20), -95); }); this.planets.forEach((g, i) => g.rotation.y += dt * .04 * (i + 1));
    this.scene.children.forEach(g => { if (!g.home) return; const k = calm ? .3 : 1; g.position.x = damp(g.position.x, g.home.x + Math.sin(this.t * .9 + g.ph) * .5 * k, 3.4, dt); g.position.y = damp(g.position.y, g.home.y + Math.cos(this.t * 1.2 + g.ph) * .4 * k, 3.4, dt); g.position.z = damp(g.position.z, g.home.z, 3.4, dt); g.rock.rotation.y += dt * .5; g.rock.rotation.x += dt * .3; g.scale.setScalar(damp(g.scale.x, g === this.lock ? 1.12 : g.hint ? 1.08 + Math.sin(this.t * 10) * .1 : 1, 10, dt)); });
    for (const m of [...this.shots]) { if (m.to) m.dir.copy(m.to.position).sub(m.position).normalize(); m.quaternion.setFromUnitVectors(V(0, 1, 0), m.dir); m.position.addScaledVector(m.dir, 85 * dt); m.life -= dt; const hit = m.to && m.position.distanceTo(m.to.position) < 2.6; if (hit || m.life < 0) { this.scene.remove(m); m.geometry.dispose(); this.shots.splice(this.shots.indexOf(m), 1); if (m.to) this.hit(m.to); } }
    const b = this.boss; if (b) { b.position.x = Math.sin(this.t * .7) * 5; b.position.y = damp(b.position.y, 8.6 + Math.sin(this.t * 1.3) * .8, 1.6, dt); b.rotation.z = Math.sin(this.t) * .08 + (b.hurt ? Math.sin(this.t * 50) * .12 * b.hurt : 0); b.hurt = Math.max(0, (b.hurt || 0) - dt * 1.4); b.laugh = Math.max(0, (b.laugh || 0) - dt); b.al.position.y = 1.4 + (b.laugh ? Math.abs(Math.sin(this.t * 16)) * .5 : 0); b.mouth.scale.y = b.laugh ? .5 + Math.sin(this.t * 24) * .3 : .32; b.eyes.forEach((e, i) => e.position.x = (i - 1) * 1.15 + clamp((S.position.x - b.position.x) * .04, -.2, .2)); if (this.bolt) { this.bolt.t += dt / .45; this.bolt.position.lerpVectors(this.bolt.from, b.position, Math.min(1, this.bolt.t)); } if (this.round.t > this.round.secs + 40) this.round.hold = false; }
    const c = this.cam; c.position.x = damp(c.position.x, S.position.x * .35, 4, dt); c.position.y = 1.6 + S.position.y * .1; c.lookAt(S.position.x * .2, 1.7, -14);
  }
}

/* ------------------------------------------------------------------ 4. LETTER TOWER */
const BLOCK = ['#ff5a5f', '#ff9a1f', '#2fae5b', '#2e7be6', '#9a4be0', '#e2478f', '#0e9aa7'];
export class Tower extends Game {
  constructor(app, round) {
    super(app, round); const s = this.scene; s.fog = new T.Fog('#bfe9ff', 40, 120); this.dome = sky('#2f8df0', '#c9efff', '#8fd06a', 0); s.add(this.dome); this.sun = lights(s, { sky: '#ffffff', ground: '#9ad07a', amb: 1.8, k: 2.1, at: [6, 14, 10], size: 12 }); this.view(46);
    mesh(new T.CylinderGeometry(5.4, 1.5, 5, 40), toon('#8a5a3a'), { p: [0, -2.62, -1], in: s }); mesh(new T.CylinderGeometry(5.6, 5.4, .5, 40), toon('#62bf4d'), { p: [0, -.25, -1], recv: true, in: s }); for (let i = 0; i < 16; i++) { const a = -rand(.15, Math.PI - .15), r = rand(3.4, 5); mesh(geo.cone(8), toon(i % 2 ? '#2f9e46' : '#4db84a'), { s: [.6, 1.8, .6], p: [Math.cos(a) * r, .8, -1 + Math.sin(a) * r], in: s }); }
    this.float = []; const cl = toon('#ffffff', { rim: .2 }); for (let i = 0; i < 26; i++) { const g = new T.Group(), k = i % 2 ? 1 : -1; for (let j = 0; j < 4; j++) mesh(geo.ball(14), cl, { s: [rand(1, 1.8), rand(.7, 1.1), 1], p: [j * 1.2 - 1.8, rand(-.2, .4), rand(-.4, .4)], cast: false, in: g }); g.position.set(k * rand(7, 15), 5 + i * 1.5, rand(-16, -5)); g.sp = k * .2; s.add(g); this.float.push(g); }
    for (let i = 0; i < 4; i++) { const g = new T.Group(); mesh(geo.ball(24), toon(BLOCK[i * 2 % 7]), { s: [1.5, 1.8, 1.5], p: [0, 2.4, 0], in: g }); mesh(geo.ring(.12), toon('#ffd21f'), { s: 1.46, p: [0, 2.4, 0], r: [Math.PI / 2, 0, 0], in: g }); mesh(geo.soft(), toon('#9a5f38'), { s: [.8, .6, .8], in: g }); g.position.set((i % 2 ? 1 : -1) * 8, 8 + i * 7, -5); g.sp = .3; s.add(g); this.float.push(g); }
    for (let i = 0; i < 60; i++) mesh(geo.ball(6), glow('#ffffff', 1), { s: rand(.05, .14), p: [rand(-22, 22), rand(34, 90), rand(-24, -8)], cast: false, in: s }); mesh(geo.ball(30), toon('#fff3c4', { fog: false }), { s: 5, p: [-9, 52, -22], in: s });
    this.h = 0; this.wob = 0; this.tower = new T.Group(); s.add(this.tower); this.floors = 0; this.falling = []; this.tray = []; this.ziki.scale.setScalar(.66); this.ziki.position.set(0, 3, 0); this.zy = 3; this.zx = 0; s.add(this.ziki); this.balloons = new T.Group(); s.add(this.balloons); ['#ff4f6d', '#ffd21f', '#35b6ff'].forEach((c, i) => { mesh(geo.ball(20), toon(c, { rim: 1 }), { s: [.46, .56, .46], p: [(i - 1) * .62, 1.1 + (i === 1 ? .35 : 0), 0], in: this.balloons }); mesh(geo.cyl(.012, .012, 4), flat('#ffffff'), { s: [1, 1.2, 1], p: [(i - 1) * .3, .2, 0], r: [0, 0, (1 - i) * .42], cast: false, in: this.balloons }); }); this.bits = new Bits(s); this.camY = 2; this.cam.position.set(0, 4, 13); this.after(.7, () => this.word());
  }
  word() {
    let q; for (let i = 0; i < 9; i++) { q = this.round.ask({ skill: 'S', mode: 'L', max: 2 }); if (!q) return; if (/^[a-z]{2,8}$/.test(q.id)) break; }
    const w = q.id.replace(/[^a-z]/g, ''); q.limit = 99; this.w = w; this.i = 0; this.err = 0; const st = this.e.strength(q.id); this.ghost = this.e.s.reader < 2 || st < 1.6; this.round.hud.spell(w, 0, this.ghost, q.id);
    const extra = this.ghost ? 1 : clamp(1 + Math.floor(this.e.d('tower') / 2), 1, 4), abc = 'abcdefghijklmnopqrstuvwxyz'.split('').filter(c => !w.includes(c)), L = this.e.shuffle([...w, ...this.e.shuffle(abc).slice(0, extra)]); this.clearTray();
    this.col = BLOCK[this.floors % BLOCK.length]; const wide = Math.min(1, this.stage.aspect * .72), per = wide < .7 ? 5 : 12, rows = Math.ceil(L.length / per); this.tray = L.map((c, i) => { const r = Math.floor(i / per), n = r < rows - 1 ? per : L.length - r * per, b = this.block(c, '#ffffff', '#3a2070'); b.home = V((i % per - (n - 1) / 2) * 1.28 * (per === 5 ? .8 : 1), -.45 - r * 1.1, 5.4); b.position.set(b.home.x, this.camY - 5, 5.4); b.ch = c; b.reach = .7; b.ph = i; b.scale.setScalar(.95); this.scene.add(b); return b; });
  }
  clearTray() { this.tray.forEach(b => this.scene.remove(b)); this.tray = []; }
  block(c, bg, fg) { const g = new T.Group(); mesh(geo.soft(), toon(bg), { recv: true, in: g }); mesh(geo.plane(), flat('#ffffff', { map: letterTex(c, bg, fg), transparent: true }), { s: .72, p: [0, 0, .515], cast: false, in: g }); return g; }
  type(c, b) {
    if (!this.w || this.round.over || this.i >= this.w.length) return; const want = this.w[this.i]; b ??= this.tray.find(x => x.ch === c && !x.used); if (!b) return;
    if (c !== want) { this.err++; this.wob = 1; A.fx('wrong'); this.stage.shake = .35; b.bad = .5; this.ziki.feel('dizzy', .7); if (this.err === 2) this.round.hud.spell(this.w, this.i, this.ghost = true, this.round.q.id); return; }
    if (b.ch !== want) b = this.tray.find(x => x.ch === want && !x.used); b.used = true; this.scene.remove(b); const n = this.w.length, k = this.block(c, this.col, '#ffffff'); k.position.set(this.i - (n - 1) / 2, Math.max(this.zy, this.h + 2), 0); this.zx = this.i - (n - 1) / 2; k.ty = this.h + .5; k.v = 0; this.tower.add(k); this.falling.push(k); A.fx('tap'); A.play('l-' + c); this.i++; this.round.hud.spell(this.w, this.i, this.ghost, this.round.q.id);
    if (this.i === n) { const id = this.round.q.id, clean = this.err === 0; this.w = null; this.after(.62, () => { this.h += 1; this.floors++; const at = V(0, this.h, 1); if (this.err > 1) this.round.guess('?', at); this.round.guess(id, at, { hint: this.err === 1 }); if (clean) this.round.earn(Math.floor(n / 3)); A.say(id); this.bits.burst(at, CONFETTI, 60, { speed: 9, size: .2, up: 5 }); this.ziki.feel('joy', 1.2); this.hop = 0; this.zfrom = this.zy; this.round.score = this.h; this.app.hud.height(this.h); this.clearTray(); this.after(1.15, () => this.word()); }); }
  }
  key(c) { const m = c.match(/^Key([A-Z])$/); if (m) this.type(m[1].toLowerCase()); } down() { const b = this.nearest(this.tray.filter(x => !x.used), 60); if (b) this.type(b.ch, b); }
  step(dt) {
    for (const k of [...this.falling]) { k.v += 42 * dt; k.position.y -= k.v * dt; if (k.position.y <= k.ty) { k.position.y = k.ty; this.falling.splice(this.falling.indexOf(k), 1); A.fx('land'); this.stage.shake = .25; this.wob = Math.max(this.wob, .3); k.sq = 1; this.bits.burst(V(k.position.x, k.ty - .4, .6), ['#ffffff', this.col], 8, { speed: 3, size: .1 }); } }
    this.tower.children.forEach(k => { if (k.sq > 0) { k.sq = Math.max(0, k.sq - dt * 4); k.scale.set(1 + k.sq * .2, 1 - k.sq * .3, 1 + k.sq * .2); } }); this.wob = damp(this.wob, 0, 1.6, dt); this.tower.rotation.z = Math.sin(this.t * 9) * .012 * this.wob * Math.min(6, this.h + 1) / 3; this.tower.position.x = 0;
    if (this.hop != null) { this.hop = Math.min(1, this.hop + dt / .6); const u = this.hop; this.zy = lerp(this.zfrom, this.h, u) + Math.sin(u * Math.PI) * 1.2; if (u === 1) this.hop = null; this.zx = damp(this.zx, 0, 6, dt); } else if (this.w) this.zy = damp(this.zy, this.h + 2.75 + Math.sin(this.t * 2) * .12, 3, dt); this.ziki.position.x = damp(this.ziki.position.x, this.zx, 7, dt); this.ziki.position.y = this.zy; this.ziki.position.z = .05; this.balloons.position.set(this.ziki.position.x, this.zy + 1.75, -.3); this.balloons.scale.setScalar(damp(this.balloons.scale.x, this.w ? 1 : .01, 5, dt)); this.ziki.look.lerp(V(this.mouse.x * 5, this.zy + 1 + this.mouse.y * 3, 9), .1);
    this.camY = damp(this.camY, this.h + 1.9, 2.6, dt); const near = this.nearest(this.tray.filter(x => !x.used), 60); document.body.style.cursor = near ? 'pointer' : ''; this.tray.forEach(b => { b.bad = Math.max(0, (b.bad || 0) - dt); b.position.x = b.home.x + (b.bad ? Math.sin(this.t * 60) * .12 : 0); b.position.y = damp(b.position.y, this.camY + b.home.y - .35 + Math.sin(this.t * 2 + b.ph) * .07, 9, dt); b.position.z = b.home.z; b.rotation.y = Math.sin(this.t * 1.5 + b.ph) * .12; b.scale.setScalar(damp(b.scale.x, b === near ? 1.1 : this.ghost && this.w && b.ch === this.w[this.i] && !b.used ? 1 + Math.sin(this.t * 7) * .06 : .95, 12, dt)); });
    this.float.forEach(g => { g.position.x += g.sp * dt; if (Math.abs(g.position.x) > 17) g.position.x *= -.98; g.position.y += Math.sin(this.t + g.position.x) * dt * .1; });
    const k = clamp((this.camY - 9) / 18, 0, 1), u = this.dome.material.uniforms; u.a.value.set('#2f8df0').lerp(new T.Color('#0a0630'), k); u.b.value.set('#c9efff').lerp(new T.Color('#5a2fa8'), k); u.c.value.set('#8fd06a').lerp(new T.Color('#c9efff'), clamp(this.camY / 8, 0, 1)); u.s.value = k; this.scene.fog.color.copy(u.b.value); this.dome.position.y = this.camY;
    this.sun.position.y = 14 + this.camY; this.sun.target.position.y = this.camY; this.cam.position.set(damp(this.cam.position.x, this.mouse.x * .8, 3, dt), this.camY + 1.3, 13); this.cam.lookAt(0, this.camY + .1, 0);
  }
}

/* ------------------------------------------------------------------ 5. LAVA JUMP */
export class Lava extends Game {
  constructor(app, round) {
    super(app, round); const s = this.scene; s.fog = new T.Fog('#5a1420', 16, 62); s.add(sky('#2a0a24', '#8a2420', '#ff6a1f')); lights(s, { sky: '#ffc9a0', ground: '#ff5a1f', amb: 1.9, sun: '#ffe0b8', k: 1.9, at: [-5, 13, 8], size: 11 }); this.view(52);
    this.lava = mesh(new T.PlaneGeometry(110, 130, 1, 1), new T.ShaderMaterial({ uniforms: { t: clock, o: { value: new T.Vector2() } }, vertexShader: 'varying vec2 u; varying float z; void main(){ u = position.xy; vec4 p = modelViewMatrix*vec4(position,1.); z = -p.z; gl_Position = projectionMatrix*p; }',
      fragmentShader: `uniform float t; uniform vec2 o; varying vec2 u; varying float z; vec2 h(vec2 p){ return fract(sin(vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))))*43758.5); }
      float v(vec2 p){ vec2 n = floor(p), f = fract(p); float a = 8., b = 8.; for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ vec2 g = vec2(i,j), q = g + .5 + .4*sin(t*.7+6.28*h(n+g)) - f; float d = dot(q,q); if(d<a){ b=a; a=d; } else if(d<b) b=d; } return sqrt(b)-sqrt(a); }
      void main(){ vec2 p = (u+o)*.42; float e = v(p + .25*sin(p.yx*2.+t*.5)); float c = smoothstep(.0,.42,e); vec3 k = mix(vec3(1.25,.5,.06), vec3(.62,.07,.015), c); k = mix(k, vec3(.2,.015,.02), smoothstep(.4,.9,e)*.85); k = mix(k, vec3(.36,.06,.07), smoothstep(18.,62.,z)); gl_FragColor = vec4(k,1.); 
        #include <colorspace_fragment>
      }` }), { r: [-Math.PI / 2, 0, 0], p: [0, -.35, -30], cast: false, in: s });
    this.walls = Array.from({ length: 30 }, (_, i) => { const k = i % 2 ? 1 : -1, m = mesh(geo.rock(1), toon(i % 3 ? '#4a2333' : '#6a3040', { rim: 1 }), { s: [rand(2.5, 5), rand(4, 13), rand(3, 5)], p: [k * rand(9.5, 17), rand(-1, 2), 6 - i * 3.6], r: [0, rand(0, 6), 0], in: s }); return m; });
    this.embers = Array.from({ length: 50 }, () => { const m = mesh(geo.ball(5), glow('#ffb04f', 2.4), { s: rand(.03, .09), cast: false, in: s }); m.o = [rand(-10, 10), rand(0, 9), rand(-26, 6), rand(.5, 2)]; return m; });
    const mo = this.mon = new T.Group(), red = toon('#ff6a2a', { emissive: '#7a1a00', rim: 1.4 }); mesh(geo.ball(30), red, { s: [2.6, 2.1, 2], in: mo }); for (const k of [-1, 1]) { mesh(geo.ball(18), flat('#fff7d6'), { s: .62, p: [k * .95, 1.1, -1.45], cast: false, in: mo }); mesh(geo.ball(12), flat('#2a0a14'), { s: .3, p: [k * .95, 1.1, -1.98], cast: false, in: mo }); mesh(geo.cone(10), toon('#ffd21f'), { s: [.35, 1.2, .35], p: [k * 1.4, 2.3, 0], r: [0, 0, -k * .4], in: mo }); } this.jaw = mesh(geo.ball(18), flat('#3a0614'), { s: [1.4, .4, .5], p: [0, .15, -1.8], cast: false, in: mo }); mo.position.set(0, -4, 9); s.add(mo);
    this.ziki.scale.setScalar(.8); this.ziki.rotation.y = Math.PI; s.add(this.ziki); this.bits = new Bits(s); this.at = V(0, 0, 0); this.z = 0; this.stones = []; this.trail = []; this.reads = this.e.s.reader === 2; this.list = this.reads ? sentences(this.e, 14) : []; this.island(0, false); this.cam.position.set(0, 5, 8); this.chase = 0; this.after(.8, () => this.route());
  }
  stone(x, z, w) { const g = new T.Group(); mesh(geo.rock(1), toon('#8a7a92', { rim: .9 }), { s: [1.1, .5, 1], p: [0, -.38, 0], recv: true, in: g }); mesh(new T.CylinderGeometry(.98, 1.05, .22, 9), toon('#b9a8c4'), { p: [0, -.08, 0], recv: true, in: g }); if (w) { g.add(w); w.position.set(0, this.reads && this.steps ? 1 : 1.25, -.35); g.sg = w; } g.position.set(x, -4, z); g.ty = 0; this.scene.add(g); return g; }
  island(z, chest = true) { const g = new T.Group(); mesh(geo.cyl(1, .8, 26), toon('#7a4a3a'), { s: [3.6, 1.6, 2.1], p: [0, -.82, 0], in: g }); mesh(geo.cyl(1, 1, 26), toon('#5fc24f'), { s: [3.65, .2, 2.15], p: [0, -.08, 0], recv: true, in: g }); if (chest) { const c = g.chest = new T.Group(); mesh(geo.soft(), toon('#b0692e'), { s: [1.4, .8, .9], p: [0, .4, 0], in: c }); c.lid = new T.Group(); c.lid.position.set(0, .8, -.42); mesh(geo.soft(), toon('#d9853a'), { s: [1.46, .36, .96], p: [0, .14, .45], in: c.lid }); c.add(c.lid); mesh(geo.ball(12), glow('#ffd21f', 1.3), { s: .14, p: [0, .72, .48], in: c }); c.position.set(2.1, 0, -.4); g.add(c); } g.position.set(0, chest ? -4 : 0, z); g.ty = 0; this.scene.add(g); this.trail.push(g); return g; }
  route() {
    if (this.round.over || this.round.t > this.round.secs) return; this.errs = 0; this.k = 0; if (this.reads) { const s = this.sent = this.list.shift() ?? sentences(this.e, 1)[0]; this.steps = s.en.split(' '); this.round.hud.sentence(this.steps, 0, s); A.fx('open'); this.round.running = true; } else this.steps = [1, 2, 3, 4]; this.row();
  }
  row() {
    const z = this.z - 3.7; this.t0 = this.t; this.helped = false; let opts, right;
    if (this.reads) { right = this.steps[this.k]; const bank = [...new Set([...this.steps, ...(this.e.s.level >= 4 ? 'I the was were have never better lost with before going than won' : 'I my the a is are you has can big red like see go').split(' ')])].filter(x => x.toLowerCase() !== right.toLowerCase()), far = this.e.shuffle(bank).sort((a, b) => (this.steps.includes(b) ? 1 : 0) - (this.steps.includes(a) ? 1 : 0)).slice(0, 4); opts = this.e.shuffle([right, ...this.e.shuffle(far).slice(0, 2)]); }
    else { const q = this.round.ask({ min: 3, max: 3 }); if (!q) return; right = q.id; opts = q.opts; this.asW = q.mode === 'W'; }
    this.right = right; this.stones = opts.map((o, i) => { let sg; if (this.reads) { sg = new T.Group(); mesh(geo.plane(), flat('#ffffff', { map: wordTex(o, '#fff7e0', '#5a1420', '#ff9a1f'), transparent: true, alphaTest: .4, fog: false }), { s: [2.35, .94, 1], cast: false, in: sg }); } else sg = sign(o, this.asW, this.asW ? 1.6 : 1.7, '#ff9a1f'); const g = this.stone((i - 1) * 2.75, z, sg); g.word = o; g.reach = 1.5; g.delay = i * .07; return g; }); this.busy = false;
  }
  leap(g) {
    if (this.busy || this.round.over) return; this.busy = true; const ok = g.word === this.right, from = this.ziki.position.clone(); A.fx('jump'); this.jump = { t: 0, from, to: V(g.position.x, 0, g.position.z), end: () => {
      A.fx('land'); const at = V(g.position.x, 1.5, g.position.z); if (ok) {
        this.bits.burst(at, ['#ffd21f', '#ff9a1f', '#fff'], 24, { speed: 6 }); this.chase = Math.max(0, this.chase - 2.6); this.trail.push(g); if (g.sg) g.remove(g.sg); this.stones.forEach(x => { if (x !== g) { x.ty = -5; this.after(1, () => this.scene.remove(x)); } }); this.at.copy(this.jump0 = V(g.position.x, 0, g.position.z)); this.z = g.position.z; if (this.reads) { this.k++; this.round.hud.sentence(this.steps, this.k, this.sent); A.fx('right', this.k); this.round.earn(1, at); } else { this.round.guess(g.word, at); this.k++; }
        this.k >= this.steps.length ? this.finish() : this.after(.12, () => this.row());
      } else {
        this.errs++; if (this.reads) this.round.bad(); else this.round.guess(g.word, at); g.ty = -5; A.fx('sizzle'); this.stage.shake = .8; this.ziki.feel('dizzy', 1.2); this.bits.burst(V(at.x, .2, at.z), ['#ff9a1f', '#ffe07a', '#6a6a78'], 46, { speed: 8, up: 6, bright: 1.6 }); this.stones = this.stones.filter(x => x !== g); this.after(1, () => this.scene.remove(g)); this.stones.forEach(x => x.hint = x.word === this.right); this.jump = { t: 0, high: 3.4, from: V(at.x, 0, at.z), to: this.at.clone(), end: () => { this.busy = false; } };
      }
    } };
  }
  finish() {
    const z = this.z - 4.2, is = this.island(z); this.after(.35, () => { A.fx('jump'); this.jump = { t: 0, high: 2.6, from: this.ziki.position.clone(), to: V(-.4, 0, z), end: () => { this.at.set(-.4, 0, z); this.z = z; is.open = true; A.fx('win'); this.ziki.feel('joy', 2); this.bits.burst(V(2.1, 1.2, z), CONFETTI, 90, { speed: 10, up: 7, size: .2 }); this.chase = 0;
      if (this.reads) { const s = this.sent; A.play(s.id); this.round.good(this.errs === 0, V(2, 1, z), 4); this.e.s.sent[s.id] = (this.e.s.sent[s.id] || 0) + (this.errs ? .4 : 1); this.e.s.skill.R = this.e.s.skill.R * .9 + (this.errs ? 0 : .1); this.round.asked++; } else this.round.earn(4, V(2, 1, z)); this.after(this.reads ? 2.9 : 1.6, () => this.route()); } }; });
  }
  key(c) { const i = { ArrowLeft: 0, KeyA: 0, Digit1: 0, Numpad1: 0, ArrowUp: 1, KeyW: 1, Space: 1, Digit2: 1, Numpad2: 1, ArrowRight: 2, KeyD: 2, Digit3: 2, Numpad3: 2 }[c]; const g = this.stones.find(s => Math.round(s.position.x / 2.75) + 1 === i); if (g) this.leap(g); }
  down() { const g = this.busy ? null : this.nearest(this.stones); if (g) this.leap(g); } swipe(d) { this.key({ left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp' }[d]); }
  step(dt) {
    const J = this.jump; if (J) { J.t = Math.min(1, J.t + dt / .42); this.ziki.position.lerpVectors(J.from, J.to, J.t); this.ziki.position.y += Math.sin(J.t * Math.PI) * (J.high || 1.9); if (J.t === 1) { this.jump = null; J.end(); } }
    const slow = this.reads ? this.t - this.t0 > 9 : this.round.needsHint(); if (slow && !this.helped && this.stones.length && !this.busy) { this.helped = true; this.stones.forEach(x => x.hint = x.word === this.right); if (this.reads) this.errs += .5; }
    const h = this.busy ? null : this.nearest(this.stones); document.body.style.cursor = h ? 'pointer' : ''; for (const g of [...this.stones, ...this.trail, ...this.scene.children.filter(o => o.ty === -5)]) { if (g.delay > 0) { g.delay -= dt; continue; } g.position.y = damp(g.position.y, g.ty + (g.sg ? Math.sin(this.t * 2 + g.position.x) * .05 : 0), g.ty < -1 ? 2.2 : 7, dt); if (g.sg) { const k = g === h ? 1.12 : g.hint ? 1.08 + Math.sin(this.t * 10) * .1 : 1; g.sg.scale.setScalar(damp(g.sg.scale.x, k, 12, dt)); } if (g.open) g.chest.lid.rotation.x = damp(g.chest.lid.rotation.x, -1.9, 6, dt); }
    this.trail = this.trail.filter(g => { if (g.position.z > this.z + 12) { this.scene.remove(g); return false; } return true; }); this.ziki.look.lerp(h ? h.position.clone().setY(1) : V(this.mouse.x * 4, 1.5, this.z - 9), .15);
    this.chase = Math.min(6, this.chase + dt * (.32 + this.e.d('lava') * .03) * (this.busy ? 0 : 1)); const m = this.mon; m.position.x = damp(m.position.x, this.ziki.position.x * .8, 2, dt); m.position.z = damp(m.position.z, this.z + 9.6 - this.chase * .92, 2.5, dt); m.position.y = -1.7 + Math.min(1.2, this.chase * .26) + Math.sin(this.t * 3) * .18; this.jaw.scale.y = .35 + Math.abs(Math.sin(this.t * 5)) * .3; if (this.chase >= 6) { this.chase = 1; A.fx('roar'); this.stage.shake = .9; this.ziki.feel('dizzy', .8); this.stones.forEach(x => x.hint = x.word === this.right); }
    this.walls.forEach(w => { if (w.position.z > this.z + 12) w.position.z -= 108; }); this.lava.position.z = this.z - 30; this.lava.material.uniforms.o.value.y = -this.z; this.embers.forEach(e => { const o = e.o; o[1] += dt * o[3]; if (o[1] > 9) o[1] = 0; e.position.set(o[0] + Math.sin(this.t * o[3] + o[0]) * .4, o[1], this.z + o[2]); });
    const c = this.cam; c.position.x = damp(c.position.x, this.ziki.position.x * .35, 4, dt); c.position.y = 5.9; c.position.z = damp(c.position.z, this.z + 7.6, 3.6, dt); this.lz = damp(this.lz ?? 0, this.z, 3.6, dt); c.lookAt(this.ziki.position.x * .2, .5, this.lz - 4.2);
  }
}
export const GAMES = { coaster: makeCoaster(Game), run: Run, space: Space, catch: Catch, tower: Tower, lava: Lava };
export const LOOK = { coaster: { bloom: .5, threshold: 1.04 }, run: {}, catch: { bloom: .5, threshold: 1.04 }, space: { bloom: .55, threshold: 1.04 }, tower: {}, lava: { bloom: .3, threshold: 1.04 } };
