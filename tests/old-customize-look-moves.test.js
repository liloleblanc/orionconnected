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
//   3. the colour sets only a browser holds are offered to the airport, to
//      the people who may change that airport;
//   4. what one browser kept before of the two choices that followed in v24267
//      (the logo position, the row size of a baggage screen) reached the
//      board on that screen alone until v24285; now no board reads it.
// v24285 — Customize itself is gone (the board menu keeps only what works and
// is needed): the lines that said where each copy went went with it, the
// Settings page link is first in the bar, and the colour sets of this browser
// are one line in Board with one button, Save to the airport.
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

const COPIES = [
  {
    what: 'Theme', field: 'theme',
    html: /cuThemeSelect|cuThemeChanged/, js: ['cuThemeSelect', 'cuThemeChanged', '_cuApplyThemeLive', 'cuPublishLook'],
    // the old select: the airport default (Teal), Teal, Deep teal, Mist, the own colours
    values: (page) => assert.deepEqual(offered(page, 'THEMES'), ['tus-teal', 'tus-teal-deep', 'mist', 'custom']),
    card: [/saveLook\('colours', \['theme', 'customColors', 'rowPalette'\], TABLE_BOARDS, body\)/],
    // v24280 — the ready-made looks gave way to the five ways of the Colours
    // card (tests/settings-colours.test.js): one save, which empties the theme
    here: [/saveLook\('colours', \['rowColours'\], TABLE_BOARDS, body\)/, /body\.theme = ''/, /'Back to the usual colours'/]
  },
  {
    what: 'the Custom Colors editor', field: 'customColors',
    html: /cuCol[A-Z]|cuCustomPanel|type="color"/, js: ['cuColHdrText', '_cuReadColorsFromEditor', '_cuContrastAudit'],
    values: (page, here) => {
      const at = page.indexOf('  var COLOUR_PARTS = [');
      const keys = [...page.slice(at, page.indexOf('\n  ];', at)).matchAll(here ? /kept: '(\w+)'/g : /key: '(\w+)'/g)].map((m) => m[1]).sort();
      // v24280 — four of the five: the words of the titles are worked out to
      // read on them, and the colour of the titles is the one once called bg
      assert.deepEqual(keys, here ? ['bg', 'rowEven', 'rowOdd', 'text'] : ['bg', 'hdrText', 'rowEven', 'rowOdd', 'text'], 'the colours the old editor had');
    },
    card: [/type: 'color', id: id, value: colours\[part\.key\], disabled: !admin/],
    here: [/type: 'color', id: id, value: own\[part\.key\]/, /COLOUR_PARTS\.map\(function \(part\) \{ return colourField\(part, own\); \}\)/]
  },
  {
    what: 'Save as preset and Delete preset', field: 'presets',
    html: /cuPresetName|cuSavePreset|cuDeletePreset|sm-color-row/, js: ['cuSavePreset', 'cuDeletePreset', '_cuPresetsPush', '_cuPresetsPull', 'smActivatePreset', '_cuMergePresets'],
    values: () => {},
    card: [/button\('Keep these as a set', \{ id: 'keep-set'/, /admin \? button\('Remove a set', \{ id: 'remove-sets'/, /body: \{ presets: edit\(Array\.isArray\(cfg\.presets\) \? cfg\.presets : \[\]\) \}/],
    // (the whole of "My own colours" is only for who may change it)
    here: [/button\('Keep these as a set', \{ id: 'keep-set'/, /button\('Remove a set', \{ id: 'remove-sets'/, /!may \? presentRows\(\)/, /body: \{ presets: edit\(Array\.isArray\(cfg\.presets\) \? cfg\.presets : \[\]\) \}/]
  },
  {
    what: 'Font', field: 'font',
    html: /cuFontSelect|Custom fonts/, js: ['cuFontSelect', '_cuApplyFont', '_cuFontOffered'],
    values: (page, here) => {
      const keys = [.../const BULK_FONT_KEYS = new Set\(\[([\s\S]*?)\]\);/.exec(WORKER)[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
      const at = page.indexOf('  var FONTS = [');
      const offered = [...page.slice(at, page.indexOf('\n  ];', at)).matchAll(/\{ value: '([^']+)'/g)].map((m) => m[1]).sort();
      if (here) assert.deepEqual(offered, keys.sort(), 'every approved font');
      // v24298 - the page online until it is put up by hand offers no Orion
      // Nord or AC Heritage yet: every font it offers is still kept
      else for (const k of offered) assert.ok(keys.includes(k), k + ' is still an approved font');
    },
    card: [/fontMenu\('font', font, !canHere\(\), function \(v\) \{ pickLook\('font', v, 'font'\); \}\)/],
    // v24285 — two lists: the font, then its width or weight
    here: [/pickLook\('font', g\.items\[0\]\.value, 'font'\)/, /pickLook\('font', e\.target\.value, 'font'\)/]
  },
  {
    what: 'the row size of the departures and arrivals', field: 'logoSize',
    html: /Row size <span/, js: ['_cuFormSize', '_cuSizePush'],
    values: (page) => assert.deepEqual(offered(page, 'ROW_SIZES'), ['small', 'medium', 'large']),
    card: [/simpleCard\(\{ key: 'size', title: 'Row size', boards: 'departures and arrivals', field: 'logoSize', options: ROW_SIZES/],
    // v24285 — one card for the rows, with one Save: the size is a part of it
    here: [/part\('size', 'Row size', 'logoSize', ROW_SIZES/]
  },
  {
    what: 'Weather icons', field: 'wxIcons',
    html: /cuWxIcons/, js: ['cuWxIcons', 'wxDropped'],
    values: (page) => assert.deepEqual(offered(page, 'WEATHER_ICONS'), ['', 'classic', 'colour', 'solid']),
    card: [/key: 'icons', title: 'Weather icons', boards: 'gate screens, departures and arrivals', field: 'wxIcons', options: WEATHER_ICONS/]
  },
  {
    what: 'Bottom of the board', field: 'floor',
    html: /cuFloor/, js: ['cuFloor', 'floorDropped'],
    values: (page) => assert.deepEqual(offered(page, 'FLOORS'), ['', 'classic']),
    card: [/simpleCard\(\{ key: 'floor', title: 'Bottom of the board', boards: 'departures and arrivals', field: 'floor', options: FLOORS/],
    // v24285 — shorter words: the card says no boards
    here: [/simpleCard\(\{ key: 'floor', title: 'Bottom of the board', field: 'floor', options: FLOORS/]
  }
];

test('each copy is gone with Customize, and the Settings page link of the bar is the way to them', () => {
  for (const c of COPIES) {
    assert.doesNotMatch(HTML, c.html, c.what + ' is gone from menu.html');
    for (const name of c.js) assert.ok(!CODE.includes(name), c.what + ': ' + name + ' is gone from menu.js');
  }
  assert.doesNotMatch(HTML, /smTab_customize|class="sm-moved"/, 'no Customize, and no line of it');
  assert.match(read('fids-current', 'js', 'menubar.js'), /var SETTINGS_PAGE = 'https:\/\/settings\.orionconnected\.com\/';/);
  // Publish this look: nothing kept in a browser shows any more, so nothing is left to publish
  assert.doesNotMatch(HTML + CODE, /cuPublishLook|Publish this look/);
  // and nothing on a board page calls what is gone
  for (const f of ['js/fids-core.js', 'js/fids-v2.js', 'js/menubar.js', 'js/ui-options.js', 'js/gids-layout.js', 'fids.html', 'gids.html', 'bids.html', 'traffic.html']) {
    assert.doesNotMatch(noComments(read('fids-current', f)), /cuApplyAndSave|cuPublishLook|cuThemeChanged|cuThemeSelect|cuFontSelect|cuWxIcons|cuFloor|_cuPresets|cuSavePreset|smActivatePreset/, f);
  }
});

for (const [name, page] of [['this tree', PAGE_HERE], ['the page that is online', PAGE_ONLINE]]) {
  test('the settings page has every copy, with the same choices, for the same people: ' + name, { skip: page ? false : 'git does not hold ' + ONLINE }, () => {
    const here = page === PAGE_HERE;
    for (const c of COPIES) {
      c.values(page, here);
      for (const re of (here && c.here) || c.card) assert.match(page, re, c.what);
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
const drawnFont = new Function('f', 'FIDS_FONT_STACKS', /var FIDS_DEFAULT_FONT_KEY = .+;/.exec(CORE)[0] + /var FIDS_SERVED_FONT = .+;/.exec(CORE)[0] + /function changeFont\(f\) \{\n(.+;)\n/.exec(CORE)[1] + ' return f;');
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
        // v24285 — a baggage screen too: the row size one browser kept is read nowhere (part 4)
        const clean = stamped({ cfg, role, page }), held = stamped({ cfg, role, page, store: HELD });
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
  assert.deepEqual(none.changed, ['Orion Nord Text'], 'the board default (v24298), not the old pick of the font list');
  // no board file reads the stores of the older menus; menu.js reads the sets to offer them
  for (const f of ['js/fids-core.js', 'js/fids-v2.js', 'js/menubar.js', 'js/ui-options.js']) {
    assert.doesNotMatch(noComments(read('fids-current', f)), /fids_font_choice|['"]fids_font['"]|fids_active_preset|fids_presets|fids_user_presets/, f);
  }
});

// ── 3. the colour sets only a browser holds ───────────────────────────────

const SETS = ['_cuSetColours', '_cuSetName', '_cuKeptSets', '_cuPaintKeptSets', 'cuSaveKeptSets'];
function setsPage({ cfg = {}, store = {}, may = true, signed = true, answer } = {}) {
  const make = (tag) => ({
    tag, style: {}, children: [], _t: '', disabled: false,
    appendChild(c) { this.children.push(c); return c; },
    set textContent(v) { this._t = String(v); this.children = []; },
    get textContent() { return this._t + this.children.map((c) => c.textContent).join(''); },
    querySelector() { return null; },
    all(t) { return this.children.flatMap((c) => (c.tag === t ? [c] : []).concat(c.all(t))); }
  });
  const host = make('div'), calls = [];
  const ctx = {
    document: { getElementById: (id) => (id === 'cuKeptSets' ? host : null), createElement: make },
    localStorage: { getItem: (k) => (k in store ? JSON.stringify(store[k]) : null), setItem() { throw new Error('nothing is written to this browser'); }, removeItem() { throw new Error('nothing is taken out of this browser'); } },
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
  vm.runInContext('var _cuKeptSaid = null, _cuKeptBusy = false;' + SETS.map((n) => lift(MENU, n)).join('\n') + ';this.sets = _cuKeptSets; this.paint = _cuPaintKeptSets; this.save = cuSaveKeptSets;', ctx);
  return { ctx, host, calls, store, names: () => JSON.parse(JSON.stringify(ctx.sets('YQM'))).map((p) => p.name) };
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

test('the line shows to whoever may change the airport, and to nobody else', () => {
  const store = { fids_presets: [NIGHT] };
  const shows = (o) => { const p = setsPage(Object.assign({ store }, o)); p.ctx.paint(); return p.host.style.display === '' ? p.host.textContent : ''; };
  assert.equal(shows({}), 'Colour sets in this browserSave to the airport');
  assert.equal(shows({ store: { fids_presets: [NIGHT, { id: 'p_8', name: 'Summer', colors: { bg: '#101010', text: '#ffffff' } }] } }), 'Colour sets in this browserSave to the airport', 'one line for any number');
  assert.equal(shows({ may: false }), '', 'a User, or a Manager of another airport');
  assert.equal(shows({ signed: false }), '', 'signed out');
  assert.equal(shows({ store: {} }), '', 'nothing to offer: nothing shown');
  // _menuMayPublish is the rule of the worker: an Admin, or a Manager of that airport
  const may = (role, mine) => vm.runInNewContext(lift(MENU, '_menuMayPublish') + ';_menuMayPublish("YQM");',
    { _menuIsAdmin: () => role === 'admin', fidsSignedInRole: () => role, fidsCanChangeAirport: (c) => role === 'admin' || (role === 'operator' && mine.includes(c)) });
  assert.deepEqual([may('admin', []), may('operator', ['YQM']), may('operator', ['YHZ']), may('viewer', ['YQM'])], [true, true, false, false]);
  assert.match(HTML, /<div id="cuKeptSets" data-operator style="display:none;/);
  // one button; the names of the sets on the line, for who points at it
  const p = setsPage({ store: { fids_presets: [NIGHT, { id: 'p_8', name: 'Summer', colors: COLOURS }] } });
  p.ctx.paint();
  const buttons = p.host.all('button');
  assert.deepEqual(buttons.map((b) => [b.id, b.textContent]), [['cuKeptSave', 'Save to the airport']]);
  assert.equal(p.host.all('span')[0].title, 'Night, Summer');
});

test('one press adds the sets to the sets of the airport as they are now, and changes nothing else', async () => {
  const there = { id: 'p_1', name: 'Day', colors: COLOURS, savedAt: 1 };
  const summer = { id: 'p_8', name: 'Summer', colors: COLOURS, savedAt: 8 };
  const p = setsPage({ store: { fids_presets: [NIGHT, summer] }, cfg: { theme: 'mist', presets: [there] } });
  p.ctx.paint();
  assert.equal(p.calls.length, 0, 'nothing is sent before a press');
  await p.ctx.save();
  assert.deepEqual(JSON.parse(JSON.stringify(p.calls)), [
    { read: 'https://worker.test/api/airport-config/YQM', cache: 'no-cache' },
    { send: 'https://worker.test/api/airport-config/YQM', method: 'PUT', body: { presets: [there, NIGHT, Object.assign({}, summer, { colors: COLOURS })] } },
    { again: 'YQM' }
  ], 'the list read again, the sets added, the theme not sent');
  assert.match(p.host.textContent, /Saved: the colour sets of YQM on the settings page \(Look, Colours\) have them now\. The boards did not change\.$/);
  // a failure is said, and the line stays
  for (const answer of [{ read: { ok: false, status: 500 } }, { read: { ok: true, status: 200, json: () => Promise.resolve({}) }, send: { ok: false, status: 403 } },
    { read: { ok: true, status: 200, json: () => Promise.resolve({}) }, send: { ok: true, json: () => Promise.resolve({ config: { presets: [] } }) } }]) {
    const q = setsPage({ store: { fids_presets: [NIGHT] }, answer });
    await q.ctx.save();
    assert.equal(q.host.textContent, 'Colour sets in this browserSave to the airportNot saved. Check the connection or sign in again, then press it once more.');
  }
  // an airport with no record yet (404) starts its list with them
  const first = setsPage({ store: { fids_presets: [NIGHT] }, answer: { read: { ok: false, status: 404 } } });
  await first.ctx.save();
  assert.deepEqual(JSON.parse(JSON.stringify(first.calls[1].body)), { presets: [NIGHT] });
  // and nobody else sends a thing
  for (const o of [{ may: false }, { signed: false }]) {
    const q = setsPage(Object.assign({ store: { fids_presets: [NIGHT] } }, o));
    await q.ctx.save();
    assert.equal(q.calls.length, 0);
  }
});

test('the line says only what it knows: a set of another airport, or one taken off this airport, is not called the only one', () => {
  // the old menu copied the sets of every airport opened in this browser, so a
  // set that is safe in the list of Halifax is in this browser at Moncton too
  const harbour = { id: 'p_yhz', name: 'Halifax harbour', colors: COLOURS, savedAt: 5 };
  const p = setsPage({ store: { fids_presets: [harbour] }, cfg: { presets: [] } });
  p.ctx._airportConfigCache.YHZ = { presets: [harbour] };
  p.ctx.paint();
  assert.equal(p.host.all('span')[0].textContent, 'Colour sets in this browser');
  assert.doesNotMatch(noComments(lift(MENU, '_cuPaintKeptSets')), /only in this browser/);
});

test('a name the airport has already gets a number: one name, one set, as on the settings page', async () => {
  assert.match(PAGE_HERE, /if \(taken\) \{ note\('sets', 'bad', later\('There is a set called "\{name\}" already\. /, 'the settings page refuses a second set of one name');
  const other = (id, name) => ({ id, name, colors: { bg: '#101010', text: '#ffffff' }, savedAt: 1 });
  const p = setsPage({ store: { fids_presets: [NIGHT] }, cfg: { presets: [other('p_1', 'NIGHT'), other('p_2', 'Night 2')] } });
  await p.ctx.save();
  assert.deepEqual(p.calls[1].body.presets.map((s) => s.name), ['NIGHT', 'Night 2', 'Night 3']);
  assert.match(p.host.textContent, /Saved: the colour sets of YQM/);
  // a long name keeps room for the number
  const long = 'N'.repeat(40);
  const q = setsPage({ store: { fids_presets: [Object.assign({}, NIGHT, { name: long })] }, cfg: { presets: [other('p_1', long)] } });
  await q.ctx.save();
  assert.equal(q.calls[1].body.presets[1].name, 'N'.repeat(36) + ' 2');
  // two sets of this browser with one name each get their own
  const r = setsPage({ store: { fids_presets: [NIGHT, Object.assign({}, NIGHT, { id: 'p_9_b', colors: { bg: '#202020', text: '#ffffff' } })] }, cfg: { presets: [] } });
  await r.ctx.save();
  assert.deepEqual(r.calls[1].body.presets.map((s) => s.name), ['Night', 'Night 2']);
});

test('nothing is taken out of this browser: no Remove, and a press writes nothing here', async () => {
  for (const gone of ['cuAddKeptSet', 'cuDropKeptSet']) assert.equal(CODE.includes(gone), false, gone + ' is gone');
  const p = setsPage({ store: { fids_presets: [NIGHT] } });
  await p.ctx.save();   // the stand-in localStorage throws on any write or removal
  assert.match(p.host.textContent, /^Colour sets in this browserSave to the airportSaved:/);
});

test('a set from the older grid goes over with the seven colours a board drew for it', () => {
  const p = setsPage({ store: { fids_user_presets: [{ id: 'u1', name: '  Old   grid ', accent: '#EAB308', bg: '#202020', text: '#eeeeee', rowOdd: 'red' }] } });
  assert.deepEqual(JSON.parse(JSON.stringify(p.ctx.sets('YQM')))[0].colors,
    { accent: '#eab308', hdr: '#27272a', hdrText: '#ffffff', bg: '#202020', rowOdd: '#202020', rowEven: '#202020', text: '#eeeeee' });
  assert.deepEqual(p.names(), ['Old grid']);
});

// ── 4. what one screen kept before ─────────────────────────────────────────
// v24285 — the logo position and the row size one browser kept for a screen
// are read by no board: a screen follows its TV line on the server, else the
// airport, else the usual.

test('a logo position one screen kept before is read nowhere', () => {
  assert.doesNotMatch(noComments(CORE), /_userCfg|logoPosition\)\s*\|\|\s*_pref/);
  const cfg = { logo: { url: 'x.png', position: 'center' }, updatedAt: 1000 };
  const store = { fids_customize_YQM: { logoPosition: 'left', savedAt: 9e12 } };
  for (const role of [null, 'operator', 'admin']) {
    assert.equal(stamped({ cfg, store, role }).data.fidsLayout, stamped({ cfg, role }).data.fidsLayout, (role || 'signed out') + ': the position of the airport');
  }
});

test('the row size one baggage screen kept is read nowhere: the start size of a bag screen, or its TV line', () => {
  const cfg = { logoSize: 'large', updatedAt: 1000 };
  const store = { fids_customize_YQM: { logoSize: 'medium', savedAt: 2000 }, fids_bag_size_YQM: 'medium', fids_signed_in_keys: { fids_bag_size_YQM: 1 } };
  for (const role of [null, 'operator', 'admin']) {
    assert.equal(stamped({ cfg, store, role, page: 'bids' }).data.fidsLogoSize, 'small', (role || 'signed out') + ': the start size of a bag screen');
    for (const page of ['', 'gids']) assert.equal(stamped({ cfg, store, role, page }).data.fidsLogoSize, 'large', 'the size of the airport');
  }
  assert.doesNotMatch(noComments(CORE), /fids_bag_size_|fidsBagRowSize|fids_signed_in_keys/);
});

test('the row size of a baggage screen changes no picture today', () => {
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
