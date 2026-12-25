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

const BRAIN_VARS = 'var _fidsBrain = null, _fidsBrainLineWait = null, _fidsBrainLoading = false, FIDS_BRAIN_FLIGHTS_WAIT_MS = 300000, FIDS_BRAIN_FLIGHTS_SPREAD_MS = 30000, _fidsBrainFlightsAt = 0, _fidsBrainFlightsFrom = 0, _fidsBrainFlightsRef = null, _fidsBrainFlightsTimer = null;\n';
const BRAIN_FNS = ['_fidsBrainOk', '_fidsBrainCode', '_fidsBrainConfig', '_fidsBrainLine', '_fidsBrainListBoard', '_fidsBrainAtFirstPage', '_fidsBrainAfterLoad', '_fidsBrainFlights', '_fidsBrainFlightsTry', '_fidsBrainStart'];

test('the values the board tests use are those of the board', () => {
  assert.match(CORE, /var FIDS_BRAIN_FLIGHTS_WAIT_MS = 5 \* 60 \* 1000;/);
  assert.match(CORE, /var FIDS_BRAIN_FLIGHTS_SPREAD_MS = 30000;/);
  assert.match(CORE, /var FIDS_SCREEN_FOLLOW_MS = 30000;/);
  assert.match(CORE, /var FIDS_SCREEN_DESIGN_OFF_MS = 600000;/);
  assert.match(CORE, /const LANG_DWELL_MS = 12000;/);
});

test('the board hooks each part to its existing reader', async () => {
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
    fetchLive: () => { calls.push(['flights', box.window._fidsBrainLoad]); box.window._fidsBrainLoad = false; return Promise.resolve(); },
    setTimeout: (fn, ms) => { calls.push(['wait', ms]); return 1; },
    screenType: 'gate', autoRefreshTimer: 7,
    Date, Promise
  };
  vm.createContext(box);
  vm.runInContext(BRAIN_VARS + BRAIN_FNS.map((n) => lift(CORE, n)).join('\n') + '\nthis.start = _fidsBrainStart; this.ok = _fidsBrainOk;\nMath.random = function () { return 0; };', box);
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
  // flights, on a gate: only once the first list is in, then with no wait
  // for a page, as a load the brain asked for (the 5-minute refresh keeps
  // its own time)
  box.window._initialFetchDone = false;
  opts.onChange.flights({ why: 'change' });
  assert.deepEqual(calls, []);
  box.window._initialFetchDone = true;
  opts.onChange.flights({ why: 'change' });
  assert.deepEqual(calls, [['flights', true]]);
  await flush();
  // the screens of one airport do not load in the same second: a wait drawn
  // at random, up to 30 seconds, comes first
  calls.length = 0;
  vm.runInContext('Math.random = function () { return 0.5; };', box);
  opts.onChange.flights({ why: 'change' });
  assert.deepEqual(calls, [['wait', 15000]]);
  // a board younger than 30 seconds waits for its first look at its line,
  // whatever moved the version: the catch-up and a change alike, one wait
  vm.runInContext('_fidsBrainFlightsAt = 0; _fidsBrainFlightsTimer = null;', box);
  calls.length = 0;
  box.FIDS_BRAIN_PAGE_AT = Date.now() - 10000;
  opts.onChange.screens({ why: 'gain' });
  opts.onChange.screens({ why: 'change' });
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'wait');
  assert.ok(calls[0][1] > 19000 && calls[0][1] <= 20000);
  vm.runInContext('_fidsBrainLineWait = null;', box);
  calls.length = 0;
  opts.onChange.screens({ why: 'change' });
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'wait', 'a change at 10 seconds waits too (the second move of one write)');
});

