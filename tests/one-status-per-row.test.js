// v24292 — ONE STATUS PER ROW (step 3b, part 2).
//
// The worker works the status of each row out once, with the rules of every
// screen (js/flight-status.js), and stamps it on the row before the list is
// shared (workers/fids-proxy.js statusStampPayload, inside feedGuard): a
// small timeline of codes with no clock in it. The board (fids-core.js
// mapADB, fidsServedStatus), the phone (app.html adbToCard) and the Studio TV
// player (js/studio-data.js) print the stamp, read at the clock of the proxy
// (brain-ask.js serverNow), and read it again on the redraw each already
// does: the board every 30 s, the phone every 15 s, the Studio every 20 s.
// A row with no good stamp is judged by each screen as before. A row the
// staff of the airport corrected is never turned by the stamp.
//
// Here: the worker stamps what it should and nothing else, never throws, and
// stores the same text whatever the time; the clock of the proxy; and each
// screen, the stamp first, its own rules without one, and the redraw.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { statusStampPayload, feedGuard, _feedResetMemory } from '../workers/fids-proxy.js';

const require = createRequire(import.meta.url);
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const FS = require('../fids-current/js/flight-status.js');
const Data = require('../fids-current/js/studio-data.js');
const APP = read('fids-current/app.html');
const CORE = read('fids-current/js/fids-core.js');
const MIN = 60000;
const iso = (ms) => new Date(ms).toISOString().slice(0, 16).replace('T', ' ') + 'Z';
const at = (ms) => ({ utc: iso(ms), local: iso(ms) });
const clone = (x) => JSON.parse(JSON.stringify(x));

// A departure the airport calls Departed two hours before its time: every
// screen holds that word back (the 90-minute margin) and reads Scheduled,
// then Departed from 90 minutes before its time. One step, at T0 + 30 min.
function departed(T0, n) {
  return { number: n || 'AC 600', status: 'Departed', airline: { iata: 'AC', name: 'Air Canada' },
    departure: { airport: { iata: 'YHZ' }, scheduledTime: at(T0 + 120 * MIN), gate: '4' },
    arrival: { airport: { iata: 'YYZ', name: 'Toronto' }, scheduledTime: at(T0 + 240 * MIN) } };
}
function expected(T0, n) {
  return { number: n || 'AC 610', status: 'Expected', airline: { iata: 'AC', name: 'Air Canada' },
    departure: { airport: { iata: 'YHZ' }, scheduledTime: at(T0 + 100 * MIN), gate: '5' },
    arrival: { airport: { iata: 'YUL', name: 'Montreal' }, scheduledTime: at(T0 + 190 * MIN) } };
}
const arrival = (T0) => ({ number: 'AC 620', status: 'Landed', airline: { iata: 'AC', name: 'Air Canada' },
  departure: { airport: { iata: 'YYZ', name: 'Toronto' }, scheduledTime: at(T0 - 60 * MIN) },
  arrival: { airport: { iata: 'YHZ' }, scheduledTime: at(T0 + 120 * MIN) } });

// ── 1. THE WORKER ────────────────────────────────────────────────────────
test('the worker stamps a window list, Orlando\'s own route and an airport\'s own {list}, and leaves Moncton and a {list} of no airport exactly as they came', () => {
  const T0 = Date.UTC(2026, 11, 25, 15, 0);
  const win = [departed(T0), expected(T0)];
  const before = clone(win);
  const out = statusStampPayload('win', 'dep', win, T0);
  assert.notEqual(out, win, 'a new array');
  assert.deepEqual(win, before, 'the rows the producer gave are not touched');
  assert.equal(out.length, 2);
  for (const r of out) {
    assert.equal(r._st.v, FS.V);
    assert.equal(r._st.d, 'dep');
    assert.ok(FS.servedCode(r, 'dep', T0), r.number + ' carries a good stamp');
  }
  assert.equal(FS.servedCode(out[0], 'dep', T0), 'scheduled');
  assert.equal(FS.servedCode(out[0], 'dep', T0 + 31 * MIN), 'departed');
  assert.equal(FS.servedCode(out[1], 'dep', T0), 'expected');
  // Orlando's own route: {departures} or {arrivals}, by the direction asked
  const mco = { departures: [departed(T0)], extra: 'kept' };
  const m = statusStampPayload('list', 'dep', mco, T0);
  assert.equal(m.extra, 'kept');
  assert.equal(FS.servedCode(m.departures[0], 'dep', T0 + 31 * MIN), 'departed');
  assert.equal(mco.departures[0]._st, undefined);
  const ma = statusStampPayload('list', 'arr', { arrivals: [arrival(T0)] }, T0);
  assert.equal(ma.arrivals[0]._st.d, 'arr');
  // the wrong direction for the shape: nothing to stamp, the same object
  const wrong = { departures: [departed(T0)] };
  assert.equal(statusStampPayload('list', 'arr', wrong, T0), wrong);
  // Moncton's shared copy (cyqm): untouched (v24294: Moncton is stamped where
  // it is served, yqmStampText, tests/yqm-one-status.test.js)
  for (const p of [[departed(T0)], { departures: [departed(T0)] }, 'raw text']) assert.equal(statusStampPayload('cyqm', 'dep', p, T0), p);
  // an airport's own {list} (v24295): stamped when the airport is named, each
  // row as the page maps it (tests/own-route-status.test.js); with no airport,
  // or one with no reader in the worker, untouched
  const own = { list: [departed(T0)] };
  assert.equal(statusStampPayload('list', 'dep', own, T0), own);
  assert.equal(statusStampPayload('list', 'dep', own, T0, 'TPA'), own);
  assert.equal(statusStampPayload('list', 'dep', own, T0, 'YQM'), own);
  assert.equal(own.list[0]._st, undefined);
  const yulRows = JSON.parse(read('tests/fixtures/yul-operator-sample.json')).list;
  const yul = { list: clone(yulRows), extra: 'kept' };
  const Ty = Date.parse(yulRows[0].ScheduledTime + '-04:00');
  for (const [d, side] of [['dep', 'D'], ['arr', 'A']]) {
    const s = statusStampPayload('list', d, yul, Ty, 'YUL');
    assert.notEqual(s, yul, 'a new object');
    assert.equal(s.extra, 'kept');
    assert.equal(s.list.length, yulRows.length, 'every raw row is handed on');
    for (const r of s.list) {
      if (r.ArrivalOrDeparture === side) assert.equal(r._st && r._st.d, d, r.PublicDisplayFlightNumber + ': the rows of this direction are stamped');
      else assert.equal(r._st, undefined, 'the other direction is not');
    }
    assert.deepEqual(statusStampPayload('list', d, yul, Ty, 'yul'), s, 'the airport in any case');
  }
  assert.deepEqual(yul.list, yulRows, 'the rows the producer gave are not touched');
  // anything else: as it came
  assert.equal(statusStampPayload('win', 'departures', win, T0), win, 'a direction the rules do not know');
  assert.equal(statusStampPayload('win', 'dep', null, T0), null);
  const notList = { departures: 'x' };
  assert.equal(statusStampPayload('list', 'dep', notList, T0), notList);
});

