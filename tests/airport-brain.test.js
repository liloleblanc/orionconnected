'use strict';

// ══════════════════════════════════════════════════════════════════════════
// ONE BRAIN PER AIRPORT (v24290, step 3a of the screens plan)
//
// workers/airport-brain.js keeps a version for the config, the dock, the
// screens and the flights of one airport; fids-proxy.js gives it its
// readers, the route GET /brain/<IATA> and the pokes of the write handlers.
//
//   - versions move only on a real change, or a poke while someone asks
//   - the alarm runs every 30 s while asked and stops three minutes after
//     the last ask; a poke to a brain nobody asks writes nothing
//   - the readers read the stores only: no feed, no paid lookup, no fetch
//   - the route: validation, the 5-second hold, the failure answer
//   - the binding and the migration are in the proxy config
//
// Every store and namespace here is an in-memory fake. Passwords and
// signing secrets are made up for the run.
// ══════════════════════════════════════════════════════════════════════════
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const brainPath = path.join(ROOT, 'workers', 'airport-brain.js');
const workerPath = path.join(ROOT, 'workers', 'fids-proxy.js');
const WORKER = fs.readFileSync(workerPath, 'utf8');
const BRAIN_SRC = fs.readFileSync(brainPath, 'utf8');
const WRANGLER = fs.readFileSync(path.join(ROOT, 'workers', 'wrangler.fids-proxy.jsonc'), 'utf8');
const CORE = fs.readFileSync(path.join(ROOT, 'fids-current', 'js', 'fids-core.js'), 'utf8');

const MIN = 60000;

// The storage and alarm API of a Durable Object, in memory.
function fakeCtx() {
  const data = new Map();
  const st = { data, alarm: null, puts: 0, gets: 0, alarmSets: 0 };
  st.storage = {
    async get(k) { st.gets++; return data.has(k) ? structuredClone(data.get(k)) : undefined; },
    async put(k, v) { st.puts++; data.set(k, structuredClone(v)); },
    async getAlarm() { return st.alarm; },
    async setAlarm(t) { st.alarmSets++; st.alarm = t; },
    async deleteAlarm() { st.alarm = null; }
  };
  return st;
}

// A brain on a clock the test moves. `fps` is what the stores say now.
async function brain(fps, ctx) {
  const { AirportBrainCore } = await import(brainPath);
  const c = ctx || fakeCtx();
  const reads = { n: 0, fail: false };
  const read = async (env, ap) => {
    reads.n++;
    if (reads.fail) throw new Error('store down');
    assert.equal(ap, 'YQM');
    return { ...fps };
  };
  const b = new AirportBrainCore(c, {}, read);
  let t = Date.UTC(2026, 11, 25, 12, 0, 0);
  b.clock = () => t;
  // the runtime calls alarm() at (or after) the time set
  const fireAlarm = async () => { c.alarm = null; await b.alarm(); };
  return { b, c, reads, fps, at: () => t, move: (ms) => { t += ms; }, fireAlarm };
}
const ask = async (w) => (await w.b.fetch(new Request('https://brain/ask?ap=YQM'))).json();
const poke = async (w, part) => (await w.b.fetch(new Request('https://brain/poke?ap=YQM&part=' + part, { method: 'POST' }))).json();

test('the first ask reads the stores, answers a version for each part, and sets the alarm 30 s on', async () => {
  const w = await brain({ config: 'c1', dock: 'd1', screens: 's1', flights: 'f1' });
  const a = await ask(w);
  assert.equal(a.ap, 'YQM');
  assert.deepEqual(Object.keys(a.v), ['config', 'dock', 'screens', 'flights']);
  for (const p of Object.keys(a.v)) assert.ok(Number.isFinite(a.v[p]) && a.v[p] > 0, p);
  assert.equal(a.t, w.at());
  assert.equal(w.reads.n, 1);
  assert.equal(w.c.alarm, w.at() + 30000);
});

test('versions move only for a part whose fingerprint changed', async () => {
  const w = await brain({ config: 'c1', dock: 'd1', screens: 's1', flights: 'f1' });
  const a = await ask(w);
  w.move(30000); await w.fireAlarm();
  const b = await ask(w);
  assert.deepEqual(b.v, a.v, 'nothing changed: the same versions');
  w.fps.flights = 'f2';
  w.move(30000); await w.fireAlarm();
  const c = await ask(w);
  assert.notEqual(c.v.flights, a.v.flights, 'the flights moved');
  assert.ok(c.v.flights > a.v.flights, 'always upward');
  for (const p of ['config', 'dock', 'screens']) assert.equal(c.v[p], a.v[p], p + ' stayed');
});

