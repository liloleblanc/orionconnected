'use strict';
// ═══════════════════════════════════════════════════════════════════════════
// v24285 — THE BOARD MENU: ONLY WHAT WORKS AND IS NEEDED.
//
// Signed in, the bar is the Settings page link, Display, Operations, Board,
// Search and Sign out (tests/menu-signed-in-only.test.js runs the bar). The
// console with Customize, Airport, Media, Stock pictures, Users and Options is
// gone, and so is what only those controls wrote in one browser. These checks
// pin what the rest of the suite does not:
//   1. a browser that holds every key the removed controls wrote draws the
//      same board as a clean one, on every kind of board, signed in or not:
//      the gate blocks, the background mode, its pictures, the airline scene,
//      the media of the middle screen, the look and row size of one browser,
//      the airport copy of one browser and the console theme;
//   2. Show only is on the departures and arrivals board alone, for visitors
//      too, as the bar writes it;
//   3. what a visitor meets is as it was: the Sign in box (now titled Sign in,
//      Staff only under it), ?login, the typed word, Esc, Find a Flight and
//      the visitor parts of the menu. The live copy (9b901e9e) is read from
//      git when it is there (a shallow checkout skips that part only).
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const FC = path.join(ROOT, 'fids-current');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const CORE = read('fids-current', 'js', 'fids-core.js');
const MENU = read('fids-current', 'js', 'menu.js');
const BAR = read('fids-current', 'js', 'menubar.js');
const MENU_HTML = read('fids-current', 'menu.html');
const PAGES = ['fids.html', 'gids.html', 'bids.html', 'traffic.html'];

const LIVE = '9b901e9e';
const atLive = (file) => {
  try {
    return execFileSync('git', ['show', LIVE + ':' + file], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] });
  } catch (e) { return null; }
};

// HTML comments go until none is left, then script comments.
const noHtmlComments = (s) => { let prev; do { prev = s; s = s.replace(/<!--[\s\S]*?-->/g, ''); } while (s !== prev); return s; };
const noComments = (src) => noHtmlComments(src).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"\\])\/\/.*$/gm, '$1');

/** A function of a source by its name, matched brace for brace past strings and comments. */
function lift(src, name) {
  const at = src.indexOf('function ' + name + '(');
  if (at < 0) return null;
  let d = 0;
  for (let i = src.indexOf('{', at); i < src.length; i++) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') { i = src.indexOf('\n', i); continue; }
    if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i) + 1; continue; }
    if (c === '"' || c === "'" || c === '`') {
      for (i++; i < src.length; i++) { if (src[i] === '\\') { i++; continue; } if (src[i] === c) break; }
      continue;
    }
    if (c === '{') d++;
    else if (c === '}' && --d === 0) return src.slice(at, i + 1);
  }
  throw new Error('unterminated ' + name);
}

const token = (role, airports) => {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  return b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ sub: 'staff', role, airports: airports || [], iat: now, exp: now + 3600 }) + '.sig';
};

// ── 1. every key the removed controls wrote, all set at once ──────────────

const COLOURS = { accent: '#111111', hdr: '#222222', hdrText: '#333333', bg: '#444444', rowOdd: '#555555', rowEven: '#666666', text: '#777777' };
const OLD_KEYS = {
  fids_gids_blocks: JSON.stringify({ order: ['map', 'media', 'aircraft'], enabled: { aircraft: false, media: true, map: true } }),
  fids_gate_bg_mode: 'custom',
  fids_custom_bg_urls: JSON.stringify(['https://pictures.invalid/one.jpg', 'https://pictures.invalid/two.jpg']),
  fids_airline_bg_pick: '2',
  fids_local_media: JSON.stringify([{ url: 'https://pictures.invalid/m.mp4', type: 'video', fit: 'contain', zoom: 1.4, posX: 10, posY: 80 }]),
  fids_customize_YQM: JSON.stringify({ theme: 'custom', customColors: COLOURS, logoPosition: 'left', logoSize: 'large', font: 'possibility', savedAt: 9e12 }),
  fids_bag_size_YQM: 'large',
  fids_airport_override_YQM: JSON.stringify({ displayName: 'Somewhere else', theme: 'mist', logoSize: 'large', logo: { url: 'https://pictures.invalid/logo.svg' } }),
  fids_console_theme: 'light',
  fids_editor_lock: '1'
};
// and each of them signed for, as an editor once saved it
OLD_KEYS.fids_signed_in_keys = JSON.stringify(Object.fromEntries(Object.keys(OLD_KEYS).map((k) => [k, 1])));

