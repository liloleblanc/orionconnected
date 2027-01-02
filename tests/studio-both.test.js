'use strict';
// TWO LANGUAGES TOGETHER, ANYWHERE (v24333). Every board at an airport says "Gate"
// and "Porte" at once; a screen of the Studio said one after the other. Now each
// part, or the whole screen in one press, can say two at once.
//   the rules   which part can say them in which way, on the page and the server
//   drawn       a number, a time and a city once; words in both; where there is no
//               room side by side, one under the other; Arabic from the same side
//   apart       the pieces of such a part look as the part did
//   by hand     one press, undone in one, on a TV, in three languages, in a look
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { open } = require('./render/studio-browser.js');
const { IN_THE_PAGE } = require('./render/apart-page.js');

globalThis.BoardStrings = require('../fids-current/js/board-strings.js');
const SHARED = {};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../fids-current/js/shared-names.js'), 'utf8'), { window: SHARED });
Object.assign(globalThis, SHARED);
const Schema = require('../fids-current/js/studio-schema.js');
const Render = require('../fids-current/js/studio-render.js');
const Data = require('../fids-current/js/studio-data.js');
const WORKER = fs.readFileSync(path.join(__dirname, '../workers/fids-proxy.js'), 'utf8');
const SERVER = (() => {
  const from = WORKER.indexOf('const STUDIO_GATE_FACTS ='), end = '__name(studioLayout, "studioLayout");', to = WORKER.indexOf(end);
  assert.ok(from > 0 && to > from, 'the worker has the rules');
  const line = (name) => new RegExp('\\n(?:const|var) ' + name + ' = [^\\n]+').exec(WORKER)[0], fonts = /\nconst BULK_FONT_KEYS = new Set\(\[[\s\S]*?\]\);/.exec(WORKER)[0];
  return vm.runInNewContext('(function(){function __name(f){return f;}' + fonts + line('R2_PUBLIC_BASE') + line('STUDIO_COUNTERS_MAX') + '\nvar STUDIO_WORD_PROPS={text:["text"],advertisement:["headline","body"]};function studioWords(v){return v;}\n' +
    line('STUDIO_HEAD_FACTS') + '\n' + WORKER.slice(from, to) + 'return {props:studioProps,layout:studioLayout,rules:STUDIO_PROP_RULES};})()');
})();

test('which part can say two languages at once, and in which way; a check-in screen has its own', () => {
  const both = ['turn', 'side', 'under'], ways = (type, props) => Array.from(Schema.bothWays(type, props || {}));
  assert.deepEqual([ways('text'), ways('clock'), ways('flight-piece', { shows: 'gate', only: 'title' }), ways('flight-piece', { shows: 'status' }), ways('flight-piece', { shows: 'steps', only: 'title' })], [both, both, both, both, both]);
  assert.deepEqual([ways('flight-piece', { shows: 'gate' }), ways('flight-piece', { shows: 'weather' })], [['turn', 'side'], ['turn', 'side']], 'the title over a card is one line');
  // long words stand under each other, the steps and the aeroplane beside each other
  assert.deepEqual([ways('flight-piece', { shows: 'todo' }), ways('flight-piece', { shows: 'todo', only: 'value' }), ways('flight-piece', { shows: 'todo', only: 'under' })], [['turn', 'under'], ['turn', 'under'], both]);
  assert.deepEqual([ways('flight-piece', { shows: 'steps' }), ways('flight-piece', { shows: 'steps', step: 'boarding' }), ways('flight-piece', { shows: 'aircraft' }), ways('flight-table', { later: true })], [['turn', 'side'], ['turn', 'side'], ['turn', 'side'], ['turn', 'side']]);
  // what has no words
  assert.deepEqual([ways('box'), ways('image'), ways('logo'), ways('flight-table', {}), ways('flight-piece', { shows: 'logo' }), ways('flight-piece', { shows: 'weather', only: 'icon' }), ways('flight-piece', { shows: 'steps', only: 'light' })], [[], [], [], [], [], [], []]);
  // the way it is said: the part's own, or the one it can
  assert.deepEqual([Schema.bothOf('text', { halves: 'side' }, 'fids'), Schema.bothOf('text', { halves: 'turn' }, 'fids'), Schema.bothOf('text', {}, 'fids'), Schema.bothOf('text', { halves: 'side' }, 'checkin'), Schema.bothOf('flight-piece', { shows: 'todo', halves: 'side' }, 'gids'), Schema.bothOf('flight-piece', { shows: 'aircraft', halves: 'under' }, 'gids'), Schema.bothOf('box', { halves: 'side' }, 'gids')], ['side', '', '', '', 'under', 'side', '']);
});

