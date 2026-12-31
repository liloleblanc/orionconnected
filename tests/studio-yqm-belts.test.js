'use strict';

// v24297 — A STUDIO TV AT MONCTON SHOWS THE BELT OF THE BOARDS (decision of
// 2026-12-26).
//
// Moncton's own feed gives no belt. The boards deal one themselves
// (fids-core.js _yqmBeltPass: belt 2, belt 1 when two flights would share
// belt 2), and the phone runs the same pass (app.html yqmBeltPass). A Studio
// TV printed a dash for every Moncton arrival, and a Studio belt TV set to
// belt 1 or 2 listed nothing. The Studio data layer (js/studio-data.js) now
// runs the same pass on Moncton arrivals, with copies of the boards' code.
//
// Here:
//   (a) the copies are the boards' code token for token (comments aside),
//       and the day key is the boards' fidsLocalDateKey every hour of a year;
//   (b) the saved Moncton answers of the tests' fixtures, read by a board
//       page and by a Studio page side by side, a screen of each carried
//       through the evening: every arrival the board lists has the same belt
//       on the Studio, the frozen belts are the same, and a row the board
//       does not list gets no belt from the pass;
//   (c) the Studio keeps its frozen belts under its own key
//       (studio_yqm_belts_v1), never the board's or the phone's;
//   (d) every other airport, and Moncton's departures, are exactly as before;
//   (e) pins: the pass runs on Moncton arrivals only, after the departures
//       were read (how far ahead the boards list).

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { tokenize } = require('./i18n/tok.js');

const ROOT = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const CORE = read('fids-current/js/fids-core.js');
const SD = read('fids-current/js/studio-data.js');
const APP = read('fids-current/app.html');
const PLAYER = read('fids-current/js/studio-player.js');
const Data = require('../fids-current/js/studio-data.js');
const MIN = 60000, HOUR = 3600000;
const TZ = 'America/Moncton';

// A top-level function of fids-core.js, from its header to the first
// closing brace at column 0 (a one-line function, its line).
function topFn(src, header) {
  const at = src.indexOf('\n' + header);
  assert.ok(at >= 0, 'fids-core.js must have ' + header);
  const line = src.slice(at + 1, src.indexOf('\n', at + 1));
  if (line.split('{').length === line.split('}').length) return line + '\n';
  return src.slice(at + 1, src.indexOf('\n}', at + 1) + 2);
}
// A function of studio-data.js (inside its factory, two spaces in).
function sdFn(header) {
  const at = SD.indexOf('\n  ' + header);
  assert.ok(at >= 0, 'studio-data.js must have ' + header);
  const line = SD.slice(at + 1, SD.indexOf('\n', at + 1));
  if (line.split('{').length === line.split('}').length) return line + '\n';
  return SD.slice(at + 1, SD.indexOf('\n  }\n', at + 1) + 4);
}
const REN = {
  _b5LandedTs: 'b5LandedTs', _yqmBagTs: 'yqmBagTs', _yqmLanded: 'yqmLanded', _yqmFlightDay: 'yqmFlightDay',
  _yqmAssignBelts: 'yqmAssignBelts', fidsLocalDateKey: 'localDateKey', _adbNearestDayTs: 'nearestDayTs',
  adbStatusInferred: 'statusInferred', _ADB_EXPLICIT_STATUS: 'EXPLICIT_STATUS', _fidsBusyCount: 'busyCount',
  _fidsCollapseRevisions: 'collapseRevisions'
};
const tokensOf = (code, ren) => tokenize(code).toks.map((t) => t.t + ':' + (ren && t.t === 'id' && Object.prototype.hasOwnProperty.call(ren, t.v) ? ren[t.v] : t.v)).join(' ');
const sameCode = (board, studio, label) => assert.equal(tokensOf(studio), tokensOf(board, REN), label);

