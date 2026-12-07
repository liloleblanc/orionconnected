// ═══════════════════════════════════════════════════════════════════════════
// AN AIRPORT THAT REFUSES IS NOT ASKED AGAIN FOR TEN MINUTES (2026-11-18).
//
// Five airports refuse this Worker by a general anti-bot rule: Toronto
// Pearson, Reagan National, Dulles, Vancouver and Manchester. Each is being
// written to, and the letter says two things about the reader: the name it
// gives (tests/honest-reader.test.js) and that a refusal is not answered by
// asking again and again. Before this, a refusal was held two minutes by the
// isolate that met it and by every colo only from the second in a row, per
// direction, and the far-end lookups and the dock probe were not held at all.
//
// The rule (workers/fids-proxy.js, feed protection rule 7), for those five
// airports and no other (FEED_REFUSAL_HOLD):
//   - one refused answer (403, 429, a challenge page, a page that is not the
//     feed where the feed was asked for) and NOTHING in the Worker asks that
//     airport again for ten minutes: not the other direction, not another
//     colo, not a second isolate in the same data centre, not a far-end
//     lookup, not the dock probe;
//   - the boards get what a failed feed always gave them meanwhile: the last
//     good list with its time ("Last update {TIME}"), or the 503;
//   - the refused direction does not always take the next ask: when another
//     direction was kept waiting, that one asks first, so a list the airport
//     is answering never ages out behind one it refuses;
//   - a later day refused beside an answered today is not asked again for
//     ten minutes either, for that direction, while today is;
//   - an outage (a timeout, a 5xx) is not a refusal and is asked as before;
//   - every other airport is held as it was before the rule: one stray
//     refusal there holds nothing for any other screen;
//   - Moncton's fast path stays outside it.
// Nothing here reaches a network: fetch, the Cache API and KV are all fakes.
// ═══════════════════════════════════════════════════════════════════════════
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import worker, {
  feedBackoffS, feedRefusalIn, feedRefusedHold, feedRefusalHeld, feedFailGapMs, farArrList, _feedResetMemory,
  FEED_REFUSED_PREFIX, FEED_PROBE_EVERY_MS, FEED_REFUSAL_HOLD, FEED_REFUSAL_HOLD_S, FEED_REFUSAL_TURN_S, FEED_AUTODOCK_MS
} from '../workers/fids-proxy.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WORKER_SRC = fs.readFileSync(path.join(ROOT, 'workers', 'fids-proxy.js'), 'utf8');
const MIN = 60000;
const HOLD_MIN = 10;
const TURN_MIN = 6;

// ── fakes (the same shapes tests/feed-protection.test.js uses) ───────────────
function fakeKv(name, log) {
  const m = new Map();
  return {
    m,
    async get(k, o) {
      const e = m.get(k);
      if (!e) return null;
      if (e.exp && e.exp <= Date.now()) { m.delete(k); return null; }
      return (o === 'json' || (o && o.type === 'json')) ? JSON.parse(e.v) : e.v;
    },
    async put(k, v, o) {
      log.push({ ns: name, k, at: Date.now() });
      m.set(k, { v: String(v), exp: o && o.expirationTtl ? Date.now() + o.expirationTtl * 1000 : 0 });
    },
    async delete(k) { m.delete(k); },
    async list() { return { keys: [], list_complete: true }; }
  };
}
function makeEnv() {
  const writes = [];
  return { env: { FIDS_USERS: fakeKv('FIDS_USERS', writes), FIDS_LIVE_FLIGHTS: fakeKv('FIDS_LIVE_FLIGHTS', writes) }, writes };
}
// Workers KV as one data centre sees it: a read made with cacheTtl is kept
// that long at the edge, a "not found" included, so a key written a moment
// ago by another isolate can still read as absent there.
function edgeCachedKv(name, log) {
  const kv = fakeKv(name, log);
  const edge = new Map();
  const get = kv.get;
  kv.get = async (k, o) => {
    const ttl = o && typeof o === 'object' && o.cacheTtl ? o.cacheTtl : 0;
    if (!ttl) return get(k, o);
    const c = edge.get(k);
    if (c && c.until > Date.now()) return c.v == null ? null : ((o.type === 'json') ? JSON.parse(c.v) : c.v);
    const e = kv.m.get(k);
    const v = e && !(e.exp && e.exp <= Date.now()) ? e.v : null;
    edge.set(k, { v, until: Date.now() + ttl * 1000 });
    return v == null ? null : ((o.type === 'json') ? JSON.parse(v) : v);
  };
  return kv;
}
const isolate = (tag) => import(new URL('../workers/fids-proxy.js?iso=' + tag, import.meta.url).href);
const askWith = async (mod, env, p) => {
  const ctx = makeCtx();
  const r = await mod.default.fetch(new Request('https://fids-proxy.test' + p, { headers: { Origin: 'https://fids.orionconnected.com' } }), env, ctx);
  await ctx.settle();
  return r;
};
function makeCtx() {
  const waits = [];
  return { waits, waitUntil(p) { waits.push(Promise.resolve(p).catch(() => {})); }, async settle() { while (waits.length) await Promise.all(waits.splice(0)); } };
}
async function world(fn, start) {
  const saved = { fetch: globalThis.fetch, caches: globalThis.caches, now: Date.now };
  let now = start || Date.parse('2026-11-18T15:41:00Z');
  Date.now = () => now;
  const store = new Map();
  globalThis.caches = { default: {
    async match(req) {
      const e = store.get(req.url);
      if (!e) return undefined;
      if (e.until <= Date.now()) { store.delete(req.url); return undefined; }
      return new Response(e.body, { headers: e.h });
    },
    async put(req, res) {
      const m = (res.headers.get('Cache-Control') || '').match(/max-age=(\d+)/);
      const h = {}; res.headers.forEach((v, k) => { h[k] = v; });
      store.set(req.url, { body: await res.text(), h, until: Date.now() + (m ? +m[1] : 60) * 1000 });
    }
  } };
  _feedResetMemory();
  const W = {
    tick(ms) { now += ms; },
    get now() { return now; },
    colo() { _feedResetMemory(); store.clear(); },          // another data centre: no memory of its own, no edge cache
    async get(env, p) {
      const ctx = makeCtx();
      const r = await worker.fetch(new Request('https://fids-proxy.test' + p, { headers: { Origin: 'https://fids.orionconnected.com' } }), env, ctx);
      await ctx.settle();
      return r;
    }
  };
  try { return await fn(W); } finally { globalThis.fetch = saved.fetch; globalThis.caches = saved.caches; Date.now = saved.now; _feedResetMemory(); }
}

