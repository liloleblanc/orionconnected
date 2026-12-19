'use strict';
// ═══════════════════════════════════════════════════════════════════════════
// PHONE: TAP A FLIGHT TO FOLLOW IT (v24229)
//
// A flight opened on the phone (fids-current/app.html) is a tracker for that
// one flight: a small map with where the plane is now, and a line of steps
// (Departed, In flight with the time left, Landed, At the gate, Bags on belt).
//   1. The steps come from the card by the boards' own rules (followSteps,
//      with the boards' fidsInboundHasArrived and fidsInboundOnStand), for
//      every status a card can carry.
//   2. The phone never makes a paid call: the tracker's one request is the
//      site's own /follow/<flight>, and app.html names no position route.
//   3. /follow/<flight> (workers/phone-follow.js) only reads what the Worker
//      already holds (the FR24 fixes in KV, the receiver's last push in R2):
//      no request leaves it, nothing is written, and it answers with where
//      the plane is and nothing else (never a callsign, a registration, a
//      privately owned plane or where the receiver is).
//   4. Every new word is in the store in all nine languages.
// ═══════════════════════════════════════════════════════════════════════════
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const BS = require('../fids-current/js/board-strings.js');

const ROOT = path.resolve(__dirname, '..');
const rd = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const APP = rd('fids-current/app.html');
const CORE = rd('fids-current/js/fids-core.js');
const MODULE = rd('workers/phone-follow.js');
const WORKER = rd('worker-entry.js');
const MIN = 60000;

// An app.html function by its name, to its matching brace.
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
function coreFn(header) {
  const at = CORE.indexOf('\n' + header);
  assert.ok(at >= 0, header);
  return CORE.slice(at + 1, CORE.indexOf('\n}', at + 1) + 2);
}
const line = (re) => { const m = re.exec(APP); assert.ok(m, String(re)); return m[0]; };
// the tracker's own part of the page
const TRK_AT = APP.indexOf('// ── v24229 — PHONE: TAP A FLIGHT TO FOLLOW IT');
const TRK_END = APP.indexOf('// ── THE HOTEL LISTS', TRK_AT);
const TRACKER = APP.slice(TRK_AT, TRK_END);

// followSteps and what it reads, lifted out of app.html
const STEPS = new Function([
  line(/^const TRK_FRESH_MS=[^\n]*/m), line(/^const TRK_WINDOW_MS=[^\n]*/m), line(/^const TRK_TAXI_MS=[^\n]*/m),
  line(/^var BIDS_WINDOW_TRAIL_MS = [^\n]*/m),
  fnOf('adbTs'), fnOf('b5LandedTs'), fnOf('inboundHasArrived'), fnOf('inboundOnStand'), fnOf('trkBoardRow'), fnOf('trkKm'), fnOf('followSteps'),
].join('\n') + '\nreturn { followSteps, inboundHasArrived, inboundOnStand, trkBoardRow, trkKm };')();
const followSteps = STEPS.followSteps;
// the boards' own two rules, run from fids-core.js
const BOARD = new Function('adbTs', coreFn('function fidsInboundHasArrived(inboundFlight, nowTs) {')
  + coreFn('function fidsInboundOnStand(inb) {') + '\nreturn { fidsInboundHasArrived, fidsInboundOnStand };')(
  (s) => (s ? new Date(String(s).replace(' ', 'T')).getTime() : null));

const NOW = Date.UTC(2026, 11, 17, 22, 0, 0);
const iso = (ms) => new Date(ms).toISOString().replace('T', ' ').slice(0, 16) + 'Z';
function arrival(extra) {
  return Object.assign({ dir: 'arr', flight: 'AC7754', airline: 'AC', state: 'ontime', _stExplicit: false, _ts: NOW + 25 * MIN,
    _revTs: null, schedTime: '18:25', estTime: '18:25', gate: '4', belt: '2', cityIata: 'YUL', _loc: 'YUL',
    _offAct: 0, _offEst: 0, offAct: '', otherTime: '17:00', durMin: 85, _actualArrTime: null, _liveDown: null, _liveUp: null }, extra || {});
}
function departure(extra) {
  return Object.assign({ dir: 'dep', flight: 'AC7755', airline: 'AC', state: 'ontime', _stExplicit: false, _ts: NOW + 40 * MIN,
    _revTs: null, schedTime: '18:40', estTime: '18:40', gate: '4', belt: '', cityIata: 'YUL', _loc: 'YUL',
    _offAct: 0, _offEst: 0, offAct: '', otherTime: '19:50', durMin: 70, _actualArrTime: null, _liveDown: null, _liveUp: null }, extra || {});
}
const at = (fs, k) => fs.steps.find((s) => s.k === k);
const states = (fs) => fs.steps.map((s) => s.k + ':' + s.st).join(' ');
const air = (ago, extra) => Object.assign({ lat: 46.6, lon: -66.2, alt: 21000, gs: 380, hdg: 95, t: Math.round((NOW - ago) / 1000), gnd: false, src: 'fr24' }, extra || {});

// ── 1. THE STEPS, FROM EVERY STATUS ──────────────────────────────────────
test('an arrival still to leave: every step ahead', () => {
  for (const st of ['scheduled', 'ontime', 'expected', 'delayed', 'early']) {
    const fs = followSteps(arrival({ state: st }), null, NOW);
    assert.equal(states(fs), 'dep:wait air:wait land:wait gate:wait bags:wait', st);
    assert.equal(at(fs, 'gate').gate, '4');
    assert.equal(at(fs, 'bags').belt, '2');
  }
});

test('an arrival in the air: Departed at the origin\'s time, In flight with the time left', () => {
  const fs = followSteps(arrival({ state: 'active', _stExplicit: true, _revTs: NOW + 25 * MIN, _offAct: NOW - 60 * MIN, offAct: '17:04' }), null, NOW);
  assert.equal(states(fs), 'dep:done air:now land:wait gate:wait bags:wait');
  assert.equal(at(fs, 'dep').t, '17:04');
  assert.equal(at(fs, 'air').left, 25);
  // the same flight the feed still calls On time, with a fresh fix in the air:
  // it has left (the origin's departure, on evidence)
  const seen = followSteps(arrival({ _revTs: NOW + 79 * MIN }), air(60000), NOW);
  assert.equal(states(seen), 'dep:done air:now land:wait gate:wait bags:wait');
  assert.equal(at(seen, 'air').left, 79);
  assert.equal(at(seen, 'dep').t, '', 'no departure time it was not given');
  // a fix 20 minutes old is no position
  assert.equal(states(followSteps(arrival(), air(20 * MIN), NOW)), 'dep:wait air:wait land:wait gate:wait bags:wait');
});