test('an ask inside 60 s of the last read answers from memory, and the time of the ask is written at most once a minute', async () => {
  const w = await brain({ config: 'c1', dock: 'd1', screens: 's1', flights: 'f1' });
  await ask(w);
  const puts = w.c.puts;
  for (let i = 0; i < 3; i++) { w.move(15000); await ask(w); }
  assert.equal(w.reads.n, 1, 'no new read: the alarm keeps it fresh');
  assert.equal(w.c.puts, puts, 'asks inside the minute write nothing');
  w.move(20000); await ask(w);   // 65 s after the first
  assert.equal(w.c.puts, puts + 1, 'the minute passed: the time of the ask is kept once');
});

test('the alarm reads again every 30 s while asked, and stops three minutes after the last ask', async () => {
  const w = await brain({ config: 'c1', dock: 'd1', screens: 's1', flights: 'f1' });
  await ask(w);
  let ticks = 0;
  while (w.c.alarm !== null && ticks < 100) {
    w.move(w.c.alarm - w.at());
    await w.fireAlarm();
    ticks++;
  }
  assert.equal(w.c.alarm, null, 'the alarm is not set again');
  // 3 minutes of 30-second ticks, then the one that finds it idle
  assert.ok(ticks >= 6 && ticks <= 8, 'ticks: ' + ticks);
  const { BRAIN_IDLE_MS } = await import(brainPath);
  assert.equal(BRAIN_IDLE_MS, 3 * MIN, 'a screen asks every 15 s: three minutes of silence is nobody there');
  assert.equal(w.reads.n, 1 + ticks - 1, 'every tick but the last read the stores');
  // a new ask wakes it again
  w.move(5 * MIN);
  await ask(w);
  assert.equal(w.c.alarm, w.at() + 30000);
  assert.equal(w.reads.n, ticks + 1, 'and reads at once: what it knew is old');
});

test('a brain woken from storage keeps its versions and the time of the last ask', async () => {
  const w = await brain({ config: 'c1', dock: 'd1', screens: 's1', flights: 'f1' });
  const a = await ask(w);
  // evicted: a new instance on the same storage, woken by its alarm
  const w2 = await brain(w.fps, w.c);
  w2.move(w.at() - w2.at() + 30000);
  await w2.fireAlarm();
  assert.equal(w2.c.alarm, w2.at() + 30000, 'still asked: the alarm goes on');
  const b = await ask(w2);
  assert.deepEqual(b.v, a.v);
  // and three minutes on from that ask, asleep
  w2.move(3 * MIN + 1000);
  await w2.fireAlarm();
  assert.equal(w2.c.alarm, null);
});

test('a store that cannot be read keeps what the brain knew', async () => {
  const w = await brain({ config: 'c1', dock: 'd1', screens: 's1', flights: 'f1' });
  const a = await ask(w);
  w.reads.fail = true;
  w.move(30000); await w.fireAlarm();
  assert.equal(w.c.alarm, w.at() + 30000, 'the alarm goes on');
  assert.deepEqual((await ask(w)).v, a.v);
  // one part left out of the answer (undefined): kept as well
  w.reads.fail = false;
  w.fps.dock = undefined;
  w.fps.config = 'c2';
  w.move(30000); await w.fireAlarm();
  const c = await ask(w);
  assert.equal(c.v.dock, a.v.dock);
  assert.notEqual(c.v.config, a.v.config);
});

test('a poke moves the version at once while asked; to a brain nobody asks it writes nothing', async () => {
  const w = await brain({ config: 'c1', dock: 'd1', screens: 's1', flights: 'f1' });
  const a = await ask(w);
  w.move(1000);
  assert.deepEqual(await poke(w, 'config'), { poked: true });
  const b = await ask(w);
  assert.ok(b.v.config > a.v.config, 'the screens see it on their next ask');
  assert.equal(b.v.screens, a.v.screens);
  assert.deepEqual(await poke(w, 'weather'), { poked: false }, 'no such part');
  // idle
  w.move(11 * MIN);
  const puts = w.c.puts;
  assert.deepEqual(await poke(w, 'config'), { poked: false });
  assert.equal(w.c.puts, puts, 'no write');
  // a brain never asked at all
  const fresh = await brain({ config: 'c1' });
  assert.deepEqual(await poke(fresh, 'dock'), { poked: false });
  assert.equal(fresh.c.puts, 0);
});

test('a part not watched at the airport answers null', async () => {
  const { BRAIN_UNWATCHED } = await import(brainPath);
  const w = await brain({ config: 'c1', dock: 'd1', screens: 's1', flights: BRAIN_UNWATCHED });
  const a = await ask(w);
  assert.equal(a.v.flights, null);
  assert.deepEqual(await poke(w, 'flights'), { poked: false });
});

test('the brain answers its two paths only, for an airport code only', async () => {
  const w = await brain({ config: 'c1' });
  assert.equal((await w.b.fetch(new Request('https://brain/ask?ap=yqm1'))).status, 400);
  assert.equal((await w.b.fetch(new Request('https://brain/ask'))).status, 400);
  assert.equal((await w.b.fetch(new Request('https://brain/other?ap=YQM'))).status, 404);
  const r = await w.b.fetch(new Request('https://brain/ask?ap=yqm'));
  assert.equal(r.status, 200, 'lower case is the same airport');
  assert.equal(r.headers.get('Cache-Control'), 'no-store');
});

