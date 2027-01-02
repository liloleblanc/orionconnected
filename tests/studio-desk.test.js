// ═══════════════════════════════════════════════════════════════════════════
// A CHECK-IN SCREEN APART (v24330): its header in pieces (the airline, the
// airport, the time, the date, the counters, the word Check-in) on a header
// with nothing written on it, one sign of counters in two, and the row of its
// flights laid out by staff (js/studio-apart.js, js/studio-render.js
// headPieceContent, bareUnder, countersOf, deskPaint; js/studio.js
// splitCounters; workers/fids-proxy.js STUDIO_HEAD_FACTS).
//
//   the rules    what each piece says, and when it says nothing
//   the picture  a header taken apart is the same header, in hundreds of ways
//   by hand      all of it is done in a browser, and it is so on a TV
//
// Nothing leaves this process. The last ones are skipped with no Chrome.
// ═══════════════════════════════════════════════════════════════════════════
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { open } = require('./render/studio-browser.js');

const ROOT = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const WORKER = read('workers/fids-proxy.js');
const SHARED = {};
vm.runInNewContext(read('fids-current/js/shared-names.js'), { window: SHARED });
globalThis.BoardStrings = require('../fids-current/js/board-strings.js');
Object.assign(globalThis, SHARED);
const Schema = require('../fids-current/js/studio-schema.js');
const Render = require('../fids-current/js/studio-render.js');
const Apart = require('../fids-current/js/studio-apart.js');

const plain = (value) => JSON.parse(JSON.stringify(value));
const AIR = { id: 'yqm', iata: 'YQM', name: 'Greater Moncton', timezone: 'America/Moncton', siteHost: 'yqm.orionconnected.com', logo: '/logos/airports/mark-CYQM-colour.svg' };
const NOON = Date.UTC(2026, 5, 10, 16, 0);
const ROWS = [['AC 8821', 'Toronto (YYZ)', '4', '2:00 PM', 'On time'], ['AC 7753', 'Ottawa (YOW)', '3', '3:00 PM', 'Delayed'], ['WS 813', 'Calgary (YYC)', '1', '3:10 PM', 'On time'], ['AC 651', 'Montréal (YUL)', '4', '4:10 PM', 'Cancelled']];
const ctx = (more) => Object.assign({ family: 'checkin', airport: AIR, language: 'en', languages: ['en', 'fr'], direction: 'ltr', strictWords: true, nowMs: NOON, flightNowMs: NOON, rows: { departures: ROWS, arrivals: [] }, clock: { time: '1:00pm', time24: '13:00', date: 'Wednesday, June 10', minutes: 780 } }, more);
const head = (props, more) => Object.assign({ id: 'head', type: 'airline-brand', enabled: true, order: 0, props: props || {}, layout: { x: 0, y: 0, w: 100, h: 18 } }, more);
const sign = (from, to, more) => Object.assign({ id: 'sign' + from, type: 'counter-status', enabled: true, order: 2, props: { counterFrom: from, counterTo: to }, layout: { x: 2, y: 60, w: 96, h: 28 } }, more);
const piece = (shows, props, more) => Object.assign({ id: 'piece-' + shows, type: 'head-piece', enabled: true, order: 5, props: Object.assign({ shows }, props), layout: { x: 5, y: 3, w: 40, h: 8 } }, more);
const design = (modules, canvas) => { const doc = Schema.newDocument({ airport: AIR, family: 'checkin', blank: true, id: 'desk', name: 'Desk' }); Object.assign(doc.canvas, canvas); doc.modules = modules; return Schema.normalizeDocument(doc); };
const page = (modules, more, canvas) => Render.canvasHTML(design(modules, canvas), ctx(more));
// the part of a page that is this module, and its words
const partOf = (html, id) => { const from = html.indexOf('data-module-id="' + id + '"'); if (from < 0) return ''; const next = html.indexOf('data-module-id="', from + 20); return html.slice(from, next < 0 ? undefined : next); };
const words = (html) => html.slice(html.indexOf('>') + 1).split('<').map((bit, index) => index ? bit.slice(bit.indexOf('>') + 1) : bit).join(' ').replace(/\s+/g, ' ').trim();
const says = (shows, props, modules, more) => words(partOf(page([head({ bare: true, airline: 'AC' }), sign(1, 4)].concat(modules || [], [piece(shows, props)]), more), 'piece-' + shows));

// the rules of the server as they stand in its source
const server = (() => {
  const from = WORKER.indexOf('const STUDIO_GATE_FACTS ='), end = '__name(studioLayout, "studioLayout");', to = WORKER.indexOf(end);
  assert.ok(from > 0 && to > from, 'the worker has the rules');
  const line = (name) => new RegExp('\\n(?:const|var) ' + name + ' = [^\\n]+').exec(WORKER)[0], fonts = /\nconst BULK_FONT_KEYS = new Set\(\[[\s\S]*?\]\);/.exec(WORKER)[0];
  return vm.runInNewContext('(function(){function __name(f){return f;}' + fonts + line('R2_PUBLIC_BASE') + line('STUDIO_COUNTERS_MAX') + '\nvar STUDIO_WORD_PROPS={text:["text"],advertisement:["headline","body"]};function studioWords(v){return v;}\n' +
    line('STUDIO_HEAD_FACTS') + '\n' + WORKER.slice(from, to) + 'return {studioProps:studioProps};})()');
})();
const keeps = (type, props) => { try { return plain(server.studioProps(props, type, 'Module 1', 'checkin')); } catch (e) { return e.message; } };

// ═══ THE RULES ════════════════════════════════════════════════════════════

test('the page and the server know the same pieces of a header', () => {
  const list = (name) => plain(vm.runInNewContext('(' + new RegExp('const ' + name + ' = (\\[[^\\]]*\\]);').exec(WORKER)[1] + ')'));
  assert.deepEqual(list('STUDIO_HEAD_FACTS'), plain(Schema.HEAD_FACTS));
  assert.deepEqual(plain(vm.runInNewContext('(' + /const STUDIO_OPEN_TYPES = (\{[\s\S]*?\n\});/.exec(WORKER)[1] + ')').checkin), plain(Schema.OPEN_PARTS.checkin));
  const rules = vm.runInNewContext('(' + /const STUDIO_PROP_RULES = (\{[\s\S]*?\n\});\n/.exec(WORKER)[1] + ')');
  assert.deepEqual(plain(rules.halves.one), ['', 'fits', 'turn', 'side', 'under']);
  assert.equal(Schema.headShows({}), 'title'); assert.equal(Schema.headShows({ shows: 'gate' }), 'title');
});

test('each piece says its one thing of the header, in both languages, and the clock once', () => {
  assert.equal(says('title'), 'Check-in | Enregistrement');
  assert.equal(says('title', { halves: 'under' }), 'Check-in Enregistrement');
  assert.equal(says('time'), '1:00PM'); assert.equal(says('time', { clock24: true }), '13:00');
  assert.match(says('date'), /^Wednesday, June 10 \| Mercredi 10 juin$/);
  assert.equal(says('counters'), 'Counters 1–4 | Comptoirs 1–4');
  assert.match(partOf(page([head({ bare: true, airline: 'AC' }), piece('airline')]), 'piece-airline'), /air-canada|AIR CANADA/i);
  assert.match(partOf(page([head({ bare: true }), piece('sign')]), 'piece-sign'), /ck-ico-pass/);
});

