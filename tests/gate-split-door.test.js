'use strict';

// WHY THIS EXISTS
//
// v24211. Moncton, 2026-12-07: between 10:46 and 13:24 cyqm.ca moved the day's
// Porter departures PD2370 (14:00) and PD2294 (18:00) from gate 3 to gate 1,
// and left the arrivals that bring their aeroplane, PD2293 (13:21) and PD2371
// (17:17), at gate 3. The pairing (_gateInboundForDeparture) crosses doors only
// on a shared tail or the same flight number, and no Moncton row carries a
// tail, so gate 1 showed no aircraft, no Flightradar24 lookup was made, and
// PD2293 landed on no map.
//
// At Moncton only (_gateSplitDoorAirport), _gateSplitDoorTurn now takes an
// arrival at another door as the departure's aeroplane when the schedule
// allows that turn and no other. Its pick is looked up (_gateMatchIsNew), and
// so, at Moncton, are a same-tail or same-number arrival at another door. On
// the apron the aeroplane stands at the door its arrival was filed at until
// the departure says Boarding, then at the departure's door: the same stand
// on every screen. On stand, the arrival shelf says "Your aircraft has
// arrived" (acArrived), not "Arrived at the gate".
//
// The replay is the worker's real answer at 10:46 and at 13:24 that day
// (tests/fixtures/yqm-worker-2026-12-07-*.json), through feed-router's own
// mapping and the real gate functions lifted out of fids-core.js, as
// tests/gate-map-apron.test.js does.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
require('../fids-current/js/board-strings.js');

const root = path.resolve(__dirname, '..');
const CORE = fs.readFileSync(path.join(root, 'fids-current', 'js', 'fids-core.js'), 'utf8');
const ROUTER = fs.readFileSync(path.join(root, 'fids-current', 'js', 'feed-router.js'), 'utf8');
const YQM = JSON.parse(fs.readFileSync(path.join(root, 'fids-current', 'data', 'gates', 'YQM.json'), 'utf8'));
const fixture = (name) => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8'));

function fnSourceIn(SRC, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let i = SRC.search(new RegExp('(^|\\n)(async )?function ' + escaped + '\\('));
  assert.ok(i >= 0, name + ' must exist');
  if (SRC[i] === '\n') i++;
  let depth = 0, j = SRC.indexOf('{', i);
  for (; j < SRC.length; j++) {
    if (SRC[j] === '{') depth++;
    else if (SRC[j] === '}' && --depth === 0) break;
  }
  return SRC.slice(i, j + 1);
}
const fnSource = (name) => fnSourceIn(CORE, name);
function lineSource(prefix) {
  const i = CORE.indexOf(prefix);
  assert.ok(i >= 0, prefix + ' must exist');
  return CORE.slice(i, CORE.indexOf('\n', i));
}
function braceSource(prefix) {
  const i = CORE.indexOf(prefix);
  assert.ok(i >= 0, prefix + ' must exist');
  let depth = 0, j = CORE.indexOf('{', i);
  for (; j < CORE.length; j++) {
    if (CORE[j] === '{') depth++;
    else if (CORE[j] === '}' && --depth === 0) break;
  }
  return CORE.slice(i, j + 1) + ';';
}
function blockSource(prefix, end) {
  const i = CORE.indexOf(prefix);
  assert.ok(i >= 0, prefix + ' must exist');
  return CORE.slice(i, CORE.indexOf(end, i) + end.length);
}
function store() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

// feed-router's own mapping of a cyqm row, and its split of the remembered rows.
const router = new Function(
  [fnSourceIn(ROUTER, 'fidsNeutralWord'), fnSourceIn(ROUTER, 'yqmMonctonOffsetMin'), fnSourceIn(ROUTER, 'yqmTimeObj'), fnSourceIn(ROUTER, 'yqmClockToMin'), fnSourceIn(ROUTER, 'yqmStatus'),
   fnSourceIn(ROUTER, 'yqmToAdbFlight'), fnSourceIn(ROUTER, 'yqmSplitRemembered'),
   'return { yqmToAdbFlight, yqmSplitRemembered, yqmStatus };'].join('\n'))();

