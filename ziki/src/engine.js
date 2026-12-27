// The part that adapts to the child. Pure logic, no DOM, so test/engine.test.mjs can run simulated learners.
import { DATA } from './data.js';

export const DAY = 864e5;
const WAIT = [0, 10 * 6e4, .8 * DAY, 3 * DAY, 7 * DAY, 16 * DAY, 35 * DAY]; // time until a word of strength 0..6 is due again
export const KNOWN = 2, MASTERED = 4, MAX = 6;

// Pictures a child could fairly confuse. Never offered against each other.
const ALIKE = ['happy laugh silly cool', 'sad cry', 'tired sleep', 'hungry eat', 'book read', 'music sing', 'mother teacher grandmother', 'father doctor cook grandfather',
  'boy father', 'girl mother', 'family mother father boy girl', 'leg foot', 'hand finger', 'rain cloud water', 'tree leaf', 'sea water rain bath', 'pen pencil crayon write',
  'cold snow', 'mouth tongue tooth', 'house school home', 'car taxi', 'bike motorcycle', 'rocket astronaut', 'red orange', 'gray black', 'glasses eye', 'cook eat', 'drink milk water', 'mouse rabbit', 'sun hot', 'phone computer', 'bed sleep', 'run walk'].map(s => s.split(' '));
const alike = (a, b) => ALIKE.some(g => g.includes(a) && g.includes(b));

export const WORDS = {}, WORLDS = DATA.worlds;
for (const w of WORLDS) for (const [en, he, pic, lvl] of w.words) WORDS[en] = { id: en, en, he, pic, lvl, world: w.id };

export const today = (now = Date.now()) => { const d = new Date(now); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };

