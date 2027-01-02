'use strict';
// THE BOARDS AS THEY HANG NOW, AS TEMPLATES IN LOOSE PIECES (v24335): the gate, the
// flight list and the baggage board, each thing of them a part that staff can move,
// colour or take off. What a screen could not say before, and those boards do:
//   a row     the code of the airport, the weather there, the new time beside the
//             planned one, the airline as its own logo, and the whole row in the
//             colour of what it says
//   a box     in the colours of the airport, with the light in its middle
//   words     a title as it is written; a welcome with the name of the city
//   by hand   each template on a TV; the list turned to arrivals; a final call
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { open } = require('./render/studio-browser.js');

globalThis.BoardStrings = require('../fids-current/js/board-strings.js');
const SHARED = {};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../fids-current/js/shared-names.js'), 'utf8'), { window: SHARED });
Object.assign(globalThis, SHARED);
const Schema = require('../fids-current/js/studio-schema.js');
const Render = require('../fids-current/js/studio-render.js');
const Data = require('../fids-current/js/studio-data.js');
const Templates = require('../fids-current/js/studio-templates.js');
const WORKER = fs.readFileSync(path.join(__dirname, '../workers/fids-proxy.js'), 'utf8');
const plain = (value) => JSON.parse(JSON.stringify(value));
const ROWS = (() => {
  const from = WORKER.indexOf('const STUDIO_ROW = {'), to = WORKER.indexOf('__name(studioBehind, "studioBehind");');
  return vm.runInNewContext('(function(){function studioRefuse(msg){throw new Error(msg);}function __name(f){return f;}function studioPicture(v){return v;}' + WORKER.slice(from, to) + 'return {STUDIO_ROW:STUDIO_ROW,studioRow:studioRow};})()');
})();
const part = (shows, x, w, more) => Object.assign({ shows, x, y: 20, w, h: 60 }, more);
const FULL = { parts: [part('logo', 1, 4), part('airline', 6, 13, { art: true }), part('flight', 20, 9), part('weather', 30, 8), part('city', 39, 14), part('code', 54, 5), part('gate', 60, 4), part('time', 65, 9), part('revised', 75, 9), part('status', 86, 13, { align: 'right' })], states: true, ground: '#003d6b', ground2: '#00264a' };
const FLIGHTS = [
  { row: ['AC 7995', 'Montréal (YUL)', '1', '10:45 AM', 'On time'], facts: { code: 'YUL', board: { time: '10:45', upd: null } } },
  { row: ['PD 2370', 'Ottawa (YOW)', '3', '11:20 AM', 'Delayed'], facts: { code: 'YOW', board: { time: '10:20', upd: '11:20' } } },
  { row: ['WS 813', 'Calgary (YYC)', '2', '11:30 AM', 'Cancelled'], facts: { code: 'YYC', board: { time: '11:30', upd: null } } },
  { row: ['AC 649', 'Toronto (YYZ)', '4', '1:30 PM', 'Final call'], facts: { code: 'YYZ', board: { time: '13:30', upd: null } } }
].map((one) => Object.assign(one.row.slice(), { facts: one.facts }));
const SKY = { YUL: { temperature: -4, code: 3, unit: 'C' }, YOW: { temperature: 0, code: 0, unit: 'C' } };
const drawn = (row, more) => Render.moduleContent({ id: 'm1', type: 'flight-table', enabled: true, props: { maxRows: 6, sort: 'manual', row }, layout: { x: 0, y: 16, w: 100, h: 60 } },
  Object.assign({ family: 'fids', airport: { iata: 'YQM' }, language: 'en', direction: 'ltr', nowMs: 0, screenShape: { width: 1920, height: 1080 }, rows: { departures: FLIGHTS, arrivals: FLIGHTS }, weatherOf: (code) => SKY[code] || null }, more));
const rowsOf = (html) => html.split('<div class="fx-row').slice(1).filter((row) => row.includes('fx-part'));
const cell = (row, fact) => (new RegExp('<span class="fx-part is-' + fact + '[\\s\\S]*?(?=<span class="fx-part|</div>|$)').exec(row) || [''])[0];
const said = (html) => { let out = '', inside = false; for (const letter of html) { if (letter === '<') inside = true; else if (letter === '>') inside = false; else if (!inside) out += letter; } return out.trim(); };

