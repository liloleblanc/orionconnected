'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// ROWS IN THE AIRPORT LOGO COLOURS (settings page: Look, Colours, Row colours)
//
// An airport choice only, off by default, like the bottom of the board: the
// board reads rowPalette from the airport config, never from a copy on a
// screen, and the settings page is where an admin picks it (its own tests are
// in tests/settings-page.test.js). With it on, the plain rows of the
// departures and arrivals table take the colour the banner reads out of the
// airport logo: one band colour, moved along its own hue to two fixed depths
// (L* 23.7 for the even rows, 9 L* below for the odd ones), with the column
// titles in that colour at full strength. Every word on those rows reads at 7
// to 1. A band colour that would read as a status never paints a row: a red
// reads as Cancelled, an orange or amber darkens into brown, a yellow green
// into olive, a wine or plum sits too close to the Cancelled and Diverted
// reds, and a grey (under C* 12 in the logo or on the lighter stripe, or a
// darker stripe within dE76 6 of #262D36, the slate of the Departed, Arrived
// and Gate closed rows) reads as a past flight. A turquoise or a teal whose
// darker stripe falls under C* 12 but stays off that slate paints. When
// nothing may paint (Calgary, all red), the rows keep the theme and only the
// column titles take the logo colour; a logo with no palette at all changes
// nothing.
//
// The functions run here are lifted out of fids-core.js and
// workers/fids-proxy.js as they are written; only the page around them (body,
// elements, storage, the network, the logo reader) is a stand-in. The rules
// are read out of display-overrides.css.
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const rd = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const CORE = rd('fids-current/js/fids-core.js');
const CSS = rd('fids-current/css/display-overrides.css');
const PROXY = rd('workers/fids-proxy.js');
const BAND = JSON.parse(rd('tests/fixtures/header-band.json')).palettes;

function fn(name, src = CORE) {
  const at = src.indexOf('function ' + name + '(');
  assert.ok(at >= 0, name + ' must exist');
  return src.slice(at, src.indexOf('\n}\n', at) + 2);
}
function v(name) {
  const m = new RegExp('var ' + name + ' = [^;]+;').exec(CORE);
  assert.ok(m, 'var ' + name + ' must exist');
  return m[0];
}