test('the counters of a screen are those of all its signs: one line of numbers where they follow each other, closed ones too', () => {
  const beside = (from, to, x) => sign(from, to, { layout: { x, y: 60, w: 47, h: 28 } });
  assert.equal(says('counters', {}, [beside(5, 8, 51)]), 'Counters 1–8 | Comptoirs 1–8');
  assert.equal(says('counters', {}, [beside(12, 14, 2), beside(9, 11, 2), beside(5, 8, 51)]), 'Counters 1–14 | Comptoirs 1–14', 'in whatever order the signs were made');
  assert.equal(says('counters', { counters: { en: 'Hall B', fr: 'Salle B' } }), 'Hall B | Salle B', 'what staff typed in an older design stays');
  assert.equal(says('counters', {}, [beside(7, 8, 51)]), 'Counters 1–4, 7–8 | Comptoirs 1–4, 7–8');
  assert.equal(says('counters', {}, [beside(5, 8, 51)].map((one) => Object.assign(one, { enabled: false }))), 'Counters 1–4 | Comptoirs 1–4', 'a sign that is hidden is not counted');
  // the header as one says the same, and one that stands in one piece alone too
  const whole = (signs) => words(partOf(page([head({ airline: 'AC' })].concat(signs)), 'head'));
  assert.match(whole([beside(1, 4, 2), beside(5, 8, 51)]), /Counters 1–8/); assert.match(whole([beside(1, 2, 2), beside(4, 4, 51)]), /Counters 1–2, 4/);
});

test('with nothing to say a piece is not there on a TV, and the editor asks: no airline is ever made up', () => {
  const bare = (id, more) => partOf(page([head({ bare: true }), piece(id)], more), 'piece-' + id);
  for (const shows of ['airline', 'counters']) {
    assert.equal(words(bare(shows)), '', shows + ' on a TV'); assert.ok(!/<img/.test(bare(shows)), shows);
    assert.notEqual(words(bare(shows, { editing: true, pieceNames: { 'head-airline': 'Airline', 'head-counters': 'Counters' } })), '', shows + ' in the editor');
  }
  // the airline comes from the header, or from the piece itself on a screen with none
  const airline = (modules) => partOf(page(modules.concat([piece('airline')])), 'piece-airline');
  assert.match(airline([head({ bare: true, airline: 'WS' })]), /westjet/i);
  assert.match(partOf(page([piece('airline', { airline: 'PD' })]), 'piece-airline'), /porter/i);
});

test('a header with nothing written on it keeps its ground, its tab, its bar and its dress; what the New Year adds to the words stays away', () => {
  const winter = Date.UTC(2026, 11, 10, 16, 0), html = (props, more) => partOf(page([head(props)], more), 'head');
  for (const airline of ['', 'AC']) {
    const whole = html({ airline }), bare = html({ airline, bare: true });
    assert.match(bare, /class="ck-head [^"]*is-bare/); assert.equal(bare.replace(' is-bare', '').replace('<div dir="ltr" class="ck-head', '<div class="ck-head'), whole, 'the same but for what hides the words');
    // (winter: its ribbon and its colours; the last and the first day of a year: gold, and no figures of a year, no fireworks and no countdown under the pieces)
    const snow = html({ airline, bare: true }, { nowMs: winter }); assert.match(snow, /has-snow/);
    for (const day of [Date.UTC(2026, 11, 31, 16, 0), Date.UTC(2027, 0, 1, 16, 0)]) {
      const dressed = html({ airline }, { nowMs: day }), its = html({ airline, bare: true }, { nowMs: day });
      assert.match(its, /has-year/); assert.match(dressed, /class="ck-ny /); assert.doesNotMatch(its, /class="ck-ny/);
    }
  }
  assert.match(read('fids-current/css/studio-modules.css'), /\.ck-head\.is-bare :is\([^)]*\)\{visibility:hidden\}/);
});

test('two signs of counters beside each other grow on a TV as the one sign did, and what a deleted part leaves goes to both', () => {
  const at = (html, id) => { const style = / style="([^"]*)"/.exec(html.slice(html.lastIndexOf('<', html.indexOf('data-module-id="' + id + '"'))))[1]; return ['left', 'top', 'width', 'height'].map((key) => Number(new RegExp('(?:^|;)\\s*' + key + ':\\s*([\\d.]+)%').exec(style)[1])); };
  const list = { id: 'list', type: 'flight-assignment', enabled: true, order: 1, props: { airline: 'AC' }, layout: { x: 2, y: 20, w: 96, h: 38 } };
  const one = at(page([head({ airline: 'AC' }), list, sign(1, 8)]), 'sign1');
  const html = page([head({ airline: 'AC' }), list, sign(1, 4, { layout: { x: 2, y: 60, w: 47, h: 28 } }), sign(5, 8, { layout: { x: 51, y: 60, w: 47, h: 28 } })]);
  const left = at(html, 'sign1'), right = at(html, 'sign5');
  assert.ok(one[3] > 28.5, 'the one sign grew: ' + one); assert.deepEqual([left[1], left[3], right[1], right[3]], [one[1], one[3], one[1], one[3]]);
  assert.deepEqual([left[0], left[2], right[0], right[2]], [2, 47, 51, 47], 'and each keeps its half');
});

