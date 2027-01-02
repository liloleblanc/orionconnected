// v24294 — ONE STATUS AT MONCTON (step 3b, part 3 of ONE BRAIN, MANY STATIONS).
//
// Since v24292 the worker stamps the rows of the lists it shares with the
// rules of every screen (js/flight-status.js): one status per row, worked
// out once. Moncton was left out, because its rows are folded with what our
// own data saw after cyqm.ca answers: the rows it dropped (the memory), our
// touchdown (FR24) and our takeoff (the home receiver). Now the Moncton route
// (GET /yqm/flights/*) folds all of them and then stamps each row
// (workers/fids-proxy.js yqmServeUp, yqmStampText), reading each row with a
// token-for-token copy of the page's own yqmToAdbFlight. The Moncton brain
// watches those folds (yqmBrainFoldMark). A page that knows more than the
// answer maps the row differently, refuses the stamp and keeps its own rules.
//
// Here: the copies are the page's own; the offset is the browser's; the route
// stamps after every fold and rewrites nothing of the airport; the board, the
// phone and the Studio print one status at every minute; the margins; the
// page memory; the takeoff notes and what happens without them; the cyqm.ca
// memo; the brain; the phone's local-first reads and its aircraft-only push.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import * as W from '../workers/fids-proxy.js';
import { brainHash } from '../workers/airport-brain.js';

const require = createRequire(import.meta.url);
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const { tokenize } = require('./i18n/tok.js');
const FS = require('../fids-current/js/flight-status.js');
const Data = require('../fids-current/js/studio-data.js');
const WORKER = read('workers/fids-proxy.js');
const ROUTER = read('fids-current/js/feed-router.js');
const APP = read('fids-current/app.html');
const MIN = 60000;
const clone = (x) => JSON.parse(JSON.stringify(x));

// Moncton on AST (UTC-4), Boxing Day 2026: the wall clock as cyqm.ca writes
// it (localTimestamp, seconds), and the instant.
const WALL = (h, m) => Date.UTC(2026, 11, 26, h, m) / 1000;
const INST = (h, m) => Date.UTC(2026, 11, 26, h + 4, m);
const W12 = (s) => {
  const d = new Date(s * 1000); let h = d.getUTCHours(); const ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12;
  return h + ':' + String(d.getUTCMinutes()).padStart(2, '0') + ' ' + ap;
};
function row(flight, at, status, actual, extra) {
  const m = flight.match(/^([A-Z0-9]{2})(\d+)$/);
  return Object.assign({ flightId: flight, flightNumber: m[2], airlineName: 'Air Canada', airlineCode: m[1],
    airportCity: 'Toronto', airportCode: 'YYZ', localTimestamp: at, scheduledTime: W12(at), terminal: '', gate: '4',
    status, actualTime: actual != null ? W12(actual) : W12(at) }, extra || {});
}
const ARR = () => [
  row('AC1986', WALL(11, 0), 'Arrived at 10:52 AM', WALL(10, 52)),
  row('PD2293', WALL(13, 21), 'Arrived', null, { airlineCode: 'PD', airlineName: 'Porter', airportCode: 'YTZ' }),
  row('AC656', WALL(12, 42), 'OnTime', null, { liveDown: { w: WALL(12, 31), t: INST(12, 31) / 1000, up: null, st: 0, by: 'fr24' } }),
  row('WS3540', WALL(14, 10), 'Delayed until 2:55 PM', WALL(14, 55), { airlineCode: 'WS', airlineName: 'WestJet' }),
  row('PB923', WALL(15, 0), 'Cancelled', null, { airlineCode: 'PB', airlineName: 'PAL Airlines', airportCode: 'YDF' }),
  row('PD2371', WALL(17, 17), 'Early at 5:05 PM', WALL(17, 5), { airlineCode: 'PD', airlineName: 'Porter', airportCode: 'YOW' }),
  row('AC7894', WALL(17, 37), 'OnTime'),
  row('PD2381', WALL(9, 30), 'Arrived at 9:47 AM', WALL(9, 47), { airlineCode: 'PD', airlineName: 'Porter', remembered: true }),
];
const DEP = () => [
  row('AC1983', WALL(5, 0), 'Departed at 5:12 AM', WALL(5, 12)),
  row('AC7995', WALL(11, 10), 'Delayed until 11:18 AM', WALL(11, 18), { airportCode: 'YUL',
    liveUp: { w: WALL(11, 36), t: INST(11, 36) / 1000, cs: 'JZA7995', by: 'rx' } }),
  row('AC659', WALL(12, 20), 'Final Call', null, { airportCode: 'YUL' }),
  row('PD2374', WALL(12, 40), 'Boarding', null, { airlineCode: 'PD', airlineName: 'Porter' }),
  row('WS813', WALL(13, 0), 'Closed', null, { airlineCode: 'WS', airlineName: 'WestJet', airportCode: 'YYC' }),
  row('PB924', WALL(15, 30), 'Cancelled', null, { airlineCode: 'PB', airlineName: 'PAL Airlines', airportCode: 'YDF' }),
  row('AC7896', WALL(18, 15), 'OnTime'),
  row('PD2380', WALL(6, 0), 'Departed at 6:04 AM', WALL(6, 4), { airlineCode: 'PD', airlineName: 'Porter', remembered: true }),
];

// ── the page: feed-router.js, fids-core.js, flight-status.js in a sandbox ──
function board() {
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
  const asked = [];
  // the page's clock is the test's: the board's own rules read the time of
  // the device, the stamp the time of the proxy, and here both are one
  const clock = { t: Date.now() };
  const DateX = class extends Date {
    constructor(...a) { if (a.length) super(...a); else super(clock.t); }
    static now() { return clock.t; }
  };
  const ctx = {
    Date: DateX,
    console: { log() {}, warn() {}, error() {}, info() {}, debug() {} }, localStorage: ls, sessionStorage: ls, document: nothing('document'),
    navigator: { userAgent: 'node', language: 'en' }, fetch: (u) => { asked.push(String(u)); return new Promise(() => {}); }, performance: { now: () => Date.now() },
    location: { search: '?ap=YQM', hostname: 'localhost', href: 'http://localhost/fids.html?ap=YQM', pathname: '/fids.html', origin: 'http://localhost' },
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
    vm.runInContext(read('fids-current/js/' + f), ctx, { filename: f });
  }
  vm.runInContext('var __the = function (n) { return eval(n); };', ctx);
  ctx.ocBrain = { serverNow: () => clock.t };
  const the = (n) => ctx.__the(n);
  return { ctx, the, clock, asked };
}

