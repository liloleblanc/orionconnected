'use strict';

// v24297 — ONE CLOCK FOR BOARDING AND FINAL CALL (decision of 2026-12-26).
//
// Each departures board and gate TV used to turn a flight to Boarding and
// Final call by its own clock (Date.now()), so a TV whose clock is a few
// minutes off turned early or late. Now the board's word (render,
// _fidsShownRow) and everything the gate decides about its departure (the
// pick, the key, the door word, the countdown, the signs, the boarding
// sequence, the close band, the lists and cards, the one-second tick, the
// walking picks) read one page clock, _fidsFlightNow in fids-core.js: the
// time of the proxy once the brain has answered (FidsStatus.now, which reads
// js/brain-ask.js serverNow), else the time of the device as before.
//
// Here:
//   (a) the clock itself: the proxy when the brain answers, the device
//       without, a small step back held, a large one taken;
//   (b) a Halifax departure (AC2057, gate 16, boarding by the clock): with
//       the TV three hours behind or ahead, the real gate key and the board's
//       word turn at the same minute of the proxy as on a TV whose clock is
//       right, and never a minute before; with no brain, each equals what the
//       clock of the device gives;
//   (c) the moment a screen saw the door open (_gateDepsSeen, _doorSaid.t)
//       is on the flight clock;
//   (d) pins: every site reads the flight clock, and the sites that stay on
//       the clock of the device (the rows the board lists, the arrival with
//       no departure, the day line, the painted day, the header clock) still
//       do.
//
// A page whose brain never answered is a separate page that never had
// ocBrain: taking it away from a loaded page is not the same on every Node
// (Node 20 keeps a copy on the context after a delete).

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const fixture = (name) => fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8');
const workerPath = path.join(root, 'workers', 'fids-proxy.js');
const CORE = read('fids-current/js/fids-core.js');
const GIDS = read('fids-current/gids.html');
const REMEMBRANCE = read('fids-current/js/remembrance.js');
const MIN = 60000, HOUR = 3600000;

// Halifax wall clock (ADT, UTC-3) as an instant, and back.
const H = (d, hh, mm) => Date.UTC(2026, 8, d, hh + 3, mm);
const hmAdt = (ts) => new Date(ts - 3 * HOUR).toISOString().slice(11, 16);
const YHZ_NOW = Date.parse('2026-09-04T23:30:00-03:00');

// A page: the scripts of the board in a vm, with the clock of the device
// (clock.dev, Date) and, when it has a brain, the clock of the proxy
// (clock.srv, ocBrain.serverNow).
function page(ap, withBrain) {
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
  const clock = { dev: Date.now(), srv: Date.now() };
  const DateX = class extends Date {
    constructor(...a) { if (a.length) super(...a); else super(clock.dev); }
    static now() { return clock.dev; }
  };
  const apSel = { value: ap };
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
    Date: DateX,
    console: { log() {}, warn() {}, error() {}, info() {}, debug() {} }, localStorage: ls, sessionStorage: ls, document,
    navigator: { userAgent: 'node', language: 'en' }, fetch: () => new Promise(() => {}), performance: { now: () => clock.dev },
    location: { search: '?ap=' + ap, hostname: 'localhost', href: 'http://localhost/gids.html?ap=' + ap, pathname: '/gids.html', origin: 'http://localhost' },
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
  if (withBrain) ctx.ocBrain = { serverNow: () => clock.srv };
  return { ctx, the: (n) => ctx.__the(n), clock };
}