const HOSTS = {
  YYZ: 'www.torontopearson.com', DCA: 'www.flyreagan.com', IAD: 'www.flydulles.com',
  YVR: 'www.yvr.ca', MAN: 'd3ebfrkw2baepa.cloudfront.net'
};
const boardUrl = (code, dir) => code === 'YYZ'
  ? `/flights/yyz?direction=${dir}`
  : `/flights/airports/iata/${code}/2026-11-18T06:00/2026-11-18T18:00?direction=${dir === 'arr' ? 'Arrival' : 'Departure'}`;
const CHALLENGE = '<!DOCTYPE html><html><head><title>Just a moment...</title></head><body>cf-chl</body></html>';
// The ways an airport says no.
const REFUSALS = {
  '403': () => new Response('<html><body>403 Forbidden</body></html>', { status: 403, headers: { 'Content-Type': 'text/html' } }),
  '429': () => new Response('Too Many Requests', { status: 429, headers: { 'Content-Type': 'text/plain', 'Retry-After': '1' } }),
  'a challenge page': () => new Response(CHALLENGE, { status: 403, headers: { 'Content-Type': 'text/html', 'cf-mitigated': 'challenge' } }),
  'a 200 that is not the feed': () => new Response('<!DOCTYPE html><html><head><title>Pardon Our Interruption</title></head><body>As you were browsing something about your browser made us think you were a bot.</body></html>',
    { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } })
};
function pearsonRow(i, type) {
  const t = new Date(Date.now() + i * 20 * MIN).toISOString().replace('Z', '+00:00');
  return { key: type + i, id: 'ACA' + (100 + i), id2: 'AC' + (100 + i), type, schTime: t, latestTm: t, gate: 'D' + (20 + i),
    status: 'ONT', term: 'T1', al: 'Air Canada', alCode: 'ACA', ids: [], routes: [{ code: 'YUL', name: 'Montréal', city: 'Montréal' }] };
}
// Every request to one of the five is counted; `answer(host, url)` decides it.
function upstream(answer) {
  const calls = [];
  const f = async (url) => {
    const u = new URL(String(url && url.url || url));
    calls.push({ host: u.hostname, at: Date.now(), q: u.search });
    const r = answer(u);
    if (r) return r;
    throw new Error('test: no network for ' + u.hostname);
  };
  f.calls = calls;
  f.to = (code) => calls.filter((c) => c.host === HOSTS[code]);
  return f;
}
const pearsonOk = (u) => {
  const type = u.searchParams.get('type') || 'DEP';
  const base = u.searchParams.get('day') === 'tomorrow' ? 10 : 0;
  return Response.json({ list: [0, 1, 2, 3].map((i) => pearsonRow(i + base, type)) });
};

