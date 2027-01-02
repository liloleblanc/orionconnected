'use strict';
// ═════════════════════════════════════════════════════════════════════════
// WHICH WAY THE PIECES OF A PART STAND (v24331, studio-schema.js READS). A screen
// turns from English to Arabic: a whole list has its columns the other way round
// then, and the steps of a flight their signs at the other side. So have the
// pieces of one that was taken apart, and the arrows between them lead the right way.
//
//   the rules    the other way round within their own room; in every look; a copy
//                is one of its own; the server keeps the mark and no other word
//   drawn        every part that comes apart, taken apart in one language and
//                shown in the other, beside the whole part in that language
//   by hand      a list in pieces on a TV that turns to Arabic, and moved there
// ═════════════════════════════════════════════════════════════════════════
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { open } = require('./render/studio-browser.js');
const { IN_THE_PAGE } = require('./render/apart-page.js');

globalThis.BoardStrings = require('../fids-current/js/board-strings.js');
const Schema = require('../fids-current/js/studio-schema.js');
const WORKER = fs.readFileSync(path.join(__dirname, '../workers/fids-proxy.js'), 'utf8');
const plain = (value) => JSON.parse(JSON.stringify(value));
const part = (id, type, x, w, props, reads) => ({ id, type, enabled: true, order: 0, props: Object.assign({}, props, reads === null ? {} : { reads: reads || 'ltr:g1' }), layout: { x, y: 10, w, h: 10 } });

test('the pieces of one part stand the other way round within their own room, and what was not part of it stays', () => {
  const all = [part('list', 'flight-table', 10, 60, {}), part('title', 'text', 12, 8, { align: 'left' }), part('time', 'flight-piece', 50, 20, { align: 'right' }), part('slant', 'box', 20, 4, { skew: -22 }), part('clock', 'clock', 30, 10, { lineUp: 'left' }), part('own', 'text', 80, 15, { align: 'left' }, null), part('two', 'flight-piece', 0, 4, {}, 'ltr:g2'), part('three', 'flight-piece', 6, 4, {}, 'ltr:g2')];
  const now = Schema.readRound(all, 'rtl', 'gids');
  assert.deepEqual(now.map((one) => one.layout.x), [10, 60, 10, 56, 40, 80, 6, 0]);
  // (words and clocks begin at the other side by themselves)
  assert.deepEqual(now.map((one) => one.props.align || one.props.skew || one.props.lineUp || ''), ['', 'left', 'left', 22, 'left', 'left', '', '']);
  assert.equal(Schema.readRound(all, 'rtl', 'checkin')[1].props.align, 'right', 'on a check-in screen words have a side of their own');
  assert.equal(Schema.readRound(all, 'ltr', 'gids'), all, 'nothing to turn');
  assert.deepEqual(plain(Schema.readRound(now, 'ltr', 'gids')), plain(all), 'and back');
  assert.deepEqual([{ type: 'flight-piece', props: { shows: 'weather', align: 'left' } }, { type: 'flight-piece', props: { shows: 'weather' } }, { type: 'flight-piece', props: { shows: 'steps', align: 'left' } }, { type: 'flight-table', props: {} }].map(Schema.turnsRound), [false, true, true, true]);
});

test('the design itself is said the other way round in every look, and is the same design', () => {
  const doc = { family: 'gids', modules: [part('a', 'flight-piece', 10, 20, { align: 'left' }), part('b', 'box', 40, 10, {})], scenes: [{ id: 'default' }, { id: 'night', overrides: { a: { layout: { x: 0, y: 10, w: 20, h: 10 }, props: { align: 'right' } } } }] };
  const seen = (way) => ['default', 'night'].map((id) => { const own = (doc.scenes.find((one) => one.id === id).overrides) || {}; return Schema.readRound(doc.modules.map((one) => Object.assign({}, one, { layout: Object.assign({}, one.layout, (own[one.id] || {}).layout), props: Object.assign({}, one.props, (own[one.id] || {}).props) })), way, 'gids').map((one) => [one.layout.x, one.props.align || '']); });
  const before = [seen('ltr'), seen('rtl')]; assert.deepEqual(before[1], [[[30, 'right'], [10, '']], [[30, 'left'], [0, '']]]);
  assert.equal(Schema.turnReading(doc, 'rtl'), true); assert.deepEqual([seen('ltr'), seen('rtl')], before); assert.equal(doc.modules[0].layout.x, 30); assert.equal(Schema.turnReading(doc, 'rtl'), false);
  assert.equal(Schema.turnReading(doc, 'ltr'), true); assert.deepEqual([seen('ltr'), seen('rtl')], before);
});

