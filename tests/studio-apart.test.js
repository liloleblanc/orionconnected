// ═════════════════════════════════════════════════════════════════════════
// A PART TAKEN APART (v24323): js/studio-apart.js, the piece of a flight that
// shows one thing of it (js/studio-schema.js PIECE_ONLY, js/studio-render.js),
// the button of the editor (js/studio.js intoPieces) and the server's rules.
//
//   the rules    the page and the server know the same things
//   on a TV      each piece says its one thing; a title alone never stands for a
//                final call that has to be said
//   the picture  every part of every ready template, wide and tall, in four
//                languages: nothing moves, no letter changes, when it is taken
//                apart; and its pieces turn with the screen
//   the looks    what a look changed of the part, it has changed of its pieces
//   by hand      the button, one undo, and a TV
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
const Apart = require('../fids-current/js/studio-apart.js');

const plain = (value) => JSON.parse(JSON.stringify(value));
const AIR = { id: 'yqm', iata: 'YQM', name: 'Greater Moncton', timezone: 'America/Moncton', siteHost: 'yqm.orionconnected.com' };
const NOON = Date.UTC(2026, 5, 10, 16, 0);
const gate = (status) => [['AC 8821', 'Toronto (YYZ)', '4', '2:00 PM', status || 'On time']];
const context = (more) => Object.assign({ family: 'gids', airport: AIR, language: 'en', languages: ['en'], direction: 'ltr', strictWords: true, nowMs: NOON, flightNowMs: NOON, screenShape: { width: 1920, height: 1080 }, screenGround: { background: '#0b2545' }, screenParts: [],
  gate: '4', weather: { temperature: -2, unit: 'C', icon: 'overcast', code: 3, condition: 'Cloudy' }, rows: { departures: gate(), arrivals: [] }, clock: { time: '1:00pm', time24: '13:00', date: 'Friday, January 1', minutes: 780 } }, more);
const part = (props, more) => Object.assign({ id: 'piece', type: 'flight-piece', enabled: true, order: 1, props, layout: { x: 5, y: 5, w: 40, h: 40 } }, more);
const words = (html) => html.replace(/>/g, '>\n').split('\n').filter((line) => line && line[0] !== '<').map((line) => line.split('<')[0].trim()).filter(Boolean).join(' ');
const says = (props, more) => words(Render.moduleHTML(part(props), context(more)));

// ═══ THE RULES ════════════════════════════════════════════════════════════

test('the page and the server know the same things of a piece, and how large its letters can be', () => {
  const rules = vm.runInNewContext('(' + /const STUDIO_PROP_RULES = (\{[\s\S]*?\n\});\n/.exec(WORKER)[1] + ')');
  assert.deepEqual(plain(rules.only.one), [''].concat(Schema.PIECE_ONLY));
  assert.deepEqual([rules.showTime.yes, rules.card.yes], [true, true]);
  assert.equal(rules.size.max, Schema.lettersMost(), 'the number of a card that fills its box');
  const size = (props) => Number(/font-size:([\d.]+)cqw/.exec(Render.moduleHTML(part(Object.assign({ shows: 'gate' }, props)), context()))[1]);
  assert.deepEqual([size({ size: 30 }), size({ size: 30, only: 'bare' }), size({ size: 99, only: 'bare' })], [30, 30, Schema.lettersMost()], 'a whole piece has large letters too (v24328)');
});

test('each piece says its one thing, in the words of the whole', () => {
  assert.equal(says({ shows: 'gate' }), 'GATE 4');
  assert.deepEqual(['title', 'value', 'bare', 'under', 'icon'].map((only) => says({ shows: 'gate', only })), ['GATE', '4', '4', '', '']);
  // the weather: its picture, its degrees and its word
  assert.deepEqual(['title', 'bare', 'under', 'icon'].map((only) => says({ shows: 'weather', here: true, only })), ['WEATHER', '-2°C', 'Cloudy', '']);
  assert.match(Render.moduleHTML(part({ shows: 'weather', here: true, only: 'icon' }), context()), /wx-icon/);
  for (const only of ['title', 'bare', 'under']) assert.doesNotMatch(Render.moduleHTML(part({ shows: 'weather', here: true, only }), context()), /wx-icon/, only);
  // one that the page does not know is the whole piece
  assert.equal(says({ shows: 'gate', only: 'half' }), 'GATE 4');
  // with nothing to say: nothing on a TV; in the editor the number alone names the place
  const none = { rows: { departures: [], arrivals: [] }, pieceNames: { city: 'City' } };
  for (const only of Schema.PIECE_ONLY) assert.equal(says({ shows: 'city', only }, none), '', only);
  assert.deepEqual(Schema.PIECE_ONLY.map((only) => says({ shows: 'city', only }, Object.assign({ editing: true }, none))), ['', 'City', 'City', '', '', '', '']);
  // a clock that is the date alone
  const clock = (props) => words(Render.moduleHTML(part(props, { type: 'clock' }), context()));
  assert.deepEqual([clock({}), clock({ showDate: false }), clock({ showTime: false })], ['1:00pm Friday, January 1', '1:00pm', 'Friday, January 1']);
});

test('the title of a status does not say the status: a final call is still said across the screen', () => {
  const screen = (props) => Object.assign(Schema.newDocument({ airport: AIR, family: 'gids', fromEmpty: true, name: 'New', id: 'say' }), { modules: [part(Object.assign({ shows: 'status' }, props))] });
  const said = (props) => Render.alwaysSaid(screen(props), context({ rows: { departures: gate('Final call'), arrivals: [] } })).map((one) => one.name);
  assert.deepEqual(said({}), []);
  assert.deepEqual([said({ only: 'value' }), said({ only: 'bare' })], [[], []]);
  for (const only of ['title', 'under', 'icon']) assert.deepEqual(said({ only }), ['final'], only);
  // and a title that has no word to show covers nothing, whatever its ground
  const over = (props) => Render.alwaysSaid(Object.assign(screen({}), { modules: [part({ shows: 'status' }), part(Object.assign({ surface: 'solid' }, props), { id: 'over', order: 2 })] }), context({ rows: { departures: gate('Final call'), arrivals: [] } })).map((one) => one.name);
  assert.deepEqual([over({ shows: 'gate', only: 'title' }), over({ shows: 'flight', only: 'under' }), over({ shows: 'flight', only: 'icon' })], [['final'], [], []]);
  // what covers is what is drawn: for every fact and every piece of it, with all its words and with hardly any
  const bare = { rows: { departures: [['', '', '', '', 'Final call']], arrivals: [] } };
  const odd = []; let drawn = 0, empty = 0;
  for (const more of [{ rows: { departures: gate('Final call'), arrivals: [] } }, bare]) for (const shows of Schema.FLIGHT_FACTS) for (const only of [undefined].concat(Schema.PIECE_ONLY)) {
    const props = Object.assign({ shows, surface: 'solid' }, only ? { only } : {}), now = Object.assign({}, context(more));
    // (a status is the message itself, and "What to do now" says it too; an airline logo has a plate, no ground)
    if (['status', 'todo', 'logo'].indexOf(shows) !== -1) continue;
    const html = Render.moduleHTML(part(props), now), inside = html.slice(html.indexOf('>') + 1), seen = inside !== '</div>' && inside.indexOf('fx-piece-none') === -1, covers = Render.alwaysSaid(Object.assign(screen({}), { modules: [part({ shows: 'status' }), part(props, { id: 'over', order: 2 })] }), now).length > 0;
    if (seen) drawn += 1; else empty += 1;
    if (seen !== covers) odd.push([shows, only || 'all', seen, covers, more === bare]);
  }
  assert.deepEqual(odd, []); assert.ok(drawn > 10 && empty > 10, drawn + ' drawn, ' + empty + ' empty');
});

test('its colours follow the letters it has: on a dark box the bright ones, on a pale screen the dark ones', () => {
  const pale = { screenGround: { background: '#f4f7fb' } }, seen = (props) => /is-on-pale/.test(Render.moduleHTML(part(Object.assign({ shows: 'status' }, props)), context(pale)));
  assert.equal(seen({}), true);
  assert.equal(seen({ only: 'value' }), true, 'with no box behind it');
  assert.equal(seen({ only: 'value', color: '#ffffff' }), false, 'the white letters it had on its dark ground');
});

