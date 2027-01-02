// ═══════════════════════════════════════════════════════════════════════════
// A FLIGHT LIST WHOSE ROW STAFF LAY OUT THEMSELVES (v24314): props.row of a
// flight list and of a list of belts, in js/studio-schema.js (rowOf),
// js/studio-render.js (ownTable), js/studio.js (THE ROW OF A LIST) and
// workers/fids-proxy.js (studioRow).
//
//   the rules    the page and the server know the same facts, the same choices
//                and the same things that always stay
//   the server   takes a good row as it is, and says in plain words what is
//                wrong with another
//   on a TV      every flight follows the one row; a late or a cancelled flight
//                and a final call are seen in every row there can be; words are
//                read on whatever colour staff pick
//   ready rows   nothing in them stands on anything else, wide or tall, also
//                when the list leaves things out
//   by hand      a thing is dragged, stretched, added and taken off in a
//                browser, and is so on a TV
//
// Nothing leaves this process. The last one is skipped with no Chrome.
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
const Templates = require('../fids-current/js/studio-templates.js');
const Render = require('../fids-current/js/studio-render.js');

const plain = (value) => JSON.parse(JSON.stringify(value));
const LISTS = Object.keys(Schema.ROW_LISTS);
const SHAPES = ['wide', 'tall'];

// the rule of the server as it stands in its source
const server = (() => {
  const from = WORKER.indexOf('const STUDIO_ROW = {'), to = WORKER.indexOf('__name(studioRow, "studioRow");');
  assert.ok(from > 0 && to > from, 'the worker has the rule of a row');
  return vm.runInNewContext('(function(){function studioRefuse(msg){throw new Error(msg);}' + WORKER.slice(from, to) + 'return {STUDIO_ROW:STUDIO_ROW,studioRow:studioRow};})()');
})();
const take = (row, type) => plain(server.studioRow(row, type || 'flight-table', 'Module 1'));