test('the pieces of a part that says two at once stay at the side of the first language', () => {
  const part = (id, x, props) => ({ id, type: 'flight-piece', enabled: true, props: Object.assign({ shows: 'steps', reads: 'ltr:g1' }, props), layout: { x, y: 10, w: 10, h: 10 } });
  const x = (all, now, together) => Schema.readRound(all, now, 'gids', together).map((one) => one.layout.x);
  const two = [part('a', 10, { halves: 'side' }), part('b', 20, {})], one = [part('a', 10, {}), part('b', 20, {})];
  assert.deepEqual([x(two, 'rtl', 'ltr'), x(two, 'ltr', 'ltr'), x(two, 'ltr', 'rtl'), x(two, 'rtl')], [[10, 20], [10, 20], [20, 10], [20, 10]]);
  assert.deepEqual([x(one, 'rtl', 'ltr'), x(one, 'ltr', 'rtl')], [[20, 10], [10, 20]], 'the others turn with the language');
  // in the editor the design is said that way round, and kept as it always was
  const doc = { family: 'gids', modules: two.map((its) => JSON.parse(JSON.stringify(its))), scenes: [] };
  assert.equal(Schema.turnReading(doc, 'rtl', 'rtl'), true); assert.deepEqual(doc.modules.map((its) => its.layout.x), [20, 10]);
  assert.equal(Schema.turnReading(doc, 'rtl', 'ltr'), true); assert.deepEqual(doc.modules.map((its) => its.layout.x), [10, 20]);
  Schema.turnReading(doc, 'rtl', 'rtl'); Schema.turnReading(doc, 'ltr'); assert.deepEqual(JSON.parse(JSON.stringify(doc.modules)), JSON.parse(JSON.stringify(two)));
});

test('the whole screen in one press: the titles over the columns of a list turn as its rows do, and a city is no word in two languages', () => {
  const STUDIO = fs.readFileSync(path.join(__dirname, '../fids-current/js/studio.js'), 'utf8'), lift = (name) => new RegExp('\\n  function ' + name + '\\((?:[^\\n]*\\}\\n|[\\s\\S]*?\\n  \\}\\n)').exec(STUDIO)[0];
  const part = (id, type, props) => ({ id, type, props }), words = { en: 'Destination', fr: 'Destination' };
  const studio = (modules) => { const documentModel = { family: 'gids', modules, scenes: [] }; return new Function('Schema', 'Render', 'documentModel', 'renderCanvas', 'renderEasyPanel', 'saveDraft', ['saysTwo', 'isColumnTitle', 'isGateWord', 'sayBoth', 'saysBoth'].map(lift).join('') + 'return { saysTwo, sayBoth, saysBoth };')(Schema, Render, documentModel, () => {}, () => {}, () => {}); };
  const all = [part('list__colto', 'text', { text: words }), part('list__gateword', 'text', { text: words }), part('list__title', 'text', { text: words }), part('a', 'flight-piece', { shows: 'gate' }), part('b', 'text', { text: { en: 'Doors 1\nZone A', fr: 'Portes 1\nZone A' } })], its = studio(all);
  assert.equal(its.saysBoth(), 'turn'); its.sayBoth(true);
  assert.deepEqual(all.map((one) => one.props.halves), [undefined, undefined, 'side', 'side', 'under'], 'not the titles over columns; words on lines of their own under each other');
  assert.equal(its.saysBoth(), 'side', 'and the button says so'); its.sayBoth(false); assert.ok(all.every((one) => !('halves' in one.props)));
  // the time at the city of the flight has the name of that city over it, and nothing else
  assert.deepEqual(['localtime', 'weather', 'boarding'].map((shows) => its.saysTwo('flight-piece', { shows, showLabel: true })), [false, true, true]);
  assert.equal(studio([part('list__colto', 'text', { text: words })]).saysBoth(), null, 'only titles: nothing to choose');
});

test('the server keeps the three ways and no other word', () => {
  ['turn', 'side', 'under'].forEach((way) => { ['text', 'clock', 'flight-piece'].forEach((type) => assert.equal(SERVER.props(Object.assign({ halves: way }, type === 'flight-piece' ? { shows: 'gate' } : {}), type, 'x', 'gids').halves, way, type + ' ' + way)); });
  assert.throws(() => SERVER.props({ halves: 'twice' }, 'clock', 'x', 'gids'));
  assert.equal(SERVER.props({ halves: 'turn' }, 'clock', 'Look 1', 'gids', true).halves, 'turn', 'in a look');
});