const SPLIT = ['_gateSplitDoorTurn', '_gateSplitDoorAirport'];
const FNS = [
  '_gateLegGone', '_gateFamily', '_gateRowKey', '_gateRawStatus', '_gateRawLanded', '_gateOnBlocksWord', '_gateRawAirborne', '_gatePushLeft',
  '_gateOutboundAtGate', '_gateTodayReg', '_gateIsProp', '_gateMinTurnMs', '_gateDepSchedTs',
  '_gateAcFamily', '_gateHereTz', '_gateLocalHour', '_gateNightStop', '_gateCouldTurn',
  '_gateDepOwnInbound', '_gateArrivalClaimed', '_gateTurnedByPattern', '_gateTurnConsumed', '_gateLandedAt', '_gateLandedInfo', '_gateSeenLand',
  '_gateSeenOnly', '_gateStandVerdict', '_gateParkedStays', '_gateNightBack', '_gateNightPairOn', '_gateNightPairOf', '_gateNightFlew', '_gateNightOther', '_gateNightPairElse', '_gateUsualType', '_gateLegUp', '_gateAirEstProg', '_gateFixCheck', '_gateFixFor', '_gateDepsSeen',
  '_gateAircraftWhere', '_gateAircraftWhereIn', '_gateFeedRows', '_gateFeedKept', '_gateInboundForDeparture', '_gateOpOf', '_gateOpClash',
  '_gcNm', '_fixCanReachByEta', '_fixTooEarlyForEta', '_gateArrEarliestTs', '_gateLegSpanMs', '_estRouteFrac', '_gateRefNorm', 'adbTs', '_adbNearestDayTs', '_adbLateStill', '_adbLegUpdateTs', 'adbStatus',
  'adbStatusInferred', '_gateSeenSlim', '_gateSeenLoad', '_gateSeenSave', '_gateArrsSeen', 'aircraftCodeToIata',
  '_gcBrgDeg', '_gcDestPt', '_gateStandHeading', '_gateParkSpot', '_gateStandAlloc', '_gateParkPlace',
  '_mapPlaneSpecFor', '_mapPlaneScale', '_mapPlaneSpec', '_mapPlaneFit', '_gateOwnGateRef',
  '_gateApronOn', '_gateDepLeft', '_gateApronSpec', '_gateApronDoor', '_gateApronCollect', '_gateApronOwn',
  '_gateApronIsOwn', '_gateApronAssign', '_gateApronStandSpot', '_gateApronPlan', '_gateApronClear',
  '_gateApronFit', '_gateApronSync', '_gateApronSince', '_gateApronOwnIndex', '_gateApronOwnRef', '_gateOwnParkSpot',
  '_gateApronTagHtml', '_gateApronTagBuild', '_gateApronTagPlace', '_gateSeenKeepIdentity', '_gateDoorBasis', '_gateDoorRecord',
  '_gateApronFrame', '_gateApronFrameCentre', '_gateDoorBase', '_gateDoorOwn', '_gateSameDoor', '_gateDoorFold', '_gateHeldTurn', '_gateSideAirline',
  // the lookup guard and the door every lookup goes through
  '_gateMatchIsNew', '_gateLegWindowOpen',
  // the arrivals-only screen pick (a gate 3 screen with no departure)
  '_gateArrivalsAt', 'fidsInboundHasArrived', '_gateCsPick',
];
const COORDS = { YQM: [46.11, -64.68], YYZ: [43.68, -79.62], YUL: [45.47, -73.74], YOW: [45.32, -75.67],
                 YDF: [49.21, -57.39], YYY: [48.61, -68.21], YYC: [51.12, -114.01], YTZ: [43.63, -79.40],
                 YQB: [46.79, -71.39], RIX: [56.92, 23.97], YWK: [52.92, -66.86], YHZ: [44.88, -63.51] };

// A stand-in for fids-core's mapADB, for the fields the gate rules read
// (tests/gate-map-apron.test.js): the real adbStatus, the three-hour and
// 24-hour cuts, Porter 2xxx numbers as its Dash 8-400s.
function mapLite(E, now) {
  return function (raw, mode, kept) {
    const list = mode === 'dep' ? (raw.departures || []) : (raw.arrivals || []);
    return list.map((f) => {
      const side = mode === 'dep' ? f.departure : f.arrival, other = mode === 'dep' ? f.arrival : f.departure;
      const sL = side.scheduledTime && side.scheduledTime.local;
      const schedTs = E.adbTs(sL);
      if (!schedTs) return null;
      if (now - schedTs > (kept === true ? 30 : 3) * 3600000 && !(kept !== true && E._adbLateStill(f, mode, schedTs, now))) return null;
      if (schedTs - now > 24 * 3600000) return null;
      const revL = side.revisedTime && side.revisedTime.local;
      const revTs = revL ? E._adbNearestDayTs(E.adbTs(revL), schedTs) : null;
      const st = E.adbStatus(f, mode, schedTs, now);
      const flight = String(f.number).toUpperCase().replace(/\s+/g, '');
      const dash8 = /^PD2\d{3}$/.test(flight) ? 'DHC-8-400' : '';
      return { flight, airline: (f.airline && f.airline.iata) || flight.replace(/\d.*/, ''),
               gate: side.gate || '—', status: st, _stInferred: E.adbStatusInferred(f, st), _sortTs: schedTs,
               _revTs: revTs || null, _locIata: other.airport.iata, _aircraft: dash8, _aircraftCode: dash8,
               _reg: '', _actualDepTime: null, _actualArrTime: null };
    }).filter(Boolean).sort((a, b) => a._sortTs - b._sortTs);
  };
}

