// ═══════════════════════════════════════════════════════════════════════════
// COLOURS AND COLUMNS OF A LIST (v24327): every other row in a colour of its
// own, the line of titles, a whole column, a coloured box round anything, and a
// colour or a picture behind a list. A row opens as the list stands; with one
// thing less the others take its room, with one more they come closer together.
// js/studio-schema.js (rowOf, rowColumns), js/studio-render.js (rowGrounds),
// js/studio-templates.js (rowWith, rowWithout), js/studio.js, workers/fids-proxy.js.
//
//   the rules    the page and the server know the same
//   on a TV      words are read on every colour and every picture; a late flight,
//                a cancelled one and a final call are seen on each of them
//   by hand      all of it is done in a browser, and is so on a TV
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
const Templates = require('../fids-current/js/studio-templates.js');
const Render = require('../fids-current/js/studio-render.js');

const plain = (value) => JSON.parse(JSON.stringify(value));
const SHAPES = ['wide', 'tall'], LISTS = Object.keys(Schema.ROW_LISTS);
const COLOURS = ['#ffffff', '#f9c20b', '#8ecae6', '#2f8df4', '#1fa65a', '#d64545', '#0b2545', '#000000', '#808080', '#d92d3a'];
const City = require('../fids-current/js/studio-city.js');
const PHOTO = Object.keys(SHARED.FIDS_SHARED_CITY).map((code) => '/logos/cities/' + code + '.jpg').find((src) => City.creditOf(src));

// the rules of the server as they stand in its source
const server = (() => {
  const from = WORKER.indexOf('const STUDIO_ROW = {'), to = WORKER.indexOf('__name(studioBehind, "studioBehind");');
  assert.ok(from > 0 && to > from, 'the worker has the rules of a row and of what is behind a part');
  return vm.runInNewContext('(function(){function studioRefuse(msg){throw new Error(msg);}function __name(f){return f;}function studioPicture(v){return v;}' + WORKER.slice(from, to) + 'return {STUDIO_ROW:STUDIO_ROW,studioRow:studioRow,studioBehind:studioBehind};})()');
})();
const take = (row, type) => plain(server.studioRow(row, type || 'flight-table', 'Module 1'));

