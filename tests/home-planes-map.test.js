'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// THE HOME RECEIVER'S PLANES MAP (adsb.orionconnected.com).
//
// The home PC pushes the planes its own receiver hears (direct ADS-B only)
// to the board Worker; the Worker keeps them in the private R2 bucket and
// serves a map of them at adsb.orionconnected.com. Not secret, not linked,
// not indexed. This file guards:
//   · the Worker serves the page and the list on that host only, with no-store,
//     noindex and a self-only CSP, and leaves every other host as it was;
//   · a push with a wrong or missing key is answered exactly as an unknown
//     path is, and a right one is stored and told its pace (3 s while watched);
//   · the takedown leaves nothing to serve.
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ROOT = path.resolve(__dirname, '..');
const rd = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const WORKER = rd('worker-entry.js');
const MODULE = rd('workers/home-planes.js');
const SHA = '2bfdb52a84cdc8ab09aa45678873b3164b5f817ebc497ffa3aa9493fc558b7c5';
// Not the push key (which is on the PC only): a stand-in that the digest stub
// below maps to the pinned hash, so the real comparison runs on the real hash.
const STAND_IN = 'stand-in-for-the-push-key';

let entry = null;
async function site() {
  if (!entry) entry = (await import(pathToFileURL(path.join(ROOT, 'worker-entry.js')).href)).default;
  return entry;
}

