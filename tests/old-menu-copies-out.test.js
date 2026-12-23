'use strict';
// ═══════════════════════════════════════════════════════════════════════════
// v24250 — THE OLD MENU LOSES ITS COPIES.
//
// The old staff menu (menu.html, menu.js, menubar.js) held copies of what the
// settings page does (Display Name, Airport Logo, Save airport config, Dry
// Dock, Screens, one font for many airports, Users, the airport logo of one
// browser in Customize) and copies of controls the board already has (the
// display-type pills and the second gate list of Board, Font and the
// Background squares of Display, Quick theme and Custom colours of Options).
// The look of Customize itself moved in v24260:
// tests/old-customize-look-moves.test.js.
// A copy is taken out only where the same job is done today, for the same
// people, on the settings page that is live or elsewhere on the board.
//
// These checks pin, for each copy taken out:
//   1. it is gone from the old menu;
//   2. a plain line or link says where it went;
//   3. its counterpart is there, for the people who had the copy. The
//      settings page does not deploy on merge, so its counterparts are
//      checked in this tree and in the copy that is live (af2445ad), when git
//      holds it (a shallow checkout skips that part only).
// And the two board changes that go with them: the airline logo overrides
// are read again every 5 minutes, and the airport logo of one browser
// (fids_airport_logo_IATA) is read by no board.
// v24285 — the board menu keeps only what works and is needed: the console
// with its Airport tab, Customize, the Users and Media links and Options is
// gone, and so are the lines that said where each copy went. The Settings
// page link, first in the bar, is the way to all of it. The airline logo
// overrides moved to the settings page (the window of a logo of the library).
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const MENU_HTML = read('fids-current', 'menu.html');
const MENU = read('fids-current', 'js', 'menu.js');
const BAR = read('fids-current', 'js', 'menubar.js');
const CORE = read('fids-current', 'js', 'fids-core.js');
const TRAFFIC = read('fids-current', 'js', 'traffic.js');
const SETTINGS_HERE = read('settings-site', 'public', 'settings.js');

// HTML comments are stripped until none is left (a marker split around a
// comment cannot survive one pass), then script comments.
const noHtmlComments = (s) => { let prev; do { prev = s; s = s.replace(/<!--[\s\S]*?-->/g, ''); } while (s !== prev); return s; };
const noComments = (src) => noHtmlComments(src).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"\\])\/\/.*$/gm, '$1');
const HTML = noHtmlComments(MENU_HTML);
const MENU_CODE = noComments(MENU);
const BAR_CODE = noComments(BAR);

