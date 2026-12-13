'use strict';
// ═══════════════════════════════════════════════════════════════════════════
// THE AIR TRAFFIC SCREEN'S ROUTE: GET|HEAD /traffic/<IATA>
// (workers/home-planes.js rxTraffic, reached through worker-entry.js)
//
// The route serves the planes near one airport from the receiver's own list
// (rx/now.json) and nothing else: only an airport in RX_TRAFFIC, only direct
// ADS-B positions, only what the filter keeps, measured from the AIRPORT, and
// never the aircraft address, registration, owner, squawk, signal or anything
// that places the receiver. Each test runs a day after the last on a fake
// clock, so the once-a-minute watch note and the 10-minute key cache of one
// test never reach the next.
// ═══════════════════════════════════════════════════════════════════════════
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ROOT = path.resolve(__dirname, '..');
const rd = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const SHA = '2bfdb52a84cdc8ab09aa45678873b3164b5f817ebc497ffa3aa9493fc558b7c5';
const STAND_IN = 'stand-in-for-the-push-key';
const REF = { lat: 46.1122, lon: -64.6786 };
const BOARD = 'https://fids.example.com';

let entry = null;
async function site() {
  if (!entry) entry = (await import(pathToFileURL(path.join(ROOT, 'worker-entry.js')).href)).default;
  return entry;
}

// ── fakes: R2 (counts every call), the clock, the push key ────────────────
function r2() {
  const store = new Map();
  const calls = [];
  const bytes = (v) => (typeof v === 'string' ? new TextEncoder().encode(v) : new Uint8Array(v));
  const meta = (k, o) => ({ key: k, size: o.bytes.byteLength, uploaded: o.uploaded, httpMetadata: o.httpMetadata, customMetadata: o.customMetadata });
  return {
    store, calls,
    async put(k, v, opts) {
      calls.push(['put', k, opts || null]);
      const o = { bytes: bytes(v), uploaded: new Date(Date.now()), httpMetadata: (opts && opts.httpMetadata) || {}, customMetadata: (opts && opts.customMetadata) || {} };
      store.set(k, o);
      return meta(k, o);
    },
    async get(k) {
      calls.push(['get', k]);
      const o = store.get(k);
      if (!o) return null;
      const b = o.bytes.slice();
      return Object.assign(meta(k, o), {
        body: new Response(b).body,
        text: async () => new TextDecoder().decode(b),
        arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength),
      });
    },
    async head(k) {
      calls.push(['head', k]);
      const o = store.get(k);
      return o ? meta(k, o) : null;
    },
    async delete(keys) {
      for (const k of [].concat(keys)) store.delete(k);
    },
    // the list, as if the PC pushed it ageS seconds ago
    seed(snap, ageS) {
      const text = typeof snap === 'string' ? snap : JSON.stringify(snap);
      store.set('rx/now.json', { bytes: bytes(text), uploaded: new Date(Date.now() - (ageS || 0) * 1000), httpMetadata: {}, customMetadata: {} });
    },
    count: (op, k) => calls.filter((c) => c[0] === op && c[1] === k).length,
  };
}

function setup() {
  const bucket = r2();
  const waits = [];
  const env = {
    FIDS_PRIVATE: bucket,
    ASSETS: { fetch: async () => new Response('Not Found', { status: 404 }) },
  };
  const ctx = { waitUntil: (p) => { waits.push(p); } };
  return { env, bucket, ctx, settle: () => Promise.all(waits.splice(0)) };
}

