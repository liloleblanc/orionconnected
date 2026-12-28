'use strict';

// WHY THIS EXISTS
//
// v24302. Moncton's AC7754 on 2026-12-26 landed at 18:23, four minutes ahead of
// the airport's "Early at 6:27 PM", and the arrivals list went on saying Early:
// our own touchdown (tests/live-landed.test.js) is noted only for an arrival a
// gate screen follows on Flightradar24, and gate 4 still kept its own flight,
// AC7897, which the airport called Departed at 18:16 and which took off at
// 18:28. The home receiver hears every arrival down its final, so the site
// Worker (THE LANDINGS in workers/home-planes.js) now marks it, hands it out
// 100 s after the touchdown, and the proxy gives it to its row
// (yqmFoldLandings in workers/fids-proxy.js). This file replays that evening
// through the real modules and checks every refusal: a go-around, a plane the
// board does not expect, a receiver gone quiet, the wrong row.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ROOT = path.resolve(__dirname, '..');
const MODULE = fs.readFileSync(path.join(ROOT, 'workers', 'home-planes.js'), 'utf8');
const SHA = '2bfdb52a84cdc8ab09aa45678873b3164b5f817ebc497ffa3aa9493fc558b7c5';
// Not the push key: a stand-in the digest stub maps to the pinned hash (as in
// tests/home-planes-map.test.js), so the real comparison runs.
const STAND_IN = 'stand-in-for-the-push-key';
const AUTH = 'Bearer ' + STAND_IN;

let mod = null;
async function hp() {
  if (!mod) mod = await import(pathToFileURL(path.join(ROOT, 'workers', 'home-planes.js')).href);
  return mod;
}

// ── fakes: R2 (with its reads counted), the clock, the key ────────────────
function r2() {
  const store = new Map();
  const writes = [];
  const reads = [];
  const bytes = (v) => (typeof v === 'string' ? new TextEncoder().encode(v) : new Uint8Array(v));
  const meta = (k, o) => ({ key: k, size: o.bytes.byteLength, uploaded: o.uploaded, httpMetadata: o.httpMetadata });
  return {
    store, writes, reads,
    async put(k, v, opts) {
      const o = { bytes: bytes(v), uploaded: new Date(Date.now()), httpMetadata: (opts && opts.httpMetadata) || {} };
      store.set(k, o);
      writes.push(k);
      return meta(k, o);
    },
    async get(k) {
      reads.push(k);
      const o = store.get(k);
      return o ? Object.assign(meta(k, o), { body: new Response(o.bytes.slice()).body }) : null;
    },
    async head(k) {
      const o = store.get(k);
      return o ? meta(k, o) : null;
    },
    async delete(keys) {
      for (const k of [].concat(keys)) store.delete(k);
    },
    text: (k) => (store.has(k) ? new TextDecoder().decode(store.get(k).bytes) : null),
    json: (k) => (store.has(k) ? JSON.parse(new TextDecoder().decode(store.get(k).bytes)) : null),
  };
}
function setup() {
  const bucket = r2();
  return { env: { FIDS_PRIVATE: bucket }, bucket, ctx: { waitUntil() {} } };
}

const CLOCK = { t: 0 };
async function onClock(start, fn) {
  const real = Date.now;
  CLOCK.t = start;
  Date.now = () => CLOCK.t;
  try {
    return await fn();
  } finally {
    Date.now = real;
  }
}
async function withStandIn(fn) {
  const subtle = crypto.subtle;
  const real = subtle.digest;
  subtle.digest = async function (alg, data) {
    if (Buffer.from(data).toString('utf8') === STAND_IN) return Uint8Array.from(Buffer.from(SHA, 'hex')).buffer;
    return real.call(subtle, alg, data);
  };
  try {
    return await fn();
  } finally {
    delete subtle.digest;
  }
}

// Moncton wall clock on AST (UTC-4) as an instant.
const T = (d, hh, mm, ss) => Date.UTC(2026, 11, d, hh + 4, mm, ss || 0);
const S = (ms) => ms / 1000;

