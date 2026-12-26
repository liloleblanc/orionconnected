'use strict';
// ════════════════════════════════════════════════════════════════════════
// PHONE: A PAGE FOR A GATE, A PAGE FOR A BELT (v24262)
//
// Tapping the gate (or the belt) on a flight's card of fids-current/app.html
// opens the page of that gate (belt); ?gate=4 and ?belt=2 open it directly.
//   1. Which flights a gate lists (seeded days, past midnight, a moved gate,
//      a cancelled flight, boarding first) and which a belt lists (two on one
//      belt, landed, still to come), from the rows the app's list has, by the
//      app's own rules (followSteps, isDone), with no second one.
//   2. The links: a gate, a belt, a flight number, a terminal, what is not a
//      gate; one nobody names says so, and nothing is guessed. A terminal parts
//      a number only where it is two doors, by the airports' own captured feeds.
//   3. Back returns to the step the reader came from, at every depth.
//   4. No new request: the page asks for what a card asks for, no more.
//   5. Every new word in the nine languages; the empty gate says the wall's
//      own words.
// Drawn, at two sizes and in four languages:
// tests/phone-gate-and-belt-pages-render.test.js.
// ════════════════════════════════════════════════════════════════════════
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const BS = require('../fids-current/js/board-strings.js');

const ROOT = path.resolve(__dirname, '..');
const rd = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const APP = rd('fids-current/app.html');
const MIN = 60000, H = 3600000;
const NOW = Date.UTC(2026, 11, 18, 21, 20);   // 17:20 in Moncton

function fnOf(name) {
  const at = APP.search(new RegExp('\\n(?:async )?function ' + name + '\\('));
  assert.ok(at >= 0, name + ' must exist');
  let i = APP.indexOf('{', APP.indexOf(')', at)), d = 0;
  for (; i < APP.length; i++) {
    const c = APP[i];
    if (c === "'" || c === '"') { const q = c; for (i++; i < APP.length && APP[i] !== q; i++) if (APP[i] === '\\') i++; continue; }
    if (c === '/' && APP[i + 1] === '/') { i = APP.indexOf('\n', i); continue; }
    if (c === '{') d++; else if (c === '}' && --d === 0) return APP.slice(at + 1, i + 1) + '\n';
  }
  throw new Error(name + ' never closes');
}
const line = (re) => { const m = re.exec(APP); assert.ok(m, String(re)); return m[0] + '\n'; };
// the pages' own part of the app, whole
const AT = APP.indexOf('// ── v24262 — A PAGE FOR A GATE, A PAGE FOR A BELT');
const END = APP.indexOf("window.addEventListener('popstate',function(){closeFlight(true);closeHotels(true);});", AT);
assert.ok(AT > 0 && END > AT, 'the pages stand before the old popstate rule');
const PAGES = APP.slice(AT, END);

