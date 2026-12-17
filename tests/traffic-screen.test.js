'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// THE AIR TRAFFIC SCREEN (traffic.html, js/traffic.js): the pure parts.
//
// The screen draws the planes the airport receiver hears around the airport
// (the route is tested in tests/traffic-route.test.js). Here: the type and the
// size of its picture, the carry along the track (at most 25 s, then faded),
// the landing (carried down the runway course and faded before the runway),
// THE FULL LANDING (a plane whose last receiver position is on an established
// final, FR24 watching its leg or not, drawn on the gate maps' taxi model: a
// matched arrival with a gate to its stand, held there and faded; any other
// rolled out and faded on the runway, never on the apron), the state words,
// the camera, the pace, which flight of the board a plane is, and what the
// screen calls it (never a bare code, never a registration).
//
// traffic.js runs here on the real board (fids-core.js and its tables) in a
// sandbox with no page, the way tests/airline-logos-own-host.test.js runs it.
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const JS = path.join(path.resolve(__dirname, '..'), 'fids-current', 'js');
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

function board() {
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
  const ctx = {
    console: { log() {}, warn() {}, error() {}, info() {}, debug() {} }, localStorage: ls, sessionStorage: ls, document: nothing('document'),
    navigator: { userAgent: 'node', language: 'en' }, fetch: () => new Promise(() => {}), performance: { now: () => Date.now() },
    location: { search: '?ap=YQM', hostname: 'localhost', href: 'http://localhost/traffic.html?ap=YQM', pathname: '/traffic.html', origin: 'http://localhost' },
    setTimeout: () => 0, setInterval: () => 0, clearTimeout() {}, clearInterval() {}, requestAnimationFrame: () => 0, cancelAnimationFrame() {},
    URL, URLSearchParams, Intl, CustomEvent: function () {}, Event: function () {}, Image: function () { return nothing('img'); },
    MutationObserver: function () { return { observe() {}, disconnect() {} }; }, ResizeObserver: function () { return { observe() {}, disconnect() {} }; },
    IntersectionObserver: function () { return { observe() {}, disconnect() {} }; }, matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }),
    getComputedStyle: () => nothing('style'), addEventListener() {}, removeEventListener() {}, dispatchEvent() {},
    atob: (s) => Buffer.from(s, 'base64').toString('binary'), btoa: (s) => Buffer.from(s, 'binary').toString('base64')
  };
  ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const f of ['host-airport.js', 'board-strings.js', 'feed-router.js', 'fids-core.js', 'airport-coords.js', 'airport-runways.js', 'traffic.js']) {
    vm.runInContext(fs.readFileSync(path.join(JS, f), 'utf8'), ctx, { filename: f });
  }
  vm.runInContext('var __the = function (n) { return eval(n); };', ctx);
  return ctx;
}
const B = board();
const the = (n) => B.__the(n);
const T = B.FidsTraffic;
// what the sandbox answers, as plain values of this realm
const plain = (v) => JSON.parse(JSON.stringify(v));