test('landed, not yet on its stand: Landed now, taxiing to its gate for 20 minutes', () => {
  // Moncton's own touchdown (BD 61): Landed, the worker has not seen it stop
  const card = arrival({ state: 'landed', _stExplicit: true, estTime: '18:35', _revTs: NOW - 4 * MIN, _offAct: NOW - 95 * MIN,
    _liveDown: { t: NOW - 4 * MIN, st: false } });
  const fs = followSteps(card, null, NOW);
  assert.equal(states(fs), 'dep:done air:done land:now gate:wait bags:wait');
  assert.equal(at(fs, 'land').t, '18:35');
  assert.equal(at(fs, 'land').taxi, true);
  assert.equal(at(fs, 'air').dur, 91, 'the time in the air: the origin\'s runway time to the touchdown');
  // half an hour on, with no stop seen and no fix: still Landed, no taxi line
  const later = followSteps(Object.assign({}, card, { _liveDown: { t: NOW - 30 * MIN, st: false } }), null, NOW);
  assert.equal(at(later, 'land').st, 'now');
  assert.equal(at(later, 'land').taxi, false);
  // ... unless a fresh fix has it on the ground
  assert.equal(at(followSteps(Object.assign({}, card, { _liveDown: { t: NOW - 30 * MIN, st: false } }), air(30000, { gnd: true, alt: 0 }), NOW), 'land').taxi, true);
});

test('on its stand: At the gate, then the bags on the belt for the boards\' belt window', () => {
  // the worker saw it stop on a stand
  const stopped = followSteps(arrival({ state: 'landed', _stExplicit: true, _liveDown: { t: NOW - 8 * MIN, st: true } }), null, NOW);
  assert.equal(states(stopped), 'dep:done air:done land:done gate:done bags:now');
  // the airport's own Arrived, with its runway time
  const arr = arrival({ state: 'arrived', _stExplicit: true, _actualArrTime: iso(NOW - 10 * MIN), estTime: '18:30' });
  assert.equal(states(followSteps(arr, null, NOW)), 'dep:done air:done land:done gate:done bags:now');
  // 45 minutes after it landed the bags are out
  const gone = arrival({ state: 'arrived', _stExplicit: true, _actualArrTime: iso(NOW - 50 * MIN) });
  assert.equal(states(followSteps(gone, null, NOW)), 'dep:done air:done land:done gate:done bags:done');
  // no belt known: the step stands, with no number
  assert.equal(at(followSteps(arrival({ state: 'arrived', _stExplicit: true, belt: '' }), null, NOW), 'bags').belt, '');
});

test('Landed and At the gate are the boards\' own rules (fidsInboundHasArrived, fidsInboundOnStand)', () => {
  const rows = [
    arrival({ state: 'landed', _stExplicit: true }),
    arrival({ state: 'landed', _stExplicit: true, _liveDown: { t: NOW - MIN, st: true } }),
    arrival({ state: 'arrived', _stExplicit: true }),
    arrival({ state: 'arrived', _stExplicit: false, _actualArrTime: iso(NOW - 3 * MIN) }),
    // the feed still says en route, with a runway time just past: down, and on its stand, as the boards read it
    arrival({ state: 'active', _stExplicit: true, _actualArrTime: iso(NOW - 3 * MIN) }),
    // an "actual" still 20 minutes ahead is an estimate
    arrival({ state: 'active', _stExplicit: true, _actualArrTime: iso(NOW + 20 * MIN) }),
    // the clock's own Arrived, with no evidence
    arrival({ state: 'arrived', _stExplicit: false }),
    arrival({ state: 'delayed', _stExplicit: true }),
  ];
  for (const c of rows) {
    const row = STEPS.trkBoardRow(c);
    const down = BOARD.fidsInboundHasArrived(row, NOW), stand = down && BOARD.fidsInboundOnStand(row);
    const fs = followSteps(c, null, NOW);
    assert.equal(fs.landed, down, JSON.stringify(row) + ' landed');
    assert.equal(fs.onStand, stand, JSON.stringify(row) + ' on stand');
  }
});

test('cancelled or diverted: no tracker', () => {
  assert.equal(followSteps(arrival({ state: 'cancelled' }), air(MIN), NOW), null);
  assert.equal(followSteps(arrival({ state: 'diverted' }), null, NOW), null);
  assert.equal(followSteps(departure({ state: 'cancelled' }), null, NOW), null);
  assert.equal(followSteps(null, null, NOW), null);
});

test('a departure: Departed by its own word, In flight to the far end, Landed there', () => {
  for (const st of ['scheduled', 'ontime', 'boarding', 'final', 'gateclosed', 'delayed']) {
    assert.equal(states(followSteps(departure({ state: st }), null, NOW)), 'dep:wait air:wait land:wait', st);
  }
  // a fix in the air never says Departed where the boards do not (the word is the boards')
  assert.equal(states(followSteps(departure({ state: 'boarding' }), air(MIN), NOW)), 'dep:wait air:wait land:wait');
  const up = departure({ state: 'departed', _stExplicit: true, _revTs: NOW - 30 * MIN, estTime: '17:30', _offEst: NOW + 50 * MIN });
  const fs = followSteps(up, null, NOW);
  assert.equal(states(fs), 'dep:done air:now land:wait');
  assert.equal(at(fs, 'dep').t, '17:30');
  assert.equal(at(fs, 'air').left, 50);
  // no time at the far end: its flight time from the takeoff
  assert.equal(at(followSteps(Object.assign({}, up, { _offEst: 0 }), null, NOW), 'air').left, 40);
  // the far end's runway time has passed: landed there
  const down = followSteps(Object.assign({}, up, { _offAct: NOW - 5 * MIN, offAct: '19:25' }), null, NOW);
  assert.equal(states(down), 'dep:done air:done land:done');
  assert.equal(at(down, 'land').t, '19:25');
  assert.equal(at(down, 'air').dur, 25);
});

