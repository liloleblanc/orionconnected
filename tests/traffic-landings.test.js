'use strict';
// ═══════════════════════════════════════════════════════════════════════════
// THE AIR TRAFFIC SCREEN'S LANDINGS: GET|HEAD /traffic/<IATA>/landings?f=
// (workers/traffic-landings.js, reached through worker-entry.js)
//
// For at most two board flights, what the FR24 fixes the boards have ALREADY
// paid for say about that leg near the airport: the newest airborne point, the
// touchdown and stand notes, and the newest points on the ground. Read from
// KV (trkix:v1 and trk:v1 records the proxy writes) and nothing else: no
// request of any kind, no write, never the leg id, an address, a registration
// or a callsign.
// ═══════════════════════════════════════════════════════════════════════════
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ROOT = path.resolve(__dirname, '..');
const rd = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const MODULE = rd('workers/traffic-landings.js');
const WORKER = rd('worker-entry.js');
const REF = { lat: 46.1122, lon: -64.6786 };
const BOARD = 'https://fids.example.com';
const LEG_ID = '3a1b2c3d';

let mod = null;
async function landings() {
  if (!mod) mod = await import(pathToFileURL(path.join(ROOT, 'workers', 'traffic-landings.js')).href);
  mod._trafficLandingsReset();
  return mod;
}
let entry = null;
async function site() {
  if (!entry) entry = (await import(pathToFileURL(path.join(ROOT, 'worker-entry.js')).href)).default;
  return entry;
}

// A point km from the airport on a bearing.
function dest(km, brg) {
  const R = 6371.0;
  const r = Math.PI / 180;
  const dr = km / R;
  const b = brg * r;
  const la1 = REF.lat * r;
  const lo1 = REF.lon * r;
  const la2 = Math.asin(Math.sin(la1) * Math.cos(dr) + Math.cos(la1) * Math.sin(dr) * Math.cos(b));
  const lo2 = lo1 + Math.atan2(Math.sin(b) * Math.sin(dr) * Math.cos(la1), Math.cos(dr) - Math.sin(la1) * Math.sin(la2));
  return [Math.round(la2 / r * 1e4) / 1e4, Math.round(lo2 / r * 1e4) / 1e4];
}

// The Rouge leg of AC1986 (filed by FR24 as RV1986), into Moncton on 24: far
// out, 8 nm out two minutes ago, a ground point from before this approach,
// the touchdown a minute ago and a taxi point 20 s ago.
function rouge(nowS, extra) {
  return Object.assign({
    f: 'RV1986', o: 'YYZ', d: 'YQM',
    pts: [
      [...dest(74, 260), 24000, nowS - 900],
      [...dest(14.8, 42), 2600, nowS - 120],
      [...dest(1.0, 30), 0, nowS - 400],
      [...dest(1.6, 40), 0, nowS - 60],
      [...dest(0.4, 330), 0, nowS - 20],
    ],
    mv: { ap: 'YQM', dn: nowS - 60, up: nowS - 120, st: nowS - 5 },
  }, extra || {});
}

// KV: what the proxy wrote, every read counted; a write fails the test.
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
      if (o && o.type === 'json') return typeof v === 'string' ? JSON.parse(v) : JSON.parse(JSON.stringify(v));
      return typeof v === 'string' ? v : JSON.stringify(v);
    },
    async put() { throw new Error('the landings route never writes'); },
    async delete() { throw new Error('the landings route never deletes'); },
    async list() { throw new Error('the landings route never lists'); },
  };
}
function store(nowS, rec) {
  return { ['trkix:v1:RV1986']: LEG_ID, ['trk:v1:' + LEG_ID]: rec || rouge(nowS) };
}

async function ask(m, q, env, init, host) {
  return m.trafficLandings(new Request((host || BOARD) + '/traffic/YQM/landings' + (q || ''), init), env, {});
}

