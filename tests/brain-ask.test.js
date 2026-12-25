'use strict';

// ══════════════════════════════════════════════════════════════════════════
// THE ASK OF A SCREEN TO THE BRAIN OF ITS AIRPORT (v24290)
//
// js/brain-ask.js asks GET /brain/<IATA> every 15 seconds and runs the code
// of a part only when its version moved; when an ask fails, the screen goes
// back to its own polls until one answers again. fids-core.js, the Studio
// TV player and the phone app use it. Here: the scheduler on a fake clock,
// the fallback, and how the board hooks it to its existing code.
// ══════════════════════════════════════════════════════════════════════════
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const FC = path.join(ROOT, 'fids-current');
const ASK_PATH = path.join(FC, 'js', 'brain-ask.js');
const ASK_SRC = fs.readFileSync(ASK_PATH, 'utf8');
const CORE = fs.readFileSync(path.join(FC, 'js', 'fids-core.js'), 'utf8');
const { createBrainAsker, PARTS, DEFAULTS } = require(ASK_PATH);

// A clock and timers the test moves by hand.
function clock(start) {
  let t = start || 1000000;
  let seq = 0;
  const timers = new Map();
  const api = {
    now: () => t,
    setTimeout: (fn, ms) => { const id = ++seq; timers.set(id, { at: t + Math.max(0, ms || 0), fn, id }); return id; },
    clearTimeout: (id) => { timers.delete(id); },
    pending: () => timers.size,
    // move to `ms` later, running every timer that falls due, in order, and
    // letting the promises each one starts settle before the next
    async advance(ms) {
      const end = t + ms;
      for (;;) {
        await flush();
        let next = null;
        for (const x of timers.values()) if (x.at <= end && (!next || x.at < next.at || (x.at === next.at && x.id < next.id))) next = x;
        if (!next) break;
        timers.delete(next.id);
        t = Math.max(t, next.at);
        next.fn();
      }
      t = end;
      await flush();
    },
    jump(ms) { t += ms; }   // the clock moves, no timer runs (a sleeping tab)
  };
  return api;
}
async function flush() { for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r)); }

// The proxy: answers from a queue, or a function of the airport.
function server(answer) {
  const asked = [];
  const fetch = (url, init) => {
    asked.push({ url, init });
    return Promise.resolve(answer(url, asked.length));
  };
  return { fetch, asked };
}
const ok = (ap, v) => ({ ok: true, status: 200, json: async () => ({ ap, v, t: 1 }) });
const fail = (status) => ({ ok: false, status, json: async () => ({ error: 'x' }) });
const v4 = (c, d, s, f) => ({ config: c, dock: d, screens: s, flights: f });

function asker(opts) {
  const c = clock();
  const runs = [];
  const health = [];
  const handlers = {};
  for (const p of PARTS) handlers[p] = (e) => runs.push(p + ':' + e.why + (e.first ? ':first' : ''));
  const a = createBrainAsker(Object.assign({
    base: 'https://proxy.test/',
    airport: () => 'YQM',
    now: c.now, setTimeout: c.setTimeout, clearTimeout: c.clearTimeout,
    onChange: handlers,
    onHealth: (h, i) => health.push(h ? (i.first ? 'up:first' : 'up') : 'down')
  }, opts));
  return { a, c, runs, health };
}

test('it waits 3 seconds, then asks every 15, at the brain of the airport', async () => {
  const s = server(() => ok('YQM', v4(1, 1, 1, 1)));
  const w = asker({ fetch: s.fetch });
  w.a.start();
  await w.c.advance(2999);
  assert.equal(s.asked.length, 0);
  await w.c.advance(1);
  assert.equal(s.asked.length, 1);
  assert.equal(s.asked[0].url, 'https://proxy.test/brain/YQM');
  assert.equal(s.asked[0].init.cache, 'no-store');
  await w.c.advance(60000);
  assert.equal(s.asked.length, 5, 'four a minute');
  assert.equal(DEFAULTS.everyMs, 15000);
});