test('the worker never throws: a payload that fails while it is read is handed on exactly as it came', () => {
  const T0 = Date.UTC(2026, 11, 25, 15, 0);
  const trap = { get departures() { throw new Error('boom'); } };
  assert.equal(statusStampPayload('list', 'dep', trap, T0), trap);
  const arr = new Proxy([departed(T0)], { get(t, k) { if (k === 'length') throw new Error('boom'); return t[k]; } });
  assert.equal(statusStampPayload('win', 'dep', arr, T0), arr);
  // a row the rules cannot read goes on with no stamp, beside the others
  const odd = [{ number: 'XX 1', status: 'Departed' }, departed(T0)];
  const out = statusStampPayload('win', 'dep', odd, T0);
  assert.equal(out[0], odd[0], 'no departure and arrival: the same row, no stamp');
  assert.ok(out[1]._st);
});

test('the same list stamped at two different moments is the same text: the shared copy changes only when the airport changes it', () => {
  const T0 = Date.UTC(2026, 11, 25, 15, 0);
  const rows = [departed(T0), expected(T0), departed(T0, 'AC 602')];
  for (const later of [1, 7 * MIN, 31 * MIN, 5 * 3600000]) {
    assert.equal(JSON.stringify(statusStampPayload('win', 'dep', clone(rows), T0)), JSON.stringify(statusStampPayload('win', 'dep', clone(rows), T0 + later)), 'stamped ' + later + ' ms later');
  }
  const mco = { departures: clone(rows) };
  assert.equal(JSON.stringify(statusStampPayload('list', 'dep', clone(mco), T0)), JSON.stringify(statusStampPayload('list', 'dep', clone(mco), T0 + 31 * MIN)));
});

// feedGuard with a store of its own (as tests/sea-tac-pages.test.js)
function site() {
  const kvs = new Map();
  const kv = {
    async get(k, o) { const e = kvs.get(k); if (!e) return null; return o && o.type === 'json' ? JSON.parse(e) : e; },
    async put(k, v) { kvs.set(k, String(v)); }
  };
  const store = new Map();
  const caches = { default: {
    async match(req) { const e = store.get(req.url || req); return e ? new Response(e) : undefined; },
    async put(req, res) { store.set(req.url || req, await res.text()); }
  } };
  return { kvs, caches, env: { FIDS_LIVE_FLIGHTS: kv } };
}
async function guarded(T, rows) {
  const s = site();
  const saved = { caches: globalThis.caches, fetch: globalThis.fetch, now: Date.now };
  globalThis.caches = s.caches;
  globalThis.fetch = async () => { throw new Error('no network in this test'); };
  Date.now = () => T;
  _feedResetMemory();
  try {
    const g = await feedGuard(s.env, null, 'YHZ', 'dep', 'win', async () => clone(rows));
    return { g, doc: JSON.parse(s.kvs.get('fg:v1:YHZ:win:dep')) };
  } finally {
    globalThis.caches = saved.caches; globalThis.fetch = saved.fetch; Date.now = saved.now;
    _feedResetMemory();
  }
}
test('feedGuard stores and serves the stamped rows, and the same list at two moments has the same hash', async () => {
  const T0 = Date.UTC(2026, 11, 25, 15, 0);
  const rows = [departed(T0), expected(T0)];
  const a = await guarded(T0, rows);
  const b = await guarded(T0 + 7 * MIN, rows);
  assert.equal(a.g.state, 'ok');
  assert.equal(a.doc.v, 1);
  assert.equal(a.doc.n, 2);
  assert.ok(Array.isArray(a.doc.p));
  for (const r of a.doc.p) assert.ok(FS.servedCode(r, 'dep', T0), r.number + ': the stored row carries a good stamp');
  for (const r of a.g.payload) assert.ok(r._st, r.number + ': the payload served now carries it too');
  assert.equal(FS.servedCode(a.doc.p[0], 'dep', T0 + 31 * MIN), 'departed');
  assert.equal(a.doc.h, b.doc.h, 'the same hash');
  assert.equal(JSON.stringify(a.doc.p), JSON.stringify(b.doc.p), 'the same text');
  assert.notEqual(a.doc.at, b.doc.at);
});