test('a row has the same new things on the page and on the server, and nothing else beside them', () => {
  const page = plain(Schema.rowOf('flight-table', FULL));
  assert.deepEqual(plain(ROWS.studioRow(FULL, 'flight-table', 'Module 1')), page);
  assert.deepEqual([page.parts.length, page.states, page.parts.find((one) => one.shows === 'airline').art], [10, true, true]);
  // (a logo in letters is of the airline alone; nothing but yes is kept)
  const odd = Object.assign(plain(FULL), { states: 'yes' }); odd.parts[2].art = true; odd.parts[1].art = 1;
  for (const its of [Schema.rowOf('flight-table', odd), ROWS.studioRow(odd, 'flight-table', 'Module 1')]) { assert.ok(!('states' in its)); assert.ok(its.parts.every((one) => !('art' in one))); }
  assert.deepEqual(plain(ROWS.STUDIO_ROW.facts), plain(Schema.ROW_FACTS));
  const narrow = plain(FULL); narrow.parts.find((one) => one.shows === 'revised').w = 4; const wide = [Schema.rowOf('flight-table', narrow), ROWS.studioRow(narrow, 'flight-table', 'Module 1')].map((its) => its.parts.find((one) => one.shows === 'revised').w); assert.deepEqual(wide, [8, 8], 'never so narrow that the new time cannot be read');
});

test('the code, the weather and the new time of each flight; where one is not known, a line and no word', () => {
  const rows = rowsOf(drawn(FULL)); assert.equal(rows.length, 4);
  assert.deepEqual(rows.map((row) => said(cell(row, 'code'))), ['YUL', 'YOW', 'YYC', 'YYZ']);
  assert.deepEqual(rows.map((row) => said(cell(row, 'weather'))), ['-4°C', '0°C', '—', '—']); assert.match(cell(rows[0], 'weather'), /<svg|<img/, 'with its picture');
  // the planned time stands beside the new one; without that column the time is the one that counts
  assert.deepEqual(rows.map((row) => [said(cell(row, 'time')), said(cell(row, 'revised'))]), [['10:45am', '—'], ['10:20am', '11:20am'], ['11:30am', '—'], ['1:30pm', '—']]);
  const less = Object.assign(plain(FULL), {}); less.parts = less.parts.filter((one) => one.shows !== 'revised'); assert.match(said(cell(rowsOf(drawn(less))[1], 'time')), /^11:20/);
  assert.equal(said(cell(rowsOf(drawn(FULL, { weatherOf: undefined }))[0], 'weather')), '—', 'a TV that has read none yet');
});

test('the whole row in the colour of what it says, as on the boards, and its words are read on it', () => {
  const grounds = (row) => rowsOf(drawn(row)).map((one) => /style="background:([^;]+);color:([^"]+)"/.exec(one).slice(1, 3));
  assert.deepEqual(grounds(FULL), [['#003d6b', '#ffffff'], ['#edbb00', '#102437'], ['#a50d24', '#ffffff'], ['#f28c00', '#102437']]);
  const calm = plain(FULL); delete calm.states; assert.deepEqual(grounds(calm).map((one) => one[0]), ['#003d6b', '#00264a', '#003d6b', '#00264a']);
  // what the boards themselves have (css/flight-display.css)
  const css = fs.readFileSync(path.join(__dirname, '../fids-current/css/display-overrides.css'), 'utf8').toLowerCase() + fs.readFileSync(path.join(__dirname, '../fids-current/css/flight-display.css'), 'utf8').toLowerCase(); ['#edbb00', '#f28c00', '#a50d24', '#a61b2b'].forEach((colour) => assert.ok(css.includes(colour), colour));
  // the weather is drawn dark on a light row only
  assert.deepEqual(rowsOf(drawn(FULL)).map((row) => row.startsWith(' has-dark-ink')), [false, true, false, true]);
  const none = plain(FULL); none.parts = none.parts.filter((one) => one.shows !== 'weather'); assert.ok(rowsOf(drawn(none)).every((row) => !row.startsWith(' has-dark-ink')), 'and a row without it is as it always was');
});

