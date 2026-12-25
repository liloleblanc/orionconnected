'use strict';

// WHY THIS EXISTS (step 3b, part 1, v24291)
//
// The status word of a flight row is worked out on each screen by its own
// copy of the rules: the boards (adbStatus in js/fids-core.js), the phone
// (adbToCard in app.html) and, until now, nothing at all on the Studio TVs,
// which printed the word of the airport as it came. js/flight-status.js is
// the one shared copy, for every screen and later for the server, which will
// stamp each row (row._st) with a timeline of its codes that holds no clock.
//
// This file holds that copy to the code of the boards:
//   1. token for token, function by function (names renamed);
//   2. on the same grid of rows the phone is held to the boards with
//      (tests/phone-same-as-boards.test.js), the same answer every time;
//   3. the timeline of a stamp gives, at every moment, what adbStatus gives
//      at that moment: at each moment the code can turn (plus and minus one
//      millisecond) and at moments drawn from a seeded generator, on a fixed
//      sample of that grid, so it runs in seconds;
//   4. whole lists (Halifax, Orlando, Toronto) stamped as the server will:
//      the margin of the list, the future step times, and a row that cannot
//      be stamped handed on as it was;
//   5. a stamp is read only when these rules made it for the row as the
//      screen holds it, one case for each reason to refuse it.
// And the file is loaded by the pages, at the build tag, after the asker of
// the brain, and classified for the board languages.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { tokenize } = require('./i18n/tok.js');

const ROOT = path.resolve(__dirname, '..');
const WEB = path.join(ROOT, 'fids-current');
const read = (...p) => fs.readFileSync(path.join(...p), 'utf8');
const CORE = read(WEB, 'js', 'fids-core.js');
const ROUTER = read(WEB, 'js', 'feed-router.js');
const FS_SRC = read(WEB, 'js', 'flight-status.js');
const S = require('../fids-current/js/flight-status.js');
const fixture = (name) => read(__dirname, 'fixtures', name);
const M = 60000, H = 60 * M;

// A top-level function of fids-core.js, from its header to the first closing
// brace at column 0 (or its one line).
function topFn(src, header) {
  const at = src.indexOf('\n' + header);
  assert.ok(at >= 0, header + ' must exist');
  const line = src.slice(at + 1, src.indexOf('\n', at + 1));
  if (line.split('{').length === line.split('}').length) return line + '\n';
  return src.slice(at + 1, src.indexOf('\n}', at + 1) + 2);
}
function lineOf(src, re, what) {
  const m = re.exec(src);
  assert.ok(m, what + ' must exist');
  return m[0];
}
// From `function NAME(` to its matching brace; strings and comments skipped.
function fnIn(src, name) {
  const m = src.match(new RegExp('(^|\\n)function ' + name + '\\('));
  assert.ok(m, name + ' must be declared');
  const start = m.index + (m[1] ? 1 : 0);
  let depth = 0;
  for (let i = src.indexOf('{', start); i < src.length; i++) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') { i = src.indexOf('\n', i); continue; }
    if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i) + 1; continue; }
    if (c === '"' || c === "'" || c === '`') { for (i++; i < src.length; i++) { if (src[i] === '\\') { i++; continue; } if (src[i] === c) break; } continue; }
    if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return src.slice(start, i + 1);
  }
  throw new Error(name + ' never closes');
}

// ── THE BOARDS' CODE, LIFTED ────────────────────────────────────────────────
const BOARD_FNS = ['adbTs', '_adbNearestDayTs', '_adbLegUpdateTs', '_adbHappenedWord', 'adbStatus', '_adbClaimAheadMs', '_adbClaimWithheld'];
const B = new Function([
  lineOf(CORE, /\nvar _ADB_CLAIM_AHEAD_TIMED_MS = [^;]+;/, 'the timed margin'),
  lineOf(CORE, /\nvar _ADB_CLAIM_AHEAD_UNTIMED_MS = [^;]+;/, 'the untimed margin'),
  topFn(CORE, 'function adbTs(str) {'),
  topFn(CORE, 'function _adbNearestDayTs(ts, refTs) {'),
  topFn(CORE, 'function _adbLegUpdateTs(leg, schedTs) {'),
  topFn(CORE, 'function _adbHappenedWord(raw, mode) {'),
  topFn(CORE, 'function adbStatus(f, mode, schedTs, nowTs, aheadMs) {'),
  topFn(CORE, 'function _adbClaimAheadMs(list, mode) {'),
  topFn(CORE, 'function _adbClaimWithheld(f, mode, st) {'),
  'return { ' + BOARD_FNS.map((n) => n + ': ' + n).join(', ') + ', TIMED: _ADB_CLAIM_AHEAD_TIMED_MS, UNTIMED: _ADB_CLAIM_AHEAD_UNTIMED_MS };'
].join('\n'))();
// the scheduled time of the row, as mapADB reads it
const schedOf = (f, dir) => {
  const t = (dir === 'dep' ? f.departure : f.arrival).scheduledTime;
  return B.adbTs(t.local || t.utc);
};

