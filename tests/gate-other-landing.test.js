'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// A GATE SCREEN ALSO SHOWS ANOTHER AEROPLANE LANDING AT ITS DOOR.
//
// Moncton gate 4, 2026-12-02 at about 22:23: AC7994 from Montréal landed and
// taxied to gate 4 with the aeroplane for AC7993 at 06:00, while the gate 4
// screen followed its own flight, AC1983 at 05:00, and the inbound for it,
// AC1986 due at 23:56. The aeroplane pulling up at the window was on no map.
//
// Where the apron is on (Moncton), the gate map now follows such an arrival
// from its final through the roll-out and the taxi to its stand, names it
// over the map as another flight, and then goes back to the screen own
// aeroplane. These run the real functions out of fids-core.js (the visit
// module, the row and door helpers, the runway final and landing test over
// the real Moncton runways) with stubs for the rest:
//   1. which arrival: this door only, never the screen own, on evidence
//      only, one at a time, the nearest to touchdown first;
//   2. the screen own aeroplane always wins (every case);
//   3. at its stand the visit ends for good and the map goes back;
//   4. the caption words, in all nine board languages;
//   5. no position is asked outside the landing window, for another door,
//      or where the apron is off, and only from the 60 s numbers loop.
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const BoardStrings = require('../fids-current/js/board-strings.js');

const ROOT = path.join(__dirname, '..');
const CORE = fs.readFileSync(path.join(ROOT, 'fids-current', 'js', 'fids-core.js'), 'utf8');

function fnSource(name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let i = CORE.search(new RegExp('(^|\\n)(async )?function ' + escaped + '\\('));
  assert.ok(i >= 0, name + ' must exist');
  if (CORE[i] === '\n') i++;
  let depth = 0, j = CORE.indexOf('{', i);
  for (; j < CORE.length; j++) {
    if (CORE[j] === '{') depth++;
    else if (CORE[j] === '}' && --depth === 0) break;
  }
  return CORE.slice(i, j + 1);
}
function lineSource(prefix) {
  const i = CORE.indexOf('\n' + prefix);
  assert.ok(i >= 0, prefix + ' must exist');
  return CORE.slice(i + 1, CORE.indexOf('\n', i + 1));
}
function declSource(head) {
  const i = CORE.indexOf('\n' + head);
  assert.ok(i >= 0, head + ' must exist');
  let depth = 0, j = CORE.indexOf('{', i);
  for (; j < CORE.length; j++) {
    if (CORE[j] === '{') depth++;
    else if (CORE[j] === '}' && --depth === 0) break;
  }
  return CORE.slice(i + 1, j + 1) + ';';
}

const RWCTX = {};
vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'fids-current', 'js', 'airport-runways.js'), 'utf8').replace('var AIRPORT_RUNWAYS', 'this.AIRPORT_RUNWAYS'), RWCTX);
const RUNWAYS = RWCTX.AIRPORT_RUNWAYS;
const COORDS = (() => { const w = {}; vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'fids-current', 'js', 'airport-coords.js'), 'utf8'), { window: w }); return w.AIRPORT_COORDS; })();
const YQM_GATES = JSON.parse(fs.readFileSync(path.join(ROOT, 'fids-current', 'data', 'gates', 'YQM.json'), 'utf8'));

const VISIT = ['_gateMapVisitRow', '_gateMapInb', '_gateVisitLive', '_gateMapVisitLive', '_gateVisitSpd', '_gateVisitOwnWins',
  '_gateVisitEvidence', '_gateVisitPick', '_gateVisitWhere', '_gateVisitStart', '_gateVisitEnd', '_gateVisitSwitch',
  '_gateVisitPrune', '_gateVisitCapKey', '_gateVisitCap', '_gateVisitCapSync', '_gateVisitCamBack', '_gateVisitAsks', '_gateVisitPoll'];
const REAL = ['_gateAircraftWhere', '_gateLegGone', '_gateRowKey', '_gateRawStatus', '_gateRawLanded', '_gateOnBlocksWord',
  '_gateOutboundAtGate', '_gateTodayReg', '_gatePushLeft', '_gateRawAirborne', '_gateArrEarliestTs',
  '_gateRefNorm', '_gateDoorBase', '_gateDoorOwn', '_gateSameDoor', '_gateDoorFold', '_gateOwnGateRef', '_gateApronOn',
  '_gcNm', '_gcBrgDeg', '_gcDestPt', '_gcFullRoute', '_runwayFinalPath', '_gateOnFinal', '_gateLands', '_gateHeading',
  '_rwCommitted', '_rwPlaneSpec', '_gateTaxiMine', '_gateInbCaptionKey', 'fidsInboundHasArrived'];