// how well one colour is read on another (1 to 21)
const contrast = (a, b) => { const light = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0), [x, y] = [light(a), light(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const FILLS = ['#ffffff', '#f9c20b', '#8ecae6', '#2f8df4', '#1fa65a', '#d64545', '#0b2545', '#000000'];
const box = (fill, more) => Object.assign({ id: 'ground', type: 'box', enabled: true, order: 0, section: 's1', props: { fill }, layout: { x: 2, y: 2, w: 46, h: 46 } }, more);
const gateScreen = (modules) => Object.assign(Schema.newDocument({ airport: AIR, family: 'gids', fromEmpty: true, name: 'New', id: 'say' }), { modules });
const late = (status, more) => context(Object.assign({ rows: { departures: gate(status), arrivals: [] } }, more));

test('a piece is drawn as the card it was on: a time that holds no more is struck, its letters are read on the colour of its box, and its word is made smaller before it is cut', () => {
  const html = (props, more, modules) => Render.moduleHTML(part(Object.assign({ shows: 'time' }, props)), late('Cancelled', more));
  assert.match(html({ only: 'value' }), /<s class="is-off"/); assert.match(html({ only: 'bare' }), /<s class="is-off"/); assert.match(html({ fitBox: true }), /<s class="is-off"/);
  assert.doesNotMatch(html({}), /is-off/, 'a piece that is no card is as it was'); assert.doesNotMatch(html({ only: 'title' }), /is-off/);
  // on each of the colours staff can choose for its box
  const word = part({ shows: 'status', only: 'value', color: '#ffffff' }), on = (fill, status, more) => { const ground = box(fill, more); return Render.moduleHTML(word, late(status, { screenParts: [ground, word] })); };
  const inks = (seen) => [/;color:(#[0-9a-f]{6})/i.exec(seen)[1], (/<span class="fx-piece-value[^>]*style="color:(#[0-9a-f]{6})/i.exec(seen) || [])[1]];
  for (const fill of FILLS) for (const status of ['Final call', 'Cancelled', 'Delayed']) { const [ink, tint] = inks(on(fill, status)); assert.ok(tint, fill + ' ' + status); assert.ok(contrast(ink, fill) >= 3 && contrast(tint, fill) >= 3, [fill, status, ink, tint].join(' ')); }
  assert.match(on('#ffffff', 'Final call'), /is-on-brand/, 'whole words, no paler ones');
  // the dark grounds it had from the start, and one most of which is clear: as they were
  for (const [fill, more] of [['#0c1b2d'], ['#0c1b2d8c'], ['#ffffff', { props: { fill: '#ffffff', opacity: 30 } }]]) assert.deepEqual([inks(on(fill, 'Final call', more))[1], /is-on-brand/.test(on(fill, 'Final call', more))], [undefined, false], fill);
  // (a whole Status on a Colour box of staff is drawn as it always was)
  const whole = part({ shows: 'status' }); assert.equal(Render.moduleHTML(whole, late('Final call', { screenParts: [box('#f9c20b'), whole] })), Render.moduleHTML(whole, late('Final call')));
  const floor = (size) => Number(/data-fit-floor="([\d.]+)"/.exec(Render.moduleHTML(part({ shows: 'status', only: 'value', size }), context()))[1]) * size;
  for (const size of [4, 12, 24, 60]) assert.ok(floor(size) <= 1.05, size + ' down to ' + floor(size));
  // two cards alike: their times share one size, and no other does
  const held = (props, layout) => (/data-fit-group="([^"]+)"/.exec(Render.moduleHTML(part(Object.assign({ only: 'value', size: 5 }, props), layout && { layout }), context())) || [])[1];
  assert.equal(held({ shows: 'time' }), held({ shows: 'gate' })); assert.ok(held({ shows: 'time' }));
  assert.notEqual(held({ shows: 'time' }), held({ shows: 'time', size: 6 })); assert.notEqual(held({ shows: 'time' }), held({ shows: 'time' }, { x: 5, y: 5, w: 30, h: 40 }));
  assert.deepEqual([held({ shows: 'city' }), held({ shows: 'time', only: 'title' })], [undefined, undefined]);
});

test('a final call and a cancelled flight are said across the screen wherever their word cannot be read', () => {
  const said = (modules, status) => Render.alwaysSaid(gateScreen(modules), late(status || 'Final call')).map((one) => one.name);
  const word = part({ shows: 'status' }), over = (fill, layout, more) => box(fill, Object.assign({ id: 'over', order: 5, section: undefined, layout }, more));
  // a whole Status that staff put on a Colour box in the colour of its letters
  assert.deepEqual([said([box('#f9c20b'), word]), said([box('#1fa65a'), word]), said([box('#ffffff'), word]), said([box('#d64545'), word], 'Cancelled')], [['final'], ['final'], ['final'], ['cancelled']]);
  assert.deepEqual([said([box('#000000'), word]), said([box('#0b2545'), word]), said([box('#0c1b2d'), word]), said([word])], [[], [], [], []]);
  // a piece goes by the colour of its box, so it is read on all of them
  for (const fill of FILLS) assert.deepEqual(said([box(fill), part({ shows: 'status', only: 'value', color: '#ffffff' })]), [], fill);
  // under something: half of it is enough to take the word away, its edge is not
  assert.deepEqual([said([word, over('#f9c20b', { x: 0, y: 0, w: 60, h: 25 })]), said([word, over('#f9c20b', { x: 0, y: 0, w: 60, h: 8 })])], [['final'], []]);
  assert.deepEqual(said([word, over('#f9c20b', { x: 0, y: 0, w: 60, h: 60 }, { enabled: false })]), []);
  // the minutes say it in place of the Status: with the minutes covered, nobody does
  const minutes = part({ shows: 'countdown', instead: true }, { id: 'minutes', layout: { x: 50, y: 5, w: 40, h: 40 } });
  assert.deepEqual([said([word, minutes]), said([word, minutes, over('#f9c20b', { x: 50, y: 5, w: 40, h: 40 })]), said([word, minutes, over('#f9c20b', { x: 50, y: 5, w: 40, h: 40 })], 'Cancelled')], [[], ['final'], ['cancelled']]);
});

test('on a TV the card of the minutes is one again when they are gone, and a box whose words are silent is not there', () => {
  const at = (html, id) => { const style = new RegExp('data-module-id="' + id + '"[^>]*style="([^"]*)"').exec(html); return style && ['left', 'top', 'width', 'height'].map((key) => Number(new RegExp('(?:^|;)' + key + ':([\\d.]+)%').exec(style[1])[1])); };
  const card = (module) => { module.props.card = true; return module; }, ground = card(box('#0c1b2d', { id: 'm__box' })), value = part({ shows: 'countdown', only: 'value', instead: true }, { id: 'm__value', section: 's1', order: 1, layout: { x: 4, y: 20, w: 42, h: 24 } }), title = part({ shows: 'countdown', only: 'title' }, { id: 'm__title', section: 's1', order: 2, layout: { x: 4, y: 6, w: 42, h: 8 } });
  const shown = (modules, status, more) => Render.canvasHTML(gateScreen(modules), late(status, more));
  const all = at(shown([ground, value, title], 'Final call'), 'm__value');
  assert.ok(all[1] < 6 && all[1] + all[3] > 44 && all[0] > 2 && all[0] + all[2] < 48, 'all of the card, with room round it: ' + all);
  assert.match(shown([ground, value, title], 'Final call'), /Final call/);
  // loose, with something else on the card, or with no ground: the place of the number
  const loose = [ground, value, title].map((one) => Object.assign({}, one, { section: undefined })), more = [ground, value, title, { id: 'note', type: 'text', enabled: true, order: 3, section: 's1', props: { text: { en: 'Hi' } }, layout: { x: 4, y: 36, w: 20, h: 8 } }];
  for (const modules of [loose, more, [value, title]]) assert.deepEqual(at(shown(modules, 'Final call'), 'm__value'), [4, 20, 42, 24]);
  // the box of a Status the minutes speak for, and that of a city that is not known
  const state = [card(box('#0c1b2d', { id: 's__box', section: 's2', layout: { x: 60, y: 5, w: 20, h: 12 } })), part({ shows: 'status', only: 'value' }, { id: 's__value', section: 's2', order: 4, layout: { x: 61, y: 6, w: 18, h: 10 } })];
  const there = (modules, status, given) => at(shown(modules, status, given), 's__box') !== null;
  assert.deepEqual([there([ground, value, title].concat(state), 'Final call'), there(state, 'Final call'), there([ground, value, title].concat(state), 'Final call', { editing: true })], [false, true, true]);
  const words = { id: 'w', type: 'text', enabled: true, order: 6, section: 's2', props: { text: { en: 'Hi' } }, layout: { x: 62, y: 7, w: 10, h: 8 } };
  assert.equal(there([ground, value, title].concat(state, words), 'Final call'), true, 'words of staff stand on it');
  assert.equal(there([ground, value, title, state[0]], 'Final call'), true, 'a Colour box alone is a Colour box');
  // a Colour box that staff put under them is no card: it stays, and the words keep to the place they had
  const own = [box('#0c1b2d', { id: 'mine', section: 's1' }), value, title], mine = (status, moment) => at(Render.canvasHTML(gateScreen(own), late(status, moment)), 'mine');
  assert.ok(mine('Boarding') && mine('Final call') && mine('On time')); assert.deepEqual(at(shown(own, 'Final call'), 'm__value'), [4, 20, 42, 24]);
  const silent = [box('#0c1b2d', { id: 'mine', section: 's2', layout: { x: 60, y: 5, w: 20, h: 12 } }), state[1]]; assert.ok(at(shown([ground, value, title].concat(silent), 'Final call'), 'mine'));
});

test('what can be taken apart has the button, and what is one thing has none', () => {
  const can = (type, props, family) => Apart.can({ type, props }, family || 'gids', null);
  for (const shows of ['gate', 'time', 'boarding', 'countdown', 'weather', 'localtime']) assert.equal(can('flight-piece', { shows }), true, shows);
  assert.equal(can('flight-piece', { shows: 'gate', showLabel: false }), false);
  assert.equal(can('flight-piece', { shows: 'gate', showLabel: false, surface: 'glass' }), true, 'what it stands on comes off');
  assert.equal(can('flight-piece', { shows: 'gate', only: 'title' }), false);
  assert.equal(can('flight-piece', { shows: 'gate', only: 'title', behind: { colour: '#123456' } }), true);
  // what only a gate shows, each step of it and the card of its aeroplane (tests/studio-rest.test.js)
  assert.deepEqual(['logo', 'todo', 'steps', 'aircraft'].map((shows) => can('flight-piece', { shows, surface: 'solid' })), [false, true, true, true]);
  assert.deepEqual([can('clock', {}), can('clock', { showDate: false }), can('clock', { showTime: false }), can('clock', { showDate: false, surface: 'solid' }), can('clock', {}, 'checkin')], [true, false, false, true, false]);
  assert.deepEqual([can('text', { text: 'Hello' }), can('text', { text: 'Hello', surface: 'airline' }), can('box', { behind: { picture: '/logos/cities/YOW.jpg' } })], [false, true, false]);
  const pictures = { images: ['/assets/ads/sea.jpg'] };
  assert.deepEqual([can('advertisement', pictures), can('advertisement', Object.assign({ headline: 'Sun' }, pictures)), can('advertisement', { headline: 'Sun' }), can('advertisement', Object.assign({ headline: 'Sun', adTimes: [{ src: pictures.images[0], start: '06:00', end: '12:00' }] }, pictures))], [false, true, false, false]);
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
  window.ctx = function (family, language, moment, scene) {
    return { airport: AIR, family: family, language: language, languages: [language], turns: ['en', 'fr'], direction: language === 'ar' ? 'rtl' : 'ltr', scene: scene || 'default', clock: { time: '10:10am', time24: '10:10', date: 'Friday, January 1' },
      weather: { temperature: -2, unit: 'C', icon: 'overcast', code: 3, condition: 'Cloudy' }, destinationWeather: { temperature: 21, unit: 'C', icon: 'overcast', code: 3, condition: 'Cloudy' }, nowMs: now, flightNowMs: now, gate: '', belt: '', darkAt: function () { return false; },
      rows: { departures: D.exampleMoment('YQM', moment || 'waiting').map(row), arrivals: D.PREVIEW_FLIGHTS.arrivals.map(row) }, editing: false };
  };
  window.designOf = function (template, index, shape) {
    var made = T.make(template.screens[index], shape, said, 'AC'), doc = S.newDocument({ airport: AIR, family: template.family, blank: true, fromEmpty: true, id: 'doc', name: 'x' });
    Object.assign(doc.canvas, made.canvas); doc.modules = made.modules; doc.scenes = doc.scenes.concat(made.scenes.map(function (look) { return Object.assign({ label: look.id }, look); }));
    return S.normalizeDocument(doc);
  };
  window.draw = function (doc, context) {
    var host = document.createElement('div'); host.className = 'display-canvas'; host.dataset.direction = context.direction;
    host.style.cssText = 'position:fixed;left:0;top:0;margin:0;max-width:none;aspect-ratio:auto;z-index:-1;width:' + doc.canvas.width + 'px;height:' + doc.canvas.height + 'px'; host.style.setProperty('--canvas-w', String(doc.canvas.width));
    document.body.appendChild(host); host.innerHTML = R.canvasHTML(doc, context); R.fitText(host);
    var zero = host.getBoundingClientRect(), out = [];
    host.querySelectorAll('.canvas-module').forEach(function (part) {
      if (/table/.test(part.dataset.moduleType)) return;
      var walk = document.createTreeWalker(part, 4), node;
      while ((node = walk.nextNode())) {
        if (!node.textContent.trim()) continue;
        var range = document.createRange(); range.selectNodeContents(node);
        var box = range.getBoundingClientRect(), css = getComputedStyle(node.parentElement);
        out.push({ id: part.dataset.moduleId, says: node.textContent.trim(), x: box.left - zero.left, y: box.top - zero.top + box.height / 2, letters: parseFloat(css.fontSize), ink: css.color, weight: css.fontWeight });
      }
      part.querySelectorAll('.wx-icon').forEach(function (icon) { var box = icon.getBoundingClientRect(); out.push({ id: part.dataset.moduleId, says: 'the sky', x: box.left - zero.left, y: box.top - zero.top + box.height / 2, letters: box.width, ink: '', weight: '' }); });
    });
    host.remove();
    return out;
  };
  // what is not where it was, or not as it was
  window.moved = function (before, after, down) {
    var left = after.slice(), out = [];
    before.forEach(function (one) {
      var at = left.findIndex(function (other) { return other.says === one.says && Math.abs(other.x - one.x) <= 2 && Math.abs(other.y - one.y) <= (down || 2) && Math.abs(other.letters / one.letters - 1) <= 0.02 && other.ink === one.ink && other.weight === one.weight; });
      if (at < 0) out.push([one, left.filter(function (other) { return other.says === one.says; })[0] || 'gone']); else left.splice(at, 1);
    });
    return out.concat(left.map(function (one) { return ['new', one]; }));
  };
  window.apart = function (doc, id, context) { var made = A.plan(doc, id, function (scene) { return [Object.assign({}, context, { scene: scene })]; }, document); return made && { made: made, ids: A.put(doc, id, made) }; };
  return true;
})()`;

test('every part of every ready template, taken apart alone: nothing moves and no letter changes, wide and tall, in four languages', { timeout: 240000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const p = s.studio;
  await p.goto('/studio/?ap=YQM'); await p.start(); await p.js(IN_THE_PAGE); await p.js('document.fonts.ready.then(function(){return true;})');
  const found = await p.js(`(function () {
    var out = { taken: 0, kinds: {}, wrong: [] }, T = window.OrionStudioTemplates, A = window.OrionStudioApart;
    T.LIST.filter(function (one) { return one.family !== 'checkin'; }).forEach(function (template) {
      template.screens.forEach(function (screen, index) {
        ['wide', 'tall'].forEach(function (shape) {
          ['en', 'fr', 'ja', 'ar'].forEach(function (language) {
            var whole = designOf(template, index, shape), context = ctx(template.family, language), before = draw(whole, context);
            whole.modules.forEach(function (part) {
              // (one that is hidden in the usual look cannot be picked there; the lists,
              // the steps and the aeroplane: tests/studio-rest.test.js)
              if (part.enabled === false || /table/.test(part.type) || !A.can(part, template.family, null)) return;
              var doc = JSON.parse(JSON.stringify(whole)), its = apart(doc, part.id, context);
              if (!its) { out.wrong.push([part.id, shape, language, 'is one thing']); return; }
              if (doc.modules.map(function (one) { return one.order; }).sort(function (a, b) { return a - b; }).some(function (order, at) { return order !== at; })) out.wrong.push([part.id, 'the order of what is in front']);
              out.taken += 1; var kind = part.type + ' ' + (part.props.shows || ''), roles = Object.keys(its.ids).join(' '); if (roles.length > (out.kinds[kind] || '').length) out.kinds[kind] = roles;
              // (a card beside it, whose letters were held to the size of this one's, is not its own)
              var mine = function (one) { return one.id === part.id || one.id.indexOf(part.id + '__') === 0; };
              // (a part is no lower than a 25th of the screen: small words at the very top of a tall one come 3 pixels down)
              var bad = moved(before.filter(mine), draw(doc, context).filter(mine), shape === 'tall' ? 4 : 2);
              if (bad.length) out.wrong.push([part.id, shape, language, bad[0]]);
            });
          });
        });
      });
    });
    return out;
  })()`);
  assert.deepEqual(found.wrong, []);
  assert.ok(found.taken >= 100, 'parts taken apart: ' + found.taken);
  assert.equal(found.kinds['flight-piece gate'], 'box value title');
  assert.equal(found.kinds['flight-piece weather'], 'box value icon title under');
  assert.equal(found.kinds['clock '], 'time date');
  // words on a ground of their own, a clock on one, and the words on an advert
  const more = await p.js(`(function () {
    var photo = '/logos/cities/YOW.jpg', grounds = { glass: { surface: 'glass' }, solid: { surface: 'solid' }, airline: { surface: 'airline' }, colour: { behind: { colour: '#ffffff' } }, picture: { behind: { picture: photo, shade: 72, focus: 'se' } } }, out = { wrong: [], boxes: {} };
    var kinds = { text: { text: { en: 'Good morning to all of you', fr: 'Bonjour à tous' }, size: 3 }, clock: { size: 4 }, 'flight-piece': { shows: 'status', showLabel: true, size: 4 } };
    ['#0b2545', '#f4f7fb'].forEach(function (background) {
      Object.keys(grounds).forEach(function (ground) {
        Object.keys(kinds).forEach(function (type) {
          var doc = designOf(window.OrionStudioTemplates.find('gate-one'), 0, 'wide'), context = ctx('gids', 'en');
          doc.canvas.background = background; delete doc.canvas.backgroundFrom; doc.scenes = []; doc.modules = [{ id: 'one', type: type, enabled: true, order: 0, props: Object.assign({}, kinds[type], grounds[ground]), layout: { x: 20, y: 30, w: 44, h: 26 } }];
          var before = draw(doc, context), its = apart(doc, 'one', context), bad = its ? moved(before, draw(doc, context)) : ['nothing'];
          if (bad.length) out.wrong.push([background, ground, type, bad[0]]);
          if (its) out.boxes[ground + ' ' + type] = doc.modules[0].props;
        });
      });
    });
    var doc = designOf(window.OrionStudioTemplates.find('gate-one'), 0, 'wide'), context = ctx('gids', 'en');
    doc.scenes = []; doc.modules = [{ id: 'advert', type: 'advertisement', enabled: true, order: 0, props: { images: [photo], headline: { en: 'Winter sun', fr: 'Soleil' }, body: { en: 'From 399 dollars', fr: 'De 399 dollars' }, seconds: 9 }, layout: { x: 20, y: 30, w: 50, h: 50 } }];
    var before = draw(doc, context), its = apart(doc, 'advert', context);
    // long words on an advert: on as many lines, each as it was
    out.lines = [['A very long headline about winter sun in the south of the world', 'From 399 dollars', 44, 50], ['Enjoy a warm meal before your flight in our restaurant', 'Level 2, beside gate 4', 36, 60], ['Harbour tours every day', 'Ask at the desk', 30, 50]].map(function (one) {
      var ad = JSON.parse(JSON.stringify(doc)), lines = function () {
        var host = document.createElement('div'); host.className = 'display-canvas'; host.style.cssText = 'position:fixed;left:0;top:0;margin:0;max-width:none;aspect-ratio:auto;width:1920px;height:1080px'; host.style.setProperty('--canvas-w', '1920'); document.body.appendChild(host);
        host.innerHTML = window.OrionStudioRender.canvasHTML(ad, context); window.OrionStudioRender.fitText(host);
        var said = []; host.querySelectorAll('.mod-band b,.mod-band span,.fx-text').forEach(function (words) { var text = document.createTreeWalker(words, 4).nextNode(), range = document.createRange(), top = null, line = ''; if (!text) return; for (var i = 0; i < text.data.length; i++) { if (text.data[i] === ' ') { line += ' '; continue; } range.setStart(text, i); range.setEnd(text, i + 1); var y = range.getBoundingClientRect().top; if (top !== null && y - top > 4) { said.push(line.trim()); line = ''; } top = y; line += text.data[i]; } said.push(line.trim()); });
        host.remove(); return said.join(' / ');
      };
      ad.modules = [{ id: 'advert', type: 'advertisement', enabled: true, order: 0, props: { images: [photo], headline: { en: one[0] }, body: { en: one[1] } }, layout: { x: 4, y: 4, w: one[2], h: one[3] } }];
      var whole = lines(); apart(ad, 'advert', context); return [whole, lines()];
    });
    // while a message stands across the foot of the screen, and everything above it is
    // closer together: the places are still those of the whole screen
    var placed = function (moment) {
      var screen = designOf(window.OrionStudioTemplates.find('gate-one'), 0, 'wide'); screen.scenes = []; screen.modules = screen.modules.filter(function (one) { return ['status', 'todo', 'countdown', 'steps'].indexOf(one.props.shows) === -1 && !one.props.instead; });
      var given = ctx('gids', 'en', moment), band = /cm-always/.test(window.OrionStudioRender.canvasHTML(screen, given)); apart(screen, 'gate0-gate', given);
      return [band, screen.modules.filter(function (one) { return one.id.indexOf('gate0-gate__') === 0; }).map(function (one) { return one.layout; })];
    };
    out.calm = placed('waiting'); out.final = placed('final');
    out.advert = { ids: its && Object.keys(its.ids).join(' '), moved: moved(before, draw(doc, context)), props: doc.modules[0].props };
    return out;
  })()`);
  assert.deepEqual(more.wrong, []);
  // the picture is as dark as it was drawn: darker under a status than under words
  for (const [type, shade] of [['text', 72], ['clock', 72], ['flight-piece', 85]]) {
    const { radius, ...picture } = more.boxes['picture ' + type];
    assert.deepEqual(picture, { card: true, fill: '#0c1b2d', behind: { picture: '/logos/cities/YOW.jpg', shade, focus: 'se' } }, type);
    assert.ok(radius > 0, type);
  }
  assert.deepEqual([more.boxes['colour text'].fill, more.boxes['airline clock'].fillFrom, more.boxes['glass flight-piece'].fill], ['#ffffff', 'airline', '#0c1b2d8c']);
  for (const [whole, pieces] of more.lines) assert.equal(pieces, whole);
  assert.ok(more.lines.every(([whole]) => whole.split(' / ').length > 2), 'they are of several lines: ' + JSON.stringify(more.lines));
  assert.deepEqual([more.calm[0], more.final[0], more.calm[1].length], [false, true, 3]);
  assert.deepEqual(more.final[1], more.calm[1], 'taken apart while a final call stands across the screen');
  assert.deepEqual(more.advert, { ids: 'picture band headline body', moved: [], props: { images: ['/logos/cities/YOW.jpg'], seconds: 9 } });
  assert.deepEqual(s.errors, []);
});

test('the looks of the screen: each has its own of the pieces, as it had of the part', { timeout: 240000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const p = s.studio;
  await p.goto('/studio/?ap=YQM'); await p.start(); await p.js(IN_THE_PAGE); await p.js('document.fonts.ready.then(function(){return true;})');
  const its = await p.js(`(function () {
    var doc = designOf(window.OrionStudioTemplates.find('gate-one'), 0, 'wide'), context = ctx('gids', 'en');
    var look = function (id, more) { return { id: id, label: id, rule: { kind: 'none' }, overrides: { time: more } }; };
    doc.modules = [{ id: 'time', type: 'flight-piece', enabled: true, order: 0, props: { shows: 'time', size: 5, surface: 'glass', showLabel: false }, layout: { x: 20, y: 30, w: 44, h: 26 } }, { id: 'over', type: 'text', enabled: true, order: 1, props: { text: { en: 'Hi' }, size: 2 }, layout: { x: 2, y: 2, w: 10, h: 8 } }];
    doc.scenes = [look('away', { enabled: false }), look('moved', { layout: { x: 50, y: 60, w: 44, h: 26 } }), look('large', { props: { size: 9, color: '#f9c20b' } }), look('titled', { props: { showLabel: true } }), look('bare', { props: { surface: 'none' } }), look('photo', { props: { surface: 'none', behind: { picture: '/logos/cities/YOW.jpg', shade: 72 } } })];
    var names = ['default'].concat(doc.scenes.map(function (one) { return one.id; })), before = {}, out = {};
    names.forEach(function (name) { before[name] = draw(doc, ctx('gids', 'en', 'waiting', name)); });
    var made = apart(doc, 'time', context); doc = window.OrionStudioSchema.normalizeDocument(JSON.parse(JSON.stringify(doc)));
    names.forEach(function (name) { out[name] = moved(before[name], draw(doc, ctx('gids', 'en', 'waiting', name))); });
    return { moved: out, ids: made.ids, doc: doc, left: doc.scenes.some(function (one) { return !!one.overrides.time; }) };
  })()`);
  for (const name of Object.keys(its.moved)) assert.deepEqual(its.moved[name], [], name);
  assert.equal(its.left, false, 'nothing is kept for a part that is gone');
  assert.deepEqual(Object.keys(its.ids).sort(), ['box', 'title', 'value']);
  const by = (id) => its.doc.modules.find((m) => m.id === id), look = (id) => its.doc.scenes.find((one) => one.id === id).overrides;
  // the title is there in the look that has one, and away in the usual one
  assert.equal(by('time__title').enabled, false); assert.deepEqual(look('titled').time__title, { enabled: true });
  assert.deepEqual([look('away').time__box, look('away').time__value], [{ enabled: false }, { enabled: false }]);
  assert.deepEqual(look('bare').time__box, { enabled: false });
  assert.deepEqual(look('photo').time__box.props.behind, { picture: '/logos/cities/YOW.jpg', shade: 72 });
  // letters that were written in the dark of a ground, in a look with nothing behind them on a
  // pale screen; words and adverts whose look has other words, no ground, no picture
  const kinds = await p.js(`(function () {
    var photo = '/logos/cities/YOW.jpg', none = { surface: 'none' }, out = {};
    var tries = {
      'gate, pale': ['#f4f7fb', { type: 'flight-piece', props: { shows: 'gate', size: 6, surface: 'solid' } }, { bare: { props: none }, other: { props: { surface: 'none', color: '#1fa65a' } } }],
      'status, pale': ['#f4f7fb', { type: 'flight-piece', props: { shows: 'status', size: 6, surface: 'solid' } }, { bare: { props: none } }],
      'clock, pale': ['#f4f7fb', { type: 'clock', props: { size: 5, surface: 'solid' } }, { bare: { props: none }, nodate: { props: { showDate: false } } }],
      'words': ['#0b2545', { type: 'text', props: { text: { en: 'Welcome' }, size: 4, surface: 'solid' } }, { bare: { props: none }, late: { props: { surface: 'none', size: 6, text: { en: 'Flight delayed, new time soon' } }, layout: { x: 50, y: 60, w: 44, h: 26 } } }],
      'advert': ['#0b2545', { type: 'advertisement', props: { images: [photo], headline: { en: 'Sun' }, body: { en: 'From 399' }, seconds: 9 } }, { other: { props: { headline: { en: 'Snow in the mountains all winter long, from Moncton' } } }, place: { props: { images: ['/logos/cities/YUL.jpg'] }, layout: { x: 50, y: 50, w: 44, h: 40 } } }],
      'advert with no picture': ['#0b2545', { type: 'advertisement', props: { images: [photo], headline: { en: 'Sun' }, body: { en: 'From 399' }, seconds: 9 } }, { away: { props: { images: [] } } }]
    };
    Object.keys(tries).forEach(function (name) {
      var its = tries[name], doc = designOf(window.OrionStudioTemplates.find('gate-one'), 0, 'wide'), before = {};
      doc.canvas.background = its[0]; delete doc.canvas.backgroundFrom; delete doc.canvas.backgroundImage;
      doc.modules = [Object.assign({ id: 'one', enabled: true, order: 0, layout: { x: 20, y: 30, w: 44, h: 30 } }, its[1])];
      doc.scenes = Object.keys(its[2]).map(function (id) { return { id: id, label: id, rule: { kind: 'none' }, overrides: { one: its[2][id] } }; });
      var looks = ['default'].concat(Object.keys(its[2]));
      looks.forEach(function (look) { before[look] = draw(doc, ctx('gids', 'en', 'waiting', look)); });
      apart(doc, 'one', ctx('gids', 'en')); doc = window.OrionStudioSchema.normalizeDocument(JSON.parse(JSON.stringify(doc)));
      out[name] = {}; looks.forEach(function (look) { var seen = draw(doc, ctx('gids', 'en', 'waiting', look)); out[name][look] = look === 'away' ? seen.map(function (one) { return one.says; }).concat(Object.keys(doc.scenes.find(function (one) { return one.id === 'away'; }).overrides)) : moved(before[look], seen); });
    });
    // two cards alike share the size of the longer time: taken apart one after the other, still
    var two = designOf(window.OrionStudioTemplates.find('gate-one'), 0, 'wide'), card = function (id, shows, x, order) { return { id: id, type: 'flight-piece', enabled: true, order: order, props: { shows: shows, size: 9, surface: 'solid', align: 'center', fitBox: true }, layout: { x: x, y: 30, w: 20, h: 24 } }; };
    two.modules = [card('a', 'time', 10, 0), card('b', 'boarding', 50, 1)]; two.scenes = [];
    var size = function (id) { return two.modules.find(function (part) { return part.id === id + '__value'; }).props.size; };
    apart(two, 'a', ctx('gids', 'en', 'final')); apart(two, 'b', ctx('gids', 'en', 'final')); out.alike = [size('a'), size('b')];
    return out;
  })()`);
  assert.equal(kinds.alike[0], kinds.alike[1]); assert.ok(kinds.alike[0] < 9, 'smaller than asked for, to fit: ' + kinds.alike[0]); delete kinds.alike;
  assert.deepEqual(kinds['advert with no picture'].away, ['Sun', 'From 399', 'one__picture'], 'its words stay, the picture that staff took out is out'); delete kinds['advert with no picture'].away;
  for (const name of Object.keys(kinds)) for (const look of Object.keys(kinds[name])) assert.deepEqual(kinds[name][look], [], name + ', ' + look);
  // in the order it had: its ground, its number, its title, and what was over it
  assert.deepEqual(its.doc.modules.slice().sort((a, b) => a.order - b.order).map((m) => m.id), ['time__box', 'time__value', 'time__title', 'over']);
  assert.deepEqual(s.errors, []);
});

test('the screen turned for a tall TV and back: the pieces go where the part goes', () => {
  const doc = { canvas: { width: 1920, height: 1080 }, scenes: [], modules: [] }, its = Templates.partOf('gate1-boarding').part;
  const box = ([x, y, w, h]) => ({ x, y, w, h });
  doc.modules = [{ id: 'gate1-boarding__box', type: 'box', order: 0, enabled: true, props: {}, layout: box(its.wide) }, { id: 'gate1-boarding__value', type: 'flight-piece', order: 1, enabled: true, props: { shows: 'boarding', only: 'value', size: 5 }, layout: { x: its.wide[0], y: its.wide[1] + its.wide[3] / 2, w: its.wide[2], h: its.wide[3] / 2 } }, { id: 'mine__value', type: 'text', order: 2, enabled: true, props: { size: 3 }, layout: { x: 10, y: 10, w: 20, h: 10 } }];
  const first = plain(doc.modules), turned = Templates.turn(doc, 'tall');
  const at = (id) => turned.modules.find((m) => m.id === id), near = (a, b) => Object.keys(b).forEach((key) => assert.ok(Math.abs(a[key] - b[key]) < 0.06, key + ' ' + a[key] + ' ' + b[key]));
  near(at('gate1-boarding__box').layout, box(its.tall));
  near(at('gate1-boarding__value').layout, { x: its.tall[0], y: its.tall[1] + its.tall[3] / 2, w: its.tall[2], h: its.tall[3] / 2 });
  // the letters are as large beside the box as they were
  const share = (m, canvas, height) => m.props.size / 100 * canvas.width / (height / 100 * canvas.height);
  assert.ok(share(at('gate1-boarding__value'), turned.canvas, its.tall[3]) <= share(first[1], { width: 1920, height: 1080 }, its.wide[3]) + 0.01);
  assert.ok(at('gate1-boarding__value').props.size > 5, 'a tall screen is narrower: larger in hundredths of it');
  assert.deepEqual(at('mine__value').layout, first[2].layout, 'a part of no template keeps its share of the picture');
  const back = Templates.turn(turned, 'wide');
  first.slice(0, 2).forEach((was) => near(back.modules.find((m) => m.id === was.id).layout, was.layout));
});

test('turned with looks of their own, and the pieces of a part that staff added themselves', () => {
  const wide = { width: 1920, height: 1080 }, box = ([x, y, w, h]) => ({ x, y, w, h }), near = (a, b, by) => ['x', 'y', 'w', 'h'].forEach((key) => assert.ok(Math.abs(a[key] - b[key]) < (by || 0.06), key + ' ' + a[key] + ' ' + b[key]));
  // the Cancelled look of the ready screen has its own place for the departure, in both shapes
  const found = Templates.partOf('gate0-time'), look = found.looks.find((one) => one.parts['gate0-time'] && one.parts['gate0-time'].wide && one.parts['gate0-time'].tall), places = look.parts['gate0-time'];
  const value = (at) => ({ x: at[0], y: at[1] + at[3] / 2, w: at[2], h: at[3] / 2 });
  const doc = { canvas: wide, modules: [{ id: 'gate0-time__box', type: 'box', order: 0, props: {}, layout: box(found.part.wide) }, { id: 'gate0-time__value', type: 'flight-piece', order: 1, props: { shows: 'time', only: 'value', size: 5 }, layout: value(found.part.wide) }],
    scenes: [{ id: look.id, overrides: { 'gate0-time__box': { layout: box(places.wide) }, 'gate0-time__value': { layout: value(places.wide), props: { size: 6 } } } }, { id: 'mine', overrides: { 'gate0-time__value': { props: { size: 10, color: '#f9c20b' } } } }] };
  const first = plain(doc), were = Templates.places(doc), turned = Templates.turn(doc, 'tall'), its = (id) => turned.scenes.find((one) => one.id === id).overrides;
  near(its(look.id)['gate0-time__box'].layout, box(places.tall)); near(its(look.id)['gate0-time__value'].layout, value(places.tall));
  const now = turned.modules[1].props.size; assert.ok(now !== 5 && Math.abs(its('mine')['gate0-time__value'].props.size / now - Math.min(2, 12 * 5 / now)) < 0.02, 'twice as large as in the usual look, there too');
  assert.deepEqual([its('mine')['gate0-time__value'].layout, its('mine')['gate0-time__value'].props.color], [undefined, '#f9c20b']);
  Templates.turn(doc, 'wide'); its(look.id)['gate0-time__value'].props.size = 2.5; delete its('mine')['gate0-time__value'].props.size; Templates.putBack(doc, were); assert.deepEqual(plain(doc), first, 'and back, as staff had it');
  // a part of staff's own on its ground: the title stays as close to the number as it was
  const own = (section, more) => [{ id: 'a__box', type: 'box', order: 0, section, props: { card: true }, layout: { x: 10, y: 20, w: 30, h: 40 } }, { id: 'b', type: 'flight-piece', order: 1, section, props: { shows: 'gate', only: 'value', size: 8 }, layout: { x: 11, y: 36, w: 28, h: 18 } }, { id: 'c', type: 'flight-piece', order: 2, section, props: { shows: 'gate', only: 'title', size: 2 }, layout: { x: 11, y: 28, w: 28, h: 6 } }].slice(more || 0);
  const middle = (m) => m.layout.y + m.layout.h / 2, gap = (d) => (middle(d.modules.find((m) => m.id === 'b')) - middle(d.modules.find((m) => m.id === 'c'))) / 100 * d.canvas.height / (d.modules.find((m) => m.id === 'b').props.size * d.canvas.width);
  {
    const mine = { canvas: plain(wide), scenes: [], modules: own('s1') }, was = gap(mine), tall = Templates.turn(mine, 'tall');
    assert.ok(Math.abs(gap(tall) - was) < 0.02, was + ' ' + gap(tall)); assert.deepEqual(tall.modules[0].layout, { x: 10, y: 20, w: 30, h: 40 }, 'its ground keeps its share of the picture'); assert.deepEqual(tall.modules.map((m) => m.props.size), [undefined, 8, 2]);
    for (const m of tall.modules) assert.ok(m.layout.h >= 4 && m.layout.y >= 20 && m.layout.y + m.layout.h <= 60, JSON.stringify(m.layout));
    const back = Templates.turn(tall, 'wide'); assert.ok(Math.abs(gap(back) - was) < 0.02, 'back: ' + was + ' ' + gap(back));
  }
  // with no ground of its own, or on a Colour box of staff's: as everything else
  for (const modules of [own('s1', 1), own('s1').map((m) => Object.assign(m, { props: Object.assign({}, m.props, { card: undefined }) }))]) { const same = plain(modules); assert.deepEqual(plain(Templates.turn({ canvas: plain(wide), scenes: [], modules }, 'tall').modules), same); }
  // in no section, or words of staff: each keeps its share, as every other part
  const apart = { canvas: plain(wide), scenes: [], modules: own(undefined) }, same = plain(apart.modules); assert.deepEqual(plain(Templates.turn(apart, 'tall').modules), same);
  // (moved in a look: as close there)
  const moved = { canvas: plain(wide), modules: own('s1'), scenes: [{ id: 'late', overrides: { a__box: { layout: { x: 50, y: 50, w: 30, h: 40 } }, b: { layout: { x: 51, y: 66, w: 28, h: 18 } }, c: { layout: { x: 51, y: 58, w: 28, h: 6 } } } }] };
  const there = Templates.turn(moved, 'tall').scenes[0].overrides, usual = moved.modules; near({ x: 0, w: 0, h: 0, y: there.b.layout.y - there.c.layout.y }, { x: 0, w: 0, h: 0, y: usual[1].layout.y - usual[2].layout.y }); assert.equal(there.b.layout.x, 51);
});

test('turned and turned back, as often as staff like: nothing gets smaller, nothing leaves its card, and what was never taken apart is as it was', () => {
  const size = { wide: { width: 1920, height: 1080 }, tall: { width: 1080, height: 1920 } }, other = { wide: 'tall', tall: 'wide' };
  const at = (x, y, w, h) => ({ x, y, w, h }), fact = (id, only, letters, layout, more) => Object.assign({ id, type: 'flight-piece', enabled: true, section: 's1', props: { shows: 'time', only, size: letters }, layout }, more);
  const round = (shape, modules, scenes) => { const doc = { canvas: plain(size[shape]), scenes: scenes || [], modules: modules.map((m, order) => Object.assign({ order, enabled: true, section: 's1' }, plain(m))) }, first = plain(doc); Templates.turn(doc, other[shape]); const there = plain(doc); for (let i = 0; i < 3; i++) { Templates.turn(doc, shape); if (i < 2) Templates.turn(doc, other[shape]); } return { first, there, back: plain(doc) }; };
  const close = (a, b, by) => a.modules.forEach((m, i) => { const was = b.modules[i]; assert.equal(m.props.size, was.props.size, m.id); for (const key of ['x', 'y', 'w', 'h']) assert.ok(Math.abs(m.layout[key] - was.layout[key]) <= by, m.id + ' ' + key + ' ' + m.layout[key] + ' ' + was.layout[key]); });
  // every part of every ready screen: the letters of its pieces
  let seen = 0;
  for (const template of Templates.LIST) for (const screen of template.screens) for (const one of screen.parts.filter((its) => its.wide && its.tall)) for (const shape of ['wide', 'tall']) {
    const box = one[shape], its = round(shape, [fact(one.id + '__value', 'value', 6, at(box[0], box[1] + box[3] / 2, box[2], box[3] / 2))]); seen += 1;
    assert.ok(Math.abs(its.back.modules[0].props.size - 6) < 0.05, one.id + ' ' + shape + ' ' + its.back.modules[0].props.size);
  }
  assert.ok(seen > 60);
  // a card made on a tall screen has no room for its words as large as before: they keep their share, and have it back
  const card = { id: 'a__box', type: 'box', props: { card: true }, layout: at(20, 40, 45, 11) }, tall = [card, fact('a__value', 'value', 9.64, at(22, 43.07, 41, 7.33)), fact('a__title', 'title', 2.88, at(22, 40.1, 41, 4))];
  let its = round('tall', tall); assert.deepEqual(its.back, its.first); assert.deepEqual(its.there.modules, its.first.modules);
  // made on a wide one: close together there, and back; also the piece that one look has moved a little
  const wide = [{ id: 'a__box', type: 'box', props: { card: true }, layout: at(30, 30, 28, 24) }, fact('a__value', 'value', 5.82, at(31, 36.92, 26, 15.32)), fact('a__title', 'title', 1.9, at(31, 32.62, 26, 4.54))], look = (x) => [{ id: 'late', overrides: { a__value: { layout: at(x, 36.92, 26, 15.32) } } }];
  its = round('wide', wide, look(32)); close(its.back, its.first, 0.3);
  const usual = its.there.modules[1].layout; assert.ok(usual.h < 6); assert.deepEqual(its.there.scenes[0].overrides, { a__value: { layout: Object.assign({}, usual, { x: 32 }) } }, 'as in the usual look, one to the right');
  // (moved alone in a look, where it alone would have room: with the others all the same)
  const roomy = [{ id: 'a__box', type: 'box', props: { card: true }, layout: at(20, 40, 45, 22) }, fact('a__value', 'value', 5, at(22, 48.5, 41, 5)), fact('a__title', 'title', 2, at(22, 41, 41, 4))];
  its = round('tall', roomy, [{ id: 'late', overrides: { a__value: { layout: at(23, 48.5, 41, 5) } } }]); assert.deepEqual(its.there.modules, its.first.modules); assert.deepEqual(its.there.scenes, its.first.scenes);
  // two cards on one panel of staff's, and a clock without its date, never apart: where they were
  const panel = { id: 'panel', type: 'box', props: {}, layout: at(4, 4, 92, 92) }, clock = { id: 'clock', type: 'clock', props: { showDate: false, size: 9 }, layout: at(6, 8.5, 56, 7) };
  for (const shape of ['wide', 'tall']) { its = round(shape, [panel, fact('b__value', 'value', 6, at(8, 13, 40, 13)), fact('b__title', 'title', 2, at(8, 8, 40, 5)), fact('c__value', 'value', 6, at(8, 77, 40, 13)), clock]); assert.deepEqual(its.there.modules, its.first.modules); assert.deepEqual(its.back, its.first); }
});

// ═══ BY HAND ══════════════════════════════════════════════════════════════

test('by hand: the picture of the weather is as large as its box, and its panel offers only what does something to it', { timeout: 240000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const p = s.studio, sky = '#studioCanvas .canvas-module[data-module-id="gate0-weather__icon"]', wide = () => p.js(`(function(){var n=document.querySelector('${sky} .wx-icon').getBoundingClientRect(),c=document.querySelector('#studioCanvas').getBoundingClientRect();return Math.min(n.width,n.height)/c.width*100})()`);
  await p.goto('/studio/?ap=YQM'); await p.start(); await p.click('[data-template="gate-one"]'); await p.editor();
  await p.click('#studioCanvas .canvas-module[data-module-id="gate0-weather"]');
  const before = await p.js(`(function(){var n=document.querySelector('#studioCanvas [data-module-id="gate0-weather"] .wx-icon').getBoundingClientRect(),c=document.querySelector('#studioCanvas').getBoundingClientRect();return n.width/c.width*100})()`);
  await p.click('#easyPanel [data-easy="pieces"]'); await p.until('its pieces', `!!document.querySelector('${sky}')`);
  assert.ok(Math.abs(await wide() - before) < 0.05, 'as large as it was');
  await p.click(sky); await p.click(sky);
  const heads = await p.js(`[].map.call(document.querySelectorAll('#easyPanel h3'),function(n){return n.textContent})`);
  for (const no of ['Colour', 'Size', 'Thickness']) assert.equal(heads.indexOf(no), -1, no);
  for (const yes of ['Behind it', 'Line up']) assert.ok(heads.indexOf(yes) !== -1, yes);
  const is = (await p.doc((d) => d.modules.some((m) => m.id === 'gate0-weather__icon'))).modules.find((m) => m.id === 'gate0-weather__icon');
  assert.deepEqual([is.props.size, is.props.weight], [undefined, undefined]);
  await p.js(`document.querySelector('#easyPanel details[data-fold="exact"]').open=true`);
  for (const [key, value] of [['w', is.layout.w * 19.2 * 2], ['h', is.layout.h * 10.8 * 2]]) { await p.type(`[data-place="${key}"]`, String(Math.round(value))); await p.key('Tab'); }
  await p.doc((d) => d.modules.find((m) => m.id === 'gate0-weather__icon').layout.h > is.layout.h * 1.9);
  assert.ok(Math.abs(await wide() / before - 2) < 0.05, 'twice the box, twice the picture');
  assert.deepEqual(s.errors, []);
});

test('by hand: in any moment of the flight, its number bigger and smaller without end, its ground put behind again, an advert with its first words, and no 61st thing', { timeout: 240000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const p = s.studio, panel = () => p.js(`document.querySelector('#easyPanel').innerText`), toast = () => p.js(`document.querySelector('#studioToast').innerText`), part = (id) => '#studioCanvas .canvas-module[data-module-id="' + id + '"]';
  const up = () => p.js(`(function(){var u=document.querySelector('#easyPanel [data-easy="up"],#easyPanel [data-together="up"]');if(u)u.click();})()`), moment = (words) => p.click('.easy-under-picture button', words), ids = (d, id) => d.modules.filter((m) => m.id.startsWith(id + '__')).sort((a, b) => a.order - b.order).map((m) => m.id.slice(id.length + 2));
  const one = (d, id) => d.modules.find((m) => m.id === id), apart = async (id) => { await up(); await p.click(part(id)); await p.click('#easyPanel [data-easy="pieces"]'); return p.doc((d) => ids(d, id).length > 1); };
  await p.goto('/studio/?ap=YQM'); await p.start(); await p.click('[data-template="gate-one"]'); await p.editor();
  // with the final call on the picture the minutes and the Status say other words, and come apart all the same
  await moment('Final call'); let doc = await apart('gate0-countdown'); assert.deepEqual(ids(doc, 'gate0-countdown').sort(), ['box', 'title', 'under', 'value'].filter((role) => role !== 'under' || one(doc, 'gate0-countdown__under')));
  doc = await apart('gate0-status'); assert.deepEqual(ids(doc, 'gate0-status'), ['box', 'value']);
  // and no letters are small for good because the flight was late when it was done
  await moment('Late'); doc = await apart('gate0-time'); const size = one(doc, 'gate0-time__value').props.size; assert.ok(size > 5, 'the size it has on time: ' + size);
  doc = await apart('gate0-boarding'); assert.equal(one(doc, 'gate0-boarding__value').props.size, size, 'two cards alike');
  assert.match(await panel(), /In “Boarding time”/); await p.click('#easyPanel [data-together="whole"]'); assert.match(await panel(), /They move together\. Pick one to change it alone\.\s+Title of Boarding time\s+Boarding time\s+Colour box/);
  // all of it smaller: its small title is no lower than a part can be, and holds nothing back
  const was = one(doc, 'gate0-boarding__value').props.size; await p.click('#easyPanel [data-together="smaller"]'); doc = await p.doc((d) => one(d, 'gate0-boarding__value').props.size < was * 0.92); assert.ok(one(doc, 'gate0-boarding__title').layout.h >= 4);
  await up(); await p.click(part('gate0-boarding__value')); await p.click(part('gate0-boarding__value'));
  assert.equal(await p.js(`document.querySelectorAll('#easyPanel [data-choice="size"]').length`), 0);
  for (let i = 0; i < 3; i++) await p.click('#easyPanel [data-easy="bigger"]'); doc = await p.doc((d) => one(d, 'gate0-boarding__value').props.size > was * 1.15);
  await p.js(`(function(){for(var i=0;i<60&&document.querySelector('#studioToast').innerText!=='It is as small as it can be.';i++)document.querySelector('#easyPanel [data-easy="smaller"]').click();})()`);
  assert.equal(await toast(), 'It is as small as it can be.'); doc = await p.doc((d) => one(d, 'gate0-boarding__value').props.size === 1); assert.ok(one(doc, 'gate0-boarding__value').layout.h >= 4);
  // a word across the whole screen goes on growing until it fills it, and no further
  await p.js(`document.querySelector('#easyPanel details[data-fold="exact"]').open=true`); await p.type('#easyPanel [data-place="w"]', '1800'); await p.key('Tab'); await p.doc((d) => one(d, 'gate0-boarding__value').layout.w > 93);
  const shown = () => p.js(`(function(){var n=document.querySelector('${part('gate0-boarding__value')}'),w=n.querySelector('[data-fit]'),r=document.createRange();r.selectNodeContents(w);var b=r.getBoundingClientRect(),c=document.querySelector('#studioCanvas').getBoundingClientRect();return [parseFloat(getComputedStyle(w).fontSize)/c.width*100,b.width/c.width*100,b.height/c.height*100];})()`);
  const small = await shown(); await p.js(`(function(){for(var i=0;i<60&&document.querySelector('#studioToast').innerText!=='It is as big as it can be.';i++)document.querySelector('#easyPanel [data-easy="bigger"]').click();})()`);
  assert.equal(await toast(), 'It is as big as it can be.'); const large = await shown(); assert.ok(large[0] > small[0] * 5 && (large[1] > 80 || large[2] > 80), 'from ' + small + ' to ' + large);
  doc = await p.doc((d) => one(d, 'gate0-boarding__value').props.size > 5); assert.ok(one(doc, 'gate0-boarding__value').props.size < large[0] * 1.15, 'what is written is what is seen: ' + one(doc, 'gate0-boarding__value').props.size + ' ' + large[0]);
  // (a step that is refused leaves nothing behind, in the usual look and in another)
  const kept = async () => { const d = await p.doc(() => true); return JSON.stringify([d.modules, d.scenes]); }; let before = await kept(); await p.click('#easyPanel [data-easy="bigger"]'); assert.equal(await kept(), before);
  for (let i = 0; i < 12; i++) await p.click('#easyPanel [data-easy="smaller"]');
  // its ground in front, and behind again: under its own number, over the photo; a second time behind everything
  const corner = await p.js(`(function(){var r=document.querySelector('${part('gate0-time__box')}').getBoundingClientRect(),n=document.querySelector('${part('gate0-time__value')}').getBoundingClientRect();return [(r.left+n.left)/2+2,r.top+r.height*.7];})()`);
  await up(); await p.press(corner[0], corner[1]); await p.press(corner[0], corner[1] - 9); assert.match(await panel(), /^← All parts\s+Colour box/);
  const line = (d) => d.modules.slice().sort((a, b) => a.order - b.order).map((m) => m.id);
  await p.click('#easyPanel [data-easy="front"]'); doc = await p.doc((d) => line(d).pop() === 'gate0-time__box');
  await p.click('#easyPanel [data-easy="behind"]'); doc = await p.doc((d) => line(d).pop() !== 'gate0-time__box'); assert.deepEqual(ids(doc, 'gate0-time'), ['box', 'value', 'title']); assert.ok(line(doc).indexOf('gate0-time__box') > line(doc).indexOf('gate0-photo'));
  await p.click('#easyPanel [data-easy="behind"]'); doc = await p.doc((d) => line(d)[0] === 'gate0-time__box');
  // an advert has nothing to take apart until it has words
  await up(); await p.click('#easyPanel [data-easy-add="advertisement"]'); await p.until('pictures', `document.querySelectorAll('[data-pick-src]').length>0`); await p.click('[data-pick-src]');
  doc = await p.doc((d) => d.modules.some((m) => m.type === 'advertisement')); const can = () => p.js(`!!document.querySelector('#easyPanel [data-easy="pieces"]')`);
  assert.equal(await can(), false); await p.type('[data-easy-word="headline"]', 'Harbour tours'); assert.equal(await can(), true);
  await p.type('[data-easy-word="headline"]', ''); assert.equal(await can(), false); await p.type('[data-easy-word="headline"]', 'Harbour tours');
  await p.click('#easyPanel [data-easy="pieces"]'); doc = await p.doc((d) => !d.modules.some((m) => m.type === 'advertisement' && m.props.headline)); assert.equal(doc.modules.filter((m) => m.type === 'advertisement').length, 1);
  // sixty things, and the next one is not put on
  await up(); await p.click('#easyPanel [data-easy-add="box"]'); const room = 60 - (await p.doc((d) => d.modules.length > doc.modules.length)).modules.length;
  await p.js(`(function(){for(var i=0;i<${Number(room)};i++)document.querySelector('#easyPanel [data-easy="copy"]').click();})()`);
  await p.doc((d) => d.modules.length === 60); await up(); await p.click('#easyPanel [data-easy-add="flight-piece"][data-shows="flight"]');
  assert.equal(await toast(), 'A screen holds 60 things at most. Delete some first.'); assert.equal((await p.doc((d) => true)).modules.length, 60);
  assert.deepEqual(s.errors, []);
});

test('a step that is refused leaves nothing behind: in the usual look, in one with something of its own for the part, and in one without', () => {
  const source = /\n  function asItStands\(module\) \{[\s\S]*?\n  \}\n/.exec(fs.readFileSync(path.join(__dirname, '..', 'fids-current', 'js', 'studio.js'), 'utf8'))[0];
  const doc = () => ({ modules: [{ id: 'a', props: { size: 4, color: '#fff' }, layout: { x: 1, y: 2, w: 30, h: 10 } }], scenes: [{ id: 'own', overrides: { a: { props: { size: 5 } } } }, { id: 'none', overrides: { b: { enabled: false } } }, { id: 'new' }] });
  for (const id of ['', 'own', 'none', 'new']) {
    const now = doc(), module = now.modules[0], look = now.scenes.find((one) => one.id === id) || null;
    const putBack = vm.runInNewContext(source + 'asItStands', { overrideTargetScene: () => look })(module);
    if (look) { look.overrides = look.overrides || {}; const entry = look.overrides.a = look.overrides.a || {}; entry.layout = { x: 9 }; entry.props = entry.props || {}; entry.props.size = 9; } else { module.layout = { x: 9 }; module.props.size = 9; }
    putBack(); const first = doc(); if (id === 'new') first.scenes[2].overrides = {};
    assert.deepEqual(plain(now), first, id);
  }
});

test('a screen that is full stays as it was, and with no room for one more group the pieces are loose', () => {
  const STUDIO = read('fids-current/js/studio.js'), lift = (name) => new RegExp('\\n  function ' + name + '\\([\\s\\S]*?\\n  \\}\\n').exec(STUDIO)[0];
  const press = (others, sections, more, first) => {
    const said = [], doc = { family: 'gids', modules: [{ id: 'card', type: 'flight-piece', order: 0, enabled: true, props: { shows: 'gate' }, layout: { x: 5, y: 5, w: 30, h: 30 } }], sections: [], scenes: [] };
    for (let i = 0; i < others; i++) doc.modules.push({ id: 'words-' + i, type: 'text', order: i + 1, enabled: true, props: {}, layout: { x: 50, y: 50, w: 10, h: 10 } });
    for (let i = 0; i < sections; i++) { doc.sections.push({ id: 's' + (i + 1), name: 'Group ' + i }); ['a', 'b'].forEach((one) => doc.modules.push({ id: 'in-' + i + one, type: 'text', order: 100 + i, enabled: true, section: 's' + (i + 1), props: {}, layout: { x: 50, y: 50, w: 10, h: 10 } })); }
    if (first) first(doc);
    const before = JSON.stringify(doc), plan = () => ({ pieces: ['value', 'title'].map((role) => ({ role, type: 'flight-piece', props: { shows: 'gate', only: role }, layout: { x: 5, y: 5, w: 20, h: 10 } })), looks: {} });
    const box = Object.assign({ documentModel: doc, Schema, StudioData: { exampleMoment: () => [] }, airportContext: { iata: 'YQM' }, baseRows: () => [], renderContext: (c) => c, document: {}, Apart: Object.assign({}, Apart, { plan }), PARTS_MOST: Number(/PARTS_MOST = (\d+)/.exec(STUDIO)[1]), moduleById: (id) => doc.modules.find((one) => one.id === id),
      overrideTargetScene: () => null, toast: (word) => said.push(word), saveDraft: (word) => said.push('saved: ' + word), partName: () => 'Gate', freeSection: () => 's99', nameSection: (id, name) => doc.sections.push({ id, name }), selectedModuleId: 'card', isGateFact: () => false, mayOwnRow: () => false, renderCanvas() {}, renderEasyPanel() {} }, more);
    vm.createContext(box); vm.runInContext(lift('intoPieces'), box); box.intoPieces(doc.modules[0]);
    return { said: said.join(' | '), kept: JSON.stringify(doc) === before, doc };
  };
  const full = press(59, 0), last = press(58, 0), many = press(0, Schema.SECTIONS_MOST), look = press(0, 0, { overrideTargetScene: () => ({ id: 'late' }) }), one = press(0, 0, { Apart: Object.assign({}, Apart, { plan: () => null }) });
  // (v24335: a part that only that look shows comes apart there)
  let hidden = null; const there = press(0, 0, { overrideTargetScene: () => ({ id: 'late' }), moduleById: () => hidden }, (doc) => { hidden = doc.modules[0]; hidden.enabled = false; }); assert.match(there.said, /^saved: Each piece is now its own part/); assert.equal(there.doc.modules.length, 2);
  assert.deepEqual([full.kept, /^A screen holds 60 things at most/.test(full.said)], [true, true], full.said);
  assert.deepEqual([last.doc.modules.length, last.doc.modules.filter((m) => m.section === 's99').length], [60, 2], last.said);
  assert.deepEqual([many.doc.sections.length, many.doc.modules.filter((m) => /^card__/.test(m.id)).map((m) => m.section)], [Schema.SECTIONS_MOST, [undefined, undefined]]);
  assert.equal(many.said, 'saved: Each piece is now its own part.');
  assert.deepEqual([look.kept, look.said, one.kept, one.said], [true, 'Go to the usual look first.', true, 'This is one piece already.']);
});

test('by hand: a card is taken apart, its pieces are parts like any other, one undo makes it one again, and a TV shows the same', { timeout: 240000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const p = s.studio, panel = () => p.js(`document.querySelector('#easyPanel').innerText`), of = (doc) => doc.modules.filter((m) => m.id.startsWith('gate0-gate')).sort((a, b) => a.order - b.order);
  const pick = (id) => p.click('#studioCanvas .canvas-module[data-module-id="' + id + '"]');
  await p.goto('/studio/?ap=YQM'); await p.start(); await p.click('[data-template="gate-one"]'); await p.editor();
  await pick('gate0-gate'); assert.match(await panel(), /Take it apart\s+Each piece becomes its own part, where it is now\./);
  await p.click('#easyPanel [data-easy="pieces"]', 'Take it apart');
  assert.equal(await p.js(`document.querySelector('#studioToast').innerText`), 'Each piece is now its own part. They still move together.');
  let doc = await p.doc((d) => of(d).length === 3);
  assert.deepEqual(of(doc).map((m) => [m.id, m.type, m.props.only || '']), [['gate0-gate__box', 'box', ''], ['gate0-gate__value', 'flight-piece', 'value'], ['gate0-gate__title', 'flight-piece', 'title']]);
  assert.equal(new Set(of(doc).map((m) => m.section)).size, 1); assert.equal(doc.sections.find((one) => one.id === of(doc)[0].section).name, 'Gate');
  // the number is picked: it has its own colour and size, and no title to switch on
  assert.match(await panel(), /In “Gate”/); assert.equal(await p.js(`!!document.querySelector('#easyPanel [data-onoff="showLabel"]')||!!document.querySelector('#easyPanel [data-easy="pieces"]')||!!document.querySelector('#easyPanel [data-value="box"]')`), false);
  await p.click('#easyPanel [data-swatch="color"][data-colour="#f9c20b"]'); doc = await p.doc((d) => of(d)[1].props.color === '#f9c20b'); assert.notEqual(of(doc)[2].props.color, '#f9c20b', 'the title keeps its own');
  const high = of(doc)[1].layout, middle = (l) => l.y + l.h / 2;
  const size = of(doc)[1].props.size;
  await p.click('#easyPanel [data-easy="bigger"]'); doc = await p.doc((d) => of(d)[1].props.size > size * 1.09); assert.ok(Math.abs(middle(of(doc)[1].layout) - middle(high)) < 0.02, 'round the same middle'); assert.ok(of(doc)[1].layout.w > high.w * 1.09);
  // one undo each, and the third makes it one part again, letter for letter
  const undo = () => p.js(`(function(){[].find.call(document.querySelectorAll('button'),function(b){return b.textContent.trim()==='Undo';}).click();})()`);
  await undo(); await undo(); await undo(); doc = await p.doc((d) => of(d).length === 1);
  const made = Templates.make(Templates.find('gate-one').screens[0], 'wide', () => null, '').modules.find((m) => m.id === 'gate0-gate');
  assert.deepEqual([of(doc)[0].props, of(doc)[0].layout, (doc.sections || []).length], [plain(made.props), plain(made.layout), 0]);
  // in another look there is no button that does half of it
  await p.click('.easy-under-picture button', 'Cancelled'); await pick('gate0-gate'); await p.click('#easyPanel [data-easy="pieces"]');
  assert.equal(await p.js(`document.querySelector('#studioToast').innerText`), 'Go to the usual look first.');
  await p.click('.easy-under-picture button', 'The usual look');
  // on a TV, before and after: the same picture
  const put = async () => { await p.saved(); await p.click('#easyPutOn'); await p.until('the window of the TVs', `document.querySelector('#easyDialog').open&&!!document.querySelector('[data-tv-code="GATE44"]')`); await p.click('[data-tv-code="GATE44"]'); await p.click('#easyDialog .easy-go'); await p.title('Done'); await p.js(`(function(d){if(d.open)d.close();})(document.querySelector('#easyDialog'))`); };
  const LETTERS = `(function(){var z=document.querySelector('#playerFrame').getBoundingClientRect(),out=[];document.querySelectorAll('#playerFrame .canvas-module[data-module-id^="gate0-gate"]').forEach(function(m){var w=document.createTreeWalker(m,4),n;while((n=w.nextNode())){if(!n.textContent.trim())continue;var r=document.createRange();r.selectNodeContents(n);var b=r.getBoundingClientRect();out.push([n.textContent.trim(),Math.round(b.left-z.left),Math.round(b.top-z.top+b.height/2),Math.round(b.width)]);}});return out.sort();})()`;
  await pick('gate0-status'); await p.click('#easyPanel [data-choice="align"][data-value="left"]'); await put();
  const wall = await s.tv('GATE44', '10:00:00'); await wall.until('the gate', `location.pathname==='/studio/player.html'&&!!document.querySelector('#playerFrame [data-module-id="gate0-gate"] .fx-piece-value')`, 40000);
  const before = await wall.js(LETTERS); assert.equal(before.length, 2);
  await pick('gate0-gate'); await p.click('#easyPanel [data-easy="pieces"]'); await p.doc((d) => of(d).length === 3); await put();
  await wall.reload(); await wall.until('its pieces', `!!document.querySelector('#playerFrame [data-module-id="gate0-gate__value"] .fx-piece-value')`, 40000);
  const after = await wall.js(LETTERS); assert.equal(after.length, 2);
  before.forEach((one, i) => { assert.equal(after[i][0], one[0]); for (const k of [1, 2, 3]) assert.ok(Math.abs(after[i][k] - one[k]) <= 2, JSON.stringify([one, after[i]])); });
  assert.deepEqual(s.errors, []);
});
