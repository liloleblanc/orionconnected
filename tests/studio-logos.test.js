// ═══════════════════════════════════════════════════════════════════════════
// LOGOS, THE PHOTO OF THE CITY, PICTURES OF ONE'S OWN, AND WHAT A GATE ALWAYS
// SAYS (v24308): an airport makes its screens alone, with its own logo on them.
//
//   the photo    js/studio-city.js holds the tables of the boards for the
//                photo of a city, copied word for word; the piece shows that
//                of the flight of the screen, and nothing it does not have.
//   the logos    of the airport, by itself; of the company of the screens, one
//                for the airport, kept beside the designs, on the TVs at once.
//   the server   who reads and who changes it; a picture of a Manager is of
//                one airport, a picture, and goes when no screen has it.
//   the band     a final call, a cancelled flight and a gate change are on
//                every gate screen made from pieces, whatever staff put there.
//
// Nothing leaves this process.
// ═══════════════════════════════════════════════════════════════════════════
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { tokenize } = require('./i18n/tok.js');

const ROOT = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const CORE = read('fids-current/js/fids-core.js');
const CITY = read('fids-current/js/studio-city.js');
const STUDIO = read('fids-current/js/studio.js');
const WORKER = read('workers/fids-proxy.js');
const Strings = require('../fids-current/js/board-strings.js');
const SHARED = {};
vm.runInNewContext(read('fids-current/js/shared-names.js'), { window: SHARED });
Object.assign(globalThis, SHARED);
const Schema = require('../fids-current/js/studio-schema.js');
const Templates = require('../fids-current/js/studio-templates.js');
const City = require('../fids-current/js/studio-city.js');
const Render = require('../fids-current/js/studio-render.js');
const Data = require('../fids-current/js/studio-data.js');
const Flight = require('../fids-current/js/studio-flight.js');
const Boards = require('../fids-current/js/studio-board.js');

const NINE = ['en', 'fr', 'es', 'de', 'it', 'pt', 'ja', 'zh', 'ar'];
const MIN = 60000;
const plain = (value) => JSON.parse(JSON.stringify(value));
const AIR = { id: 'yqm', iata: 'YQM', name: 'Greater Moncton', timezone: 'America/Moncton', siteHost: 'yqm.orionconnected.com' };
// (a picture of our own store: the server takes no other)
const COMPANY = /R2_PUBLIC_BASE = "([^"]+)"/.exec(WORKER)[1] + '/media-library/company.png';

// a function of a source as it stands, by name, matched brace for brace
function lift(src, name) {
  const m = new RegExp('(^|\\n)[ \\t]*(async )?function ' + name + '\\(').exec(src);
  assert.ok(m, 'the source must define ' + name);
  const start = m.index + m[1].length;
  let depth = 0;
  for (let i = src.indexOf('{', start); i < src.length; i++) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') { i = src.indexOf('\n', i); continue; }
    if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i) + 1; continue; }
    if (c === '/' && /[(,=!&|?:;{}\s]/.test(src[i - 1]) && src[i + 1] !== ' ') { for (i++; i < src.length; i++) { if (src[i] === '\\') { i++; continue; } if (src[i] === '[') { while (src[i] !== ']') { if (src[i] === '\\') i++; i++; } continue; } if (src[i] === '/') break; } continue; }
    if (c === '"' || c === "'" || c === '`') { for (i++; i < src.length; i++) { if (src[i] === '\\') { i++; continue; } if (src[i] === c) break; } continue; }
    if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return src.slice(start, i + 1);
  }
  throw new Error('no end: ' + name);
}
// a table of a source, evaluated alone
function table(src, name) {
  const m = new RegExp('\\n\\s*(?:var|const) ' + name + ' = (?:Object\\.freeze\\()?').exec(src);
  assert.ok(m, 'the source has ' + name);
  const from = m.index + m[0].length, open = src[from], shut = open === '{' ? '}' : open === '[' ? ']' : '';
  let depth = 0, i = from;
  if (!shut) return vm.runInNewContext('(' + src.slice(from, src.indexOf(';', from)) + ')');
  for (; i < src.length; i++) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') { i = src.indexOf('\n', i); continue; }
    if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i) + 1; continue; }
    if (c === '"' || c === "'" || c === '`') { for (i++; src[i] !== c; i++) if (src[i] === '\\') i++; continue; }
    if (c === open) depth++; else if (c === shut && --depth === 0) break;
  }
  return plain(vm.runInNewContext('(' + src.slice(from, i + 1) + ')'));
}

// ═══ ONE FLIGHT, as the feed writes it and as the player hands it on ══════

const NOON = Date.UTC(2026, 5, 10, 16, 0);
// the local time of a place WITH its offset, as our server sends it
const local = (ms, zone) => {
  const wall = new Date(ms).toLocaleString('sv-SE', { timeZone: zone }).replace(',', '').slice(0, 16);
  const off = Math.round((Date.parse(wall.replace(' ', 'T') + 'Z') - Math.floor(ms / MIN) * MIN) / MIN), abs = Math.abs(off), two = (n) => String(n).padStart(2, '0');
  return wall + ':00' + (off < 0 ? '-' : '+') + two(Math.floor(abs / 60)) + ':' + two(abs % 60);
};
function depart(given) {
  const o = Object.assign({ number: 'AC 8821', iata: 'AC', name: 'Air Canada', city: 'Toronto', code: 'YYZ', gate: '4', type: 'E75', status: 'Expected', inMinutes: 60, now: NOON, zone: 'America/Moncton' }, given);
  const at = o.now + o.inMinutes * MIN;
  const leg = { gate: o.gate, airline: { iata: o.iata, name: o.name }, scheduledTime: { utc: new Date(at).toISOString().slice(0, 16).replace('T', ' ') + 'Z', local: local(at, o.zone) } };
  if (o.late) leg.revisedTime = { utc: new Date(at + o.late * MIN).toISOString().slice(0, 16).replace('T', ' ') + 'Z', local: local(at + o.late * MIN, o.zone) };
  return { number: o.number, status: o.status, airline: { iata: o.iata, name: o.name }, aircraft: o.type ? { model: o.type } : undefined, departure: leg, arrival: { airport: { name: o.city, iata: o.code } } };
}
function arrive(given) {
  const o = Object.assign({ number: 'AC 8820', iata: 'AC', name: 'Air Canada', city: 'Toronto', code: 'YYZ', belt: '2', status: 'Expected', inMinutes: 30, now: NOON, zone: 'America/Moncton' }, given);
  const at = o.now + o.inMinutes * MIN;
  return { number: o.number, status: o.status, airline: { iata: o.iata, name: o.name }, arrival: { baggageBelt: o.belt, airline: { iata: o.iata, name: o.name }, scheduledTime: { utc: new Date(at).toISOString().slice(0, 16).replace('T', ' ') + 'Z', local: local(at, o.zone) }, revisedTime: o.late ? { local: local(at + o.late * MIN, o.zone) } : undefined }, departure: { airport: { name: o.city, iata: o.code } } };
}
function rowsOf(flights, side) {
  return flights.map((flight) => {
    const f = Data.normalizeOperationalFlight(flight, side);
    return Data.withFacts([f.flight, f.city + (f.airport ? ' (' + f.airport + ')' : ''), (side === 'arrivals' ? f.belt : f.gate) || '—', f.time, f.status], f, []);
  });
}
// what a TV hands the renderer
function tv(family, flights, given) {
  const side = Schema.flightSide(family);
  const rows = { departures: [], arrivals: [] };
  rows[side] = rowsOf(flights, side);
  return Object.assign({ family, airport: AIR, rows, language: 'en', languages: ['en'], direction: 'ltr', strictWords: true, live: false, nowMs: NOON, flightNowMs: NOON, clock: { time: '13:00', time24: '13:00', date: '', minutes: 780 } }, given);
}
const says = (markup) => markup.replace(/<svg[\s\S]*?<\/svg>/g, ' ').replace(/<s>[^<]*<\/s>/g, ' ').replace(/<[^>]*>/g, ' ').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
// until every call to the server is answered, however slow the machine is, and what follows it has run
let flying = 0;
const settle = async () => { for (let quiet = 0; quiet < 40; quiet = flying ? 0 : quiet + 1) await new Promise((r) => setImmediate(r)); };

// ═══ THE PHOTO OF THE CITY ════════════════════════════════════════════════

