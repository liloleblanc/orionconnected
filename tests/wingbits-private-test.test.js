'use strict';

// WHY THIS EXISTS
//
// 2026-12-07. A private side-by-side test of the Wingbits Flight Data API at
// Moncton: in a minute when a Moncton arrival or departure is in its window,
// the one-minute trigger makes one radius request to Wingbits and logs what
// it saw next to the FR24 answers the worker already stored
// (wingbitsTestCron in workers/fids-proxy.js). These pin the gates (the key,
// the end date, the windows), the daily cap claimed before the call, the stop
// on 401 / 402 / 403, the pause on 429, and the record it keeps. Nothing
// here reaches the network: fetch answers only the Wingbits URL (anything
// else throws), KV is an in-memory map, and the clock is pinned.
//
// The KV map keeps Cloudflare's limit of one write a second to the same key:
// a second put to a key within 1000 ms throws, as KV does ("KV PUT failed:
// 429 Too Many Requests"), and is not stored. A 401 or 403 answers well
// inside a second of the claim, so a stop written to the counter just
// claimed would be lost; these tests would see that.

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const workerPath = path.join(__dirname, '..', 'workers', 'fids-proxy.js');
const load = () => import(pathToFileURL(workerPath).href);

// 2026-12-08 15:00 UTC = 11:00 AST in Moncton.
const T0 = Date.UTC(2026, 11, 8, 15, 0);
const T0S = Math.floor(T0 / 1000);
const KEY = 'wb-test-key-not-real-0001';
const WB_URL = 'https://customer-api.wingbits.com/v1/flights?by=radius&la=46.1122&lo=-64.6786&rad=40&unit=km';
const DAY = '2026-12-08';
const N_KEY = 'wingbits-test/n/' + DAY;

// A radius answer in the published shape (a bare array of items).
const WB_ANSWER = [
  // on short final to runway 06, about 1.5 km out
  { h: 'C0538A', f: 'JZA602  ', la: 46.0960, lo: -64.7074, c: 'A3', th: 61.2, ab: 625, ag: 700, ro: 0.4,
    ra: '2026-12-08T14:59:58Z', og: false, sq: '3421', gs: 132, t: 'adsb_icao' },
  // taxiing, the barometric altitude given as a word
  { h: 'c07c2e', f: 'ROU1986', la: 46.1110, lo: -64.6880, ab: 'ground', og: 'true', gs: 14, th: 240,
    ra: '2026-12-08T14:59:50Z', t: 'adsb_icao' },
  // a ground vehicle with no ICAO address
  { h: '~2a01f0', la: 46.112, lo: -64.680, og: 1, c: 'C1', t: 'tisb_other' },
  // a cruising overflight: counted, not kept
  { h: '4ca8d3', f: 'EIN105', la: 46.3, lo: -64.9, ab: 37000, og: false, gs: 480, th: 250 },
  // beyond 40 km: counted, not kept
  { h: 'a1b2c3', f: 'N123AB', la: 46.9, lo: -64.6, ab: 4000, og: false },
];

const KV_SAME_KEY_GAP_MS = 1000;

function world() {
  const store = new Map();
  const ops = [];
  const lastPut = new Map();
  const kv = {
    async get(k, o) {
      if (w.kvGetThrows && w.kvGetThrows(k)) throw new Error('KV read failed (fixture)');
      ops.push(['get', k]);
      const v = store.has(k) ? store.get(k) : null;
      return (v != null && o && o.type === 'json') ? JSON.parse(v) : v;
    },
    async put(k, v, o) {
      const t = Date.now();
      if (lastPut.has(k) && t - lastPut.get(k) < KV_SAME_KEY_GAP_MS) {
        ops.push(['put-429', k]);
        throw new Error('KV PUT failed: 429 Too Many Requests');
      }
      lastPut.set(k, t);
      ops.push(['put', k, o && o.expirationTtl]);
      store.set(k, String(v));
    },
  };
  const calls = [];
  const w = { answer: { status: 200, body: WB_ANSWER } };
  const fetchStub = async (url, init) => {
    const u = String(url);
    if (!u.startsWith('https://customer-api.wingbits.com/')) throw new Error('no network in this test: ' + u);
    calls.push({ u, init, counter: store.has(N_KEY) ? JSON.parse(store.get(N_KEY)) : null });
    const a = w.answer;
    if (a === 'throw') throw new Error('Wingbits unreachable (fixture)');
    return new Response(typeof a.body === 'string' ? a.body : JSON.stringify(a.body),
      { status: a.status || 200, headers: Object.assign({ 'Content-Type': 'application/json' }, a.headers || {}) });
  };
  const env = {
    WINGBITS_KEY: KEY, WINGBITS_TEST_UNTIL: '2027-01-06T04:00:00Z', WINGBITS_DAILY_CAP: '550',
    // present on the real worker: the sampler must never use them
    FR24_KEY: 'fr24-must-not-be-used', ADB_KEY: 'adb-must-not-be-used', FR24_DAILY_BUDGET: '1900',
    FIDS_LIVE_FLIGHTS: kv,
  };
  const json = (k) => (store.has(k) ? JSON.parse(store.get(k)) : null);
  const logs = [];
  return Object.assign(w, { store, ops, kv, calls, fetchStub, env, json, logs });
}