// The phone (app.html adbToCard), lifted as tests/one-status-per-row lifts it.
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
const phoneMargin = new Function(appFn('nearestDayTs') + APP_CLAIM + appFn('claimAheadMs') + '; return claimAheadMs;')();
const ruled = (clock) => Object.assign({}, FS, { now: () => clock.t });

// A tiny KV and the route, as tests/live-landed.test.js drives it.
function fakeKv() {
  const m = new Map();
  return {
    m,
    async get(k, t) { const v = m.has(k) ? m.get(k) : null; const type = typeof t === 'string' ? t : t && t.type; return v != null && type === 'json' ? JSON.parse(v) : v; },
    async put(k, v) { m.set(k, String(v)); },
    async delete(k) { m.delete(k); },
  };
}
function net(handler) {
  const real = globalThis.fetch, realCaches = globalThis.caches;
  const asked = [];
  globalThis.caches = { default: { async match() { return undefined; }, async put() {} } };
  globalThis.fetch = async (u, init) => { const url = String(u && u.url ? u.url : u); asked.push(url); return handler(url, init); };
  return { asked, restore() { globalThis.fetch = real; globalThis.caches = realCaches; } };
}
const fresh = () => { W.yqmServeReset(); W.liveMoveReset(); W._yqmSeenMem.arrivals = null; W._yqmSeenMem.departures = null; };
const route = (env, p) => W.default.fetch(new Request('https://fids-proxy.example' + p), env, { waitUntil() {} });
const noSt = (r) => { const c = Object.assign({}, r); delete c._st; return c; };

// ════════════════════════════════════════════════════════════════════════
// 1. THE COPIES
function fnTokens(src, file, name) {
  const { toks } = tokenize(src, { file });
  const at = toks.findIndex((x, i) => x.t === 'id' && x.v === 'function' && toks[i + 1] && toks[i + 1].v === name);
  assert.ok(at >= 0, name + ' in ' + file);
  let i = toks.findIndex((x, j) => j > at && x.t === 'punc' && x.v === '{'), depth = 0;
  for (; i < toks.length; i++) {
    if (toks[i].t !== 'punc') continue;
    if (toks[i].v === '{' || toks[i].v === '${') depth++;
    else if (toks[i].v === '}' || toks[i].v === '}$') { depth--; if (depth === 0) break; }
  }
  return toks.slice(at, i + 1).map((x) => x.t + ' ' + JSON.stringify(x.v));
}
test('the worker reads Moncton rows with the functions the boards use, token for token', () => {
  for (const name of ['yqmTimeObj', 'yqmClockToMin', 'fidsNeutralWord', 'yqmStatus', 'yqmToAdbFlight', 'yqmWallS', 'yqmFoldTakeoffs']) {
    const page = fnTokens(ROUTER, 'feed-router.js', name), worker = fnTokens(WORKER, 'fids-proxy.js', name);
    assert.ok(page.length > 10, name);
    assert.deepEqual(worker, page, name + ': a change in feed-router.js is a change in fids-proxy.js, in the same commit');
  }
  // and the worker has one of each, run as the page runs them
  for (const name of ['yqmTimeObj', 'yqmToAdbFlight', 'yqmFoldTakeoffs', 'yqmWallS', 'yqmMonctonOffsetMin']) {
    assert.equal((WORKER.match(new RegExp('\\nfunction ' + name + '\\(', 'g')) || []).length, 1, name);
  }
  // the page passes the stamp on, as any other field it does not read
  const v = W.yqmToAdbFlight(Object.assign(row('AC1986', WALL(11, 0), 'OnTime'), { _st: { v: 1 } }), 'Arrival');
  assert.deepEqual(v._st, { v: 1 });
  assert.equal(W.yqmToAdbFlight(Object.assign(row('AC1986', WALL(11, 0), 'OnTime'), { _st: [1] }), 'Arrival')._st, undefined);
});

// 2. THE OFFSET
test('the worker reads the Moncton offset as a browser does, every hour of 2026 and 2027; no time zone data is null, never a guess', () => {
  const page = new Function('Intl', ROUTER.slice(ROUTER.indexOf('function yqmMonctonOffsetMin('), ROUTER.indexOf('function yqmTimeObj(')) + '; return yqmMonctonOffsetMin;')(Intl);
  const fmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Moncton', timeZoneName: 'shortOffset' });
  const browser = (t) => {
    const m = (fmt.formatToParts(new Date(t)).find((x) => x.type === 'timeZoneName') || {}).value.match(/GMT([+-])(\d{1,2})(?::?(\d{2}))?/);
    return (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] || 0));
  };
  let n = 0;
  for (let t = Date.UTC(2026, 0, 1); t < Date.UTC(2028, 0, 1); t += 3600000) {
    const want = browser(t);
    assert.equal(W.yqmMonctonOffsetMin(new Date(t)), want, new Date(t).toISOString());
    assert.equal(page(new Date(t)), want);
    n++;
  }
  assert.equal(n, 17520);
  // the switches: 2026-03-08 06:00Z (to ADT) and 2026-11-01 05:00Z (to AST)
  assert.equal(W.yqmMonctonOffsetMin(new Date(Date.UTC(2026, 2, 8, 5, 59))), -240);
  assert.equal(W.yqmMonctonOffsetMin(new Date(Date.UTC(2026, 2, 8, 6, 0))), -180);
  assert.equal(W.yqmMonctonOffsetMin(new Date(Date.UTC(2026, 10, 1, 4, 59))), -180);
  assert.equal(W.yqmMonctonOffsetMin(new Date(Date.UTC(2026, 10, 1, 5, 0))), -240);
  assert.equal(W.yqmMonctonOffsetMin(new Date(NaN)), null);
  assert.equal(W.yqmMonctonOffsetMin('2026-12-26'), null);
  // no time zone data: null on both sides, the page's -04:00 for a row, no wall clock for a note
  const real = Intl.DateTimeFormat.prototype.formatToParts;
  Intl.DateTimeFormat.prototype.formatToParts = function () { throw new Error('no time zone data'); };
  try {
    assert.equal(W.yqmMonctonOffsetMin(new Date(INST(12, 0))), null);
    assert.equal(page(new Date(INST(12, 0))), null);
    assert.equal(W.yqmTimeObj(WALL(12, 0)).local, '2026-12-26 12:00:00-04:00');
    assert.equal(W.yqmWallS(INST(12, 0) / 1000), null);
  } finally { Intl.DateTimeFormat.prototype.formatToParts = real; }
  assert.equal(W.yqmWallS(INST(12, 0) / 1000), WALL(12, 0));
});

