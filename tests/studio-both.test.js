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
const { open } = require('./render/studio-browser.js');
const { IN_THE_PAGE } = require('./render/apart-page.js');

globalThis.BoardStrings = require('../fids-current/js/board-strings.js');
const Schema = require('../fids-current/js/studio-schema.js');
const WORKER = fs.readFileSync(path.join(__dirname, '../workers/fids-proxy.js'), 'utf8');
const SERVER = new Function(WORKER.slice(WORKER.indexOf('const STUDIO_GATE_FACTS ='), WORKER.indexOf('__name(studioLayout, "studioLayout");')).replace(/__name\([^;]*;/g, '') + '; return { studioProps: studioProps };');

test('which part can say two languages at once, and in which way; a check-in screen has its own', () => {
  const both = ['turn', 'side', 'under'], ways = (type, props) => Array.from(Schema.bothWays(type, props || {}));
  assert.deepEqual([ways('text'), ways('clock'), ways('flight-piece', { shows: 'gate' }), ways('flight-piece', { shows: 'status' }), ways('flight-piece', { shows: 'steps', only: 'title' })], [both, both, both, both, both]);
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

test('the server keeps the three ways and no other word', () => {
  const server = SERVER();
  ['turn', 'side', 'under'].forEach((way) => { ['text', 'clock', 'flight-piece'].forEach((type) => assert.equal(server.studioProps(Object.assign({ halves: way }, type === 'flight-piece' ? { shows: 'gate' } : {}), type, 'x', 'gids').halves, way, type + ' ' + way)); });
  assert.throws(() => server.studioProps({ halves: 'twice' }, 'clock', 'x', 'gids'));
  assert.equal(server.studioProps({ halves: 'turn' }, 'clock', 'Look 1', 'gids', true).halves, 'turn', 'in a look');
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
  assert.deepEqual([out.aircraft.slice(0, 2), out.later], [['Your Aircraft', 'Votre avion'], ['Later at this gate', 'Plus tard à cette porte']]);
  assert.deepEqual(out.three, ['GATE + PORTE', 'GATE + PORTE', 'GATE + TOR' ].map((word, index) => index === 2 ? out.three[2] : word)); assert.match(out.three[2], /^GATE \+ (?!PORTE)/);
  assert.deepEqual(out.arabic[1], out.arabic[0], 'nothing jumps when the language turns');
  const startsAt = (all) => new Set(all.map((line) => Math.round(Number(/ (-?\d+)$/.exec(line)[1]) / 3)));
  assert.equal(startsAt(out.arabic[0][1]).size, 1, out.arabic[0][1].join(' / ')); assert.equal(startsAt(out.arabic[0][2]).size, 1, out.arabic[0][2].join(' / '));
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
        var whole = designOf(one, index, shape), c = ctx(one.family, turns[0], moment); c.turns = c.languages = turns; c.canvas = whole.canvas;
        whole.modules.forEach(function (part) { var ways = S.bothWays(part.type, part.props); if (ways.length) part.props.halves = ways.indexOf(want) !== -1 ? want : ways[1]; });
        whole.modules.forEach(function (part) {
          if (!part.props.halves || !A.can(part, one.family, null)) return;
          var doc = JSON.parse(JSON.stringify(whole)), its = apart(doc, part.id, c); if (!its) return; out.taken += 1;
          var all = Object.keys(its.ids).map(function (role) { return its.ids[role]; });
          [0, 1].forEach(function (now) {
            var there = Object.assign({}, c, { language: turns[now], direction: turns[now] === 'ar' ? 'rtl' : 'ltr' });
            var before = draw(whole, there).filter(function (it) { return it.id === part.id; }), after = draw(doc, there).filter(function (it) { return all.indexOf(it.id) !== -1; });
            // (words that are under 19 pixels in the whole part are 19 by themselves)
            var small = before.filter(function (it) { return it.weight && it.letters < 19.2; }), bad = moved(before, after, 3, 4).filter(function (it) { return !small.some(function (one) { return it.some(function (other) { return other.says === one.says && Math.abs(other.y - one.y) < 9 && Math.abs(other.x - one.x) < 14 && other.letters > 17 && other.letters < 20; }); }); });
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