// A cyqm.ca row `mins` from the pinned clock, in Moncton wall-clock-as-UTC
// seconds (feed-router.js yqmTimeObj); shiftMin moves the revised clock.
function row(wall, flight, mins, status, shiftMin) {
  const ts = Math.floor((wall + mins * 60) / 60) * 60;
  const clock = (s) => {
    const d = new Date(s * 1000);
    const h = d.getUTCHours(), mm = String(d.getUTCMinutes()).padStart(2, '0');
    return ((h % 12) || 12) + ':' + mm + ' ' + (h < 12 ? 'AM' : 'PM');
  };
  const r = { flightId: flight, airlineCode: flight.slice(0, 2), flightNumber: flight.slice(2), airportCode: 'YUL',
    localTimestamp: ts, scheduledTime: clock(ts), gate: '2', status: status || 'On Time', actualTime: clock(ts) };
  if (shiftMin) r.actualTime = clock(ts + shiftMin * 60);
  return r;
}
// The last-good copy feedGuard writes for Moncton (fg:v1:YQM:cyqm:<dir>).
function putList(w, dir, rows, at) {
  const body = JSON.stringify(rows);
  w.store.set(`fg:v1:YQM:cyqm:${dir}`, JSON.stringify({ v: 1, at: at == null ? T0 - 60000 : at, h: 'x', n: rows.length, p: body }));
}

async function withWorld(fn) {
  const w = world();
  const realFetch = globalThis.fetch, RealDate = globalThis.Date, realLog = console.log;
  globalThis.fetch = w.fetchStub;
  let now = T0;
  globalThis.Date = class PinnedDate extends RealDate {
    constructor(...a) { if (a.length) super(...a); else super(now); }
    static now() { return now; }
  };
  console.log = (...a) => { w.logs.push(a.join(' ')); };
  w.at = (min) => { now = T0 + min * 60000; return now; };
  w.atMs = (ms) => { now = T0 + ms; return now; };
  try {
    const mod = await load();
    mod.wingbitsTestReset();   // each case starts as a fresh isolate
    w.mod = mod;
    w.wall = mod.yqmMonctonWallS(T0);
    // one cron minute, through the real scheduled() handler
    w.tick = async (min) => {
      const t = w.at(min);
      await mod.default.scheduled({ cron: '* * * * *', scheduledTime: t }, w.env, { waitUntil() {} });
    };
    await fn(w, mod);
  } finally {
    globalThis.fetch = realFetch;
    globalThis.Date = RealDate;
    console.log = realLog;
  }
  // the key never reaches a log line
  assert.ok(!w.logs.some((l) => l.includes(KEY)), 'the key is never logged');
}

test('the windows: arrivals from 15 minutes before the expected time to 15 after, departures 10 before to 20 after', async () => {
  const mod = await load();
  const RealDate = globalThis.Date;
  globalThis.Date = class extends RealDate { static now() { return T0; } };
  try {
    const wall = mod.yqmMonctonWallS(T0);
    assert.equal(wall - T0S, -4 * 3600, 'Moncton wall clock in December is UTC-4 (AST)');
    const arr = [
      row(wall, 'AC8601', 16), row(wall, 'AC8602', 15), row(wall, 'AC8603', -15, 'Arrived at 10:45 AM'),
      row(wall, 'AC8604', -16, 'Arrived at 10:44 AM'),
      row(wall, 'AC8605', 60, 'Early at 11:15 AM', -45),       // scheduled 60 out, expected 15 out: in
      row(wall, 'AC8606', 10, 'Delayed', 30),                  // scheduled 10 out, expected 40 out: out
      row(wall, 'AC8607', 5, 'Cancelled'), row(wall, 'AC8608', 5, 'Diverted'),
    ];
    const dep = [
      row(wall, 'AC8611', 11), row(wall, 'AC8612', 10), row(wall, 'AC8613', -20, 'Departed at 10:41 AM', 1),
      row(wall, 'AC8614', -21),
      row(wall, 'AC8615', -60, 'Delayed', 55),                 // scheduled an hour ago, revised to 5 minutes out: in
      row(wall, 'AC8616', 5, 'Cancelled'),
    ];
    const legs = mod.wbtLegs(arr, dep, T0);
    assert.deepEqual(legs.map((l) => l.key.split(':').slice(0, 2).join(':')).sort(),
      ['A:AC8602', 'A:AC8603', 'A:AC8605', 'D:AC8612', 'D:AC8613', 'D:AC8615']);
    const a = legs.find((l) => l.fl === 'AC8605');
    assert.equal(a.sch, arr[4].localTimestamp + 4 * 3600, 'kept in real UTC seconds');
    assert.equal(a.exp, a.sch - 45 * 60, 'the revised clock is the expected time');
    assert.equal(a.key, `A:AC8605:${a.sch}`);
    assert.equal(a.from, a.exp - 15 * 60);
    assert.deepEqual(mod.wbtLegs(null, undefined, T0), []);
  } finally {
    globalThis.Date = RealDate;
  }
});

