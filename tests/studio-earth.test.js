// THE EARTH AS A PIECE OF THE STUDIO (v24317): the planet of the boards, as it
// is this minute, in a place of any size on a screen made in the Studio.
//
//   the lists    the page and the server know the piece in the same families,
//                and the same words for what is on it.
//   what is on   every place of the flights of the screen once, the next flight
//                first, nothing cancelled or unknown; one way on a gate; the
//                planet alone.
//   by the clock drawn again each minute, never more often.
//   by hand      added, turned, made whole behind a list, put on a TV: the
//                planet is there, with land and lights, and names over it.
//
// Nothing leaves this process.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { open } = require('./render/studio-browser.js');

const ROOT = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const WORKER = read('workers/fids-proxy.js'), PIECE = read('fids-current/js/studio-earth.js'), EARTH = read('fids-current/js/fids-earth.js');
const SHARED = {};
vm.runInNewContext(read('fids-current/js/shared-names.js'), { window: SHARED });
vm.runInNewContext(read('fids-current/js/airport-coords.js'), { window: SHARED });
globalThis.BoardStrings = require('../fids-current/js/board-strings.js');
Object.assign(globalThis, SHARED);
const Schema = require('../fids-current/js/studio-schema.js');
globalThis.OrionStudioData = require('../fids-current/js/studio-data.js');
const Render = require('../fids-current/js/studio-render.js');

const NOON = Date.parse('2027-01-01T16:00:30Z');      // 12:00:30 in Moncton
const AIR = { iata: 'YQM', name: 'Greater Moncton', timezone: 'America/Moncton' };
const ROWS = {
  departures: [
    ['AC 1', 'Ottawa (YOW)', '4', '11:30', 'Departed'],
    ['AC 2', 'Halifax (YHZ)', '4', '12:10', 'Cancelled'],
    ['AC 3', 'Montréal (YUL)', '4', '12:20', 'On time'],
    ['PD 4', 'Toronto (YTZ)', '3', '12:40', 'On time'],
    ['AC 5', 'Montréal (YUL)', '4', '13:10', 'On time'],
    ['XX 6', 'Nowhere (QQQ)', '1', '13:20', 'On time'],
    ['AC 7', 'Moncton (YQM)', '1', '13:30', 'On time']],
  arrivals: [['WS 8', 'Calgary (YYC)', '1', '12:30', 'Delayed']],
};
const piece = (props, layout) => ({ id: 'globe', type: 'earth-map', enabled: true, layout: Object.assign({ x: 0, y: 0, w: 48, h: 50 }, layout), props: props || {} });
const context = (family, given) => Object.assign({ family, airport: AIR, rows: ROWS, language: 'en', languages: ['en'], strictWords: true, live: false, nowMs: NOON, flightNowMs: NOON, canvas: { width: 1920, height: 1080 } }, given);
const unescape = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const drawn = (module, given) => Render.moduleContent(module, given);
const onIt = (module, given) => { const found = /data-earth="([^"]*)"/.exec(drawn(module, given)); return found ? JSON.parse(unescape(found[1])) : null; };

test('the page and the server know the piece in the same families, and the same words for what is on it', () => {
  const list = WORKER.slice(WORKER.indexOf('STUDIO_OPEN_TYPES')).split('\n').slice(0, 8).join('\n');
  for (const family of ['fids', 'gids', 'bids']) {
    assert.ok(Schema.OPEN_PARTS[family].includes('earth-map'), family);
    assert.match(list, new RegExp(family + ':[^\\n]*"earth-map"'), 'the server, ' + family);
  }
  const words = /route: \{ one: (\[[^\]]*\]) \}/.exec(WORKER);
  assert.deepEqual(JSON.parse(words[1]), Array.from(Schema.EARTH_ROUTES));
  assert.deepEqual(['fids', 'gids', 'bids'].map((family) => Schema.earthRoute(family, {})), ['list', 'one', 'one'], 'what is usual');
  assert.equal(Schema.earthRoute('fids', { route: 'other' }), 'list');
  assert.equal(Schema.earthRoute('gids', { route: 'none' }), 'none');
});