// ── geometry for the cases ─────────────────────────────────────────────────
const RAD = Math.PI / 180;
function km(a, b) {
  const dLa = (b[0] - a[0]) * RAD, dLo = (b[1] - a[1]) * RAD;
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(a[0] * RAD) * Math.cos(b[0] * RAD) * Math.sin(dLo / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}
const dest = (a, brg, dkm) => the('_gcDestPt')(a, brg, dkm / 1.852);
const ENDS = T.runwayEnds(the('AIRPORT_RUNWAYS').YQM);
const REF = the('_TRAFFIC_AIRPORTS').YQM.ref;
const RWY24 = ENDS.find((e) => Math.abs(e.course - 222.4) < 3);
// a plane on the final of runway 24, dkm out
const onFinal24 = (dkm, o) => {
  const p = dest(RWY24.thr, RWY24.course + 180, dkm);
  return Object.assign({ lat: p[0], lon: p[1], trk: RWY24.course, gs: 130, alt: 300 + dkm * 172, vs: -700, ph: 'arr' }, o || {});
};
const VIEW = { w: 1200, h: 900, ref: REF, idle: [46.1122745, -64.6826935] };

// ── the type and its picture ───────────────────────────────────────────────

test('the type: the register forms are read to a type code the map has a size for, else none', () => {
  const cases = {
    'DHC-8 402': 'DH4', 'DHC-8-402 NG': 'DH4', 'A321 271NXSL': '32Q', 'A320 214': '320', 'A319 114': '319', 'A321 211': '321',
    'ERJ 170-200 SU': 'E75', 'ERJ 190-100 IGW': 'E90', 'CL-600-2D24': 'CR9', 'CL-600-2B19': 'CR2', '737 8H4': '738', '737-8 MAX': '7M8',
    '737 MAX 8': '7M8', 'A220-300': '223', 'BD-500-1A11': '223', '787 9': '789', '777 333ER': '77W', 'A330 343': '333',
    // the codes the boards read already go to aircraftCodeToIata
    B738: '738', B38M: '7M8', DH8D: 'DH4', A20N: '32N', BCS3: '223', CRJ9: 'CR9', E175: 'E75'
  };
  const dims = the('_MAP_PLANE_DIMS');
  for (const [ty, code] of Object.entries(cases)) {
    assert.equal(T.trafficTypeCode(ty), code, ty);
    assert.ok(own(dims, code), code + ' has a size on the map');
  }
  for (const ty of ['', null, undefined, 'Cessna 172S', 'PA-28-181', 'zzz']) assert.equal(T.trafficTypeCode(ty), null, String(ty));
});

test('a plane with no type is drawn by its emitter category: a light plane small, a heavy large', () => {
  assert.deepEqual(plain(T.catFallback('A1')), { art: 'prop', dims: [8.5, 11] });
  assert.deepEqual(plain(T.catFallback('a2')), { art: 'prop', dims: [17.6, 17.7] });
  assert.equal(T.catFallback('A3').art, 'jet');
  assert.ok(T.catFallback('A5').dims[0] > T.catFallback('A3').dims[0]);
  assert.deepEqual(plain(T.catFallback(undefined)), plain(T.catFallback('A0')));
  const a = T.catFallback('A1'); a.dims[0] = 99;
  assert.equal(T.catFallback('A1').dims[0], 8.5, 'a copy, never the table');
});

test('the picture: the type art and size for an airline plane, a generic one for any other', () => {
  const dh4 = T.planeSpec({ cs: 'PVL923', ty: 'DHC-8 402', cat: 'A2' }, null);
  assert.equal(dh4.code, 'DH4');
  assert.equal(dh4.known, true);
  assert.ok(String(dh4.art.src).includes('/logos/map-plane-'), dh4.art.src);
  const k = T.trafficScale(dh4);
  assert.ok(k.ky > 0.9 && k.ky < 1.2, 'a Dash 8 at its true length: ' + k.ky);
  assert.ok(k.kx >= 0.8 * k.ky - 1e-9 && k.kx <= 1.2 * k.ky + 1e-9);
  const light = T.planeSpec({ cat: 'A1' }, null);
  assert.equal(light.code, '');
  assert.equal(light.known, false);
  assert.ok(String(light.art.src).includes('map-plane-prop'), light.art.src);
  assert.ok(T.trafficScale(light).ky < k.ky, 'a light plane is drawn smaller than a Dash 8');
  assert.deepEqual(plain(T.trafficScale({})), { kx: 1, ky: 1 });
  assert.equal(T.MPP_T, 0.8795);
});

// ── where a plane is now ───────────────────────────────────────────────────

test('the carry: along the track at the speed heard, for at most 25 s', () => {
  const fix = { lat: 46.1, lon: -64.7, trk: 90, gs: 360, t: 1000 };
  const p10 = T.drPos(fix, 1010);
  assert.ok(Math.abs(km([fix.lat, fix.lon], [p10.lat, p10.lon]) - 1.852) < 0.01, '360 kt for 10 s is 1 nm');
  assert.ok(p10.lon > fix.lon && Math.abs(p10.lat - fix.lat) < 0.001, 'east');
  assert.equal(p10.hdg, 90);
  const p100 = T.drPos(fix, 1100);
  assert.ok(Math.abs(km([fix.lat, fix.lon], [p100.lat, p100.lon]) - 2.5 * 1.852) < 0.01, 'never past 25 s');
  const p30 = T.drPos(fix, 1100, 30);
  assert.ok(Math.abs(km([fix.lat, fix.lon], [p30.lat, p30.lon]) - 3 * 1.852) < 0.01, 'a landing plane: 30 s');
  const back = T.drPos(fix, 900);
  assert.equal(back.lat, fix.lat, 'never carried backward');
});

test('the carry turns as the last two positions turned, at most 3 degrees a second, for at most 10 s', () => {
  assert.equal(T.turnRate({ trk: 90, trkPrev: 60, t: 10, tPrev: 0 }), 3);
  assert.equal(T.turnRate({ trk: 90, trkPrev: 0, t: 10, tPrev: 0 }), 3, 'capped');
  assert.equal(T.turnRate({ trk: 350, trkPrev: 10, t: 10, tPrev: 0 }), -2, 'the short way round');
  assert.equal(T.turnRate({ trk: 90, trkPrev: 60, t: 100, tPrev: 0 }), 0, 'two positions over a minute apart: no turn');
  assert.equal(T.turnRate({ trk: 90, t: 10 }), 0);
  const fix = { lat: 46.1, lon: -64.7, trk: 90, gs: 240, t: 10, trkPrev: 60, tPrev: 0 };
  assert.equal(T.drPos(fix, 20).hdg, 120);
  assert.equal(T.drPos(fix, 30).hdg, 120, 'the turn stops after 10 s');
});

// ── the runways and the landing ────────────────────────────────────────────

test('the runway ends of Moncton: both ends of 06/24 and 11/29, each flown toward the far end', () => {
  assert.equal(ENDS.length, 4);
  const courses = ENDS.map((e) => e.course).sort((a, b) => a - b);
  // true courses: 06/24 and 11/29 less the magnetic variation of about 18 degrees west
  [42.4, 87.5, 222.4, 267.5].forEach((c, i) => assert.ok(Math.abs(courses[i] - c) < 1, courses[i] + ' near ' + c));
  for (const e of ENDS) assert.ok(km(e.thr, REF) < 3, 'each threshold is at the airport');
  assert.deepEqual(plain(T.runwayEnds([[1, 2, 3], null, ['a', 1, 2, 3]])), []);
});

test('landing: an arrival on a final, on its course, not climbing; nothing else', () => {
  assert.equal(T.isLanding(onFinal24(5), ENDS).key, RWY24.key);
  assert.equal(T.isLanding(onFinal24(5, { ph: 'dep' }), ENDS), null, 'a departure');
  assert.equal(T.isLanding(onFinal24(5, { vs: 600 }), ENDS), null, 'climbing');
  assert.equal(T.isLanding(onFinal24(5, { trk: RWY24.course + 25 }), ENDS), null, 'off the course');
  assert.equal(T.isLanding(onFinal24(5, { alt: 3500 }), ENDS), null, 'too high');
  const wide = dest(dest(RWY24.thr, RWY24.course + 180, 5), RWY24.course + 90, 2);
  assert.equal(T.isLanding(Object.assign(onFinal24(5), { lat: wide[0], lon: wide[1] }), ENDS), null, 'two km off the centreline');
});

test('a landing plane goes on down the course and is gone before it is within 400 m of the threshold: never on the ground', () => {
  for (const [dkm, gs] of [[2.5, 140], [1.0, 120], [0.3, 130], [6, 160], [4, 0]]) {
    const p = onFinal24(dkm, { gs });
    const fix = { lat: p.lat, lon: p.lon, trk: p.trk, gs: p.gs, t: 5000 };
    let last = null;
    for (let s = 0; s <= 40; s += 0.25) {
      const lp = T.landingPath(fix, RWY24, 5000 + s);
      assert.equal(lp.hdg, RWY24.course);
      if (lp.op > 0) {
        const dThr = km([lp.lat, lp.lon], RWY24.thr) * 1000;
        assert.ok(dThr >= 399 || dkm * 1000 < 400, dkm + ' km out, ' + s + ' s: drawn ' + Math.round(dThr) + ' m from the threshold');
      }
      if (s > 28.5 + 1.5) assert.equal(lp.op, 0, 'faded by 30 s after its last position');
      last = lp;
    }
    assert.equal(last.done, true, dkm + ' km: gone');
    assert.ok(last.fadeStart <= 5000 + 28.5);
  }
  const inside = T.landingPath({ lat: RWY24.thr[0], lon: RWY24.thr[1], trk: RWY24.course, gs: 130, t: 0 }, RWY24, 0);
  assert.equal(inside.op, 0, 'heard over the threshold: not drawn at all');
});

// ── the state words ────────────────────────────────────────────────────────

test('the state word changes only when it is the answer twice in a row', () => {
  const h = {};
  const ctx = (s) => ({ ref: REF, ends: ENDS, nowS: s });
  assert.equal(T.stateWord(onFinal24(15, { alt: 4500 }), h, ctx(0)), 'arriving');
  assert.equal(T.stateWord(onFinal24(5), h, ctx(5)), 'arriving', 'once is not enough');
  assert.equal(T.stateWord(onFinal24(4.5), h, ctx(10)), 'landing');
  assert.equal(h.end.key, RWY24.key, 'the runway end it lands on');
  assert.equal(T.stateWord(onFinal24(4, { trk: RWY24.course + 30 }), h, ctx(15)), 'landing', 'one odd answer is held');
  assert.equal(T.stateWord(onFinal24(3.5), h, ctx(20)), 'landing');
});

test('a plane that climbs away from a landing reads Nearby for five minutes', () => {
  const h = {};
  const ctx = (s) => ({ ref: REF, ends: ENDS, nowS: s });
  T.stateWord(onFinal24(5), h, ctx(0));
  assert.equal(h.last, 'landing');
  T.stateWord(onFinal24(1, { vs: 1500, alt: 900 }), h, ctx(5));
  assert.equal(T.stateWord(onFinal24(1, { vs: 1500, alt: 1200, ph: 'arr' }), h, ctx(10)), 'nearby');
  assert.equal(T.stateWord(onFinal24(8, { ph: 'arr' }), h, ctx(200)), 'nearby', 'still inside five minutes');
  assert.equal(h.end, null);
});

test('a plane dropped on a final and back within ten minutes is the same flight: Nearby while it climbs away, never Taking off', () => {
  const ctx = (s) => ({ ref: REF, ends: ENDS, nowS: s });
  const h = {};
  T.stateWord(onFinal24(5), h, ctx(0));
  assert.equal(h.last, 'landing');
  const fin = onFinal24(3);
  const memo = T.histMemo({ hist: h, state: 'landing', fix: { lat: fin.lat, lon: fin.lon, alt: fin.alt } }, 10, REF);
  assert.ok(memo && memo.wasLanding && memo.sawArr);
  // the go-around is heard again 100 s later, climbing straight out over the
  // field as the route calls a departure
  const up = { lat: RWY24.thr[0] - 0.012, lon: RWY24.thr[1] - 0.016, trk: RWY24.course, alt: 2200, vs: 1500, ph: 'dep' };
  assert.equal(T.stateWord(up, T.histFromMemo(memo, 110), ctx(110)), 'nearby');
  assert.equal(T.stateWord(up, {}, ctx(110)), 'takingoff', 'with nothing kept it would read as a take-off');
  // back descending instead: its own word, not held to Nearby
  assert.equal(T.stateWord(onFinal24(4), T.histFromMemo(memo, 60), ctx(60)), 'landing');
  // ten minutes on, the memo is not used
  assert.deepEqual(plain(T.histFromMemo(memo, 10 + 601)), {});
  // an arriving plane dropped low near the field counts as a final too
  const low = T.histMemo({ hist: { sawArr: true }, state: 'arriving', fix: { lat: fin.lat, lon: fin.lon, alt: 1500 } }, 0, REF);
  assert.equal(low.wasLanding, true);
  // a plane that only passed by leaves nothing
  assert.equal(T.histMemo({ hist: {}, state: 'nearby', fix: { lat: REF[0], lon: REF[1], alt: 5000 } }, 0, REF), null);
  assert.equal(T.histMemo(null, 0, REF), null);
});

test('a low plane that is not landing is carried no closer than 400 m to the runway end it flies toward', () => {
  const p = onFinal24(2);
  const fix = { lat: p.lat, lon: p.lon, trk: RWY24.course, gs: 130, alt: 1200, vs: -600, t: 0 };
  const s = T.lowCarryS(fix, ENDS);
  assert.ok(Math.abs(s - 1600 / (130 * 1852 / 3600)) < 1.5, 'about 1.6 km at 130 kt: ' + s);
  const at = T.drPos(fix, 60, s);
  assert.ok(km([at.lat, at.lon], RWY24.thr) * 1000 >= 395, 'held 400 m out');
  assert.equal(T.lowCarryS(Object.assign({}, fix, { alt: 2500 }), ENDS), null, 'higher up: the usual carry');
  assert.equal(T.lowCarryS(Object.assign({}, fix, { vs: 900 }), ENDS), null, 'climbing away');
  const far = dest(RWY24.thr, RWY24.course + 180, 8);
  assert.equal(T.lowCarryS(Object.assign({}, fix, { lat: far[0], lon: far[1] }), ENDS), null, 'far from every end');
  const inside = T.lowCarryS(Object.assign({}, fix, { lat: RWY24.thr[0], lon: RWY24.thr[1] }), ENDS);
  assert.equal(inside, 0, 'over the end itself: not carried at all');
  const mid = dest(RWY24.thr, RWY24.course, 0.8);
  assert.equal(T.lowCarryS(Object.assign({}, fix, { lat: mid[0], lon: mid[1] }), ENDS), 0, 'over the runway: not carried along it');
  const short = dest(RWY24.thr, RWY24.course + 180, 0.3);
  assert.equal(T.lowCarryS(Object.assign({}, fix, { lat: short[0], lon: short[1] }), ENDS), 0, '300 m before the end');
});

test('taking off: a departure near the airport, low and climbing, that never arrived; else departing', () => {
  const ctx = { ref: REF, ends: ENDS, nowS: 0 };
  const up = (o) => Object.assign({ lat: REF[0] + 0.02, lon: REF[1] + 0.02, trk: 42, alt: 1500, vs: 1800, ph: 'dep' }, o);
  assert.equal(T.stateWord(up({}), {}, ctx), 'takingoff');
  assert.equal(T.stateWord(up({ alt: 6000 }), {}, ctx), 'departing');
  assert.equal(T.stateWord(up({ vs: 100 }), {}, ctx), 'departing');
  const far = dest(REF, 42, 20);
  assert.equal(T.stateWord(up({ lat: far[0], lon: far[1] }), {}, ctx), 'departing');
  assert.equal(T.stateWord(up({}), { sawArr: true }, ctx), 'departing', 'a missed approach is no take-off');
  assert.equal(T.stateWord({ lat: REF[0], lon: REF[1], ph: 'loc', alt: 2000 }, {}, ctx), 'nearby');
  assert.equal(T.stateWord({ lat: REF[0], lon: REF[1], ph: 'keep', alt: 2000 }, {}, ctx), 'nearby');
});

test('the list: Landing, Taking off, Arriving, Departing, Nearby, then the nearest; six at most', () => {
  const items = [
    { state: 'nearby', d: 1 }, { state: 'arriving', d: 30 }, { state: 'arriving', d: 10 }, { state: 'departing', d: 5 },
    { state: 'landing', d: 6 }, { state: 'takingoff', d: 2 }, { state: 'nearby', d: 0.5 }, { state: 'departing', d: 50 }
  ];
  const out = T.listOrder(items);
  assert.equal(out.length, 6);
  assert.deepEqual(out.map((i) => i.state + i.d), ['landing6', 'takingoff2', 'arriving10', 'arriving30', 'departing5', 'departing50']);
  assert.equal(items[0].state, 'nearby', 'the input is left alone');
});

// ── the camera ─────────────────────────────────────────────────────────────

test('the camera: the airport photo with nothing near; the airport with every plane in the middle 80%', () => {
  let st = T.pickShot([], 0, null, VIEW);
  assert.equal(st.kind, 'idle');
  assert.equal(st.zoom, 15);
  assert.deepEqual(st.center, VIEW.idle);
  assert.equal(st.moved, true);
  const east20 = dest(REF, 90, 20);
  st = T.pickShot([{ lat: east20[0], lon: east20[1], state: 'arriving', d: 20 }], 1000, st, VIEW);
  assert.equal(st.kind, 'area');
  assert.equal(st.zoom, 11, 'zoom 11 holds a plane 20 km out in 1200 px');
  assert.deepEqual(st.center, REF);
  assert.equal(st.moved, true, 'a zoom out moves at once');
  const east5 = dest(REF, 90, 5);
  const p5 = [{ lat: east5[0], lon: east5[1], state: 'arriving', d: 5 }];
  st = T.pickShot(p5, 2000, st, VIEW);
  assert.equal(st.zoom, 11, 'a zoom in waits');
  st = T.pickShot(p5, 21000, st, VIEW);
  assert.equal(st.zoom, 11, 'still waiting: the answer is 19 s old');
  st = T.pickShot(p5, 22100, st, VIEW);
  assert.equal(st.zoom, 13);
  assert.equal(st.moved, true);
  const east60 = dest(REF, 90, 60);
  st = T.pickShot([{ lat: east60[0], lon: east60[1], state: 'arriving', d: 60 }], 23000, st, VIEW);
  assert.ok(st.zoom <= 10 && st.moved, 'a plane about to leave the picture moves it at once');
});

test('the camera: the final of the runway a plane is landing on, after 4 s, under the photo zoom; the airport photo again as the plane fades', () => {
  const pl = (dkm) => { const p = onFinal24(dkm); return [{ lat: p.lat, lon: p.lon, state: 'landing', end: RWY24, d: km(REF, [p.lat, p.lon]) }]; };
  let st = T.pickShot(pl(5), 0, null, VIEW);
  assert.equal(st.kind, 'area', 'not at once');
  st = T.pickShot(pl(4.8), 2000, st, VIEW);
  assert.equal(st.kind, 'area');
  st = T.pickShot(pl(4.5), 4000, st, VIEW);
  assert.equal(st.kind, 'final');
  assert.equal(st.zoom, 13, 'the street map only: the photo starts at zoom 14');
  assert.ok(st.zoom < the('_GATE_PHOTO_MINZ'), 'under the zoom of the airport photo');
  assert.ok(Math.abs(km(st.center, RWY24.thr) - 3) < 0.01, '3 km out on the centreline');
  // a plane 9 km out on the final is in the frame too
  const far = pl(8.5);
  assert.ok(T.pickShot(far, 4500, st, VIEW).kind === 'final', 'the whole final in the frame');
  // the plane fades: the airport photo at once, not after a hold
  st = T.pickShot([], 5000, st, VIEW);
  assert.equal(st.kind, 'idle', 'the airport photo as soon as the landing plane is gone');
  assert.equal(st.zoom, 15);
  assert.equal(st.moved, true);
  // the frame is held a moment while a landing plane is still drawn, and left at once after
  st = T.pickShot(pl(5), 10000, null, VIEW);
  st = T.pickShot(pl(4.5), 14000, st, VIEW);
  assert.equal(st.kind, 'final');
  const dep = dest(REF, 200, 4);
  const withDep = (dkm) => pl(dkm).concat([{ lat: dep[0], lon: dep[1], state: 'departing', d: 4 }]);
  const notLanding = (dkm) => pl(dkm).map((p) => Object.assign({}, p, { state: 'arriving' })).concat(withDep(dkm).slice(1));
  st = T.pickShot(notLanding(4), 15000, st, VIEW);
  assert.notEqual(st.kind, 'final', 'no landing plane drawn: out of the final at once');
  assert.equal(st.moved, true);
  // a second landing plane on the other runway breaks the final: held while they are drawn, up to 12 s
  const other = ENDS.find((e) => Math.abs(e.course - 267.5) < 3);
  const q = dest(other.thr, other.course + 180, 3);
  const both = (dkm) => pl(dkm).concat([{ lat: q[0], lon: q[1], state: 'landing', end: other, d: km(REF, q) }]);
  st = T.pickShot(pl(5), 20000, null, VIEW);
  st = T.pickShot(pl(4.5), 24000, st, VIEW);
  assert.equal(st.kind, 'final');
  st = T.pickShot(both(4), 25000, st, VIEW);
  assert.equal(st.kind, 'final', 'held');
  st = T.pickShot(both(3.5), 35900, st, VIEW);
  assert.equal(st.kind, 'final', 'held up to 12 s');
  st = T.pickShot(both(3), 36100, st, VIEW);
  assert.equal(st.kind, 'area', 'then the airport, at once');
  // two planes landing on two runways: no final
  const q4 = dest(other.thr, other.course + 180, 4);
  const two = pl(5).concat([{ lat: q4[0], lon: q4[1], state: 'landing', end: other, d: km(REF, q4) }]);
  st = T.pickShot(two, 0, null, VIEW);
  st = T.pickShot(two, 5000, st, VIEW);
  assert.notEqual(st.kind, 'final');
});

test('the camera mode: cam= in the address, else the one kept on this screen, else Follow; stopped by hand is never a mode', () => {
  assert.equal(T.camModeFrom('', null), 'follow');
  assert.equal(T.camModeFrom('?ap=YQM', 'wide'), 'wide', 'kept on this screen');
  assert.equal(T.camModeFrom('?ap=YQM&cam=follow', 'wide'), 'follow', 'the address first');
  assert.equal(T.camModeFrom('?cam=WIDE', ''), 'wide');
  assert.equal(T.camModeFrom('?cam=free', 'free'), 'follow');
  assert.equal(T.camModeFrom('?xcam=wide', 'nonsense'), 'follow');
});

test('Wide view: every plane in sight, never closer than 12, no final and no ground shot; the airport at 12 with an empty sky', () => {
  const W = Object.assign({}, VIEW, { mode: 'wide' });
  let st = T.pickShot([], 0, null, W);
  assert.equal(st.kind, 'area');
  assert.equal(st.zoom, T.WIDE_ZMAX);
  assert.equal(T.WIDE_ZMAX, 12);
  assert.deepEqual(st.center, REF);
  // a plane on the final, for a long time: no final shot
  const pl = (dkm) => { const p = onFinal24(dkm); return [{ lat: p.lat, lon: p.lon, state: 'landing', end: RWY24, d: km(REF, [p.lat, p.lon]) }]; };
  st = T.pickShot(pl(5), 1000, st, W);
  st = T.pickShot(pl(4), 30000, st, W);
  assert.equal(st.kind, 'area');
  assert.equal(st.zoom, 12, 'a plane near the airport: still 12, never 13');
  // a plane on the ground: no ground shot
  const g = onFinal24(0.5);
  st = T.pickShot([{ lat: g.lat, lon: g.lon, state: 'landed', d: 1, gnd: { left: 100, hdg: 220, at: 1 } }], 60000, st, W);
  assert.equal(st.kind, 'area');
  assert.equal(st.follow, null);
  // a plane 40 km out: zoomed out to hold it, at once
  const east40 = dest(REF, 90, 40);
  st = T.pickShot([{ lat: east40[0], lon: east40[1], state: 'arriving', d: 40 }], 61000, st, W);
  assert.ok(st.zoom <= 10 && st.moved);
  // the same planes in Follow do close in
  let f = T.pickShot(pl(5), 0, null, VIEW);
  f = T.pickShot(pl(4.5), 4000, f, VIEW);
  assert.equal(f.kind, 'final');
});

test('a plane tapped in the list is followed: at 12 in the air, 13 on its final, on the ground before any other plane; gone, the camera picks again', () => {
  const east20 = dest(REF, 90, 20), west8 = dest(REF, 270, 8);
  const a = { lat: east20[0], lon: east20[1], state: 'arriving', d: 20, hdg: 270 };
  const b = { lat: west8[0], lon: west8[1], state: 'departing', d: 8, hdg: 270 };
  let st = T.pickShot([a, b], 0, null, VIEW);
  assert.equal(st.kind, 'area');
  st = T.pickShot([a, Object.assign({}, b, { pin: true })], 1000, st, VIEW);
  assert.equal(st.kind, 'pin');
  assert.equal(st.zoom, T.PIN_Z);
  assert.equal(st.moved, true, 'at once');
  assert.deepEqual(plain(st.follow.ll), [b.lat, b.lon]);
  assert.equal(st.follow.hdg, 270);
  // it moves on: the same shot (the follower keeps it in the picture), no new flight
  const west9 = dest(REF, 270, 9);
  st = T.pickShot([a, Object.assign({}, b, { lat: west9[0], lon: west9[1], d: 9, pin: true })], 2000, st, VIEW);
  assert.equal(st.kind, 'pin');
  assert.equal(st.moved, false);
  assert.deepEqual(plain(st.follow.ll), [west9[0], west9[1]]);
  // on its final: 13 at once
  const f = onFinal24(5);
  const fin = { lat: f.lat, lon: f.lon, state: 'landing', end: RWY24, d: km(REF, [f.lat, f.lon]), hdg: RWY24.course, pin: true };
  st = T.pickShot([a, fin], 3000, st, VIEW);
  assert.equal(st.kind, 'pin');
  assert.equal(st.zoom, 13);
  assert.equal(st.moved, true);
  // two planes on the ground: the one followed, not the first handed off
  const g1 = onFinal24(0.2), g2 = onFinal24(-1);
  const early = { lat: g1.lat, lon: g1.lon, state: 'landed', d: 1, gnd: { left: 900, hdg: 200, at: 1 } };
  const late = { lat: g2.lat, lon: g2.lon, state: 'landing', d: 1, gnd: { left: 150, hdg: 222, at: 5 }, pin: true };
  st = T.pickShot([early, late], 4000, st, VIEW);
  assert.equal(st.kind, 'ground');
  assert.deepEqual(plain(st.follow.ll), [late.lat, late.lon]);
  assert.equal(st.zoom, 17, 'its own ladder: 150 m to its stand');
  // gone: the camera picks again (the earliest on the ground)
  st = T.pickShot([early], 5000, st, VIEW);
  assert.equal(st.kind, 'ground');
  assert.deepEqual(plain(st.follow.ll), [early.lat, early.lon]);
  assert.equal(st.zoom, 15);
  // in Wide view a pin means nothing
  const w = T.pickShot([a, Object.assign({}, b, { pin: true })], 0, null, Object.assign({}, VIEW, { mode: 'wide' }));
  assert.equal(w.kind, 'area');
});

// ── the pace ───────────────────────────────────────────────────────────────

test('the pace: 5 s with a plane shown, 10 s with a flight due, else 30 s; 60 s in the small hours; never faster than the route asks', () => {
  assert.deepEqual(plain(T.pollDelay({ shown: 2, localMin: 600 })), { ms: 5000, w: 1 });
  assert.deepEqual(plain(T.pollDelay({ shown: 0, due: true, live: true, localMin: 600 })), { ms: 10000, w: 1 });
  assert.deepEqual(plain(T.pollDelay({ shown: 0, due: true, live: false, localMin: 600 })), { ms: 30000, w: 0 }, 'the demo has no flights due');
  assert.deepEqual(plain(T.pollDelay({ shown: 0, localMin: 600 })), { ms: 30000, w: 0 });
  assert.deepEqual(plain(T.pollDelay({ shown: 0, due: true, live: true, localMin: 120 })), { ms: 60000, w: 0 });
  assert.deepEqual(plain(T.pollDelay({ shown: 1, localMin: 120 })), { ms: 5000, w: 1 }, 'a plane at night is still followed');
  assert.deepEqual(plain(T.pollDelay({ shown: 0, localMin: 25 })), { ms: 30000, w: 0 });
  assert.deepEqual(plain(T.pollDelay({ shown: 0, localMin: 330 })), { ms: 30000, w: 0 });
  assert.equal(T.pollDelay({ shown: 3, errors: 1 }).ms, 15000);
  assert.equal(T.pollDelay({ shown: 3, errors: 2 }).ms, 30000);
  assert.equal(T.pollDelay({ shown: 3, errors: 7 }).ms, 60000);
  assert.equal(T.pollDelay({ shown: 3, next: 10 }).ms, 10000);
  assert.equal(T.pollDelay({ shown: 3, next: 2 }).ms, 5000);
  assert.equal(T.pollDelay({}).ms, 30000);
});

test('a flight is due: an arrival from 10 minutes past to 20 ahead, a departure from 10 past to 5 ahead', () => {
  const now = Date.UTC(2026, 11, 7, 15, 0);
  const at = (m) => ({ _sortTs: now + m * 60000 });
  assert.equal(T.movementDue([at(19)], [], now), true);
  assert.equal(T.movementDue([at(21)], [], now), false);
  assert.equal(T.movementDue([at(-9)], [], now), true);
  assert.equal(T.movementDue([at(-11)], [], now), false);
  assert.equal(T.movementDue([], [at(4)], now), true);
  assert.equal(T.movementDue([], [at(6)], now), false);
  assert.equal(T.movementDue([], [Object.assign(at(60), { _revTs: now + 3 * 60000 })], now), true, 'the revised time first');
  assert.equal(T.movementDue(null, undefined, now), false);
});

// ── which flight it is, and what it is called ──────────────────────────────

test('a callsign names the one flight of the board it flies, near its time, and never in the demo', () => {
  const now = Date.UTC(2026, 11, 7, 15, 0);
  const pb = { flight: 'PB923', airline: 'PB', origin: 'Halifax', _locIata: 'YHZ', _sortTs: now + 10 * 60000 };
  assert.ok(T.rowCallsigns(pb).includes('PVL923'));
  const rows = { arr: [pb], dep: [] };
  const m = T.matchRow('PVL923', 'arr', rows, now, false);
  assert.equal(m.row, pb);
  assert.equal(m.kind, 'arr');
  assert.equal(T.matchRow('pvl 923', 'loc', rows, now, false).row, pb, 'near the airport: either list');
  assert.equal(T.matchRow('PVL923', 'dep', rows, now, false), null, 'a departure is not looked for among the arrivals');
  assert.equal(T.matchRow('PVL923', 'arr', rows, now, true), null, 'the demo names nothing from the board');
  assert.equal(T.matchRow('', 'arr', rows, now, false), null);
  assert.equal(T.matchRow('PVL923', 'arr', { arr: [Object.assign({}, pb, { _sortTs: now + 80 * 60000 })] }, now, false), null, 'too far ahead');
  assert.equal(T.matchRow('PVL923', 'arr', { arr: [Object.assign({}, pb, { _sortTs: now - 31 * 60000 })] }, now, false), null, 'too long ago');
  assert.equal(T.matchRow('PVL923', 'arr', { arr: [pb, Object.assign({}, pb)] }, now, false), null, 'two rows: no name');
  const ac = { flight: 'AC8901', airline: 'AC', _opCode: 'QK', _sortTs: now };
  assert.equal(T.matchRow('JZA901', 'dep', { dep: [ac] }, now, false).row, ac, 'Jazz: JZA and the digits');
});

test('what a plane is called: its flight when matched, its airline by name, else a plane; never a bare code or a registration', () => {
  assert.equal(T.airlineOf('PVL923').code, 'PB');
  assert.ok(T.airlineOf('PVL923').name.length > 3);
  assert.equal(T.airlineOf('JZA7995').fam, 'AC');
  for (const cs of ['N123AB', 'CGABC', 'C-GABC', 'XYZ123', '', null, 'ACA']) assert.equal(T.airlineOf(cs), null, String(cs));
  const now = Date.now();
  // an arrival row holds its place in origin, a departure row in dest (mapADB)
  const row = { flight: 'PB 923', airline: 'PB', origin: 'Halifax', _locIata: 'YHZ', _sortTs: now };
  const lab = T.labelFor({ cs: 'PVL923' }, { row, kind: 'arr' });
  assert.equal(lab.flight, 'PB923');
  assert.equal(lab.kind, 'arr');
  assert.equal(lab.city, 'Halifax');
  assert.equal(lab.iata, 'YHZ');
  const noCode = T.labelFor({ cs: 'PVL923' }, { row: { flight: 'PB923', airline: 'PB', origin: 'Deer Lake', _sortTs: now }, kind: 'arr' });
  assert.equal(noCode.city, 'Deer Lake', 'a place with no code still says where from');
  const dep = T.labelFor({ cs: 'JZA7995' }, { row: { flight: 'AC7995', airline: 'AC', dest: 'Montreal', origin: 'Moncton', _locIata: 'YUL', _sortTs: now }, kind: 'dep' });
  assert.equal(dep.city, 'Montreal', 'a departure: where to');
  assert.ok(lab.name && !/^[A-Z0-9]{2,3}$/.test(lab.name), 'a name, not a code: ' + lab.name);
  assert.deepEqual(plain(T.labelFor({ cs: 'UAL934' }, null)), { name: T.airlineOf('UAL934').name });
  assert.deepEqual(plain(T.labelFor({ cat: 'A1' }, null)), { word: 'trafficSmallPlane' });
  assert.deepEqual(plain(T.labelFor({ cat: 'A3' }, null)), { word: 'trafficPlane' });
  assert.deepEqual(plain(T.labelFor({ cs: 'XYZ123' }, null)), { word: 'trafficPlane' });
  assert.deepEqual(plain(T.labelFor(null, null)), { word: 'trafficPlane' });
  const bare = T.labelFor({}, { row: { flight: 'ZZ123', airline: 'ZZ', _airlineName: 'ZZ' }, kind: 'dep' });
  assert.equal(bare.name, '', 'a row with only a code has no name');
  for (const k of ['trafficSmallPlane', 'trafficPlane']) {
    for (const l of ['en', 'fr', 'es', 'de', 'it', 'pt', 'ja', 'zh', 'ar']) assert.ok(B.BoardStrings.bs(k, l), k + ' ' + l);
  }
});

test('the colours of an airline plane come from its flight, or from its callsign; a plane with no airline has none', () => {
  const now = Date.now();
  assert.deepEqual(plain(T.artRows({ cs: 'JZA7995' }, null)), [{ airline: 'AC', flight: 'AC7995', _opCode: 'QK', _feedCs: 'JZA7995' }]);
  assert.deepEqual(plain(T.artRows({ cs: 'ROU1986' }, null)), [{ airline: 'AC', flight: 'AC1986', _opCode: 'RV', _feedCs: 'ROU1986' }]);
  assert.deepEqual(plain(T.artRows({ cs: 'POE2293' }, null)), [{ airline: 'PD', flight: 'PD2293', _opCode: '', _feedCs: 'POE2293' }]);
  assert.equal(T.artRows({ cs: 'XYZ1' }, null), null);
  assert.equal(T.artRows({}, null), null);
  const r = T.artRows({ cs: 'PVL923' }, { row: { airline: 'PB', flight: 'PB923', _opCode: 'PB', _sortTs: now }, kind: 'arr' });
  assert.deepEqual(plain(r), [{ airline: 'PB', flight: 'PB923', _opCode: 'PB', _feedCs: 'PVL923' }]);
});

test('worldPx: the web map pixels of the 256 px tiles', () => {
  const a = T.worldPx([0, 0], 0);
  assert.ok(Math.abs(a.x - 128) < 1e-9 && Math.abs(a.y - 128) < 1e-9);
  const b = T.worldPx([46.1122, -64.6786], 14);
  const c = T.worldPx([46.1122, -64.6786 + 0.01], 14);
  assert.ok(c.x > b.x);
});

test('a plane is drawn smaller as the camera closes in: 56 px over the area, 38 px on a final', () => {
  // At 76 px at every zoom, a plane on a final (zoom 13) was drawn longer
  // than a quarter of the runway: a mother ship over the field.
  assert.equal(T.planeBoxFor(9), 56);
  assert.equal(T.planeBoxFor(11), 56);
  assert.equal(T.planeBoxFor(12), 47);
  assert.equal(T.planeBoxFor(13), 38);
  assert.equal(T.planeBoxFor(15), 38);
  assert.equal(T.planeBoxFor(undefined), T.PLANE_BOX);
  for (let z = 9; z < 15; z += 0.25) assert.ok(T.planeBoxFor(z + 0.25) <= T.planeBoxFor(z), 'never larger closer in, at ' + z);
  // on a final, a 737 is about 30 px long against a runway of about 230 px
  const mpp = 156543.03392 * Math.cos(46.1122 * RAD) / Math.pow(2, 13);
  assert.ok(T.planeBoxFor(13) * mpp < 3000 / 5, 'the plane box is under a fifth of the 3 km runway on a final');
});

// ── THE FULL LANDING: the ground phase ─────────────────────────────────────
// The gate maps' own files, as the page has them once fids-core.js fetched
// them (the sandbox fetch never answers).
const DATA = path.join(path.resolve(__dirname, '..'), 'fids-current', 'data');
const TAXI = JSON.parse(fs.readFileSync(path.join(DATA, 'taxi', 'YQM.json'), 'utf8'));
const GATES = JSON.parse(fs.readFileSync(path.join(DATA, 'gates', 'YQM.json'), 'utf8'));
the('_AP_TAXI').YQM = TAXI;
the('_AP_GATES').YQM = GATES;
const G = the('_taxiGraph')(TAXI);
const RWY06 = ENDS.find((e) => Math.abs(e.course - 42.4) < 3);
const NOW = 1.8e9;
const JET = T.planeSpec({ cs: 'ROU1986', ty: 'A321 211', cat: 'A3' }, null);
const DASH8 = T.planeSpec({ cs: 'JZA8900', ty: 'DHC-8 402', cat: 'A2' }, null);
const angDiff = (a, b) => Math.abs((((a - b) % 360) + 540) % 360 - 180);
const rowOf = (o) => Object.assign({ flight: 'AC1986', airline: 'AC', gate: '3', _sortTs: NOW * 1000, status: 'On Time' }, o || {});
// a matched arrival on the final of end e, dkm out, heard at NOW (o.dAlt: the feet a low-pressure day adds to
// every pressure height its transponder sends)
function lander(e, dkm, o) {
  o = o || {};
  const at = dest(e.thr, e.course + 180, dkm);
  const fix = { lat: at[0], lon: at[1], trk: e.course, gs: 130, alt: 300 + dkm * 172 + (o.dAlt || 0), vs: -700, t: NOW };
  return {
    id: 'a1b2c3d4', fix, q: {}, hist: o.hist || { last: 'landing', sawArr: true }, state: 'landing', landing: e,
    match: o.match === undefined ? { row: rowOf(o.row), kind: 'arr' } : o.match, spec: o.spec || JET, gnd: null, gndReady: null, drawn: null, out: 0
  };
}
// an FR24 point dkm out on the final of end e, [lat, lon, alt ft, t]
const airAt = (e, dkm, alt, t) => { const q = dest(e.thr, e.course + 180, dkm); return [q[0], q[1], alt, t]; };
const legOf = (o) => Object.assign({ f: 'AC1986', air: null, dn: 0, st: 0, gnd: [] }, o || {});
const ctxFor = (e, o) => Object.assign({ ap: 'YQM', ref: REF, taxi: TAXI, leg: legOf({ air: airAt(e || RWY24, 8, 2600, NOW - 100) }), skew: 0, nowS: NOW, demo: false, dj: {} }, o || {});
// the handoff: drawn where its landing path is as the fade would start, then on the ground
function grounded(e, o) {
  o = o || {};
  const p = lander(e, o.dkm || 2.5, o);
  p.gndReady = T.groundReady(p, ctxFor(e, o.ctx));
  assert.ok(p.gndReady, 'ready');
  const tH = T.landingPath(p.fix, e, NOW).fadeStart;
  const lp = T.landingPath(p.fix, e, tH);
  p.drawn = { lat: lp.lat, lon: lp.lon, hdg: lp.hdg, op: lp.op };
  const g = T.startGround(p, tH);
  assert.ok(g, 'on the ground');
  return { p, g, tH };
}
// frames of 1/30 s from t to t + secs; returns the time reached
function run(p, t, secs) {
  const dt = 1 / 30;
  for (let i = 0; i < Math.round(secs * 30); i++) { t += dt; T.groundStep(p, t, dt); }
  return t;
}
const mAt = (a, b) => km(a, b) * 1000;

test('the full landing is ready for a matched arrival with a gate on its final: to the stand the gate maps give its type', () => {
  const r = T.groundReady(lander(RWY24, 2.5), ctxFor(RWY24));
  assert.ok(r, 'a jet at gate 3, on the 24 final 2.5 km out, FR24 100 s before');
  assert.equal(r.standRef, 'BR1', 'a jet at gate 3: the bridge');
  const endPt = r.plan.pts[r.plan.pts.length - 1];
  const nearest = Object.keys(GATES.stands).sort((a, b) => mAt(endPt, GATES.stands[a]) - mAt(endPt, GATES.stands[b]))[0];
  assert.equal(nearest, 'BR1', 'the plan ends at BR1');
  assert.ok(mAt(endPt, GATES.stands.BR1) < 40);
  assert.equal(r.end.key, RWY24.key);
  assert.ok(r.plan.rollEnd > 400 && r.plan.rollEnd < r.plan.total, 'a roll-out, then the taxi');
  assert.equal(r.watched, true, 'FR24 watching the leg: its fixes will re-time it');
  const d8 = T.groundReady(lander(RWY24, 2.5, { spec: DASH8 }), ctxFor(RWY24));
  assert.equal(d8.standRef, '5', 'a Dash 8 at gate 3: a walk-out stand');
  assert.equal(d8.prop, true);
  // FR24 noted its touchdown a minute ago: watched too
  assert.equal(T.groundReady(lander(RWY24, 2.5), ctxFor(RWY24, { leg: legOf({ dn: NOW - 60 }) })).watched, true);
  // the gate maps' plan is made once per end and stand
  const dj = {};
  const a = T.groundReady(lander(RWY24, 2.5), ctxFor(RWY24, { dj }));
  const b = T.groundReady(lander(RWY24, 2.0), ctxFor(RWY24, { dj }));
  assert.equal(a.plan, b.plan);
  // THE RECEIVER'S OWN FINAL IS THE EVIDENCE (until v24214 these four were no full landing): FR24 not
  // watching the leg at all, or no longer, changes nothing but watched; the same stand, the same plan
  const unwatched = {
    'no leg': ctxFor(RWY24, { leg: null, dj }),
    'an empty leg': ctxFor(RWY24, { leg: legOf(), dj }),
    'FR24 400 s before': ctxFor(RWY24, { leg: legOf({ air: airAt(RWY24, 8, 2600, NOW - 400) }), dj }),
    'FR24 touchdown 11 minutes ago': ctxFor(RWY24, { leg: legOf({ dn: NOW - 660 }), dj })
  };
  for (const [why, c] of Object.entries(unwatched)) {
    const u = T.groundReady(lander(RWY24, 2.5), c);
    assert.ok(u, why + ': ready');
    assert.equal(u.standRef, 'BR1', why);
    assert.equal(u.plan, a.plan, why + ': the same plan');
    assert.equal(u.watched, false, why);
  }
  // and never: a go-around just now, the demo, 8 km out, not landing, no taxi file (no gate, an
  // unmatched plane and a departure row have the runway only: tested below)
  const nulls = {
    'a go-around': [lander(RWY24, 2.5, { hist: { last: 'nearby', goUntil: NOW + 200 } }), ctxFor(RWY24)],
    'a go-around, no leg': [lander(RWY24, 2.5, { hist: { last: 'nearby', goUntil: NOW + 200 }, match: null }), ctxFor(RWY24, { leg: null })],
    'the demo': [lander(RWY24, 2.5), ctxFor(RWY24, { demo: true })],
    '8 km out': [lander(RWY24, 8), ctxFor(RWY24)],
    '8 km out, unmatched': [lander(RWY24, 8, { match: null }), ctxFor(RWY24, { leg: null })],
    'not landing': [Object.assign(lander(RWY24, 2.5), { landing: null }), ctxFor(RWY24)],
    'not landing, unmatched': [Object.assign(lander(RWY24, 2.5, { match: null }), { landing: null }), ctxFor(RWY24, { leg: null })],
    'no taxi file': [lander(RWY24, 2.5), ctxFor(RWY24, { taxi: null })]
  };
  for (const [why, [p, c]] of Object.entries(nulls)) assert.equal(T.groundReady(p, c), null, why);
});

// The full landing with no FR24 leg at all (the receiver loses most arrivals between 350 and 700 ft,
// 30 to 60 s before they touch down, and FR24 watches only some of them): the screen hands it off
// from its own final.
test('with no FR24 leg at all, a matched arrival with a gate is handed off on its final, lands and taxis to its stand', () => {
  for (const [e, dkm, spec, gate, stand] of [[RWY24, 2.5, JET, '3', 'BR1'], [RWY24, 1.6, DASH8, '3', '5'], [RWY06, 3, JET, '1', 'BR2'], [RWY06, 0.9, DASH8, '1', '1A']]) {
    const what = e.key + ' ' + spec.code + ' gate ' + gate;
    const { p, g, tH } = grounded(e, { dkm, spec, row: { gate }, ctx: { leg: null } });
    assert.equal(g.standRef, stand, what);
    assert.equal(g.watched, false, what + ': FR24 not watching');
    assert.ok(g.place, what + ': a stand to go to');
    let t = tH, words = new Set(), touched = false;
    while (!g.parkedAt && t < tH + 900) {
      t = run(p, t, 0.5);
      if (t > g.t0 && g.s >= g.pre) touched = true;
      words.add(T.groundState(g, t).state);
    }
    assert.ok(touched, what + ': the touchdown');
    assert.ok(g.s >= g.plan.total - 0.3 && g.parkedAt, what + ': at its stand');
    assert.ok(mAt([g.pos.lat, g.pos.lon], GATES.stands[stand]) < 40, what + ': at ' + stand);
    assert.deepEqual([...words], ['landing', 'landed'], what + ': Landing, then Landed');
    assert.equal(T.groundState(g, t).outAt, g.parkedAt + T.STAND_HOLD_S, what + ': held a minute');
  }
});

// THE RUNWAY ONLY: a plane with no gate on its row, or no flight of the board (a private plane, a
// medevac, a flight the board does not carry): the touchdown, the roll-out down the centreline
// slowing to taxi speed, and the fade, on the runway; never on the apron or at a stand.
const ON_RW_SIDE_M = 25;
function rollsOutOnRunway(what, p, g, tH, e) {
  const R = the('_taxiRunway')(G, { t: e.thr, f: e.far });
  const lenM = mAt(e.thr, e.far);
  assert.equal(g.place, null, what + ': no stand');
  assert.equal(g.standRef, '', what);
  let t = tH, s = g.s, touched = false, out = null;
  const dt = 1 / 30;
  while (t < tH + 300) {
    t += dt;
    const q = T.groundStep(p, t, dt);
    assert.ok(g.s >= s, what + ': never backwards');
    s = g.s;
    const gs = T.groundState(g, t);
    assert.equal(gs.state, 'landing', what + ': Landing all the way');
    if (t > g.t0 && g.s >= g.pre) {
      touched = true;
      // on the drawn runway centreline, within the runway, never near a stand or the de-icing pads
      const xy = the('_taxiXY')([q.lat, q.lon], G.o);
      const vx = xy[0] - R.T[0], vy = xy[1] - R.T[1];
      assert.ok(Math.abs(vx * R.u[1] - vy * R.u[0]) < 1, what + ': on the drawn centreline');
      const as = T.alongSide([q.lat, q.lon], e);
      assert.ok(as.side < ON_RW_SIDE_M && as.along > 0 && as.along <= lenM - 60 + 1, what + ': on the runway at ' + as.along.toFixed(0) + ' m, ' + as.side.toFixed(0) + ' m off');
      for (const k of Object.keys(GATES.stands)) assert.ok(mAt([q.lat, q.lon], GATES.stands[k]) > 150, what + ': near stand ' + k);
      assert.ok(!inPoly([q.lat, q.lon], YQM_PAD), what + ': on the de-icing pad');
    }
    if (t >= gs.outAt) { out = { t, s: g.s, at: [q.lat, q.lon] }; break; }
  }
  assert.ok(touched, what + ': the touchdown');
  assert.ok(out, what + ': faded');
  assert.ok(out.s >= g.plan.total - 15.5 && out.s <= g.plan.total, what + ': the fade starts over the last 15 m of the roll-out');
  assert.ok(Math.abs(the('_taxiVAtS')(g.plan, g.plan.total) - 10.3) < 0.01, what + ': at taxi speed');
  assert.ok(the('_taxiVAtS')(g.plan, g.pre + 1) > 45, what + ': at landing speed on the touchdown');
  assert.ok(out.t - g.t0 < 60, what + ': gone within a minute of the touchdown');
  return out;
}

test('a plane with no gate, an unmatched plane and one matched to a departure land, roll out on the runway to taxi speed and fade there, never on the apron', () => {
  const RWY11 = ENDS.find((e) => Math.abs(e.course - 87.5) < 3);
  const RWY29 = ENDS.find((e) => Math.abs(e.course - 267.5) < 3);
  const LIGHT = T.planeSpec({ cs: '', ty: '', cat: 'A1' }, null);
  const cases = [];
  for (const e of [RWY24, RWY06, RWY11, RWY29]) {
    for (const spec of [JET, DASH8, LIGHT]) {
      cases.push([e, spec, 'no gate', { row: { gate: '' } }]);
      cases.push([e, spec, 'unmatched', { match: null }]);
    }
  }
  cases.push([RWY24, JET, 'a departure row', { match: { row: rowOf(), kind: 'dep' } }]);
  for (const [e, spec, kind, o] of cases) {
    const what = e.key + ' ' + (spec.code || spec.key) + ' ' + kind;
    for (const leg of [null, legOf({ air: airAt(e, 8, 2600, NOW - 100) })]) {
      const { p, g, tH } = grounded(e, Object.assign({ dkm: 2.5, spec, ctx: { leg } }, o));
      rollsOutOnRunway(what + (leg ? ', FR24 watching' : ''), p, g, tH, e);
    }
  }
  // the handoff is the same as with a stand: where the plane is drawn, the touchdown ahead
  const { p, g, tH } = grounded(RWY24, { match: null, ctx: { leg: null } });
  assert.ok(mAt([g.pos.lat, g.pos.lon], [p.drawn.lat, p.drawn.lon]) <= 1);
  assert.ok(g.t0 > tH && Math.abs((g.t0 - tH) * g.v - g.pre) < 0.5);
  assert.equal(g.rowKey, '', 'no board row');
  // a jet rolls further than a turboprop, as on the gate maps
  const jet = T.groundReady(lander(RWY24, 2.5, { match: null }), ctxFor(RWY24, { leg: null }));
  const d8 = T.groundReady(lander(RWY24, 2.5, { match: null, spec: DASH8 }), ctxFor(RWY24, { leg: null }));
  assert.ok(jet.plan.total > d8.plan.total);
  assert.ok(Math.abs(T.alongSide(jet.plan.pts[0], RWY24).along - 450) < 15, 'the touchdown 450 m in');
});

test('FR24 on the runway only: a fix on its roll-out re-times it; one at a stand never sends it off the runway; its stand only confirms it', () => {
  const leg = legOf({ air: airAt(RWY24, 8, 2600, NOW - 100) });
  // a fix on its roll-out, 10 s earlier than the model
  {
    const { p, g, tH } = grounded(RWY24, { match: { row: rowOf({ gate: '' }), kind: 'arr' }, ctx: { leg } });
    const t = run(p, tH, 15);
    const i = g.plan.t.findIndex((x) => x >= 8);
    const t0 = g.t0;
    assert.equal(T.groundEvidence(p, legOf({ gnd: [[g.plan.pts[i][0], g.plan.pts[i][1], g.t0 + g.plan.t[i] - 10]] }), 0, t, { taxi: TAXI, gates: GATES }), 'retime');
    assert.ok(Math.abs(g.t0 - (t0 - 10)) < 1e-6);
  }
  // FR24 on stand 6A and then on its stand: no re-route, no new plan, never off the runway
  {
    const { p, g, tH } = grounded(RWY24, { match: { row: rowOf({ gate: '' }), kind: 'arr' }, ctx: { leg } });
    const t = run(p, tH, 20);
    const plan = g.plan, t0 = g.t0;
    const st6A = GATES.stands['6A'];
    assert.equal(T.groundEvidence(p, legOf({ gnd: [[st6A[0], st6A[1], t - 2]] }), 0, t, { taxi: TAXI, gates: GATES }), '');
    assert.equal(T.groundEvidence(p, legOf({ st: t - 1 }), 0, t + 1, { taxi: TAXI, gates: GATES }), '');
    assert.equal(g.plan, plan);
    assert.equal(g.t0, t0);
    assert.equal(g.place, null);
    assert.equal(g.confirmed, true);
    rollsOutOnRunway('confirmed', p, g, t + 1, RWY24);
  }
});

// Safety is the same for every handoff: the receiver hearing it climb again, or anywhere off its
// final, or FR24 having it in the air again, ends the ground phase at once.
test('after a handoff with no FR24 leg, with or without a stand, a climb or a position off its final ends it at once', () => {
  const kinds = {
    'a gate, no FR24': { ctx: { leg: null } },
    'no gate': { row: { gate: '' }, ctx: { leg: null } },
    'unmatched': { match: null, ctx: { leg: null } }
  };
  for (const [kind, o] of Object.entries(kinds)) {
    // the receiver hears it climbing 1,200 ft/min over the runway: a go-around, Nearby for five minutes
    {
      const { p, g, tH } = grounded(RWY24, o);
      run(p, tH, 20);
      const over = dest(RWY24.thr, RWY24.course, 1.5);
      const q = { lat: over[0], lon: over[1], trk: RWY24.course, gs: 140, alt: 800, vs: 1200, ph: 'keep' };
      assert.equal(T.groundFix(p, q), 'climb', kind);
      T.endGround(p, 'climb', tH + 21);
      assert.equal(p.gnd, null, kind);
      assert.equal(p.state, 'nearby', kind);
      assert.ok(p.hist.goUntil >= tH + 300, kind);
      // and no other full landing while it climbs away
      assert.equal(T.groundReady(Object.assign(lander(RWY24, 2.5, o), { hist: p.hist }), ctxFor(RWY24, Object.assign({ nowS: tH + 60 }, o.ctx))), null, kind);
      // 150 ft over the height it was handed off at is a climb too
      const fin = onFinal24(0.3, { alt: g.altAt + 150, vs: 0 });
      assert.equal(T.groundFix({ gnd: g }, fin), 'climb', kind + ': 150 ft up');
    }
    // heard circling to another runway, or on another final: it did not land here and now
    {
      const { p } = grounded(RWY24, Object.assign({ dkm: 4 }, o));
      const c = dest(RWY24.thr, RWY24.course + 90, 2);
      assert.equal(T.groundFix(p, { lat: c[0], lon: c[1], trk: RWY24.course + 90, gs: 140, alt: 1050, vs: 0, ph: 'arr' }), 'end', kind + ': circling');
      for (const e of ENDS.filter((x) => x.key !== RWY24.key)) {
        const f = dest(e.thr, e.course + 180, 3);
        assert.equal(T.groundFix(p, { lat: f[0], lon: f[1], trk: e.course, gs: 140, alt: 900, vs: -500, ph: 'arr' }), 'end', kind + ': the final of ' + e.key);
      }
      T.endGround(p, 'end', NOW + 60);
      assert.equal(p.gnd, null);
      assert.equal(p.landing, null);
    }
    // still on its way in: timed again, kept on the ground phase
    {
      const { p, g } = grounded(RWY24, Object.assign({ dkm: 4 }, o));
      const q = onFinal24(1.5, { alt: 300 + 1.5 * 172 });
      assert.equal(T.groundFix(p, q), 'final', kind);
      assert.equal(T.groundRefix(p, q, g.anchorAt + 5), true, kind);
      assert.equal(p.gnd, g);
    }
  }
  // FR24 has a matched plane with no gate in the air again over the runway: it fades at once
  const { p, g, tH } = grounded(RWY24, { row: { gate: '' }, ctx: { leg: null } });
  const over = dest(RWY24.thr, RWY24.course, 1);
  assert.equal(T.groundEvidence(p, legOf({ air: [over[0], over[1], 1500, g.t0 + 31] }), 0, tH + 5), 'end');
  assert.equal(T.groundState(g, tH + 5).outAt, tH + 5);
});

test('only a plane coming down is handed off: one holding its height on a final (circling, a circuit, an overflight) fades before the runway as before', () => {
  for (const ctx of [{ leg: null }, {}]) {
    for (const o of [{}, { row: { gate: '' } }, { match: null }]) {
      const what = JSON.stringify(o) + (ctx.leg === null ? ' no FR24' : ' FR24 watching');
      for (const vs of [0, -100, -199, null, undefined]) {
        const p = lander(RWY24, 2.5, o);
        p.fix.vs = vs;
        assert.equal(T.groundReady(p, ctxFor(RWY24, ctx)), null, what + ' vs ' + vs);
      }
      // level at the circling height on the 06 final, 3 km out
      const c = lander(RWY06, 3, o);
      c.fix.alt = 1100; c.fix.vs = 0;
      assert.equal(T.groundReady(c, ctxFor(RWY06, ctx)), null, what + ' circling');
      for (const vs of [-200, -700, -1100]) {
        const p = lander(RWY24, 2.5, o);
        p.fix.vs = vs;
        assert.ok(T.groundReady(p, ctxFor(RWY24, ctx)), what + ' vs ' + vs);
      }
    }
  }
});

test('after a handoff, the receiver hearing it over the runway no lower than it was handed off at ends it at once; lower, it is the flare', () => {
  for (const o of [{ ctx: { leg: null } }, { row: { gate: '' }, ctx: { leg: null } }, { match: null, ctx: { leg: null } }]) {
    const { p, g } = grounded(RWY24, o);
    for (const d of [0.05, 0.6, 1.5]) {
      const over = dest(RWY24.thr, RWY24.course, d);
      const q = (alt, vs) => ({ lat: over[0], lon: over[1], trk: RWY24.course, gs: 110, alt, vs, ph: 'arr' });
      assert.equal(T.groundFix(p, q(g.altAt, 0)), 'end', d + ' km in, level');
      assert.equal(T.groundFix(p, q(g.altAt + 100, -200)), 'end', d + ' km in, higher');
      assert.equal(T.groundFix(p, q(null, -300)), 'end', d + ' km in, no height');
      assert.equal(T.groundFix(p, q(g.altAt - 300, -300)), 'final', d + ' km in, coming down');
    }
  }
});

test('the handoff: the ground phase starts exactly where the plane is drawn, and never jumps or runs backwards', () => {
  for (const [e, dkm, spec] of [[RWY24, 2.5, JET], [RWY24, 4, JET], [RWY06, 3, DASH8], [RWY06, 1.2, JET]]) {
    const { p, g, tH } = grounded(e, { dkm, spec });
    const pos = g.pos;
    assert.ok(mAt([pos.lat, pos.lon], [p.drawn.lat, p.drawn.lon]) <= 1, 'where it was drawn');
    assert.ok(angDiff(pos.hdg, p.drawn.hdg) <= 1, 'pointing the way it was drawn: ' + pos.hdg + ' ' + p.drawn.hdg);
    assert.equal(p.landing, null);
    assert.equal(p.out, 0);
    assert.equal(g.s, 0);
    assert.ok(g.t0 > tH, 'the touchdown is still ahead');
    assert.ok(Math.abs((g.t0 - tH) * g.v - g.pre) < 0.5, 'as far ahead as the way to it is long');
    let t = tH, s = g.s, ll = [pos.lat, pos.lon];
    const dt = 1 / 30;
    for (let i = 0; i < 120 * 30; i++) {
      const vm = Math.max(0.8, the('_taxiVAtS')(g.plan, g.s));
      t += dt;
      const q = T.groundStep(p, t, dt);
      assert.ok(g.s >= s, 'never backwards');
      assert.ok(g.s - s <= 1.6 * vm * dt + 1e-6, 'at most 1.6 times the model speed');
      assert.ok(mAt(ll, [q.lat, q.lon]) <= 1.6 * vm * dt + 0.05, 'no jump');
      s = g.s; ll = [q.lat, q.lon];
    }
  }
});

// v24207 (tests/gate-map-taxi.test.js): the de-icing pads north of the apron
const YQM_PAD = [[46.115640, -64.685640], [46.115470, -64.685170], [46.115980, -64.684500], [46.116308, -64.684077],
  [46.116893, -64.683308], [46.117597, -64.682372], [46.117780, -64.682600], [46.118030, -64.683200],
  [46.118610, -64.684808], [46.117535, -64.686181], [46.117357, -64.686241], [46.117000, -64.686000],
  [46.116391, -64.686553], [46.116213, -64.686271], [46.116070, -64.686005], [46.115940, -64.685900],
  [46.115800, -64.685910], [46.115690, -64.685880]];
function inPoly(p, poly) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [y1, x1] = poly[i], [y2, x2] = poly[j];
    if ((y1 > p[0]) !== (y2 > p[0]) && p[1] < (x2 - x1) * (p[0] - y1) / (y2 - y1) + x1) hit = !hit;
  }
  return hit;
}