const SRC = [
  lineSource('var _GATE_VISIT_NEAR_NM = '), lineSource('var _GATE_VISIT_DEP_MS = '),
  lineSource('var _GATE_VISIT_LEAD_MS = '), lineSource('var _GATE_VISIT_TAXI_MS = '),
  declSource('var _gateVisit = {'),
  lineSource('var _GATE_APRON_AIRPORTS = '), lineSource('var _GATE_APRON_BY_SIZE = '),
  lineSource('var _GATE_DOOR_SIBLING_M = '), lineSource('var _GATE_TRACK_MAX_AGE_MS = '),
  declSource('var _GATE_LBL = {'),
].concat(VISIT.map(fnSource), REAL.map(fnSource)).join('\n');

const NINE = ['en', 'fr', 'es', 'de', 'it', 'pt', 'ja', 'zh', 'ar'];

// A tiny DOM: the small map box the caption goes into.
function fakeDom() {
  const mk = (tag) => {
    const el = { tagName: tag, children: [], parentNode: null, className: '', innerHTML: '',
      classList: { contains: (c) => String(el.className).split(/\s+/).indexOf(c) >= 0 },
      appendChild(ch) { ch.parentNode = el; el.children.push(ch); return ch; },
      removeChild(ch) { const k = el.children.indexOf(ch); if (k >= 0) el.children.splice(k, 1); ch.parentNode = null; return ch; } };
    return el;
  };
  const box = mk('div');
  return { box, document: { getElementById: (id) => (id === 'gateMapBox' ? box : null), createElement: mk } };
}
function fakeMap(center, zoom) {
  const m = { _loaded: true, _c: { lat: center[0], lng: center[1] }, _z: zoom, calls: [],
    getCenter() { return { lat: m._c.lat, lng: m._c.lng }; },
    getZoom() { return m._z; },
    setView(ll, z) { m.calls.push({ op: 'setView', ll: ll, z: z, pv: m._fidsParkView }); m._c = { lat: ll[0], lng: ll[1] }; m._z = z; return m; } };
  return m;
}

function build(over) {
  const dom = fakeDom();
  const calls = { telem: [], taxiEnd: 0, glideStop: 0, apronSync: [], camFly: [], taxiProbe: [] };
  const ctx = {
    console: { log() {} },
    window: { _gateIata: 'YQM', _gateInbound: null, _gateCurrentFlight: null, _gatePanelInbound: null, _adsbLast: {} },
    document: dom.document,
    subScreenVal: '4',
    screenType: 'gate',
    langs: ['en', 'fr'],
    BoardStrings,
    AIRPORT_RUNWAYS: RUNWAYS,
    AP: { YQM: { tz: 'America/Moncton' } },
    ARR_CONFIRM_MIN: 30,
    _AP_GATES: {},
    _apGatesFor: (k) => (String(k).toUpperCase() === 'YQM' ? YQM_GATES : null),
    _lookupAirport: (k) => COORDS[String(k || '').toUpperCase()] || null,
    _gateTrackTrusted: () => false,
    _mapPlaneSpec: () => ({ prop: false, known: false }),
    _gateGlide: { views: {}, rw: null, rwFl: '', rwAt: 0 },
    _gateTaxi: { on: false, fl: '', done: false },
    _GATE_PARKED: {},
    _gateTaxiEnd: () => { calls.taxiEnd++; ctx._gateTaxi.on = false; ctx._gateTaxi.fl = ''; ctx._gateTaxi.done = false; },
    _stopGateMapGlide: () => { calls.glideStop++; },
    _adsbNearFinal: () => false,
    _gateTaxiInWindow: () => false,
    _gateDepLeft: (cf) => !!(cf && cf._left),
    _gateLandedInfo: (row) => ({ t: row._landAt || 0, by: row._landBy || (row._landAt ? 'actual' : '') }),
    _gateLandedAt: (row) => row._landAt || 0,
    _fidsBoardRowPlace: () => 'live',
    adbTs: (s) => (typeof s === 'number' ? s : Date.parse(s)),
    _gateMapCity: (iata) => ({ YUL: 'Montréal', YYZ: 'Toronto', YHZ: 'Halifax' }[iata] || iata),
    _fidsSchedulePairPass: () => {},
    _gateMapFixSpd: () => null,
    _gateApronSync: (m) => { calls.apronSync.push(m); if (m && m._frameTo) { m._c = { lat: m._frameTo[0], lng: m._frameTo[1] }; } },
    _gateCamFly: (m, ll, z, d) => { calls.camFly.push({ m, ll, z, d, at: m.calls.length }); return true; },
    // The one answer for a row, stubbed per row: what the pipeline would say.
    _gateAircraftWhereIn: (row) => (row && row._res) || { kind: 'none', leg: 'in', org: 'YYZ', dst: 'YQM', other: 'YYZ', why: 'no-evidence' },
    // The taxi of the aeroplane the map follows, stubbed: a taxi answer for
    // the row the readers name (_gateMapInb) while its taxi runs.
    _gateTaxiWhere: (res, row) => {
      calls.taxiProbe.push({ row: row && row.flight, mapInb: ctx._gateMapInb() && ctx._gateMapInb().flight });
      if (!row || ctx._gateMapInb() !== row) return null;
      if (ctx._gateTaxi.on && ctx._gateTaxi.fl === row.flight && !ctx._gateTaxi.done) return { kind: 'taxi', leg: 'in', org: row._locIata, dst: 'YQM', onGround: true, anchor: 'model', at: 1 };
      if (res && res.kind === 'stand' && res.why === 'landed' && row._landBy !== 'cold') return { kind: 'taxi', leg: 'in', org: row._locIata, dst: 'YQM', onGround: true, anchor: 'land', at: row._landAt };
      return null;
    },
    _gateFeedRows: () => ctx.__arrs || [],
    _gateArrsSeen: (list) => list,
    _gateDepsSeen: (list) => list,
    _adsbTelemetry: async (...a) => { calls.telem.push(a); return null; },
    Date, Math, Object, String, Number, Array, JSON, isFinite, RegExp, Promise,
  };
  Object.assign(ctx, over || {});
  vm.createContext(ctx);
  vm.runInContext(SRC, ctx);
  ctx.__calls = calls;
  ctx.__box = dom.box;
  return ctx;
}