// The Halifax departures of the saved board, read by the page as the board
// reads them (the worker parser, mapADB, the revision collapse), at a moment
// when both clocks agree.
let _yhz = null;
async function yhzRaw() {
  if (!_yhz) {
    const W = await import(workerPath);
    _yhz = {
      dep: W.yhzParseBoard(fixture('yhz-departures-sample.html'), true, YHZ_NOW),
      arr: W.yhzParseBoard(fixture('yhz-arrivals-sample.html'), false, YHZ_NOW)
    };
  }
  return _yhz;
}
async function halifaxGate(withBrain) {
  const raw = await yhzRaw();
  const P = page('YHZ', withBrain);
  const t = H(5, 4, 0);
  P.clock.dev = t; P.clock.srv = t;
  const dep = { departures: JSON.parse(JSON.stringify(raw.dep)) }, arr = { arrivals: JSON.parse(JSON.stringify(raw.arr)) };
  P.the('_fidsSetLookahead')(dep, arr);
  const data = P.the('data');
  data.dep = P.the('_fidsCollapseRevisions')(P.the('mapADB')(dep, 'dep'), 'America/Halifax');
  data.arr = P.the('_fidsCollapseRevisions')(P.the('mapADB')(arr, 'arr'), 'America/Halifax');
  P.the("screenType = 'gate'");
  P.the("subScreenVal = '16'");
  const row = data.dep.find((r) => r.flight === 'AC2057');
  assert.ok(row, 'AC2057 is on the list');
  assert.equal(row.gate, '16');
  return { P, row };
}

// For every minute of the proxy from 04:20 to 05:30, the TV clock set to the
// proxy plus a skew: the door word in the real gate key, and the board word
// render() prints (_fidsShownRow on the clock render hands it).
function sweep(G, skew) {
  const { P, row } = G;
  const key = P.the('getDedicatedRenderKey');
  const shown = P.the('_fidsShownRow');
  const flightNow = P.the('_fidsFlightNow');
  const out = [];
  for (let Pt = H(5, 4, 20); Pt <= H(5, 5, 30); Pt += MIN) {
    P.clock.srv = Pt; P.clock.dev = Pt + skew;
    const k = JSON.parse(key());
    const first = k.first && k.first.flight === 'AC2057' ? k.first : null;
    const b = shown(row, flightNow(), 'YHZ');
    out.push({
      Pt,
      door: first ? first.door : null,
      board: b === row ? '' : b.status,
      // what main read: the clock of this device
      deviceDoor: P.the('_gateDoorFor')(row, P.ctx.Date.now(), 'YHZ').word,
      deviceBoard: (() => { const x = shown(row, P.ctx.Date.now(), 'YHZ'); return x === row ? '' : x.status; })(),
      flightNow: flightNow(), deviceNow: P.ctx.Date.now()
    });
  }
  return out;
}
const firstAt = (list, field, word) => { const m = list.find((x) => x[field] === word); return m ? hmAdt(m.Pt) : null; };

// ── (a) the clock ───────────────────────────────────────────────────────────

test('(a) the flight clock: the proxy once the brain answers, the device without; a step back of five seconds or less is held', () => {
  const P = page('YHZ', true);
  const fnow = P.the('_fidsFlightNow');
  const T = Date.UTC(2026, 11, 26, 15, 0, 0);
  P.clock.dev = T - 3 * HOUR; P.clock.srv = T;
  assert.equal(fnow(), T, 'the brain answers: the proxy');
  assert.equal(P.ctx.FidsStatus.now(), T, 'the same clock as FidsStatus.now');
  P.clock.srv = T - 2000; assert.equal(fnow(), T, 'a 2 s step back is held');
  P.clock.srv = T - 5000; assert.equal(fnow(), T, 'a 5 s step back is held');
  P.clock.srv = T + 1000; assert.equal(fnow(), T + 1000, 'forward again');
  P.clock.srv = T + 1000 - 5001; assert.equal(fnow(), T - 4001, 'a step back over 5 s goes through');
  P.clock.srv = T + 3 * HOUR; assert.equal(fnow(), T + 3 * HOUR, 'a clock set forward goes through');
  P.clock.srv = T; assert.equal(fnow(), T, 'a clock set back by hours goes through');
  // the brain stops correcting (serverNow falls back on the device)
  P.clock.srv = P.clock.dev; assert.equal(fnow(), T - 3 * HOUR, 'serverNow back on the device: taken');
  // a brain that answers nothing usable is no brain
  P.ctx.ocBrain = { serverNow: () => NaN };
  P.clock.dev = T + 7 * HOUR; assert.equal(fnow(), T + 7 * HOUR, 'NaN: the device');

  const N = page('YHZ', false);
  assert.equal(N.ctx.ocBrain, undefined, 'a page that never had a brain');
  N.clock.dev = T; assert.equal(N.the('_fidsFlightNow')(), T, 'no brain: the device');
  N.clock.dev = T + MIN; assert.equal(N.the('_fidsFlightNow')(), T + MIN);
});