function engine(ctx) {
  const window = Object.assign({ _gateIata: ctx.ap || 'YQM' }, ctx.window || {});
  const data = { arr: [], dep: [] };
  const names = ctx.split === false ? FNS : FNS.concat(SPLIT);
  const src = [
    lineSource('var _GATE_DOWN_SEEN = {};'), lineSource('var _GATE_ARR_UP = '), lineSource('var _GATE_DEPLANE_MS = '), lineSource('var _GATE_STAYS = '), lineSource('var _GATE_NIGHT_PAIR = '), lineSource('var _GATE_STAYS_MS = '), lineSource('var _GATE_HOLD_MS = '),
    lineSource('var _GATE_DEP_SEEN = '), lineSource('var _GATE_SEEN_KEY = '), blockSource('var _GATE_SEEN_FIELDS = [', '];'),
    lineSource('var _GATE_ARR_SEEN = '), lineSource('var _GATE_SEEN_IDENTITY = '), lineSource('var _ADB_EXPLICIT_STATUS = '),
    lineSource('var _ADB_CLAIM_AHEAD_TIMED_MS = '), lineSource('var _ADB_CLAIM_AHEAD_UNTIMED_MS = '),
    lineSource('var _GATE_DOOR_SIBLING_M = '), lineSource('var _GATE_FEED_KEPT = '), lineSource('var _GATE_APRON_AIRPORTS = '),
    lineSource('var _GATE_APRON_BY_SIZE = '), lineSource('var _GATE_APRON_MAX_GATES = '), lineSource('var _GATE_APRON_MIN_ZOOM = '),
    lineSource('var _GATE_APRON_CLEAR_M = '), lineSource('var _GATE_APRON_CACHE = '),
    braceSource('var _MAP_PLANE_DIMS = {'), lineSource('var _MAP_PLANE_UNKNOWN = '), braceSource('var _MAP_PLANE_ART = {'),
    lineSource('var ARR_CONFIRM_MIN = '), lineSource('var GATE_ARR_LEAD_MS = '), lineSource('var _CS_REGIONAL_FAM = '),
    lineSource('var LOOKAHEAD_HRS '),
    ...names.map(fnSource),
    'function __lookahead(h) { LOOKAHEAD_HRS = h; }',
    'return { __lookahead, ' + names.map((n) => n + ': ' + n).join(', ') + ' };',
  ].join('\n');
  const E = {};
  const RealDate = Date, at = ctx.now;
  function Clock(...a) { return a.length ? new RealDate(...a) : new RealDate(at); }
  Clock.now = () => at; Clock.UTC = RealDate.UTC; Clock.parse = RealDate.parse; Clock.prototype = RealDate.prototype;
  const mod = new Function('window', 'data', 'AP', '_lookupAirport', 'localStorage', '_apGatesFor', '_AP_GATES',
    'mapADB', '_fidsCollapseRevisions', '_fidsBoardRowPlace', 'L', 'gateMap', 'subScreenVal', 'console', 'Date', src)(
    window, data, { YQM: { tz: 'America/Moncton' }, YHZ: { tz: 'America/Halifax' } },
    (k) => COORDS[String(k || '').toUpperCase()] || null, store(),
    (k) => ({ YQM })[String(k || '').toUpperCase()] || null, { YQM },
    (raw, mode, kept) => E.mapADB(raw, mode, kept), (rows) => rows, () => '', null, null, ctx.sub || '',
    { log() {} }, Clock);
  Object.assign(E, mod);
  E.mapADB = mapLite(E, at);
  E.window = window;
  E.data = data;
  return E;
}

// Moncton wall clock in December (AST, UTC-4) as a real instant.
const T = (d, hh, mm) => Date.UTC(2026, 11, d, hh + 4, mm);
const H = 3600000, MIN = 60000;
const day = (r) => new Date(r._sortTs - 4 * H).getUTCDate();
const R1324 = () => ({ arrivals: fixture('yqm-worker-2026-12-07-1324-arrivals.json'), departures: fixture('yqm-worker-2026-12-07-1324-departures.json') });
const R1046 = () => ({ arrivals: fixture('yqm-worker-2026-12-07-1046-arrivals.json'), departures: fixture('yqm-worker-2026-12-07-1046-departures.json') });
// The feed's own words later that day, written into the rows.
function said(rows, flight, d, status, actual) {
  return rows.map((r) => (r.flightId === flight && r.displayDate === 'Dec ' + d)
    ? Object.assign({}, r, { status, actualTime: actual || r.actualTime }) : r);
}

// One moment: the worker's answer through feed-router's split, then the board's
// lists as every gate screen gathers them (_gateArrsSeen / _gateDepsSeen).
function moment(now, rows, opts) {
  const o = opts || {};
  const arrS = router.yqmSplitRemembered(rows.arrivals, 'Arrival');
  const depS = router.yqmSplitRemembered(rows.departures, 'Departure');
  const E = engine({ now, split: o.split, sub: o.sub,
    window: { _yqmRemembered: { ap: 'YQM', arrivals: arrS.kept, departures: depS.kept } } });
  E.data.arr = E.mapADB({ arrivals: arrS.list }, 'arr');
  E.data.dep = E.mapADB({ departures: depS.list }, 'dep');
  E.arrs = E._gateArrsSeen(E._gateFeedRows('arr'), 'YQM', now);
  E.deps = E._gateDepsSeen(E._gateFeedRows('dep'), 'YQM', now);
  E.now = now;
  E.find = (list, f, d) => (list === 'arr' ? E.arrs : E.deps).find((r) => r.flight === f && (!d || day(r) === d)) || null;
  E.pair = (cf, gate) => E._gateInboundForDeparture(cf, gate === undefined ? cf.gate : gate, E.arrs, E.deps);
  return E;
}
const lbl = (r) => (r ? r.flight + ' ' + day(r) + ' g' + r.gate : 'null');
// A board row shaped like the mapped ones, for the cases the feed has not shown.
function addRow(E, list, base, f) {
  const r = Object.assign({}, base, { _revTs: null, status: 'scheduled', _stInferred: true, _reg: '' }, f);
  (list === 'arr' ? E.arrs : E.deps).push(r);
  return r;
}

