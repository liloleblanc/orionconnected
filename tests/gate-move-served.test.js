// v24296 — GATE CHANGES, ONCE (step 3b, part 4 of ONE BRAIN, MANY STATIONS).
//
// A screen tells a gate change by comparing the gate of a departure across
// the lists it fetched itself (fids-core.js trackGateChanges), so a screen
// that loaded or restarted after a move never knew of it, and two screens at
// one gate could disagree. The worker holds the shared copy before and the
// new one each time it writes a list (feedGuard), so it remembers each move
// once, as a screen that saw every copy does, and puts it on the departure
// (workers/fids-proxy.js gateMovePayload, the row field _gt). The five own
// adapters pass it on; mapADB keeps it out of sight on the row
// (fidsGateMoveSource); trackGateChanges merges it into the record of the
// screen (fidsServedGateMove, _gateServedRecord). A field that does not fit is
// refused and the screen keeps its own rule.
//
// Here: the worker remembers each move as a watching screen does; every
// screen (watching, fresh, restarted) agrees, and the moves they show are the
// moves the v24295 page shows; refused fields change nothing; a move a screen
// caught is never erased, and a staff correction is never rewound; the same
// copy at two moments, and from two writers, is the same text and hash; the
// badge reads the clock of the worker; the hours of the board; the stream
// tour keeps the moves of the other airport; paths left alone; copies and
// pins; no new Intl.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import * as W from '../workers/fids-proxy.js';

const require = createRequire(import.meta.url);
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const { tokenize, htmlScripts } = require('./i18n/tok.js');
const CORE = read('fids-current/js/fids-core.js');
const APP = read('fids-current/app.html');
const ROUTER = read('fids-current/js/feed-router.js');
const WORKER = read('workers/fids-proxy.js');
const MIN = 60000, HOUR = 3600000;
const clone = (x) => JSON.parse(JSON.stringify(x));
const fx = (f) => JSON.parse(read('tests/fixtures/' + f));
const GT_LINE = "...(f._gt && typeof f._gt === 'object' && !Array.isArray(f._gt) ? { _gt: f._gt } : {})";
const T0 = Date.parse('2026-12-26T12:00:00Z');

// trackGateChanges as v24295 had it, kept here as text: the rule of a page
// that never heard of the field (the old page of test 2).
const OLD_TRACK = String.raw`function trackGateChanges(flightsArr) {
  if (!flightsArr || !flightsArr.length) return;
  var hist = getGateHistory();
  var changed = false;
  var now = Date.now();
  var active = {};
  var perNum = {};
  flightsArr.forEach(function (f) {
    if (f && f.flight && f._sortTs) { var n = String(f.flight).toUpperCase(); perNum[n] = (perNum[n] || 0) + 1; }
  });

  flightsArr.forEach(function(f) {
    if (!f || !f.flight || !f._sortTs) return;
    var key = _gateRowKey(f);
    active[key] = true;
    var entry = hist[key];
    var st = String(f.status || '').replace(/[\s_-]+/g, '').toLowerCase();
    if (st === 'departed' || st === 'cancelled' || st === 'canceled') {
      if (entry) { delete hist[key]; changed = true; }
      return;
    }
    var curGate = _gcGate(f.gate);
    if (!curGate) return;
    if (!entry) {
      entry = _gateLegacyRecord(hist, f, perNum, curGate);
      if (entry) { hist[key] = entry; changed = true; }
    }
    if (!entry) {
      hist[key] = { flight: String(f.flight).toUpperCase(), currentGate: curGate, changedAt: 0 };
      changed = true;
      return;
    }
    if (entry.currentGate !== curGate) {
      var was = Array.isArray(entry.left) ? entry.left.slice() : (entry.previousGate ? [entry.previousGate] : []);
      was.push(entry.currentGate);
      var left = [];
      was.forEach(function (g) { if (g && g !== curGate && left.indexOf(g) < 0) left.push(g); });
      hist[key] = {
        flight: String(f.flight).toUpperCase(),
        currentGate: curGate,
        previousGate: entry.currentGate,
        left: left.slice(-4),
        changedAt: now
      };
      changed = true;
    }
  });
  Object.keys(hist).forEach(function(k) {
    if (!active[k]) { delete hist[k]; changed = true; }
  });
  if (changed) setGateHistory(hist);
}`;

// ── source pieces: a function as the tokenizer of tests/i18n reads it ────
const TOKS = new Map();
const toksOf = (src) => { if (!TOKS.has(src)) TOKS.set(src, tokenize(src, { file: 'src.js' }).toks); return TOKS.get(src); };
function fnSrc(SRC, name) {
  const toks = toksOf(SRC);
  const at = toks.findIndex((x, i) => x.t === 'id' && x.v === 'function' && toks[i + 1] && toks[i + 1].v === name);
  assert.ok(at >= 0, name + ' must exist');
  let i = toks.findIndex((x, j) => j > at && x.t === 'punc' && x.v === '{'), depth = 0;
  for (; i < toks.length; i++) {
    if (toks[i].t !== 'punc') continue;
    if (toks[i].v === '{' || toks[i].v === '${') depth++;
    else if ((toks[i].v === '}' || toks[i].v === '}$') && --depth === 0) break;
  }
  return SRC.slice(toks[at].s, toks[i].e);
}
const NEW_CORE_FNS = ['_gateServedSkew', 'fidsServedGateMove', '_gateSameSet', '_gateServedRecord', '_gateRecordKept', 'fidsGateMoveSource'];
const WORKER_BLOCK = (() => {
  const a = WORKER.indexOf('// v24296 — GATE CHANGES, ONCE (step 3b, part 4)');
  const b = WORKER.indexOf('__name(gateMovePayload, "gateMovePayload");');
  assert.ok(a > 0 && b > a, 'the worker block');
  return WORKER.slice(a, b);
})();

// ── time zones ────────────────────────────────────────────────────────────
const zoneNow = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
async function inZone(tz, fn) {
  const was = process.env.TZ;
  process.env.TZ = tz;
  try {
    const z = zoneNow();
    assert.ok(tz === 'UTC' ? /^(Etc\/)?UTC$/.test(z) : z === tz, 'this part runs in ' + tz + ' (it runs in ' + z + ')');
    return await fn();
  } finally {
    if (was === undefined) delete process.env.TZ; else process.env.TZ = was;
  }
}

// ── the worker: rows, the shared copy ─────────────────────────────────────
const adb = (n, sched, gate, status, more) => Object.assign({
  number: n, status: status || 'Scheduled', codeshareStatus: 'IsOperator',
  departure: { airport: { iata: 'YHZ' }, scheduledTime: { utc: sched, local: sched }, gate, quality: ['Live'] },
  arrival: { airport: { iata: 'YYZ' } }, airline: { iata: String(n).slice(0, 2), name: 'Air Canada' }
}, more || {});
function site() {
  const kvs = new Map();
  const kv = {
    async get(k, o) { const e = kvs.get(k); if (e == null) return null; return o && (o === 'json' || o.type === 'json') ? JSON.parse(e) : e; },
    async put(k, v) { kvs.set(k, String(v)); },
    async delete(k) { kvs.delete(k); }
  };
  return { kvs, env: { FIDS_LIVE_FLIGHTS: kv } };
}
const rowsOf = (p) => (Array.isArray(p) ? p : ((p && (p.list || p.departures)) || []));
async function guarded(s, T, code, slot, payload) {
  const saved = { caches: globalThis.caches, fetch: globalThis.fetch, now: Date.now };
  globalThis.caches = { default: { async match() { return undefined; }, async put() {} } };
  globalThis.fetch = async () => { throw new Error('no network in this test'); };
  Date.now = () => T;
  W._feedResetMemory();
  try {
    const empty = () => (slot === 'win' ? [] : (code === 'MCO' ? { departures: [] } : { list: [] }));
    const g = await W.feedGuard(s.env, null, code, 'dep', slot, async () => clone(payload), { rows: (p) => rowsOf(p).length, empty });
    const raw = s.kvs.get('fg:v1:' + code + ':' + slot + ':dep');
    return { g, doc: raw ? JSON.parse(raw) : null };
  } finally {
    globalThis.caches = saved.caches; globalThis.fetch = saved.fetch; Date.now = saved.now;
    W._feedResetMemory();
  }
}

