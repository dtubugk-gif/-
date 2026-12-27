/* The game around the maze: screens, progress, coins, the daily maze and the endless run. */
(function () {
  'use strict';
  const doc = document, $ = id => doc.getElementById(id), { DT, clamp, H } = window.K, { N, PER, WORLDS } = window.Levels, LOOK = window.Worlds.LOOK, hex = n => typeof n === 'string' ? n : '#' + n.toString(16).padStart(6, '0');
  const S = window.Sound, I = window.Input, V = window.View, X = window.Skins, icon = n => `<svg><use href="#i-${n}"/></svg>`, touchy = matchMedia('(pointer:coarse)').matches;

  /* ---------- Saving: only on this device, under its own name ---------- */
  const KEY = 'gravityMaze2.v1', fresh = { lv: {}, coins: 0, own: ['steel'], skin: 'steel', mode: '', flat: null, sens: 1, snd: true, mus: true, vib: true, gho: true, tips: {}, day: {}, run: 0, lost: {} };
  let save = Object.assign({}, fresh); try { const d = JSON.parse(localStorage.getItem(KEY) || '{}'); for (const k in fresh) if (d[k] !== undefined && (fresh[k] === null || typeof d[k] === typeof fresh[k])) save[k] = d[k]; } catch (e) { /* storage is off: play on without it */ }
  const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { /* same */ } };
  const ghostGet = id => { try { return JSON.parse(localStorage.getItem(KEY + '.g.' + id) || 'null'); } catch (e) { return null; } }, ghostSet = (id, g) => { try { localStorage.setItem(KEY + '.g.' + id, JSON.stringify(g)); } catch (e) { /* full: the ghost is a bonus */ } };

  const done = i => !!save.lv[i], isBoss = i => i % PER === PER - 1, stars = i => save.lv[i] ? save.lv[i].s : 0, total = () => Object.values(save.lv).reduce((a, l) => a + l.s, 0);
  const worldOpen = w => w === 0 || done(w * PER - 1);
  function open(i) { const w = i / PER | 0; if (done(i)) return true; if (!worldOpen(w)) return false; let miss = 0; for (let k = w * PER; k < i; k++) if (!done(k)) miss++; return miss <= 1; } // one hard level never blocks the way
  const nextLevel = () => { for (let i = 0; i < N; i++) if (!done(i)) return i; return 0; };
  const nameOf = i => isBoss(i) ? window.BOSS_NAMES[i / PER | 0] : WORLDS[i / PER | 0] + ' ' + (i % PER + 1), clock = t => { const s = Math.max(0, t); return Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0'); }, exact = t => Math.floor(t / 60) + ':' + (t % 60).toFixed(1).padStart(4, '0');
  const dayKey = (n = 0) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - n); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }, streak = () => { let n = 0, i = save.day[dayKey()] ? 0 : 1; while (save.day[dayKey(i)]) { n++; i++; } return n; };
  const buzz = p => { if (save.vib && navigator.vibrate) try { navigator.vibrate(p); } catch (e) { /* not here */ } };

  /* ---------- State ---------- */
  let sim = null, map = null, mode = 'home', job = null, robot = null, tilt = [0, 0], acc = 0, tick = 0, last = 0, hold = 0, paused = false, over = false, coinRun = 0, coinAt = 0, tipQ = [], tipT = 0, hinted = false, rec = [], ghost = null, run = null, wake = null, noTilt = false, back = 'home', ended = 0;
  const pages = ['home', 'hud', 'map', 'shop', 'sheet', 'set', 'level'], show = (...l) => pages.forEach(p => { $(p).hidden = !l.includes(p); });
  function paint(w) { const [a, k, p] = LOOK[w].ui, r = doc.documentElement.style; r.setProperty('--acc', hex(a)); r.setProperty('--ink', hex(k)); r.setProperty('--pan', hex(p)); doc.querySelector('meta[name=theme-color]').content = hex(p); }
  function money() { $('coins').textContent = $('coins2').textContent = save.coins; $('allStars').textContent = total(); }
  const flash = (el, c) => { el.classList.remove(c); void el.offsetWidth; el.classList.add(c); };
  function big(t, sub, ms) { const b = $('big'); b.hidden = false; b.textContent = t; if (sub) { const s = doc.createElement('small'); s.textContent = sub; b.append(s); } b.style.animation = 'none'; void b.offsetWidth; b.style.animation = ''; clearTimeout(big.t); big.t = setTimeout(() => { b.hidden = true; }, ms || 1300); }
  function pop(x, y, t, c) { const [a, b] = V.screen(x, y), e = doc.createElement('b'); e.textContent = t; e.style.cssText = `left:${a}px;top:${b}px;color:${c || '#fff'}`; $('pops').append(e); setTimeout(() => e.remove(), 900); }

  /* ---------- Home: the robot plays behind the title ---------- */
  function home() {
    mode = 'home'; job = null; run = null; paused = false; I.playing = false; I.drop(); show('home'); quiet(); awake(false); const i = nextLevel(), w = i / PER | 0; paint(w); S.world(w); S.duck(1); money();
    $('playAt').textContent = done(0) || i ? nameOf(i) : 'השלב הראשון'; $('dayDot').hidden = !!save.day[dayKey()]; demo(w);
  }
  function demo(w) { const d = $('deck').getBoundingClientRect(), h = doc.querySelector('h1').getBoundingClientRect(), side = innerWidth > innerHeight && innerHeight < 560; V.hud(side ? 20 : h.bottom + 4, side ? 20 : d.height ? innerHeight - d.top + 6 : 230, side ? .26 : 0); map = Levels.get(w * PER + [3, 6, 2, 5, 4][Math.random() * 5 | 0]); sim = new Sim(map, {}); robot = new Robot(sim, { speed: 3.2 }); tilt = [0, 0]; hold = .7; V.load(sim, { skin: save.skin, demo: 1 }); }
  const quiet = () => { tipQ = []; $('tip').hidden = $('bHint').hidden = $('big').hidden = true; $('pops').textContent = ''; $('stick').hidden = true; };

  /* ---------- Starting a maze ---------- */
  const TIPS = [
    ['go', () => 1, () => save.mode === 'tilt' && I.fresh() ? 'הטו את הטלפון וגלגלו את הכדור אל העיגול הזוהר' : touchy ? 'גררו אצבע על המסך, והלוח יטה לשם. הגיעו לעיגול הזוהר' : 'חיצים במקלדת או גרירה עם העכבר. הגיעו לעיגול הזוהר'],
    ['star', m => m.id > 0 && m.stars.length, () => 'בכל מבוך יש שלושה כוכבים. אספו אותם בדרך'], ['hole', m => m.holes.length, () => 'זהירות, חורים. מי שנופל חוזר מיד, והכוכבים נשארים אצלו'], ['crown', m => m.id > 3 && !m.boss, () => 'שלושה כוכבים, בלי נפילות ובזמן? זה כתר'],
    ['gate', m => m.gates.length, () => 'המפתח פותח את השער שבצבע שלו'], ['ice', m => m.ice.some(Boolean), () => 'קרח: כמעט אין אחיזה. הטו בעדינות'], ['crumb', m => m.crumble.length, () => 'אריחים סדוקים נופלים אחרי רגע. אל תעצרו עליהם'], ['vent', m => m.vents.length, () => 'פתחי אש: חכו שהלהבה תיכבה ואז עברו'],
    ['wind', m => m.wind.length, () => 'הרוח דוחפת בכיוון החצים. הטו נגדה'], ['pad', m => m.pads.length, () => 'משטח צהוב מקפיץ את הכדור מעל הקירות'], ['port', m => m.portals.length, () => 'שערים באותו צבע מחוברים זה לזה'], ['door', m => m.doors.length, () => 'הדלתות עולות ויורדות. תפסו את הרגע'],
    ['bump', m => m.bumpers.length && !m.boss, () => 'הכפתורים הוורודים מעיפים את הכדור'], ['boost', m => m.boosts.length, () => 'פס מהירות: הוא יורה את הכדור קדימה'], ['dark', m => m.dark, () => 'חשוך כאן. עברו ליד הפנסים כדי להדליק אותם'], ['pat', m => m.patrols.length, () => 'השומרים הקוצניים הולכים הלוך ושוב. חכו שיתרחקו'],
    ['spin', m => m.spinners.length, () => 'המוט מסתובב כל הזמן. היכנסו מאחוריו'], ['mag', m => m.magnets.length, () => 'סגול מושך את הכדור, כתום דוחה אותו'], ['check', m => m.check, () => 'הדגל שומר את המקום: אחריו חוזרים אליו ולא להתחלה'], ['boss', m => m.boss, () => 'אספו שלושה כדורים ירוקים, ואז התנגשו במפלצת']
  ];
  function begin(j) { // j: {kind:'level', id} | {kind:'day'} | {kind:'run'}
    job = j; mode = 'play'; paused = over = hinted = false; ended = 0; coinRun = 0; rec = []; ghost = null; quiet();
    if (j.kind === 'level') map = Levels.get(j.id); else { const e = j.e; map = Levels.remix(e[0], e[1], e[2]); map.id = -1; map.par = e[3]; }
    sim = new Sim(map, { hearts: j.kind === 'level' && map.boss ? Math.min(8, 3 + (save.lost[map.world] || 0)) : 3 }); robot = null; const w = map.world; paint(w); S.world(w); S.duck(1); show('hud'); I.drop(); I.playing = true; I.x = I.y = 0; tilt = [0, 0]; acc = 0; hold = map.boss ? .3 : .75;
    $('hBoss').hidden = !map.boss; $('mid').hidden = $('hStars').hidden = !!map.boss; $('hName').textContent = j.kind === 'level' ? nameOf(j.id) : j.kind === 'day' ? 'מבוך יומי' : 'מבוך ' + (run.n + 1); $('hTime').className = ''; hudStars(); if (map.boss) hudBoss();
    const box = $('hud').getBoundingClientRect(); V.hud(box.bottom + 8, 26); V.load(sim, { skin: save.skin }); if (V.info().follow && !map.boss) hold = 1.25;
    if (j.kind === 'level' && save.gho && !map.boss) ghost = ghostGet(j.id);
    if (map.boss) big(sim.boss.name, 'זהו השלב האחרון של עולם ' + WORLDS[w], 2300); else if (j.kind === 'run') big('מבוך ' + (run.n + 1), '', 900);
    tipQ = TIPS.filter(t => !save.tips[t[0]] && t[1](map)).slice(0, 2); tipT = map.boss ? 2.3 : .4; awake(true);
  }
  const hudStars = () => { const l = $('hStars').children, n = sim.star.filter(Boolean).length; for (let i = 0; i < 3; i++) l[i].classList.toggle('on', i < n); $('hStars').setAttribute('aria-label', n + ' מתוך 3 כוכבים'); };
  const hudBoss = () => { const b = sim.boss; doc.querySelector('.hp i').style.width = 100 * b.hp / b.max + '%'; $('hearts').innerHTML = Array.from({ length: b.maxHearts }, (_, i) => icon('heart').replace('<svg', `<svg class="${i < b.hearts ? '' : 'off'}"`)).join(''); };
  async function awake(on) { try { if (on && !wake && navigator.wakeLock) { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } else if (!on && wake) { wake.release(); wake = null; } } catch (e) { wake = null; } } // tilting never touches the screen, so keep it lit

  let want = null; // what to start once we know how the player holds the phone
  async function play(j) {
    S.start(); S.play('tap'); want = j; if (busy) return; busy = true;
    if (!save.mode) save.mode = touchy ? 'tilt' : 'touch';
    if (save.mode === 'tilt' && !noTilt && !I.fresh()) { const ok = await I.start(); if (!ok) noTilt = true; } busy = false; I.mode = save.mode;
    if (save.mode === 'tilt' && I.fresh()) { stayUpright(); if (!save.flat) return askLevel(() => begin(want)); I.flat = save.flat; }
    store(); begin(j);
  }
  function stayUpright() { // full screen and locked upright where the browser allows it. Never waited for: some browsers never answer
    if (!touchy) return; const e = doc.documentElement, lock = () => { try { const o = screen.orientation; if (o && o.lock) o.lock('portrait').catch(() => {}); } catch (x) { /* not here */ } };
    try { if (!doc.fullscreenElement && e.requestFullscreen) e.requestFullscreen({ navigationUI: 'hide' }).then(lock, () => {}); else lock(); } catch (x) { /* not here */ }
  }
  let busy = false, levelled = null;
  function askLevel(then) { levelled = then; rest = null; paused = true; I.playing = false; show('level'); $('lvGo').focus(); }
  $('lvGo').onclick = () => { I.level(); save.flat = I.flat.slice(); store(); S.play('check'); paused = false; const f = levelled; levelled = null; if (f) f(); };

  function dayMaze() { const k = dayKey(), l = Levels.seeds.extra, wd = new Date().getDay(); let h = 7; for (const c of k) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; const q = [.45, .1, .2, .3, .45, .6, .8][wd]; return l[Math.floor(clamp(q * l.length + h % 50 - 10, 0, l.length - 1))]; }
  function nextRun() { const l = Levels.seeds.extra, q = Math.min(l.length - 1, Math.floor(run.n * 11 + Math.random() * 26)); begin({ kind: 'run', e: l[q] }); if (run.n === 0) run.left = map.par * 1.9 + 14; else run.left += map.par * Math.max(.8, 1.25 - run.n * .025); }

  /* ---------- Things that happen in the maze ---------- */
  function events() {
    for (const e of sim.ev) {
      V.event(e); if (mode === 'home') continue; const n = e.t;
      if (n === 'coin') { coinRun = sim.t - coinAt < 1.4 ? coinRun + 1 : 0; coinAt = sim.t; S.play('coin', e, coinRun); } else if (n !== 'hit' || e.v > .9) S.play(n === 'lost' ? 'lost' : n, e);
      if (n === 'hit') { if (e.v > 2.2) buzz(Math.min(28, e.v * 4 | 0)); } else if (n === 'star') { hudStars(); flash($('hStars').children[e.n - 1], 'on'); pop(e.x, e.y, e.n === 3 ? 'שלושה כוכבים!' : 'כוכב!', '#ffd24a'); buzz(30); } else if (n === 'save') { pop(e.x, e.y, 'ניצלתם!', '#9affc8'); buzz([12, 30, 12]); } else if (n === 'check') pop(e.x, e.y, 'המקום נשמר', '#9affc8'); else if (n === 'bump' || n === 'strike') buzz(18);
      else if (n === 'die' || n === 'ouch') { buzz(n === 'ouch' ? 90 : 60); flash($('flash'), 'go1'); if (sim.boss) hudBoss(); } else if (n === 'charged') { big('עכשיו!', 'התנגשו במפלצת'); buzz([20, 40, 60]); } else if (n === 'bossHit' || n === 'bossDie') { hudBoss(); buzz([60, 40, 120]); if (n === 'bossDie') big('ניצחתם!', '', 1900); } else if (n === 'attack' && e.kind !== 'aim') buzz(10);
    }
    sim.ev.length = 0;
  }
  function finish() { // the maze is over, one way or the other
    over = true; I.playing = false; I.drop(); $('bHint').hidden = $('tip').hidden = true; tipQ = []; $('stick').hidden = true; const won = sim.state === 'won', coins = sim.coin.filter(Boolean).length, st = map.boss ? (sim.boss.hits < 2 ? 3 : sim.boss.hits < 4 ? 2 : 1) : sim.star.filter(Boolean).length;
    if (!won) { save.lost[map.world] = (save.lost[map.world] || 0) + 1; store(); return sheet({ t: 'כמעט!', p: 'בפעם הבאה יש לכם לב נוסף.', b: [['שוב', () => begin(job)], ['לתפריט', home, 1]] }); }
    if (job.kind === 'run') { run.n++; run.coins += coins; run.left += st * 4; save.coins += coins; const best = run.n > save.run; if (best) save.run = run.n; store(); return nextRun(); }
    if (job.kind === 'day') { const k = dayKey(), first = !save.day[k], old = save.day[k]; if (first) for (const q of Object.keys(save.day).slice(0, -60)) delete save.day[q]; save.day[k] = { t: old ? Math.min(old.t, sim.time) : sim.time, s: Math.max(old ? old.s : 0, st) }; const n = streak(), gift = first ? Math.min(150, 40 + n * 10) : 0; save.coins += coins + gift; store(); return sheet({ s: st, t: 'המבוך היומי מאחוריכם', p: n > 1 ? n + ' ימים ברצף. מחר מחכה מבוך חדש.' : 'מחר מחכה מבוך חדש.', d: [['זמן', exact(sim.time)], ['השיא היום', exact(save.day[k].t)], ['מטבעות', '+' + (coins + gift)]], b: [['לתפריט', home], ['לשפר את הזמן', () => begin(job), 1]] }); }
    const id = job.id, old = save.lv[id], par = map.par, crown = !map.boss ? st === 3 && !sim.falls && sim.time <= par : sim.boss.hits === 0, better = !old || sim.time < old.t; let gift = Math.max(0, st - (old ? old.s : 0)) * 10 + (crown && !(old && old.c) ? 30 : 0), prize = null;
    if (map.boss && !old) { gift += 100; prize = X.list.find(s => s.b === map.world); if (prize && !save.own.includes(prize.id)) save.own.push(prize.id); else prize = null; }
    save.lv[id] = { s: Math.max(st, old ? old.s : 0), t: better ? +sim.time.toFixed(2) : old.t, c: crown || !!(old && old.c) ? 1 : 0 }; save.coins += coins + gift; if (better && !map.boss && rec.length < 2400) ghostSet(id, rec); store(); if (crown) S.play('crown');
    const nx = id + 1 < N ? id + 1 : -1, all = id === N - 1;
    sheet({ s: st, ball: prize, t: all ? 'סיימתם את כל המבוכים!' : prize ? 'ניצחתם את ' + window.BOSS_NAMES[map.world] : crown ? 'מושלם, קיבלתם כתר' : st === 3 ? 'כל הכוכבים!' : 'יצאתם מהמבוך', p: prize ? `זכיתם בכדור "${prize.n}"` + (nx > 0 ? `, ועולם ${WORLDS[map.world + 1]} נפתח.` : '.') : crown ? '' : map.boss ? 'בלי להיפגע בכלל? זה שווה כתר.' : st < 3 ? 'נשארו כוכבים במבוך.' : sim.falls ? 'בלי נפילות ובזמן? זה שווה כתר.' : 'עוד קצת מהר יותר, ויש כתר.', d: map.boss ? [['זמן', exact(sim.time)], ['פגיעות', sim.boss.hits], ['מטבעות', '+' + (coins + gift)]] : [['זמן', exact(sim.time), better && old ? 'שיא חדש' : ''], ['יעד', exact(par)], ['מטבעות', '+' + (coins + gift)]], b: [nx > 0 ? ['הבא', () => play({ kind: 'level', id: nx })] : ['לתפריט', home], [prize ? 'להשתמש בכדור' : 'שוב', prize ? () => { save.skin = prize.id; store(); home(); } : () => begin(job), 1], ['עולמות', () => worlds(map.world), 1]] });
  }
  function runOver() { over = true; I.playing = false; I.drop(); quiet(); S.play('lost'); buzz(120); const n = run.n, best = n > 0 && n >= save.run; store(); sheet({ t: n ? 'עברתם ' + (n === 1 ? 'מבוך אחד' : n + ' מבוכים') : 'נגמר הזמן', p: best ? 'זה השיא שלכם.' : save.run ? 'השיא שלכם: ' + save.run : 'כל מבוך שעוברים מוסיף זמן.', d: n ? [['מבוכים', n], ['השיא', save.run], ['מטבעות', '+' + run.coins]] : null, b: [['שוב', startRun], ['לתפריט', home, 1]] }); }
  const startRun = () => { run = { n: 0, left: 60, coins: 0 }; nextRun(); };

  /* ---------- Cards ---------- */
  function sheet(o) {
    show('hud', 'sheet'); $('hud').hidden = true; $('shT').textContent = o.t; $('shP').textContent = o.p || ''; $('shP').hidden = !o.p; $('shStars').hidden = o.s === undefined; const l = $('shStars').children; for (let i = 0; i < 3; i++) { l[i].classList.remove('on'); if (o.s > i) flash(l[i], 'on'); }
    $('shBall').hidden = !o.ball; if (o.ball) X.paint($('shBall'), o.ball, .5); $('shD').hidden = !o.d; $('shD').innerHTML = ''; for (const [k, v, x] of o.d || []) { const d = doc.createElement('div'), a = doc.createElement('dt'), b = doc.createElement('dd'); a.textContent = x || k; b.textContent = v; b.dir = 'ltr'; d.append(a, b); $('shD').append(d); }
    const B = $('shB'); B.innerHTML = ''; const mk = ([t, f, alt]) => { const b = doc.createElement('button'); b.className = 'go small' + (alt ? ' alt' : ''); b.textContent = t; b.onclick = () => { S.play('tap'); f(); }; return b; }, alt = o.b.filter(b => b[2]); o.b.filter(b => !b[2]).forEach(b => B.append(mk(b))); for (let i = 0; i < alt.length; i += 2) { if (alt.length - i > 1) { const p = doc.createElement('div'); p.className = 'pair'; p.append(mk(alt[i]), mk(alt[i + 1])); B.append(p); } else B.append(mk(alt[i])); } B.querySelector('button').focus({ preventScroll: true });
  }
  function pause() { if (mode !== 'play' || over || paused || levelled) return; paused = true; I.playing = false; I.drop(); S.duck(.35); S.roll(0, 0, 1); $('big').hidden = true; sheet({ t: 'הפסקה', p: job.kind === 'level' ? nameOf(job.id) : '', b: [['ממשיכים', resume], ['מההתחלה', () => job.kind === 'run' ? startRun() : begin(job), 1], ['הגדרות', () => settings('pause'), 1], ...(save.mode === 'tilt' && I.fresh() ? [['כיול', () => askLevel(resume), 1]] : []), ['עולמות', () => worlds(map.world), 1], ...(save.mode === 'tilt' && I.fresh() ? [['לתפריט', home, 1]] : [['לתפריט', home, 1]])] }); }
  function resume() { paused = false; I.playing = true; I.x = I.y = 0; S.duck(1); show('hud'); acc = 0; hold = Math.max(hold, .35); }

  /* ---------- Settings ---------- */
  function settings(from) { back = from; show('set'); if (from === 'home') $('home').hidden = false; sets(); $('seX').focus({ preventScroll: true }); }
  function sets(msg) { const t = (save.mode || (touchy ? 'tilt' : 'touch')) === 'tilt'; $('cTilt').classList.toggle('sel', t); $('cTouch').classList.toggle('sel', !t); $('cTilt').setAttribute('aria-pressed', t); $('cTouch').setAttribute('aria-pressed', !t); $('cLevel').hidden = !(t && I.fresh()) && !msg; $('cLevel').textContent = msg || 'כיול: ככה זה ישר'; $('sens').value = save.sens; $('oSnd').checked = save.snd; $('oMus').checked = save.mus; $('oVib').checked = save.vib; $('oGho').checked = save.gho; }
  $('cTilt').onclick = async () => { S.start(); noTilt = false; save.mode = I.mode = 'tilt'; const ok = I.fresh() || await I.start(); if (!ok) { save.mode = I.mode = 'touch'; noTilt = true; sets(window.claude ? 'כאן אין חיישן הטיה. בדפדפן של הטלפון זה עובד' : 'לא מצאנו חיישן הטיה במכשיר הזה'); } else { if (save.flat) I.flat = save.flat; sets(); } store(); };
  $('cTouch').onclick = () => { save.mode = I.mode = 'touch'; store(); sets(); S.play('tap'); };
  $('cLevel').onclick = () => { if (!I.fresh()) return; I.level(); save.flat = I.flat.slice(); store(); S.play('check'); sets('נשמר'); };
  $('sens').oninput = e => { save.sens = I.sens = +e.target.value; store(); }; const opt = (id, k, f) => { $(id).onchange = e => { save[k] = e.target.checked; store(); f && f(); S.start(); S.play('tap'); }; }; const snd = () => { S.on = save.snd; S.music = save.mus; S.set(); }; opt('oSnd', 'snd', snd); opt('oMus', 'mus', snd); opt('oVib', 'vib', () => buzz(30)); opt('oGho', 'gho');
  $('seX').onclick = () => { S.play('tap'); if (back === 'pause') { paused = false; pause(); } else show('home'); };

  /* ---------- World map ---------- */
  function mini(c, id) { const m = Levels.get(id), L = LOOK[m.world], k = Math.min(c.width / m.w, c.height / m.h) * .96, g = c.getContext('2d'), ox = (c.width - m.w * k) / 2, oy = (c.height - m.h * k) / 2; g.translate(ox, oy); g.fillStyle = hex(L.floor[0]); for (let i = 0; i < m.w * m.h; i++) if (m.mask[i]) g.fillRect(i % m.w * k, (i / m.w | 0) * k, k + .5, k + .5); g.strokeStyle = hex(m.world === 7 ? L.cap : L.side); g.lineWidth = Math.max(1.6, k * .2); g.lineCap = 'round'; g.beginPath(); for (let y = 0; y < m.h; y++) for (let x = 0; x <= m.w; x++) if (m.vw[x + y * (m.w + 1)]) { g.moveTo(x * k, y * k); g.lineTo(x * k, (y + 1) * k); } for (let y = 0; y <= m.h; y++) for (let x = 0; x < m.w; x++) if (m.hw[x + y * m.w]) { g.moveTo(x * k, y * k); g.lineTo((x + 1) * k, y * k); } g.stroke(); g.fillStyle = hex(L.goal); g.beginPath(); g.arc(m.goal[0] * k, m.goal[1] * k, k * .36, 0, 7); g.fill(); }
  const BLURB = ['עץ, אור חם וצעדים ראשונים', 'קרח חלק מתחת לזוהר הצפון', 'אריחים שנופלים ואש שמתפרצת', 'רוחות חזקות ומשטחי קפיצה', 'שערים בקרקעית הים', 'מפתחות, שערים ודלתות אבן', 'ניאון, כפתורים קופצים ומהירות', 'חושך, פנסים ושומרים', 'מוטות מסתובבים בלב המכונה', 'מגנטים, וכל מה שלמדתם']; let seen = null, thumbs = [];
  function worlds(at) {
    mode = 'home'; paused = false; job = null; I.playing = false; quiet(); awake(false); S.duck(1); show('map'); money(); const box = $('worlds'), cur = nextLevel(); at = at === undefined ? cur / PER | 0 : at; paint(at); thumbs = []; if (seen) seen.disconnect(); box.innerHTML = ''; const cv = new Map();
    seen = new IntersectionObserver(l => l.forEach(e => { if (e.isIntersecting && cv.has(e.target)) { thumbs.push([e.target, cv.get(e.target)]); cv.delete(e.target); } }), { root: box, rootMargin: '300px' });
    for (let w = 0; w < 10; w++) {
      const s = doc.createElement('section'), [a, k, p] = LOOK[w].ui, sum = Array.from({ length: PER }, (_, i) => stars(w * PER + i)).reduce((x, y) => x + y, 0), opn = worldOpen(w); s.className = 'world'; s.id = 'w' + w; s.style.cssText = `--acc:${hex(a)};--ink:${hex(k)};--pan:${hex(p)};--deep:color-mix(in srgb,${hex(p)} 72%,#000);--soft:color-mix(in srgb,${hex(p)} 78%,#fff)`; s.innerHTML = `<h3>${WORLDS[w]}<small>${icon('star')}<span dir="ltr">${sum}/${PER * 3}</span></small></h3><p>${opn ? BLURB[w] : 'נפתח אחרי שמנצחים את ' + window.BOSS_NAMES[w - 1]}</p>`; const g = doc.createElement('div'); g.className = 'lv';
      for (let n = 0; n < PER; n++) { const i = w * PER + n, b = doc.createElement('button'), o = open(i), l = save.lv[i]; b.className = (isBoss(i) ? 'boss ' : '') + (l ? 'won ' : '') + (!o ? 'shut' : i === cur ? 'now' : ''); b.disabled = !o; b.setAttribute('aria-label', nameOf(i) + (o ? l ? `, ${l.s} כוכבים` : '' : ', נעול')); let h = ''; if (isBoss(i)) h = icon('boss') + `<b>${o ? 'מפלצת' : ''}</b>`; else { const c = doc.createElement('canvas'); c.width = 96; c.height = 124; b.append(c); cv.set(c, i); h = `<b>${n + 1}</b>` + (o ? '' : icon('lock')); } if (l) h += `<span>${[0, 1, 2].map(q => icon('star').replace('<svg', `<svg class="${q < l.s ? 'on' : ''}"`)).join('')}</span>` + (l.c ? icon('crown').replace('<svg', '<svg class="crown"') : ''); b.insertAdjacentHTML('beforeend', h); b.onclick = () => play({ kind: 'level', id: i }); g.append(b); }
      s.append(g); box.append(s);
    }
    cv.forEach((_, c) => seen.observe(c)); const t = $('w' + at); box.scrollTop = t.offsetTop - box.offsetTop;
  }

  /* ---------- Balls ---------- */
  let pick = 'steel', spinA = 0; function shop() { mode = 'home'; quiet(); show('shop'); money(); pick = save.skin; const box = $('skins'); if (!box.children.length) for (const s of X.list) { const b = doc.createElement('button'), c = doc.createElement('canvas'); c.width = c.height = 128; b.dataset.id = s.id; b.append(c); b.insertAdjacentHTML('beforeend', `<span>${s.n}</span><small></small>`); b.onclick = () => { pick = s.id; S.start(); S.play('tap'); skins(); }; box.append(b); thumbs.push([c, s]); } skins(); }
  function skins() {
    for (const b of $('skins').children) { const s = X.get(b.dataset.id), own = save.own.includes(s.id); b.className = (own ? '' : 'no ') + (s.id === pick ? 'sel' : ''); b.setAttribute('aria-pressed', s.id === pick); b.lastChild.innerHTML = s.id === save.skin ? 'בשימוש' : own ? 'שלכם' : s.b !== undefined ? icon('boss') + WORLDS[s.b] : icon('coin') + s.p; }
    const s = X.get(pick), own = save.own.includes(pick), b = $('skBuy'); $('skName').textContent = s.n; $('skRare').textContent = X.RARE[s.r] || ''; $('skRare').style.color = X.RC[s.r] || ''; b.disabled = pick === save.skin || (!own && (s.b !== undefined || save.coins < s.p)); b.innerHTML = pick === save.skin ? 'בשימוש' : own ? 'לשחק איתו' : s.b !== undefined ? 'פרס על ' + window.BOSS_NAMES[s.b] : save.coins < s.p ? `חסרים ${s.p - save.coins} ${icon('coin')}` : `לקנות ב־${s.p} ${icon('coin')}`;
  }
  $('skBuy').onclick = () => { const s = X.get(pick); if (!save.own.includes(pick)) { if (s.b !== undefined || save.coins < s.p) return; save.coins -= s.p; save.own.push(pick); S.play('buy'); buzz(40); } else S.play('tap'); save.skin = pick; store(); money(); skins(); };

  /* ---------- Buttons and keys ---------- */
  $('bPlay').onclick = () => play({ kind: 'level', id: nextLevel() }); $('bMap').onclick = () => { S.start(); S.play('tap'); worlds(); }; $('bSkin').onclick = () => { S.start(); S.play('tap'); shop(); }; $('bDay').onclick = () => play({ kind: 'day', e: dayMaze() }); $('bRun').onclick = () => { run = { n: 0, left: 60, coins: 0 }; const l = Levels.seeds.extra; play({ kind: 'run', e: l[Math.random() * 26 | 0] }).then(() => { if (run) run.left = (map.par || 30) * 1.9 + 14; }); };
  $('bSet').onclick = () => { S.start(); S.play('tap'); settings('home'); }; $('bPause').onclick = () => { S.play('tap'); pause(); }; doc.querySelectorAll('.back').forEach(b => { b.onclick = () => { S.play('tap'); home(); }; });
  $('bHint').onclick = () => { const r = new Robot(sim, {}); V.path(r.route()); $('bHint').hidden = true; hinted = sim.time; S.play('lamp'); };
  addEventListener('keydown', e => { if (e.code === 'Escape' || e.code === 'KeyP') { if (levelled) return; if (mode === 'play' && !over) { if (!paused) pause(); else if (!$('set').hidden) $('seX').click(); else resume(); } else if (!$('set').hidden) $('seX').click(); else if (!$('map').hidden || !$('shop').hidden) home(); } else if (e.code === 'KeyR' && mode === 'play' && !paused && !over && job.kind !== 'run') begin(job); });
  doc.addEventListener('visibilitychange', () => { if (doc.hidden) { pause(); S.sleep(true); } else { S.sleep(false); last = 0; if (mode === 'play') awake(true); } }); doc.addEventListener('contextmenu', e => e.preventDefault()); let rz = 0; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { V.resize(); if (mode === 'home' && !$('home').hidden && sim) { const d = $('deck').getBoundingClientRect(), h = doc.querySelector('h1').getBoundingClientRect(), side = innerWidth > innerHeight && innerHeight < 560; V.hud(side ? 20 : h.bottom + 4, side ? 20 : innerHeight - d.top + 6, side ? .26 : 0); } }, 60); });
  I.bind($('view')); I.onstick = (s, x, y) => { const e = $('stick'); if (!s) { e.hidden = true; return; } e.hidden = false; e.style.left = s.ox + 'px'; e.style.top = s.oy + 'px'; e.firstElementChild.style.transform = `translate(${x || 0}px,${y || 0}px)`; };

  /* ---------- The clockwork ---------- */
  let slow = 0, quick = 0, dpr = Math.min(2, devicePixelRatio || 1), shown = '', rest = null;
  function frame(now) {
    requestAnimationFrame(frame); const raw = last ? (now - last) / 1000 : 1 / 60; last = now; const dt = Math.min(.05, raw);
    if (raw < .2) { slow = slow * .97 + (raw > .024 ? 1 : 0) * .03; quick++; if (slow > .6 && quick > 90 && dpr > 1) { dpr = Math.max(1, dpr - .35); V.quality(dpr); slow = 0; quick = 0; } } // a slow phone gets fewer pixels, not a slower ball
    while (thumbs.length && performance.now() - now < 10) { const [c, what] = thumbs.shift(); if (typeof what === 'number') mini(c, what); else X.paint(c, what, .5); }
    if (!$('shop').hidden) { spinA += dt * .9; if (quick % 2) X.paint($('spin'), X.get(pick), spinA); S.pump(); return; } if (!$('map').hidden) { S.pump(); return; }
    if (!$('level').hidden) { const k = 1 - Math.exp(-dt * 3); rest = rest ? [rest[0] + (I.raw[0] - rest[0]) * k, rest[1] + (I.raw[1] - rest[1]) * k] : I.raw.slice(); const b = I.lean(I.raw[0], I.raw[1], rest).map(v => v * 3); $('dial').firstElementChild.style.transform = `translate(${clamp(b[0], -.8, .8) * 62}px,${clamp(b[1], -.8, .8) * 62}px)`; }
    if (!sim) return; const demoing = mode === 'home'; let input = demoing ? tilt : I.read(dt);
    if (!paused && !(over && ended > 1)) {
      if (hold > 0) hold -= dt; else { acc += dt; while (acc >= DT) { acc -= DT; if (demoing && tick % 6 === 0) { const g = robot.think(); tilt = [tilt[0] + (g[0] - tilt[0]) * .3, tilt[1] + (g[1] - tilt[1]) * .3]; input = tilt; } sim.step(input[0], input[1]); if (tick++ % 24 === 0 && !demoing && sim.state === 'play' && rec.length < 2400) { const k = Math.round(sim.time * 10) * 2; rec[k] = Math.round(sim.b.x * 50); rec[k + 1] = Math.round(sim.b.y * 50); } if (sim.ev.length) events(); if (sim.state === 'won' || sim.state === 'lost') { if (sim.wait > (demoing ? 1.6 : map.boss ? .5 : .95)) break; } } }
      if (demoing) { if (sim.wait > 1.5 && sim.state === 'won' || sim.time > 70) demo(map.world); } else play1(dt);
    }
    if (mode === 'play' && !over && ghost && !paused) { const k = sim.time * 10, i = Math.floor(k) * 2, f = k % 1; if (ghost[i + 3] !== undefined && ghost[i] !== null) { const far = Math.abs(ghost[i + 2] - ghost[i]) + Math.abs(ghost[i + 3] - ghost[i + 1]) > 90; V.ghost(far ? [ghost[i] / 50, ghost[i + 1] / 50] : [(ghost[i] + (ghost[i + 2] - ghost[i]) * f) / 50, (ghost[i + 1] + (ghost[i + 3] - ghost[i + 1]) * f) / 50]); } else V.ghost(null); }
    V.freeze = paused; V.draw(paused ? dt * .0001 : dt, input[0], input[1]); if (!demoing && !paused && !over) { const b = sim.b, c = sim.cell(); S.roll(Math.hypot(b.vx, b.vy), c >= 0 && map.ice[c], !b.ground || sim.state !== 'play'); } else S.roll(0, 0, 1); S.pump(!!(map.boss && !demoing));
  }
  function play1(dt) { // the parts of a maze that follow the clock on the wall
    if (over) { ended += dt; return; } const late = job.kind === 'run' ? '' : !map.boss && sim.time > map.par ? 'late' : '', t = job.kind === 'run' ? clock(Math.ceil(run.left)) : clock(sim.time); if (t !== shown) { shown = t; $('hTime').textContent = t; if (job.kind === 'run' && run.left < 10) S.play('beep', { hi: run.left < 4 }); } $('hTime').className = job.kind === 'run' && run.left < 10 ? 'hurry' : late;
    if (job.kind === 'run' && hold <= 0 && sim.state !== 'won') { run.left -= dt; if (run.left <= 0) return runOver(); }
    if (tipT > 0) { tipT -= dt; if (tipT <= 0) { $('tip').hidden = true; if (tipQ.length) { const q = tipQ.shift(); save.tips[q[0]] = 1; store(); $('tip').textContent = q[2](); $('tip').hidden = false; tipT = 5.2; } } }
    if (!map.boss && job.kind !== 'run' && $('tip').hidden && !tipQ.length && $('bHint').hidden && sim.state === 'play' && sim.time - (hinted || 0) > (hinted ? 25 : Math.max(30, map.par * 1.3)) || (sim.falls > 2 && !hinted && !map.boss && job.kind !== 'run' && $('tip').hidden && sim.state === 'play')) $('bHint').hidden = false;
    if ((sim.state === 'won' && sim.wait > (map.boss ? .5 : .9)) || (sim.state === 'lost' && sim.wait > .8)) finish();
  }

  /* ---------- Go ---------- */
  if (!X.list.some(s => s.id === save.skin)) save.skin = 'steel'; I.sens = save.sens; I.mode = save.mode || 'tilt'; if (save.flat) I.flat = save.flat; S.on = save.snd; S.music = save.mus; V.calm = matchMedia('(prefers-reduced-motion:reduce)').matches; paint(nextLevel() / PER | 0);
  requestAnimationFrame(() => setTimeout(() => {
    try { V.init($('view')); } catch (e) { $('load').textContent = 'הדפדפן הזה לא מצליח להציג תלת־ממד. נסו דפדפן אחר או מכשיר אחר.'; return; }
    $('load').hidden = true; $('deck').hidden = false; home(); requestAnimationFrame(frame); window.GM = { get sim() { return sim; }, get map() { return map; }, save, begin, home, worlds, shop, get state() { return { mode, paused, over, job, run }; } };
  }, 30)); void H;
})();