// ── the night of the trigger, laid out around now ──────────────────────────
const H = COORDS.YQM;
function rw29() {
  // Moncton 11/29: the threshold of 29 is the east end; the final comes in
  // from the east on the extended centreline.
  const r = RUNWAYS.YQM.find((x) => Math.abs(x[3] - x[1]) > 0.02 && Math.abs(x[2] - x[0]) < 0.005);
  const w = [r[0], r[1]], e = [r[2], r[3]];
  const east = e[1] > w[1] ? e : w, west = east === e ? w : e;
  return { thr: east, far: west };
}
function onFinal(G, nm, alt) {
  const r = rw29();
  const out = G._gcBrgDeg(r.far, r.thr);          // the way in is the reverse of the landing heading
  const p = G._gcDestPt(r.thr, out, nm);
  return { lat: p[0], lng: p[1], alt: alt, hdg: G._gcBrgDeg(r.thr, r.far) };
}
function setup(G, T, opts) {
  const o = opts || {};
  const cf = Object.assign({ flight: 'AC1983', airline: 'AC', gate: '4', _locIata: 'YYZ', status: 'ontime', _sortTs: T + 6.5 * 3600000 }, o.cf || {});
  const inb = Object.assign({ flight: 'AC1986', airline: 'AC', gate: '4', _locIata: 'YYZ', status: 'enroute', _sortTs: T + 93 * 60000 }, o.inb || {});
  G.window._gateCurrentFlight = o.noDeparture ? null : cf;
  G.window._gateInbound = inb;
  return { cf: o.noDeparture ? null : cf, inb };
}
// An arrival at a door, with a live fix `nm` out on the 29 final and its own
// ADS-B answer (the track the landing test reads).
function arrival(G, T, flight, gate, nm, extra) {
  const f = onFinal(G, nm, 300 + nm * 318);
  const row = Object.assign({ flight, airline: 'AC', gate, _locIata: 'YUL', status: 'enroute', _sortTs: T + Math.round(nm * 25) * 1000,
    _callSign: 'JZA' + flight.replace(/\D/g, ''), _opCode: 'JZA', _aircraft: 'CRJ-900' }, extra || {});
  row._res = { kind: 'fix', leg: 'in', org: 'YUL', dst: 'YQM', other: 'YUL', lat: f.lat, lng: f.lng, onGround: false,
    alt: f.alt, spd: 140, at: T - 5000, src: 'adsb', why: 'adsb' };
  G.window._adsbLast[flight] = { lat: f.lat, lng: f.lng, alt: f.alt, spd: 140, track: f.hdg, vs: -700, onGround: false,
    at: Date.now(), fl: flight };
  return row;
}
const own = (inb) => ({ kind: 'air-est', leg: 'in', org: 'YYZ', dst: 'YQM', other: 'YYZ', prog: 0.4, at: inb._sortTs, why: 'wheels-up' });
const where = (G, T, s, arrs, ownRes) => G._gateVisitWhere(ownRes || own(s.inb), s.inb, s.cf, T, 'YQM', [], arrs, 'America/Moncton');

// ── 1. WHICH ARRIVAL ────────────────────────────────────────────────────────

test('AC7994 on its final to 29 at gate 4 is followed; PD2373 landing at gate 3 is not', () => {
  const T = Date.now();
  const G = build();
  const s = setup(G, T);
  const ac = arrival(G, T, 'AC7994', '4', 4);
  const pd = arrival(G, T, 'PD2373', '3', 2, { airline: 'PD', _callSign: 'POE2373', _opCode: '' });
  const ans = where(G, T, s, [pd, ac]);
  assert.ok(ans, 'the map follows another arrival at this door');
  assert.equal(ans.visit, true);
  assert.equal(ans.vrow, ac, 'AC7994, not the nearer Porter at another door');
  assert.equal(ans.kind, 'fix', 'drawn from its live fix on the final');
  assert.equal(G._gateVisit.on, true);
  assert.equal(G._gateMapVisitRow(), ac, 'one source of truth: every map reader now asks about AC7994');
  assert.equal(G._gateMapInb(), ac);
  // the same door in another spelling is this door
  const G2 = build(); const s2 = setup(G2, T);
  const ac2 = arrival(G2, T, 'AC7994', 'Gate 04', 4);
  assert.equal(where(G2, T, s2, [ac2]).vrow, ac2, 'Gate 04 is door 4');
});

