// ═══════════════════════════════════════════════════════════════════════════
// THE LOGOS AN AIRPORT GIVES ALL OF ITS SCREENS (v24329): one of its own in
// place of that of its boards, the white one that goes with a logo, and another
// logo for an airline (its sign, its name, its name in white), kept beside the
// designs (js/studio-render.js kitOf, wearing, wornBy, orOurs; js/studio.js
// keepLogos, airlineLogos; workers/fids-proxy.js studioKitRead, whose own tests
// are in studio-logos.test.js). And an advert that shows several pictures at
// once (props.together), and a logo as a name (props.logoAs).
//
//   the rules    who goes before whom, and what shows when one does not come
//   on a TV      a screen with none of it is drawn as before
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
const STUDIO = read('fids-current/js/studio.js');
const SHARED = {};
vm.runInNewContext(read('fids-current/js/shared-names.js'), { window: SHARED });
globalThis.BoardStrings = require('../fids-current/js/board-strings.js');
Object.assign(globalThis, SHARED);
const Schema = require('../fids-current/js/studio-schema.js');
const Render = require('../fids-current/js/studio-render.js');

const plain = (value) => JSON.parse(JSON.stringify(value));
const AIR = { id: 'yqm', iata: 'YQM', name: 'Greater Moncton', timezone: 'America/Moncton', siteHost: 'yqm.orionconnected.com', logo: '/logos/airports/mark-CYQM-colour.svg' };
const NOON = Date.UTC(2026, 5, 10, 16, 0);
const A = '/logos/a.svg', B = '/logos/b.svg', C = '/logos/c.svg', D = '/logos/d.svg';
const ROWS = [['AC 8821', 'Toronto (YYZ)', '4', '2:00 PM', 'On time'], ['PD 2372', 'Ottawa (YOW)', '4', '3:00 PM', 'On time']];
const context = (more) => Object.assign({ family: 'gids', airport: AIR, language: 'en', languages: ['en'], direction: 'ltr', strictWords: true, nowMs: NOON, flightNowMs: NOON, screenShape: { width: 1920, height: 1080 },
  rows: { departures: ROWS, arrivals: [] }, clock: { time: '1:00pm', time24: '13:00', date: 'Saturday, January 2', minutes: 780 } }, more);
const part = (type, props, more) => Object.assign({ id: 'p-' + type, type, enabled: true, order: 1, props: props || {}, layout: { x: 5, y: 5, w: 40, h: 20 } }, more);
const drawn = (type, props, more, layout) => Render.moduleHTML(part(type, props, layout ? { layout: Object.assign({ x: 5, y: 5, w: 40, h: 20 }, layout) } : {}), context(more));
const pictures = (html) => [...html.matchAll(/<img[^>]* src="([^"]*)"/g)].map((m) => m[1]);
const kit = (more) => Render.kitOf(Object.assign({}, more));

test('what comes from the server is cleaned before it is drawn: addresses we draw, codes of airlines, the three cuts', () => {
  assert.deepEqual(plain(Render.kitOf(null)), { airport: '', whites: {}, airlines: {} });
  assert.deepEqual(plain(Render.kitOf({ airport: 'javascript:1', whites: { [A]: B, [C]: 'data:x' }, airlines: { PD: { square: A, other: B }, AC: { name: 'x' }, porter: { square: A } } })), { airport: '', whites: { [A]: B }, airlines: { PD: { square: A } } });
});

test('the logo of the airport: the one of this place, of the design, of the whole airport, of its boards, in that order', () => {
  const own = kit({ airport: B });
  assert.deepEqual(pictures(drawn('logo', {}, {})), [AIR.logo]);
  assert.deepEqual(pictures(drawn('logo', {}, { kit: kit() })), [AIR.logo], 'an airport with none has that of its boards');
  assert.deepEqual(pictures(drawn('logo', {}, { kit: own })), [B]);
  assert.deepEqual(pictures(drawn('logo', {}, { kit: own, brandLogo: C })), [C]);
  assert.deepEqual(pictures(drawn('logo', { src: A }, { kit: own, brandLogo: C })), [A]);
  assert.deepEqual(pictures(drawn('logo', { whose: 'own' }, { kit: own, ownLogo: D })), [D], 'that of the company is another one');
  // its name in place of it, and a logo of this place before that
  for (const more of [{}, { kit: own }, { brandLogo: C }]) { const html = drawn('logo', { logoAs: 'name' }, more); assert.deepEqual(pictures(html), []); assert.match(html, /Moncton/); }
  assert.deepEqual(pictures(drawn('logo', { logoAs: 'name', src: A }, {})), [A]);
  // the head of a ready screen has it too
  assert.ok(pictures(drawn('airport-header', {}, { family: 'fids', kit: own })).includes(B));
});