// 3. THE ROUTE
test('the Moncton route stamps every row after the memory, our touchdown and our takeoff, and never rewrites a word or a time of the airport', async () => {
  fresh();
  const now = Date.now();
  const wall = W.yqmMonctonWallS(now);
  const due = wall - 600 - (wall % 60);
  const dep = [
    row('AC7995', due, 'Delayed until ' + W12(due + 480), due + 480, { airportCode: 'YUL' }),
    row('AC1983', due - 3600, 'Departed at ' + W12(due - 3500), due - 3500),
    row('AC659', due + 7200, 'OnTime', null, { airportCode: 'YUL' }),
  ];
  const arr = [
    row('AC1986', due, 'Delayed until ' + W12(due + 300), due + 300),
    row('AC646', due + 7200, 'OnTime'),
  ];
  let upstream = { departures: dep, arrivals: arr }, ok = true, site = 'ok';
  const up = Math.round((now - 2 * MIN) / 1000);
  const n = net((u) => {
    if (u === W.YQM_TAKEOFFS_URL) {
      return site === 'ok' ? new Response(JSON.stringify({ ap: 'YQM', now: Math.round(now / 1000), takeoffs: [{ cs: 'JZA7995', to: 'YUL', up }] }), { status: 200 })
        : new Response('down', { status: 503 });
    }
    const m = u.match(/^https:\/\/www\.cyqm\.ca\/wp-json\/ch-flight-data\/v1\/flights\/(arrivals|departures)$/);
    assert.ok(m, 'only cyqm.ca and the board site, faked: ' + u);
    return ok ? new Response(JSON.stringify(upstream[m[1]]), { status: 200 }) : new Response('blocked', { status: 403 });
  });
  try {
    const kv = fakeKv();
    kv.m.set('live:v1:YQM:arr', JSON.stringify({ v: 1, rows: { a: { fl: 'RV1986', cs: 'ROU1986', o: 'YYZ', d: 'YQM', up: Math.round((now - 4 * MIN) / 1000), dn: Math.round((now - 2 * MIN) / 1000), st: 0 } } }));
    const env = { FIDS_USERS: { async get() { return JSON.stringify({ username: 'admin' }); }, async put() {} }, FIDS_LIVE_FLIGHTS: kv };
    // departures: our takeoff, and the answer says the worker folded it
    const r1 = await route(env, '/yqm/flights/departures');
    assert.equal(r1.status, 200);
    assert.equal(r1.headers.get('X-Feed-Up'), 'rx');
    assert.equal(r1.headers.get('X-Feed-Stamped'), '3');
    assert.match(r1.headers.get('Access-Control-Expose-Headers'), /(^|, )X-Feed-Up(,|$)/, 'a page on another origin can read it');
    const d1 = await r1.json();
    assert.equal(d1[0].liveUp.cs, 'JZA7995');
    assert.equal(d1[0].liveUp.by, 'rx');
    for (let i = 0; i < dep.length; i++) {
      assert.equal(d1[i]._st.d, 'dep');
      const { _st, liveUp, ...rest } = d1[i];
      assert.deepEqual(rest, dep[i], 'the airport\'s own row, word for word and time for time');
    }
    const v0 = W.yqmToAdbFlight(d1[0], 'Departure');
    assert.equal(v0.status, 'departed', 'our takeoff, as the boards map it');
    assert.equal(d1[0]._st.w, 'departed');
    assert.notEqual(FS.servedCode(v0, 'dep', now), null, 'and the stamp fits the row the page maps');
    // arrivals: our touchdown
    const r2 = await route(env, '/yqm/flights/arrivals');
    assert.equal(r2.headers.get('X-Feed-Up'), null, 'the takeoffs are folded into the departures only');
    assert.equal(r2.headers.get('X-Feed-Live'), '1');
    const a1 = await r2.json();
    assert.equal(a1[0].liveDown.by, 'fr24');
    assert.equal(a1[0]._st.w, 'landed');
    for (let i = 0; i < arr.length; i++) { const { _st, liveDown, ...rest } = a1[i]; assert.deepEqual(rest, arr[i]); }
    // the next answer: cyqm.ca dropped AC1983, which it said had left; it comes back remembered, stamped at its own margin
    W.yqmServeReset();
    upstream = { departures: [dep[0], dep[2]], arrivals: arr };
    const r3 = await route(env, '/yqm/flights/departures');
    const d3 = await r3.json();
    assert.equal(r3.headers.get('X-Feed-Remembered'), '1');
    const rem = d3.find((r) => r.remembered === true);
    assert.equal(rem.flightId, 'AC1983');
    assert.equal(rem._st.w, 'departed');
    // refused: the board's last try takes the worker's copy, folded and stamped the same way
    W.yqmServeReset();
    ok = false;
    const r4 = await route(env, '/yqm/flights/departures');
    assert.equal(r4.status, 503);
    const r5 = await route(env, '/yqm/flights/departures?lastgood=1');
    assert.equal(r5.status, 200);
    assert.equal(r5.headers.get('X-Feed-Source'), 'yqm-cyqm-lastgood');
    assert.equal(r5.headers.get('X-Feed-Up'), 'rx');
    const d5 = await r5.json();
    assert.equal(d5[0].liveUp.cs, 'JZA7995');
    assert.ok(Number(r5.headers.get('X-Feed-Stamped')) >= 2);
    assert.ok(d5.every((r) => r._st && r._st.d === 'dep'));
    // the shared copies, the memory and every other store keep cyqm.ca's own text
    for (const [k, v] of kv.m) {
      if (k === 'live:v1:YQM:arr') continue;
      assert.ok(!/"_st"|liveUp|liveDown/.test(v), k + ' holds no stamp and no fold');
    }
    assert.ok(kv.m.has('fg:v1:YQM:cyqm:departures') && kv.m.has('fg:v1:YQM:cyqm:arrivals'));
    assert.ok(n.asked.every((u) => u.startsWith('https://www.cyqm.ca/') || u === W.YQM_TAKEOFFS_URL));
  } finally { n.restore(); fresh(); }
});