let epoch = Date.UTC(2027, 0, 1, 12, 0, 0);
async function onClock(fn, at) {
  const real = Date.now;
  epoch += 86400000;
  let t = at === undefined ? epoch : at(epoch);
  Date.now = () => t;
  try {
    return await fn({ add: (ms) => { t += ms; }, now: () => t });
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

// A point km from the airport on a bearing (the same sphere as the route).
function dest(km, brg) {
  const R = 6371.0;
  const r = Math.PI / 180;
  const dr = km / R;
  const b = brg * r;
  const la1 = REF.lat * r;
  const lo1 = REF.lon * r;
  const la2 = Math.asin(Math.sin(la1) * Math.cos(dr) + Math.cos(la1) * Math.sin(dr) * Math.cos(b));
  const lo2 = lo1 + Math.atan2(Math.sin(b) * Math.sin(dr) * Math.cos(la1), Math.cos(dr) - Math.sin(la1) * Math.sin(la2));
  return [la2 / r, lo2 / r];
}

// A plane km out on bearing brg (from the airport), flying trk.
function plane(o) {
  const [lat, lon] = dest(o.km, o.brg);
  const p = {
    hex: o.hex || 'c0507a', flight: o.flight === undefined ? 'PVL923  ' : o.flight,
    lat, lon, alt_baro: o.alt, gs: o.gs === undefined ? 180 : o.gs,
    track: ((o.trk % 360) + 360) % 360, baro_rate: o.vs === undefined ? 0 : o.vs,
    squawk: '4321', emergency: 'none', category: o.cat === undefined ? 'A2' : o.cat,
    seen_pos: o.seen === undefined ? 0.3 : o.seen,
    info: o.info || { reg: 'C-FPAL', type: 'DHC-8 402 NG', owner: 'Provincial Airlines' },
  };
  return Object.assign(p, o.extra || {});
}
const inbound = (km, brg, alt, extra) => plane(Object.assign({ km, brg, alt, trk: brg + 180, vs: -700 }, extra || {}));
const snap = (aircraft, extra) => Object.assign({ now: Date.now() / 1000, receiver: 'on', aircraft, nopos: 0, heard: aircraft.length, rate: 12.5 }, extra || {});

async function ask(env, ctx, q, init) {
  const w = await site();
  const r = await w.fetch(new Request(BOARD + '/traffic/YQM' + (q || ''), init), env, ctx);
  return r;
}
async function shown(aircraft, q, ageS) {
  const { env, bucket, ctx } = setup();
  bucket.seed(snap(aircraft), ageS || 0);
  const r = await ask(env, ctx, q);
  assert.equal(r.status, 200);
  return (await r.json()).planes;
}
const phaseOf = async (p) => {
  const planes = await shown([p]);
  return planes.length ? planes[0].ph : null;
};

// ── the route ─────────────────────────────────────────────────────────────
test('an airport with no traffic screen is a 404 before storage is read; another method is a 405 that says GET, HEAD', async () => {
  await onClock(async () => {
    const { env, bucket, ctx } = setup();
    bucket.seed(snap([inbound(8, 240, 2500)]));
    const w = await site();
    for (const code of ['YHZ', 'XXX', 'ABC']) {
      const r = await w.fetch(new Request(BOARD + '/traffic/' + code), env, ctx);
      assert.equal(r.status, 404, code);
      assert.equal(r.headers.get('Cache-Control'), 'no-store');
      assert.equal(r.headers.get('X-Robots-Tag'), 'noindex, nofollow');
    }
    assert.deepEqual(bucket.calls, [], 'no storage read for an unknown airport');
    for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) {
      const r = await w.fetch(new Request(BOARD + '/traffic/YQM', { method, body: method === 'DELETE' ? undefined : 'x' }), env, ctx);
      assert.equal(r.status, 405, method);
      assert.equal(r.headers.get('Allow'), 'GET, HEAD');
    }
    assert.deepEqual(bucket.calls, [], 'no storage read for a refused method');
  });
});

test('the map hosts never serve the route: there it is the map hosts own 404', async () => {
  await onClock(async () => {
    const { env, bucket, ctx } = setup();
    bucket.seed(snap([inbound(8, 240, 2500)]));
    const w = await site();
    for (const host of ['https://acadiecentre.orionconnected.com', 'https://adsb.orionconnected.com']) {
      const r = await w.fetch(new Request(host + '/traffic/YQM'), env, ctx);
      assert.equal(r.status, 404, host);
    }
    assert.equal(bucket.count('get', 'rx/now.json'), 0);
  });
});

test('the states: none (no list, or not a list), off, stale over 75 s, live; err when storage fails; each with its next', async () => {
  await onClock(async () => {
    const w = await site();
    // no list
    let s = setup();
    let r = await ask(s.env, s.ctx);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('Content-Type'), 'application/json');
    assert.equal(r.headers.get('Cache-Control'), 'no-store');
    assert.equal(r.headers.get('X-Robots-Tag'), 'noindex');
    assert.deepEqual(await r.json(), { ap: 'YQM', st: 'none', next: 60, planes: [] });
    // not JSON, or not a list
    for (const bad of ['not json', '[]', '{"now":1}', 'null']) {
      s = setup();
      s.bucket.seed(bad);
      r = await ask(s.env, s.ctx);
      const j = await r.json();
      assert.equal(j.st, 'none', bad);
      assert.equal(j.next, 60, bad);
    }
    // the receiver says it is off
    s = setup();
    s.bucket.seed(snap([inbound(8, 240, 2500)], { receiver: 'off' }), 2);
    r = await ask(s.env, s.ctx);
    assert.deepEqual(await r.json(), { ap: 'YQM', st: 'off', age: 2, next: 30, planes: [] });
    // 75 s is still live, past it stale and empty
    s = setup();
    s.bucket.seed(snap([inbound(8, 240, 2500, { seen: 0 })]), 75);
    r = await ask(s.env, s.ctx);
    let j = await r.json();
    assert.equal(j.st, 'live');
    assert.equal(j.age, 75);
    s = setup();
    s.bucket.seed(snap([inbound(8, 240, 2500, { seen: 0 })]), 76);
    r = await ask(s.env, s.ctx);
    assert.deepEqual(await r.json(), { ap: 'YQM', st: 'stale', age: 76, next: 30, planes: [] });
    // live: 5 s with a plane shown, 10 s without
    s = setup();
    s.bucket.seed(snap([inbound(8, 240, 2500)]), 1);
    j = await (await ask(s.env, s.ctx)).json();
    assert.equal(j.st, 'live');
    assert.equal(j.next, 5);
    assert.equal(j.planes.length, 1);
    s = setup();
    s.bucket.seed(snap([plane({ km: 50, brg: 90, alt: 37000, trk: 270 })]), 1);
    j = await (await ask(s.env, s.ctx)).json();
    assert.deepEqual(j, { ap: 'YQM', st: 'live', age: 1, next: 10, planes: [] });
    // storage that throws, or none bound
    s = setup();
    s.bucket.get = async () => { throw new Error('down'); };
    r = await ask(s.env, s.ctx);
    assert.equal(r.status, 503);
    assert.equal(r.headers.get('Cache-Control'), 'no-store');
    assert.deepEqual(await r.json(), { ap: 'YQM', st: 'err', next: 30, planes: [] });
    r = await w.fetch(new Request(BOARD + '/traffic/YQM'), { ASSETS: s.env.ASSETS }, s.ctx);
    assert.equal(r.status, 503);
  });
});

test('exactly one read of the list per request', async () => {
  await onClock(async () => {
    const { env, bucket, ctx } = setup();
    bucket.seed(snap([inbound(8, 240, 2500), inbound(20, 60, 6000, { hex: 'c0aaaa' })]));
    await ask(env, ctx);
    assert.equal(bucket.count('get', 'rx/now.json'), 1);
    await ask(env, ctx, '?w=1');
    assert.equal(bucket.count('get', 'rx/now.json'), 2);
  });
});

