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
const ROLES = read('fids-current', 'js', 'editor-roles.js');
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

test('the old menu: every copy of the settings page is gone, and a line says where it went', () => {
  for (const c of SETTINGS_COPIES) {
    for (const re of c.gone) assert.doesNotMatch(HTML, re, c.what + ': gone from menu.html');
    for (const s of c.goneJs) assert.equal(MENU_CODE.indexOf(s), -1, c.what + ': ' + s + ' gone from menu.js');
    assert.match(HTML, c.pointer, c.what + ': the line that says where it went');
  }
  // the box of lines at the top of the Airport tab, staff only like the tab
  const tab = HTML.slice(HTML.indexOf('<div id="smTab_airport"'), HTML.indexOf('<div id="smTab_media"'));
  assert.match(tab, /^<div id="smTab_airport" class="sm-tab-content" data-operator>/);
  assert.match(tab, /<div class="sm-label"[^>]*>Moved to the settings page<\/div>\s*<div id="acMoved"/);
  for (const a of tab.matchAll(/<a href="https:\/\/settings\.orionconnected\.com\/[^"]*"([^>]*)>/g)) {
    assert.match(a[1], /target="_blank" rel="noopener noreferrer"/, 'a new tab, no opener');
  }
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

test('the old menu gave those copies to Admins only, from the token', () => {
  const sync = lift(MENU, '_menuSyncAdminTabs');
  assert.match(sync, /\['smTabAirport', 'smMediaMoved', 'smTabMedia', 'smUsersMoved', 'smSectionAdmin'\]/);
  assert.match(lift(MENU, '_menuIsAdmin'), /fidsSignedInRole\(\) === 'admin'/);
  // the airport logo of one browser sat under Logos, a look-adv part of Customize
  assert.match(ROLES, /'look-adv':\s+RANK\.operator/);
});

// ── the Users tab: a link to People ─────────────────────────────────────────
test('Users is a link to People on the settings page, in the rail and in the bar, for Admins', () => {
  assert.match(HTML, /<a class="sm-tab sm-tab-admin" id="smUsersMoved" data-operator href="https:\/\/settings\.orionconnected\.com\/#people" target="_blank" rel="noopener noreferrer"[^>]*style="display:none;[^"]*">Users ↗<\/a>/);
  assert.match(BAR, /\{ title: 'Users',\s+tab: 'mbarUsersMoved', gateBtn: 'smUsersMoved', href: SETTINGS_PAGE \+ '#people' \}/);
  const link = BAR.slice(BAR.indexOf('function movedLink(s) {'), BAR.indexOf('function buildSections() {'));
  assert.match(link, /a\.target = '_blank';\s*a\.rel = 'noopener noreferrer';/);
  assert.doesNotMatch(link, /VISITOR|mbar-visitor/, 'a staff part of the bar');
  assert.match(BAR, /made\[s\.tab\]\.root\.style\.display = 'none'; \/\/ until the gate says visible/, 'hidden until the Admin check shows it');
});

// ── Board, Display and Options: copies of the board ─────────────────────────
test('Board: the display-type pills and the second gate list are gone; Display in the bar has each job, for everyone', () => {
  assert.doesNotMatch(HTML, /id="smDisplay_(main|gate|baggage|traffic)"|id="menuSubScreen"|id="smSubScreenWrap"/);
  assert.doesNotMatch(MENU_CODE, /function menuChangeSubScreen\(|smDisplay_|menuSubScreen/);
  assert.match(HTML, /<div data-operator[^>]*>Screen type, gate or carousel, and Air traffic: <b>Display<\/b>, in the bar\.<\/div>/);
  // the visitor Display: the screen type, the gate or belt, Air traffic
  assert.match(BAR, /move\('screenTypeSel', gDisplay\.panel, 'Screen type', true, 'barScreenType'\);/);
  assert.match(BAR, /move\('subScreenSel', gDisplay\.panel, '', true\);/);
  assert.match(BAR, /tb\.className = 'mbar-link ' \+ VISITOR;/);
  assert.match(BAR, /window\.menuChangeDisplay\('traffic'\)/);
  assert.match(lift(MENU, '_menuSyncDisplay'), /var tBtn = document\.getElementById\('mbarTraffic'\);/);
  // the screen type and the gate or belt still switch the board
  assert.match(CORE, /onchange="changeScreenType\(this\.value\)"|getElementById\('screenTypeSel'\)/);
});

test('Display: Font and the Background squares are gone; Customize has the second for Managers and Admins, the settings page the first', () => {
  assert.doesNotMatch(BAR_CODE, /move\('ctrlBgGroup'|'Font'|cuFontSelect/);
  // v24260 — the font left Customize too (tests/old-customize-look-moves.test.js)
  assert.match(BAR, /note\(gDisplay\.panel, 'Font: the ', ' \(Look\)\. Background: Customize \(Managers and Admins\)\.'\);/);
  for (const f of ['fids.html', 'gids.html', 'bids.html', 'traffic.html']) assert.doesNotMatch(read('fids-current', f), /id="ctrlBgGroup"/, f);
  assert.doesNotMatch(noComments(CORE), /ctrlBgGroup|ctrl-bg-btn/);
  assert.doesNotMatch(noComments(read('fids-current', 'css', 'fids.css')), /\.ctrl-bg-(group|btn)/);
  // Customize keeps Background in display-opts, Manager and up; the squares of
  // the bar did nothing for anyone else (setGateBgMode returns unless fidsCanEdit)
  const section = (id) => {
    const at = HTML.indexOf('id="' + id + '"');
    assert.ok(at > 0, id);
    const label = HTML.lastIndexOf('<div class="sm-label" data-sec="', at);
    return /data-sec="([a-z-]+)"/.exec(HTML.slice(label, label + 60))[1];
  };
  for (const id of ['smBg_photo', 'smBg_airline', 'smBg_custom', 'smBgManage']) assert.equal(section(id), 'display-opts', id);
  assert.match(ROLES, /'display-opts':\s+RANK\.operator/);
  assert.match(lift(CORE, 'setGateBgMode'), /if \(!fidsCanEdit\(\)\) return;/);
});

test('Options: Quick theme and Custom colours are gone, and a line says where the theme is; a narrow screen keeps its way to the console', () => {
  assert.doesNotMatch(BAR_CODE, /Quick theme|Custom colours|cuThemeSelect|mbar-theme/);
  assert.match(BAR, /note\(gOptions\.panel, 'Theme: the ', ' \(Look\)\.'\);/);
  // at 700 px and under no staff section is in the bar: the Customize link of
  // Options opens the console there, and steps aside where Customize is built
  assert.match(BAR, /var custLink = link\(gOptions\.panel, 'Customize', function \(\) \{/);
  assert.match(BAR, /window\.openOverlayMenu\(\);\s*if \(typeof window\.smSwitchTab === 'function'\) \{ try \{ window\.smSwitchTab\('customize'\); \}/);
  assert.match(BAR, /if \(made\['smTab_customize'\]\) custLink\.style\.display = 'none';/);
  // and it is the one way: nothing else opens the console on a phone
  const opens = [];
  for (const f of ['js/menu.js', 'js/menubar.js', 'js/fids-core.js']) {
    for (const m of noComments(read('fids-current', f)).matchAll(/openOverlayMenu\(\)/g)) opens.push(f + '@' + m.index);
  }
  assert.ok(opens.some((x) => x.startsWith('js/menubar.js')), 'the bar opens it');
});

// ── the airline logo overrides: kept, read again every 5 minutes ────────────
test('the airline logo overrides stay in the Airport tab, labelled gate screens only', () => {
  const tab = HTML.slice(HTML.indexOf('<div id="smTab_airport"'), HTML.indexOf('<div id="smTab_media"'));
  assert.match(tab, /Airline Logo Overrides <span[^>]*>\(gate screens only\)<\/span>/);
  assert.match(tab, /The departures, arrivals and baggage rows keep the airline's own logo\. Gate screens take a change within 5 minutes\./);
  // it says where an override shows, and that art made for an airline comes first, as the gate does
  assert.match(tab, /on its gate screens, where they draw its ordinary logo file: the banner of an airline with no banner art of its own, and the picture behind the gate \(Background, Airline\)\. Art made for an airline's banner or background stays\./);
  assert.match(lift(CORE, 'airlineWatermarkUrl'), /return WATERMARK_OVERRIDE\[code\] \|\| carrierLogoUrl\(code\);/, 'the background: its own art first');
  const gate = lift(CORE, 'uxgGateHtml');
  assert.match(gate, /if \(!_useOverrideFile && _lightLogo\) \{\s*[\s\S]{0,300}r1LogoSrc = /, 'the banner: art made for it replaces the file');
  assert.match(gate, /var r1LogoSrc = _bannerOverrideFile \|\| carrierLogoUrl\(_bannerBrandCode \|\| airlineCode\);/);
  assert.match(tab, /onclick="acPickAirlineOverrideFromLibrary\(\)"/);
  assert.match(tab, /id="acOverrideList"/);
  for (const fn of ['acLoadOverrideList', 'acPickAirlineOverrideFromLibrary', 'acHandleAirlineLogoFile', 'acDeleteAirlineOverride']) {
    assert.ok(MENU.includes('function ' + fn + '('), fn + ' stays');
  }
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
  // the note to visitors no longer counts it as a difference of this browser
  assert.doesNotMatch(noComments(lift(MENU, '_cuDeviceKeys')), /airport logo|fids_airport_logo_/);
});

// ── the lines that say where a part went: legible in either console ────────
test('the where-it-went lines and the overrides note take the console colours, so they read in the light console of a phone', () => {
  const CSS = read('fids-current', 'css', 'menu.css');
  const lines = [
    ['Board', /<div data-operator class="sm-moved" style="([^"]*)">Screen type, gate or carousel, and Air traffic:/],
    ['Theme', /<div class="sm-moved" style="([^"]*)">The theme, your own colours and the colour sets: the <a ([^>]*)>settings page<\/a>/],
    ['Font', /<div class="sm-moved" style="([^"]*)">The font of every screen of the airport: the <a ([^>]*)>settings page<\/a>/],
    ['Row size', /<div class="sm-moved" style="([^"]*)">The departures and arrivals boards: the <a ([^>]*)>settings page<\/a>/],
    ['Logos', /<div class="sm-moved" style="([^"]*)">The airport logo: the <a ([^>]*)>settings page<\/a>/],
    ['Airport tab', /<div id="acMoved" class="sm-field sm-moved" style="([^"]*)">/],
    ['Overrides note', /<div class="sm-moved" style="([^"]*)">\s*Override an airline's logo only at this airport/]
  ];
  for (const [what, re] of lines) {
    const m = HTML.match(re);
    assert.ok(m, what + ': the line carries sm-moved');
    assert.doesNotMatch(m[1], /(^|;)\s*color:/, what + ': no colour of its own');
    if (m[2]) assert.doesNotMatch(m[2], /style=/, what + ': its link has no colour of its own');
  }
  const box = HTML.slice(HTML.indexOf('<div id="acMoved"'), HTML.indexOf('</div>\n', HTML.indexOf('who can sign in, and what they may do.</div>') + 10));
  assert.doesNotMatch(box, /style="color:/, 'no link of the box carries its own colour');
  // the bar dropdown (dark) keeps its grey and amber; the console takes its tokens
  assert.match(CSS, /\.sm-moved \{ color: #9ca3af; \}\s*\.sm-moved a \{ color: #f0b429; \}\s*#overlayMenu \.sm-moved \{ color: var\(--console-text-3\); \}\s*#overlayMenu \.sm-moved a \{ color: var\(--console-accent-tx\); \}/);
  // measured on the light console tokens (the first block of menu.css is light)
  const tok = (name) => CSS.match(new RegExp('--' + name + ':\\s+(#[0-9a-f]{6});'))[1];
  const lum = (h) => { const c = h.slice(1).match(/../g).map((x) => parseInt(x, 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4))); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  // and the line under Current Airport, in the same Airport tab
  assert.match(HTML, /<div class="sm-moved" style="font-size:11px;margin-top:4px;">Switch airport with Picker,/);
  // the airport code under Current Airport: white in the bar, the console ink in the console
  assert.match(HTML, /<span id="acAirportCode" style="font-size:18px;font-weight:600;letter-spacing:1px;">/);
  assert.match(CSS, /#acAirportCode \{ color: #fff; \}\s*#overlayMenu #acAirportCode \{ color: var\(--console-text\); \}/);
  for (const bg of [tok('console-bg-1'), tok('console-bg-2')]) {
    assert.ok(ratio(tok('console-text-3'), bg) >= 4.2, 'the words on ' + bg + ': ' + ratio(tok('console-text-3'), bg).toFixed(2));
    assert.ok(ratio(tok('console-accent-tx'), bg) >= 4.2, 'the links on ' + bg + ': ' + ratio(tok('console-accent-tx'), bg).toFixed(2));
    assert.ok(ratio('#9ca3af', bg) < 2.5 && ratio('#f0b429', bg) < 2, 'what they had: about 2:1 and under');
  }
});

test('the Airport tab says to pick the airport on the settings page, which opens on the one last picked there', () => {
  const box = HTML.slice(HTML.indexOf('<div id="acMoved"'), HTML.indexOf('<div class="sm-label">Current Airport</div>'));
  assert.match(box, /<div>On the settings page, pick the airport at the top first\.<\/div>/);
  // the live settings page: the airport finder is the first thing of its top bar, and it opens on the one kept
  if (SETTINGS_LIVE) {
    assert.match(SETTINGS_LIVE, /el\('header', \{ class: 'top' \},[\s\S]{0,200}finder\(\{\s*id: 'airport'/);
    assert.match(SETTINGS_LIVE, /var kept = String\(root\.localStorage\.getItem\(AIRPORT_KEY\) \|\| ''\);/);
  }
});

test('the Users link of the rail has its own icon, not a blank square', () => {
  const CSS = read('fids-current', 'css', 'menu.css');
  const rule = CSS.slice(CSS.indexOf('#smUsersMoved::before {'), CSS.indexOf('}', CSS.indexOf('#smUsersMoved::before {')));
  assert.match(rule, /-webkit-mask-image: url\("data:image\/svg\+xml;utf8,<svg [^"]+<\/svg>"\);\s*mask-image: url\("data:image\/svg\+xml;utf8,<svg [^"]+<\/svg>"\);/);
  assert.match(HTML, /<a class="sm-tab sm-tab-admin" id="smUsersMoved"/, 'it is a .sm-tab, whose ::before draws the icon');
});

test('screen.html sends the installer to Screens on the settings page', () => {
  const page = read('fids-current', 'screen.html');
  assert.match(page, /On the settings page, <strong>settings\.orionconnected\.com<\/strong>, go to\s+<strong>Screens<\/strong>, press <strong>Add a screen<\/strong> and enter this code/);
  assert.doesNotMatch(noHtmlComments(page), /Open the console/);
});