test('no key: nothing is read, written or asked', async () => {
  await withWorld(async (w, mod) => {
    putList(w, 'arrivals', [row(w.wall, 'AC8602', 5)]);
    delete w.env.WINGBITS_KEY;
    w.ops.length = 0;
    await w.tick(0);
    assert.equal(w.calls.length, 0);
    assert.deepEqual(w.ops, []);
    assert.equal((await mod.wingbitsTestCron({ scheduledTime: T0 }, w.env)).why, 'nokey');
    // and the board Worker env (no key, no KV) is the same
    assert.equal((await mod.wingbitsTestCron({ scheduledTime: T0 }, { JWT_SECRET: 'x' })).why, 'nokey');
  });
});

test('after the end date, or with no readable end date: nothing', async () => {
  await withWorld(async (w, mod) => {
    putList(w, 'arrivals', [row(w.wall, 'AC8602', 5)]);
    w.env.WINGBITS_TEST_UNTIL = '2026-12-08T15:00:00Z';   // the pinned clock is exactly this
    w.ops.length = 0;
    await w.tick(0);
    assert.equal(w.calls.length, 0);
    assert.deepEqual(w.ops, []);
    for (const v of [undefined, '', 'soon']) {
      w.env.WINGBITS_TEST_UNTIL = v;
      assert.equal((await mod.wingbitsTestCron({ scheduledTime: T0 }, w.env)).why, 'ended');
    }
    assert.equal(w.calls.length, 0);
  });
});

test('outside every window: the lists are read, nothing is asked or written', async () => {
  await withWorld(async (w) => {
    putList(w, 'arrivals', [row(w.wall, 'AC8602', 50), row(w.wall, 'AC8603', -30, 'Arrived at 10:30 AM')]);
    putList(w, 'departures', [row(w.wall, 'AC8612', 40), row(w.wall, 'AC8613', -40, 'Departed at 10:20 AM')]);
    w.ops.length = 0;
    await w.tick(0);
    assert.equal(w.calls.length, 0);
    assert.deepEqual(w.ops.filter((o) => o[0] === 'put'), []);
    assert.deepEqual(w.ops.map((o) => o[1]), ['fg:v1:YQM:cyqm:arrivals', 'fg:v1:YQM:cyqm:departures']);
    // a list copy older than three hours is not used either
    putList(w, 'arrivals', [row(w.wall, 'AC8602', 5)], T0 - 3 * 3600000 - 1000);
    await w.tick(1);
    assert.equal(w.calls.length, 0);
  });
});