test('what stands in for a thing of a card that was taken apart is read on that card, whatever the screen behind it', () => {
  // (the minutes, when the flight boards: in their place stands what to do now)
  const flight = Data.exampleMoment('YQM', 'boarding')[0], row = Data.withFacts([flight.flight, flight.city, flight.gate, flight.time, flight.status], flight, []), air = { id: 'yqm', iata: 'YQM', name: 'Greater Moncton', timezone: 'America/Moncton' }, now = Data.exampleNow('America/Moncton');
  const drawn = (canvas, apart) => {
    const doc = Schema.newDocument({ airport: air, family: 'gids', blank: true, fromEmpty: true, id: 'one', name: 'x' }); Object.assign(doc.canvas, canvas); doc.sections = apart ? [{ id: 's1', name: 'x' }] : [];
    const at = { x: 10, y: 10, w: 50, h: 40 }, whole = { shows: 'countdown', instead: true, surface: 'glass', halves: 'side' };
    doc.modules = apart ? [{ id: 'card', type: 'box', section: 's1', enabled: true, order: 1, props: { fill: '#0c1b2de0', card: true }, layout: at }, { id: 'part', type: 'flight-piece', section: 's1', enabled: true, order: 2, props: { shows: 'countdown', instead: true, only: 'value', size: 3, halves: 'side' }, layout: { x: 15, y: 15, w: 40, h: 20 } }] : [{ id: 'part', type: 'flight-piece', enabled: true, order: 1, props: whole, layout: at }];
    const html = Render.canvasHTML(Schema.normalizeDocument(doc), { family: 'gids', airport: air, language: 'en', languages: ['en'], turns: ['en', 'fr'], direction: 'ltr', strictWords: true, nowMs: now, flightNowMs: now, screenShape: { width: 1920, height: 1080 }, gate: '4', rows: { departures: [row], arrivals: [] }, clock: { time: '10:10am', time24: '10:10', date: 'Friday, January 1', minutes: 610 } });
    const names = /class="(fx-facts fx-todo[^"]*)"/.exec(html)[1]; return [/is-on-pale/.test(names), /is-on-brand/.test(names)];
  };
  for (const canvas of [{ background: '#f4f6fa' }, { background: '#0b1f33' }, { backgroundFrom: 'airline' }]) assert.deepEqual(drawn(canvas, true), drawn(canvas, false), JSON.stringify(canvas));
  assert.deepEqual(drawn({ background: '#f4f6fa' }, true), [false, false], 'light letters on the dark card of a pale screen');
});

// what a part says, line by line, with the whole of its box: one part on a gate screen
const ONE = `(function () {
  window.partSays = function (type, props, turns, now, more) {
    var S = window.OrionStudioSchema, its = Object.assign({ family: 'gids', moment: 'waiting', w: 40, h: 30 }, more);
    var doc = S.newDocument({ airport: { id: 'yqm', iata: 'YQM', name: 'Greater Moncton', timezone: 'America/Moncton' }, family: its.family, blank: true, fromEmpty: true, id: 'one', name: 'x' });
    doc.modules = [{ id: 'part', type: type, enabled: true, order: 1, props: props, layout: { x: 10, y: 10, w: its.w, h: its.h } }]; doc = S.normalizeDocument(doc);
    var c = ctx(its.family, now || turns[0], its.moment); c.turns = c.languages = turns; c.canvas = doc.canvas; c.strictWords = true;
    return draw(doc, c).filter(function (it) { return it.id === 'part' && it.says !== '|' && !/^(ground|sign|plane|light|line)/.test(it.says); }).map(function (it) { return { says: it.says, x: it.x, y: it.y, w: it.w, fit: it.fit, letters: it.letters }; });
  };
  window.saysOf = function () { return partSays.apply(null, arguments).map(function (it) { return it.says; }); };
})()`;

