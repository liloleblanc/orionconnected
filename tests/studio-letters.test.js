// ═══════════════════════════════════════════════════════════════════════════
// THE LETTERS OF A PART (v24328): a typeface of its own (props.font), capitals
// (props.uppercase), as large as its box holds (props.fitFull), and of a clock
// how it stands (lineUp), how heavy it is (thick) and the colour of its date
// (dateColor), in js/studio-schema.js (LETTERS, fontOf, fillsFull),
// js/studio-render.js (ckFontKey, inCapitals, fitText), js/studio.js
// (letterControls, keepLetters, lettersCut, letterAll, a pull by a corner) and
// workers/fids-proxy.js (studioLetter). And the colours an airport keeps for
// itself (keepColour, studioKitColours).
//
//   the rules    the page and the server know the same
//   on a TV      a design without any of it is drawn as before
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
const SHARED = {};
vm.runInNewContext(read('fids-current/js/shared-names.js'), { window: SHARED });
const Strings = globalThis.BoardStrings = require('../fids-current/js/board-strings.js');
Object.assign(globalThis, SHARED);
const Schema = require('../fids-current/js/studio-schema.js');
const Render = require('../fids-current/js/studio-render.js');
const Boards = require('../fids-current/js/studio-board.js');
const Apart = require('../fids-current/js/studio-apart.js');

const NINE = ['en', 'fr', 'es', 'de', 'it', 'pt', 'ja', 'zh', 'ar'];
const plain = (value) => JSON.parse(JSON.stringify(value));
const asText = (value) => "new TextDecoder().decode(Uint8Array.from(atob('" + Buffer.from(String(value), 'utf8').toString('base64') + "'),function(c){return c.charCodeAt(0)}))";
const AIR = { id: 'yqm', iata: 'YQM', name: 'Greater Moncton', timezone: 'America/Moncton', siteHost: 'yqm.orionconnected.com' };
const NOON = Date.UTC(2026, 5, 10, 16, 0);
const FONTS = [...Schema.CHECKIN_LOOK.font];

// the rules of the server as they stand in its source
const server = (() => {
  const from = WORKER.indexOf('const STUDIO_GATE_FACTS ='), end = '__name(studioLayout, "studioLayout");', to = WORKER.indexOf(end);
  assert.ok(from > 0 && to > from, 'the worker has the rules');
  const line = (name) => new RegExp('\\n(?:const|var) ' + name + ' = [^\\n]+').exec(WORKER)[0], fonts = /\nconst BULK_FONT_KEYS = new Set\(\[[\s\S]*?\]\);/.exec(WORKER)[0];
  return vm.runInNewContext('(function(){function __name(f){return f;}' + fonts + line('R2_PUBLIC_BASE') + line('STUDIO_COUNTERS_MAX') + '\nvar STUDIO_WORD_PROPS={text:["text"],advertisement:["headline","body"]};function studioWords(v){return v;}\n' +
    WORKER.slice(from, to) + 'return {STUDIO_LETTERS:STUDIO_LETTERS,STUDIO_PROP_RULES:STUDIO_PROP_RULES,studioProps:studioProps,fonts:Array.from(BULK_FONT_KEYS)};})()');
})();
const kept = (type, props, family) => { try { return plain(server.studioProps(props, type, 'Module 1', family || 'gids')); } catch (e) { return e.message; } };

const ROWS = [['AC 8821', 'Toronto (YYZ)', '4', '2:00 PM', 'On time'], ['PD 2372', 'Ottawa (YOW)', '4', '3:00 PM', 'On time']];
const context = (more) => Object.assign({ family: 'gids', airport: AIR, language: 'en', languages: ['en'], direction: 'ltr', strictWords: true, nowMs: NOON, flightNowMs: NOON, screenShape: { width: 1920, height: 1080 },
  rows: { departures: ROWS, arrivals: [] }, clock: { time: '1:00pm', time24: '13:00', date: 'Saturday, January 2', minutes: 780 } }, more);
const part = (type, props, more) => Object.assign({ id: 'p-' + type, type, enabled: true, order: 1, props: props || {}, layout: { x: 5, y: 5, w: 40, h: 20 } }, more);
const drawn = (type, props, more, layout) => Render.moduleHTML(part(type, props, layout ? { layout: Object.assign({ x: 5, y: 5, w: 40, h: 20 }, layout) } : {}), context(more));
const HELLO = { text: { en: 'Hello' } };
const WITH_LETTERS = [['text', HELLO], ['clock', {}], ['flight-piece', { shows: 'city' }], ['flight-piece', { shows: 'city', fitBox: true }], ['flight-piece', { shows: 'gate', only: 'bare' }], ['flight-table', {}], ['claim-table', {}, { family: 'bids' }], ['advertisement', { headline: { en: 'Sale' } }], ['checkin-steps', {}, { family: 'checkin' }], ['clock', {}, { family: 'checkin' }]];
const size = (markup) => Number(/font-size:([\d.]+)cqw/.exec(markup)[1]);

// ═══ THE RULES ════════════════════════════════════════════════════════════

test('the page and the server know the same letters', () => {
  for (const key of ['font', 'fitFull']) assert.deepEqual(plain(server.STUDIO_LETTERS[key]), plain(Schema.LETTERS[key]), key);
  for (const key of Schema.LETTERS.clock) assert.deepEqual(plain(server.STUDIO_LETTERS[key]), ['clock'], key);
  assert.deepEqual([server.STUDIO_PROP_RULES.size.min, server.STUDIO_PROP_RULES.size.max], [Schema.LETTERS.least, Schema.LETTERS.most]);
  assert.deepEqual([...server.fonts].sort(), [...FONTS].sort(), 'the typefaces of the boards, and no others');
  for (const font of FONTS) assert.ok(Boards.LETTERS.some((item) => item.cuts.some((cut) => cut[0] === font)), font + ' can be picked');
  for (const type of ['text', 'clock', 'flight-piece', 'flight-table', 'claim-table', 'advertisement', 'checkin-steps', 'box', 'logo', 'image']) {
    const has = Schema.LETTERS.font.includes(type), fills = Schema.LETTERS.fitFull.includes(type), clock = type === 'clock';
    for (const font of ['airport', FONTS[0], FONTS[FONTS.length - 1]]) assert.deepEqual(kept(type, { font }), has ? { font } : {}, type);
    for (const fitFull of [true, false]) assert.deepEqual(kept(type, { fitFull }), fills ? { fitFull } : {}, type);
    for (const [key, good] of [['lineUp', 'center'], ['thick', 900], ['dateColor', '#f9c20b']]) assert.deepEqual(kept(type, { [key]: good }), clock ? { [key]: good } : {}, type + ' ' + key);
    for (const [key, bad] of [['font', 'Comic Sans'], ['font', 7], ['font', '__proto__'], ['fitFull', 'yes'], ['lineUp', 'top'], ['dateColor', 'red'], ['dateColor', { a: 1 }]]) assert.equal(typeof kept(type, { [key]: bad }), (key === 'font' ? has : key === 'fitFull' ? fills : clock) ? 'string' : 'object', type + ' ' + key + ' ' + JSON.stringify(bad));
  }
  assert.equal(Schema.fontOf('text', { font: 'airport' }), ''); assert.equal(Schema.fontOf('text', { font: 'Comic Sans' }), ''); assert.equal(Schema.fontOf('box', { font: FONTS[0] }), ''); assert.equal(Schema.fontOf('text', null), '');
  // a whole piece of the flight fills its box as a card (fitBox): only one thing of it alone fills it with letters
  assert.deepEqual([Schema.fillsFull('flight-piece', { fitFull: true }), Schema.fillsFull('flight-piece', { fitFull: true, only: 'bare' }), Schema.fillsFull('text', { fitFull: true }), Schema.fillsFull('box', { fitFull: true })], [false, true, true, false]);
});

