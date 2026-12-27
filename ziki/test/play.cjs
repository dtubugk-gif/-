// Bot plays full rounds through the real inputs.  node test/play.cjs [shotDir] game...
const { chromium } = require('playwright'), path = require('path');
(async () => {
  const [dir, ...games] = process.argv.slice(2); let bad = 0;
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  await Promise.all(games.map(async g0 => {
    const [game, reader = 2, size = '1280x720'] = g0.split(':'), [width, height] = size.split('x').map(Number), p = await b.newPage({ viewport: { width, height } }), errs = [];
    p.on('pageerror', e => errs.push(e.stack.slice(0, 400))); p.on('console', m => m.type() === 'error' && errs.push(m.text().slice(0, 300)));
    await p.addInitScript(r => localStorage.setItem('ziki.v1', JSON.stringify({ onboarded: true, name: 'נועה', gender: 'f', reader: r, wear: { hat: 'crown', neck: 'cape' }, flies: 0, diff: { run: 4, catch: 6, space: 6, tower: 4, lava: 3 } })), +reader);
    await p.goto('file://' + path.resolve(__dirname, '../dist/index.html') + '#test'); await p.waitForFunction(() => window.__z?.act, null, { timeout: 30000 });
    await p.evaluate(game => {
      const z = __z; z.stage.locked = true; z.stage.quality = 1; z.stage.resize(); window.done = null;
      z.playGame(game, ['dog', 'cat', 'apple', 'car', 'sun', 'house', 'book', 'frog'], 60, r => window.done = { flies: r.flies, right: r.right, asked: r.asked, top: r.top, t: Math.round(r.t), score: r.score }); z.paused = true; const a = window.g = z.act; let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647; let cool = 1, plan = null, acts = 0;
      const point = o => { const v = o.getWorldPosition(o.position.clone()), s = z.stage.screen(v); a.mouse.set(s.x / innerWidth * 2 - 1, 1 - s.y / innerHeight * 2); return s; };
      window.go = sec => { for (let i = 0; i < sec * 30 && !a.round.over; i++) { z.stage.cam.updateMatrixWorld(); if ((cool -= 1 / 30) <= 0) { const wrong = rnd() < .18, q = a.round.q; cool = .5;
        if (game === 'coaster') { const r = a.rows.find(x => !x.done); if (r) { const k = r.doors.findIndex(d => d.word === r.q.id); if (plan !== r) { plan = r; r.want = wrong ? (k + 1) % 3 : k; } if (a.lane !== r.want) a.key(a.lane < r.want ? 'ArrowRight' : 'ArrowLeft'); cool = .15; } else if (rnd() < .05) a.key('Space'); }
        if (game === 'run') { const r = a.rows.find(x => !x.done); if (r) { const k = r.doors.findIndex(d => d.word === r.q.id), want = wrong && plan !== r ? (k + 1) % 3 : k; if (plan !== r) { plan = r; r.want = want; } if (a.lane !== r.want) a.key(a.lane < r.want ? 'ArrowRight' : 'ArrowLeft'); cool = .15; const l = a.logs.find(l => l.position.z > -4 && l.position.z < -1.5); if (l) a.key('Space'); } }
        if ((game === 'catch' || game === 'space') && q && !a.busy) { const L = game === 'catch' ? a.bugs : a.rocks.filter(r => r.position.z > -20), o = L.find(x => (x.word === q.id) !== (wrong && L.length > 1)); if (o) { const s = point(o); if (s.x < 0 || s.x > innerWidth || s.y < 0 || s.y > innerHeight) window.off = (window.off || 0) + 1; for (let j = 0; j < 3; j++) { a.update(1 / 60); point(o); } a.down({}); acts++; cool = .7; } }
        if (game === 'tower' && a.w) { a.key('Key' + (wrong ? 'Q' : a.w[a.i]).toUpperCase()); cool = .25; }
        if (game === 'lava' && !a.busy && a.stones.length) { const o = a.stones.find(x => (x.word === a.right) !== (wrong && a.stones.length > 1)); if (o && o.position.y > -.3) { point(o); a.down({}); acts++; } }
      } a.update(1 / 30); } };
    }, game);
    const shots = { coaster: [2.5, 6.5, 9, 11.5, 14, 17, 20, 23], run: [3.6, 9], catch: [2.4, 14], space: [3.4, 40], tower: [6, 34], lava: [5, 14] }[game]; let t = 0;
    for (const s of shots) { await p.evaluate(d => go(d), s - t); t = s; if (dir !== '-') { await p.waitForTimeout(900); await p.screenshot({ path: `${dir}/${game}${reader}-${s}${width < 700 ? 'm' : ''}.png`, timeout: 60000 }); } }
    await p.evaluate(() => { const i = __z.stage.r.info; i.autoReset = false; i.reset(); __z.stage.render(.016); window.info = [i.render.calls, i.render.triangles]; i.autoReset = true; });
    await p.evaluate(() => go(130)); await p.waitForFunction(() => done, null, { timeout: 15000 }).catch(() => {});
    const r = await p.evaluate(() => ({ done, info, off: window.off || 0, words: Object.keys(__z.S.words).length, sent: Object.keys(__z.S.sent).length, saved: JSON.parse(localStorage.getItem('ziki.v1')).flies, d: +__z.engine.d(g.round.game).toFixed(1) }));
    const ok = r.done && r.done.flies > 0 && !errs.length && !r.off && r.saved === r.done.flies; if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', g0, JSON.stringify(r), errs.slice(0, 2).join(' | ')); await p.close();
  })); await b.close(); process.exit(bad ? 1 : 0);
})();