test('the first answer is the start: health up, the catch-up parts once, no change', async () => {
  const s = server(() => ok('YQM', v4(1, 1, 1, 1)));
  const w = asker({ fetch: s.fetch, catchUp: ['config', 'dock', 'screens'] });
  w.a.start();
  assert.equal(w.a.healthy(), false, 'not before an answer');
  await w.c.advance(3000);
  assert.equal(w.a.healthy(), true);
  assert.deepEqual(w.health, ['up:first']);
  assert.deepEqual(w.runs, ['config:gain:first', 'dock:gain:first', 'screens:gain:first']);
  await w.c.advance(45000);
  assert.deepEqual(w.runs.length, 3, 'the same versions: nothing more runs');
});

test('a part runs when its version moves, and only that part', async () => {
  let v = v4(1, 1, 1, 1);
  const s = server(() => ok('YQM', v));
  const w = asker({ fetch: s.fetch });
  w.a.start();
  await w.c.advance(3000);
  v = v4(1, 2, 1, 1);
  await w.c.advance(15000);
  assert.deepEqual(w.runs, ['dock:change']);
  v = v4(5, 2, 7, 1);
  await w.c.advance(15000);
  assert.deepEqual(w.runs, ['dock:change', 'config:change', 'screens:change']);
  // null (a part the brain does not watch) is a version like any other
  v = v4(5, 2, 7, null);
  await w.c.advance(15000);
  assert.deepEqual(w.runs.slice(3), ['flights:change']);
});

test('a changed part is read once more 65 seconds later when asked to', async () => {
  let v = v4(1, 1, 1, 1);
  const s = server(() => ok('YQM', v));
  const w = asker({ fetch: s.fetch, followUp: { config: true } });
  w.a.start();
  await w.c.advance(3000);
  v = v4(2, 2, 1, 1);
  await w.c.advance(15000);
  assert.deepEqual(w.runs, ['config:change', 'dock:change']);
  await w.c.advance(64999);
  assert.deepEqual(w.runs.length, 2);
  await w.c.advance(1);
  assert.deepEqual(w.runs, ['config:change', 'dock:change', 'config:follow'], 'only the part that asked for it');
  // a second change before the follow-up: one follow-up, 65 s after the last change
  v = v4(3, 2, 1, 1);
  await w.c.advance(15000);
  v = v4(4, 2, 1, 1);
  await w.c.advance(15000);
  await w.c.advance(65000);
  assert.deepEqual(w.runs.slice(3), ['config:change', 'config:change', 'config:follow']);
});

test('a part with a gap runs at most once in it; a change inside it waits for its end', async () => {
  let n = 1;
  const s = server(() => ok('YQM', v4(1, 1, 1, n)));
  const at = [];
  const w = asker({ fetch: s.fetch, gapMs: { flights: 60000 }, onChange: { flights: () => at.push(w.c.now()) } });
  w.a.start();
  await w.c.advance(3000);
  n = 2; await w.c.advance(15000);     // runs at once
  n = 3; await w.c.advance(15000);     // inside the gap: waits
  n = 4; await w.c.advance(15000);     // still inside: the same wait
  assert.equal(at.length, 1);
  await w.c.advance(30000);
  assert.equal(at.length, 2, 'once at the end of the gap');
  assert.equal(at[1] - at[0], 60000);
  await w.c.advance(120000);
  assert.equal(at.length, 2, 'no change since: nothing more');
});

