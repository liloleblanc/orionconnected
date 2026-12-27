'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// THE CHECK-IN SCREEN IS A SISTER OF THE GATE AND THE FLIGHT LIST (v24277).
//
// It hangs beside them, so it is drawn with their art, words, typeface and
// colours (js/studio-render.js, CHECK-IN). The player page does not load
// fids-core.js, which is far too big for that, so what the boards keep in
// there is copied; every copy is held equal to its original here, and every
// picture it names is a file of the site. Then what the screen does: two
// languages at a time, no counters nobody chose, no empty band at the foot,
// the status in the row colours of the list, the winter snow on its days. And
// the other kinds of screen are drawn exactly as they were before it.
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const SITE = path.join(__dirname, '..', 'fids-current');
const read = (file) => fs.readFileSync(path.join(SITE, file), 'utf8');
// the page: the tables of shared-names.js on the window, as the player has them
const SHARED = {};
vm.runInNewContext(read('js/shared-names.js'), { window: SHARED });
Object.assign(globalThis, SHARED);
const Schema = require('../fids-current/js/studio-schema.js');
const Render = require('../fids-current/js/studio-render.js');
const Strings = require('../fids-current/js/board-strings.js');
const CORE = read('js/fids-core.js');
const CSS = read('css/studio-modules.css');
const T = Render.checkinTables;
const there = (url) => fs.existsSync(path.join(SITE, url.split('?')[0]));