test('the hold is ten minutes, for a refusal only, at the five airports only', () => {
  assert.deepEqual(Object.keys(FEED_REFUSAL_HOLD).sort(), ['DCA', 'IAD', 'MAN', 'YVR', 'YYZ'], 'the five that were written to, and no other');
  assert.equal(FEED_REFUSAL_HOLD_S, HOLD_MIN * 60);
  assert.equal(FEED_REFUSAL_TURN_S, TURN_MIN * 60, 'one board poll (five minutes) and some slack');
  assert.ok(feedBackoffS('YYZ', 'blocked') >= 600, 'at least ten minutes');
  for (const code of ['YYZ', 'DCA', 'IAD', 'YVR', 'MAN']) {
    assert.equal(feedRefusalHeld(code), true, code);
    assert.equal(feedBackoffS(code, 'blocked'), HOLD_MIN * 60, code);
  }
  assert.equal(feedBackoffS('YYZ', 'error'), 60, 'an outage is asked again after a minute, as before');
  // Every other airport waits what it waited before the rule: its own share interval.
  for (const [code, s] of [['YLW', 180], ['YUL', 180], ['LHR', 180], ['YDF', 300], ['SYD', 180]]) {
    assert.equal(feedRefusalHeld(code), false, code);
    assert.equal(feedBackoffS(code, 'blocked'), s, code + ': as before the rule');
  }
  assert.equal(feedRefusalHeld('YQM'), false, 'and never a fast path');
  // One run of failures spans the hold, the turn and two board polls there, and under half an hour; twelve minutes elsewhere.
  assert.equal(feedFailGapMs('YYZ'), (HOLD_MIN + TURN_MIN + 10) * MIN);
  assert.ok(feedFailGapMs('YYZ') < FEED_AUTODOCK_MS, 'two blips half an hour apart are still two blips');
  assert.equal(feedFailGapMs('YUL'), 12 * MIN);
  // What counts as a refusal among the labelled answers of one ask.
  assert.equal(feedRefusalIn([{ state: 'ok' }, { state: 'error', why: 'HTTP 504' }], 0), null);
  assert.deepEqual(feedRefusalIn([{ state: 'ok' }, { state: 'blocked', why: 'HTTP 403' }], 0), { why: 'HTTP 403', later: false });
  assert.deepEqual(feedRefusalIn([{ state: 'blocked', why: 'HTTP 302', later: true }], 0), { why: 'HTTP 302', later: true });
  assert.equal(feedRefusalIn([{ state: 'blocked', why: 'HTTP 403', superseded: true }], 0), null, 'a refusal a later step answered');
  assert.equal(feedRefusalIn([{ state: 'blocked', why: 'HTTP 302', later: true, held: true }], 0), null, 'a day left unasked is not a new refusal');
});

for (const [how, respond] of Object.entries(REFUSALS)) {
  test(`refused by ${how}: each of the five airports is asked once, then left alone for ten minutes by every screen and every colo`, async () => {
    for (const code of ['YYZ', 'DCA', 'IAD', 'YVR', 'MAN']) {
      await world(async (W) => {
        const { env } = makeEnv();
        const f = upstream((u) => (u.hostname === HOSTS[code] ? respond() : null));
        globalThis.fetch = f;
        const t0 = W.now;
        // Screens on both lists poll every 30 seconds for nine and a half
        // minutes; every third poll lands in a colo that has never seen this airport.
        for (let i = 0; i < 20; i++) {
          if (i % 3 === 2) W.colo();
          for (const dir of ['dep', 'arr']) {
            const r = await W.get(env, boardUrl(code, dir));
            assert.equal(r.status, 503, `${code} ${dir} poll ${i}: no list, so the 503`);
            const j = await r.json();
            assert.equal(j.error, 'blocked', `${code} ${dir} poll ${i}`);
            assert.ok(j._feed.why, `${code} ${dir} poll ${i}: what the airport said is still on the answer`);
          }
          W.tick(30000);
        }
        assert.equal(f.to(code).length, 1, `${code}: one ask in the first ten minutes (${f.to(code).length})`);
        assert.equal(f.to(code)[0].at, t0, code);
        // Ten minutes after the refusal the next poll asks, once.
        W.tick(31000); W.colo();
        await W.get(env, boardUrl(code, 'dep'));
        await W.get(env, boardUrl(code, 'arr'));
        assert.equal(f.to(code).length, 2, `${code}: asked again after the ten minutes, once`);
        assert.ok(f.to(code)[1].at - f.to(code)[0].at >= HOLD_MIN * MIN, `${code}: ${Math.round((f.to(code)[1].at - t0) / 1000)} s after the refusal`);
        // The key that carries it: one per airport, gone by itself. It names
        // the direction that was refused last: the arrivals, which had been
        // kept waiting and so asked first.
        const e = env.FIDS_LIVE_FLIGHTS.m.get(FEED_REFUSED_PREFIX + code);
        assert.ok(e && e.exp > W.now && e.exp <= W.now + (HOLD_MIN + TURN_MIN + 1) * MIN, code + ': the shared record expires by itself');
        assert.equal(JSON.parse(e.v).dir, 'arr', code + ': the direction that was waiting took the next ask');
      });
    }
  });
}

