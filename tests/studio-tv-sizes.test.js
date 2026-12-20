'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// A STUDIO DESIGN ON A TV READS LIKE THE BOARDS: BIG TYPE, NOTHING TINY,
// NOTHING CUT (v24237).
//
// The Studio player draws a design in the real page, in headless Chrome, at
// the sizes of the wall (1920x1080, a 1920 TV, and 1680x1050, the boards'
// measuring size), and the size of every word on it is read from the page:
//
//   · NOTHING TINY: each kind of module has the smallest size its words may
//     take on a 1920-wide canvas (TARGETS, in px there; a 1680 window draws
//     the canvas 1680 wide and the sizes scale with it). Before v24237 the
//     modules were sized in vw of the window with caps of 10 to 17 px: on a
//     1920 TV the weather card's label and word were 10 px, the gate's status
//     13, the band 17. The flight number stays the biggest word of the gate,
//     the belt number the biggest of the belt.
//   · ROWS OF THE BOARDS: a flight table's rows are at least the boards'
//     Medium row (42 px at 1920).
//   · NOTHING CUT: every word stands inside its module and inside every box
//     on its way there that hides what passes it (a quarter of its size of
//     slack up and down, where glyphs stand past their line), no box that
//     is fitted and hides what passes it has a line past its foot, and no
//     box ends its words with an ellipsis. On a TV the padding of a module
//     once pushed its last line out under it (the weather word, the line
//     under an ad), and a text block of two lines in a module a little short
//     for them lost the feet of its second line (size-clip).
//   · ONE PIECE, ONE SIZE: a flight number, a gate or belt, a time and a
//     name of one word (Mont-Joli) stand on one line (never AC / 1983, never
//     MONT- / JOLI), and every cell of a column of a table
//     is one size, its heads one size (as the boards draw every time of a
//     list one size), in a table as narrow as 45 % of the canvas too
//     (size-narrow; there the words may be under their targets, the table
//     is too narrow for them, but never split and never cut).
//   · NO SIDEWAYS SCROLL on the page.
//   · CHECK-IN (v24277): it hangs beside the gate and the flight list, so it
//     is read at the wall's sizes, at 3840x2160 and upright (1080x1920), in
//     one language and in two at a time, with long cities, one flight, none,
//     no counters and twelve: a row of a flight no smaller than the list's, a
//     counter's number at least one and a half times its word, every picture
//     loaded, the screen filled to its foot.
//   · THE WEATHER ICON: the weather card and the strip at the foot of a
//     board show the boards' flat icon for the sky, and it loads.
//
// Every family of design is drawn (the departures and arrivals hall, the
// gate, the belt, check-in), with the building blocks (an ad, a text, a
// clock), the emergency screen, a text block of two lines in a module a
// little short for them and a narrow table, in all nine board languages (the
// longest words are de and pt; ja, zh and ar have fonts of their own, ar is
// right to left) at both sizes. The page is the player as staff open it
// (?design=), at ten past ten of a December morning in Moncton: the server,
// the router of the boards and the weather are answered in the page (SERVER),
// every host but this checkout's unreachable. It skips when no Chrome or
// Chromium is installed.
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const HARNESS = pathToFileURL(path.join(__dirname, 'render', 'words.mjs')).href;

// The smallest size, in px on a 1920-wide canvas, of the words of each kind
// of module; 'all' is every word of it, the other keys a part of it (a
// class of the element the words are in).
const TARGETS = {
  'airport-header': { all: 18, 'fx-title': 40, 'fx-clock': 40 },
  'flight-table': { all: 18, cell: 22 },
  'claim-table': { all: 18, cell: 22 },
  'advertisement': { all: 18, 'ad-head': 40, 'ad-body': 22 },
  'weather': { all: 18, 'fx-temp': 28 },
  'destination-weather': { all: 18, 'wx-label': 18, 'wx-word': 24, 'wx-city': 40, 'wx-temp': 40 },
  'gate-flight': { all: 36, 'gf-dest': 40 },
  'boarding-state': { all: 28 },
  'oversize-message': { all: 28 },
  'passenger-message': { all: 28 },
  'queue-guidance': { all: 28 },
  'belt-hero': { all: 22 },
  'airline-brand': { all: 26, 'ck-name': 56, 'ck-word': 56, 'ck-clock': 56 },
  'flight-assignment': { all: 30, 'ck-number': 36, 'ck-city': 36, 'ck-code': 36, 'ck-gate': 36 },
  'counter-status': { all: 26 },
  'text': { all: 18 },
  'clock': { all: 18 },
  'emergency': { all: 24 }
};
const ROW_MIN = 42;
// a row of the check-in screen: the rows of a departures list on the same wall
const DESK_ROW_MIN = 70;