// ── (b) Halifax AC2057 on three clocks ─────────────────────────────────────

test('(b) Halifax AC2057: the gate key and the board turn Boarding and Final call at the same minute of the proxy, whatever the TV clock says', async () => {
  const right = sweep(await halifaxGate(true), 0);
  // the TV whose clock is right: 04:40 Boarding, 05:00 Final call, on both
  assert.equal(firstAt(right, 'door', 'boarding'), '04:40');
  assert.equal(firstAt(right, 'door', 'final'), '05:00');
  assert.equal(firstAt(right, 'board', 'boarding'), '04:40');
  assert.equal(firstAt(right, 'board', 'final'), '05:00');
  for (const x of right) assert.equal(x.board, x.door || '', hmAdt(x.Pt) + ': the board and the gate agree');

  for (const skew of [-3 * HOUR, 3 * HOUR, -4 * MIN, 4 * MIN]) {
    const off = sweep(await halifaxGate(true), skew);
    const label = 'TV ' + (skew / MIN) + ' min';
    for (let i = 0; i < right.length; i++) {
      assert.equal(off[i].door, right[i].door, label + ' ' + hmAdt(right[i].Pt) + ': the gate key door word');
      assert.equal(off[i].board, right[i].board, label + ' ' + hmAdt(right[i].Pt) + ': the board word');
      assert.equal(off[i].flightNow, off[i].Pt, label + ': the flight clock is the proxy');
    }
    // the clock of the device alone would have turned them at another minute
    const dev = firstAt(off, 'deviceDoor', 'boarding');
    assert.notEqual(dev, '04:40', label + ': the device clock turns elsewhere (' + dev + ')');
  }
});

test('(b) with no brain the flight clock is the device clock: each word is the one the clock of the device gives', async () => {
  for (const skew of [0, -3 * HOUR, 4 * MIN]) {
    const G = await halifaxGate(false);
    const list = sweep(G, skew);
    for (const x of list) {
      assert.equal(x.flightNow, x.deviceNow);
      if (x.door !== null) assert.equal(x.door, x.deviceDoor, hmAdt(x.Pt));
      assert.equal(x.board, x.deviceBoard, hmAdt(x.Pt));
    }
  }
});

// ── (c) the moment the screen saw the door open ────────────────────────────

test('(c) _gateDepsSeen: the moment the door opened is on the flight clock', () => {
  const T = Date.UTC(2026, 11, 26, 15, 0, 0);
  const doorT = (withBrain, skew) => {
    const P = page('YHZ', withBrain);
    P.clock.srv = T; P.clock.dev = T + skew;
    const seen = P.the('_gateDepsSeen');
    const row = (st) => ({ flight: 'AC123', airline: 'AC', gate: '12', _sortTs: T + 40 * MIN, status: st, time: '11:40' });
    seen([row('ontime')], 'YHZ', P.ctx.Date.now());
    P.clock.srv = T + MIN; P.clock.dev = T + MIN + skew;
    const r2 = row('boarding');
    seen([r2], 'YHZ', P.ctx.Date.now());
    return { t: r2._doorSaid && r2._doorSaid.t, srv: P.clock.srv, dev: P.clock.dev };
  };
  for (const skew of [0, -3 * HOUR, 3 * HOUR, 4 * MIN]) {
    const b = doorT(true, skew);
    assert.equal(b.t, b.srv, 'brain, TV ' + skew / MIN + ' min: the proxy');
    const n = doorT(false, skew);
    assert.equal(n.t, n.dev, 'no brain, TV ' + skew / MIN + ' min: the device, as before');
  }
});