// ── colour arithmetic of the test's own (WCAG 2 and CIE L*) ─────────────────
const rgb = (h) => { const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(h).trim()); return m ? [1, 2, 3].map((i) => parseInt(m[i], 16)) : null; };
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
const lum = (h) => { const c = rgb(h).map(lin); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const lstar = (h) => { const y = lum(h); return y > 0.008856 ? 116 * Math.cbrt(y) - 16 : 903.3 * y; };
const hue = (h) => {
  const [r, g, b] = rgb(h).map((c) => c / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  if (!d) return 0;
  let x = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  x *= 60; return x < 0 ? x + 360 : x;
};

// ── the planner, lifted ─────────────────────────────────────────────────────
const PLANNER = () => [fn('_relLum'), fn('_hex'), fn('_rgbToHsl'), v('_FIDS_BAND_END_CR'), v('_FIDS_SILK_LIFT'),
  fn('_fidsSilkPainted'), fn('_fidsBandEnd'), fn('_rc2Rgb'), fn('_rc2Lin'), fn('_rc2DeltaE'), fn('_fidsRelLum'),
  fn('_fidsContrast'), fn('_fidsInk'), fn('_fidsStatusInk'), v('FIDS_ROWPAL_L'), v('FIDS_ROWPAL_STEP'),
  v('FIDS_ROWPAL_MIN_C'), v('FIDS_ROWPAL_MIN_RED_DE'), v('FIDS_ROWPAL_SLATE'), v('FIDS_ROWPAL_MIN_SLATE_DE'), v('FIDS_ROWPAL_INK'), v('FIDS_ROWPAL_REDS'),
  fn('_fidsRowPalLab'), fn('_fidsRowPalShade'), fn('_fidsRowPalRefusal'), fn('_fidsRowPalHead'), fn('_fidsRowPalPlan')].join('\n');
const lib = () => new Function(PLANNER() + '\nreturn { plan: _fidsRowPalPlan, refusal: _fidsRowPalRefusal, shade: _fidsRowPalShade, reds: FIDS_ROWPAL_REDS, dE: _rc2DeltaE, lab: _fidsRowPalLab,'
  + ' evenL: FIDS_ROWPAL_L, step: FIDS_ROWPAL_STEP, minC: FIDS_ROWPAL_MIN_C, slate: FIDS_ROWPAL_SLATE, minSlateDE: FIDS_ROWPAL_MIN_SLATE_DE };')();

// ── one board: the body, storage and the logo reader are stand-ins ──────────
function board({ ap = 'YQM', search = '', store = {}, cfg = null, registry = {} } = {}) {
  const attrs = {}, vars = {}, events = [], reads = [], renders = [];
  const ls = new Map(Object.entries(store));
  const body = {
    getAttribute: (k) => (Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null),
    setAttribute: (k, x) => { attrs[k] = String(x); },
    removeAttribute: (k) => { delete attrs[k]; },
    style: { setProperty: (k, x) => { vars[k] = x; }, removeProperty: (k) => { delete vars[k]; } },
  };
  const env = {
    document: { body, getElementById: (id) => (id === 'apSel' ? { value: ap } : null) },
    localStorage: { getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, x) => { ls.set(k, String(x)); } },
    window: { dispatchEvent: (e) => { events.push(e); return true; } },
    CustomEvent: function (type, init) { this.type = type; this.detail = init && init.detail; },
    location: { search },
    URLSearchParams,
    getAirportConfig: (code) => (code === ap ? cfg : null),
    // the logo kept on this screen, as a signed-in screen reads it
    fidsDeviceValue: (k) => (ls.has(k) ? ls.get(k) : null),
    _extractLogoPalette: (url, cb) => { reads.push({ url, cb }); },
    render: () => { renders.push(1); },
    setTimeout: (f) => { f(); return 1; },
    BANNER_PALETTE: registry,
  };
  const names = Object.keys(env);
  const api = new Function(...names, PLANNER() + '\n' + [
    v('_bandPaletteBusy'), v('_bandPaletteWaiting'), v('_fidsRowPalRead'), v('_fidsRowPalLast'), v('FIDS_ROWPAL_VARS'),
    "var _lastTbodyHtml = 'rows on screen';",
    fn('_fidsAirportLogoUrl'), fn('_fidsLogoPaletteCached'), fn('_fidsLogoPaletteRead'), fn('_fidsRowPalSource'),
    fn('_fidsRowPalUrl'), fn('_fidsRowPalSetting'), fn('_fidsRowPalPaint'),
    "return { setting: _fidsRowPalSetting, paint: _fidsRowPalPaint, rebuilt: function () { var r = _lastTbodyHtml === ''; _lastTbodyHtml = 'rows on screen'; return r; } };",
  ].join('\n'))(...names.map((n) => env[n]));
  return Object.assign(api, { attrs, vars, events, reads, renders, ls });
}
const LOGO = 'https://assets.example/logo-yqm.svg';
const warm = (ap, pal) => ({ ['fids_logo_palette3_' + ap]: JSON.stringify({ url: LOGO, pal }) });


// ── one screen, end to end ──────────────────────────────────────────────────
// The code of fids-core.js as it is written: the airport config cache and its
// refresh, the head of applyAirportConfigToBoard (the layers it reads) with
// its row colours line, and the row painter; and the airport-config PUT and
// GET of workers/fids-proxy.js. Only the page around them is a stand-in: the
// elements, storage, the network and the store of the worker.
const afn = (name, src) => 'async ' + fn(name, src);
const line = (re, src) => { const m = re.exec(src); assert.ok(m, String(re) + ' must exist'); return m[0]; };
// applyAirportConfigToBoard up to the languages (its layers: the device copy,
// the airport config, the copies it retires and _pref), then its row colours
// line, and the render it ends on (which runs the row painter). The readers
// that line calls are lifted with it.
function applyBoard() {
  const A = fn('applyAirportConfigToBoard');
  const langs = A.indexOf('\n  // Board languages per airport, layered:');
  assert.ok(langs > 0, 'applyAirportConfigToBoard reads its layers before the languages');
  const rp = /\n  try \{ _fidsRowPalSetting\(_fidsAirportRowPal\(iata\)\); \} catch \(eRp\) \{\}/.exec(A);
  assert.ok(rp && rp.index > langs, 'and stamps the row colours after them');
  assert.match(A, /if \(typeof render === 'function'\) render\(\);\n  \} catch \(e\) \{\}\n\}$/, 'it ends by drawing the board again');
  return [fn('_fidsAirportRowPalOf'), fn('_fidsAirportRowPal'),
    A.slice(0, langs) + rp[0] + "\n  try { if (typeof render === 'function') render(); } catch (e) {}\n}"].join('\n');
}
const SCREEN_SRC = () => [
  line(/const _airportConfigCache = \{\};/, CORE), fn('_normAirportCode'), fn('getAirportConfig'),
  fn('_fidsAirportFloorOf'), fn('_fidsAirportFloor'), afn('refreshAirportConfig'),
  PLANNER(), v('_bandPaletteBusy'), v('_bandPaletteWaiting'), v('_fidsRowPalRead'), v('_fidsRowPalLast'), v('FIDS_ROWPAL_VARS'),
  "var _lastTbodyHtml = '';",
  fn('_fidsAirportLogoUrl'), fn('_fidsLogoPaletteCached'), fn('_fidsLogoPaletteRead'), fn('_fidsRowPalSource'),
  fn('_fidsRowPalUrl'), fn('_fidsRowPalSetting'), fn('_fidsRowPalPaint'), applyBoard(),
].join('\n');
const WORKER_SRC = () => [line(/function isAdmin\(payload\) \{[^\n]+/, PROXY), line(/function normIata\(code\) \{[^\n]+/, PROXY),
  // v24227: who may change an airport goes with the save
  line(/const AIRPORT_CODE_RE = [^\n]+/, PROXY), line(/const R2_PUBLIC_BASE = [^\n]+/, PROXY),
  fn('canChangeAirport', PROXY), fn('airportRefused', PROXY),
  afn('handlePutAirport', PROXY)].join('\n');
// The worker as it keeps an airport save: role is the role of the sign-in.
function worker(cloud = null) {
  const kv = new Map(cloud ? [['airport:YQM', JSON.stringify(cloud)]] : []);
  const env = { FIDS_USERS: { get: async (k) => (kv.has(k) ? kv.get(k) : null), put: async (k, x) => { kv.set(k, x); } } };
  const jsonResponse = (data, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => JSON.parse(JSON.stringify(data)) });
  const W = new Function('jsonResponse', WORKER_SRC() + '\nreturn { put: handlePutAirport };')(jsonResponse);
  return {
    put: (body, role = 'admin') => W.put({ json: async () => JSON.parse(JSON.stringify(body)) }, env, { sub: 'someone', role }, '', 'YQM'),
    kept: () => JSON.parse(kv.get('airport:YQM') || 'null'),
  };
}
// cloud: the airport config the server holds for YQM, null for none; device:
// the Customize copy of this screen, read as a signed-in screen reads it
// (fidsDeviceLook); search: the address of the board
function screen({ cloud = null, device = null, search = '' } = {}) {
  const ls = new Map();
  if (device) ls.set('fids_customize_YQM', JSON.stringify(device));
  ls.set('fids_banner_palette_YQM', JSON.stringify(BAND.YQM));   // the banner palette this screen holds
  const attrs = {}, vars = {};
  const body = {
    getAttribute: (k) => (Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null),
    setAttribute: (k, x) => { attrs[k] = String(x); },
    removeAttribute: (k) => { delete attrs[k]; },
    style: { setProperty: (k, x) => { vars[k] = x; }, removeProperty: (k) => { delete vars[k]; } },
    dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
  };
  const g = {
    document: { body, documentElement: { setAttribute() {}, removeAttribute() {}, getAttribute: () => null }, getElementById: (id) => (id === 'apSel' ? { value: 'YQM' } : null) },
    window: { addEventListener() {}, dispatchEvent: () => true },
    localStorage: { getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, x) => { ls.set(k, String(x)); }, removeItem: (k) => { ls.delete(k); } },
    location: { search }, URLSearchParams,
    CustomEvent: function (type, init) { this.type = type; this.detail = init && init.detail; },
    console: { log() {}, warn() {} }, setTimeout: (f) => { f(); return 1; },
    fetch: async () => (cloud ? { ok: true, status: 200, json: async () => JSON.parse(JSON.stringify(cloud)) } : { ok: false, status: 404, json: async () => ({}) }),
    fidsDeviceLook: () => JSON.parse(ls.get('fids_customize_YQM') || 'null'),
    fidsDeviceValue: (k) => (ls.has(k) ? ls.get(k) : null),
    AP: {}, BANNER_PALETTE: {}, FIDS_API_BASE: 'https://worker.example',
    _extractLogoPalette: () => { throw new Error('no logo read: the banner palette of this screen is at hand'); },
  };
  const names = Object.keys(g);
  const api = new Function(...names, SCREEN_SRC() + `
    function render() { _fidsRowPalPaint(); }   // the board render runs the row painter first
    return { apply: applyAirportConfigToBoard, refresh: refreshAirportConfig };
  `)(...names.map((n) => g[n]));
  // another screen, or the settings page, saves the airport config
  const cloudSet = (patch) => { cloud = Object.assign({}, cloud, patch, { updatedAt: ((cloud && cloud.updatedAt) || 0) + 1000 }); };
  return Object.assign(api, { attrs, vars, cloudSet });
}