test('a white version takes its place on something dark only, for any logo, when staff asked for it', () => {
  const own = kit({ airport: B, whites: { [B]: C, [A]: D } }), dark = { background: '#06101f' }, light = { background: '#ffffff' };
  const src = (props, more) => pictures(drawn('logo', props, Object.assign({ kit: own, screenGround: dark }, more)))[0];
  assert.equal(src({ white: true }), C); assert.equal(src({}), B, 'not asked for'); assert.equal(src({ white: true }, { screenGround: light }), B, 'on something light');
  assert.equal(src({ white: true, plate: 'white' }), B); assert.equal(src({ white: true, src: A }), D); assert.equal(src({ white: true, whose: 'own' }, { ownLogo: A }), D);
  assert.equal(src({ white: true, src: '/logos/other.svg' }), '/logos/other.svg', 'one with none stays as it is');
  assert.match(src({ white: true }, { kit: kit({ whites: {} }) }), /mark-CYQM-white/, 'the one we have for the logo of the boards');
  assert.equal(src({ white: true, src: AIR.logo }), AIR.logo, 'who picked the one in colours has it in colours');
  assert.equal(src({ white: true }, { kit: kit({ whites: { [AIR.logo]: D } }) }), D, 'theirs goes before ours');
});

test('another logo of an airline is in every place of that airline, and of no other', () => {
  const own = kit({ airlines: { PD: { square: A } } }), usual = (code) => Render.airlineLogoOf(code, 'square', null);
  const list = (more) => pictures(drawn('flight-table', { direction: 'departures' }, Object.assign({ family: 'fids' }, more), { w: 90, h: 80 }));
  assert.deepEqual(list({}), [usual('AC'), usual('PD')]); assert.deepEqual(list({ kit: kit() }), list({}));
  assert.deepEqual(list({ kit: own }), [usual('AC'), A]);
  assert.deepEqual(list({}), [usual('AC'), usual('PD')], 'the next picture has none of it');
  const next = { departures: [ROWS[1]], arrivals: [] };
  assert.deepEqual(pictures(drawn('flight-piece', { shows: 'logo' }, { rows: next, kit: own })), [A]); assert.deepEqual(pictures(drawn('flight-piece', { shows: 'logo' }, { rows: next })), [usual('PD')]);
  // the desk: its next flights
  const desk = drawn('flight-assignment', { airline: 'PD' }, { family: 'checkin', kit: own, rows: { departures: ROWS, arrivals: [] } }, { w: 90, h: 60 });
  assert.ok(pictures(desk).includes(A) && !pictures(desk).includes(usual('PD')), pictures(desk).join(' '));
});

test('a picture of theirs that does not come gives way to ours, and only then to nothing', () => {
  const of = (html) => /<img[^>]*>/.exec(html)[0], next = { departures: [ROWS[1]], arrivals: [] }, own = kit({ airlines: { PD: { square: A, name: B, nameWhite: C } } });
  const run = (html) => { const tag = of(html), handler = /onerror="([^"]*)"/.exec(tag)[1], ours = /data-ours="([^"]*)"/.exec(tag); const picture = { src: 'x', dataset: ours ? { ours: ours[1] } : {}, style: {} }; const fire = vm.runInNewContext('(function(){' + handler + '})'); fire.call(picture); const first = [picture.src, picture.style.visibility || '']; fire.call(picture); return [first, picture.style.visibility]; };
  const square = Render.airlineLogoOf('PD', 'square', null), letters = Render.airlineLogoOf('PD', 'nameWhite', null);
  assert.deepEqual(run(drawn('flight-piece', { shows: 'logo', logoAs: 'sign' }, { rows: next, kit: own })), [[square, ''], 'hidden']);
  assert.deepEqual(run(drawn('flight-piece', { shows: 'logo' }, { rows: next })), [['x', 'hidden'], 'hidden'], 'ours has nothing to give way to');
  assert.deepEqual(run(drawn('flight-table', { direction: 'departures' }, { family: 'fids', rows: next, kit: own }, { w: 90, h: 80 }).replace(/^[\s\S]*?(?=<span class="fx-logo">)/, '')), [[square, ''], 'hidden']);
  const named = drawn('flight-piece', { shows: 'logo', logoAs: 'name' }, { rows: next, kit: own, screenGround: { background: '#06101f' } });
  assert.deepEqual(run(named.slice(named.indexOf('<img class="is-letters"'))), [[letters, ''], 'hidden']);
});

test('the name of an airline in place of its sign: the cut that is read on the ground it stands on; the sign again on its own colour', () => {
  const next = { departures: [ROWS[1]], arrivals: [] }, on = (background, props, more) => pictures(drawn('flight-piece', Object.assign({ shows: 'logo', logoAs: 'name' }, props), Object.assign({ rows: next, screenGround: { background } }, more)));
  const [dark, white] = globalThis.FIDS_SHARED_WORDMARK.PD;
  assert.ok(on('#06101f').includes(white)); assert.ok(on('#ffffff').includes(dark)); assert.ok(on('#06101f', { plate: 'white' }).includes(dark)); assert.ok(on('#ffffff', { plate: 'dark' }).includes(white));
  // theirs, both cuts; and with a name of theirs our sign is not beside it
  const own = kit({ airlines: { PD: { name: A, nameWhite: B } } });
  assert.deepEqual(on('#06101f', {}, { kit: own }), [B]); assert.deepEqual(on('#ffffff', {}, { kit: own }), [A]);
  assert.deepEqual(on('#06101f', {}, { kit: kit({ airlines: { PD: { name: A, nameWhite: B, square: C } } }) }), [C, B]);
  const maple = (airlines) => pictures(drawn('flight-piece', { shows: 'logo', logoAs: 'name' }, { rows: { departures: [ROWS[0]], arrivals: [] }, screenGround: { background: '#06101f' }, kit: kit({ airlines }) }));
  assert.equal(maple({}).length, 2, 'our sign of Air Canada stands beside its name'); assert.deepEqual(maple({ AC: { nameWhite: B } }), [B], 'not beside another name');
  // one they have no cut for: the square they gave
  assert.deepEqual(on('#06101f', {}, { kit: kit({ airlines: { PD: { name: A, square: C } } }) }), [C]);
  // on the colour of the airline its name was there by itself: now the sign can be
  const plate = { plate: Schema.AIRLINE_COLOUR }, more = { rows: next, airlineGround: '#0a1f44' };
  assert.match(drawn('flight-piece', Object.assign({ shows: 'logo' }, plate), more), /fx-piece-lettering/); assert.doesNotMatch(drawn('flight-piece', Object.assign({ shows: 'logo', logoAs: 'sign' }, plate), more), /fx-piece-lettering/);
});