test('a failed ask is health down at once, and the asks back off: 15, 30, 60, then 120 s', async () => {
  let up = true;
  const s = server(() => (up ? ok('YQM', v4(1, 1, 1, 1)) : fail(503)));
  const w = asker({ fetch: s.fetch, catchUp: ['config'] });
  w.a.start();
  await w.c.advance(3000);
  assert.equal(w.a.healthy(), true);
  up = false;
  await w.c.advance(15000);
  assert.equal(w.a.healthy(), false, 'one failure: the polls are back');
  assert.deepEqual(w.health, ['up:first', 'down']);
  const t = [];
  for (let i = 0; i < 6; i++) { const n = s.asked.length; while (s.asked.length === n) await w.c.advance(1000); t.push(w.c.now()); }
  const gaps = t.slice(1).map((x, i) => x - t[i]);
  assert.deepEqual(gaps, [30000, 60000, 120000, 120000, 120000]);
  // it answers again: health up, the catch-up once, and no change counted
  up = true;
  await w.c.advance(120000);
  assert.equal(w.a.healthy(), true);
  assert.deepEqual(w.health, ['up:first', 'down', 'up']);
  assert.deepEqual(w.runs, ['config:gain:first', 'config:gain']);
});

test('every kind of failure counts: network, error status, nonsense, the wrong airport, a timeout', async () => {
  const kinds = [
    () => Promise.reject(new Error('offline')),
    () => fail(500),
    () => ({ ok: true, status: 200, json: async () => { throw new Error('not json'); } }),
    () => ok('YHZ', v4(1, 1, 1, 1)),
    () => ok('YQM', { config: 1, dock: 'x', screens: 1, flights: 1 }),
    () => ok('YQM', { config: 1 }),
    () => new Promise(() => {})   // never answers
  ];
  for (const k of kinds) {
    let first = true;
    const s = server(() => { if (first) { first = false; return ok('YQM', v4(1, 1, 1, 1)); } return k(); });
    const w = asker({ fetch: s.fetch });
    w.a.start();
    await w.c.advance(3000);
    assert.equal(w.a.healthy(), true);
    await w.c.advance(15000 + 8000);
    assert.equal(w.a.healthy(), false, String(k));
    assert.deepEqual(w.runs, [], 'nothing runs on a failure');
    w.a.stop();
  }
});

test('an airport with no brain (404) is asked again only after ten minutes', async () => {
  const s = server(() => fail(404));
  const w = asker({ fetch: s.fetch });
  w.a.start();
  await w.c.advance(3000);
  assert.equal(s.asked.length, 1);
  assert.equal(w.a.healthy(), false);
  await w.c.advance(9 * 60000);
  assert.equal(s.asked.length, 1);
  await w.c.advance(61000);
  assert.equal(s.asked.length, 2);
});

test('a board on another airport starts again from that airport, without counting a change', async () => {
  let ap = 'YQM';
  const s = server((url) => ok(url.slice(-3), url.endsWith('YQM') ? v4(1, 1, 1, 1) : v4(9, 9, 9, 9)));
  const w = asker({ fetch: s.fetch, airport: () => ap, catchUp: ['config'] });
  w.a.start();
  await w.c.advance(3000);
  ap = 'YHZ';
  await w.c.advance(15000);
  assert.equal(s.asked[1].url, 'https://proxy.test/brain/YHZ');
  assert.equal(w.a.healthy(), true);
  assert.deepEqual(w.runs, ['config:gain:first', 'config:gain'], 'caught up for the new airport, no change runs');
});

test('no airport yet, or paused (a phone in the background): no ask', async () => {
  let ap = '';
  let hidden = false;
  const s = server(() => ok('YQM', v4(1, 1, 1, 1)));
  const w = asker({ fetch: s.fetch, airport: () => ap, paused: () => hidden });
  w.a.start();
  await w.c.advance(60000);
  assert.equal(s.asked.length, 0);
  ap = 'YQM';
  await w.c.advance(15000);
  assert.equal(s.asked.length, 1);
  hidden = true;
  await w.c.advance(60000);
  assert.equal(s.asked.length, 1);
  assert.equal(w.a.healthy(), false, 'the last answer grows old: not trusted after 45 s');
});