test('drawn: words in both languages, what is no word once, and no place too narrow for them', { timeout: 120000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const p = s.studio;
  await p.goto('/studio/?ap=YQM'); await p.start(); await p.js(IN_THE_PAGE); await p.js(ONE); await p.js('document.fonts.ready.then(function(){return true;})');
  const out = await p.js(`(function () {
    var fact = function (shows, more) { return Object.assign({ shows: shows, size: 3, align: 'left' }, more); }, two = ['en', 'fr'], words = { en: 'Have a good flight', fr: 'Bon vol' };
    var lines = function (all) { var ys = []; all.forEach(function (it) { if (!ys.some(function (y) { return Math.abs(y - it.y) < 4; })) ys.push(it.y); }); return ys.length; };
    return {
      gate: saysOf('flight-piece', fact('gate', { halves: 'side' }), two), one: saysOf('flight-piece', fact('gate'), two), turned: saysOf('flight-piece', fact('gate', { halves: 'turn' }), two, 'fr'),
      second: saysOf('flight-piece', fact('gate', { halves: 'side' }), two, 'fr'), city: saysOf('flight-piece', fact('city', { halves: 'side' }), two),
      minutes: saysOf('flight-piece', fact('countdown', { halves: 'side', fitBox: true }), two), minutesDe: saysOf('flight-piece', fact('countdown', { halves: 'side', fitBox: true }), ['de', 'ja'], 'de', { w: 30, h: 70 }),
      status: saysOf('flight-piece', fact('status', { halves: 'under' }), two), statusLines: lines(partSays('flight-piece', fact('status', { halves: 'under' }), two)), statusSide: lines(partSays('flight-piece', fact('status', { halves: 'side' }), two)),
      text: saysOf('text', { text: words, size: 2, halves: 'side', uppercase: false }, two), textLines: lines(partSays('text', { text: words, size: 2, halves: 'side', uppercase: false }, two)),
      narrow: lines(partSays('text', { text: words, size: 2, halves: 'side', uppercase: false }, two, 'en', { w: 12 })), same: saysOf('text', { text: { en: 'Moncton', fr: 'Moncton' }, size: 2, halves: 'side', uppercase: false }, two),
      clock: partSays('clock', { size: 3, halves: 'side' }, two, 'en').length, dateUnder: lines(partSays('clock', { size: 3, halves: 'side' }, two, 'en', { w: 12 })), dateFits: partSays('clock', { size: 3, halves: 'side' }, two, 'en', { w: 12 }).every(function (it) { return it.x >= 191 && it.x + it.w <= 424; }),
      todo: saysOf('flight-piece', { shows: 'todo', halves: 'under' }, two).join(' '), late: saysOf('flight-piece', { shows: 'todo', halves: 'under' }, two, 'en', { moment: 'delayed' }),
      steps: saysOf('flight-piece', { shows: 'steps', halves: 'side' }, two, 'en', { w: 60, h: 60 }), stepsAlone: saysOf('flight-piece', { shows: 'steps' }, two, 'en', { w: 60, h: 60 }),
      aircraft: saysOf('flight-piece', { shows: 'aircraft', halves: 'side' }, two, 'en', { h: 50 }), later: saysOf('flight-table', { later: true, halves: 'side' }, two).slice(0, 2),
      // three languages: the first stays, the others take turns beside it
      three: ['en', 'fr', 'de'].map(function (now) { return saysOf('flight-piece', fact('gate', { halves: 'side' }), ['en', 'fr', 'de'], now).slice(0, 2).join(' + '); }),
      // Arabic under English begins at the same side, whichever of them is on the screen
      arabic: ['en', 'ar'].map(function (now) { return [partSays('flight-piece', { shows: 'steps', halves: 'side', size: 2 }, ['en', 'ar'], now, { w: 26, h: 60 }), partSays('flight-piece', { shows: 'todo', halves: 'under' }, ['en', 'ar'], now, { moment: 'delayed', w: 70, h: 24 }), partSays('text', { text: { en: 'Have a good flight', ar: 'رحلة سعيدة' }, size: 3, halves: 'under', reads: 'ltr:g1' }, ['en', 'ar'], now)].map(function (all) { return all.map(function (it) { return it.says + ' ' + Math.round(it.x); }); }); })
    };
  })()`);
  assert.deepEqual([out.gate, out.one, out.turned], [['GATE', 'PORTE', '4'], ['GATE', '4'], ['PORTE', '4']]);
  assert.deepEqual(out.second, out.gate, 'it stands still while the others turn'); assert.deepEqual(out.city.filter((word) => /Montr/.test(word)).length, 1, 'a city once');
  assert.deepEqual(out.minutes.slice(0, 2), ['BOARDS IN', 'EMBARQUEMENT DANS']); assert.equal(out.minutes.filter((word) => /min/.test(word)).length, 1, 'one word for both: once'); assert.deepEqual(out.minutesDe.slice(-2), ['Min.', '分']);
  assert.deepEqual([out.status, out.statusLines, out.statusSide], [['On time', "À l'heure"], 2, 1]);
  assert.deepEqual([out.text, out.textLines, out.narrow, out.same], [['Have a good flight', 'Bon vol'], 1, 2, ['Moncton']]);
  assert.deepEqual([out.clock, out.dateUnder, out.dateFits], [3, 3, true], 'the time once, the date twice');
  assert.match(out.todo, /remain seated.*until your zone.*rester assis.*appel/i); assert.deepEqual(out.late.slice(0, 2), ['Delayed', 'En retard']);
  ['Your Aircraft', 'Votre avion', 'Boarding', 'Embarquement', 'Gate closes', 'Fermeture de la porte', 'Departure', 'Départ'].forEach((word) => assert.ok(out.steps.includes(word), word));
  assert.equal(out.steps.filter((word) => /10:35/.test(word)).length, 1, 'an hour once'); assert.ok(!out.stepsAlone.includes('Embarquement'));
  assert.deepEqual(['On time', "À l'heure"].map((word) => out.aircraft.filter((said) => said === word).length), [1, 1], 'how the aeroplane comes in: ' + out.aircraft.join(' / '));
  assert.deepEqual([out.aircraft.slice(0, 2), out.later], [['Your Aircraft', 'Votre avion'], ['Later at this gate', 'Plus tard à cette porte']]);
  assert.deepEqual(out.three, ['GATE + PORTE', 'GATE + PORTE', 'GATE + TOR' ].map((word, index) => index === 2 ? out.three[2] : word)); assert.match(out.three[2], /^GATE \+ (?!PORTE)/);
  assert.deepEqual(out.arabic[1], out.arabic[0], 'nothing jumps when the language turns');
  const startsAt = (all) => new Set(all.map((line) => Math.round(Number(/ (-?\d+)$/.exec(line)[1]) / 3)));
  assert.equal(startsAt(out.arabic[0][1]).size, 1, out.arabic[0][1].join(' / ')); assert.equal(startsAt(out.arabic[0][2]).size, 1, out.arabic[0][2].join(' / '));
});