// The designs, as the server has them published, made when the player asks for
// the first: the starter of each family, a hall with every building block that
// shows words, the gate with its ad, and the emergency screen.
const DESIGNS = `function () {
  var S = window.OrionStudioSchema, A = window.OrionStudioAirports;
  var ap = A.resolve(location.hostname, location.search);
  var pub = {};
  var put = function (d) { pub[d.id] = { version: 1, document: d }; };
  ['fids', 'gids', 'bids', 'checkin'].forEach(function (fam) {
    var d = S.newDocument({ family: fam, airport: ap, id: 'size-' + fam, name: 'size ' + fam });
    d.modules.forEach(function (m) { m.enabled = true; });
    put(d);
  });
  var b = S.newDocument({ family: 'fids', airport: ap, id: 'size-blocks', name: 'size blocks' });
  b.modules = b.modules.filter(function (m) { return m.type !== 'flight-table'; });
  var words = { en: 'Welcome to the airport', fr: 'Bienvenue \\u00e0 l\\u2019a\\u00e9roport', es: 'Bienvenidos al aeropuerto', de: 'Willkommen am Flughafen',
    it: 'Benvenuti in aeroporto', pt: 'Bem-vindos ao aeroporto', ja: '\\u7a7a\\u6e2f\\u3078\\u3088\\u3046\\u3053\\u305d', zh: '\\u6b22\\u8fce\\u5149\\u4e34\\u673a\\u573a', ar: '\\u0645\\u0631\\u062d\\u0628\\u064b\\u0627 \\u0628\\u0643\\u0645 \\u0641\\u064a \\u0627\\u0644\\u0645\\u0637\\u0627\\u0631' };
  b.modules.push(S.normalizeModule({ id: 'blk-text', type: 'text', props: { text: words, size: 2.2 }, layout: { x: 3, y: 24, w: 60, h: 14 } }, 'fids', 10));
  b.modules.push(S.normalizeModule({ id: 'blk-clock', type: 'clock', props: { size: 4 }, layout: { x: 3, y: 42, w: 30, h: 22 } }, 'fids', 11));
  put(b);
  // two lines of words at 4% of the canvas in a module a little short for
  // them: the feet of the second line were cut, and nothing made it smaller
  var c = S.newDocument({ family: 'fids', airport: ap, id: 'size-clip', name: 'size clip' });
  c.modules = c.modules.filter(function (m) { return m.type === 'airport-header'; });
  var long = { en: 'Welcome to the Moncton airport, enjoy jogging happy', fr: 'Bienvenue \u00e0 l\u2019a\u00e9roport de Moncton, bon voyage', es: 'Bienvenidos al aeropuerto de Moncton, buen viaje',
    de: 'Willkommen am Flughafen Moncton, gute Reise', it: 'Benvenuti all\u2019aeroporto di Moncton, buon viaggio', pt: 'Bem-vindos ao aeroporto de Moncton, boa viagem',
    ja: '\u30e2\u30f3\u30af\u30c8\u30f3\u7a7a\u6e2f\u3078\u3088\u3046\u3053\u305d\u3001\u826f\u3044\u65c5\u3092\u304a\u697d\u3057\u307f\u304f\u3060\u3055\u3044',
    zh: '\u6b22\u8fce\u5149\u4e34\u8499\u514b\u987f\u673a\u573a\uff0c\u795d\u60a8\u65c5\u9014\u6109\u5feb\uff0c\u4e00\u8def\u5e73\u5b89\u987a\u5229',
    ar: '\u0645\u0631\u062d\u0628\u064b\u0627 \u0628\u0643\u0645 \u0641\u064a \u0645\u0637\u0627\u0631 \u0645\u0648\u0646\u0643\u062a\u0648\u0646\u060c \u0631\u062d\u0644\u0629 \u0633\u0639\u064a\u062f\u0629' };
  c.modules.push(S.normalizeModule({ id: 'blk-long', type: 'text', props: { text: long, size: 4, uppercase: false }, layout: { x: 3, y: 30, w: 60, h: 14.5 } }, 'fids', 10));
  put(c);
  // the hall's table at 45% of the canvas with eight rows
  var n = S.newDocument({ family: 'fids', airport: ap, id: 'size-narrow', name: 'size narrow' });
  n.modules.forEach(function (m) {
    m.enabled = true;
    if (m.type === 'flight-table') { m.layout.w = 45; m.props.maxRows = 8; }
    if (m.type === 'advertisement') { m.layout.x = 50; m.layout.w = 48; }
  });
  put(n);
  var e = S.newDocument({ family: 'fids', airport: ap, id: 'size-emergency', name: 'size emergency' });
  e.scenes.push({ id: 'emergency', label: 'Emergency', priority: 100, rule: { kind: 'data', condition: 'any-boarding' }, overrides: {} });
  put(e);
  // v24278 — check-in: a queue line is drawn once it has words; then the desks
  // of one airline (twelve counters, some closed) and an airline with no
  // departure left today
  var part = function (d, type) { return d.modules.filter(function (m) { return m.type === type; })[0]; };
  part(pub['size-checkin'].document, 'queue-guidance').props.body = words;
  [['size-desk', 'AC', 5, 16, [6, 7, 16]], ['size-desk-none', 'TS', 1, 2, []]].forEach(function (x) {
    var k = S.newDocument({ family: 'checkin', airport: ap, id: x[0], name: x[0] });
    k.modules.forEach(function (m) { m.enabled = true; });
    part(k, 'airline-brand').props.airline = x[1];
    Object.assign(part(k, 'counter-status').props, { counterFrom: x[2], counterTo: x[3], closedCounters: x[4] });
    put(k);
  });
  // one flight (the cards of the gate sign), every airline and no counters, and
  // the screens of two languages at a time (a design whose own are those two)
  [['size-desk-one', 'PD', 4, 4, []], ['size-desk-bare', '', '', '', []], ['size-pair-fr', 'AC', 5, 8, [7], ['en', 'fr']], ['size-pair-de', 'AC', 1, 12, [2, 12], ['de', 'pt']],
    ['size-pair-ar', '', '', '', [], ['en', 'ar']], ['size-pair-ja', 'PB', 98, 99, [98], ['ja', 'zh']]].forEach(function (x) {
    var k = S.newDocument({ family: 'checkin', airport: ap, id: x[0], name: x[0] });
    part(k, 'airline-brand').props.airline = x[1];
    Object.assign(part(k, 'counter-status').props, { counterFrom: x[2], counterTo: x[3], closedCounters: x[4] });
    if (x[5]) k.languages.enabled = x[5];
    put(k);
  });
  return pub;
}`;