// 4. ONE ROW, ONE STATUS
// The rows the page maps from the stamped answer; the board, the phone and the
// Studio print the same code, and it is the rules of the board at every minute.
function stampedViews(B, seg, raw) {
  const dir = seg === 'arrivals' ? 'arr' : 'dep';
  const text = W.yqmStampText(seg, JSON.stringify(raw)).text;
  const direction = dir === 'dep' ? 'Departure' : 'Arrival';
  const sp = B.the('yqmSplitRemembered')(JSON.parse(text), direction);
  return { dir, list: Array.from(sp.list), kept: Array.from(sp.kept), rows: JSON.parse(text) };
}
// The word a Studio TV prints for a code: its own reading of a row that
// says that code, without the rules (studio-data.js readableStatus).
async function studioWords(seg, list, codeOf) {
  const rows = list.map((f) => Object.assign(clone(f), { status: codeOf(f) }));
  const out = {};
  for (const r of await Data.operationalReadOnlyAdapter(async () => ({ [seg]: rows }), { iata: 'YQM' }, {}).flights(seg)) out[String(r.flight).replace(/\s+/g, '')] = r.status;
  return out;
}
test('one Moncton row, one status: the board, the phone and the Studio print the stamp, and it is their own rules at every minute', async () => {
  W.yqmServeReset();
  const B = board();
  for (const [seg, raw] of [['arrivals', ARR()], ['departures', DEP()]]) {
    const { dir, list, kept } = stampedViews(B, seg, raw);
    assert.equal(list.length + kept.length, raw.length);
    assert.ok(list.every((f) => f._st) && kept.every((f) => f._st), 'every row the page maps carries its stamp');
    const mList = B.the('_adbClaimAheadMs')(list, dir), mKept = B.the('_adbClaimAheadMs')(kept, dir);
    // every minute over twelve hours of the day: the stamp is the rules of the board
    let checked = 0;
    for (let T = INST(4, 0); T <= INST(19, 0); T += MIN) {
      for (const [rows, m] of [[list, mList], [kept, mKept]]) {
        for (const f of rows) {
          const want = B.the('adbStatus')(f, dir, FS.schedTsOf(f, dir), T, m);
          assert.equal(FS.servedCode(f, dir, T), want, seg + ' ' + f.number + ' at ' + new Date(T).toISOString());
          checked++;
        }
      }
    }
    assert.ok(checked > 5000);
    // every 20 minutes: the board, the phone and the Studio print the same code
    const card = phoneCard({ FidsStatus: ruled(B.clock) });
    const pm = phoneMargin(list, dir);
    let onB = 0, onT = 0;
    for (let T = INST(4, 0); T <= INST(19, 0); T += 20 * MIN) {
      B.clock.t = T;
      const onBoard = {};
      for (const r of B.the('mapADB')({ [seg]: clone(list) }, dir)) onBoard[String(r.flight || r.number || '').replace(/\s+/g, '')] = String(r.status);
      const router = async () => ({ [seg]: clone(list) });
      const tv = await Data.operationalReadOnlyAdapter(router, { iata: 'YQM' }, { FidsStatus: ruled(B.clock) }).flights(seg);
      const onTv = {};
      for (const r of tv) onTv[String(r.flight).replace(/\s+/g, '')] = r.status;
      const said = await studioWords(seg, list, (f) => FS.servedCode(f, dir, T));
      for (const f of list) {
        const key = String(f.number).replace(/\s+/g, '');
        const code = FS.servedCode(f, dir, T);
        const c = card(clone(f), dir, pm, 'YQM', list);
        assert.equal(c && c.state, code, 'phone ' + key + ' at ' + new Date(T).toISOString());
        if (key in onBoard) { assert.equal(onBoard[key], code, 'board ' + key + ' at ' + new Date(T).toISOString()); onB++; }
        if (key in onTv && key in said) { assert.equal(onTv[key], said[key], 'Studio ' + key + ' at ' + new Date(T).toISOString()); onT++; }
      }
    }
    assert.ok(onB > 100 && onT > 100, seg + ': the board and the TV list the rows (' + onB + ', ' + onT + ')');
  }
  // the words this checks: a bare Arrived, Delayed until, Landed at our
  // touchdown, Departed at our takeoff, Cancelled, Final call, a gate closed
  const at = (seg, raw, num, T) => { const { dir, list, kept } = stampedViews(B, seg, raw); const f = list.concat(kept).find((x) => x.number.replace(/\s+/g, '') === num); return FS.servedCode(f, dir, T); };
  assert.equal(at('arrivals', ARR(), 'AC656', INST(12, 35)), 'landed', 'Landed at our touchdown');
  assert.equal(at('departures', DEP(), 'AC7995', INST(11, 40)), 'departed', 'Departed at our takeoff');
  assert.equal(at('departures', DEP(), 'AC659', INST(12, 0)), 'final');
  assert.equal(at('departures', DEP(), 'WS813', INST(12, 50)), 'gateclosed');
  assert.equal(at('arrivals', ARR(), 'PB923', INST(14, 0)), 'cancelled');
  assert.equal(at('arrivals', ARR(), 'WS3540', INST(14, 30)), 'delayed');
  assert.equal(at('arrivals', ARR(), 'PD2381', INST(10, 0)), 'arrived', 'a remembered row');
});