export const fresh = () => ({
  v: 1, name: '', gender: 'm', reader: 1, likes: [], mins: 5, focus: null, level: 1, grade: 2, onboarded: false,
  words: {}, diff: {}, rt: {}, skill: { L: .7, R: .5, S: .4 }, plays: {}, sent: {}, last: [], days: {},
  flies: 0, own: [], wear: {}, custom: [], best: {}, sfx: true, music: true, heb: true, slow: false,
});

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export class Engine {
  constructor(state, rnd = Math.random, now = () => Date.now()) { this.s = state; this.rnd = rnd; this.now = now; this.syncCustom(); }

  syncCustom() {
    for (const id in WORDS) if (WORDS[id].world === 'mine') delete WORDS[id];
    for (const c of this.s.custom) {
      const known = WORDS[c.en];
      if (!known) WORDS[c.en] = { id: c.en, en: c.en, he: c.he, pic: '', lvl: 1, world: 'mine' };
    }
  }
  mem(id) { return this.s.words[id]; }
  strength(id) { return this.s.words[id]?.s ?? -1; }
  shuffle(a) { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = this.rnd() * (i + 1) | 0;[a[i], a[j]] = [a[j], a[i]]; } return a; }
  pick(a) { return a[this.rnd() * a.length | 0]; }

  introduce(id) { this.s.words[id] ??= { s: 0, due: this.now(), n: 0, ok: 0, conf: {}, t0: this.now() }; const d = this.day(); d.fresh++; }
  day() { return this.s.days[today(this.now())] ??= { ms: 0, n: 0, ok: 0, fresh: 0 }; }

  /* One answer. skill: L listening, R reading, S spelling. hint: the game had already pointed at the answer. */
  record(id, { ok, rt = 2500, game = 'x', skill = 'L', picked = null, hint = false }) {
    const s = this.s, now = this.now(), m = s.words[id] ??= { s: 0, due: now, n: 0, ok: 0, conf: {}, t0: now };
    const base = s.rt[game] ?? 3000, fast = rt < base * 1.2;
    if (m.last && now - m.last > DAY / 2) s.recall = (s.recall ?? .8) * .93 + (ok && !hint ? .07 : 0);
    m.n++; m.last = now;
    if (ok && !hint) {
      m.ok++;
      const due = now >= m.due - 6e4;
      // Practising a word again and again today is not the same as remembering it tomorrow.
      m.s = clamp(m.s + (m.s < KNOWN ? (fast ? .8 : .5) : due ? (fast ? 1 : .6) : .08), 0, MAX);
      // "Known" has to be earned on a later day, not in the session where the word was first met.
      if (m.s >= KNOWN && m.s < 3 && now - m.t0 < DAY / 2) m.s = 1.95;
      if (m.s < KNOWN || due) m.due = now + (m.s >= 1.5 && m.s < KNOWN ? .8 * DAY : WAIT[Math.floor(m.s)]);
      s.rt[game] = base + .12 * (clamp(rt, 300, 9000) - base);
      if (m.conf) for (const k in m.conf) if ((m.conf[k] -= .34) <= 0) delete m.conf[k];
    } else if (!ok) {
      m.s = clamp(m.s - 1.4 + this.d(game) * .07, 0, MAX); m.due = now; // a slip in a hard round says less
      if (picked && picked !== id && WORDS[picked]) (m.conf ??= {})[picked] = (m.conf[picked] || 0) + 1;
    }
    const good = ok && !hint ? 1 : 0;
    s.skill[skill] = s.skill[skill] * .94 + good * .06;
    // Staircase that settles around 80-85% correct: hard enough to learn, easy enough to be fun.
    s.diff[game] = clamp((s.diff[game] ?? 2) + (good ? (fast ? .16 : .09) : hint ? -.25 : -.65), 0, 10);
    s.last.push(good); if (s.last.length > 40) s.last.shift();
    const d = this.day(); d.n++; d.ok += good;
  }
  /* Warm-up on first launch: a word the child already knew starts as known. */
  already(id) { this.s.words[id] = { s: KNOWN, due: this.now() + DAY, n: 1, ok: 1, conf: {}, t0: this.now() - DAY }; }
  d(game) { return this.s.diff[game] ?? 2; }
  accuracy() { const l = this.s.last; return l.length < 8 ? .8 : l.reduce((a, b) => a + b, 0) / l.length; }

  /* How long before the game gives a hint, from this child's own pace. */
  limit(game) { return clamp((this.s.rt[game] ?? 3000) * (3 - .13 * this.d(game)), 3000, 12000) / 1000; }
  optionCount(game, max = 5) { return clamp(2 + Math.floor(this.d(game) / 2), 2, max); }

  options(id, n, game) {
    const d = this.d(game), w = WORDS[id], conf = this.mem(id)?.conf || {};
    const ok = o => o.id !== id && o.he !== w.he && !alike(o.id, id) && !(d < 2 && o.world === w.world && this.rnd() < .5);
    const score = o => this.rnd() * 2 + (conf[o.id] && d >= 2 ? 3 * conf[o.id] : 0) + (o.world === w.world ? d * .35 : 0) + (this.s.words[o.id] ? 1.2 : 0) - (o.world === 'mine' && w.world !== 'mine' ? 2 : 0);
    const out = [];
    for (const [, o] of Object.values(WORDS).filter(ok).map(o => [score(o), o]).sort((a, b) => b[0] - a[0])) {
      if (out.length >= n - 1) break;
      if (!out.some(x => alike(x, o.id) || WORDS[x].he === o.he)) out.push(o.id);
    }
    return this.shuffle([id, ...out]);
  }

  /* L: hear -> picture. LR: hear and see -> picture. R: read -> picture. W: picture -> English word. */
  mode(id) {
    if (this.s.reader < 1) return 'L';
    const st = this.strength(id);
    if (st < 1.5) return 'LR';
    if (this.s.reader < 2) return this.rnd() < .5 ? 'L' : 'LR';
    const weakRead = this.s.skill.R < this.s.skill.L;
    return this.rnd() < .4 ? 'L' : this.rnd() < (weakRead ? .7 : .45) ? 'R' : 'W';
  }

  due() { const now = this.now(); return Object.keys(this.s.words).filter(id => WORDS[id] && this.s.words[id].due <= now).sort((a, b) => this.s.words[a].s - this.s.words[b].s); }

  newWords(n) {
    const s = this.s, un = Object.values(WORDS).filter(w => !s.words[w.id]);
    const score = w => (w.world === 'mine' ? 20 : 0) + (w.world === s.focus ? 10 : 0) + (s.likes.includes(w.world) ? 3 : 0) - Math.max(0, w.lvl - s.level) * 6 - (s.level >= 4 ? (4 - w.lvl) * 5 : w.lvl * 1.2) + this.rnd() * 2.5;
    return un.map(w => [score(w), w.id]).sort((a, b) => b[0] - a[0]).slice(0, n).map(x => x[1]);
  }
  newCount(due) {
    // Accuracy is held near 82% by the staircase, so pace new words by how well earlier ones survive overnight.
    const r = this.s.recall ?? .8, n = this.accuracy() < .6 ? 1 : r >= .84 ? 6 : r >= .78 ? 4 : r >= .7 ? 3 : r >= .6 ? 2 : 1;
    const start = Object.keys(this.s.words).length < 4 ? 4 : 0;
    return Math.max(start, due > 18 ? 1 : due > 12 ? Math.ceil(n / 2) : n);
  }
  levelUp() { // move on when most words of this level are known
    const s = this.s; if (s.level >= 4) return false;
    const at = Object.values(WORDS).filter(w => w.lvl === s.level && w.world !== 'mine'), k = at.filter(w => this.strength(w.id) >= KNOWN).length;
    if (k / at.length > .55) { s.level++; return true; } return false;
  }

  /* Words for one adventure: what is about to be forgotten, plus a few new ones the child is ready for. */
  plan() {
    this.levelUp();
    const due = this.due(), nw = this.newWords(this.newCount(due.length));
    const pool = due.slice(0, 11);
    if (pool.length + nw.length < 8) {
      const rest = Object.keys(this.s.words).filter(id => WORDS[id] && !pool.includes(id)).sort((a, b) => this.s.words[a].s - this.s.words[b].s);
      pool.push(...rest.slice(0, 8 - pool.length - nw.length));
    }
    return { fresh: nw, pool: [...nw, ...pool] };
  }
  games(n, all) { // no repeats; lean towards favourites and towards the weakest skill
    const s = this.s, tot = Object.values(s.plays).reduce((a, b) => a + b, 0) + 1;
    const need = { tower: 1 - s.skill.S, lava: 1 - s.skill.R };
    return all.map(g => [this.rnd() + (s.plays[g] || 0) / tot * 1.2 + (s.reader === 2 ? (need[g] || .3) * .5 : 0) - (s.lastGames?.includes(g) ? .8 : 0), g]).sort((a, b) => b[0] - a[0]).slice(0, n).map(x => x[1]);
  }
  confusions() {
    const out = [], seen = new Set();
    for (const [id, m] of Object.entries(this.s.words)) for (const [o, c] of Object.entries(m.conf || {})) {
      const key = [id, o].sort().join('|'); if (c >= .9 && WORDS[id] && WORDS[o] && !seen.has(key)) { seen.add(key); out.push([id, o, c]); }
    }
    return out.sort((a, b) => b[2] - a[2]);
  }
  hard(n = 6) { return Object.entries(this.s.words).filter(([id, m]) => WORDS[id] && m.n >= 3 && m.ok / m.n < .7 && m.s < 3).sort((a, b) => a[1].ok / a[1].n - b[1].ok / b[1].n).slice(0, n).map(x => x[0]); }
  counts() { const v = Object.entries(this.s.words).filter(([id]) => WORDS[id]).map(x => x[1].s); return { seen: v.length, known: v.filter(s => s >= KNOWN).length, mastered: v.filter(s => s >= MASTERED).length }; }
}