test('inside an arrival window: one request, and the record keeps the Wingbits fields and the stored FR24 answers', async () => {
  await withWorld(async (w) => {
    putList(w, 'arrivals', [row(w.wall, 'AC8602', 10)]);
    putList(w, 'departures', []);
    // what the worker already stored from FR24 for its own lookups
    w.store.set('acmem:v1:AC8602', JSON.stringify({ obs: [{ d: DAY, t: 'CRJ9', cs: 'JZA602', r: 'CGJZK', ts: T0 - 3600000 }] }));
    w.store.set('adsbans:v1:flight:AC8602', JSON.stringify({ at: T0 - 60000, hold: 90, body: JSON.stringify({ ac: [
      { hex: 'c0538a', flight: 'JZA602', r: 'CGJZK', t: 'CRJ9', desc: 'CRJ-900', lat: 46.09, lon: -64.73, alt_baro: 1500,
        gs: 140, track: 60, baro_rate: -700, seen_pos: 5 }], _provider: 'fr24' }) }));
    w.store.set('trkix:v1:AC8602', 'abc123');
    w.store.set('trk:v1:abc123', JSON.stringify({ f: 'AC8602', o: 'YUL', d: 'YQM', mv: { ap: 'YQM', up: T0S - 65 }, pts: [
      [45.47, -73.74, 0, T0S - 5000],            // Montreal: not within 40 km
      [46.05, -64.85, 3000, T0S - 300],
      [46.09, -64.73, 1500, T0S - 65]] }));
    w.store.set('live:v1:YQM:arr', JSON.stringify({ v: 1, rows: {
      abc123: { fl: 'AC8602', cs: 'JZA602', o: 'YUL', d: 'YQM', up: T0S - 65, dn: T0S + 300, st: 0, at: T0S },
      zzz999: { fl: 'PD2293', cs: 'POE2293', o: 'YYZ', d: 'YQM', up: T0S - 100, dn: T0S - 50, st: 0, at: T0S } } }));

    await w.tick(0);
    assert.equal(w.calls.length, 1, 'one request');
    assert.equal(w.calls[0].u, WB_URL);
    assert.equal(w.calls[0].init.headers['x-api-key'], KEY);
    // Wingbits refuses a request with no User-Agent at its edge (an HTML 403,
    // the key never read), and a Workers fetch sends none of its own
    assert.equal(w.calls[0].init.headers['User-Agent'],
      'OrionConnected-FIDS/1.0 (Cloudflare Worker; +https://fids.orionconnected.com)');
    assert.equal(w.calls[0].counter.req, 1, 'the call was claimed before it was made');

    assert.deepEqual(w.json(N_KEY), { req: 1, last: Math.floor(T0 / 60000) });
    const puts = w.ops.filter((o) => o[0] === 'put');
    assert.deepEqual(puts.map((o) => o[1]), [N_KEY, 'wingbits-test/log/2026-12-08T15'], 'two writes: the claim and the hour log');
    assert.ok(puts.every((o) => o[2] === 45 * 86400), 'kept 45 days');

    const log = w.json('wingbits-test/log/2026-12-08T15');
    assert.equal(log.s.length, 1);
    const s = log.s[0];
    assert.equal(s.m, T0);
    assert.equal(s.st, 200);
    assert.equal(s.n, 5, 'all five returned');
    assert.equal(s.hi, 1, 'the overflight counted, not kept');
    assert.equal(s.far, 1, 'the one beyond 40 km counted, not kept');
    assert.equal(s.ac.length, 3);
    const legKey = s.legs[0];
    assert.match(legKey, /^A:AC8602:\d+$/);

    const fin = s.ac.find((a) => a.h === 'c0538a');
    for (const [k, v] of Object.entries({ f: 'JZA602', la: 46.096, lo: -64.7074, ab: 625, ag: 700, og: 0, gs: 132,
      th: 61.2, sq: '3421', c: 'A3', t: 'adsb_icao', ra: '2026-12-08T14:59:58Z', re: '06', m: legKey, mb: 'hex' })) {
      assert.deepEqual(fin[k], v, k);
    }
    assert.ok(fin.rw > 0.5 && fin.rw < 2, 'about 1.5 km from the 06 end: ' + fin.rw);
    assert.ok(fin.xt < 0.3, 'on the extended centreline: ' + fin.xt);
    assert.ok(fin.km > 1 && fin.km < 6);
    const taxi = s.ac.find((a) => a.h === 'c07c2e');
    assert.equal(taxi.ab, 'ground');
    assert.equal(taxi.og, 1);
    assert.equal(taxi.m, undefined, 'not this movement');
    const veh = s.ac.find((a) => a.h === '~2a01f0');
    assert.equal(veh.og, 1);
    assert.equal(veh.c, 'C1');

    const leg = log.legs[legKey];
    assert.equal(leg.dir, 'A');
    assert.equal(leg.fl, 'AC8602');
    assert.equal(leg.gate, '2');
    assert.equal(leg.far, 'YUL');
    assert.deepEqual(leg.hex, ['c0538a']);
    assert.deepEqual(leg.cs, ['JZA602']);
    assert.equal(leg.r, 'CGJZK');
    assert.equal(leg.ans.length, 1);
    const ans = leg.ans[0];
    for (const [k, v] of Object.entries({ at: T0 - 60000, by: 'flight:AC8602', hex: 'c0538a', cs: 'JZA602', r: 'CGJZK',
      ty: 'CRJ9', la: 46.09, lo: -64.73, alt: 1500, gs: 140, trk: 60, vr: -700, pt: T0 - 65000 })) {
      assert.deepEqual(ans[k], v, k);
    }
    assert.deepEqual(leg.live, { id: 'abc123', fl: 'AC8602', cs: 'JZA602', up: T0S - 65, dn: T0S + 300, st: 0 });
    assert.deepEqual(leg.trk.abc123.pts, [[46.05, -64.85, 3000, T0S - 300], [46.09, -64.73, 1500, T0S - 65]]);
    assert.deepEqual(leg.trk.abc123.mv, { ap: 'YQM', up: T0S - 65 });

    // the next minute adds a sample to the same hour; the same FR24 answer is not repeated
    await w.tick(1);
    assert.equal(w.calls.length, 2);
    const log2 = w.json('wingbits-test/log/2026-12-08T15');
    assert.equal(log2.s.length, 2);
    assert.equal(log2.legs[legKey].ans.length, 1);
    assert.equal(log2.legs[legKey].trk.abc123.pts.length, 2);
    assert.equal(w.json(N_KEY).req, 2);
    // nothing was ever asked of FR24, cyqm.ca or AeroDataBox (the fetch stub throws on them)
    assert.ok(w.calls.every((c) => c.u === WB_URL));
  });
});