test('the landing test is the real one: established on the 29 final lands, a climb out or a far fix does not', () => {
  const T = Date.now();
  const G = build();
  const s = setup(G, T);
  const ac = arrival(G, T, 'AC7994', '4', 4);
  const k = G._gateRowKey(ac);
  const nm = G._gateVisitEvidence(ac, ac._res, T, 'YQM', k);
  assert.ok(typeof nm === 'number' && nm > 3 && nm < 5, 'about 4 nm to touchdown: ' + nm);
  assert.equal(G._gateMapVisitRow(), null, 'the weighing leaves no visitor behind');
  // the same spot flown the other way, climbing: a departure off 11, not a landing
  const G2 = build(); setup(G2, T);
  const up = arrival(G2, T, 'AC7994', '4', 4);
  G2.window._adsbLast.AC7994.track = (G2.window._adsbLast.AC7994.track + 180) % 360;
  G2.window._adsbLast.AC7994.vs = 1500;
  assert.equal(G2._gateVisitEvidence(up, up._res, T, 'YQM', G2._gateRowKey(up)), null, 'climbing away is no evidence');
  assert.equal(where(G2, T, setup(G2, T), [up]), null);
  // 30 nm out at 9,000 ft: not landing now
  const G3 = build(); const s3 = setup(G3, T);
  const far = arrival(G3, T, 'AC7994', '4', 30);
  far._res.alt = 9000; G3.window._adsbLast.AC7994.alt = 9000;
  assert.equal(where(G3, T, s3, [far]), null, 'not yet on its final');
  assert.equal(s.inb.flight, 'AC1986');
});

test('evidence only, never the clock: due now with no fix, a guessed estimate, cancelled or diverted, a cold or old landing', () => {
  const T = Date.now();
  const cases = [
    ['due now, no fix', (r) => { r.status = 'ontime'; r._res = { kind: 'none', leg: 'in', org: 'YUL', dst: 'YQM', why: 'no-evidence' }; }],
    ['an estimate along the route', (r) => { r._res = { kind: 'air-est', leg: 'in', org: 'YUL', dst: 'YQM', prog: 0.97, why: 'wheels-up' }; }],
    ['cancelled', (r) => { r.status = 'cancelled'; }],
    ['diverted', (r) => { r.status = 'diverted'; }],
    ['landed, met cold', (r) => { r.status = 'landed'; r._landAt = T - 60000; r._landBy = 'cold'; r._res = { kind: 'stand', leg: 'out', org: 'YQM', dst: 'YYZ', why: 'landed' }; }],
    ['landed 20 minutes ago', (r) => { r.status = 'landed'; r._landAt = T - 20 * 60000; r._res = { kind: 'stand', leg: 'out', org: 'YQM', dst: 'YYZ', why: 'landed' }; }],
    ['on its blocks (Arrived)', (r) => { r.status = 'arrived'; }],
  ];
  for (const [what, set] of cases) {
    const G = build(); const s = setup(G, T);
    const r = arrival(G, T, 'AC7994', '4', 4);
    set(r);
    assert.equal(where(G, T, s, [r]), null, what + ': not followed');
    assert.equal(G._gateVisit.on, false, what);
  }
  // and the feed word Landed, warm and fresh, is evidence: its taxi is drawn
  const G = build(); const s = setup(G, T);
  const r = arrival(G, T, 'AC7994', '4', 4, { status: 'landed', _landAt: T - 60000 });
  r._res = { kind: 'stand', leg: 'out', org: 'YQM', dst: 'YYZ', why: 'landed' };
  const ans = where(G, T, s, [r]);
  assert.ok(ans && ans.kind === 'taxi' && ans.visit === true && ans.vrow === r, 'Landed a minute ago: its roll-out and taxi');
});