test('the row of the flights laid out by staff: the flights of its airline, every word in both languages, in the colours of the screen', () => {
  const row = { parts: [{ shows: 'city', x: 2, y: 20, w: 40, h: 60 }, { shows: 'flight', x: 44, y: 20, w: 14, h: 60 }, { shows: 'time', x: 60, y: 20, w: 14, h: 60 }, { shows: 'status', x: 76, y: 20, w: 22, h: 60 }] };
  const list = (props) => ({ id: 'list', type: 'flight-assignment', enabled: true, order: 1, props, layout: { x: 2, y: 20, w: 96, h: 38 } });
  const usual = partOf(page([head({ airline: 'AC' }), list({ airline: 'AC' })]), 'list'), own = partOf(page([head({ airline: 'AC' }), list({ airline: 'AC', row })]), 'list');
  assert.match(usual, /ck-row/); assert.ok(!/ck-own/.test(usual)); assert.match(own, /ck-own/); assert.ok(!/ck-row/.test(own));
  // its rows lie on the two grounds of the usual list, in the colours of the airline and in those of staff
  for (const [airline, canvas] of [['AC', {}], ['', {}], ['AC', { paint: { band: '#7a1f3d', rows: '#123456', words: '#ffe08a' } }]]) {
    const two = (props) => partOf(page([head({ airline }), list(Object.assign({ airline }, props))], {}, canvas), 'list'), paint = /--ck-odd:(#\w{6}).*?--ck-even:(#\w{6}).*?--ck-odd-ink:(#\w{6})/i.exec(two({})), mine = two({ row });
    for (const colour of paint.slice(1)) assert.ok(mine.toLowerCase().includes((colour === paint[3] ? 'color:' : 'background:') + colour.toLowerCase()), airline + ' ' + colour);
  }
  const said = words(own);
  for (const word of ['Toronto', 'Ottawa', 'Montréal', 'Cancelled', 'Annulé', 'Delayed', 'Retardé|En retard']) assert.match(said, new RegExp(word, 'i'));
  assert.ok(!/Calgary/.test(said), 'of its airline only'); assert.match(words(partOf(page([head({}), list({ row })]), 'list')), /Calgary/);
  assert.ok(!/Annulé/i.test(words(partOf(page([head({ airline: 'AC' }), list({ airline: 'AC', row })], { languages: ['en'] }), 'list'))), 'one language where the screen has one');
  // as many as staff chose, and a flight number, a city and a status are always there
  assert.ok(!/Montréal/.test(words(partOf(page([head({}), list({ row, maxRows: 3 })]), 'list'))));
  assert.deepEqual(plain(Schema.rowAlways('flight-assignment')), ['city', 'flight', 'time', 'status']);
  const server = vm.runInNewContext('(' + /const STUDIO_ROW = (\{[\s\S]*?\n\});/.exec(WORKER)[1] + ')'); assert.deepEqual(plain(server.lists['flight-assignment']), plain(Schema.rowAlways('flight-assignment')));
});

test('what can be taken apart on a check-in screen', () => {
  const can = (type, props) => Apart.can({ type, props: props || {} }, 'checkin', null);
  assert.deepEqual([can('airline-brand'), can('airline-brand', { bare: true }), can('head-piece', { shows: 'time' }), can('head-piece', { shows: 'time', surface: 'glass' }), can('clock'), can('counter-status')], [true, false, false, true, false, false]);
});

// ═══ THE PICTURE ══════════════════════════════════════════════════════════
test('side by side, two signs of counters fill the height one sign had, also when one of them is hidden or both stand beside each other', () => {
  const at = (html, id) => { const style = / style="([^"]*)"/.exec(html.slice(html.lastIndexOf('<', html.indexOf('data-module-id="' + id + '"'))))[1]; return ['left', 'top', 'width', 'height'].map((key) => Number(new RegExp('(?:^|;)\\s*' + key + ':\\s*([\\d.]+)%').exec(style)[1])); };
  const list = { id: 'list', type: 'flight-assignment', enabled: true, order: 1, props: { airline: 'AC' }, layout: { x: 2, y: 20, w: 62, h: 68 } };
  const one = at(page([head({ airline: 'AC' }), list, sign(1, 8, { layout: { x: 66, y: 20, w: 32, h: 68 } })], {}, { arrange: 'side' }), 'sign1');
  assert.deepEqual(one, [66, 20, 32, 78], 'the one sign, to the foot of the screen');
  const halves = [sign(1, 4, { layout: { x: 66, y: 20, w: 32, h: 33 } }), sign(5, 8, { layout: { x: 66, y: 55, w: 32, h: 33 } })];
  const two = page([head({ airline: 'AC' }), list].concat(halves), {}, { arrange: 'side' }), up = at(two, 'sign1'), down = at(two, 'sign5');
  assert.equal(up[1], 20); assert.ok(Math.abs(down[1] + down[3] - 98) < 0.1, JSON.stringify([up, down])); assert.ok(Math.abs(up[3] - down[3]) < 0.1 && up[3] > 36);
  const left = at(page([head({ airline: 'AC' }), list, Object.assign({}, halves[0], { enabled: false }), halves[1]], {}, { arrange: 'side' }), 'sign5'); assert.ok(left[1] < 20.1 && left[1] + left[3] > 97.9, JSON.stringify(left));
});

test('a hidden header says nothing about the airline of a screen, and counters not chosen yet have their place when a header is taken apart', () => {
  const list = { id: 'list', type: 'flight-assignment', enabled: true, order: 1, props: {}, layout: { x: 2, y: 20, w: 96, h: 38 } };
  const shows = (modules) => words(partOf(page(modules), 'list'));
  assert.match(shows([head({ airline: 'WS' }), list]), /813/); assert.doesNotMatch(shows([head({ airline: 'WS' }), list]), /8821|7753/);
  // another header, for all airlines, is what the screen says; the hidden one of WestJet is not
  assert.match(shows([head({}), head({ airline: 'WS' }, { id: 'other', enabled: false }), list]), /8821/);
  assert.match(shows([head({}), piece('airline', { airline: 'WS' }, { enabled: false }), list]), /8821/);
  const open = (more) => words(partOf(page([head({ airline: 'AC' }), sign(0, 0, { props: {} })], more), 'head'));
  assert.doesNotMatch(open({}), /Counters/); assert.match(open({ forPieces: true }), /Counters 1–4/); assert.doesNotMatch(words(partOf(page([head({ airline: 'AC' })], { forPieces: true }), 'head')), /Counters/, 'no sign, no counters');
});

test('the line of a header takes the colour of the words beside it, and the server keeps "All airlines" of one look', () => {
  const line = (airline) => partOf(page([head({ airline, bare: true }), { id: 'line', type: 'box', enabled: true, order: 4, props: { fill: '#ffffff6b', fillFrom: Schema.INK_COLOUR }, layout: { x: 44, y: 4, w: 0.5, h: 6.5 } }]), 'line');
  assert.match(line('AC'), /currentColor/); assert.match(line('AC'), /data-ink-head/); assert.doesNotMatch(partOf(page([{ id: 'line', type: 'box', enabled: true, order: 4, props: { fill: '#ffffff6b' }, layout: { x: 44, y: 4, w: 0.5, h: 6.5 } }]), 'line'), /currentColor/);
  assert.deepEqual(keeps('box', { fill: '#ffffff6b', fillFrom: 'ink' }), { fill: '#ffffff6b', fillFrom: 'ink' }); assert.match(String(keeps('box', { fillFrom: 'paper' })), /fillFrom|colour/i);
  const look = (type, props) => plain(server.studioProps(props, type, 'Look 1', 'checkin', true));
  for (const type of ['airline-brand', 'flight-assignment']) { assert.deepEqual(look(type, { airline: '' }), { airline: '' }); assert.deepEqual(keeps(type, { airline: '' }), {}, 'in the usual look it says nothing'); }
  assert.deepEqual(look('head-piece', { shows: 'airline', airline: '' }), { shows: 'airline', airline: '' });
});

// In the page of the Studio, at the size of a TV. Everything in it is fixed text.