test('inside a departure window, by the scheduled time and by a revised one', async () => {
  await withWorld(async (w) => {
    putList(w, 'arrivals', []);
    putList(w, 'departures', [row(w.wall, 'AC1987', -5), row(w.wall, 'PD2294', 15)]);
    await w.tick(0);
    assert.equal(w.calls.length, 1);
    let log = w.json('wingbits-test/log/2026-12-08T15');
    assert.deepEqual(log.s[0].legs.map((k) => k.split(':').slice(0, 2).join(':')), ['D:AC1987']);
    assert.equal(log.legs[log.s[0].legs[0]].dir, 'D');
    // a departure delayed an hour moves on its revised time
    putList(w, 'departures', [row(w.wall, 'AC1987', -70, 'Delayed', 75)]);
    await w.tick(10);
    assert.equal(w.calls.length, 2);
    log = w.json('wingbits-test/log/2026-12-08T15');
    assert.equal(log.s.length, 2);
  });
});

test('one call per cron minute, and the daily cap holds', async () => {
  await withWorld(async (w, mod) => {
    putList(w, 'arrivals', [row(w.wall, 'AC8602', 10)]);
    await w.tick(0);
    await w.tick(0);   // the same minute again
    assert.equal(w.calls.length, 1, 'a minute is asked once');
    w.store.set(N_KEY, JSON.stringify({ req: 550, last: 0 }));
    await w.tick(1);
    assert.equal(w.calls.length, 1, 'at the cap: no call');
    assert.equal(w.json(N_KEY).req, 550, 'and no claim');
    w.env.WINGBITS_DAILY_CAP = '551';
    await w.tick(2);
    assert.equal(w.calls.length, 2);
    // whatever the var says, never above 640 a day
    w.env.WINGBITS_DAILY_CAP = '100000';
    w.store.set(N_KEY, JSON.stringify({ req: 640, last: 0 }));
    await w.tick(3);
    assert.equal(w.calls.length, 2);
    // a missing or unreadable cap is no calls
    w.store.delete(N_KEY);
    for (const v of [undefined, '', 'lots', '-5']) {
      w.env.WINGBITS_DAILY_CAP = v;
      assert.equal((await mod.wingbitsTestCron({ scheduledTime: w.at(4) }, w.env)).why, 'cap');
    }
    assert.equal(w.calls.length, 2);
    // a counter that cannot be read is not zero
    w.env.WINGBITS_DAILY_CAP = '550';
    w.kvGetThrows = (k) => k === N_KEY;
    assert.equal((await mod.wingbitsTestCron({ scheduledTime: w.at(5) }, w.env)).why, 'kv');
    assert.equal(w.calls.length, 2);
    // a new UTC day starts a new count
    w.kvGetThrows = null;
    w.store.set(N_KEY, JSON.stringify({ req: 550, last: 0 }));
    putList(w, 'arrivals', [row(w.wall, 'AC8699', 9 * 60 + 10)], T0 + 9 * 3600000);
    await w.tick(9 * 60);   // 00:00 UTC on the 9th
    assert.equal(w.calls.length, 3);
    assert.equal(w.json('wingbits-test/n/2026-12-09').req, 1);
  });
});