test('never the screen own aeroplane: its inbound, the panel inbound, or a row with its registration', () => {
  const T = Date.now();
  const G = build(); const s = setup(G, T, { cf: { _reg: 'C-GKOH' } });
  const ownRow = arrival(G, T, 'AC1986', '4', 3);
  G.window._gateInbound = ownRow; s.inb = ownRow;
  const tail = arrival(G, T, 'AC2040', '4', 5, { _reg: 'CGKOH' });
  assert.equal(where(G, T, s, [ownRow, tail]), null, 'its own inbound and the airframe of its departure are not visitors');
  const G2 = build(); const s2 = setup(G2, T);
  const pan = arrival(G2, T, 'AC2040', '4', 5);
  G2.window._gatePanelInbound = pan;
  assert.equal(where(G2, T, s2, [pan]), null, 'the panel inbound is the screen own');
  // the arrivals-only screen: the arrival it shows is its own, another one is not
  const G3 = build(); const s3 = setup(G3, T, { noDeparture: true });
  const shown = arrival(G3, T, 'AC7994', '4', 3);
  G3.window._gateInbound = shown; s3.inb = shown;
  assert.equal(G3._gateVisitWhere({ kind: 'fix', leg: 'in', lat: 0, lng: 0, onGround: false }, shown, null, T, 'YQM', [], [shown], ''), null,
    'the arrival the arrivals-only screen shows is never a visitor');
  const other = arrival(G3, T, 'PD2373', '4', 6, { airline: 'PD' });
  const a3 = G3._gateVisitWhere({ kind: 'air-est', leg: 'in' }, shown, null, T, 'YQM', [], [shown, other], '');
  assert.ok(a3 && a3.vrow === other, 'another arrival at that door still is');
});

test('one at a time, the nearest to touchdown first, and the one followed is kept', () => {
  const T = Date.now();
  const G = build(); const s = setup(G, T);
  const a = arrival(G, T, 'AC7994', '4', 6);
  const b = arrival(G, T, 'AC2040', '4', 3);
  const first = where(G, T, s, [a, b]);
  assert.equal(first.vrow, b, 'AC2040, 3 nm out, before AC7994 at 6');
  // a minute later AC7994 is nearer (new fix), AC2040 still flying its final
  const a2 = arrival(G, T + 60000, 'AC7994', '4', 1.5);
  a2._res.at = T + 55000;
  const next = where(G, T + 60000, s, [a2, b]);
  assert.equal(next.vrow, b, 'the one followed is kept while it qualifies');
  assert.equal(G._gateVisit.key, G._gateRowKey(b));
});

// ── 2. THE SCREEN OWN AEROPLANE ALWAYS WINS ─────────────────────────────────

test('every case where the screen own aeroplane keeps the map: no switch, and a visit already on ends', () => {
  const T = Date.now();
  const fixNm = (G, nm, ground, spd) => {
    const p = G._gcDestPt(H, 90, nm);
    return { kind: 'fix', leg: 'in', org: 'YYZ', dst: 'YQM', lat: p[0], lng: p[1], onGround: !!ground, spd: spd, alt: ground ? 0 : 6000, at: T };
  };
  const cases = [
    ['its inbound near its final (_adsbNearFinal)', (G) => { G._adsbNearFinal = (fl) => fl === 'AC1986'; }],
    ['its inbound landed and taxiing in (_gateTaxiInWindow)', (G) => { G._gateTaxiInWindow = (r) => r && r.flight === 'AC1986'; }],
    ['its own taxi still running', (G) => { G._gateTaxi.on = true; G._gateTaxi.fl = 'AC1986'; G._gateTaxi.done = false; }],
    ['its inbound in the air 30 nm out', (G, c) => { c.own = fixNm(G, 30, false); }],
    ['its inbound on the ground here, moving', (G, c) => { c.own = fixNm(G, 0.5, true, 14); }],
    ['its departure Boarding', (G, c) => { c.s.cf.status = 'Boarding'; }],
    ['its departure Final call', (G, c) => { c.s.cf.status = 'Final call'; }],
    ['its departure Gate closed', (G, c) => { c.s.cf.status = 'Gate closed'; }],
    ['the answer says boarding', (G, c) => { c.own = { kind: 'stand', leg: 'out', org: 'YQM', dst: 'YYZ', why: 'boarding' }; }],
    ['its departure in 25 minutes', (G, c) => { c.s.cf._sortTs = T + 25 * 60000; }],
    ['its departure due 5 minutes ago and not gone', (G, c) => { c.s.cf._sortTs = T - 5 * 60000; }],
  ];
  for (const [what, set] of cases) {
    // from the start: nothing switches
    const G = build(); const s = setup(G, T);
    const c = { s, own: null };
    set(G, c);
    const v = arrival(G, T, 'AC7994', '4', 4);
    assert.equal(where(G, T, s, [v], c.own), null, what + ': the map stays on the screen own aeroplane');
    assert.equal(G._gateVisit.on, false, what);
    assert.equal(G._gateVisit.own, true, what + ': and no position is asked for the visitor (V.own)');
    // (one taxi at a time: while a visit is on, the taxi running is the visitor, never the screen own)
    if (/own taxi/.test(what)) continue;
    // during a visit: it ends, and is not marked done (it may come back)
    const G2 = build(); const s2 = setup(G2, T);
    const v2 = arrival(G2, T, 'AC7994', '4', 4);
    assert.ok(where(G2, T, s2, [v2]), what + ': a visit first');
    const c2 = { s: s2, own: null };
    set(G2, c2);
    assert.equal(where(G2, T + 10000, s2, [v2], c2.own), null, what + ': back at once');
    assert.equal(G2._gateVisit.on, false, what);
    assert.equal(Object.keys(G2._gateVisit.done).length, 0, what + ': not done');
  }
  // and the controls: far enough, parked, or leaving later, the visitor shows
  const controls = [
    ['its inbound in the air 50 nm out', (G, c) => { c.own = fixNm(G, 50, false); }],
    ['its inbound parked here (standing)', (G, c) => { c.own = fixNm(G, 0.2, true, 0); }],
    ['its departure in 35 minutes', (G, c) => { c.s.cf._sortTs = T + 35 * 60000; }],
    ['its departure gone', (G, c) => { c.s.cf._sortTs = T - 5 * 60000; c.s.cf._left = true; }],
  ];
  for (const [what, set] of controls) {
    const G = build(); const s = setup(G, T);
    const c = { s, own: null };
    set(G, c);
    const v = arrival(G, T, 'AC7994', '4', 4);
    const ans = where(G, T, s, [v], c.own);
    assert.ok(ans && ans.vrow === v, what + ': the visitor is followed');
  }
  // the screen own aeroplane parked by its finished taxi: the visitor may
  // come, and the own stays at its stand for the card while it does
  const G = build(); const s = setup(G, T);
  G._gateTaxi.on = true; G._gateTaxi.fl = 'AC1986'; G._gateTaxi.done = true;
  const v = arrival(G, T, 'AC7994', '4', 4);
  assert.ok(where(G, T, s, [v]), 'a finished own taxi does not hold the map');
  assert.ok(G._GATE_PARKED[G._gateRowKey(s.inb)] > 0, 'the own arrival is kept parked (fidsInboundOnStand)');
  assert.equal(G.__calls.taxiEnd, 1, 'the one taxi engine is free for the visitor');
});