test('the worker module loads in Node with the rules in it, and both bundles reach them', async () => {
  const W = await import('../workers/fids-proxy.js');
  assert.equal(typeof W.statusStampPayload, 'function');
  const out = W.statusStampPayload('win', 'arr', [arrival(Date.UTC(2026, 11, 25, 15, 0))], Date.UTC(2026, 11, 25, 15, 0));
  assert.equal(out[0]._st.v, FS.V, 'FidsStatus reached the worker');
  const entry = await import('../worker-entry.js');
  assert.equal(typeof entry.default.fetch, 'function');
  assert.equal(typeof entry.AirportBrain, 'function');
  const SRC = read('workers/fids-proxy.js');
  assert.match(SRC, /^import FidsStatus from "\.\.\/fids-current\/js\/flight-status\.js";$/m, 'its own line');
  assert.match(SRC, /^import \{ AirportBrainCore, BRAIN_UNWATCHED, brainHash \} from "\.\/airport-brain\.js";$/m, 'the brain import as it was');
  assert.match(read('worker-entry.js'), /^import proxy from "\.\/workers\/fids-proxy\.js";$/m);
  // called once, in the protection, just before the copy is made (since
  // v24296 the gate changes of the copy follow it, tests/gate-move-served.test.js)
  assert.equal((SRC.match(/= statusStampPayload\(/g) || []).length, 1);
  assert.match(SRC, /payload = statusStampPayload\(slot, dir, payload, now, code\);\n\s*\/\/[^\n]*\n\s*payload = gateMovePayload\([^\n]*\);\n\s*let text = null;\n\s*try \{ text = JSON\.stringify\(payload\); \}/);
});

// ── 2. THE CLOCK OF THE PROXY (brain-ask.js serverNow) ───────────────────
// steady: the page has a steady clock (performance.now), which moves with
// the time of the device but not with a step of its setting (D.step)
function brainPage(start, steady) {
  const D = { t: start, step: 0 };
  const ctx = { window: {}, Date: { now: () => D.t }, Promise, setTimeout, clearTimeout, AbortController, console };
  if (steady === true) ctx.performance = { now: () => D.t - D.step - start + 1000 };
  else if (steady) ctx.performance = steady;
  vm.createContext(ctx);
  vm.runInContext(read('fids-current/js/brain-ask.js'), ctx, { filename: 'brain-ask.js' });
  const api = ctx.window.ocBrain;
  // one ask through an asker of the page: the answer is read `took` ms
  // after it was asked, and says the proxy was at `t`
  async function ask(took, t, ap) {
    const timers = [];
    const a = api.createBrainAsker({
      base: 'https://proxy.test', airport: 'YHZ', firstMs: 0, now: () => D.t,
      setTimeout: (f, ms) => { timers.push({ f, ms }); return timers.length; }, clearTimeout() {},
      fetch: () => Promise.resolve({ ok: true, status: 200, json: async () => { D.t += took; return { ap: ap || 'YHZ', v: { config: 1, dock: 1, screens: 1, flights: 1 }, t }; } })
    }).start();
    timers.shift().f();
    for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r));
    a.stop();
  }
  // the setting of the clock of the device moved by ms at once
  const set = (ms) => { D.t += ms; D.step += ms; };
  return { D, api, ask, set };
}
test('serverNow: the clock of the page moved to the proxy by quick answers only, the largest skew of the last five, garbage dropped, the device alone before any', async () => {
  const P = brainPage(5e12);
  assert.equal(typeof P.api.serverNow, 'function');
  assert.equal(P.api.serverNow(), 5e12, 'no answer yet: the time of the device');
  // a quick answer: the proxy 60 s ahead of the middle of the ask
  await P.ask(200, P.D.t + 100 + 60000);
  assert.equal(P.api.serverNow() - P.D.t, 60000);
  // a slow answer (3 s or more) does not count
  await P.ask(3000, P.D.t + 1500 + 600000);
  assert.equal(P.api.serverNow() - P.D.t, 60000, 'slow: not counted');
  // a smaller skew does not lower it: the largest kept wins
  await P.ask(100, P.D.t + 50 + 20000);
  assert.equal(P.api.serverNow() - P.D.t, 60000);
  // past 36 hours either way is a broken answer, and a missing t is none
  await P.ask(100, P.D.t + 37 * 3600000);
  await P.ask(100, P.D.t - 37 * 3600000);
  await P.ask(100, 1);
  await P.ask(100, 'soon');
  assert.equal(P.api.serverNow() - P.D.t, 60000, 'garbage dropped');
  // an answer for another airport is no answer: not counted
  await P.ask(100, P.D.t + 50 + 900000, 'YUL');
  assert.equal(P.api.serverNow() - P.D.t, 60000);
  // only the last five are kept: five smaller ones push the 60 s out
  for (let i = 0; i < 5; i++) await P.ask(100, P.D.t + 50 + 10000 + i * 1000);
  assert.equal(P.api.serverNow() - P.D.t, 14000);
  // a clock behind the proxy works the same way the other way round
  const Q = brainPage(5e12);
  await Q.ask(400, Q.D.t + 200 - 45000);
  assert.equal(Q.api.serverNow() - Q.D.t, -45000);
  // the clock is shared by every asker of the page
  const R = brainPage(5e12);
  await R.ask(100, R.D.t + 50 + 30000);
  await R.ask(100, R.D.t + 50 + 5000);
  assert.equal(R.api.serverNow() - R.D.t, 30000);
});

