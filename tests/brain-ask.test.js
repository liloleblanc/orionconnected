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
    jump(ms) { t += ms; },  // the clock moves, no timer runs (a sleeping tab)
    // the clock is set (the time of the device corrected): the timers keep
    // the wait they had left
    set(ms) { t += ms; for (const x of timers.values()) x.at += ms; }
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

test('an asker that follows only parts the brain does not watch here (null) asks every 5 minutes, and every 15 seconds again once one is watched', async () => {
  // as the phone app and the TV player ask at Moncton, Miami or Tampa: the
  // flights alone, which the brain does not watch there
  let f = null;
  const s = server(() => ok('YQM', v4(1, 1, 1, f)));
  const w = asker({ fetch: s.fetch, parts: ['flights'], gapMs: { flights: 30000 } });
  w.a.start();
  await w.c.advance(3000);
  assert.equal(s.asked.length, 1);
  assert.equal(w.a.state().quiet, true);
  await w.c.advance(300000 - 1);
  assert.equal(s.asked.length, 1, 'nothing more for 5 minutes');
  await w.c.advance(1);
  assert.equal(s.asked.length, 2, 'then once');
  await w.c.advance(600000);
  assert.equal(s.asked.length, 4, 'once every 5 minutes: 12 asks an hour, not 240');
  assert.equal(DEFAULTS.quietMs, 300000);
  // the brain watches the flights now: the next answer brings back the 15
  // seconds, and a change of the list runs as before
  f = 7;
  await w.c.advance(300000);
  assert.equal(s.asked.length, 5);
  assert.equal(w.a.state().quiet, false);
  await w.c.advance(15000);
  assert.equal(s.asked.length, 6);
  f = 8;
  await w.c.advance(15000);
  assert.equal(s.asked.length, 7);
  assert.deepEqual(w.runs, ['flights:change']);
  // and back to the long wait when it is unwatched again
  f = null;
  await w.c.advance(15000);
  assert.equal(w.a.state().quiet, true);
  const n = s.asked.length;
  await w.c.advance(299000);
  assert.equal(s.asked.length, n);
  // in the wait the asker is not healthy (its last answer grows old): a page
  // that leans on health to skip its own polls follows a part the brain
  // always watches, as the board does; the phone app and the TV player
  // read no health at all, and keep their own refresh whatever it says
  assert.equal(w.a.healthy(), false);
  for (const f2 of [path.join(FC, 'app.html'), path.join(FC, 'js', 'studio-player.js')]) {
    assert.doesNotMatch(fs.readFileSync(f2, 'utf8'), /onHealth|\.healthy\(/, f2);
  }
  // the board follows every part, and the brain always watches its record,
  // dock and screen lines: with flights unwatched it still asks every 15 seconds
  const b = server(() => ok('YQM', v4(1, 1, 1, null)));
  const wb = asker({ fetch: b.fetch });
  wb.a.start();
  await wb.c.advance(63000);
  assert.equal(b.asked.length, 5);
  assert.equal(wb.a.state().quiet, false);
  assert.equal(wb.a.healthy(), true);
  // a page that turns to another airport in the wait asks that airport at
  // the next turn, and every 15 seconds when it is watched there
  let ap = 'YQM';
  const m = server((url) => ok(url.slice(-3), v4(1, 1, 1, url.endsWith('YQM') ? null : 4)));
  const wm = asker({ fetch: m.fetch, airport: () => ap, parts: ['flights'] });
  wm.a.start();
  await wm.c.advance(3000);
  ap = 'YHZ';
  await wm.c.advance(15000);
  assert.equal(m.asked.length, 2);
  assert.equal(m.asked[1].url, 'https://proxy.test/brain/YHZ');
  await wm.c.advance(15000);
  assert.equal(m.asked.length, 3);
  // and an ask asked for (askNow) does not wait
  const q = server(() => ok('YQM', v4(1, 1, 1, null)));
  const wq = asker({ fetch: q.fetch, parts: ['flights'] });
  wq.a.start();
  await wq.c.advance(3000);
  wq.a.askNow();
  await wq.c.advance(1);
  assert.equal(q.asked.length, 2);
  // a clock set back an hour in the wait does not make it an hour longer
  await wq.c.advance(15000);
  assert.equal(q.asked.length, 2, 'in the wait');
  wq.c.set(-3600000);
  await wq.c.advance(15000);
  assert.equal(q.asked.length, 3, 'asked at the next turn');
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

const BRAIN_VARS = 'var _fidsBrain = null, _fidsBrainLineWait = null, _fidsBrainLoading = false, FIDS_BRAIN_FLIGHTS_WAIT_MS = 300000, FIDS_BRAIN_FLIGHTS_SPREAD_MS = 30000, _fidsBrainFlightsAt = 0, _fidsBrainFlightsFrom = 0, _fidsBrainFlightsRef = null, _fidsBrainFlightsTimer = null, _fidsBrainStep = \'\';\n';
const BRAIN_FNS = ['_fidsBrainOk', '_fidsBrainCode', '_fidsBrainConfig', '_fidsBrainLine', '_fidsBrainListBoard', '_fidsBrainAtFirstPage', '_fidsBrainKeepPage', '_fidsBrainStepOn', '_fidsBrainFlights', '_fidsBrainFlightsTry', '_fidsBrainStart'];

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
  const T0 = 5000000;   // a clock that does not move: the waits are exact
  const box = {
    window: { ocBrain: { createBrainAsker: (o) => { opts = o; return { start() { return this; }, healthy: () => true }; } } },
    document: { getElementById: () => ({ value: 'yqm' }) },
    FIDS_API_BASE: 'https://proxy.test',
    FIDS_SCREEN_FOLLOW_MS: 30000,
    FIDS_BRAIN_PAGE_AT: T0 - 60000,
    LIVE_MODE: true,
    refreshAirportConfig: (c, ask) => calls.push(['config', c, ask]),
    loadDryDock: (force) => calls.push(['dock', force]),
    _fidsScreenId: () => 'ABCD23',
    _fidsScreenFollow: (ask) => calls.push(['screens', ask]),
    fetchLive: () => { calls.push(['flights', box.window._fidsBrainLoad]); box.window._fidsBrainLoad = false; return Promise.resolve(); },
    setTimeout: (fn, ms) => { calls.push(['wait', ms]); return 1; },
    screenType: 'gate', autoRefreshTimer: 7,
    Date: { now: () => T0 }, Promise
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
  box.FIDS_BRAIN_PAGE_AT = T0 - 10000;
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

// Every promise a list board starts settles within a few turns of the
// microtask queue (it has no real timer and no network).
async function settle() { for (let i = 0; i < 20; i++) await null; }

// A list board as the page runs it: its paging clock every 12 seconds
// (tick_carousel and advancePage, lifted as they are, with the step of the
// brain, _fidsBrainStepOn), a render that keeps what it drew as the board
// does (window._fidsShownPage, _fidsShownDir), and a flight load that takes
// 3 seconds (loadMs) and ends as fetchLive does: a load the brain asked for
// keeps the page on screen (_fidsBrainKeepPage, lifted), any other goes
// back to the first page of the departures; then it draws, and draws again
// for the weather of the airport (at once) and of the cities (weatherMs
// later, when given). The clock (off with clock: false, as after a pick of
// Departures or Arrivals in the menu), the 30-second redraw of the board
// (with redraw, its first time in ms) and the timers run in time order, in
// that order when they fall together.
let LIST_SRC = '';   // the functions the list board runs, lifted once
function listBoard(o) {
  const drawn = [];
  const loads = [];
  let timers = [];
  let seq = 0;
  const box = {
    window: { _initialFetchDone: true }, LIVE_MODE: true,
    screenType: 'main', viewMode: o.viewMode || 'rotate', mode: 'dep', mobileMode: 'dep', currentPage: 0,
    langs: o.langs || ['en'], lang: (o.langs || ['en'])[0], langPhase: 'primary', tempUnit: 'C',
    data: o.data || { dep: [1, 2], arr: [3, 4] }, pages: o.pages, t: 1000000, autoRefreshTimer: 1,
    pageTimer: o.clock === false ? null : 1,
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
      const brain = box.window._fidsBrainLoad === true;
      loads.push({ t: box.t - start, brain });
      box.window._fidsBrainLoad = false;
      return new Promise((res) => box.setTimeout(() => {
        if (!o.fails) {
          if (o.pagesAfter) box.pages = o.pagesAfter;   // the new list, in before the page is set
          if (!brain || !box._fidsBrainKeepPage()) { box.currentPage = 0; box.mode = 'dep'; box._fidsBrainStep = ''; }
          box.render();
          Promise.resolve().then(() => box.render());
          if (o.weatherMs) box.setTimeout(() => box.render(), o.weatherMs);
        }
        res();
      }, o.loadMs || 3000));
    },
    setTimeout: (fn, ms) => { timers.push({ at: box.t + ms, fn, id: ++seq }); return seq; },
    Date: { now: () => box.t }, Promise
  };
  const start = box.t;
  let nextTick = start + 12000;
  let nextRedraw = o.redraw === undefined ? Infinity : start + o.redraw;
  vm.createContext(box);
  if (!LIST_SRC) LIST_SRC = BRAIN_VARS + 'var _slideIdx = 0;\n' + ['tick_carousel', 'advancePage', '_fidsBrainCode', '_fidsBrainListBoard', '_fidsBrainAtFirstPage', '_fidsBrainKeepPage', '_fidsBrainStepOn', '_fidsBrainFlights', '_fidsBrainFlightsTry'].map((n) => lift(CORE, n)).join('\n')
    + '\nthis.flights = _fidsBrainFlights; this.tick = tick_carousel;\n';
  vm.runInContext(LIST_SRC + 'Math.random = function () { return ' + (o.random || 0) + '; };', box);
  return {
    box, drawn, loads, start,
    waiting: () => timers.length,
    flights: () => box.flights(),
    // to `s` seconds after the start: the paging clock turns every 12, and
    // every timer runs at its time
    async to(s) {
      const end = start + s * 1000;
      for (;;) {
        const due = timers.filter((x) => x.at <= end).sort((a, b) => a.at - b.at || a.id - b.id)[0];
        const next = [[nextTick, 0], [nextRedraw, 1], [due ? due.at : Infinity, 2]]
          .filter((x) => x[0] <= end).sort((a, b) => a[0] - b[0] || a[1] - b[1])[0];
        if (!next) break;
        box.t = Math.max(box.t, next[0]);
        if (next[1] === 0) { nextTick += 12000; if (box.pageTimer) box.tick(); }
        else if (next[1] === 1) { nextRedraw += 30000; box.render(); }
        else { timers = timers.filter((x) => x !== due); due.fn(); }
        await settle();
      }
      box.t = end;
      await settle();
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
    },
    secs() { return this.turns().map((x) => Number(x.split(' ')[1])); }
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

test('a list that lands after the paging clock turned the page keeps that page: no page comes back (the two cases seen)', async () => {
  // departures then arrivals, a page each: the wait drawn at random ends 10
  // seconds into the first page of the departures (drawn at 36), and the
  // load lands at 49, after the clock drew the arrivals at 48. Before, the
  // load put the departures back: dep0 12, arr0 1, dep0 11.
  const a = listBoard({ pages: { dep: 1, arr: 1 }, random: 20 / 30 });
  await a.to(26);
  a.flights();
  await a.to(110);
  assert.deepEqual(a.loads, [{ t: 46000, brain: true }]);
  assert.deepEqual(a.turns(), ['dep0 12', 'arr0 12', 'dep0 12', 'arr0 12', 'dep0 12', 'arr0 12', 'dep0 12', 'arr0 12']);
  // departures alone, three pages: the load starts 9 seconds into the first
  // page (drawn at 48) and lands at 60, as the clock draws the second. Before,
  // the second page came for no time at all and the first came back for 12.
  const b = listBoard({ viewMode: 'dep', pages: { dep: 3, arr: 1 }, random: 17 / 30 });
  await b.to(40);
  b.flights();
  await b.to(130);
  assert.deepEqual(b.loads, [{ t: 57000, brain: true }]);
  assert.deepEqual(b.turns(), ['dep0 12', 'dep1 12', 'dep2 12', 'dep0 12', 'dep1 12', 'dep2 12', 'dep0 12', 'dep1 12', 'dep2 12']);
});

test('wherever in the first page a load starts, however long it takes, and when it fails, the pages turn as with no load at all', async () => {
  const boards = [
    { name: 'departures then arrivals, a page each', pages: { dep: 1, arr: 1 } },
    { name: 'departures then arrivals, two pages each', pages: { dep: 2, arr: 2 } },
    { name: 'departures alone, three pages', viewMode: 'dep', pages: { dep: 3, arr: 1 } },
    // its first page is on screen for two slides, 24 seconds
    { name: 'departures alone, three pages, two languages', viewMode: 'dep', langs: ['en', 'fr'], pages: { dep: 3, arr: 1 }, dwell: 24 },
    { name: 'a phone list', phone: true, pages: { dep: 3, arr: 3 } }
  ];
  const runs = [{ loadMs: 1500 }, { loadMs: 4000 }, { loadMs: 8000 }, { loadMs: 3000, fails: true }];
  for (const k of boards) {
    const base = listBoard(k);
    await base.to(130);
    const want = base.turns();
    assert.ok(want.every((x) => / 12$/.test(x)), k.name + ': ' + want.join(', '));
    for (let off = 0; off < (k.dwell || 12); off += 0.5) {
      for (const run of runs) {
        const b = listBoard(Object.assign({}, k, run));
        await b.to(12 + off);          // the first page of the departures went up at 12
        b.flights();
        await b.to(130);
        const what = k.name + ', ' + off + ' s into the first page, ' + (run.fails ? 'a load that fails' : run.loadMs + ' ms');
        assert.equal(b.loads.length, 1, what);
        assert.equal(b.loads[0].brain, true, what);
        assert.deepEqual(b.turns(), want, what + ': ' + b.turns().join(', '));
        if (k.phone) assert.ok(b.drawn.every((x) => x[1] === 'dep0'), what + ': a phone list stays on its list');
      }
    }
  }
});

test('with the 30-second redraw of the board, which cuts pages with no brain at all, a load cuts none and makes none longer', async () => {
  // the redraw draws the page the clock will draw next (the cursor): with
  // one language that cuts the page on screen short and shows the next for
  // longer, brain or not. A load must not add to it.
  const boards = [
    { name: 'departures then arrivals, a page each', pages: { dep: 1, arr: 1 } },
    { name: 'departures alone, three pages', viewMode: 'dep', pages: { dep: 3, arr: 1 } }
  ];
  for (const k of boards) {
    for (const redraw of [5000, 17000]) {
      const base = listBoard(Object.assign({ redraw }, k));
      await base.to(130);
      const cuts = base.secs().filter((x) => x < 8).length;
      const longest = Math.max(...base.secs());
      assert.ok(cuts > 0, 'the redraw cuts pages with no brain: ' + base.turns().join(', '));
      for (let off = 0; off < 12; off += 1) {
        for (const run of [{ loadMs: 1500 }, { loadMs: 4000 }, { loadMs: 8000 }, { loadMs: 3000, fails: true }]) {
          const b = listBoard(Object.assign({ redraw }, k, run));
          await b.to(12 + off);
          b.flights();
          await b.to(130);
          const what = k.name + ', redraw at ' + redraw + ', ' + off + ' s, ' + (run.fails ? 'fails' : run.loadMs) + ': ' + b.turns().join(', ') + ' / with no load: ' + base.turns().join(', ');
          assert.equal(b.loads.length, 1, what);
          assert.ok(b.secs().filter((x) => x < 8).length <= cuts, what);
          assert.ok(Math.max(...b.secs()) <= longest, what);
        }
      }
    }
  }
});

test('a render before the next turn of the clock draws the page on screen, not the next one', async () => {
  // departures alone, three pages: the load lands at 14.5, the weather of
  // the cities is read again 4 seconds later, and the 30-second redraw of
  // the board comes at 20. Before, the load turned the clock at once, and
  // these drew the second page early.
  const b = listBoard({ viewMode: 'dep', pages: { dep: 3, arr: 1 }, loadMs: 1500, weatherMs: 4000 });
  await b.to(13);
  b.flights();
  await b.to(20);
  b.box.render();
  await b.to(100);
  assert.deepEqual(b.loads, [{ t: 13000, brain: true }]);
  assert.deepEqual(b.turns(), ['dep0 12', 'dep1 12', 'dep2 12', 'dep0 12', 'dep1 12', 'dep2 12', 'dep0 12']);
  // departures then arrivals: the load waits for the first page of the
  // departures (36), lands at 39, and the weather comes 2 seconds later
  const c = listBoard({ pages: { dep: 1, arr: 1 }, weatherMs: 2000 });
  await c.to(25);
  c.flights();
  await c.to(100);
  assert.deepEqual(c.loads, [{ t: 36000, brain: true }]);
  assert.deepEqual(c.turns(), ['dep0 12', 'arr0 12', 'dep0 12', 'arr0 12', 'dep0 12', 'arr0 12', 'dep0 12']);
});

test('a board with no paging clock (Departures or Arrivals picked from the menu) gets the new rows on its page, at once, and stays there', async () => {
  for (const langs of [['en'], ['en', 'fr']]) {
    const b = listBoard({ viewMode: 'dep', clock: false, langs, pages: { dep: 3, arr: 1 } });
    b.box.render();                  // the pick in the menu drew the first page
    await b.to(5);
    b.flights();
    await b.to(9);
    assert.deepEqual(b.loads, [{ t: 5000, brain: true }], langs + ': no wait for a page');
    assert.equal(b.drawn.length, 3, 'drawn again with the new rows (and the weather)');
    await b.to(200);
    b.flights();
    await b.to(300);
    assert.equal(b.loads.length, 2);
    assert.ok(b.drawn.every((x) => x[1] === 'dep0' + (langs.length > 1 ? ':en' : '')), langs + ': ' + JSON.stringify(b.drawn));
    assert.equal(b.box.currentPage, 0, 'the cursor never moved: nothing turns the page');
    assert.equal(b.box._fidsBrainStep, '', 'and no turn is waiting for a clock');
  }
});

test('the turn past a kept page is taken once, and only while the cursor is still on that page', () => {
  const b = listBoard({ viewMode: 'dep', pages: { dep: 3, arr: 1 } });
  const x = b.box;
  // the clock drew the first page and moved its cursor to the second
  x.render(); x.currentPage = 1;
  x.window._fidsBrainLoad = true;
  assert.equal(x._fidsBrainKeepPage(), true);
  assert.deepEqual([x.mode, x.currentPage, x._fidsBrainStep], ['dep', 0, 'dep0']);
  x._fidsBrainStepOn();
  assert.deepEqual([x.currentPage, x._fidsBrainStep], [1, ''], 'turned past it');
  x._fidsBrainStepOn();
  assert.equal(x.currentPage, 1, 'once');
  // a load that went back to the first page of the departures after it (the
  // 5-minute refresh), with the arrivals on screen: nothing is skipped
  const r = listBoard({ pages: { dep: 1, arr: 1 } }).box;
  r.mode = 'arr'; r.render(); r.mode = 'dep';
  assert.equal(r._fidsBrainKeepPage(), true);
  assert.equal(r._fidsBrainStep, 'arr0');
  r.currentPage = 0; r.mode = 'dep';
  r._fidsBrainStepOn();
  assert.deepEqual([r.mode, r.currentPage], ['dep', 0]);
  // a load that finds the clock on the page on screen (the second language of
  // a page still to come) arms nothing, and keeps a turn already armed
  const t = listBoard({ langs: ['en', 'fr'], viewMode: 'dep', pages: { dep: 3, arr: 1 } }).box;
  t.render();
  assert.equal(t._fidsBrainKeepPage(), true);
  assert.equal(t._fidsBrainStep, '');
  t._fidsBrainStep = 'dep0';
  t._fidsBrainKeepPage();
  assert.equal(t._fidsBrainStep, 'dep0');
  // nothing on screen yet, a gate, a belt: no page to keep, the load goes
  // back to the first page as before
  const n = listBoard({ pages: { dep: 1, arr: 1 } }).box;
  assert.equal(n._fidsBrainKeepPage(), false);
  n.render(); n.screenType = 'gate';
  assert.equal(n._fidsBrainKeepPage(), false);
});

test('a new list with fewer pages than the page on screen keeps its last page, and the clock turns on from it', async () => {
  // departures then arrivals, two pages each: the load starts at 23 on the
  // first page and lands at 27 on the second (drawn at 24), and the new list
  // has one page of departures: that one, for the rest of the turn, then the
  // arrivals, every 12 seconds
  const b = listBoard({ pages: { dep: 2, arr: 2 }, loadMs: 4000, pagesAfter: { dep: 1, arr: 2 } });
  await b.to(23);
  b.flights();
  await b.to(100);
  assert.deepEqual(b.turns(), ['dep0 12', 'dep1 3', 'dep0 9', 'arr0 12', 'arr1 12', 'dep0 12', 'arr0 12', 'arr1 12']);
  // departures alone, three pages down to two: a slow load lands at 37 on
  // the third (drawn at 36); the second, the last the list still has, for
  // the rest of the turn, then the first
  const c = listBoard({ viewMode: 'dep', pages: { dep: 3, arr: 1 }, loadMs: 14000, pagesAfter: { dep: 2, arr: 1 } });
  await c.to(23);
  c.flights();
  await c.to(100);
  assert.deepEqual(c.turns(), ['dep0 12', 'dep1 12', 'dep2 1', 'dep1 11', 'dep0 12', 'dep1 12', 'dep0 12', 'dep1 12']);
});

test('the board ends a load the brain asked for on the page on screen, and its clock turns past that page first', () => {
  const live = lift(CORE, 'fetchLive');
  assert.match(live, /if \(!_brainLoad \|\| !_fidsBrainKeepPage\(\)\) \{\s*currentPage = 0;\s*mode = 'dep';\s*_fidsBrainStep = '';\s*\}\s*setState\('loading', false\);/);
  assert.equal((live.match(/currentPage = 0;/g) || []).length, 1, 'the one place a load sets the page');
  const tick = lift(CORE, 'tick_carousel');
  assert.match(tick, /tempUnit = boardTempUnitFor\(_ap\);\n[^\n]*\n\s*_fidsBrainStepOn\(\);\n\s*render\(\);/);
  // the load turns nothing itself any more
  assert.doesNotMatch(CORE, /_fidsBrainAfterLoad/);
  assert.doesNotMatch(lift(CORE, '_fidsBrainFlightsTry'), /advancePage|currentPage/);
  assert.match(lift(CORE, '_fidsBrainAtFirstPage'), /if \(!_fidsBrainListBoard\(\)\) return true;\n[^\n]*\n[^\n]*\n\s*if \(!pageTimer\) return true;/);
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

// A TV the Studio player sent back: the board with its note
// (oc_screen_design_off), the 30-second check (_fidsScreenFollow), the
// one-shot read at the end of the ten minutes (_fidsScreenDesignOffEnd) and
// the wait for a board 30 seconds old (_fidsBrainLine), lifted as they are,
// on a clock and timers the test moves. `answers` are the reads of the line
// in turn: a document, or null for one that failed.
function sentBack(o) {
  const reads = [];
  const moves = [];
  let timers = [];
  const box = {
    t: o.now, brainOk: o.brainOk !== false, answers: (o.answers || []).slice(),
    FIDS_API_BASE: 'https://proxy.test', FIDS_SCREEN_DESIGN_OFF_MS: 600000, FIDS_SCREEN_FOLLOW_MS: 30000,
    FIDS_BRAIN_PAGE_AT: o.pageAt === undefined ? o.now - 60000 : o.pageAt,
    _fidsScreenId: () => (o.id === undefined ? 'GATE44' : o.id),
    localStorage: { getItem: (k) => (k === 'oc_screen_design_off' && o.note ? JSON.stringify(o.note) : null) },
    fetch: (u) => {
      reads.push(box.t);
      const doc = box.answers.length ? box.answers.shift() : null;
      return Promise.resolve(doc ? { ok: true, json: async () => doc } : { ok: false });
    },
    // the line still names the design: once the ten minutes are over (by
    // the clock of the TV), the board sends it back to the player
    _fidsScreenDrift: (doc) => (doc.design && box.t >= o.note.at + 600000 ? '/studio/player.html?design=' + doc.design : ''),
    _fidsScreenChoicesKeep: () => true, _fidsScreenChoicesTake: () => false,
    window: { location: { replace: (u) => moves.push([box.t, u]) } },
    setTimeout: (fn, ms) => { timers.push({ at: box.t + ms, fn }); return timers.length; },
    Date: { now: () => box.t }, JSON, Number, Promise
  };
  vm.createContext(box);
  vm.runInContext('var _fidsBrainLineWait = null, _fidsScreenLineAt = 0;\n'
    + ['_fidsScreenFollow', '_fidsScreenDesignOffDue', '_fidsScreenDesignOffEnd', '_fidsBrainLine'].map((n) => lift(CORE, n)).join('\n')
    + '\nfunction _fidsBrainOk() { return brainOk; }\nthis.follow = _fidsScreenFollow; this.due = _fidsScreenDesignOffDue; this.end = _fidsScreenDesignOffEnd;', box);
  return {
    box, reads, moves,
    timers: () => timers.map((x) => x.at - box.t),
    // the clock of the TV is set: the timers keep the wait they had left
    jump(ms) { box.t += ms; for (const x of timers) x.at += ms; },
    // the clock moves to `t`; the timers that fall due run in turn, and with
    // `every` the 30-second check runs at each multiple of it
    async to(t, every) {
      for (;;) {
        const due = timers.filter((x) => x.at <= t).sort((a, b) => a.at - b.at)[0];
        const check = every ? (Math.floor((box.t - box.FIDS_BRAIN_PAGE_AT) / every) + 1) * every + box.FIDS_BRAIN_PAGE_AT : Infinity;
        if (check <= t && (!due || check <= due.at)) { box.t = check; box.follow(); }
        else if (due) { timers = timers.filter((x) => x !== due); box.t = Math.max(box.t, due.at); due.fn(); }
        else break;
        await flush();
      }
      box.t = t;
      await flush();
    }
  };
}

test('a TV the Studio player sent back reads its line a second after its ten minutes, once it is 30 seconds old', async () => {
  const now = 5000000;
  const line = { claimed: true, design: 'gate-look' };
  // the board has been up a minute: one read a second past the ten minutes,
  // even while the brain answers, and the TV goes back to the player
  const one = sentBack({ now, note: { id: 'GATE44', design: 'gate-look', at: now - 60000 }, answers: [line] });
  one.box.end();
  assert.deepEqual(one.timers(), [9 * 60000 + 1000], 'a second past the ten minutes');
  await one.to(now + 9 * 60000 + 1000);
  assert.deepEqual(one.reads, [now + 9 * 60000 + 1000]);
  assert.deepEqual(one.moves, [[now + 9 * 60000 + 1000, '/studio/player.html?design=gate-look']]);
  // a board that started again 20 seconds before the end (for its choices):
  // as every read the brain asks for, it waits until the board is 30 seconds
  // old, and does not read at 21 seconds
  const young = sentBack({ now, pageAt: now, note: { id: 'GATE44', design: 'gate-look', at: now - 580000 }, answers: [line] });
  young.box.end();
  await young.to(now + 29999);
  assert.deepEqual(young.reads, [], 'not before the board is 30 seconds old');
  await young.to(now + 30000);
  assert.deepEqual(young.reads, [now + 30000]);
  // no one-shot read for a note of another screen, one over already (the
  // 30-second check takes it), one from a time to come, or no screen
  for (const [note, id, why] of [
    [{ id: 'OTHER2', design: 'x', at: now - 60000 }, undefined, 'another screen'],
    [{ id: 'GATE44', design: 'x', at: now - 11 * 60000 }, undefined, 'over already'],
    [{ id: 'GATE44', design: 'x', at: now + 60000 }, undefined, 'a time to come is no note'],
    [null, undefined, 'no note'],
    [{ id: 'GATE44', design: 'x', at: now }, '', 'no screen']
  ]) {
    const b = sentBack({ now, note, id });
    b.box.end();
    assert.deepEqual(b.timers(), [], why);
  }
  // it runs as the board starts, beside the 30-second check
  assert.match(CORE, /if \(typeof window !== 'undefined' && _fidsScreenId\(\)\) \{\n\s*_fidsScreenDesignOffEnd\(\);\n\s*setInterval\(_fidsScreenFollow, FIDS_SCREEN_FOLLOW_MS\);/);
  assert.match(lift(CORE, '_fidsScreenDesignOffEnd'), /setTimeout\(function \(\) \{ _fidsBrainLine\(\); \}, left \+ 1000\);/);
});

test('once the ten minutes are over, the 30-second check reads the line while the brain answers, until a read answers', async () => {
  const at = 5000000;
  const end = at + 600000;
  const line = { claimed: true, design: 'gate-look' };
  const note = { id: 'GATE44', design: 'gate-look', at };
  // the board started 7 seconds after the note: its checks run at 7, 37, ...
  // seconds past a half minute of the note, the last before the end at
  // end - 23 s and the first after it at end + 7 s
  const b = sentBack({ now: at + 7000, pageAt: at + 7000, note, answers: [null, line] });
  b.box.end();
  await b.to(end - 1000, 30000);
  assert.deepEqual(b.reads, [], 'in the ten minutes the check reads nothing while the brain answers');
  assert.equal(b.box.due(), false);
  // the one-shot read fails (a blip at the proxy): the next check reads it
  // again, though the brain answers, and the TV goes back to the player
  await b.to(end + 1000, 30000);
  assert.deepEqual(b.reads, [end + 1000]);
  assert.equal(b.box.due(), true, 'no read has answered since the end');
  await b.to(end + 8000, 30000);
  assert.deepEqual(b.reads, [end + 1000, end + 7000]);
  assert.deepEqual(b.moves, [[end + 7000, '/studio/player.html?design=gate-look']]);
  // a line that no longer names a design: the first check after the end
  // reads it, and the check goes back to reading nothing while the brain answers
  const c = sentBack({ now: at + 7000, pageAt: at + 7000, note, answers: [{ claimed: true }, { claimed: true }] });
  await c.to(end + 95000, 30000);
  assert.deepEqual(c.reads, [end + 7000], 'one read, then none');
  assert.equal(c.box.due(), false);
  assert.deepEqual(c.moves, []);
  // a read that answered in the ten minutes (a change of the line) does not count
  const d = sentBack({ now: at + 120000, pageAt: at + 120000, note, answers: [{ claimed: true }, line] });
  d.box.follow('brain');
  await d.to(at + 120000);
  assert.equal(d.reads.length, 1);
  assert.equal(d.box.due(), false, 'in the ten minutes');
  await d.to(end + 1000, 30000);
  assert.deepEqual(d.reads, [at + 120000, end], 'read again at the first check after the end');
  assert.equal(d.moves.length, 1);
  // the end is worked out from the clock at each check: the clock of the
  // TV set back two minutes after the one-shot read was armed (timers keep
  // their wait) reads the line two minutes early by the clock, which still
  // says the ten minutes are not over: it stays, and the first check once
  // the clock is past the end reads it again
  const e = sentBack({ now: at + 60000, pageAt: at + 60000, note, answers: [line, line] });
  e.box.end();
  e.jump(-120000);
  await e.to(end - 119000, 30000);
  assert.deepEqual(e.reads, [end - 119000], 'the one-shot read, by its timer');
  assert.deepEqual(e.moves, [], 'the clock says the ten minutes are not over');
  assert.equal(e.box.due(), false);
  await e.to(end + 1000, 30000);
  assert.deepEqual(e.reads, [end - 119000, end], 'read again once the clock is past the end, though the brain answers');
  assert.equal(e.moves.length, 1);
  // a note written by a clock that was ahead (from a time to come): no
  // one-shot read, and the first check once the clock is past its end reads
  const g = sentBack({ now: at - 300000, pageAt: at - 300000, note, answers: [line] });
  g.box.end();
  assert.deepEqual(g.timers(), []);
  await g.to(end - 1000, 30000);
  assert.deepEqual(g.reads, []);
  await g.to(end + 1000, 30000);
  assert.deepEqual(g.reads, [end]);
  // the note of another screen, and no brain: as before
  const f = sentBack({ now: end + 60000, note: { id: 'OTHER2', design: 'x', at }, answers: [] });
  assert.equal(f.box.due(), false);
  f.box.follow();
  assert.equal(f.reads.length, 0, 'the check reads nothing while the brain answers');
  f.box.brainOk = false;
  f.box.follow();
  assert.equal(f.reads.length, 1, 'no brain: the check reads as before');
  // the read that answered is kept by the check of the line itself, right
  // after it is found readable, before it moves the TV or takes its choices
  assert.match(lift(CORE, '_fidsScreenFollow'), /if \(!doc \|\| typeof doc !== 'object'\) return;[^\n]*\n\s*try \{ _fidsScreenLineAt = Date\.now\(\); \} catch \(eA\) \{\}/);
});

test('every reset for new content clears the page a brain load kept, so a first page drawn again is never cut short', () => {
  // a search, a filter, an airport or a view pick right after a load lands
  // puts the cursor back on page 0, often the very page the load armed
  for (const n of ['onApChange', 'onSearch', 'clearSearch', 'setViewMode']) {
    const body = lift(CORE, n);
    const reset = body.indexOf('currentPage = 0; mobileCurrentPage = 0;');
    assert.ok(reset > 0, n + ' resets the page');
    assert.ok(body.indexOf("try { _fidsBrainStep = ''; } catch (e) {}", reset) > reset, n + ' clears the step after its reset');
  }
  const live = lift(CORE, 'fetchLive');
  assert.match(live, /if \(!_brainLoad \|\| !_fidsBrainKeepPage\(\)\) \{\n {6}currentPage = 0;\n {6}mode = 'dep';\n {6}_fidsBrainStep = '';\n {4}\}/);
  const menu = lift(fs.readFileSync(path.join(FC, 'js', 'menu.js'), 'utf8'), 'menuSetScreenFilter');
  assert.match(menu, /currentPage = 0; \} catch \(e\) \{\}\n {2}try \{ if \(typeof _fidsBrainStep !== 'undefined'\) _fidsBrainStep = ''; \} catch \(e\) \{\}/);
  // and the clock takes a cleared step as nothing to skip
  const box = { mode: 'dep', currentPage: 0, advanced: 0 };
  const stepOn = new Function('box', 'var _fidsBrainStep = \'\';' + lift(CORE, '_fidsBrainStepOn').replace(/\bmode\b/g, 'box.mode').replace(/\bcurrentPage\b/g, 'box.currentPage').replace('advancePage()', 'box.advanced++') + '; _fidsBrainStep = \'dep0\'; _fidsBrainStep = \'\'; _fidsBrainStepOn(); return box;');
  assert.equal(stepOn(box).advanced, 0);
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
  for (const n of ['refreshAirportConfig', '_fidsScreenFollow', '_fidsScreenDesignOffDue', '_fidsScreenDesignOffEnd'].concat(BRAIN_FNS)) {
    const comments = lift(CORE, n).split('\n').filter((l) => /^\s*\/\//.test(l)).join('\n');
    assert.doesNotMatch(comments, /'/, n);
  }
  const at = CORE.indexOf('// -- THE BRAIN OF THE AIRPORT (v24290)');
  assert.ok(at > 0);
  const block = CORE.slice(CORE.indexOf('// v24290 - and not while the brain answers'), CORE.indexOf('try { _fidsBrainStart(); } catch (e) {}'));
  assert.doesNotMatch(block.split('\n').filter((l) => /^\s*\/\//.test(l)).join('\n'), /'/);
  // the ten minutes of a design the player could not play, and the page a
  // load keeps (fetchLive, tick_carousel)
  const off = CORE.slice(CORE.indexOf('// v24290 - the ten minutes a TV stays here'), CORE.indexOf('function _fidsScreenDesignOffEnd() {'));
  assert.ok(off.length > 500);
  const live = lift(CORE, 'fetchLive');
  const keep = live.slice(live.indexOf('// v24290 - a load the brain asked for keeps the page on screen'), live.indexOf('_fidsBrainKeepPage()'));
  const tick = lift(CORE, 'tick_carousel');
  const step = tick.slice(tick.indexOf('// v24290'), tick.indexOf('_fidsBrainStepOn();'));
  for (const [what, text] of [['design off', off], ['fetchLive', keep], ['tick_carousel', step]]) {
    assert.ok(text.length > 20, what);
    assert.doesNotMatch(text.split('\n').filter((l) => /^\s*\/\//.test(l)).join('\n'), /'/, what);
  }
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
  // the TV player: the flights, on a TV its line too (v24318, the emergency
  // screen), and its 60-second read stays
  const sp = fs.readFileSync(path.join(FC, 'js', 'studio-player.js'), 'utf8');
  assert.match(sp, /parts: tvMode \? \['flights', 'screens'\] : \['flights'\]/);
  assert.match(sp, /setInterval\(function \(\) \{ if \(documentModel && !partNow\(\)\) refreshLiveData\(\); \}, 60000\);/);
  // classified for the board languages: a passenger script with no words
  assert.match(fs.readFileSync(path.join(ROOT, 'tests', 'i18n', 'policy.js'), 'utf8'), /'fids-current\/js\/brain-ask\.js'/);
});
