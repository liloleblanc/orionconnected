'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// v23798 — THE SCREEN REGISTRY.
//
// A screen is a TV somewhere with a name we gave it. It carries its own
// identity — a six-character code it generated once and shows on itself until
// someone claims it — and asks what to display.
//
// Nothing about the screen's NETWORK identifies it. Every screen at one
// airport shares a public IP, and DHCP moves it anyway, so the server can
// never tell two of them apart that way. The screen has to say who it is.
//
// The property this file mostly guards: there is NO unauthenticated write
// anywhere in it. A screen only ever reads its own assignment. Claiming,
// changing and forgetting are admin.
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const WORKER = fs.readFileSync(path.join(ROOT, 'workers', 'fids-proxy.js'), 'utf8');
const PAGE = fs.readFileSync(path.join(ROOT, 'fids-current', 'screen.html'), 'utf8');
const MENU_JS = fs.readFileSync(path.join(ROOT, 'fids-current', 'js', 'menu.js'), 'utf8');
// v24250 — the Screens panel left the old menu: it was an Admin copy of
// Screens on the settings page, which an Admin and a Manager of an airport
// use. The console checks below pin its removal and the same promises on the
// settings page.
const SETTINGS = fs.readFileSync(path.join(ROOT, 'settings-site', 'public', 'settings.js'), 'utf8');
function settingsFn(sig) {
  const at = SETTINGS.indexOf(sig);
  assert.ok(at >= 0, 'settings.js must contain ' + sig);
  return SETTINGS.slice(at, SETTINGS.indexOf('\n  }\n', at) + 4);
}