const IN_THE_PAGE = `(function () {
  var S = window.OrionStudioSchema, R = window.OrionStudioRender, D = window.OrionStudioData, A = window.OrionStudioApart;
  var AIR = { id: 'yqm', iata: 'YQM', name: 'Greater Moncton', timezone: 'America/Moncton' }, DAYS = { plain: Date.UTC(2026, 5, 10, 16), snow: Date.UTC(2026, 11, 10, 16), eve: Date.UTC(2026, 11, 31, 16), year: Date.UTC(2027, 0, 1, 16) };
  window.desk = function (airline, shape, signs, canvas, props) {
    var doc = S.newDocument({ airport: AIR, family: 'checkin', blank: true, id: 'doc', name: 'x' });
    Object.assign(doc.canvas, shape === 'tall' ? { width: 1080, height: 1920 } : { width: 1920, height: 1080 }, canvas || {});
    doc.modules = [{ id: 'head', type: 'airline-brand', enabled: true, order: 0, props: Object.assign(airline ? { airline: airline } : {}, props || {}), layout: { x: 0, y: 0, w: 100, h: 18 } }].concat(signs.map(function (sign, i) { return { id: 'sign' + i, type: 'counter-status', enabled: true, order: i + 1, props: { counterFrom: sign[0], counterTo: sign[1] }, layout: { x: 2 + i * 49, y: 60, w: 47, h: 28 } }; }));
    return S.normalizeDocument(doc);
  };
  window.deskContext = function (pair, day) { var now = DAYS[day]; return { airport: AIR, family: 'checkin', language: pair[0], languages: pair, turns: pair, direction: pair[0] === 'ar' ? 'rtl' : 'ltr', scene: 'default', strictWords: true, clock: { time: '10:10am', time24: '10:10', date: '', minutes: 610 }, nowMs: now, flightNowMs: now, rows: { departures: [], arrivals: [] }, editing: false }; };
  window.hostOf = function (doc, context) {
    var host = document.createElement('div'); host.className = 'display-canvas'; host.dataset.direction = context.direction;
    host.style.cssText = 'position:fixed;left:0;top:0;margin:0;max-width:none;aspect-ratio:auto;z-index:-1;width:' + doc.canvas.width + 'px;height:' + doc.canvas.height + 'px'; host.style.setProperty('--canvas-w', String(doc.canvas.width));
    document.body.appendChild(host); host.innerHTML = R.canvasHTML(doc, context = Object.assign({}, context, { canvas: doc.canvas })); R.fitText(host); return host;
  };
  // every word, picture, line and sign of it that is seen
  window.seenIn = function (doc, context) {
    var host = hostOf(doc, context), zero = host.getBoundingClientRect(), out = [], add = function (says, box, css, letters) {
      if (box.width < 0.5 || box.height < 0.5 || css.visibility === 'hidden') return;
      out.push({ says: says, x: box.left - zero.left, right: box.right - zero.left, y: box.top - zero.top + box.height / 2, letters: letters || 0, high: letters ? 0 : box.height, ink: letters ? css.color : '', weight: letters ? css.fontWeight : '' });
    };
    host.querySelectorAll('.canvas-module').forEach(function (part) {
      if (part.dataset.moduleId.indexOf('head') !== 0) return;
      var walk = document.createTreeWalker(part, 4), node;
      while ((node = walk.nextNode())) { if (!node.textContent.trim()) continue; var range = document.createRange(), css = getComputedStyle(node.parentElement); range.selectNodeContents(node); add(node.textContent.trim(), range.getBoundingClientRect(), css, parseFloat(css.fontSize)); }
      part.querySelectorAll(part.dataset.moduleType === 'logo' ? 'img' : '.ck-art img,.ck-apmark img,.ck-bar,.ck-ico').forEach(function (one) { add(one.tagName === 'IMG' ? 'picture' : one.classList.contains('ck-bar') ? 'line' : 'sign', one.getBoundingClientRect(), getComputedStyle(one)); });
      // (and what they stand on: the band, the bar under it, the tab at its end)
      part.querySelectorAll('.ck-band,.ck-datebar,.ck-tab').forEach(function (one) { var css = getComputedStyle(one); add(one.classList[0] + ' ' + css.backgroundColor + ' ' + css.borderRadius, one.getBoundingClientRect(), css); });
      if (/__line$/.test(part.dataset.moduleId)) add('line', part.getBoundingClientRect(), getComputedStyle(part));
    });
    host.remove(); return out;
  };
  // pieces whose words have no hair of room: another screen may draw them a little wider
  // (one that fills its box finds its size by itself)
  window.tightIn = function (doc, context) {
    var host = hostOf(doc, context), out = [];
    host.querySelectorAll('[data-module-type="head-piece"] .ck-piece[data-fit]').forEach(function (piece) { if (piece.hasAttribute('data-fit-full')) return; var range = document.createRange(); range.selectNodeContents(piece.firstElementChild); var wide = range.getBoundingClientRect().width, room = piece.getBoundingClientRect().width; if (wide > 1 && room < wide * 1.01) out.push([piece.className, Math.round(wide), Math.round(room)]); });
    host.remove(); return out;
  };
  // one end stands where it stood, the other within a hundredth of its length
  window.near = function (a, b, wide) { a = Math.abs(a); b = Math.abs(b); return Math.min(a, b) <= 2 && Math.max(a, b) <= Math.max(3.5, wide * 0.0125); };
  window.changed = function (before, after) {
    var left = after.slice(), out = [];
    before.forEach(function (one) {
      var at = left.findIndex(function (other) { return other.says === one.says && near(other.x - one.x, other.right - one.right, one.right - one.x) && Math.abs(other.y - one.y) <= 2 && Math.abs(other.high - one.high) <= 2 && (!one.letters || Math.abs(other.letters / one.letters - 1) <= 0.02) && other.ink === one.ink && other.weight === one.weight; });
      if (at < 0) out.push(['was', one, left.filter(function (other) { return other.says === one.says; })[0] || 'gone']); else left.splice(at, 1);
    });
    return out.concat(left.map(function (one) { return ['new', one]; }));
  };
  window.apartIn = function (doc, id, context) { var made = A.plan(doc, id, function (scene) { return [Object.assign({}, context, { canvas: doc.canvas, scene: scene, forPieces: true })]; }, document); return made && A.put(doc, id, made); };
  window.LINES = ['', 'AC', 'WS', 'PD', 'PB', 'TS', 'AF', 'EK', 'F8', 'QR', 'JX', 'TW'];
  window.OWN = { paint: { band: '#7a1f3d', rows: '#123456', words: '#ffffff' } };
  // (their logos are read first, and kept in the page: what is drawn goes by how wide they are)
  return Promise.all(LINES.concat(LINES).map(function (code, n) { var host = hostOf(desk(code, 'wide', [[1, 8]], n < LINES.length ? {} : OWN), deskContext(['en', 'fr'], 'plain')); return Promise.all([].map.call(host.querySelectorAll('img'), function (one) { return one.complete ? 1 : new Promise(function (go) { one.onload = one.onerror = go; }); })); })).then(function () { return document.fonts.ready; }).then(function () { return new Promise(function (go) { setTimeout(function () { go(true); }, 600); }); });
})()`;