// ── (a) THE COPIES ───────────────────────────────────────────────────────
test('the Studio copies the boards\' Moncton belt pass token for token, comments aside', () => {
  const fns = [
    ['function adbTs(str) {', 'function adbTs(str) {'],
    ['function _adbNearestDayTs(ts, refTs) {', 'function nearestDayTs(ts, refTs) {'],
    ['function _b5LandedTs(f) {', 'function b5LandedTs(f) {'],
    ['function _yqmBagTs(f) {', 'function yqmBagTs(f) {'],
    ['function _yqmLanded(f) {', 'function yqmLanded(f) {'],
    ['function _yqmFlightDay(f, tz) {', 'function yqmFlightDay(f, tz) {'],
    ['function _yqmAssignBelts(rows, o) {', 'function yqmAssignBelts(rows, o) {'],
    ['function adbStatusInferred(f, st) {', 'function statusInferred(f, st) {'],
    ['function _fidsBusyCount(depRaw, arrRaw) {', 'function busyCount(depRaw, arrRaw) {'],
    ['function _fidsCollapseRevisions(list, tz) {', 'function collapseRevisions(list, tz) {']
  ];
  for (const [b, s] of fns) sameCode(topFn(CORE, b), sdFn(s), s + ' is not the boards\' ' + b);
  // the values the pass reads
  for (const [kw, c] of [['var', 'YQM_BELT_MAIN'], ['var', 'YQM_BELT_OVERFLOW'], ['var', 'YQM_BELT_MEMO_HRS'], ['var', 'YQM_BELT_SHARE_MS'],
    ['var', 'BIDS_WINDOW_TRAIL_MS'], ['const', 'DEPART_TRAIL_HRS']]) {
    const board = new RegExp('\\n' + kw + ' ' + c + ' = ([^;\\n]+);').exec(CORE);
    const studio = new RegExp('\\n  ' + kw + ' ' + c + ' = ([^;\\n]+);').exec(SD);
    assert.ok(board && studio, c);
    assert.equal(studio[1], board[1], c);
  }
  const explicit = (src, rx) => (rx.exec(src) || [])[1];
  assert.equal(explicit(SD, /\n {2}var EXPLICIT_STATUS = (\/[^\n]+\/);\n/), explicit(CORE, /\nvar _ADB_EXPLICIT_STATUS = (\/[^\n]+\/);\n/));
  // how far ahead the boards list (_fidsSetLookahead): under 20 flights 24 h, under 50 18 h, else 12 h
  const set = topFn(CORE, 'function _fidsSetLookahead(depRaw, arrRaw) {');
  assert.match(set, /if \(n < 20\) \{\n {4}LOOKAHEAD_HRS = 24;[\s\S]*\} else if \(n < 50\) \{\n {4}LOOKAHEAD_HRS = 18;[\s\S]*\} else \{\n {4}LOOKAHEAD_HRS = 12;/);
  const la = new Function(sdFn('function lookaheadHrs(n) {') + 'return lookaheadHrs;')();
  for (let n = 0; n <= 120; n++) assert.equal(la(n), n < 20 ? 24 : n < 50 ? 18 : 12, String(n));
  // which kind of Moncton arrival: the carriers and the Canadian codes of the boards (mapADB), as the phone has them
  const coreSet = (name) => new Function('return ' + (new RegExp('const ' + name + ' = new Set\\((\\[[\\s\\S]*?\\])\\)').exec(CORE) || [])[1])();
  const sdList = (name) => new Function('return ' + (new RegExp('\\n {2}const ' + name + ' = (\\[[\\s\\S]*?\\]);').exec(SD) || [])[1])();
  assert.deepEqual(sdList('YQM_INTL_CARRIERS').sort(), coreSet('_YQM_INTL_CARRIERS').sort());
  assert.deepEqual(sdList('YQM_CA_FALLBACK').sort(), coreSet('_CA_FALLBACK').sort());
  assert.match(CORE, /\/\^Y\[A-Z0-9\]\{2\}\$\/i\.test\(locIata\)/);
  assert.match(sdFn('function yqmBeltKind(airline, loc) {'), /\/\^Y\[A-Z0-9\]\{2\}\$\/i\.test\(loc\)/);
  // its own key, never the board's or the phone's
  assert.match(SD, /\n {2}const YQM_BELT_STORE = 'studio_yqm_belts_v1';\n/);
  assert.match(CORE, /\nvar YQM_BELT_MEMO_STORE = 'fids_yqm_belts_v1';\n/);
  assert.match(APP, /\nconst YQM_BELT_STORE='app_yqm_belts_v1';\n/);
});

test('the day of a flight is the boards\' day, every hour of a year, in every zone', () => {
  const boardKey = new Function(topFn(CORE, 'function fidsLocalDateKey(ts, timeZone) {') + 'return fidsLocalDateKey;')();
  let n = 0;
  for (const tz of [TZ, 'America/Halifax', 'America/St_Johns', 'America/Vancouver', 'Pacific/Auckland', 'Asia/Tokyo', 'UTC']) {
    for (let t = Date.UTC(2026, 0, 1); t < Date.UTC(2027, 0, 1); t += HOUR) {
      assert.equal(Data.localDateKey(t, tz), boardKey(t, tz), tz + ' ' + new Date(t).toISOString());
      n++;
    }
  }
  assert.ok(n > 60000);
  // a zone no browser knows: the UTC day, as the boards fall back to
  const t0 = Date.UTC(2026, 11, 26, 3, 30);
  assert.equal(Data.localDateKey(t0, 'Not/AZone'), boardKey(t0, 'Not/AZone'));
  assert.equal(Data.localDateKey(t0, 'Not/AZone'), '2026-12-26');
});

test('the day key comes from the store with no language and no pragma', () => {
  const Words = require('../fids-current/js/board-strings.js');
  // the store writes the day from digits (BoardStrings.isoDay), whatever the
  // English locale of META reads like
  assert.equal(typeof Words.isoDay, 'function');
  assert.equal(Words.isoDay(Date.UTC(2026, 11, 26, 3, 30), TZ), '2026-12-25');
  assert.equal(Words.isoDay(Date.UTC(2026, 11, 26, 4, 30), TZ), '2026-12-26');
  assert.equal(Words.isoDay(Date.UTC(2027, 0, 1, 12), 'Pacific/Auckland'), '2027-01-02');
  assert.equal(Words.isoDay(Date.UTC(2026, 2, 8, 6, 30), TZ), '2026-03-08');
  assert.equal(Words.isoDay(Date.UTC(2026, 11, 26), 'Not/AZone'), '');
  assert.equal(Words.isoDay(NaN, TZ), '');
  // the Studio asks it, and passes no language and carries no i18n-ok
  const fn = sdFn('function localDateKey(ts, timeZone) {');
  assert.match(fn, /words\.isoDay\(/);
  assert.doesNotMatch(fn, /i18n-ok/);
  assert.doesNotMatch(fn, /'(en|fr|es|de|it|pt|ja|zh|ar)(-[A-Z]{2})?'/);
});

// ── (b) A BOARD AND A STUDIO TV SIDE BY SIDE ─────────────────────────────
// A page in a vm: its own storage, and its own clock (Date) the test moves.
function page(files, search) {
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
  const clock = { t: Date.now() };
  const DateX = class extends Date {
    constructor(...a) { if (a.length) super(...a); else super(clock.t); }
    static now() { return clock.t; }
  };
  const apSel = { value: 'YQM' };
  const docBase = nothing('document');
  const document = new Proxy({}, {
    get(t, k) {
      if (k === 'getElementById') return (id) => (id === 'apSel' ? apSel : nothing('el#' + id));
      if (k === 'querySelector') return (q) => nothing('qs ' + q);
      if (k === 'querySelectorAll') return () => [];
      return docBase[k];
    }
  });
  const ctx = {
    Date: DateX, console: { log() {}, warn() {}, error() {}, info() {}, debug() {} }, localStorage: ls, sessionStorage: ls, document,
    navigator: { userAgent: 'node', language: 'en' }, fetch: () => new Promise(() => {}), performance: { now: () => clock.t },
    location: { search, hostname: 'localhost', href: 'http://localhost/' + search, pathname: '/', origin: 'http://localhost' },
    setTimeout: () => 0, setInterval: () => 0, clearTimeout() {}, clearInterval() {}, requestAnimationFrame: () => 0, cancelAnimationFrame() {},
    URL, URLSearchParams, Intl, CustomEvent: function () {}, Event: function () {}, Image: function () { return nothing('img'); },
    MutationObserver: function () { return { observe() {}, disconnect() {} }; }, ResizeObserver: function () { return { observe() {}, disconnect() {} }; },
    IntersectionObserver: function () { return { observe() {}, disconnect() {} }; }, matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }),
    getComputedStyle: () => nothing('style'), addEventListener() {}, removeEventListener() {}, dispatchEvent() {},
    atob: (s) => Buffer.from(s, 'base64').toString('binary'), btoa: (s) => Buffer.from(s, 'binary').toString('base64')
  };
  ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const f of files) vm.runInContext(read('fids-current/js/' + f), ctx, { filename: f });
  vm.runInContext('var __the = function (n) { return eval(n); };', ctx);
  return { ctx, store, clock, the: (n) => ctx.__the(n) };
}
const boardPage = () => page(['flight-status.js', 'host-airport.js', 'board-strings.js', 'feed-router.js', 'fids-core.js', 'airport-coords.js'], '?ap=YQM');
// the files of the Studio's player page that the data layer reads (no router: the TV is handed its rows)
const studioPage = () => page(['board-strings.js', 'flight-status.js', 'shared-names.js', 'airport-coords.js', 'studio-data.js'], '?ap=YQM&screen=BAGS22');
const clone = (x) => JSON.parse(JSON.stringify(x));
const keyOf = (num, ts) => String(num || '').replace(/\s+/g, '').toUpperCase() + '|' + (ts ? new Date(ts).toISOString().slice(0, 16) : '?');
const adbTs = (str) => (str ? new Date(str.replace(' ', 'T')).getTime() : null);