test('401, 402 and 403 stop the day', async () => {
  const MIDNIGHT = Date.UTC(2026, 11, 9);
  for (const status of [401, 402, 403]) {
    await withWorld(async (w, mod) => {
      putList(w, 'arrivals', [row(w.wall, 'AC8602', 10)]);
      w.answer = { status, body: { statusCode: status, error: 'Unauthorized', message: 'Invalid API key' } };
      await w.tick(0);
      assert.equal(w.calls.length, 1);
      // the counter keeps the claim only; the stop is in the pause key
      assert.deepEqual(w.json(N_KEY), { req: 1, last: Math.floor(T0 / 60000) });
      assert.deepEqual(w.json('wingbits-test/pause'), { at: T0, until: MIDNIGHT, stop: status });
      assert.equal(w.ops.find((o) => o[0] === 'put' && o[1] === 'wingbits-test/pause')[2], (MIDNIGHT - T0) / 1000,
        'the stop key expires at 00:00 UTC');
      assert.deepEqual(w.ops.filter((o) => o[0] === 'put-429'), [], 'no key written twice inside a second');
      assert.ok(w.logs.some((l) => l === `[WINGBITS] no answer: ${status}`));
      w.answer = { status: 200, body: WB_ANSWER };
      await w.tick(1);
      await w.tick(30);
      assert.equal(w.calls.length, 1, `nothing more after a ${status} that day`);
      assert.equal((await mod.wingbitsTestCron({ scheduledTime: w.at(20) }, w.env)).why, 'stopped');
      // the minute it failed is still logged, with its status and no aircraft
      const log = w.json('wingbits-test/log/2026-12-08T15');
      assert.equal(log.s.length, 1);
      assert.equal(log.s[0].st, status);
      assert.equal(log.s[0].n, null);
      assert.deepEqual(log.s[0].ac, []);
      // what the refusal said is kept, so an API answer (JSON) and an edge
      // block (HTML) can be told apart
      assert.equal(log.s[0].err.ct, 'application/json');
      assert.match(log.s[0].err.b, /Invalid API key/);
      // the next UTC day asks again
      putList(w, 'arrivals', [row(w.wall, 'AC8699', 9 * 60 + 10)], T0 + 9 * 3600000);
      await w.tick(9 * 60);
      assert.equal(w.calls.length, 2);
    });
  }
});

test('a refusal at the edge (HTML, no JSON) is recorded as such, and a key echoed back is cut out', async () => {
  await withWorld(async (w) => {
    putList(w, 'arrivals', [row(w.wall, 'AC8602', 10)]);
    w.answer = { status: 403, headers: { 'Content-Type': 'text/html' },
      body: '<html>\n<head><title>403 Forbidden</title></head>\n<body>\n<center><h1>403 Forbidden</h1></center>\n</body>\n</html>\n' };
    await w.tick(0);
    const s0 = w.json('wingbits-test/log/2026-12-08T15').s[0];
    assert.equal(s0.st, 403);
    assert.equal(s0.err.ct, 'text/html');
    assert.equal(s0.err.b, '<html> <head><title>403 Forbidden</title></head> <body> <center><h1>403 Forbidden</h1></center> </body> </html>');
  });
  await withWorld(async (w) => {
    putList(w, 'arrivals', [row(w.wall, 'AC8602', 10)]);
    w.answer = { status: 401, body: { statusCode: 401, error: 'Unauthorized', message: 'Invalid API key ' + KEY + ' ' + 'x'.repeat(400) } };
    await w.tick(0);
    const s0 = w.json('wingbits-test/log/2026-12-08T15').s[0];
    assert.ok(!s0.err.b.includes(KEY), 'the key never reaches the log');
    assert.match(s0.err.b, /Invalid API key \[key\]/);
    assert.ok(s0.err.b.length <= 160);
    assert.ok(!JSON.stringify(w.json('wingbits-test/log/2026-12-08T15')).includes(KEY));
  });
});

test('a good answer carries no err note', async () => {
  await withWorld(async (w) => {
    putList(w, 'arrivals', [row(w.wall, 'AC8602', 10)]);
    await w.tick(0);
    const s0 = w.json('wingbits-test/log/2026-12-08T15').s[0];
    assert.equal(s0.st, 200);
    assert.equal('err' in s0, false);
  });
});

test('one write a second per KV key: a 401 answered at once still stops the next minute', async () => {
  await withWorld(async (w) => {
    // the fixture keeps the KV limit: a second write to one key inside a second throws
    await w.kv.put('fixture/probe', '1');
    await assert.rejects(w.kv.put('fixture/probe', '2'), /429 Too Many Requests/);
    w.atMs(999);
    await assert.rejects(w.kv.put('fixture/probe', '3'), /429 Too Many Requests/);
    w.atMs(1000);
    await w.kv.put('fixture/probe', '4');
    assert.equal(w.store.get('fixture/probe'), '4');

    putList(w, 'arrivals', [row(w.wall, 'AC8602', 10)]);
    // the 401 comes back in the same instant the claim was written
    w.answer = { status: 401, body: { statusCode: 401, error: 'Unauthorized', message: 'Invalid API key' } };
    w.ops.length = 0;
    await w.tick(1);
    assert.equal(w.calls.length, 1);
    assert.deepEqual(w.ops.filter((o) => o[0] === 'put-429'), [], 'every write landed');
    const puts = w.ops.filter((o) => o[0] === 'put').map((o) => o[1]);
    assert.equal(new Set(puts).size, puts.length, 'no key written twice in the run: ' + puts.join(', '));
    w.answer = { status: 200, body: WB_ANSWER };
    await w.tick(2);
    assert.equal(w.calls.length, 1, 'the next minute is stopped');
  });
  // and no outcome writes one key twice in a run
  for (const answer of [{ status: 200, body: WB_ANSWER }, { status: 429, body: '{}' }, { status: 500, body: 'x' },
    { status: 200, body: 'not json' }, 'throw']) {
    await withWorld(async (w) => {
      putList(w, 'arrivals', [row(w.wall, 'AC8602', 10)]);
      w.answer = answer;
      await w.tick(0);
      assert.equal(w.calls.length, 1);
      assert.deepEqual(w.ops.filter((o) => o[0] === 'put-429'), [], JSON.stringify(answer).slice(0, 40));
    });
  }
});

