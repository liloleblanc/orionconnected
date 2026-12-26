// v24295 — ONE STATUS AT THE AIRPORTS OWN LISTS (step 3b, part 3 of ONE
// BRAIN, MANY STATIONS).
//
// Since v24292 the worker stamps the rows of the lists it shares with the
// rules of every screen (js/flight-status.js), and since v24294 Moncton. Now
// the airports with a route of their own: Toronto (its code path only: its
// feed refuses our reader, so it is tested here from captures), Montreal-
// Trudeau, Saint-Hubert, Billy Bishop, LaGuardia, JFK and Newark, inside
// feedGuard (workers/fids-proxy.js statusStampPayload, ownRouteStampRows),
// and Miami where the board site answers /miafids (worker-entry.js,
// miaStampList). The worker reads each row with token-for-token copies of the
// page adapters (fids-current/js/feed-router.js) and builds each list as the
// page builds it (OWN_ROUTE_VIEWS); the adapters pass the stamp on. A stamp
// that does not fit the row the page maps is refused, and each screen then
// uses its own rules.
//
// Here: the copies are the page's own, and so is the way each list is built;
// the Eastern offset with no Intl of the worker's own; every capture, stamped
// in UTC and read in two other zones, prints the rules of the boards at every
// step; rows no capture has; the shared copy, its hash and the last good list;
// the routes hand the airport on; Miami's route and its memo; the adapters
// pass the stamp on; the board, the phone and the Studio print it and fall
// back; an old page; no new Intl.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import * as W from '../workers/fids-proxy.js';

const require = createRequire(import.meta.url);
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const { tokenize } = require('./i18n/tok.js');
const FS = require('../fids-current/js/flight-status.js');
const Data = require('../fids-current/js/studio-data.js');
const WORKER = read('workers/fids-proxy.js');
const ROUTER = read('fids-current/js/feed-router.js');
const ENTRY = read('worker-entry.js');
const APP = read('fids-current/app.html');
const MIN = 60000, HOUR = 3600000;
const clone = (x) => JSON.parse(JSON.stringify(x));
const fx = (f) => JSON.parse(read('tests/fixtures/' + f));
const DIRW = { dep: 'Departure', arr: 'Arrival' };
const ST_LINE = "...(f._st && typeof f._st === 'object' && !Array.isArray(f._st) ? { _st: f._st } : {})";
const miaParseFlights = new Function(ENTRY.slice(ENTRY.indexOf('const MIA_FIELDS = ['), ENTRY.indexOf('// v24027')) + '; return miaParseFlights;')();

// ── tokens ────────────────────────────────────────────────────────────────
const TOKS = new Map();
const toksOf = (src, file) => { if (!TOKS.has(src)) TOKS.set(src, tokenize(src, { file }).toks); return TOKS.get(src); };
const show = (x) => x.t + ' ' + JSON.stringify(x.v);
function fnRange(src, file, name) {
  const toks = toksOf(src, file);
  const at = toks.findIndex((x, i) => x.t === 'id' && x.v === 'function' && toks[i + 1] && toks[i + 1].v === name);
  assert.ok(at >= 0, name + ' in ' + file);
  let i = toks.findIndex((x, j) => j > at && x.t === 'punc' && x.v === '{'), depth = 0;
  for (; i < toks.length; i++) {
    if (toks[i].t !== 'punc') continue;
    if (toks[i].v === '{' || toks[i].v === '${') depth++;
    else if (toks[i].v === '}' || toks[i].v === '}$') { depth--; if (depth === 0) break; }
  }
  return { toks, at, end: i };
}
const fnTokens = (src, file, name) => { const r = fnRange(src, file, name); return r.toks.slice(r.at, r.end + 1).map(show); };
const fnText = (src, file, name) => { const r = fnRange(src, file, name); return src.slice(r.toks[r.at].s, r.toks[r.end].e); };
function constTokens(src, file, name) {
  const toks = toksOf(src, file);
  const at = toks.findIndex((x, i) => x.t === 'id' && x.v === 'const' && toks[i + 1] && toks[i + 1].v === name);
  assert.ok(at >= 0, name + ' in ' + file);
  const end = toks.findIndex((x, j) => j > at && x.t === 'punc' && x.v === ';');
  return toks.slice(at, end + 1).map(show);
}
// The tokens of a piece of code, its console lines left out: a log line is
// no part of how a list is built.
function codeTokens(text) {
  const toks = tokenize(text, { file: 'piece.js' }).toks;
  const out = [];
  for (let i = 0; i < toks.length; i++) {
    if (toks[i].t === 'id' && toks[i].v === 'console') {
      for (let depth = 0; i < toks.length; i++) {
        const v = toks[i].t === 'punc' ? toks[i].v : null;
        if (v === '(') depth++;
        else if (v === ')') depth--;
        else if (v === ';' && depth === 0) break;
      }
      continue;
    }
    out.push(show(toks[i]));
  }
  return out;
}