test('an answer older than 45 seconds is not trusted (timers that slept)', async () => {
  const s = server(() => ok('YQM', v4(1, 1, 1, 1)));
  const w = asker({ fetch: s.fetch });
  w.a.start();
  await w.c.advance(3000);
  assert.equal(w.a.healthy(), true);
  w.c.jump(46000);
  assert.equal(w.a.healthy(), false);
  // and the next answer is a new start (catch up), not a change
  await w.c.advance(1);
  assert.equal(w.a.healthy(), true);
});

test('stop ends the asks and every waiting run', async () => {
  let v = v4(1, 1, 1, 1);
  const s = server(() => ok('YQM', v));
  const w = asker({ fetch: s.fetch, followUp: { config: true } });
  w.a.start();
  await w.c.advance(3000);
  v = v4(2, 1, 1, 1);
  await w.c.advance(15000);
  w.a.stop();
  assert.equal(w.c.pending(), 0);
  await w.c.advance(120000);
  assert.deepEqual(w.runs, ['config:change']);
  assert.equal(w.a.healthy(), false);
});

test('a handler that throws stops nothing', async () => {
  let v = v4(1, 1, 1, 1);
  const s = server(() => ok('YQM', v));
  const w = asker({ fetch: s.fetch, onChange: { config: () => { throw new Error('bad'); } } });
  w.a.start();
  await w.c.advance(3000);
  v = v4(2, 1, 1, 1);
  await w.c.advance(15000);
  await w.c.advance(15000);
  assert.equal(s.asked.length, 3);
  assert.equal(w.a.healthy(), true);
});

test('the file has no words for anybody and draws nothing', () => {
  assert.doesNotMatch(ASK_SRC, /textContent|innerHTML|innerText|document\.(createElement|write)|alert\(/);
  assert.doesNotMatch(ASK_SRC, /fids-proxy\.n-leblanc1984/, 'the address of the proxy is passed in by the page');
});

// ── the board (fids-core.js) ─────────────────────────────────────────────

function lift(src, name) {
  const m = new RegExp('(^|\\n)[ \\t]*(async )?function ' + name + '\\(').exec(src);
  assert.ok(m, 'the source must define ' + name);
  const start = m.index + m[1].length;
  let depth = 0;
  for (let i = src.indexOf('{', start); i < src.length; i++) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') { i = src.indexOf('\n', i); continue; }
    if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i) + 1; continue; }
    if (c === '"' || c === "'" || c === '`') {
      for (i++; i < src.length; i++) { if (src[i] === '\\') { i++; continue; } if (src[i] === c) break; }
      continue;
    }
    if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return src.slice(start, i + 1);
  }
  throw new Error('unterminated ' + name);
}

test('while the brain answers, the 10-second read of the record reads nothing, and the brain and the menu still read it', async () => {
  const fetched = [];
  const ops = [];
  const box = {
    brainOk: true,
    FIDS_API_BASE: 'https://proxy.test',
    _airportConfigCache: {},
    _normAirportCode: (c) => String(c || '').toUpperCase(),
    fetch: async (u) => { fetched.push(u); return { ok: true, json: async () => ({ updatedAt: 1 }) }; },
    _fidsAirportOpsSync: (why) => { ops.push(why); return false; },
    _fidsOpsRepaint: () => {},
    window: { dispatchEvent() {} }, CustomEvent: function () {}, console: { log() {} }
  };
  vm.createContext(box);
  vm.runInContext(lift(CORE, 'refreshAirportConfig') + '\nfunction _fidsBrainOk() { return brainOk; }\nthis.refresh = refreshAirportConfig;', box);
  await box.refresh('YQM');
  assert.deepEqual(fetched, [], 'the poll (the code alone) reads nothing');
  assert.deepEqual(ops, ['poll'], 'the corrections on the rows are still kept up');
  await box.refresh('YQM', 'brain');
  await box.refresh('YQM', 'now');
  assert.equal(fetched.length, 2, 'the brain and the menu read it at once');
  box.brainOk = false;
  await box.refresh('YQM');
  assert.equal(fetched.length, 3, 'no brain: the poll reads it as before');
  assert.match(fs.readFileSync(path.join(FC, 'js', 'menu.js'), 'utf8'), /refreshAirportConfig\(code, 'now'\)/);
});

