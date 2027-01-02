// ═══════════════════════════════════════════════════════════════════════════
// A LINE ROUND A PART, ITS CORNERS, HOW A PICTURE SHOWS, THIN LINES, AND THE
// EDGE OF THE SCREEN (v24325): props.frame, focus, shade and showAll, and the
// focus and shade of the background, in js/studio-schema.js (frameOf, shadeOf,
// leastSide), js/studio-render.js (lineOn, placeIn, darker), js/studio.js
// (frameLines, keepFrame, thicken, pointerLayout) and workers/fids-proxy.js
// (studioFrame, STUDIO_SEEN, studioLayout).
//
//   the rules    the page and the server know the same
//   on a TV      a line takes no room; a design without one is drawn as before
//   by hand      all of it is done in a browser, and it is so on a TV
//
// Nothing leaves this process. The last ones are skipped with no Chrome.
// ═══════════════════════════════════════════════════════════════════════════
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
const STUDIO = read('fids-current/js/studio.js');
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
const PHOTO = '/logos/cities/YOW.jpg', NOON = Date.UTC(2026, 5, 10, 16, 0);

// the rules of the server as they stand in its source
const server = (() => {
  const from = WORKER.indexOf('const STUDIO_GATE_FACTS ='), end = '__name(studioLayout, "studioLayout");', to = WORKER.indexOf(end);
  assert.ok(from > 0 && to > from, 'the worker has the rules');
  const line = (name) => new RegExp('\\n(?:const|var) ' + name + ' = [^\\n]+').exec(WORKER)[0];
  return vm.runInNewContext('(function(){function __name(f){return f;}' + line('R2_PUBLIC_BASE') + line('STUDIO_COUNTERS_MAX') + line('STUDIO_WORD_PROPS').replace(/[^]*/, '') + '\nvar STUDIO_WORD_PROPS={text:["text"],advertisement:["headline","body"]};function studioWords(v){return v;}\n' +
    WORKER.slice(from, to) + 'return {STUDIO_FRAME:STUDIO_FRAME,STUDIO_SEEN:STUDIO_SEEN,studioProps:studioProps,studioLayout:studioLayout};})()');
})();
const kept = (type, props, family) => { try { return plain(server.studioProps(props, type, 'Module 1', family || 'gids')); } catch (e) { return e.message; } };

const context = (more) => Object.assign({ family: 'gids', airport: AIR, language: 'en', languages: ['en'], direction: 'ltr', strictWords: true, nowMs: NOON, flightNowMs: NOON, screenShape: { width: 1920, height: 1080 },
  rows: { departures: [['AC 8821', 'Toronto (YYZ)', '4', '2:00 PM', 'On time']], arrivals: [] }, clock: { time: '1:00pm', time24: '13:00', date: '', minutes: 780 } }, more);
const part = (type, props, more) => Object.assign({ id: 'p-' + type, type, enabled: true, order: 1, props: props || {}, layout: { x: 5, y: 5, w: 40, h: 40 } }, more);
const drawn = (type, props, more) => Render.moduleHTML(part(type, props), context(more));
const LINE = { line: 0.5, colour: '#f9c20b' };
const OF_ALL = [['text', { text: { en: 'Hello' } }], ['clock', {}], ['flight-piece', { shows: 'city' }], ['flight-piece', { shows: 'logo' }], ['logo', { src: '/logos/brand/orion-connected-color.svg' }], ['box', { fill: '#d64545' }], ['image', { src: PHOTO }], ['advertisement', { images: [PHOTO] }], ['flight-table', {}]];

// ═══ THE RULES ════════════════════════════════════════════════════════════

test('the page and the server know the same lines, corners and sizes', () => {
  assert.deepEqual(plain(server.STUDIO_FRAME), plain(Schema.FRAME));
  const values = ['none', null, '', {}, LINE, { line: 0 }, { line: 9 }, { line: -1 }, { line: 0.123456 }, { line: 0.15, colour: '#FFFFFF' }, { round: 2 }, { round: 0 }, { round: 400 }, { line: 0.5, round: 3, more: 1 }, { colour: '#0b2545' }];
  const refused = ['yes', 7, [], { line: '0.5' }, { line: 0.5, colour: 'red' }, { line: 0.5, colour: '#fff' }, { round: 'very' }, { line: NaN }];
  for (const type of ['text', 'clock', 'flight-piece', 'box', 'image', 'advertisement', 'flight-table', 'logo', 'city-photo', 'earth-map']) {
    for (const value of values) {
      const said = kept(type, { frame: value }); assert.equal(typeof said, 'object', type + ' ' + JSON.stringify(value) + ' ' + said);
      assert.deepEqual(plain(Schema.frameOf(type, said)), plain(Schema.frameOf(type, { frame: value })), type + ' ' + JSON.stringify(value));
      if (value === 'none') assert.equal(said.frame, 'none', 'a look can take it off');
    }
    // (corners that this kind of part does not have here are left out, and not refused)
    for (const value of refused) if (!('round' in Object(value)) || Schema.FRAME.rounded.indexOf(type) === -1) assert.equal(typeof kept(type, { frame: value }), 'string', type + ' ' + JSON.stringify(value));
  }
  assert.equal(Schema.frameOf('box', { frame: { round: 2 } }), null, 'a box has its corners in radius');
});

test('which part of a picture shows, how dark it is and an advert shown whole: kept where they are drawn, and nowhere else', () => {
  const all = { focus: 'ne', shade: 50, showAll: true };
  for (const type of ['image', 'advertisement', 'city-photo', 'earth-map', 'box', 'text', 'clock', 'logo', 'flight-table']) {
    const said = kept(type, all); assert.equal(typeof said, 'object', said);
    for (const key of Object.keys(all)) assert.equal(said[key], server.STUDIO_SEEN[key].includes(type) ? all[key] : undefined, type + ' ' + key);
  }
  assert.equal(kept('image', { shade: 400 }).shade, 90); assert.equal(Schema.shadeOf(400), 90); assert.equal(Schema.shadeOf('50'), 0); assert.equal(Schema.shadeOf(-3), 0);
  for (const bad of [{ focus: 'middle' }, { shade: '50' }]) assert.equal(typeof kept('image', bad), 'string', JSON.stringify(bad)); assert.equal(typeof kept('advertisement', { showAll: 'yes' }), 'string');
});

