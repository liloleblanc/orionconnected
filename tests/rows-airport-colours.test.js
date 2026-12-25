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
// v24280 - A FINISHED SET OF COLOURS PICKED FOR THE ROWS (rowColours) stands
// over all that: the last part of this file. The sample of the settings page
// is kept as it was shown, and the boards paint what is kept.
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
  line(/const ROW_COLOURS_WAYS = [^\n]+/, PROXY), fn('rowColoursOf', PROXY),
  afn('handlePutAirport', PROXY),
  // v24290: the save tells the brain of the airport (tests/airport-brain.test.js)
  'async function brainPoke() {}'].join('\n');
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

// ═══ A FINISHED SET PICKED FOR THE ROWS (rowColours, v24280) ════════════════

const PICK = { way: 'match', option: 'brighter', from: '#0060a9', logo: LOGO, odd: '#003b69', even: '#005089', head: '#00284a', words: '#ffffff', touch: '#8fd0ff', touch2: '#f5a623', line: ['#0060a9', '#78be20'] };
const OWN_PICK = { way: 'own', option: 'own', odd: '#f2f2ea', even: '#12324f', head: '#8fb7d9', words: '#1a2b3c', touch: '', touch2: '', line: [] };
const without = (o, ...keys) => { const c = { ...o }; keys.forEach((k) => delete c[k]); return c; };
// what is a set, and what is not: the server and the boards must agree on each
const GOOD = {
  'the colour of the logo': PICK,
  'its opposite, four lines': { ...PICK, way: 'complement', option: 'two-tone', line: ['#0060a9', '#78be20', '#f5a623', '#7b2d8b'] },
  'a dark board with a touch, no line': { ...PICK, way: 'accent', option: 'dark-rows', touch2: '', line: [] },
  'one colour, with no logo': without({ ...PICK, way: 'one' }, 'logo'),
  'all colours of their own': OWN_PICK,
  'a logo of this site': { ...PICK, logo: '/logos/airports/mark-CYQM-colour.svg?v=1' },
};
const BAD = {
  'a list': [], 'a word': 'match', 'a number': 4, 'yes': true, 'nothing in it': {},
  'a way nobody knows': { ...PICK, way: 'rainbow' },
  'a key nobody knows': { ...PICK, night: '#000000' },
  'the colour it came from, missing': without(PICK, 'from'),
  'the colour it came from, on a set of its own': { ...OWN_PICK, from: '#0060a9' },
  'the logo, missing': without(PICK, 'logo'),
  'a logo on one colour': { ...PICK, way: 'one' },
  'a logo too long': { ...PICK, logo: 'https://assets.example/' + 'a'.repeat(500) },
  'a logo that closes its quotes': { ...PICK, logo: 'https://assets.example/a"><b' },
  'no row': without(PICK, 'even'),
  'no words': { ...PICK, words: '' },
  'a short colour': { ...PICK, odd: '#036' },
  'a colour in capitals': { ...PICK, odd: '#003B69' },
  'a colour with more behind it': { ...PICK, head: '#00284a;background:url(x)' },
  'a named colour': { ...PICK, touch: 'red' },
  'no touch at all': without(PICK, 'touch'),
  'a touch that is null': { ...PICK, touch2: null },
  'no line': without(PICK, 'line'),
  'five lines': { ...PICK, line: Array(5).fill('#0060a9') },
  'a line that is no colour': { ...PICK, line: ['#0060a9', ''] },
  'a line that is a word': { ...PICK, line: '#0060a9' },
  'an option with a space': { ...PICK, option: 'two tone' },
  'an option too long': { ...PICK, option: 'a'.repeat(25) },
  'no option': { ...PICK, option: '' },
};

// the code of a set, lifted: what it needs is in the planner above
const SET_SRC = () => [v('FIDS_ROWSET_WAYS'), v('FIDS_ROWSET_DARK'), fn('_fidsRowSetOf'), fn('_fidsOkOf'), fn('_fidsOkHex'), fn('_fidsRowSetInk'), fn('_fidsRowSetCode'), fn('_fidsRowSetTouch'), fn('_fidsRowSetPlan')].join('\n');
const sets = () => new Function(PLANNER() + '\n' + SET_SRC() + '\nreturn { of: _fidsRowSetOf, plan: _fidsRowSetPlan, touch: _fidsRowSetTouch, code: _fidsRowSetCode, ink: _fidsRowSetInk };')();