test('a header taken apart is the same header: nothing moves, no letter and no colour changes, with eleven airlines and none, wide and tall, in six pairs of languages and every dress', { timeout: 300000 }, async (t) => {
  const s = await open(t); if (!s) return;
  const p = s.studio; await p.goto('/studio/?ap=YQM'); await p.start(); await p.js(IN_THE_PAGE);
  const found = await p.js(`(function () {
    var out = { taken: 0, things: 0, pictures: 0, wrong: [], roles: {} }, pairs = [['en', 'fr'], ['en'], ['ar', 'en'], ['ja', 'en'], ['de', 'es'], ['fr', 'en']];
    var ways = [[{}, {}, 'plain'], [{}, { corners: 'square' }, 'plain'], [{ showTitle: false }, {}, 'plain'], [{ showDate: false }, {}, 'plain'], [{ showCounters: false }, {}, 'plain'], [{ showDate: false, showCounters: false }, {}, 'plain'], [{ showClock: false }, {}, 'plain'], [{ clock24: true }, { font: 'bricolage' }, 'plain'], [{}, {}, 'snow'], [{}, {}, 'eve'], [{}, {}, 'year'], [{}, OWN, 'plain']];
    LINES.forEach(function (code) { ['wide', 'tall'].forEach(function (shape) { pairs.forEach(function (pair, n) { [[], [[1, 8]], [[1, 4], [7, 8]]].forEach(function (signs) { ways.forEach(function (way, k) {
      if (k && (n !== 0 && n !== 2 || signs.length !== 1)) return;
      var doc = desk(code, shape, signs, way[1], way[0]), context = deskContext(pair, way[2]), before = seenIn(doc, Object.assign({}, context, { forPieces: way[2] !== 'plain' })), ids = apartIn(doc, 'head', context), name = [code || 'none', shape, pair.join('+'), signs.length, k].join(' ');
      if (!ids) { out.wrong.push([name, 'one thing']); return; }
      out.taken += 1; out.things += before.length; out.pictures += before.filter(function (one) { return one.says === 'picture'; }).length; if (!k && !n) out.roles[(code ? 'airline' : 'none') + ' ' + shape + ' ' + signs.length] = Object.keys(ids).join(' ');
      var bad = changed(before, seenIn(doc, context)).concat(k ? [] : tightIn(doc, context).map(function (one) { return ['no room', { says: one.join(' ') }]; })); if (bad.length) out.wrong.push([name, bad[0]]);
    }); }); }); }); });
    return out;
  })()`);
  assert.deepEqual(found.wrong.slice(0, 6), [], found.wrong.length + ' of ' + found.taken);
  assert.ok(found.taken > 900 && found.things > 9000 && found.pictures > 900, JSON.stringify([found.taken, found.things, found.pictures]));
  assert.equal(found.roles['airline wide 1'], 'ground airline airport line time date counters title');
  assert.equal(found.roles['none wide 1'], 'ground airport time date counters sign title');
  assert.deepEqual(s.errors, []);
});

test('taken apart, its tab and its light stay on the side they had in every language, and staff may choose the side', () => {
  const tag = (props, direction) => /<div[^>]*class="ck-head[^>]*>/.exec(page([head(Object.assign({ airline: 'AC' }, props))], { direction, languages: direction === 'rtl' ? ['ar', 'en'] : ['en', 'fr'] }))[0];
  for (const direction of ['ltr', 'rtl']) { assert.match(tag({ bare: true }, direction), /^<div dir="ltr"/); assert.match(tag({ bare: true, tabSide: 'left' }, direction), /^<div dir="rtl"/); assert.match(tag({ bare: true, tabSide: 'right' }, direction), /^<div dir="ltr"/); assert.doesNotMatch(tag({}, direction), /dir=/, 'a whole header goes with the language, as it did'); }
  assert.deepEqual(keeps('airline-brand', { airline: 'AC', bare: true, tabSide: 'left' }), { airline: 'AC', bare: true, tabSide: 'left' }); assert.deepEqual(keeps('airline-brand', { bare: true, tabSide: 'up' }), { bare: true }); assert.deepEqual(keeps('text', { tabSide: 'left', bare: true }), {});
  // in another look what is usual can be chosen again, where the usual look has something else
  assert.deepEqual(keeps('airline-brand', { tabSide: 'right' }), { tabSide: 'right' }); assert.deepEqual(keeps('head-piece', { shows: 'title', halves: 'fits' }), { shows: 'title', halves: 'fits' });
});

// ═══ BY HAND ══════════════════════════════════════════════════════════════
const wide = { width: 1680, height: 1000, brain: true };
const on = (id) => '#studioCanvas .canvas-module[data-module-id="' + id + '"]';
const kind = (type) => '#studioCanvas .canvas-module[data-module-type="' + type + '"]';
// where a thing is on the picture, in pixels of a screen of 1920
const spot = (sel) => `(function(){var n=document.querySelector('${sel}'),z=document.querySelector('#studioCanvas').getBoundingClientRect();if(!n)return null;var b=n.getBoundingClientRect();return [b.left-z.left,b.top-z.top,b.width,b.height].map(function(v){return Math.round(v*1920/z.width)})})()`;
const choose = (p, sel, value) => p.js(`(function(n){n.value='${value}';n.dispatchEvent(new Event('change',{bubbles:true}))})(document.querySelector('${sel}'))`);
const near = (a, b, by) => assert.ok(a && b && a.every((v, i) => Math.abs(v - b[i]) <= (by || 2)), JSON.stringify([a, b]));
const putOn = async (p) => { await p.click('#easyPutOn'); await p.click('[data-tv-code="DESK24"]'); await p.click('#easyDialog .easy-go'); };