test('with a last good list, the screens keep it with its time for the ten minutes, and the airport is not asked', async () => {
  await world(async (W) => {
    const { env } = makeEnv();
    let mood = 'ok';
    const f = upstream((u) => (u.hostname === HOSTS.YYZ ? (mood === 'ok' ? pearsonOk(u) : REFUSALS['403']()) : null));
    globalThis.fetch = f;
    const good = await W.get(env, boardUrl('YYZ', 'dep'));
    const goodAt = W.now;
    assert.equal(good.headers.get('X-Feed-State'), 'live');
    const rows = (await good.json()).list.map((x) => x.id);
    await W.get(env, boardUrl('YYZ', 'arr'));
    mood = 'refuse'; W.tick(6 * MIN); W.colo();
    const t0 = W.now;
    const before = f.to('YYZ').length;
    for (let m = 0; m < HOLD_MIN; m++) {
      if (m % 4 === 3) W.colo();
      for (const dir of ['dep', 'arr']) {
        const r = await W.get(env, boardUrl('YYZ', dir));
        assert.equal(r.status, 200, `minute ${m} ${dir}`);
        assert.equal(r.headers.get('X-Feed-State'), 'stale', `minute ${m} ${dir}: the last good list, marked`);
        assert.equal(Date.parse(r.headers.get('X-Feed-As-Of')), goodAt, `minute ${m} ${dir}: with the time it was read ("Last update")`);
        const j = await r.json();
        assert.equal(j._feed.failure, 'blocked');
        if (dir === 'dep') assert.deepEqual(j.list.map((x) => x.id), rows, 'the same rows');
      }
      W.tick(MIN);
    }
    assert.equal(f.to('YYZ').length, before + 1, 'one ask (the departures, refused), and the arrivals were never asked');
    assert.equal(f.to('YYZ')[before].at, t0);
    // Pearson answers again. The arrivals were kept waiting, so they ask
    // first and are live with the first poll past the ten minutes; the
    // departures, the direction that was refused, stand aside for one more
    // board poll and are live after it.
    mood = 'ok'; W.tick(1000);
    assert.equal((await W.get(env, boardUrl('YYZ', 'dep'))).headers.get('X-Feed-State'), 'stale', 'the refused direction gives its turn');
    assert.equal(f.to('YYZ').length, before + 1, 'and did not ask');
    assert.equal((await W.get(env, boardUrl('YYZ', 'arr'))).headers.get('X-Feed-State'), 'live', 'the one that waited is asked, and answers');
    W.tick(TURN_MIN * MIN); W.colo();
    assert.equal((await W.get(env, boardUrl('YYZ', 'dep'))).headers.get('X-Feed-State'), 'live', 'then the departures');
  });
});