// ── 1. A COPY, TOKEN FOR TOKEN ──────────────────────────────────────────────
// The boards' names become the shared file's, on the boards' side only.
const RENAME = { adbStatus: 'judge', _adbNearestDayTs: 'nearestDayTs', _adbLegUpdateTs: 'legUpdateTs', _adbHappenedWord: 'happenedWord',
  _adbClaimAheadMs: 'claimAheadMs', _adbClaimWithheld: 'withheld', _ADB_CLAIM_AHEAD_TIMED_MS: 'TIMED_MS', _ADB_CLAIM_AHEAD_UNTIMED_MS: 'UNTIMED_MS' };
const tokensOf = (toks, ren) => toks.map((t) => t.t + ':' + (ren && t.t === 'id' && Object.prototype.hasOwnProperty.call(ren, t.v) ? ren[t.v] : t.v));
const FS_TOKS = tokenize(FS_SRC, { file: 'flight-status.js' });
// a function of the shared file, by its tokens: `function NAME (...) { ... }`
function fsFn(name) {
  const t = FS_TOKS.toks;
  const at = t.findIndex((x, i) => x.t === 'id' && x.v === 'function' && t[i + 1] && t[i + 1].t === 'id' && t[i + 1].v === name);
  assert.ok(at >= 0, 'flight-status.js must declare ' + name);
  let i = t.findIndex((x, j) => j > at && x.t === 'punc' && x.v === '{'), depth = 0;
  for (; i < t.length; i++) {
    if (t[i].t !== 'punc') continue;
    if (t[i].v === '{' || t[i].v === '${') depth++;
    else if ((t[i].v === '}' || t[i].v === '}$') && --depth === 0) return t.slice(at, i + 1);
  }
  throw new Error(name + ' never closes');
}
// a `var NAME = ...;` of the shared file, by its tokens
function fsVar(name) {
  const t = FS_TOKS.toks;
  const at = t.findIndex((x, i) => x.t === 'id' && x.v === 'var' && t[i + 1] && t[i + 1].v === name);
  assert.ok(at >= 0, 'flight-status.js must declare ' + name);
  return t.slice(at, t.findIndex((x, j) => j > at && x.t === 'punc' && x.v === ';') + 1);
}

test('flight-status.js copies the rules of the boards token for token, comments aside', () => {
  const pairs = [
    ['function adbTs(str) {', 'adbTs'],
    ['function _adbNearestDayTs(ts, refTs) {', 'nearestDayTs'],
    ['function _adbLegUpdateTs(leg, schedTs) {', 'legUpdateTs'],
    ['function _adbHappenedWord(raw, mode) {', 'happenedWord'],
    ['function _adbClaimAheadMs(list, mode) {', 'claimAheadMs'],
    ['function _adbClaimWithheld(f, mode, st) {', 'withheld'],
    ['function adbStatus(f, mode, schedTs, nowTs, aheadMs) {', 'judge']
  ];
  for (const [board, shared] of pairs) {
    assert.deepEqual(tokensOf(fsFn(shared)), tokensOf(tokenize(topFn(CORE, board)).toks, RENAME), shared + ' is not the boards\' ' + board.slice(9, board.indexOf('(')));
  }
  for (const k of ['TIMED', 'UNTIMED']) {
    const board = lineOf(CORE, new RegExp('\\nvar _ADB_CLAIM_AHEAD_' + k + '_MS = [^;]+;'), k);
    assert.deepEqual(tokensOf(fsVar(k + '_MS')), tokensOf(tokenize(board).toks, RENAME), k + '_MS');
  }
  assert.equal(S.TIMED_MS, B.TIMED);
  assert.equal(S.UNTIMED_MS, B.UNTIMED);
  // the fold of the word is the one adbStatus and _adbClaimWithheld use
  assert.ok(topFn(CORE, 'function adbStatus(f, mode, schedTs, nowTs, aheadMs) {').includes("const raw=String(f.status||'').replace(/[\\s_-]+/g,'').toLowerCase();"));
  assert.match(FS_SRC, /function fold\(word\) \{ return String\(word \|\| ''\)\.replace\(\/\[\\s_-\]\+\/g, ''\)\.toLowerCase\(\); \}/);
  // and the clock comparisons the timeline knows are all adbStatus has
  const body = topFn(CORE, 'function adbStatus(f, mode, schedTs, nowTs, aheadMs) {').split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
  assert.deepEqual(body.match(/[^\s]*nowTs[^\s,;]*/g), ['nowTs', '_evAhead=(leg,ms)=>!!nowTs&&(_adbLegUpdateTs(leg,schedTs)||schedTs)>nowTs+ms', 'if(_actTs&&_actTs<=nowTs)return'],
    'adbStatus reads the clock somewhere new: add its moment to timeline() in js/flight-status.js, then change this line');
});