test('serverNow: a clock of the device set again drops the skews kept from before, forward or back; time going by does not; a page with no steady clock is as before', async () => {
  const H = 3600000;
  // a TV that starts 3 hours behind: the proxy is 3 hours ahead of it
  const F = brainPage(5e12, true);
  await F.ask(200, F.D.t + 100 + 3 * H);
  assert.equal(F.api.serverNow() - F.D.t, 3 * H);
  // then the network puts its clock right, 3 hours forward
  F.set(3 * H);
  assert.equal(F.api.serverNow(), F.D.t, 'the old skew is dropped: the time of the device, not 3 hours ahead of it');
  // and stays dropped while the brain says nothing
  F.D.t += 10 * MIN;
  assert.equal(F.api.serverNow(), F.D.t);
  // the next quick answer sets it again, from the new setting
  await F.ask(200, F.D.t + 100 + 1500);
  assert.equal(F.api.serverNow() - F.D.t, 1500);
  // a TV 2 hours ahead, put back on the right time: the skew of 2 hours back goes
  const B = brainPage(5e12, true);
  await B.ask(200, B.D.t + 100 - 2 * H);
  assert.equal(B.api.serverNow() - B.D.t, -2 * H);
  B.set(-2 * H);
  assert.equal(B.api.serverNow(), B.D.t, 'back: dropped too');
  B.D.t += 30 * MIN;
  assert.equal(B.api.serverNow(), B.D.t, 'the brain down: still the device, not 2 hours behind it');
  // a step found at an answer: the skews from before go, the new one stays
  const A = brainPage(5e12, true);
  await A.ask(200, A.D.t + 100 + 3 * H);
  A.set(3 * H);
  await A.ask(200, A.D.t + 100 + 4000);
  assert.equal(A.api.serverNow() - A.D.t, 4000, 'only the answer after the step');
  // no step: the time going by, answers between, a second off: kept
  const K = brainPage(5e12, true);
  await K.ask(200, K.D.t + 100 + 60000);
  K.D.t += 20 * MIN;
  assert.equal(K.api.serverNow() - K.D.t, 60000, 'time going by');
  K.set(1000);
  assert.equal(K.api.serverNow() - K.D.t, 60000, 'under 2 s: kept');
  K.set(-1500);
  await K.ask(100, K.D.t + 50 + 20000);
  assert.equal(K.api.serverNow() - K.D.t, 60000, 'the largest still wins');
  // no steady clock on the page (or a broken one): the skews are kept as before
  for (const steady of [undefined, {}, { now: () => NaN }, { now() { throw new Error('no'); } }]) {
    const N = brainPage(5e12, steady);
    assert.equal(N.api.serverNow(), 5e12, 'no answer yet: the time of the device');
    await N.ask(200, N.D.t + 100 + 60000);
    assert.equal(N.api.serverNow() - N.D.t, 60000);
    N.set(3 * H);
    assert.equal(N.api.serverNow() - N.D.t, 60000, 'nothing to see the step by: as before');
    await N.ask(100, N.D.t + 50 + 5000);
    assert.equal(N.api.serverNow() - N.D.t, 60000);
  }
  const ASK = read('fids-current/js/brain-ask.js');
  assert.match(ASK, /var SKEW_STEP_MS = 2000;/);
  assert.match(ASK, /function serverNow\(\) \{\n\s*look\(\);/);
  assert.match(ASK, /function noteServerTime\(t0, t1, t\) \{\n\s*look\(\);/);
});

test('serverNow is what the rules read the stamps at (FidsStatus.now), and the asker is otherwise as it was', () => {
  const page = { ocBrain: { serverNow: () => 1234567 } };
  const ctx = { window: page };
  vm.createContext(ctx);
  vm.runInContext(read('fids-current/js/flight-status.js'), ctx);
  assert.equal(page.FidsStatus.now(), 1234567);
  page.ocBrain.serverNow = () => NaN;
  assert.ok(Math.abs(page.FidsStatus.now() - Date.now()) < 1000, 'a broken clock: the device');
  const ASK = read('fids-current/js/brain-ask.js');
  assert.match(ASK, /return \{ createBrainAsker: createBrainAsker, PARTS: PARTS\.slice\(\), DEFAULTS: DEFAULTS, serverNow: serverNow \};/);
  assert.match(ASK, /var SKEW_FAST_MS = 3000;\n\s*var SKEW_KEEP = 5;\n\s*var SKEW_MAX_MS = 36 \* 3600000;/);
});

// ── 3. THE BOARD (fids-core.js) ──────────────────────────────────────────
function board(opts) {
  const withRules = !(opts && opts.noRules);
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
  const store = {};
  const ls = { getItem: (k) => (own(store, k) ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; }, key: () => null, length: 0, clear() {} };
  const timers = [];
  const asked = [];
  const ctx = {
    console: { log() {}, warn() {}, error() {}, info() {}, debug() {} }, localStorage: ls, sessionStorage: ls, document: nothing('document'),
    navigator: { userAgent: 'node', language: 'en' }, fetch: (u) => { asked.push(String(u)); return new Promise(() => {}); }, performance: { now: () => Date.now() },
    location: { search: '?ap=YHZ', hostname: 'localhost', href: 'http://localhost/fids.html?ap=YHZ', pathname: '/fids.html', origin: 'http://localhost' },
    setTimeout: () => 0, setInterval: (f, ms) => { timers.push({ f, ms }); return timers.length; }, clearTimeout() {}, clearInterval() {}, requestAnimationFrame: () => 0, cancelAnimationFrame() {},
    URL, URLSearchParams, Intl, CustomEvent: function () {}, Event: function () {}, Image: function () { return nothing('img'); },
    MutationObserver: function () { return { observe() {}, disconnect() {} }; }, ResizeObserver: function () { return { observe() {}, disconnect() {} }; },
    IntersectionObserver: function () { return { observe() {}, disconnect() {} }; }, matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }),
    getComputedStyle: () => nothing('style'), addEventListener() {}, removeEventListener() {}, dispatchEvent() {},
    atob: (s) => Buffer.from(s, 'base64').toString('binary'), btoa: (s) => Buffer.from(s, 'binary').toString('base64')
  };
  ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  // the page loads the rules before the board (fids.html, gids.html, bids.html)
  for (const f of ['flight-status.js', 'host-airport.js', 'board-strings.js', 'feed-router.js', 'fids-core.js', 'airport-coords.js']) {
    if (f === 'flight-status.js' && !withRules) continue;   // a page that never loaded the rules
    vm.runInContext(read('fids-current/js/' + f), ctx, { filename: f });
  }
  vm.runInContext('var __the = function (n) { return eval(n); };', ctx);
  const clock = { t: Date.now() };
  ctx.ocBrain = { serverNow: () => clock.t };
  const the = (n) => ctx.__the(n);
  const map = (list, mode) => the('mapADB')({ [mode === 'arr' ? 'arrivals' : 'departures']: clone(list) }, mode || 'dep');
  return { ctx, the, map, clock, timers, asked };
}
let BOARD_ = null;
const B = () => BOARD_ || (BOARD_ = board());

