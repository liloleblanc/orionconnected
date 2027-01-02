'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// v23996 — FEED PROTECTION, THE BOARD HALF.
//
// feed-router.js runs here in a sandbox with a fake fetch and localStorage:
// a feed the worker calls blocked never becomes an empty list, the board keeps
// its own last good list for 180 minutes and says how old it is, and with
// nothing at all it says the live data is unavailable. Then the words (all
// nine languages), the calm strip, and the three dock readers (docked ∪ auto).
// ═══════════════════════════════════════════════════════════════════════════
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const ROUTER = fs.readFileSync(path.join(ROOT, 'fids-current', 'js', 'feed-router.js'), 'utf8');
const CORE = fs.readFileSync(path.join(ROOT, 'fids-current', 'js', 'fids-core.js'), 'utf8');
const MENU = fs.readFileSync(path.join(ROOT, 'fids-current', 'js', 'menu.js'), 'utf8');
const ROTATE = fs.readFileSync(path.join(ROOT, 'fids-current', 'rotate.html'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'fids-current', 'css', 'display-overrides.css'), 'utf8');
const PROXY = 'https://fids-proxy.n-leblanc1984.workers.dev';
const MIN = 60000;
// Values from the sandbox carry its own prototypes: compare them as data.
const plain = (o) => JSON.parse(JSON.stringify(o));

function fakeStorage(quota) {
  const m = new Map();
  return {
    m,
    get length() { return m.size; },
    key(i) { return [...m.keys()][i] || null; },
    getItem(k) { return m.has(k) ? m.get(k) : null; },
    setItem(k, v) {
      const size = [...m.entries()].reduce((n, [a, b]) => n + a.length + b.length, 0) - (m.has(k) ? k.length + m.get(k).length : 0);
      if (quota && size + k.length + String(v).length > quota) { const e = new Error('QuotaExceededError'); e.name = 'QuotaExceededError'; throw e; }
      m.set(k, String(v));
    },
    removeItem(k) { m.delete(k); },
    clear() { m.clear(); }
  };
}
// A board's browser: feed-router.js loaded into a fresh window.
function board(handler, opts) {
  opts = opts || {};
  let now = opts.now || Date.parse('2026-10-04T16:21:00Z');
  const calls = [];
  const events = [];
  const ls = opts.storage || fakeStorage(opts.quota);
  const DateX = class extends Date { static now() { return now; } };
  // The sandbox's global IS the window, as in a browser: the router's bare
  // names (adbPacedFetch, fetch) and its window.* writes are the same thing.
  const ctx = {
    localStorage: ls, console: { log() {}, warn() {}, error() {} }, Date: DateX, JSON, Math, Object, Array, String, Number, Error, Promise, URL, isNaN, parseInt, parseFloat,
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } },
    dispatchEvent(e) { events.push(e); },
    setTimeout: (fn) => { fn(); return 0; },
    AP: {},
    fetch: async (url, init) => {
      const u = String(url);
      calls.push(u);
      return handler(u, init, now);
    },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(ROUTER + '\n;window.adbFetch = adbFetch; window.fidsFeedStatus = fidsFeedStatus;', ctx);
  const win = ctx;
  return { win, ctx, calls, events, ls, tick(ms) { now += ms; }, get now() { return now; } };
}
const json = (o, status, headers) => new Response(JSON.stringify(o), { status: status || 200, headers: Object.assign({ 'Content-Type': 'application/json' }, headers || {}) });
function pearsonRows(now) {
  return [0, 1, 2].map((i) => ({ id: 'ACA' + (100 + i), id2: 'AC' + (100 + i), type: 'DEP',
    schTime: new Date(now + i * 20 * MIN).toISOString(), gate: 'D2' + i, status: 'ONT', term: 'T1', al: 'Air Canada', alCode: 'ACA',
    routes: [{ code: 'YUL', name: 'Montréal', city: 'Montréal' }] }));
}

test('a blocked feed is never an empty list: Toronto stops at its own route and says "unavailable"', async () => {
  const B = board((u) => json({ error: 'blocked', state: 'blocked', airport: 'YYZ' }, 503, { 'X-Feed-State': 'blocked' }));
  const out = await B.win.adbFetch('YYZ', 'Departure');
  assert.deepEqual(plain(out), { departures: [] });
  assert.equal(B.win.fidsFeedStatus('YYZ', 'dep').state, 'unavailable');
  assert.deepEqual(plain(B.calls), [PROXY + '/flights/yyz?direction=dep'],
    "no fall-through to the window URL, whose empty 200 drew NO FLIGHTS IN WINDOW under LIVE");
  assert.ok(B.events.some((e) => e.type === 'fids-feed-status' && e.detail.state === 'unavailable'));
});

test('the board keeps its own last good list for 180 minutes and says when it is from', async () => {
  let mood = 'ok';
  const B = board((u, i, now) => mood === 'ok' ? json({ list: pearsonRows(now), _feed: { state: 'live', asOf: new Date(now).toISOString() } })
    : json({ error: 'blocked' }, 503));
  const t0 = B.now;
  const good = await B.win.adbFetch('YYZ', 'Departure');
  assert.equal(good.departures.length, 3);
  assert.equal(B.win.fidsFeedStatus('YYZ', 'dep').state, 'live');
  assert.ok(B.ls.getItem('fids_feed_lastgood_YYZ_dep'), 'saved for a screen that reboots into the block');

  mood = 'blocked';
  B.tick(40 * MIN);
  const kept = await B.win.adbFetch('YYZ', 'Departure');
  assert.equal(kept.departures.length, 3, 'the last good rows, not nothing');
  const st = B.win.fidsFeedStatus('YYZ', 'dep');
  assert.equal(st.state, 'stale');
  assert.equal(st.asOf, t0, 'dated from when the list was good');

  B.tick(141 * MIN);   // 181 minutes after the good list
  delete B.win._feedLgMem['fids_feed_lastgood_YYZ_dep'];
  const gone = await B.win.adbFetch('YYZ', 'Departure');
  assert.deepEqual(plain(gone), { departures: [] });
  assert.equal(B.win.fidsFeedStatus('YYZ', 'dep').state, 'unavailable', 'older than 180 minutes is not shown');
});

test("the worker's own last good copy is shown as stale, with the worker's time", async () => {
  const asOf = Date.parse('2026-10-04T16:15:00Z');
  const B = board((u, i, now) => json({ list: pearsonRows(now), _feed: { state: 'stale', failure: 'blocked', asOf: new Date(asOf).toISOString() } },
    200, { 'X-Feed-State': 'stale' }));
  const out = await B.win.adbFetch('YYZ', 'Departure');
  assert.equal(out.departures.length, 3);
  assert.deepEqual(plain(B.win.fidsFeedStatus('YYZ', 'dep')), { state: 'stale', asOf, why: null, at: B.now });
});

test('a valid empty answer is live and empty, not "unavailable"', async () => {
  const B = board((u, i, now) => json({ list: [], _feed: { state: 'live', asOf: new Date(now).toISOString() } }));
  assert.deepEqual(plain(await B.win.adbFetch('YYZ', 'Arrival')), { arrivals: [] });
  assert.equal(B.win.fidsFeedStatus('YYZ', 'arr').state, 'live');
});

test('a registry airport: the worker\'s 503 is an answer — asked once, not three times — and the last good list shows', async () => {
  let mood = 'ok';
  const B = board((u, i, now) => {
    if (!u.startsWith(PROXY + '/flights/airports/iata/ORD/')) throw new Error('unexpected ' + u);
    if (mood === 'ok') return json({ departures: [{ number: 'UA1', departure: { scheduledTime: { utc: '2026-10-04 17:00Z' } } }], _feed: { state: 'live' } });
    return json({ error: 'error', state: 'error' }, 503, { 'X-Feed-State': 'error' });
  });
  const good = await B.win.adbFetch('ORD', 'Departure');
  assert.equal(good.departures.length, 1);
  mood = 'down';
  B.calls.length = 0;
  B.tick(10 * MIN);
  const kept = await B.win.adbFetch('ORD', 'Departure');
  assert.equal(B.calls.length, 1, 'the first window\'s 503 ends the fetch: no retries, no second window');
  assert.equal(kept.departures.length, 1);
  assert.equal(B.win.fidsFeedStatus('ORD', 'dep').state, 'stale');
});

test('both directions: live, stale (with the oldest time) or unavailable', async () => {
  const B = board(() => json({ error: 'blocked' }, 503));
  const S = B.win.__fidsFeedStatus;
  S.YOW = { dep: { state: 'live' }, arr: { state: 'live' } };
  assert.equal(B.win.fidsFeedStatus('YOW').state, 'live');
  S.YOW = { dep: { state: 'stale', asOf: 5 }, arr: { state: 'stale', asOf: 3 } };
  assert.deepEqual(plain(B.win.fidsFeedStatus('YOW')), { state: 'stale', asOf: 3, partial: false });
  S.YOW = { dep: { state: 'unavailable' }, arr: { state: 'unavailable' } };
  assert.equal(B.win.fidsFeedStatus('YOW').state, 'unavailable');
  assert.equal(B.win.fidsFeedStatus('ZZZ').state, 'live', 'an airport never asked about says nothing');
});

test('the copies stay small: six at most, and a full storage gives up quietly', async () => {
  const B = board((u, i, now) => json({ list: pearsonRows(now) }));
  for (const [ap, ok] of [['YYZ', 1], ['YUL', 1], ['YHU', 1], ['YTZ', 1]]) {
    void ok;
    await B.win.adbFetch(ap, 'Departure');
    await B.win.adbFetch(ap, 'Arrival');
    B.tick(1000);
  }
  const keys = [...B.ls.m.keys()].filter((k) => k.startsWith('fids_feed_lastgood_') && k !== 'fids_feed_lastgood_index');
  assert.equal(keys.length, 6, 'the oldest two dropped');
  assert.ok(!keys.includes('fids_feed_lastgood_YYZ_dep'), 'oldest first');
  // A storage with no room: the fetch still answers, nothing throws.
  const tiny = board((u, i, now) => json({ list: pearsonRows(now) }), { quota: 50 });
  const out = await tiny.win.adbFetch('YYZ', 'Departure');
  assert.equal(out.departures.length, 3);
  assert.equal(tiny.win.fidsFeedStatus('YYZ', 'dep').state, 'live');
});