test('the airline as its own logo in the cut that is read on the row; one without such a logo keeps its name', () => {
  const art = (flight, row) => cell(rowsOf(drawn(Object.assign(plain(FULL), row), { rows: { departures: [Object.assign([flight, 'Toronto (YYZ)', '4', '1:30 PM', 'On time'], { facts: { code: 'YYZ' } })], arrivals: [] } }))[0], 'airline');
  const dark = art('AC 649'), pale = art('AC 649', { ground: '#ffffff', ground2: '#ffffff' }), file = (html) => (/<img src="([^"]+)"/.exec(html) || [])[1];
  assert.ok(file(dark) && file(pale)); assert.notEqual(file(dark), file(pale), 'light on dark and dark on light'); for (const src of [file(dark), file(pale)]) assert.ok(fs.existsSync(path.join(__dirname, '../fids-current', src.split('?')[0])), src);
  assert.match(dark, /alt="Air Canada"/i); const code = Object.keys(SHARED.FIDS_SHARED_AIRLINE).find((one) => /^[A-Z]{2}$/.test(one) && !file(art(one + ' 100'))), none = art(code + ' 100'); assert.ok(code); assert.ok(said(none).length > 2, code + ': ' + none);
});

test('a box in the colours of the airport: a light in its middle, and what stands on it is read there', () => {
  const box = (props, more) => Render.moduleContent({ id: 'b', type: 'box', enabled: true, props, layout: { x: 0, y: 0, w: 100, h: 12 } }, Object.assign({ family: 'fids', airport: { iata: 'YQM' }, language: 'en', canvas: { width: 1920, height: 1080 }, screenShape: { width: 1920, height: 1080 } }, more));
  const airport = box({ fillFrom: 'airport' }), green = box({ fill: '#2b7350', lit: true }), flat = box({ fill: '#2b7350' });
  for (const one of [airport, green]) assert.match(one, /is-airports/); assert.doesNotMatch(flat, /is-airports/); assert.match(green, /#2b7350/); assert.match(airport, /--ck-b1/); assert.notEqual(airport, green);
  // dark letters in the light, white ones on both sides of it
  const AIR = { id: 'yqm', iata: 'YQM', name: 'Greater Moncton', timezone: 'America/Moncton' }, size = { width: 1920, height: 1080 }, clockAt = (props, x) => { const doc = Schema.newDocument({ airport: AIR, family: 'fids', blank: true, fromEmpty: true, id: 'one', name: 'One' }); doc.modules = [{ id: 'b', type: 'box', enabled: true, order: 0, layout: { x: 0, y: 0, w: 100, h: 12 }, props }, { id: 'c', type: 'clock', enabled: true, order: 1, layout: { x, y: 2, w: 12, h: 8 }, props: { size: 3 } }]; return (/color:(#[0-9a-f]{6})/.exec(Render.canvasHTML(Schema.normalizeDocument(doc), { family: 'fids', airport: AIR, language: 'en', languages: ['en'], direction: 'ltr', strictWords: true, nowMs: 0, flightNowMs: 0, canvas: size, screenShape: size, rows: { departures: [], arrivals: [] }, clock: { time: '10:10am', time24: '10:10', date: 'x', minutes: 610 } }).split('data-module-id="c"')[1]) || [])[1]; };
  for (const props of [{ fill: '#2b7350', lit: true }, { fillFrom: 'airport' }]) assert.deepEqual([3, 44, 82].map((x) => clockAt(props, x)), ['#ffffff', '#0b2545', '#ffffff']);
  assert.equal(clockAt({ fill: '#2b7350' }, 44), '#ffffff', 'with no light, white in the middle too');
  assert.equal(Schema.isBand('box', { lit: true, fillFrom: 'airline' }), false, 'in the colour of an airline it has no light'); assert.equal(Schema.isBand('text', { lit: true }), false);
  const rules = WORKER.slice(WORKER.indexOf('const STUDIO_PROP_RULES'), WORKER.indexOf('const STUDIO_ROW =')); assert.match(rules, /lit: \{ yes: true \}/); assert.match(rules, /"card", "airport"\]/);
});

test('a title as it is written where staff chose so, in capitals otherwise; the welcome has the name of the city as a name', () => {
  const title = (props) => said(Render.moduleContent({ id: 't', type: 'flight-piece', enabled: true, props: Object.assign({ shows: 'time', only: 'title', size: 2 }, props), layout: { x: 2, y: 2, w: 30, h: 5 } }, { family: 'gids', airport: { iata: 'YQM' }, language: 'en', languages: ['en'], direction: 'ltr', strictWords: true, nowMs: 0, flightNowMs: 0, canvas: { width: 1920, height: 1080 }, screenShape: { width: 1920, height: 1080 }, rows: { departures: FLIGHTS, arrivals: [] }, clock: { time: '10:10am', date: '' } }));
  assert.equal(title({ uppercase: false }), 'Departure'); assert.equal(title({}), 'DEPARTURE');
  const NINE = ['en', 'fr', 'es', 'de', 'it', 'pt', 'ja', 'zh', 'ar'], welcome = BoardStrings.STR.greetCity, old = BoardStrings.STR.tickerPickWelcome;
  NINE.forEach((lang) => { assert.match(welcome[lang], /\{CITY\}/, lang); if (old && old[lang]) assert.equal(welcome[lang].replace(/\s/g, '').toLocaleUpperCase(), old[lang].replace(/\s/g, '').toLocaleUpperCase(), lang + ': the words the boards have already'); });
  assert.deepEqual(['MONCTON', 'ST. JOHN\'S', 'QUÉBEC CITY'].map(Data.asName).map((name) => name === name.toLocaleUpperCase()), [false, false, false]); assert.equal(Data.asName('MONCTON'), 'Moncton');
});

test('the small things on those boards can be as low as they are there; a picture cannot', () => {
  const low = (type, props) => { const doc = Schema.normalizeDocument(Object.assign(Schema.newDocument({ airport: { id: 'yqm', iata: 'YQM' }, family: 'gids', blank: true, fromEmpty: true, id: 'x', name: 'x' }), { modules: [{ id: 'one', type, enabled: true, order: 1, props, layout: { x: 5, y: 5, w: 20, h: 1.7 } }] })); return doc.modules[0].layout.h; };
  assert.deepEqual([low('flight-piece', { shows: 'gate', only: 'title' }), low('clock', {}), low('text', { text: 'x' })], [1.7, 1.7, 1.7]); assert.equal(Schema.leastSide('image'), 4);
});

test('a TV reads the weather of each place once, four at a time, and that of a flight that comes meanwhile too', async () => {
  const PLAYER = fs.readFileSync(path.join(__dirname, '../fids-current/js/studio-player.js'), 'utf8'), lift = (name) => new RegExp('\\n  function ' + name + '\\([^]*?\\n  \\}\\n').exec(PLAYER)[0];
  let flights = ['YUL', 'YOW', 'YYC', 'YYZ', 'YHZ'], busy = 0, most = 0; const asked = [], wait = [];
  const box = { Schema, Promise, Date, documentModel: { family: 'fids', modules: [{ id: 'list', type: 'flight-table', props: { row: FULL } }], scenes: [] }, weatherAt: {}, baseRows: () => flights, placeCode: (row) => row,
    weatherFor: (code) => { asked.push(code); busy += 1; most = Math.max(most, busy); return new Promise((done) => wait.push(() => { busy -= 1; box.weatherAt[code] = { reading: null, next: Date.now() + 60000 }; done(null); })); }, drawFrame: () => box.followPlaces() };
  vm.createContext(box); vm.runInContext("let placesKnown = '', placesAsked = null;" + lift('followPlaces') + lift('rowPlaces') + lift('readPlaces'), box);
  const settle = async () => { for (let turn = 0; turn < 40; turn += 1) { while (wait.length) wait.shift()(); await new Promise((done) => setImmediate(done)); } };
  box.followPlaces(); assert.deepEqual([asked.length, most], [4, 4]); flights = flights.concat('YDF'); box.followPlaces(); await settle();
  assert.deepEqual(asked.slice().sort(), ['YDF', 'YHZ', 'YOW', 'YUL', 'YYC', 'YYZ']); assert.equal(most, 4); box.followPlaces(); await settle(); assert.equal(asked.length, 6, 'and not again');
  delete box.documentModel.modules[0].props.row; box.weatherAt = {}; box.followPlaces(); await settle(); assert.equal(asked.length, 6, 'a list without weather asks for none');
});

test('the weather here asks nothing about the city of a flight; the weather there does', () => {
  const PLAYER = fs.readFileSync(path.join(__dirname, '../fids-current/js/studio-player.js'), 'utf8');
  const box = { documentModel: { modules: [] } }; vm.createContext(box); vm.runInContext(/\n  function wantsPlace\([^]*?\n  \}\n/.exec(PLAYER)[0], box);
  const asks = (...props) => { box.documentModel.modules = props.map((one) => ({ type: 'flight-piece', props: one })); return box.wantsPlace(['destination-weather', 'flight-piece']); };
  assert.equal(asks({ shows: 'weather', here: true }, { shows: 'weather', here: true, only: 'icon' }, { shows: 'city' }), false);
  assert.equal(asks({ shows: 'weather', here: true }, { shows: 'weather' }), true);
  box.documentModel.modules = [{ type: 'destination-weather', props: {} }]; assert.equal(box.wantsPlace(['destination-weather', 'flight-piece']), true);
});

test('an empty list has the colour of its rows, and adverts with nothing to say leave the screen quiet', () => {
  const none = drawn(FULL, { rows: { departures: [], arrivals: [] } }); assert.match(none, /class="fx-empty" data-fit style="background:#003d6b;color:#ffffff"/);
  const pale = drawn(Object.assign(plain(FULL), { ground: '#ffffff', ground2: '#eeeeee' }), { rows: { departures: [], arrivals: [] } }); assert.match(pale, /class="fx-empty" data-fit style="background:#ffffff;color:#(?!ffffff)/);
  const older = plain(FULL); delete older.ground; delete older.ground2; assert.match(drawn(older, { rows: { departures: [], arrivals: [] } }), /class="fx-empty" data-fit>/, 'rows with no colour of their own: as it was');
  const advert = (props) => Render.moduleContent({ id: 'a', type: 'advertisement', enabled: true, props, layout: { x: 20, y: 20, w: 40, h: 40 } }, { family: 'gids', airport: { iata: 'YQM' }, language: 'en', languages: ['en'], direction: 'ltr', canvas: { width: 1920, height: 1080 }, screenShape: { width: 1920, height: 1080 }, rows: { departures: FLIGHTS, arrivals: [] }, clock: { time: '10:10am', date: '' } });
  assert.equal(said(advert({ quiet: true })), ''); assert.match(said(advert({ quiet: true, headline: 'Hello' })), /Hello/);
});

test('by hand: the gate as it hangs now is on a TV with every thing loose; a final call is said with the middle taken off', { timeout: 300000 }, async (t) => {
  const s = await open(t, { width: 1680, height: 1000, brain: true });
  if (!s) return;
  const p = s.studio; await p.goto('/studio/?ap=YQM'); await p.start(); await p.click('[data-template="gate-board"]'); await p.editor();
  assert.ok(await p.js(`document.querySelectorAll('#studioCanvas [data-module-id]').length`) > 40, 'in loose pieces');
  assert.equal(await p.js(`[].filter.call(document.querySelectorAll('#studioCanvas [data-fit]'),function(n){return n.scrollWidth-n.clientWidth>1;}).length`), 0, 'nothing is cut');
  // what to do now is in the looks of a flight that boards: it comes apart from the usual one
  await p.js(`document.querySelectorAll('#easyPanel details').forEach(function(d){d.open=true;})`);
  await p.click('.easy-under-picture button', 'Boarding'); await p.until('the words of boarding', `!!document.querySelector('#studioCanvas [data-module-id="cardmiddle-todo"]')`);
  const todo = '#studioCanvas [data-module-id="cardmiddle-todo"]'; await p.click(todo); await p.until('the whole middle is picked first', `/The middle/.test(document.querySelector('#easyPanel').innerText)`); await s.sleep(500); await p.click(todo); await p.click('#easyPanel [data-easy="pieces"]', 'Take it apart'); await p.until('its pieces', `document.querySelectorAll('#studioCanvas [data-module-id^="cardmiddle-todo__"]').length>=2`);
  const doc = await p.saved(), pieces = doc.modules.filter((one) => one.id.startsWith('cardmiddle-todo__')); assert.ok(pieces.length >= 2); assert.ok(pieces.every((one) => one.enabled === false), 'away in the usual look, as it was');
  // all of the middle off: the screen says a final call by itself
  const bare = plain(doc); bare.modules = bare.modules.filter((one) => !/^(cardmiddle|cardstatus)/.test(one.id) && !/status/.test(one.props.shows || '')); bare.scenes.forEach((scene) => { Object.keys(scene.overrides || {}).forEach((id) => { if (!bare.modules.some((one) => one.id === id)) delete scene.overrides[id]; }); }); bare.sections = (bare.sections || []).filter((one) => bare.modules.filter((its) => its.section === one.id).length > 1); bare.modules.forEach((one) => { if (one.section && !bare.sections.some((its) => its.id === one.section)) delete one.section; });
  const put = await s.staff('PUT', '/api/studio/designs/YQM/' + bare.id, { document: bare }); assert.equal(put.status, 200, JSON.stringify(put.json));
  await p.js('localStorage.removeItem("orion_studio_documents:v1:yqm")'); await p.goto('/studio/?design=' + bare.id); await p.editor();
  await p.click('#easyPutOn'); await p.click('[data-tv-code="GATE44"]'); await p.click('#easyDialog .easy-go'); await p.title('Done'); await p.click('#easyDialog button');
  const tv = await s.tv('GATE44', '10:05:00'); await tv.until('the flight', `/AC ?7995/.test(document.body.innerText)`); assert.equal(await tv.js(`!!document.querySelector('.cm-always')`), false);
  // (the same flight with six minutes to go: at Moncton the clock says a final call)
  await tv.js(`localStorage.setItem('flights',JSON.stringify({dep:[['AC 7995','Montréal','YUL','4',6,'OnTime']],arr:[]}))`);
  const late = await s.tv('GATE44', '10:49:00'); await late.until('a final call, said by the screen itself', `/final call/i.test((document.querySelector('.cm-always.is-final')||{}).innerText||'')`); await late.js(`localStorage.removeItem('flights')`);
  assert.deepEqual(s.errors, []);
});

test('by hand: the flight list as it hangs now wears the colour of the airport, turns to arrivals with its sign, and a TV has the weather of each place', { timeout: 300000 }, async (t) => {
  const s = await open(t, { width: 1680, height: 1000, brain: true });
  if (!s) return;
  const p = s.studio; await p.goto('/studio/?ap=YQM'); await p.start(); await p.click('[data-template="flight-board"]'); await p.editor();
  const sign = `(document.querySelector('#studioCanvas [data-module-type="sign"]')||{}).innerHTML||''`; assert.match(await p.js(sign), /takeoff/);
  await p.click('#studioCanvas [data-module-id="board-flights"]'); await p.click('#easyPanel [data-choice="direction"][data-value="arrivals"]'); await p.until('the sign of a landing', `/landing/.test(${sign})`);
  await p.click('#easyUndo'); await p.until('and back in one step', `/takeoff/.test(${sign})`); assert.match(await p.js(`document.querySelector('#studioCanvas').innerText`), /Departures/);
  await p.click('#studioCanvas [data-module-id="board-flights"]'); await p.click('#easyPanel [data-onoff="big"]').catch(() => {}); const doc = await p.saved(), list = doc.modules.find((one) => one.id === 'board-flights'); assert.equal(list.props.row.states, true); assert.ok(list.props.row.parts.length >= 9);
  await p.js(`(function(){var b=document.querySelector('#easyPanel [data-easy="up"]');if(b)b.click();})()`);
  await p.click('#easyPutOn'); await p.click('[data-tv-code="HALL22"]'); await p.click('#easyDialog .easy-go'); await p.title('Done'); await p.click('#easyDialog button');
  const tv = await s.tv('HALL22', '10:00:00'); await tv.until('the weather of the places', `[].filter.call(document.querySelectorAll('.fx-row .is-weather'),function(n){return /-10°/.test(n.textContent);}).length>2`);
  assert.ok(await tv.js(`document.querySelectorAll('.fx-row .is-airline img').length`) > 2, 'the airlines as their logos');
  assert.deepEqual(s.errors, []);
});

test('by hand: the flight list starts with the colour the airport gave its own, and each new thing of a row goes off and on', { timeout: 300000 }, async (t) => {
  const s = await open(t, { width: 1680, height: 1000, brain: true });
  if (!s) return;
  const look = { schema: 'orion.airport-display-studio', schemaVersion: 1, id: 'flight-list', name: 'Ours', family: 'fids', base: 'board', changes: { v: 1, band: '#2b7350' }, modules: [] };
  for (const [way, where, body] of [['PUT', '', { document: look }], ['POST', '/publish', ''], ['POST', '/main', { on: true }]]) { const answer = await s.staff(way, '/api/studio/designs/YQM/flight-list' + where, body); assert.equal(answer.status, 200, way + where + ' ' + JSON.stringify(answer.json)); }
  const p = s.studio; await p.goto('/studio/?ap=YQM'); await p.start(); await p.click('[data-template="flight-board"]'); await p.editor();
  assert.ok(await p.js(`[].filter.call(document.querySelectorAll('#studioCanvas .fx-part.is-weather'),function(n){return /\\d°C/.test(n.textContent);}).length`) > 1, 'the editor has example weather for each place');
  await p.click('#studioCanvas [data-module-id="board-flights"]'); const row = async (test) => { let its = null; await s.till('the row', async () => { const doc = await p.saved(); its = doc && (doc.modules.find((one) => one.id === 'board-flights') || { props: {} }).props.row; return its && test(its); }); return its; };
  await p.js(`document.querySelectorAll('#easyPanel details').forEach(function(d){d.open=true;})`);
  await p.click('#easyPanel [data-row-do="open"]'); await p.click('#easyPanel [data-onoff="row-states"]'); await row((its) => !its.states);
  const doc = await p.saved(), top = doc.modules.find((one) => one.type === 'box' && one.props.lit === true); assert.ok(top, 'a light in its middle'); assert.equal(top.props.fill, '#2b7350'); assert.ok(!doc.modules.some((one) => one.props.fillFrom === 'airport'));
  await p.click('#easyPanel [data-onoff="row-states"]'); await row((its) => its.states === true);
  await p.click('.cm-row-part[data-row-part="airline"]'); await p.click('#easyPanel [data-onoff="row-art"]'); await row((its) => !its.parts.find((one) => one.shows === 'airline').art);
  assert.equal(await p.js(`document.querySelectorAll('#studioCanvas .is-airline img').length`), 0); await p.click('#easyPanel [data-onoff="row-art"]'); await row((its) => its.parts.find((one) => one.shows === 'airline').art === true);
  for (const fact of ['weather', 'revised', 'code'].filter((one) => doc.modules.find((its) => its.id === 'board-flights').props.row.parts.some((its) => its.shows === one))) {
    await p.click(`.cm-row-part[data-row-part="${fact}"]`); await p.key('Delete'); await row((its) => !its.parts.some((one) => one.shows === fact)); await p.click(`#easyPanel [data-row-do="add"][data-row-of="${fact}"]`); await row((its) => its.parts.some((one) => one.shows === fact));
  }
  assert.deepEqual(s.errors, []);
});

test('by hand: the baggage board as it hangs now: the weather here, one press puts it on, and with no flight it says so', { timeout: 300000 }, async (t) => {
  const s = await open(t, { width: 1680, height: 1000, brain: true });
  if (!s) return;
  const p = s.studio; await p.goto('/studio/?ap=YQM'); await p.start(); await p.click('[data-template="baggage-board"]'); await p.editor();
  const words = `document.querySelector('#studioCanvas').innerText`; assert.match(await p.js(words), /Welcome to Moncton/); assert.match(await p.js(words), /Bienvenue à Moncton/);
  await p.click('.easy-under-picture button', 'No flight'); await p.until('no flight now', `/No flight now/i.test(${words})`);
  await p.click('.easy-under-picture button', 'The usual look'); const before = await p.js(`document.querySelectorAll('#studioCanvas [data-module-id]').length`);
  await p.click('#easyPanel [data-easy-add="flight-piece"][data-shows="here"]'); await p.until('the weather here', `document.querySelectorAll('#studioCanvas [data-module-id]').length>${Number(before)}`);
  const doc = await p.saved(), added = doc.modules[doc.modules.length - 1]; assert.deepEqual([added.props.shows, added.props.here], ['weather', true]);
  assert.equal(await p.js(`document.querySelectorAll('#easyPanel [data-choice="here"]').length`), 0, 'on a baggage screen there is no other weather to choose');
  assert.deepEqual(s.errors, []);
});