test('a set picked for the rows: the server keeps exactly that shape, says why not, and hands it out', async () => {
  for (const [what, set] of Object.entries(GOOD)) {
    const w = worker({ theme: 'mist', rowPalette: 'airport', floor: 'classic', updatedAt: 1 });
    const r = await w.put({ rowColours: set, theme: '' });
    assert.equal(r.status, 200, what + ' ' + JSON.stringify(await r.json()));
    assert.deepEqual(w.kept().rowColours, set, what + ' is kept as it was shown');
    assert.equal(w.kept().rowPalette, '', 'the older row choice gives way to it');
    assert.deepEqual([w.kept().theme, w.kept().floor], ['', 'classic']);
  }
  for (const [what, set] of Object.entries(BAD)) {
    const w = worker({ theme: 'mist', rowPalette: 'airport', rowColours: PICK, updatedAt: 1 }), before = JSON.stringify(w.kept());
    const r = await w.put({ rowColours: set, theme: '' }), said = await r.json();
    assert.equal(r.status, 400, what);
    assert.match(String(said.error), /^The row colours were not saved: [a-z"]/, what);
    assert.equal(JSON.stringify(w.kept()), before, what + ': nothing at all is changed');
  }
  // null takes it off, whatever stood there; and a save of something else leaves it
  const w = worker({ rowColours: PICK, updatedAt: 1 });
  await w.put({ floor: 'classic' });
  assert.deepEqual(w.kept().rowColours, PICK);
  let r = await w.put({ rowColours: null, rowPalette: '', theme: '' });
  assert.equal(r.status, 200);
  assert.equal('rowColours' in w.kept(), false, 'back to usual leaves nothing behind');
  assert.deepEqual([w.kept().rowPalette, w.kept().theme], ['', '']);
  // the older choice alone can still be made, and does not come with a set
  await w.put({ rowPalette: 'airport' });
  assert.deepEqual([w.kept().rowPalette, w.kept().rowColours], ['airport', undefined]);
  // the same people as the other colours of the airport
  for (const role of ['operator', 'viewer']) {
    r = await w.put({ rowColours: PICK }, role);
    assert.equal(r.status, 403, role);
    assert.equal(w.kept().rowColours, undefined);
  }
  // the record is handed out whole to the boards
  assert.match(fn('handleGetAirport', PROXY), /return jsonResponse\(withoutNames\(JSON\.parse\(data\)\), 200, origin\)/);
});

test('the boards take a set of that shape and no other: an invalid one is nothing chosen', () => {
  const of = sets().of, server = new Function(line(/const ROW_COLOURS_WAYS = [^\n]+/, PROXY) + '\n' + fn('rowColoursOf', PROXY) + '\nreturn rowColoursOf;')();
  for (const [what, set] of Object.entries(GOOD)) { assert.equal(of(set), set, what); assert.deepEqual(server(set), { value: set }, what); }
  for (const [what, set] of Object.entries(BAD)) { assert.equal(of(set), null, what); assert.equal(typeof server(set).error, 'string', what); }
  for (const none of [null, undefined]) assert.equal(of(none), null);
  assert.deepEqual(server(null), { value: null });
});

test('what a set paints: every word at 4.5 to 1 or better, on any colours at all', () => {
  const S = sets(), near = (a, b) => rgb(a).every((x, i) => Math.abs(x - rgb(b)[i]) <= 1);
  // three tones of every family, dark to light, as a row and as a touch
  const tones = [];
  for (const r of [0, 64, 128, 192, 255]) for (const g of [0, 64, 128, 192, 255]) for (const b of [0, 64, 128, 192, 255]) tones.push('#' + [r, g, b].map((x) => x.toString(16).padStart(2, '0')).join(''));
  tones.forEach((ground, i) => {
    const touch = tones[(i * 37 + 11) % tones.length], even = tones[(i * 53 + 5) % tones.length];
    for (const set of [{ odd: ground, even, head: even, words: '#ffffff', touch, touch2: touch, line: [] }, { odd: ground, even, head: ground, words: '#0b1b2c', touch: '', touch2: '', line: [] }]) {
      const p = S.plan(set);
      [set.odd, set.even].forEach((g, k) => {
        for (const ink of ['words', 'old', 'code', 'gate', 'amber', 'green', 'rev']) assert.ok(ratio(p.on[k][ink], g) >= 4.5, ink + ' ' + p.on[k][ink] + ' on ' + g + ' is ' + ratio(p.on[k][ink], g).toFixed(2));
        // the words chosen are the words painted, wherever they read
        if (ratio(set.words, g) >= 4.5) assert.equal(p.on[k].words, set.words);
        // the lettering of an airline is the one made for that ground
        if (ratio('#ffffff', g) >= 4.5 || ratio('#0b1b2c', g) >= 4.5) assert.equal(p.on[k].art, ratio('#ffffff', g) >= 4.5 ? 'light' : 'dark', g);
        // a touch that reads is painted as it is; none is never the red of Cancelled
        if (set.touch) {
          const t = p.on[k].code, red = /^#c0(00|40)(00|40)$|^#ff(00|40)(00|40)$|^#80(00)(00)$/.test(set.touch);
          if (ratio(set.touch, g) >= 4.6 && !red) assert.ok(near(t, set.touch) || hue(set.touch) > 342 || hue(set.touch) < 14, set.touch + ' on ' + g + ' became ' + t);
          const c = rgb(t).map((x) => x / 255), most = Math.max(...c), least = Math.min(...c);
          assert.ok(!(hue(t) > 345 || hue(t) < 10) || (most - least) < 0.6, 'a red that reads as Cancelled: ' + t + ' from ' + set.touch + ' on ' + g);
          assert.equal(p.on[k].gate, t, 'the gate number has the second touch, read the same way');
        } else assert.equal(p.on[k].gate, p.on[k].words, 'with no second touch the gate number is a word of the row');
      });
      assert.ok(ratio(p.titles, set.head) >= 4.5, 'the titles ' + p.titles + ' on ' + set.head);
      assert.deepEqual([p.odd, p.even, p.head, p.edge], [set.odd, set.even, set.head, set.touch2], 'the grounds and the bar are the colours kept');
    }
  });
  // one light and one dark row: each has its own inks and its own lettering
  const p = S.plan(OWN_PICK);
  assert.deepEqual([p.on[0].words, p.on[1].words, p.on[0].art, p.on[1].art], ['#1a2b3c', '#ffffff', 'dark', 'light']);
  assert.deepEqual([p.on[0].amber, p.on[1].amber, p.on[0].green, p.on[1].green].map((c) => c.toLowerCase()), ['#956400', '#ffb000', '#0c7337', '#2fd467'], 'Boarding and Early, deep on the light row and bright on the dark one');
  // the inks of the sample the colours were chosen on (the same two steps, kept as they were then)
  assert.deepEqual([S.touch('#f5a623', '#12324f'), S.touch('#0072ce', '#e2eaf2'), S.touch('#c8102e', '#12324f'), S.code('#12324f'), S.code('#f2f2ea')], ['#f5a623', '#0066ba', '#e37c7a', '#b3d9fe', '#403f25']);
});

// One screen with a set: the record arrives, the schedule names a look or none,
// and the board is drawn (render runs the painter of the set, then the older
// one, as render() of fids-core.js does). type: what the page shows.
function picked({ rec = {}, look = '', search = '', type = 'main', store = {} } = {}) {
  const attrs = {}, vars = {}, ls = new Map(Object.entries(store)), writes = [];
  const body = {
    getAttribute: (k) => (Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null), setAttribute: (k, x) => { attrs[k] = String(x); }, removeAttribute: (k) => { delete attrs[k]; },
    style: { setProperty: (k, x) => { vars[k] = x; }, removeProperty: (k) => { delete vars[k]; } },
  };
  const g = {
    document: { body, getElementById: () => ({ value: 'YQM' }) }, window: { dispatchEvent: () => true }, location: { search }, URLSearchParams,
    localStorage: { getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, x) => { writes.push(k); ls.set(k, String(x)); } },
    CustomEvent: function () {}, setTimeout: () => 1, BANNER_PALETTE: { YQM: BAND.YQM }, fidsDeviceValue: () => null, _extractLogoPalette: () => {}, getAirportConfig: () => null,
  };
  const A = fn('applyAirportConfigToBoard'), at = A.indexOf('\n  try { _fidsRowPalSetting(_fidsAirportRowPal(iata)); } catch (eRp) {}'), to = A.indexOf('\n  try { if (_fidsRowSetChoose(iata, _dnT))');
  assert.ok(at > 0 && to > at, 'the set is chosen right after the older choice');
  const names = Object.keys(g);
  const api = new Function(...names, 'screenType', [
    'const _airportConfigCache = {};', fn('_normAirportCode'), PLANNER(), v('_bandPaletteBusy'), v('_bandPaletteWaiting'), v('_fidsRowPalRead'), v('_fidsRowPalLast'), v('FIDS_ROWPAL_VARS'),
    "var _lastTbodyHtml = 'rows on screen';", fn('_fidsAirportLogoUrl'), fn('_fidsLogoPaletteCached'), fn('_fidsLogoPaletteRead'), fn('_fidsRowPalSource'), fn('_fidsRowPalUrl'), fn('_fidsRowPalSetting'), fn('_fidsRowPalPaint'),
    fn('_fidsAirportRowPalOf'), fn('_fidsAirportRowPal'), SET_SRC(), fn('_fidsAirportRowSet'), fn('_fidsRowSetUrl'), v('_fidsRowSetNow'), fn('_fidsRowSetChoose'), v('_fidsRowSetOn'), v('_fidsRowSetLast'), fn('_fidsRowSetPaint'),
    'return { show: function (rec, _dnT, type) { var iata = "YQM"; if (type) screenType = type; _airportConfigCache.YQM = rec;' + A.slice(at, A.indexOf('\n', to + 1)) + '\n var a = _fidsRowSetPaint(); _fidsRowPalPaint(); var r = _lastTbodyHtml === ""; _lastTbodyHtml = "rows on screen"; return { changed: a, rebuilt: r, plan: _fidsRowSetOn }; } };',
  ].join('\n'))(...names.map((n) => g[n]), type);
  const r = { attrs, vars, writes, show: (a, b, c) => { const x = api.show(a, b || '', c); r.last = x; return x; } };
  r.show(rec, look);
  return r;
}
const isSet = (b) => b.attrs['data-fids-row-set'] === '1';
const isLogo = (b) => b.attrs['data-fids-row-palette-state'] === 'rows';

test('the set is painted over the older row choice, and taken off whole', () => {
  const b = picked({ rec: { theme: 'mist', rowPalette: 'airport', rowColours: PICK } });
  assert.ok(isSet(b) && !isLogo(b), 'the set alone');
  assert.equal(b.attrs['data-fids-row-palette'], undefined);
  assert.deepEqual([b.attrs['data-fids-row-edge'], b.attrs['data-fids-row-line']], ['1', '1']);
  const on = b.last.plan.on;
  assert.deepEqual(['odd', 'even', 'head', 'edge', 'odd-words', 'even-gate'].map((k) => b.vars['--fids-rowset-' + k]), [PICK.odd, PICK.even, PICK.head, PICK.touch2, on[0].words, on[1].gate]);
  assert.equal(b.vars['--fids-rowset-line'], 'linear-gradient(90deg, #0060a9 0% 50%, #78be20 50% 100%)', 'two colours, half each');
  assert.equal(b.last.rebuilt, true, 'the rows are built again, with the lettering of their new ground');
  // every variable the stylesheet reads is written
  for (const name of new Set(pickedBlock().match(/var\(--fids-rowset-[a-z0-9-]+/g).map((x) => x.slice(4)))) assert.ok(b.vars[name], name);
  // the same again: nothing to do
  assert.deepEqual([b.show({ theme: 'mist', rowColours: { ...PICK } }).changed, b.last.rebuilt], [false, false]);
  // a set with no bar and no line
  b.show({ theme: '', rowColours: OWN_PICK });
  assert.deepEqual([isSet(b), b.attrs['data-fids-row-edge'], b.attrs['data-fids-row-line'], b.vars['--fids-rowset-line'], b.vars['--fids-rowset-edge']], [true, undefined, undefined, undefined, undefined]);
  // back to usual: not one mark or variable left
  b.show({ theme: '', rowPalette: '' });
  assert.deepEqual([Object.keys(b.attrs), b.vars, b.last.plan], [[], {}, null]);
  // a gate or a belt shown by the same page has none of it
  b.show({ rowColours: PICK }); assert.ok(isSet(b));
  for (const type of ['gate', 'baggage']) { b.show({ rowColours: PICK }, '', type); assert.deepEqual([isSet(b), b.vars], [false, {}], type); b.show({ rowColours: PICK }, '', 'main'); assert.ok(isSet(b)); }
  assert.deepEqual(b.writes, [], 'and nothing is kept on the screen');
});

test('a record of any other shape is ignored: the theme, or the older choice, stands', () => {
  for (const [what, set] of Object.entries(BAD)) {
    let b = picked({ rec: { theme: 'mist', rowColours: set } });
    assert.deepEqual([Object.keys(b.attrs), b.vars], [[], {}], what);
    b = picked({ rec: { rowPalette: 'airport', rowColours: set } });
    assert.ok(!isSet(b) && isLogo(b), what + ': the rows in the logo colours stay');
  }
});

test('the set is the own look of the airport: a look the schedule names for the hour is drawn without it', () => {
  const rec = { theme: '', rowColours: PICK, dayNight: { enabled: true, day: '', night: 'tus-teal-deep', dayStart: '06:00', nightStart: '20:00' } };
  const b = picked({ rec, look: '' });
  assert.ok(isSet(b), 'by day, the airport itself');
  b.show(rec, 'tus-teal-deep');
  assert.deepEqual([isSet(b), b.vars], [false, {}], 'by night, the look named');
  b.show(rec, '');
  assert.ok(isSet(b), 'and back in the morning');
  // the older choice keeps its own habit: it stands over the look of the hour
  b.show({ rowPalette: 'airport' }, 'tus-teal-deep');
  assert.ok(isLogo(b));
  // the look handed over is the one the schedule named, read in the same function
  const A = fn('applyAirportConfigToBoard');
  assert.match(A, /var _dnT = _fidsDayNightTheme\(fidsDayNight\(iata\), iata\);\n\s*if \(_dnT\) _theme = _dnT;/);
  assert.ok(A.indexOf('var _dnT =') < A.indexOf('_fidsRowSetChoose(iata, _dnT)'));
  // and the check-in screens follow the same rule (tests/airport-colours.test.js)
});

test('?rowlook= paints a set for one load, strictly read, and ?rowpal= still shows the older choice', () => {
  const look = '?ap=YQM&rowlook=F2F2EA.12324f.8fb7d9.1a2b3c.-.f5a623.0060a9_78be20';
  for (const [rec, named] of [[{}, ''], [{ rowColours: PICK }, ''], [{ rowPalette: 'airport' }, 'mist'], [undefined, 'mist']]) {
    const b = picked({ rec, look: named, search: look });
    assert.ok(isSet(b) && !isLogo(b));
    assert.deepEqual(['odd', 'even', 'head', 'edge', 'line'].map((k) => b.vars['--fids-rowset-' + k]), ['#f2f2ea', '#12324f', '#8fb7d9', '#f5a623', 'linear-gradient(90deg, #0060a9 0% 50%, #78be20 50% 100%)']);
    assert.deepEqual(b.writes, [], 'nothing is stored');
  }
  const bare = picked({ search: '?rowlook=003b69.005089.00284a.ffffff.-.-.-' });
  assert.deepEqual([isSet(bare), bare.attrs['data-fids-row-edge'], bare.attrs['data-fids-row-line']], [true, undefined, undefined]);
  for (const bad of ['', '1', 'on', '003b69.005089.00284a.ffffff', '003b69.005089.00284a.ffffff.-.-', '003b69.005089.00284a.-.-.-.-', '#003b69.005089.00284a.ffffff.-.-.-', '003b69.005089.00284a.ffffff.-.-.-.-', '003b6.005089.00284a.ffffff.-.-.-', '003b69.005089.00284a.ffffff.-.-.0060a9_', '003b69.005089.00284a.ffffff.-.-.0060a9_0060a9_0060a9_0060a9_0060a9', '003b69.005089.00284a.ffffff.red.-.-', '003b69.005089.00284a.ffffff.-.-.-%0A', '003b69;x.005089.00284a.ffffff.-.-.-']) {
    const search = '?rowlook=' + bad.replace(/#/g, '%23');
    assert.equal(isSet(picked({ search })), false, bad + ' is ignored');
    assert.equal(picked({ rec: { rowColours: PICK }, search }).vars['--fids-rowset-odd'], PICK.odd, bad + ': the airport choice stands');
  }
  // the older review switch decides for its load, over a set
  const on = picked({ rec: { rowColours: PICK }, search: '?rowpal=on' });
  assert.ok(!isSet(on) && isLogo(on));
  const off = picked({ rec: { rowColours: PICK }, search: '?rowpal=off' });
  assert.deepEqual([Object.keys(off.attrs), off.vars], [[], {}]);
});

// The look the board resolves around the rows (applyAirportConfigToBoard, from
// the airport record to body[data-fids-theme]), run as it stands: page is the
// data-page of the body (gids, bids), named the look the schedule names now.
function lookOf({ rec = {}, search = '?ap=YQM', page = '', named = '' } = {}) {
  const A = fn('applyAirportConfigToBoard');
  const at = (a, b) => { const i = A.indexOf(a), j = A.indexOf(b, i); assert.ok(i > 0 && j > i, a); return A.slice(i, j); };
  const dataset = page ? { page } : {};
  return new Function('V2_AIRPORT_THEME', 'fidsDayNight', '_fidsDayNightTheme', 'document', 'location', 'URLSearchParams',
    'var iata = "YQM", _adminCfg = ' + JSON.stringify(rec) + ', _userCfg = null;\n' + at('  function _pref(field) {', '\n  // Board languages per airport')
    + '\n' + fn('_fidsRowSetUrl') + '\n' + at('  const _builtin = V2_AIRPORT_THEME[iata]', '  document.body.dataset.fidsLayout') + '\nreturn _theme;')(
    new Function(/const V2_AIRPORT_THEME = \{[\s\S]*?\n\};/.exec(CORE)[0] + '\nreturn V2_AIRPORT_THEME;')(),
    () => null, () => named, { body: { dataset } }, { search }, URLSearchParams);
}

test('the board opened before Save is the one Save gives: under ?rowlook= the stored look counts as none', () => {
  const draft = '?ap=YQM&rowlook=f5f8fb.e2eaf2.ffffff.0b1b2c.1e7eb8.1e7eb8.1e7eb8_2da4c4';
  const OWN = { rowOdd: '#004880', rowEven: '#8abcea', bg: '#474747', text: '#e1e1f9', hdr: '#5a1f7a', hdrText: '#ffffff', accent: '#2cb8d3' };
  for (const older of [{ theme: 'mist' }, { theme: 'tus-teal-deep' }, { theme: 'custom', customColors: OWN, rowPalette: 'airport' }, { theme: '' }, {}]) {
    // the Colours card saves theme '' (settings.js), the older colours kept
    const saved = { ...older, theme: '', rowColours: PICK, rowPalette: '' }, at = JSON.stringify(older).slice(0, 40);
    assert.equal(lookOf({ rec: older, search: draft }), lookOf({ rec: saved }), at);
    assert.equal(lookOf({ rec: older, search: draft }), 'tus-teal', at);
    // the stand pin of a look decides where nothing is stored, the same on both
    assert.equal(lookOf({ rec: older, search: draft + '&theme=mist' }), lookOf({ rec: saved, search: '?ap=YQM&theme=mist' }), at + ' pinned');
    // and the look the schedule names for the hour stands over both
    assert.equal(lookOf({ rec: older, search: draft, named: 'tus-teal-deep' }), lookOf({ rec: saved, named: 'tus-teal-deep' }), at + ' by night');
  }
  // without the address, or with one that is not a set, the stored look stands
  assert.equal(lookOf({ rec: { theme: 'mist' } }), 'mist');
  assert.equal(lookOf({ rec: { theme: 'custom', customColors: OWN } }), 'custom');
  for (const bad of ['?ap=YQM&rowlook=on', '?ap=YQM&rowlook=f5f8fb.e2eaf2.ffffff', '?ap=YQM&rowpal=off']) assert.equal(lookOf({ rec: { theme: 'mist' }, search: bad }), 'mist', bad);
  // a gate or a belt wears no set, and keeps its look
  for (const page of ['gids', 'bids']) assert.equal(lookOf({ rec: { theme: 'mist' }, search: draft, page }), 'mist', page);
});

function pickedBlock() {
  const at = CSS.indexOf('/* ── THE ROW COLOURS PICKED FOR AN AIRPORT (settings: Look, Colours)'), end = CSS.indexOf('\n/* ── ', at + 10);
  assert.ok(at > 0 && end > at, 'display-overrides.css must carry the block of the picked row colours');
  return CSS.slice(at, end);
}

test('the rules of a set: every status row is left alone, and nothing in the table makes a layer', () => {
  const rs = rules(pickedBlock()), all = rs.flatMap((r) => r.sels.map((s) => ({ s, body: r.body })));
  assert.ok(all.length >= 20, String(all.length));
  for (const { s, body } of all) {
    assert.match(s, /body\[data-fids-row-set\]/, s.slice(0, 90));
    if (/#fidsTable tbody tr/.test(s)) {
      for (const st of STATES) assert.ok(s.includes(':not(.' + st + ')'), 'a row rule must leave .' + st + ' alone: ' + s.slice(0, 200));
      assert.ok(ids(s) >= 6, s.slice(0, 90));
      assert.doesNotMatch(body, /(^|;|\s)background(-image)?\s*:/, 'the rail and the pattern of a row stay');
    }
    if (/#fidsTable/.test(s)) {
      // Safari leaves a layer inside the table blank over the planet, and a
      // column width never reaches it there
      assert.doesNotMatch(body, /(^|;|\s)(position|z-index|transform|filter|will-change|width|mix-blend-mode)\s*:/, s.slice(0, 90));
      for (const m of body.matchAll(/opacity:\s*([\d.]+)/g)) assert.equal(m[1], '1', s.slice(0, 90));
    } else assert.match(s, /\.content-area::before$/, 'the thin line alone is drawn outside the table');
  }
  // the words leave out what has an ink of its own
  const words = all.find((r) => /td \*:not/.test(r.s) && /var\(--rs-words\)/.test(r.body));
  for (const own of ['.gate-changed-badge', '.dest-iata', '.fids-dayplus', '.logo-monogram', '.fids-wx-cell']) assert.ok(words.s.includes(':not(' + own + ')'), own);
  // the touches and the status words outrank them, whatever their class count
  for (const r of all) if (/color: var\(--rs-(code|gate|old|amber|rev|green|dash)\)/.test(r.body)) assert.ok(ids(r.s) > ids(words.s), r.s.slice(0, 90));
  // the bar keeps the line every cell draws at its foot
  const foot = /html body #fidsTable tbody tr:not\(#_\) > td \{[^}]*box-shadow: (inset 0 -2px 0 rgba\([^)]*\)) !important/.exec(CSS);
  assert.ok(foot, 'the line at the foot of a cell');
  const bar = all.find((r) => /td:first-child$/.test(r.s));
  assert.ok(bar.s.includes('[data-fids-row-edge]') && bar.body.replace(/\s/g, '').includes(foot[1].replace(/\s/g, '')), bar.body);
  assert.ok(CSS.indexOf(pickedBlock()) > CSS.indexOf(block()), 'after the older one');
  // the words of the superseded time are not dimmed a second time by the Safari rules of the page
  assert.match(rd('fids-current/fids.html'), /body:not\(\[data-fids-row-set\]\) #fidsTable tbody tr' \+ STATUS \+ ' td\.td-time-sched\.is-revised'\]/);
});

test('the older choice paints what it painted: the rows in the logo colours are not touched by any of this', () => {
  const hash = (x) => require('node:crypto').createHash('sha256').update(x).digest('hex').slice(0, 16);
  const L = lib(), plans = Object.entries(BAND).map(([ap, pal]) => [ap, pal && L.plan(pal)]);
  assert.equal(hash(JSON.stringify(plans)), '0f4d12e9031a8519', 'the colours of every fixture airport');
  assert.equal(hash(JSON.stringify(rules(block()))), '28eebf3a15168923', 'and the rules that paint them');
  const before = board({ store: warm('YQM', BAND.YQM), cfg: { logo: { url: LOGO } } });
  before.setting('airport'); before.paint();
  const now = picked({ rec: { rowPalette: 'airport', logo: { url: LOGO } } });
  assert.deepEqual([now.attrs, now.vars], [before.attrs, before.vars], 'Moncton, with no set picked');
});
