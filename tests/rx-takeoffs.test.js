'use strict';

// WHY THIS EXISTS
//
// v24216, the Worker's side of "Departed from our own receiver" (the screens'
// side is tests/live-departed-board.test.js). Moncton's AC7995 on 2026-12-13,
// due 11:10, cyqm.ca saying "Delayed until 11:18 AM" all day: the home
// receiver heard JZA7995 climb out at 11:36, and the departures board still
// said Delayed at 13:10, because nothing the receiver hears reached a board.
//
// At each push (POST /rx/push) the site Worker (workers/home-planes.js) now
// keeps a takeoff note for a Moncton departure climbing away: callsign,
// destination and time, nothing else (rx/takeoffs.json), and serves the
// notes of the last 4 hours at GET|HEAD /traffic/<IATA>/takeoffs. This file
// replays the day's case through the real module and checks every refusal of
// the rule, the route, and what is (not) kept.
//
// Every place below is set by distance and bearing from the airport reference
// point (RX_TRAFFIC.YQM), as the rule measures it.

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

// JZA7995 as the PC pushes it. `o` overrides any field.
const HEX = 'c0a1b2';
function plane(o) {
  return Object.assign({ hex: HEX, flight: 'JZA7995', gs: 160, seen_pos: 0.4, category: 'A3',
    info: { reg: 'C-GABC', type: 'CRJ-900', owner: 'An Airline Ltd' } }, o || {});
}
// 11:36:40, first heard: 900 ft, 2 km west-southwest, climbing, no route yet.
const CLIMB = (o) => plane(Object.assign({}, at(2, 245), { alt_baro: 900, track: 240, baro_rate: 1800 }, o || {}));
// 11:39:00, gone: 6,500 ft, 18 km west, flying away, with the PC's board route.
const GONE = (o) => plane(Object.assign({}, at(18, 262), { alt_baro: 6500, track: 265, baro_rate: 2000, rt: ['YQM', 'YUL', 'b'] }, o || {}));
const snap = (aircraft, nowMs) => ({ now: S(nowMs === undefined ? Date.now() : nowMs), receiver: 'on', heard: aircraft.length, aircraft });

const BOARD = 'https://fids.orionconnected.com';
async function push(env, ctx, body) {
  const m = await hp();
  return withStandIn(() => m.homePlanes(new Request('https://fids.example.workers.dev/rx/push', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: AUTH }, body: JSON.stringify(body),
  }), env, ctx));
}
async function takeoffs(env, ctx, opts) {
  const o = opts || {};
  const m = await hp();
  return m.homePlanes(new Request((o.host || BOARD) + (o.path || '/traffic/YQM/takeoffs'), { method: o.method || 'GET' }), env, ctx);
}

// ════════════════════════════════════════════════════════════════════════════

test('the day\'s replay: JZA7995 heard climbing at 11:36 is a candidate only; gone at 11:39 with its route, it is the note {JZA7995, YUL, 11:36}', async () => {
  await onClock(T(13, 11, 36, 40), async () => {
    const { env, bucket, ctx } = setup();
    let r = await push(env, ctx, snap([CLIMB()]));
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { pace: 30 }, 'the push answer is the same');
    const first = bucket.json('rx/takeoffs.json');
    assert.deepEqual(first.cand, { JZA7995: Math.round(S(T(13, 11, 36, 40)) - 0.4) }, 'the climb out: a candidate');
    assert.deepEqual(first.takeoffs, []);
    r = await takeoffs(env, ctx);
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { ap: 'YQM', now: S(T(13, 11, 36, 40)), takeoffs: [], landings: [] }, 'a candidate is never served');

    CLOCK.t = T(13, 11, 39, 0);
    r = await push(env, ctx, snap([GONE()]));
    assert.deepEqual(await r.json(), { pace: 30 });
    const doc = bucket.json('rx/takeoffs.json');
    const up = S(T(13, 11, 36, 40));
    assert.deepEqual(doc.takeoffs, [{ cs: 'JZA7995', to: 'YUL', up, at: S(T(13, 11, 39, 0)) }], 'the takeoff is the first climbing fix');
    assert.deepEqual(doc.cand, {}, 'the candidate is spent');
    r = await takeoffs(env, ctx);
    assert.deepEqual(await r.json(), { ap: 'YQM', now: S(T(13, 11, 39, 0)), takeoffs: [{ cs: 'JZA7995', to: 'YUL', up }], landings: [] });

    // What is kept and served: a callsign, a code and times. Never the
    // address, a position, a height, the registration, the type or who owns the aircraft.
    const kept = bucket.text('rx/takeoffs.json');
    const served = await (await takeoffs(env, ctx)).text();
    for (const [label, text] of [['kept', kept], ['served', served]]) {
      for (const bad of [HEX, '"lat"', '"lon"', '"alt', '"hex"', 'C-GABC', 'CGABC', 'CRJ', 'An Airline', 'owner', 'reg', '"rt"', 'track', String(at(18, 262).lat)]) {
        assert.ok(!text.includes(bad), label + ' holds ' + bad);
      }
    }
    assert.deepEqual(Object.keys(doc).sort(), ['ap', 'arr', 'cand', 'downs', 'takeoffs']);
    assert.deepEqual(doc.arr, {}, 'nothing heard arriving');
    assert.deepEqual(Object.keys(doc.takeoffs[0]).sort(), ['at', 'cs', 'to', 'up']);
    assert.deepEqual(Object.keys(JSON.parse(served)).sort(), ['ap', 'landings', 'now', 'takeoffs']);
    assert.deepEqual(Object.keys(JSON.parse(served).takeoffs[0]).sort(), ['cs', 'to', 'up']);
    // rx/now.json is still the list as sent, for the map
    assert.equal(JSON.parse(bucket.text('rx/now.json')).aircraft[0].hex, HEX);
  });
});