test('several pictures of an advert at once: whole, the next ones in their turn, in as many lines as makes them largest', () => {
  const all = [1, 2, 3, 4, 5].map((n) => '/logos/ad' + n + '.png'), ad = (props, more, layout) => drawn('advertisement', Object.assign({ images: all, seconds: 10 }, props), Object.assign({ family: 'fids' }, more), layout || { w: 80, h: 40 });
  assert.equal(pictures(ad({})).length, 1, 'one after the other as before'); assert.doesNotMatch(ad({}), /fx-ads/);
  const seen = []; for (let t = 0; t < 30; t += 10) seen.push(pictures(ad({ together: 2 }, { nowMs: NOON + t * 1000 })));
  assert.deepEqual(seen.flat().sort(), all, 'each of them has its turn, once'); assert.deepEqual(seen.map((s) => s.length).sort(), [1, 2, 2]);
  assert.deepEqual(pictures(ad({ together: 6 })), all, 'all of them, and no empty place'); assert.deepEqual(pictures(ad({ together: 3, images: all.slice(0, 2) })), all.slice(0, 2));
  for (const many of [1, 5, 7, 'x']) assert.doesNotMatch(ad({ together: many }), /fx-ads/, String(many));
  assert.doesNotMatch(ad({ together: 4, images: all.slice(0, 1) }), /fx-ads/, 'one picture is one picture');
  const lines = (layout, many) => /--columns:(\d+);--lines:(\d+)/.exec(ad({ together: many, images: all.slice(0, 4) }, {}, layout)).slice(1).map(Number);
  assert.deepEqual(lines({ w: 90, h: 10 }, 4), [4, 1], 'a strip'); assert.deepEqual(lines({ w: 20, h: 90 }, 4), [1, 4], 'a tower'); assert.deepEqual(lines({ w: 80, h: 70 }, 4), [2, 2]);
  // the editor draws it again at each turn: three of them for five, two at a time; none when all are there
  const turns = (props) => { const out = new Set(); for (let t = 0; t < 120; t += 10) out.add(Render.turnOf(part('advertisement', Object.assign({ images: all, seconds: 10 }, props)), context({ family: 'fids', nowMs: NOON + t * 1000 }))); return out.size; };
  assert.deepEqual([turns({}), turns({ together: 2 }), turns({ together: 6 })], [5, 3, 1]);
  // its words have a place of their own after the pictures, and are on none of them
  const worded = ad({ together: 2, headline: { en: 'Our partners' } }); assert.match(worded, /fx-ads-all"><div class="fx-ads"[^>]*>(?:<span><img[^>]*><\/span>){1,2}<\/div><div class="mod-band fx-ads-words"><b>Our partners/);
  assert.deepEqual([lines({ w: 40, h: 20 }, 4)], [[2, 2]]); assert.deepEqual(/--columns:(\d+);--lines:(\d+)/.exec(ad({ together: 4, images: all.slice(0, 4), headline: { en: 'x' } }, {}, { w: 40, h: 20 })).slice(1).map(Number), [4, 1], 'and with their band there is less room for the pictures');
});

test('of several side by side the only one that is on now is whole too', () => {
  const two = { images: [A, B], together: 2, adTimes: [{ src: B, start: '06:00', end: '11:00' }] };
  const at = (hours) => drawn('advertisement', two, { family: 'fids', nowMs: NOON + hours * 3600000, flightNowMs: NOON + hours * 3600000 });
  assert.ok(Schema.advertTimes(two.adTimes).length, 'the hours are ones the Studio makes');
  assert.deepEqual(pictures(at(-4)), [A, B], 'in the morning'); const html = at(0); assert.deepEqual(pictures(html), [A]); assert.match(html, /fx-ads"/); assert.doesNotMatch(html, /object-fit:cover/);
  assert.match(Render.turnOf(part('advertisement', two), context({ family: 'fids' })), /a\.svg/);
});

// what a part is drawn as with others under it, the first one behind
const over = (under, type, props, more) => { const parts = under.concat(part(type, props)); return pictures(Render.moduleHTML(parts[parts.length - 1], context(Object.assign({ screenParts: parts }, more)))); };
const box = (fill, more) => part('box', Object.assign({ fill, opacity: 100 }, more), { id: 'under', layout: { x: 2, y: 2, w: 50, h: 30 } });
test('a name, and a logo in white, go by what is really behind them: a box of one colour, a picture, the picture of the screen', () => {
  const next = { departures: [ROWS[1]], arrivals: [] }, [dark, white] = globalThis.FIDS_SHARED_WORDMARK.PD, night = { screenGround: { background: '#06101f' }, rows: next }, day = { screenGround: { background: '#ffffff' }, rows: next };
  const name = { shows: 'logo', logoAs: 'name' }, photo = part('image', { src: '/logos/cities/YUL.jpg' }, { id: 'under', layout: { x: 2, y: 2, w: 50, h: 30 } });
  assert.ok(over([box('#ffffff')], 'flight-piece', name, night).includes(dark)); assert.ok(over([box('#0b2545')], 'flight-piece', name, day).includes(white));
  assert.ok(over([box('#ffffff', { opacity: 20 })], 'flight-piece', name, night).includes(white), 'what lets most of it through is no ground');
  assert.ok(over([photo], 'flight-piece', name, day).includes(white)); assert.ok(over([], 'flight-piece', name, Object.assign({}, day, { screenGround: { background: '#ffffff', backgroundImage: '/logos/cities/YUL.jpg' } })).includes(white));
  // the name of the airport, in letters
  const ink = (under, more) => { const parts = under.concat(part('logo', { logoAs: 'name' })); return /fx-company-name[^>]*;color:(#[0-9a-f]{6})/.exec(Render.moduleHTML(parts[parts.length - 1], context(Object.assign({ screenParts: parts }, more))))[1]; };
  assert.deepEqual([ink([], night), ink([box('#ffffff')], night), ink([], day), ink([box('#06101f')], day), ink([photo], day)], ['#ffffff', '#0b2545', '#0b2545', '#ffffff', '#ffffff']);
  // the white mark: on something dark, and never on something light
  const mark = (under, more) => over(under, 'logo', { white: true }, more)[0];
  assert.match(mark([], night), /white/); assert.equal(mark([box('#ffffff')], night), AIR.logo); assert.match(mark([box('#06101f')], day), /white/); assert.match(mark([photo], day), /white/);
});

test('the top bar: a logo has its height before it is there, its white version is on the dark panel', () => {
  const head = (props, more) => /<img class="fx-brand-logo"[^>]*>/.exec(drawn('airport-header', props, Object.assign({ family: 'fids' }, more), { x: 0, y: 0, w: 100, h: 20 }))[0], own = kit({ airport: A, whites: { [A]: B } });
  assert.match(head({}, { kit: own }), /src="\/logos\/a\.svg" alt="" style="height:7\.8\dcqw"/); assert.match(head({ panel: 'dark' }, { kit: own }), /src="\/logos\/b\.svg"/); assert.match(head({ panel: 'dark' }, { kit: kit({ airport: A }) }), /src="\/logos\/a\.svg"/);
  assert.doesNotMatch(head({}, { brandLogo: '/logos/own.png' }), /style=/, 'a photo of a logo has a size of its own');
});

test('check-in with a logo for an airline that is not all there: who flies is always said', () => {
  const rows = { departures: [['PD2294', 'Toronto (YTZ)', '4', '2:00 PM', 'Final call'], ['PD2296', 'Ottawa (YOW)', '4', '3:00 PM', 'On time'], ['AC 8821', 'Toronto (YYZ)', '4', '4:00 PM', 'On time']], arrivals: [] };
  const list = (airlines) => drawn('flight-assignment', {}, { family: 'checkin', kit: kit({ airlines }), rows }, { w: 94, h: 70 }), of = (html) => html.split('class="ck-tile"').slice(1, 3).map((one) => [(/ck-lettering"><img src="([^"]*)"/.exec(one) || [])[1] || '', /ck-said"[^>]*>PORTER/i.test(one), /data-field="flight"[^>]*>(?:<[^>]*>)*([^<]*)/.exec(one)[1]]);
  const [dark, white] = globalThis.FIDS_SHARED_WORDMARK.PD;
  assert.deepEqual(of(list({})), [[dark, false, '2294'], [white, false, '2296']]);
  assert.deepEqual(of(list({ PD: { name: A, nameWhite: B } })), [[A, false, '2294'], [B, false, '2296']]);
  assert.deepEqual(of(list({ PD: { nameWhite: B } })), [['', true, '2294'], [B, false, '2296']], 'in letters where the other cut is asked for');
  assert.deepEqual(of(list({ PD: { name: A } })), [[A, false, '2294'], ['', true, '2296']]);
  // one that does not come: ours, and then the name in its place
  const tag = /<span class="ck-lettering">(<img[^>]*>)<b class="ck-in-letters"[^>]*>PORTER/i.exec(list({ PD: { name: A, nameWhite: B } })); assert.ok(tag);
  const picture = { src: 'x', dataset: { ours: /data-ours="([^"]*)"/.exec(tag[1])[1] }, parentNode: { className: 'ck-lettering' } }, fire = vm.runInNewContext('(function(){' + /onerror="([^"]*)"/.exec(tag[1])[1].replace(/&#39;/g, "'") + '})');
  fire.call(picture); assert.deepEqual([picture.src, picture.parentNode.className], [dark, 'ck-lettering']); fire.call(picture); assert.equal(picture.parentNode.className, 'ck-lettering no-art');
  assert.doesNotMatch(list({}), /ck-in-letters/, 'ours are files of the page');
  // the band of one airline: its new sign stands beside its new name; ours has the sign in it
  const band = (airlines) => pictures(drawn('airline-brand', { airline: 'PD' }, { family: 'checkin', kit: kit({ airlines }), rows }, { w: 90, h: 20 }));
  assert.ok(band({ PD: { square: C, name: A, nameWhite: B } }).includes(C)); assert.ok(!band({}).includes(globalThis.FIDS_SHARED_EMBLEM.PD) && band({}).some((src) => /porter/.test(src)), band({}).join(' '));
  // the disc of its card
  const card = drawn('flight-assignment', { airline: 'PD' }, { family: 'checkin', kit: kit({ airlines: { PD: { square: C } } }), rows: { departures: [rows.departures[1]], arrivals: [] } }, { w: 90, h: 60 });
  const disc = /<span class="ck-orb[^"]*"[^>]*>(<img src="\/logos\/c\.svg"[^>]*>)/.exec(card); assert.ok(disc, 'the disc has their sign'); assert.match(disc[1], /data-ours="[^"]+"/);
});

test('a screen that has none of it is drawn as it was, letter for letter, with and without a kit', () => {
  for (const [type, props, family] of [['logo', {}, 'gids'], ['logo', { whose: 'own' }, 'gids'], ['logo', { white: true }, 'gids'], ['flight-piece', { shows: 'logo' }, 'gids'], ['flight-piece', { shows: 'logo', plate: Schema.AIRLINE_COLOUR }, 'gids'], ['flight-table', { direction: 'departures' }, 'fids'], ['airport-header', {}, 'fids'], ['airline-brand', { airline: 'PD' }, 'checkin'], ['flight-assignment', { airline: 'AC' }, 'checkin'], ['advertisement', { images: [A, B] }, 'fids']])
    assert.equal(drawn(type, props, { family, kit: kit() }), drawn(type, props, { family }), type);
});

// a function of the editor, as it stands
function lift(name) {
  const from = STUDIO.indexOf('\n  function ' + name + '('), to = STUDIO.indexOf('\n  }\n', from);
  assert.ok(from > 0 && to > from, 'the editor has ' + name);
  return STUDIO.slice(from, to + 5);
}
test('the editor sees a white box round a logo, and a logo that is lost on its ground', () => {
  const look = vm.runInNewContext('(function(){' + lift('looksLike') + 'return looksLike;})()'), side = 24;
  const picture = (ground, ink) => { const dots = []; for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) dots.push(...(x > 5 && x < 18 && y > 5 && y < 18 ? ink : ground)); return plain(look(dots, side)); };
  const clear = [0, 0, 0, 0];
  assert.deepEqual(picture([255, 255, 255, 255], [200, 0, 0, 255]), { boxed: true, onDark: false, onLight: false });
  assert.deepEqual(picture(clear, [10, 20, 60, 255]), { boxed: false, onDark: true, onLight: false }); assert.deepEqual(picture(clear, [255, 255, 255, 255]), { boxed: false, onDark: false, onLight: true });
  assert.deepEqual(picture(clear, [220, 30, 30, 255]), { boxed: false, onDark: false, onLight: false }); assert.deepEqual(picture(clear, clear), { boxed: false, onDark: false, onLight: false });
  const tile = []; for (let i = 0; i < side * side; i++) tile.push(...(i % 9 ? [0, 0, 0, 255] : [220, 30, 30, 255]));
  assert.deepEqual(plain(look(tile, side)), { boxed: false, onDark: false, onLight: false }, 'a sign on its own dark tile is seen');
});

// ═══ BY HAND ══════════════════════════════════════════════════════════════
const wide = { width: 1680, height: 1000, brain: true };
const on = (id) => '#studioCanvas .canvas-module[data-module-id="' + id + '"]';
const shown = (sel) => `[].map.call(document.querySelectorAll('${sel} img'),function(n){return n.getAttribute('src')}).join(' ')`;
// (a picture of the window, by the end of its address)
const pick = async (p, word, file) => { await p.until('the pictures', `document.querySelectorAll('[data-pick-src]').length>0`); await p.type('#pickerSearch', word); await p.click('[data-pick-src$="' + file + '"]'); };

test('by hand: a logo for every screen of the airport, its white version, and off again; a TV has them without the design being put on again', async (t) => {
  const s = await open(t, wide); if (!s) return;
  const p = s.studio; await p.goto('/studio/'); await p.start(); await p.click('[data-template="gate-one"]'); await p.editor();
  const logo = shown(on('gate0-airport')), before = await p.js(logo);
  await p.click(on('gate0-airport')); await p.click('#easyPanel [data-onoff="white"]'); await p.doc((d) => d.modules.some((m) => m.id === 'gate0-airport' && !m.props.white));
  await p.click('#easyPanel [data-easy="other-logo"]'); await pick(p, 'oneworld', 'Oneworld-ball.svg');
  await p.until('this place', logo + `.indexOf('Oneworld-ball')>0`);
  await p.click('#easyPanel [data-easy="logo-everywhere"]'); await p.title('Use it on every screen of YQM?'); assert.equal(await p.js(`document.querySelectorAll('#easyDialog .easy-logo-sample img').length`), 2, 'seen on dark and on light first'); await p.click('#easyDialog .easy-go'); await p.closed();
  await p.until('kept', `document.querySelector('#easyPanel [data-easy="logo-nowhere"]')`);
  let doc = await p.doc((d) => d.modules.some((m) => m.id === 'gate0-airport' && m.props.src === undefined)); assert.ok(doc, 'the place follows the airport again');
  assert.match(await p.js(logo), /Oneworld-ball/);
  // on a TV, and from here on the design stays as it is
  await p.click('#easyPutOn'); await p.click('[data-tv-code="GATE44"]'); await p.click('#easyDialog .easy-go'); await p.title('Done'); await p.click('#easyDialog button');
  const tv = await s.tv('GATE44', '10:10:00'); await tv.until('the logo on the TV', shown('.canvas-module') + `.indexOf('Oneworld-ball')>=0`);
  await p.click('#easyPanel [data-easy="white-logo"]'); await pick(p, 'moncton', 'mark-CYQM-white.svg');
  await p.until('its white version', `document.querySelector('#easyPanel [data-easy="no-white"]')&&` + logo + `.indexOf('mark-CYQM-white')>0`);
  await p.click('#easyPanel [data-easy="no-white"]'); await p.until('its colours again', logo + `.indexOf('Oneworld-ball')>0`);
  await p.click('#easyPanel [data-onoff="logoAs"]'); await p.until('its name', `!document.querySelector('${on('gate0-airport')} img')`); await p.click('#easyPanel [data-onoff="logoAs"]');
  await p.click('#easyPanel [data-easy="logo-nowhere"]'); await p.title('Take it off every screen?'); await p.click('#easyDialog .easy-bad'); await p.closed();
  await p.until('the logo of the boards', logo + '===' + `atob('${Buffer.from(before).toString('base64')}')`);
  const again = await s.tv('GATE44', '10:12:00'); await again.until('the TV follows', shown('.canvas-module') + `.indexOf('Oneworld-ball')<0&&document.querySelectorAll('.canvas-module img').length>1`);
  assert.deepEqual(s.errors, []);
});

test('by hand: another logo for an airline, seen on light and dark before it is used, on every screen, and ours again', async (t) => {
  const s = await open(t, wide); if (!s) return;
  const p = s.studio; await p.goto('/studio/'); await p.start(); await p.click('[data-template="gate-one"]'); await p.editor();
  await p.click(on('gate0-logo')); await p.click('#easyPanel [data-easy="airline-logos"]'); await p.title('Logos of the airlines');
  const code = await p.js(`document.querySelector('#easyLogoAirline').value`); assert.match(code, /^[A-Z0-9]{2}$/);
  await p.click('#easyDialog [data-logo-cut="square"]'); await pick(p, 'oneworld', 'Oneworld-ball.svg');
  await p.until('seen first', `document.querySelectorAll('#easyDialog .easy-logo-sample img').length===4`); await p.click('#easyDialog .easy-go');
  await p.title('Logos of the airlines'); await p.until('it can go back', `document.querySelector('#easyDialog [data-logo-back="square"]')`);
  // another airline has its own; and one that is lost on a dark list is said to be
  await p.js(`(function(n){n.value='WS';n.dispatchEvent(new Event('change',{bubbles:true}))})(document.querySelector('#easyLogoAirline'))`);
  await p.until('the other airline', `document.querySelector('#easyLogoAirline').value==='WS'&&!document.querySelector('#easyDialog [data-logo-back]')`);
  await p.click('#easyDialog [data-logo-cut="square"]'); await pick(p, 'porter', 'porter-p-navy.svg');
  await p.until('a warning', `/hard to see on something dark/.test(document.querySelector('#easyDialogBody').innerText)`); await p.click('#easyDialog .easy-foot button'); await p.title('Logos of the airlines');
  await p.click('#easyDialog [data-logo-cut="square"]'); await pick(p, 'air canada', 'air-canada-white.svg'); await p.until('a word about a wide one', `/very small in a list/.test(document.querySelector('#easyDialogBody').innerText)`); await p.click('#easyDialog .easy-foot button'); await p.title('Logos of the airlines'); await p.click('#easyDialog .easy-go'); await p.closed();
  await p.click('#easyPanel [data-choice="logoAs"][data-value="sign"]'); await p.until('on the picture', shown(on('gate0-logo')) + `.indexOf('Oneworld-ball')>0`);
  const doc = await p.doc((d) => d.modules.some((m) => m.id === 'gate0-logo' && m.props.logoAs === 'sign')); assert.doesNotMatch(JSON.stringify(doc), /Oneworld/, 'it is never in the design');
  await p.click('#easyPanel [data-easy="airline-logos"]'); await p.title('Logos of the airlines'); await p.click('#easyDialog [data-logo-back="square"]'); await p.until('ours again', `!document.querySelector('#easyDialog [data-logo-back]')`);
  await p.click('#easyDialog .easy-go'); await p.closed(); await p.until('on the picture too', shown(on('gate0-logo')) + `.indexOf('Oneworld-ball')<0`);
  assert.deepEqual(s.errors, []);
});

test('by hand: sponsors side by side: two, then all four, none cut off; and one after the other again', async (t) => {
  const s = await open(t, wide); if (!s) return;
  const p = s.studio; await p.goto('/studio/'); await p.start(); await p.click('#easyBlank'); await p.click('[data-purpose="fids"]'); await p.editor();
  await p.click('#easyPanel [data-easy-add="advertisement"]'); await pick(p, 'oneworld', 'Oneworld-ball.svg');
  for (const [word, file] of [['flying blue', 'flying-blue.png'], ['star alliance', 'star-alliance-2011-full.svg'], ['moncton', 'mark-CYQM-white.svg']]) { await p.until('the panel', `document.querySelector('#easyPanel [data-easy="ad-picture"]')`); await p.click('#easyPanel [data-easy="ad-picture"]'); await pick(p, word, file); }
  await p.until('four', `document.querySelectorAll('#easyPanel .easy-ad').length===4`);
  const count = `document.querySelectorAll('#studioCanvas .fx-ads img').length`, inside = `(function(){var b=document.querySelector('#studioCanvas .fx-ads').getBoundingClientRect();return [].every.call(document.querySelectorAll('#studioCanvas .fx-ads img'),function(n){var r=n.getBoundingClientRect();return r.width>20&&r.height>20&&r.left>=b.left-1&&r.right<=b.right+1&&r.top>=b.top-1&&r.bottom<=b.bottom+1})})()`;
  await p.click('#easyPanel [data-choice="together"][data-value="2"]'); await p.until('two', count + '===2'); assert.equal(await p.js(inside), true);
  await p.click('#easyPanel [data-choice="together"][data-value="4"]'); await p.until('all four', count + '===4'); assert.equal(await p.js(inside), true); assert.equal(await p.js(`!!document.querySelector('#easyPanel [data-ad-seconds]')`), false, 'nothing takes turns');
  await p.doc((d) => d.modules[0].props.together === 4);
  await p.click('#easyPanel [data-choice="together"][data-value="1"]'); await p.until('one', count + '===0'); await p.doc((d) => !('together' in d.modules[0].props));
  assert.deepEqual(s.errors, []);
});

// a design that is there already, as the server keeps it
function design(id, modules, more) {
  const doc = Schema.newDocument({ id, name: id, family: 'fids', airport: AIR, blank: true });
  doc.languages.enabled = ['en']; doc.languages.primary = 'en'; Object.assign(doc.canvas, more && more.canvas); if (more && more.scenes) doc.scenes = more.scenes; if (more && more.brand) Object.assign(doc.brand, more.brand);
  doc.modules = modules.map((one, i) => Schema.normalizeModule(Object.assign({ order: i, id: 'part' + i }, one), 'fids', i)); return doc;
}
const keep = async (s, doc) => assert.equal((await s.staff('PUT', '/api/studio/designs/YQM/' + doc.id, { document: doc })).status, 200);
const CANADA = '/logos/airlines/canadian/', ADS = ['westjet-wordmark-light.svg', 'porter-wordmark-light.svg', 'air-canada-wordmark-light.svg'].map((file) => CANADA + file);

test('by hand: a dark logo for every screen is said to be lost on dark ones; its white version is chosen there; this screen follows the airport', async (t) => {
  const s = await open(t, wide); if (!s) return;
  // (this screen had a logo of its own from before, and its name in place of it)
  await keep(s, design('had-one', [{ type: 'logo', props: { logoAs: 'name', src: CANADA + 'porter-wordmark-color.svg' }, layout: { x: 5, y: 5, w: 30, h: 20 } }, { type: 'airport-header', layout: { x: 0, y: 75, w: 100, h: 20 } }], { brand: { logo: CANADA + 'westjet-wordmark-light.svg' }, canvas: { background: '#06101f' } }));
  const p = s.studio; await p.goto('/studio/?design=had-one'); await p.editor(); await p.click(on('part0')); await p.click('#easyPanel [data-easy="logo-everywhere"]'); await p.title('Use it on every screen of YQM?');
  assert.match(await p.says('#easyDialogBody'), /It is hard to see on something dark, and most screens are dark/); await p.click('#easyDialog .easy-foot button', 'Choose its white version');
  await pick(p, 'porter', 'porter-wordmark-light.svg'); await p.until('asked again, with both', `document.querySelectorAll('#easyDialog .easy-logo-sample img[src$="porter-wordmark-light.svg"]').length===1&&!document.querySelector('#easyDialogBody .easy-error')`);
  await p.click('#easyDialog .easy-go'); await p.closed(); const doc = await p.doc((d) => d.modules.some((m) => m.id === 'part0' && m.props.src === undefined)); const mine = doc.modules.find((m) => m.id === 'part0');
  assert.deepEqual([mine.props.logoAs, mine.props.white, doc.brand.logo || ''], [undefined, true, '']); await p.until('the logo is here, in white', shown(on('part0')) + `.indexOf('porter-wordmark-light')>0`);
  assert.match(await p.says('#easyPanel'), /The logo you chose for every screen of YQM made here/); assert.ok(await p.js(shown(on('part1')) + `.indexOf('porter-wordmark-color')>=0`), 'the top bar too');
  // and there the name of the airport is whole beside it
  const whole = `(function(){var b=document.querySelector('${on('part1')} .fx-brand'),n=b.querySelector('b'),i=b.querySelector('img'),r=document.createRange();r.selectNodeContents(n);var w=r.getBoundingClientRect(),o=b.getBoundingClientRect(),l=i.getBoundingClientRect();return l.width>20&&w.left>=l.right-1&&w.right<=o.right&&n.scrollWidth<=n.clientWidth+1})()`;
  await p.until('the whole name', whole);
  // in a narrow bar, with a logo that comes later than the words: the letters are
  // as large as in a bar that is drawn with its logo there
  const late = `document.querySelector('#lateLogo [data-module-id="part1"] .fx-brand')`, letters = `getComputedStyle(${late}.querySelector('b')).fontSize`;
  await p.js(`(function(){var c=document.querySelector('#studioCanvas'),z=c.getBoundingClientRect(),n=c.cloneNode(true),i;n.id='lateLogo';n.style.cssText+=';position:fixed;left:0;top:0;width:'+z.width+'px;height:'+z.height+'px';n.querySelector('[data-module-id="part1"]').style.width='40%';
    i=n.querySelector('.fx-brand-logo');i.removeAttribute('data-waits');i.src=i.getAttribute('src').split('?')[0]+'?late=1';document.body.appendChild(n);window.OrionStudioRender.fitText(n);})()`);
  await p.until('the late logo is in', `${late}.querySelector('img').naturalWidth>0&&${late}.querySelector('img').getBoundingClientRect().width>20`); await s.sleep(200);
  const came = await p.js(letters); await p.js(`window.OrionStudioRender.fitText(document.querySelector('#lateLogo'))`); assert.equal(came, await p.js(letters));
  assert.ok(await p.js(whole.replace(`document.querySelector('${on('part1')} .fx-brand')`, late)), 'the whole name beside the late logo');
  await p.js(`document.querySelector('#lateLogo').remove()`);
  assert.deepEqual(s.errors, []);
});

test('by hand: in another look one at a time, and the logo again in place of its name; both are kept', async (t) => {
  const s = await open(t, wide); if (!s) return;
  await keep(s, design('two-looks', [{ type: 'advertisement', props: { images: ADS, together: 3 }, layout: { x: 5, y: 50, w: 80, h: 30 } }, { type: 'logo', props: { logoAs: 'name' }, layout: { x: 5, y: 5, w: 30, h: 20 } }],
    { scenes: [{ id: 'default', label: 'Default', priority: 0, rule: { kind: 'none' }, overrides: {} }, { id: 'scene_night', label: 'Night', priority: 60, rule: { kind: 'time', from: '22:00', to: '05:00' }, overrides: {} }] }));
  const p = s.studio; await p.goto('/studio/?design=two-looks'); await p.editor(); await p.click('[data-choice="look"][data-value="scene_night"]');
  await p.click(on('part0')); await p.click('#easyPanel [data-choice="together"][data-value="1"]'); await p.until('one at a time', `!document.querySelector('#studioCanvas .fx-ads')`);
  await p.click(on('part1')); await p.click('#easyPanel [data-onoff="logoAs"]'); await p.until('the logo', shown(on('part1')) + `.length>3`);
  let night = null; await s.till('both on the server', async () => { night = (await s.design('two-looks')).document.scenes.find((one) => one.id === 'scene_night').overrides; return night.part0 && night.part1; }); assert.deepEqual(plain([night.part0.props, night.part1.props]), [{ together: 1 }, { logoAs: 'sign' }]);
  assert.deepEqual(s.errors, []);
});

test('by hand: words under sponsors cover none of them, and taken apart everything stays where it was', async (t) => {
  const s = await open(t, wide); if (!s) return;
  await keep(s, design('partners', [{ type: 'advertisement', props: { images: ADS, together: 3, headline: { en: 'Our partners' }, frame: { line: 0.3, colour: '#ffffff', round: 1 } }, layout: { x: 10, y: 20, w: 60, h: 40 } }]));
  const p = s.studio; await p.goto('/studio/?design=partners'); await p.editor();
  const where = `(function(){var c=document.querySelector('#studioCanvas'),r=function(n){var b=n.getBoundingClientRect();return [b.left,b.top,b.right,b.bottom].map(Math.round)},i=[].map.call(c.querySelectorAll('.fx-ads img'),r);return {pictures:i,wide:[].every.call(c.querySelectorAll('.fx-ads img'),function(n){return n.naturalWidth>0||n.complete}),band:c.querySelector('.fx-ads-words')&&r(c.querySelector('.fx-ads-words'))}})()`;
  await p.until('three', `document.querySelectorAll('#studioCanvas .fx-ads img').length===3`); const was = await p.js(where);
  assert.ok(was.band && was.pictures.every((one) => one[3] <= was.band[1] && one[3] - one[1] > 20), JSON.stringify(was));
  // (the words have a low band, and the pictures the rest)
  const part = await p.js(`(function(){var b=document.querySelector('${on('part0')}').getBoundingClientRect();return b.height})()`);
  assert.ok((was.band[3] - was.band[1]) / part < 0.35, JSON.stringify([was.band, part]));
  await p.click(on('part0')); await p.click('#easyPanel [data-easy="pieces"]'); const doc = await p.doc((d) => d.modules.length > 2);
  assert.deepEqual(doc.modules.map((m) => [m.type, m.id.split('__')[1]]), [['box', 'ground'], ['advertisement', 'picture'], ['box', 'band'], ['text', 'headline']]);
  assert.equal(doc.modules[0].props.frame.line, 0.3); assert.equal(doc.modules[1].props.frame, undefined); await p.until('the same three', `document.querySelectorAll('#studioCanvas .fx-ads img').length===3&&!document.querySelector('#studioCanvas .fx-ads-words')`);
  const now = await p.js(where); now.pictures.forEach((one, i) => one.forEach((edge, k) => assert.ok(Math.abs(edge - was.pictures[i][k]) <= 3, JSON.stringify([was.pictures, now.pictures]))));
  assert.deepEqual(s.errors, []);
});