test('a piece that staff took away from the others stays where they put it, and so do the others', () => {
  const at = (x, y, w, h) => ({ x, y, w, h }), put = (one, layout) => Object.assign(one, { layout });
  const x = (all) => Schema.readRound(all, 'rtl', 'gids').map((one) => one.layout.x), twice = (all) => Schema.readRound(Schema.readRound(all, 'rtl', 'gids'), 'ltr', 'gids').map((one) => one.layout.x);
  // a card at the left with one thing dragged to the right edge of the screen
  const card = () => [put(part('box', 'box', 0, 0, {}), at(2, 20, 50, 60)), put(part('icon', 'flight-piece', 0, 0, {}), at(4, 25, 6, 10)), put(part('name', 'flight-piece', 0, 0, {}), at(12, 25, 30, 10)), put(part('time', 'flight-piece', 0, 0, { align: 'left' }), at(88, 25, 10, 10))];
  assert.deepEqual(x(card()), [2, 44, 12, 88]); assert.deepEqual(twice(card()), [2, 4, 12, 88]); assert.equal(Schema.readRound(card(), 'rtl', 'gids')[3].props.align, 'left');
  // no ground: what stands near the largest is its room
  const loose = () => [put(part('value', 'flight-piece', 0, 0, {}), at(70, 2, 12, 8)), put(part('icon', 'flight-piece', 0, 0, {}), at(83, 2, 5, 8)), put(part('under', 'flight-piece', 0, 0, {}), at(5, 2, 12, 4))];
  assert.deepEqual(x(loose()), [76, 70, 5]); assert.deepEqual(twice(loose()), [70, 83, 5]);
  // a step that is gone from the middle of a row leaves the others one part
  const row = () => [0, 1, 3].map((n) => put(part('s' + n, 'flight-piece', 0, 0, {}), at(4 + 23 * n, 30, 23, 30))); assert.deepEqual(x(row()), [73, 50, 4]);
});

test('a copy is one of its own, and the server keeps the mark and no other word', () => {
  const doc = { modules: [part('a', 'box', 0, 4, {}, 'ltr:g1'), part('b', 'box', 6, 4, {}, 'rtl:g3')] };
  assert.deepEqual(Schema.readsFresh([part('c', 'box', 0, 4, {}, 'ltr:g1'), part('d', 'box', 6, 4, {}, 'ltr:g1'), part('e', 'box', 0, 4, {}, 'rtl:g3'), part('f', 'box', 0, 4, {}, null)], doc).map((one) => one.props.reads), ['ltr:g2', 'ltr:g2', 'rtl:g4', undefined]);
  const like = new RegExp(/reads: \{ like: \/(.+?)\/ \}/.exec(WORKER)[1]);
  for (const [word, kept] of [['ltr:g1', true], ['rtl:g9999', true], ['ltr:g0', false], ['ltr', false], ['<b>', false], ['ltr:g1x', false]]) assert.equal(like.test(word) && !!Schema.readsOf({ props: { reads: word } }), kept, word);
});

test('every part that comes apart, taken apart in one language and shown in the other: each thing at the side the whole part has it', { timeout: 300000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const p = s.studio;
  await p.goto('/studio/?ap=YQM'); await p.start(); await p.js(IN_THE_PAGE); await p.js('document.fonts.ready.then(function(){return true;})');
  const found = await p.js(`(function () {
    var T = window.OrionStudioTemplates, A = window.OrionStudioApart, S = window.OrionStudioSchema, out = { wrong: [], parts: 0, things: 0 };
    [['en', 'ar'], ['ar', 'en']].forEach(function (pair) { T.LIST.forEach(function (one) { one.screens.forEach(function (_, index) { ['wide', 'tall'].forEach(function (shape) { if (one.family === 'checkin' && shape === 'tall') return;
      var whole = designOf(one, index, shape), first = ctx(one.family, pair[0]), then = ctx(one.family, pair[1]); first.strictWords = then.strictWords = true; if (one.family === 'checkin') { first.languages = first.turns = pair; then.languages = then.turns = [pair[1], pair[0]]; }
      whole.modules.forEach(function (part) {
        if (part.type === 'airline-brand') return;
        var doc = JSON.parse(JSON.stringify(whole)), mine = doc.modules.find(function (it) { return it.id === part.id; }); if (!A.can(mine, one.family, null)) return;
        if (/table/.test(part.type) && !mine.props.row) mine.props.row = T.readyRow('line', shape, []);
        var turns = S.turnsRound(mine), other = JSON.parse(JSON.stringify(doc)), made = A.plan(doc, part.id, function (scene) { return [Object.assign({}, first, { scene: scene, forPieces: true })]; }, document); if (!made) return;
        var ids = A.put(doc, part.id, made), all = Object.keys(ids).map(function (role) { return ids[role]; }); out.parts += 1;
        if (turns) doc.modules.forEach(function (it) { if (all.indexOf(it.id) !== -1) it.props.reads = first.direction + ':g1'; });
        var before = draw(other, then).filter(function (it) { return it.id === part.id; }), after = draw(doc, then).filter(function (it) { return all.indexOf(it.id) !== -1; });
        // (other words are longer or shorter: one of its sides, or its middle, is where it was)
        var wide = function (it) { return it.w === undefined ? it.letters : it.w; }, off = function (a, b) { return Math.min(Math.abs(a.x - b.x), Math.abs(a.x + wide(a) - b.x - wide(b)), Math.abs(a.x + wide(a) / 2 - b.x - wide(b) / 2)); };
        before.forEach(function (was) {
          var same = after.filter(function (it) { return it.says === was.says && Math.abs(it.y - was.y) < 20; }).sort(function (a, b) { return off(a, was) - off(b, was); })[0]; if (!same) return;
          out.things += 1; if (turns && off(same, was) > 25) out.wrong.push([pair.join(), one.id, shape, same.id, was.says.slice(0, 30), Math.round(was.x), Math.round(same.x)]);
        });
      });
    }); }); }); });
    return out;
  })()`);
  assert.deepEqual(found.wrong, []); assert.ok(found.parts >= 60 && found.things > 500, JSON.stringify([found.parts, found.things]));
});