test('the board prints the stamp of the row at the clock of the proxy; a stamp that no longer matches the row, or a page without the rules, leaves its own rules', () => {
  const { map, clock, ctx, the } = B();
  const T0 = Date.now();
  const raw = departed(T0);
  const stamped = FS.stampList([raw], 'dep', T0).rows;
  clock.t = T0;
  const a = map(stamped)[0];
  assert.equal(a.status, 'scheduled');
  assert.equal(a._stExplicit, false, 'the word held back is not the airport\'s');
  // 31 minutes on at the proxy: the stamp says Departed, where the rules of
  // this board, at the time of this device, still say Scheduled
  clock.t = T0 + 31 * MIN;
  const b = map(stamped)[0];
  assert.equal(b.status, 'departed', 'the served code');
  assert.equal(b._stExplicit, true);
  assert.equal(b._stInferred, the('adbStatusInferred')(stamped[0], 'departed'));
  assert.equal(map([raw])[0].status, 'scheduled', 'no stamp: the rules of the board, at the time of the device');
  // a stamp that does not match the row it is on: the rules of the board
  const tamper = (fn) => { const r = clone(stamped); fn(r[0]); return map(r)[0].status; };
  assert.equal(tamper((r) => { r._st.w = 'expected'; }), 'scheduled', 'its word (w)');
  assert.equal(tamper((r) => { r._st.k = 'deadbeef'; }), 'scheduled', 'its times (k)');
  assert.equal(tamper((r) => { r._st.d = 'arr'; }), 'scheduled', 'its direction (d)');
  assert.equal(tamper((r) => { r.departure.revisedTime = at(T0 + 125 * MIN); }), 'scheduled', 'a new time the stamp was not made with');
  assert.equal(tamper((r) => { r._st.s = [[1, 'nonsense']]; }), 'scheduled', 'a code no screen knows');
  // a page without the rules: exactly as before. A board of its own that
  // never loaded flight-status.js (taking the rules away from a loaded board
  // is not the same on every Node: Node 20 keeps a copy on the context)
  const bare = board({ noRules: true });
  bare.clock.t = T0 + 31 * MIN;
  assert.equal(bare.ctx.FidsStatus, undefined, 'the bare board has no rules');
  assert.equal(bare.map(stamped)[0].status, 'scheduled');
  assert.equal(bare.the('fidsServedStatus')(stamped[0], 'dep'), null);
  assert.ok(ctx.FidsStatus, 'the board with the rules keeps them');
  // the served code is always the rules of the board for the row at that moment
  for (const later of [0, 29, 31, 90]) {
    clock.t = T0 + later * MIN;
    const want = the('adbStatus')(stamped[0], 'dep', FS.schedTsOf(stamped[0], 'dep'), clock.t, 90 * MIN);
    assert.equal(map(stamped)[0].status, want, later + ' minutes on');
  }
});

test('the 30 s redraw turns a row at its step with no new list; a row the staff corrected, a row with no stamp and a row something else changed are left as they are', () => {
  const { map, clock, the, timers, asked } = B();
  const T0 = Date.now();
  const stamped = FS.stampList([departed(T0), departed(T0, 'AC 602'), departed(T0, 'AC 604'), departed(T0, 'AC 606')], 'dep', T0).rows;
  clock.t = T0;
  const rows = map(stamped);
  const plain = map([departed(T0, 'AC 608')]);
  assert.deepEqual(Array.from(rows, (r) => r.status), ['scheduled', 'scheduled', 'scheduled', 'scheduled']);
  // a staff correction of the status, one of the gate only, and another pass
  the('fidsOpsApplyFix')(rows[1], { flight: 'AC 602', status: 'delayed', day: 'x', sched: 1, savedAt: 1 });
  the('fidsOpsApplyFix')(rows[2], { flight: 'AC 604', gate: '9', day: 'x', sched: 1, savedAt: 1 });
  rows[3].status = 'boarding';
  const data = the('data');
  data.dep = rows.concat(plain);
  // nothing turns before the step
  clock.t = T0 + 29 * MIN;
  assert.equal(the('fidsStatusRedraw')(), 0);
  // the redraw of every 30 s, as the page runs it
  clock.t = T0 + 31 * MIN;
  const n = asked.length;
  const every30 = timers.filter((t) => t.ms === 30000);
  assert.ok(every30.length >= 1);
  for (const t of every30) { try { t.f(); } catch (e) { /* the draw itself needs a page */ } }
  assert.equal(rows[0].status, 'departed', 'turned at its step');
  assert.equal(rows[0]._stExplicit, true);
  const fresh = map([stamped[0]])[0];
  assert.equal(rows[0]._stInferred, fresh._stInferred, 'as a new list would set it');
  assert.equal(rows[0]._stExplicit, fresh._stExplicit);
  assert.equal(rows[1].status, 'delayed', 'the staff correction wins');
  assert.equal(rows[2].status, 'scheduled', 'a row the staff corrected is left to the next list');
  assert.equal(rows[3].status, 'boarding', 'a status another pass gave is left');
  assert.equal(plain[0].status, 'scheduled', 'no stamp: as before');
  assert.equal(asked.length, n, 'no request');
  // once turned, nothing more to do
  assert.equal(the('fidsStatusRedraw')(), 0);
  // the 30 s line itself
  assert.match(CORE, /_ocEvery\(\(\) => \{ try \{ fidsStatusRedraw\(\); \} catch \(e\) \{\} if \(screenType === 'main' && \(data\.dep\.length \|\| data\.arr\.length\)\) render\(\); \}, 30 \* 1000\);/);
  data.dep = [];
});

test('the stamp is kept out of sight: no copy or save of a row carries it', () => {
  const { map, clock } = B();
  const T0 = Date.now();
  clock.t = T0;
  const r = map(FS.stampList([departed(T0)], 'dep', T0).rows)[0];
  assert.ok(r._stSrc, 'kept on the row');
  assert.ok(!Object.keys(r).includes('_stSrc'));
  assert.equal(JSON.stringify(r).indexOf('_stSrc'), -1);
  assert.equal(Object.assign({}, r)._stSrc, undefined);
});