const FLIGHTS = [['PD 2370', 'Ottawa (YOW)', '3', '10:20 AM', 'Final call'], ['AC 7995', 'Montréal (YUL)', '1', '10:45 AM', 'On time'], ['PB 921', 'Mont-Joli (YYY)', '2', '11:10 AM', 'Cancelled'], ['WS 813', 'Calgary (YYC)', '—', '11:30 AM', 'Delayed'], ['AC 649', 'Toronto (YYZ)', '4', '1:30 PM', 'Boarding'], ['AC 659', 'Toronto (YYZ)', '4', '2:30 PM', 'Delayed']];
const context = (more) => Object.assign({ family: 'fids', airport: { iata: 'YQM' }, language: 'en', direction: 'ltr', nowMs: 0, screenShape: { width: 1920, height: 1080 }, rows: { departures: FLIGHTS, arrivals: FLIGHTS } }, more);
const list = (props, more) => Object.assign({ id: 'm1', type: 'flight-table', enabled: true, props: Object.assign({ maxRows: 6, sort: 'manual' }, props), layout: { x: 2, y: 16, w: 96, h: 72 } }, more);
const drawn = (module, more) => Render.moduleContent(module, context(more));
const rowsOf = (html) => html.split('<div class="fx-row"').slice(1);
const cellOf = (row, fact) => (new RegExp('<span class="fx-part is-' + fact + '[^>]*>[\\s\\S]*?</span></span>').exec(row) || [''])[0];
const light = (rgb) => rgb.map((c) => c / 255).map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4))).reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const contrast = (a, b) => { const x = light(a), y = light(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const over = (under, colour, share) => under.map((c, i) => c * (1 - share) + colour[i] * share);
const meets = (parts) => parts.some((a, i) => parts.some((b, j) => j > i && Schema.rowMeets(a, b)));

// ═══ THE RULES ════════════════════════════════════════════════════════════

test('the page and the server know the same colours of a row, and the same things that can have a box', () => {
  assert.deepEqual(Object.keys(server.STUDIO_ROW.colours), plain(Schema.ROW_COLOURS));
  assert.deepEqual(plain(server.STUDIO_ROW.signs), plain(Schema.ROW_FACTS), 'anything in the row can stand in a box');
  const row = Object.assign(Templates.readyRow('line', 'wide'), { ground: '#0B2545', ground2: '#2F8DF4', ink: '#FFFFFF', headGround: '#000000', headInk: '#F9C20B', headSize: 3 });
  row.parts.forEach((part) => { part.sign = true; }); row.parts[1].column = '#1FA65A'; row.parts[2].column = 'green';
  const page = plain(Schema.rowOf('flight-table', row));
  assert.deepEqual([page.ground, page.ground2, page.ink, page.headGround, page.headInk, page.headSize], ['#0b2545', '#2f8df4', '#ffffff', '#000000', '#f9c20b', undefined]);
  assert.ok(page.parts.every((part) => part.sign)); assert.equal(page.parts[1].column, '#1fa65a'); assert.ok(!('column' in page.parts[2]));
  delete row.parts[2].column; assert.deepEqual(take(row), page); assert.deepEqual(take(page), page);
  // what the page leaves out the server says in plain words
  for (const key of Schema.ROW_COLOURS) assert.throws(() => take(Object.assign({}, page, { [key]: 'red' })), /Module 1: the colour .* must be a colour like #0b2545/, key);
  row.parts[2].column = 7; assert.throws(() => take(row), /the colour of the column of the flight must be a colour/);
});

test('what stands under each other is one column, to halfway the next one and to the edge of the row', () => {
  const row = Schema.rowOf('flight-table', Templates.readyRow('two', 'wide')), columns = plain(Schema.rowColumns(row)), of = (fact) => columns.find((column) => column.shows.includes(fact));
  assert.deepEqual(of('city').shows.slice().sort(), ['airline', 'city', 'flight'], 'the city, and under it the flight and its airline');
  assert.equal(columns[0].from, 0); assert.equal(columns[columns.length - 1].to, 100);
  columns.forEach((column, index) => { assert.ok(column.to > column.from); if (index) assert.ok(column.from >= columns[index - 1].to, 'no two on each other'); });
  assert.deepEqual(columns.map((column) => column.colour).join(''), '');
  // the colour of any of its things is that of the column
  for (const fact of ['airline', 'city', 'flight']) { const other = plain(row); other.parts.find((part) => part.shows === fact).column = '#1fa65a'; assert.deepEqual(Schema.rowColumns(other).filter((column) => column.colour).map((column) => column.shows.includes('city')), [true], fact); }
  for (const one of Templates.ROWS) for (const shape of SHAPES) { const parts = Schema.rowOf('flight-table', Templates.readyRow(one.id, shape)), its = Schema.rowColumns(parts); parts.parts.forEach((part) => { const column = its.filter((group) => group.shows.includes(part.shows)); assert.equal(column.length, 1); assert.ok(column[0].from <= part.x && column[0].to >= part.x + part.w - 0.01, one.id + ' ' + part.shows); }); }
});

test('a title that would be cut even at its smallest is left out, and there as soon as its column has the room', () => {
  const titles = (wide) => { const row = Templates.readyRow('line', 'wide'), gate = row.parts.find((part) => part.shows === 'gate'), time = row.parts.find((part) => part.shows === 'time'), status = row.parts.find((part) => part.shows === 'status'); time.x += wide - gate.w; gate.w = wide; status.w -= Math.max(0, time.x + time.w - status.x); status.x = Math.max(status.x, time.x + time.w);
    return [...drawn(Object.assign(list({ row }), { type: 'claim-table', layout: { x: 37.5, y: 17, w: 60, h: 78.6 } }), { family: 'bids' }).matchAll(/data-fit-floor="0.45"[^>]*>([^<]*)</g)].map((found) => found[1]); };
  const narrow = titles(5), wide = titles(12);
  assert.ok(!narrow.some((word) => /carousel/i.test(word)), narrow.join(' ')); assert.ok(wide.some((word) => /carousel/i.test(word)), wide.join(' ')); assert.deepEqual(narrow, wide.filter((word) => !/carousel/i.test(word)), 'the others stay');
});

test('with one thing less the others take its room, with one more they come closer together; nothing stands on anything else', () => {
  for (const one of Templates.ROWS) for (const shape of SHAPES) for (const fact of Schema.ROW_FACTS) {
    const row = Templates.readyRow(one.id, shape), was = plain(row), name = one.id + ' ' + shape + ' ' + fact; row.ground = '#0b2545';
    const less = Templates.rowWithout(row, fact), ends = (parts) => [Math.min(...parts.map((part) => part.x)), Math.max(...parts.map((part) => part.x + part.w))];
    assert.deepEqual(row.parts, was.parts, 'the row itself is not touched'); assert.equal(less.ground, '#0b2545');
    assert.deepEqual(less.parts.map((part) => part.shows), was.parts.map((part) => part.shows).filter((shows) => shows !== fact)); assert.ok(!meets(less.parts), name);
    if (was.parts.some((part) => part.shows === fact)) ends(less.parts).forEach((end, index) => assert.ok(Math.abs(end - ends(was.parts)[index]) < 0.05 || was.parts.some((part) => part.shows === fact), name));
    const more = Templates.rowWith(less, fact, [13, 48], Schema); if (!more) continue;
    assert.ok(!meets(more.parts), name); assert.equal(more.parts.length, less.parts.length + 1);
    more.parts.forEach((part) => { const least = Schema.rowLeast(part.shows); assert.ok(part.x >= 0 && part.x + part.w <= 100 && part.w >= least.w && part.h >= least.h, name + ': the ' + part.shows); });
    assert.deepEqual(plain(Schema.rowOf('flight-table', more) ? Schema.rowOf('flight-table', more).parts.length : 0), Schema.rowAlways('flight-table').every((always) => more.parts.some((part) => part.shows === always)) ? more.parts.length : 0);
  }
  // the gate of one line: closed up, and as wide as before
  const line = Templates.readyRow('line', 'wide'), less = Templates.rowWithout(line, 'gate'), at = (row, fact) => row.parts.find((part) => part.shows === fact);
  assert.ok(at(less, 'time').x < at(line, 'time').x && at(less, 'city').w > at(line, 'city').w); assert.ok(Math.abs(at(less, 'status').x + at(less, 'status').w - 98.6) < 0.05); assert.equal(at(less, 'logo').x, 1.4);
  // a full row takes the airline too, and one with seven things in it has them all
  const all = Templates.rowWith(line, 'airline', [20, 32], Schema); assert.equal(all.parts.length, 7); assert.ok(at(all, 'city').w < at(line, 'city').w);
  // (and it stands where it does in the lists: what was taken off comes back to its place, as high as the words beside it)
  const row = (one) => one.parts.slice().sort((a, b) => a.x - b.x).map((part) => part.shows).join(' ');
  assert.equal(row(all), 'logo airline city flight gate time status'); for (const fact of ['gate', 'logo', 'airline']) { const back = Templates.rowWith(Templates.rowWithout(all, fact), fact, [13, 48], Schema); assert.equal(row(back), row(all), fact); if (fact !== 'logo') assert.equal(at(back, fact).h, at(back, 'city').h); }
  // (things that stand over each other have no such order: it comes at the end)
  const pair = Templates.rowWithout(Templates.readyRow('two', 'wide'), 'gate'), added = Templates.rowWith(pair, 'gate', [8, 48], Schema); assert.ok(added && added.parts.every((part) => part.shows === 'gate' || part.x < at(added, 'gate').x));
  // what has no room as wide as it likes to be comes in smaller, and nobody is pushed over anybody
  const near = { parts: [['city', 1.4, 12], ['flight', 15.4, 20], ['time', 40, 20], ['status', 65, 33.4]].map(([shows, x, w]) => ({ shows, x, y: 10, w, h: 80 })) }, into = Templates.rowWith(near, 'airline', [20, 32], Schema); assert.ok(into && !meets(into.parts)); assert.equal(at(into, 'airline').w, 15); assert.equal(at(into, 'city').w, 12);
  // where nothing can be smaller, there is no room
  const tight = { parts: Schema.rowAlways('flight-table').map((shows, index) => ({ shows, x: 25 * index, y: 10, w: 25, h: 80 })) }; tight.parts.push({ shows: 'logo', x: 0, y: 0, w: 1, h: 1 });
  assert.equal(Templates.rowWith(tight, 'airline', [95, 60], Schema), null);
});

test('a row that was laid out with few flights is read with many: what is too small gets higher, with what stands over and under it', () => {
  for (const one of Templates.ROWS) for (const shape of SHAPES) { const row = Schema.rowOf('flight-table', Templates.readyRow(one.id, shape)); for (const high of [5, 28, 90]) assert.equal(Schema.rowSeen(row, high), row, 'as high as it always had to be: as it was'); }
  for (const one of Templates.ROWS) for (const by of [0.1, 0.2, 0.35]) for (const high of [6, 15, 40]) {
    const row = plain(Schema.rowOf('flight-table', Templates.readyRow(one.id, 'wide'))); row.parts.forEach((part) => { part.h = Math.max(5, Math.round(part.h * by * 100) / 100); part.y = Math.round((part.y * by + 30) * 100) / 100; }); if (meets(row.parts)) continue;
    const seen = Schema.rowSeen(row, high), name = [one.id, by, high].join(' '); assert.ok(!meets(seen.parts), name); assert.deepEqual(seen.parts.map((part) => [part.shows, part.x, part.w]), row.parts.map((part) => [part.shows, part.x, part.w]));
    seen.parts.forEach((part, index) => { assert.ok(part.y >= 0 && part.y + part.h <= 100.02, name); assert.ok(part.h >= row.parts[index].h); });
    // (alone in its column it has all it needs; two of them share the height of the row)
    Schema.rowColumns(row).forEach((column) => { const its = seen.parts.filter((part) => column.shows.includes(part.shows)), whole = Math.max(...its.map((part) => part.y + part.h)) - Math.min(...its.map((part) => part.y)); its.forEach((part) => assert.ok(part.h >= Schema.rowLeast(part.shows, high).h - 0.02 || whole > 99.9, name + ' ' + part.shows)); });
  }
  // three flights, small letters, laid out on a large list; then twelve of them on the same
  const as = (h) => { const row = Templates.readyRow('line', 'wide'); row.parts.forEach((part) => { part.h = h; part.y = 50 - h / 2; }); return row; }, letters = (h, maxRows) => Number(/font-size:([\d.]+)cqw/.exec(cellOf(rowsOf(drawn(list({ row: as(h), maxRows })))[0], 'status'))[1]);
  assert.ok(letters(9, 3) < letters(28, 3) && letters(9, 3) > 16 / 19.2 - 0.01, 'small letters stay small in a high row'); assert.equal(letters(9, 12), letters(28, 12), 'and are as large as they always had to be in a low one');
});

// ═══ ON A TV ══════════════════════════════════════════════════════════════

test('the titles of a list with a picture behind it let it through, as its rows do; a colour of staff for them, or for the rows, does not', () => {
  const head = (row, props) => /class="fx-cols" style="background:([^;]+);/.exec(drawn(list(Object.assign({ row: Object.assign(Templates.readyRow('line', 'wide'), row) }, props))))[1], behind = { behind: { picture: PHOTO } };
  for (const row of [{}, Schema.ROW_TITLES, { ground2: '#f9c20b' }, Object.assign({ ground2: '#f9c20b' }, Schema.ROW_TITLES)]) assert.match(head(row, behind), /^rgba\(6,16,31,0\.89\)$/, JSON.stringify(row));
  assert.equal(head({ headGround: '#1fa65a' }, behind), '#1fa65a'); assert.equal(head(Object.assign({ ground: '#1fa65a' }, Schema.ROW_TITLES), behind), Schema.ROW_TITLES.headGround); assert.equal(head(Schema.ROW_TITLES), Schema.ROW_TITLES.headGround);
  // the darker the picture is made, the more of it the rows let through, and they are worked out as the darkest it can be
  const shares = [0, 30, 60].map((shade) => Number(/background:rgba\(6,16,31,([\d.]+)\)/.exec(rowsOf(drawn(list({ row: Templates.readyRow('line', 'wide'), behind: { picture: PHOTO, shade } })))[0])[1])).map((share) => Math.round(1000 * share) / 1000); assert.deepEqual(shares, [0.85, 0.786, 0.625]);
  // a red that is read on the dark row, and not on a white photo: no box round it
  const cancelled = rowsOf(drawn(list(Object.assign({ row: Templates.readyRow('line', 'wide') }, behind)))).map((one) => cellOf(one, 'status')); assert.ok(cancelled.every((cell) => !/is-sign/.test(cell)), 'the usual rows need no box');
  // the later flights are words on it, and no list with rows
  assert.doesNotMatch(Render.moduleHTML(list(Object.assign({ later: true }, behind)), Object.assign(context(), { family: 'gids' })), /--row:/);
});

test('a box in a colour that staff chose is that colour on every row of another colour, as light as the row or not', () => {
  const box = (colour, ground) => { const row = Object.assign(Templates.readyRow('line', 'wide'), { ground }), one = row.parts.find((part) => part.shows === 'logo'); one.sign = true; one.color = colour; return /is-logo is-sign"[^>]*background:(#[0-9a-f]{6})/.exec(rowsOf(drawn(list({ row })))[0])[1]; };
  for (const [colour, ground] of [['#2f8df4', '#1fa65a'], ['#f9c20b', '#8ecae6'], ['#1fa65a', '#2f8df4'], ['#ffffff', '#0b2545']]) assert.equal(box(colour, ground), colour);
  for (const colour of ['#1fa65a', '#21a45c']) assert.notEqual(box(colour, '#1fa65a'), colour, 'in the colour of the row itself it would be no box');
});

test('the name of who took the photo stands under the rows, whatever the frame of the list', () => {
  for (const frame of [undefined, { round: 2 }, { line: 0.5, colour: '#ffffff' }, { line: 0.5, colour: '#ffffff', round: 2 }]) for (const row of [undefined, Templates.readyRow('line', 'wide')]) for (const maxRows of [6, 12]) {
    const its = list({ row, maxRows, big: true, frame, behind: { picture: PHOTO } }), html = Render.moduleHTML(its, context()), lift = Number((/--credit-in:([\d.]+)cqw/.exec(html) || [0, 0])[1]);
    const sizes = Render.rowSizes(its, context(), row || {}, false), high = its.layout.h * 1080 / 1920, used = sizes.head + (sizes.line + sizes.gap) * maxRows;
    assert.ok(high - used >= 3000 / 1920 + lift - 0.01, JSON.stringify([frame, maxRows, high, used, lift])); assert.equal(lift > 0, !!frame);
  }
});

test('the colours stand where they were chosen: one row and the next, the titles, a column over every flight', () => {
  const row = Object.assign(Templates.readyRow('line', 'wide'), { ground: '#0b2545', ground2: '#8ecae6', headGround: '#000000', headInk: '#f9c20b' }); row.parts.find((part) => part.shows === 'city').column = '#1fa65a';
  const html = drawn(list({ row })), rows = rowsOf(html);
  assert.deepEqual(rows.map((one) => /background:(#[0-9a-f]{6})/.exec(one)[1]), ['#0b2545', '#8ecae6', '#0b2545', '#8ecae6', '#0b2545', '#8ecae6']);
  assert.match(html, /class="fx-cols" style="background:#000000;color:#f9c20b"/); assert.equal((html.match(/class="fx-col" style="inset-inline-start:/g) || []).length, 6); rows.forEach((one) => assert.match(one, /class="fx-col"[^>]*background:#1fa65a/));
  // every other row alone: the first ones are as they were
  const second = Object.assign(Templates.readyRow('line', 'wide'), { ground2: '#8ecae6' }), usual = rowsOf(drawn(list({ row: Templates.readyRow('line', 'wide') }))), now = rowsOf(drawn(list({ row: second })));
  [0, 2, 4].forEach((index) => assert.equal(now[index], usual[index])); [1, 3, 5].forEach((index) => assert.match(now[index], /^ style="background:#8ecae6/));
  // titles that could not be read there are white or dark
  const lost = Object.assign(Templates.readyRow('line', 'wide'), { headGround: '#f9c20b', headInk: '#ffffff' }), ink = /class="fx-cols" style="background:#f9c20b;color:(#[0-9a-f]{6})"/.exec(drawn(list({ row: lost })))[1]; assert.ok(contrast(rgb(ink), rgb('#f9c20b')) >= 4.5);
});

test('words are read on every colour of a row, of every other row and of a column; what is wrong with a flight is seen on each', () => {
  for (const ground of COLOURS) for (const how of ['ground', 'ground2', 'column']) for (const ink of ['#ffffff', '#f9c20b', '#000000']) {
    const row = Object.assign(Templates.readyRow('line', 'wide'), { ink }); if (how === 'column') row.parts.forEach((part) => { part.column = ground; }); else row[how] = ground;
    rowsOf(drawn(list({ row }))).forEach((one, index) => {
      if (how === 'ground2' && index % 2 === 0) return;
      const name = how + ' ' + ground + ' ' + ink + ' ' + FLIGHTS[index][4];
      for (const fact of ['city', 'flight', 'time', 'status']) {
        const cell = cellOf(one, fact), box = (/background:(#[0-9a-f]{6})/.exec(cell) || [])[1], colour = /;color:(#[0-9a-f]{6})/.exec(cell)[1];
        assert.ok(contrast(rgb(colour), rgb(box || ground)) >= 4.5, name + ': the ' + fact);
        if (fact !== 'status') { assert.equal(box, undefined); continue; }
        // late, cancelled, a final call: in their own colour, or in a box
        const wrong = ['Final call', 'Cancelled', 'Delayed'].includes(FLIGHTS[index][4]), own = ['#f9c20b', '#8a5a00', '#ff6b6e', '#b3202a'].concat(FLIGHTS[index][4] === 'Final call' ? ['#39d98f', '#0f7a45'] : []).includes(colour);
        assert.equal(!!box, wrong && !own, name); if (box) assert.ok(contrast(rgb(box), rgb(ground)) >= 1.25, name + ': the box is seen');
        // and as large as the others
        const sizes = rowsOf(drawn(list({ row }))).map((other) => /font-size:([\d.]+)cqw/.exec(cellOf(other, 'status'))[1]); assert.equal(new Set(sizes).size, 1);
      }
    });
  }
});

test('a box round the logo, the airline and the city: its colour, seen on the row, and room round the logo', () => {
  const row = Templates.readyRow('two', 'wide'); row.parts.forEach((part) => { if (['logo', 'airline', 'city'].includes(part.shows)) { part.sign = true; part.color = '#ffffff'; } });
  const one = rowsOf(drawn(list({ row })))[0], logo = /<span class="fx-part is-logo is-sign"[^>]*>/.exec(one)[0];
  assert.match(logo, /background:#ffffff/); assert.match(logo, /padding:0\.\d+cqw;/); for (const fact of ['airline', 'city']) { const cell = cellOf(one, fact); assert.match(cell, /is-sign/); assert.match(cell, /background:#ffffff/); assert.ok(contrast(rgb(/;color:(#[0-9a-f]{6})/.exec(cell)[1]), rgb('#ffffff')) >= 4.5); }
  // with no colour chosen it is the colour of the row, a little lighter, never white behind a logo
  delete row.parts.find((part) => part.shows === 'logo').color; const quiet = /is-logo is-sign"[^>]*background:(#[0-9a-f]{6})/.exec(rowsOf(drawn(list({ row })))[0])[1]; assert.ok(contrast(rgb(quiet), rgb('#0e2236')) < 2);
});

test('a picture behind a list: the page and the server take it, rows let it through only as far as a status is read on it, whatever the picture', () => {
  // (the flights of a check-in screen stand on the picture of that screen)
  for (const type of LISTS.filter((one) => one !== 'flight-assignment')) { assert.ok(Schema.BEHIND.types.includes(type)); assert.deepEqual(plain(Schema.behindOf(type, { behind: { picture: PHOTO } })), { picture: PHOTO, shade: 0, focus: 'c' }, 'as light as it is'); assert.deepEqual(plain(server.studioBehind({ picture: PHOTO, shade: 60, focus: 'n' }, type, 'Module 1')), { picture: PHOTO, shade: 60, focus: 'n' }); }
  assert.equal(Schema.behindOf('flight-table', { later: true, behind: { picture: PHOTO } }).shade, Schema.BEHIND_WORDS, 'the later flights are words on it');
  const dark = [6, 16, 31], share = (css) => { const m = /rgba\(6,16,31,([\d.]+)\)/.exec(css); assert.ok(m, css); return Number(m[1]); };
  for (const shade of [0, 30, 60, 72, 85, 90]) for (const white of [[255, 255, 255], [255, 255, 0], [0, 255, 255]]) {
    const under = over(white, dark, shade / 100), props = { behind: { picture: PHOTO, shade } };
    // its columns, in both sizes of letters, and a row of its own
    const whole = Render.moduleHTML(list(props), context()), grounds = ['--row', '--row-next'].map((name) => over(under, dark, share(new RegExp(name + ':([^;]+);').exec(whole)[1])));
    const rows = rowsOf(drawn(list(Object.assign({ row: Templates.readyRow('line', 'wide') }, props)))).map((one) => over(under, dark, share(/background:([^;]+);/.exec(one)[1])));
    for (const ground of grounds.concat(rows.slice(0, 2))) for (const ink of ['#ffffff', '#39d98f', '#f9c20b', '#ff6b6e', '#6cc7ff']) assert.ok(contrast(rgb(ink), ground) >= 4.5, [shade, white, ink, contrast(rgb(ink), ground)].join(' '));
  }
  // the words of such a row are in the colours of a dark one: white, and a status in its own
  rowsOf(drawn(list({ row: Templates.readyRow('line', 'wide'), behind: { picture: PHOTO } }))).forEach((one, index) => { assert.match(cellOf(one, 'city'), /;color:#ffffff;/); if (FLIGHTS[index][4] === 'Cancelled') assert.match(cellOf(one, 'status'), /;color:#ff6b6e;/); });
  // a row in a colour of staff is that colour, and the others let it through
  const own = rowsOf(drawn(list({ row: Object.assign(Templates.readyRow('line', 'wide'), { ground2: '#1fa65a' }), behind: { picture: PHOTO } }))); assert.match(own[0], /^ style="background:rgba/); assert.match(own[1], /^ style="background:#1fa65a/);
  assert.match(Render.moduleHTML(list({ behind: { picture: PHOTO } }), context()), /class="canvas-module has-behind has-credit"[^>]*logos\/cities/); assert.match(Render.moduleHTML(list({ behind: { picture: PHOTO } }), context()), /fx-photo-credit/);
  assert.match(Render.moduleHTML(list({ behind: { colour: '#1fa65a' } }), context()), /class="canvas-module has-behind"[^>]*background:#1fa65a;--row:#0e2236;--row-next:#12293f/);
  assert.doesNotMatch(Render.moduleHTML(list({}), context()), /has-behind|--row/, 'a list with nothing behind it is as it was');
  // the name of who took it has a line: the rows are a little lower, their letters too
  const size = (props) => Number(/--fx-row:([\d.]+)cqw/.exec(drawn(list(Object.assign({ big: true, maxRows: 12 }, props))))[1]); assert.ok(size({ behind: { picture: PHOTO } }) < size({})); assert.equal(size({ behind: { colour: '#1fa65a' } }), size({}));
});

// ═══ BY HAND ══════════════════════════════════════════════════════════════

const ON = (id) => '#studioCanvas .canvas-module[data-module-id="' + id + '"]';
async function at(s, template, id, arabic) {
  const p = s.studio, row = (words) => p.js(`[].map.call(document.querySelectorAll('${ON(id)} .fx-row:nth-child(2)>.fx-part,${ON(id)} .fx-row:nth-child(2)>span:not(.fx-part),${ON(id)} .fx-row:nth-child(2)>.fx-logo'),function(n){var r=n.getBoundingClientRect(),w=n.querySelector('[data-fit]')||n;return [${words ? 'n.innerText.trim(),' : ''}Math.round(r.left*10)/10,Math.round(r.width*10)/10,Math.round(parseFloat(getComputedStyle(w).fontSize)*10)/10];})`);
  const act = (what, of) => p.click('#easyPanel [data-row-do="' + what + '"]' + (of ? '[data-row-of="' + of + '"]' : '')), on = (name) => p.click('#easyPanel [data-onoff="' + name + '"]'), colour = (name, value) => p.click('#easyPanel [data-swatch="' + name + '"][data-colour="' + value + '"]');
  const kept = async (ready) => (await p.doc((doc) => { const one = doc.modules.find((m) => m.id === id); return !!one && ready(one.props); })).modules.find((m) => m.id === id).props, toast = () => p.js(`document.querySelector('#studioToast').textContent`);
  const few = async (number) => { const now = () => p.js(`Number(document.querySelector('#easyPanel .easy-count output').textContent)`); for (let at = await now(); at !== number; at = await now()) await p.click('#easyPanel [data-rows="' + (at < number ? 1 : -1) + '"]'); await kept((props) => Number(props.maxRows) === number); };
  await p.goto('/studio/?ap=YQM'); await p.start(); if (arabic) assert.equal(await p.js(`(function(){window.BoardStrings.resolveLangs=function(){return {langs:['ar','en']};};return window.BoardStrings.resolveLangs({}).langs[0];})()`), 'ar'); await p.click('[data-template="' + template + '"]'); await p.editor(); await p.click(ON(id));
  return { p, row, act, on, colour, kept, toast, few };
}

test('by hand: a row opens as the list stands, wide, tall, small letters and from right to left', { timeout: 240000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const LIST = 'list-flights', { p, row, act, on, kept, few } = await at(s, 'flight-list', LIST);
  const titles = () => p.js(`(function(){var c=getComputedStyle(document.querySelector('${ON(LIST)} .fx-cols')),t=getComputedStyle(document.querySelector('${ON(LIST)} .fx-cols [data-fit]'));return c.backgroundColor+' '+t.color})()`), space = () => p.js(`(function(){var r=document.querySelectorAll('${ON(LIST)} .fx-row'),l=document.querySelector('${ON(LIST)}').getBoundingClientRect();return (r[1].getBoundingClientRect().top-r[0].getBoundingClientRect().bottom)/l.height*100})()`);
  const same = async (name) => {
    await s.sleep(250); const was = await row(), head = await titles(), gap = await space(); await act('open'); await kept((props) => !!props.row); await s.sleep(250); const now = await row();
    assert.equal(await titles(), head, name + ': the titles in their colours'); assert.ok(Math.abs(await space() - gap) < 0.6, name + ': the rows as close ' + gap + ' ' + await space());
    assert.equal(now.length, was.length, name); was.forEach((cell, index) => { assert.ok(Math.abs(cell[0] - now[index][0]) < 2.5 && Math.abs(cell[1] - now[index][1]) < 4, name + ' ' + index + ': ' + JSON.stringify([cell, now[index]])); if (index) assert.ok(now[index][2] > cell[2] - 0.2 && now[index][2] < 1.15 * cell[2], name + ' letters: ' + JSON.stringify([cell, now[index]])); });
    // (the name of an airline is as small as its column asks)
    const sizes = (cells) => new Set(cells.slice(2).map((cell) => cell[2])).size; assert.ok(sizes(now) <= sizes(was), name + ': letters of one size stay so ' + JSON.stringify([was, now]));
    await act('usual'); await kept((props) => !props.row);
  };
  await same('wide'); await on('big'); await same('small letters'); await few(3); await same('small letters, three flights'); await on('big'); await same('three flights'); await few(6);
  await p.click('#easyPanel [data-easy="up"]'); await p.click('#easyPanel [data-choice="shape"][data-value="tall"]'); await s.sleep(300); await p.click(ON(LIST)); await same('tall'); await few(3); await same('tall, three flights'); await on('big'); await same('tall, three flights, small letters');
  assert.deepEqual(s.errors, []);
});

test('by hand: from right to left too a row opens as the list stands', { timeout: 240000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const LIST = 'list-flights', { p, row, act, kept } = await at(s, 'flight-list', LIST, true);
  await p.click('.easy-under-picture [data-choice="turn"][data-value="ar"]'); await p.until('Arabic', `document.querySelector('#studioCanvas').dataset.direction==='rtl'`); await s.sleep(300);
  const was = await row(); assert.ok(was[0][0] > was[was.length - 1][0], 'the logo at the right'); await act('open'); const first = (await kept((props) => !!props.row)).row.parts.find((part) => part.shows === 'logo'); assert.ok(first.x < 5, 'and first in the row all the same'); await s.sleep(300);
  (await row()).forEach((cell, index) => assert.ok(Math.abs(cell[0] - was[index][0]) < 2.5, JSON.stringify([cell, was[index]]))); assert.deepEqual(s.errors, []);
});

test('by hand: every other row, the titles, a column, a box round the logo; one thing less, one more; back with Undo, and so on a TV', { timeout: 240000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const LIST = 'list-flights', { p, act, on, colour, kept, toast } = await at(s, 'flight-list', LIST), find = (props, fact) => props.row.parts.find((part) => part.shows === fact);
  await act('open'); await on('row-ground2'); assert.equal((await kept((props) => !!(props.row || {}).ground2)).row.ground2, '#2f8df4'); await colour('row-ground2', '#1fa65a'); await colour('row-ground', '#0b2545');
  await p.js(`document.querySelector('#easyPanel details[data-fold="row-heads"]').open=true`); await colour('row-headGround', '#000000'); await colour('row-headInk', '#f9c20b');
  let props = await kept((one) => (one.row || {}).headInk === '#f9c20b'); assert.deepEqual([props.row.ground, props.row.ground2, props.row.headGround], ['#0b2545', '#1fa65a', '#000000']);
  // a column: from any of its things, and off again
  await act('pick', 'city'); await on('row-column'); await colour('row-column', '#f9c20b'); props = await kept((one) => (find(one, 'city') || {}).column === '#f9c20b'); assert.equal(await p.js(`document.querySelectorAll('${ON(LIST)} .fx-col').length`), 6);
  await on('row-column'); await kept((one) => !find(one, 'city').column); await p.click('#easyUndo'); await kept((one) => find(one, 'city').column === '#f9c20b');
  await p.click('.cm-row-part[data-row-part="logo"]'); await on('row-sign'); await colour('row-color', '#ffffff'); await kept((one) => find(one, 'logo').color === '#ffffff' && find(one, 'logo').sign);
  // one thing less: the others take its room. One more: it has a place, and they came closer
  const before = (await kept(() => true)).row; await p.click('.cm-row-part[data-row-part="gate"]'); await act('off'); props = await kept((one) => !find(one, 'gate')); assert.match(await toast(), /took its room/); assert.ok(find(props, 'city').w > before.parts.find((part) => part.shows === 'city').w);
  await act('add', 'gate'); props = await kept((one) => !!find(one, 'gate')); assert.match(await toast(), /closer together/); assert.ok(!meets(props.row.parts)); await act('up');
  // the same colour, all of them, on the TV
  await act('close'); await p.saved(); await p.click('#easyPutOn'); await p.click('[data-tv-code="HALL22"]'); await p.click('#easyDialog .easy-go'); await p.title('Done'); await p.click('#easyDialog button');
  const tv = await s.tv('HALL22', '10:00:00'); await tv.until('the rows', `document.querySelectorAll('.fx-table.is-own .fx-row .fx-part').length>6`); const seen = await tv.js(`(function(){var c=function(n){return getComputedStyle(n).backgroundColor;},t=document.querySelector('.fx-table.is-own');return [c(t.querySelector('.fx-cols')),c(t.querySelector('.fx-row')),c(t.querySelector('.fx-col')),c(t.querySelector('.fx-part.is-logo'))];})()`);
  assert.deepEqual(seen, ['rgb(0, 0, 0)', 'rgb(11, 37, 69)', 'rgb(249, 194, 11)', 'rgb(255, 255, 255)']);
  // the usual colours again: what was laid out stays
  const plainly = () => p.js(`!!document.querySelector('#easyPanel [data-row-do="plain"]')`);
  await act('open'); await act('plain'); props = await kept((one) => one.row.headGround === Schema.ROW_TITLES.headGround); assert.ok(find(props, 'logo').sign); assert.deepEqual(plain(Schema.ROW_COLOURS.map((key) => props.row[key] || '')), ['', '', '', Schema.ROW_TITLES.headGround, Schema.ROW_TITLES.headInk]); assert.ok(props.row.parts.every((part) => !part.color && !part.column)); assert.equal(await plainly(), false, 'there is nothing to take back');
  // one column alone is a colour too; a ready row keeps the colours of the whole row, and who of it
  await act('pick', 'city'); await on('row-column'); await act('up'); assert.equal(await plainly(), true); await colour('row-ground', '#1fa65a'); await on('row-caps'); await act('ready', 'two'); props = await kept((one) => one.row.ground === '#1fa65a' && find(one, 'airline')); assert.equal(props.row.caps, false); assert.equal(props.row.headInk, Schema.ROW_TITLES.headInk);
  // the colour of a column goes to what is left in it when its thing is taken off; and off on one is off on the others
  await act('pick', 'airline'); await on('row-column'); await kept((one) => !!find(one, 'airline').column); await act('off'); props = await kept((one) => !find(one, 'airline')); assert.equal(props.row.parts.filter((part) => part.column).length, 1); assert.ok(Schema.rowColumns(props.row).find((column) => column.colour).shows.includes('city'));
  // where things stand over each other it comes back into the place that is free, and nobody moves for it
  const others = (one) => plain(one.row.parts.filter((part) => part.shows !== 'airline').map((part) => [part.shows, part.x, part.y, part.w])), stood = others(props); await act('add', 'airline'); props = await kept((one) => !!find(one, 'airline')); assert.deepEqual(others(props), stood); await act('off'); await kept((one) => !find(one, 'airline'));
  await act('pick', 'flight'); await on('row-column'); await kept((one) => !one.row.parts.some((part) => part.column)); assert.deepEqual(s.errors, []);
});

test('by hand: what is added to a row of one line stands beside the others, in its place, and takes no title from them', { timeout: 240000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const BAGS = 'bags-flights', { p, act, on, kept } = await at(s, 'baggage', BAGS), heads = () => p.js(`[].map.call(document.querySelectorAll('${ON(BAGS)} .fx-cols [data-fit]'),function(n){return n.textContent})`);
  await act('open'); await kept((props) => !!props.row); const was = await heads(); let row;
  for (const fact of ['time', 'gate', 'airline']) { await act('add', fact); row = (await kept((props) => !!(props.row || { parts: [] }).parts.find((part) => part.shows === fact))).row; await act('up'); assert.ok(Templates.rowIsLine(row), fact + ': ' + JSON.stringify(row.parts)); assert.ok(!meets(row.parts)); }
  const now = await heads(); was.forEach((word) => assert.ok(now.includes(word), word + ' in ' + now.join(' '))); const belt = row.parts.find((part) => part.shows === 'gate');
  // (v24335: the title of the narrow column of the belt would be cut even at its smallest, and made all of them small: it
  // is left out, the others are whole, and it is there as soon as its column has the room)
  assert.ok(belt.w < 7); assert.equal(now.length, was.length + 2); assert.ok(!now.some((word) => /carousel/i.test(word)), now.join(' '));
  assert.deepEqual(await p.js(`[].filter.call(document.querySelectorAll('${ON(BAGS)} .fx-cols [data-fit]'),function(n){return n.scrollWidth-n.clientWidth>1;}).map(function(n){return n.textContent;})`), []);
  const order = row.parts.slice().sort((a, b) => a.x - b.x).map((part) => part.shows); assert.deepEqual(order, plain(Schema.ROW_FACTS).filter((fact) => order.includes(fact)));
  // a flight list with small letters: taken off and added again it stands where it stood
  const LIST = 'list-flights', list = await at(s, 'flight-list', LIST); await list.on('big'); await list.act('open'); const first = (await list.kept((props) => !!props.row)).row.parts.find((part) => part.shows === 'airline'); assert.ok(first);
  await list.act('pick', 'airline'); await list.act('off'); await list.kept((props) => !props.row.parts.some((part) => part.shows === 'airline')); await list.act('add', 'airline'); const back = (await list.kept((props) => props.row.parts.some((part) => part.shows === 'airline'))).row; assert.ok(Templates.rowIsLine(back)); assert.equal(back.parts.find((part) => part.shows === 'airline').h, back.parts.find((part) => part.shows === 'city').h);
  assert.deepEqual(s.errors, []);
});

test('by hand: a picture behind a list, a colour, and nothing again; on a TV it is seen between the rows and no row is cut', { timeout: 240000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const LIST = 'list-flights', { p, kept, few } = await at(s, 'flight-list', LIST), choose = (value) => p.click('#easyPanel [data-choice="surface"][data-value="' + value + '"]'), code = /([A-Z]{3})\.jpg/.exec(PHOTO)[1];
  const look = (page, root) => page.js(`(function(){var n=document.querySelector('${root}'),r=n.getBoundingClientRect(),rows=[].slice.call(n.querySelectorAll('.fx-row')),last=rows[rows.length-1].getBoundingClientRect(),c=n.querySelector('.fx-photo-credit').getBoundingClientRect();return {image:getComputedStyle(n).backgroundImage.indexOf('${code}')!==-1,row:getComputedStyle(rows[0]).backgroundColor,between:rows[1].getBoundingClientRect().top-rows[0].getBoundingClientRect().bottom,inside:last.bottom<=r.bottom+0.5,clear:c.top>=last.bottom-1.5,cut:rows.some(function(x){return x.scrollHeight>x.clientHeight+1;})};})()`);
  const good = (its, name) => { assert.deepEqual([its.image, its.inside, its.clear, its.cut], [true, true, true, false], name + JSON.stringify(its)); assert.ok(its.between > 1, name); assert.match(its.row, /^rgba\(6, 16, 31, 0\.6/, name); };
  await choose('picture'); await p.until('the pictures', `document.querySelectorAll('[data-pick-src]').length>0`); await p.type('#pickerSearch', SHARED.FIDS_SHARED_CITY[code]); await p.until('found', `!!document.querySelector('[data-pick-src="${PHOTO}"]')`); await p.click('[data-pick-src="' + PHOTO + '"]');
  const its = (await kept((props) => !!props.behind)).behind; assert.equal(its.picture, PHOTO); assert.equal(its.shade || 0, 0); await p.click('#easyPanel [data-choice="shade"][data-value="60"]'); await kept((props) => props.behind.shade === 60);
  await s.sleep(300); good(await look(p, ON(LIST)), 'large letters'); await p.click('#easyPanel [data-onoff="big"]'); await kept((props) => !props.big); await s.sleep(300); good(await look(p, ON(LIST)), 'small letters');
  await p.click('#easyPanel [data-row-do="open"]'); await kept((props) => !!props.row); await p.click('#easyPanel [data-choice="row-gap"][data-value="wide"]'); await kept((props) => props.row.gap === 'wide'); await p.click('#easyPanel [data-row-do="close"]');
  await p.saved(); await p.click('#easyPutOn'); await p.click('[data-tv-code="HALL22"]'); await p.click('#easyDialog .easy-go'); await p.title('Done'); await p.click('#easyDialog button');
  const tv = await s.tv('HALL22', '10:00:00'); await tv.until('the rows', `document.querySelectorAll('.has-behind .fx-row .fx-part').length>6`); await s.sleep(300); good(await look(tv, '.has-behind'), 'a row of its own, on a TV');
  // with a frame and as many flights as it holds the name still stands under the last one
  await p.js(`document.querySelector('#easyPanel details[data-fold="frame"]').open=true`); for (const [name, value] of [['frame-round', '2'], ['frame-line', '0.5']]) await p.click('#easyPanel [data-choice="' + name + '"][data-value="' + value + '"]');
  await few(12); await s.sleep(300); const framed = await look(p, ON(LIST)); assert.deepEqual([framed.inside, framed.clear, framed.cut], [true, true, false], JSON.stringify(framed));
  await choose('colour'); assert.ok((await kept((props) => !!(props.behind || {}).colour)).behind.colour); await choose('none'); await kept((props) => !props.behind); assert.equal(await p.js(`document.querySelectorAll('.has-behind').length`), 0);
  // small letters have no room between the rows of their own: opened with a colour behind them, the rows keep theirs, and where they touch the panel says so
  const lines = () => p.js(`document.querySelector('#easyPanel').innerText`), between = async () => { await s.sleep(250); return p.js(`(function(){var r=document.querySelectorAll('${ON(LIST)} .fx-row');return r[1].getBoundingClientRect().top-r[0].getBoundingClientRect().bottom})()`); };
  await p.click('#easyPanel [data-row-do="open"]'); await p.click('#easyPanel [data-row-do="usual"]'); await kept((props) => !props.row); await few(5); await choose('colour'); await kept((props) => !!(props.behind || {}).colour);
  await p.click('#easyPanel [data-row-do="open"]'); assert.equal((await kept((props) => !!props.row)).row.gap, undefined); assert.ok(await between() > 0.5); await p.click('#easyPanel [data-row-do="close"]'); assert.match(await lines(), /It is seen between the rows/);
  await p.click('#easyPanel [data-row-do="open"]'); await p.click('#easyPanel [data-choice="row-gap"][data-value="none"]'); await kept((props) => props.row.gap === 'none'); await p.click('#easyPanel [data-row-do="close"]'); assert.match(await lines(), /The rows touch/);
  assert.deepEqual(s.errors, []);
});