// The judge alone (pure): a climb then a gone fix, each with `o` applied, from
// an empty file. Returns the file after both.
async function judgeBoth(o, opts) {
  const m = await hp();
  const p = opts || {};
  const t1 = T(13, 11, 36, 40), t2 = T(13, 11, 39, 0);
  const a = m.rxTakeoffJudge(snap([CLIMB(p.climb === false ? {} : o)], t1 + (p.skew || 0)), t1, null, 'YQM');
  const b = m.rxTakeoffJudge(snap([GONE(o)], t2 + (p.skew || 0)), t2, a.doc, 'YQM');
  return { a, b };
}

test('refused: an arrival, a missed approach, no route or a route not from Moncton, MLAT or TIS-B, an old or ground position, the registration, a private owner, a skewed clock', async () => {
  const m = await hp();
  // the case itself makes a note (so each refusal below is the change alone)
  assert.equal((await judgeBoth({})).b.doc.takeoffs.length, 1);
  const none = async (o, label, opts) => {
    const { a, b } = await judgeBoth(o, opts);
    assert.deepEqual(b.doc.takeoffs, [], label);
    return { a, b };
  };
  // An arrival coming down toward the field with its board route from Montréal.
  const t2 = T(13, 11, 39, 0);
  const arr = m.rxTakeoffJudge(snap([plane(Object.assign({}, at(18, 262), { alt_baro: 6000, track: 82, baro_rate: -900, rt: ['YUL', 'YQM', 'b'] }))], t2), t2, null, 'YQM');
  assert.deepEqual(arr.doc.takeoffs, [], 'an arrival');
  assert.deepEqual(arr.doc.cand, {}, 'not a candidate');
  assert.deepEqual(arr.doc.arr, { JZA7995: Math.round(S(t2) - 0.4) }, 'an arrival mark only');
  // The go-around of the through flight PVL923 (arriving from Deer Lake, then
  // leaving for Mont-Joli on the same number): it climbs to 3,000 ft and comes
  // back. A candidate at most, never a note.
  const ga1 = m.rxTakeoffJudge(snap([plane(Object.assign({ flight: 'PVL923' }, at(3, 60), { alt_baro: 2200, track: 60, baro_rate: 1500, rt: ['YQM', 'YYY', 'b'] }))], T(13, 11, 36, 40)), T(13, 11, 36, 40), null, 'YQM');
  assert.ok(ga1.doc.cand.PVL923, 'climbing low: a candidate');
  const ga2 = m.rxTakeoffJudge(snap([plane(Object.assign({ flight: 'PVL923' }, at(9, 70), { alt_baro: 3000, track: 250, baro_rate: 0, rt: ['YQM', 'YYY', 'b'] }))], t2), t2, ga1.doc, 'YQM');
  assert.deepEqual(ga2.doc.takeoffs, [], 'the missed approach at 3,000 ft coming back');
  const ga3 = m.rxTakeoffJudge(snap([plane(Object.assign({ flight: 'PVL923' }, at(12, 70), { alt_baro: 3000, track: 70, baro_rate: 0, rt: ['YQM', 'YYY', 'b'] }))], t2), t2, ga1.doc, 'YQM');
  assert.deepEqual(ga3.doc.takeoffs, [], 'nor flying away at 3,000 ft');
  // Gone without the PC's route, or a route that does not start here, or not the board's.
  await none({ rt: undefined }, 'no route');
  await none({ rt: ['YHZ', 'YUL', 'b'] }, 'a route from Halifax');
  await none({ rt: ['YQM', 'YUL', 'u'] }, 'a usual route, not the board row');
  await none({ rt: ['YQM', 'YQM', 'b'] }, 'to Moncton');
  // Gone but not flying away (a downwind, or a turn back).
  await none({ track: 85 }, 'flying toward the airport');
  await none({ baro_rate: -800 }, 'coming down');
  // Position sources and ages.
  const mlat = await none({ type: 'mlat' }, 'MLAT');
  assert.deepEqual(mlat.a.doc.cand, {}, 'MLAT is not even a candidate');
  await none({ tisb: ['lat', 'lon'] }, 'TIS-B');
  await none({ seen_pos: 45 }, 'a position 45 s old');
  await none({ alt_baro: 'ground' }, 'a ground height');
  await none({ hex: '~2a0001' }, 'not an aircraft address');
  await none({ category: 'B6' }, 'not an aeroplane');
  // Not an airline flight.
  await none({ flight: 'CGABC', info: { reg: 'C-GABC', type: 'CRJ-900', owner: 'An Airline Ltd' } }, 'a registration as the callsign');
  await none({ info: { reg: 'JZA7995', type: 'CRJ-900', owner: 'An Airline Ltd' } }, 'the callsign is its own registration');
  await none({ info: { reg: 'C-GXYZ', type: 'PC-12', owner: 'Private owner' } }, 'a private owner');
  // A list whose own clock is two minutes off the Worker's: nothing at all.
  for (const skew of [120000, -120000]) {
    const { a, b } = await none({}, 'skewed ' + skew, { skew });
    assert.equal(a.changed, false); assert.equal(b.changed, false);
    assert.deepEqual(a.doc.cand, {}, 'no candidate either');
  }
});