// Moncton (as js/airport-coords.js holds it) and Montreal-Trudeau
const YQM_LL = [46.1122, -64.6786];
const YUL_LL = [45.4706, -73.7408];
const ground = (ago, ll, extra) => air(ago, Object.assign({ lat: ll[0], lon: ll[1], alt: 0, gs: 8, gnd: true }, extra || {}));
test('a departure still here long after its Departed (taxiing out, de-icing) has not landed at the far end', () => {
  // Departed 15 minutes ago (often the pushback), a fresh fix at 0 ft on the apron here
  const dep = departure({ state: 'departed', _stExplicit: true, _revTs: NOW - 15 * MIN, estTime: '17:45', _offEst: NOW + 60 * MIN });
  let fs = followSteps(dep, ground(30000, [46.1105, -64.6871]), NOW, YQM_LL);
  // still here: Departed is the step it is on, not In flight, and no time left is shown
  assert.equal(states(fs), 'dep:now air:wait land:wait');
  assert.equal(at(fs, 'dep').t, '17:45');
  assert.equal(at(fs, 'air').left, 0);
  assert.equal(fs.landed, false);
  assert.equal(fs.landAt, 0);
  assert.equal(at(fs, 'air').dur, 0);
  // still here 40 minutes on, de-icing a few km out on the field
  fs = followSteps(Object.assign({}, dep, { _revTs: NOW - 40 * MIN }), ground(20000, [46.125, -64.70]), NOW, YQM_LL);
  assert.equal(states(fs), 'dep:now air:wait land:wait');
  // once a fix shows it in the air: In flight, with the time left
  fs = followSteps(dep, air(30000, { lat: 46.3, lon: -65.2 }), NOW, YQM_LL);
  assert.equal(states(fs), 'dep:done air:now land:wait');
  assert.equal(at(fs, 'air').left, 60);
  // an old ground fix here (over 15 minutes) proves nothing: In flight as the word says
  assert.equal(states(followSteps(dep, ground(20 * MIN, [46.1105, -64.6871]), NOW, YQM_LL)), 'dep:done air:now land:wait');
  // the places not loaded yet: no distance, so no landing on a fix alone
  assert.equal(states(followSteps(dep, ground(30000, YUL_LL), NOW)), 'dep:done air:now land:wait');
  // on the ground at the far end, 74 minutes after it left: landed there
  const far = departure({ state: 'departed', _stExplicit: true, _revTs: NOW - 75 * MIN, estTime: '16:45', _offEst: NOW - 2 * MIN });
  fs = followSteps(far, ground(60000, YUL_LL), NOW, YQM_LL);
  assert.equal(states(fs), 'dep:done air:done land:done');
  assert.equal(fs.landAt, NOW - 60000);
  assert.equal(at(fs, 'air').dur, 74);
  // ... but not on a fix there older than 15 minutes, nor one taken in the
  // first 10 minutes after it left
  assert.equal(states(followSteps(far, ground(20 * MIN, YUL_LL), NOW, YQM_LL)), 'dep:done air:now land:wait');
  const soon = departure({ state: 'departed', _stExplicit: true, _revTs: NOW - 5 * MIN });
  assert.equal(states(followSteps(soon, ground(30000, YUL_LL), NOW, YQM_LL)), 'dep:done air:now land:wait');
  // the far end's runway time is evidence on its own, wherever the last fix was
  const off = followSteps(Object.assign({}, dep, { _offAct: NOW - MIN, offAct: '18:59' }), ground(30000, [46.1105, -64.6871]), NOW, YQM_LL);
  assert.equal(states(off), 'dep:done air:done land:done');
  assert.equal(off.landAt, NOW - MIN);
  // the distance itself: Moncton to Montreal-Trudeau is about 706 km
  const km = STEPS.trkKm(YQM_LL, YUL_LL);
  assert.ok(km > 695 && km < 715, String(km));
});