test('the map matches the photo: on the ground only on the runway centreline, the taxiways and the stand lead-in; never through the de-icing pads', () => {
  let plans = 0;
  for (const e of [RWY24, RWY06]) {
    for (const spec of [JET, DASH8]) {
      for (const gate of ['1', '3']) {
        const r = T.groundReady(lander(e, 2.5, { spec, row: { gate } }), ctxFor(e));
        assert.ok(r, e.key + ' ' + spec.code + ' gate ' + gate);
        plans++;
        const R = the('_taxiRunway')(G, { t: e.thr, f: e.far });
        const E = the('_taxiXY')([r.place.lat, r.place.lng], G.o);
        const lead = the('_taxiNear')(G, E);
        const toSeg = (q, A, B) => {
          const dx = B[0] - A[0], dy = B[1] - A[1], L2 = dx * dx + dy * dy;
          const f = L2 > 0 ? Math.max(0, Math.min(1, ((q[0] - A[0]) * dx + (q[1] - A[1]) * dy) / L2)) : 0;
          return Math.hypot(q[0] - (A[0] + dx * f), q[1] - (A[1] + dy * f));
        };
        r.plan.pts.forEach((pt, i) => {
          assert.ok(r.plan.t[i] >= 0, 'every point of the plan is on the ground');
          const xy = the('_taxiXY')(pt, G.o);
          const vx = xy[0] - R.T[0], vy = xy[1] - R.T[1];
          const al = vx * R.u[0] + vy * R.u[1];
          const onRw = al > -50 && al < R.L + 50 ? Math.abs(vx * R.u[1] - vy * R.u[0]) : Infinity;
          const d = Math.min(the('_taxiNear')(G, xy, true).d, onRw, toSeg(xy, lead.p, E));
          // 8 m of the drawn lines; 10 m in the last 80 m, where the turn on to the stand is
          // rounded as every gate map rounds a taxiway corner (_taxiRound, cut 10 m)
          const tol = r.plan.total - r.plan.s[i] < 80 ? 10 : 8;
          assert.ok(d <= tol, e.key + ' ' + spec.code + ' gate ' + gate + ': ' + d.toFixed(1) + ' m off at ' + r.plan.s[i].toFixed(0) + ' of ' + r.plan.total.toFixed(0) + ' m');
          assert.ok(!inPoly(pt, YQM_PAD), 'through the de-icing pad at ' + pt);
        });
      }
    }
  }
  assert.equal(plans, 8);
  // the way in from the final (the prefix) is in the air until the touchdown
  const { g } = grounded(RWY24, { dkm: 4 });
  for (let i = 0; i < g.plan.pts.length; i++) assert.ok(!inPoly(g.plan.pts[i], YQM_PAD));
  assert.ok(g.plan.t[0] < 0 && g.plan.rollEnd > g.pre);
});

