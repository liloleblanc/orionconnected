'use strict';
// THE PIECES OF AN OLDER SCREEN GO ON SAYING ONE THING (v24332). A reader took older
// screens apart as staff would and went on: a flight that boards by the clock, a tall
// TV, a second colour, a colder day, and the mark of the next language once more.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { open } = require('./render/studio-browser.js');
const { IN_THE_PAGE } = require('./render/apart-page.js');

const ROOT = path.resolve(__dirname, '..');
const SHARED = {};
vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'fids-current/js/shared-names.js'), 'utf8'), { window: SHARED });
globalThis.BoardStrings = require('../fids-current/js/board-strings.js');
Object.assign(globalThis, SHARED);
const Schema = require('../fids-current/js/studio-schema.js');
const Render = require('../fids-current/js/studio-render.js');
const Templates = require('../fids-current/js/studio-templates.js');
const Data = require('../fids-current/js/studio-data.js');

const plain = (value) => JSON.parse(JSON.stringify(value));
const AIR = { id: 'yqm', iata: 'YQM', name: 'Greater Moncton', timezone: 'America/Moncton', siteHost: 'yqm.orionconnected.com' };
const NOW = Data.exampleNow('America/Moncton');
const flight = Data.exampleMoment('YQM', 'waiting')[0];
const row = (status) => Data.withFacts([flight.flight, flight.city, '4', flight.time, status || flight.status], status ? Object.assign({}, flight, { status }) : flight, []);
const LEAVES = row().facts.board._revTs || row().facts.board._sortTs;
// so many minutes before it leaves
const context = (before, status, more) => Object.assign({ family: 'gids', airport: AIR, language: 'en', languages: ['en'], direction: 'ltr', strictWords: true, nowMs: LEAVES - before * 60000, flightNowMs: LEAVES - before * 60000,
  screenShape: { width: 1920, height: 1080 }, gate: '4', rows: { departures: [row(status)], arrivals: [] }, clock: { time: '10:10am', time24: '10:10', date: 'Friday, January 1', minutes: 610 } }, more);
const at = (x, y, w, h) => ({ x, y, w, h });
const live = (text) => Schema.LANGUAGES.reduce((all, item) => { all[item.code] = text; return all; }, {});
const screen = (modules, more) => {
  const doc = Schema.newDocument(Object.assign({ airport: AIR, family: 'gids', id: 'one', name: 'One' }, more && more.fresh ? { blank: true, fromEmpty: true } : {}));
  if (!(more && more.fresh)) doc.canvas.always = true;
  doc.modules = modules.map((one, index) => Object.assign({ enabled: true, order: index }, one)); if (more && more.sections) doc.sections = more.sections; return Schema.normalizeDocument(doc);
};
const status = (more) => ({ id: 'status', type: 'flight-piece', layout: at(20, 20, 60, 16), props: Object.assign({ shows: 'status', only: 'value', size: 5, color: '#ffffff' }, more) });
const says = (html, id) => (html.split('data-module-id="' + id + '"')[1] || '').split('data-module-id=')[0].split('<div class="cm-always')[0].replace(/>/g, '>\n').split('\n').slice(1).filter((line) => line && line[0] !== '<').map((line) => line.split('<')[0].trim()).filter(Boolean).join(' ');
const band = (html) => /class="cm-always is-final/.test(html);

test('the words, the ready parts that are left and the Status of one flight say the same thing at every minute', () => {
  const words = { id: 'words', type: 'text', layout: at(5, 80, 90, 8), props: { text: live('{flight.flight} · {flight.status}') } };
  const ready = [{ id: 'card', type: 'gate-flight', layout: at(5, 40, 40, 38), props: {} }, { id: 'line', type: 'boarding-state', layout: at(5, 90, 90, 8), props: {} }], seen = new Set();
  for (const fresh of [false, true]) for (const [minutes, word] of [[70], [20], [8], [20, 'Boarding'], [8, 'Boarding'], [30, 'Delayed'], [30, 'Cancelled'], [30, 'Final call']]) {
    const html = Render.canvasHTML(screen([status(), words].concat(fresh ? [] : ready), { fresh }), context(minutes, word)), its = says(html, 'status');
    assert.ok(its, minutes + ' ' + word); seen.add(its); assert.equal(says(html, 'words'), flight.flight + ' · ' + its);
    if (!fresh) { assert.ok(says(html, 'card').startsWith(its + ' ' + flight.flight), says(html, 'card')); assert.ok(says(html, 'line').includes(' · ' + its + ' · '), says(html, 'line')); }
  }
  assert.ok(seen.has('Boarding') && seen.has('Final call') && seen.size >= 5, [...seen].join());
  // an older screen of which nothing was taken apart says the word of the airport, as it did
  const old = screen(ready); delete old.canvas.always; assert.match(says(Render.canvasHTML(old, context(8)), 'card'), /^On time/);
});