// A point at d km and bearing b (degrees) from the airport reference point.
const ARP = { lat: 46.1122, lon: -64.6786 };
function at(dKm, brg) {
  const R = 6371.0, r = Math.PI / 180, dr = dKm / R;
  const la1 = ARP.lat * r, lo1 = ARP.lon * r, b = brg * r;
  const la2 = Math.asin(Math.sin(la1) * Math.cos(dr) + Math.cos(la1) * Math.sin(dr) * Math.cos(b));
  const lo2 = lo1 + Math.atan2(Math.sin(b) * Math.sin(dr) * Math.cos(la1), Math.cos(dr) - Math.sin(la1) * Math.sin(la2));
  return { lat: Math.round(la2 / r * 1e5) / 1e5, lon: Math.round(lo2 / r * 1e5) / 1e5 };
}


const BOARD = 'https://fids.orionconnected.com';
let prox = null;
async function px() {
  if (!prox) prox = await import(pathToFileURL(path.join(ROOT, 'workers', 'fids-proxy.js')).href);
  return prox;
}
const snap = (aircraft, nowMs) => ({ now: S(nowMs === undefined ? Date.now() : nowMs), receiver: 'on', heard: aircraft.length, aircraft });
async function push(env, ctx, aircraft, over) {
  const m = await hp();
  const r = await withStandIn(() => m.homePlanes(new Request('https://fids.example.workers.dev/rx/push', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: AUTH }, body: JSON.stringify(Object.assign(snap(aircraft), over || {})),
  }), env, ctx));
  assert.ok(r.status < 300, 'the push is taken');
}
async function notes(env, ctx) {
  const m = await hp();
  const r = await m.homePlanes(new Request(BOARD + '/traffic/YQM/takeoffs'), env, ctx);
  assert.equal(r.status, 200);
  return r.json();
}

// PVL7754 on its final to 24 as the PC pushes it: km out, height, and what a case overrides.
const FROM = ['YOW', 'YQM', 'b'];
const pal = (km, ft, o) => Object.assign({ hex: 'c0a1b3', flight: 'PVL7754', gs: 130, seen_pos: 0, category: 'A2', track: 223,
  baro_rate: -640, alt_baro: ft, rt: FROM }, at(km, 43), o || {});
// the evening, second by second as pushed: [hh, mm, ss, km, ft]
const FINAL = [[18, 19, 0, 10, 1675], [18, 20, 0, 7, 1100], [18, 21, 0, 3.8, 475]];
const DOWN = S(T(26, 18, 21, 0)) + Math.round(2.5 * 1000 / (130 * 0.514444));   // 2.5 km more at 130 kt: 18:21:37
async function flyIn(env, ctx, list) {
  for (const [h, m, s, km, ft, o] of list || FINAL) {
    CLOCK.t = T(26, h, m, s);
    await push(env, ctx, [pal(km, ft, o)]);
  }
}
const quietPush = async (env, ctx, h, m, s) => { CLOCK.t = T(26, h, m, s); await push(env, ctx, []); };

// cyqm.ca's own row of that evening (localTimestamp: the Moncton wall clock written as UTC)
const WALL = (h, m) => Date.UTC(2026, 11, 26, h, m) / 1000;
const ROW = (o) => Object.assign({ flightId: 'AC7754', flightNumber: '7754', airlineName: 'Air Canada', airlineCode: 'AC', airportCity: 'Ottawa',
  airportCode: 'YOW', localTimestamp: WALL(18, 39), scheduledTime: '6:39 PM', terminal: '', gate: '4', status: 'Early at 6:27 PM', actualTime: '6:27 PM' }, o || {});

test('the evening of AC7754: heard to 3.8 km, silent, and 100 s after its touchdown the note is {PVL7754, YOW, 18:21:37}', async () => {
  const { env, bucket, ctx } = setup();
  await onClock(T(26, 18, 18, 0), async () => {
    await flyIn(env, ctx);
    const doc = bucket.json('rx/takeoffs.json');
    assert.deepEqual(doc.downs, [{ cs: 'PVL7754', from: 'YOW', t: S(T(26, 18, 21, 0)), alt: 475, d: 3.8, dn: DOWN }], 'the newest fix of the final, and its touchdown');
    await quietPush(env, ctx, 18, 22, 30);
    assert.deepEqual((await notes(env, ctx)).landings, [], '53 s after the touchdown: not yet');
    await quietPush(env, ctx, 18, 23, 20);
    const j = await notes(env, ctx);
    assert.deepEqual(j.landings, [{ cs: 'PVL7754', from: 'YOW', dn: DOWN }], 'said, with nothing of where it was');
    assert.deepEqual(j.takeoffs, []);
    CLOCK.t = T(26, 22, 30, 0);
    await push(env, ctx, []);
    assert.deepEqual((await notes(env, ctx)).landings, [], 'served for 4 hours');
  });
});