// ── the real rows ──────────────────────────────────────────────────────────

test('13:24 on Dec 7: PD2370 and PD2294 at gate 1 are given the gate 3 arrivals that bring their aeroplane', () => {
  const E = moment(T(7, 13, 24), R1324());
  const pd2370 = E.find('dep', 'PD2370', 7), pd2294 = E.find('dep', 'PD2294', 7);
  assert.equal(pd2370.gate, '1'); assert.equal(pd2294.gate, '1');
  const a = E.pair(pd2370), b = E.pair(pd2294);
  assert.equal(lbl(a), 'PD2293 7 g3');
  assert.equal(lbl(b), 'PD2371 7 g3');
  // never yesterday's remembered gate 1 rows
  assert.equal(day(a), 7); assert.equal(day(b), 7);
  assert.ok(E.arrs.some((r) => r.flight === 'PD2293' && day(r) === 6 && r.gate === '1'), 'the Dec 6 PD2293 at gate 1 is in the lists');
  // the mark is the key of the departure each was proven for
  assert.equal(a._gateSplitFor, E._gateRowKey(pd2370));
  assert.equal(b._gateSplitFor, E._gateRowKey(pd2294));
  // and both are looked up like a turn at the door
  assert.equal(E._gateMatchIsNew(a, pd2370, '1'), false);
  assert.equal(E._gateMatchIsNew(b, pd2294, '1'), false);
  // the door rule alone still finds nothing at gate 1
  assert.equal(E._gateInboundForDeparture(pd2370, '1', E.arrs, E.deps, true), null);
  // the split rule alone gives the same answer the pairing gives
  assert.equal(E._gateSplitDoorTurn(pd2370, '1', E.arrs, E.deps), a);
});

test('12:30: the leg window opens for PD2293 from gate 1, so the poll looks it up', () => {
  const E = moment(T(7, 12, 30), R1324());
  const cf = E.find('dep', 'PD2370', 7);
  const inb = E.pair(cf);
  assert.equal(lbl(inb), 'PD2293 7 g3');
  inb._gateNoAdsb = E._gateMatchIsNew(inb, cf, '1');     // what the render writes
  assert.equal(inb._gateNoAdsb, false);
  assert.equal(E._gateLegWindowOpen(inb, 'YQM'), true);
});

test('no other pairing changes on the real rows of 10:46 and 13:24', () => {
  for (const [now, rows] of [[T(7, 13, 24), R1324], [T(7, 10, 46), R1046]]) {
    const N = moment(now, rows()), O = moment(now, rows(), { split: false });
    assert.equal(typeof O._gateSplitDoorTurn, 'undefined', 'the old engine has the door rule only');
    let changed = [];
    N.deps.forEach((cf, i) => {
      const n = N.pair(cf), o = O.pair(O.deps[i]);
      const kn = n ? N._gateRowKey(n) : '', ko = o ? O._gateRowKey(o) : '';
      if (kn !== ko) changed.push(cf.flight + ' ' + day(cf));
    });
    assert.deepEqual(changed, now === T(7, 13, 24) ? ['PD2370 7', 'PD2294 7'] : [], 'at ' + new Date(now).toISOString());
  }
  // 10:46: Porter all at gate 3, the door rule pairs them, with no mark
  const E = moment(T(7, 10, 46), R1046());
  const cf = E.find('dep', 'PD2370', 7);
  assert.equal(cf.gate, '3');
  const p = E.pair(cf);
  assert.equal(lbl(p), 'PD2293 7 g3');
  assert.ok(!p._gateSplitFor);
  assert.equal(E._gateMatchIsNew(p, cf, '3'), false);
});

test('only at Moncton: the same rows at Halifax give no pairing', () => {
  const E = moment(T(7, 13, 24), R1324());
  E.window._gateIata = 'YHZ';
  assert.equal(E.pair(E.find('dep', 'PD2370', 7)), null);
  assert.equal(E.pair(E.find('dep', 'PD2294', 7)), null);
  assert.equal(E._gateSplitDoorAirport('YQM'), true);
  assert.equal(E._gateSplitDoorAirport('YHZ'), false);
});