test('a final call is said by the screen where no part of it says so', () => {
  const words = (text) => ({ id: 'words', type: 'text', layout: at(5, 80, 90, 8), props: { text: live(text), color: '#ffffff' } }), line = (props) => ({ id: 'line', type: 'boarding-state', layout: at(5, 90, 90, 8), props });
  const said = (modules, minutes) => band(Render.canvasHTML(screen(modules), context(minutes === undefined ? 8 : minutes)));
  assert.equal(said([words('{flight.flight} · {flight.status}')]), false); assert.equal(said([line({})]), false);
  assert.equal(said([words('{flight.flight}')]), true); assert.equal(said([line({ body: live('Have a good flight') })]), true); assert.equal(said([line({ body: live('Now: {flight.status}') })]), false);
  assert.equal(said([words('{flight.flight}')], 70), false);
  // a box over it whose second colour cannot be seen through takes the word away
  const box = (props) => ({ id: 'box', type: 'box', layout: at(18, 18, 64, 20), props: Object.assign({ fill: '#0c1b2db8' }, props) });
  assert.equal(said([status(), box({})]), false); assert.equal(said([status(), box({ fill2: '#0b2545' })]), true); assert.equal(said([status(), box({ fill2: '#0b254580' })]), false); assert.equal(said([box({ fill2: '#0b2545' }), status()]), false);
});

test('pieces of an older card on a screen that is turned keep their order, and a plate keeps to its slanted edge', () => {
  const older = { font: 'older', size: 3 }, mark = (one) => Object.assign(one, { section: 's1' });
  const card = [{ id: 'box', type: 'box', layout: at(20, 20, 60, 60), props: { fill: '#0b2545', card: true } }, { id: 'status', type: 'flight-piece', layout: at(22, 22, 56, 12), props: Object.assign({ shows: 'status', only: 'value' }, older) },
    { id: 'number', type: 'text', layout: at(22, 36, 56, 20), props: Object.assign({ text: live('{flight.flight}') }, older) }, { id: 'city', type: 'text', layout: at(22, 58, 56, 10), props: Object.assign({ text: live('{flight.city}') }, older) }].map(mark);
  const edge = [{ id: 'plate', type: 'box', layout: at(0, 0, 30, 10), props: { fill: '#ffffff' } }, { id: 'edge', type: 'box', layout: at(28, 0, 4, 10), props: { fill: '#ffffff', skew: -22.37, whole: true } }, { id: 'slant', type: 'box', layout: at(50, 50, 20, 20), props: { fill: '#ffffff', skew: -20 } }];
  const doc = screen(card.concat(edge), { fresh: true, sections: [{ id: 's1', name: 'Card' }] }); assert.equal(doc.modules.filter((one) => one.section === 's1').length, card.length); doc.scenes = doc.scenes.concat([{ id: 'night', priority: 20, rule: { kind: 'none' }, overrides: { edge: { props: { skew: 22.37 } } } }]);
  const was = plain(doc.modules), its = (id) => doc.modules.find((one) => one.id === id), lean = (module, width, height) => Math.tan(module.props.skew * Math.PI / 180) * module.layout.h * height / (module.layout.w * width);
  const before = lean(its('edge'), 1920, 1080);
  Templates.turn(doc, 'tall'); for (const id of ['status', 'number', 'city']) assert.deepEqual(plain(its(id).layout), was.find((one) => one.id === id).layout, id);
  assert.ok(Math.abs(lean(its('edge'), 1080, 1920) / before - 1) < 0.002, String(its('edge').props.skew)); assert.equal(its('slant').props.skew, -20, 'a slant of staff is the same slant'); assert.equal(doc.scenes.find((one) => one.id === 'night').overrides.edge.props.skew, -its('edge').props.skew);
  Templates.turn(doc, 'wide'); assert.deepEqual(plain(doc.modules), was); assert.equal(doc.scenes.find((one) => one.id === 'night').overrides.edge.props.skew, 22.37);
});