test('while the brain answers, the 30-second check of the screen line and the dock poll read nothing', () => {
  const fetched = [];
  const box = {
    brainOk: true,
    FIDS_API_BASE: 'https://proxy.test',
    _fidsScreenId: () => 'ABCD23',
    fetch: (u) => { fetched.push(u); return Promise.resolve({ ok: false }); },
    Date
  };
  vm.createContext(box);
  vm.runInContext(lift(CORE, '_fidsScreenFollow') + '\nfunction _fidsBrainOk() { return brainOk; }\nthis.follow = _fidsScreenFollow;', box);
  box.follow();
  assert.equal(fetched.length, 0, 'the timer: nothing');
  box.follow('brain');
  assert.equal(fetched.length, 1, 'the brain: read');
  box.brainOk = false;
  box.follow();
  assert.equal(fetched.length, 2, 'no brain: the timer reads as before');
  assert.match(CORE, /setInterval\(function \(\) \{ try \{ if \(!_fidsBrainOk\(\)\) loadDryDock\(true\); \} catch \(e\) \{\} \}, FIDS_DRY_DOCK_POLL_MS\);/);
  // the timers themselves are as they were
  assert.match(CORE, /setInterval\(_fidsScreenFollow, FIDS_SCREEN_FOLLOW_MS\)/);
  assert.match(CORE, /\}, 10000\);/);
});

const BRAIN_VARS = 'var _fidsBrain = null, _fidsBrainLineWait = null, _fidsBrainLoading = false, FIDS_BRAIN_FLIGHTS_WAIT_MS = 300000, _fidsBrainFlightsAt = 0, _fidsBrainFlightsRef = null, _fidsBrainFlightsTimer = null;\n';
const BRAIN_FNS = ['_fidsBrainOk', '_fidsBrainCode', '_fidsBrainConfig', '_fidsBrainLine', '_fidsBrainAtFirstPage', '_fidsBrainFlights', '_fidsBrainFlightsTry', '_fidsBrainStart'];

test('the board hooks each part to its existing reader', () => {
  let opts = null;
  const calls = [];
  const box = {
    window: { ocBrain: { createBrainAsker: (o) => { opts = o; return { start() { return this; }, healthy: () => true }; } } },
    document: { getElementById: () => ({ value: 'yqm' }) },
    FIDS_API_BASE: 'https://proxy.test',
    FIDS_SCREEN_FOLLOW_MS: 30000,
    FIDS_BRAIN_PAGE_AT: Date.now() - 60000,
    LIVE_MODE: true,
    refreshAirportConfig: (c, ask) => calls.push(['config', c, ask]),
    loadDryDock: (force) => calls.push(['dock', force]),
    _fidsScreenId: () => 'ABCD23',
    _fidsScreenFollow: (ask) => calls.push(['screens', ask]),
    fetchLive: () => { calls.push(['flights']); return Promise.resolve(); },
    setTimeout: (fn, ms) => { calls.push(['wait', ms]); return 1; },
    screenType: 'gate', autoRefreshTimer: 7,
    Date, Promise
  };
  vm.createContext(box);
  vm.runInContext(BRAIN_VARS + BRAIN_FNS.map((n) => lift(CORE, n)).join('\n') + '\nthis.start = _fidsBrainStart; this.ok = _fidsBrainOk;', box);
  box.start();
  assert.ok(opts, 'started');
  assert.equal(opts.base, 'https://proxy.test');
  assert.equal(opts.airport(), 'YQM');
  const plain = (x) => JSON.parse(JSON.stringify(x));   // made in the board's own realm
  assert.deepEqual(plain(opts.gapMs), { flights: 60000 });
  assert.deepEqual(plain(opts.catchUp), ['config', 'dock', 'screens']);
  assert.deepEqual(plain(opts.followUp), { config: true, dock: true, screens: true }, 'the flights are not read twice for one change');
  assert.equal(box.ok(), true);
  opts.onChange.config({ why: 'change' });
  opts.onChange.dock({ why: 'change' });
  opts.onChange.screens({ why: 'change' });
  assert.deepEqual(calls, [['config', 'YQM', 'brain'], ['dock', true], ['screens', 'brain']]);
  calls.length = 0;
  // flights, on a gate: only once the first list is in, then at once
  box.window._initialFetchDone = false;
  opts.onChange.flights({ why: 'change' });
  assert.deepEqual(calls, []);
  box.window._initialFetchDone = true;
  opts.onChange.flights({ why: 'change' });
  assert.deepEqual(calls, [['flights']]);
  // a board younger than 30 seconds waits for its first look at its line
  calls.length = 0;
  box.FIDS_BRAIN_PAGE_AT = Date.now() - 10000;
  opts.onChange.screens({ why: 'gain' });
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'wait');
  assert.ok(calls[0][1] > 19000 && calls[0][1] <= 20000);
});