test('HEAD answers the same status and headers with no body, and never notes a watcher', async () => {
  await onClock(async () => {
    const { env, bucket, ctx, settle } = setup();
    bucket.seed(snap([inbound(8, 240, 2500)]));
    const r = await ask(env, ctx, '?w=1', { method: 'HEAD' });
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('Content-Type'), 'application/json');
    assert.equal(r.headers.get('Cache-Control'), 'no-store');
    assert.equal(await r.text(), '');
    await settle();
    assert.equal(bucket.count('put', 'rx/watch-traffic'), 0);
    const g = await ask(env, ctx, '?w=1');
    assert.equal(g.status, 200);
    await settle();
    assert.equal(bucket.count('put', 'rx/watch-traffic'), 1, 'the GET after it does');
  });
});

// ── the filter: distance, height, the lowest height, and the phases ───────
test('60 km out is kept and 60.01 km is not; 18,000 ft is kept and 18,001 ft is not', async () => {
  await onClock(async () => {
    assert.equal(await phaseOf(inbound(60, 250, 9000)), 'arr');
    assert.equal(await phaseOf(inbound(60.01, 250, 9000)), null);
    assert.equal(await phaseOf(inbound(55, 250, 18000, { vs: -800 })), 'arr');
    assert.equal(await phaseOf(inbound(55, 250, 18001, { vs: -800 })), null);
  });
});

test('the lowest height shown: 1,000 ft to 10 km, rising 60 ft a km to 30 km, then 3,000 ft; 2,000 ft for a plane climbing 300 ft/min or more', async () => {
  await onClock(async () => {
    assert.equal(await phaseOf(inbound(9.99, 240, 1000)), 'arr');
    assert.equal(await phaseOf(inbound(9.99, 240, 999)), null);
    assert.equal(await phaseOf(inbound(10.5, 240, 1031)), 'arr');
    assert.equal(await phaseOf(inbound(10.5, 240, 1029)), null);
    assert.equal(await phaseOf(inbound(29.5, 240, 2171)), 'arr');
    assert.equal(await phaseOf(inbound(29.5, 240, 2169)), null);
    assert.equal(await phaseOf(inbound(30.5, 240, 3001)), 'arr');
    assert.equal(await phaseOf(inbound(30.5, 240, 2999)), null);
    // climbing away: 299 ft/min keeps the 1,000 ft line, 300 ft/min raises it
    const out = (vs, alt) => plane({ km: 5, brg: 60, alt, trk: 60, vs });
    assert.equal(await phaseOf(out(299, 1500)), 'dep');
    assert.equal(await phaseOf(out(300, 1500)), null);
    assert.equal(await phaseOf(out(300, 2001)), 'dep');
  });
});

// A point against runway 24 at Moncton (06/24, landing toward the south-west):
// along metres from its threshold (negative before it, on the final) and side
// metres to the right of the landing direction; flat, as the route measures.
const RW0624 = [46.10599, -64.6943, 46.1262, -64.66766];
function onRw24(along, side) {
  const thr = [RW0624[2], RW0624[3]];
  const far = [RW0624[0], RW0624[1]];
  const m = 111195;
  const c = Math.cos(thr[0] * Math.PI / 180);
  const fx = (far[1] - thr[1]) * m * c;
  const fy = (far[0] - thr[0]) * m;
  const len = Math.hypot(fx, fy);
  const ux = fx / len;
  const uy = fy / len;
  const x = along * ux + side * uy;
  const y = along * uy - side * ux;
  return { lat: thr[0] + y / m, lon: thr[1] + x / (m * c), course: (Math.atan2(ux, uy) * 180 / Math.PI + 360) % 360 };
}
// A plane at that point, flying the landing course (off: degrees off it).
const at24 = (along, side, alt, o) => {
  const q = onRw24(along, side);
  o = o || {};
  return plane(Object.assign({ km: 1, brg: 0, alt, trk: q.course + (o.off || 0), vs: o.vs === undefined ? -700 : o.vs, gs: 140 }, o, { extra: Object.assign({ lat: q.lat, lon: q.lon }, o.extra || {}) }));
};