test('a screen reads its own assignment, and writes nothing', () => {
  const gate = WORKER.indexOf('if (path.startsWith("/auth/users") || path.startsWith("/api/"))');
  const read = WORKER.indexOf('return handleGetScreen(env, origin,');
  assert.ok(read > 0 && read < gate,
    'the per-screen read must be public — a TV has never had a token and never will');

  // and every other verb is behind the gate
  for (const [what, needle] of [
    ['list', 'return handleListScreens(env, payload, origin)'],
    ['claim', 'return handlePutScreen(request, env, payload, origin,'],
    ['forget', 'return handleDeleteScreen(env, payload, origin,']
  ]) {
    const at = WORKER.indexOf(needle);
    assert.ok(at > gate, `${what} must be registered below the auth gate`);
  }
  // the page itself never writes
  assert.doesNotMatch(PAGE, /method:\s*['"](POST|PUT|DELETE|PATCH)['"]/i,
    'screen.html must never write — an open write endpoint reachable from every ' +
    'wall-mounted TV is not something to leave lying around');
});

test('every verb checks the role and the airport, not just the token', () => {
  // The gate only proves a token is valid; any signed-in viewer clears it.
  // v24227: an Admin, or a Manager of the airport the screen has (and, for a
  // change, the airport it is given); tests/who-can-do-what.test.js calls
  // each as every kind of person.
  for (const fn of ['handleListScreens', 'handlePutScreen', 'handleDeleteScreen']) {
    const at = WORKER.indexOf('async function ' + fn);
    assert.ok(at > 0, `${fn} must exist`);
    const head = WORKER.slice(at, at + 400);
    assert.match(head, /if \(!isAdmin\(payload\) && !\(payload && payload\.role === "operator"[^)]*\)\) return (jsonResponse\(\{ error: "[^"]+" \}, 403|airportRefused\(origin\))/,
      `${fn} must refuse a User itself`);
    const body = WORKER.slice(at, WORKER.indexOf('__name(' + fn, at));
    assert.match(body, /canChangeAirport\(payload, /, `${fn} must check the airport`);
  }
});

test('a corrupt registry is never replaced by a fresh one', () => {
  // The worst write this code could make: parse failure, fall back to {}, save
  // one screen into it, and silently unclaim every other TV in the building.
  const at = WORKER.indexOf('async function _screensDoc');
  const body = WORKER.slice(at, WORKER.indexOf('\n}', at));
  assert.match(body, /catch \(e\) \{ return null; \}/,
    'a corrupt document returns null rather than an empty registry');
  for (const fn of ['handlePutScreen', 'handleDeleteScreen']) {
    const f = WORKER.indexOf('async function ' + fn);
    const b = WORKER.slice(f, WORKER.indexOf('\n}', WORKER.indexOf('return jsonResponse({ success: true', f)));
    assert.match(b, /if \(!doc\) return jsonResponse\(\{ error: "Registry unreadable/,
      `${fn} must refuse to write over a registry it could not read`);
  }
});

test('the code is long enough to be an identity and readable off a wall', () => {
  // It IS the identity, so guessing another screen's must not be worth trying:
  // 32^6 is about a billion. And no I, O, 0 or 1 — those are the characters
  // someone reads back wrong from across a room.
  assert.match(WORKER, /const SCREEN_ID_RE = \/\^\[A-HJ-NP-Z2-9\]\{6\}\$\//,
    'the worker must pin the alphabet and the length');
  assert.match(PAGE, /var ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';/,
    'and the page must generate from the same one');
  assert.ok(!/[IO01]/.test("ABCDEFGHJKLMNPQRSTUVWXYZ23456789"),
    'the alphabet itself must contain no ambiguous characters');
  assert.match(PAGE, /crypto\.getRandomValues/,
    'the identity is random, not derived from anything about the device');
});

test('an unclaimed screen is a normal state, not a failure', () => {
  const at = WORKER.indexOf('async function handleGetScreen');
  const body = WORKER.slice(at, WORKER.indexOf('\n}', at));
  assert.match(body, /if \(!scr\) return jsonResponse\(\{ claimed: false, id \}, 200, origin\)/,
    'an unclaimed screen answers 200, not 404 — it is what every new TV sees ' +
    'while it waits, and it must not read as broken');
});

test('a screen that cannot reach the registry keeps showing its code', () => {
  // A wall-mounted display on an airport network will lose the internet. A
  // blank or error screen in a terminal is worse than a code nobody is using.
  const at = PAGE.indexOf('.catch(function () {');
  assert.ok(at > 0, 'the poll must handle failure');
  const body = PAGE.slice(at, PAGE.indexOf('});', at));
  assert.match(body, /offline · retrying/, 'it says so and carries on');
  assert.doesNotMatch(body, /location\s*\./, 'and never navigates away on a failure');
  assert.match(PAGE, /setInterval\(poll, POLL_MS\)/, 'and keeps trying');
});

test('the handover goes to the board that was assigned', () => {
  const at = PAGE.indexOf('function boardUrl');
  const body = PAGE.slice(at, PAGE.indexOf('\n  }', at));
  assert.match(body, /a\.board === 'fids' \|\| a\.board === 'checkin' \? 'fids\.html'/);
  assert.match(body, /a\.board === 'bids' \? 'bids\.html'/);
  assert.match(body, /'gids\.html'/, 'gate board is the default');
  assert.match(body, /ap=' \+ encodeURIComponent\(a\.airport\)/);
  assert.match(PAGE, /location\.replace\(boardUrl\(doc\)\)/,
    'replace, not assign — a wall display must not be walkable back to the ' +
    'pairing screen with a Back button');
});

test('the old menu holds no Screens panel; screen.html sends the installer to the settings page', () => {
  for (const gone of ['async function _scWrite', 'function _scRender', 'function scClaim', 'function _scSyncGateField', 'function _scEsc', "'/api/screens'"]) {
    assert.equal(MENU_JS.indexOf(gone), -1, gone + ' is gone from menu.js');
  }
  // the pairing screen names the place where the code is typed now
  assert.match(PAGE, /On the settings page, <strong>settings\.orionconnected\.com<\/strong>, go to\s+<strong>Screens<\/strong>, press <strong>Add a screen<\/strong>/);
  assert.doesNotMatch(PAGE, /Open the console/, 'not the retired console');
});

test('the settings page reports a refused change instead of faking it', () => {
  const panel = settingsFn('function screenPanel(s) {');
  assert.match(panel, /send: function \(\) \{ return \{ method: 'PUT', path: '\/api\/screens\/' \+ send\.code, body: body \}; \}/);
  // only what the server kept is shown as saved
  // (v24285: one window for a TV, its line and its choices: each field is compared)
  assert.match(panel, /kept: function \(a\) \{\s*var k = plainObject\(a\.screen\);\s*return k\.board === body\.board && k\.name === body\.name && k\.airport === body\.airport && String\(k\.gate \|\| ''\) === body\.gate && String\(k\.belt \|\| ''\) === belt\s*&& sameThing\(k\.choices \|\| null, choices \|\| null\)/);
  assert.match(panel, /done: function \(a\) \{ state\.screens\.data\[send\.code\] = a\.screen;/, 'the list is the server answer');
  const attempt = settingsFn('function attempt(change, mayRepeat) {');
  assert.match(attempt, /if \(kind !== 'ok'\) \{ report\(change, 'bad'/, 'a refusal is said');
  assert.match(attempt, /if \(!kept\) \{ report\(change, 'bad', notSavedLine\(200\)\); return false; \}/, 'and a change the server did not keep is not shown');
  assert.match(SETTINGS, /if \(used\) headers\.Authorization = 'Bearer ' \+ used;/, 'writes carry the token');
});

test('the settings page prints what a person typed as text, never as markup', () => {
  // Screen names are typed by a person. The page builds every node with el(),
  // which takes words as text and refuses an html property.
  const el = settingsFn('function el(tag, props) {');
  assert.match(el, /if \(k === 'html' \|\| k === 'style' \|\| \/\^on\/\.test\(k\)\) throw new Error\('not here: ' \+ k\);/);
  assert.doesNotMatch(SETTINGS, /\.innerHTML\s*=/, 'no innerHTML anywhere on the page');
});

// ═══════════════════════════════════════════════════════════════════════════
// v23799 — WHICH GATE.
//
// Reported after the first real use: a screen claimed as "Gate 4" showed
// gate 2. The name was ours and the gate was the board's own guess — a gate
// board with no gate picks one. gids.html has always read ?gate= (C77, A4,
// 12); nothing was carrying it, which made the name decorative.
// ═══════════════════════════════════════════════════════════════════════════

test('a gate board is given its gate, not left to choose', () => {
  const at = PAGE.indexOf('function boardUrl');
  const body = PAGE.slice(at, PAGE.indexOf('\n  }', at));
  assert.match(body, /if \(a\.gate\) u \+= '&gate=' \+ encodeURIComponent\(a\.gate\)/,
    'the assigned gate must reach the board — without it the name says Gate 4 ' +
    'and the screen shows whichever gate the board picked');
  // and the board really does read it
  const GIDS = fs.readFileSync(path.join(ROOT, 'fids-current', 'gids.html'), 'utf8');
  assert.match(GIDS, /params\.get\('gate'\)/,
    'gids.html must still be reading the parameter this relies on');
});

test('the gate is stored, returned, and only where it means something', () => {
  const put = WORKER.indexOf('async function handlePutScreen');
  const body = WORKER.slice(put, WORKER.indexOf('return jsonResponse({ success: true', put));
  assert.match(body, /const gate = String\(body\.gate \|\| ""\)\.trim\(\)\.toUpperCase\(\)/);
  assert.match(body, /if \(gate && board !== "gids"\)/,
    'only a gate board has a gate — a departures screen with one is a mistake ' +
    'worth naming rather than silently ignoring');
  assert.match(body, /\^\[A-Z\]\?\[0-9\]\{1,3\}\[A-Z\]\?\$/, 'and the shape is checked');
  assert.match(body, /name, airport, board, gate,/, 'it is stored');

  const get = WORKER.indexOf('async function handleGetScreen');
  const gb = WORKER.slice(get, WORKER.indexOf('\n}', get));
  assert.match(gb, /gate: scr\.gate \|\| ""/, 'and returned, so the screen can use it');
});

test('an empty gate still means "let the board choose"', () => {
  // fids and bids boards have no gate, and a gate board without one must behave
  // exactly as it did before this existed.
  const at = PAGE.indexOf('function boardUrl');
  const body = PAGE.slice(at, PAGE.indexOf('\n  }', at));
  assert.match(body, /if \(a\.gate\)/, 'the parameter is conditional, never sent empty');
  assert.doesNotMatch(body, /gate=' \+ encodeURIComponent\(a\.gate \|\| ''\)/,
    'an empty gate= is not the same as no gate= and must not be sent');
});

test('the settings page explains the field rather than letting the server refuse it', () => {
  const problem = settingsFn('function screenProblem(f, taken) {');
  assert.match(problem, /if \(f\.board === 'gids' && f\.gate && !GATE\.test\(f\.gate\)\) return 'A gate looks like 4, A4, C77 or 12B\.';/,
    'the useful message is about what the field is for, not a 400');
  const panel = settingsFn('function screenPanel(s) {');
  assert.match(panel, /var body = \{ name: send\.name, airport: send\.airport, board: send\.board, gate: send\.gate, belt: belt, choices: choicesBody\(c, f\.board\) \};/, 'and it is actually sent');
  const shows = settingsFn('function showsWords(s) {');
  assert.match(shows, /s\.board === 'gids' \? \(s\.gate \? say\('Gate \{gate\}', \{ gate: s\.gate \}\) : say\('A gate the TV picks by itself'\)\)/,
    'and shown in the list, so a wrong gate is visible without walking to the TV');
});

test('the gate field shows only when it applies', () => {
  // v23801 — the constraint was previously enforced by REFUSING the claim. On
  // the settings page the field is drawn for a gate board only, and a gate is
  // sent for a gate board only, so a leftover value never refuses a save.
  const panel = settingsFn('function screenPanel(s) {');
  assert.match(panel, /f\.board === 'gids' \? text\('screen-gate', say\('Gate'\), 'gate'/, 'gate boards only');
  assert.match(panel, /gate: f\.board === 'gids' \? tidy\(f\.gate\)\.toUpperCase\(\) : ''/, 'and nothing is sent for another board');
  assert.match(panel, /pick: function \(v\) \{ f\.board = v; f\.design = ''; fitChoices\(f\); keep\(\); \}/, 'it follows the board type as it changes');
});

// ═══════════════════════════════════════════════════════════════════════════
// v23802 — A CLAIMED SCREEN KEEPS ASKING.
//
// screen.html polled until it was claimed and then handed over. That was the
// whole of it — which made the handover the END of the conversation. The board
// does not poll, so re-assigning a screen from the console changed the registry
// and nothing else: the television carried on showing whatever it was given
// first, and the only way to move it was to walk to that TV and send it back to
// /screen.
//
// That is the opposite of the point. The point is that a screen is decided from
// the console, more than once.
// ═══════════════════════════════════════════════════════════════════════════

const CORE = fs.readFileSync(path.join(ROOT, 'fids-current', 'js', 'fids-core.js'), 'utf8');

test('a board that arrived with a screen id keeps asking', () => {
  assert.match(CORE, /function _fidsScreenFollow/, 'the follower must exist');
  assert.match(CORE, /setInterval\(_fidsScreenFollow, FIDS_SCREEN_FOLLOW_MS\)/,
    'and actually run on a timer');
  assert.match(CORE, /if \(typeof window !== 'undefined' && _fidsScreenId\(\)\)/,
    'only for a board that IS a claimed screen — every other board must not poll');
});

test('it compares against the URL it is on, not remembered state', () => {
  // So a reload, a crash or a stale tab all settle to the same answer, and a
  // screen that has not been re-assigned never navigates.
  const at = CORE.indexOf('function _fidsScreenDrift');
  const body = CORE.slice(at, CORE.indexOf('\n}', at));
  assert.match(body, /window\.location\.pathname/, 'the current page is the comparison');
  assert.match(body, /p\.get\('ap'\)/);
  assert.match(body, /p\.get\('gate'\)/, 'the gate counts too — a re-gated screen must move');
  // v24231 — and the belt of a baggage screen, set on its line in the list
  assert.match(body, /p\.get\('belt'\)/, 'a baggage screen given another belt must move');
  assert.match(body, /if \(sameBoard && sameAp && sameGate && sameBelt\) return '';/,
    'no drift, no navigation — otherwise every poll reloads the board');
});

test('a forgotten screen goes back to showing its code', () => {
  const at = CORE.indexOf('function _fidsScreenFollow');
  const body = CORE.slice(at, CORE.indexOf('\n}', CORE.indexOf('.catch(function () {}', at)));
  assert.match(body, /if \(!doc\.claimed\) \{[\s\S]*?location\.replace\('\/screen\.html'\)/,
    'unclaimed from the console means the display is assigned nothing, and ' +
    'saying so is more honest than leaving a board up');
});

test('a board offline or given nonsense stays where it is', () => {
  const at = CORE.indexOf('function _fidsScreenFollow');
  const body = CORE.slice(at, CORE.indexOf('\n}', CORE.indexOf('.catch(function () {}', at)));
  assert.match(body, /if \(!doc \|\| typeof doc !== 'object'\) return;/,
    'an unreadable answer must not move a working board');
  assert.match(body, /\.catch\(function \(\) \{\}\)/,
    'and neither must a failed request — a terminal display that navigates ' +
    'itself away on a network blip is worse than one that is briefly stale');
  assert.match(body, /cache: 'no-store'/);
  assert.match(body, /_oc=' \+ Date\.now\(\)/);
});
