/* Builds js/levels.js: 60 puzzles, each checked by the solver to have exactly one solution.
   Run: node tools/build-levels.js   (one process per chapter, about 30 seconds) */
const E = require('../js/engine.js'), fs = require('fs'), path = require('path'), { execFile } = require('child_process');
const { BASIC, DOORS, TALL, ALL } = E;
const rep = (l, n) => Array(n).fill(l).flat();
const EASY = ['relay', 'arch', 'pocket', 'dogleg', 'bridge', 'porch'];
const s34 = ['start3', 'start4'], s45 = ['start4', 'start5'];

// Each row is one level: what to generate, then the band of charm to prefer.
const CH = [
  { key: 'c1', base: { w: 4, d: 4, stack: 1, marbles: 1, pool: BASIC, dup: 1, starts: ['start2', 'start3'] }, rows: [
    { pieces: 1, fixed: 0, decoys: 0, pool: ['wedge'], starts: ['start2'], minCells: 3 }, { pieces: 1, fixed: 0, decoys: 1, pool: ['slide'], starts: ['start3'] },
    { pieces: 2, fixed: 0, decoys: 1, starts: ['start3'] }, { pieces: 2, fixed: 0, decoys: 2, starts: s34 }, { pieces: 2, fixed: 1, decoys: 1, starts: s34 },
    { pieces: 3, fixed: 0, decoys: 1, starts: s34 }, { pieces: 3, fixed: 0, decoys: 2, starts: s34 }, { pieces: 3, fixed: 1, decoys: 2, dup: 2, starts: ['start5'] },
    { pieces: 4, fixed: 0, decoys: 2, dup: 2, pool: [...BASIC, 'spire'], starts: ['start5'] }, { pieces: 4, fixed: 0, decoys: 3, dup: 2, pool: [...BASIC, 'spire'], starts: ['start5'] }] },
  { key: 'c2', base: { w: 4, d: 4, stack: 1, marbles: 1, pool: ALL, dup: 1, starts: s34 }, rows: [
    { pieces: 1, fixed: 1, decoys: 0, pool: ['arch', 'bridge', 'relay'], must: ['T'] }, { pieces: 2, fixed: 1, decoys: 1, pool: [...BASIC, 'pocket', 'dogleg'], must: ['D'] },
    { pieces: 3, fixed: 0, decoys: 1, pool: [...BASIC, ...EASY] }, { pieces: 3, fixed: 1, decoys: 1, pool: [...EASY, 'corner', 'elbow', 'slide', 'step'], must: ['L'] },
    { pieces: 3, fixed: 1, decoys: 2 }, { pieces: 4, fixed: 0, decoys: 2 }, { pieces: 4, fixed: 1, decoys: 2 }, { pieces: 4, fixed: 1, decoys: 2 }, { pieces: 5, fixed: 0, decoys: 2, maxNodes: 200000 }, { pieces: 5, fixed: 1, decoys: 2, maxNodes: 200000 }] },
  { key: 'c3', base: { w: 4, d: 4, stack: 2, marbles: 1, pool: [...ALL, 'ring', 'ring'], dup: 1, starts: s45, needStack: true, maxNodes: 200000 }, rows: [
    { pieces: 1, fixed: 1, decoys: 0, starts: s34 }, { pieces: 2, fixed: 1, decoys: 0 },
    { pieces: 3, fixed: 0, decoys: 2 }, { pieces: 3, fixed: 1, decoys: 1 }, { pieces: 4, fixed: 0, decoys: 2 }, { pieces: 4, fixed: 0, decoys: 2 }, { pieces: 4, fixed: 1, decoys: 2 },
    { pieces: 4, fixed: 1, decoys: 2 }, { pieces: 5, fixed: 0, decoys: 3 }, { pieces: 5, fixed: 0, decoys: 3 }] },
  { key: 'c4', base: { w: 5, d: 5, stack: 1, marbles: 1, pool: [...ALL, ...rep(['pad', 'booster'], 3)], must: ['H'], dup: 1, starts: s34, maxNodes: 120000 }, rows: [
    { pieces: 1, fixed: 1, decoys: 0, pool: ['pad', 'slide', 'step'] }, { pieces: 2, fixed: 0, decoys: 2, pool: ['pad', 'booster', ...BASIC] }, { pieces: 3, fixed: 0, decoys: 2, pool: ['pad', 'booster', ...BASIC, ...EASY] },
    { pieces: 3, fixed: 1, decoys: 2 }, { pieces: 3, fixed: 1, decoys: 3 }, { pieces: 4, fixed: 0, decoys: 3 }, { pieces: 4, fixed: 1, decoys: 3 }, { pieces: 4, fixed: 2, decoys: 3 }, { pieces: 5, fixed: 1, decoys: 3 }, { pieces: 5, fixed: 1, decoys: 4 }] },
  { key: 'c5', base: { w: 5, d: 5, stack: 1, marbles: 2, pool: ALL, dup: 1, starts: s34, maxNodes: 120000 }, rows: [
    { w: 4, d: 4, pieces: 2, fixed: 0, decoys: 0, pool: [...BASIC, 'arch', 'bridge'] }, { w: 4, d: 4, pieces: 3, fixed: 0, decoys: 1, pool: [...BASIC, ...EASY] }, { w: 4, d: 4, pieces: 3, fixed: 1, decoys: 1 },
    { pieces: 4, fixed: 0, decoys: 2 }, { pieces: 4, fixed: 1, decoys: 2 }, { pieces: 4, fixed: 1, decoys: 3 }, { pieces: 5, fixed: 0, decoys: 3 }, { pieces: 5, fixed: 1, decoys: 3 },
    { pieces: 5, fixed: 2, decoys: 3, starts: s45 }, { pieces: 6, fixed: 0, decoys: 4, starts: s45 }] },
  { key: 'c6', base: { w: 5, d: 5, stack: 1, marbles: 2, same: true, pool: [...ALL, ...rep(['seesaw', 'fork'], 3)], must: ['Y'], dup: 1, starts: s34, maxNodes: 120000 }, rows: [
    { w: 4, d: 4, pieces: 1, fixed: 0, decoys: 0, pool: ['seesaw', 'fork'], starts: ['start2', 'start3'] }, { w: 4, d: 4, pieces: 2, fixed: 0, decoys: 1 }, { pieces: 3, fixed: 0, decoys: 1 },
    { pieces: 3, fixed: 1, decoys: 2 }, { pieces: 4, fixed: 0, decoys: 2 }, { pieces: 4, fixed: 1, decoys: 3 }, { pieces: 4, fixed: 1, decoys: 3, starts: s45, pool: [...ALL, ...rep(['seesaw', 'fork', 'pad', 'booster'], 3)], must: ['Y', 'H'] },
    { pieces: 5, fixed: 0, decoys: 3, starts: s45 }, { pieces: 5, fixed: 1, decoys: 3, starts: s45 }, { pieces: 5, fixed: 1, decoys: 4, starts: s45, pool: [...ALL, ...rep(['seesaw', 'fork', 'pad', 'booster'], 3)], must: ['Y', 'H'] }] }
];