test('under the lowest height, two exceptions: an airline flight on a final to the threshold, and a kept plane climbing off a runway', async () => {
  await onClock(async () => {
    // on the final of runway 24, 3 km out at 600 ft, on course and descending: arriving
    assert.equal(await phaseOf(at24(-3000, 0, 600)), 'arr');
    assert.equal(await phaseOf(at24(-3000, 0, 600, { vs: 299 })), 'arr', 'not climbing 300 ft/min');
    assert.equal(await phaseOf(at24(-3000, 900, 600)), 'arr', 'within 926 m of the centreline');
    assert.equal(await phaseOf(at24(-8000, 0, 600)), 'arr', '8 km out, 9.7 km from the airport');
    assert.equal(await phaseOf(at24(-3000, 0, 600, { off: 29 })), 'arr', 'on the course within 30 degrees');
    // and not: off the centreline, off the course, too slow, climbing, too far out
    assert.equal(await phaseOf(at24(-3000, 1500, 600)), null, '1.5 km off the centreline');
    assert.equal(await phaseOf(at24(-3000, 0, 600, { off: 31 })), null, 'off the course');
    assert.equal(await phaseOf(at24(-3000, 0, 600, { gs: 59 })), null, 'under 60 kt');
    assert.equal(await phaseOf(at24(-3000, 0, 600, { vs: 300 })), null, 'climbing 300 ft/min, no keep');
    // no airline callsign: a plane with no number, its registration, a private owner
    assert.equal(await phaseOf(at24(-3000, 0, 600, { flight: '' })), null, 'no callsign');
    assert.equal(await phaseOf(at24(-3000, 0, 600, { flight: 'CFPAL', info: { reg: 'C-FPAL', type: 'DHC-8 402 NG', owner: 'An Airline' } })), null, 'the registration');
    assert.equal(await phaseOf(at24(-3000, 0, 600, { info: { reg: 'C-GXYZ', type: 'PC-12', owner: 'Private owner' } })), null, 'a private owner');
    // never past the threshold, never on the ground
    assert.equal(await phaseOf(at24(200, 0, 300)), null, 'just past the threshold');
    assert.equal(await phaseOf(at24(1500, 0, 50)), null, 'over the runway');
    assert.equal(await phaseOf(at24(-3000, 0, 'ground')), null, 'on the ground');
    // over 10 km from the airport the line holds for every plane (the final of
    // 24 passes 10 km from the airport some 8.3 km out)
    assert.equal(await phaseOf(at24(-8400, 0, 600)), null, '8.4 km out, 10.1 km from the airport');
  });
  await onClock(async () => {
    const { env, bucket, ctx } = setup();
    // learn its id while it is arriving at 2,500 ft
    bucket.seed(snap([at24(-6000, 0, 2500, { hex: 'c0cccc' })]));
    let j = await (await ask(env, ctx)).json();
    assert.equal(j.planes.length, 1);
    const kid = j.planes[0].id;
    // a go-around: 800 ft over runway 24, climbing 1,200 ft/min; only while the screen draws it
    const ga = at24(1000, 0, 800, { hex: 'c0cccc', vs: 1200 });
    bucket.seed(snap([ga]));
    j = await (await ask(env, ctx, '?keep=' + kid)).json();
    assert.deepEqual(j.planes.map((p) => [p.id, p.ph]), [[kid, 'keep']]);
    j = await (await ask(env, ctx)).json();
    assert.deepEqual(j.planes, [], 'not kept: not shown');
    // the same climb 3 km to the side of the runway is not a go-around
    bucket.seed(snap([at24(1000, 3000, 800, { hex: 'c0cccc', vs: 1200 })]));
    j = await (await ask(env, ctx, '?keep=' + kid)).json();
    assert.deepEqual(j.planes, []);
    // climbing 299 ft/min over the runway is no climb
    bucket.seed(snap([at24(1000, 0, 800, { hex: 'c0cccc', vs: 299, extra: {} })]));
    j = await (await ask(env, ctx, '?keep=' + kid)).json();
    assert.deepEqual(j.planes, []);
  });
});

test('the runways of the lowest height are the runways of the boards (AIRPORT_RUNWAYS)', async () => {
  const { RX_TRAFFIC } = await import(pathToFileURL(path.join(ROOT, 'workers', 'home-planes.js')).href);
  const vm = require('node:vm');
  const ctx = { window: {} };
  vm.createContext(ctx);
  vm.runInContext(rd('fids-current/js/airport-runways.js'), ctx);
  for (const ap of Object.keys(RX_TRAFFIC)) {
    assert.deepEqual(JSON.parse(JSON.stringify(RX_TRAFFIC[ap].rw)), JSON.parse(JSON.stringify(ctx.window.AIRPORT_RUNWAYS[ap])), ap);
  }
});

test('arriving: toward the airport within 60 degrees, under 1,500 ft + 330 ft a km, and under 10,000 ft or descending 500 ft/min', async () => {
  await onClock(async () => {
    const at = (off, alt, vs, km) => plane({ km: km || 40, brg: 240, alt, trk: 240 + 180 + off, vs: vs === undefined ? -700 : vs });
    assert.equal(await phaseOf(at(59.9, 8000)), 'arr');
    assert.equal(await phaseOf(at(-59.9, 8000)), 'arr');
    assert.equal(await phaseOf(at(60.1, 8000)), null);
    assert.equal(await phaseOf(at(-60.1, 8000)), null);
    // the height line, inside 30 km: over it a plane not coming down
    // 500 ft/min is only near the airport
    assert.equal(await phaseOf(at(0, 8090, -400, 20)), 'arr');
    assert.equal(await phaseOf(at(0, 8110, -400, 20)), 'loc');
    // over 10,000 ft it must be coming down
    assert.equal(await phaseOf(at(0, 12000, -500, 45)), 'arr');
    assert.equal(await phaseOf(at(0, 12000, -499, 45)), null);
  });
});

test('arriving: within 30 km, under 10,000 ft and coming down 500 ft/min is arriving on any track', async () => {
  await onClock(async () => {
    // an arrival from the west passing south of the field toward an end flown
    // from the east (logged at the real airport): too high for the height
    // line, or not pointed at the airport
    const pass = (km, brg, alt, vs) => plane({ km, brg, alt, trk: 87, vs });
    assert.equal(await phaseOf(pass(22.5, 241, 9500, -1728)), 'arr');
    assert.equal(await phaseOf(pass(13.48, 219, 7550, -1152)), 'arr');
    assert.equal(await phaseOf(pass(10.11, 186, 6575, -1024)), 'arr');
    assert.equal(await phaseOf(pass(11.33, 149, 5350, -1280)), 'arr');
    // flying away from the airport while coming down is no departure either
    assert.equal(await phaseOf(plane({ km: 12, brg: 60, alt: 6500, trk: 60, vs: -800 })), 'arr');
    // the edges: 500 ft/min, 30 km, 10,000 ft (south of the field, 81 degrees
    // off the way to it, so only this rule can make it arriving)
    assert.equal(await phaseOf(pass(13.48, 186, 7550, -499)), null);
    assert.equal(await phaseOf(pass(29.9, 186, 9900, -500)), 'arr');
    assert.equal(await phaseOf(pass(30.1, 186, 9900, -500)), null);
    assert.equal(await phaseOf(pass(20, 186, 10010, -900)), null);
    // still never under the lowest height
    assert.equal(await phaseOf(pass(9, 186, 900, -900)), null);
  });
});