test('the server keeps the slanted edge of a box', () => {
  const worker = fs.readFileSync(path.join(ROOT, 'workers/fids-proxy.js'), 'utf8');
  assert.match(worker, /k === "lean"\) \{ if \(\(type === "text" \|\| type === "box"\) && typeof v === "boolean"\) out\.lean = v;/);
});

test('the strip at the foot in pieces: on a colder day the number never touches the word; its mark taken apart once more has its slant', { timeout: 200000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const p = s.studio;
  await p.goto('/studio/?ap=YQM'); await p.start(); await p.js(IN_THE_PAGE); await p.js('document.fonts.ready.then(function(){return true;})');
  const found = await p.js(`(function () {
    var S = window.OrionStudioSchema, A = window.OrionStudioApart, out = { near: [], edges: [] };
    var take = function (doc, id, c) { var made = A.plan(doc, id, function () { return [Object.assign({}, c, { forPieces: true })]; }, document); return A.put(doc, id, made); };
    ['en', 'ar'].forEach(function (lang) {
      var doc = S.normalizeDocument(S.newDocument({ airport: { id: 'yqm', iata: 'YQM', name: 'Greater Moncton', timezone: 'America/Moncton' }, family: 'fids', id: 'old', name: 'x' })), part = doc.modules.find(function (one) { return one.type === 'weather'; }); part.enabled = true; doc.modules = [part];
      var at = function (degrees) { var c = ctx('fids', lang); return Object.assign(c, { strictWords: true, nextLanguage: 'FR', weather: Object.assign({}, c.weather, { temperature: degrees }) }); };
      var ids = take(doc, part.id, at(11)), by = function (items, role) { return items.find(function (one) { return one.id === ids[role]; }); };
      [11, 1, -2, -10, -22].forEach(function (degrees) { var all = draw(doc, at(degrees)), a = by(all, 'value'), b = by(all, 'under'); out.near.push([lang, degrees, Math.round(lang === 'ar' ? a.x - b.x - b.w : b.x - a.x - a.w), Math.round(a.letters), a.fit, Math.round(a.x), Math.round(a.w)]); });
      var edge = function (own) { var host = document.createElement('div'); host.className = 'display-canvas'; host.dataset.direction = at(11).direction; host.style.cssText = 'position:fixed;left:0;top:0;max-width:none;aspect-ratio:auto;width:1920px;height:1080px'; host.style.setProperty('--canvas-w', '1920'); document.body.appendChild(host); host.innerHTML = window.OrionStudioRender.canvasHTML(own, at(11)); window.OrionStudioRender.fitText(host);
        var node = host.querySelector('[data-module-id="' + ids.next + '"]'), fill = host.querySelector('[data-module-id^="' + ids.next + '"] .fx-boxfill'), said = [].find.call(host.querySelectorAll('.fx-text'), function (one) { return one.textContent.trim() === 'FR'; }), range = document.createRange(); range.selectNodeContents(said);
        var a = range.getBoundingClientRect(), b = (fill || node).getBoundingClientRect(), css = fill ? getComputedStyle(fill) : getComputedStyle(node, '::before'), result = { clip: css.clipPath, ground: css.backgroundColor, place: [a.left, a.top, a.width, b.left, b.top, b.width, b.height].map(Math.round) }; host.remove(); return result; };
      var before = edge(doc); take(doc, ids.next, at(11)); out.edges.push([before, edge(doc)]);
    });
    return out;
  })()`);
  // (the number grows to both sides alike, and its letters stay as large)
  for (const [lang, degrees, gap, letters, fit, x, wide] of found.near) { const first = found.near.find((one) => one[0] === lang); assert.ok(gap >= 3 && letters === first[3] && fit <= 2, JSON.stringify(found.near)); assert.ok(Math.abs(x + wide / 2 - first[5] - first[6] / 2) <= 2, JSON.stringify([degrees, x, wide, first])); }
  for (const [before, after] of found.edges) { assert.match(before.clip, /^polygon/); assert.deepEqual([after.clip, after.ground], [before.clip, before.ground]); after.place.forEach((value, index) => assert.ok(Math.abs(value - before.place[index]) <= 2, JSON.stringify([before, after]))); }
  assert.deepEqual(s.errors, []);
});