// The pages' code over a small stand-in for the document and the history:
// what is drawn is not the subject here (the rendered check draws it).
function app(opts) {
  const els = {};
  const el = (id) => els[id] || (els[id] = { id, _c: new Set(), scrollTop: 0, innerHTML: '', hidden: false, textContent: '', style: {},
    classList: { add: (c) => els[id]._c.add(c), remove: (c) => els[id]._c.delete(c), contains: (c) => els[id]._c.has(c), toggle: (c, on) => { if (on) els[id]._c.add(c); else els[id]._c.delete(c); } },
    setAttribute() {}, getAttribute: () => null, querySelector: () => null, querySelectorAll: () => [], cloneNode: () => ({ removeAttribute() {}, outerHTML: '' }) });
  const steps = [{ state: null, url: 'https://app.test/app?ap=' + (opts.ap || 'YQM') + (opts.q || '') }]; let cur = 0;
  const listeners = { popstate: [], keydown: [] };
  const go = (n) => { const to = cur + n; if (to < 0 || to >= steps.length || !n) return; cur = to; ctx.location.href = steps[cur].url;
    const e = { state: steps[cur].state, stopImmediatePropagation() { this.stopped = true; } };
    for (const f of listeners.popstate) { f(e); if (e.stopped) return; }
    ctx.closeFlight(true); };   // the app's own rule, after the pages'
  const calls = [];
  const ctx = {
    URL, Date, console, calls, els, location: { href: steps[0].url },
    history: { get state() { return steps[cur].state; },
      pushState: (s, _t, u) => { steps.splice(cur + 1); steps.push({ state: JSON.parse(JSON.stringify(s)), url: u ? String(u) : steps[cur].url }); cur++; ctx.location.href = steps[cur].url; },
      replaceState: (s, _t, u) => { steps[cur] = { state: s == null ? null : JSON.parse(JSON.stringify(s)), url: u ? String(u) : steps[cur].url }; ctx.location.href = steps[cur].url; },
      back: () => go(-1), go },
    document: { getElementById: el, querySelectorAll: () => [], addEventListener: (t, f) => listeners[t] && listeners[t].push(f), fonts: { addEventListener() {} } },
    window: { addEventListener: (t, f) => listeners[t] && listeners[t].push(f) },
    getComputedStyle: () => ({ fontSize: '0' }), setTimeout: () => 0, clearTimeout() {},
    CURAP: opts.ap || 'YQM', DIR: opts.dir || 'dep', FLIGHTS: opts.list || [], LOADED: opts.loaded !== false, CACHE: opts.cache || {}, FEED: null,
    YQM_BELT_MAIN: '2', YQM_BELT_OVERFLOW: '1', BOOT_GATE: opts.gate || '', BOOT_BELT: opts.belt || '',
    DETAIL_F: null, DETAIL_K: '', WX_ON: true, ACI: {}, AIRLINE: { AC: 'Air Canada', WS: 'WestJet', UA: 'United' }, TRK_DOOR: '', IC_CAL: '', IC_OFF: '', BoardStrings: BS,
    langRes: () => opts.lang || 'en', T: (k) => k, esc: (s) => String(s), svg: () => '', capFirst: (s) => s,
    dayLabel: (d) => 'DAY ' + d, apToday: () => '2026-12-18', statusOf: (f) => ({ c: f.state, t: f.state }), timeAt: () => '', clk: (s) => s, clkText: (s) => s, wmUrls: () => null,
    skeletonHtml: () => 'WAIT', emptyHtml: (a, t) => t, feedDownText: () => 'FEED DOWN', feedDownName: () => '', CITY: { YSJ: 'Saint John' },
    tileHtml: () => '', wmHtml: () => '', airlineName: (f) => f.airline, placeHtml: (f) => f, cardPlace: (f) => f.cityIata, dispIata: (c) => c,
    heroColors: () => ({ bg: '#000', ink: '#fff' }), heroBrand: () => '', opLogoHtml: () => '', liveryImg: () => '', acPlane: () => ({ nm: 'PLANE' }), wxCodeOf: (f) => f.cityIata, wxTemp: () => '',
    wxKick: (c) => calls.push('wx ' + c.join()), acKick: (f) => calls.push('ac ' + f.flight), trkStop() {}, detailNow: () => null,
    openFlight: (f) => { const open = el('detail')._c.has('show'); ctx.DETAIL_F = f; ctx.DETAIL_K = ctx.flightKey(f); el('detail')._c.add('show'); calls.push('open ' + f.flight);
      if (!open) ctx.history.pushState({ appDetail: 1, k: ctx.DETAIL_K, n: ctx.plDepth() + 1 }, ''); },
    closeFlight: (fromPop) => { if (!el('detail')._c.has('show')) return; if (!fromPop && ctx.history.state && ctx.history.state.appDetail) { ctx.history.back(); return; } el('detail')._c.delete('show'); ctx.DETAIL_F = null; ctx.DETAIL_K = ''; }
  };
  vm.createContext(ctx);
  vm.runInContext([line(/^const TRK_FRESH_MS=[^\n]*/m), line(/^const TRK_WINDOW_MS=[^\n]*/m), line(/^const TRK_TAXI_MS=[^\n]*/m), line(/^var BIDS_WINDOW_TRAIL_MS = [^\n]*/m),
    fnOf('adbTs'), fnOf('b5LandedTs'), fnOf('inboundHasArrived'), fnOf('inboundOnStand'), fnOf('trkBoardRow'), fnOf('trkKm'), fnOf('followSteps'), fnOf('isDone'), fnOf('movedTime'), fnOf('flightKey'), fnOf('trkFill'),
    fnOf('timeHtml'), fnOf('pillHtml'), fnOf('slotHtml'), fnOf('flightNo'), fnOf('viaHtml'), fnOf('placeCodes'),
    PAGES, 'this.at=()=>PL&&{kind:PL.kind,key:PL.key,term:PL.term,q:PL.q,name:PL.name};this.rows=()=>PL_ROWS;this.NOTE=PL_NOTE;this.TWICE=PL_TWICE;'].join('\n'), ctx);
  ctx.body = () => els.plBody ? els.plBody.innerHTML : '';
  ctx.url = () => steps[cur].url; ctx.step = () => cur; ctx.up = (id) => !!(els[id] && els[id]._c.has('show'));
  // what is on the screen: the page, or a flight's card, whichever is on top
  ctx.seen = () => (ctx.up('plPage') && !(ctx.up('detail') && els.detail._c.has('over'))) ? 'page ' + ctx.at().kind + ' ' + ctx.at().key : ctx.up('detail') ? 'card ' + ctx.DETAIL_F.flight : 'list';
  return ctx;
}
const hm = (t) => new Date(t - 4 * H).toISOString().slice(11, 16), dayOf = (t) => new Date(t - 4 * H).toISOString().slice(0, 10);
function dep(flight, off, gate, extra) {
  const ts = NOW + off * MIN;
  return Object.assign({ dir: 'dep', flight, airline: flight.slice(0, 2), state: 'ontime', _ts: ts, _revTs: null, _effTs: ts, schedTime: hm(ts), estTime: hm(ts), schedDate: dayOf(ts), gate, belt: '', terminal: '', cityIata: 'YUL', codeshares: [] }, extra || {});
}
function arr(flight, off, belt, extra) { return Object.assign(dep(flight, off, '3'), { dir: 'arr', belt, _offAct: 0, _offEst: 0, _actualArrTime: null, _liveDown: null, _stExplicit: false }, extra || {}); }
const DOWN = (off, st) => ({ state: st ? 'arrived' : 'landed', _stExplicit: true, _revTs: NOW + off * MIN, _liveDown: { t: NOW + off * MIN, st: st ? 1 : 0 } });
const P = (kind, key, term) => ({ kind, key, term: term || '', q: key });
const names = (l) => l.map((f) => f.flight).join(' ');

// ── 1. WHICH FLIGHTS ─────────────────────────────────────────────────────
test('a gate lists what still leaves from it, in the order it leaves', () => {
  const list = [
    dep('AC1', -20, '4', { state: 'departed' }),
    dep('AC2', 45, '4', { state: 'delayed', _revTs: NOW + 200 * MIN }),    // moved past the next one
    dep('AC3', 60, '4', { state: 'cancelled' }),
    dep('AC4', 70, '4'),
    dep('AC5', 80, '5'),
    dep('AC6', 90, ''),                                                     // no gate yet: at no gate's page
    dep('AC7', 12 * 60 + 10, '4'),                                          // 05:30 tomorrow
    dep('AC8', 100, '4', { state: 'diverted' })
  ];
  const A = app({ list });
  const m = A.plModel(P('gate', '4'), list, NOW);
  assert.equal(m.next.flight, 'AC4', 'the first by the airport\'s new times');
  assert.equal(names(m.later), 'AC2 AC7');
  assert.equal(m.known, true);
  // the day line before tomorrow's flight, and none before today's
  A.openPlace(P('gate', '4'));
  assert.equal((A.body().match(/DAY /g) || []).length, 1);
  assert.match(A.body(), /DAY 2026-12-19/);
});