test('a receiver gone quiet says nothing: no push since the touchdown, no landing; the next push gives it', async () => {
  const { env, ctx } = setup();
  await onClock(T(26, 18, 18, 0), async () => {
    await flyIn(env, ctx);
    CLOCK.t = T(26, 18, 40, 0);
    assert.deepEqual((await notes(env, ctx)).landings, []);
    await quietPush(env, ctx, 18, 41, 0);
    assert.deepEqual((await notes(env, ctx)).landings.map((n) => n.cs), ['PVL7754']);
  });
});

test('nor does a receiver that is off while its PC still pushes, or a PC whose clock is wrong', async () => {
  for (const [label, over] of [['off', () => ({ receiver: 'off' })], ['a clock 90 s ahead', () => ({ now: S(Date.now()) + 90 })]]) {
    const { env, ctx } = setup();
    await onClock(T(26, 18, 18, 0), async () => {
      await flyIn(env, ctx);
      for (const [m, s] of [[21, 30], [22, 0], [22, 30], [23, 0], [23, 20]]) { CLOCK.t = T(26, 18, m, s); await push(env, ctx, [], over()); }
      CLOCK.t = T(26, 18, 23, 30);
      assert.deepEqual((await notes(env, ctx)).landings, [], label);
      await quietPush(env, ctx, 18, 24, 10);
      assert.equal((await notes(env, ctx)).landings.length, 1, label + ': back on, and the plane is not in the air');
    });
  }
});

// A circuit flown low with the board route on it: a downwind leg 4.5 km abeam
// of the field, base 15 km out, then the final. [minute, second, km, bearing,
// ft, track, rate] of what the receiver hears.
test('a low downwind leg is no landing: marked or not, a plane heard flying on is not down; its real final is', async () => {
  const legs = [
    [0, 0, 8.6, 250, 1900, 43, -120], [0, 30, 6.4, 265, 1900, 43, 0], [1, 0, 4.9, 290, 1900, 43, 0], [1, 30, 4.6, 320, 1900, 43, -100],
    [2, 0, 5.8, 345, 1900, 43, -100], [2, 30, 7.7, 0, 1900, 43, -100], [3, 0, 9.7, 8, 1900, 43, 0], [3, 30, 11.8, 14, 1900, 43, 0],
    [4, 0, 14, 18, 1900, 43, 0], [4, 30, 15.5, 25, 1900, 133, 0], [5, 0, 15.1, 35, 1900, 178, -300], [5, 30, 13, 42, 1900, 223, -300],
    [6, 0, 10.6, 43, 1700, 223, -600], [6, 30, 8.4, 43, 1350, 223, -600], [7, 0, 6.2, 43, 1000, 223, -600], [7, 30, 4, 43, 650, 223, -600],
  ];
  const { env, ctx } = setup();
  await onClock(T(26, 18, 0, 0), async () => {
    for (const [m, s, km, brg, ft, track, vs] of legs) {
      CLOCK.t = T(26, 18, m, s);
      await push(env, ctx, [pal(km, ft, Object.assign({ track, baro_rate: vs, gs: 150 }, at(km, brg)))]);
      assert.deepEqual((await notes(env, ctx)).landings, [], `${m}:${s} in the air`);
    }
    for (const [m, s] of [[8, 0], [8, 30], [9, 0], [9, 30], [10, 0], [10, 30]]) await quietPush(env, ctx, 18, m, s);
    const l = (await notes(env, ctx)).landings;
    assert.equal(l.length, 1);
    assert.ok(l[0].dn > S(T(26, 18, 7, 45)) && l[0].dn < S(T(26, 18, 8, 45)), 'the landing of its final');
  });
});