// ── one direction refused while the other answers ───────────────────────────
// Before the turn, the next ask after a hold went to whichever direction
// polled first. A board that asks for departures and then arrivals always
// gave it to the departures: refused again, another ten minutes, and the
// arrivals were asked once in four hours. Their list aged to the three-hour
// limit and then read "unavailable" at an airport that was answering.
for (const [order, pollS] of [[['dep', 'arr'], 30], [['arr', 'dep'], 30], [['dep', 'arr'], 300], [['arr', 'dep'], 300]]) {
  test(`departures refused for good while arrivals answer (${order.join(' then ')}, every ${pollS} s, four hours): the arrivals never go dark or older than sixteen minutes, and Pearson is never asked inside ten minutes of a refusal`, async () => {
    await world(async (W) => {
      const { env } = makeEnv();
      const f = upstream((u) => (u.hostname !== HOSTS.YYZ ? null : u.searchParams.get('type') === 'DEP' ? REFUSALS['403']() : pearsonOk(u)));
      globalThis.fetch = f;
      await W.get(env, boardUrl('YYZ', 'arr'));               // the arrivals are on screen before the trouble starts
      let polls = 0, live = 0, oldest = 0;
      for (let t = 0, i = 0; t < 240 * 60; t += pollS, i++) {
        if (i % 7 === 6) W.colo();                            // now and then, a data centre that has seen none of it
        for (const dir of order) {
          const r = await W.get(env, boardUrl('YYZ', dir));
          if (dir === 'dep') { assert.equal(r.status, 503, 'the departures have no list to show'); continue; }
          polls++;
          assert.equal(r.status, 200, `arrivals, minute ${Math.round(t / 60)}: never the 503`);
          const age = Number(r.headers.get('X-Feed-Age') || 0);
          if (r.headers.get('X-Feed-State') === 'live') live++;
          if (age > oldest) oldest = age;
        }
        W.tick(pollS * 1000);
      }
      assert.ok(oldest <= 16 * 60, `the oldest arrivals list shown was ${Math.round(oldest / 60)} minutes old`);
      assert.ok(live >= polls * 0.4, `arrivals live on ${live} of ${polls} polls`);
      const dep = f.calls.filter((c) => c.q.includes('type=DEP')).map((c) => c.at);
      const arr = f.calls.filter((c) => c.q.includes('type=ARR')).map((c) => c.at);
      assert.ok(dep.length >= 10, `the departures are still asked (${dep.length} times): a refusal is not for ever`);
      assert.ok(arr.length >= 40, `the arrivals were asked ${arr.length} times in four hours (it was twice)`);
      // What the airports were told: after a refusal, nothing asks for ten minutes.
      for (const at of dep) {
        const soon = f.calls.filter((c) => c.at > at && c.at - at < HOLD_MIN * MIN);
        assert.equal(soon.length, 0, `asked ${soon.length} times inside ten minutes of the refusal at minute ${Math.round((at - dep[0]) / MIN)}`);
      }
      // And the direction it refuses is asked no more often than the hold and the turn allow.
      for (let i = 1; i < dep.length; i++) assert.ok(dep[i] - dep[i - 1] >= (HOLD_MIN + TURN_MIN) * MIN, 'the refused direction, sixteen minutes apart at least');
    });
  });
}

test('both directions refused: they take turns, one ask every ten minutes; a board on one direction alone is asked for at ten minutes, with no turn to give', async () => {
  await world(async (W) => {
    const { env } = makeEnv();
    const f = upstream((u) => (u.hostname === HOSTS.YYZ ? REFUSALS['403']() : null));
    globalThis.fetch = f;
    for (let t = 0; t < 60 * 60; t += 30) {
      if (t % 420 === 390) W.colo();
      await W.get(env, boardUrl('YYZ', 'dep'));
      await W.get(env, boardUrl('YYZ', 'arr'));
      W.tick(30000);
    }
    const asks = f.to('YYZ');
    assert.equal(asks.length, 6, `${asks.length} asks in an hour`);
    for (let i = 1; i < asks.length; i++) assert.equal(asks[i].at - asks[i - 1].at, HOLD_MIN * MIN, 'ten minutes apart');
    assert.deepEqual(asks.map((c) => (/type=DEP/.test(c.q) ? 'dep' : 'arr')), ['dep', 'arr', 'dep', 'arr', 'dep', 'arr'], 'in turn');
  });
  await world(async (W) => {
    const { env } = makeEnv();
    const f = upstream((u) => (u.hostname === HOSTS.YYZ ? REFUSALS['403']() : null));
    globalThis.fetch = f;
    for (let t = 0; t < 60 * 60; t += 30) {
      if (t % 420 === 390) W.colo();
      await W.get(env, boardUrl('YYZ', 'dep'));
      W.tick(30000);
    }
    const asks = f.to('YYZ');
    assert.equal(asks.length, 6, `${asks.length} asks in an hour, departures only`);
    for (let i = 1; i < asks.length; i++) assert.equal(asks[i].at - asks[i - 1].at, HOLD_MIN * MIN);
    assert.ok(!JSON.parse(env.FIDS_LIVE_FLIGHTS.m.get(FEED_REFUSED_PREFIX + 'YYZ').v).w, 'nobody was kept waiting, and the record says so');
  });
});