// ── 4. THE PHONE (app.html) ──────────────────────────────────────────────
function braceFrom(SRC, start, what) {
  assert.ok(start >= 0, what + ' must exist');
  let i = SRC.indexOf('{', SRC.indexOf(')', start));
  let depth = 0;
  for (; i < SRC.length; i++) {
    const c = SRC[i];
    if (c === '/' && SRC[i + 1] === '/') { i = SRC.indexOf('\n', i); continue; }
    if (c === '"' || c === "'" || c === '`') { const q = c; for (i++; i < SRC.length && SRC[i] !== q; i++) if (SRC[i] === '\\') i++; continue; }
    if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return SRC.slice(start, i + 1) + '\n';
  }
  throw new Error(what + ' never closes');
}
const appFn = (name) => braceFrom(APP, APP.search(new RegExp('\\nfunction ' + name + '\\(')) + 1, name);
const APP_CLAIM = (APP.match(/\nconst CLAIM_AHEAD_TIMED_MS = [^\n]*\nconst CLAIM_AHEAD_UNTIMED_MS = [^\n]*\n/) || [''])[0];
const phoneCard = (win) => new Function('window', 'REGIONAL_FAM', 'AIRLINE', 'BRAND', 'REGIONAL_OP', 'wmUrls',
  'const _CODE_CUT=Object.create(null), _CODE_SENT=Object.create(null);\n'
  + appFn('adbHHMM') + appFn('inferOperator') + appFn('nearestDayTs') + APP_CLAIM + appFn('adbToCard') + '; return adbToCard;')(win, {}, { AC: 'Air Canada' }, {}, {}, () => null);
const ruled = (clock) => Object.assign({}, FS, { now: () => clock.t });

test('the phone card takes the stamp of the row and whether the word was held back from the rules; without them, as before', () => {
  const T0 = Date.now();
  const clock = { t: T0 };
  const PHONE_WIN = { FidsStatus: ruled(clock) };
  const card = phoneCard(PHONE_WIN), plainCard = phoneCard({});
  const stamped = FS.stampList([departed(T0)], 'dep', T0).rows;
  const one = (c, row) => c(clone(row), 'dep', 90 * MIN, 'YHZ', [row]);
  let c = one(card, stamped[0]);
  assert.equal(c.state, 'scheduled');
  assert.equal(c._stExplicit, false);
  clock.t = T0 + 31 * MIN;
  c = one(card, stamped[0]);
  assert.equal(c.state, 'departed', 'the served code, where the rules of the phone at the time of the device still hold it back');
  assert.equal(c._stExplicit, true, 'not held back any more (FidsStatus.withheld)');
  assert.equal(c.timeliness, 'onTime');
  assert.equal(one(plainCard, stamped[0]).state, 'scheduled', 'a page without the rules: as before');
  assert.equal(one(card, departed(T0)).state, 'scheduled', 'a row with no stamp: as before');
  const tampered = clone(stamped[0]); tampered._st.k = 'deadbeef';
  assert.equal(one(card, tampered).state, 'scheduled', 'a stamp that does not match: as before');
  // every other field of the card is the card it was
  const a = one(plainCard, stamped[0]), b = one(card, stamped[0]);
  for (const k of Object.keys(a)) if (!['state', 'timeliness', '_stExplicit', '_stSrc'].includes(k)) assert.deepEqual(b[k], a[k], k);
  // the code is a word the phone has, in the nine languages (ST_WORD)
  for (const code of FS.CODES) assert.match(APP, new RegExp('[{,\\s]' + code + ":\\['st"), code);
});

// The list of the phone (app.html cardList, as tests/companion-app-rows
// lifts it), and its 15 s tick, with the clock of the test for Date.now
const APP_TRAIL = (APP.match(/\nconst DEPART_TRAIL_HRS = \d+;\n/) || [''])[0];
const appCardList = () => new Function(APP_TRAIL + ['_cityKey', '_fltNum', 'sameFlight', '_appCsLearn', 'oneRowPerFlight', 'rowPlace',
  'dedupeRows', 'collapseRevisions', 'adbFmt', 'localDateKey', 'cardList'].map(appFn).join('') + 'return cardList;')();
const TICK = APP.slice(APP.indexOf('// v24292 - ONE STATUS PER ROW, ON THE 15 s TICK'), APP.indexOf('\nasync function load(o){'));
function phoneTick(win, page, S, clock) {
  return new Function('window', 'document', 'S', 'cardList', 'Date',
    'let LOADED=true, CURAP="YHZ", DIR="dep", FEED="win", FLIGHTS=S.list; const CACHE=S.cache;\n'
    + 'function showList(ap,dir,list,feed,o){ FLIGHTS=list; S.lists.push(list); S.shown.push({ap,dir,n:list.length,o}); }\n'
    + TICK + '\nreturn { cardsRestatus, cardsTick, ST_EXPLICIT, flights: () => FLIGHTS };')(win, page, S, appCardList(), { now: () => clock.t });
}

