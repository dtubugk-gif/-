/* Glassfall engine: towers, marble rules, solver and puzzle generator.
   Pure logic with no DOM, so the page, a Web Worker and the Node tests all load this same file.

   Directions: 0 = +x, 1 = +z, 2 = -x, 3 = -z. A face is 'T' (top) or the direction it looks towards.
   A tower is a list of cells from the bottom up. Each cell is a letter plus the direction it faces:
     I  shaft      top -> bottom
     C  chute      top -> front
     F  funnel     top or back -> front
     D  drain      front -> bottom
     E  window     top or front -> bottom
     T  tunnel     front <-> back
     L  bend       front <-> right
     Y  switch     top -> front, then back, then front ... (flips after every marble)
     H  spring     top -> leaps two squares forward and can land one level higher
     X  solid block
     G  goal       top or any side */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Engine = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DX = [1, 0, -1, 0], DZ = [0, 1, 0, -1];

  // id: [cells bottom to top, colour index, name]
  const PIECES = {
    // one cell
    wedge:   [['C0'], 0, 'Wedge'],
    relay:   [['F0'], 6, 'Relay'],
    ring:    [['I0'], 8, 'Collar'],
    // two cells
    step:    [['X0', 'C0'], 1, 'Step'],
    slide:   [['C0', 'I0'], 2, 'Slide'],
    arch:    [['T0', 'C1'], 3, 'Arch'],
    pocket:  [['C2', 'D0'], 4, 'Pocket'],
    dogleg:  [['C1', 'D0'], 5, 'Dogleg'],
    corner:  [['L0', 'C3'], 6, 'Corner'],
    porch:   [['C0', 'E2'], 7, 'Porch'],
    bridge:  [['X0', 'T0'], 8, 'Bridge'],
    // three cells
    column:  [['C0', 'I0', 'I0'], 5, 'Column'],
    perch:   [['X0', 'X0', 'C0'], 4, 'Perch'],
    middle:  [['X0', 'C0', 'I0'], 7, 'Halfway'],
    gate:    [['T0', 'X0', 'C1'], 2, 'Gate'],
    twist:   [['C0', 'D1', 'C2'], 1, 'Twist'],
    keyhole: [['T0', 'C1', 'I0'], 0, 'Keyhole'],
    elbow:   [['X0', 'L0', 'C2'], 3, 'Elbow'],
    // four cells
    spire:   [['C0', 'I0', 'I0', 'I0'], 3, 'Spire'],
    lookout: [['X0', 'X0', 'X0', 'C0'], 0, 'Lookout'],
    belfry:  [['T0', 'C1', 'D0', 'C3'], 6, 'Belfry'],
    lantern: [['C2', 'D0', 'T1', 'C0'], 8, 'Lantern'],
    // specials
    seesaw:  [['Y0'], 9, 'Switch'],
    fork:    [['X0', 'Y0'], 9, 'Tall switch'],
    pad:     [['H0'], 10, 'Spring'],
    booster: [['X0', 'H0'], 10, 'Tall spring'],
    // fixed only
    start2:  [['X0', 'C0'], -1, 'Start'],
    start3:  [['X0', 'X0', 'C0'], -1, 'Start'],
    start4:  [['X0', 'X0', 'X0', 'C0'], -1, 'Start'],
    start5:  [['X0', 'X0', 'X0', 'X0', 'C0'], -1, 'Start'],
    goalA:   [['G0'], -2, 'Goal'],
    goalB:   [['G1'], -3, 'Goal']
  };
  for (const id in PIECES) {
    const [cells, color, name] = PIECES[id];
    PIECES[id] = {
      id, cells, color, name, h: cells.length,
      spin: cells.every(c => c[0] === 'I' || c[0] === 'X' || c[0] === 'G'), // looks the same at every turn
      start: id.startsWith('start'), goal: id.startsWith('goal')
    };
  }

  /* Where a marble goes. face is 'T' or 0-3; flip is the switch state.
     Returns null when blocked, or 'B' (bottom), 0-3 (side), 'H0'..'H3' (leap), 'G' (goal). */
  function enter(type, o, face, flip) {
    const top = face === 'T', back = (o + 2) % 4;
    switch (type) {
      case 'I': return top ? 'B' : null;
      case 'C': return top ? o : null;
      case 'F': return top || face === back ? o : null;
      case 'D': return face === o ? 'B' : null;
      case 'E': return top || face === o ? 'B' : null;
      case 'T': return face === o ? back : face === back ? o : null;
      case 'L': return face === o ? (o + 1) % 4 : face === (o + 1) % 4 ? o : null;
      case 'Y': return top ? (flip ? back : o) : null;
      case 'H': return top ? 'H' + o : null;
      case 'G': return 'G';
      default: return null;
    }
  }

  // Which faces of a cell have a hole: { T, B, sides: [bool x4] }. Drawing uses this too.
  function openings(type, o) {
    const s = [false, false, false, false], f = { T: false, B: false, sides: s }, back = (o + 2) % 4;
    if (type === 'I') f.T = f.B = true;
    if (type === 'C') { f.T = true; s[o] = true; }
    if (type === 'F') { f.T = true; s[o] = s[back] = true; }
    if (type === 'D') { f.B = true; s[o] = true; }
    if (type === 'E') { f.T = f.B = true; s[o] = true; }
    if (type === 'T') s[o] = s[back] = true;
    if (type === 'L') s[o] = s[(o + 1) % 4] = true;
    if (type === 'Y') { f.T = true; s[o] = s[back] = true; }
    if (type === 'H') f.T = true;
    if (type === 'G') { f.T = true; s.fill(true); }
    return f;
  }

  /* ---------- Board ----------
     A layout is an ordered list of placements { p, x, z, r }. Placements that share a square stack in list order. */
  const MAX_H = 8;

  function buildColumns(level, placed) {
    const cols = Array.from({ length: level.w * level.d }, () => []);
    const add = (pl, ref) => {
      const col = cols[pl.z * level.w + pl.x], P = PIECES[pl.p];
      P.cells.forEach((c, i) => col.push({ t: c[0], o: (+c[1] + (P.goal ? 0 : pl.r)) % 4, ref, i, p: pl.p }));
    };
    level.fixed.forEach((f, i) => add(f, 'f' + i));
    placed.forEach((f, i) => add(f, 'p' + i));
    return cols;
  }

  function baseOf(level, placed, idx) {
    const me = placed[idx]; let y = 0;
    for (const f of level.fixed) if (f.x === me.x && f.z === me.z) y += PIECES[f.p].h;
    for (let i = 0; i < idx; i++) if (placed[i].x === me.x && placed[i].z === me.z) y += PIECES[placed[i].p].h;
    return y;
  }

  // Can piece p rest on square (x,z)? ignore = index in placed that is being carried.
  function canPlace(level, placed, p, x, z, ignore) {
    if (x < 0 || z < 0 || x >= level.w || z >= level.d) return false;
    let h = 0, n = 0;
    for (const f of level.fixed) if (f.x === x && f.z === z) {
      if (PIECES[f.p].start || PIECES[f.p].goal || level.stack < 2) return false;
      h += PIECES[f.p].h; n++;
    }
    placed.forEach((f, i) => { if (i !== ignore && f.x === x && f.z === z) {
      h += PIECES[f.p].h; n++; if (PIECES[f.p].goal || PIECES[f.p].start) n = 99;
    } });
    return n < level.stack && h + PIECES[p].h <= MAX_H;
  }

  /* ---------- One marble, one step ----------
     m = { x, y, z, face }: about to enter cell (x,y,z) through face ('T' = falling in from above). */
  function step(level, cols, m, flips, mi) {
    const { x, y, z, face } = m;
    if (x < 0 || z < 0 || x >= level.w || z >= level.d) return { kind: 'off', x, y, z, face };
    if (y < 0) return { kind: 'floor', x, y, z, face };
    const col = cols[z * level.w + x], cell = col[y];
    if (!cell) return { kind: 'air', x, y, z, face, next: { x, y: y - 1, z, face: 'T' } };
    const key = x + ',' + y + ',' + z;
    const out = enter(cell.t, cell.o, face, flips[key]);
    const s = { kind: 'cell', x, y, z, face, out, cell };
    if (out === null) { s.kind = 'blocked'; return s; }
    if (cell.t === 'Y') { s.flipped = !!flips[key]; flips[key] = !flips[key]; }
    if (out === 'G') { s.kind = cell.o === mi || !level.color ? 'goal' : 'wrong'; return s; }
    if (out === 'B') s.next = { x, y: y - 1, z, face: 'T' };
    else if (out[0] === 'H') {
      const d = +out[1];
      s.hop = d; s.next = { x: x + 2 * DX[d], y: y + 2, z: z + 2 * DZ[d], face: 'T' };
      const at = (a, b, c) => a >= 0 && c >= 0 && a < level.w && c < level.d && cols[c * level.w + a][b];
      if (at(x, y + 1, z) || at(x, y + 2, z)) { s.kind = 'blocked'; s.hit = { x, y: y + 1, z }; }
      else for (const k of [1, 2]) for (const h of [1, 2])
        if (s.kind === 'cell' && at(x + k * DX[d], y + h, z + k * DZ[d]) && !(k === 2 && h === 1)) { s.kind = 'blocked'; s.hit = { x: x + k * DX[d], y: y + h, z: z + k * DZ[d], air: true }; }
    } else s.next = { x: x + DX[out], y, z: z + DZ[out], face: (out + 2) % 4 };
    return s;
  }

  function startOf(level, mi) {
    const f = level.fixed[level.marbles[mi]];
    return { x: f.x, y: PIECES[f.p].h - 1, z: f.z, face: 'T' };
  }

  // Runs every marble in order. Stops at the first one that misses.
  function simulate(level, placed) {
    const cols = buildColumns(level, placed), flips = {}, runs = [];
    const used = new Set();
    for (let mi = 0; mi < level.marbles.length; mi++) {
      let m = startOf(level, mi), end = null; const steps = [];
      for (let n = 0; n < 160 && m; n++) {
        const s = step(level, cols, m, flips, mi);
        steps.push(s);
        if (s.cell) used.add(s.cell.ref);
        if (s.kind === 'cell' || s.kind === 'air') m = s.next;
        else { end = s.kind; m = null; }
      }
      if (!end) end = 'loop';
      runs.push({ steps, end });
      if (end !== 'goal') break;
    }
    return { ok: runs.length === level.marbles.length && runs.every(r => r.end === 'goal'), runs, used };
  }

  /* ---------- Solver ----------
     Follows the marble and only decides what stands on a square when the marble first needs to know. */
  function solve(level, opts) {
    const o = Object.assign({ maxNodes: 300000, maxSolutions: 2, needAll: true }, opts);
    const W = level.w, N = W * level.d;
    const cols = buildColumns(level, []), decided = new Array(N).fill(false), cnt = new Array(N).fill(0);
    for (const f of level.fixed) {
      const i = f.z * W + f.x; cnt[i]++;
      if (PIECES[f.p].start || PIECES[f.p].goal || level.stack < 2) decided[i] = true;
    }
    const left = {}; let remaining = 0;
    for (const p of level.tray) { left[p] = (left[p] || 0) + 1; remaining++; }
    const placed = [], found = new Map();
    let nodes = 0, aborted = false, shortcut = false;

    function placeOptions(i, x, z, cb) {
      // cb runs with the column decided; every ordered stack of remaining towers is tried
      cb();
      if (aborted || cnt[i] >= level.stack) return;
      for (const p in left) {
        if (!left[p]) continue;
        const P = PIECES[p]; if (cols[i].length + P.h > MAX_H) continue;
        left[p]--; remaining--; cnt[i]++;
        for (let r = 0; r < (P.spin ? 1 : 4); r++) {
          const pl = { p, x, z, r }; placed.push(pl);
          for (let k = 0; k < P.h; k++) { const c = P.cells[k]; cols[i].push({ t: c[0], o: (+c[1] + r) % 4, ref: 'p' + placed.length, i: k, p }); }
          placeOptions(i, x, z, cb);
          cols[i].length -= P.h; placed.pop();
          if (aborted) break;
        }
        left[p]++; remaining++; cnt[i]--;
        if (aborted) return;
      }
    }

    function go(mi, m, flips, trail, n) {
      if (aborted) return;
      if (++nodes > o.maxNodes) { aborted = true; return; }
      for (; n < 90; n++) {
        // squares this step depends on
        const need = [];
        const want = (x, y, z) => {
          if (x < 0 || z < 0 || x >= W || z >= level.d) return;
          const i = z * W + x; if (!decided[i] && y >= cols[i].length) need.push(i);
        };
        want(m.x, m.y, m.z);
        if (!need.length && m.y >= 0 && m.x >= 0 && m.z >= 0 && m.x < W && m.z < level.d) {
          const c = cols[m.z * W + m.x][m.y];
          if (c && c.t === 'H' && m.face === 'T') { want(m.x, m.y + 1, m.z); for (const k of [1, 2]) want(m.x + k * DX[c.o], m.y + 1 + (k === 2 ? 1 : 0), m.z + k * DZ[c.o]); }
        }
        if (need.length) {
          const i = need[0]; decided[i] = true;
          placeOptions(i, i % W, (i / W) | 0, () => go(mi, m, Object.assign({}, flips), trail, n));
          decided[i] = false; return;
        }
        const s = step(level, cols, m, flips, mi);
        trail += s.x + '' + s.y + s.z + (s.cell ? s.cell.t + s.face : '-') + ' ';
        if (s.kind === 'cell' || s.kind === 'air') { m = s.next; continue; }
        if (s.kind !== 'goal') return;
        if (mi + 1 < level.marbles.length) return go(mi + 1, startOf(level, mi + 1), flips, trail + '|', 0);
        if (remaining && o.needAll) { shortcut = true; aborted = true; return; }
        const key = trail + placed.map(q => q.p + q.x + q.z).sort().join();
        if (!found.has(key)) found.set(key, placed.map(q => Object.assign({}, q)));
        if (found.size >= o.maxSolutions) aborted = true;
        return;
      }
    }
    go(0, startOf(level, 0), {}, '', 0);
    return { solutions: [...found.values()], nodes, shortcut, capped: nodes > o.maxNodes };
  }

  /* ---------- Generator ---------- */
  function rng(seed) { // mulberry32
    let a = seed >>> 0;
    const f = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    f.int = n => (f() * n) | 0; f.pick = l => l[f.int(l.length)];
    return f;
  }
  function hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619); return h >>> 0; }

  /* spec: { w, d, pieces, fixed, decoys, pool, must, stack, marbles: 1|2, same: both marbles share a start, starts } */
  function attempt(R, spec) {
    const W = spec.w, D = spec.d, N = W * D, level = { w: W, d: D, stack: spec.stack || 1, color: spec.marbles === 2, fixed: [], tray: [], marbles: [] };
    const cols = Array.from({ length: N }, () => []), cnt = new Array(N).fill(0), closed = new Array(N).fill(false), touched = new Array(N).fill(false);
    const order = []; // every tower on the route, in the order it was needed
    const total = spec.pieces + (spec.fixed || 0);
    const put = (p, x, z, r) => {
      const P = PIECES[p], i = z * W + x;
      P.cells.forEach(c => cols[i].push({ t: c[0], o: (+c[1] + (P.goal ? 0 : r)) % 4, p, ref: p }));
      cnt[i]++; return { p, x, z, r };
    };
    const startAt = () => {
      for (let k = 0; k < 20; k++) {
        const x = R.int(W), z = R.int(D), r = R.int(4), i = z * W + x;
        if (cols[i].length || touched[i]) continue;
        const nx = x + DX[r], nz = z + DZ[r]; if (nx < 0 || nz < 0 || nx >= W || nz >= D) continue;
        const pl = put(R.pick(spec.starts || ['start3', 'start4']), x, z, r); closed[i] = true; level.fixed.push(pl); return level.fixed.length - 1;
      }
      return -1;
    };
    const flips = {}; let used = 0; const seen = {};
    const s0 = startAt(); if (s0 < 0) return null; level.marbles.push(s0);
    if (spec.marbles === 2) { if (spec.same) level.marbles.push(s0); else { const s1 = startAt(); if (s1 < 0) return null; level.marbles.push(s1); } }

    for (let mi = 0; mi < level.marbles.length; mi++) {
      const quota = mi === level.marbles.length - 1 ? total : Math.ceil(total * (spec.same ? .65 : .5));
      let m = startOf(level, mi), done = false;
      for (let n = 0; n < 60 && !done; n++) {
        if (m.x < 0 || m.z < 0 || m.x >= W || m.z >= D || m.y < 0) return null;
        const i = m.z * W + m.x;
        if (m.y >= cols[i].length && !closed[i]) {
          if (!cols[i].length && used >= quota) { level.fixed.push(put(mi ? 'goalB' : 'goalA', m.x, m.z, 0)); closed[i] = true; }
          else if (cnt[i] < level.stack && used < quota) {
            // choose towers that keep the marble moving
            let ok = false;
            for (let k = 0; k < 14 && !ok; k++) {
              const list = [], seq = 1 + (level.stack > cnt[i] + 1 && used + 1 < quota && R() < .45 ? 1 : 0);
              const keep = cols[i].length;
              for (let q = 0; q < seq; q++) {
                const p = R.pick(spec.pool); if ((seen[p] || 0) >= (spec.dup || 1)) break;
                if (cols[i].length + PIECES[p].h > MAX_H - 1) break;
                list.push(put(p, m.x, m.z, PIECES[p].spin ? 0 : R.int(4))); seen[p] = (seen[p] || 0) + 1;
              }
              if (list.length === seq) {
                let y = m.y, face = m.face; while (y >= cols[i].length) { y--; face = 'T'; }
                const c = cols[i][y], out = c && enter(c.t, c.o, face, false);
                if (out !== null && out !== undefined) {
                  ok = true;
                  if (typeof out === 'number') { const a = m.x + DX[out], b = m.z + DZ[out]; if (a < 0 || b < 0 || a >= W || b >= D) ok = false; }
                }
              }
              if (!ok) { cols[i].length = keep; cnt[i] -= list.length; list.forEach(q => seen[q.p]--); }
              else { list.forEach(q => order.push(q)); used += list.length; }
            }
            if (!ok) return null;
          }
          closed[i] = true;
        }
        touched[i] = true;
        const s = step(level, cols, m, flips, mi);
        if (s.hop !== undefined && s.next) for (const k of [1, 2]) { const a = m.x + k * DX[s.hop], b = m.z + k * DZ[s.hop]; if (a >= 0 && b >= 0 && a < W && b < D) touched[b * W + a] = true; }
        if (s.kind === 'goal') done = true;
        else if (s.kind === 'cell' || s.kind === 'air') m = s.next; else return null;
      }
      if (!done) return null;
    }
    if (used !== total) return null;
    if (spec.must && !spec.must.every(t => order.some(q => PIECES[q.p].cells.some(c => c[0] === t)))) return null;

    // some route towers become fixed, the rest go in the tray
    const idx = order.map((_, i) => i);
    for (let i = idx.length - 1; i > 0; i--) { const j = R.int(i + 1); [idx[i], idx[j]] = [idx[j], idx[i]]; }
    const fix = new Set();
    for (const i of idx) { if (fix.size >= (spec.fixed || 0)) break;
      const q = order[i]; if (order.some((o2, j) => j < i && o2.x === q.x && o2.z === q.z && !fix.has(j))) continue; // must be a base
      fix.add(i); }
    if (fix.size !== (spec.fixed || 0)) return null;
    const solution = [];
    order.forEach((q, i) => { if (fix.has(i)) level.fixed.push(q); else { solution.push(q); level.tray.push(q.p); } });
    // decoys: fixed towers the marble never needs, which rule out other routes
    const free = []; for (let i = 0; i < N; i++) if (!touched[i] && !cols[i].length) free.push(i);
    for (let k = 0; k < (spec.decoys || 0) && free.length; k++) {
      const i = free.splice(R.int(free.length), 1)[0], p = R.pick(spec.decoyPool || spec.pool);
      level.fixed.push(put(p, i % W, (i / W) | 0, PIECES[p].spin ? 0 : R.int(4)));
    }
    level.tray.sort((a, b) => PIECES[a].h - PIECES[b].h || (a < b ? -1 : 1));
    level.solution = solution;
    return simulate(level, solution).ok ? level : null; // a late tower can end up under a spring's arc
  }

  function rate(level, res) {
    const sim = simulate(level, level.solution); if (!sim.ok) return null;
    // every tray tower must matter (support towers count)
    let cells = 0, again = 0, turns = 0, hops = 0;
    const visits = {};
    for (const r of sim.runs) { let last = null, dir = null;
      for (const s of r.steps) {
        if (s.cell) { cells++; if (s.cell.ref !== last) { visits[s.cell.ref] = (visits[s.cell.ref] || 0) + 1; last = s.cell.ref; } if (typeof s.out === 'number') { if (dir !== null && dir !== s.out) turns++; dir = s.out; } if (s.hop !== undefined) hops++; }
      } }
    for (const k in visits) again += visits[k] - 1;
    const effort = Math.log2(1 + res.nodes) * (0.6 + level.tray.length * .22);
    return { cells, again, turns, hops, nodes: res.nodes, hard: +(effort + again * 1.2 + turns * .4).toFixed(2), charm: again * 3 + turns + hops * 1.5 + cells * .25 };
  }

  // One try with this random stream. Returns a verified one-solution puzzle or null.
  function tryPuzzle(R, spec) {
    const level = attempt(R, spec); if (!level) return null;
    const res = solve(level, { maxNodes: spec.maxNodes || 60000 });
    if (res.shortcut || res.capped || res.solutions.length !== 1) return null;
    level.solution = res.solutions[0].map(q => ({ p: q.p, x: q.x, z: q.z, r: q.r }));
    level.rate = rate(level, res);
    return level.rate ? level : null;
  }

  const BASIC = ['wedge', 'step', 'slide', 'column', 'perch', 'middle', 'lookout'];
  const DOORS = ['relay', 'arch', 'pocket', 'dogleg', 'corner', 'porch', 'bridge', 'gate', 'twist', 'keyhole', 'elbow'];
  const TALL = ['spire', 'belfry', 'lantern'];
  const ALL = [...BASIC, ...DOORS, ...TALL];
  const ENDLESS = {
    gentle:   { w: 4, d: 4, pieces: 3, fixed: 1, decoys: 2, pool: [...BASIC, 'relay', 'arch', 'pocket', 'dogleg', 'bridge'], stack: 1, marbles: 1, want: 1 },
    tricky:   { w: 4, d: 4, pieces: 4, fixed: 1, decoys: 2, pool: ALL, stack: 1, marbles: 1, want: 4 },
    hard:     { w: 4, d: 4, pieces: 5, fixed: 1, decoys: 2, pool: ALL, stack: 1, marbles: 1, want: 6, maxNodes: 120000 },
    fiendish: { w: 5, d: 5, pieces: 5, fixed: 2, decoys: 3, pool: [...ALL, 'pad', 'booster'], stack: 1, marbles: 2, want: 8, starts: ['start3', 'start4', 'start5'], maxNodes: 150000 }
  };

  /* Draws puzzles until one has enough charm, or keeps the best of 14. Counts puzzles, not time, so a seed gives
     the same puzzle on every device. Call next() until it returns true, then read best. */
  function search(seed, kind) {
    const spec = ENDLESS[kind], R = rng(seed); let good = 0;
    const S = { best: null, next() {
      const L = tryPuzzle(R, spec);
      if (L) { good++; if (!S.best || L.rate.charm > S.best.rate.charm) S.best = L; }
      return good >= 14 || !!(S.best && S.best.rate.charm >= spec.want);
    } };
    return S;
  }

  /* ---------- Text form ----------
     Short share codes: board, then one token per tower. */
  const IDS = Object.keys(PIECES), A = '0123456789abcdefghijklmnopqrstuvwxyz';
  function encode(level, withSolution) {
    const tok = q => A[IDS.indexOf(q.p)] + A[q.x] + A[q.z] + q.r;
    return [level.w + '' + level.d + level.stack + (level.color ? 1 : 0) + level.marbles.map(m => A[m]).join(''),
      level.fixed.map(tok).join(''), level.tray.map(p => A[IDS.indexOf(p)]).join(''),
      withSolution ? level.solution.map(tok).join('') : ''].join('-').replace(/-$/, '');
  }
  function decode(code) {
    const [h, f, t, s] = String(code).trim().toLowerCase().split('-');
    if (!/^[4-6][4-6][1-3][01][0-9a-z]{1,2}$/.test(h || '') || !f || f.length % 4 || (s && s.length % 4)) return null;
    const w = +h[0], d = +h[1];
    const pls = str => (str || '').match(/.{4}/g)?.map(q => ({ p: IDS[A.indexOf(q[0])], x: A.indexOf(q[1]), z: A.indexOf(q[2]), r: +q[3] })) || [];
    const good = q => q.p && q.x >= 0 && q.x < w && q.z >= 0 && q.z < d && q.r >= 0 && q.r < 4;
    const level = { w, d, stack: +h[2], color: h[3] === '1', marbles: [...h.slice(4)].map(c => A.indexOf(c)), fixed: pls(f), tray: [...(t || '')].map(c => IDS[A.indexOf(c)]), solution: pls(s) };
    if (!level.fixed.every(good) || !level.solution.every(good) || !level.tray.every(Boolean) || level.tray.length > 14) return null;
    if (!level.marbles.length || !level.marbles.every(m => level.fixed[m] && PIECES[level.fixed[m].p].start)) return null;
    if (level.tray.some(p => PIECES[p].start || PIECES[p].goal)) return null;
    return level;
  }

  return { DX, DZ, PIECES, IDS, MAX_H, BASIC, DOORS, TALL, ALL, ENDLESS, enter, openings, buildColumns, baseOf, canPlace, simulate, solve, rng, hash, attempt, rate, tryPuzzle, search, encode, decode };
});