test('a Moncton arrival: the newest airborne point, the touchdown and stand notes, the newest points on the ground', async () => {
  const m = await landings();
  const nowS = Math.floor(Date.now() / 1000);
  const env = { FIDS_LIVE_FLIGHTS: kv(store(nowS)) };
  const r = await ask(m, '?f=AC1986', env);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('Cache-Control'), 'no-store');
  assert.equal(r.headers.get('X-Robots-Tag'), 'noindex');
  const j = await r.json();
  assert.deepEqual(Object.keys(j).sort(), ['ap', 'legs', 'next', 'now', 'st']);
  assert.equal(j.ap, 'YQM');
  assert.equal(j.st, 'ok');
  assert.equal(j.next, 10);
  assert.ok(Math.abs(j.now - nowS) <= 2, 'the Worker clock, epoch s');
  assert.equal(j.legs.length, 1);
  const leg = j.legs[0];
  assert.deepEqual(Object.keys(leg).sort(), ['air', 'dn', 'f', 'gnd', 'st']);
  assert.equal(leg.f, 'AC1986', 'the board number asked, never the FR24 label');
  // the 40 nm point is not the airborne point: the 8 nm one is
  assert.deepEqual(leg.air, [...dest(14.8, 42), 2600, nowS - 120]);
  assert.equal(leg.dn, nowS - 60);
  assert.equal(leg.st, nowS - 5);
  // on the ground from a minute before the airborne point: the touchdown and the taxi, oldest first
  // (the ground point from before this approach is left out)
  assert.deepEqual(leg.gnd, [[...dest(1.6, 40), nowS - 60], [...dest(0.4, 330), nowS - 20]]);
});

test('the answer never carries the leg id, an address, a registration or a callsign', async () => {
  const m = await landings();
  const nowS = Math.floor(Date.now() / 1000);
  const rec = rouge(nowS, { hex: 'c0507a', reg: 'C-FYQM', callsign: 'ROU1986', fr24_id: LEG_ID });
  const env = { FIDS_LIVE_FLIGHTS: kv(store(nowS, rec)) };
  const text = await (await ask(m, '?f=AC1986', env)).text();
  for (const w of [LEG_ID, 'c0507a', 'C-FYQM', 'ROU1986', 'RV1986', 'YYZ', '"id"', '"hex"', '"reg"', '"cs"', '"mv"', '"o"', '"d"']) {
    assert.ok(!text.includes(w), 'names ' + w);
  }
});

test('a leg to another airport is not this one; a leg with no destination on file is', async () => {
  const m = await landings();
  const nowS = Math.floor(Date.now() / 1000);
  let j = await (await ask(m, '?f=AC1986', { FIDS_LIVE_FLIGHTS: kv(store(nowS, rouge(nowS, { d: 'YHZ' }))) })).json();
  assert.deepEqual(j.legs, [{ f: 'AC1986', air: null, dn: 0, st: 0, gnd: [] }]);
  m._trafficLandingsReset();
  j = await (await ask(m, '?f=AC1986', { FIDS_LIVE_FLIGHTS: kv(store(nowS, rouge(nowS, { d: null }))) })).json();
  assert.ok(j.legs[0].air, 'no destination: read');
  // touchdown notes of another airport are not this airport's
  m._trafficLandingsReset();
  j = await (await ask(m, '?f=AC1986', { FIDS_LIVE_FLIGHTS: kv(store(nowS, rouge(nowS, { mv: { ap: 'YHZ', dn: nowS - 60, st: nowS - 5 } }))) })).json();
  assert.equal(j.legs[0].dn, 0);
  assert.equal(j.legs[0].st, 0);
  assert.ok(j.legs[0].air);
});

test('a leg last seen here more than 30 minutes ago holds nothing; nor does a flight with no track', async () => {
  const m = await landings();
  const nowS = Math.floor(Date.now() / 1000);
  const old = rouge(nowS);
  old.pts = old.pts.map((q) => [q[0], q[1], q[2], q[3] - 1800]);
  let j = await (await ask(m, '?f=AC1986', { FIDS_LIVE_FLIGHTS: kv(store(nowS, old)) })).json();
  assert.deepEqual(j.legs, [{ f: 'AC1986', air: null, dn: 0, st: 0, gnd: [] }]);
  m._trafficLandingsReset();
  // the airborne point more than 20 minutes old is no airborne point
  const air = rouge(nowS);
  air.pts = air.pts.map((q) => (q[2] > 0 ? [q[0], q[1], q[2], nowS - 1300] : q));
  j = await (await ask(m, '?f=AC1986', { FIDS_LIVE_FLIGHTS: kv(store(nowS, air)) })).json();
  assert.equal(j.legs[0].air, null);
  m._trafficLandingsReset();
  j = await (await ask(m, '?f=PD2293', { FIDS_LIVE_FLIGHTS: kv(store(nowS)) })).json();
  assert.deepEqual(j.legs, [{ f: 'PD2293', air: null, dn: 0, st: 0, gnd: [] }]);
});