// The saved answer of the Moncton worker, as the router hands it over: the
// list and the rows the worker remembered (yqmSplitRemembered).
function answerOf(name) {
  const R = boardPage();
  const split = R.the('yqmSplitRemembered');
  const arr = split(JSON.parse(read('tests/fixtures/' + name + '-arrivals.json')), 'Arrival');
  const dep = split(JSON.parse(read('tests/fixtures/' + name + '-departures.json')), 'Departure');
  return { arr: clone(arr), dep: clone(dep) };
}
// What the board shows: the arrivals as the boards map and collapse them, then its belt pass.
function onBoard(B, A, T) {
  B.clock.t = T;
  B.ctx._yqmRemembered = { ap: 'YQM', arrivals: clone(A.arr.kept), departures: clone(A.dep.kept) };
  const list = clone(A.arr.list);
  B.the('_fidsSetLookahead')({ departures: clone(A.dep.list) }, { arrivals: list });
  const rows = B.the('_yqmBeltPass')(B.the('_fidsCollapseRevisions')(B.the('mapADB')({ arrivals: list }, 'arr'), TZ));
  const out = {};
  for (const f of rows) out[keyOf(f.flight, f._sortTs)] = { belt: String(f._belt || ''), kind: f._yqmBelt || '', status: String(f.status || '') };
  return out;
}
// What a Studio TV shows: the rows of its data layer, departures read first as the player reads them.
async function onStudio(S, A, T) {
  S.clock.t = T;
  S.ctx._yqmRemembered = { ap: 'YQM', arrivals: clone(A.arr.kept), departures: clone(A.dep.kept) };
  const D = S.ctx.OrionStudioData;
  const lists = { departures: clone(A.dep.list), arrivals: clone(A.arr.list) };
  const router = async (iata, dir) => (dir === 'Arrival' ? { arrivals: lists.arrivals } : { departures: lists.departures });
  const adapter = D.operationalReadOnlyAdapter(router, { iata: 'YQM', timezone: TZ }, S.ctx);
  await adapter.flights('departures');
  const rows = await adapter.flights('arrivals');
  const shown = lists.arrivals.filter((f) => !D.rowOffEveryScreen(f, 'arr', 'YQM', lists.arrivals, S.ctx));
  assert.equal(rows.length, shown.length);
  // keyed as the board keys its row: a revision of the airport (AC2040Z) is
  // the flight the boards keep under its base number (_fidsCollapseRevisions)
  const out = {};
  rows.forEach((r, i) => {
    const sc = (shown[i].arrival || {}).scheduledTime || {};
    const num = String(shown[i].number || '').replace(/\s+/g, '').toUpperCase();
    const m = num.match(/^([A-Z]{2,3})(\d{1,4})([A-Z])?$/);
    const k = keyOf(m ? m[1] + m[2] : num, adbTs(sc.local || sc.utc));
    (out[k] = out[k] || []).push({ belt: String(r.belt || ''), status: r.status, revision: !!(m && m[3]) });
  });
  return out;
}
const SAVED = [
  ['yqm-worker-2026-10-02-1935', Date.parse('2026-10-02T22:35:00Z')],
  ['yqm-worker-2026-12-07-1046', Date.parse('2026-12-07T14:46:00Z')],
  ['yqm-worker-2026-12-07-1324', Date.parse('2026-12-07T17:24:00Z')]
];