const stacked = L => L.solution.some((q, i) => L.solution.some((k, j) => j !== i && k.x === q.x && k.z === q.z) || L.fixed.some(f => f.x === q.x && f.z === q.z));

function chapter(ci) {
  const C = CH[ci], taken = new Set(), out = [];
  C.rows.forEach((row, li) => {
    const spec = Object.assign({}, C.base, row), R = E.rng(E.hash('glassfall-' + C.key + '-' + li)), list = [];
    for (let n = 0, t = Date.now(); n < 3e6 && list.length < 60 && Date.now() - t < 4000; n++) {
      const L = E.tryPuzzle(R, spec); if (!L) continue;
      if (spec.needStack && !stacked(L)) continue;
      if (taken.has([...L.tray].join() + L.fixed.length)) continue;
      list.push(L);
    }
    if (!list.length) throw new Error('no level for ' + C.key + ' ' + (li + 1));
    list.sort((a, b) => (b.rate.charm + b.rate.hard * .15) - (a.rate.charm + a.rate.hard * .15));
    const L = list[li < 1 ? list.length - 1 : 0]; taken.add([...L.tray].join() + L.fixed.length); out.push({ code: E.encode(L, true), rate: L.rate });
  });
  // keep the lesson first, then rise in difficulty
  const head = out.slice(0, 3), tail = out.slice(3).sort((a, b) => a.rate.hard - b.rate.hard);
  return [...head, ...tail];
}

if (process.argv[2] !== undefined) console.log(JSON.stringify(chapter(+process.argv[2])));
else Promise.all(CH.map((_, i) => new Promise((ok, no) => execFile(process.execPath, [__filename, String(i)], (e, o) => e ? no(e) : ok(JSON.parse(o)))))).then(all => {
  const txt = all.map(c => '    [' + c.map(l => "'" + l.code + "'").join(',\n     ') + ']').join(',\n');
  fs.writeFileSync(path.join(__dirname, '../js/levels.js'), `/* Written by tools/build-levels.js. Every code is one puzzle with its only solution. */
(function (root) {
  const codes = [
${txt}
  ];
  if (typeof module === 'object' && module.exports) module.exports = codes; else root.LEVEL_CODES = codes;
})(typeof self !== 'undefined' ? self : this);
`);
  all.forEach((c, i) => console.log(CH[i].key, c.map(l => l.rate.hard + '/' + l.rate.charm).join('  ')));
});
