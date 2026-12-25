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
//     on the map's hosts nothing else of the site is served but the files
//     the page loads, and the site's static pages there may not ask for a
//     location (fids-current/_headers);
//   · a push with a wrong or missing key is answered exactly as an unknown
//     path is, and a right one is stored and told its pace (3 s while watched);
//   · the takedown leaves nothing to serve;
//   · the PC sends only the receiver's own direct ADS-B positions and the
//     whitelisted fields, never the range, bearing or signal of a plane; with
//     them only signals a minute (worked out on the PC over whole 10-minute
//     blocks, rounded, with 3 planes or more: never the message counter) and
//     how many planes it heard with no position to show (the number, never
//     which);
//   · its lookups keep the planes map's rules, and an owner goes on the map
//     only when it cannot be a private person (hexdb's owners included);
//   · its unit is sandboxed, yields to the streams and needs no receiver;
//   · the page loads nothing from another host and shows what it is sent:
//     the planes' paths, signals a minute, squawks (emergencies first and in
//     red), the count without a position; and with Near me, rough bands from
//     the middle of the viewer's square (never the spot, never a direction),
//     so a screenshot shows no more than the square; the location is never
//     sent, kept or drawn, and Near me is off on every visit.
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');
const nodeCrypto = require('node:crypto');
const sha256 = (t) => nodeCrypto.createHash('sha256').update(t).digest('hex');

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
test('acadiecentre.orionconnected.com/ and adsb.orionconnected.com/ are the page from R2: no-store, noindex, a CSP of this origin only', async () => {
  const w = await site();
  const { env, bucket, asked, ctx } = setup();
  await bucket.put('rx/page.html', '<!doctype html><title>Planes over Moncton</title>', { httpMetadata: { contentType: 'text/html; charset=utf-8' } });
  for (const host of ['acadiecentre.orionconnected.com', 'AcadieCentre.OrionConnected.com', 'acadiecentre.orionconnected.com.',
    'adsb.orionconnected.com', 'ADSB.OrionConnected.com', 'adsb.orionconnected.com.']) {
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
    const { env, ctx, asked, bucket, settle } = setup();
    for (const p of ['/', '/now.json']) {
      for (const method of ['GET', 'HEAD']) {
        const r = await w.fetch(get(ADSB + p, { method }), env, ctx);
        assert.equal(r.status, 404, method + ' ' + p);
        assert.equal(r.headers.get('Cache-Control'), 'no-store', method + ' ' + p);
        await r.text();
      }
    }
    await settle();
    assert.deepEqual(bucket.writes, [], 'with no list, no viewer is noted: nothing is written');
    // with no ctx either
    await (await w.fetch(get(ADSB + '/now.json'), env)).text();
    assert.deepEqual(bucket.writes, []);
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
    'acadiecentre.orionconnected.ca', 'acadie.orionconnected.com', 'centre.orionconnected.com', 'xacadiecentre.orionconnected.com',
    'acadiecentre.orionconnected.com.example.com',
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
});

// A browser grants a location to a whole address: once a viewer allows one
// for Near me, any page served at the map's address could read it with no
// prompt, and the board pages load scripts from other hosts. So the map's
// hosts serve the map and the files it loads, and nothing else of the site.
test('on the map hosts only the map and the files it loads are served: every other path, a page of the site included, is a 404', async () => {
  const w = await site();
  const mod = await import(pathToFileURL(path.join(ROOT, 'workers', 'home-planes.js')).href);
  for (const base of ['https://acadiecentre.orionconnected.com', ADSB]) {
    const { env, asked, ctx, bucket } = setup();
    await bucket.put('rx/page.html', 'PAGE');
    await bucket.put('rx/now.json', JSON.stringify(SNAP));
    bucket.writes.length = 0;
    // pages of the site, the Worker's own paths, and look-alikes of the map's
    for (const p of ['/credits', '/credits/', '/index.html', '/home', '/fids', '/gids', '/bids', '/designer', '/app', '/studio/',
      '/now', '/now.json/', '/rx', '/zz/x', '/mapcdn', '/tiles/osm', '/fonts/bricolage', '/fonts/Possibility-Bold-Web.woff2', '/favicon.ico/x']) {
      for (const method of ['GET', 'HEAD', 'POST']) {
        asked.length = 0;
        const r = await w.fetch(get(base + p, method === 'POST' ? { method, body: 'x' } : { method }), env, ctx);
        const label = method + ' ' + base + p;
        assert.equal(r.status, 404, label);
        assert.equal(r.headers.get('Cache-Control'), 'no-store', label);
        assert.equal(r.headers.get('X-Robots-Tag'), 'noindex, nofollow', label);
        assert.equal(await r.text(), method === 'HEAD' ? '' : 'Not found', label);
        assert.deepEqual(asked, [], label + ': the site is not asked');
      }
    }
    // the map's two paths answer GET and HEAD only
    for (const p of ['/', '/now.json']) {
      asked.length = 0;
      const r = await w.fetch(get(base + p, { method: 'POST', body: 'x' }), env, ctx);
      assert.equal(r.status, 404, 'POST ' + p);
      assert.deepEqual(asked, []);
      await r.text();
    }
    // what the page loads from its own address goes on to the site, as on any host
    for (const p of ['/mapcdn/leaflet.js', '/mapcdn/leaflet.css', '/tiles/osm/7/40/45.png', '/fonts/bricolage/BricolageGrotesque-latin.woff2', '/favicon.ico']) {
      assert.equal(await mod.homePlanes(get(base + p), env, ctx), null, base + p);
    }
    assert.deepEqual(bucket.writes, [], 'no viewer is noted by any of it');
  }
});

test('the pages of the site that are static files may not ask for a location on the map hosts: fids-current/_headers', () => {
  // they are answered before the Worker runs (it runs first for "/" and /credits only)
  assert.deepEqual(JSON.parse(rd('wrangler.jsonc').replace(/^\s*\/\/.*$/gm, '')).assets.run_worker_first, ['/', '/credits', '/credits/']);
  const hosts = JSON.parse(MODULE.match(/^export const RX_HOSTS = (\[[^\]]*\]);$/m)[1].replace(/'/g, '"'));
  assert.deepEqual(hosts, ['acadiecentre.orionconnected.com', 'adsb.orionconnected.com']);
  const rules = rd('fids-current/_headers').split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  assert.deepEqual(rules, hosts.map((h) => 'https://' + h + '/*\n  Permissions-Policy: geolocation=()'),
    'a rule for each of the map hosts, and for no other host');
  // the map itself ("/") is the Worker's answer, which _headers does not touch: it keeps the location
  const pageHeaders = MODULE.match(/const RX_PAGE_HEADERS = \{([^}]*)\};/)[1];
  assert.doesNotMatch(pageHeaders, /Permissions-Policy/);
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
    // and on the map's own host too, where an unknown path is the map host's 404
    for (const [method, p, body] of [['GET', '/rx/page'], ['POST', '/rx/now', '{}'], ['PATCH', '/rx/push', '{}'], ['HEAD', '/rx/page']]) {
      const a = setup();
      const b = setup();
      const got = await w.fetch(get(ADSB + p, { method, headers, body }), a.env, a.ctx);
      const unknown = await w.fetch(get(ADSB + p.replace(/^\/rx\//, '/zz/'), { method, headers, body }), b.env, b.ctx);
      const label = method + ' ' + p + ' on the map host';
      assert.equal(got.status, 404, label);
      assert.equal(got.status, unknown.status, label);
      assert.deepEqual(headersOf(got), headersOf(unknown), label);
      assert.equal(await got.text(), await unknown.text(), label);
      assert.deepEqual(a.asked, [], label);
      assert.deepEqual(a.bucket.writes, [], label + ': nothing stored');
    }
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
  await withStandIn(() => onClock(async (clock) => {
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
    assert.equal(bucket.store.has('rx/watch'), false);
    // a map still open somewhere keeps asking: past the once-a-minute note,
    // and still nothing is written
    clock.add(61000);
    for (const p of ['/', '/now.json']) {
      r = await w.fetch(get(ADSB + p), env, ctx);
      assert.equal(r.status, 404, p);
      assert.equal(r.headers.get('Cache-Control'), 'no-store', p);
      await r.text();
    }
    await settle();
    assert.deepEqual([...bucket.store.keys()], [], 'the takedown stays down: no viewer note written back');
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

// ── the private view (the planes heard without a position) ─────────────
const viewerReq = (method, body) => new Request(PUSH_HOST + '/rx/viewer', { method, headers: { Authorization: 'Bearer ' + STAND_IN }, body });
const postMe = (k) => new Request(ADSB + '/me', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'k=' + k });

test('the private link: /me turns the key into a cookie only for the current link; a newer link or --forget ends it', async () => {
  const w = await site();
  await withStandIn(() => onClock(async () => {
    const { env, bucket, ctx } = setup();
    const k1 = nodeCrypto.randomBytes(32).toString('hex');
    const k2 = nodeCrypto.randomBytes(32).toString('hex');
    // the page a link opens: noindex, no referrer, a CSP of this origin that lets its one form post
    let r = await w.fetch(get(ADSB + '/me'), env, ctx);
    assert.equal(r.status, 200);
    const html = await r.text();
    assert.equal(r.headers.get('Cache-Control'), 'no-store');
    assert.equal(r.headers.get('X-Robots-Tag'), 'noindex, nofollow');
    assert.match(r.headers.get('Content-Security-Policy'), /form-action 'self'/);
    assert.match(r.headers.get('Content-Security-Policy'), /connect-src 'self'/);
    assert.match(html, /<form id="f" method="post" action="\/me" hidden>/);
    assert.match(html, /const m = \/\^#k=\(\[0-9a-f\]\{64\}\)\$\/\.exec\(location\.hash\);\n\s+history\.replaceState\(null, '', '\/me'\);/,
      'the key is read from after the #, and taken out of the address bar first');
    // the key is only ever after the #, which no Referer carries; and no
    // no-referrer policy here: with it the form post says Origin null
    assert.doesNotMatch(html, /no-referrer/);
    // no link yet: refused, and a cookie already there is left alone (an old
    // link opened again, or another site posting here, never clears it)
    r = await w.fetch(postMe(k1), env, ctx);
    assert.equal(r.status, 403);
    assert.equal(r.headers.get('Set-Cookie'), null);
    assert.match(await r.text(), /This private link no longer works/);
    // a new link: only a SHA-256, as 64 lower-case hex digits
    for (const bad of ['', 'xyz', sha256(k1).toUpperCase(), sha256(k1) + '0']) assert.equal((await w.fetch(viewerReq('PUT', bad), env, ctx)).status, 400, bad);
    assert.equal(bucket.store.has('rx/viewer'), false);
    assert.equal((await w.fetch(viewerReq('PUT', sha256(k1)), env, ctx)).status, 204);
    assert.equal(bucket.text('rx/viewer'), sha256(k1));
    r = await w.fetch(postMe(k1), env, ctx);
    assert.equal(r.status, 303);
    assert.equal(r.headers.get('Location'), '/');
    assert.equal(r.headers.get('Cache-Control'), 'no-store');
    assert.equal(r.headers.get('Set-Cookie'), '__Host-rxme=' + k1 + '; Max-Age=31536000; Path=/; Secure; HttpOnly; SameSite=Strict');
    // posted from the page itself: taken; from another site: refused before the key is read
    const from = (h) => w.fetch(new Request(ADSB + '/me', { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/x-www-form-urlencoded' }, h), body: 'k=' + k1 }), env, ctx);
    assert.equal((await from({ 'Sec-Fetch-Site': 'same-origin', Origin: ADSB })).status, 303);
    // Origin null with Sec-Fetch-Site same-origin is the page itself (a page
    // with a no-referrer policy posts Origin null): taken; with no
    // Sec-Fetch-Site (an older browser), Origin decides
    assert.equal((await from({ 'Sec-Fetch-Site': 'same-origin', Origin: 'null' })).status, 303);
    assert.equal((await from({ 'Sec-Fetch-Site': 'same-origin' })).status, 303);
    assert.equal((await from({ Origin: ADSB })).status, 303);
    assert.equal((await from({})).status, 303);
    for (const h of [{ 'Sec-Fetch-Site': 'cross-site' }, { 'Sec-Fetch-Site': 'same-site' }, { 'Sec-Fetch-Site': 'none' }, { 'Sec-Fetch-Site': 'cross-site', Origin: ADSB },
      { Origin: 'https://evil.example' }, { Origin: 'https://www.orionconnected.com' }, { Origin: 'null' }]) {
      r = await from(h);
      assert.equal(r.status, 403, JSON.stringify(h));
      assert.equal(r.headers.get('Set-Cookie'), null, JSON.stringify(h));
    }
    // the whole key and nothing else; never from the address
    for (const k of [k2, k1.slice(1), k1.toUpperCase(), k1 + '0']) assert.equal((await w.fetch(postMe(k), env, ctx)).status, 403, k);
    r = await w.fetch(new Request(ADSB + '/me?k=' + k1, { method: 'POST', body: '' }), env, ctx);
    assert.equal(r.status, 403, 'a key in the address is not read');
    // a newer link: the old key stops at once, the new one works at once
    assert.equal((await w.fetch(viewerReq('PUT', sha256(k2)), env, ctx)).status, 204);
    assert.equal((await w.fetch(postMe(k1), env, ctx)).status, 403);
    assert.equal((await w.fetch(postMe(k2), env, ctx)).status, 303);
    // --forget: no link works
    assert.equal((await w.fetch(viewerReq('DELETE'), env, ctx)).status, 204);
    assert.equal(bucket.store.has('rx/viewer'), false);
    assert.equal((await w.fetch(postMe(k2), env, ctx)).status, 403);
    // other methods on /me are the map host's 404
    for (const method of ['PUT', 'DELETE', 'PATCH']) assert.equal((await w.fetch(new Request(ADSB + '/me', { method, body: 'k=' + k2 }), env, ctx)).status, 404, method);
    // a storage that does not answer: 503, and the cookie is left alone
    r = await w.fetch(postMe(k2), { FIDS_PRIVATE: { get: async () => { throw new Error('R2 down'); } } }, ctx);
    assert.equal(r.status, 503);
    assert.equal(r.headers.get('Set-Cookie'), null);
    await r.text();
  }));
  // without the push key, or by another method, /rx/viewer is an unknown path
  await withStandIn(async () => {
    await sameAsUnknown(w, PUSH_HOST, '/rx/viewer', () => ({ method: 'PUT', headers: { Authorization: 'Bearer not-the-key' }, body: sha256('x') }), 'PUT /rx/viewer, wrong key');
    await sameAsUnknown(w, PUSH_HOST, '/rx/viewer', () => ({ method: 'GET', headers: { Authorization: 'Bearer ' + STAND_IN } }), 'GET /rx/viewer');
    await sameAsUnknown(w, PUSH_HOST, '/rx/viewer', () => ({ method: 'POST', headers: { Authorization: 'Bearer ' + STAND_IN }, body: sha256('x') }), 'POST /rx/viewer');
  });
});

test('the private list is kept apart, given to the current link only, and sent and kept only while the private view is open', async () => {
  const w = await site();
  await withStandIn(() => onClock(async (clock) => {
    const { env, bucket, ctx, settle } = setup();
    const auth = 'Bearer ' + STAND_IN;
    const k = nodeCrypto.randomBytes(32).toString('hex');
    await (await w.fetch(viewerReq('PUT', sha256(k)), env, ctx)).text();
    const U = [{ hex: 'c039a0', alt_baro: 5600, squawk: '5153', seen: 1, within: 20, info: { reg: 'C-FVVJ', type: 'Diamond DA 20-C1', owner: '' } }];
    const withU = (now) => Object.assign({}, SNAP, { now, unplaced: U });
    const mine = () => get(ADSB + '/now.json', { headers: { Cookie: 'theme=dark; __Host-rxme=' + k } });
    // nobody has the private view open: stored without it, nothing kept apart, no "me"
    let r = await w.fetch(push(withU(SNAP.now), auth), env, ctx);
    assert.deepEqual(await r.json(), { pace: 30 });
    assert.deepEqual(JSON.parse(bucket.text('rx/now.json')), SNAP);
    assert.equal(bucket.store.has('rx/near.json'), false);
    r = await w.fetch(get(ADSB + '/now.json'), env, ctx);
    assert.deepEqual(await r.json(), SNAP, 'the public map as before');
    // the private link opens the map: me, no list yet, and the private view is noted
    r = await w.fetch(mine(), env, ctx);
    assert.deepEqual(await r.json(), Object.assign({}, SNAP, { me: true }));
    assert.equal(r.headers.get('Cache-Control'), 'no-store');
    await settle();
    assert.ok(bucket.store.has('rx/watch-me'));
    // the next push is told "me"; the one after carries the list, which is kept apart
    clock.add(1000);
    r = await w.fetch(push(SNAP, auth), env, ctx);
    assert.deepEqual(await r.json(), { pace: 3, me: true });
    clock.add(3000);
    r = await w.fetch(push(withU(SNAP.now + 3), auth), env, ctx);
    assert.deepEqual(await r.json(), { pace: 3, me: true });
    assert.deepEqual(JSON.parse(bucket.text('rx/now.json')), Object.assign({}, SNAP, { now: SNAP.now + 3 }), 'never in the public list');
    assert.doesNotMatch(bucket.text('rx/now.json'), /c039a0|unplaced|within/);
    assert.deepEqual(JSON.parse(bucket.text('rx/near.json')), { now: SNAP.now + 3, unplaced: U });
    // the current link gets it; anybody else does not, whatever cookie they send
    r = await w.fetch(mine(), env, ctx);
    assert.deepEqual(await r.json(), Object.assign({}, SNAP, { now: SNAP.now + 3, me: true, unplaced: U }));
    for (const cookie of [null, 'rxme=' + k, '__Host-rxme=' + k.slice(1), '__Host-rxme=' + k.toUpperCase(), 'x__Host-rxme=' + k,
      '__Host-rxme=' + k + 'a', '__Host-rxme=' + sha256(k)]) {
      r = await w.fetch(get(ADSB + '/now.json', cookie ? { headers: { Cookie: cookie } } : {}), env, ctx);
      const d = await r.json();
      assert.ok(!('unplaced' in d) && !('me' in d), String(cookie));
    }
    // and the boards' air traffic screen reads the public list only
    r = await w.fetch(get('https://fids.orionconnected.com/traffic/YQM'), env, ctx);
    assert.doesNotMatch(await r.text(), /c039a0|C-FVVJ|within/);
    // a private list sent with an older public list is not served with a newer one
    clock.add(3000);
    await (await w.fetch(push(Object.assign({}, SNAP, { now: SNAP.now + 70 }), auth), env, ctx)).text();
    r = await w.fetch(mine(), env, ctx);
    assert.ok(!('unplaced' in (await r.json())), 'over 60 s apart');
    // a newer link: the old cookie gets the public list, and is cleared
    await (await w.fetch(viewerReq('PUT', sha256(nodeCrypto.randomBytes(32).toString('hex'))), env, ctx)).text();
    r = await w.fetch(mine(), env, ctx);
    assert.ok(!('me' in (await r.json())));
    assert.match(r.headers.get('Set-Cookie'), /^__Host-rxme=; Max-Age=0; Path=\/; Secure; HttpOnly; SameSite=Strict$/);
    // three quiet minutes on: no "me", and a list that still comes is not kept
    clock.add(181000);
    bucket.store.delete('rx/near.json');
    r = await w.fetch(push(withU(SNAP.now + 250), auth), env, ctx);
    assert.deepEqual(await r.json(), { pace: 30 });
    assert.equal(bucket.store.has('rx/near.json'), false);
    assert.ok(!('unplaced' in JSON.parse(bucket.text('rx/now.json'))));
    // a list that is not a list of planes is dropped, the public list kept
    for (const bad of [{ unplaced: 'x' }, { unplaced: [1] }, { unplaced: [[]] }, { unplaced: Array.from({ length: 101 }, () => ({ hex: 'c00001' })) }]) {
      r = await w.fetch(push(Object.assign({}, SNAP, bad), auth), env, ctx);
      assert.equal(r.status, 200);
      await r.text();
      assert.deepEqual(JSON.parse(bucket.text('rx/now.json')), SNAP);
    }
    // the takedown removes the private parts too
    await bucket.put('rx/near.json', '{}');
    await bucket.put('rx/watch-me', 'x');
    await (await w.fetch(viewerReq('PUT', sha256(k)), env, ctx)).text();
    r = await w.fetch(new Request(PUSH_HOST + '/rx/page', { method: 'DELETE', headers: { Authorization: auth } }), env, ctx);
    assert.equal(r.status, 204);
    for (const key of ['rx/near.json', 'rx/viewer', 'rx/watch-me', 'rx/now.json']) assert.equal(bucket.store.has(key), false, key);
  }));
});

test('alt_qnh and qnh are kept with the list; the phone gets alt_qnh, the boards alt_baro, and every decision is on alt_baro', async () => {
  const w = await site();
  const hp = await import(pathToFileURL(path.join(ROOT, 'workers', 'home-planes.js')).href);
  await withStandIn(() => onClock(async () => {
    const { env, bucket, ctx } = setup();
    const auth = 'Bearer ' + STAND_IN;
    // 5 km north of YQM, heading for it, on neither runway final: kept only
    // while over the lowest height there (1,000 ft). By alt_baro (1,100 ft)
    // it is; by alt_qnh (550 ft) it would not be.
    const P = { hex: 'c0507a', type: 'adsb_icao', flight: 'ACA648', lat: 46.1572, lon: -64.6786, alt_baro: 1100, alt_qnh: 550,
      gs: 140, track: 180, baro_rate: -700, seen_pos: 0.5 };
    // at 18,000 ft: alt_baro, whatever else comes with it
    const Q = { hex: 'c0507b', type: 'adsb_icao', flight: 'JZA8888', lat: 46.4, lon: -64.6786, alt_baro: 18000, alt_qnh: 17450,
      gs: 300, track: 180, baro_rate: -1500, seen_pos: 0.5 };
    const snap = { now: Date.now() / 1000, receiver: 'on', heard: 2, nopos: 0, qnh: 993.2, aircraft: [P, Q] };
    let r = await w.fetch(push(snap, auth), env, ctx);
    assert.equal(r.status, 200);
    await r.text();
    assert.deepEqual(JSON.parse(bucket.text('rx/now.json')), snap, 'stored as sent: alt_baro, alt_qnh and qnh');
    r = await w.fetch(get(ADSB + '/now.json'), env, ctx);
    assert.deepEqual(await r.json(), snap);
    r = await w.fetch(get('https://fids.orionconnected.com/traffic/YQM'), env, ctx);
    const t = await r.json();
    const near = t.planes.find((x) => x.cs === 'ACA648');
    assert.ok(near, 'kept: the lowest height is tested on alt_baro');
    // the boards' screen tests it against FR24 fixes (pressure heights) and
    // its own handoff height: alt_baro, never alt_qnh
    assert.equal(near.alt, 1100, 'the boards get the pressure height');
    assert.equal(near.ph, 'arr');
    const obj = { text: async () => bucket.text('rx/now.json'), uploaded: new Date(Date.now()) };
    const f = await hp.rxFollowPlanes(obj, hp.RX_TRAFFIC.YQM);
    assert.deepEqual(f.planes.map((x) => [x.cs, x.alt]), [['ACA648', 550], ['JZA8888', 18000]]);
    // without alt_qnh: alt_baro, as before
    const plain = JSON.stringify(Object.assign({}, snap, { aircraft: [Object.assign({}, P, { alt_qnh: undefined })] }));
    const g = await hp.rxFollowPlanes({ text: async () => plain, uploaded: new Date(Date.now()) }, hp.RX_TRAFFIC.YQM);
    assert.deepEqual(g.planes.map((x) => [x.cs, x.alt]), [['ACA648', 1100]]);
  }));
  // every decision stays on alt_baro
  assert.match(MODULE, /function rxShownAlt\(p\) \{\n\s+return rxNum\(p\.alt_baro\) && p\.alt_baro < 18000 && rxNum\(p\.alt_qnh\) \? p\.alt_qnh : p\.alt_baro;\n\}/);
  const code = MODULE.replace(/\/\/[^\n]*/g, '');
  assert.equal((code.match(/alt_qnh/g) || []).length, 2, 'read in rxShownAlt only');
  assert.equal((code.match(/rxShownAlt\(p\)/g) || []).length, 2, 'and used for what goes out to the phone only');
  const out = code.slice(code.indexOf('function rxTrafficOut('), code.indexOf('\n}\n', code.indexOf('function rxTrafficOut(')));
  assert.match(out, /\balt: Math\.round\(p\.alt_baro\),/, 'the boards get alt_baro');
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
  // between them only the air traffic screen's landings (workers/traffic-landings.js)
  // and the phone's follow-a-flight (workers/phone-follow.js), which both
  // answer null on the planes map's hosts
  assert.match(WORKER.slice(rx, back), /^const rx = await homePlanes\(request, env, ctx\);\n\s+if \(rx\) return rx;\n(\s+\/\/[^\n]*\n)*\s+const tl = await trafficLandings\(request, env, ctx\);\n\s+if \(tl\) return tl;\n(\s+\/\/[^\n]*\n)*\s+const fw = await phoneFollow\(request, env, ctx\);\n\s+if \(fw\) return fw;\n\s+$/);
  // wrangler already sends "/" to the Worker first, and the bucket is bound
  assert.deepEqual(JSON.parse(rd('wrangler.jsonc').replace(/^\s*\/\/.*$/gm, '')).assets.run_worker_first, ['/', '/credits', '/credits/']);
  assert.match(rd('wrangler.jsonc'), /"binding": "FIDS_PRIVATE", "bucket_name": "fids-private"/);
});

// ── the sender on the home PC (stream-server/home-pc/rx-push) ─────────────
const RX = path.join(ROOT, 'stream-server', 'home-pc', 'rx-push');
const PUSHER = path.join(RX, 'bin', 'fids-rx-push');
const PY = spawnSync('python3', ['--version'], { encoding: 'utf8' }).status === 0;
const NEED_PY = PY ? { timeout: 60000 } : { skip: 'python3 is not installed' };
// The fields a plane may carry (rt: its route, for an airline flight;
// alt_qnh: its height under 18,000 ft read against the local altimeter
// setting), and the only keys of the list itself (airports goes with routes
// only, qnh with a local setting only).
const KEEP = new Set(['hex', 'flight', 'lat', 'lon', 'alt_baro', 'alt_qnh', 'gs', 'track', 'baro_rate', 'geom_rate', 'squawk',
  'emergency', 'category', 'seen_pos', 'info', 'lookup', 'rt']);
// (rate, signals a minute, goes too once a whole 10-minute block is counted:
// never from one file, so never from --trim)
const TOP = ['aircraft', 'heard', 'nopos', 'now', 'receiver'];
const TOP_OFF = ['aircraft', 'heard', 'now', 'receiver'];

function tmpdir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'rx-push-'));
}
// The sender loaded as a module, with a Python harness after it.
function python(code, args, env) {
  const head = [
    'import importlib.machinery, importlib.util, json, os, sys',
    'loader = importlib.machinery.SourceFileLoader("rxpush", sys.argv[1])',
    'm = importlib.util.module_from_spec(importlib.util.spec_from_loader("rxpush", loader))',
    'loader.exec_module(m)',
  ].join('\n');
  const r = spawnSync('python3', ['-I', '-c', head + '\n' + code, PUSHER].concat(args || []),
    { encoding: 'utf8', env: Object.assign({ PATH: process.env.PATH }, env || {}), timeout: 30000 });
  assert.equal(r.stderr, '', r.stderr);
  assert.equal(r.status, 0);
  return JSON.parse(r.stdout);
}
function trim(file, env) {
  const r = spawnSync('python3', ['-I', PUSHER, '--trim', file],
    { encoding: 'utf8', env: Object.assign({ PATH: process.env.PATH }, env || {}), timeout: 30000 });
  assert.equal(r.stderr, '', r.stderr);
  assert.equal(r.status, 0);
  return { raw: r.stdout, snap: JSON.parse(r.stdout) };
}

const FIXTURE = (now) => ({
  now, messages: 4242,
  aircraft: [
    { hex: 'c0507a', type: 'adsb_icao', flight: 'TEST12  ', alt_baro: 23000, alt_geom: 23500, gs: 301.4, track: 87.2, baro_rate: -640,
      squawk: '4521', emergency: 'none', category: 'A2', lat: 46.123456789, lon: -64.987654321, nic: 8, rc: 186, seen_pos: 1.23,
      seen: 0.2, rssi: -18.3, r_dst: 12.345, r_dir: 271.2, messages: 999, mlat: [], tisb: [] },
    { hex: 'a1b2c3', type: 'mlat', lat: 46.2, lon: -64.5, seen_pos: 1, seen: 1, alt_baro: 30000 },
    { hex: 'a1b2c4', type: 'tisb_icao', lat: 46.2, lon: -64.5, seen_pos: 1, seen: 1 },
    { hex: 'a1b2c5', type: 'adsr_icao', lat: 46.2, lon: -64.5, seen_pos: 1, seen: 1 },
    { hex: 'c0007b', type: 'adsb_icao', lat: 46.3, lon: -64.6, seen_pos: 31, seen: 0.5 },
    { hex: 'c0007c', type: 'adsb_icao', seen: 1, alt_baro: 5000 },
    { hex: '~2a0001', type: 'tisb_other', lat: 46.2, lon: -64.5, seen_pos: 1, seen: 1 },
    { hex: 'C0007D', type: 'adsb_icao', alt_baro: 'ground', geom_rate: 64, lat: 46.1122, lon: -64.6786, seen_pos: 30, seen: 2,
      squawk: '12345', category: 'Z9', emergency: 'Not-A-Word' },
    { hex: 'c0007e', type: 'mode_s', seen: 70 },
    'not a plane',
  ],
});

test('--trim keeps the direct ADS-B positions and the listed fields, never the range, bearing or signal', NEED_PY, () => {
  const dir = tmpdir();
  try {
    const now = Date.now() / 1000;
    fs.writeFileSync(path.join(dir, 'aircraft.json'), JSON.stringify(FIXTURE(now)));
    fs.writeFileSync(path.join(dir, 'lookups.json'), JSON.stringify({
      c0507a: { at: 1, reg: 'C-GXYZ', type: 'DHC-8-402', owner: 'Example Air' },
      c0007d: { at: 1, none: true },
    }));
    const { raw, snap } = trim(path.join(dir, 'aircraft.json'), { STATE_DIRECTORY: dir });
    assert.equal(snap.receiver, 'on');
    assert.ok(Math.abs(snap.now - now) < 0.01, 'the receiver file time');
    assert.deepEqual(snap.aircraft.map((a) => a.hex), ['c0507a', 'c0007d'], 'no MLAT, TIS-B, ADS-R, ~address, old or missing position');
    assert.deepEqual(snap.aircraft[0], {
      hex: 'c0507a', flight: 'TEST12', lat: 46.12346, lon: -64.98765, alt_baro: 23000, gs: 301.4, track: 87.2, baro_rate: -640,
      squawk: '4521', emergency: 'none', category: 'A2', seen_pos: 1.2, info: { reg: 'C-GXYZ', type: 'DHC-8-402', owner: 'Example Air' },
    });
    assert.deepEqual(snap.aircraft[1], { hex: 'c0007d', lat: 46.1122, lon: -64.6786, alt_baro: 'ground', geom_rate: 64, seen_pos: 30, lookup: 'none' },
      'the climb rate from GPS when there is no barometric one; odd squawk, category and emergency values dropped; nobody knew it: no info, and the map is told so');
    for (const a of snap.aircraft) for (const k of Object.keys(a)) assert.ok(KEEP.has(k), 'not on the list: ' + k);
    for (const a of snap.aircraft) assert.ok(a.lookup === undefined || a.lookup === 'none', 'lookup is "none" or absent');
    assert.deepEqual(Object.keys(snap).sort(), TOP, 'with the planes, these numbers and nothing else');
    // (messages: the receiver's counter, 4242, and the plane's own, 999)
    for (const word of ['r_dst', 'r_dir', 'rssi', 'messages', 'alt_geom', '"seen"', 'nic', 'mlat', 'tisb', 'adsr', 'a1b2c']) {
      assert.ok(!raw.includes(word), word + ' is never sent');
    }
    // heard: every plane this receiver heard from the plane itself in the last minute
    assert.equal(snap.heard, 4, 'c0507a, c0007b, c0007c and c0007d');
    // nopos: those of them with no position the map may show, as a number only
    assert.equal(snap.nopos, 2, 'c0007b (its position 31 s old) and c0007c (none); never the MLAT, TIS-B or ADS-R planes, or one heard 70 s ago');
    for (const hx of ['c0007b', 'c0007c', 'c0007e']) assert.ok(!raw.includes(hx), hx + ': which planes have no position is never sent');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('--trim says the receiver is off, with no planes, when its file is missing, old or broken', NEED_PY, () => {
  const dir = tmpdir();
  try {
    const now = Date.now() / 1000;
    const off = (snap) => {
      assert.equal(snap.receiver, 'off');
      assert.deepEqual(snap.aircraft, []);
      assert.equal(snap.heard, 0);
      assert.ok(Math.abs(snap.now - now) < 30, 'the time of the push');
      assert.deepEqual(Object.keys(snap).sort(), TOP_OFF, 'no signals a minute and no count without a position');
    };
    off(trim(path.join(dir, 'missing.json')).snap);
    fs.writeFileSync(path.join(dir, 'old.json'), JSON.stringify(FIXTURE(now - 600)));
    off(trim(path.join(dir, 'old.json')).snap);
    fs.writeFileSync(path.join(dir, 'broken.json'), '{"now": 1,');
    off(trim(path.join(dir, 'broken.json')).snap);
    fs.writeFileSync(path.join(dir, 'list.json'), '[]');
    off(trim(path.join(dir, 'list.json')).snap);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a squawk goes only as four octal digits, whole; the message counter never goes, the count without a position as a plain number', NEED_PY, () => {
  const SQUAWKS = ['7700', '0000', '7103', '8000', '770', '77000', '7700\n', ' 7700', '７７００', 7700, null];
  const got = python([
    'now = 1795000000.0',
    'def at(hx, **kw):',
    '    a = {"hex": hx, "type": "adsb_icao", "lat": 46.0, "lon": -64.0, "seen_pos": 1, "seen": 1}',
    '    a.update(kw)',
    '    return a',
    'planes = [at("c%05x" % i, squawk=s) for i, s in enumerate(json.loads(sys.argv[2]))]',
    'planes.append(at("c00100", emergency="general\\n", category="A2\\n"))',
    'planes.append(at("c00101", emergency="general", category="A2"))',
    'snap = m.snapshot({"now": now, "aircraft": planes}, now)',
    'fields = {p["hex"]: [p.get("squawk"), p.get("emergency"), p.get("category")] for p in snap["aircraft"]}',
    'counts = []',
    'for v in [4242, 4242.0, 0, -1, "4242", True, None, float("inf")]:',
    '    d = {"now": now, "aircraft": []}',
    '    if v is not None:',
    '        d["messages"] = v',
    '    s = m.snapshot(d, now)',
    '    counts.append(s.get("messages", s.get("rate", "absent")))',
    'np = m.snapshot({"now": now, "aircraft": [',
    '    {"hex": "c00201", "type": "mode_s", "seen": 5},',
    '    {"hex": "c00202", "type": "adsb_icao", "lat": 46.1, "lon": -64.1, "seen_pos": 31, "seen": 2},',
    '    {"hex": "c00203", "type": "adsb_icao", "lat": 46.1, "seen_pos": 1, "seen": 1},',
    '    {"hex": "c00204"},',
    '    {"hex": "c00205", "type": "mode_s", "seen": 61},',
    '    {"hex": "c00206", "type": "mlat", "lat": 46.1, "lon": -64.1, "seen_pos": 1, "seen": 1},',
    '    {"hex": "c00207", "type": "tisb_icao", "seen": 1},',
    '    {"hex": "c00208", "type": "adsr_icao", "seen": 1},',
    '    {"hex": "~c0209", "type": "tisb_other", "seen": 1},',
    '    {"hex": "c00210", "type": "mode_s", "seen": 1},',
    '    {"hex": "c00210", "type": "adsb_icao", "lat": 46.2, "lon": -64.2, "seen_pos": 1, "seen": 1},',
    '    {"hex": "c00211", "type": "mode_s", "seen": 1},',
    '    {"hex": "C00211", "type": "mode_s", "seen": 2},',
    ']}, now)',
    'print(json.dumps({"fields": fields, "counts": counts, "nopos": np["nopos"], "sent": [p["hex"] for p in np["aircraft"]], "keys": sorted(np)}))',
  ].join('\n'), [JSON.stringify(SQUAWKS)]);
  assert.deepEqual(got.fields, {
    c00000: ['7700', null, null], c00001: ['0000', null, null], c00002: ['7103', null, null],
    c00003: [null, null, null], c00004: [null, null, null], c00005: [null, null, null], c00006: [null, null, null],
    c00007: [null, null, null], c00008: [null, null, null], c00009: [null, null, null], c0000a: [null, null, null],
    c00100: [null, null, null], c00101: [null, 'general', 'A2'],
  }, 'not octal, too short or long, a line end, a space, other digits, a number, nothing: dropped; the same for a state or category with a line end');
  assert.deepEqual(got.counts, Array(8).fill('absent'), 'the receiver counter is never in a list, whatever it holds');
  assert.deepEqual(got.sent, ['c00210']);
  assert.equal(got.nopos, 5, 'c00201 to c00204 and c00211 once: not one heard over a minute ago, MLAT, TIS-B, ADS-R, a ~ address, or one on the map');
  assert.deepEqual(got.keys, ['aircraft', 'nopos', 'now', 'receiver'], 'no counter in the file, none sent (heard is added by the loop)');
});

// Signals a minute (Rate), fed aircraft.json frames: [seconds from the start
// of a block, the receiver counter (null: none), planes heard directly,
// planes heard through MLAT]. What it would send after each frame.
function rateAfter(cases) {
  return python([
    'T = 1795000200.0  # a block starts here: a multiple of 600 s',
    'out = []',
    'for steps in json.loads(sys.argv[2]):',
    '    r = m.Rate()',
    '    vals = []',
    '    for s, count, direct, other in steps:',
    '        planes = [{"hex": "c%05x" % i, "type": "adsb_icao", "lat": 46.0, "lon": -64.0, "seen_pos": 1, "seen": 1, "messages": 7}',
    '                  for i in range(direct)]',
    '        planes += [{"hex": "a%05x" % i, "type": "mlat", "lat": 46.0, "lon": -64.0, "seen_pos": 1, "seen": 1} for i in range(other)]',
    '        d = {"now": T + s, "aircraft": planes}',
    '        if count is not None:',
    '            d["messages"] = count',
    '        r.update(d)',
    '        vals.append(r.value)',
    '    out.append(vals)',
    'print(json.dumps(out))',
  ].join('\n'), [JSON.stringify(cases)]);
}
// every 30 s from..to, the counter growing perSec10 / 10 a second
const steady = (from, to, perSec10, direct, other) => {
  const out = [];
  for (let s = from; s <= to; s += 30) out.push([s, 1000000 + perSec10 * s / 10, direct, other || 0]);
  return out;
};
// [seconds, value] each time what would be sent changes
const changes = (steps, vals) => vals.reduce((acc, v, i) => {
  const before = acc.length ? acc[acc.length - 1][1] : null;
  if (v !== before) acc.push([steps[i][0], v]);
  return acc;
}, []);

test('signals a minute is worked out on the PC: whole 10-minute blocks, rounded to the nearest 100, only with 3 planes or more', NEED_PY, () => {
  const cases = {
    // 37.4 a second is 2,244 a minute: 2,200, from the end of the first block on
    steady: steady(0, 1800, 374, 3),
    // 2,250 a minute rounds up
    half: steady(0, 600, 375, 3),
    // two planes heard directly (and two only through MLAT) is too few: nothing
    two: steady(0, 1800, 374, 2, 2),
    // busier half way through the second block: it shows when that block is over, not before
    busier: steady(0, 870, 400, 3).concat(steady(900, 1200, 800, 3).map(([s, c, d, o]) => [s, c - 800 * 900 / 10 + 400 * 900 / 10, d, o])),
    // read from half way through a block: that block is not counted
    late: steady(300, 1200, 374, 3),
    // a gap with no reading over a whole block: nothing until a block is read through again
    gap: steady(0, 480, 374, 3).concat(steady(1290, 1830, 374, 3)),
    // the receiver restarted: its count drops, and the rate goes until a block is read through again
    restart: steady(0, 990, 374, 3).concat(steady(1020, 1800, 374, 3).map(([s, c, d, o]) => [s, c - 1000000 + 500 - 374 * 1020 / 10, d, o])),
    // the clock went back
    back: steady(0, 900, 374, 3).concat([[870, 1000000 + 374 * 90 + 10, 3, 0]], steady(900, 1800, 374, 3).map(([s, c, d, o]) => [s, c + 20, d, o])),
    // a file with no counter
    nocount: steady(0, 600, 374, 3).concat([[630, null, 3, 0]], steady(660, 1260, 374, 3)),
    // the finding: one plane, two lists 3 s apart
    lone: [[0, 5000000, 1, 0], [3, 5000019, 1, 0]],
  };
  const names = Object.keys(cases);
  const got = rateAfter(names.map((n) => cases[n]));
  const ch = Object.fromEntries(names.map((n, i) => [n, changes(cases[n], got[i])]));
  assert.deepEqual(ch.steady, [[600, 2200]], 'none before a whole block; then the same until the next block is over');
  assert.deepEqual(ch.half, [[600, 2300]]);
  assert.deepEqual(ch.two, [], 'fewer than 3 planes heard directly in the block: never sent');
  assert.deepEqual(ch.busier, [[600, 2400], [1200, 3600]], 'the second block: 300 s at 40 and 300 s at 80 a second');
  assert.deepEqual(ch.late, [[1200, 2200]]);
  assert.deepEqual(ch.gap, [[1800, 2200]]);
  assert.deepEqual(ch.restart, [[600, 2200], [1020, null], [1800, 2200]]);
  assert.deepEqual(ch.back, [[600, 2200], [870, null], [1800, 2200]]);
  assert.deepEqual(ch.nocount, [[600, 2200], [630, null], [1200, 2200]], 'read again from 660 s: 540 s of that block is enough');
  assert.deepEqual(got[names.indexOf('lone')], [null, null], 'a lone plane: nothing that gives back its own count');
  // every value it can send is a multiple of 100
  for (const vals of got) for (const v of vals) assert.ok(v === null || (Number.isInteger(v) && v % 100 === 0), String(v));
});

test('the loop sends signals a minute once a whole block is counted, never the counter, and none for a block with a lone plane', NEED_PY, () => {
  const dir = tmpdir();
  try {
    const aircraft = path.join(dir, 'aircraft.json');
    const page = path.join(dir, 'planes.html');
    fs.writeFileSync(page, '<!doctype html><title>Planes over Moncton</title>');
    const got = python([
      'import contextlib, io',
      'm.AIRCRAFT, m.PAGE = sys.argv[2], sys.argv[3]',
      'm.Lookups.run = lambda self: None',
      'm.Routes.run = lambda self: None',
      'T = 1795000200.0',
      'clock = [T + 5]',
      'def write():',
      '    s = int(clock[0] - T)',
      '    n = 1 if s < 600 else 3  # one plane alone through the first block, then three',
      '    planes = [{"hex": "c%05x" % i, "type": "adsb_icao", "lat": 46.0 + i / 10, "lon": -64.0, "seen_pos": 1, "seen": 0.5,',
      '               "messages": 7 * s} for i in range(n)]',
      '    with open(m.AIRCRAFT, "w") as f:',
      '        json.dump({"now": clock[0], "messages": 1000000 + 40 * s, "aircraft": planes}, f)',
      'write()',
      'm.time.time = lambda: clock[0]',
      'def sleep(s):',
      '    clock[0] += s',
      '    if clock[0] - T > 1500:',
      '        raise KeyboardInterrupt',
      '    write()',
      'm.time.sleep = sleep',
      'lists = []',
      'def send(method, url, key, body=None, ctype=None):',
      '    if method == "PUT":',
      '        return 204, b""',
      '    lists.append(body.decode())',
      '    return 200, b\'{"pace": 30}\'',
      'm.send = send',
      'with contextlib.redirect_stdout(io.StringIO()):',
      '    try:',
      '        m.run("https://push.example", "stand-in-key")',
      '    except KeyboardInterrupt:',
      '        pass',
      'print(json.dumps(lists))',
    ].join('\n'), [aircraft, page]);
    const lists = got.map((b) => JSON.parse(b));
    assert.equal(lists.length, 50, 'every 30 s from 5 s to 1,475 s');
    for (const [i, b] of got.entries()) {
      assert.doesNotMatch(b, /messages/, 'list ' + i + ': never the counter, never a plane count');
      assert.ok(Object.keys(lists[i]).every((k) => TOP.includes(k) || k === 'rate' || k === 'airports'), 'list ' + i + ': ' + Object.keys(lists[i]));
      for (const a of lists[i].aircraft) for (const k of Object.keys(a)) assert.ok(KEEP.has(k), 'list ' + i + ': ' + k);
    }
    const at = (l) => Math.round(l.now - 1795000200);
    assert.deepEqual(lists.filter((l) => 'rate' in l).map(at), [1205, 1235, 1265, 1295, 1325, 1355, 1385, 1415, 1445, 1475],
      'the first block (a lone plane) is never sent; the second, from its end on');
    assert.ok(lists.every((l) => !('rate' in l) || l.rate === 2400), '40 a second');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the sender sends the page, then the list; sleeps the pace it is told; backs off to 5 min; logs changes only', NEED_PY, () => {
  const dir = tmpdir();
  try {
    const aircraft = path.join(dir, 'aircraft.json');
    const page = path.join(dir, 'planes.html');
    fs.writeFileSync(aircraft, JSON.stringify(FIXTURE(Date.now() / 1000)));
    fs.writeFileSync(page, '<!doctype html><title>Planes over Moncton</title>');
    const got = python([
      'import contextlib, io, urllib.error',
      'm.AIRCRAFT, m.PAGE = sys.argv[2], sys.argv[3]',
      'm.Lookups.run = lambda self: None',
      'm.Routes.run = lambda self: None',
      'answers = [(204, b""), (200, b\'{"pace": 3}\'), (200, b\'{"pace": 999}\'), (204, b""), (200, b"nope"), (200, b\'{"pace": 30}\'),',
      '           (503, b""), (503, b""), urllib.error.URLError("down"), (503, b""), (503, b""), (200, b\'{"pace": 0.5}\')]',
      'calls = []',
      'def send(method, url, key, body=None, ctype=None):',
      '    calls.append({"method": method, "url": url, "key": key, "ctype": ctype, "body": body.decode() if body else None})',
      '    a = answers.pop(0)',
      '    if isinstance(a, Exception):',
      '        raise a',
      '    return a',
      'm.send = send',
      'sleeps = []',
      'def sleep(s):',
      '    sleeps.append(s)',
      '    if len(sleeps) == 2:',
      '        with open(m.PAGE, "a") as f:',
      '            f.write("<!-- changed -->")',
      '    if len(sleeps) == 4:',
      '        os.remove(m.AIRCRAFT)',
      '    if len(sleeps) == 10:',
      '        raise KeyboardInterrupt',
      'm.time.sleep = sleep',
      'out = io.StringIO()',
      'with contextlib.redirect_stdout(out):',
      '    try:',
      '        m.run("https://push.example", "stand-in-key")',
      '    except KeyboardInterrupt:',
      '        pass',
      'print(json.dumps({"calls": calls, "sleeps": sleeps, "log": out.getvalue().splitlines(), "left": len(answers)}))',
    ].join('\n'), [aircraft, page]);
    assert.deepEqual(got.sleeps, [3, 120, 30, 30, 30, 60, 120, 240, 300, 2], 'the pace (clamped 2 to 120, 30 when unreadable), then 30 s doubling to 5 min');
    assert.equal(got.left, 0);
    assert.deepEqual(got.calls.map((c) => c.method + ' ' + c.url), [
      'PUT https://push.example/rx/page', 'POST https://push.example/rx/push', 'POST https://push.example/rx/push',
      'PUT https://push.example/rx/page', 'POST https://push.example/rx/push', 'POST https://push.example/rx/push',
      'POST https://push.example/rx/push', 'POST https://push.example/rx/push', 'POST https://push.example/rx/push',
      'POST https://push.example/rx/push', 'POST https://push.example/rx/push', 'POST https://push.example/rx/push',
    ], 'the page at start and when it changes, a list every round');
    for (const c of got.calls) {
      assert.equal(c.key, 'stand-in-key');
      assert.equal(c.ctype, c.method === 'PUT' ? 'text/html; charset=utf-8' : 'application/json');
    }
    assert.match(got.calls[3].body, /<!-- changed -->$/);
    const lists = got.calls.filter((c) => c.method === 'POST').map((c) => JSON.parse(c.body));
    assert.deepEqual(lists[0].aircraft.map((a) => a.hex), ['c0507a', 'c0007d']);
    assert.equal(lists[0].receiver, 'on');
    assert.equal(lists[0].heard, 4);
    assert.equal(lists[0].nopos, 2);
    assert.ok(lists.every((l) => !('messages' in l) && !('rate' in l)), 'never the counter; no whole block counted yet, so no rate');
    assert.ok(lists.slice(4).every((l) => l.receiver === 'off' && l.aircraft.length === 0 && l.heard === 4),
      'with the file gone: receiver off, no planes, the day\'s count kept');
    assert.ok(lists.slice(4).every((l) => !('nopos' in l)), 'and no count without a position');
    const keySha = require('node:crypto').createHash('sha256').update('stand-in-key').digest('hex').slice(0, 8);
    const log = got.log;
    assert.equal(log.length, 10, log.join('\n'));
    assert.equal(log[0], 'Sending to https://push.example (key sha256 ' + keySha + '...).');
    assert.match(log[1], /^Page sent \(\d+ bytes, sha256 [0-9a-f]{8}\)\.$/);
    assert.equal(log[2], 'Sending every 3 s (somebody has the map open); the receiver is on.');
    assert.equal(log[3], 'Sending every 120 s; the receiver is on.');
    assert.match(log[4], /^Page sent /);
    assert.equal(log[5], 'Sending every 30 s; the receiver is on.');
    assert.equal(log[6], 'Sending failed: HTTP 503. Trying again after a pause that grows to 5 min.');
    assert.equal(log[7], 'Sending failed: down. Trying again after a pause that grows to 5 min.');
    assert.equal(log[8], log[6]);
    assert.equal(log[9], 'Sending every 2 s (somebody has the map open); the receiver is off (no fresh ' + aircraft + '), so the map shows no planes.');
    assert.ok(!log.join('\n').includes('stand-in-key'), 'the key is never logged');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the key goes in the Authorization header to the address that was set, and never follows a redirect', NEED_PY, () => {
  const got = python([
    'import http.server, threading',
    'seen = []',
    'class H(http.server.BaseHTTPRequestHandler):',
    '    def do_POST(self):',
    '        n = int(self.headers.get("Content-Length") or 0)',
    '        seen.append({"path": self.path, "auth": self.headers.get("Authorization"), "ua": self.headers.get("User-Agent"),',
    '                     "ctype": self.headers.get("Content-Type"), "body": self.rfile.read(n).decode()})',
    '        if self.path == "/rx/push":',
    '            body = b\'{"pace": 3}\'',
    '            self.send_response(200)',
    '        else:',
    '            body = b""',
    '            self.send_response(302)',
    '            self.send_header("Location", "http://127.0.0.1:%d/elsewhere" % self.server.server_port)',
    '        self.send_header("Content-Length", str(len(body)))',
    '        self.end_headers()',
    '        self.wfile.write(body)',
    '    do_GET = do_POST',
    '    def log_message(self, *a):',
    '        pass',
    'srv = http.server.HTTPServer(("127.0.0.1", 0), H)',
    'threading.Thread(target=srv.serve_forever, daemon=True).start()',
    'base = "http://127.0.0.1:%d" % srv.server_port',
    'a = m.send("POST", base + "/rx/push", "stand-in-key", b\'{"now": 1}\', "application/json")',
    'b = m.send("POST", base + "/rx/moved", "stand-in-key", b"{}", "application/json")',
    'print(json.dumps({"a": [a[0], a[1].decode()], "b": [b[0], b[1].decode()], "pace": m.pace_of(a[1]), "seen": seen}))',
  ].join('\n'), [], {});
  assert.deepEqual(got.a, [200, '{"pace": 3}']);
  assert.equal(got.pace, 3);
  assert.deepEqual(got.b, [302, ''], 'a redirect is an answer, not followed');
  assert.deepEqual(got.seen.map((s) => s.path), ['/rx/push', '/rx/moved'], 'nothing asked at the address it was sent to');
  for (const s of got.seen) {
    assert.equal(s.auth, 'Bearer stand-in-key');
    assert.equal(s.ua, 'fids-rx-push/1');
    assert.equal(s.ctype, 'application/json');
  }
  assert.equal(got.seen[0].body, '{"now": 1}');
});

test('the lookups keep the planes map rules: hexdb first, then the Canadian register, and a private owner is never named', NEED_PY, () => {
  const dir = tmpdir();
  try {
    const page = (fields) => Object.entries(fields).map(([k, v]) => '<div class="l"><strong>' + k + ':</strong></div>\n<div class="v">' + v + '</div>').join('\n');
    const TC = {
      FAAA: page({ 'Common Name': 'CESSNA', 'Model Name': '172S', '24 Bit Address': 'Hex=C00001 Octal=60000001', 'Type of Registration': 'Private', Name: 'A Private Person' }),
      GAAA: page({ 'Common Name': 'PIPER', 'Model Name': 'PA-28', '24 Bit Address': 'Hex=C044AA', 'Type of Registration': 'Commercial', Name: 'Wrong Plane Ltd' }),
      FAAD: page({ 'Common Name': 'DE HAVILLAND', 'Model Name': 'DHC-8-402', '24 Bit Address': 'Hex=C00004', 'Type of Registration': 'Commercial', Name: 'Example Holdings Inc.', 'Trade Name': 'Example Air' }),
      FAAE: page({ 'Common Name': 'BELL', 'Model Name': '429', '24 Bit Address': 'Hex=C00005', 'Type of Registration': 'State', Name: 'Example Province' }),
      // commercial with no trade name: a person flying for hire, then a company
      FAAG: page({ 'Common Name': 'CESSNA', 'Model Name': '208B', '24 Bit Address': 'Hex=C00007', 'Type of Registration': 'Commercial', Name: 'Jane R Example' }),
      FAAH: page({ 'Common Name': 'CESSNA', 'Model Name': '208B', '24 Bit Address': 'Hex=C00008', 'Type of Registration': 'Commercial', Name: 'Example Charters Ltd.' }),
    };
    // What hexdb knows: an airline's plane, and two planes of private persons,
    // listed by name. One is Canadian: hexdb knowing it, the register (and its
    // private rule) is never asked.
    const HEXDB = {
      aaaaaa: { Registration: 'N123AB', Type: '737 8H4', ICAOTypeCode: 'B738', RegisteredOwners: 'Example Airlines' },
      cccccc: { Registration: 'N456CD', Type: '757 2J4', ICAOTypeCode: 'B752', RegisteredOwners: 'Jane Q Example' },
      c00006: { Registration: 'C-FAAF', Type: '172S', ICAOTypeCode: 'C172', RegisteredOwners: 'John Q Example' },
    };
    const got = python([
      'import re, threading, time, urllib.error',
      'real_sleep = time.sleep',
      'time.sleep = lambda s: None',
      'TC = json.loads(sys.argv[2])',
      'HEXDB = json.loads(sys.argv[4])',
      'asked = []',
      'class Resp:',
      '    def __init__(self, body):',
      '        self.body = body.encode()',
      '    def read(self, n=-1):',
      '        return self.body',
      '    def __enter__(self):',
      '        return self',
      '    def __exit__(self, *a):',
      '        return False',
      'def urlopen(req, timeout=None):',
      '    url = req.full_url',
      '    asked.append(url)',
      '    if url.startswith("https://hexdb.io/api/v1/aircraft/"):',
      '        hx = url.rsplit("/", 1)[1]',
      '        if hx == "c00002":',
      '            raise urllib.error.URLError("timed out")',
      '        if hx in HEXDB:',
      '            return Resp(json.dumps(HEXDB[hx]))',
      '        raise urllib.error.HTTPError(url, 404, "Not Found", {}, None)',
      '    mark = re.search(r"m=%7c(\\w+)%7c", url).group(1)',
      '    if mark == "FAAC":',
      '        raise urllib.error.URLError("timed out")',
      '    return Resp(TC[mark])',
      'm.urllib.request.urlopen = urlopen',
      'path = os.path.join(sys.argv[3], "lookups.json")',
      'lk = m.Lookups(path)',
      'now = time.time()',
      'order = ["aaaaaa", "cccccc", "c00006", "c00001", "c044a9", "c00004", "c00005", "c00003", "bbbbbb", "c00002", "c00007", "c00008"]',
      'for hx in order + ["aaaaaa"]:',
      '    lk.ask(hx, now)',
      'threading.Thread(target=lk.run, daemon=True).start()',
      'end = time.time() + 20',
      'while (lk.queued or not lk.queue.empty()) and time.time() < end:',
      '    real_sleep(0.01)',
      'real_sleep(0.05)',
      'info = {hx: lk.info(hx) for hx in order}',
      'again = []',
      'for hx, dt in [("bbbbbb", 3600), ("bbbbbb", 86400), ("c00002", 599), ("c00002", 600), ("c00003", 599), ("c00003", 600), ("aaaaaa", 10 ** 8), ("c00001", 10 ** 8)]:',
      '    fresh = m.Lookups(path)',
      '    fresh.ask(hx, lk.cache[hx]["at"] + dt)',
      '    again.append(hx in fresh.queued)',
      'marks = {hx: m.canadian_mark(hx) for hx in ["c00001", "c0001b", "c044a8", "c044a9", "c08950", "c08951", "c00000", "abcdef"]}',
      'print(json.dumps({"info": info, "asked": asked, "again": again, "saved": open(path).read(), "marks": marks}))',
    ].join('\n'), [JSON.stringify(TC), dir, JSON.stringify(HEXDB)]);
    assert.deepEqual(got.info, {
      aaaaaa: { reg: 'N123AB', type: '737 8H4', owner: 'Example Airlines' },
      cccccc: { reg: 'N456CD', type: '757 2J4', owner: '' },
      c00006: { reg: 'C-FAAF', type: '172S', owner: '' },
      c00001: { reg: 'C-FAAA', type: 'CESSNA 172S', owner: 'Private owner' },
      c044a9: { reg: 'C-GAAA', type: '', owner: '' },
      c00004: { reg: 'C-FAAD', type: 'DE HAVILLAND DHC-8-402', owner: 'Example Air' },
      c00005: { reg: 'C-FAAE', type: 'BELL 429', owner: 'Example Province' },
      c00003: { reg: 'C-FAAC', type: '', owner: '' },
      bbbbbb: null,
      c00002: null,
      c00007: { reg: 'C-FAAG', type: 'CESSNA 208B', owner: '' },
      c00008: { reg: 'C-FAAH', type: 'CESSNA 208B', owner: 'Example Charters Ltd.' },
    });
    assert.ok(!got.saved.includes('A Private Person') && !got.saved.includes('Wrong Plane'), 'a private owner, or another plane, is never kept');
    assert.ok(!got.saved.includes('Jane R Example'), 'a person holding a commercial registration is never kept either');
    // what the register said is marked as the register's; what hexdb said is not
    const saved = JSON.parse(got.saved);
    for (const hx of ['c00001', 'c00004', 'c00005', 'c00007', 'c00008']) assert.equal(saved[hx].owner_src, 'tc', hx);
    for (const hx of ['aaaaaa', 'cccccc', 'c00006']) assert.equal(saved[hx].owner_src, undefined, hx);
    const hexdb = got.asked.filter((u) => u.startsWith('https://hexdb.io/api/v1/aircraft/')).map((u) => u.slice(-6));
    assert.deepEqual(hexdb, ['aaaaaa', 'cccccc', 'c00006', 'c00001', 'c044a9', 'c00004', 'c00005', 'c00003', 'bbbbbb', 'c00002', 'c00007', 'c00008'], 'each once, in order');
    const tc = got.asked.filter((u) => u.startsWith('https://wwwapps.tc.gc.ca/'));
    assert.deepEqual(tc.map((u) => /m=%7c(\w+)%7c/.exec(u)[1]), ['FAAA', 'GAAA', 'FAAD', 'FAAE', 'FAAC', 'FAAG', 'FAAH'], 'the register only for Canadian addresses hexdb did not know (C-FAAF is not asked)');
    assert.deepEqual(got.again, [false, true, false, true, false, true, false, false],
      'unknown: again the next day; no answer: again after 10 min; known: never');
    // C-F runs from C00001 (C-FAAA) to C044A8 (C-FZZZ), C-G from C044A9 to C08950
    assert.deepEqual(got.marks, { c00001: 'C-FAAA', c0001b: 'C-FABA', c044a8: 'C-FZZZ', c044a9: 'C-GAAA', c08950: 'C-GZZZ', c08951: null, c00000: null, abcdef: null });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('an owner goes on the map only when it cannot be a private person, a seeded cache included', NEED_PY, () => {
  // hexdb gives no type of registration and names private persons and their
  // trusts: its owner shows only when the name says it flies for a living or
  // for a government. The register's own answers (owner_src "tc") stand.
  const SHOWN = ['Air Canada', 'Delta Air Lines', 'Porter Airlines', 'Qatar Airways', 'Aer Lingus', 'Italia Trasporto Aereo',
    'AeroMexico', 'PAL Aerospace Ltd', 'WestJet', 'NetJets Europe', 'Solairus Aviation', 'Cargojet Airways', 'FedEx Canada',
    'United Parcel Service', 'Lufthansa', 'EL AL', 'Icelandair', 'Iberia', 'United States Air Force', 'Royal Canadian Air Force',
    'Department of National Defence', 'Government of New Brunswick', 'Transport Canada', 'Moncton Flight College',
    'Example Helicopters Inc.', 'Private owner'];
  const HIDDEN = ['Jane Q Example', 'EXAMPLE JANE Q', 'Example, Jane', 'Jet Example', 'Blair Example', 'Clair Airey',
    'Example Holdings LLC', 'Example Aviation Family Trust', 'The Jane Example Revocable Trust', 'Example Trust Company NA Trustee',
    'Example Air Estate', 'Example Province', '   ', ''];
  const MARKED = ['Example Province', 'Example Holdings Inc.', 'Private owner'];
  const entries = [...SHOWN, ...HIDDEN].map((owner) => ({ at: 1, reg: 'N1', owner }))
    .concat(MARKED.map((owner) => ({ at: 1, reg: 'C-FAAA', owner, owner_src: 'tc' })));
  const got = python('print(json.dumps([m.shown_owner(e) for e in json.loads(sys.argv[2])]))', [JSON.stringify(entries)]);
  assert.deepEqual(got, [...SHOWN, ...HIDDEN.map(() => ''), ...MARKED]);

  // a cache seeded from the Mac, which showed hexdb owners as given
  const dir = tmpdir();
  try {
    const now = Date.now() / 1000;
    const at = (hex, lat) => ({ hex, type: 'adsb_icao', lat, lon: -64.5, seen_pos: 1, seen: 1, alt_baro: 30000 });
    fs.writeFileSync(path.join(dir, 'aircraft.json'), JSON.stringify({ now, aircraft: [at('aa0001', 46.1), at('aa0002', 46.2), at('aa0003', 46.3), at('c00001', 46.4)] }));
    fs.writeFileSync(path.join(dir, 'lookups.json'), JSON.stringify({
      aa0001: { at: 1, reg: 'N456CD', type: '757 2J4', owner: 'Jane Q Example' },
      aa0002: { at: 1, reg: 'N789EF', type: 'G650', owner: 'Example Aviation Family Trust' },
      aa0003: { at: 1, reg: 'N123AB', type: '737 8H4', owner: 'Example Airlines' },
      c00001: { at: 1, reg: 'C-FAAA', type: 'CESSNA 172S', owner: 'Private owner' },
    }));
    const { raw, snap } = trim(path.join(dir, 'aircraft.json'), { STATE_DIRECTORY: dir });
    const info = Object.fromEntries(snap.aircraft.map((a) => [a.hex, a.info]));
    assert.deepEqual(info, {
      aa0001: { reg: 'N456CD', type: '757 2J4', owner: '' },
      aa0002: { reg: 'N789EF', type: 'G650', owner: '' },
      aa0003: { reg: 'N123AB', type: '737 8H4', owner: 'Example Airlines' },
      c00001: { reg: 'C-FAAA', type: 'CESSNA 172S', owner: 'Private owner' },
    });
    for (const name of ['Jane Q Example', 'Family Trust']) assert.ok(!raw.includes(name), name + ' is never sent');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a plane nobody knew is sent as lookup "none"; one still being asked, or asked with no answer, as nothing', NEED_PY, () => {
  const dir = tmpdir();
  try {
    fs.writeFileSync(path.join(dir, 'lookups.json'), JSON.stringify({
      a00001: { at: 1, none: true },
      a00002: { at: 1, none: true, failed: true },
      c00003: { at: 1, reg: 'C-FAAC', failed: true },
      a00004: { at: 1, reg: 'N123AB', type: '737 8H4', owner: 'Example Airlines' },
    }));
    const got = python('lk = m.Lookups(sys.argv[2])\nprint(json.dumps({hx: lk.fields(hx) for hx in ["a00001", "a00002", "c00003", "a00004", "a00005"]}))',
      [path.join(dir, 'lookups.json')]);
    assert.deepEqual(got, {
      a00001: { lookup: 'none' },
      a00002: {},
      c00003: { info: { reg: 'C-FAAC', type: '', owner: '' } },
      a00004: { info: { reg: 'N123AB', type: '737 8H4', owner: 'Example Airlines' } },
      a00005: {},
    }, 'as the planes map on the Mac: "none" only when nobody knew it, not after a lookup that got no answer');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('with the hexdb.io plan key the v2 address is asked with X-API-Key; a refused key falls back to the free address, once', NEED_PY, () => {
  const got = python([
    'import urllib.error',
    'asked = []',
    'V2 = {"hex": "4010EE", "registration": "G-EZBZ", "manufacturer": "Airbus", "type": "A319 111", "icao_type_code": "A319", "registered_owner": "easyJet UK"}',
    'V1 = {"ModeS": "4010EE", "Registration": "G-EZBZ", "Type": "A319 111", "ICAOTypeCode": "A319", "RegisteredOwners": "easyJet UK"}',
    'refuse = [False]',
    'class Resp:',
    '    def __init__(self, body):',
    '        self.body = body.encode()',
    '    def read(self, n=-1):',
    '        return self.body',
    '    def __enter__(self):',
    '        return self',
    '    def __exit__(self, *a):',
    '        return False',
    'def urlopen(req, timeout=None):',
    '    asked.append({"url": req.full_url, "key": req.get_header("X-api-key"), "ua": req.get_header("User-agent")})',
    '    hx = req.full_url.rsplit("/", 1)[1]',
    '    if req.full_url.startswith("https://hexdb.io/api/v2/aircraft/"):',
    '        if refuse[0]:',
    '            raise urllib.error.HTTPError(req.full_url, 401, "Unauthorized", {}, None)',
    '        if hx == "4010ee":',
    '            return Resp(json.dumps(V2))',
    '        if hx == "0dd000":',
    '            return Resp(json.dumps({"message": "over quota"}))',
    '        raise urllib.error.HTTPError(req.full_url, 404, "Not Found", {}, None)',
    '    if hx == "4010ee":',
    '        return Resp(json.dumps(V1))',
    '    raise urllib.error.HTTPError(req.full_url, 404, "Not Found", {}, None)',
    'def plain(req, timeout=None):',
    '    asked.append({"via": "urlopen"})',
    '    return urlopen(req, timeout)',
    'def guarded(req, timeout=None):',
    '    asked.append({"via": "no-redirect"})',
    '    return urlopen(req, timeout)',
    'm.urllib.request.urlopen = plain',
    'class Guarded:',
    '    open = staticmethod(guarded)',
    'real_opener = m.OPENER',
    'm.OPENER = Guarded()',
    'import io, contextlib',
    'out = io.StringIO()',
    'm.HEXDB_KEY = "stand-in-hexdb-key"',
    'with contextlib.redirect_stdout(out):',
    '    a = m.hexdb("4010ee")',
    '    b = m.hexdb("abcdef")',
    '    e = m.hexdb("0dd000")',
    '    f = m.hexdb("0dd000")',
    '    refuse[0] = True',
    '    c = m.hexdb("4010ee")',
    '    d = m.hexdb("4010ee")',
    '# the real opener: a redirect is refused, so the header never reaches another host',
    'r = urllib.request.Request("https://hexdb.io/api/v2/aircraft/4010ee", headers={"X-API-Key": "k"})',
    'h = [x for x in real_opener.handlers if isinstance(x, urllib.request.HTTPRedirectHandler)]',
    'moved = [x.redirect_request(r, None, c, "Moved", {}, "http://elsewhere.example/a") for x in h for c in (301, 302, 307, 308)]',
    'print(json.dumps({"a": a, "b": b, "c": c, "d": d, "e": e, "f": f, "asked": asked, "log": out.getvalue(), "left": m.HEXDB_KEY,',
    '                  "redirect_handlers": [type(x).__name__ for x in h], "moved": moved}))',
  ].join('\n'));
  const want = { reg: 'G-EZBZ', type: 'A319 111', owner: 'easyJet UK' };
  assert.deepEqual(got.a, want, 'v2 names read as the v1 ones were');
  assert.equal(got.b, null, 'not known: none');
  assert.deepEqual(got.c, want, 'refused: the same answer from the free address');
  assert.deepEqual(got.d, want);
  const vias = got.asked.filter((q) => q.via).map((q) => q.via);
  assert.deepEqual(vias, ['no-redirect', 'no-redirect', 'no-redirect', 'no-redirect', 'no-redirect', 'urlopen', 'urlopen'], 'every keyed request through the opener that follows no redirect');
  assert.equal(got.e, null, 'a v2 answer without names: none');
  assert.equal(got.f, null);
  assert.deepEqual(got.redirect_handlers, ['NoRedirect'], 'the opener has only the refusing redirect handler');
  assert.deepEqual(got.moved, [null, null, null, null], 'no redirect is followed, so the key is not copied to another host');
  got.asked = got.asked.filter((q) => !q.via);
  assert.deepEqual(got.asked.map((q) => [q.url, q.key]), [
    ['https://hexdb.io/api/v2/aircraft/4010ee', 'stand-in-hexdb-key'],
    ['https://hexdb.io/api/v2/aircraft/abcdef', 'stand-in-hexdb-key'],
    ['https://hexdb.io/api/v2/aircraft/0dd000', 'stand-in-hexdb-key'],
    ['https://hexdb.io/api/v2/aircraft/0dd000', 'stand-in-hexdb-key'],
    ['https://hexdb.io/api/v2/aircraft/4010ee', 'stand-in-hexdb-key'],
    ['https://hexdb.io/api/v1/aircraft/4010ee', null],
    ['https://hexdb.io/api/v1/aircraft/4010ee', null],
  ], 'the key goes only in the header, only to v2, and not again once refused');
  for (const q of got.asked) assert.equal(q.ua, 'orionconnected-planes-map/2', 'a User-Agent that names the project');
  assert.equal(got.left, null);
  const said = got.log.split('\n').filter(Boolean);
  assert.equal(said.length, 2, 'the odd answer and the refusal, each said once');
  assert.match(said[0], /^hexdb\.io v2 answered without a registration or a type \(fields: message\)/);
  assert.match(said[1], /hexdb\.io refused the API key \(HTTP 401\)/);
  assert.ok(!got.log.includes('over quota'), 'field names only, no values');
  assert.ok(!got.log.includes('stand-in-hexdb-key'), 'the key is never printed');
});

// ── the private view, on the PC: Reach, unplaced, --new-link ─────────────
test('Reach: the radius around the airport that held 9 in 10 of the placed planes as loud, rounded up; none with too few', NEED_PY, () => {
  const got = python([
    'import tempfile',
    'r = m.Reach(None)',
    'out = {"empty": r.within(-12.2)}',
    'def at(hx, km, rssi, seen_pos=1, typ="adsb_icao"):',
    '    return {"hex": hx, "type": typ, "lat": m.CENTRE[0] + km / 111.195, "lon": m.CENTRE[1], "seen_pos": seen_pos, "seen": 0.5, "rssi": rssi}',
    'data = {"now": 1000, "aircraft": [at("c%05x" % i, i + 1, -12.0) for i in range(39)]}',
    'r.update(data, 1000)',
    'out["thirtynine"] = r.within(-12.2)',
    'r.update(data, 1030)',
    'out["again"] = r.within(-12.2)',
    'r.update({"now": 1000, "aircraft": [at("d00001", 40, -11.6), at("d00002", 5, -12, seen_pos=6), at("d00003", 5, -12, typ="mlat"),',
    '          at("d00004", 600, -12), {"hex": "d00005", "type": "adsb_icao", "seen": 1, "rssi": -12}, at("d00006", 5, None)]}, 1000)',
    'out["forty"] = r.within(-12.2)',
    'out["bins"] = {str(k): len(v) for k, v in r.bins.items()}',
    'out["borrowed"] = r.within(-10.6)',
    'out["far"] = r.within(-16)',
    'out["none"] = [r.within(v) for v in (None, "x", float("nan"))]',
    'p = os.path.join(tempfile.mkdtemp(), "reach.json")',
    'r.path = p',
    'r.save(5000)',
    'out["reloaded"] = m.Reach(p).within(-12.2)',
    'text = open(p).read()',
    'out["file"] = {"keys": sorted(json.loads(text)), "hex": "c00001" in text or "d00001" in text}',
    'print(json.dumps(out))',
  ].join('\n'));
  assert.equal(got.empty, null);
  assert.equal(got.thirtynine, null, '39 distances are too few');
  assert.equal(got.again, null, 'one distance a plane a minute');
  assert.equal(got.forty, 40, '1 to 40 km: 9 in 10 within 36 km, rounded up to 40');
  assert.deepEqual(got.bins, { '-12': 40 }, 'not from a position over 5 s old, MLAT, one over 500 km, no position or no signal');
  assert.equal(got.borrowed, 40, 'from the bins either side');
  assert.equal(got.far, null);
  assert.deepEqual(got.none, [null, null, null]);
  assert.equal(got.reloaded, 40, 'kept over a restart');
  assert.deepEqual(got.file, { keys: ['bins'], hex: false }, 'distances only: no plane named');
});

test('unplaced: the planes the count is of, with the listed fields and a radius only; never the signal, a range or a bearing', NEED_PY, () => {
  const now = Date.now() / 1000;
  const data = FIXTURE(now);
  data.aircraft.push(
    { hex: 'c039a0', type: 'mode_s', alt_baro: 5600, squawk: '5153', seen: 0.8, rssi: -9.4, r_dst: 3.2, r_dir: 40, messages: 964 },
    { hex: 'c0007f', type: 'adsb_icao', flight: 'ACA123 ', alt_baro: 31000, seen: 3.6, rssi: -30, emergency: 'none', category: 'A3' },
  );
  const got = python([
    'now = float(sys.argv[2])',
    'data = json.loads(sys.argv[3])',
    'r = m.Reach(None)',
    'r.within = lambda rssi: 20 if m.num(rssi) is not None and rssi > -15 else None',
    'snap = m.snapshot(data, now, lambda hx: {})',
    'info = {"info": {"reg": "C-FVVJ", "type": "Diamond DA 20-C1", "owner": ""}}',
    'u = m.unplaced(data, now, [p["hex"] for p in snap["aircraft"]], lambda hx: info if hx == "c039a0" else {}, r)',
    'old = m.unplaced(dict(data, now=now - 120), now, [], None, r)',
    'print(json.dumps({"nopos": snap["nopos"], "u": u, "old": old}))',
  ].join('\n'), [String(now), JSON.stringify(data)]);
  assert.equal(got.nopos, got.u.length, 'the same planes the count is of');
  assert.deepEqual(got.u.map((p) => p.hex), ['c039a0', 'c0007b', 'c0007c', 'c0007f'], 'the smallest circle first, then the latest heard');
  assert.deepEqual(got.u[0], { hex: 'c039a0', alt_baro: 5600, squawk: '5153', seen: 1, within: 20, info: { reg: 'C-FVVJ', type: 'Diamond DA 20-C1', owner: '' } });
  assert.deepEqual(got.u[3], { hex: 'c0007f', flight: 'ACA123', alt_baro: 31000, emergency: 'none', category: 'A3', seen: 4 });
  const ALLOWED = new Set(['hex', 'flight', 'alt_baro', 'alt_qnh', 'squawk', 'emergency', 'category', 'seen', 'within', 'info', 'lookup']);
  for (const p of got.u) for (const k of Object.keys(p)) assert.ok(ALLOWED.has(k), p.hex + ': ' + k);
  assert.ok(!got.u.some((p) => p.hex === 'c0507a' || p.hex === 'c0007d' || p.hex === 'a1b2c3' || p.hex === 'c0007e'),
    'not a plane on the map, MLAT, or one not heard in the last minute');
  assert.deepEqual(got.old, [], 'none from an old file');
});

// On a deep low (993 hPa) an arrival 1 nm out on a normal glide
// path showed 1,100 ft (alt_baro, read against 1013.25 hPa) while it was
// about 550 ft above the sea (its GPS height agreed). Under 18,000 ft the PC
// now adds alt_qnh, read against the local altimeter setting the planes send.
test('heights under 18,000 ft: alt_qnh read against the local setting (the median the planes give); alt_baro as it is', NEED_PY, () => {
  const now = Date.now() / 1000;
  const at = (hex, alt, qnh, extra) => Object.assign({ hex, type: 'adsb_icao', lat: 46.2, lon: -64.5, seen_pos: 1, seen: 1, alt_baro: alt },
    qnh === undefined ? {} : { nav_qnh: qnh }, extra || {});
  const lists = {
    // three planes under 18,000 ft set 993.0 to 993.6; one in the flight
    // levels sets 1013.2; one on the ground and one with no setting
    low: [at('c00001', 1100, 993.2), at('c00002', 9000, 993.6), at('c00003', 5000, 993.0), at('c00004', 37000, 1013.2),
      at('c00005', 'ground', 993.2), at('c00006', 3000)],
    // only the standard setting (within 0.5 of 1013.25), or none that is real: no local setting
    std: [at('c00001', 1100, 1013.2), at('c00002', 9000, 1013.6), at('c00003', 5000, 1013.0), at('c00004', 4000, 939.9),
      at('c00005', 4000, 1060.1), at('c00006', 4000, '993.2'), at('c00007', 4000, true)],
    // a setting from 18,000 ft up is never the local one, nor one heard by MLAT
    top: [at('c00001', 18000, 993.2), at('c00002', 3000), at('c00003', 1100, 993.2, { type: 'mlat' })],
    // an even count: half way between the two in the middle
    even: [at('c00001', 1100, 990.0), at('c00002', 2000, 996.0)],
    // a strong high: alt_baro reads too low, alt_qnh is higher
    high: [at('c00001', 0, 1030.0), at('c00002', 17975, 1030.0), at('c00003', -150, 1030.0)],
  };
  const got = python([
    'now = float(sys.argv[2])',
    'lists = json.loads(sys.argv[3])',
    'out = {}',
    'for k, ac in lists.items():',
    '    data = {"now": now, "aircraft": ac}',
    '    snap = m.snapshot(data, now)',
    '    out[k] = {"keys": sorted(snap), "qnh": snap.get("qnh"), "local": m.local_qnh(data),',
    '              "planes": {p["hex"]: [p.get("alt_baro"), p.get("alt_qnh")] for p in snap["aircraft"]},',
    '              "raw": json.dumps(snap)}',
    'base = {"lat": 46.2, "lon": -64.5, "seen_pos": 1, "alt_baro": 1100}',
    'out["own"] = m.plane(dict(base, nav_qnh=993.2), "c00009")',
    'out["local_first"] = m.plane(dict(base, nav_qnh=1003.0), "c00009", 993.2)',
    'out["formula"] = [m.alt_qnh(a, q) for a, q in [(1100, 993.2), (1100, 993.0), (1100, 1013.25), (1100, 1013.0), (5000, 980.0),',
    '                  (0, 1030.0), (17999, 993.2), (18000, 993.2), (25000, 993.2), ("ground", 993.2), (None, 993.2), (True, 993.2), (1100, None)]]',
    'print(json.dumps(out))',
  ].join('\n'), [String(now), JSON.stringify(lists)]);
  // the altimeter formula, to the nearest 25 ft: 1,100 ft at 993.2 hPa is 550 ft
  assert.deepEqual(got.formula, [550, 550, 1100, 1100, 4075, 450, 17450, null, null, null, null, null, null]);
  // tonight: the median of 993.0, 993.2 and 993.6, never the flight levels' 1013.2 or a plane on the ground
  assert.equal(got.low.local, 993.2);
  assert.equal(got.low.qnh, 993.2);
  assert.deepEqual(got.low.keys, ['aircraft', 'nopos', 'now', 'qnh', 'receiver']);
  assert.deepEqual(got.low.planes, {
    c00001: [1100, 550], c00002: [9000, 8450], c00003: [5000, 4450], c00004: [37000, null], c00005: ['ground', null],
    c00006: [3000, 2450],
  }, 'every plane under 18,000 ft (one with no setting of its own too); never one in the flight levels or on the ground');
  assert.ok(!got.low.raw.includes('nav_qnh'), 'the settings themselves are not sent');
  // the standard setting only: no local setting, no qnh, no alt_qnh, alt_baro as it is
  assert.equal(got.std.local, null);
  assert.deepEqual(got.std.keys, ['aircraft', 'nopos', 'now', 'receiver']);
  assert.deepEqual(got.std.planes, { c00001: [1100, null], c00002: [9000, null], c00003: [5000, null], c00004: [4000, null],
    c00005: [4000, null], c00006: [4000, null], c00007: [4000, null] });
  assert.equal(got.top.local, null);
  assert.deepEqual(got.top.planes, { c00001: [18000, null], c00002: [3000, null] });
  assert.equal(got.even.qnh, 993);
  assert.deepEqual(got.even.planes, { c00001: [1100, 550], c00002: [2000, 1450] });
  assert.deepEqual(got.high.planes, { c00001: [0, 450], c00002: [17975, 18425], c00003: [-150, 300] });
  // a plane is read against the local setting it is given, never its own
  // (the local one is the median of those, so there is no other to fall back on)
  assert.ok(!('alt_qnh' in got.own), 'no setting given: no alt_qnh');
  assert.equal(got.own.alt_baro, 1100);
  assert.equal(got.local_first.alt_qnh, 550);
});

test('the planes without a position carry alt_qnh too, from the same local setting', NEED_PY, () => {
  const now = Date.now() / 1000;
  const data = { now, aircraft: [
    { hex: 'c00001', type: 'adsb_icao', lat: 46.2, lon: -64.5, seen_pos: 1, seen: 1, alt_baro: 1100, nav_qnh: 993.2 },
    { hex: 'c039a0', type: 'mode_s', alt_baro: 5600, seen: 0.8 },
    { hex: 'c0007f', type: 'adsb_icao', alt_baro: 31000, seen: 3.6 },
    { hex: 'c0007e', type: 'adsb_icao', alt_baro: 'ground', seen: 2 },
  ] };
  const got = python([
    'now = float(sys.argv[2])',
    'data = json.loads(sys.argv[3])',
    'snap = m.snapshot(data, now)',
    'u = m.unplaced(data, now, [p["hex"] for p in snap["aircraft"]])',
    'print(json.dumps({p["hex"]: [p.get("alt_baro"), p.get("alt_qnh")] for p in u}))',
  ].join('\n'), [String(now), JSON.stringify(data)]);
  assert.deepEqual(got, { c039a0: [5600, 5050], c0007f: [31000, null], c0007e: ['ground', null] });
});

// The local setting comes from the few planes under 18,000 ft that send one.
// When the only such plane leaves (lands, goes out of range), every other
// height would jump by the whole correction (550 ft at 993 hPa) between two
// lists, and the boards would read a jump like that as a go-around. So the
// PC holds the last setting for 15 minutes.
test('the local setting is held for 15 minutes when no plane gives one, for the list and the planes without a position alike', NEED_PY, () => {
  const now = Date.now() / 1000;
  const at = (hex, alt, qnh) => Object.assign({ hex, type: 'adsb_icao', lat: 46.2, lon: -64.5, seen_pos: 1, seen: 1, alt_baro: alt },
    qnh === undefined ? {} : { nav_qnh: qnh });
  const nopos = { hex: 'c039a0', type: 'mode_s', alt_baro: 5600, seen: 0.8 };
  const lists = {
    // c00001 is the only plane that sends a setting
    with: [at('c00001', 1100, 993.2), at('c00002', 3000), nopos],
    gone: [at('c00002', 3000), nopos],
    other: [at('c00002', 3000, 1003.0), nopos],
  };
  const got = python([
    'now = float(sys.argv[2])',
    'lists = json.loads(sys.argv[3])',
    'h = m.QnhHold()',
    'def push(k, dt):',
    '    t = now + dt',
    '    data = {"now": t, "aircraft": lists[k]}',
    '    q = h.update(data, t)',
    '    snap = m.snapshot(data, t, None, q)',
    '    u = m.unplaced(data, t, [p["hex"] for p in snap["aircraft"]], None, None, q)',
    '    return [snap.get("qnh"), {p["hex"]: p.get("alt_qnh") for p in snap["aircraft"] + u}]',
    'out = [push("with", 0), push("gone", 3), push("gone", 900), push("gone", 901), push("gone", 904),',
    '       push("with", 1000), push("other", 1003), push("gone", 1006)]',
    'print(json.dumps(out))',
  ].join('\n'), [String(now), JSON.stringify(lists)]);
  assert.deepEqual(got, [
    [993.2, { c00001: 550, c00002: 2450, c039a0: 5050 }],
    [993.2, { c00002: 2450, c039a0: 5050 }],     // the plane gone: the same heights
    [993.2, { c00002: 2450, c039a0: 5050 }],     // still held 15 minutes on
    [null, { c00002: null, c039a0: null }],      // then none
    [null, { c00002: null, c039a0: null }],
    [993.2, { c00001: 550, c00002: 2450, c039a0: 5050 }],
    [1003, { c00002: 2725, c039a0: 5325 }],     // a new setting replaces the held one at once
    [1003, { c00002: 2725, c039a0: 5325 }],     // and is the one held
  ]);
  // the sender holds it, and gives the list and the planes without a position the same one
  const src = fs.readFileSync(PUSHER, 'utf8');
  assert.match(src, /^QNH_HOLD = 900 /m);
  assert.match(src, /\n {16}qnh = qnh_hold\.update\(data, now\)\n/);
  assert.match(src, /snap = snapshot\(data, now, lookups\.fields, qnh\)/);
  assert.match(src, /unplaced\(data, now, \[p\["hex"\] for p in snap\["aircraft"\]\], lookups\.fields, reach, qnh\)/);
});

test('the sender adds the planes without a position only after the Worker says the private view is open', NEED_PY, () => {
  const dir = tmpdir();
  try {
    const aircraft = path.join(dir, 'aircraft.json');
    const page = path.join(dir, 'planes.html');
    const data = FIXTURE(Date.now() / 1000);
    data.aircraft.push({ hex: 'c039a0', type: 'mode_s', alt_baro: 5600, seen: 0.8, rssi: -9.4 });
    fs.writeFileSync(aircraft, JSON.stringify(data));
    fs.writeFileSync(page, '<!doctype html><title>Planes over Moncton</title>');
    const got = python([
      'import contextlib, io',
      'm.AIRCRAFT, m.PAGE = sys.argv[2], sys.argv[3]',
      'm.Lookups.run = lambda self: None',
      'm.Routes.run = lambda self: None',
      'answers = [(204, b""), (200, b\'{"pace": 3}\'), (200, b\'{"pace": 3, "me": true}\'), (200, b\'{"pace": 3, "me": true}\'),',
      '           (200, b\'{"pace": 3, "me": "yes"}\'), (200, b\'{"pace": 3, "me": true}\'), (503, b""), (200, b\'{"pace": 3}\')]',
      'calls = []',
      'def send(method, url, key, body=None, ctype=None):',
      '    calls.append({"method": method, "body": body.decode() if body else None})',
      '    return answers.pop(0)',
      'm.send = send',
      'sleeps = []',
      'def sleep(s):',
      '    sleeps.append(s)',
      '    if len(sleeps) == 7:',
      '        raise KeyboardInterrupt',
      'm.time.sleep = sleep',
      'with contextlib.redirect_stdout(io.StringIO()):',
      '    try:',
      '        m.run("https://push.example", "stand-in-key")',
      '    except KeyboardInterrupt:',
      '        pass',
      'print(json.dumps({"lists": [json.loads(c["body"]) for c in calls if c["method"] == "POST"]}))',
    ].join('\n'), [aircraft, page]);
    assert.deepEqual(got.lists.map((l) => 'unplaced' in l), [false, false, true, true, false, true, false],
      'only after an answer with "me": true (not "yes"), and never right after a failed push');
    for (const l of got.lists.filter((x) => x.unplaced)) {
      assert.deepEqual(l.unplaced.map((p) => p.hex).sort(), ['c0007b', 'c0007c', 'c039a0']);
      assert.doesNotMatch(JSON.stringify(l.unplaced), /rssi|r_dst|r_dir|messages|"lat"|"lon"/);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ── routes: where an airline flight comes from and where it is going ──────
// The standing data from trimmed copies of the real files (CC0), the Moncton
// board from two recordings of the board Worker answer.
const VRS_FX = path.join(ROOT, 'tests', 'fixtures', 'vrs-standing-data');
const YQM_ARR = path.join(ROOT, 'tests', 'fixtures', 'yqm-worker-2026-12-07-1324-arrivals.json');
const YQM_DEP = path.join(ROOT, 'tests', 'fixtures', 'yqm-worker-2026-12-07-1324-departures.json');
// Python after the sender: vrs_get reads the fixture folder (sys.argv[2]; a
// file it lacks is a 404, as on GitHub), the board is never asked unless a
// test says so, and planes are put by distance (km) and course from an airport.
const ROUTES_PY = [
  'import calendar, math',
  'FX = sys.argv[2]',
  'got_paths = []',
  'def vrs_get(path):',
  '    got_paths.append(path)',
  '    f = os.path.join(FX, *path.split("/"))',
  '    if not os.path.isfile(f):',
  '        return 404, b""',
  '    with open(f, "rb") as h:',
  '        return 200, h.read()',
  'm.vrs_get = vrs_get',
  'def no_board(base, path):',
  '    raise AssertionError("the board is not asked here")',
  'm.board_get = no_board',
  'AP = {"YQM": (46.112202, -64.678596), "YYZ": (43.6772, -79.6306), "YHZ": (44.880798, -63.508598), "YFC": (45.8689, -66.537201),',
  '      "YYC": (51.113899, -114.019997), "LHR": (51.4706, -0.461941), "YOW": (45.322498, -75.669197), "YYT": (47.618599, -52.7519),',
  '      "YTZ": (43.627499, -79.396202), "BOS": (42.3643, -71.005203), "YSJ": (45.316101, -65.890297), "CDG": (49.012798, 2.55),',
  '      "YUL": (45.4706, -73.740799), "YYJ": (48.6469, -123.426003), "BZZ": (51.75, -1.58362)}',
  'def dest(lat, lon, km, crs):',
  '    r = math.pi / 180',
  '    d = km / 6371.0',
  '    la1, lo1, b = lat * r, lon * r, crs * r',
  '    la2 = math.asin(math.sin(la1) * math.cos(d) + math.cos(la1) * math.sin(d) * math.cos(b))',
  '    lo2 = lo1 + math.atan2(math.sin(b) * math.sin(d) * math.cos(la1), math.cos(d) - math.sin(la1) * math.sin(la2))',
  '    return la2 / r, lo2 / r',
  'AIRLINE = {"reg": "C-FABC", "type": "A220-300", "owner": "Air Canada"}',
  'def at_point(cs, lat, lon, alt, vs, trk, info=True, **extra):',
  '    p = {"hex": "c0beef", "lat": round(lat, 5), "lon": round(lon, 5), "alt_baro": alt, "gs": 280, "track": round(trk, 1),',
  '         "baro_rate": vs, "seen_pos": 0.4}',
  '    if cs is not None:',
  '        p["flight"] = cs',
  '    if info is True:',
  '        p["info"] = dict(AIRLINE)',
  '    elif info:',
  '        p["info"] = info',
  '    p.update(extra)',
  '    return p',
  'def plane(cs, at, km, crs, alt, vs, to=None, trk=None, **kw):',
  '    lat, lon = dest(AP[at][0], AP[at][1], km, crs)',
  '    return at_point(cs, lat, lon, alt, vs, m.course(lat, lon, *AP[to]) if trk is None else trk, **kw)',
  '# at cruise, a share f of the way along the great circle from a to b, heading for b',
  'def cruise(cs, a, b, f, alt, **kw):',
  '    lat, lon = dest(AP[a][0], AP[a][1], m.gc_km(*AP[a], *AP[b]) * f, m.course(*AP[a], *AP[b]))',
  '    return at_point(cs, lat, lon, alt, 0, m.course(lat, lon, *AP[b]), **kw)',
  '# km out of the airport to, on the line from frm, heading for it',
  'def inbound(cs, to, frm, km, alt, vs, **kw):',
  '    lat, lon = dest(AP[to][0], AP[to][1], km, m.course(*AP[to], *AP[frm]))',
  '    return at_point(cs, lat, lon, alt, vs, m.course(lat, lon, *AP[to]), **kw)',
  '# the leg rules alone (leg_fits), with no Moncton rule: does the plane fit the leg a-b?',
  'def geom(p, a, b):',
  '    alt, trk = m.num(p.get("alt_baro")), m.num(p.get("track"))',
  '    if alt is None or trk is None:',
  '        return False',
  '    return m.leg_fits(p["lat"], p["lon"], trk, alt, m.num(p.get("baro_rate")), (a, "", AP[a][0], AP[a][1]), (b, "", AP[b][0], AP[b][1]))',
  '# a usual route any plane would get, to tell "no route" from "the usual route instead"',
  'SENTINEL = (("XXX", "Nowhere", None, None), ("ZZZ", "Elsewhere", None, None), "u")',
  'def ready(rt, cs_list, t=1000.0):',
  '    for i in range(60):   # heard every 10 s: one download each time, until all it needs is read',
  '        rt.attach({"aircraft": [plane(cs, "YQM", 300, 270, 35000, 0, trk=90) for cs in cs_list]}, t)',
  '        rt.step(t)',
  '        t += 10',
  '    return t',
  'def route(rt, p, t):',
  '    snap = {"aircraft": [p]}',
  '    rt.attach(snap, t)',
  '    return [p.get("rt"), snap.get("airports")]',
].join('\n');
const routesPy = (code, args) => python(ROUTES_PY + '\n' + code, [VRS_FX].concat(args || []));
const ATLANTIC = [['YYC', 'LHR', 'u'], { YYC: ['Calgary', 51.11, -114.02], LHR: ['London', 51.47, -0.46] }];
const BORDER = [['YTZ', 'BOS', 'u'], { YTZ: ['Toronto', 43.63, -79.4], BOS: ['Boston', 42.36, -71.01] }];

test('routes: the sender names a board row by the callsigns the boards use (fids-core.js tables and rules, traffic.js windows)', NEED_PY, () => {
  const core = rd('fids-current/js/fids-core.js');
  const at = core.indexOf('const CALLSIGN_TO_IATA = {');
  const table = core.slice(at, core.indexOf('\n};', at) + 3).replace('const CALLSIGN_TO_IATA', 'var CALLSIGN_TO_IATA');
  const fam = core.match(/^var _CS_REGIONAL_FAM = \{[^\n]*\};$/m)[0];
  const from = core.indexOf('var _IATA_TO_CALLSIGN = (function');
  const fns = core.slice(from, core.indexOf('\n// Is a callsign heard by a feed this flight', from));
  assert.match(fns, /function _icaoCallsign\(s\)[\s\S]*var _OP_SHORT_CS = \{[^}]*\};\nfunction _operatorCallsigns\(opCode, flightNo\)/);
  const J = {};
  vm.runInNewContext(table + '\n' + fam + '\n' + fns, J);
  const plain = (o) => JSON.parse(JSON.stringify(o));
  const OPS = [['QK', 'AC8806'], ['QK', 'AC7894'], ['QK', 'AC1986'], ['QK', 'AC806'], ['QK', 'AC8006'], ['RV', 'AC1986'], ['AC', 'AC1986'],
    ['JZA', 'AC8542'], ['PB', 'AC923'], ['WR', 'WS3101'], ['P3', 'PD2293'], ['', 'AC1'], ['QK', 'ACX1'], ['QK', 'AC12345'], ['QK', 'ac 8806']];
  const ICAO = ['WS812', 'ac 648', 'B61234', 'PD2293', 'XX123', 'AC1986A', 'PB923', '9E3301', ''];
  const ROWS = [['AC1986', 'AC'], ['AC8806', 'AC'], ['AC7894', 'AC'], ['PB923', 'PB'], ['PD2293', 'PD'], ['WS812', 'WS'], ['TS5013', 'TS'],
    ['UA1234', 'UA'], ['AA4567', 'AA'], ['DL5001', 'DL']];
  // traffic.js rowCallsigns, for a row with no operator resolved for it and no callsign heard by a feed (as every Moncton row)
  const jsRow = ([flight, airline]) => {
    const out = [];
    const add = (c) => { c = String(c || '').toUpperCase().replace(/\s+/g, ''); if (c && !out.includes(c)) out.push(c); };
    for (const k in J._CS_REGIONAL_FAM) if (J._CS_REGIONAL_FAM[k] === airline) J._operatorCallsigns(k, flight).forEach(add);
    add(J._icaoCallsign(flight));
    return out;
  };
  const got = python([
    'cases = json.loads(sys.argv[2])',
    'print(json.dumps({"table": m.CALLSIGN_TO_IATA, "back": m.IATA_TO_CALLSIGN, "fam": m.CS_REGIONAL_FAM, "short": sorted(m.OP_SHORT_CS),',
    '    "ops": [m.operator_callsigns(o, f) for o, f in cases["ops"]], "icao": [m.icao_callsign(f) for f in cases["icao"]],',
    '    "rows": [m.row_callsigns({"flight": f, "airline": a}) for f, a in cases["rows"]], "windows": m.BOARD_WINDOWS}))',
  ].join('\n'), [JSON.stringify({ ops: OPS, icao: ICAO, rows: ROWS })]);
  assert.deepEqual(got.table, plain(J.CALLSIGN_TO_IATA), 'CALLSIGN_TO_IATA, as on the boards');
  assert.deepEqual(got.back, plain(J._IATA_TO_CALLSIGN), 'the first callsign of each code wins, as there');
  assert.deepEqual(Object.entries(got.fam), Object.entries(plain(J._CS_REGIONAL_FAM)), 'the regional operators, in the same order');
  assert.deepEqual(got.short, Object.keys(J._OP_SHORT_CS));
  assert.deepEqual(got.ops, OPS.map(([o, f]) => plain(J._operatorCallsigns(o, f))));
  assert.deepEqual(got.icao, ICAO.map((f) => J._icaoCallsign(f)));
  assert.deepEqual(got.rows, ROWS.map(jsRow));
  assert.deepEqual(got.rows[0], ['JZA1986', 'JZA986', 'ROU1986', 'PVL1986', 'ACA1986'], 'AC1986: Jazz whole and short, Rouge, PAL, Air Canada');
  assert.deepEqual(got.rows[1].slice(0, 2), ['JZA806', 'JZA8806'], 'an 8000 number: the Jazz short form first');
  // the windows of traffic.js matchRow: an arrival 30 min before to 75 after, a departure 60 before to 20 after
  assert.match(rd('fids-current/js/traffic.js'), /var lo = kind === 'arr' \? 30 : 60, hi = kind === 'arr' \? 75 : 20;/);
  assert.deepEqual(got.windows, { arr: [1800, 4500], dep: [3600, 1200] });
});

test('routes from the Moncton board: the row a callsign flies near its time, the revised time first, never a remembered row; more than one is "ambiguous", not "none"', NEED_PY, () => {
  const CASES = [
    ['POE2293', [7, 13, 24], ['arr', 'PD2293', 'YTZ', 'Toronto City'], 'an arrival: its origin'],
    ['POE2293', [7, 12, 5], null, '76 min ahead'],
    ['POE2293', [7, 12, 7], ['arr', 'PD2293', 'YTZ', 'Toronto City'], '74 min ahead'],
    ['POE2293', [7, 13, 50], ['arr', 'PD2293', 'YTZ', 'Toronto City'], '29 min ago'],
    ['POE2293', [7, 13, 52], null, '31 min ago'],
    ['POE2370', [7, 13, 24], null, 'a departure 36 min ahead'],
    ['POE2370', [7, 13, 41], ['dep', 'PD2370', 'YOW', 'Ottawa'], 'a departure 19 min ahead: its destination'],
    ['POE2370', [7, 14, 59], ['dep', 'PD2370', 'YOW', 'Ottawa'], '59 min ago'],
    ['POE2370', [7, 15, 1], null, '61 min ago'],
    ['ROU1986', [7, 23, 40], ['arr', 'AC1986', 'YYZ', 'Toronto'], 'Rouge flies AC1986'],
    ['JZA1986', [7, 23, 40], ['arr', 'AC1986', 'YYZ', 'Toronto'], 'Jazz, whole'],
    ['JZA986', [7, 23, 40], ['arr', 'AC1986', 'YYZ', 'Toronto'], 'Jazz, the short form'],
    ['ACA1986', [7, 23, 40], ['arr', 'AC1986', 'YYZ', 'Toronto'], 'Air Canada itself'],
    ['JZA894', [7, 17, 30], ['arr', 'AC7894', 'YYZ', 'Toronto'], 'AC7894 as Jazz says it'],
    ['JZA7894', [7, 17, 30], ['arr', 'AC7894', 'YYZ', 'Toronto'], 'and whole'],
    ['PVL923', [7, 11, 5], ['arr', 'PB923', 'YDF', 'Deer Lake'], 'landed 15 min ago, leaves in 25'],
    ['PVL923', [7, 11, 15], 'ambiguous', 'its arrival and its departure both fit: two rows, ambiguous with no plane to pick by'],
    ['PVL923', [7, 11, 21], ['dep', 'PB923', 'YYY', 'Mont Joli'], 'landed at 10:50 (scheduled 11:00): 31 min ago, so only the departure'],
    ['pvl 923', [7, 11, 5], ['arr', 'PB923', 'YDF', 'Deer Lake'], 'spaces and lower case'],
    ['JZA7992', [7, 10, 15], null, 'the Dec 7 row is one the Worker only remembered'],
    ['WJA812', [7, 13, 24], null, 'tomorrow'],
    ['ACA648', [8, 17, 30], ['arr', 'AC648', 'YYZ', 'Toronto'], 'the next day'],
    ['', [7, 11, 5], null, 'no callsign'],
  ];
  const got = python([
    'import calendar',
    'with open(sys.argv[2]) as f: arr = m.board_rows(f.read())',
    'with open(sys.argv[3]) as f: dep = m.board_rows(f.read())',
    'rows = {"arr": arr, "dep": dep}',
    'def at(d, h, mi):',
    '    return m.moncton_epoch(calendar.timegm((2026, 12, d, h, mi, 0)))',
    'def hit(cs, now):',
    '    h = m.board_match(cs, rows, now)',
    '    return h if h is None or h is m.AMBIGUOUS else [h[0], h[1]["flight"], h[1]["other"], h[1]["city"]]',
    'out = {"n": [len(arr), len(dep)], "hits": [hit(c[0], at(*c[1])) for c in json.loads(sys.argv[4])]}',
    'pd = [r for r in arr if r["flight"] == "PD2293"][0]',
    'out["pd"] = [pd["airline"], pd["other"], pd["cs"], pd["t"] == at(7, 13, 21)]',
    'w = [calendar.timegm(t) for t in [(2026, 12, 7, 13, 24, 0), (2026, 7, 7, 13, 24, 0), (2026, 3, 8, 1, 59, 0), (2026, 3, 8, 3, 0, 0),',
    '                                  (2026, 11, 1, 0, 30, 0), (2026, 11, 1, 2, 30, 0)]]',
    'out["offset"] = [(m.moncton_epoch(x) - x) / 3600 for x in w]',
    'out["summer"] = [m.atlantic_summer(x) for x in w]',
    'out["bad"] = [m.board_rows(t) for t in ("", "nope", "{}", "[1, 2]", json.dumps({"flights": "x"}))]',
    'print(json.dumps(out))',
  ].join('\n'), [YQM_ARR, YQM_DEP, JSON.stringify(CASES)]);
  assert.deepEqual(got.n, [18, 18], 'the listed rows; the remembered ones are left out, as the boards leave them out of the board');
  CASES.forEach((c, i) => assert.deepEqual(got.hits[i], c[2], c[0] + ' at ' + c[1].join(':') + ': ' + c[3]));
  assert.deepEqual(got.pd, ['PD', 'YTZ', ['POE2293'], true], 'the time is Moncton wall clock time, made real');
  assert.deepEqual(got.offset, [4, 3, 4, 3, 3, 4], 'Atlantic time, summer time from the second Sunday of March to the first of November');
  assert.deepEqual(got.summer, [false, true, false, true, true, false], 'the same rule with no time zone data on the machine');
  assert.deepEqual(got.bad, [null, null, null, [], null]);
});

test('routes from the Moncton board: read from RX_BOARD_URL (the address the boards read flights from), both lists, every 5 min at most, only while an airline flight is heard', NEED_PY, () => {
  const got = routesPy([
    'import contextlib, io, urllib.error',
    'with open(sys.argv[3], "rb") as f: ARR = f.read()',
    'with open(sys.argv[4], "rb") as f: DEP = f.read()',
    'answers = {"/yqm/flights/arrivals": (200, ARR), "/yqm/flights/departures": (200, DEP)}',
    'calls = []',
    'def board_get(base, path):',
    '    calls.append([round(clock[0] - T), base, path])',
    '    a = answers[path]',
    '    if isinstance(a, Exception):',
    '        raise a',
    '    return a',
    'm.board_get = board_get',
    'T = m.moncton_epoch(calendar.timegm((2026, 12, 7, 13, 15, 0)))',
    'clock = [T]',
    'out = io.StringIO()',
    'rt = m.Routes(None, "https://board.example", m.Log())',
    'res = {}',
    'def go(s, cs="POE2293", away=False):',
    '    clock[0] = T + s',
    '    if not cs:',
    '        p = None',
    '    elif away:   # climbing out to the west',
    '        p = plane(cs, "YQM", 15, 262, 4000, 2000, trk=262)',
    '    else:        # coming down to Moncton from the west',
    '        p = plane(cs, "YQM", 30, 250, 5000, -800, "YQM")',
    '    snap = {"aircraft": [p] if p else []}',
    '    rt.attach(snap, clock[0])',
    '    rt.step(clock[0])',
    '    rt.attach(snap, clock[0])',
    '    return [p.get("rt"), snap.get("airports")] if p else None',
    'with contextlib.redirect_stdout(out):',
    '    res["first"] = go(0)',
    '    res["later"] = go(100)',
    '    go(300, None)',
    '    go(710, None)',
    '    res["quiet"] = list(calls)',
    '    answers["/yqm/flights/arrivals"] = (404, b"")',
    '    res["refused"] = go(1300)',
    '    go(1600)',
    '    answers["/yqm/flights/arrivals"] = urllib.error.URLError("down")',
    '    go(1900)',
    '    answers["/yqm/flights/arrivals"] = (200, b"<html>")',
    '    go(2200)',
    '    answers["/yqm/flights/arrivals"] = (200, ARR)',
    '    res["back"] = go(2500, "POE2370", away=True)',
    'res["calls"] = calls',
    'res["log"] = out.getvalue().splitlines()',
    'print(json.dumps(res))',
  ].join('\n'), [YQM_ARR, YQM_DEP]);
  const both = (s) => [[s, 'https://board.example', '/yqm/flights/arrivals'], [s, 'https://board.example', '/yqm/flights/departures']];
  assert.deepEqual(got.quiet, [...both(0), ...both(300)],
    'both lists, from the board address; not again within 5 min; not once no airline flight was heard for 10 min');
  assert.deepEqual(got.first, [['YTZ', 'YQM', 'b'], { YTZ: ['Toronto City'], YQM: ['Moncton', 46.11, -64.68] }],
    'PD2293, landing at 13:21 and coming down to Moncton: Toronto City to Moncton (no place for it until the airports file is read)');
  assert.deepEqual(got.later, [['YTZ', 'YQM', 'b'], { YTZ: ['Toronto', 43.63, -79.4], YQM: ['Moncton', 46.11, -64.68] }],
    'the rows read at the start, 100 s on; placed once the airports file is read (the city as the standing data names it)');
  assert.deepEqual(got.refused, [null, null],
    'a board not read: rows read 1,000 s before are not used, and the usual route (Toronto City to Moncton) never names Moncton: no route');
  assert.deepEqual(got.calls.map((c) => c[0]), [0, 0, 300, 300, 1300, 1600, 1900, 2200, 2500, 2500],
    'a list that fails stops the round (the departures are not asked)');
  assert.ok(got.calls.every((c) => c[1] === 'https://board.example'));
  assert.deepEqual(got.back, [['YQM', 'YOW', 'b'], { YQM: ['Moncton', 46.11, -64.68], YOW: ['Ottawa', 45.32, -75.67] }],
    'read again: PD2370, climbing out to the west, to Ottawa');
  assert.deepEqual(got.log.filter((l) => l.startsWith('Moncton board')), [
    'Moncton board: read; flights to and from Moncton take their route from it.',
    'Moncton board: not read (HTTP 404 at /yqm/flights/arrivals); flights to and from Moncton get no route until it is, tried again in 5 min.',
    'Moncton board: not read (down); flights to and from Moncton get no route until it is, tried again in 5 min.',
    'Moncton board: not read (not a list of flights); flights to and from Moncton get no route until it is, tried again in 5 min.',
    'Moncton board: read; flights to and from Moncton take their route from it.',
  ], 'a line when it changes, not one a read');
});

test('routes: the Moncton board comes from RX_BOARD_URL, never from the address the list goes to (it has no /yqm/flights/ route); unset or not an https address, it is off and said once', NEED_PY, () => {
  const dir = tmpdir();
  try {
    fs.writeFileSync(path.join(dir, 'rx-push.key'), 'stand-in-key\n');
    const main = (board) => python([
      'import contextlib, io',
      'got = []',
      'm.run = lambda base, key, board=None: got.append([base, board])',
      'out = io.StringIO()',
      'with contextlib.redirect_stdout(out):',
      '    rc = m.main(["fids-rx-push"])',
      'print(json.dumps({"rc": rc, "got": got, "log": [l for l in out.getvalue().splitlines() if l.startswith("Moncton board")]}))',
    ].join('\n'), [], Object.assign({ CREDENTIALS_DIRECTORY: dir, RX_PUSH_URL: 'https://push.example' },
      board === undefined ? {} : { RX_BOARD_URL: board }));
    const OFF = 'Moncton board: off (no RX_BOARD_URL); flights to and from Moncton get no route.';
    const BAD = 'Moncton board: off (RX_BOARD_URL is not an https:// address with no path: install.sh --board-url); flights to and from Moncton get no route.';
    for (const [board, want, log] of [
      [undefined, null, OFF], ['', null, OFF], ['  ', null, OFF],
      ['https://board.example', 'https://board.example', 'Moncton board: read from https://board.example, every 5 min at most while an airline flight is heard.'],
      ['https://board.example/', 'https://board.example', null],
      ['http://board.example', null, BAD], ['https://board.example/yqm', null, BAD], ['https://user:pw@board.example', null, BAD],
      ['https://board.example?x=1', null, BAD], ['board.example', null, BAD],
    ]) {
      const r = main(board);
      assert.equal(r.rc, 0, String(board));
      assert.deepEqual(r.got, [['https://push.example', want]], String(board) + ': the list still goes to RX_PUSH_URL');
      assert.equal(r.log.length, 1, String(board) + ': said once: ' + r.log.join(' | '));
      if (log) assert.equal(r.log[0], log, String(board));
    }
    // run() hands the board address, and only it, to the routes; with none, the board is never asked
    const got = routesPy([
      'import contextlib, io',
      'made = []',
      'Base = m.Routes',
      'class Seen(Base):',
      '    def __init__(self, folder, board=None, log=None):',
      '        made.append(board)',
      '        Base.__init__(self, None, board, log)',
      '    def run(self):',
      '        pass',
      'm.Routes = Seen',
      'm.Lookups.run = lambda self: None',
      'm.AIRCRAFT, m.PAGE = "/nonexistent/aircraft.json", "/nonexistent/planes.html"',
      'm.send = lambda method, url, key, body=None, ctype=None: (200, b\'{"pace": 30}\')',
      'def stop(s):',
      '    raise KeyboardInterrupt',
      'm.time.sleep = stop',
      'for args in (("https://push.example", "k"), ("https://push.example", "k", "https://board.example")):',
      '    with contextlib.redirect_stdout(io.StringIO()):',
      '        try:',
      '            m.run(*args)',
      '        except KeyboardInterrupt:',
      '            pass',
      'm.Routes = Base',
      'asked = []',
      'm.board_get = lambda base, path: asked.append([base, path]) or (404, b"")',
      'res = {"made": list(made)}',
      'for board in (None, "https://board.example"):',
      '    rt = m.Routes(None, board, m.Log())',
      '    with contextlib.redirect_stdout(io.StringIO()):',
      '        for s in range(0, 900, 10):',
      '            rt.attach({"aircraft": [plane("POE2293", "YQM", 30, 250, 5000, -800, "YQM")]}, 5000.0 + s)',
      '            rt.step(5000.0 + s)',
      '    res[str(board)] = list(asked)',
      '    asked.clear()',
      'print(json.dumps(res))',
    ].join('\n'));
    assert.deepEqual(got.made, [null, 'https://board.example'], 'the routes get RX_BOARD_URL, never RX_PUSH_URL');
    assert.deepEqual(got.None, [], 'no board address: the board is never asked');
    assert.deepEqual(got['https://board.example'], [['https://board.example', '/yqm/flights/arrivals'], ['https://board.example', '/yqm/flights/arrivals'],
      ['https://board.example', '/yqm/flights/arrivals']], 'with one, every 5 min while an airline flight is heard (a 404 stops each round)');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('routes from the Moncton board: never a cancelled or diverted row, only when the plane agrees with the row, and a row two planes fly goes to neither', NEED_PY, () => {
  const got = routesPy([
    'with open(sys.argv[3]) as f: ARR = json.load(f)',
    'with open(sys.argv[4]) as f: DEP = json.load(f)',
    'def with_status(lst, stamp, status):   # a copy of a list with the listed row of that time given a status',
    '    out = json.loads(json.dumps(lst))',
    '    for r in out:',
    '        if r.get("localTimestamp") == stamp and not r.get("remembered"):',
    '            r["status"] = status',
    '    return m.board_rows(json.dumps(out))',
    'res = {}',
    'res["kept"] = {s: [r["flight"] for r in with_status(ARR, 1796649660, s)].count("PD2293") for s in',
    '               ["OnTime", "Arrived at 1:19 PM", "Cancelled", "CANCELED", "Diverted to YHZ", "diverted"]}',
    'res["kept_dep"] = {s: [r["flight"] for r in with_status(DEP, 1796652000, s)].count("PD2370") for s in ["OnTime", "Cancelled"]}',
    'arr, dep = m.board_rows(json.dumps(ARR)), m.board_rows(json.dumps(DEP))',
    'def at(h, mi):',
    '    return m.moncton_epoch(calendar.timegm((2026, 12, 7, h, mi, 0)))',
    'def board_rt(ps, now, a=arr, d=dep):',
    '    rt = m.Routes(None)',
    '    rt.board, rt.board_at = {"arr": a, "dep": d}, now',
    '    rt.usual_route = lambda p, cs, need: SENTINEL',
    '    rt.attach({"aircraft": ps}, now)',
    '    return [p.get("rt") for p in ps]',
    'def one(p, now):',
    '    return board_rt([p], now)[0]',
    'def ground(cs, km, crs):',
    '    return plane(cs, "YQM", km, crs, "ground", 0, trk=240)',
    'T, D = at(13, 15), at(13, 50)',
    'notrack = plane("POE2293", "YQM", 30, 250, 5000, -800, "YQM")',
    'del notrack["track"]',
    'res["arr"] = {',
    '    "toward": one(plane("POE2293", "YQM", 30, 250, 5000, -800, "YQM"), T),',
    '    "away": one(plane("POE2293", "YQM", 30, 250, 5000, 1500, trk=250), T),',
    '    "astray": one(plane("POE2293", "YQM", 30, 250, 5000, 0, trk=200), T),',
    '    "ground_at": one(ground("POE2293", 1.5, 60), T),',
    '    "ground_far": one(ground("POE2293", 20, 250), T),',
    '    "notrack": one(notrack, T),',
    '    "noposition": one({"hex": "c0beef", "flight": "POE2293", "alt_baro": 5000, "info": dict(AIRLINE)}, T),',
    '    "noheight": one(plane("POE2293", "YQM", 30, 250, None, -800, "YQM"), T),',
    '}',
    '# near the field (40 km, under 10,000 ft) the climb or descent decides, not the track: the Dec 7',
    '# PD2293 approach flew east 20 km north of the field (track 076) before turning onto the 24 final',
    'far_notrack = plane("POE2293", "YQM", 60, 250, 8000, -800, "YQM")',
    'del far_notrack["track"]',
    'res["near"] = {',
    '    "base_leg": one(plane("POE2293", "YQM", 20, 0, 6000, -1000, trk=76), T),',
    '    "downwind_level": one(plane("POE2293", "YQM", 12, 330, 3000, 0, trk=60), T),',
    '    "climbing_away": one(plane("POE2293", "YQM", 12, 240, 3000, 1500, trk=240), T),',
    '    "far_astray": one(plane("POE2293", "YQM", 60, 250, 8000, 0, trk=200), T),',
    '    "far_notrack": one(far_notrack, T),',
    '    "high_astray": one(plane("POE2293", "YQM", 30, 250, 12000, -800, trk=200), T),',
    '    "dep_turning_back": one(plane("POE2370", "YQM", 10, 262, 5000, 1800, trk=80), D),',
    '    "dep_coming_down": one(plane("POE2370", "YQM", 10, 262, 3000, -900, trk=262), D),',
    '}',
    'res["dep"] = {',
    '    "ground_at": one(ground("POE2370", 0.5, 90), D),',
    '    "away": one(plane("POE2370", "YQM", 15, 262, 4000, 2000, trk=262), D),',
    '    "toward": one(plane("POE2370", "YQM", 15, 262, 4000, -800, "YQM"), D),',
    '    "ground_far": one(ground("POE2370", 12, 262), D),',
    '}',
    'res["two"] = board_rt([plane("POE2293", "YQM", 30, 250, 5000, -800, "YQM"), plane("POE2293", "YQM", 45, 240, 7000, -900, "YQM")], T)',
    'res["two_names"] = board_rt([plane("JZA986", "YQM", 30, 250, 5000, -800, "YQM"), plane("ROU1986", "YQM", 45, 240, 7000, -900, "YQM")], at(23, 40))',
    'res["two_rows"] = board_rt([plane("POE2293", "YQM", 30, 250, 5000, -800, "YQM"), plane("POE2370", "YQM", 15, 262, 4000, 2000, trk=262)], D)',
    'res["cancelled"] = board_rt([plane("POE2293", "YQM", 30, 250, 5000, -800, "YQM")], T, a=with_status(ARR, 1796649660, "Cancelled"))[0]',
    'print(json.dumps(res))',
  ].join('\n'), [YQM_ARR, YQM_DEP]);
  assert.deepEqual(got.kept, { OnTime: 2, 'Arrived at 1:19 PM': 2, Cancelled: 1, CANCELED: 1, 'Diverted to YHZ': 1, diverted: 1 },
    'the Dec 7 PD2293 row is left out once cancelled or diverted (the Dec 8 one stays)');
  assert.deepEqual(got.kept_dep, { OnTime: 2, Cancelled: 1 });
  const IN = ['YTZ', 'YQM', 'b'];
  const OUT = ['YQM', 'YOW', 'b'];
  assert.deepEqual(got.arr, { toward: IN, away: null, astray: IN, ground_at: IN, ground_far: null, notrack: IN, noposition: null, noheight: null },
    'an arrival: in the air coming to Moncton (30 km out, not climbing: its track does not matter there), or on the ground at it; nothing else, and never the usual route instead');
  assert.deepEqual(got.near, { base_leg: IN, downwind_level: IN, climbing_away: null, far_astray: null, far_notrack: null, high_astray: null,
    dep_turning_back: OUT, dep_coming_down: null },
    'within 40 km and under 10,000 ft the climb or descent decides (a base leg or downwind flies away from the field and keeps its route); farther or higher, the track');
  assert.deepEqual(got.dep, { ground_at: OUT, away: OUT, toward: null, ground_far: null },
    'a departure: on the ground at Moncton, or in the air heading away from it');
  assert.deepEqual(got.two, [null, null], 'two planes fly POE2293: neither gets PD2293, nor the usual route');
  assert.deepEqual(got.two_names, [null, null], 'JZA986 and ROU1986 both name AC1986: neither');
  assert.deepEqual(got.two_rows, [IN, OUT], 'two planes, two rows: each its own');
  assert.equal(got.cancelled[0], 'XXX', 'PD2293 cancelled: no board row names POE2293 any more, so only the usual route is asked');
});

test('routes from the Moncton board: a through flight is picked by where the plane is heading; more rows, or a row turned down, give no route, never the usual route instead', NEED_PY, () => {
  const got = routesPy([
    'with open(sys.argv[3]) as f: arr = m.board_rows(f.read())',
    'with open(sys.argv[4]) as f: dep = m.board_rows(f.read())',
    'def at(h, mi):',
    '    return m.moncton_epoch(calendar.timegm((2026, 12, 7, h, mi, 0)))',
    'P = at(11, 15)',
    'rows = {"arr": arr, "dep": dep}',
    'res = {"match": [m.board_match("PVL923", rows, P), m.board_match("XYZ1", rows, P)], "distinct": m.AMBIGUOUS is not None}',
    'def one(p, now, a=arr, usual=SENTINEL):',
    '    rt = m.Routes(None)',
    '    rt.board, rt.board_at = {"arr": a, "dep": dep}, now',
    '    if usual:',
    '        rt.usual_route = lambda p, cs, need: usual',
    '    snap = {"aircraft": [p]}',
    '    rt.attach(snap, now)',
    '    return p.get("rt")',
    'def ground(cs, km, crs):',
    '    return plane(cs, "YQM", km, crs, "ground", 0, trk=240)',
    'notrack = plane("PVL923", "YQM", 40, 60, 6000, -900, "YQM")',
    'del notrack["track"]',
    'res["pvl"] = {',
    '    "inbound": one(plane("PVL923", "YQM", 40, 60, 6000, -900, "YQM"), P),',
    '    "at_gate": one(ground("PVL923", 0.3, 0), P),',
    '    "outbound": one(plane("PVL923", "YQM", 20, 290, 5000, 1800, trk=290), P),',
    '    "notrack": one(notrack, P),',
    '    "ground_far": one(ground("PVL923", 30, 60), P),',
    '    "pick_in": m.board_match("PVL923", rows, P, plane("PVL923", "YQM", 40, 60, 6000, -900, "YQM"))[1]["other"],',
    '    "pick_out": m.board_match("PVL923", rows, P, ground("PVL923", 0.3, 0))[1]["other"],',
    '    "past_field": one(plane("PVL923", "YQM", 12, 222, 3000, -800, trk=222), P),',
    '    "past_field_climbing": one(plane("PVL923", "YQM", 12, 222, 3000, 1500, trk=222), P),',
    '}',
    '# the planes heard without a position (the private view): a board route only, from a single row no',
    '# other plane flies; a through flight cannot be settled with no position',
    'def blind(cs):',
    '    return {"hex": "c0beef", "flight": cs, "alt_baro": 5000, "info": dict(AIRLINE)}',
    'def unplaced(ps, blinds, now):',
    '    rt = m.Routes(None)',
    '    rt.board, rt.board_at = rows, now',
    '    rt.usual_route = lambda p, cs, need: SENTINEL',
    '    snap = {"aircraft": ps, "unplaced": blinds}',
    '    rt.attach(snap, now)',
    '    return [[b.get("rt"), b.get("rtc")] for b in blinds] + [sorted(snap.get("airports") or {})]',
    'res["blind"] = {',
    '    "one_row": unplaced([], [blind("POE2293")], at(13, 15)),',
    '    "through": unplaced([], [blind("PVL923")], P),',
    '    "placed_too": unplaced([plane("POE2293", "YQM", 30, 250, 5000, -800, "YQM")], [blind("POE2293")], at(13, 15)),',
    '    "no_row": unplaced([], [blind("POE2293")], at(9, 0)),',
    '}',
    'twice = list(arr) + [dict([r for r in arr if r["flight"] == "PD2293"][0], t=[r for r in arr if r["flight"] == "PD2293"][0]["t"] + 600)]',
    'res["two_arrivals"] = [m.board_match("POE2293", {"arr": twice, "dep": dep}, at(13, 15), plane("POE2293", "YQM", 30, 250, 5000, -800, "YQM")),',
    '                       one(plane("POE2293", "YQM", 30, 250, 5000, -800, "YQM"), at(13, 15), a=twice)]',
    'res["turned_down"] = one(plane("POE2293", "YQM", 30, 250, 5000, 1500, trk=250), at(13, 15))',
    'res["no_row"] = one(plane("POE2293", "YQM", 30, 250, 5000, -800, "YQM"), at(9, 0))',
    '# the case seen: PVL923 in the air with no track, its usual route (St. John\'s, Moncton, Ottawa) read',
    'rt = m.Routes(None)',
    't = ready(rt, ["PVL923"])',
    'rt.board, rt.board_at = rows, P',
    'res["seen"] = route(rt, notrack, P)',
    'print(json.dumps(res))',
  ].join('\n'), [YQM_ARR, YQM_DEP]);
  assert.deepEqual(got.match, ['ambiguous', null], 'two rows is "ambiguous", no row is None');
  assert.equal(got.distinct, true);
  assert.deepEqual(got.pvl, { inbound: ['YDF', 'YQM', 'b'], at_gate: ['YQM', 'YYY', 'b'], outbound: ['YQM', 'YYY', 'b'], notrack: null, ground_far: null,
    pick_in: 'YDF', pick_out: 'YYY', past_field: ['YDF', 'YQM', 'b'], past_field_climbing: ['YQM', 'YYY', 'b'] },
    'PB923 Deer Lake, Moncton, Mont Joli at 11:15: in the air coming in (near the field: not climbing, whatever its track), the arrival; at the gate or climbing out, the departure; else none (40 km out with no track is past the near zone), not the usual route');
  assert.equal(got.blind.one_row[0][0].join(), 'YTZ,YQM,b', 'a plane with no position: the single board row that names it');
  assert.equal(got.blind.one_row[0][1].length, 2);
  assert.equal(got.blind.one_row[0][1][1], 'Moncton');
  assert.deepEqual(got.blind.one_row[1], [], 'its airports never go into the public airports map');
  assert.deepEqual(got.blind.through[0], [null, null], 'a through flight with no position: no route (nothing settles it)');
  assert.deepEqual(got.blind.placed_too.slice(0, 1), [[null, null]], 'a row a placed plane flies too: neither');
  assert.deepEqual(got.blind.no_row[0], [null, null], 'no row: none, never a usual route');
  assert.deepEqual(got.two_arrivals, ['ambiguous', null], 'two arrivals of one callsign: ambiguous, and no route');
  assert.equal(got.turned_down, null, 'a row the plane does not agree with: none, not the usual route');
  assert.deepEqual(got.no_row, ['XXX', 'ZZZ', 'u'], 'no row names it: then, and only then, the usual route');
  assert.deepEqual(got.seen, [null, null], 'not "St. John\'s to Moncton, usual route"');
});

test('routes: a usual route only when the plane fits it, and never one to or from Moncton: a stale "Toronto to Moncton" on a plane bound for Fredericton or Saint John gets none', NEED_PY, () => {
  const got = routesPy([
    'rt = m.Routes(None)',
    't = ready(rt, ["ACA648", "ACA850", "ACA649", "PVL923", "JZA542"])',
    '# [the route sent, the airports sent, does the plane fit the leg by the leg rules alone]',
    'def case(cs, at, km, crs, alt, vs, to=None, trk=None, leg=("YYZ", "YQM")):',
    '    p = plane(cs, at, km, crs, alt, vs, to, trk)',
    '    return route(rt, p, t) + [geom(p, *leg)]',
    'def toward(cs, to, frm, km, alt, vs):',
    '    p = inbound(cs, to, frm, km, alt, vs)',
    '    return route(rt, p, t) + [geom(p, "YYZ", "YQM")]',
    'd = m.gc_km(*AP["YYC"], *AP["LHR"])',
    'la, lo = dest(*AP["YYC"], d * 0.4, m.course(*AP["YYC"], *AP["LHR"]))',
    'mid = m.gc_km(*AP["YTZ"], *AP["BOS"]) / 2',
    'lb, ob = dest(*AP["YTZ"], mid, m.course(*AP["YTZ"], *AP["BOS"]))',
    'out = {',
    '    "final": case("ACA648", "YQM", 60, 255, 9000, -1200, "YQM"),',
    '    "far": case("ACA648", "YQM", 400, 262, 35000, 0, "YQM"),',
    '    "yfc_cruise": toward("ACA648", "YFC", "YYZ", 250, 36000, 0),',
    '    "yfc_cruise_far": toward("ACA648", "YFC", "YYZ", 350, 36000, 0),',
    '    "ysj_cruise": toward("ACA648", "YSJ", "YYZ", 300, 34000, 0),',
    '    "ysj_descent": toward("ACA648", "YSJ", "YYZ", 200, 24000, -1800),',
    '    "km60": toward("ACA648", "YQM", "YYZ", 60, 12000, -1500),',
    '    "km80": toward("ACA648", "YQM", "YYZ", 80, 13000, -1500),',
    '    "km100": toward("ACA648", "YQM", "YYZ", 100, 14000, -1500),',
    '    "halifax": case("ACA648", "YHZ", 50, 315, 8000, -1200, "YHZ"),',
    '    "fredericton": case("ACA648", "YFC", 20, 262, 5000, -1000, "YFC"),',
    '    "climbing": case("ACA648", "YQM", 60, 255, 9000, 2500, "YQM"),',
    '    "high": case("ACA648", "YQM", 40, 255, 21000, -1500, "YQM"),',
    '    "astray": case("ACA648", "YQM", 60, 255, 9000, -1200, trk=170),',
    '    "past": case("ACA648", "YQM", 40, 75, 6000, -800, trk=75),',
    '    "ground": case("ACA648", "YQM", 1, 240, "ground", 0, trk=240),',
    '    "norate": case("ACA648", "YQM", 60, 255, 9000, None, "YQM"),',
    '    "climbout": case("ACA649", "YQM", 30, 262, 7000, 2000, "YYZ", leg=("YQM", "YYZ")),',
    '    "pvl_in": case("PVL923", "YQM", 40, 70, 7000, -900, "YQM", leg=("YYT", "YQM")),',
    '    "pvl_out": case("PVL923", "YQM", 40, 265, 7000, 1500, "YOW", leg=("YQM", "YOW")),',
    '    "pvl_over": case("PVL923", "YQM", 1, 265, 2500, 0, trk=265),',
    '    "atlantic": route(rt, at_point("ACA850", la, lo, 37000, 0, m.course(la, lo, *AP["LHR"])), t),',
    '    "nb": route(rt, at_point("ACA850", 46.5, -66.0, 37000, 0, 60), t),',
    '    "border": route(rt, at_point("JZA542", lb, ob, 25000, 0, m.course(lb, ob, *AP["BOS"])), t),',
    '}',
    'places = [m.Routes.place(rt, c) for c in ("CYYZ", "CYQM", "CYOW")]',
    'p = inbound("ACA648", "YQM", "YYZ", 80, 13000, -1500)',
    'out["route_fit"] = [m.route_fit(p, places[:2]), m.leg_fits(p["lat"], p["lon"], p["track"], 13000, -1500, *places[:2])]',
    'print(json.dumps(out))',
  ].join('\n'));
  // The Moncton rule: whatever the leg rules say, a usual route never names Moncton.
  for (const k of ['final', 'far', 'yfc_cruise', 'yfc_cruise_far', 'ysj_cruise', 'ysj_descent', 'km60', 'km80', 'km100']) {
    assert.deepEqual(got[k], [null, null, true], k + ': ACA648 fits the stale CYYZ-CYQM leg by the leg rules alone, and gets no route');
  }
  assert.deepEqual(got.route_fit, [null, true], 'route_fit itself turns a Moncton leg down');
  for (const k of ['climbout', 'pvl_in', 'pvl_out']) {
    assert.deepEqual(got[k], [null, null, true], k + ': climbing out of Moncton, or coming down to it: fits its leg, and gets no route');
  }
  // The leg rules, which stand for every other airport.
  for (const [k, why] of [['halifax', 'the same number coming down to Halifax'],
    ['fredericton', 'coming down to Fredericton, on the line from Toronto: too low that far from Moncton'],
    ['climbing', 'climbing near its destination'], ['high', 'too high to land at Moncton from there'], ['astray', 'flying away from it'],
    ['past', 'past the end of the leg'], ['ground', 'on the ground'], ['norate', 'near an end with no climb rate']]) {
    assert.deepEqual(got[k], [null, null, false], k + ': ' + why);
  }
  assert.deepEqual(got.pvl_over.slice(0, 2), [null, null], 'low over Moncton: none');
  assert.deepEqual(got.atlantic, ATLANTIC, 'ACA850 cruising on its great circle: Calgary to London');
  assert.deepEqual(got.nb, [null, null], 'ACA850 over New Brunswick is some 1,190 nautical miles off that great circle: not ACA850 on that route');
  assert.deepEqual(got.border, BORDER, 'an ICAO file of another country');
});

test('routes: none without an airline callsign, for a business jet or military operator, an operator with no routes, a private owner or a lookup not answered', NEED_PY, () => {
  const got = routesPy([
    'rt = m.Routes(None)',
    't = ready(rt, ["ACA850", "EJA850", "RCH850", "CFC850", "LXJ850", "XOJ12", "SWA850", "XYZ850"])',
    'd = m.gc_km(*AP["YYC"], *AP["LHR"])',
    'la, lo = dest(*AP["YYC"], d * 0.4, m.course(*AP["YYC"], *AP["LHR"]))',
    'trk = m.course(la, lo, *AP["LHR"])',
    'def fit(cs, **kw):',
    '    return route(rt, at_point(cs, la, lo, 37000, 0, trk, **kw), t)[0]',
    'out = {k: fit(cs) for k, cs in [("airline", "ACA850"), ("zeros", "ACA0850"), ("padded", "ACA850  "), ("none", None), ("mark", "CGABC"),',
    '       ("n", "N850AC"), ("bare", "ACA"), ("long", "ACA12345"), ("iata", "AC850"), ("eja", "EJA850"), ("rch", "RCH850"),',
    '       ("cfc", "CFC850"), ("lxj", "LXJ850"), ("xoj", "XOJ12"), ("nofile", "SWA850"), ("unnamed", "XYZ850")]}',
    'out["private"] = fit("ACA850", info={"reg": "C-GQQZ", "type": "A330-343", "owner": "Private owner"})',
    'out["pending"] = fit("ACA850", info=False)',
    'out["unknown"] = fit("ACA850", info=False, lookup="none")',
    'out["ownreg"] = fit("ACA850", info={"reg": "ACA-850", "type": "A330-343", "owner": ""})',
    'out["paths"] = list(got_paths)',
    'SWA = ["routes/schema-01/S/SWA-all.csv", "routes/schema-01/S/SWA-8.csv"]',
    'for i in range(100):',
    '    rt.attach({"aircraft": [at_point("SWA850", la, lo, 37000, 0, trk)]}, t + 30 * i)',
    '    rt.step(t + 30 * i)',
    'out["again"] = [got_paths.count(x) for x in SWA]',
    'for i in range(3):',
    '    w = t + 7 * 86400 + 10 * i',
    '    rt.attach({"aircraft": [at_point("SWA850", la, lo, 37000, 0, trk)]}, w)',
    '    rt.step(w)',
    'out["week"] = [got_paths.count(x) for x in SWA]',
    'out["deny"] = sorted(m.NO_ROUTE_OPERATORS)',
    'print(json.dumps(out))',
  ].join('\n'));
  const R = ATLANTIC[0];
  assert.deepEqual([got.airline, got.zeros, got.padded], [R, R, R], 'an airline flight, its number with leading zeros, padded');
  for (const k of ['none', 'mark', 'n', 'bare', 'long', 'iata']) assert.equal(got[k], null, k + ': not an airline callsign');
  for (const k of ['eja', 'rch', 'cfc', 'lxj', 'xoj']) assert.equal(got[k], null, k + ': business jets, charter jets and air forces');
  assert.equal(got.nofile, null, 'an airline the standing data has no routes file for (neither -all nor the -8 of its number)');
  assert.equal(got.unnamed, null, 'an operator the boards do not name');
  assert.equal(got.private, null, 'a plane of a private owner');
  assert.equal(got.pending, null, 'a lookup not answered yet: it could be a private owner');
  assert.deepEqual(got.unknown, R, 'nobody knew it: an airline callsign all the same');
  assert.equal(got.ownreg, null, 'a callsign that is its registration');
  assert.deepEqual(got.paths.filter((p) => p.startsWith('routes/')).sort(),
    ['routes/schema-01/A/ACA-all.csv', 'routes/schema-01/S/SWA-8.csv', 'routes/schema-01/S/SWA-all.csv'],
    'the deny-listed operators, and one the boards do not name, are never even asked for');
  assert.ok(got.paths.every((p) => /^(routes\/schema-01\/[A-Z]\/[A-Z]{3}-(all|[0-9])\.csv|airports\/schema-01\/[A-Z0-9]\/[A-Z0-9]{2}\.csv)$/.test(p)), got.paths.join(' '));
  assert.deepEqual(got.again, [1, 1], 'no routes file: each asked once, not again within the week');
  assert.deepEqual(got.week, [2, 2], 'asked again a week on');
  for (const code of ['EJA', 'LXJ', 'XOJ', 'JTL', 'TWY', 'VJT', 'ASP', 'GTH', 'CNK', 'CFC', 'RCH', 'CNV', 'PAT', 'RRR', 'CTM', 'GAF', 'NAF', 'FAF',
    'ASY', 'BOX', 'RFR', 'SAM']) {
    assert.ok(got.deny.includes(code), code);
  }
});

test('routes: only for an airline the boards name, never a business jet, a military operator or a plane a state owns (AirSprint ASP508, RAF RFR2609)', NEED_PY, () => {
  const got = routesPy([
    'ASP = {"reg": "C-GASL", "type": "Bombardier Challenger 605", "owner": "AirSprint Inc."}',
    'RFR = {"reg": "ZZ336", "type": "Airbus Voyager KC2", "owner": "Royal Air Force"}',
    'def asp():',
    '    return cruise("ASP508", "YYJ", "YYC", 0.5, 41000, info=dict(ASP))',
    'def rfr():',
    '    return cruise("RFR2609", "YYC", "BZZ", 0.4, 35000, info=dict(RFR))',
    'res = {}',
    '# what the standing data would give them, the rules set aside: both have a routes file, and both planes fit it',
    'keep_rule = m.airline_callsign',
    'm.airline_callsign = lambda p: m._bare(p.get("flight"))',
    'free = m.Routes(None)',
    'tf = ready(free, ["ASP508", "RFR2609"])',
    'res["lifted"] = [route(free, asp(), tf)[0], route(free, rfr(), tf)[0]]',
    'm.airline_callsign = keep_rule',
    'got_paths.clear()',
    'rt = m.Routes(None)',
    't = 1000.0',
    'for i in range(60):',
    '    rt.attach({"aircraft": [asp(), rfr()]}, t)',
    '    rt.step(t)',
    '    t += 10',
    'res["kept"] = [route(rt, asp(), t)[0], route(rt, rfr(), t)[0]]',
    'res["asked"] = list(got_paths)',
    'def ac(flight, **info):',
    '    return m.airline_callsign({"flight": flight, "info": dict(AIRLINE, **info)})',
    'res["types"] = {k: ac("ACA850", type=k) for k in ["Bombardier Challenger 605", "BD-700-1A10 Global 6000", "Cessna 560XL Citation XLS",',
    '    "Learjet 45", "Gulfstream G550", "Dassault Falcon 2000EX", "Embraer Phenom 300", "Embraer Praetor 600", "Embraer Legacy 500",',
    '    "Hawker 800XP", "HondaJet HA-420", "Pilatus PC-12/47E", "Beech King Air 350", "Airbus A330-343", "A220-300", "DHC-8-402",',
    '    "CL-600-2D24", "Boeing 737 MAX 8"]}',
    'res["owners"] = {k: ac("ACA850", owner=k) for k in ["Royal Air Force", "Royal Canadian Air Force", "United States Navy", "US Army",',
    '    "Government of Canada", "Royal Canadian Mounted Police", "Department of National Defence", "Air Canada", "WestJet", "Porter Airlines", ""]}',
    'deny = m.NO_ROUTE_OPERATORS',
    'm.NO_ROUTE_OPERATORS = frozenset()',
    'res["unnamed"] = [m.airline_callsign({"flight": f, "lookup": "none"}) for f in ["ASP508", "RFR2609", "XYZ648", "ACA850"]]',
    'm.NO_ROUTE_OPERATORS = deny',
    'm.CALLSIGN_TO_IATA["ASP"] = "ZZ"',
    'res["denied"] = [m.airline_callsign({"flight": f, "lookup": "none"}) for f in ["ASP508", "ACA850"]]',
    'print(json.dumps(res))',
  ].join('\n'));
  assert.deepEqual(got.lifted, [['YYJ', 'YYC', 'u'], ['YYC', 'BZZ', 'u']],
    'set aside, the rules would show Victoria to Calgary for the Challenger and Calgary to Brize Norton for the Voyager');
  assert.deepEqual(got.kept, [null, null], 'with them: no route for either');
  assert.deepEqual(got.asked.filter((p) => /ASP|RFR/.test(p)), [], 'and their routes files are never even asked for');
  for (const [type, cs] of Object.entries(got.types)) {
    const jet = !/A330|A220|DHC-8|CL-600-2D24|737/.test(type);
    assert.equal(cs, jet ? '' : 'ACA850', type + (jet ? ': a business jet or executive type' : ': an airliner (a CRJ is a CL-600 too)'));
  }
  for (const [owner, cs] of Object.entries(got.owners)) {
    const state = /Force|Navy|Army|Government|Police|Defence/.test(owner);
    assert.equal(cs, state ? '' : 'ACA850', JSON.stringify(owner));
  }
  assert.deepEqual(got.unnamed, ['', '', '', 'ACA850'], 'with no deny-list at all, an operator the boards do not name still gets none');
  assert.deepEqual(got.denied, ['', 'ACA850'], 'named by the boards, but on the deny-list: none');
});

test('routes: the standing data files, one download every 10 s at most, kept on disk, again after a week, 30 min after a failure', NEED_PY, () => {
  const got = routesPy([
    'import tempfile',
    'folder = os.path.join(tempfile.mkdtemp(), "vrs")',
    'asked = []',
    'fail = {}',
    'def vrs_get2(path):',
    '    asked.append([clock[0], path])',
    '    how = fail.get(path)',
    '    if how == "503":',
    '        return 503, b""',
    '    if how == "raise":',
    '        raise OSError("no network")',
    '    return vrs_get(path)',
    'm.vrs_get = vrs_get2',
    'clock = [5000.0]',
    'AT = {"ACA850": lambda: cruise("ACA850", "YYC", "LHR", 0.4, 37000), "JZA542": lambda: cruise("JZA542", "YTZ", "BOS", 0.5, 25000)}',
    'def at(cs):',
    '    return AT[cs]() if cs in AT else plane(cs, "YQM", 60, 255, 9000, -1200, "YQM")',
    'def run(rt, secs, cs_list):',
    '    end = clock[0] + secs',
    '    while True:',
    '        snap = {"aircraft": [at(cs) for cs in cs_list]}',
    '        rt.attach(snap, clock[0])',
    '        if clock[0] >= end:',
    '            return [p.get("rt") for p in snap["aircraft"]]',
    '        rt.step(clock[0])',
    '        clock[0] += 1',
    'def took(since):',
    '    return [[round(a - since), p] for a, p in asked]',
    'out = {}',
    'rt = m.Routes(folder)',
    'out["first"] = run(rt, 60, ["ACA850", "JZA542"])',
    'out["asked"] = took(5000)',
    'out["files"] = sorted(os.listdir(folder))',
    'with open(os.path.join(folder, "index.json")) as f:',
    '    out["index"] = json.load(f)',
    'asked.clear()',
    'out["restart"] = run(m.Routes(folder), 30, ["ACA850", "JZA542"])',
    'out["restart_asked"] = len(asked)',
    'with open(os.path.join(folder, "routes-JZA.csv"), "w") as f:',
    '    f.write("not,the,file\\n")',
    'asked.clear()',
    'rt = m.Routes(folder)',
    'out["spoilt"] = run(rt, 30, ["JZA542"])',
    'out["spoilt_asked"] = [p for a, p in asked]',
    'asked.clear()',
    'clock[0] = 5000 + 7 * 86400 + 100',
    'start = clock[0]',
    'out["week"] = run(rt, 60, ["ACA850"])',
    'out["week_asked"] = took(start)',
    'asked.clear()',
    'clock[0] += 7 * 86400',
    'start = clock[0]',
    'fail["routes/schema-01/A/ACA-all.csv"] = "503"',
    'out["failing"] = run(rt, 1900, ["ACA850"])',
    'fail["routes/schema-01/A/ACA-all.csv"] = "raise"',
    'run(rt, 1800, ["ACA850"])',
    'fail.clear()',
    'out["mended"] = run(rt, 1900, ["ACA850"])',
    'out["fail_asked"] = took(start)',
    'with open(os.path.join(folder, "index.json")) as f:',
    '    out["index_after"] = json.load(f)["routes/ACA"]',
    'out["start"] = start',
    'asked.clear()',
    'run(rt, 600, ["TEST12"])',
    'out["unheard"] = len(asked)',
    'print(json.dumps(out))',
  ].join('\n'));
  const A = ATLANTIC[0];
  const J = BORDER[0];
  assert.deepEqual(got.first, [A, J], 'ACA850 Calgary to London and JZA542 Toronto City to Boston, within a minute');
  assert.deepEqual(got.asked, [[0, 'routes/schema-01/A/ACA-all.csv'], [10, 'routes/schema-01/J/JZA-all.csv'], [20, 'airports/schema-01/C/CY.csv'],
    [30, 'airports/schema-01/E/EG.csv'], [40, 'airports/schema-01/K/KB.csv']],
    'the routes files of the airlines heard, then the airports files of their airports: one every 10 s');
  assert.deepEqual(got.files, ['airports-CY.csv', 'airports-EG.csv', 'airports-KB.csv', 'index.json', 'routes-ACA.csv', 'routes-JZA.csv']);
  assert.deepEqual(got.index, { 'routes/ACA': { got: 'ok', at: 5000, fail: 0 }, 'routes/JZA': { got: 'ok', at: 5010, fail: 0 },
    'airports/CY': { got: 'ok', at: 5020, fail: 0 }, 'airports/EG': { got: 'ok', at: 5030, fail: 0 }, 'airports/KB': { got: 'ok', at: 5040, fail: 0 } });
  assert.deepEqual(got.restart, [A, J], 'after a restart, from the disk');
  assert.equal(got.restart_asked, 0, 'with no download');
  assert.deepEqual(got.spoilt, [J]);
  assert.deepEqual(got.spoilt_asked, ['routes/schema-01/J/JZA-all.csv'], 'a spoilt copy is fetched again');
  assert.deepEqual(got.week, [A]);
  assert.deepEqual(got.week_asked, [[0, 'routes/schema-01/A/ACA-all.csv'], [10, 'airports/schema-01/C/CY.csv'], [20, 'airports/schema-01/E/EG.csv']],
    'a week on, the files still needed, one every 10 s (JZA and Boston, not heard, are left as they are)');
  assert.deepEqual(got.failing, [A], 'a failed refresh keeps the copy before it');
  assert.deepEqual(got.fail_asked.filter((a) => a[1] === 'routes/schema-01/A/ACA-all.csv').map((a) => a[0]), [0, 1800, 3600, 5400],
    'tried again 30 min after each failure (an HTTP error, an HTTP error, no network), then fetched');
  assert.deepEqual(got.fail_asked.filter((a) => a[1] !== 'routes/schema-01/A/ACA-all.csv'),
    [[10, 'airports/schema-01/C/CY.csv'], [20, 'airports/schema-01/E/EG.csv']]);
  assert.deepEqual(got.mended, [A]);
  assert.deepEqual(got.index_after, { got: 'ok', at: got.start + 5400, fail: 0 });
  assert.equal(got.unheard, 0, 'nothing is fetched while no airline flight is heard');
});

test('routes: a file the list needs is never let go: ten large airlines heard at once are each read from disk once, past the cap, which holds again once they are gone', NEED_PY, () => {
  const got = routesPy([
    'import tempfile',
    'folder = os.path.join(tempfile.mkdtemp(), "vrs")',
    'os.makedirs(folder)',
    '# ten airlines the boards name, each with a routes file of 5,000 routes (DLH has 7,988, UAL 7,012): 50,000 past the 40,000 cap',
    'BIG = ["ACA", "ROU", "JZA", "WJA", "POE", "DLH", "BAW", "UAL", "AAL", "DAL"]',
    'index = {}',
    'for c in BIG + ["SWA"]:',
    '    with open(os.path.join(folder, "routes-%s.csv" % c), "w") as f:',
    '        f.write("Callsign,Code,Number,AirlineCode,AirportCodes\\n")',
    '        f.write("".join("%s%d,%s,%d,%s,CYYZ-CYUL\\n" % (c, i, c, i, c) for i in range(1, 5001)))',
    '    index["routes/" + c] = {"got": "ok", "at": 1000.0, "fail": 0}',
    'with open(os.path.join(folder, "index.json"), "w") as f:',
    '    json.dump(index, f)',
    'reads = {}',
    'real = m.parse_routes',
    'def counting(text, code):',
    '    reads[code] = reads.get(code, 0) + 1',
    '    return real(text, code)',
    'm.parse_routes = counting',
    'rt = m.Routes(folder)',
    'def heard(codes, now):',
    '    rt.attach({"aircraft": [plane(c + "1", "YQM", 300, 270, 35000, 0, trk=90) for c in codes]}, now)',
    '    rt.step(now)',
    'for s in range(120):',
    '    heard(BIG, 1000.0 + s)',
    'res = {"reads": dict(reads), "kept": sorted(rt.routes), "total": sum(len(x or ()) for x in rt.routes.values()),',
    '       "caps": [m.VRS_KEEP_AIRLINES, m.VRS_KEEP_ROUTES, m.VRS_KEEP_AIRPORTS]}',
    'heard(["ACA", "SWA"], 1200.0)',
    'heard(["ACA", "SWA"], 1201.0)',
    'res["after"] = sorted(rt.routes)',
    'res["reads_after"] = dict(reads)',
    '# airports files the same way: 70 prefixes needed at once are all kept, past the 64',
    'ap = m.Routes(folder)',
    'P = ["%s%d" % (a, d) for a in "ABCDEFGH" for d in range(10)][:70]',
    'ap.need = ["airports/" + x for x in P]',
    'for x in P:',
    '    ap.keep("airports/" + x, {})',
    'res["airports_needed"] = len(ap.airports)',
    'ap.need = ["airports/" + x for x in P[:3]] + ["airports/Z9"]',
    'ap.keep("airports/Z9", {})',
    'res["airports_after"] = [len(ap.airports), all(x in ap.airports for x in P[:3] + ["Z9"])]',
    'print(json.dumps(res))',
  ].join('\n'));
  const BIG = ['ACA', 'ROU', 'JZA', 'WJA', 'POE', 'DLH', 'BAW', 'UAL', 'AAL', 'DAL'];
  assert.deepEqual(got.caps, [24, 40000, 64]);
  assert.deepEqual(got.reads, Object.fromEntries(BIG.map((c) => [c, 1])), 'two minutes of all ten heard: each read once, not once a second');
  assert.deepEqual(got.kept, [...BIG].sort());
  assert.equal(got.total, 50000, 'past the cap while every file kept is needed');
  assert.deepEqual(got.after, ['AAL', 'ACA', 'BAW', 'DAL', 'DLH', 'POE', 'SWA', 'UAL'],
    'once only ACA and SWA are heard, SWA read in lets the least lately used go (ROU, JZA, WJA) until the cap holds');
  assert.deepEqual(got.reads_after, Object.assign(Object.fromEntries(BIG.map((c) => [c, 1])), { SWA: 1 }));
  assert.equal(got.airports_needed, 70, 'airports files: all 70 needed are kept');
  assert.deepEqual(got.airports_after, [64, true], 'and down to 64 once fewer are needed, never one that is');
});

test('routes: a large airline with no -all file has its routes split by the first digit of the number: AFR342 from AFR-3.csv', NEED_PY, () => {
  const got = routesPy([
    'import tempfile',
    'folder = os.path.join(tempfile.mkdtemp(), "vrs")',
    'rt = m.Routes(folder)',
    'def afr(cs="AFR342", hx="c0beef"):',
    '    return cruise(cs, "CDG", "YUL", 0.5, 37000, hex=hx)',
    't = 5000.0',
    'for i in range(60):',
    '    rt.attach({"aircraft": [afr(), afr("AFR712", "c0beee")]}, t)',
    '    rt.step(t)',
    '    t += 10',
    'res = {"afr": route(rt, afr(), t), "zeros": route(rt, afr("AFR0342"), t)[0], "other": route(rt, afr("AFR712"), t)[0],',
    '       "paths": list(got_paths)}',
    'with open(os.path.join(folder, "index.json")) as f:',
    '    res["index"] = {k: v["got"] for k, v in json.load(f).items() if k.startswith("routes/")}',
    'res["files"] = sorted(os.listdir(folder))',
    'got_paths.clear()',
    'again = m.Routes(folder)',
    'for i in range(6):',
    '    again.attach({"aircraft": [afr()]}, t)',
    '    again.step(t)',
    '    t += 1',
    'res["restart"] = [route(again, afr(), t)[0], list(got_paths)]',
    'res["split"] = [m.split_name(c) for c in ["AFR342", "AFR0342", "AFR3", "AFR342G", "ACA850"]]',
    'res["path"] = [m.vrs_path(n) for n in ["routes/AFR", "routes/AFR-3", "airports/LF"]]',
    'print(json.dumps(res))',
  ].join('\n'));
  assert.deepEqual(got.afr, [['CDG', 'YUL', 'u'], { CDG: ['Paris', 49.01, 2.55], YUL: ['Montréal', 45.47, -73.74] }],
    'AFR342 over the Atlantic: Paris to Montreal, from AFR-3.csv');
  assert.deepEqual(got.zeros, ['CDG', 'YUL', 'u'], 'AFR0342 is AFR342');
  assert.equal(got.other, null, 'AFR712: AFR-7.csv is not there either, so no routes');
  assert.deepEqual(got.paths, ['routes/schema-01/A/AFR-all.csv', 'routes/schema-01/A/AFR-3.csv', 'routes/schema-01/A/AFR-7.csv',
    'airports/schema-01/L/LF.csv', 'airports/schema-01/C/CY.csv'], '-all first (a 404), then the file of the first digit of each number heard');
  assert.deepEqual(got.index, { 'routes/AFR': 'none', 'routes/AFR-3': 'ok', 'routes/AFR-7': 'none' }, 'each under its own name');
  assert.deepEqual(got.files, ['airports-CY.csv', 'airports-LF.csv', 'index.json', 'routes-AFR-3.csv']);
  assert.deepEqual(got.restart, [['CDG', 'YUL', 'u'], []], 'after a restart, AFR-3 is read from the disk with no download');
  assert.deepEqual(got.split, ['routes/AFR-3', 'routes/AFR-3', 'routes/AFR-3', 'routes/AFR-3', 'routes/ACA-8']);
  assert.deepEqual(got.path, ['routes/schema-01/A/AFR-all.csv', 'routes/schema-01/A/AFR-3.csv', 'airports/schema-01/L/LF.csv']);
});

test('routes: a file that cannot be saved is used from memory and fetched again after 30 minutes, not every 10 s', NEED_PY, () => {
  const got = routesPy([
    'import contextlib, io, tempfile',
    'folder = os.path.join(tempfile.mkdtemp(), "vrs")',
    'rt = m.Routes(folder, None, m.Log())',
    '# each file goes to a folder that is not there: every save fails (the index, in vrs/, is still written)',
    'rt.file_of = lambda name: os.path.join(folder, "gone", name.replace("/", "-") + ".csv")',
    'clock = [5000.0]',
    'asked = []',
    'def vrs_get2(path):',
    '    asked.append([round(clock[0] - 5000), path])',
    '    return vrs_get(path)',
    'm.vrs_get = vrs_get2',
    'shown = []',
    'out = io.StringIO()',
    'with contextlib.redirect_stdout(out):',
    '    while clock[0] < 5000 + 2000:',
    '        snap = {"aircraft": [cruise("ACA850", "YYC", "LHR", 0.4, 37000)]}',
    '        rt.attach(snap, clock[0])',
    '        shown.append(snap["aircraft"][0].get("rt"))',
    '        rt.step(clock[0])',
    '        clock[0] += 1',
    'res = {"asked": asked, "shown": [shown[100], shown[1000], shown[-1]], "log": out.getvalue().splitlines()}',
    'with open(os.path.join(folder, "index.json")) as f:',
    '    res["index"] = json.load(f)',
    'res["files"] = sorted(os.listdir(folder))',
    'print(json.dumps(res))',
  ].join('\n'));
  assert.deepEqual(got.asked, [[0, 'routes/schema-01/A/ACA-all.csv'], [10, 'airports/schema-01/C/CY.csv'], [20, 'airports/schema-01/E/EG.csv'],
    [1800, 'routes/schema-01/A/ACA-all.csv'], [1810, 'airports/schema-01/C/CY.csv'], [1820, 'airports/schema-01/E/EG.csv']],
    'each file once, then again 30 min on: never every 10 s');
  assert.deepEqual(got.shown, [ATLANTIC[0], ATLANTIC[0], ATLANTIC[0]], 'the route shows all along, from memory');
  assert.equal(got.log.length, 6, got.log.join('\n'));
  assert.equal(got.log[0], 'Routes: routes/schema-01/A/ACA-all.csv fetched but not saved (No such file or directory); used from memory, fetched again in 30 min.');
  assert.deepEqual(got.index['routes/ACA'], { got: null, at: 0, fail: 6800 }, 'marked as a failure, so the 30-minute wait holds over a restart too');
  assert.deepEqual(got.files, ['index.json'], 'no half-written file left');
});

test('routes: a list over 256 KB leaves the routes out first, then the planes with no position, then planes', NEED_PY, () => {
  const got = python([
    'out = {}',
    'def snap(n, airports, extra=""):',
    '    s = {"now": 1.0, "receiver": "on", "nopos": 1, "heard": 1, "aircraft": [], "unplaced": [',
    '        {"hex": "c0aaaa", "flight": "ACA1986", "rt": ["YYZ", "YQM", "b"], "rtc": ["Toronto", "Moncton"]}]}',
    '    for i in range(n):',
    '        s["aircraft"].append({"hex": "%06x" % i, "flight": "ACA%d" % i, "lat": 46.0, "lon": -64.0, "seen_pos": 1.0,',
    '                              "rt": ["YYZ", "YQM", "u"], "info": {"reg": "C-F" + extra, "type": "", "owner": ""}})',
    '    s["airports"] = {"%04d" % i: ["x" * 40, 45.0, -64.0] for i in range(airports)}',
    '    return s',
    'for name, s in [("small", snap(10, 2)), ("routes", snap(300, 4000)), ("all", snap(2500, 10, "x" * 60))]:',
    '    body = m.encode(s)',
    '    d = json.loads(body)',
    '    out[name] = {"size": len(body), "airports": "airports" in d, "rt": sum("rt" in a for a in d["aircraft"] + d.get("unplaced", [])),',
    '                 "rtc": sum("rtc" in a for a in d.get("unplaced", [])), "unplaced": "unplaced" in d, "planes": len(d["aircraft"])}',
    'out["max"] = m.PUSH_MAX',
    'print(json.dumps(out))',
  ].join('\n'));
  assert.equal(got.max, 256 * 1024);
  assert.deepEqual(got.small, Object.assign({}, got.small, { airports: true, rt: 11, rtc: 1, unplaced: true, planes: 10 }), 'under the cap: as it is');
  assert.ok(got.routes.size <= got.max);
  assert.deepEqual(Object.assign({}, got.routes, { size: 0 }), { size: 0, airports: false, rt: 0, rtc: 0, unplaced: true, planes: 300 },
    'over it with the routes: the routes go, and nothing else');
  assert.ok(got.all.size <= got.max);
  assert.equal(got.all.airports || got.all.rt || got.all.unplaced, false, 'over it without them: the routes, then the private list');
  assert.ok(got.all.planes < 2500 && got.all.planes > 1000, 'then planes, a quarter at a time');
});

test('routes: the push never waits for the board or a download (a thread of their own); the list keeps its fields', NEED_PY, () => {
  const dir = tmpdir();
  try {
    const aircraft = path.join(dir, 'aircraft.json');
    const page = path.join(dir, 'planes.html');
    const data = FIXTURE(Date.now() / 1000);
    data.aircraft.push({ hex: 'c0beef', type: 'adsb_icao', flight: 'ACA648  ', lat: 46.2, lon: -65.4, alt_baro: 9000, gs: 250, track: 75,
      baro_rate: -1200, seen_pos: 0.5, seen: 0.2, rssi: -12 });
    fs.writeFileSync(aircraft, JSON.stringify(data));
    fs.writeFileSync(page, '<!doctype html><title>Planes over Moncton</title>');
    const got = python([
      'import contextlib, io, threading',
      'm.AIRCRAFT, m.PAGE = sys.argv[2], sys.argv[3]',
      'm.Lookups.run = lambda self: None',
      'm.Lookups.fields = lambda self, hx: {"info": {"reg": "C-FABC", "type": "A220-300", "owner": "Air Canada"}}',
      'entered = threading.Event()',
      'hold = threading.Event()',
      'asked = []',
      'def stuck(*a):',
      '    asked.append(list(a))',
      '    entered.set()',
      '    hold.wait()',
      '    return 404, b""',
      'm.vrs_get = stuck',
      'm.board_get = stuck',
      'lists = []',
      'def send(method, url, key, body=None, ctype=None):',
      '    if method == "PUT":',
      '        return 204, b""',
      '    lists.append(json.loads(body))',
      '    return 200, b\'{"pace": 30}\'',
      'm.send = send',
      'sleeps = []',
      'def sleep(s):',
      '    sleeps.append(s)',
      '    if len(sleeps) == 1:',
      '        entered.wait(10)',
      '    if len(sleeps) == 6:',
      '        raise KeyboardInterrupt',
      'm.time.sleep = sleep',
      'with contextlib.redirect_stdout(io.StringIO()):',
      '    try:',
      '        m.run("https://push.example", "stand-in-key", "https://board.example")',
      '    except KeyboardInterrupt:',
      '        pass',
      'print(json.dumps({"lists": lists, "entered": entered.is_set(), "asked": asked}))',
    ].join('\n'), [aircraft, page]);
    assert.equal(got.entered, true, 'the routes thread went to the board, and is still waiting for it');
    assert.deepEqual(got.asked, [['https://board.example', '/yqm/flights/arrivals']], 'the board, from the board address (RX_BOARD_URL)');
    assert.equal(got.lists.length, 6, 'every push went out meanwhile');
    for (const l of got.lists) {
      assert.ok(Object.keys(l).every((k) => TOP.includes(k) || k === 'airports'), Object.keys(l).join());
      for (const a of l.aircraft) for (const k of Object.keys(a)) assert.ok(KEEP.has(k), k);
      assert.ok(l.aircraft.some((a) => a.flight === 'ACA648' && !('rt' in a)), 'no route yet: nothing read');
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('--new-link sends only the SHA-256 of a new key and prints the link once, on standard output; --forget-link ends it', NEED_PY, () => {
  const got = python([
    'import contextlib, io',
    'calls = []',
    'answers = [(204, b""), (204, b""), (404, b""), (404, b"")]',
    'def send(method, url, key, body=None, ctype=None):',
    '    calls.append({"method": method, "url": url, "key": key, "ctype": ctype, "body": body.decode() if body else None})',
    '    return answers.pop(0)',
    'm.send = send',
    'res = []',
    'for f in (m.new_link, m.forget_link, m.new_link, m.forget_link):',
    '    out, err = io.StringIO(), io.StringIO()',
    '    with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):',
    '        rc = f("https://push.example", "stand-in-key")',
    '    res.append({"rc": rc, "out": out.getvalue(), "err": err.getvalue()})',
    'print(json.dumps({"res": res, "calls": calls}))',
  ].join('\n'));
  const [made, forgot, refused, notForgot] = got.res;
  assert.equal(made.rc, 0);
  const m = /^https:\/\/acadiecentre\.orionconnected\.com\/me#k=([0-9a-f]{64})\n$/.exec(made.out);
  assert.ok(m, made.out);
  assert.deepEqual(got.calls[0], { method: 'PUT', url: 'https://push.example/rx/viewer', key: 'stand-in-key', ctype: 'text/plain', body: sha256(m[1]) });
  assert.ok(!made.err.includes(m[1]) && !JSON.stringify(got.calls).includes(m[1]), 'the key itself only on standard output');
  assert.match(made.err, /any older one no longer works/);
  assert.deepEqual(got.calls[1], { method: 'DELETE', url: 'https://push.example/rx/viewer', key: 'stand-in-key', ctype: null, body: null });
  assert.deepEqual([forgot.rc, forgot.out], [0, '']);
  assert.deepEqual([refused.rc, refused.out], [1, ''], 'refused: no link printed');
  assert.match(refused.err, /No new link: HTTP 404/);
  assert.equal(notForgot.rc, 1);
});

test('sudo new-map-link runs the sender once, in the unit sandbox with its own key; the installer adds and removes it', () => {
  const sh = fs.readFileSync(path.join(RX, 'bin', 'new-map-link'), 'utf8');
  const code = sh.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
  assert.match(sh, /^#!\/bin\/bash\n/);
  assert.match(code, /^set -euo pipefail$/m);
  assert.match(code, /\[ "\$\(id -u\)" = 0 \]/);
  assert.match(code, /-p DynamicUser=yes -p "LoadCredential=rx-push\.key:\$KEYFILE" -p "EnvironmentFile=\$ENVFILE"/);
  assert.match(code, /"\$APP\/bin\/fids-rx-push" "\$MODE"\n?$/);
  assert.match(code, /--forget\) MODE=--forget-link ;;/);
  assert.doesNotMatch(code, /\b(cat|source|head|tail|less|more|xxd|od|tee)\b|>\s*\//, 'never reads the key, never writes the link to a file');
  assert.doesNotMatch(sh.split('\n').filter((l) => /^\s*#/.test(l)).join('\n'), /'/, 'no apostrophes in stream-server shell comments');
  const inst = fs.readFileSync(path.join(RX, 'install.sh'), 'utf8');
  assert.match(inst, /^install -m 0755 "\$SRC\/bin\/new-map-link" \/usr\/local\/sbin\/new-map-link$/m);
  assert.match(inst, /^ {2}rm -f "\$UNIT" "\$ENVFILE" \/usr\/local\/sbin\/set-hexdb-key \/usr\/local\/sbin\/new-map-link$/m);
});

test('the hexdb key helper reads the key hidden and keeps it root only in the credential store', () => {
  const sh = fs.readFileSync(path.join(RX, 'bin', 'set-hexdb-key'), 'utf8');
  assert.match(sh, /^set -euo pipefail$/m);
  assert.match(sh, /read -rsp "[^"]*" K\n/);
  assert.match(sh, /umask 077/);
  assert.match(sh, /mv -f \/etc\/credstore\/hexdb\.key\.new \/etc\/credstore\/hexdb\.key/);
  assert.match(sh, /chmod 600 \/etc\/credstore\/hexdb\.key/);
  assert.doesNotMatch(sh.split('\n').filter((l) => /\becho\b/.test(l)).join('\n'), /\$K\b|\$\{K\}/, 'the key is never echoed');
  assert.match(sh, /\[ "\$\{#K\}" -eq 0 \]/, 'an empty paste is named as such');
  assert.match(sh, /LC_ALL=C grep -q '\[\^!-~\]'/, 'printable ASCII only, as the program reads it');
  assert.match(sh, /systemctl is-active --quiet fids-rx-push\.service; then\n\s+systemctl restart fids-rx-push\.service/, 'restarted only when it runs, so the key is used at once');
  const ins = fs.readFileSync(path.join(RX, 'install.sh'), 'utf8');
  assert.match(ins, /install -m 0755 "\$SRC\/bin\/set-hexdb-key" \/usr\/local\/sbin\/set-hexdb-key/);
});

test('the sender asks only the Worker, the Moncton board at RX_BOARD_URL, hexdb.io, the Canadian register and the VRS standing data: no flight provider, no other proxy route', () => {
  const src = fs.readFileSync(PUSHER, 'utf8');
  assert.match(src.split('\n')[0], /^#!\/usr\/bin\/python3 -I$/);
  const hosts = [...src.matchAll(/https:\/\/([a-z0-9.-]+)/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(hosts)].sort(), ['acadiecentre.orionconnected.com', 'hexdb.io', 'raw.githubusercontent.com', 'wwwapps.tc.gc.ca']);
  // the two reads the routes add: the standing data, from its one repository...
  assert.deepEqual(src.match(/https:\/\/raw\.githubusercontent\.com[^"]*/g), ['https://raw.githubusercontent.com/vradarserver/standing-data/main/']);
  assert.match(src, /^ROUTES_SRC = "https:\/\/raw\.githubusercontent\.com\/vradarserver\/standing-data\/main\/"$/m);
  assert.equal(src.match(/\bROUTES_SRC\b/g).length, 2, 'set once, read once (vrs_get)');
  assert.match(src, /req = urllib\.request\.Request\(ROUTES_SRC \+ path, headers=\{"User-Agent": LOOKUP_UA\}\)/);
  // ...and the Moncton board from the address the boards read flights from
  // (RX_BOARD_URL: the fids-proxy Worker; the Worker the list goes to has no
  // /yqm/flights/ route), never named here, with no key and no redirect
  assert.match(src, /^BOARD_PATHS = \(\("arr", "\/yqm\/flights\/arrivals"\), \("dep", "\/yqm\/flights\/departures"\)\)$/m);
  assert.match(src, /req = urllib\.request\.Request\(base \+ path, headers=\{"User-Agent": UA, "Accept": "application\/json"\}\)/);
  assert.match(src.slice(src.indexOf('def board_get('), src.indexOf('def vrs_get(')), /with OPENER\.open\(req, timeout=TIMEOUT\) as r:/);
  assert.equal(src.match(/\bboard_get\(/g).length, 2, 'defined once, called once (read_board)');
  assert.match(src, /status, body = board_get\(self\.board_base, path\)/);
  assert.match(src, /routes = Routes\(state_path\("vrs"\), board, log\)/, 'the board address, never the address the list goes to');
  assert.doesNotMatch(src, /Routes\([^)]*\bbase\b/, 'the push address never reaches the routes');
  assert.match(src, /^ {4}board = board_address\(os\.environ\.get\("RX_BOARD_URL"\)\)$/m);
  assert.match(src, /^ {8}run\(base, key, board\)$/m);
  const boardAddress = src.slice(src.indexOf('def board_address('), src.indexOf('def main('));
  assert.match(boardAddress, /if not URL_RE\.match\(board\):\n\s+print\("Moncton board: off/, 'held to what RX_PUSH_URL is held to: https, no path, no credentials');
  assert.match(src, /^URL_RE = re\.compile\(r"\^https:\/\/\[A-Za-z0-9\.-\]\+\(:\[0-9\]\{1,5\}\)\?\$"\)$/m);
  assert.doesNotMatch(src.slice(src.indexOf('def board_get('), src.indexOf('def vrs_get(')), /Authorization|key/i);
  assert.doesNotMatch(src.slice(src.indexOf('def vrs_get('), src.indexOf('def vrs_path(')), /Authorization|X-API-Key/);
  assert.doesNotMatch(src, /fr24|flightradar|\/adsb\/|workers\.dev\//i);
  assert.doesNotMatch(src, /\br_d(?:st|ir)\b[^\n]*[:=]|'rssi'/, 'the receiver-relative fields are named in comments only');
  // the signal is read for the private view's circles (Reach), and never put in anything sent
  assert.deepEqual(src.match(/"rssi"/g), ['"rssi"', '"rssi"']);
  assert.equal(src.match(/a\.get\("rssi"\)/g).length, 2);
  assert.doesNotMatch(src, /\["rssi"\]|"rssi":/);
  assert.match(src, /^NOT_DIRECT = \("mlat", "tisb", "adsr"\)$/m);
  assert.match(src, /^MAX_SEEN_POS = 30 /m);
  assert.match(src, /class NoRedirect\(urllib\.request\.HTTPRedirectHandler\)/);
  // the key is never printed or logged: only the first characters of its SHA-256
  for (const line of src.split('\n').filter((l) => /\b(print|log\.state)\(/.test(l))) {
    const bare = line.replace('hashlib.sha256(key.encode()).hexdigest()[:8]', '').replace(/"(?:[^"\\]|\\.)*"/g, '""');
    assert.doesNotMatch(bare, /\bkey\b/, line.trim());
  }
});

test('the unit is sandboxed, yields to the streams and runs whether the receiver runs or not', () => {
  const unit = fs.readFileSync(path.join(RX, 'systemd', 'fids-rx-push.service'), 'utf8');
  const value = (key) => unit.split('\n').filter((l) => l.startsWith(key + '=')).map((l) => l.slice(key.length + 1));
  const one = (key, want) => assert.deepEqual(value(key), [want], key);
  one('ExecStart', '/opt/fids-rx-push/bin/fids-rx-push');
  one('DynamicUser', 'yes');
  one('LoadCredential', 'rx-push.key:/etc/fids-home/rx-push.key');
  one('ImportCredential', 'hexdb.key');
  one('EnvironmentFile', '/etc/fids-home/rx-push.env');
  one('StateDirectory', 'fids-rx-push');
  one('ReadOnlyPaths', '-/run/fids-receiver');
  one('ProtectSystem', 'strict');
  one('ProtectHome', 'yes');
  one('PrivateTmp', 'yes');
  one('NoNewPrivileges', 'yes');
  one('CapabilityBoundingSet', '');
  one('RestrictAddressFamilies', 'AF_INET AF_INET6 AF_UNIX');
  one('Nice', '10');
  one('CPUWeight', '20');
  one('MemoryMax', '128M');
  one('Restart', 'always');
  one('RestartSec', '30');
  one('RestartPreventExitStatus', '78');
  one('After', 'network-online.target');
  one('Wants', 'network-online.target');
  assert.deepEqual(value('User'), [], 'a fixed user would keep files behind');
  assert.deepEqual(value('PrivateNetwork'), [], 'it has to reach the Worker');
  assert.doesNotMatch(unit, /^(Requires|BindsTo|Requisite|PartOf)=/m, 'nothing ties it to the receiver');
  assert.doesNotMatch(unit.split('\n').filter((l) => !l.startsWith('#') && !l.startsWith('ReadOnlyPaths=')).join('\n'), /fids-receiver/);
  assert.match(fs.readFileSync(PUSHER, 'utf8'), /^EX_CONFIG = 78 /m, 'the exit status the unit does not restart on');
});

test('the installer refuses without the key, never reads it, touches only its own unit, and takes the map down first', () => {
  const sh = fs.readFileSync(path.join(RX, 'install.sh'), 'utf8');
  const code = sh.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
  assert.match(code, /^set -euo pipefail$/m);
  assert.match(code, /^KEYFILE=\/etc\/fids-home\/rx-push\.key$/m);
  // the key file is tested for, locked down, and handed to systemd: never opened here
  for (const m of code.matchAll(/\$KEYFILE\b|\$\{KEYFILE\}/g)) {
    const line = code.slice(code.lastIndexOf('\n', m.index) + 1, code.indexOf('\n', m.index));
    assert.match(line, /\[ !? ?-s "\$KEYFILE" \]|chown root:root "\$KEYFILE"|chmod 0600 "\$KEYFILE"|LoadCredential=rx-push\.key:\$KEYFILE|The push key stays in \$KEYFILE/, line);
  }
  assert.doesNotMatch(code, /\b(cat|source|head|tail|less|more|xxd|od)\b[^\n]*rx-push\.key/);
  // without the key (or the address), nothing is installed and the commands to add it are printed
  const refuse = code.indexOf('if [ ! -s "$KEYFILE" ]; then');
  const block = code.slice(refuse, code.indexOf('\nfi\n', refuse));
  assert.match(block, /read -rsp "Push key: " K <\/dev\/tty/);
  assert.match(block, /umask 077/);
  assert.match(block, /^ {2}MISSING=1$/m);
  const stop = code.indexOf('if [ "$MISSING" = 1 ]; then');
  assert.match(code.slice(stop, code.indexOf('\nfi\n', stop)), /exit 1/);
  const firstInstall = code.indexOf('install -d -m 0755 "$APP"');
  assert.ok(refuse > 0 && refuse < stop && stop < firstInstall && stop < code.indexOf('chown root:root "$KEYFILE"'),
    'the key is checked, and a refusal made, before anything is installed');
  // that part, run as it is under the same shell options, on files in a scratch folder
  const checks = sh.slice(sh.indexOf('MISSING=0'), sh.indexOf('chown root:root "$KEYFILE"'));
  const dir = tmpdir();
  try {
    const envFile = path.join(dir, 'rx-push.env');
    const run = (url, haveEnv, haveKey, board = '') => {
      for (const [f, on, v] of [['rx-push.env', haveEnv, typeof haveEnv === 'string' ? haveEnv : 'RX_PUSH_URL=https://push.example\n'],
        ['rx-push.key', haveKey, 'not-a-real-key\n']]) {
        if (on) fs.writeFileSync(path.join(dir, f), v); else fs.rmSync(path.join(dir, f), { force: true });
      }
      return spawnSync('bash', ['-c', 'set -euo pipefail; URL="$1"; KEYFILE="$2"; ENVFILE="$3"; BOARD_URL="$4"\n' + checks + '\necho reached', 'checks',
        url, path.join(dir, 'rx-push.key'), envFile, board], { encoding: 'utf8' });
    };
    const env = () => (fs.existsSync(envFile) ? fs.readFileSync(envFile, 'utf8') : null);
    let r = run('', false, false);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /The push address is not set[\s\S]*No push key[\s\S]*Nothing was installed/, 'both said at once');
    assert.doesNotMatch(r.stdout, /reached/);
    r = run('', true, false);
    assert.equal(r.status, 1);
    assert.doesNotMatch(r.stderr, /push address/);
    assert.match(r.stderr, /No push key/);
    r = run('', false, true);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /The push address is not set/);
    assert.doesNotMatch(r.stderr, /No push key/);
    r = run('', true, true);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /reached/);
    for (const bad of ['http://push.example', 'https://push.example/rx', 'https://push.example?x=1', 'push.example']) {
      r = run(bad, true, true);
      assert.equal(r.status, 1, bad);
      assert.match(r.stderr, /--url takes an https:\/\/ address with no path/, bad);
    }
    // --board-url: the address the boards read flights from, kept beside RX_PUSH_URL, each kept when only the other is given
    r = run('', true, true, 'https://board.example/');
    assert.equal(r.status, 0, r.stderr);
    assert.equal(env(), 'RX_PUSH_URL=https://push.example\nRX_BOARD_URL=https://board.example\n');
    r = run('https://push2.example', 'RX_PUSH_URL=https://push.example\nRX_BOARD_URL=https://board.example\n', true);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(env(), 'RX_PUSH_URL=https://push2.example\nRX_BOARD_URL=https://board.example\n', '--url keeps the board address');
    r = run('https://push.example', false, true, 'https://board.example');
    assert.equal(r.status, 0, r.stderr);
    assert.equal(env(), 'RX_PUSH_URL=https://push.example\nRX_BOARD_URL=https://board.example\n', 'both at once');
    r = run('', false, true, 'https://board.example');
    assert.equal(r.status, 1, 'the board address alone is not the push address');
    assert.match(r.stderr, /The push address is not set/);
    assert.equal(env(), 'RX_BOARD_URL=https://board.example\n');
    for (const bad of ['http://board.example', 'https://board.example/yqm', 'https://board.example?x=1', 'https://user:pw@board.example',
      'https://board.example#x', 'board.example']) {
      r = run('', 'RX_PUSH_URL=https://push.example\n', true, bad);
      assert.equal(r.status, 1, bad);
      assert.match(r.stderr, /--board-url takes an https:\/\/ address with no path/, bad);
      assert.equal(env(), 'RX_PUSH_URL=https://push.example\n', bad + ': nothing written');
    }
    assert.ok(!(r.stdout + r.stderr).includes('not-a-real-key'), 'the key is never printed');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  for (const m of code.matchAll(/systemctl (?:restart|stop|start|enable|disable|reload|daemon-reload)[^\n]*/g)) {
    if (/daemon-reload/.test(m[0])) continue;
    assert.match(m[0], / fids-rx-push(\.service)?\b/, m[0]);
  }
  // --remove: stop, take down, then remove; a takedown that fails removes nothing
  const rm = code.indexOf('if [ "$REMOVE" = 1 ]; then');
  const rmBlock = code.slice(rm, code.indexOf('\nfi\n', code.indexOf('rm -rf "$APP"', rm)));
  const at = (s) => { const i = rmBlock.indexOf(s); assert.ok(i >= 0, s); return i; };
  assert.ok(at('systemctl disable --now fids-rx-push.service') < at('if ! takedown; then'));
  assert.ok(at('if ! takedown; then') < at('rm -rf "$APP"'));
  assert.match(rmBlock.slice(at('if ! takedown; then'), at('rm -f "$UNIT"')), /exit 1/);
  assert.match(code, /"\$APP\/bin\/fids-rx-push" --takedown/);
  assert.match(code, /-p "LoadCredential=rx-push\.key:\$KEYFILE"/);
  assert.doesNotMatch(code, /nginx|lighttpd|apache|ufw|iptables|fids-receiver\.service|fids-home-/);
  assert.match(code, /--seed\)/);
  assert.match(code, /--board-url\) \[ \$# -ge 2 \]/);
});

test('the README says where the map is, that it is public but unlisted, and how to stop it, take it down and change the key', () => {
  const md = fs.readFileSync(path.join(RX, 'README.md'), 'utf8');
  assert.match(md, /https:\/\/adsb\.orionconnected\.com\//);
  assert.match(md, /public but unlisted/i);
  assert.match(md, /noindex/);
  assert.match(md, /sudo bash install\.sh --remove/);
  assert.match(md, /sudo systemctl disable --now fids-rx-push/);
  assert.match(md, /## Change the push key/);
  assert.match(md, /RX_PUSH_SHA256/);
  assert.match(md, /workers\/home-planes\.js/);
  // what goes with the list (never a message count), and that a viewer's location stays in the browser
  assert.match(md, /\| `rate` \| the messages the receiver decoded a minute over the last whole 10 minutes/);
  assert.doesNotMatch(md, /\| `messages` \|/);
  assert.match(md, /Never sent:[^]*message counts \(the\s+receiver's counter or a plane's own\)/);
  assert.match(md, /\| `nopos` \|/);
  assert.match(md, /`nopos` is a number only/);
  assert.match(md, /"Near me" asks the viewer's browser for its location on a click, and only\s+then\. The location stays in the page: it is never sent and never kept/);
  assert.match(md, /measures from the middle of\s+the square of the map 0\.05 degrees on a side/);
  assert.match(md, /shows only bands\s+\(under 10 km, 10–25, 25–50, 50–100, over 100 km\) with no direction/);
  assert.match(md, /turn "Near me" off\s+before the map is shown to anyone/);
  assert.match(md, /A reading that says it is rougher than 3 km[^]*is not used/);
  // the Moncton board: from the address the boards read flights from, and never a usual route to or from Moncton
  assert.match(md, /`--board-url`:\s+the address the boards read flights from \(the fids-proxy Worker\)/);
  assert.match(md, /sudo bash install\.sh --url https:\/\/THE-WORKERS-DEV-ADDRESS --board-url https:\/\/THE-PROXY-WORKERS-DEV-ADDRESS/);
  assert.match(md, /`RX_BOARD_URL`, the fids-proxy Worker, set by `install\.sh --board-url`/);
  assert.match(md, /Without `RX_BOARD_URL` the board is off/);
  assert.match(md, /\*\*A\s+usual route never names Moncton\*\*/);
  assert.doesNotMatch(md, /from the board Worker at the address it pushes\s+to/);
  assert.match(md, /`routes\/schema-01\/A\/AFR-3\.csv` for AFR342/);
  // the map's addresses serve the map and nothing else of the site
  assert.match(md, /every other path on these\s+addresses is a 404, and `fids-current\/_headers` gives every page of the site\s+served there anyway[^]*`Permissions-Policy: geolocation=\(\)`/);
});

// ── the page (stream-server/home-pc/rx-push/planes.html) ──────────────────
const PAGE = fs.readFileSync(path.join(RX, 'planes.html'), 'utf8');
const CREDITS = ['https://hexdb.io', 'https://wwwapps.tc.gc.ca/saf-sec-sur/2/ccarcs-riacc/RchSimp.aspx', 'https://github.com/vradarserver/standing-data',
  'https://www.openstreetmap.org/copyright'];

test('the page loads nothing from another host: Leaflet, the map, the font and the planes come from the site', () => {
  assert.match(PAGE, /<title>Planes over Moncton<\/title>/);
  assert.match(PAGE, /<meta name="robots" content="noindex, nofollow">/);
  assert.match(PAGE, /<meta name="viewport" content="width=device-width,initial-scale=1">/);
  for (const m of PAGE.matchAll(/\b(src|href)\s*=\s*["']([^"']*)["']/g)) {
    if (m[2].startsWith('/')) continue;
    assert.ok(CREDITS.includes(m[2]), m[0] + ': only a credit link may leave the site');
  }
  for (const m of PAGE.matchAll(/url\(\s*['"]?([^'")]+)/g)) assert.match(m[1], /^\/fonts\/bricolage\/[\w-]+\.woff2$/, m[0]);
  for (const m of PAGE.matchAll(/url\('\/(fonts\/bricolage\/[\w-]+\.woff2)'\)/g)) {
    assert.ok(fs.existsSync(path.join(ROOT, 'fids-current', m[1])), m[1] + ' is a file of the site');
  }
  assert.doesNotMatch(PAGE, /http:\/\/|cartocdn|tile\.openstreetmap\.org|cdnjs|jsdelivr|unpkg|googleapis|gstatic|\/adsb\/|fr24/i);
  // Leaflet through the Worker's /mapcdn/ route, the street map through its /tiles/osm/ route
  assert.match(PAGE, /<link rel="stylesheet" href="\/mapcdn\/leaflet\.css\?v=1\.9\.4">/);
  assert.match(PAGE, /<script src="\/mapcdn\/leaflet\.js\?v=1\.9\.4"><\/script>/);
  assert.match(WORKER, /^ {2}'leaflet\.js': \[$/m);
  assert.match(WORKER, /^ {2}'leaflet\.css': \[$/m);
  assert.match(PAGE, /L\.tileLayer\('\/tiles\/osm\/\{z\}\/\{x\}\/\{y\}\.png', \{/);
  assert.match(WORKER, /^ {2}osm: {7}'https:\/\/tile\.openstreetmap\.org\/\{z\}\/\{x\}\/\{y\}\.png',$/m);
  assert.match(PAGE, /attribution: '&copy; <a href="https:\/\/www\.openstreetmap\.org\/copyright"[^>]*>OpenStreetMap<\/a> contributors'/);
  // the data, every 3 s; old after 2 minutes; no receiver position anywhere
  assert.match(PAGE, /fetch\('\/now\.json', \{ cache: 'no-store'/);
  assert.match(PAGE, /const POLL_MS = 3000;/);
  assert.match(PAGE, /const OLD_AFTER_S = 120;/);
  assert.match(PAGE, /const YQM = \[46\.1122, -64\.6786\];/);
  assert.doesNotMatch(PAGE, /r_dst|r_dir|rssi|range ring/i);
  // one circle, the private view's estimate, and always around the airport: never a ring around the receiver
  assert.deepEqual(PAGE.match(/L\.circle\(/g), ['L.circle(']);
  assert.match(PAGE, /uShape = L\.circle\(YQM, \{ radius: km \* 1000,/);
  assert.match(PAGE, /@media \(max-width: 760px\)/);
});

test('Near me keeps the viewer location in the page by construction: one fixed request, nothing kept, nothing drawn, only bands from a square', () => {
  const script = PAGE.match(/<script>\n([\s\S]*?)<\/script>/)[1];
  const code = script.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  assert.equal(code.match(/\bfetch\(/g).length, 1, 'one request in the whole page');
  assert.match(code, /fetch\('\/now\.json', \{ cache: 'no-store', credentials: 'same-origin' \}\)/, 'to a fixed address, with nothing added');
  assert.doesNotMatch(code, /sendBeacon|XMLHttpRequest|WebSocket|EventSource|\bhistory\.|\blocation\.|postMessage|\bcaches\b|\bImage\(|navigator\.(?!geolocation\))/,
    'no other way out');
  assert.doesNotMatch(code, /localStorage|sessionStorage|indexedDB|document\.cookie/, 'nothing kept, not even whether Near me was on');
  // the reading goes only into the square, the square only into near.at, and
  // near.at only into the distance sum and the on/off tests: never to
  // Leaflet, the map or the list's markup but as a band
  assert.equal(code.match(/\.latitude\b/g).length, 2, 'read in one place: the fix');
  assert.equal(code.match(/\.longitude\b/g).length, 2);
  assert.match(code, /const at = nearSquare\(c\.latitude, c\.longitude\);/);
  assert.equal(code.match(/\bnearSquare\(/g).length, 2, 'made, and used once');
  const rest = code
    .replace(/\bkmBetween\(near\.at, a\.lat, a\.lon\)/g, '')
    .replace(/near\.at = (?:null|at);/g, '')
    .replace(/const at = near\.at;/g, '')
    .replace(/!?near\.at(?= \?| &&|\))/g, '');
  assert.doesNotMatch(rest, /near\.at\b/);
  assert.doesNotMatch(code, /\b(?:L|map)\.\w+\([^)]*near/, 'nothing drawn or moved from it');
  // a square 0.05 degrees on a side; five bands; no direction; in order by band, never by the distance
  assert.match(code, /const NEAR_GRID = 0\.05;/);
  assert.match(code, /const NEAR_BANDS = \[\[10, 'under 10 km'\], \[25, '10–25 km'\], \[50, '25–50 km'\], \[100, '50–100 km'\], \[Infinity, 'over 100 km'\]\];/);
  assert.doesNotMatch(code, /bearing|atan2|COMPASS|of you/i);
  assert.match(code, /\(near\.at \? x\.band - y\.band : 0\)/);
  assert.doesNotMatch(code, /\.km\b/, 'no distance kept on a row to sort by');
  // asked with a rough fix that may be a minute old: enough for bands, kinder
  // to a battery; but one that says it is rougher than 3 km is not used
  assert.match(code, /const NEAR_OPTIONS = \{ enableHighAccuracy: false, maximumAge: 60000, timeout: \d+ \};/);
  assert.match(code, /const NEAR_ROUGH_M = 3000;/);
  assert.match(code, /if \(!num\(c\.accuracy\) \|\| c\.accuracy < 0 \|\| c\.accuracy > NEAR_ROUGH_M\)/);
  assert.match(code, /geo\.watchPosition\(nearFix, nearError, NEAR_OPTIONS\)/);
  assert.match(code, /geo\.clearWatch\(near\.watch\)/);
});

// The page's own script, run against a stand-in document, Leaflet, fetch, and
// the browser's location and storage. opts: stored (what localStorage holds),
// storage ('broken': it throws; 'missing': there is none), noGeolocation.
function runPage(opts) {
  const o = opts || {};
  const byId = {};
  const el = (tag, id) => {
    const e = {
      tagName: tag.toUpperCase(), id: id || '', children: [], parent: null, style: {}, dataset: {}, attrs: {}, listeners: {},
      hidden: false, className: '', _text: '', _html: '',
      get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); },
      set textContent(v) { this._text = String(v); this.children = []; },
      get innerHTML() { return this._html; },
      set innerHTML(v) {
        this._html = String(v);
        this._text = '';
        this.children = [];
        for (const m of this._html.matchAll(/<span class="([^"]+)"><\/span>/g)) {
          const c = el('span');
          c.className = m[1];
          c.parent = this;
          this.children.push(c);
        }
      },
      appendChild(c) {
        if (c.parent) c.parent.children.splice(c.parent.children.indexOf(c), 1);
        c.parent = this;
        this.children.push(c);
        return c;
      },
      remove() {
        if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1);
        this.parent = null;
      },
      querySelector(sel) {
        const want = (n) => (sel.startsWith('.') ? n.className.split(/\s+/).includes(sel.slice(1)) : n.tagName === sel.toUpperCase());
        const walk = (n) => {
          for (const c of n.children) {
            if (want(c)) return c;
            const f = walk(c);
            if (f) return f;
          }
          return null;
        };
        return walk(this);
      },
      addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); },
      contains(x) { for (let n = x; n; n = n.parent) if (n === this) return true; return false; },
      focus() {},
      setAttribute(k, v) { this.attrs[k] = String(v); },
      getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
    };
    e.classList = {
      toggle: (c, on) => {
        const s = new Set(e.className.split(/\s+/).filter(Boolean));
        if (on === undefined ? !s.has(c) : on) s.add(c); else s.delete(c);
        e.className = [...s].join(' ');
      },
      add: (c) => e.classList.toggle(c, true),
      remove: (c) => e.classList.toggle(c, false),
    };
    return e;
  };
  for (const id of ['map', 'scale', 'list', 'empty', 'nopos', 'fit', 'near', 'nearNote', 'status', 'statusText', 'age',
    'sNow', 'sHeard', 'sHigh', 'sRate', 'unplaced', 'uList', 'uSub']) byId[id] = el('div', id);
  const document = {
    hidden: false, activeElement: null, listeners: {}, documentElement: el('html'),
    getElementById: (id) => byId[id] || null,
    createElement: (t) => el(t),
    addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); },
  };
  const layers = new Set();
  const lf = { tiles: [], markers: [], dots: [], trails: [], views: [], pans: [], fits: [], circles: [], tips: [] };
  const layer = (extra) => Object.assign({ addTo() { layers.add(this); return this; }, remove() { layers.delete(this); } }, extra);
  const map = {
    setView(c, z) { lf.views.push({ c, z }); return map; },
    getBoundsZoom: () => 6.5,
    getZoom: () => 6.5,
    hasLayer: (l) => layers.has(l),
    panTo(c) { lf.pans.push(c); },
    fitBounds(b) { lf.fits.push(b); },
    on(t, f) { (map.handlers = map.handlers || {})[t] = f; return map; },
  };
  const L = {
    map: () => map,
    latLngBounds: (pts) => ({ pts, pad() { return this; } }),
    tileLayer: (url, opts) => { const t = layer({ url, opts }); lf.tiles.push(t); return t; },
    circleMarker: (ll, opts) => { const d = layer({ ll, opts, label: null, bindTooltip(h, o) { this.label = { html: h, opts: o }; return this; }, setStyle(st) { this.opts = Object.assign({}, this.opts, st); return this; } }); lf.dots.push(d); return d; },
    polyline: (pts, opts) => {
      const t = layer({ pts: [], opts, addLatLng(p) { this.pts.push(p); }, getLatLngs() { return this.pts; }, setLatLngs(p) { this.pts = p; }, setStyle(s) { this.lineStyle = s; } });
      lf.trails.push(t);
      return t;
    },
    divIcon: (o) => o,
    circle: (c, opts) => { const s = layer({ c, opts, getBounds() { return { c, r: opts.radius, pad() { return this; } }; } }); lf.circles.push(s); return s; },
    tooltip: (opts) => { const t = layer({ opts, ll: null, html: '', setLatLng(p) { this.ll = p; return this; }, setContent(h) { this.html = h; return this; } }); lf.tips.push(t); return t; },
    marker: (ll, mo) => {
      const elem = el('div');
      const svg = elem.appendChild(el('svg'));
      svg.appendChild(el('path'));
      const mk = layer({
        ll, tip: '', elem, z: 0, icon: mo && mo.icon, tipOpts: null, tipUpdates: 0, tipEl: el('div'),
        getElement: () => (layers.has(mk) ? elem : null),
        bindTooltip(h, to) { this.tipOpts = to; return this; },
        getTooltip() { const m = this; return { options: m.tipOpts, update() { m.tipUpdates++; }, getElement: () => m.tipEl }; },
        setIcon(i) { this.icon = i; return this; },
        on(t, f) { (this.handlers = this.handlers || {})[t] = f; return this; },
        setLatLng(p) { this.ll = p; return this; },
        getLatLng() { return this.ll; },
        setTooltipContent(h) { this.tip = h; return this; },
        setZIndexOffset(z) { this.z = z; return this; },
      });
      lf.markers.push(mk);
      return mk;
    },
  };
  // the browser's location (the test calls a watch's ok or fail) and storage
  const geo = {
    watches: [], cleared: [],
    watchPosition(ok, fail, options) { geo.watches.push({ ok, fail, options }); return geo.watches.length; },
    clearWatch(id) { geo.cleared.push(id); },
  };
  const stored = new Map(o.stored || []);
  const sets = [];
  const reads = [];
  const storage = o.storage === 'broken'
    ? { getItem() { throw new Error('SecurityError'); }, setItem() { throw new Error('SecurityError'); } }
    : { getItem: (k) => { reads.push(k); return stored.has(k) ? stored.get(k) : null; }, setItem: (k, v) => { sets.push([k, String(v)]); stored.set(k, String(v)); } };
  let clock = o.clock || Date.now();
  class PageDate extends Date { static now() { return clock; } }
  const answers = [];
  const asked = [];
  const timeouts = [];
  const intervals = [];
  const inits = [];
  const sandbox = {
    document, L, Date: PageDate, console,
    navigator: o.noGeolocation ? {} : { geolocation: geo },
    fetch: async (u, init) => { asked.push(u); inits.push(init); const a = answers.shift(); if (a instanceof Error) throw a; return a; },
    setTimeout: (f, ms) => { timeouts.push({ f, ms }); return timeouts.length; },
    setInterval: (f, ms) => { intervals.push({ f, ms }); return intervals.length; },
  };
  if (o.storage !== 'missing') sandbox.localStorage = storage;
  const script = PAGE.match(/<script>\n([\s\S]*?)<\/script>/)[1];
  const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
  return {
    byId, document, lf, layers, answers, asked, inits, timeouts, intervals, settle, geo, stored, sets, reads,
    start: async () => { vm.runInNewContext(script, sandbox); await settle(); },
    next: async () => { const t = timeouts.shift(); t.f(); await settle(); },
    advance: (ms) => { clock += ms; },
    now: () => clock,
    click: (id) => { for (const f of byId[id].listeners.click || []) f(); },
    clickMap: () => { map.handlers.click(); },
    rows: () => byId.list.children.map((li) => ({
      name: li.querySelector('.name').textContent, alt: li.querySelector('.alt').textContent,
      what: li.querySelector('.what').textContent, meta: li.querySelector('.meta').innerHTML, cls: li.className,
    })),
  };
}
const answer = (body, serverMs, status) => new Response(typeof body === 'string' ? body : JSON.stringify(body),
  { status: status || 200, headers: { 'Content-Type': 'application/json', Date: new Date(serverMs).toUTCString() } });

test('the page shows the planes it is sent, on the server clock, and says plainly when there are none to show', async () => {
  const page = runPage();
  // this device's clock is an hour fast: the age comes from the server's Date
  let server = page.now() - 3600000;
  page.answers.push(answer({ now: server / 1000 - 1, receiver: 'on', heard: 57, aircraft: [
    { hex: 'c00001', flight: 'TEST12', lat: 46.5, lon: -64.0, alt_baro: 23000, gs: 301.4, track: 87.2, baro_rate: -640, seen_pos: 1.2 },
    { hex: 'a1b2c3', flight: '<img src=x onerror=alert(1)>', lat: 45.0, lon: -63.0, alt_baro: 37000, gs: 450, seen_pos: 6, squawk: '7700',
      info: { reg: 'N123AB', type: '737 8H4', owner: 'Example Air' } },
    { hex: 'c044a9', lat: 46.1122, lon: -64.6786, alt_baro: 'ground', geom_rate: 0, seen_pos: 0.5, emergency: 'nordo' },
    { hex: '~2a0001', lat: 46, lon: -64 },
    { hex: 'abcdef', alt_baro: 9000 },
  ] }, server));
  await page.start();
  assert.deepEqual(page.asked, ['/now.json']);
  // (made inside the page's own context, so compared as plain data)
  assert.deepEqual(JSON.parse(JSON.stringify(page.lf.views[0])), { c: [46.1122, -64.6786], z: 6.5 }, 'centred on YQM at a zoom that shows the Maritimes');
  assert.equal(page.lf.tiles.length, 1);
  assert.equal(page.lf.tiles[0].url, '/tiles/osm/{z}/{x}/{y}.png');
  assert.match(page.lf.tiles[0].opts.attribution, /OpenStreetMap<\/a> contributors/);
  assert.equal(page.byId.status.className, 'status live');
  assert.equal(page.byId.statusText.textContent, 'Live from the receiver');
  assert.equal(page.byId.age.textContent, '· updated just now');
  const rows = page.rows();
  assert.deepEqual(rows.map((r) => r.name), ['<img src=x onerror=alert(1)>', 'TEST12', 'C-GAAA'], 'highest first; a name is text, never markup');
  assert.deepEqual(rows.map((r) => r.alt), ['FL370', 'FL230 ↓', 'On the ground']);
  assert.equal(rows[0].what, 'N123AB · Boeing 737-800 · Example Air');
  assert.equal(rows[1].what, 'C-FAAA · No details for this one yet', 'a Canadian registration from the address when nothing is known');
  assert.equal(rows[2].what, 'No details for this one yet');
  assert.match(rows[0].meta, /450 kt/);
  assert.match(rows[0].meta, /^<span class="badge">7700 emergency<\/span>/);
  assert.match(rows[0].meta, /position 6 s old/);
  assert.match(rows[1].meta, /\d+ km from YQM/);
  assert.match(rows[2].meta, /<span>0 km from YQM<\/span>/);
  assert.match(rows[2].meta, /<span class="chip alert">No radio<\/span>/);
  assert.equal(page.byId.sNow.textContent, '3');
  assert.equal(page.byId.sHeard.textContent, '57');
  assert.equal(page.byId.sHigh.textContent, 'FL370');
  const tip = page.lf.markers.find((m) => /img/.test(m.tip)).tip;
  assert.match(tip, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.doesNotMatch(tip, /<img/);
  assert.equal(page.timeouts.length, 1);
  assert.equal(page.timeouts[0].ms, 3000, 'every 3 s');
  assert.equal(page.byId.empty.hidden, true);

  // two minutes with nothing new: the planes go, and the page says why
  page.advance(125000);
  page.intervals[0].f();
  assert.equal(page.byId.list.children.length, 0);
  assert.equal(page.byId.status.className, 'status bad');
  assert.match(page.byId.statusText.textContent, /^No new data for over 2 minutes/);
  assert.equal(page.byId.age.textContent, '· updated 2 min ago');
  assert.equal(page.byId.empty.hidden, false);

  // the receiver is off: an empty list, said so
  server += 128000;
  page.answers.push(answer({ now: server / 1000, receiver: 'off', heard: 57, aircraft: [] }, server));
  await page.next();
  assert.equal(page.byId.status.className, 'status wait');
  assert.equal(page.byId.statusText.textContent, 'The receiver is off right now (unplugged or stopped).');
  assert.equal(page.byId.sNow.textContent, '0');

  // a list five minutes old is not shown as now
  page.answers.push(answer({ now: server / 1000 - 300, receiver: 'on', aircraft: [{ hex: 'c00001', lat: 46.5, lon: -64.0, seen_pos: 1 }] }, server));
  await page.next();
  assert.equal(page.byId.list.children.length, 0);
  assert.match(page.byId.statusText.textContent, /^No new data for over 2 minutes/);
  assert.equal(page.byId.age.textContent, '· updated 5 min ago');

  // taken down, unreachable, unreadable
  page.answers.push(answer('Not found', server, 404));
  await page.next();
  assert.equal(page.byId.statusText.textContent, 'The map is not publishing right now.');
  assert.equal(page.byId.age.textContent, '');
  assert.equal(page.timeouts.length, 1);
  assert.equal(page.timeouts[0].ms, 60000, 'taken down: asked once a minute, not every 3 s');
  page.answers.push(new TypeError('Failed to fetch'));
  await page.next();
  assert.equal(page.byId.statusText.textContent, 'Cannot reach the map. Trying again…');
  assert.equal(page.timeouts[0].ms, 3000, 'anything but a 404: every 3 s again');
  page.answers.push(answer('{"now": "soon"}', server));
  await page.next();
  assert.equal(page.byId.statusText.textContent, 'The data could not be read. Trying again…');

  // out of view it stops asking; back in view it asks at once
  page.document.hidden = true;
  page.answers.push(answer({ now: server / 1000, receiver: 'on', aircraft: [] }, server));
  await page.next();
  assert.equal(page.timeouts.length, 0, 'nothing more is asked while out of view');
  page.document.hidden = false;
  page.answers.push(answer({ now: server / 1000, receiver: 'on', aircraft: [] }, server));
  for (const f of page.document.listeners.visibilitychange) f();
  await page.settle();
  assert.equal(page.asked.length, 8);
  assert.equal(page.byId.statusText.textContent, 'Live from the receiver');
  assert.equal(page.timeouts.length, 1);
});

test('the page tells a plane nobody knew from one still being looked up', async () => {
  const page = runPage();
  const server = page.now();
  page.answers.push(answer({ now: server / 1000, receiver: 'on', aircraft: [
    { hex: 'abc123', flight: 'TEST34', lat: 46.2, lon: -64.2, alt_baro: 12000, seen_pos: 1, lookup: 'none' },
    { hex: 'abc124', flight: 'TEST35', lat: 46.3, lon: -64.3, alt_baro: 11000, seen_pos: 1 },
    { hex: 'c00002', flight: 'TEST36', lat: 46.4, lon: -64.4, alt_baro: 10000, seen_pos: 1, lookup: 'none' },
  ] }, server));
  await page.start();
  assert.deepEqual(page.rows().map((r) => r.what), [
    'No details found for this one',
    'No details for this one yet',
    'C-FAAB · No details found for this one',
  ]);
});

test('the page and the sender agree on the Canadian registration from the address', NEED_PY, () => {
  const fn = PAGE.slice(PAGE.indexOf('  function canadianMark(hex) {'), PAGE.indexOf('\n  }\n', PAGE.indexOf('  function canadianMark(hex) {')) + 4);
  const mark = new Function("const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'; const isHex = (h) => typeof h === 'string' && /^[0-9a-f]{6}$/.test(h);\n" + fn + '\nreturn canadianMark;')();
  const hexes = [];
  for (let n = 0xBFFFF0; n <= 0xC08960; n += 997) hexes.push(n.toString(16).padStart(6, '0'));
  hexes.push('c00001', 'c044a8', 'c044a9', 'c08950', 'c08951', 'c00000');
  const py = python('print(json.dumps([m.canadian_mark(h) or "" for h in json.loads(sys.argv[2])]))', [JSON.stringify(hexes)]);
  assert.deepEqual(hexes.map(mark), py);
  assert.equal(mark('c00001'), 'C-FAAA');
  assert.equal(mark('c044a9'), 'C-GAAA');
});

// ── the page: paths, signals a minute, squawks, the count without a position ─
// Moncton, 11 December 2026: midnight (the dark map) and noon (the light one)
const NIGHT = Date.UTC(2026, 11, 11, 4, 0, 0);
const NOON = Date.UTC(2026, 11, 11, 16, 0, 0);

test('each plane draws its path while the page is open: a thin line in its altitude colour, 900 points at most, gone with the plane', async () => {
  const page = runPage({ clock: NIGHT });
  const server = page.now();
  const at = (lat, lon, alt, extra) => Object.assign({ hex: 'c00001', flight: 'TEST12', lat, lon, alt_baro: alt, seen_pos: 1 }, extra);
  const send = (aircraft) => page.answers.push(answer({ now: server / 1000, receiver: 'on', aircraft }, server));
  send([at(46.0, -64.0, 23000)]);
  await page.start();
  for (const [lat, lon] of [[46.01, -64.01], [46.01, -64.01], [46.02, -64.02]]) {
    send([at(lat, lon, 23000)]);
    await page.next();
  }
  assert.equal(page.lf.trails.length, 1, 'one line for the plane');
  const trail = page.lf.trails[0];
  assert.deepEqual(JSON.parse(JSON.stringify(trail.pts)), [[46.0, -64.0], [46.01, -64.01], [46.02, -64.02]], 'a point for each new position, none for one heard again');
  assert.ok(page.layers.has(trail), 'on the map');
  assert.ok(trail.opts.weight <= 2 && trail.opts.interactive === false, 'thin, and never in the way of a click');
  assert.equal(trail.lineStyle.color, '#63d98f', 'the colour of 23,000 ft');
  send([at(46.03, -64.03, 35000)]);
  await page.next();
  assert.equal(trail.lineStyle.color, '#5cb3ff', 'the colour follows the altitude');
  // a long flight: the last 900 points
  for (let i = 1; i <= 905; i++) {
    send([at(46.03 + i / 1000, -64.03, 35000)]);
    await page.next();
  }
  assert.equal(trail.pts.length, 900);
  assert.deepEqual(JSON.parse(JSON.stringify(trail.pts[899])), [46.03 + 905 / 1000, -64.03], 'the newest kept');
  assert.deepEqual(JSON.parse(JSON.stringify(trail.pts[0])), [46.03 + 6 / 1000, -64.03], 'the oldest dropped');
  // the plane leaves the list: its line goes with it, and another plane has its own
  send([at(45.5, -63.5, 10000, { hex: 'c00002', flight: 'TEST34' })]);
  await page.next();
  assert.equal(page.layers.has(trail), false, 'its line is gone');
  assert.equal(page.lf.trails.length, 2);
  assert.ok(page.layers.has(page.lf.trails[1]));
  // and when the data is old, every line goes with every plane
  page.advance(125000);
  page.intervals[0].f();
  assert.equal(page.layers.has(page.lf.trails[1]), false);
});

test('signals a minute: the number the receiver computer sends, shown only while the data is live; a message counter is never turned into one', async () => {
  const page = runPage();
  let t = page.now();  // the receiver clock and the server clock, in ms
  const send = (extra) => page.answers.push(answer(Object.assign({ now: t / 1000, receiver: 'on', aircraft: [] }, extra), t));
  const rate = () => page.byId.sRate.textContent;
  send({ messages: 100000 });
  await page.start();
  assert.equal(rate(), '–', 'no rate sent: none shown');
  for (const messages of [100300, 101200, 107800]) {
    t += 12000; send({ messages }); await page.next();
    assert.equal(rate(), '–', 'a counter in the list is never worked into a rate on the page');
  }
  t += 3000; send({ rate: 2400 }); await page.next();
  assert.equal(rate(), '2,400');
  t += 3000; send({ rate: 2400, messages: 999999 }); await page.next();
  assert.equal(rate(), '2,400', 'as sent, whatever else the list holds');
  for (const [extra, want] of [[{ rate: 0 }, '0'], [{ rate: 12345.6 }, '12,346'], [{ rate: '2400' }, '–'], [{ rate: -100 }, '–'],
    [{ rate: null }, '–'], [{}, '–'], [{ rate: 2400, receiver: 'off' }, '–']]) {
    t += 3000; send(extra); await page.next();
    assert.equal(rate(), want, JSON.stringify(extra));
  }
  t += 3000; send({ rate: 2400 }); await page.next();
  assert.equal(rate(), '2,400');
  // data two minutes old is not now
  page.advance(125000);
  page.intervals[0].f();
  assert.equal(rate(), '–');
  // and the page reads no counter at all
  const code = PAGE.match(/<script>\n([\s\S]*?)<\/script>/)[1];
  assert.doesNotMatch(code, /\.messages\b|messages\]/);
});

test('a squawk shows in its row; 7500, 7600 and 7700 get a red badge, go first, and get a red ring on the map', async () => {
  const page = runPage();
  const server = page.now();
  const plane = (hex, alt, squawk, extra) => Object.assign({ hex, flight: 'T' + hex.slice(-3), lat: 46.2, lon: -64.2, alt_baro: alt, seen_pos: 1 },
    squawk === undefined ? {} : { squawk }, extra);
  page.answers.push(answer({ now: server / 1000, receiver: 'on', aircraft: [
    plane('c00010', 30000, '7103'),
    plane('c00011', 2000, '7700'),
    plane('c00012', 1000, '7600'),
    plane('c00013', 500, '7500'),
    plane('c00014', 25000, '7A00'),
    plane('c00015', 20000, 7700),
    plane('c00016', 15000, '7700\n'),
    plane('c00017', 12000, '1200', { emergency: 'lifeguard' }),
    plane('c00018', 11000, undefined, { emergency: 'constructor' }),
  ] }, server));
  await page.start();
  const rows = page.rows();
  assert.deepEqual(rows.map((r) => r.name), ['T011', 'T012', 'T013', 'T010', 'T014', 'T015', 'T016', 'T017', 'T018'],
    'the emergencies first (the highest first among them), then the rest, highest first');
  assert.match(rows[0].meta, /^<span class="badge">7700 emergency<\/span>/);
  assert.match(rows[1].meta, /^<span class="badge">7600 radio failure<\/span>/);
  assert.match(rows[2].meta, /^<span class="badge">7500 hijack<\/span>/);
  for (const r of rows.slice(0, 3)) {
    assert.match(r.cls, /\balert\b/, r.name);
    assert.doesNotMatch(r.meta, /squawk/, r.name + ': the badge says the code, once');
  }
  for (const r of rows.slice(3)) {
    assert.doesNotMatch(r.cls, /\balert\b/, r.name);
    assert.doesNotMatch(r.meta, /badge/, r.name);
  }
  assert.match(rows[3].meta, /<span>squawk 7103<\/span>/);
  for (const r of rows.slice(4, 7)) assert.doesNotMatch(r.meta, /squawk/, r.name + ': not four octal digits, not shown');
  assert.match(rows[7].meta, /<span>squawk 1200<\/span><span class="chip alert">Medical flight<\/span>/);
  assert.doesNotMatch(rows[8].meta, /chip|function/, 'a state the page does not know is not shown');
  // the map: a red ring and the badge in the tag, above the other planes
  const mk = (name) => page.lf.markers.find((m) => m.tip.startsWith('<b>' + name + '</b>'));
  for (const [name, text] of [['T011', '7700 emergency'], ['T012', '7600 radio failure'], ['T013', '7500 hijack']]) {
    assert.match(mk(name).elem.className, /\balert\b/, name);
    assert.equal(mk(name).z, 1000, name);
    assert.ok(mk(name).tip.endsWith('<em>' + text + '</em>'), name);
  }
  for (const name of ['T010', 'T014', 'T015', 'T016', 'T017', 'T018']) {
    assert.doesNotMatch(mk(name).elem.className, /\balert\b/, name);
    assert.equal(mk(name).z, 0, name);
    assert.doesNotMatch(mk(name).tip, /<em>/, name);
  }
  // the squawk changes back: the marks go, and the usual order returns
  page.answers.push(answer({ now: server / 1000 + 3, receiver: 'on', aircraft: [plane('c00011', 2000, '7103'), plane('c00010', 30000, '7103')] }, server + 3000));
  await page.next();
  assert.deepEqual(page.rows().map((r) => r.name), ['T010', 'T011']);
  assert.doesNotMatch(page.rows()[1].cls, /alert/);
  assert.match(page.rows()[1].meta, /<span>squawk 7103<\/span>/);
  assert.doesNotMatch(mk('T011').elem.className, /alert/);
  assert.equal(mk('T011').z, 0);
  assert.doesNotMatch(mk('T011').tip, /<em>/);
});

test('the planes heard without a position are counted under the list, as a number only', async () => {
  const page = runPage();
  let server = page.now();
  const one = [{ hex: 'c00001', flight: 'TEST12', lat: 46.2, lon: -64.2, alt_baro: 23000, seen_pos: 1 }];
  const send = (extra, aircraft) => page.answers.push(answer(Object.assign({ now: server / 1000, receiver: 'on', aircraft }, extra), server));
  send({ nopos: 3 }, one);
  await page.start();
  assert.equal(page.byId.nopos.hidden, false);
  assert.equal(page.byId.nopos.textContent, '+ 3 heard without a position');
  for (const [extra, aircraft, want] of [
    [{ nopos: 1 }, one, '+ 1 heard without a position'],
    [{ nopos: 1234 }, one, '+ 1,234 heard without a position'],
    [{ nopos: 3 }, [], '3 planes heard without a position'],
    [{ nopos: 1 }, [], '1 plane heard without a position'],
    [{ nopos: 0 }, one, null],
    [{}, one, null],
    [{ nopos: '3' }, one, null],
    [{ nopos: -2 }, one, null],
    [{ nopos: 3, receiver: 'off' }, [], null],
  ]) {
    server += 3000;
    send(extra, aircraft);
    await page.next();
    const label = JSON.stringify(extra) + ', ' + aircraft.length + ' on the map';
    assert.equal(page.byId.nopos.hidden, want === null, label);
    assert.equal(page.byId.nopos.textContent, want === null ? '' : want, label);
  }
  // when the data gets old, it goes with the planes
  server += 3000;
  send({ nopos: 3 }, one);
  await page.next();
  assert.equal(page.byId.nopos.hidden, false);
  page.advance(125000);
  page.intervals[0].f();
  assert.equal(page.byId.nopos.hidden, true);
  assert.equal(page.byId.sNow.textContent, '0');
});

test('the private view: under the list for the private link only; a tap draws a dashed circle around the airport, said to be an estimate', async () => {
  const page = runPage();
  let server = page.now();
  const one = [{ hex: 'c00001', flight: 'TEST12', lat: 46.2, lon: -64.2, alt_baro: 23000, seen_pos: 1 }];
  const U = [
    { hex: 'c039a0', alt_baro: 5600, squawk: '5153', seen: 1, within: 20, info: { reg: 'C-FVVJ', type: 'Diamond DA 20-C1', owner: '' } },
    { hex: 'c0007f', flight: 'ACA123', alt_baro: 31000, seen: 12, lookup: 'none' },
    { hex: 'c0abcd', alt_baro: 9000, squawk: '7700', seen: 2, within: 125 },
    { hex: 'c0abce', alt_baro: 4000, emergency: 'lifeguard', seen: 3, within: 125 },
  ];
  const send = (extra) => page.answers.push(answer(Object.assign({ now: server / 1000, receiver: 'on', aircraft: one, nopos: 3 }, extra), server));
  const rows = () => page.byId.uList.children.map((li) => ({
    name: li.querySelector('.name').textContent, alt: li.querySelector('.alt').textContent,
    what: li.querySelector('.what').textContent, meta: li.querySelector('.meta').innerHTML, cls: li.className,
  }));
  const tap = (i) => { for (const f of page.byId.uList.children[i].listeners.click) f(); };
  const drawn = () => page.lf.circles.filter((c) => page.layers.has(c));
  // anybody: hidden, the count under the list as before
  send({});
  await page.start();
  assert.equal(page.byId.unplaced.hidden, true);
  assert.equal(page.byId.nopos.hidden, false);
  // a list without "me" opens nothing
  server += 3000;
  send({ unplaced: U });
  await page.next();
  assert.equal(page.byId.unplaced.hidden, true);
  assert.equal(page.byId.uList.children.length, 0);
  // the private link, before the receiver computer sent them: the section, instead of the count
  server += 3000;
  send({ me: true });
  await page.next();
  assert.equal(page.byId.unplaced.hidden, false);
  assert.equal(page.byId.nopos.hidden, true);
  assert.equal(page.byId.uSub.textContent, 'Waiting for the receiver…');
  // with them, in the order sent
  server += 3000;
  send({ me: true, unplaced: U });
  await page.next();
  assert.match(page.byId.uSub.textContent, /^Only you see this\. Tap one for the circle it is most likely in: an estimate from how loud it is\.$/);
  assert.deepEqual(rows().map((r) => [r.name, r.alt, r.what, r.meta]), [
    ['C-FVVJ', '5,600 ft', 'Diamond DA 20-C1', '<span>within about 20 km of YQM (estimate)</span><span>squawk 5153</span>'],
    ['ACA123', 'FL310', 'C-FAEW · No details found for this one', '<span>too few planes heard yet to estimate</span><span>heard 12 s ago</span>'],
    ['C0ABCD', '9,000 ft', 'No details for this one yet', '<span class="badge">7700 emergency</span><span>within about 125 km of YQM (estimate)</span>'],
    ['C0ABCE', '4,000 ft', 'No details for this one yet', '<span>within about 125 km of YQM (estimate)</span><span class="chip alert">Medical flight</span>'],
  ]);
  assert.match(rows()[2].cls, /\balert\b/);
  assert.match(rows()[3].cls, /\balert\b/);
  // a row with keyboard focus keeps it when the list is put in a new order
  let focusedAgain = 0;
  const kept = page.byId.uList.children[1];
  kept.focus = () => { focusedAgain += 1; };
  page.document.activeElement = kept;
  server += 3000;
  send({ me: true, unplaced: [U[1], U[0], U[2], U[3]] });
  await page.next();
  assert.deepEqual(rows().map((r) => r.name), ['ACA123', 'C-FVVJ', 'C0ABCD', 'C0ABCE']);
  assert.equal(focusedAgain, 1);
  page.document.activeElement = null;
  server += 3000;
  send({ me: true, unplaced: U });
  await page.next();
  assert.equal(drawn().length, 0, 'nothing drawn before a tap');
  // a tap: a dashed circle around Moncton airport, the whole of it in view, with a label that says estimate
  tap(0);
  assert.equal(drawn().length, 1);
  const c = drawn()[0];
  assert.deepEqual([...c.c], [46.1122, -64.6786]);
  assert.equal(c.opts.radius, 20000);
  assert.equal(c.opts.dashArray, '6 6');
  assert.equal(c.opts.interactive, false);
  assert.equal(page.lf.fits.length, 1);
  const tip = page.lf.tips.find((t) => page.layers.has(t));
  assert.match(tip.html, /^<b>C-FVVJ · position not known<\/b><span>An estimate, from how loud it is: most likely somewhere in this circle, within about 20 km of YQM\.<\/span>$/);
  assert.ok(Math.abs(tip.ll[0] - (46.1122 + 20 / 111.2)) < 1e-9 && tip.ll[1] === -64.6786, 'on the top edge of the circle');
  assert.match(rows()[0].cls, /\bsel\b/);
  // the next list keeps it, at the size it is sent
  server += 3000;
  send({ me: true, unplaced: [Object.assign({}, U[0], { within: 25 }), U[1]] });
  await page.next();
  assert.equal(drawn().length, 1);
  assert.equal(drawn()[0].opts.radius, 25000);
  assert.equal(page.lf.fits.length, 1, 'the map is not moved again by itself');
  // tapped again: gone
  tap(0);
  assert.equal(drawn().length, 0);
  assert.equal(page.lf.tips.filter((t) => page.layers.has(t)).length, 0);
  // no estimate: no circle
  tap(1);
  assert.equal(drawn().length, 0);
  // the plane picked is heard no more: its circle goes with it
  tap(0);
  assert.equal(drawn().length, 1);
  server += 3000;
  send({ me: true, unplaced: [U[1]] });
  await page.next();
  assert.deepEqual(rows().map((r) => r.name), ['ACA123']);
  assert.equal(drawn().length, 0);
  // the private view ends (a newer link): hidden and emptied, the count back
  server += 3000;
  send({});
  await page.next();
  assert.equal(page.byId.unplaced.hidden, true);
  assert.equal(page.byId.uList.children.length, 0);
  assert.equal(page.byId.nopos.hidden, false);
  // every circle ever drawn was around the airport
  assert.ok(page.lf.circles.every((x) => x.c[0] === 46.1122 && x.c[1] === -64.6786));
});

// ── Near me ─────────────────────────────────────────────────────────────────
// A viewer at a spot no plane, airport or view shares, so its digits can be
// looked for in everything the page sends, keeps and draws. Its square (0.05
// degrees on a side) runs from 46.30 to 46.35 north and from 64.60 to 64.55
// west; the page measures from the middle of it, SQ, and never from ME.
const ME = { latitude: 46.31234, longitude: -64.56789, accuracy: 900 };
const SQ = [46.325, -64.575];
const AROUND = (hex, flight, alt, dlat, dlon) => ({ hex, flight, lat: SQ[0] + dlat, lon: SQ[1] + (dlon || 0), alt_baro: alt, seen_pos: 1 });
const UNAVAILABLE = 'Your location is not available, so distances stay from Moncton airport.';
const SCREENSHOT = 'Rough distances from where you are. Turn this off before you share a screenshot.';
const BAND_TEXTS = ['under 10 km', '10–25 km', '25–50 km', '50–100 km', 'over 100 km'];
const whereOf = (r) => r.meta.match(/<span>([^<]* (?:from YQM|from you|of you))<\/span>/)[1];

test('Near me: on a click, bands from the viewer square, the nearest band first and the highest first in it; off again, from YQM', async () => {
  const page = runPage();
  let server = page.now();
  const aircraft = [
    AROUND('c00001', 'HIGH1', 37000, 1, 0.0004),     // 111 km
    AROUND('c00002', 'LOW2', 3000, 0.1, 0.0004),     // 11 km
    AROUND('c00003', 'MID3', 20000, -0.5, 0.0004),   // 56 km
    AROUND('c00004', 'NEAR4', 9000, 0.05, 0.0004),   // 5.6 km
    AROUND('c00005', 'NEAR5', 12000, -0.07, 0.0004), // 7.8 km
  ];
  page.answers.push(answer({ now: server / 1000, receiver: 'on', aircraft }, server));
  await page.start();
  const names = () => page.rows().map((r) => r.name);
  const where = () => page.rows().map(whereOf);
  const fromYqm = () => where().every((w) => / km from YQM$/.test(w));
  assert.deepEqual(names(), ['HIGH1', 'MID3', 'NEAR5', 'NEAR4', 'LOW2'], 'highest first');
  assert.ok(fromYqm());
  assert.equal(page.byId.near.textContent, 'Near me');
  assert.equal(page.byId.near.getAttribute('aria-pressed'), 'false');
  assert.equal(page.byId.nearNote.hidden, true);
  assert.equal(page.geo.watches.length, 0, 'nothing is asked before a click');

  page.click('near');
  assert.equal(page.geo.watches.length, 1);
  const w = page.geo.watches[0];
  assert.equal(w.options.enableHighAccuracy, false, 'a rough location is enough');
  assert.equal(w.options.maximumAge, 60000, 'a reading up to a minute old will do');
  assert.equal(page.byId.near.textContent, 'Finding you…');
  assert.equal(page.byId.near.getAttribute('aria-pressed'), 'true');
  assert.ok(fromYqm(), 'from YQM until the location comes');
  assert.equal(page.byId.nearNote.hidden, true);

  w.ok({ coords: ME, timestamp: 1 });
  assert.equal(page.byId.near.textContent, 'Near me: on');
  assert.deepEqual(names(), ['NEAR5', 'NEAR4', 'LOW2', 'MID3', 'HIGH1'],
    'the nearest band first; in a band the highest first, so NEAR5 (7.8 km) goes before NEAR4 (5.6 km)');
  assert.deepEqual(where(), ['under 10 km from you', 'under 10 km from you', '10–25 km from you', '50–100 km from you', 'over 100 km from you']);
  // while it is on, one line next to the button says what a screenshot carries
  assert.equal(page.byId.nearNote.hidden, false);
  assert.equal(page.byId.nearNote.textContent, SCREENSHOT);
  // the next list keeps it; a reading elsewhere in the same square changes nothing
  server += 3000;
  page.answers.push(answer({ now: server / 1000, receiver: 'on', aircraft }, server));
  await page.next();
  const before = JSON.stringify(page.rows());
  w.ok({ coords: { latitude: ME.latitude + 0.02, longitude: ME.longitude - 0.02, accuracy: 900 } });
  assert.equal(JSON.stringify(page.rows()), before, 'the same square: the same rows');
  // well into another square, 0.6 degrees north: its middle is at 46.925
  w.ok({ coords: { latitude: ME.latitude + 0.6, longitude: ME.longitude, accuracy: 900 } });
  assert.deepEqual(names(), ['HIGH1', 'NEAR5', 'NEAR4', 'LOW2', 'MID3']);
  assert.deepEqual(where(), ['25–50 km from you', '50–100 km from you', '50–100 km from you', '50–100 km from you', 'over 100 km from you']);
  // an emergency still goes first
  server += 3000;
  page.answers.push(answer({ now: server / 1000, receiver: 'on', aircraft: aircraft.concat([Object.assign(AROUND('c00006', 'FAR6', 9000, -3, 0.0004), { squawk: '7700' })]) }, server));
  await page.next();
  assert.deepEqual(names(), ['FAR6', 'HIGH1', 'NEAR5', 'NEAR4', 'LOW2', 'MID3']);

  // off: from YQM again, in the usual order, the watch stopped, the line gone
  page.click('near');
  assert.deepEqual(page.geo.cleared, [1]);
  assert.deepEqual(names(), ['FAR6', 'HIGH1', 'MID3', 'NEAR5', 'NEAR4', 'LOW2']);
  assert.ok(fromYqm());
  assert.equal(page.byId.near.textContent, 'Near me');
  assert.equal(page.byId.near.getAttribute('aria-pressed'), 'false');
  assert.equal(page.byId.nearNote.hidden, true);
  // a reading that still comes in is not used
  w.ok({ coords: ME });
  assert.ok(fromYqm());
  assert.equal(page.byId.near.textContent, 'Near me');
  // a click while it is still finding the viewer turns it off again
  page.click('near');
  page.click('near');
  assert.deepEqual(page.geo.cleared, [1, 2]);
  assert.equal(page.byId.near.textContent, 'Near me');
  assert.deepEqual(page.sets, [], 'nothing kept');
});

test('Near me: a screenshot shows no more than the square: from anywhere in it, the same rows in the same order, with no direction', async () => {
  // 40 planes within about 150 km, placed by a fixed sequence
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const aircraft = [];
  const alt = {};
  for (let i = 0; i < 40; i++) {
    const d = 1.35 * Math.sqrt(rnd());
    const b = 2 * Math.PI * rnd();
    const a = AROUND('c1' + String(i).padStart(4, '0'), 'P' + i, 1000 + Math.floor(rnd() * 39) * 1000, d * Math.cos(b), d * Math.sin(b) / 0.69);
    alt[a.flight] = a.alt_baro;
    aircraft.push(a);
  }
  const screenshot = async (latitude, longitude) => {
    const page = runPage();
    page.answers.push(answer({ now: page.now() / 1000, receiver: 'on', aircraft }, page.now()));
    await page.start();
    page.click('near');
    page.geo.watches[0].ok({ coords: { latitude, longitude, accuracy: 50 } });
    assert.equal(page.byId.near.textContent, 'Near me: on');
    return page.rows().map((r) => [r.name, r.alt, r.what, r.meta].join(' | '));
  };
  // the corners, the middle of each edge, the middle, and ME: all in the one square
  const spots = [[46.3005, -64.5995], [46.3005, -64.5505], [46.3495, -64.5995], [46.3495, -64.5505],
    [46.3005, -64.575], [46.3495, -64.575], [46.325, -64.5995], [46.325, -64.5505], [46.325, -64.575], [ME.latitude, ME.longitude]];
  const first = await screenshot(...spots[0]);
  for (const s of spots.slice(1)) assert.deepEqual(await screenshot(...s), first, String(s));
  // what it shows: a band each, no direction, the nearest band first and the highest first in a band
  const rows = first.map((row) => row.split(' | '));
  const bands = rows.map((r) => BAND_TEXTS.indexOf(r[3].match(/<span>([^<]*) from you<\/span>/)[1]));
  assert.ok(bands.every((b) => b >= 0), 'every distance is one of the bands');
  assert.ok(new Set(bands).size >= 4, 'the planes fall in several bands');
  for (const r of rows) assert.doesNotMatch(r[3], /\b(?:N|NE|E|SE|S|SW|W|NW) of you|of you|<span>\d[\d,]* km from you/, r[0] + ': no direction, no exact distance');
  for (let i = 1; i < rows.length; i++) {
    assert.ok(bands[i] >= bands[i - 1], 'nearest band first: ' + rows[i][0]);
    if (bands[i] === bands[i - 1]) assert.ok(alt[rows[i][0]] <= alt[rows[i - 1][0]], 'the highest first in a band: ' + rows[i][0]);
  }
});

test('Near me: readings that waver across the edge of a square do not move it; one well into the next square does', async () => {
  // a plane 9.5 km south of the middle of the viewer square: under 10 km from
  // it, and 15 km from the middle of the square north of it
  const page = runPage();
  page.answers.push(answer({ now: page.now() / 1000, receiver: 'on', aircraft: [AROUND('c00001', 'TEST12', 23000, -0.085, 0.0004)] }, page.now()));
  await page.start();
  page.click('near');
  const w = page.geo.watches[0];
  const at = (latitude) => { w.ok({ coords: { latitude, longitude: ME.longitude, accuracy: 50 } }); return whereOf(page.rows()[0]); };
  assert.equal(at(46.3499), 'under 10 km from you', 'just inside the top edge');
  for (const lat of [46.3501, 46.3499, 46.3520, 46.3349, 46.3599]) {
    assert.equal(at(lat), 'under 10 km from you', lat + ': across the edge and back, up to 1 km past it, it stays');
  }
  assert.equal(at(46.3610), '10–25 km from you', 'well into the next square: it moves');
  assert.equal(at(46.3401), '10–25 km from you', 'back across the edge by less than the margin: it stays');
  assert.equal(at(46.3380), 'under 10 km from you', 'well back: it moves back');
});

test('Near me: refused or with no location, it says so in one line and stays off; after a fix, only a refusal ends it', async () => {
  const listOf = (page) => page.answers.push(answer({ now: page.now() / 1000, receiver: 'on', aircraft: [AROUND('c00001', 'TEST12', 23000, 0.1, 0.0004)] }, page.now()));
  for (const code of [1, 2, 3]) {
    const page = runPage();
    listOf(page);
    await page.start();
    page.click('near');
    page.geo.watches[0].fail({ code, message: 'no' });
    const label = 'error code ' + code;
    assert.equal(page.byId.nearNote.hidden, false, label);
    assert.equal(page.byId.nearNote.textContent, UNAVAILABLE, label);
    assert.equal(page.byId.near.textContent, 'Near me', label);
    assert.equal(page.byId.near.getAttribute('aria-pressed'), 'false', label);
    assert.deepEqual(page.geo.cleared, [1], label + ': the watch stopped');
    assert.match(page.rows()[0].meta, / km from YQM</, label);
    assert.deepEqual(page.sets, [], label + ': nothing kept');
    // a click asks again, and the line goes
    page.click('near');
    assert.equal(page.geo.watches.length, 2, label);
    assert.equal(page.byId.nearNote.hidden, true, label);
    assert.equal(page.byId.nearNote.textContent, '', label);
  }
  // a browser with no location at all
  const none = runPage({ noGeolocation: true });
  listOf(none);
  await none.start();
  none.click('near');
  assert.equal(none.byId.nearNote.hidden, false);
  assert.equal(none.byId.nearNote.textContent, UNAVAILABLE);
  assert.equal(none.byId.near.textContent, 'Near me');
  assert.match(none.rows()[0].meta, / km from YQM</);
  // after a first fix: a slow or missing reading keeps the last one, a refusal ends it
  const on = runPage();
  listOf(on);
  await on.start();
  on.click('near');
  on.geo.watches[0].ok({ coords: ME });
  on.geo.watches[0].fail({ code: 3, message: 'timeout' });
  on.geo.watches[0].fail({ code: 2, message: 'unavailable' });
  assert.equal(on.byId.near.textContent, 'Near me: on');
  assert.match(on.rows()[0].meta, /<span>10–25 km from you<\/span>/);
  assert.equal(on.byId.nearNote.textContent, SCREENSHOT);
  on.geo.watches[0].fail({ code: 1, message: 'denied' });
  assert.equal(on.byId.near.textContent, 'Near me');
  assert.equal(on.byId.nearNote.textContent, UNAVAILABLE);
  assert.match(on.rows()[0].meta, / km from YQM</);
  assert.deepEqual(on.sets, []);
});

test('Near me: a reading rougher than 3 km is not used: before a good one it says so and goes off; after one, the last good one stays', async () => {
  const ROUGH = 'Your device’s location is too rough (over 3 km), so distances stay from Moncton airport.';
  const start = async () => {
    const page = runPage();
    page.answers.push(answer({ now: page.now() / 1000, receiver: 'on', aircraft: [AROUND('c00001', 'TEST12', 23000, 0.1, 0.0004)] }, page.now()));
    await page.start();
    page.click('near');
    return page;
  };
  // rougher than 3 km, or saying nothing of it (a desktop placed by its internet address)
  for (const accuracy of [3001, 25000, undefined, null, NaN, -1, '50']) {
    const page = await start();
    page.geo.watches[0].ok({ coords: { latitude: ME.latitude, longitude: ME.longitude, accuracy } });
    const label = 'accuracy ' + String(accuracy);
    assert.equal(page.byId.near.textContent, 'Near me', label);
    assert.equal(page.byId.near.getAttribute('aria-pressed'), 'false', label);
    assert.equal(page.byId.nearNote.hidden, false, label);
    assert.equal(page.byId.nearNote.textContent, ROUGH, label);
    assert.deepEqual(page.geo.cleared, [1], label + ': the watch stopped');
    assert.match(page.rows()[0].meta, / km from YQM</, label);
    // a click asks again, and the line goes
    page.click('near');
    assert.equal(page.geo.watches.length, 2, label);
    assert.equal(page.byId.nearNote.hidden, true, label);
  }
  // 3 km or better is used
  for (const accuracy of [0, 65, 2999, 3000]) {
    const page = await start();
    page.geo.watches[0].ok({ coords: { latitude: ME.latitude, longitude: ME.longitude, accuracy } });
    assert.equal(page.byId.near.textContent, 'Near me: on', 'accuracy ' + accuracy);
    assert.match(page.rows()[0].meta, /<span>10–25 km from you<\/span>/);
  }
  // after a good one: a rough one, even far away, keeps the last good square; a good one moves it
  const page = await start();
  const w = page.geo.watches[0];
  w.ok({ coords: ME });
  w.ok({ coords: { latitude: ME.latitude + 0.6, longitude: ME.longitude, accuracy: 20000 } });
  assert.equal(page.byId.near.textContent, 'Near me: on');
  assert.match(page.rows()[0].meta, /<span>10–25 km from you<\/span>/);
  assert.equal(page.byId.nearNote.textContent, SCREENSHOT);
  w.ok({ coords: { latitude: ME.latitude + 0.6, longitude: ME.longitude, accuracy: 100 } });
  assert.match(page.rows()[0].meta, /<span>50–100 km from you<\/span>/);
});

test('Near me: nothing is remembered: it starts off on every visit, whatever the storage holds, and never reads or writes it', async () => {
  const start = async (opts) => {
    const page = runPage(opts);
    page.answers.push(answer({ now: page.now() / 1000, receiver: 'on', aircraft: [AROUND('c00001', 'TEST12', 23000, 0.1, 0.0004)] }, page.now()));
    await page.start();
    return page;
  };
  for (const stored of [[['planes-near-me', 'on']], [['planes-near-me', 'off']], []]) {
    const page = await start({ stored });
    const label = JSON.stringify(stored);
    assert.equal(page.geo.watches.length, 0, label + ': never asked without a click');
    assert.equal(page.byId.near.textContent, 'Near me', label);
    page.click('near');
    page.geo.watches[0].ok({ coords: ME });
    assert.equal(page.byId.near.textContent, 'Near me: on', label);
    page.click('near');
    assert.equal(page.byId.near.textContent, 'Near me', label);
    assert.deepEqual(page.reads, [], label + ': nothing read');
    assert.deepEqual(page.sets, [], label + ': nothing written');
  }
  // storage that throws, or none at all (a private window): the same
  for (const storage of ['broken', 'missing']) {
    const page = await start({ storage });
    page.click('near');
    page.geo.watches[0].ok({ coords: ME });
    assert.equal(page.byId.near.textContent, 'Near me: on', storage);
    page.click('near');
    assert.equal(page.byId.near.textContent, 'Near me', storage);
  }
});

test('Near me: the viewer location is never sent, kept, drawn or used to move the map', async () => {
  const page = runPage();
  let server = page.now();
  const aircraft = [AROUND('c00001', 'HIGH1', 37000, 1, 0.0004), AROUND('c00002', 'LOW2', 3000, 0.1, 0.0004), AROUND('c00003', 'MID3', 20000, -0.5, 0.0004)];
  const send = () => page.answers.push(answer({ now: server / 1000, receiver: 'on', rate: 2400, nopos: 2, aircraft }, server));
  send();
  await page.start();
  page.click('near');
  page.geo.watches[0].ok({ coords: ME });
  for (let i = 0; i < 5; i++) {
    server += 3000;
    send();
    await page.next();
  }
  // everything a viewer can do: pick a plane, show all, off and on again
  page.byId.list.children[0].listeners.click[0]();
  page.click('fit');
  page.click('near');
  page.click('near');
  page.geo.watches[1].ok({ coords: ME });
  server += 3000;
  send();
  await page.next();
  assert.equal(page.byId.near.textContent, 'Near me: on');
  // sent: the one request, with nothing added
  assert.ok(page.asked.length >= 7 && page.asked.every((u) => u === '/now.json'), page.asked.join(' '));
  for (const init of page.inits) assert.deepEqual(Object.keys(init).sort(), ['cache', 'credentials']);
  // kept: nothing at all
  assert.deepEqual(page.sets, []);
  assert.deepEqual(page.reads, []);
  assert.deepEqual([...page.stored.keys()], []);
  // drawn: the planes, their paths and the five airports, and nothing at the viewer or its square
  const drawn = JSON.stringify({
    markers: page.lf.markers.map((m) => [m.ll, m.tip]), dots: page.lf.dots.map((d) => d.ll), trails: page.lf.trails.map((t) => t.pts),
    views: page.lf.views, pans: page.lf.pans, fits: page.lf.fits,
  });
  for (const digits of ['46.3123', '64.5678', '46.325', '64.575']) assert.ok(!drawn.includes(digits), digits + ' is nowhere on the map');
  assert.equal(page.lf.markers.length, 3, 'a marker for each plane, and none more');
  assert.equal(page.lf.dots.length, 5, 'the five airports, and nothing more');
  assert.equal(page.lf.views.length, 1, 'the first view only: the map is never moved to the viewer');
  assert.ok(page.lf.pans.length === 1 && page.lf.fits.length === 1, 'moved only to a plane picked, and to show all');
  // shown: bands only, never the location or the square
  const shown = page.rows().map((r) => r.name + r.alt + r.what + r.meta).join(' ')
    + ['sNow', 'sHeard', 'sHigh', 'sRate', 'nopos', 'near', 'nearNote', 'statusText', 'age'].map((id) => page.byId[id].textContent).join(' ');
  assert.ok(!/46\.3[12]|64\.5[67]/.test(shown), 'the location is never printed');
  assert.match(shown, /10–25 km from you/);
});

test('the map is light from sunrise to sunset at Moncton and dark the rest of the time: planes, scale and marks change over with it', async () => {
  const css = PAGE.match(/<style>([\s\S]*?)<\/style>/)[1];
  assert.match(css, /\n\.leaflet-tile-pane \{ filter: invert\(1\)/, 'night: the street map turned dark');
  const dayTiles = css.match(/\n\.day \.leaflet-tile-pane \{ filter: ([^;]*); \}/);
  assert.ok(dayTiles && !/invert/.test(dayTiles[1]), 'day: the street map in its own colours');
  assert.match(css, /\n\.day #map, \.day \.leaflet-container \{ background: #e9e6df; \}/);
  // the glow of a plane picked or in trouble is never covered by the day shadow
  assert.match(css, /\n\.day \.plane:not\(\.sel\):not\(\.alert\) svg \{/);
  const NIGHT_COLOURS = ['#ff9b4a', '#f5d34f', '#63d98f', '#5cb3ff', '#c39bff', '#7d8a99'];
  const DAY_COLOURS = ['#c9560f', '#9c7a00', '#178a4d', '#2a78d4', '#8b55d9', '#67768a'];
  // each day colour stands out from the light map as a shape should (3:1)
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const lum = (c) => {
    const [r, g, b] = c.map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a, b) => { const [x, y] = [lum(rgb(a)), lum(rgb(b))].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  for (const c of DAY_COLOURS) assert.ok(contrast(c, '#e9e6df') >= 3, c);
  const plane = (alt) => ({ hex: 'c00001', flight: 'TEST12', lat: 46.0, lon: -64.0, alt_baro: alt, seen_pos: 1 });
  const scaleOf = (page) => page.byId.scale.children.map((c) => c.style.background);
  const isDay = (page) => page.document.documentElement.className.split(/\s+/).includes('day');

  // midnight: dark
  let page = runPage({ clock: NIGHT });
  page.answers.push(answer({ now: page.now() / 1000, receiver: 'on', aircraft: [plane(23000)] }, page.now()));
  await page.start();
  assert.equal(isDay(page), false);
  assert.deepEqual(scaleOf(page), NIGHT_COLOURS);
  assert.equal(page.lf.trails[0].lineStyle.color, '#63d98f');
  assert.equal(page.lf.dots[0].opts.color, '#9fb0c2');
  assert.equal(page.lf.dots[0].opts.fillColor, '#0a0f15');

  // noon: light
  page = runPage({ clock: NOON });
  page.answers.push(answer({ now: page.now() / 1000, receiver: 'on', aircraft: [plane(23000)] }, page.now()));
  await page.start();
  assert.equal(isDay(page), true);
  assert.deepEqual(scaleOf(page), DAY_COLOURS);
  assert.equal(page.lf.trails[0].lineStyle.color, '#178a4d');
  assert.equal(page.lf.dots[0].opts.color, '#3d5063');
  assert.equal(page.lf.dots[0].opts.fillColor, '#ffffff');

  // sunset (16:34 that day): looked at once a minute, everything changes over
  page = runPage({ clock: Date.UTC(2026, 11, 11, 20, 28, 0) });
  page.answers.push(answer({ now: page.now() / 1000, receiver: 'on', aircraft: [plane(23000)] }, page.now()));
  await page.start();
  assert.equal(isDay(page), true, '16:28: still day');
  const look = page.intervals[1];
  assert.equal(look.ms, 60000);
  assert.equal(page.intervals[0].ms, 1000, 'the status line keeps its own interval');
  page.advance(4 * 60000);
  look.f();
  assert.equal(isDay(page), true, '16:32: still day');
  page.advance(4 * 60000);
  look.f();
  assert.equal(isDay(page), false, '16:36: night');
  assert.deepEqual(scaleOf(page), NIGHT_COLOURS);
  assert.equal(page.lf.trails[0].lineStyle.color, '#63d98f', 'the plane on the map takes its night colour at once');
  for (const d of page.lf.dots) assert.equal(d.opts.color, '#9fb0c2');
});

test('each plane is drawn at the size of its class: from the category it sends, else from its type, else the middle size', async () => {
  const page = runPage({ clock: NIGHT });
  const at = (hex, extra) => Object.assign({ hex, flight: 'T' + hex.slice(-3), lat: 46.0, lon: -64.0, alt_baro: 20000, seen_pos: 1 }, extra);
  const list = [
    at('c00001', { category: 'A1' }),
    at('c00002', { category: 'A2' }),
    at('c00003', { category: 'A3' }),
    at('c00004', { category: 'A5', track: 90 }),
    at('c00005', { category: 'A7' }),
    at('c00006', { info: { type: '777 300ER' } }),
    at('c00007', { info: { type: 'DHC-8 402' } }),
    at('c00008', { info: { type: 'Airbus A321-211' } }),
    at('c00009', {}),
    at('c0000a', { category: 'A0', info: { type: 'Cessna 172' } }),
    at('c0000b', { category: 'toString' }),
  ];
  page.answers.push(answer({ now: page.now() / 1000, receiver: 'on', aircraft: list }, page.now()));
  await page.start();
  const plain = (v) => JSON.parse(JSON.stringify(v));
  const sizes = page.lf.markers.map((m) => m.icon.iconSize[0]);
  assert.deepEqual(sizes, [20, 26, 32, 38, 22, 38, 26, 32, 28, 28, 28]);
  for (const m of page.lf.markers) {
    const s = m.icon.iconSize[0];
    assert.deepEqual(plain(m.icon.iconSize), [s, s]);
    assert.deepEqual(plain(m.icon.iconAnchor), [s / 2, s / 2], 'the plane sits on its position');
    assert.deepEqual(plain(m.tipOpts.offset), [s / 2 - 1, 0], 'its label just past its wing');
    assert.equal(m.icon.className, 'plane');
  }
  assert.match(page.lf.markers[3].icon.html, /style="transform: rotate\(90deg\)"/, 'drawn on its heading from the start');
  // a plane that sends no category, its type known only later: its size then
  const late = runPage({ clock: NIGHT });
  late.answers.push(answer({ now: late.now() / 1000, receiver: 'on', aircraft: [at('c00001', {})] }, late.now()));
  await late.start();
  const mk = late.lf.markers[0];
  assert.equal(mk.icon.iconSize[0], 28);
  late.answers.push(answer({ now: late.now() / 1000, receiver: 'on', aircraft: [at('c00001', { info: { type: '737 8H4' } })] }, late.now()));
  await late.next();
  assert.equal(late.lf.markers.length, 1, 'the same marker');
  assert.equal(mk.icon.iconSize[0], 32);
  assert.deepEqual(plain(mk.tipOpts.offset), [15, 0]);
  assert.equal(mk.tipUpdates, 1);
  late.answers.push(answer({ now: late.now() / 1000, receiver: 'on', aircraft: [at('c00001', { info: { type: '737 8H4' } })] }, late.now()));
  await late.next();
  assert.equal(mk.tipUpdates, 1, 'nothing redone when the size stays');
});

test('the page fits a 390 px phone, and its alert colours read clearly on its own dark look', () => {
  const css = PAGE.match(/<style>([\s\S]*?)<\/style>/)[1];
  const rule = (sel) => {
    const m = css.match(new RegExp('(?:^|\\n)\\s*' + sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' \\{([^}]*)\\}'));
    assert.ok(m, sel);
    return m[1];
  };
  // four numbers two by two; four across only where the panel is 500 px wide or more
  assert.match(rule('.stats'), /grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  const four = [...css.matchAll(/@media ([^{]+)\{\s*\.stats \{ grid-template-columns: repeat\(4, minmax\(0, 1fr\)\); \}\s*\}/g)];
  assert.equal(four.length, 1);
  assert.ok(Number((four[0][1].match(/min-width: (\d+)px/) || [])[1]) >= 480, four[0][1]);
  // the buttons, the row details and long names wrap rather than push the page sideways
  assert.match(rule('.actions'), /flex-wrap: wrap/);
  assert.match(rule('.meta'), /flex-wrap: wrap/);
  assert.match(rule('.name'), /overflow-wrap: anywhere/);
  assert.match(css, /@media \(max-width: 760px\) \{\n {2}\.app \{ grid-template-columns: 1fr;/, 'one column on a phone');
  assert.match(css, /\.empty, \.nopos, footer \{ padding-left: 16px; padding-right: 16px; \}/);
  const rules = css.replace(/@media [^{]+\{/g, '');
  assert.doesNotMatch(rules, /(?:^|[\s;{])(?:min-)?width: (?:[4-9]\d\d|\d{4,})px/, 'no width of 400 px or more');
  assert.doesNotMatch(rules, /grid-template-columns:[^;]*\b(?:[4-9]\d\d|\d{4,})px/, 'no grid column of 400 px or more');
  // contrast, from the page's own colours (WCAG relative luminance)
  const tokens = Object.fromEntries([...css.match(/:root \{([^}]*)\}/)[1].matchAll(/--(\w+): (#[0-9a-f]{6});/g)].map((m) => [m[1], m[2]]));
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const lum = (c) => {
    const [r, g, b] = c.map((v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const T = (name) => rgb(tokens[name]);
  assert.deepEqual(rgb(tokens.bad), [255, 122, 102], 'the red of the alert row tint below');
  assert.match(rule('.badge'), /background: var\(--bad\); color: var\(--ground\)/);
  assert.match(rule('.leaflet-tooltip.tag em'), /background: var\(--bad\); color: var\(--ground\)/);
  assert.ok(contrast(T('ground'), T('bad')) >= 4.5, 'the badge, in the row and on the map');
  assert.ok(contrast(T('bad'), T('panel')) >= 4.5, 'red words on the panel');
  for (const sel of ['.note', '.nopos']) assert.match(rule(sel), /color: var\(--muted\)/, sel);
  assert.ok(contrast(T('muted'), T('panel')) >= 4.5, 'the Near me line and the line under the list');
  assert.match(rule('#list li.alert'), /background: rgba\(255, 122, 102, 0\.08\); box-shadow: inset 3px 0 0 var\(--bad\)/);
  const tint = T('panel').map((v, i) => v + (T('bad')[i] - v) * 0.08);
  assert.ok(contrast(T('ink'), tint) >= 7 && contrast(T('muted'), tint) >= 4.5, 'the words of an alert row on its tint');
  assert.match(rule('.btn[aria-pressed="true"]'), /color: var\(--select\)/);
  assert.ok(contrast(T('select'), T('raise')) >= 4.5, 'Near me: on');
});

test('the panel leaves the list its rows on a laptop: the explanation folds into "About this map", only the credits always show', () => {
  const footer = PAGE.match(/<footer>([\s\S]*?)<\/footer>/)[1];
  const folded = footer.match(/<details>\s*<summary>About this map<\/summary>([\s\S]*?)<\/details>/);
  assert.ok(folded, 'the explanation is in a details, under "About this map"');
  assert.doesNotMatch(footer, /<details[^>]*\sopen\b/, 'closed until it is asked for');
  // what always shows: the credits line (about 100 px in all, where the
  // three paragraphs took about 300 and left a 730 px window two rows)
  // the text between the tags, for comparing words (split, not a sanitiser)
  const text = (html) => html.split(/<[^>]*>/).join('').replace(/\s+/g, ' ').trim();
  const shown = text(footer.replace(folded[0], ''));
  assert.equal(shown, 'Aircraft details: hexdb.io and Transport Canada’s Canadian Civil Aircraft Register. Routes: VRS standing data (CC0). Map © OpenStreetMap contributors.');
  // what it holds: where the positions come from, the numbers, the badge, and Near me
  const about = text(folded[1]);
  for (const words of ['no MLAT', 'Heard, 24 h', 'Signals/min', '7500, 7600 or 7700', 'Near me', 'never sent, saved or shown on the map',
    'turn it off before you share', 'from the Moncton airport board', 'usual route', 'Business jets, private and military planes get none']) {
    assert.ok(about.includes(words), words);
  }
  // the summary reads as a control: the muted colour (4.5:1 or more on the panel) and a focus ring
  const css = PAGE.match(/<style>([\s\S]*?)<\/style>/)[1];
  assert.match(css, /\nfooter summary \{[^}]*cursor: pointer;[^}]*color: var\(--muted\);/);
  assert.match(css, /\nfooter summary:focus-visible \{ outline: 2px solid var\(--select\);/);
  // the list still takes what is left, and scrolls
  assert.match(css, /\n#list \{[^}]*overflow-y: auto; flex: 1; \}/);
});

// ── routes on the page ────────────────────────────────────────────────────
const ROUTE_AIRPORTS = { YYZ: ['Toronto', 43.68, -79.63], YQM: ['Moncton', 46.11, -64.68], YTZ: ['Toronto City'] };
const rowOf = (page, name) => page.byId.list.children.find((li) => li.querySelector('.name').textContent === name);
const tipOf = (page, name) => page.lf.markers.find((m) => m.tip.startsWith('<b>' + name + '</b>')).tip;

test('routes on the page: a line "Toronto → Moncton" under the name, the codes in its title, a tag for a usual route, the same in the label', async () => {
  const page = runPage();
  let server = page.now();
  const send = (aircraft, airports) => page.answers.push(answer({ now: server / 1000, receiver: 'on', aircraft, airports }, server));
  send([
    { hex: 'c00001', flight: 'ACA648', lat: 46.3, lon: -65.2, alt_baro: 9000, track: 70, seen_pos: 0.5, rt: ['YYZ', 'YQM', 'u'] },
    { hex: 'c00002', flight: 'POE2293', lat: 46.0, lon: -64.3, alt_baro: 5000, track: 250, seen_pos: 0.5, rt: ['YTZ', 'YQM', 'b'] },
    { hex: 'c00003', flight: 'XSS1', lat: 46.1, lon: -64.1, alt_baro: 30000, seen_pos: 0.5, rt: ['ABC', 'YQM', 'u'] },
    { hex: 'c00004', flight: 'BAD1', lat: 46.1, lon: -64.2, alt_baro: 31000, seen_pos: 0.5, rt: ['YYZ', 'YQM', 'x'] },
    { hex: 'c00005', flight: 'BAD2', lat: 46.1, lon: -64.3, alt_baro: 32000, seen_pos: 0.5, rt: '<b>' },
    { hex: 'c00006', flight: 'BAD3', lat: 46.1, lon: -64.4, alt_baro: 33000, seen_pos: 0.5, rt: ['<b>', 'YQM', 'u'] },
    { hex: 'c00007', flight: 'NONE1', lat: 46.1, lon: -64.5, alt_baro: 34000, seen_pos: 0.5 },
    { hex: 'c00008', flight: 'GONE1', lat: 46.1, lon: -64.6, alt_baro: 35000, seen_pos: 0.5, rt: ['YYZ', 'YHZ', 'u'] },
  ], Object.assign({ ABC: ['St. John\'s & "<Co>"', 47.62, -52.75], abc: ['lower case'], XYZ: 'not a place' }, ROUTE_AIRPORTS));
  await page.start();
  assert.match(PAGE, /<span class="alt"><\/span><span class="route"><\/span><span class="what"><\/span>/, 'the second line of a row, as in the private view');
  const route = (name) => rowOf(page, name).querySelector('.route');
  assert.equal(route('ACA648').innerHTML, 'Toronto → Moncton<span class="rtag">usual route</span>');
  assert.equal(route('ACA648').title, 'YYZ → YQM: the usual route of this flight number');
  assert.equal(route('POE2293').innerHTML, 'Toronto City → Moncton', 'from the Moncton board: no tag');
  assert.equal(route('POE2293').title, 'YTZ → YQM: from the Moncton airport board');
  assert.equal(route('XSS1').innerHTML, 'St. John&#39;s &amp; &quot;&lt;Co&gt;&quot; → Moncton<span class="rtag">usual route</span>', 'a city is text, never markup');
  for (const name of ['BAD1', 'BAD2', 'BAD3', 'NONE1']) {
    assert.equal(route(name).innerHTML, '', name);
    assert.equal(route(name).title, '', name);
  }
  assert.equal(route('GONE1').innerHTML, 'Toronto → YHZ<span class="rtag">usual route</span>', 'an airport the list does not name: its code');
  // the label on the map: the same line, once the plane is clicked
  const pickTag = (name) => { page.lf.markers.find((m) => m.tip.startsWith('<b>' + name + '</b>')).handlers.click(); return tipOf(page, name); };
  assert.match(pickTag('ACA648'), /<span>Toronto → Moncton · usual route<\/span>$/);
  assert.match(pickTag('POE2293'), /<span>Toronto City → Moncton<\/span>$/);
  assert.match(pickTag('XSS1'), /<span>St\. John&#39;s &amp; &quot;&lt;Co&gt;&quot; → Moncton · usual route<\/span>/);
  for (const name of ['BAD1', 'NONE1']) assert.doesNotMatch(pickTag(name), /→/, name);
  pickTag('ACA648');
  // the next list: a route that goes, goes from the row and the label
  server += 3000;
  send([{ hex: 'c00001', flight: 'ACA648', lat: 46.3, lon: -65.1, alt_baro: 8500, track: 70, seen_pos: 0.5 }]);
  await page.next();
  assert.equal(route('ACA648').innerHTML, '');
  assert.doesNotMatch(tipOf(page, 'ACA648'), /→/);
  assert.match(tipOf(page, 'ACA648'), /^<b>ACA648<\/b><span>/, 'still clicked: the whole box');
  // with an emergency, the route line before the red badge
  server += 3000;
  send([{ hex: 'c00001', flight: 'ACA648', lat: 46.3, lon: -65.0, alt_baro: 8000, track: 70, seen_pos: 0.5, squawk: '7700', rt: ['YYZ', 'YQM', 'b'] }],
    ROUTE_AIRPORTS);
  await page.next();
  assert.match(tipOf(page, 'ACA648'), /<span>Toronto → Moncton<\/span><em>7700 emergency<\/em>$/);
});

test('labels: every plane has one short line, its flight and its height; the whole box only on the plane clicked and on an emergency; a click on the map closes it', async () => {
  const page = runPage();
  let server = page.now();
  const send = (aircraft) => page.answers.push(answer({ now: server / 1000, receiver: 'on', aircraft, airports: ROUTE_AIRPORTS }, server));
  const A = { hex: 'c00001', flight: 'ACA648', lat: 46.3, lon: -65.2, alt_baro: 9000, gs: 250, track: 70, seen_pos: 0.5, rt: ['YYZ', 'YQM', 'u'] };
  const B = { hex: 'c00002', flight: 'BAW5CA', lat: 47.3, lon: -63.2, alt_baro: 39000, gs: 510, track: 70, seen_pos: 0.5 };
  const C = { hex: 'c00003', flight: 'POE2293', lat: 46.0, lon: -64.3, alt_baro: 'ground', seen_pos: 0.5 };
  const E = { hex: 'c00004', flight: 'JZA8888', lat: 46.5, lon: -64.0, alt_baro: 12000, gs: 300, track: 70, seen_pos: 0.5, squawk: '7700' };
  send([A, B, C, E]);
  await page.start();
  const mk = (name) => page.lf.markers.find((m) => m.tip.startsWith('<b>' + name + '</b>'));
  const mini = (name) => /\bmini\b/.test(mk(name).tipEl.className);
  assert.equal(mk('ACA648').tipOpts.className, 'tag mini', 'short from the start');
  assert.equal(mk('ACA648').tip, '<b>ACA648</b> 9,000 ft');
  assert.equal(mk('BAW5CA').tip, '<b>BAW5CA</b> FL390');
  assert.equal(mk('POE2293').tip, '<b>POE2293</b> On the ground');
  for (const name of ['ACA648', 'BAW5CA', 'POE2293']) {
    assert.ok(mini(name), name);
    assert.doesNotMatch(mk(name).tip, /kt|→|<span>/, name + ': no speed, no route, no box');
  }
  // an emergency: the whole box, red badge and all, with nothing clicked
  assert.match(mk('JZA8888').tip, /^<b>JZA8888<\/b><span>12,000 ft · 300 kt<\/span><em>7700 emergency<\/em>$/);
  assert.ok(!mini('JZA8888'));
  // clicked: the whole box on that plane only
  mk('ACA648').handlers.click();
  assert.equal(mk('ACA648').tip, '<b>ACA648</b><span>9,000 ft · 250 kt</span><span>Toronto → Moncton · usual route</span>');
  assert.ok(!mini('ACA648'));
  assert.ok(mini('BAW5CA') && mini('POE2293'));
  // and it stays open as the plane moves
  server += 3000;
  send([Object.assign({}, A, { lat: 46.31 }), B, C, E]);
  await page.next();
  assert.match(mk('ACA648').tip, /<span>Toronto → Moncton · usual route<\/span>$/);
  // another plane clicked: the first goes back to its short line
  mk('BAW5CA').handlers.click();
  assert.equal(mk('ACA648').tip, '<b>ACA648</b> 9,000 ft');
  assert.ok(mini('ACA648') && !mini('BAW5CA'));
  assert.equal(mk('BAW5CA').tip, '<b>BAW5CA</b><span>FL390 · 510 kt</span>');
  // a click on the map closes it; the emergency keeps its box
  page.clickMap();
  assert.equal(mk('BAW5CA').tip, '<b>BAW5CA</b> FL390');
  assert.ok(mini('BAW5CA'));
  assert.match(mk('JZA8888').tip, /<em>7700 emergency<\/em>$/);
  // a click on the map with nothing picked picks nothing
  page.clickMap();
  for (const name of ['ACA648', 'BAW5CA', 'POE2293']) assert.ok(mini(name), name);
  // a click on its line in the list opens it too
  page.byId.list.children.find((li) => li.querySelector('.name').textContent === 'POE2293').listeners.click[0]();
  assert.ok(!mini('POE2293'));
  assert.match(mk('POE2293').tip, /^<b>POE2293<\/b><span>On the ground<\/span>/);
  assert.match(PAGE, /\.leaflet-tooltip\.tag\.mini \{ background: none; border: none;/, 'the short line has no box');
});

test('heights: under 18,000 ft the page shows alt_qnh when it is sent (the list, the label, the colour and the order); flight levels from alt_baro', async () => {
  const page = runPage();
  let server = page.now();
  const send = (aircraft) => page.answers.push(answer({ now: server / 1000, receiver: 'on', qnh: 993.2, aircraft }, server));
  const at = (hex, flight, alt, qnh, extra) => Object.assign({ hex, flight, lat: 46.2, lon: -64.2, alt_baro: alt, seen_pos: 0.5 },
    qnh === undefined ? {} : { alt_qnh: qnh }, extra || {});
  const A = at('c00001', 'ACA648', 1100, 550, { baro_rate: -700, gs: 140 });
  const B = at('c00002', 'POE2293', 900);
  const C = at('c00003', 'JZA8888', 17975, 18425);
  const D = at('c00004', 'BAW5CA', 37000, 36450);
  const E = at('c00005', 'WJA123', 'ground', 0);
  const F = at('c00006', 'TSC456', 10200, 9650);
  send([A, B, C, D, E, F]);
  await page.start();
  assert.deepEqual(page.rows().map((r) => [r.name, r.alt]), [
    ['BAW5CA', 'FL370'], ['JZA8888', '18,425 ft'], ['TSC456', '9,650 ft'], ['POE2293', '900 ft'], ['ACA648', '550 ft ↓'], ['WJA123', 'On the ground'],
  ], 'highest first by the height shown: ACA648 (1,100 ft by alt_baro) under POE2293; feet under 18,000 ft by alt_baro, never a flight level');
  const mk = (name) => page.lf.markers.find((m) => m.tip.startsWith('<b>' + name + '</b>'));
  assert.equal(mk('ACA648').tip, '<b>ACA648</b> 550 ft');
  assert.equal(mk('BAW5CA').tip, '<b>BAW5CA</b> FL370');
  assert.equal(mk('JZA8888').tip, '<b>JZA8888</b> 18,425 ft');
  assert.equal(mk('WJA123').tip, '<b>WJA123</b> On the ground');
  mk('ACA648').handlers.click();
  assert.equal(mk('ACA648').tip, '<b>ACA648</b><span>550 ft ↓ · 140 kt</span>');
  const fill = (name) => mk(name).elem.querySelector('path').getAttribute('fill');
  assert.equal(fill('TSC456'), fill('ACA648'), 'coloured by 9,650 ft (under 10,000), not by 10,200');
  assert.notEqual(fill('TSC456'), fill('JZA8888'));
  assert.equal(page.byId.sHigh.textContent, 'FL370');
  // without the flight level: the highest by the height shown, in feet
  server += 3000;
  send([A, B, C, E, F]);
  await page.next();
  assert.equal(page.byId.sHigh.textContent, '18,425 ft');
  // and with no alt_qnh, alt_baro as before
  server += 3000;
  send([at('c00001', 'ACA648', 1100, undefined, { baro_rate: -700, gs: 140 })]);
  await page.next();
  assert.deepEqual(page.rows().map((r) => [r.name, r.alt]), [['ACA648', '1,100 ft ↓']]);
  assert.equal(page.byId.sHigh.textContent, '1,100 ft');
});

test('routes in the private view: a plane with no position shows the route the board gave it, with the cities it was sent', async () => {
  const page = runPage();
  const server = page.now();
  page.answers.push(answer({ now: server / 1000, receiver: 'on', me: true, aircraft: [], unplaced: [
    { hex: 'c0aaaa', flight: 'ACA1986', alt_baro: 20000, seen: 2, rt: ['YYZ', 'YQM', 'b'], rtc: ['Toronto', '<Moncton>'] },
    { hex: 'c0aaab', flight: 'POE2293', alt_baro: 12000, seen: 2, rt: ['YTZ', 'YQM', 'b'] },
    { hex: 'c0aaac', flight: 'TEST1', alt_baro: 9000, seen: 2 },
  ] }, server));
  await page.start();
  const li = (hex) => page.byId.uList.children.find((x) => x.dataset.hex === hex);
  assert.equal(li('c0aaaa').querySelector('.route').innerHTML, 'Toronto → &lt;Moncton&gt;');
  assert.equal(li('c0aaab').querySelector('.route').innerHTML, 'YTZ → YQM', 'no cities sent: the codes');
  assert.equal(li('c0aaac').querySelector('.route').innerHTML, '');
  assert.equal(page.lf.trails.filter((t) => t.opts && t.opts.dashArray).length, 0, 'nothing drawn: its position is not known');
});

test('routes on the map: a plane picked gets thin dashed great-circle lines from its origin and on to its destination, with the cities; the map never moves for them', async () => {
  const page = runPage();
  let server = page.now();
  const send = (aircraft, airports) => page.answers.push(answer({ now: server / 1000, receiver: 'on', aircraft, airports: airports || ROUTE_AIRPORTS }, server));
  const A = (extra) => Object.assign({ hex: 'c00001', flight: 'ACA648', lat: 46.3, lon: -65.2, alt_baro: 9000, track: 70, seen_pos: 0.5, rt: ['YYZ', 'YQM', 'u'] }, extra || {});
  const B = { hex: 'c00002', flight: 'POE2293', lat: 46.0, lon: -64.3, alt_baro: 5000, track: 250, seen_pos: 0.5, rt: ['YTZ', 'YQM', 'b'] };
  const next = async (aircraft, airports) => { server += 3000; send(aircraft, airports); await page.next(); };
  send([A(), B]);
  await page.start();
  const dashed = () => page.lf.trails.filter((t) => t.opts && t.opts.dashArray && page.layers.has(t));
  const cities = () => page.lf.dots.filter((d) => d.label && d.label.opts.className === 'apt city' && page.layers.has(d)).map((d) => d.label.html);
  const pick = (name) => page.lf.markers.find((m) => m.tip.startsWith('<b>' + name + '</b>')).handlers.click();
  const moved = () => [page.lf.views.length, page.lf.pans.length, page.lf.fits.length];
  const near = (p, q) => Math.abs(p[0] - q[0]) < 1e-6 && Math.abs(p[1] - q[1]) < 1e-6;
  assert.equal(dashed().length, 0, 'nothing until a plane is picked');
  const still = moved();
  pick('ACA648');
  let [back, ahead] = dashed();
  assert.equal(dashed().length, 2);
  assert.ok(near(back.pts[0], [43.68, -79.63]) && near(back.pts[back.pts.length - 1], [46.3, -65.2]), 'Toronto to the plane');
  assert.ok(near(ahead.pts[0], [46.3, -65.2]) && near(ahead.pts[ahead.pts.length - 1], [46.11, -64.68]), 'the plane to Moncton');
  assert.ok(back.pts.length > 4, 'a curve, not a straight line');
  const mid = back.pts[Math.floor(back.pts.length / 2)];
  assert.ok(mid[0] > (43.68 + 46.3) / 2 + 0.1, 'bowed north, as a great circle from Toronto is');
  for (const l of [back, ahead]) {
    assert.ok(l.opts.weight <= 2 && l.opts.interactive === false && /\d/.test(l.opts.dashArray), 'thin, dashed, not in the way');
  }
  assert.deepEqual(cities(), ['Toronto'], 'Moncton keeps the mark the map already has (YQM): no second dot and city on the plane labels near it');
  const dot = page.lf.dots.find((d) => d.label && d.label.html === 'Toronto');
  assert.deepEqual(JSON.parse(JSON.stringify(dot.ll)), [43.68, -79.63]);
  assert.equal(dot.label.opts.className, 'apt city');
  assert.equal(dot.label.opts.permanent, true);
  assert.deepEqual(moved(), still, 'the map is not moved or zoomed for a route');
  // the plane moves: the lines follow it, and nothing new is drawn
  const layers = page.lf.trails.length + page.lf.dots.length;
  await next([A({ lat: 46.25, lon: -65.0 }), B]);
  [back, ahead] = dashed();
  assert.ok(near(back.pts[back.pts.length - 1], [46.25, -65.0]) && near(ahead.pts[0], [46.25, -65.0]));
  assert.equal(page.lf.trails.length + page.lf.dots.length, layers);
  // its route changes: drawn anew; an end with no place gets no line and no dot
  await next([A({ rt: ['YTZ', 'YQM', 'b'] }), B]);
  assert.equal(dashed().length, 1, 'no line from Toronto City: the list gave no place for it');
  assert.ok(near(dashed()[0].pts[dashed()[0].pts.length - 1], [46.11, -64.68]));
  assert.deepEqual(cities(), []);
  // its route goes: so do the lines
  await next([A({ rt: undefined }), B]);
  assert.deepEqual([dashed().length, cities().length], [0, 0]);
  await next([A(), B]);
  assert.equal(dashed().length, 2, 'and come back with it');
  // picked again: unpicked, and the lines go
  pick('ACA648');
  assert.deepEqual([dashed().length, cities().length], [0, 0]);
  // another plane: its own route only
  pick('POE2293');
  assert.equal(dashed().length, 1);
  assert.deepEqual(cities(), []);
  pick('ACA648');
  assert.equal(dashed().length, 2, 'one route at a time');
  // the plane goes: so does its route
  await next([B]);
  assert.deepEqual([dashed().length, cities().length], [0, 0]);
  // a city is text in its label
  await next([A(), B], { YYZ: ['<i>Toronto</i>', 43.68, -79.63], YQM: ['Moncton', 46.11, -64.68] });
  pick('ACA648');
  assert.deepEqual(cities(), ['&lt;i&gt;Toronto&lt;/i&gt;']);
  assert.deepEqual(moved(), still, 'never moved, all along');
  // the five airports of the map are still there
  assert.deepEqual(page.lf.dots.filter((d) => d.label.opts.className === 'apt' && page.layers.has(d)).map((d) => d.label.html),
    ['YQM', 'YYG', 'YFC', 'YSJ', 'YHZ']);
});

test('routes go to the public map as sent, and never to the boards air traffic screen', async () => {
  const w = await site();
  await withStandIn(() => onClock(async () => {
    const { env, ctx } = setup();
    const auth = 'Bearer ' + STAND_IN;
    const plane = { hex: 'c0507a', flight: 'ACA648', lat: 46.2, lon: -64.9, alt_baro: 6000, gs: 220, track: 75, baro_rate: -900, seen_pos: 0.5,
      info: { reg: 'C-FABC', type: 'A220-300', owner: 'Air Canada' }, rt: ['YYZ', 'YQM', 'u'] };
    const snap = Object.assign({}, SNAP, { now: Date.now() / 1000, aircraft: [plane],
      airports: { YYZ: ['Toronto', 43.68, -79.63], YQM: ['Moncton', 46.11, -64.68] } });
    let r = await w.fetch(push(snap, auth), env, ctx);
    assert.equal(r.status, 200);
    await r.text();
    r = await w.fetch(get(ADSB + '/now.json'), env, ctx);
    assert.deepEqual(await r.json(), snap, 'stored and served as sent');
    r = await w.fetch(get('https://fids.orionconnected.com/traffic/YQM'), env, ctx);
    assert.doesNotMatch(await r.text(), /Toronto|YYZ|"rt"|airports/);
  }));
});
