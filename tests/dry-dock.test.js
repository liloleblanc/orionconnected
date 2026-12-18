'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// v23796 — THE DRY DOCK.
//
// A staging area for airports being integrated or repaired. A docked airport
// is absent from every picker and from the stream tours, and STILL REACHABLE
// BY DIRECT LINK, because that is how it gets built and tested.
//
// The distinction that matters, and the one this file mostly guards: docked is
// NOT "has no feed". _fidsAirportHasFeed drives the dead-board rescue that
// navigates a board to /rotate?tour=1 after 45 seconds, so an airport dropped
// from FIDS_LIVE_AIRPORTS would bounce off its own direct link the first quiet
// minute. Docking is a narrower fact, kept in its own list.
//
// Sydney is the first inhabitant: merged, but unannounced while the airport
// has not answered the permission request.
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const WORKER = fs.readFileSync(path.join(ROOT, 'workers', 'fids-proxy.js'), 'utf8');
const CORE = fs.readFileSync(path.join(ROOT, 'fids-current', 'js', 'fids-core.js'), 'utf8');
const ROTATE = fs.readFileSync(path.join(ROOT, 'fids-current', 'rotate.html'), 'utf8');

test('the read is public and the write is not', () => {
  // The gate in this worker is opt-in, not default-deny: it protects only
  // /auth/users and /api/. A read registered below it would 401 the stream box,
  // which has never had a token — and the box failing to read the dock is the
  // case where a docked airport goes back on air.
  const gate = WORKER.indexOf('if (path.startsWith("/auth/users") || path.startsWith("/api/"))');
  assert.ok(gate > 0, 'the auth gate must still exist');
  const get = WORKER.indexOf('path === "/api/dry-dock" && request.method === "GET"');
  const put = WORKER.indexOf('path === "/api/dry-dock" && request.method === "PUT"');
  assert.ok(get > 0 && put > 0, 'both routes must be registered');
  assert.ok(get < gate,
    'the READ must be registered above the auth gate — below it, the stream box ' +
    'gets a 401 and silently tours a docked airport');
  assert.ok(put > gate,
    'the WRITE must be registered below the auth gate, or it is an ' +
    'unauthenticated write to what every board reads');
});