// ── a watching screen of v24295, lifted (test 1) ──────────────────────────
function oldScreen() {
  const store = {};
  const ls = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  const clock = { t: T0 };
  const D = class extends Date { constructor(...a) { if (a.length) super(...a); else super(clock.t); } static now() { return clock.t; } };
  const src = [CORE.match(/^var _GATE_HISTORY_KEY = .*;$/m)[0],
    ...['_gcGate', '_gateRowKey', 'getGateHistory', 'setGateHistory', '_gateLegacyRecord'].map((n) => fnSrc(CORE, n)), OLD_TRACK].join('\n');
  const api = new Function('localStorage', 'console', 'Date', src + '\nreturn { track: trackGateChanges, hist: getGateHistory, gc: _gcGate };')(ls, { log() {} }, D);
  return Object.assign(api, { clock, store });
}

// ── a board: the page in a sandbox ────────────────────────────────────────
function board(ap, opts) {
  opts = opts || {};
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const nothing = (name) => new Proxy(function () {}, {
    get(t, k) {
      if (k === Symbol.toPrimitive) return () => '';
      if (k === Symbol.iterator) return function* () {};
      if (k === 'then') return undefined;
      if (k === 'length') return 0;
      if (k === 'toString' || k === 'valueOf') return () => '';
      return nothing(name + '.' + String(k));
    },
    set() { return true; }, apply() { return nothing(name + '()'); }, construct() { return nothing('new ' + name); }, has() { return true; }
  });
  const store = opts.store || {};
  let writes = 0;
  const ls = {
    getItem: (k) => (own(store, k) ? store[k] : null),
    setItem: (k, v) => { if (k === 'fids_gate_history') writes++; store[k] = String(v); },
    removeItem: (k) => { delete store[k]; }, key: () => null, length: 0, clear() {}
  };
  // the clock of the device, and the clock of the worker (the brain)
  const clock = { t: T0, server: T0 };
  const DateX = class extends Date {
    constructor(...a) { if (a.length) super(...a); else super(clock.t); }
    static now() { return clock.t; }
  };
  const apSel = { value: ap };
  const doc = new Proxy({}, { get(t, k) { return k === 'getElementById' ? (id) => (id === 'apSel' ? apSel : nothing('el#' + id)) : nothing('document.' + String(k)); } });
  const ctx = {
    Date: DateX,
    console: { log() {}, warn() {}, error() {}, info() {}, debug() {} }, localStorage: ls, sessionStorage: ls, document: doc,
    navigator: { userAgent: 'node', language: 'en' }, fetch: () => new Promise(() => {}), performance: { now: () => Date.now() },
    location: { search: '?ap=' + ap, hostname: 'localhost', href: 'http://localhost/fids.html?ap=' + ap, pathname: '/fids.html', origin: 'http://localhost' },
    setTimeout: () => 0, setInterval: () => 0, clearTimeout() {}, clearInterval() {}, requestAnimationFrame: () => 0, cancelAnimationFrame() {},
    URL, URLSearchParams, Intl, CustomEvent: function () {}, Event: function () {}, Image: function () { return nothing('img'); },
    MutationObserver: function () { return { observe() {}, disconnect() {} }; }, ResizeObserver: function () { return { observe() {}, disconnect() {} }; },
    IntersectionObserver: function () { return { observe() {}, disconnect() {} }; }, matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }),
    getComputedStyle: () => nothing('style'), addEventListener() {}, removeEventListener() {}, dispatchEvent() {},
    atob: (s) => Buffer.from(s, 'base64').toString('binary'), btoa: (s) => Buffer.from(s, 'binary').toString('base64')
  };
  ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const f of ['flight-status.js', 'host-airport.js', 'board-strings.js', 'feed-router.js', 'fids-core.js', 'airport-coords.js']) {
    if (f === 'flight-status.js' && opts.noRules) continue;
    vm.runInContext(read('fids-current/js/' + f), ctx, { filename: f });
  }
  vm.runInContext('var __the = function (n) { return eval(n); };', ctx);
  if (opts.old) vm.runInContext(OLD_TRACK, ctx, { filename: 'v24295-trackGateChanges.js' });
  if (!opts.noBrain) ctx.ocBrain = { serverNow: () => clock.server };
  const a = CORE.indexOf('    let _gateChanged = false;');
  const b = CORE.indexOf('    } catch (e) {}', a) + '    } catch (e) {}'.length;
  assert.ok(a > 0 && b > a, 'the badge of a row');
  const badge = vm.runInContext('(function (f) {\n' + CORE.slice(a, b) + '\nreturn _gateChanged; })', ctx);
  return { ctx, the: (n) => ctx.__the(n), clock, store, badge, writes: () => writes, old: !!opts.old };
}
const HKEY = 'fids_gate_history';
const histOf = (B) => JSON.parse(B.store[HKEY] || '{}');
const stripGt = (x) => { if (Array.isArray(x)) return x.map(stripGt); if (x && typeof x === 'object') { const o = {}; for (const k of Object.keys(x)) if (k !== '_gt') o[k] = stripGt(x[k]); return o; } return x; };
const ZONE_OF = { YHZ: 'America/Halifax', YUL: 'America/Toronto', JFK: 'America/New_York', MCO: 'America/New_York' };
// One fetch of the departures by a page, the way fetchLive runs it: the own
// lists through _adbFetchRaw, Orlando and the registry lists as the page
// reads them (json.departures); an old page drops the field in its adapters.
async function pass(B, code, slot, payload, T, server, fix) {
  B.clock.t = T; B.clock.server = server == null ? T : server;
  const body = B.old ? stripGt(payload) : clone(payload);
  let depRaw;
  if (slot === 'win') depRaw = { departures: body };
  else if (!Array.isArray(body.list)) depRaw = { departures: body.departures };
  else {
    const text = JSON.stringify(body);
    B.ctx.fetch = async () => ({ ok: true, status: 200, headers: { get() { return null; } }, json: async () => JSON.parse(text), text: async () => text });
    depRaw = await B.the('_adbFetchRaw')(code, 'Departure');
  }
  B.the('_fidsSetLookahead')(depRaw, null);
  const data = B.the('data');
  data.dep = B.the('_fidsCollapseRevisions')(B.the('mapADB')(depRaw, 'dep'), ZONE_OF[code] || 'UTC');
  if (fix) fix(data.dep, B);
  B.the('trackGateChanges')(data.dep);
  return data.dep;
}
// What the gate screens show as moved away: gate:flight@time>gate.
function movedAway(B, T) {
  B.clock.t = T;
  const gates = new Set();
  for (const e of Object.values(histOf(B))) for (const g of (e.left || [])) gates.add(g);
  const out = new Set();
  for (const g of gates) for (const m of B.the('_gateMovedAway')(g, T)) out.add(g + ':' + m.f.flight + '@' + m.f._sortTs + '>' + m.to);
  return out;
}
// (a row with no move on record has no badge: only the rows with one are asked)
function badgesLit(B, T, server) {
  B.clock.t = T; B.clock.server = server == null ? T : server;
  const hist = histOf(B), key = B.the('_gateRowKey');
  return B.the('data').dep.filter((f) => { const e = hist[key(f)]; return e && e.changedAt && e.previousGate && B.badge(f); })
    .map((f) => f.flight + '@' + f._sortTs).sort().join(',');
}
const sameSet = (a, b) => a.size === b.size && [...a].every((x) => b.has(x));