test('the flight the airport is boarding is the gate\'s flight, whatever is due before it', () => {
  for (const state of ['boarding', 'final', 'gateclosed']) {
    const list = [dep('AC1', 10, '4'), dep('AC2', 25, '4', { state })];
    assert.equal(app({ list }).plModel(P('gate', '4'), list, NOW).next.flight, 'AC2', state);
  }
});

test('a gate reads the same however it is written: 53 B, 53-b; a dash is no gate', () => {
  const A = app({});
  assert.deepEqual(['53 B', '53-b', '53B', ' 4 ', '-', '\u2014', '', null].map((v) => A.plFlat(v)), ['53B', '53B', '53B', '4', '', '', '', '']);
  const list = [dep('AC1', 10, '53 B'), dep('AC2', 30, '53')];
  assert.equal(names(app({ list }).plRows(list, P('gate', '53B'))), 'AC1');
  assert.equal(names(app({ list }).plRows(list, P('gate', '53'))), 'AC2');
});

const SLOT5 = '<div class="gt"><span class="k">gate</span><span class="v"><bdi>5</bdi></span></div>';
test('a moved flight is on the page of its new gate, and the page it left says so to the reader who saw it there', () => {
  const f = dep('AC1', 30, '4'), other = dep('AC2', 90, '4');
  const A = app({ list: [f, other] });
  A.openPlace(P('gate', '4'));
  assert.doesNotMatch(A.body(), /class="slot"/);
  f.gate = '5'; A.plDraw();
  assert.ok(A.body().includes(BS.bs('gateChange', 'en')) && A.body().includes(SLOT5));
  assert.ok(A.body().indexOf(SLOT5) < A.body().indexOf('PLANE'), 'the move is said first');
  assert.equal(A.plModel(P('gate', '5'), [f, other], NOW).next.flight, 'AC1');
  // somebody who never saw it at gate 4 is told nothing about it
  const B = app({ list: [f, other] }); B.openPlace(P('gate', '4'));
  assert.doesNotMatch(B.body(), /class="slot"/);
});

// v24297 — THE MOVES THE WORKER SAW (decision of 2026-12-26). The worker
// remembers each move of a departure (the row's _gt, workers/fids-proxy.js
// gateMovePayload); the card keeps it (adbToCard) and the page the flight
// left reads it with the gate screens' own check (servedGateMove, a token
// copy of fids-core.js fidsServedGateMove, tests/phone-same-as-boards). So
// every reader of the old gate's page is told, as the TV at that gate tells
// everybody; and a reader who saw it there is still told when the worker
// says nothing (PL_SEEN).
const MOVED = (g, l, extra) => { const t = l.map((_, i) => NOW - (l.length - i) * 10 * MIN); return Object.assign({ v: 1, d: 'dep', g, l, t, at: t[t.length - 1] }, extra || {}); };
test('v24297: a reader who opens the page a flight left is told the move the worker saw, with its new gate', () => {
  const f = dep('AC1', 30, '5', { _gt: MOVED('5', ['4']) }), other = dep('AC2', 90, '4');
  const A = app({ list: [f, other] });
  A.openPlace(P('gate', '4'));
  assert.ok(A.body().includes(BS.bs('gateChange', 'en')) && A.body().includes(SLOT5), A.body());
  assert.ok(A.body().indexOf(SLOT5) < A.body().indexOf('PLANE'), 'the move is said first');
  assert.equal(names(A.plModel(P('gate', '4'), [f, other], NOW, {}).moved), 'AC1');
  // the new gate lists it as its own flight, and says no move
  const m5 = A.plModel(P('gate', '5'), [f, other], NOW, {});
  assert.equal(m5.next.flight, 'AC1');
  assert.equal(m5.moved.length, 0);
  // a move through two gates is said on each page it left
  const g = dep('AC3', 40, '7', { _gt: MOVED('7', ['4', '6']) });
  for (const k of ['4', '6']) assert.equal(names(A.plModel(P('gate', k), [g], NOW, {}).moved), 'AC3', k);
  assert.equal(A.plModel(P('gate', '7'), [g], NOW, {}).moved.length, 0);
  // a gate written another way is the same gate (plFlat)
  const h = dep('AC4', 40, '12', { _gt: MOVED('12', ['53 B']) });
  assert.equal(names(A.plModel(P('gate', '53B'), [h], NOW, {}).moved), 'AC4');
});

test('v24297: a field that does not fit tells nothing, as on the gate screens', () => {
  const x = NOW - 10 * MIN;
  const bad = {
    'its gate is not the gate of the card (a correction of the staff)': MOVED('6', ['4']),
    'another version': MOVED('5', ['4'], { v: 2 }),
    'an arrival': MOVED('5', ['4'], { d: 'arr' }),
    'its own gate among the gates left': { v: 1, d: 'dep', g: '5', l: ['4', '5'], t: [x - MIN, x], at: x },
    'times not in order': { v: 1, d: 'dep', g: '5', l: ['3', '4'], t: [x, x - MIN], at: x - MIN },
    'at is not the last time': { v: 1, d: 'dep', g: '5', l: ['4'], t: [x], at: x + MIN },
    'more than four gates': MOVED('5', ['1', '2', '3', '4', '6']),
    'a gate that is a number': { v: 1, d: 'dep', g: '5', l: [4], t: [x], at: x },
    'a gate not trimmed': { v: 1, d: 'dep', g: '5', l: [' 4'], t: [x], at: x },
    'no gate left': { v: 1, d: 'dep', g: '5', l: [], t: [], at: x },
    'a list': [MOVED('5', ['4'])],
    'a word': 'moved'
  };
  for (const [why, gt] of Object.entries(bad)) {
    const f = dep('AC1', 30, '5', { _gt: gt });
    const A = app({ list: [f, dep('AC2', 90, '4')] });
    assert.equal(A.servedGateMove(f, A.gcGate(f.gate), 24), null, why);
    A.openPlace(P('gate', '4'));
    assert.doesNotMatch(A.body(), /class="slot"/, why);
  }
  // a move older than the hours of the list (12 here) is not this flight's
  const old = { v: 1, d: 'dep', g: '5', l: ['4'], t: [NOW + 30 * MIN - 13 * H], at: NOW + 30 * MIN - 13 * H };
  const f = dep('AC1', 30, '5', { _gt: old }), list = [f, dep('AC2', 90, '4')];
  const A = app({ list });
  A.plNote('YQM', 'dep', list, 12);
  assert.equal(A.NOTE['YQM|dep'].la, 12);
  assert.equal(A.plModel(P('gate', '4'), list, NOW, {}).moved.length, 0, 'older than 12 hours');
  // and with no hours noted (plNote of three arguments) the window is 24 hours
  const B = app({ list });
  B.plNote('YQM', 'dep', list);
  assert.equal(B.NOTE['YQM|dep'].la, undefined);
  assert.equal(names(B.plModel(P('gate', '4'), list, NOW, {}).moved), 'AC1', 'inside 24 hours');
});