// ── the page: feed-router.js in a sandbox, its own _adbFetchRaw on a body ──
function page(src) {
  const ctx = {
    window: {}, console: { log() {}, warn() {}, error() {}, info() {} },
    localStorage: { getItem() { return null; }, setItem() {}, removeItem() {} },
    document: { getElementById() { return null; } }, setTimeout, clearTimeout, Date, Intl, URL, fetch: null
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(src + '\n;globalThis.__the = function (n) { return eval(n); };', ctx, { filename: 'feed-router.js' });
  const list = async (code, dir, body) => {
    const text = JSON.stringify(body);
    ctx.fetch = async () => ({ ok: true, status: 200, headers: { get() { return null; } }, json: async () => JSON.parse(text), text: async () => text });
    const out = await ctx.__the('_adbFetchRaw')(code, DIRW[dir]);
    return Array.from((out && (dir === 'dep' ? out.departures : out.arrivals)) || []);
  };
  return { ctx, the: (n) => ctx.__the(n), list };
}
const PAGE = page(ROUTER);

// ── time zones: the worker runs in UTC; a screen anywhere ────────────────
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

// ════════════════════════════════════════════════════════════════════════
// 1. THE COPIES
const COPIED = ['fidsNeutralWord', 'tpaTimeObj', 'yyzIataFromId2', 'yyzStatus', 'yyzToAdbFlight', 'yulStatus', 'yulAirlineIata',
  'yulGroupKey', 'yulOperatorEvidence', 'yulToAdbFlight', 'yhuStatus', 'yhuToAdbFlight', 'ytzStatus', 'ytzToAdbFlight',
  'fidsOperatorRanker', 'panynjStatus', 'panynjTimeObj', 'panynjToAdbFlight', 'miaTimeShape', 'miaStatus', 'miaToAdbFlight'];
const CONSTS = ['YUL_OPERATOR_CODES', 'YTZ_CITY_IATA', 'PANYNJ_HOME', 'MIA_DELAY_MIN'];
const PICK_FROM = 'const _numOf = (f) => parseInt(f.flightNumber, 10) || 1e9;';
const PICK_TO = 'const list = kept.map(f => panynjToAdbFlight(f, direction, iata))';
test('the worker reads the rows of the own lists with the functions the boards use, token for token', () => {
  for (const name of COPIED) {
    const p = fnTokens(ROUTER, 'feed-router.js', name), w = fnTokens(WORKER, 'fids-proxy.js', name);
    assert.ok(p.length > 10, name);
    assert.deepEqual(w, p, name + ': a change in feed-router.js is a change in fids-proxy.js, in the same commit');
    assert.equal((WORKER.match(new RegExp('\\nfunction ' + name + '\\(', 'g')) || []).length, 1, name + ': one of it in the worker');
  }
  for (const name of CONSTS) {
    assert.deepEqual(constTokens(WORKER, 'fids-proxy.js', name), constTokens(ROUTER, 'feed-router.js', name),
      name + ': a change in feed-router.js is a change in fids-proxy.js, in the same commit');
  }
  // the operator pick of the New York lists: the page block, as a function
  const a = ROUTER.indexOf(PICK_FROM), b = ROUTER.indexOf(PICK_TO);
  assert.ok(a > 0 && b > a, 'the pick of the page');
  const pageFn = tokenize('function panynjOperatorPick(rows, wantDep) {\n' + ROUTER.slice(a, b) + '\nreturn kept;\n}', { file: 'pick.js' }).toks.map(show);
  assert.deepEqual(fnTokens(WORKER, 'fids-proxy.js', 'panynjOperatorPick'), pageFn,
    'the operator pick of _adbFetchRaw is panynjOperatorPick in fids-proxy.js: a change there, in the same commit');
  // every adapter passes the stamp on, on both sides
  for (const name of ['yyzToAdbFlight', 'yulToAdbFlight', 'yhuToAdbFlight', 'ytzToAdbFlight', 'panynjToAdbFlight', 'miaToAdbFlight']) {
    assert.ok(fnText(ROUTER, 'feed-router.js', name).includes(ST_LINE), name + ' passes _st on');
  }
});

// 2. HOW EACH LIST IS BUILT
// The page builds each own list in _adbFetchRaw; the worker builds the same
// list in OWN_ROUTE_VIEWS to stamp it, and takes the margin over it. Both are
// held here to a copy, so that neither changes alone: a list built another
// way would carry stamps at another margin, which no screen refuses.
const PAGE_LISTS = {
  MIA: `const rows = Array.isArray(j && j.list) ? j.list : [];
        const list = rows.map(f => miaToAdbFlight(f, direction)).filter(Boolean);
        if (list.length) return wantDep ? { departures: list } : { arrivals: list };`,
  YYZ: `const rows = Array.isArray(j && j.list) ? j.list : [];
    const list = rows
      .filter(f => (String(f.type || '').toUpperCase() === 'DEP') === wantDep)
      .map(yyzToAdbFlight).filter(Boolean);
    return wantDep ? { departures: list } : { arrivals: list };`,
  YUL: `const rows = Array.isArray(j && j.list) ? j.list : [];
    const opEv = yulOperatorEvidence(rows);
    const list = rows
      .filter(f => (String(f.ArrivalOrDeparture || '').toUpperCase() !== 'A') === wantDep)
      .map(f => yulToAdbFlight(f, opEv)).filter(Boolean);
    return wantDep ? { departures: list } : { arrivals: list };`,
  YHU: `const rows = Array.isArray(j && j.list) ? j.list : [];
    const list = rows
      .filter(f => (String(((f || {}).flightId || {}).flightKind || '').toLowerCase() !== 'arrival') === wantDep)
      .map(yhuToAdbFlight).filter(Boolean);
    return wantDep ? { departures: list } : { arrivals: list };`,
  YTZ: `const rows = Array.isArray(j && j.list) ? j.list : [];
    const list = rows.map(ytzToAdbFlight).filter(Boolean);
    return wantDep ? { departures: list } : { arrivals: list };`,
  PANYNJ: `const rows = Array.isArray(j && j.list) ? j.list : [];
        const list = kept.map(f => panynjToAdbFlight(f, direction, iata)).filter(Boolean);
        if (list.length || iata !== 'JFK') return wantDep ? { departures: list } : { arrivals: list };`
};
const WORKER_VIEWS = `const OWN_ROUTE_VIEWS = {
  YYZ: (rows, wantDep) => rows.filter((f) => (String(f.type || "").toUpperCase() === "DEP") === wantDep).map((f) => [f, yyzToAdbFlight(f)]),
  YUL: (rows, wantDep) => {
    const opEv = yulOperatorEvidence(rows);
    return rows.filter((f) => (String(f.ArrivalOrDeparture || "").toUpperCase() !== "A") === wantDep).map((f) => [f, yulToAdbFlight(f, opEv)]);
  },
  YHU: (rows, wantDep) => rows.filter((f) => (String(((f || {}).flightId || {}).flightKind || "").toLowerCase() !== "arrival") === wantDep).map((f) => [f, yhuToAdbFlight(f)]),
  YTZ: (rows) => rows.map((f) => [f, ytzToAdbFlight(f)]),
  LGA: (rows, wantDep, code) => panynjOperatorPick(rows, wantDep).map((f) => [f, panynjToAdbFlight(f, wantDep ? "Departure" : "Arrival", code)]),
  JFK: (rows, wantDep, code) => panynjOperatorPick(rows, wantDep).map((f) => [f, panynjToAdbFlight(f, wantDep ? "Departure" : "Arrival", code)]),
  EWR: (rows, wantDep, code) => panynjOperatorPick(rows, wantDep).map((f) => [f, panynjToAdbFlight(f, wantDep ? "Departure" : "Arrival", code)]),
  MIA: (rows, wantDep) => rows.map((f) => [f, miaToAdbFlight(f, wantDep ? "Departure" : "Arrival")])
};`;
const BRANCH = {
  MIA: "if (iata === 'MIA') {", YYZ: "if (iata === 'YYZ') {", YUL: "if (iata === 'YUL') {", YHU: "if (iata === 'YHU') {",
  YTZ: "if (iata === 'YTZ') {", PANYNJ: "if (iata === 'LGA' || iata === 'JFK' || iata === 'EWR') {"
};
const LIST_END = {
  MIA: 'if (list.length) return wantDep ? { departures: list } : { arrivals: list };',
  PANYNJ: "if (list.length || iata !== 'JFK') return wantDep ? { departures: list } : { arrivals: list };"
};
test('each own list is built by the worker exactly as _adbFetchRaw builds it on the page', () => {
  const body = fnText(ROUTER, 'feed-router.js', '_adbFetchRaw');
  const ROWS = 'const rows = Array.isArray(j && j.list) ? j.list : [];';
  for (const [code, want] of Object.entries(PAGE_LISTS)) {
    const at = body.indexOf(BRANCH[code]);
    assert.ok(at >= 0, code + ': its branch of _adbFetchRaw');
    const from = body.indexOf(ROWS, at);
    const endMark = LIST_END[code] || 'return wantDep ? { departures: list } : { arrivals: list };';
    const to = body.indexOf(endMark, from);
    assert.ok(from > at && to > from, code + ': how the branch builds its list (' + endMark + ')');
    let piece = body.slice(from, to + endMark.length);
    if (code === 'PANYNJ') piece = piece.slice(0, piece.indexOf(PICK_FROM)) + piece.slice(piece.indexOf(PICK_TO));
    assert.deepEqual(codeTokens(piece), codeTokens(want),
      code + ': a change in how _adbFetchRaw builds a list is a change in OWN_ROUTE_VIEWS (workers/fids-proxy.js), in the same commit');
    // the direction word of the branch: what every caller passes
    const head = body.slice(at, from);
    assert.equal((head.match(/const wantDep = direction === 'Departure';/g) || []).length, 1, code + ': wantDep');
    assert.equal((head.match(/wantDep =/g) || []).length, 1, code + ': wantDep is set once');
  }
  const w0 = WORKER.indexOf('const OWN_ROUTE_VIEWS = {');
  assert.ok(w0 > 0);
  assert.deepEqual(codeTokens(WORKER.slice(w0, WORKER.indexOf('\n};', w0) + 3)), codeTokens(WORKER_VIEWS),
    'a change in OWN_ROUTE_VIEWS is a change in how _adbFetchRaw builds a list (feed-router.js), in the same commit');
  // the readers are the own routes of the protection, and Miami
  const own = WORKER.slice(WORKER.indexOf('const FEED_OWN_ROUTES = {'), WORKER.indexOf('\n};', WORKER.indexOf('const FEED_OWN_ROUTES = {')));
  const ownCodes = [...own.matchAll(/^ {2}([A-Z]{3}):/gm)].map((m) => m[1]);
  assert.deepEqual(ownCodes.filter((c) => c !== 'MCO').concat('MIA').sort(), ['EWR', 'JFK', 'LGA', 'MIA', 'YHU', 'YTZ', 'YUL', 'YYZ'],
    'an own route the worker cannot read goes unstamped: give it a reader in OWN_ROUTE_VIEWS');
  // every page caller asks with the direction word the branches read
  const core = read('fids-current/js/fids-core.js');
  assert.match(core, /adbFetch\([^)\n]*'Departure'\)/);
  assert.match(core, /adbFetch\([^)\n]*'Arrival'\)/);
});