// ════════════════════════════════════════════════════════════════════════
// 1. THE WORKER REMEMBERS EACH MOVE AS A WATCHING SCREEN DOES
const S1 = '2026-12-26T20:00:00Z', S2 = '2026-12-27T20:00:00Z';
function sequence(code, slot, copies) {
  const S = oldScreen();
  let prev = null, prevT = null;
  const outs = [];
  copies.forEach((copy, k) => {
    const T = T0 + k * 10 * MIN;
    const rows = copy.map(([n, s, g, st]) => adb(n, s, g, st));
    const payload = slot === 'win' ? rows : { departures: rows };
    const out = W.gateMovePayload(slot, 'dep', payload, prev, W.gateMoveAt(prevT, T, 180), code);
    S.clock.t = T + 30000;
    const seen = {};
    for (const [n, s, g, st] of copy) seen[n + '|' + Date.parse(s)] = { flight: n, _sortTs: Date.parse(s), gate: g || '—', status: String(st || 'scheduled').toLowerCase() };
    S.track(Object.values(seen));
    const hist = S.hist();
    for (const r of rowsOf(out)) {
      const key = r.number + '|' + Date.parse(r.departure.scheduledTime.utc);
      const rec = hist[key], gt = r._gt, cur = S.gc(r.departure.gate || '—');
      const at = ' copy ' + k + ' ' + key;
      if (gt) {
        assert.equal(gt.v, 1, at); assert.equal(gt.d, 'dep', at);
        assert.equal(gt.t.length, gt.l.length, at + ': a moment for each gate');
        for (let i = 1; i < gt.t.length; i++) assert.ok(gt.t[i] >= gt.t[i - 1], at + ': in order');
        if (gt.l.length) assert.equal(gt.at, gt.t[gt.t.length - 1], at + ': at is the last moment');
        else assert.equal('at' in gt, false, at);
      }
      if (cur) {
        // a gated row: a field exactly where the screen holds a move, and the same move
        if (rec && rec.changedAt > 0) {
          assert.ok(gt, at + ': the screen holds a move, the worker too');
          assert.equal(gt.g, rec.currentGate, at);
          assert.deepEqual(gt.l, rec.left, at);
        } else assert.equal(gt, undefined, at + ': no move, no field');
      } else if (rec) {
        // a blank row: the marker carries the last gate and the gates it left
        assert.ok(gt, at + ': the marker');
        assert.equal(gt.g, rec.currentGate, at);
        assert.deepEqual(gt.l, rec.left || [], at);
      } else assert.equal(gt, undefined, at);
    }
    prev = out; prevT = T;
    outs.push(out);
  });
  return outs;
}
test('the worker remembers each move as a watching screen does, and nowhere else', () => {
  const one = (gates, st) => gates.map((g, i) => [['AC1', S1, g, st ? st[i] : 'Scheduled']]);
  let o = sequence('YHZ', 'win', one(['4', '2', '3']));
  assert.deepEqual(o[2][0]._gt.l, ['4', '2']);
  o = sequence('YHZ', 'win', one(['4', '2', '4']));
  assert.deepEqual(o[2][0]._gt.l, ['2']);
  o = sequence('YHZ', 'win', one(['4', '—', '2']));
  assert.deepEqual(o[1][0]._gt, { v: 1, d: 'dep', g: '4', l: [], t: [] }, 'the blank keeps the last gate');
  assert.deepEqual(o[2][0]._gt.l, ['4'], 'a move 4 to 2 across the blank');
  o = sequence('YHZ', 'win', one(['4', '', '4']));
  assert.equal(o[2][0]._gt, undefined, 'back to the same gate is no move');
  o = sequence('YHZ', 'win', one(['4', '-', ' 4 ', '6']));
  assert.deepEqual(o[3][0]._gt.l, ['4']);
  // the same number on two days at two gates is two departures
  o = sequence('YHZ', 'win', [[['AC1', S1, '4'], ['AC1', S2, '6']], [['AC1', S1, '4'], ['AC1', S2, '6']]]);
  assert.ok(o[1].every((r) => !r._gt));
  // a codeshare pair: each row its own departure
  o = sequence('YHZ', 'win', [[['AC1', S1, '4'], ['UA9', S1, '4']], [['AC1', S1, '5'], ['UA9', S1, '5']]]);
  assert.deepEqual(o[1].map((r) => r._gt.l), [['4'], ['4']]);
  // departed ends the memory; back undeparted is a first sighting
  o = sequence('YHZ', 'win', one(['4', '2', '3'], ['Scheduled', 'Departed', 'Scheduled']));
  assert.ok(o.every((c) => !c[0]._gt));
  o = sequence('YHZ', 'win', one(['4', '2', '3'], ['Scheduled', 'Cancelled', 'Scheduled']));
  assert.ok(o.every((c) => !c[0]._gt));
  // a row missing from one copy: the memory ends, as the screen purges it
  o = sequence('YHZ', 'win', [[['AC1', S1, '4']], [['AC2', S1, '8']], [['AC1', S1, '2'], ['AC2', S1, '8']]]);
  assert.ok(o[2].every((r) => !r._gt));
  // a fifth move keeps the last four gates
  o = sequence('YHZ', 'win', one(['1', '2', '3', '4', '5', '6']));
  assert.deepEqual(o[5][0]._gt.l, ['2', '3', '4', '5']);
  assert.equal(o[5][0]._gt.t.length, 4);
});
test('Orlando: two rows of one departure with one gate are one, two that differ are left out', () => {
  const o = sequence('MCO', 'list', [[['F9548', S1, '26'], ['F9548', S1, '26']], [['F9548', S1, '27'], ['F9548', S1, '27']]]);
  assert.deepEqual(o[1].departures.map((r) => r._gt.l), [['26'], ['26']], 'both legs carry the move');
  const p = [adb('F9548', S1, '26'), adb('F9548', S1, '26')];
  const c = [adb('F9548', S1, '27'), adb('F9548', S1, '28')];
  const out = W.gateMovePayload('list', 'dep', { departures: c }, { departures: p }, T0, 'MCO');
  assert.ok(out.departures.every((r) => !r._gt), 'ambiguous: no field');
  const back = W.gateMovePayload('list', 'dep', { departures: [adb('F9548', S1, '27'), adb('F9548', S1, '27')] }, out, T0 + 10 * MIN, 'MCO');
  assert.ok(back.departures.every((r) => !r._gt), 'after an ambiguous copy, a first sighting');
});
test('the words that end the memory: cancelled-uncertain, airborne, a runway time; a withheld early Departed', async () => {
  for (const w of ['CanceledUncertain', 'Cancelled Uncertain', 'EnRoute', 'Approaching', 'Active', 'Landed', 'Arrived', 'canceled']) {
    let out = W.gateMovePayload('win', 'dep', [adb('AC1', S1, '4')], null, T0, 'YHZ');
    out = W.gateMovePayload('win', 'dep', [adb('AC1', S1, '4', w)], out, T0 + 10 * MIN, 'YHZ');
    out = W.gateMovePayload('win', 'dep', [adb('AC1', S1, '6')], out, T0 + 20 * MIN, 'YHZ');
    assert.equal(out[0]._gt, undefined, w + ', then Scheduled at another gate: a first sighting');
  }
  let out = W.gateMovePayload('win', 'dep', [adb('AC1', S1, '4')], null, T0, 'YHZ');
  const rw = adb('AC1', S1, '4'); rw.departure.runwayTime = { utc: S1, local: S1 };
  out = W.gateMovePayload('win', 'dep', [rw], out, T0 + 10 * MIN, 'YHZ');
  out = W.gateMovePayload('win', 'dep', [adb('AC1', S1, '6')], out, T0 + 20 * MIN, 'YHZ');
  assert.equal(out[0]._gt, undefined, 'a runway time ends it');
  // The page holds back an early Departed (the row says otherwise); the worker
  // forgets at once. The screen that watched keeps the move it saw; a fresh
  // one has nothing to show. Neither shows a move that did not happen.
  await inZone('America/Halifax', async () => {
    const sched = new Date(T0 + 5 * HOUR).toISOString();
    const s = site(), Wb = board('YHZ'), Fb = board('YHZ');
    const copies = [[adb('AC1', sched, '4')], [adb('AC1', sched, '2')], [adb('AC1', sched, '2', 'Departed')], [adb('AC1', sched, '2', 'Boarding')]];
    for (let k = 0; k < copies.length; k++) {
      const T = T0 + k * 10 * MIN;
      const { g } = await guarded(s, T, 'YHZ', 'win', copies[k]);
      if (k === 2) assert.equal(g.payload[0]._gt, undefined, 'the early Departed ends the memory');
      if (k === 3) assert.equal(g.payload[0]._gt, undefined, 'and back to Boarding is a first sighting');
      for (const k2 in Fb.store) delete Fb.store[k2];
      await pass(Wb, 'YHZ', 'win', g.payload, T + 30000);
      await pass(Fb, 'YHZ', 'win', g.payload, T + 30000);
    }
    const w = Object.values(histOf(Wb)), f = Object.values(histOf(Fb));
    assert.equal(w.length, 1); assert.equal(f.length, 1);
    if (w[0].changedAt > 0) assert.deepEqual([w[0].currentGate, w[0].left], ['2', ['4']], 'the move the screen saw stays true');
    assert.equal(f[0].changedAt, 0, 'a fresh screen: a first sighting');
  });
});

