'use strict';
// WHY THIS EXISTS
//
// v24233. SEARCH FINDS AIRPORT CODES AND SPACED FLIGHT NUMBERS. A read of
// every menu feature found, of the two searches of a board:
//   - the search box of the bar (applySearch, fids-core.js) checked a query of
//     one to three letters only as an airline code or the start of a flight
//     number, so YYZ found nothing;
//   - Find a Flight (_searchFlightNow, menu.js) took the airport code from the
//     city whenever the row had one (every row has), so YYZ never matched;
//     AC 1606 with its space found nothing; and Enter after No results opened
//     the flight of the search before;
//   - the search box of the bar narrows the rows of the departures and
//     arrivals board only, and sat there doing nothing on a gate screen, the
//     baggage hall and the air traffic screen;
//   - the gate or belt box of the Display dropdown had no heading: a visitor
//     saw a bare GATE 3.
// The real code of the files runs here: the helpers of fids-core.js with its
// real tables of city names, the Find a Flight of menu.js with the real store
// of words, and the real menubar.js over the real markup of the four boards.
// Only the DOM and the window around them are stand-ins. No request leaves
// the test.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const PUB = path.resolve(__dirname, '..', 'fids-current');
const read = (f) => fs.readFileSync(path.join(PUB, f), 'utf8');
const CORE = read('js/fids-core.js');
const MENU = read('js/menu.js');
const MENUBAR = read('js/menubar.js');
const BS_SRC = read('js/board-strings.js');
const MENU_HTML = read('menu.html');
const STORE = require('../fids-current/js/board-strings.js');
const NINE = ['en', 'fr', 'es', 'de', 'it', 'pt', 'ja', 'zh', 'ar'];

// ── lifting real code ───────────────────────────────────────────────────────
// A function, by name, brace for brace, past strings and comments.
function lift(src, name) {
  const m = new RegExp('(^|\\n)[ \\t]*function ' + name + '\\(').exec(src);
  assert.ok(m, name + ' must be defined');
  return src.slice(m.index + m[1].length, closeOf(src, src.indexOf('{', m.index)) + 1);
}
// The object of a top-level const (const CITY = { ... }), as a var.
function liftObject(src, name) {
  const m = new RegExp('\\nconst ' + name + ' = \\{').exec(src);
  assert.ok(m, name + ' must be defined');
  const open = src.indexOf('{', m.index);
  return 'var ' + name + ' = ' + src.slice(open, closeOf(src, open) + 1) + ';';
}
function closeOf(src, open) {
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') { i = src.indexOf('\n', i); continue; }
    if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i) + 1; continue; }
    if (c === '"' || c === "'" || c === '`') {
      for (i++; i < src.length; i++) { if (src[i] === '\\') { i++; continue; } if (src[i] === c) break; }
      continue;
    }
    if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return i;
  }
  throw new Error('unterminated');
}
const lineOf = (src, re, what) => { const m = re.exec(src); assert.ok(m, what + ' must be declared'); return m[0]; };
// the escape of the board, as written (its quote regexes are past what lift reads)
const ESC = CORE.slice(CORE.indexOf('function fidsEscHtml(v) {'), CORE.indexOf("\nif (typeof window !== 'undefined') window.fidsEscHtml"));

// The helpers of the search in fids-core.js, with the tables they read.
const SEARCH_CORE = () => [
  liftObject(CORE, 'CITY'), liftObject(CORE, 'CITY_FR'),
  lineOf(CORE, /var _CITY_CODE_TAIL = [^\n]+;/, '_CITY_CODE_TAIL'),
  lineOf(CORE, /var _FIDS_SEARCH_NAMES = \{\};/, '_FIDS_SEARCH_NAMES'),
  ...['_stripCityCode', '_dispIata', '_realIata', 'airportCityNameSafe_v21877', '_fidsCsCarrier', '_fidsRowSellers',
    'fidsSearchKey', 'fidsRowPlaceCodes', 'fidsRowPlaceNames', 'applySearch'].map((n) => lift(CORE, n))
].join('\n');