test('the saved Moncton answers: every arrival the board lists has the same belt on a Studio TV, carried through the evening', async () => {
  const seen = { rows: 0, belt1: 0, belt2: 0, studioOnly: 0, memos: 0, revisions: 0 };
  for (const [name, at] of SAVED) {
    const A = answerOf(name);
    const B = boardPage(), S = studioPage();
    for (const dm of [-180, -60, -30, 0, 15, 30, 45, 60, 90, 120, 180, 300]) {
      const T = at + dm * MIN, tag = name + ' ' + (dm >= 0 ? '+' : '') + dm + ' min';
      const bo = onBoard(B, A, T), st = await onStudio(S, A, T);
      for (const k of Object.keys(bo)) {
        seen.rows++;
        if (bo[k].belt === '1') seen.belt1++;
        if (bo[k].belt === '2') seen.belt2++;
        assert.ok(st[k], tag + ': ' + k + ' is on the Studio too');
        for (const r of st[k]) assert.equal(r.belt, bo[k].belt, tag + ': ' + k + ' (' + bo[k].status + ')');
        if (st[k].length > 1) seen.revisions++;
      }
      // a row the board does not list is given no belt by the pass
      for (const k of Object.keys(st)) if (!bo[k]) for (const r of st[k]) { seen.studioOnly++; assert.equal(r.belt, '', tag + ': ' + k + ' is on no board, so on no belt'); }
      // the belts frozen under bags are the same
      const memo = (s, key) => JSON.parse(s.store[key] || '{}');
      assert.deepEqual(memo(S, 'studio_yqm_belts_v1'), memo(B, 'fids_yqm_belts_v1'), tag + ': the frozen belts');
      if (Object.keys(memo(S, 'studio_yqm_belts_v1')).length) seen.memos++;
    }
    // a TV switched on now, with nothing frozen yet, agrees with a board switched on now
    const bo = onBoard(boardPage(), A, at), st = await onStudio(studioPage(), A, at);
    for (const k of Object.keys(bo)) for (const r of st[k]) assert.equal(r.belt, bo[k].belt, name + ' fresh: ' + k);
  }
  assert.ok(seen.rows > 300 && seen.belt2 > 100, JSON.stringify(seen));
  assert.ok(seen.belt1 > 0, 'some flight shares belt 2 and goes to belt 1: ' + JSON.stringify(seen));
  assert.ok(seen.memos > 0 && seen.studioOnly > 0, JSON.stringify(seen));
  // the evening of 2026-10-02 holds AC2040Z over AC2040 among the rows the worker remembered
});