test('the time of the note: no candidate, a fix 25 km out is its own time and 40 km out is nothing; a go-around 45 minutes before never lends its time', async () => {
  const m = await hp();
  const t = T(13, 11, 39, 0);
  const solo = (d) => m.rxTakeoffJudge(snap([GONE(at(d, 262))], t), t, null, 'YQM').doc.takeoffs;
  assert.deepEqual(solo(25), [{ cs: 'JZA7995', to: 'YUL', up: Math.round(S(t) - 0.4), at: S(t) }], '25 km: the fix itself');
  assert.deepEqual(solo(40), [], '40 km with nothing heard low: no note');
  // With a candidate, out to 120 km and no further.
  const c0 = m.rxTakeoffJudge(snap([CLIMB()], T(13, 11, 36, 40)), T(13, 11, 36, 40), null, 'YQM').doc;
  const far = (d) => m.rxTakeoffJudge(snap([GONE(at(d, 262))], t), t, c0, 'YQM').doc.takeoffs;
  assert.equal(far(110).length, 1);
  assert.equal(far(110)[0].up, Math.round(S(T(13, 11, 36, 40)) - 0.4));
  assert.deepEqual(far(130), []);
  // A candidate older than 20 minutes is not this takeoff's.
  const late = T(13, 11, 58, 0);
  assert.deepEqual(m.rxTakeoffJudge(snap([GONE(at(40, 262))], late), late, c0, 'YQM').doc.takeoffs, []);
  // A go-around at 10:51 set a candidate; the real departure at 11:36 sets a
  // new one (the old one is gone after 30 minutes), and the note takes it.
  const g = m.rxTakeoffJudge(snap([CLIMB()], T(13, 10, 51, 0)), T(13, 10, 51, 0), null, 'YQM').doc;
  const c1 = m.rxTakeoffJudge(snap([CLIMB()], T(13, 11, 36, 40)), T(13, 11, 36, 40), g, 'YQM');
  assert.equal(c1.changed, true);
  assert.equal(c1.doc.cand.JZA7995, Math.round(S(T(13, 11, 36, 40)) - 0.4));
  // ... and one 25 minutes old is replaced too (kept 20 minutes only).
  const g2 = m.rxTakeoffJudge(snap([CLIMB()], T(13, 11, 11, 0)), T(13, 11, 11, 0), null, 'YQM').doc;
  assert.equal(m.rxTakeoffJudge(snap([CLIMB()], T(13, 11, 36, 40)), T(13, 11, 36, 40), g2, 'YQM').doc.cand.JZA7995, Math.round(S(T(13, 11, 36, 40)) - 0.4));
  // A candidate already there and fresh: the earlier stays, nothing changes.
  const again = m.rxTakeoffJudge(snap([CLIMB({ alt_baro: 1500 })], T(13, 11, 37, 0)), T(13, 11, 37, 0), c1.doc, 'YQM');
  assert.equal(again.changed, false);
  assert.equal(again.doc.cand.JZA7995, c1.doc.cand.JZA7995);
  const note = m.rxTakeoffJudge(snap([GONE()], t), t, c1.doc, 'YQM').doc.takeoffs;
  assert.equal(note[0].up, Math.round(S(T(13, 11, 36, 40)) - 0.4));
});