const LIVE_COMMIT = 'af2445ad';
const SETTINGS_LIVE = (() => {
  try {
    return execFileSync('git', ['show', LIVE_COMMIT + ':settings-site/public/settings.js'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch (e) { return null; }
})();

/** A function of a source by its name, braces counted (strings and comments of these few are plain). */
function lift(src, name) {
  const i = src.indexOf('function ' + name + '(');
  assert.ok(i >= 0, name);
  let d = 0, j = src.indexOf('{', i);
  for (; j < src.length; j++) { if (src[j] === '{') d++; else if (src[j] === '}' && --d === 0) break; }
  return src.slice(i, j + 1);
}

/** The role helpers of a settings page, run with a person signed in at an airport. */
function rolesOf(src) {
  const code = ['codesOf', 'isAdmin', 'isManager', 'myAirports', 'canChange', 'canHere', 'screensAllowed'].map((n) => lift(src, n)).join('\n');
  return (person) => {
    const ctx = { state: { airport: 'YQM', session: person ? { user: person } : null } };
    vm.createContext(ctx);
    vm.runInContext(code + ';this.r = { isAdmin, canChange, canHere, screensAllowed };', ctx);
    return ctx.r;
  };
}
const ADMIN = { role: 'admin', name: 'a', airports: [] };
const MANAGER_HERE = { role: 'operator', name: 'm', airports: ['YQM'] };
const MANAGER_AWAY = { role: 'operator', name: 'h', airports: ['YHZ'] };
const USER = { role: 'viewer', name: 'u', airports: ['YQM'] };

/**
 * Each copy taken out of the Airport tab or Customize: what is gone, the
 * line that says where it went, who had it in the old menu, and what the
 * settings page offers them. `gate(r)` is the settings page check of that
 * card for the person r (run against the real helpers).
 */
const SETTINGS_COPIES = [
  {
    what: 'Display Name and Save airport config (the Airport tab)',
    gone: [/id="acDisplayName"/, /acSaveAirportConfig/], goneJs: ['function acSaveAirportConfig(', 'acDisplayName'],
    pointer: /href="https:\/\/settings\.orionconnected\.com\/#airport"[^>]*>Airport<\/a>: the airport name, the airport logo and dry dock\./,
    had: [ADMIN], section: "{ id: 'airport', label: 'Airport'",
    card: [/airportChange\('name', code, \{ displayName: name \}/, /canChange\(code\) \? button\('Save', \{ id: 'save-name'/],
    gate: (r) => r.canChange('YQM')
  },
  {
    what: 'the Airport Logo card (Pick from Library, Remove; the Airport tab)',
    gone: [/acPickLogoFromLibrary|acRemoveLogo|acHandleLogoFile|id="acLogo/], goneJs: ['function acPickLogoFromLibrary(', 'function acRemoveLogo(', 'function acHandleLogoFile(', 'function _acLogoForLibraryPick('],
    pointer: /href="https:\/\/settings\.orionconnected\.com\/#airport"[^>]*>Airport<\/a>: the airport name, the airport logo and dry dock\./,
    had: [ADMIN], section: "{ id: 'airport', label: 'Airport'",
    card: [/button\('Pick from the library', \{ id: 'logo-pick'/, /uploadButton\('logo-file', 'Upload a logo'/, /button\('Remove the logo', \{ id: 'logo-remove'/, /admin = canChange\(code\)/],
    gate: (r) => r.canChange('YQM')
  },
  {
    what: 'Dry Dock (the Airport tab)',
    gone: [/id="ddList"|id="ddCode"|ddDock\(|ddUndock\(/], goneJs: ['function ddDock(', 'function _ddSave(', 'function _ddRender(', "'/api/dry-dock'"],
    pointer: /href="https:\/\/settings\.orionconnected\.com\/#airport"[^>]*>Airport<\/a>: the airport name, the airport logo and dry dock\./,
    had: [ADMIN], section: "{ id: 'airport', label: 'Airport', sub: 'Name, logo, dry dock'",
    card: [/function dockCard\(\)/, /isAdmin\(\) \? el\('div', \{ class: 'actions left' \}, mine/, /method: 'PUT', path: '\/api\/dry-dock'/],
    gate: (r) => r.isAdmin()
  },
  {
    what: 'Screens (the Airport tab)',
    gone: [/id="scList"|id="scCode"|scClaim\(|id="scBoard"/], goneJs: ['function scClaim(', 'function _scRender(', 'function _scWrite(', "'/api/screens'"],
    pointer: /href="https:\/\/settings\.orionconnected\.com\/#screens"[^>]*>Screens<\/a>: every TV, its code and what it shows\./,
    had: [ADMIN], section: "{ id: 'screens', label: 'Screens'",
    card: [/button\('Add a screen', \{ id: 'add-screen'/, /method: 'PUT', path: '\/api\/screens\/' \+ send\.code/],
    gate: (r) => r.screensAllowed() && r.canHere()
  },
  {
    what: 'Font for many airports (the Airport tab) and its Customize link',
    gone: [/id="bf[A-Z]|bfApply\(|bfUndo\(|cuBulkFontLink/], goneJs: ['function bfApply(', 'function bfUndo(', 'function bfBuildGroups(', "'/api/bulk-font'"],
    pointer: /href="https:\/\/settings\.orionconnected\.com\/#look"[^>]*>Look, Font<\/a>: one font for many airports at once\./,
    had: [ADMIN], section: "{ id: 'look', label: 'Look'",
    card: [/isAdmin\(\) \? el\('div', \{ class: 'actions left' \}, button\('The same font at other airports'/, /path: '\/api\/bulk-font', body: \{ font: font, airports: codes \}/, /path: '\/api\/bulk-font\/undo'/],
    gate: (r) => r.isAdmin()
  },
  {
    what: 'the Users tab (list, Add User, Delete)',
    gone: [/id="smTab_users"|data-tab="users"|id="usList"|usCreate\(|usDelete\(/], goneJs: ['function usCreate(', 'function usDelete(', 'function usRefresh(', 'function setupUsersAdminTab('],
    pointer: /href="https:\/\/settings\.orionconnected\.com\/#people"[^>]*>People<\/a>: who can sign in, and what they may do\./,
    had: [ADMIN], section: "{ id: 'people', label: 'People'",
    card: [/function peopleView\(\)/, /if \(!isAdmin\(\)\) return \[top, el\('div', \{ class: 'card' \}, el\('p', \{ class: 'quiet' \}, notReadLine\('the list of people', 403\)\)\)\];/],
    gate: (r) => r.isAdmin()
  },
  {
    what: 'the airport logo of one browser (Customize, Logos)',
    gone: [/id="luAirportLogo"|luSaveAirport|luClearAirport|id="luFlash"/], goneJs: ['function luSaveAirport(', 'function luRender(', 'function menuSetAirportLogo('],
    pointer: /The airport logo: the <a [^>]*href="https:\/\/settings\.orionconnected\.com\/#airport"[^>]*>settings page<\/a> \(Airport, Airport logo\), for every screen of the airport\./,
    // look-adv: a Manager or an Admin. On the settings page a Manager of the
    // airport sets the logo of every screen there (a Manager of another
    // airport kept a logo in one browser only, which no board reads now)
    had: [ADMIN, MANAGER_HERE], section: "{ id: 'airport', label: 'Airport'",
    card: [/button\('Pick from the library', \{ id: 'logo-pick'/, /admin = canChange\(code\)/],
    gate: (r) => r.canChange('YQM')
  }
];

test('the old menu: every copy of the settings page is gone, with the Airport tab and its lines', () => {
  for (const c of SETTINGS_COPIES) {
    for (const re of c.gone) assert.doesNotMatch(HTML, re, c.what + ': gone from menu.html');
    for (const s of c.goneJs) assert.equal(MENU_CODE.indexOf(s), -1, c.what + ': ' + s + ' gone from menu.js');
  }
  // v24285 — no tab and no line of it: the Settings page link of the bar, in a new tab
  assert.doesNotMatch(HTML, /smTab_airport|acMoved|class="sm-moved"|settings\.orionconnected\.com/);
  assert.match(BAR, /settingsPage\.target = '_blank';\s*settingsPage\.rel = 'noopener noreferrer';/);
});

for (const [name, src] of [['this tree', SETTINGS_HERE], ['the live copy (' + LIVE_COMMIT + ')', SETTINGS_LIVE]]) {
  test('the settings page in ' + name + ' does each job for the people who had the copy', (t) => {
    if (!src) { t.skip('git does not hold ' + LIVE_COMMIT + ' here (a shallow checkout)'); return; }
    const roles = rolesOf(src);
    for (const c of SETTINGS_COPIES) {
      assert.ok(src.includes(c.section), c.what + ': its section on the settings page');
      for (const re of c.card) assert.match(src, re, c.what + ': ' + re);
      for (const person of c.had) assert.equal(!!c.gate(roles(person)), true, c.what + ': ' + person.role + ' may do it there');
    }
    // and nobody new: signed out and a User change none of it there
    for (const c of SETTINGS_COPIES) {
      assert.equal(!!c.gate(roles(null)), false, c.what + ': not signed out');
      assert.equal(!!c.gate(roles(USER)), false, c.what + ': not a User');
    }
    // the rule of #1259: a Manager of another airport changes nothing here
    assert.equal(roles(MANAGER_AWAY).canChange('YQM'), false);
  });
}

test('the old menu gave those copies to Admins only, from the token; no tab waits on that check now', () => {
  assert.match(lift(MENU, '_menuIsAdmin'), /fidsSignedInRole\(\) === 'admin'/);
  assert.doesNotMatch(MENU_CODE, /_menuSyncAdminTabs|smTabAirport|smUsersMoved|smMediaMoved|smSectionAdmin/);
});

// ── the Users tab: People on the settings page ──────────────────────────────
test('no Users link on a board: People is on the settings page, which the first link of the bar opens', () => {
  for (const src of [HTML, MENU_CODE, BAR_CODE]) assert.doesNotMatch(src, /smUsersMoved|mbarUsersMoved|movedLink|#people/);
  assert.match(BAR, /var SETTINGS_PAGE = 'https:\/\/settings\.orionconnected\.com\/';/);
});

// ── Board, Display and Options: copies of the board ─────────────────────────
test('Board: the display-type pills and the second gate list are gone; Display in the bar has each job, for everyone', () => {
  assert.doesNotMatch(HTML, /id="smDisplay_(main|gate|baggage|traffic)"|id="menuSubScreen"|id="smSubScreenWrap"/);
  assert.doesNotMatch(MENU_CODE, /function menuChangeSubScreen\(|smDisplay_|menuSubScreen/);
  // the visitor Display: the screen type, the gate or belt, Air traffic
  assert.match(BAR, /move\('screenTypeSel', gDisplay\.panel, 'Screen type', true, 'barScreenType'\);/);
  assert.match(BAR, /move\('subScreenSel', gDisplay\.panel, '', true\);/);
  assert.match(BAR, /tb\.className = 'mbar-link ' \+ VISITOR;/);
  assert.match(BAR, /window\.menuChangeDisplay\('traffic'\)/);
  assert.match(lift(MENU, '_menuSyncDisplay'), /var tBtn = document\.getElementById\('mbarTraffic'\);/);
  // the screen type and the gate or belt still switch the board
  assert.match(CORE, /onchange="changeScreenType\(this\.value\)"|getElementById\('screenTypeSel'\)/);
});

test('Display: Font and the Background squares are gone, and so is the Background of Customize; the board follows its TV line', () => {
  assert.doesNotMatch(BAR_CODE, /move\('ctrlBgGroup'|'Font'|cuFontSelect|note\(/);
  for (const f of ['fids.html', 'gids.html', 'bids.html', 'traffic.html']) assert.doesNotMatch(read('fids-current', f), /id="ctrlBgGroup"/, f);
  assert.doesNotMatch(noComments(CORE), /ctrlBgGroup|ctrl-bg-btn|function setGateBgMode\(|fids_gate_bg_mode/);
  assert.doesNotMatch(noComments(read('fids-current', 'css', 'fids.css')), /\.ctrl-bg-(group|btn)/);
  assert.doesNotMatch(HTML, /smBg_(photo|airline|custom)|smBgManage/);
});

test('Options is gone, with Quick theme, Custom colours and its way to the console', () => {
  assert.doesNotMatch(BAR_CODE, /Quick theme|Custom colours|cuThemeSelect|mbar-theme|gOptions|'Options'|custLink/);
  for (const f of ['js/menu.js', 'js/menubar.js', 'js/fids-core.js']) {
    assert.doesNotMatch(noComments(read('fids-current', f)), /openOverlayMenu|smSwitchTab|id="overlayMenu"/, f);
  }
});

// ── the airline logo overrides: kept, read again every 5 minutes ────────────
test('the airline logo overrides are set on the settings page; the gate screens draw them as before', () => {
  for (const fn of ['acLoadOverrideList', 'acPickAirlineOverrideFromLibrary', 'acDeleteAirlineOverride']) {
    assert.equal(MENU.includes('function ' + fn + '('), false, fn + ' is gone from the board');
  }
  assert.doesNotMatch(HTML, /acOverrideList|Airline Logo Overrides/);
  assert.match(SETTINGS_HERE, /\/api\/airline-override\//, 'the settings page reads and writes them');
  assert.match(lift(CORE, 'airlineWatermarkUrl'), /return WATERMARK_OVERRIDE\[code\] \|\| carrierLogoUrl\(code\);/, 'the background: its own art first');
  const gate = lift(CORE, 'uxgGateHtml');
  assert.match(gate, /if \(!_useOverrideFile && _lightLogo\) \{\s*[\s\S]{0,300}r1LogoSrc = /, 'the banner: art made for it replaces the file');
  assert.match(gate, /var r1LogoSrc = _bannerOverrideFile \|\| carrierLogoUrl\(_bannerBrandCode \|\| airlineCode\);/);
  // the rows never read an override: only carrierLogoUrl does, for the gate
  const calls = [...noComments(CORE).matchAll(/getAirlineLogoOverride\(/g)].length;
  assert.equal(calls, 2, 'its definition and the one call in carrierLogoUrl');
});

function overrideLoader(answers) {
  let now = 1e12;
  const asked = [];
  let rebuilt = 0;
  const ctx = {
    Date: { now: () => now }, console: { warn() {} }, CustomEvent: function () {}, window: { dispatchEvent() {} },
    requestGateRebuild: () => { rebuilt++; },
    FIDS_API_BASE: 'https://api.example.test',
    fetch: async (url) => {
      asked.push(url);
      const a = answers.shift();
      if (a instanceof Error) throw a;
      return { ok: a.status === 200, status: a.status, json: async () => a.body };
    }
  };
  vm.createContext(ctx);
  const top = CORE.slice(CORE.indexOf('const _airportConfigCache = {};'), CORE.indexOf("const AIRLINE_OVERRIDE_REREAD_MS = 5 * 60 * 1000;") + 48);
  vm.runInContext(lift(CORE, '_normAirportCode') + '\n' + top + '\n' + lift(CORE, 'getAirlineLogoOverride') + '\n'
    + CORE.slice(CORE.indexOf('async function loadAirlineOverrides('), CORE.indexOf('\n}\n', CORE.indexOf('async function loadAirlineOverrides(')) + 2)
    + ';this.load = loadAirlineOverrides; this.logo = getAirlineLogoOverride; this.cache = _airlineOverrideCache;', ctx);
  return { ctx, asked, tick: (ms) => { now += ms; }, rebuilt: () => rebuilt };
}

test('the overrides are read again every 5 minutes, and a board keeps what it had while it asks or when the answer fails', async () => {
  const ac = (u) => ({ status: 200, body: { overrides: { AC: { url: u } } } });
  const w = overrideLoader([ac('https://media.example.test/one.svg'), ac('https://media.example.test/two.svg'), new Error('offline'), { status: 200, body: { overrides: {} } }]);
  await w.ctx.load('yqm');
  assert.equal(w.ctx.logo('YQM', 'AC'), 'https://media.example.test/one.svg');
  assert.equal(w.rebuilt(), 1, 'nothing to one.svg: the gate is painted again');
  // under 5 minutes: the copy it has, no new read
  w.tick(4 * 60 * 1000);
  assert.equal((await w.ctx.load('YQM')).AC.url, 'https://media.example.test/one.svg');
  assert.equal(w.asked.length, 1);
  assert.equal(w.rebuilt(), 1, 'no read, no paint');
  // 5 minutes on: read again; the old copy is handed back while it asks
  w.tick(60 * 1000);
  const meanwhile = w.ctx.load('YQM');
  assert.equal(w.ctx.logo('YQM', 'AC'), 'https://media.example.test/one.svg', 'the gate keeps its logo while the answer is on its way');
  await meanwhile;
  await new Promise((r) => setImmediate(r));
  assert.equal(w.asked.length, 2);
  assert.equal(w.ctx.logo('YQM', 'AC'), 'https://media.example.test/two.svg', 'a changed override reaches the gate');
  assert.equal(w.rebuilt(), 2, 'one.svg to two.svg: the gate is painted again, so its banner shows it');
  // a failed read keeps what the board had, and waits 5 minutes before the next
  w.tick(5 * 60 * 1000);
  await w.ctx.load('YQM');
  await new Promise((r) => setImmediate(r));
  assert.equal(w.asked.length, 3);
  assert.equal(w.ctx.logo('YQM', 'AC'), 'https://media.example.test/two.svg', 'a failure removes nothing');
  assert.equal(w.rebuilt(), 2, 'a failed read paints nothing');
  await w.ctx.load('YQM');
  assert.equal(w.asked.length, 3, 'no second try at once');
  // an override taken off in the old menu leaves the gate within 5 minutes
  w.tick(5 * 60 * 1000);
  await w.ctx.load('YQM');
  await new Promise((r) => setImmediate(r));
  assert.equal(w.asked.length, 4);
  assert.equal(w.ctx.logo('YQM', 'AC'), null, 'removed: the airline own logo again');
  assert.equal(w.rebuilt(), 3, 'two.svg to none: the gate is painted again');
  assert.ok(w.asked.every((u) => u === 'https://api.example.test/api/airline-override/YQM'), 'our worker only, never a paid route');
});

test('a read that brings the same overrides paints nothing; the old menu emptying the cache first changes nothing of that', async () => {
  const set = (u) => ({ status: 200, body: { overrides: u ? { AC: { url: u } } : {} } });
  const w = overrideLoader([set(''), set('https://media.example.test/one.svg'), set('https://media.example.test/one.svg'), set('https://media.example.test/one.svg'), set('')]);
  // a board whose airport has no override: none at boot, nothing to paint
  await w.ctx.load('YQM');
  assert.equal(w.rebuilt(), 0, 'none to none at boot');
  // an override picked in the old menu (menu.js empties the cache, then reads)
  delete w.ctx.cache.YQM;
  await w.ctx.load('YQM');
  assert.equal(w.rebuilt(), 1, 'picked: the board of the person who picked it is painted again');
  // the same set read again 5 minutes later, twice: no paint
  for (let i = 0; i < 2; i++) {
    w.tick(5 * 60 * 1000);
    await w.ctx.load('YQM');
    await new Promise((r) => setImmediate(r));
  }
  assert.equal(w.asked.length, 4);
  assert.equal(w.rebuilt(), 1, 'an unchanged set never repaints a gate every 5 minutes');
  // the last one removed in the old menu: the cache was emptied, the set drawn was not
  delete w.ctx.cache.YQM;
  await w.ctx.load('YQM');
  assert.equal(w.rebuilt(), 2, 'removed: painted again, back to the airline own logo');
  assert.equal(w.ctx.logo('YQM', 'AC'), null);
});

test('the paint a changed set asks for draws the gate again and reads the override', () => {
  // requestGateRebuild batches the asks; its timer clears the gate key and paints the gate once
  const fire = lift(CORE, '_gateRebuildFire');
  assert.match(fire, /window\._lastGateKey = '';\s*dedicatedRenderKey = '';/);
  assert.match(fire, /screenType === 'gate'[\s\S]{0,80}renderDedicatedScreen\(\);/);
  // the gate band takes its airline logo from carrierLogoUrl when it is built
  assert.match(CORE, /var r1LogoSrc = _bannerOverrideFile \|\| carrierLogoUrl\(_bannerBrandCode \|\| airlineCode\);/);
  // the loader asks for it on a change only, kept apart from the cache the old menu empties
  const load = CORE.slice(CORE.indexOf('async function loadAirlineOverrides('), CORE.indexOf('\n}\n', CORE.indexOf('async function loadAirlineOverrides(')));
  assert.match(load, /const changed = \(_airlineOverrideDrawn\[ap\] \|\| '\{\}'\) !== drawnAs;/);
  assert.match(load, /if \(changed\) \{ try \{ if \(typeof requestGateRebuild === 'function'\) requestGateRebuild\(\); \} catch \(e\) \{\} \}/);
  assert.doesNotMatch(noComments(MENU), /_airlineOverrideDrawn/, 'the old menu never touches what was drawn');
});

test('the boards ask on their 10 s config check, which reads again only once the copy is 5 minutes old', () => {
  // a gate screen only asks: no other screen draws an override
  assert.match(CORE, /window\._fidsCfgPoll = window\._fidsCfgPoll \|\| setInterval\(function \(\) \{[\s\S]{0,120}try \{ if \(_code && screenType === 'gate'\) loadAirlineOverrides\(_code\); \} catch \(eO\) \{\}\s*if \(_code\) refreshAirportConfig\(_code\);[\s\S]{0,40}\}, 10000\);/);
  assert.match(CORE, /const AIRLINE_OVERRIDE_REREAD_MS = 5 \* 60 \* 1000;/);
  // the gate band and the picture behind the gate read the override on each draw
  assert.match(lift(CORE, 'carrierLogoUrl'), /var ov = getAirlineLogoOverride\(apCode, up\);\s*if \(ov\) return ov;/);
});

// ── the airport logo of one browser: read by no board ───────────────────────
test('no board reads the airport logo one browser kept; only the airport record counts', () => {
  for (const [f, src] of [['fids-core.js', CORE], ['traffic.js', TRAFFIC], ['menu.js', MENU], ['menubar.js', BAR]]) {
    assert.doesNotMatch(noComments(src), /fids_airport_logo_/, f + ' names the key only in comments');
  }
  assert.doesNotMatch(noComments(CORE), /_loadAirportLogoForCode/, 'the no-op loader and its call are gone');
  // the helper every band uses, run: a logo kept in this browser is not shown
  const ctx = {
    fidsDeviceValue: () => 'data:image/png;base64,AAAA',
    localStorage: { getItem: () => 'data:image/png;base64,AAAA' },
    getAirportConfig: (ap) => (ap === 'YQM' ? { logo: { url: 'https://media.example.test/yqm.svg' } } : null)
  };
  vm.createContext(ctx);
  vm.runInContext(lift(CORE, '_fidsAirportLogoUrl') + ';this.url = _fidsAirportLogoUrl;', ctx);
  assert.equal(ctx.url('YQM'), 'https://media.example.test/yqm.svg', 'the logo of the airport');
  assert.equal(ctx.url('YHZ'), '', 'none on the record: none, whatever this browser holds');
  // the baggage and traffic bands take the logo the board resolved, nothing else
  assert.match(CORE, /try \{ _lg = window\._fidsResolvedAirportLogo \|\| ''; \} catch \(e\) \{\}/);
  assert.match(TRAFFIC, /try \{ lg = root\._fidsResolvedAirportLogo \|\| ''; \} catch \(e\) \{ lg = ''; \}/);
  // v24285 — and the note to visitors that counted the differences of this browser is gone
  assert.doesNotMatch(MENU_CODE, /_cuDeviceKeys/);
});

// ── the lines that said where a part went: gone with the console ───────────
test('no where-it-went line is left, and no style of the console', () => {
  const CSS = read('fids-current', 'css', 'menu.css');
  assert.doesNotMatch(HTML, /sm-moved|acAirportCode|Current Airport/);
  // the pills and fields of Board keep their tokens; the console, its rail and its lines are gone
  assert.doesNotMatch(CSS, /\.sm-moved|#overlayMenu|#smUsersMoved|#acAirportCode|--console-accent-tx|--console-bg-/);
});

test('the settings page opens on the airport last picked there', (t) => {
  if (!SETTINGS_LIVE) { t.skip('git does not hold ' + LIVE_COMMIT + ' here (a shallow checkout)'); return; }
  assert.match(SETTINGS_LIVE, /el\('header', \{ class: 'top' \},[\s\S]{0,200}finder\(\{\s*id: 'airport'/);
  assert.match(SETTINGS_LIVE, /var kept = String\(root\.localStorage\.getItem\(AIRPORT_KEY\) \|\| ''\);/);
});

test('screen.html sends the installer to Screens on the settings page', () => {
  const page = read('fids-current', 'screen.html');
  assert.match(page, /On the settings page, <strong>settings\.orionconnected\.com<\/strong>, go to\s+<strong>Screens<\/strong>, press <strong>Add a screen<\/strong> and enter this code/);
  assert.doesNotMatch(noHtmlComments(page), /Open the console/);
});