test('a Colour box can be as thin as a line and words, a fact and a clock as low as one line of a list, in the design and in its looks; every other part is as it was', () => {
  const thin = { x: 99.8, y: 50, w: 0.15, h: 0.15 }, least = { box: 0.15, text: 1.5, 'flight-piece': 1.5, clock: 1.5, image: 4 };
  for (const type of Object.keys(least)) {
    const made = Schema.normalizeDocument({ id: 'd', family: 'gids', airport: AIR, modules: [part(type, {}, { layout: thin })], scenes: [{ id: 'default', overrides: {} }, { id: 'night', label: 'Night', overrides: { ['p-' + type]: { layout: thin } } }] });
    const here = made.modules[0].layout, look = made.scenes.find((s) => s.id === 'night').overrides['p-' + type].layout, there = plain(server.studioLayout(thin, type));
    for (const at of [here, look, there]) { assert.ok(at.w <= Math.max(least[type], 0.2) + 1e-9 && at.h === least[type], type + ' ' + JSON.stringify(at)); assert.ok(at.x + at.w <= 100.0001, type); }
  }
  assert.equal(server.studioLayout({ x: 98, y: 98, w: 1, h: 1 }).x, 96, 'as ever for what has no kind');
});

// ═══ ON A TV ══════════════════════════════════════════════════════════════

test('a design with none of it is drawn letter for letter as before', () => {
  // (the boards in loose pieces have lines round their cards)
  for (const template of Templates.LIST.filter((one) => !/-board$/.test(one.id))) for (const screen of template.screens) for (const shape of ['wide', 'tall']) for (const made of Templates.make(screen, shape, () => ({ en: 'Hello' }), 'AC').modules) assert.doesNotMatch(Render.moduleHTML(made, context()), /cm-line|fx-shade/, made.id);
  for (const [type, props] of OF_ALL) {
    const html = drawn(type, props); assert.doesNotMatch(html, /cm-line|fx-shade|is-thin/, type);
    for (const none of ['none', null, {}, { line: 0 }, 'yes']) assert.equal(drawn(type, Object.assign({}, props, { frame: none })), html, type + ' ' + JSON.stringify(none));
    for (const none of [{ focus: 'c' }, { focus: 'middle' }, { shade: 0 }, { showAll: false }]) assert.equal(drawn(type, Object.assign({}, props, none)), html, type + ' ' + JSON.stringify(none));
  }
  const back = (canvas) => Render.canvasHTML(Object.assign(Schema.newDocument({ airport: AIR, family: 'fids', fromEmpty: true, name: 'New', id: 'd' }), { canvas: Object.assign({ width: 1920, height: 1080, safeArea: true, backgroundImage: PHOTO }, canvas) }), context({ family: 'fids' }));
  assert.match(back({}), /background-image:url\(&quot;\/logos\/cities\/YOW\.jpg&quot;\);background-position:center;/);
  assert.match(back({ backgroundShade: 50, backgroundFocus: 'n' }), /background-image:linear-gradient\(rgba\(6,16,31,0\.5\),rgba\(6,16,31,0\.5\)\),url\(&quot;\/logos\/cities\/YOW\.jpg&quot;\);background-position:50% 0;/);
});