// ── (d) pins ───────────────────────────────────────────────────────────────

function fnSrc(name) {
  const at = CORE.indexOf('\nfunction ' + name + '(');
  assert.ok(at >= 0, name);
  const next = CORE.indexOf('\nfunction ', at + 10);
  return CORE.slice(at, next);
}

test('(d) every site of the departure reads the flight clock', () => {
  const clock = fnSrc('_fidsFlightNow');
  assert.match(clock, /window\.FidsStatus/);
  assert.match(clock, /if \(last > t && last - t <= 5000\) return last;/);
  assert.match(clock, /if \(typeof t !== 'number' \|\| !isFinite\(t\)\) t = Date\.now\(\);/);
  // the gate key, the tick and the paint
  const key = fnSrc('getDedicatedRenderKey');
  assert.match(key, /const _fltNow2 = _fidsFlightNow\(\);/);
  assert.match(key, /_gateFlightsAt\(subScreenVal, _fltNow2\)/);
  assert.match(key, /door:_gateDoorFor\(first, _fltNow2, iata\)\.word/);
  const tick = fnSrc('updateDedicatedTimeOnly');
  assert.match(tick, /const _nowMs3 = _fidsFlightNow\(\);/);
  const paint = fnSrc('renderDedicatedScreen');
  assert.match(paint, /const _nowMs = _fidsFlightNow\(\);/);
  assert.match(paint, /_gateStageTerm\(currentFlight, _nowMs\) \+ '\|' \+ _gateDoorFor\(currentFlight, _nowMs, iata\)\.word/);
  assert.equal((paint.match(/flightNow: _nowMs/g) || []).length, 2, 'the phone-width gate and uxgGateHtml get the one instant');
  const uxg = fnSrc('uxgGateHtml');
  assert.match(uxg, /var _doorNow = \(typeof ctx\.flightNow === 'number' && isFinite\(ctx\.flightNow\)\) \? ctx\.flightNow : _fidsFlightNow\(\);/);
  assert.equal((uxg.match(/var _doorNow =/g) || []).length, 1, 'one instant per paint');
  assert.doesNotMatch(uxg, /_doorNow = Date\.now\(\)/);
  for (const re of [/Math\.round\(\(effectiveDepTs - _doorNow\) \/ 60000\)/, /_gateInbLateNotice\([^)]*_doorNow\)/,
    /_gateCloseInfo\([^)]*_doorNow, iata/, /_gateSbColHtml\(window\._gateCardsModel, _doorNow\)/,
    /_gateCloseBandInfo\([^)]*_doorNow, iata/, /FIDSBoardSeq\.stageAt\(p, _doorNow\)/]) assert.match(uxg, re);
  assert.match(fnSrc('renderMobileGateHtml'), /_gateDoorFor\(currentFlight, ctx\.flightNow \|\| _fidsFlightNow\(\), iata\)/);
  // Later at this gate: the same pick as the paint
  assert.match(fnSrc('_gateLaterKeyNow'), /_gateLaterModel\(subScreenVal, _fidsFlightNow\(\), iata\)/);
  assert.equal((CORE.match(/_gateLaterModel\(subScreenVal, Date\.now\(\), iata\)/g) || []).length, 0);
  // the board: the word on the flight clock, the rows on the device
  const rs = CORE.lastIndexOf('function render() {');
  const render = CORE.slice(rs, CORE.indexOf('\nfunction ', rs + 10));
  assert.match(render, /const nowTs {2}= Date\.now\(\);\s*(\/\/[^\n]*\n\s*)*const _fltNowTs = _fidsFlightNow\(\);/);
  assert.match(render, /_fidsShownRow\(f, _fltNowTs, _apUpBoard\)/);
  // the gate cards, the deck and the silence card (guarded: tests lift them alone)
  const G = "\\(typeof _fidsFlightNow === 'function'\\) \\? _fidsFlightNow\\(\\) : Date\\.now\\(\\)";
  assert.equal((CORE.match(new RegExp('_gateCardHtml\\(type, _gateCardsLive\\(\\), ' + G, 'g')) || []).length, 2);
  assert.match(CORE, new RegExp('var _gcDue = _gateCardsDue\\(_gateCardsLive\\(\\), ' + G + '\\);'));
  assert.match(REMEMBRANCE, new RegExp('_gateCardsDue\\(_gateCardsLive\\(\\), ' + G + '\\)'));
  // the moment the door opened
  assert.match(fnSrc('_gateDepsSeen'), /d\._doorSaid\.t = Number\(now\) \+ \(isFinite\(_tAhead\) \? _tAhead : 0\);/);
  // the three walking picks on one clock (gids.html runs the last of them)
  assert.match(fnSrc('updateSubScreens'), /_gateLiveGates\(flights, \(typeof _fidsFlightNow === 'function'\) \? _fidsFlightNow\(\) : 0\)/);
  assert.match(CORE, new RegExp('var gates = _gateLiveGates\\(data\\.dep, ' + G + '\\);'));
  assert.match(GIDS, /_live = _gateLiveGates\(data\.dep, \(typeof _fidsFlightNow === 'function'\) \? _fidsFlightNow\(\) : 0\) \|\| \[\];/);
  assert.doesNotMatch(GIDS, /_gateLiveGates\(data\.dep\)/);
});