test('a pause key that cannot be read is no call', async () => {
  await withWorld(async (w, mod) => {
    putList(w, 'arrivals', [row(w.wall, 'AC8602', 10)]);
    w.kvGetThrows = (k) => k === 'wingbits-test/pause';
    assert.equal((await mod.wingbitsTestCron({ scheduledTime: w.at(0) }, w.env)).why, 'kv');
    assert.equal(w.calls.length, 0);
    assert.equal(w.json(N_KEY), null, 'nothing claimed');
  });
});

test('429 pauses until its Retry-After, or an hour without one', async () => {
  await withWorld(async (w) => {
    putList(w, 'arrivals', [row(w.wall, 'AC8602', 15)]);
    w.answer = { status: 429, body: { statusCode: 429, error: 'Too Many Requests', message: 'Rate limit exceeded' }, headers: { 'Retry-After': '120' } };
    await w.tick(0);
    assert.equal(w.calls.length, 1);
    const p = w.json('wingbits-test/pause');
    assert.equal(p.until, T0 + 120000);
    assert.equal(w.ops.find((o) => o[0] === 'put' && o[1] === 'wingbits-test/pause')[2], 120, 'the pause key expires with it');
    assert.equal(p.stop, undefined, 'a 429 is not a stop');
    assert.equal(w.json('wingbits-test/log/2026-12-08T15').s[0].st, 429);
    w.answer = { status: 200, body: WB_ANSWER };
    await w.tick(1);
    assert.equal(w.calls.length, 1, 'paused');
    await w.tick(3);
    assert.equal(w.calls.length, 2, 'asked again after the pause');
    // no Retry-After: an hour
    w.answer = { status: 429, body: '{}' };
    await w.tick(4);
    assert.equal(w.json('wingbits-test/pause').until, T0 + 4 * 60000 + 3600000);
    await w.tick(20);
    assert.equal(w.calls.length, 3);
  });
  await withWorld(async (w, mod) => {
    assert.equal(mod.wbtRetryAfterS('5', T0), 60, 'at least a minute');
    assert.equal(mod.wbtRetryAfterS(new Date(T0 + 600000).toUTCString(), T0), 600, 'a date works too');
    assert.equal(mod.wbtRetryAfterS('later', T0), 3600);
    assert.equal(mod.wbtRetryAfterS(String(90 * 86400), T0), 31 * 86400, 'never longer than 31 days');
  });
});

test('a failed or unreadable answer is an error, counted, and the next minute asks again', async () => {
  await withWorld(async (w) => {
    putList(w, 'arrivals', [row(w.wall, 'AC8602', 10)]);
    w.answer = 'throw';
    await w.tick(0);
    w.answer = { status: 500, body: { statusCode: 500, error: 'Internal Server Error', message: 'x' } };
    await w.tick(1);
    w.answer = { status: 200, body: 'not json' };
    await w.tick(2);
    w.answer = { status: 200, body: WB_ANSWER };
    await w.tick(3);
    assert.equal(w.calls.length, 4);
    assert.deepEqual(w.json(N_KEY), { req: 4, last: Math.floor(T0 / 60000) + 3 });
    assert.equal(w.json('wingbits-test/pause'), null, 'neither a pause nor a stop');
    // each sample keeps its status, and n null when no usable answer came back
    const s = w.json('wingbits-test/log/2026-12-08T15').s;
    assert.deepEqual(s.map((x) => [x.st, x.n]), [[0, null], [500, null], [200, null], [200, 5]]);
    assert.ok(w.logs.includes('[WINGBITS] no answer: fetch'));
  });
});