test('a mark is dropped by the next fix that is not a final, with or without a route: level, farther out, or late in the air', async () => {
  const m = await hp();
  const t0 = T(26, 18, 21, 0);
  const one = (list) => {
    let doc = null;
    for (const [dt, p] of list) doc = m.rxTakeoffJudge(snap([p], t0 + dt * 1000), t0 + dt * 1000, doc, 'YQM').doc;
    return doc.downs.length;
  };
  const mark = [0, pal(6, 1000)];
  assert.equal(one([mark]), 1, 'the control');
  assert.equal(one([mark, [30, pal(4, 650, { rt: undefined })]]), 1, 'the route gone on the final: still coming down');
  for (const [label, dt, p] of [
    ['level', 30, pal(4.5, 1000, { baro_rate: 0 })],
    ['farther out', 30, pal(7.5, 1000, { rt: undefined })],
    ['past 9 km, level, no route', 60, pal(11, 1100, { rt: undefined, baro_rate: 0 })],
    ['still flying a minute after its touchdown', 160, pal(5, 900, { rt: undefined })],
  ]) assert.equal(one([mark, [dt, p]]), 0, label);
  assert.equal(one([[0, pal(6, 1000, { track: 43 })]]), 0, 'sinking, but flying away from the field: never marked');
});

test('a go-around never lands: heard climbing, or higher than its mark, the mark goes; its next approach makes the note', async () => {
  for (const [label, back] of [
    ['climbing with its route', [18, 23, 0, 3, 1500, { baro_rate: 1500, track: 223 }]],
    ['climbing, the route gone', [18, 23, 0, 3, 1500, { baro_rate: 1500, track: 223, rt: undefined }]],
    ['level and higher', [18, 23, 10, 6, 2500, { baro_rate: 0, track: 40 }]],
  ]) {
    const { env, bucket, ctx } = setup();
    await onClock(T(26, 18, 18, 0), async () => {
      await flyIn(env, ctx);
      await flyIn(env, ctx, [back]);
      assert.deepEqual(bucket.json('rx/takeoffs.json').downs, [], label);
      await quietPush(env, ctx, 18, 30, 0);
      assert.deepEqual((await notes(env, ctx)).landings, [], label);
      await flyIn(env, ctx, [[18, 36, 0, 8, 1500], [18, 37, 0, 4, 600]]);
      await quietPush(env, ctx, 18, 40, 0);
      const l = (await notes(env, ctx)).landings;
      assert.equal(l.length, 1, label + ': the second approach');
      assert.ok(l[0].dn > S(T(26, 18, 37, 0)), label);
    });
  }
});

test('refused: a plane the board does not expect here, a departure, one passing high or far, on the ground, MLAT, a private owner', async () => {
  const m = await hp();
  const now = T(26, 18, 21, 0);
  const downs = (p) => m.rxTakeoffJudge(snap([p], now), now, null, 'YQM').doc.downs;
  assert.equal(downs(pal(3.8, 475)).length, 1, 'the control');
  for (const [label, p] of [
    ['no route', pal(3.8, 475, { rt: undefined })],
    ['the usual route of its number, not the board', pal(3.8, 475, { rt: ['YOW', 'YQM', 'r'] })],
    ['a departure', pal(3.8, 475, { rt: ['YQM', 'YOW', 'b'], baro_rate: 1500 })],
    ['climbing', pal(3.8, 475, { baro_rate: 400 })],
    ['10 km out', pal(10, 1500)],
    ['2,400 ft over the field', pal(3, 2400)],
    ['on the ground', pal(1, 'ground')],
    ['an old fix', pal(3.8, 475, { seen_pos: 45 })],
    ['MLAT', pal(3.8, 475, { mlat: ['lat', 'lon'] })],
    ['a private plane', pal(3.8, 475, { flight: 'CGABC' })],
  ]) assert.deepEqual(downs(p), [], label);
});