test('one note per callsign: a second qualifying push writes nothing; a push with no plane that counts reads nothing more; a file that cannot be read is never written over', async () => {
  await onClock(T(13, 11, 36, 40), async () => {
    const { env, bucket, ctx } = setup();
    await (await push(env, ctx, snap([CLIMB()]))).text();
    CLOCK.t = T(13, 11, 39, 0);
    await (await push(env, ctx, snap([GONE()]))).text();
    assert.equal(bucket.json('rx/takeoffs.json').takeoffs.length, 1);
    bucket.writes.length = 0;
    CLOCK.t = T(13, 11, 39, 30);
    await (await push(env, ctx, snap([GONE(at(26, 263))]))).text();
    CLOCK.t = T(13, 11, 40, 0);
    await (await push(env, ctx, snap([CLIMB()]))).text();
    assert.deepEqual(bucket.writes, ['rx/now.json', 'rx/now.json'], 'the note is there: nothing more is written');
    assert.equal(bucket.json('rx/takeoffs.json').takeoffs.length, 1);
    // A push of cruising traffic only: no read of the notes, one write.
    bucket.writes.length = 0; bucket.reads.length = 0;
    CLOCK.t = T(13, 11, 41, 0);
    const cruise = plane(Object.assign({ flight: 'ACA809', hex: 'c0ffee' }, at(40, 10), { alt_baro: 37975, track: 227, baro_rate: 0 }));
    const r = await push(env, ctx, snap([cruise]));
    assert.deepEqual(await r.json(), { pace: 30 });
    assert.deepEqual(bucket.writes, ['rx/now.json']);
    assert.ok(!bucket.reads.includes('rx/takeoffs.json'), 'the notes file is not read');
  });
  // (another hour, so this isolate's 30 s copy of an earlier answer is not used)
  await onClock(T(13, 12, 39, 0), async () => {
    const { env, bucket, ctx } = setup();
    await bucket.put('rx/takeoffs.json', '{"ap":"YQM","takeoffs":[{"cs":"POE2370"', { httpMetadata: { contentType: 'application/json' } });
    bucket.writes.length = 0;
    const r = await push(env, ctx, snap([GONE(at(20, 262))]));
    assert.deepEqual(await r.json(), { pace: 30 }, 'the push is answered as always');
    assert.deepEqual(bucket.writes, ['rx/now.json'], 'the file that cannot be read is left as it is');
    assert.equal(bucket.text('rx/takeoffs.json'), '{"ap":"YQM","takeoffs":[{"cs":"POE2370"');
    // and the route serves nothing from it
    assert.deepEqual((await (await takeoffs(env, ctx)).json()).takeoffs, []);
  });
  // A bucket whose read of the notes fails: the push answer is unchanged.
  await onClock(T(13, 13, 39, 0), async () => {
    const { env, bucket, ctx } = setup();
    const get = bucket.get;
    bucket.get = async (k) => { if (k === 'rx/takeoffs.json') throw new Error('R2 down'); return get(k); };
    const r = await push(env, ctx, snap([GONE(at(20, 262))]));
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { pace: 30 });
    assert.deepEqual(bucket.writes, ['rx/now.json']);
  });
});

