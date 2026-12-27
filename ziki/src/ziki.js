// Ziki the chameleon, built from code: body, turret eyes that track, tongue, tail, moods, costumes.
import { T, mesh, geo, toon, flat, glow, damp, clamp, rand, calm } from './stage.js';

export const ITEMS = [ // id, slot, hebrew, price
  ['party', 'hat', 'כובע מסיבה', 20], ['cap', 'hat', 'כובע מצחייה', 30], ['wizard', 'hat', 'כובע קוסם', 60], ['crown', 'hat', 'כתר זהב', 120], ['helmet', 'hat', 'קסדת חלל', 90],
  ['shades', 'face', 'משקפי שמש', 40], ['hearts', 'face', 'משקפי לבבות', 50],
  ['scarf', 'neck', 'צעיף', 25], ['cape', 'neck', 'גלימת גיבור', 80], ['jet', 'neck', 'תרמיל סילון', 150],
  ['stripes', 'skin', 'פסים', 35], ['dots', 'skin', 'נקודות', 35], ['stars', 'skin', 'כוכבים', 70], ['tiger', 'skin', 'נמר', 100],
];
const skinTex = {};
function pattern(id) {
  return skinTex[id] ??= (() => {
    const c = document.createElement('canvas'); c.width = 512; c.height = 256; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 512, 256);
    const dark = '#9fa7b8', lite = '#fff';
    if (id === 'stripes') for (let i = 0; i < 16; i += 2) { x.fillStyle = dark; x.fillRect(i * 32, 0, 32, 256); }
    else if (id === 'tiger') for (let i = 0; i < 12; i++) { x.fillStyle = '#6b6f7c'; x.beginPath(); const u = i * 43 + 10; x.moveTo(u, 20); x.quadraticCurveTo(u + 34, 128, u + 4, 236); x.quadraticCurveTo(u + 8, 128, u, 20); x.fill(); }
    else if (id === 'stars' || id === 'dots') for (let j = 0; j < 5; j++) for (let i = 0; i < 9; i++) { const u = i * 57 + (j % 2) * 28 + 14, v = j * 52 + 24; x.fillStyle = dark; x.beginPath(); if (id === 'dots') x.arc(u, v, 15, 0, 7); else for (let k = 0; k <= 10; k++) { const a = k * Math.PI / 5 - Math.PI / 2, r = k % 2 ? 9 : 21; x.lineTo(u + Math.cos(a) * r, v + Math.sin(a) * r); } x.fill(); }
    else for (let i = 0; i < 26; i++) { x.fillStyle = 'rgba(120,130,150,.22)'; x.beginPath(); x.ellipse((i * 97) % 512, (i * 61) % 256, 8 + i % 4 * 4, 6 + i % 3 * 4, 0, 0, 7); x.fill(); }
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = T.RepeatWrapping; return t;
  })();
}