// A list board as the page runs it: its paging clock every 12 seconds
// (tick_carousel and advancePage, lifted as they are), a render that keeps
// what it drew as the board does (window._fidsShownPage, _fidsShownDir), and
// a flight load that takes 3 seconds and puts the board back on the first
// page of its departures, as fetchLive does.
function listBoard(o) {
  const drawn = [];
  const loads = [];
  let timers = [];
  const box = {
    window: { _initialFetchDone: true }, LIVE_MODE: true,
    screenType: 'main', viewMode: o.viewMode || 'rotate', mode: 'dep', mobileMode: 'dep', currentPage: 0,
    langs: o.langs || ['en'], lang: 'en', langPhase: 'primary', tempUnit: 'C',
    data: o.data || { dep: [1, 2], arr: [3, 4] }, pages: o.pages, t: 1000000, autoRefreshTimer: 1,
    document: { getElementById: () => ({ value: 'YHZ' }) },
    getPageCount: (k) => box.pages[k],
    _fidsPhoneList: () => !!o.phone,
    boardTempUnitFor: () => 'C',
    _shownLangChanged: () => {},
    render() {
      if (box.viewMode === 'dep') box.mode = 'dep';
      if (box.viewMode === 'arr') box.mode = 'arr';
      box.window._fidsShownDir = box.mode;
      if (box.currentPage >= box.pages[box.mode]) box.currentPage = 0;
      box.window._fidsShownPage = box.currentPage;
      drawn.push([box.t, box.mode + box.currentPage + (box.langs.length > 1 ? ':' + box.lang : '')]);
    },
    fetchLive() {
      loads.push({ t: box.t - start, brain: box.window._fidsBrainLoad === true });
      box.window._fidsBrainLoad = false;
      return new Promise((res) => box.setTimeout(() => {
        if (!o.fails) { box.currentPage = 0; box.mode = 'dep'; box.render(); }
        res();
      }, 3000));
    },
    setTimeout: (fn, ms) => { timers.push({ at: box.t + ms, fn }); return timers.length; },
    Date: { now: () => box.t }, Promise
  };
  const start = box.t;
  vm.createContext(box);
  vm.runInContext(BRAIN_VARS + 'var _slideIdx = 0;\n' + ['tick_carousel', 'advancePage', '_fidsBrainCode', '_fidsBrainListBoard', '_fidsBrainAtFirstPage', '_fidsBrainAfterLoad', '_fidsBrainFlights', '_fidsBrainFlightsTry'].map((n) => lift(CORE, n)).join('\n')
    + '\nthis.flights = _fidsBrainFlights; this.tick = tick_carousel;\nMath.random = function () { return ' + (o.random || 0) + '; };', box);
  return {
    box, drawn, loads, start,
    waiting: () => timers.length,
    flights: () => box.flights(),
    // to `s` seconds after the start: the clock moves a second at a time,
    // the paging clock turns every 12, and the timers that fall due run
    async to(s) {
      while (box.t - start < s * 1000) {
        box.t += 1000;
        if ((box.t - start) % 12000 === 0) box.tick();
        for (;;) {
          const due = timers.filter((x) => x.at <= box.t).sort((a, b) => a.at - b.at)[0];
          if (!due) break;
          timers = timers.filter((x) => x !== due);
          due.fn();
          await flush();
        }
        await flush();
      }
    },
    // what was on screen and for how long, in seconds (a page drawn again is still on screen)
    turns() {
      const out = [];
      for (const [t, what] of drawn) {
        const last = out[out.length - 1];
        if (last && last.what === what) continue;
        if (last) last.s = (t - last.t) / 1000;
        out.push({ what, t });
      }
      out.pop();
      return out.map((x) => x.what + ' ' + x.s);
    }
  };
}

test('one language, departures then arrivals: a new list waits for the first page of the departures, and no page is cut short or shown twice', async () => {
  const b = listBoard({ pages: { dep: 1, arr: 1 } });
  await b.to(25);                 // dep0 drawn at 12, arr0 at 24: the clock already says dep0 is next
  assert.equal(b.box.window._fidsShownDir, 'arr');
  assert.equal(b.box.mode, 'dep', 'the page the clock draws next is not the page on screen');
  b.flights();
  await b.to(35);
  assert.deepEqual(b.loads, [], 'the last page of the turn is on screen: it waits');
  await b.to(90);
  assert.deepEqual(b.loads, [{ t: 36000, brain: true }], 'loaded once the first page of the departures was drawn, at 36');
  assert.equal(b.waiting(), 0);
  assert.deepEqual(b.turns(), ['dep0 12', 'arr0 12', 'dep0 12', 'arr0 12', 'dep0 12', 'arr0 12']);
});

test('one language, a board fixed on its departures: the load comes on its first page and the turn goes on from there', async () => {
  const b = listBoard({ viewMode: 'dep', pages: { dep: 3, arr: 1 } });
  await b.to(25);                 // p0 at 12, p1 at 24
  b.flights();
  await b.to(100);
  assert.deepEqual(b.loads.map((x) => x.t), [48000], 'p2 at 36, p0 at 48: then');
  assert.deepEqual(b.turns(), ['dep0 12', 'dep1 12', 'dep2 12', 'dep0 12', 'dep1 12', 'dep2 12', 'dep0 12']);
  // a load that fails changes no page: the next page stays the next one
  const f = listBoard({ viewMode: 'dep', pages: { dep: 2, arr: 1 }, fails: true });
  await f.to(25);
  f.flights();
  await f.to(90);
  assert.equal(f.loads.length, 1);
  assert.deepEqual(f.turns(), ['dep0 12', 'dep1 12', 'dep0 12', 'dep1 12', 'dep0 12', 'dep1 12']);
});

test('two languages: the load comes while the first page of the departures has a slide still to show', async () => {
  const b = listBoard({ langs: ['en', 'fr'], pages: { dep: 1, arr: 1 } });
  await b.to(25);                 // dep0 en at 12, dep0 fr at 24
  b.flights();
  await b.to(110);
  assert.deepEqual(b.loads.map((x) => x.t), [60000], 'arrivals at 36 and 48, dep0 en at 60: then');
  assert.deepEqual(b.turns(), ['dep0:en 12', 'dep0:fr 12', 'arr0:en 12', 'arr0:fr 12', 'dep0:en 12', 'dep0:fr 12', 'arr0:en 12', 'arr0:fr 12']);
});