const DOCS = ['size-fids', 'size-gids', 'size-bids', 'size-checkin', 'size-blocks', 'size-emergency', 'size-clip', 'size-narrow', 'size-desk', 'size-desk-none', 'size-desk-one', 'size-desk-bare'];
// the check-in screens, and those of two languages (opened without ?lang=,
// which is one language alone)
const DESKS = DOCS.filter((doc) => doc === 'size-checkin' || doc.startsWith('size-desk'));
const PAIRS = ['size-pair-fr', 'size-pair-de', 'size-pair-ar', 'size-pair-ja'];
// The flights of the morning, as the router of the boards hands them over, and
// with ?rows=long the longest words a row of a departures list has had to carry
const DEPARTURES = [['AC 7995', 'Montréal', 'YUL', '4', '09:55', 'Departed'], ['PD 2294', 'Toronto', 'YTZ', '3', '10:20', 'FinalCall'], ['PB 923', 'Mont-Joli', 'YYY', '2', '10:35', 'Boarding'],
  ['WS 813', 'Calgary', 'YYC', '1', '10:50', 'Delayed'], ['AC 647', 'Toronto', 'YYZ', '4', '11:10', 'OnTime'], ['AC 7753', 'Ottawa', 'YOW', '4', '11:25', 'OnTime'], ['PB 924', 'Deer Lake', 'YDF', '2', '11:45', 'OnTime'],
  ['AC 659', 'Montréal', 'YUL', '4', '13:15', 'OnTime'], ['WS 815', 'Edmonton', 'YEG', '1', '14:00', 'OnTime'], ['AC 649', 'Toronto', 'YYZ', '4', '15:00', 'OnTime'], ['AC 1987', 'Toronto', 'YYZ', '4', '16:10', 'OnTime']];
const ARRIVALS = [['AC 7992', 'Montréal', 'YUL', '2', '09:35', 'Arrived'], ['PB 925', 'Deer Lake', 'YDF', '2', '10:00', 'Landed'], ['AC 644', 'Toronto', 'YYZ', '2', '10:20', 'OnTime'], ['PD 2293', 'Toronto', 'YTZ', '2', '10:35', 'Delayed'],
  ['AC 656', 'Montréal', 'YUL', '2', '10:50', 'OnTime'], ['PD 2371', 'Ottawa', 'YOW', '2', '11:05', 'OnTime']];
const LONG = [['AC 8657', 'Dallas-Fort Worth International', 'DFW', 'B22A', '23:55', 'GateClosed'], ['AC 649', 'Saint-Pierre et Miquelon', 'FSP', '4', '12:15', 'FinalCall'],
  ['9K 1234', 'Grand Falls-Windsor', 'YGF', '', '15:10', 'Cancelled'], ['PB 9231', 'Happy Valley-Goose Bay', 'YYR', '12', '22:40', 'Delayed'], ['AC 651', 'Rio de Janeiro', 'GIG', 'C101', '22:45', 'Boarding']];