// ════════════════════════════════════════════════════════════════════════
// 2. EVERY SCREEN AGREES
// The committed captures, through the real feedGuard: departures in the hours
// of the board are moved, blanked and moved back by a fixed rule over eight
// copies. W watches every copy, F is fresh at each, R loses its history at
// two of them, O is the page of v24295 (no field, its own rule) watching.
const PLAN = [
  (a) => [a, a + 'B', a + 'B', '', a + 'C', a + 'C', a, a],
  (a) => [a, a, a + 'D', a + 'D', a + 'D', '—', a + 'D', a + 'E'],
  (a) => [a, a + 'F', a, a + 'F', a, a + 'F', a, a + 'F'],
  (a) => [a, a, a, a, a, a, a, a]
];
const FIXTURES = () => {
  const yul = fx('yul-operator-sample.json').list;
  // Orlando: the departures of the hours the run covers (the whole day is slow to map eight times over)
  const MCO_T = Date.parse('2026-09-06T02:11:21-04:00');
  const mco = W.mcoParseFeed(read('tests/fixtures/mco-dep-sample.json'), 'dep', MCO_T)
    .filter((r) => Math.abs(Date.parse(r.departure.scheduledTime.utc) - MCO_T - 5 * HOUR) < 7 * HOUR);
  return [
    { code: 'YUL', slot: 'list', rows: yul, T: Date.parse('2026-10-04T12:30:00-04:00'), body: (r) => ({ list: r }), dep: (r) => r.ArrivalOrDeparture === 'D', word: (r) => r.OperationalStatusDescription,
      gate: (r) => r.TerminalGate, set: (r, g) => { r.TerminalGate = g; }, group: (r) => r.ArrivalOrDeparture + r.ScheduledTime + r.AirportIataCode, ts: (r) => Date.parse(r.ScheduledTime + '-04:00') },
    // a capture of the evening: most rows already say Departed, the page holds
    // that back before their time, and the worker forgets them at once (a
    // screen that watched keeps its own moves: test 1); the rows moved here are
    // the ones still to leave
    { code: 'JFK', slot: 'list', rows: fx('jfk-dep-sample.json').data.getDepartingFlights.data, T: Date.parse('2026-09-05T19:00:00-04:00'), body: (r) => ({ list: r }), word: (r) => r.status,
      gate: (r) => r.gate, set: (r, g) => { r.gate = g; }, group: (r) => r.dateScheduled + r.timeScheduled + r.destinationAirportCode + r.gate,
      ts: (r) => { const m = /(\d+):(\d+) (AM|PM)/.exec(r.timeScheduled); return Date.parse(r.dateScheduled + 'T00:00:00-04:00') + ((+m[1] % 12) + (m[3] === 'PM' ? 12 : 0)) * HOUR + (+m[2]) * MIN; } },
    { code: 'MCO', slot: 'list', rows: mco, T: MCO_T, body: (r) => ({ departures: r }), word: (r) => r.status,
      gate: (r) => r.departure.gate, set: (r, g) => { r.departure.gate = g; }, group: (r) => r.number + r.departure.scheduledTime.utc, ts: (r) => Date.parse(r.departure.scheduledTime.utc) },
    { code: 'YHZ', slot: 'win', rows: fx('yhz-departures-2026-11-07T1745Z.json').departures, T: Date.parse('2026-11-07T17:45:00Z'), body: (r) => r, word: (r) => r.status,
      gate: (r) => r.departure.gate, set: (r, g) => { r.departure.gate = g; }, group: (r) => r.number + r.departure.scheduledTime.utc, ts: (r) => Date.parse(r.departure.scheduledTime.utc.replace(' ', 'T').replace('+00:00', 'Z')) }
  ];
};
async function agree(F, tz) {
  const t0 = Date.now();
  const s = site();
  const Wb = board(F.code), Fb = board(F.code), Rb = board(F.code), Ob = board(F.code, { old: true });
  // the departures to move: a gate, and inside the hours of every board for the whole run
  const groups = [];
  for (const r of F.rows) {
    const g = F.gate(r), t = F.ts(r);
    if (!g || g === '—' || !(t > F.T + HOUR && t < F.T + 10 * HOUR) || (F.dep && !F.dep(r))) continue;
    if (/depart|arriv|land|cancel|route|active|approach|airborne/i.test(String(F.word(r) || ''))) continue;
    const k = F.group(r);
    if (!groups.includes(k)) groups.push(k);
  }
  // at most 24 of them, spread over the hours (Orlando has hundreds)
  const step = Math.ceil(groups.length / 24);
  for (let i = groups.length - 1; i >= 0; i--) if (i % step) groups.splice(i, 1);
  assert.ok(groups.length >= 2, F.code + ': departures to move (' + groups.length + ')');
  const seen = { moves: 0, refused: 0, honoured: 0, checks: 0, lit: 0 };
  for (let k = 0; k < 8; k++) {
    const T = F.T + k * 10 * MIN;
    const rows = clone(F.rows);
    rows.forEach((r, i) => {
      const gi = groups.indexOf(F.group(F.rows[i]));
      if (gi >= 0) F.set(r, PLAN[gi % PLAN.length](F.gate(F.rows[i]))[k]);
    });
    const { g } = await inZone('UTC', () => guarded(s, T, F.code, F.slot, F.body(rows)));
    assert.equal(g.state, 'ok');
    const at = T + 30000;
    if (k === 3 || k === 6) for (const x in Rb.store) delete Rb.store[x];
    for (const x in Fb.store) delete Fb.store[x];
    for (const B of [Wb, Fb, Rb, Ob]) await pass(B, F.code, F.slot, g.payload, at);
    for (const f of Wb.the('data').dep) {
      const cur = Wb.the('_gcGate')(f.gate);
      if (!f._gtSrc || !f._gtSrc.l || !f._gtSrc.l.length || !cur) continue;
      if (Wb.the('fidsServedGateMove')(f, cur)) seen.honoured++; else seen.refused++;
    }
    const w = movedAway(Wb, at), fr = movedAway(Fb, at), r = movedAway(Rb, at), o = movedAway(Ob, at);
    const where = F.code + ' in ' + tz + ', copy ' + k;
    assert.ok(sameSet(w, fr), where + ': fresh ' + [...fr].join(' ') + ' / watching ' + [...w].join(' '));
    assert.ok(sameSet(w, r), where + ': restarted');
    assert.ok(sameSet(w, o), where + ': the moves the v24295 page shows ' + [...o].join(' ') + ' / ' + [...w].join(' '));
    seen.moves += w.size;
    for (let m = 0; m <= 10; m += 2) {
      const t = at + m * MIN;
      const b = badgesLit(Wb, t);
      assert.equal(badgesLit(Fb, t), b, where + ' +' + m + ' min: the badge, fresh');
      assert.equal(badgesLit(Rb, t), b, where + ' +' + m + ' min: the badge, restarted');
      seen.checks++;
      if (b) seen.lit++;
    }
  }
  assert.ok(seen.moves > 0, F.code + ': the gate screens show moves');
  assert.equal(seen.refused, 0, F.code + ': no field refused on a gated row');
  assert.ok(seen.honoured > 0, F.code + ': fields honoured');
  assert.ok(seen.lit > 0, F.code + ': badges lit');
  if (process.env.GATE_MOVE_REPORT) console.log(F.code, tz, JSON.stringify(seen), Date.now() - t0, 'ms');
  return seen;
}
test('every screen agrees: watching, fresh and restarted show the same moves and badges, and the moves the v24295 page shows', async () => {
  for (const tz of ['America/Toronto', 'Pacific/Auckland']) {
    await inZone(tz, async () => {
      for (const F of FIXTURES()) await agree(F, tz);
    });
  }
});