test('departing: away within 60 degrees, within 12 km of the line out, under 2,500 ft + 600 ft a km, and not descending 500 ft/min', async () => {
  await onClock(async () => {
    const at = (off, alt, vs, km) => plane({ km: km || 12, brg: 60, alt, trk: 60 + off, vs: vs === undefined ? 1200 : vs });
    assert.equal(await phaseOf(at(59.9, 6500)), 'dep');
    assert.equal(await phaseOf(at(-59.9, 6500)), 'dep');
    assert.equal(await phaseOf(at(60.1, 6500)), null);
    // 40 km out the line allows asin(12 / 40), about 17.46 degrees
    assert.equal(await phaseOf(at(17.3, 8000, 1200, 40)), 'dep');
    assert.equal(await phaseOf(at(17.6, 8000, 1200, 40)), null);
    // the height line at 20 km is 14,500 ft
    assert.equal(await phaseOf(at(0, 14490, 1200, 20)), 'dep');
    assert.equal(await phaseOf(at(0, 14510, 1200, 20)), null);
    // coming down hard is not a departure (40 km out: nearer, it is arriving)
    assert.equal(await phaseOf(at(0, 6500, -499, 40)), 'dep');
    assert.equal(await phaseOf(at(0, 6500, -500, 40)), null);
  });
});

test('near the airport: within 30 km and under 2,000 ft + 330 ft a km, never over 10,000 ft', async () => {
  await onClock(async () => {
    const across = (km, alt) => plane({ km, brg: 150, alt, trk: 150 + 90, vs: 0 });
    assert.equal(await phaseOf(across(29.9, 5000)), 'loc');
    assert.equal(await phaseOf(across(30.1, 5000)), null);
    assert.equal(await phaseOf(across(10, 5290)), 'loc');
    assert.equal(await phaseOf(across(10, 5310)), null);
    assert.equal(await phaseOf(across(29, 9990)), 'loc');
    assert.equal(await phaseOf(across(29, 10010)), null);
  });
});

test('a plane the screen already draws (?keep=) stays while the filter has no phase for it; at most 20 ids, each 8 hex', async () => {
  await onClock(async () => {
    const { env, bucket, ctx } = setup();
    const near = inbound(8, 240, 2500, { hex: 'c0aaaa' });
    const passing = plane({ km: 40, brg: 150, alt: 9000, trk: 240, hex: 'c0bbbb' });
    bucket.seed(snap([near, passing]));
    let j = await (await ask(env, ctx)).json();
    assert.equal(j.planes.length, 1);
    const id = j.planes[0].id;
    // learn the passing plane id from a moment when it was arriving
    bucket.seed(snap([plane({ km: 40, brg: 150, alt: 9000, trk: 330, hex: 'c0bbbb' })]));
    j = await (await ask(env, ctx)).json();
    const kid = j.planes[0].id;
    assert.notEqual(kid, id);
    bucket.seed(snap([near, passing]));
    j = await (await ask(env, ctx, '?keep=' + kid)).json();
    assert.deepEqual(j.planes.map((p) => [p.id, p.ph]).sort(), [[id, 'arr'], [kid, 'keep']].sort());
    // not a keep: a bad id, the 21st id, an upper-case id (only when the id has
    // a letter to raise: about one day in 40 it is all digits, and its upper
    // case is the same id)
    const filler = Array.from({ length: 20 }, (_, i) => (0x10000000 + i).toString(16));
    const notKeeps = ['?keep=' + filler.join(',') + ',' + kid, '?keep=zz' + kid.slice(2)];
    if (/[a-f]/.test(kid)) notKeeps.push('?keep=' + kid.toUpperCase());
    for (const q of notKeeps) {
      j = await (await ask(env, ctx, q)).json();
      assert.deepEqual(j.planes.map((p) => p.id), [id], q);
    }
    // keep never brings back a plane under the lowest height or over 60 km
    bucket.seed(snap([plane({ km: 61, brg: 150, alt: 9000, trk: 240, hex: 'c0bbbb' })]));
    j = await (await ask(env, ctx, '?keep=' + kid)).json();
    assert.deepEqual(j.planes, []);
  });
});

// ── direct ADS-B only, and how old a position may be ──────────────────────
test('MLAT, TIS-B and rebroadcast positions are dropped; so are a non-ICAO address, a rotorcraft or anything not category A0 to A6', async () => {
  await onClock(async () => {
    const base = (extra) => inbound(8, 240, 2500, Object.assign({}, extra));
    assert.equal(await phaseOf(base({ extra: { type: 'adsb_icao' } })), 'arr');
    assert.equal(await phaseOf(base({ extra: { type: 'adsb_icao_nt' } })), 'arr');
    assert.equal(await phaseOf(base({ extra: { mlat: [], tisb: [] } })), 'arr');
    for (const extra of [{ type: 'mlat' }, { type: 'tisb_icao' }, { type: 'adsr_icao' }, { type: 'tisb_trackfile' },
      { mlat: ['lat', 'lon'] }, { tisb: ['lat'] }, { mlat: 'lat' }]) {
      assert.equal(await phaseOf(base({ extra })), null, JSON.stringify(extra));
    }
    assert.equal(await phaseOf(base({ hex: '~c0507a' })), null);
    assert.equal(await phaseOf(base({ hex: 'C0507A' })), null);
    assert.equal(await phaseOf(base({ cat: 'A7' })), null, 'rotorcraft');
    assert.equal(await phaseOf(base({ cat: 'B1' })), null, 'glider');
    assert.equal(await phaseOf(base({ cat: 'C1' })), null);
    assert.equal(await phaseOf(base({ cat: 'A0' })), 'arr');
    assert.equal(await phaseOf(base({ cat: null })), 'arr');
    assert.equal(await phaseOf(base({ extra: { alt_baro: 'ground' } })), null);
    assert.equal(await phaseOf(base({ extra: { lat: null } })), null);
    assert.equal(await phaseOf(base({ extra: { track: undefined } })), null);
    assert.equal(await phaseOf(base({ seen: -1 })), null);
  });
});