// ── 3. AT ITS STAND, BACK TO THE SCREEN OWN AEROPLANE ───────────────────────

test('final, taxi, stand: the visit ends for good, the caption goes, and the camera flies back to the own view', () => {
  const T = Date.now();
  const map = fakeMap([H[0] + 0.01, H[1] + 0.05], 15);
  const G = build({ gateMap: map });
  const s = setup(G, T);
  const v = arrival(G, T, 'AC7994', '4', 4);
  const a1 = where(G, T, s, [v]);
  assert.equal(a1.kind, 'fix');
  G._gateVisitCapSync(G._gateVisitCap(a1.vrow, a1));
  assert.equal(G.__box.children.length, 1, 'the caption is over the small map');
  // touchdown: the glide hands over to the taxi of this aeroplane
  G._gateTaxi.on = true; G._gateTaxi.fl = 'AC7994'; G._gateTaxi.done = false;
  const a2 = where(G, T + 120000, s, [v]);
  assert.equal(a2.kind, 'taxi', 'rolling out and taxiing to its stand');
  assert.equal(a2.visit, true);
  assert.equal(a2.base && a2.base.vrow, v, 'the answer it stands in for names it too');
  assert.equal(G._gateTaxiMine(), false, 'and that taxi is not the screen own (the watchdog and telemetry keep theirs)');
  // at its stand
  map._c = { lat: H[0] + 0.004, lng: H[1] + 0.002 }; map._z = 17;
  G._gateTaxi.done = true;
  assert.equal(where(G, T + 300000, s, [v]), null, 'parked: the own answer again');
  assert.equal(G._gateVisit.on, false);
  assert.ok(G._gateVisit.done[G._gateRowKey(v)] > 0, 'done: never followed again');
  assert.equal(G.__calls.taxiEnd, 1, 'its taxi ends (the apron draws it from now on, lighter)');
  assert.equal(G.__box.children.length, 0, 'the caption is gone');
  assert.equal(G._gateMapVisitRow(), null);
  assert.equal(G._gateMapInb(), s.inb, 'every map reader is back on AC1986');
  assert.ok(G._gateVisit.back && G._gateVisit.back.zoom === 17, 'the view it left is kept for the flight back');
  // a fresh fix of it later changes nothing
  const again = arrival(G, T + 360000, 'AC7994', '4', 0.5);
  again._sortTs = v._sortTs;
  assert.equal(where(G, T + 360000, s, [again]), null, 'done is done');
  // the own view is drawn (parked view framed by the apron), then the camera flies
  map._c = { lat: H[0], lng: H[1] }; map._z = 17;
  map._fidsParkView = { lat: H[0], lng: H[1], zoom: 17 };
  map._frameTo = [H[0] + 0.0005, H[1] + 0.0003];
  G._gateVisitCamBack();
  assert.equal(G.__calls.apronSync[0], map, 'framed with the apron first');
  const sv = map.calls.find((c) => c.op === 'setView');
  assert.ok(sv, 'back over the visitor for the start of the flight');
  assert.equal(sv.pv, null, 'with the frame held off, so nothing cuts the flight');
  assert.deepEqual(map._fidsParkView, { lat: H[0], lng: H[1], zoom: 17 }, 'and the parked view put back');
  assert.equal(G.__calls.camFly.length, 1, 'one smooth flight');
  assert.ok(Math.abs(G.__calls.camFly[0].ll[0] - (H[0] + 0.0005)) < 1e-9, 'to the framed own view');
  assert.equal(G._gateVisit.back, null);
});