// 5. THE MARGINS
test('the margin is the margin of the rows the board lists; remembered rows are stamped at their own', () => {
  W.yqmServeReset();
  // eight remembered Arrived rows, every one timed, and a list with one bare Arrived
  const kept = [];
  for (let i = 0; i < 8; i++) kept.push(row('AC' + (600 + i), WALL(6, i * 5), 'Arrived at ' + W12(WALL(6, i * 5 + 3)), WALL(6, i * 5 + 3), { remembered: true }));
  const listed = [row('PD2293', WALL(13, 21), 'Arrived', null, { airlineCode: 'PD', airlineName: 'Porter' }), row('AC7894', WALL(17, 37), 'OnTime')];
  const out = JSON.parse(W.yqmStampText('arrivals', JSON.stringify(listed.concat(kept))).text);
  const views = out.map((r) => W.yqmToAdbFlight(r, 'Arrival'));
  const lv = views.filter((v, i) => !out[i].remembered), kv = views.filter((v, i) => out[i].remembered);
  assert.equal(FS.claimAheadMs(lv, 'arr'), FS.UNTIMED_MS, '(a) the listed rows: too few words for the timed margin');
  assert.equal(FS.claimAheadMs(kv, 'arr'), FS.TIMED_MS, '(b) the remembered rows: eight timed words');
  assert.equal(FS.claimAheadMs(lv.concat(kv), 'arr'), FS.TIMED_MS, '(c) the whole answer would read 20 minutes');
  // (d) a bare Arrived 40 minutes early reads Arrived on the board (90 minutes), and so does its stamp
  const B = board();
  const sp = B.the('yqmSplitRemembered')(out, 'Arrival');
  const pd = Array.from(sp.list).find((f) => f.number.replace(/\s+/g, '') === 'PD2293');
  const T = INST(12, 41);
  assert.equal(B.the('adbStatus')(pd, 'arr', FS.schedTsOf(pd, 'arr'), T, B.the('_adbClaimAheadMs')(Array.from(sp.list), 'arr')), 'arrived');
  assert.equal(FS.servedCode(pd, 'arr', T), 'arrived');
  // (e) the remembered rows at their own margin, as the board maps them on their own
  for (const f of Array.from(sp.kept)) {
    assert.equal(FS.servedCode(f, 'arr', T), B.the('adbStatus')(f, 'arr', FS.schedTsOf(f, 'arr'), T, B.the('_adbClaimAheadMs')(Array.from(sp.kept), 'arr')));
  }
  // what the worker reads is in the source: the listed rows, then the remembered
  assert.match(WORKER, /views\.forEach\(\(v, i\) => \{ if \(v\) \(rows\[i\]\.remembered === true \? kept : own\)\.push\(v\); \}\);/);
  assert.match(WORKER, /FidsStatus\.stamp\(views\[i\], dir, r\.remembered === true \? mKept : mOwn\)/);
});

// 6. THE PAGE MEMORY
test('a page that knows more than the answer keeps its own rules', () => {
  W.yqmServeReset();
  const B = board();
  const T = INST(12, 35);
  B.clock.t = T;
  // the page was given AC656's touchdown (and AC7995's takeoff); the next answers lack them
  B.the('yqmToAdbFlight')(ARR()[2], 'Arrival');
  B.the('yqmToAdbFlight')(DEP()[1], 'Departure');
  for (const [seg, raw, num, word] of [['arrivals', ARR(), 'AC656', 'landed'], ['departures', DEP(), 'AC7995', 'departed']]) {
    const bare = raw.map((r) => { const c = Object.assign({}, r); delete c.liveDown; delete c.liveUp; return c; });
    const { dir, list } = stampedViews(B, seg, bare);
    const f = list.find((x) => x.number.replace(/\s+/g, '') === num);
    assert.equal(f.status, word, 'the page maps the row with what it kept');
    assert.ok(f._st, 'the stamp of the answer is on it');
    assert.notEqual(f._st.w, word, 'made without what the page knows');
    assert.equal(FS.servedCode(f, dir, T), null, 'so it does not fit, and is refused');
    const shown = B.the('mapADB')({ [seg]: clone(list) }, dir).find((r) => String(r.flight || r.number || '').replace(/\s+/g, '') === num);
    assert.equal(shown && shown.status, word, 'the board says ' + word + ' by its own rules');
  }
});

// 7. WITHOUT FRESH NOTES
test('without fresh takeoff notes the worker says nothing and the page folds them itself', async () => {
  const now = Date.now();
  const wall = W.yqmMonctonWallS(now);
  const due = wall - 600 - (wall % 60);
  const dep = [row('AC7995', due, 'Delayed until ' + W12(due + 480), due + 480, { airportCode: 'YUL' })];
  const up = Math.round((now - 2 * MIN) / 1000);
  const notes = JSON.stringify({ ap: 'YQM', now: 0, takeoffs: [{ cs: 'JZA7995', to: 'YUL', up }] });
  const env = () => ({ FIDS_USERS: { async get() { return null; }, async put() {} }, FIDS_LIVE_FLIGHTS: fakeKv() });
  const cases = [
    ['a 503', () => new Response('down', { status: 503 })],
    ['a page of HTML', () => new Response('<html>busy</html>', { status: 200 })],
    ['another airport', () => new Response(JSON.stringify({ ap: 'YHZ', takeoffs: [] }), { status: 200 })],
    ['no list', () => new Response(JSON.stringify({ ap: 'YQM' }), { status: 200 })],
    ['no answer in time', () => new Promise(() => {})],
  ];
  for (const [label, answer] of cases) {
    fresh();
    const n = net((u) => (u === W.YQM_TAKEOFFS_URL ? answer() : new Response(JSON.stringify(dep), { status: 200 })));
    try {
      const t0 = Date.now();
      const r = await route(env(), '/yqm/flights/departures');
      assert.equal(r.status, 200, label);
      assert.equal(r.headers.get('X-Feed-Up'), null, label + ': no word, the page folds them');
      const d = await r.json();
      assert.equal(d[0].liveUp, undefined, label);
      assert.ok(d[0]._st, label + ': still stamped');
      assert.ok(Date.now() - t0 < 2000, label + ': the answer waits 800 ms at most for them');
    } finally { n.restore(); }
  }
  // notes kept from more than 60 s ago: folded, and no word (the page folds its own fresher ones)
  fresh();
  const n = net((u) => (u === W.YQM_TAKEOFFS_URL ? new Response(notes, { status: 200 }) : new Response(JSON.stringify(dep), { status: 200 })));
  try {
    assert.ok(await W.yqmTakeoffsLoad({}, Date.now() - 70000));
    globalThis.fetch = async (u) => (String(u) === W.YQM_TAKEOFFS_URL ? new Response('down', { status: 503 }) : new Response(JSON.stringify(dep), { status: 200 }));
    const r = await route(env(), '/yqm/flights/departures');
    assert.equal(r.headers.get('X-Feed-Up'), null);
    assert.equal((await r.json())[0].liveUp.cs, 'JZA7995', 'the kept notes still fold');
  } finally { n.restore(); fresh(); }
  // the page: the word skips its own fold, its absence keeps it (tests/feed-protection-client.test.js runs it)
  assert.match(ROUTER, /const rowsAll = \(direction === 'Departure' && !_upDone\) \? yqmFoldTakeoffs\(rowsFeed, await yqmTakeoffNotes\(\)\) : rowsFeed;/);
  assert.equal((ROUTER.match(/\/traffic\/YQM\/takeoffs/g) || []).length, 2, 'one request and its comment');
});