// A Moncton board, its rows as the feed mapper writes them: the city of the
// other end in English with the code the passengers see ('City | CODE'), the
// code of the row in _locIata (Saint-Hubert at Montréal is YHU, printed MET), the stops
// of a row with several in _stops.
const DEP = [
  { flight: 'AC1606', airline: 'AC', dest: 'Toronto | YYZ', _locIata: 'YYZ', gate: '4', terminal: '1' },
  { flight: 'PD2370', airline: 'PD', dest: 'Ottawa | YOW', _locIata: 'YOW', gate: '3', terminal: '1' },
  { flight: 'AC8899', airline: 'AC', dest: 'Montréal | YUL', _locIata: 'YUL', gate: '2', terminal: '1' },
  { flight: 'PD2232', airline: 'PD', dest: 'Toronto · Billy Bishop | YTZ', _locIata: 'YTZ', gate: '1', terminal: '1' },
  { flight: 'AC860', airline: 'AC', dest: 'London | LHR', _locIata: 'LHR', gate: '5', terminal: '1' },
  { flight: '5T502', airline: '5T', dest: 'Iqaluit | YFB', _locIata: 'YFB', _stops: [{ iata: 'YFB', city: '' }, { iata: 'YRT', city: '' }, { iata: 'YZF', city: '' }], gate: '6', terminal: '1' },
  { flight: 'PB935', airline: 'PB', dest: 'Montréal · Saint-Hubert | MET', _locIata: 'YHU', gate: '7', terminal: '1' }
];
const ARR = [
  { flight: 'AC1605', airline: 'AC', origin: 'Toronto | YYZ', _locIata: 'YYZ', _belt: '2', terminal: '1' },
  { flight: 'WS812', airline: 'WS', origin: 'Calgary | YYC', _locIata: 'YYC', _belt: '1', terminal: '1' }
];
// Rows to cities of Europe, for the names of the tables in other languages
// and the letters that carry no separate accent (Tromsø, Wrocław).
const EUR = [
  { flight: 'AZ7631', airline: 'AZ', dest: 'Venice | VCE', _locIata: 'VCE', gate: '8', terminal: '1' },
  { flight: 'SK4417', airline: 'SK', dest: 'Tromsø | TOS', _locIata: 'TOS', gate: '9', terminal: '1' },
  { flight: 'LO3920', airline: 'LO', dest: 'Wrocław | WRO', _locIata: 'WRO', gate: '10', terminal: '1' }
];
const NAMES = { AC: 'Air Canada', PD: 'Porter Airlines', WS: 'WestJet', PB: 'PAL Airlines', '5T': 'Canadian North' };

// The search box of the board: applySearch over the rows, a query typed.
function boardSearch(langs, lang) {
  const ctx = { console: { log() {}, warn() {}, error() {} }, Intl, Object, Array, String, RegExp, JSON, Math };
  vm.createContext(ctx);
  vm.runInContext([
    'var langs = ' + JSON.stringify(langs) + ', lang = ' + JSON.stringify(lang || langs[0]) + ';',
    'var searchQuery = "", filterAirline = "", filterTerminal = "", filterRegion = "", filterStatus = "", filterTimeFrom = "", filterTimeTo = "";',
    'var AIRLINE_NAME = ' + JSON.stringify(NAMES) + ';',
    'var AIRPORT_DISPLAY_IATA = { YHU: "MET" };',
    SEARCH_CORE(),
    // what onSearch keeps of the field: trimmed, in small letters
    'function find(rows, q) { searchQuery = String(q).trim().toLowerCase(); return applySearch(rows).map(function (r) { return r.flight; }); }'
  ].join('\n'), ctx);
  // (an array of this test, not of the page: deepEqual compares prototypes)
  const inner = ctx.find;
  return { fidsSearchKey: ctx.fidsSearchKey, find: (rows, q) => Array.from(inner(rows, q)) };
}

test('the search box of the board finds the airport at the other end by its code: YYZ finds the rows to or from Toronto Pearson', () => {
  const S = boardSearch(['en', 'fr']);
  for (const q of ['YYZ', 'yyz', ' Yyz ']) {
    assert.deepEqual(S.find(DEP, q), ['AC1606'], q + ': the departures board, to Toronto Pearson');
    assert.deepEqual(S.find(ARR, q), ['AC1605'], q + ': the arrivals board, from Toronto Pearson');
  }
  assert.deepEqual(S.find(DEP, 'YTZ'), ['PD2232'], 'Billy Bishop is its own code');
  assert.deepEqual(S.find(DEP, 'MET'), ['PB935'], 'the code passengers see for Saint-Hubert');
  assert.deepEqual(S.find(DEP, 'YHU'), ['PB935'], 'and the code of the row behind it');
  assert.deepEqual(S.find(DEP, 'YZF'), ['5T502'], 'a stop of a row with several');
  assert.deepEqual(S.find(DEP, 'LHR'), ['AC860']);
  // what a short query found before still finds it: an airline code, the start of a flight number
  assert.deepEqual(S.find(DEP, 'AC'), ['AC1606', 'AC8899', 'AC860']);
  assert.deepEqual(S.find(DEP, 'PD2'), ['PD2370', 'PD2232']);
  assert.deepEqual(S.find(DEP, 'ZZZ'), [], 'a code no row has finds nothing');
});

test('the search box of the board reads a flight number without its spaces and dashes', () => {
  const S = boardSearch(['en', 'fr']);
  for (const q of ['AC 1606', 'AC1606', 'ac-1606', 'ac 1606', '1606', 'AC‑1606']) {
    assert.deepEqual(S.find(DEP, q), ['AC1606'], q);
  }
  assert.deepEqual(S.find(ARR, 'ac 1605'), ['AC1605']);
});