test('not before the 20 hours after the arrival are on the feed (LOOKAHEAD_HRS)', () => {
  // PD2293 lands at 13:21; 20 hours on is 09:21 the next day, on a 24 hour feed from 09:21 today
  for (const [hh, mm, want] of [[9, 0, 'null'], [9, 20, 'null'], [9, 21, 'PD2293 7 g3'], [11, 0, 'PD2293 7 g3']]) {
    const E = moment(T(7, hh, mm), R1324());
    assert.equal(lbl(E.pair(E.find('dep', 'PD2370', 7))), want, hh + ':' + mm);
  }
  // an airport on a shorter feed waits longer
  const E = moment(T(7, 11, 0), R1324());
  E.__lookahead(18);
  assert.equal(E.pair(E.find('dep', 'PD2370', 7)), null);
});

// ── the cases that must stay unpaired ─────────────────────────────────────

test('ambiguity: any rival arrival or departure, a late arrival at our door, blank gates, tails that differ', () => {
  const run = (mut) => {
    const E = moment(T(7, 13, 24), R1324());
    const ctx = { E, pd2293: E.find('arr', 'PD2293', 7), pd2371: E.find('arr', 'PD2371', 7),
                  pd2370: E.find('dep', 'PD2370', 7), pd2294: E.find('dep', 'PD2294', 7) };
    mut(ctx);
    return [lbl(E.pair(ctx.pd2370)), lbl(E.pair(ctx.pd2294))];
  };
  assert.deepEqual(run(() => {}), ['PD2293 7 g3', 'PD2371 7 g3']);
  // a second Porter arrival at gate 4 at 12:30
  assert.deepEqual(run((c) => addRow(c.E, 'arr', c.pd2293, { flight: 'PD2999', gate: '4', _sortTs: T(7, 12, 30) }))[0], 'null');
  // a Porter arrival filed at gate 1 at 13:45, too late to turn: our door has its own
  assert.deepEqual(run((c) => addRow(c.E, 'arr', c.pd2293, { flight: 'PD2998', gate: '1', _sortTs: T(7, 13, 45) }))[0], 'null');
  // a Porter departure at gate 3 at 15:30, or at gate 4 at 14:30: either could take PD2293
  assert.deepEqual(run((c) => addRow(c.E, 'dep', c.pd2370, { flight: 'PD2997', gate: '3', _sortTs: T(7, 15, 30) }))[0], 'null');
  assert.deepEqual(run((c) => addRow(c.E, 'dep', c.pd2370, { flight: 'PD2996', gate: '4', _sortTs: T(7, 14, 30) }))[0], 'null');
  // a later Porter departure at gate 3 at 21:00 whose own door rule takes PD2371
  assert.deepEqual(run((c) => addRow(c.E, 'dep', c.pd2294, { flight: 'PD2995', gate: '3', _sortTs: T(7, 21, 0) })), ['PD2293 7 g3', 'null']);
  // arrival gates left blank
  assert.deepEqual(run((c) => { c.pd2293.gate = '—'; c.pd2371.gate = ''; }), ['null', 'null']);
  // tails today that disagree
  assert.deepEqual(run((c) => { c.pd2293._reg = 'C-GKQA'; c.pd2370._reg = 'C-GLQB'; })[0], 'null');
  // PD2370 moved more than 3 hours after PD2293
  assert.deepEqual(run((c) => { c.pd2370._sortTs = T(7, 16, 30); })[0], 'null');
  // two Porter turns within 3 hours: neither is unique
  {
    const E = moment(T(7, 11, 30), R1324());
    const pd2293 = E.find('arr', 'PD2293', 7), pd2370 = E.find('dep', 'PD2370', 7);
    addRow(E, 'arr', pd2293, { flight: 'PD2101', gate: '3', _sortTs: T(7, 12, 0) });
    const d1 = addRow(E, 'dep', pd2370, { flight: 'PD2102', gate: '1', _sortTs: T(7, 12, 45) });
    assert.equal(E.pair(pd2370), null);
    assert.equal(E.pair(d1), null);
  }
  // a retimed PD2370 whose old copy (gate 3, 14:00) the screen still remembers
  {
    const E = moment(T(7, 13, 24), R1324());
    const c = E.find('dep', 'PD2370', 7);
    addRow(E, 'dep', c, { gate: '3', _remembered: true, status: c.status });
    c._sortTs = T(7, 14, 30);
    assert.equal(E.pair(c), null);
  }
});