test('a list board loads a new list when the first page of its departures is on screen, so its pages are never cut short', async () => {
  const loads = [];
  const timers = [];
  const box = {
    window: { _initialFetchDone: true }, LIVE_MODE: true,
    fetchLive: () => { loads.push(box.Date.now()); box.autoRefreshTimer += 1; return Promise.resolve(); },
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    screenType: 'main', viewMode: 'rotate', mode: 'arr', currentPage: 1, _slideIdx: 0, langs: ['en', 'fr'],
    data: { dep: [1, 2], arr: [3] }, _fidsPhoneList: () => false, autoRefreshTimer: 1,
    Date: { now: () => box.t }, t: 1000000, Promise
  };
  vm.createContext(box);
  vm.runInContext(BRAIN_VARS + ['_fidsBrainAtFirstPage', '_fidsBrainFlights', '_fidsBrainFlightsTry'].map((n) => lift(CORE, n)).join('\n') + '\nthis.flights = _fidsBrainFlights;', box);
  const second = async () => { box.t += 1000; const x = timers.shift(); assert.ok(x, 'a timer waits'); assert.equal(x.ms, 1000); x.fn(); await flush(); };
  box.flights();
  assert.deepEqual(loads, [], 'the arrivals are on screen: it waits');
  box.flights();
  assert.equal(timers.length, 1, 'one wait, however many changes');
  await second();
  box.mode = 'dep'; box.currentPage = 0; box._slideIdx = 0;
  await second();
  assert.deepEqual(loads, [], 'the turn is over but its last page is still on screen');
  box._slideIdx = 1;
  await second();
  assert.equal(loads.length, 1, 'the first page of the departures, in its first language: loaded');
  assert.equal(timers.length, 0);
  // the 5-minute refresh loads it first: the wait ends with no load of its own
  box.mode = 'arr';
  box.flights();
  box.autoRefreshTimer += 1;
  await second();
  assert.equal(loads.length, 1);
  assert.equal(timers.length, 0);
  // and a board whose pages never come round stops waiting after 5 minutes
  box.flights();
  for (let i = 0; i < 300; i++) await second();
  assert.equal(timers.length, 1);
  await second();
  assert.equal(timers.length, 0);
  assert.equal(loads.length, 1);
  // one page, one language: at once
  Object.assign(box, { mode: 'dep', currentPage: 0, _slideIdx: 0, langs: ['en'] });
  box.flights();
  assert.equal(loads.length, 2);
  await flush();
  // a board fixed on its arrivals pages within them: its first page
  Object.assign(box, { viewMode: 'arr', mode: 'dep', currentPage: 2, langs: ['en', 'fr'], _slideIdx: 1 });
  box.flights();
  assert.equal(loads.length, 2);
  box.currentPage = 0;
  await second();
  assert.equal(loads.length, 3);
  await flush();
  // a phone list and a gate: at once
  Object.assign(box, { viewMode: 'rotate', mode: 'arr', currentPage: 1, _fidsPhoneList: () => true });
  box.flights();
  assert.equal(loads.length, 4);
  await flush();
  Object.assign(box, { screenType: 'gate', _fidsPhoneList: () => false });
  box.flights();
  assert.equal(loads.length, 5);
});