// ════════════════════════════════════════════════════════════════════════
// 3. A FIELD THAT DOES NOT FIT CHANGES NOTHING
const SCHED = new Date(T0 + 5 * HOUR).toISOString();
async function twoPasses(gt, opts) {
  opts = opts || {};
  const B = board('YHZ', opts);
  await pass(B, 'YHZ', 'win', [adb('AC1', SCHED, opts.first || '4')], T0);
  const r = adb('AC1', SCHED, opts.second == null ? '6' : opts.second);
  if (gt !== undefined) r._gt = gt;
  await pass(B, 'YHZ', 'win', [r], T0 + 10 * MIN, null, opts.fix);
  return histOf(B);
}
test('a field that does not fit is refused, and the records are those of the same rows with none', async () => {
  await inZone('America/Halifax', async () => {
    const base = await twoPasses(undefined);
    assert.equal(base['AC1|' + Date.parse(SCHED)].previousGate, '4', 'the rule of the screen: a move 4 to 6');
    const ok = { v: 1, d: 'dep', g: '6', l: ['4'], t: [T0 + 5 * MIN], at: T0 + 5 * MIN };
    const bad = {
      'v 2': { ...ok, v: 2 }, 'v 0': { ...ok, v: 0 }, 'd arr': { ...ok, d: 'arr' }, 'g another gate': { ...ok, g: '7' },
      'l empty': { ...ok, l: [], t: [] }, 'l five': { ...ok, l: ['1', '2', '3', '4', '5'], t: [1, 2, 3, 4, ok.at] },
      'l with g': { ...ok, l: ['6'] }, 'l twice': { ...ok, l: ['4', '4'], t: [ok.at, ok.at] }, 'l a number': { ...ok, l: [4] },
      'l padded': { ...ok, l: [' 4 '] }, 'l a dash': { ...ok, l: ['—'] }, 'at NaN': { ...ok, at: NaN }, 'at 0': { ...ok, at: 0, t: [0] },
      'at a string': { ...ok, at: String(ok.at) }, 'at missing': { v: 1, d: 'dep', g: '6', l: ['4'], t: ok.t }, 't missing': { v: 1, d: 'dep', g: '6', l: ['4'], at: ok.at },
      't out of order': { ...ok, l: ['3', '4'], t: [ok.at, ok.at - 1] }, 'an array': [ok], 'a string': JSON.stringify(ok), 'null': null
    };
    for (const [why, gt] of Object.entries(bad)) assert.deepEqual(await twoPasses(gt), base, why);
    // the marker on a blank row: the record keeps its gate, as with no field
    const blank = await twoPasses({ v: 1, d: 'dep', g: '4', l: [], t: [] }, { second: '' });
    assert.deepEqual(blank, await twoPasses(undefined, { second: '' }), 'the marker');
    // a staff correction the worker never saw: the gate of the row is 7, the field says 6
    const fix = (dep, B) => { for (const f of dep) B.the('fidsOpsApplyFix')(f, { flight: 'AC1', day: SCHED.slice(0, 10), sched: Date.parse(SCHED), savedAt: T0, gate: '7' }); };
    const corr = await twoPasses(ok, { fix });
    assert.deepEqual(corr, await twoPasses(undefined, { fix }), 'the correction');
    assert.equal(corr['AC1|' + Date.parse(SCHED)].currentGate, '7');
  });
});
test('a throw inside the served path leaves the row to the rule of the screen', async () => {
  await inZone('America/Halifax', async () => {
    const base = await twoPasses(undefined);
    const ok = { v: 1, d: 'dep', g: '6', l: ['4'], t: [T0 + 5 * MIN], at: T0 + 5 * MIN };
    for (const name of ['fidsServedGateMove', '_gateServedRecord', '_gateServedSkew']) {
      const B = board('YHZ');
      vm.runInContext(name + ' = function () { throw new Error("in the test"); };', B.ctx);
      await pass(B, 'YHZ', 'win', [adb('AC1', SCHED, '4')], T0);
      await pass(B, 'YHZ', 'win', [Object.assign(adb('AC1', SCHED, '6'), { _gt: ok })], T0 + 10 * MIN);
      assert.deepEqual(histOf(B), base, name + ' throws');
    }
  });
});

// ════════════════════════════════════════════════════════════════════════
// 4. A MOVE A SCREEN CAUGHT IS NEVER ERASED, AND NEVER REWOUND
test('a move the screen caught stays, the same field twice writes nothing, and a staff correction is not rewound', async () => {
  await inZone('America/Halifax', async () => {
    const K = 'AC1|' + Date.parse(SCHED);
    const B = board('YHZ');
    // the screen saw 4, then 2, then 3 by itself
    for (const [i, g] of ['4', '2', '3'].entries()) await pass(B, 'YHZ', 'win', [adb('AC1', SCHED, g)], T0 + i * 10 * MIN);
    assert.deepEqual(histOf(B)[K].left, ['4', '2']);
    // the worker knew only the last move: 4 is kept
    const gt = { v: 1, d: 'dep', g: '3', l: ['2'], t: [T0 + 15 * MIN], at: T0 + 15 * MIN };
    await pass(B, 'YHZ', 'win', [Object.assign(adb('AC1', SCHED, '3'), { _gt: gt })], T0 + 30 * MIN);
    assert.deepEqual(histOf(B)[K].left.slice().sort(), ['2', '4']);
    const before = JSON.stringify(histOf(B)), n = B.writes();
    await pass(B, 'YHZ', 'win', [Object.assign(adb('AC1', SCHED, '3'), { _gt: gt })], T0 + 31 * MIN);
    await pass(B, 'YHZ', 'win', [adb('AC1', SCHED, '3')], T0 + 32 * MIN);
    assert.equal(B.writes(), n, 'the same field again, or none: nothing written');
    assert.equal(JSON.stringify(histOf(B)), before);

    // CASE A: a staff correction to 7, then the feed catches up with it
    const C = board('YHZ');
    const fix7 = (dep, X) => { for (const f of dep) X.the('fidsOpsApplyFix')(f, { flight: 'AC1', day: SCHED.slice(0, 10), sched: Date.parse(SCHED), savedAt: T0, gate: '7' }); };
    await pass(C, 'YHZ', 'win', [adb('AC1', SCHED, '4')], T0);
    await pass(C, 'YHZ', 'win', [adb('AC1', SCHED, '4')], T0 + 10 * MIN, null, fix7);
    const corrected = histOf(C)[K];
    assert.deepEqual([corrected.currentGate, corrected.previousGate, corrected.changedAt], ['7', '4', T0 + 10 * MIN], 'the correction is a move at once');
    const red = JSON.stringify(C.the('getInboundGateRedirect')('4'));
    const caught = { v: 1, d: 'dep', g: '7', l: ['4'], t: [T0 + 25 * MIN], at: T0 + 25 * MIN };
    await pass(C, 'YHZ', 'win', [Object.assign(adb('AC1', SCHED, '7'), { _gt: caught })], T0 + 30 * MIN, null, fix7);
    assert.deepEqual(histOf(C)[K], corrected, 'the feed catching up lights nothing again');
    assert.equal(JSON.stringify(C.the('getInboundGateRedirect')('4')), red, 'and the notice keeps its key');
    assert.equal(C.badge(C.the('data').dep[0]), false, 'the badge of the correction is over (20 minutes)');

    // CASE B: the feed moved 4 to 6, staff said 7, the correction ends: the rule of the screen
    const D = board('YHZ');
    const moved = { v: 1, d: 'dep', g: '6', l: ['4'], t: [T0 + 5 * MIN], at: T0 + 5 * MIN };
    await pass(D, 'YHZ', 'win', [adb('AC1', SCHED, '4')], T0);
    await pass(D, 'YHZ', 'win', [Object.assign(adb('AC1', SCHED, '6'), { _gt: moved })], T0 + 10 * MIN, null, fix7);
    assert.equal(histOf(D)[K].currentGate, '7');
    await pass(D, 'YHZ', 'win', [Object.assign(adb('AC1', SCHED, '6'), { _gt: moved })], T0 + 20 * MIN);
    const back = histOf(D)[K];
    assert.deepEqual([back.currentGate, back.previousGate, back.changedAt, 'srvAt' in back], ['6', '7', T0 + 20 * MIN, false], 'a change newer than the field: the local rule');
    assert.deepEqual(back.left.slice().sort(), ['4', '7']);
  });
});