// ── 2. NO PAID CALL FROM THE PHONE ───────────────────────────────────────
test('the phone never asks a paid route: the tracker asks the site\'s own /follow and nothing else', () => {
  // no position or provider route in any string of the app's code (its notes
  // may name a route it does not use)
  const CODE = APP.split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');
  const quoted = (re) => new RegExp('([\'"`])(?:(?!\\1)[^\\n])*' + re.source + '(?:(?!\\1)[^\\n])*\\1', 'i');
  for (const re of [/\/adsb\b/, /\/fr24\b/, /\/fltrack\b/, /\/opinfo\b/, /\/reg\b/, /\/fararr\b/, /aerodatabox/, /rapidapi/,
    /flightradar24\.com/, /\/traffic\//, /\/landings\b/, /opensky-network/, /adsbexchange/, /airplanes\.live/, /adsb\.lol/]) {
    assert.doesNotMatch(CODE, quoted(re), String(re));
  }
  // the routes the app asked before this change, and the tracker's own
  const routes = [...new Set([...CODE.matchAll(/fetch\((?:APP_PROXY\+|PROXY\+)?'([^'?]*)/g)].map((m) => m[1]))].sort();
  assert.deepEqual(routes, ['/api/airport-config/', '/flights/cached/', '/wxcurrent', '/acinfo'].sort());
  // the tracker's one request
  const calls = TRACKER.match(/\bfetch\(/g) || [];
  assert.equal(calls.length, 1, 'one request in the tracker');
  assert.match(fnOf('trkPoll'), /fetch\(trkUrl\(f\)\)/);
  const trkUrl = new Function('CURAP', fnOf('trkUrl') + '\nreturn trkUrl;')('YQM');
  const u = trkUrl({ flight: 'AC7754', dir: 'arr', _loc: 'YUL', _ts: NOW + 25 * MIN });
  assert.equal(u, '/follow/AC7754?ap=YQM&dir=arr&far=YUL&ts=' + (NOW + 25 * MIN));
  // a new time here is the one asked (the row time the traffic screen names a plane by)
  assert.equal(trkUrl({ flight: 'PB923', dir: 'dep', _loc: 'YYG', _ts: NOW - 20 * MIN, _revTs: NOW - 15 * MIN }),
    '/follow/PB923?ap=YQM&dir=dep&far=YYG&ts=' + (NOW - 15 * MIN));
  assert.match(u, /^\/follow\/[A-Z0-9]+\?/, 'same origin, the site\'s own route');
  // asked only for a flight near its time, never one cancelled or diverted,
  // never from a file opened alone; and stopped when the flight closes
  const wanted = new Function('location', 'TRK_WINDOW_MS', fnOf('trkWanted') + '\nreturn trkWanted;');
  const w = wanted({ protocol: 'https:' }, 6 * 3600000);
  assert.equal(w({ state: 'ontime', _ts: Date.now() + 2 * 3600000 }), true);
  assert.equal(w({ state: 'ontime', _ts: Date.now() + 9 * 3600000 }), false);
  assert.equal(w({ state: 'cancelled', _ts: Date.now() }), false);
  assert.equal(wanted({ protocol: 'file:' }, 6 * 3600000)({ state: 'ontime', _ts: Date.now() }), false);
  assert.match(fnOf('closeFlight'), /trkStop\(\);/);
  assert.match(fnOf('trkPoll'), /document\.hidden/);
  assert.match(fnOf('trkPoll'), /Math\.max\(10,/, 'never faster than every 10 s');
  // a question the route does not answer (4xx) is not asked again
  assert.match(fnOf('trkPoll'), /\(r\.status>=400&&r\.status<500\)\?\{st:'no'\}/);
  assert.match(fnOf('trkPoll'), /if\(j&&j\.st==='no'\)\{TRK\.off=true;trkPaint\(\);return;\}/);
  assert.match(fnOf('trkPoll'), /if\(!f\|\|flightKey\(f\)!==TRK\.k\|\|TRK\.off\|\|document\.hidden/);
});

test('the map: the site\'s own tiles, the boards\' plane art, its credits, light and dark, no motion asked', () => {
  assert.match(TRACKER, /src="\/tiles\/osm\/'\+v\.z\+'\/'\+x\+'\/'\+ty\+'\.png"/);
  assert.doesNotMatch(APP, /cartocdn|basemaps\.carto|tile\.openstreetmap\.org|maptiler|mapbox/i);
  assert.match(fnOf('trkPlane'), /mapPlaneSpecFor\(raw,/);
  assert.match(fnOf('trkPlane'), /mapPlaneScale\(spec,art,/);
  // OpenStreetMap always, Flightradar24 whenever its fix is the one drawn
  assert.match(fnOf('trkMapHtml'), /BoardStrings\.bs\('credOsmLine',langRes\(\)\)/);
  assert.match(fnOf('trkMapHtml'), /pos\.src!=='rx'\?\[BoardStrings\.bs\('appTrkCredPos',langRes\(\)\)\]/);
  assert.match(APP, /:root\[data-theme="dark"\] \.trk-map \.tl\{filter:/);
  assert.match(APP, /@media \(prefers-reduced-motion: reduce\)\{\.trk-map \.foot \.live\{animation:none;\}\}/);
  assert.match(fnOf('openFlight'), /if\(trk\)trkStart\(f\);else trkStop\(\);/);
  // the livery is checked by the /acinfo registration too, as openFlight does
  assert.match(fnOf('trkPlane'), /_reg:f\.reg\|\|\(aci&&aci\.reg\)\|\|''/);
});

// trkMapHtml lifted out of app.html, with the page around it made up: the
// places, the box it is drawn in, and the plane (its art is the boards')
const escH = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function mapAt(width) {
  const page = {
    window: { AIRPORT_COORDS: { YQM: YQM_LL, YUL: YUL_LL }, innerWidth: width },
    document: { getElementById: (id) => (id === 'detail' ? { clientWidth: width } : null) },
    CURAP: 'YQM', BoardStrings: BS, langRes: () => 'en', esc: escH, dispIata: (c) => c,
    wxPlaceAt: (co, c) => (co && co[c]) || null, _coords: () => Promise.resolve({}), trkPaint: () => {},
    trkPlane: (v, f, p) => { const q = trkPxOf(v, p); return '<div class="plane" style="left:' + q[0].toFixed(1) + 'px;top:' + q[1].toFixed(1) + 'px"></div>'; },
  };
  let trkPxOf = null;
  const src = [line(/^const TRK_FRESH_MS=[^\n]*/m), line(/^const TRK_MAP_H=[^\n]*/m), 'let TRK_CO_ASKED=false;',
    fnOf('trkW'), fnOf('trkArc'), fnOf('trkBearing'), fnOf('trkView'), fnOf('trkPx'), fnOf('trkTiles'), fnOf('trkPath'), fnOf('trkFill'), fnOf('trkMapHtml')]
    .join('\n') + '\nreturn { trkMapHtml, trkPx: (v, p) => trkPx(v, p[0], p[1]) };';
  const kit = new Function(...Object.keys(page), src)(...Object.values(page));
  trkPxOf = kit.trkPx;
  return kit.trkMapHtml;
}
const num2 = (s) => s.split(/[ ,]/).map(Number);
const pathEnds = (html, cls) => {
  const d = new RegExp('<path class="' + cls + '" d="([^"]+)"').exec(html)[1];
  const pts = d.replace(/[ML]/g, '|').split('|').map((x) => x.trim()).filter(Boolean).map(num2);
  return [pts[0], pts[pts.length - 1]];
};
const dotAt = (html, cls) => num2(new RegExp('<span class="ap ' + cls + '" style="left:([-\\d.]+)px;top:([-\\d.]+)px"').exec(html).slice(1).join(' '));
test('the map is drawn to the width of its box, phone or tablet, upright or on its side: lines, places and plane in the same pixels', () => {
  const card = arrival({ state: 'active', _stExplicit: true, _revTs: NOW + 25 * MIN, _offAct: NOW - 60 * MIN });
  const pos = air(60000, { lat: 47.05, lon: -65.6, hdg: 149 });
  const fs = followSteps(card, pos, NOW, YQM_LL);
  for (const width of [390, 844, 768, 1024]) {
    const html = mapAt(width)(card, fs, pos, NOW, false);
    const W = width - 26;
    // the drawing is the box's width (no cap), and the SVG is never scaled to fit
    assert.match(html, new RegExp('<svg class="lines" width="' + W + '" height="172" viewBox="0 0 ' + W + ' 172"'), String(width));
    // the line flown starts on the origin's dot and the line to go ends on this airport's
    const [from0] = pathEnds(html, 'flown'), [, to1] = pathEnds(html, 'togo');
    const fromDot = dotAt(html, 'from'), toDot = dotAt(html, 'to');
    assert.ok(Math.abs(from0[0] - fromDot[0]) < 0.2 && Math.abs(from0[1] - fromDot[1]) < 0.2, width + ': ' + from0 + ' vs ' + fromDot);
    assert.ok(Math.abs(to1[0] - toDot[0]) < 0.2 && Math.abs(to1[1] - toDot[1]) < 0.2, width + ': ' + to1 + ' vs ' + toDot);
    // both places inside the drawing, and the tiles cover all of it
    for (const q of [fromDot, toDot]) assert.ok(q[0] >= 0 && q[0] <= W && q[1] >= 0 && q[1] <= 172, width + ': ' + q);
    const tiles = [...html.matchAll(/<img alt="" draggable="false" decoding="async" src="\/tiles\/osm\/[^"]+" style="left:([-\d.]+)px;top:([-\d.]+)px;width:([\d.]+)px;height:([\d.]+)px">/g)].map((m) => m.slice(1).map(Number));
    assert.ok(tiles.length > 0);
    assert.ok(Math.min(...tiles.map((t) => t[0])) <= 0 && Math.max(...tiles.map((t) => t[0] + t[2])) >= W, width + ': tiles to the right edge');
  }
  // the SVG takes no size from the box in the page's style
  assert.match(APP, /\.trk-map svg\.lines\{position:absolute;left:0;top:0;overflow:visible;pointer-events:none;\}/);
  assert.doesNotMatch(fnOf('trkMapHtml'), /Math\.min\(640/);
  // drawn again when the box changes (a phone turned on its side)
  assert.match(TRACKER, /window\.addEventListener\('resize',function\(\)\{clearTimeout\(_trkRz\);_trkRz=setTimeout\(trkPaint,150\);\}\);/);
  // a paint with the same view keeps the tiles on screen
  assert.match(fnOf('trkPaint'), /if\(old&&nu&&old\.getAttribute\('data-v'\)===nu\.getAttribute\('data-v'\)\)nu\.replaceWith\(old\);/);
});

test('the map: a landed plane is never drawn at a fix in the air from before it landed; nothing said of a position before the first answer', () => {
  const map = mapAt(390);
  const card = arrival({ state: 'landed', _stExplicit: true, estTime: '18:35', _revTs: NOW - 4 * MIN, _offAct: NOW - 95 * MIN,
    _liveDown: { t: NOW - 4 * MIN, st: false } });
  // the last fix in the air, 6 minutes old: the plane has landed since
  let pos = air(6 * MIN, { lat: 46.2, lon: -64.4, alt: 2500 });
  let fs = followSteps(card, pos, NOW, YQM_LL);
  assert.equal(fs.landed, true);
  assert.equal(fs.landAt, NOW - 4 * MIN);
  let html = map(card, fs, pos, NOW, false);
  assert.doesNotMatch(html, /class="plane"/);
  assert.doesNotMatch(html, /class="flown"/);
  // a fix on the ground since: drawn where it is
  pos = ground(30000, [46.1139, -64.6863]);
  html = map(card, followSteps(card, pos, NOW, YQM_LL), pos, NOW, false);
  assert.match(html, /class="plane"/);
  // in the air: drawn
  const up = arrival({ state: 'active', _stExplicit: true, _revTs: NOW + 25 * MIN, _offAct: NOW - 60 * MIN });
  pos = air(60000, { lat: 47.05, lon: -65.6 });
  assert.match(map(up, followSteps(up, pos, NOW, YQM_LL), pos, NOW, false), /class="plane"/);
  // no position: the route and the plain words, once the route has answered...
  fs = followSteps(up, null, NOW, YQM_LL);
  html = map(up, fs, null, NOW, false);
  assert.match(html, /<div class="none" role="status">/);
  assert.match(html, /Position not available yet/);
  // ... and before its first answer, the route alone
  html = map(up, fs, null, NOW, true);
  assert.doesNotMatch(html, /class="none"/);
  assert.match(html, /<path class="route"/);
  assert.match(html, /<span class="cap">Route<\/span>/);
  assert.match(fnOf('trkHtml'), /trkMapHtml\(f,fs,pos,now,!\(mine&&TRK\.got\)&&trkWanted\(f\)\)/);
});

// ── 3. /follow/<flight>: READ FROM WHAT THE WORKER HOLDS ─────────────────
let mod = null;
async function follow() {
  if (!mod) mod = await import(pathToFileURL(path.join(ROOT, 'workers', 'phone-follow.js')).href);
  mod._phoneFollowReset();
  return mod;
}
function kv(records, opts) {
  const reads = [];
  const store = new Map(Object.entries(records || {}));
  return {
    reads,
    async get(key, o) {
      reads.push(key);
      if (opts && opts.fail) throw new Error('kv down');
      if (!store.has(key)) return null;
      const v = store.get(key);
      if (o && o.type === 'json') return JSON.parse(JSON.stringify(v));
      return typeof v === 'string' ? v : JSON.stringify(v);
    },
    async put() { throw new Error('the follow route never writes'); },
    async delete() { throw new Error('the follow route never deletes'); },
    async list() { throw new Error('the follow route never lists'); },
  };
}
function bucket(snap, ageS) {
  const reads = [];
  return {
    reads,
    async get(key) {
      reads.push(key);
      if (!snap) return null;
      return { uploaded: new Date(Date.now() - (ageS || 3) * 1000), async text() { return JSON.stringify(snap); } };
    },
    async put() { throw new Error('the follow route never writes'); },
    async delete() { throw new Error('the follow route never deletes'); },
  };
}
const LEG = 'a1b2c3d4';
function track(nowS, extra) {
  return Object.assign({ f: 'PB7754', o: 'YUL', d: 'YQM',
    pts: [[47.30, -68.55, 21000, nowS - 400], [46.95, -66.40, 15000, nowS - 90], [46.90, -66.10, 13000, nowS - 30]] }, extra || {});
}
const BOARD_HOST = 'https://fids.example.com';
// an arrival due here in 10 minutes
const TS_NEAR = Date.now() + 10 * MIN;
async function ask(m, f, q, env, init, host) {
  return m.phoneFollow(new Request((host || BOARD_HOST) + '/follow/' + f + (q == null ? '?ap=YQM&dir=arr&far=YUL&ts=' + TS_NEAR : q), init), env, {});
}
// a plane of the receiver's list (readsb), 15 km out on final for 24
function rxPlane(extra) {
  return Object.assign({ hex: 'c0507a', type: 'adsb_icao', flight: 'PVL7754 ', lat: 46.18, lon: -64.55, alt_baro: 3000, gs: 160,
    track: 235, baro_rate: -700, seen_pos: 1, category: 'A2', info: { reg: 'C-FPPI', type: 'DH8D', owner: 'PAL Airlines' } }, extra || {});
}
// every request this module could make fails the test
async function noFetch(fn) {
  const was = globalThis.fetch;
  globalThis.fetch = () => { throw new Error('the follow route never asks anything upstream'); };
  try { return await fn(); } finally { globalThis.fetch = was; }
}

test('a flight the gate screens followed: its newest FR24 fix, with heading and speed off the one before', async () => {
  const m = await follow();
  const nowS = Math.floor(Date.now() / 1000);
  const store = kv({ ['trkix:v1:PB7754']: LEG, ['trk:v1:' + LEG]: track(nowS) });
  const r = await noFetch(() => ask(m, 'AC7754', null, { FIDS_LIVE_FLIGHTS: store }));
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('Cache-Control'), 'public, max-age=10', 'edge-cached a few seconds');
  assert.equal(r.headers.get('X-Robots-Tag'), 'noindex');
  const j = await r.json();
  assert.deepEqual(Object.keys(j).sort(), ['ap', 'f', 'next', 'now', 'pos', 'st']);
  assert.equal(j.f, 'AC7754');
  assert.equal(j.st, 'ok');
  assert.equal(j.next, 10);
  assert.deepEqual(Object.keys(j.pos).sort(), ['alt', 'gnd', 'gs', 'hdg', 'lat', 'lon', 'src', 't'], 'position, altitude, speed, heading, time, on the ground');
  assert.deepEqual([j.pos.lat, j.pos.lon, j.pos.alt, j.pos.t, j.pos.gnd, j.pos.src], [46.9, -66.1, 13000, nowS - 30, false, 'fr24']);
  assert.ok(j.pos.hdg > 90 && j.pos.hdg < 110, 'heading east-south-east: ' + j.pos.hdg);
  assert.ok(j.pos.gs > 600 && j.pos.gs < 800, 'speed from the two fixes, kt: ' + j.pos.gs);
  // AC7754 is also read under PB7754 (acMemKeysFor), and only the store was read
  assert.deepEqual(store.reads, ['trkix:v1:AC7754', 'trkix:v1:PB7754', 'trkix:v1:QK7754', 'trk:v1:' + LEG]);
  const text = JSON.stringify(j);
  for (const w of [LEG, 'PB7754', 'YUL"', '"o"', '"d"', '"pts"', '"id"', '"cs"', '"reg"', '"hex"']) assert.ok(!text.includes(w), 'names ' + w);
});

test('only this flight\'s leg, only a recent fix', async () => {
  const m = await follow();
  const nowS = Math.floor(Date.now() / 1000);
  const env = (rec) => ({ FIDS_LIVE_FLIGHTS: kv({ ['trkix:v1:AC7754']: LEG, ['trk:v1:' + LEG]: rec }) });
  // a leg to another airport
  let j = await (await ask(m, 'AC7754', null, env(track(nowS, { d: 'YHZ' })))).json();
  assert.equal(j.pos, null);
  // from another origin than the far end asked
  m._phoneFollowReset();
  j = await (await ask(m, 'AC7754', null, env(track(nowS, { o: 'YYZ' })))).json();
  assert.equal(j.pos, null);
  // a departure asked of the same leg: it leaves YUL, not YQM
  m._phoneFollowReset();
  j = await (await ask(m, 'AC7754', '?ap=YQM&dir=dep', env(track(nowS)))).json();
  assert.equal(j.pos, null);
  // fixes four hours old
  m._phoneFollowReset();
  j = await (await ask(m, 'AC7754', null, env(track(nowS - 4 * 3600)))).json();
  assert.equal(j.pos, null);
  assert.equal(j.next, 30);
  // a leg time a day away from the fixes (yesterday's flight under today's number)
  m._phoneFollowReset();
  j = await (await ask(m, 'AC7754', '?ap=YQM&dir=arr&ts=' + ((nowS + 26 * 3600) * 1000), env(track(nowS)))).json();
  assert.equal(j.pos, null);
  // on the ground: the newest point at 0 ft
  m._phoneFollowReset();
  j = await (await ask(m, 'AC7754', null, env(track(nowS, { pts: [[46.112, -64.68, 0, nowS - 40], [46.1153, -64.6881, 0, nowS - 10]] })))).json();
  assert.equal(j.pos.gnd, true);
  assert.equal(j.pos.alt, 0);
});

test('Moncton\'s receiver: its airline flight by callsign, inside the traffic screen\'s limits, never a private plane', async () => {
  const m = await follow();
  const snap = { now: Date.now() / 1000, aircraft: [rxPlane()] };
  let r = await noFetch(() => ask(m, 'AC7754', null, { FIDS_PRIVATE: bucket(snap) }));
  let j = await r.json();
  assert.equal(j.pos.src, 'rx');
  assert.deepEqual([j.pos.lat, j.pos.lon, j.pos.alt, j.pos.gs, j.pos.hdg, j.pos.gnd], [46.18, -64.55, 3000, 160, 235, false]);
  assert.deepEqual(Object.keys(j.pos).sort(), ['alt', 'gnd', 'gs', 'hdg', 'lat', 'lon', 'src', 't']);
  const text = JSON.stringify(j);
  for (const w of ['c0507a', 'PVL7754', 'C-FPPI', 'DH8D', 'PAL Airlines', '46.1122', '-64.6786']) assert.ok(!text.includes(w), 'names ' + w);
  // what may not be matched
  const none = async (plane, f, ageS) => {
    m._phoneFollowReset();
    const b = bucket({ aircraft: [plane] }, ageS);
    return (await (await ask(m, f || 'AC7754', null, { FIDS_PRIVATE: b })).json()).pos;
  };
  assert.equal(await none(rxPlane({ info: { reg: 'C-FPPI', owner: 'Private owner' } })), null, 'a plane of a private owner');
  assert.equal(await none(rxPlane({ flight: 'CFPPI', info: { reg: 'C-FPPI' } })), null, 'a callsign that is the registration');
  assert.equal(await none(rxPlane({ mlat: ['lat', 'lon'] })), null, 'a position from MLAT');
  assert.equal(await none(rxPlane({ flight: 'PVL7764' })), null, 'another number');
  assert.equal(await none(rxPlane({ flight: 'WJA7754' })), null, 'another airline with the same digits');
  assert.equal(await none(rxPlane({ seen_pos: 45 })), null, 'not seen in the last 30 s');
  assert.equal(await none(rxPlane(), 'AC7754', 200), null, 'a push older than 75 s');
  assert.equal(await none(rxPlane({ alt_baro: 25000 })), null, 'above the traffic screen\'s ceiling');
  // Jazz's short callsign for an Express number
  m._phoneFollowReset();
  j = await (await ask(m, 'AC8542', '?ap=YQM&dir=arr&ts=' + TS_NEAR, { FIDS_PRIVATE: bucket({ aircraft: [rxPlane({ flight: 'JZA542' })] }) })).json();
  assert.equal(j.pos.src, 'rx');
  // two planes that could be it: neither
  m._phoneFollowReset();
  j = await (await ask(m, 'AC7754', null, { FIDS_PRIVATE: bucket({ aircraft: [rxPlane(), rxPlane({ hex: 'c0507b', lat: 46.2 })] }) })).json();
  assert.equal(j.pos, null);
  // the receiver is read only for an airport that has one
  m._phoneFollowReset();
  const b = bucket(snap);
  await ask(m, 'AC123', '?ap=YYZ&dir=dep&far=YVR', { FIDS_PRIVATE: b, FIDS_LIVE_FLIGHTS: kv({}) });
  assert.deepEqual(b.reads, []);
  // and only its last push, rx/now.json
  m._phoneFollowReset();
  const b2 = bucket(snap);
  await ask(m, 'AC7754', null, { FIDS_PRIVATE: b2 });
  assert.deepEqual(b2.reads, ['rx/now.json']);
  // no time asked: the receiver cannot say it is this flight, and is not read
  m._phoneFollowReset();
  const b3 = bucket(snap);
  assert.equal((await (await ask(m, 'AC7754', '?ap=YQM&dir=arr&far=YUL', { FIDS_PRIVATE: b3 })).json()).pos, null);
  assert.deepEqual(b3.reads, []);
});

test('Moncton\'s receiver and a same-number through flight (PB923 in, PB923 out): only near the flight\'s time, never the plane going the other way', async () => {
  const m = await follow();
  // PVL923 climbing out of Moncton to the north-east, and PVL923 on its way in from the north-east
  const out = rxPlane({ flight: 'PVL923', lat: 46.13, lon: -64.62, alt_baro: 4000, gs: 190, track: 60, baro_rate: 1800, info: { reg: 'C-GPAL', type: 'DH8C', owner: 'PAL Airlines' } });
  const inb = rxPlane({ flight: 'PVL923', lat: 46.16, lon: -64.5, alt_baro: 4000, gs: 190, track: 240, baro_rate: -900, info: { reg: 'C-GPAL', type: 'DH8C', owner: 'PAL Airlines' } });
  const pos = async (q, plane) => {
    m._phoneFollowReset();
    return (await (await noFetch(() => ask(m, 'PB923', q, { FIDS_PRIVATE: bucket({ aircraft: [plane] }) }))).json()).pos;
  };
  const t = (min) => Date.now() + min * MIN;
  // the arrival that landed 50 minutes ago: not the outbound climbing out
  assert.equal(await pos('?ap=YQM&dir=arr&far=YUL&ts=' + t(-50), out), null, 'past the arrival window');
  // an arrival due in 10 minutes: not a plane climbing away from here
  assert.equal(await pos('?ap=YQM&dir=arr&far=YUL&ts=' + t(10), out), null, 'the other way');
  // ... the plane on its way in is
  assert.equal((await pos('?ap=YQM&dir=arr&far=YUL&ts=' + t(10), inb)).src, 'rx');
  // the departure due in 3 hours: not the inbound on approach
  assert.equal(await pos('?ap=YQM&dir=dep&far=YYG&ts=' + t(180), inb), null, 'ahead of the departure window');
  // a departure due in 10 minutes: not the inbound either
  assert.equal(await pos('?ap=YQM&dir=dep&far=YYG&ts=' + t(10), inb), null, 'the other way');
  // the departure that left 5 minutes ago: the plane climbing out is
  const p = await pos('?ap=YQM&dir=dep&far=YYG&ts=' + t(-5), out);
  assert.equal(p.src, 'rx');
  assert.deepEqual([p.lat, p.lon, p.alt, p.hdg], [46.13, -64.62, 4000, 60]);
  // the phase is for the match only: it never leaves the Worker
  m._phoneFollowReset();
  const j = await (await ask(m, 'PB923', '?ap=YQM&dir=dep&far=YYG&ts=' + t(-5), { FIDS_PRIVATE: bucket({ aircraft: [out] }) })).json();
  assert.deepEqual(Object.keys(j.pos).sort(), ['alt', 'gnd', 'gs', 'hdg', 'lat', 'lon', 'src', 't']);
  assert.ok(!JSON.stringify(j).includes('"ph"'));
  // the windows are the traffic screen's (traffic.js matchRow)
  const TRAFFIC = rd('fids-current/js/traffic.js');
  assert.match(TRAFFIC, /var lo = kind === 'arr' \? 30 : 60, hi = kind === 'arr' \? 75 : 20;/);
  assert.match(MODULE, /const FW_RX_WIN = \{ arr: \{ lo: 1800, hi: 4500 \}, dep: \{ lo: 3600, hi: 1200 \} \};/);
});

test('of the two, the newer fix is drawn', async () => {
  const m = await follow();
  const nowS = Math.floor(Date.now() / 1000);
  const env = { FIDS_LIVE_FLIGHTS: kv({ ['trkix:v1:AC7754']: LEG, ['trk:v1:' + LEG]: track(nowS) }), FIDS_PRIVATE: bucket({ aircraft: [rxPlane()] }) };
  let j = await (await ask(m, 'AC7754', null, env)).json();
  assert.equal(j.pos.src, 'rx', 'the receiver heard it seconds ago; the FR24 fix is 30 s old');
  m._phoneFollowReset();
  const env2 = { FIDS_LIVE_FLIGHTS: kv({ ['trkix:v1:AC7754']: LEG, ['trk:v1:' + LEG]: track(nowS, { pts: [[46.9, -66.1, 13000, nowS]] }) }),
    FIDS_PRIVATE: bucket({ aircraft: [rxPlane({ seen_pos: 20 })] }) };
  j = await (await ask(m, 'AC7754', null, env2)).json();
  assert.equal(j.pos.src, 'fr24');
  assert.equal(j.pos.hdg, null, 'one fix: no heading');
  assert.equal(j.pos.gs, null, 'one fix: no speed');
});

test('the route: its questions, its answers, its hosts', async () => {
  const m = await follow();
  const nowS = Math.floor(Date.now() / 1000);
  const store = kv({ ['trkix:v1:AC7754']: LEG, ['trk:v1:' + LEG]: track(nowS) });
  const env = { FIDS_LIVE_FLIGHTS: store };
  // the planes map's hosts are not the boards'
  assert.equal(await ask(m, 'AC7754', null, env, undefined, 'https://adsb.orionconnected.com'), null);
  assert.equal(await ask(m, 'AC7754', null, env, undefined, 'https://acadiecentre.orionconnected.com'), null);
  // any other path is not this route's
  assert.equal(await m.phoneFollow(new Request(BOARD_HOST + '/follow'), env, {}), null);
  assert.equal(await m.phoneFollow(new Request(BOARD_HOST + '/follow/AC7754/x'), env, {}), null);
  // questions it does not answer
  for (const [f, q] of [['XX', null], ['AC77545', null], ['AC7754', '?ap=YQ&dir=arr'], ['AC7754', '?ap=YQM&dir=up'],
    ['AC7754', '?ap=YQM'], ['AC7754', '?ap=YQM&dir=arr&far=Y1'], ['AC7754', '?ap=YQM&dir=arr&ts=soon'],
    // a time in seconds, not ms; a time 40 hours away
    ['AC7754', '?ap=YQM&dir=arr&ts=' + Math.floor(Date.now() / 1000)], ['AC7754', '?ap=YQM&dir=arr&ts=' + (Date.now() + 40 * 3600000)],
    ['AC7754', '?ap=YQM&dir=arr&ts=' + (Date.now() - 40 * 3600000)]]) {
    assert.equal((await ask(m, f, q, env)).status, 400, f + (q || ''));
  }
  assert.equal((await ask(m, 'AC7754', null, env, { method: 'POST' })).status, 405);
  const head = await ask(m, 'AC7754', null, env, { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
  // a lower-case number is the same flight
  m._phoneFollowReset();
  assert.equal((await (await ask(m, 'ac7754', null, env)).json()).f, 'AC7754');
  // read at most once every 10 s per isolate
  m._phoneFollowReset();
  const n0 = store.reads.length;
  await ask(m, 'AC7754', null, env);
  const n1 = store.reads.length;
  await ask(m, 'AC7754', null, env);
  assert.ok(n1 > n0);
  assert.equal(store.reads.length, n1, 'the second answer came from the memo');
  // the store is read once per flight number, whatever the far end or the time asked
  for (const q of ['?ap=YQM&dir=arr', '?ap=YQM&dir=arr&far=YYZ', '?ap=YQM&dir=arr&far=YUL&ts=' + (TS_NEAR + 7 * MIN)]) {
    assert.equal((await ask(m, 'AC7754', q, env)).status, 200, q);
  }
  assert.equal(store.reads.length, n1, 'one read of the store for the flight');
  // and each answer is still the question's own: from YYZ there is no such leg
  m._phoneFollowReset();
  assert.equal((await (await ask(m, 'AC7754', '?ap=YQM&dir=arr&far=YYZ', env)).json()).pos, null);
  // nothing bound: none; the store down: a 503 that is never cached
  m._phoneFollowReset();
  assert.equal((await (await ask(m, 'AC7754', null, {})).json()).st, 'none');
  m._phoneFollowReset();
  const down = await ask(m, 'AC7754', null, { FIDS_LIVE_FLIGHTS: kv({}, { fail: true }) });
  assert.equal(down.status, 503);
  assert.equal(down.headers.get('Cache-Control'), 'no-store');
  assert.equal((await down.json()).st, 'err');
});

test('the module only reads: no request, no write, no provider, and it is wired after the landings route', () => {
  const code = MODULE.replace(/\/\/[^\n]*/g, '');
  assert.doesNotMatch(code, /\bfetch\s*\(/, 'no request of any kind');
  // nothing written but its own answer, in the edge cache
  assert.match(code, /edge\.put\(edgeKey, res\.clone\(\)\)/);
  assert.doesNotMatch(code.replace('edge.put(edgeKey, res.clone())', ''), /\.(put|delete|list)\s*\(/, 'nothing written');
  assert.doesNotMatch(code, /\/adsb|\/fr24\b|\/fltrack|aerodatabox|rapidapi|api\.flightradar|FR24_TOKEN|RAPIDAPI/i);
  assert.match(code, /^import \{ RX_HOSTS, RX_TRAFFIC, RX_NOW_KEY, rxFollowPlanes \} from '\.\/home-planes\.js';$/m);
  assert.match(code, /^import \{ acMemKeysFor, adsbRowMatches, liveKm \} from '\.\/fids-proxy\.js';$/m);
  assert.match(WORKER, /^import \{ phoneFollow \} from "\.\/workers\/phone-follow\.js";$/m);
  const tl = WORKER.indexOf('if (tl) return tl;'), fw = WORKER.indexOf('const fw = await phoneFollow(request, env, ctx);');
  assert.ok(tl > 0 && fw > tl, 'after the landings route');
  // the receiver's helper hands out no address, registration, owner or type
  const PLANES = rd('workers/home-planes.js');
  const at = PLANES.indexOf('export async function rxFollowPlanes(obj, ref) {');
  const body = PLANES.slice(at, PLANES.indexOf('\n}\n', at));
  assert.match(body, /const f = rxTrafficSort\(p, pushAge, ref\);/);
  assert.match(body, /const cs = rxAirlineCs\(p\);\n\s+if \(!cs\) continue;/);
  assert.doesNotMatch(body, /\bhex\b\s*[:,]|\breg\b\s*:|owner\s*:|squawk|info\.type/);
});

// ── 4. EVERY NEW WORD IN ALL NINE LANGUAGES ──────────────────────────────
const NEW_KEYS = ['appTrkInAir', 'appTrkLeftM', 'appTrkLeftHM', 'appTrkAtGate', 'appTrkAtGateN', 'appTrkBags', 'appTrkTaxiGate', 'appTrkTaxi',
  'appTrkPosAgo', 'appTrkPosNow', 'appTrkParkedGate', 'appTrkNoPos', 'appTrkRoute', 'appTrkCredPos'];
test('every word of the tracker is in the store, in all nine languages', () => {
  assert.deepEqual(BS.LANGS, ['en', 'fr', 'es', 'de', 'it', 'pt', 'ja', 'zh', 'ar']);
  const ph = (s) => (String(s).match(/\{[A-Z]+\}/g) || []).sort().join(',');
  for (const k of NEW_KEYS) {
    const en = BS.bs(k, 'en');
    assert.ok(en, k);
    for (const L of BS.LANGS) {
      const v = BS.bs(k, L);
      assert.ok(v && v.trim(), k + ' ' + L);
      assert.equal(ph(v), ph(en), k + ' ' + L + ': the same places to fill');
      if (L !== 'en' && k !== 'appTrkCredPos') assert.notEqual(v, en, k + ' ' + L + ' is the English');
    }
    assert.match(BS.bs(k, 'ar'), /[؀-ۿ]/, k + ' ar');
    assert.match(BS.bs(k, 'ja'), /[぀-ヿ一-鿿]/, k + ' ja');
    assert.match(BS.bs(k, 'zh'), /[一-鿿]/, k + ' zh');
  }
  // every word the tracker asks the store for is there, in all nine
  const keys = new Set();
  for (const m of TRACKER.matchAll(/BoardStrings\.bs\('([A-Za-z0-9]+)'/g)) keys.add(m[1]);
  for (const m of TRACKER.matchAll(/trkFill\('([A-Za-z0-9]+)'/g)) keys.add(m[1]);
  for (const k of ['stDeparted', 'stLanded', 'credOsmLine', 'map', 'appTrkInAir', 'appTrkLeftM', 'appTrkLeftHM', 'appTrkNoPos']) assert.ok(keys.has(k), k);
  for (const k of keys) for (const L of BS.LANGS) assert.ok(BS.bs(k, L), k + ' ' + L);
  // the gate and belt boxes are the app's own words (T: gate, belt)
  assert.match(fnOf('trkStepsHtml'), /trkSlot\(T\('gate'\),s\.gate\)/);
  assert.match(fnOf('trkStepsHtml'), /trkSlot\(T\('belt'\),s\.belt\)/);
  // the box grows with a long gate (C241A): its number never stands out of it
  assert.match(APP, /\.trk-steps \.slot \.v\{[^}]*contain:none;\}/);
  // the same words as the boards and the maps
  const coreAtGate = new Function('return ' + /atGateLbl:\s*(\{[^}]*\})/.exec(CORE)[1])();
  for (const L of BS.LANGS) {
    assert.equal(BS.bs('appTrkAtGate', L), coreAtGate[L], 'At the gate ' + L + ' is the boards\' atGateLbl');
    assert.equal(BS.bs('appTrkCredPos', L), BS.bs('credFr24Line', L), 'the maps\' credit ' + L);
  }
});

test('a value in a sentence stays left to right in Arabic; the step words read in the phone\'s one language', () => {
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  for (const L of ['ar', 'de', 'pt', 'fr']) {
    const trkFill = new Function('esc', 'BoardStrings', 'langRes', fnOf('trkFill') + '\nreturn trkFill;')(esc, BS, () => L);
    const s = trkFill('appTrkTaxiGate', { G: 'A13' });
    assert.ok(s.includes('<bdi>A13</bdi>'), L + ': ' + s);
    assert.equal(s.replace(/<\/?bdi>/g, ''), BS.fill(BS.bs('appTrkTaxiGate', L), { G: 'A13' }));
    assert.ok(trkFill('appTrkLeftHM', { H: '1', M: '19' }).includes('<bdi>19</bdi>'));
    // a value is escaped
    assert.ok(trkFill('appTrkAtGateN', { G: '<b>' }).includes('<bdi>&lt;b&gt;</bdi>'));
  }
  // the steps sit right to left in Arabic, the rail on the start side
  assert.match(APP, /\.trk-steps li::before,\.trk-steps li::after\{content:'';position:absolute;inset-inline-start:30\.5px;/);
  assert.match(APP, /\.trk-steps li\{[^}]*padding-inline-start:12px;padding-inline-end:14px;\}/);
});