test('the phone turns a card at its step on its 15 s tick, draws it again once, and leaves a card the staff corrected', () => {
  const T0 = Date.now();
  const clock = { t: T0 };
  const PHONE_WIN = { FidsStatus: ruled(clock) };
  const card = phoneCard(PHONE_WIN);
  const stamped = FS.stampList([departed(T0), departed(T0, 'AC 602'), departed(T0, 'AC 604')], 'dep', T0).rows;
  const cards = stamped.map((r) => card(clone(r), 'dep', 90 * MIN, 'YHZ', stamped));
  cards.push(card(departed(T0, 'AC 606'), 'dep', 90 * MIN, 'YHZ', stamped));
  // the staff of the airport corrected AC 602 (applyOps, its copy of the card)
  const applyOps = new Function('OPS', 'opsFixFor', 'OPS_STATE', appFn('applyOps') + '; return applyOps;')(
    { YHZ: { fixes: [1] } }, (c) => (c.flight === '602' || /602$/.test(c.flight) ? { gate: '9' } : null), {});
  const list = applyOps(cards, 'YHZ', 'dep');
  assert.equal(list[1]._stSrc, null, 'the corrected copy carries no stamp');
  assert.ok(list[0]._stSrc, 'the others still do');
  list[2].state = 'boarding';   // something else changed it since
  const page = { hidden: false };
  const shown = [];
  // (cards made without the list of the phone carry no place in it: drawn as they stand)
  const P = phoneTick(PHONE_WIN, page, { list, shown, lists: [], cache: {} }, clock);
  clock.t = T0 + 29 * MIN;
  P.cardsTick();
  assert.equal(shown.length, 0, 'nothing turned: nothing drawn');
  clock.t = T0 + 31 * MIN;
  page.hidden = true;
  P.cardsTick();
  assert.equal(list[0].state, 'scheduled', 'a hidden page does nothing');
  page.hidden = false;
  P.cardsTick();
  assert.equal(list[0].state, 'departed');
  assert.equal(list[0]._stExplicit, true);
  assert.equal(list[0].timeliness, 'onTime');
  const fresh = card(clone(stamped[0]), 'dep', 90 * MIN, 'YHZ', stamped);
  for (const k of ['state', 'timeliness', '_stExplicit']) assert.equal(list[0][k], fresh[k], k + ': as a new list sets it');
  assert.equal(list[1].state, 'scheduled', 'the corrected card is left to the next list');
  assert.equal(list[2].state, 'boarding');
  assert.equal(list[3].state, 'scheduled', 'no stamp');
  assert.deepEqual(shown, [{ ap: 'YHZ', dir: 'dep', n: 4, o: { keepScroll: true } }], 'drawn once, the row under the finger kept');
  P.cardsTick();
  assert.equal(shown.length, 1, 'once turned, not drawn again');
  // the explicit words are the card's own (adbToCard _stExplicit)
  assert.ok(APP.includes('const _stExplicit=' + P.ST_EXPLICIT.toString() + '.test(_w)&&!_held;'));
  // the tick is on the 15 s clock of the page, after the clock itself
  assert.match(APP, /setInterval\(\(\)=>\{ tickClock\(\); try\{cardsTick\(\);\}catch\(e\)\{\} \},15000\);/);
  assert.match(APP, /let _held=!!_own&&/);
});