test('an hour log that cannot be read, or is stale, is not written over: the minute goes to its own key', async () => {
  const HOUR = 'wingbits-test/log/2026-12-08T15';
  const M0 = Math.floor(T0 / 60000);
  // a read that fails
  await withWorld(async (w) => {
    putList(w, 'arrivals', [row(w.wall, 'AC8602', 10)]);
    await w.tick(0);
    w.kvGetThrows = (k) => k === HOUR;
    await w.tick(1);
    w.kvGetThrows = null;
    assert.equal(w.json(HOUR).s.length, 1, 'the hour is untouched');
    const own = w.json(`${HOUR}-${M0 + 1}`);
    assert.equal(own.s.length, 1);
    assert.equal(own.s[0].m, T0 + 60000);
  });
  // a stale copy: another location still reads the hour as it was before
  // minute 1 was added
  await withWorld(async (w) => {
    putList(w, 'arrivals', [row(w.wall, 'AC8602', 10)]);
    await w.tick(0);
    const old = w.store.get(HOUR);
    await w.tick(1);
    assert.equal(w.json(HOUR).s.length, 2);
    w.store.set(HOUR, old);
    w.ops.length = 0;
    await w.tick(2);
    assert.equal(w.store.get(HOUR), old, 'not written over with a copy that lacks minute 1');
    assert.deepEqual(w.ops.filter((o) => o[0] === 'put').map((o) => o[1]), [N_KEY, `${HOUR}-${M0 + 2}`]);
    assert.equal(w.json(`${HOUR}-${M0 + 2}`).s[0].m, T0 + 120000);
    // the next hour starts its own copy again
    putList(w, 'arrivals', [row(w.wall, 'AC8603', 70)]);
    await w.tick(60);
    assert.equal(w.json('wingbits-test/log/2026-12-08T16').s.length, 1);
  });
});

test('one hour log holds the hour when every read is current', async () => {
  await withWorld(async (w) => {
    putList(w, 'arrivals', [row(w.wall, 'AC8602', 15)]);
    for (let m = 0; m < 5; m++) await w.tick(m);
    assert.equal(w.json('wingbits-test/log/2026-12-08T15').s.length, 5);
    assert.equal([...w.store.keys()].filter((k) => k.startsWith('wingbits-test/log/')).length, 1);
  });
});

test('scheduled() never throws, and reaches no host but Wingbits with every other key bound', async () => {
  await withWorld(async (w, mod) => {
    putList(w, 'arrivals', [row(w.wall, 'AC8602', 10)]);
    putList(w, 'departures', [row(w.wall, 'AC1987', 0)]);
    await w.tick(0);
    assert.deepEqual(w.calls.map((c) => c.u), [WB_URL]);
    // an error anywhere in the sampler is caught and logged, never thrown
    Object.defineProperty(w.env, 'WINGBITS_TEST_UNTIL', { get() { throw new Error('boom (fixture)'); } });
    await assert.doesNotReject(mod.default.scheduled({ cron: '* * * * *', scheduledTime: w.at(1) }, w.env, {}));
    assert.ok(w.logs.includes('[WINGBITS] error: boom (fixture)'));
    assert.equal(w.calls.length, 1);
  });
});

test('the geometry: runway ends and the 06/24 centreline', async () => {
  const mod = await load();
  const end06 = mod.wbtGeo(46.10599, -64.6943);
  assert.equal(end06.re, '06');
  assert.equal(end06.rw, 0);
  assert.equal(end06.xt, 0);
  const end24 = mod.wbtGeo(46.1262, -64.66766);
  assert.equal(end24.re, '24');
  assert.equal(end24.xt, 0);
  assert.ok(Math.abs(mod.wbtGeo(46.1122, -64.6786).km) < 0.01, 'the radius centre is 0 km from the field');
  // 10 km out on the extended centreline beyond the 24 end
  const dx = (-64.66766 + 64.6943), dy = (46.1262 - 46.10599);
  const k = 10 / mod.wbtGeo(46.1262 + dy, -64.66766 + dx).rw;
  const far = mod.wbtGeo(46.1262 + dy * k, -64.66766 + dx * k);
  assert.ok(Math.abs(far.rw - 10) < 0.2, String(far.rw));
  assert.ok(far.xt < 0.1, String(far.xt));
  assert.equal(far.re, '24');
  // og forms and a callsign with trailing spaces
  const a = mod.wbtAircraft({ h: 'ABC123', f: ' ACA123 ', la: '46.1', lo: '-64.7', og: 'false', ab: '1200', br: -640 });
  assert.deepEqual([a.h, a.f, a.la, a.lo, a.og, a.ab, a.br], ['abc123', 'ACA123', 46.1, -64.7, 0, 1200, -640]);
  assert.equal(mod.wbtAircraft({ h: 'x', og: true }), null, 'no position, not kept');
  assert.equal(mod.wbtAircraft({ h: 'x', la: 46.1, lo: -64.7 }).og, null, 'unknown stays unknown');
});