test('each part with words has the typeface it is given, in every language, and the others keep that of the airport', () => {
  const PICK = 'possibility', own = "'Possibility'";
  for (const [type, props, more] of WITH_LETTERS) {
    const faced = (its) => [...drawn(type, Object.assign({}, props, its), more).replace(/&#0?39;/g, "'").matchAll(/font-family:([^;"]+)/g)].map((m) => m[1]);
    assert.ok(faced({ font: PICK }).length && faced({ font: PICK }).every((face) => face.startsWith(own)), type + ' ' + faced({ font: PICK }));
    for (const none of [{}, { font: 'airport' }, { font: 'Comic Sans' }, { font: '' }]) { assert.ok(!faced(none).some((face) => face.includes('Possibility')), type); assert.equal(drawn(type, Object.assign({}, props, none), more), drawn(type, props, more), type + ' ' + JSON.stringify(none)); }
  }
  // (and behind it the letters of the scripts it does not have)
  for (const font of FONTS) { const its = drawn('text', { text: { ja: 'ようこそ' }, font }, { language: 'ja', languages: ['ja'] }); for (const script of ['JP', 'SC', 'Arabic']) assert.match(its, new RegExp('Noto Sans ' + script), font); }
  // one part, and not the one beside it
  const doc = Schema.newDocument({ airport: AIR, family: 'gids', fromEmpty: true, name: 'New', id: 'two-words' });
  for (const [id, font] of [['one', PICK], ['two', undefined]]) doc.modules.push(Schema.normalizeModule(part('text', Object.assign({}, HELLO, font ? { font } : {}), { id }), 'gids', doc.modules.length));
  const both = Render.canvasHTML(doc, context()); assert.equal(both.split('Possibility').length, 2, 'one of the two');
});

test('a clock made before with an align or a weight that was never drawn stays as it was; what has a name of its own is drawn', () => {
  const was = drawn('clock', { size: 3.2 });
  for (const old of [{ align: 'left' }, { align: 'center' }, { weight: 300 }, { uppercase: true }, { thick: 0 }, { lineUp: 'right' }, { dateColor: 'red' }, { fitFull: false }]) assert.equal(drawn('clock', Object.assign({ size: 3.2 }, old)), was, JSON.stringify(old));
  assert.match(drawn('clock', { lineUp: 'left' }), /align-items:flex-start;text-align:left/); assert.match(drawn('clock', { lineUp: 'center' }), /align-items:center;text-align:center/);
  assert.match(drawn('clock', { thick: 400 }), /<b data-fit style="font-weight:400;font-size:3\.2cqw">/); assert.match(drawn('clock', { dateColor: '#f9c20b' }), /<small style="color:#f9c20b">Saturday/);
  // in letters of its own the time leaves the date its room, and has its size where there is enough
  const low = drawn('clock', { size: 5, thick: 900 }, {}, { h: 8 }); assert.ok(size(low) < 5 && size(low) > 2, low); assert.equal(size(drawn('clock', { size: 5, thick: 900 }, {}, { h: 20 })), 5); assert.equal(size(drawn('clock', { size: 5 }, {}, { h: 8 })), 5, 'a clock without them is as it was');
  // a date alone
  assert.match(drawn('clock', { showTime: false, size: 2, thick: 900, lineUp: 'center' }), /align-items:center.*<small data-fit style="margin:0;color:inherit;font-weight:900;font-size:2cqw">/);
});

test('capital letters: words as they were, a piece of the flight when it is asked, as its language writes them', () => {
  assert.match(drawn('text', HELLO), /text-transform:uppercase/); assert.doesNotMatch(drawn('text', Object.assign({ uppercase: false }, HELLO)), /text-transform/);
  const city = (props, more) => drawn('flight-piece', Object.assign({ shows: 'city' }, props), more);
  assert.match(city({}), /Toronto/); assert.match(city({ uppercase: true }), /TORONTO/); assert.equal(city({ uppercase: false }), city({}));
  for (const language of NINE) for (const shows of ['city', 'status', 'time', 'gate', 'flight', 'countdown', 'weather']) {
    const more = { language, languages: [language], direction: language === 'ar' ? 'rtl' : 'ltr' }, a = drawn('flight-piece', { shows, showLabel: true }, more), b = drawn('flight-piece', { shows, showLabel: true, uppercase: true }, more);
    assert.equal(b.toLowerCase(), a.toLowerCase(), language + ' ' + shows + ': the same words'); assert.equal((b.match(/<[^>]+>/g) || []).length, (a.match(/<[^>]+>/g) || []).length);
  }
  assert.equal(drawn('flight-piece', { shows: 'logo', uppercase: true }), drawn('flight-piece', { shows: 'logo' }), 'a picture has none');
});

test('as large as its box holds: it starts from the height of the box, and is measured from there; a card keeps its own rule', () => {
  for (const [type, props] of [['text', HELLO], ['clock', {}], ['clock', { showTime: false }], ['flight-piece', { shows: 'gate', only: 'bare' }], ['flight-piece', { shows: 'city', only: 'title' }]]) {
    const high = drawn(type, Object.assign({ fitFull: true, size: 2 }, props), {}, { h: 60 }), low = drawn(type, Object.assign({ fitFull: true, size: 2 }, props), {}, { h: 10 });
    assert.match(high, /data-fit data-fit-full/, type); assert.ok(size(high) > 2.9 * size(low) && size(high) <= Schema.LETTERS.most, type + ' ' + size(high) + ' ' + size(low));
    assert.doesNotMatch(drawn(type, Object.assign({ size: 2 }, props)), /data-fit-full/); assert.equal(drawn(type, Object.assign({ size: 2, fitFull: false }, props)), drawn(type, Object.assign({ size: 2 }, props)));
  }
  assert.equal(drawn('flight-piece', { shows: 'city', fitBox: true, fitFull: true }), drawn('flight-piece', { shows: 'city', fitBox: true }));
  // (and without it up to the largest there is, for every part)
  for (const [type, props] of [['text', HELLO], ['clock', {}], ['clock', { showTime: false }], ['flight-piece', { shows: 'gate', only: 'bare' }], ['flight-piece', { shows: 'city' }]]) assert.equal(size(drawn(type, Object.assign({ size: 40 }, props), {}, { w: 90, h: 90 })), 40, type);
  // (the line round it has its room)
  assert.ok(size(drawn('text', Object.assign({ fitFull: true, frame: { line: 1 } }, HELLO))) < size(drawn('text', Object.assign({ fitFull: true }, HELLO))) - 0.5);
});

test('the date of a clock goes along with its time once the letters were given a height, and is never too small to read beside it', () => {
  assert.deepEqual(kept('clock', { dateShare: 0.36 }), { dateShare: 0.36 }); assert.deepEqual(kept('text', { dateShare: 0.36 }), {}); assert.equal(kept('clock', { dateShare: 9 }).dateShare, 1);
  const date = (props, layout) => { const its = /<small[^>]*style="([^"]*)"/.exec(drawn('clock', props, {}, Object.assign({ h: 60 }, layout))); return its ? its[1] : ''; };
  assert.equal(date({ size: 8 }), '', 'a clock nobody changed is as it was');
  assert.match(date({ size: 8, dateShare: 0.4 }), /font-size:3\.200cqw/); assert.match(date({ size: 20, dateShare: 0.4 }), /font-size:8\.000cqw/); assert.match(date({ size: 1.3, dateShare: 0.36 }), /font-size:1\.000cqw/, '19 px of a TV at least');
  assert.match(date({ size: 8, dateShare: 0.4 }), /white-space:nowrap/);
  // both smaller where the place is too low for both
  const low = drawn('clock', { size: 8, dateShare: 0.4 }, {}, { h: 10 }); assert.ok(size(low) < 8);
  // a clock that fills its box: under the time, or beside it where the box is low and wide
  const fills = (layout) => drawn('clock', { fitFull: true }, {}, layout);
  assert.match(fills({ w: 30, h: 5 }), /flex-direction:row/); assert.match(fills({ w: 30, h: 5 }), /max\(\.5em,1cqw\)/); assert.doesNotMatch(fills({ w: 30, h: 30 }), /flex-direction/); assert.match(fills({ w: 30, h: 30 }), /max\(\.3em,1cqw\)/);
  assert.match(fills({ w: 30, h: 30 }), /text-align:end/); assert.match(drawn('clock', { fitFull: true, lineUp: 'left' }), /text-align:left/);
  for (const layout of [{ w: 30, h: 5 }, { w: 30, h: 30 }]) assert.equal(fills(layout).split('white-space:nowrap').length, 3, 'the time and the date each on one line');
  assert.match(drawn('clock', { fitFull: true, showTime: false }, {}, { w: 40, h: 10 }), /white-space:nowrap/); assert.doesNotMatch(drawn('clock', { fitFull: true, showTime: false }, {}, { w: 12, h: 40 }), /white-space:nowrap/);
});

test('a clock on a check-in screen is as high as was asked, up to the largest there is, and can fill its box', () => {
  const high = (props) => Number(/font-size:([\d.]+)/.exec(drawn('clock', Object.assign({ showDate: false }, props), { family: 'checkin', canvas: { width: 1920, height: 1080 } }, { w: 94, h: 90 }))[1]);
  assert.ok(high({ size: 14 }) > high({ size: 12 }) * 1.1, 'not held at 12 any more');
  assert.equal(high({ size: 3.2, fitFull: true }), high({}), 'as large as one without a size of its own'); assert.ok(high({ size: 3.2 }) < high({}));
});

test('the word of the moment in the place of the minutes is in capitals with them', () => {
  const Data = require('../fids-current/js/studio-data.js');
  assert.ok(Data);
  const row = Object.assign(['AC 8821', 'Toronto (YYZ)', '4', '2:00 PM', 'Cancelled']), doc = Schema.newDocument({ airport: AIR, family: 'gids', fromEmpty: true, name: 'New', id: 'minutes-now' });
  const say = (uppercase) => { doc.modules = [Schema.normalizeModule(part('flight-piece', Object.assign({ shows: 'countdown', instead: true }, uppercase ? { uppercase } : {}), { layout: { x: 5, y: 5, w: 60, h: 40 } }), 'gids', 0)]; return Render.canvasHTML(doc, context({ rows: { departures: [row], arrivals: [] } })).split('<').map((piece) => piece.slice(piece.indexOf('>') + 1)).join(' ').replace(/\s+/g, ' ').trim(); };
  assert.match(say(false), /[a-z]/); assert.equal(say(true), say(false).toUpperCase());
});

// ═══ THE COLOURS OF THE AIRPORT ═══════════════════════════════════════════

const crypto = require('node:crypto');
const PEOPLE = { admin: ['admin'], yqm: ['operator', ['YQM']], yhz: ['operator', ['YHZ']], wall: ['viewer'] };
async function world() {
  const mod = await import(path.join(ROOT, 'workers', 'fids-proxy.js') + '?letters=1'), m = new Map(), tokens = {}, pass = crypto.randomBytes(12).toString('hex'), broken = new Set(), slow = new Set();
  const kv = { async get(k, o) { if (broken.has(k)) throw new Error('the store did not answer'); if (slow.has(k)) await new Promise((ready) => setTimeout(ready, 40)); if (!m.has(k)) return null; const v = m.get(k); return (o === 'json' || (o && o.type === 'json')) ? JSON.parse(v) : v; }, async put(k, v) { if (slow.has(k)) await new Promise((ready) => setTimeout(ready, 40)); m.set(k, String(v)); }, async delete(k) { m.delete(k); }, async list() { return { keys: [], list_complete: true }; } };
  const env = { FIDS_USERS: kv, JWT_SECRET: crypto.randomBytes(24).toString('hex') };
  for (const [name, who] of Object.entries(PEOPLE)) {
    const salt = crypto.randomBytes(16);
    m.set('user:' + name, JSON.stringify(Object.assign({ password: { alg: 'pbkdf2-sha256', salt: salt.toString('base64'), iterations: 1000, hash: crypto.pbkdf2Sync(pass, salt, 1000, 32, 'sha256').toString('base64') }, role: who[0], displayName: name, createdAt: '2026-01-01T00:00:00.000Z' }, who[1] ? { airports: who[1] } : {})));
  }
  const call = async (method, p, body, who) => {
    const headers = { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.9' };
    if (who) headers.Authorization = 'Bearer ' + tokens[who];
    const res = await mod.default.fetch(new Request('https://fids-proxy.test' + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env, { waitUntil() {}, passThroughOnException() {} });
    return { status: res.status, json: await res.json().catch(() => null) };
  };
  return { m, broken, slow, call, async signIn() { for (const name of Object.keys(PEOPLE)) tokens[name] = (await call('POST', '/auth/login', { username: name, password: pass })).json.token; } };
}

test('the colours of an airport: kept by who may change it, eight at most, each once; the logo and what this build does not know stay', async () => {
  const w = await world(), kit = '/api/studio/kit/YQM'; await w.signIn();
  const add = (colour, who) => w.call('PUT', kit, { colour, keep: true }, who || 'yqm'), out = (colour) => w.call('PUT', kit, { colour, keep: false }, 'yqm');
  assert.deepEqual((await w.call('GET', kit, undefined, 'yqm')).json.colours, []);
  for (const who of ['yhz', 'wall']) assert.equal((await add('#12ab9f', who)).status, 403, who);
  assert.equal((await w.call('PUT', kit, { colour: '#12ab9f', keep: true })).status, 401);
  w.m.set('studio:kit:YQM', JSON.stringify({ v: 1, logo: '/logos/brand/ours.png', airlines: { AC: { square: '/a.png' } } }));
  const first = await add('#12AB9F'); assert.equal(first.status, 200, JSON.stringify(first.json)); assert.deepEqual([first.json.colours, first.json.logo], [['#12ab9f'], '/logos/brand/ours.png']);
  // one more, and the same one again: nothing twice, and none of the others goes
  assert.deepEqual((await add('#0b2545')).json.colours, ['#12ab9f', '#0b2545']); assert.deepEqual((await add('#12ab9f')).json.colours, ['#12ab9f', '#0b2545']);
  const now = () => JSON.parse(w.m.get('studio:kit:YQM'));
  assert.deepEqual([now().logo, now().colours, now().airlines], ['/logos/brand/ours.png', ['#12ab9f', '#0b2545'], { AC: { square: '/a.png' } }]);
  assert.equal((await w.call('PUT', kit, { logo: '/logos/brand/new.png' }, 'yqm')).status, 200); assert.deepEqual([now().logo, now().colours, now().airlines], ['/logos/brand/new.png', ['#12ab9f', '#0b2545'], { AC: { square: '/a.png' } }]);
  for (const who of ['yqm', 'yhz', 'wall']) assert.deepEqual((await w.call('GET', kit, undefined, who)).json.colours, ['#12ab9f', '#0b2545'], who);
  const was = w.m.get('studio:kit:YQM');
  for (const bad of ['red', '#fff', '#12ab9f80', 7, null, {}, ['#12ab9f'], '']) assert.equal((await add(bad)).status, 400, JSON.stringify(bad));
  for (const keep of [undefined, 'yes', 1]) assert.equal((await w.call('PUT', kit, { colour: '#abcdef', keep }, 'yqm')).status, 400, String(keep));
  // (the whole list is never taken: it would put back what another took out)
  assert.equal((await w.call('PUT', kit, { colours: ['#abcdef'] }, 'yqm')).status, 400);
  assert.equal(w.m.get('studio:kit:YQM'), was);
  // it could not be read: nothing is written over it
  w.broken.add('studio:kit:YQM'); assert.ok((await out('#12ab9f')).status >= 500); w.broken.clear(); assert.equal(w.m.get('studio:kit:YQM'), was);
  assert.deepEqual((await out('#12ab9f')).json.colours, ['#0b2545']); assert.deepEqual((await out('#12ab9f')).json.colours, ['#0b2545']);
  w.m.set('studio:kit:YQM', JSON.stringify({ v: 1, colours: Array.from({ length: 8 }, (x, i) => '#00000' + i) })); const full = await add('#abcdef'); assert.equal(full.status, 400); assert.match(full.json.error, /room for eight/); assert.equal(now().colours.length, 8);
  w.m.set('studio:kit:YQM', 'x'); assert.equal((await add('#010203')).status, 200); assert.deepEqual(now().colours, ['#010203']);
});

test('two people change what the airport keeps at the same moment: both changes are there', async () => {
  const w = await world(), kit = '/api/studio/kit/YQM'; await w.signIn();
  w.m.set('studio:kit:YQM', JSON.stringify({ v: 1, logo: '', colours: ['#101112'] }));
  // (each has read what was there before one of them is written)
  w.slow.add('studio:kit:YQM');
  const both = await Promise.all([w.call('PUT', kit, { colour: '#12ab9f', keep: true }, 'yqm'), w.call('PUT', kit, { logo: '/logos/brand/new.png' }, 'yqm'), w.call('PUT', kit, { colour: '#abcdef', keep: true }, 'yqm')]);
  assert.deepEqual(both.map((a) => a.status), [200, 200, 200]);
  const now = JSON.parse(w.m.get('studio:kit:YQM')); assert.deepEqual([now.logo, now.colours.slice().sort()], ['/logos/brand/new.png', ['#101112', '#12ab9f', '#abcdef']]);
});

test('a colour is added or taken out: it alone is sent, what the airport has comes from its answer, and a late answer is not for another airport', async () => {
  const source = read('fids-current/js/studio.js'), lift = (name) => new RegExp('\\n  function ' + name + '\\([\\s\\S]*?(?:\\}\\n(?=  \\S|\\n)|\\n  \\}\\n)').exec(source)[0];
  const run = async (kit, colour, kept, answer, after) => {
    const said = [], sent = [], box = { cloud: { kit: { colours: kit } }, documentModel: { airport: { iata: 'YQM' } }, toast: (words) => said.push(words), cloudRefusal: () => 'No', panelAgain: () => said.push('drawn'),
      api: (method, to, body) => { sent.push(plain([method, to, body])); return { then(go) { if (after) after(box); go(answer || { status: 200, data: { colours: ['#333333', '#222222'] } }); } }; } };
    vm.runInNewContext(lift('hexes') + lift('keepColour') + ';keepColour(' + JSON.stringify(colour) + ',' + kept + ');', box);
    return { said, sent, now: plain(box.cloud.kit.colours) };
  };
  // the list here is not sent, whether it was read (and is an old one by now) or not
  for (const here of [['#111111'], undefined]) { const added = await run(here, '#222222', true); assert.deepEqual([added.sent, added.now, added.said[0]], [[['PUT', '/api/studio/kit/YQM', { colour: '#222222', keep: true }]], ['#333333', '#222222'], 'drawn']); }
  assert.deepEqual((await run(['#111111'], '#111111', false)).sent, [['PUT', '/api/studio/kit/YQM', { colour: '#111111', keep: false }]]);
  const no = await run(['#111111'], '#222222', true, { status: 403 }); assert.deepEqual([no.now, no.said], [['#111111'], ['No']]);
  // who may not change the airport is not offered it, nor is one of the usual colours
  const shows = (canChange, colour, colours) => { const box = { cloud: { canChange, kit: { colours: colours || [] } }, COLOURS: [['#ffffff', 'White']], escapeHTML: String }; return vm.runInNewContext(lift('hexes') + lift('swatches') + ';swatches("color",' + JSON.stringify(colour) + ');', box); };
  assert.match(shows(true, '#222222'), /data-kit-colour="#222222" data-kept="true">Add it/); assert.match(shows(true, '#222222', ['#222222']), /data-kept="false">Take it out/);
  for (const html of [shows(false, '#222222'), shows(false, '#222222', ['#222222']), shows(true, '#ffffff'), shows(true, '')]) assert.doesNotMatch(html, /data-kit-colour/);
  assert.match(shows(false, '#ffffff', ['#222222']), /data-colour="#222222"/, 'they can use it all the same');
  const late = await run(['#111111'], '#222222', true, null, (box) => { box.documentModel = { airport: { iata: 'YHZ' } }; box.cloud.kit.colours = ['#333333']; }); assert.deepEqual([late.now, late.said], [['#333333'], []]);
});

// ═══ BY HAND ══════════════════════════════════════════════════════════════

const on = (id) => `#studioCanvas .canvas-module[data-module-id="${id}"]`;
async function gate(s) {
  const p = s.studio;
  await p.goto('/studio/?ap=YQM'); await p.start(); await p.click('[data-template="gate-one"]'); await p.editor();
  const one = (doc, id) => doc.modules.find((m) => m.id === id);
  return { p, one,
    up: () => p.js(`(function(){var u=document.querySelector('#easyPanel [data-easy="up"],#easyPanel [data-together="up"],#easyPanel [data-many="up"]');if(u)u.click();})()`),
    fold: (name) => p.js(`document.querySelector('#easyPanel details[data-fold="${name}"]').open=true`),
    choose: (name, value) => p.click(`#easyPanel [data-choice="${name}"][data-value="${value}"]`),
    look: (id) => p.click(`.easy-under-picture [data-choice="look"][data-value="${id}"]`),
    at: async (id, ready) => one(await p.doc((d) => !ready || ready(one(d, id))), id),
    rest: () => p.js('new Promise(function(go){setTimeout(go,500)})'),
    toast: () => p.js(`document.querySelector('#studioToast').innerText`),
    field: () => p.js(`Number(document.querySelector('[data-letters-size]').value)`),
    // as it is drawn: the letters in hundredths of the width of the screen, their face, and what the words say
    seen: (id) => p.js(`(function(){var t=document.querySelector('${on(id)} [data-fit]'),w=document.querySelector('#studioCanvas').getBoundingClientRect().width,c=getComputedStyle(t);return {size:Math.round(parseFloat(c.fontSize)/w*10000)/100,face:c.fontFamily.split(',')[0].replace(/["']/g,''),says:t.textContent,caps:c.textTransform};})()`) };
}

test('by hand: a typeface, capitals and the height of the letters; a corner takes them along and a side does not; one step back each, kept, and so on a TV', { timeout: 240000 }, async (t) => {
  const s = await open(t, { brain: true });
  if (!s) return;
  const { p, up, fold, look, at, rest, toast, field, seen } = await gate(s);
  const id = 'gate0-flight', before = await seen(id);
  await p.click(on(id)); await fold('letters'); assert.equal(await p.js(`document.querySelector('#easyPanel [data-font=""]').getAttribute('aria-pressed')`), 'true');
  await p.click('#easyPanel [data-font="possibility"]'); const was = await at(id, (m) => m.props.font === 'possibility'); assert.equal((await seen(id)).face, 'Possibility');
  // the airport's again: nothing is left of it
  await p.click('#easyPanel [data-font=""]'); await at(id, (m) => m.props.font === undefined); assert.deepEqual(await seen(id), before); await p.click('#easyPanel [data-font="possibility"]'); await at(id, (m) => m.props.font === 'possibility');
  // the height: with the buttons, and typed
  const high = await field(); assert.equal(high, Math.round(was.props.size * 19.2));
  await p.click('#easyPanel [data-letters="-1"]'); await at(id, (m) => m.props.size < was.props.size); assert.equal(await field(), high - 2);
  await p.type('[data-letters-size]', '60'); await p.key('Enter'); let now = await at(id, (m) => Math.abs(m.props.size - 3.13) < 0.01); assert.deepEqual(now.layout, was.layout, 'the box stays'); assert.ok(Math.abs((await seen(id)).size - 3.13) < 0.05);
  // higher than its box: the box makes room, round the same middle; wider than its box: it says so
  await p.type('[data-letters-size]', '400'); await p.key('Enter'); now = await at(id, (m) => m.props.size > 20); assert.ok(now.layout.h > was.layout.h && Math.abs(now.layout.y + now.layout.h / 2 - was.layout.y - was.layout.h / 2) < 0.3, JSON.stringify(now.layout)); assert.match(await toast(), /too small for letters this high/); assert.ok((await seen(id)).size < 20);
  const wide = now.props.size; await p.click('#easyPanel [data-letters="1"]'); assert.match(await toast(), /Its box is full/); assert.equal((await at(id)).props.size, wide);
  // (one less is less than what is seen, and the panel says that its box is full)
  await up(); await rest(); await p.click(on(id)); await fold('letters'); assert.match(await p.js(`document.querySelector('#easyPanel').innerText`), /Smaller on the picture now: its box is full/); const full = (await seen(id)).size; await p.click('#easyPanel [data-letters="-1"]'); now = await at(id, (m) => m.props.size < 20); assert.ok(now.props.size < full && now.props.size > full - 0.3, full + ' ' + now.props.size);
  await up(); await rest(); await p.click(on(id)); await fold('letters'); assert.doesNotMatch(await p.js(`document.querySelector('#easyPanel').innerText`), /its box is full/); await p.click('#easyUndo'); await at(id, (m) => m.props.size > 20);
  await p.click('#easyUndo'); now = await at(id, (m) => m.props.size < 4); assert.deepEqual(now.layout, was.layout, 'one step back');
  // a corner: box and letters alike; a side: the box alone
  await up(); await p.click(on(id)); await rest(); const from = await at(id); await p.drag('.cm-frame [data-handle="se"]', -60, -20); now = await at(id, (m) => m.layout.w < from.layout.w - 1); const by = now.layout.w / from.layout.w;
  assert.ok(Math.abs(now.layout.h / from.layout.h - by) < 0.02 && Math.abs(now.props.size / from.props.size - by) < 0.02, JSON.stringify([from, now])); assert.deepEqual([now.layout.x, now.layout.y], [from.layout.x, from.layout.y]);
  await rest(); await p.drag('.cm-frame [data-handle="e"]', 50, 0); const side = await at(id, (m) => m.layout.w > now.layout.w + 1); assert.deepEqual([side.props.size, side.layout.h], [now.props.size, now.layout.h]);
  // capitals, here and not in another look
  await up(); await p.click(on('gate0-city')); await fold('letters'); await p.click('#easyPanel [data-onoff="uppercase"]'); await at('gate0-city', (m) => m.props.uppercase === true); const large = (await seen('gate0-city')).says; assert.equal(large, large.toUpperCase());
  // (all of its words: the minutes behind a number too)
  const words = (id) => p.js(`document.querySelector('${on(id)}').textContent`), minutes = await words('gate0-countdown'); assert.match(minutes, /\d.*[a-z]/);
  await up(); await p.click(on('gate0-countdown')); await fold('letters'); await p.click('#easyPanel [data-onoff="uppercase"]'); await at('gate0-countdown', (m) => m.props.uppercase === true); assert.equal(await words('gate0-countdown'), minutes.toUpperCase());
  await up(); await look('gate-cancelled'); await p.click(on('gate0-city')); await fold('letters'); await p.click('#easyPanel [data-onoff="uppercase"]'); await p.click('#easyPanel [data-font="bricolage"]');
  let doc = await p.doc((d) => ((d.scenes.find((x) => x.id === 'gate-cancelled').overrides['gate0-city'] || {}).props || {}).font === 'bricolage'); assert.equal(doc.scenes.find((x) => x.id === 'gate-cancelled').overrides['gate0-city'].props.uppercase, false); assert.match((await seen('gate0-city')).face, /^Bricolage/);
  // a typeface off again in a look where the usual one has it: that is written down
  await up(); await p.click(on(id)); await fold('letters'); await p.click('#easyPanel [data-font=""]'); doc = await p.doc((d) => ((d.scenes.find((x) => x.id === 'gate-cancelled').overrides[id] || {}).props || {}).font === 'airport'); assert.equal((await seen(id)).face, before.face);
  await up(); await look('default'); assert.equal((await seen(id)).face, 'Possibility'); assert.equal((await seen('gate0-city')).says, large);
  // the clock: at the left, thin, its date in yellow
  await p.click(on('gate0-clock')); await p.click('#easyPanel [data-onoff="showDate"]'); await p.click('#easyPanel [data-swatch="dateColor"][data-colour="#f9c20b"]'); await p.click('#easyPanel [data-choice="lineUp"][data-value="left"]'); await p.click('#easyPanel [data-choice="clock-thick"][data-value="400"]');
  const clock = await at('gate0-clock', (m) => m.props.thick === 400); assert.deepEqual([clock.props.dateColor, clock.props.lineUp], ['#f9c20b', 'left']);
  const date = await p.js(`(function(){var m=document.querySelector('${on('gate0-clock')}'),d=m.querySelector('small').getBoundingClientRect(),b=m.getBoundingClientRect();return [getComputedStyle(m.querySelector('small')).color,d.bottom<=b.bottom+1.5,Math.abs(d.left-m.querySelector('b').getBoundingClientRect().left)<2]})()`); assert.deepEqual(date, ['rgb(249, 194, 11)', true, true], 'whole, and under the time');
  // taken apart its time and its date keep all of that; and one step back
  await fold('letters'); await p.click('#easyPanel [data-font="cabinet"]'); await at('gate0-clock', (m) => m.props.font === 'cabinet'); await p.click('#easyPanel [data-easy="pieces"]'); doc = await p.doc((d) => d.modules.some((m) => m.id === 'gate0-clock__date'));
  const its = (role) => doc.modules.find((m) => m.id === 'gate0-clock__' + role).props; assert.deepEqual([its('time').font, its('time').lineUp, its('time').thick, its('date').font, its('date').lineUp], ['cabinet', 'left', 400, 'cabinet', 'left']);
  await p.click('#easyUndo'); await at('gate0-clock', (m) => !!m); await p.click(on('gate0-clock')); await fold('letters'); await p.type('[data-letters-size]', '300'); await p.key('Enter'); await at('gate0-clock', (m) => m.props.size > 15);
  await p.saved(); doc = (await s.design((await p.doc()).id)).document; assert.deepEqual([doc.modules.find((m) => m.id === id).props.font, doc.modules.find((m) => m.id === 'gate0-clock').props.lineUp, doc.modules.find((m) => m.id === 'gate0-clock').props.size], ['possibility', 'left', 15.63], 'the airport keeps it');
  await p.click('#easyPutOn'); await p.click('[data-tv-code="GATE44"]'); await p.click('#easyDialog .easy-go'); await p.title('Done'); await p.click('#easyDialog button');
  const tv = await s.tv('GATE44', '10:00:00'); await tv.until('the typeface', `[].some.call(document.querySelectorAll('[data-module-id="gate0-flight"] [data-fit]'),function(n){return /^.?Possibility/.test(getComputedStyle(n).fontFamily)})`);
  assert.deepEqual(s.errors, []);
});

test('by hand: words, a clock and a number that fill their box, in each typeface and in the nine languages: whole words, all inside, and no larger would do', { timeout: 240000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const { p } = await gate(s);
  const said = { en: 'Please have your boarding pass ready', fr: 'Veuillez préparer votre carte d’embarquement', es: 'Tenga lista su tarjeta de embarque', de: 'Bitte halten Sie Ihre Bordkarte bereit', it: 'Tenga pronta la carta d’imbarco', pt: 'Tenha o seu cartão de embarque pronto', ja: '搭乗券をご用意ください', zh: '请准备好您的登机牌', ar: 'يرجى تجهيز بطاقة الصعود' };
  const doc = Schema.newDocument({ airport: AIR, family: 'gids', fromEmpty: true, name: 'New', id: 'fills' });
  const add = (id, type, props, layout) => doc.modules.push(Schema.normalizeModule({ id, type, enabled: true, props, layout }, 'gids', doc.modules.length));
  add('wide', 'text', { text: said, uppercase: false, fitFull: true }, { x: 4, y: 4, w: 60, h: 12 }); add('tall', 'text', { text: said, uppercase: false, fitFull: true }, { x: 4, y: 20, w: 24, h: 60 });
  add('clock', 'clock', { fitFull: true }, { x: 34, y: 20, w: 40, h: 24 }); add('time', 'flight-piece', { shows: 'gate', only: 'bare', fitFull: true }, { x: 34, y: 50, w: 20, h: 40 });
  assert.ok(doc.modules.every((m) => Schema.fillsFull(m.type, m.props)));
  // (every typeface in one language, and every language in two typefaces)
  const turns = FONTS.map((font) => ['en', font]).concat(NINE.flatMap((language) => ['orion-nord', 'possibility'].map((font) => [language, font])));
  const shown = { rows: { departures: ROWS, arrivals: [] }, dates: Object.fromEntries(NINE.map((language) => [language, new Intl.DateTimeFormat(language, { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' }).format(NOON)])) };
  await p.js(`window.__d=JSON.parse(${asText(JSON.stringify({ doc, turns, shown, air: AIR, noon: NOON }))});true`);
  const out = await p.js(`(async function(){
    var d=window.__d,R=window.OrionStudioRender,host=document.createElement('div');host.className='display-canvas';host.style.cssText='position:fixed;left:0;top:0;width:1280px;height:720px;z-index:99;background:#000;container-type:inline-size;--canvas-w:1920';document.body.appendChild(host);
    var bad=[];
    for(var i=0;i<d.turns.length;i++){
      var language=d.turns[i][0],font=d.turns[i][1];d.doc.modules.forEach(function(m){m.props.font=font;});
      host.innerHTML=R.canvasHTML(d.doc,{family:'gids',airport:d.air,language:language,languages:[language],direction:language==='ar'?'rtl':'ltr',strictWords:true,nowMs:d.noon,flightNowMs:d.noon,screenShape:{width:1920,height:1080},rows:d.shown.rows,clock:{time:'12:58pm',time24:'12:58',date:d.shown.dates[language],minutes:778}});
      await document.fonts.ready;R.fitText(host);
      [].forEach.call(host.querySelectorAll('[data-fit-full]'),function(n){
        var m=n.closest('.canvas-module'),b=m.getBoundingClientRect(),size=parseFloat(getComputedStyle(n).fontSize),over=function(slack){var r=document.createRange();r.selectNodeContents(n);var w=r.getBoundingClientRect();return Math.max(b.left-w.left,w.right-b.right,(b.top-w.top)-slack,(w.bottom-b.bottom)-slack,n.scrollWidth-n.clientWidth);};
        var name=[language,font,m.dataset.moduleId,Math.round(size*10)/10].join(' ');
        if(over(size/3)>1.5)bad.push(name+' past its box by '+Math.round(over(size/3)));
        var start=parseFloat(n.getAttribute('data-fit-from'))*12.8;
        if(size<start*0.98){n.style.fontSize=size*1.12+'px';if(over(0)<=0&&n.scrollHeight<=n.clientHeight)bad.push(name+' could be larger');n.style.fontSize=size+'px';}
      });
    }
    host.remove();return bad;})()`);
  assert.deepEqual(out, []); assert.deepEqual(s.errors, []);
});

test('by hand: filled and back; taken apart each thing keeps its letters; one typeface for several; a colour of the airport is there for the next part', { timeout: 240000 }, async (t) => {
  const s = await open(t, { brain: true });
  if (!s) return;
  const { p, up, fold, choose, at, toast, seen } = await gate(s);
  await p.click(on('gate0-clock')); const before = (await seen('gate0-clock')).size; await choose('size', 'box'); await at('gate0-clock', (m) => m.props.fitFull === true); assert.equal(await p.js(`!!document.querySelector('[data-letters-size]')`), false, 'its box says how large');
  await choose('size', 'small'); await at('gate0-clock', (m) => m.props.fitFull === undefined); assert.ok((await seen('gate0-clock')).size < before);
  // a card in a typeface of its own, taken apart: the title and the number have it, and the number can fill its place
  await up(); await p.click(on('gate0-time')); await fold('letters'); await p.click('#easyPanel [data-font="bricolage"]'); await at('gate0-time', (m) => m.props.font === 'bricolage'); await p.click('#easyPanel [data-easy="pieces"]');
  const apart = (await p.doc((d) => d.modules.some((m) => m.id === 'gate0-time__value'))).modules.filter((m) => /^gate0-time__/.test(m.id) && m.type !== 'box'); assert.ok(apart.length >= 2 && apart.every((m) => m.props.font === 'bricolage'), JSON.stringify(apart.map((m) => m.props)));
  const number = (await seen('gate0-time__value')).size; await p.click(on('gate0-time__value')); await p.js(`(function(){var u=document.querySelector('#easyPanel [data-onoff="fitFull"]');if(!u)document.querySelector('${on('gate0-time__value')}').dispatchEvent(new MouseEvent('click'));})()`);
  await p.click(on('gate0-time__value')); await p.click('#easyPanel [data-onoff="fitFull"]'); await at('gate0-time__value', (m) => m.props.fitFull === true); assert.ok((await seen('gate0-time__value')).size >= number * 0.97);
  // words of our own, in capitals and not
  await up(); await up(); await p.click('#easyPanel [data-easy-add="text"]'); const words = (await p.doc((d) => d.modules.some((m) => m.type === 'text'))).modules.find((m) => m.type === 'text').id;
  for (const value of [undefined, false]) { await fold('letters'); await p.click('#easyPanel [data-onoff="uppercase"]'); await at(words, (m) => m.props.uppercase === value); assert.equal((await seen(words)).caps, value === false ? 'none' : 'uppercase'); }
  await p.click('#easyPanel [data-easy="delete"]'); await p.doc((d) => !d.modules.some((m) => m.type === 'text'));
  // several
  await up(); await up(); await p.key('a', 4); await fold('many-letters'); assert.equal(await p.js(`document.querySelectorAll('#easyPanel [data-many-font][aria-pressed="true"]').length`), 0, 'they have not one and the same');
  await p.click('#easyPanel [data-many-font="cabinet"]'); let doc = await p.doc((d) => d.modules.some((m) => m.props.font === 'cabinet')); const has = doc.modules.filter((m) => m.props.font === 'cabinet').map((m) => m.type); assert.ok(has.includes('clock') && has.includes('flight-piece')); assert.ok(doc.modules.every((m) => !m.props.font || Schema.LETTERS.font.includes(m.type))); assert.ok(!doc.modules.some((m) => m.props.shows === 'logo' && m.props.font));
  await p.click('#easyPanel [data-many-font=""]'); doc = await p.doc((d) => !d.modules.some((m) => m.props.font)); await p.click('#easyUndo'); await p.doc((d) => d.modules.some((m) => m.props.font === 'cabinet'));
  // a colour of our own: kept for the airport, and offered with the next part
  await up(); await p.click(on('gate0-city')); assert.equal(await p.js(`document.querySelectorAll('#easyPanel [data-kit-colour]').length`), 0, 'one of the usual colours is not to be kept');
  await p.js(`(function(n){n.value='#12ab9f';n.dispatchEvent(new Event('input',{bubbles:true}));n.dispatchEvent(new Event('change',{bubbles:true}));})(document.querySelector('#easyPanel [data-any-colour="color"]'))`);
  await p.click('#easyPanel [data-kit-colour="#12ab9f"]'); await p.until('it is kept', `document.querySelectorAll('#easyPanel [data-swatch="color"][data-colour="#12ab9f"][aria-pressed="true"]').length===1`); assert.match(await toast(), /one of your colours/);
  await up(); await p.click(on('gate0-flight')); await p.click('#easyPanel [data-swatch="color"][data-colour="#12ab9f"]'); await at('gate0-flight', (m) => m.props.color === '#12ab9f');
  await p.click('#easyPanel [data-kit-colour="#12ab9f"]'); await p.until('it is out', `document.querySelectorAll('#easyPanel [data-swatch="color"][data-colour="#12ab9f"]').length===0`); assert.equal((await at('gate0-flight')).props.color, '#12ab9f', 'nothing on the screen changes');
  assert.deepEqual(s.errors, []);
});

test('by hand: letters far too high stay whole words; the date goes along with its clock; one less is one less also where there is no flight; the colours of others stay', { timeout: 240000 }, async (t) => {
  const s = await open(t, { brain: true });
  if (!s) return;
  const { p, up, fold, look, at, rest, toast, field } = await gate(s);
  // how far the words of a part pass it, in pixels of the screen it is on
  const past = (id) => `(function(){var w=document.querySelector('${on(id)}'),r=document.createRange(),b=w.getBoundingClientRect();r.selectNodeContents(w);var a=r.getBoundingClientRect();return Math.round(Math.max(b.left-a.left,a.right-b.right))})()`;
  const words = async (id, high) => { await up(); await rest(); await p.click(on(id)); await fold('letters'); await p.type('[data-letters-size]', String(high)); await p.key('Enter'); return at(id, (m) => m.props.size > 15); };
  await p.click('#easyPanel [data-easy-add="text"]'); const text = (await p.doc((d) => d.modules.some((m) => m.type === 'text'))).modules.find((m) => m.type === 'text').id;
  await words(text, 400); assert.match(await toast(), /too small for letters this high/); assert.ok(await p.js(past(text)) <= 2, 'the words are whole');
  await p.click('#easyUndo'); await at(text, (m) => m.props.size < 15);
  await up(); await rest(); await p.click(on('gate0-clock')); await p.click('#easyPanel [data-onoff="showDate"]'); await at('gate0-clock', (m) => m.props.showDate !== false);
  const clock = await words('gate0-clock', 400); assert.ok(clock.props.dateShare > 0.1 && clock.props.dateShare < 1, JSON.stringify(clock.props)); assert.ok(await p.js(past('gate0-clock')) <= 2, 'the time and the date are whole');
  const parts = (where) => where.js(`(function(){var m=document.querySelector('${on('gate0-clock')}');return [parseFloat(getComputedStyle(m.querySelector('b')).fontSize),parseFloat(getComputedStyle(m.querySelector('small')).fontSize)]})()`);
  // smaller again, by a corner: the date too, and both inside
  await p.click('#easyUndo'); await at('gate0-clock', (m) => m.props.size < 10 && !m.props.dateShare); await up(); await rest(); await p.click(on('gate0-clock')); await rest();
  const was = await parts(p); await p.drag('.cm-frame [data-handle="se"]', 60, 30); await at('gate0-clock', (m) => !!m.props.dateShare); const now = await parts(p); assert.ok(now[1] > was[1] * 1.02 && now[0] > was[0] * 1.02, JSON.stringify([was, now])); assert.ok(await p.js(past('gate0-clock')) <= 2);
  // no flight: only the name of the piece stands there, and its letters are not cut
  await up(); await p.click('.easy-under-picture button', 'No flight'); await p.until('no flight', `!!document.querySelector('${on('gate0-city')} .fx-piece-none')`); await p.click(on('gate0-city')); await fold('letters');
  const high = await field(); assert.doesNotMatch(await p.js(`document.querySelector('#easyPanel').innerText`), /its box is full/); await p.click('#easyPanel [data-letters="-1"]'); await p.until('two less', `Number(document.querySelector('[data-letters-size]').value)===${high - 2}`);
  await p.click('#easyPanel [data-letters="1"]'); await p.until('and two more', `Number(document.querySelector('[data-letters-size]').value)===${high}`);
  // a colour added here, and one that somebody else added since this page was opened
  const add = await s.staff('PUT', '/api/studio/kit/YQM', { colour: '#abcdef', keep: true }); assert.equal(add.status, 200);
  await up(); await rest(); await p.click(on('gate0-city')); await p.js(`(function(n){n.value='#12ab9f';n.dispatchEvent(new Event('input',{bubbles:true}));n.dispatchEvent(new Event('change',{bubbles:true}));})(document.querySelector('#easyPanel [data-any-colour="color"]'))`);
  await p.click('#easyPanel [data-kit-colour="#12ab9f"]'); await p.until('both are there', `['#abcdef','#12ab9f'].every(function(c){return document.querySelector('#easyPanel [data-swatch="color"][data-colour="'+c+'"]')})`);
  assert.deepEqual((await s.staff('GET', '/api/studio/kit/YQM')).json.colours, ['#abcdef', '#12ab9f']);
  assert.deepEqual(s.errors, []);
});
