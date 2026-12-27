// Simulated children play for 30 days. Checks that the app settles into the "hard but fun" zone and that words stick.
import assert from 'node:assert/strict';
import { Engine, Picker, fresh, WORDS, KNOWN, DAY, sentences } from '../src/engine.js';
const rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

function child({ learn, speed, days = 30 }, seed) {
  const r = rng(seed); let now = Date.UTC(2027, 0, 1, 14); const st = fresh(); st.reader = 2; const e = new Engine(st, r, () => now);
  const mem = {}; let n = 0, ok = 0, late = [0, 0], optSum = 0; const newPerDay = [];
  for (let d = 0; d < days; d++) {
    const { fresh: nw, pool } = e.plan(); nw.forEach(id => e.introduce(id)); newPerDay.push(nw.length);
    for (const g of e.games(3, ['run', 'catch', 'space'])) {
      const p = new Picker(e, pool); let prev;
      for (let q = 0; q < 14; q++) {
        const id = p.next(), k = e.optionCount(g), o = e.options(id, k, g);
        assert(id !== prev, 'same word twice in a row'); prev = id;
        assert.equal(new Set(o).size, k); assert(o.includes(id)); assert.equal(new Set(o.map(x => WORDS[x].he)).size, k);
        const m = mem[id] ??= { h: .2, t: now }, recall = Math.exp(-(now - m.t) / DAY / m.h), near = o.filter(x => WORDS[x].world === WORDS[id].world).length - 1;
        const know = Math.min(.985, recall * (1 - near * .035) * (1 - e.d(g) * .02)), right = r() < know + (1 - know) / k;
        e.record(id, { ok: right, rt: speed * (.7 + r() * .7), game: g, skill: 'L', picked: right ? id : o.find(x => x !== id) }); p.result(id, right);
        m.h *= right ? (now - m.t > .5 * DAY ? 2.2 : 1 + learn * .25) : 1.05; m.h = Math.max(m.h, .3); m.t = now; now += 4000;
        n++; ok += right; if (d > 14) { late[0]++; late[1] += right; optSum += k; }
      }
    }
    now += DAY - 200000;
  }
  const c = e.counts(), known = Object.keys(st.words).filter(id => e.strength(id) >= KNOWN), real = known.filter(id => Math.exp(-(now - mem[id].t) / DAY / mem[id].h) > .5).length;
  return { acc: late[1] / late[0], opts: optSum / late[0], ...c, real: real / known.length, rec: st.recall, rt: Math.round(st.rt.run), lim: e.limit('run'), level: st.level, e };
}
const kids = { slow: { learn: .4, speed: 4200 }, typical: { learn: 1, speed: 2600 }, quick: { learn: 2, speed: 1400 } }, out = {};
for (const [k, v] of Object.entries(kids)) {
  const rs = [1, 2, 3, 4, 5].map(s => child(v, s)), avg = f => rs.reduce((a, x) => a + f(x), 0) / rs.length;
  const o = out[k] = { acc: avg(x => x.acc), options: avg(x => x.opts), seen: avg(x => x.seen), known: avg(x => x.known), really: avg(x => x.real), hintAfter: avg(x => x.lim), overnight: avg(x => x.rec) };
  console.log(k.padEnd(8), Object.entries(o).map(([a, b]) => `${a} ${b.toFixed(2)}`).join('  '));
  assert(o.acc > .72 && o.acc < .95, `${k}: accuracy ${o.acc} outside the learning zone`);
  assert(o.really > .7, `${k}: words called known are not really known`);
}
assert(out.quick.hintAfter < out.slow.hintAfter, 'pace must follow the child');
assert(out.quick.known > out.slow.known * 1.15, 'a quick child must move through new words faster');
// likes, focus, school words and level
{ const st = fresh(); st.likes = ['food']; st.focus = 'transport'; const e = new Engine(st, rng(9)); assert(e.newWords(4).every(id => WORDS[id].world === 'transport' && WORDS[id].lvl < 3));
  st.custom = [{ en: 'homework', he: 'שיעורי בית' }]; e.syncCustom(); assert.equal(e.newWords(1)[0], 'homework'); st.custom = []; e.syncCustom(); assert(!WORDS.homework); }
// confusions come back as choices, then fade
{ const st = fresh(), e = new Engine(st, rng(4)); st.diff.run = 6; for (let i = 0; i < 3; i++) e.record('cat', { ok: false, picked: 'cow', game: 'x' });
  let c = 0; for (let i = 0; i < 40; i++) c += e.options('cat', 3, 'run').includes('cow'); assert(c > 32, 'confused word should be offered often'); assert.deepEqual(e.confusions()[0].slice(0, 2), ['cat', 'cow']);
  for (let i = 0; i < 12; i++) e.record('cat', { ok: true, rt: 900, game: 'x' }); assert.equal(e.confusions().length, 0); }
{ const e = new Engine(fresh(), rng(2)); for (const id in WORDS) for (let i = 0; i < 6; i++) { const o = e.options(id, 5, 'run'); assert.equal(o.length, 5); } assert.equal(sentences(e, 4).length, 4); }
console.log('engine ok');