// ════════════════════════════════════════════════════════════════════════
// 5. THE SAME COPY AT TWO MOMENTS, AND FROM TWO WRITERS
test('the same copy at two moments is the same text; two writers that read the same copy write the same text and hash', async () => {
  const prev = W.gateMovePayload('win', 'dep', [adb('AC1', S1, '4')], null, T0, 'YHZ');
  const cur = [adb('AC1', S1, '6')];
  const at1 = W.gateMoveAt(T0, T0 + 190 * 1000, 180), at2 = W.gateMoveAt(T0, T0 + 300 * 1000, 180);
  assert.equal(at1, at2, 'one interval after the copy before');
  assert.equal(JSON.stringify(W.gateMovePayload('win', 'dep', clone(cur), prev, at1, 'YHZ')), JSON.stringify(W.gateMovePayload('win', 'dep', clone(cur), prev, at2, 'YHZ')));
  // a copy ninety minutes old: the move is dated within one interval of now
  const now = T0 + 90 * MIN, late = W.gateMoveAt(T0, now, 180);
  assert.ok(late <= now && now - late < 180 * 1000, 'within one interval of now');
  assert.equal(W.gateMoveAt(null, now, 180), now, 'no copy before: now');
  assert.equal(W.gateMoveAt(T0, now, 0), now, 'no interval: now');
  assert.equal(W.gateMoveAt(now + MIN, now, 180), now, 'a copy from the future: now');
  // the same list again, later: the field is carried as it was
  const a = W.gateMovePayload('win', 'dep', clone(cur), prev, at1, 'YHZ');
  const b = W.gateMovePayload('win', 'dep', clone(cur), a, T0 + 31 * MIN, 'YHZ');
  assert.equal(JSON.stringify(b), JSON.stringify(a));
  // through feedGuard: two isolates, one read a copy a minute stale
  await inZone('UTC', async () => {
    const s = site();
    await guarded(s, T0, 'YHZ', 'win', [adb('AC1', S1, '4')]);
    const old = s.kvs.get('fg:v1:YHZ:win:dep');
    const A = await guarded(s, T0 + 190 * 1000, 'YHZ', 'win', cur);
    s.kvs.set('fg:v1:YHZ:win:dep', old);
    const B = await guarded(s, T0 + 300 * 1000, 'YHZ', 'win', cur);
    assert.ok(A.doc.p[0]._gt && A.doc.p[0]._gt.l[0] === '4');
    assert.equal(A.doc.h, B.doc.h, 'the same hash');
    assert.equal(JSON.stringify(A.doc.p), JSON.stringify(B.doc.p));
    // and the same list a copy later keeps that text
    const C = await guarded(s, T0 + 31 * MIN, 'YHZ', 'win', cur);
    assert.equal(C.doc.h, B.doc.h);
  });
});

// ════════════════════════════════════════════════════════════════════════
// 6. THE BADGE READS THE CLOCK OF THE WORKER
test('the NEW GATE badge: fifteen minutes on the clock of the worker, a device far behind it counts from when it held the move', async () => {
  await inZone('America/Halifax', async () => {
    const at = T0 + 5 * MIN;
    const gt = { v: 1, d: 'dep', g: '6', l: ['4'], t: [at], at };
    const run = async (B, devOff, label) => {
      const lit = [];
      await pass(B, 'YHZ', 'win', [Object.assign(adb('AC1', SCHED, '6'), { _gt: gt })], at + MIN + devOff, at + MIN);
      for (let m = 1; m <= 20; m++) {
        const server = at + m * MIN;
        B.clock.t = server + devOff; B.clock.server = server;
        if (B.badge(B.the('data').dep[0])) lit.push(m);
      }
      return lit;
    };
    const span = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
    // the brain sets the clock: the device three hours behind or ahead changes nothing
    assert.deepEqual(await run(board('YHZ'), -3 * HOUR, 'behind'), span(1, 14), 'device 3 h behind, brain');
    assert.deepEqual(await run(board('YHZ'), 3 * HOUR, 'ahead'), span(1, 14), 'device 3 h ahead, brain');
    // no brain (a second board): three hours behind, from when the screen held it
    const NB = board('YHZ', { noBrain: true });
    assert.deepEqual(await run(NB, -3 * HOUR, 'behind'), span(1, 15), 'device 3 h behind, no brain: fifteen minutes from when it held it');
    assert.equal(NB.ctx.ocBrain, undefined);
    // no brain, three hours ahead: off (the move reads three hours old)
    assert.deepEqual(await run(board('YHZ', { noBrain: true }), 3 * HOUR, 'ahead'), [], 'device 3 h ahead, no brain: off');
    // the brain answers later: from then on the clock of the worker
    const L = board('YHZ', { noBrain: true });
    await pass(L, 'YHZ', 'win', [Object.assign(adb('AC1', SCHED, '6'), { _gt: gt })], at + MIN - 3 * HOUR, at + MIN);
    L.ctx.ocBrain = { serverNow: () => L.clock.server };
    const lit = [];
    for (let m = 1; m <= 20; m++) { L.clock.server = at + m * MIN; L.clock.t = L.clock.server - 3 * HOUR; if (L.badge(L.the('data').dep[0])) lit.push(m); }
    assert.deepEqual(lit, span(1, 14), 'the brain answering later');
    // a move the screen saw itself: the device clock, as before
    const O = board('YHZ');
    await pass(O, 'YHZ', 'win', [adb('AC1', SCHED, '4')], T0);
    await pass(O, 'YHZ', 'win', [adb('AC1', SCHED, '6')], T0 + 10 * MIN);
    const own = [];
    for (let m = 0; m <= 20; m++) { O.clock.t = T0 + 10 * MIN + m * MIN; O.clock.server = O.clock.t + 3 * HOUR; if (O.badge(O.the('data').dep[0])) own.push(m); }
    assert.deepEqual(own, span(0, 14));
  });
});

// ════════════════════════════════════════════════════════════════════════
// 7. THE HOURS OF THE BOARD
test('a gate left before the row came into the hours of the board is left out', async () => {
  await inZone('America/Halifax', async () => {
    const sched = T0 + 20 * HOUR, S = new Date(sched).toISOString(), K = 'AC1|' + sched;
    const B = board('YHZ');
    const f = { flight: 'AC1', _sortTs: sched, gate: '6' };
    const src = (gt) => { const r = Object.assign({}, f); B.the('fidsGateMoveSource')(r, { _gt: gt }, 'dep'); return r; };
    vm.runInContext('LOOKAHEAD_HRS = 12;', B.ctx);
    const far = sched - 20 * HOUR, near = sched - 5 * HOUR;
    assert.equal(B.the('fidsServedGateMove')(src({ v: 1, d: 'dep', g: '6', l: ['4'], t: [far], at: far }), '6'), null, 'twenty hours before, on a twelve-hour board');
    assert.deepEqual(clone(B.the('fidsServedGateMove')(src({ v: 1, d: 'dep', g: '6', l: ['4'], t: [near], at: near }), '6')), { g: '6', l: ['4'], at: near });
    assert.deepEqual(clone(B.the('fidsServedGateMove')(src({ v: 1, d: 'dep', g: '6', l: ['3', '4'], t: [far, near], at: near }), '6')), { g: '6', l: ['4'], at: near }, 'only the gates left inside the hours');
    vm.runInContext('LOOKAHEAD_HRS = 24;', B.ctx);
    assert.deepEqual(clone(B.the('fidsServedGateMove')(src({ v: 1, d: 'dep', g: '6', l: ['3', '4'], t: [far, near], at: near }), '6')).l, ['3', '4'], 'a 24-hour board saw both');
    assert.equal(src({ v: 1 }).propertyIsEnumerable('_gtSrc'), false, 'out of sight');
    assert.equal(JSON.stringify(src({ v: 1 })).includes('_gtSrc'), false);
    // the whole path: a board of twelve hours never shows the far move
    vm.runInContext('LOOKAHEAD_HRS = 12;', B.ctx);
    const row = Object.assign(adb('AC1', S, '6'), { _gt: { v: 1, d: 'dep', g: '6', l: ['4'], t: [far + 60000], at: far + 60000 } });
    B.clock.t = near; B.clock.server = near;
    B.the('data').dep = B.the('mapADB')({ departures: [row] }, 'dep');
    B.the('trackGateChanges')(B.the('data').dep);
    assert.equal(histOf(B)[K].changedAt, 0, 'a first sighting, as on a screen that watched');
  });
});