test('the shortest believable turn counts a rival (25 minutes), the pick still meets its own minimum', () => {
  const untyped = (E) => { E.arrs.concat(E.deps).forEach((r) => { if (/^PD/.test(r.flight)) { r._aircraft = ''; r._aircraftCode = ''; } }); };
  // untyped rows: the minimum turn of the pair is the 35 minute jet default
  let E = moment(T(7, 13, 24), R1324()); untyped(E);
  let pd2293 = E.find('arr', 'PD2293', 7), pd2370 = E.find('dep', 'PD2370', 7);
  assert.equal(E._gateMinTurnMs(pd2370, pd2293), 35 * MIN);
  assert.equal(lbl(E.pair(pd2370)), 'PD2293 7 g3', '39 minutes: a turn');
  // a second Porter arrival at gate 4 at 13:30, 30 minutes before: a rival a Dash 8 could turn
  E = moment(T(7, 13, 24), R1324()); untyped(E);
  pd2293 = E.find('arr', 'PD2293', 7); pd2370 = E.find('dep', 'PD2370', 7);
  addRow(E, 'arr', pd2293, { flight: 'PD2994', gate: '4', _sortTs: T(7, 13, 30), _aircraft: '', _aircraftCode: '' });
  assert.equal(E.pair(pd2370), null, '30 minutes before: ambiguous');
  // at 13:40, 20 minutes before, it could not have turned: PD2293 stays the one
  E = moment(T(7, 13, 24), R1324()); untyped(E);
  pd2293 = E.find('arr', 'PD2293', 7); pd2370 = E.find('dep', 'PD2370', 7);
  addRow(E, 'arr', pd2293, { flight: 'PD2994', gate: '4', _sortTs: T(7, 13, 40), _aircraft: '', _aircraftCode: '' });
  assert.equal(lbl(E.pair(pd2370)), 'PD2293 7 g3');
  // and the only candidate 30 minutes before, untyped, is not a turn of the pair
  E = moment(T(7, 13, 24), R1324()); untyped(E);
  pd2293 = E.find('arr', 'PD2293', 7); pd2370 = E.find('dep', 'PD2370', 7);
  pd2293._sortTs = T(7, 13, 30);
  assert.equal(E.pair(pd2370), null);
});

test('an aeroplane already on the ground may be the one flying ours: no pairing', () => {
  // PD2111 lands at gate 3 at 08:30 and nothing flies it away before 14:00;
  // PD2293 sits until a Porter departure from gate 4 at 17:00.
  const E = moment(T(7, 13, 24), R1324());
  const pd2293 = E.find('arr', 'PD2293', 7), pd2370 = E.find('dep', 'PD2370', 7);
  addRow(E, 'arr', pd2293, { flight: 'PD2111', gate: '3', _sortTs: T(7, 8, 30), status: 'arrived', _stInferred: false });
  addRow(E, 'dep', pd2370, { flight: 'PD2999', gate: '4', _sortTs: T(7, 17, 0) });
  assert.equal(E.pair(pd2370), null);
  // flown away at 09:15 by another departure: PD2293 is the one again
  addRow(E, 'dep', pd2370, { flight: 'PD2112', gate: '3', _sortTs: T(7, 9, 15), status: 'departed', _stInferred: false });
  assert.equal(lbl(E.pair(pd2370)), 'PD2293 7 g3');
  // PD2294 counts PD2293 as flown away by PD2370 on the real rows
  assert.equal(lbl(E.pair(E.find('dep', 'PD2294', 7))), 'PD2371 7 g3');
});

test('the 20 hour edge is inclusive, as the door rule lookback is', () => {
  // Without PD2371 and PD2294, a later Porter departure at gate 3 is the only other claimant.
  const at = (offMs) => {
    const E = moment(T(7, 13, 24), R1324());
    E.arrs = E.arrs.filter((r) => !(r.flight === 'PD2371' && day(r) === 7));
    E.deps = E.deps.filter((r) => !(r.flight === 'PD2294' && day(r) === 7));
    const pd2293 = E.find('arr', 'PD2293', 7), pd2370 = E.find('dep', 'PD2370', 7);
    const x = addRow(E, 'dep', pd2370, { flight: 'PD2777', gate: '3', _sortTs: pd2293._sortTs + offMs });
    const door = E._gateInboundForDeparture(x, '3', E.arrs, E.deps, true);
    return [lbl(E.pair(pd2370)), lbl(door)];
  };
  assert.deepEqual(at(20 * H - MIN), ['null', 'PD2293 7 g3']);
  assert.deepEqual(at(20 * H), ['null', 'PD2293 7 g3'], 'exactly 20 hours: the door rule takes it, so the split does not');
  assert.deepEqual(at(20 * H + MIN), ['PD2293 7 g3', 'null'], 'past it: one claimant only');
});

test('night stops and Air Canada turns: the split stays out of what it cannot tell apart', () => {
  // AC1983 (05:00 Dec 8) moved to gate 1, AC1986 lands 23:59 at gate 4: a night stop is _gateCouldTurn, not this
  let E = moment(T(7, 13, 24), R1324());
  const ac1983 = E.find('dep', 'AC1983', 8);
  ac1983.gate = '1';
  assert.equal(E.pair(ac1983), null);
  // AC7897 (18:20) moved to gate 1 on a day with AC7894 (17:37) and a Toronto AC648 (17:39) at gate 4
  E = moment(T(7, 13, 24), R1324());
  const ac7897 = E.find('dep', 'AC7897', 7), ac7894 = E.find('arr', 'AC7894', 7);
  ac7897.gate = '1';
  addRow(E, 'arr', ac7894, { flight: 'AC648', _sortTs: T(7, 17, 39) });
  assert.equal(E.pair(ac7897), null);
});

// ── the lookup guard ──────────────────────────────────────────────────────

