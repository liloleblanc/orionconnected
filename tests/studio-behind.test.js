// ═══════════════════════════════════════════════════════════════════════════
// ANOTHER LOGO, AND A COLOUR OR A PICTURE BEHIND A PART (v24322): props.src of
// a logo and props.behind, in js/studio-schema.js (behindOf),
// js/studio-render.js (behindNow), js/studio.js (chooseLogoHere, keepBehind)
// and workers/fids-proxy.js (studioBehind).
//
//   the rules    the page and the server know the same
//   the server   keeps it, in every look; eight pictures; a picture that is used
//                somewhere is not deleted
//   on a TV      words are read on any picture and any colour; a status that is
//                covered is still said
//   by hand      a logo is changed and pictures are put in, in a browser, and it
//                is so on a TV
//
// Nothing leaves this process. The last one is skipped with no Chrome.
// ═══════════════════════════════════════════════════════════════════════════
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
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

const plain = (value) => JSON.parse(JSON.stringify(value));
const AIR = { id: 'yqm', iata: 'YQM', name: 'Greater Moncton', timezone: 'America/Moncton', siteHost: 'yqm.orionconnected.com' };
const STORE = /R2_PUBLIC_BASE = "([^"]+)"/.exec(WORKER)[1] + '/media-library/';
const PHOTO = '/logos/cities/YOW.jpg', NOON = Date.UTC(2026, 5, 10, 16, 0);

// the rule of the server as it stands in its source
const server = (() => {
  const from = WORKER.indexOf('function studioPicture(v, where)'), to = WORKER.indexOf('__name(studioPicture, "studioPicture");');
  const its = WORKER.indexOf('const STUDIO_BEHIND = {'), end = WORKER.indexOf('__name(studioBehind, "studioBehind");');
  assert.ok(from > 0 && to > from && its > 0 && end > its, 'the worker has the rule');
  const line = (name) => new RegExp('\\n(?:const|var) ' + name + ' = [^\\n]+').exec(WORKER)[0];
  return vm.runInNewContext('(function(){function studioRefuse(msg){throw new Error(msg);}' + line('R2_PUBLIC_BASE') + line('STUDIO_ASSET_PATH_RE') + line('STUDIO_R2_RE') + line('STUDIO_ROW_COLOUR_RE') + '\n' +
    WORKER.slice(from, to) + WORKER.slice(its, end) + 'return {STUDIO_BEHIND:STUDIO_BEHIND,studioBehind:studioBehind};})()');
})();
const kept = (type, value) => { try { return plain(server.studioBehind(value, type, 'Module 1')); } catch (e) { return e.message; } };

const gate = (status) => [['AC 8821', 'Toronto (YYZ)', '4', '2:00 PM', status || 'On time']];
const context = (more) => Object.assign({ family: 'gids', airport: AIR, language: 'en', languages: ['en'], direction: 'ltr', strictWords: true, nowMs: NOON, flightNowMs: NOON, screenShape: { width: 1920, height: 1080 },
  rows: { departures: gate(), arrivals: [] }, clock: { time: '1:00pm', time24: '13:00', date: '', minutes: 780 } }, more);