// What a fresh reader found (v24333): the second language stood in the way of the first.
test('drawn: the second language makes no fact small, cuts no title and covers no time; the largest of the two ways', { timeout: 120000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const p = s.studio;
  await p.goto('/studio/?ap=YQM'); await p.start(); await p.js(IN_THE_PAGE); await p.js(ONE); await p.js('document.fonts.ready.then(function(){return true;})');
  const out = await p.js(`(function () {
    var two = ['en', 'fr'], left = 192, out = {};
    var room = function (at) { return at.w / 100 * 1920; };
    // a part in one language and in both: the letters of its largest word, and how far anything goes past its box
    var both = function (type, props, at, langs, more) {
      var its = Object.assign({}, at, more), one = partSays(type, props, langs || two, (langs || two)[0], its), pair = partSays(type, Object.assign({}, props, { halves: 'side' }), langs || two, (langs || two)[0], its);
      var high = function (all) { return Math.max.apply(null, all.map(function (it) { return it.letters; })); }, low = function (all) { return Math.min.apply(null, all.map(function (it) { return it.letters; })); };
      return { one: high(one), both: high(pair), small: low(pair), past: Math.max.apply(null, pair.map(function (it) { return Math.max(left - it.x, it.x + it.w - left - room(at)); })), says: pair.map(function (it) { return it.says; }), at: pair.map(function (it) { return [it.says, Math.round(it.x), Math.round(it.y), Math.round(it.w)]; }) };
    };
    // as the list Add gives them
    [['boarding', 26, 16.8], ['countdown', 30, 16.8], ['time', 34, 16.8], ['gate', 16, 16.8], ['weather', 34, 20]].forEach(function (one) { out[one[0]] = both('flight-piece', { shows: one[0], size: 4.5, weight: 800 }, { w: one[1], h: one[2] }); });
    out.card = both('flight-piece', { shows: 'boarding', fitBox: true, surface: 'solid' }, { w: 11, h: 24 });
    [26, 38].forEach(function (w) { out['clock' + w] = both('clock', { fitFull: true }, { w: w, h: 17 }, null, { date: ['Wednesday, September 23', 'Mercredi 23 septembre'] }); });
    out.title = both('text', { text: { en: 'Departures', fr: 'Départs' }, size: 5.4, weight: 900, uppercase: false }, { w: 41, h: 11 });
    out.lines = partSays('text', { text: { en: 'Doors 1 to 3\\nZone A', fr: 'Portes 1 à 3\\nZone A' }, size: 2.4, uppercase: false, halves: 'side' }, two, 'en', { w: 70, h: 30 }).map(function (it) { return it.says; });
    out.rows = partSays('text', { text: { en: 'Doors 1 to 3\\nZone A', fr: 'Portes 1 à 3\\nZone A' }, size: 2.4, uppercase: false, halves: 'side' }, two, 'en', { w: 70, h: 30 }).map(function (it) { return Math.round(it.y); });
    // (the titles over the columns of a list, of which one has little room)
    out.titles = (function () { var S = window.OrionStudioSchema, c = ctx('fids', 'en'), title = function (id, x, w, text) { return { id: 'list__' + id, type: 'text', enabled: true, order: 1, props: { text: text, size: 2, halves: 'side' }, layout: { x: x, y: 10, w: w, h: 5 } }; };
      var doc = S.newDocument({ airport: { id: 'yqm', iata: 'YQM', name: 'Greater Moncton', timezone: 'America/Moncton' }, family: 'fids', blank: true, fromEmpty: true, id: 'one', name: 'x' }); doc.modules = [title('colto', 5, 40, { en: 'Destination', fr: 'Ville' }), title('colstatus', 60, 9, { en: 'Status', fr: 'Statut' })];
      doc = S.normalizeDocument(doc); c.turns = c.languages = two; c.canvas = doc.canvas; c.strictWords = true; return draw(doc, c).filter(function (it) { return it.weight; }).map(function (it) { return [it.id, it.letters]; }); })();
    out.later = partSays('flight-table', { later: true, surface: 'glass', halves: 'side' }, ['es', 'pt'], 'es', { w: 70, h: 13 }).map(function (it) { return [it.says, Math.round(it.x), Math.round(it.x + it.w)]; });
    return out;
  })()`);
  for (const name of ['boarding', 'countdown', 'time', 'gate', 'weather']) { const its = out[name]; assert.equal(its.both, its.one, name + ': the fact is as large as alone'); assert.ok(its.past < 1, name + ' past its box: ' + JSON.stringify(its.at)); assert.ok(its.small >= 24, name + ': its title can be read: ' + its.small); }
  assert.deepEqual(out.weather.says.filter((word) => /MONTR/.test(word)), ['MÉTÉO · MONTRÉAL'], 'the city once');
  assert.ok(out.card.past < 1 && out.card.small >= 15, 'a narrow card: ' + JSON.stringify(out.card));
  for (const w of [26, 38]) { const its = out['clock' + w]; assert.ok(its.past < 1, 'a clock ' + w + ' wide past its box: ' + JSON.stringify(its.at)); assert.ok(its.both >= 0.75 * its.one, 'its time: ' + its.both + ' of ' + its.one); }
  assert.ok(out.title.both > 0.6 * out.title.one, 'a title side by side where that is larger: ' + out.title.both + ' of ' + out.title.one);
  assert.deepEqual(out.lines, ['Doors 1 to 3', 'Zone A', 'Portes 1 à 3', 'Zone A'], 'words on lines of their own: one language after the other'); assert.deepEqual([new Set(out.rows).size, out.rows.slice().sort((a, b) => a - b)], [4, out.rows], 'each line by itself: ' + out.rows);
  const sizes = [...new Set(out.titles.map((one) => one[1]))]; assert.ok(out.titles.length >= 3 && sizes.length === 1 && sizes[0] < 38, 'the titles of a list in one size: ' + JSON.stringify(out.titles));
  assert.ok(out.later[0][0] !== out.later[1][0]); const title = out.later.slice(0, 2), hour = out.later.find((one) => /\d:\d\d/.test(one[0])); assert.ok(title.every((one) => one[2] <= hour[1]), 'the title of Later at this gate ends before the time: ' + JSON.stringify(out.later));
});