test('each place of the flights once, the next flight first; nothing cancelled, unknown or at home', () => {
  const spec = onIt(piece(), context('fids'));
  assert.deepEqual(spec.places.map((place) => [place.code, place.n, place.isNext, place.done]), [['YUL', 2, true, false], ['YTZ', 1, false, false], ['YOW', 1, false, true]]);
  assert.deepEqual(spec.places.map((place) => place.name), ['Montréal', 'Toronto', 'Ottawa'], 'by the names of the list');
  assert.deepEqual(onIt(piece({ direction: 'arrivals' }), context('fids')).places.map((place) => place.code), ['YYC']);
  assert.equal(spec.times['America/Toronto'].replace(/\s/g, '').toLowerCase(), '11:00am', 'the time there');
  assert.equal(spec.at, NOON - 30000, 'lit for the whole minute');
  assert.equal(spec.day, '2027-01-01');
  assert.equal(spec.name, '', 'a list has no name at its own airport');
  // the day and the month are the airport's: 11 pm on New Year's Eve there
  const eve = onIt(piece(), context('fids', { nowMs: Date.parse('2027-01-01T03:00:00Z'), flightNowMs: Date.parse('2027-01-01T03:00:00Z') }));
  assert.deepEqual([eve.day, eve.month], ['2026-12-31', 12]);
});

test('a gate has the way of its next flight and both names; the planet can be alone', () => {
  const gate = onIt(piece(), context('gids', { rows: { departures: ROWS.departures.slice(2), arrivals: [] } }));
  assert.deepEqual(gate.places.map((place) => place.code), ['YUL']);
  assert.equal(gate.name, 'Moncton');
  assert.ok(gate.W < onIt(piece(), context('fids')).W, 'its names are larger than on a list');
  const alone = onIt(piece({ route: 'none' }), context('fids'));
  assert.equal(alone.bare, true);
  assert.deepEqual(alone.places, []);
  // all over the screen and under its words, its daylight is softer: then only
  const under = (layout, more) => /&quot;soft&quot;:(true|false)/.exec(Render.canvasHTML({ id: 'd', airportId: 'yqm', family: 'fids', canvas: { width: 1920, height: 1080 }, modules: [piece({}, layout)].concat(more || []), scenes: [] }, context('fids', { clock: { time: '12:00pm', time24: '12:00', date: '', minutes: 720 }, direction: 'ltr' })))[1];
  const words = { id: 'w', type: 'text', enabled: true, order: 1, layout: { x: 10, y: 80, w: 50, h: 10 }, props: { text: 'Hello' } };
  assert.deepEqual([under({ w: 100, h: 100 }, words), under({ w: 100, h: 100 }), under({}, words)], ['true', 'false', 'false']);
  // there it is the planet alone, unless staff chose what is on it
  assert.deepEqual([Schema.earthRoute('fids', {}, true), Schema.earthRoute('fids', { route: 'list' }, true), Schema.earthRoute('gids', {}, false)], ['none', 'list', 'one']);
  // an airport whose place is not in the table of the Studio waits for the longer one
  assert.deepEqual(onIt(piece(), context('fids', { airport: { iata: 'QQQ', timezone: 'UTC' } })), { far: true });
  // no words of its own that a passenger would need in their language
  for (const language of ['en', 'fr', 'ar', 'ja']) assert.doesNotMatch(drawn(piece(), context('fids', { language })), /(^|>)[^<]*[^<\s][^<]*(<|$)/);
});