test('by hand: the header is taken apart, its pieces are parts like any other, one is taken away and nothing else moves, and a TV shows the same', async (t) => {
  const s = await open(t, wide); if (!s) return;
  const p = s.studio; await p.goto('/studio/'); await p.start(); await p.click('[data-template="check-in"]'); await p.editor();
  const art = spot('#studioCanvas .ck-art .ck-letters'); await p.until('the logo is in', `(${art}||[0,0,0])[2]>100`); const was = await p.js(art);
  await p.click(on('desk-airline')); await p.click('#easyPanel [data-easy="pieces"]');
  const doc = await p.doc((d) => d.modules.some((m) => m.id === 'desk-airline__time'));
  assert.deepEqual(doc.modules.filter((m) => /__/.test(m.id)).map((m) => [m.id.split('__')[1], m.type, m.props.shows || '']), [['ground', 'airline-brand', ''], ['airline', 'head-piece', 'airline'], ['airport', 'logo', ''], ['line', 'box', ''], ['time', 'head-piece', 'time'], ['date', 'head-piece', 'date'], ['title', 'head-piece', 'title']]);
  near(await p.js(art), was);
  // another airline, chosen at its logo: the ground, the flights and the list follow
  await choose(p, '#easyAirline', 'WS'); await p.until('the other airline', `/westjet/i.test(document.querySelector('${on('desk-airline__airline')}').innerHTML)`);
  const other = await p.doc((d) => d.modules.every((m) => !m.props.airline || m.props.airline === 'WS')); assert.equal(other.modules.filter((m) => m.props.airline === 'WS').length, 3);
  // Arabic comes first: the pieces, and the tab under the word, stay where they are
  const tab = spot('#studioCanvas .ck-head.is-bare .ck-tab'), end = await p.js(tab); await p.until('the whole screen', `document.querySelector('.easy-under-picture')`);
  await p.js(`(function(){var c=document.querySelector('#studioCanvas');c.dataset.direction='rtl'})()`); near(await p.js(tab), end, 1); await p.js(`(function(){document.querySelector('#studioCanvas').dataset.direction='ltr'})()`);
  // the word Check-in taken away: everything stands where it stood, and its tab is still there
  const all = ['ground', 'airline', 'airport', 'line', 'time', 'date'].map((role) => on('desk-airline__' + role)), before = []; for (const one of all) before.push(await p.js(spot(one)));
  await s.sleep(500); await p.click(on('desk-airline__title')); await p.click('#easyPanel [data-easy="delete"]'); await p.until('gone', `!document.querySelector('${on('desk-airline__title')}')`);
  for (let i = 0; i < all.length; i++) near(await p.js(spot(all[i])), before[i], 1);
  // the ground without its tab; the time in another colour, and larger
  await p.until('the list of all parts', `document.querySelector('#easyPanel details[data-fold="all"]')`); await p.js(`document.querySelector('#easyPanel details[data-fold="all"]').open=true`); await p.click('#easyPanel [data-line="desk-airline__ground"]'); await p.click('#easyPanel [data-onoff="showTitle"]'); await p.until('no tab', `document.querySelector('#studioCanvas .ck-head.is-bare.no-tab')`);
  await s.sleep(500); await p.click(on('desk-airline__time')); await p.click('#easyPanel [data-swatch="color"]'); const large = `parseFloat(getComputedStyle(document.querySelector('${on('desk-airline__time')} .ck-piece')).fontSize)`, size = await p.js(large);
  await p.click('#easyPanel [data-easy="bigger"]'); await p.until('larger', large + '>' + (size + 1));
  await p.click('#easyPanel [data-easy="usual-colour"]'); await p.doc((d) => d.modules.some((m) => m.id === 'desk-airline__time' && !m.props.color && m.props.size));
  await putOn(p); await p.title('Done'); await p.click('#easyDialog button');
  const tv = await s.tv('DESK24', '10:10:00'); await tv.until('the pieces on the TV', `/westjet/i.test((document.querySelector('[data-module-id="desk-airline__airline"]')||{innerHTML:''}).innerHTML)&&document.querySelector('[data-module-id="desk-airline__time"] .ck-piece')&&document.querySelector('.ck-head.is-bare.no-tab')`);
  assert.equal(await tv.js(`!!document.querySelector('[data-module-id="desk-airline__title"]')`), false);
  assert.deepEqual(s.errors, []);
});

test('by hand: one sign of counters becomes two, and three, in the usual look and in another; another layout gives each its room, and a TV shows them', async (t) => {
  const s = await open(t, wide); if (!s) return;
  const doc = design([head({ airline: 'AC' }), { id: 'list', type: 'flight-assignment', enabled: true, order: 1, props: { airline: 'AC' }, layout: { x: 2, y: 20, w: 96, h: 38 } }, sign(1, 8, { props: { counterFrom: 1, counterTo: 8, closedCounters: [3, 7] } })]);
  doc.scenes = doc.scenes.filter((one) => one.id === 'default').concat([{ id: 'scene_night', label: 'Night', priority: 60, rule: { kind: 'time', from: '22:00', to: '05:00' }, overrides: { sign1: { props: { counterFrom: 1, counterTo: 2, closedCounters: [] }, layout: { x: 2, y: 62, w: 40, h: 20 } } } }]);
  assert.equal((await s.staff('PUT', '/api/studio/designs/YQM/desk', { document: doc })).status, 200);
  const p = s.studio; await p.goto('/studio/?design=desk'); await p.editor(); await p.click(on('sign1')); await p.click('#easyPanel [data-easy="split"]');
  const signs = (d) => d.modules.filter((m) => m.type === 'counter-status').map((m) => [m.props.counterFrom, m.props.counterTo, (m.props.closedCounters || []).join()]);
  let now = await p.doc((d) => signs(d).length === 2); assert.deepEqual(signs(now), [[1, 4, '3'], [5, 8, '7']]);
  const [one, two] = now.modules.filter((m) => m.type === 'counter-status'); assert.deepEqual([one.layout, two.layout], [{ x: 2, y: 60, w: 47, h: 28 }, { x: 51, y: 60, w: 47, h: 28 }]);
  const night = now.scenes.find((look) => look.id === 'scene_night').overrides; assert.deepEqual([night[one.id].props.counterFrom, night[one.id].props.counterTo, night[two.id].props.counterFrom, night[two.id].props.counterTo], [1, 1, 2, 2]); assert.deepEqual([night[one.id].layout.w, night[two.id].layout.x], [19, 23]);
  assert.match(await p.says(kind('airline-brand')), /Counters 1–8/, 'the header says them all');
  await s.sleep(500); await p.click('#easyPanel [data-easy="split"]'); now = await p.doc((d) => signs(d).length === 3); assert.deepEqual(signs(now).map((row) => row.slice(0, 2)), [[1, 2], [3, 4], [5, 8]]);
  // each has its line under "What is on this screen", and one undo makes two of it again
  await s.sleep(500); await p.js(`document.querySelector('#easyPanel [data-easy="up"]').click()`); await p.until('three lines', `/1 to 2[\\s\\S]*3 to 4[\\s\\S]*5 to 8/.test(document.querySelector('#easyPanel').innerText)`);
  await p.click('#easyPanel [data-choice="arrange"][data-value="side"]'); now = await p.doc((d) => d.canvas.arrange === 'side');
  const high = now.modules.filter((m) => m.type === 'counter-status').map((m) => m.layout); assert.ok(high.every((at) => at.x === 66 && at.w === 32)); assert.ok(Math.abs(high[2].h - 2 * high[0].h) < 0.1, JSON.stringify(high)); assert.ok(high[1].y >= high[0].y + high[0].h + 1.9 && high[2].y + high[2].h <= 88.1);
  await p.click('#easyUndo'); await p.click('#easyUndo'); now = await p.doc((d) => signs(d).length === 2); assert.deepEqual(signs(now).map((row) => row.slice(0, 2)), [[1, 4], [5, 8]]);
  await putOn(p); await p.title('Done'); await p.click('#easyDialog button');
  const tv = await s.tv('DESK24', '10:10:00'); await tv.until('both signs', `document.querySelectorAll('.canvas-module[data-module-type="counter-status"] .ck-counter').length===8`);
  assert.equal(await tv.js(`document.querySelectorAll('.canvas-module[data-module-type="counter-status"] .is-closed').length`), 2);
  assert.deepEqual(s.errors, []);
});