test('the search box of the board finds the city in English and in the languages of the board, accents aside', () => {
  const en = boardSearch(['en', 'fr'], 'en');
  assert.deepEqual(en.find(DEP, 'toronto'), ['AC1606', 'PD2232'], 'both Toronto airports');
  assert.deepEqual(en.find(DEP, 'montreal'), ['AC8899', 'PB935'], 'both Montréal airports, without the accent');
  assert.deepEqual(en.find(DEP, 'MONTRÉAL'), ['AC8899', 'PB935'], 'with it');
  assert.deepEqual(en.find(DEP, 'saint-hubert'), ['PB935']);
  assert.deepEqual(en.find(DEP, 'billy bishop'), ['PD2232'], 'the airport of a city with two');
  assert.deepEqual(en.find(DEP, 'Londres'), ['AC860'], 'London in French, on a board that shows French');
  // a board in English and Spanish: the city in English, and in French only when the board shows French
  // (Venise is French alone: Spanish says Venecia, English Venice)
  const es = boardSearch(['en', 'es'], 'en');
  assert.deepEqual(es.find(DEP, 'london'), ['AC860']);
  assert.deepEqual(es.find(EUR, 'venice'), ['AZ7631']);
  assert.deepEqual(es.find(EUR, 'Venise'), [], 'French is not on this board');
  assert.deepEqual(en.find(EUR, 'Venise'), ['AZ7631'], 'and is on a board that shows French');
  const fr = boardSearch(['fr', 'en'], 'fr');
  assert.deepEqual(fr.find(DEP, 'londres'), ['AC860']);
  assert.deepEqual(fr.find(DEP, 'london'), ['AC860'], 'English always');
  assert.deepEqual(fr.find(ARR, 'calgary'), ['WS812']);
});

test('the letters with no separate accent are read as the plain letters a keyboard has: tromso finds Tromsø, wroclaw finds Wrocław', () => {
  const S = boardSearch(['en', 'fr']);
  for (const [word, key] of [['Tromsø', 'tromso'], ['WROCŁAW', 'wroclaw'], ['Gießen', 'giessen'], ['Egilsstaðir', 'egilsstadir'],
    ['Ærø', 'aero'], ['Œuvre', 'oeuvre'], ['Đakovo', 'dakovo'], ['Dıyarbakır', 'diyarbakir'], ['Montréal', 'montreal']]) {
    assert.equal(S.fidsSearchKey(word), key, word);
  }
  assert.deepEqual(S.find(EUR, 'tromso'), ['SK4417']);
  assert.deepEqual(S.find(EUR, 'TROMSØ'), ['SK4417'], 'and as written');
  assert.deepEqual(S.find(EUR, 'wroclaw'), ['LO3920']);
  assert.deepEqual(S.find(EUR, 'Wrocław'), ['LO3920']);
  const F = findAFlight(['en', 'fr']);
  F.p.run('data = ' + JSON.stringify({ dep: EUR, arr: [] }) + ';');
  F.type('tromso'); F.pause();
  assert.deepEqual(F.found(), ['SK4417 dep'], 'Find a Flight too');
});

test('a query of nothing but dashes finds no row, never the whole board', () => {
  const S = boardSearch(['en', 'fr']);
  for (const q of ['-', '--', ' - ', '‐', '- -']) {
    assert.deepEqual(S.find(DEP, q), [], JSON.stringify(q));
  }
  // what finds something still does
  assert.deepEqual(S.find(DEP, 'AC-1606'), ['AC1606']);
  const F = findAFlight();
  F.type('-'); F.pause();
  assert.deepEqual(F.found(), [], 'Find a Flight finds none either');
  assert.match(F.results(), /No results/);
});

test('two or three characters of a script other than Latin are a name: the city in Japanese, Chinese or Arabic is found', () => {
  const S = boardSearch(['ja', 'en'], 'ja');
  const ROWS = [
    { flight: 'NH110', airline: 'NH', dest: '東京 | HND', _locIata: 'HND', gate: '11', terminal: '1' },
    { flight: 'CA992', airline: 'CA', dest: '北京 | PEK', _locIata: 'PEK', gate: '12', terminal: '1' },
    { flight: 'EK242', airline: 'EK', dest: 'دبي | DXB', _locIata: 'DXB', gate: '13', terminal: '1' }
  ];
  assert.deepEqual(S.find(ROWS, '東京'), ['NH110']);
  assert.deepEqual(S.find(ROWS, '北京'), ['CA992']);
  assert.deepEqual(S.find(ROWS, 'دبي'), ['EK242']);
  // and one to three plain letters stay a code or the start of a flight number, never a piece of a city
  assert.deepEqual(S.find(ROWS, 'HND'), ['NH110']);
  assert.deepEqual(S.find(ROWS, 'EK'), ['EK242']);
  assert.deepEqual(S.find(ROWS, 'kyo'), [], 'not the middle of Tokyo');
});