// 3. THE EASTERN OFFSET
// Every hour of two years for the worker against the time zone data; the
// page (a new formatter at each call, as it runs) every six hours, and both
// every quarter of an hour on the day either side of each switch.
const SWITCHES = [Date.UTC(2026, 2, 8), Date.UTC(2026, 10, 1), Date.UTC(2027, 2, 14), Date.UTC(2027, 10, 7)];
function* moments() {
  for (let t = Date.UTC(2026, 0, 1); t < Date.UTC(2028, 0, 1); t += HOUR) yield [t, (t / HOUR) % 6 === 0];
  for (const s of SWITCHES) for (let t = s - 24 * HOUR; t <= s + 24 * HOUR; t += 15 * MIN) yield [t, true];
}
const wallOf = (t) => new Date(t).toISOString().slice(0, 19);
test('the worker reads the Eastern offset as a browser does, with no Intl line of its own, every hour of 2026 and 2027', () => {
  const pageFns = new Function('Intl', fnText(ROUTER, 'feed-router.js', 'fidsEasternOffset') + '\n' + fnText(ROUTER, 'feed-router.js', 'tpaTimeObj')
    + '\nreturn { fidsEasternOffset, tpaTimeObj };')(Intl);
  const fmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', timeZoneName: 'shortOffset' });
  const browser = (t) => {
    const m = (fmt.formatToParts(new Date(t)).find((x) => x.type === 'timeZoneName') || {}).value.match(/GMT([+-])(\d{1,2})(?::?(\d{2}))?/);
    return m[1] + m[2].padStart(2, '0') + ':' + (m[3] || '00');
  };
  let n = 0, onPage = 0;
  for (const [t, both] of moments()) {
    const want = browser(t);
    assert.equal(W.fidsEasternOffset(new Date(t)), want, new Date(t).toISOString());
    n++;
    if (!both) continue;
    assert.equal(pageFns.fidsEasternOffset(new Date(t)), want, new Date(t).toISOString());
    // tpaTimeObj reads its wall clock as UTC to ask the offset: the same quirk on both sides
    const wall = wallOf(t);
    assert.deepEqual(W.tpaTimeObj(wall), pageFns.tpaTimeObj(wall), wall);
    onPage++;
  }
  assert.ok(n > 17520 && onPage > 3500, n + ' ' + onPage);
  // the two quirks of a switch day, the same on both sides
  assert.equal(W.tpaTimeObj('2026-03-08T03:30:00').local, '2026-03-08 03:30:00-05:00');
  assert.equal(pageFns.tpaTimeObj('2026-03-08T03:30:00').local, '2026-03-08 03:30:00-05:00');
  assert.equal(W.tpaTimeObj('2026-11-01T01:30:00').local, '2026-11-01 01:30:00-04:00');
  assert.equal(pageFns.tpaTimeObj('2026-11-01T01:30:00').local, '2026-11-01 01:30:00-04:00');
  // nothing to read: null, never a guess
  for (const bad of [new Date(NaN), '2026-12-26', null, undefined, 1798300000000]) assert.equal(W.fidsEasternOffset(bad), null, String(bad));
  assert.equal(pageFns.fidsEasternOffset(new Date(NaN)), null);
  for (const bad of ['', 'x', null, '2026-12-26']) { assert.equal(W.tpaTimeObj(bad), null); assert.equal(pageFns.tpaTimeObj(bad), null); }
  // a Date of another realm (a page sandbox) is a Date
  assert.equal(W.fidsEasternOffset(vm.runInNewContext('new Date(Date.UTC(2026, 6, 1, 12))')), '-04:00');
  // no time zone data: '-05:00' on both sides, as the page always did
  const real = Intl.DateTimeFormat.prototype.formatToParts;
  Intl.DateTimeFormat.prototype.formatToParts = function () { throw new Error('no time zone data'); };
  try {
    assert.equal(W.fidsEasternOffset(new Date(Date.UTC(2026, 6, 1, 12))), null);
    assert.equal(pageFns.fidsEasternOffset(new Date(Date.UTC(2026, 6, 1, 12))), null);
    assert.equal(W.tpaTimeObj('2026-07-01T08:00:00').local, '2026-07-01 08:00:00-05:00');
    assert.deepEqual(W.tpaTimeObj('2026-07-01T08:00:00'), pageFns.tpaTimeObj('2026-07-01T08:00:00'));
  } finally { Intl.DateTimeFormat.prototype.formatToParts = real; }
  assert.equal(W.tpaTimeObj('2026-07-01T08:00:00').local, '2026-07-01 08:00:00-04:00');
});