test('a through flight: PVL923 lands, stands and leaves under one callsign; its climb out half an hour later keeps the landing', async () => {
  const { env, bucket, ctx } = setup();
  await onClock(T(26, 11, 0, 0), async () => {
    await flyIn(env, ctx, [[11, 0, 0, 6, 1000, { flight: 'PVL923', rt: ['YDF', 'YQM', 'b'] }], [11, 1, 0, 3, 500, { flight: 'PVL923', rt: ['YDF', 'YQM', 'b'] }]]);
    await flyIn(env, ctx, [[11, 31, 0, 3, 1500, { flight: 'PVL923', baro_rate: 1500, rt: ['YQM', 'YYY', 'b'] }]]);
    assert.deepEqual(bucket.json('rx/takeoffs.json').downs.map((n) => n.cs), ['PVL923']);
    assert.deepEqual((await notes(env, ctx)).landings.map((n) => [n.cs, n.from]), [['PVL923', 'YDF']]);
  });
});

test('the row: AC7754 "Early at 6:27 PM" takes the landing of PVL7754 and every screen reads Landed at 6:21', async () => {
  const W = await px();
  const note = { cs: 'PVL7754', from: 'YOW', dn: DOWN };
  const rows = [ROW({ flightId: 'AC7894', flightNumber: '7894', airportCode: 'YUL', localTimestamp: WALL(17, 37), scheduledTime: '5:37 PM', status: 'Arrived', actualTime: '5:37 PM' }), ROW()];
  const out = W.yqmFoldLandings(rows, [note]);
  assert.equal(out[0], rows[0], 'no other row is touched');
  assert.deepEqual(out[1].liveDown, { w: DOWN - 4 * 3600, t: DOWN, up: null, st: 0, by: 'rx' });
  assert.equal(rows[1].liveDown, undefined, 'the airport row itself is not written on');
  const seen = W.yqmToAdbFlight(out[1], 'Arrival');
  assert.equal(seen.status, 'landed');
  assert.match(String(seen.arrival.revisedTime.local), /18:21/);
  assert.notEqual(W.yqmToAdbFlight(ROW(), 'Arrival').status, 'landed', 'without the note: as the airport says');
  // the Jazz short callsign
  assert.ok(W.yqmFoldLandings([ROW({ flightId: 'AC7994', flightNumber: '7994', airportCode: 'YUL' })], [{ cs: 'JZA994', from: 'YUL', dn: DOWN }])[0].liveDown);
});

test('the row refuses: another city, another number, too early or late, cancelled, remembered, or a touchdown of its own', async () => {
  const W = await px();
  const note = (o) => Object.assign({ cs: 'PVL7754', from: 'YOW', dn: DOWN }, o || {});
  const one = (r, n) => W.yqmFoldLandings([r], [n])[0];
  for (const [label, r, n] of [
    ['another city', ROW({ airportCode: 'YYZ' }), note()],
    ['another number', ROW(), note({ cs: 'PVL7756' })],
    ['two hours early', ROW(), note({ dn: DOWN - 2 * 3600 })],
    ['four hours late', ROW(), note({ dn: DOWN + 4 * 3600 })],
    ['cancelled', ROW({ status: 'Cancelled' }), note()],
    ['remembered', ROW({ remembered: true }), note()],
    ['a touchdown of another landing', ROW({ liveDown: { w: DOWN - 4 * 3600 - 3600, t: DOWN - 3600, up: null, st: 1, by: 'fr24' } }), note()],
    ['the same one, seen earlier by a screen', ROW({ liveDown: { w: DOWN - 4 * 3600 - 20, t: DOWN - 20, up: null, st: 1, by: 'fr24' } }), note()],
    ['not a note', ROW(), { cs: 'PVL7754', dn: DOWN }],
  ]) assert.equal(one(r, n), r, label);
  // tomorrow's flight of the same number is another row: the landing goes to today's only
  const two = W.yqmFoldLandings([ROW(), ROW({ localTimestamp: WALL(18, 39) + 86400 })], [note()]);
  assert.ok(two[0].liveDown); assert.equal(two[1].liveDown, undefined);
});

test('one landing, one time: a followed touchdown that came later takes the earlier minute and keeps its stand', async () => {
  const W = await px();
  const wall = (t) => t - 4 * 3600;
  const ld = { w: wall(DOWN + 153), t: DOWN + 153, up: wall(DOWN + 100), st: 1, by: 'fr24' };
  const rows = [ROW({ liveDown: ld }), ROW({ localTimestamp: WALL(18, 39) - 3600 })];
  const out = W.yqmFoldLandings(rows, [{ cs: 'PVL7754', from: 'YOW', dn: DOWN }]);
  assert.deepEqual(out[0].liveDown, { w: wall(DOWN), t: DOWN, up: null, st: 1, by: 'fr24' });
  assert.equal(out[1].liveDown, undefined, 'and the landing is not free for another row');
});