test('the row word Arrived ends the visit at once, and a flight back is only asked for 15 s', () => {
  const T = Date.now();
  const G = build(); const s = setup(G, T);
  const v = arrival(G, T, 'AC7994', '4', 4);
  assert.ok(where(G, T, s, [v]));
  v.status = 'arrived';
  assert.equal(where(G, T + 60000, s, [v]), null);
  assert.ok(G._gateVisit.done[G._gateRowKey(v)] > 0, 'on its blocks: done');
  const map = fakeMap([H[0], H[1]], 17);
  const G2 = build({ gateMap: map });
  G2._gateVisit.back = { map, lat: H[0] + 0.01, lng: H[1], zoom: 16, at: Date.now() - 16000 };
  G2._gateVisitCamBack();
  assert.equal(G2.__calls.camFly.length, 0, 'too late: the own view is simply drawn');
  assert.equal(map.calls.length, 0);
});

test('the hook: _gateAircraftWhere asks the visit first, for the screen own inbound only', () => {
  const T = Date.now();
  const G = build();
  const s = setup(G, T);
  const v = arrival(G, T, 'AC7994', '4', 4);
  G.__arrs = [v];
  const ans = G._gateAircraftWhere(s.inb, s.cf, T);
  assert.ok(ans && ans.visit === true && ans.vrow === v, 'the map follows the visitor');
  G._gateVisitEnd(false);
  const other = G._gateAircraftWhere({ flight: 'XX1', _locIata: 'YYZ' }, s.cf, T);
  assert.ok(!other.visit, 'an answer asked for another row is never a visit');
  const src = fnSource('_gateAircraftWhere');
  assert.ok(src.indexOf('_gateVisitWhere(') >= 0 && src.indexOf('_gateVisitWhere(') < src.indexOf('_gateTaxiWhere('),
    'the visit is asked before the own taxi');
});

// ── 4. THE WORDS, IN ALL NINE LANGUAGES ─────────────────────────────────────

test('the caption names it as another flight in all nine board languages, with words the boards already have', () => {
  const T = Date.now();
  const G = build();
  setup(G, T);
  for (const k of ['arrivingFrom', 'arrivedFrom']) {
    for (const l of NINE) assert.ok(typeof G._GATE_LBL[k][l] === 'string' && G._GATE_LBL[k][l].length > 0, k + ' has ' + l);
  }
  const v = arrival(G, T, 'AC7994', '4', 4);
  for (const l of NINE) {
    G.langs = l === 'en' ? ['en'] : ['en', l];
    const air = G._gateVisitCap(v, v._res);
    assert.ok(air.indexOf(BoardStrings.esc(G._GATE_LBL.arrivingFrom[l])) >= 0, l + ': ' + air);
    assert.ok(air.indexOf('AC7994') >= 0 && air.indexOf('Montréal') >= 0, l + ': its flight and where it comes from');
    assert.ok(air.indexOf('lang="' + l + '"') >= 0, l + ': marked with its language');
    const down = Object.assign({}, v, { status: 'landed' });
    const gnd = G._gateVisitCap(down, { kind: 'taxi', onGround: true });
    assert.ok(gnd.indexOf(BoardStrings.esc(G._GATE_LBL.arrivedFrom[l])) >= 0, l + ' landed: ' + gnd);
  }
  // the arrived word only once the airport says so; never the plain aircraft word
  G._fidsBoardRowPlace = () => 'gone';
  assert.equal(G._gateVisitCapKey(Object.assign({}, v, { status: 'scheduled' }), T), 'arrivingFrom');
  assert.equal(G._gateVisitCapKey(Object.assign({}, v, { status: 'landed' }), T), 'arrivedFrom');
  assert.equal(G._gateVisitCapKey(Object.assign({}, v, { status: 'arrived' }), T), 'arrivedFrom');
  // the big map prints the same word (_map3dFlightCtx hands it over)
  const ctxSrc = fnSource('_map3dFlightCtx');
  assert.ok(ctxSrc.indexOf('vkey: res.vrow ? _gateVisitCapKey(res.vrow') >= 0, 'the big map word comes from the same rule');
  assert.ok(ctxSrc.indexOf('vrow: res.vrow') >= 0, 'and names the same flight');
});

// ── 5. POSITIONS: ONLY IN ITS LANDING WINDOW, ONLY HERE ─────────────────────