test('Moncton and Orlando keep their own last-good chains, and report into the status', () => {
  assert.match(ROUTER, /_feedCallNote\['YQM\|' \+ _yqmDir\] = \{ state: 'stale-local', asOf: ls\.ts \};/);
  assert.match(ROUTER, /_feedCallNote\['MCO\|' \+ dir\] = \{ state: 'stale-local', asOf: _ls\.ts \};/);
  assert.match(ROUTER, /_feedCallNote\['MCO\|' \+ dir\] = \{ state: 'unavailable-local', asOf: null \};/);
  assert.match(ROUTER, /var FEED_OWN_LASTGOOD = \{ YQM: 1, MCO: 1 \};/, 'not copied a second time');
  // Moncton's three tries and 1.2 s spacing are untouched.
  assert.match(ROUTER, /for \(let attempt = 1; attempt <= 3; attempt\+\+\) \{/);
});

// ── the words ────────────────────────────────────────────────────────────────
const LANGS = ['en', 'fr', 'es', 'de', 'it', 'pt', 'ja', 'zh', 'ar'];
function gateLbl() {
  const at = CORE.indexOf('var _GATE_LBL = {');
  const end = CORE.indexOf('\n};', at);
  return vm.runInNewContext('(' + CORE.slice(at + 'var _GATE_LBL = '.length, end + 2) + ')');
}
// The words live in the one store (board-strings.js); _GATE_LBL is frozen.
const BS_SRC = fs.readFileSync(path.join(ROOT, 'fids-current', 'js', 'board-strings.js'), 'utf8');
const STORE = require(path.join(ROOT, 'fids-current', 'js', 'board-strings.js'));
test('every new passenger word is in all nine languages, none of them English left behind', () => {
  const T = STORE.STR;
  const frozen = gateLbl();
  for (const key of ['feedUnavailable', 'feedStale', 'feedLastUpdate']) {
    assert.ok(!(key in frozen), key + ' is in the store, not in the frozen _GATE_LBL');
    const e = T[key];
    assert.ok(e, key);
    for (const l of LANGS) assert.ok(typeof e[l] === 'string' && e[l].trim(), `${key}.${l}`);
    for (const l of LANGS.slice(1)) assert.notEqual(e[l], e.en, `${key}.${l} is not the English`);
    if (key !== 'feedUnavailable') for (const l of LANGS) assert.ok(e[l].includes('{TIME}'), `${key}.${l} carries the time`);
  }
  assert.equal(T.feedStale.en, 'Live data unavailable · last update {TIME}');
  assert.equal(T.feedStale.fr, 'Données en direct indisponibles · dernière mise à jour {TIME}');
  assert.match(T.feedUnavailable.ja, /[぀-ヿ一-鿿]/);
  assert.match(T.feedUnavailable.zh, /[一-鿿]/);
  assert.match(T.feedUnavailable.ar, /[؀-ۿ]/);
});

test('the pair: the board\'s two languages on one line, French first in Québec, each time in its own clock, Arabic right to left', () => {
  const fnOf = (name) => { const at = CORE.indexOf('function ' + name + '('); return CORE.slice(at, CORE.indexOf('\n}\n', at) + 2); };
  const src = ['fidsEscHtml', 'frFirstAirport', '_fidsClockForLang', '_gateLbl', '_fidsFeedPairHtml'].map(fnOf).join('\n');
  const run = (ap, langs) => {
    const ctx = { _GATE_LBL: {}, AP: { YYZ: { tz: 'America/Toronto' }, YUL: { tz: 'America/Toronto' }, DXB: { tz: 'Asia/Dubai' } }, langs,
      document: { getElementById: () => ({ value: ap }) } };
    vm.createContext(ctx);
    vm.runInContext(BS_SRC, ctx);
    vm.runInContext(src, ctx);
    return vm.runInContext('_fidsFeedPairHtml("feedStale", Date.parse("2026-10-04T16:20:00Z"))', ctx);
  };
  const yyz = run('YYZ', ['en', 'fr']);
  assert.match(yyz, /^<span class="ffn-half" lang="en">Live data unavailable · last update 12:20pm<\/span><span class="bs-sep" aria-hidden="true">\|<\/span><span class="ffn-half" lang="fr" data-i18n-src="careful">Données en direct indisponibles · dernière mise à jour 12:20<\/span>$/,
    'the store\'s words, each half marked with its language, each time in its own clock');
  const yul = run('YUL', ['en', 'fr']);
  assert.ok(yul.indexOf('lang="fr"') < yul.indexOf('lang="en"'), 'French first in Québec');
  const dxb = run('DXB', ['en', 'ar']);
  assert.match(dxb, /lang="ar" dir="rtl"[^>]*>البيانات المباشرة غير متاحة · آخر تحديث 20:20</, 'Arabic reads the 24-hour clock, right to left');
});

test('the board: the empty panel says it before "no flights", the strip sits above the ticker, and nothing is loud', () => {
  const st = CORE.slice(CORE.indexOf('function setState(which, show)'), CORE.indexOf("// v23430 — A DEAD BOARD SENDS ITSELF TO THE TOUR."));
  assert.ok(st.indexOf('_fidsFeedDownPanel(el, ap)') > 0 && st.indexOf('_fidsFeedDownPanel(el, ap)') < st.indexOf("BoardStrings.pair('noFlightsWindow'"),
    'a feed that is down is asked about first');
  const panel = CORE.slice(CORE.indexOf('function _fidsFeedDownPanel('), CORE.indexOf('\n}\n', CORE.indexOf('function _fidsFeedDownPanel(')));
  // v23998 — through the same test as the gate and the belt: a live board
  // with a feed, its feed unavailable or stale.
  assert.match(panel, /var fd = _fidsFeedDownFor\(ap, /);
  const downFor = CORE.slice(CORE.indexOf('function _fidsFeedDownFor('), CORE.indexOf('\n}\n', CORE.indexOf('function _fidsFeedDownFor(')));
  assert.match(downFor, /if \(!code \|\| !LIVE_MODE\) return null;/);
  // 2026-11-18: an airport with no feed of ours still says nothing here,
  // unless it has a state in AIRPORT_FEED_NOTICE (tests/airport-feed-notice.test.js).
  assert.match(downFor, /if \(!_fidsAirportHasFeed\(code\) && !named\) return null;/);
  assert.match(downFor, /fd\.state === 'unavailable' \|\| fd\.state === 'stale'/);
  assert.match(panel, /_fidsFeedPairHtml\('feedUnavailable'\)/);
  const avail = CORE.slice(CORE.indexOf('function _fidsRowsAvail('), CORE.indexOf('\n}\n', CORE.indexOf('function _fidsRowsAvail(')));
  assert.match(avail, /getElementById\('fidsFeedNotice'\)/, 'rows stop above the strip');
  const notice = CORE.slice(CORE.indexOf('function _fidsFeedNoticeUpdate('), CORE.indexOf('\n}\n', CORE.indexOf('function _fidsFeedNoticeUpdate(')));
  assert.match(notice, /tk\.parentNode\.insertBefore\(bar, tk\)/, 'above the ticker');
  assert.match(notice, /var onBoard = \(sType === 'main'\);/, 'the departures/arrivals board…');
  assert.match(notice, /var dedicated = \(sType === 'gate' \|\| sType === 'baggage'\);/, '…and the gate and baggage screens');
  // No LIVE stamp unless the feed is live.
  const stamp = CORE.slice(CORE.indexOf('function _fidsFeedStamp('), CORE.indexOf('\n}\n', CORE.indexOf('function _fidsFeedStamp(')));
  assert.match(stamp, /var live = !st \|\| st\.state === 'live';/);
  assert.match(stamp, /if \(live\) \{[\s\S]*?return;\n    \}/);
  assert.match(stamp, /if \(pill\) pill\.style\.visibility = live \? '' : 'hidden';/, 'the stamp is hidden while the feed is not live');
  // Calm: the block never animates, and every colour in it is a grey.
  const at = CSS.indexOf("v23996 — WHEN THE AIRPORT'S FEED IS DOWN");
  // The block runs to the next numbered block's banner.
  const next = CSS.slice(at + 10).search(/\/\* *[═━]*\s*v2\d{4} /);
  const block = CSS.slice(CSS.lastIndexOf('/*', at), next > 0 ? at + 10 + next : undefined);
  assert.ok(block.includes('#fidsFeedNotice') && block.includes('.ffn-box'), 'the whole block');
  assert.doesNotMatch(block.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(animation|transition): none !important;/g, ''), /animation|transition|@keyframes/);
  const cols = [];
  for (const m of block.matchAll(/#([0-9a-f]{6})\b/gi)) cols.push([0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)));
  for (const m of block.matchAll(/rgba?\((\d+),\s*(\d+),\s*(\d+)/g)) cols.push([+m[1], +m[2], +m[3]]);
  assert.ok(cols.length >= 5);
  for (const c of cols) assert.ok(Math.max(...c) - Math.min(...c) <= 40, 'not a grey: ' + c.join(','));
});

// ── the dock readers: docked ∪ auto, and nobody writes auto ─────────────────
test('the boards treat the admin\'s list plus the automatic one as docked', () => {
  const at = CORE.indexOf('function fidsDryDock()');
  const fn = CORE.slice(at, CORE.indexOf('\n}\n', at) + 2);
  const run = (cache) => plain(vm.runInNewContext(fn + '; fidsDryDock()', { _dryDockCache: cache }));
  assert.deepEqual(run(null), []);
  assert.deepEqual(run({ docked: ['SYD'] }), ['SYD']);
  assert.deepEqual(run({ docked: ['SYD'], auto: ['YYZ', 'SYD'] }), ['SYD', 'YYZ']);
  assert.deepEqual(run({ docked: [], auto: ['yyz'] }), ['YYZ']);
});

// v24250 — the dock list left the old menu (an Admin copy of the Dry dock
// card on the settings page, Airport): the same two promises are kept there.
test('the settings page shows the automatic dock and never saves it', () => {
  for (const gone of ['function _ddSave(', 'function ddDock(', 'function ddUndock(', '_ddAuto']) {
    assert.equal(MENU.indexOf(gone), -1, gone + ' is gone from the old menu');
  }
  const S = fs.readFileSync(path.join(ROOT, 'settings-site', 'public', 'settings.js'), 'utf8');
  const fn = (sig) => { const i = S.indexOf(sig); assert.ok(i >= 0, sig); return S.slice(i, S.indexOf('\n  }\n', i) + 4); };
  const lists = fn('function dockLists(d) {');
  assert.match(lists, /itself: codes\(d\.auto\)/, 'the automatic list is shown, apart from the staff one');
  assert.match(lists, /i\.state === 'error' \? 'Its own flight list is down\{since\}\. [^']+' : 'Its own flight list is refusing us\{since\}\. /, 'an outage and a refusal read apart (v24217)');
  // the save sends the manual list alone: the automatic one is the worker's
  const dock = fn('function dock(code, into) {');
  assert.match(dock, /var next = d\.docked\.filter\(function \(c\) \{ return c !== code; \}\);/);
  assert.doesNotMatch(dock, /d\.auto|\.watch|\.partial/, 'the save is built from the manual list alone');
});

test('the rotator caches docked ∪ auto and still never touches the running list', () => {
  const at = ROTATE.indexOf('function checkDock');
  const body = ROTATE.slice(at, ROTATE.indexOf('\n      }', at));
  assert.match(body, /Array\.isArray\(doc\.auto\) \? doc\.auto : \[\]/);
  assert.match(body, /var next = JSON\.stringify\(\{ docked: _all \}\);/, 'one cached list, read unchanged by the selection block');
  assert.match(body, /return _all\.indexOf\(c\) !== -1;/);
  assert.match(body, /reloadPending = true/);
  assert.doesNotMatch(body, /\baps\b/);
});

// ── what the first review of this branch found ──────────────────────────────
test('a list younger than five minutes is not "old data": the strip waits until it is', async () => {
  const B = board(() => json({ error: 'blocked' }, 503));
  const S = B.win.__fidsFeedStatus;
  S.YYZ = { dep: { state: 'stale', asOf: B.now - 4 * MIN }, arr: { state: 'stale', asOf: B.now - 4 * MIN } };
  assert.equal(B.win.fidsFeedStatus('YYZ', 'dep').state, 'live', 'four minutes old reads as live (the worker serves its shared copy as live this long)');
  assert.equal(B.win.fidsFeedStatus('YYZ').state, 'live');
  B.tick(MIN + 1);
  assert.equal(B.win.fidsFeedStatus('YYZ', 'dep').state, 'stale', 'past five minutes it says how old');
  assert.equal(B.win.fidsFeedStatus('YYZ').state, 'stale');
  S.YYZ = { dep: { state: 'stale', asOf: null } };
  assert.equal(B.win.fidsFeedStatus('YYZ', 'dep').state, 'stale', 'a list of unknown age is never passed off as live');
});

test('Moncton: refusals are tried three times as before, only the last try asks for the worker\'s copy, and the screen\'s own newer list wins', async () => {
  const MON = (now) => [{ flightId: 'PD2373', localTimestamp: Math.floor(now / 1000) + 3600 - 3 * 3600, scheduledTime: '5:00 PM', status: 'On Time', city: 'Toronto' }];
  let mood = 'ok', workerAsOf = 0;
  const B = board((u, i, now) => {
    if (!u.startsWith(PROXY + '/yqm/')) return new Response('{}', { status: 404 });
    if (mood === 'ok') return json(MON(now), 200, { 'X-Feed-State': 'live' });
    if (/lastgood=1/.test(u) && workerAsOf) return json(MON(now), 200, { 'X-Feed-State': 'stale', 'X-Feed-As-Of': new Date(workerAsOf).toISOString() });
    return json({ error: 'blocked', state: 'blocked', airport: 'YQM', detail: 'yqm-upstream-unavailable' }, 503, { 'X-Feed-State': 'blocked' });
  });
  B.ctx.AP.YQM = { tz: 'America/Moncton' };
  const good = await B.win.adbFetch('YQM', 'Departure');
  assert.equal(good.departures.length, 1);
  const own = B.now;
  // Refused: three tries, the last asking for the copy; the copy is older than this screen's own list.
  mood = 'down'; workerAsOf = own - 4 * MIN; B.calls.length = 0; B.tick(30000);
  const kept = await B.win.adbFetch('YQM', 'Departure');
  const yqmCalls = B.calls.filter((c) => c.includes('/yqm/'));
  assert.deepEqual(plain(yqmCalls), [PROXY + '/yqm/flights/departures', PROXY + '/yqm/flights/departures', PROXY + '/yqm/flights/departures?lastgood=1']);
  assert.equal(kept.departures.length, 1);
  const raw = B.win.__fidsFeedStatus.YQM.dep;
  assert.equal(raw.state, 'stale');
  assert.equal(raw.asOf, own, "the screen's own list, which is newer than the worker's copy");
  assert.equal(B.win.fidsFeedStatus('YQM', 'dep').state, 'live', 'thirty seconds old: no strip for a refusal');
  // A screen with nothing of its own takes the worker's copy, dated from then.
  const cold = board((u, i, now) => /lastgood=1/.test(u)
    ? json(MON(now), 200, { 'X-Feed-State': 'stale', 'X-Feed-As-Of': new Date(now - 20 * MIN).toISOString() })
    : json({ error: 'blocked', state: 'blocked', airport: 'YQM', detail: 'yqm-upstream-unavailable' }, 503, { 'X-Feed-State': 'blocked' }));
  cold.ctx.AP.YQM = { tz: 'America/Moncton' };
  const c1 = await cold.win.adbFetch('YQM', 'Departure');
  assert.equal(c1.departures.length, 1);
  assert.equal(cold.win.fidsFeedStatus('YQM', 'dep').state, 'stale');
  assert.equal(cold.win.fidsFeedStatus('YQM', 'dep').asOf, cold.now - 20 * MIN);
});

test('Moncton hangs: a screen with no list goes straight to the last try, one that has a list asks again, and a try without any answer is given up', async () => {
  const MON = (now) => [{ flightId: 'PD2373', localTimestamp: Math.floor(now / 1000) + 3600 - 3 * 3600, scheduledTime: '5:00 PM', status: 'On Time', city: 'Toronto' }];
  const copy = (now) => json(MON(now), 200, { 'X-Feed-State': 'stale', 'X-Feed-As-Of': new Date(now - 20 * MIN).toISOString() });
  const no = () => json({ error: 'error', state: 'error', airport: 'YQM' }, 503, { 'X-Feed-State': 'error' });
  const two = [PROXY + '/yqm/flights/departures', PROXY + '/yqm/flights/departures?lastgood=1'];
  const asked = (B) => plain(B.calls.filter((c) => c.includes('/yqm/')));
  // the worker gave up after ten seconds: the second try is left out
  const B = board((u, i, now) => { if (/lastgood=1/.test(u)) return copy(now); B.tick(10000); return no(); });
  B.ctx.AP.YQM = { tz: 'America/Moncton' };
  assert.equal((await B.win.adbFetch('YQM', 'Departure')).departures.length, 1, 'the last good list');
  assert.deepEqual(asked(B), two);
  assert.equal(B.win.fidsFeedStatus('YQM', 'dep').state, 'stale');
  // the worker does not answer either: the page gives the try up itself
  const limits = [];
  const C = board((u, i, now) => {
    if (/lastgood=1/.test(u)) return copy(now);
    return new Promise((yes, stop) => { i.signal.addEventListener('abort', () => stop(i.signal.reason)); C.tick(limits[0]); setImmediate(C.cut); });
  });
  C.ctx.AP.YQM = { tz: 'America/Moncton' };
  const ended = [];
  C.ctx.AbortController = AbortController; C.ctx.clearTimeout = (id) => ended.push(id);
  C.ctx.setTimeout = (fn, ms) => { if (ms > 9000) { limits.push(ms); C.cut = fn; return ms; } fn(); return 0; };
  assert.equal((await C.win.adbFetch('YQM', 'Departure')).departures.length, 1);
  assert.deepEqual(asked(C), two);
  assert.deepEqual(plain(limits), [15000, 40000, 60000], 'the last try, which brings the list, waits longer than the worker does, and a slow line has a minute for the rest');
  assert.deepEqual(plain(ended), [15000, 40000, 60000], 'each limit ends with its try');
  // one stalled connection while the site is well: a screen that has a list asks
  // again and has the live one, and not the old copy; past its three hours the
  // list is none, and the copy is taken at once
  for (const [old, addresses] of [[5 * MIN, [two[0], two[0]]], [181 * MIN, two]]) {
    let stalls = 0;
    const D = board((u, i, now) => { if (/lastgood=1/.test(u)) return copy(now); if (stalls-- > 0) { D.tick(10000); return no(); } return json(MON(now), 200, { 'X-Feed-State': 'live' }); });
    D.ctx.AP.YQM = { tz: 'America/Moncton' };
    await D.win.adbFetch('YQM', 'Departure');
    D.tick(old); D.calls.length = 0; stalls = 1;
    assert.equal((await D.win.adbFetch('YQM', 'Departure')).departures.length, 1);
    assert.deepEqual(asked(D), addresses, old / MIN + ' minutes old');
    assert.equal(D.win.fidsFeedStatus('YQM', 'dep').state, addresses === two ? 'stale' : 'live');
  }
});

test('Moncton departures: the page asks its own site for the takeoff notes only when the worker did not fold them (X-Feed-Up), and never reads a list from the browser cache', async () => {
  // v24294 — the worker folds the receiver's takeoffs into the answer and says
  // so (X-Feed-Up: rx); the page then skips its own fold. Without that word
  // (an older worker, a slow or refused site) the page folds them as before.
  const MON = (now) => [{ flightId: 'PD2373', localTimestamp: Math.floor(now / 1000) + 3600 - 3 * 3600, scheduledTime: '5:00 PM', status: 'On Time', city: 'Toronto' }];
  let up = true;
  const inits = [];
  const B = board((u, init, now) => {
    if (u === '/traffic/YQM/takeoffs') return json({ ap: 'YQM', now: 0, takeoffs: [] });
    if (!u.startsWith(PROXY + '/yqm/')) return new Response('{}', { status: 404 });
    inits.push(init || {});
    return json(MON(now), 200, Object.assign({ 'X-Feed-State': 'live' }, up ? { 'X-Feed-Up': 'rx' } : {}));
  });
  B.ctx.AP.YQM = { tz: 'America/Moncton' };
  // a page served over https, as the boards are: its own site answers the notes
  B.ctx.location = { protocol: 'https:', hostname: 'fids.example', origin: 'https://fids.example', search: '' };
  const traffic = () => B.calls.filter((c) => c.startsWith('/traffic/')).length;
  const a = await B.win.adbFetch('YQM', 'Departure');
  assert.equal(a.departures.length, 1);
  assert.equal(traffic(), 0, 'the worker folded them: no request for the notes');
  assert.ok(inits.length >= 1 && inits.every((i) => i.cache === 'no-store'), 'every list asked past the browser cache');
  await B.win.adbFetch('YQM', 'Arrival');
  assert.equal(traffic(), 0, 'the arrivals never ask for them');
  // an answer without the word: the page folds them itself, as before
  up = false; B.tick(5 * MIN);
  const b = await B.win.adbFetch('YQM', 'Departure');
  assert.equal(b.departures.length, 1);
  assert.deepEqual(plain(B.calls.filter((c) => c.startsWith('/traffic/'))), ['/traffic/YQM/takeoffs']);
});

test('Moncton: three refusals and no list anywhere — an empty second source says "unavailable", rows from it are live', async () => {
  // The webhook cache answers Moncton's window URL. Rows from it are Moncton's
  // own (live); nothing from it, after cyqm.ca refused all three tries and no
  // list is left anywhere, is not a quiet hour.
  let second = [];
  const B = board((u, i, now) => {
    if (u.startsWith(PROXY + '/yqm/')) {
      return json({ error: 'blocked', state: 'blocked', airport: 'YQM', detail: 'yqm-upstream-unavailable' }, 503, { 'X-Feed-State': 'blocked' });
    }
    if (u.startsWith(PROXY + '/flights/airports/iata/YQM/')) return json({ departures: second });
    if (u.startsWith(PROXY + '/flights/cached/')) return json({ flights: [] });
    throw new Error('unexpected ' + u);
  });
  B.ctx.AP.YQM = { tz: 'America/Moncton' };
  const out = await B.win.adbFetch('YQM', 'Departure');
  assert.deepEqual(plain(out), { departures: [] });
  assert.equal(B.win.fidsFeedStatus('YQM', 'dep').state, 'unavailable', 'not NO FLIGHTS IN WINDOW');
  assert.equal(B.calls.filter((c) => c.includes('/yqm/')).length, 3, 'the three tries ran first');
  second = [{ number: 'PD 2373', airline: { name: 'Porter', iata: 'PD' }, departure: { scheduledTime: { utc: new Date(B.now + 3600000).toISOString().replace('T', ' ').slice(0, 16) + 'Z' } }, arrival: { airport: { iata: 'YYZ' } } }];
  B.tick(5 * MIN);
  const out2 = await B.win.adbFetch('YQM', 'Departure');
  assert.ok(out2.departures.length >= 1, 'the second source\'s rows are shown');
  assert.equal(B.win.fidsFeedStatus('YQM', 'dep').state, 'live', 'and they are live');
});

test("Moncton: a list from the second source is this screen's last good list too — the next failure keeps it, with its time", async () => {
  // cyqm.ca refused and the webhook cache answered: those rows are on screen.
  // Moncton's own chain only keeps cyqm.ca's lists, so without a copy here
  // the next poll that failed everywhere emptied the board.
  let mood = 'second';
  const second = (now) => [{ number: 'PD 2373', airline: { name: 'Porter', iata: 'PD' }, departure: { scheduledTime: { utc: new Date(now + 3600000).toISOString().replace('T', ' ').slice(0, 16) + 'Z' } }, arrival: { airport: { iata: 'YYZ' } } }];
  const B = board((u, i, now) => {
    if (u.startsWith(PROXY + '/yqm/')) {
      return json({ error: 'blocked', state: 'blocked', airport: 'YQM', detail: 'yqm-upstream-unavailable' }, 503, { 'X-Feed-State': 'blocked' });
    }
    if (u.startsWith(PROXY + '/flights/airports/iata/YQM/')) return mood === 'second' ? json({ departures: second(now) }) : json({ error: 'error', state: 'error', airport: 'YQM' }, 503, { 'X-Feed-State': 'error' });
    if (u.startsWith(PROXY + '/flights/cached/')) return json({ flights: [] });
    throw new Error('unexpected ' + u);
  });
  B.ctx.AP.YQM = { tz: 'America/Moncton' };
  const t0 = B.now;
  const good = await B.win.adbFetch('YQM', 'Departure');
  assert.ok(good.departures.length >= 1);
  assert.equal(B.win.fidsFeedStatus('YQM', 'dep').state, 'live');
  mood = 'down';
  B.tick(20 * MIN);
  const kept = await B.win.adbFetch('YQM', 'Departure');
  assert.equal(kept.departures.length, good.departures.length, 'the rows on screen stay');
  const st = B.win.fidsFeedStatus('YQM', 'dep');
  assert.equal(st.state, 'stale', 'and the board says how old they are');
  assert.equal(st.asOf, t0, 'dated from when the second source answered');
  assert.equal(B.ls.getItem('fids_feed_lastgood_YQM_dep'), null, 'Moncton stores its own copies: this one stays in memory');
});

test('a board talking to the worker as it is deployed today (before feed protection) reads its answers as it always did', async () => {
  // The board (fids) and the proxy (fids-proxy) deploy separately, and a
  // screen can hold a cached board for hours: the new board must read the old
  // worker. Moncton's answer, as the live worker sent it (2026-10-05): a bare
  // array, X-Feed-Source and X-Feed-Remembered, no X-Feed-State, no _feed.
  const at = (now, h) => Math.floor(now / 1000) + h * 3600;
  const cyqm = (now) => [
    { flightId: 'AC659', flightNumber: '659', airlineName: 'Air Canada', airlineCode: 'AC', airportCity: 'Montreal', airportCode: 'YUL',
      localTimestamp: at(now, 1), displayDate: 'Oct 5', scheduledTime: '1:20 PM', terminal: '', gate: '2', status: 'On Time', actualTime: '' },
    { flightId: 'PD2374', flightNumber: '2374', airlineName: 'Porter', airlineCode: 'PD', airportCity: 'Toronto', airportCode: 'YYZ',
      localTimestamp: at(now, 3), displayDate: 'Oct 5', scheduledTime: '3:40 PM', terminal: '', gate: '4', status: 'On Time', actualTime: '' }];
  const OLD = { 'Content-Type': 'application/json', 'X-Feed-Source': 'yqm-cyqm-proxy', 'X-Feed-Remembered': '0' };
  let mood = 'ok';
  const B = board((u, i, now) => {
    if (u.startsWith(PROXY + '/yqm/')) {
      return mood === 'ok' ? new Response(JSON.stringify(cyqm(now)), { status: 200, headers: OLD })
        // the old worker's refusal: a 503 with its own error word, no X-Feed-State
        : new Response(JSON.stringify({ error: 'yqm-upstream-unavailable' }), { status: 503, headers: { 'Content-Type': 'application/json' } });
    }
    if (u.startsWith(PROXY + '/flights/airports/iata/YQM/')) return new Response(JSON.stringify({ error: 'adb-disconnected' }), { status: 503, headers: { 'Content-Type': 'application/json', 'X-Feed-Source': 'adb-disconnected' } });
    if (u.startsWith(PROXY + '/flights/cached/')) return json({ flights: [] });
    if (u.startsWith(PROXY + '/flights/yyz')) return json({ list: pearsonRows(now) });
    throw new Error('unexpected ' + u);
  });
  B.ctx.AP.YQM = { tz: 'America/Moncton' };
  const t0 = B.now;
  const out = await B.win.adbFetch('YQM', 'Departure');
  assert.equal(out.departures.length, 2, "Moncton's rows");
  assert.equal(B.win.fidsFeedStatus('YQM', 'dep').state, 'live', 'an answer with no X-Feed-State is live');
  assert.equal(B.calls.filter((c) => c.includes('/yqm/')).length, 1, 'asked once');
  const yyz = await B.win.adbFetch('YYZ', 'Departure');
  assert.equal(yyz.departures.length, 3);
  assert.equal(B.win.fidsFeedStatus('YYZ', 'dep').state, 'live', '{ list } with no _feed is live');
  // The old worker refuses: Moncton's own list is kept and said to be from then.
  mood = 'down'; B.calls.length = 0; B.tick(40 * MIN);
  const kept = await B.win.adbFetch('YQM', 'Departure');
  assert.equal(kept.departures.length, 2, 'the last good list, not nothing');
  assert.equal(B.win.fidsFeedStatus('YQM', 'dep').state, 'stale');
  assert.equal(B.win.fidsFeedStatus('YQM', 'dep').asOf, t0);
  assert.deepEqual(plain(B.calls.filter((c) => c.includes('/yqm/'))), [PROXY + '/yqm/flights/departures', PROXY + '/yqm/flights/departures', PROXY + '/yqm/flights/departures?lastgood=1'],
    'three tries as before; the old worker ignores ?lastgood=1 and answers as it always has');
});

test('the stored copies keep to a budget: too big is not stored, the oldest go first, and a live list is stored at most every three minutes', async () => {
  // Registry airports: the window answers ADB-shaped rows, which the board keeps as they are.
  const pad = 'x'.repeat(560);
  const rowsOf = (n, now) => Array.from({ length: n }, (_, i) => ({ number: 'UA' + i, airline: { name: 'United Airlines', iata: 'UA' },
    departure: { scheduledTime: { utc: new Date(now + i * MIN).toISOString() }, gate: 'B' + i }, arrival: { airport: { iata: 'YUL', name: 'Montréal' } }, note: pad }));
  let n = 3;
  const B = board((u, i, now) => json({ departures: rowsOf(n, now), _feed: { state: 'live' } }));
  const stored = () => [...B.ls.m.keys()].filter((k) => k.startsWith('fids_feed_lastgood_') && k !== 'fids_feed_lastgood_index');
  const total = () => stored().reduce((t, k) => t + B.ls.getItem(k).length, 0);
  await B.win.adbFetch('ORD', 'Departure');
  const first = B.ls.getItem('fids_feed_lastgood_ORD_dep');
  assert.ok(first);
  B.tick(MIN);
  await B.win.adbFetch('ORD', 'Departure');
  assert.equal(B.ls.getItem('fids_feed_lastgood_ORD_dep'), first, 'a minute later: memory only, storage untouched');
  B.tick(3 * MIN);
  await B.win.adbFetch('ORD', 'Departure');
  assert.notEqual(B.ls.getItem('fids_feed_lastgood_ORD_dep'), first, 'three minutes on: stored again');
  // Big airports: each copy fits on its own, two do not fit together.
  n = 1100;
  for (const ap of ['DEN', 'SFO']) { await B.win.adbFetch(ap, 'Departure'); B.tick(1000); }
  const one = B.ls.getItem('fids_feed_lastgood_SFO_dep').length;
  assert.ok(one > 600000 && one < 900000, 'a copy of ' + one + ' characters');
  assert.ok(!stored().includes('fids_feed_lastgood_DEN_dep'), 'the older big copy went to make room');
  assert.ok(stored().includes('fids_feed_lastgood_ORD_dep'), 'a small one that still fits stays');
  assert.ok(total() <= 1200000, 'all copies together within the budget: ' + total());
  // Too big for any copy: not stored, and the older stored copy of it is not left behind.
  n = 1800; B.tick(4 * MIN);
  const out = await B.win.adbFetch('SFO', 'Departure');
  assert.equal(out.departures.length, 1800, 'the board still has the whole list');
  assert.ok(!stored().includes('fids_feed_lastgood_SFO_dep'));
  assert.ok(B.win._feedLgMem.fids_feed_lastgood_SFO_dep, 'kept in memory');
});

// _fidsFeedNoticeUpdate in a small DOM: where the strip goes on each screen.
function noticeDom(sType, stDep, stArr, opts) {
  opts = opts || {};
  const at = CORE.indexOf('function _fidsFeedNoticeUpdate(');
  const fn = CORE.slice(at, CORE.indexOf('\n}\n', at) + 2);
  const mk = (tag, id) => {
    const el = { tagName: tag, id: id || '', style: {}, children: [], parentNode: null, _cls: new Set(), attrs: {},
      classList: { add: (c) => el._cls.add(c), remove: (c) => el._cls.delete(c), contains: (c) => el._cls.has(c),
        toggle: (c, on) => { if (on === undefined ? !el._cls.has(c) : on) el._cls.add(c); else el._cls.delete(c); return el._cls.has(c); } },
      setAttribute(k, v) { el.attrs[k] = v; },
      appendChild(c) { if (c.parentNode) c.parentNode.children.splice(c.parentNode.children.indexOf(c), 1); c.parentNode = el; el.children.push(c); return c; },
      insertBefore(c, ref) { if (c.parentNode) c.parentNode.children.splice(c.parentNode.children.indexOf(c), 1); c.parentNode = el; el.children.splice(el.children.indexOf(ref), 0, c); return c; },
      get nextSibling() { const p = el.parentNode; return p ? p.children[p.children.indexOf(el) + 1] || null : null; },
      getBoundingClientRect: () => ({ height: 46 }), offsetHeight: 46 };
    Object.defineProperty(el, 'className', { get: () => [...el._cls].join(' '), set: (v) => { el._cls = new Set(String(v).split(/\s+/).filter(Boolean)); } });
    return el;
  };
  const body = mk('BODY'), board = mk('DIV', 'fidsBoard'), ticker = mk('DIV'), panel = mk('DIV', 'panelEmpty'), apSel = { value: 'YYZ' };
  body.appendChild(board); board.appendChild(ticker);
  panel.style.display = 'none';
  const props = {};
  const ctx = {
    LIVE_MODE: true, screenType: sType, mode: 'dep', AP: { YYZ: { tz: 'America/Toronto' } }, window: { innerWidth: opts.vw || 1680, innerHeight: opts.vh || 1050 }, Event: class { constructor(t) { this.type = t; } },
    document: {
      body, documentElement: { style: { setProperty: (k, v) => { props[k] = v; } } },
      getElementById: (id) => ({ apSel, panelEmpty: panel })[id] || (function find(n) { if (n.id === id) return n; for (const c of n.children) { const f = find(c); if (f) return f; } return null; })(body),
      querySelector: (q) => (q === '.ticker' ? ticker
        : (opts.inView && q === (sType === 'baggage' ? '#baggageView .ffn-inview' : '#gateView .ffn-inview')) ? { getBoundingClientRect: () => opts.inView } : null),
      createElement: (t) => mk(t.toUpperCase())
    },
    _fidsFeedStatusFor: (ap, dir) => (dir === 'arr' ? stArr : dir === 'dep' ? stDep : stDep),
    _fidsFeedPairHtml: (key, asOf) => key + (asOf ? '@' + asOf : ''),
    _fidsFeedStamp() {}
  };
  ctx.window.dispatchEvent = () => {};
  ctx.dispatchEvent = () => {};
  vm.runInNewContext(fn + '; _fidsFeedNoticeUpdate();', ctx);
  const bar = ctx.document.getElementById('fidsFeedNotice');
  return { bar, body, board, ticker, props };
}
test('the strip: above the ticker on the board; on the gate and belt screens fixed to the bottom, with the view giving up its height', () => {
  const stale = { state: 'stale', asOf: 1000 }, live = { state: 'live' }, none = { state: 'unavailable', asOf: null };
  const main = noticeDom('main', stale, live);
  assert.equal(main.bar.parentNode, main.board);
  assert.equal(main.bar.nextSibling, main.ticker, 'above the ticker');
  assert.ok(!main.bar.classList.contains('fids-feed-notice--fixed'));
  assert.ok(!main.body.classList.contains('fids-feed-notice-fixed-on'));
  assert.equal(main.bar.innerHTML, 'feedStale@1000');
  const gate = noticeDom('gate', stale, live);
  assert.equal(gate.bar.parentNode, gate.body, 'outside the gate view, which is rebuilt on every render');
  assert.ok(gate.bar.classList.contains('fids-feed-notice--fixed'));
  assert.ok(gate.body.classList.contains('fids-feed-notice-fixed-on'), 'the view gives up the strip\'s height');
  assert.equal(gate.props['--ffn-h'], '46px');
  assert.equal(gate.bar.innerHTML, 'feedStale@1000', 'the gate reads the departures feed');
  const belt = noticeDom('baggage', live, stale);
  assert.equal(belt.bar.innerHTML, 'feedStale@1000', 'the belt reads the arrivals feed');
  const beltNone = noticeDom('baggage', live, none);
  assert.equal(beltNone.bar.innerHTML, 'feedUnavailable', 'with nothing at all, the belt says so (it has no empty panel to)');
  assert.equal(noticeDom('main', none, live).bar, null, 'the board leaves "nothing" to its empty panel');
  const quiet = noticeDom('gate', live, live);
  assert.equal(quiet.bar, null);
  assert.ok(!quiet.body.classList.contains('fids-feed-notice-fixed-on'));
  // The CSS that makes room, never covering the screen.
  assert.match(CSS, /html body\.fids-feed-notice-fixed-on #gateView,\nhtml body\.fids-feed-notice-fixed-on #baggageView \{\n  height: calc\(100vh - var\(--ffn-h, 46px\)\) !important;/);
  assert.match(CSS, /#fidsFeedNotice\.fids-feed-notice\.fids-feed-notice--fixed \{\n  position: fixed !important;/);
});

test('the toolbar stamp: hidden while the feed is down (never reworded), the time of the list in the store\'s words, and back the moment it is live', () => {
  const at = CORE.indexOf('function _fidsFeedStamp(');
  const fn = CORE.slice(at, CORE.indexOf('\n}\n', at) + 2);
  // The operator bar gains no words of its own: nothing in it but the store's.
  assert.doesNotMatch(fn.replace(/\/\/[^\n]*/g, ''), /'[A-Z][A-Z ]+'|i18n-ok/, 'no literal words, no pragmas');
  const el = (t) => ({ textContent: t, style: {} });
  const ll = el('LIVE'), lu = el('LIVE · 12:20'), mb = el('LIVE'), dot = el('');
  dot.style.background = '#10b981';
  const pill = { style: {} };
  ll.parentNode = pill;
  const ctx = { LIVE_MODE: true, langs: ['en', 'fr'], lang: 'en', document: {
    getElementById: (id) => ({ liveLabel: ll, lastUp: lu, modeBadge: mb })[id] || null,
    querySelector: (q) => (q === '.live-dot' ? dot : null) } };
  vm.createContext(ctx);
  vm.runInContext(BS_SRC, ctx);
  vm.runInContext(fn, ctx);
  ctx._fidsFeedStamp({ state: 'unavailable', asOf: null }, 'America/Toronto');
  assert.equal(pill.style.visibility, 'hidden', 'no LIVE stamp');
  assert.equal(mb.style.visibility, 'hidden');
  assert.equal(ll.textContent, 'LIVE', 'hidden, not reworded');
  assert.equal(lu.textContent, 'Live data unavailable');
  ctx._fidsFeedStamp({ state: 'stale', asOf: Date.parse('2026-10-04T16:20:00Z') }, 'America/Toronto');
  assert.equal(lu.textContent, 'Last update 12:20 PM', 'the board\'s own clock (BoardStrings.boardTime)');
  assert.equal(dot.style.background, '#9ca3af');
  // fetchLive() sets the label only before it asks: a board that recovered
  // must not stay hidden until the next poll.
  ctx._fidsFeedStamp({ state: 'live', asOf: null }, 'America/Toronto');
  assert.equal(pill.style.visibility, '');
  assert.equal(mb.style.visibility, '');
  assert.equal(lu.textContent, 'LIVE · 12:20', 'what it said before');
  assert.equal(dot.style.background, '#10b981');
});

test('on a phone, one language alone wider than the screen wraps inside itself instead of running off both edges', () => {
  const at = CSS.indexOf('html body #fidsFeedNotice .ffn-half,\nhtml body #panelEmpty.fids-feed-down .ffn-half {\n  white-space: nowrap;');
  assert.ok(at > 0, 'each half is whole on its line on a screen wide enough');
  const after = CSS.slice(at, at + 800);
  assert.match(after, /@media \(max-width: 700px\) \{\n  html body #fidsFeedNotice \.ffn-half,\n  html body #panelEmpty\.fids-feed-down \.ffn-half \{\n    white-space: normal;/,
    'the phone rule comes after the nowrap rule it overrides');
});

test('the Login chip and the build tag sit above the fixed strip, never on its words', () => {
  // Both are position:fixed by an inline style (bottom 14px / 1px); only an
  // !important rule moves them, and only while the fixed strip is up.
  // v24200 — the Login chip is gone from the boards (staff sign in with
  // login in the address); its rule above the strip is kept, harmless.
  for (const page of ['gids.html', 'bids.html', 'fids.html']) {
    const html = fs.readFileSync(path.join(ROOT, 'fids-current', page), 'utf8');
    assert.doesNotMatch(html, /id="ocAdminLogin"/, page);
  }
  assert.match(CORE, /d\.style\.cssText = 'position:fixed;left:7px;bottom:1px;/);
  assert.match(CSS, /html body\.fids-feed-notice-fixed-on #ocAdminLogin \{\n  bottom: calc\(var\(--ffn-h, 46px\) \+ 14px\) !important;\n\}/);
  assert.match(CSS, /html body\.fids-feed-notice-fixed-on #fidsBuildTag \{\n  bottom: calc\(var\(--ffn-h, 46px\) \+ 1px\) !important;\n\}/);
});

test('a registry screen sent to the tour by a dock carries its id, and the tour sends it home once the airport is undocked', () => {
  const at = CORE.indexOf('function _fidsDockedSelfCheck()');
  const self = CORE.slice(at, CORE.indexOf('\n}\n', at));
  assert.match(self, /window\.location\.replace\('\/rotate\?tour=1&screen=' \+ encodeURIComponent\(_fidsScreenId\(\)\)\);/);
  // The tour keeps screen= for itself: a board in a frame never sees it.
  assert.match(ROTATE, /var _homeScreen = [^\n]*q\.get\('screen'\)\);\n\s*q\.delete\('screen'\);[\s\S]*?var childQ = q\.toString\(\);/);
  const h = ROTATE.indexOf('function checkHome()');
  const home = ROTATE.slice(h, ROTATE.indexOf('\n      }\n', h));
  assert.match(home, /if \(!_homeScreen \|\| window\.self !== window\.top\) return;/);
  assert.match(home, /dock\.docked\.concat\(Array\.isArray\(dock\.auto\) \? dock\.auto : \[\]\)/, 'docked means manual or automatic');
  assert.match(home, /if \(!doc\.emergency\) \{[\s\S]*?if \(off\.indexOf\(ap\) !== -1\) return;/, 'still docked: it keeps touring, but for the emergency screen of its airport (v24318)');
  assert.match(home, /location\.replace\(u\);/);
  assert.match(home, /if \(doc\.claimed === false\) \{ location\.replace\('\/screen\.html'\); return; \}/);
  assert.doesNotMatch(home, /\baps\b/, 'a navigation, never a change to the running list');
  assert.match(ROTATE, /if \(_homeScreen\) setInterval\(checkHome, 20000\);/);
});

test('checkHome, run: back to the assigned board once undocked, nowhere while docked, and unreadable answers change nothing', async () => {
  const h = ROTATE.indexOf('function checkHome()');
  const src = ROTATE.slice(h, ROTATE.indexOf('\n      }\n', h) + 8);
  const run = async (screenDoc, dockDoc) => {
    const went = [];
    const ctx = {
      _homeScreen: 'ABC234', DOCK_URL: 'https://x/api/dry-dock', SCREENS_URL: 'https://x/api/screens/', Date, Promise, String, Array, encodeURIComponent, console: { log() {} },
      window: {}, location: { replace: (u) => went.push(u) },
      fetch: async (u) => ({ ok: true, json: async () => (String(u).includes('/screens/') ? screenDoc : dockDoc) })
    };
    ctx.window.self = ctx.window; ctx.window.top = ctx.window;
    vm.runInNewContext(src + '; checkHome();', ctx);
    for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
    return went;
  };
  const scr = { claimed: true, airport: 'YYZ', board: 'gids', gate: 'E53' };
  assert.deepEqual(await run(scr, { docked: ['SYD'], auto: ['YYZ'] }), [], 'auto-docked: stays on the tour');
  assert.deepEqual(await run(scr, { docked: ['YYZ'], auto: [] }), [], 'docked by hand: stays too');
  assert.deepEqual(await run(scr, { docked: ['SYD'], auto: [] }), ['/gids.html?ap=YYZ&screen=ABC234&gate=E53'], 'undocked: home');
  assert.deepEqual(await run({ claimed: true, airport: 'YUL', board: 'fids' }, { docked: [], auto: ['YYZ'] }), ['/fids.html?ap=YUL&screen=ABC234'], 'reassigned meanwhile');
  assert.deepEqual(await run({ claimed: true, airport: 'YQM', board: 'checkin' }, { docked: [], auto: [] }), ['/fids.html?ap=YQM&screen=ABC234'], 'a check-in TV: the page that goes on to its design, never a gate board');
  const open = { docked: [], auto: [] };
  assert.deepEqual(await run({ ...scr, boardDesign: 'winter-look' }, open), ['/gids.html?ap=YYZ&screen=ABC234&gate=E53&design=winter-look'], 'a design made on the real board: straight to the board, never by way of the player');
  assert.match((await run({ ...scr, design: 'winter-look' }, open))[0], /^\/studio\/player\.html\?/, 'a design of the older Studio: the player');
  assert.deepEqual(await run({ ...scr, boardDesign: '../x' }, open), ['/gids.html?ap=YYZ&screen=ABC234&gate=E53'], 'a design with no real name: the usual board');
  assert.deepEqual(await run({ claimed: false, id: 'ABC234' }, { docked: [] }), ['/screen.html'], 'forgotten: the pairing page');
  assert.deepEqual(await run(scr, null), [], 'the dock unreadable: stay');
  assert.deepEqual(await run(scr, { error: 'x' }), [], 'a dock without a list: stay');
});

test('the rotator stores the dock even when storage is full, making room from the last-good copies, and never reloads onto an old list', () => {
  const at = ROTATE.indexOf('function checkDock');
  const body = ROTATE.slice(at, ROTATE.indexOf('\n      }', at));
  assert.match(body, /try \{ prev = localStorage\.getItem\('oc_dry_dock'\); \} catch \(e\) \{\}/);
  assert.match(body, /try \{ localStorage\.setItem\('oc_dry_dock', next\); _stored = true; \} catch \(eQ\) \{/);
  assert.match(body, /_k\.indexOf\('fids_feed_lastgood_'\) === 0\) localStorage\.removeItem\(_k\);/);
  assert.match(body, /if \(!_stored\) \{[^\n]*return; \}/);
});

// Orlando's list and its ADB enrichment both reach GOAA (api.goaa.aero), so a
// block there fails both. The enrichment's window answer must not decide what
// the board says about the list, and a copy the worker kept is dated from
// when the worker had it, not from when this screen received it.
function mcoRow(now) {
  return { number: 'B6 1', airline: { name: 'JetBlue', iata: 'B6' },
    departure: { scheduledTime: { utc: new Date(now + 3600e3).toISOString().replace('T', ' ').slice(0, 16) + 'Z', local: '' }, gate: 'A1' },
    arrival: { airport: { iata: 'JFK', name: 'New York' } }, status: 'Expected' };
}
test("Orlando: the worker's stale list stays stale when the enrichment's window answers 503", async () => {
  const asOf = Date.parse('2026-10-04T16:21:00Z') - 30 * MIN;
  const B = board((u, i, now) => /\/flights\/mco/.test(u)
    ? json({ departures: [mcoRow(now)], _feed: { state: 'stale', failure: 'blocked', asOf: new Date(asOf).toISOString() } }, 200, { 'X-Feed-State': 'stale' })
    : json({ error: 'blocked', state: 'blocked', airport: 'MCO' }, 503, { 'X-Feed-State': 'blocked' }));
  const out = await B.win.adbFetch('MCO', 'Departure');
  assert.equal(out.departures.length, 1);
  assert.deepEqual(plain(B.win.fidsFeedStatus('MCO', 'dep')), { state: 'stale', asOf, why: null, at: B.now }, 'not "live"');
});
test("Orlando: a copy the worker kept is dated from the worker's time, and is not shown past 3 hours", async () => {
  let mood = 'stale';
  const asOf = Date.parse('2026-10-04T16:21:00Z') - 150 * MIN;
  const B = board((u, i, now) => {
    if (/\/flights\/mco/.test(u)) {
      if (mood === 'stale') return json({ departures: [mcoRow(now)], _feed: { state: 'stale', failure: 'blocked', asOf: new Date(asOf).toISOString() } }, 200, { 'X-Feed-State': 'stale' });
      throw new TypeError('Failed to fetch');
    }
    return json({ departures: [] });
  });
  await B.win.adbFetch('MCO', 'Departure');
  assert.equal(JSON.parse(B.ls.getItem('fids_mco_lastgood_dep')).ts, asOf, 'stored with the time the list is from');
  mood = 'down';
  B.tick(20 * MIN);
  const kept = await B.win.adbFetch('MCO', 'Departure');
  assert.equal(kept.departures.length, 1);
  assert.equal(B.win.fidsFeedStatus('MCO', 'dep').asOf, asOf, 'still dated from the worker\'s time');
  B.tick(20 * MIN);   // 190 minutes after the list was good
  const gone = await B.win.adbFetch('MCO', 'Departure');
  assert.deepEqual(plain(gone), { departures: [] });
  assert.equal(B.win.fidsFeedStatus('MCO', 'dep').state, 'unavailable');
});

// The phone layout's empty line carries the same pair (_fidsFeedDownLine). Its
// halves were plain inline text under the old 2px tracking, so the browser
// broke them mid-phrase ("Live-Daten nicht / verfügbar|Dados…"), with no room
// around the separator.
test('on a phone, the empty line keeps each language whole and spaces the separator like the strip', () => {
  const half = CSS.match(/html body \.mobile-empty \.ffn-half \{([^}]*)\}/);
  assert.ok(half, 'a rule for the phone line\'s halves');
  assert.match(half[1], /display:\s*inline-block/);
  assert.match(half[1], /max-width:\s*100%/, 'one language wider than the phone still wraps inside itself');
  assert.match(half[1], /letter-spacing:\s*0\.3px/, 'not the 2px tracking of the upper-case message');
  const sep = CSS.match(/html body \.mobile-empty \.bs-sep \{([^}]*)\}/);
  assert.ok(sep && /margin:\s*0 0\.6em/.test(sep[1]));
});

// ── v23998 — the third review: the gate and the belt said two things ────────
// With nothing at all, the strip along the bottom said "Live data unavailable"
// while the belt still read "No Assigned Arrivals" and the empty gate
// "Awaiting Next Flight" — the same claim as "NO FLIGHTS IN WINDOW", which the
// board had already stopped making. Now those lines give way to "Live data
// unavailable" (with the last list's time when there was one), and the strip
// stands aside while they speak, as it does for the board's empty panel.
function downDom(state, hasFeed) {
  const names = ['_fidsFeedDownFor', '_fidsFeedDownInView', '_fidsFeedDownKey'];
  const src = names.map((n) => { const at = CORE.indexOf('function ' + n + '('); return CORE.slice(at, CORE.indexOf('\n}\n', at) + 2); }).join('\n');
  const ctx = {
    LIVE_MODE: true,
    _fidsAirportHasFeed: () => hasFeed !== false,
    _fidsFeedStatusFor: (ap, dir) => (state[dir] || { state: 'live' }),
    _fidsFeedPairHtml: (key, asOf) => '[' + key + (asOf ? '@' + asOf : '') + ']'
  };
  vm.runInNewContext(src, ctx);
  return ctx;
}
test('the empty gate and the empty belt say the live data is unavailable instead of "no flights", and the strip says it once', () => {
  const stale = { state: 'stale', asOf: 1000 }, none = { state: 'unavailable', asOf: null }, live = { state: 'live' };
  const D = downDom({ dep: none, arr: stale });
  assert.equal(D._fidsFeedDownInView('YYZ', 'dep'), '<span class="ffn-inview-line">[feedUnavailable]</span>', 'the gate reads departures: nothing at all');
  assert.equal(D._fidsFeedDownInView('YYZ', 'arr'),
    '<span class="ffn-inview-line">[feedUnavailable]</span><span class="ffn-inview-line ffn-inview-sub">[feedLastUpdate@1000]</span>',
    'the belt reads arrivals: the last list, and when it is from');
  assert.equal(D._fidsFeedDownKey('YYZ', 'dep'), 'unavailable:');
  assert.equal(D._fidsFeedDownKey('YYZ', 'arr'), 'stale:1000');
  const L = downDom({ dep: live, arr: live });
  assert.equal(L._fidsFeedDownInView('YYZ', 'dep'), '', 'a quiet gate with a live feed still awaits its next flight');
  assert.equal(L._fidsFeedDownKey('YYZ', 'arr'), 'live');
  assert.equal(downDom({ dep: none }, false)._fidsFeedDownInView('CUN', 'dep'), '', 'an airport with no feed of its own is not "down"');
  // Where they are used: in place of the two lines, ahead of them.
  const gate = CORE.slice(CORE.indexOf('const _gateFeedDown = _fidsFeedDownInView(iata, \'dep\');'), CORE.indexOf("<div class=\"gate-footer\">", CORE.indexOf('const _gateFeedDown')));
  assert.ok(gate.length > 100, 'the empty gate asks first');
  assert.match(gate, /\$\{_gateFeedDown \? `<div class="ffn-inview ffn-inview--gate" role="status">\$\{_gateFeedDown\}<\/div>` : `<div[^`]*>\$\{TL\('awaitingNextFlight'\)\}<\/div>`\}/);
  assert.match(CORE, /: \(_fidsFeedDownInView\(iata, 'arr'\)\n\s*\/\/ v23998 — the arrivals feed down: not "No Assigned Arrivals"\.\n\s*\? `<div class="bidsv2-empty ffn-inview ffn-inview--belt" role="status">\$\{_fidsFeedDownInView\(iata, 'arr'\)\}<\/div>`\n\s*: `<div class="bidsv2-empty">\$\{TL\('noAssigned'\)\}<\/div>`\)\}/, 'the TV belt');
  const phone = CORE.slice(CORE.indexOf('function renderMobileBaggageHtml('), CORE.indexOf('function renderMobileGateHtml('));
  assert.ok(phone.indexOf("_fidsFeedDownInView(iata, 'arr')") > 0 && phone.indexOf("_fidsFeedDownInView(iata, 'arr')") < phone.indexOf("TL('noAssigned')"), 'the phone belt');
  // Every "No Assigned Arrivals" and "Awaiting Next Flight" on a screen is behind the check.
  for (const k of ["TL('noAssigned')", "TL('awaitingNextFlight')"]) {
    for (let i = CORE.indexOf(k); i >= 0; i = CORE.indexOf(k, i + 1)) {
      assert.match(CORE.slice(i - 700, i), /_fidsFeedDownInView\(iata, '(arr|dep)'\)|_gateFeedDown/, k + ' at ' + i + ' is asked about the feed first');
    }
  }
  // The screens repaint when their feed goes down or comes back.
  const key = CORE.slice(CORE.indexOf('function getDedicatedRenderKey('), CORE.indexOf('\n}\n', CORE.indexOf('function getDedicatedRenderKey(')));
  assert.match(key, /feed: _fidsFeedDownKey\(iata, 'dep'\)/);
  assert.match(key, /feed: _fidsFeedDownKey\(iata, 'arr'\)/);
  assert.match(CORE, /renderDedicatedScreen\(\);\n\s*_fidsFeedNoticeUpdate\(\);   \/\/ v23998 — after the paint/);
  // The strip stands aside while the line speaks — and only when it can be
  // seen: the empty gate at phone width clips it, and the strip says it there.
  const seen = { left: 977, right: 1640, top: 911, bottom: 942, width: 663, height: 31 };
  assert.equal(noticeDom('gate', none, live, { inView: seen }).bar, null, 'the gate line speaks; no strip');
  assert.equal(noticeDom('baggage', live, stale, { inView: { left: 40, right: 1032, top: 154, bottom: 387, width: 992, height: 233 } }).bar, null, 'the belt line speaks');
  const clipped = noticeDom('gate', none, live, { inView: { left: 345, right: 696, top: 83, bottom: 119, width: 351, height: 36 }, vw: 375, vh: 812 });
  assert.equal(clipped.bar.innerHTML, 'feedUnavailable', 'a line the layout clips does not count');
  assert.equal(noticeDom('baggage', live, stale).bar.innerHTML, 'feedStale@1000', 'a belt with flights on it: the strip, as before');
  // The words are the store's own, in the calm block.
  const at = CSS.indexOf("v23996 — WHEN THE AIRPORT'S FEED IS DOWN");
  const block = CSS.slice(at, CSS.indexOf('v23773 — THE SIGN, TO THE PICTURE.'));
  assert.match(block, /html body \.ffn-inview \{\n  animation: none !important;/);
  assert.match(block, /html body \.ffn-inview \.ffn-half \{\n  display: inline-block;\n  max-width: 100%;\n  white-space: nowrap;/, 'each language whole');
});

test('only an airport code becomes a key of the feed-status record (CodeQL js/prototype-polluting-assignment)', () => {
  const B = board(() => json({}, 200));
  const W = B.win;
  assert.equal(typeof W._feedSetStatus, 'function');
  W.__fidsFeedStatus = W.__fidsFeedStatus || {};
  for (const bad of ['__proto__', 'constructor', 'prototype', 'yyz<x', '', 'TOOLONG']) {
    W._feedSetStatus(bad, 'dep', 'unavailable', null, 'error');
  }
  W._feedSetStatus('YYZ', '__proto__', 'unavailable', null, 'error');
  assert.equal(({}).state, undefined, 'Object.prototype untouched');
  assert.equal(({}).dep, undefined, 'Object.prototype untouched');
  assert.deepEqual(Object.keys(W.__fidsFeedStatus), [], 'nothing written for a key that is not an airport code');
  W._feedSetStatus('yyz', 'dep', 'unavailable', null, 'error');
  assert.equal(W.fidsFeedStatus('YYZ', 'dep').state, 'unavailable', 'a real code still records, under its capitals');
});

// ── 2026-11-18 — A LIST THE AIRPORT STOPPED WRITING ─────────────────────────
// New Orleans' feed answered all morning with a table last written at 00:15.
// The worker reads the feed's own stamp now and says how old the data is: on
// its stale answer, and on its 503 once the data is past three hours. This
// screen had taken every fetch of that table for a live list and dated its
// own copy by its own clock. The worker sends the airport's stamp under its
// own name (_feed.dataAt), beside the time the answer is as of: only the
// stamp re-dates a screen's copy.
const MSY_STAMP = Date.parse('2026-11-18T06:15:00Z');
const msyRows = [{ number: 'SY3041', arrival: { scheduledTime: { utc: '2026-11-18 07:48Z' } } }, { number: 'MX353', arrival: { scheduledTime: { utc: '2026-11-18 11:30Z' } } }];
const msyStale = () => json({ arrivals: msyRows, _feed: { state: 'stale', failure: 'error', asOf: new Date(MSY_STAMP).toISOString(), dataAt: new Date(MSY_STAMP).toISOString() } }, 200, { 'X-Feed-State': 'stale' });
const msyDown = (asOf) => json({ error: 'error', state: 'error', airport: 'MSY', _feed: { state: 'error', failure: 'error', asOf: asOf ? new Date(asOf).toISOString() : null, ageS: null,
  ...(asOf ? { dataAt: new Date(asOf).toISOString() } : {}) } },
  503, { 'X-Feed-State': 'error' });

test("New Orleans: the screen's own copy is never dated later than the worker says the list is from, and is gone 180 minutes after that", async () => {
  let mood = 'live';
  const B = board((u, i, now) => {
    if (!u.startsWith(PROXY + '/flights/airports/iata/MSY/')) throw new Error('unexpected ' + u);
    if (mood === 'live') return json({ arrivals: msyRows, _feed: { state: 'live', asOf: new Date(now).toISOString() } });
    return mood === 'stale' ? msyStale() : msyDown(MSY_STAMP);
  }, { now: Date.parse('2026-11-18T08:19:00Z') });
  // 02:19: the worker still calls the list live, and the screen dates its copy by its own clock.
  await B.win.adbFetch('MSY', 'Arrival');
  assert.equal(B.win.fidsFeedStatus('MSY', 'arr').state, 'live');
  assert.equal(JSON.parse(B.ls.getItem('fids_feed_lastgood_MSY_arr')).asOf, B.now);
  // 02:20: the worker says stale, as of 00:15.
  mood = 'stale';
  B.tick(MIN);
  const shown = await B.win.adbFetch('MSY', 'Arrival');
  assert.equal(shown.arrivals.length, 2, 'the last list is still shown');
  assert.deepEqual(plain(B.win.fidsFeedStatus('MSY', 'arr')), { state: 'stale', asOf: MSY_STAMP, why: null, at: B.now });
  // The copy is re-dated at once, in memory and in storage, although it was stored a minute ago:
  // left as it was, the stored one would claim 02:19 and win on the next load.
  assert.equal(B.win._feedLgMem['fids_feed_lastgood_MSY_arr'].asOf, MSY_STAMP);
  assert.equal(JSON.parse(B.ls.getItem('fids_feed_lastgood_MSY_arr')).asOf, MSY_STAMP);
  // Once re-dated it is not rewritten on every poll.
  const stored = B.ls.getItem('fids_feed_lastgood_MSY_arr');
  B.tick(MIN);
  await B.win.adbFetch('MSY', 'Arrival');
  assert.equal(B.ls.getItem('fids_feed_lastgood_MSY_arr'), stored);
  // 03:16: the worker has nothing left (three hours after the stamp) and says since when.
  mood = 'down';
  B.tick(Date.parse('2026-11-18T09:16:00Z') - B.now);
  const gone = await B.win.adbFetch('MSY', 'Arrival');
  assert.deepEqual(plain(gone), { arrivals: [] }, '181 minutes after 00:15 the screen does not show its copy either');
  const st = B.win.fidsFeedStatus('MSY', 'arr');
  assert.equal(st.state, 'unavailable');
  assert.equal(st.asOf, MSY_STAMP, 'and the panel can say "Last update 00:15" under "Live data unavailable"');
});

test('New Orleans: a screen that only ever saw the frozen list called live does not keep showing it as minutes old', async () => {
  // The morning of the capture: the list on this screen was fetched two minutes ago and is nine hours old.
  let mood = 'live';
  const B = board((u, i, now) => mood === 'live'
    ? json({ arrivals: msyRows, _feed: { state: 'live', asOf: new Date(now).toISOString() } })
    : msyDown(mood === 'down-old' ? MSY_STAMP - 6 * 3600000 : (mood === 'down-recent' ? B.now - 100 * MIN : (mood === 'down' ? MSY_STAMP : null))),
  { now: Date.parse('2026-11-18T15:39:00Z') });
  await B.win.adbFetch('MSY', 'Arrival');
  assert.equal(B.win.fidsFeedStatus('MSY', 'arr').state, 'live');
  // The worker now knows better: 503, the list is from 00:15.
  mood = 'down';
  B.tick(2 * MIN);
  const out = await B.win.adbFetch('MSY', 'Arrival');
  assert.deepEqual(plain(out), { arrivals: [] }, 'not the frozen rows under "last update two minutes ago"');
  let st = B.win.fidsFeedStatus('MSY', 'arr');
  assert.equal(st.state, 'unavailable');
  assert.equal(st.asOf, MSY_STAMP, 'nine and a half hours old: the time is still said');
  // A stamp from more than twelve hours ago is not printed as a bare clock time.
  mood = 'down-old';
  await B.win.adbFetch('MSY', 'Arrival');
  st = B.win.fidsFeedStatus('MSY', 'arr');
  assert.equal(st.state, 'unavailable');
  assert.equal(st.asOf, null);
  // A stamp 100 minutes old: the screen's copy is shown, dated by the stamp, not by the fetch.
  mood = 'down-recent';
  const kept = await B.win.adbFetch('MSY', 'Arrival');
  assert.equal(kept.arrivals.length, 2);
  st = B.win.fidsFeedStatus('MSY', 'arr');
  assert.equal(st.state, 'stale');
  assert.equal(st.asOf, B.now - 100 * MIN);
});

test('a stale answer with no stamp of the airport never replaces a newer list on the screen, and is not written to storage poll after poll (two isolates, Toronto)', async () => {
  // Pearson refuses the worker. For a few minutes two isolates hold last good
  // copies of different ages and answer in turn. The time on such an answer is
  // the age of that isolate's copy, not of the airport's data.
  const rowsOf = (tag, n) => Array.from({ length: n }, (_, i) => ({ number: tag + (100 + i), departure: { scheduledTime: { utc: '2026-11-18 17:00Z' } } }));
  const A = rowsOf('A', 40), Bn = rowsOf('B', 40);
  const T0 = Date.parse('2026-11-18T14:00:00Z');
  let answer = null;
  const B = board(() => answer(), { now: T0 });
  let writes = 0;
  const set = B.ls.setItem.bind(B.ls);
  B.ls.setItem = (k, v) => { if (k === 'fids_feed_lastgood_ORD_dep') writes++; return set(k, v); };
  const live = (rows) => () => json({ departures: rows, _feed: { state: 'live', asOf: new Date(B.now).toISOString() } });
  const stale = (rows, at) => () => json({ departures: rows, _feed: { state: 'stale', failure: 'blocked', asOf: new Date(at).toISOString(), why: 'HTTP 403' } }, 200, { 'X-Feed-State': 'stale' });
  answer = live(A);
  await B.win.adbFetch('ORD', 'Departure');                     // 14:00, list A
  B.tick(4 * MIN);
  answer = live(Bn);
  await B.win.adbFetch('ORD', 'Departure');                     // 14:04, list B: the newer one
  const before = writes;
  const X = stale(A, T0), Y = stale(Bn, T0 + 4 * MIN);
  for (let i = 0; i < 10; i++) { B.tick(30000); answer = i % 2 ? Y : X; await B.win.adbFetch('ORD', 'Departure'); }
  assert.equal(writes - before, 0, 'ten polls, two isolates in turn: the stored copy is not rewritten once');
  assert.equal(B.win._feedLgMem['fids_feed_lastgood_ORD_dep'].asOf, T0 + 4 * MIN, 'and the copy in memory is still the newer list');
  // The last word was the lagging isolate's (list A, 14:00). Then the worker cannot be reached at all.
  B.tick(30000); answer = X;
  const shown = await B.win.adbFetch('ORD', 'Departure');
  assert.equal(shown.departures[0].number, 'A100', 'what the worker answered is what is shown, with its own time');
  assert.equal(B.win.fidsFeedStatus('ORD', 'dep').asOf, T0);
  B.tick(30000); answer = () => { throw new TypeError('Failed to fetch'); };
  const kept = await B.win.adbFetch('ORD', 'Departure');
  assert.equal(kept.departures[0].number, 'B100', 'on its own, the screen shows the newest list it ever had');
  assert.equal(B.win.fidsFeedStatus('ORD', 'dep').asOf, T0 + 4 * MIN);
  assert.equal(JSON.parse(B.ls.getItem('fids_feed_lastgood_ORD_dep')).out.departures[0].number, 'B100');
  // One refused answer between good ones: the same.
  const C = board(() => answer(), { now: T0 });
  answer = () => json({ departures: Bn, _feed: { state: 'live', asOf: new Date(C.now).toISOString() } });
  await C.win.adbFetch('ORD', 'Departure');
  C.tick(MIN); answer = stale(A, T0 - 4 * MIN);
  await C.win.adbFetch('ORD', 'Departure');
  C.tick(MIN); answer = () => { throw new TypeError('Failed to fetch'); };
  assert.equal((await C.win.adbFetch('ORD', 'Departure')).departures[0].number, 'B100');
  assert.equal(C.win.fidsFeedStatus('ORD', 'dep').asOf, T0);
  assert.equal(JSON.parse(C.ls.getItem('fids_feed_lastgood_ORD_dep')).asOf, T0);
});

test("the airport's stamp re-dates the screen's own list when the worker's copy is older than the stamp, and a time ahead of the screen's clock is not believed", async () => {
  // The worker's last good copy is from 00:10, before the airport's last write
  // at 00:15. This screen fetched the list at 02:19: after the stamp, so it is
  // the list as the airport left it, and the newer of the two.
  const older = [{ number: 'DL2224', arrival: { scheduledTime: { utc: '2026-11-18 05:59Z' } } }];
  let answer = null;
  const B = board(() => answer(), { now: Date.parse('2026-11-18T08:19:00Z') });
  answer = () => json({ arrivals: msyRows, _feed: { state: 'live', asOf: new Date(B.now).toISOString() } });
  await B.win.adbFetch('MSY', 'Arrival');
  B.tick(MIN);
  answer = () => json({ arrivals: older, _feed: { state: 'stale', failure: 'error', asOf: new Date(MSY_STAMP - 5 * MIN).toISOString(), dataAt: new Date(MSY_STAMP).toISOString() } }, 200, { 'X-Feed-State': 'stale' });
  await B.win.adbFetch('MSY', 'Arrival');
  const mem = B.win._feedLgMem['fids_feed_lastgood_MSY_arr'];
  assert.equal(mem.asOf, MSY_STAMP, 'dated by the stamp, not by the fetch at 02:19');
  assert.deepEqual(plain(mem.out.arrivals.map((f) => f.number)), ['SY3041', 'MX353'], 'and still our own list: it was fetched after the stamp');
  assert.equal(JSON.parse(B.ls.getItem('fids_feed_lastgood_MSY_arr')).asOf, MSY_STAMP);
  // A 503 whose time is AHEAD of this screen's clock (the clock is slow): nothing is re-dated by it, and no time is shown.
  const C = board(() => answer(), { now: Date.parse('2026-11-18T08:19:00Z') });
  answer = () => json({ arrivals: msyRows, _feed: { state: 'live', asOf: new Date(C.now).toISOString() } });
  await C.win.adbFetch('MSY', 'Arrival');
  const t0 = C.now;
  C.tick(MIN);
  answer = () => msyDown(C.now + 20 * MIN);
  const kept = await C.win.adbFetch('MSY', 'Arrival');
  assert.equal(kept.arrivals.length, 2);
  assert.deepEqual(plain(C.win.fidsFeedStatus('MSY', 'arr')), { state: 'live', asOf: t0, quiet: true }, 'the copy keeps its own date (a minute old: shown as live)');
  delete C.win._feedLgMem['fids_feed_lastgood_MSY_arr'];
  C.ls.clear();
  assert.deepEqual(plain(await C.win.adbFetch('MSY', 'Arrival')), { arrivals: [] });
  assert.equal(C.win.fidsFeedStatus('MSY', 'arr').state, 'unavailable');
  assert.equal(C.win.fidsFeedStatus('MSY', 'arr').asOf, null, 'never "Last update" at a time that has not come');
});

test('a failure that carries no time changes nothing: the copy keeps its own date (Keflavik, Washington)', async () => {
  let mood = 'live';
  const B = board((u, i, now) => mood === 'live'
    ? json({ departures: [{ number: 'FI543', departure: { scheduledTime: { utc: '2026-11-18 16:00Z' } } }], _feed: { state: 'live', asOf: new Date(now).toISOString() } })
    : msyDown(null), { now: Date.parse('2026-11-18T14:00:00Z') });
  await B.win.adbFetch('KEF', 'Departure');
  const t0 = B.now;
  mood = 'down';
  B.tick(40 * MIN);
  const kept = await B.win.adbFetch('KEF', 'Departure');
  assert.equal(kept.departures.length, 1);
  assert.deepEqual(plain(B.win.fidsFeedStatus('KEF', 'dep')), { state: 'stale', asOf: t0, why: null, at: B.now });
  B.tick(141 * MIN);
  delete B.win._feedLgMem['fids_feed_lastgood_KEF_dep'];
  B.ls.clear();
  assert.deepEqual(plain(await B.win.adbFetch('KEF', 'Departure')), { departures: [] });
  const st = B.win.fidsFeedStatus('KEF', 'dep');
  assert.equal(st.state, 'unavailable');
  assert.equal(st.asOf, null, 'no time is invented: the plain notice');
});

test('the notice for a feed that is down is the store\'s own words, in all nine languages: no word was added for it, and the panel adds the time only when there is one', () => {
  // The three keys that existed before this change are the only ones used.
  for (const key of ['feedUnavailable', 'feedStale', 'feedLastUpdate']) {
    for (const l of LANGS) assert.ok(typeof STORE.STR[key][l] === 'string' && STORE.STR[key][l].trim(), `${key}.${l}`);
  }
  // 2026-11-18: two more, for an airport that will not share its list
  // (feedRefused, feedBlocked; tests/airport-feed-notice.test.js). They are
  // drawn only for an airport in AIRPORT_FEED_NOTICE, which is empty.
  assert.deepEqual(Object.keys(STORE.STR).filter((k) => /^feed/.test(k)).sort(), ['feedBlocked', 'feedLastUpdate', 'feedRefused', 'feedStale', 'feedUnavailable']);
  const panel = CORE.slice(CORE.indexOf('function _fidsFeedDownPanel('), CORE.indexOf('function _fidsFeedDownLine('));
  assert.match(panel, /_fidsFeedPairHtml\('feedUnavailable'\)\n\s*\+ \(fd\.asOf \? '<div class="sub">' \+ _fidsFeedPairHtml\('feedLastUpdate', fd\.asOf\)/);
  assert.match(ROUTER, /var FEED_DOWN_TIME_MAX_MS = 12 \* 3600000;/);
});