test('every part that says two at once, taken apart: each thing where it was, as large, in both', { timeout: 300000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const p = s.studio;
  await p.goto('/studio/?ap=YQM'); await p.start(); await p.js(IN_THE_PAGE); await p.js('document.fonts.ready.then(function(){return true;})');
  let taken = 0;
  // (a few words at a time: the page answers within its time on a slow machine too)
  for (const turn of [0, 1, 2]) for (const way of ['side', 'under']) {
    const found = await p.js(`(function () {
      var T = window.OrionStudioTemplates, A = window.OrionStudioApart, S = window.OrionStudioSchema, turns = [['en', 'fr'], ['fr', 'en'], ['en', 'ar']][${turn}], want = ${way === 'side'} ? 'side' : 'under', out = { wrong: [], taken: 0 };
      T.LIST.forEach(function (one) { if (one.family === 'checkin') return; one.screens.forEach(function (_, index) { ['wide', 'tall'].forEach(function (shape) { (one.family === 'gids' ? ['waiting', 'boarding'] : ['waiting']).forEach(function (moment) {
        // (French first: on a screen in the colour of the airline)
        var whole = designOf(one, index, shape), c = ctx(one.family, turns[0], moment); if (one.family !== 'fids' && turns[0] === 'fr') whole.canvas.backgroundFrom = 'airline'; c.turns = c.languages = turns; c.canvas = whole.canvas;
        whole.modules.forEach(function (part) { var ways = S.bothWays(part.type, part.props); if (ways.length) part.props.halves = ways.indexOf(want) !== -1 ? want : ways[1]; });
        whole.modules.forEach(function (part) {
          if (!part.props.halves || !A.can(part, one.family, null)) return;
          var doc = JSON.parse(JSON.stringify(whole)), its = apart(doc, part.id, c); if (!its) return; out.taken += 1;
          var all = Object.keys(its.ids).map(function (role) { return its.ids[role]; });
          [0, 1].forEach(function (now) {
            var there = Object.assign({}, c, { language: turns[now], direction: turns[now] === 'ar' ? 'rtl' : 'ltr' });
            var before = draw(whole, there).filter(function (it) { return it.id === part.id; }), after = draw(doc, there).filter(function (it) { return all.indexOf(it.id) !== -1; });
            // (small words are as large as a part may be at the least; at the very top of a
            // tall screen their place is a little lower: a part is never lower than 4 in 100)
            var small = before.filter(function (it) { return it.weight && (it.letters < 19.2 || shape === 'tall' && it.y < 40); }), bad = moved(before, after, 3, 4).filter(function (it) { return !small.some(function (one) { return it.some(function (other) { return other.says === one.says && Math.abs(other.y - one.y) < 9 && Math.abs(other.x - one.x) < 14 && other.letters > Math.min(17, 0.95 * one.letters) && other.letters < Math.max(20, 1.02 * one.letters); }); }); });
            if (bad.length) out.wrong.push([one.id, index, shape, turns[now], moment, want, part.id, JSON.stringify(bad[0]).slice(0, 300)]);
          });
        });
      }); }); }); });
      return out;
    })()`);
    assert.deepEqual(found.wrong.slice(0, 4), []); taken += found.taken;
  }
  assert.ok(taken > 240, 'parts taken apart: ' + taken);
});