test('versions are times, so a brain started again from nothing never repeats one', async () => {
  const { brainNextVersion } = await import(brainPath);
  assert.equal(brainNextVersion(0, 1700000000000), 1700000000000);
  assert.equal(brainNextVersion(1700000000005, 1700000000000), 1700000000006);
});

// ── the readers of fids-proxy.js ─────────────────────────────────────────

function kv(entries) {
  const m = new Map(Object.entries(entries || {}));
  const asked = [];
  return {
    m, asked,
    async get(k, o) {
      asked.push(k);
      const v = m.has(k) ? m.get(k) : null;
      const type = typeof o === 'string' ? o : o && o.type;
      return v != null && type === 'json' ? JSON.parse(v) : v;
    },
    async put(k, v) { m.set(k, String(v)); },
    async delete(k) { m.delete(k); }
  };
}

function noFetch() {
  const real = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (u) => { calls.push(String(u && u.url || u)); throw new Error('the brain must not fetch'); };
  return { calls, restore: () => { globalThis.fetch = real; } };
}

test('the readers fingerprint the four parts from the stores only, and never fetch; the Moncton brain asks only the board site for its takeoff notes', async () => {
  const mod = await import(workerPath);
  const now = Date.now();
  const users = kv({
    'airport:YHZ': JSON.stringify({ font: 'a', updatedAt: 1 }),
    'dry-dock': JSON.stringify({ v: 1, docked: ['SYD'] }),
    'screens': JSON.stringify({ v: 1, screens: {
      AAAA22: { airport: 'YHZ', board: 'gids', gate: '1' },
      BBBB22: { airport: 'YQM', board: 'fids' } } }),
    'feed-health': JSON.stringify({ v: 1, feeds: {} })
  });
  const doc = (h) => JSON.stringify({ v: 1, at: now, h, n: 3, p: '[]' });
  const live = kv({ 'fg:v1:YHZ:win:dep': doc('a'), 'fg:v1:YHZ:win:arr': doc('b') });
  const f = noFetch();
  try {
    const env = { FIDS_USERS: users, FIDS_LIVE_FLIGHTS: live };
    const one = await mod.brainRead(env, 'YHZ', now);
    for (const p of ['config', 'dock', 'screens', 'flights']) assert.equal(typeof one[p], 'string', p);
    assert.deepEqual(await mod.brainRead(env, 'YHZ', now), one, 'the same stores, the same fingerprints');
    // another airport's screen line changes nothing here
    const s = JSON.parse(users.m.get('screens'));
    s.screens.BBBB22.gate = '9';
    users.m.set('screens', JSON.stringify(s));
    assert.equal((await mod.brainRead(env, 'YHZ', now)).screens, one.screens);
    s.screens.AAAA22.gate = '2';
    users.m.set('screens', JSON.stringify(s));
    assert.notEqual((await mod.brainRead(env, 'YHZ', now)).screens, one.screens, 'its own line does');
    // a new shared copy of the arrivals moves the flights; its time alone does not
    live.m.set('fg:v1:YHZ:win:arr', JSON.stringify({ v: 1, at: now + 5000, h: 'b', n: 3, p: '[]' }));
    assert.equal((await mod.brainRead(env, 'YHZ', now)).flights, one.flights, 'rewritten, same list');
    live.m.set('fg:v1:YHZ:win:arr', doc('c'));
    assert.notEqual((await mod.brainRead(env, 'YHZ', now)).flights, one.flights);
    // an airport docked by its feed health moves the dock
    users.m.set('feed-health', JSON.stringify({ v: 1, feeds: { YHZ: { state: 'blocked', since: now - 2 * 3600000 } } }));
    assert.notEqual((await mod.brainRead(env, 'YHZ', now)).dock, one.dock);
    // a record that does not read is left out, never a guess
    users.m.set('screens', '{not json');
    assert.equal('screens' in (await mod.brainRead(env, 'YHZ', now)), false);
    // only these keys were ever read
    const read = new Set([...users.asked, ...live.asked]);
    assert.deepEqual([...read].sort(), ['airport:YHZ', 'dry-dock', 'feed-health', 'fg:v1:YHZ:win:arr', 'fg:v1:YHZ:win:dep', 'screens']);
    // and no other airport's brain makes one either (v24294: only Moncton's reads the takeoff notes)
    for (const ap of ['YHZ', 'YUL', 'MCO', 'SYD', 'LGA', 'YYZ', 'TPA', 'MIA']) await mod.brainRead(env, ap, now);
    assert.deepEqual(f.calls, [], 'no request left the worker');
  } finally { f.restore(); }
  // v24294 — Moncton: its config, dock and screens, and of the flights its two
  // copies and the live note (the folds of our own data, yqmBrainFoldMark);
  // the one request is the board site's takeoff notes
  mod.yqmServeReset(); mod.liveMoveReset();
  users.m.set('screens', JSON.stringify({ v: 1, screens: {} }));
  users.asked.length = 0; live.asked.length = 0;
  live.m.set('fg:v1:YQM:cyqm:departures', JSON.stringify({ v: 1, at: now, h: 'd', n: 0, p: '[]' }));
  live.m.set('fg:v1:YQM:cyqm:arrivals', JSON.stringify({ v: 1, at: now, h: 'a', n: 0, p: '[]' }));
  const real = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (u) => { calls.push(String(u && u.url || u)); return new Response(JSON.stringify({ ap: 'YQM', now: 0, takeoffs: [] }), { status: 200 }); };
  try {
    const { BRAIN_UNWATCHED } = await import(brainPath);
    const env = { FIDS_USERS: users, FIDS_LIVE_FLIGHTS: live };
    const yqm = await mod.brainRead(env, 'YQM', now);
    for (const p of ['config', 'dock', 'screens', 'flights']) assert.equal(typeof yqm[p], 'string', p);
    assert.notEqual(yqm.flights, BRAIN_UNWATCHED, 'Moncton is watched');
    assert.deepEqual([...new Set(live.asked)].sort(), ['fg:v1:YQM:cyqm:arrivals', 'fg:v1:YQM:cyqm:departures', 'live:v1:YQM:arr']);
    assert.deepEqual(calls, [mod.YQM_TAKEOFFS_URL], 'the board site\'s notes, nothing else');
    // a copy that changes moves nothing: only the folds do (tests/yqm-one-status.test.js)
    live.m.set('fg:v1:YQM:cyqm:arrivals', JSON.stringify({ v: 1, at: now + 1, h: 'b', n: 0, p: '[]' }));
    assert.equal((await mod.brainRead(env, 'YQM', now + 1000)).flights, yqm.flights);
  } finally { globalThis.fetch = real; mod.yqmServeReset(); mod.liveMoveReset(); }
});

