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
  // its words, over the foot
  assert.match(ad({ together: 2, headline: { en: 'Our partners' } }), /fx-ads-words"><b>Our partners/);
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
  await p.click('#easyPanel [data-easy="logo-everywhere"]'); await p.title('Use it on every screen of YQM?'); await p.click('#easyDialog .easy-go'); await p.closed();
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