test('by hand: a list in pieces turns round on a TV with its titles over the right columns, and a title moved in Arabic is moved in English too', { timeout: 300000 }, async (t) => {
  const s = await open(t, { width: 1500, height: 950, brain: true, langs: ['en', 'ar'] });
  if (!s) return;
  const p = s.studio, over = (root) => `(function(){var r=document.querySelector('${root}'),z=r.getBoundingClientRect(),mid=function(n){var g=document.createRange();g.selectNodeContents(n);var b=g.getBoundingClientRect();return [(b.left-z.left)/z.width*100,(b.right-z.left)/z.width*100].map(Math.round)};
    var title=function(id){return mid(r.querySelector('[data-module-id="list-flights__'+id+'"]'))},cell=function(name){var n=r.querySelector('[data-module-id="list-flights"] [data-part="'+name+'"],[data-module-id="list-flights"] [data-row-part="'+name+'"]');return n&&mid(n)};return {title:title('colflight'),status:title('colstatus'),dir:r.dataset.direction}})()`;
  await p.goto('/studio/?ap=YQM'); await p.start(); await p.click('[data-template="flight-list"]'); await p.editor();
  await p.click('#studioCanvas [data-module-id="list-flights"]'); await p.click('#easyPanel [data-easy="pieces"]'); await p.until('in pieces', `!!document.querySelector('#studioCanvas [data-module-id="list-flights__colflight"]')`);
  const english = await p.js(over('#studioCanvas')), steps = await p.js(`document.querySelector('#easyRedo').disabled`); await p.click('.easy-under-picture button', 'العربية'); await p.until('in Arabic', `document.querySelector('#studioCanvas').dataset.direction==='rtl'`); const arabic = await p.js(over('#studioCanvas'));
  assert.ok(english.title[0] < english.status[0] && arabic.title[0] > arabic.status[0], JSON.stringify([english, arabic]));
  // (to look at it in Arabic is no change: one step back and it is one part again)
  assert.equal(steps, true); await p.click('#easyUndo'); await p.until('one part again', `!document.querySelector('#studioCanvas [data-module-id="list-flights__colflight"]')`); await p.click('#easyRedo'); await p.until('in pieces again', `!!document.querySelector('#studioCanvas [data-module-id="list-flights__colflight"]')`); assert.deepEqual(await p.js(over('#studioCanvas')), arabic);
  // moved in Arabic by hand, then seen in English
  await s.sleep(500); await p.click('#studioCanvas [data-module-id="list-flights__colflight"]'); await s.sleep(500); await p.drag('#studioCanvas [data-module-id="list-flights__colflight"]', -60, 0); await s.sleep(400); const moved = await p.js(over('#studioCanvas')); assert.ok(moved.title[0] < arabic.title[0] - 3, JSON.stringify(moved));
  await p.click('.easy-under-picture button', 'English'); await p.until('in English', `document.querySelector('#studioCanvas').dataset.direction==='ltr'`); const back = await p.js(over('#studioCanvas')); assert.ok(back.title[0] > english.title[0] + 3, JSON.stringify([english, back])); assert.deepEqual(back.status, english.status);
  await p.saved(); await p.click('#easyPutOn'); await p.until('the TVs', `!!document.querySelector('[data-tv-code="HALL22"]')`); await p.click('[data-tv-code="HALL22"]'); await p.click('#easyDialog .easy-go'); await p.title('Done'); await p.click('#easyDialog button');
  const tv = await s.tv('HALL22', '10:05:00'); await tv.until('in Arabic on the TV', `(document.querySelector('#playerFrame')||{dataset:{}}).dataset.direction==='rtl'&&!!document.querySelector('#playerFrame [data-module-id="list-flights__colstatus"]')`, 40000);
  const there = await tv.js(over('#playerFrame')); assert.ok(Math.abs(there.status[1] - arabic.status[1]) <= 1 && Math.abs(there.title[1] - moved.title[1]) <= 1, JSON.stringify([there, moved]));
  assert.deepEqual(s.errors, []);
});