test('a card that has gone at its step goes up among the gone on the tick, where a new list at that time puts it, and the list kept for the airport follows', () => {
  const T0 = Date.now();
  const clock = { t: T0 };
  const PHONE_WIN = { FidsStatus: ruled(clock) };
  const card = phoneCard(PHONE_WIN);
  const cardList = appCardList();
  const dep = (n, to, off, status) => ({ number: n, status: status || 'Departed', airline: { iata: 'AC', name: 'Air Canada' },
    departure: { airport: { iata: 'YHZ' }, scheduledTime: at(T0 + off * MIN), gate: '4' },
    arrival: { airport: { iata: to }, scheduledTime: at(T0 + (off + 90) * MIN) } });
  // gone already: AC 400 (20 minutes ago), AC 500, and AC 510 and AC 512 at
  // the same minute; still to come: AC 610, AC 700, and AC 600 and AC 620,
  // whose Departed is held back as Scheduled until T0 + 30 and T0 + 35 min
  const rows = FS.stampList([dep('AC 400', 'YUL', -20), dep('AC 500', 'YUL', 10), dep('AC 510', 'YYZ', 15), dep('AC 512', 'YOW', 15),
    expected(T0), departed(T0), dep('AC 620', 'YYT', 125), dep('AC 700', 'YQX', 150, 'Expected')], 'dep', T0).rows;
  const O = { la: 24, tz: 'America/Halifax' };
  // a new list of the phone at the clock of the test: the cards, then the list
  const fresh = () => cardList(rows.map((r) => card(clone(r), 'dep', 90 * MIN, 'YHZ', rows)), 'dep', clock.t, O);
  const line = (l) => l.map((c) => c.flight + ' ' + c.state);
  const list = fresh();
  assert.deepEqual(line(list), ['AC400 departed', 'AC500 departed', 'AC512 departed', 'AC510 departed',
    'AC610 expected', 'AC600 scheduled', 'AC620 scheduled', 'AC700 expected']);
  const page = { hidden: false };
  const S = { list, shown: [], lists: [], cache: { 'YHZ|dep': { list, feed: 'win', at: T0 } } };
  const P = phoneTick(PHONE_WIN, page, S, clock);
  clock.t = T0 + 29 * MIN;
  P.cardsTick();
  assert.equal(S.shown.length, 0, 'nothing turned: nothing drawn, nothing ordered');
  assert.equal(P.flights(), list);
  clock.t = T0 + 31 * MIN;
  page.hidden = true;
  P.cardsTick();
  assert.equal(S.shown.length, 0, 'a hidden page does nothing');
  assert.deepEqual(line(P.flights()), line(list));
  page.hidden = false;
  P.cardsTick();
  // AC 600 has gone: on top among the gone, newest last, as a new list has
  // it; AC 400, gone more than 30 minutes, leaves as a new list leaves it
  assert.equal(S.shown.length, 1);
  assert.deepEqual(S.shown[0].o, { keepScroll: true }, 'the row under the finger kept');
  assert.deepEqual(line(P.flights()), ['AC500 departed', 'AC512 departed', 'AC510 departed', 'AC600 departed',
    'AC610 expected', 'AC620 scheduled', 'AC700 expected']);
  assert.deepEqual(line(P.flights()), line(fresh()), 'the order of a new list at that time');
  assert.equal(S.cache['YHZ|dep'].list, P.flights(), 'the list kept for the airport is the one on screen');
  assert.ok(P.flights().every((c) => list.includes(c)), 'the same cards, put in order: none made again');
  clock.t = T0 + 32 * MIN;
  P.cardsTick();
  assert.equal(S.shown.length, 1, 'nothing turned since: nothing drawn');
  // AC 620 goes at its step, and the two gone at the same minute keep the
  // order a new list gives them, tick after tick
  clock.t = T0 + 36 * MIN;
  P.cardsTick();
  assert.equal(S.shown.length, 2);
  assert.deepEqual(line(P.flights()), ['AC500 departed', 'AC512 departed', 'AC510 departed', 'AC600 departed', 'AC620 departed',
    'AC610 expected', 'AC700 expected']);
  assert.deepEqual(line(P.flights()), line(fresh()));
  // the order is the one of cardList itself: no second way of ordering
  const TICK_FN = appFn('cardsTick');
  assert.match(TICK_FN, /cardList\(was,DIR,Date\.now\(\),\{again:true,la:Infinity\}\)/);
  assert.match(appFn('cardList'), /if\(o\.again\)rows=all\.slice\(\)\.sort\(\(a,b\)=>a\._ord-b\._ord\);/);
  assert.match(appFn('cardList'), /rows\.forEach\(\(f,i\)=>\{f\._ord=i;\}\);/);
  assert.doesNotMatch(TICK_FN, /rowPlace|MAX_DEPARTED|\.sort\(/);
});

test('the phone takes the margin of a list as the boards do: the local time first', () => {
  const claimAheadMs = new Function(appFn('nearestDayTs') + APP_CLAIM + appFn('claimAheadMs') + '; return claimAheadMs;')();
  const T0 = Date.UTC(2026, 11, 25, 15, 0);
  // eight Departed rows, their new times 10 minutes off, sent in local time
  // with a utc the reader cannot read
  const rows = [];
  for (let i = 0; i < 8; i++) {
    rows.push({ number: 'AC ' + (700 + i), status: 'Departed',
      departure: { scheduledTime: { local: iso(T0 + i * MIN), utc: 'x' }, revisedTime: { local: iso(T0 + (i + 10) * MIN), utc: 'x' } }, arrival: {} });
  }
  assert.equal(FS.claimAheadMs(rows, 'dep'), FS.TIMED_MS);
  assert.equal(claimAheadMs(rows, 'dep'), FS.claimAheadMs(rows, 'dep'));
});

// ── 5. THE STUDIO TV (studio-data.js, studio-player.js) ──────────────────
test('a Studio TV reads each row again at the clock of the proxy on its 20 s draw; rows read without the rules are left', async () => {
  const T0 = Date.now();
  const clock = { t: T0 };
  const stamped = FS.stampList([departed(T0), expected(T0)], 'dep', T0).rows;
  const router = async () => ({ departures: clone(stamped), arrivals: [] });
  const rows = await Data.operationalReadOnlyAdapter(router, { iata: 'YHZ' }, { FidsStatus: ruled(clock) }).flights('departures');
  assert.deepEqual(rows.map((r) => r.status), ['Scheduled', 'Expected']);
  assert.equal(Data.restatus(rows), 0, 'nothing to turn yet');
  clock.t = T0 + 31 * MIN;
  assert.equal(Data.restatus(rows), 1);
  assert.deepEqual(rows.map((r) => r.status), ['Departed', 'Expected']);
  assert.equal(rows[0].held, false, 'its hold does not move with the clock');
  // as a new read of the list at that moment would read it
  const again = await Data.operationalReadOnlyAdapter(router, { iata: 'YHZ' }, { FidsStatus: ruled(clock) }).flights('departures');
  assert.deepEqual(again.map((r) => r.status), rows.map((r) => r.status));
  // without the rules on the page: the word of the airport, never turned
  const plain = await Data.operationalReadOnlyAdapter(router, { iata: 'YHZ' }, {}).flights('departures');
  assert.equal(Data.restatus(plain), 0);
  assert.deepEqual(plain.map((r) => r.status), ['Departed', 'Expected']);
  assert.equal(JSON.stringify(rows).indexOf('_stSrc'), -1, 'out of sight');
  assert.equal(Data.restatus(null), 0);
  // the player re-reads the rows on its 20 s draw
  const PLAYER = read('fids-current/js/studio-player.js');
  assert.match(PLAYER, /setInterval\(function \(\) \{ if \(documentModel\) \{ restatusRows\(\); drawFrame\(\); \} \}, 20000\);/);
  assert.match(PLAYER, /return StudioData\.restatus\(flightRows\) \+ StudioData\.restatus\(arrivalRows\);/);
});

// ── 6. ONE BUILD ─────────────────────────────────────────────────────────
// v24292 brought the stamps; every later build keeps them, so the pages are
// held to the build tag itself, v24292 or later (v24293: new drawings; v24294: Moncton stamped).
test('the build, v24292 or later, is the same everywhere a page asks for a script', () => {
  const TAG = (/^var FIDS_BUILD_TAG = 'v(\d+)';$/m.exec(CORE) || [])[1];
  assert.ok(TAG && Number(TAG) >= 24292, 'the build tag is v24292 or later: ' + TAG);
  for (const page of ['fids.html', 'gids.html', 'bids.html', 'traffic.html', 'app.html', 'studio/player.html']) {
    const html = read('fids-current/' + page);
    const tags = [...html.matchAll(/(?:flight-status|brain-ask)\.js\?v=(\d+)/g)].map((m) => m[1]);
    assert.ok(tags.length >= 2, page);
    for (const t of tags) assert.equal(t, TAG, page);
  }
  // the Studio TV player: every file it asks for, scripts and styles (its
  // own studio-data.js and studio-player.js among them), at the build tag
  const PLAYER = read('fids-current/studio/player.html');
  const asks = [...PLAYER.matchAll(/(?:src|href)="([^"?]+)\?v=([^"]*)"/g)].map((m) => [m[1], m[2]]);
  assert.equal(asks.length, (PLAYER.match(/\?v=/g) || []).length, 'every ?v= of the page is read here');
  for (const f of ['studio-data.js', 'studio-player.js', 'studio-render.js', 'brain-ask.js', 'flight-status.js', 'studio-player.css']) {
    assert.ok(asks.some(([u]) => u.endsWith('/' + f)), 'studio/player.html asks for ' + f);
  }
  for (const [u, v] of asks) assert.equal(v, TAG, 'studio/player.html ' + u);
});