test('a board with no departures is not flipped to an empty page by the brain: the 5-minute refresh does it as before', async () => {
  const b = listBoard({ data: { dep: [], arr: [1, 2] }, pages: { dep: 1, arr: 2 } });
  await b.to(25);
  b.flights();
  await b.to(200);
  assert.deepEqual(b.loads, []);
  b.box.autoRefreshTimer += 1;    // the 5-minute refresh loaded it
  await b.to(202);
  assert.equal(b.waiting(), 0, 'the wait is over, with no load of its own');
  // and with no refresh, it stops waiting after 5 minutes
  const c = listBoard({ data: { dep: [], arr: [1, 2] }, pages: { dep: 1, arr: 2 } });
  c.flights();
  await c.to(299);
  assert.equal(c.waiting(), 1);
  await c.to(302);
  assert.equal(c.waiting(), 0);
  assert.deepEqual(c.loads, []);
});

test('a phone list loads with no wait for a page, after the wait drawn at random', async () => {
  const b = listBoard({ phone: true, pages: { dep: 3, arr: 3 }, random: 0.5 });
  await b.to(25);
  b.flights();
  await b.to(39);
  assert.deepEqual(b.loads, []);
  await b.to(41);
  assert.deepEqual(b.loads, [{ t: 40000, brain: true }], '15 seconds after the change');
});

test('the board keeps what it draws, and a load the brain asked for leaves the 5-minute refresh at its own time', () => {
  const render = lift(CORE, 'render');
  assert.match(render, /if \(currentPage >= totalPages\) currentPage = 0;\n\s*window\._fidsShownPage = currentPage;/);
  assert.match(render, /window\._fidsShownPage = 0;\n\s*if \(!allFiltered\.length\) return;/);
  assert.match(render, /window\._fidsShownDir = mode;/);
  const live = lift(CORE, 'fetchLive');
  const flag = live.indexOf('_brainLoad = window._fidsBrainLoad === true; window._fidsBrainLoad = false;');
  assert.ok(flag > 0 && flag < live.indexOf('await '), 'taken as the load starts, before anything waits');
  assert.match(live, /if \(!_brainLoad \|\| !autoRefreshTimer\) \{\s*if \(autoRefreshTimer\) clearInterval\(autoRefreshTimer\);\s*autoRefreshTimer = setInterval\(fetchLive, 5 \* 60 \* 1000\);\s*\}/);
  const tryFn = lift(CORE, '_fidsBrainFlightsTry');
  assert.ok(tryFn.indexOf('window._fidsBrainLoad = true') < tryFn.indexOf('fetchLive()'), 'set just before the call');
});

test('a TV the Studio player sent back reads its line once its ten minutes are over', () => {
  const now = 5000000;
  const run = (note, id) => {
    const timers = [];
    const follows = [];
    const box = {
      FIDS_SCREEN_DESIGN_OFF_MS: 600000,
      _fidsScreenId: () => (id === undefined ? 'GATE44' : id),
      _fidsScreenFollow: (ask) => follows.push(ask),
      localStorage: { getItem: (k) => (k === 'oc_screen_design_off' && note ? JSON.stringify(note) : null) },
      setTimeout: (fn, ms) => { timers.push({ fn, ms }); return 1; },
      Date: { now: () => now }, JSON, Number
    };
    vm.createContext(box);
    vm.runInContext(lift(CORE, '_fidsScreenDesignOffEnd') + '\n_fidsScreenDesignOffEnd();', box);
    return { timers, follows };
  };
  const one = run({ id: 'GATE44', design: 'gate-look', at: now - 60000 });
  assert.equal(one.timers.length, 1);
  assert.equal(one.timers[0].ms, 9 * 60000 + 1000, 'a second past the ten minutes');
  one.timers[0].fn();
  assert.deepEqual(one.follows, ['brain'], 'read even while the brain answers');
  assert.equal(run({ id: 'OTHER2', design: 'x', at: now - 60000 }).timers.length, 0, 'another screen');
  assert.equal(run({ id: 'GATE44', design: 'x', at: now - 11 * 60000 }).timers.length, 0, 'over already: the catch-up reads it');
  assert.equal(run({ id: 'GATE44', design: 'x', at: now + 60000 }).timers.length, 0, 'a time to come is no note');
  assert.equal(run(null).timers.length, 0);
  assert.equal(run({ id: 'GATE44', design: 'x', at: now }, '').timers.length, 0, 'no screen');
  // it runs as the board starts, beside the 30-second check
  assert.match(CORE, /if \(typeof window !== 'undefined' && _fidsScreenId\(\)\) \{\n\s*_fidsScreenDesignOffEnd\(\);\n\s*setInterval\(_fidsScreenFollow, FIDS_SCREEN_FOLLOW_MS\);/);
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
  for (const n of ['refreshAirportConfig', '_fidsScreenFollow', '_fidsScreenDesignOffEnd'].concat(BRAIN_FNS)) {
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