test('a belt the router brings from another source is not Moncton\'s: the board and the Studio deal 2 or 1 the same', async () => {
  const [name, at] = SAVED[0];
  const A = answerOf(name);
  for (const f of A.arr.list) { f.arrival = f.arrival || {}; f.arrival.baggageBelt = '3'; }
  for (const dm of [-30, 0, 60]) {
    const bo = onBoard(boardPage(), A, at + dm * MIN), st = await onStudio(studioPage(), A, at + dm * MIN);
    let n = 0;
    for (const k of Object.keys(bo)) for (const r of st[k]) {
      assert.equal(r.belt, bo[k].belt, k);
      if (r.belt) n++;
    }
    assert.ok(n > 0);
    for (const k of Object.keys(st)) for (const r of st[k]) assert.ok(r.belt === '' || r.belt === '1' || r.belt === '2', k + ' ' + r.belt);
  }
});

test('a revision of the airport (AC2040Z over AC2040) is one flight with one belt, as the boards fold it', async () => {
  // the evening of 2026-10-01 as the list showed it then: the rows the worker
  // later remembered, listed again, at the minutes around AC2040Z landing
  const [name] = SAVED[0];
  const A = answerOf(name);
  A.arr.list = A.arr.list.concat(A.arr.kept);
  A.arr.kept = [];
  const at = Date.parse('2026-10-02T00:52:00Z');
  let folded = 0;
  for (const dm of [-40, -10, 0, 20]) {
    const bo = onBoard(boardPage(), A, at + dm * MIN), st = await onStudio(studioPage(), A, at + dm * MIN);
    for (const k of Object.keys(bo)) {
      for (const r of st[k]) assert.equal(r.belt, bo[k].belt, dm + ' min: ' + k);
      if (st[k].length > 1 && st[k].some((r) => r.revision)) { folded++; assert.ok(bo[k].belt, k + ' has a belt'); }
    }
  }
  assert.ok(folded >= 4, 'AC2040 and AC2040Z are both on the Studio list, on the belt of the boards (' + folded + ')');
});