export class Ziki extends T.Group { // faces +z, feet at y = 0, about 2 units tall
  constructor(wear = {}) {
    super(); this.color = new T.Color('#3fbf4e'); this.goal = this.color.clone(); this.t = rand(0, 9); this.look = new T.Vector3(0, 1.5, 10); this.gait = 0; this.speed = 0; this.mood = 'happy'; this.moodT = 0; this.hue = null; this.fat = 0;
    this.skin = toon(this.color, { map: pattern(wear.skin || 'none'), rim: .7 }); this.dark = toon('#2a8a3a', { rim: .5 }); this.lite = toon('#9be87a', { rim: .5 }); this.belly = toon('#fff3b8'); const B = this.body = new T.Group(); this.add(B);
    this.torso = mesh(geo.ball(32), this.skin, { s: [.56, .6, .82], p: [0, .92, -.1], in: B });
    mesh(geo.ball(24), this.belly, { s: [.44, .5, .62], p: [0, .82, .1], in: B });
    for (let i = 0; i < 8; i++) { const a = -.25 + i * .24; mesh(geo.cone(8), this.dark, { s: [.075, .25 - i * .014, .1], p: [0, .92 + Math.cos(a) * .7, -.1 - Math.sin(a) * .92], r: [-a, 0, 0], in: B }); }
    for (const k of [-1, 1]) for (let i = 0; i < 3; i++) mesh(geo.ring(.16, 30), this.lite, { s: [.3, .5 - i * .06, .22], p: [k * (.36 - i * .03), .98, .1 - i * .28], r: [0, k * 1.5, 0], cast: false, in: B });
    // head
    const H = this.head = new T.Group(); H.position.set(0, 1.5, .5); B.add(H);
    mesh(geo.ball(32), this.skin, { s: [.6, .5, .58], in: H });
    mesh(geo.ball(24), this.skin, { s: [.46, .27, .4], p: [0, -.12, .32], in: H }); // snout
    mesh(geo.ball(20), this.belly, { s: [.42, .2, .36], p: [0, -.25, .3], in: H });
    this.crest = new T.Group(); H.add(this.crest); mesh(geo.ball(28), this.skin, { s: [.3, .78, .46], p: [0, .4, -.3], r: [-.75, 0, 0], in: this.crest }); mesh(geo.ball(28), this.skin, { s: [.44, .5, .5], p: [0, .22, -.14], r: [-.5, 0, 0], in: this.crest });
    for (let i = 0; i < 7; i++) { const a = .1 + i * .2; mesh(geo.ball(10), this.dark, { s: [.055, .075, .075], p: [0, .17 + Math.cos(a) * .92 - i * .012, .02 - Math.sin(a) * 1.02], in: this.crest }); }
    for (const k of [-1, 1]) { mesh(geo.ball(8), flat('#1c3a22'), { s: .025, p: [k * .09, .03, .705], cast: false, in: H }); mesh(geo.ball(14), flat('#ff8fae', { transparent: true, opacity: .75 }), { s: [.1, .07, .03], p: [k * .37, -.1, .5], r: [0, k * .7, 0], cast: false, in: H }); }
    const smile = new T.TorusGeometry(.25, .025, 8, 24, Math.PI * .8); this.smile = mesh(smile, flat('#1c3a22'), { p: [0, -.04, .6], r: [.35, 0, -Math.PI * .9], cast: false, in: H });
    this.mouth = mesh(geo.ball(18), flat('#7a1230'), { s: [.2, .02, .1], p: [0, -.2, .62], cast: false, in: H }); this.open = 0;
    // turret eyes
    this.eyes = [-1, 1].map(k => {
      const e = new T.Group(); e.position.set(k * .47, .16, .16); H.add(e); e.side = k;
      mesh(geo.ball(24), this.skin, { s: [.29, .29, .27], in: e }); mesh(geo.ring(.16, 28), this.lite, { s: .225, p: [0, 0, .13], in: e }); mesh(geo.ring(.16, 28), this.dark, { s: .175, p: [0, 0, .205], in: e });
      mesh(geo.ball(20), flat('#ffffff'), { s: [.17, .17, .15], p: [0, 0, .17], cast: false, in: e }); e.pupil = mesh(geo.ball(16), flat('#1a1230'), { s: [.095, .1, .05], p: [0, 0, .3], cast: false, in: e }); mesh(geo.ball(8), flat('#ffffff'), { s: .032, p: [.035, .045, .342], cast: false, in: e });
      e.lid = mesh(new T.SphereGeometry(.335, 20, 10, 0, 7, 0, Math.PI / 2), this.skin, { r: [-1.5, 0, 0], in: e }); return e;
    });
    // legs
    this.legs = [[-1, .42], [1, .42], [-1, -.5], [1, -.5]].map(([k, z], i) => {
      const l = new T.Group(); l.position.set(k * .4, .75, z); B.add(l); mesh(geo.ball(14), this.skin, { s: [.17, .3, .19], p: [k * .06, -.12, 0], r: [0, 0, k * .4], in: l }); mesh(new T.CapsuleGeometry(.1, .3, 4, 10), this.skin, { p: [k * .15, -.42, 0], in: l });
      for (const t of [-.09, .09]) mesh(geo.ball(12), this.dark, { s: [.09, .08, .16], p: [k * .15 + t, -.68, .08], in: l }); l.k = k; l.i = i; return l;
    });
    // tail
    const pts = []; for (let i = 0; i <= 46; i++) { const u = i / 46, a = u * 7.6, r = u < .28 ? 0 : .5 * (1 - (u - .28) / .72 * .82); pts.push(u < .28 ? new T.Vector3(0, .85 - u * .6, -.72 - u * 2.6) : new T.Vector3(0, .69 + .5 - Math.cos((u - .28) * 11) * r, -1.45 - Math.sin((u - .28) * 11) * r)); }
    this.tail = new T.Group(); this.tail.position.set(0, .85, -.72); B.add(this.tail); const cv = new T.CatmullRomCurve3(pts.map(p => p.sub(new T.Vector3(0, .85, -.72)))), tg = new T.TubeGeometry(cv, 70, .23, 12), P = tg.attributes.position, c = new T.Vector3();
    for (let i = 0; i <= 70; i++) { cv.getPointAt(i / 70, c); const k = 1 - i / 70 * .72; for (let j = 0; j <= 12; j++) { const q = i * 13 + j; P.setXYZ(q, c.x + (P.getX(q) - c.x) * k, c.y + (P.getY(q) - c.y) * k, c.z + (P.getZ(q) - c.z) * k); } } tg.computeVertexNormals();
    mesh(tg, this.skin, { in: this.tail });
    // tongue lives in world space so it can stretch to anything
    this.tongue = new T.Group(); this.tongue.visible = false; const pink = toon('#ff5c8a', { emissive: '#7a1236' }); this.tl = mesh(geo.cyl(1, 1, 12), pink, { in: this.tongue }); this.tip = mesh(geo.ball(16), pink, { s: .22, in: this.tongue }); this.lick = null;
    this.dress(wear); this.traverse(o => o.frustumCulled = false);
  }
  dress(wear) {
    this.wear?.forEach(o => o.parent.remove(o)); this.wear = []; const put = (p, g) => { p.add(g); this.wear.push(g); return g; }, H = this.head, g = new T.Group();
    this.skin.map = pattern(wear.skin || 'none'); this.crest.visible = true;
    const M = (a, b, c) => mesh(a, b, { ...c, in: g });
    switch (wear.hat) {
      case 'party': M(geo.cone(20), toon('#ff4f9a'), { s: [.3, .75, .3], p: [0, .37, 0] }); for (let i = 0; i < 3; i++) M(geo.ring(.12), toon('#ffd21f'), { s: .27 - i * .08, p: [0, .1 + i * .2, 0], r: [Math.PI / 2, 0, 0] }); M(geo.ball(12), toon('#35d0ff'), { s: .1, p: [0, .77, 0] }); break;
      case 'cap': M(new T.SphereGeometry(.42, 20, 10, 0, 7, 0, Math.PI / 2), toon('#e5372f'), {}); M(geo.cyl(1, 1, 24), toon('#b3211b'), { s: [.34, .05, .42], p: [0, .03, .34] }); M(geo.ball(8), toon('#fff'), { s: .06, p: [0, .42, 0] }); break;
      case 'wizard': M(geo.cone(20), toon('#5a35c9'), { s: [.38, 1.1, .38], p: [0, .55, 0] }); M(geo.cyl(1, 1, 28), toon('#4526a3'), { s: [.66, .05, .66], p: [0, .02, 0] }); for (let i = 0; i < 6; i++) M(geo.ball(6), glow('#ffd21f', 1.2), { s: .045, p: [Math.cos(i * 2.2) * (.32 - i * .04), .15 + i * .13, Math.sin(i * 2.2) * (.32 - i * .04)] }); break;
      case 'crown': { const au = toon('#ffc81f', { emissive: '#6b4300' }); M(new T.CylinderGeometry(.4, .36, .24, 24, 1, true), au, { p: [0, .12, 0] }).material.side = T.DoubleSide; for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2; M(geo.cone(6), au, { s: [.11, .26, .06], p: [Math.sin(a) * .39, .35, Math.cos(a) * .39], r: [0, a, 0] }); M(geo.ball(8), toon(['#e5372f', '#35d0ff', '#7ee04a'][i % 3]), { s: .05, p: [Math.sin(a) * .41, .13, Math.cos(a) * .41] }); } break; }
      case 'helmet': M(geo.ball(28), toon('#cfeeff', { transparent: true, opacity: .26, depthWrite: false, rim: 2.2 }), { s: .98, p: [0, -.36, .16], cast: false }); M(geo.ring(.1), toon('#f2f4fa'), { s: .68, p: [0, -1.04, .1], r: [Math.PI / 2, 0, 0] }); break;
    }
    if (wear.hat) { g.position.set(0, .46, wear.hat === 'helmet' ? -.05 : 0); g.rotation.x = wear.hat === 'helmet' ? 0 : -.12; this.crest.visible = false; put(H, g); }
    const f = new T.Group();
    if (wear.face) { const heart = wear.face === 'hearts', m = toon(heart ? '#ff3d7f' : '#17131f', { rim: 1.4 }); for (const k of [-1, 1]) { if (heart) { const s = new T.Shape(); s.moveTo(0, -.24); s.bezierCurveTo(-.42, .06, -.22, .34, 0, .14); s.bezierCurveTo(.22, .34, .42, .06, 0, -.24); mesh(new T.ExtrudeGeometry(s, { depth: .05, bevelSize: .02, bevelThickness: .02 }), m, { p: [k * .33, .2, .62], in: f }); } else mesh(geo.soft(), m, { s: [.5, .3, .08], p: [k * .3, .2, .64], r: [0, 0, k * -.06], in: f }); mesh(geo.box(), m, { s: [.04, .05, .7], p: [k * .62, .22, .3], in: f }); } mesh(geo.box(), m, { s: [.2, .05, .05], p: [0, .24, .64], in: f }); put(H, f); }
    this.cape = null; const n = new T.Group();
    if (wear.neck === 'scarf') { const m = toon('#ff8a1e'); mesh(geo.ring(.24), m, { s: [.44, .44, .5], p: [0, 1.18, .42], r: [Math.PI / 2 - .5, 0, 0], in: n }); mesh(geo.soft(), toon('#ffd21f'), { s: [.2, .52, .1], p: [.22, .92, .84], r: [-.1, 0, .15], in: n }); }
    if (wear.neck === 'cape') { const cg = new T.PlaneGeometry(1.5, 1.7, 10, 10); this.cape = mesh(cg, toon('#e5372f', { side: T.DoubleSide }), { p: [0, 1.25, -.55], r: [.9, 0, 0], in: n }); { const q = cg.attributes.position; for (let i = 0; i < q.count; i++) { const k = (.85 - q.getY(i)) / 1.7, u = q.getX(i) / .75; q.setX(i, u * (.34 + .52 * Math.sqrt(Math.max(0, k)))); q.setY(i, q.getY(i) - (1 - u * u) * .14 * k); } } this.cape.rest = cg.attributes.position.array.slice(); mesh(geo.ball(12), toon('#ffd21f'), { s: .1, p: [0, 1.12, .82], in: n }); }
    if (wear.neck === 'jet') for (const k of [-1, 1]) { mesh(new T.CapsuleGeometry(.17, .5, 4, 14), toon('#e9edf7'), { p: [k * .22, 1.35, -.62], in: n }); mesh(geo.cone(12), toon('#e5372f'), { s: [.17, .25, .17], p: [k * .22, 1.83, -.62], in: n }); mesh(geo.cone(12), glow('#ff9a1e', 1.6), { s: [.12, .45, .12], p: [k * .22, .75, -.62], r: [Math.PI, 0, 0], cast: false, in: n }).fire = 1; }
    if (wear.neck) put(this.body, n);
    this.traverse(o => o.frustumCulled = false);
  }
  tint(c) { this.goal.set(c); }
  feel(m, t = 1.2) { this.mood = m; this.moodT = t; }
  /* Shoot the tongue at a world position; `grab` rides back on the tip. */
  shoot(target, grab, done, { back = true } = {}) { this.lick = { to: target.clone(), t: 0, grab, done, back }; this.feel('catch', .5); }
  tick(dt) {
    this.t += dt; const t = this.t, B = this.body; if (this.moodT > 0 && (this.moodT -= dt) <= 0) this.mood = 'happy';
    if (this.rainbow) this.goal.setHSL(t * .35 % 1, .85, .55);
    this.color.lerp(this.goal, 1 - Math.exp(-7 * dt)); this.skin.color.copy(this.color); this.dark.color.copy(this.color).multiplyScalar(.6); this.lite.color.copy(this.color).lerp(this._w ??= new T.Color('#fff6b0'), .5);
    // eyes: each one can wander on its own, as chameleons do
    this.updateWorldMatrix(true, true); const loc = this._l ??= new T.Vector3(); loc.copy(this.look); this.head.worldToLocal(loc);
    this.eyes.forEach((e, i) => {
      const w = this.mood === 'dizzy' ? 1 : 0, dx = loc.x - e.position.x, dy = loc.y - e.position.y, dz = Math.max(.4, loc.z - e.position.z);
      const yaw = clamp(Math.atan2(dx, dz), -1.1, 1.1) + (w ? Math.sin(t * 9 + i * 3) * .9 : Math.sin(t * .7 + i * 2.4) * .06) + e.side * .1, pit = clamp(-Math.atan2(dy, Math.hypot(dx, dz)), -.9, .9) + (w ? Math.cos(t * 9 + i) * .8 : 0);
      e.rotation.y = damp(e.rotation.y, yaw, 14, dt); e.rotation.x = damp(e.rotation.x, pit, 14, dt);
      const blink = (t * .31 + i * .02) % 1 < .035 ? 1 : 0, lid = blink ? 1.5 : this.mood === 'joy' ? .55 : this.mood === 'sad' ? .75 : 0; e.lid.rotation.x = damp(e.lid.rotation.x, -1.5 + lid, 24, dt); e.pupil.scale.x = damp(e.pupil.scale.x, this.mood === 'catch' ? .14 : .115, 12, dt);
    });
    this.open = damp(this.open, this.lick || this.mood === 'joy' || this.mood === 'eat' && Math.sin(t * 22) > 0 ? 1 : 0, 18, dt); this.mouth.scale.set(.12 + .1 * this.open, .02 + .13 * this.open, .08 + .04 * this.open); this.smile.scale.y = this.mood === 'sad' ? -.6 : 1; this.smile.position.y = this.mood === 'sad' ? -.27 : -.04;
    // movement
    this.gait += dt * this.speed * 2.2; const run = clamp(this.speed / 4, 0, 1), g = this.gait;
    this.legs.forEach(l => { const ph = g + ((l.i === 0 || l.i === 3) ? 0 : Math.PI); l.rotation.x = Math.sin(ph) * .75 * run; l.position.y = .75 + Math.max(0, Math.cos(ph)) * .1 * run; });
    B.position.y = Math.abs(Math.sin(g)) * .12 * run; B.rotation.z = Math.sin(g) * .06 * run; const br = Math.sin(t * 2.4) * .02; this.torso.scale.set(.56 + br + this.fat * .12, .6 + br + this.fat * .08, .82);
    if (this.mood === 'joy') { B.position.y += Math.abs(Math.sin(t * 9)) * .28; B.rotation.y = Math.sin(t * 9) * .25; } else B.rotation.y = damp(B.rotation.y, 0, 9, dt);
    this.fat = damp(this.fat, 0, 1.2, dt); this.tail.rotation.y = (this.side ?? .95) + Math.sin(t * 1.9) * .16 + Math.sin(g) * .2 * run; this.tail.rotation.x = Math.sin(t * 1.3) * .06;
    this.head.rotation.y = damp(this.head.rotation.y, clamp(Math.atan2(loc.x, Math.max(1, loc.z)) * .35, -.5, .5), 6, dt); this.head.rotation.z = Math.sin(t * 1.1) * .03;
    if (this.cape) { const p = this.cape.geometry.attributes.position, r = this.cape.rest; for (let i = 0; i < p.count; i++) { const k = (.85 - r[i * 3 + 1]) / 1.7; p.setZ(i, (Math.sin(t * 6 + k * 5 + r[i * 3] * 2) * .15 + Math.sin(r[i * 3] * 9) * .07 - r[i * 3] * r[i * 3] * .5) * k * (1 + run)); } p.needsUpdate = true; this.cape.geometry.computeVertexNormals(); this.cape.rotation.x = .55 + run * .55; }
    this.wear.forEach(w => w.traverse(o => { if (o.fire) o.scale.y = .35 + Math.random() * .25; }));
    if (this.lick) this.licking(dt);
  }
  licking(dt) {
    const L = this.lick, OUT = .1, BACK = .2; L.t += dt; if (!this.tongue.parent) { let r = this; while (r.parent) r = r.parent; r.add(this.tongue); }
    const from = this._f ??= new T.Vector3(); this.head.localToWorld(from.set(0, -.18, .66)); const k = L.t < OUT ? L.t / OUT : L.t < OUT + .03 ? 1 : Math.max(0, 1 - (L.t - OUT - .03) / BACK), end = from.clone().lerp(L.to, k), d = end.clone().sub(from), n = Math.max(.01, d.length());
    this.tongue.visible = true; this.tl.position.copy(from).addScaledVector(d, .5); this.tl.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize()); const th = .11 * (1 + this.scale.x * .1) * clamp(6 / n, .5, 1); this.tl.scale.set(th, n, th); this.tip.position.copy(end); this.tip.scale.setScalar(.24);
    if (L.t >= OUT && !L.hit) { L.hit = 1; L.onhit?.(); } if (L.hit && L.grab && L.back) { L.grab.position.copy(L.grab.parent ? L.grab.parent.worldToLocal(end.clone()) : end); L.grab.scale.multiplyScalar(Math.exp(-6 * dt)); }
    if (L.t > OUT + .03 + BACK) { this.tongue.visible = false; this.lick = null; if (L.back) { this.feel('eat', .5); this.fat = 1; } L.done?.(); }
  }
}
