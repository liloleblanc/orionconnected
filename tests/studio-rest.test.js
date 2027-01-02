// ═════════════════════════════════════════════════════════════════════════
// EVERYTHING COMES APART (v24331): what only a gate shows, each step of a flight,
// the card of its aeroplane, the lists and the steps of check-in, in single
// things: js/studio-apart.js (the recipes), js/studio-schema.js (only, step,
// stand, joins), js/studio-render.js (one thing by itself), js/studio.js.
//
//   the rules    the page and the server know the same things; every kind of part
//                comes apart, or is one thing and is named here
//   on a TV      one thing says its one thing; a sign or a title alone never
//                stands for a final call; a line goes with its steps; the number
//                of a page goes with its list
//   the picture  each of them, whole and apart, one level and two: nothing moves,
//                no letter and no colour changes, and at every other moment of a
//                flight all that was said is said
//   by hand      a list is taken apart, turned round, undone, and is on a TV
//
// Nothing leaves this process. The ones that draw are skipped with no Chrome.
// ═════════════════════════════════════════════════════════════════════════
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
const Templates = require('../fids-current/js/studio-templates.js');
const Data = require('../fids-current/js/studio-data.js');
const Apart = require('../fids-current/js/studio-apart.js');

const plain = (value) => JSON.parse(JSON.stringify(value));
const AIR = { id: 'yqm', iata: 'YQM', name: 'Greater Moncton', timezone: 'America/Moncton', siteHost: 'yqm.orionconnected.com' };
const NOW = Data.exampleNow('America/Moncton');
const rowsAt = (moment) => Data.exampleMoment('YQM', moment).map((f) => Data.withFacts([f.flight, f.city + (f.airport ? ' (' + f.airport + ')' : ''), f.gate || '—', f.time, f.status], f, Data.exampleComing('YQM', f)));
const MOVED = [{ flight: 'PD 2370', city: 'Ottawa', to: '6' }];
const context = (more) => Object.assign({ family: 'gids', airport: AIR, language: 'en', languages: ['en'], direction: 'ltr', strictWords: true, nowMs: NOW, flightNowMs: NOW, screenShape: { width: 1920, height: 1080 }, screenGround: { background: '#0b2545' }, screenParts: [],
  gate: '4', rows: { departures: rowsAt('waiting'), arrivals: [] }, clock: { time: '10:10am', time24: '10:10', date: 'Friday, January 1', minutes: 610 } }, more);
const part = (props, more) => Object.assign({ id: 'piece', type: 'flight-piece', enabled: true, order: 1, props, layout: { x: 5, y: 5, w: 40, h: 40 } }, more);
const words = (html) => html.replace(/>/g, '>\n').split('\n').filter((line) => line && line[0] !== '<').map((line) => line.split('<')[0].trim()).filter(Boolean).join(' ');
const at = (moment, props, more) => words(Render.moduleHTML(part(props), context(Object.assign({ rows: { departures: rowsAt(moment), arrivals: [] } }, more))));

// ═══ THE RULES ════════════════════════════════════════════════════════════

const SERVER = (() => {
  const from = WORKER.indexOf('const STUDIO_GATE_FACTS ='), end = '__name(studioLayout, "studioLayout");', to = WORKER.indexOf(end);
  assert.ok(from > 0 && to > from, 'the worker has the rules');
  const line = (name) => new RegExp('\\n(?:const|var) ' + name + ' = [^\\n]+').exec(WORKER)[0], fonts = /\nconst BULK_FONT_KEYS = new Set\(\[[\s\S]*?\]\);/.exec(WORKER)[0];
  return vm.runInNewContext('(function(){function __name(f){return f;}' + fonts + line('R2_PUBLIC_BASE') + line('STUDIO_COUNTERS_MAX') + '\nvar STUDIO_WORD_PROPS={text:["text"],advertisement:["headline","body"]};function studioWords(v){return v;}\n' +
    line('STUDIO_HEAD_FACTS') + '\n' + WORKER.slice(from, to) + 'return {props:studioProps,layout:studioLayout,rules:STUDIO_PROP_RULES};})()');
})();

test('the page and the server know the same things, and the server keeps them', () => {
  const rules = SERVER.rules, keeps = (type, props) => plain(SERVER.props(props, type, 'Module 1', 'gids'));
  assert.deepEqual(plain(rules.only.one), [''].concat(Schema.PIECE_ONLY));
  assert.deepEqual([plain(rules.step.one), plain(rules.stand.one)], [plain(Schema.FLIGHT_STEPS), plain(Schema.STANDS)]);
  // a line joins two steps, the one before the other
  const pairs = []; Schema.FLIGHT_STEPS.forEach((one, i) => Schema.FLIGHT_STEPS.slice(i + 1).forEach((next) => pairs.push(one + ' ' + next)));
  assert.deepEqual(plain(rules.joins.one).sort(), pairs.sort());
  const all = { shows: 'steps', step: 'boarding', only: 'value', stand: 'over' }; assert.deepEqual(keeps('flight-piece', all), all);
  assert.deepEqual(keeps('box', { fill: '#ffffff99', joins: 'boarding closes' }), { fill: '#ffffff99', joins: 'boarding closes' });
  assert.deepEqual(plain(SERVER.props({ fillFrom: Schema.CARD_COLOUR }, 'box', 'Module 1', 'checkin')), { fillFrom: 'card' });
  assert.deepEqual(keeps('text', { lean: true }), { lean: true }); assert.deepEqual(keeps('clock', { lean: true }), {});
  for (const wrong of [{ step: 'landing' }, { stand: 'under' }, { joins: 'closes boarding' }, { only: 'half' }]) assert.throws(() => keeps('flight-piece', Object.assign({ shows: 'steps' }, wrong)));
  const row = Object.assign(plain(Templates.readyRow('line', 'wide')), { heads: 'apart' });
  assert.deepEqual([keeps('flight-table', { row }).row.heads, Schema.rowOf('flight-table', row).heads], ['apart', 'apart']);
  for (const type of ['text', 'box', 'clock', 'flight-piece']) assert.equal(plain(SERVER.layout({ x: 5, y: 5, w: 0, h: 0 }, type)).h, Schema.leastSide(type), type);
});

// What is one thing already, each by what it is. Everything else comes apart.
// (v24332: the parts of older designs, which can no longer be added, too)
const ONE_THING = ['box', 'logo', 'image', 'city-photo', 'earth-map', 'counter-status', 'flight-assignment'];