// ── (c) ITS OWN KEY ──────────────────────────────────────────────────────
test('the Studio freezes its belts under its own key, and keeps them across a reload', async () => {
  const [name, at] = SAVED[0];
  const A = answerOf(name);
  const S = studioPage();
  const first = await onStudio(S, A, at + 30 * MIN);
  assert.deepEqual(Object.keys(S.store), ['studio_yqm_belts_v1'], 'the board\'s fids_yqm_belts_v1 and the phone\'s app_yqm_belts_v1 are left alone');
  const frozen = JSON.parse(S.store.studio_yqm_belts_v1);
  assert.ok(Object.keys(frozen).length > 0);
  for (const k of Object.keys(frozen)) assert.ok(frozen[k].b === '1' || frozen[k].b === '2', k);
  // a reload of the TV (a new page, the same storage) reads them back
  const again = studioPage();
  Object.assign(again.store, S.store);
  const second = await onStudio(again, A, at + 30 * MIN);
  assert.deepEqual(second, first);
  // a page with no storage still deals the belts, and keeps nothing
  const bare = studioPage();
  bare.ctx.localStorage = undefined;
  const third = await onStudio(bare, A, at + 30 * MIN);
  assert.deepEqual(third, first);
});

// ── (d) EVERY OTHER AIRPORT, AND MONCTON'S DEPARTURES ────────────────────
test('every other airport, and Moncton\'s departures, are exactly as before', async () => {
  const inMinutes = (m) => new Date(Date.now() + m * MIN).toISOString().replace(/\.\d+Z$/, 'Z');
  const arrRow = (number, status, belt, minutes, from) => ({ number, status, airline: { iata: number.slice(0, 2), name: 'Air Canada' },
    arrival: { baggageBelt: belt, airline: { iata: number.slice(0, 2), name: 'Air Canada' }, scheduledTime: { utc: inMinutes(minutes) } },
    departure: { airport: { name: 'Toronto', iata: from || 'YYZ' } } });
  const depRow = (number, status, gate, minutes) => ({ number, status, airline: { iata: number.slice(0, 2), name: 'Air Canada' },
    departure: { gate, airline: { iata: number.slice(0, 2), name: 'Air Canada' }, scheduledTime: { utc: inMinutes(minutes) } }, arrival: { airport: { name: 'Toronto', iata: 'YYZ' } } });
  const lists = {
    arrivals: [arrRow('AC 2001', 'Arrived', '1', -40), arrRow('AC 2002', 'Expected', '4', 10), arrRow('AC 2003', 'Expected', '', 15), arrRow('TS 2004', 'Expected', '3', 120, 'CUN')],
    departures: [depRow('AC 1001', 'Boarding', '4', 20), depRow('AC 1002', 'Expected', '2', 60)]
  };
  const router = async (iata, dir) => clone(dir === 'Arrival' ? { arrivals: lists.arrivals } : { departures: lists.departures });
  const before = (values, direction) => values.map((f) => Data.normalizeOperationalFlight(f, direction, null));
  for (const iata of ['YHZ', 'YYZ', 'MIA', 'BOS', '']) {
    const store = {};
    const scope = { localStorage: { getItem: (k) => store[k] || null, setItem: (k, v) => { store[k] = v; } } };
    const adapter = Data.operationalReadOnlyAdapter(router, { iata }, scope);
    assert.deepEqual(clone(await adapter.flights('departures')), clone(before(lists.departures, 'departures')), iata);
    assert.deepEqual(clone(await adapter.flights('arrivals')), clone(before(lists.arrivals, 'arrivals')), iata);
    assert.deepEqual(store, {}, iata + ' keeps nothing');
  }
  // Moncton: departures as before; arrivals change their belt alone
  const store = {};
  const scope = { localStorage: { getItem: (k) => store[k] || null, setItem: (k, v) => { store[k] = v; } } };
  const adapter = Data.operationalReadOnlyAdapter(router, { iata: 'yqm' }, scope);
  assert.deepEqual(clone(await adapter.flights('departures')), clone(before(lists.departures, 'departures')));
  const rows = await adapter.flights('arrivals');
  const old = before(lists.arrivals, 'arrivals');
  rows.forEach((r, i) => {
    const { belt, ...rest } = r;
    const { belt: oldBelt, ...oldRest } = old[i];
    assert.deepEqual(clone(rest), clone(oldRest), r.flight);
  });
  // AC 2001 landed 40 min ago (its bags held belt 2 for 20), AC 2002 and AC 2003 five minutes apart:
  // the later one goes to belt 1; the sun charter from Cancun, later, clears customs on belt 2
  assert.deepEqual(rows.map((r) => r.belt), ['2', '2', '1', '2']);
  assert.deepEqual(Object.keys(store), ['studio_yqm_belts_v1']);
});