test('positions are asked only for an arrival at this door, in its landing window, where the apron is on', () => {
  const T = Date.now();
  const mk = (over) => {
    const G = build();
    setup(G, T);
    G._gateVisit.ownAt = T; G._gateVisit.own = false;
    const r = Object.assign({ flight: 'AC7994', airline: 'AC', gate: '4', _locIata: 'YUL', status: 'enroute',
      _sortTs: T + 10 * 60000, _callSign: 'JZA7994', _opCode: 'JZA' }, over || {});
    G.__arrs = [r];
    return { G, r };
  };
  const asked = (G, t, ap) => Array.from(G._gateVisitAsks(t, ap || 'YQM'), (r) => r.flight);
  let x = mk();
  assert.deepEqual(asked(x.G, T), ['AC7994'], 'due in 10 minutes at this door: asked');
  x = mk({ _sortTs: T + 25 * 60000, _revTs: T + 21 * 60000 });
  assert.deepEqual(asked(x.G, T), [], 'earliest time 21 minutes away: not yet');
  assert.deepEqual(asked(x.G, T + 2 * 60000), [], 'nor before the map has drawn again (no verdict in 30 s)');
  x.G._gateVisit.ownAt = T + 2 * 60000;
  assert.deepEqual(asked(x.G, T + 2 * 60000), ['AC7994'], '19 minutes before its earliest time: asked');
  x = mk({ status: 'landed', _landAt: T - 16 * 60000 });
  assert.deepEqual(asked(x.G, T), [], 'landed 16 minutes ago: parked by now, no more');
  x = mk({ status: 'landed', _landAt: T - 10 * 60000 });
  assert.deepEqual(asked(x.G, T), ['AC7994'], 'landed 10 minutes ago: still taxiing in');
  x = mk({ _sortTs: T - 31 * 60000 });
  assert.deepEqual(asked(x.G, T), [], 'not landed and 31 minutes past its time: no more');
  x = mk({ gate: '3' });
  assert.deepEqual(asked(x.G, T), [], 'another door: never');
  x = mk({ status: 'arrived' });
  assert.deepEqual(asked(x.G, T), [], 'on its blocks: never');
  x = mk({ status: 'cancelled' });
  assert.deepEqual(asked(x.G, T), [], 'cancelled: never');
  x = mk({ _gateNoAdsb: true });
  assert.deepEqual(asked(x.G, T), [], 'a row with no lookups: never');
  x = mk();
  x.G._gateVisit.done[x.G._gateRowKey(x.r)] = T;
  assert.deepEqual(asked(x.G, T), [], 'done: never');
  x = mk();
  x.G._gateVisit.own = true;
  assert.deepEqual(asked(x.G, T), [], 'while the screen own aeroplane keeps the map: never');
  x = mk();
  x.G.window._gateInbound = x.r;
  assert.deepEqual(asked(x.G, T), [], 'the screen own inbound: its own lookups, not these');
  x = mk();
  x.G.window._gateIata = 'YHZ';
  x.G.__arrs[0]._locIata = 'YUL';
  assert.deepEqual(asked(x.G, T, 'YHZ'), [], 'Halifax, apron off: never');
  x = mk();
  x.G.__arrs = [0, 1, 2].map((i) => Object.assign({}, x.r, { flight: 'AC79' + (90 + i), _sortTs: T + (5 + i) * 60000 }));
  assert.equal(asked(x.G, T).length, 2, 'two at most');
});

test('the asks go through the gate telemetry path, once a minute at most, and only from the 60 s numbers loop', async () => {
  const T = Date.now();
  const G = build();
  setup(G, T);
  G._gateVisit.ownAt = Date.now(); G._gateVisit.own = false;
  G.__arrs = [{ flight: 'AC7994', airline: 'AC', gate: '4', _locIata: 'YUL', status: 'enroute', _sortTs: T + 8 * 60000, _callSign: 'JZA7994', _opCode: 'JZA' }];
  await G._gateVisitPoll();
  assert.deepEqual(G.__calls.telem, [['', 'JZA7994', 'AC7994', '', false, 'JZA']], 'by its number and callsigns, never by a tail');
  await G._gateVisitPoll();
  assert.equal(G.__calls.telem.length, 1, 'not again inside 55 s');
  const G2 = build({ screenType: 'arr' });
  setup(G2, T);
  G2._gateVisit.ownAt = Date.now();
  G2.__arrs = G.__arrs;
  await G2._gateVisitPoll();
  assert.equal(G2.__calls.telem.length, 0, 'only on a gate screen');
  const G3 = build();
  setup(G3, T);
  G3._gateVisit.ownAt = Date.now();
  G3.__arrs = [];
  await G3._gateVisitPoll();
  assert.equal(G3.__calls.telem.length, 0, 'nothing to ask, nothing asked');
  assert.equal(G3._gateVisit.asked, 0);
  // never per frame: the one caller is the numbers loop
  const callers = CORE.split('_gateVisitPoll(').length - 1;
  assert.equal(callers, 2, 'its definition and one call');
  assert.ok(fnSource('_gateNumbersPollLoop').indexOf('_gateVisitPoll()') >= 0, 'the call is in the 60 s numbers loop');
});