test('the words on the ground: Landing to the exit, then Landed; held at the stand a minute and faded, 15 s once it is known on its stand', () => {
  const { p, g, tH } = grounded(RWY24);
  let t = tH, sawLanded = false;
  assert.equal(T.groundState(g, t).state, 'landing');
  while (!g.parkedAt && t < tH + 900) {
    t = run(p, t, 0.5);
    const gs = T.groundState(g, t);
    if (g.s < g.plan.rollEnd) assert.equal(gs.state, 'landing', 'on the runway at ' + g.s.toFixed(0));
    else { assert.equal(gs.state, 'landed', 'off the runway at ' + g.s.toFixed(0)); sawLanded = true; }
  }
  assert.ok(sawLanded && g.parkedAt, 'parked');
  assert.ok(g.s >= g.plan.total - 0.3);
  assert.ok(g.parkedAt - g.t0 < g.plan.tEnd + 60, 'on the plan time, near enough');
  assert.equal(T.groundState(g, t).outAt, g.parkedAt + T.STAND_HOLD_S, 'held a minute');
  assert.equal(T.STAND_HOLD_S, 60);
  // FR24 has it on its stand, 5 s before the model: its arrival is earlier, and it fades 15 s after parking
  const said = T.groundEvidence(p, legOf({ st: t - 5 }), 0, t);
  assert.equal(said, 'retime');
  assert.ok(Math.abs(g.t0 + g.plan.tEnd - (t - 5)) < 1e-6, 'the arrival only ever earlier');
  assert.equal(g.anchor, 'stand');
  assert.equal(g.confirmed, true);
  assert.equal(T.groundState(g, t).outAt, g.parkedAt + 15);
  // on its stand after the model: confirmed, nothing to re-time
  const { p: p3, g: g3 } = grounded(RWY24);
  const t03 = g3.t0;
  assert.equal(T.groundEvidence(p3, legOf({ st: g3.t0 + g3.plan.tEnd + 20 }), 0, g3.t0), '');
  assert.equal(g3.t0, t03);
  assert.equal(g3.confirmed, true);
  // and five minutes past the plan at the latest, whatever happens
  const { g: g2 } = grounded(RWY24);
  assert.equal(T.groundState(g2, g2.t0).outAt, g2.t0 + g2.plan.tEnd + 300);
  // the list words are store words, in the nine languages
  assert.ok(the('BoardStrings').bs('stLanded', 'fr'));
});