test('v24297: with the field refused, a reader who saw the flight at the gate is still told', () => {
  const f = dep('AC1', 30, '4', { _gt: MOVED('9', ['4']) }), other = dep('AC2', 90, '4');
  const A = app({ list: [f, other] });
  A.openPlace(P('gate', '4'));
  assert.doesNotMatch(A.body(), /class="slot"/);
  f.gate = '5'; A.plDraw();
  assert.ok(A.body().includes(BS.bs('gateChange', 'en')) && A.body().includes(SLOT5), 'PL_SEEN, as before');
});

test('v24297: where a number is two doors (JFK), the move is said on the page of the terminal of the flight only', () => {
  const f = dep('B6100', 30, '6', { terminal: 'T5', _gt: MOVED('6', ['5']) });
  const list = [f, dep('AA1', 60, '5', { terminal: 'T8' }), dep('DL1', 70, '5', { terminal: 'T4' }), dep('B6200', 80, '5', { terminal: 'T5' })];
  const A = app({ list, ap: 'JFK' });
  assert.equal(names(A.plModel(P('gate', '5', '5'), list, NOW, {}).moved), 'B6100');
  for (const t of ['4', '8']) assert.equal(A.plModel(P('gate', '5', t), list, NOW, {}).moved.length, 0, 'T' + t);
  // with no terminal said, the page asks which first, and says nothing yet
  const m = A.plModel(P('gate', '5'), list, NOW, {});
  assert.deepEqual([...m.terms], ['4', '5', '8']);
  assert.equal(m.moved.length, 0);
});

test('v24297: a gate whose every flight moved away is a gate: the moves, then Awaiting Next Flight', () => {
  const f = dep('AC1', 30, '5', { _gt: MOVED('5', ['4']) });
  const A = app({ list: [f] });
  A.openPlace(P('gate', '4'));
  assert.ok(A.body().includes(SLOT5));
  assert.ok(A.body().includes('Awaiting Next Flight'), A.body());
  assert.doesNotMatch(A.body(), /is not on the list of departures/);
  // one nothing names says so, as before
  const B = app({ list: [f] }); B.openPlace(P('gate', '14'));
  assert.ok(B.body().includes('Gate <bdi>14</bdi> is not on the list of departures'));
});

test('v24297: departed, cancelled and diverted flights and arrivals are never listed as moved, field or not', () => {
  for (const state of ['departed', 'cancelled', 'diverted']) {
    const f = dep('AC1', 30, '5', { state, _gt: MOVED('5', ['4']) });
    assert.equal(app({ list: [f] }).plModel(P('gate', '4'), [f], NOW, {}).moved.length, 0, state);
  }
  const a = Object.assign(arr('AC9', 30, '2'), { gate: '5', _gt: MOVED('5', ['4']) });
  assert.equal(app({ list: [a] }).plModel(P('gate', '4'), [a], NOW, {}).moved.length, 0, 'an arrival');
});

