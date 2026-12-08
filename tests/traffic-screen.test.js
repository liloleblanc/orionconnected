'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// THE AIR TRAFFIC SCREEN (traffic.html, js/traffic.js): the pure parts.
//
// The screen draws the planes the airport receiver hears around the airport
// (the route is tested in tests/traffic-route.test.js). Here: the type and the
// size of its picture, the carry along the track (at most 25 s, then faded),
// the landing (carried down the runway course and faded before the runway:
// never drawn on the ground), the state words, the camera, the pace, which
// flight of the board a plane is, and what the screen calls it (never a bare
// code, never a registration).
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