test('FR24 on the ground re-times the plane, never moves the marker, and is not believed past 180 s', () => {
  const skewed = (skew) => {
    const { p, g, tH } = grounded(RWY24);
    const t = run(p, tH, 20);
    // a point on the route the model reaches 40 s after the touchdown
    const i = g.plan.t.findIndex((x) => x >= 40);
    const before = { t0: g.t0, pos: Object.assign({}, g.pos) };
    // FR24 had it there 20 s earlier than the model: the Worker clock is skew ahead
    const said = T.groundEvidence(p, legOf({ gnd: [[g.plan.pts[i][0], g.plan.pts[i][1], g.t0 + g.plan.t[i] - 20 + skew]] }), skew, t, { taxi: TAXI, gates: GATES });
    assert.equal(said, 'retime');
    assert.ok(Math.abs(g.t0 - (before.t0 - 20)) < 1e-6, 'earlier by 20 s: ' + (g.t0 - before.t0));
    assert.equal(g.anchor, 'fix');
    assert.deepEqual(plain(g.pos), plain(before.pos), 'the marker stays');
  };
  skewed(0);
  skewed(100);
  skewed(-37);
  // a point behind the drawn spot: it slows to 0.35 of the model speed, never back
  {
    const { p, g, tH } = grounded(RWY24);
    const t = run(p, tH, 60);
    const j = g.plan.s.findIndex((x) => x >= g.s - 100);
    T.groundEvidence(p, legOf({ gnd: [[g.plan.pts[j][0], g.plan.pts[j][1], t]] }), 0, t, { taxi: TAXI, gates: GATES });
    const s0 = g.s, vm = Math.max(0.8, the('_taxiVAtS')(g.plan, g.s));
    T.groundStep(p, t + 0.1, 0.1);
    assert.ok(g.s >= s0, 'never backwards');
    assert.ok(Math.abs((g.s - s0) / 0.1 - 0.35 * vm) < 0.01, 'at 0.35 of the model speed');
  }
  // a point 200 s off: not believed
  {
    const { p, g, tH } = grounded(RWY24);
    const i = g.plan.t.findIndex((x) => x >= 40);
    const t0 = g.t0;
    assert.equal(T.groundEvidence(p, legOf({ gnd: [[g.plan.pts[i][0], g.plan.pts[i][1], g.t0 + g.plan.t[i] - 200]] }), 0, tH, { taxi: TAXI, gates: GATES }), '');
    assert.equal(g.t0, t0);
    // the same point again is read once
    assert.equal(T.groundEvidence(p, legOf({ gnd: [[g.plan.pts[i][0], g.plan.pts[i][1], g.t0 + g.plan.t[i] - 200]] }), 0, tH, { taxi: TAXI, gates: GATES }), '');
  }
  // off the route (another taxiway): by when its own way reaches the stand
  {
    const { p, g, tH } = grounded(RWY24);
    const node = TAXI.nodes.find((n) => {
      const offRoute = g.plan.pts.every((q) => mAt(q, n) > 120);
      const offStands = Object.keys(GATES.stands).every((k) => mAt(GATES.stands[k], n) > 120);
      return offRoute && offStands && mAt(n, GATES.stands.BR1) < 900 && mAt(n, GATES.stands.BR1) > 300;
    });
    assert.ok(node, 'a taxiway point off the route');
    const fp = the('_taxiPlan')(G, { t: RWY24.thr, f: RWY24.far }, g.place, { from: { ll: node, v: 8 }, prop: false });
    assert.ok(fp);
    const tFix = g.t0 + g.plan.tEnd - fp.tEnd + 30;
    assert.equal(T.groundEvidence(p, legOf({ gnd: [[node[0], node[1], tFix]] }), 0, tH, { taxi: TAXI, gates: GATES }), 'retime');
    assert.ok(Math.abs(g.t0 - (tFix + fp.tEnd - g.plan.tEnd)) < 1e-6, 'by the fix plan tEnd');
  }
});