// ── the phone (app.html) ────────────────────────────────────────────────────

test('the phone reads a flight number without its spaces and dashes too: AC 1606 finds AC1606, as on the boards', () => {
  const APP = read('app.html');
  const ctx = { console };
  vm.createContext(ctx);
  vm.runInContext([
    'function cityOf(f) { return f.city || ""; }',
    'function dispIata(c) { return ({ YHU: "MET" })[c] || c; }',
    'function airlineName(f) { return f.airlineName || ""; }',
    lift(APP, 'matches')
  ].join('\n'), ctx);
  const CARDS = [
    { flight: 'AC1606', codeshares: ['UA8150'], city: 'Toronto', cityIata: 'YYZ', airlineName: 'Air Canada' },
    { flight: 'PB935', city: 'Montréal', cityIata: 'YHU', airlineName: 'PAL Airlines' },
    { flight: 'DL142', codeshares: ['KL6032'], city: 'Amsterdam', cityIata: 'AMS', airlineName: 'Delta' }
  ];
  // what the phone keeps of its field: trimmed, in small letters (render)
  const find = (q) => CARDS.filter((f) => ctx.matches(f, String(q).trim().toLowerCase())).map((f) => f.flight);
  for (const q of ['AC 1606', 'AC1606', 'ac-1606', 'ac 1606', 'AC‑1606', '1606']) assert.deepEqual(find(q), ['AC1606'], q);
  assert.deepEqual(find('UA 8150'), ['AC1606'], 'a codeshare number with its space');
  assert.deepEqual(find('kl-6032'), ['DL142']);
  // what found a card before still finds it
  assert.deepEqual(find('YYZ'), ['AC1606']);
  assert.deepEqual(find('MET'), ['PB935']);
  assert.deepEqual(find('toronto'), ['AC1606']);
  assert.deepEqual(find('delta'), ['DL142']);
  assert.deepEqual(find('-'), [], 'a lone dash finds nothing');
});

// ── Find a Flight (menu.js) ─────────────────────────────────────────────────