// ── 2. THE SAME ANSWER ON THE GRID OF THE PHONE TEST ────────────────────────
// tests/phone-same-as-boards.test.js "the app gives a flight the boards' word":
// every word, schedules three hours either side, every kind of new time on
// its own day and stamped a day off, both margins, both directions; then the
// timed claims and new times 12 to 22 hours off. Each row is made only when
// it is asked for (make), so a test that samples the grid makes only its sample.
const NOW = Date.parse('2026-12-18T04:30:00Z');   // 23:30 at Toronto, 17 December
const iso = (ms) => new Date(ms).toISOString().slice(0, 16).replace('T', ' ');
const loc = (ms) => iso(ms - 5 * H) + '-05:00';
const time = (ms) => ({ utc: iso(ms) + 'Z', local: loc(ms) });
function row(dir, st, sched, kind, upd, timed) {
  const here = { airport: { iata: 'YYZ' }, scheduledTime: time(sched) };
  if (kind) here[kind] = time(upd);
  const other = { airport: { iata: 'ATL' }, scheduledTime: time(sched + 2 * H) };
  const f = { number: 'DL 1234', status: st, airline: { iata: 'DL', name: 'Delta' } };
  if (timed) f._claimTimed = true;
  if (dir === 'dep') { f.departure = here; f.arrival = other; } else { f.arrival = here; f.departure = other; }
  return f;
}
function* grid() {
  for (const dir of ['dep', 'arr']) {
    for (const st of ['', 'Scheduled', 'Expected', 'OnTime', 'Delayed', 'Early', 'Boarding', 'GateClosed', 'FinalCall', 'Departed',
      'EnRoute', 'Approaching', 'Arrived', 'Landed', 'Cancelled', 'Diverted', 'Unknown']) {
      for (let s = -180; s <= 180; s += 30) {
        const sched = NOW + s * M;
        for (const kind of ['', 'revisedTime', 'predictedTime', 'runwayTime']) {
          for (const d of kind ? [-30, -6, -5, 0, 4, 6, 50, 120] : [0]) {
            for (const stamp of kind ? [0, -1, 1] : [0]) {
              for (const aheadMs of [0, 20 * M]) {
                yield { dir, st, kind, sched, aheadMs, make: () => row(dir, st, sched, kind, sched + d * M + stamp * 24 * H, false) };
              }
            }
          }
        }
      }
    }
  }
  for (const dir of ['dep', 'arr']) {
    for (const st of ['', 'Scheduled', 'Delayed', 'Departed', 'EnRoute', 'Approaching', 'Active', 'Arrived', 'Landed', 'Cancelled']) {
      for (let s = -180; s <= 180; s += 20) {
        const sched = NOW + s * M;
        for (const kind of ['revisedTime', 'predictedTime', 'runwayTime']) {
          for (const d of [-25, -21, -19, 0, 15, 19, 21, 25, 29, 31, 45, 60, 85, 89, 91, 95,
            13 * 60, -13 * 60, 15 * 60, -15 * 60, 17 * 60 + 30, -17 * 60 - 30, 20 * 60, -20 * 60, 22 * 60, -22 * 60,
            12 * 60 + 25, -12 * 60 - 25, 23 * 60 + 40, -23 * 60 - 40]) {
            for (const timed of [false, true]) {
              for (const aheadMs of [0, 20 * M, 90 * M]) {
                yield { dir, st, kind, sched, aheadMs, make: () => row(dir, st, sched, kind, sched + d * M, timed) };
              }
            }
          }
        }
      }
    }
  }
}

test('the shared rules give every row of the grid the boards\' word, and hold back the same words', () => {
  let n = 0;
  const codes = new Set();
  for (const { dir, sched, aheadMs, make } of grid()) {
    const f = make();
    const want = B.adbStatus(f, dir, sched, NOW, aheadMs);
    const got = S.judge(f, dir, sched, NOW, aheadMs);
    assert.equal(got, want, [dir, f.status, (sched - NOW) / M, JSON.stringify(f[dir === 'dep' ? 'departure' : 'arrival']), aheadMs].join(' '));
    assert.equal(S.withheld(f, dir, got), B._adbClaimWithheld(f, dir, want));
    assert.equal(S.schedTsOf(f, dir), sched, 'the schedule, as mapADB reads it');
    // the Studio TV reads code() with no stamp: the rules, at the margin given
    assert.equal(S.code(f, dir, NOW, aheadMs), want);
    codes.add(got);
    n++;
  }
  assert.ok(n > 250000, n + ' compared');
  assert.deepEqual([...codes].sort(), [...S.CODES].sort(), 'every code the rules can give, and no other');
  // the margin a list earns: eight or more happened words, three in four of them timed
  const margins = new Set();
  for (const dir of ['dep', 'arr']) {
    for (const k of [0, 7, 8, 9, 12]) {
      for (let timedN = 0; timedN <= k; timedN++) {
        for (const stamp of [0, 24 * H, -24 * H, 13 * H, -15 * H, 20 * H]) {
          const list = [];
          for (let i = 0; i < k; i++) {
            const sched = NOW - (i + 1) * 20 * M;
            const leg = { airport: { iata: 'YYZ' }, scheduledTime: time(sched) };
            if (i < timedN) leg.runwayTime = time(sched + 7 * M + stamp);
            list.push({ number: 'AC ' + (100 + i), status: i % 2 ? 'Departed' : 'Landed', departure: leg, arrival: leg });
          }
          const want = B._adbClaimAheadMs(list, dir);
          assert.equal(S.claimAheadMs(list, dir), want, [dir, k, timedN, stamp].join(' '));
          margins.add(want);
        }
      }
    }
  }
  assert.deepEqual([...margins].sort((a, b) => a - b), [20 * M, 90 * M], 'both margins reached');
});