test('the flights: board numbers only, each once, at most two; none is a 400', async () => {
  const m = await landings();
  const nowS = Math.floor(Date.now() / 1000);
  const env = { FIDS_LIVE_FLIGHTS: kv(store(nowS)) };
  for (const q of ['', '?f=', '?f=ROU-1986', '?f=%3Cscript%3E', '?f=AC12345']) {
    const r = await ask(m, q, env);
    assert.equal(r.status, 400, q);
    assert.equal(await r.text(), 'Bad request');
  }
  const j = await (await ask(m, '?f=ac1986,AC1986,PD2293,WS3500', env)).json();
  assert.deepEqual(j.legs.map((l) => l.f), ['AC1986', 'PD2293'], 'the third flight is dropped');
});

test('an airport with no traffic screen is a 404; another method a 405; HEAD has no body', async () => {
  const m = await landings();
  const nowS = Math.floor(Date.now() / 1000);
  const env = { FIDS_LIVE_FLIGHTS: kv(store(nowS)) };
  let r = await m.trafficLandings(new Request(BOARD + '/traffic/YHZ/landings?f=AC1986'), env, {});
  assert.equal(r.status, 404);
  assert.equal(env.FIDS_LIVE_FLIGHTS.reads.length, 0, 'nothing read');
  r = await ask(m, '?f=AC1986', env, { method: 'POST', body: 'x' });
  assert.equal(r.status, 405);
  assert.equal(r.headers.get('Allow'), 'GET, HEAD');
  r = await ask(m, '?f=AC1986', env, { method: 'HEAD' });
  assert.equal(r.status, 200);
  assert.equal(await r.text(), '');
  // other paths are not this module's
  for (const p of ['/traffic/YQM', '/traffic/YQM/landings/', '/traffic/yqm/landings']) {
    assert.equal(await m.trafficLandings(new Request(BOARD + p + '?f=AC1986'), env, {}), null, p);
  }
});

test('the planes map hosts never serve it', async () => {
  const m = await landings();
  const { RX_HOSTS } = await import(pathToFileURL(path.join(ROOT, 'workers', 'home-planes.js')).href);
  const nowS = Math.floor(Date.now() / 1000);
  const env = { FIDS_LIVE_FLIGHTS: kv(store(nowS)) };
  for (const h of RX_HOSTS) assert.equal(await ask(m, '?f=AC1986', env, undefined, 'https://' + h), null, h);
  assert.equal(env.FIDS_LIVE_FLIGHTS.reads.length, 0);
});

test('no store bound: st none and no legs; a store that fails: a 503 with st err', async () => {
  const m = await landings();
  let r = await ask(m, '?f=AC1986', {});
  assert.equal(r.status, 200);
  let j = await r.json();
  assert.equal(j.st, 'none');
  assert.deepEqual(j.legs, []);
  r = await ask(m, '?f=AC1986', { FIDS_LIVE_FLIGHTS: kv({}, { fail: true }) });
  assert.equal(r.status, 503);
  j = await r.json();
  assert.equal(j.st, 'err');
  assert.deepEqual(j.legs, []);
});

