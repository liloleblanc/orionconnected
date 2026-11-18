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
// The rule (workers/fids-proxy.js, feed protection rule 7):
//   - one refused answer (403, 429, a challenge page, a page that is not the
//     feed where the feed was asked for) and NOTHING in the Worker asks that
//     airport again for ten minutes: not the other direction, not another
//     colo, not a far-end lookup, not the dock probe;
//   - the boards get what a failed feed always gave them meanwhile: the last
//     good list with its time ("Last update {TIME}"), or the 503;
//   - a later day refused beside an answered today is not asked again for
//     ten minutes either, for that direction, while today is;
//   - an outage (a timeout, a 5xx) is not a refusal and is asked as before;
//   - Moncton's fast path stays outside it.
// Nothing here reaches a network: fetch, the Cache API and KV are all fakes.
// ═══════════════════════════════════════════════════════════════════════════
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import worker, {
  feedBackoffS, feedRefusalIn, feedRefusedHold, farArrList, _feedResetMemory, FEED_REFUSED_PREFIX, FEED_PROBE_EVERY_MS
} from '../workers/fids-proxy.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WORKER_SRC = fs.readFileSync(path.join(ROOT, 'workers', 'fids-proxy.js'), 'utf8');
const MIN = 60000;
const HOLD_MIN = 10;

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

test('the hold is ten minutes, for a refusal only', () => {
  assert.ok(feedBackoffS('YYZ', 'blocked') >= 600, 'at least ten minutes');
  for (const code of ['YYZ', 'DCA', 'IAD', 'YVR', 'MAN', 'YLW']) assert.equal(feedBackoffS(code, 'blocked'), HOLD_MIN * 60, code);
  assert.equal(feedBackoffS('YYZ', 'error'), 60, 'an outage is asked again after a minute, as before');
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
        // The key that carries it: one per airport, gone by itself.
        const e = env.FIDS_LIVE_FLIGHTS.m.get(FEED_REFUSED_PREFIX + code);
        assert.ok(e && e.exp > W.now && e.exp <= W.now + 11 * MIN, code + ': the shared record expires by itself');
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
    // Pearson answers again: the first poll past the ten minutes is live.
    mood = 'ok'; W.tick(1000);
    assert.equal((await W.get(env, boardUrl('YYZ', 'dep'))).headers.get('X-Feed-State'), 'live');
    assert.equal((await W.get(env, boardUrl('YYZ', 'arr'))).headers.get('X-Feed-State'), 'live');
  });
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
    assert.deepEqual(await feedRefusedHold(env, 'YVR', W.now), { at: W.now - MIN, why: 'HTTP 403', later: false });
    assert.equal(await feedRefusedHold(env, 'YVR', W.now + 9 * MIN + 1000), null, 'over at ten minutes');
    await env.FIDS_LIVE_FLIGHTS.put(FEED_REFUSED_PREFIX + 'MAN', JSON.stringify({ v: 1, at: W.now + 5 * MIN, why: 'HTTP 403' }));
    assert.equal(await feedRefusedHold(env, 'MAN', W.now), null, 'a record dated ahead of the clock holds nothing');
  });
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, 'workers', 'wrangler.fids-proxy.jsonc'), 'utf8'), /"crons"/);
  // (tests/provider-ban.test.js holds the rest: no cron, no scheduled work.)
  // Every road to an airport goes through the hold: the guard, the far-end lookups, the dock probe.
  assert.match(WORKER_SRC, /const hold = fast \? null : await feedRefusedHold\(env, code, now\);/);
  assert.match(WORKER_SRC, /if \(!h\.farShared\) return feedFarAsk\(env, code, \(\) => h\.list\(dir, env\)\);/);
  for (const own of ['handleYyzFids', 'handleYulFids', 'handleYhuFids', 'handleYtzFids']) {
    assert.match(WORKER_SRC, new RegExp(`await ask\\(\\(\\) => own\\(${own}`), own + ' is asked through feedFarAsk');
  }
  const dock = WORKER_SRC.slice(WORKER_SRC.indexOf('async function feedDockAuto('), WORKER_SRC.indexOf('__name(feedDockAuto'));
  assert.match(dock, /await feedRefusedHold\(env, code, now\)/);
  assert.ok(dock.indexOf('feedRefusedHold') < dock.indexOf('_feedProbeAt.set'), 'held before the probe is stamped');
});