const part = (type, props, more) => Object.assign({ id: 'p-' + type, type, enabled: true, order: 1, props: props || {}, layout: { x: 5, y: 5, w: 40, h: 40 } }, more);
const drawn = (type, props, more) => Render.moduleHTML(part(type, props), context(more));
const empty = (family, id, modules) => Object.assign(Schema.newDocument({ airport: AIR, family, fromEmpty: true, name: 'New', id }), { modules: modules || [] });
const light = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4))).reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a, b) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const mixed = (a, b, part) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - part) + parseInt(b.slice(i, i + 2), 16) * part).toString(16).padStart(2, '0')).join('');
const contrast = (a, b) => { const x = light(a), y = light(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
// white under the shade: the brightest a photo can be there
const brightest = (shade) => '#' + [6, 16, 31].map((dark) => Math.round(255 + (dark - 255) * shade / 100).toString(16).padStart(2, '0')).join('');
const shadeOf = (html) => { const m = /linear-gradient\(rgba\(6,16,31,([\d.]+)\)/.exec(html); return m ? Math.round(Number(m[1]) * 100) : 0; };
const inkOf = (html) => (/[;"]color:(#[0-9a-f]{6})/i.exec(html) || [])[1];

// ═══ THE RULES ════════════════════════════════════════════════════════════

test('the page and the server know the same: which parts, which nine places, how dark, how many pictures', () => {
  assert.deepEqual(plain(server.STUDIO_BEHIND), plain(Schema.BEHIND));
  const all = ['box', 'text', 'clock', 'flight-piece', 'logo', 'flight-table', 'claim-table'];
  const values = ['none', null, '', 7, 'dark', [], {}, { colour: '#0B2545' }, { colour: 'red' }, { colour: '#fff' }, { colour: '#0b2545ff' }, { colour: 7 }, { picture: PHOTO }, { picture: STORE + 'a.png' }, { picture: PHOTO, shade: 72, focus: 'sw', more: 1 },
    { picture: PHOTO, colour: '#0b2545' }, { picture: PHOTO, shade: 400 }, { picture: PHOTO, shade: 64.6 }, { picture: PHOTO, focus: 'ne' }, { picture: '' , colour: '#FFFFFF' }];
  const refused = [{ picture: PHOTO, shade: '60' }, { picture: PHOTO, focus: 'middle' }, { picture: 'https://elsewhere.invalid/a.png' }, { picture: 'data:image/png;base64,AA' }, { picture: 'javascript:alert(1)' }, { picture: '/logos/../secret.png' }, { picture: 7 }, 'dark', 7, [], {}, { colour: 'red' }, { colour: '#fff' }, { colour: '#0b2545ff' }, { colour: 7 }];
  for (const type of all) for (const value of values) {
    const said = value === null || value === '' ? 'none' : kept(type, value), page = plain(Schema.behindOf(type, { behind: value }));
    // what the server keeps is what the page draws; what it refuses the page does not draw
    if (said && typeof said === 'object') { const again = plain(Schema.behindOf(type, { behind: said })); assert.deepEqual(again, page, type + ' ' + JSON.stringify(value)); assert.ok(page, type + ' ' + JSON.stringify(value)); }
    else if (said === 'none') assert.equal(page, null);
    else assert.equal(page, null, type + ' draws what the server refuses: ' + JSON.stringify(value));
  }
  for (const value of refused) assert.equal(typeof kept('text', value), 'string', JSON.stringify(value));
  // a box has its own colour; no other part has either of them
  assert.match(kept('box', { colour: '#0b2545' }), /a box has its own colour/); assert.match(kept('weather', { picture: PHOTO }), /cannot have/); assert.equal(Schema.behindOf('flight-table', { behind: { picture: PHOTO } }), null);
  assert.deepEqual(kept('text', { picture: PHOTO, shade: 64.6, more: 1 }), { picture: PHOTO, shade: 65 }); assert.deepEqual(kept('text', { colour: '#0B2545' }), { colour: '#0b2545' });
});

// ═══ ON A TV ══════════════════════════════════════════════════════════════

test('words are read on any picture: it is never lighter than they can bear, whatever the design says', () => {
  for (const shade of [undefined, 0, 30, 60, 72, 90]) for (const [type, props] of [['text', { text: { en: 'Hello' } }], ['clock', {}], ['flight-piece', { shows: 'city' }], ['flight-piece', { shows: 'flight' }], ['flight-piece', { shows: 'status' }]]) for (const color of [undefined, '#ffffff', '#f9c20b', '#000000', '#0b2545', '#d64545', '#808080']) {
    const html = drawn(type, Object.assign({}, props, color ? { color } : {}, { behind: Object.assign({ picture: PHOTO }, shade === undefined ? {} : { shade }) })), at = shadeOf(html), ink = inkOf(html);
    assert.ok(at >= (props.shows === 'status' ? 85 : 60), type + ' ' + shade + ' is ' + at);
    assert.ok(ink, type + ' has an ink'); assert.ok(contrast(ink, brightest(at)) >= 3, [type, props.shows, color, ink, at].join(' '));
    assert.ok(light(ink) > light(brightest(at)), 'light words on a picture');
    assert.match(html, /mod-surface-own/); assert.match(html, /url\(&quot;\/logos\/cities\/YOW\.jpg&quot;\) 50% 50%\/cover no-repeat #0c1b2d/, 'and the dark ground where it does not come');
  }
  // the colours of a status are kept: late and cancelled are seen from far
  for (const [status, tint] of [['On time', 'good'], ['Delayed', 'warn'], ['Cancelled', 'bad']]) {
    const html = drawn('flight-piece', { shows: 'status', behind: { picture: PHOTO } }, { rows: { departures: gate(status), arrivals: [] } });
    assert.match(html, new RegExp('status-' + tint), status);
    const ink = inkOf(html) || '#ffffff'; assert.ok(contrast(ink, brightest(85)) >= 3, status + ' ' + ink);
  }
});

test('words are read on any colour staff put behind them, and keep their own colour where it can be read', () => {
  const grounds = ['#ffffff', '#f9c20b', '#8ecae6', '#2f8df4', '#1fa65a', '#d64545', '#0b2545', '#000000', '#808080'];
  for (const ground of grounds) for (const [type, props] of [['text', { text: { en: 'Hello' } }], ['clock', {}], ['flight-piece', { shows: 'city' }], ['flight-piece', { shows: 'status' }]]) for (const color of [undefined, ...grounds]) {
    const html = drawn(type, Object.assign({}, props, color ? { color } : {}, { behind: { colour: ground } })), ink = inkOf(html);
    assert.ok(html.includes('background:' + ground + ';'), type + ' on ' + ground);
    assert.ok(contrast(ink, ground) >= 3, [type, props.shows, color, 'on', ground, 'is', ink].join(' '));
    if (color && type !== 'flight-piece' && contrast(color, ground) >= 3) assert.equal(ink, color, 'theirs is kept');
  }
  // the editor says so with the same ink
  assert.equal(Render.inkBehind(part('text', { behind: { colour: '#ffffff' } }), '#ffffff'), inkOf(drawn('text', { text: { en: 'Hello' }, behind: { colour: '#ffffff' } })));
});

test('a picture in a box lies over its colour, as dark as staff want it, with its corners and its slant', () => {
  const html = drawn('box', { fill: '#d64545', radius: 4, skew: 10, opacity: 80, behind: { picture: PHOTO, shade: 0, focus: 'ne' } });
  assert.match(html, /fx-boxfill" style="background:url\(&quot;\/logos\/cities\/YOW\.jpg&quot;\) 100% 0\/cover no-repeat #d64545;opacity:0\.8;border-radius:4cqw;transform:skewX\(10deg\)/);
  assert.equal(shadeOf(drawn('box', { behind: { picture: PHOTO, shade: 72 } })), 72); assert.doesNotMatch(drawn('box', { fill: '#d64545', behind: { colour: '#0b2545' } }), /0b2545/);
  // an address that is none is never written into the page
  for (const bad of ['//elsewhere.invalid/a.png', 'javascript:alert(1)', '/logos/a.png");}</style>', '/logos/../a.png?alert']) for (const type of ['box', 'text']) assert.doesNotMatch(drawn(type, { text: { en: 'Hello' }, behind: { picture: bad } }), /elsewhere|alert|<\/style>/, type + ' ' + bad);
  // the piece of a flight that says nothing now has no ground of its own
  assert.doesNotMatch(drawn('flight-piece', { shows: 'city', behind: { picture: PHOTO } }, { rows: { departures: [], arrivals: [] } }), /url\(|mod-surface-own/);
});

test('the name of who took a photo goes with it, wherever staff put it', () => {
  const City = require('../fids-current/js/studio-city.js'), owed = Object.keys(SHARED.FIDS_SHARED_CITY).map((code) => '/logos/cities/' + code + '.jpg').find((src) => City.creditOf(src));
  assert.ok(owed, 'some photos ask for the name');
  for (const [type, props] of [['image', { src: owed }], ['box', { behind: { picture: owed } }], ['text', { text: { en: 'Hello' }, behind: { picture: owed } }], ['clock', { behind: { picture: owed } }], ['flight-piece', { shows: 'flight', behind: { picture: owed } }],
    ['logo', { behind: { picture: owed } }], ['logo', { src: owed }], ['flight-piece', { shows: 'logo', behind: { picture: owed } }], ['advertisement', { images: [owed] }], ['advertisement', { images: [owed], headline: { en: 'Sun' } }]]) {
    const html = drawn(type, props); assert.equal(html.split('fx-photo-credit').length, 2, type); assert.ok(html.includes(City.creditOf(owed).who), type);
  }
  assert.doesNotMatch(drawn('image', { src: '/logos/brand/orion-connected-color.svg' }), /credit/);
  // behind the whole screen; and a name keeps its own direction in Arabic
  const screen = empty('fids', 'credit'); screen.canvas.backgroundImage = owed; assert.match(Render.canvasHTML(screen, context({ family: 'fids' })), /cm-backdrop[^>]*><small class="fx-photo-credit/);
  assert.ok(drawn('image', { src: owed }, { language: 'ar', direction: 'rtl' }).includes('<bdi>' + City.creditOf(owed).who + '</bdi>'));
  // it has a line of its own: words keep off it, and a card works its sizes out without it
  assert.match(drawn('text', { text: { en: 'Hello' }, behind: { picture: owed } }), /class="canvas-module[^"]* has-credit/); assert.doesNotMatch(drawn('text', { text: { en: 'Hello' }, behind: { picture: PHOTO } }), City.creditOf(PHOTO) ? /nothing/ : /has-credit/);
  const size = (picture) => Number(/fx-piece-value"[^>]*font-size:([\d.]+)cqw/.exec(drawn('flight-piece', { shows: 'gate', fitBox: true, behind: { picture } }))[1]); assert.ok(size(owed) < size('/logos/brand/orion-connected-color.svg'));
  // the one photo whose name the Studio does not have is not offered
  assert.deepEqual(['YYT-night', 'YYT', 'YUL-night'].map((code) => City.isOffered('/logos/cities/' + code + '.jpg')), [false, true, true]);
});

test('what stands on a picture or a colour that staff put under it is read there too', () => {
  const on = (background, under, props, row, more) => Render.canvasHTML(Object.assign(empty('gids', 'under', [Object.assign(under, { id: 'under', order: 1, layout: { x: 5, y: 5, w: 60, h: 60 } }), part('flight-piece', props, { id: 'over', order: 2, layout: { x: 10, y: 10, w: 40, h: 20 } })]), { canvas: Object.assign({ width: 1920, height: 1080 }, background) }), context(Object.assign({ rows: { departures: row || gate(), arrivals: [] } }, more)));
  const ink = (html) => /data-module-id="over"[\s\S]*?;color:(#[0-9a-f]{6})/i.exec(html)[1].toLowerCase(), tint = (html) => (/data-module-id="over"[\s\S]*?fx-piece-value[^>]*style="color:(#[0-9a-f]{6})/i.exec(html) || [])[1];
  const dark = (least) => mixed('#ffffff', '#06101f', least), photo = (shade) => part('box', { behind: { picture: PHOTO, shade } });
  // on a pale screen, over a dark picture: light words, and the light colours of a status
  assert.equal(ink(on({ background: '#f2f4f7' }, photo(85), { shows: 'city' })), '#ffffff');
  for (const [status, colour] of [['Cancelled', '#ff6b6e'], ['Final call', '#39d98f']]) { const html = on({ background: '#f2f4f7' }, photo(85), { shows: 'status' }, gate(status)); assert.equal(tint(html), colour); assert.doesNotMatch(html, /cm-always/); }
  // as dark as words can bear, no colour of a status is: it is in the colour of the words
  assert.equal(tint(on({ background: '#f2f4f7' }, photo(60), { shows: 'status' }, gate('Cancelled'))), '#ffffff'); assert.ok(ratio('#ffffff', dark(0.6)) >= 4.5);
  // and behind the screen the colour of a pale airline: the same
  const pale = on({ background: '#0b2545', backgroundFrom: 'airline' }, photo(85), { shows: 'city' }, [['SQ 21', 'Toronto (YYZ)', '4', '2:00 PM', 'On time']]); assert.equal(ink(pale), '#ffffff');
  // over words with white behind them
  const white = () => part('text', { text: { en: ' Hello' }, behind: { colour: '#ffffff' } });
  assert.equal(ink(on({ background: '#0b2545' }, white(), { shows: 'city' })), '#0b2545'); assert.equal(tint(on({ background: '#0b2545' }, white(), { shows: 'status' }, gate('Cancelled'))), '#b3202a');
  // a colour they gave it is kept where it can be read, and the editor says so where it cannot
  assert.equal(ink(on({ background: '#0b2545' }, photo(85), { shows: 'city', color: '#f9c20b' })), '#f9c20b'); assert.equal(ink(on({ background: '#0b2545' }, white(), { shows: 'city', color: '#f9c20b' })), '#0b2545');
  const doc = empty('gids', 'asked', [Object.assign(white(), { id: 'under', order: 1 }), part('flight-piece', { shows: 'city', color: '#f9c20b' }, { id: 'over', order: 2 })]), asked = (id, wanted) => Render.inkBehind({ id }, wanted, doc, context({ scene: 'default' }));
  assert.deepEqual([asked('over', '#f9c20b'), asked('over', '#0b2545')], ['#0b2545', '#0b2545']); doc.modules.shift(); assert.equal(asked('over', '#0b2545'), '#0b2545', 'with nothing under it, what staff see is what they chose');
  // on a picture that is not dark nobody can say: a cancelled flight is said across the screen
  for (const [under, props, band] of [[photo(0), { shows: 'status' }, true], [photo(0), { shows: 'status', surface: 'solid' }, false], [photo(0), { shows: 'status', surface: 'glass' }, false], [photo(60), { shows: 'status' }, false], [part('box', { fill: '#0b2545' }), { shows: 'status' }, false]]) assert.equal(/cm-always is-cancelled/.test(on({ background: '#0b2545' }, under, props, gate('Cancelled'))), band, JSON.stringify([under.props, props]));
});

test('another logo in one place: that picture, white only for the airport, and nothing at all when it does not come', () => {
  const other = '/logos/airlines/canadian/porter.svg', html = drawn('logo', { src: other, align: 'right' });
  assert.match(html, /<img src="\/logos\/airlines\/canadian\/porter\.svg"[^>]*object-position:right center/); assert.match(html, /is-own/); assert.doesNotMatch(html, /fx-company-name/, 'the airport is not named for a sponsor');
  // the white of the usual logo is not put on the one they chose, were it the airport's own in colour
  const mark = '/logos/airports/mark-CYQM-colour.svg'; assert.match(drawn('logo', { white: true }), /mark-CYQM-white/); for (const src of [other, mark]) assert.equal(drawn('logo', { src, white: true }), drawn('logo', { src }), src);
  assert.match(drawn('logo', { whose: 'own', src: other }, { ownLogo: STORE + 'company.png' }), /porter\.svg/); assert.match(drawn('logo', { whose: 'own' }, { ownLogo: STORE + 'company.png' }), /company\.png/);
  assert.equal(drawn('logo', { src: 'javascript:alert(1)' }), drawn('logo', {}), 'an address that is none: the usual logo');
  assert.match(drawn('logo', { src: other, behind: { colour: '#FFFFFF' } }), /has-plate" style="background:#ffffff;"/); assert.match(drawn('logo', { src: other, behind: { picture: PHOTO, shade: 0 } }), /has-plate" style="background:url\(&quot;/);
  assert.match(drawn('flight-piece', { shows: 'logo', plate: 'white', behind: { colour: '#0b2545' } }), /has-plate" dir="ltr" style="background:#0b2545;/);
});

test('a status that is covered by what staff put behind a part is said across the screen', () => {
  const say = (over) => { const doc = empty('gids', 'gate-cover', [part('flight-piece', { shows: 'status' }, { id: 'state', order: 1, layout: { x: 10, y: 10, w: 40, h: 20 } })].concat(over ? [Object.assign(over, { id: 'over', order: 5, layout: { x: 5, y: 5, w: 60, h: 60 } })] : []));
    return /cm-always is-cancelled/.test(Render.canvasHTML(Schema.normalizeDocument(doc), context({ rows: { departures: gate('Cancelled'), arrivals: [] } }))); };
  assert.equal(say(null), false); assert.equal(say(part('box', { fill: '#0b2545', opacity: 50 })), false, 'seen through');
  assert.equal(say(part('box', { fill: '#0b254500' })), false, 'a box with no colour hides nothing'); assert.equal(say(part('box', { fill: '#0b254500', behind: { picture: PHOTO } })), true, 'but a picture in it does');  assert.equal(say(part('box', { behind: { picture: PHOTO } })), true); assert.equal(say(part('text', { text: { en: 'Hello' }, behind: { picture: PHOTO } })), true);
  assert.equal(say(part('text', { text: { en: 'Hello' }, behind: { colour: '#0b2545' } })), true); assert.equal(say(part('text', { text: { en: 'Hello' } })), false);
  // a logo they chose can be a photo; a plate and the dark ground hide as well
  assert.equal(say(part('logo', {})), false); assert.equal(say(part('logo', { src: PHOTO })), true); assert.equal(say(part('logo', { plate: 'white' })), true); assert.equal(say(part('flight-piece', { shows: 'logo', plate: 'dark' })), true); assert.equal(say(part('clock', { surface: 'solid' })), true);
  // what is not drawn hides nothing: no minutes are left of a flight that is cancelled
  assert.equal(say(part('flight-piece', { shows: 'countdown', behind: { colour: '#0b2545' } })), false); assert.equal(say(part('flight-piece', { shows: 'gate', behind: { colour: '#0b2545' } })), true);
});

// ═══ THE SERVER ═══════════════════════════════════════════════════════════

async function world() {
  const mod = await import(path.join(ROOT, 'workers', 'fids-proxy.js'));
  const m = new Map(), pass = crypto.randomBytes(12).toString('hex'), salt = crypto.randomBytes(16), tokens = {};
  const kv = { async get(k, o) { if (!m.has(k)) return null; const v = m.get(k); return (o === 'json' || (o && o.type === 'json')) ? JSON.parse(v) : v; }, async put(k, v) { m.set(k, String(v)); }, async delete(k) { m.delete(k); },
    async list(o) { const p = (o && o.prefix) || ''; return { keys: [...m.keys()].filter((k) => k.startsWith(p)).sort().map((name) => ({ name })), list_complete: true }; } };
  const env = { FIDS_USERS: kv, JWT_SECRET: crypto.randomBytes(24).toString('hex'), FIDS_ASSETS: { async put() {}, async delete() {}, async get() { return null; } } };
  for (const [name, role, airports] of [['admin', 'admin'], ['yqm', 'operator', ['YQM']]]) m.set('user:' + name, JSON.stringify(Object.assign({ password: { alg: 'pbkdf2-sha256', salt: salt.toString('base64'), iterations: 1000, hash: crypto.pbkdf2Sync(pass, salt, 1000, 32, 'sha256').toString('base64') }, role, displayName: name, createdAt: '2026-01-01T00:00:00.000Z' }, airports ? { airports } : {})));
  const call = async (method, p, body, who) => {
    const headers = { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.9' };
    if (who) headers.Authorization = 'Bearer ' + tokens[who];
    const res = await mod.default.fetch(new Request('https://fids-proxy.test' + p, { method, headers, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) }), env, { waitUntil() {}, passThroughOnException() {} });
    return { status: res.status, json: await res.json().catch(() => null) };
  };
  for (const name of ['admin', 'yqm']) tokens[name] = (await call('POST', '/auth/login', { username: name, password: pass })).json.token;
  return { m, call, save: (doc, who) => call('PUT', '/api/studio/designs/YQM/' + doc.id, { document: doc }, who || 'yqm'), read: async (id) => (await call('GET', '/api/studio/designs/YQM/' + id, undefined, 'yqm')).json.document };
}

test('the server keeps another logo and what is behind a part, in every look, and says what it cannot take', async () => {
  const w = await world(), doc = empty('gids', 'gate-behind', [part('logo', { src: '/logos/brand/orion-connected-color.svg', behind: { colour: '#FFFFFF' } }, { id: 'mark' }), part('text', { text: { en: 'Hello', fr: 'Bonjour' }, behind: { picture: PHOTO, shade: 72, focus: 'sw' } }, { id: 'words' }), part('box', { fill: '#0b2545', behind: { picture: STORE + 'hall.jpg', shade: 0 } }, { id: 'hall' })]);
  doc.scenes.push({ id: 'late', label: 'Late', priority: 20, rule: { kind: 'data', condition: 'gate-delayed' }, overrides: { words: { props: { behind: 'none' } }, mark: { props: { src: '/logos/brand/orion-connected-white.svg', behind: { colour: '#0b2545' } } } } });
  const r = await w.save(doc); assert.equal(r.status, 200, JSON.stringify(r.json));
  const back = await w.read('gate-behind'), props = Object.fromEntries(back.modules.map((m) => [m.id, m.props]));
  assert.deepEqual(props.mark, { src: '/logos/brand/orion-connected-color.svg', behind: { colour: '#ffffff' } }); assert.deepEqual(props.words.behind, { picture: PHOTO, shade: 72, focus: 'sw' }); assert.deepEqual(props.hall.behind, { picture: STORE + 'hall.jpg', shade: 0 });
  assert.deepEqual(back.scenes.find((s) => s.id === 'late').overrides, { words: { props: { behind: 'none' } }, mark: { props: { src: '/logos/brand/orion-connected-white.svg', behind: { colour: '#0b2545' } } } });
  // the whole of it takes the place of the usual one in that look, and 'none' takes it off
  const late = Render.effectiveModules(Schema.normalizeDocument(plain(back)), 'late'), its = (id) => late.find((m) => m.id === id);
  assert.equal(Schema.behindOf('text', its('words').props), null); assert.deepEqual(plain(Schema.behindOf('logo', its('mark').props)), { colour: '#0b2545' });
  // not more than eight, over all the looks together
  const many = (n, looks) => { const d = empty('gids', 'gate-many', Array.from({ length: n }, (_, i) => part('box', looks && i > 7 ? {} : { behind: { picture: PHOTO } }, { id: 'box-' + i }))); if (looks) d.scenes.push({ id: 'late', label: 'Late', priority: 20, rule: { kind: 'data', condition: 'gate-delayed' }, overrides: { 'box-8': { props: { behind: { picture: PHOTO } } } } }); return d; };
  assert.equal((await w.save(many(8))).status, 200); assert.equal(Schema.behindPictures(many(8)).length, 8);
  for (const d of [many(9), many(9, true)]) { const no = await w.save(d); assert.equal(no.status, 400); assert.match(no.json.error, /Eight parts can have a picture/); assert.equal(Schema.behindPictures(d).length, 9); }
  const bad = await w.save(empty('gids', 'gate-bad', [part('text', { text: { en: 'Hello' }, behind: { picture: 'https://elsewhere.invalid/a.png' } })])); assert.equal(bad.status, 400); assert.match(bad.json.error, /the picture behind it must be a picture from/);
});

test('a picture that stands behind a part, or is a logo somewhere, is not deleted, whoever brought it', async () => {
  const w = await world();
  const items = ['behind', 'mark', 'free'].map((id) => ({ id, label: id, url: STORE + id + '.png', key: 'media-library/' + id + '.png', type: 'image/png', category: 'airport-logo', uploadedAt: 1 }));
  w.m.set('media-library', JSON.stringify({ items }));
  assert.equal((await w.save(empty('gids', 'gate-uses', [part('text', { text: { en: 'Hello' }, behind: { picture: items[0].url } }, { id: 'words' }), part('logo', { src: items[1].url }, { id: 'mark' })]))).status, 200);
  for (const id of ['behind', 'mark']) { const r = await w.call('DELETE', '/api/media-library/' + id, undefined, 'admin'); assert.equal(r.status, 409, id + ' ' + JSON.stringify(r.json)); }
  assert.equal((await w.call('DELETE', '/api/media-library/free', undefined, 'admin')).status, 200);
});

// ═══ BY HAND ══════════════════════════════════════════════════════════════

test('by hand: a logo is changed by a double click, a box and a flight number get a picture, words a colour; and it is so on a TV', { timeout: 240000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const p = s.studio, one = (doc, type) => doc.modules.find((m) => m.type === type);
  const pick = async (word) => { await p.until('the pictures', `document.querySelectorAll('[data-pick-src]').length>0`); await p.type('#pickerSearch', word); await p.until('found', `document.querySelectorAll('[data-pick-src]').length>0&&document.querySelectorAll('[data-pick-src]').length<60`); await p.click('[data-pick-src]'); };
  const up = () => p.click('#easyPanel [data-easy="up"]');
  await p.goto('/studio/?ap=YQM'); await p.start(); await p.click('#easyBlank'); await p.click('[data-purpose="gids"]'); await p.editor();
  await p.click('#easyPanel [data-easy-add="logo"][data-shows="airport"]'); let doc = await p.doc((d) => !!one(d, 'logo')); const was = one(doc, 'logo').layout;
  const at = await p.js(`(function(){var r=document.querySelector('#studioCanvas .canvas-module').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2];})()`);
  for (const clickCount of [1, 2]) for (const type of ['mousePressed', 'mouseReleased']) await p.send('Input.dispatchMouseEvent', { type, x: at[0], y: at[1], button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount });
  await p.until('the pictures, for a logo', `/Choose another logo/.test(document.querySelector('#studioDialogContent').innerText)`); await pick('porter name'); doc = await p.doc((d) => !!one(d, 'logo').props.src);
  assert.match(one(doc, 'logo').props.src, /porter/i); assert.deepEqual(one(doc, 'logo').layout, was, 'in the place of the one before');
  await p.click('#easyPanel [data-easy="usual-logo"]'); doc = await p.doc((d) => !one(d, 'logo').props.src); assert.deepEqual(one(doc, 'logo').layout, was); await p.click('#easyPanel [data-easy="other-logo"]'); await pick('porter name'); doc = await p.doc((d) => !!one(d, 'logo').props.src);
  await up(); await p.click('#easyPanel [data-easy-add="box"]'); await p.click('#easyPanel [data-easy="behind-picture"]'); await pick('ottawa'); doc = await p.doc((d) => one(d, 'box') && one(d, 'box').props.behind);
  await p.click('#easyPanel [data-choice="shade"][data-value="72"]'); await p.click('#easyPanel [data-choice="focus"][data-value="se"]'); doc = await p.doc((d) => one(d, 'box').props.behind.focus); assert.deepEqual([one(doc, 'box').props.behind.shade, one(doc, 'box').props.behind.focus], [72, 'se']);
  await up(); await p.click('#easyPanel [data-easy-add="flight-piece"][data-shows="flight"]'); await p.click('#easyPanel [data-choice="surface"][data-value="glass"]'); await p.click('#easyPanel [data-choice="surface"][data-value="picture"]'); await pick('vancouver');
  doc = await p.doc((d) => one(d, 'flight-piece') && one(d, 'flight-piece').props.behind); assert.equal('surface' in one(doc, 'flight-piece').props, false, 'one ground, not two'); assert.equal(one(doc, 'flight-piece').props.behind.shade, 60);
  await up(); await p.click('#easyPanel [data-easy-add="text"]'); await p.click('#easyPanel [data-choice="surface"][data-value="colour"]'); await p.click('#easyPanel [data-swatch="behind"][data-colour="#ffffff"]'); await p.click('#easyPanel [data-swatch="color"][data-colour="#ffffff"]');
  assert.match(await p.js(`document.querySelector('#easyPanel').innerText`), /That colour cannot be read here/); doc = await p.doc((d) => one(d, 'text') && one(d, 'text').props.color); assert.deepEqual(one(doc, 'text').props.behind, { colour: '#ffffff' });
  await p.click('#easyPanel [data-choice="surface"][data-value="solid"]'); doc = await p.doc((d) => !one(d, 'text').props.behind); assert.equal(one(doc, 'text').props.surface, 'solid');
  // and a TV shows it
  await p.saved(); await p.click('#easyPutOn'); await p.until('the window of the TVs', `document.querySelector('#easyDialog').open&&!!document.querySelector('[data-tv-code="GATE44"]')`);
  await p.click('[data-tv-code="GATE44"]'); await p.click('#easyDialog .easy-go'); await p.title('Done');
  const wall = await s.tv('GATE44', '10:00:00');
  await wall.until('the logo somebody chose, and the picture in the box', `location.pathname==='/studio/player.html'&&/porter/i.test((document.querySelector('#playerFrame .canvas-module[data-module-type="logo"] img')||{}).src||'')&&/cities/.test((document.querySelector('#playerFrame .fx-boxfill')||{style:{}}).style.background||'')`, 40000);
  assert.deepEqual(s.errors, []);
});

test('by hand: the pictures are found as people type them, eight is the most, and each look keeps its own', { timeout: 240000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const p = s.studio, of = (doc, type) => doc.modules.filter((m) => m.type === type && m.id !== 'gate0-band'), toast = () => p.js(`document.querySelector('#studioToast').innerText`), panel = () => p.js(`document.querySelector('#easyPanel').innerText`);
  const names = async (word) => { await p.type('#pickerSearch', word); return p.js(`[].map.call(document.querySelectorAll('[data-pick-src]'),function(b){return b.title;})`); };
  const pick = async (word) => { await p.until('the pictures', `!!document.querySelector('#pickerSearch')&&document.querySelector('#studioDialog').open`); await names(word); await p.click('[data-pick-src]'); }, up = () => p.click('#easyPanel [data-easy="up"]');
  await p.goto('/studio/?ap=YQM'); await p.start(); await p.click('[data-template="gate-one"]'); await p.editor();
  await p.click('#studioCanvas .canvas-module[data-module-id="gate0-airport"]'); await p.click('#easyPanel [data-easy="other-logo"]'); await p.until('the pictures', `document.querySelectorAll('[data-pick-src]').length>0`);
  assert.deepEqual((await names('moncton airport')).slice().sort(), ['Moncton airport logo, in colour', 'Moncton airport logo, white', 'Moncton airport sign alone, white']);
  assert.equal((await names('moncton'))[0], 'Moncton airport logo, in colour'); for (const word of ['montreal', 'quebec', 'québec', 'st johns', "st. john's"]) assert.ok((await names(word)).length, word);
  assert.ok((await names('montreal')).some((name) => /^Montr/.test(name))); assert.equal((await names('john night')).some((name) => /St\. John's/.test(name)), false, 'whose photographer we cannot name');
  await pick('porter name'); await p.doc((d) => !!of(d, 'logo')[0].props.src);
  // another look: the logo of the airport there alone, and back to what the usual look has, in its place
  await p.click('.easy-under-picture button', 'Cancelled'); await p.click('#studioCanvas .canvas-module[data-module-type="logo"]'); await p.click('#easyPanel [data-easy="first-logo"]');
  const there = (d) => ((d.scenes.find((one) => one.id === 'gate-cancelled').overrides || {})['gate0-airport'] || {}).props || {}; let doc = await p.doc((d) => !!there(d).src);
  assert.equal(there(doc).src, 'none'); assert.match(await p.js(`document.querySelector('#studioCanvas .canvas-module[data-module-type="logo"] img').src`), /mark-CYQM/); assert.match(await panel(), /Airport logo/);
  await p.saved(); const sent = await s.staff('GET', '/api/studio/designs/YQM/' + doc.id); assert.ok(JSON.stringify(sent.json).includes('"src":"none"'), 'the server keeps it');
  await p.click('#easyPanel [data-easy="usual-logo"]'); doc = await p.doc((d) => !('src' in there(d))); assert.match(await p.js(`document.querySelector('#studioCanvas .canvas-module[data-module-type="logo"] img').src`), /porter/i);
  // words with nothing behind them in that look stay so when the usual look gets a picture
  await p.click('.easy-under-picture button', 'The usual look'); await up(); await p.click('#easyPanel [data-easy-add="text"]'); await p.click('#easyPanel [data-choice="surface"][data-value="glass"]');
  await p.click('.easy-under-picture button', 'Cancelled'); await p.click('#studioCanvas .canvas-module[data-module-type="text"]'); await p.click('#easyPanel [data-choice="surface"][data-value="none"]');
  await p.click('.easy-under-picture button', 'The usual look'); await p.click('#studioCanvas .canvas-module[data-module-type="text"]'); await p.click('#easyPanel [data-choice="surface"][data-value="picture"]'); await pick('ottawa');
  doc = await p.doc((d) => of(d, 'text')[0].props.behind); assert.deepEqual(doc.scenes.map((one) => one.overrides && one.overrides[of(doc, 'text')[0].id]).filter(Boolean), [{ props: { surface: 'none', behind: 'none' } }]);
  // a Colour box: its colour is not offered while a picture hides it. Copies: eight, and not nine
  await up(); await p.click('#easyPanel [data-easy-add="box"]'); assert.equal(await p.js(`!!document.querySelector('#easyPanel [data-swatch="fill"]')`), true); await p.click('#easyPanel [data-easy="behind-picture"]'); await pick('ottawa');
  doc = await p.doc((d) => of(d, 'box').length === 1 && of(d, 'box')[0].props.behind); assert.equal(await p.js(`!!document.querySelector('#easyPanel [data-swatch="fill"]')`), false);
  for (let n = 2; n <= 7; n += 1) { await p.click('#easyPanel [data-easy="copy"]'); doc = await p.doc((d) => of(d, 'box').length === n); }
  await p.click('#easyPanel [data-easy="copy"]'); assert.equal(await toast(), 'Eight parts can have a picture. Take one off first.'); await p.saved(); doc = await p.doc(() => true); assert.equal(of(doc, 'box').length, 7);
  assert.deepEqual(s.errors, []);
});