// What the player asks for, answered in the page before any script of it runs:
// the published designs, the rows of the airport, the weather, and the clock of
// that morning. Anything else goes on to the network, where only this checkout
// answers (the record of the airport does not come in).
const SERVER = `(function () {
  var started = Date.parse('2026-12-20T10:10:00-04:00'), Real = Date;
  var Morning = class extends Real { constructor() { if (arguments.length) super(...arguments); else super(Morning.now()); } static now() { return Math.round(started + performance.now()); } };
  window.Date = Morning;
  var long = /[?&]rows=long/.test(location.search), pub = null, real = window.fetch;
  var rows = function (list, way) {
    return list.map(function (x) {
      var here = { airport: { iata: 'YQM' }, scheduledTime: { local: '2026-12-20 ' + x[4] + '-04:00' }, airline: { iata: x[0].slice(0, 2) } };
      here[way === 'arrivals' ? 'baggageBelt' : 'gate'] = x[3];
      var far = { airport: { iata: x[2], name: x[1] } };
      return { number: x[0], status: x[5], airline: here.airline, departure: way === 'arrivals' ? far : here, arrival: way === 'arrivals' ? here : far };
    });
  };
  window.adbFetch = async function () { return long ? { departures: rows(${JSON.stringify(LONG)}, 'departures'), arrivals: [] } : { departures: rows(${JSON.stringify(DEPARTURES)}, 'departures'), arrivals: rows(${JSON.stringify(ARRIVALS)}, 'arrivals') }; };
  window.fetch = function (address) {
    var u = String(address), says = function (body) { return Promise.resolve({ ok: true, status: 200, json: async function () { return JSON.parse(JSON.stringify(body)); } }); };
    var wanted = /\\/api\\/studio\\/live\\/YQM\\/([\\w-]+)/.exec(u);
    if (wanted) { pub = pub || (${DESIGNS})(); window.__designs = Object.keys(pub).length; return says(pub[wanted[1]]); }
    if (u.indexOf('/wxcurrent?') === 0) { window.__weather = true; return says({ current: { temperature_2m: -10, weather_code: 73 } }); }
    return real.apply(this, arguments);
  };
})()`;
// a table too narrow for its words: they may be under their targets there
const NARROW = { 'size-narrow': ['flight-table'] };

// Read once the design is drawn and fitted (fitText runs at the end of each
// draw) with the flights and the weather, which is asked for last, the fonts
// in and the icons loaded or failed.
const UP = `new Promise(function (res) { var t0 = Date.now(); (function poll() {
  var f = document.getElementById('playerFrame');
  var ok = f && window.__weather && f.querySelector('.canvas-module') && document.fonts && document.fonts.status === 'loaded'
    && [].every.call(f.querySelectorAll('img'), function (i) { return i.complete; });
  if (ok) return requestAnimationFrame(function () { requestAnimationFrame(function () { res(1); }); });
  if (Date.now() - t0 > 20000) return res(0);
  setTimeout(poll, 150); })(); })`;

