/* Level maker. 10 worlds x 20 levels: 19 mazes and a boss. The same seed always gives the same level.
   Seeds are chosen offline by tools/build.js, which only keeps levels the robot player can finish. */
(function (root) {
  'use strict';
  const WORLDS = ['ענבר', 'אורורה', 'לבה', 'סופה', 'תהום', 'מקדש', 'זוהר', 'צללים', 'ליבה', 'אינסוף'], PER = 20, N = 200;
  const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  // Browsers differ in the last digit of Math.hypot and in how sort() calls back. So: only sqrt here, and never a random number inside a sort.
  const hypot = (x, y) => Math.sqrt(x * x + y * y);
  const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1], SIDE = .17;

  // board outlines: true where there is floor. u and v run from -1 to 1
  const SHAPES = {
    rect: () => 1, cut: (u, v) => Math.abs(u) + Math.abs(v) < 1.62, diamond: (u, v) => Math.abs(u) * .82 + Math.abs(v) * .82 < 1.06, hourglass: (u, v) => Math.abs(u) < .42 + .62 * Math.abs(v),
    cross: (u, v) => Math.abs(u) < .5 || Math.abs(v) < .5, ring: (u, v) => Math.abs(u) > .34 || Math.abs(v) > .4, stairs: (u, v) => Math.abs(u - v * .5) < .78, round: (u, v) => u * u + v * v < 1.22, twin: (u, v) => Math.abs(u) > .2 || Math.abs(v) > .62 || Math.abs(v) < .16, zed: (u, v) => !(v > -.5 && v < -.1 && u < .1) && !(v > .1 && v < .5 && u > -.1)
  };
  // what each of the 19 mazes in a world looks like: [shape, way of building, width, height]
  const PLAN = [['rect', 'maze', 6, 9], ['cut', 'maze', 6, 10], ['rect', 'snake', 6, 10], ['ring', 'maze', 7, 11], ['rect', 'mirror', 7, 11], ['cross', 'maze', 7, 11], ['rect', 'open', 7, 11], ['hourglass', 'maze', 7, 12], ['cut', 'mirror', 7, 12], ['stairs', 'maze', 8, 12],
    ['round', 'maze', 7, 12], ['rect', 'spiral', 7, 11], ['zed', 'maze', 8, 13], ['twin', 'mirror', 8, 13], ['rect', 'open', 7, 12], ['diamond', 'maze', 9, 14], ['rect', 'snake', 8, 13], ['ring', 'mirror', 9, 14], ['round', 'maze', 9, 15]];

  const EASY = [['rect', 'maze', 5, 7], ['rect', 'maze', 5, 8], ['rect', 'snake', 5, 8]]; // the first steps

  /* How much of everything goes in. n is the level inside the world, w the world. */
  function recipe(w, n) {
    const k = n / 18, r = { holes: Math.round(1 + w * .45 + k * 7), dead: .35 + .05 * w, braid: .25, ice: 0, crumble: 0, vents: 0, wind: 0, pads: 0, portals: 0, gates: 0, doors: 0, bumpers: 0, spinners: 0, magnets: 0, patrols: 0, boosts: 0, dark: 0 };
    const some = (a, b) => Math.round(a + (b - a) * k), alt = i => (n + i) % 3 === 0;
    [() => { r.holes = Math.round(k * 9); if (n > 8 && n % 3 === 0) r.gates = 1; },
     () => { r.ice = some(2, 6); if (n > 7 && alt(1)) r.boosts = 1; },
     () => { r.crumble = some(2, 9); if (n > 3) r.vents = some(1, 5); if (n > 12 && alt(0)) r.ice = 1; },
     () => { r.wind = some(1, 4); if (n > 2) r.pads = some(1, 2); if (n > 10 && alt(1)) r.crumble = 3; },
     () => { r.portals = some(1, 3); if (n > 8 && alt(0)) r.ice = 3; if (n > 8 && alt(2)) r.wind = 2; },
     () => { r.gates = n > 9 ? 2 : 1; if (n > 2) r.doors = some(1, 4); if (n > 12 && alt(1)) r.portals = 1; },
     () => { r.bumpers = some(1, 3); if (n > 1) r.boosts = some(1, 3); r.braid = .8; if (n > 10 && alt(0)) r.gates = 1; if (n > 10 && alt(1)) r.pads = 1; },
     () => { r.dark = 1; if (n > 2) r.patrols = some(1, 3); if (n > 6 && alt(1)) r.doors = 2; if (n > 11 && alt(2)) r.gates = 1; },
     () => { r.spinners = some(1, 2); r.doors = some(1, 4); if (n > 7 && alt(0)) r.vents = 3; if (n > 9 && alt(1)) r.patrols = 1; },
     () => { r.magnets = some(1, 3); const mix = ['ice', 'crumble', 'vents', 'wind', 'pads', 'portals', 'gates', 'doors', 'bumpers', 'boosts']; for (let i = 0; i < 1 + n / 6; i++) { const m = mix[(n * 3 + i * 7) % mix.length]; r[m] += m === 'ice' || m === 'crumble' ? 4 : m === 'portals' || m === 'gates' || m === 'pads' || m === 'bumpers' ? 1 : 2; } if (n % 6 === 5) r.dark = 1; }][w]();
    return r;
  }

  function blank(w, h) { return { w, h, mask: new Uint8Array(w * h), vw: new Uint8Array((w + 1) * h), hw: new Uint8Array(w * (h + 1)), ice: new Uint8Array(w * h), start: null, goal: null, check: null, holes: [], stars: [], coins: [], lamps: [], crumble: [], vents: [], wind: [], portals: [], pads: [], gates: [], doors: [], spinners: [], bumpers: [], magnets: [], patrols: [], boosts: [] }; }
  // side d of cell c: 0 right, 1 down, 2 left, 3 up
  const wallRef = (m, c, d) => { const x = c % m.w, y = c / m.w | 0; return d === 0 ? [m.vw, x + 1 + y * (m.w + 1)] : d === 2 ? [m.vw, x + y * (m.w + 1)] : d === 1 ? [m.hw, x + (y + 1) * m.w] : [m.hw, x + y * m.w]; };
  const walled = (m, c, d) => { const r = wallRef(m, c, d); return r[0][r[1]]; }, setWall = (m, c, d, v) => { const r = wallRef(m, c, d); r[0][r[1]] = v; };
  const step = (m, c, d) => { const x = c % m.w + DX[d], y = (c / m.w | 0) + DY[d]; return x < 0 || y < 0 || x >= m.w || y >= m.h || !m.mask[x + y * m.w] ? -1 : x + y * m.w; };
  const mid = (m, c) => [c % m.w + .5, (c / m.w | 0) + .5];

  // cells from which target can be reached, following one-way strips, launchers and portals. shut: treat gates as walls
  function reachBack(m, target, shut) {
    const W = m.w, id = p => (p[0] | 0) + (p[1] | 0) * W, one = new Map(m.boosts.map(b => [id([b.x, b.y]), b])), into = new Map(), add = (a, b) => { if (!into.has(b)) into.set(b, []); into.get(b).push(a); }, seen = new Uint8Array(W * m.h), q = [target]; seen[target] = 1;
    for (const p of m.portals) { add(id(p[0]), id(p[1])); add(id(p[1]), id(p[0])); } for (const p of m.pads) add(id([p.x, p.y]), id([p.tx, p.ty]));
    const jumps = new Set(m.pads.map(p => id([p.x, p.y]))), gated = (c, d) => shut && m.gates.some(g => { const x = (g.x0 + g.x1) / 2, y = (g.y0 + g.y1) / 2; return Math.abs(c % W + .5 + DX[d] * .5 - x) < .1 && Math.abs((c / W | 0) + .5 + DY[d] * .5 - y) < .1; });
    while (q.length) { const c = q.pop(); for (const a of into.get(c) || []) if (!seen[a]) { seen[a] = 1; q.push(a); } for (let d = 0; d < 4; d++) { const e = step(m, c, d); if (e < 0 || seen[e] || walled(m, c, d) || jumps.has(e) || gated(c, d)) continue; const mv = b => b && -(DX[d] * b.dx + DY[d] * b.dy) < -.1; if (mv(one.get(c)) || mv(one.get(e))) continue; seen[e] = 1; q.push(e); } }
    return seen;
  }
  const trapFree = m => { const id = p => (p[0] | 0) + (p[1] | 0) * m.w, back = reachBack(m, id(m.goal)); for (let c = 0; c < m.w * m.h; c++) if (m.mask[c] && !back[c]) return false; return true; };

  function make(o) { // o: {w, n, seed} for a level of the game, or {plan, recipe, seed}
    const rnd = rng(o.seed), pl = o.plan || (o.w === 0 && EASY[o.n]) || PLAN[o.n], rc = o.recipe || recipe(o.w, o.n), [shape, build, W, Hh] = pl, m = blank(W, Hh), int = n => rnd() * n | 0, shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = int(i + 1);[a[i], a[j]] = [a[j], a[i]]; } return a; };
    m.world = o.w; m.dark = !!rc.dark; m.rubber = o.w === 6 ? .62 : .42;
    for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) m.mask[x + y * W] = SHAPES[shape]((x + .5) / W * 2 - 1, (y + .5) / Hh * 2 - 1) ? 1 : 0;
    const cells = []; for (let c = 0; c < W * Hh; c++) if (m.mask[c]) cells.push(c); for (const c of cells) for (let d = 0; d < 4; d++) setWall(m, c, d, 1);
    const used = new Uint8Array(W * Hh), rooms = []; // used: this cell already has something in it

    // open rooms first, because spinners, bumpers and magnets need space
    const room = (rw, rh, tag) => { for (let t = 0; t < 80; t++) { const x = int(W - rw + 1), y = 1 + int(Hh - rh - 1), l = []; for (let j = 0; j < rh; j++) for (let i = 0; i < rw; i++) l.push(x + i + (y + j) * W); if (l.some(c => !m.mask[c] || used[c])) continue; for (const c of l) used[c] = 2; for (let j = 0; j < rh; j++) for (let i = 0; i < rw; i++) { const c = x + i + (y + j) * W; if (i < rw - 1) setWall(m, c, 0, 0); if (j < rh - 1) setWall(m, c, 1, 0); } rooms.push({ x, y, w: rw, h: rh, tag, cells: l }); return true; } return false; };
    for (let i = 0; i < rc.spinners; i++) room(2, 2, 'spin'); for (let i = 0; i < rc.bumpers; i++) room(int(2) ? 3 : 2, 2, 'bump') || room(2, 2, 'bump'); for (let i = 0; i < rc.magnets; i++) room(3, 3, 'mag') || room(2, 2, 'mag'); for (let i = 0; i < rc.patrols; i++) room(3, 2, 'pat') || room(2, 3, 'pat');
    if (build === 'open') { for (let i = 0; i < 3; i++) room(3, 2, 'open'); } else if (rnd() < .4) room(2, 2, 'open');

    // carve
    const seen = new Uint8Array(W * Hh), stack = []; const visit = c => { if (seen[c]) return; seen[c] = 1; stack.push(c); for (let d = 0; d < 4; d++) { const e = step(m, c, d); if (e >= 0 && !walled(m, c, d)) visit(e); } };
    const mx = c => (W - 1 - c % W) + (c / W | 0) * W; let last = -1;
    const order = c => { let l = shuffle([0, 1, 2, 3]); if (build === 'snake') { const k = [0, 1, 2, 3].map(d => d % 2 + (rnd() < .3 ? rnd() * 2.4 - 1.2 : 0)); l.sort((a, b) => k[a] - k[b]); } if (build === 'spiral' && last >= 0) l.sort((a, b) => (b === last) - (a === last)); return l; };
    const first = build === 'spiral' ? cells[0] : cells[int(cells.length)]; visit(first);
    while (stack.length) { const i = rnd() < .88 ? stack.length - 1 : int(stack.length), c = stack[i]; let go = false; for (const d of order(c)) { const e = step(m, c, d); if (e < 0 || seen[e]) continue; if (build === 'mirror' && rnd() < .15) continue; setWall(m, c, d, 0); last = d; visit(e); go = true; break; } if (!go && !order(c).some(d => { const e = step(m, c, d); return e >= 0 && !seen[e]; })) stack.splice(i, 1); }
    if (build === 'mirror') { // copy the left half to the right half, then make sure that both are joined
      for (const c of cells) { const x = c % W; if (x < W / 2 - (W % 2 ? 0 : 0)) for (let d = 0; d < 4; d++) if (m.mask[mx(c)] && !(d === 0 && x === (W - 1) / 2)) setWall(m, mx(c), d === 0 ? 2 : d === 2 ? 0 : d, walled(m, c, d)); }
      for (const r of rooms) { for (const c of r.cells) for (const [d, ok] of [[0, r.cells.includes(c + 1)], [1, r.cells.includes(c + W)]]) if (ok) setWall(m, c, d, 0); } m.mirror = 1;
    }
    const comp = () => { const id = new Int32Array(W * Hh).fill(-1); let n = 0; for (const s of cells) if (id[s] < 0) { const q = [s]; id[s] = n; while (q.length) { const c = q.pop(); for (let d = 0; d < 4; d++) { const e = step(m, c, d); if (e >= 0 && id[e] < 0 && !walled(m, c, d)) { id[e] = n; q.push(e); } } } n++; } return { id, n }; };
    for (let g = 0; g < 200; g++) { const { id, n } = comp(); if (n === 1) break; const l = []; for (const c of cells) for (let d = 0; d < 2; d++) { const e = step(m, c, d); if (e >= 0 && id[e] !== id[c]) l.push([c, d]); } if (!l.length) return null; const [c, d] = l[int(l.length)]; setWall(m, c, d, 0); if (build === 'mirror' && d === 1 && m.mask[mx(c)] && step(m, mx(c), 1) >= 0) setWall(m, mx(c), 1, 0); }

    const dist = (from, gate) => { const D = new Int32Array(W * Hh).fill(-1), q = [from]; D[from] = 0; for (let i = 0; i < q.length; i++) { const c = q[i]; for (let d = 0; d < 4; d++) { const e = step(m, c, d); if (e >= 0 && D[e] < 0 && !walled(m, c, d)) { D[e] = D[c] + 1; q.push(e); } } } return D; };
    // start low, goal high, as far apart as the maze allows
    const free = c => !used[c]; const low = cells.filter(c => (c / W | 0) >= Hh - 2 && free(c)); if (!low.length) return null;
    let S = -1, E = -1, bestD = -1; for (const s of low) { const D = dist(s); for (const c of cells) if ((c / W | 0) <= (build === 'spiral' ? Hh * .6 : 1) && free(c) && D[c] > bestD) { bestD = D[c]; S = s; E = c; } } if (S < 0) return null; used[S] = used[E] = 1; m.start = mid(m, S); m.goal = mid(m, E);
    const route = () => { const D = dist(E), p = [S]; if (D[S] < 0) return null; let c = S; while (c !== E) { for (let d = 0; d < 4; d++) { const e = step(m, c, d); if (e >= 0 && !walled(m, c, d) && D[e] === D[c] - 1) { c = e; p.push(e); break; } } } return p; };
    let path = route(); const pathDir = (i) => { for (let d = 0; d < 4; d++) if (step(m, path[i], d) === path[i + 1]) return d; return 0; };
    const opens = c => [0, 1, 2, 3].filter(d => step(m, c, d) >= 0 && !walled(m, c, d)), straight = c => { const o = opens(c); return o.length === 2 && (o[0] + 2) % 4 === o[1] ? o[0] : -1; };

    // cut the maze in two on the way to the goal, so that you must use the portal, the launcher or the key
    const cuts = []; const cut = (lo, hi) => { for (let t = 0; t < 40; t++) { const i = Math.max(1, Math.min(path.length - 3, Math.round((lo + rnd() * (hi - lo)) * path.length))), a = path[i], b = path[i + 1]; if (used[a] === 2 && used[b] === 2) continue; const d = pathDir(i); setWall(m, a, d, 1); const D = dist(S); if (D[E] >= 0) { setWall(m, a, d, 0); continue; } const side = c => D[c] >= 0; cuts.push({ a, b, d }); return { a, b, d, side, D }; } return null; };
    const deadEnds = () => cells.filter(c => opens(c).length === 1 && free(c));
    let must = rc.portals ? 'portal' : rc.pads && rnd() < .55 ? 'pad' : ''; const spot = (test, near) => { const l = shuffle(cells.filter(c => free(c) && test(c))), dead = l.filter(c => opens(c).length === 1); return (dead.length ? dead : l)[0]; };
    for (let g = 0; g < rc.gates; g++) { const k = cut(g ? .15 : .45, g ? .4 : .85); if (!k) { if (!g) return null; break; } const D = k.D, l = cells.filter(c => free(c) && D[c] > 1).sort((p, q) => D[q] - D[p]); if (!l.length) return null; const key = l[int(Math.min(4, l.length))]; used[key] = 1; setWall(m, k.a, k.d, 0); const [ax, ay] = mid(m, k.a), x = ax + DX[k.d] * .5, y = ay + DY[k.d] * .5; m.gates.push({ x0: x - (k.d % 2 ? .5 - T7 : .05), x1: x + (k.d % 2 ? .5 - T7 : .05), y0: y - (k.d % 2 ? .05 : .5 - T7), y1: y + (k.d % 2 ? .05 : .5 - T7), kx: mid(m, key)[0], ky: mid(m, key)[1], c: g }); if (!used[k.a]) used[k.a] = 3; if (!used[k.b]) used[k.b] = 3; }
    const portal = (a, b) => { used[a] = used[b] = 1; m.portals.push([mid(m, a), mid(m, b)]); };
    if (must === 'portal' && !m.gates.length) { const k = cut(.35, .7); if (k) { const a = spot(k.side), b = spot(c => !k.side(c)); if (a === undefined || b === undefined) return null; portal(a, b); } }
    const D0 = dist(S); for (let i = m.portals.length; i < rc.portals; i++) { const a = spot(c => D0[c] > 2), b = a === undefined ? a : spot(c => c !== a && Math.abs(c % W - a % W) + Math.abs((c / W | 0) - (a / W | 0)) > 4 && (D0[c] >= 0) === (D0[a] >= 0)); if (b === undefined) break; portal(a, b); }
    const padAt = (a, b) => { const p = mid(m, a), q = mid(m, b); used[a] = 1; used[b] = 1; m.pads.push({ x: p[0], y: p[1], tx: q[0], ty: q[1] }); };
    const hops = test => { const l = []; for (const c of cells) if (free(c)) for (let d = 0; d < 4; d++) { const e = step(m, c, d), f = e < 0 ? -1 : step(m, e, d); if (f >= 0 && free(f) && walled(m, c, d) | walled(m, e, d) && test(c, f)) l.push([c, f]); } return shuffle(l).sort((p, q) => (opens(p[0]).length > 1) - (opens(q[0]).length > 1)); };
    if (must === 'pad' && !m.gates.length && !m.portals.length) { const k = cut(.3, .75); if (k) { const a = hops((c, f) => k.side(c) && !k.side(f) && opens(f).length)[0]; if (!a) setWall(m, k.a, k.d, 0); else { padAt(a[0], a[1]); const b = hops((c, f) => !k.side(c) && k.side(f))[0]; if (b) padAt(b[0], b[1]); else { setWall(m, k.a, k.d, 0); used[k.a] = used[k.a] || 3; } } } }
    { const D1 = dist(S); for (let i = m.pads.length; i < rc.pads; i++) { const l = hops((c, f) => D1[f] - D1[c] > 5); if (l.length) padAt(l[0][0], l[0][1]); } }
    { const side = new Int32Array(W * Hh).fill(-1); let n = 0; for (const c of cells) if (side[c] < 0) { const b = [c]; side[c] = n; while (b.length) { const q = b.pop(); for (let d = 0; d < 4; d++) { const e = step(m, q, d); if (e < 0 || side[e] >= 0 || walled(m, q, d)) continue; const x = q % W + .5 + DX[d] * .5, y = (q / W | 0) + .5 + DY[d] * .5; if (m.gates.some(g => Math.abs((g.x0 + g.x1) / 2 - x) < .1 && Math.abs((g.y0 + g.y1) / 2 - y) < .1)) continue; side[e] = n; b.push(e); } } n++; }
      for (const c of shuffle(cells.slice())) if (opens(c).length === 1 && !used[c] && rnd() < rc.braid) { const l = [0, 1, 2, 3].filter(d => { const e = step(m, c, d); return e >= 0 && walled(m, c, d) && side[e] === side[c]; }); if (l.length) setWall(m, c, l[int(l.length)], 0); } }
    path = null; const reach = dist(S); if (reach[E] >= 0) path = route(); path = path || []; const on = new Uint8Array(W * Hh); for (const c of path) on[c] = 1; const mark = c => mid(m, c);

    // what lives in the rooms
    for (const r of rooms) {
      const cx = r.x + r.w / 2, cy = r.y + r.h / 2; if (r.tag === 'spin') { m.spinners.push({ x: cx, y: cy, len: 1.26, sp: (1.3 + rnd() * .9) * (int(2) ? 1 : -1), a0: rnd() * 6 }); }
      else if (r.tag === 'bump') { if (r.w === 3) { m.bumpers.push({ x: cx - .72, y: cy, r: .26 }, { x: cx + .72, y: cy, r: .26 }); } else m.bumpers.push({ x: cx, y: cy, r: .28 }); }
      else if (r.tag === 'mag') { const push = m.magnets.length % 2 === 1; m.magnets.push({ x: cx, y: cy, r: r.w / 2 + .1, f: push ? -9 : 7 }); if (!push) m.holes.push([cx - (r.w === 2 ? .3 : 0), cy - (r.w === 2 ? .3 : 0)]); else m.bumpers.push({ x: cx, y: cy, r: .2 }); }
      else if (r.tag === 'pat') { const wide = r.w > r.h, off = .5 + int(2); m.patrols.push(wide ? { ax: r.x + .5, ay: r.y + off, bx: r.x + r.w - .5, by: r.y + off, per: 3.4 + rnd(), ph: rnd() * 3 } : { ax: r.x + off, ay: r.y + .5, bx: r.x + off, by: r.y + r.h - .5, per: 3.4 + rnd(), ph: rnd() * 3 }); }
      else if (rc.holes) { const l = []; for (let y = 1; y < r.h; y++) for (let x = 1; x < r.w; x++) l.push([r.x + x, r.y + y]); m.holes.push(...shuffle(l).slice(0, 1 + (rc.holes > 5 ? 1 : 0))); } // on the crossing, so there is floor all the way round
    }

    // stars: three corners of the maze that you would not pass anyway
    const D2 = dist(S), all = m.portals.length || m.pads.length || m.gates.length; const starAt = []; const cand = cells.filter(c => free(c) && !on[c]); for (let i = 0; i < 3; i++) { let b = -1, bs = -1; for (const c of cand) { if (used[c]) continue; const p = mid(m, c); let s = opens(c).length === 1 ? 3 : 0; let dd = 9; for (const q of starAt.concat([m.start, m.goal])) dd = Math.min(dd, hypot(p[0] - q[0], p[1] - q[1])); s += dd * 1.3 + rnd() * 2; if (s > bs) { bs = s; b = c; } } if (b < 0) { const l = cells.filter(free); if (!l.length) return null; b = l[int(l.length)]; } used[b] = 1; starAt.push(mid(m, b)); } m.stars = starAt;

    // timed doors, wind, fire, ice and falling tiles go on the corridors
    const cor = shuffle(cells.filter(c => free(c) && straight(c) >= 0)), pcor = cor.filter(c => on[c]).concat(cor.filter(c => !on[c])); const take = test => { const i = pcor.findIndex(c => free(c) && test(c)); if (i < 0) return -1; const c = pcor[i]; used[c] = 1; return c; };
    const away = c => { const p = mid(m, c); return hypot(p[0] - m.start[0], p[1] - m.start[1]) > 1.8; };
    for (let i = 0; i < rc.doors; i++) { const c = take(away); if (c < 0) break; const [x, y] = mark(c), v = straight(c) % 2; m.doors.push({ x0: x - (v ? .43 : .12), x1: x + (v ? .43 : .12), y0: y - (v ? .12 : .43), y1: y + (v ? .12 : .43), per: 2.6 + rnd() * 1.2, ph: rnd() * 3, up: .5 }); }
    for (let i = 0; i < rc.vents; i++) { const c = take(away); if (c < 0) break; const [x, y] = mark(c); m.vents.push({ x, y, per: 2.8 + rnd() * .8, on: 1, ph: rnd() * 3 }); }
    let tries = 0; for (let i = 0; i < rc.boosts; i++) { const c = take(c => { const d = straight(c); return away(c) && [d, (d + 2) % 4].some(k => { const e = step(m, c, k), f = e < 0 ? -1 : step(m, e, k); return f >= 0 && !walled(m, e, k) && !used[e]; }); }); if (c < 0) break; const s = straight(c), dir = [s, (s + 2) % 4].find(k => { const e = step(m, c, k), f = e < 0 ? -1 : step(m, e, k); return f >= 0 && !walled(m, e, k) && !used[e]; }), [x, y] = mark(c); m.boosts.push({ x, y, dx: DX[dir], dy: DY[dir] }); if (trapFree(m)) used[step(m, c, dir)] = 1; else { m.boosts[m.boosts.length - 1].dx *= -1; m.boosts[m.boosts.length - 1].dy *= -1; const f = step(m, c, (dir + 2) % 4); if (trapFree(m) && f >= 0 && !walled(m, f, (dir + 2) % 4) && !used[f]) used[f] = 1; else { m.boosts.pop(); tries++ < 14 && i--; } } }
    for (let i = 0; i < rc.wind; i++) { let c = take(c => away(c)); if (c < 0) break; const d = straight(c), run = [c]; for (const k of [d, (d + 2) % 4]) { let e = c; for (let j = 0; j < 3; j++) { if (walled(m, e, k)) break; e = step(m, e, k); if (e < 0 || !free(e)) break; run.push(e); used[e] = 3; } } const xs = run.map(c => c % W), ys = run.map(c => c / W | 0), s = int(2) ? 1 : -1; m.wind.push({ x0: Math.min(...xs), x1: Math.max(...xs) + 1, y0: Math.min(...ys), y1: Math.max(...ys) + 1, dx: d % 2 ? 0 : s, dy: d % 2 ? s : 0, a: 3.2 + rnd() * 2.4, gust: rnd() * 6 }); }
    for (let i = 0; i < rc.crumble; i++) { const c = take(away); if (c < 0) break; m.crumble.push([c % W, c / W | 0]); }
    for (let i = 0; i < rc.ice; i++) { const s = cells[int(cells.length)], q = [s]; let n = 0; const max = 3 + int(4), was = new Set(); while (q.length && n < max) { const c = q.shift(); if (was.has(c) || c === S) continue; was.add(c); m.ice[c] = 1; n++; for (const d of shuffle(opens(c))) q.push(step(m, c, d)); } }

    // holes: against a wall, so there is always a safe line on the other side
    const okHole = c => { const p = mid(m, c); return free(c) && away(c) && !m.crumble.some(k => k[0] + k[1] * W === c) && !m.holes.some(h => hypot(h[0] - p[0], h[1] - p[1]) < 1.02); }; let left = rc.holes - m.holes.length;
    for (const c of shuffle(cells.slice())) { if (left <= 0) break; if (!okHole(c)) continue; const o = opens(c), [x, y] = mid(m, c); if (o.length === 1 && rnd() < rc.dead) { m.holes.push([x, y]); used[c] = 1; left--; continue; } if (o.length === 1 || o.length === 4) continue; const w = [0, 1, 2, 3].filter(d => !o.includes(d)); let hx = 0, hy = 0; if (o.length === 2 && straight(c) < 0) for (const d of w) { hx += DX[d]; hy += DY[d]; } else { const d = w[int(w.length)]; hx = DX[d]; hy = DY[d]; } m.holes.push([x + hx * SIDE, y + hy * SIDE]); used[c] = 1; left--; }

    if (cells.length > 85) { const i = Math.round(path.length * .5); let c = path.length ? path.slice(Math.max(1, i - 4), i + 5).find(free) : undefined; if (c === undefined) c = cells.filter(c => free(c) && D2[c] > 3)[0]; if (c !== undefined) { used[c] = 1; m.check = mid(m, c); } }
    if (m.dark) { const l = shuffle(cells.filter(free)); for (const c of l) { const p = mid(m, c); if (m.lamps.length < 5 && opens(c).length < 4 && !m.lamps.concat([m.start]).some(q => hypot(q[0] - p[0], q[1] - p[1]) < 3)) { const w = [0, 1, 2, 3].filter(d => !opens(c).includes(d)); if (!w.length) continue; m.lamps.push([p[0] + DX[w[0]] * .5, p[1] + DY[w[0]] * .5]); } } }
    const branch = cells.filter(c => (free(c) || used[c] === 3) && !m.holes.some(h => (h[0] | 0) + (h[1] | 0) * W === c)); const want = Math.min(26, Math.round(cells.length * .28)); let c0 = shuffle(branch.slice()), n = 0; const got = new Set(); while (n < want && c0.length) { let c = c0.pop(); for (let j = 0; j < 4 && c >= 0 && n < want; j++) { if (got.has(c) || !branch.includes(c)) break; got.add(c); m.coins.push(mid(m, c)); n++; const o = opens(c).map(d => step(m, c, d)).filter(e => !got.has(e)); c = o.length ? o[int(o.length)] : -1; } }
    if (!trapFree(m)) return null; m.cells = cells.length; m.len = path.length; return m;
  }
  const T7 = .07;

  function arena(w) { // boss: an open floor, its own hazards, and the monster on the far side
    const W = 7, Hh = 11, m = blank(W, Hh); m.world = w; m.dark = w === 7; m.rubber = .5; for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) m.mask[x + y * W] = (x === 0 || x === W - 1) && (y === 0 || y === Hh - 1) ? 0 : 1;
    for (let c = 0; c < W * Hh; c++) if (m.mask[c]) for (let d = 0; d < 4; d++) if (step(m, c, d) < 0) setWall(m, c, d, 1);
    m.start = [3.5, 9.5]; m.boss = { w }; const H = (...l) => { for (const [x, y] of l) m.holes.push([x, y], [W - x, y]); };
    [() => H([1.5, 6.5]), () => { m.ice.fill(1); }, () => { H([.6, 5.5]); for (const [x, y] of [[2, 6], [4, 6], [3, 8]]) m.crumble.push([x, y]); }, () => { H([1.6, 7.5]); m.wind.push({ x0: 0, x1: 7, y0: 4, y1: 10, dx: 1, dy: 0, a: 3, gust: 1, swing: 1 }); }, () => { m.portals.push([[.9, 8.5], [6.1, 4.5]]); H([1.5, 6.4]); },
     () => { m.spinners.push({ x: 3.5, y: 6.7, len: 2.2, sp: 1.1, a0: 0 }); H([.6, 7.5]); }, () => { m.bumpers.push({ x: 1.7, y: 6.6, r: .3 }, { x: 5.3, y: 6.6, r: .3 }, { x: 3.5, y: 7.6, r: .26 }); }, () => { H([1.5, 7.5], [2.6, 5.6]); m.lamps.push([.5, 5], [6.5, 5], [2, 10.6], [5, 10.6]); }, () => { m.doors.push({ x0: 1.2, x1: 2.6, y0: 6.4, y1: 6.7, per: 3, ph: 0, up: .5 }, { x0: 4.4, x1: 5.8, y0: 6.4, y1: 6.7, per: 3, ph: 1.5, up: .5 }); }, () => { m.magnets.push({ x: 1.6, y: 7, r: 1.4, f: 6 }, { x: 5.4, y: 7, r: 1.4, f: 6 }); m.holes.push([1.6, 7], [5.4, 7]); }][w]();
    return m;
  }

  const SEEDS = root.LEVEL_SEEDS || { main: [], extra: [] };
  const Levels = root.Levels = { WORLDS, PER, N, PLAN, recipe, make, arena, rng, SHAPES,
    get(i) { const w = i / PER | 0, n = i % PER; if (n === PER - 1) return Object.assign(arena(w), { id: i, par: 0 }); const s = Levels.seeds.main[i] || [1, 40], m = make({ w, n, seed: s[0] }); m.id = i; m.par = s[1]; return m; },
    // the daily maze and the endless run take any world and any size
    remix(w, n, seed) { return make({ w, n, seed }); }, seeds: SEEDS };
})(typeof window !== 'undefined' ? window : globalThis);
