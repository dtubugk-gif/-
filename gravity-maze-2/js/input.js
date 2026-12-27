/* Tilt, finger, keyboard and gamepad. All of them end as one lean: x to the right, y towards you.
   Tilt is direct: no automatic correction, ever. "Level" moves only when the player presses the button. */
(function (root) {
  'use strict';
  const { MAX, clamp } = root.K, D = Math.PI / 180;
  const I = root.Input = { mode: 'tilt', sens: 1, flat: [32, 0], live: false, raw: [32, 0], x: 0, y: 0, stick: null, onstick: null };
  // which way is down, as the phone feels it
  const down = (b, g) => { b *= D; g *= D; return [Math.cos(b) * Math.sin(g), -Math.sin(b), -Math.cos(b) * Math.cos(g)]; };
  // lean of (beta, gamma) measured from the player's own "level". Works lying down, sitting, or with the phone upright.
  I.lean = (beta, gamma, flat) => {
    const a = down(flat[0], flat[1]), d = down(beta, gamma), c = -a[2], ax = [-a[1], a[0]], s = Math.hypot(ax[0], ax[1]); let x = d[0], y = d[1]; // turn a onto (0,0,-1) and take d along
    if (s > 1e-6) { const u = ax[0] / s, v = ax[1] / s, dot = u * d[0] + v * d[1], cx = v * d[2], cy = -u * d[2]; x = d[0] * c + cx * s + u * dot * (1 - c); y = d[1] * c + cy * s + v * dot * (1 - c); }
    return [x, -y];
  };
  const turn = (x, y) => { const o = (root.screen && screen.orientation && screen.orientation.angle) || root.orientation || 0; return o === 90 ? [y, -x] : o === -90 || o === 270 ? [-y, x] : o === 180 ? [-x, -y] : [x, y]; };
  let last = 0, tx = 0, ty = 0; const keys = {};
  function onOrient(e) { if (e.beta === null || e.gamma === null || e.beta === undefined) return; I.live = true; last = performance.now(); I.raw = [e.beta, e.gamma]; const l = I.lean(e.beta, e.gamma, I.flat);[tx, ty] = turn(l[0], l[1]); }
  const perm = root.claude && claude.use ? Promise.resolve(claude.use('permissions')).catch(() => null) : null; // asked for early, so the first tap does not wait
  let bound = false; I.fresh = () => I.live && performance.now() - last < 4000;
  // must be called from a tap. Resolves to true when the phone really sends its tilt.
  I.start = async () => {
    try {
      if (perm) { const p = await Promise.race([perm, new Promise(r => setTimeout(r, 1500))]); if (p && p.request) { try { const st = p.state ? await p.state('motion') : ''; if (st === 'unavailable') return false; if (st !== 'granted') { I.asking && I.asking(); await p.request(['motion']); } } catch (e) { /* refused */ } } }
      if (typeof DeviceOrientationEvent === 'undefined') return false; if (DeviceOrientationEvent.requestPermission && !I.live) { await DeviceOrientationEvent.requestPermission().catch(() => ''); } // whatever it answers, what counts is whether tilt arrives
    } catch (e) { return false; }
    if (!bound) { bound = true; root.addEventListener('deviceorientation', onOrient); }
    for (let i = 0; i < 14 && !I.fresh(); i++) await new Promise(r => setTimeout(r, 50)); return I.fresh();
  };
  I.level = () => { I.flat = I.raw.slice(); tx = ty = 0; };
  I.bubble = () => [tx, ty];

  const KX = { ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1 }, KY = { ArrowUp: -1, KeyW: -1, ArrowDown: 1, KeyS: 1 };
  root.addEventListener('keydown', e => { if ((e.code in KX || e.code in KY) && I.playing) { keys[e.code] = 1; e.preventDefault(); } }); root.addEventListener('keyup', e => { delete keys[e.code]; }); root.addEventListener('blur', () => { for (const k in keys) delete keys[k]; I.drop(); });
  let id = null; I.drop = () => { id = null; I.stick = null; if (I.onstick) I.onstick(null); };
  I.bind = el => { // a stick that starts wherever the finger lands
    el.addEventListener('pointerdown', e => { if (!I.playing || id !== null || (I.mode === 'tilt' && I.fresh())) return; id = e.pointerId; try { el.setPointerCapture(id); } catch (x) { /* gone */ } I.stick = { ox: e.clientX, oy: e.clientY, x: 0, y: 0 }; if (I.onstick) I.onstick(I.stick); });
    el.addEventListener('pointermove', e => { if (e.pointerId !== id || !I.stick) return; const s = I.stick, r = 62; let x = e.clientX - s.ox, y = e.clientY - s.oy; const l = Math.hypot(x, y); if (l > r * 1.25) { s.ox += x * (1 - r * 1.25 / l); s.oy += y * (1 - r * 1.25 / l); x *= r * 1.25 / l; y *= r * 1.25 / l; } const q = Math.min(1, l / r), k = l > 3 ? Math.pow(q, 1.25) / (l || 1) * Math.min(l, 1e9) / Math.max(1e-6, Math.hypot(x, y)) : 0; s.x = x * k; s.y = y * k; if (I.onstick) I.onstick(s, x, y); });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(t, e => { if (e.pointerId === id) I.drop(); });
  };
  I.read = dt => {
    let x = 0, y = 0, k = 1 - Math.exp(-dt * 45), kx = 0, ky = 0; for (const c in keys) { kx += KX[c] || 0; ky += KY[c] || 0; }
    const pad = root.navigator && navigator.getGamepads && Array.from(navigator.getGamepads()).find(Boolean); if (pad && Math.hypot(pad.axes[0], pad.axes[1]) > .15) { kx = pad.axes[0]; ky = pad.axes[1]; }
    if (I.stick) { x = I.stick.x * MAX * .8 * I.sens; y = I.stick.y * MAX * .8 * I.sens; k = 1 - Math.exp(-dt * 30); } else if (kx || ky) { const l = Math.max(1, Math.hypot(kx, ky)); x = kx / l * MAX * .62; y = ky / l * MAX * .62; k = 1 - Math.exp(-dt * 14); } else if (I.mode === 'tilt' && I.fresh()) { x = tx * 1.2 * I.sens; y = ty * 1.2 * I.sens; }
    const l = Math.hypot(x, y); if (l > MAX) { x *= MAX / l; y *= MAX / l; } I.x += (x - I.x) * k; I.y += (y - I.y) * k; I.x = clamp(I.x, -MAX, MAX); I.y = clamp(I.y, -MAX, MAX); return [I.x, I.y];
  };
})(window);
