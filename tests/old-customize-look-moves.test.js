'use strict';
// ═══════════════════════════════════════════════════════════════════════════
// v24260 — THE LOOK LEAVES THE OLD CUSTOMIZE PANEL.
//
// Customize (menu.html, menu.js) held copies of the Look of the settings page:
// Theme, the Custom Colors editor with its sets, Font, Publish this look, the
// row size of the departures and arrivals, Weather icons and Bottom of the
// board. These checks pin:
//   1. for each copy: it is gone, a plain line with a link says where it is,
//      and the settings page has the same choices, for the same people. That
//      page does not go online on merge, so it is checked in this tree and in
//      the copy that is online (51885aa7) when git holds it;
//   2. what one browser kept of those looks is drawn by no board, so no screen
//      is stuck on a look the menu can no longer change. It stays stored;
//   3. the colour sets only a browser holds are offered to the airport, with
//      one press each, to the people who may change that airport, and can be
//      taken out of the browser;
//   4. what stays in Customize works: the logo position, and the row size of a
//      baggage screen on that screen alone.
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');
const A = require('../scripts/logo-aspect/aspect.js');

const ROOT = path.resolve(__dirname, '..');
const FC = path.join(ROOT, 'fids-current');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const MENU = read('fids-current', 'js', 'menu.js');
const CORE = read('fids-current', 'js', 'fids-core.js');
const ROLES = read('fids-current', 'js', 'editor-roles.js');
const WORKER = read('workers', 'fids-proxy.js');
const PAGE_HERE = read('settings-site', 'public', 'settings.js');
const ONLINE = '51885aa7';
const PAGE_ONLINE = (() => {
  try {
    return execFileSync('git', ['show', ONLINE + ':settings-site/public/settings.js'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 26 });
  } catch (e) { return null; }
})();

// HTML comments are stripped until none is left (a marker split around a
// comment cannot survive one pass), then script comments.
const noHtmlComments = (s) => { let prev; do { prev = s; s = s.replace(/<!--[\s\S]*?-->/g, ''); } while (s !== prev); return s; };
const noComments = (src) => noHtmlComments(src).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"\\])\/\/.*$/gm, '$1');
const HTML = noHtmlComments(read('fids-current', 'menu.html'));
const CODE = noComments(MENU);

