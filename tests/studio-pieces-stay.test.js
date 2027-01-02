// ═════════════════════════════════════════════════════════════════════════
// THE PIECES OF A PART STAY TOGETHER (v24331). Two readers took screens apart as
// staff would and went on working: another layout, another language, another look,
// another shape, a colour behind one step. Nothing may come away from the rest.
//
//   the words    a title begins at the side its language is read from; the number
//                of a page is one line; what stands in for the minutes is white
//   turned       a list that was pulled lower keeps its titles over its columns;
//                looking at a screen in Arabic leaves nothing behind in a look
//   on a TV      the steps a flight has share the room with what staff put there
//   by hand      a message and its card in every layout, an arrow that staff hid,
//                titles that come back in a look, a copy pasted in Arabic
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
const SHARED = {};
vm.runInNewContext(read('fids-current/js/shared-names.js'), { window: SHARED });
globalThis.BoardStrings = require('../fids-current/js/board-strings.js');
Object.assign(globalThis, SHARED);
const Schema = require('../fids-current/js/studio-schema.js');
const Render = require('../fids-current/js/studio-render.js');
const Templates = require('../fids-current/js/studio-templates.js');
const Data = require('../fids-current/js/studio-data.js');

const plain = (value) => JSON.parse(JSON.stringify(value));
const AIR = { id: 'yqm', iata: 'YQM', name: 'Greater Moncton', timezone: 'America/Moncton', siteHost: 'yqm.orionconnected.com' };
const NOW = Data.exampleNow('America/Moncton');
const rowsAt = (moment, coming) => Data.exampleMoment('YQM', moment).map((f) => Data.withFacts([f.flight, f.city + (f.airport ? ' (' + f.airport + ')' : ''), f.gate || '—', f.time, f.status], f, coming === false ? [] : Data.exampleComing('YQM', f)));
const context = (more) => Object.assign({ family: 'gids', airport: AIR, language: 'en', languages: ['en'], direction: 'ltr', strictWords: true, nowMs: NOW, flightNowMs: NOW, screenShape: { width: 1920, height: 1080 }, screenGround: { background: '#0b2545' }, screenParts: [],
  gate: '4', rows: { departures: rowsAt('waiting'), arrivals: [] }, clock: { time: '10:10am', time24: '10:10', date: 'Friday, January 1', minutes: 610 } }, more);
const at = (x, y, w, h) => ({ x, y, w, h });
const piece = (id, type, layout, props) => ({ id, type, enabled: true, order: 1, props: Object.assign({ reads: 'ltr:g1' }, props), layout });
const screen = (family, modules, scenes) => { const doc = Schema.newDocument({ airport: AIR, family, blank: true, fromEmpty: true, id: 'one', name: 'One' }); doc.modules = modules.map((one, index) => Object.assign({}, one, { order: index })); if (scenes) doc.scenes = doc.scenes.concat(scenes); return Schema.normalizeDocument(doc); };
const partIn = (html, id) => (html.split('data-module-id="' + id + '"')[1] || '').split('data-module-id=')[0];

// ═══ THE WORDS ════════════════════════════════════════════════════════════

test('a title begins at the side its language is read from, and the number of a page is one line', () => {
  const title = (props, more) => Render.moduleHTML({ id: 'title', type: 'text', enabled: true, order: 1, layout: at(5, 5, 30, 10), props: Object.assign({ text: { en: 'Flight', ar: 'الرحلة' } }, props) }, context(more));
  assert.match(title({ reads: 'ltr:g1' }), /text-align:start/); assert.match(title({ reads: 'ltr:g1', align: 'right' }), /text-align:end/); assert.match(title({ reads: 'ltr:g1', align: 'center' }), /text-align:center/);
  assert.match(title({}), /text-align:left/); assert.match(title({ align: 'right' }), /text-align:right/);
  const flights = Data.PREVIEW_FLIGHTS.departures.map((f) => Data.withFacts([f.flight, f.city, f.gate || '—', f.time, f.status], f, []));
  const html = Render.canvasHTML(screen('fids', [piece('list', 'flight-table', at(2, 20, 96, 60), { maxRows: 3 }), piece('page', 'text', at(85, 14, 10, 5), { text: { en: '{list.page}' } }), piece('said', 'text', at(2, 2, 10, 5), { text: { en: 'Have a good flight' } })]), context({ family: 'fids', rows: { departures: flights.slice(0, 6), arrivals: [] } }));
  assert.match(partIn(html, 'page'), /white-space:nowrap/); assert.doesNotMatch(partIn(html, 'said'), /white-space:nowrap/);
});