test('the board starts no brain in a Studio preview, nor without the asker', () => {
  for (const win of [{ ocBrain: { createBrainAsker: () => { throw new Error('must not start'); } }, boardDesign: { studio: true } }, {}]) {
    const box = { window: win, document: {}, FIDS_API_BASE: 'x' };
    vm.createContext(box);
    vm.runInContext('var _fidsBrain = null;\n' + lift(CORE, '_fidsBrainStart') + '\n_fidsBrainStart(); this.b = _fidsBrain;', box);
    assert.equal(box.b, null);
  }
});

test('every new comment of the board is free of apostrophes (the quote counters of other tests)', () => {
  for (const n of ['refreshAirportConfig', '_fidsScreenFollow'].concat(BRAIN_FNS)) {
    const comments = lift(CORE, n).split('\n').filter((l) => /^\s*\/\//.test(l)).join('\n');
    assert.doesNotMatch(comments, /'/, n);
  }
  const at = CORE.indexOf('// -- THE BRAIN OF THE AIRPORT (v24290)');
  assert.ok(at > 0);
  const block = CORE.slice(CORE.indexOf('// v24290 - and not while the brain answers'), CORE.indexOf('try { _fidsBrainStart(); } catch (e) {}'));
  assert.doesNotMatch(block.split('\n').filter((l) => /^\s*\/\//.test(l)).join('\n'), /'/);
});

// ── the pages ────────────────────────────────────────────────────────────

test('every page that asks loads the asker at the build tag, before the code that uses it', () => {
  const tag = (CORE.match(/var FIDS_BUILD_TAG = 'v(\d+)';/) || [])[1];
  assert.ok(tag);
  for (const p of ['fids.html', 'gids.html', 'bids.html', 'traffic.html']) {
    const html = fs.readFileSync(path.join(FC, p), 'utf8');
    const a = html.indexOf(`<script src="js/brain-ask.js?v=${tag}"></script>`);
    const b = html.indexOf(`<script src="js/fids-core.js?v=${tag}"></script>`);
    assert.ok(a > 0 && b > a, p);
  }
  const player = fs.readFileSync(path.join(FC, 'studio', 'player.html'), 'utf8');
  const pa = player.indexOf(`<script src="../js/brain-ask.js?v=${tag}"></script>`);
  assert.ok(pa > 0 && player.indexOf(`<script src="../js/studio-player.js?v=${tag}"></script>`) > pa, 'studio/player.html');
  const app = fs.readFileSync(path.join(FC, 'app.html'), 'utf8');
  const aa = app.indexOf(`<script src="js/brain-ask.js?v=${tag}"></script>`);
  assert.ok(aa > 0 && app.indexOf('window.ocBrain.createBrainAsker(') > aa, 'app.html');
  // the phone asks only while in front, for the flights only; the 3-minute refresh stays
  assert.match(app, /parts:\['flights'\]/);
  assert.match(app, /paused:\(\)=>document\.hidden/);
  assert.match(app, /setInterval\(\(\)=>\{ refresh\(\); \},180000\);/);
  // the TV player: the flights only, and its 60-second read stays
  const sp = fs.readFileSync(path.join(FC, 'js', 'studio-player.js'), 'utf8');
  assert.match(sp, /parts: \['flights'\]/);
  assert.match(sp, /setInterval\(function \(\) \{ if \(documentModel\) refreshLiveData\(\); \}, 60000\);/);
  // classified for the board languages: a passenger script with no words
  assert.match(fs.readFileSync(path.join(ROOT, 'tests', 'i18n', 'policy.js'), 'utf8'), /'fids-current\/js\/brain-ask\.js'/);
});