test('the route: /traffic/YQM/takeoffs on the boards\' hosts only; 404 for another code and on the map\'s hosts; HEAD; public for 30 s; only the last 4 hours', async () => {
  await onClock(T(13, 13, 10, 0), async () => {
    const { env, bucket, ctx } = setup();
    const now = S(T(13, 13, 10, 0));
    await bucket.put('rx/takeoffs.json', JSON.stringify({ ap: 'YQM', cand: { POE2294: now - 60 }, takeoffs: [
      { cs: 'ACA1983', to: 'YYZ', up: now - 5 * 3600, at: now - 5 * 3600 },
      { cs: 'JZA7995', to: 'YUL', up: S(T(13, 11, 36, 40)), at: S(T(13, 11, 39, 0)) },
      { cs: 'POE2370', to: 'YOW', up: now + 3600, at: now },
      { cs: 'bad', to: 'YUL', up: now - 60, at: now },
    ] }));
    const r = await takeoffs(env, ctx);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('Content-Type'), 'application/json');
    assert.equal(r.headers.get('Cache-Control'), 'public, max-age=30');
    assert.match(r.headers.get('X-Robots-Tag'), /noindex/);
    assert.deepEqual(await r.json(), { ap: 'YQM', now, takeoffs: [{ cs: 'JZA7995', to: 'YUL', up: S(T(13, 11, 36, 40)) }], landings: [] },
      'the 5-hour-old note, one in the future, a bad callsign and the candidate are not served');
    const head = await takeoffs(env, ctx, { method: 'HEAD' });
    assert.equal(head.status, 200);
    assert.equal(await head.text(), '');
    const post = await takeoffs(env, ctx, { method: 'POST' });
    assert.equal(post.status, 405);
    assert.equal(post.headers.get('Allow'), 'GET, HEAD');
    // another airport: a 404 before storage is read
    bucket.reads.length = 0;
    const other = await takeoffs(env, ctx, { path: '/traffic/YHZ/takeoffs' });
    assert.equal(other.status, 404);
    assert.deepEqual(bucket.reads, []);
    // the map's hosts never have it
    for (const host of ['https://acadiecentre.orionconnected.com', 'https://adsb.orionconnected.com']) {
      const x = await takeoffs(env, ctx, { host });
      assert.equal(x.status, 404, host);
      assert.equal(x.headers.get('Cache-Control'), 'no-store');
    }
    // other shapes are not this route
    const m = await hp();
    for (const p of ['/traffic/yqm/takeoffs', '/traffic/YQM/takeoffs/', '/traffic/YQM/takeoff']) {
      assert.equal(await m.homePlanes(new Request(BOARD + p), env, ctx), null, p);
    }
    // and /traffic/YQM is still the air traffic screen
    const tr = await m.homePlanes(new Request(BOARD + '/traffic/YQM'), env, ctx);
    assert.equal(tr.status, 200);
    assert.equal((await tr.json()).ap, 'YQM');
    // past this isolate's 30 s copy, no storage is a 503
    CLOCK.t += 31000;
    const none = await takeoffs({}, ctx);
    assert.equal(none.status, 503);
    assert.equal(none.headers.get('Cache-Control'), 'no-store');
  });
});

// PVL923 (PB923, Deer Lake - Moncton - Mont-Joli, one number through) as the
// PC pushes it; `o` overrides any field. Its board route on the way out.
const PVL_HEX = 'c0d4e5';
const pvl = (dKm, brg, o) => plane(Object.assign({ flight: 'PVL923', hex: PVL_HEX }, at(dKm, brg), o || {}));
const PVL_OUT = ['YQM', 'YYY', 'b'];
// Runs fixes [[ms, plane]] through the judge in order, from `doc`.
async function judgeRun(fixes, doc) {
  const m = await hp();
  let d = doc || null;
  const steps = [];
  for (const [t, p] of fixes) {
    const r = m.rxTakeoffJudge(snap([p], t), t, d, 'YQM');
    steps.push(r);
    d = r.doc;
  }
  return { doc: d, steps };
}