test('every kind of part comes apart, or is one thing and is named here', () => {
  const kinds = new Set(Object.values(Schema.MODULE_REGISTRY).flat().concat(Schema.BUILDING_BLOCKS).map((one) => one.type).concat(Object.values(Schema.OPEN_PARTS).flat()));
  const recipes = [...new Set([.../\n  const RECIPES = \{\n([\s\S]*?)\n  \};/.exec(read('fids-current/js/studio-apart.js'))[1].matchAll(/^    '?([a-z-]+)'?: function \(/gm), .../\n  const READY = \{\n([\s\S]*?)\n  \};/.exec(read('fids-current/js/studio-apart.js'))[1].matchAll(/^    '?([a-z-]+)'?: function \(/gm)].map((one) => one[1]))];
  assert.ok(recipes.length >= 9, recipes.join(' '));
  assert.deepEqual([...kinds].filter((type) => recipes.indexOf(type) === -1 && ONE_THING.indexOf(type) === -1), [], 'a new kind of part needs a recipe');
  assert.deepEqual(ONE_THING.filter((type) => !kinds.has(type) || recipes.indexOf(type) !== -1), [], 'and no name here is one of the past');
  for (const type of ONE_THING) assert.equal(Apart.can({ type, props: {} }, 'gids', null), false, type);
  for (const shows of Schema.FLIGHT_FACTS.filter((one) => ['logo', 'airline', 'flight', 'city'].indexOf(one) === -1)) {
    const family = shows === 'belt' ? 'bids' : 'gids', can = Apart.can({ type: 'flight-piece', props: { shows, showLabel: true } }, family, null);
    assert.equal(can, true, shows);
  }
  // each step of a flight, and no further than that
  for (const step of Schema.FLIGHT_STEPS) assert.deepEqual([Apart.can(part({ shows: 'steps', step }), 'gids', null), Apart.can(part({ shows: 'steps', step, only: 'value' }), 'gids', null)], [true, false], step);
});

// ═══ ON A TV ══════════════════════════════════════════════════════════════

test('one thing of a gate part says its one thing', () => {
  const todo = (moment, only) => at(moment, { shows: 'todo', only });
  assert.deepEqual(['icon', 'value'].map((only) => todo('waiting', only)), ['', Render.wordsIn && at('waiting', { shows: 'todo' })]);
  assert.match(todo('waiting', 'value'), /^Please remain seated/); assert.match(todo('final', 'value'), /^Final call /); assert.match(todo('closed', 'value'), /^Gate closed Please see an agent/);
  assert.match(Render.moduleHTML(part({ shows: 'todo', only: 'icon' }), context()), /fx-symbol/);
  const step = (only, name) => at('waiting', { shows: 'steps', step: name || 'boarding', only });
  assert.deepEqual([step('icon'), step('title'), step('value'), step('light')], ['', 'Boarding', '10:35am', '']);
  assert.deepEqual([step('title', 'closes'), step('value', 'closes'), step('title', 'departure'), step('value', 'departure')], ['Gate closes', '10:45am', 'Departure', '11:00am']);
  // the whole step by itself: its name and its time
  assert.match(at('waiting', { shows: 'steps', step: 'boarding' }), /Boarding.*10:35am/);
  // the light is there while the flight is at that step, and only then (and not for
  // the only step there is, as of a cancelled flight)
  const light = (moment, name) => /fx-piece-light/.test(Render.moduleHTML(part({ shows: 'steps', step: name, only: 'light' }), context({ rows: { departures: rowsAt(moment), arrivals: [] } })));
  assert.deepEqual([light('waiting', 'boarding'), light('boarding', 'boarding'), light('boarding', 'closes'), light('waiting', 'aircraft'), light('cancelled', 'departure')], [false, true, false, true, false]);
  const plane = (only) => at('waiting', { shows: 'aircraft', only });
  assert.deepEqual([plane('icon'), plane('title'), plane('value')], ['', 'Your Aircraft', 'Embraer E175']); assert.match(plane('under'), /Montréal/);
});

test('a sign or a title alone never stands for a final call, a gate change or a cancelled flight', () => {
  const now = (moment) => ({ rows: { departures: rowsAt(moment), arrivals: [] }, gateMoves: moment === 'moved' ? MOVED : [] });
  const band = (moment, modules) => {
    const doc = Schema.newDocument({ airport: AIR, family: 'gids', blank: true, fromEmpty: true, id: 'gate', name: 'Gate' }); doc.modules = modules;
    const html = Render.canvasHTML(Schema.normalizeDocument(doc), context(now(moment))); return (/cm-always is-(\w+)/.exec(html) || [])[1] || '';
  };
  const one = (props) => [part(props, { layout: { x: 10, y: 10, w: 60, h: 50 } })];
  for (const name of ['final', 'cancelled', 'moved']) {
    const moment = name, alone = band(moment, [part({ shows: 'flight' })]); assert.ok(alone, name + ': said with nothing that says it');
    for (const props of [{ shows: 'todo', only: 'icon' }, { shows: 'steps', step: 'boarding', only: 'title' }, { shows: 'steps', step: 'aircraft' }, { shows: 'aircraft', only: 'title' }]) assert.equal(band(moment, one(props)), alone, name + ' ' + JSON.stringify(props));
    assert.equal(band(moment, []), alone, name + ': with every piece deleted');
  }
  for (const moment of ['final', 'cancelled', 'moved']) assert.equal(band(moment, one({ shows: 'todo', only: 'value' })), '', moment + ': the words say it');
});

test('a line between two steps is there while both are', () => {
  const html = (moment, joins) => { const doc = Schema.newDocument({ airport: AIR, family: 'gids', blank: true, fromEmpty: true, id: 'gate', name: 'Gate' }); doc.modules = [part({ fill: '#ffffff99', joins }, { type: 'box', layout: { x: 10, y: 10, w: 0.2, h: 5 } })]; return /data-module-id="piece"/.test(Render.canvasHTML(Schema.normalizeDocument(doc), context({ rows: { departures: rowsAt(moment), arrivals: [] } }))); };
  assert.deepEqual([html('waiting', 'boarding closes'), html('waiting', 'closes departure')], [true, true]);
  // (at a final call the time the gate closes is said elsewhere: no step, no line)
  assert.deepEqual([html('final', 'boarding closes'), html('final', 'closes departure')], [false, false]);
});

test('the number of a page goes with the list beside it, and is not there while that has one page', () => {
  const flights = Data.PREVIEW_FLIGHTS.departures.map((f) => Data.withFacts([f.flight, f.city, f.gate || '—', f.time, f.status], f, []));
  const screen = (count, more) => {
    const doc = Schema.newDocument({ airport: AIR, family: 'fids', blank: true, fromEmpty: true, id: 'list', name: 'List' });
    doc.modules = [{ id: 'list', type: 'flight-table', enabled: true, order: 0, props: { maxRows: 3 }, layout: { x: 2, y: 20, w: 96, h: 60 } }, part({ text: { en: '{list.page}', fr: '{list.page}' }, behind: { colour: '#f9c20b' }, lean: true }, { type: 'text', layout: { x: 85, y: 14, w: 10, h: 5 } })];
    return Render.canvasHTML(Schema.normalizeDocument(doc), context(Object.assign({ family: 'fids', rows: { departures: flights.slice(0, count), arrivals: [] } }, more)));
  };
  const own = (html) => (html.split('data-module-id="piece"')[1] || '').split('data-module-id=')[0];
  assert.match(words(own(screen(6))), /^"?.*[12] \/ 2$/); assert.match(screen(6), /is-leaned/); assert.match(screen(6), /--ground:#f9c20b/);
  assert.equal(own(screen(3)), '', 'neither its number nor what is behind it');
  const hint = own(screen(3, { editing: true, pieceNames: { 'list-page': 'Page number' } })); assert.match(hint, /Page number/, 'in the editor its place is seen');
  // (the editor holds the first page while the row is laid out on it)
  assert.match(words(own(screen(6, { heldList: 'list', flightNowMs: NOW + 9000, nowMs: NOW + 9000 }))), /1 \/ 2$/);
});

test('with two lists each number of a page is that of the list nearest to it', () => {
  const flights = Data.PREVIEW_FLIGHTS.departures.slice(0, 9).map((f) => Data.withFacts([f.flight, f.city, f.gate || '—', f.time, f.status], f, []));
  const list = (id, x, maxRows) => ({ id, type: 'flight-table', enabled: true, order: 0, props: { maxRows }, layout: { x, y: 20, w: 46, h: 60 } }), page = (id, x) => part({ text: { en: '{list.page}', fr: '{list.page}' } }, { id, type: 'text', layout: { x, y: 14, w: 10, h: 5 } });
  const doc = Schema.newDocument({ airport: AIR, family: 'fids', blank: true, fromEmpty: true, id: 'list', name: 'List' }); doc.modules = [list('left', 2, 5), list('right', 52, 3), page('one', 38), page('two', 88)];
  const html = Render.canvasHTML(Schema.normalizeDocument(doc), context({ family: 'fids', rows: { departures: flights, arrivals: [] } })), own = (id) => words((html.split('data-module-id="' + id + '"')[1] || '').split('data-module-id=')[0]);
  assert.match(own('one'), /\/ 2$/); assert.match(own('two'), /\/ 3$/);
});

test('a final call in a row laid out by staff has the colour it has in every list, and is yellow in a box and where green is not read', () => {
  const flight = Data.exampleMoment('YQM', 'final')[0], one = Data.withFacts([flight.flight, flight.city, flight.gate, flight.time, flight.status], flight, []);
  const tint = (ground, sign) => { const row = plain(Templates.readyRow('line', 'wide', [])); row.ground = ground; row.parts.forEach((it) => { if (it.shows === 'status') it.sign = sign === true; }); const doc = Schema.newDocument({ airport: AIR, family: 'fids', blank: true, fromEmpty: true, id: 'list', name: 'List' }); doc.modules = [{ id: 'list', type: 'flight-table', enabled: true, order: 0, props: { maxRows: 3, row }, layout: { x: 2, y: 20, w: 96, h: 60 } }];
    const html = Render.canvasHTML(Schema.normalizeDocument(doc), context({ family: 'fids', rows: { departures: [one], arrivals: [] } })); assert.match(html, /Final call/); const style = /data-part="status" style="([^"]*)"/.exec(html)[1], box = /background:(#\w{6})/.exec(style), ink = /;color:(#\w{6})/.exec(style)[1], [r, g] = [1, 3].map((at) => parseInt((box ? box[1] : ink).slice(at, at + 2), 16)); return (r > g ? 'yellow' : 'green') + (box ? ' box' : ''); };
  assert.deepEqual([tint('#0b2545'), tint('#0b2545', true), tint('#34a873')], ['green', 'yellow box', 'yellow box']);
});

test('beside the words of What to do now a step keeps its own name; beside its sign alone it says what is on', () => {
  const step = (only) => words(Render.moduleHTML(part({ shows: 'steps', step: 'boarding' }), context({ rows: { departures: rowsAt('boarding'), arrivals: [] }, screenParts: only === null ? [] : [part(Object.assign({ shows: 'todo' }, only ? { only } : {}), { id: 'todo' })] })));
  const alone = step(null), beside = step(''); assert.notEqual(alone, beside);
  assert.deepEqual([step('icon'), step('under'), step('value')], [alone, alone, beside]);
});

test('words of staff on a box of theirs keep their colour on a screen in the colour of the airline', () => {
  const ink = (code, fill, color, more) => {
    const doc = Schema.newDocument({ airport: AIR, family: 'gids', blank: true, fromEmpty: true, id: 'gate', name: 'Gate' }), rows = rowsAt('waiting'); rows[0][0] = code + ' 7995'; doc.canvas.backgroundFrom = Schema.AIRLINE_COLOUR;
    doc.modules = [{ id: 'box', type: 'box', enabled: true, order: 1, props: { fill }, layout: { x: 10, y: 10, w: 50, h: 30 } }, { id: 'words', type: 'text', enabled: true, order: 2, props: { text: { en: 'Hello' }, color }, layout: Object.assign({ x: 15, y: 15, w: 40, h: 20 }, more) }];
    return /fx-text"[^>]*?[; ]color:(#\w+)/.exec(Render.canvasHTML(Schema.normalizeDocument(doc), context({ rows: { departures: rows, arrivals: [] } })).split('data-module-id="words"')[1])[1];
  };
  // (white words on a white box were nothing at all)
  for (const code of ['TR', 'AC', 'WS']) for (const [fill, color] of [['#0b2545', '#ffffff'], ['#ffffff', '#0b2545'], ['#f9c20b', '#0b2545']]) assert.equal(ink(code, fill, color), color, code + ' ' + fill);
  // (beside it they stand on that colour: there they are read)
  assert.deepEqual([ink('TR', '#0b2545', '#ffffff', { y: 60 }), ink('AC', '#ffffff', '#0b2545', { y: 60 })], ['#0b2545', '#ffffff']);
});

// a list whose titles are parts of their own, as Take it apart leaves it
function partedList(shape, more) {
  const doc = Schema.newDocument({ airport: AIR, family: 'fids', blank: true, fromEmpty: true, id: 'list', name: 'List' }), made = Templates.make(Templates.find('flight-list').screens[0], shape, () => ({ en: 'Welcome', fr: 'Bienvenue' })), list = made.modules.find((one) => one.id === 'list-flights');
  Object.assign(doc.canvas, made.canvas); list.props.row = Object.assign(plain(Templates.readyRow('line', shape, [])), { heads: 'apart' });
  const by = doc.canvas.height / doc.canvas.width, h = Math.round(Schema.titleLine(list.layout.h * by, list.layout.w) / by * 100) / 100, at = list.layout;
  doc.modules = made.modules.concat([{ id: 'list-flights__ground', type: 'box', enabled: true, order: 90, props: { fill: '#0c2136' }, layout: { x: at.x, y: at.y, w: at.w, h } }, { id: 'list-flights__colto', type: 'text', enabled: true, order: 91, props: { text: { en: 'To', fr: 'Vers' }, size: 1.3 }, layout: { x: at.x + 20, y: at.y, w: 20, h } }], more || []);
  return Schema.normalizeDocument(doc);
}
const within = (doc) => { const list = doc.modules.find((one) => one.id === 'list-flights'), by = doc.canvas.height / doc.canvas.width; return { list, by, head: Render.rowSizes(list, context({ family: 'fids', screenShape: doc.canvas, screenParts: doc.modules }), list.props.row, false).head / by, its: (id) => doc.modules.find((one) => one.id === 'list-flights__' + id).layout }; };
const near = (one, other, by) => assert.ok(Math.abs(one - other) <= (by || 0.02), one + ' is not ' + other);

test('the flights of a list begin under its titles, however high staff make them', () => {
  const doc = partedList('wide'), before = within(doc); near(before.head, before.its('ground').h);
  // (as high as the line was while the titles were in the list)
  near(before.head, Render.rowSizes(before.list, context({ family: 'fids', screenShape: doc.canvas }), {}, false).head / before.by);
  before.its('colto').h = 12; near(within(doc).head, 12);
  before.its('colto').h = 3; before.its('ground').h = 3; near(within(doc).head, 3);
  // pulled up over the list they take no room in it, and deleted they take none
  before.its('colto').y -= 3; before.its('ground').y -= 3; near(within(doc).head, 0);
  doc.modules = doc.modules.filter((one) => !/__/.test(one.id)); assert.equal(within(doc).head, 0);
  // what lies behind the whole list, or on its rows, is no title
  for (const layout of [{ x: 2, y: 16.5, w: 96, h: 75 }, { x: 10, y: 40, w: 30, h: 6 }]) { const more = partedList('wide', [{ id: 'other', type: 'box', enabled: true, order: 1, props: {}, layout }]); near(within(more).head, within(more).its('ground').h); }
});

test('a list in pieces is turned with its titles: as high as a list has them in that shape, and back again', () => {
  for (const [was, to] of [['wide', 'tall'], ['tall', 'wide']]) for (const larger of [1, 1.5]) {
    const doc = partedList(was), had = within(doc); ['ground', 'colto'].forEach((id) => { had.its(id).h *= larger; }); const first = plain([had.its('ground'), had.its('colto')]);
    Templates.turn(doc, to); const now = within(doc), list = now.list.layout;
    near(now.its('ground').h, larger * Schema.titleLine(list.h * now.by, list.w) / now.by); near(now.its('ground').y, list.y); near(now.head, now.its('ground').h);
    Templates.turn(doc, was); const back = [within(doc).its('ground'), within(doc).its('colto')]; back.forEach((at, index) => ['x', 'y', 'w', 'h'].forEach((key) => near(at[key], first[index][key], 0.05)));
  }
  // in a look where staff moved them too
  const doc = partedList('wide'), moved = Object.assign({}, within(doc).its('ground'), { h: 2 * within(doc).its('ground').h }); doc.scenes.push({ id: 'evening', label: 'Evening', priority: 20, rule: { kind: 'time', from: '18:00', to: '23:00' }, overrides: { 'list-flights__ground': { layout: moved } } });
  Templates.turn(doc, 'tall'); near(doc.scenes.find((one) => one.id === 'evening').overrides['list-flights__ground'].layout.h, 2 * within(doc).its('ground').h, 0.03);
});

// ═══ THE PICTURE ══════════════════════════════════════════════════════════
// In the page of the Studio, at the size of a TV. Everything below is fixed
// text: nothing of a test is written into it.

const { IN_THE_PAGE } = require('./render/apart-page.js');

test('the lists, the steps of a flight, what to do now and the aeroplane, whole and apart: nothing moves and nothing changes', { timeout: 300000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const p = s.studio;
  await p.goto('/studio/?ap=YQM'); await p.start(); await p.js(IN_THE_PAGE); await p.js('document.fonts.ready.then(function(){return true;})');
  const found = await p.js(`(function () {
    var out = { taken: 0, kinds: {}, wrong: [] }, T = window.OrionStudioTemplates, A = window.OrionStudioApart, S = window.OrionStudioSchema;
    // (with one page too, where it reached into the place of that number: at the same
    // spot, whole, and no larger than it was. How often is counted)
    var gave = false, gives = function (doc, id, pair) { if (pair[0] === 'new') return gave; gave = false; var was = pair[0], now = pair[1], number = doc.modules.find(function (one) { return one.id === id + '__page'; }); if (!number || !was.letters) return false; var from = number.layout.x / 100 * doc.canvas.width, ends = from + number.layout.w / 100 * doc.canvas.width, far = (from + ends) / 2 < (was.x + was.w / 2); var ok = (far ? was.x < ends + 20 : was.x + was.w > from - 20) && Math.abs(far ? was.x + was.w - now.x - now.w : was.x - now.x) <= 2 && now.letters <= was.letters && now.fit <= 3 && now.ink === was.ink; if (ok) { out.gives = (out.gives || 0) + 1; gave = true; } return ok; };
    // (as they are; with lists of several pages; a narrow aeroplane; a pale screen; on the clear
    // ground in the yellow of an airline)
    ['', 'pages', 'narrow', 'pale', 'yellow'].forEach(function (way) { var two = way === 'pages'; window.TWO = two; T.LIST.filter(function (one) { return one.family !== 'checkin' && (!two || one.family !== 'gids') && (!way || two || one.family === 'gids'); }).forEach(function (template) {
      template.screens.forEach(function (screen, index) { ['wide', 'tall'].forEach(function (shape) { ['en', 'fr', 'ja', 'ar'].forEach(function (language) {
        var whole = designOf(template, index, shape), context = ctx(template.family, language);
        whole.modules.forEach(function (one) { if (/table/.test(one.type) && !one.props.later && !S.rowOf(one.type, one.props.row)) one.props.row = T.readyRow('line', shape, []); });
        if (way === 'pale') { Object.assign(whole.canvas, { background: '#eef2f6', backgroundImage: '' }); delete whole.canvas.backgroundFrom; whole.modules.forEach(function (one) { if (['box', 'image', 'city-photo'].indexOf(one.type) !== -1) one.enabled = false; }); } if (way === 'narrow') whole.modules.forEach(function (one) { if (one.props.shows === 'aircraft') one.layout.w *= 0.5; });
        if (way === 'yellow') { context.turns = [language]; context.rows.departures[0][0] = 'TR 7995'; whole.modules.forEach(function (one) { if (['todo', 'steps', 'aircraft'].indexOf(one.props.shows) !== -1 && !one.props.only) one.props.surface = 'glass'; }); }
        var before = draw(whole, context);
        whole.modules.forEach(function (part) {
          if (way === 'narrow' && part.props.shows !== 'aircraft') return;
          if (part.enabled === false || !(/table/.test(part.type) || ['todo', 'steps', 'aircraft'].indexOf(part.props.shows) !== -1) || !A.can(part, template.family, null)) return;
          var doc = JSON.parse(JSON.stringify(whole)), its = apart(doc, part.id, context), name = [part.id, shape, language, way];
          if (!its) { out.wrong.push(name.concat(['is one thing'])); return; }
          out.taken += 1; its.made.pieces.forEach(function (one) { if (one.props.joins && !/^(aircraft (boarding|closes|departure)|boarding (closes|departure)|closes departure)$/.test(one.props.joins)) out.wrong.push(name.concat([one.props.joins])); }); out.parted = out.parted || its.made.pieces.some(function (one) { return one.props.stand === 'over' && one.props.only === 'under' && one.props.shows === 'aircraft'; }); var kind = part.type + ' ' + (part.props.shows || (part.props.later ? 'later' : '')), roles = Object.keys(its.ids).join(' '); if (roles.length > (out.kinds[kind] || '').length) out.kinds[kind] = roles;
          var mine = function (one) { return one.id === part.id || one.id.indexOf(part.id + '__') === 0; }, was = before.filter(mine);
          // (beside the number of a page the last title had a size of its own: as a part it has that of the others)
          var same = function (level) { var now = draw(doc, context).filter(mine), paged = now.some(function (one) { return /__page$/.test(one.id) && one.w; }), bad = moved(was, now, shape === 'tall' ? 4 : 2).filter(function (one) { return !/__colstatus$/.test((one[1] || {}).id || '') || !paged && !gives(doc, part.id, one); }); if (bad.length) out.wrong.push(name.concat([level, bad.length, bad[0]])); };
          same('one');
          Object.keys(its.ids).forEach(function (role) { var one = doc.modules.find(function (m) { return m.id === its.ids[role]; }); if (/table/.test(one.type) || !A.can(one, template.family, null)) return; var more = apart(doc, one.id, context); if (!more) out.wrong.push([one.id, shape, language, 'offered, and is one thing']); else out.kinds[kind + ' > ' + role] = Object.keys(more.ids).join(' '); });
          same('two');
        });
      }); }); });
    }); });
    return out;
  })()`);
  assert.deepEqual(found.wrong, []); assert.ok(!found.gives || found.gives <= 8, 'a title that gives way to the number of the page: ' + found.gives);
  assert.ok(found.taken >= 120, 'parts taken apart: ' + found.taken); assert.ok(found.parted, 'and a plane whose last line stands on two');
  assert.match(found.kinds['flight-table '], /^list ground .*colto .*gateword .*colstatus page$/);
  assert.match(found.kinds['flight-piece steps'], /^box aircraft line-aircraft boarding line-boarding closes line-closes departure/);
  assert.equal(found.kinds['flight-piece steps > boarding'], 'light icon title value');
  assert.match(found.kinds['flight-piece todo'], /^box icon value/); assert.match(found.kinds['flight-piece aircraft'], /^box icon title value under/); assert.equal(found.kinds['flight-table later'], 'box list title');
  assert.deepEqual(s.errors, []);
});

test('a list taken apart while it has one page: a title that ends in the corner keeps it, and the number of the page stands beside it once there are more', { timeout: 120000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const p = s.studio;
  await p.goto('/studio/?ap=YQM'); await p.start(); await p.js(IN_THE_PAGE); await p.js('document.fonts.ready.then(function(){return true;})');
  const found = await p.js(`(function () {
    var S = window.OrionStudioSchema, T = window.OrionStudioTemplates, out = [];
    ['en', 'fr', 'ar'].forEach(function (language) { ['right', 'left'].forEach(function (align) {
      var doc = designOf(T.LIST.find(function (one) { return one.id === 'flight-list'; }), 0, 'wide'), list = doc.modules.find(function (one) { return one.type === 'flight-table'; }), context = (window.TWO = false, ctx('fids', language));
      list.props.maxRows = 12; list.props.row = { parts: [{ shows: 'flight', x: 2, y: 20, w: 16, h: 60 }, { shows: 'city', x: 22, y: 20, w: 30, h: 60 }, { shows: 'time', x: 53, y: 20, w: 12, h: 60 }, { shows: 'status', x: 66, y: 20, w: 33, h: 60, align: align }] };
      var its = apart(doc, list.id, context); if (!its) { out.push({ language: language, align: align, whole: true }); return; }
      window.TWO = true; list.props.maxRows = 3; doc.modules.forEach(function (one) { if (one.id === list.id) one.props.maxRows = 3; }); var seen = draw(doc, ctx('fids', language)), of = function (role) { return seen.find(function (one) { return one.id === its.ids[role] && one.letters && one.w; }); }, title = of('colstatus'), page = of('page');
      out.push({ language: language, align: align, gap: title && page ? Math.round(Math.max(page.x - title.x - title.w, title.x - page.x - page.w)) : null, letters: title && title.letters });
    }); });
    return out;
  })()`);
  assert.equal(found.length, 6);
  found.forEach((one) => { assert.ok(one.gap !== null && one.gap >= 2, 'they lie on each other: ' + JSON.stringify(one)); assert.ok(one.letters >= 15, 'and the title is read: ' + JSON.stringify(one)); });
  assert.deepEqual(s.errors, []);
});

test('the steps of check-in, whole and apart: nothing moves and nothing changes', { timeout: 300000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const p = s.studio;
  await p.goto('/studio/?ap=YQM'); await p.start(); await p.js(IN_THE_PAGE); await p.js('document.fonts.ready.then(function(){return true;})');
  const found = await p.js(`(function () {
    var out = { kinds: '', wrong: [], taken: 0, seen: 0 }, T = window.OrionStudioTemplates, A = window.OrionStudioApart, template = T.find('check-in');
    [['en', 'fr'], ['fr', 'en'], ['ja', 'en'], ['ar', 'en'], ['en']].forEach(function (pair) { ['AC', ''].forEach(function (airline) { [[1920, 1080], [1080, 1920]].forEach(function (size) { [0, 1, 2, 3].forEach(function (how) {
      var whole = designOf(template, 0, 'wide'), context = Object.assign(ctx('checkin', pair[0]), { languages: pair, turns: pair, strictWords: true }); whole.canvas.width = size[0]; whole.canvas.height = size[1];
      whole.modules.forEach(function (one) { if (one.type === 'airline-brand') { if (airline) one.props.airline = airline; else delete one.props.airline; } if (one.type === 'checkin-steps') { if (how === 1) one.props.stepOnline = false; if (how === 2) { one.props.stepSecurity = false; one.layout.h *= 0.8; } if (how === 3) one.props.sayHours = airline ? 'no' : 'yes'; } });
      var part = whole.modules.find(function (one) { return one.type === 'checkin-steps'; }), mine = function (one) { return one.id === part.id || one.id.indexOf(part.id + '__') === 0; }, was = draw(whole, context).filter(mine), doc = JSON.parse(JSON.stringify(whole)), its = apart(doc, part.id, context), name = [pair.join('+'), airline, size[0], how];
      if (!its) { out.wrong.push(name.concat(['one thing'])); return; }
      out.taken += 1; var roles = Object.keys(its.ids).join(' '); if (roles.length > out.kinds.length) out.kinds = roles; out.seen = Math.max(out.seen, was.length);
      var bad = moved(was, draw(doc, context).filter(mine), 2); if (bad.length) out.wrong.push(name.concat([bad.length, bad[0]]));
      doc.modules.forEach(function (one) { if (mine(one) && one.type !== 'box' && A.can(one, 'checkin', null)) out.wrong.push([one.id, 'offered again']); });
    }); }); }); });
    return out;
  })()`);
  assert.deepEqual(found.wrong, []);
  assert.equal(found.taken, 80); assert.ok(found.seen >= 15, 'words, pictures and arrows: ' + found.seen);
  assert.equal(found.kinds, 'box online online-words online-when online-next bags bags-words bags-next security security-words');
});

test('the two messages of a check-in screen, whole and apart: the same words at the same place on the same card', { timeout: 300000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const p = s.studio;
  await p.goto('/studio/?ap=YQM'); await p.start(); await p.js(IN_THE_PAGE); await p.js('document.fonts.ready.then(function(){return true;})');
  const found = await p.js(`(function () {
    var out = { wrong: [], taken: 0, lays: {}, inks: {}, wraps: 0, kept: 0 }, T = window.OrionStudioTemplates, A = window.OrionStudioApart, S = window.OrionStudioSchema, template = T.find('check-in');
    var SAID = [null, { title: { en: 'Bags close 45 minutes before', fr: 'Fermeture des bagages 45 minutes avant' } }, { title: { en: 'Welcome', fr: 'Bienvenue' }, body: { en: 'Have a good flight', fr: 'Bon vol' } },
      { title: { en: 'Please have your passport, your boarding pass and your visa ready before you reach the counter, and weigh your bags on the scale beside the door', fr: 'Ayez en main votre passeport, votre carte d’embarquement et votre visa avant d’arriver au comptoir, et pesez vos bagages sur la balance près de la porte' } }];
    [['en', 'fr'], ['fr', 'en'], ['en'], ['ar', 'en'], ['ja', 'en']].forEach(function (pair) { ['AC', 'AA', 'LH', 'TR', ''].forEach(function (airline) { [[1920, 1080], [1080, 1920]].forEach(function (size) { SAID.forEach(function (said, which) { ['passenger-message', 'queue-guidance'].forEach(function (type) {
      if (type === 'queue-guidance' && !said) return;
      var whole = designOf(template, 0, 'wide'), context = Object.assign(ctx('checkin', pair[0]), { languages: pair, turns: pair, strictWords: true }); whole.canvas.width = size[0]; whole.canvas.height = size[1];
      whole.modules = whole.modules.filter(function (one) { return one.type === 'airline-brand'; }); whole.modules.forEach(function (one) { if (airline) one.props.airline = airline; else delete one.props.airline; });
      if (which === 2 && pair[0] === 'ar') return; // (two English halves between Arabic marks stood the other way round: now they are read in their order)
      whole.modules.push({ id: 'said', type: type, enabled: true, order: 9, props: !said ? {} : type === 'queue-guidance' ? { body: said.title } : said, layout: { x: 2, y: 84, w: which === 2 ? 47 : 96, h: 12 } }); whole = S.normalizeDocument(whole); context.canvas = whole.canvas;
      var mine = function (one) { return /^said/.test(one.id); }, was = draw(whole, context).filter(mine), doc = JSON.parse(JSON.stringify(whole)), its = apart(doc, 'said', context), name = [type, pair.join('+'), airline, size[0], which];
      if (!its) { out.wrong.push(name.concat(['one thing'])); return; }
      out.taken += 1; if (Object.keys(its.ids).join(' ') !== 'box words') out.wrong.push(name.concat([its.ids])); out.lays[doc.modules.find(function (one) { return one.id === its.ids.words; }).props.halves] = true;
      var now = draw(doc, context).filter(mine), bad = moved(was, now, 2);
      if (bad.length) out.wrong.push(name.concat([bad.length, bad[0]])); if (was.some(function (one) { return one.high > 1.9 * one.letters; })) out.wraps += 1;
      // another airline: the card and its words are those of that one, as they were
      if (airline === 'AC' && size[0] === 1920) ['TR', 'LH', 'QR', 'AA'].forEach(function (code) { [whole, doc].forEach(function (one) { one.modules[0].props.airline = code; }); var other = moved(draw(whole, context).filter(mine), draw(doc, context).filter(mine), 2); if (other.length) out.wrong.push(name.concat(['as ' + code, other[0]])); else out.kept += 1;
        // (a colour staff chose holds where it is read, and never where it is not)
        if (code !== 'LH' || pair[0] !== 'en') return; var its2 = doc.modules.find(function (one) { return one.type === 'text'; }); ['#ffffff', '#0b2545'].forEach(function (ink) { its2.props.color = ink; out.inks[ink] = draw(doc, context).filter(mine).map(function (one) { return one.ink; }).filter(Boolean)[0]; }); delete its2.props.color; });
      // the kept design says the same
      var again = S.normalizeDocument(JSON.parse(JSON.stringify(doc))); if (moved(draw(doc, context).filter(mine), draw(again, context).filter(mine)).length) out.wrong.push(name.concat(['kept otherwise']));
    }); }); }); }); });
    // on a whole screen nothing else moves, whatever is hidden or has nothing to say beside it
    out.screens = 0;
    [[1920, 1080], [1080, 1920]].forEach(function (size) { ['flights-top', 'counters-top', 'side'].forEach(function (arrange) { [0, 1, 2, 3].forEach(function (less) { ['passenger-message', 'queue-guidance'].forEach(function (type) {
      var made = function (id, kind, props) { return { id: id, type: kind, enabled: true, order: 1, props: props, layout: S.checkinSpot(arrange, kind) }; }, context = Object.assign(ctx('checkin', 'en'), { languages: ['en', 'fr'], turns: ['en', 'fr'], strictWords: true }), whole = designOf(template, 0, 'wide');
      whole.canvas.width = size[0]; whole.canvas.height = size[1]; if (arrange !== 'flights-top') whole.canvas.arrange = arrange;
      whole.modules = [made('top', 'airline-brand', { airline: 'AC' }), made('list', 'flight-assignment', { airline: 'AC' }), made('signs', 'counter-status', less & 1 ? {} : { counterFrom: 1, counterTo: 4 }), made('said', type, { title: SAID[1].title, body: SAID[1].title })];
      if (!(less & 2)) whole.modules.push(type === 'queue-guidance' ? made('other', 'passenger-message', {}) : made('other', 'queue-guidance', { body: { en: 'Line up here', fr: 'Faites la file ici' } }));
      whole = S.normalizeDocument(whole); context.canvas = whole.canvas; var was = draw(whole, context), doc = JSON.parse(JSON.stringify(whole)), its = apart(doc, 'said', context), name = [type, arrange, size[0], less]; if (!its) { out.wrong.push(name.concat(['one thing'])); return; }
      var bad = moved(was, draw(doc, context), 2); out.screens += 1; if (bad.length) out.wrong.push(name.concat([bad.length, bad[0]]));
    }); }); }); });
    return out;
  })()`);
  assert.deepEqual(found.wrong, []); assert.equal(found.screens, 48); assert.equal(found.taken, 330); assert.deepEqual(found.inks, { '#ffffff': 'rgb(18, 22, 29)', '#0b2545': 'rgb(11, 37, 69)' }); assert.deepEqual(Object.keys(found.lays).sort(), ['side', 'under']); assert.ok(found.wraps >= 20, 'on more lines: ' + found.wraps); assert.equal(found.kept, 132);
});

// Few airports say when a flight lands, and one that is cancelled has one step.
// The steps in pieces are all there can be: those a flight has share the room.
test('the steps of a flight in pieces: those this flight has share the room, arrival too, as they do in the whole part', { timeout: 300000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const p = s.studio;
  await p.goto('/studio/?ap=YQM'); await p.start(); await p.js(IN_THE_PAGE); await p.js('document.fonts.ready.then(function(){return true;})');
  const found = await p.js(`(function () {
    var out = { wrong: [], counts: {}, roles: {}, things: 0 }, T = window.OrionStudioTemplates, A = window.OrionStudioApart, S = window.OrionStudioSchema;
    T.LIST.filter(function (one) { return one.family === 'gids'; }).forEach(function (template) { template.screens.forEach(function (screen, index) { ['wide', 'tall', 'strip'].forEach(function (shape) { ['en', 'fr', 'ja', 'ar'].forEach(function (lang) {
      var whole = designOf(template, index, shape === 'strip' ? 'wide' : shape);
      whole.modules.forEach(function (part) {
        if (part.props.shows !== 'steps') return;
        if (shape === 'strip') { whole.modules = [part]; whole.sections = []; delete part.section; part.layout = { x: 4, y: 30, w: 92, h: 34 }; }
        var at = function (moment, more) { return Object.assign(ctx('gids', lang, moment), { languages: [lang], turns: [lang] }, more); };
        var doc = JSON.parse(JSON.stringify(whole)), made = A.plan(doc, part.id, function (scene) { return [at('waiting', { scene: scene, forPieces: true })]; }, document), ids = A.put(doc, part.id, made), all = Object.keys(ids).map(function (role) { return ids[role]; });
        doc.modules.forEach(function (one) { if (all.indexOf(one.id) !== -1) { one.section = 's1'; one.props.reads = (lang === 'ar' ? 'rtl' : 'ltr') + ':g1'; } }); doc.sections = [{ id: 's1', name: 'x' }]; out.roles[Object.keys(ids).sort().join(' ')] = 1;
        var mine = function (one) { return one.id === part.id || one.id.indexOf(part.id + '__') === 0; };
        ['one', 'two'].forEach(function (level) {
          if (level === 'two') S.FLIGHT_STEPS.forEach(function (id) { var one = doc.modules.find(function (m) { return m.id === ids[id]; }), more = A.plan(doc, one.id, function (scene) { return [at('waiting', { scene: scene, forPieces: true })]; }, document); if (!more) { out.wrong.push([id, 'is one thing']); return; } out.roles[id + ': ' + more.pieces.map(function (its) { return its.role; }).join(' ')] = 1; var inner = A.put(doc, one.id, more); Object.keys(inner).forEach(function (role) { var its = doc.modules.find(function (m) { return m.id === inner[role]; }); its.section = 's1'; its.props.reads = (lang === 'ar' ? 'rtl' : 'ltr') + ':g1'; }); });
          ['waiting', 'lands', 'noplane', 'boarding', 'final', 'closed', 'delayed', 'cancelled'].forEach(function (moment) {
            var context = at(moment === 'lands' || moment === 'noplane' ? 'waiting' : moment), rows = context.rows.departures, facts = rows[0].facts;
            // (the place it flies to is an hour behind: two hours later, an hour later there)
            if (moment === 'lands') { var clock = new Date(facts.board._sortTs + 2 * 3600000 - 5 * 3600000).toISOString(); rows[0] = rows[0].slice(); Object.defineProperty(rows[0], 'facts', { value: { airline: facts.airline, code: facts.code, city: facts.city, board: Object.assign({}, facts.board, { _arrSchedLocal: clock.slice(0, 10) + ' ' + clock.slice(11, 16) + '-05:00' }), arrivals: facts.arrivals, departures: facts.departures } }); }
            if (moment === 'noplane') { rows[0] = rows[0].slice(); Object.defineProperty(rows[0], 'facts', { value: { airline: facts.airline, code: facts.code, city: facts.city, board: facts.board, arrivals: [], departures: facts.departures } }); }
            var was = draw(whole, context).filter(mine), now = draw(doc, context).filter(mine), name = [part.id, shape, lang, moment, level];
            var steps = was.filter(function (one) { return /^sign/.test(one.says); }).length; out.counts[moment] = steps;
            was.forEach(function (one) {
              if (one.says === 'light') return; out.things += 1;
              // (the letters may be a little larger or smaller: one of its sides, or its middle, is where it was)
              var wide = function (it) { return it.w === undefined ? it.letters : it.w; }, off = function (it) { return Math.min(Math.abs(it.x - one.x), Math.abs(it.x + wide(it) - one.x - wide(one)), Math.abs(it.x + wide(it) / 2 - one.x - wide(one) / 2)); };
              var same = now.filter(function (other) { return other.says === one.says; }).sort(function (a, b) { return Math.abs(a.y - one.y) + off(a) - Math.abs(b.y - one.y) - off(b); })[0];
              if (!same) { out.wrong.push(name.concat(['not there', one.says.slice(0, 40)])); return; }
              // (in a low strip the whole part chooses its letters anew for each number of steps, and says a word less where they are small)
              var strip = shape === 'strip', inked = strip && / [ap]m$|\\d:\\d\\d/.test(one.says) ? one.ink : same.ink;
              if (moment !== 'cancelled' && (Math.abs(same.y - one.y) > (strip ? 60 : 12) || off(same) > (strip ? 120 : 24) || same.letters < (strip ? 0.7 : 0.8) * one.letters) || inked !== one.ink || same.fit > Math.max(3, one.fit)) out.wrong.push(name.concat([one.says.slice(0, 40), [one, same].map(function (it) { return [Math.round(it.x), Math.round(it.y), Math.round(wide(it)), Math.round(it.high), it.ink, Math.round(it.fit)].join(' '); })]));
            });
            var extra = now.filter(function (one) { return one.says === 'line' || /^sign/.test(one.says); }).length - was.filter(function (one) { return one.says === 'line' || /^sign/.test(one.says); }).length; if (extra) out.wrong.push(name.concat(['signs and lines', extra]));
          });
        });
      });
    }); }); }); });
    return out;
  })()`);
  assert.deepEqual(found.wrong, []); assert.ok(found.things > 2500, String(found.things));
  assert.deepEqual(found.counts, { waiting: 4, lands: 5, noplane: 3, boarding: 4, final: 3, closed: 4, delayed: 4, cancelled: 1 });
  assert.deepEqual(Object.keys(found.roles).sort(), ['aircraft arrival boarding box closes departure line-aircraft line-boarding line-closes line-departure', 'aircraft: light icon title under value', 'arrival: light icon title under value', 'boarding: light icon title value', 'closes: light icon title value', 'departure: light icon title value']);
});

test('the later flights of a gate in pieces, and the screen turned: their title never lies on a flight, and it is as before when turned back', { timeout: 300000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const p = s.studio;
  await p.goto('/studio/?ap=YQM'); await p.start(); await p.js(IN_THE_PAGE); await p.js('document.fonts.ready.then(function(){return true;})');
  const found = await p.js(`(function () {
    var out = { wrong: [], seen: 0 }, T = window.OrionStudioTemplates;
    T.LIST.filter(function (one) { return one.family === 'gids'; }).forEach(function (template) { template.screens.forEach(function (screen, index) { [['wide', 'tall'], ['tall', 'wide']].forEach(function (way) { ['en', 'ja', 'ar'].forEach(function (lang) {
      var whole = designOf(template, index, way[0]), part = whole.modules.find(function (one) { return one.props.later; }); if (!part) return;
      var context = ctx('gids', lang), doc = JSON.parse(JSON.stringify(whole)); apart(doc, part.id, context); var first = JSON.stringify(doc.modules);
      // (and in a look where staff moved the list)
      doc.scenes.push({ id: 'evening', label: 'Evening', priority: 20, rule: { kind: 'time', from: '18:00', to: '23:00' }, overrides: {} }); var list = doc.modules.find(function (one) { return one.props.later; }); doc.scenes[doc.scenes.length - 1].overrides[list.id] = { layout: Object.assign({}, list.layout, { y: list.layout.y - 1 }) };
      var check = function (words, design, shape) {
        var mine = draw(design, context).filter(function (one) { return (one.id === part.id || one.id.indexOf(part.id + '__') === 0) && one.w; }), title = mine.filter(function (one) { return /__title$/.test(one.id); }), rows = mine.filter(function (one) { return one.id === list.id && !/^(ground|line|sign)/.test(one.says); });
        if (!title.length || rows.length < 3) out.wrong.push([index, way.join(), lang, words, 'not there', title.length, rows.length]);
        title.forEach(function (one) { rows.forEach(function (row) { out.seen += 1; var high = (one.high + row.high) / 2 * 0.72; if (Math.abs(one.y - row.y) < high && one.x < row.x + row.w && row.x < one.x + one.w) out.wrong.push([index, way.join(), lang, words, one.says, 'on', row.says, one.y, row.y]); }); });
        return Math.min.apply(null, rows.map(function (row) { return row.letters; }));
      };
      check('before', doc, way[0]); T.turn(doc, way[1]); var small = check('turned', doc, way[1]), other = designOf(template, index, way[1]), own = Math.min.apply(null, draw(other, context).filter(function (one) { return one.id === part.id && one.w && !/^(ground|line|sign)/.test(one.says); }).map(function (one) { return one.letters; }));
      if (small < 0.75 * own) out.wrong.push([index, way.join(), lang, 'small', small, own]);
      var look = doc.scenes.find(function (one) { return one.id === 'evening'; }).overrides[list.id].layout, usual = doc.modules.find(function (one) { return one.id === list.id; }).layout; if (Math.abs(look.h - usual.h) > 0.1 || Math.abs(look.w - usual.w) > 0.1) out.wrong.push([index, way.join(), 'the look', look, usual]);
      T.turn(doc, way[0]); check('back', doc, way[0]); JSON.parse(first).forEach(function (one) { var now = doc.modules.find(function (its) { return its.id === one.id; }); ['x', 'y', 'w', 'h'].forEach(function (key) { if (Math.abs(now.layout[key] - one.layout[key]) > 0.06) out.wrong.push([index, way.join(), lang, 'not back', one.id, key, one.layout[key], now.layout[key]]); }); });
    }); }); }); });
    return out;
  })()`);
  assert.deepEqual(found.wrong, []); assert.ok(found.seen > 80, String(found.seen));
});

test('taken apart while a flight waits, all that was said is said at every other moment, in the same colour, and is not cut', { timeout: 300000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const p = s.studio;
  await p.goto('/studio/?ap=YQM'); await p.start(); await p.js(IN_THE_PAGE); await p.js('document.fonts.ready.then(function(){return true;})');
  const found = await p.js(`(function () {
    var out = { wrong: [], seen: 0 }, T = window.OrionStudioTemplates, A = window.OrionStudioApart, MOMENTS = ['waiting', 'countdown', 'boarding', 'final', 'closed', 'delayed', 'cancelled', 'moved'];
    T.LIST.filter(function (one) { return one.family === 'gids'; }).forEach(function (template) { template.screens.forEach(function (screen, index) { ['wide', 'tall'].forEach(function (shape) { [['en', 'fr'], ['fr', 'en'], ['ar'], ['ja', 'en'], ['en', 'dark'], ['fr', 'pale']].forEach(function (pair) {
      var whole = designOf(template, index, shape), plain = { dark: '#0b2545', pale: '#eef2f6' }[pair[1]]; if (plain) { pair = [pair[0]]; Object.assign(whole.canvas, { background: plain, backgroundImage: '' }); delete whole.canvas.backgroundFrom; whole.modules.forEach(function (one) { if (['box', 'image', 'city-photo'].indexOf(one.type) !== -1) one.enabled = false; }); }
      var at = function (moment, lang) { return Object.assign(ctx('gids', lang, moment), { languages: [lang], turns: pair }); };
      whole.modules.forEach(function (part) {
        if (part.enabled === false || ['todo', 'steps', 'aircraft'].indexOf(part.props.shows) === -1 || !A.can(part, 'gids', null)) return;
        var doc = JSON.parse(JSON.stringify(whole)), made = A.plan(doc, part.id, function () { var all = [at('waiting', pair[0])]; all.also = ['boarding', 'final', 'closed', 'cancelled', 'delayed'].map(function (one) { return at(one, pair[0]); }); return all; }, document);
        if (!made) { out.wrong.push([part.id, 'one thing']); return; }
        var ids = A.put(doc, part.id, made); doc.modules.forEach(function (one) { if (!one.section && Object.keys(ids).some(function (role) { return ids[role] === one.id; })) one.section = 's1'; }); doc.sections = [{ id: 's1', name: 'x' }];
        var mine = function (one) { return (one.id === part.id || one.id.indexOf(part.id + '__') === 0) && (one.weight !== '' || one.says === 'light'); };
        MOMENTS.forEach(function (moment) { pair.forEach(function (lang) {
          var was = draw(whole, at(moment, lang)).filter(mine), left = draw(doc, at(moment, lang)).filter(mine), name = [part.id, shape, pair.join('+'), lang, moment]; out.seen += was.length;
          was.forEach(function (one) {
            var i = left.findIndex(function (other) { return other.says === one.says; }); if (i === -1) { out.wrong.push(name.concat(['not said', one.says])); return; }
            var other = left.splice(i, 1)[0]; if (other.ink !== one.ink) out.wrong.push(name.concat(['its colour', one.says, one.ink, other.ink]));
            if (other.letters < 0.8 * one.letters && one.says !== 'light' && other.letters < (shape === 'tall' ? 30 : 34)) out.wrong.push(name.concat(['small', one.says, one.letters, other.letters]));
            if (other.fit > Math.max(2, one.fit)) out.wrong.push(name.concat(['cut', one.says, one.fit, other.fit]));
          });
          left.forEach(function (other) { out.wrong.push(name.concat(['new', other.says])); });
        }); });
      });
    }); }); }); });
    return out;
  })()`);
  assert.deepEqual(found.wrong, []); assert.ok(found.seen > 1200, 'words seen: ' + found.seen);
});

test('by hand: a list is taken apart, its titles follow it from departures to arrivals, an undo brings each step back, and a TV shows it', { timeout: 240000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const p = s.studio, panel = () => p.js(`document.querySelector('#easyPanel').innerText`), of = (doc) => doc.modules.filter((m) => m.id.startsWith('list-flights')).sort((a, b) => a.order - b.order), up = async () => { await p.js(`(function(){var b=document.querySelector('#easyPanel [data-easy="up"]');if(b)b.click();})()`); await s.sleep(500); };
  const pick = async (id) => { await up(); await p.js(`document.querySelector('#easyPanel details[data-fold="all"]').open=true`); await p.click('#easyPanel [data-line="' + id + '"]'); };
  const titles = (doc) => of(doc).filter((m) => m.type === 'text').map((m) => m.props.text.en);
  await p.goto('/studio/?ap=YQM'); await p.start(); await p.click('[data-template="flight-list"]'); await p.editor();
  await p.click('#studioCanvas [data-module-id="list-flights"]'); await p.click('#easyPanel [data-easy="pieces"]', 'Take it apart');
  let doc = await p.doc((d) => of(d).length === 9);
  assert.deepEqual(titles(doc), ['Airline', 'To', 'Flight', 'Gate', 'Time', 'Status', '{list.page}']);
  assert.deepEqual([of(doc).find((m) => m.type === 'flight-table').props.row.heads, new Set(of(doc).map((m) => m.section)).size], ['apart', 1]);
  // turned for a tall TV no flight is under the titles
  const covered = `(function(){var of=function(q){return document.querySelector('#studioCanvas '+q).getBoundingClientRect();};return of('[data-module-id="list-flights__ground"]').bottom-of('[data-module-id="list-flights"] .fx-row').top;})()`;
  assert.ok(await p.js(covered) < 1); await up(); assert.doesNotMatch(await p.js(`document.querySelector('#easyPanel details[data-fold="all"]').textContent`), /[{}]/, 'a live value is said by its name');
  await p.click('#easyPanel [data-choice="shape"][data-value="tall"]'); await p.doc((d) => d.canvas.height === 1920); assert.ok(await p.js(covered) < 1, 'a flight under the titles'); await p.click('#easyUndo'); await p.doc((d) => d.canvas.width === 1920); await pick('list-flights');
  // the list is picked: its rows are laid out here, its titles are parts of their own
  await p.click('#easyPanel [data-row-do="open"]'); assert.match(await panel(), /The titles are parts of their own now\./); await p.click('#easyPanel [data-row-do="close"]');
  await p.click('#easyPanel [data-choice="direction"][data-value="arrivals"]'); doc = await p.doc((d) => titles(d)[1] === 'From');
  assert.deepEqual(titles(doc), ['Airline', 'From', 'Flight', 'Carousel', 'Time', 'Status', '{list.page}']);
  await p.click('#easyUndo'); doc = await p.doc((d) => titles(d)[1] === 'To'); assert.equal(titles(doc)[3], 'Gate');
  await pick('list-flights__page'); assert.match(await panel(), /Page number[\s\S]*Slanted edge/);
  await p.click('#easyPanel [data-onoff="lean"]'); await p.doc((d) => of(d).find((m) => m.id === 'list-flights__page').props.lean !== true); await p.click('#easyUndo');
  await p.click('#easyUndo'); doc = await p.doc((d) => of(d).length === 1); assert.equal((doc.sections || []).length, 0);
  await p.click('#easyRedo'); await p.doc((d) => of(d).length === 9); await p.saved();
  await p.click('#easyPutOn'); await p.until('the window of the TVs', `document.querySelector('#easyDialog').open&&!!document.querySelector('[data-tv-code="HALL22"]')`); await p.click('[data-tv-code="HALL22"]'); await p.click('#easyDialog .easy-go'); await p.title('Done');
  const wall = await s.tv('HALL22', '10:00:00'); await wall.until('the titles', `location.pathname==='/studio/player.html'&&!!document.querySelector('#playerFrame [data-module-id="list-flights__colstatus"]')`, 40000);
  assert.match(await wall.js(`document.querySelector('#playerFrame [data-module-id="list-flights__colto"]').textContent`), /To/); assert.equal((await wall.js(`[].map.call(document.querySelectorAll('#playerFrame .fx-table.is-own .fx-cols'),function(n){return n.textContent;}).join('')`)).trim(), '', 'the list keeps the line free');
  assert.deepEqual(s.errors, []);
});

test('by hand: the message of a check-in screen is taken apart, gets a colour of its own, and is as before after an undo', { timeout: 240000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const p = s.studio, panel = () => p.js(`document.querySelector('#easyPanel').innerText`), up = async () => { await p.js(`(function(){var b=document.querySelector('#easyPanel [data-easy="up"]');if(b)b.click();})()`); await s.sleep(500); };
  const show = (words) => p.js(`(function(){var d=[].find.call(document.querySelectorAll('#easyPanel .easy-hidden div'),function(n){return n.innerText.indexOf('${words}')===0;});d.querySelector('button').click();return true;})()`);
  await p.goto('/studio/?ap=YQM'); await p.start(); await p.click('#easyBlank'); await p.click('[data-purpose="checkin"]'); await p.editor();
  // (a message that says nothing yet has nothing to take apart)
  await show('Queue message'); await s.sleep(400); assert.doesNotMatch(await panel(), /Take it apart/); await p.click('#easyUndo'); await up();
  await show('Message'); await p.until('the button', `!!document.querySelector('#easyPanel [data-easy="pieces"]')`); const before = await p.doc((d) => d.modules.some((m) => m.type === 'passenger-message'));
  await p.click('#easyPanel [data-easy="pieces"]'); let doc = await p.doc((d) => d.modules.some((m) => m.type === 'text'));
  const its = (type) => doc.modules.find((m) => m.type === type && /__/.test(m.id));
  assert.deepEqual([its('box').props.fillFrom, its('text').props.halves, its('text').props.text.en, its('text').props.text.fr], ['card', 'side', 'Welcome', 'Bienvenue']); assert.equal(Object.keys(its('text').props.text).length, 9);
  await up(); await p.js(`document.querySelector('#easyPanel details[data-fold="all"]').open=true`); await p.click('#easyPanel [data-line="' + its('box').id + '"]');
  assert.equal(await p.js(`document.querySelector('#easyPanel [data-onoff="card-fill"]').getAttribute('aria-checked')||String(document.querySelector('#easyPanel [data-onoff="card-fill"]').checked)`), 'true');
  await p.click('#easyPanel [data-swatch="fill"][data-colour="#f9c20b"]'); doc = await p.doc((d) => d.modules.some((m) => m.type === 'box' && m.props.fill === '#f9c20b')); assert.notEqual(its('box').props.fillFrom, 'card');
  await up(); await p.js(`document.querySelector('#easyPanel details[data-fold="all"]').open=true`); await p.click('#easyPanel [data-line="' + its('text').id + '"]');
  await p.click('#easyPanel [data-swatch="color"][data-colour="#0b2545"]'); await p.click('#easyPanel [data-choice="halves"][data-value="under"]'); doc = await p.doc((d) => d.modules.some((m) => m.type === 'text' && m.props.halves === 'under' && m.props.color === '#0b2545'));
  await p.saved(); const kept = (await s.design(doc.id)).document; assert.deepEqual(kept.modules.filter((m) => /__/.test(m.id)).map((m) => [m.type, m.props.fill || m.props.color, m.props.halves || '']), [['box', '#f9c20b', ''], ['text', '#0b2545', 'under']]);
  for (let i = 0; i < 4; i += 1) { await p.click('#easyUndo'); await s.sleep(500); }
  doc = await p.doc((d) => d.modules.some((m) => m.type === 'passenger-message')); assert.deepEqual(doc.modules.map((m) => m.type).sort(), before.modules.map((m) => m.type).sort());
  assert.deepEqual(s.errors, []);
});

test('by hand: a ready row gives a list its own titles again, and a copy of a list in pieces says From where it shows arrivals', { timeout: 240000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const p = s.studio, loose = (doc) => doc.modules.filter((m) => m.type === 'text' && /__(col|gateword|page)/.test(m.id)).length, list = (doc, n) => doc.modules.filter((m) => m.type === 'flight-table')[n || 0];
  const up = async () => { for (const key of ['[data-row-do="close"]', '[data-easy="up"],[data-together="up"]']) { await p.js(`(function(){var b=document.querySelector('#easyPanel ${key}'.split(',').join(',#easyPanel '));if(b)b.click();})()`); await s.sleep(300); } };
  const pick = async (id) => { await up(); await p.js(`document.querySelector('#easyPanel details[data-fold="all"]').open=true`); await p.click('#easyPanel [data-line="' + id + '"]'); };
  const over = () => p.js(`[].map.call(document.querySelectorAll('#studioCanvas .fx-table.is-own .fx-cols'),function(n){return n.textContent.trim();}).join('')`);
  await p.goto('/studio/?ap=YQM'); await p.start(); await p.click('[data-template="flight-list"]'); await p.editor();
  await p.click('#studioCanvas [data-module-id="list-flights"]'); await p.click('#easyPanel [data-easy="pieces"]', 'Take it apart'); await p.doc((d) => loose(d) === 7);
  // another row: the titles would stand over the wrong columns
  for (const [row, heads, said] of [['time', false, /The titles went/], ['line', undefined, /its own titles again/]]) {
    await pick('list-flights'); await p.click('#easyPanel [data-row-do="open"]'); await p.click('#easyPanel [data-row-do="ready"][data-row-of="' + row + '"]');
    const doc = await p.doc((d) => loose(d) === 0); assert.equal(list(doc).props.row.heads, heads, row); assert.match(await p.js(`document.querySelector('#studioToast').textContent`), said);
    if (row === 'line') assert.match(await over(), /Time[\s\S]*Status/);
    assert.equal(doc.modules.some((m) => m.id === 'list-flights__ground'), false);
    await p.click('#easyUndo'); assert.equal(list(await p.doc((d) => loose(d) === 7)).props.row.heads, 'apart');
  }
  // and so does the switch
  await pick('list-flights'); await p.click('#easyPanel [data-row-do="open"]'); await p.click('#easyPanel [data-onoff="row-heads"]'); let doc = await p.doc((d) => loose(d) === 0); assert.match(await over(), /Time/); await p.click('#easyUndo'); await p.doc((d) => loose(d) === 7);
  // a copy is a list of its own
  await s.sleep(500); await pick('list-flights'); await p.click('#easyPanel .easy-link', 'Back to the whole section'); await s.sleep(300);
  await p.click('#easyPanel [data-together="copy"]'); doc = await p.doc((d) => d.modules.filter((m) => m.type === 'flight-table').length === 2);
  const copy = list(doc, 1), mine = (d) => d.modules.filter((m) => m.section === d.modules.find((one) => one.id === copy.id).section && m.type === 'text').map((m) => m.props.text.en);
  assert.ok(mine(doc).includes('To') && copy.props.reads && copy.props.reads !== list(doc).props.reads, JSON.stringify([mine(doc), copy.props.reads]));
  await pick(copy.id); await p.click('#easyPanel [data-choice="direction"][data-value="arrivals"]'); doc = await p.doc((d) => mine(d).includes('From'));
  assert.equal(mine(doc).includes('To'), false); assert.ok(doc.modules.filter((m) => m.id.startsWith('list-flights__') && m.type === 'text').some((m) => m.props.text.en === 'To'), 'the first list still says To');
  assert.deepEqual(s.errors, []);
});

test('by hand: another layout of a check-in screen: the steps in pieces stand where the whole part would, and the message stays at the foot', { timeout: 240000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const p = s.studio, up = async () => { await p.js(`(function(){var b=document.querySelector('#easyPanel [data-easy="up"],#easyPanel [data-together="up"]');if(b)b.click();})()`); await s.sleep(500); };
  const lines = () => p.js(`(function(){var c=document.querySelector('#studioCanvas'),z=c.getBoundingClientRect(),out=[];c.querySelectorAll('.canvas-module').forEach(function(part){if(!/^desk-steps/.test(part.dataset.moduleId))return;part.querySelectorAll('span[lang],.fx-desk-what,.fx-desk-when,.is-second').forEach(function(n){if(n.querySelector('span'))return;var g=document.createRange();g.selectNodeContents(n);var b=g.getBoundingClientRect();out.push([n.textContent.trim(),Math.round((b.left+b.width/2-z.left)/z.width*1920),Math.round((b.top+b.height/2-z.top)/z.width*1920),Math.round(parseFloat(getComputedStyle(n).fontSize)/z.width*1920)]);});});return out;})()`);
  const spots = async () => { const out = {}; for (const way of ['side', 'counters-top', 'flights-top']) { await up(); await p.click('#easyPanel [data-choice="arrange"][data-value="' + way + '"]'); await p.until(way, `document.querySelector('#easyPanel [data-choice="arrange"][data-value="${way}"]').getAttribute('aria-pressed')==='true'`); await s.sleep(400); out[way] = await lines(); } return out; };
  await p.goto('/studio/?ap=YQM'); await p.start(); await p.click('[data-template="check-in"]'); await p.editor();
  const whole = await spots(); assert.ok(whole.side.length >= 3, JSON.stringify(whole));
  await p.click('#studioCanvas [data-module-id="desk-steps"]'); await p.click('#easyPanel [data-easy="pieces"]', 'Take it apart'); await p.doc((d) => d.modules.some((m) => m.id === 'desk-steps__online'));
  const pieces = await spots();
  for (const way of Object.keys(whole)) for (const [said, x, y, size] of whole[way]) {
    const near = pieces[way].filter((one) => one[0] === said).sort((a, b) => Math.hypot(a[1] - x, a[2] - y) - Math.hypot(b[1] - x, b[2] - y))[0];
    assert.ok(near && Math.hypot(near[1] - x, near[2] - y) < 14 && Math.abs(near[3] - size) <= 2, JSON.stringify([way, said, x, y, size, near]));
  }
  assert.deepEqual(s.errors, []);
});

test('by hand: What to do now in pieces at a gate with no flight: its sign and its words stand where the whole part has them', { timeout: 240000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const p = s.studio, seen = () => p.js(`(function(){var c=document.querySelector('#studioCanvas'),z=c.getBoundingClientRect(),out={};c.querySelectorAll('.canvas-module').forEach(function(part){if(!/^gate2-todo/.test(part.dataset.moduleId))return;part.querySelectorAll('.fx-symbol,.fx-todo-say').forEach(function(n){var b=n.getBoundingClientRect(),sign=n.classList.contains('fx-symbol'),w=sign?Math.min(b.width,b.height):0;if(!sign){var g=document.createRange();g.selectNodeContents(n);b=g.getBoundingClientRect();w=b.width;}out[sign?'sign':'words']=[Math.round((b.left+b.width/2-z.left)/z.width*1920),Math.round((b.top+b.height/2-z.top)/z.width*1920),Math.round(w/z.width*1920)];});});return out;})()`);
  const moment = async (words) => { await p.click('.easy-under-picture button', words); await s.sleep(600); };
  await p.goto('/studio/?ap=YQM'); await p.start(); await p.click('[data-template="gate-set"]'); await p.editor(); await p.click('#easySet [data-member]', 'Screen 2'); await p.until('the second screen', `document.querySelector('#easyName').value==='Gate, screen 2 of 3'`);
  await moment('No flight'); const whole = await seen(); assert.ok(whole.sign && whole.words, JSON.stringify(whole));
  await moment('Waiting'); await p.click('#studioCanvas [data-module-id="gate2-todo"]'); await p.click('#easyPanel [data-easy="pieces"]', 'Take it apart'); await p.until('in pieces', `!!document.querySelector('#studioCanvas [data-module-id="gate2-todo__icon"]')`);
  await moment('No flight'); const now = await seen();
  // (the words have room for a flight that went to another gate: their box is a little higher)
  for (const [one, near] of [['sign', 6], ['words', 30]]) assert.ok(now[one] && now[one].every((value, index) => Math.abs(value - whole[one][index]) <= near), one + ' ' + JSON.stringify([whole, now]));
  assert.deepEqual(s.errors, []);
});