test('the write checks the role itself, not just the token', () => {
  // The gate only proves the token is valid — any signed-in viewer clears it.
  // And every "is this an admin" check in the browser is forgeable: one of them
  // reports admin when nobody is signed in at all. The 403 in this handler is
  // the only thing that actually stops a write.
  const at = WORKER.indexOf('async function handlePutDryDock');
  assert.ok(at > 0, 'the write handler must exist');
  const body = WORKER.slice(at, WORKER.indexOf('\n}', at));
  assert.match(body, /if \(!isAdmin\(payload\)\) return jsonResponse\(\{ error: "Admin access required" \}, 403/,
    'the handler must refuse a non-admin itself');
  assert.match(body, /if \(!Array\.isArray\(body\.docked\)\)/,
    'and must refuse a body that is not the shape the readers expect');
  assert.match(body, /toUpperCase\(\)/,
    'codes are normalised on the way in — the readers compare upper-case, and ' +
    'one lower-case entry would silently dock nothing');
});

test('a docked airport keeps its feed, so its direct link does not bounce', () => {
  // The trap this whole design is shaped around.
  const live = CORE.slice(CORE.indexOf('const FIDS_LIVE_AIRPORTS = new Set(['));
  const set = live.slice(0, live.indexOf(']);'));
  assert.ok(set.includes("'SYD'"),
    'SYD is docked and must STILL be in FIDS_LIVE_AIRPORTS — dropping it there ' +
    'makes _fidsAirportHasFeed false, and the dead-board rescue then navigates ' +
    'the whole page to /rotate?tour=1 forty-five seconds after it is opened');
  // …and the dock must not be wired into that function
  const feed = CORE.slice(CORE.indexOf('function _fidsAirportHasFeed'));
  assert.doesNotMatch(feed.slice(0, feed.indexOf('\n}')), /[Dd]ock/,
    'the dock must not reach _fidsAirportHasFeed; they are different facts');
});

test('the pickers stop offering a docked airport', () => {
  assert.match(CORE, /FIDS_LIVE_AIRPORTS\.has\(a\.c\) && !fidsIsDocked\(a\.c\)/,
    'the instant results must exclude docked airports');
  assert.match(CORE, /\.filter\(function\(a\) \{ return !fidsIsDocked\(a\.iata\); \}\)/,
    'and so must the live API results — offering it there and not here is worse ' +
    'than not filtering at all');
});

test('a bad response never empties the dock', () => {
  // A 502 or a truncated body parses to something that looks like an empty
  // dock, which is indistinguishable from "nothing is docked" — and would put
  // a docked airport back into every picker and onto the streams.
  const at = CORE.indexOf('async function loadDryDock');
  const body = CORE.slice(at, CORE.indexOf('\n}', CORE.indexOf('return _dryDockInflight;', at)));
  assert.match(body, /if \(!res\.ok\) return _dryDockCache;/, 'a failed request keeps the last good list');
  assert.match(body, /!Array\.isArray\(doc\.docked\)\) return _dryDockCache;/,
    'and so does a body that is not shaped like a dock');
  assert.match(body, /catch \(e\) \{[\s\S]*?return _dryDockCache;/,
    'and so does a thrown one — never a blank list');
  assert.match(body, /cache: 'no-store'/, 'the read is not served from cache');
  assert.match(body, /_oc=' \+ Date\.now\(\)/, 'and is cache-busted');
});

test('the rotator applies the dock without touching a running rotation', () => {
  // advance() dereferences frames[aps[apIdx]] unguarded. Splicing `aps` while
  // it holds an index can strand that index past the end, which throws inside
  // the 1Hz heartbeat and freezes the stream on one board — no black screen, no
  // error, nothing that looks like a fault from outside.
  assert.doesNotMatch(ROTATE, /checkDock[\s\S]{0,1200}aps\.splice/,
    'the poll must never splice the live airport list');
  const poll = ROTATE.slice(ROTATE.indexOf('function checkDock'));
  const body = poll.slice(0, poll.indexOf('\n      }'));
  assert.match(body, /reloadPending = true/,
    'it raises the existing reload flag instead, so the change lands at the ' +
    'next board switch through the path a deploy already uses');
  assert.doesNotMatch(body, /\baps\b/, 'and does not reference the running list at all');
  assert.match(body, /cache: 'no-store'/);
  assert.match(body, /_oc=' \+ Date\.now\(\)/,
    "this origin's GETs are served from the edge with no validators — without " +
    'both of these the box polls a frozen list');
  assert.match(body, /!Array\.isArray\(doc\.docked\)\) return;/,
    'a malformed body must not be cached as an empty dock');
});

test('the dock is applied where the no-feed filter already is, and synchronously', () => {
  // tests/stream-tour-selection.test.js executes the selection block as a pure
  // function. An await or a fetch in there turns CI red, and a list that
  // arrived later would have to mutate `aps` after advance() is live.
  const at = ROTATE.indexOf("var dropped = aps.filter");
  const end = ROTATE.indexOf('var isTour = aps.length > 1;', at);
  assert.ok(at > 0 && end > at, 'the selection block must still be readable');
  const block = ROTATE.slice(at, end);
  assert.match(block, /oc_dry_dock/, 'the dock is applied in the selection block');
  assert.doesNotMatch(block, /await |fetch\(/,
    'and reads a cached copy rather than fetching — this block is executed ' +
    'synchronously by a test and by advance() alike');
  assert.match(block, /if \(_keep\.length\)/,
    'docking every airport in a run must not empty it — a frozen or black ' +
    'stream is worse than one docked board');
});

test('Sydney is the first inhabitant, and an admin can evict it', () => {
  assert.match(WORKER, /const DRY_DOCK_DEFAULT = \["SYD"\];/,
    'SYD is docked out of the box: merged, but unannounced while the airport ' +
    'has not answered the permission request');
  const at = WORKER.indexOf('async function handleGetDryDock');
  const body = WORKER.slice(at, WORKER.indexOf('\n}', at));
  assert.match(body, /if \(!data\) return jsonResponse\(\{ v: 1, docked: DRY_DOCK_DEFAULT\.slice\(\)/,
    'the default applies only when no document has ever been written');
  assert.match(body, /JSON\.parse\(data\)/,
    'and once one has, it is returned verbatim — the default is a starting ' +
    'position, not a floor, and must never re-add a code an admin removed');
});

// ═══════════════════════════════════════════════════════════════════════════
// v23797 — THE ADMIN PANEL.
//
// Written on the understanding that it is NOT a security boundary. All three
// "is this an admin" checks available to the browser read unsigned local
// state, and one of them reports admin when nobody is signed in at all — so
// the panel can be made to appear by anyone who wants it. The worker's 403 is
// the only thing that stops a write, and the panel's job is to report that
// refusal rather than leave a change on screen that never happened.
//
// Verified live before shipping: reading returned the seeded {docked:["SYD"]},
// and a write with the token removed left the list unchanged and said
// "Refused: sign in again." rather than showing the code as docked.
// ═══════════════════════════════════════════════════════════════════════════

const MENU_JS = fs.readFileSync(path.join(ROOT, 'fids-current', 'js', 'menu.js'), 'utf8');
const MENU_HTML = fs.readFileSync(path.join(ROOT, 'fids-current', 'menu.html'), 'utf8');
// v24250 — the panel left the old menu: it was an Admin copy of the Dry dock
// card on the settings page (Airport), for the same people. The checks that
// pinned the panel now pin its removal, the line that says where it went,
// and the same guarantees on the settings page.
const SETTINGS = fs.readFileSync(path.join(ROOT, 'settings-site', 'public', 'settings.js'), 'utf8');
function settingsFn(sig) {
  const at = SETTINGS.indexOf(sig);
  assert.ok(at >= 0, 'settings.js must contain ' + sig);
  return SETTINGS.slice(at, SETTINGS.indexOf('\n  }\n', at) + 4);
}

test('the old menu holds no dry dock panel, and the Airport tab says where it went', () => {
  const at = MENU_HTML.indexOf('<div id="smTab_airport"');
  const end = MENU_HTML.indexOf('<div id="smTab_media"', at);
  assert.ok(at > 0 && end > at, 'the airport pane must be readable');
  const pane = MENU_HTML.slice(at, end);
  assert.doesNotMatch(pane, /id="ddList"|id="ddCode"|ddDock\(\)|ddUndock\(/, 'no dock list or buttons');
  assert.match(pane, /href="https:\/\/settings\.orionconnected\.com\/#airport"[^>]*>Airport<\/a>: the airport name, the airport logo and dry dock\./);
  for (const gone of ['async function _ddSave', 'async function ddLoad', 'function ddDock(', 'function ddUndock(', '// DRY DOCK (v23797)', "'/api/dry-dock'"]) {
    assert.equal(MENU_JS.indexOf(gone), -1, gone + ' is gone from menu.js');
  }
});

test('the settings page dock: Admins only write, and a refused write is reported, not faked', () => {
  const card = settingsFn('function dockCard() {');
  assert.match(card, /isAdmin\(\) \? el\('div', \{ class: 'actions left' \}, mine/, 'Put in / Take out for Admins only');
  assert.match(card, /Only an Admin can put an airport in dry dock or take it out\./, 'a Manager is told, not shown a button');
  const dock = settingsFn('function dock(code, into) {');
  // the list is read fresh, changed by one airport, and only then sent
  assert.match(dock, /return read\('\/api\/dry-dock'\)\.then\(function \(d\) \{\s*if \(!Array\.isArray\(d\.docked\)\) throw new Trouble\(500\);/);
  assert.match(dock, /method: 'PUT', path: '\/api\/dry-dock'/);
  // what the server kept is what is shown: a refusal never shows a change
  assert.match(dock, /kept: function \(a\) \{ var l = plainObject\(a\.config\)\.docked; return Array\.isArray\(l\) && \(l\.indexOf\(code\) !== -1\) === into; \}/);
  assert.match(dock, /d\.docked = a\.config\.docked;/, 'the list on screen is the one the server answered');
});

test('the settings page reads through the same shape guard as every other reader', () => {
  const load = settingsFn('function loadDock(again) {');
  assert.match(load, /if \(!Array\.isArray\(d\.docked\)\) throw new Trouble\(500\)/,
    'a malformed body must not become the list — it would show "nothing docked" ' +
    'over a dock that is not empty, and the next save would write that back');
});

test('the settings page writes with the token, and the worker is what enforces admin', () => {
  assert.match(SETTINGS, /if \(used\) headers\.Authorization = 'Bearer ' \+ used;/, 'every request of the page carries the token');
  // the worker refuses a write from anyone but an Admin, whatever a page shows
  // (pinned above: the write checks the role itself, not just the token)
  const put = WORKER.indexOf('path === "/api/dry-dock" && request.method === "PUT"');
  assert.ok(put > 0, 'the worker route');
  assert.match(WORKER.slice(put, put + 200), /return handlePutDryDock\(request, env, payload, origin\);/);
  const h = WORKER.indexOf('async function handlePutDryDock');
  assert.match(WORKER.slice(h, WORKER.indexOf('\n}', h)), /if \(!isAdmin\(payload\)\) return jsonResponse/, 'the 403 is in the worker');
});

// ── v23828: THE PINNED STREAM, WHICH IS THE CASE THAT MATTERED ────────────
// Docking was reported as having no effect on the stream, and it did not: the
// streams are PINNED to one airport each. Dock that airport and the run is
// emptied — and the old branch kept the run rather than blank the stream, so
// the very board that had been taken out of service carried on broadcasting.
// Docking a pinned stream did not merely fail, it protected the docked board.
//
// The reasoning was a false choice. The alternative to showing a docked airport
// was never a black stream; it is the tour, which the no-feed filter directly
// above already does with an emptied run.

test('a run emptied by the dock falls back to the tour, not to the docked board', () => {
  const at = ROTATE.indexOf("_docked.indexOf(c) === -1");
  assert.ok(at >= 0, 'the dock filter must exist');
  const block = ROTATE.slice(at, at + 2600);
  assert.match(block, /TOUR_DEFAULT\.filter/,
    'an emptied run must fall back to TOUR_DEFAULT, the way the no-feed filter does');
  assert.match(block, /_docked\.indexOf\(c\) === -1 && LIVE\[c\]/,
    'and that fallback must itself exclude docked airports and dead feeds — ' +
    'otherwise it hands the run straight back to what was just removed');
});

test('the last resort is still something on screen', () => {
  // Everything docked AND nothing else with a feed is the one case where the
  // original reasoning holds: a board beats a black rectangle.
  const at = ROTATE.indexOf("_docked.indexOf(c) === -1");
  const block = ROTATE.slice(at, at + 2600);
  assert.match(block, /nothing undocked has a feed — touring anyway/,
    'the give-up path must survive, but only after the tour fallback failed');
  const fallbackAt = block.indexOf('TOUR_DEFAULT.filter');
  const giveUpAt = block.indexOf('nothing undocked has a feed');
  assert.ok(fallbackAt < giveUpAt, 'and it must come after, not instead of');
});

test('a pinned stream reloads instead of waiting for a switch it will never make', () => {
  // reloadPending lands at the next board switch. A stream pinned to one
  // airport never switches, so a dock applied while it was running was never
  // read at all — and the synchronous localStorage read at build time is empty
  // on a freshly booted box, because run.sh wipes the profile.
  const poll = ROTATE.slice(ROTATE.indexOf('function checkDock'));
  const body = poll.slice(0, poll.indexOf('\n      }'));
  assert.match(body, /_runOnAir/,
    'the poll must know what is actually on air to decide whether to wait');
  assert.match(body, /location\.reload\(\)/,
    'and reload when the dock names something showing right now');
  const hitAt = body.indexOf('_runOnAir');
  const pendingAt = body.indexOf('reloadPending = true');
  assert.ok(hitAt < pendingAt,
    'the on-air check comes first; reloadPending stays the path for everything else');
});

test('the on-air snapshot is a copy, never the live list', () => {
  // The whole reason the poll was forbidden from naming the running array.
  assert.match(ROTATE, /window\._runOnAir = aps\.slice\(\)/,
    'a copy taken once when the run is built');
  const poll = ROTATE.slice(ROTATE.indexOf('function checkDock'));
  const body = poll.slice(0, poll.indexOf('\n      }'));
  assert.doesNotMatch(body, /\baps\b/,
    'and the poll still does not name the running list — not even in a comment');
});

// ═══════════════════════════════════════════════════════════════════════════
// v23950 — A COLD PAGE DOES NOT RELOAD FOR A DOCK THAT CHANGES NOTHING ON AIR.
//
// On a fresh profile the run is built before any copy of the dock is cached,
// so the first poll always "sees a change". It used to raise reloadPending
// whenever anything at all was docked — Sydney is, and is not on the tour —
// so every fresh profile reloaded at its first airport switch and started the
// tour over. These run the real poll, sliced from rotate.html.
// ═══════════════════════════════════════════════════════════════════════════

function runDockPoll({ cached, served, onAir }) {
  const at = ROTATE.indexOf('var DOCK_URL = ');
  const end = ROTATE.indexOf('checkDock();', at);
  assert.ok(at > 0 && end > at, 'rotate.html must still define the dock poll');
  const store = new Map(cached === undefined ? [] : [['oc_dry_dock', cached]]);
  const ls = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
  };
  let reloads = 0;
  const loc = { reload: () => { reloads++; } };
  const fetchStub = () => Promise.resolve({ ok: true, json: () => Promise.resolve(served) });
  const run = new Function('fetch', 'localStorage', 'location', 'window', 'console',
    'var reloadPending = false;\n' + ROTATE.slice(at, end) +
    '\nreturn new Promise(function (res) { checkDock(); setTimeout(function () { res(reloadPending); }, 0); });');
  return run(fetchStub, ls, loc, { _runOnAir: onAir }, { log() {}, warn() {} })
    .then((pending) => ({ pending, reloads, cached: ls.getItem('oc_dry_dock') }));
}

const TOUR_ON_AIR = ['ORD', 'DEN', 'SFO', 'YOW', 'YHZ'];

test('a cold page with nothing docked on air keeps playing — no reload, list cached', async () => {
  const r = await runDockPoll({ served: { docked: ['SYD'] }, onAir: TOUR_ON_AIR });
  assert.equal(r.reloads, 0, 'nothing on air is docked, so there is nothing to reload for');
  assert.equal(r.pending, false, 'and no reload at the next switch either — it would only restart the tour');
  assert.equal(r.cached, JSON.stringify({ docked: ['SYD'] }), 'the list is still cached for the next build');
});

test('a cold page with a docked airport on air reloads at once', async () => {
  const r = await runDockPoll({ served: { docked: ['YOW'] }, onAir: TOUR_ON_AIR });
  assert.equal(r.reloads, 1, 'the run must be rebuilt without the docked airport');
});

test('a running page still applies a change at the next switch', async () => {
  const dock = await runDockPoll({ cached: JSON.stringify({ docked: ['SYD'] }),
    served: { docked: ['SYD', 'LHR'] }, onAir: TOUR_ON_AIR });
  assert.equal(dock.pending, true, 'a newly docked airport is applied at the next switch');
  const undock = await runDockPoll({ cached: JSON.stringify({ docked: ['SYD', 'YOW'] }),
    served: { docked: ['SYD'] }, onAir: ['ORD', 'DEN'] });
  assert.equal(undock.pending, true, 'and an undocked airport comes back the same way');
  const same = await runDockPoll({ cached: JSON.stringify({ docked: ['SYD'] }),
    served: { docked: ['SYD'] }, onAir: TOUR_ON_AIR });
  assert.equal(same.pending, false, 'an unchanged list does nothing');
  assert.equal(same.reloads, 0);
});