test('by hand: one press puts both languages on a gate screen, one undo takes them off; a part can differ; the TV shows it', { timeout: 300000 }, async (t) => {
  const s = await open(t, { width: 1680, height: 1000, brain: true });
  if (!s) return;
  const p = s.studio, drawn = (id) => `((document.querySelector('#studioCanvas [data-module-id="${id}"]')||{}).innerText||'').replace(/\\s+/g,' ').trim()`;
  await p.goto('/studio/?ap=YQM'); await p.start(); await p.click('[data-template="gate-one"]'); await p.editor();
  const both = async (value) => { await p.click('#easyPanel [data-choice="both"][data-value="' + value + '"]'); await p.until(value, `document.querySelector('#easyPanel [data-choice="both"][data-value="${value}"]').getAttribute('aria-pressed')==='true'`); };
  assert.match(await p.js(drawn('gate0-gate')), /^GATE 4$/i);
  await both('side'); await p.until('two words for the gate', `/GATE.*PORTE/i.test(${drawn('gate0-gate')})`);
  const said = await p.doc((d) => d.modules.every((one) => one.id !== 'gate0-gate' || one.props.halves === 'side'));
  assert.deepEqual(['gate0-status', 'gate0-clock', 'gate0-photo', 'gate0-logo'].map((id) => said.modules.find((one) => one.id === id).props.halves), ['under', 'side', undefined, undefined], 'a status stands under each other; a photo and a logo say nothing');
  await p.click('#easyUndo'); await p.until('one after the other again', `/^GATE 4$/i.test(${drawn('gate0-gate')})`); await p.click('#easyRedo'); await p.until('and together', `/PORTE/i.test(${drawn('gate0-gate')})`);
  // one part by itself
  await p.click('#studioCanvas [data-module-id="gate0-status"]'); assert.equal(await p.js(`document.querySelectorAll('#studioCanvas [data-module-id="gate0-status"] .ck-line-half').length`), 2);
  await p.click('#easyPanel [data-choice="halves"][data-value="side"]'); await p.until('side by side', `!document.querySelector('#studioCanvas [data-module-id="gate0-status"] .ck-line-half')&&document.querySelectorAll('#studioCanvas [data-module-id="gate0-status"] .ck-half').length>=2`);
  await p.click('#studioCanvas [data-module-id="gate0-gate"]'); assert.deepEqual(await p.js(`[].map.call(document.querySelectorAll('#easyPanel [data-choice="halves"]'),function(b){return b.textContent.trim();})`), ['One after the other', 'Two at once']);
  await p.click('#easyPanel [data-choice="halves"][data-value="turn"]'); await p.until('the gate in turn', `/^GATE 4$/i.test(${drawn('gate0-gate')})`);
  const other = await p.doc((d) => !d.modules.find((one) => one.id === 'gate0-gate').props.halves); assert.equal(other.modules.find((one) => one.id === 'gate0-status').props.halves, 'side');
  await p.js(`(function(){var b=document.querySelector('#easyPanel [data-easy="up"],#easyPanel [data-together="up"]');if(b)b.click();})()`); await p.until('some of each', `!document.querySelector('#easyPanel [data-choice="both"][aria-pressed="true"]')`);
  await both('side'); await both('turn'); await p.until('one after the other again', `/^GATE 4$/i.test(${drawn('gate0-gate')})`);
  const off = await p.doc((d) => d.modules.every((one) => !one.props.halves)); assert.ok(off.modules.length > 10, 'nothing is left of it');
  await both('side'); await p.saved();
  await p.click('#easyPutOn'); await p.click('[data-tv-code="GATE44"]'); await p.click('#easyDialog .easy-go'); await p.title('Done'); await p.click('#easyDialog button');
  const tv = await s.tv('GATE44', '10:05:00'), there = (id) => `((document.querySelector('[data-module-id="${id}"]')||{}).innerText||'').replace(/\\s+/g,' ').trim()`;
  await tv.until('both on the TV', `/GATE.*PORTE|PORTE.*GATE/i.test(${there('gate0-gate')})&&document.querySelectorAll('[data-module-id="gate0-status"] .ck-line-half').length===2`);
  // the flight itself is said once
  const number = await tv.js(there('gate0-flight')), name = /([A-Z0-9]{2} ?\d+)/.exec(number)[1]; assert.equal(number.split(name).length, 2, number);
  assert.deepEqual(s.errors, []);
});