/** The real board files in a stand-in window: this page, this address, this browser storage. */
function loadTv(page, search, seed) {
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const nothing = () => new Proxy(function () {}, {
    get(t, k) {
      if (k === Symbol.toPrimitive) return () => '';
      if (k === Symbol.iterator) return function* () {};
      if (k === 'then') return undefined;
      if (k === 'length') return 0;
      if (k === 'toString' || k === 'valueOf') return () => '';
      return nothing();
    },
    set() { return true; }, apply() { return nothing(); }, construct() { return nothing(); }, has() { return true; }
  });
  const store = Object.assign({}, seed || {});
  const reads = new Set();
  const ls = { getItem: (k) => { reads.add(k); return own(store, k) ? store[k] : null; }, setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; }, key: () => null, length: 0, clear() {} };
  const mem = {};
  const ss = { getItem: (k) => (own(mem, k) ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
  const out = { html: {}, vars: {} };
  const style = { setProperty: (k, v) => { out.vars[k] = v; }, removeProperty: (k) => { delete out.vars[k]; }, getPropertyValue: (k) => out.vars[k] || '' };
  const body = { dataset: { page }, style };
  const bodyProxy = new Proxy(body, { get(b, k) { return k in b ? b[k] : nothing(); }, set(b, k, v) { b[k] = v; return true; } });
  const root = new Proxy({ style, setAttribute: (k, v) => { out.html[k] = v; }, removeAttribute: (k) => { delete out.html[k]; }, getAttribute: (k) => (k in out.html ? out.html[k] : null) },
    { get: (o, k) => (k in o ? o[k] : nothing()), set: () => true });
  const doc = new Proxy(nothing(), { get(t, k) { return k === 'body' ? bodyProxy : k === 'documentElement' ? root : nothing(); } });
  const href = 'http://localhost/' + page + '.html' + search;
  const ctx = {
    console: { log() {}, warn() {}, error() {}, info() {}, debug() {} }, localStorage: ls, sessionStorage: ss, document: doc,
    navigator: { userAgent: 'node', language: 'en' }, fetch: () => new Promise(() => {}), performance: { now: () => Date.now() },
    location: { search, hostname: 'localhost', href, pathname: '/' + page + '.html', origin: 'http://localhost' },
    setTimeout: () => 0, setInterval: () => 0, clearTimeout() {}, clearInterval() {}, requestAnimationFrame: () => 0, cancelAnimationFrame() {},
    URL, URLSearchParams, Intl, CustomEvent: function () {}, Event: function () {}, Image: function () { return nothing(); },
    MutationObserver: function () { return { observe() {}, disconnect() {} }; }, ResizeObserver: function () { return { observe() {}, disconnect() {} }; },
    IntersectionObserver: function () { return { observe() {}, disconnect() {} }; }, matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }),
    getComputedStyle: () => nothing(), addEventListener() {}, removeEventListener() {}, dispatchEvent() {},
    atob: (s) => Buffer.from(s, 'base64').toString('binary'), btoa: (s) => Buffer.from(s, 'binary').toString('base64')
  };
  ctx.window = ctx; ctx.self = ctx; ctx.top = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const f of ['host-airport.js', 'board-strings.js', 'feed-router.js', 'board-design.js', 'fids-core.js', 'gids-layout.js']) {
    vm.runInContext(read('fids-current', 'js', f), ctx, { filename: f });
  }
  vm.runInContext('var __the = function (n) { return eval(n); };', ctx);
  return { ctx, body, out, store, reads };
}

