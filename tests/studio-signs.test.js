'use strict';
// SIGNS AND ROUND BADGES (v24334). Beside each fact of a flight a gate board has a
// small round sign: the emblem of the airline, the code of the airport, a clock, a
// boarding pass. Now a screen of the Studio can have them, anywhere and of any size,
// alone or in a circle, in any colour or in that of the airline.
//   the rules   which signs there are, on the page and the server
//   drawn       the badge is that of the gate signs; a sign is read on its circle
//   safe        a circle over a Status never takes a final call away
//   apart       the circle and the sign look as they did
//   by hand     chosen, turned, made larger, in another airline's colours, on a TV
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
const Data = require('../fids-current/js/studio-data.js');
const WORKER = fs.readFileSync(path.join(ROOT, 'workers/fids-proxy.js'), 'utf8');
const SERVER = (() => {
  const from = WORKER.indexOf('const STUDIO_GATE_FACTS ='), end = '__name(studioLayout, "studioLayout");', to = WORKER.indexOf(end);
  assert.ok(from > 0 && to > from, 'the worker has the rules');
  const line = (name) => new RegExp('\\n(?:const|var) ' + name + ' = [^\\n]+').exec(WORKER)[0], fonts = /\nconst BULK_FONT_KEYS = new Set\(\[[\s\S]*?\]\);/.exec(WORKER)[0];
  return vm.runInNewContext('(function(){function __name(f){return f;}function studioRefuse(m){throw new Error(m);}' + fonts + line('R2_PUBLIC_BASE') + line('STUDIO_COUNTERS_MAX') + '\nvar STUDIO_WORD_PROPS={text:["text"],advertisement:["headline","body"]};function studioWords(v){return v;}\n' +
    line('STUDIO_HEAD_FACTS') + '\n' + WORKER.slice(from, to) + 'return {props:studioProps,layout:studioLayout,signs:STUDIO_SIGNS,flight:STUDIO_FLIGHT_SIGNS};})()');
})();
const plain = (value) => JSON.parse(JSON.stringify(value));