test('the brain: old landings it could not read at its start are not news; a new one is', async () => {
  const W = await px();
  const real = globalThis.fetch;
  const now = Date.now(), wall = W.yqmMonctonWallS(now), min = 60;
  const clock = (s) => { const d = new Date(s * 1000), h = d.getUTCHours(); return (h % 12 || 12) + ':' + String(d.getUTCMinutes()).padStart(2, '0') + (h >= 12 ? ' PM' : ' AM'); };
  const at = (ago, n, o) => { const t = wall - ago * min; return ROW(Object.assign({ flightId: 'AC' + n, flightNumber: String(n), localTimestamp: t - (t % 60), scheduledTime: clock(t), status: 'Arrived', actualTime: clock(t) }, o || {})); };
  const rows = [at(120, 7754), at(60, 7756), at(0, 7758, { status: 'OnTime' })];
  const old = [{ cs: 'PVL7754', from: 'YOW', dn: Math.round(now / 1000) - 120 * min }, { cs: 'PVL7756', from: 'YOW', dn: Math.round(now / 1000) - 60 * min }];
  const env = { FIDS_LIVE_FLIGHTS: { async get() { return null; }, async put() {}, async delete() {} } };
  const doc = { p: JSON.stringify(rows) };
  for (const [label, firstBad] of [['a good first read', false], ['a first read that failed', true]]) {
    W.yqmServeReset(); W.liveMoveReset();
    let asked = 0, list = old;
    globalThis.fetch = async () => { asked++; return firstBad && asked === 1 ? new Response('down', { status: 503 }) : new Response(JSON.stringify({ ap: 'YQM', takeoffs: [], landings: list }), { status: 200 }); };
    try {
      const marks = [];
      for (let i = 0; i < 10; i++) marks.push(await W.yqmBrainFoldMark(env, [null, doc], now + i * 30000));
      assert.deepEqual([...new Set(marks)], [0], label + ': nothing told: ' + marks.join(' '));
      list = old.concat([{ cs: 'PVL7758', from: 'YOW', dn: Math.round(now / 1000) + 200 }]);
      const after = [];
      for (let i = 10; i < 20; i++) after.push(await W.yqmBrainFoldMark(env, [null, doc], now + i * 30000));
      assert.equal(after[after.length - 1], 1, label + ': the new landing is told once: ' + after.join(' '));
    } finally { globalThis.fetch = real; }
  }
});

test('the arrivals route folds it before the stamp; without the notes the list is as the airport sent it', async () => {
  const W = await px();
  const wallNow = W.yqmMonctonWallS(Date.now()), due = wallNow - (wallNow % 60) + 600;
  const clock = (s) => { const d = new Date(s * 1000), h = d.getUTCHours(); return (h % 12 || 12) + ':' + String(d.getUTCMinutes()).padStart(2, '0') + (h >= 12 ? ' PM' : ' AM'); };
  const list = [ROW({ localTimestamp: due, scheduledTime: clock(due), status: 'OnTime', actualTime: clock(due) })];
  const dn = Math.round(Date.now() / 1000) - 150;
  const real = globalThis.fetch, realCaches = globalThis.caches;
  const ask = async (answer) => {
    W.yqmServeReset(); W.liveMoveReset(); W._yqmSeenMem.arrivals = null;
    globalThis.caches = { default: { async match() { return undefined; }, async put() {} } };
    globalThis.fetch = async (u) => (String(u && u.url ? u.url : u) === W.YQM_TAKEOFFS_URL ? answer() : new Response(JSON.stringify(list), { status: 200 }));
    const kv = new Map();
    const env = { FIDS_USERS: { async get() { return null; }, async put() {} },
      FIDS_LIVE_FLIGHTS: { async get(k, o) { const v = kv.get(k); return v == null ? null : (o && o.type === 'json' ? JSON.parse(v) : v); }, async put(k, v) { kv.set(k, String(v)); }, async delete(k) { kv.delete(k); } } };
    try {
      const r = await W.default.fetch(new Request('https://fids-proxy.example/yqm/flights/arrivals'), env, { waitUntil() {} });
      return { r, j: await r.json() };
    } finally { globalThis.fetch = real; globalThis.caches = realCaches; }
  };
  const good = await ask(() => new Response(JSON.stringify({ ap: 'YQM', now: 0, takeoffs: [], landings: [{ cs: 'PVL7754', from: 'YOW', dn }] }), { status: 200 }));
  assert.equal(good.r.headers.get('X-Feed-Live'), '1');
  assert.equal(good.j[0].liveDown.t, dn);
  assert.ok(good.j[0]._st, 'and stamped');
  assert.match(JSON.stringify(good.j[0]._st), /land/i, 'the one status says landed');
  for (const [label, answer] of [
    ['a site that gives no landings yet', () => new Response(JSON.stringify({ ap: 'YQM', now: 0, takeoffs: [] }), { status: 200 })],
    ['a 503', () => new Response('down', { status: 503 })],
  ]) {
    const x = await ask(answer);
    assert.equal(x.r.status, 200, label);
    assert.equal(x.j[0].liveDown, undefined, label);
    assert.doesNotMatch(JSON.stringify(x.j[0]._st || {}), /land/i, label);
  }
});