const RECORD = { displayName: 'Moncton', theme: 'mist', font: 'ac-nord-display-bold', logoSize: 'medium', wxIcons: 'solid', updatedAt: 1000 };
/** What a board shows with this browser: its gate blocks, background, look and the airport it reads. */
function drawn(page, role, seed) {
  const local = Object.assign(role ? { fids_token: token(role, ['YQM']) } : {}, seed || {});
  const B = loadTv(page, '?ap=YQM', local);
  const c = B.ctx;
  if (role) assert.equal(c.fidsSignedIn(), true, role + ' is signed in');
  const said = {
    bgMode: c.__the('GATE_BG_MODE'),
    blocks: JSON.parse(JSON.stringify(c.GIDSBlocks.get())),
    assembled: c.GIDSBlocks.assemble({ aircraft: 'A', media: 'M', map: 'P' })
  };
  // the record of the airport, as the worker gave it, read the way every board reads it
  c.__the('_airportConfigCache').YQM = Object.assign({}, RECORD);
  said.record = JSON.parse(JSON.stringify(c.getAirportConfig('YQM')));
  c.applyAirportConfigToBoard('YQM');
  said.data = JSON.parse(JSON.stringify(B.body.dataset));
  said.html = JSON.parse(JSON.stringify(B.out.html));
  said.vars = JSON.parse(JSON.stringify(B.out.vars));
  said.rowSize = c._fidsRowSize('YQM', c.getAirportConfig('YQM'));
  return { said, B };
}

test('a browser that holds every key the removed controls wrote draws the same board as a clean one, signed in or out', () => {
  for (const page of ['fids', 'gids', 'bids']) {
    for (const role of [null, 'viewer', 'operator', 'admin']) {
      const clean = drawn(page, role).said;
      const { said, B } = drawn(page, role, OLD_KEYS);
      const who = page + ', ' + (role || 'signed out');
      assert.deepEqual(said, clean, who);
      // and none of those keys was even read, nor any of them changed
      for (const k of Object.keys(OLD_KEYS)) {
        if (k === 'fids_signed_in_keys') continue;
        assert.equal(B.reads.has(k), false, who + ': ' + k + ' is not read');
        assert.equal(B.store[k], OLD_KEYS[k], who + ': ' + k + ' is left as it was');
      }
    }
  }
  // what the board then draws: the line of the TV, else the airport, else the usual
  const g = drawn('gids', 'admin', OLD_KEYS).said;
  assert.equal(g.bgMode, 'photo', 'the city photo');
  assert.equal(g.assembled, 'AMP', 'the three blocks in their usual order');
  assert.equal(g.record.displayName, 'Moncton', 'the airport record, not the copy of one browser');
  assert.equal(g.data.fidsTheme, 'mist');
  assert.equal(g.data.fidsLogoSize, 'medium');
  assert.equal(drawn('bids', 'admin', OLD_KEYS).said.data.fidsLogoSize, 'small', 'a bag screen: its start size');
});

test('the line of a TV still decides over the usual, with every old key set', () => {
  const line = { oc_screen_choices: JSON.stringify({ id: 'GATE44', choices: { blocks: { aircraft: true, media: false, map: true, order: ['map', 'aircraft', 'media'] }, bg: { mode: 'custom', pics: ['aaaa-1111'] } }, at: 1 }) };
  const B = loadTv('gids', '?ap=YQM&screen=GATE44&gate=4', Object.assign({}, OLD_KEYS, line));
  assert.equal(B.ctx.GIDSBlocks.assemble({ aircraft: 'A', media: 'M', map: 'P' }), 'PA');
  assert.equal(B.ctx.__the('GATE_BG_MODE'), 'custom');
  const bags = loadTv('bids', '?ap=YQM&screen=BAGS22', Object.assign({}, OLD_KEYS, { oc_screen_choices: JSON.stringify({ id: 'BAGS22', choices: { bagSize: 'medium' }, at: 1 }) }));
  bags.ctx.__the('_airportConfigCache').YQM = Object.assign({}, RECORD, { logoSize: 'large' });
  bags.ctx.applyAirportConfigToBoard('YQM');
  assert.equal(bags.body.dataset.fidsLogoSize, 'medium', 'the row size on the line of the bag TV');
});