// ── 3. THE TIMELINE, EXACT AT EVERY MOMENT ──────────────────────────────────
// A seeded generator (mulberry32): the same sample and moments on every run.
function seeded(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// the moments a row can turn, worked out here from the boards' own helpers
// (not the shared file's): each leg's own time less the margin and plus 15
// minutes, and its runway time
function turns(f, dir, sched, aheadMs) {
  const a = f._claimTimed ? B.TIMED : (aheadMs || B.UNTIMED);
  const out = [];
  for (const leg of [f.departure, f.arrival]) {
    const own = B._adbLegUpdateTs(leg, sched) || sched;
    out.push(own - a, own + 15 * M);
    const r = leg.runwayTime && (leg.runwayTime.local || leg.runwayTime.utc);
    if (r) out.push(B._adbNearestDayTs(B.adbTs(r), sched));
  }
  return out.filter(Number.isFinite);
}
// the stamp of a row read at T against adbStatus at T, at each moment the row
// can turn (and a millisecond either side), at each step the stamp holds (the
// same), at moments drawn at random within twelve hours of its schedule, and
// three days either side
function holdsEverywhere(f, dir, sched, aheadMs, rnd, what) {
  const st = S.stamp(f, dir, aheadMs);
  assert.ok(st, 'stamped: ' + what);
  const row = JSON.parse(JSON.stringify(Object.assign({}, f, { _st: st })));   // as it travels
  const at = [sched - 72 * H, sched + 72 * H];
  for (const x of turns(f, dir, sched, aheadMs).concat((st.s || []).map((p) => p[0]))) at.push(x - 1, x, x + 1);
  for (let i = 0; i < 24; i++) at.push(Math.round(sched - 12 * H + rnd() * 24 * H));
  for (const T of at) {
    assert.equal(S.servedCode(row, dir, T), B.adbStatus(f, dir, sched, T, aheadMs), what + ' at ' + new Date(T).toISOString() + ' (' + T + ')');
  }
  return { st, checked: at.length };
}

test('a stamp read at any moment gives what adbStatus gives at that moment (a fixed sample of the grid)', () => {
  const rnd = seeded(24291);
  let rows = 0, checked = 0, withSteps = 0;
  const turnsSeen = new Set();
  for (const { dir, st, kind, sched, aheadMs, make } of grid()) {
    // one row in 80, and one in 20 of the rows whose word or runway time can
    // turn with the clock
    const clocked = S.happenedWord(S.fold(st), dir) || kind === 'runwayTime';
    if (rnd() >= (clocked ? 1 / 20 : 1 / 80)) continue;
    const f = make();
    const r = holdsEverywhere(f, dir, sched, aheadMs, rnd, [dir, f.status, (sched - NOW) / M, aheadMs, f._claimTimed ? 'timed' : ''].join(' '));
    rows++;
    checked += r.checked;
    if (r.st.s) { withSteps++; let prev = r.st.c; for (const [, c] of r.st.s) { turnsSeen.add(prev + '>' + c); prev = c; } }
  }
  assert.ok(rows > 6000 && withSteps > 4000, rows + ' rows, ' + withSteps + ' with steps');
  assert.ok(checked > 250000, checked + ' moments');
  // the turns the rules make with the clock: a held word believed, an arrived
  // word on a departure row turning Departed, a runway time passed
  for (const t of ['scheduled>departed', 'delayed>arrived', 'early>landed', 'scheduled>arrived', 'expected>arrived', 'delayed>departed', 'early>departed']) {
    assert.ok(turnsSeen.has(t), 'a step ' + t + ' (seen: ' + [...turnsSeen].sort().join(', ') + ')');
  }
});

test('a stamp turns at each moment of the rules, to the millisecond', () => {
  const T0 = Date.parse('2026-12-18T15:00:00Z');
  const row = (dir, status, extra, here) => {
    const leg = Object.assign({ airport: { iata: 'YHZ' }, scheduledTime: time(T0) }, here || {});
    const other = { airport: { iata: 'YYZ' }, scheduledTime: time(dir === 'dep' ? T0 + 2 * H : T0 - 2 * H) };
    return Object.assign({ number: 'AC 600', status }, dir === 'dep' ? { departure: leg, arrival: other } : { arrival: leg, departure: other }, extra || {});
  };
  // [row, direction, margin of the list, the moment, before it, from it]
  const cases = [
    // an arrival called Arrived with its new time 30 minutes late: Delayed until 90 minutes before that time
    [row('arr', 'Arrived', null, { revisedTime: time(T0 + 30 * M) }), 'arr', 0, T0 - 60 * M, 'delayed', 'arrived'],
    // the same in a list that writes its times on the row: 20 minutes
    [row('arr', 'Arrived', null, { revisedTime: time(T0 + 30 * M) }), 'arr', 20 * M, T0 + 10 * M, 'delayed', 'arrived'],
    // Landed, timed by its adapter: 20 minutes whatever the list
    [row('arr', 'Landed', { _claimTimed: true }, { predictedTime: time(T0 - 10 * M) }), 'arr', 90 * M, T0 - 30 * M, 'early', 'landed'],
    // Arrived on a departure row: Departed from 15 minutes past its own time
    [row('dep', 'Arrived'), 'dep', 0, T0 + 15 * M, 'scheduled', 'departed'],
    [row('dep', 'Landed', null, { revisedTime: time(T0 + 20 * M) }), 'dep', 0, T0 + 35 * M, 'delayed', 'departed'],
    // Departed sent early: believed 90 minutes before its own time, 20 where timed
    [row('dep', 'Departed'), 'dep', 0, T0 - 90 * M, 'scheduled', 'departed'],
    [row('dep', 'EnRoute', { _claimTimed: true }), 'dep', 0, T0 - 20 * M, 'scheduled', 'departed'],
    // a runway time: Departed or Arrived from that minute
    [row('dep', 'Expected', null, { runwayTime: time(T0 + 4 * M) }), 'dep', 0, T0 + 4 * M, 'expected', 'departed'],
    [row('arr', 'OnTime', null, { runwayTime: time(T0 - 4 * M) }), 'arr', 0, T0 - 4 * M, 'ontime', 'arrived'],
    [row('arr', 'Scheduled', null, { runwayTime: time(T0 + 25 * M) }), 'arr', 0, T0 + 25 * M, 'delayed', 'arrived']
  ];
  for (const [f, dir, margin, at, before, after] of cases) {
    const what = [dir, f.status, margin / M, new Date(at).toISOString()].join(' ');
    const st = S.stamp(f, dir, margin);
    assert.ok(st && st.s && st.s.some((p) => p[0] === at && p[1] === after), what + ': a step at the moment (' + JSON.stringify(st) + ')');
    const sched = schedOf(f, dir);
    for (const [T, want] of [[at - 1, before], [at, after], [at + 1, after]]) {
      assert.equal(S.servedCode(Object.assign({}, f, { _st: st }), dir, T), want, what + ' ' + (T - at));
      assert.equal(B.adbStatus(f, dir, sched, T, margin), want, 'the boards: ' + what + ' ' + (T - at));
    }
    holdsEverywhere(f, dir, sched, margin, seeded(at % 1000), what);
  }
  // a row with nothing the clock can change has no steps at all
  const still = S.stamp(row('dep', 'Boarding'), 'dep', 0);
  assert.deepEqual(still, { v: 1, d: 'dep', w: 'boarding', k: still.k, c: 'boarding', m: 90 });
  assert.match(still.k, /^[0-9a-f]{8}$/);
});

// ── 4. WHOLE LISTS, STAMPED AS THE SERVER WILL ──────────────────────────────
const R = new Function([fnIn(ROUTER, 'fidsNeutralWord'), fnIn(ROUTER, 'yyzIataFromId2'), fnIn(ROUTER, 'yyzStatus'), fnIn(ROUTER, 'yyzToAdbFlight'),
  'return { yyzToAdbFlight };'].join('\n'))();

function checkList(list, dir, now, what) {
  const before = JSON.stringify(list);
  const r = S.stampList(list, dir, now);
  assert.equal(JSON.stringify(list), before, what + ': the list it was given is left as it was');
  assert.equal(r.rows.length, list.length, what);
  const m = B._adbClaimAheadMs(list, dir);
  const steps = new Set();
  let stamped = 0;
  r.rows.forEach((row, i) => {
    const f = list[i];
    if (!row._st) { assert.equal(row, f, what + ': a row with no stamp is handed on as it was'); return; }
    stamped++;
    assert.notEqual(row, f, 'a copy');
    assert.deepEqual(Object.assign({}, row, { _st: undefined }), Object.assign({}, f, { _st: undefined }), 'the copy is the row');
    assert.equal(row._st.m * M, m, what + ': the margin of the whole list');
    assert.equal(row._st.d, dir);
    const sched = schedOf(f, dir);
    const back = JSON.parse(JSON.stringify(row));
    for (const T of [now, now - 30 * M, now + 30 * M, now + 3 * H].concat((row._st.s || []).flatMap((p) => [p[0] - 1, p[0]]))) {
      assert.equal(S.servedCode(back, dir, T), B.adbStatus(f, dir, sched, T, m), what + ' ' + f.number + ' at ' + new Date(T).toISOString());
    }
    for (const p of row._st.s || []) if (p[0] > now) steps.add(p[0]);
  });
  assert.deepEqual(r.fx, [...steps].sort((a, b) => a - b).slice(0, S.FX_MAX), what + ': the step times to come, sorted, each once');
  return { r, stamped, m };
}

test('whole lists of Halifax, Orlando and Toronto: every row stamped at the margin of its list, its steps to come handed on', async () => {
  const YHZ_NOW = Date.parse('2026-11-07T17:45:00Z');
  for (const [file, key, dir] of [['yhz-departures-2026-11-07T1745Z.json', 'departures', 'dep'], ['yhz-arrivals-2026-11-07T1745Z.json', 'arrivals', 'arr']]) {
    const list = JSON.parse(fixture(file))[key];
    const { stamped } = checkList(list, dir, YHZ_NOW, file);
    assert.equal(stamped, list.length, file + ': every row');
  }
  const { mcoParseFeed } = await import('../workers/fids-proxy.js');
  const MCO_NOW = Date.parse('2026-09-06T02:11:21-04:00');
  for (const [file, dir] of [['mco-dep-sample.json', 'dep'], ['mco-arr-sample.json', 'arr']]) {
    const list = mcoParseFeed(fixture(file), dir, MCO_NOW);
    assert.ok(list.length > 300, file);
    const { stamped } = checkList(list, dir, MCO_NOW, file);
    assert.equal(stamped, list.length, file + ': every row');
  }
  // Toronto, 2026-11-02 at 14:18 (tests/claim-ahead.test.js): AS385 says
  // arrived with its time at 16:05 and AA1111 landed with its time at 16:23
  const CAP = JSON.parse(fixture('yyz-arr-2026-11-02-1918.json'));
  const YYZ_NOW = Date.parse(CAP.asOfUtc);
  const YYZ = CAP.list.map(R.yyzToAdbFlight).filter(Boolean);
  const { r, m } = checkList(YYZ, 'arr', YYZ_NOW, 'Toronto arrivals');
  assert.equal(m, 20 * M, 'Pearson writes the actual time on its arrived rows');
  const of = (n) => r.rows.find((f) => f.number === n);
  assert.equal(S.servedCode(of('AS385'), 'arr', YYZ_NOW), 'scheduled');
  assert.equal(S.servedCode(of('AA1111'), 'arr', YYZ_NOW), 'delayed');
  // and each is believed 20 minutes before its own time, a step still to come
  const due = Date.parse('2026-11-02T16:05:00-05:00') - 20 * M;
  assert.equal(S.servedCode(of('AS385'), 'arr', due - 1), 'scheduled');
  assert.equal(S.servedCode(of('AS385'), 'arr', due), 'arrived');
  assert.ok(r.fx.includes(due), 'its step is among those to come');
});

test('a list with more steps to come than the cap hands on the earliest; a row that cannot be stamped is handed on as it was', () => {
  const T0 = Date.parse('2026-12-18T15:00:00Z');
  // 300 arrivals called Landed, each due a minute after the one before, from
  // two hours ahead: each turns 90 minutes before its time, all still to come
  const list = [];
  for (let i = 0; i < 300; i++) list.push({ number: 'XX ' + i, status: 'Landed', arrival: { scheduledTime: time(T0 + 2 * H + i * M) }, departure: { scheduledTime: time(T0) } });
  const r = S.stampList(list, 'arr', T0);
  assert.equal(r.fx.length, S.FX_MAX);
  assert.equal(S.FX_MAX, 200);
  assert.deepEqual(r.fx, list.slice(0, 200).map((f, i) => T0 + 2 * H + i * M - 90 * M), 'the earliest 200, in order');
  // a row with no readable time, a row with one leg, a row that throws, not a row at all
  const bad = { number: 'BAD 1', status: 'Landed', departure: { scheduledTime: { local: 'soon' } }, arrival: { scheduledTime: { local: 'soon' } } };
  const oneLeg = { number: 'ONE 1', status: 'Departed', departure: { scheduledTime: time(T0) } };
  const throws = { number: 'THR 1', status: 'Scheduled', departure: { scheduledTime: time(T0) } };
  Object.defineProperty(throws, 'arrival', { enumerable: true, get() { throw new Error('a row that throws'); } });
  const good = { number: 'AC 1', status: 'Departed', departure: { scheduledTime: time(T0 + 30 * M) }, arrival: { scheduledTime: time(T0 + 2 * H) } };
  const out = S.stampList([bad, oneLeg, throws, null, 7, good], 'dep', T0);
  assert.equal(out.rows[0], bad);
  assert.equal(out.rows[1], oneLeg);
  assert.equal(out.rows[2], throws);
  assert.equal(out.rows[3], null);
  assert.equal(out.rows[4], 7);
  assert.equal(S.servedCode(out.rows[5], 'dep', T0), 'departed', 'the good row of the same list is stamped');
  assert.deepEqual(out.fx, []);
  assert.deepEqual(S.stampList(null, 'dep', T0), { rows: [], fx: [] });
  assert.equal(S.stamp(good, 'both', 0), null, 'a direction the rules do not know');
  // an airport whose list has no time for the schedule at all: the code is
  // the word as before (the Studio prints the word of the airport)
  assert.equal(S.code(bad, 'dep', T0, 0), null);
  assert.equal(S.code(null, 'dep', T0, 0), null);
  assert.equal(S.code(good, 'dep', NaN, 0), null);
});

// ── 5. A STAMP IS READ ONLY FOR THE ROW IT WAS MADE FOR ─────────────────────
test('a stamp is refused when these rules did not make it, or made it for another row', () => {
  const T0 = Date.parse('2026-12-18T15:00:00Z');
  const f = { number: 'AC 8', status: 'Arrived', arrival: { scheduledTime: time(T0), revisedTime: time(T0 + 30 * M) }, departure: { scheduledTime: time(T0 - 2 * H) } };
  const st = S.stamp(f, 'arr', 0);
  assert.deepEqual(st.s, [[T0 - 60 * M, 'arrived']]);
  const good = () => JSON.parse(JSON.stringify(Object.assign({}, f, { _st: st })));
  const at = T0;   // past the step: arrived
  assert.equal(S.servedCode(good(), 'arr', at), 'arrived');
  assert.equal(S.servedCode(good(), 'arr', T0 - 61 * M), 'delayed');
  const refused = (what, change, mode) => {
    const row = good();
    change(row);
    assert.equal(S.servedCode(row, mode || 'arr', at), null, what);
    // and code() then runs the rules on the row as it is
    const sched = S.schedTsOf(row, mode || 'arr');
    assert.equal(S.code(row, mode || 'arr', at, 0), sched ? B.adbStatus(row, mode || 'arr', sched, at, 0) : null, what + ': the rules decide');
  };
  // _st missing or not an object
  refused('no stamp', (r) => { delete r._st; });
  refused('a stamp that is a word', (r) => { r._st = 'arrived'; });
  refused('a stamp that is a list', (r) => { r._st = [st]; });
  refused('a stamp that is null', (r) => { r._st = null; });
  // v not a number, below MIN_V, above V (a newer server: an old page may not know its codes)
  refused('no version', (r) => { delete r._st.v; });
  refused('a version as text', (r) => { r._st.v = '1'; });
  refused('a version below the oldest read', (r) => { r._st.v = 0; });
  refused('a newer version', (r) => { r._st.v = 2; });
  assert.equal(S.V, 1);
  assert.equal(S.MIN_V, 1);
  // d !== mode
  refused('the other direction', (r) => {}, 'dep');
  refused('a stamp made for departures', (r) => { r._st.d = 'dep'; });
  // w !== fold(row.status)
  refused('a word changed on the screen since', (r) => { r.status = 'Delayed'; });
  refused('a word changed in the stamp', (r) => { r._st.w = 'landed'; });
  // k !== inputsKey(row)
  refused('a new time since', (r) => { r.arrival.revisedTime = time(T0 + 45 * M); });
  refused('a runway time since', (r) => { r.arrival.runwayTime = time(T0 + 5 * M); });
  refused('a timed claim since', (r) => { r._claimTimed = true; });
  refused('the other leg moved since', (r) => { r.departure.revisedTime = time(T0 - H); });
  refused('a key changed in the stamp', (r) => { r._st.k = '00000000'; });
  // c, or a step code, not one of the 14
  refused('a word for the first code', (r) => { r._st.c = 'Delayed'; });
  refused('an unknown first code', (r) => { r._st.c = 'enroute'; });
  refused('an unknown step code', (r) => { r._st.s[0][1] = 'finalcall'; });
  // steps that are not finite, in order and pairs
  refused('steps that are not a list', (r) => { r._st.s = { 0: r._st.s[0] }; });
  refused('steps that are null', (r) => { r._st.s = null; });
  refused('a step of three', (r) => { r._st.s[0].push('x'); });
  refused('a step of one', (r) => { r._st.s[0] = [r._st.s[0][0]]; });
  refused('a step at no time', (r) => { r._st.s[0][0] = null; });
  refused('a step at a time as text', (r) => { r._st.s[0][0] = String(r._st.s[0][0]); });
  refused('steps out of order', (r) => { r._st.s.push([T0 - 2 * H, 'delayed']); });
  refused('two steps at one time', (r) => { r._st.s.push([r._st.s[0][0], 'delayed']); });
  // and a moment that is not one
  assert.equal(S.servedCode(good(), 'arr', NaN), null);
  assert.equal(S.servedCode(good(), 'arr', '2026-12-18'), null);
  assert.equal(S.servedCode(null, 'arr', at), null);
  // a row whose stamp holds is read from it, not from the rules: a stamp the
  // server made at another margin wins over the margin of the screen
  const wide = S.stamp(f, 'arr', 0), narrow = S.stamp(f, 'arr', 20 * M);
  assert.notDeepEqual(wide.s, narrow.s);
  assert.equal(S.code(Object.assign({}, f, { _st: narrow }), 'arr', T0 - 30 * M, 0), 'delayed', 'the stamp: 20 minutes');
  assert.equal(S.code(f, 'arr', T0 - 30 * M, 0), 'arrived', 'the rules at the margin given: 90 minutes');
  // a stamp read back after it travelled as JSON is the same stamp
  assert.deepEqual(JSON.parse(JSON.stringify(st)), st);
});

test('a local time with no offset beside a utc time gives way to the utc time; one with an offset is read as the boards read it', () => {
  const f = { status: 'Scheduled', departure: { scheduledTime: { local: '2026-12-18 11:00', utc: '2026-12-18 15:00Z' } }, arrival: {} };
  assert.equal(S.schedTsOf(f, 'dep'), Date.parse('2026-12-18T15:00:00Z'));
  f.departure.scheduledTime.local = '2026-12-18 11:00-04:00';
  assert.equal(S.schedTsOf(f, 'dep'), Date.parse('2026-12-18T15:00:00Z'));
  f.departure.scheduledTime = { local: '2026-12-18 11:00+0100' };
  assert.equal(S.schedTsOf(f, 'dep'), Date.parse('2026-12-18T10:00:00Z'));
  f.departure.scheduledTime = { utc: '2026-12-18 15:00Z' };
  assert.equal(S.schedTsOf(f, 'dep'), Date.parse('2026-12-18T15:00:00Z'));
  assert.equal(S.schedTsOf(f, 'arr'), null);
  assert.equal(S.schedTsOf({ departure: { scheduledTime: { local: 'never' } } }, 'dep'), null);
});

// ── THE FILE, AS PAGES AND THE SERVER LOAD IT ───────────────────────────────
test('flight-status.js loads as the asker does: module.exports in node, window.FidsStatus on a page, the brain clock when the page has one', () => {
  for (const k of ['V', 'MIN_V', 'CODES', 'TIMED_MS', 'UNTIMED_MS', 'fold', 'adbTs', 'nearestDayTs', 'legUpdateTs', 'happenedWord', 'claimAheadMs',
    'judge', 'withheld', 'schedTsOf', 'ownOf', 'inputsKey', 'timeline', 'stamp', 'stampList', 'servedCode', 'code', 'now']) assert.ok(k in S, k);
  assert.deepEqual(S.CODES, ['scheduled', 'ontime', 'expected', 'boarding', 'final', 'gateclosed', 'departed', 'active', 'landed', 'arrived', 'delayed', 'early', 'cancelled', 'diverted']);
  // every code is a code for the board languages (lower case, no words)
  for (const c of S.CODES) assert.match(c, /^[a-z][a-z0-9_-]*$/);
  // no ESM: the server bundles it and node requires it
  assert.ok(!FS_TOKS.toks.some((t) => t.t === 'id' && (t.v === 'import' || t.v === 'export')), 'no import or export');
  assert.ok(!/(^|[^.\w])require\(/.test(FS_SRC), 'requires nothing');
  // on a page: window.FidsStatus, and nothing else of it on the window
  const win = {};
  win.window = win;
  vm.createContext(win);
  vm.runInContext(FS_SRC, win, { filename: 'flight-status.js' });
  assert.equal(typeof win.FidsStatus.servedCode, 'function');
  assert.deepEqual(Object.keys(win).sort(), ['FidsStatus', 'window']);
  // with no window, it writes to no global
  const bare = {};
  vm.createContext(bare);
  vm.runInContext(FS_SRC, bare);
  assert.deepEqual(Object.keys(bare), []);
  // the clock: the brain clock when the asker of the page says it, else its own
  win.ocBrain = { serverNow: () => 1766679000000 };
  assert.equal(win.FidsStatus.now(), 1766679000000);
  win.ocBrain = { serverNow: () => NaN };
  assert.ok(Math.abs(win.FidsStatus.now() - Date.now()) < 5000);
  win.ocBrain = { serverNow: () => { throw new Error('no'); } };
  assert.ok(Math.abs(win.FidsStatus.now() - Date.now()) < 5000);
  win.ocBrain = {};
  assert.ok(Math.abs(win.FidsStatus.now() - Date.now()) < 5000);
  assert.ok(Math.abs(S.now() - Date.now()) < 5000);
  // its comments are free of apostrophes (the quote counters of other tests)
  for (const c of FS_TOKS.comments) assert.doesNotMatch(c.v, /'/, 'line ' + c.line);
});

test('the pages load the shared rules at the build tag, right after the asker of the brain; the board languages know the file', () => {
  const tag = (CORE.match(/var FIDS_BUILD_TAG = 'v(\d+)';/) || [])[1];
  assert.ok(tag);
  for (const p of ['fids.html', 'gids.html', 'bids.html', 'traffic.html', 'app.html']) {
    const html = read(WEB, p);
    assert.ok(html.includes(`<script src="js/brain-ask.js?v=${tag}"></script>\n<script src="js/flight-status.js?v=${tag}"></script>\n`), p);
    if (p !== 'app.html') assert.ok(html.indexOf('js/flight-status.js') < html.indexOf('<script src="js/fids-core.js?v='), p + ': before the core');
  }
  const player = read(WEB, 'studio', 'player.html');
  assert.ok(player.includes(`  <script src="../js/brain-ask.js?v=${tag}"></script>\n  <script src="../js/flight-status.js?v=${tag}"></script>\n`), 'studio/player.html');
  assert.ok(player.indexOf('flight-status.js') < player.indexOf('studio-player.js'), 'before the player');
  // classified with the passenger scripts, next to the asker
  const policy = read(ROOT, 'tests', 'i18n', 'policy.js');
  assert.match(policy, /'fids-current\/js\/brain-ask\.js',\n(\s*\/\/[^\n]*\n)*\s*'fids-current\/js\/flight-status\.js',/);
  // the Studio TV reads the rules from the page (js/studio-data.js)
  assert.match(read(WEB, 'js', 'studio-data.js'), /const S = page && page\.FidsStatus;/);
});