test('a position up to 30 s old is shown and 31 s is not; up to 60 s it still counts as traffic (the watch note), 61 s does not', async () => {
  await onClock(async (clock) => {
    // the push age and the position age add up
    assert.equal((await shown([inbound(8, 240, 2500, { seen: 20 })], '', 10)).length, 1);
    assert.equal((await shown([inbound(8, 240, 2500, { seen: 21 })], '', 10)).length, 0);
    assert.equal((await shown([inbound(8, 240, 2500, { seen: 30 })])).length, 1);
    clock.add(61000);
    let s = setup();
    s.bucket.seed(snap([inbound(8, 240, 2500, { seen: 60 })]));
    let j = await (await ask(s.env, s.ctx)).json();
    assert.deepEqual(j.planes, []);
    assert.equal(j.next, 10);
    await s.settle();
    assert.equal(s.bucket.count('put', 'rx/watch-traffic'), 1, '60 s: a candidate, so the watch note');
    clock.add(61000);
    s = setup();
    s.bucket.seed(snap([inbound(8, 240, 2500, { seen: 61 })]));
    await ask(s.env, s.ctx);
    await s.settle();
    assert.equal(s.bucket.count('put', 'rx/watch-traffic'), 0, '61 s: nothing at all');
    const p = (await shown([inbound(8, 240, 2500, { seen: 12.4 })], '', 3))[0];
    assert.equal(p.ago, 15);
  });
});

// ── what goes out ─────────────────────────────────────────────────────────
test('privacy: never the address, registration, owner, squawk, emergency, signal or receiver fields; only the listed keys', async () => {
  await onClock(async () => {
    const p = inbound(8, 240, 2500, {
      hex: 'abc123', flight: 'PVL923', info: { reg: 'C-GPVX', type: 'DHC-8 402 NG', owner: 'Some Airline Owner Ltd' },
      extra: { squawk: '7700', emergency: 'general', rssi: -21.4, r_dst: 12.345, r_dir: 211.2, messages: 4242, seen: 0.2, rt: ['YYZ', 'YQM', 'u'] },
    });
    const gaPlane = plane({ km: 15, brg: 100, alt: 3500, trk: 190, hex: 'abc124', flight: 'CGQQZ', cat: 'A1',
      info: { reg: 'C-GQQZ', type: 'Cessna 172S', owner: 'Private owner' } });
    const { env, bucket, ctx } = setup();
    // (with the routes the map is sent: the screen never carries them)
    bucket.seed(snap([p, gaPlane], { receiver: 'on', lat: 46.0001, lon: -64.0001, heard: 9, nopos: 3, rate: 31.5,
      airports: { YYZ: ['Toronto', 43.68, -79.63], YQM: ['Moncton', 46.11, -64.68] } }));
    const r = await ask(env, ctx);
    const text = await r.text();
    const j = JSON.parse(text);
    assert.equal(j.planes.length, 2);
    for (const bad of ['abc123', 'abc124', 'C-GPVX', 'CGPVX', 'C-GQQZ', 'CGQQZ', 'Some Airline', 'Private', 'owner', 'general',
      'squawk', 'emergency', 'rssi', 'r_dst', 'r_dir', '12.345', '211.2', 'messages', 'receiver', 'heard', 'nopos', 'rate', 'reg', 'hex',
      'Cessna', '46.0001', '-64.0001', 'seen', '"7700"', '"rt"', 'airports', 'Toronto', 'YYZ', '43.68']) {
      assert.ok(!text.includes(bad), 'leaks ' + bad);
    }
    assert.deepEqual(Object.keys(j).sort(), ['age', 'ap', 'next', 'planes', 'st']);
    const allowed = ['id', 'lat', 'lon', 'alt', 'gs', 'trk', 'vs', 'ago', 'ph', 'cs', 'ty', 'cat'];
    for (const q of j.planes) for (const k of Object.keys(q)) assert.ok(allowed.includes(k), k);
    const a = j.planes.find((q) => q.cs);
    assert.equal(a.cs, 'PVL923');
    assert.equal(a.ty, 'DHC-8 402 NG');
    const g = j.planes.find((q) => !q.cs);
    assert.equal(g.ty, undefined, 'no type without a callsign');
    assert.equal(g.cat, 'A1');
    // rounding
    assert.equal(String(a.lat).split('.')[1].length <= 5, true);
    assert.equal(Number.isInteger(a.alt) && Number.isInteger(a.gs) && Number.isInteger(a.vs) && Number.isInteger(a.ago), true);
    assert.equal(Math.round(a.trk * 10), a.trk * 10);
  });
});

test('a callsign only for an airline flight: three letters and a number, not the registration, not a private owner', async () => {
  await onClock(async () => {
    const one = async (flight, info) => (await shown([inbound(8, 240, 2500, { flight, info })]))[0];
    const airline = { reg: 'C-FJZA', type: 'CL-600-2D24', owner: 'Jazz Aviation' };
    assert.equal((await one('JZA7995 ', airline)).cs, 'JZA7995');
    assert.equal((await one('POE2293', airline)).cs, 'POE2293');
    assert.equal((await one('ROU1986', airline)).cs, 'ROU1986');
    assert.equal((await one('VIR26Q', airline)).cs, 'VIR26Q');
    assert.equal((await one('UAE5V', airline)).cs, 'UAE5V');
    for (const f of ['', '   ', 'CGQQZ', 'N123AB', 'pvl923', 'PVL', 'PVL12345', 'PV923', 'PVL923ABC']) {
      const q = await one(f, airline);
      assert.equal(q.cs, undefined, JSON.stringify(f));
      assert.equal(q.ty, undefined, JSON.stringify(f));
    }
    // a callsign that is the registration with its dash taken out
    const regLike = await one('CGA123', { reg: 'C-GA123', type: 'PA-28-181', owner: 'Flying Club' });
    assert.equal(regLike.cs, undefined);
    // a private owner sends none, whatever the callsign
    const priv = await one('ABC123', { reg: 'C-GXYZ', type: 'Citation', owner: 'Private owner' });
    assert.equal(priv.cs, undefined);
    assert.equal(priv.ty, undefined);
    // the type is cut at 48 characters
    const long = await one('PVL923', { reg: 'C-FPAL', type: 'X'.repeat(60), owner: 'Provincial Airlines' });
    assert.equal(long.ty, 'X'.repeat(48));
  });
});