test('by hand: the row of the flights is laid out, a header is copied and cut, and a sign of counters goes along to another screen', async (t) => {
  const s = await open(t, wide); if (!s) return;
  const p = s.studio; await p.goto('/studio/'); await p.start(); await p.click('[data-template="check-in"]'); await p.editor();
  const rows = await p.js(`document.querySelectorAll('${kind('flight-assignment')} .ck-row').length`); assert.ok(rows >= 3);
  await p.click(kind('flight-assignment')); await p.click('#easyPanel [data-row-do="open"]'); await p.until('the row', `document.querySelector('#studioCanvas .cm-row-part[data-row-part="status"]')`);
  let doc = await p.doc((d) => d.modules.some((m) => m.props.row)); const list = doc.modules.find((m) => m.props.row);
  assert.equal(list.props.maxRows, rows, 'as many flights as it had'); assert.ok(!list.props.row.parts.some((one) => one.shows === 'airline'), 'the name of the one airline is not in every row');
  assert.match(await p.says(kind('flight-assignment')), /on time[\s\S]*à l'heure/i);
  await p.click('#easyPanel [data-row-do="usual"]'); await p.until('the usual list', `document.querySelectorAll('${kind('flight-assignment')} .ck-row').length===${rows}`);
  // the header is a part like any other: kept together, copied, cut and brought back
  await s.sleep(500); await p.click(kind('airline-brand')); await p.click('#easyPanel [data-easy="copy"]'); doc = await p.doc((d) => d.modules.filter((m) => m.type === 'airline-brand').length === 2);
  await p.click('#easyPanel [data-easy="delete"]'); await p.until('one again', `document.querySelectorAll('${kind('airline-brand')}').length===1`);
  await s.sleep(500); await p.click(kind('airline-brand')); await p.key('x', 4); await p.until('cut', `!document.querySelector('${kind('airline-brand')}')`); assert.match(await p.js(`document.querySelector('#studioToast').innerText`), /^Cut\./);
  await p.click('#easyUndo'); await p.until('there again', `document.querySelector('${kind('airline-brand')}')`);
  // and it goes along to an empty check-in screen, as it is
  await s.sleep(500); await p.click(kind('airline-brand')); await p.click('#easyPanel [data-easy="take"]'); const was = (await p.doc(() => true)).modules.find((m) => m.type === 'airline-brand');
  await p.goto('/studio/'); await p.start(); await p.click('#easyBlank'); await p.click('[data-purpose="checkin"]'); await p.editor(); await p.click('#easyPanel [data-easy="paste"]');
  const here = (await p.doc((d) => d.modules.some((m) => m.type === 'airline-brand'))).modules; assert.equal(here.length, 1); assert.deepEqual([here[0].layout, here[0].props.airline], [was.layout, was.props.airline]);
  assert.deepEqual(s.errors, []);
});

// where every thing of the header stands, in hundredths of the screen
const PIECES = ['ground', 'airline', 'sign', 'airport', 'line', 'time', 'date', 'counters', 'title'];
const stands = (doc) => Object.fromEntries(doc.modules.filter((m) => ['airline-brand', 'head-piece', 'logo', 'box'].includes(m.type) && m.enabled !== false).map((m) => [{ 'airline-brand': 'ground', logo: 'airport', box: 'line' }[m.type] || m.props.shows, [m.layout.x, m.layout.y, m.layout.w, m.layout.h]]).sort((a, b) => PIECES.indexOf(a[0]) - PIECES.indexOf(b[0])));
const same = (a, b, by) => { assert.deepEqual(Object.keys(a), Object.keys(b)); for (const key of Object.keys(a)) near(a[key], b[key], by || 0.15); };

test('by hand: a header in pieces goes on as the one it was: another airline, all airlines, another language, a smaller one in another layout, the tab on the other side, a piece more', { timeout: 300000 }, async (t) => {
  const s = await open(t, wide); if (!s) return;
  const p = s.studio, up = async () => { await p.js(`(function(b){if(b)b.click()})(document.querySelector('#easyPanel [data-easy="up"],#easyPanel [data-together="up"],#easyPanel [data-many="up"]'))`); await p.until('the whole screen', `document.querySelector('#easyPanel [data-choice="arrange"]')`); };
  const start = async (airline) => { await p.goto('/studio/'); await p.start(); await p.click('[data-template="check-in"]'); await p.editor(); await p.click(on('desk-airline')); if (airline !== undefined) { await choose(p, '#easyAirline', airline); await s.sleep(500); await p.click(on('desk-airline')); } await p.click('#easyPanel [data-easy="pieces"]'); return p.doc((d) => d.modules.some((m) => m.id === 'desk-airline__time')); };
  const line = async (id) => { await up(); await p.js(`document.querySelector('#easyPanel details[data-fold="all"]').open=true`); await p.click(`#easyPanel [data-line="${id}"]`); };
  const all = stands(await start('')), porter = stands(await start('PD')), first = stands(await start());
  assert.deepEqual([Object.keys(all).join(' '), Object.keys(first).join(' ')], ['ground sign airport time date title', 'ground airline airport line time date title']);
  // the airline is changed at its logo: as if the other header had been taken apart
  await p.click(on('desk-airline__airline')); await choose(p, '#easyAirline', 'PD'); same(stands(await p.doc((d) => d.modules.find((m) => m.id === 'desk-airline__ground').props.airline === 'PD')), porter);
  await line('desk-flights'); await choose(p, '#easyAirline', ''); let doc = await p.doc((d) => !d.modules.some((m) => m.props.airline)); same(stands(doc), all);
  await line('desk-flights'); await choose(p, '#easyAirline', 'AC'); doc = await p.doc((d) => d.modules.find((m) => m.id === 'desk-airline__ground').props.airline === 'AC'); same(stands(doc), first);
  assert.equal(doc.modules.filter((m) => m.type === 'head-piece' && m.props.shows === 'airline').length, 1); assert.ok(doc.modules.find((m) => m.id === 'desk-airline__time').section, 'still one section');
  // shorter words for Check-in, and the longer ones again: the clock has its room beside the tab each time
  await up(); await choose(p, '#easyPanel [data-pair="1"]', 'de'); await s.sleep(300); await choose(p, '#easyPanel [data-pair="0"]', 'pt'); await p.until('in Portuguese', `(document.querySelector('${on('desk-airline__title')}')||{}).lang==='pt'||document.querySelectorAll('${on('desk-airline__title')} [lang="pt"]').length`); await p.saved();
  const tab = await p.js(spot('#studioCanvas .ck-head.is-bare .ck-tab')), clock = await p.js(`(function(){var n=document.querySelector('${on('desk-airline__time')} .ck-piece>div'),r=document.createRange(),z=document.querySelector('#studioCanvas').getBoundingClientRect();r.selectNodeContents(n);return (r.getBoundingClientRect().right-z.left)*1920/z.width})()`); assert.ok(clock < tab[0] + 2, JSON.stringify([clock, tab])); const short = stands(await p.doc(() => true)); assert.ok(short.title[0] > first.title[0] + 2 && short.time[0] + short.time[2] > first.time[0] + first.time[2] + 2, 'a shorter word leaves the clock more room: ' + JSON.stringify([short, first]));
  await choose(p, '#easyPanel [data-pair="0"]', 'zh'); await s.sleep(300); await choose(p, '#easyPanel [data-pair="0"]', 'en'); await s.sleep(300); await choose(p, '#easyPanel [data-pair="1"]', 'fr'); await p.until('in French', `document.querySelectorAll('${on('desk-airline__title')} [lang="fr"]').length`); await p.saved(); same(stands(await p.doc(() => true)), first, 0.4);
  // one piece more, where a header has it: no flight is lost
  const flights = `document.querySelectorAll('${kind('flight-assignment')} .ck-row').length`; let rows = await p.js(flights); await up(); await p.click('#easyPanel [data-easy-add="head-piece"][data-shows="sign"]'); doc = await p.doc((d) => d.modules.filter((m) => m.type === 'head-piece' && m.props.shows === 'sign').length === 1);
  const more = doc.modules.find((m) => m.props.shows === 'sign').layout; assert.ok(more.y + more.h <= 18.5, JSON.stringify(more)); assert.equal(await p.js(flights), rows, 'as many flights'); assert.deepEqual([20, 38], [doc.modules.find((m) => m.id === 'desk-flights').layout.y, doc.modules.find((m) => m.id === 'desk-flights').layout.h]);
  // smaller, then another layout: its pieces go along with it
  await start(); await p.click('#easyPanel .easy-link', 'Back to the whole section'); await s.sleep(300); for (let i = 0; i < 3; i++) { await p.click('#easyPanel button.easy-button', 'Smaller'); await s.sleep(150); }
  const small = stands(await p.doc((d) => d.modules.find((m) => m.id === 'desk-airline__ground').layout.w < 90)); await up(); await p.click('#easyPanel [data-choice="arrange"][data-value="side"]'); doc = await p.doc((d) => d.canvas.arrange === 'side'); const whole = stands(doc), ground = whole.ground;
  for (const key of Object.keys(whole)) { const was = small[key], now = whole[key], by = ground[2] / small.ground[2]; assert.ok(Math.abs(now[0] - (ground[0] + (was[0] - small.ground[0]) * by)) < 0.3 && now[1] >= ground[1] - 0.1 && now[1] + now[3] <= ground[1] + ground[3] + 1, key + JSON.stringify([was, now, ground])); }
  assert.ok(ground[2] > 99 && doc.modules.find((m) => m.id === 'desk-flights').layout.y >= ground[1] + ground[3], JSON.stringify(ground));
  // the tab on the left: logo and title change places with it
  await start(); await line('desk-airline__ground'); await p.click('#easyPanel [data-choice="tabSide"][data-value="left"]'); const far = stands(await p.doc((d) => d.modules.find((m) => m.id === 'desk-airline__ground').props.tabSide === 'left'));
  for (const key of ['airline', 'title', 'airport', 'line']) near([far[key][0] + far[key][2]], [100 - first[key][0]], 0.6); assert.deepEqual(s.errors, []);
});

test('by hand: a header from another screen takes the airline of this one, "All airlines" of one look reaches the TV, and two signs share the counters of a TV', { timeout: 300000 }, async (t) => {
  const s = await open(t, wide); if (!s) return;
  const p = s.studio, list = (airline) => ({ id: 'list', type: 'flight-assignment', enabled: true, order: 1, props: airline ? { airline } : {}, layout: { x: 2, y: 20, w: 96, h: 38 } });
  const from = design([head({ airline: 'AC' }), list('AC')]), to = design([list('WS'), sign(1, 4)]); to.id = 'other'; to.name = 'Other';
  for (const doc of [from, to]) assert.equal((await s.staff('PUT', '/api/studio/designs/YQM/' + doc.id, { document: doc })).status, 200);
  await p.goto('/studio/?design=desk'); await p.editor(); await p.click(on('head')); await p.click('#easyPanel [data-easy="pieces"]'); await p.doc((d) => d.modules.some((m) => m.id === 'head__time')); await p.click('#easyPanel .easy-link', 'Back to the whole section'); await s.sleep(300); await p.click('#easyPanel button', 'Copy to another screen'); await s.sleep(300);
  await p.goto('/studio/?design=other'); await p.editor(); await p.click('#easyPanel [data-easy="paste"]'); let doc = await p.doc((d) => d.modules.some((m) => m.props.shows === 'airline'));
  assert.deepEqual([...new Set(doc.modules.map((m) => m.props.airline).filter(Boolean))], ['WS']); assert.deepEqual([doc.modules.find((m) => m.type === 'airline-brand').layout.y, doc.modules.find((m) => m.id === 'list').layout.y], [0, 20], 'and it comes to the free place of a header');
  // at night the screen is for everyone: no airline in its header on the TV
  const night = design([head({ airline: 'AC' }), list('AC'), sign(0, 0, { id: 'one', props: {}, layout: { x: 2, y: 60, w: 47, h: 28 } }), sign(0, 0, { id: 'two', props: {}, layout: { x: 51, y: 60, w: 47, h: 28 } })]); night.id = 'night'; night.name = 'Night';
  night.scenes = night.scenes.filter((one) => one.id === 'default').concat([{ id: 'scene_all', label: 'Everyone', priority: 60, rule: { kind: 'time', from: '22:00', to: '05:00' }, overrides: {} }]);
  assert.equal((await s.staff('PUT', '/api/studio/designs/YQM/night', { document: night })).status, 200); await p.goto('/studio/?design=night'); await p.editor();
  await p.click('.easy-under-picture button', 'Everyone'); await p.click(on('head')); await choose(p, '#easyAirline', ''); doc = await p.doc((d) => { const its = d.scenes.find((one) => one.id === 'scene_all').overrides; return its.head && its.list; });
  const its = doc.scenes.find((one) => one.id === 'scene_all').overrides; assert.deepEqual([its.head.props.airline, its.list.props.airline], ['', '']); assert.equal(doc.modules.find((m) => m.id === 'head').props.airline, 'AC');
  // its counters are asked once, and each sign gets its share
  await p.click('#easyPutOn'); await p.title('Which counters?'); assert.match(await p.says('#easyDialog'), /2 signs share them/);
  await p.js(`(function(n){['1','6'].forEach(function(value,i){n[i].value=value;n[i].dispatchEvent(new Event('input',{bubbles:true}))})})(document.querySelectorAll('#easyDialog input'))`); await p.click('#easyDialog .easy-go'); await p.click('[data-tv-code="DESK24"]'); await p.click('#easyDialog .easy-go'); await p.title('Done'); await p.click('#easyDialog button');
  doc = await p.doc((d) => d.modules.find((m) => m.id === 'two').props.counterTo); assert.deepEqual(['one', 'two'].map((id) => { const m = doc.modules.find((one) => one.id === id); return [m.props.counterFrom, m.props.counterTo]; }), [[1, 3], [4, 6]]);
  const tv = await s.tv('DESK24', '10:10:00'); await tv.until('Air Canada by day', `document.querySelector('.ck-head.is-airline')&&document.querySelectorAll('.ck-counter').length===6`);
  const late = await s.tv('DESK24', '23:10:00'); await late.until('everyone at night', `document.querySelector('.ck-head')&&!document.querySelector('.ck-head.is-airline')`);
  assert.deepEqual(s.errors, []);
});