test('the lookup guard: the proven pick, and at Moncton a same tail or same number at another door', () => {
  const E = moment(T(7, 13, 24), R1324());
  const pd2370 = E.find('dep', 'PD2370', 7), pd2294 = E.find('dep', 'PD2294', 7);
  const a = E.pair(pd2370);
  assert.equal(E._gateMatchIsNew(a, pd2370, '1'), false);
  assert.equal(E._gateMatchIsNew(a, pd2294, '1'), true, 'not proven for another departure');
  assert.equal(E._gateMatchIsNew(Object.assign({}, a, { _gateSplitFor: '' }), pd2370, '1'), true, 'a copy without the mark');
  // the mark comes off when the door rule returns the row (PD2370 asked at gate 3)
  assert.equal(E.pair(pd2370, '3'), a);
  assert.equal(a._gateSplitFor, '');
  // matching tails: the door rule pairs across doors, no mark, looked up at Moncton only
  const t = moment(T(7, 13, 24), R1324());
  const tIn = t.find('arr', 'PD2293', 7), tOut = t.find('dep', 'PD2370', 7);
  tIn._reg = 'C-GKQA'; tOut._reg = 'C-GKQA';
  const tp = t.pair(tOut);
  assert.equal(tp, tIn);
  assert.ok(!tp._gateSplitFor);
  assert.equal(t._gateMatchIsNew(tp, tOut, '1'), false, 'Moncton');
  t.window._gateIata = 'YHZ';
  assert.equal(t._gateMatchIsNew(tp, tOut, '1'), true, 'Halifax');
  // PB924 moved to gate 1, its arrival left at gate 2: looked up at Moncton
  const p = moment(T(7, 13, 24), R1324());
  const pb924 = p.find('dep', 'PB924', 7);
  pb924.gate = '1';
  const pbIn = p.pair(pb924);
  assert.equal(lbl(pbIn), 'PB924 7 g2');
  assert.equal(p._gateMatchIsNew(pbIn, pb924, '1'), false, 'Moncton');
  p.window._gateIata = 'YHZ';
  assert.equal(p._gateMatchIsNew(pbIn, pb924, '1'), true, 'Halifax');
});

// ── the apron: one airframe, one stand ────────────────────────────────────

function screens(now, rows) {
  // gate 1: PD2370 and its inbound
  const g1 = moment(now, rows, { sub: '1' });
  const cf = g1.find('dep', 'PD2370', 7);
  const inb = g1.pair(cf);
  g1.window._gateCurrentFlight = cf; g1.window._gateInbound = inb;
  g1.window._gateMapWhere = g1._gateAircraftWhere(inb, cf, now);
  // gate 3: no departure, the arrivals-only pick
  const g3 = moment(now, rows, { sub: '3' });
  const own3 = g3._gateArrivalsAt('3', now, 'YQM')[0] || null;
  g3.window._gateCurrentFlight = null; g3.window._gateInbound = own3;
  g3.window._gateMapWhere = g3._gateAircraftWhere(own3, null, now);
  const stand = (E) => { const s = E._gateOwnParkSpot('YQM', COORDS.YQM); return s && s.ref; };
  const apron = g1._gateApronCollect('YQM', now, g1.arrs, g1.deps, 'America/Moncton').filter((e) => e.inb && e.inb.flight === 'PD2293');
  return { g1, g3, inb, own3, apron, s1: stand(g1), s3: stand(g3) };
}

test('apron: PD2293 stands at gate 3 until PD2370 says Boarding, then at gate 1, the same on both screens', () => {
  let rows = R1324();
  rows.arrivals = said(rows.arrivals, 'PD2293', 7, 'Arrived at 1:23 PM', '1:23 PM');
  // 13:30, down and deplaning, PD2370 not boarding
  let s = screens(T(7, 13, 30), rows);
  assert.equal(lbl(s.inb), 'PD2293 7 g3');
  assert.equal(s.apron.length, 1, 'one airframe');
  assert.equal(s.apron[0].dep.flight, 'PD2370');
  assert.equal(s.apron[0].door, '3', 'at the door it was filed at');
  assert.equal(s.own3 && s.own3.flight, 'PD2293', 'gate 3, arrivals only, shows the same arrival');
  assert.ok(s.s1, 'gate 1 draws it on a stand');
  assert.equal(s.s1, s.s3, 'gate 1 and gate 3 draw it on the same stand');
  assert.ok(YQM.door_stands['3'].indexOf(s.s1) >= 0, s.s1 + ' is a gate 3 stand');
  // 13:35, PD2370 says Boarding: now at gate 1
  rows = R1324();
  rows.arrivals = said(rows.arrivals, 'PD2293', 7, 'Arrived at 1:23 PM', '1:23 PM');
  rows.departures = said(rows.departures, 'PD2370', 7, 'Boarding');
  s = screens(T(7, 13, 35), rows);
  assert.equal(s.apron.length, 1, 'one airframe');
  assert.equal(s.apron[0].door, '1', 'boarding at the departure door');
  assert.equal(s.apron[0].why, 'boarding');
  assert.ok(YQM.door_stands['1'].indexOf(s.s1) >= 0, s.s1 + ' is a gate 1 stand');
  assert.equal(s.s1, s.s3, 'still one stand on both screens');
});