/** A function of a source by its name, matched brace for brace past strings and comments. */
function lift(src, name) {
  const at = src.indexOf('function ' + name + '(');
  assert.ok(at >= 0, name);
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

// ── 1. each copy, and its place on the settings page ──────────────────────

const ADMIN = { role: 'admin', name: 'a', airports: [] };
const MANAGER_HERE = { role: 'operator', name: 'm', airports: ['YQM'] };
const MANAGER_AWAY = { role: 'operator', name: 'h', airports: ['YHZ'] };
const USER = { role: 'viewer', name: 'u', airports: ['YQM'] };

/** Who may change the look of Moncton on a settings page: its own helpers, run. */
function mayChange(page, person) {
  const ctx = { state: { airport: 'YQM', session: person ? { user: person } : null } };
  vm.createContext(ctx);
  vm.runInContext(['codesOf', 'isAdmin', 'isManager', 'myAirports', 'canChange', 'canHere'].map((n) => lift(page, n)).join('\n') + ';this.may = canHere();', ctx);
  return ctx.may;
}
/** The stored words a list of the settings page offers. */
function offered(page, list) {
  const at = page.indexOf('  var ' + list + ' = [');
  assert.ok(at > 0, list);
  return [...page.slice(at, page.indexOf('\n  ];', at)).matchAll(/\{ value: '([^']*)'/g)].map((m) => m[1]);
}
const SITE = 'https:\\/\\/settings\\.orionconnected\\.com\\/#look" target="_blank" rel="noopener noreferrer"';
const line = (before, after) => new RegExp('class="sm-moved"[^>]*>' + before + '<a href="' + SITE + '>settings page<\\/a>' + after);

const COPIES = [
  {
    what: 'Theme', field: 'theme',
    html: /cuThemeSelect|cuThemeChanged/, js: ['cuThemeSelect', 'cuThemeChanged', '_cuApplyThemeLive', 'cuPublishLook'],
    said: line('The theme, your own colours and the colour sets: the ', ' \\(Look, Colours\\), for every screen of the airport\\.'),
    // the old select: the airport default (Teal), Teal, Deep teal, Mist, the own colours
    values: (page) => assert.deepEqual(offered(page, 'THEMES'), ['tus-teal', 'tus-teal-deep', 'mist', 'custom']),
    card: [/saveLook\('colours', \['theme', 'customColors', 'rowPalette'\], TABLE_BOARDS, body\)/]
  },
  {
    what: 'the Custom Colors editor', field: 'customColors',
    html: /cuCol[A-Z]|cuCustomPanel|type="color"/, js: ['cuColHdrText', '_cuReadColorsFromEditor', '_cuContrastAudit'],
    said: line('The theme, your own colours and the colour sets: the ', ' \\(Look, Colours\\)'),
    values: (page) => {
      const at = page.indexOf('  var COLOUR_PARTS = [');
      assert.deepEqual([...page.slice(at, page.indexOf('\n  ];', at)).matchAll(/key: '(\w+)'/g)].map((m) => m[1]).sort(), ['bg', 'hdrText', 'rowEven', 'rowOdd', 'text'], 'the five colours the old editor had');
    },
    card: [/type: 'color', id: id, value: colours\[part\.key\], disabled: !admin/]
  },
  {
    what: 'Save as preset and Delete preset', field: 'presets',
    html: /cuPresetName|cuSavePreset|cuDeletePreset|sm-color-row/, js: ['cuSavePreset', 'cuDeletePreset', '_cuPresetsPush', '_cuPresetsPull', 'smActivatePreset', '_cuMergePresets'],
    said: line('The theme, your own colours and the colour sets: the ', ' \\(Look, Colours\\)'),
    values: () => {},
    card: [/button\('Keep these as a set', \{ id: 'keep-set'/, /admin \? button\('Remove a set', \{ id: 'remove-sets'/, /body: \{ presets: edit\(Array\.isArray\(cfg\.presets\) \? cfg\.presets : \[\]\) \}/]
  },
  {
    what: 'Font', field: 'font',
    html: /cuFontSelect|Custom fonts/, js: ['cuFontSelect', '_cuApplyFont', '_cuFontOffered'],
    said: line('The font of every screen of the airport: the ', ' \\(Look, Font\\)\\. One font for many airports at once is there too, for Admins\\.'),
    values: (page) => {
      const keys = [.../const BULK_FONT_KEYS = new Set\(\[([\s\S]*?)\]\);/.exec(WORKER)[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
      const at = page.indexOf('  var FONTS = [');
      assert.deepEqual([...page.slice(at, page.indexOf('\n  ];', at)).matchAll(/\{ value: '([^']+)'/g)].map((m) => m[1]).sort(), keys.sort(), 'every approved font');
    },
    card: [/fontMenu\('font', font, !canHere\(\), function \(v\) \{ pickLook\('font', v, 'font'\); \}\)/]
  },
  {
    what: 'the row size of the departures and arrivals', field: 'logoSize',
    html: /Row size <span/, js: ['_cuFormSize', '_cuSizePush'],
    said: line('The departures and arrivals boards: the ', ' \\(Look, Row size\\), for every screen of the airport\\.'),
    values: (page) => assert.deepEqual(offered(page, 'ROW_SIZES'), ['small', 'medium', 'large']),
    card: [/simpleCard\(\{ key: 'size', title: 'Row size', boards: 'departures and arrivals', field: 'logoSize', options: ROW_SIZES/]
  },
  {
    what: 'Weather icons', field: 'wxIcons',
    html: /cuWxIcons/, js: ['cuWxIcons', 'wxDropped'],
    said: line('Flight numbers, the airline column, the weather column, the weather icons and the bottom of the board: the ', ''),
    values: (page) => assert.deepEqual(offered(page, 'WEATHER_ICONS'), ['', 'classic', 'colour', 'solid']),
    card: [/key: 'icons', title: 'Weather icons', boards: 'gate screens, departures and arrivals', field: 'wxIcons', options: WEATHER_ICONS/]
  },
  {
    what: 'Bottom of the board', field: 'floor',
    html: /cuFloor/, js: ['cuFloor', 'floorDropped'],
    said: line('Flight numbers, the airline column, the weather column, the weather icons and the bottom of the board: the ', ''),
    values: (page) => assert.deepEqual(offered(page, 'FLOORS'), ['', 'classic']),
    card: [/simpleCard\(\{ key: 'floor', title: 'Bottom of the board', boards: 'departures and arrivals', field: 'floor', options: FLOORS/]
  }
];

test('each copy is gone from Customize, and one line with a link says where it is', () => {
  for (const c of COPIES) {
    assert.doesNotMatch(HTML, c.html, c.what + ' is gone from menu.html');
    for (const name of c.js) assert.ok(!CODE.includes(name), c.what + ': ' + name + ' is gone from menu.js');
    assert.match(HTML, c.said, c.what + ': where it went');
  }
  // Publish this look: nothing kept in a browser shows any more, so nothing is left to publish
  assert.doesNotMatch(HTML + CODE, /cuPublishLook|Publish this look/);
  // and nothing on a board page calls what is gone
  for (const f of ['js/fids-core.js', 'js/fids-v2.js', 'js/menubar.js', 'js/editor-roles.js', 'js/ui-options.js', 'js/gids-layout.js', 'fids.html', 'gids.html', 'bids.html', 'traffic.html']) {
    assert.doesNotMatch(noComments(read('fids-current', f)), /cuApplyAndSave|cuPublishLook|cuThemeChanged|cuThemeSelect|cuFontSelect|cuWxIcons|cuFloor|_cuPresets|cuSavePreset|smActivatePreset/, f);
  }
});

for (const [name, page] of [['this tree', PAGE_HERE], ['the page that is online', PAGE_ONLINE]]) {
  test('the settings page has every copy, with the same choices, for the same people: ' + name, { skip: page ? false : 'git does not hold ' + ONLINE }, () => {
    for (const c of COPIES) {
      c.values(page);
      for (const re of c.card) assert.match(page, re, c.what);
    }
    assert.match(page, /\{ id: 'look', label: 'Look'/, 'the Look section the links open');
    // the old panel saved for the airport for an Admin and for a Manager of it
    assert.equal(mayChange(page, ADMIN), true);
    assert.equal(mayChange(page, MANAGER_HERE), true);
    for (const p of [MANAGER_AWAY, USER, null]) assert.equal(mayChange(page, p), false, 'looks only');
  });
}

test('the worker keeps every one of those fields, and takes them from an Admin or a Manager of the airport', () => {
  const at = WORKER.indexOf('async function handlePutAirport(');
  const fn = WORKER.slice(at, WORKER.indexOf('\n}\n', at));
  for (const c of COPIES) assert.match(fn, new RegExp('"' + c.field + '"'), c.field);
  assert.match(fn, /canChangeAirport\(/);
  const ctx = { __name() {} };
  vm.createContext(ctx);
  vm.runInContext(/const AIRPORT_CODE_RE = [^\n]+/.exec(WORKER)[0] + ['isAdmin', 'normIata', 'canChangeAirport'].map((n) => lift(WORKER, n)).join('\n') + ';this.may = canChangeAirport;', ctx);
  assert.equal(!!ctx.may(ADMIN, 'YQM'), true);
  assert.equal(!!ctx.may(MANAGER_HERE, 'YQM'), true);
  assert.equal(!!ctx.may(MANAGER_AWAY, 'YQM'), false);
  assert.equal(!!ctx.may(USER, 'YQM'), false);
});

// ── 2. a look one browser kept is drawn nowhere ───────────────────────────

const token = (role, airports) => {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  return b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ sub: 'staff', role, airports: airports || [], iat: now, exp: now + 3600 }) + '.sig';
};
// a stand-in that swallows every read, write and call (as the board loader does)
const nothing = () => new Proxy(function () {}, {
  get(t, k) {
    if (k === Symbol.toPrimitive || k === 'toString' || k === 'valueOf') return () => '';
    if (k === Symbol.iterator) return function* () {};
    if (k === 'then') return undefined;
    if (k === 'length') return 0;
    return nothing();
  },
  set() { return true; }, apply() { return nothing(); }, construct() { return nothing(); }, has() { return true; }
});
// What a browser may still hold: the whole old look, newer than the airport,
// its sets, and the fonts and colours of the menus before that one.
const COLOURS = { accent: '#111111', hdr: '#222222', hdrText: '#333333', bg: '#444444', rowOdd: '#555555', rowEven: '#666666', text: '#777777' };
const OLD = {
  theme: 'custom', themePresetId: 'p_1', customColors: COLOURS, font: 'possibility', logoSize: 'large', wxIcons: 'classic', floor: 'classic',
  hideAirlinePrefix: true, hideWeather: true, airlineStyle: 'emblem', displayMode: 'light', savedAt: Date.now() + 1e9
};
/** The font changeFont draws for a name, by its own first line: one it does not know, or none, is the board default. */
const drawnFont = new Function('f', 'FIDS_FONT_STACKS', /var FIDS_SERVED_FONT = .+;/.exec(CORE)[0] + /function changeFont\(f\) \{\n(.+;)\n/.exec(CORE)[1] + ' return f;');
/** The board (fids-core.js) with one airport record and one browser: what it stamps on the page. */
function stamped({ cfg, store, role, page }) {
  const B = A.loadBoard(FC);
  const out = { html: {}, vars: {}, data: page ? { page } : {}, changed: [] };
  const style = { setProperty: (k, v) => { out.vars[k] = v; }, removeProperty: (k) => { delete out.vars[k]; }, getPropertyValue: (k) => out.vars[k] || '' };
  const body = new Proxy({ dataset: out.data, style, setAttribute: (k, v) => { out.html['body ' + k] = v; }, removeAttribute: (k) => { delete out.html['body ' + k]; } },
    { get: (o, k) => (k in o ? o[k] : nothing()), set: (o, k, v) => { o[k] = v; return true; } });
  const root = new Proxy({ style, setAttribute: (k, v) => { out.html[k] = v; }, removeAttribute: (k) => { delete out.html[k]; }, getAttribute: (k) => (k in out.html ? out.html[k] : null) },
    { get: (o, k) => (k in o ? o[k] : nothing()), set: () => true });
  B.document = new Proxy(nothing(), { get: (t, k) => (k === 'body' ? body : k === 'documentElement' ? root : k === 'getElementById' ? () => null : nothing()) });
  B.getAirportConfig = () => cfg;
  B._airportConfigCache = { YQM: cfg };
  B.changeFont = (f) => out.changed.push(drawnFont(f, B.FIDS_FONT_STACKS));
  for (const [k, v] of Object.entries(store || {})) B.localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
  if (role) { B.localStorage.setItem('fids_token', token(role, ['YQM'])); assert.equal(B.fidsSignedIn(), true); }
  B.applyAirportConfigToBoard('YQM');
  out.kept = JSON.parse(B.localStorage.getItem('fids_customize_YQM') || 'null');
  out.store = {};
  for (const k of Object.keys(store || {})) if (B.localStorage.getItem(k) !== null) out.store[k] = B.localStorage.getItem(k);
  return out;
}
const HELD = { fids_customize_YQM: OLD, fids_font_choice: 'Possibility', fids_font: 'possibility', fids_active_preset: 'p_1', fids_presets: [{ id: 'p_1', name: 'x', colors: COLOURS }], fids_user_presets: [{ id: 'p_2', name: 'y', bg: '#444444' }] };
const RECORDS = {
  'an airport with a look of its own': { theme: 'mist', font: 'ac-nord-display-bold', logoSize: 'medium', wxIcons: 'solid', floor: '', updatedAt: 1000 },
  'an airport with its own colours': { theme: 'custom', customColors: { accent: '#0a0a0a', hdr: '#0b0b0b', hdrText: '#fafafa', bg: '#0c0c0c', rowOdd: '#101010', rowEven: '#202020', text: '#f0f0f0' }, updatedAt: 1000 },
  'an airport that chose nothing': { updatedAt: 1000 }
};

test('a board draws the look of the airport, whatever this browser kept, signed in or out, on every kind of screen', () => {
  for (const page of ['', 'gids', 'bids', 'traffic']) {
    for (const [what, cfg] of Object.entries(RECORDS)) {
      for (const role of [null, 'viewer', 'operator', 'admin']) {
        // a baggage screen keeps the row size picked on it (part 4)
        const store = page === 'bids' ? Object.assign({}, HELD, { fids_customize_YQM: Object.assign({}, OLD, { logoSize: undefined }) }) : HELD;
        const clean = stamped({ cfg, role, page }), held = stamped({ cfg, role, page, store });
        const said = [page || 'fids', what, role || 'signed out'].join(', ');
        for (const k of ['html', 'vars', 'data', 'changed']) assert.deepEqual(held[k], clean[k], said + ': ' + k);
        assert.deepEqual(held.kept.customColors, COLOURS, said + ': nothing this browser holds is thrown away');
      }
    }
  }
});

test('and the airport look is what it draws', () => {
  const own = stamped({ cfg: RECORDS['an airport with a look of its own'], role: 'admin', store: HELD });
  assert.equal(own.data.fidsTheme, 'mist');
  assert.equal(own.data.fidsFont, 'ac-nord-display-bold');
  assert.equal(own.data.fidsLogoSize, 'medium');
  assert.equal(own.html['data-fids-wx-icons'], 'solid');
  assert.equal(own.html['data-fids-floor-pref'], 'earth');
  const cols = stamped({ cfg: RECORDS['an airport with its own colours'], role: 'operator', store: HELD });
  assert.ok(Object.values(cols.vars).includes('#202020') && !Object.values(cols.vars).includes('#666666'), 'the rows of the airport, not the ones kept here');
  const none = stamped({ cfg: RECORDS['an airport that chose nothing'], role: 'admin', store: HELD });
  assert.deepEqual(none.changed, ['Bricolage Grotesque'], 'the board default, not the old pick of the font list');
  // no board file reads the stores of the older menus; menu.js reads the sets to offer them
  for (const f of ['js/fids-core.js', 'js/fids-v2.js', 'js/menubar.js', 'js/ui-options.js']) {
    assert.doesNotMatch(noComments(read('fids-current', f)), /fids_font_choice|['"]fids_font['"]|fids_active_preset|fids_presets|fids_user_presets/, f);
  }
});

// ── 3. the colour sets only a browser holds ───────────────────────────────

const SETS = ['_cuSetColours', '_cuSetName', '_cuKeptSets', '_cuPaintKeptSets', 'cuAddKeptSet', 'cuDropKeptSet'];
function setsPage({ cfg = {}, store = {}, may = true, signed = true, answer, sure } = {}) {
  const make = (tag) => ({
    tag, style: {}, children: [], _t: '', disabled: false,
    appendChild(c) { this.children.push(c); return c; },
    set textContent(v) { this._t = String(v); this.children = []; },
    get textContent() { return this._t + this.children.map((c) => c.textContent).join(''); },
    querySelector() { return null; },
    all(t) { return this.children.flatMap((c) => (c.tag === t ? [c] : []).concat(c.all(t))); }
  });
  const host = make('div'), calls = [], asked = [];
  const ctx = {
    document: { getElementById: (id) => (id === 'cuKeptSets' ? host : null), createElement: make },
    localStorage: { getItem: (k) => (k in store ? JSON.stringify(store[k]) : null), setItem(k, v) { if (sure === undefined) throw new Error('nothing is written to this browser'); store[k] = JSON.parse(v); } },
    confirm: (q) => { asked.push(q); return sure === true; },
    _acCurrentCode: () => 'YQM', _acGetToken: () => (signed ? 'tok' : null), _menuMayPublish: () => may,
    _airportConfigCache: { YQM: cfg }, getAirportConfig: () => cfg,
    _AC_WORKER_URL: 'https://worker.test', Promise, Object, JSON,
    fetch: (u, o) => { calls.push({ read: u, cache: o.cache }); return Promise.resolve(answer ? answer.read : { ok: true, status: 200, json: () => Promise.resolve(cfg) }); },
    _acFetch: (u, o) => {
      calls.push({ send: u, method: o.method, body: JSON.parse(o.body) });
      if (answer && answer.send) return Promise.resolve(answer.send);
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ config: JSON.parse(o.body) }) });
    },
    refreshAirportConfig: (c) => { calls.push({ again: c }); return Promise.resolve(); }
  };
  vm.createContext(ctx);
  vm.runInContext('var _cuKeptSaid = null, _cuKeptBusy = false;' + SETS.map((n) => lift(MENU, n)).join('\n') + ';this.sets = _cuKeptSets; this.paint = _cuPaintKeptSets; this.add = cuAddKeptSet; this.drop = cuDropKeptSet;', ctx);
  return { ctx, host, calls, asked, store, names: () => JSON.parse(JSON.stringify(ctx.sets('YQM'))).map((p) => p.name) };
}
const NIGHT = { id: 'p_9_a', name: 'Night', colors: COLOURS, savedAt: 9 };

test('a set only this browser has is listed once; one the airport has, or a repeat of it, is not', () => {
  const store = { fids_presets: [NIGHT, { id: 'p_8', name: 'Summer', colors: { bg: '#101010', text: '#ffffff' } }], fids_user_presets: [{ id: 'u1', name: 'Old grid', accent: '#eab308', bg: '#202020', text: '#eeeeee' }] };
  assert.deepEqual(setsPage({ store }).names(), ['Night', 'Summer', 'Old grid']);
  assert.deepEqual(setsPage({ store, cfg: { presets: [NIGHT] } }).names(), ['Summer', 'Old grid'], 'by its id');
  assert.deepEqual(setsPage({ store, cfg: { presets: [Object.assign({}, NIGHT, { id: 'p_other' })] } }).names(), ['Summer', 'Old grid'], 'by its name and colours');
  // the own colours of one screen, when no set and not the airport has them
  const mine = { fids_customize_YQM: { theme: 'custom', customColors: COLOURS } };
  assert.deepEqual(setsPage({ store: mine }).names(), ['Colours of one screen']);
  assert.deepEqual(setsPage({ store: mine, cfg: { customColors: COLOURS } }).names(), [], 'the airport paints them already');
  assert.deepEqual(setsPage({ store: Object.assign({ fids_presets: [NIGHT] }, mine) }).names(), ['Night'], 'a set has them');
  // an airport not read yet offers nothing; one with no record offers all
  const waits = setsPage({ store, cfg: null });
  waits.ctx._airportConfigCache = {};
  assert.deepEqual(waits.names(), []);
  assert.deepEqual(setsPage({ store, cfg: null }).names(), ['Night', 'Summer', 'Old grid'], 'null in the cache: the worker said there is none');
  assert.deepEqual(setsPage({ store: { fids_presets: 'junk', fids_user_presets: [null, {}, 7] } }).names(), [], 'junk is no set');
});

test('the list shows to whoever may change the airport, and to nobody else', () => {
  const store = { fids_presets: [NIGHT] };
  const shows = (o) => { const p = setsPage(Object.assign({ store }, o)); p.ctx.paint(); return p.host.style.display === '' ? p.host.textContent : ''; };
  assert.equal(shows({}), 'This browser holds one colour set that is not in the list of YQM.NightAdd to YQMRemove');
  assert.match(shows({ store: { fids_presets: [NIGHT, { id: 'p_8', name: 'Summer', colors: { bg: '#101010', text: '#ffffff' } }] } }), /^This browser holds 2 colour sets that are not in the list of YQM\./);
  assert.equal(shows({ may: false }), '', 'a User, or a Manager of another airport');
  assert.equal(shows({ signed: false }), '', 'signed out');
  assert.equal(shows({ store: {} }), '', 'nothing to offer: nothing shown');
  // _menuMayPublish is the rule of the worker: an Admin, or a Manager of that airport
  const may = (role, mine) => vm.runInNewContext(lift(MENU, '_menuMayPublish') + ';_menuMayPublish("YQM");',
    { _menuIsAdmin: () => role === 'admin', fidsSignedInRole: () => role, fidsCanChangeAirport: (c) => role === 'admin' || (role === 'operator' && mine.includes(c)) });
  assert.deepEqual([may('admin', []), may('operator', ['YQM']), may('operator', ['YHZ']), may('viewer', ['YQM'])], [true, true, false, false]);
  assert.match(HTML, /<div id="cuKeptSets" data-sec="look-adv" style="display:none;/);
  assert.match(ROLES, /'look-adv':\s+RANK\.operator/);
  // Remove takes the ink of the words beside it, so it reads on the bar and in either console
  const p = setsPage({ store });
  p.ctx.paint();
  const [add, drop] = p.host.all('button');
  assert.deepEqual([add.textContent, drop.textContent, drop.title], ['Add to YQM', 'Remove', 'From this browser only']);
  assert.match(drop.style.cssText, /color:inherit/);
});

test('one press adds the set to the sets of the airport as they are now, and changes nothing else', async () => {
  const there = { id: 'p_1', name: 'Day', colors: COLOURS, savedAt: 1 };
  const p = setsPage({ store: { fids_presets: [NIGHT, { id: 'p_8', name: 'Summer', colors: COLOURS }] }, cfg: { theme: 'mist', presets: [there] } });
  p.ctx.paint();
  assert.equal(p.calls.length, 0, 'nothing is sent before a press');
  await p.ctx.add('p_9_a');
  assert.deepEqual(JSON.parse(JSON.stringify(p.calls)), [
    { read: 'https://worker.test/api/airport-config/YQM', cache: 'no-cache' },
    { send: 'https://worker.test/api/airport-config/YQM', method: 'PUT', body: { presets: [there, NIGHT] } },
    { again: 'YQM' }
  ], 'the list read again, the one set added, the theme not sent');
  assert.match(p.host.textContent, /✓ "Night" is now one of the colour sets of YQM on the settings page \(Look, Colours\)\. The boards did not change\.$/);
  // a failure is said, and the set stays in the list
  for (const answer of [{ read: { ok: false, status: 500 } }, { read: { ok: true, status: 200, json: () => Promise.resolve({}) }, send: { ok: false, status: 403 } },
    { read: { ok: true, status: 200, json: () => Promise.resolve({}) }, send: { ok: true, json: () => Promise.resolve({ config: { presets: [] } }) } }]) {
    const q = setsPage({ store: { fids_presets: [NIGHT] }, answer });
    await q.ctx.add('p_9_a');
    assert.match(q.host.textContent, /Add to YQMRemove⚠ "Night" was not added\. Check the connection or sign in again, then press it once more\.$/);
  }
  // an airport with no record yet (404) starts its list with it
  const first = setsPage({ store: { fids_presets: [NIGHT] }, answer: { read: { ok: false, status: 404 } } });
  await first.ctx.add('p_9_a');
  assert.deepEqual(JSON.parse(JSON.stringify(first.calls[1].body)), { presets: [NIGHT] });
  // and nobody else sends a thing
  for (const o of [{ may: false }, { signed: false }]) {
    const q = setsPage(Object.assign({ store: { fids_presets: [NIGHT] } }, o));
    await q.ctx.add('p_9_a');
    assert.equal(q.calls.length, 0);
  }
});

test('the list says only what it knows: a set of another airport, or one taken off this airport, is not called the only one', () => {
  // the old menu copied the sets of every airport opened in this browser, so a
  // set that is safe in the list of Halifax is in this browser at Moncton too
  const harbour = { id: 'p_yhz', name: 'Halifax harbour', colors: COLOURS, savedAt: 5 };
  const p = setsPage({ store: { fids_presets: [harbour] }, cfg: { presets: [] } });
  p.ctx._airportConfigCache.YHZ = { presets: [harbour] };
  p.ctx.paint();
  assert.equal(p.host.all('summary')[0].textContent, 'This browser holds one colour set that is not in the list of YQM.');
  assert.doesNotMatch(noComments(lift(MENU, '_cuPaintKeptSets')), /only in this browser/);
});

test('a name the airport has already gets a number: one name, one set, as on the settings page', async () => {
  assert.match(PAGE_HERE, /if \(taken\) \{ say\('sets', 'bad', 'There is a set called "'/, 'the settings page refuses a second set of one name');
  const other = (id, name) => ({ id, name, colors: { bg: '#101010', text: '#ffffff' }, savedAt: 1 });
  const p = setsPage({ store: { fids_presets: [NIGHT] }, cfg: { presets: [other('p_1', 'NIGHT'), other('p_2', 'Night 2')] } });
  await p.ctx.add('p_9_a');
  assert.deepEqual(p.calls[1].body.presets.map((s) => s.name), ['NIGHT', 'Night 2', 'Night 3']);
  assert.match(p.host.textContent, /✓ "Night 3" is now one of the colour sets of YQM/);
  // a long name keeps room for the number
  const long = 'N'.repeat(40);
  const q = setsPage({ store: { fids_presets: [Object.assign({}, NIGHT, { name: long })] }, cfg: { presets: [other('p_1', long)] } });
  await q.ctx.add('p_9_a');
  assert.equal(q.calls[1].body.presets[1].name, 'N'.repeat(36) + ' 2');
  // a save that fails names the set as the list does
  const r = setsPage({ store: { fids_presets: [NIGHT] }, cfg: { presets: [other('p_1', 'Night')] }, answer: { read: { ok: true, status: 200, json: () => Promise.resolve({ presets: [other('p_1', 'Night')] }) }, send: { ok: false } } });
  await r.ctx.add('p_9_a');
  assert.match(r.host.textContent, /⚠ "Night" was not added\./);
});

test('Remove takes a set out of this browser alone, after a question, and sends nothing', () => {
  const summer = { id: 'p_8', name: 'Summer', colors: { bg: '#101010', text: '#ffffff' } };
  const held = () => ({ fids_presets: [NIGHT, summer], fids_user_presets: [Object.assign({}, NIGHT, { id: 'u_1' })], fids_customize_YQM: { customColors: COLOURS, logoPosition: 'right', savedAt: 7 } });
  // No: nothing changes
  const no = setsPage({ store: held(), sure: false });
  no.ctx.drop('p_9_a');
  assert.deepEqual(no.store, held());
  assert.deepEqual(no.asked, ['Remove "Night" from this browser? It cannot be brought back here. The colour sets of the airports and the boards stay as they are.']);
  // Yes: the set, its repeat and the same colours of this screen go; the rest of the copy stays as it is
  const p = setsPage({ store: held(), sure: true });
  p.ctx.drop('p_9_a');
  assert.deepEqual(p.store, { fids_presets: [summer], fids_user_presets: [], fids_customize_YQM: { logoPosition: 'right', savedAt: 7 } });
  assert.deepEqual(p.names(), ['Summer']);
  assert.match(p.host.textContent, /"Night" is no longer in this browser\.$/);
  p.ctx.drop('p_8');
  assert.equal(p.host.textContent, '"Summer" is no longer in this browser.', 'the last one: the list goes, the words stay');
  // the colours of one screen on their own
  const own = setsPage({ store: { fids_customize_YQM: { customColors: COLOURS, logoSize: 'small', savedAt: 7 } }, sure: true });
  own.ctx.drop('p_screen_YQM');
  assert.deepEqual(own.store, { fids_customize_YQM: { logoSize: 'small', savedAt: 7 } });
  assert.deepEqual(own.names(), []);
  for (const x of [no, p, own]) assert.equal(x.calls.length, 0, 'nothing is sent');
  // nobody else is asked, and nothing goes
  for (const o of [{ may: false }, { signed: false }]) {
    const q = setsPage(Object.assign({ store: held(), sure: true }, o));
    q.ctx.drop('p_9_a');
    assert.deepEqual([q.asked.length, q.store], [0, held()]);
  }
});

test('a set from the older grid goes over with the seven colours a board drew for it', () => {
  const p = setsPage({ store: { fids_user_presets: [{ id: 'u1', name: '  Old   grid ', accent: '#EAB308', bg: '#202020', text: '#eeeeee', rowOdd: 'red' }] } });
  assert.deepEqual(JSON.parse(JSON.stringify(p.ctx.sets('YQM')))[0].colors,
    { accent: '#eab308', hdr: '#27272a', hdrText: '#ffffff', bg: '#202020', rowOdd: '#202020', rowEven: '#202020', text: '#eeeeee' });
  assert.deepEqual(p.names(), ['Old grid']);
});

// ── 4. what stays in Customize ────────────────────────────────────────────

test('the logo position: a click is sent alone, once, after the last one, and the panel says what happened', async () => {
  const run = async (o) => {
    const store = {}, sent = [], notes = [], timers = [];
    const ctx = {
      localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
      _acCurrentCode: () => o.code || 'YQM', _acGetToken: () => (o.signed === false ? null : 'tok'), _menuMayPublish: () => o.may !== false,
      _AC_WORKER_URL: 'https://worker.test', _cuSyncNote: (k) => notes.push(k), _cuApplyHere() {}, cuSetPositionUI() {}, console: { warn() {} },
      setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, clearTimeout: (i) => { if (timers[i - 1]) timers[i - 1].fn = () => {}; },
      _acFetch: (u, req) => { sent.push([req.method, u, req.body]); return Promise.resolve(o.answer ? o.answer(JSON.parse(req.body)) : { ok: true, json: () => Promise.resolve({ config: Object.assign({ theme: 'mist' }, JSON.parse(req.body), { updatedAt: 500 }) }) }); },
      Date: { now: () => 400 }
    };
    vm.createContext(ctx);
    vm.runInContext('var _cuCloudTimer = null, _cuCloudPending = null;' + ['_cuStorageKey', '_cuLoad', '_cuKeep', '_cuCloudSend', '_cuCloudPush', 'cuSetPosition'].map((n) => lift(MENU, n)).join('\n') + ';this.set = cuSetPosition;', ctx);
    (o.clicks || ['right']).forEach((c) => ctx.set(c));
    timers.forEach((t) => { assert.equal(t.ms, 900); t.fn(); });
    for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r));
    return { store: JSON.parse(store.fids_customize_YQM || 'null'), sent, notes };
  };
  const PUT = (v) => ['PUT', 'https://worker.test/api/airport-config/YQM', JSON.stringify({ logoPosition: v })];
  assert.deepEqual(await run({}), { store: { logoPosition: 'right', savedAt: 500 }, sent: [PUT('right')], notes: ['saved'] });
  assert.deepEqual((await run({ clicks: ['right', 'left', 'right', 'left'] })).sent, [PUT('left')], 'four quick clicks are one save');
  assert.deepEqual((await run({ may: false })), { store: { logoPosition: 'right', savedAt: 400 }, sent: [], notes: ['notAdmin'] }, 'a User, or a Manager of another airport: here only, and told');
  assert.deepEqual((await run({ signed: false })), { store: null, sent: [], notes: [] }, 'signed out: nothing');
  for (const answer of [() => ({ ok: false }), () => ({ ok: true, json: () => Promise.resolve({ config: { updatedAt: 500, logoPosition: 'left' } }) }), () => { throw new Error('offline'); }]) {
    const r = await run({ answer: (b) => { try { return answer(b); } catch (e) { return Promise.reject(e); } } });
    assert.deepEqual(r.notes, ['failed'], 'never "saved" when the airport does not have it');
  }
  // the copy of this screen is drawn while someone is signed in there
  assert.match(CORE, /const _layout = \(_userCfg && _userCfg\.logoPosition\)/);
});

test('the row size of a baggage screen stays its own: signed in from this browser, and never on another kind of board', () => {
  const cfg = { logoSize: 'large', updatedAt: 1000 };
  const store = { fids_customize_YQM: { logoSize: 'medium', savedAt: 2000 } };
  assert.equal(stamped({ cfg, store, role: 'operator', page: 'bids' }).data.fidsLogoSize, 'medium');
  assert.equal(stamped({ cfg, store, page: 'bids' }).data.fidsLogoSize, 'small', 'signed out, not signed for: the start size of a bag screen');
  for (const page of ['', 'gids']) assert.equal(stamped({ cfg, store, role: 'operator', page }).data.fidsLogoSize, 'large', 'the size of the airport');
});

test('a row size older than the airport save is given up on every kind of screen, so the size signed for shows on the baggage screen', () => {
  const cfg = { logoSize: 'small', updatedAt: 2000 };
  const old = (extra) => ({ fids_customize_YQM: Object.assign({ logoSize: 'large', savedAt: 1000, customColors: COLOURS }, extra), fids_bag_size_YQM: 'medium', fids_signed_in_keys: { fids_bag_size_YQM: 1 } });
  for (const extra of [{ logoPosition: 'left' }, {}]) {
    // one signed-in browser: another board first, then the baggage screen
    for (const first of ['', 'gids', 'traffic']) {
      const a = stamped({ cfg, store: old(extra), role: 'admin', page: first });
      assert.deepEqual(a.kept, { savedAt: 2000, customColors: COLOURS }, first + ': both old picks go, the colours stay');
      assert.equal(stamped({ cfg, store: a.store, role: 'admin', page: 'bids' }).data.fidsLogoSize, 'medium', first + ', then bags');
    }
    assert.equal(stamped({ cfg, store: old(extra), role: 'admin', page: 'bids' }).data.fidsLogoSize, 'medium', 'bags alone');
  }
  // a pick newer than the airport save is kept, whatever board is opened first
  const newer = old({ savedAt: 3000 });
  const b = stamped({ cfg, store: newer, role: 'admin', page: '' });
  assert.equal(b.kept.logoSize, 'large');
  assert.equal(stamped({ cfg, store: b.store, role: 'admin', page: 'bids' }).data.fidsLogoSize, 'large');
});

test('the panel says that the settings page opens on the airport picked there, and that the row size of a baggage screen shows no difference today', () => {
  assert.match(HTML, /The theme, your own colours and the colour sets: the <a [^>]*>settings page<\/a> \(Look, Colours\), for every screen of the airport\. On the settings page, pick the airport at the top first\.<\/div>/);
  assert.match(HTML, /<div id="cuSizeNote"[^>]*>This screen only, kept when nobody is signed in\. The baggage screens of today look the same at all three sizes\.<\/div>/);
  // true while the hall board is the default and returns before the size is read,
  // and no style of it or of the belt sign (b3-, b5-) follows the size
  const at = CORE.indexOf('if (_bids5On(iata)) { _b5Render(bView, iata, now); return; }');
  assert.ok(at > 0 && at < CORE.indexOf('const _logoSize = document.body.dataset.fidsLogoSize || BOARD_DENSITY_FALLBACK;'));
  for (const f of fs.readdirSync(path.join(FC, 'css')).filter((n) => n.endsWith('.css'))) {
    assert.doesNotMatch(read('fids-current', 'css', f).replace(/\/\*[\s\S]*?\*\//g, ''), /data-fids-logo-size[^{},]*\.b[35]-/, f);
  }
});

test('the menu paints no board: no row rule, no theme and no font is written from menu.js', () => {
  assert.doesNotMatch(CODE, /nth-child\((odd|even)\)/);
  assert.doesNotMatch(CODE, /\.setProperty\(['"]--(fids|font)|fids-font-override|fids-custom-theme|fidsTheme/);
  assert.doesNotMatch(CODE, /setItem\(['"](fids_presets|fids_user_presets|fids_active_preset|fids_font_choice)/);
});
