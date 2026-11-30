// ═══════════════════════════════════════════════════════════════════════════
// THE READER SAYS WHO IT IS (2026-11-18).
//
// Toronto Pearson, Reagan National, Dulles, Vancouver and Manchester refuse
// this Worker by a general anti-bot rule, and each is being written to. The
// letter names the reader: "OrionConnected-FIDS/1.0
// (+https://fids.orionconnected.com)". Before this change that was not what
// three of them were sent: Pearson got a Chrome User-Agent with the Referer
// and Origin of its own departures page, Washington a browser User-Agent,
// and Manchester no User-Agent at all.
//
// What each of the five is sent now, and nothing else:
//   - that exact User-Agent;
//   - the functional parameters of the request (Accept; Content-Type on
//     Manchester's GraphQL POST);
//   - for Reagan National and Dulles, the cookie flight-info=1, which is the
//     one their own flight page sets in a visitor's browser. It is kept
//     because the origin answers 401 without it, it is no login, and the
//     source and the decision record say plainly what it is, so the letter
//     to those two airports can say it too;
//   - no Referer, no Origin, no client hints, no browser Accept-Language.
// Nothing here reaches a network: fetch, the Cache API and KV are fakes.
// ═══════════════════════════════════════════════════════════════════════════
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import worker, { FEED_READER_UA, _feedResetMemory } from '../workers/fids-proxy.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WORKER_SRC = fs.readFileSync(path.join(ROOT, 'workers', 'fids-proxy.js'), 'utf8');
const NAME = 'OrionConnected-FIDS/1.0 (+https://fids.orionconnected.com)';

const FIVE = {
  YYZ: { host: 'www.torontopearson.com', url: '/flights/yyz?direction=dep', headers: { 'Accept': 'application/json', 'User-Agent': NAME } },
  DCA: { host: 'www.flyreagan.com', headers: { 'Accept': 'text/html,application/json', 'Cookie': 'flight-info=1', 'User-Agent': NAME } },
  IAD: { host: 'www.flydulles.com', headers: { 'Accept': 'text/html,application/json', 'Cookie': 'flight-info=1', 'User-Agent': NAME } },
  YVR: { host: 'www.yvr.ca', headers: { 'Accept': 'text/html,application/json', 'User-Agent': NAME } },
  MAN: { host: 'd3ebfrkw2baepa.cloudfront.net', headers: { 'Accept': 'application/json', 'Content-Type': 'application/json', 'User-Agent': NAME } }
};

function fakeKv() {
  const m = new Map();
  return {
    async get(k, o) { const v = m.get(k); return v == null ? null : ((o === 'json' || (o && o.type === 'json')) ? JSON.parse(v) : v); },
    async put(k, v) { m.set(k, String(v)); },
    async delete(k) { m.delete(k); },
    async list() { return { keys: [], list_complete: true }; }
  };
}

test('the name is the one given to the airports in writing, to the letter', () => {
  assert.equal(FEED_READER_UA, NAME);
  assert.match(WORKER_SRC, /const FEED_READER_UA = "OrionConnected-FIDS\/1\.0 \(\+https:\/\/fids\.orionconnected\.com\)";/);
  assert.doesNotMatch(FEED_READER_UA, /Mozilla|Chrome|Safari|AppleWebKit|Gecko|compatible/i, 'nothing in it passes for a browser');
});

