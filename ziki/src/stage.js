// Shared 3D stage: renderer, toon materials with rim light and world curvature, picture textures, particles.
import * as T from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { WORDS } from './engine.js';
export { T };

export const lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), rand = (a, b) => a + Math.random() * (b - a);
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const V = (x, y, z) => new T.Vector3(x, y, z);

export class Stage {
  constructor(canvas) {
    this.r = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.r.shadowMap.enabled = true; this.r.shadowMap.type = T.PCFShadowMap;
    this.r.toneMapping = T.NoToneMapping;
    this.cam = new T.PerspectiveCamera(50, 1, .1, 400);
    this.quality = 2; this.slow = 0; this.shake = 0; this.fov = 50;
    this.setScene(new T.Scene());
    addEventListener('resize', () => this.resize());
  }
  setScene(scene, { bloom = 0, threshold = .85 } = {}) {
    this.scene = scene; this.bloom = bloom; this.composer?.dispose(); this.composer = null;
    if (bloom) {
      const rt = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: 4 });
      this.composer = new EffectComposer(this.r, rt);
      this.composer.addPass(new RenderPass(scene, this.cam));
      this.composer.addPass(new UnrealBloomPass(new T.Vector2(256, 256), bloom, .55, threshold));
      this.composer.addPass(new OutputPass());
    }
    this.resize();
  }
  resize() {
    const w = innerWidth, h = innerHeight, pr = Math.min(devicePixelRatio || 1, [1, 1.25, 2][this.quality]) * (this.quality ? 1 : .75);
    this.r.setPixelRatio(pr); this.r.setSize(w, h, false);
    this.composer?.setPixelRatio(pr); this.composer?.setSize(w, h);
    this.aspect = w / h; this.cam.aspect = this.aspect; this.lens();
  }
  lens() {
    this.cam.fov = this.aspect < 1 ? Math.min(92, 2 * Math.atan(Math.tan(this.fov * Math.PI / 360) / Math.max(.52, this.aspect * .92)) * 180 / Math.PI) : this.fov; // keep width in portrait
    this.cam.updateProjectionMatrix();
  }
  /* Drop effects before dropping frames. */
  watch(ms) {
    this.slow = damp(this.slow, ms, .8, Math.min(.1, ms / 1000));
    if (this.locked) return;
    this.warm = (this.warm || 0) + ms;
    if (this.warm > 3500 && this.slow > 27 && this.quality > 0) { this.quality--; this.warm = 0; this.slow = 16; if (!this.quality) this.r.shadowMap.enabled = false, this.scene.traverse(o => o.material && [o.material].flat().forEach(m => m.needsUpdate = true)); this.resize(); }
  }
  render(dt) {
    const c = this.cam, p = c.position.clone();
    if (this.shake > .001) { this.shake = damp(this.shake, 0, 7, dt); if (!calm) c.position.add(V(rand(-1, 1), rand(-1, 1), 0).multiplyScalar(this.shake * .35)); }
    if (this.composer && this.quality > 0) this.composer.render(dt); else this.r.render(this.scene, c);
    c.position.copy(p);
  }
  screen(v) { const p = v.clone().project(this.cam); return { x: (p.x + 1) / 2 * innerWidth, y: (1 - p.y) / 2 * innerHeight }; }
}

