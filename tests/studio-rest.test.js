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
// (old: parts of older designs that can no longer be added, which have no recipe yet)
const ONE_THING = ['box', 'logo', 'image', 'city-photo', 'earth-map', 'counter-status', 'flight-assignment'];
const OLD = ['airport-header', 'gate-flight', 'boarding-state', 'belt-hero', 'destination-weather', 'weather', 'oversize-message'];

test('every kind of part comes apart, or is one thing and is named here', () => {
  const kinds = new Set(Object.values(Schema.MODULE_REGISTRY).flat().concat(Schema.BUILDING_BLOCKS).map((one) => one.type).concat(Object.values(Schema.OPEN_PARTS).flat()));
  const recipes = [...new Set([.../\n  const RECIPES = \{\n([\s\S]*?)\n  \};/.exec(read('fids-current/js/studio-apart.js'))[1].matchAll(/^    '?([a-z-]+)'?: function \(/gm)].map((one) => one[1]))];
  assert.ok(recipes.length >= 9, recipes.join(' '));
  assert.deepEqual([...kinds].filter((type) => recipes.indexOf(type) === -1 && ONE_THING.indexOf(type) === -1 && OLD.indexOf(type) === -1), [], 'a new kind of part needs a recipe');
  assert.deepEqual(ONE_THING.concat(OLD).filter((type) => !kinds.has(type) || recipes.indexOf(type) !== -1), [], 'and no name here is one of the past');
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

const IN_THE_PAGE = `(function () {
  var S = window.OrionStudioSchema, R = window.OrionStudioRender, T = window.OrionStudioTemplates, D = window.OrionStudioData, A = window.OrionStudioApart;
  var AIR = { id: 'yqm', iata: 'YQM', name: 'Greater Moncton', timezone: 'America/Moncton' };
  var said = function (key) { return { en: 'Have a good flight', fr: 'Bon vol' }; };
  var now = D.exampleNow('America/Moncton');
  var row = function (flight) { return D.withFacts([flight.flight, flight.city + (flight.airport ? ' (' + flight.airport + ')' : ''), flight.belt || flight.gate || '—', flight.time, flight.status], flight, []); };
  var departuresOf = function (moment) {
    var first = D.exampleMoment('YQM', moment); if (!first.length) return [];
    var rest = D.PREVIEW_FLIGHTS.departures.filter(function (flight) { return flight.flight !== first[0].flight && flight.status === 'On time'; }).slice(0, 3).map(function (flight) { return Object.assign({}, flight, { gate: first[0].gate }); });
    return first.concat(rest).map(function (flight, index) { return D.withFacts([flight.flight, flight.city + (flight.airport ? ' (' + flight.airport + ')' : ''), flight.gate || '\u2014', flight.time, flight.status], flight, index ? [] : D.exampleComing('YQM', flight)); });
  };
  window.ctx = function (family, language, moment, scene) {
    return { airport: AIR, family: family, language: language, languages: [language], turns: ['en', 'fr'], direction: language === 'ar' ? 'rtl' : 'ltr', scene: scene || 'default', clock: { time: '10:10am', time24: '10:10', date: 'Friday, January 1' },
      weather: { temperature: -2, unit: 'C', icon: 'overcast', code: 3, condition: 'Cloudy' }, destinationWeather: { temperature: 21, unit: 'C', icon: 'overcast', code: 3, condition: 'Cloudy' }, nowMs: now, flightNowMs: now, gate: '', belt: '', darkAt: function () { return false; }, gateMoves: moment === 'moved' ? [{ flight: 'PD 2370', city: 'Ottawa', to: '6' }] : [],
      rows: { departures: departuresOf(moment || 'waiting').concat(window.TWO ? D.PREVIEW_FLIGHTS.departures.concat(D.PREVIEW_FLIGHTS.departures).map(row) : []), arrivals: D.PREVIEW_FLIGHTS.arrivals.concat(window.TWO ? D.PREVIEW_FLIGHTS.arrivals.concat(D.PREVIEW_FLIGHTS.arrivals) : []).map(row) }, editing: false };
  };
  window.designOf = function (template, index, shape) {
    var made = T.make(template.screens[index], shape, said, 'AC'), doc = S.newDocument({ airport: AIR, family: template.family, blank: true, fromEmpty: true, id: 'doc', name: 'x' });
    Object.assign(doc.canvas, made.canvas); doc.modules = made.modules; doc.scenes = doc.scenes.concat(made.scenes.map(function (look) { return Object.assign({ label: look.id }, look); }));
    return S.normalizeDocument(doc);
  };
  var seenOf = function (node, host) { var all = 1; for (; node && node !== host; node = node.parentElement) all *= Number(getComputedStyle(node).opacity); return all; };
  // (words that do not fit the box they are in; letters reach a little under their line)
  var clipped = function (node, part) { var fit = node.closest('[data-fit]'); if (!fit || !part.contains(fit)) return 0; return Math.max(fit.scrollWidth - fit.clientWidth, fit.scrollHeight - fit.clientHeight - parseFloat(getComputedStyle(fit).fontSize) / 3); };
  window.draw = function (doc, context) {
    var host = document.createElement('div'); host.className = 'display-canvas'; host.dataset.direction = context.direction;
    host.style.cssText = 'position:fixed;left:0;top:0;margin:0;max-width:none;aspect-ratio:auto;z-index:-1;width:' + doc.canvas.width + 'px;height:' + doc.canvas.height + 'px'; host.style.setProperty('--canvas-w', String(doc.canvas.width));
    document.body.appendChild(host); host.innerHTML = R.canvasHTML(doc, context); R.fitText(host);
    var zero = host.getBoundingClientRect(), out = [];
    host.querySelectorAll('.canvas-module').forEach(function (part) {
      var walk = document.createTreeWalker(part, 4), node;
      while ((node = walk.nextNode())) {
        if (!node.textContent.trim()) continue;
        var range = document.createRange(); range.selectNodeContents(node);
        var box = range.getBoundingClientRect(), css = getComputedStyle(node.parentElement);
        if (!box.width || css.visibility === 'hidden') continue;
        out.push({ id: part.dataset.moduleId, says: node.textContent.trim(), x: box.left - zero.left, y: box.top - zero.top + box.height / 2, letters: parseFloat(css.fontSize), ink: css.color, weight: css.fontWeight, seen: seenOf(node.parentElement, host), high: box.height, fit: clipped(node.parentElement, part) });
      }
      var thing = function (says, its, ink, node) { if (its.width > 0.5 && its.height > 0.5) out.push({ id: part.dataset.moduleId, says: says, x: its.left - zero.left, y: its.top - zero.top + its.height / 2, letters: its.width, ink: ink, weight: '', seen: seenOf(node, host), high: its.height }); };
      // what is behind it: its own colour, or the box it became
      var ground = function (node, its) { var css = getComputedStyle(node), leant = node.classList.contains('is-leaned') && getComputedStyle(node, '::before'), colour = leant ? leant.content === 'none' || leant.clipPath === 'none' ? 'not slanted, 1)' : leant.backgroundColor : css.backgroundColor; if (colour && !/, 0\\)$/.test(colour) && colour !== 'transparent') thing('ground ' + colour.replace(/[\\d.]+\\)$/, function (one) { return /^rgba/.test(colour) ? Math.round(Number(one.slice(0, -1)) * 20) / 20 + ')' : one; }), its || node.getBoundingClientRect(), '', node); };
      ground(part); part.querySelectorAll(/__line-/.test(part.dataset.moduleId) ? '.none' : '.fx-boxfill,.fx-cols,.fx-page,.fx-text,.fx-desk,.ck-line').forEach(function (node) { ground(node); });
      // a sign stands in the middle of its place, as large as that lets it
      var held = function (node, ratio) { var b = node.getBoundingClientRect(), w = Math.min(b.width, b.height * ratio), h = w / ratio, to = getComputedStyle(node).objectPosition || '', x = /^0/.test(to) ? 0 : /^100/.test(to) ? 1 : 0.5; return { left: b.left + (b.width - w) * x, top: b.top + (b.height - h) / 2, width: w, height: h }; };
      part.querySelectorAll('.fx-symbol').forEach(function (node) { thing('sign ' + (/url\\(([^)]*)/.exec(getComputedStyle(node).maskImage || getComputedStyle(node).webkitMaskImage) || ['', node.className])[1].slice(-40), held(node, 1), getComputedStyle(node).color, node); });
      part.querySelectorAll('.fx-craft-art img,.fx-piece-plane').forEach(function (node) { thing('plane ' + node.getAttribute('src').split('?')[0].slice(-24), held(node, node.naturalWidth / node.naturalHeight || 4), '', node); });
      part.querySelectorAll('.fx-desk svg,.fx-desk-alone svg').forEach(function (node) { thing('art ' + node.innerHTML.length, held(node, 1), '', node); });
      part.querySelectorAll('.fx-desk-next').forEach(function (node) { var b = node.getBoundingClientRect(); thing('arrow', { left: b.left, top: b.top + b.height / 2 - 1, width: b.width, height: 2 }, '', node); });
      part.querySelectorAll('.fx-step.is-now,.fx-piece-light').forEach(function (node) { var css = getComputedStyle(node); thing('light', node.getBoundingClientRect(), css.backgroundColor + (css.boxShadow === 'none' ? '' : ' ring'), node); });
      part.querySelectorAll('.fx-step').forEach(function (node) {
        var css = getComputedStyle(node, '::after'), b = node.getBoundingClientRect(); if (css.content === 'none' || !parseFloat(css.width) || !parseFloat(css.height)) return;
        var left = css.left !== 'auto' ? parseFloat(css.left) : b.width - parseFloat(css.right) - parseFloat(css.width), m = /matrix\\(([^)]*)/.exec(css.transform), by = m ? m[1].split(',').map(Number) : [1, 0, 0, 1, 0, 0];
        thing('line', { left: b.left + left + by[4], top: b.top + parseFloat(css.top) + by[5], width: parseFloat(css.width), height: parseFloat(css.height) }, '', node);
      });
      if (part.dataset.moduleType === 'box' && /__line-/.test(part.dataset.moduleId)) { var fill = part.querySelector('.fx-boxfill'), b = part.getBoundingClientRect(), cut = (/inset\\(([^)]*)/.exec(getComputedStyle(fill).clipPath) || ['', '0 0 0 0'])[1].split(' ').map(function (one) { return parseFloat(one) / 100 || 0; }); while (cut.length < 4) cut.push(cut[cut.length - 2] || 0); thing('line', { left: b.left + b.width * cut[3], top: b.top + b.height * cut[0], width: b.width * (1 - cut[1] - cut[3]), height: b.height * (1 - cut[0] - cut[2]) }, '', part); }
      part.querySelectorAll('.wx-icon').forEach(function (icon) { var box = icon.getBoundingClientRect(); out.push({ id: part.dataset.moduleId, says: 'the sky', x: box.left - zero.left, y: box.top - zero.top + box.height / 2, letters: box.width, ink: '', weight: '' }); });
    });
    host.remove();
    return out;
  };
  // what is not where it was, or not as it was (the title of the later flights
  // is words of their own now: those are never faint)
  window.moved = function (before, after, down) {
    var left = after.slice(), out = [];
    before.forEach(function (one) {
      var at = left.findIndex(function (other) { if (other.says === one.says && /__(col|gateword)/.test(other.id) && one.letters < 19.2) return Math.abs(other.y - one.y) <= 2 && other.fit <= Math.max(3, one.fit) && other.letters / one.letters > 0.92 && other.letters < 19.3; return other.says === one.says && Math.abs(other.x - one.x) <= 2 && Math.abs(other.y - one.y) <= (down || 2) && (Math.abs(other.letters / one.letters - 1) <= 0.02 || /__(col|gateword)/.test(other.id) && one.letters < 19.2 && other.letters / one.letters > 0.92 && other.letters <= 19.3 || one.says === 'line' && Math.abs(other.letters - one.letters) < 1) && other.ink === one.ink && other.weight === one.weight && (Math.abs(other.seen - one.seen) < 0.03 || /later__title$/.test(other.id) && other.seen === 1) && Math.abs(other.high - one.high) <= Math.max(3, one.high * 0.02, one.letters < 19.2 ? 8 : 0) && (other.fit || 0) <= Math.max(3, one.fit || 0); });
      if (at < 0) out.push([one, left.filter(function (other) { return other.says === one.says; })[0] || 'gone']); else left.splice(at, 1);
    });
    return out.concat(left.map(function (one) { return ['new', one]; }));
  };
  window.apart = function (doc, id, context) { var made = A.plan(doc, id, function (scene) { return [Object.assign({}, context, { scene: scene })]; }, document); if (!made) return null; var ids = A.put(doc, id, made); doc.modules.forEach(function (one) { if (!one.section && Object.keys(ids).some(function (role) { return ids[role] === one.id; })) one.section = 's1'; }); doc.sections = [{ id: 's1', name: 'x' }]; return { made: made, ids: ids }; };
  return true;
})()`;

test('the lists, the steps of a flight, what to do now and the aeroplane, whole and apart: nothing moves and nothing changes', { timeout: 300000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const p = s.studio;
  await p.goto('/studio/?ap=YQM'); await p.start(); await p.js(IN_THE_PAGE); await p.js('document.fonts.ready.then(function(){return true;})');
  const found = await p.js(`(function () {
    var out = { taken: 0, kinds: {}, wrong: [] }, T = window.OrionStudioTemplates, A = window.OrionStudioApart, S = window.OrionStudioSchema;
    // (as they are; with lists of several pages; a narrow aeroplane; a pale screen; on the clear
    // ground in the yellow of an airline)
    ['', 'pages', 'narrow', 'pale', 'yellow'].forEach(function (way) { var two = way === 'pages'; window.TWO = two; T.LIST.filter(function (one) { return one.family !== 'checkin' && (!two || one.family !== 'gids') && (!way || two || one.family === 'gids'); }).forEach(function (template) {
      template.screens.forEach(function (screen, index) { ['wide', 'tall'].forEach(function (shape) { ['en', 'fr', 'ja', 'ar'].forEach(function (language) {
        var whole = designOf(template, index, shape), context = ctx(template.family, language);
        whole.modules.forEach(function (one) { if (/table/.test(one.type) && !one.props.later && !S.rowOf(one.type, one.props.row)) one.props.row = T.readyRow('line', shape, []); });
        if (way === 'pale') { Object.assign(whole.canvas, { background: '#eef2f6', backgroundImage: '' }); delete whole.canvas.backgroundFrom; whole.modules.forEach(function (one) { if (['box', 'image', 'city-photo'].indexOf(one.type) !== -1) one.enabled = false; }); } if (way === 'narrow') whole.modules.forEach(function (one) { if (one.props.shows === 'aircraft') one.layout.w *= 0.5; });
        if (way === 'yellow') { context.turns = [language]; context.rows.departures[0][0] = 'TR 7995'; whole.modules.forEach(function (one) { if (['todo', 'steps', 'aircraft'].indexOf(one.props.shows) !== -1) one.props.surface = 'glass'; }); }
        var before = draw(whole, context);
        whole.modules.forEach(function (part) {
          if (way === 'narrow' && part.props.shows !== 'aircraft') return;
          if (part.enabled === false || !(/table/.test(part.type) || ['todo', 'steps', 'aircraft'].indexOf(part.props.shows) !== -1) || !A.can(part, template.family, null)) return;
          var doc = JSON.parse(JSON.stringify(whole)), its = apart(doc, part.id, context), name = [part.id, shape, language, way];
          if (!its) { out.wrong.push(name.concat(['is one thing'])); return; }
          out.taken += 1; its.made.pieces.forEach(function (one) { if (one.props.joins && !/^(aircraft (boarding|closes|departure)|boarding (closes|departure)|closes departure)$/.test(one.props.joins)) out.wrong.push(name.concat([one.props.joins])); }); out.parted = out.parted || its.made.pieces.some(function (one) { return one.props.stand === 'over' && one.props.only === 'under' && one.props.shows === 'aircraft'; }); var kind = part.type + ' ' + (part.props.shows || (part.props.later ? 'later' : '')), roles = Object.keys(its.ids).join(' '); if (roles.length > (out.kinds[kind] || '').length) out.kinds[kind] = roles;
          var mine = function (one) { return one.id === part.id || one.id.indexOf(part.id + '__') === 0; }, was = before.filter(mine);
          // (beside the number of a page the last title had a size of its own: as a part it has that of the others)
          var same = function (level) { var bad = moved(was, draw(doc, context).filter(mine), shape === 'tall' ? 4 : 2).filter(function (one) { return !two || !/__colstatus$/.test((one[1] || {}).id || ''); }); if (bad.length) out.wrong.push(name.concat([level, bad.length, bad[0]])); };
          same('one');
          Object.keys(its.ids).forEach(function (role) { var one = doc.modules.find(function (m) { return m.id === its.ids[role]; }); if (/table/.test(one.type) || !A.can(one, template.family, null)) return; var more = apart(doc, one.id, context); if (!more) out.wrong.push([one.id, shape, language, 'offered, and is one thing']); else out.kinds[kind + ' > ' + role] = Object.keys(more.ids).join(' '); });
          same('two');
        });
      }); }); });
    }); });
    return out;
  })()`);
  assert.deepEqual(found.wrong, []);
  assert.ok(found.taken >= 120, 'parts taken apart: ' + found.taken); assert.ok(found.parted, 'and a plane whose last line stands on two');
  assert.match(found.kinds['flight-table '], /^list ground .*colto .*gateword .*colstatus page$/);
  assert.match(found.kinds['flight-piece steps'], /^box aircraft line-aircraft boarding line-boarding closes line-closes departure/);
  assert.equal(found.kinds['flight-piece steps > boarding'], 'light icon title value');
  assert.match(found.kinds['flight-piece todo'], /^box icon value/); assert.match(found.kinds['flight-piece aircraft'], /^box icon title value under/); assert.equal(found.kinds['flight-table later'], 'box list title');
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
        if (['todo', 'steps', 'aircraft'].indexOf(part.props.shows) === -1 || !A.can(part, 'gids', null)) return;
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