test('FR24 at another stand sends it on there from where it is drawn; FR24 in the air again, or the receiver hearing it climb, ends it at once', () => {
  // a jet bound for BR1 that FR24 puts on stand 6A
  {
    const { p, g, tH } = grounded(RWY24);
    const t = run(p, tH, 70);
    assert.ok(g.s > g.plan.rollEnd, 'off the runway');
    const was = Object.assign({}, g.pos);
    const st6A = GATES.stands['6A'];
    assert.equal(T.groundEvidence(p, legOf({ gnd: [[st6A[0], st6A[1], t - 2]] }), 0, t, { taxi: TAXI, gates: GATES }), 'reroute');
    assert.equal(g.standRef, '6A');
    assert.equal(g.s, 0);
    assert.equal(g.t0, t);
    assert.ok(mAt([g.pos.lat, g.pos.lon], [was.lat, was.lon]) < 1, 'the marker is not moved');
    assert.ok(mAt(g.plan.pts[0], [was.lat, was.lon]) < 1, 'the new route starts where it is drawn');
    assert.ok(mAt(g.plan.pts[g.plan.pts.length - 1], st6A) < 40, 'and ends at 6A');
  }
  // FR24 at 1,500 ft over the runway, newer than the model touchdown + 30 s: no landing
  {
    const { p, g, tH } = grounded(RWY24);
    const over = dest(RWY24.thr, RWY24.course, 1);
    assert.equal(T.groundEvidence(p, legOf({ air: [over[0], over[1], 1500, g.t0 + 31] }), 0, tH + 5), 'end');
    assert.equal(T.groundState(g, tH + 5).outAt, tH + 5, 'it fades at once');
  }
  // FR24 still on the way in (2 km out at 600 ft) after the model touchdown: the touchdown is later
  {
    const { p, g, tH } = grounded(RWY24);
    const t0 = g.t0;
    const tAir = g.t0 + 35;
    assert.equal(T.groundEvidence(p, legOf({ air: airAt(RWY24, 2, 600, tAir) }), 0, tH + 40), 'retime');
    assert.ok(g.t0 > t0 && g.t0 - t0 <= 180);
    assert.equal(g.anchor, 'air');
    // an airborne point from before the model touchdown says nothing new
    const { p: p2, g: g2, tH: tH2 } = grounded(RWY24);
    const t02 = g2.t0;
    assert.equal(T.groundEvidence(p2, legOf({ air: airAt(RWY24, 2, 600, g2.t0 + 10) }), 0, tH2 + 5), '');
    assert.equal(g2.t0, t02);
  }
  // the receiver hears it again climbing 1,200 ft/min: a go-around; Nearby
  {
    const { p, g, tH } = grounded(RWY24);
    run(p, tH, 30);
    const over = dest(RWY24.thr, RWY24.course, 1.5);
    const q = { lat: over[0], lon: over[1], trk: RWY24.course, gs: 140, alt: 800, vs: 1200, ph: 'keep' };
    assert.equal(T.groundFix(p, q, ENDS), 'climb');
    T.endGround(p, 'climb', tH + 31);
    assert.equal(p.gnd, null);
    assert.equal(p.state, 'nearby');
    assert.equal(T.stateWord(q, p.hist, { ref: REF, ends: ENDS, nowS: tH + 36 }), 'nearby');
    assert.ok(p.hist.goUntil >= tH + 300);
    // so it is not ready for another full landing while it climbs away
    assert.equal(T.groundReady(Object.assign(lander(RWY24, 2.5), { hist: p.hist }), ctxFor(RWY24, { nowS: tH + 60 })), null);
  }
  // other positions: higher than it was handed off by 150 ft is a climb; on its way in (on the final
  // short of the threshold, or over the runway coming down) is timed again, also once the drawn plane
  // is on the runway (groundRefix: never sent back up the final); any other ends it
  {
    const { p, g } = grounded(RWY24, { dkm: 4 });
    const fin = onFinal24(0.3, { alt: 150 });
    assert.equal(T.groundFix(p, Object.assign({}, fin, { alt: g.altAt + 150, vs: 0 }), ENDS), 'climb');
    assert.equal(T.groundFix(p, fin, ENDS), 'final');
    g.s = g.pre + 10;   // the drawn plane is on the runway
    assert.equal(T.groundFix(p, fin, ENDS), 'final', 'timed again, never ignored');
    const past = dest(RWY24.thr, RWY24.course, 0.3);
    assert.equal(T.groundFix(p, { lat: past[0], lon: past[1], trk: RWY24.course, gs: 120, alt: 50, vs: -300, ph: 'arr' }, ENDS), 'final', 'over the runway, coming down: the flare');
    const far = dest(REF, 300, 6);
    assert.equal(T.groundFix(p, { lat: far[0], lon: far[1], trk: 120, gs: 200, alt: 1500, vs: -500, ph: 'arr' }, ENDS), 'climb', 'up at 1,500 ft: it is not on the ground');
    assert.equal(T.groundFix(p, { lat: far[0], lon: far[1], trk: 120, gs: 200, alt: 800, vs: -500, ph: 'arr' }, ENDS), 'end', 'down at 800 ft, 6 km off its final: still flying');
  }
});