const MEASURE = `(function () {
  var f = document.getElementById('playerFrame');
  var fr = f.getBoundingClientRect();
  var out = { frameW: fr.width, frameH: fr.height, page: [innerWidth, innerHeight], foot: 0, canvasW: Number(getComputedStyle(f).getPropertyValue('--canvas-w')) || 0,
    scroll: document.scrollingElement.scrollWidth - innerWidth, modules: [] };
  var boxes = [].map.call(f.querySelectorAll('.canvas-module'), function (m) { return { el: m, type: m.getAttribute('data-module-type') }; });
  var em = f.querySelector('.cm-emergency');
  if (em) boxes.push({ el: em, type: 'emergency' });
  boxes.forEach(function (box) {
    var m = box.el, mr = m.getBoundingClientRect();
    if (getComputedStyle(m).display === 'none' || !mr.width) return;
    var rec = { type: box.type, id: m.getAttribute('data-module-id') || '', texts: [], rows: [], icons: [], clipped: [], cells: [], desks: [], counters: [], pictures: [] };
    out.foot = Math.max(out.foot, (mr.bottom - fr.top) / fr.height);
    // check-in: its rows and how far they fill their part, its counters, its art
    [].forEach.call(m.querySelectorAll('.ck-row'), function (row) { rec.desks.push(row.getBoundingClientRect().height); rec.fill = (row.getBoundingClientRect().bottom - mr.top) / mr.height; });
    [].forEach.call(m.querySelectorAll('.ck-counter'), function (c) {
      rec.counters.push({ t: c.textContent.trim(), number: parseFloat(getComputedStyle(c.querySelector('b')).fontSize), word: Math.max.apply(null, [].map.call(c.querySelectorAll('small .bs-h'), function (w) { return parseFloat(getComputedStyle(w).fontSize); })) });
    });
    if (/^ck-/.test((m.querySelector('[class^="ck-"]') || {}).className || '')) [].forEach.call(m.querySelectorAll('img'), function (i) { if (!(i.complete && i.naturalWidth > 0)) rec.pictures.push(i.getAttribute('src')); });    // a fitted box that hides what passes it, with a line past its foot
    [].forEach.call(m.querySelectorAll('[data-fit]'), function (el) {
      if (getComputedStyle(el).overflowY !== 'visible' && el.scrollHeight > el.clientHeight + 1) rec.clipped.push(el.textContent.replace(/\s+/g, ' ').trim().slice(0, 40) + ' (' + el.scrollHeight + ' in ' + el.clientHeight + ')');
    });
    // each fitted cell of a table: its column, its size, its lines
    [].forEach.call(m.querySelectorAll('.fx-cols>[data-fit-group],.fx-row:not(.fx-row-blank)>[data-fit-group]'), function (el) {
      var r = document.createRange(); r.selectNodeContents(el);
      var tops = [];
      [].forEach.call(r.getClientRects(), function (q) { if (q.width && !tops.some(function (y) { return Math.abs(y - q.top) < 2; })) tops.push(q.top); });
      rec.cells.push({ group: el.getAttribute('data-fit-group'), field: el.getAttribute('data-field') || '', airline: el.classList.contains('fx-airline'), px: parseFloat(getComputedStyle(el).fontSize), lines: tops.length, t: el.textContent.trim().slice(0, 30) });
    });
    // the same of a check-in row: words of two sizes stand on one line there (a
    // city and its code), so a line is one whose middle is past the others; the
    // airport may stand under its city, a line of its own
    [].forEach.call(m.querySelectorAll('.ck-cols [data-fit-group],.ck-row [data-fit-group]'), function (el) {
      var r = document.createRange(); r.selectNodeContents(el);
      var lines = [];
      [].slice.call(r.getClientRects()).filter(function (q) { return q.width; }).sort(function (a, b) { return b.height - a.height; }).forEach(function (q) { var y = (q.top + q.bottom) / 2; if (!lines.some(function (l) { return y > l.top && y < l.bottom; })) lines.push(q); });
      rec.cells.push({ desk: true, under: !!el.querySelector('.ck-sub.is-under'), group: el.getAttribute('data-fit-group'), field: el.getAttribute('data-field') || '', px: parseFloat(getComputedStyle(el).fontSize), lines: lines.length, t: el.textContent.trim().slice(0, 30) });
    });
    var walk = document.createTreeWalker(m, NodeFilter.SHOW_TEXT);
    for (var n = walk.nextNode(); n; n = walk.nextNode()) {
      var t = n.nodeValue.replace(/\\s+/g, ' ').trim();
      var el = n.parentElement;
      if (!t || !el) continue;
      var cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || el.closest('.fx-row-blank')) continue;
      var r = document.createRange(); r.selectNodeContents(n);
      var rb = r.getBoundingClientRect();
      if (!rb.width) continue;
      var px = parseFloat(cs.fontSize), v = px * 0.25, cut = '';
      var past = function (b) { return rb.left < b.left - 1 || rb.right > b.right + 1 || rb.top < b.top - v || rb.bottom > b.bottom + v; };
      if (past(mr)) cut = 'outside its module';
      for (var a = el; !cut && a && a !== m.parentElement; a = a.parentElement) {
        var as = getComputedStyle(a);
        if (as.textOverflow === 'ellipsis' && a.scrollWidth > a.clientWidth + 1) cut = 'ended with an ellipsis';
        else if ((as.overflowX !== 'visible' || as.overflowY !== 'visible') && past(a.getBoundingClientRect())) cut = 'hidden by ' + (a.className || a.tagName);
      }
      var cls = (el.className || '') + ' ' + (el.closest('.fx-row') ? 'cell' : '');
      rec.texts.push({ t: t.slice(0, 40), px: px, cls: cls.trim(), tag: el.tagName.toLowerCase(), cut: cut });
    }
    [].forEach.call(m.querySelectorAll('.fx-row:not(.fx-row-blank)'), function (row) { rec.rows.push(row.getBoundingClientRect().height); });
    // the word over a belt number is in the belt's dark, on its yellow
    [].forEach.call(m.querySelectorAll('.mod-belt>small'), function (w) { if (getComputedStyle(w).color !== getComputedStyle(w.parentElement).color) rec.clipped.push('the word ' + w.textContent.trim() + ' over the belt is ' + getComputedStyle(w).color + ', not the colour of the belt ' + getComputedStyle(w.parentElement).color); });
    [].forEach.call(m.querySelectorAll('img.wx-icon'), function (i) { rec.icons.push({ src: i.getAttribute('src'), ok: i.complete && i.naturalWidth > 0, w: i.getBoundingClientRect().width }); });
    out.modules.push(rec);
  });
  return out;
})()`;

const LANGS = ['en', 'fr', 'es', 'de', 'it', 'pt', 'ja', 'zh', 'ar'];
const alone = (docs, langs) => langs.flatMap((lang) => docs.map((doc) => ({ doc, lang })));
const pairs = [...PAIRS.map((doc) => ({ doc, lang: '' })), ...PAIRS.map((doc) => ({ doc, lang: '', rows: 'long' }))];
const WALL = [...alone(DOCS, LANGS), ...pairs, ...alone(['size-desk-bare', 'size-desk'], ['de', 'ar']).map((p) => ({ ...p, rows: 'long' }))];
const VIEWS = [
  { w: 1920, h: 1080, pages: WALL },
  { w: 1680, h: 1050, pages: WALL },
  { w: 3840, h: 2160, pages: [...alone(DESKS, ['en', 'de', 'ar']), ...pairs] },
  { w: 1080, h: 1920, pages: [...alone(DESKS, LANGS), ...pairs, ...alone(['size-desk-bare', 'size-desk'], ['de', 'ar']).map((p) => ({ ...p, rows: 'long' }))] }
];