// ════════════════════════════════════════════════════════════════════════
// 8. THE STREAM TOUR: TWO AIRPORTS IN ONE BROWSER
test('the tour keeps the moves of the other airport, and its gate screens do not offer them', async () => {
  await inZone('America/Halifax', async () => {
    const store = {};
    const A = board('YHZ', { store }), B = board('YQB', { store });
    const SA = new Date(T0 + 3 * HOUR).toISOString();
    await pass(A, 'YHZ', 'win', [adb('AC1', SA, '4'), adb('AC2', SA, '9')], T0);
    await pass(A, 'YHZ', 'win', [adb('AC1', SA, '6'), adb('AC2', SA, '9')], T0 + 10 * MIN);
    const kA = 'AC1|' + Date.parse(SA);
    assert.equal(histOf(A)[kA].ap, 'YHZ');
    await pass(B, 'YHZ', 'win', [adb('WS5', SA, '4')], T0 + 11 * MIN);
    const h = histOf(B);
    assert.ok(h[kA], 'the move of the other airport is kept');
    assert.equal(h['AC2|' + Date.parse(SA)], undefined, 'its first sightings are not');
    assert.equal(B.the('getInboundGateRedirect')('4'), null, 'gate 4 here is not gate 4 there');
    assert.equal(clone(A.the('getInboundGateRedirect')('4')).toGate, '6', 'and there it is');
    // thirty hours past its time: purged
    B.clock.t = Date.parse(SA) + 31 * HOUR;
    B.the('trackGateChanges')([{ flight: 'WS5', _sortTs: Date.parse(SA), gate: '4', status: 'scheduled' }]);
    assert.equal(histOf(B)[kA], undefined);
    // a record of no airport (from before v24296) is purged as before
    const raw = histOf(B); raw['AC7|' + T0] = { flight: 'AC7', currentGate: '3', previousGate: '2', left: ['2'], changedAt: T0 };
    store[HKEY] = JSON.stringify(raw);
    B.the('trackGateChanges')([{ flight: 'WS5', _sortTs: Date.parse(SA), gate: '4', status: 'scheduled' }]);
    assert.equal(histOf(B)['AC7|' + T0], undefined);
    assert.equal(B.the('_gateRecordKept')('X|' + T0, { changedAt: 1, ap: 'YHZ' }, 'YQB', T0 + HOUR), true);
    assert.equal(B.the('_gateRecordKept')('X|' + T0, { changedAt: 1, ap: 'YQB' }, 'YQB', T0 + HOUR), false);
    assert.equal(B.the('_gateRecordKept')('X|' + T0, { changedAt: 1, ap: 'YHZ' }, '', T0 + HOUR), false);
    assert.equal(B.the('_gateRecordKept')('X|' + T0, { changedAt: 0, ap: 'YHZ' }, 'YQB', T0 + HOUR), false);
  });
});

// ════════════════════════════════════════════════════════════════════════
// 9. PATHS LEFT ALONE
test('paths left alone come back as the same object, and the status stamp is as it was', () => {
  const prev = [adb('AC1', S1, '4')], cur = [adb('AC1', S1, '6')];
  const same = (args, why) => assert.equal(W.gateMovePayload(...args), args[2], why);
  same(['cyqm', 'dep', 'text', 'text', T0, 'YQM'], 'Moncton');
  same(['win', 'arr', cur, prev, T0, 'YHZ'], 'arrivals');
  same(['win', 'dep', cur, prev, T0, 'YQM'], 'a fast path');
  same(['win', 'dep', cur, prev, T0, 'MIA'], 'Miami');
  same(['win', 'dep', cur, prev, T0, 'TPA'], 'Tampa');
  same(['win', 'dep', cur, prev, NaN, 'YHZ'], 'no moment');
  same(['win', 'dep', null, prev, T0, 'YHZ'], 'null');
  same(['list', 'dep', { list: cur }, { list: prev }, T0, ''], 'a list with no airport');
  same(['list', 'dep', { list: cur }, { list: prev }, T0, 'MIA'], 'a list of an airport not in GATE_MOVE_OWN');
  same(['list', 'dep', { departures: cur }, { departures: prev }, T0, 'YHZ'], 'departures not of Orlando');
  same(['list', 'dep', { departures: cur, list: [] }, { departures: prev }, T0, 'MCO'], 'a list key');
  const boom = { get list() { throw new Error('in the test'); } };
  same(['list', 'dep', boom, null, T0, 'YUL'], 'a getter that throws');
  same(['win', 'dep', cur, null, T0, 'YHZ'], 'no copy before');
  same(['win', 'dep', prev, prev, T0, 'YHZ'], 'nothing moved');
  assert.notEqual(W.gateMovePayload('win', 'dep', cur, prev, T0, 'SYD'), cur, 'a registry list of any airport');
  assert.notEqual(W.gateMovePayload('list', 'dep', { departures: cur }, { departures: prev }, T0, 'MCO').departures, cur, 'Orlando');
  // the status stamp, byte for byte, with and without the pass
  const stamped = W.statusStampPayload('win', 'dep', clone(cur), T0, 'YHZ');
  const prevStamped = W.statusStampPayload('win', 'dep', clone(prev), T0, 'YHZ');
  const moved = W.gateMovePayload('win', 'dep', stamped, prevStamped, T0, 'YHZ');
  assert.ok(moved[0]._gt);
  assert.equal(JSON.stringify(moved[0]._st), JSON.stringify(stamped[0]._st));
  assert.equal(JSON.stringify(stripGt(moved)), JSON.stringify(stamped));
  // an own list: the views of the page pick the rows
  const yul = fx('yul-operator-sample.json').list;
  const yul2 = clone(yul); const dep = yul2.find((r) => r.PublicDisplayFlightNumber === 'AC2040'); dep.TerminalGate = 'A48';
  const out = W.gateMovePayload('list', 'dep', { list: yul2 }, { list: clone(yul) }, T0, 'YUL');
  const got = out.list.filter((r) => r._gt);
  assert.deepEqual(got.map((r) => [r.PublicDisplayFlightNumber, r._gt.g, r._gt.l]), [['AC2040', 'A48', ['A47']]]);
  assert.ok(out.list.filter((r) => r.ArrivalOrDeparture === 'A').every((r) => !r._gt), 'no arrival');
});