// v24214 review: neighbouring stands. At Moncton BR1 and 5 are 46 m apart, BR1 and BR2 48 m, BR2 and 1A
// 45 m, 1A and 2 33 m: a guard of 60 m from our own stand never let FR24 put a stand mismatch right.
test('FR24 one stand over puts a stand mismatch right (BR1 and 5, BR2 and 1A); half way between two stands, or on its own, it does not', () => {
  const S = GATES.stands;
  const CRJ9 = T.planeSpec({ cs: 'JZA8900', ty: 'CRJ 900', cat: 'A3' }, null);
  const atStand = (spec, gate, ll) => {
    const { p, g, tH } = grounded(RWY24, { spec, row: { gate } });
    const t = run(p, tH, 70);
    const from = g.standRef, was = Object.assign({}, g.pos);
    const said = T.groundEvidence(p, legOf({ gnd: [[ll[0], ll[1], t - 2]] }), 0, t, { taxi: TAXI, gates: GATES });
    return { from, said, g, was, t };
  };
  // the case of the review: a CRJ-900 at gate 3 (the bridge, BR1) that FR24 has parked on stand 5
  for (const [spec, gate, ours, theirs] of [[CRJ9, '3', 'BR1', '5'], [JET, '3', 'BR1', '5'], [JET, '3', 'BR1', 'BR2'], [JET, '1', 'BR2', '1A'],
    [JET, '1', 'BR2', '2'], [DASH8, '3', '5', 'BR1'], [DASH8, '3', '5', '6A'], [DASH8, '1', '1A', '2']]) {
    const { from, said, g, was, t } = atStand(spec, gate, S[theirs]);
    const what = spec.code + ' gate ' + gate + ' on ' + theirs;
    assert.equal(from, ours, what + ': bound for ' + ours);
    assert.ok(mAt(S[ours], S[theirs]) < 60, what + ': within the old 60 m guard');
    assert.equal(said, 'reroute', what);
    assert.equal(g.standRef, theirs, what);
    assert.equal(g.t0, t);
    assert.ok(mAt([g.pos.lat, g.pos.lon], [was.lat, was.lon]) < 1, what + ': the marker is not moved');
    assert.ok(mAt(g.plan.pts[g.plan.pts.length - 1], S[theirs]) < 40, what + ': and the new route ends there');
  }
  // the fix 12 m back from the nose of a CRJ-900 parked on 5 (its antenna is not its nose): still 5
  const b5 = dest(S['5'], S['5'][2] + 180, 0.012);
  assert.equal(atStand(CRJ9, '3', b5).said, 'reroute');
  // on its own stand, 12 m back from the nose (where a parked jet is): no re-route
  const bBR1 = dest(S.BR1, S.BR1[2] + 180, 0.012);
  const own1 = atStand(JET, '3', bBR1);
  assert.notEqual(own1.said, 'reroute');
  assert.equal(own1.g.standRef, 'BR1');
  // half way between BR1 and 5 (23 m from each): not believed either way
  const mid = [(S.BR1[0] + S['5'][0]) / 2, (S.BR1[1] + S['5'][1]) / 2];
  const half = atStand(JET, '3', mid);
  assert.notEqual(half.said, 'reroute');
  assert.equal(half.g.standRef, 'BR1');
  // 1B and 2 are one spot (4 m apart): a plane bound for 2 is never sent to 1B
  const { p, g, tH } = grounded(RWY24, { spec: DASH8, row: { gate: '1' } });
  const t = run(p, tH, 70);
  T.groundEvidence(p, legOf({ gnd: [[S['2'][0], S['2'][1], t - 2]] }), 0, t, { taxi: TAXI, gates: GATES });
  assert.equal(g.standRef, '2');
  assert.notEqual(T.groundEvidence(p, legOf({ gnd: [[S['1B'][0], S['1B'][1], t - 1]] }), 0, t + 1, { taxi: TAXI, gates: GATES }), 'reroute');
  assert.equal(g.standRef, '2');
});

// v24214 review: an FR24 height is the transponder pressure height above sea level, as the receiver
// height is. On a low-pressure day both read hundreds of feet high; Moncton sits at 232 ft.
test('FR24 still on the way in after the model touchdown re-times it on a low-pressure day too; a go-around over the runway still ends it', () => {
  for (const dAlt of [0, 450, 650]) {
    // 100 m short of the threshold on the 3-degree path, read as high as the receiver read it on the final
    {
      const { p, g, tH } = grounded(RWY24, { dAlt });
      const t0 = g.t0;
      assert.equal(T.groundEvidence(p, legOf({ air: airAt(RWY24, 0.1, 300 + 17 + dAlt, g.t0 + 35) }), 0, tH + 40), 'retime', 'short of it, ' + dAlt + ' ft high');
      assert.ok(g.t0 > t0 && !g.endAt);
    }
    // over the runway in the flare, 200 m in
    {
      const { p, g, tH } = grounded(RWY24, { dAlt });
      const over = dest(RWY24.thr, RWY24.course, 0.2);
      assert.equal(T.groundEvidence(p, legOf({ air: [over[0], over[1], 320 + dAlt, g.t0 + 35] }), 0, tH + 40), 'retime', 'the flare, ' + dAlt + ' ft high');
    }
    // climbing away over the runway at 1,500 ft: the go-around, however the weather reads
    {
      const { p, g, tH } = grounded(RWY24, { dAlt });
      const over = dest(RWY24.thr, RWY24.course, 1);
      assert.equal(T.groundEvidence(p, legOf({ air: [over[0], over[1], 1500 + dAlt, g.t0 + 31] }), 0, tH + 5), 'end', 'a go-around, ' + dAlt + ' ft high');
    }
  }
  // the case of the review: over the threshold at field elevation + 400 ft (232 + 400) re-times, never ends
  {
    const { p, g, tH } = grounded(RWY24);
    assert.equal(T.groundEvidence(p, legOf({ air: airAt(RWY24, 0, 632, g.t0 + 35) }), 0, tH + 40), 'retime');
    assert.equal(g.endAt, 0);
  }
  // a Dash 8 heard 6.7 km out at 75 kt (a strong headwind: the model, at 100 kt, touches down early),
  // QNH about 1000 hPa (360 ft high): FR24 100 m short of the threshold re-times it
  {
    const { p, g, tH } = grounded(RWY24, { dkm: 6.7, spec: DASH8, dAlt: 360 });
    assert.equal(T.groundEvidence(p, legOf({ air: airAt(RWY24, 0.1, 300 + 17 + 360, g.t0 + 40) }), 0, tH + 60), 'retime');
    assert.equal(g.endAt, 0);
  }
  // no receiver height to draw the path through: from the threshold, 1,500 ft more
  {
    const { p, g, tH } = grounded(RWY24);
    g.altAt = undefined;
    assert.equal(T.groundEvidence(p, legOf({ air: airAt(RWY24, 0, 1900, g.t0 + 35) }), 0, tH + 40), 'retime');
    const { p: p2, g: g2, tH: tH2 } = grounded(RWY24);
    g2.altAt = undefined;
    assert.equal(T.groundEvidence(p2, legOf({ air: airAt(RWY24, 0, 2100, g2.t0 + 35) }), 0, tH2 + 40), 'end');
  }
});

// v24214 review: an early handoff that the receiver put right ended the ground phase, so the camera
// flew ground, area, final, ground within about 30 s and the plane blended backwards.
test('the receiver hearing it again on its way in times the touchdown again: the plane stays on the ground phase, never jumps or runs back, and the camera stays on it', () => {
  // handed off 4 km out; heard again 5 s later, still on the final
  {
    const { p, g, tH } = grounded(RWY24, { dkm: 4 });
    let t = run(p, tH, 5);
    const s0 = g.s;
    const q = onFinal24(1.5, { alt: 300 + 1.5 * 172 });
    const tq = t - 1;
    assert.equal(T.groundFix(p, q, ENDS), 'final');
    assert.equal(T.groundRefix(p, q, tq), true);
    const as = T.alongSide([q.lat, q.lon], RWY24);
    assert.ok(Math.abs(g.t0 - (tq + (g.tdAlong - as.along) / g.v)) < 1e-6, 'as far ahead as its way to the touchdown point is long');
    assert.ok(p.gnd === g, 'still on the ground phase');
    assert.equal(g.anchor, 'rx');
    assert.equal(g.altAt, q.alt, 'a go-around is measured from this height now');
    assert.equal(g.s, s0, 'the marker is not moved');
    // the camera: the ground shot, before and after, without a move
    const cam = () => ({ lat: g.pos.lat, lon: g.pos.lon, state: 'landing', end: null, d: km(REF, [g.pos.lat, g.pos.lon]), gnd: { left: g.plan.total - g.s, hdg: g.pos.hdg, at: g.start } });
    let st = T.pickShot([cam()], 0, null, VIEW);
    assert.equal(st.kind, 'ground');
    for (let i = 1; i <= 30; i++) {
      const s = g.s;
      t = run(p, t, 1);
      assert.ok(g.s >= s, 'never backwards');
      st = T.pickShot([cam()], i * 1000, st, VIEW);
      assert.equal(st.kind, 'ground', 'the camera stays on it at ' + i + ' s');
      assert.ok(!st.moved || st.zoom > 15, 'no move but a step of the ladder');
    }
  }
  // the drawn plane already on the runway, the receiver still hears it 300 m short: the touchdown
  // later, the plane slowed, never sent back up the final
  {
    const { p, g, tH } = grounded(RWY24);
    let t = tH;
    while (g.s < g.pre + 20) t = run(p, t, 0.2);
    const q = onFinal24(0.3);
    const t0 = g.t0;
    assert.equal(T.groundFix(p, q, ENDS), 'final');
    assert.equal(T.groundRefix(p, q, t), true);
    assert.ok(g.t0 > t0, 'the touchdown is later');
    const s0 = g.s, vm = Math.max(0.8, the('_taxiVAtS')(g.plan, g.s));
    T.groundStep(p, t + 0.1, 0.1);
    assert.ok(g.s >= s0 && g.s - s0 <= 0.35 * vm * 0.1 + 1e-6, 'slowed, never back');
  }
  // a re-time of more than 180 s is not taken (the ground phase then ends, as before); nor one after a re-route
  {
    const { p, g, tH } = grounded(RWY24);
    const t0 = g.t0;
    assert.equal(T.groundRefix(p, onFinal24(0.3), tH + 400), false);
    assert.equal(g.t0, t0);
    const t = run(p, tH, 70);
    T.groundEvidence(p, legOf({ gnd: [[GATES.stands['6A'][0], GATES.stands['6A'][1], t - 2]] }), 0, t, { taxi: TAXI, gates: GATES });
    assert.equal(g.standRef, '6A');
    assert.equal(T.groundRefix(p, onFinal24(0.3), t), false);
  }
  // a position no newer than the one that last timed it says nothing new (and does not end it)
  {
    const { p, g } = grounded(RWY24);
    const t0 = g.t0;
    assert.equal(T.groundRefix(p, onFinal24(1), g.anchorAt - 1), true);
    assert.equal(g.t0, t0);
    assert.equal(g.anchor, 'model');
  }
});

// v24214 review: the ghost landing. The state word keeps Landing (and its runway end) one answer after
// a plane leaves its final, and every receiver position after the handoff but a climb was ignored.
test('no full landing for a plane that left its final; after the handoff, a position anywhere but on its way in ends it at once', () => {
  // AC648 at gate 3: heard on the 24 final at 6.0, 5.6 and 5.2 km, then 2 km to the side of the threshold at
  // 1,100 ft, level, turning away to circle
  const hist = { sawArr: true };
  const ctx = (s) => ({ ref: REF, ends: ENDS, nowS: NOW + s });
  [6.0, 5.6, 5.2].forEach((d, i) => T.stateWord(onFinal24(d), hist, ctx(i * 5)));
  const side = dest(RWY24.thr, RWY24.course + 90, 2);
  const off = { lat: side[0], lon: side[1], trk: RWY24.course + 60, gs: 140, alt: 1100, vs: 0, ph: 'arr' };
  assert.equal(T.stateWord(off, hist, ctx(15)), 'landing', 'the word lags one answer');
  assert.equal(hist.end.key, RWY24.key);
  const p = lander(RWY24, 5.2, { hist });
  Object.assign(p.fix, { lat: off.lat, lon: off.lon, trk: off.trk, alt: off.alt, vs: off.vs });
  assert.equal(T.groundReady(p, ctxFor(RWY24, { leg: legOf({ air: airAt(RWY24, 6, 1300, NOW - 20) }) })), null, 'off its final: no full landing');
  // a slow go-around over the runway at 600 ft, climbing 400 ft/min (the route keeps it): none either
  const over = dest(RWY24.thr, RWY24.course, 0.5);
  const ga = lander(RWY24, 2.5);
  Object.assign(ga.fix, { lat: over[0], lon: over[1], alt: 600, vs: 400 });
  assert.equal(T.groundReady(ga, ctxFor(RWY24)), null, 'a slow go-around');
  // nor one climbing 300 ft/min on the final itself
  const up = lander(RWY24, 2.5);
  up.fix.vs = 300;
  assert.equal(T.groundReady(up, ctxFor(RWY24)), null, 'climbing 300 ft/min');
  // handed off at 5.2 km after all (a reception gap): then heard circling at 1,050 ft, every 5 s
  const { p: q } = grounded(RWY24, { dkm: 5.2 });
  for (let i = 0; i < 6; i++) {
    const c = dest(RWY24.thr, RWY24.course + 90 + i * 20, 2);
    assert.equal(T.groundFix(q, { lat: c[0], lon: c[1], trk: RWY24.course + 90 + i * 30, gs: 140, alt: 1050, vs: 0, ph: 'arr' }, ENDS), 'end', 'circling, position ' + i);
  }
  // on the final of another runway end, at 900 ft
  for (const e of ENDS.filter((x) => x.key !== RWY24.key)) {
    const f = dest(e.thr, e.course + 180, 3);
    assert.equal(T.groundFix(q, { lat: f[0], lon: f[1], trk: e.course, gs: 140, alt: 900, vs: -500, ph: 'arr' }, ENDS), 'end', 'the final of ' + e.key);
  }
  // broken off 1.5 km out, turning away at 1,000 ft
  const b = dest(RWY24.thr, RWY24.course + 180, 1.5);
  assert.equal(T.groundFix(q, { lat: b[0], lon: b[1], trk: RWY24.course + 30, gs: 140, alt: 1000, vs: 0, ph: 'arr' }, ENDS), 'end');
  // climbing 300 to 500 ft/min anywhere: a go-around
  for (const vs of [300, 400, 500]) assert.equal(T.groundFix(q, onFinal24(1, { vs }), ENDS), 'climb', vs + ' ft/min');
  // ended: off the ground at once, and the word of the position it was heard at, not Landing one answer more
  T.endGround(q, 'end', NOW + 60);
  assert.equal(q.gnd, null);
  assert.equal(q.landing, null);
  assert.equal(T.stateWord(off, q.hist, ctx(60)), 'arriving');
});