function judge(view, lang, doc, page) {
  const problems = [];
  const where = (m) => `${view.w}x${view.h} ${lang} ${doc} ${m.type}`;
  if (page.scroll > 0) problems.push(`${view.w}x${view.h} ${lang} ${doc}: the page scrolls ${page.scroll}px sideways`);
  // the canvas is in design pixels: a 1920-wide canvas draws them 1:1
  const scale = page.frameW / (page.canvasW || 1920);
  // check-in fills the TV it is on, to its foot
  if (DESKS.includes(doc) || PAIRS.includes(doc)) {
    if (Math.abs(page.frameW - page.page[0]) > 2 || Math.abs(page.frameH - page.page[1]) > 2) problems.push(`${view.w}x${view.h} ${lang} ${doc}: drawn ${page.frameW}x${page.frameH}, not over the whole screen`);
    if (page.foot < 0.97) problems.push(`${view.w}x${view.h} ${lang} ${doc}: an empty band under ${(page.foot * 100).toFixed(1)}% of the screen`);
  }
  for (const m of page.modules) {
    const want = TARGETS[m.type];
    assert.ok(want, `${where(m)}: a kind of module with no size here (add it to TARGETS)`);
    const narrow = (NARROW[doc] || []).includes(m.type);
    for (const c of m.clipped) problems.push(`${where(m)}: ${c.startsWith('the word ') ? c : 'a line past the foot of a box that hides it: ' + c}`);
    for (const t of m.texts) {
      if (t.cut) problems.push(`${where(m)}: "${t.t}" is cut (${t.cut})`);
      if (narrow && t.cls.split(' ').includes('cell')) continue;
      let min = want.all;
      for (const k of Object.keys(want)) if (k !== 'all' && t.cls.split(' ').includes(k)) min = Math.max(min, want[k]);
      if (t.px < min * scale - 0.5) problems.push(`${where(m)}: "${t.t}" is ${t.px.toFixed(1)}px, under its ${(min * scale).toFixed(1)}px`);
    }
    // a flight number, a gate or belt, a time: one line; a column: one size
    const sizes = {};
    for (const c of m.cells) {
      if (c.desk && c.lines > (c.under ? 2 : 1) && c.field !== 'status') problems.push(`${where(m)}: "${c.t}" is on ${c.lines} lines`);
      const whole = (['flight', 'gate', 'time'].includes(c.field) && !c.airline) || (c.field === 'city' && !/\s/.test(c.t));
      if (whole && c.lines > 1) problems.push(`${where(m)}: "${c.t}" is split over ${c.lines} lines`);
      (sizes[c.group] = sizes[c.group] || []).push(c.px);
    }
    for (const [group, px] of Object.entries(sizes)) {
      if (Math.max(...px) - Math.min(...px) > 0.1) problems.push(`${where(m)}: the column ${group} is in ${[...new Set(px.map((x) => x.toFixed(1)))].join(', ')}px, not one size`);
    }
    if ((m.type === 'flight-table' || m.type === 'claim-table') && !m.cells.length) problems.push(`${where(m)}: no fitted cells in the table`);
    for (const h of m.rows) if (h < ROW_MIN * scale - 0.5) problems.push(`${where(m)}: a row ${h.toFixed(1)}px tall, under the boards' ${(ROW_MIN * scale).toFixed(1)}px`);
    for (const h of m.desks) if (h < DESK_ROW_MIN * scale - 0.5) problems.push(`${where(m)}: a row ${h.toFixed(1)}px tall, under the list's ${(DESK_ROW_MIN * scale).toFixed(1)}px`);
    if (m.desks.length && m.fill < 0.97) problems.push(`${where(m)}: its rows end at ${(m.fill * 100).toFixed(1)}% of its place`);
    for (const src of m.pictures) problems.push(`${where(m)}: the picture ${src} did not load`);
    for (const i of m.icons) if (!i.ok) problems.push(`${where(m)}: the weather icon ${i.src} did not load`);
    if (m.type === 'gate-flight') {
      const flight = m.texts.find((t) => t.tag === 'h1');
      const biggest = Math.max(...m.texts.map((t) => t.px));
      if (!flight || flight.px < biggest) problems.push(`${where(m)}: the flight number is not the biggest word`);
    }
    if (m.type === 'belt-hero') {
      const belt = m.texts[m.texts.length - 1];
      if (!belt || belt.px < Math.max(...m.texts.map((t) => t.px))) problems.push(`${where(m)}: the belt number is not the biggest word`);
    }
    // a counter: its number is bigger than its word, and the counters are one size
    if (m.type === 'counter-status') {
      const numbers = m.counters.map((c) => c.number), words = m.counters.map((c) => c.word);
      if (!m.counters.length || m.counters.some((c) => !(c.word > 0) || c.number < 1.5 * c.word)) problems.push(`${where(m)}: a counter number is not the biggest word of its counter`);
      if (Math.max(...numbers) - Math.min(...numbers) > 0.1 || Math.max(...words) - Math.min(...words) > 0.1) problems.push(`${where(m)}: the counters are not one size`);
    }
    if ((m.type === 'destination-weather' || m.type === 'weather') && !m.icons.length) problems.push(`${where(m)}: no weather icon`);
    // a block that fits keeps the size staff gave it (the seed's: the clock
    // 4% of the canvas's width, the text 2.2%): nothing is made smaller that
    // does not need it
    const given = { 'blk-clock': ['b', 4], 'blk-text': ['div', 2.2] }[m.id];
    if (given) {
      const t = m.texts.find((x) => x.tag === given[0]);
      const want = page.frameW * given[1] / 100;
      if (!t || Math.abs(t.px - want) > 0.5) problems.push(`${where(m)}: drawn at ${t ? t.px.toFixed(1) : 'no'}px, not the ${want.toFixed(1)}px it was given`);
    }
  }
  return problems;
}