const AIR = { id: 'yqm', iata: 'YQM', name: 'Greater Moncton', timezone: 'America/Moncton', siteHost: 'yqm.orionconnected.com' };
const NOW = Data.exampleNow('America/Moncton');
const at = (x, y, w, h) => ({ x, y, w, h });
const sign = (props, more) => Object.assign({ id: 'sign', type: 'sign', layout: at(20, 20, 10, 17.78), props }, more);
const screen = (modules, family, canvas) => {
  const doc = Schema.newDocument({ airport: AIR, family: family || 'gids', blank: true, fromEmpty: true, id: 'one', name: 'One' }); Object.assign(doc.canvas, canvas);
  doc.modules = modules.map((one, index) => Object.assign({ enabled: true, order: index }, one)); return Schema.normalizeDocument(doc);
};
const rowOf = (flight) => Data.withFacts([flight.flight, flight.city + (flight.airport ? ' (' + flight.airport + ')' : ''), flight.gate || '—', flight.time, flight.status], flight, []);
const context = (moment, more) => { const flight = Data.exampleMoment('YQM', moment || 'waiting')[0]; return Object.assign({ family: 'gids', airport: AIR, language: 'en', languages: ['en'], direction: 'ltr', strictWords: true, nowMs: NOW, flightNowMs: NOW, screenShape: { width: 1920, height: 1080 }, gate: '4', rows: { departures: flight ? [rowOf(flight)] : [], arrivals: [] }, clock: { time: '10:10am', time24: '10:10', date: 'Friday, January 1', minutes: 610 } }, more); };
const air = (code, more) => { const c = context('waiting', more), its = c.rows.departures[0], facts = its.facts, row = [code + its[0].slice(2)].concat(Array.prototype.slice.call(its, 1)); Object.defineProperty(row, 'facts', { value: facts }); c.rows = { departures: [row], arrivals: [] }; return c; };
const drawn = (doc, c) => (Render.canvasHTML(doc, c).split('data-module-id="sign"')[1] || '').split('data-module-id=')[0].split('<div class="cm-always')[0];
const light = (hex) => { const part = (v) => { const c = parseInt(v, 16) / 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }; return 0.2126 * part(hex.slice(1, 3)) + 0.7152 * part(hex.slice(3, 5)) + 0.0722 * part(hex.slice(5, 7)); };
const contrast = (a, b) => { const x = light(a), y = light(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const inkIn = (html) => /class="fx-sign [^>]*;color:(#[0-9a-f]{6})/i.exec(html)[1], discIn = (html) => (/class="fx-sign-round[^>]*background:(#[0-9a-f]{6})/i.exec(html) || [])[1];

test('the signs there are, and the same ones on the server; those of a flight only where a screen has one', () => {
  const facts = (family) => plain(Schema.signFacts(family)).sort();
  for (const family of ['fids', 'gids', 'bids']) { assert.ok(Schema.OPEN_PARTS[family].includes('sign')); assert.deepEqual(facts(family), plain(SERVER.signs).concat(plain(SERVER.flight)).sort()); }
  assert.ok(Schema.OPEN_PARTS.checkin.includes('sign')); assert.deepEqual(facts('checkin'), plain(SERVER.signs).sort());
  Schema.signFacts('gids').forEach((shows) => assert.equal(SERVER.props({ shows }, 'sign', 'x', 'gids').shows, shows));
  ['emblem', 'code'].forEach((shows) => assert.throws(() => SERVER.props({ shows }, 'sign', 'x', 'checkin'))); assert.throws(() => SERVER.props({ shows: 'gate' }, 'sign', 'x', 'gids')); assert.throws(() => SERVER.props({ shows: 'plane' }, 'flight-piece', 'x', 'gids'));
  // its circle, its arrow and the colours
  for (const round of Schema.SIGN_ROUNDS) assert.equal(SERVER.props({ round }, 'sign', 'x', 'gids').round, round);
  for (const points of Schema.SIGN_POINTS) assert.equal(SERVER.props({ points }, 'sign', 'x', 'gids').points, points);
  assert.throws(() => SERVER.props({ round: 'square' }, 'sign', 'x', 'gids')); assert.throws(() => SERVER.props({ points: 'north' }, 'sign', 'x', 'gids'));
  // (the flight of a flight list is the next one: its sign can have that colour, a box cannot)
  assert.equal(SERVER.props({ fillFrom: 'airline' }, 'sign', 'x', 'fids').fillFrom, 'airline'); assert.equal(SERVER.props({ fillFrom: 'accent' }, 'box', 'x', 'gids').fillFrom, 'accent');
  for (const fillFrom of ['airline', 'accent']) assert.throws(() => SERVER.props({ fillFrom }, 'box', 'x', 'fids')); assert.throws(() => SERVER.props({ fillFrom: 'airline' }, 'sign', 'x', 'checkin'));
  // (a small sign stays as small as staff made it)
  const small = { x: 5, y: 5, w: 2, h: 3.56 }; assert.deepEqual(plain(SERVER.layout(small, 'sign')), small); assert.deepEqual(plain(Schema.normalizeDocument(Object.assign(Schema.newDocument({ airport: AIR, family: 'gids', blank: true, fromEmpty: true, id: 'one', name: 'x' }), { modules: [sign({}, { layout: small })] })).modules[0].layout), small);
  assert.equal(Schema.leastSide('sign') < 2, true); assert.equal(Schema.signRound({ shows: 'circle', round: 'none' }), 'plain', 'a circle is always there');
});

test('each sign is a drawing of the boards; the arrow points where it was told', () => {
  for (const shows of Schema.SIGNS) { const file = Render.signDrawing(shows); assert.ok(fs.existsSync(path.join(ROOT, 'fids-current', file)), shows); assert.ok(drawn(screen([sign({ shows })]), context()).includes('url(' + file + ')'), shows); }
  const turned = (points) => Number(/rotate\((-?\d+)deg\)/.exec(drawn(screen([sign({ shows: 'arrow', points })]), context()))[1]);
  // (the drawing points up and to the right)
  assert.deepEqual(['n', 'ne', 'e', 's', 'nw', undefined].map(turned), [-45, 0, 45, 135, 270, -45]);
  // as high as its place, and never wider than it
  const size = (w, h) => Number(/font-size:([\d.]+)cqw/.exec(drawn(screen([sign({ shows: 'clock' }, { layout: at(20, 20, w, h) })]), context()))[1]);
  assert.ok(Math.abs(size(10, 17.78) - 10) < 0.02); assert.ok(Math.abs(size(30, 17.78) - 10) < 0.02); assert.ok(Math.abs(size(5, 40) - 5) < 0.02);
});

test('the badge of an airline is the one of its gate sign, and every sign is read on its circle', () => {
  // (never another picture of it than on the check-in cards, which were checked against the boards)
  const ac = drawn(screen([sign({ shows: 'emblem' })]), air('AC')); assert.match(ac, /is-ink/); assert.match(ac, /AC\.TO\.svg/); assert.equal(discIn(ac).toUpperCase(), '#D82F2E');
  const aa = drawn(screen([sign({ shows: 'emblem' })]), air('AA')); assert.equal(discIn(aa).toUpperCase(), '#FFFFFF', 'a white disc and the mark in its own colours'); assert.doesNotMatch(aa, /invert/);
  const codes = Object.keys(SHARED.FIDS_SHARED_AIRLINE).filter((code) => /^[A-Z0-9]{2}$/.test(code)), pale = [];
  for (const code of codes) {
    const html = drawn(screen([sign({ shows: 'clock', fillFrom: 'airline' })]), air(code)), disc = discIn(html), ink = inkIn(html);
    if (contrast(disc, ink) < 2) pale.push(code + ' ' + disc + ' ' + ink);
  }
  assert.ok(codes.length > 150); assert.deepEqual(pale, []);
  // on a colour of staff: white, or dark where white is not read; theirs when they chose one
  const on = (fill, color) => inkIn(drawn(screen([sign({ shows: 'clock', fill, color })]), context()));
  assert.deepEqual([on('#0b2545'), on('#d64545'), on('#f9c20b'), on('#ffffff'), on('#8ecae6'), on('#0b2545', '#f9c20b')], ['#ffffff', '#ffffff', '#0b2545', '#0b2545', '#0b2545', '#f9c20b']);
  // alone on a pale screen it is dark; on a circle that is a part of its own it goes by that
  assert.equal(inkIn(drawn(screen([sign({ shows: 'clock', round: 'none' })], 'gids', { background: '#f4f6fa' }), context())), '#0b2545');
  const circle = (fill) => ({ id: 'circle', type: 'sign', layout: at(18, 16, 14, 24.89), props: { shows: 'circle', fill } });
  assert.deepEqual(['#f9c20b', '#0b2545'].map((fill) => inkIn(drawn(screen([circle(fill), sign({ shows: 'clock', round: 'none' })]), context()))), ['#0b2545', '#ffffff']);
});

test('the code is that of the airport of the flight; with no flight nothing is said, and the editor says what stands there', () => {
  const code = (c) => (/<bdi>([A-Z0-9]+)<\/bdi>/.exec(drawn(screen([sign({ shows: 'code' })], c.family), c)) || [])[1];
  assert.equal(code(context()), Data.exampleMoment('YQM', 'waiting')[0].airport);
  const comes = Data.PREVIEW_FLIGHTS.arrivals[0]; assert.equal(code(context('waiting', { family: 'bids', rows: { departures: [], arrivals: [rowOf(comes)] } })), comes.airport);
  const none = context('waiting', { rows: { departures: [], arrivals: [] } });
  for (const shows of ['code', 'emblem']) { assert.doesNotMatch(drawn(screen([sign({ shows })]), none), /fx-sign/); assert.match(drawn(screen([sign({ shows })]), Object.assign({}, none, { editing: true, pieceNames: { 'airline-badge': 'Airline badge', 'airport-code': 'Airport code' } })), /fx-piece-none.*A(irline badge|irport code)/); }
  assert.match(drawn(screen([sign({ shows: 'clock', fillFrom: 'airline', fill: '#1fa65a' })]), none), /background:#1fa65a/, 'with no flight, the colour from before');
});

test('a Colour box can have the bright colour of the airline too, and words on it are read', () => {
  const box = (fillFrom, c) => /class="fx-boxfill[^>]*background:([^;]+);/.exec(Render.canvasHTML(screen([{ id: 'sign', type: 'box', layout: at(10, 10, 30, 20), props: { fill: '#123456', fillFrom } }]), c))[1].toUpperCase();
  assert.deepEqual([box('airline', air('AC')), box('accent', air('AC')), box('accent', air('PD'))], ['#0A0A0A', '#D82F2E', '#254D87']); assert.equal(box('accent', context('waiting', { rows: { departures: [], arrivals: [] } })), '#123456');
  for (const code of ['AC', 'PD', 'TR', 'F8', 'FR', 'WS', '5J', 'AK']) {
    const html = Render.canvasHTML(screen([{ id: 'box', type: 'box', layout: at(10, 10, 30, 20), props: { fillFrom: 'accent' } }, { id: 'gate', type: 'flight-piece', layout: at(12, 12, 20, 14), props: { shows: 'gate', size: 4 } }]), air(code));
    const ground = /class="fx-boxfill[^>]*background:(#[0-9a-f]{6})/i.exec(html)[1], ink = /class="fx-piece[^>]*color:(#[0-9a-f]{6})/i.exec(html)[1]; assert.ok(contrast(ground, ink) >= 3, code + ' ' + ground + ' ' + ink);
  }
});

test('a circle over the Status takes the word away, so the screen says a final call itself; a sign alone does not', () => {
  const status = { id: 'status', type: 'flight-piece', layout: at(20, 20, 12, 16), props: { shows: 'status', only: 'value', size: 2, color: '#ffffff' } };
  const band = (props, before) => /class="cm-always is-final/.test(Render.canvasHTML(screen(before ? [sign(props, { layout: at(20, 18, 11, 19) }), status] : [status, sign(props, { layout: at(20, 18, 11, 19) })]), context('final')));
  assert.equal(/class="cm-always is-final/.test(Render.canvasHTML(screen([status]), context('final'))), false, 'the Status says it');
  for (const shows of ['clock', 'circle', 'emblem']) assert.equal(band({ shows }), true, shows);
  assert.equal(band({ shows: 'clock', round: 'none' }), false); assert.equal(band({ shows: 'circle', fill: '#0b2545' }, true), false, 'behind it the word is read');
});

test('a badge over the Status takes the word away without its circle too; letters alone do not', () => {
  const status = { id: 'status', type: 'flight-piece', layout: at(20, 20, 12, 16), props: { shows: 'status', only: 'value', size: 2, color: '#ffffff' } };
  const band = (code, props) => { const c = air(code), last = context('final'); c.rows = { departures: [Object.assign([code + last.rows.departures[0][0].slice(2)].concat(Array.prototype.slice.call(last.rows.departures[0], 1)))], arrivals: [] }; Object.defineProperty(c.rows.departures[0], 'facts', { value: last.rows.departures[0].facts }); return /class="cm-always is-final/.test(Render.canvasHTML(screen([status, sign(Object.assign({ shows: 'emblem', round: 'none' }, props), { layout: at(20, 18, 11, 19) })]), c)); };
  assert.equal(band('AC'), true, 'its picture lies over the word'); assert.equal(band('AC', { shows: 'plane' }), false); assert.equal(band('ZZ'), false, 'the two letters of an airline with no badge');
});

test('a code stands whole inside its circle, in the widest typeface too; a sign makes no older screen change its letters', () => {
  for (const font of [undefined].concat(Object.keys(Schema.LETTERS || {}))) {
    const html = drawn(screen([sign(Object.assign({ shows: 'code', round: 'shine' }, font ? { font } : {}))]), context('waiting')), size = Number(/<b style="font-size:([\d.]+)cqw"/.exec(html)[1]), side = Number(/class="fx-sign-round[^"]*" style="font-size:([\d.]+)cqw/.exec(html)[1]);
    assert.ok(size <= 0.3601 * side && size > 0.15 * side, font + ' ' + size + ' of ' + side);
  }
  // (three wide letters in the widest typeface: smaller than the usual share, or they would stand over the edge)
  const wide = (code, font) => { const c = context('waiting'), row = c.rows.departures[0], facts = Object.assign({}, row.facts, { code }), its = Array.prototype.slice.call(row); Object.defineProperty(its, 'facts', { value: facts }); c.rows = { departures: [its], arrivals: [] }; const html = drawn(screen([sign({ shows: 'code', round: 'shine', font })]), c); assert.ok(html.includes(code), html.slice(0, 300)); return Number(/<b style="font-size:([\d.]+)cqw"/.exec(html)[1]) / Number(/class="fx-sign-round[^"]*" style="font-size:([\d.]+)cqw/.exec(html)[1]); };
  assert.ok(wide('YWM', 'ac-heritage') < 0.33, 'in the widest typeface ' + wide('YWM', 'ac-heritage')); assert.ok(wide('LIL', 'ac-heritage') > 0.3599, 'and never smaller than it must be');
  const older = (more) => { const doc = Schema.newDocument({ airport: AIR, family: 'gids', blank: true, id: 'one', name: 'One' }); doc.modules = [{ id: 'words', type: 'text', enabled: true, order: 1, layout: at(5, 5, 40, 10), props: { text: { en: 'Welcome' }, size: 2 } }].concat(more); return (/<div class="fx-text"[^>]*>/.exec(Render.canvasHTML(Schema.normalizeDocument(doc), context('waiting'))) || [''])[0]; };
  assert.ok(older([])); assert.equal(older([Object.assign({ enabled: true, order: 2 }, sign({ shows: 'plane' }))]), older([]));
});

test('a badge or a code that is copied to a check-in screen is a sign the server takes there', () => {
  const STUDIO = fs.readFileSync(path.join(ROOT, 'fids-current/js/studio.js'), 'utf8'), lifted = /\n  function propsHere\([\s\S]*?\n  \}\n/.exec(STUDIO)[0];
  const onto = (family, props) => { const box = { Schema, documentModel: { family }, wordsOnly: () => false, namesOtherFlight: () => false, LIST_BOX: {} }; vm.createContext(box); vm.runInContext(lifted, box); return box.propsHere({ type: 'sign', props }, 'gids'); };
  for (const shows of ['emblem', 'code', 'arrow', 'circle']) {
    const its = plain(onto('checkin', { shows, round: 'shine' })); assert.equal(its.shows, shows === 'emblem' || shows === 'code' ? 'plane' : shows); assert.doesNotThrow(() => SERVER.props(its, 'sign', 'Module 1', 'checkin'), shows);
    assert.equal(onto('bids', { shows, round: 'shine' }).shows, shows, 'a screen with flights keeps it');
  }
  assert.throws(() => SERVER.props({ shows: 'emblem' }, 'sign', 'Module 1', 'checkin'), /not a sign this screen can have/);
});

test('taken apart: the circle and the sign are where they were, as large, in the same colours, wide and tall', { timeout: 200000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const p = s.studio;
  await p.goto('/studio/?ap=YQM'); await p.start(); await p.js(IN_THE_PAGE); await p.js('document.fonts.ready.then(function(){return true;})');
  const found = await p.js(`(function () {
    var S = window.OrionStudioSchema, R = window.OrionStudioRender, out = { wrong: [], taken: 0, whole: [] };
    var look = function (doc, c) {
      var host = document.createElement('div'); host.className = 'display-canvas'; host.style.cssText = 'position:fixed;left:0;top:0;max-width:none;aspect-ratio:auto;width:' + doc.canvas.width + 'px;height:' + doc.canvas.height + 'px'; host.style.setProperty('--canvas-w', String(doc.canvas.width)); document.body.appendChild(host);
      host.innerHTML = R.canvasHTML(doc, c); R.fitText(host);
      var rounds = [].slice.call(host.querySelectorAll('.fx-sign-round')), ground = rounds.find(function (one) { return !one.classList.contains('is-bare'); }), inner = rounds[rounds.length - 1].firstElementChild, a = ground.getBoundingClientRect(), b = (inner.querySelector('bdi') || inner).getBoundingClientRect(), css = getComputedStyle(ground);
      var said = [a.left, a.top, a.width, b.left, b.top, b.width, b.height], ink = [css.backgroundColor, getComputedStyle(inner).color, getComputedStyle(inner).transform, css.boxShadow.replace(/[\\d.]+px/g, ''), inner.getAttribute('src') || '', getComputedStyle(inner).filter]; host.remove(); return { place: said, ink: ink };
    };
    ['gids', 'bids', 'fids'].forEach(function (family) { ['wide', 'tall'].forEach(function (shape) { S.signFacts(family).concat(['AA', 'PD', 'KE', 'F8', 'WS', 'UA', 'LH', 'NZ']).forEach(function (fact) { ['shine', 'plain'].forEach(function (round) {
      // (the badges of other airlines: a mark in its own colours, one with a ring, letters, one that fills its circle)
      var air = /^[A-Z0-9]{2}$/.test(fact) ? fact : '', shows = air ? 'emblem' : fact;
      var doc = S.newDocument({ airport: { id: 'yqm', iata: 'YQM', name: 'Greater Moncton', timezone: 'America/Moncton' }, family: family, blank: true, fromEmpty: true, id: 'one', name: 'x' }); if (shape === 'tall') Object.assign(doc.canvas, { width: 1080, height: 1920 }); doc.canvas.background = '#f4f6fa';
      doc.modules = [{ id: 'sign', type: 'sign', enabled: true, order: 1, props: { shows: shows, round: round, points: 'sw', fillFrom: shows === 'clock' ? '' : 'airline', fill: '#f9c20b' }, layout: { x: 30, y: 30, w: 12, h: 9 } }]; doc = S.normalizeDocument(doc);
      var c = ctx(family, 'en'); c.turns = c.languages = ['en', 'fr']; c.canvas = doc.canvas; c.strictWords = true;
      if (air) ['departures', 'arrivals'].forEach(function (side) { c.rows[side] = c.rows[side].slice(0, 1).map(function (row) { var facts = row.facts, its = [air + row[0].slice(2)].concat(row.slice(1)); Object.defineProperty(its, 'facts', { value: facts }); return its; }); });
      var before = shows === 'circle' ? null : look(doc, c), its = shows === 'circle' ? null : apart(doc, 'sign', c);
      if (!its) { out.whole.push(fact); return; } out.taken += 1;
      var after = look(doc, c), far = before.place.some(function (value, index) { return Math.abs(value - after.place[index]) > 2.2; });
      if (far || JSON.stringify(before.ink) !== JSON.stringify(after.ink)) out.wrong.push([family, shape, fact, round, before, after]);
    }); }); }); });
    return out;
  })()`);
  assert.deepEqual(found.wrong.slice(0, 2), []); assert.ok(found.taken >= 190, String(found.taken)); assert.deepEqual([...new Set(found.whole)].sort(), ['LH', 'NZ', 'UA', 'circle'], 'a badge that fills its circle is one picture');
  assert.deepEqual(s.errors, []);
});

test('by hand: a sign put on a gate screen, another one chosen, pointed, in a colour, larger, without its circle, in pieces; and on the TV', { timeout: 300000 }, async (t) => {
  const s = await open(t, { width: 1680, height: 1000, brain: true });
  if (!s) return;
  const p = s.studio, its = '#studioCanvas .canvas-module.is-selected', choose = (name, value) => p.click('#easyPanel [data-choice="' + name + '"][data-value="' + value + '"]');
  await p.goto('/studio/?ap=YQM'); await p.start(); await p.click('#easyBlank'); await p.click('[data-purpose="gids"]'); await p.editor();
  await p.click('#easyPanel [data-easy-add="sign"]'); await p.until('a sign in its circle', `!!document.querySelector('${its} .fx-sign-round.is-shine .fx-symbol')`);
  const colour = `getComputedStyle(document.querySelector('${its} .fx-sign-round')).backgroundColor`; assert.equal(await p.js(colour), 'rgb(216, 47, 46)', 'the red of the gate signs of Air Canada');
  assert.equal(await p.js(`document.querySelectorAll('#easyPanel [data-choice="sign"]').length`), Schema.SIGN_FACTS.length);
  await choose('sign', 'arrow'); await p.until('an arrow', `/arrow-diagonal/.test(document.querySelector('${its} .fx-symbol').getAttribute('style'))`); await choose('points', 'e'); await p.until('to the right', `/rotate\\(45deg\\)/.test(document.querySelector('${its} .fx-symbol').getAttribute('style'))`);
  const wide = `document.querySelector('${its} .fx-sign-round').getBoundingClientRect().width/document.querySelector('#studioCanvas').getBoundingClientRect().width`, was = await p.js(wide); await choose('size', 'large'); await p.until('larger', `${wide}>${Number(was)}*1.5`);
  await p.click('#easyPanel [data-swatch="fill"][data-colour="#f9c20b"]'); await p.until('a yellow circle with a dark arrow', `${colour}==='rgb(249, 194, 11)'&&getComputedStyle(document.querySelector('${its} .fx-symbol')).backgroundColor==='rgb(11, 37, 69)'`);
  const kept = await p.saved(), module = kept.modules.find((one) => one.type === 'sign'); assert.deepEqual([module.props.shows, module.props.points, module.props.fill], ['arrow', 'e', '#f9c20b']); assert.notEqual(module.props.fillFrom, 'airline');
  await choose('round', 'none'); await p.until('the arrow alone', `!!document.querySelector('${its} .fx-sign-round.is-bare')`); await choose('round', 'shine');
  await p.click('#easyPanel [data-onoff="airline-fill"]'); await p.until('red again', `${colour}==='rgb(216, 47, 46)'`); await choose('sign', 'code'); await p.until('the code', `/^[A-Z]{3}$/.test(document.querySelector('${its}').innerText.trim())`);
  const code = await p.js(`document.querySelector('${its}').innerText.trim()`);
  await p.click('#easyPanel [data-easy="pieces"]', 'Take it apart'); await p.until('two parts', `document.querySelectorAll('#studioCanvas .fx-sign').length===2`); await p.click('#easyUndo'); await p.until('one again', `document.querySelectorAll('#studioCanvas .fx-sign').length===1`);
  await p.saved(); await p.click('#easyPutOn'); await p.click('[data-tv-code="GATE44"]'); await p.click('#easyDialog .easy-go'); await p.title('Done'); await p.click('#easyDialog button');
  const tv = await s.tv('GATE44', '10:05:00'); await tv.until('the code of the flight of the gate', `/^[A-Z]{3}$/.test(((document.querySelector('.fx-sign')||{}).innerText||'').trim())`); assert.match(code, /^[A-Z]{3}$/);
  assert.deepEqual(s.errors, []);
});