test('arrival marks: a plane coming in to land is marked to the second, rewritten only every 2 minutes, kept 60 minutes, never served', async () => {
  const m = await hp();
  // descending through 4,000 ft 15 km northeast, on the approach
  const t1 = T(13, 11, 10, 0);
  const a = m.rxTakeoffJudge(snap([pvl(15, 50, { alt_baro: 4000, track: 230, baro_rate: -800 })], t1), t1, null, 'YQM');
  assert.equal(a.changed, true);
  assert.deepEqual(a.doc.arr, { PVL923: Math.round(S(t1) - 0.4) });
  assert.deepEqual(a.doc.cand, {});
  assert.deepEqual(a.doc.takeoffs, []);
  // 90 s on: the stored mark is less than 2 minutes older, nothing is written
  const t2 = t1 + 90000;
  const b = m.rxTakeoffJudge(snap([pvl(10, 50, { alt_baro: 2800, track: 230, baro_rate: -800 })], t2), t2, a.doc, 'YQM');
  assert.equal(b.changed, false);
  assert.equal(b.doc.arr.PVL923, a.doc.arr.PVL923);
  // 2 minutes on (the fix 2 minutes after the stored mark): rewritten
  const t3 = t1 + 121000;
  const c = m.rxTakeoffJudge(snap([pvl(8, 50, { alt_baro: 2400, track: 230, baro_rate: -800 })], t3), t3, a.doc, 'YQM');
  assert.equal(c.changed, true);
  assert.equal(c.doc.arr.PVL923, Math.round(S(t3) - 0.4));
  // level, no rate, but on a route to Moncton: arriving
  const r = m.rxTakeoffJudge(snap([pvl(30, 280, { alt_baro: 6000, track: 100, baro_rate: 0, rt: ['YUL', 'YQM', 'b'] })], t1), t1, null, 'YQM');
  assert.ok(r.doc.arr.PVL923, 'routed to Moncton');
  // not arriving: 41 km out, at 10,000 ft, coming down only 200 ft/min, or a route elsewhere
  for (const [label, p] of [
    ['41 km', pvl(41, 50, { alt_baro: 4000, track: 230, baro_rate: -800 })],
    ['10,000 ft', pvl(30, 50, { alt_baro: 10000, track: 230, baro_rate: -1500 })],
    ['-200 ft/min', pvl(15, 50, { alt_baro: 4000, track: 230, baro_rate: -200 })],
    ['a route from Moncton, level', pvl(15, 50, { alt_baro: 4000, track: 230, baro_rate: 0, rt: PVL_OUT })],
    ['MLAT', pvl(15, 50, { alt_baro: 4000, track: 230, baro_rate: -800, type: 'mlat' })],
  ]) {
    const x = m.rxTakeoffJudge(snap([p], t1), t1, null, 'YQM');
    assert.deepEqual(x.doc.arr, {}, label);
    assert.equal(x.changed, false, label);
  }
  // kept 60 minutes, then dropped
  const t60 = t1 + 60 * 60000;
  assert.ok(m.rxTakeoffJudge(snap([], t60), t60, a.doc, 'YQM').doc.arr.PVL923, 'at 60 minutes');
  assert.deepEqual(m.rxTakeoffJudge(snap([], t60 + 2000), t60 + 2000, a.doc, 'YQM').doc.arr, {}, 'past 60 minutes');
  // never served, through the real push and route
  await onClock(t1, async () => {
    const { env, bucket, ctx } = setup();
    await (await push(env, ctx, snap([pvl(15, 50, { alt_baro: 4000, track: 230, baro_rate: -800 })]))).text();
    assert.deepEqual(bucket.json('rx/takeoffs.json').arr, { PVL923: Math.round(S(t1) - 0.4) });
    const served = await (await takeoffs(env, ctx)).text();
    assert.deepEqual(JSON.parse(served), { ap: 'YQM', now: S(t1), takeoffs: [], landings: [] });
    assert.ok(!served.includes('PVL923') && !served.includes('arr'), 'the marks are not served');
    const kept = bucket.text('rx/takeoffs.json');
    for (const bad of [PVL_HEX, '"lat"', '"lon"', '"alt', 'C-GABC', 'owner', 'track', String(at(15, 50).lat)]) {
      assert.ok(!kept.includes(bad), 'kept holds ' + bad);
    }
  });
});