test('flights are watched through the shared copy the boards read, and not where there is none', async () => {
  const mod = await import(workerPath);
  // v24294 — Moncton asks cyqm.ca on each load (FEED_FAST): its two copies are
  // read for the folds of our own data on them only (brainRead), so a copy that
  // moves sends no screen to cyqm.ca
  assert.deepEqual(mod.brainFlightKeys('YQM'), ['fg:v1:YQM:cyqm:departures', 'fg:v1:YQM:cyqm:arrivals']);
  assert.deepEqual(mod.brainFlightKeys('yqm'), ['fg:v1:YQM:cyqm:departures', 'fg:v1:YQM:cyqm:arrivals']);
  assert.match(WORKER, /const FEED_FAST = \{ YQM: true \};/);
  assert.match(WORKER, /if \(c === "MIA" \|\| c === "TPA"\) return \[\];\n  if \(c === "YQM"\) return \["fg:v1:YQM:cyqm:departures", "fg:v1:YQM:cyqm:arrivals"\];\n  if \(FEED_FAST\[c\]\) return \[\];/);
  assert.match(WORKER, /else if \(live && ap === "YQM"\) \{[\s\S]{0,400}out\.flights = brainHash\(JSON\.stringify\(\["yqm-folds", await yqmBrainFoldMark\(env, docs, now\)\]\)\);/);
  assert.deepEqual(mod.brainFlightKeys('YHZ'), ['fg:v1:YHZ:win:dep', 'fg:v1:YHZ:win:arr']);
  for (const own of ['YYZ', 'YUL', 'YHU', 'YTZ', 'LGA', 'JFK', 'EWR', 'MCO']) {
    assert.deepEqual(mod.brainFlightKeys(own), [`fg:v1:${own}:list:dep`, `fg:v1:${own}:list:arr`], own);
  }
  assert.deepEqual(mod.brainFlightKeys('SYD'), ['fg:v1:SYD:win:dep', 'fg:v1:SYD:win:arr']);
  assert.deepEqual(mod.brainFlightKeys('MIA'), [], 'Miami boards read /miafids first');
  assert.deepEqual(mod.brainFlightKeys('TPA'), [], 'Tampa is read by the browser');
  const { BRAIN_UNWATCHED } = await import(brainPath);
  const r = await mod.brainRead({ FIDS_USERS: kv({}), FIDS_LIVE_FLIGHTS: kv({}) }, 'TPA', Date.now());
  assert.equal(r.flights, BRAIN_UNWATCHED);
});

test('the brain reads and never asks a feed, a provider or a paid lookup', () => {
  const at = WORKER.indexOf('async function brainRead(');
  const body = WORKER.slice(at, WORKER.indexOf('__name(brainRead,', at));
  assert.ok(at > 0 && body.length > 200);
  assert.doesNotMatch(body, /\bfetch\s*\(|feedGuard|feedDockAuto|feedProbe|feedProducerFor|FEED_OWN_ROUTES\[[^\]]*\]\(|\.list\(|yqmArrSweep|yqmCyqmText|fr24|adbFetch|\.put\(|\.delete\(/i);
  // v24294 — what it calls at Moncton: the one request is the board site's
  // takeoff notes, and nothing of a feed, a position or a store write
  const fnBody = (name) => {
    const i = WORKER.search(new RegExp('\\n(async )?function ' + name + '\\('));
    assert.ok(i > 0, name);
    return WORKER.slice(i, WORKER.indexOf('\n__name(' + name + ',', i));
  };
  const calls = ['yqmBrainFoldMark', 'yqmTakeoffsLoad', 'yqmTakeoffsRead', 'yqmMarkSeen', 'liveMoveLoad', 'yqmLiveFold', 'yqmFoldTakeoffs'].map(fnBody).join('\n');
  assert.equal((calls.match(/\bfetch\s*\(/g) || []).length, 1, 'one request');
  assert.match(calls, /\bfetch\(YQM_TAKEOFFS_URL, /);
  assert.match(WORKER, /\nconst YQM_TAKEOFFS_URL = "https:\/\/fids\.orionconnected\.com\/traffic\/YQM\/takeoffs";\n/);
  // (a touchdown note says by: "fr24", which is no call)
  assert.doesNotMatch(calls, /feedGuard|yqmCyqmText|yqmArrSweep|flightradar|fr24\w*\s*\(|adsb|acinfo|\.put\(|\.delete\(|\.list\(/i);
  // and the core has no store or network of its own
  assert.doesNotMatch(BRAIN_SRC, /\bfetch\s*\(\s*["'`]http|FIDS_LIVE_FLIGHTS|FIDS_USERS|flightradar|aerodatabox/i);
  // the cron keeps its one job (tests/provider-ban.test.js): no brain in it
  const sched = WORKER.indexOf('async scheduled(event, env, ctx) {');
  assert.doesNotMatch(WORKER.slice(sched, WORKER.indexOf('return;', sched)), /brain/i);
});

// ── the airports with a brain ────────────────────────────────────────────

function clientCodes() {
  const start = CORE.indexOf('const FIDS_LIVE_AIRPORTS = new Set([');
  const end = CORE.indexOf(']);', start);
  return [...CORE.slice(start, end).matchAll(/'([A-Z0-9]{3})'/g)].map((m) => m[1]);
}

test('exactly the airports the boards offer have a brain', async () => {
  const mod = await import(workerPath);
  const served = mod.brainServedAirports();
  assert.deepEqual([...served].sort(), [...new Set(clientCodes())].sort());
  for (const c of served) assert.equal(mod.brainAirportOk(c), true, c);
  for (const c of ['YVR', 'MAN', 'XXX', 'ZZZ', '', 'YQMX', 'yq', '12A', 'PRO', 'CON']) assert.equal(mod.brainAirportOk(c), false, JSON.stringify(c));
  assert.equal(mod.brainAirportOk('yqm'), true);
  assert.ok(served.length < 100, 'a bounded set');
});

// ── the config ───────────────────────────────────────────────────────────

function jsonc(src) {
  // comments out, outside strings
  let out = '', i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === '"') { const j = src.indexOf('"', i + 1); let k = j; while (src[k - 1] === '\\') k = src.indexOf('"', k + 1); out += src.slice(i, k + 1); i = k + 1; continue; }
    if (c === '/' && src[i + 1] === '/') { i = src.indexOf('\n', i); if (i < 0) break; continue; }
    if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i) + 2; continue; }
    out += c; i++;
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, '$1'));
}

test('the proxy config binds the brain and creates its class with a SQLite migration', () => {
  const cfg = jsonc(WRANGLER);
  assert.equal(cfg.main, 'fids-proxy.js');
  const b = (cfg.durable_objects && cfg.durable_objects.bindings) || [];
  assert.deepEqual(b, [{ name: 'AIRPORT_BRAIN', class_name: 'AirportBrain' }]);
  assert.ok(Array.isArray(cfg.migrations) && cfg.migrations.length >= 1);
  const made = cfg.migrations.find((m) => (m.new_sqlite_classes || []).includes('AirportBrain'));
  assert.ok(made && typeof made.tag === 'string' && made.tag, 'a tagged migration creates it');
  assert.equal(cfg.migrations.some((m) => (m.new_classes || []).includes('AirportBrain')), false, 'SQLite-backed, not the old storage');
  // the one schedule is unchanged (tests/provider-ban.test.js)
  assert.deepEqual(cfg.triggers, { crons: ['* * * * *'] });
  // exported under that name from the entry Workers Builds deploys
  assert.match(WORKER, /^export \{\n {2}fids_proxy_default as default,\n {2}AirportBrain,/m);
  assert.match(WORKER, /^class AirportBrain extends AirportBrainCore \{/m);
  assert.match(WORKER, /^import \{ AirportBrainCore, BRAIN_UNWATCHED, brainHash \} from "\.\/airport-brain\.js";$/m);
  // the board Worker has no brain and needs none: the route answers 503 there
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, 'wrangler.jsonc'), 'utf8'), /durable_objects|migrations/);
  // but the fids-proxy branch builds upload the root entry under the proxy
  // name, so it must keep exporting the class
  assert.match(fs.readFileSync(path.join(ROOT, 'worker-entry.js'), 'utf8'),
    /^export \{ AirportBrain \} from "\.\/workers\/fids-proxy\.js";$/m);
});

test('the class the runtime builds is the core with the worker readers', async () => {
  const mod = await import(workerPath);
  const ctx = fakeCtx();
  const env = { FIDS_USERS: kv({ 'airport:YHZ': '{"font":"x"}' }), FIDS_LIVE_FLIGHTS: kv({}) };
  const f = noFetch();
  try {
    const b = new mod.AirportBrain(ctx, env);
    const r = await b.fetch(new Request('https://brain/ask?ap=YHZ'));
    const j = await r.json();
    assert.equal(j.ap, 'YHZ');
    assert.ok(Number.isFinite(j.v.config) && Number.isFinite(j.v.flights));
    assert.ok(ctx.alarm > Date.now());
    assert.deepEqual(f.calls, []);
  } finally { f.restore(); }
});

test('the operations brief says what the migration changes', () => {
  const doc = fs.readFileSync(path.join(ROOT, 'docs', 'OPERATIONS-BRIEF.md'), 'utf8');
  assert.match(doc, /\*\*Only `wrangler deploy` applies it\.\*\*/);
  assert.match(doc, /\*\*Rollback stops at it\.\*\*/);
  assert.match(doc, /\*\*No preview URLs\.\*\*/);
  assert.match(doc, /\*\*The branch builds upload the root entry\.\*\*/);
  assert.match(doc, /npx wrangler deploy -c workers\/wrangler\.fids-proxy\.jsonc/);
  assert.match(doc, /AIRPORT_BRAIN {6}DO {2}AirportBrain \(v1-airport-brain\)/);
});

// ── the route ────────────────────────────────────────────────────────────

function fakeBrains(answer) {
  const calls = [];
  return {
    calls,
    idFromName(name) { return { name }; },
    get(id) {
      return { async fetch(u, init) {
        calls.push({ name: id.name, url: String(u), method: (init && init.method) || 'GET' });
        return answer(id.name, String(u));
      } };
    }
  };
}
const brainAnswer = (ap) => new Response(JSON.stringify({ ap, v: { config: 11, dock: 12, screens: 13, flights: 14 }, t: Date.now() }), { headers: { 'Content-Type': 'application/json' } });

async function route(p, env, init) {
  const mod = await import(workerPath);
  const waits = [];
  const res = await mod.default.fetch(new Request('https://fids-proxy.test' + p, init), env, { waitUntil(x) { waits.push(x); } });
  await Promise.all(waits);
  return res;
}

test('GET /brain/<IATA> answers the versions and the time, with CORS, held 5 seconds', async () => {
  const realCaches = globalThis.caches;
  const edge = new Map();
  globalThis.caches = { default: {
    async match(k) { const e = edge.get(String(k)); return e ? new Response(e.body, { headers: e.headers }) : undefined; },
    async put(k, r) { edge.set(String(k), { body: await r.text(), headers: Object.fromEntries(r.headers) }); }
  } };
  try {
    const ns = fakeBrains((name) => brainAnswer(name));
    const env = { AIRPORT_BRAIN: ns };
    const res = await route('/brain/yyc', env, { headers: { Origin: 'https://www.orionconnected.com' } });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('Access-Control-Allow-Origin'), 'https://www.orionconnected.com');
    assert.equal(res.headers.get('Cache-Control'), 'public, max-age=5');
    assert.equal(res.headers.get('X-Brain-Cache'), 'miss');
    const j = await res.json();
    assert.deepEqual(j.v, { config: 11, dock: 12, screens: 13, flights: 14 });
    assert.equal(j.ap, 'YYC');
    assert.ok(Math.abs(j.t - Date.now()) < 5000, 'the time of the server');
    assert.deepEqual(ns.calls.map((c) => c.name), ['YYC'], 'keyed by the IATA code');
    assert.equal(new URL(ns.calls[0].url).pathname, '/ask');
    // held in the Cache API of the location for 5 seconds
    const kept = [...edge.values()][0];
    assert.equal(kept.headers['cache-control'], 'public, max-age=5');
    // asked again: this isolate answers, and the brain is not asked
    const again = await route('/brain/YYC', env);
    assert.equal(again.status, 200);
    assert.equal(again.headers.get('X-Brain-Cache'), 'isolate');
    assert.equal(ns.calls.length, 1);
    // OPTIONS, as every board route
    const pre = await route('/brain/YYC', env, { method: 'OPTIONS', headers: { Origin: 'https://www.orionconnected.com' } });
    assert.equal(pre.status, 204);
    assert.equal(pre.headers.get('Access-Control-Allow-Origin'), 'https://www.orionconnected.com');
  } finally { globalThis.caches = realCaches; }
});

test('another isolate of the same location answers from the Cache API', async () => {
  const realCaches = globalThis.caches;
  const edge = new Map();
  globalThis.caches = { default: {
    async match(k) { const e = edge.get(String(k)); return e ? new Response(e.body, { headers: e.headers }) : undefined; },
    async put() {}
  } };
  try {
    const ns = fakeBrains((name) => brainAnswer(name));
    edge.set('https://fids-proxy.brain.invalid/v1/YEG', {
      body: JSON.stringify({ ap: 'YEG', v: { config: 1, dock: 2, screens: 3, flights: null }, at: Date.now() }),
      headers: { 'x-brain-got': String(Date.now() - 1000) }
    });
    const res = await route('/brain/YEG', { AIRPORT_BRAIN: ns });
    assert.equal(res.headers.get('X-Brain-Cache'), 'hit');
    assert.deepEqual((await res.json()).v, { config: 1, dock: 2, screens: 3, flights: null });
    assert.equal(ns.calls.length, 0);
    // older than 5 seconds: the brain is asked
    edge.set('https://fids-proxy.brain.invalid/v1/YOW', {
      body: JSON.stringify({ ap: 'YOW', v: { config: 1, dock: 2, screens: 3, flights: 4 }, at: Date.now() - 9000 }),
      headers: { 'x-brain-got': String(Date.now() - 9000) }
    });
    const old = await route('/brain/YOW', { AIRPORT_BRAIN: ns });
    assert.equal(old.headers.get('X-Brain-Cache'), 'miss');
    assert.equal(ns.calls.length, 1);
  } finally { globalThis.caches = realCaches; }
});

test('the route refuses what is not an airport with a brain, and never throws', async () => {
  const ns = fakeBrains((name) => brainAnswer(name));
  const env = { AIRPORT_BRAIN: ns };
  for (const p of ['/brain/', '/brain/XXX', '/brain/YVR', '/brain/MAN', '/brain/YQMM', '/brain/YQM/x', '/brain/Y1M', '/brain/..%2F']) {
    const r = await route(p, env);
    assert.equal(r.status, 404, p);
    assert.equal(r.headers.get('Cache-Control'), 'no-store', p);
    assert.ok(r.headers.get('Access-Control-Allow-Origin'), p);
  }
  const post = await route('/brain/YQM', env, { method: 'POST', body: '{}' });
  assert.equal(post.status, 405);
  assert.equal(ns.calls.length, 0, 'no brain was asked for any of them');
});

test('a brain that cannot answer is a 503 the screens fall back on', async () => {
  const cases = [
    ['no binding (the board Worker)', {}],
    ['it throws', { AIRPORT_BRAIN: fakeBrains(() => { throw new Error('down'); }) }],
    ['it fails', { AIRPORT_BRAIN: fakeBrains(() => new Response('x', { status: 500 })) }],
    ['it answers nonsense', { AIRPORT_BRAIN: fakeBrains(() => new Response('{"ap":"ZZZ"}')) }],
    ['it answers not JSON', { AIRPORT_BRAIN: fakeBrains(() => new Response('<html>')) }],
    ['a broken namespace', { AIRPORT_BRAIN: { idFromName() { throw new Error('x'); } } }]
  ];
  const codes = ['YXE', 'YQR', 'YYJ', 'YQT', 'YXX', 'YLW'];   // one each: no answer is held from another case
  for (let i = 0; i < cases.length; i++) {
    const [what, env] = cases[i];
    const r = await route('/brain/' + codes[i], env);
    assert.equal(r.status, 503, what);
    assert.equal(r.headers.get('Cache-Control'), 'no-store', what);
    assert.ok(r.headers.get('Access-Control-Allow-Origin'), what);
    assert.equal((await r.json()).error, 'Brain unavailable', what);
  }
});

test('a brain that does not answer in 4 seconds is a 503', async () => {
  const env = { AIRPORT_BRAIN: fakeBrains(() => new Promise(() => {})) };
  const t0 = Date.now();
  const r = await route('/brain/YYT', env);
  assert.equal(r.status, 503);
  assert.ok(Date.now() - t0 < 6000);
});

// ── the pokes ────────────────────────────────────────────────────────────

test('a poke goes to each served airport once, and a missing binding is no error', async () => {
  const mod = await import(workerPath);
  const ns = fakeBrains(() => new Response('{"poked":true}'));
  await mod.brainPoke({ AIRPORT_BRAIN: ns }, ['yqm', 'YQM', 'XXX', null, 'YHZ'], 'config');
  assert.deepEqual(ns.calls.map((c) => [c.name, c.method, new URL(c.url).pathname, new URL(c.url).searchParams.get('part')]),
    [['YQM', 'POST', '/poke', 'config'], ['YHZ', 'POST', '/poke', 'config']]);
  await mod.brainPoke({}, ['YQM'], 'config');
  await mod.brainPoke({ AIRPORT_BRAIN: fakeBrains(() => { throw new Error('down'); }) }, ['YQM'], 'dock');
});

function fakeUsers() {
  const m = new Map();
  return {
    m,
    async get(k, o) { const v = m.has(k) ? m.get(k) : null; const t = typeof o === 'string' ? o : o && o.type; return v != null && t === 'json' ? JSON.parse(v) : v; },
    async put(k, v) { m.set(k, String(v)); },
    async delete(k) { m.delete(k); },
    async list(o) { const p = (o && o.prefix) || ''; return { keys: [...m.keys()].filter((k) => k.startsWith(p)).map((name) => ({ name })), list_complete: true }; }
  };
}

test('the write handlers poke the brains of what they changed', async () => {
  const mod = await import(workerPath);
  const PASS = crypto.randomBytes(12).toString('hex');
  const salt = crypto.randomBytes(16);
  const users = fakeUsers();
  users.m.set('user:admin', JSON.stringify({ role: 'admin', displayName: 'admin', password: { alg: 'pbkdf2-sha256', salt: salt.toString('base64'), iterations: 1000,
    hash: crypto.pbkdf2Sync(PASS, salt, 1000, 32, 'sha256').toString('base64') } }));
  const ns = fakeBrains(() => new Response('{"poked":true}'));
  const env = { FIDS_USERS: users, JWT_SECRET: crypto.randomBytes(24).toString('hex'), AIRPORT_BRAIN: ns };
  const call = async (method, p, body, token) => {
    const headers = { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.9' };
    if (token) headers.Authorization = 'Bearer ' + token;
    const res = await mod.default.fetch(new Request('https://fids-proxy.test' + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env, { waitUntil() {} });
    return { status: res.status, json: await res.json().catch(() => null) };
  };
  const token = (await call('POST', '/auth/login', { username: 'admin', password: PASS })).json.token;
  assert.ok(token);
  const pokes = () => ns.calls.splice(0).map((c) => c.name + ':' + new URL(c.url).searchParams.get('part'));

  assert.equal((await call('PUT', '/api/airport-config/YQM', { font: '' }, token)).status, 200);
  assert.deepEqual(pokes(), ['YQM:config']);

  assert.equal((await call('PUT', '/api/screens/ABCD23', { airport: 'YQM', board: 'gids', name: 'Gate 1', gate: '1' }, token)).status, 200);
  assert.deepEqual(pokes(), ['YQM:screens']);
  // moved to another airport: both brains are told
  assert.equal((await call('PUT', '/api/screens/ABCD23', { airport: 'YHZ', board: 'fids', name: 'Hall' }, token)).status, 200);
  assert.deepEqual(pokes().sort(), ['YHZ:screens', 'YQM:screens']);
  assert.equal((await call('DELETE', '/api/screens/ABCD23', undefined, token)).status, 200);
  assert.deepEqual(pokes(), ['YHZ:screens']);

  // the dock is the same for every airport: every brain is told
  assert.equal((await call('PUT', '/api/dry-dock', { docked: ['SYD'] }, token)).status, 200);
  const dock = pokes();
  assert.deepEqual(dock.sort(), mod.brainServedAirports().map((c) => c + ':dock').sort());

  // a refused write pokes nothing
  assert.equal((await call('PUT', '/api/airport-config/YQM', { font: '' })).status, 401);
  assert.deepEqual(pokes(), []);
});

test('every writer of the config, the screens and the dock pokes after its write', () => {
  // read from the source, so a new writer without a poke is seen
  const count = (re) => (WORKER.match(re) || []).length;
  const writes = count(/FIDS_USERS\.put\(`airport:\$\{|FIDS_USERS\.put\("airport:" \+|studioPut\(env, "screens"|FIDS_USERS\.put\("screens"|FIDS_USERS\.put\("dry-dock"/g);
  assert.equal(writes, 11, 'the writers of the three records (update this count with a poke when one is added)');
  assert.equal(count(/await brainPoke\(env, /g), 11, 'one poke for each');
});

test('the board loads no brain in the Studio preview and keeps the polls when there is none', () => {
  assert.match(CORE, /if \(window\.boardDesign && window\.boardDesign\.studio\) return;\n {2}_fidsBrain = window\.ocBrain\.createBrainAsker\(/);
});