// ── the caption ───────────────────────────────────────────────────────────

test('on stand, the arrival shelf says Your aircraft has arrived for a turn across two doors (acArrived, nine languages)', () => {
  const braced = (at) => {
    let d = 0;
    for (let k = CORE.indexOf('{', at); k < CORE.length; k++) {
      if (CORE[k] === '{') d++;
      else if (CORE[k] === '}' && --d === 0) return CORE.slice(at, k + 1);
    }
    throw new Error('unbalanced');
  };
  const dictSrc = braced(CORE.indexOf('var _GATE_LBL = {'));
  const lblSrc = braced(CORE.indexOf('function _gateLbl(key, frFirst, wrap, sep, keepDup)'));
  const gateLbl = new Function('langs', dictSrc + '\n' + lblSrc + '\nreturn _gateLbl;')(['en', 'fr']);
  const dict = new Function(dictSrc.replace(/^var _GATE_LBL = /, 'return '))();
  for (const l of ['en', 'fr', 'es', 'de', 'it', 'pt', 'ja', 'zh', 'ar']) assert.ok(dict.acArrived[l], 'acArrived.' + l);
  const a = CORE.indexOf('var _mcEvtHtml = _mcEvtStr'), b = CORE.indexOf('var _mcFromConn', a);
  const shelf = new Function('_mcOnStand', '_mcEvtStr', '_railT', '_frF', '_gateLbl', '_ib', 'vars', '_gateRowKey',
    CORE.slice(a, b) + '\nreturn { key: _mcSentKey, line: _mcArrLine };');
  const key = (r) => String(r.flight) + '|' + String(r._sortTs);
  const cf = { flight: 'PD2370', _sortTs: T(7, 14, 0) };
  const strip = (h) => { let s = String(h), p; do { p = s; s = s.replace(/<[^>]+>/g, ''); } while (s !== p); return s; };
  const split = shelf(true, '1:23pm', (t) => t, false, gateLbl, { flight: 'PD2293', _gateSplitFor: key(cf) }, { currentFlight: cf }, key);
  assert.equal(split.key, 'acArrived');
  assert.match(strip(split.line), /Your aircraft has arrived \| 1:23pm/);
  assert.doesNotMatch(strip(split.line), /gate/);
  assert.equal(shelf(true, '1:23pm', (t) => t, false, gateLbl, { flight: 'PD2293' }, { currentFlight: cf }, key).key, 'acArrivedGateShort');
  assert.equal(shelf(true, '1:23pm', (t) => t, false, gateLbl, { flight: 'PD2293', _gateSplitFor: 'PD2294|1' }, { currentFlight: cf }, key).key, 'acArrivedGateShort');
  assert.equal(shelf(false, '1:23pm', (t) => t, false, gateLbl, { flight: 'PD2293', _gateSplitFor: key(cf) }, { currentFlight: cf }, key).key, 'acLandedTaxi');
});

// ── the source ────────────────────────────────────────────────────────────

test('the pinned lines stand, and the new comments carry no apostrophe or brace', () => {
  assert.match(fnSource('_gateMatchIsNew'), /return !_gateSameDoor\(inb\.gate, gateVal\);/);
  assert.match(fnSource('_gateInboundForDeparture'), /if \(!_gateSameDoor\(f\.gate, gateVal\)\) return false;/);
  assert.match(CORE, /_gateMatchFallback\._gateNoAdsb = _gateMatchIsNew\(_gateMatchFallback, currentFlight, _gateVal\);/);
  assert.match(fnSource('_gateApronCollect'),
    /var dr = \(splitOf\[j\] && res\.why !== 'boarding'\) \? _gateApronDoor\(inb\.gate, d\.gate\) : _gateApronDoor\(d\.gate, inb && inb\.gate\);/);
  // the lookup header
  const head = CORE.slice(CORE.indexOf('// v24211 — AT MONCTON A TURN ACROSS TWO DOORS IS LOOKED UP.'), CORE.indexOf('function _gateMatchIsNew('));
  assert.ok(head.length > 400);
  assert.doesNotMatch(head, /['{}]/);
  assert.match(head, /Decision of 2026-12-07: track it at Moncton\./);
  assert.match(head, /650 to 750 FR24/);
  // the rule header and the new functions
  const rule = CORE.slice(CORE.indexOf('// v24211 — ONE AEROPLANE, TWO DOORS.'), CORE.indexOf('function _gateSplitDoorAirport('));
  assert.ok(rule.length > 400);
  assert.doesNotMatch(rule, /['{}]/);
  for (const n of ['_gateSplitDoorTurn', '_gateSplitDoorAirport', '_gateMatchIsNew', '_gateInboundForDeparture', '_gateApronCollect']) {
    const comments = fnSource(n).split('\n').filter((l) => /^\s*\/\//.test(l) && /v24211/.test(l)).join('\n');
    assert.doesNotMatch(comments, /['{}]/, n);
  }
  // only at Moncton
  assert.match(fnSource('_gateSplitDoorAirport'), /var on = \{ YQM: true \};/);
});