test('the photos of the cities are those of the boards: the same tables, the same rule, and every file is here', () => {
  const tokens = (code) => tokenize(code).toks.map((t) => t.t + ':' + t.v).join(' ');
  for (const name of ['_WX_CITY_PICS', '_WX_CITY_NONE', '_WX_CITY_NIGHT', '_GATE_PIC_DAY_ONLY']) assert.deepEqual(table(CITY, name), table(CORE, name), name);
  // (one night picture waits: the name it asks for is not here yet, so its city
  // keeps the day picture, and none is ever shown without its name)
  const waits = table(CITY, 'NO_NIGHT'), credits = table(CORE, '_WX_CITY_CREDIT');
  assert.deepEqual(waits, { YYT: 1 }); for (const code of Object.keys(waits)) delete credits[code + '-night'];
  assert.deepEqual(table(CITY, '_WX_CITY_CREDIT'), credits);
  const inline = (src, name) => { const at = src.indexOf('var ' + name + ' = function'); assert.ok(at > 0, name); return tokens(lift('\n' + src.slice(at + ('var ' + name + ' = ').length).replace(/^function \(/, 'function ' + name + '('), name)); };
  for (const name of ['_wxPicCredit', '_wxNightPicFor']) assert.equal(inline(CITY, name), inline(CORE, name), name + ' is the one of the boards');
  // what the gate board picks for a city, by day and after dark, for every one of them
  const board = { String, dark: false, _wxNightAt: () => board.dark, _wxCityQuery: () => null };
  for (const name of ['_WX_CITY_PICS', '_WX_CITY_NONE', '_WX_CITY_NIGHT', '_GATE_PIC_DAY_ONLY']) board[name] = table(CORE, name);
  vm.createContext(board);
  vm.runInContext(['_wxNightPicFor', '_wxCityPic'].map((name) => 'var ' + name + ' = ' + lift('\n' + CORE.slice(CORE.indexOf('\nvar ' + name + ' = function') + ('\nvar ' + name + ' = ').length).replace(/^function \(/, 'function ' + name + '('), name) + ';').join('') + lift(CORE, '_gateCityPic'), board);
  const files = new Set(fs.readdirSync(path.join(ROOT, 'fids-current/logos/cities')));
  assert.ok(City.codes.length > 80);
  for (const code of City.codes) for (const dark of [false, true]) {
    const src = City.photoOf(code, dark);
    board.dark = dark;
    assert.equal(src, waits[code] && dark ? City.photoOf(code, false) : board._gateCityPic(code), code + (dark ? ' after dark' : ' by day'));
    if (src) assert.ok(files.has(path.basename(src)), src + ' is a file of the site');
  }
  assert.equal(City.photoOf('YHZ', true), '/logos/cities/YHZ.jpg', 'its night picture is not for a whole screen');
  for (const none of ['', null, 'QZZ', 'constructor', '__proto__']) assert.equal(City.photoOf(none, false), '', String(none));
});

const part = (type, props, layout, more) => Object.assign({ id: 'p-' + type, type, enabled: true, order: 1, props: props || {}, layout: layout || { x: 5, y: 5, w: 40, h: 40 } }, more);
const photo = (context, props) => (/<img src="([^"]*)"/.exec(Render.moduleContent(part('city-photo', props), context)) || [])[1] || '';

test('the city photo is that of the flight of the screen, by day or after dark, and nothing when there is none', () => {
  const toronto = depart(), calgary = arrive({ city: 'Calgary', code: 'YYC' });
  assert.equal(photo(tv('gids', [toronto], { gate: '4' })), '/logos/cities/YYZ.jpg');
  assert.equal(photo(tv('gids', [toronto], { gate: '4', darkAt: (code) => code === 'YYZ' })), City.photoOf('YYZ', true));
  assert.notEqual(City.photoOf('YYZ', true), City.photoOf('YYZ', false));
  assert.equal(photo(tv('bids', [calgary], { belt: '2' })), '/logos/cities/YYC.jpg', 'a belt: where it comes from');
  const both = tv('fids', [toronto]); both.rows.arrivals = rowsOf([calgary], 'arrivals');
  assert.deepEqual([photo(both), photo(both, { direction: 'arrivals' })], ['/logos/cities/YYZ.jpg', '/logos/cities/YYC.jpg'], 'a flight list: the side staff picked');
  // no flight: the city of the airport itself, once the list says so
  assert.equal(photo(tv('gids', [], { gate: '4' })), '/logos/cities/YQM.jpg');
  assert.equal(photo(tv('gids', [], { gate: '4', rowsPending: true })), '');
  // a city with no photo: nothing on a TV, its name in the editor
  const far = tv('gids', [depart({ city: 'Nowhere', code: 'QZZ' })], { gate: '4' });
  assert.equal(Render.moduleContent(part('city-photo'), far), '');
  assert.match(Render.moduleContent(part('city-photo'), Object.assign({ editing: true, pieceNames: { 'city-photo': 'City photo' } }, far)), /City photo/);
  // it fills its box, is never stretched, and names who took it where the licence asks
  const full = Render.moduleContent(part('city-photo'), tv('gids', [toronto], { gate: '4' }));
  assert.match(full, /object-fit:cover/);
  const [code, who] = Object.entries(table(CORE, '_WX_CITY_CREDIT')).find(([key]) => !/night/.test(key) && City.photoOf(key));
  const named = Render.moduleContent(part('city-photo'), tv('gids', [depart({ code, city: 'X' })], { gate: '4', language: 'fr', languages: ['fr'] }));
  assert.ok(named.includes(Strings.fmt('photoCredit', 'fr', { WHO: '<bdi>' + who[0] + '</bdi>', LIC: who[1], VER: who[2] }, true)), named);
});

test('a photo all over the screen is its ground: a shade under the words, and the words are white on it', () => {
  const doc = empty('gids', 'gate-whole'), c = tv('gids', [depart()], { gate: '4' });
  doc.canvas.background = '#f3f5f8';
  put(doc, { type: 'city-photo', props: { keepSafe: false }, layout: { x: 0, y: 0, w: 100, h: 100 } });
  assert.doesNotMatch(Render.canvasHTML(doc, c), /is-ground/, 'alone it is a photo and nothing else');
  put(doc, { type: 'flight-piece', props: { shows: 'city' } });
  const over = Render.canvasHTML(doc, c);
  assert.match(over, /fx-city-photo is-ground/); assert.match(over, /color:#ffffff[^>]*>[^<]*(<[^>]*>)*Toronto/);
  // no photo of that city: the screen is its own colour again, and the words dark
  const far = Render.canvasHTML(doc, tv('gids', [depart({ city: 'Nowhere', code: 'QZZ' })], { gate: '4' }));
  assert.doesNotMatch(far, /is-ground|color:#ffffff[^>]*>[^<]*(<[^>]*>)*Nowhere/);
});

// ═══ THE LOGOS ════════════════════════════════════════════════════════════

test('the airport logo is the one of its boards, else its name in letters; the logo of the company is its own picture, or nothing', () => {
  const c = tv('gids', [depart()], { gate: '4' }), logo = (props, more) => Render.moduleContent(part('logo', props), Object.assign({}, c, more));
  assert.match(logo({}, { brandLogo: COMPANY }), new RegExp('<img src="' + COMPANY + '"'), 'the one of the design first, as in its header');
  assert.match(logo({}), /<img src="\/logos\/airports\/mark-CYQM-colour\.svg"/, 'then the one the flight list has for it');
  const other = { airport: { iata: 'YSJ', name: 'Saint John Airport' } };
  assert.doesNotMatch(logo({}, other), /<img/); assert.match(says(logo({}, other)), /Saint John Airport/);
  // a picture that does not come: the name stands under it already
  assert.match(logo({}), /onerror="this\.parentNode\.classList\.add\(&?'?.*is-gone/); assert.match(says(logo({})), /Moncton/);
  // the company
  assert.match(logo({ whose: 'own' }, { ownLogo: COMPANY }), new RegExp('<img src="' + COMPANY + '" alt=""'));
  for (const bad of ['', undefined, 'javascript:alert(1)', 'data:image/svg+xml,x', '/a"onerror=x', '//elsewhere.invalid/a.png']) assert.equal(logo({ whose: 'own' }, { ownLogo: bad }), '', 'nothing on a TV: ' + bad);
  assert.match(logo({ whose: 'own' }, { editing: true, pieceNames: { 'own-logo': 'Your logo' } }), /Your logo/);
  assert.equal(logo({ whose: 'own' }, { pieceNames: { 'own-logo': 'Your logo' } }), '', 'the name of the place is for the editor alone');
});

test('a logo keeps its shape in any box, lines up, and has a plate behind it only when staff ask for one', () => {
  const css = read('fids-current/css/studio-modules.css'), c = tv('gids', [depart()], { gate: '4', ownLogo: COMPANY });
  assert.match(css, /\.fx-company img\{[^}]*object-fit:contain/); assert.doesNotMatch(/\.fx-company[^}]*\}/g.exec(css)[0], /filter|background/);
  for (const shows of [{ whose: 'own' }, {}]) {
    const logo = (props) => Render.moduleContent(part('logo', Object.assign({}, shows, props)), c);
    for (const align of ['left', 'center', 'right']) assert.match(logo({ align }), new RegExp('object-position:' + align + ' center'));
    assert.doesNotMatch(logo({}), /has-plate|filter/); assert.doesNotMatch(logo({ plate: 'pink' }), /has-plate/);
    assert.match(logo({ plate: 'white' }), /has-plate is-white/); assert.match(logo({ plate: 'dark' }), /has-plate is-dark/);
  }
  // that of the airline too: the plate takes the place of its tile
  assert.match(Render.moduleHTML(part('flight-piece', { shows: 'logo', plate: 'white' }), c), /has-plate is-white/);
  assert.doesNotMatch(Render.moduleHTML(part('flight-piece', { shows: 'logo' }), c), /has-plate/);
  // on every kind of screen a customer builds, and never on the board of the website
  for (const family of ['fids', 'gids', 'bids', 'checkin']) assert.ok(Schema.OPEN_PARTS[family].includes('logo'), family);
  assert.deepEqual(table(WORKER, 'STUDIO_PROP_RULES').whose.one, [...Schema.LOGO_OWNERS]);
});

// ═══ THE SERVER ═══════════════════════════════════════════════════════════

const PNG = new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'));
const MP4 = new Uint8Array(Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom', 'latin1'), Buffer.from([0, 0, 2, 0]), Buffer.from('isommp42', 'latin1')]));
const PEOPLE = { admin: ['admin'], yqm: ['operator', ['YQM']], yhz: ['operator', ['YHZ']], bare: ['operator'], wall: ['viewer'] };
async function world() {
  const mod = await import(path.join(ROOT, 'workers', 'fids-proxy.js'));
  const m = new Map(), files = new Map(), broken = new Set(), pass = crypto.randomBytes(12).toString('hex');
  const kv = { m, async get(k, o) { if (broken.has(k)) throw new Error('the store did not answer'); if (!m.has(k)) return null; const v = m.get(k); return (o === 'json' || (o && o.type === 'json')) ? JSON.parse(v) : v; }, async put(k, v) { m.set(k, String(v)); }, async delete(k) { m.delete(k); },
    async list(o) { const p = (o && o.prefix) || ''; return { keys: [...m.keys()].filter((k) => k.startsWith(p)).sort().map((name) => ({ name })), list_complete: true }; } };
  const env = { FIDS_USERS: kv, JWT_SECRET: crypto.randomBytes(24).toString('hex'), FIDS_ASSETS: { async put(k, b) { files.set(k, b); }, async delete(k) { files.delete(k); }, async get() { return null; } } };
  for (const [name, [role, airports]] of Object.entries(PEOPLE)) {
    const salt = crypto.randomBytes(16);
    m.set('user:' + name, JSON.stringify(Object.assign({ password: { alg: 'pbkdf2-sha256', salt: salt.toString('base64'), iterations: 1000, hash: crypto.pbkdf2Sync(pass, salt, 1000, 32, 'sha256').toString('base64') }, role, displayName: name, createdAt: '2026-01-01T00:00:00.000Z' }, airports ? { airports } : {})));
  }
  const tokens = {};
  const call = async (method, p, body, who, type) => {
    flying++;
    try {
      const headers = { 'Content-Type': type || 'application/json', 'CF-Connecting-IP': '203.0.113.9' };
      if (who) headers.Authorization = 'Bearer ' + tokens[who];
      const res = await mod.default.fetch(new Request('https://fids-proxy.test' + p, { method, headers, body: body === undefined ? undefined : type ? body : JSON.stringify(body) }), env, { waitUntil() {}, passThroughOnException() {} });
      return { status: res.status, json: await res.json().catch(() => null) };
    } finally { flying--; }
  };
  for (const name of Object.keys(PEOPLE)) tokens[name] = (await call('POST', '/auth/login', { username: name, password: pass })).json.token;
  const bring = (who, query, file, type) => call('POST', '/api/media-library/upload?label=Our+logo' + query, file || PNG, who, type || 'image/png');
  const live = async (doc) => { assert.equal((await call('PUT', '/api/studio/designs/YQM/' + doc.id, { document: doc }, 'admin')).status, 200); const p = await call('POST', '/api/studio/designs/YQM/' + doc.id + '/publish', undefined, 'admin'); assert.equal(p.status, 200, JSON.stringify(p.json)); return p; };
  return { m, files, broken, call, bring, live, lib: () => JSON.parse(m.get('media-library') || '{"items":[]}').items };
}
const empty = (family, id) => Schema.newDocument({ airport: AIR, family, fromEmpty: true, name: 'New', id: id || 'new-' + family });
const put = (doc, module) => { doc.modules.push(Schema.normalizeModule(Object.assign({ layout: { x: 5, y: 5, w: 40, h: 20 }, order: doc.modules.length, enabled: true, props: {} }, module), doc.family, doc.modules.length)); return doc; };

test('the logo of the company: read by who sees the designs, changed by who changes them, and only a picture of ours', async () => {
  const w = await world(), kit = '/api/studio/kit/YQM';
  assert.equal((await w.call('GET', kit)).status, 401); assert.equal((await w.call('PUT', kit, { logo: COMPANY })).status, 401);
  for (const who of ['yhz', 'bare', 'wall']) assert.equal((await w.call('PUT', kit, { logo: COMPANY }, who)).status, 403, who);
  assert.equal(w.m.has('studio:kit:YQM'), false);
  for (const who of ['yqm', 'admin']) assert.equal((await w.call('PUT', kit, { logo: COMPANY }, who)).status, 200, who);
  for (const who of ['yqm', 'admin', 'yhz', 'wall']) assert.equal((await w.call('GET', kit, undefined, who)).json.logo, COMPANY, who);
  assert.equal((await w.call('GET', '/api/studio/kit/YHZ', undefined, 'admin')).json.logo, '', 'another airport has its own');
  for (const bad of ['https://elsewhere.invalid/a.png', 'data:image/png;base64,AA', 'javascript:alert(1)', '/logos/../secret.png', { url: 'x' }, 7]) {
    const r = await w.call('PUT', kit, { logo: bad }, 'yqm'); assert.equal(r.status, 400, JSON.stringify(bad)); assert.match(r.json.error, /^The logo /);
  }
  assert.equal((await w.call('PUT', kit, {}, 'yqm')).status, 400); assert.equal((await w.call('PUT', '/api/studio/kit/nowhere', { logo: '' }, 'admin')).status, 404);
  assert.equal((await w.call('GET', kit, undefined, 'yqm')).json.logo, COMPANY, 'what was refused changed nothing');
  assert.equal((await w.call('PUT', kit, { logo: '' }, 'yqm')).status, 200); assert.equal((await w.call('GET', kit, undefined, 'yqm')).json.logo, '');
});

test('a TV that has the design still hears of a new logo; a design without that piece says nothing of it', async () => {
  const w = await world(), doc = put(empty('gids', 'gate-own'), { type: 'logo', props: { whose: 'own' } });
  await w.live(doc); await w.live(put(empty('gids', 'gate-plain'), { type: 'logo' }));
  const at = '/api/studio/live/YQM/gate-own', first = (await w.call('GET', at)).json;
  assert.deepEqual([first.logo, first.version], ['', 1]);
  await w.call('PUT', '/api/studio/kit/YQM', { logo: COMPANY }, 'yqm');
  assert.deepEqual((await w.call('GET', at + '?have=1')).json, { id: 'gate-own', airport: 'YQM', version: 1, same: true, logo: COMPANY, kit: NO_KIT });
  assert.equal((await w.call('GET', at)).json.logo, COMPANY);
  assert.doesNotMatch(JSON.stringify(first.document) + JSON.stringify((await w.call('GET', at)).json.document), /company\.png/, 'it is never in the design');
  for (const have of ['', '?have=1']) assert.equal('logo' in (await w.call('GET', '/api/studio/live/YQM/gate-plain' + have)).json, false);
  // it could not be read: the answer says nothing of it, and the TV keeps its own
  w.broken.add('studio:kit:YQM');
  const dark = await w.call('GET', at + '?have=1'); assert.equal(dark.status, 200); assert.equal('logo' in dark.json, false); assert.equal('kit' in dark.json, false);
});

// v24329 - the other logos an airport gives its screens
const NO_KIT = { airport: '', whites: {}, airlines: {} }, SIGN = '/logos/airlines/alliances/Oneworld-ball.svg', WHITE = '/logos/airports/mark-CYQM-white.svg';
test('the logo of the airport, white ones and those of airlines: one change at a time, by who changes the screens, and the rest stays', async () => {
  const w = await world(), at = '/api/studio/kit/YQM', put1 = (body, who) => w.call('PUT', at, body, who || 'yqm'), now = async () => (await w.call('GET', at, undefined, 'wall')).json;
  assert.deepEqual((await now()).kit, NO_KIT);
  for (const who of ['yhz', 'bare', 'wall']) for (const body of [{ airport: SIGN }, { white: { src: SIGN, white: WHITE } }, { airline: { code: 'PD', square: SIGN } }]) assert.equal((await put1(body, who)).status, 403, who);
  assert.equal(w.m.has('studio:kit:YQM'), false);
  await put1({ logo: COMPANY }); await put1({ colour: '#112233', keep: true });
  assert.deepEqual((await put1({ airport: SIGN })).json.kit, { airport: SIGN, whites: {}, airlines: {} });
  await put1({ white: { src: SIGN, white: WHITE } });
  await put1({ airline: { code: 'PD', square: SIGN } });
  assert.deepEqual((await put1({ airline: { code: 'PD', nameWhite: WHITE } })).json.kit.airlines, { PD: { square: SIGN, nameWhite: WHITE } }, 'one cut at a time');
  await put1({ airline: { code: 'WS', name: SIGN } });
  const all = await now(); assert.deepEqual(all.kit, { airport: SIGN, whites: { [SIGN]: WHITE }, airlines: { PD: { square: SIGN, nameWhite: WHITE }, WS: { name: SIGN } } });
  assert.deepEqual([all.logo, all.colours], [COMPANY, ['#112233']], 'what was not sent stays');
  // refused, and nothing changed
  for (const bad of [{ airport: 'https://elsewhere.invalid/a.png' }, { airport: 7 }, { white: { white: WHITE } }, { white: 'x' }, { white: { src: SIGN, white: 'javascript:x' } }, { airline: { code: 'pd', square: SIGN } }, { airline: { code: 'PORTER', square: SIGN } },
    { airline: { code: 'PD' } }, { airline: { square: SIGN } }, { airline: { code: 'PD', square: 'data:image/png;base64,AA' } }, { airline: null }, { airline: { code: 'PD', other: SIGN } }]) assert.equal((await put1(bad)).status, 400, JSON.stringify(bad));
  assert.deepEqual((await now()).kit, all.kit);
  // and off again
  await put1({ airline: { code: 'PD', square: '' } }); assert.deepEqual((await now()).kit.airlines.PD, { nameWhite: WHITE });
  await put1({ airline: { code: 'PD', nameWhite: '' } }); await put1({ white: { src: SIGN, white: '' } }); await put1({ airport: '' });
  assert.deepEqual((await now()).kit, { airport: '', whites: {}, airlines: { WS: { name: SIGN } } });
});

test('a logo for the whole airport is one of ours or of its library, not that of another airport; and it stays in the library while it is used', async () => {
  const w = await world(), put1 = (ap, body) => w.call('PUT', '/api/studio/kit/' + ap, body, 'admin');
  const mine = (await w.bring('yqm', '&category=airport-logo&airport=YQM')).json.item, all = (await w.bring('admin', '&category=airport-logo')).json.item;
  for (const body of [{ airport: mine.url }, { airline: { code: 'PD', square: mine.url } }, { white: { src: SIGN, white: mine.url } }, { white: { src: mine.url, white: WHITE } }]) {
    const r = await put1('YHZ', body); assert.equal(r.status, 400, JSON.stringify(body)); assert.match(r.json.error, /not in the library/);
    assert.equal((await put1('YQM', body)).status, 200); await put1('YQM', { airport: '' }); await put1('YQM', { airline: { code: 'PD', square: '' } }); await put1('YQM', { white: { src: SIGN, white: '' } }); await put1('YQM', { white: { src: mine.url, white: '' } });
  }
  assert.equal((await put1('YQM', { airport: COMPANY })).status, 400, 'one that is not there');
  assert.equal((await put1('YHZ', { airport: all.url })).status, 200, 'one of an Admin is for all');
  await put1('YQM', { airline: { code: 'PD', name: mine.url } });
  const held = await w.call('DELETE', '/api/media-library/' + mine.id, undefined, 'yqm'); assert.equal(held.status, 409); assert.match(held.json.error, /^It is a logo on the screens of YQM\./);
  // a white version that goes with a logo on no screen holds neither of them; on a screen it holds both
  await put1('YQM', { airline: { code: 'PD', name: '' } }); const pale = (await w.bring('yqm', '&category=airport-logo&airport=YQM')).json.item, drop = (id) => w.call('DELETE', '/api/media-library/' + id, undefined, 'yqm');
  assert.equal((await put1('YQM', { white: { src: mine.url, white: pale.url } })).status, 200); await put1('YQM', { airport: mine.url });
  for (const one of [mine, pale]) assert.equal((await drop(one.id)).status, 409);
  await put1('YQM', { airport: '' }); assert.equal((await drop(pale.id)).status, 200); assert.equal((await drop(mine.id)).status, 200);
  // the library does not answer: nothing is changed
  w.broken.add('media-library'); assert.equal((await put1('YHZ', { airline: { code: 'PD', name: all.url } })).status, 503); assert.equal((await put1('YHZ', { airline: { code: 'PD', name: SIGN } })).status, 200, 'one of the build needs no library');
});

test('there is an end to it: 40 white ones, 60 airlines; what is there can still be changed', async () => {
  const w = await world(), letters = 'ABCDEFGHIJ', put1 = (body) => w.call('PUT', '/api/studio/kit/YQM', body, 'yqm');
  const whites = {}, airlines = {};
  for (let i = 0; i < 40; i++) whites['/logos/a' + i + '.svg'] = WHITE;
  for (let i = 0; i < 60; i++) airlines[letters[i / 10 | 0] + letters[i % 10]] = { square: SIGN };
  w.m.set('studio:kit:YQM', JSON.stringify({ v: 1, logo: '', whites, airlines, later: 'kept' }));
  assert.equal((await put1({ white: { src: '/logos/one-more.svg', white: WHITE } })).status, 400); assert.equal((await put1({ airline: { code: 'ZZ', square: SIGN } })).status, 400);
  assert.equal((await put1({ white: { src: '/logos/a7.svg', white: SIGN } })).status, 200); assert.equal((await put1({ airline: { code: 'AA', name: SIGN } })).status, 200);
  const kept = JSON.parse(w.m.get('studio:kit:YQM')); assert.equal(kept.whites['/logos/a7.svg'], SIGN); assert.equal(kept.later, 'kept', 'what this build does not know stays');
  assert.deepEqual([Schema.KIT.whites, Schema.KIT.airlines, [...Schema.KIT.cuts]], [table(WORKER, 'STUDIO_KIT').whites, table(WORKER, 'STUDIO_KIT').airlines, [...table(WORKER, 'STUDIO_KIT').cuts]], 'the page knows the same');
});

test('a TV gets the logos of its airport with a design that has any logo in it, at the same version too; a design of words does not', async () => {
  const w = await world(), get = async (id, have) => (await w.call('GET', '/api/studio/live/YQM/' + id + (have ? '?have=1' : ''))).json;
  await w.call('PUT', '/api/studio/kit/YQM', { airline: { code: 'AC', square: SIGN } }, 'yqm');
  const want = { airport: '', whites: {}, airlines: { AC: { square: SIGN } } };
  await w.live(put(empty('fids', 'hall-list'), { type: 'flight-table', props: { direction: 'departures' }, layout: { x: 5, y: 5, w: 90, h: 80 } })); await w.live(put(empty('gids', 'gate-sign'), { type: 'flight-piece', props: { shows: 'logo' } })); await w.live(put(empty('gids', 'gate-words'), { type: 'text', props: { text: { en: 'Hello', fr: 'Bonjour' } } }));
  for (const id of ['hall-list', 'gate-sign']) for (const have of [false, true]) { const answer = await get(id, have); assert.deepEqual(answer.kit, want, id); assert.equal('logo' in answer, false, 'nobody asked for that of the company'); }
  assert.equal('kit' in await get('gate-words'), false);
  // something broken in the store is left out, not sent
  w.m.set('studio:kit:YQM', JSON.stringify({ airport: 'javascript:1', whites: { '/logos/a.svg': 7, 'x': WHITE }, airlines: { AC: { square: 'data:x' }, PD: { square: SIGN, more: 1 }, 'no': { square: SIGN } } }));
  assert.deepEqual((await get('hall-list')).kit, { airport: '', whites: {}, airlines: { PD: { square: SIGN } } });
});

test('a logo and a photo are saved and read back as they are, a plate can be put on and taken off, also in another look', async () => {
  const w = await world(), doc = put(put(empty('gids', 'gate-kept'), { id: 'mark', type: 'logo', props: { whose: 'own', plate: 'dark', align: 'right' } }), { type: 'city-photo', props: { radius: 2, opacity: 80 } });
  doc.scenes.push({ id: 'late', label: 'Late', priority: 20, rule: { kind: 'data', condition: 'gate-delayed' }, overrides: { mark: { props: { plate: 'none' } } } });
  await w.live(doc);
  const back = plain(Schema.normalizeDocument((await w.call('GET', '/api/studio/live/YQM/gate-kept')).json.document));
  assert.deepEqual(back.modules, plain(Schema.normalizeDocument(plain(doc))).modules);
  const c = tv('gids', [depart()], { gate: '4', ownLogo: COMPANY });
  assert.match(Render.canvasHTML(back, c), /has-plate is-dark/); assert.doesNotMatch(Render.canvasHTML(back, Object.assign({}, c, { scene: 'late' })), /has-plate/);
  const refused = async (module, want, family) => { const r = await w.call('PUT', '/api/studio/designs/YQM/bad-one', { document: Object.assign(empty(family || 'gids', 'bad-one'), { modules: [module] }) }, 'yqm'); assert.equal(r.status, 400, JSON.stringify(r.json)); assert.match(r.json.error, want); };
  await refused(part('logo', { whose: 'somebody' }), /somebody is not a logo the Studio has/); await refused(part('logo', { plate: 'pink' }), /plate/);
  await refused(part('city-photo'), /kind the Studio does not have: city-photo/, 'checkin');
});

test('a Manager brings a picture for an airport of theirs: a picture, 10 MB at most, 200 of them, and nobody else sees it', async () => {
  const w = await world();
  const got = await w.bring('yqm', '&category=airport-logo&airport=YQM');
  assert.equal(got.status, 200, JSON.stringify(got.json)); assert.equal(got.json.library, undefined, 'never the list of the others');
  assert.deepEqual([w.lib().length, w.lib()[0].airport, w.lib()[0].category, w.files.size], [1, 'YQM', 'airport-logo', 1]);
  // the airport of somebody else, no airport, a Manager with none, a person who only looks, nobody
  for (const [who, query] of [['yqm', '&airport=YHZ'], ['yqm', ''], ['bare', '&airport=YQM'], ['wall', '&airport=YQM'], ['yhz', '&airport=YQM']]) assert.equal((await w.bring(who, query)).status, 403, who + query);
  assert.equal((await w.bring(null, '&airport=YQM')).status, 401);
  // a film, whatever it is said to be for; a file of another kind; a drawing that runs something
  for (const query of ['&category=ads&airport=YQM', '&category=background&airport=YQM']) { const r = await w.bring('yqm', query, MP4, 'video/mp4'); assert.equal(r.status, 415, query); assert.match(r.json.error, /picture/); }
  const draw = (inner) => new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9">' + inner + '</svg>');
  for (const inner of ['<script>alert(1)</script>', '<image href="https://elsewhere.invalid/p.png"/>', '<rect onclick="x()"/>']) assert.equal((await w.bring('yqm', '&category=airport-logo&airport=YQM', draw(inner), 'image/svg+xml')).status, 415, inner);
  assert.equal((await w.bring('yqm', '&category=airport-logo&airport=YQM', draw('<rect width="9" height="9"/>'), 'image/svg+xml')).status, 200, 'a plain drawing is a logo');
  const big = new Uint8Array(10 * 1048576 + 1); big.set(PNG); assert.equal((await w.bring('yqm', '&category=background&airport=YQM', big)).status, 413);
  assert.equal(w.lib().length, 2);
  // who sees them: the Managers of that airport and an Admin, there; not the list the boards and the others read
  const seen = async (who, ap) => (await w.call('GET', '/api/studio/kit/' + ap, undefined, who)).json.pictures.length;
  assert.deepEqual([await seen('yqm', 'YQM'), await seen('admin', 'YQM'), await seen('admin', 'YHZ'), await seen('yhz', 'YQM'), await seen('yhz', 'YHZ'), await seen('wall', 'YQM')], [2, 2, 0, 0, 0, 0]);
  assert.doesNotMatch(JSON.stringify((await w.call('GET', '/api/studio/kit/YQM', undefined, 'yqm')).json), /uploadedBy/);
  const mine = await w.bring('admin', '&category=background'); assert.equal(mine.status, 200); assert.equal(mine.json.item.airport, undefined, 'what an Admin brings is for every airport');
  assert.deepEqual((await w.call('GET', '/api/media-library')).json.items.map((i) => i.id), [mine.json.item.id]);
  // full
  const lib = JSON.parse(w.m.get('media-library')); while (lib.items.filter((i) => i.airport === 'YQM').length < 200) lib.items.push({ id: 'x' + lib.items.length, type: 'image', airport: 'YQM', url: COMPANY });
  w.m.set('media-library', JSON.stringify(lib));
  const full = await w.bring('yqm', '&category=background&airport=YQM'); assert.equal(full.status, 409); assert.match(full.json.error, /^YQM has 200 pictures of its own, the most it can have\. Take out one/);
  assert.equal((await w.bring('yhz', '&category=background&airport=YHZ')).status, 200, 'another airport has its own 200'); assert.equal((await w.bring('admin', '&category=background')).status, 200);
});

test('a Manager takes out a picture of their airport when no screen has it; the others stay', async () => {
  const w = await world();
  const one = (await w.bring('yqm', '&category=background&airport=YQM')).json.item, ours = (await w.bring('admin', '&category=background')).json.item;
  const out = (who, id) => w.call('DELETE', '/api/media-library/' + id, undefined, who);
  for (const who of ['yhz', 'bare', 'wall']) assert.equal((await out(who, one.id)).status, 403, who);
  assert.equal((await out('yqm', ours.id)).status, 403, 'one of an Admin'); assert.equal((await out('yqm', 'no-such')).status, 403, 'told the same as of one that is not theirs');
  // on a saved design, though it was never on a TV
  const doc = put(empty('gids', 'gate-pic'), { type: 'image', props: { src: one.url } });
  assert.equal((await w.call('PUT', '/api/studio/designs/YQM/gate-pic', { document: doc }, 'yqm')).status, 200);
  for (const who of ['yqm', 'admin']) { const r = await out(who, one.id); assert.equal(r.status, 409, who); assert.match(r.json.error, /^A screen of YQM has this picture/); }
  assert.equal(w.files.size, 2);
  w.broken.add('studio:doc:YQM:gate-pic'); assert.equal((await out('yqm', one.id)).status, 503, 'not known is not free'); w.broken.clear();
  await w.call('DELETE', '/api/studio/designs/YQM/gate-pic', undefined, 'yqm');
  // the company logo of the screens, whoever brought it
  for (const item of [one, ours]) { await w.call('PUT', '/api/studio/kit/YQM', { logo: item.url }, 'yqm'); const r = await out('admin', item.id); assert.equal(r.status, 409); assert.match(r.json.error, /^It is a logo on the screens of YQM\./); }
  await w.call('PUT', '/api/studio/kit/YQM', { logo: '' }, 'yqm');
  const gone = await out('yqm', one.id); assert.equal(gone.status, 200, JSON.stringify(gone.json)); assert.equal(gone.json.library, undefined);
  assert.deepEqual([w.files.size, w.lib().map((i) => i.id)], [1, [ours.id]]);
});

// ═══ THE EDITOR ═══════════════════════════════════════════════════════════

// functions of studio.js as they stand, with what they call and read
const FUNCTIONS = new Set([...STUDIO.matchAll(/\n  (?:async )?function ([A-Za-z$]+)\(/g)].map((m) => m[1]));
const TABLES = new Set([...STUDIO.matchAll(/\n  const ([A-Z][A-Z_0-9]+) = /g)].map((m) => m[1]));
const STARTS = Object.fromEntries([...STUDIO.matchAll(/\n  let ([a-zA-Z]+) = ([^;\n]+);/g)].map((m) => [m[1], m[2]]));
const constant = (name) => new RegExp('\\n  const ' + name + ' = [\\s\\S]*?;\\n').exec(STUDIO)[0];
function studio(names, given) {
  const box = Object.assign({ NINE, Schema, Render, Boards, Templates, StudioData: Data, JSON, Promise, URLSearchParams, setTimeout, clearTimeout, console, window: Object.assign({ BoardStrings: Strings, OrionStudioFlight: Flight }, SHARED),
    airportContext: AIR, cloud: { signedIn: false, kit: { logo: '', pictures: [] }, sections: [], templates: [] }, selectedScene: 'default', selectedModuleId: null, view: 'simple', boardEditor: null, SAFE_INSET: 4, onBoard: () => Boards.isBoard(box.documentModel), renderCanvas() {}, render() {}, renderEasyPanel() {}, saveDraft() {}, toast() {}, selectModule(id) { box.selectedModuleId = id; },
    openAssetPicker: (then) => then('/logos/a.png'), flightRowsLoaded: true, flightRows: Data.PREVIEW_FLIGHTS.departures, arrivalRows: Data.PREVIEW_FLIGHTS.arrivals }, given);
  const run = [], tables = [];
  const need = (code) => {
    for (const m of code.replace(/(^|\s)\/\/[^\n]*/g, '').matchAll(/(?<![.\w$])([A-Za-z$][\w$]*)/g)) {
      const word = m[1];
      if (word in box) continue;
      if (FUNCTIONS.has(word) && !run.includes(word)) { run.push(word); need(lift(STUDIO, word)); }
      else if (TABLES.has(word) && !tables.includes(word)) { tables.push(word); need(constant(word)); }
      else if (Object.prototype.hasOwnProperty.call(STARTS, word)) { try { box[word] = vm.runInNewContext('(' + STARTS[word] + ')', {}); } catch (e) { /* made with the page */ } }
    }
  };
  names.forEach((name) => { if (!run.includes(name)) { run.push(name); need(lift(STUDIO, name)); } });
  tables.sort((a, b) => STUDIO.indexOf('\n  const ' + a + ' = ') - STUDIO.indexOf('\n  const ' + b + ' = '));
  vm.createContext(box);
  vm.runInContext(tables.map(constant).join('').replace(/\n  const /g, '\n  var ') + run.map((n) => lift(STUDIO, n)).join('\n'), box);
  return box;
}
const STAFF = /\bmodule|\bgroup|\blayer|\btoken|\bfield|\bprop\b|\bschema|\bcanvas|\bpublish|\bupload|\btemplate|%|\bpx\b/i;
const words = (markup) => markup.replace(/<[^>]*>/g, ' ');
const signed = (more) => Object.assign({ signedIn: true, canChange: true, role: 'operator', kit: { logo: '', pictures: [] } }, more);

test('the first "Your logo" of an airport opens the pictures, and is kept for every screen; the next one is there at once', async () => {
  const doc = empty('gids', 'gate-first'), sent = [], cloud = signed();
  const api = async (method, address, body) => { sent.push([method, address, plain(body)]); return { status: 200, data: { logo: body.logo } }; };
  const box = studio(['easyAdd'], { documentModel: doc, cloud, api, openAssetPicker: (then) => { sent.push('picker'); then(COMPANY); }, easyWindow() { sent.push('asked'); }, easyClose() {} });
  box.easyAdd('logo', 'own'); await settle();
  assert.deepEqual(sent, ['picker', ['PUT', '/api/studio/kit/YQM', { logo: COMPANY }]]);
  assert.deepEqual([cloud.kit.logo, doc.modules.length, doc.modules[0].props.whose], [COMPANY, 1, 'own']);
  assert.doesNotMatch(JSON.stringify(doc), /company\.png/, 'the design says whose logo, never which');
  box.easyAdd('logo', 'own'); await settle(); assert.deepEqual([sent.length, doc.modules.length], [2, 2]);
  // another one is asked first: it changes the TVs
  studio(['chooseOwnLogo'], { documentModel: doc, cloud, api, openAssetPicker: (then) => then('/logos/a.png'), easyWindow: (title, body) => sent.push(title + ' ' + words(body)), easyClose() {} }).chooseOwnLogo();
  assert.match(sent[sent.length - 1], /Change your logo\? .*Every screen of YQM that has it shows the new one, the TVs too\./); assert.doesNotMatch(sent[sent.length - 1], STAFF);
  // somebody who only looks, or is signed out, gets the piece and is told who chooses
  for (const who of [signed({ canChange: false, role: 'viewer' }), signed({ signedIn: false, canChange: false, role: '' })]) {
    const said = [], other = empty('gids', 'gate-look'), look = studio(['easyAdd'], { documentModel: other, cloud: who, toast: (t) => said.push(t), openAssetPicker: () => said.push('picker') });
    look.easyAdd('logo', 'own'); await settle(); assert.equal(other.modules.length, 1); assert.match(said.join(), /chooses the logo|Sign in to choose your logo/); assert.doesNotMatch(said.join(), /picker/);
  }
});

test('the window of pictures says at once that the one picked is for every screen of the airport', () => {
  // the window as it is written, with the search and what is there; asked for a plain picture it is as before
  const open = (ask, logo) => {
    const parts = {}, part = (id) => parts[id] = parts[id] || { innerHTML: '', value: '', listeners: {}, open: false, showModal() {}, close() {}, focus() {}, setSelectionRange() {}, addEventListener(name, f) { this.listeners[name] = f; } };
    const box = studio(['openAssetPicker', 'chooseOwnLogo'], { documentModel: empty('gids', 'gate-first'), cloud: signed({ kit: { logo: logo || '', pictures: [] } }), openAssetPicker: undefined, assetManifest: { items: [] }, mediaLibrary: [], mayBring: () => true, readAssets() {}, $: part, $$: () => [], document: {} });
    vm.runInContext(lift(STUDIO, 'openAssetPicker'), box);   // (the harness stands in for it elsewhere)
    ask(box); const said = () => words(part('#studioDialogContent').innerHTML).replace(/\s+/g, ' ').trim();
    const first = said(); part('#pickerSearch').value = 'logo'; part('#pickerSearch').listeners.input(); return [first, said()];
  };
  const own = open((box) => box.chooseOwnLogo());
  for (const said of own) { assert.match(said, /^Choose your logo The picture you pick becomes the logo of your company on every screen of YQM that has it, the TVs too\./, 'and it stays while somebody searches'); assert.doesNotMatch(said, STAFF); }
  assert.match(open((box) => box.chooseOwnLogo(), COMPANY)[0], /^Change your logo The picture you pick becomes/);
  for (const said of open((box) => box.openAssetPicker(() => {}))) { assert.match(said, /^Pick a picture Type a word to search/); assert.doesNotMatch(said, /every screen/); }
});

test('the panel of a logo and of the photo: few plain choices, each does something', () => {
  const panel = (type, props, cloud) => { const doc = put(empty('gids'), { type, props }); return studio(['partControls', 'partName', 'exactControls'], { documentModel: doc, foldsOpen: {}, languageLine: () => '', cloud: cloud || signed() }).partControls(doc.modules[0]); };
  const choices = (markup) => [...new Set([...markup.matchAll(/data-choice="(\w+)"/g)].map((m) => m[1]))];
  for (const markup of [panel('logo', {}), panel('logo', { whose: 'own' }), panel('city-photo', {}), panel('logo', { whose: 'own' }, signed({ canChange: false })), panel('logo', { whose: 'own' }, signed({ signedIn: false }))]) assert.doesNotMatch(words(markup), STAFF);
  assert.deepEqual(choices(panel('logo', {})), ['size', 'align', 'plate']); assert.deepEqual(choices(panel('city-photo', {})), ['here', 'shade', 'size'], 'and the city (v24310): of the flight, or of the airport; and how dark it is (v24325)');
  assert.match(panel('logo', { whose: 'own' }), /data-easy="own-logo">Choose your logo</); assert.match(panel('logo', { whose: 'own' }, signed({ kit: { logo: COMPANY, pictures: [] } })), />Change your logo</);
  assert.doesNotMatch(panel('logo', {}), /own-logo/); assert.doesNotMatch(panel('logo', { whose: 'own' }, signed({ canChange: false })), /data-easy="own-logo"/);
  assert.match(words(panel('logo', {}).split('<h3>Behind it</h3>')[1]), /Nothing\s+White\s+Dark/);
});

test('"Nothing" behind a logo or behind words, chosen in another look, is written down, so that the server keeps it', async () => {
  const doc = put(put(empty('gids', 'gate-looks'), { id: 'mark', type: 'logo', props: { plate: 'dark' } }), { id: 'words', type: 'text', props: { text: { en: 'Hello', fr: 'Bonjour' }, surface: 'solid' } });
  doc.scenes.push({ id: 'late', label: 'Late', priority: 20, rule: { kind: 'data', condition: 'gate-delayed' }, overrides: {} });
  const box = studio(['commitChoice'], { documentModel: doc, selectedScene: 'late' });
  box.commitChoice(doc.modules[0], 'plate', 'none', 'none'); box.commitChoice(doc.modules[1], 'surface', 'none', 'none');
  const w = await world(); await w.live(doc);
  const kept = (await w.call('GET', '/api/studio/live/YQM/gate-looks')).json.document;
  assert.deepEqual(kept.scenes.find((s) => s.id === 'late').overrides, { mark: { props: { plate: 'none' } }, words: { props: { surface: 'none' } } });
  // in the usual look it is not written at all
  box.selectedScene = 'default'; box.commitChoice(doc.modules[0], 'plate', 'none', 'none'); assert.equal('plate' in doc.modules[0].props, false);
  assert.match(STUDIO, /name === 'plate'\) \{ commitChoice\(module, 'plate', value, 'none'\);/);
});

test('who may bring a picture in the Studio: an Admin, and a Manager of that airport, 10 MB at most, a drawing as a logo', async () => {
  const asks = [], said = [];
  const run = async (cloud, file, kind) => { asks.length = said.length = 0; const box = studio(['uploadPicture', 'mayBring'], { documentModel: empty('gids'), mediaLibrary: [], cloud, toast: (t) => said.push(t), cloudRefusal: () => 'no', api: async (method, address) => { asks.push(address); return { status: 200, data: { item: { id: 'n', url: COMPANY } } }; } }); const got = await box.uploadPicture(file, 'Our logo', kind); return [box.mayBring(), got, asks[0] || '']; };
  const png = { type: 'image/png', size: 2000 }, manager = signed();
  assert.deepEqual(await run(manager, png, 'background'), [true, COMPANY, '/api/media-library/upload?category=background&label=Our%20logo&airport=YQM']);
  assert.equal(manager.kit.pictures[0].url, COMPANY, 'it is in the pictures of the airport at once');
  assert.match((await run(signed(), { type: 'image/svg+xml', size: 900 }, 'background'))[2], /category=airport-logo/);
  assert.deepEqual((await run(signed(), { type: 'image/png', size: 10 * 1048576 + 1 }, 'background')).slice(1), ['', '']); assert.match(said[0], /10 MB at most/);
  assert.doesNotMatch((await run(signed({ role: 'admin' }), png, 'background'))[2], /airport=/, 'an Admin, as before');
  assert.deepEqual(await run(signed({ canChange: false, role: 'viewer' }), png), [false, '', '']); assert.doesNotMatch(said.join(), STAFF);
});

// ═══ WHAT A GATE ALWAYS SAYS ══════════════════════════════════════════════

const band = (markup) => { const m = /<div class="cm-always is-(\w+)[^>]*>([\s\S]*)$/.exec(markup); return m ? [m[1], says(m[2])] : null; };
const at = (status, more) => tv('gids', [depart(Object.assign({ number: 'PD 2370', iata: 'PD', name: 'Porter', city: 'Ottawa', code: 'YOW', status, inMinutes: 5 }, more))], { gate: '4' });
const gateOf = (...parts) => parts.reduce((doc, [type, props, more]) => put(doc, Object.assign({ type, props }, more)), empty('gids', 'gate-band'));

test('a final call and a cancelled flight are on the screen though no piece says them, in the nine languages', () => {
  const bare = gateOf(['flight-piece', { shows: 'city' }]);
  assert.equal(band(Render.canvasHTML(bare, at('Expected', { inMinutes: 90 }))), null, 'nothing to say, nothing there');
  for (const code of NINE) {
    const speak = { language: code, languages: [code], direction: code === 'ar' ? 'rtl' : 'ltr' };
    for (const [status, name, key] of [['FinalCall', 'final', 'stFinalCall'], ['Cancelled', 'cancelled', 'stCancelled']]) {
      const got = band(Render.canvasHTML(bare, Object.assign(at(status), speak)));
      assert.equal(got && got[0], name, code + ' ' + status);
      assert.ok(got[1].toLocaleLowerCase(code).includes(Strings.bs(key, code).toLocaleLowerCase(code)), code + ': ' + got[1]); assert.match(got[1], /PD 2370/);
    }
  }
  // by the clock of the gate boards too, where the airport says nothing
  assert.equal(band(Render.canvasHTML(bare, at('Expected', { inMinutes: 6, type: 'E295' })))[0], 'final');
  assert.equal(band(Render.canvasHTML(bare, at('Expected', { inMinutes: 28, type: 'E295' }))), null, 'boarding is not one of the three');
  // an empty screen says it as well: no part at all is no reason to miss a flight
  assert.equal(band(Render.canvasHTML(empty('gids'), at('Cancelled')))[0], 'cancelled');
});

test('a piece that says it keeps the band away, as long as passengers can see that piece', () => {
  const c = at('Cancelled'), has = (doc, scene) => !!band(Render.canvasHTML(doc, Object.assign({}, c, scene ? { scene } : {})));
  const status = (more) => ['flight-piece', { shows: 'status' }, Object.assign({ id: 'st' }, more)];
  assert.equal(has(gateOf(status())), false); assert.equal(has(gateOf(status({ enabled: false }))), true, 'hidden');
  const cover = (props, layout, more) => gateOf(status(), ['box', Object.assign({ fill: '#102030' }, props), Object.assign({ layout: layout || { x: 0, y: 0, w: 60, h: 40 }, order: 9 }, more)]);
  assert.equal(has(cover()), true, 'under a colour box'); assert.equal(has(cover({ opacity: 40 })), false, 'seen through it'); // (half a word is no word; something at its edge takes nothing away)
  const its = gateOf(status()).modules[0].layout, left = (share) => ({ x: its.x - 2, y: its.y - 2, w: 2 + its.w * share, h: its.h + 4 });
  assert.equal(has(cover({}, left(0.5))), true, 'half of it under the box'); assert.equal(has(cover({}, left(0.1))), false, 'its edge');
  const under = cover(); under.modules[1].order = -1; assert.equal(has(under), false, 'the box is behind it');
  // taken off in the look that is on
  const doc = gateOf(status()); doc.scenes.push({ id: 'gone', label: 'Gone', priority: 20, rule: { kind: 'data', condition: 'gate-cancelled' }, overrides: { st: { enabled: false } } });
  assert.deepEqual([has(doc), has(doc, 'gone')], [false, true]);
  // a list of flights is no such piece
  assert.equal(has(gateOf(['flight-table', {}])), true);
});

test('a gate change has the band whatever is on the screen, above everything else it says, and nothing under it is hidden', () => {
  const doc = gateOf(['flight-piece', { shows: 'status' }]), move = { flight: 'AC 7995', city: 'Montréal', to: '3' };
  const c = Object.assign(at('Expected', { inMinutes: 90 }), { gateMoves: [move] });
  for (const code of NINE) {
    const got = band(Render.canvasHTML(doc, Object.assign({}, c, { language: code, languages: [code] })));
    assert.equal(got[0], 'moved'); assert.match(got[1], /AC 7995/); assert.match(got[1], /Montréal/); assert.match(got[1], /3/);
    const same = got[1].toLocaleLowerCase(code); assert.ok(same.includes(Strings.bs('gateChange', code).toLocaleLowerCase(code)), code); assert.ok(same.includes(Strings.fmt('gateMovedProceed', code, { GATE: '3' }).toLocaleLowerCase(code)), code + ': ' + got[1]);
  }
  // the parts stand in the room above the band; without one the picture is as it was
  const html = Render.canvasHTML(doc, c), room = Number(/class="cm-room" style="height:([\d.]+)%/.exec(html)[1]), tall = Number(/class="cm-always[^>]*height:([\d.]+)%/.exec(html)[1]);
  assert.ok(Math.abs(room + tall - 100) < 0.05 && tall < 20, room + ' ' + tall); assert.doesNotMatch(Render.canvasHTML(doc, at('Expected', { inMinutes: 90 })), /cm-room/);
  // two things to say take turns, each for a whole round of the languages
  const bare = gateOf(['flight-piece', { shows: 'city' }]), both = Object.assign(at('Cancelled'), { gateMoves: [move], turns: ['en', 'fr'] }), seen = [];
  for (let s = 0; s < 96; s += 12) seen.push(band(Render.canvasHTML(bare, Object.assign({}, both, { nowMs: NOON + s * 1000 })))[0]);
  assert.deepEqual([...new Set(seen)].sort(), ['cancelled', 'moved']); for (let i = 0; i < 8; i += 2) assert.equal(seen[i], seen[i + 1], seen.join(' '));
  // the page draws again when what is said changes
  assert.notEqual(Render.alwaysTurn(doc, c), Render.alwaysTurn(doc, at('Expected', { inMinutes: 90 })));
});

test('the band is for the gate screens made from pieces: a ready design, a list and a belt are drawn as before', () => {
  const c = Object.assign(at('Cancelled'), { gateMoves: [{ flight: 'AC 1', city: 'X', to: '3' }] });
  const old = Schema.newDocument({ airport: AIR, family: 'gids', name: 'Old', id: 'old' });
  assert.equal(Render.saysAlways(old), false); assert.doesNotMatch(Render.canvasHTML(old, c), /cm-always|cm-room/);
  for (const family of ['fids', 'bids']) assert.equal(Render.saysAlways(empty(family)), false, family);
  assert.equal(Render.saysAlways(empty('gids')), true);
  // it is no part of the design: nothing of it is kept, and staff are told in one line
  assert.doesNotMatch(JSON.stringify(plain(Schema.normalizeDocument(plain(empty('gids'))))), /always/i);
  const quiet = { overrideTargetScene: () => null, turnsControl: () => '', looksControl: () => '', swatches: () => '', fold: () => '' }, line = /A final call, a cancelled flight and a gate change always show\./;
  assert.match(studio(['screenPanel'], Object.assign({ documentModel: empty('gids') }, quiet)).screenPanel([]), line); assert.doesNotMatch(studio(['screenPanel'], Object.assign({ documentModel: empty('bids') }, quiet)).screenPanel([]), line);
});

test('"Only to look" shows each of the three with the example flights', () => {
  const doc = gateOf(['flight-piece', { shows: 'city' }]), box = studio(['momentNow', 'baseRows', 'exampleClock', 'movedExample'], { documentModel: doc, clockNow: () => ({ minutes: 610 }) });
  const look = (moment) => { box.previewMoment = moment; return band(Render.canvasHTML(doc, { family: 'gids', airport: AIR, rows: { departures: box.baseRows('departures'), arrivals: [] }, flightNowMs: box.exampleClock(), nowMs: NOON, languages: ['en'], language: 'en', editing: true, gateMoves: box.movedExample() })); };
  assert.deepEqual(['final', 'cancelled', 'moved', 'waiting', 'boarding', 'none'].map((m) => (look(m) || ['-'])[0]), ['final', 'cancelled', 'moved', '-', '-', '-']);
  assert.match(look('moved')[1], /Please proceed to Gate \w+/i);
});

// ═══ THE TV ═══════════════════════════════════════════════════════════════

// the scripts of the player, in the order its page has them, as far as they
// draw; the answers are handed in, the timers run by hand
const PAGE = read('fids-current/studio/player.html');
const FILES = ['board-strings.js', 'studio-airports.js', 'studio-flight.js', 'studio-data.js', 'studio-schema.js', 'shared-names.js', 'airport-coords.js', 'studio-city.js', 'studio-render.js', 'studio-player.js'];
// (more: what else is on the page; skew(ms) puts its clock forward)
async function playerTv(search, answers, rows, more) {
  const nodes = {}, timers = [], asked = [];
  const node = (id) => nodes[id] || (nodes[id] = { id, hidden: true, innerHTML: '', textContent: '', className: '', dataset: {}, style: {}, attrs: {}, setAttribute(k, v) { this.attrs[k] = String(v); }, removeAttribute(k) { delete this.attrs[k]; } });
  const kept = {};
  let ahead = 0;
  class PageDate extends Date { constructor(...a) { if (a.length) super(...a); else super(Date.now() + ahead); } static now() { return Date.now() + ahead; } }
  const win = { Date: PageDate, URLSearchParams, URL, console, Intl, TextEncoder, location: { search, hostname: 'yqm.orionconnected.com', replace(u) { win.went = u; } },
    localStorage: { getItem: (k) => (k in kept ? kept[k] : null), setItem(k, v) { kept[k] = String(v); }, removeItem(k) { delete kept[k]; } },
    document: { querySelector: (sel) => node(sel.replace(/^#/, '')), createElement: () => ({ addEventListener() {} }), head: { appendChild() {} }, title: '' },
    fetch: async (url) => { const u = String(url).replace(/[?&]_oc=\d+$/, ''); asked.push(u); const found = Object.keys(answers).find((k) => u.includes(k)); if (!found) throw new Error('offline'); return { ok: true, status: 200, json: async () => plain(answers[found]) }; },
    setInterval: (f, ms) => timers.push({ f, ms }), setTimeout: (f, ms) => timers.push({ f, ms, once: true }), clearTimeout() {}, clearInterval() {}, addEventListener() {}, adbFetch: async (iata, direction) => rows(iata, direction) };
  Object.assign(win, more);
  win.window = win.self = win.top = win;
  vm.createContext(win);
  for (const f of FILES) vm.runInContext(read('fids-current/js/' + f), win, { filename: f });
  await settle();
  return { nodes, asked, win, set(k, v) { answers[k] = v; }, skew(ms) { ahead += ms; }, html: () => nodes.playerFrame.innerHTML, says: () => says(nodes.playerFrame.innerHTML), run: async (ms) => { for (const t of timers.filter((x) => x.ms === ms)) t.f(); await settle(); } };
}

// a gate TV of an airport with a design, as the server hands both over
const gateTv = (doc, rows, answers, more) => playerTv('?ap=' + doc.airport.iata + '&screen=GATE44&design=' + doc.id + '&board=' + doc.family + '&' + (doc.family === 'bids' ? 'belt=2' : 'gate=4'),
  Object.assign({ '/api/screens/GATE44': { claimed: true, id: 'GATE44', name: 'TV', airport: doc.airport.iata, board: doc.family, gate: doc.family === 'gids' ? '4' : '', belt: doc.family === 'bids' ? '2' : '', choices: { langs: ['en'] }, design: doc.id }, ['/api/studio/live/' + doc.airport.iata + '/' + doc.id]: { version: 1, document: plain(Schema.normalizeDocument(plain(doc))) }, '/api/dry-dock': { docked: [], auto: [] }, '/wxcurrent': { current: { temperature_2m: 1, weather_code: 0 }, hourly: {} } }, answers), rows, more);
test('a TV: the logo of the company comes with the design and changes while the design stays; the photo is that of its flight', async () => {
  const doc = put(put(empty('gids', 'gate-tv'), { type: 'logo', props: { whose: 'own' } }), { type: 'city-photo' }), now = Date.now(), address = '/api/studio/live/YQM/gate-tv';
  const answers = { [address]: { version: 1, logo: COMPANY, document: plain(Schema.normalizeDocument(plain(doc))) } };
  const t = await gateTv(doc, () => ({ departures: [depart({ now, inMinutes: 80 })], arrivals: [] }), answers);
  const src = () => [...t.html().matchAll(/<img src="([^"]*)"/g)].map((m) => m[1]).sort();
  assert.ok(src().includes(COMPANY), src().join(' ')); assert.ok(src().some((s) => /^\/logos\/cities\/YYZ(-night)?\.jpg$/.test(s)), src().join(' '));
  const other = COMPANY.replace('company', 'new-one');
  t.set(address, { version: 1, same: true, logo: other }); await t.run(60000); assert.ok(src().includes(other), 'the same version, another logo');
  t.set(address, { version: 1, same: true }); await t.run(60000); assert.ok(src().includes(other), 'the server could not read it: the TV keeps its own');
  t.set(address, { version: 1, same: true, logo: '' }); await t.run(60000); assert.ok(!src().some((s) => /r2\.dev/.test(s)), 'taken off');
});

test('the small note of which design it is stands clear of the name of who took the photo; a TV has no such note', async () => {
  const named = Object.keys(table(CORE, '_WX_CITY_CREDIT')).find((key) => !/night/.test(key) && City.photoOf(key)), now = Date.now();
  const doc = put(empty('gids', 'gate-note'), { type: 'city-photo', layout: { x: 0, y: 0, w: 100, h: 100 } }), address = '/api/studio/live/YQM/gate-note', answers = { [address]: { version: 1, document: plain(Schema.normalizeDocument(plain(doc))) } };
  const list = (code) => () => ({ departures: [depart({ now, inMinutes: 80, code, city: 'X' })], arrivals: [] }), note = (t) => t.nodes.playerBadge;
  const shown = await playerTv('?ap=YQM&design=gate-note&gate=4', answers, list(named)); assert.match(shown.html(), /fx-photo-credit/, named); assert.equal(note(shown).hidden, false); assert.match(note(shown).className, /^player-badge is-left$/);
  const other = await playerTv('?ap=YQM&design=gate-note&gate=4', answers, list('QZZ')); assert.doesNotMatch(other.html(), /fx-photo-credit/); assert.equal(note(other).className, 'player-badge');
  const wall = await gateTv(doc, list(named), answers); assert.equal(note(wall).hidden, true);
  assert.match(read('fids-current/css/studio-player.css'), /\.player-badge\.is-left\{right:auto;left:12px\}/);
});

test('a TV of a gate: a flight that moves away says where it is now, until it leaves; its cancelled flight says so', async () => {
  const doc = put(empty('gids', 'gate-moves'), { type: 'flight-piece', props: { shows: 'flight' } }), now = Date.now();
  const list = { gate: '4', status: 'Expected' }, ottawa = () => depart({ number: 'PD 2370', iata: 'PD', name: 'Porter', city: 'Ottawa', code: 'YOW', gate: list.gate, status: list.status, inMinutes: 70, now });
  const next = depart({ number: 'WS 3355', iata: 'WS', name: 'WestJet', city: 'Calgary', code: 'YYC', gate: '4', inMinutes: 150, now });
  const t = await gateTv(doc, (iata, direction) => direction === 'Departure' ? { departures: [ottawa(), next] } : { arrivals: [] });
  assert.equal(band(t.html()), null, 'first seen at this gate: no change'); assert.match(t.says(), /2370/);
  list.gate = '3'; await t.run(60000); await t.run(1000);
  assert.deepEqual(band(t.html())[0], 'moved', t.says()); assert.match(band(t.html())[1], /2370.*Ottawa.*proceed to Gate 3/i); assert.match(t.says(), /3355/, 'the screen itself is on to its next flight');
  // it moves back: no notice any more
  list.gate = '4'; await t.run(60000); await t.run(1000); assert.equal(band(t.html()), null);
  list.gate = '3'; await t.run(60000); await t.run(1000); assert.equal(band(t.html())[0], 'moved');
  list.status = 'Departed'; await t.run(60000); await t.run(1000); assert.equal(band(t.html()), null, 'it has left');
  // the flight of the gate itself
  list.gate = '4'; list.status = 'Cancelled'; const off = await gateTv(doc, (iata, direction) => direction === 'Departure' ? { departures: [ottawa()] } : { arrivals: [] });
  assert.equal(band(off.html())[0], 'cancelled'); assert.match(off.says(), /2370 Ottawa/);
  // a ready gate design of before watches nothing and says nothing
  const old = await gateTv(Schema.newDocument({ airport: AIR, family: 'gids', name: 'Old', id: 'old-gate' }), (iata, direction) => direction === 'Departure' ? { departures: [ottawa()] } : { arrivals: [] });
  assert.doesNotMatch(old.html(), /cm-always/);
});

test('the logo an airport was given before there was a library can have a white version; that of another airport cannot', async () => {
  const w = await world(), old = COMPANY.replace('media-library/company.png', 'airports/YQM/logo.svg'), put1 = (ap) => w.call('PUT', '/api/studio/kit/' + ap, { white: { src: old, white: WHITE } }, 'admin');
  const r = await put1('YQM'); assert.equal(r.status, 200, JSON.stringify(r.json)); assert.deepEqual(r.json.kit.whites, { [old]: WHITE }); assert.equal((await put1('YHZ')).status, 400);
});

test('two people change the logos of an airport at the same moment: all of it is there', async () => {
  const w = await world(), put1 = (body) => w.call('PUT', '/api/studio/kit/YQM', body, 'yqm'); await put1({ logo: '' });
  const all = await Promise.all([put1({ airport: SIGN }), put1({ white: { src: SIGN, white: WHITE } }), put1({ airline: { code: 'PD', square: SIGN } }), put1({ airline: { code: 'PD', name: WHITE } })]);
  assert.deepEqual(all.map((one) => one.status), [200, 200, 200, 200]);
  assert.deepEqual((await w.call('GET', '/api/studio/kit/YQM', undefined, 'wall')).json.kit, { airport: SIGN, whites: { [SIGN]: WHITE }, airlines: { PD: { square: SIGN, name: WHITE } } });
});