test('the page: a stand seen by a followed touchdown goes to the landing it already keeps, never to another', async () => {
  const W = await px();
  for (const [file, src] of [['feed-router.js', fs.readFileSync(path.join(ROOT, 'fids-current', 'js', 'feed-router.js'), 'utf8')], ['fids-proxy.js', fs.readFileSync(path.join(ROOT, 'workers', 'fids-proxy.js'), 'utf8')]]) {
    const i = src.indexOf('function yqmToAdbFlight(');
    let d = 0, j = src.indexOf('{', i);
    for (; j < src.length; j++) { if (src[j] === '{') d++; else if (src[j] === '}' && --d === 0) break; }
    const kept = {};
    const names = { _YQM_LIVE_KEPT: kept, _YQM_LIVE_UP_KEPT: {}, yqmTimeObj: W.yqmTimeObj, yqmStatus: () => 'expected', yqmWallS: W.yqmWallS };
    const need = [...new Set((src.slice(i, j + 1).match(/\byqm[A-Z]\w*(?=\()/g) || []))].filter((n) => n !== 'yqmToAdbFlight' && !names[n]);
    for (const n of need) names[n] = W[n] || (() => null);
    const f = new Function(...Object.keys(names), src.slice(i, j + 1) + '\nreturn yqmToAdbFlight;')(...Object.values(names));
    const now = Math.round(Date.now() / 1000), ts = W.yqmMonctonWallS(Date.now());
    const ld = (t, st, by) => ({ w: W.yqmWallS(t), t, up: null, st, by });
    const read = (note) => f(ROW({ localTimestamp: ts, liveDown: note }), 'Arrival')._liveDown;
    assert.deepEqual(read(ld(now - 600, 0, 'rx')), { t: (now - 600) * 1000, st: false }, file);
    assert.deepEqual(read(ld(now - 570, 1, 'fr24')), { t: (now - 600) * 1000, st: true }, file + ': the earlier touchdown, on its stand');
    assert.deepEqual(read(undefined), { t: (now - 600) * 1000, st: true }, file + ': kept');
    for (const k of Object.keys(kept)) delete kept[k];
    // the other way round: the followed one kept, then an answer with only ours
    assert.deepEqual(read(ld(now - 450, 1, 'fr24')), { t: (now - 450) * 1000, st: true }, file);
    assert.deepEqual(read(ld(now - 600, 0, 'rx')), { t: (now - 600) * 1000, st: true }, file + ': the stand it had stays');
    assert.deepEqual(read(undefined), { t: (now - 600) * 1000, st: true }, file);
    for (const k of Object.keys(kept)) delete kept[k];
    read(ld(now - 3600, 0, 'rx'));
    assert.deepEqual(read(ld(now - 600, 1, 'fr24')), { t: (now - 3600) * 1000, st: false }, file + ': 50 minutes apart is another landing');
  }
});