test('a second isolate in the same data centre does not ask either, though the shared key still reads "not found" there', async () => {
  // Pearson and Manchester are asked through feedFetch, with no edge cache
  // of their own answers between two isolates: the refusal has its own.
  const A = await isolate('sameColoA'), B = await isolate('sameColoB');
  for (const code of ['YYZ', 'MAN']) {
    await world(async (W) => {
      const writes = [];
      const env = { FIDS_USERS: fakeKv('FIDS_USERS', writes), FIDS_LIVE_FLIGHTS: edgeCachedKv('FIDS_LIVE_FLIGHTS', writes) };
      const f = upstream((u) => (u.hostname === HOSTS[code] ? REFUSALS['403']() : null));
      globalThis.fetch = f;
      A._feedResetMemory(); B._feedResetMemory();
      // B looks five seconds before the refusal: "no hold", kept 30 s at this edge.
      assert.equal(await B.feedRefusedHold(env, code, W.now), null);
      W.tick(5000);
      assert.equal((await askWith(A, env, boardUrl(code, 'dep'))).status, 503);
      assert.equal(f.to(code).length, 1);
      W.tick(5000);
      assert.equal(await env.FIDS_LIVE_FLIGHTS.get(FEED_REFUSED_PREFIX + code, { type: 'json', cacheTtl: 30 }), null, code + ': the key still reads as absent at this edge');
      const r = await askWith(B, env, boardUrl(code, 'arr'));
      assert.equal(r.status, 503);
      assert.equal((await r.json())._feed.why, 'HTTP 403', code + ': B answers with the refusal A met');
      assert.equal(f.to(code).length, 1, code + ': and did not ask');
    });
  }
  assert.match(WORKER_SRC, /caches\.default\.put\(new Request\(feedRefusedUrl\(code\)\)/);
});

test('two refusals sixteen minutes apart, met by an isolate that served none of the held polls between them, are one outage', async () => {
  // With asks ten to sixteen minutes apart, the twelve minutes one run of
  // failures used to survive in silence broke it at every ask: "blocked" was
  // never written, and the airport never docked.
  const A = await isolate('gapA'), B = await isolate('gapB');
  await world(async (W) => {
    const { env, writes } = makeEnv();
    const f = upstream((u) => (u.hostname === HOSTS.YYZ ? REFUSALS['403']() : null));
    globalThis.fetch = f;
    A._feedResetMemory(); B._feedResetMemory();
    const t0 = W.now;
    const at = (min) => { W.tick(t0 + min * MIN - W.now); };
    const health = () => { const e = env.FIDS_USERS.m.get('feed-health'); return e ? JSON.parse(e.v).feeds.YYZ || null : null; };
    await askWith(A, env, boardUrl('YYZ', 'dep'));                       // minute 0: A is refused
    for (const m of [5, 10]) { at(m - 0.02); await askWith(B, env, boardUrl('YYZ', 'dep')); }   // B serves the held polls
    assert.equal(health(), null, 'one refusal and its ten minutes: nothing written');
    at(16); await askWith(A, env, boardUrl('YYZ', 'dep'));               // minute 16: A again, refused again
    assert.deepEqual(f.to('YYZ').map((c) => (c.at - t0) / MIN), [0, 16]);
    assert.deepEqual([health().state, health().since], ['blocked', t0], 'written at the second refusal, dated from the first');
    assert.equal(writes.filter((w) => w.k === 'feed-health').length, 1);
    // …and half an hour after that first refusal it is docked.
    at(31);
    assert.deepEqual((await (await askWith(B, env, '/api/dry-dock?_oc=1')).json()).auto, ['YYZ']);
  });
});

test('an airport outside the five is held as it was before the rule: a planted refusal holds nothing, and a far-end lookup is asked as ever', async () => {
  await world(async (W) => {
    const { env } = makeEnv();
    for (const code of ['YUL', 'LHR', 'SYD', 'YHZ']) {
      await env.FIDS_LIVE_FLIGHTS.put(FEED_REFUSED_PREFIX + code, JSON.stringify({ v: 1, at: W.now - MIN, why: 'HTTP 403', dir: 'dep', w: 1 }));
      assert.equal(await feedRefusedHold(env, code, W.now), null, code);
      assert.equal(await feedRefusedHold(env, code, W.now, 'dep'), null, code);
    }
  });
  // (tests/feed-protection.test.js, "a registry airport behind a challenge",
  // holds the route itself: one refusal at Sydney, and three minutes later
  // another colo asks both directions.)
  assert.match(WORKER_SRC, /async function feedFarAsk\(env, code, fn, dir\) \{\n  code = String\(code \|\| ""\)\.toUpperCase\(\);\n  if \(!feedRefusalHeld\(code\)\) return fn\(\);/);
  assert.match(WORKER_SRC, /const held7 = feedRefusalHeld\(code\);/);
  assert.match(WORKER_SRC, /const refusal = held7 \? feedRefusalIn\(store\.notes, 0\) : null;/);
});

test('a far-end lookup does not ask a refusing airport either, and a refusal it meets holds the boards', async () => {
  await world(async (W) => {
    const { env } = makeEnv();
    const f = upstream((u) => (u.hostname === HOSTS.YYZ || u.hostname === HOSTS.YVR ? REFUSALS['403']() : null));
    globalThis.fetch = f;
    // A Toronto board is refused; a gate elsewhere then looks up a flight to Toronto.
    await W.get(env, boardUrl('YYZ', 'dep'));
    assert.equal(f.to('YYZ').length, 1);
    W.tick(MIN); W.colo();
    assert.equal(await farArrList('YYZ', env, {}), null, 'unavailable');
    assert.equal(f.to('YYZ').length, 1, 'and Pearson was not asked for it');
    // The other way round: a far-end lookup is the first to be refused by Vancouver.
    assert.equal(await farArrList('YVR', env, {}), null);
    assert.equal(f.to('YVR').length, 1);
    W.tick(2 * MIN); W.colo();
    const r = await W.get(env, boardUrl('YVR', 'dep'));
    assert.equal(r.status, 503);
    assert.equal((await r.json()).error, 'blocked');
    assert.equal(f.to('YVR').length, 1, 'the Vancouver board did not ask again inside the ten minutes');
    W.tick(8 * MIN + 1000); W.colo();
    await W.get(env, boardUrl('YVR', 'dep'));
    assert.equal(f.to('YVR').length, 2, 'after them, once');
  });
});

test('an auto-docked airport: the dock probe waits out a refusal met by anything else', async () => {
  await world(async (W) => {
    const { env, writes } = makeEnv();
    const f = upstream((u) => (u.hostname === HOSTS.YYZ ? REFUSALS['403']() : null));
    globalThis.fetch = f;
    await env.FIDS_USERS.put('feed-health', JSON.stringify({ v: 1, feeds: { YYZ: { state: 'blocked', since: W.now - 45 * MIN, oks: 0, okAt: null } } }));
    await W.get(env, boardUrl('YYZ', 'dep'));                 // a board is refused
    for (let i = 0; i < 9; i++) { W.tick(MIN); if (i === 4) W.colo(); await W.get(env, '/api/dry-dock?_oc=' + i); }
    assert.equal(f.to('YYZ').length, 1, 'nine dock polls inside the ten minutes: no probe');
    assert.ok(!writes.some((w) => w.k === 'fp:v1:YYZ'), 'and none stamped');
    W.tick(MIN + 1000);
    await W.get(env, '/api/dry-dock?_oc=x');
    assert.equal(f.to('YYZ').length, 2, 'the first poll past them probes');
    // The probe was refused: that is a refusal like any other, and the board waits ten minutes on it.
    W.tick(5 * MIN); W.colo();
    await W.get(env, boardUrl('YYZ', 'dep'));
    assert.equal(f.to('YYZ').length, 2);
    assert.ok(FEED_PROBE_EVERY_MS >= HOLD_MIN * MIN, 'the probe is no more frequent than the hold');
  });
});

test('a refused tomorrow beside an answered today: that direction\'s tomorrow is not asked again for ten minutes, today stays live, and the other direction is its own', async () => {
  await world(async (W) => {
    const { env } = makeEnv();
    const f = upstream((u) => {
      if (u.hostname !== HOSTS.YYZ) return null;
      if (u.searchParams.get('type') === 'DEP' && u.searchParams.get('day') === 'tomorrow') {
        return new Response('', { status: 302, headers: { Location: 'https://validate.perfdrive.com/x' } });
      }
      return pearsonOk(u);
    });
    globalThis.fetch = f;
    for (let m = 0; m <= 28; m += 2) {
      if (m % 10 === 8) W.colo();
      for (const dir of ['dep', 'arr']) {
        const r = await W.get(env, boardUrl('YYZ', dir));
        assert.equal(r.headers.get('X-Feed-State'), 'live', `minute ${m} ${dir}: today is live`);
        assert.equal(r.headers.get('X-Feed-Partial'), dir === 'dep' ? 'later-day' : null, `minute ${m} ${dir}`);
      }
      W.tick(2 * MIN);
    }
    const asks = (type, day) => f.calls.filter((c) => c.q.includes('type=' + type) && c.q.includes('day=' + day)).map((c) => c.at);
    const depTmw = asks('DEP', 'tomorrow');
    assert.ok(depTmw.length >= 2 && depTmw.length <= 3, `the refused tomorrow was asked ${depTmw.length} times in 28 minutes`);
    for (let i = 1; i < depTmw.length; i++) assert.ok(depTmw[i] - depTmw[i - 1] >= HOLD_MIN * MIN, 'never twice inside ten minutes');
    assert.ok(asks('DEP', 'today').length > depTmw.length, 'today, which Pearson answers, is asked at its usual interval');
    assert.equal(asks('ARR', 'tomorrow').length, asks('ARR', 'today').length, 'the arrivals, never refused, are asked whole every time');
    assert.ok(!env.FIDS_LIVE_FLIGHTS.m.has(FEED_REFUSED_PREFIX + 'YYZ'), 'the airport itself is not held: today answered');
  });
});

test('an outage is not a refusal: a timeout is asked again after a minute, as before', async () => {
  await world(async (W) => {
    const { env } = makeEnv();
    const f = upstream((u) => (u.hostname === HOSTS.YYZ ? new Response('gateway timeout', { status: 504 }) : null));
    globalThis.fetch = f;
    for (let i = 0; i < 6; i++) { await W.get(env, boardUrl('YYZ', 'dep')); W.tick(61000); }
    assert.ok(f.to('YYZ').length >= 3, `asked ${f.to('YYZ').length} times in six minutes`);
    assert.ok(!env.FIDS_LIVE_FLIGHTS.m.has(FEED_REFUSED_PREFIX + 'YYZ'), 'no refusal recorded');
  });
});

test('Moncton keeps its fast path, and the rule adds no schedule', async () => {
  await world(async (W) => {
    const { env } = makeEnv();
    await env.FIDS_LIVE_FLIGHTS.put(FEED_REFUSED_PREFIX + 'YQM', JSON.stringify({ v: 1, at: W.now - MIN, why: 'HTTP 403' }));
    assert.equal(await feedRefusedHold(env, 'YQM', W.now), null, 'never held');
    await env.FIDS_LIVE_FLIGHTS.put(FEED_REFUSED_PREFIX + 'YVR', JSON.stringify({ v: 1, at: W.now - MIN, why: 'HTTP 403' }));
    assert.deepEqual(await feedRefusedHold(env, 'YVR', W.now), { at: W.now - MIN, why: 'HTTP 403', later: false, dir: null, wait: false, until: W.now + 9 * MIN });
    assert.equal(await feedRefusedHold(env, 'YVR', W.now + 9 * MIN + 1000), null, 'over at ten minutes');
    // The turn: only for the direction that was refused, only when another was kept waiting.
    _feedResetMemory();
    await env.FIDS_LIVE_FLIGHTS.put(FEED_REFUSED_PREFIX + 'IAD', JSON.stringify({ v: 1, at: W.now - 11 * MIN, why: 'HTTP 403', dir: 'dep', w: 1 }));
    assert.equal((await feedRefusedHold(env, 'IAD', W.now, 'dep')).until, W.now + 5 * MIN, 'the refused direction stands aside six minutes more');
    assert.equal(await feedRefusedHold(env, 'IAD', W.now, 'arr'), null, 'the other direction asks');
    assert.equal(await feedRefusedHold(env, 'IAD', W.now), null, 'and so does the dock probe');
    assert.equal(await feedRefusedHold(env, 'IAD', W.now + 5 * MIN, 'dep'), null, 'over at sixteen');
    _feedResetMemory();
    await env.FIDS_LIVE_FLIGHTS.put(FEED_REFUSED_PREFIX + 'DCA', JSON.stringify({ v: 1, at: W.now - 11 * MIN, why: 'HTTP 403', dir: 'dep' }));
    assert.equal(await feedRefusedHold(env, 'DCA', W.now, 'dep'), null, 'nobody waiting: no turn');
    await env.FIDS_LIVE_FLIGHTS.put(FEED_REFUSED_PREFIX + 'MAN', JSON.stringify({ v: 1, at: W.now + 5 * MIN, why: 'HTTP 403' }));
    assert.equal(await feedRefusedHold(env, 'MAN', W.now), null, 'a record dated ahead of the clock holds nothing');
  });
  // The one schedule in the config is the private Wingbits sample; the rule
  // added none (tests/provider-ban.test.js holds the rest).
  // (an empty list, the way the trial is ended, also passes)
  const _crons = JSON.stringify(fs.readFileSync(path.join(ROOT, 'workers', 'wrangler.fids-proxy.jsonc'), 'utf8')
    .match(/"crons"\s*:\s*\[[^\]]*\]/g));
  assert.ok([JSON.stringify(['"crons": ["* * * * *"]']), JSON.stringify(['"crons": []'])].includes(_crons), _crons);
  // Every road to an airport goes through the hold: the guard, the far-end lookups, the dock probe.
  assert.match(WORKER_SRC, /const hold = held7 \? await feedRefusedHold\(env, code, now, dir\) : null;/);
  assert.match(WORKER_SRC, /if \(!h\.farShared\) return feedFarAsk\(env, code, \(\) => h\.list\(dir, env\), dir\);/);
  for (const own of ['handleYyzFids', 'handleYulFids', 'handleYhuFids', 'handleYtzFids']) {
    assert.match(WORKER_SRC, new RegExp(`await ask\\(\\(\\) => own\\(${own}`), own + ' is asked through feedFarAsk');
  }
  const dock = WORKER_SRC.slice(WORKER_SRC.indexOf('async function feedDockAuto('), WORKER_SRC.indexOf('__name(feedDockAuto'));
  assert.match(dock, /await feedRefusedHold\(env, code, now\)/);
  assert.ok(dock.indexOf('feedRefusedHold') < dock.indexOf('_feedProbeAt.set'), 'held before the probe is stamped');
});