// A small DOM: elements with ids, classes, attributes, children, text, events.
function makeDom() {
  class El {
    constructor(tag) {
      this.tagName = String(tag).toUpperCase(); this.children = []; this.parentNode = null;
      this._attrs = {}; this.style = {}; this._ev = {}; this.id = ''; this.value = ''; this._text = ''; this.innerHTML = '';
      const cls = new Set(); this._cls = cls;
      this.classList = { add: (...c) => c.forEach((x) => cls.add(x)), remove: (...c) => c.forEach((x) => cls.delete(x)), contains: (c) => cls.has(c),
        toggle: (c, on) => { const v = on === undefined ? !cls.has(c) : !!on; if (v) cls.add(c); else cls.delete(c); return v; } };
    }
    set className(v) { this._cls.clear(); String(v).split(/\s+/).filter(Boolean).forEach((c) => this._cls.add(c)); }
    get className() { return [...this._cls].join(' '); }
    set textContent(v) { this._text = String(v); this.children = []; }
    get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); }
    get firstChild() { return this.children[0] || null; }
    get nextSibling() { const p = this.parentNode; if (!p) return null; return p.children[p.children.indexOf(this) + 1] || null; }
    get previousSibling() { const p = this.parentNode; if (!p) return null; return p.children[p.children.indexOf(this) - 1] || null; }
    get options() { return this.children.filter((c) => c.tagName === 'OPTION'); }
    appendChild(c) { if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = this; this.children.push(c); return c; }
    insertBefore(c, ref) { if (c.parentNode) c.parentNode.removeChild(c); const i = ref ? this.children.indexOf(ref) : -1; c.parentNode = this; if (i < 0) this.children.push(c); else this.children.splice(i, 0, c); return c; }
    removeChild(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); c.parentNode = null; return c; }
    setAttribute(k, v) {
      this._attrs[k] = String(v);
      if (k === 'id') this.id = String(v);
      if (k === 'class') this.className = v;
      if (k === 'style') { const d = /(?:^|;)\s*display\s*:\s*([\w-]+)/.exec(String(v)); if (d) this.style.display = d[1]; }
    }
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this._attrs, k) ? this._attrs[k] : null; }
    hasAttribute(k) { return Object.prototype.hasOwnProperty.call(this._attrs, k); }
    removeAttribute(k) { delete this._attrs[k]; }
    addEventListener(t, fn) { (this._ev[t] = this._ev[t] || []).push(fn); }
    fire(t) { (this._ev[t] || []).forEach((fn) => fn({ type: t, target: this, stopPropagation() {}, preventDefault() {} })); }
    click() { this.fire('click'); }
    *walk() { for (const c of this.children) { yield c; yield* c.walk(); } }
    matches(sel) {
      if (sel[0] === '#') return this.id === sel.slice(1);
      if (/[\[\]:]/.test(sel)) return false;
      const parts = sel.split('.').filter(Boolean);
      const tag = sel[0] !== '.' ? parts.shift() : null;
      if (tag && tag.toUpperCase() !== this.tagName) return false;
      return parts.every((c) => this._cls.has(c));
    }
    querySelector(sel) { for (const n of this.walk()) if (n.matches(sel)) return n; return null; }
    querySelectorAll(sel) { const out = []; for (const n of this.walk()) if (n.matches(sel)) out.push(n); return out; }
  }
  const html = new El('html'), head = new El('head'), body = new El('body');
  html.appendChild(head); html.appendChild(body);
  const document = {
    readyState: 'complete', documentElement: html, head, body,
    createElement: (t) => new El(t),
    createComment: () => new El('#comment'),
    getElementById: (id) => { for (const n of html.walk()) if (n.id === id) return n; return null; },
    querySelector: (s) => html.querySelector(s), querySelectorAll: (s) => html.querySelectorAll(s),
    addEventListener() {}
  };
  return { document, html, body };
}
const VOID = new Set(['br', 'hr', 'img', 'input', 'link', 'meta', 'source', 'wbr']);
function parseInto(dom, parent, html) {
  const stack = [parent];
  const re = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>|([^<]+)/g;
  let m;
  while ((m = re.exec(html))) {
    if (m[0].startsWith('<!--')) continue;
    const top = stack[stack.length - 1];
    if (m[5] != null) { const t = m[5].replace(/\s+/g, ' ').trim(); if (t) top._text = top._text ? top._text + ' ' + t : t; continue; }
    const tag = m[2].toLowerCase();
    if (m[1]) { for (let k = stack.length - 1; k > 0; k--) if (stack[k].tagName === tag.toUpperCase()) { stack.length = k; break; } continue; }
    const el = dom.document.createElement(tag);
    for (const a of m[3].matchAll(/([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'))?/g)) {
      const v = a[2] != null ? a[2] : (a[3] != null ? a[3] : '');
      el.setAttribute(a[1].toLowerCase(), v);
      if (a[1].toLowerCase() === 'value') el.value = v;
    }
    top.appendChild(el);
    if (tag === 'script' || tag === 'style') { const end = html.toLowerCase().indexOf('</' + tag, re.lastIndex); re.lastIndex = end < 0 ? html.length : end; continue; }
    if (!VOID.has(tag) && !m[4]) stack.push(el);
  }
}
// One window: the stand-in DOM, the real store, the languages of the board,
// timers kept to run by hand, events that reach their listeners.
function page(langs) {
  const dom = makeDom();
  const winEv = {}, timers = [], intervals = [];
  const ctx = {
    document: dom.document, console: { log() {}, warn() {}, error() {} }, Intl,
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, sessionStorage: { getItem: () => null, setItem() {} },
    location: { search: '', hostname: 'yqm.orionconnected.com', href: 'https://yqm.orionconnected.com/fids' },
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, clearTimeout() {},
    setInterval: (fn, ms) => { intervals.push({ fn, ms }); return intervals.length; }, clearInterval() {},
    getComputedStyle: (el) => ({ display: (el && el.style && el.style.display) || 'block' }), innerWidth: 1680,
    CustomEvent: function (t, init) { this.type = t; this.detail = init && init.detail; },
    addEventListener: (t, fn) => { (winEv[t] = winEv[t] || []).push(fn); },
    dispatchEvent: (e) => { (winEv[e.type] || []).forEach((fn) => fn(e)); return true; },
    fetch: () => { throw new Error('no request leaves this test'); }
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(BS_SRC, ctx);
  vm.runInContext('var langs = ' + JSON.stringify(langs) + '; var lang = ' + JSON.stringify(langs[0]) + ';', ctx);
  return { ctx, dom, timers, intervals, run: (src) => vm.runInContext(src, ctx) };
}

// Find a Flight on a board: its field, results and note (menu.html), the
// airport list of the board, the flights already loaded, and the real code.
function findAFlight(langs) {
  const p = page(langs || ['en', 'fr']);
  const d = p.dom.document;
  const box = d.createElement('div'); p.dom.body.appendChild(box);
  parseInto(p.dom, box, MENU_HTML.slice(MENU_HTML.indexOf('<div id="smTab_search"'), MENU_HTML.indexOf('<div id="smTab_customize"')));
  const ap = d.createElement('select'); ap.id = 'apSel'; ap.value = 'YQM'; p.dom.body.appendChild(ap);
  const went = [];
  const loc = { search: '', hostname: 'yqm.orionconnected.com', pathname: '/fids' };
  Object.defineProperty(loc, 'href', { get: () => 'https://yqm.orionconnected.com/fids', set: (v) => went.push(String(v)) });
  p.ctx.location = loc;
  p.run([
    'var data = ' + JSON.stringify({ dep: DEP, arr: ARR }) + ';',
    'var AIRLINE_NAME = ' + JSON.stringify(NAMES) + ';',
    'var AIRPORT_DISPLAY_IATA = { YHU: "MET" };',
    'var _searchDebounceTimer = null;',
    SEARCH_CORE(), ESC,
    ...['fidsBarLang', 'fidsBarResult', 'fidsBarNoMatch', 'fidsBarNotYet'].map((n) => lift(CORE, n)),
    ...['_menuEsc', '_menuBarLangOn', 'menuSearchFlight', '_searchFlightNow', 'menuSearchPickFirst', 'menuSearchPick',
      '_navigateToFlight', '_menuBoardUrl', '_flightToast'].map((n) => lift(MENU, n))
  ].join('\n'));
  const field = d.getElementById('menuFlightSearch');
  const type = (q) => { field.value = q; p.ctx.menuSearchFlight(); };
  const pause = () => { const t = p.timers.filter((x) => x.ms === 150).pop(); assert.ok(t, 'the search waits for a pause'); p.timers.splice(p.timers.indexOf(t), 1); t.fn(); };
  // (an array of this test, not of the page: deepEqual compares prototypes)
  const found = () => Array.from(p.ctx._searchMatches || [], (m) => m.f.flight + ' ' + m.dir);
  const enter = () => p.ctx.menuSearchPickFirst();
  return { p, d, type, pause, found, enter, went, results: () => d.getElementById('menuFlightResult').innerHTML };
}

test('Find a Flight finds the airport at the other end by its code: YYZ finds the flights to and from Toronto Pearson', () => {
  const F = findAFlight();
  for (const q of ['YYZ', 'yyz', ' YyZ ']) {
    F.type(q); F.pause();
    assert.deepEqual(F.found(), ['AC1606 dep', 'AC1605 arr'], q);
  }
  assert.match(F.results(), /AC1606/);
  assert.match(F.results(), /Toronto \| YYZ/);
  F.type('MET'); F.pause();
  assert.deepEqual(F.found(), ['PB935 dep'], 'the code passengers see');
  F.type('YZF'); F.pause();
  assert.deepEqual(F.found(), ['5T502 dep'], 'a stop of a row with several');
  F.type('YYC'); F.pause();
  assert.deepEqual(F.found(), ['WS812 arr']);
});

test('Find a Flight reads a flight number without its spaces and dashes: AC 1606, AC1606, ac-1606 and 1606 find AC1606', () => {
  const F = findAFlight();
  for (const q of ['AC 1606', 'AC1606', 'ac-1606', 'ac 1606', '1606', 'AC – 1606']) {
    F.type(q); F.pause();
    assert.deepEqual(F.found(), ['AC1606 dep'], q);
  }
  assert.match(F.results(), />AC1606<\/span>/);
  assert.match(F.results(), />Gate 4<\/span>/, 'with its gate');
  // a number from its start, and the start of the number without its airline
  F.type('AC 16'); F.pause();
  assert.deepEqual(F.found(), ['AC1606 dep', 'AC1605 arr']);
  F.type('5T 502'); F.pause();
  assert.deepEqual(F.found(), ['5T502 dep'], 'an airline code with a digit');
  F.type('502'); F.pause();
  assert.deepEqual(F.found(), ['5T502 dep']);
  // Enter opens it
  F.type('AC 1606'); F.pause(); F.enter();
  assert.deepEqual(F.went, ['gids.html?ap=YQM&gate=4']);
});

test('Find a Flight finds the city in English and in the languages of the board, accents aside', () => {
  const F = findAFlight(['fr', 'en']);
  F.type('Londres'); F.pause();
  assert.deepEqual(F.found(), ['AC860 dep'], 'London in French');
  F.type('montreal'); F.pause();
  assert.deepEqual(F.found(), ['AC8899 dep', 'PB935 dep'], 'without its accent');
  F.type('Toronto'); F.pause();
  assert.deepEqual(F.found(), ['AC1606 dep', 'PD2232 dep', 'AC1605 arr']);
  F.type('calg'); F.pause();
  assert.deepEqual(F.found(), ['WS812 arr']);
});

test('Enter after No results opens nothing, nor does Enter on an empty field or before the search has run', () => {
  const F = findAFlight();
  F.type('AC 1606'); F.pause();
  assert.deepEqual(F.found(), ['AC1606 dep'], 'a search that finds a flight');
  F.type('zzzz'); F.pause();
  assert.match(F.results(), /No results for “zzzz”/);
  assert.deepEqual(F.found(), [], 'no match is kept');
  assert.equal(F.d.getElementById('menuFlightEmpty').style.display, 'none', 'and the note to start typing is not under No results');
  F.enter();
  assert.deepEqual(F.went, [], 'Enter after No results opens nothing (it opened AC1606)');
  F.type(''); F.pause(); F.enter();
  assert.deepEqual(F.went, [], 'nor on an empty field');
  assert.equal(F.d.getElementById('menuFlightEmpty').style.display, '', 'where the note to start typing is back');
  // a search that finds a flight, then a key and Enter at once, before the pause
  F.type('AC 1606'); F.pause();
  F.type('qqqq'); F.enter();
  assert.deepEqual(F.went, [], 'Enter runs the search of what was typed first');
  assert.match(F.results(), /No results for “qqqq”/);
  F.type('YYZ'); F.enter();
  assert.deepEqual(F.went, ['gids.html?ap=YQM&gate=4'], 'and opens what that search finds');
});

// ── the bar (menubar.js) ────────────────────────────────────────────────────

const BODY_ATTRS = (html) => { const b = /\n<body\b([^>]*)>/.exec(html); assert.ok(b, 'the page has a body'); return [...b[1].matchAll(/([\w:-]+)\s*=\s*"([^"]*)"/g)]; };
const BAR = (html) => { const a = html.indexOf('<div class="ctrl show">'); const b = html.indexOf('<div id="apPanel"', a); assert.ok(a > 0 && b > a, 'the page has its bar'); return html.slice(a, b); };

// A board as a visitor meets it on a wall screen 1680 px wide: its bar, the
// visitor sections of menu.html, the real menubar.js and, when asked, the
// real changeScreenType of fids-core.js (the board around it stands in).
function boardBar(file, langs) {
  const p = page(langs || ['en', 'fr']);
  const html = read(file);
  for (const [, k, v] of BODY_ATTRS(html)) p.dom.body.setAttribute(k, v);
  const menu = p.dom.document.createElement('div'); p.dom.body.appendChild(menu);
  parseInto(p.dom, menu, MENU_HTML);
  parseInto(p.dom, p.dom.body, BAR(html));
  p.run(MENUBAR);
  p.intervals.slice().forEach((t) => t.fn());
  p.run([
    'var screenType = ' + (p.dom.body.getAttribute('data-page') === 'traffic' ? '"traffic"' : '"main"') + ', subScreenVal = "", _gateAdTimer = null;',
    'function _fidsOwnsScreenState() { return false; } function _restoreApLangs() {} function stopGateAds() {} function startGateAds() {}',
    'function render() {} function updateSubScreens() {} function _applyScreenChrome() {} function scheduleGateControlsAutoHide() {} function _fidsSyncUrl() {}',
    "function _fidsScreenId() { return ''; }",
    lift(CORE, '_fidsScreenPageFor'), lift(CORE, 'changeScreenType')
  ].join('\n'));
  const d = p.dom.document;
  const hidden = (el) => { for (let n = el; n; n = n.parentNode) if (n.style && n.style.display === 'none') return true; return false; };
  return { p, d, hidden, box: () => d.querySelector('.search-wrap'), head: () => d.getElementById('mbarSubHead') };
}

test('the search box of the bar shows on the departures and arrivals board and not on a gate, baggage or air traffic screen', () => {
  const fids = boardBar('fids.html');
  assert.equal(fids.hidden(fids.box()), false, 'fids.html: the board it narrows');
  for (const file of ['gids.html', 'bids.html', 'traffic.html']) {
    const b = boardBar(file);
    assert.ok(b.box(), file + ' has the box in its markup');
    assert.equal(b.hidden(b.box()), true, file + ': not shown from the start');
  }
  // the screen type changes on the page itself (the Screen type list, the boot of gids.html and bids.html)
  for (const [type, shown] of [['gate', false], ['baggage', false], ['main', true], ['gate', false], ['main', true]]) {
    fids.p.ctx.changeScreenType(type);
    assert.equal(fids.hidden(fids.box()), !shown, 'fids.html turned to ' + type);
  }
  const gids = boardBar('gids.html');
  gids.p.ctx.changeScreenType('gate');
  assert.equal(gids.hidden(gids.box()), true, 'gids.html once its gate is up');
  // v24299: the main board is a page of its own; the gate page opens it
  // (the departures page shows the box, as above) and draws no main board here
  gids.p.ctx.changeScreenType('main');
  assert.equal(gids.hidden(gids.box()), true, 'gids.html stays its gate');
  assert.match(String(gids.p.ctx.location.href), /^fids\.html\?ap=[A-Z]{3}&mode=(live|demo)&screen=main$/, 'and opens the departures page');
  const bids = boardBar('bids.html');
  bids.p.ctx.changeScreenType('baggage');
  assert.equal(bids.hidden(bids.box()), true, 'bids.html once its belts are up');
  // an added flight turns the board to its gate without changeScreenType: the bar reads the type when it comes down
  fids.p.ctx.changeScreenType('main');
  fids.p.run('screenType = "gate";');
  fids.d.getElementById('mbarHotzone').fire('mouseenter');
  assert.equal(fids.hidden(fids.box()), true, 'read again when the bar is brought down');
});

test('where the box is not shown, Find a Flight is: every board keeps a way to search', () => {
  for (const file of ['fids.html', 'gids.html', 'bids.html', 'traffic.html']) {
    const b = boardBar(file);
    if (file !== 'fids.html') b.p.ctx.changeScreenType(file === 'gids.html' ? 'gate' : file === 'bids.html' ? 'baggage' : 'traffic');
    const title = b.d.querySelectorAll('.mbar-title').find((t) => String(t.innerHTML).indexOf('Search') === 0);
    assert.ok(title, file + ': the Search dropdown is in the bar');
    assert.ok(title.parentNode.classList.contains('mbar-visitor'), file + ': for visitors');
    const field = b.d.getElementById('menuFlightSearch');
    assert.ok(field && title.parentNode.querySelector('#menuFlightSearch') === field, file + ': Find a Flight is in it');
    assert.equal(b.hidden(field), false, file + ': and shown');
    title.click();
    assert.ok(title.parentNode.classList.contains('open'), file + ': a visitor opens it');
  }
});

test('the gate or belt box has a heading: Gate on a gate screen, Carousel in the baggage hall, none on the main board', () => {
  const b = boardBar('fids.html');
  const head = b.head();
  assert.ok(head, 'the heading is built');
  assert.ok(head.classList.contains('mbar-sec') && head.classList.contains('mbar-visitor'), 'a section label of the bar, for visitors');
  assert.equal(head.nextSibling, b.d.getElementById('subScreenSel'), 'right over the gate or belt box');
  assert.equal(b.hidden(head), true, 'not on the main board, where there is no box');
  b.p.ctx.changeScreenType('gate');
  assert.equal(b.hidden(head), false);
  assert.equal(head.textContent, 'Gate');
  b.p.ctx.changeScreenType('baggage');
  assert.equal(head.textContent, 'Carousel');
  b.p.ctx.changeScreenType('main');
  assert.equal(b.hidden(head), true);
  const t = boardBar('traffic.html');
  assert.equal(t.hidden(t.head()), true, 'nor on the air traffic screen');
});

test('the heading is in the nine languages, the lead language of the board, right to left in Arabic', () => {
  for (const l of NINE) {
    const pair = [l, l === 'en' ? 'fr' : 'en'];
    for (const [file, type, key] of [['gids.html', 'gate', 'gateWord'], ['bids.html', 'baggage', 'appBelt']]) {
      const b = boardBar(file, pair);
      b.p.ctx.changeScreenType(type);
      const head = b.head();
      const want = STORE.bs(key, l);
      assert.ok(want && want.trim(), key + ' has ' + l);
      assert.equal(head.textContent, want, file + ' in ' + l);
      assert.equal(head.getAttribute('lang'), l, file + ': marked ' + l);
      assert.equal(head.getAttribute('dir'), l === 'ar' ? 'rtl' : null, file + ': ' + (l === 'ar' ? 'right to left' : 'left to right'));
      assert.equal(b.hidden(head), false, file + ' in ' + l + ': shown');
      // a short word over the box: it fits the dropdown (250 px and more) in every language
      assert.ok([...want].length <= 12, key + ' in ' + l + ' is a short heading: ' + want);
    }
  }
  // French first at an airport of Quebec, and again when the languages change
  const b = boardBar('gids.html', ['fr', 'en']);
  b.p.ctx.changeScreenType('gate');
  assert.equal(b.head().textContent, 'Porte');
  b.p.run('langs = ["en", "fr"];');
  b.p.ctx.BoardStrings.langsChanged();
  assert.equal(b.head().textContent, 'Gate');
});

test('nothing in the search asks the network: the helpers read the rows and the tables of the page', () => {
  for (const name of ['fidsSearchKey', 'fidsRowPlaceCodes', 'fidsRowPlaceNames', 'applySearch']) {
    assert.doesNotMatch(lift(CORE, name), /fetch\(|XMLHttpRequest|loadFlight|_fr24|\/acinfo|\/reg|\/opinfo/, name);
  }
  assert.doesNotMatch(lift(MENU, '_searchFlightNow'), /fetch\(|XMLHttpRequest|loadFlight/, '_searchFlightNow');
  assert.match(CORE, /window\.dispatchEvent\(new CustomEvent\('fids-screen-type-change'/, 'changeScreenType tells the bar');
});
