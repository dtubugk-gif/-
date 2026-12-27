/* Glassfall game: screens, dragging, runs, stars, saving. */
{
  'use strict';
  const E = Engine, W = World, S = Sound, P = E.PIECES, $ = id => document.getElementById(id), doc = document;
  const icon = n => `<svg aria-hidden="true"><use href="#i-${n}"/></svg>`, stars = n => `<span class="stars" role="img" aria-label="${n} of 3 stars">${[0, 1, 2].map(i => `<svg class="${i < n ? 'y' : ''}" style="--i:${i}"><use href="#i-star"/></svg>`).join('')}</span>`;
  const hex = n => '#' + n.toString(16).padStart(6, '0');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, touch = matchMedia('(pointer: coarse)').matches;

  const CHAPTERS = [
    ['Sunrise', 'Falling', ['First light', 'Longer drop', 'Two steps down', 'Around the glass', 'Borrowed stair', 'Three in a row', 'The short way', 'Tall order', 'Staircase', 'Down from the top']],
    ['Morning', 'Side doors', ['Straight through', 'Pocketed', 'Side by side', 'Round the bend', 'Window seat', 'Corridor', 'Back entrance', 'Crossed paths', 'Five rooms', 'The long hallway']],
    ['Noon', 'Stacking', ['On its shoulders', 'High shelf', 'Second storey', 'Stilts', 'Step ladder', 'Borrowed height', 'Upstairs, downstairs', 'Two by two', 'Penthouse', 'House of glass']],
    ['Afternoon', 'Springs', ['Leapfrog', 'Over the gap', 'Bounce house', 'Up, then out', 'Clear landing', 'Skipping stone', 'Long jump', 'Trampoline', 'Up again', 'Grasshopper']],
    ['Sunset', 'Two marbles', ['Two of a kind', 'Shared stairs', 'Passing by', 'Crossroads', 'Double booked', 'Same door, other way', 'Rush hour', 'Interchange', 'Busy junction', 'Grand central']],
    ['Night', 'Switches', ['This way, that way', 'Your turn', 'Flip side', 'Fork in the glass', 'Split decision', 'Now left, now right', 'Tick, tock', 'Change of mind', 'Points failure', 'Lights out']]
  ];
  const LESSON = {
    '0-0': 'Drag the tower onto the marked square. Tap it to turn its hole towards the red dish, then press Drop.',
    '0-1': 'The marble falls down inside a tall tower and rolls out of the hole at the bottom.',
    '0-2': 'Clear towers are fixed. Use every coloured tower you are given.',
    '1-0': 'Some towers have doors in their sides. A marble can roll straight through one.',
    '1-1': 'A marble can also roll in through a side door and drop down inside.',
    '2-0': 'New: stand one tower on top of another.',
    '2-1': 'A tower can simply lift another one up.',
    '3-0': 'New: springs. The marble leaps two squares in the direction of the arrow.',
    '3-1': 'A spring can land the marble one level higher than it started.',
    '4-0': 'New: two marbles. Each one goes to the dish that matches its ring.',
    '4-1': 'Both marbles can use the same tower.',
    '5-0': 'New: switches. The paddle flips after each marble. The first one goes to red, the second to blue.'
  };
  const MARBLES = [[0, 'Steel', 0], [1, 'Brass', 12], [4, 'Jade', 30], [5, 'Opal', 60], [7, 'Checker', 100], [6, 'Galaxy', 150]];
  const DAYKIND = ['fiendish', 'gentle', 'tricky', 'tricky', 'hard', 'hard', 'fiendish'], KINDNAME = { gentle: 'Gentle', tricky: 'Tricky', hard: 'Hard', fiendish: 'Fiendish' };

  /* ---------- Saving ----------
     Local first. Where the host offers private per-person storage, progress also follows the player to other devices. */
  const KEY = 'glassfall.v1', blank = { stars: {}, daily: {}, endless: {}, skin: 0, sound: true, boards: {}, shop: null, last: '0-0' };
  let save = Object.assign({}, blank), cloud = null, cloudT = 0;
  try { save = Object.assign({}, blank, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { /* storage off: play on without it */ }
  function store() {
    try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { /* same */ }
    if (cloud) { clearTimeout(cloudT); cloudT = setTimeout(() => cloud.set({ stars: save.stars, daily: save.daily, endless: save.endless, skin: save.skin }).catch(() => {}), 1200); }
  }
  const best = (a, b) => { const o = Object.assign({}, a); for (const k in b || {}) if (Number.isFinite(b[k])) o[k] = Math.max(o[k] || 0, b[k]); return o; };
  (async () => {
    if (!window.claude || !claude.use) return;
    try {
      const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]); if (!db || !user) return;
      const id = await user.id(); if (!id) return; const ref = db.doc('data/users/' + id + '/save'), snap = await ref.get();
      if (!snap.exists && snap.metadata && snap.metadata.fromCache) return;
      const d = snap.exists ? snap.data() : {}; save.stars = best(save.stars, d.stars); save.daily = best(save.daily, d.daily); save.endless = best(save.endless, d.endless); if (!save.skin && MARBLES.some(m => m[0] === d.skin)) save.skin = d.skin;
      cloud = ref; store(); if (!$('home').hidden) home();
    } catch (e) { /* signed out or offline */ }
  })();
  const total = () => Object.values(save.stars).reduce((a, b) => a + b, 0);
  const dayKey = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const dayAgo = n => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - n); return d; };
  const streak = () => { let n = 0, i = save.daily[dayKey(dayAgo(0))] ? 0 : 1; while (save.daily[dayKey(dayAgo(i))]) { n++; i++; } return n; };

  /* ---------- State ---------- */
  let L = null, mode = 'home', ref = null; // ref: which puzzle this is
  let items = [], placed = [], sel = null, hist = [], hints = 0, drops = 0, won = false, seq = 0, notes = [], theme = 0, cursor = null, demo = null, running = null;
  const tray = () => items.filter(i => !placed.includes(i));
  const say = (t, bad) => { $('say').textContent = t || ''; $('say').classList.toggle('bad', !!bad); };
  const tell = t => { $('live').textContent = t; };

  function paint(i) { theme = i; const t = W.setTheme(i), r = doc.documentElement.style; r.setProperty('--floor', hex(t.floor)); r.setProperty('--ink', t.ink); doc.querySelector('meta[name=theme-color]').content = hex(t.floor); }
  const skins = lv => lv.color ? [3, 2] : [save.skin];

  function open(level, info) { // starts a puzzle
    L = level; ref = info; mode = info.mode; demo = null; running = null; W.drift(0); items = []; placed = []; sel = null; hist = []; hints = 0; drops = 0; won = false; cursor = null;
    if (mode !== 'shop') L.tray.forEach(p => items.push({ key: 'k' + seq++, p, r: 0 }));
    const kept = save.boards[info.id]; // put back an unfinished board
    if (kept && mode !== 'shop') for (const q of kept) { const it = tray().find(i => i.p === q.p); if (it && E.canPlace(L, placed, q.p, q.x, q.z)) { Object.assign(it, { x: q.x, z: q.z, r: q.r }); placed.push(it); } }
    paint(info.theme); W.setLevel(L, skins(L)); W.home(); show('game'); $('win').hidden = true;
    $('gName').textContent = info.name; $('gSub').textContent = info.sub;
    $('game').classList.toggle('shop', mode === 'shop'); $('aShare').hidden = $('aLoad').hidden = mode !== 'shop'; $('aHint').hidden = mode === 'shop' || !(L.solution && L.solution.length);
    if (mode === 'shop') { items = []; for (const q of (save.shop && save.shop.placed) || []) { const it = { key: 'k' + seq++, p: q.p, r: q.r, x: q.x, z: q.z }; if (P[q.p] && E.canPlace(L, placed, q.p, q.x, q.z)) { items.push(it); placed.push(it); } } }
    say(info.lesson || ''); refresh(); doc.body.classList.remove('keys');
  }

  function openLevel(c, i) {
    const lv = E.decode(LEVEL_CODES[c][i]), id = c + '-' + i; save.last = id; store();
    open(lv, { mode: 'level', id, c, i, theme: c, name: CHAPTERS[c][2][i], sub: `${CHAPTERS[c][0]}, puzzle ${i + 1}`, lesson: LESSON[id] });
  }
  const unlocked = (c, i) => { let n = 0; for (let k = 0; k < 10; k++) if (save.stars[c + '-' + k]) n++; return i <= n + 1 && (i < 2 || n > 0) || !!save.stars[c + '-' + i]; }; // two open at a time, so one hard puzzle never blocks the way

  // Draws a fresh puzzle in small slices so the page stays smooth.
  let making = 0;
  function make(seed, kind, done) {
    const id = ++making, q = E.search(seed, kind), wait = 'Setting out the towers…'; if ($('sheet').hidden) $('wText').textContent = wait; else $('shNote').textContent = wait;
    const go = () => { if (id !== making) return; const t = performance.now(); let end = false; while (!end && performance.now() - t < 14) end = q.next(); if (end) { closeSheet(); done(q.best); } else setTimeout(go, 0); }; setTimeout(go, 30);
  }
  const fresh = info => (l) => open(l, info);
  function openDaily(d) { const k = dayKey(d), kind = DAYKIND[d.getDay()]; make(E.hash('glassfall-daily-' + k), kind, fresh({ mode: 'daily', id: 'd' + k, day: k, theme: d.getDate() % 6, name: d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }), sub: 'Daily, ' + KINDNAME[kind].toLowerCase() })); }
  function openEndless(kind) { const n = (save.endless[kind] || 0) + 1, seed = (Math.random() * 4294967296) >>> 0; make(seed, kind, fresh({ mode: 'endless', id: 'e', kind, theme: (n + ['gentle', 'tricky', 'hard', 'fiendish'].indexOf(kind)) % 6, name: KINDNAME[kind] + ' ' + n, sub: 'Endless' })); delete save.boards.e; }
  function openShop() {
    const s = save.shop; let lv = { w: 5, d: 5, stack: 3, color: false, marbles: [0], tray: [], solution: [], fixed: [{ p: 'start4', x: 1, z: 1, r: 0 }, { p: 'goalA', x: 4, z: 4, r: 0 }] };
    if (s && Array.isArray(s.fixed) && s.fixed.length === 2) lv.fixed = s.fixed.map(q => Object.assign({}, q));
    open(lv, { mode: 'shop', id: 'shop', theme: 1, name: 'Workshop', sub: 'Up to 12 towers', lesson: 'Build any run you like. Move the start and the dish too. When the marble lands, share it as a puzzle.' });
  }
  const keepBoard = () => { if (mode === 'shop') save.shop = { fixed: L.fixed.map(({ p, x, z, r }) => ({ p, x, z, r })), placed: slim() }; else if (mode !== 'home' && !won) { save.boards[ref.id] = slim(); if (!placed.length) delete save.boards[ref.id]; } store(); };
  const slim = () => placed.map(({ p, x, z, r }) => ({ p, x, z, r }));

  /* ---------- Drawing the tray ---------- */
  const PALETTE = E.IDS.filter(p => !P[p].start && !P[p].goal);
  function refresh() {
    W.sync(placed); if (demo) return; const T = $('tray'), list = mode === 'shop' ? PALETTE.map(p => ({ key: 'new-' + p, p, r: 0 })) : items; let made = false;
    if (T.dataset.for !== ref.id + '/' + list.map(i => i.key).join()) {
      T.dataset.for = ref.id + '/' + list.map(i => i.key).join(); T.innerHTML = '';
      list.forEach(it => { const b = doc.createElement('button'); b.dataset.key = it.key; b.innerHTML = '<canvas></canvas><small></small>'; b.lastChild.textContent = P[it.p].name; T.append(b); }); made = true;
    }
    const left = mode === 'shop' ? list : tray();
    [...T.children].forEach((b, i) => { const it = list[i], out = !left.includes(it); b.classList.toggle('away', out); b.disabled = out; b.classList.toggle('on', sel === it.key); b.setAttribute('aria-pressed', sel === it.key); b.setAttribute('aria-label', P[it.p].name + ', ' + P[it.p].h + ' tall' + (out ? ', on the board' : '')); });
    if (made) { const d = Math.min(2, window.devicePixelRatio || 1); W.thumbs([...T.querySelectorAll('canvas')].map((c, i) => { const w = c.clientWidth || 82, h = c.clientHeight || 88; c.width = w * d; c.height = h * d; return { canvas: c, p: list[i].p, r: 0 }; })); T.scrollLeft = 0; }
    T.classList.toggle('scrolls', T.scrollWidth > T.clientWidth + 2); T.classList.toggle('scrollsy', T.scrollHeight > T.clientHeight + 2);
    if (ref.id === '0-0' && !save.stars['0-0'] && !drag) W.hover(L.solution[0].x, L.solution[0].z, placed.length ? 0 : 1); // the first puzzle shows where to build
    const run = W.playing(); $('drop').textContent = run ? 'Stop' : 'Drop'; $('drop').classList.toggle('stop', run);
    $('aUndo').disabled = !hist.length || run; $('aClear').disabled = !placed.length || run; $('aHint').disabled = run || won; $('aShare').disabled = !ref.code; insets();
  }
  // Tells the camera which part of the screen is clear.
  function insets() {
    const w = innerWidth, h = innerHeight, side = h <= 520 && w >= 560, box = q => doc.querySelector(q).getBoundingClientRect();
    if (mode === 'home') { const a = box('.plaque'), b = box('.menu'); if (side) W.inset(a.bottom, w - b.left, 0, 0); else if (w >= 860) W.inset(30, 20, 30, a.right + 20); else W.inset(a.bottom + 6, 0, h - b.top + 6, 0); return; }
    if (side) return W.inset(24, w - box(won ? '#win' : '#dock').left, 4, 0);
    W.inset(h < 640 ? 72 : w >= 860 ? 90 : 118, 0, (won ? $('win') : $('dock')).offsetHeight + 24, 0);
  }

  /* ---------- Editing the board ---------- */
  const snap = () => { hist.push(JSON.stringify({ a: placed.map(i => [i.key, i.p, i.x, i.z, i.r]), f: mode === 'shop' ? L.fixed : 0 })); if (hist.length > 80) hist.shift(); };
  const touched = () => { W.trail(null); if (ref.code) ref.code = null; keepBoard(); refresh(); };
  function undo() {
    if (!hist.length || W.playing()) return; const s = JSON.parse(hist.pop());
    placed = s.a.map(([key, p, x, z, r]) => { let it = items.find(i => i.key === key); if (!it) { it = { key, p }; items.push(it); } return Object.assign(it, { x, z, r }); });
    if (s.f) { L.fixed = s.f; W.fixed(); W.resetMarbles(); } S.turn(); say(''); touched();
  }
  function put(it, x, z) {
    if (mode === 'shop' && !items.includes(it) && placed.length >= 12) { say('That is 12 towers, the most a puzzle can hold.', true); S.no(); return false; }
    const rest = placed.filter(i => i !== it); if (!E.canPlace(L, rest, it.p, x, z)) return false;
    if (!items.includes(it)) items.push(it); placed = rest; Object.assign(it, { x, z }); placed.push(it); sel = null; S.place(P[it.p].h); if (navigator.vibrate) try { navigator.vibrate(8); } catch (e) { /* not allowed */ }
    if (!(LESSON[ref.id] && !drops)) say(''); tell(`${P[it.p].name} placed at column ${x + 1}, row ${z + 1}`); return true;
  }
  function turn(it) { snap(); it.r = (it.r + 1) % 4; S.turn(); touched(); }
  function lift(it) { placed = placed.filter(i => i !== it); if (mode === 'shop') items = items.filter(i => i !== it); }
  const topAt = (x, z) => [...placed].reverse().find(i => i.x === x && i.z === z);
  const fromTray = key => mode === 'shop' ? { key: 'k' + seq++, p: key.slice(4), r: 0 } : items.find(i => i.key === key);
  const spotFor = (h, p) => { const a = h.tower ? [[h.gx, h.gz], [h.x, h.z]] : [[h.x, h.z]]; return a.find(q => E.canPlace(L, placed, p, q[0], q[1])); };
  function choose(key) { sel = sel === key ? null : key; S.tap(); refresh(); if (sel) say('Now tap a square, or drag the tower there.'); }

  /* ---------- Pointer: drag towers, turn towers, orbit the view ---------- */
  const cv = $('view'), ptr = new Map(); let drag = null, pinch = 0;
  const busy = () => mode === 'home' || won || W.playing() || !$('sheet').hidden;
  function startDrag(it, e, from) {
    if (busy()) return null; snap(); if (from === 'board') lift(it); sel = null; S.lift();
    const d = { it, from, lift: e.pointerType === 'mouse' ? 0 : 62 }; if (from === 'fixed') { d.fi = L.fixed.indexOf(it); d.was = { x: it.x, z: it.z }; W.hideFixed(d.fi); }
    drag = d; cv.classList.add('hold'); refresh(); moveDrag(e); return d;
  }
  const canDrop = (d, x, z) => {
    if (d.from !== 'fixed') return E.canPlace(L, placed, d.it.p, x, z);
    return x >= 0 && z >= 0 && x < L.w && z < L.d && !placed.some(i => i.x === x && i.z === z) && !L.fixed.some((f, i) => i !== d.fi && f.x === x && f.z === z);
  };
  function moveDrag(e) {
    const d = drag, px = e.clientX, py = e.clientY - d.lift, c = W.cellAt(px, py, .3), dock = $('dock').getBoundingClientRect(), v = new THREE.Vector3();
    const inside = c.x >= 0 && c.z >= 0 && c.x < L.w && c.z < L.d && !(e.clientY > dock.top + 40 && e.clientX > dock.left - 30), ok = inside && canDrop(d, c.x, c.z); let y = 0;
    if (inside) { for (const f of L.fixed) if (f !== d.it && f.x === c.x && f.z === c.z) y += P[f.p].h; for (const i of placed) if (i.x === c.x && i.z === c.z) y += P[i.p].h; }
    if (ok) v.set(c.x - (L.w - 1) / 2, y + .28, c.z - (L.d - 1) / 2); else v.set(Math.max(-6, Math.min(6, c.wx)), inside ? y + .6 : .9, Math.max(-6, Math.min(6, c.wz)));
    if (d.x !== c.x || d.z !== c.z) { if (ok && (d.x !== undefined)) S.tap(); }
    Object.assign(d, { x: c.x, z: c.z, ok }); W.carry(d.it.key || 'fx', d.it.p, d.it.r, v, ok); W.hover(c.x, c.z, inside ? (ok ? 1 : 2) : 0);
  }
  function endDrag(cancel) {
    const d = drag; drag = null; cv.classList.remove('hold'); W.hover(0, 0, 0); const key = d.it.key || 'fx'; W.drop(key);
    if (d.from === 'fixed') { W.remove('fx'); if (d.ok && !cancel) { d.it.x = d.x; d.it.z = d.z; S.place(2); } else hist.pop(); W.fixed(); W.resetMarbles(); touched(); return; }
    if (cancel || !d.ok || !put(d.it, d.x, d.z)) { if (d.from === 'tray') hist.pop(); S.lift(); W.remove(key); }
    touched();
  }
  $('tray').addEventListener('pointerdown', e => {
    const b = e.target.closest('button'); if (!b || b.disabled || e.button) return; S.start();
    const T = $('tray'), scrolls = T.classList.contains('scrolls'), sideways = T.classList.contains('scrollsy'), s = { x: e.clientX, y: e.clientY, key: b.dataset.key, on: false, id: e.pointerId }; T.press = s;
    const mv = q => { if (q.pointerId !== s.id) return; if (drag && s.on) return moveDrag(q); const dx = q.clientX - s.x, dy = q.clientY - s.y;
      if (Math.hypot(dx, dy) > 8 && (q.pointerType === 'mouse' || !(scrolls || sideways) || (scrolls && -dy > Math.abs(dx) * .7) || (sideways && -dx > Math.abs(dy) * .7))) { const it = fromTray(s.key); if (it && startDrag(it, q, 'tray')) s.on = true; else end(q); } };
    const up = q => { if (q.pointerId !== s.id) return; end(); if (s.on && drag) endDrag(false); else if (!s.on && !busy()) { choose(s.key); T.skip = performance.now(); } };
    const no = q => { if (q.pointerId !== s.id) return; end(); if (s.on && drag) endDrag(true); };
    const end = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', no); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', no);
  });
  $('tray').addEventListener('click', e => { const T = $('tray'), b = e.target.closest('button'); if (!b || b.disabled || busy() || performance.now() - (T.skip || -999) < 400) return; choose(b.dataset.key); }); // keyboard and screen readers

  cv.addEventListener('pointerdown', e => {
    if (e.button && e.button !== 2) return; S.start(); doc.body.classList.remove('keys'); cv.setPointerCapture(e.pointerId); ptr.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptr.size === 2) { if (drag) endDrag(true); const [a, b] = [...ptr.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); return; }
    const hit = !busy() && !e.button ? W.pick(e.clientX, e.clientY, mode === 'shop') : null; ptr.first = { x: e.clientX, y: e.clientY, hit, moved: false };
  });
  cv.addEventListener('pointermove', e => {
    const p = ptr.get(e.pointerId); if (!p) { if (e.pointerType === 'mouse' && !busy()) { const h = W.pick(e.clientX, e.clientY, mode === 'shop'); cv.classList.toggle('tap', !!(h && h.tower && (!h.fixed || mode === 'shop')) || !!sel); if (sel && h) { const it = mode === 'shop' ? { p: sel.slice(4) } : items.find(i => i.key === sel); const q = spotFor(h, it.p); W.hover(q ? q[0] : 0, q ? q[1] : 0, q ? 1 : 0); } } return; }
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    if (ptr.size === 2) { const [a, b] = [...ptr.values()], q = Math.hypot(a.x - b.x, a.y - b.y); if (pinch) W.zoom(q / pinch); pinch = q; W.orbit(dx / 2, dy / 2); return; }
    if (drag) return moveDrag(e); const f = ptr.first; if (!f) return;
    if (!f.moved) { if (Math.hypot(e.clientX - f.x, e.clientY - f.y) < 8) return; f.moved = true;
      if (f.hit && f.hit.tower && !busy()) { if (!f.hit.fixed) { const it = placed.find(i => i.key === f.hit.key); if (it) { startDrag(it, e, 'board'); return; } } else if (mode === 'shop') { startDrag(L.fixed[f.hit.fi], e, 'fixed'); return; } } }
    if (mode !== 'home') { W.orbit(dx, dy); orbited = 8; }
  });
  const lift2 = e => {
    if (!ptr.delete(e.pointerId)) return; pinch = 0; if (drag) return endDrag(e.type === 'pointercancel'); const f = ptr.first; ptr.first = null; if (!f || f.moved || e.type === 'pointercancel' || busy() || !f.hit) return;
    const h = f.hit; W.hover(0, 0, 0);
    if (sel) { const it = fromTray(sel), q = spotFor(h, it.p); snap(); if (q && put(it, ...q)) return touched(); hist.pop(); if (!h.tower || h.fixed) { S.no(); if (h.x >= 0 && h.z >= 0 && h.x < L.w && h.z < L.d) say('That tower cannot stand there.', true); return; } }
    if (!h.tower) return; if (!h.fixed) { const it = placed.find(i => i.key === h.key); if (it) turn(it); return; }
    if (mode === 'shop' && P[L.fixed[h.fi].p].start) { snap(); const s = L.fixed[h.fi]; s.r = (s.r + 1) % 4; S.turn(); W.fixed(); return touched(); } // tap the start tower to turn it
    if (mode !== 'shop') { S.no(); say(P[L.fixed[h.fi].p].goal ? 'This is where the marble has to land.' : 'Clear towers are fixed in place.'); }
  };
  cv.addEventListener('pointerup', lift2); cv.addEventListener('pointercancel', lift2); cv.addEventListener('contextmenu', e => e.preventDefault());
  cv.addEventListener('wheel', e => { e.preventDefault(); if (mode !== 'home') W.zoom(Math.exp(-e.deltaY * .0012)); }, { passive: false });
  cv.addEventListener('dblclick', e => { if (!busy()) { const h = W.pick(e.clientX, e.clientY); if (h && !h.tower && (h.x < 0 || h.z < 0 || h.x >= L.w || h.z >= L.d)) W.home(); } });
  let orbited = 0;

  addEventListener('keydown', e => {
    if (e.target.matches('input') || e.metaKey || e.ctrlKey && e.key !== 'z') return; const k = e.key;
    if (k === 'Escape') { if (!$('sheet').hidden) closeSheet(); else if (W.playing() && mode !== 'home') stop(); else if (sel) { sel = null; refresh(); } else if (mode !== 'home') home(); return; }
    if (mode === 'home' || !$('sheet').hidden) return; const onBtn = e.target.closest && e.target.closest('button');
    if (k === ' ' && !onBtn) { e.preventDefault(); if (won) next(); else go(); return; }
    if (busy()) return; const low = k.toLowerCase();
    if (low === 'z' || k === 'Backspace') return undo(); if (low === 'h') return hint(); if (low === 'q' || low === 'e') return W.turn(low === 'q' ? 1 : -1);
    if (/^[1-9]$/.test(k)) { const b = $('tray').children[+k - 1]; if (b && !b.disabled) choose(b.dataset.key); return; }
    const arrows = { ArrowUp: 3, ArrowRight: 0, ArrowDown: 1, ArrowLeft: 2 };
    if (k in arrows && (e.target === cv || e.target === doc.body)) { e.preventDefault(); doc.body.classList.add('keys'); cv.focus(); if (!cursor) cursor = { x: L.w >> 1, z: L.d >> 1 }; else { const d = (arrows[k] + 4 - Math.round((W.azimuth() - .4) / (Math.PI / 2))) % 4, q = (d + 4) % 4; cursor.x = Math.max(0, Math.min(L.w - 1, cursor.x + E.DX[q])); cursor.z = Math.max(0, Math.min(L.d - 1, cursor.z + E.DZ[q])); }
      W.hover(cursor.x, cursor.z, 1); const t = topAt(cursor.x, cursor.z), f = L.fixed.find(a => a.x === cursor.x && a.z === cursor.z); tell(`Column ${cursor.x + 1}, row ${cursor.z + 1}: ${t ? P[t.p].name : f ? 'fixed ' + P[f.p].name : 'empty'}`); return; }
    if (!cursor || onBtn) return;
    if (low === 'r') { const t = topAt(cursor.x, cursor.z); if (t) turn(t); }
    if (k === 'Enter') { const t = topAt(cursor.x, cursor.z); snap(); if (sel) { const it = fromTray(sel); if (!put(it, cursor.x, cursor.z)) { hist.pop(); S.no(); say('That tower cannot stand there.', true); return; } touched(); } else if (t) { lift(t); if (mode !== 'shop') sel = t.key; S.lift(); touched(); } else hist.pop(); W.hover(cursor.x, cursor.z, 1); }
  });

  /* ---------- Dropping the marble ---------- */
  const WHY = r => { const s = r.steps[r.steps.length - 1], prev = r.steps[r.steps.length - 2];
    if (r.end === 'floor') return prev && prev.kind === 'cell' ? 'That tower is open underneath. The marble fell right through.' : 'Nothing there to catch the marble.';
    if (r.end === 'off') return 'Over the edge of the board.';
    if (r.end === 'loop') return 'Round and round it goes. Break the loop.';
    if (r.end === 'wrong') return 'Wrong dish. The colours have to match.';
    if (s.hop !== undefined) return 'Something is in the way of the leap.';
    if (s.face === 'T') return 'No hole on top there. The marble bounced off.';
    return 'No door on that side. Try turning the tower.'; };
  function go() {
    S.start(); if (W.playing()) return stop(); if (won) return; sel = null; W.hover(0, 0, 0); drops++; notes = [];
    const sim = E.simulate(L, placed); running = sim; say('');
    W.play(sim.runs.map(r => Track.build(L, r)), (type, a, sig) => hear(type, a, sig, sim)); refresh();
  }
  function stop() { W.stop(); S.rolling(0); running = null; refresh(); }
  let lastP = null, lastT = 0;
  function hear(type, a, sig, sim) {
    if (type === 'speed') { const q = a.p; if (lastP && sig > lastT) S.rolling(Math.min(8, q.distanceTo(lastP) / (sig - lastT))); lastP = q.clone(); lastT = sig; return; }
    if (type === 'mark') {
      if (a.kind === 'cell') { const n = a.y + (sig ? P[a.cell.p].color + 12 : 0) % 4 + 1; notes.push(n); S.note(n, demo ? .05 : .13); if (a.hop !== undefined) S.spring(); if (a.cell.t === 'Y') S.flip(); }
      if (a.kind === 'blocked' && !demo) S.knock(5); return;
    }
    if (type === 'land') { lastP = null; lastT = 0; S.rolling(0); if (a.end === 'goal') { if (!demo) S.goal(notes); W.celebrate(L.color ? sig : 0); notes = []; } else if (!demo) S.miss(); return; }
    if (demo) return; // done
    if (sim.ok) return solved();
    const i = sim.runs.length - 1, r = sim.runs[i]; W.resetMarbles(); W.trail(a, true); running = null; const t = WHY(r); say(t, true); tell(t); refresh();
  }
  W.onBounce = v => { if (!demo) S.knock(v); };

  function solved() {
    running = null; const free = items.length - placed.length;
    if (mode === 'shop') { W.resetMarbles(); const used = E.simulate(L, placed).used, idle = placed.filter((_, i) => !used.has('p' + i)).length; ref.code = E.encode({ w: L.w, d: L.d, stack: L.stack, color: false, marbles: [0], fixed: L.fixed, tray: slim().map(q => q.p), solution: [] }); say(placed.length ? (idle ? 'It works, though some towers are never touched. Ready to share.' : 'It works. Ready to share as a puzzle.') : 'It works, but add a tower or two before you share it.'); refresh(); $('aShare').disabled = !placed.length; return; }
    won = true; const n = hints ? (hints > 1 ? 1 : 2) : 3, got = Math.max(1, Math.min(n, drops === 1 ? 3 : drops <= 4 ? 2 : 1)), before = total(); delete save.boards[ref.id];
    if (mode === 'level') save.stars[ref.id] = Math.max(save.stars[ref.id] || 0, got);
    if (mode === 'daily') save.daily[ref.day] = Math.max(save.daily[ref.day] || 0, got);
    if (mode === 'endless') save.endless[ref.kind] = (save.endless[ref.kind] || 0) + 1;
    const prize = MARBLES.find(m => m[2] > before && m[2] <= total()); if (prize) save.skin = prize[0]; store();
    const last = mode === 'level' && ref.i === 9, all = mode === 'level' && !nextLevel();
    $('wStars').innerHTML = stars(got).replace(/^<span[^>]*>|<\/span>$/g, ''); $('wStars').setAttribute('role', 'img'); $('wStars').setAttribute('aria-label', got + ' of 3 stars');
    $('wTitle').textContent = all ? 'All 60 solved' : got === 3 ? 'First drop!' : last ? CHAPTERS[ref.c][0] + ' complete' : 'Solved';
    const how = drops === 1 ? 'one drop' : drops + ' drops', h = hints ? ` and ${hints} hint${hints > 1 ? 's' : ''}` : '';
    $('wText').textContent = prize ? `New marble: ${prize[1]}. It is in your hand already.` : mode === 'daily' && streak() > 1 ? `Solved in ${how}${h}. ${streak()} days in a row.` : got === 3 ? 'Worked out in your head, right the first time.' : `Solved in ${how}${h}.` + (free > 0 ? ' And with a tower to spare.' : '');
    $('wNext').textContent = mode === 'daily' ? 'Done' : 'Next'; $('win').hidden = false; $('dock').style.visibility = 'hidden'; for (let i = 0; i < got; i++) setTimeout(() => S.star(i), 200 + i * 160);
    tell(`${$('wTitle').textContent}. ${got} stars.`); refresh(); if (doc.body.classList.contains('keys')) $('wNext').focus();
  }
  function nextLevel() { let { c, i } = ref; for (let k = 0; k < 60; k++) { i++; if (i > 9) { i = 0; c = (c + 1) % 6; } if (!save.stars[c + '-' + i]) return [c, i]; } return null; }
  function next() {
    if (mode === 'endless') return openEndless(ref.kind); if (mode !== 'level') return home();
    const n = ref.i < 9 ? [ref.c, ref.i + 1] : nextLevel(); if (!n) return home(); openLevel(...n);
  }

  // Puts one tower exactly where the solution has it.
  function hint() {
    if (busy() || !L.solution || !L.solution.length) return; const sol = L.solution, ok = i => { const it = placed[i]; return it && it.p === sol[i].p && it.x === sol[i].x && it.z === sol[i].z && (P[it.p].spin || it.r === sol[i].r); };
    // rebuild in solution order: keep what is already right, then add the next one
    const right = []; for (const q of sol) { const it = placed.find(a => !right.includes(a) && a.p === q.p && a.x === q.x && a.z === q.z && (P[a.p].spin || a.r === q.r) && E.baseOf(L, placed, placed.indexOf(a)) === E.baseOf(L, sol, sol.indexOf(q))); right.push(it || null); }
    const k = right.indexOf(null); if (k < 0) { say('Every tower is in the right place. Drop the marble.'); return; }
    snap(); hints++; const q = sol[k], it = items.find(a => a.p === q.p && !right.includes(a)); Object.assign(it, { x: q.x, z: q.z, r: q.r }); right[k] = it;
    const under = sol.filter((s, j) => j < k && s.x === q.x && s.z === q.z && !right[j]); // a tower needs what it stands on
    under.forEach(s => { const j = sol.indexOf(s), u = items.find(a => a.p === s.p && !right.includes(a)); if (u) { Object.assign(u, { x: s.x, z: s.z, r: s.r }); right[j] = u; } });
    const done = right.filter(Boolean), base = done.slice(); placed.forEach(a => { if (!base.includes(a) && E.canPlace(L, base, a.p, a.x, a.z) && !sol.some(s => s.x === a.x && s.z === a.z)) base.push(a); });
    placed = base; sel = null; S.place(1); touched(); W.glowAt(it.key, 1.6); say(`${P[it.p].name} goes here.`);
  }

  /* ---------- Screens ---------- */
  function show(id) { ['home', 'game'].forEach(s => { $(s).hidden = s !== id; }); $('dock').style.visibility = ''; if (id !== 'game') $('win').hidden = true; if (id !== 'home') making++; cv.style.cursor = id === 'home' ? 'default' : ''; }
  function home() {
    making++; if (W.playing()) W.stop(); S.rolling(0); closeSheet(); mode = 'home'; won = false; show('home'); $('win').hidden = true;
    const [c, i] = resume(), tot = total(), n = Object.keys(save.stars).length, st = streak(), t = save.daily[dayKey(new Date())];
    $('play').firstChild.textContent = n ? 'Continue' : 'Play'; $('playSub').textContent = n ? `${CHAPTERS[c][0]} ${i + 1}` : ''; $('sLevels').textContent = `${n} of 60 solved`; $('sDaily').textContent = t ? (st > 1 ? `Done, ${st} day streak` : 'Done for today') : st ? `Keep a ${st} day streak` : 'New every day';
    $('mSound').textContent = save.sound ? 'Sound on' : 'Sound off'; demoRun();
  }
  function resume() { const [c, i] = String(save.last).split('-').map(Number); if (!(c >= 0 && c < 6 && i >= 0 && i < 10)) return [0, 0]; if (!save.stars[save.last]) return [c, i]; const was = ref; ref = { c, i }; const n = nextLevel(); ref = was; return n || [0, 0]; }
  const SHOW = [[1, 9], [3, 6], [4, 6], [2, 7], [5, 7], [0, 9]]; let showN = 0;
  function demoRun() { // the home screen plays finished puzzles by itself
    const h = new Date().getHours(), t = h < 5 ? 5 : h < 9 ? 0 : h < 11 ? 1 : h < 15 ? 2 : h < 18 ? 3 : h < 21 ? 4 : 5; paint(t);
    const [c, i] = SHOW[showN++ % SHOW.length]; L = E.decode(LEVEL_CODES[c][i]); ref = { id: 'demo' }; W.setLevel(L, skins(L)); W.home(); placed = L.solution.map((q, k) => Object.assign({ key: 'd' + showN + '-' + k }, q)); W.drift(calm ? 0 : .10);
    demo = { wait: 1.3, runs: 0 }; W.sync([]); let k = 0; const me = demo; const drop = () => { if (demo !== me) return; W.sync(placed.slice(0, ++k)); if (k < placed.length) setTimeout(drop, calm ? 0 : 130); }; drop(); insets();
  }
  function tickDemo(dt) { if (W.playing() || doc.hidden) return; demo.wait -= dt; if (demo.wait > 0) return; if (demo.runs === 2) return demoRun(); demo.runs++; demo.wait = 1.6; const s = E.simulate(L, placed); notes = []; if (s.ok) W.play(s.runs.map(r => Track.build(L, r)), (a, b, c) => hear(a, b, c, s)); }

  let back = null;
  function sheet(title, note, html, ready) { back = doc.activeElement; $('shTitle').textContent = title; $('shNote').innerHTML = note || ''; $('shBody').innerHTML = html; $('sheet').hidden = false; $('sheet').scrollTop = 0; if (ready) ready($('shBody')); $('shBack').focus({ preventScroll: true }); }
  function closeSheet() { if ($('sheet').hidden) return; $('sheet').hidden = true; $('shBody').innerHTML = ''; if (mode !== 'home' && ref) { $('tray').dataset.for = ''; refresh(); } if (back && back.isConnected) back.focus({ preventScroll: true }); }
  const pics = (root, list) => { const d = Math.min(2, window.devicePixelRatio || 1); W.thumbs([...root.querySelectorAll('canvas')].map((c, i) => { c.width = c.clientWidth * d; c.height = c.clientHeight * d; return Object.assign({ canvas: c }, list[i]); })); };

  function sheetLevels() {
    const [rc, ri] = resume();
    sheet('Puzzles', `<svg><use href="#i-star"/></svg>${total()} of 180`, CHAPTERS.map(([n, what], c) => { const t = W.THEMES[c]; return `<section class="band" style="--bf:${hex(t.floor)};--bi:${t.ink}"><h3>${n}</h3><p>${what}</p><div class="nums">${CHAPTERS[c][2].map((nm, i) => { const o = unlocked(c, i), s = save.stars[c + '-' + i] || 0; return `<button data-go="${c}-${i}" ${o ? '' : 'disabled'} class="${c === rc && i === ri ? 'cur' : ''}" aria-label="${n} ${i + 1}, ${nm}${o ? s ? ', ' + s + ' stars' : '' : ', locked'}">${o ? i + 1 + stars(s) : icon('lock')}</button>`; }).join('')}</div></section>`; }).join(''),
      b => { const q = b.querySelector('.cur'); if (q && rc) q.scrollIntoView({ block: 'center' }); b.onclick = e => { const k = e.target.closest('[data-go]'); if (k) { S.start(); S.tap(); closeSheet(); openLevel(...k.dataset.go.split('-').map(Number)); } }; });
  }
  function sheetDaily() {
    const days = [6, 5, 4, 3, 2, 1, 0].map(dayAgo), st = streak(), d = days[6], t = W.THEMES[d.getDate() % 6], done = save.daily[dayKey(d)];
    sheet('Daily puzzle', '', `<div class="pad"><div class="opts"><button data-day="0" style="--of:${hex(t.floor)};--oi:${t.ink}"><span><b>${d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</b><small>${KINDNAME[DAYKIND[d.getDay()]]}. The same puzzle for everyone, every day.</small></span><em>${done ? 'Again' : 'Play'}</em></button></div><h3>${st ? st + (st === 1 ? ' day' : ' days') + ' in a row' : 'Missed one? Catch up.'}</h3><div class="week">${days.map((q, i) => `<button data-day="${6 - i}" class="${i === 6 ? 'now' : ''}"><small>${q.toLocaleDateString('en-GB', { weekday: 'short' })}</small>${q.getDate()}${stars(save.daily[dayKey(q)] || 0)}</button>`).join('')}</div><p class="note">The week starts gentle on Monday and gets harder up to the weekend.</p></div>`,
      b => { b.onclick = e => { const k = e.target.closest('[data-day]'); if (k) { S.start(); openDaily(dayAgo(+k.dataset.day)); } }; });
  }
  function sheetEndless() {
    const T = { gentle: ['Three towers, no tricks.', 0], tricky: ['Four towers and every kind of door.', 1], hard: ['Five towers on a small board.', 3], fiendish: ['Two marbles, springs and a bigger board.', 5] };
    sheet('Endless', '', `<div class="pad"><p class="note">A new puzzle every time. Each one is checked to have exactly one solution.</p><div class="opts">${Object.keys(T).map(k => { const t = W.THEMES[T[k][1]], n = save.endless[k] || 0; return `<button data-kind="${k}" style="--of:${hex(t.floor)};--oi:${t.ink}"><span><b>${KINDNAME[k]}</b><small>${T[k][0]}</small></span><em>${n ? n + ' solved' : 'Play'}</em></button>`; }).join('')}</div></div>`,
      b => { b.onclick = e => { const k = e.target.closest('[data-kind]'); if (k) { S.start(); openEndless(k.dataset.kind); } }; });
  }
  function sheetMarbles() {
    const n = total();
    sheet('Marbles', `<svg><use href="#i-star"/></svg>${n}`, `<div class="pad"><p class="note">Collect stars in the puzzles to unlock more. A puzzle solved on the first drop without hints earns three.</p><div class="grid">${MARBLES.map(m => `<button data-m="${m[0]}" class="${save.skin === m[0] ? 'on' : ''}" ${n >= m[2] ? '' : 'disabled'}><canvas></canvas><b>${m[1]}</b><small>${n >= m[2] ? (save.skin === m[0] ? 'In use' : 'Use this one') : m[2] + ' stars'}</small></button>`).join('')}</div></div>`,
      b => { pics(b, MARBLES.map(m => ({ ball: m[0] }))); b.onclick = e => { const k = e.target.closest('[data-m]'); if (k && !k.disabled) { save.skin = +k.dataset.m; store(); S.start(); S.note(5); sheetMarbles(); if (mode === 'home') demoRun(); } }; });
  }
  function sheetGuide() {
    const G = [['wedge', 'Chute', 'In through the top, out through the side.'], ['column', 'Shaft', 'The marble falls straight down inside, past every ring.'], ['bridge', 'Door', 'Rolls in one side and out the other.'], ['corner', 'Corner', 'Rolls in one side and leaves by the next one round.'], ['pocket', 'Drain', 'Rolls in through a side door and drops to the level below.'], ['pad', 'Spring', 'Leaps two squares the way the arrow points. Lands up to one level higher.'], ['seesaw', 'Switch', 'Flips after each marble, so the next one goes the other way.'], ['goalA', 'Dish', 'Catches a marble from above or from any side.']];
    sheet('How to play', '', `<div class="pad"><p>Put every coloured tower on the board so the marble rolls from the clear start tower into the red dish. Then drop it.</p><p class="note">${touch ? 'Drag a tower to place it and tap it to turn it. Drag the empty table to look around, and pinch to zoom.' : 'Drag a tower to place it and click it to turn it. Drag the empty table to look around, and scroll to zoom. Keys: 1 to 9 pick a tower, arrows and Enter place it, R turns it, Space drops, Z undoes, Q and E turn the board.'}</p>${G.map(g => `<div class="how"><canvas></canvas><span><b>${g[1]}</b>${g[2]}</span></div>`).join('')}<p class="note">A marble leaving a side door rolls one square across. If nothing meets it at that level, it falls onto whatever stands below.</p></div>`, b => pics(b, G.map(g => ({ p: g[0], r: g[0] === 'corner' ? 0 : 0 }))));
  }
  function sheetShare() {
    if (!ref.code) return; const code = ref.code;
    sheet('Share puzzle', '', `<div class="pad code"><p>Send this code to a friend. They get your towers in the tray and have to work out where they go. To play it, they open the Workshop and tap Load code.</p><input id="shCode" readonly aria-label="Puzzle code"><button class="go" id="shCopy">Copy code</button><button class="soft" id="shTry">Play it myself</button></div>`,
      b => { $('shCode').value = code; $('shCode').onclick = e => e.target.select(); $('shCopy').onclick = async () => { try { await navigator.clipboard.writeText(code); $('shCopy').textContent = 'Copied'; } catch (e) { $('shCode').select(); $('shCopy').textContent = 'Press and hold the code to copy'; } }; $('shTry').onclick = () => openCode(code); });
  }
  function sheetLoad() {
    sheet('Load a puzzle', '', `<div class="pad code"><label for="ldCode">Paste a puzzle code</label><input id="ldCode" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="55300-s110u310-b"><p class="note" id="ldMsg" role="alert"></p><button class="go" id="ldGo">Play</button></div>`,
      () => { const f = () => { if (!openCode($('ldCode').value)) $('ldMsg').textContent = 'That code does not work. Check that all of it was copied.'; }; $('ldGo').onclick = f; $('ldCode').onkeydown = e => { if (e.key === 'Enter') f(); }; });
  }
  function openCode(code) { const l = E.decode(code); if (!l || !l.tray.length || !l.fixed.some(f => P[f.p].goal)) return false; l.solution = []; if (l.tray.length <= 6) { const r = E.solve(l, { maxNodes: 60000, maxSolutions: 1, needAll: false }); if (r.solutions[0] && r.solutions[0].length === l.tray.length) l.solution = r.solutions[0]; } closeSheet(); open(l, { mode: 'custom', id: 'c' + E.hash(code), theme: E.hash(code) % 6, name: 'A friend’s puzzle', sub: l.tray.length + ' towers' }); return true; }

  /* ---------- Buttons ---------- */
  const on = (id, f) => $(id).addEventListener('click', () => { S.start(); f(); });
  on('play', () => { S.tap(); openLevel(...resume()); }); on('mLevels', sheetLevels); on('mDaily', sheetDaily); on('mEndless', sheetEndless); on('mShop', openShop); on('mMarbles', sheetMarbles); on('mGuide', sheetGuide); on('gGuide', sheetGuide);
  const sound = () => { save.sound = !save.sound; S.set(save.sound); store(); $('mSound').textContent = save.sound ? 'Sound on' : 'Sound off'; $('gSound').innerHTML = icon(save.sound ? 'on' : 'off'); $('gSound').setAttribute('aria-pressed', !save.sound); if (save.sound) S.note(4); };
  on('mSound', sound); on('gSound', sound); on('shBack', closeSheet); on('drop', go); on('aUndo', undo); on('aHint', hint); on('aShare', sheetShare); on('aLoad', sheetLoad);
  on('aClear', () => { if (!placed.length || W.playing()) return; snap(); placed = []; if (mode === 'shop') items = []; sel = null; S.lift(); say(''); touched(); });
  on('gBack', () => { if (W.playing()) W.stop(); if (mode === 'level') { const c = ref.c; home(); sheetLevels(); const b = $('shBody').children[c]; if (b) b.scrollIntoView(); } else home(); });
  on('wNext', next); on('wAgain', () => { won = false; $('win').hidden = true; $('dock').style.visibility = ''; placed = []; drops = 0; hints = 0; hist = []; W.resetMarbles(); touched(); });

  /* ---------- Start ---------- */
  const logo = [['G', 0x2a62ff], ['l', 0xf23d94], ['a', 0xff7d14], ['s', 0x0fc4a0], ['s', 0xffc400], ['f', 0x8443ff], ['a', 0xf23d94], ['l', 0x12b4ea], ['l', 0xff7d14]];
  doc.querySelector('h1').innerHTML = logo.map(([c, h]) => `<span style="color:${hex(h)}">${c}</span>`).join('');
  S.set(save.sound); $('gSound').innerHTML = icon(save.sound ? 'on' : 'off');
  try { W.init(cv, { quiet: calm }); } catch (e) { doc.querySelector('.menu').innerHTML = '<p class="how" style="display:block;background:#fff">This game draws in 3D and this browser has WebGL turned off. Try another browser, or turn on hardware acceleration.</p>'; throw e; }
  cv.addEventListener('webglcontextlost', e => { e.preventDefault(); setTimeout(() => location.reload(), 400); }); // the board is saved, so a reload is safe
  addEventListener('resize', () => { if (mode !== 'home' && ref) { $('tray').dataset.for = ''; refresh(); } insets(); });
  let lastF = 0;
  const loop = t => {
    requestAnimationFrame(loop); const dt = (t - lastF) / 1000; if (doc.hidden) { lastF = t; return; }
    if (!$('sheet').hidden && dt < .12) return; // little to draw behind a sheet
    lastF = t; if (demo) tickDemo(Math.min(dt, .1)); if (orbited && --orbited === 0) W.redrawThumbs(); W.frame(dt); if (dt < .2) W.measure(dt * 1000);
  };
  addEventListener('visibilitychange', () => { if (doc.hidden) S.rolling(0); });
  home(); requestAnimationFrame(t => { lastF = t; loop(t); }); if (doc.fonts) doc.fonts.ready.then(insets);
  window.Glassfall = { state: () => ({ mode, L, placed, items, sel, won, drops, hints, ref, save, sim: L && E.simulate(L, placed) }), openLevel, home, go, hint };
}