// ════════════════════════════════════════════════════════════════════════
// 10. COPIES AND PINS
test('copies and pins: the gate of a row, the adapters, the calls', async () => {
  const B = board('YHZ');
  for (const g of [null, undefined, 0, '4', ' 4 ', '—', '-', '', 'B12', '  ', ' — ', 'A 5']) {
    assert.equal(W.gateMoveGate(g), B.the('_gcGate')(g), JSON.stringify(g));
  }
  // the five adapters pass an object field on as it is, page and worker alike
  const yul = fx('yul-operator-sample.json').list[0];
  const PJ = fx('jfk-dep-sample.json').data.getDepartingFlights.data[0];
  const samples = [
    ['yyzToAdbFlight', fx('yyz-arr-2026-11-02-1918.json').list[0], []],
    ['yulToAdbFlight', yul, [{}]],
    ['yhuToAdbFlight', fx('fararr-2026-10-04/yhu-arr.json').list[0], []],
    ['ytzToAdbFlight', fx('fararr-2026-10-04/ytz-arr.json').list[0], []],
    ['panynjToAdbFlight', PJ, ['Departure', 'JFK']]
  ];
  for (const [name, row, args] of samples) {
    assert.ok(fnSrc(ROUTER, name).includes(GT_LINE), name + ' passes _gt on (page)');
    assert.ok(fnSrc(WORKER, name).includes(GT_LINE), name + ' passes _gt on (worker)');
    const fn = B.the(name);
    const gt = { v: 1, d: 'dep', g: '6', l: ['4'], t: [1], at: 1 };
    assert.equal(fn(Object.assign(clone(row), { _gt: gt }), ...args)._gt, gt, name + ': the same object');
    for (const bad of [[1], 'x', null, 7]) assert.equal(Object.prototype.hasOwnProperty.call(fn(Object.assign(clone(row), { _gt: bad }), ...args), '_gt'), false, name + ' ' + JSON.stringify(bad));
  }
  for (const name of ['miaToAdbFlight', 'yqmToAdbFlight']) {
    if (ROUTER.includes('\nfunction ' + name + '(')) assert.equal(fnSrc(ROUTER, name).includes('_gt'), false, name + ': not in this part');
  }
  // the calls
  assert.match(WORKER, /payload = statusStampPayload\(slot, dir, payload, now, code\);\n\s*\/\/[^\n]*\n\s*payload = gateMovePayload\(slot, dir, payload, doc \? doc\.p : null, gateMoveAt\(doc \? doc\.at : null, now, shareS\), code\);/);
  assert.equal((WORKER.match(/payload = gateMovePayload\(/g) || []).length, 1, 'one call');
  const map = fnSrc(CORE, 'mapADB');
  assert.ok(map.indexOf("fidsGateMoveSource(_row, f, mode)") > map.indexOf('fidsStampSource(_row, f, mode, st)'), 'mapADB keeps the field after the stamp');
  const track = fnSrc(CORE, 'trackGateChanges');
  const ask = track.indexOf('fidsServedGateMove(f, curGate)'), first = track.indexOf('// No history: first time');
  assert.ok(ask > 0 && first > ask, 'trackGateChanges asks the worker before its own first sighting');
  assert.ok(track.indexOf("if (st === 'departed' || st === 'cancelled' || st === 'canceled')") < ask, 'after departed and cancelled end the record');
  // the Studio reads no field, but for the gate screens made from pieces
  // (v24308): one line of studio-data.js keeps it on a departure, on the terms
  // of fidsGateMoveSource, and the copies of the boards' own rules in
  // studio-flight.js read it (tests/studio-live-pieces holds them equal)
  const kept = read('fids-current/js/studio-data.js').split('\n').filter((line) => /\b_gt(Src)?\b/.test(line));
  assert.deepEqual(kept.map((line) => line.trim()), ["_gtSrc: !arrival && flight._gt && typeof flight._gt === 'object' && !Array.isArray(flight._gt) ? flight._gt : null };"]);
  for (const f of ['studio-player.js', 'studio-board.js', 'studio-render.js', 'studio.js'].map((x) => 'fids-current/js/' + x)) {
    assert.equal(/\b_gt(Src)?\b/.test(read(f)), false, f);
  }
  // v24297 - the phone reads it on the page of a gate (decision of
  // 2026-12-26): the card keeps it as mapADB keeps it (adbToCard, as
  // fidsGateMoveSource), and the page reads it only with the token copy of
  // the check of the boards (servedGateMove, tests/phone-same-as-boards),
  // nowhere else (comments aside)
  const scripts = htmlScripts(APP).map((x) => tokenize(x.code, { file: 'app.html', lineBase: x.lineBase }).toks);
  const isGt = (x) => x.t === 'id' && /^_gt(Src)?$/.test(x.v);
  const main = scripts.find((toks) => toks.some((x, i) => x.v === 'function' && toks[i + 1] && toks[i + 1].v === 'adbToCard'));
  assert.ok(main, 'the main script of app.html');
  for (const toks of scripts) if (toks !== main) assert.equal(toks.some(isGt), false, 'no other script reads the field');
  const appCode = main;
  const appGt = appCode.map((x, i) => (isGt(x) ? i : -1)).filter((i) => i >= 0);
  const inFn = (name) => {
    const at = appCode.findIndex((x, i) => x.t === 'id' && x.v === 'function' && appCode[i + 1] && appCode[i + 1].v === name);
    assert.ok(at >= 0, name + ' in app.html');
    let i = appCode.findIndex((x, j) => j > at && x.t === 'punc' && x.v === '{'), depth = 0;
    const from = i;
    for (; i < appCode.length; i++) {
      if (appCode[i].t !== 'punc') continue;
      if (appCode[i].v === '{' || appCode[i].v === '${') depth++;
      else if (appCode[i].v === '}' || appCode[i].v === '}$') { depth--; if (depth === 0) break; }
    }
    return [from, i];
  };
  const spans = ['adbToCard', 'servedGateMove'].map(inFn);
  assert.ok(appGt.length >= 2, 'the phone reads the field');
  for (const i of appGt) assert.ok(spans.some(([a, b]) => i > a && i < b), 'the field is read in adbToCard and servedGateMove only (token ' + i + ')');
  assert.ok(APP.includes("_gt:(dir==='dep'&&f._gt&&typeof f._gt==='object'&&!Array.isArray(f._gt))?f._gt:null"), 'adbToCard keeps the field of a departure only');
  // the version of the rules, one on each side, and the phone's copy
  assert.match(WORKER, /\nconst GATE_MOVE_V = 1;\n/);
  assert.match(CORE, /\nvar _GATE_MOVE_V = 1;\n/);
  assert.match(APP, /\nconst GATE_MOVE_V = 1;\n/);
});

// ════════════════════════════════════════════════════════════════════════
// 11. NO NEW INTL, NO APOSTROPHE IN A NEW COMMENT
test('no new Intl line, and no apostrophe in a new comment of fids-core.js', () => {
  assert.equal(/\bIntl\b/.test(WORKER_BLOCK), false, 'the worker block');
  const region = (from, to) => {
    const a = CORE.indexOf(from), b = CORE.indexOf(to, a);
    assert.ok(a > 0 && b > a, from);
    return CORE.slice(a, b);
  };
  const pieces = [
    region('// v24296 - the clock of the worker against the clock of this device', '// Call this on every FIDS data refresh'),
    region('// v24296 - A GATE CHANGE THE WORKER SAW', 'function fidsRestatusRows(')
  ];
  for (const name of ['trackGateChanges', 'getInboundGateRedirect', 'mapADB']) {
    const text = fnSrc(CORE, name);
    pieces.push(tokenize(text, { file: name + '.js' }).comments.filter((c) => /v24296/.test(c.v)).map((c) => '//' + c.v).join('\n'));
  }
  const badge = region('      // v24296 - a move the worker saw (srvAt)', '    } catch (e) {}');
  pieces.push(badge.split('\n').filter((l) => /^\s*\/\//.test(l)).join('\n'));
  assert.equal(/\bIntl\b/.test(badge), false, 'the badge');
  pieces.push(region('// GATE CHANGE TRACKING', 'var _GATE_MOVE_V = 1;').split('\n').filter((l) => /v24296|staff|dash is no gate/.test(l)).join('\n'));
  let n = 0;
  for (const text of pieces) {
    assert.equal(/\bIntl\b/.test(text), false, text.slice(0, 80));
    for (const c of tokenize(text, { file: 'piece.js' }).comments) { n++; assert.equal(String(c.v).includes("'"), false, c.v); }
  }
  assert.ok(n > 20, 'the new comments were read (' + n + ')');
});
