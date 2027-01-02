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
  assert.equal(rules.showTime.yes, true);
  assert.equal(rules.size.max, Schema.lettersMost({ only: 'bare' }), 'the number of a card that fills its box');
  assert.equal(Schema.lettersMost({}), 12);
  const size = (props) => Number(/font-size:([\d.]+)cqw/.exec(Render.moduleHTML(part(Object.assign({ shows: 'gate' }, props)), context()))[1]);
  assert.deepEqual([size({ size: 30 }), size({ size: 30, only: 'bare' }), size({ size: 99, only: 'bare' })], [12, 30, Schema.lettersMost({ only: 'bare' })], 'every other part keeps to what it was');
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
  assert.deepEqual(Schema.PIECE_ONLY.map((only) => says({ shows: 'city', only }, Object.assign({ editing: true }, none))), ['', 'City', 'City', '', '']);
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
    const inside = Render.moduleHTML(part(props), now).replace(/^<div[^]*?>/, ''), seen = inside !== '</div>' && inside.indexOf('fx-piece-none') === -1, covers = Render.alwaysSaid(Object.assign(screen({}), { modules: [part({ shows: 'status' }), part(props, { id: 'over', order: 2 })] }), now).length > 0;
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

test('what can be taken apart has the button, and what is one thing has none', () => {
  const can = (type, props, family) => Apart.can({ type, props }, family || 'gids', null);
  for (const shows of ['gate', 'time', 'boarding', 'countdown', 'weather', 'localtime']) assert.equal(can('flight-piece', { shows }), true, shows);
  assert.equal(can('flight-piece', { shows: 'gate', showLabel: false }), false);
  assert.equal(can('flight-piece', { shows: 'gate', showLabel: false, surface: 'glass' }), true, 'what it stands on comes off');
  assert.equal(can('flight-piece', { shows: 'gate', only: 'title' }), false);
  assert.equal(can('flight-piece', { shows: 'gate', only: 'title', behind: { colour: '#123456' } }), true);
  assert.deepEqual(['logo', 'todo', 'steps', 'aircraft'].map((shows) => can('flight-piece', { shows, surface: 'solid' })), [false, false, false, false]);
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
              // (one that is hidden in the usual look cannot be picked there)
              if (part.enabled === false || !A.can(part, template.family, null)) return;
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
    assert.deepEqual(picture, { fill: '#0c1b2d', behind: { picture: '/logos/cities/YOW.jpg', shade, focus: 'se' } }, type);
    assert.ok(radius > 0, type);
  }
  assert.deepEqual([more.boxes['colour text'].fill, more.boxes['airline clock'].fillFrom, more.boxes['glass flight-piece'].fill], ['#ffffff', 'airline', '#0c1b2d8c']);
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

test('a screen that is full stays as it was, and with no room for one more group the pieces are loose', () => {
  const STUDIO = read('fids-current/js/studio.js'), lift = (name) => new RegExp('\\n  function ' + name + '\\([\\s\\S]*?\\n  \\}\\n').exec(STUDIO)[0];
  const press = (others, sections, more) => {
    const said = [], doc = { family: 'gids', modules: [{ id: 'card', type: 'flight-piece', order: 0, enabled: true, props: { shows: 'gate' }, layout: { x: 5, y: 5, w: 30, h: 30 } }], sections: [], scenes: [] };
    for (let i = 0; i < others; i++) doc.modules.push({ id: 'words-' + i, type: 'text', order: i + 1, enabled: true, props: {}, layout: { x: 50, y: 50, w: 10, h: 10 } });
    for (let i = 0; i < sections; i++) { doc.sections.push({ id: 's' + (i + 1), name: 'Group ' + i }); ['a', 'b'].forEach((one) => doc.modules.push({ id: 'in-' + i + one, type: 'text', order: 100 + i, enabled: true, section: 's' + (i + 1), props: {}, layout: { x: 50, y: 50, w: 10, h: 10 } })); }
    const before = JSON.stringify(doc), plan = () => ({ pieces: ['value', 'title'].map((role) => ({ role, type: 'flight-piece', props: { shows: 'gate', only: role }, layout: { x: 5, y: 5, w: 20, h: 10 } })), looks: {} });
    const box = Object.assign({ documentModel: doc, Schema, StudioData: { exampleMoment: () => [] }, airportContext: { iata: 'YQM' }, baseRows: () => [], renderContext: (c) => c, document: {}, Apart: Object.assign({}, Apart, { plan }), PARTS_MOST: Number(/PARTS_MOST = (\d+)/.exec(STUDIO)[1]),
      overrideTargetScene: () => null, toast: (word) => said.push(word), saveDraft: (word) => said.push('saved: ' + word), partName: () => 'Gate', freeSection: () => 's99', nameSection: (id, name) => doc.sections.push({ id, name }), selectedModuleId: 'card', renderCanvas() {}, renderEasyPanel() {} }, more);
    vm.createContext(box); vm.runInContext(lift('intoPieces'), box); box.intoPieces(doc.modules[0]);
    return { said: said.join(' | '), kept: JSON.stringify(doc) === before, doc };
  };
  const full = press(59, 0), last = press(58, 0), many = press(0, Schema.SECTIONS_MOST), look = press(0, 0, { overrideTargetScene: () => ({ id: 'late' }) }), one = press(0, 0, { Apart: Object.assign({}, Apart, { plan: () => null }) });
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
  await p.click('#easyPanel [data-choice="size"][data-value="small"]'); doc = await p.doc((d) => of(d)[1].props.size === 2.8); assert.ok(Math.abs(middle(of(doc)[1].layout) - middle(high)) < 0.02, 'round the same middle');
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