test('the id: 8 hex, the same all day for the same plane, another plane another id, and a new one at 08:00 UTC', async () => {
  await onClock(async (clock) => {
    const { env, bucket, ctx } = setup();
    const idOf = async (hex) => {
      bucket.seed(snap([inbound(8, 240, 2500, { hex })]));
      return (await (await ask(env, ctx)).json()).planes[0].id;
    };
    const a1 = await idOf('c0507a');
    assert.match(a1, /^[0-9a-f]{8}$/);
    const b1 = await idOf('c0507b');
    assert.notEqual(a1, b1);
    clock.add(24 * 3600 * 1000 - 60 * 1000); // 07:59 UTC the next morning
    assert.equal(await idOf('c0507a'), a1, 'the same id until 08:00 UTC');
    clock.add(2 * 60 * 1000); // 08:01 UTC
    const a2 = await idOf('c0507a');
    assert.match(a2, /^[0-9a-f]{8}$/);
    assert.notEqual(a2, a1, 'a new id after 08:00 UTC');
    assert.equal(await idOf('c0507a'), a2);
  }, (e) => e - 4 * 3600 * 1000); // 08:00 UTC of the day
});

test('the key: 32 random bytes made once at rx/traffic-key and read back, then kept for 10 minutes; no key read when nothing is near', async () => {
  await onClock(async (clock) => {
    const { env, bucket, ctx } = setup();
    bucket.seed(snap([plane({ km: 50, brg: 90, alt: 37000, trk: 270 })]));
    await ask(env, ctx);
    assert.equal(bucket.count('get', 'rx/traffic-key'), 0, 'nothing near: no key needed');
    bucket.seed(snap([inbound(8, 240, 2500)]));
    const id1 = (await (await ask(env, ctx)).json()).planes[0].id;
    assert.equal(bucket.count('put', 'rx/traffic-key'), 1, 'made once');
    assert.equal(bucket.count('get', 'rx/traffic-key'), 2, 'missed, then read back');
    assert.equal(bucket.store.get('rx/traffic-key').bytes.byteLength, 32);
    await ask(env, ctx);
    assert.equal(bucket.count('get', 'rx/traffic-key'), 2, 'cached');
    clock.add(11 * 60 * 1000);
    bucket.seed(snap([inbound(8, 240, 2500)]));
    const id2 = (await (await ask(env, ctx)).json()).planes[0].id;
    assert.equal(bucket.count('get', 'rx/traffic-key'), 3, 'read again after 10 minutes');
    assert.equal(bucket.count('put', 'rx/traffic-key'), 1, 'never made twice');
    assert.equal(id2, id1);
    // the module holds no key literal of its own
    const MODULE = rd('workers/home-planes.js');
    assert.deepEqual(MODULE.match(/[0-9a-f]{64}/g), [SHA]);
    assert.ok(MODULE.includes("crypto.subtle.importKey('raw'"));
    assert.ok(MODULE.includes('crypto.getRandomValues(new Uint8Array(32))'));
  });
});

// ── the watch note and the push pace ──────────────────────────────────────
test('the watch note: its own key, only for a live list with traffic near or w=1, at most once a minute', async () => {
  await onClock(async (clock) => {
    const { env, bucket, ctx, settle } = setup();
    // nothing near and no w=1: no note
    bucket.seed(snap([plane({ km: 50, brg: 90, alt: 37000, trk: 270 })]));
    await ask(env, ctx);
    await settle();
    assert.equal(bucket.count('put', 'rx/watch-traffic'), 0);
    // nothing near but a movement is due
    await ask(env, ctx, '?w=1');
    await settle();
    assert.equal(bucket.count('put', 'rx/watch-traffic'), 1);
    assert.equal(bucket.count('put', 'rx/watch'), 0, 'never the map key');
    assert.equal(new TextDecoder().decode(bucket.store.get('rx/watch-traffic').bytes), new Date(clock.now()).toISOString());
    // a minute holds the next one back
    clock.add(59000);
    bucket.seed(snap([inbound(8, 240, 2500)]));
    await ask(env, ctx);
    await settle();
    assert.equal(bucket.count('put', 'rx/watch-traffic'), 1);
    clock.add(1000);
    bucket.seed(snap([inbound(8, 240, 2500)]));
    await ask(env, ctx);
    await settle();
    assert.equal(bucket.count('put', 'rx/watch-traffic'), 2);
    // stale, off, none: never
    clock.add(61000);
    bucket.seed(snap([inbound(8, 240, 2500)]), 80);
    await ask(env, ctx, '?w=1');
    bucket.seed(snap([inbound(8, 240, 2500)], { receiver: 'off' }));
    await ask(env, ctx, '?w=1');
    bucket.store.delete('rx/now.json');
    await ask(env, ctx, '?w=1');
    await settle();
    assert.equal(bucket.count('put', 'rx/watch-traffic'), 2);
  });
});