// 8. WHERE THE NOTES COME FROM
test('the notes come from the board site only, at most every 15 s, and the worker never reads the private bucket', async () => {
  fresh();
  assert.equal(W.YQM_TAKEOFFS_URL, 'https://fids.orionconnected.com/traffic/YQM/takeoffs');
  assert.doesNotMatch(WORKER, /FIDS_PRIVATE/);
  let mood = 'ok', calls = 0;
  const n = net((u) => {
    assert.equal(u, W.YQM_TAKEOFFS_URL);
    calls++;
    return mood === 'ok' ? new Response(JSON.stringify({ ap: 'YQM', now: 0, takeoffs: [{ cs: 'ACA1983', to: 'YYZ', up: 1 }] }), { status: 200 }) : new Response('down', { status: 503 });
  });
  try {
    const t = 1800000000000;
    // two asks at once share one request
    const [a, b] = await Promise.all([W.yqmTakeoffsLoad({}, t), W.yqmTakeoffsLoad({}, t)]);
    assert.equal(calls, 1);
    assert.equal(a, b);
    assert.equal(a.at, t);
    assert.equal(a.list.length, 1);
    // within 15 s: the same read
    assert.equal(await W.yqmTakeoffsLoad({}, t + 14000), a);
    assert.equal(calls, 1);
    // past it, the site fails: the last good read, with its own time, up to 10 minutes
    mood = 'down';
    assert.equal(await W.yqmTakeoffsLoad({}, t + 16000), a);
    assert.equal(calls, 2);
    // a failed read is not asked again for 15 s
    assert.equal(await W.yqmTakeoffsLoad({}, t + 20000), a);
    assert.equal(calls, 2);
    assert.equal(await W.yqmTakeoffsLoad({}, t + 32000), a);
    assert.equal(calls, 3);
    // past 10 minutes, nothing
    assert.equal(await W.yqmTakeoffsLoad({}, t + 11 * MIN), null);
  } finally { n.restore(); fresh(); }
  // two route calls at once: one request to the site, and both answers say rx
  const now = Date.now();
  const wall = W.yqmMonctonWallS(now);
  const due = wall - 600 - (wall % 60);
  const dep = [row('AC7995', due, 'Delayed until ' + W12(due + 480), due + 480, { airportCode: 'YUL' })];
  let site = 0;
  const n2 = net((u) => {
    if (u === W.YQM_TAKEOFFS_URL) { site++; return new Response(JSON.stringify({ ap: 'YQM', now: 0, takeoffs: [{ cs: 'JZA7995', to: 'YUL', up: Math.round((now - 2 * MIN) / 1000) }] }), { status: 200 }); }
    return new Response(JSON.stringify(dep), { status: 200 });
  });
  try {
    const env = { FIDS_USERS: { async get() { return null; }, async put() {} }, FIDS_LIVE_FLIGHTS: fakeKv() };
    const [r1, r2] = await Promise.all([route(env, '/yqm/flights/departures'), route(env, '/yqm/flights/departures')]);
    assert.equal(site, 1);
    assert.equal(r1.headers.get('X-Feed-Up'), 'rx');
    assert.equal(r2.headers.get('X-Feed-Up'), 'rx');
  } finally { n2.restore(); fresh(); }
});

// 9. CYQM.CA, AT MOST TWICE A MINUTE PER ISOLATE
test('cyqm.ca is asked at most once per 30 s per direction for a good answer; a refusal or an empty list is asked again at once', async () => {
  fresh();
  let mood = 'ok', calls = 0;
  const rows = JSON.stringify([row('AC1986', WALL(11, 0), 'OnTime')]);
  const n = net(() => { calls++; return mood === 'ok' ? new Response(rows, { status: 200 }) : mood === 'empty' ? new Response('[]', { status: 200 }) : new Response('blocked', { status: 403 }); });
  try {
    assert.equal(await W.yqmCyqmText('arrivals'), rows);
    assert.equal(await W.yqmCyqmText('arrivals'), rows);
    assert.equal(calls, 1, 'the second ask within 30 s is answered from this isolate');
    await W.yqmCyqmText('departures');
    assert.equal(calls, 2, 'each direction on its own');
    fresh(); mood = 'blocked';
    assert.equal(await W.yqmCyqmText('arrivals'), null);
    assert.equal(await W.yqmCyqmText('arrivals', true), null);
    assert.equal(calls, 4, 'a refusal is asked again at once, by the last try too');
    mood = 'empty';
    await W.yqmCyqmText('arrivals'); await W.yqmCyqmText('arrivals');
    assert.equal(calls, 6, 'an empty list too');
  } finally { n.restore(); fresh(); }
  assert.match(WORKER, /const YQM_CYQM_MEMO_MS = 30000;/);
  assert.match(WORKER, /_feedResetMemory[\s\S]{0,400}_yqmCyqmMem/);
});