/* Chooses the next question inside a round: missed words come back soon, never twice in a row. */
export class Picker {
  constructor(engine, pool) { this.e = engine; this.pool = [...new Set(pool)]; this.recent = []; this.miss = {}; this.seen = {}; }
  next() {
    const gap = Math.min(2, this.pool.length - 1), block = this.recent.slice(-gap || this.recent.length);
    const c = this.pool.filter(id => !block.includes(id));
    const w = c.map(id => .3 + (this.miss[id] || 0) * 2.5 + Math.max(0, 3 - this.e.strength(id)) * .5 + (this.seen[id] ? 0 : 1.5) - Math.min(.2, (this.seen[id] || 0) * .05));
    let r = this.e.rnd() * w.reduce((a, b) => a + b, 0), i = 0; while ((r -= w[i]) > 0 && i < c.length - 1) i++;
    const id = c[i]; this.recent.push(id); this.seen[id] = (this.seen[id] || 0) + 1; return id;
  }
  result(id, ok) { this.miss[id] = ok ? Math.max(0, (this.miss[id] || 0) - 1) : (this.miss[id] || 0) + 1; }
}

export function sentences(engine, n) { // least practised first, preferring topics the child already knows
  const all = WORLDS.flatMap(w => w.sentences.map((s, i) => ({ id: `s-${w.id}-${i}`, en: s[0], he: s[1], pic: s[2], world: w.id, teen: !!w.teen })));
  const known = w => WORLDS.find(x => x.id === w).words.filter(x => engine.strength(x[0]) >= 1).length;
  return all.map(s => [(engine.s.sent[s.id] || 0) * 3 - known(s.world) * .5 - (s.world === engine.s.focus ? 9 : 0) + (s.teen === engine.s.level >= 4 ? 0 : 7) + s.en.split(' ').length * .4 + engine.rnd() * 2, s]).sort((a, b) => a[0] - b[0]).slice(0, n).map(x => x[1]);
}