// ── fakes: R2, the asset server, the clock, the key ───────────────────────
function r2() {
  const store = new Map();
  const writes = [];
  const bytes = (v) => (typeof v === 'string' ? new TextEncoder().encode(v) : new Uint8Array(v));
  const meta = (k, o) => ({ key: k, size: o.bytes.byteLength, uploaded: o.uploaded, httpMetadata: o.httpMetadata, httpEtag: '"' + k + '"' });
  return {
    store, writes,
    async put(k, v, opts) {
      const o = { bytes: bytes(v), uploaded: new Date(Date.now()), httpMetadata: (opts && opts.httpMetadata) || {} };
      store.set(k, o);
      writes.push(k);
      return meta(k, o);
    },
    async get(k) {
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
  };
}

function setup() {
  const bucket = r2();
  const asked = [];
  const env = {
    FIDS_PRIVATE: bucket,
    ASSETS: {
      fetch: async (req) => {
        // reading the body proves nothing before took it
        const body = (req.method === 'GET' || req.method === 'HEAD') ? '' : await req.text();
        asked.push({ req, path: new URL(req.url).pathname, method: req.method, body });
        const p = new URL(req.url).pathname;
        const r = p === '/' || p === '/home' || p === '/credits'
          ? new Response('asset:' + p, { status: 200, headers: { 'Content-Type': 'text/html', 'Cache-Control': 'public, max-age=0, must-revalidate', ETag: '"e1"' } })
          : new Response('Not Found', { status: 404, headers: { 'Content-Type': 'text/plain', 'X-Asset': 'miss' } });
        r.tag = 'from-assets';
        return r;
      },
    },
  };
  const waits = [];
  const ctx = { waitUntil: (p) => { waits.push(p); } };
  return { env, bucket, asked, ctx, settle: () => Promise.all(waits.splice(0)) };
}

// Each test starts a day after the last one, so the once-a-minute watch note
// of an earlier test never holds a later one back.
let epoch = Date.UTC(2026, 10, 30);
async function onClock(fn) {
  const real = Date.now;
  epoch += 86400000;
  let t = epoch;
  Date.now = () => t;
  try {
    return await fn({ add: (ms) => { t += ms; } });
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

const ADSB = 'https://adsb.orionconnected.com';
const PUSH_HOST = 'https://fids.example.workers.dev';
const get = (u, init) => new Request(u, init);
const push = (body, key, extraHeaders) => new Request(PUSH_HOST + '/rx/push', {
  method: 'POST',
  headers: Object.assign({ 'Content-Type': 'application/json' }, key === undefined ? {} : { Authorization: key }, extraHeaders || {}),
  body: (typeof body === 'string' || body instanceof Uint8Array) ? body : JSON.stringify(body),
});
const SNAP = { now: 1795000000.5, receiver: 'on', heard: 2, aircraft: [{ hex: 'c0507a', flight: 'TEST12', lat: 46.12345, lon: -64.98765, alt_baro: 23000, seen_pos: 1.2 }] };
const headersOf = (r) => [...r.headers.entries()].sort();

// ── the host ──────────────────────────────────────────────────────────────
test('adsb.orionconnected.com/ is the page from R2: no-store, noindex, a CSP of this origin only', async () => {
  const w = await site();
  const { env, bucket, asked, ctx } = setup();
  await bucket.put('rx/page.html', '<!doctype html><title>Planes over Moncton</title>', { httpMetadata: { contentType: 'text/html; charset=utf-8' } });
  for (const host of ['adsb.orionconnected.com', 'ADSB.OrionConnected.com', 'adsb.orionconnected.com.']) {
    const r = await w.fetch(get('https://' + host + '/'), env, ctx);
    assert.equal(r.status, 200, host);
    assert.equal(await r.text(), '<!doctype html><title>Planes over Moncton</title>');
    assert.equal(r.headers.get('Content-Type'), 'text/html; charset=utf-8');
    assert.equal(r.headers.get('Cache-Control'), 'no-store');
    assert.equal(r.headers.get('X-Robots-Tag'), 'noindex, nofollow');
    assert.equal(r.headers.get('Referrer-Policy'), 'strict-origin-when-cross-origin');
    const csp = r.headers.get('Content-Security-Policy').split(';').map((s) => s.trim());
    for (const d of ["default-src 'self'", "script-src 'self' 'unsafe-inline'", "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:", "connect-src 'self'", "frame-ancestors 'none'", "base-uri 'none'", "form-action 'none'"]) {
      assert.ok(csp.includes(d), d);
    }
    assert.doesNotMatch(r.headers.get('Content-Security-Policy'), /https?:|\*/, 'no other host, no wildcard');
  }
  const head = await w.fetch(get(ADSB + '/', { method: 'HEAD' }), env, ctx);
  assert.equal(head.status, 200);
  assert.equal(head.headers.get('X-Robots-Tag'), 'noindex, nofollow');
  assert.equal(await head.text(), '');
  assert.deepEqual(asked, [], 'the asset server is not asked');
});

test('/now.json is the latest list, and a viewer is noted at most once a minute', async () => {
  const w = await site();
  await onClock(async (clock) => {
    const { env, bucket, ctx, settle } = setup();
    await bucket.put('rx/now.json', JSON.stringify(SNAP), { httpMetadata: { contentType: 'application/json' } });
    bucket.writes.length = 0;
    let r = await w.fetch(get(ADSB + '/now.json'), env, ctx);
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), SNAP);
    assert.equal(r.headers.get('Content-Type'), 'application/json');
    assert.equal(r.headers.get('Cache-Control'), 'no-store');
    assert.match(r.headers.get('X-Robots-Tag'), /noindex/);
    await settle();
    assert.deepEqual(bucket.writes, ['rx/watch'], 'written after the answer, through waitUntil');
    clock.add(30000);
    await (await w.fetch(get(ADSB + '/now.json'), env, ctx)).text();
    await settle();
    assert.deepEqual(bucket.writes, ['rx/watch'], 'not again within the minute');
    clock.add(31000);
    await (await w.fetch(get(ADSB + '/now.json', { method: 'HEAD' }), env, ctx)).text();
    await settle();
    assert.deepEqual(bucket.writes, ['rx/watch', 'rx/watch'], 'again after it');
    // with no ctx the note is still written, before the answer
    clock.add(61000);
    r = await w.fetch(get(ADSB + '/now.json'), env);
    assert.equal(r.status, 200);
    assert.equal(bucket.writes.length, 3);
  });
});

test('no page or no list is a 404 that is never cached: the takedown state', async () => {
  const w = await site();
  await onClock(async () => {
    const { env, ctx, asked } = setup();
    for (const p of ['/', '/now.json']) {
      for (const method of ['GET', 'HEAD']) {
        const r = await w.fetch(get(ADSB + p, { method }), env, ctx);
        assert.equal(r.status, 404, method + ' ' + p);
        assert.equal(r.headers.get('Cache-Control'), 'no-store', method + ' ' + p);
        await r.text();
      }
    }
    // a bucket that is missing, or that cannot answer, serves nothing either
    let r = await w.fetch(get(ADSB + '/'), { ASSETS: env.ASSETS }, ctx);
    assert.equal(r.status, 404);
    const broken = { get: async () => { throw new Error('R2 down'); }, head: async () => { throw new Error('R2 down'); }, put: async () => { throw new Error('R2 down'); } };
    r = await w.fetch(get(ADSB + '/now.json'), { FIDS_PRIVATE: broken, ASSETS: env.ASSETS }, ctx);
    assert.equal(r.status, 503);
    assert.equal(r.headers.get('Cache-Control'), 'no-store');
    assert.deepEqual(asked, []);
  });
});

test('every other host gets "/" as before, and www and the bare domain keep the homepage', async () => {
  const w = await site();
  for (const host of ['fids.orionconnected.com', 'yqm.orionconnected.com', 'orionconnected.ca', 'adsb.orionconnected.ca',
    'adsb.orionconnected.app', 'xadsb.orionconnected.com', 'adsb.orionconnected.com.example.com', 'fids-proxy.example.workers.dev',
    'fids.example.workers.dev', 'localhost']) {
    const { env, bucket, asked, ctx } = setup();
    await bucket.put('rx/page.html', 'PAGE');
    // (on a fids-proxy host every path but "/" belongs to the bundled proxy)
    for (const p of host.startsWith('fids-proxy') ? ['/'] : ['/', '/now.json']) {
      asked.length = 0;
      const req = get('https://' + host + p);
      const r = await w.fetch(req, env, ctx);
      assert.equal(asked.length, 1, host + p);
      if (p === '/') {
        assert.equal(asked[0].req, req, host + ': the request itself, untouched');
        assert.equal(r.tag, 'from-assets', host + ": the asset server's own answer, untouched");
        assert.equal(r.headers.get('Cache-Control'), 'public, max-age=0, must-revalidate');
      } else {
        assert.equal(r.status, 404, host + p);
      }
      await r.text();
    }
    assert.deepEqual(bucket.writes, ['rx/page.html'], host + ': no viewer is noted');
  }
  for (const host of ['www.orionconnected.com', 'orionconnected.com']) {
    const { env, asked, ctx } = setup();
    const r = await w.fetch(get('https://' + host + '/'), env, ctx);
    assert.equal(asked[0].path, '/home', host);
    assert.equal(await r.text(), 'asset:/home');
    assert.equal(r.headers.get('Cache-Control'), 'no-store, no-cache, must-revalidate, max-age=0');
  }
  // on the map's host, every other path is the site's own
  const { env, asked, ctx } = setup();
  for (const p of ['/credits', '/index.html', '/now.json/', '/now', '/rx', '/fonts/bricolage/x.woff2']) {
    asked.length = 0;
    const r = await w.fetch(get(ADSB + p), env, ctx);
    assert.equal(asked.length, 1, p);
    await r.text();
  }
  asked.length = 0;
  const post = await w.fetch(get(ADSB + '/', { method: 'POST', body: 'x' }), env, ctx);
  assert.equal(asked.length, 1, 'POST / is the site as before');
  assert.equal(asked[0].body, 'x');
  await post.text();
});

// ── the pushes ────────────────────────────────────────────────────────────
// The same request on an unknown path of the same shape (/rx/x -> /zz/x)
// must get the same status, headers and body, from the same place.
async function sameAsUnknown(w, base, p, init, label) {
  const a = setup();
  const b = setup();
  const got = await w.fetch(get(base + p, init()), a.env, a.ctx);
  const unknownPath = await w.fetch(get(base + p.replace(/^\/rx\//, '/zz/'), init()), b.env, b.ctx);
  assert.equal(got.status, unknownPath.status, label);
  assert.deepEqual(headersOf(got), headersOf(unknownPath), label);
  assert.equal(await got.text(), await unknownPath.text(), label);
  assert.equal(a.asked.length, 1, label + ': answered by the site, as an unknown path is');
  assert.equal(a.asked[0].body, b.asked[0].body, label + ': its body untouched');
  assert.deepEqual(a.bucket.writes, [], label + ': nothing stored');
}

test('a push with a wrong or missing key is answered exactly as an unknown path is', async () => {
  const w = await site();
  await withStandIn(async () => {
    const body = JSON.stringify(SNAP);
    const keys = [undefined, '', 'Bearer', 'Bearer ', 'Bearer wrong-key', 'Bearer ' + SHA,
      'Basic ' + STAND_IN, STAND_IN, 'Bearer ' + STAND_IN + 'x', 'Bearer x' + STAND_IN];
    for (const key of keys) {
      const headers = key === undefined ? {} : { Authorization: key };
      const label = (m) => m + ' with ' + (key === undefined ? 'no key' : JSON.stringify(key));
      await sameAsUnknown(w, PUSH_HOST, '/rx/push', () => ({ method: 'POST', headers, body }), label('POST'));
      await sameAsUnknown(w, PUSH_HOST, '/rx/page', () => ({ method: 'PUT', headers, body: '<html>' }), label('PUT'));
      await sameAsUnknown(w, PUSH_HOST, '/rx/page', () => ({ method: 'DELETE', headers }), label('DELETE'));
    }
  });
});

test('another method or another /rx/ path, even with the right key, is the not-found answer', async () => {
  const w = await site();
  await withStandIn(async () => {
    const headers = { Authorization: 'Bearer ' + STAND_IN };
    for (const [method, p, body] of [['GET', '/rx/push'], ['PUT', '/rx/push', '{}'], ['DELETE', '/rx/push'], ['PATCH', '/rx/push', '{}'],
      ['GET', '/rx/page'], ['POST', '/rx/page', 'x'], ['PATCH', '/rx/page', 'x'], ['HEAD', '/rx/page'], ['OPTIONS', '/rx/push'],
      ['POST', '/rx/push/', '{}'], ['POST', '/rx/now', '{}'], ['GET', '/rx/now.json'], ['POST', '/rx/', '{}']]) {
      await sameAsUnknown(w, PUSH_HOST, p, () => ({ method, headers, body }), method + ' ' + p);
    }
    // and on the map's own host too
    await sameAsUnknown(w, ADSB, '/rx/page', () => ({ method: 'GET', headers }), 'GET /rx/page on the map host');
  });
});

test('the right key stores the list and is told 30 s; after a viewer, 3 s; three quiet minutes later, 30 s again', async () => {
  const w = await site();
  await withStandIn(() => onClock(async (clock) => {
    const { env, bucket, ctx, settle } = setup();
    const key = 'Bearer ' + STAND_IN;
    let r = await w.fetch(push(SNAP, key), env, ctx);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('Content-Type'), 'application/json');
    assert.equal(r.headers.get('Cache-Control'), 'no-store');
    assert.deepEqual(await r.json(), { pace: 30 });
    assert.deepEqual(JSON.parse(bucket.text('rx/now.json')), SNAP);
    assert.equal(bucket.store.get('rx/now.json').httpMetadata.contentType, 'application/json');
    // somebody opens the map
    clock.add(5000);
    const seen = await w.fetch(get(ADSB + '/now.json'), env, ctx);
    assert.deepEqual(await seen.json(), SNAP);
    await settle();
    clock.add(2000);
    r = await w.fetch(push(Object.assign({}, SNAP, { now: SNAP.now + 7 }), key), env, ctx);
    assert.deepEqual(await r.json(), { pace: 3 });
    assert.equal(JSON.parse(bucket.text('rx/now.json')).now, SNAP.now + 7);
    clock.add(178000);
    r = await w.fetch(push(SNAP, key), env, ctx);
    assert.deepEqual(await r.json(), { pace: 3 }, 'within 180 s of the note');
    clock.add(1000);
    r = await w.fetch(push(SNAP, key), env, ctx);
    assert.deepEqual(await r.json(), { pace: 30 }, 'nobody for over 180 s');
    // the key may arrive on any host, the map's own included
    r = await w.fetch(new Request(ADSB + '/rx/push', { method: 'POST', headers: { Authorization: key }, body: JSON.stringify(SNAP) }), env, ctx);
    assert.equal(r.status, 200);
    await r.text();
  }));
});

test('a list over 256 KB is refused with 413, a bad one with 400, and neither is stored', async () => {
  const w = await site();
  await withStandIn(() => onClock(async () => {
    const { env, bucket, ctx } = setup();
    const key = 'Bearer ' + STAND_IN;
    const base = JSON.stringify(SNAP);
    const exact = base.slice(0, -1) + ' '.repeat(256 * 1024 - base.length) + '}';
    assert.equal(Buffer.byteLength(exact), 256 * 1024);
    let r = await w.fetch(push(exact, key), env, ctx);
    assert.equal(r.status, 200, 'exactly 256 KB is taken');
    await r.text();
    bucket.store.clear();
    bucket.writes.length = 0;
    const over = base.slice(0, -1) + ' '.repeat(256 * 1024 - base.length + 1) + '}';
    r = await w.fetch(push(over, key), env, ctx);
    assert.equal(r.status, 413);
    assert.equal(r.headers.get('Cache-Control'), 'no-store');
    await r.text();
    // a streamed body with no length is cut off at the limit just the same
    r = await w.fetch(new Request(PUSH_HOST + '/rx/push', { method: 'POST', headers: { Authorization: key }, body: new Blob([over]).stream(), duplex: 'half' }), env, ctx);
    assert.equal(r.status, 413);
    await r.text();
    // and a declared length over the limit is refused before anything is read
    r = await w.fetch(push(base, key, { 'Content-Length': String(256 * 1024 + 1) }), env, ctx);
    assert.equal(r.status, 413);
    await r.text();
    for (const bad of ['not json', '', '[]', 'null', '42', '{"now":"1795000000","aircraft":[]}', '{"now":1795000000}',
      '{"aircraft":[]}', '{"now":1795000000,"aircraft":{}}', '{"now":1e999,"aircraft":[]}', '{"now":1795000000,"aircraft":[]']) {
      r = await w.fetch(push(bad, key), env, ctx);
      assert.equal(r.status, 400, bad);
      assert.equal(r.headers.get('Cache-Control'), 'no-store', bad);
      await r.text();
    }
    r = await w.fetch(push(Buffer.from([0x7b, 0xff, 0xfe, 0x7d]), key), env, ctx);
    assert.equal(r.status, 400, 'not UTF-8');
    await r.text();
    assert.deepEqual(bucket.writes, [], 'nothing stored');
  }));
});

test('the page goes up with PUT (204), and the takedown removes it and the list: "/" is then a 404', async () => {
  const w = await site();
  await withStandIn(() => onClock(async () => {
    const { env, bucket, ctx, settle } = setup();
    const key = { Authorization: 'Bearer ' + STAND_IN };
    const html = '<!doctype html><title>Planes over Moncton</title><p>é</p>';
    let r = await w.fetch(new Request(PUSH_HOST + '/rx/page', { method: 'PUT', headers: key, body: html }), env, ctx);
    assert.equal(r.status, 204);
    assert.equal(r.headers.get('Cache-Control'), 'no-store');
    assert.equal(bucket.store.get('rx/page.html').httpMetadata.contentType, 'text/html; charset=utf-8');
    r = await w.fetch(get(ADSB + '/'), env, ctx);
    assert.equal(await r.text(), html);
    // too large, or empty: refused, and the page that is up stays up
    r = await w.fetch(new Request(PUSH_HOST + '/rx/page', { method: 'PUT', headers: key, body: 'x'.repeat(512 * 1024 + 1) }), env, ctx);
    assert.equal(r.status, 413);
    r = await w.fetch(new Request(PUSH_HOST + '/rx/page', { method: 'PUT', headers: key, body: '' }), env, ctx);
    assert.equal(r.status, 400);
    r = await w.fetch(new Request(PUSH_HOST + '/rx/page', { method: 'PUT', headers: key, body: 'x'.repeat(512 * 1024) }), env, ctx);
    assert.equal(r.status, 204, 'exactly 512 KB is taken');
    r = await w.fetch(new Request(PUSH_HOST + '/rx/page', { method: 'PUT', headers: key, body: html }), env, ctx);
    // the list, and a viewer
    await (await w.fetch(push(SNAP, key.Authorization), env, ctx)).text();
    await (await w.fetch(get(ADSB + '/now.json'), env, ctx)).text();
    await settle();
    assert.deepEqual([...bucket.store.keys()].sort(), ['rx/now.json', 'rx/page.html', 'rx/watch']);
    // the takedown
    r = await w.fetch(new Request(PUSH_HOST + '/rx/page', { method: 'DELETE', headers: key }), env, ctx);
    assert.equal(r.status, 204);
    assert.equal(r.headers.get('Cache-Control'), 'no-store');
    assert.equal(bucket.store.has('rx/page.html'), false);
    assert.equal(bucket.store.has('rx/now.json'), false);
    for (const p of ['/', '/now.json']) {
      r = await w.fetch(get(ADSB + p), env, ctx);
      assert.equal(r.status, 404, p);
      assert.equal(r.headers.get('Cache-Control'), 'no-store', p);
      await r.text();
    }
  }));
});

test('the right key with no bucket, or a bucket that fails, is a 503 that is never cached', async () => {
  const w = await site();
  await withStandIn(async () => {
    const key = 'Bearer ' + STAND_IN;
    let r = await w.fetch(push(SNAP, key), {}, {});
    assert.equal(r.status, 503);
    assert.equal(r.headers.get('Cache-Control'), 'no-store');
    const broken = { put: async () => { throw new Error('R2 down'); }, head: async () => null, delete: async () => { throw new Error('R2 down'); } };
    r = await w.fetch(push(SNAP, key), { FIDS_PRIVATE: broken }, {});
    assert.equal(r.status, 503);
    r = await w.fetch(new Request(PUSH_HOST + '/rx/page', { method: 'DELETE', headers: { Authorization: key } }), { FIDS_PRIVATE: broken }, {});
    assert.equal(r.status, 503);
    assert.equal(r.headers.get('Cache-Control'), 'no-store');
  });
});

// ── the code itself ───────────────────────────────────────────────────────
test('the key is kept as its SHA-256 only, and the module asks nobody upstream', () => {
  assert.match(MODULE, new RegExp("^export const RX_PUSH_SHA256 = '" + SHA + "';$", 'm'));
  assert.deepEqual(MODULE.match(/[0-9a-f]{64}/g), [SHA], 'one 64-hex value: the hash');
  assert.match(MODULE, /crypto\.subtle\.digest\('SHA-256'/);
  // constant time: every character is compared, the loop does not stop early
  assert.match(MODULE, /for \(let i = 0; i < RX_PUSH_SHA256\.length; i\+\+\) diff \|= /);
  assert.doesNotMatch(MODULE.replace(/\/\/[^\n]*/g, ''), /\bfetch\(/, 'no upstream request');
  assert.doesNotMatch(MODULE, /fr24|flightradar|\/adsb\//i);
  assert.doesNotMatch(MODULE, /^import /m, 'no import: tests/homepage.test.js inlines it whole');
});

test('the route runs right after the homepage and before the "/" hand-back to the asset server', () => {
  assert.match(WORKER, /^import \{ homePlanes \} from "\.\/workers\/home-planes\.js";$/m);
  const fetchAt = WORKER.indexOf('async fetch(request, env, ctx) {');
  const home = WORKER.indexOf('if (home) return homePage(request, url, home, env);', fetchAt);
  const rx = WORKER.indexOf('const rx = await homePlanes(request, env, ctx);', fetchAt);
  const back = WORKER.indexOf('if (HOME_RUN_FIRST.indexOf(path) >= 0', fetchAt);
  assert.ok(fetchAt > 0 && home > fetchAt && rx > home && back > rx, 'homeRoute, then the map, then the hand-back');
  assert.match(WORKER.slice(rx, back), /^const rx = await homePlanes\(request, env, ctx\);\n\s+if \(rx\) return rx;\n\s+$/);
  // wrangler already sends "/" to the Worker first, and the bucket is bound
  assert.deepEqual(JSON.parse(rd('wrangler.jsonc').replace(/^\s*\/\/.*$/gm, '')).assets.run_worker_first, ['/', '/credits', '/credits/']);
  assert.match(rd('wrangler.jsonc'), /"binding": "FIDS_PRIVATE", "bucket_name": "fids-private"/);
});