test('the push pace: 5 s while a traffic screen watched, 3 s while the map did, 30 s with nobody', async () => {
  const w = await site();
  await withStandIn(() => onClock(async (clock) => {
    const { env, bucket, ctx, settle } = setup();
    const key = 'Bearer ' + STAND_IN;
    const pushIt = async () => (await w.fetch(new Request('https://fids.example.workers.dev/rx/push', {
      method: 'POST', headers: { Authorization: key, 'Content-Type': 'application/json' }, body: JSON.stringify(snap([inbound(8, 240, 2500)])),
    }), env, ctx)).json();
    assert.deepEqual(await pushIt(), { pace: 30 });
    await ask(env, ctx);
    await settle();
    clock.add(2000);
    assert.deepEqual(await pushIt(), { pace: 5 }, 'the traffic screen');
    clock.add(61000);
    await w.fetch(new Request('https://adsb.orionconnected.com/now.json'), env, ctx);
    await settle();
    clock.add(2000);
    assert.deepEqual(await pushIt(), { pace: 3 }, 'the map, after it');
    clock.add(181000);
    assert.deepEqual(await pushIt(), { pace: 30 });
  }));
});

test('the push pace: the map keeps 3 s when a traffic screen notes itself after it', async () => {
  const w = await site();
  await withStandIn(() => onClock(async (clock) => {
    const { env, bucket, ctx, settle } = setup();
    const key = 'Bearer ' + STAND_IN;
    const pushIt = async () => (await w.fetch(new Request('https://fids.example.workers.dev/rx/push', {
      method: 'POST', headers: { Authorization: key, 'Content-Type': 'application/json' }, body: JSON.stringify(snap([inbound(8, 240, 2500)])),
    }), env, ctx)).json();
    assert.deepEqual(await pushIt(), { pace: 30 }, 'a list to show, nobody watching');
    // the map first, then the traffic screen a few seconds later
    await w.fetch(new Request('https://adsb.orionconnected.com/now.json'), env, ctx);
    await settle();
    clock.add(5000);
    await ask(env, ctx);
    await settle();
    assert.equal(bucket.count('put', 'rx/watch-traffic'), 1, 'the traffic screen noted itself');
    clock.add(2000);
    assert.deepEqual(await pushIt(), { pace: 3 }, 'still the map pace');
    // the map closes: once its note is old, the traffic pace
    clock.add(60000);
    assert.deepEqual(await pushIt(), { pace: 3 }, 'the map note is a minute old');
    await ask(env, ctx);
    await settle();
    clock.add(120000);
    assert.deepEqual(await pushIt(), { pace: 5 }, 'the traffic screen alone');
  }));
});

// ── a real morning, replayed ──────────────────────────────────────────────
// tests/fixtures/traffic/yqm-approach-1207.tsv: one morning of the receiver
// list, written as distance and bearing from the airport, with every fix
// under the lowest height taken out. Each time in it becomes a list of the
// fixes of the last minute, asked of the route as the screen would.
test('replay: the PAL arrival, the departures, a light aircraft and the overflights', async () => {
  const rows = rd('tests/fixtures/traffic/yqm-approach-1207.tsv').trim().split('\n').slice(1).map((l) => {
    const c = l.split('\t');
    const [h, m, s] = c[0].split(':').map(Number);
    return { t: h * 3600 + m * 60 + s, flight: c[1], alt: +c[2], km: +c[3], brg: +c[4], trk: +c[5], vs: +c[6] };
  });
  assert.ok(rows.length > 1000);
  const flights = [...new Set(rows.map((r) => r.flight))];
  const hexOf = (f) => (0xc00000 + flights.indexOf(f) * 4097).toString(16);
  const GA = /^GA\d$/;
  await onClock(async (clock) => {
    const { env, bucket, ctx } = setup();
    const last = new Map();
    const seen = {};
    const lows = {};
    const base = clock.now() - rows[0].t * 1000;
    const times = [...new Set(rows.map((r) => r.t))];
    let ri = 0;
    for (const t of times) {
      while (ri < rows.length && rows[ri].t <= t) { last.set(rows[ri].flight, rows[ri]); ri++; }
      clock.add(base + t * 1000 - clock.now());
      const aircraft = [];
      for (const [f, r] of last) {
        if (t - r.t > 60) continue;
        aircraft.push(plane({
          km: r.km, brg: r.brg, alt: r.alt, trk: r.trk, vs: r.vs, hex: hexOf(f), seen: t - r.t,
          flight: GA.test(f) ? '' : f, cat: GA.test(f) ? 'A1' : 'A2',
          info: GA.test(f) ? { reg: '', type: '', owner: 'Private owner' } : { reg: 'C-F' + f.slice(-3), type: 'DHC-8 402 NG', owner: 'An Airline' },
        }));
      }
      bucket.seed(snap(aircraft));
      const j = await (await ask(env, ctx)).json();
      for (const p of j.planes) {
        const f = p.cs || ('GA:' + p.id);
        (seen[f] = seen[f] || new Set()).add(p.ph);
        lows[f] = Math.min(lows[f] === undefined ? Infinity : lows[f], p.alt);
        if (!p.cs) assert.equal(p.ty, undefined);
      }
    }
    const names = Object.keys(seen);
    for (const f of ['PVL923', 'POE2293']) assert.ok(seen[f] && seen[f].has('arr'), f + ' arriving');
    for (const f of ['JZA7995', 'PVL9231', 'POE2370']) assert.ok(seen[f] && seen[f].has('dep'), f + ' departing');
    for (const f of ['VIR26Q', 'DLH408', 'UAL934', 'POE2366', 'JZA21']) assert.ok(!names.includes(f), f + ' never shown');
    assert.ok(names.some((n) => n.startsWith('GA:')), 'the light aircraft is shown, with no callsign');
    // the recording holds no fix under 1,000 ft, so none goes out; a fix under
    // it would go out only on a final, as an arrival with its callsign (the
    // two exceptions, tested above)
    for (const f of names) assert.ok(lows[f] >= 1000 || (!f.startsWith('GA:') && seen[f].has('arr')), f + ' never under 1,000 ft');
  });
});