test('the go-around of a through flight is no takeoff: PVL923 comes in, goes around at 11:20 with its route out, climbs away 20 km southwest five minutes later: no note', async () => {
  const run = await judgeRun([
    // coming in from Deer Lake, descending on the approach
    [T(13, 11, 12, 0), pvl(25, 70, { alt_baro: 6000, track: 245, baro_rate: -900 })],
    [T(13, 11, 15, 0), pvl(14, 65, { alt_baro: 3500, track: 245, baro_rate: -800 })],
    [T(13, 11, 18, 0), pvl(5, 60, { alt_baro: 1400, track: 240, baro_rate: -700 })],
    // the go-around: 3 km southwest, 1,800 ft, climbing 1,800 ft/min, the PC already gives the route out
    [T(13, 11, 20, 0), pvl(3, 225, { alt_baro: 1800, track: 230, baro_rate: 1800, rt: PVL_OUT })],
    // five minutes on: 20 km southwest, 7,000 ft, flying away, climbing, same route
    [T(13, 11, 25, 0), pvl(20, 228, { alt_baro: 7000, track: 230, baro_rate: 1500, rt: PVL_OUT })],
  ]);
  assert.deepEqual(run.steps[3].doc.cand, {}, 'the go-around 2 minutes after an arriving fix is no candidate');
  assert.deepEqual(run.doc.takeoffs, [], 'no note');
  assert.ok(run.doc.arr.PVL923, 'the arrival mark stays');
  // and without the descent it would have been one (the arrival marks do it)
  const bare = await judgeRun([
    [T(13, 11, 20, 0), pvl(3, 225, { alt_baro: 1800, track: 230, baro_rate: 1800, rt: PVL_OUT })],
    [T(13, 11, 25, 0), pvl(20, 228, { alt_baro: 7000, track: 230, baro_rate: 1500, rt: PVL_OUT })],
  ]);
  assert.equal(bare.doc.takeoffs.length, 1);
  // a gone fix with no candidate, 20 km out, refused while the callsign came in within 60 minutes
  const solo = await judgeRun([
    [T(13, 10, 30, 0), pvl(14, 65, { alt_baro: 3500, track: 245, baro_rate: -800 })],
    [T(13, 11, 29, 0), pvl(20, 228, { alt_baro: 7000, track: 230, baro_rate: 1500, rt: PVL_OUT })],
  ]);
  assert.deepEqual(solo.doc.takeoffs, [], 'solo, 59 minutes after an arriving fix');
  const solo61 = await judgeRun([
    [T(13, 10, 30, 0), pvl(14, 65, { alt_baro: 3500, track: 245, baro_rate: -800 })],
    [T(13, 11, 31, 0), pvl(20, 228, { alt_baro: 7000, track: 230, baro_rate: 1500, rt: PVL_OUT })],
  ]);
  assert.equal(solo61.doc.takeoffs.length, 1, 'solo, 61 minutes after: the mark is gone');
  // a candidate, then heard arriving after it (a circuit back to the field): its gone fix makes no note
  const back = await judgeRun([
    [T(13, 11, 0, 0), pvl(3, 225, { alt_baro: 1800, track: 230, baro_rate: 1800, rt: PVL_OUT })],
    [T(13, 11, 6, 0), pvl(12, 60, { alt_baro: 3000, track: 240, baro_rate: -800 })],
    [T(13, 11, 12, 0), pvl(20, 228, { alt_baro: 7000, track: 230, baro_rate: 1500, rt: PVL_OUT })],
  ]);
  assert.ok(back.steps[0].doc.cand.PVL923, 'the candidate');
  assert.deepEqual(back.doc.takeoffs, [], 'an arriving fix newer than the candidate');
  // through the real push: the go-around writes no note
  await onClock(T(13, 11, 18, 0), async () => {
    const { env, bucket, ctx } = setup();
    await (await push(env, ctx, snap([pvl(5, 60, { alt_baro: 1400, track: 240, baro_rate: -700 })]))).text();
    CLOCK.t = T(13, 11, 20, 0);
    await (await push(env, ctx, snap([pvl(3, 225, { alt_baro: 1800, track: 230, baro_rate: 1800, rt: PVL_OUT })]))).text();
    CLOCK.t = T(13, 11, 25, 0);
    await (await push(env, ctx, snap([pvl(20, 228, { alt_baro: 7000, track: 230, baro_rate: 1500, rt: PVL_OUT })]))).text();
    assert.deepEqual(bucket.json('rx/takeoffs.json').takeoffs, []);
    assert.deepEqual((await (await takeoffs(env, ctx)).json()).takeoffs, []);
  });
});

test('a real through flight still gets its note: PVL923 lands about 10:50, is not heard on the ground, climbs out at 11:30 and is gone at 11:34: up 11:30', async () => {
  const UP = T(13, 11, 30, 0);
  const run = await judgeRun([
    [T(13, 10, 44, 0), pvl(22, 70, { alt_baro: 5500, track: 245, baro_rate: -900 })],
    [T(13, 10, 47, 0), pvl(10, 65, { alt_baro: 2600, track: 245, baro_rate: -800 })],
    [T(13, 10, 50, 0), pvl(2, 60, { alt_baro: 500, track: 240, baro_rate: -700 })],
    // on the ground: not heard. 11:30, climbing out 4 km southwest
    [UP, pvl(4, 228, { alt_baro: 1500, track: 230, baro_rate: 2000, rt: PVL_OUT })],
    [T(13, 11, 34, 0), pvl(16, 228, { alt_baro: 6500, track: 230, baro_rate: 1800, rt: PVL_OUT })],
  ]);
  assert.equal(run.steps[3].doc.cand.PVL923, Math.round(S(UP) - 0.4), 'a candidate 40 minutes after the last arriving fix');
  assert.deepEqual(run.doc.takeoffs, [{ cs: 'PVL923', to: 'YYY', up: Math.round(S(UP) - 0.4), at: S(T(13, 11, 34, 0)) }]);
  // through the real push and route
  await onClock(T(13, 10, 50, 0), async () => {
    const { env, ctx } = setup();
    await (await push(env, ctx, snap([pvl(2, 60, { alt_baro: 500, track: 240, baro_rate: -700 })]))).text();
    CLOCK.t = UP;
    await (await push(env, ctx, snap([pvl(4, 228, { alt_baro: 1500, track: 230, baro_rate: 2000, rt: PVL_OUT })]))).text();
    CLOCK.t = T(13, 11, 34, 0);
    await (await push(env, ctx, snap([pvl(16, 228, { alt_baro: 6500, track: 230, baro_rate: 1800, rt: PVL_OUT })]))).text();
    CLOCK.t = T(13, 11, 35, 0);
    assert.deepEqual((await (await takeoffs(env, ctx)).json()).takeoffs, [{ cs: 'PVL923', to: 'YYY', up: Math.round(S(UP) - 0.4) }]);
  });
});