// 4. EVERY CAPTURE
// The worker stamps in UTC; the page maps the stamped answer with its own
// _adbFetchRaw in another zone; every row the page maps carries its stamp,
// made from that very row, at the margin of that very list, and it prints the
// rules of the boards at every step of the row and every few minutes around
// its time. A raw row the page maps to nothing carries none.
function ownBody(code, dir, rows, T) {
  if (code === 'MIA') { const list = W.miaStampList(rows, dir, T); return { list, direction: dir, count: list.length }; }
  return W.statusStampPayload('list', dir, { list: rows }, T, code);
}
async function checkCase(c) {
  const before = clone(c.rows);
  const body = await inZone('UTC', () => ownBody(c.code, c.dir, c.rows, c.T));
  assert.deepEqual(c.rows, before, c.name + ': the rows given are not touched');
  const stampedRaw = body.list.filter((r) => r._st);
  let checks = 0;
  for (const [tz, step] of [['Pacific/Auckland', 5 * MIN], ['America/Toronto', 15 * MIN]]) {
    await inZone(tz, async () => {
      const list = await PAGE.list(c.code, c.dir, body);
      assert.equal(list.length, c.pageRows, c.name + ' in ' + tz + ': the rows the page maps');
      assert.equal(stampedRaw.length, list.length, c.name + ': a stamp on each raw row the page maps, and on no other');
      const m = FS.claimAheadMs(list, c.dir);
      for (const f of list) {
        const key = c.name + ' ' + f.number + ' in ' + tz;
        assert.ok(f._st && typeof f._st === 'object' && !Array.isArray(f._st), key + ': carries its stamp');
        assert.equal(f._st.d, c.dir, key);
        assert.equal(f.status, f._st.w, key + ': the word of the page');
        assert.equal(f._st.m * MIN, m, key + ': the margin of the list the page holds');
        const sched = FS.schedTsOf(f, c.dir);
        const at = [];
        for (let t = sched - 4 * HOUR; t <= sched + 4 * HOUR; t += step) at.push(t);
        for (const s of f._st.s || []) at.push(s[0] - 1, s[0], s[0] + 1);
        for (const T of at) {
          const served = FS.servedCode(f, c.dir, T);
          assert.notEqual(served, null, key + ' at ' + new Date(T).toISOString() + ': refused');
          assert.equal(served, FS.judge(f, c.dir, sched, T, m), key + ' at ' + new Date(T).toISOString());
          checks++;
        }
      }
    });
  }
  return { body, checks };
}
const PJ_DEP = () => fx('jfk-dep-sample.json').data.getDepartingFlights.data;
const PJ_ARR = () => fx('jfk-arr-sample.json').data.getArrivingFlights.data;
const MIA_XML = (d) => read('tests/fixtures/mia-' + d + '-sample.xml');
const CASES = () => {
  const yyzOp = fx('yyz-dep-operator-sample.json').list, yyzCap = fx('fararr-2026-10-04/yyz-dep-capture.json').list;
  const yul = fx('yul-operator-sample.json').list, yulArr = fx('fararr-2026-10-04/yul-arr.json').list;
  const out = [
    { name: 'yyz-arr-2026-11-02-1918', code: 'YYZ', dir: 'arr', rows: fx('yyz-arr-2026-11-02-1918.json').list, T: Date.parse('2026-11-02T19:18:42Z'), pageRows: 33 },
    { name: 'yyz-dep-operator-sample', code: 'YYZ', dir: 'dep', rows: yyzOp, T: Date.parse(yyzOp[0].schTime), pageRows: 4 },
    { name: 'fararr yyz-dep-capture', code: 'YYZ', dir: 'dep', rows: yyzCap, T: Date.parse(yyzCap[0].schTime), pageRows: 5 },
    { name: 'yul-operator-sample dep', code: 'YUL', dir: 'dep', rows: yul, T: Date.parse(yul[0].ScheduledTime + '-04:00'), pageRows: 10 },
    { name: 'yul-operator-sample arr', code: 'YUL', dir: 'arr', rows: fx('yul-operator-sample.json').list, T: Date.parse(yul[0].ScheduledTime + '-04:00'), pageRows: 10 },
    { name: 'fararr yul-arr', code: 'YUL', dir: 'arr', rows: yulArr, T: Date.parse(yulArr[0].ScheduledTime + '-04:00'), pageRows: 12 },
    { name: 'fararr yhu-arr', code: 'YHU', dir: 'arr', rows: fx('fararr-2026-10-04/yhu-arr.json').list, T: Date.parse('2026-10-04T16:00:00Z'), pageRows: 8 },
    { name: 'fararr ytz-arr', code: 'YTZ', dir: 'arr', rows: fx('fararr-2026-10-04/ytz-arr.json').list, T: Date.parse('2026-10-04T16:00:00Z'), pageRows: 6 }
  ];
  for (const code of ['JFK', 'LGA', 'EWR']) {
    out.push({ name: 'jfk-dep-sample as ' + code, code, dir: 'dep', rows: PJ_DEP(), T: Date.parse('2026-09-05T12:00:00-04:00'), pageRows: 133 });
    out.push({ name: 'jfk-arr-sample as ' + code, code, dir: 'arr', rows: PJ_ARR(), T: Date.parse('2026-09-05T12:00:00-04:00'), pageRows: 147 });
  }
  for (const [d, n] of [['dep', 251], ['arr', 220]]) {
    const rows = miaParseFlights(MIA_XML(d));
    out.push({ name: 'mia-' + d + '-sample.xml', code: 'MIA', dir: d, rows, T: Number(rows[0].timeInMillis), pageRows: n });
  }
  return out;
};
test('every capture: stamped in UTC, read in two other zones, every row the page maps prints the rules of the boards at every step', async () => {
  let checks = 0;
  for (const c of CASES()) {
    const r = await checkCase(c);
    checks += r.checks;
    if (c.code === 'YTZ') assert.ok(r.body.list.some((x) => !x._st && x.operatorLogo !== x.flightNo.slice(0, 2)), 'a Billy Bishop mirror is not stamped');
    if (['JFK', 'LGA', 'EWR'].includes(c.code)) assert.ok(r.body.list.length > c.pageRows, c.name + ': codeshare rows the pick leaves out');
  }
  assert.ok(checks > 100000, String(checks));
  // a list with no row of the direction asked: the same object, so the shared copy does not move
  const yyzOp = { list: fx('yyz-dep-operator-sample.json').list };
  assert.equal(W.statusStampPayload('list', 'arr', yyzOp, Date.now(), 'YYZ'), yyzOp);
  assert.equal(W.statusStampPayload('list', 'dep', { list: [] }, Date.now(), 'JFK').list.length, 0);
  const empty = { list: [] };
  assert.equal(W.statusStampPayload('list', 'dep', empty, Date.now(), 'JFK'), empty);
});