const context = (more) => Object.assign({
  family: 'fids', airport: { iata: 'YQM' }, language: 'en', direction: 'ltr', nowMs: 0, screenShape: { width: 1920, height: 1080 },
  rows: {
    departures: [['PD 2370', 'Ottawa (YOW)', '3', '10:20 AM', 'Final call'], ['AC 7995', 'Montréal (YUL)', '1', '10:45 AM', 'On time'], ['PB 921', 'Mont-Joli (YYY)', '2', '11:10 AM', 'Cancelled'], ['WS 813', 'Calgary (YYC)', '—', '11:30 AM', 'Delayed']],
    arrivals: [['PD 2293', 'Toronto (YTZ)', '2', '10:05 AM', 'Landed']]
  }
}, more);
const list = (row, more) => Object.assign({ id: 'm1', type: 'flight-table', enabled: true, props: { maxRows: 6, sort: 'manual', row: row }, layout: { x: 2, y: 16, w: 96, h: 72 } }, more);
const drawn = (module, more) => Render.moduleContent(module, context(more));
const rowsOf = (html) => html.split('<div class="fx-row"').slice(1);
const words = (html) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const cellOf = (row, fact) => (new RegExp('<span class="fx-part is-' + fact + '[^>]*>[\\s\\S]*?</span></span>').exec(row) || [''])[0];
const inkOf = (cell) => (/;color:(#[0-9a-f]{6})/.exec(cell) || [])[1];
const groundOf = (row) => /background:(#[0-9a-f]{6})/.exec(row)[1];
const light = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4))).reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) => { const x = light(a), y = light(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

// ═══ THE RULES ════════════════════════════════════════════════════════════

test('the page and the server know the same row: its facts, its choices, what always stays', () => {
  const S = plain(server.STUDIO_ROW);
  assert.deepEqual(S.facts, plain(Schema.ROW_FACTS));
  assert.deepEqual(S.lists, plain(Schema.ROW_LISTS));
  assert.deepEqual(S.signs, plain(Schema.ROW_SIGNS));
  assert.deepEqual(S.choices, plain(Schema.ROW_CHOICES));
  assert.deepEqual(S.least, plain(Schema.ROW_LEAST));
  assert.deepEqual(S.need, plain(Schema.ROW_NEED));
  // what tells of a final call, a gate closed, a late or a cancelled flight
  LISTS.forEach((type) => ['city', 'flight', 'status'].forEach((fact) => assert.ok(Schema.rowAlways(type).includes(fact), type + ' always has the ' + fact)));
  assert.ok(Schema.rowAlways('flight-table').includes('time'));
  assert.deepEqual(plain(Schema.rowAlways('text')), []);
});

test('a row goes through the page and the server the same: numbers held in the row, the rest left out', () => {
  const messy = { parts: [
    { shows: 'city', x: -4, y: 2.3456, w: 30, h: 50, align: 'left', color: '#FFCC00', note: 'x' }, { shows: 'flight', x: 32, y: 10, w: 1, h: 2, weight: 900 },
    { shows: 'time', x: 40, y: 10, w: 12, h: 60, align: 'right', sign: true, word: true }, { shows: 'status', x: 95, y: 90, w: 20, h: 40, sign: false }, { shows: 'gate', x: 60, y: 10, w: 8, h: 60, word: true }],
  heads: false, caps: true, gap: 'wide', ground: '#0B2545', more: 1 };
  messy.parts[0].align = undefined;
  const page = plain(Schema.rowOf('flight-table', messy));
  assert.deepEqual(page, take(messy));
  assert.deepEqual(page, { parts: [
    { shows: 'city', x: 0, y: 2.35, w: 30, h: 50, color: '#ffcc00' }, { shows: 'flight', x: 32, y: 10, w: 8, h: 5, weight: 900 },
    { shows: 'time', x: 40, y: 10, w: 12, h: 60, align: 'right', sign: true }, { shows: 'status', x: 80, y: 60, w: 20, h: 40 }, { shows: 'gate', x: 60, y: 10, w: 8, h: 60, word: true }],
  heads: false, ground: '#0b2545', gap: 'wide' });
  // and once more it is the same
  assert.deepEqual(plain(Schema.rowOf('flight-table', page)), page);
  assert.deepEqual(take(page), page);
});

// everything a row can show, pulled as small as it goes, one beside the other
const tinyParts = () => { let x = 0; return plain(Schema.ROW_FACTS).map((fact) => { const part = { shows: fact, x: Math.round(x * 100) / 100, y: 0, w: 0.5, h: 0.5 }; x += Schema.rowLeast(fact).w + 3.5; return part; }); };

test('what always stays is never made too small to read, by the page or by the server', () => {
  for (const type of LISTS) {
    const tiny = { parts: tinyParts() };
    const page = plain(Schema.rowOf(type, tiny));
    assert.deepEqual(page, take(tiny, type));
    page.parts.forEach((part) => {
      const least = Schema.rowLeast(part.shows);
      assert.deepEqual([part.w, part.h], [least.w, least.h], part.shows);
      if (Schema.rowAlways('flight-table').includes(part.shows)) assert.ok(part.w >= 8, type + ': the ' + part.shows + ' can be read');
    });
    // (v24327: how high depends on how many flights there are. On the TV no letters are smaller than 16 of the 1080 dots of its short side, or than they ever could be)
    for (const [width, height] of [[1920, 1080], [1080, 1920]]) for (const maxRows of [3, 6, 12]) {
      const shape = { width, height }, module = list(page, { type, props: { row: page, maxRows }, layout: { x: 2, y: 10, w: 96, h: 86 } }), sizes = Render.rowSizes(module, { screenShape: shape }, page, false), high = Render.rowHigh(sizes, { screenShape: shape });
      Schema.rowSeen(page, high).parts.filter((part) => Schema.rowAlways(type).includes(part.shows)).forEach((part) => assert.ok(part.h >= 27.9 || part.h / 100 * sizes.line / 1.25 / 100 * width >= 16 / 1080 * Math.min(width, height) - 0.01, [type, width, maxRows, part.shows, part.h].join(' ')));
    }
  }
  // and in a high narrow place the letters are no wider than it
  const sizes = { line: 10, wide: 90, head: 0, gap: 0 };
  assert.ok(parseFloat(Render.rowPlace({ shows: 'gate', x: 0, y: 0, w: 3, h: 100 }, sizes).size) <= 1.6 * 2.7);
  assert.equal(parseFloat(Render.rowPlace({ shows: 'city', x: 0, y: 0, w: 32, h: 70 }, sizes).size), 5.6, 'as high as its place where there is room');
});

test('in another look the usual list can be asked for, where the usual look has a row of its own', () => {
  assert.equal(Schema.rowOf('flight-table', 'none'), null);
  assert.match(drawn(list('none')), /class="fx-cols/, 'the usual columns');
  assert.match(WORKER, /out\.row = v === "none" \? v : studioRow\(v, type, where\)/);
});

test('the corners of a row are as round as chosen, and never cut what stands in a corner', () => {
  const cornerOf = (row) => parseFloat(/--fx-corner:([\d.]+)cqw/.exec(drawn(list(row)))[1]);
  const inside = (row, more) => { const sizes = Render.rowSizes(list(row), context(), row, false), r = cornerOf(row), part = Object.assign({}, row.parts[0], more), dx = part.x / 100 * sizes.wide, dy = (part.y + (part.shows === 'logo' || part.sign ? 0 : 0.1 * part.h)) / 100 * sizes.line; return dx >= r - 1e-3 || dy >= r - 1e-3 || Math.hypot(r - dx, r - dy) <= r + 1e-3; };
  for (const one of Templates.ROWS) for (const shape of SHAPES) for (const round of ['none', undefined, 'pill']) {
    const row = Object.assign(Templates.readyRow(one.id, shape), { round });
    if (!round) delete row.round;
    const line = Render.rowSizes(list(row), context(), row, false).line;
    if (round !== 'pill') assert.ok(Math.abs(cornerOf(row) - (round ? 0 : 0.09 * line)) < 2e-3, one.id + ' ' + shape + ': a ready row is as round as chosen');
    assert.ok(inside(row), one.id + ' ' + shape + ' ' + round);
  }
  for (const at of [[0, 0], [0.5, 2], [1, 10], [3, 1], [0, 40]]) for (const sign of [false, true]) {
    const row = Object.assign(Templates.readyRow('line', 'wide'), { round: 'pill' });
    row.parts = [{ shows: 'time', x: at[0], y: at[1], w: 8, h: 40, sign }].concat(row.parts.filter((part) => part.shows !== 'time' && part.shows !== 'logo'));
    assert.ok(inside(row), at + ' ' + sign);
  }
});

test('the server says in plain words what is wrong with a row; a TV shows the usual list', () => {
  const good = Templates.readyRow('line', 'wide');
  const without = (fact) => Object.assign(plain(good), { parts: plain(good).parts.filter((part) => part.shows !== fact) });
  const withPart = (fact, more) => Object.assign(plain(good), { parts: plain(good).parts.map((part) => (part.shows === fact ? Object.assign(part, more) : part)) });
  for (const fact of Schema.rowAlways('flight-table')) {
    assert.throws(() => take(without(fact)), new RegExp('the row must always show the ' + fact));
    assert.equal(Schema.rowOf('flight-table', without(fact)), null);
    assert.match(drawn(list(without(fact))), /class="fx-cols/, 'the usual columns');
  }
  assert.deepEqual(take(without('gate')).parts.length, good.parts.length - 1, 'the gate can go');
  assert.throws(() => take(Object.assign(plain(good), { parts: good.parts.concat([good.parts[1]]) })), /twice|too many/);
  assert.throws(() => take(withPart('time', { shows: 'price' })), /a part the Studio does not know/);
  assert.throws(() => take(withPart('time', { x: '12' })), /the place of the time in the row must be numbers/);
  assert.throws(() => take(withPart('time', { x: good.parts.find((part) => part.shows === 'status').x })), /stands on the/);
  assert.throws(() => take(withPart('city', { color: 'red' })), /must be a colour/);
  assert.throws(() => take(withPart('city', { align: 'top' })), /cannot be top/);
  assert.throws(() => take(Object.assign(plain(good), { ground: 'url(x)' })), /must be a colour/);
  assert.throws(() => take([]), /must have a list of parts/);
  // only a list has one
  assert.match(WORKER, /if \(k === "row"\) \{ if \(STUDIO_ROW\.lists\[type\]/);
  assert.equal(Schema.rowOf('text', good), null);
});

// ═══ THE READY ROWS ═══════════════════════════════════════════════════════

test('nothing in a ready row stands on anything else, wide or tall, also when the list leaves things out', () => {
  const some = [[], ['gate'], ['airline'], ['gate', 'time', 'airline'], ['logo'], ['gate', 'airline', 'logo']];
  for (const one of Templates.ROWS) for (const shape of SHAPES) for (const out of some) {
    const type = out.includes('time') ? 'claim-table' : 'flight-table', row = plain(Templates.readyRow(one.id, shape, out)), name = one.id + ' ' + shape + ' without ' + out;
    assert.deepEqual(take(row, type), row, name + ': the server takes it as it is');
    assert.deepEqual(plain(Schema.rowOf(type, row)), row, name + ': the page too');
    row.parts.forEach((part, index) => row.parts.slice(index + 1).forEach((other) => assert.ok(!Schema.rowMeets(part, other), name + ': ' + part.shows + ' and ' + other.shows)));
    out.forEach((fact) => assert.ok(!row.parts.some((part) => part.shows === fact), name + ': no ' + fact));
    assert.ok(Math.min(...row.parts.map((part) => part.x)) < 2.1 && Math.max(...row.parts.map((part) => part.x + part.w)) > 97.9, name + ': from one side to the other');
  }
  // a copy each time: a change of one is not a change of the next
  Templates.readyRow('two', 'wide').parts[0].x = 50;
  assert.notEqual(Templates.readyRow('two', 'wide').parts[0].x, 50);
});

// ═══ ON A TV ══════════════════════════════════════════════════════════════

test('every flight follows the one row, and says what is wrong with it', () => {
  for (const one of Templates.ROWS) for (const shape of SHAPES) {
    const rows = rowsOf(drawn(list(Templates.readyRow(one.id, shape))));
    assert.equal(rows.length, 4, 'a row for each flight');
    const places = (row) => [...row.matchAll(/data-part="(\w+)" style="(inset-inline-start:[^;]+;top:[^;]+;width:[^;]+;height:[^;]+)/g)].map((m) => m[1] + ' ' + m[2]);
    rows.forEach((row) => assert.deepEqual(places(row), places(rows[0]), 'the same places'));
    ['Final Call', 'On time', 'Cancelled', 'Delayed'].forEach((said, index) => assert.match(words(rows[index]), new RegExp(said, 'i'), one.id + ': ' + said));
    assert.match(words(rows[2]), /Mont-Joli/);
    assert.doesNotMatch(words(rows.join(' ')), /\(Y[A-Z]{2}\)/, 'no code after a city');
    assert.match(rows[2], /<span class="fx-whole">Mont-Joli<\/span>/);
  }
  // no gate yet: a dash, and no word or box for it
  const none = cellOf(rowsOf(drawn(list(Templates.readyRow('time', 'wide'))))[3], 'gate');
  assert.equal(words(none), '—');
  assert.doesNotMatch(cellOf(rowsOf(drawn(list(Templates.readyRow('two', 'wide'))))[3], 'gate'), /background:#f9c20b/);
});

test('words are read on whatever colour staff pick, and a late flight keeps its colour', () => {
  const grounds = [undefined, '#ffffff', '#f9c20b', '#8ecae6', '#2f8df4', '#1fa65a', '#d64545', '#0b2545', '#000000', '#808080'];
  for (const ground of grounds) for (const ink of [undefined, '#ffffff', '#000000', '#d64545']) for (const id of ['line', 'signs']) {
    const row = Templates.readyRow(id, 'wide');
    if (ground) row.ground = ground;
    if (ink) row.ink = ink;
    row.parts.find((part) => part.shows === 'city').color = '#2f8df4';
    rowsOf(drawn(list(row))).forEach((html) => row.parts.filter((part) => part.shows !== 'logo').forEach((part) => {
      const cell = cellOf(html, part.shows), on = /background:(#[0-9a-f]{6})/.exec(cell);
      assert.ok(contrast(inkOf(cell), on ? on[1] : groundOf(html)) >= (on ? 3.3 : 4.5), [ground, ink, id, part.shows, inkOf(cell), on && on[1]].join(' '));
    }));
  }
  // a white box on a white row is seen all the same
  const white = Object.assign(Templates.readyRow('signs', 'wide'), { ground: '#ffffff' }), box = /background:(#[0-9a-f]{6})/.exec(cellOf(rowsOf(drawn(list(white)))[0], 'gate'))[1];
  assert.notEqual(box, '#ffffff');
  const signs = rowsOf(drawn(list(Templates.readyRow('signs', 'wide')))).map((row) => /background:(#[0-9a-f]{6})/.exec(cellOf(row, 'status'))[1]);
  assert.equal(signs[2], '#d92d3a', 'a cancelled flight is red');
  assert.equal(signs[3], '#f9c20b', 'a late one yellow');
  assert.equal(signs[0], '#f9c20b', 'so is a final call');
  assert.ok(![signs[0], signs[2]].includes(signs[1]), 'and one that is on time stands back');
});

test('the titles stand over what they name, the pages and an empty list are said, in the language of the screen', () => {
  const line = drawn(list(Templates.readyRow('line', 'wide')), { language: 'fr' });
  const head = line.slice(line.indexOf('fx-cols'), line.indexOf('<div class="fx-row"'));
  assert.match(words(head), /Destination|Vers|À/);
  // of two lines, only what stands on top has its title
  const two = Object.assign(Templates.readyRow('two', 'wide'), { heads: true }), over = drawn(list(two));
  assert.equal((over.slice(0, over.indexOf('<div class="fx-row"')).match(/data-fit-group="m1:heads"/g) || []).length, 4, 'city, time, gate, status');
  assert.doesNotMatch(drawn(list(Templates.readyRow('two', 'wide'))), /fx-cols/, 'none, and no pages: no line over the list');
  const many = context().rows.departures.concat(context().rows.departures);
  assert.match(drawn(list(Templates.readyRow('two', 'wide')), { rows: { departures: many, arrivals: [] } }), /class="fx-page">[^<]*1 \/ 2</);
  assert.match(drawn(list(Templates.readyRow('two', 'wide')), { rows: { departures: many, arrivals: [] }, nowMs: 8000 }), /2 \/ 2</);
  assert.match(drawn(list(Templates.readyRow('two', 'wide')), { rows: { departures: many, arrivals: [] }, nowMs: 8000, heldList: 'm1' }), /1 \/ 2</, 'the editor holds the page that is worked on');
  // with titles, the page is its numbers alone, and the title beside them is of
  // its own size: the others are not made small for it
  const titled = drawn(list(Templates.readyRow('line', 'wide')), { rows: { departures: many, arrivals: [] } });
  assert.match(titled, /class="fx-page">1 \/ 2</);
  const heads = titled.slice(titled.indexOf('fx-cols'), titled.indexOf('fx-page')).split('<span class="fx-part"').slice(1);
  assert.deepEqual(heads.map((one) => /data-fit-group/.test(one)), heads.map((one, index) => index < heads.length - 1));
  for (const feedDown of [false, true]) {
    const empty = (row) => /<div class="fx-empty"[^>]*>([^<]*)</.exec(drawn(list(row), { rows: { departures: [], arrivals: [] }, feedDown }))[1];
    assert.equal(empty(Templates.readyRow('two', 'wide')), empty(undefined), 'as the usual list says it');
  }
  // a belt is called a belt
  const belt = Templates.readyRow('time', 'wide');
  assert.match(words(cellOf(rowsOf(drawn(list(belt, { type: 'claim-table' }), { family: 'bids', belt: '2' }))[0], 'gate')), /belt|carousel|claim/i);
});

test('a list without a row of its own is drawn as it was', () => {
  const module = list(undefined);
  delete module.props.row;
  assert.doesNotMatch(drawn(module), /is-own|fx-part/);
  // the later flights of a gate are a list of another kind
  assert.equal(Render.ownRow(list(Templates.readyRow('line', 'wide'), { props: { later: true, row: Templates.readyRow('line', 'wide') } }), context({ family: 'gids' })), null);
});

// A value of the test, written into code that the page runs, goes in as base64.
const asData = (value) => "JSON.parse(new TextDecoder().decode(Uint8Array.from(atob('" + Buffer.from(JSON.stringify(value), 'utf8').toString('base64') + "'),function(c){return c.charCodeAt(0);})))";
// every screen of the list is drawn as on a TV, and what passes its place is told
function sweep(cases, flights) {
  const Render = window.OrionStudioRender, box = document.createElement('div'), told = [];
  box.className = 'scene-thumb';
  document.body.appendChild(box);
  const wordsOf = (el) => { const range = document.createRange(); range.selectNodeContents(el); return range.getBoundingClientRect(); };
  const draw = (one) => {
    const tall = one.shape === 'tall', canvas = { width: tall ? 1080 : 1920, height: tall ? 1920 : 1080, background: '#061326' }, rtl = one.language === 'ar';
    box.style.cssText = 'position:fixed;left:0;top:0;z-index:9999;width:' + canvas.width / 2 + 'px;height:' + canvas.height / 2 + 'px;--canvas-w:' + canvas.width;
    box.dataset.direction = rtl ? 'rtl' : 'ltr';
    const rows = []; for (let i = 0; i < one.flights * (one.paged ? 2 : 1); i += 1) rows.push(flights[i % flights.length]);
    const doc = { family: one.family, airport: { iata: 'YQM' }, canvas, brand: { fontFamily: 'Airport' }, scenes: [], modules: [{ id: 'm', type: one.type, enabled: true, order: 1, props: { maxRows: one.flights, sort: 'manual', row: one.row }, layout: { x: 2, y: 12, w: one.w, h: 80 } }] };
    box.innerHTML = Render.canvasHTML(doc, { airport: doc.airport, family: one.family, canvas, language: one.language, direction: rtl ? 'rtl' : 'ltr', scene: 'default', clock: { time: '10:10am', time24: '10:10', date: '' }, weather: null, rows: { departures: rows, arrivals: rows }, nowMs: 0, flightNowMs: 0, since: {} });
    Render.fitText(box);
  };
  draw(cases[0]);
  return document.fonts.ready.then(() => new Promise((next) => setTimeout(next, 300))).then(() => {
    let parts = 0;
    for (const one of cases) {
      draw(one);
      const cells = box.querySelectorAll('.fx-table.is-own .fx-part');
      if (!cells.length) told.push(one.name + ': no row');
      cells.forEach((cell) => {
        const words = cell.querySelector('[data-fit]');
        if (!words) return;
        parts += 1;
        const a = wordsOf(words), b = cell.getBoundingClientRect(), size = parseFloat(getComputedStyle(words).fontSize), up = size / 3 + 1;
        if (a.left < b.left - 1.5 || a.right > b.right + 1.5 || a.top < b.top - up || a.bottom > b.bottom + up) told.push(one.name + ': ' + (cell.dataset.part || 'title') + ' "' + words.textContent + '" ' + [a.left - b.left, b.right - a.right, a.top - b.top, b.bottom - a.bottom].map(Math.round) + ' of ' + size.toFixed(1));
      });
      const page = box.querySelector('.fx-page');
      if (page) box.querySelectorAll('.fx-cols .fx-part [data-fit]').forEach((title) => { const a = wordsOf(title), b = page.getBoundingClientRect(); if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1) told.push(one.name + ': the title ' + title.textContent + ' is under the page'); });
    }
    box.remove();
    return { told, parts };
  });
}

test('nothing is cut, in any ready row, wide or tall, few flights or many, in every kind of letters', { timeout: 300000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const p = s.studio, cases = [];
  const flights = [['PD 2370', 'Ottawa (YOW)', '3', '10:20 AM', 'Final call'], ['WS 3813', 'Fort Lauderdale (FLL)', '12', '10:45 AM', 'Boarding'], ['PB 921', 'Les Îles-de-la-Madeleine (YGR)', '2', '11:10 AM', 'Cancelled'], ['AC 7995', 'Mont-Joli (YYY)', '—', '12:30 PM', 'Delayed'], ['TS 2682', 'Saarbrücken (SCN)', 'B27', '12:55 PM', 'On time']];
  const put = (row, name, more) => cases.push(Object.assign({ family: 'fids', type: 'flight-table', row, name }, more));
  for (const one of Templates.ROWS) for (const shape of SHAPES) for (const language of ['en', 'fr', 'de', 'ar', 'ja']) for (const many of [3, 7, 12]) for (const w of many === 7 ? [96, 46] : [96]) {
    const row = Templates.readyRow(one.id, shape), paged = many === 7;
    if (paged) delete row.heads;
    put(row, [one.id, shape, language, many, w].join(' '), { shape, language, flights: many, w, paged });
  }
  // a high narrow place for each thing, and the least that what stays can have
  for (const shape of SHAPES) for (const language of ['en', 'fr', 'de', 'ja']) {
    const least = { parts: tinyParts() };
    put(plain(Schema.rowOf('flight-table', least)), ['least', shape, language].join(' '), { shape, language, flights: 4, w: 96, paged: false });
    put(plain(Schema.rowOf('flight-table', { parts: least.parts.map((part) => Object.assign({}, part, { h: 100, word: true })) })), ['narrow', shape, language].join(' '), { shape, language, flights: 4, w: 96, paged: true });
  }
  await p.goto('/studio/?ap=YQM'); await p.start();
  let parts = 0;
  for (let from = 0; from < cases.length; from += 40) {
    const said = await p.js('(' + sweep + ')(' + asData(cases.slice(from, from + 40)) + ',' + asData(flights) + ')');
    assert.deepEqual(said.told, [], said.told.length + ' cut');
    parts += said.parts;
  }
  assert.ok(parts > 5000, 'looked at ' + parts);
});

// ═══ BY HAND ══════════════════════════════════════════════════════════════

test('by hand: the row is opened, a thing moved, stretched, added and taken off, undone, and it is so on a TV', { timeout: 240000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const p = s.studio, LIST = 'list-flights';
  const row = async (ready) => (await p.doc((doc) => { const one = doc.modules.find((m) => m.id === LIST); return !!one && ready(one.props.row); })).modules.find((m) => m.id === LIST).props.row;
  const part = (one, fact) => one && one.parts.find((item) => item.shows === fact);
  const spots = (fact) => p.js(`[].map.call(document.querySelectorAll('#studioCanvas .fx-row .fx-part[data-part="${fact}"]'),function(n){return Math.round(n.getBoundingClientRect().left);})`);
  await p.goto('/studio/?ap=YQM'); await p.start();
  await p.click('[data-template="flight-list"]'); await p.editor();
  await p.click('#studioCanvas .canvas-module[data-module-id="' + LIST + '"]');
  await p.click('#easyPanel [data-row-do="open"]');
  await row((one) => !!one);
  // the gate to the other side of its room: every flight follows
  await p.click('.cm-row-part[data-row-part="gate"]');
  const before = part(await row((one) => !!one), 'gate'), from = await spots('gate');
  await p.key('Delete');
  await row((one) => !part(one, 'gate'));
  await p.click('#easyPanel [data-row-do="add"][data-row-of="gate"]');
  const added = part(await row((one) => !!part(one, 'gate')), 'gate');
  assert.ok(Math.abs(added.x - before.x) < 12, 'it comes back where there is room');
  // the status cannot go
  await p.click('.cm-row-part[data-row-part="status"]');
  await p.key('Delete');
  await p.until('why it stays', `document.querySelector('#studioToast').textContent.indexOf('always stays')!==-1`);
  assert.ok(part(await row((one) => !!one), 'status'));
  // two lines, and the time pulled smaller from its left side
  await p.click('#easyPanel [data-row-do="up"]');
  await p.click('#easyPanel [data-row-of="two"]');
  const two = await row((one) => part(one, 'airline') && one.heads === false);
  await p.click('.cm-row-part[data-row-part="time"]');
  await p.drag('.cm-row-part[data-row-part="time"] .cm-w', 40, 0);
  const pulled = await row((one) => part(one, 'time').w < part(two, 'time').w);
  assert.ok(Math.abs(part(pulled, 'time').x + part(pulled, 'time').w - part(two, 'time').x - part(two, 'time').w) < 0.1, 'its other side stays');
  // dropped on something else it goes back; into the free room it goes, on every line
  await p.drag('.cm-row-part[data-row-part="time"]', 90, 0);
  await p.until('why not there', `document.querySelector('#studioToast').textContent.indexOf('Something else')!==-1`);
  assert.deepEqual(part(await row((one) => !!one), 'time'), part(pulled, 'time'));
  const stood = await spots('time');
  await p.drag('.cm-row-part[data-row-part="time"]', -24, 0);
  await row((one) => part(one, 'time').x < part(pulled, 'time').x);
  const now = await spots('time');
  assert.equal(now.length, 6);
  assert.equal(new Set(now).size, 1, 'every flight follows');
  assert.ok(now[0] < stood[0], 'to the left');
  assert.ok(from.length === 6);
  await p.click('#easyUndo');
  await row((one) => part(one, 'time').x === part(pulled, 'time').x);
  // Escape: out of the thing, out of the row, out of the list
  await p.click('.cm-row-part[data-row-part="city"]');
  await p.key('Escape'); await p.until('the whole row', `!document.querySelector('.cm-row-part.is-on')&&!!document.querySelector('.cm-row')`);
  await p.key('Escape'); await p.until('the list again', `!document.querySelector('.cm-row')&&!!document.querySelector('.cm-frame')`);
  await p.saved();
  // the server has the same row, and the TV in the hall shows its flights in it
  const own = await row((one) => !!one), id = await p.js(`new URLSearchParams(location.search).get('design')`);
  const sent = await s.staff('GET', '/api/studio/designs/YQM/' + id);
  assert.equal(sent.status, 200);
  const kept = (sent.json.document || sent.json).modules.find((m) => m.id === LIST).props.row;
  assert.deepEqual(plain(kept), plain(own), 'the server has it as it was laid out');
  await p.click('#easyPutOn');
  await p.until('the window of the TVs', `document.querySelector('#easyDialog').open&&!!document.querySelector('[data-tv-code]')`);
  await p.click('[data-tv-code]', 'Departures hall'); await p.click('#easyDialog .easy-go', 'Put it on Departures hall'); await p.title('Done');
  const wall = await s.tv('HALL22', '10:00:00');
  await wall.until('three flights in the row that was laid out', `location.pathname==='/studio/player.html'&&document.querySelectorAll('#playerFrame .fx-table.is-own .fx-row:not(.fx-row-blank)').length===3`, 40000);
  const shown = await wall.js(`[].map.call(document.querySelectorAll('#playerFrame .fx-row:not(.fx-row-blank)'),function(row){var room=row.getBoundingClientRect();return [].map.call(row.querySelectorAll('.fx-part'),function(n){var r=n.getBoundingClientRect();return [n.dataset.part,Math.round((r.left-room.left)/room.width*1000)/10];});})`);
  shown.forEach((flight) => assert.deepEqual(flight.map((one) => one[0]), own.parts.map((one) => one.shows)));
  shown.forEach((flight) => flight.forEach((one, index) => assert.ok(Math.abs(one[1] - own.parts[index].x) < 0.3, one[0] + ' stands where it was put: ' + one[1] + ' and ' + own.parts[index].x)));
  assert.deepEqual(s.errors, []);
});

test('by numbers: a typed place is kept for the thing it was typed for, the cursor stays, and another look can have the usual list', { timeout: 240000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const p = s.studio, LIST = 'list-flights', field = (key) => '#easyPanel [data-row-place="' + key + '"]';
  const now = async (ready) => p.doc((doc) => { const one = doc.modules.find((m) => m.id === LIST); return !!one && ready(one.props.row, doc); });
  const part = (one, fact) => one && one.parts.find((item) => item.shows === fact);
  const rowIn = async (ready) => (await now(ready)).modules.find((m) => m.id === LIST).props.row;
  const says = () => p.js(`(function(n){return n&&!n.hidden?n.textContent:'';})(document.querySelector('#easyPanel [data-row-says]'))`);
  await p.goto('/studio/?ap=YQM'); await p.start();
  await p.click('[data-template="flight-list"]'); await p.editor();
  await p.click('#studioCanvas .canvas-module[data-module-id="' + LIST + '"]');
  await p.click('#easyPanel [data-row-do="open"]');
  const first = await rowIn((one) => !!one);
  await p.click('.cm-row-part[data-row-part="city"]');
  await p.click('#easyPanel details[data-fold="row-exact"] > summary');
  // typed, and then another thing is pressed on the picture
  await p.type(field('w'), '19');
  await p.click('.cm-row-part[data-row-part="flight"]');
  const typed = await rowIn((one) => part(one, 'city').w === 19);
  assert.deepEqual(part(typed, 'flight'), part(first, 'flight'), 'the flight number is where it was');
  await p.until('the flight number is picked', `!!document.querySelector('.cm-row-part.is-on[data-row-part="flight"]')`);
  // typed, then Tab: the next field has the cursor, and the one after that too
  await p.click('.cm-row-part[data-row-part="city"]');
  await p.until('its numbers', `!!document.querySelector('${field('x')}[data-row-of="city"]')`);
  if (!await p.js(`document.querySelector('#easyPanel details[data-fold="row-exact"]').open`)) await p.click('#easyPanel details[data-fold="row-exact"] > summary');
  await p.type(field('x'), '26'); await p.key('Tab');
  await rowIn((one) => part(one, 'city').x === 26);
  assert.equal(await p.js('document.activeElement.dataset.rowPlace||""'), 'y');
  // less than can be read is not kept, and the field says what was
  await p.type(field('h'), '5'); await p.key('Tab');
  const least = part(await rowIn((one) => part(one, 'city').h < 20), 'city').h; assert.ok(least > 6, String(least));
  assert.equal(await p.value(field('h')), String(least));
  await p.click('#easyUndo');
  await rowIn((one) => part(one, 'city').h === part(first, 'city').h);
  assert.equal(await says(), '', 'all of it can be read');
  // twelve flights in two lines: what is too small is said
  await p.click('#easyPanel [data-row-do="up"]');
  await p.click('#easyPanel [data-row-of="two"]');
  await rowIn((one) => one.heads === false);
  await p.click('#easyPanel [data-row-do="close"]');
  for (let count = 7; count <= 12; count++) { await p.click('#easyPanel [data-rows="1"]'); await p.until(count + ' flights', `document.querySelector('#easyPanel .easy-count output').textContent==='${count}'`); }
  await p.click('#easyPanel [data-row-do="open"]');
  await p.until('the row', `!!document.querySelector('.cm-row')`);
  assert.match(await says(), /^Too small to read on a TV: .*Flight number.*\. Make it larger, or show fewer flights\.$/);
  await p.key('Escape'); await p.until('the list again', `!document.querySelector('.cm-row')&&!!document.querySelector('.cm-frame')`);
  await p.key('Escape');
  // in another look the usual list: there, and only there
  await p.until('the whole screen', `!document.querySelector('.cm-frame')&&!!document.querySelector('#easyPanel details[data-fold="looks"]')`);
  await p.click('#easyPanel details[data-fold="looks"] > summary');
  await p.click('#easyPanel [data-look-do="add"]');
  await p.until('the window', `!!document.querySelector('#lookName')`);
  await p.type('#lookName', 'Late');
  await p.js(`(function(n){n.value='any-delayed';n.dispatchEvent(new Event('change',{bubbles:true}));})(document.querySelector('#lookWhen'))`);
  await p.click('#easyDialog .easy-go', 'Add it');
  await p.until('the look', `/You are changing/.test(document.querySelector('#easyPanel').textContent)`);
  await p.click('#studioCanvas .canvas-module[data-module-id="' + LIST + '"]');
  await p.click('#easyPanel [data-row-do="open"]');
  await p.click('#easyPanel [data-row-do="usual"]');
  const both = await now((row, doc) => doc.scenes.some((scene) => scene.overrides && scene.overrides[LIST] && scene.overrides[LIST].props && scene.overrides[LIST].props.row === 'none'));
  assert.ok(both.modules.find((m) => m.id === LIST).props.row.parts.length > 4, 'the usual look keeps its row');
  assert.equal(await p.js(`!document.querySelector('#studioCanvas .fx-table.is-own')&&!!document.querySelector('#studioCanvas .fx-table .fx-cols')`), true, 'the usual columns');
  await p.saved();
  const id = await p.js(`new URLSearchParams(location.search).get('design')`), sent = await s.staff('GET', '/api/studio/designs/YQM/' + id);
  assert.equal((sent.json.document || sent.json).scenes.find((scene) => scene.label === 'Late').overrides[LIST].props.row, 'none', 'the server has it');
  assert.deepEqual(s.errors, []);
});

test('by hand on a belt with no flight on the picture: it is said, and nothing is taken off unseen', { timeout: 240000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const p = s.studio;
  await p.goto('/studio/?ap=YQM'); await p.start();
  await p.click('[data-template="baggage"]'); await p.editor();
  await p.click('#studioCanvas .canvas-module .fx-table');
  await p.click('#easyPanel [data-row-do="open"]');
  await p.until('the row', `!!document.querySelector('.cm-row')`);
  await p.click('#easyPanel [data-row-do="pick"][data-row-of="logo"]');
  await p.until('the logo is picked', `!!document.querySelector('.cm-row-part.is-on[data-row-part="logo"]')`);
  const rowOfList = async () => (await p.doc((doc) => doc.modules.some((m) => m.props.row))).modules.find((m) => m.props.row).props.row;
  const kept = plain(await rowOfList());
  await p.click('button', 'No flight');
  await p.until('no flight on the picture', `!document.querySelector('#studioCanvas .fx-table.is-own .fx-row:not(.fx-row-blank)')`);
  await p.until('it is said', `/^No flight is on the picture now/.test((document.querySelector('#easyPanel [data-row-says]:not([hidden])')||{}).textContent||'')`);
  await p.js('document.activeElement.blur()');
  await p.key('Delete');
  assert.deepEqual(plain(await rowOfList()), kept, 'nothing is gone');
  assert.deepEqual(s.errors, []);
});