test('each of the five airports is sent that name, the parameters of the request, and nothing that passes for a browser or for its own page', async () => {
  const saved = { fetch: globalThis.fetch, caches: globalThis.caches };
  globalThis.caches = { default: { async match() { return undefined; }, async put() {} } };
  const sent = [];
  globalThis.fetch = async (url, init) => {
    const u = new URL(String(url && url.url || url));
    sent.push({ host: u.hostname, method: (init && init.method) || 'GET', headers: { ...((init && init.headers) || {}) } });
    return new Response('<html><body>403 Forbidden</body></html>', { status: 403, headers: { 'Content-Type': 'text/html' } });
  };
  try {
    for (const [code, want] of Object.entries(FIVE)) {
      _feedResetMemory();
      sent.length = 0;
      const env = { FIDS_USERS: fakeKv(), FIDS_LIVE_FLIGHTS: fakeKv() };
      const waits = [];
      const p = want.url || `/flights/airports/iata/${code}/2026-11-18T06:00/2026-11-18T18:00?direction=Departure`;
      const r = await worker.fetch(new Request('https://fids-proxy.test' + p, { headers: { Origin: 'https://fids.orionconnected.com' } }), env, { waitUntil(x) { waits.push(Promise.resolve(x).catch(() => {})); } });
      await Promise.all(waits);
      assert.equal(r.status, 503, code);
      const mine = sent.filter((s) => s.host === want.host);
      assert.equal(mine.length, 1, `${code}: one request, to the address it always had`);
      assert.equal(sent.length, 1, `${code}: and no other host was asked in its place`);
      assert.deepEqual(mine[0].headers, want.headers, `${code}: exactly these headers`);
      for (const k of Object.keys(mine[0].headers)) {
        assert.doesNotMatch(k, /^(referer|origin|accept-language|sec-|x-requested-with|dnt|upgrade-insecure-requests)/i, `${code}: ${k}`);
      }
      assert.doesNotMatch(mine[0].headers['Accept'], /\*\/\*|text\/plain/, `${code}: not a browser library's Accept`);
    }
  } finally {
    globalThis.fetch = saved.fetch; globalThis.caches = saved.caches; _feedResetMemory();
  }
});

test('the browser disguises are gone from the source, and the one cookie kept says why it is kept', () => {
  assert.doesNotMatch(WORKER_SRC, /\bMWAA_UA\b/, 'the browser User-Agent for Washington is gone');
  const yyz = WORKER_SRC.slice(WORKER_SRC.indexOf('const YYZ_FEED_HEADERS = {'), WORKER_SRC.indexOf('// GET /flights/yyz?direction='));
  assert.ok(yyz.length > 0 && yyz.length < 400, 'the Pearson header block');
  assert.doesNotMatch(yyz, /Mozilla|Referer|Origin|Accept-Language/);
  assert.match(yyz, /"User-Agent": FEED_READER_UA/);
  assert.doesNotMatch(WORKER_SRC, /torontopearson\.com\/en\/departures/, "Pearson's own page is not named as where the request comes from");
  // Washington's cookie: the source says why it is kept, and what it is. It
  // is the one the site's own flight page sets, sent because the origin
  // answers 401 without it; not a login, and not passed off as neutral.
  const mwaa = WORKER_SRC.slice(WORKER_SRC.indexOf('// DCA/IAD — the shared MWAA Drupal feed.'), WORKER_SRC.indexOf('const MWAA_STATUS'));
  assert.match(mwaa, /answers 401 to a request without\n\/\/ the cookie flight-info=1/);
  assert.match(mwaa, /the one the site's own flight\n\/\/ page sets in a visitor's browser/);
  assert.match(mwaa, /not a session and not a login/);
  assert.match(mwaa, /both airports\n\/\/ are to be told of it/);
  assert.doesNotMatch(mwaa, /so it is a parameter of the request/, 'it is not called a plain parameter');
  const doc = fs.readFileSync(path.join(ROOT, 'docs', 'AIRPORT-FEED-NOTICE.md'), 'utf8');
  assert.match(doc, /the cookie its own flight page sets/i, 'and the decision record says the same');
  assert.match(mwaa, /const MWAA_FEED_HEADERS = \{ "Cookie": "flight-info=1", "User-Agent": FEED_READER_UA \};/);
  assert.equal((WORKER_SRC.match(/\{ headers: MWAA_FEED_HEADERS \}/g) || []).length, 2, 'Reagan National and Dulles both');
  // Manchester and Vancouver.
  assert.match(WORKER_SRC, /headers: \{ "Content-Type": "application\/json", "Accept": "application\/json", "User-Agent": FEED_READER_UA \},\n\s*body: JSON\.stringify\(\{ query, variables: \{ airportCode: "MAN"/);
  assert.match(WORKER_SRC, /fetchAuthorityText\("yvr\/all", [^\n]*\{ headers: \{ "User-Agent": FEED_READER_UA \} \}\);/);
});