test('what stands in the place of the minutes is not in their yellow', () => {
  const html = (moment, colour) => partIn(Render.canvasHTML(screen('gids', [piece('minutes', 'flight-piece', at(10, 10, 50, 50), { shows: 'countdown', only: 'value', instead: true, color: colour, size: 12 })]), context({ rows: { departures: rowsAt(moment), arrivals: [] } })), 'minutes');
  assert.match(html('waiting', '#f9c20b'), /color:#f9c20b/);
  assert.match(html('cancelled', '#f9c20b'), /fx-todo/); assert.match(html('cancelled', '#f9c20b'), /class="fx-facts[^>]*color:#ffffff/);
  assert.match(html('cancelled', '#8fd3ff'), /class="fx-facts[^>]*color:#8fd3ff/, 'a colour of staff stays');
});

// ═══ TURNED ═══════════════════════════════════════════════════════════════

test('the ground or the list was pulled a little from under its pieces: they turn with it all the same', () => {
  const x = (all) => Schema.readRound(all, 'rtl', 'fids').map((one) => one.layout.x), twice = (all) => Schema.readRound(Schema.readRound(all, 'rtl', 'fids'), 'ltr', 'fids').map((one) => one.layout.x);
  const list = (y) => [piece('list', 'flight-table', at(2, y, 96, 60), {})].concat([10, 30, 50, 70].map((left) => piece('col' + left, 'text', at(left, 17, 10, 5), { align: 'left' })));
  for (const y of [18, 22, 27, 60]) { assert.deepEqual(x(list(y)), [2, 80, 60, 40, 20], 'the list at ' + y); assert.deepEqual(twice(list(y)), [2, 10, 30, 50, 70]); }
  // one word far from the list is where staff put it
  assert.deepEqual(x(list(60).slice(0, 2)), [2, 10]);
  // a ground pulled to the right: what sticks out a little turns too, if there is room for it
  const card = (left) => [piece('box', 'box', at(left, 20, 50, 40), {}), piece('icon', 'flight-piece', at(4, 25, 6, 10), {}), piece('name', 'flight-piece', at(20, 25, 20, 10), {})];
  assert.deepEqual(x(card(11)), [11, 62, 32]); assert.deepEqual(twice(card(11)), [11, 4, 20]);
  assert.deepEqual(x([piece('box', 'box', at(2, 20, 50, 40), {}), piece('icon', 'flight-piece', at(52, 25, 6, 10), {}), piece('name', 'flight-piece', at(4, 25, 20, 10), {})]), [2, 52, 30], 'not out of the picture');
});

test('only looking at a screen in Arabic leaves nothing behind in a look', () => {
  const doc = () => ({ family: 'fids', modules: [piece('list', 'flight-table', at(2, 20, 96, 60), {}), piece('a', 'text', at(10, 17, 10, 5), { align: 'left' }), piece('b', 'text', at(40, 17, 10, 5), {}), piece('c', 'text', at(70, 17, 10, 5), {})], scenes: [{ id: 'default' }, { id: 'night', overrides: { list: { layout: at(3, 20, 96, 60) } } }] });
  const one = doc();
  assert.equal(Schema.turnReading(one, 'rtl'), true); assert.deepEqual(Object.keys(one.scenes[1].overrides), ['list', 'a', 'b', 'c'], 'in Arabic they stand elsewhere there');
  assert.equal(Schema.turnReading(one, 'ltr'), true); assert.deepEqual(plain(one), plain(doc()));
  // a piece that stands by itself in a look is lined up there as it was
  const own = { family: 'gids', modules: [piece('box', 'box', at(2, 20, 50, 40), {}), piece('value', 'flight-piece', at(5, 25, 20, 10), { shows: 'weather', align: 'left' })], scenes: [{ id: 'default' }, { id: 'night', overrides: { value: { layout: at(75, 80, 20, 10) } } }] }, was = plain(own);
  Schema.turnReading(own, 'rtl'); assert.equal(own.modules[1].props.align, 'right'); assert.deepEqual([own.scenes[1].overrides.value.layout.x, own.scenes[1].overrides.value.props], [75, { align: 'left' }]);
  Schema.turnReading(own, 'ltr'); assert.deepEqual(plain(own), was);
});

test('a screen turned tall: in a look where staff moved a list, it goes where its titles go, and back again', () => {
  const made = Templates.make(Templates.find('baggage').screens[0], 'wide', (key) => ({ en: key })), list = made.modules.find((one) => one.type === 'claim-table'), doc = screen('bids', made.modules, made.scenes);
  const low = Object.assign({}, list.layout, { y: list.layout.y + 1 }), its = (id) => doc.scenes.find((one) => one.id === 'night').overrides[id].layout;
  const titles = ['colfrom', 'colflight', 'colstatus'].map((role, index) => piece(list.id + '__' + role, 'text', at(list.layout.x + 5 + 18 * index, list.layout.y, 15, 5), {}));
  const look = { id: 'night', priority: 20, rule: { kind: 'none' }, overrides: Object.fromEntries([[list.id, { layout: low }]].concat(titles.map((one) => [one.id, { layout: Object.assign({}, one.layout, { y: one.layout.y + 1 }) }]))) };
  const share = () => titles.map((one) => Math.round((its(one.id).x - its(list.id).x) / its(list.id).w * 100));
  doc.modules = doc.modules.concat(titles); doc.scenes = doc.scenes.concat(plain(look)); const before = share(), stood = plain(its(list.id));
  Templates.turn(doc, 'tall'); assert.ok(its(list.id).w > 85, JSON.stringify(its(list.id))); share().forEach((value, index) => assert.ok(Math.abs(value - before[index]) <= 1, share() + ' was ' + before));
  Templates.turn(doc, 'wide'); ['x', 'y', 'w', 'h'].forEach((key) => assert.ok(Math.abs(its(list.id)[key] - stood[key]) < 0.1, key));
  // a list that is in one piece keeps its share of the picture, as before
  const whole = screen('bids', made.modules, made.scenes.concat(plain(Object.assign({}, look, { overrides: { [list.id]: { layout: low } } })))); Templates.turn(whole, 'tall'); assert.deepEqual(plain(whole.scenes.find((one) => one.id === 'night').overrides[list.id].layout), plain(low));
});

// ═══ ON A TV ══════════════════════════════════════════════════════════════

test('on a TV the steps a flight has share the room with what staff put on them or behind them', () => {
  const steps = Schema.FLIGHT_STEPS.map((id, index) => piece('step-' + id, 'flight-piece', at(4, 20 + 10 * index, 50, 10), { shows: 'steps', step: id, stand: 'beside', size: 2 }));
  const places = (more, without) => {
    const all = [piece('ground', 'box', at(2, 18, 54, 54), { fill: '#102030' })].concat(more.filter((one) => one.under), steps.filter((one) => one.id !== without), more.filter((one) => !one.under)), html = Render.canvasHTML(screen('gids', all), context({ rows: { departures: rowsAt('waiting', false), arrivals: [] } })), out = {};
    html.replace(/data-module-id="([^"]+)"[^>]*?top: ?([\d.]+)%[^>]*?height: ?([\d.]+)%/g, (_, id, y, h) => { out[id] = [Number(y), Number(h)]; });
    return out;
  };
  const box = (id, y, more) => Object.assign({ under: true }, piece(id, 'box', at(4, y, 50, 10), { fill: '#1f7a3d' }), more), close = (a, b) => a && b && Math.abs(a[0] - b[0]) < 0.1 && Math.abs(a[1] - b[1]) < 0.1;
  const plainly = places([]), three = ['step-boarding', 'step-closes', 'step-departure'];
  assert.ok(plainly['step-boarding'][0] < 21 && plainly['step-departure'][0] > 50 && plainly['step-closes'][1] > 15, JSON.stringify(plainly));
  // a colour of staff behind one step, without a mark of the part
  const mine = (y) => { const one = box('mine', y); delete one.props.reads; return one; }, green = places([mine(50)]);
  assert.ok(close(green.mine, green['step-departure']) && three.every((id) => close(green[id], plainly[id])), JSON.stringify(green));
  // a small thing on a step keeps its size
  const word = piece('word', 'text', at(40, 42, 10, 5), { text: { en: 'Now' } }); delete word.props.reads; const said = places([word]); assert.ok(Math.abs(said.word[1] - 5) < 0.1 && said.word[0] > said['step-closes'][0] && said.word[0] < said['step-closes'][0] + said['step-closes'][1], JSON.stringify(said));
  // on a step this flight has not: everything stays where staff see it
  const stays = places([mine(20)]); assert.deepEqual([stays.mine, stays['step-boarding'], stays['step-closes']].map((one) => one.map(Math.round)), [[20, 10], [30, 10], [40, 10]]);
  // a step with a ground of its own, taken apart once more: its light is smaller than the others
  const light = piece('light', 'flight-piece', at(5, 41.5, 48, 7), { shows: 'steps', step: 'closes', only: 'light' }), red = places([box('red', 40), light], 'step-closes');
  assert.ok(red['step-boarding'][0] < 21 && close(red.red, plainly['step-closes']) && Math.abs(red.light[0] + red.light[1] / 2 - red.red[0] - red.red[1] / 2) < 0.1, JSON.stringify(red));
  // and the ground of one that this flight has not is not there
  const gone = places([box('red', 20), piece('light', 'flight-piece', at(5, 21.5, 48, 7), { shows: 'steps', step: 'aircraft', only: 'light' })], 'step-aircraft'); assert.ok(!gone.red && close(gone['step-boarding'], plainly['step-boarding']), JSON.stringify(gone));
});

// ═══ BY HAND ══════════════════════════════════════════════════════════════

const way = async (s, p, value) => {
  await p.js(`(function(){var b=document.querySelector('#easyPanel [data-easy="up"],#easyPanel [data-together="up"]');if(b)b.click();})()`); await s.sleep(500);
  await p.click('#easyPanel [data-choice="arrange"][data-value="' + value + '"]'); await p.until(value, `document.querySelector('#easyPanel [data-choice="arrange"][data-value="${value}"]').getAttribute('aria-pressed')==='true'`); await s.sleep(400);
};
const seen = (p) => p.js(`(function(){var c=document.querySelector('#studioCanvas'),z=c.getBoundingClientRect();return [].map.call(c.querySelectorAll('.canvas-module'),function(one){var b=one.getBoundingClientRect();return {id:one.dataset.moduleId,x:(b.left-z.left)/z.width*100,y:(b.top-z.top)/z.height*100,w:b.width/z.width*100,h:b.height/z.height*100};});})()`);

test('by hand: a wide message of a check-in screen in pieces is one thing in every layout, nothing lies on it, and an arrow that staff hid stays hidden', { timeout: 240000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const p = s.studio;
  await p.goto('/studio/?ap=YQM'); await p.start(); await p.click('[data-template="check-in"]'); await p.editor();
  await p.js(`(function(){document.querySelectorAll('#easyPanel details').forEach(function(d){d.open=true;});var all=[].filter.call(document.querySelectorAll('#easyPanel [data-show-part]'),function(b){return /Show/.test(b.textContent);});all[all.length-1].click();})()`);
  await p.until('the message', `!!document.querySelector('#easyPanel [data-easy="pieces"]')`); await p.click('#easyPanel [data-easy="pieces"]', 'Take it apart'); await p.until('its card', `!!document.querySelector('#studioCanvas [data-module-id$="__words"]')`);
  await s.sleep(500); await p.click('#studioCanvas [data-module-id="desk-steps"]'); await p.click('#easyPanel [data-easy="pieces"]', 'Take it apart'); await p.until('the steps', `!!document.querySelector('#studioCanvas [data-module-id="desk-steps__online"]')`);
  const look = async () => { const all = await seen(p), by = (end) => all.find((one) => one.id.endsWith(end) && !one.id.startsWith('desk-steps')); return { all, card: by('__box'), words: by('__words') }; };
  const meets = (a, b) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.3 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.3;
  const start = await look(); assert.ok(start.card.w > 90, JSON.stringify(start.card));
  for (const value of ['counters-top', 'side', 'flights-top']) {
    await way(s, p, value); const now = await look();
    assert.ok(now.words.x >= now.card.x - 0.2 && now.words.y >= now.card.y - 0.2 && now.words.y + now.words.h <= now.card.y + now.card.h + 0.2, value + ' ' + JSON.stringify([now.card, now.words]));
    assert.deepEqual(now.all.filter((one) => one.id !== now.card.id && one.id !== now.words.id && meets(one, now.card)).map((one) => one.id), [], value);
  }
  // the arrows: gone where the steps stand one under the other, back where they do not
  const arrows = async () => (await seen(p)).filter((one) => /-next$/.test(one.id)).length;
  assert.equal(await arrows(), 2); await way(s, p, 'side'); assert.equal(await arrows(), 0); await way(s, p, 'flights-top'); assert.equal(await arrows(), 2);
  await p.js(`(function(){var b=document.querySelector('#easyPanel [data-line="desk-steps__online-next"]');if(b)return true;document.querySelectorAll('#easyPanel details').forEach(function(d){d.open=true;});return false;})()`); await s.sleep(300);
  await p.click('#easyPanel [data-line="desk-steps__online-next"]'); await p.click('#easyPanel [data-easy="hide"]'); await p.until('hidden', `!document.querySelector('#studioCanvas [data-module-id="desk-steps__online-next"]')`);
  await way(s, p, 'counters-top'); assert.equal(await arrows(), 1, 'the one that staff hid stays hidden'); await way(s, p, 'flights-top'); assert.equal(await arrows(), 1);
  assert.deepEqual(s.errors, []);
});

test('by hand: in a look with another ready row the titles of a list go, and are back when it is as the usual look again', { timeout: 240000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const p = s.studio, titles = async () => (await seen(p)).filter((one) => /^list-flights__/.test(one.id)).length;
  await p.goto('/studio/?ap=YQM'); await p.start(); await p.click('[data-template="flight-list"]'); await p.editor();
  await p.click('#studioCanvas [data-module-id="list-flights"]'); await p.click('#easyPanel [data-easy="pieces"]', 'Take it apart'); await p.until('the titles', `!!document.querySelector('#studioCanvas [data-module-id="list-flights__colto"]')`);
  const many = await titles(); assert.ok(many > 6, String(many)); await p.saved();
  const id = await p.js(`new URL(location.href).searchParams.get('design')||''`), doc = (await s.design(id)).document;
  doc.scenes.push({ id: 'scene_night', label: 'Night', priority: 20, rule: { kind: 'time', from: '20:00', to: '23:00' }, overrides: {} });
  const put = await s.staff('PUT', '/api/studio/designs/YQM/' + id, { document: doc }); assert.ok(put.status < 300, JSON.stringify(put).slice(0, 300));
  await p.js('localStorage.removeItem("orion_studio_documents:v1:yqm")'); await p.goto('/studio/?design=' + id); await p.editor();
  await p.click('.easy-under-picture button', 'Night'); await s.sleep(600); await p.click('#studioCanvas [data-module-id="list-flights"]'); await s.sleep(500);
  await p.js(`(function(){if(!document.querySelector('#easyPanel [data-row-do="open"]')){var b=document.querySelector('#easyPanel [data-line="list-flights"]');if(b)b.click();}})()`); await s.sleep(300);
  await p.click('#easyPanel [data-row-do="open"]'); await p.click('#easyPanel [data-row-do="ready"][data-row-of="two"]'); await s.sleep(500); assert.equal(await titles(), 0);
  await p.click('#easyPanel [data-row-do="close"]'); await s.sleep(300); await p.click('#easyPanel [data-easy="as-usual"]'); await s.sleep(500);
  assert.equal(await titles(), many); assert.deepEqual(s.errors, []);
});

test('by hand: copied in English and pasted in Arabic, the copy stands beside the first one', { timeout: 240000 }, async (t) => {
  const s = await open(t, { langs: ['en', 'ar'] });
  if (!s) return;
  const p = s.studio, steps = async () => (await seen(p)).filter((one) => /^gate2-steps__/.test(one.id) || /^module_/.test(one.id));
  await p.goto('/studio/?ap=YQM'); await p.start(); await p.click('[data-template="gate-set"]'); await p.editor(); await p.click('#easySet [data-member]', 'Screen 2'); await p.until('the second screen', `document.querySelector('#easyName').value==='Gate, screen 2 of 3'`);
  await p.click('#studioCanvas [data-module-id="gate2-steps"]'); await p.click('#easyPanel [data-easy="pieces"]', 'Take it apart'); await p.until('in pieces', `!!document.querySelector('#studioCanvas [data-module-id="gate2-steps__boarding"]')`);
  await p.click('#easyPanel [data-together="whole"]'); await s.sleep(500); await p.click('#easyPanel [data-together="take"]'); await s.sleep(500); await p.click('#easyPanel [data-together="up"]');
  await p.click('.easy-under-picture button', 'العربية'); await s.sleep(600); const before = await steps(), stood = before.length && (await seen(p)).length; await p.click('#easyPanel [data-easy="paste"]');
  await p.until('pasted', `document.querySelectorAll('#studioCanvas .canvas-module').length>${Number(stood)}`); const after = (await steps()).filter((one) => !before.some((old) => old.id === one.id));
  assert.ok(after.length >= 8, String(after.length)); assert.equal(after.filter((one) => before.some((old) => Math.abs(old.x - one.x) + Math.abs(old.y - one.y) < 0.3 && Math.abs(old.w - one.w) < 0.3)).length, 0, 'none of them lies over the first');
  assert.deepEqual(s.errors, []);
});