// ── a real evening, replayed ──────────────────────────────────────────────
// tests/fixtures/traffic/yqm-approach-1210.tsv: the last three minutes the receiver heard of two
// arrivals on the 24 final, written as distance and bearing from the airport (as
// yqm-approach-1207.tsv for the route replay). JZA7994 was last heard at 625 ft, 3.37 km from the
// airport reference (1.6 km short of the threshold); VAL791 at 550 ft, 2.7 km from it, then once
// more 16 s later at 350 ft, 1.85 km from it (80 m short of the threshold). Neither had an FR24 leg. Each position is given to the screen at its own time, as the route would, and the screen
// runs a frame every 0.1 s between them: the landing path, the handoff at its fade, the ground phase
// (a receiver position after the handoff timed again or ending it, as onAnswer does).
function approach1210() {
  const rows = fs.readFileSync(path.join(__dirname, 'fixtures', 'traffic', 'yqm-approach-1210.tsv'), 'utf8').trim().split('\n');
  assert.deepEqual(rows[0].split('\t'), ['time', 'flight', 'alt_ft', 'km_from_YQM', 'bearing_from_YQM', 'track', 'vs_fpm']);
  const by = {};
  for (const l of rows.slice(1)) {
    const c = l.split('\t');
    const [h, m, s] = c[0].split(':').map(Number);
    const ll = dest(REF, +c[4], +c[3]);
    (by[c[1]] = by[c[1]] || []).push({ t: NOW + h * 3600 + m * 60 + s, lat: ll[0], lon: ll[1], alt: +c[2], trk: +c[5], vs: +c[6] });
  }
  // the speed its own positions give over the last 20 s (the recording has none)
  for (const f of Object.keys(by)) {
    by[f].forEach((r, i) => {
      const back = by[f].slice(0, i).reverse().find((x) => r.t - x.t >= 20);
      if (back) r.gs = km([back.lat, back.lon], [r.lat, r.lon]) / (r.t - back.t) * 3600 / 1.852;
    });
  }
  return by;
}
function replay(rows, o) {
  const hist = {};
  let p = null, i = 0, t = rows[0].t;
  const seen = { handoff: 0, touchdown: 0, rolledOut: 0, parked: 0, faded: 0, dropped: 0, refix: 0, ended: '', maxAlong: -Infinity };
  const dt = 0.1;
  while (t < rows[rows.length - 1].t + 600) {
    while (i < rows.length && rows[i].t <= t) {
      const r = rows[i++];
      const q = { lat: r.lat, lon: r.lon, trk: r.trk, gs: r.gs, alt: r.alt, vs: r.vs, ph: 'arr' };
      const fix = Object.assign({}, q, { t: r.t });
      if (!p) p = { id: 'c0ffee', fix, q, hist, state: '', landing: null, match: o.match, spec: o.spec, gnd: null, gndReady: null, drawn: null, out: 0 };
      else if (p.fix.lat === q.lat && p.fix.lon === q.lon) continue;   // the same position again (onAnswer)
      else if (p.gnd) {
        const gf = T.groundFix(p, q);
        if (gf === 'final' && T.groundRefix(p, q, r.t)) { p.fix = fix; seen.refix++; continue; }
        seen.ended = gf;
        T.endGround(p, gf, r.t);
      }
      p.fix = fix;
      p.state = T.stateWord(q, hist, { ref: REF, ends: ENDS, nowS: r.t });
      p.landing = p.state === 'landing' ? (hist.end || null) : null;
      p.gndReady = p.landing && !p.gnd ? T.groundReady(p, { ap: 'YQM', ref: REF, taxi: TAXI, leg: null, skew: 0, nowS: r.t, demo: false, dj: {} }) : null;
    }
    if (p.gnd) {
      const g = p.gnd;
      const q = T.groundStep(p, t, dt);
      if (t > g.t0 && g.s >= g.pre && !seen.touchdown) seen.touchdown = t;
      // the roll-out: off the runway at its exit, or (the runway only) down to taxi speed where its fade starts
      if (g.s >= g.plan.rollEnd - (g.place ? 0 : 15.5) && !seen.rolledOut) { seen.rolledOut = t; seen.vOut = the('_taxiVAtS')(g.plan, g.s); }
      seen.maxAlong = Math.max(seen.maxAlong, T.alongSide([q.lat, q.lon], g.end).along);
      const gs = T.groundState(g, t);
      if (g.parkedAt && g.place && !seen.parked) seen.parked = t;
      if (t >= gs.outAt) { seen.faded = t; seen.end = g.end; seen.at = [q.lat, q.lon]; seen.place = g.place; break; }
    } else if (p.landing) {
      const lp = T.landingPath(p.fix, p.landing, t);
      if (p.gndReady && p.drawn && t >= lp.fadeStart && t - lp.fadeStart < 15 && T.startGround(p, t)) seen.handoff = t;
      else if (lp.done) { seen.dropped = t; break; }
      else p.drawn = { lat: lp.lat, lon: lp.lon, hdg: lp.hdg, op: lp.op };
    }
    t += dt;
  }
  seen.last = rows[rows.length - 1];
  return seen;
}

test('replay, Dec 10: JZA7994 and VAL791, lost at 625 and 350 ft with no FR24 leg, both touch down and roll out; with a gate to the stand, with none faded on the runway', () => {
  const by = approach1210();
  assert.deepEqual(Object.keys(by).sort(), ['JZA7994', 'VAL791']);
  for (const f of ['JZA7994', 'VAL791']) assert.ok(by[f][by[f].length - 1].t - by[f][0].t <= 180, f + ': the last three minutes');
  const UNKNOWN = T.planeSpec({ cs: 'VAL791', ty: '', cat: 'A2' }, null);
  for (const [f, spec] of [['JZA7994', DASH8], ['VAL791', UNKNOWN]]) {
    // with a gate on the board (gate 3: a turboprop to the walk-out stand 5)
    {
      const s = replay(by[f], { match: { row: rowOf({ flight: 'AC' + f.slice(3), gate: '3' }), kind: 'arr' }, spec });
      assert.ok(s.handoff, f + ' with a gate: handed off with no FR24 leg');
      assert.equal(s.dropped, 0, f + ': never faded before the runway');
      assert.equal(s.ended, '', f + ': the receiver never ended it');
      assert.ok(s.handoff - s.last.t < 30, f + ': handed off within 30 s of its last position');
      assert.ok(s.touchdown > s.handoff, f + ': the touchdown');
      assert.ok(s.rolledOut > s.touchdown, f + ': the roll-out');
      assert.ok(s.parked > s.rolledOut, f + ': taxied to its stand');
      assert.ok(mAt(s.at, GATES.stands['5']) < 40, f + ': at stand 5');
      assert.equal(s.end.key, RWY24.key, f + ': on runway 24');
    }
    // with no flight of the board: the runway only
    {
      const s = replay(by[f], { match: null, spec });
      assert.ok(s.handoff, f + ' unmatched: handed off');
      assert.equal(s.dropped, 0, f + ' unmatched: never faded before the runway');
      assert.equal(s.ended, '', f + ' unmatched: the receiver never ended it');
      assert.ok(s.touchdown > s.handoff, f + ' unmatched: the touchdown');
      assert.ok(s.rolledOut > s.touchdown, f + ' unmatched: the roll-out');
      assert.ok(s.vOut < 11, f + ' unmatched: at taxi speed');
      assert.equal(s.parked, 0, f + ' unmatched: no stand');
      assert.equal(s.place, null);
      const as = T.alongSide(s.at, RWY24);
      assert.ok(as.side < ON_RW_SIDE_M && as.along > 450 && as.along < mAt(RWY24.thr, RWY24.far) - 60, f + ' unmatched: faded on the runway, ' + as.along.toFixed(0) + ' m down it');
      assert.ok(s.maxAlong <= as.along + 1, f + ' unmatched: never past where it faded');
      assert.ok(s.faded - s.touchdown < 60, f + ' unmatched: gone within a minute of the touchdown');
    }
  }
  // VAL791 heard once more after its handoff, 16 s after the position before (350 ft, 1.85 km out):
  // the touchdown timed again, the plane kept on the ground
  const v = replay(by.VAL791, { match: null, spec: UNKNOWN });
  assert.ok(v.handoff < v.last.t, 'VAL791 handed off before its last position');
  assert.equal(v.refix, 1, 'VAL791 timed again by it');
  // FR24 watched neither leg: until v24214 that was no full landing, and both faded before the runway
  for (const f of ['JZA7994', 'VAL791']) {
    const last = by[f][by[f].length - 1];
    assert.equal(T.landWatch(null, last.t, 0, last.t, REF), false, f);
  }
});

test('the landings asked for: the arrivals on the ground first, then landing, then arriving within 30 km; at most two, no departure', () => {
  const pl = (f, state, dkm, gnd, kind) => {
    const at = dest(REF, 60, dkm);
    return { match: { row: rowOf({ flight: f }), kind: kind || 'arr' }, state, drawn: { lat: at[0], lon: at[1] }, gnd: gnd ? { start: gnd } : null };
  };
  assert.deepEqual(plain(T.landFlights([pl('AC8900', 'arriving', 20), pl('PD2293', 'landing', 5), pl('AC1986', 'landed', 1, 100)], REF)), ['AC1986', 'PD2293']);
  assert.deepEqual(plain(T.landFlights([pl('AC8900', 'arriving', 20), pl('WS3500', 'arriving', 12)], REF)), ['WS3500', 'AC8900']);
  assert.deepEqual(plain(T.landFlights([pl('AC8900', 'arriving', 31), pl('WS3500', 'departing', 2, null, 'dep'), pl('PD2380', 'nearby', 3)], REF)), []);
  assert.deepEqual(plain(T.landFlights([pl('AC 1986', 'landing', 3), pl('AC1986', 'landing', 4)], REF)), ['AC1986'], 'each once');
  assert.deepEqual(plain(T.landFlights([{ match: null, state: 'landing', drawn: { lat: REF[0], lon: REF[1] } }], REF)), []);
  // FR24 watching: an airborne fix within 15 nm no more than 300 s before the receiver position, or a touchdown in the last 10 minutes
  assert.equal(T.landWatch(legOf({ air: airAt(RWY24, 8, 2600, NOW - 300) }), NOW, 0, NOW, REF), true);
  assert.equal(T.landWatch(legOf({ air: airAt(RWY24, 8, 2600, NOW - 301) }), NOW, 0, NOW, REF), false);
  assert.equal(T.landWatch(legOf({ air: airAt(RWY24, 8, 2600, NOW - 250) }), NOW, 60, NOW, REF), false, 'the Worker clock a minute ahead: 310 s before');
  assert.equal(T.landWatch(legOf({ air: airAt(RWY24, 8, 2600, NOW - 350) }), NOW, -60, NOW, REF), true, 'the Worker clock a minute behind: 290 s before');
  assert.equal(T.landWatch(legOf({ air: airAt(RWY24, 30, 9000, NOW - 10) }), NOW, 0, NOW, REF), false, 'over 15 nm out');
  assert.equal(T.landWatch(legOf({ dn: NOW - 600 }), NOW, 0, NOW, REF), true);
  assert.equal(T.landWatch(legOf({ dn: NOW - 601 }), NOW, 0, NOW, REF), false);
  assert.equal(T.landWatch(null, NOW, 0, NOW, REF), false);
});

test('the camera on the ground: on the plane at once, 15, 16 under 700 m, 17 under 220 m; before any final; the airport photo again as it fades', () => {
  const at = dest(REF, 300, 0.6);
  const gp = (left, o) => Object.assign({ lat: at[0], lon: at[1], state: 'landed', end: null, d: 0.6, gnd: { left, hdg: 300, at: 100 } }, o || {});
  let st = T.pickShot([gp(2000)], 0, null, VIEW);
  assert.equal(st.kind, 'ground');
  assert.equal(st.zoom, 15);
  assert.equal(st.moved, true, 'at once');
  assert.deepEqual(plain(st.follow), plain({ ll: at, hdg: 300 }));
  st = T.pickShot([gp(1500, { lat: at[0] + 0.001 })], 500, st, VIEW);
  assert.equal(st.moved, false, 'the follow owns the centre');
  assert.equal(st.follow.ll[0], at[0] + 0.001);
  st = T.pickShot([gp(699)], 1000, st, VIEW);
  assert.equal(st.zoom, 16);
  assert.equal(st.moved, true);
  st = T.pickShot([gp(219)], 1500, st, VIEW);
  assert.equal(st.zoom, 17);
  assert.equal(st.moved, true);
  // a plane landing on a final as well: the ground first, however long
  const fin = onFinal24(4);
  const finPl = { lat: fin.lat, lon: fin.lon, state: 'landing', end: RWY24, d: km(REF, [fin.lat, fin.lon]) };
  let st2 = T.pickShot([finPl], 0, null, VIEW);
  st2 = T.pickShot([finPl, gp(1000)], 5000, st2, VIEW);
  assert.equal(st2.kind, 'ground');
  st2 = T.pickShot([finPl, gp(900)], 30000, st2, VIEW);
  assert.equal(st2.kind, 'ground', 'not the final');
  // two on the ground: the one handed off first
  const other = dest(REF, 200, 1);
  st2 = T.pickShot([finPl, gp(500, { lat: other[0], lon: other[1], gnd: { left: 500, hdg: 10, at: 200 } }), gp(1000)], 31000, st2, VIEW);
  assert.deepEqual(plain(st2.follow), plain({ ll: at, hdg: 300 }));
  // it fades: the airport photo at once
  st = T.pickShot([], 2000, st, VIEW);
  assert.equal(st.kind, 'idle');
  assert.equal(st.zoom, 15);
  assert.equal(st.moved, true);
  assert.equal(st.follow, null);
  // the final (its plane landing for more than 4 s) comes back at once when the ground plane is gone
  st2 = T.pickShot([finPl], 32000, st2, VIEW);
  assert.equal(st2.kind, 'final');
  assert.equal(st2.moved, true);
});