// 5. ROWS NO CAPTURE HAS
const pj = (o) => Object.assign({ dateScheduled: '2026-12-26', dateRevised: null, timeRevised: null, terminal: 'B', gate: null }, o);
test('rows no capture has: Saint-Hubert and Billy Bishop departures, LaGuardia and Newark, and the margin of the rows the page keeps', async () => {
  // Saint-Hubert departures, with the stand the proxy gives them
  const yhu = fx('fararr-2026-10-04/yhu-arr.json').list.map((r) => { const c = clone(r); c.flightId.flightKind = 'Departure'; return c; });
  const r1 = await checkCase({ name: 'yhu dep', code: 'YHU', dir: 'dep', rows: yhu, T: Date.parse('2026-10-04T16:00:00Z'), pageRows: 8 });
  const pageYhu = await PAGE.list('YHU', 'dep', r1.body);
  assert.equal(pageYhu[0].departure.gate, yhu[0].synthGate, 'the stand comes through');
  // Billy Bishop departures, a mirror left out
  const ytz = fx('fararr-2026-10-04/ytz-arr.json').list.map((r) => Object.assign(clone(r), { kind: 'dep' }));
  const r2 = await checkCase({ name: 'ytz dep', code: 'YTZ', dir: 'dep', rows: ytz, T: Date.parse('2026-10-04T16:00:00Z'), pageRows: 6 });
  assert.equal(r2.body.list.filter((x) => x.flightNo === 'TS7078' && x._st).length, 0, 'TS7078 on the Porter logo is a mirror');
  // LaGuardia departures, every word of the feed, and a codeshare the pick leaves out
  const lga = [
    pj({ timeScheduled: '07:00 AM', timeRevised: '07:09 AM', destinationName: 'Chicago, IL (ORD)', destinationAirportCode: 'ORD', airlineCode: 'AA', airlineName: 'American Airlines', flightNumber: 321, gate: 'B10', status: 'Departed' }),
    pj({ timeScheduled: '07:00 AM', timeRevised: '07:09 AM', destinationName: 'Chicago, IL (ORD)', destinationAirportCode: 'ORD', airlineCode: 'BA', airlineName: 'British Airways', flightNumber: 6321, gate: 'B10', status: 'Departed' }),
    pj({ timeScheduled: '06:00 AM', destinationName: 'Miami, FL (MIA)', destinationAirportCode: 'MIA', airlineCode: 'AA', airlineName: 'American Airlines', flightNumber: 301, gate: 'B12', status: 'Arrived' }),
    pj({ timeScheduled: '10:30 AM', destinationName: 'Boston, MA (BOS)', destinationAirportCode: 'BOS', airlineCode: 'DL', airlineName: 'Delta Air Lines', flightNumber: 401, gate: 'C30', status: 'Boarding' }),
    pj({ timeScheduled: '10:45 AM', destinationName: 'Atlanta, GA (ATL)', destinationAirportCode: 'ATL', airlineCode: 'DL', airlineName: 'Delta Air Lines', flightNumber: 402, gate: 'C31', status: 'Final Call' }),
    pj({ timeScheduled: '01:00 PM', destinationName: 'Toronto, Canada (YYZ)', destinationAirportCode: 'YYZ', airlineCode: 'AC', airlineName: 'Air Canada', flightNumber: 711, gate: 'B2', status: 'On Time' }),
    pj({ timeScheduled: '02:00 PM', timeRevised: '03:10 PM', destinationName: 'Denver, CO (DEN)', destinationAirportCode: 'DEN', airlineCode: 'UA', airlineName: 'United Airlines', flightNumber: 655, gate: 'B40', status: 'Delayed' }),
    pj({ timeScheduled: '04:00 PM', destinationName: 'Detroit, MI (DTW)', destinationAirportCode: 'DTW', airlineCode: 'DL', airlineName: 'Delta Air Lines', flightNumber: 403, gate: 'C32', status: 'Cancelled' })
  ];
  const r3 = await checkCase({ name: 'lga dep', code: 'LGA', dir: 'dep', rows: lga, T: Date.parse('2026-12-26T15:00:00Z'), pageRows: 7 });
  assert.equal(r3.body.list[1]._st, undefined, 'BA 6321 is the codeshare the pick leaves out');
  const pageLga = await PAGE.list('LGA', 'dep', r3.body);
  assert.deepEqual(pageLga.map((f) => f.status), ['departed', 'departed', 'boarding', 'boarding', 'ontime', 'delayed', 'cancelled']);
  // Newark arrivals: on the raw rows the list would read the 20-minute margin
  // (nine words of what happened, eight with their own time); on the rows the
  // page keeps, the 90-minute one (five words). The stamp is made at the
  // page's: a bare Arrived an hour ahead of its time reads Arrived.
  const ewr = [];
  [['BOS', '10:00 AM', '09:55 AM'], ['ORD', '10:10 AM', '10:04 AM'], ['ATL', '10:20 AM', '10:13 AM'], ['MCO', '10:30 AM', '10:22 AM']].forEach(([o, t, rv], i) => {
    const base = { timeScheduled: t, timeRevised: rv, originName: o, originAirportCode: o, gate: 'C' + (70 + i), status: 'Arrived' };
    ewr.push(pj(Object.assign({ airlineCode: 'UA', airlineName: 'United Airlines', flightNumber: 1150 + i }, base)));
    ewr.push(pj(Object.assign({ airlineCode: 'AC', airlineName: 'Air Canada', flightNumber: 3150 + i }, base)));
  });
  for (let i = 0; i < 6; i++) ewr.push(pj({ timeScheduled: '0' + (1 + i) + ':00 PM', originName: 'Denver', originAirportCode: 'DEN', airlineCode: 'UA', airlineName: 'United Airlines', flightNumber: 600 + i, gate: 'C80', status: 'On Time' }));
  ewr.push(pj({ timeScheduled: '12:00 PM', originName: 'Washington', originAirportCode: 'DCA', airlineCode: 'UA', airlineName: 'United Airlines', flightNumber: 1162, gate: 'C90', status: 'Arrived' }));
  const T = Date.parse('2026-12-26T16:00:00Z');   // 11:00 at Newark, an hour before UA1162
  const r4 = await checkCase({ name: 'ewr arr', code: 'EWR', dir: 'arr', rows: ewr, T, pageRows: 11 });
  const kept = await PAGE.list('EWR', 'arr', r4.body);
  const ua = kept.find((f) => f.number === 'UA1162');
  assert.equal(ua._st.m, 90, 'the margin of the rows the page keeps');
  assert.equal(FS.servedCode(ua, 'arr', T), 'arrived');
  // the control: the same rows stamped as the raw list would read them
  const rawViews = ewr.map((f) => PAGE.the('panynjToAdbFlight')(f, 'Arrival', 'EWR'));
  assert.equal(FS.claimAheadMs(rawViews, 'arr'), FS.TIMED_MS, 'the raw rows would read 20 minutes');
  const wrong = FS.stampList(rawViews, 'arr', T).rows.find((f) => f.number === 'UA1162');
  assert.equal(wrong._st.m, 20);
  assert.equal(FS.servedCode(wrong, 'arr', T), 'scheduled', 'and would hold Arrived back, where the boards print it');
});