// ── (e) PINS ─────────────────────────────────────────────────────────────
test('the pass runs on Moncton arrivals only, after the departures are read, as the player reads them', () => {
  const adapter = sdFn('function operationalReadOnlyAdapter(routerFetch, airport, scope) {');
  assert.match(adapter, /if \(mode === 'dep'\) lastDepartures = values;/);
  assert.match(adapter, /if \(mode === 'arr' && String\(context\.iata \|\| ''\)\.toUpperCase\(\) === 'YQM'\) yqmBeltPass\(shown, rows, ctx, page, values, lastDepartures, context\.timezone\);/);
  assert.equal((SD.match(/yqmBeltPass\(/g) || []).length, 2, 'defined once, called once');
  assert.match(PLAYER, /dataAdapter = StudioData\.operationalReadOnlyAdapter\(routerFetch, airport\);/);
  assert.match(PLAYER, /try \{ flightRows = await dataAdapter\.flights\('departures'\); noteList\('departures'\); \} catch \(error\) \{ failed \+= 1; \}\n {4}try \{ arrivalRows = await dataAdapter\.flights\('arrivals'\); noteList\('arrivals'\); \} catch \(error\) \{ failed \+= 1; \}/);
  // the copies never write to the flights of the answer
  const row = sdFn('function yqmBeltRow(flight, code) {');
  assert.doesNotMatch(row, /\bf\.[A-Za-z_]+\s*=[^=]/);
});