test('a Studio design on a TV: board-size type in every module, nothing cut, no sideways scroll, the weather icon', { timeout: 15 * 60 * 1000 }, async (t) => {
  const { serve, browser, CHROME } = await import(HARNESS);
  if (!CHROME) { t.skip('no Chrome or Chromium installed'); return; }
  const server = await serve();
  const port = server.address().port;
  const problems = [];
  const seen = new Set();
  try {
    for (const view of VIEWS) {
      const b = await browser(400);
      try {
        const { targetInfos } = await b.send('Target.getTargets');
        const pg = targetInfos.find((x) => x.type === 'page');
        const tid = pg ? pg.targetId : (await b.send('Target.createTarget', { url: 'about:blank' })).targetId;
        const { sessionId } = await b.send('Target.attachToTarget', { targetId: tid, flatten: true });
        const S = (m, p, ms) => b.send(m, p, sessionId, ms);
        const ev = async (expression, ms) => {
          const r = await S('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, ms);
          if (r && r.exceptionDetails) throw new Error('page threw: ' + JSON.stringify(r.exceptionDetails).slice(0, 400));
          return r && r.result && r.result.value;
        };
        await S('Emulation.setDeviceMetricsOverride', { width: view.w, height: view.h, deviceScaleFactor: 1, mobile: false });
        await S('Page.enable'); await S('Runtime.enable');
        await S('Page.addScriptToEvaluateOnNewDocument', { source: SERVER });
        const go = async (url) => {
          await S('Page.navigate', { url });
          await ev(`new Promise(function (r) { (function w() { if (document.readyState === 'complete' && window.OrionStudioSchema) return r(1); setTimeout(w, 100); })(); })`, 30000);
        };
        for (const { doc, lang, rows } of view.pages) {
          await go(`http://127.0.0.1:${port}/studio/player.html?ap=YQM&design=${doc}${lang ? '&lang=' + lang : ''}${rows ? '&rows=' + rows : ''}`);
          const what = (lang || 'two languages') + (rows ? ' (' + rows + ' rows)' : '');
          assert.equal(await ev(UP, 30000), 1, `${view.w}x${view.h} ${what} ${doc}: the design came up`);
          assert.equal(await ev('window.__designs'), DOCS.length + PAIRS.length, 'every design is published');
          const page = await ev(MEASURE);
          assert.ok(page.modules.length, `${view.w}x${view.h} ${what} ${doc}: modules on the screen`);
          for (const m of page.modules) seen.add(m.type);
          problems.push(...judge(view, what, doc, page));
        }
        assert.deepEqual(b.errors, [], `${view.w}x${view.h}: no error in the page`);
      } finally {
        b.close();
      }
    }
  } finally {
    server.close();
  }
  const missing = Object.keys(TARGETS).filter((type) => !seen.has(type));
  assert.deepEqual(missing, [], 'every kind of module was drawn and measured');
  assert.deepEqual(problems, [], problems.length + ' problems:\n' + problems.join('\n'));
});

// The icon beside the weather's word is the boards' own: the name fids-core.js
// gives the WMO code (_wmoAnimIcon), in its night form (_wxAnimIcon) when the
// sun is down where the reading is, both lifted from fids-core.js and run as
// written, for every code; the file is of the boards' still flat set
// (night-flat/, no animation in it).
function fnSource(src, name) {
  const i = src.indexOf('function ' + name + '(');
  assert.ok(i >= 0, name + ' must exist in fids-core.js');
  let depth = 0, j = src.indexOf('{', i);
  for (; j < src.length; j++) {
    if (src[j] === '{') depth++;
    else if (src[j] === '}' && --depth === 0) break;
  }
  return src.slice(i, j + 1);
}

test('the weather icon is the boards\' own: their name for each code, day and night, a still file of their flat set', () => {
  const fs = require('node:fs');
  const vm = require('node:vm');
  const Data = require('../fids-current/js/studio-data.js');
  const Render = require('../fids-current/js/studio-render.js');
  const CORE = fs.readFileSync(path.join(__dirname, '..', 'fids-current', 'js', 'fids-core.js'), 'utf8');
  const BOARD = vm.runInNewContext(fnSource(CORE, '_wmoAnimIcon') + '\n' + fnSource(CORE, '_wxAnimIcon') + '\n({ _wxAnimIcon, _wmoAnimIcon });');
  const dir = path.join(__dirname, '..', 'fids-current', 'logos', 'weather', 'night-flat');
  for (let code = 0; code <= 99; code++) {
    for (const night of [false, true]) {
      const name = Render.wxIconName({ code, night });
      assert.equal(name, BOARD._wxAnimIcon(code, night), `WMO ${code}${night ? ' at night' : ''}: the boards' name`);
      const file = path.join(dir, name + '.svg');
      assert.ok(fs.existsSync(file), `WMO ${code}${night ? ' at night' : ''}: ${name}.svg is in the still flat set`);
      assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /<animate/, name + '.svg never moves');
    }
  }
  const RENDER_SRC = fs.readFileSync(path.join(__dirname, '..', 'fids-current', 'js', 'studio-render.js'), 'utf8');
  assert.match(RENDER_SRC, /const WX_ICON_DIR = '\/logos\/weather\/night-flat\/';/, 'the still set, not the flat set that turns');
  for (const code of Object.keys(Data.WMO_KEY)) assert.ok(Render.wxIconName({ code: Number(code) }), 'WMO ' + code + ' of the words has an icon');
  // the editor's sample has words and no code: the code of its words
  assert.equal(Render.wxIconName({ temperature: 22, unit: 'C', condition: 'Clear' }), 'clear-day');
  assert.equal(Render.wxIconName({}), '', 'no reading, no icon');
  // the sun at Moncton on 18 December 2026 (up about 07:50 to 16:30 AST) and
  // at Sydney the same day (up about 05:40 to 20:05 AEDT)
  const at = (iso) => Date.parse(iso);
  assert.equal(Data.sunDown(46.11, -64.68, at('2026-12-18T16:00Z')), false, 'Moncton at noon');
  assert.equal(Data.sunDown(46.11, -64.68, at('2026-12-18T11:30Z')), true, 'Moncton before sunrise');
  assert.equal(Data.sunDown(46.11, -64.68, at('2026-12-18T20:45Z')), true, 'Moncton after sunset');
  assert.equal(Data.sunDown(-33.95, 151.18, at('2026-12-18T08:50Z')), false, 'Sydney before sunset');
  assert.equal(Data.sunDown(-33.95, 151.18, at('2026-12-18T09:20Z')), true, 'Sydney after sunset');
  assert.equal(Data.sunDown('x', 0, 0), false, 'no place, no night');
});