test('no board file reads a key of the removed controls; the menu reads this browser for its colour sets alone', () => {
  const GONE = /fids_gids_blocks|fids_gate_bg_mode|fids_custom_bg_urls|fids_airline_bg_pick|fids_local_media|fids_bag_size_|fids_airport_override_|fids_console_theme|fids_editor_lock|fids_signed_in_keys/;
  const files = ['js/fids-core.js', 'js/board-design.js', 'js/gids-layout.js', 'js/host-airport.js', 'js/menu.js', 'js/menubar.js', 'js/ui-options.js', 'js/fids-v2.js', 'js/traffic.js'];
  for (const f of files) {
    const src = noComments(read('fids-current', f));
    assert.doesNotMatch(src, GONE, f);
    if (f !== 'js/menu.js') assert.doesNotMatch(src, /fids_customize_|fids_presets|fids_user_presets/, f + ': no look of one browser');
  }
  for (const p of PAGES) assert.doesNotMatch(noComments(read('fids-current', p)), GONE, p);
  // menu.js: the colour sets the airport does not have, offered once, and nothing else
  const code = noComments(MENU);
  const at = [...code.matchAll(/fids_customize_|fids_presets|fids_user_presets/g)].map((m) => m.index);
  const kept = lift(code, '_cuKeptSets');
  const from = code.indexOf(kept);
  assert.ok(at.length > 0 && at.every((i) => i > from && i < from + kept.length), 'only _cuKeptSets reads them');
  assert.doesNotMatch(code, /localStorage\.(setItem|removeItem)\(['"]fids_(customize|presets|user_presets)/, 'and nothing writes or clears them');
  // the files of the removed controls are gone, and no page loads them
  for (const f of ['local-media.js', 'media-adjust.js', 'editor-roles.js']) {
    assert.equal(fs.existsSync(path.join(FC, 'js', f)), false, f);
    for (const p of PAGES) assert.doesNotMatch(read('fids-current', p), new RegExp(f.replace('.', '\\.')), p + ' loads ' + f);
  }
});

// ── 2. Show only: the departures and arrivals board, visitors too ─────────

test('Show only is marked for visitors and for the departures and arrivals board alone, and the bar draws it that way', () => {
  const board = MENU_HTML.slice(MENU_HTML.indexOf('<div id="smTab_display"'), MENU_HTML.indexOf('<div id="smTab_search"'));
  const tags = (re) => [...board.matchAll(/<(?:div|button|select)\b[^>]*>/g)].map((m) => m[0]).filter((t) => re.test(t));
  // the label, the three lists and Clear filters: visitor parts of the departures board
  const show = tags(/barShowOnly|menuFilter(Terminal|Airline|Region)"|menuClearScreenFilters/);
  assert.equal(show.length, 5, show.join('\n'));
  const fields = tags(/class="sm-field[^"]*"/);
  assert.equal(fields.length, 3, 'the three lists sit in three fields');
  for (const t of show.filter((x) => !/<select/.test(x)).concat(fields)) {
    assert.match(t, /mbar-visitor/, 'for visitors: ' + t);
    assert.match(t, /mbar-main-only/, 'on the departures board alone: ' + t);
  }
  assert.doesNotMatch(board, /Pick 1 or 2|pick 1 or 2/, 'Pick 1 or 2 is gone');
  // the bar: off the departures board those parts are not drawn, and a
  // visitor, whose Board holds Show only alone, has no Board there
  assert.ok(BAR.includes("'.ctrl .mbar-off,.ctrl[data-mbar-screen]:not([data-mbar-screen=\"main\"]) .mbar-main-only{display:none !important;}'"));
  assert.ok(BAR.includes("'html:not(.fids-signed-in) .ctrl[data-mbar-screen]:not([data-mbar-screen=\"main\"]) .mbar-board{display:none !important;}'"));
  assert.match(BAR, /\{ title: 'Board',\s+tab: 'smTab_display', key: 'barBoard', cls: 'mbar-board' \}/);
  // and menu.css keeps every visitor part drawn (it hides staff parts only)
  const css = read('fids-current', 'css', 'menu.css');
  assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, '').split(':not(.mbar-visitor)').join(''), /\.mbar-visitor[^{]*\{[^}]*display:\s*none/);
});

// ── 3. what a visitor meets is as it was ───────────────────────────────────

test('the Sign in box: titled Sign in, Staff only under it, the same fields and buttons as before on every board', () => {
  for (const f of PAGES) {
    const html = read('fids-current', f);
    const at = html.indexOf('<div id="loginModal"');
    assert.ok(at > 0, f);
    const box = html.slice(at, html.indexOf('\n</div>', at));
    const words = [...box.matchAll(/>([^<>]+)</g)].map((m) => m[1].trim()).filter(Boolean);
    assert.deepEqual(words.slice(0, 2), ['Sign in', 'Staff only'], f + ': the title, and under it who it is for');
    assert.doesNotMatch(box, /LIVE ACCESS|ACCÈS EN DIRECT|✈ FIDS|THE MENU OPENS ONCE/, f);
    const live = atLive('fids-current/' + f);
    if (!live) continue;
    const was = live.slice(live.indexOf('<div id="loginModal"'), live.indexOf('\n</div>', live.indexOf('<div id="loginModal"')));
    // what it does is as before: its own tag, its fields, its error line and its buttons
    const parts = (s) => [...s.matchAll(/<(input|button|label)\b[^>]*>[^<]*/g)].map((m) => m[0]).concat(/<div id="loginModal"[^>]*>/.exec(s)[0], /<div id="loginError"[^>]*>/.exec(s)[0]);
    assert.deepEqual(parts(box), parts(was), f + ': the fields and buttons of the box');
  }
});

test('?login, the typed word, Esc, Sign out and Find a Flight work as before', (t) => {
  const liveCore = atLive('fids-current/js/fids-core.js'), liveMenu = atLive('fids-current/js/menu.js');
  if (!liveCore || !liveMenu) { t.skip('git does not hold ' + LIVE + ' here'); return; }
  for (const n of ['_fidsLoginAsked', '_fidsLoginWordsDrop', '_fidsLoginKey', 'showLoginModal', 'cancelLogin', 'fidsSession', 'fidsSignedIn', 'fidsSignOut', '_fidsSignedInSync', 'fidsCanChangeAirport']) {
    assert.equal(lift(CORE, n), lift(liveCore, n), n + ' is as it was');
  }
  assert.match(CORE, /\nif \(_fidsLoginAsked\(\)\) showLoginModal\(\);\n/, '?login opens the box at load');
  const code = (src) => noComments(src).split('\n').filter((l) => l.trim()).join('\n');
  assert.equal(code(lift(CORE, 'attemptLogin')), code(lift(liveCore, 'attemptLogin')), 'signing in is as it was');
  // Esc: the same order of layers, less the windows that are gone
  const was = new Set(lift(liveCore, '_fidsEscape').split('\n'));
  const now = lift(CORE, '_fidsEscape').split('\n');
  assert.deepEqual(now.filter((l) => !was.has(l)), ["  ['apDropdown','apDropdownCtrl'].forEach(id => {"], 'nothing new, the second airport list aside');
  // the menu: as before, less the line that shut the console (gone), plus
  // the one line of v24290 that clears the page a brain load kept when a
  // filter puts the board back on its first page (tests/brain-ask.test.js)
  const noConsole = (src) => src.split('\n').filter((l) => !/closeOverlayMenu/.test(l)).join('\n');
  const noStep = (src) => src.split('\n').filter((l) => l !== "  try { if (typeof _fidsBrainStep !== 'undefined') _fidsBrainStep = ''; } catch (e) {}").join('\n');
  for (const n of ['menuSearchFlight', '_searchFlightNow', 'menuSearchPickFirst', 'menuSearchPick', '_navigateToFlight', '_menuBoardUrl', 'menuSetScreenFilter', 'menuClearScreenFilters', 'menuCopyScreenUrl', 'menuToggleLang', 'menuSetViewMode', 'menuLogout', '_menuReloadSignedOut', '_acGetToken']) {
    assert.equal(noStep(lift(MENU, n)), noConsole(lift(liveMenu, n)), n + ' is as it was');
  }
});

test('the visitor parts of the menu are as they were; Show only is now kept to the departures board', (t) => {
  const live = atLive('fids-current/menu.html');
  if (!live) { t.skip('git does not hold ' + LIVE + ' here'); return; }
  const visitor = (s) => [...s.matchAll(/<[a-z]+\b[^>]*mbar-visitor[^>]*>/g)].map((m) => m[0].replace(' mbar-main-only', ''));
  assert.deepEqual(visitor(MENU_HTML), visitor(live));
  // the visitor dropdowns of the bar keep their names and their store words
  const liveBar = atLive('fids-current/js/menubar.js');
  for (const k of ['barDisplay', 'barBoard', 'barSearch', 'barSignIn', 'barScreenType', 'trafficTitle']) {
    assert.ok(BAR.includes("'" + k + "'") && liveBar.includes("'" + k + "'"), k);
  }
});