test('each flight is read at most once every 10 s, at most 3 index reads and 3 track reads', async () => {
  const m = await landings();
  const nowS = Math.floor(Date.now() / 1000);
  const env = { FIDS_LIVE_FLIGHTS: kv(store(nowS)) };
  await ask(m, '?f=AC1986', env);
  const first = env.FIDS_LIVE_FLIGHTS.reads.slice();
  // AC1986 is also filed as RV1986: two index reads, one track read
  assert.deepEqual(first, ['trkix:v1:AC1986', 'trkix:v1:RV1986', 'trk:v1:' + LEG_ID]);
  await ask(m, '?f=AC1986', env);
  assert.equal(env.FIDS_LIVE_FLIGHTS.reads.length, first.length, 'the second ask within 10 s reads nothing');
  // a number filed under three labels (AC7xxx: PB and QK)
  m._trafficLandingsReset();
  const many = kv({ 'trkix:v1:AC7501': 'a1', 'trkix:v1:PB7501': 'a2', 'trkix:v1:QK7501': 'a3' });
  await ask(m, '?f=AC7501', { FIDS_LIVE_FLIGHTS: many });
  assert.ok(many.reads.filter((k) => k.startsWith('trkix:v1:')).length <= 3);
  assert.ok(many.reads.filter((k) => k.startsWith('trk:v1:')).length <= 3);
  // with the clock 11 s on, it is read again
  const real = Date.now;
  try {
    Date.now = () => real() + 11000;
    await ask(m, '?f=AC1986', env);
  } finally {
    Date.now = real;
  }
  assert.equal(env.FIDS_LIVE_FLIGHTS.reads.length, first.length * 2);
});

test('through the Worker: the board host answers it; the receiver route is untouched', async () => {
  const w = await site();
  (await landings())._trafficLandingsReset();
  const nowS = Math.floor(Date.now() / 1000);
  const env = {
    FIDS_LIVE_FLIGHTS: kv(store(nowS)),
    FIDS_PRIVATE: { get: async () => null, head: async () => null, put: async () => { throw new Error('no write'); } },
    ASSETS: { fetch: async () => new Response('Not Found', { status: 404 }) },
  };
  const r = await w.fetch(new Request(BOARD + '/traffic/YQM/landings?f=AC1986'), env, { waitUntil() {} });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.st, 'ok');
  assert.equal(j.legs[0].dn, nowS - 60);
});

test('the code: read-only, two kinds of key, no request, no paid route', () => {
  const code = MODULE.replace(/\/\/[^\n]*/g, '');
  for (const w of ['fetch(', '.put(', '.delete(', '.list(', 'adsbAnswer', 'adsbans:', 'acmem:', 'live:v1', 'caches.']) {
    assert.ok(!code.includes(w), 'names ' + w);
  }
  const gets = [...code.matchAll(/kv\.get\(([^,)]+)/g)].map((m) => m[1].trim());
  assert.deepEqual(gets, ["'trkix:v1:' + name", "'trk:v1:' + id"]);
  assert.match(MODULE, /^import \{ RX_HOSTS, RX_TRAFFIC \} from '\.\/home-planes\.js';$/m);
  assert.match(MODULE, /^import \{ acMemKeysFor, liveKm \} from '\.\/fids-proxy\.js';$/m);
  assert.equal([...MODULE.matchAll(/^import /gm)].length, 2, 'two imports, both read-only helpers');
});

test('the Worker: imports the route and runs it after the planes map and before the hand-back', () => {
  assert.match(WORKER, /^import \{ trafficLandings \} from "\.\/workers\/traffic-landings\.js";$/m);
  const fetchAt = WORKER.indexOf('async fetch(request, env, ctx) {');
  const rx = WORKER.indexOf('const rx = await homePlanes(request, env, ctx);', fetchAt);
  const tl = WORKER.indexOf('const tl = await trafficLandings(request, env, ctx);', fetchAt);
  const back = WORKER.indexOf('if (HOME_RUN_FIRST.indexOf(path) >= 0', fetchAt);
  assert.ok(fetchAt > 0 && rx > fetchAt && tl > rx && back > tl);
  assert.ok(WORKER.slice(tl, back).includes('if (tl) return tl;'));
  // the receiver module never reads the FR24 store: the two meet only on the screen
  assert.ok(!rd('workers/home-planes.js').includes('FIDS_LIVE_FLIGHTS'));
  assert.doesNotMatch(rd('workers/home-planes.js'), /fr24|flightradar|\/adsb\//i);
  // the binding is the same namespace as the proxy's, and wrangler says what reads it
  assert.match(rd('wrangler.jsonc'), /FIDS_LIVE_FLIGHTS is READ \(never written\) by the air traffic\s*(\/\/\s*)?screen's landings/);
});