// Right to left (ar) the header's stripes and every slanted edge are
// mirrored, so each slant still faces into the screen; and where the fonts
// come in after the first draw, everything drawn is fitted again with them:
// the player's frame, and in the editor its canvas, the small pictures of the
// start page and the full-screen preview.
test('right to left the slants are mirrored; late fonts refit the player and every canvas of the editor', () => {
  const fs = require('node:fs');
  const rd = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
  const css = rd('fids-current/css/studio-modules.css');
  assert.match(css, /\[data-direction="rtl"\] \.fx-motif\{transform:scaleX\(-1\)\}/);
  assert.match(css, /\[data-direction="rtl"\] \.fx-brand\{[^}]*clip-path:polygon\(100% 0,0 0,4\.6em 100%,100% 100%\)\}/);
  assert.match(css, /\[data-direction="rtl"\] \.fx-page\{[^}]*clip-path:polygon\(0 0,calc\(100% - 1\.05em\) 0,100% 100%,0 100%\)\}/);
  assert.match(css, /\[data-direction="rtl"\] \.fx-chip\{[^}]*clip-path:polygon\(0 0,calc\(100% - \.87em\) 0,100% 100%,0 100%\)\}/);
  const editor = rd('fids-current/js/studio.js');
  const refit = editor.slice(editor.indexOf('const refitAll = function'), editor.indexOf('};', editor.indexOf('const refitAll = function')));
  for (const where of ["$('#studioCanvas')", "'#easyStart .scene-thumb'", "'.studio-preview-frame'"]) assert.ok(refit.includes(where), 'the editor refits ' + where);
  assert.match(editor, /document\.fonts\.ready\.then\(refitAll\)/);
  assert.match(editor, /document\.fonts\.addEventListener\('loadingdone', refitAll\)/);
  const player = rd('fids-current/js/studio-player.js');
  assert.match(player, /document\.fonts\.addEventListener\('loadingdone', refit\)/);
});

test('the time of a row is written as the clock of the header: 3:00am, never 3:00AM (v24272)', () => {
  const fs = require('node:fs');
  const CSS = fs.readFileSync(path.join(__dirname, '../fids-current/css/studio-modules.css'), 'utf8');
  const Strings = require('../fids-current/js/board-strings.js');
  assert.equal(Strings.clockText('03:00', 'en'), '3:00am', 'the one clock writes it small');
  const row = /^\.fx-row\{[^}]*text-transform:uppercase/m.exec(CSS);
  const time = /^\.fx-row>span\[data-field="time"\]\{text-transform:none\}/m.exec(CSS);
  assert.ok(row, 'a row is in capitals');
  assert.ok(time && time.index > row.index, 'its time is not, and the rule stands after the row');
  assert.doesNotMatch(CSS, /\.fx-clock\{[^}]*uppercase/, 'nor is the clock of the header');
});