// ── the rules, read out of display-overrides.css ────────────────────────────
function block() {
  const at = CSS.indexOf('ROWS IN THE AIRPORT LOGO COLOURS (settings: Row colours)');
  assert.ok(at > 0, 'display-overrides.css must carry the ROWS IN THE AIRPORT LOGO COLOURS block');
  const end = CSS.indexOf('\n/* ── ', at);
  assert.ok(end > at, 'the block must end where the next section starts');
  return CSS.slice(CSS.lastIndexOf('/*', at), end);
}
function rules(css) {
  const out = [];
  const src = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const part of src.split('}')) {
    const b = part.indexOf('{');
    if (b < 0) continue;
    const sels = [];
    let depth = 0, cur = '';
    for (const ch of part.slice(0, b)) {
      if (ch === '(') depth++;
      if (ch === ')') depth--;
      if (ch === ',' && depth === 0) { sels.push(cur.trim()); cur = ''; } else cur += ch;
    }
    if (cur.trim()) sels.push(cur.trim());
    out.push({ sels, body: part.slice(b + 1).trim() });
  }
  return out;
}
const STATES = ['row-delayed', 'row-cancelled', 'row-diverted', 'row-final', 'row-departed', 'row-arrived', 'row-gate-closed'];
const ids = (sel) => (sel.match(/#/g) || []).length;

// ═══ off by default ═════════════════════════════════════════════════════════

test('off by default: nothing chosen is the theme rows, and nothing is painted', () => {
  for (const pref of [undefined, null, '', 'theme', 'Airport', 'on']) {
    const b = board({ store: warm('YQM', BAND.YQM), cfg: { logo: { url: LOGO } } });
    assert.equal(b.setting(pref), false, String(pref));
    assert.equal(b.attrs['data-fids-row-palette'], undefined, String(pref) + ' leaves the body unmarked');
    assert.equal(b.paint(), false, 'and the painter has nothing to do');
    assert.deepEqual(b.vars, {}, 'no row colour is written');
    assert.equal(b.attrs['data-fids-row-palette-state'], undefined);
    assert.equal(b.reads.length, 0, 'and the logo is not even read for the rows');
    assert.equal(b.rebuilt(), false, 'the rows on screen are left as they are');
  }
  // the board reads the airport choice alone, like the bottom of the board: never a copy on a screen
  assert.match(fn('applyAirportConfigToBoard'), /try \{ _fidsRowPalSetting\(_fidsAirportRowPal\(iata\)\); \} catch \(eRp\) \{\}/);
  assert.doesNotMatch(CORE, /_pref\('rowPalette'\)/);
  // every rule of the block needs the choice on the body
  const BLOCK = block();
  for (const r of rules(BLOCK)) for (const s of r.sels) assert.match(s, /body\[data-fids-row-palette="airport"\]\[data-fids-row-palette-state="(rows|head)"\]/, s.slice(0, 120));
});

// ═══ the attribute follows the choice ═══════════════════════════════════════

test('the body attribute is set and cleared as the choice changes, and the rows are rebuilt each time', () => {
  const b = board({ store: warm('YQM', BAND.YQM), cfg: { logo: { url: LOGO } } });
  assert.equal(b.setting('airport'), true);
  assert.equal(b.attrs['data-fids-row-palette'], 'airport');
  assert.equal(b.paint(), true);
  assert.equal(b.attrs['data-fids-row-palette-state'], 'rows');
  assert.equal(b.attrs['data-fids-row-palette-colour'], BAND.YQM[0], 'the logo colour the rows take');
  for (const k of ['odd', 'even', 'head', 'amber', 'green', 'rev']) assert.match(b.vars['--fids-rowpal-' + k] || '', /^#[0-9a-f]{6}$/i, k);
  assert.equal(b.rebuilt(), true, 'inks measured off the old ground are measured again');
  assert.equal(b.events.length, 1);
  assert.equal(b.events[0].type, 'fids-row-palette');
  assert.equal(b.paint(), false, 'the same answer twice changes nothing');
  assert.equal(b.rebuilt(), false);

  assert.equal(b.setting(''), false);
  assert.equal(b.attrs['data-fids-row-palette'], undefined);
  assert.equal(b.paint(), true);
  assert.equal(b.attrs['data-fids-row-palette-state'], undefined);
  assert.equal(b.attrs['data-fids-row-palette-colour'], undefined);
  assert.deepEqual(b.vars, {}, 'the theme rows come back as they were');
  assert.equal(b.rebuilt(), true);
  assert.equal(b.events.length, 2);

  // render paints before it measures the rows (light board flag, wordmark art, typed names)
  // the board render (a dialog elsewhere in the file declares a render of its own)
  const rAt = CORE.indexOf('\nfunction render() {\n  if (_renderBlocked) return;');
  assert.ok(rAt > 0, 'the board render');
  const render = CORE.slice(rAt, CORE.indexOf('\n}\n', rAt));
  const paint = render.indexOf('try { _fidsRowPalPaint(); } catch (eRp) {}');
  assert.ok(paint > 0, 'render() runs the painter');
  assert.ok(paint < render.indexOf("document.body.classList.toggle('fids-light-board', wordmarkVariant() === 'dark')"), 'before the light board flag');
  assert.ok(paint < render.indexOf('const _nameGrounds = _boardRowGrounds();'), 'and before the typed names read their grounds');
  assert.ok(paint > render.indexOf('if (!allFiltered.length) return;'), 'only when there are rows to paint');
});

test('the server keeps the choice, and only a value the boards know', async () => {
  assert.match(PROXY, /\n\s*"rowPalette",/);
  assert.match(PROXY, /if \(cfg\.rowPalette !== undefined && !\["", "airport"\]\.includes\(cfg\.rowPalette\)\) delete cfg\.rowPalette;/);
  // no copy on a screen is read, so a newer cloud save has none to shed
  assert.doesNotMatch(CORE, /_cloudOwned\.push\('rowPalette'\);/);
  const w = worker({ theme: 'tus-teal', floor: 'classic', updatedAt: 1 });
  let r = await w.put({ rowPalette: 'airport' });
  assert.equal(r.status, 200);
  assert.equal(w.kept().rowPalette, 'airport', 'the logo colours are kept');
  assert.equal(w.kept().floor, 'classic', 'and the rest of the airport is untouched');
  r = await w.put({ rowPalette: '' });
  assert.equal(w.kept().rowPalette, '', 'nothing chosen is kept: the theme rows');
  for (const bad of ['on', 'Airport', true, 1, null, '<b>']) {
    await w.put({ rowPalette: 'airport' });
    await w.put({ rowPalette: bad });
    assert.equal(w.kept().rowPalette, undefined, JSON.stringify(bad) + ' is not stored');
  }
  // only an admin saves the airport
  const before = JSON.stringify(w.kept());
  for (const role of ['operator', 'viewer']) {
    r = await w.put({ rowPalette: 'airport' }, role);
    assert.equal(r.status, 403, role);
  }
  assert.equal(JSON.stringify(w.kept()), before, 'a refused save changes nothing');
});

test('the row colours are the airport choice alone, like the bottom of the board: a copy on a screen never turns them on or off', async () => {
  // run: the airport config arrives and the board applies it
  const T0 = 1764000000000;
  const boot = async (cloud, device, search = '') => {
    const s = screen({ cloud, device, search });
    if (cloud) await s.refresh('YQM'); else s.apply('YQM');
    return s;
  };
  // a copy on this screen newer than the airport save, so nothing sheds it, still decides nothing
  let s = await boot({ rowPalette: '', updatedAt: T0 }, { theme: 'tus-teal', rowPalette: 'airport', savedAt: T0 + 1000 });
  assert.equal(s.attrs['data-fids-row-palette'], undefined, 'a copy of airport on a screen does not turn the rows on');
  assert.equal(s.attrs['data-fids-row-palette-state'], undefined);
  s = await boot({ rowPalette: 'airport', updatedAt: T0 }, { theme: 'tus-teal', rowPalette: '', savedAt: T0 + 1000 });
  assert.equal(s.attrs['data-fids-row-palette'], 'airport', 'the airport choice, whatever the screen holds');
  assert.equal(s.attrs['data-fids-row-palette-state'], 'rows');
  assert.equal(s.attrs['data-fids-row-palette-colour'], BAND.YQM[0], 'the Moncton blue');
  s = await boot(null, { rowPalette: 'airport', savedAt: T0 });
  assert.equal(s.attrs['data-fids-row-palette'], undefined, 'no airport config: nothing chosen');
  // the review switch still decides one load
  s = await boot({ rowPalette: '', updatedAt: T0 }, null, '?rowpal=on');
  assert.equal(s.attrs['data-fids-row-palette'], 'airport');
  s = await boot({ rowPalette: 'airport', updatedAt: T0 }, null, '?rowpal=off');
  assert.equal(s.attrs['data-fids-row-palette'], undefined);
  // the airport turns them off, then on again: the next read of its config (the 10 s poll) follows it
  s = await boot({ rowPalette: 'airport', updatedAt: T0 }, null);
  assert.equal(s.attrs['data-fids-row-palette-state'], 'rows');
  s.cloudSet({ rowPalette: '' });
  await s.refresh('YQM');
  assert.equal(s.attrs['data-fids-row-palette'], undefined, 'off on this screen');
  assert.equal(s.attrs['data-fids-row-palette-state'], undefined);
  assert.deepEqual(s.vars, {}, 'the theme rows are back');
  s.cloudSet({ rowPalette: 'airport' });
  await s.refresh('YQM');
  assert.equal(s.attrs['data-fids-row-palette-state'], 'rows', 'and on again');

  // the reader: airport only when the airport config itself says airport
  const of = new Function(fn('_fidsAirportRowPalOf') + '\nreturn _fidsAirportRowPalOf;')();
  assert.equal(of({ rowPalette: 'airport' }), 'airport');
  for (const cfg of [null, undefined, {}, { rowPalette: '' }, { rowPalette: 'Airport' }, { rowPalette: 'on' }, { rowPalette: true }]) assert.equal(of(cfg), '', JSON.stringify(cfg));
  // read from the cloud copy itself: never getAirportConfig (a per-browser override would win), _pref or storage
  const reader = fn('_fidsAirportRowPal');
  assert.match(reader, /_airportConfigCache\[norm\]/);
  assert.doesNotMatch(reader, /getAirportConfig|_pref|localStorage/);
});

test('an all red logo (Calgary) paints no row: only the column titles take its red, and the body says why', () => {
  const b = board({ ap: 'YYC', registry: { YYC: BAND.YYC } });
  b.setting('airport'); b.paint();
  assert.equal(b.attrs['data-fids-row-palette-state'], 'head', 'the rows keep the theme');
  assert.equal(b.attrs['data-fids-row-palette-why'], 'status', 'a red row reads as Cancelled');
  assert.equal(b.attrs['data-fids-row-palette-colour'], BAND.YYC[0].toLowerCase(), 'the red of the titles');
  assert.equal(b.vars['--fids-rowpal-odd'], undefined);
  assert.equal(b.vars['--fids-rowpal-even'], undefined);
  assert.match(b.vars['--fids-rowpal-head'] || '', /^#[0-9a-f]{6}$/i, 'the column titles');
  assert.ok(ratio('#ffffff', b.vars['--fids-rowpal-head']) >= 7, 'white reads on them at 7 to 1');
  // the rules: in the head state only the column titles are painted
  for (const r of rules(block())) for (const s of r.sels) {
    if (/data-fids-row-palette-state="head"/.test(s)) assert.match(s, /#fidsTable thead th$/, s.slice(0, 120));
  }
});

// ═══ the rules ══════════════════════════════════════════════════════════════

test('the rules are keyed on the attribute, leave every status row alone, and beat the custom palette', () => {
  const BLOCK = block();
  const rs = rules(BLOCK);
  assert.ok(rs.length >= 8, rs.length + ' rules');
  let rowSels = 0, headSels = 0;
  for (const r of rs) {
    for (const s of r.sels) {
      if (/#fidsTable tbody tr/.test(s)) {
        rowSels++;
        for (const st of STATES) assert.ok(s.includes(':not(.' + st + ')'), 'a row rule must exempt .' + st + ': ' + s.slice(0, 160));
        assert.ok(ids(s) >= 6, 'six id levels or more, one above the custom palette painter: ' + ids(s));
        assert.match(s, /\[data-fids-row-palette-state="rows"\]/, 'rows are painted only in the rows state');
        assert.doesNotMatch(s, /gate-changed-badge(?!\))|\.dest-iata(?![-\w)])|fids-dayplus|logo-monogram/, 'the badge, the code, the pill and the tiles keep their own painters');
      } else {
        assert.match(s, /#fidsTable thead th$/, 'the only other target is the column titles: ' + s);
        headSels++;
      }
    }
    // the row grounds set background-color only: the rail and the Orlando pattern stay on them
    if (r.sels.some((s) => /tbody tr/.test(s))) assert.doesNotMatch(r.body, /(^|;|\s)background(-image)?\s*:/, r.body);
  }
  assert.ok(rowSels >= 10 && headSels === 2, rowSels + ' row selectors, ' + headSels + ' title selectors');
  // the white of the words leaves the badge, the code and the weather icons out
  const white = rs.find((r) => /color: #ffffff !important/.test(r.body) && r.sels.some((s) => /td \*/.test(s)));
  assert.ok(white, 'the words are white');
  assert.match(white.sels.find((s) => /td \*/.test(s)), /td \*:not\(\.gate-changed-badge\):not\(\.dest-iata\):not\(\.dest-iata-sep\):not\(\.fids-wx-cell\)$/);
  assert.doesNotMatch(BLOCK.replace(/\/\*[\s\S]*?\*\//g, ''), /-webkit-text-fill-color/, 'no inherited fill: the badge and the code keep their own ink');
  // the status words and times outrank that white whatever their class count
  for (const r of rs) if (/var\(--fids-rowpal-(amber|green|rev)\)/.test(r.body)) for (const s of r.sels) assert.ok(ids(s) > ids(white.sels[0]), s.slice(0, 80));
  // the block sits in the file, never at its end (other tests read the last section to the end)
  assert.ok(CSS.indexOf(BLOCK) + BLOCK.length < CSS.length - 1000);
  assert.ok(CSS.indexOf(BLOCK) < CSS.lastIndexOf('\n/* ── '), 'a later section follows it');
  // no word is drawn by CSS
  assert.doesNotMatch(BLOCK, /content:\s*['"][^'"]+['"]/);
});

// ═══ the grounds come from the band palette ═════════════════════════════════

test('the grounds derive from the band palette: the same logo colours the banner wears', () => {
  const rs = rules(block());
  const ground = (re) => rs.find((r) => r.sels.every((s) => re.test(s)));
  assert.match(ground(/tbody tr:not\([^)]*\)(:not\([^)]*\))*$/).body, /background-color: var\(--fids-rowpal-odd\) !important;/);
  assert.match(ground(/:nth-child\(even\)$/).body, /background-color: var\(--fids-rowpal-even\) !important;/);
  assert.match(ground(/thead th$/).body, /background-color: var\(--fids-rowpal-head\) !important;/);
  // one reader for the logo palette: the banner and the rows share the cache key and the read
  assert.match(fn('_autoBandPalette'), /var logo = _fidsAirportLogoUrl\(ap\);/);
  assert.match(fn('_autoBandPalette'), /var cachedPal = _fidsLogoPaletteCached\(ap, logo\);/);
  assert.match(fn('_autoBandPalette'), /_fidsLogoPaletteRead\(ap, logo, function \(pal\) \{/);
  assert.match(fn('_fidsLogoPaletteCached'), /localStorage\.getItem\('fids_logo_palette3_' \+ ap\)/);
  // the airport colours, not a holiday band laid over the banner for a day
  assert.doesNotMatch(fn('_fidsRowPalSource'), /HOLIDAY_BAND/);

  // the variables the painter writes are the plan of that palette, and every
  // ground is a band colour of the logo moved along its own hue
  const L = lib();
  const b = board({ store: warm('YQM', BAND.YQM), cfg: { logo: { url: LOGO } } });
  b.setting('airport'); b.paint();
  const p = L.plan(BAND.YQM);
  assert.equal(b.vars['--fids-rowpal-odd'], p.odd);
  assert.equal(b.vars['--fids-rowpal-even'], p.even);
  assert.equal(b.vars['--fids-rowpal-head'], p.head);
  let painted = 0;
  for (const [ap, pal] of Object.entries(BAND)) {
    if (!pal) continue;
    const q = L.plan(pal);
    assert.ok(q, ap + ' gets a plan');
    if (!q.rows) continue;
    painted++;
    assert.ok(pal.map((c) => c.toLowerCase()).includes(q.main), ap + ': the rows take a band colour of the logo');
    for (const g of [q.odd, q.even, q.head]) {
      const dh = Math.abs(hue(g) - hue(q.main));
      assert.ok(Math.min(dh, 360 - dh) <= 3, ap + ': ' + g + ' keeps the hue of ' + q.main);
    }
    // the lighter row near L* 23.7 whatever the logo (MSP is darker than that and is lifted), the darker 8 to 10 below
    assert.ok(lstar(q.even) >= 22.5 && lstar(q.even) <= 24.5, ap + ' even L* ' + lstar(q.even).toFixed(1));
    const dl = lstar(q.even) - lstar(q.odd);
    assert.ok(dl >= 8 && dl <= 10, ap + ' step ' + dl.toFixed(1));
    assert.ok(ratio('#ffffff', q.even) >= 10, ap + ': white on the lighter row ' + ratio('#ffffff', q.even).toFixed(2));
    assert.ok(ratio('#FFB000', q.even) >= 6, ap + ': the grammar amber itself ' + ratio('#FFB000', q.even).toFixed(2));
  }
  assert.ok(painted >= 30, painted + ' fixture airports paint their rows');

  // a stored banner palette and the registry come first, as they do for the banner
  const own = board({ store: Object.assign(warm('YQM', BAND.YQM), { fids_banner_palette_YQM: JSON.stringify(BAND.SEA) }), cfg: { logo: { url: LOGO } } });
  own.setting('airport'); own.paint();
  assert.equal(own.attrs['data-fids-row-palette-colour'], BAND.SEA[0].toLowerCase());
  const reg = board({ registry: { YQM: BAND.MSP } });
  reg.setting('airport'); reg.paint();
  assert.equal(reg.attrs['data-fids-row-palette-colour'], BAND.MSP[0].toLowerCase());
  // a cached palette of another logo is not this one
  const stale = board({ store: { fids_logo_palette3_YQM: JSON.stringify({ url: 'https://assets.example/old.svg', pal: BAND.SEA }) }, cfg: { logo: { url: LOGO } } });
  stale.setting('airport'); stale.paint();
  assert.equal(stale.attrs['data-fids-row-palette-state'], 'wait', 'it reads the logo the config names');
});

test('a cold screen reads the logo once, keeps the theme rows meanwhile, then paints', () => {
  const b = board({ cfg: { logo: { url: LOGO } } });
  b.setting('airport');
  assert.equal(b.paint(), true);
  assert.equal(b.attrs['data-fids-row-palette-state'], 'wait');
  assert.deepEqual(b.vars, {}, 'the theme rows stay while the logo is read');
  assert.equal(b.reads.length, 1);
  assert.equal(b.reads[0].url, LOGO);
  b.paint(); b.paint();
  assert.equal(b.reads.length, 1, 'one read, however many passes ask');
  b.reads[0].cb(BAND.YQM);
  assert.equal(JSON.parse(b.ls.get('fids_logo_palette3_YQM')).url, LOGO, 'cached against that logo, for the banner too');
  assert.equal(b.renders.length, 1, 'the board is drawn again once the palette is in');
  assert.equal(b.paint(), true);
  assert.equal(b.attrs['data-fids-row-palette-state'], 'rows');
  // a logo that gives nothing: the theme rows, and the body says so
  const n = board({ ap: 'AUS', cfg: { logo: { url: LOGO } } });
  n.setting('airport'); n.paint();
  n.reads[0].cb(null);
  n.paint();
  assert.equal(n.attrs['data-fids-row-palette-state'], 'none');
  assert.deepEqual(n.vars, {});
  // no logo at all: nothing visible, nothing invented
  const none = board({ ap: 'AUS' });
  none.setting('airport'); none.paint();
  assert.equal(none.attrs['data-fids-row-palette-state'], 'none');
  assert.deepEqual(none.vars, {});
  assert.equal(none.reads.length, 0);
});

// ═══ the inks hold 7 to 1 ═══════════════════════════════════════════════════

test('every word on the rows reads at 7 to 1 on both grounds: red, blue, green and yellow heavy palettes', () => {
  const L = lib();
  const inksOf = (p) => ['#ffffff', p.amber, p.green, p.rev];
  const check = (name, p) => {
    for (const g of [p.odd, p.even]) for (const ink of inksOf(p)) {
      assert.ok(ratio(ink, g) >= 7, name + ': ' + ink + ' on ' + g + ' is ' + ratio(ink, g).toFixed(2) + ' to 1');
    }
    assert.ok(ratio('#ffffff', p.head) >= 7, name + ': the column titles ' + ratio('#ffffff', p.head).toFixed(2));
  };
  // RED: an all red logo paints no row (a red row reads as Cancelled), only the column titles
  for (const ap of ['YYC', 'YYZ', 'YUL']) {
    const p = L.plan(BAND[ap]);
    assert.equal(p.rows, false, ap + ': no red row');
    assert.equal(p.why, 'status');
    assert.equal(p.held, BAND[ap][0].toLowerCase(), ap + ': the titles take band 1');
    assert.ok(ratio('#ffffff', p.head) >= 7, ap + ': white on the titles ' + ratio('#ffffff', p.head).toFixed(2));
  }
  // a red led logo paints its other colour
  const ord = L.plan(BAND.ORD);
  assert.equal(ord.rows, true);
  assert.equal(ord.main, BAND.ORD[3].toLowerCase(), 'the blue of the logo, not its red');
  check('ORD', ord);
  // BLUE: Moncton navy, the near black navy of Minneapolis lifted to the same depth
  check('YQM', L.plan(BAND.YQM));
  check('MSP', L.plan(BAND.MSP));
  // GREEN: a deep true green paints, and its Early green still reads on it
  for (const ap of ['SEA', 'YHU', 'DUB']) {
    const p = L.plan(BAND[ap]);
    assert.equal(p.rows, true, ap + ' paints');
    check(ap, p);
    assert.ok(hue(p.green) > 120 && hue(p.green) < 160, 'Early stays green: ' + p.green);
  }
  // YELLOW HEAVY: the gold of Orlando and the yellow of LaGuardia never paint a row; the teal and the blue do
  for (const ap of ['MCO', 'LGA', 'EWR']) {
    const p = L.plan(BAND[ap]);
    assert.equal(p.rows, true, ap);
    assert.ok(hue(p.even) > 180, ap + ': ' + p.even + ' is not the yellow');
    check(ap, p);
  }
  // and every fixture airport that paints
  for (const [ap, pal] of Object.entries(BAND)) { if (!pal) continue; const p = L.plan(pal); if (p && p.rows) check(ap, p); }
  // the inks keep the grammar colours, only lifted: amber stays amber, the revised time its orange
  const y = L.plan(BAND.YQM);
  assert.ok(hue(y.amber) >= 35 && hue(y.amber) <= 50, y.amber);
  assert.ok(hue(y.rev) >= 28 && hue(y.rev) <= 40, y.rev);
  // CSS: the superseded time keeps 8 to 1 at its dimmer opacity, the portrait time is not dimmed
  const BLOCK = block();
  assert.match(BLOCK, /td\.td-time-sched\.is-revised \{\s*opacity: 0\.85 !important;/);
  assert.match(BLOCK, /td\.td-status \.fids-status-rev \{\s*opacity: 1 !important;/);
  // typed airline names in their own colour meet the same floor on these rows
  assert.match(CORE, /const _nameFloor = \(document\.body\.getAttribute\('data-fids-row-palette-state'\) === 'rows'\) \? FIDS_ROWPAL_INK : 4\.5;/);
  assert.match(CORE, /c !== null && c >= _nameFloor; \}\)\) _brandColor = '';/);
});

test('what may not paint a row: reds, browns, olives, wines and plums, and greys', () => {
  const L = lib();
  // deep reds pass a lightness test, so the guard judges the shade that paints, with no floor
  for (const c of ['#5d000d', '#4a0010', '#3d0a12', '#b30000', '#870013']) assert.equal(L.refusal(c), 'warm', c);
  // wine and plum are not in the red hue band, but sit within dE76 60 of a Cancelled or Diverted red
  for (const c of ['#8b1a4a', '#650054', '#a40087']) assert.equal(L.refusal(c), 'red', c);
  // ambers and golds darken into brown, yellow greens into olive
  for (const c of ['#ffb114', '#ef9600', '#fbca00', '#812a00', '#76bd21', '#97e000', '#96c262']) assert.equal(L.refusal(c), 'warm', c);
  // greys, black, silver and the grey band of Moncton read as past flights
  for (const c of ['#000000', '#333333', '#c0c0c0', '#5b5b65', '#d5d5eb', '#0b1220']) assert.equal(L.refusal(c), 'grey', c);
  // so does a muted steel blue: its lighter stripe holds C* 12, and its darker
  // one lands within dE76 6 of the slate of the past flight rows (#262D36)
  assert.equal(L.slate, '#262D36', 'the slate of the Departed, Arrived and Gate closed rows');
  assert.equal(L.minSlateDE, 6);
  for (const c of ['#3e5f7a', '#4a6a8a', '#36485d']) {
    assert.equal(L.refusal(c), 'grey', c);
    assert.ok(L.dE(L.shade(c, L.evenL - L.step), L.slate) < 6, c + ': its darker stripe sits on the slate');
  }
  // a deep true green, teal green, blue, indigo and purple may paint
  for (const c of ['#2d7e00', '#329a3d', '#004131', '#00426f', '#001338', '#3920a7', '#48117d']) assert.equal(L.refusal(c), '', c);
  // and a mid teal and a turquoise: darkened to the odd rows they fall under
  // C* 12, and stay a teal, far off the slate
  for (const c of ['#2999a3', '#40e0d0']) {
    assert.equal(L.refusal(c), '', c);
    const odd = L.shade(c, L.evenL - L.step);
    assert.ok(L.lab(odd)[3] < 12 && L.dE(odd, L.slate) >= 10, c + ': ' + odd + ' is C* ' + L.lab(odd)[3].toFixed(1) + ', dE76 ' + L.dE(odd, L.slate).toFixed(1) + ' from the slate');
  }
  // every ground that paints holds those lines, on both rows: off the reds,
  // off the warm hues, and off the slate of a past flight; the lighter one
  // keeps C* 12 too
  assert.equal(L.minC, 12, 'the grey line, C* 12');
  for (const [ap, pal] of Object.entries(BAND)) {
    const p = pal && L.plan(pal);
    if (!p || !p.rows) continue;
    for (const g of [p.odd, p.even]) {
      for (const red of L.reds) assert.ok(L.dE(g, red) >= 60, ap + ': ' + g + ' is dE76 ' + L.dE(g, red).toFixed(1) + ' from ' + red);
      assert.ok(L.dE(g, L.slate) >= 6, ap + ': ' + g + ' is dE76 ' + L.dE(g, L.slate).toFixed(1) + ' from the slate');
      const h = hue(g);
      assert.ok(h >= 95 && h < 340, ap + ': ' + g + ' is not a warm hue (' + h.toFixed(1) + ')');
    }
    assert.ok(L.lab(p.even)[3] >= 12, ap + ': ' + p.even + ' has colour (C* ' + L.lab(p.even)[3].toFixed(1) + ')');
  }
  // and on a sweep of the colour cube: wherever a colour may paint, the logo
  // colour and the lighter stripe hold C* 12, and the darker stripe stays
  // dE76 6 off the slate
  const steps = Array.from({ length: 16 }, (_, i) => i * 17);
  let swept = 0;
  for (const r of steps) for (const g of steps) for (const b of steps) {
    const c = '#' + [r, g, b].map((x) => x.toString(16).padStart(2, '0')).join('');
    if (L.refusal(c)) continue;
    swept++;
    const even = L.shade(c, L.evenL), odd = L.shade(c, L.evenL - L.step);
    assert.ok(L.lab(c)[3] >= 12, c + ' may paint, but it is C* ' + L.lab(c)[3].toFixed(1));
    assert.ok(L.lab(even)[3] >= 12, c + ' may paint, but its lighter stripe ' + even + ' is C* ' + L.lab(even)[3].toFixed(1));
    assert.ok(L.dE(odd, L.slate) >= 6, c + ' may paint, but its darker stripe ' + odd + ' is dE76 ' + L.dE(odd, L.slate).toFixed(1) + ' from the slate');
  }
  assert.ok(swept >= 300, swept + ' colours of the sweep may paint');
  // a logo of greys only changes nothing at all
  assert.equal(L.plan(['#000000', '#333333', '#c0c0c0', '#5b5b65']), null);
});

// ═══ the review switch ══════════════════════════════════════════════════════

test('?rowpal=on and ?rowpal=off decide it for one load, for review', () => {
  const on = board({ search: '?ap=YQM&rowpal=on', store: warm('YQM', BAND.YQM), cfg: { logo: { url: LOGO } } });
  assert.equal(on.setting(undefined), true, 'on, with nothing chosen anywhere');
  assert.equal(on.attrs['data-fids-row-palette'], 'airport');
  on.paint();
  assert.equal(on.attrs['data-fids-row-palette-state'], 'rows');
  const off = board({ search: '?rowpal=OFF', store: warm('YQM', BAND.YQM), cfg: { logo: { url: LOGO } } });
  assert.equal(off.setting('airport'), false, 'off, over the airport choice');
  assert.equal(off.attrs['data-fids-row-palette'], undefined);
  for (const q of ['?rowpal=', '?rowpal=a', '?rowpal=1', '?rowpal=<b>']) {
    assert.equal(board({ search: q }).setting(''), false, q + ' is ignored');
    assert.equal(board({ search: q }).setting('airport'), true, q + ' is ignored');
  }
});