test('(d) what stays on the clock of the device', () => {
  const key = fnSrc('getDedicatedRenderKey');
  assert.match(key, /const _nowMs2 = Date\.now\(\);/);
  assert.match(key, /_gateArrivalsAt\(subScreenVal, _nowMs2, iata, true\)/, 'the arrival with no departure');
  const tick = fnSrc('updateDedicatedTimeOnly');
  assert.match(tick, /_gateArrivalOnlyEta\(window\._gateInbound, Date\.now\(\)\)/, 'the arrival card');
  assert.match(tick, /zonedDateOrdinal\(Date\.now\(\), _pDay\.tz\)/, 'the day line, as the painted day');
  assert.match(fnSrc('_gateNotePaintedDay'), /zonedDateOrdinal\(Date\.now\(\), tz \|\| 'UTC'\)/);
  const rs = CORE.lastIndexOf('function render() {');
  const render = CORE.slice(rs, CORE.indexOf('\nfunction ', rs + 10));
  assert.match(render, /const nowTs {2}= Date\.now\(\);/, 'which rows the board lists');
  // the flight-status rules and the brain are not touched by this clock
  assert.doesNotMatch(read('fids-current/js/flight-status.js'), /_fidsFlightNow/);
  assert.doesNotMatch(read('fids-current/js/brain-ask.js'), /_fidsFlightNow/);
  // the dead legacy countdown (never drawn) is gone, with its English ' HR '
  assert.doesNotMatch(CORE, /getBoardingCountdown|gate-countdown-big/);
  // no new Intl, and no apostrophe in the comments of this part
  assert.doesNotMatch(fnSrc('_fidsFlightNow'), /Intl\./);
  const block = CORE.slice(CORE.indexOf('// v24297 - ONE CLOCK FOR BOARDING AND FINAL CALL'), CORE.indexOf('function _fidsFlightNow()'));
  assert.ok(block.length > 100);
  assert.doesNotMatch(block, /'/);
});