test('a belt: bags on it, landed, still to come, by the tracker\'s own steps', () => {
  const list = [
    arr('AC1', -50, '2', DOWN(-48, 1)),    // past the belt's 45 minutes
    arr('AC2', -20, '2', DOWN(-18, 1)),
    arr('AC3', -12, '2', DOWN(-9, 1)),     // two flights on one belt
    arr('AC4', -5, '2', DOWN(-3, 0)),      // down, not on its stand
    arr('AC5', 40, '2', { state: 'delayed', _revTs: NOW + 95 * MIN }),
    arr('AC6', 60, '2'), arr('AC7', 30, '1'), arr('AC8', 35, '2', { state: 'cancelled' }), arr('AC9', 400, '2')
  ];
  const A = app({ list, dir: 'arr' }), m = A.plModel(P('belt', '2'), list, NOW);
  assert.equal(names(m.on), 'AC2 AC3');
  assert.equal(names(m.down), 'AC4');
  assert.equal(m.next.flight, 'AC6');
  assert.equal(names(m.later), 'AC5 AC9');
  // each exactly where the tracker's card has it
  for (const f of m.on) assert.equal(A.followSteps(f, null, NOW).steps[4].st, 'now');
  assert.match(PAGES, /const s=followSteps\(f,null,now\)/);
  assert.doesNotMatch(PAGES, /yqmBeltPass\(|inboundOnStand\(|inboundHasArrived\(/, 'no second rule');
});

test('bags still on the belt when the list has dropped the flight (30 minutes) stay on its page for 45', () => {
  const gone = arr('AC1', -40, '2', DOWN(-38, 1)), list = [arr('AC6', 60, '2')];
  const A = app({ list, dir: 'arr' });
  A.plNote('YQM', 'arr', [gone].concat(list)); A.plDown([gone].concat(list));
  assert.equal(names(A.plModel(P('belt', '2'), A.plList(P('belt', '2')), NOW).on), 'AC1');
  // and one the list still has is not listed twice
  A.plNote('YQM', 'arr', [gone].concat(list)); A.plDown([gone].concat(list)); A.FLIGHTS = [gone].concat(list);
  assert.equal(A.plList(P('belt', '2')).length, 2);
  // rows of a list nobody noted (a test, another caller) change nothing
  A.plDown([arr('AC77', -1, '2', DOWN(-1, 1))]);
  assert.equal(A.plList(P('belt', '2')).length, 2);
});

test('past midnight: the gate\'s next flight is tomorrow\'s, under its day', () => {
  const list = [dep('AC649', 12 * 60 + 10, '4')];
  const A = app({ list }); A.openPlace(P('gate', '4'));
  assert.equal(A.plModel(P('gate', '4'), list, NOW).next.flight, 'AC649');
  assert.match(A.body(), /class="dy"[\s\S]*DAY 2026-12-19/);
});

test('one row per flight: the page reads the list\'s merged rows, codeshares and all', () => {
  // the rows come from FLIGHTS (or CACHE for the other side) and nowhere else
  const list = [dep('AC1', 30, '4', { codeshares: ['UA8001'] })];
  const A = app({ list: [], dir: 'arr', cache: { 'YQM|dep': { list, feed: null } } });
  assert.equal(A.plList(P('gate', '4')), list);
  assert.equal(app({ list: [], dir: 'arr' }).plList(P('gate', '4')), null, 'not loaded: it waits, it does not say the gate is empty');
});

test('one number in two terminals: the reader says which', () => {
  const list = [arr('AC1', 20, '1', { terminal: 'A' }), arr('AC2', 30, '1', { terminal: 'B' }), arr('AC3', 40, '1', { terminal: 'T3' })];
  const A = app({ list, dir: 'arr', ap: 'BOS' });
  const m = A.plModel(P('belt', '1'), list, NOW);
  assert.deepEqual([...m.terms], ['3', 'A', 'B']);
  assert.equal(m.next, null, 'no flight is shown until it is said');
  // the boards' own belt=A-1 is that terminal's belt
  assert.equal(names(A.plRows(list, A.plFrom('belt', 'A-1'))), 'AC1');
  A.openPlace(P('belt', '1')); A.plTerminal(1);
  assert.equal(A.at().term, 'A'); assert.match(A.url(), /belt=A-1/); assert.equal(A.step(), 1, 'the choice is not a step of its own');
  assert.equal(names(A.rows().filter((r) => r.flight)), 'AC1');
});

// The rows of an airport's captured feed, as the worker writes them, in the
// few fields a page reads
const SAID = { departed: 'departed', landed: 'landed', arrived: 'arrived', boarding: 'boarding', 'gate closed': 'gateclosed', gateclosed: 'gateclosed', canceled: 'cancelled', cancelled: 'cancelled', diverted: 'diverted' };
function feedRows(list, dir) {
  return list.map((x) => {
    const here = dir === 'arr' ? x.arrival : x.departure, at = (o) => (o && (o.utc || o.local) ? Date.parse(String(o.utc || o.local).replace(' ', 'T')) : 0);
    return Object.assign(dep(x.number, 0, here.gate || ''), { dir, belt: here.baggageBelt || '', terminal: here.terminal || '', state: SAID[String(x.status).toLowerCase()] || 'ontime',
      _ts: at(here.scheduledTime), _revTs: at(here.revisedTime) || null, schedDate: String(here.scheduledTime.local).slice(0, 10), _stExplicit: true });
  });
}
const worker = () => import('../workers/fids-proxy.js');
const fx = (f) => rd('tests/fixtures/' + f);
// every gate (belt) of a list: how many flights it has, and in which terminals
function doors(A, list, kind) {
  const by = {};
  for (const f of list) { const k = A.plFlat(kind === 'belt' ? f.belt : f.gate); if (!k) continue; const d = by[k] = by[k] || { n: 0, t: new Set() }; d.n++; if (A.plTerm(f)) d.t.add(A.plTerm(f)); }
  return by;
}

test('Zurich: the check-in area of a departure does not part a gate, and the next flight there is the next one', async () => {
  const now = Date.parse('2026-09-06T08:17:56+02:00');
  const list = feedRows((await worker()).zrhParseFeed(fx('zrh-sample-2026-09-06.json'), 'dep', now), 'dep');
  const A = app({ list, ap: 'ZRH' }), by = doors(A, list, 'gate');
  assert.ok(Object.values(by).filter((d) => d.t.size > 1).length >= 10, 'the capture has gates of several areas');
  for (const k of Object.keys(by)) {
    const m = A.plModel(P('gate', k), list, now);
    assert.deepEqual([...m.terms], [], k + ' asks nothing'); assert.equal(m.term, '', k + ' names no terminal');
    assert.equal(A.plRows(list, P('gate', k)).length, by[k].n, k + ' has every flight of the gate');
  }
  // from the card of LX2066 (09:45, area 1) the page has U22987 (08:30) first
  A.openFlight(list.find((f) => f.flight === 'LX2066')); A.openPlaceHere();
  assert.equal(A.at().key, 'A85'); assert.equal(A.at().term, '');
  const m = A.plModel(A.at(), list, now);
  assert.equal(m.next.flight, 'U22987');
  assert.ok(m.later.some((f) => f.flight === 'LX2066'), names(m.later));
});

test('Houston: one belt has every flight on it, whatever terminal their gates are in', async () => {
  const list = feedRows((await worker()).parseIahFeed(fx('iah-arr-sample.json'), 'arr', Date.parse('2026-09-06T01:15:42-05:00')), 'arr');
  const A = app({ list, ap: 'IAH', dir: 'arr' }), by = doors(A, list, 'belt');
  assert.deepEqual([...by.C12.t].sort(), ['A', 'B', 'C', 'D', 'E'], 'the capture has belt C12 under five terminals');
  for (const f of list) {
    const k = A.plFlat(f.belt); if (!k) continue;
    A.DETAIL_F = f; A.DETAIL_K = A.flightKey(f); A.openPlaceHere();
    assert.equal(A.plRows(list, A.at()).length, by[k].n, f.flight + ': every flight on ' + k);
    assert.doesNotMatch(A.body(), /plTerminal\(/, f.flight + ' is asked nothing');
    A.DETAIL_F = null; A.DETAIL_K = '';
  }
  // the belt as the boards write it, with the terminal in front, is that belt
  const t = [...by.C9.t][0], at = A.plFrom('belt', t + '-C9');
  assert.equal(A.plRows(list, at).length, by.C9.n);
  assert.equal(A.plModel(at, list, NOW).name, 'C9');
});

test('New York JFK: one gate number is a door in each of several terminals, and the page asks which', async () => {
  const list = feedRows((await worker()).parseJfkFeed(fx('jfk-dep-sample.json'), 'dep', Date.parse('2026-09-06T03:20:00-04:00')), 'dep');
  const A = app({ list, ap: 'JFK' }), by = doors(A, list, 'gate');
  const two = Object.keys(by).filter((k) => by[k].t.size > 1).sort();
  assert.deepEqual(two, ['1', '2', '3', '4', '5', '6', '8'], 'in the capture');
  for (const k of Object.keys(by)) assert.deepEqual([...A.plModel(P('gate', k), list, NOW).terms], by[k].t.size > 1 ? [...by[k].t].sort() : [], k);
  A.openPlace(P('gate', '5')); assert.match(A.body(), /onclick="plTerminal\(0\)"/);
  A.plTerminal(0);
  assert.equal(A.at().term, '1');
  assert.ok(A.plRows(list, A.at()).length && A.plRows(list, A.at()).every((f) => A.plTerm(f) === '1'));
  // and from a flight's card it is that flight's door, with nothing to ask
  const f = list.find((x) => x.gate === '5' && A.plTerm(x) === '7');
  A.openFlight(f); A.openPlaceHere();
  assert.equal(A.at().term, '7'); assert.doesNotMatch(A.body(), /plTerminal\(/);
});

test('the airports where a number is two doors are the ones whose own feeds show it', async () => {
  const W = await worker(), A = app({});
  const two = (list, kind) => Object.values(doors(A, list, kind)).some((d) => d.t.size > 1);
  const PHX = feedRows(W.phxParseFeed(fx('phx-sample.json'), 'arr', Date.parse('2026-09-06T08:00:00Z')), 'arr');
  const BOS = feedRows(W.bosParseFeed(JSON.stringify(JSON.parse(fx('bos-sample.json')).arr), 'arr', Date.parse('2026-09-05T01:00:00-04:00')), 'arr');
  const YYZ = JSON.parse(fx('yyz-arr-2026-11-02-1918.json')).list.map((r) => ({ belt: r.carousel, terminal: r.term }));
  for (const [ap, l] of [['PHX', PHX], ['BOS', BOS], ['YYZ', YYZ]]) { assert.ok(two(l, 'belt'), ap + ' in its capture'); assert.equal(A.TWICE.belt[ap], 1, ap); }
  assert.match(fx('san-arr-sample.json'), /"BAGGAGE_CLAIM": ?"T2-1"/); assert.equal(A.TWICE.belt.SAN, 1);
  // Miami and Orlando, and the two above: several terminals on one door, and one door all the same
  const MIA = feedRows(W.miaParseFeed(fx('mia-arr-sample.xml'), 'arr', Date.now()), 'arr'), MCO = feedRows(W.mcoParseFeed(fx('mco-dep-sample.json'), 'dep', Date.now()), 'dep');
  assert.ok(two(MIA, 'belt') && two(MCO, 'gate'));
  for (const ap of ['MIA', 'IAH', 'KEF', 'MCO', 'ZRH']) assert.ok(!A.TWICE.gate[ap] && !A.TWICE.belt[ap], ap);
});

test('bags on two belts (4, 5): the flight is on the page of each, and on its own', () => {
  const list = [arr('AC1', 20, '4, 5'), arr('AC2', 30, '4'), arr('AC3', 40, '14')];
  const A = app({ list, dir: 'arr', ap: 'IAH' }), see = (q) => { const p = A.plFrom('belt', q), m = A.plModel(p, list, NOW); return m.name + ': ' + names(A.plRows(list, p)); };
  assert.deepEqual(['4', '5', '4, 5', '14'].map(see), ['4: AC1 AC2', '5: AC1', '4, 5: AC1 AC2', '14: AC3']);
  // its link opens it again, and a belt it alone has named is still a belt when it has gone
  A.openFlight(list[0]); A.openPlaceHere();
  assert.ok(A.plFrom('belt', new URL(A.url()).searchParams.get('belt')));
  A.plNote('IAH', 'arr', list);
  assert.equal(A.plModel(P('belt', '5'), [list[1]], NOW).known, true);
});

// ── 2. THE LINKS ─────────────────────────────────────────────────────────
test('?gate=4 and ?belt=2 open the page, over the list', () => {
  const G = app({ list: [], loaded: false, q: '&gate=4&screen=gate', gate: '4' });
  G.plLink(null);
  assert.equal(G.seen(), 'page gate 4'); assert.match(G.body(), /WAIT/, 'at once, while the list loads');
  assert.equal(G.url(), 'https://app.test/app?ap=YQM&gate=4');
  G.closePlace();
  assert.equal(G.seen(), 'list'); assert.equal(G.url(), 'https://app.test/app?ap=YQM');
  const B = app({ list: [], loaded: false, dir: 'arr', q: '&belt=2&screen=baggage', belt: '2' });
  B.plLink(null);
  assert.equal(B.seen(), 'page belt 2'); assert.equal(B.url(), 'https://app.test/app?ap=YQM&belt=2');
  // the list under a belt is the arrivals, and stays so when the phone loads it
  // again: its address has the word the app reads at boot
  B.closePlace();
  assert.equal(B.seen(), 'list'); assert.equal(B.url(), 'https://app.test/app?ap=YQM&screen=baggage');
  assert.match(APP, /if\(scr==='baggage'\|\|q\.get\('belt'\)[^\n]*\n\s*DIR='arr';/);
  // a gate on a link to the arrivals is no page (the boards' own screens write it with a belt)
  const N = app({ list: [arr('AC1', 20, '2')], dir: 'arr', gate: '4' }); N.plLink(null); N.plBoot();
  assert.equal(N.seen(), 'list');
});

test('loaded again on the page, it is the same page, with the list still under it', () => {
  const G = app({ list: [dep('AC1', 30, '4')], gate: '4', q: '&gate=4' });
  G.plLink({ appPlace: { kind: 'gate', key: '4', term: '', q: '4' }, n: 1 });
  assert.equal(G.seen(), 'page gate 4'); assert.equal(G.step(), 0, 'no second step');
});

test('a flight number in gate= (a gate screen kept by flight) opens that flight', () => {
  const list = [dep('AC649', 30, ''), dep('AC650', 60, '', { codeshares: ['UA 8001'] })];
  for (const [g, want] of [['AC649', 'AC649'], ['ua8001', 'AC650']]) {
    const A = app({ list, gate: g }); A.plLink(null);
    assert.equal(A.seen(), 'list', 'it waits for the list');
    A.plBoot(); assert.equal(A.seen(), 'card ' + want);
    A.plBoot(); assert.equal(A.step(), 1, 'once');
  }
});

test('a flight number whose flight has gone is never read as a gate: the list, and no "Gate AC1234"', () => {
  const list = [dep('AC649', 30, '')];
  for (const g of ['AC1234', 'ws 813', 'UA8001']) {
    const A = app({ list, gate: g, q: '&gate=' + encodeURIComponent(g) }); A.plLink(null); A.plBoot();
    assert.equal(A.seen(), 'list', g); assert.equal(A.url(), 'https://app.test/app?ap=YQM', g);
    A.plBoot(); assert.equal(A.step(), 0, g + ': said once');
  }
  // a gate of the same shape (a letter, a digit, two more) is still a gate
  for (const g of ['E108', 'C127']) {
    const A = app({ list, gate: g }); A.plLink(null); A.plBoot();
    assert.ok(A.body().includes('Gate <bdi>' + g + '</bdi> is not on the list of departures'), g);
  }
  // and one the feed has named is, whoever's code it begins with
  const K = app({ list, gate: 'AC12' }); K.plNote('YQM', 'dep', [dep('WS1', -400, 'AC12')]); K.plLink(null); K.plBoot();
  assert.equal(K.seen(), 'page gate AC12');
});

test('a gate or belt the feed does not name says so and offers the list; nothing is guessed', () => {
  const list = [dep('AC1', 30, '4')];
  const A = app({ list, gate: '14' }); A.plLink(null); A.plBoot();
  assert.ok(A.body().includes('Gate <bdi>14</bdi> is not on the list of departures'), A.body());
  assert.match(A.body(), /onclick="plToList\(\)"/);
  assert.doesNotMatch(A.body(), /PLANE/);
  const B = app({ list: [arr('AC1', 30, '2')], dir: 'arr', belt: '9' }); B.plLink(null);
  assert.ok(B.body().includes('Carousel <bdi>9</bdi> is not on the list of arrivals'));
  // a gate of the feed whose flights have all left is a gate, with nothing left
  const C = app({ list }); C.plNote('YQM', 'dep', [dep('AC9', -400, '2')]); C.openPlace(P('gate', '2'));
  assert.ok(C.body().includes('Awaiting Next Flight'));
  // Moncton has two belts whatever is on them
  for (const k of ['1', '2']) { const D = app({ list: [], dir: 'arr' }); D.openPlace(P('belt', k)); assert.ok(D.body().includes('No flight now')); }
  // what cannot be a gate is not shown as one
  for (const bad of ['', '-', '<b>', 'a'.repeat(13), '4"onload']) assert.equal(A.plFrom('gate', bad), null, bad);
});

test('the address keeps a gate and a belt until another airport is picked', () => {
  const set = fnOf('setAirport');
  // (the gate belonged to the airport before: it is dropped on a pick, never at boot)
  assert.match(set, /if\(!_boot\)\{[\s\S]*\['gate','belt','carousel','sub','screen','flight'\][\s\S]*BOOT_GATE='';BOOT_BELT='';/);
  assert.match(set, /if\(!_boot\)plHide\(\);/);
  // a phone that opens a gate or belt screen of the wall is sent on with it
  const HOST = rd('fids-current/js/host-airport.js'), OPEN = rd('fids-current/index.html');
  for (const s of [HOST, OPEN]) assert.match(s, /'gate'[^\n]*'belt'/);
});

// ── 3. BACK ──────────────────────────────────────────────────────────────
test('back returns to where the reader was, at every depth', () => {
  const list = [dep('AC1', 30, '4'), dep('AC2', 60, '4'), dep('AC3', 90, '5')];
  const A = app({ list });
  A.openFlight(list[0]); A.els.detail.scrollTop = 120;
  A.openPlaceHere(); assert.equal(A.seen(), 'page gate 4');
  A.els.plPage.scrollTop = 340;
  A.plOpen(1); assert.equal(A.seen(), 'card AC2');
  // its gate is the page under it: one step back, not a third one
  A.openPlaceHere(); assert.equal(A.seen(), 'page gate 4'); assert.equal(A.step(), 2);
  assert.equal(A.els.plPage.scrollTop, 340, 'where it was scrolled to');
  A.closePlace(); assert.equal(A.seen(), 'card AC1'); assert.equal(A.els.detail.scrollTop, 120);
  A.closeFlight(); assert.equal(A.seen(), 'list');
  // and forward again
  A.history.go(1); A.history.go(1);
  assert.equal(A.seen(), 'page gate 4');
  // the button to the list goes all the way, from any depth
  A.plOpen(1); A.plToList();
  assert.equal(A.seen(), 'list'); assert.equal(A.step(), 0);
});

// ── 4. NOTHING NEW IS ASKED ──────────────────────────────────────────────
test('the page asks for the weather and the aircraft of one flight, as its card does, and for nothing else', () => {
  assert.doesNotMatch(PAGES, /\bfetch\(|XMLHttpRequest|setInterval\(|\/(?:adsb|fr24|acinfo|reg|opinfo|fltrack|follow)\b/);
  const list = [dep('AC1', 30, '4'), dep('AC2', 60, '4'), dep('AC3', 90, '4')];
  const A = app({ list }); A.openPlace(P('gate', '4'));
  assert.deepEqual([...A.calls], ['ac AC1', 'wx YUL']);
  const B = app({ list: [arr('AC1', 30, '2')], dir: 'arr' }); B.openPlace(P('belt', '2'));
  assert.deepEqual([...B.calls], []);
});

test('a card under the page of its gate is not drawn again by a refresh, so it asks for no position', () => {
  const list = [dep('AC1', 30, '4'), dep('AC2', 60, '4')];
  const A = app({ list }); let stops = 0; A.trkStop = () => stops++;
  assert.equal(A.plCovers(), false);
  A.openFlight(list[0]); assert.equal(A.plCovers(), false, 'a card alone');
  A.openPlaceHere(); assert.equal(A.plCovers(), true); assert.ok(stops > 0, 'its tracker stops');
  A.plOpen(1); assert.equal(A.plCovers(), false, 'a card on top of the page');
  assert.match(fnOf('showList'), /&&!\(typeof plCovers==='function'&&plCovers\(\)\)\)\{const g=detailNow\(\);if\(g\)openFlight\(g\);\}/);
});

// ── 5. THE WORDS ─────────────────────────────────────────────────────────
// v24267 — the card of the list was drawn anew. v24273: the short rows and the
// card of a flight on the belt have its arrangement, in a sheet of their own
test('a short row is arranged as the list\'s card is, in styles of its own', () => {
  const A = app({ list: [dep('AC1', 30, '4')] });
  const row = A.plRow(dep('AC2', 90, '4', { state: 'delayed', schedTime: '18:50', estTime: '19:20', via: ['YSJ'] }), 1);
  assert.match(row, /^<div class="plr" data-k="AC2\|[^"]+" role="button" tabindex="0" onclick="plOpen\(1\)" onkeydown="if\(event\.key==='Enter'\)plOpen\(1\)">/);
  assert.match(row, /<div class="tl">depTime<\/div><div class="hh">18:50<\/div><span class="st delayed">/, 'the time says what it is, the status on its line');
  assert.match(row, /delayed · <bdi>19:20<\/bdi>/, 'the new time stands in the status');
  assert.match(row, /<span class="fno">2<\/span>/, 'the number after its airline, without the code');
  assert.doesNotMatch(row, /AC2</); assert.doesNotMatch(row, /class="gt"/, 'the gate is the page');
  assert.match(row, /<div class="sub">via Saint&nbsp;John<\/div>/);
  // a flight that was moved has its new gate under its time
  assert.match(A.plRow(dep('AC2', 90, '5'), 1, true), /^<div class="plr mv"[\s\S]*<div class="gt"><span class="k">gate<\/span><span class="v"><bdi>5<\/bdi><\/span><\/div><div class="to">/);
  // on the belt: the number beside its airline, the code beside its city, and the time named, also of a flight that is down
  const on = A.plBeltCard(arr('AC3', -10, '2', { state: 'arrived' }), 0);
  assert.match(on, /<div class="pl-mk al">[\s\S]*<span class="fno">3<\/span><\/span><\/div><div class="pl-city">/);
  assert.match(on, /<div class="pl-when"><div class="k">arrTime<\/div>/);
  assert.match(A.plBeltCard(arr('AC3', 30, '2'), 0), /<div class="pl-when"><div class="k">arrives<\/div>/);
  assert.equal(A.plTime({ schedTime: '08:00', estTime: '08:00', state: 'ontime' }), '<div class="tcol"><div class="hh">08:00</div></div>');
  assert.match(A.plTime({ schedTime: '16:50', estTime: '17:05', state: 'arrived' }), /<div class="hh">17:05</, 'one that has gone is not amber');
  // one wording for both (timeHtml, pillHtml, slotHtml, flightNo); the sheet is the pages' own:
  // a size changed on the card leaves the pages as they are
  assert.doesNotMatch(PAGES.replace(/\/\/[^\n]*/g, ''), /fcard|rowHtml/);
  assert.doesNotMatch(APP, /\.(?:pl-[a-z]+|plr)\b[^{}\n]*\.fcard|\.fcard\b[^{}\n]*\.(?:pl-rows|plr)\b/);
  assert.match(APP, /\n  span\.wm img\{display:none;\}\n  \.fcard span\.wm\{width:auto;\}/);
  assert.doesNotMatch(APP, /rowSubParts/);
});

test('every word of the two pages is in the store in the nine languages', () => {
  const used = new Set([...PAGES.matchAll(/(?:\bw|BoardStrings\.bs|trkFill)\(([^()]*)/g)].flatMap((m) => [...m[1].matchAll(/'([a-z]\w+)'/g)].map((x) => x[1])));
  for (const k of ['appAwaitNext', 'appNoGate', 'appNoBelt', 'beltIdle', 'nextDepGate', 'laterAtGate', 'laterLbl', 'nextArrival', 'appTrkBags', 'stLanded', 'gateChange', 'back']) assert.ok(used.has(k), k);
  for (const k of used) for (const l of BS.LANGS) assert.ok(BS.STR[k] && BS.STR[k][l], k + ' in ' + l);
  for (const k of ['appNoGate', 'appNoBelt']) for (const l of BS.LANGS) assert.equal((BS.STR[k][l].match(/\{N\}/g) || []).length, 1, k + ' in ' + l);
});

test('an empty gate says what the gate screen says, word for word', () => {
  const m = /awaitingNextFlight:\s*\{([^}]*)\}/.exec(rd('fids-current/js/fids-core.js'));
  assert.ok(m);
  const wall = vm.runInNewContext('({' + m[1] + '})');
  for (const l of BS.LANGS) assert.equal(BS.STR.appAwaitNext[l], wall[l], l);
});

test('the box on the card: a button with a mark, for a gate or belt the feed gives, and for nothing else', () => {
  const open = fnOf('openFlight');
  assert.match(open, /plFlat\(gv\)\?'openPlaceHere\(\)':''/);
  assert.match(APP, /\.dt-cell\.go\{[^}]*min-height:44px/);
  // (a plain yes or no, so a failure does not print the page)
  assert.ok(/@media \(prefers-reduced-motion: ?reduce\)\{\.detail,\.detail\.show\{transition:none;\}\}/.test(APP), 'the slide stands still with reduced motion');
});