/* ---- materials ---- */
export const curve = { value: 0 }, clock = { value: 0 };
const ramp = (() => { const t = new T.DataTexture(new Uint8Array([120, 120, 120, 255, 178, 178, 178, 255, 226, 226, 226, 255, 255, 255, 255, 255]), 4, 1); t.minFilter = t.magFilter = T.NearestFilter; t.needsUpdate = true; return t; })();
const CURVE = `vec4 mvPosition = vec4( transformed, 1.0 );
#ifdef USE_INSTANCING
 mvPosition = instanceMatrix * mvPosition;
#endif
mvPosition = modelViewMatrix * mvPosition;
mvPosition.y -= mvPosition.z * mvPosition.z * uCurve; mvPosition.x += mvPosition.z * mvPosition.z * uCurve * .55 * sin(uTime * .13);
gl_Position = projectionMatrix * mvPosition;`;
function bend(m, rim) {
  m.onBeforeCompile = s => {
    s.uniforms.uCurve = curve; s.uniforms.uTime = clock;
    s.vertexShader = 'uniform float uCurve; uniform float uTime;\n' + s.vertexShader.replace('#include <project_vertex>', CURVE);
    if (rim) s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `float rimK = pow(1.0 - saturate(dot(normalize(normal), normalize(vViewPosition))), 2.6);
      outgoingLight += diffuseColor.rgb * rimK * ${rim.toFixed(2)};\n#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'bend' + rim; return m;
}
export const toon = (color, o = {}) => { const { rim = .55, ...p } = o; return bend(new T.MeshToonMaterial({ color, gradientMap: ramp, ...p }), rim); };
export const flat = (color, o = {}) => bend(new T.MeshBasicMaterial({ color, ...o }), 0);
export const glow = (color, k = 2, o = {}) => { const m = flat(color, o); m.color.multiplyScalar(k); return m; };

export function mesh(geo, mat, o = {}) {
  const m = new T.Mesh(geo, mat);
  if (o.p) m.position.set(...o.p); if (o.r) m.rotation.set(...o.r);
  if (o.s != null) Array.isArray(o.s) ? m.scale.set(...o.s) : m.scale.setScalar(o.s);
  m.castShadow = o.cast ?? true; m.receiveShadow = o.recv ?? false; if (o.in) o.in.add(m); return m;
}
const G = {}; // shared geometries
export const geo = {
  ball: (n = 24) => G['b' + n] ??= new T.SphereGeometry(1, n, Math.ceil(n * .7)),
  box: () => G.x ??= new T.BoxGeometry(1, 1, 1),
  cyl: (a = 1, b = 1, n = 18) => G[`c${a},${b},${n}`] ??= new T.CylinderGeometry(a, b, 1, n),
  cone: (n = 16) => G['o' + n] ??= new T.ConeGeometry(1, 1, n),
  ring: (t = .12, n = 40) => G['r' + t + n] ??= new T.TorusGeometry(1, t, 10, n),
  plane: () => G.p ??= new T.PlaneGeometry(1, 1),
  rock: (d = 1) => G['k' + d] ??= (() => { const g = new T.IcosahedronGeometry(1, d), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + .16 * Math.sin(x * 5.1 + y * 3.7) * Math.cos(z * 4.3 + x * 2.2); p.setXYZ(i, x * k, y * k, z * k); } g.computeVertexNormals(); return g; })(),
  soft: () => G.sb ??= rounded(1, 1, 1, .16),
};
function rounded(w, h, d, r) { // rounded cube with a front face usable for a decal
  const s = new T.Shape(), x = w / 2 - r, y = h / 2 - r;
  s.absarc(x, y, r, 0, Math.PI / 2); s.absarc(-x, y, r, Math.PI / 2, Math.PI); s.absarc(-x, -y, r, Math.PI, Math.PI * 1.5); s.absarc(x, -y, r, Math.PI * 1.5, Math.PI * 2);
  const b = .07, g = new T.ExtrudeGeometry(s, { depth: d - 2 * b, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: 3, bevelOffset: -b, curveSegments: 5 }); g.translate(0, 0, -d / 2 + b); return g;
}
export function sky(top, mid, low, stars = 0) {
  const m = new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false, uniforms: { a: { value: new T.Color(top) }, b: { value: new T.Color(mid) }, c: { value: new T.Color(low) }, s: { value: stars }, t: clock },
    vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `uniform vec3 a,b,c; uniform float s,t; varying vec3 d;
      float h(vec3 p){ return fract(sin(dot(p, vec3(12.9,78.2,37.7)))*43758.5); }
      void main(){ vec3 n = normalize(d); vec3 col = n.y > .0 ? mix(b, a, pow(clamp(n.y,0.,1.), .65)) : mix(b, c, pow(clamp(-n.y*2.5,0.,1.), .6));
        vec3 g = n*90.; vec3 q = floor(g); float r = h(q); float k = length(fract(g)-.5);
        col += s * step(.985, r) * smoothstep(.42, .0, k) * (.6+.4*sin(t*2.+r*600.)); gl_FragColor = vec4(col,1.); 
        #include <colorspace_fragment>
      }` });
  const o = new T.Mesh(geo.ball(32), m); o.scale.setScalar(180); o.renderOrder = -10; o.frustumCulled = false; return o;
}
export function lights(scene, { sky: s = '#ffffff', ground = '#88aa66', amb = 1.6, sun = '#fff2d8', k = 2.2, at = [6, 12, 7], size = 14 } = {}) {
  scene.add(new T.HemisphereLight(s, ground, amb));
  const l = new T.DirectionalLight(sun, k); l.position.set(...at); l.castShadow = true; l.shadow.mapSize.set(2048, 2048); l.shadow.bias = -.0006; l.shadow.normalBias = .03;
  Object.assign(l.shadow.camera, { left: -size, right: size, top: size, bottom: -size, near: .5, far: 60 }); scene.add(l, l.target); return l;
}

/* ---- pictures and text as textures ---- */
const TX = new Map(), PICF = 'ZEmoji', TXTF = 'Fredoka';
function paint(key, w, h, draw) {
  if (TX.has(key)) return TX.get(key);
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.textAlign = 'center'; x.textBaseline = 'middle'; draw(x, w, h);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; TX.set(key, t); return t;
}
const fitText = (x, s, max, size, weight = 600) => { do x.font = `${weight} ${size}px ${TXTF}`; while (x.measureText(s).width > max && (size -= 4) > 12); return size; };
function splat(x, cx, cy, r, col) {
  x.beginPath(); for (let i = 0; i <= 60; i++) { const a = i / 60 * Math.PI * 2, k = r * (1 + .13 * Math.sin(a * 5 + 1) + .07 * Math.sin(a * 3)); x.lineTo(cx + Math.cos(a) * k, cy + Math.sin(a) * k); }
  x.closePath(); x.fillStyle = col; x.fill(); x.lineWidth = r * .06; x.strokeStyle = 'rgba(20,20,40,.28)'; x.stroke();
  x.beginPath(); x.ellipse(cx - r * .35, cy - r * .42, r * .22, r * .12, -.6, 0, 7); x.fillStyle = 'rgba(255,255,255,.55)'; x.fill();
}
export function drawPic(x, id, cx, cy, size, picOverride) {
  const w = WORDS[id], p = picOverride ?? w.pic;
  if (!p) { x.fillStyle = '#2a1a4a'; x.direction = 'rtl'; fitText(x, w.he, size * 1.2, size * .5); x.fillText(w.he, cx, cy); }
  else if (p[0] === '#') splat(x, cx, cy, size * .4, p);
  else if (p[0] === '=') { x.font = `700 ${size * (p.length > 2 ? .72 : .9)}px ${TXTF}`; x.lineJoin = 'round'; x.lineWidth = size * .1; x.strokeStyle = '#12306b'; x.fillStyle = '#ffcf33'; x.strokeText(p.slice(1), cx, cy + size * .04); x.fillText(p.slice(1), cx, cy + size * .04); }
  else { x.font = `${size * .8}px ${PICF}`; x.fillText(p, cx, cy + size * .06); }
}
export const picTex = (id, ring = '#ffffff') => paint('p' + id + ring, 384, 384, (x, w) => {
  x.beginPath(); x.arc(192, 192, 184, 0, 7); x.fillStyle = ring; x.fill(); x.beginPath(); x.arc(192, 192, 162, 0, 7); x.fillStyle = '#fffdf6'; x.fill(); drawPic(x, id, 192, 192, 250);
});
export const wordTex = (s, bg = '#fffdf6', fg = '#22124a', edge = '#ffffff') => paint('w' + s + bg + edge, 640, 256, (x, w, h) => {
  x.beginPath(); x.roundRect(8, 8, w - 16, h - 16, 84); x.fillStyle = edge; x.fill(); x.beginPath(); x.roundRect(26, 26, w - 52, h - 52, 68); x.fillStyle = bg; x.fill();
  x.fillStyle = fg; fitText(x, s, w - 110, 140); x.fillText(s, w / 2, h / 2 + 8);
});
export const letterTex = (c, bg, fg = '#ffffff') => paint('l' + c + bg + fg, 160, 160, (x, w) => { x.fillStyle = bg; x.fillRect(0, 0, w, w); x.font = `700 118px ${TXTF}`; x.fillStyle = 'rgba(0,0,0,.18)'; x.fillText(c, 80, 90); x.fillStyle = fg; x.fillText(c, 80, 84); });
export const groundTex = (a, b, n = 60, rep = [4, 40]) => { const t = paint('g' + a + b + n, 256, 256, (x) => { x.fillStyle = a; x.fillRect(0, 0, 256, 256); for (let i = 0; i < n; i++) { x.fillStyle = b; x.globalAlpha = rand(.15, .6); x.beginPath(); x.ellipse(rand(10, 246), rand(10, 246), rand(3, 15), rand(2, 9), rand(0, 3), 0, 7); x.fill(); } }).clone(); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(...rep); t.needsUpdate = true; return t; };

/* A sign that always faces the camera: a picture bubble, or an English word on a plate. */
export function sign(id, asWord, size = 1, ring) {
  const g = new T.Group(), m = flat('#ffffff', { map: asWord ? wordTex(WORDS[id].en, undefined, undefined, ring) : picTex(id, ring), transparent: true, alphaTest: .4, fog: false });
  const p = mesh(geo.plane(), m, { s: asWord ? [size * 1.45, size * .58, 1] : size, cast: false, in: g }); g.face = p; g.word = id; return g;
}

/* ---- particles: one instanced pool, no allocation while playing ---- */
export class Bits {
  constructor(scene, n = 260) {
    this.n = n; this.i = 0; this.m = new T.InstancedMesh(geo.box(), flat('#ffffff'), n); this.m.frustumCulled = false; this.m.castShadow = false;
    this.p = Array.from({ length: n }, () => ({ life: 0, max: 1, x: V(0, -99, 0), v: V(0, 0, 0), s: 0, g: 0, a: rand(0, 6), w: rand(-9, 9) })); this.o = new T.Object3D();
    const c = new T.Color('#fff'); for (let i = 0; i < n; i++) this.m.setColorAt(i, c); scene.add(this.m); this.step(0);
  }
  burst(at, colors, k = 26, { speed = 6, size = .16, g = 11, up = 3, life = .9, bright = 1 } = {}) {
    for (let j = 0; j < (calm ? k / 3 : k); j++) {
      const i = this.i = (this.i + 1) % this.n, q = this.p[i]; q.max = q.life = life * rand(.6, 1.2); q.x.copy(at); q.s = size * rand(.5, 1.4); q.g = g;
      q.v.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize().multiplyScalar(speed * rand(.3, 1)); q.v.y += up; this.m.setColorAt(i, new T.Color(colors[j % colors.length]).multiplyScalar(bright));
    } this.m.instanceColor.needsUpdate = true;
  }
  step(dt) {
    for (let i = 0; i < this.n; i++) { const q = this.p[i], o = this.o; if (q.life > 0) { q.life -= dt; q.v.y -= q.g * dt; q.x.addScaledVector(q.v, dt); q.a += q.w * dt; } o.position.copy(q.x); o.rotation.set(q.a, q.a * .7, 0); o.scale.setScalar(q.life > 0 ? q.s * Math.min(1, q.life / q.max * 2) : 0); o.updateMatrix(); this.m.setMatrixAt(i, o.matrix); }
    this.m.instanceMatrix.needsUpdate = true;
  }
}
export const CONFETTI = ['#ffd21f', '#ff4f9a', '#35d0ff', '#7ee04a', '#ff8a1e', '#b27bff'];

/* A fly: the coin of this world. */
export function fly(scale = 1) {
  const g = new T.Group(); mesh(geo.ball(12), toon('#ffcf33', { emissive: '#8a5a00' }), { s: [.2, .2, .26], in: g }); mesh(geo.ball(10), toon('#3b2a55'), { s: .13, p: [0, .05, .25], in: g });
  g.w = [-1, 1].map(k => mesh(geo.ball(10), flat('#dff6ff', { transparent: true, opacity: .75 }), { s: [.24, .03, .13], p: [k * .22, .17, -.03], cast: false, in: g }));
  g.scale.setScalar(scale); g.tick = t => { g.w.forEach((w, i) => w.rotation.z = (i ? 1 : -1) * (.3 + .6 * Math.sin(t * 45))); }; return g;
}
export function dispose(scene) { scene.traverse(o => { if (o.isInstancedMesh) o.dispose(); if (o.geometry && !Object.values(G).includes(o.geometry)) o.geometry.dispose(); if (o.material) [o.material].flat().forEach(m => m.dispose()); if (o.shadow?.map) o.shadow.map.dispose(); }); for (const t of TX.values()) t.dispose(); /* frees GPU memory; three.js uploads again on next use */ }