test('by hand: with a third language the first one stays and the others take turns; a part taken apart keeps both; in another look one after the other', { timeout: 300000 }, async (t) => {
  const s = await open(t, { width: 1680, height: 1000, brain: true });
  if (!s) return;
  const p = s.studio, drawn = (id) => `((document.querySelector('#studioCanvas [data-module-id="${id}"]')||{}).innerText||'').replace(/\\s+/g,' ').trim()`;
  const Templates = require('../fids-current/js/studio-templates.js'), made = Templates.make(Templates.find('gate-one').screens[0], 'wide', (key) => ({ en: key, fr: key, ar: key }));
  const own = Schema.normalizeDocument(Object.assign(Schema.newDocument({ airport: { id: 'yqm', iata: 'YQM', name: 'Greater Moncton', timezone: 'America/Moncton', siteHost: 'yqm.orionconnected.com' }, family: 'gids', blank: true, fromEmpty: true, id: 'three', name: 'Three' }), { modules: made.modules, sections: made.sections || [] }));
  own.languages.enabled = ['en', 'fr', 'ar']; const put = await s.staff('PUT', '/api/studio/designs/YQM/three', { document: own }); assert.equal(put.status, 200, JSON.stringify(put.json));
  await p.goto('/studio/?design=three'); await p.editor();
  await p.click('#easyPanel [data-choice="both"][data-value="side"]'); await p.until('English and French', `/GATE.*PORTE/i.test(${drawn('gate0-gate')})`);
  await p.click('.easy-under-picture button', 'العربية'); await p.until('English and Arabic', `/GATE/i.test(${drawn('gate0-gate')})&&/[\\u0600-\\u06ff]/.test(${drawn('gate0-gate')})`);
  await p.click('.easy-under-picture button', 'English'); await p.until('English again', `/PORTE/i.test(${drawn('gate0-gate')})`);
  await p.click('#studioCanvas [data-module-id="gate0-gate"]'); await p.click('#easyPanel [data-easy="pieces"]', 'Take it apart');
  await p.until('its title in both', `/GATE.*PORTE/i.test(${drawn('gate0-gate__title')})&&/^4$/.test(${drawn('gate0-gate__value')})`);
  const doc = await p.saved(), title = doc.modules.find((one) => one.id === 'gate0-gate__title'); assert.equal(title.props.halves, 'side'); assert.equal(title.props.reads.split(':')[0], 'ltr');
  // another look has a choice of its own, and one for the whole screen goes over it
  doc.scenes.push({ id: 'scene_late', label: 'Evening', priority: 20, rule: { kind: 'time', from: '20:00', to: '23:00' }, overrides: { 'gate0-weather': { props: { halves: 'turn' } } } });
  doc.modules.push({ id: 'way', type: 'flight-piece', enabled: true, order: 90, layout: { x: 3, y: 30, w: 52, h: 44 }, props: { shows: 'steps', halves: 'side', surface: 'glass' } });
  const again = await s.staff('PUT', '/api/studio/designs/YQM/three', { document: doc }); assert.equal(again.status, 200, JSON.stringify(again.json)); await p.js('localStorage.removeItem("orion_studio_documents:v1:yqm")'); await p.goto('/studio/?design=three'); await p.editor();
  assert.equal(await p.js(`document.querySelectorAll('#studioCanvas [data-module-id="gate0-weather"] .ck-half').length>1`), true);
  await p.click('.easy-under-picture button', 'Evening'); await p.until('one after the other there', `!document.querySelector('#studioCanvas [data-module-id="gate0-weather"] .ck-half')&&/PORTE/i.test(${drawn('gate0-gate__title')})`);
  await p.click('.easy-under-picture button', 'The usual look'); await p.until('and both in the usual look', `document.querySelectorAll('#studioCanvas [data-module-id="gate0-weather"] .ck-half').length>1`);
  await p.js(`(function(){var b=document.querySelector('#easyPanel [data-easy="up"],#easyPanel [data-together="up"]');if(b)b.click();})()`);
  await p.click('#easyPanel [data-choice="both"][data-value="turn"]'); await p.until('all in turn', `!document.querySelector('#studioCanvas .ck-half')`); await p.click('#easyPanel [data-choice="both"][data-value="side"]'); await p.until('and all together', `/PORTE/i.test(${drawn('gate0-gate__title')})`);
  const over = await p.doc((d) => d.modules.find((one) => one.id === 'gate0-weather').props.halves === 'side'); assert.equal(JSON.stringify(over.scenes).includes('"halves"'), false, 'it goes over what a look had');
  // turned to Arabic the pieces stay where the first language has them
  const where = `(function(){var b=document.querySelector('#studioCanvas [data-module-id="gate0-gate__title"]').getBoundingClientRect();return Math.round(b.left);})()`, left = await p.js(where);
  await p.click('.easy-under-picture button', 'العربية'); await p.until('Arabic', `/[\\u0600-\\u06ff]/.test(${drawn('gate0-gate__title')})`); assert.equal(await p.js(where), left);
  // what is taken apart and pasted while Arabic is on the picture stands as it did
  // (the lines between the steps stand near the side they are read from)
  const steps = (doc) => doc.modules.filter((one) => one.props.reads && !/^gate0/.test(one.id)).map((one) => ({ one, name: one.props.step || one.props.joins || one.type }));
  await p.click('#studioCanvas [data-module-id="way"]'); await p.click('#easyPanel [data-easy="pieces"]', 'Take it apart'); await p.until('its pieces', `!document.querySelector('#studioCanvas [data-module-id="way"] .fx-steps')&&document.querySelectorAll('#studioCanvas [data-module-id^="way__"]').length>6`);
  await p.js(`(function(){var b=document.querySelector('#easyPanel [data-together="whole"]');if(b)b.click();})()`); await p.click('#easyPanel [data-together="take"]'); await p.js(`(function(){var b=document.querySelector('#easyPanel [data-together="up"]');if(b)b.click();})()`);
  const count = await p.js(`document.querySelectorAll('#studioCanvas .canvas-module').length`); await p.click('#easyPanel [data-easy="paste"]'); await p.until('pasted', `document.querySelectorAll('#studioCanvas .canvas-module').length>${Number(count)}`);
  const all = steps(await p.saved()), first = all.filter((its) => /^way/.test(its.one.id)), second = all.filter((its) => !/^way/.test(its.one.id)); assert.ok(first.length > 4 && second.length === first.length, first.length + ' ' + second.length);
  const placesOf = (list) => { const from = Math.min(...list.map((its) => its.one.layout.x)); return list.map((its) => its.name + ' ' + Math.round(5 * (its.one.layout.x - from))).sort(); };
  assert.deepEqual(placesOf(second), placesOf(first), 'the copy as the first'); assert.ok(new Set(placesOf(first).map((one) => one.split(' ').pop())).size > 1, 'beside each other');
  assert.deepEqual(s.errors, []);
});