// 6. THE SHARED COPY
function site() {
  const kvs = new Map();
  const kv = {
    async get(k, o) { const e = kvs.get(k); if (e == null) return null; return o && (o === 'json' || o.type === 'json') ? JSON.parse(e) : e; },
    async put(k, v) { kvs.set(k, String(v)); },
    async delete(k) { kvs.delete(k); }
  };
  return { kvs, env: { FIDS_LIVE_FLIGHTS: kv } };
}
async function guarded(s, T, code, dir, producer) {
  const saved = { caches: globalThis.caches, fetch: globalThis.fetch, now: Date.now };
  globalThis.caches = { default: { async match() { return undefined; }, async put() {} } };
  globalThis.fetch = async () => { throw new Error('no network in this test'); };
  Date.now = () => T;
  W._feedResetMemory();
  try {
    const rows = (p) => (p && Array.isArray(p.list) ? p.list.length : 0);
    const g = await W.feedGuard(s.env, null, code, dir, 'list', producer, { rows, empty: () => ({ list: [] }) });
    const raw = s.kvs.get('fg:v1:' + code + ':list:' + dir);
    return { g, doc: raw ? JSON.parse(raw) : null };
  } finally {
    globalThis.caches = saved.caches; globalThis.fetch = saved.fetch; Date.now = saved.now;
    W._feedResetMemory();
  }
}
test('the shared copy of an own list carries the stamps, the same list at two moments is the same text and hash, and the last good list hands them out', async () => {
  const rows = fx('yul-operator-sample.json').list;
  const T0 = Date.parse(rows[0].ScheduledTime + '-04:00');
  const deps = rows.filter((r) => r.ArrivalOrDeparture !== 'A').length;
  const a = await guarded(site(), T0, 'YUL', 'dep', async () => ({ list: clone(rows) }));
  const b = await guarded(site(), T0 + 7 * HOUR, 'YUL', 'dep', async () => ({ list: clone(rows) }));
  assert.equal(a.g.state, 'ok');
  assert.equal(a.doc.p.list.filter((r) => r._st && r._st.d === 'dep').length, deps, 'every departure of the copy is stamped');
  assert.equal(a.g.payload.list.filter((r) => r._st).length, deps, 'and so is the answer of now');
  assert.equal(a.doc.h, b.doc.h, 'the same hash at two moments');
  assert.equal(JSON.stringify(a.doc.p), JSON.stringify(b.doc.p));
  // the airport refuses ten minutes later: the last good list, stamped as it was written
  const s = site();
  await guarded(s, T0, 'YUL', 'dep', async () => ({ list: clone(rows) }));
  const c = await guarded(s, T0 + 10 * MIN, 'YUL', 'dep', async () => { throw new Error('HTTP 403'); });
  assert.equal(c.g.state, 'stale');
  assert.equal(c.g.via, 'lastgood');
  assert.equal(c.g.payload.list.filter((r) => r._st).length, deps);
  const pageRows = await PAGE.list('YUL', 'dep', c.g.payload);
  for (const f of pageRows) assert.ok(FS.servedCode(f, 'dep', T0 + 10 * MIN), f.number + ': its stamp fits the row the page maps');
  // what else comes through statusStampPayload, as before
  const mco = { departures: [PAGE.the('yulToAdbFlight')(rows.find((r) => r.ArrivalOrDeparture !== 'A'), {})].map(clone) };
  assert.ok(W.statusStampPayload('list', 'dep', mco, T0, 'MCO').departures[0]._st, "Orlando's own route, as before");
  for (const p of [{ list: clone(rows) }, [clone(rows[0])], 'raw text']) assert.equal(W.statusStampPayload('cyqm', 'dep', p, T0, 'YQM'), p);
  const noCode = { list: clone(rows) };
  assert.equal(W.statusStampPayload('list', 'dep', noCode, T0), noCode);
  assert.equal(W.statusStampPayload('list', 'dep', noCode, T0, 'TPA'), noCode);
  assert.equal(W.statusStampPayload('list', 'sideways', noCode, T0, 'YUL'), noCode);
  const trap = { get list() { throw new Error('boom'); } };
  assert.equal(W.statusStampPayload('list', 'dep', trap, T0, 'YUL'), trap, 'a payload that throws is handed on as it came');
  assert.deepEqual(W.ownRouteStampRows('YUL', 'dep', 'not rows', T0), 'not rows');
  // the brain watches these copies as before; Miami has none
  assert.deepEqual(W.brainFlightKeys('YUL'), ['fg:v1:YUL:list:dep', 'fg:v1:YUL:list:arr']);
  assert.deepEqual(W.brainFlightKeys('MIA'), []);
});