test('a line round any part, in its colour, over it and with its corners; round all of a picture over several TVs; and never round nothing', () => {
  for (const [type, props] of OF_ALL) {
    const html = drawn(type, Object.assign({}, props, { frame: LINE })), bare = drawn(type, props);
    assert.equal((html.match(/<i class="cm-line" style="border:0\.5cqw solid #f9c20b"><\/i><\/div>$/) || []).length, 1, type + ' ' + html.slice(-200));
    // a picture, a box and a list are as they were under it; words and logos have room inside it
    const over = ['box', 'image', 'city-photo', 'earth-map', 'advertisement', 'flight-table', 'claim-table'].includes(type), room = /padding:0\.(?:6|7)\d*cqw 1\.2cqw;/;
    assert.equal(html.replace(/<i class="cm-line"[^>]*><\/i>/, '').replace(room, '').replace('border-radius:0cqw;', ''), bare, type); assert.equal(room.test(html), !over, type);
  }
  // never so thick that words are hidden, however low their part is; a box can be all line, but a thin one has none
  const thick = (type, props, layout) => Number((/cm-line" style="border:([\d.]+)cqw/.exec(Render.moduleHTML(part(type, Object.assign({ frame: { line: 4 } }, props), { layout: Object.assign({ x: 5, y: 5 }, layout) }), context())) || [0, 0])[1]);
  const say = { shows: 'status', surface: 'solid' };
  assert.deepEqual([thick('flight-piece', say, { w: 20, h: 9 }), thick('flight-piece', say, { w: 60, h: 4 }), thick('text', { text: { en: 'Hello' } }, { w: 5, h: 60 })], [0.61, 0.27, 0.6]);
  assert.deepEqual([thick('box', {}, { w: 40, h: 40 }), thick('box', {}, { w: 40, h: 4 }), thick('box', {}, { w: 40, h: 0.5 }), thick('box', {}, { w: 0.5, h: 40 })], [4, 0.56, 0, 0]);
  // corners: of their own, or those of a box and a picture
  assert.match(drawn('text', { text: { en: 'Hello' }, surface: 'solid', frame: { round: 2 } }), /^<div class="canvas-module mod-surface-solid"[^>]*;border-radius:2cqw;">/);
  // (words on nothing have none to see, and are not cut by them: the line was taken off again)
  assert.equal(drawn('text', { text: { en: 'Hello' }, frame: { round: 2 } }), drawn('text', { text: { en: 'Hello' } })); assert.match(drawn('image', { src: PHOTO, radius: 2, frame: LINE }), /^<div [^>]*border-radius:2cqw;/);
  // (the line of a logo with white behind it is on that white, and the logo has room inside it)
  assert.match(drawn('logo', { src: PHOTO, plate: 'white', frame: LINE }), /^<div class="canvas-module" [^>]*--plate-room:0\.75cqw;">/); assert.match(read('fids-current/css/studio-modules.css'), /\.has-plate\{padding:max\(var\(--plate-room,0px\),/);
  // the white behind a logo takes the corners too
  assert.match(drawn('logo', { src: PHOTO, plate: 'white', frame: { round: 0 } }), /^<div [^>]*border-radius:0cqw;--plate-corner:0cqw;">/); assert.match(read('fids-current/css/studio-modules.css'), /\.has-plate\{[^}]*border-radius:var\(--plate-corner,/);
  assert.match(drawn('box', { radius: 3, frame: LINE }), /^<div [^>]*border-radius:3cqw;">.*cm-line/); assert.doesNotMatch(drawn('box', { radius: 3 }), /^<div [^>]*border-radius/);
  // (slanted, its line goes along the sides where the place of the box cuts it)
  assert.match(drawn('box', { skew: 10, frame: LINE }), /cm-line" style="[^"]*transform:skewX\(10deg\)"><i style="border-color:#f9c20b;border-width:0\.5cqw;inset:-0\.5cqw;transform:skewX\(-10deg\)"><\/i><\/i>/);
  // one picture over two TVs: this one has the right half of it
  const wall = drawn('image', { src: PHOTO, spread: true, radius: 3, focus: 'e', frame: LINE }, { part: { at: 2, of: 2 } });
  assert.match(wall, /cm-line" style="[^"]*;left:-100%;width:200%[^"]*;border-radius:3cqw"/); assert.match(wall, /^<div [^>]*border-radius:0;clip-path:inset\(0 0% 0 -100% round 3cqw\);">/); assert.doesNotMatch(wall, /object-position/); assert.doesNotMatch(wall, /fx-image" style="[^"]*border-radius/, 'no corners where two TVs meet');
  assert.match(drawn('image', { src: PHOTO, spread: true, radius: 3 }, { part: { at: 1, of: 3 } }), /clip-path:inset\(0 -200% 0 0% round 3cqw\)/);
  // a piece of a flight that says nothing, a picture that is not there
  assert.doesNotMatch(drawn('flight-piece', { shows: 'city', frame: LINE }, { rows: { departures: [], arrivals: [] } }), /cm-line/); assert.doesNotMatch(drawn('image', { frame: LINE }), /cm-line/); assert.doesNotMatch(drawn('advertisement', { quiet: true, frame: LINE }), /cm-line/);
  // nothing of the design gets into the page as it is
  assert.doesNotMatch(drawn('text', { text: { en: 'Hello' }, frame: { line: '1"><script>', colour: '"><script>' } }), /<script/);
});

test('a picture shows the part staff chose, as dark as they want; an advert can be shown whole', () => {
  assert.match(drawn('image', { src: PHOTO, fit: 'cover', focus: 'ne', shade: 50 }), /object-fit:cover;object-position:100% 0"><i class="fx-shade" style="background:rgba\(6,16,31,0\.5\)"><\/i>/);
  // (whole, there is nothing to choose, and round it nothing is made darker)
  assert.doesNotMatch(drawn('image', { src: PHOTO, focus: 'ne', shade: 50 }), /object-position|fx-shade/);
  assert.match(drawn('city-photo', { here: true, shade: 70 }), /<i class="fx-shade" style="background:rgba\(6,16,31,0\.7\)">/);
  assert.match(drawn('advertisement', { images: [PHOTO], showAll: true }), /object-fit:contain"/); assert.match(drawn('advertisement', { images: [PHOTO], focus: 's' }), /object-fit:cover;object-position:50% 100%"/);
  assert.match(drawn('advertisement', { images: [PHOTO], showAll: true, spread: true }, { part: { at: 1, of: 2 } }), /object-fit:cover;position:absolute/, 'over several TVs it fills them');
});

// ═══ BY HAND ══════════════════════════════════════════════════════════════

const on = (id) => `#studioCanvas .canvas-module[data-module-id="${id}"]`;
async function gate(s) {
  const p = s.studio;
  await p.goto('/studio/?ap=YQM'); await p.start(); await p.click('[data-template="gate-one"]'); await p.editor();
  const all = () => p.doc(() => true);
  return { p, all,
    up: () => p.js(`(function(){var u=document.querySelector('#easyPanel [data-easy="up"],#easyPanel [data-together="up"]');if(u)u.click();})()`),
    fold: (name) => p.js(`document.querySelector('#easyPanel details[data-fold="${name}"]').open=true`),
    choose: (name, value) => p.click(`#easyPanel [data-choice="${name}"][data-value="${value}"]`),
    chosen: (name) => p.js(`(document.querySelector('#easyPanel [data-choice="${name}"][aria-pressed="true"]')||{dataset:{}}).dataset.value`),
    line: async (id) => { await p.js(`(function(){var u=document.querySelector('#easyPanel [data-easy="up"],#easyPanel [data-together="up"]');if(u)u.click();document.querySelector('#easyPanel details[data-fold="all"]').open=true;})()`); await p.click(`#easyPanel [data-line="${id}"]`); },
    at: async (id) => (await all()).modules.find((m) => m.id === id),
    rest: () => p.js('new Promise(function(go){setTimeout(go,500)})'),
    toast: () => p.js(`document.querySelector('#studioToast').innerText`),
    seen: (id) => p.js(`(function(){var n=document.querySelector('${on(id)}>.cm-line');if(!n)return null;var c=getComputedStyle(n),r=n.getBoundingClientRect(),m=n.parentNode.getBoundingClientRect(),w=document.querySelector('#studioCanvas').getBoundingClientRect().width;return {line:Math.round(parseFloat(c.borderTopWidth)/w*1000)/10,colour:c.borderTopColor,round:Math.round(parseFloat(c.borderTopLeftRadius)/w*1000)/10,same:Math.abs(r.width-m.width)+Math.abs(r.height-m.height)<1};})()`) };
}

test('in a low part the line gives way and not the words; and it stands clear of the name of who took a photo', () => {
  const html = (type, props, layout, more) => Render.moduleHTML(Object.assign(part(type, props), { layout: Object.assign({ x: 5, y: 5, w: 40, h: 40 }, layout) }), context(more));
  const thick = (its) => Number((/cm-line" style="border:([\d.]+)cqw/.exec(its) || [])[1] || 0), room = (its) => (/;padding:([^;"]+)/.exec(its.slice(0, its.indexOf('>'))) || [])[1] || '', letters = (its) => Math.max(...[...its.matchAll(/font-size:([\d.]+)cqw/g)].map((m) => Number(m[1])));
  const FACTS = [['AC 8821', 'Toronto (YYZ)', '4', '2:00 PM', 'On time']], sun = { temperature: 21, unit: 'C', condition: 'Cloudy' };
  // a card, as low as the number in it is only just read: two pixels of a line, and the number nearly as large
  const card = (shows, h, frame) => html('flight-piece', Object.assign({ shows, fitBox: true }, frame ? { frame } : {}), { w: 27, h }, { destinationWeather: sun, weather: sun });
  const low = card('weather', 7, LINE); assert.equal(thick(low), 0.1); assert.match(room(low), /^0\.1cqw /); assert.ok(Number(/max-height:([\d.]+)cqw/.exec(low)[1]) > 0.75, low); assert.equal(thick(card('weather', 30, LINE)), 0.5); assert.equal(thick(card('time', 30, LINE)), 0.5);
  assert.ok(thick(card('time', 4, LINE)) >= 0.1 && thick(card('time', 4, LINE)) < 0.28); assert.ok(thick(card('status', 4, LINE)) >= 0.25, 'a Status has no small words that need the room');
  const when = { utc: '2026-06-10 17:00Z', local: '2026-06-10 14:00-03:00' }, leaving = [{ number: 'AC 8821', status: 'Expected', airline: { iata: 'AC', name: 'Air Canada' }, aircraft: { model: 'E75' }, departure: { gate: '4', airline: { iata: 'AC', name: 'Air Canada' }, scheduledTime: when }, arrival: { airport: { name: 'Toronto', iata: 'YYZ' } } }].map((flight) => Data.normalizeOperationalFlight(flight, 'departures'));
  const FULL = { departures: leaving.map((one) => Data.withFacts([one.flight, 'Toronto (YYZ)', '4', one.time, one.status], one, [], Data.boardList(leaving))), arrivals: [] };
  // what the parts of a gate say has the height that its smallest letters need
  const steps = { shows: 'steps', frame: LINE }; for (const shows of ['steps', 'todo', 'aircraft']) { const its = html('flight-piece', Object.assign({}, steps, { shows }), { w: 40, h: 7 }, { rows: FULL }); assert.ok(thick(its) >= 0.1 && parseFloat(room(its)) * 2 <= 7 * 1080 / 1920 - 3.2 + 0.02, shows + ' ' + room(its)); }
  assert.equal(thick(html('flight-piece', steps, { w: 40, h: 40 }, { rows: FULL })), 0.5);
  // the cards of the steps of check-in have room of their own: the line lies on their edge
  for (const family of ['fids', 'checkin']) assert.equal(room(html('checkin-steps', { frame: LINE }, {}, { family })), '', family);
  // the later flights are words: they stand inside it, and corners without a line or a ground would only cut them
  const later = (frame) => html('flight-table', { later: true, frame }, {}, { rows: { departures: FACTS.concat([['WS 1', 'Calgary (YYC)', '4', '4:00 PM', 'On time']]), arrivals: [] } });
  assert.match(room(later(LINE)), /^0\.\d+cqw 1\.2cqw$/); assert.doesNotMatch(later({ round: 2 }), /border-radius:2cqw/); assert.match(later(Object.assign({ round: 2 }, LINE)), /border-radius:2cqw/);
  // (the list of a hall fills its place, as before)
  assert.equal(room(html('flight-table', { frame: LINE }, {}, { family: 'fids' })), '');
  // a clock inside a line is as large as there is room for, its date with it; and as it was without one, or with room enough
  const clock = (frame, layout) => html('clock', Object.assign({ size: 3.2 }, frame ? { frame } : {}), layout, { clock: { time: '1:00pm', time24: '13:00', date: 'Saturday, January 2', minutes: 780 } });
  const small = clock(LINE, { w: 20, h: 9 }), day = Number(/<small style="font-size:([\d.]+)cqw/.exec(small)[1]); assert.ok(letters(small) < 3 && letters(small) > 1.5 && day < 1.1 && day > 0.6, small); assert.ok(letters(small) + 1.35 * day <= 9 * 0.5625 - 2 * parseFloat(room(small)) + 0.01);
  for (const its of [clock(null, { w: 20, h: 9 }), clock(null, { w: 20, h: 6 }), clock(LINE, { w: 30, h: 20 })]) assert.match(its, /<b data-fit style="font-size:3\.2cqw">1:00pm<\/b><small>Saturday/);
  // a photo with a name to credit: under words it keeps the line it has, and elsewhere it stands clear of the corner and of a slant
  const NAMED = '/logos/cities/YDF.jpg'; assert.ok(/fx-photo-credit/.test(html('image', { src: NAMED, fit: 'cover' })), 'this one has a name to credit');
  const words = html('text', { text: { en: 'Hello' }, behind: { picture: NAMED, shade: 60 }, frame: LINE }); assert.match(room(words), /^0\.\d+cqw 1\.2cqw calc\(0\.\d+cqw \+ 30 \* var\(--dp\)\)$/);
  assert.match(html('image', { src: NAMED, fit: 'cover', radius: 2, frame: LINE }), /--credit-in:1\.1cqw/); assert.match(html('box', { behind: { picture: NAMED }, radius: 2, skew: -35, frame: LINE }), /--credit-in:1\.1cqw;--credit-lean:7\.88cqw/);
  for (const its of [html('image', { src: NAMED, fit: 'cover' }), html('box', { fill: '#d64545', frame: LINE }), html('box', { behind: { picture: NAMED }, skew: 20, frame: LINE })]) assert.doesNotMatch(its, /--credit-lean/);
  assert.match(read('fids-current/css/studio-modules.css'), /\.fx-photo-credit\{[^}]*right:calc\([^}]*--credit-in[^}]*--credit-lean[^}]*bottom:calc\([^}]*--credit-in/);
  // the band of an advert taken apart is straight at its top; the server keeps that
  assert.match(html('box', { fill: '#06101f', radius: 2, foot: true, frame: LINE }), /border-radius:0 0 2cqw 2cqw;.*fx-boxfill" style="[^"]*border-radius:0 0 2cqw 2cqw/); assert.deepEqual(kept('box', { foot: true }), { foot: true });
});

test('the colour of an airline is a ground for its logo only where its lettering is drawn on it', () => {
  const logo = (flight, plate) => Render.moduleHTML(part('flight-piece', { shows: 'logo', plate, frame: LINE }), context({ airlineGround: '#c8102e', rows: { departures: [[flight, 'Toronto (YYZ)', '4', '2:00 PM', 'On time']], arrivals: [] } }));
  const inside = (its) => /;padding:0\.\d+cqw 1\.2cqw/.test(its.slice(0, its.indexOf('>'))), plated = (its) => /--plate-room:/.test(its);
  assert.match(logo('AC 8821', 'airline'), /fx-piece-lettering/); assert.ok(plated(logo('AC 8821', 'airline')) && !inside(logo('AC 8821', 'airline')));
  assert.doesNotMatch(logo('G4 101', 'airline'), /fx-piece-lettering/); assert.ok(inside(logo('G4 101', 'airline')) && !plated(logo('G4 101', 'airline')));
  assert.ok(plated(logo('G4 101', 'white')) && inside(logo('G4 101', 'none')));
});

test('by hand: a line and round corners on a card, in the usual look and off in another one; taken apart it is the line of the box; and a TV shows it', { timeout: 240000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const { p, all, up, fold, choose, chosen, at, seen } = await gate(s);
  const letters = () => p.js(`getComputedStyle(document.querySelector('${on('gate0-time')} .fx-piece-value')).fontSize`);
  await p.click(on('gate0-time')); await fold('frame'); assert.equal(await chosen('frame-line'), '0'); const before = await letters();
  await choose('frame-line', '0.5'); await choose('frame-round', '2'); await p.click('#easyPanel [data-swatch="frame-line"][data-colour="#f9c20b"]');
  assert.deepEqual((await p.doc((d) => (d.modules.find((m) => m.id === 'gate0-time').props.frame || {}).colour === '#f9c20b')).modules.find((m) => m.id === 'gate0-time').props.frame, { line: 0.5, colour: '#f9c20b', round: 2 });
  const line = await seen('gate0-time'); assert.ok(Math.abs(line.line - 0.5) < 0.15 && Math.abs(line.round - 2) < 0.15 && line.same && line.colour === 'rgb(249, 194, 11)', JSON.stringify(line)); assert.equal(await letters(), before, 'the letters are as large as they were');
  // off in another look, and the usual one stays so
  await up(); await p.click('.easy-under-picture [data-choice="look"][data-value="gate-cancelled"]'); await p.click(on('gate0-time')); await fold('frame'); await choose('frame-line', '0'); await choose('frame-round', '0');
  let doc = await p.doc((d) => (((d.scenes.find((x) => x.id === 'gate-cancelled').overrides['gate0-time'] || {}).props || {}).frame || {}).round === 0); assert.equal(await seen('gate0-time'), null);
  await up(); await p.click('.easy-under-picture [data-choice="look"][data-value="default"]'); assert.ok(await seen('gate0-time'));
  // words on nothing: a line, and then corners to choose
  await p.click(on('gate0-city')); await fold('frame'); assert.equal(await chosen('frame-round'), undefined); await choose('frame-line', '0.15'); assert.equal(await chosen('frame-round'), '0');
  // off in another look: that is written down, or the server would bring the usual line back
  await up(); await p.click('.easy-under-picture [data-choice="look"][data-value="gate-cancelled"]'); await p.click(on('gate0-city')); await fold('frame'); await choose('frame-line', '0'); await p.doc((d) => ((d.scenes.find((x) => x.id === 'gate-cancelled').overrides['gate0-city'] || {}).props || {}).frame === 'none'); assert.equal(await seen('gate0-city'), null);
  await up(); await p.click('.easy-under-picture [data-choice="look"][data-value="default"]');
  await p.click('#easyPutOn'); await p.click('[data-tv-code="GATE44"]'); await p.click('#easyDialog .easy-go'); await p.title('Done'); await p.click('#easyDialog button');
  const tv = await s.tv('GATE44', '10:00:00'); await tv.until('the lines', `document.querySelectorAll('.canvas-module>.cm-line').length>0`);
  assert.deepEqual(await tv.js(`[].map.call(document.querySelectorAll('.canvas-module>.cm-line'),function(n){return n.parentNode.dataset.moduleId}).sort()`), ['gate0-city', 'gate0-time']);
  // taken apart: the line is that of the box
  await p.click(on('gate0-time')); await p.click('#easyPanel [data-easy="pieces"]'); doc = await p.doc((d) => d.modules.some((m) => m.id === 'gate0-time__box'));
  const box = doc.modules.find((m) => m.id === 'gate0-time__box'); assert.deepEqual([box.props.frame, box.props.radius], [{ line: 0.5, colour: '#f9c20b' }, 2]); assert.ok(doc.modules.filter((m) => /^gate0-time__/.test(m.id)).every((m) => m === box || !m.props.frame));
  const cancelled = doc.scenes.find((x) => x.id === 'gate-cancelled').overrides['gate0-time__box']; assert.deepEqual([cancelled.props.frame, cancelled.props.radius], ['none', 0]);
  // words with a line and nothing behind them: a box that is seen through
  await up(); await p.click(on('gate0-city')); await p.click('#easyPanel [data-easy="pieces"]'); doc = await p.doc((d) => d.modules.some((m) => m.id === 'gate0-city__box'));
  const clear = doc.modules.find((m) => m.id === 'gate0-city__box'); assert.equal(clear.props.fill, '#00000000'); assert.equal(clear.props.frame.line, 0.15); assert.ok(await seen('gate0-city__box'));
  // and words of staff: the line goes to the box, not to both
  await up(); await p.click('#easyPanel [data-easy-add="text"]'); const text = (await p.doc((d) => d.modules.some((m) => m.type === 'text'))).modules.find((m) => m.type === 'text').id; await fold('frame'); await choose('frame-line', '0.5'); await p.click('#easyPanel [data-easy="pieces"]');
  doc = await p.doc((d) => d.modules.some((m) => m.id === text + '__box')); assert.equal(doc.modules.find((m) => m.id === text + '__box').props.frame.line, 0.5); assert.equal(doc.modules.find((m) => m.id === text + '__words').props.frame, undefined);
  assert.deepEqual(s.errors, []);
});

test('by hand: a line is put on, pulled, made thicker and picked beside it; a part pulled on past the edge goes to it; a card pulled smaller has a thinner line', { timeout: 240000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const { p, up, fold, choose, chosen, at, rest, toast, line } = await gate(s);
  const middle = (sel) => p.js(`(function(){var r=document.querySelector('${sel}').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2,r.width,r.height]})()`);
  await p.click('#easyPanel [data-easy-add="box"][data-shows="line"]'); assert.equal(await p.js(`document.querySelector('#easyPanel h2').textContent`), 'Line');
  const id = (await p.doc((d) => d.modules.some((m) => /^module/.test(m.id)))).modules.find((m) => /^module/.test(m.id)).id; let was = (await at(id)).layout; assert.ok(was.h < 0.7 && was.w === 40, JSON.stringify(was));
  // pulled at its middle it moves, and stays a line
  await rest(); await p.drag('.cm-frame .cm-edge-s', 20, 120); let now = (await p.doc((d) => d.modules.find((m) => m.id === id).layout.y > was.y + 5)).modules.find((m) => m.id === id).layout; assert.equal(now.h, was.h); assert.equal(now.w, was.w);
  assert.deepEqual(await p.js(`[].map.call(document.querySelectorAll('.cm-frame .cm-handle'),function(n){return n.dataset.handle}).sort()`), ['e', 'w']);
  assert.equal(await chosen('thick'), '6'); was = now; await choose('thick', '12'); now = (await p.doc((d) => d.modules.find((m) => m.id === id).layout.h > 1)).modules.find((m) => m.id === id).layout; assert.ok(Math.abs(now.h - 1.11) < 0.02); assert.ok(Math.abs(now.y + now.h / 2 - was.y - was.h / 2) < 0.02, 'its middle stays'); assert.equal(await p.js(`!!document.querySelector('#easyPanel details[data-fold="frame"]')`), false);
  await choose('thick', '3'); await p.doc((d) => d.modules.find((m) => m.id === id).layout.h < 0.3);
  await up(); await p.click('.easy-under-picture [data-choice="look"][data-value="gate-cancelled"]'); await line(id); await choose('thick', '6'); await up(); await p.click('.easy-under-picture [data-choice="look"][data-value="default"]');
  const doc = await p.doc((d) => !!(d.scenes.find((n) => n.id === 'gate-cancelled').overrides[id] || {}).layout); await p.saved(); const there = (await s.design(doc.id)).document; assert.ok(there.modules.find((m) => m.id === id).layout.h < 0.3, 'the airport keeps it as thin'); assert.ok(Math.abs(there.scenes.find((n) => n.id === 'gate-cancelled').overrides[id].layout.h - 0.56) < 0.02);
  await rest(); const [x, y, , h] = await middle(on(id)); await p.press(x, y + h / 2 + 4); assert.equal(await p.js(`document.querySelector('#easyPanel h2').textContent`), 'Line');
  // a small pull stops a little before the edge; pulled on, it goes to it, and says so
  await line('gate0-flight'); await rest(); await p.drag(on('gate0-flight'), -20, 0); let flight = await p.doc((d) => d.modules.find((m) => m.id === 'gate0-flight').layout.x === 2); assert.equal(flight.modules.find((m) => m.id === 'gate0-flight').props.keepSafe, undefined);
  await rest(); await p.drag(on('gate0-flight'), -60, 0); flight = (await p.doc((d) => d.modules.find((m) => m.id === 'gate0-flight').layout.x === 0)).modules.find((m) => m.id === 'gate0-flight'); assert.equal(flight.props.keepSafe, false); assert.match(await toast(), /^It is at the edge now\./);
  await p.click('#easyUndo'); flight = (await p.doc((d) => d.modules.find((m) => m.id === 'gate0-flight').layout.x === 2)).modules.find((m) => m.id === 'gate0-flight'); assert.equal(flight.props.keepSafe, undefined, 'one step back');
  // a card in pieces with a line: smaller, all of it
  await p.click(on('gate0-time')); await fold('frame'); await choose('frame-line', '0.5'); await p.click('#easyPanel [data-easy="pieces"]'); await p.doc((d) => d.modules.some((m) => m.id === 'gate0-time__box')); await up(); await up(); await line('section:s1'); await p.click('#easyPanel [data-together="smaller"]');
  const box = (await p.doc((d) => d.modules.find((m) => m.id === 'gate0-time__box').props.frame.line < 0.5)).modules.find((m) => m.id === 'gate0-time__box'), times = box.layout.w / 27; assert.ok(times < 0.97 && Math.abs(box.props.frame.line - 0.5 * times) < 0.02, JSON.stringify(box));
  assert.deepEqual(s.errors, []);
});

test('by hand: which part of a picture shows and how dark it is, for a picture, a photo, an advert and the background', { timeout: 240000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const { p, up, choose, chosen, line } = await gate(s);
  const pick = async (word) => { await p.until('the pictures', `document.querySelectorAll('[data-pick-src]').length>0`); await p.type('#pickerSearch', word); await p.until('found', `document.querySelectorAll('[data-pick-src]').length>0&&document.querySelectorAll('[data-pick-src]').length<12`); await p.click('[data-pick-src]'); };
  await line('gate0-photo'); await choose('shade', '70'); await p.doc((d) => d.modules.find((m) => m.id === 'gate0-photo').props.shade === 70); assert.equal(await p.js(`getComputedStyle(document.querySelector('${on('gate0-photo')} .fx-shade')).backgroundColor`), 'rgba(6, 16, 31, 0.7)'); await choose('shade', '0'); await p.doc((d) => d.modules.find((m) => m.id === 'gate0-photo').props.shade === undefined);
  await up(); await p.click('#easyPanel [data-easy-add="image"]'); await pick('boston'); const id = (await p.doc((d) => d.modules.some((m) => m.type === 'image'))).modules.find((m) => m.type === 'image').id;
  assert.equal(await chosen('focus'), undefined, 'whole, there is nothing to choose'); await choose('fit', 'cover'); assert.equal(await chosen('focus'), 'c'); await choose('focus', 'e'); await choose('shade', '50'); await p.doc((d) => { const its = d.modules.find((m) => m.id === id).props; return its.focus === 'e' && its.shade === 50; });
  assert.equal(await p.js(`getComputedStyle(document.querySelector('${on(id)} img')).objectPosition`), '100% 50%');
  await p.js(`document.querySelector('#easyPanel details[data-fold="frame"]').open=true`); await choose('frame-round', '2'); await p.doc((d) => { const its = d.modules.find((m) => m.id === id).props; return its.radius === 2 && its.frame === undefined; });
  await up(); await p.click('#easyPanel [data-easy-add="advertisement"]'); await pick('halifax'); assert.equal(await chosen('showAll'), 'fill'); await choose('focus', 'n'); await p.doc((d) => d.modules.some((m) => m.type === 'advertisement' && m.props.focus === 'n')); await choose('showAll', 'all'); await p.doc((d) => d.modules.some((m) => m.type === 'advertisement' && m.props.showAll === true)); assert.equal(await chosen('focus'), undefined);
  await up(); assert.equal(await chosen('back-shade'), undefined); await p.click('#easyPanel [data-easy="back-picture"]'); await pick('boston'); await choose('back-shade', '30'); await choose('back-focus', 'sw');
  let doc = await p.doc((d) => d.canvas.backgroundFocus === 'sw'); assert.equal(doc.canvas.backgroundShade, 30); await s.studio.saved(); const there = (await s.design(doc.id)).document; assert.deepEqual([there.canvas.backgroundShade, there.canvas.backgroundFocus], [30, 'sw']);
  await p.click('#easyPanel [data-easy="no-back"]'); doc = await p.doc((d) => !d.canvas.backgroundImage); assert.deepEqual([doc.canvas.backgroundShade, doc.canvas.backgroundFocus], [undefined, undefined]);
  assert.deepEqual(s.errors, []);
});

test('by hand: a line never hides a final call, a card counts the room in it, and with the line off the words are as they were; taken apart they stay as large; an advert keeps one line', { timeout: 240000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const { p, all, up, fold, choose, at, rest, line } = await gate(s);
  const place = async (id, name, value) => { await line(id); await fold('exact'); const sel = `#easyPanel [data-place="${name}"]`; await p.js(`(function(){var n=document.querySelector('${sel}');n.value='${Number(value)}';n.dispatchEvent(new Event('change',{bubbles:true}))})()`); await rest(); };
  // the words in a part: how large, and how far inside it they stand, in pixels of a TV
  const words = (id) => p.js(`(function(){var w=document.querySelector('#studioCanvas').getBoundingClientRect().width/1920,m=document.querySelector('${on(id)}'),a=m.getBoundingClientRect(),all=[].map.call(m.querySelectorAll('.fx-piece-value,.fx-piece-label,.fx-piece-sub,.fx-clockblock b,.fx-clockblock small,.fx-text'),function(n){var r=document.createRange();r.selectNodeContents(n);return r.getBoundingClientRect()}),v=m.querySelector('.fx-piece-value,.fx-clockblock b,.fx-text');return {size:Math.round(parseFloat(getComputedStyle(v).fontSize)/w*10)/10,top:Math.round((Math.min.apply(null,all.map(function(r){return r.top}))-a.top)/w),foot:Math.round((a.bottom-Math.max.apply(null,all.map(function(r){return r.bottom})))/w),left:Math.round((Math.min.apply(null,all.map(function(r){return r.left}))-a.left)/w)}})()`);
  // a Status as low as a part can be: with the thickest line it says it as large, and whole
  await place('gate0-status', 'h', 43); const low = await words('gate0-status'); await fold('frame'); await choose('frame-line', '0.5'); await rest(); const ringed = await words('gate0-status'), ring = (await p.js(`parseFloat(getComputedStyle(document.querySelector('${on('gate0-status')}>.cm-line')).borderTopWidth)/document.querySelector('#studioCanvas').getBoundingClientRect().width*1920`));
  assert.equal(ringed.size, low.size); assert.ok(ring > 3 && ring < 6.5, 'a thinner line on a low part: ' + ring); assert.ok(ringed.top >= ring && ringed.foot >= ring - 1, JSON.stringify([ringed, ring]));
  // (and with letters of a size that staff chose, on its ground)
  await choose('size', 'small'); await rest(); const small = await words('gate0-status'); assert.ok(small.top >= ring - 1 && small.foot >= ring - 1, JSON.stringify([small, ring]));
  // words on nothing: inside the line on every side, and after None as before it, corners and all
  for (const id of ['gate0-weather', 'gate0-localtime', 'gate0-flight']) {
    await line(id); const before = await words(id), html = await p.js(`document.querySelector('${on(id)}').outerHTML`); await fold('frame'); await choose('frame-line', '0.5'); await choose('frame-round', '2'); await rest(); const now = await words(id);
    assert.ok(now.top >= 10 && now.foot >= 10 && now.left >= 20, id + ' ' + JSON.stringify(now)); assert.ok(now.size > before.size * 0.65, id);
    await choose('frame-line', '0'); await rest(); assert.equal(await p.js(`document.querySelector('${on(id)}').outerHTML`), html, id + ' as before');
  }
  // taken apart the letters are as large
  await line('gate0-flight'); await fold('frame'); await choose('frame-line', '0.5'); await rest(); const whole = await words('gate0-flight'); await p.click('#easyPanel [data-easy="pieces"]'); await p.doc((d) => d.modules.some((m) => m.id === 'gate0-flight__value')); await rest();
  const apart = await words('gate0-flight__value'); assert.ok(Math.abs(apart.size - whole.size) < 0.5, whole.size + ' and apart ' + apart.size);
  // a low card has a thinner line, and the box of it the same one
  await line('gate0-status'); await place('gate0-status', 'h', 43); await fold('frame'); await choose('frame-line', '0.5'); await rest(); const was = await p.js(`document.querySelector('${on('gate0-status')}>.cm-line').style.borderTopWidth`); await p.click('#easyPanel [data-easy="pieces"]');
  const ground = (await p.doc((d) => d.modules.some((m) => m.id === 'gate0-status__box'))).modules.find((m) => m.id === 'gate0-status__box'); assert.ok(parseFloat(was) < 0.4); assert.equal(ground.props.frame.line, parseFloat(was)); await rest(); assert.equal(await p.js(`document.querySelector('${on('gate0-status__box')}>.cm-line').style.borderTopWidth`), was);
  // the steps of the flight in a low strip: their times end over the line
  await up(); await p.click('#easyPanel [data-shows="steps"]'); const way = (await p.doc((d) => d.modules.some((m) => m.props.shows === 'steps'))).modules.find((m) => m.props.shows === 'steps').id; await place(way, 'w', 768); await place(way, 'h', 76); await fold('frame'); await choose('frame-line', '0.5'); await rest();
  const strip = await p.js(`(function(){var w=document.querySelector('#studioCanvas').getBoundingClientRect().width/1920,m=document.querySelector('${on(way)}'),a=m.getBoundingClientRect(),n=document.createTreeWalker(m,NodeFilter.SHOW_TEXT),foot=0,size=0;while(n.nextNode()){if(!/\\d:\\d\\d/.test(n.currentNode.nodeValue))continue;var r=document.createRange();r.selectNodeContents(n.currentNode);foot=Math.max(foot,r.getBoundingClientRect().bottom);size=parseFloat(getComputedStyle(n.currentNode.parentNode).fontSize)/w}return {left:(a.bottom-foot)/w,line:parseFloat(getComputedStyle(m.querySelector('.cm-line')).borderTopWidth)/w,size:size}})()`);
  assert.ok(strip.size > 14 && strip.left >= strip.line - 0.5, JSON.stringify(strip));
  // an advert with words: its picture keeps the line, and the band with the words stands inside it
  await up(); await p.click('#easyPanel [data-easy-add="advertisement"]'); await p.until('the pictures', `document.querySelectorAll('[data-pick-src]').length>0`); await p.click('[data-pick-src]'); const ad = (await p.doc((d) => d.modules.some((m) => m.type === 'advertisement'))).modules.find((m) => m.type === 'advertisement').id;
  await p.js(`(function(){var n=document.querySelector('#easyPanel textarea');n.value='Come and see us';n.dispatchEvent(new Event('input',{bubbles:true}));n.dispatchEvent(new Event('change',{bubbles:true}))})()`); await p.doc((d) => !!(d.modules.find((m) => m.type === 'advertisement').props.headline || {}).en);
  await fold('frame'); await choose('frame-line', '0.5'); await choose('frame-round', '2'); await rest(); const shown = (await at(ad)).layout; await p.click('#easyPanel [data-easy="pieces"]'); const pieces = (await p.doc((d) => d.modules.some((m) => m.id === ad + '__band'))).modules.filter((m) => m.id.startsWith(ad));
  assert.deepEqual(pieces.map((m) => [m.id.slice(ad.length + 2), !!m.props.frame]).sort(), [['band', false], ['headline', false], ['picture', true]]);
  const band = pieces.find((m) => /__band$/.test(m.id)); assert.ok(band.layout.x > shown.x + 0.3 && band.layout.x + band.layout.w < shown.x + shown.w - 0.3 && band.layout.y + band.layout.h < shown.y + shown.h - 0.3, JSON.stringify([shown, band.layout])); assert.equal(Math.round(band.props.radius * 10) / 10, 1.5); assert.equal(band.props.foot, true);
  // (corners that staff choose for it then are all four of them)
  await line(band.id); await fold('frame'); await choose('frame-round', '0.6'); assert.equal((await p.doc((d) => d.modules.some((m) => m.id === band.id && m.props.radius === 0.6))).modules.find((m) => m.id === band.id).props.foot, undefined); await p.click('#easyUndo'); await p.doc((d) => d.modules.some((m) => m.id === band.id && m.props.foot === true));
  assert.ok((await all()).modules.length > 0); assert.deepEqual(s.errors, []);
});

test('by hand: a thin line is the same on a TV, slanted too, and is no place for a picture; pulled by one side only that side goes; and a screen that is turned keeps its lines', { timeout: 240000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const { p, up, fold, choose, at, rest, line } = await gate(s);
  const mine = async (not) => (await p.doc((d) => d.modules.some((m) => /^module/.test(m.id) && !(not || []).includes(m.id)))).modules.find((m) => /^module/.test(m.id) && !(not || []).includes(m.id)).id;
  const place = async (name, value) => { await fold('exact'); await p.js(`(function(){var n=document.querySelector('#easyPanel [data-place="${name}"]');n.value='${Number(value)}';n.dispatchEvent(new Event('change',{bubbles:true}))})()`); await rest(); };
  // only the side that is pulled goes: to where a part stands, or on to the edge
  await line('gate0-city'); const right = await p.js(`(function(){var c=document.querySelector('${on('gate0-city')}').style;return parseFloat(c.left)+parseFloat(c.width)})()`); await rest(); await p.drag('.cm-frame .cm-w', -25, 0); let now = (await p.doc((d) => d.modules.find((m) => m.id === 'gate0-city').layout.x < 2.5)).modules.find((m) => m.id === 'gate0-city').layout;
  assert.ok(now.x === 2 && Math.abs(now.x + now.w - right) < 0.02, JSON.stringify(now)); await rest(); await p.drag('.cm-frame .cm-w', -60, 0); now = (await p.doc((d) => d.modules.find((m) => m.id === 'gate0-city').layout.x === 0)).modules.find((m) => m.id === 'gate0-city').layout; assert.ok(Math.abs(now.w - right) < 0.02, JSON.stringify(now));
  await p.click('#easyUndo'); await p.click('#easyUndo'); await p.doc((d) => d.modules.find((m) => m.id === 'gate0-city').layout.x === 2.5);
  // a standing line that leans over
  await up(); await p.click('#easyPanel [data-easy-add="box"][data-shows="line"]'); const lean = await mine(); await place('w', 6); await place('h', 500); await place('x', 900); await place('y', 300); await p.js(`(function(){var n=document.querySelector('#easyPanel [data-slide="skew"]');n.value='25';n.dispatchEvent(new Event('input',{bubbles:true}));n.dispatchEvent(new Event('change',{bubbles:true}))})()`); await p.doc((d) => d.modules.find((m) => m.id === lean).props.skew === 25);
  // a picture dropped close to it is a picture of its own
  await up(); await rest(); const r = await p.js(`(function(){var r=document.querySelector('${on(lean)}').getBoundingClientRect();return [r.left+r.width/2+4,r.top+r.height/2]})()`);
  await p.js(`(async function(){var c=document.createElement('canvas');c.width=640;c.height=360;c.getContext('2d').fillRect(0,0,640,360);var b=await new Promise(function(go){c.toBlob(go,'image/jpeg')}),d=new DataTransfer();d.items.add(new File([b],'a.jpg',{type:'image/jpeg'}));document.elementFromPoint(${r[0]},${r[1]}).dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,clientX:${r[0]},clientY:${r[1]},dataTransfer:d}))})()`);
  let doc = await p.doc((d) => d.modules.some((m) => m.type === 'image')); assert.equal(doc.modules.find((m) => m.id === lean).props.behind, undefined);
  // a box with a line round it and a picture in it, pulled thin: no line, and the picture can be taken out
  await up(); await p.click('#easyPanel [data-easy-add="box"]:not([data-shows="line"])'); const box = (await p.doc((d) => d.modules.filter((m) => m.type === 'box' && /^module/.test(m.id)).length > 1)).modules.filter((m) => m.type === 'box' && /^module/.test(m.id) && m.id !== lean)[0].id;
  await fold('frame'); await choose('frame-line', '0.5'); await p.click('#easyPanel [data-easy="behind-picture"]'); await p.until('the pictures', `document.querySelectorAll('[data-pick-src]').length>0`); await p.click('[data-pick-src]'); await p.doc((d) => !!d.modules.find((m) => m.id === box).props.behind); await place('h', 6); await line(box);
  assert.equal(await p.js(`!!document.querySelector('${on(box)}>.cm-line')`), false); await p.click('#easyPanel [data-easy="no-behind"]'); await p.doc((d) => !d.modules.find((m) => m.id === box).props.behind);
  // on a TV: as the editor has it
  const size = `(function(){var n=(document.querySelector('#studioCanvas')||document).querySelector('.canvas-module[data-module-id="${lean}"]'),c=n.parentNode.getBoundingClientRect().width/1920,l=n.querySelector('.fx-boxfill').getBoundingClientRect();return [getComputedStyle(n).overflow,Math.round(l.width/c),Math.round(l.height/c)]})()`;
  const here = await p.js(size); assert.deepEqual(here.slice(0, 1), ['visible']); assert.ok(here[1] > 200, JSON.stringify(here));
  await up(); await p.click('#easyPutOn'); await p.click('[data-tv-code="GATE44"]'); await p.click('#easyDialog .easy-go'); await p.title('Done'); await p.click('#easyDialog button');
  const tv = await s.tv('GATE44', '10:00:00'); await tv.until('the line', `!!document.querySelector('.canvas-module[data-module-id="${lean}"]')`); assert.deepEqual(await tv.js(size), here);
  // a card taken apart, its ground made a thin line, and the screen turned and back
  await line('gate0-time'); await p.click('#easyPanel [data-easy="pieces"]'); await p.doc((d) => d.modules.some((m) => m.id === 'gate0-time__box')); await line('gate0-time__box'); await place('h', 6); const thin = (await at('gate0-time__box')).layout.h; assert.ok(thin < 0.6);
  await up(); await choose('shape', 'tall'); doc = await p.doc((d) => d.canvas.height > d.canvas.width); assert.ok(doc.modules.find((m) => m.id === 'gate0-time__box').layout.h < 0.6, JSON.stringify(doc.modules.find((m) => m.id === 'gate0-time__box').layout));
  await choose('shape', 'wide'); doc = await p.doc((d) => d.canvas.height < d.canvas.width); assert.ok(Math.abs(doc.modules.find((m) => m.id === 'gate0-time__box').layout.h - thin) < 0.02);
  assert.deepEqual(s.errors, []);
});

test('the words of it are short and plain', () => {
  for (const words of ['Frame and corners', 'Line round it', 'Colour of the line', 'Which part shows?', 'Make it darker', 'It is at the edge now. Some TVs cut a little off there.']) assert.ok(STUDIO.includes(words), words);
  assert.doesNotMatch(read('fids-current/js/studio-render.js').slice(0), /Which part shows|Some TVs cut/, 'no words of the editor on a TV');
});