// an object or a function as fids-core.js has it (strings, comments and
// regular expressions skipped)
function cut(start) {
  const at = CORE.indexOf(start);
  assert.ok(at >= 0 && CORE.indexOf(start, at + 1) === -1, start + ' is in fids-core.js, once');
  const open = CORE.indexOf('{', at);
  let end = open;
  for (let depth = 0; end < CORE.length; end++) {
    const ch = CORE[end];
    if (ch === "'" || ch === '"' || ch === '`') { for (end++; CORE[end] !== ch; end++) if (CORE[end] === '\\') end++; continue; }
    if (ch === '/' && CORE[end + 1] === '/') { end = CORE.indexOf('\n', end); continue; }
    if (ch === '/' && CORE[end + 1] === '*') { end = CORE.indexOf('*/', end) + 1; continue; }
    if (ch === '/' && /[=(,:!&|?]\s*$/.test(CORE.slice(Math.max(0, end - 6), end))) {
      for (end++; CORE[end] !== '/'; end++) {
        if (CORE[end] === '\\') end++;
        else if (CORE[end] === '[') for (; CORE[end] !== ']'; end++) if (CORE[end] === '\\') end++;
      }
      continue;
    }
    if (ch === '{') depth++; else if (ch === '}' && --depth === 0) break;
  }
  return { at, text: CORE.slice(at, end + 1), body: CORE.slice(open, end + 1) };
}
const table = (start) => vm.runInNewContext('(' + cut(start).body + ')');
const plain = (value) => JSON.parse(JSON.stringify(value));

const YQM = { id: 'yqm', iata: 'YQM', name: 'Greater Moncton Roméo LeBlanc International Airport', timezone: 'America/Moncton' };
const DEC20 = Date.parse('2026-12-20T17:20:05Z');
const ROWS = [
  ['AC 8657', 'Montréal (YUL)', '4', '1:45 PM', 'Final call'], ['PD 2254', 'Ottawa (YOW)', '3', '2:15 PM', 'On time'],
  ['AC 8661', 'Montréal (YUL)', '2', '5:30 PM', 'Delayed'], ['AC 651', 'Toronto (YYZ)', '—', '6:05 PM', 'Cancelled']
];
function screen(props, more) {
  const o = more || {};
  const doc = Schema.newDocument({ family: 'checkin', airport: o.airport || YQM });
  doc.modules.forEach((m, i) => { m.id = 'm' + i; Object.assign(m.props, (props || {})[m.type] || {}); });
  if (o.change) o.change(doc);
  const language = o.language || 'en';
  const html = Render.canvasHTML(doc, Object.assign({ airport: doc.airport, family: 'checkin', canvas: doc.canvas, language, direction: 'ltr', scene: 'default',
    clock: { time: '1:20pm', time24: '13:20', date: Strings.date(new Date(DEC20), language, { weekday: 'long', month: 'long', day: 'numeric' }, YQM.timezone), minutes: 800 },
    rows: { departures: ROWS, arrivals: [] }, nowMs: DEC20, strictWords: true }, o.context || {}));
  const parts = {};
  for (const m of html.matchAll(/<div class="canvas-module[^"]*" data-module-id="[^"]*" data-module-type="([^"]*)"[^>]*style="([^"]*)"/g)) {
    const at = (name) => Number(new RegExp('(?:^|;)' + name + ':([\\d.]+)%').exec(m[2])[1]);
    const next = html.indexOf('class="canvas-module', m.index + 20);
    parts[m[1]] = { x: at('left'), y: at('top'), w: at('width'), h: at('height'), html: html.slice(m.index, next === -1 ? undefined : html.lastIndexOf('<', next)) };
  }
  return { html, parts, doc };
}
const words = (html) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

// THE GATE SIGN ITSELF, asked for every airline: its own functions, cut from
// fids-core.js (as tests/gate-orbs-every-airline.test.js does), with the colours
// and the art they read.
const GATE = (() => {
  const between = (from, to) => { const at = CORE.indexOf(from), end = CORE.indexOf(to, at + from.length); assert.ok(at >= 0 && end > at, from); return CORE.slice(at, end) + ';'; };
  const w = {};
  new Function('window', read('data/airline-colors.js'))(w);
  new Function('window', read('js/shared-names.js'))(w);
  const body = ['const AIRLINE_BRAND = {', 'const AIRLINE_ACCENT = {', 'function getAirlineAccent(code) {', 'const CALLSIGN_TO_IATA = {', 'const IATA_TO_TILE_ICAO = {', 'const AIRLINE_NAME = {', 'const _AIRLINE_NAME_OVERRIDE = {',
    'window._CARD_COLOR_EMBLEMS = {', 'window._orbKeepsColour = function', 'window._BADGE_TILE_BRANDS = {', 'window._ORB_TILE_GROUNDS = {', 'window._ORB_TILE_LETTERS = {', 'window._GATE_ORB_LOOKS = {', 'window._orbInkOn = function',
    ['window._GATE_WHITE = ', '// THE ONE ANSWER FOR A GATE COLUMN.'], ['var RC2_STATUS = {', 'function _ocGroundOf(el) {'], 'window._gateColumnLook = function', 'window._gateOwnAccent = function',
    ['window._gateOrbNatural = function', 'var AIRLINE_EMBLEM_FILES = window._AIRLINE_EMBLEM_FILES = {'], 'var AIRLINE_EMBLEM_FILES = window._AIRLINE_EMBLEM_FILES = {', 'var GATE_TOP_ROUND_EMBLEM_FILES = {', 'function _designatorIata(code) {',
    'function _orbEmblemCarrier(code) {', 'function _airlineOrbEmblem(code) {', 'function _gateOrbArt(code) {', 'window._orbTileLettersOther = function', 'function _orbMono(code) {', 'function _orbRowArg(code, q) {']
    .map((part) => typeof part === 'string' ? '\n' + cut('\n' + (CORE.includes('\n' + part) ? '' : /(?:^|\n)([ \t]*)$/.exec(CORE.slice(0, CORE.indexOf(part)))[1]) + part).text + ';' : between(part[0], part[1])).join('\n');
  const own = new Function('window', 'var _TILE_DESIGNATOR_IATA = null;\n' + body + '\nreturn { accent: getAirlineAccent, fold: _orbEmblemCarrier };')(w);
  const long = (hex) => { const h = String(hex || '').toUpperCase(); return /^#[0-9A-F]{3}$/.test(h) ? '#' + h.slice(1).replace(/./g, '$&$&') : h; };
  // the regionals whose gate sign is the one of Air Canada
  const AS = { QK: 'AC', RV: 'AC' };
  return { w, spec: w.AIRLINE_BRAND_COLORS, codes: Object.keys(w.FIDS_SHARED_AIRLINE).filter((c) => /^[A-Z0-9]{2}$/.test(c)), of(code) {
    const c = AS[code] || code, look = w._gateColumnLook(c), parts = w._gateOrbParts(c), card = w._gateCardPaint(c, true);
    const style = parts.imgStyle || '', white = /invert\(1\)/.test(style), edge = /padding:0 !important/.test(parts.badge);
    const art = look.art && there(look.art) ? look.art : '';
    return { accent: long(own.accent(own.fold(c))), plate: card.kind === 'shade' ? '' : card.plate || card.file.replace(/^plate-|\.jpg$/g, ''), disc: long(look.ground), ink: long(look.inkSeen), art,
      how: !art ? '' : /object-fit:cover/.test(style) ? 'fill' : /scale\((?!1\))/.test(style) ? 'over' : edge ? (white ? 'full-ink' : 'full') : white ? 'ink' : 'mark', line: long((w.AIRLINE_BRAND_COLORS[c] || {}).r3) };
  } };
})();
const light = (hex) => { const n = parseInt(hex.slice(1), 16); return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) >= 120; };

test('the colours of each airline are those of its gate sign', () => {
  const spec = Object.assign(plain(table('\n  var BANNER_COLOR_SPEC = {')), plain(GATE.spec));
  for (const code of GATE.codes) {
    const { accent } = GATE.of(code), own = spec[code === 'QK' || code === 'RV' ? 'AC' : code];
    // the dark of the band: its ground, or its words where the ground is light
    const want = (accent + (own ? ' ' + (light(own.r1) ? own.r1Text : own.r1) : '')).toUpperCase();
    // an airline nothing is known of: the blue of the rule
    if (!T.colours[code]) { assert.equal(want, '#0033A1', code); continue; }
    assert.equal(T.colours[code], want, code);
  }
  assert.ok(Object.keys(T.colours).length > 200);
  for (const [code, own] of Object.entries(T.colours)) if (!GATE.codes.includes(code)) assert.equal(own.split(' ')[0], GATE.of(code).accent, code);
});

test('the cards of each airline are those of its gate sign: the plate, the discs, the emblem, the labels', () => {
  const css = read('css/display-overrides.css'), gids = read('gids.html') + css + read('css/gate-display.css');
  // what the stylesheet of the gate draws, which its functions do not say:
  // Flair has its letters, dark on the lime; the harp and the p are in their
  // own colours, not whitened
  const drawn = { F8: { ink: '#1C1C1C', how: '', art: '' }, FR: { how: 'mark' }, RK: { how: 'mark' }, PD: { how: 'mark', art: '/logos/airlines/canadian/porter/porter-p-navy.svg' } };
  assert.match(css, /\[data-gate-airline="FR"\] \.v2-fi-orbwrap img,[\s\S]{0,400}?filter: none !important/);
  assert.match(css, /\[data-gate-airline="PD"\][^{]*\.v2-fi-emblem-wrap[^{]*img\[src\*="porter-p\.svg"\] \{\s*content: url\('\/logos\/airlines\/canadian\/porter\/porter-p-navy\.svg'\)/);
  const files = {};
  for (const [name, row] of Object.entries(T.plates)) files[name] = row.split(' ');
  for (const code of GATE.codes) {
    const want = Object.assign(GATE.of(code), drawn[code]), card = T.cardOf(code);
    assert.equal(card.plate, '/textures/' + (want.plate ? files[want.plate][0] : 'ac-lines-plate.jpg?v=22904'), code + ': its plate');
    assert.deepEqual([card.disc, card.discInk], [want.disc, want.ink], code + ': its discs');
    assert.deepEqual([card.art, card.art && card.how], [want.art, want.art && 'is-' + want.how], code + ': its emblem');
    if (want.line && !T.labels[code]) assert.equal(card.line, want.line, code + ': the line under its labels');
    if (card.art) assert.ok(there(card.art), card.art);
  }
  // the plates: files of the site, over the colour and in the inks of the gate
  for (const [name, [file, base, ink, ok, warn, bad]] of Object.entries(files)) {
    assert.ok(there('/textures/' + file), file);
    assert.ok(gids.includes(file.split('?')[0]) || CORE.includes(file.split('?')[0]), file + ' is a plate of the gate');
    const at = css.search(new RegExp('--plate-base: *' + base + '[;} ]', 'i'));
    assert.ok(at !== -1 || base === '#0B0E14' || CORE.toUpperCase().includes(base), name + ' on ' + base);
    for (const colour of [ink, ok, warn, bad]) if (colour && colour !== '.') assert.ok(css.toUpperCase().includes(colour) || CORE.toUpperCase().includes(colour), name + ': ' + colour + ' is a colour of the gate');
  }
  assert.equal(T.flatBands, 'PD DL F8');
  // dark words on a light plate, white ones on a dark one
  const lum = (hex) => { const n = parseInt((hex.length === 4 ? hex.replace(/[^#]/g, '$&$&') : hex).slice(1), 16); return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255); };
  for (const name of ['aa-gradient', 'gold-wave', 'wave']) assert.ok(lum(files[name][2]) < 60, name);
  // the labels: readable on their tab
  for (const code of GATE.codes) { const c = T.cardOf(code); assert.ok(Math.abs(lum(c.label) - lum(c.labelInk)) > 70, code + ': ' + c.label + ' ' + c.labelInk); }
});

test('the first disc has the emblem of its airline on its ground, never a square tile; a code in letters where there is none', () => {
  const card = (code) => { const html = screen({ 'airline-brand': { airline: code } }, { context: { rows: { departures: [[code + ' 610', 'Calgary (YYC)', '1', '3:15 PM', 'On time']], arrivals: [] } } }).parts['flight-assignment'].html; return /<span class="ck-orb([^"]*)" style="([^"]*)">(.*?)<\/span>/.exec(html); };
  assert.match(card('WS')[0], /is-ink" style="--ck-disc:#00B2A9;--ck-disc-ink:#FFFFFF"><img src="\/logos\/symbols\/airlines\/WS-mono\.svg" alt="" style="filter:brightness\(0\) invert\(1\)"/);
  assert.match(card('PD')[0], /is-mark" style="--ck-disc:#F4EEE2|is-mark" style="--ck-disc:#FFFFFF/);
  assert.match(card('PD')[0], /porter-p-navy\.svg/);
  assert.doesNotMatch(card('PD')[0], /filter:/);
  for (const code of GATE.codes) assert.equal(T.cardOf(code).white, /ink$/.test(T.cardOf(code).how), code);
  assert.match(card('F8')[0], /--ck-disc-ink:#1C1C1C"><b>F8<\/b>/);
  // round, unless the screen is square (v24287: --ck-round is 0 there)
  assert.match(CSS, /\.ck-orb\{[^}]*border-radius:calc\(50% \* var\(--ck-round,1\)\);overflow:hidden;/);
  // the colours of the plate and of its words come with it
  const lh = screen({ 'airline-brand': { airline: 'LH' } }, { context: { rows: { departures: [['LH 474', 'Frankfurt (FRA)', '1', '3:15 PM', 'On time']], arrivals: [] } } }).html;
  assert.match(lh, /--ck-plate:url\(\/textures\/plate-gold-wave\.jpg\?v=22904\);--ck-base:#0B0E14;--ck-blend:normal;--ck-ink:#12161D;/);
  assert.match(CSS, /\.ck-value\{[^}]*color:var\(--ck-ink\)/);
  assert.match(CSS, /\.ck-counter\.is-open b\{color:var\(--ck-ink\)/);
});

test('a change is told on the tab as on the gate sign: amber, and the new time amber too', () => {
  const one = (status) => screen({ 'airline-brand': { airline: 'WS' } }, { context: { rows: { departures: [['WS 610', 'Calgary (YYC)', '1', '3:15 PM', status]], arrivals: [] } } }).parts['flight-assignment'].html;
  const notes = (html) => [...html.matchAll(/ck-card-(\w+)"[\s\S]*?class="ck-label([^"]*)"/g)].filter((m) => /is-note/.test(m[2])).map((m) => m[1]);
  assert.deepEqual(notes(one('On time')), []);
  assert.deepEqual(notes(one('Boarding')), []);
  assert.deepEqual(notes(one('Delayed')), ['time', 'status']);
  assert.deepEqual(notes(one('Cancelled')), ['status']);
  assert.match(one('Delayed'), /class="ck-value is-warn" data-field="time"/);
  assert.doesNotMatch(one('Cancelled'), /is-warn" data-field="time"/);
  assert.match(CSS, /\.ck-label\.is-note\{background:#F5A623;[^}]*color:#14213A\}/);
  assert.match(CORE + read('gids.html') + read('css/display-overrides.css') + read('css/gate-display.css'), /#F5A623/i);
});

// the check-in screen of an airport whose record (the settings page) is in
const rowsOf = async (iata, record, at, props) => {
  // the page of the renderer is globalThis here: nothing is asked of the network
  const was = [globalThis.document, globalThis.fetch, globalThis.OrionStudioRender];
  let asked = '';
  globalThis.document = {};
  globalThis.fetch = async (url) => { asked = String(url); return { ok: true, status: 200, json: async () => record }; };
  try {
    delete require.cache[require.resolve('../fids-current/js/studio-render.js')];
    const own = require('../fids-current/js/studio-render.js');
    const doc = Schema.newDocument({ family: 'checkin', airport: { id: iata.toLowerCase(), iata, name: iata, timezone: (at || {}).zone === undefined ? 'America/Halifax' : at.zone } });
    doc.modules.forEach((m) => Object.assign(m.props, (props || {})[m.type] || {}));
    const draw = (ms) => own.canvasHTML(doc, { airport: doc.airport, family: 'checkin', canvas: doc.canvas, language: 'en', direction: 'ltr', scene: 'default', clock: { time: '1:20pm', time24: '13:20', date: 'Sunday', minutes: 800 }, rows: { departures: ROWS, arrivals: [] }, nowMs: ms || DEC20, strictWords: true });
    const before = draw();
    for (let i = 0; i < 20; i++) await new Promise((done) => setImmediate(done));
    return { before, html: draw(), asked, at: (at || {}).times ? at.times.map(draw) : [] };
  } finally { [globalThis.document, globalThis.fetch, globalThis.OrionStudioRender] = was; if (!was[0]) delete globalThis.document; delete require.cache[require.resolve('../fids-current/js/studio-render.js')]; }
};
const value = (html, name) => new RegExp('--ck-' + name + ':([^;"]*)').exec(html)[1];

test('the rows of a screen with no airline are those of the airport: its palette, its ink, the cut of a lettering and the colour of a code that are read there', async () => {
  const list = (read('css/flight-display.css') + read('css/display-overrides.css')).toUpperCase();
  for (const look of Object.values(T.looks)) for (const colour of look.split(' ')) assert.ok(list.includes(colour), colour + ' is a colour of the list');
  // Halifax: light rows, dark words
  const pale = { theme: 'custom', customColors: { rowOdd: '#C5D4F5', rowEven: '#BFD0A8', bg: '#FFFFFF', text: '#18181B' } };
  const yhz = await rowsOf('YHZ', pale);
  assert.match(yhz.asked, /\/api\/airport-config\/YHZ$/);
  assert.deepEqual(['odd', 'even', 'odd-ink', 'even-ink', 'odd-code', 'even-code'].map((n) => value(yhz.html, n)), ['#C5D4F5', '#BFD0A8', '#18181B', '#18181B', '#00235C', '#00235C']);
  const second = yhz.html.split('<div class="ck-row')[2];
  assert.ok(second.includes(SHARED.FIDS_SHARED_WORDMARK.PD[0]) && !second.includes(SHARED.FIDS_SHARED_WORDMARK.PD[1]), 'the dark cut on a light row');
  assert.equal(value(yhz.before, 'odd'), '#0B0236', 'a record still on its way: the quiet dark rows');
  // white words a palette would lose on its own light rows are not taken
  const lost = await rowsOf('YQB', { theme: 'custom', customColors: { rowOdd: '#F4F4F5', rowEven: '#E4E4E7', bg: '#FFFFFF', text: '#FFFFFF' } });
  assert.equal(value(lost.html, 'odd-ink'), '#111111');
  // colours kept under another look are not the look
  const teal = await rowsOf('YQY', { theme: 'tus-teal', customColors: pale.customColors });
  assert.deepEqual(['odd', 'even', 'odd-ink', 'odd-code', 'even-code'].map((n) => value(teal.html, n)), ['#1E7EB8', '#2DA4C4', '#FFFFFF', '#000814', '#000814'], 'both codes in one ink');
  assert.equal(value((await rowsOf('YQY', {})).html, 'odd'), '#1E7EB8', 'and with no look of its own it is the one of the list');
  for (const rule of [/\.ck-row\{[^}]*background:var\(--ck-odd\);color:var\(--ck-odd-ink\);--ck-code:var\(--ck-odd-code\)/, /\.ck-row\.is-even\{background:var\(--ck-even\);color:var\(--ck-even-ink\);--ck-code:var\(--ck-even-code\);--ck-gate:var\(--ck-even-gate\)\}/]) assert.match(CSS, rule);
});

test('the rows follow the airport\'s day and night schedule as the flight list does, with readable lettering in each look', async () => {
  // the rule of the list, its own functions at the same moment
  const zones = { YHZ: 'America/Halifax', YVR: 'America/Vancouver', NRT: 'Asia/Tokyo', YXX: '' };
  const list = (plan, iata, ms) => {
    const At = class extends Date { constructor(...a) { if (a.length) super(...a); else super(ms); } };
    const box = { window: {}, Date: At, AP: Object.fromEntries(Object.entries(zones).map(([k, tz]) => [k, { tz }])) };
    vm.createContext(box);
    vm.runInContext(CORE.slice(CORE.indexOf('var FIDS_DN_LOOKS = '), CORE.indexOf('function fidsDayNight(')) + cut('\nfunction _fidsDayNightPeriod(').text + cut('\nfunction _fidsDayNightTheme(').text
      + '\nthis.look = function (p, i) { var d = _fidsDayNightOf(p); return d ? _fidsDayNightTheme(d, i) : ""; };', box);
    return box.look(plan, iata);
  };
  const palette = { rowOdd: '#0B0236', rowEven: '#00285C', bg: '#0054A3', text: '#F2F2F2' };
  const looks = { ...Object.fromEntries(Object.entries(T.looks).map(([name, look]) => [name, look.split(' ')[0]])), custom: palette.rowOdd };
  const own = 'mist';   // the look of the airport with no schedule
  // across a day of winter and one of summer, to the minute of each change
  const times = ['2026-11-20T', '2026-07-03T'].flatMap((day) => ['00:00', '02:59', '03:00', '06:29', '06:30', '09:59', '10:00', '10:30', '11:00', '13:29', '13:30', '16:20', '20:59', '21:00', '21:59', '22:00', '23:30'].map((t) => Date.parse(day + t + ':00Z')));
  const plan = (more) => ({ enabled: true, day: 'tus-teal', night: 'custom', dayStart: '07:00', nightStart: '18:00', ...more });
  const plans = [plan(), plan({ day: 'custom', night: 'tus-teal-deep', dayStart: '19:30', nightStart: '06:30' }), plan({ day: '' }), plan({ night: '' }), plan({ enabled: false }), plan({ enabled: 'true' }),
    plan({ day: 'navy-board' }), plan({ dayStart: '7:00' }), plan({ dayStart: '18:00' }), plan({ nightStart: '24:00' }), plan({ nightStart: null }), null, 'on'];
  const seen = new Set();
  for (const p of plans) for (const iata of Object.keys(zones)) {
    const drawn = await rowsOf(iata, { theme: own, customColors: palette, dayNight: p }, { zone: zones[iata], times });
    times.forEach((ms, i) => {
      const look = list(p, iata, ms);
      seen.add(look);
      assert.equal(value(drawn.at[i], 'odd'), looks[look || own], [iata, new Date(ms).toISOString(), JSON.stringify(p), look || 'its own look'].join(' '));
    });
  }
  assert.deepEqual([...seen].sort(), ['', 'custom', 'tus-teal', 'tus-teal-deep'], 'every way was met');
  // the words, the numbers and the codes are read in each look, on both rows
  const light = (hex) => { const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const between = (a, b) => { const x = light(a), y = light(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const noon = Date.parse('2026-11-20T16:00:00Z');
  for (const look of Object.keys(looks)) {
    const html = (await rowsOf('YHZ', { theme: own, customColors: palette, dayNight: plan({ day: look }) }, { times: [noon] })).at[0];
    for (const row of ['odd', 'even']) {
      const ground = value(html, row);
      // the lighter blue of the list has white words there too: 2.9 to 1, in
      // letters of forty pixels and more
      const least = ground === '#2DA4C4' ? 2.9 : 3;
      assert.ok(between(value(html, row + '-ink'), ground) >= least, look + ' ' + row + ' words ' + value(html, row + '-ink') + ' on ' + ground);
      assert.ok(between(value(html, row + '-code'), ground) >= 4.5, look + ' ' + row + ' code');
    }
    // the dark cut of a lettering on the light look, the white one on the others
    const second = html.split('<div class="ck-row')[2], cuts = SHARED.FIDS_SHARED_WORDMARK.PD;
    assert.equal(second.includes(cuts[0]) && !second.includes(cuts[1]), look === 'mist', look);
  }
  assert.match(read('css/flight-display.css'), /body\[data-fids-theme="tus-teal"\] #fidsTable tbody tr td \{ color: #ffffff !important; \}/, 'the white words of the list on its blue');
  // a screen of one airline has the rows of its airline, day and night
  const times2 = [noon, Date.parse('2026-11-21T02:00:00Z')];
  const ac = await rowsOf('YHZ', { theme: own, dayNight: plan() }, { times: times2 }, { 'airline-brand': { airline: 'AC' } });
  assert.equal(value(ac.at[0], 'odd'), value(ac.at[1], 'odd'));
});

test('the band is the paper of the gate sign, the rows are the rows of the list', () => {
  const html = (code) => screen({ 'airline-brand': { airline: code } }).parts['airline-brand'].html;
  for (const code of ['AC', 'WS', 'PB', 'LH']) assert.match(html(code), /class="ck-band has-folds"/, code);
  for (const code of T.flatBands.split(' ')) assert.match(html(code), /class="ck-band"/, code);
  const folds = /\.ck-band\.has-folds::before\{[^}]*url\("([^"]+)"\)/.exec(CSS)[1];
  assert.ok(read('css/display-overrides.css').includes(folds.split('/').pop()), 'the same paper: ' + folds);
  // the lettering gives way to the snow, not the snow to the lettering
  assert.match(CSS, /\.has-snow \.ck-band>\.ck-flakes\{flex-basis:13em;min-width:13em;/);
  // a line between the heads, a flight that is gone paler
  const rows = screen().parts['flight-assignment'].html;
  assert.equal((rows.match(/class="ck-cell"/g) || []).length, 5);
  assert.match(CSS, /\.ck-cell\+\.ck-cell::before\{/);
  assert.match(CSS, /\.ck-row\.is-shut\{background:#262D36;color:#fff;opacity:\.7\}/);
  // the lettering as large as its number
  assert.match(CSS, /\.ck-lettering\{flex:none;width:7em;height:1\.15em;/);
  // the outline of a closed counter takes no room: its words stand in line with the open ones
  assert.doesNotMatch(/\.ck-counter\.is-closed\{([^}]*)\}/.exec(CSS)[1], /border/);
  assert.match(CSS, /\.ck-counter\.is-closed::after\{[^}]*dashed/);
});

test('the art on the band is that of the gate sign, and every picture is a file of the site', () => {
  const lockups = Object.keys(table('\nvar STAR_ALLIANCE_LOCKUP = {')).filter((c) => c.length === 2 && there('/logos/airlines/star-lockups/' + c + '.svg'));
  assert.deepEqual(T.lockups.split(' ').sort(), lockups.sort());
  const light = plain(table('\n  var BANNER_LIGHT_LOGO = {'));
  const own = Object.fromEntries(Object.entries(light).filter(([c]) => c.length === 2).map(([c, v]) => [c, typeof v === 'string' ? v : v.src]));
  assert.deepEqual(plain(T.lightArt), own);
  for (const src of Object.values(T.lightArt)) assert.ok(there(src), src);
  const alone = Object.keys(table('\n      var _NO_BANNER_EMBLEM = {')).filter((c) => c.length === 2);
  assert.deepEqual(T.letteringAlone.split(' '), alone);
  // the marks of the airports: every colour one the site has, under its code
  const exceptions = table('\nconst FIDS_ICAO_EXCEPTIONS = {');
  const marks = fs.readdirSync(path.join(SITE, 'logos', 'airports')).filter((f) => /^mark-.*-colour\.svg$/.test(f)).map((f) => '/logos/airports/' + f).sort();
  assert.deepEqual(Object.entries(T.airportMarks).map(([iata, src]) => { assert.equal(src, '/logos/airports/mark-' + (exceptions[iata] || 'C' + iata) + '-colour.svg'); return src; }).sort(), marks);
  assert.ok(read('js/host-airport.js').includes("var DISPLAY = { YHU: 'MET' };"), 'the one code shown another way');
  assert.match(screen({}, { context: { rows: { departures: [['PB 1', 'Montréal (YHU)', '1', '6:30 PM', 'On time'], ROWS[0]], arrivals: [] } } }).html, /<span class="ck-sub|MET</);
  const styles = CSS.slice(CSS.indexOf('/* ── CHECK-IN (v24277)'));
  const files = [...styles.matchAll(/url\("([^"]+)"\)/g)].map((m) => m[1]);
  assert.ok(files.length >= 8);
  // a small picture written out in the styles is one of the boards, as it is there
  for (const file of files) assert.ok(file.startsWith('data:') ? read('css/display-overrides.css').includes(file) : there(file), file);
});

test('the typefaces are the approved ones of the boards, with the fonts of Japanese, Chinese and Arabic; their file is loaded', () => {
  assert.deepEqual(plain(T.fonts), plain(table('\nvar FIDS_APPROVED_FONT_STACKS = {')));
  assert.ok(CSS.indexOf('@import url("font.css");') !== -1 && CSS.indexOf('@import') < CSS.indexOf('{'), 'an @import stands before every rule');
  const html = screen().parts['airline-brand'].html;
  // v24298 - the board face, Orion Nord
  assert.ok(html.includes(Render.escapeHTML(Strings.withScripts(T.fonts['orion-nord']))), 'the face of a board with no choice of its own');
});

test('the rows in their status are those of the departures list', () => {
  const list = read('css/flight-display.css') + read('css/display-overrides.css');
  for (const [cls, ground] of [['final', '#F28C00'], ['late', '#EDBB00'], ['shut', '#262D36'], ['off', '#A50D24'], ['away', '#A61B2B']]) {
    assert.match(CSS, new RegExp('\\.ck-row\\.is-' + cls + '\\{background:' + ground + ';'), cls);
    assert.match(list, new RegExp('background(-color)?: ' + ground + ' !important', 'i'), ground + ' is a row of the list');
  }
  const html = screen().parts['flight-assignment'].html;
  const rows = [...html.matchAll(/<div class="ck-row([^"]*)"/g)].map((m) => m[1].trim());
  assert.deepEqual(rows, ['is-final', 'is-even', 'is-late', 'is-off is-even']);
  // the dark cut of a lettering on the yellow and the orange, the white one on the others
  const ac = SHARED.FIDS_SHARED_WORDMARK.AC, at = (i) => html.split('<div class="ck-row')[i + 1];
  assert.ok(at(0).includes(ac[0]) && at(2).includes(ac[0]) && at(3).includes(ac[1]) && at(1).includes(SHARED.FIDS_SHARED_WORDMARK.PD[1]));
});

test('two languages at a time, French first in Quebec, a word that is the same in both once', () => {
  const two = screen({ 'airline-brand': { airline: 'AC' }, 'counter-status': { counterFrom: 5, counterTo: 8, closedCounters: [7] } });
  const band = two.parts['airline-brand'].html;
  assert.match(band, /lang="en"[^>]*>Check-in<\/span><span[^>]*lang="fr"[^>]*>Enregistrement</);
  assert.match(words(band), /Counters 5–8 \| Comptoirs 5–8/);
  assert.match(words(band), /Sunday, December 20 \| Dimanche 20 décembre/, 'the date in both, with a capital as on the boards');
  assert.match(words(band), /1:20PM/);
  const flights = words(two.parts['flight-assignment'].html);
  for (const said of ['Flight | Vol', 'Time | Heure', 'Gate | Porte', 'Status | Statut', 'Final call Dernier appel', 'Delayed En retard', 'Cancelled Annulé']) assert.ok(flights.includes(said), said);
  assert.ok(flights.includes('Destination Time'), 'Destination is the same word in both');
  assert.match(words(two.parts['counter-status'].html), /5 Open \| Ouvert 6 Open \| Ouvert 7 Closed \| Fermé 8 Open \| Ouvert/);
  assert.equal(words(two.parts['passenger-message'].html), 'Welcome | Bienvenue');
  const yul = screen({}, { airport: { id: 'yul', iata: 'YUL', name: 'x', timezone: 'America/Toronto' }, language: 'fr' }).parts['airline-brand'].html;
  assert.match(words(yul), /Enregistrement Check-in/);
  assert.match(words(yul), /13:20 Dimanche 20 décembre \| Sunday, December 20/, 'and the clock of the first of them');
  // one language, when the screen has one; another than the two of the airport alone
  const one = screen({}, { language: 'fr', context: { languages: ['fr'] } });
  assert.doesNotMatch(one.html, /lang="en"/);
  for (const language of ['de', 'ja', 'ar']) {
    const other = screen({}, { language });
    assert.ok(words(other.parts['airline-brand'].html).includes(Strings.bs('checkinWord', language)));
    assert.doesNotMatch(other.html.replace(/aria-label="[^"]*"/g, ''), /Enregistrement/);
  }
  // words staff typed are read in both
  const typed = screen({ 'queue-guidance': { body: { en: 'Bags to {airport.iata}', fr: 'Bagages pour {airport.iata}' } } });
  assert.equal(words(typed.parts['queue-guidance'].html), 'Bags to YQM | Bagages pour YQM');
});

test('counters in the order of the hall, lowest at the left, in every language, Arabic too', () => {
  const desks = { 'airline-brand': { airline: 'AC' }, 'counter-status': { counterFrom: 5, counterTo: 8, closedCounters: [7] } };
  for (const language of Strings.LANGS || ['en', 'fr', 'es', 'de', 'it', 'pt', 'ja', 'zh', 'ar']) {
    const rtl = language === 'ar';
    const out = screen(desks, { language, context: { languages: [language], direction: rtl ? 'rtl' : 'ltr' } });
    const signs = out.parts['counter-status'].html;
    assert.deepEqual([...signs.matchAll(/class="ck-counter [^"]*"[\s\S]*?<b[^>]*>(\d+)<\/b>/g)].map((m) => m[1]), ['5', '6', '7', '8'], language);
    // "Counters 5-8" of the band: the numbers stand as the signs do
    const band = out.parts['airline-brand'].html;
    assert.equal(/<bdi dir="ltr">5–8<\/bdi>/.test(band), rtl, language);
    assert.match(words(band).replace(/\s+/g, ''), /5–8/, language);
  }
  // the signs are laid from the left whatever the direction of the page; the
  // words of each are still read in their own
  const laid = [...CSS.matchAll(/(?:^|\n)\.ck-counters\{([^}]*)\}/g)];
  assert.equal(laid.length, 1);
  assert.match(laid[0][1], /^direction:ltr;/);
  assert.match(CSS, /\n\[data-direction="rtl"\] \.ck-counter\{direction:rtl\}/);
  assert.match(read('js/studio-player.js') + read('js/studio-render.js'), /data-direction|dataset\.direction/);
});

test('no counters chosen: nothing of them on a TV, and the editor shows their place and asks', () => {
  const tv = screen();
  assert.ok(!('counter-status' in tv.parts));
  assert.doesNotMatch(tv.html, /ck-counter|Open|Ouvert|Which counters/);
  const editor = screen({}, { context: { editing: true, strictWords: false } });
  assert.equal(words(editor.parts['counter-status'].html), 'Which counters?');
  assert.doesNotMatch(editor.html, /class="ck-counter /);
  assert.equal(Render.countersChosen({}), false);
  for (const props of [{ counterFrom: 3 }, { counterTo: 4 }, { counters: 2 }]) assert.equal(Render.countersChosen(props), true);
  assert.equal(Render.countersChosen({ closedCounters: [3] }), false, 'a closed one alone chose none');
});

test('no empty band: the place of a part with nothing to show goes to the flights and the counters; what staff placed there stays, and the editor shows every part where it is kept', () => {
  const foot = (parts) => Math.max(...Object.values(parts).map((p) => p.y + p.h));
  const all = screen().parts;
  assert.ok(Math.abs(foot(all) - 98) < 0.05);
  assert.ok(all['flight-assignment'].h > 64, 'the flights take the place of the counters');
  assert.deepEqual([all['passenger-message'].x, all['passenger-message'].w], [2, 96], 'one line at the foot is as wide as the screen');
  const desks = { 'counter-status': { counterFrom: 5, counterTo: 8 } };
  const hidden = (types) => (doc) => doc.modules.forEach((m) => { if (types.includes(m.type)) m.enabled = false; });
  const full = screen(desks, { change: hidden(['queue-guidance', 'passenger-message']) }).parts;
  assert.ok(Math.abs(foot(full) - 98) < 0.05 && full['counter-status'].h > 28 && full['flight-assignment'].h > 38);
  assert.ok(full['counter-status'].y >= full['flight-assignment'].y + full['flight-assignment'].h, 'one under the other');
  // deleted is as hidden, both of them or one of each
  const deleted = (types) => (doc) => { doc.modules = doc.modules.filter((m) => !types.includes(m.type)); };
  const places = (parts) => Object.entries(parts).map(([type, p]) => [type, ...[p.x, p.y, p.w, p.h].map((n) => Math.round(n * 100))]);
  const gone = [deleted(['queue-guidance', 'passenger-message']), (doc) => { hidden(['queue-guidance'])(doc); deleted(['passenger-message'])(doc); }];
  for (const change of gone) assert.deepEqual(places(screen(desks, { change }).parts), places(full));
  assert.ok(Math.abs(foot(screen({}, { change: deleted(['counter-status', 'queue-guidance', 'passenger-message']) }).parts) - 98) < 0.05, 'the flights alone fill it');
  const none = screen(desks, { change: hidden(['flight-assignment']) }).parts;
  assert.ok(Math.abs(none['counter-status'].y - 20) < 0.05, 'the counters of a screen without flights start at the top');
  // the places of a design made before, and one where a picture stands in the free place
  const old = { 'airline-brand': [0, 0, 100, 20], 'flight-assignment': [2, 22, 96, 35], 'counter-status': [2, 59.5, 96, 18], 'queue-guidance': [2, 90, 96, 8], 'passenger-message': [2, 80, 96, 8.5] };
  const before = (doc) => doc.modules.forEach((m) => { const [x, y, w, h] = old[m.type]; m.layout = { x, y, w, h }; });
  const saved = screen({ 'airline-brand': { airline: 'Air Canada' }, 'counter-status': { counters: 4 } }, { change: before }).parts;
  assert.ok(Math.abs(foot(saved) - 98) < 0.05, 'no band at its foot either');
  assert.equal((saved['counter-status'].html.match(/class="ck-counter /g) || []).length, 4);
  assert.match(saved['airline-brand'].html, /star-lockups\/AC\.svg/);
  const picture = screen({ 'airline-brand': { airline: 'AC' } }, { change: (doc) => { before(doc); doc.modules.push(Schema.normalizeModule({ type: 'text', id: 'own', order: 20, props: { text: 'Hello' }, layout: { x: 10, y: 60, w: 50, h: 15 } }, 'checkin', 20)); } }).parts;
  assert.deepEqual([picture['flight-assignment'].y, picture['flight-assignment'].h], [22, 35], 'the place is taken: nothing is moved over it');
  const editor = screen({}, { change: before, context: { editing: true, strictWords: false } }).parts;
  for (const [type, [x, y, w, h]] of Object.entries(old)) assert.deepEqual([editor[type].x, editor[type].y, editor[type].w, editor[type].h], [x, y, w, h], type);
});

test('one flight is told on the cards of the gate sign, two and more in rows, at most eight, at the size they have room for', () => {
  const draw = (n, canvas) => screen({ 'airline-brand': { airline: 'AC' } }, { context: { rows: { departures: Array.from({ length: n }, (_, i) => ['AC ' + (100 + i), 'Toronto (YYZ)', '4', '1:45 PM', 'On time']), arrivals: [] }, ...(canvas ? { canvas } : {}) } }).parts['flight-assignment'].html;
  const one = draw(1);
  assert.match(one, /class="ck-flights is-cards"/);
  assert.match(words(one), /Flight \| Vol AC100 .*Destination Toronto · Pearson .*Departure \| Départ 1:45pm .*Gate \| Porte 4 .*Status \| Statut On time À l(&#39;|'|’)heure/);
  for (const [n, rows] of [[2, 2], [4, 4], [7, 7], [12, 7]]) assert.equal((draw(n).match(/<div class="ck-row/g) || []).length, rows, n + ' flights');
  assert.equal((draw(20, { width: 1080, height: 1920 }).match(/<div class="ck-row/g) || []).length, 8, 'upright');
  assert.match(draw(4, { width: 1080, height: 1920 }), /class="ck-flights is-two"/, 'and there a flight is two lines');
  const size = (html) => Number(/--ck-px:(\d+)/.exec(html)[1]);
  assert.ok(size(draw(2)) > 48 && size(draw(7)) >= 40);
  // with the longest cities the boards know a flight keeps its one line: the
  // name of the airport goes under its city, and no flight is left out for it
  const LONG = [['AC 8801', 'King Khaled Military City (KMC)', '1', '1:50 PM', 'Boarding'], ['LH 1234', 'Klagenfurt am Wörthersee (KLU)', '2', '2:35 PM', 'On time'], ['DL 44105', 'Washington Reagan National (DCA)', '3', '3:50 PM', 'Delayed'],
    ['LA 3050', 'São Gabriel da Cachoeira (SJL)', '4', '4:05 PM', 'On time'], ['WS 2210', 'Santa Cruz de la Sierra (VVI)', '5', '4:50 PM', 'Gate closed'], ['PB 1931', 'Happy Valley-Goose Bay (YYR)', '6', '5:35 PM', 'On time'], ['KG 1002', 'Rio de Janeiro Santos Dumont (SDU)', '7', '6:20 PM', 'Cancelled']];
  for (const languages of [['en', 'fr'], ['de', 'pt'], ['es', 'fr'], ['it', 'pt']]) {
    const long = screen({}, { language: languages[0], context: { languages, rows: { departures: LONG, arrivals: [] } } }).parts['flight-assignment'].html;
    assert.doesNotMatch(long, /is-two/, languages.join(' '));
    assert.equal((long.match(/<div class="ck-row/g) || []).length, 7, languages.join(' '));
    assert.ok(size(long) >= 36, languages.join(' '));
    if (languages[0] !== 'de') continue;
    assert.match(words(long), /Washington \| DCA Reagan National 15:50/);
    assert.match(long, /class="ck-sub is-under">Santos Dumont</);
  }
  // a few flights on a tall part are rows of the list too, not one half empty
  const few = screen().parts['flight-assignment'].html;
  assert.doesNotMatch(few, /is-two/);
  assert.ok(size(few) >= 44);
  assert.match(words(few), /Destination/);
  // what is not known is not filled in
  const open = screen({ 'airline-brand': { airline: 'AC' } }, { context: { rows: { departures: [['AC 1', 'Toronto (YYZ)', '—', '1:45 PM', 'Something new']], arrivals: [] } } }).parts['flight-assignment'].html;
  assert.doesNotMatch(open, /Something new/, 'a status the boards have no word for is not on a TV');
});

// what the boards have on a day, for every airport they know
function boardDays() {
  const AP = new Function(CORE.slice(CORE.indexOf('const AP = {'), CORE.indexOf('\n};\n', CORE.indexOf('const AP = {')) + 3) + 'return AP;')();
  const countryOf = new Function(CORE.slice(CORE.indexOf('const _IATA_CC_GROUPS = {'), CORE.indexOf('\n}\n', CORE.indexOf('function airportCountry(')) + 2) + 'return airportCountry;')();
  const board = new Function('AP', 'location', 'FidsRemembrance', 'airportCountry', ['fidsLocalDateKey', '_fidsAirportYmd', '_fidsChristmasOn', '_fidsNewYearOn', '_fidsNewYearEveLook', '_fidsHolidayFor'].map((name) => cut('\nfunction ' + name + '(').text).join('\n') + '\nreturn _fidsHolidayFor;')(
    AP, { search: '' }, require('../fids-current/js/remembrance.js'), countryOf);
  return { AP, board };
}

test('the winter snow falls from 1 to 30 December where the boards have it', () => {
  const off = Object.keys(vm.runInNewContext('(' + /var OFF = (\{[^}]*\})/.exec(cut('\nfunction _fidsChristmasOn(').text)[1] + ')'));
  assert.deepEqual(T.noChristmas.split(' ').sort(), off.sort());
  assert.match(cut('\nfunction _fidsHolidayFor(').text, /t\.d <= 30\) return _fidsChristmasOn\(cc\) \? 'christmas-snow' : ''/);
  const snow = (iso, airport) => /has-snow/.test(screen({}, { airport, context: { nowMs: Date.parse(iso) } }).html);
  assert.equal(snow('2026-12-20T17:20:00Z'), true);
  assert.equal(snow('2026-12-01T03:00:00Z'), false, 'still 30 November at Moncton');
  assert.equal(snow('2026-12-01T05:00:00Z'), true);
  assert.equal(snow('2026-12-31T17:00:00Z'), false);
  assert.equal(snow('2027-01-20T17:00:00Z'), false);
  const at = (iata, timezone, country) => snow('2026-12-20T12:00:00Z', { id: iata.toLowerCase(), iata, name: iata, timezone, country });
  assert.equal(at('MIA', 'America/New_York'), true);
  assert.equal(at('HND', 'Asia/Tokyo', 'JP'), false);
  // a design does not always say the country: each airport of the boards has what its list has
  const { AP, board } = boardDays();
  let on = 0, none = 0;
  for (const iso of ['2026-12-15T12:00:00Z', '2026-11-30T12:00:00Z']) for (const iata of Object.keys(AP)) {
    const want = board(iata, new Date(iso)) === 'christmas-snow';
    assert.equal(snow(iso, { id: iata.toLowerCase(), iata, name: iata, timezone: AP[iata].tz }), want, iata + ' ' + iso);
    if (want) on += 1; else if (iso.startsWith('2026-12')) none += 1;
  }
  assert.ok(on > 200 && none > 20, on + ' and ' + none);
});

test('New Year, 31 December and 1 January: the boards\' own airports and days, their art and no words; the snow before it as it was', () => {
  // the rule: the same countries, and for every airport of the boards the same answer
  const off = Object.keys(vm.runInNewContext('(' + /var OFF = (\{[^}]*\})/.exec(cut('\nfunction _fidsNewYearOn(').text)[1] + ')'));
  assert.deepEqual(T.noNewYear.split(' ').sort(), off.sort());
  const { AP, board } = boardDays();
  const codes = Object.keys(AP);
  assert.ok(codes.length > 200);
  let on = 0;
  for (const iso of ['2026-12-31T12:00:00Z', '2027-01-01T12:00:00Z', '2026-12-31T04:10:00Z', '2027-01-02T04:10:00Z', '2026-12-30T12:00:00Z', '2027-01-02T12:00:00Z', '2026-07-01T12:00:00Z']) for (const iata of codes) {
    const at = new Date(iso), want = board(iata, at) === 'new-year';
    assert.equal(!!Render.newYear({ iata, timezone: AP[iata].tz }, at.getTime()), want, iata + ' ' + iso);
    if (want) on += 1;
  }
  assert.ok(on > 400, 'and it is on at most of them');
  // what the band shows: one season at a time
  const band = (iso, props, more) => screen(props, { ...more, context: { nowMs: Date.parse(iso), ...((more || {}).context || {}) } }).parts['airline-brand'].html;
  const AC = { 'airline-brand': { airline: 'AC' }, 'counter-status': { counterFrom: 5, counterTo: 8 } };
  for (const props of [{}, AC]) {
    const snow = band('2026-12-30T17:20:00Z', props), eve = band('2026-12-31T21:20:05Z', props), day = band('2027-01-01T15:20:05Z', props), after = band('2027-01-02T15:20:05Z', props);
    assert.match(snow, /has-snow/); assert.doesNotMatch(snow, /has-year|ck-ny/);
    for (const html of [eve, day]) { assert.match(html, /has-year/); assert.doesNotMatch(html, /has-snow|ck-flakes/); assert.match(html, /class="ck-ribbon"/); }
    assert.doesNotMatch(after, /has-snow|has-year|ck-ny|ck-ribbon/);
    const year = (html) => [...html.matchAll(/new-year\/digit-(\d)\.webp/g)].map((m) => m[1]).join('');
    assert.deepEqual([year(eve), year(day)], ['2026', '2027']);
    assert.match(eve, /data-ck-ny="eve:2026" aria-hidden="true"/);
    assert.match(eve, /<b class="ck-ny-num">6:39:55<\/b>/);
    assert.match(eve, /--ck-drop:0\.0000/);
    assert.match(day, /data-ck-ny="new:2027"/);
    assert.doesNotMatch(day, /ck-ny-num|ck-ny-ball|ck-ny-mast/);
    // no words: nothing of it but the digits of the time left
    const block = eve.slice(eve.indexOf('<div class="ck-ny '), eve.indexOf('<span class="ck-ny-year">'));
    assert.equal(words(block), '6:39:55');
    // the pictures are the licensed ones of the boards, with their own stamp
    const files = [...new Set([...(eve + day).matchAll(/\/holidays\/new-year\/[a-z0-9-]+\.webp\?v=\d+/g)].map((m) => m[0]))];
    assert.ok(files.length >= 5);
    const stamp = /\/holidays\/new-year\/ball\.webp(\?v=\d+)/.exec(CORE + read('css/display-overrides.css'));
    for (const file of files) { assert.ok(there(file), file); if (stamp) assert.ok(file.endsWith(stamp[1]), file); }
  }
  // the colours of the list: the band and its ivory middle
  const colours = vm.runInNewContext('(' + cut('\nvar HOLIDAY_BAND = {').body + ')')['new-year'];
  assert.equal(T.bands.year, [...colours, '#FFF8E8'].join(' '));
  const worn = '--ck-b1:' + colours[0] + ';--ck-b2:' + colours[1] + ';--ck-b3:' + colours[2] + ';--ck-b4:' + colours[3] + ';--ck-white:#FFF8E8;';
  assert.ok(read('css/display-overrides.css').toUpperCase().includes('#FFF8E8'));
  assert.ok(band('2026-12-31T21:20:05Z').includes(worn) && !band('2026-12-31T21:20:05Z', AC).includes('--ck-white'), 'the band of an airline keeps its own');
  // (where its light stands: tests/airport-colours.test.js)
});

test('the countdown of 31 December and the turn of the year, by the clock of the airport, as on the boards', () => {
  const timer = new Function(cut('\nfunction _nyTimer(').text + '\nreturn _nyTimer;')();
  for (const left of [86400, 86399.4, 43200, 3600, 3599.2, 600, 61, 60, 59.5, 11, 10.2, 10, 9.1, 1, 0.4, 0]) assert.deepEqual(plain(T.left(left)), plain(timer(left)), String(left));
  const part = (iso, airport) => screen({}, { airport, context: { nowMs: Date.parse(iso) } }).parts['airline-brand'].html;
  const state = (html) => (/data-ck-ny="([^"]*)"/.exec(html) || [])[1] || '';
  const number = (html) => (/ck-ny-num">([^<]*)</.exec(html) || [])[1];
  const drop = (html) => Number(/--ck-drop:([\d.]+)/.exec(html)[1]);
  // Moncton, four hours behind UTC
  assert.deepEqual([state(part('2026-12-31T03:59:59Z')), state(part('2026-12-31T04:00:00Z')), number(part('2026-12-31T04:00:00Z'))], ['', 'eve:2026', '23:59:59']);
  assert.deepEqual([number(part('2027-01-01T03:59:00Z')), drop(part('2027-01-01T03:59:00Z'))], ['0:01:00', 0]);
  assert.deepEqual([number(part('2027-01-01T03:59:30Z')), drop(part('2027-01-01T03:59:30Z'))], ['0:00:30', 0.5]);
  const last = part('2027-01-01T03:59:53Z');
  assert.equal(number(last), '7');
  assert.match(last, /ck-ny-cap is-big/);
  const first = part('2027-01-01T04:00:00Z');
  assert.equal(state(first), 'first:2027');
  assert.equal(drop(first), 1, 'the ball at the foot of its mast');
  assert.match(first, /class="ck-ny is-first is-turning"/);
  assert.equal((first.match(/ck-ny-digit is-turned/g) || []).length, 1, 'the one digit that changed turns over');
  assert.doesNotMatch(part('2027-01-01T04:00:20Z'), /is-turning/);
  assert.match(part('2027-01-01T04:01:00Z'), /class="ck-ny is-new is-opening" data-ck-ny="new:2027"/);
  assert.match(part('2027-01-01T04:02:00Z'), /class="ck-ny is-new" data-ck-ny="new:2027"/);
  assert.equal(state(part('2027-01-02T04:00:00Z')), '');
  // the numbers are the same whatever the language on screen
  for (const language of Strings.LANGS) {
    const html = screen({}, { language, context: { nowMs: Date.parse('2026-12-31T21:20:05Z') } }).parts['airline-brand'].html;
    assert.deepEqual([state(html), number(html)], ['eve:2026', '6:39:55'], language);
  }
  // the same moment where it is still 31 December
  assert.equal(number(part('2027-01-01T04:00:00Z', { id: 'yvr', iata: 'YVR', name: 'x', timezone: 'America/Vancouver' })), '4:00:00');
  // nothing moves aside at midnight: the block has its place and its width
  const place = (html) => /class="ck-ny [^"]*"[^>]*style="([^"]*)"/.exec(html)[1];
  for (const size of [{ width: 1920, height: 1080 }, { width: 1920, height: 1200 }, { width: 1080, height: 1920 }]) {
    const at = (iso) => screen({}, { change: (doc) => Object.assign(doc.canvas, size), context: { nowMs: Date.parse(iso) } }).parts['airline-brand'].html;
    const eve = place(at('2027-01-01T03:59:59Z'));
    assert.equal(eve, place(at('2027-01-01T04:00:01Z')));
    assert.ok(Number(/width:([\d.]+)em/.exec(eve)[1]) >= 14, eve);
  }
  // a long date gives way to the year, in every pair of languages and shape:
  // the block has room for its digits (nothing is drawn under 11em)
  // v24298 - in Bricolage Grotesque (as chosen) with a margin of an em; in the
  // board face, Orion Nord, 6% wider, the longest pairs (English, Portuguese
  // and Chinese together on a 1920x1200 screen, no counters) leave 11.4em: the
  // year is still drawn, above its cut
  for (const face of [{ font: 'bricolage' }, {}]) for (const size of [{ width: 1920, height: 1080 }, { width: 1920, height: 1200 }, { width: 1080, height: 1920 }]) for (const desks of [{}, { counterFrom: 5, counterTo: 8 }]) for (const a of Strings.LANGS) for (const b of Strings.LANGS) {
    const html = screen({ 'counter-status': desks }, { language: a, change: (doc) => Object.assign(doc.canvas, size, face), context: { languages: a === b ? [a] : [a, b], nowMs: Date.parse('2026-12-31T21:20:05Z') } }).parts['airline-brand'].html;
    assert.ok(Number(/width:([\d.]+)em/.exec(place(html))[1]) > (face.font ? 12 : 11.25), [face.font || 'orion-nord', size.width, size.height, a, b, place(html)].join(' '));
    assert.ok(Number(/--ck-date:([\d.]+)em/.exec(html)[1]) >= 1.7);
  }
  assert.match(CSS, /@container \(max-width:11em\)\{\.ck-ny-in\{display:none\}\}/);
  // both dates end at the edge of the clock, an Arabic one under an English one too
  assert.match(CSS, /\n\.is-airport \.ck-now\{[^}]*text-align:right\}/);
  assert.match(CSS, /\n\[data-direction="rtl"\] \.is-airport \.ck-now\{text-align:left\}/);
  // once a second on a TV: the number and the ball are set where they stand,
  // and the picture is drawn again when it is another one
  const piece = (attrs) => ({ attrs: attrs || {}, textContent: '', style: { set: {}, setProperty(k, v) { this.set[k] = v; } }, classList: { on: {}, toggle(k, v) { this.on[k] = v; } }, getAttribute(k) { return this.attrs[k]; } });
  const parts = { '.ck-ny-cap': piece(), '.ck-ny-num': piece(), '.ck-ny-ball': piece() };
  const block = Object.assign(piece({ 'data-ck-ny': 'eve:2026' }), { querySelector: (sel) => parts[sel] });
  const tick = (iso, root) => Render.newYearTick(root || { querySelector: () => block }, { airport: YQM, nowMs: Date.parse(iso) });
  assert.equal(tick('2027-01-01T03:59:51Z'), false);
  assert.deepEqual([parts['.ck-ny-num'].textContent, parts['.ck-ny-cap'].classList.on['is-big'], parts['.ck-ny-ball'].style.set['--ck-drop']], ['9', true, '0.8500']);
  assert.equal(tick('2027-01-01T04:00:00Z'), true, 'midnight');
  block.attrs['data-ck-ny'] = 'first:2027';
  assert.equal(tick('2027-01-01T04:00:59Z'), false);
  assert.equal(tick('2027-01-01T04:01:00Z'), true, 'the ball gives way');
  block.attrs['data-ck-ny'] = 'new:2027';
  assert.equal(tick('2027-01-01T12:00:00Z'), false);
  assert.equal(tick('2027-01-02T04:00:00Z'), true, 'the day is over');
  assert.equal(tick('2027-01-01T04:00:00Z', { querySelector: () => null }), false, 'a band without it');
  // who asked for less motion has none of it
  assert.match(CSS, /@media \(prefers-reduced-motion:reduce\)\{\.ck-ny\.is-eve \.ck-ny-ball\{--ck-drop:0!important;transition:none\}/);
});

test('Thanksgiving and Remembrance Day, looks of the list: the band of a check-in screen stays its everyday one', () => {
  const look = (iso, props) => { const html = screen(props, { context: { nowMs: Date.parse(iso) } }).parts['airline-brand'].html; return html.replace(/<span class="ck-date"[\s\S]*?<\/span><\/div>/g, '').replace(/\d+(\.\d+)?(em|%)/g, ''); };
  for (const props of [{}, { 'airline-brand': { airline: 'AC' } }]) for (const iso of ['2026-10-12T16:00:00Z', '2026-11-11T15:00:00Z']) {
    assert.doesNotMatch(look(iso, props), /has-snow|has-year|ck-ribbon|\/holidays?\//, iso);
    assert.equal(look(iso, props), look('2026-09-15T15:00:00Z', props), iso);
  }
});

test('words and a clock added to a check-in screen speak its two languages together, as the rest of it', () => {
  const add = (props, type) => (doc) => doc.modules.push(Schema.normalizeModule({ type: type || 'text', id: 'own', order: 20, props, layout: { x: 10, y: 60, w: 50, h: 15 } }, 'checkin', 20));
  const own = (props, type, more) => screen({}, Object.assign({ change: add(props, type) }, more)).parts[type || 'text'].html;
  const pair = (langs, more) => ({ context: { languages: langs, ...more }, language: langs[0] });
  const bags = { en: 'Bags here', fr: 'Bagages ici' };
  let html = own({ text: bags }, 'text', pair(['en', 'fr']));
  assert.match(html, /lang="en"[^>]*>Bags here<.*lang="fr"[^>]*>Bagages ici</s);
  html = own({ text: bags }, 'text', pair(['fr', 'en']));
  assert.match(html, /lang="fr"[^>]*>Bagages ici<.*lang="en"[^>]*>Bags here</s, 'French first where the screen has it first');
  assert.equal((own({ text: { en: 'Information', fr: 'Information' } }, 'text', pair(['en', 'fr'])).match(/Information/g) || []).length, 1, 'the same word stands once');
  assert.doesNotMatch(own({ text: bags }, 'text', pair(['fr'])), /Bags here/, 'one language, when one is looked at');
  html = own({ text: bags }, 'text', pair(['ja', 'zh']));
  assert.match(html, /Bags here/, 'a screen in other languages than its words shows them in the ones they have');
  html = own({}, 'clock', pair(['en', 'fr']));
  assert.match(html, /Sunday, December 20.*Dimanche 20 décembre/s, 'with the capital of the top band');
  assert.match(html, /class="ck-line ck-time[^"]*"[^>]*font-family:/, 'on the card of the other parts, in their letters');
  assert.match(html, />1:20PM</);
  assert.match(own({ clock24: true }, 'clock', pair(['en', 'fr'])), />13:20</);
  assert.match(own({ color: '#f9c20b' }, 'clock', pair(['en', 'fr'])), /color:#f9c20b/);
  assert.doesNotMatch(own({ color: 'red;x:url(evil)' }, 'clock', pair(['en', 'fr'])), /evil/);
  const size = (made) => Number(/font-size:([\d.]+)em/.exec(made)[1]);
  assert.ok(size(own({ size: 1.5 }, 'clock', pair(['en', 'fr']))) < size(html), 'a size set in an older design makes it smaller');
  assert.match(own({ text: bags }, 'text', pair(['en', 'fr'])), /class="fx-text"[^>]*font-family:[^>]*Orion Nord/, 'words too');
  assert.match(own({ text: bags }, 'text', { context: { languages: ['ar', 'en'], direction: 'rtl' }, language: 'ar' }), /justify-content:flex-end;text-align:right/, 'from the right where the screen is read from there');
  assert.doesNotMatch(own({ showDate: false }, 'clock', pair(['en', 'fr'])), /December|décembre/);
});

test('a long message is written on more lines, big enough to read on the wall, and a short one stays on its line', () => {
  const card = (title, layout, more) => {
    const doc = (d) => { const m = d.modules.find((x) => x.type === 'passenger-message'); m.props.title = title; Object.assign(m.layout, layout); if (more && more.upright) { d.canvas.width = 1080; d.canvas.height = 1920; } };
    const html = screen({}, { change: doc, context: { languages: (more && more.langs) || ['en', 'fr'] } }).parts['passenger-message'].html;
    return { size: Number(/font-size:([\d.]+)em/.exec(html)[1]) * 10, wrapped: /is-wrapped/.test(html), html };
  };
  const long = { en: 'Please have your passport and your boarding pass ready', fr: 'Veuillez avoir votre passeport et votre carte d’embarquement à la main', ja: 'パスポートと搭乗券をお手元にご用意ください。よろしくお願いいたします' };
  const half = { x: 2, y: 76, w: 47.5, h: 12 };
  let c = card(long, half); assert.ok(c.wrapped && c.size >= 24, 'beside another card: ' + c.size);
  c = card(long, half, { upright: true }); assert.ok(c.wrapped && c.size >= 24, 'upright: ' + c.size);
  c = card(long, half, { upright: true, langs: ['ja', 'en'] }); assert.ok(c.size >= 22, 'Japanese: ' + c.size);
  c = card({ en: 'Welcome', fr: 'Bienvenue' }, half); assert.ok(!c.wrapped && /bs-sep/.test(c.html) && c.size > 55, 'a short one is as it was');
  c = card({ en: 'Donaudampfschifffahrtsgesellschaftskapitänskajütentürschloss' }, half, { upright: true, langs: ['en'] }); assert.ok(c.size > 8 && Number.isFinite(c.size), 'one word wider than the card');
});

test('a row staff added moves along when the flights take the place of a part a TV shows nothing in', () => {
  const placed = (props) => {
    const picture = screen(props, { change: (doc) => {
      const part = (type) => doc.modules.find((m) => m.type === type);
      part('flight-assignment').layout.h = 24; part('counter-status').layout.y = 46;
      doc.modules.push(Schema.normalizeModule({ type: 'clock', id: 'own', order: 20, props: {}, layout: { x: 2, y: 76, w: 96, h: 12 } }, 'checkin', 20));
    } });
    return Object.fromEntries(Object.entries(picture.parts).map(([type, p]) => [type, [p.x, p.y, p.w, p.h]]));
  };
  let at = placed({ 'counter-status': { counterFrom: 5, counterTo: 8 } });
  assert.deepEqual(at['flight-assignment'], [2, 20, 96, 24]); assert.deepEqual(at.clock, [2, 76, 96, 12]);
  at = placed({});   // no counters chosen
  const flights = at['flight-assignment'], clock = at.clock;
  assert.ok(flights[3] > 50, 'the flights have the place of the counters: ' + flights[3]);
  assert.ok(Math.abs(flights[1] + flights[3] + 2 - clock[1]) < 0.1 && clock[3] === 12, 'and the clock stands right under them');
  assert.ok(clock[1] + clock[3] <= at['passenger-message'][1] - 1.9, 'above the line at the foot');
});

test('the other kinds of screen are drawn as they were before', () => {
  // canvasHTML of each kind at 0cab49dc, the commit before this screen
  // (the list in the editor has had no button and no row numbers since the full editor is gone)
  const BEFORE = {
    'fids en': '1a5ca1e364c7cca1', 'fids en editor': '9dfef3ba5dd69ac8', 'fids fr': '78c3255f47af557e', 'fids fr editor': '0bcc3d9757d99831', 'fids ar': 'dc502fafb40e448c', 'fids ar editor': '5384320525f8c188',
    'gids en': '57cf335580a42b63', 'gids en editor': 'a77b94f4fbbe7682', 'gids fr': '08436490e69bca7e', 'gids fr editor': '25b8baa893faeb3b', 'gids ar': '131a35c36827b3ad', 'gids ar editor': '905b625838f612b0',
    'bids en': '458d25b09b53aa4c', 'bids en editor': '4d18a26bb44d7c0d', 'bids fr': '6ed613d4e453c760', 'bids fr editor': 'f5caf1a3b86ccc3a', 'bids ar': 'd9668c3043d5e8b6', 'bids ar editor': 'a92047c5c25a7808'
  };
  const rows = { departures: [['AC 659', 'Montréal (YUL)', '4', '2:50 AM', 'Final call'], ['WS 813', 'Calgary (YYC)', '1', '4:05 AM', 'Delayed'], ['PD 2370', 'Ottawa (YOW)', '—', '6:00 AM', 'On time'], ['PB 923', 'Mont-Joli (YYY)', '2', '11:25 AM', 'Cancelled']],
    arrivals: [['AC 656', 'Montréal (YUL)', '2', '1:05 PM', 'Arrived'], ['PD 2253', 'Ottawa (YOW)', '1', '1:30 PM', 'On time']] };
  const now = {};
  for (const family of ['fids', 'gids', 'bids']) for (const language of ['en', 'fr', 'ar']) for (const editing of [false, true]) {
    const d = Schema.newDocument({ family, id: 'kind', airport: YQM });
    d.modules.forEach((m, i) => { m.id = 'm' + i; m.enabled = true; });
    const html = Render.canvasHTML(d, { airport: d.airport, family, canvas: d.canvas, language, direction: language === 'ar' ? 'rtl' : 'ltr', scene: 'default', clock: { time: '1:20pm', time24: '13:20', date: 'Sunday, December 20', minutes: 800 },
      weather: { temperature: -10, unit: 'C', key: 'wxSnow', code: 71 }, rows, nextLanguage: 'FR', brandLogo: '', nowMs: 1797787205000, strictWords: !editing, editing, selectedId: editing ? 'm1' : null });
    now[family + ' ' + language + (editing ? ' editor' : '')] = crypto.createHash('sha256').update(html).digest('hex').slice(0, 16);
  }
  assert.deepEqual(now, BEFORE);
  // and no rule of the check-in styles reaches another kind
  const styles = CSS.slice(CSS.indexOf('/* ── CHECK-IN (v24277)')).replace(/\/\*[\s\S]*?\*\//g, '');
  for (const rule of styles.matchAll(/([^{}]+)\{[^{}]*\}/g)) for (const part of rule[1].replace(/\([^()]*\)/g, (inner) => inner.replace(/,/g, ' ')).split(',')) assert.match(part, /\.ck-/, part.trim());
});

// ═══ v24287 — A CHECK-IN SCREEN SHAPED BY STAFF ═══════════════════════════
// Every piece of the next flights and of the header on or off, the flights as
// rows or as boxes, square corners, three layouts, the letters of the boards
// and colours of their own. What chose none of it is drawn exactly as before.
const desks5to8 = { 'counter-status': { counterFrom: 5, counterTo: 8 } };
const fieldsOf = (html) => [...new Set([...html.matchAll(/data-field="(\w+)"/g)].map((m) => m[1]))].sort();
const laid = (arrange) => (doc) => doc.modules.forEach((m) => { const spot = Schema.checkinSpot(arrange, m.type); if (spot) m.layout = spot; });

test('v24287: every piece of the next flights can be left out, the flight itself stays, and what is left takes the room', () => {
  const flights = (columns, more) => screen(Object.assign({ 'airline-brand': { airline: 'AC' }, 'flight-assignment': { columns } }, desks5to8), more).parts['flight-assignment'].html;
  assert.deepEqual(fieldsOf(flights({})), ['city', 'flight', 'gate', 'status', 'time']);
  assert.match(flights({}), /class="ck-cols"/);
  for (const [key, field] of [['time', 'time'], ['destination', 'city'], ['gate', 'gate'], ['status', 'status']]) {
    const html = flights({ [key]: false });
    assert.ok(!fieldsOf(html).includes(field) && fieldsOf(html).includes('flight'), key + ' is left out, the flight stays');
    assert.equal((html.match(/class="ck-cell"/g) || []).length, 4, key + ': its title goes with it');
  }
  // no titles: no row of them, and the rows have its room
  const bare = flights({ heads: false });
  assert.doesNotMatch(bare, /class="ck-cols"/);
  assert.ok(Number(/--ck-px:(\d+)/.exec(bare)[1]) >= Number(/--ck-px:(\d+)/.exec(flights({}))[1]));
  // with no city the room left is the flight's
  assert.match(flights({ destination: false }), /--ck-tracks:minmax\(calc\([\d.]+ \* var\(--dp\)\),1fr\) calc/);
  // fewer pieces, larger rows (or as large)
  const px = (columns) => Number(/--ck-px:(\d+)/.exec(flights(columns))[1]);
  assert.ok(px({ gate: false, status: false, time: false }) >= px({}));
  // in a narrow part, two lines; the second line goes with both of its pieces
  const narrow = (columns) => flights(columns, { change: laid('side') });
  assert.match(narrow({}), /is-two/);
  assert.deepEqual(fieldsOf(narrow({ destination: false, status: false })), ['flight', 'gate', 'time']);
  assert.match(CSS, /\.ck-line-two>\.ck-status:only-child\{margin-inline-start:auto\}/, 'a status alone keeps its end');
  // one flight: the cards left share their lines, twelve parts across
  const one = (columns, canvas) => screen({ 'airline-brand': { airline: 'AC' }, 'flight-assignment': { columns } }, { context: Object.assign({ rows: { departures: [ROWS[0]], arrivals: [] } }, canvas ? { canvas } : {}), change: canvas ? (doc) => Object.assign(doc.canvas, canvas) : null }).parts['flight-assignment'].html;
  const cards = (html) => [...html.matchAll(/ck-card ck-card-(\w+)" style="grid-column:span (\d+)/g)].map((m) => [m[1], Number(m[2])]);
  assert.deepEqual(cards(one({})), [['flight', 4], ['city', 8], ['time', 4], ['gate', 3], ['status', 5]], 'as before');
  assert.deepEqual(cards(one({ gate: false })), [['flight', 4], ['city', 8], ['time', 5], ['status', 7]]);
  assert.deepEqual(cards(one({ time: false, gate: false, status: false })), [['flight', 4], ['city', 8]]);
  assert.match(one({ time: false, gate: false, status: false }), /--ck-lines:1;/, 'one line, as tall as the part');
  assert.deepEqual(cards(one({}, { width: 1080, height: 1920 })), [['flight', 7], ['gate', 5], ['city', 12], ['time', 7], ['status', 5]], 'upright as before');
  assert.deepEqual(cards(one({ gate: false }, { width: 1080, height: 1920 })), [['flight', 12], ['city', 12], ['time', 7], ['status', 5]]);
  assert.doesNotMatch(one({ heads: false }), /class="ck-label/, 'no titles: no tabs');
  assert.match(one({ heads: false }), /--ck-tab:0\.0;/);
});

test('v24287: the header without its clock, its date, its counter numbers or the word Check-in; the airline always stays', () => {
  const head = (props, airline) => screen(Object.assign({ 'airline-brand': Object.assign(airline === '' ? {} : { airline: airline || 'AC' }, props) }, desks5to8)).parts['airline-brand'].html;
  const all = head({});
  for (const cls of ['ck-clock', 'ck-date', 'ck-range', 'ck-tab', 'ck-datebar']) assert.match(all, new RegExp('class="' + cls + '"'), cls);
  assert.doesNotMatch(head({ showClock: false }), /class="ck-clock"|class="ck-bar"/);
  assert.doesNotMatch(head({ showDate: false }), /class="ck-date"/);
  assert.doesNotMatch(head({ showCounters: false }), /class="ck-range"/);
  assert.match(head({ showCounters: false }), /class="ck-date"/, 'the date stays on its bar');
  const untitled = head({ showTitle: false });
  assert.doesNotMatch(untitled, /class="ck-tab"/);
  assert.match(untitled, /class="ck-head is-airline[^"]* no-tab"/);
  const size = (html) => Number(/class="ck-head[^"]*" style="font-size:([\d.]+)em/.exec(html)[1]);
  assert.ok(size(untitled) >= size(all), 'the band has the room of the tab');
  const bare = head({ showClock: false, showDate: false, showCounters: false, showTitle: false });
  assert.match(bare, /no-tab no-bar"/);
  assert.doesNotMatch(bare, /class="ck-datebar"|class="ck-clock"|class="ck-tab"/);
  assert.match(bare, /class="ck-art/, 'the airline stays');
  // the bar of the date and the counters keeps one size that fits, whatever is on it
  for (const props of [{}, { showDate: false }, { showTitle: false }, { showTitle: false, showDate: false }]) {
    const bar = /class="ck-range" data-fit data-fit-group="[^"]*" style="font-size:([\d.]+)em"/.exec(head(props));
    assert.ok(bar && Number(bar[1]) > 0 && Number(bar[1]) <= 1.95, JSON.stringify(props));
  }
  assert.match(CSS, /\.ck-head\.is-airline\.no-tab\{grid-template-columns:minmax\(0,1fr\)\}/);
  assert.match(CSS, /\.ck-head\.is-airline\.no-bar\{grid-template-rows:minmax\(0,1fr\)\}/);
  // with no airline, the band of the list: the airport stays in its middle
  const list = head({ showClock: false, showDate: false, showTitle: false }, '');
  assert.match(list, /class="ck-head is-airport/);
  assert.doesNotMatch(list, /class="ck-clock"|class="ck-date"|ck-ico-pass/);
  assert.match(list, /<div class="ck-title"><\/div>/, 'an empty place keeps the airport in the middle');
  assert.match(list, /class="ck-apmark/);
});

test('v24287: the flights as boxes, one for each, in the colours of the rows and their status colours, as large as can be read', () => {
  const boxes = (n, props, more) => screen(Object.assign({ 'airline-brand': { airline: 'AC' }, 'flight-assignment': Object.assign({ view: 'boxes' }, props) }, desks5to8),
    Object.assign({ context: { rows: { departures: Array.from({ length: n }, (_, i) => ROWS[i % 4].slice(0, 0).concat(['AC ' + (100 + i)], ROWS[i % 4].slice(1))), arrivals: [] } } }, more)).parts['flight-assignment'].html;
  const four = boxes(4);
  assert.match(four, /class="ck-flights is-boxes"/);
  const each = [...four.matchAll(/<div class="ck-row ck-box([^"]*)"/g)].map((m) => m[1].trim());
  assert.deepEqual(each, ['is-final', 'is-even', 'is-late', 'is-off is-even'], 'the status colours of the list');
  assert.deepEqual(fieldsOf(four), ['city', 'flight', 'gate', 'status', 'time']);
  assert.ok(Number(/--ck-px:(\d+)/.exec(four)[1]) >= 34, 'read from across the hall');
  const grid = (html) => [/--ck-across:(\d+)/.exec(html)[1], /--ck-down:(\d+)/.exec(html)[1]].map(Number);
  assert.ok(grid(four)[0] * grid(four)[1] >= 4);
  assert.ok((boxes(12).match(/class="ck-row ck-box/g) || []).length <= 8, 'eight at most');
  // the same switches
  const some = boxes(3, { columns: { time: false, status: false, heads: false } });
  assert.deepEqual(fieldsOf(some), ['city', 'flight', 'gate']);
  assert.doesNotMatch(some, /ck-box-word/);
  assert.match(boxes(3), /<small class="ck-box-word">/, 'the word Gate before its number');
  // one flight is still the cards of the gate sign
  assert.match(boxes(1), /is-cards/);
  // each box is a row of the list: its colours and status colours, with rounded corners of its own
  assert.match(CSS, /\.ck-flights\.is-boxes\{display:grid;grid-template-columns:repeat\(var\(--ck-across\),minmax\(0,1fr\)\);grid-template-rows:repeat\(var\(--ck-down\),minmax\(0,1fr\)\)/);
  assert.match(CSS, /\.ck-flights\.is-boxes \.ck-row\{[^}]*border-radius:calc\(16 \* var\(--dp\) \* var\(--ck-round,1\)\)/);
  // side by side, the narrow part: more lines of fewer boxes
  const side = boxes(6, {}, { change: laid('side') });
  assert.ok(grid(side)[0] <= 3 && Number(/--ck-px:(\d+)/.exec(side)[1]) >= 34);
});

test('v24287: square corners for the whole screen: one variable, every rounded corner of the check-in styles', () => {
  const html = (canvas) => screen(Object.assign({ 'airline-brand': { airline: 'AC' } }, desks5to8), { change: (doc) => Object.assign(doc.canvas, canvas) }).html;
  const square = html({ corners: 'square' });
  const parts = square.match(/class="canvas-module/g).length;
  assert.equal((square.match(/--ck-round:0;/g) || []).length, parts, 'on every part');
  assert.doesNotMatch(html({}), /--ck-round/, 'rounded, nothing is written');
  assert.equal(html({ corners: 'round' }), html({}));
  // every corner of the check-in styles follows it (a corner that is none, or the one of its box, stays)
  const styles = CSS.slice(CSS.indexOf('/* ── CHECK-IN (v24277)'));
  const corners = [...styles.matchAll(/border(?:-start-start)?-radius:([^;}]+)/g)].map((m) => m[1]);
  assert.ok(corners.length >= 16);
  // (the mast of the New Year ball and its glow are drawn shapes, not corners)
  const kept = corners.filter((value) => !/var\(--ck-round,1\)\)$/.test(value));
  assert.deepEqual(kept.sort(), ['.14em', '.14em', '0', '0', '0', '50%', 'inherit'].sort(), 'what is not a corner of a box');
  // in the editor too, where the counters are asked for
  const ask = screen({}, { change: (doc) => Object.assign(doc.canvas, { corners: 'square' }), context: { editing: true, strictWords: false } }).parts['counter-status'].html;
  assert.match(ask, /class="ck-ask" data-operator style="--ck-round:0;"/);
});

test('v24287: three layouts; each part where its layout has it; a hidden header gives its room, and keeps its airline', () => {
  const at = (arrange, props, change) => {
    const parts = screen(Object.assign({ 'airline-brand': { airline: 'AC' } }, props || desks5to8), { change: (doc) => { if (arrange) { doc.canvas.arrange = arrange; laid(arrange)(doc); } if (change) change(doc); } }).parts;
    return Object.fromEntries(Object.entries(parts).map(([type, p]) => [type, [p.x, p.y, p.w, p.h].map((n) => Math.round(n * 100) / 100)]));
  };
  // flights on top, as a new screen always was
  assert.deepEqual(at('flights-top'), at(''));
  const top = at('counters-top');
  assert.ok(top['counter-status'][1] < top['flight-assignment'][1], 'the counters on top');
  assert.deepEqual(top['counter-status'], [2, 20, 96, 28]);
  // side by side: flights on the left, counters on the right, the free foot shared by both
  const side = at('side');
  assert.deepEqual([side['flight-assignment'][0], side['counter-status'][0]], [2, 66]);
  assert.equal(side['flight-assignment'][1], side['counter-status'][1]);
  assert.equal(side['flight-assignment'][3], side['counter-status'][3], 'one row, as tall');
  // with no counters chosen the flights have the whole row
  assert.deepEqual(at('side', {})['flight-assignment'], [2, 20, 96, 68]);
  // with the foot empty, the row grows down to it
  const footless = at('side', desks5to8, (doc) => { doc.modules = doc.modules.filter((m) => m.type !== 'passenger-message'); });
  assert.ok(Math.abs(footless['flight-assignment'][1] + footless['flight-assignment'][3] - 98) < 0.05 && footless['counter-status'][3] === footless['flight-assignment'][3]);
  // deleted, the counters give their place in each layout
  for (const arrange of ['flights-top', 'counters-top', 'side']) {
    const gone = at(arrange, desks5to8, (doc) => { doc.modules = doc.modules.filter((m) => m.type !== 'counter-status'); });
    assert.ok(gone['flight-assignment'][2] === 96 && gone['flight-assignment'][3] > 60, arrange + ': ' + gone['flight-assignment']);
  }
  // a hidden header: its place goes to the parts under it, in each layout
  for (const arrange of ['flights-top', 'counters-top', 'side']) {
    const hidden = at(arrange, desks5to8, (doc) => { doc.modules.find((m) => m.type === 'airline-brand').enabled = false; });
    assert.equal(hidden['airline-brand'], undefined);
    const tops = Object.values(hidden).map((p) => p[1]);
    assert.equal(Math.min(...tops), 2, arrange + ': from the top, clear of the edge');
  }
  // one that was deleted leaves its place as it did
  assert.equal(at('', desks5to8, (doc) => { doc.modules = doc.modules.filter((m) => m.type !== 'airline-brand'); })['flight-assignment'][1], 20);
  // hidden, it still says whose flights they are
  const flights = screen({ 'airline-brand': { airline: 'PD' } }, { change: (doc) => { doc.modules.find((m) => m.type === 'airline-brand').enabled = false; } }).parts['flight-assignment'].html;
  assert.deepEqual([...flights.matchAll(/data-field="flight"[^>]*>(?:<bdi[^>]*>)?([^<]*)</g)].map((m) => m[1]), ['PD2254']);
});

test('v24287: the letters of the boards and colours of its own; words that would not be read are black or white; the status colours stay', () => {
  const draw = (canvas, airline) => screen(Object.assign({ 'airline-brand': airline === '' ? {} : { airline: airline || 'AC' } }, desks5to8), { change: (doc) => Object.assign(doc.canvas, canvas) });
  const family = (html) => /font-family:(.*?);--ck-/.exec(html)[1];
  // the letters: every typeface of the boards, the airport's when none is chosen
  assert.deepEqual(Object.keys(T.fonts).sort(), [...Schema.CHECKIN_LOOK.font].sort());
  const cut = draw({ font: 'cabinet-bold' }).parts;
  for (const type of ['airline-brand', 'flight-assignment', 'counter-status']) assert.equal(family(cut[type].html), Render.escapeHTML(Strings.withScripts(T.fonts['cabinet-bold'])), type);
  assert.equal(family(draw({ font: 'not-a-face' }).html), family(draw({}).html));
  // its own colours: the rows, the words on them, the band of the header
  const own = draw({ paint: { band: '#0b2545', rows: '#1fa65a', words: '#ffffff' } });
  const value = (html, name) => new RegExp('--ck-' + name + ':([^;]+);').exec(html)[1];
  const rows = own.parts['flight-assignment'].html;
  assert.equal(value(rows, 'odd'), '#1fa65a');
  assert.equal(value(rows, 'band'), '#0b2545');
  const contrast = (a, b) => { const rel = (h) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }; const x = rel(a), y = rel(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  for (const [paint, ink] of [[{ band: '#ffffff', rows: '#0b2545', words: '#f9c20b' }, '#f9c20b'], [{ band: '#ffffff', rows: '#f0f0f0', words: '#ffffff' }, '#000000'], [{ band: '#ffffff', rows: '#0b2545', words: '#2f8df4' }, '#FFFFFF']]) {
    const html = draw({ paint }).parts['flight-assignment'].html;
    assert.equal(value(html, 'odd-ink'), ink, JSON.stringify(paint));
    assert.ok(contrast(value(html, 'odd'), value(html, 'odd-ink')) >= 4.5 && contrast(value(html, 'even'), value(html, 'even-ink')) >= 4.5, 'read on both rows');
    assert.equal(Render.checkinWordsRead(paint), ink === paint.words);
  }
  // the band in its colour: flat, its words in what reads on it, the white cut of a lettering on a dark one
  const band = own.parts['airline-brand'].html;
  assert.match(band, /class="ck-band" style="color:#FFFFFF"/);
  const light = draw({ paint: { band: '#f9c20b', rows: '#0b2545', words: '#ffffff' } }, 'WS').parts['airline-brand'].html;
  assert.match(light, /class="ck-band" style="color:#000000"/);
  const dark = draw({ paint: { band: '#0b2545', rows: '#0b2545', words: '#ffffff' } }, 'WS').parts['airline-brand'].html;
  const ws = SHARED.FIDS_SHARED_WORDMARK.WS;
  if (Array.isArray(ws) && ws[1]) assert.ok(dark.includes(ws[1]) && !dark.includes(ws[0]), 'the white cut on the dark band');
  // with no airline, the band of the list in that colour, the light behind the airport kept
  const list = draw({ paint: { band: '#d64545', rows: '#0b2545', words: '#ffffff' } }, '').parts['airline-brand'].html;
  // (white on this red would be 4.38 to 1: black reads)
  assert.match(list, /--ck-b1:#d64545;--ck-b2:#d64545;--ck-b3:#d64545;--ck-b4:#d64545;--ck-white:#ffffff;color:#000000;/);
  // the status colours of the rows are those of the list, whatever is chosen
  const status = [...rows.matchAll(/<div class="ck-row([^"]*)"/g)].map((m) => m[1].trim());
  assert.deepEqual(status, ['is-final', 'is-late is-even', 'is-off'], 'the three of Air Canada');
  // the Studio starts My own from the colours on the screen now
  const doc = Schema.newDocument({ family: 'checkin', airport: YQM });
  doc.modules.find((m) => m.type === 'airline-brand').props.airline = 'AC';
  const start = Render.checkinColours(doc, { airport: YQM, scene: 'default', rows: { departures: ROWS, arrivals: [] }, language: 'en' });
  for (const key of ['band', 'rows', 'words']) assert.match(start[key], /^#[0-9a-f]{6}$/, key);
  assert.equal(Schema.checkinLookProblem({ paint: start }), '', 'and the server keeps them');
});

test('v24287: own colours on any ground: the words and the band words read at 4.5 to 1 or more, one colour on both rows where one reads on both', () => {
  const contrast = (a, b) => { const rel = (h) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }; const x = rel(a), y = rel(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const value = (html, name) => new RegExp('--ck-' + name + ':([^;]+);').exec(html)[1];
  // the swatches of the editor's red and grey, the mid tones where a soft black and white both fall under 4.5
  const grounds = ['#d64545', '#6c6c6c', '#757575', '#7a7a7a', '#808080', '#e0484c', '#c2185b', '#1fa65a', '#2f8df4', '#f9c20b', '#0b2545', '#ffffff', '#000000', '#8a6d3b', '#5b8def', '#ff6f00'];
  for (const ground of grounds) for (const words of ['#ffffff', '#000000', '#808080']) {
    const parts = screen(Object.assign({ 'airline-brand': { airline: 'AC' } }, desks5to8), { change: (doc) => { doc.canvas.paint = { band: ground, rows: ground, words }; } }).parts;
    const rows = parts['flight-assignment'].html;
    const odd = value(rows, 'odd'), even = value(rows, 'even'), oddInk = value(rows, 'odd-ink'), evenInk = value(rows, 'even-ink');
    const at = ground + ' ' + words;
    assert.ok(contrast(odd, oddInk) >= 4.5 && contrast(even, evenInk) >= 4.5, at + ': ' + oddInk + ' ' + evenInk);
    const one = ['#000000', '#FFFFFF', words].some((ink) => contrast(odd, ink) >= 4.5 && contrast(even, ink) >= 4.5);
    if (one) assert.equal(oddInk, evenInk, at + ': one colour on both rows');
    const band = /class="ck-band" style="color:(#[0-9A-Fa-f]{6})"/.exec(parts['airline-brand'].html)[1];
    assert.ok(contrast(ground, band) >= 4.5, at + ': the band words ' + band);
  }
});

test('v24287: upright, the counters staff typed stay with the word Check-in off: on the bar under the band; no bar stands empty', () => {
  const typed = { en: 'Counters 5 to 8', fr: 'Comptoirs 5 à 8' };
  const head = (props) => screen(Object.assign({ 'airline-brand': Object.assign({ airline: 'AC', counters: typed }, props) }, desks5to8), { change: (doc) => Object.assign(doc.canvas, { width: 1080, height: 1920 }) }).parts['airline-brand'].html;
  const all = head({});
  assert.match(all, /class="ck-head is-airline is-tall/);
  // as before: the words under the title in the tab, the date on the bar
  assert.match(all, /<div class="ck-datebar"><i class="ck-gap"><\/i><span class="ck-date"/);
  assert.match(all, /<div class="ck-tab">[\s\S]*Counters 5 to 8[\s\S]*<\/div>/);
  for (const props of [{ showTitle: false }, { showTitle: false, showDate: false }]) {
    const html = head(props);
    assert.match(words(html), /Counters 5 to 8/, JSON.stringify(props));
    assert.match(html, /<div class="ck-datebar"><span class="ck-range" data-fit data-fit-group="[^"]*" style="font-size:([\d.]+)em">/, JSON.stringify(props));
    assert.ok(Number(/class="ck-range"[^>]*font-size:([\d.]+)em/.exec(html)[1]) <= 2.15);
    assert.doesNotMatch(html, /no-bar/, 'the bar has the counters on it');
    assert.match(html, /class="ck-head is-airline is-tall[^"]* no-tab"/);
  }
  assert.match(head({ showTitle: false }), /<span class="ck-range"[^>]*>[\s\S]*<\/span><span class="ck-date"/, 'the counters, then the date');
  // the date off and the title on: the counters in the tab, and no empty bar under the band
  const dateless = head({ showDate: false });
  assert.match(dateless, /no-bar"/);
  assert.doesNotMatch(dateless, /class="ck-datebar"/);
  assert.match(dateless, /<div class="ck-tab">[\s\S]*Counters 5 to 8/);
});

test('v24287: My own starts from the colours on the screen; with no airline, the band of the list, not white', () => {
  const OCT5 = Date.parse('2026-10-05T15:00:00Z');   // no snow, no New Year, no Acadian day
  const context = { nowMs: OCT5, clock: { time: '11:00am', time24: '11:00', date: 'Monday, October 5', minutes: 660 } };
  const before = screen(desks5to8, { context });
  const b1 = /--ck-b1:(#[0-9a-fA-F]{6});/.exec(before.parts['airline-brand'].html)[1].toLowerCase();
  const start = Render.checkinColours(before.doc, { airport: YQM, scene: 'default', rows: { departures: ROWS, arrivals: [] }, language: 'en', nowMs: OCT5 });
  assert.equal(start.band, b1);
  assert.notEqual(start.band, '#ffffff');
  const rows = before.parts['flight-assignment'].html, value = (html, name) => new RegExp('--ck-' + name + ':([^;]+);').exec(html)[1].toLowerCase();
  assert.deepEqual([start.rows, start.words], [value(rows, 'odd'), value(rows, 'odd-ink')]);
  // picked, nothing else changed: the band in that colour, words that read on it
  const own = screen(desks5to8, { context, change: (doc) => { doc.canvas.paint = start; } }).parts['airline-brand'].html;
  assert.match(own, new RegExp('--ck-b1:' + start.band + ';--ck-b2:' + start.band + ';--ck-b3:' + start.band + ';--ck-b4:' + start.band + ';--ck-white:#ffffff;color:#FFFFFF;'));
  // with an airline, the band of its gate sign, as before
  const ac = screen(Object.assign({ 'airline-brand': { airline: 'AC' } }, desks5to8), { context });
  assert.equal(Render.checkinColours(ac.doc, { airport: YQM, scene: 'default', rows: { departures: ROWS, arrivals: [] }, language: 'en', nowMs: OCT5 }).band, value(ac.parts['airline-brand'].html, 'band'));
});

test('v24287: a header hidden in another look only leaves that look as it was before (no airline there); hidden in the usual look it still names the airline', () => {
  const night = (where) => (doc) => {
    doc.scenes.push(Schema.normalizeScene({ id: 'night', label: 'Night', priority: 11, rule: { kind: 'time', from: '22:00', to: '05:00' } }, 1));
    const head = doc.modules.find((m) => m.type === 'airline-brand');
    if (where === 'look') doc.scenes[1].overrides[head.id] = { enabled: false };
    if (where === 'usual') head.enabled = false;
    if (where === 'gone') doc.modules = doc.modules.filter((m) => m !== head);
  };
  const flights = (props, where) => screen(Object.assign({ 'airline-brand': props }, desks5to8), { change: night(where), context: { scene: 'night' } }).parts['flight-assignment'].html;
  const numbers = (html) => [...html.matchAll(/data-field="flight"[^>]*>(?:<bdi[^>]*>)?([^<]*)</g)].map((m) => m[1]);
  // the typeface and the colours (not the sizes, which follow the room)
  const vars = (html) => /style="([^"]*--ck-odd[^"]*)"/.exec(html)[1].split(';--ck-px:')[0];
  const look = flights({ airline: 'AC' }, 'look');
  // as a v24286 TV drew it: the look without a header, so without an airline
  assert.equal(vars(look), vars(flights({ airline: 'AC' }, 'gone')));
  assert.deepEqual(numbers(look), ['8657', '2254', '8661', '651'], 'the flights of every airline, as before');
  // hidden in the usual look (new with v24287): still the screen of its airline
  const usual = flights({ airline: 'AC' }, 'usual');
  assert.equal(vars(usual), vars(flights({ airline: 'AC' }, '')));
  assert.deepEqual(numbers(usual), ['AC8657', 'AC8661', 'AC651'], 'the flights of its airline');
});

test('v24287: a check-in design that chose none of it is drawn exactly as before', () => {
  // canvasHTML of 240 check-in screens at v24286 (two airports, all airlines
  // and three of them, parts made, hidden and deleted, one flight, upright,
  // the snow, New Year's Eve and August, English and Arabic, on a TV and in
  // the editor), by airport and airline.
  // v24298 - the same screens in the board face, Orion Nord (a screen that
  // chose no face is drawn in it, measured 1.06 as wide). With the face of
  // v24286 put back as the default, the v24298 code gave the hashes of v24286
  // (e35065b2..., ea5dcd65...): the face is the only change.
  const BEFORE = { 'YQM all': '9ff3f1ad8043432e', 'YQM AC': 'aef92380d9e78ee5', 'YQM WS': '38f007b8c5161307', 'YQM LH': '7430cc351f52f059', 'YHZ all': '1809c268f55416c7', 'YHZ AC': 'ba0131e3c18ef8e2', 'YHZ WS': '75481aed4cbf8777', 'YHZ LH': '6f2ae23046279327' };
  const YHZ = { id: 'yhz', iata: 'YHZ', name: 'Halifax Stanfield International Airport', timezone: 'America/Halifax' };
  const rows = [['AC 8657', 'Montréal (YUL)', '4', '1:45 PM', 'Final call'], ['PD 2254', 'Ottawa (YOW)', '3', '2:15 PM', 'On time'], ['AC 8661', 'Montréal (YUL)', '2', '5:30 PM', 'Delayed'], ['AC 651', 'Toronto (YYZ)', '—', '6:05 PM', 'Cancelled'], ['WS 300', 'Calgary (YYC)', '1', '7:10 PM', 'Boarding']];
  const days = { dec20: Date.parse('2026-12-20T17:20:05Z'), dec31: Date.parse('2026-12-31T23:20:05Z'), aug5: Date.parse('2026-08-05T15:00:00Z') };
  const groups = {};
  for (const airport of [YQM, YHZ]) for (const airline of ['', 'AC', 'WS', 'LH']) for (const shape of ['made', 'hidden', 'deleted', 'one', 'upright']) for (const day of Object.keys(days)) for (const language of ['en', 'ar']) for (const editing of [false, true]) {
    if ((language === 'ar' || editing) && day !== 'dec20') continue;
    const doc = Schema.newDocument({ family: 'checkin', id: 'desk', airport });
    doc.modules.forEach((m, i) => {
      m.id = 'm' + i;
      if (m.type === 'airline-brand' && airline) m.props.airline = airline;
      if (m.type === 'counter-status' && shape !== 'one') Object.assign(m.props, { counterFrom: 5, counterTo: 8, closedCounters: [6] });
      if (m.type === 'queue-guidance' && shape === 'made') m.props.body = { en: 'Bags close 45 minutes before' };
      if (shape === 'hidden' && (m.type === 'counter-status' || m.type === 'passenger-message')) m.enabled = false;
    });
    if (shape === 'deleted') doc.modules = doc.modules.filter((m) => m.type !== 'flight-assignment' && m.type !== 'queue-guidance');
    if (shape === 'upright') Object.assign(doc.canvas, { width: 1080, height: 1920 });
    const html = Render.canvasHTML(doc, { airport, family: 'checkin', canvas: doc.canvas, language, languages: [language, 'fr'], direction: language === 'ar' ? 'rtl' : 'ltr', scene: 'default',
      clock: { time: '1:20pm', time24: '13:20', date: Strings.date(new Date(days[day]), language, { weekday: 'long', month: 'long', day: 'numeric' }, airport.timezone), minutes: 800 },
      rows: { departures: shape === 'one' ? rows.slice(0, 1) : rows, arrivals: [] }, nowMs: days[day], strictWords: !editing, editing, selectedId: editing ? 'm1' : null });
    const key = [airport.iata, airline || 'all', shape, day, language, editing ? 'editor' : 'tv'].join(' ');
    (groups[airport.iata + ' ' + (airline || 'all')] = groups[airport.iata + ' ' + (airline || 'all')] || []).push(key + '=' + crypto.createHash('sha256').update(html).digest('hex').slice(0, 16));
  }
  const now = Object.fromEntries(Object.entries(groups).map(([group, list]) => [group, crypto.createHash('sha256').update(list.join('\n')).digest('hex').slice(0, 16)]));
  assert.deepEqual(now, BEFORE);
  // and the first of each choice, written out, is the same screen
  const plain = screen(desks5to8).html;
  assert.equal(screen(desks5to8, { change: (doc) => Object.assign(doc.canvas, { corners: 'round', arrange: 'flights-top' }) }).html, plain);
});