test('one way is that of the flight of the screen, whatever its status; a list has the next by the clock', () => {
  const of = (family, side, rows, props, given) => onIt(piece(props), context(family, Object.assign({ rows: Object.assign({ departures: [], arrivals: [] }, { [side]: rows }) }, given)));
  const codes = (spec) => spec.places.map((place) => [place.code, place.isNext, place.done]);
  const landed = [['AC 1', 'Toronto (YYZ)', '4', '11:30', 'Landed'], ['AC 2', 'Montréal (YUL)', '4', '12:20', 'On time']];
  assert.deepEqual(codes(of('bids', 'arrivals', landed)), [['YYZ', true, false]], 'the bags that are coming');
  // in the air is on its way here, and gone from where it left
  const flying = [['AC 1', 'Toronto (YYZ)', '4', '12:30', 'En route'], ['AC 2', 'Montréal (YUL)', '4', '13:20', 'On time']];
  assert.deepEqual(codes(of('fids', 'arrivals', flying, { direction: 'arrivals' })), [['YYZ', true, false], ['YUL', false, false]]);
  assert.deepEqual(codes(of('fids', 'departures', flying)), [['YUL', true, false], ['YYZ', false, true]]);
  // a cancelled flight has no way, and not the way of the one after it
  const off = [['AC 1', 'Toronto (YYZ)', '4', '12:10', 'Cancelled'], ['AC 2', 'Halifax (YHZ)', '4', '16:50', 'On time']];
  assert.deepEqual(codes(of('gids', 'departures', off)), []);
  // past its time without a word of the airport: the next is the one to come
  const late = [['AC 1', 'Toronto (YYZ)', '4', '11:35', 'Scheduled', -25], ['AC 2', 'Montréal (YUL)', '4', '12:20', 'On time', 20]].map(([a, b, c, d, e, min]) => Object.assign([a, b, c, d, e], { facts: { code: /\((\w+)\)/.exec(b)[1], city: b.replace(/ \(.*/, ''), board: { _sortTs: NOON + min * 60000 } } }));
  assert.deepEqual(codes(of('fids', 'departures', late)), [['YUL', true, false], ['YYZ', false, false]]);
  // a place only the boards' longer table has: asked for, never another's way
  const far = [['BA 261', 'Islamabad (ISB)', '4', '12:20', 'On time'], ['BA 800', 'Oslo (OSL)', '4', '13:20', 'On time']];
  const before = of('fids', 'departures', far);
  assert.deepEqual([codes(before), before.far], [[['OSL', false, false]], true]);
  assert.deepEqual(codes(of('gids', 'departures', far)), []);
  const turn = Render.turnOf(piece(), context('fids')), places = {};
  vm.runInNewContext(read('fids-current/js/earth-places.js'), { window: places });
  globalThis.FIDS_EARTH_PLACES = places.FIDS_EARTH_PLACES;
  try {
    assert.notEqual(Render.turnOf(piece(), context('fids')), turn, 'drawn again once it is here');
    const after = of('fids', 'departures', far);
    assert.deepEqual([codes(after), after.far], [[['ISB', true, false], ['OSL', false, false]], false]);
    assert.equal(onIt(piece(), context('fids', { airport: { iata: 'ISB', timezone: 'Asia/Karachi' } })).here[0], 33.549);
    // nobody knows it: nothing on a TV, its name in the editor
    const lost = { airport: { iata: 'QQQ', timezone: 'UTC' } };
    assert.equal(drawn(piece(), context('fids', lost)), '');
    assert.match(drawn(piece(), context('fids', Object.assign({ editing: true, pieceNames: { 'earth-map': 'The Earth' } }, lost))), /The Earth/);
  } finally { delete globalThis.FIDS_EARTH_PLACES; }
});

test('words on it are never dark, and what it covers is not taken for said', () => {
  const gate = (rows, modules, canvas) => Render.canvasHTML(Object.assign(Schema.newDocument({ airport: Object.assign({ id: 'yqm' }, AIR), family: 'gids' }), { brand: { fontFamily: Schema.AIRPORT_LETTERS }, canvas: Object.assign({ width: 1920, height: 1080, background: '#0b2545' }, canvas), modules, scenes: [] }),
    context('gids', { rows: { departures: rows, arrivals: [] }, clock: { time: '12:00pm', time24: '12:00', date: '', minutes: 720 }, direction: 'ltr' }));
  const at = { x: 10, y: 20, w: 50, h: 50 }, condor = [['DE 1', 'Toronto (YYZ)', '4', '12:40', 'On time']];
  const city = (order, shows) => ({ id: 'city', type: 'flight-piece', enabled: true, order, layout: { x: 15, y: 30, w: 40, h: 20 }, props: { shows: shows || 'city', size: 4 } });
  const ink = (html) => /data-module-id="city"[\s\S]*?[^-]color:(#[0-9a-f]{6})/i.exec(html)[1].toLowerCase();
  const brand = { backgroundFrom: 'airline' };
  assert.equal(ink(gate(condor, [city(1)], brand)), '#0b2545', 'dark on the orange of the airline');
  assert.equal(ink(gate(condor, [Object.assign(piece({}, at), { order: 0 }), city(1)], brand)), '#ffffff', 'white on the Earth');
  // the yellow of Scoot, so pale that every word of its screen is dark
  const pale = [['TR 1', 'Toronto (YYZ)', '4', '12:40', 'On time']];
  assert.deepEqual([ink(gate(pale, [city(1)], brand)), ink(gate(pale, [Object.assign(piece({}, at), { order: 0 }), city(1)], brand))], ['#0b2545', '#ffffff']);
  // the Status under it says nothing: the band at the foot does
  const off = [['AC 1', 'Toronto (YYZ)', '4', '12:40', 'Cancelled']], band = (html) => /cm-always is-cancelled/.test(html);
  assert.equal(band(gate(off, [city(1, 'status')])), false, 'the Status says it');
  assert.equal(band(gate(off, [city(0, 'status'), Object.assign(piece({}, at), { order: 1 })])), true, 'the Earth covers it');
  assert.equal(band(gate(off, [city(0, 'status'), Object.assign(piece({ opacity: 40 }, at), { order: 1 })])), false, 'seen through it');
});

test('it is drawn again each minute, and not in between', () => {
  const turn = (ms) => Render.turnOf(piece(), context('fids', { nowMs: ms, flightNowMs: ms }));
  assert.equal(turn(NOON), turn(NOON + 29000));
  assert.notEqual(turn(NOON), turn(NOON + 30000));
});

test('its planet is the one of the boards, from our own address, and draws no floor here', () => {
  const tag = /var FIDS_BUILD_TAG = 'v(\d+)'/.exec(read('fids-current/js/fids-core.js'))[1];
  assert.match(PIECE, new RegExp("SRC = '/js/fids-earth\\.js\\?v=" + tag + "', PLACES = '/js/earth-places\\.js\\?v=" + tag + "'"));
  assert.ok(!/https?:\/\//.test(PIECE), 'no other address');
  assert.ok(PIECE.indexOf('FIDS_EARTH_PIECES = true') > 0 && PIECE.indexOf('FIDS_EARTH_PIECES = true') < PIECE.indexOf('bring(SRC'), 'told before the file is there');
  assert.ok(EARTH.indexOf('if (root.FIDS_EARTH_PIECES) return;') > 0);
  for (const page of ['studio/index.html', 'studio/player.html']) {
    const html = read('fids-current/' + page), at = (file) => html.indexOf('../js/' + file + '.js?v=' + tag);
    assert.ok(at('airport-coords') > 0 && at('studio-render') > 0 && at('studio-earth') > at('studio-render'), page);
    assert.equal(at('fids-earth'), -1, page + ' has the planet only when a screen has the piece');
  }
});

// ── A TV THAT STAYS ON ──────────────────────────────────────────────────────
// js/studio-earth.js with a planet maker that answers when the test says so,
// over just enough of a page: places (data-earth) and a clock.
function bench() {
  const hosts = [], later = [], asked = { planets: [], lights: [], names: [], gone: [] };
  let now = NOON;
  const canvas = () => ({ width: 0, height: 0, getContext: () => ({ drawImage() {}, measureText: () => ({ width: 300 }) }) });
  const host = (spec) => {
    const at = { 'data-earth': JSON.stringify(spec) }, kids = [];
    const one = { clientWidth: 960, firstChild: null, shown: null, classList: { add() {} }, getAttribute: (k) => at[k] === undefined ? null : at[k], setAttribute(k, v) { at[k] = String(v); }, say(more) { at['data-earth'] = JSON.stringify(Object.assign(JSON.parse(at['data-earth']), more)); },
      insertBefore(n) { n.getContext = () => ({ drawImage(cv) { one.shown = cv; }, measureText: () => ({ width: 300 }) }); kids.push(n); one.canvas = n; }, querySelector: (q) => q === 'canvas' ? one.canvas || null : one.svg || null, appendChild(n) { one.svg = n; } };
    hosts.push(one); return one;
  };
  const all = (q) => { const m = /^\[data-earth-key="(.*)"\]$/.exec(q); return hosts.filter((h) => m ? h.getAttribute('data-earth-key') === m[1] : q === '[data-earth]'); };
  const doc = { querySelectorAll: all, querySelector: (q) => all(q)[0] || null, createElement: canvas, head: { appendChild() { throw new Error('nothing more is loaded'); } } };
  const Earth = {
    viewSig: (v) => v.sig, chooseView: (here, pool) => ({ sig: pool.map((x) => x.code).join('') }), shapersOf: (kept, list) => ({ list }), letGo(e) { asked.gone.push(e); },
    planet(o, done) { const e = { Wk: 10, Hk: 10, cv: { of: o.view.sig, n: asked.planets.length } }; asked.planets.push({ o, e, done: (ok, patched) => { e.patched = !!patched; done(ok); } }); if (Earth.throws) throw new Error('no memory'); return e; },
    relight(e, at, done) { asked.lights.push({ e, at, done }); },
    names(o) { asked.names.push(o.list || null); return { svg: { cloneNode: () => ({ setAttribute() {}, remove() {} }) }, list: o.list || o.places.slice(0, o.cap) }; }
  };
  class Clock extends Date { static now() { return now; } }
  const window = { FidsEarth: Earth, devicePixelRatio: 1, FIDS_EARTH_PLACES: {} };
  vm.runInNewContext(PIECE, { window, document: doc, Date: Clock, getComputedStyle: () => ({ fontFamily: 'x' }), setTimeout: (f) => { later.push(f); return { f }; }, clearTimeout(id) { const i = id ? later.indexOf(id.f) : -1; if (i !== -1) later.splice(i, 1); }, console: { warn() {} } });
  const S = { W: 960, H: 540, ap: 'YQM', here: [46, -64], zone: 'America/Moncton', side: 'departures', one: true, day: '2027-01-01', month: 1, name: '', cap: 1, bare: false };
  const spec = (id, code, more) => Object.assign({ id, at: NOON, places: [{ code, n: code, tz: 'America/Toronto' }], times: { 'America/Toronto': '11:00am' } }, S, more);
  return { host, hosts, asked, Earth, spec, fill: () => window.StudioEarth.fill(doc), pass: (ms) => { now += ms; }, wait: () => later.splice(0).forEach((f) => f()) };
}

test('a planet that could not be made is asked for again, and holds up no other', () => {
  const b = bench(), one = b.host(b.spec('a', 'YUL')), two = b.host(b.spec('b', 'YYZ'));
  b.fill(); assert.equal(b.asked.planets.length, 2);
  b.asked.planets[0].done(false); b.asked.planets[1].done(true);
  assert.equal(two.shown.of, 'YYZ'); assert.equal(one.shown, null);
  b.pass(60000); b.fill(); assert.equal(b.asked.planets.length, 2, 'not every minute');
  // another view of the same place is asked for at once
  one.say({ places: [{ code: 'YHZ', n: 'Halifax', tz: '' }] }); b.fill(); assert.equal(b.asked.planets.length, 3);
  b.asked.planets[2].done(true); assert.equal(one.shown.of, 'YHZ');
  one.say({ places: [{ code: 'YUL', n: 'YUL', tz: '' }] }); b.pass(600000); b.fill(); b.wait();
  assert.equal(b.asked.planets.length, 4, 'and the first again, ten minutes later');
  b.asked.planets[3].done(true); assert.equal(one.shown.of, 'YUL');
});

test('a map with a square missing is made again after ten minutes, and stays on until the whole one is there', () => {
  const b = bench(), one = b.host(b.spec('a', 'YUL'));
  b.fill(); b.asked.planets[0].done(true, true);
  const first = one.shown; assert.ok(first);
  b.pass(60000); b.fill(); assert.equal(b.asked.planets.length, 1);
  b.pass(600000); b.fill(); b.fill(); assert.equal(b.asked.planets.length, 2, 'once'); assert.equal(one.shown, first);
  b.asked.planets[1].done(true, true); assert.equal(one.shown, first, 'still not whole'); assert.equal(b.asked.gone.length, 1);
  b.fill(); assert.equal(b.asked.planets.length, 2);
  b.pass(600001); b.fill(); b.asked.planets[2].done(true);
  assert.equal(one.shown, b.asked.planets[2].e.cv); assert.equal(b.asked.gone.length, 2);
  b.pass(900000); b.fill(); assert.equal(b.asked.planets.length, 3, 'and then no more');
});

test('its light goes on with the clock: not to and fro, and also while its own view cannot be had', () => {
  const b = bench(), one = b.host(b.spec('a', 'YUL')), same = b.host(b.spec('a', 'YUL', { at: NOON + 86400000 }));
  b.fill(); b.asked.planets[0].done(true);
  for (let i = 0; i < 9 && b.asked.lights.length > i; i++) b.asked.lights[i].done(true);
  assert.deepEqual(b.asked.lights.map((x) => x.at), [NOON + 86400000], 'two looks of one screen: the newest minute, once');
  // one that fails is tried at the next minute
  one.say({ at: NOON + 86460000 }); b.fill(); b.asked.lights[1].done(false); assert.equal(b.asked.lights.length, 2);
  b.fill(); assert.equal(b.asked.lights.length, 3); b.asked.lights[2].done(true);
  // the next flight goes somewhere else, and that view cannot be had
  b.hosts.pop(); one.say({ places: [{ code: 'YYZ', n: 'Toronto', tz: '' }], at: NOON + 86520000 });
  b.fill(); b.wait(); b.asked.planets[1].done(false);
  const night = NOON + 90000000; one.say({ at: night }); b.fill();
  assert.equal(one.shown.of, 'YUL'); b.asked.lights.forEach((x) => x.done(true)); b.fill();
  assert.equal(b.asked.lights.at(-1).at, night, 'the one that stands in goes on into the night');
});

test('copies of one screen each get their own planet', () => {
  // the first is there; then the small pictures of the same part come beside it
  const b = bench(), first = b.host(b.spec('same', 'YUL', { H: 400 }));
  b.fill(); b.asked.planets[0].done(true);
  const pictures = [first, b.host(b.spec('same', 'YUL', { H: 300 })), b.host(b.spec('same', 'YUL', { H: 250 }))];
  b.fill(); b.wait();
  assert.deepEqual(b.asked.planets.map((x) => x.o.H).sort(), [250, 300, 400], 'none is held up by the other');
  b.asked.planets.slice(1).forEach((x) => x.done(true));
  pictures.forEach((h, i) => assert.equal(b.asked.planets.find((x) => x.e.cv === h.shown).o.H, [400, 300, 250][i]));
});

test('which places are named is chosen once, not at each turn of the language or each minute', () => {
  const b = bench(), one = b.host(b.spec('a', 'YUL'));
  b.fill(); b.asked.planets[0].done(true); b.fill();
  const fr = { places: [{ code: 'YUL', n: 'Mont-Tremblant', tz: '' }], times: { 'America/Toronto': '11:00' } }, en = { places: [{ code: 'YUL', n: 'YUL', tz: 'America/Toronto' }], times: { 'America/Toronto': '11:00am' } };
  for (let i = 0; i < 6; i++) { one.say(i % 2 ? en : fr); b.fill(); }
  assert.equal(b.asked.names.length, 2, 'once a language'); assert.deepEqual(b.asked.names, [null, null]);
  one.say({ times: { 'America/Toronto': '11:01am' } }); b.fill();
  assert.equal(b.asked.names.length, 3); assert.ok(b.asked.names[2], 'the next minute: drawn again, with the places chosen before');
});

test('until the flights are in, it is its ground and no view without them', () => {
  const host = (props, more) => Render.canvasHTML({ id: 'd', airportId: 'yqm', family: 'gids', canvas: { width: 1920, height: 1080, background: '#0b2545' }, modules: [Object.assign(piece(props), { enabled: true })], scenes: [] }, context('gids', more));
  const waits = host({}, { rowsPending: true }); assert.match(waits, /class="fx-earth"/); assert.doesNotMatch(waits, /data-earth/);
  assert.match(host({}), /data-earth=/); assert.match(host({ route: 'none' }, { rowsPending: true }), /data-earth=/);
});

test('by hand: added, turned to one flight, whole behind the list, and on a TV', { timeout: 240000 }, async (t) => {
  const s = await open(t, { width: 1500, height: 950 });
  if (!s) return;
  const p = s.studio, globeOf = (d) => d.modules.find((m) => m.type === 'earth-map');
  // what a planet shows: how many of its dots are not the empty ground, and its names
  const seen = (root) => `(function(h){if(!h||!h.classList.contains('is-drawn'))return null;var c=h.querySelector('canvas'),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data,n=0,all=0;
    for(var i=0;i<d.length;i+=4*97){all++;if(d[i]+d[i+1]+d[i+2]>70)n++;}
    return {land:n/all,names:[].map.call(h.querySelectorAll('svg text'),function(x){return x.textContent;}).join(' | '),svg:h.querySelectorAll('svg').length,wide:c.width,over:h.getBoundingClientRect().width};})(document.querySelector('${root} .fx-earth'))`;
  await p.goto('/studio/?ap=YQM'); await p.start();
  // (v24335: the first page shows templates with the planet; a screen without it, opened by itself, does not load it)
  await p.click('[data-template="flight-list"]'); await p.editor(); await p.click('#easyPanel [data-easy-add="box"]'); const bare = await p.saved();
  await p.goto('/studio/?ap=YQM&design=' + bare.id); await p.editor(); await p.until('its rows', `document.querySelectorAll('#studioCanvas .fx-row').length>0`);
  assert.equal(await p.js(`!!window.FidsEarth`), false, 'a screen without it never loads the planet');
  await p.goto('/studio/?ap=YQM'); await p.start(); await p.click('[data-template="flight-list"]'); await p.editor();
  await p.click('#easyPanel [data-easy-add="earth-map"]');
  await p.until('the planet', `!!document.querySelector('#studioCanvas .fx-earth.is-drawn svg')`, 40000);
  const first = await p.js(seen('#studioCanvas'));
  assert.ok(first.land > 0.1, 'land is on it: ' + first.land);
  assert.match(first.names, /Montréal/); assert.match(first.names, /Toronto/);
  assert.equal(first.svg, 1);
  assert.equal(await p.js(`!!document.querySelector('#ocFloor')`), false, 'no floor of a board behind the Studio');
  // one flight: its way alone, and our own city by name
  await p.click('#easyPanel [data-choice="route"][data-value="one"]');
  await p.until('our own name', `/Moncton/.test((document.querySelector('#studioCanvas .fx-earth svg')||{}).textContent||'')`, 40000);
  assert.equal(globeOf(await p.doc((d) => globeOf(d).props.route === 'one')).props.route, 'one');
  await p.click('#easyPanel [data-choice="route"][data-value="list"]');
  await p.doc((d) => globeOf(d).props.route === undefined);
  // whole: behind the list, without the names the rows would cut
  await p.click('#easyPanel [data-choice="size"][data-value="whole"]');
  const whole = await p.doc((d) => globeOf(d).layout.w > 99), chosen = (value) => `document.querySelector('#easyPanel [data-choice="route"][data-value="${value}"]').getAttribute('aria-pressed')==='true'`;
  assert.equal(globeOf(whole).props.route, undefined, 'nothing is written for it');
  await p.until('the planet alone', `!document.querySelector('#studioCanvas .fx-earth svg')&&${chosen('none')}`, 40000);
  await p.click('#easyPanel [data-choice="size"][data-value="medium"]');
  await p.until('its flights again', `/Montréal/.test((document.querySelector('#studioCanvas .fx-earth svg')||{}).textContent||'')&&${chosen('list')}`, 40000);
  // what staff choose stays, whatever its size
  await p.click('#easyPanel [data-choice="route"][data-value="none"]');
  await p.click('#easyPanel [data-choice="size"][data-value="small"]');
  assert.equal(globeOf(await p.doc((d) => globeOf(d).layout.w < 40)).props.route, 'none');
  await p.click('#easyPanel [data-choice="route"][data-value="list"]');
  await p.click('#easyPanel [data-choice="size"][data-value="whole"]');
  await p.doc((d) => globeOf(d).layout.w > 99 && globeOf(d).props.route === undefined);
  await p.saved();
  await p.click('#easyPutOn');
  await p.until('the window of the TVs', `document.querySelector('#easyDialog').open&&!!document.querySelector('[data-tv-code]')`);
  await p.click('[data-tv-code]', 'Departures hall'); await p.click('#easyDialog .easy-go', 'Put it on Departures hall'); await p.title('Done');
  const wall = await s.tv('HALL22', '12:00:00');
  await wall.until('the planet on the TV', `location.pathname==='/studio/player.html'&&!!document.querySelector('#playerFrame .fx-earth.is-drawn')`, 60000);
  const tv = await wall.js(seen('#playerFrame'));
  assert.ok(tv.land > 0.1, 'land on the TV: ' + tv.land);
  assert.deepEqual([tv.names, tv.svg], ['', 0], 'the planet alone, no ring at the airport');
  assert.ok(tv.over > 1900, 'over the whole screen');
  // at noon the snow is no brighter than white words can be read on: 3 to 1
  const bright = await wall.js(`(function(c){var d=c.getContext('2d').getImageData(0,c.height*.3|0,c.width,c.height*.7|0).data,most=0,lin=function(v){v/=255;return v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4);};for(var i=0;i<d.length;i+=4*13)most=Math.max(most,.2126*lin(d[i])+.7152*lin(d[i+1])+.0722*lin(d[i+2]));return most;})(document.querySelector('#playerFrame .fx-earth canvas'))`);
  assert.ok(1.05 / (bright + 0.05) > 3, 'the brightest of it: ' + bright);
  // the rows stand over it
  assert.equal(await wall.js(`(function(r){var b=r.getBoundingClientRect(),e=document.elementsFromPoint(b.left+b.width/2,b.top+b.height/2);return e.indexOf(r)!==-1&&(e.findIndex(function(x){return x.closest('.fx-earth');})===-1||e.findIndex(function(x){return x.closest('.fx-earth');})>e.indexOf(r));})(document.querySelector('#playerFrame [data-module-type="flight-table"]'))`), true);
  // no memory for one planet: that one is refused, and nothing stops: the next
  // is made, and one that could not be lit is lit when it is asked again
  const made = await wall.js(`(async function(){var E=window.FidsEarth,C=CanvasRenderingContext2D.prototype,was=C.createImageData,o={view:E.chooseView([46.1,-64.7],[{code:'YUL',n:'x',lat:45.5,lon:-73.7}],400,240),W:400,H:240,K:.5,month:1,at:Date.now()};
    var make=function(){return new Promise(function(y){var e=E.planet(o,function(ok){y([ok,e]);});});},light=function(e,at){return new Promise(function(y){E.relight(e,at,y);});},no=function(){C.createImageData=function(){throw new RangeError('no memory');};},yes=function(){C.createImageData=was;};
    no();var a=await make();yes();var b=await make(),pixel=function(){return b[1].cv.getContext('2d').getImageData(100,80,1,1).data.join();},day=pixel();no();var c=await light(b[1],o.at+43200000);yes();var still=pixel(),d=await light(b[1],o.at+43200000);return {out:[a[0],b[0],c,d],still:day===still,lit:pixel()!==day};})()`);
  assert.deepEqual(made, { out: [false, true, false, true], still: true, lit: true });
  // on a gate with a photo all over it, the Earth is in front of the photo and
  // behind the rest
  await p.js(`(function(d){if(d.open)d.close();})(document.querySelector('#easyDialog'))`);
  await p.goto('/studio/?ap=YQM'); await p.start();
  await p.click('[data-template="gate-one"]'); await p.editor();
  await p.click('#easyPanel [data-easy-add="earth-map"]');
  await p.click('#easyPanel [data-choice="size"][data-value="whole"]');
  const gate = await p.doc((d) => globeOf(d) && globeOf(d).layout.w > 99), line = gate.modules.slice().sort((a, b) => a.order - b.order);
  assert.deepEqual(line.slice(0, 2).map((m) => m.type), ['city-photo', 'earth-map']);
  // a list turned to arrivals turns the Earth that showed its flights; one
  // added beside arrivals shows arrivals
  await p.goto('/studio/?ap=YQM'); await p.start();
  await p.click('[data-template="flight-list"]'); await p.editor();
  await p.click('#easyPanel [data-easy-add="earth-map"]');
  await p.doc((d) => globeOf(d));
  await p.click('#easyPanel [data-easy="delete"]');
  await p.js(`document.querySelector('#studioCanvas .canvas-module[data-module-id="list-flights"]').getBoundingClientRect().width`);
  await p.click('#studioCanvas .canvas-module[data-module-id="list-flights"]');
  await p.click('#easyPanel [data-choice="direction"][data-value="arrivals"]');
  await p.click('#easyPanel [data-easy="up"]');
  await p.click('#easyPanel [data-easy-add="earth-map"]');
  assert.equal(globeOf(await p.doc((d) => globeOf(d))).props.direction, 'arrivals');
  assert.deepEqual(s.errors, []);
});