// 9b. A SITE THAT TAKES THE QUESTION AND NEVER ANSWERS (v24320)
test('cyqm.ca hangs: given up after ten seconds, before the answer or in the middle of it, and the last try has the last good list at once', async () => {
  fresh();
  const rows = JSON.stringify([row('AC1986', WALL(11, 0), 'OnTime')]);
  let mood = 'ok', calls = 0;
  const limits = [], limit = AbortSignal.timeout;
  // (ten seconds are twenty milliseconds here; what was asked for is kept)
  AbortSignal.timeout = (ms) => { limits.push(ms); const stop = new AbortController(); setTimeout(() => stop.abort(new Error('time')), 20); return stop.signal; };
  const n = net((url, init) => {
    if (!/cyqm\.ca/.test(url)) return new Response('', { status: 404 });
    calls++;
    if (mood === 'ok') return new Response(rows, { status: 200 });
    if (mood === 'stalls') return new Response(new ReadableStream({ start(body) { body.enqueue(new TextEncoder().encode(rows.slice(0, 30))); init.signal.addEventListener('abort', () => body.error(init.signal.reason)); } }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    return new Promise((yes, no) => { init.signal.addEventListener('abort', () => no(init.signal.reason)); });
  });
  const real = Date.now;
  try {
    const env = { FIDS_USERS: { async get() { return null; }, async put() {} }, FIDS_LIVE_FLIGHTS: fakeKv() };
    assert.equal((await route(env, '/yqm/flights/arrivals')).status, 200);
    assert.equal(calls, 1);
    mood = 'hangs';
    let at = real() + 31000;
    Date.now = () => at;
    assert.equal((await route(env, '/yqm/flights/arrivals')).status, 503, 'no answer is no list');
    assert.equal(calls, 2);
    assert.ok(limits.length && limits.every((ms) => ms === 10000), 'ten seconds: ' + limits);
    assert.equal((await route(env, '/yqm/flights/arrivals')).status, 503);
    assert.equal(calls, 3, 'a try that cannot take the copy asks it again');
    const last = await route(env, '/yqm/flights/arrivals?lastgood=1');
    assert.equal(calls, 3, 'the last one does not wait for it');
    assert.equal(last.status, 200);
    assert.equal(last.headers.get('X-Feed-State'), 'stale');
    assert.match(await last.text(), /AC1986/);
    assert.equal(await W.yqmCyqmText('departures', true), null);
    assert.equal(calls, 4, 'each direction on its own');
    at += 20001; mood = 'ok';
    assert.equal(await W.yqmCyqmText('arrivals', true), rows, 'asked again twenty seconds on');
    assert.equal(calls, 5);
    // the headers come and the body never ends: no list, and never an empty one over the good one
    at += 200000; mood = 'stalls';
    const cut = await route(env, '/yqm/flights/arrivals');
    assert.deepEqual([cut.status, calls], [503, 6], 'half an answer is no list');
    const kept = await route(env, '/yqm/flights/arrivals?lastgood=1');
    assert.equal(calls, 6); assert.equal(kept.headers.get('X-Feed-State'), 'stale'); assert.match(await kept.text(), /AC1986/);
    // one stalled connection, and the site is well: the next screen has the live list
    mood = 'ok'; const next = await route(env, '/yqm/flights/arrivals');
    assert.deepEqual([next.status, next.headers.get('X-Feed-State'), calls], [200, 'live', 7]);
  } finally { Date.now = real; AbortSignal.timeout = limit; n.restore(); fresh(); }
});

// 10. NO CLOCK IN THE STAMP
test('the stamped answer is the same text at two moments', () => {
  const text = JSON.stringify(ARR());
  W.yqmServeReset();
  const a = W.yqmStampText('arrivals', text);
  W.yqmServeReset();
  const real = Date.now;
  Date.now = () => real() + 7 * 3600000;
  let b;
  try { b = W.yqmStampText('arrivals', text); } finally { Date.now = real; }
  assert.equal(a.text, b.text);
  assert.equal(a.n, ARR().length);
  // and what is not a list of rows is handed back as it came
  assert.deepEqual(W.yqmStampText('arrivals', '{"x":1}'), { text: '{"x":1}', n: 0 });
  assert.deepEqual(W.yqmStampText('arrivals', 'not json'), { text: 'not json', n: 0 });
  assert.deepEqual(W.yqmStampText('other', text), { text, n: 0 });
});

// 11. THE BRAIN
test('the Moncton brain moves when a fold the screens print moves, and only then', async () => {
  fresh();
  const now0 = Date.now();
  const wall = W.yqmMonctonWallS(now0);
  const due = wall - 600 - (wall % 60);
  const arr = [row('AC1986', due, 'Delayed until ' + W12(due + 300), due + 300), row('AC646', due + 7200, 'OnTime')];
  const dep = [row('AC7995', due, 'Delayed until ' + W12(due + 480), due + 480, { airportCode: 'YUL' })];
  const live = fakeKv();
  const copy = (k, rows, h) => live.m.set('fg:v1:YQM:cyqm:' + k, JSON.stringify({ v: 1, at: now0, h, n: rows.length, p: JSON.stringify(rows) }));
  copy('arrivals', arr, 'a1'); copy('departures', dep, 'd1');
  const users = fakeKv();
  users.m.set('screens', JSON.stringify({ v: 1, screens: {} }));
  const env = { FIDS_USERS: users, FIDS_LIVE_FLIGHTS: live };
  let notes = [], siteUp = true;
  const n = net((u) => {
    assert.equal(u, W.YQM_TAKEOFFS_URL, 'the brain asks nothing else');
    return siteUp ? new Response(JSON.stringify({ ap: 'YQM', now: 0, takeoffs: notes }), { status: 200 }) : new Response('down', { status: 503 });
  });
  const note = (dn, st, lat) => ({ v: 1, rows: { a: { fl: 'RV1986', cs: 'ROU1986', o: 'YYZ', d: 'YQM', up: Math.round((dn - 40 * MIN) / 1000), dn: Math.round(dn / 1000), st, lat } } });
  const read = async (t) => { W.liveMoveReset(); return (await W.brainRead(env, 'YQM', t)).flights; };
  try {
    let t = now0;
    const h0 = await read(t);
    assert.equal(typeof h0, 'string');
    // a copy that changes moves nothing; a takeoff note for no row moves nothing
    copy('arrivals', arr.concat([row('AC648', due + 9000, 'OnTime')]), 'a2');
    notes = [{ cs: 'ACA1', to: 'YYZ', up: Math.round((t - MIN) / 1000) }];
    t += 20000; assert.equal(await read(t), h0);
    // a touchdown: nothing until it has been seen 105 s (the route's note memo and its edge copy), then one move
    live.m.set('live:v1:YQM:arr', JSON.stringify(note(t - MIN, 0, 46.1)));
    t += 30000; assert.equal(await read(t), h0, 'seen, not yet counted');
    t += 60000; assert.equal(await read(t), h0);
    t += 50000; const h1 = await read(t);
    assert.notEqual(h1, h0, 'counted 105 s after it was first seen');
    // the note moves on the stand map (a position only): nothing
    live.m.set('live:v1:YQM:arr', JSON.stringify(note(t - 3 * MIN - 20000, 0, 46.2)));
    t += 30000; assert.equal(await read(t), h1);
    // the note says it stopped on a stand: one more move after its wait
    live.m.set('live:v1:YQM:arr', JSON.stringify(note(t - 3 * MIN - 50000, Math.round(t / 1000), 46.2)));
    t += 30000; assert.equal(await read(t), h1);
    t += 110000; const h2 = await read(t);
    assert.notEqual(h2, h1, 'the stand');
    // a takeoff: counted 45 s after it was first seen
    notes = [{ cs: 'JZA7995', to: 'YUL', up: Math.round((t - 2 * MIN) / 1000) }];
    t += 20000; assert.equal(await read(t), h2);
    t += 30000; assert.equal(await read(t), h2, 'seen 30 s');
    t += 20000; const h3 = await read(t);
    assert.notEqual(h3, h2, 'the takeoff');
    // the site fails, the note store fails, a note ages out: the mark never goes back
    siteUp = false;
    t += 30000; assert.equal(await read(t), h3);
    live.m.delete('live:v1:YQM:arr');
    t += 30000; assert.equal(await read(t), h3);
    notes = []; siteUp = true;
    t += 30000; assert.equal(await read(t), h3);
    // a brain that starts again: what it first sees is known, nothing moves after
    W.yqmServeReset();
    live.m.set('live:v1:YQM:arr', JSON.stringify(note(t - 10 * MIN, Math.round((t - 8 * MIN) / 1000), 46.2)));
    notes = [{ cs: 'JZA7995', to: 'YUL', up: Math.round((t - 12 * MIN) / 1000) }];
    t += 30000; const r0 = await read(t);
    t += 200000; assert.equal(await read(t), r0, 'a start takes what it sees as known');
  } finally { n.restore(); fresh(); }
  // the other airports read as before: the tuples of their copies
  for (const ap of ['YHZ', 'YUL', 'MCO']) {
    const kv = fakeKv();
    const keys = W.brainFlightKeys(ap);
    assert.equal(keys.length, 2, ap);
    kv.m.set(keys[0], JSON.stringify({ v: 1, at: 5, h: 'x', n: 3, p: '[]' }));
    const old = brainHash(JSON.stringify([['x', 3, 0], null]));
    assert.equal((await W.brainRead({ FIDS_LIVE_FLIGHTS: kv }, ap, 0)).flights, old, ap);
  }
});

// 12. THE PHONE
test('the phone reads a row local first, as the rules do, and every adapter writes local with its offset or the utc itself', () => {
  const at = APP.indexOf('const _lt=(t)=>');
  assert.ok(at > 0);
  const block = APP.slice(at, APP.indexOf('const _upd=', at) + 200);
  assert.match(block, /const sc=_ls\(here\.scheduledTime\);/);
  assert.match(block, /const rv=_lt\(here\.revisedTime\);/);
  assert.match(block, /const _act=_lt\(here\.runwayTime\);/);
  assert.match(block, /const _upd=_act\|\|_lt\(here\.predictedTime\)\|\|rv;/);
  const _lt = (t) => (t && (t.local || t.utc)) || '';
  const _ls = new Function('return ' + APP.match(/const _ls=(\(t\)=>[^\n]*);\n/)[1])();
  const ms = (s) => Date.parse(String(s).replace(' ', 'T'));
  // Moncton: the wall clock with its offset, the same instant as the utc
  for (const ts of [WALL(12, 0), Date.UTC(2026, 6, 10, 10, 42) / 1000]) {
    const o = W.yqmTimeObj(ts);
    assert.equal(ms(_lt(o)), ms(o.utc), o.local);
    assert.equal(ms(_ls(o)), ms(o.utc));
  }
  // a local time with no offset: the schedule reads the utc one, as schedTsOf does
  const bare = { local: '2026-12-26 12:00', utc: '2026-12-26 16:00Z' };
  assert.equal(_ls(bare), bare.utc);
  assert.equal(FS.schedTsOf({ departure: { scheduledTime: bare } }, 'dep'), ms(bare.utc));
  assert.equal(_ls({ local: '2026-12-26 12:00-04:00', utc: '2026-12-26 16:00Z' }), '2026-12-26 12:00-04:00');
  assert.equal(_ls({ utc: '2026-12-26 16:00Z' }), '2026-12-26 16:00Z');
  // the other adapters of the page write the local time with its offset, or the utc itself
  for (const name of ['tpaTimeObj', 'miaTimeShape']) {
    const i = ROUTER.indexOf('function ' + name + '(');
    if (i < 0) continue;
    const body = ROUTER.slice(i, ROUTER.indexOf('\nfunction ', i + 10));
    assert.match(body, /local/, name);
  }
});

// THE PUSH ON THE PHONE
test('the phone takes the aircraft of a push record only, read with the times a push writes', () => {
  const H = new Function(appFn('adbTs') + appFn('_hookAircraft') + '; return _hookAircraft;')();
  const now = Date.UTC(2026, 8, 4, 9, 0);
  const rowOf = (n, extra) => Object.assign({ number: n, status: 'Delayed', departure: { scheduledTime: { utc: '2026-09-04 08:30+00:00', local: '2026-09-04 05:30-03:00' } } }, extra || {});
  const rec = (n, ac, rcv) => ({ received_at: new Date(rcv || now - 10 * MIN).toISOString(), flight: { number: n, status: 6, departure: { scheduledTime: { utc: '2026-09-04 08:30Z' } }, aircraft: ac } });
  const out = H([rowOf('AC 7995'), rowOf('PD2374', { aircraft: { reg: 'C-GKQE' } })], [rec('AC7995', { reg: 'C-FJZS', modeS: 'c05b5a', model: 'DHC-8-400' }), rec('PD 2374', { reg: 'C-OTHR', model: 'DHC-8-400' })], now, 'dep');
  assert.deepEqual(out[0].aircraft, { reg: 'C-FJZS', modeS: 'C05B5A', model: 'DHC-8-400' });
  assert.equal(out[0].status, 'Delayed', 'never its status');
  assert.deepEqual(out[1].aircraft, { reg: 'C-GKQE', model: 'DHC-8-400' }, 'a field the row has stays');
  // older than 90 minutes: nothing
  assert.equal(H([rowOf('AC7995')], [rec('AC7995', { reg: 'C-FJZS' }, now - 91 * MIN)], now, 'dep')[0].aircraft, undefined);
  // the newest of two records of the flight
  const two = H([rowOf('AC7995')], [rec('AC7995', { reg: 'C-OLD1' }, now - 50 * MIN), rec('AC7995', { reg: 'C-NEW1' }, now - 5 * MIN)], now, 'dep');
  assert.equal(two[0].aircraft.reg, 'C-NEW1');
  // the status enum and the key that replaced rows are gone
  assert.doesNotMatch(APP, /WH_STATUS_ENUM|_rawKey/);
});