// 7. THE ROUTES HAND THE AIRPORT ON
test('every own route, and the dock probe, hands the airport to the protection as the stamp reads it', () => {
  assert.match(WORKER, /payload = statusStampPayload\(slot, dir, payload, now, code\);/);
  assert.match(WORKER, /async function feedGuard\(env, ctx, code, dir, slot, producer, opts\) \{\n {2}opts = opts \|\| \{\};\n {2}code = String\(code \|\| ""\)\.toUpperCase\(\);/);
  assert.match(WORKER, /async function serveGuardedList\(env, ctx, origin, code, direction, source\) \{\n {2}const dir = feedDir\(direction\);\n {2}const run = FEED_OWN_ROUTES\[code\];\n {2}const g = await feedGuard\(env, ctx, code, dir, "list", /);
  for (const [code, source] of [['YYZ', 'yyz-pearson'], ['YUL', 'yul-adm'], ['YHU', 'yhu-met'], ['YTZ', 'ytz-page']]) {
    assert.match(WORKER, new RegExp('return serveGuardedList\\(env, ctx, origin, "' + code + '", direction, "' + source + '"\\);'), code);
  }
  assert.match(WORKER, /const ap = String\(url\.searchParams\.get\("ap"\) \|\| ""\)\.toUpperCase\(\);[\s\S]{0,300}return serveGuardedList\(env, ctx, origin, ap, direction, "panynj"\);/);
  assert.match(WORKER, /const p = feedProducerFor\(env, code\);[\s\S]{0,200}return feedGuard\(env, ctx, code, p\.dir, p\.slot, p\.producer, /);
});

// 8. MIAMI
test('Miami: /miafids stamps every row where it answers, and the same text from Miami is the same answer, made once', async () => {
  const entry = (await import('../worker-entry.js')).default;
  let n = 0;
  const xmlOf = (d) => MIA_XML(d) + '<!--' + (++n) + '-->';   // a text no earlier ask has seen (the memo lives as long as the module)
  const realFetch = globalThis.fetch, realStamp = FS.stampList;
  let answer = null, stamps = 0;
  globalThis.fetch = async (u) => { assert.match(String(u), /[?&]action=update(Departures|Arrivals)$/); return answer(String(u)); };
  FS.stampList = function () { stamps++; return realStamp.apply(this, arguments); };
  const ask = (d) => entry.fetch(new Request('https://board.example/miafids?direction=' + d), {}, { waitUntil() {} });
  try {
    assert.ok(W.ownRouteStampRows('MIA', 'arr', miaParseFlights(MIA_XML('arr')), 0).every((r) => r._st));
    assert.equal(stamps, 1, 'the worker stamps with the very rules this test counts');
    stamps = 0;
    const xmlD = xmlOf('dep'), xmlA = xmlOf('arr');
    answer = (u) => new Response(/Departures/.test(u) ? xmlD : xmlA, { status: 200 });
    const r1 = await ask('dep');
    assert.equal(r1.status, 200);
    assert.equal(r1.headers.get('Content-Type'), 'application/json');
    assert.equal(r1.headers.get('Cache-Control'), 'public, max-age=60');
    assert.equal(r1.headers.get('Access-Control-Allow-Origin'), '*');
    const t1 = await r1.text();
    const b1 = JSON.parse(t1);
    const parsed = miaParseFlights(xmlD);
    assert.equal(b1.direction, 'dep');
    assert.equal(b1.count, parsed.length);
    assert.equal(b1.list.length, parsed.length);
    b1.list.forEach((r, i) => {
      assert.equal(r._st && r._st.d, 'dep', 'row ' + i + ' is stamped');
      const { _st, ...rest } = r;
      assert.deepEqual(rest, parsed[i], 'row ' + i + ': the fields of Miami, as before');
    });
    assert.equal(stamps, 1);
    // the same text: the same answer, not made again
    assert.equal(await (await ask('dep')).text(), t1);
    assert.equal(stamps, 1, 'the memo answered');
    // the other direction is its own
    const tA = await (await ask('arr')).text();
    assert.equal(stamps, 2);
    assert.ok(JSON.parse(tA).list.every((r) => r._st && r._st.d === 'arr'));
    assert.equal(await (await ask('dep')).text(), t1, 'the departures memo is still there');
    assert.equal(stamps, 2);
    // the page maps it, and every stamp fits
    const list = await PAGE.list('MIA', 'arr', JSON.parse(tA));
    assert.equal(list.length, JSON.parse(tA).count);
    assert.ok(list.every((f) => FS.servedCode(f, 'arr', Number(parsed[0].timeInMillis)) != null));
    // a refusal and an empty parse are the 502s they were
    answer = () => new Response('busy', { status: 500 });
    const r5 = await ask('dep');
    assert.equal(r5.status, 502);
    assert.match(r5.headers.get('Cache-Control'), /no-store/);
    answer = () => new Response('<flights></flights><!--' + (++n) + '-->', { status: 200 });
    const r6 = await ask('arr');
    assert.equal(r6.status, 502);
    assert.equal(await r6.text(), 'MIA parse produced 0 flights');
    // the rules fail: the rows as they came, with no stamp
    FS.stampList = () => { throw new Error('boom'); };
    const xmlX = xmlOf('arr');
    answer = () => new Response(xmlX, { status: 200 });
    const r7 = await ask('arr');
    assert.equal(r7.status, 200);
    assert.deepEqual(JSON.parse(await r7.text()).list, miaParseFlights(xmlX));
  } finally {
    globalThis.fetch = realFetch;
    FS.stampList = realStamp;
  }
  // the entry imports the stamp from the worker, and its first line and the brain export are as they were
  assert.match(ENTRY, /^import proxy from "\.\/workers\/fids-proxy\.js";\nimport \{ miaStampList \} from "\.\/workers\/fids-proxy\.js";$/m);
  assert.match(ENTRY, /^export \{ AirportBrain \} from "\.\/workers\/fids-proxy\.js";$/m);
});

// 9. THE ADAPTERS PASS THE STAMP ON
test('the six adapters pass an object stamp on as it is, and nothing else', () => {
  const yul = fx('yul-operator-sample.json').list[0];
  const samples = [
    ['yyzToAdbFlight', fx('yyz-arr-2026-11-02-1918.json').list[0], []],
    ['yulToAdbFlight', yul, [{}]],
    ['yhuToAdbFlight', fx('fararr-2026-10-04/yhu-arr.json').list[0], []],
    ['ytzToAdbFlight', fx('fararr-2026-10-04/ytz-arr.json').list[0], []],
    ['panynjToAdbFlight', PJ_DEP()[0], ['Departure', 'JFK']],
    ['miaToAdbFlight', miaParseFlights(MIA_XML('arr'))[0], ['Arrival']]
  ];
  for (const [name, row, args] of samples) {
    const fn = PAGE.the(name);
    const st = { v: 1, d: 'dep', w: 'x', k: 'y', c: 'scheduled', m: 90 };
    const out = fn(Object.assign(clone(row), { _st: st }), ...args);
    assert.ok(out, name);
    assert.equal(out._st, st, name + ': the same object');
    for (const bad of [[1, 2], 'stamp', null, 7]) {
      const o = fn(Object.assign(clone(row), { _st: bad }), ...args);
      assert.equal(Object.prototype.hasOwnProperty.call(o, '_st'), false, name + ': ' + JSON.stringify(bad));
    }
    assert.equal(Object.prototype.hasOwnProperty.call(fn(clone(row), ...args), '_st'), false, name + ': none');
  }
});

// 10. THE SCREENS
// A page without the rules is a board of its own that never loaded
// flight-status.js: taking the rules away from a loaded board is not the same
// on every Node (Node 20 keeps a copy on the context after a delete).
function board(ap, opts) {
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
  // the clock of the device (the own rules of a screen) and the clock of the proxy (a stamp)
  const clock = { t: Date.now(), server: Date.now() };
  const DateX = class extends Date {
    constructor(...a) { if (a.length) super(...a); else super(clock.t); }
    static now() { return clock.t; }
  };
  const ctx = {
    Date: DateX,
    console: { log() {}, warn() {}, error() {}, info() {}, debug() {} }, localStorage: ls, sessionStorage: ls, document: nothing('document'),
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
    if (f === 'flight-status.js' && !withRules) continue;
    vm.runInContext(read('fids-current/js/' + f), ctx, { filename: f });
  }
  vm.runInContext('var __the = function (n) { return eval(n); };', ctx);
  ctx.ocBrain = { serverNow: () => clock.server };
  return { ctx, the: (n) => ctx.__the(n), clock, DateX };
}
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
const phoneCard = (win, DateC) => new Function('window', 'Date', 'REGIONAL_FAM', 'AIRLINE', 'BRAND', 'REGIONAL_OP', 'wmUrls',
  'const _CODE_CUT=Object.create(null), _CODE_SENT=Object.create(null);\n'
  + appFn('adbHHMM') + appFn('inferOperator') + appFn('nearestDayTs') + APP_CLAIM + appFn('adbToCard') + '; return adbToCard;')(win, DateC, {}, { AC: 'Air Canada' }, {}, {}, () => null);
const phoneMargin = new Function(appFn('nearestDayTs') + APP_CLAIM + appFn('claimAheadMs') + '; return claimAheadMs;')();
const keyOf = (r) => String(r.flight || r.number || '').replace(/\s+/g, '');
// What each screen prints for a list of departures, by flight.
async function screens(B, list, rules) {
  const onBoard = {}, onPhone = {}, onTv = {};
  // the rules of the page, read at the clock of the proxy (FidsStatus.now)
  const R = rules ? Object.assign({}, rules, { now: () => B.clock.server }) : null;
  if (R) B.ctx.FidsStatus = R; else delete B.ctx.FidsStatus;
  for (const r of B.the('mapADB')({ departures: clone(list) }, 'dep')) onBoard[keyOf(r)] = String(r.status);
  const card = phoneCard(R ? { FidsStatus: R } : {}, B.DateX);
  const pm = phoneMargin(list, 'dep');
  for (const f of list) { const c = card(clone(f), 'dep', pm, 'YUL', list); if (c) onPhone[keyOf(f)] = c.state; }
  for (const r of await Data.operationalReadOnlyAdapter(async () => ({ departures: clone(list) }), { iata: 'YUL' }, R ? { FidsStatus: R } : {}).flights('departures')) onTv[keyOf(r)] = r.status;
  return { onBoard, onPhone, onTv };
}
// The word a Studio TV prints for a code: its own reading of a row that says that code.
async function studioWords(list, codeOf) {
  const rows = list.map((f) => Object.assign(clone(f), { status: codeOf(f) }));
  const out = {};
  for (const r of await Data.operationalReadOnlyAdapter(async () => ({ departures: rows }), { iata: 'YUL' }, {}).flights('departures')) out[keyOf(r)] = r.status;
  return out;
}
test('the board, the phone and the Studio print the stamp of an own list at the clock of the proxy; a stamp that does not fit, or a page without the rules, leaves each to its own', async () => {
  const raw = fx('yul-operator-sample.json').list;
  const T0 = Date.parse(raw[0].ScheduledTime + '-04:00');
  const B = board('YUL');
  const bare = board('YUL', { noRules: true });
  assert.equal(bare.ctx.FidsStatus, undefined, 'the bare board has no rules');
  const body = W.statusStampPayload('list', 'dep', { list: clone(raw) }, T0, 'YUL');
  const text = JSON.stringify(body);
  B.ctx.fetch = async () => ({ ok: true, status: 200, headers: { get() { return null; } }, json: async () => JSON.parse(text), text: async () => text });
  const list = Array.from((await B.the('_adbFetchRaw')('YUL', 'Departure')).departures).map(clone);
  assert.equal(list.length, 10);
  assert.ok(list.every((f) => f._st));
  const noSt = list.map((f) => { const c = clone(f); delete c._st; return c; });
  const tampered = {
    w: list.map((f) => Object.assign(clone(f), { _st: Object.assign({}, f._st, { w: 'boarding' }) })),
    k: list.map((f) => Object.assign(clone(f), { _st: Object.assign({}, f._st, { k: '00000000' }) })),
    d: list.map((f) => Object.assign(clone(f), { _st: Object.assign({}, f._st, { d: 'arr' }) })),
    'made for arrivals': FS.stampList(noSt, 'arr', T0).rows.map(clone)
  };
  let shown = 0, ownWouldDiffer = 0;
  // the device clock three hours behind the proxy: the stamp reads the proxy's
  for (let T = T0 - 2 * HOUR; T <= T0 + 14 * HOUR; T += 30 * MIN) {
    B.clock.server = T;
    B.clock.t = T - 3 * HOUR;
    const s = await screens(B, list, FS);
    const said = await studioWords(list, (f) => FS.servedCode(f, 'dep', T));
    const own = await screens(B, noSt, FS);
    for (const f of list) {
      const k = keyOf(f), code = FS.servedCode(f, 'dep', T), at = ' at ' + new Date(T).toISOString();
      assert.ok(code, k);
      if (k in s.onBoard) { assert.equal(s.onBoard[k], code, 'board ' + k + at); shown++; }
      assert.equal(s.onPhone[k], code, 'phone ' + k + at);
      if (k in s.onTv) assert.equal(s.onTv[k], said[k], 'Studio ' + k + at);
      if (k in own.onBoard && own.onBoard[k] !== code) ownWouldDiffer++;
    }
    // a stamp that does not fit: each screen as with no stamp at all
    for (const [why, rows] of Object.entries(tampered)) {
      const t = await screens(B, rows, FS);
      assert.deepEqual(t, own, why + at(T));
    }
    // a page without the rules: a stamp changes nothing
    bare.clock.server = B.clock.server;
    bare.clock.t = B.clock.t;
    assert.deepEqual(await screens(bare, list, null), await screens(bare, noSt, null), 'no FidsStatus' + at(T));
  }
  assert.equal(bare.ctx.FidsStatus, undefined, 'the bare board never got rules');
  assert.ok(B.ctx.FidsStatus, 'the board with the rules keeps them');
  assert.ok(shown > 100, 'the board lists the rows (' + shown + ')');
  assert.ok(ownWouldDiffer > 0, 'the device clock alone would have said otherwise: the stamp is what the screens print');
  function at(T) { return ' at ' + new Date(T).toISOString(); }
});

// 11. AN OLD PAGE
test('an old page (v24294, adapters with no pass-through) maps a stamped answer exactly as an unstamped one', async () => {
  // v24296: five adapters pass the gate change on (_gt) after the stamp; that
  // line goes first, so each adapter is as v24295 had it
  const GT_LINE = "...(f._gt && typeof f._gt === 'object' && !Array.isArray(f._gt) ? { _gt: f._gt } : {})";
  assert.equal(ROUTER.split(',\n    ' + GT_LINE).length, 6, 'the gate change follows the stamp in five adapters');
  const v24295 = ROUTER.split(',\n    ' + GT_LINE).join('');
  const lines = v24295.split('\n    ' + ST_LINE);
  assert.equal(lines.length, 8, 'Moncton and the six own adapters');
  const old = page(lines[0] + '\n    ' + ST_LINE + lines.slice(1).join(''));
  for (const c of CASES().filter((x) => ['yul-operator-sample dep', 'fararr yhu-arr', 'fararr ytz-arr', 'jfk-arr-sample as JFK', 'mia-dep-sample.xml', 'yyz-arr-2026-11-02-1918'].includes(x.name))) {
    const stamped = ownBody(c.code, c.dir, c.rows, c.T);
    assert.ok(stamped.list.some((r) => r._st), c.name);
    const bare = { ...stamped, list: c.rows };
    const a = clone(await old.list(c.code, c.dir, stamped)), b = clone(await old.list(c.code, c.dir, bare));
    assert.equal(a.length, c.pageRows, c.name);
    assert.deepEqual(a, b, c.name + ': the old page sees no stamp');
  }
});

// 12. NO NEW INTL
test('no new Intl: the page keeps its one Eastern line, moved as it was, and the worker section has none', () => {
  const lines = ROUTER.split('\n').filter((l) => /America\/New_York/.test(l) && /Intl\.DateTimeFormat/.test(l));
  assert.equal(lines.length, 1);
  assert.match(lines[0], /\/\/ i18n-ok: code$/);
  assert.ok(fnText(ROUTER, 'feed-router.js', 'fidsEasternOffset').includes(lines[0].trim().replace(/ \/\/ i18n-ok: code$/, '')));
  assert.doesNotMatch(fnText(ROUTER, 'feed-router.js', 'tpaTimeObj'), /Intl/);
  const a = WORKER.indexOf('// v24295 — ONE STATUS AT THE AIRPORTS OWN LISTS'), b = WORKER.indexOf('__name(miaStampList, "miaStampList");');
  assert.ok(a > 0 && b > a);
  assert.equal(tokenize(WORKER.slice(a, b), { file: 'section.js' }).toks.filter((x) => x.t === 'id' && x.v === 'Intl').length, 0);
  assert.match(fnText(WORKER, 'fids-proxy.js', 'fidsEasternOffset'), /tzOffsetAt\("America\/New_York", t\)/);
});