test('the takedown (DELETE /rx/page) deletes the takeoff notes too, and the route then answers none at once', async () => {
  await onClock(T(13, 11, 36, 40), async () => {
    const { env, bucket, ctx } = setup();
    await (await push(env, ctx, snap([CLIMB()]))).text();
    CLOCK.t = T(13, 11, 39, 0);
    await (await push(env, ctx, snap([GONE()]))).text();
    assert.equal(bucket.json('rx/takeoffs.json').takeoffs.length, 1);
    // the route has answered (and this isolate keeps that answer 30 s)
    assert.equal((await (await takeoffs(env, ctx)).json()).takeoffs.length, 1);
    const m = await hp();
    const r = await withStandIn(() => m.homePlanes(new Request('https://fids.example.workers.dev/rx/page', {
      method: 'DELETE', headers: { Authorization: AUTH },
    }), env, ctx));
    assert.equal(r.status, 204);
    assert.equal(bucket.store.has('rx/takeoffs.json'), false, 'the notes file is deleted');
    assert.equal(bucket.store.has('rx/now.json'), false, 'with the list');
    CLOCK.t += 1000;
    assert.deepEqual(await (await takeoffs(env, ctx)).json(), { ap: 'YQM', now: S(CLOCK.t), takeoffs: [], landings: [] }, 'within the 30 s copy: none');
  });
  // a wrong key deletes nothing
  await onClock(T(13, 12, 39, 0), async () => {
    const { env, bucket, ctx } = setup();
    await bucket.put('rx/takeoffs.json', JSON.stringify({ ap: 'YQM', cand: {}, arr: {}, takeoffs: [] }));
    const m = await hp();
    const r = await m.homePlanes(new Request('https://fids.example.workers.dev/rx/page', { method: 'DELETE', headers: { Authorization: 'Bearer wrong' } }), env, ctx);
    assert.ok(r == null || r.status === 404);
    assert.equal(bucket.store.has('rx/takeoffs.json'), true);
  });
});

test('the module still asks nobody and reads no other store; the push answer never carries the notes', () => {
  assert.ok(!MODULE.includes('FIDS_LIVE_FLIGHTS'));
  assert.doesNotMatch(MODULE, /fr24|flightradar|\/adsb\//i);
  assert.doesNotMatch(MODULE, /^import /m);
  assert.doesNotMatch(MODULE.replace(/\/\/[^\n]*/g, ''), /\bfetch\(/);
  // the push hook is after the list is stored and swallows its own errors
  const at = MODULE.indexOf("await bucket.put(RX_NOW_KEY, text, { httpMetadata: { contentType: 'application/json' } });");
  assert.ok(at > 0 && MODULE.indexOf('await rxTakeoffNote(bucket, snap);', at) > at);
  assert.match(MODULE, /async function rxTakeoffNote\(bucket, snap\) \{\n  try \{/);
  // the takedown names the notes file
  assert.match(MODULE, /await bucket\.delete\(\[RX_PAGE_KEY, RX_NOW_KEY,[^\]]*RX_TAKEOFFS_KEY\]\);/);
  // the thresholds the screens' side relies on
  for (const line of ['const RX_TO_LOW_KM = 15;', 'const RX_TO_LOW_FT = 6000;', 'const RX_TO_CLIMB_FPM = 300;', 'const RX_TO_GONE_FT = 5000;',
    'const RX_TO_GONE_MIN_KM = 8;', 'const RX_TO_GONE_KM = 120;', 'const RX_TO_GONE_SOLO_KM = 30;', 'const RX_TO_SKEW_S = 60;',
    'const RX_TO_FRESH_S = 30;', 'const RX_TO_SERVE_S = 4 * 3600;', 'const RX_TO_KEEP_S = 30 * 3600;',
    'const RX_TO_ARR_KM = 40;', 'const RX_TO_ARR_FT = 10000;', 'const RX_TO_ARR_EVERY_S = 2 * 60;', 'const RX_TO_ARR_BLOCK_S = 15 * 60;',
    'const RX_TO_ARR_KEEP_S = 60 * 60;']) {
    assert.ok(MODULE.includes(line), line);
  }
});
