// ═══════════════════════════════════════════════════════════════════════════
// THE READY TEMPLATES OF THE STUDIO (v24310): js/studio-templates.js and the
// start page that offers them.
//
//   the list     each is made of the pieces of the list Add, under names of
//                their own, with words that stand in all nine languages
//   the server   it takes every one of them as it is, and it goes live
//   the places   in both shapes, in every look: nothing out of the picture,
//                nothing on something else where it should not be
//   the turn     a wide screen turned tall is the tall template, and back it
//                is as staff had it
//   the set      three designs with a small mark; one alone is just a screen
//   the pieces   what the templates brought: the city of the airport, a place
//                for adverts that is never empty, large lists, one belt
//   by hand      a set made, looked through, changed, put on three TVs, one of
//                it deleted, in a browser; nothing is kept before a change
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
const { open, PACE, pageText } = require('./render/studio-browser.js');

const ROOT = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const STUDIO = read('fids-current/js/studio.js');
const WORKER = read('workers/fids-proxy.js');
const SOURCE = read('fids-current/js/studio-templates.js');
const Strings = require('../fids-current/js/board-strings.js');
const SHARED = {};
vm.runInNewContext(read('fids-current/js/shared-names.js'), { window: SHARED });
// (and how each airline calls its passengers)
globalThis.FIDSBoardSeq = require('../fids-current/js/boarding-sequence.js');
Object.assign(globalThis, SHARED);
const Schema = require('../fids-current/js/studio-schema.js');
const Templates = require('../fids-current/js/studio-templates.js');
const Render = require('../fids-current/js/studio-render.js');
const Data = require('../fids-current/js/studio-data.js');
const Flight = require('../fids-current/js/studio-flight.js');
const Boards = require('../fids-current/js/studio-board.js');

const NINE = ['en', 'fr', 'es', 'de', 'it', 'pt', 'ja', 'zh', 'ar'];
const SHAPES = ['wide', 'tall'];
const MIN = 60000;
const plain = (value) => JSON.parse(JSON.stringify(value));
const AIR = { id: 'yqm', iata: 'YQM', name: 'Greater Moncton', timezone: 'America/Moncton', siteHost: 'yqm.orionconnected.com' };
const PORT = { id: 'yhz', iata: 'YHZ', name: 'Halifax', timezone: 'America/Halifax', siteHost: 'yhz.orionconnected.com' };
const says = (markup) => String(markup).replace(/<svg[\s\S]*?<\/svg>/g, ' ').replace(/<[^>]*>/g, ' ').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();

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
// functions of studio.js as they stand, with what they call and read
const FUNCTIONS = new Set([...STUDIO.matchAll(/\n  (?:async )?function ([A-Za-z$]+)\(/g)].map((m) => m[1]));
const TABLES = new Set([...STUDIO.matchAll(/\n  const ([A-Z][A-Z_0-9]+) = /g)].map((m) => m[1]));
const STARTS = Object.fromEntries([...STUDIO.matchAll(/\n  let ([a-zA-Z]+) = ([^;\n]+);/g)].map((m) => [m[1], m[2]]));
const constant = (name) => new RegExp('\\n  const ' + name + ' = [\\s\\S]*?;\\n').exec(STUDIO)[0];
function studio(names, given) {
  const store = {};
  const box = Object.assign({ NINE, Schema, Render, Boards, Templates, StudioData: Data, JSON, Promise, URLSearchParams, setTimeout, clearTimeout, console, window: Object.assign({ BoardStrings: Strings, OrionStudioFlight: Flight }, SHARED),
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem(k, v) { store[k] = String(v); }, removeItem(k) { delete store[k]; } }, store, location: { search: '?ap=YQM' }, stood: {}, Sign: null,
    airportContext: AIR, cloud: { signedIn: false, docs: {}, kit: { logo: '', pictures: [] }, sections: [], templates: [] }, selectedScene: 'default', selectedModuleId: null, view: 'simple', boardEditor: null, SAFE_INSET: 4, onBoard: () => Boards.isBoard(box.documentModel), renderCanvas() {}, render() {}, renderEasyPanel() {}, saveDraft() {}, toast() {}, selectModule(id) { box.selectedModuleId = id; },
    loadDocuments: () => [], flightRowsLoaded: true, flightRows: Data.PREVIEW_FLIGHTS.departures, arrivalRows: Data.PREVIEW_FLIGHTS.arrivals }, given);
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
// no word of the trade in front of staff
const STAFF = /\bmodule|\bgroup|\blayer|\btoken|\bfield|\bprop\b|\bschema|\bcanvas|\bpublish|\bupload|%|\bpx\b/i;

// every screen of every template as the Studio makes it, wide or tall
const maker = (air) => studio(['templateScreens', 'templateNames', 'wordsToMaps'], { airportContext: air || AIR, documentModel: Schema.newDocument({ airport: air || AIR, family: 'fids', fromEmpty: true, name: 'A', id: 'a' }), freshOne: null });
const screensOf = (template, shape, air) => plain(maker(air).templateScreens(template)).map((doc) => (shape === 'tall' ? Templates.turn(doc, 'tall') : doc));
const each = (run) => { for (const template of Templates.LIST) for (const shape of SHAPES) screensOf(template, shape).forEach((doc, index) => run(doc, template, shape, index)); };

// ═══ THE LIST ═════════════════════════════════════════════════════════════

test('eight templates, each with a name for staff; the set of a gate is three screens', () => {
  const NAMES = maker().TEMPLATE_NAMES, LOOKS = maker().TEMPLATE_LOOKS;
  assert.deepEqual(Object.keys(NAMES), Templates.LIST.map((t) => t.id), 'each has its name');
  for (const template of Templates.LIST) for (const screen of template.screens) for (const look of screen.looks) { assert.ok(LOOKS[look.when], look.when); assert.doesNotMatch(LOOKS[look.when], STAFF); }
  for (const template of Templates.LIST) for (const doc of screensOf(template, 'wide')) for (const scene of doc.scenes) assert.ok(scene.label, template.id);
  assert.deepEqual(Templates.LIST.map((t) => [t.id, NAMES[t.id], t.family, t.screens.length]), [['gate-set', 'Gate, 3 screens', 'gids', 3], ['gate-one', 'Gate, one screen', 'gids', 1], ['gate-board', 'Gate, as on our boards', 'gids', 1], ['flight-list', 'Flight list', 'fids', 1], ['flight-board', 'Flight list, as on our boards', 'fids', 1], ['baggage', 'Baggage', 'bids', 1], ['baggage-board', 'Baggage, as on our boards', 'bids', 1], ['check-in', 'Check-in', 'checkin', 1]]);
  for (const template of Templates.LIST) { assert.doesNotMatch(NAMES[template.id], STAFF); assert.ok(template.screens.length <= Schema.SET_MOST); }
});

test('a template is made of the pieces of the list Add and of nothing else, each under a name no other has', () => {
  const ids = [];
  for (const template of Templates.LIST) for (const screen of template.screens) {
    ids.push(...screen.parts.map((one) => one.id));
    const doc = Schema.newDocument({ airport: AIR, family: template.family, blank: true, fromEmpty: Schema.hasPieces(template.family), name: 'A', id: 'a' });
    const list = studio(['addList'], { documentModel: doc }).addList();
    for (const one of screen.parts) {
      assert.match(one.id, /^[a-z0-9]+-[a-z]+$/);
      // (the two parts of a check-in screen are on it from the start: Hide and Show)
      if (template.family === 'checkin' && one.type !== 'text' && !Schema.OPEN_PARTS.checkin.includes(one.type)) { assert.ok(Schema.newDocument({ airport: AIR, family: 'checkin', name: 'B', id: 'b' }).modules.some((m) => m.type === one.type), one.id); continue; }
      const offered = one.type === 'flight-piece' ? [`data-easy-add="flight-piece" data-shows="${one.props.here && template.family === 'bids' ? 'here' : one.props.shows}"`] : null;
      if (offered) assert.ok(list.includes(offered[0]), one.id);
      else assert.match(list, new RegExp('data-easy-add="' + one.type + '"'), one.id);
    }
  }
  assert.equal(new Set(ids).size, ids.length, 'a part keeps its name in the design: two of one name could not be told apart');
});

test('the words of a template are ready words of the boards, whole in nine languages, at this airport and at another', () => {
  for (const air of [AIR, PORT]) for (const template of Templates.LIST) plain(maker(air).templateScreens(template)).forEach((doc, index) => {
    const wanted = template.screens[index].parts.filter((one) => one.type === 'text'), made = doc.modules.filter((m) => m.type === 'text');
    assert.deepEqual(made.map((m) => m.id), wanted.map((one) => one.id), 'none was left out');
    for (const one of wanted) assert.ok(one.words.length && one.props.text === undefined, 'a key of the boards, no words of its own');
    for (const m of made) { assert.deepEqual(Object.keys(m.props.text).sort(), NINE.slice().sort()); for (const word of Object.values(m.props.text)) { assert.ok(word.trim()); assert.doesNotMatch(word, /\{/); } }
  });
  // a key that misses one language is no words at all: the part stays away
  const one = Templates.make(Templates.find('flight-list').screens[0], 'wide', () => null, '');
  assert.ok(!one.modules.some((m) => m.type === 'text')); assert.ok(one.modules.length);
});

test('no name, no picture and no address stands in the file: everything follows the airport and the flight', () => {
  assert.doesNotMatch(SOURCE.replace(/\/\*[\s\S]*?\*\//g, ''), /https?:|\/logos\/|\.png|\.jpg|\.svg|YQM|Moncton/);
  // the editor has it, a TV does not
  const page = read('fids-current/studio/index.html'), at = (file) => page.indexOf('src="../js/' + file + '?v=');
  assert.ok(at('studio-schema.js') > 0 && at('studio-schema.js') < at('studio-templates.js') && at('studio-templates.js') < at('studio.js'));
  assert.equal(/studio-templates\.js\?v=(\d+)/.exec(page)[1], /studio\.js\?v=(\d+)/.exec(page)[1]);
  assert.doesNotMatch(read('fids-current/studio/player.html'), /studio-templates/);
});

// ═══ THE SERVER ═══════════════════════════════════════════════════════════

async function world() {
  const mod = await import(path.join(ROOT, 'workers', 'fids-proxy.js'));
  const m = new Map(), pass = crypto.randomBytes(12).toString('hex'), salt = crypto.randomBytes(16);
  const kv = { async get(k, o) { if (!m.has(k)) return null; const v = m.get(k); return (o === 'json' || (o && o.type === 'json')) ? JSON.parse(v) : v; }, async put(k, v) { m.set(k, String(v)); }, async delete(k) { m.delete(k); },
    async list(o) { const p = (o && o.prefix) || ''; return { keys: [...m.keys()].filter((k) => k.startsWith(p)).sort().map((name) => ({ name })), list_complete: true }; } };
  m.set('user:admin', JSON.stringify({ password: { alg: 'pbkdf2-sha256', salt: salt.toString('base64'), iterations: 1000, hash: crypto.pbkdf2Sync(pass, salt, 1000, 32, 'sha256').toString('base64') }, role: 'admin', displayName: 'admin', createdAt: '2026-01-01T00:00:00.000Z' }));
  const env = { FIDS_USERS: kv, JWT_SECRET: crypto.randomBytes(24).toString('hex') };
  const call = async (method, p, body, token) => {
    const headers = { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.9' };
    if (token) headers.Authorization = 'Bearer ' + token;
    const res = await mod.default.fetch(new Request('https://fids-proxy.test' + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env, { waitUntil() {}, passThroughOnException() {} });
    return { status: res.status, json: await res.json().catch(() => null) };
  };
  const token = (await call('POST', '/auth/login', { username: 'admin', password: pass })).json.token;
  return { m, staff: (method, p, body) => call(method, p, body, token), save: (doc, ap) => call('PUT', '/api/studio/designs/' + (ap || 'YQM') + '/' + doc.id, { document: doc }, token), list: async () => Object.values((await call('GET', '/api/studio/designs/YQM', undefined, token)).json.docs),
    live: async (doc, ap) => { const where = ap || 'YQM', p = await call('POST', '/api/studio/designs/' + where + '/' + doc.id + '/publish', undefined, token); assert.equal(p.status, 200, doc.name + JSON.stringify(p.json)); return (await call('GET', '/api/studio/live/' + where + '/' + doc.id)).json.document; } };
}
const bare = (doc) => plain(Object.assign({}, Schema.normalizeDocument(plain(doc)), { updatedAt: '', status: '' }));

test('the server takes every template as it is, in both shapes and at another airport, and it goes live so', async () => {
  const w = await world();
  let seen = 0;
  for (const air of [AIR, PORT]) for (const template of Templates.LIST) for (const shape of SHAPES) for (const doc of screensOf(template, shape, air)) {
    const answer = await w.save(doc, air.iata); assert.equal(answer.status, 200, template.id + ' ' + shape + ' ' + JSON.stringify(answer.json));
    const live = await w.live(doc, air.iata), name = template.id + ' ' + shape;
    assert.deepEqual(bare(live), bare(doc), name);
    for (const key of ['canvas', 'modules', 'scenes']) assert.deepEqual(plain(live[key]), plain(Schema.normalizeDocument(plain(doc)))[key], name + ': ' + key);
    seen++;
  }
  assert.equal(seen, 40);
});

test('the page and the server hold the same lists of what the templates brought', () => {
  const list = (name) => plain(vm.runInNewContext('(' + new RegExp('const ' + name + ' = (?:new Set\\()?(\\[[\\s\\S]*?\\])').exec(WORKER)[1] + ')'));
  assert.ok(Schema.SCENE_RULE_CONDITIONS.some((c) => c.id === 'gate-last' && c.family === 'gids')); assert.match(WORKER, /["']gate-last["']/);
  assert.equal(Number(/STUDIO_SET_MOST = (\d+)/.exec(WORKER)[1]), Schema.SET_MOST);
  for (const key of ['here', 'instead', 'quiet', 'white', 'big', 'oneBelt']) assert.match(WORKER, new RegExp('\\b' + key + ': \\{ yes: true \\}'), key);
  assert.ok(list);
});

test('what the templates brought is checked: a yes is a yes, and a word that is not one of the list is refused', async () => {
  const w = await world(), doc = (family, type, props) => Object.assign(Schema.newDocument({ airport: AIR, family, fromEmpty: true, name: 'T', id: 't-' + family }), { modules: [{ id: 'one', type, enabled: true, order: 1, props, layout: { x: 5, y: 5, w: 40, h: 40 } }] });
  for (const [family, type, props] of [['gids', 'city-photo', { here: 'yes' }], ['gids', 'flight-piece', { shows: 'countdown', instead: 'yes' }], ['gids', 'advertisement', { quiet: 1 }], ['fids', 'logo', { white: 'yes' }], ['fids', 'flight-table', { big: 2 }], ['bids', 'claim-table', { oneBelt: 'two' }]]) {
    const answer = await w.save(doc(family, type, props)); assert.equal(answer.status, 400, JSON.stringify(props)); assert.match(answer.json.error, new RegExp(Object.keys(props).pop()));
  }
  for (const [family, type, props] of [['gids', 'city-photo', { here: true }], ['gids', 'flight-piece', { shows: 'countdown', instead: true }], ['gids', 'advertisement', { quiet: true }], ['fids', 'logo', { white: true }], ['fids', 'flight-table', { big: true }], ['bids', 'claim-table', { oneBelt: true }]]) assert.equal((await w.save(doc(family, type, props))).status, 200, JSON.stringify(props));
});

// ═══ THE THREE STEPS OF CHECK-IN ══════════════════════════════════════════

const STEP_WORDS = ['checkinOnline', 'checkinBags', 'checkinSecurity'];
// the steps as a TV draws them: of an airline, in the languages it shows
function steps(props, air, langs, more) {
  const doc = plain(screensOf(Templates.find('check-in'), (more || {}).shape || 'wide')[0]);
  doc.modules.find((m) => m.type === 'checkin-steps').props = props || {};
  doc.modules.filter((m) => m.type !== 'checkin-steps').forEach((m) => { m.props.airline = air; });
  const markup = Render.canvasHTML(Schema.normalizeDocument(doc), { airport: AIR, family: 'checkin', scene: 'default', language: langs[0], languages: langs, direction: langs[0] === 'ar' ? 'rtl' : 'ltr', rows: { departures: [], arrivals: [] }, clock: {}, nowMs: Date.now() });
  const at = markup.indexOf('<div class="fx-facts fx-desk');
  return at === -1 ? '' : markup.slice(at);
}

test('the three steps of check-in: a picture and a line for each, in the languages of the screen, whole in all nine', () => {
  for (const key of STEP_WORDS.concat('checkinDay')) assert.equal(new Set(NINE.map((lang) => { const word = Strings.bs(key, lang); assert.ok(word && word.trim(), key + ' ' + lang); return word; })).size, 9, key);
  for (const lang of NINE) for (const shape of SHAPES) {
    const other = lang === 'en' ? 'fr' : 'en', seen = steps({}, 'PD', [lang, other], { shape }), said = says(seen);
    assert.equal((seen.match(/<svg /g) || []).length, 3);
    for (const key of STEP_WORDS) for (const l of [lang, other]) assert.ok(said.replace(/ /g, '').includes(Strings.bs(key, l).replace(/ /g, '')), lang + ' ' + shape + ' ' + key + ' ' + l + ': ' + said);
    assert.match(seen, new RegExp('^<div [^>]*dir="' + (lang === 'ar' ? 'rtl' : 'ltr') + '"'));
  }
  // a hyphen does not end a line, and words of two kinds of letters stay whole
  assert.match(steps({}, 'PD', ['fr', 'en']), /<span class="fx-clause">Enregistrez-vous<\/span> en ligne/);
  assert.doesNotMatch(steps({}, 'PD', ['ja', 'zh']), /class=<|="<span/);
});

test('from 24 hours before: said for the airlines whose own pages say so, for another only when staff say so, and never against them', () => {
  const day = Strings.bs('checkinDay', 'en'), has = (props, air) => steps(props, air, ['en', 'fr']).includes(day);
  for (const air of ['AC', 'PB', 'PD', 'WS']) { assert.equal(has({}, air), true, air); assert.equal(has({ sayHours: 'no' }, air), false, air); }
  for (const air of ['TS', 'F8', 'DL', '']) { assert.equal(has({}, air), false, air); assert.equal(has({ sayHours: 'yes' }, air), true, air); }
  assert.equal(has({ sayHours: 'yes', stepOnline: false }, 'PD'), false);
});

test('a step staff leave out is not there, and with none of them the place is clear', () => {
  const props = ['stepOnline', 'stepBags', 'stepSecurity'];
  props.forEach((name, index) => { const said = says(steps({ [name]: false }, 'PD', ['en', 'fr'])); STEP_WORDS.forEach((key, i) => assert.equal(said.includes(Strings.bs(key, 'en')), i !== index, name + ' ' + key)); });
  assert.equal(steps(Object.fromEntries(props.map((name) => [name, false])), 'PD', ['en', 'fr']), '');
});

test('the steps are added on a check-in screen and on a flight list, where room is made for them, and nowhere else', async () => {
  const w = await world(), name = 'Check-in steps';
  for (const [family, fromEmpty] of [['checkin', false], ['fids', true]]) {
    const doc = Schema.newDocument({ airport: AIR, family, fromEmpty, name: 'A', id: 'a-' + family }), box = studio(['easyAdd', 'addList', 'partControls', 'partName'], { documentModel: doc, foldsOpen: {}, languageLine: () => '', toast() {} });
    assert.ok(box.addList().includes(name), family); box.easyAdd('checkin-steps');
    const made = doc.modules.find((m) => m.type === 'checkin-steps'); assert.ok(made, family); assert.equal(box.partName(made), name);
    const markup = box.partControls(made), seen = markup.replace(/<[^>]*>/g, ' ');
    for (const one of ['stepOnline', 'stepBags', 'stepSecurity']) assert.match(markup, new RegExp('data-onoff="' + one + '" aria-checked="true"')); assert.match(markup, /data-choice="sayHours"/); assert.doesNotMatch(seen, STAFF);
    for (const other of standing(doc, 'default')) if (other.id !== made.id) assert.ok(!crosses(made.layout, other.layout), family + ': on ' + other.type);
    const answer = await w.save(doc); assert.equal(answer.status, 200, JSON.stringify(answer.json));
  }
  for (const family of ['gids', 'bids']) {
    const doc = Schema.newDocument({ airport: AIR, family, fromEmpty: true, name: 'A', id: 'a-' + family });
    assert.ok(!studio(['addList'], { documentModel: doc }).addList().includes(name), family);
    doc.modules = [{ id: 'one', type: 'checkin-steps', enabled: true, order: 1, props: {}, layout: { x: 5, y: 5, w: 40, h: 40 } }];
    assert.equal((await w.save(doc)).status, 400, family);
  }
  // each choice is checked, and kept
  const doc = plain(screensOf(Templates.find('check-in'), 'wide')[0]), one = doc.modules.find((m) => m.type === 'checkin-steps');
  for (const props of [{ stepBags: 'no' }, { sayHours: 'maybe' }]) { one.props = props; assert.equal((await w.save(doc)).status, 400, JSON.stringify(props)); }
  one.props = { stepBags: false, sayHours: 'no' }; assert.equal((await w.save(doc)).status, 200); assert.deepEqual(plain((await w.live(doc, 'YQM')).modules.find((m) => m.type === 'checkin-steps').props), { stepBags: false, sayHours: 'no' });
});

// the Check-in template in the editor, and what stands on it
function deskEditor(more) {
  const said = [], doc = plain(screensOf(Templates.find('check-in'), 'wide')[0]);
  const box = studio(['easyAdd', 'addList', 'partControls', 'arrangeScreen', 'setAirline', 'commitChoice', 'checkinRoom', 'checkinClose', 'moveAll', 'placed', 'hoursUsual'], Object.assign({ documentModel: doc, foldsOpen: {}, languageLine: () => '', toast: (text) => said.push(text), openAssetPicker: (run) => run('/logos/a.png') }, more));
  const apart = (name) => { const on = standing(doc, 'default'); on.forEach((a, i) => on.slice(i + 1).forEach((b) => assert.ok(!crosses(a.layout, b.layout), name + ': ' + a.type + ' on ' + b.type + ' ' + JSON.stringify([a.layout, b.layout])))); for (const m of on) assert.ok(m.layout.y + m.layout.h <= 100.01, name); };
  return { box, doc, said, apart, steps: () => doc.modules.find((m) => m.type === 'checkin-steps') };
}

test('the steps make room as the flights do: a picture and the counters find a place, and what goes gives it back', () => {
  for (const [type, shows] of [['image'], ['clock'], ['text'], ['box'], ['counter-status']]) {
    const { box, doc, said, apart, steps } = deskEditor(), before = plain(doc.modules.map((m) => m.layout));
    if (type === 'counter-status') { const room = box.checkinRoom(doc.modules, type); assert.ok(room, type); box.moveAll(room.moves); doc.modules.push({ id: 'new', type, enabled: true, order: 9, props: {}, layout: room.layout }); } else box.easyAdd(type, shows);
    assert.deepEqual(said, [], type); assert.equal(doc.modules.length, 4, type); apart(type); assert.ok(steps().layout.h >= 21.9, type + ' ' + steps().layout.h);
    const made = doc.modules[3], moves = box.checkinClose(doc.modules, made); doc.modules.splice(3, 1); box.moveAll(moves);
    assert.deepEqual(plain(doc.modules.map((m) => m.layout)), before, type);
  }
});

test('in every layout of a check-in screen the steps have a place of their own, and the first layout is the template again', () => {
  const { box, doc, apart } = deskEditor(), first = plain(doc.modules.map((m) => m.layout));
  for (const layout of ['counters-top', 'side', 'flights-top']) { assert.equal(box.arrangeScreen(layout), 0, layout); apart(layout); }
  assert.deepEqual(plain(doc.modules.map((m) => m.layout)), first);
});

test('"When we know it" can be chosen back in another look, and "Always" does not pass from one airline to the next', async () => {
  const { box, doc, steps } = deskEditor(), w = await world();
  doc.scenes.push({ id: 'busy', name: 'Busy', enabled: true, overrides: {} }); box.selectedScene = 'busy'; steps().props.sayHours = 'yes';
  const scene = doc.scenes.find((s) => s.id === 'busy'), now = () => (scene.overrides[steps().id] || { props: {} }).props.sayHours;
  box.overrideTargetScene = () => scene; box.commitChoice(steps(), 'sayHours', 'no', 'auto'); assert.equal(now(), 'no');
  box.commitChoice(steps(), 'sayHours', 'auto', 'auto'); assert.equal(now(), 'auto');
  const kept = plain(screensOf(Templates.find('check-in'), 'wide')[0]); kept.modules.find((m) => m.type === 'checkin-steps').props = { sayHours: 'auto' }; assert.equal((await w.save(kept)).status, 200);
  const other = deskEditor(); other.box.setAirline('TS'); other.steps().props.sayHours = 'yes'; other.box.setAirline('TS'); assert.equal(other.steps().props.sayHours, 'yes');
  other.box.setAirline('F8'); assert.equal(other.steps().props.sayHours, undefined);
  other.steps().props.sayHours = 'no'; other.box.setAirline('AC'); assert.equal(other.steps().props.sayHours, 'no');
});

test('the steps follow the corners of the screen, are of one size, and a flight list says the hours or does not', () => {
  const doc = plain(screensOf(Templates.find('check-in'), 'wide')[0]), draw = () => Render.canvasHTML(Schema.normalizeDocument(plain(doc)), { airport: AIR, family: 'checkin', scene: 'default', language: 'ja', languages: ['ja', 'en'], rows: { departures: [], arrivals: [] }, clock: {}, nowMs: Date.now() });
  const part = (html) => html.slice(html.indexOf('<div class="fx-facts fx-desk'));
  assert.doesNotMatch(part(draw()).slice(0, 400), /--ck-round/); doc.canvas.corners = 'square'; assert.match(part(draw()).slice(0, 400), /--ck-round:0/);
  assert.equal(new Set([...part(draw()).matchAll(/data-fit-group="([^"]+:desk)"/g)].map((m) => m[1])).size, 1); assert.equal([...part(draw()).matchAll(/:desk"/g)].length, 3);
  const list = Schema.newDocument({ airport: AIR, family: 'fids', fromEmpty: true, name: 'A', id: 'a' }), box = studio(['partControls'], { documentModel: list, foldsOpen: {}, languageLine: () => '' });
  const markup = box.partControls({ id: 'one', type: 'checkin-steps', enabled: true, order: 1, props: {}, layout: { x: 4, y: 4, w: 90, h: 40 } });
  assert.deepEqual([...markup.matchAll(/data-choice="sayHours" data-value="(\w+)"/g)].map((m) => m[1]), ['yes', 'no']);
});

// ═══ THE PLACES ═══════════════════════════════════════════════════════════

// what stands on the screen in a look
function standing(doc, scene) {
  const over = ((doc.scenes || []).find((s) => s.id === scene) || {}).overrides || {};
  return doc.modules.filter((m) => (over[m.id] && over[m.id].enabled !== undefined ? over[m.id].enabled : m.enabled) !== false).map((m) => Object.assign({}, m, { layout: (over[m.id] || {}).layout || m.layout }));
}
const GROUND = /-(photo|band)$/;
// (the boards as they hang now, in loose pieces)
const loose = (template) => /-board$/.test(template.id);
const crosses = (a, b) => a.x < b.x + b.w - 0.01 && b.x < a.x + a.w - 0.01 && a.y < b.y + b.h - 0.01 && b.y < a.y + a.h - 0.01;
const within = (a, b) => a.x >= b.x - 0.01 && a.y >= b.y - 0.01 && a.x + a.w <= b.x + b.w + 0.01 && a.y + a.h <= b.y + b.h + 0.01;

test('in both shapes and in every look nothing is out of the picture, and nothing stands on something else but the ground it is for', () => {
  let looks = 0;
  each((doc, template, shape, index) => {
    for (const scene of doc.scenes.map((s) => s.id)) {
      const all = standing(doc, scene), name = template.id + ' ' + (index + 1) + ' ' + shape + ' ' + scene;
      looks++;
      for (const m of all) { const edge = m.props.keepSafe === false ? 0 : 1.5, at = m.layout; assert.ok(at.x >= edge && at.y >= edge && at.x + at.w <= 100 - edge + 0.01 && at.y + at.h <= 100 - edge + 0.01, name + ': ' + m.id + ' ' + JSON.stringify(at)); 
        // (of the boards in loose pieces every line, strip and sign is a part: there the letters count)
        assert.ok(loose(template) ? at.w >= Schema.leastSide(m.type) && at.h >= Schema.leastSide(m.type) && !(m.props.size < 1) : at.w >= 8 && at.h >= 3, name + ': ' + m.id + ' is large enough to read'); }
      all.forEach((a, i) => all.slice(i + 1).forEach((b) => {
        if (!crosses(a.layout, b.layout)) return;
        // (behind the rest: a photo, or the strip of the top; the adverts stand over the photo of the city, in its place)
        assert.ok(GROUND.test(a.id) || loose(template) && (a.type === 'box' || a.type === 'sign' && a.props.shows === 'circle' || b.type === 'advertisement'), name + ': ' + b.id + ' is on ' + a.id);
        if (loose(template) && b.type === 'advertisement') return;
        assert.ok(within(b.layout, a.layout), name + ': ' + b.id + ' hangs over the edge of ' + a.id);
      }));
    }
  });
  assert.ok(looks > 20, String(looks));
});

test('one left edge, and the same top on the screens of a gate', () => {
  each((doc, template, shape) => {
    if (loose(template)) { assert.ok(doc.modules.every((m) => m.props.keepSafe === false), 'to the edges, as the boards'); return; }
    const left = Math.min(...doc.modules.filter((m) => m.props.keepSafe !== false).map((m) => m.layout.x));
    const starts = doc.modules.filter((m) => m.props.keepSafe !== false && m.layout.x < left + 4);
    for (const m of starts) assert.equal(m.layout.x, left, template.id + ' ' + shape + ': ' + m.id);
    assert.ok(starts.length > 1 || template.family === 'checkin', template.id);
  });
  const top = (doc, name) => ['logo', 'airport', 'clock', 'gate'].map((one) => { const m = doc.modules.find((x) => x.id === name + '-' + one); return [one, plain(m.layout), plain(m.props)]; });
  for (const shape of SHAPES) { const set = screensOf(Templates.find('gate-set'), shape), alone = screensOf(Templates.find('gate-one'), shape)[0]; assert.deepEqual(top(set[0], 'gate1'), top(set[1], 'gate2')); assert.deepEqual(top(set[0], 'gate1'), top(alone, 'gate0')); }
});

test('on a tall screen for people in the seats the city has a line of its own, as wide as the flight number over it', () => {
  const at = (id) => screensOf(Templates.find('gate-set'), 'tall')[2].modules.find((m) => m.id === id).layout, flight = at('gate3-flight'), city = at('gate3-city');
  assert.equal(city.w, flight.w); assert.ok(city.h >= flight.h); assert.ok(city.y >= flight.y + flight.h); assert.equal(city.x, flight.x);
  // (each has the room its letters need: lower than this they become smaller)
  assert.ok(flight.h >= 4 && city.h >= 4);
});

test('a screen turned is the template of that shape; turned back it is as staff had it; what they added keeps its share', () => {
  const said = (key) => Object.fromEntries(NINE.map((l) => [l, Strings.bs(key, l)]));
  for (const template of Templates.LIST) template.screens.forEach((screen) => {
    const wide = Templates.make(screen, 'wide', said, 'AC'), tall = Templates.make(screen, 'tall', said, 'AC'), doc = plain(wide);
    Templates.turn(doc, 'tall');
    assert.deepEqual([doc.canvas.width, doc.canvas.height, Templates.shapeOf(doc.canvas)], [1080, 1920, 'tall']);
    assert.deepEqual(plain(doc), plain(tall), template.id); Templates.turn(doc, 'wide'); assert.deepEqual(plain(doc), plain(wide), template.id);
  });
  const doc = screensOf(Templates.find('gate-set'), 'wide')[0], of = (id) => doc.modules.find((m) => m.id === id);
  doc.modules.push({ id: 'hello', type: 'text', enabled: true, order: 99, props: { text: { en: 'Hello' }, size: 3 }, layout: { x: 30, y: 60, w: 20, h: 10 } });
  Object.assign(of('gate1-city').layout, { x: 10, y: 40 }); of('gate1-city').props.size = 7; doc.modules = doc.modules.filter((m) => m.id !== 'gate1-weather');
  const was = plain(doc), places = Templates.places(doc);
  Templates.turn(doc, 'tall');
  assert.deepEqual(plain(of('hello').layout), { x: 30, y: 60, w: 20, h: 10 }); assert.deepEqual([of('gate1-city').layout.x, of('gate1-city').props.size], [4, 12]); assert.equal(of('gate1-weather'), undefined, 'what was deleted stays away');
  Templates.turn(doc, 'wide'); Templates.putBack(doc, places); assert.deepEqual(plain(doc), was);
  // the choice is for the screens made of pieces; a check-in screen has its own way
  const panel = (d) => studio(['shapeControl'], { documentModel: d }).shapeControl();
  assert.match(says(panel(doc)), /^Shape of the TV Wide Tall$/); assert.match(panel(doc), /data-value="wide" aria-pressed="true"/);
  for (const d of [screensOf(Templates.find('check-in'), 'wide')[0], Schema.newDocument({ airport: AIR, family: 'fids', name: 'Old', id: 'old' })]) assert.equal(panel(d), '');
  const box = studio(['turnScreen'], { documentModel: doc }); box.turnScreen('tall'); assert.equal(doc.canvas.height, 1920); box.turnScreen('wide'); assert.deepEqual(plain(doc), was);
});

// ═══ WHAT THEY SHOW ═══════════════════════════════════════════════════════

const NOON = Date.UTC(2026, 5, 10, 16, 0);
const local = (ms, zone) => {
  const wall = new Date(ms).toLocaleString('sv-SE', { timeZone: zone }).replace(',', '').slice(0, 16);
  const off = Math.round((Date.parse(wall.replace(' ', 'T') + 'Z') - Math.floor(ms / MIN) * MIN) / MIN), abs = Math.abs(off), two = (n) => String(n).padStart(2, '0');
  return wall + ':00' + (off < 0 ? '-' : '+') + two(Math.floor(abs / 60)) + ':' + two(abs % 60);
};
function depart(given) {
  const o = Object.assign({ number: 'PD 2294', iata: 'PD', name: 'Porter Airlines', city: 'Toronto', code: 'YTZ', gate: '4', type: 'DH4', status: 'Expected', inMinutes: 60, zone: 'America/Moncton' }, given), at = NOON + o.inMinutes * MIN;
  return { number: o.number, status: o.status, airline: { iata: o.iata, name: o.name }, aircraft: { model: o.type }, departure: { gate: o.gate, airline: { iata: o.iata, name: o.name }, scheduledTime: { utc: new Date(at).toISOString().slice(0, 16).replace('T', ' ') + 'Z', local: local(at, o.zone) }, revisedTime: o.late ? { utc: new Date(at + o.late * MIN).toISOString().slice(0, 16).replace('T', ' ') + 'Z', local: local(at + o.late * MIN, o.zone) } : undefined }, arrival: { airport: { name: o.city, iata: o.code } } };
}
// a gate TV and its flights, as the player hands them over
function gate(flights, given) {
  const list = flights.map((flight) => Data.normalizeOperationalFlight(flight, 'departures')), leaving = Data.boardList(list);
  const departures = list.map((one) => Data.withFacts([one.flight, one.city + (one.airport ? ' (' + one.airport + ')' : ''), one.gate || '—', one.time, one.status], one, [], leaving));
  return Object.assign({ family: 'gids', airport: AIR, gate: '4', listsRead: { departures: true, arrivals: true }, rows: { departures, arrivals: [] }, language: 'en', languages: ['en'], direction: 'ltr', strictWords: true, live: false, nowMs: NOON, flightNowMs: NOON, clock: { time: '1:00pm', time24: '13:00', date: '', minutes: 780 } }, given);
}
const MOMENTS = { waiting: {}, countdown: { inMinutes: 24 }, boarding: { inMinutes: 15, status: 'Boarding' }, final: { inMinutes: 8, status: 'Final call' }, closed: { inMinutes: 4, status: 'GateClosed' }, delayed: { inMinutes: 20, status: 'Delayed' }, cancelled: { status: 'Cancelled' }, none: null };
const word = (key, code) => Strings.bs(key, code || 'en');
const drawn = (doc, context) => { const scene = Render.evaluateStateRules(doc, context); return Render.canvasHTML(doc, Object.assign({ canvas: doc.canvas, scene }, context)); };

test('the gate templates on a TV at every moment: the flight is there, nothing is made up, and no place is an empty frame', () => {
  for (const id of ['gate-set', 'gate-one']) for (const shape of SHAPES) screensOf(Templates.find(id), shape).forEach((doc, index) => {
    for (const [moment, given] of Object.entries(MOMENTS)) for (const code of NINE) {
      const context = gate(given ? [depart(given)] : [], { language: code, languages: [code], direction: code === 'ar' ? 'rtl' : 'ltr' }), html = drawn(doc, context), text = says(html), name = [id, index + 1, shape, moment, code].join(' ');
      assert.doesNotMatch(text, /\bundefined\b|\bnull\b|\bNaN\b|\[object|\{[A-Z]|—/, name);
      // a card with nothing in it is not drawn: every surface holds words or a picture
      for (const m of html.matchAll(/<(?:section|div) class="[^"]*\bmod-surface[^"]*"[^>]*>([\s\S]*?)(?=<[^<]*data-module-id=|<div class="cm-always|$)/g)) assert.ok(says(m[1]) || /<img|<svg|background/.test(m[1]), name + ': an empty card ' + m[0].slice(0, 160));
      if (given && !(index === 1 && id === 'gate-set')) assert.match(text, /2294/, name);
      if (!given) assert.doesNotMatch(text, /2294/, name);
    }
  });
});

test('the place of the minutes counts, says what to do when nothing is counted, and with no flight closes up', () => {
  const doc = screensOf(Templates.find('gate-set'), 'wide')[0], minutes = doc.modules.find((m) => m.id === 'gate1-countdown');
  const markup = (moment, props) => Render.canvasHTML(Object.assign({}, doc, { modules: [Object.assign({}, minutes, { props: Object.assign({}, minutes.props, props) })] }), Object.assign({ canvas: doc.canvas, scene: 'default' }, gate(MOMENTS[moment] ? [depart(MOMENTS[moment])] : []))), at = (moment, props) => says(markup(moment, props));
  assert.match(at('countdown'), /\d+ ?min/);
  for (const moment of ['boarding', 'final', 'closed', 'cancelled']) { const now = at(moment); assert.ok(now.length > 4, moment + ': ' + now); assert.doesNotMatch(now, /\bmin\b/, moment); assert.match(markup(moment), /fx-todo/); assert.doesNotMatch(markup(moment, { instead: undefined }), /fx-todo|data-fact/, moment + ': without the choice the place is clear, as before'); }
  // staff have it as one plain choice, on a gate alone
  const panel = studio(['partControls'], { documentModel: doc, foldsOpen: {}, languageLine: () => '' }).partControls(minutes);
  assert.match(panel, /data-onoff="instead"/); assert.match(says(panel), /With no minutes to count, say what to do now/);
});

test('a look of a gate with nothing after its flight: the later list goes, and the rest has its place', () => {
  const doc = screensOf(Templates.find('gate-set'), 'wide')[1], next = depart({ number: 'AC 8821', iata: 'AC', name: 'Air Canada', city: 'Montréal', code: 'YUL', inMinutes: 200 });
  const scene = (context) => Render.evaluateStateRules(doc, context);
  assert.equal(scene(gate([depart(), next])), 'default'); assert.equal(scene(gate([depart()])), 'gate-last'); assert.equal(scene(gate([])), 'gate-none');
  // the list of the gate could not be read: nothing is said of the rest of the day
  assert.notEqual(scene(gate([depart()], { listsRead: { departures: false, arrivals: true } })), 'gate-last');
  assert.ok(says(drawn(doc, gate([depart(), next]))).includes(word('laterAtGate'))); assert.ok(!says(drawn(doc, gate([depart()]))).includes(word('laterAtGate')));
});

test('adverts in turn stand over the photo of the city: clear until staff add one, and the editor says what the place is for', () => {
  const doc = screensOf(Templates.find('gate-set'), 'wide')[2], adverts = doc.modules.find((m) => m.id === 'gate3-adverts'), photo = doc.modules.find((m) => m.id === 'gate3-photo');
  assert.deepEqual(adverts.layout, photo.layout); assert.ok(doc.modules.indexOf(photo) < doc.modules.indexOf(adverts));
  const tv = gate([depart()]);
  assert.equal(says(Render.moduleHTML(adverts, tv)), ''); assert.doesNotMatch(Render.moduleHTML(adverts, tv), /<img|surface/);
  const names = studio(['renderContext'], { documentModel: doc, previewLanguage: 'en', clockNow: () => ({}) }).STANDS_FOR; assert.equal(says(Render.moduleHTML(adverts, Object.assign({ editing: true, pieceNames: names }, tv))), 'Your adverts');
  const full = Object.assign({}, adverts, { props: Object.assign({}, adverts.props, { images: ['/logos/a.png'] }) }); assert.match(Render.moduleHTML(full, tv), /\/logos\/a\.png/);
  assert.match(says(studio(['partControls'], { documentModel: doc, foldsOpen: {}, languageLine: () => '' }).partControls(adverts)), /With no picture yet, the TV shows what is behind it\./);
});

// one part of a screen that was drawn, by its name
const partIn = (markup, id) => (new RegExp('data-module-id="' + id + '"[^>]*>([\\s\\S]*?)(?=<[^<]*data-module-id=|<div class="cm-always|$)').exec(markup) || ['', ''])[1];
const PLACES = { noPhoto: { city: 'Nowhere', code: 'XQX' }, noPlane: { number: 'AC 8821', iata: 'AC', name: 'Air Canada', city: 'Toronto', code: 'YTZ', type: 'Nobody knows', zone: 'America/Halifax' } };

test('a city with no photo, and an aeroplane nobody knows, leave no empty place: the flight has more to say there', () => {
  const at = (id, shape) => screensOf(Templates.find(id), shape).slice(-1)[0];
  for (const shape of SHAPES) for (const [moment, given] of Object.entries(Object.assign({ late: { inMinutes: 20, late: 45, status: 'Delayed' }, past: { inMinutes: -4, zone: 'America/Halifax' } }, MOMENTS))) for (const code of NINE) {
    const more = { language: code, languages: [code], direction: code === 'ar' ? 'rtl' : 'ltr' }, name = [shape, moment, code].join(' ');
    // screen 3, no photo of the city: nor of the airport where there is no flight
    const nowhere = Object.assign({}, PORT, { iata: 'XQX', id: 'xqx' }), seats = drawn(at('gate-set', shape), gate(given ? [depart(Object.assign({}, PLACES.noPhoto, given))] : [], Object.assign({}, more, given && moment !== 'past' ? {} : { airport: nowhere })));
    assert.ok(says(partIn(seats, 'gate3-photo')).length > 1, name + ': the place of the photo'); assert.doesNotMatch(seats, /fx-city-photo/, name);
    if (!given) continue;
    for (const [id, plane] of [['gate-set', 'gate3-aircraft'], ['gate-one', 'gate0-aircraft']]) {
      const c = gate([depart(Object.assign({}, PLACES.noPlane, given))], Object.assign({}, more, { airport: PORT })), markup = drawn(at(id, shape), c);
      if (id === 'gate-one' && moment === 'cancelled') { assert.equal(partIn(markup, plane), '', name + ': what to do has its room'); continue; }
      assert.ok(says(partIn(markup, plane)).length > 1, name + ' ' + plane); assert.match(partIn(markup, plane), /fx-steps|fx-todo/, name);
      // the two places never say the same thing
      assert.ok((markup.match(/\bfx-todo is-/g) || []).length <= 1, name + ': once'); assert.ok((markup.match(/class="fx-facts fx-steps/g) || []).length <= 1, name + ': once');
    }
  }
});

test('what stands there goes when the photo or the aeroplane is known, and hides behind nothing', () => {
  const doc = screensOf(Templates.find('gate-set'), 'wide')[2], known = drawn(doc, gate([depart()]));
  assert.match(partIn(known, 'gate3-photo'), /fx-city-photo/); assert.match(partIn(known, 'gate3-aircraft'), /fx-craft/); assert.doesNotMatch(known, /fx-steps|fx-todo/);
  // an advert over the place of the photo: nothing is drawn behind it
  const full = plain(doc); full.modules.find((m) => m.id === 'gate3-adverts').props.images = ['/logos/a.png'];
  assert.doesNotMatch(drawn(full, gate([depart(PLACES.noPhoto)])), /fx-steps/);
  // while somebody is asked which aeroplane it is, nothing is said in its place (at Moncton, where the boards ask)
  assert.equal(says(partIn(drawn(doc, gate([depart({ number: 'AC 8821', iata: 'AC', name: 'Air Canada', type: '' })])), 'gate3-aircraft')), '');
  // a photo behind a whole screen is just not there, and without the choice the places are clear, as before
  const first = screensOf(Templates.find('gate-set'), 'wide')[0]; assert.equal(says(partIn(drawn(first, gate([depart(PLACES.noPhoto)])), 'gate1-photo')), '');
  const off = plain(doc); off.modules.forEach((m) => { delete m.props.instead; }); assert.doesNotMatch(drawn(off, gate([depart(Object.assign({}, PLACES.noPlane, PLACES.noPhoto))], { airport: PORT })), /fx-steps|fx-todo/);
  // staff have each as one plain choice, on a gate alone; not for a photo all over the screen
  const panel = (of, id, family) => { const its = plain(of); if (family) its.family = family; return studio(['partControls'], { documentModel: its, foldsOpen: {}, languageLine: () => '' }).partControls(its.modules.find((m) => m.id === id)); };
  for (const id of ['gate3-photo', 'gate3-aircraft']) { const said = panel(doc, id); assert.equal((said.match(/data-onoff="instead"/g) || []).length, 1, id); assert.match(says(said), /say more about the flight/); assert.doesNotMatch(says(said), STAFF); }
  assert.doesNotMatch(panel(first, 'gate1-photo'), /data-onoff="instead"/); assert.doesNotMatch(panel(doc, 'gate3-photo', 'fids'), /data-onoff="instead"/);
});

test('a flight that is late, or off: screen 3 says it and its time, and nowhere does an old time stand as if it held', () => {
  const late = { inMinutes: 20, late: 45, status: 'Delayed' }, open = { inMinutes: 20, status: 'Delayed' }, off = { status: 'Cancelled' };
  const clock = (minutes, code) => Strings.time(NOON + minutes * MIN, code, 'America/Moncton');
  for (const shape of SHAPES) for (const code of NINE) {
    const more = { language: code, languages: [code], direction: code === 'ar' ? 'rtl' : 'ltr' }, at = (id, index, given) => drawn(screensOf(Templates.find(id), shape)[index], gate([depart(given)], more)), name = shape + ' ' + code;
    for (const given of [late, open]) { const seats = at('gate-set', 2, given); assert.ok(says(partIn(seats, 'gate3-status')).toLowerCase().includes(word('stDelayed', code).toLowerCase()), name); assert.ok(says(partIn(seats, 'gate3-time')).includes(clock(given.late ? 65 : 20, code)), name); assert.equal(partIn(seats, 'gate3-boarding'), '', name); assert.equal(partIn(seats, 'gate3-localtime'), '', name); }
    assert.ok(says(partIn(at('gate-set', 2, off), 'gate3-time')).includes(clock(60, code)), name);
    // (every card with the time of a flight that has none)
    for (const [id, index, time] of [['gate-set', 2, 'gate3-time'], ['gate-set', 0, 'gate1-time'], ['gate-one', 0, 'gate0-time']]) for (const given of [open, off]) assert.match(partIn(at(id, index, given), time), /<s class="is-off">/, [name, time, given.status].join(' '));
    // no boarding time: no card for it, and the departure takes its place
    for (const [id, top] of [['gate-set', 'gate1'], ['gate-one', 'gate0']]) for (const given of [open, off]) { const markup = at(id, 0, given); assert.equal(partIn(markup, top + '-boarding'), '', name); assert.notEqual(partIn(at(id, 0, late), top + '-boarding'), '', name); }
  }
  const doc = screensOf(Templates.find('gate-set'), 'wide')[0], scene = (flights, given) => Render.evaluateStateRules(doc, gate(flights, given));
  assert.equal(scene([depart(open)]), 'gate-no-boarding'); assert.equal(scene([depart(off)]), 'gate-no-boarding'); assert.equal(scene([depart(late)]), 'default'); assert.equal(scene([depart()]), 'default');
  // (and not while its type is asked for: the time comes in a moment)
  assert.equal(scene([depart({ type: '' })]), 'default'); assert.equal(scene([]), 'gate-none');
  // "Only to look" has it too, with the example that is cancelled
  assert.equal(studio(['momentNow'], { documentModel: Object.assign(plain(doc), { scenes: doc.scenes }), previewMoment: 'no-boarding' }).momentNow(), 'cancelled');
});

test('the urgent word of a moment is on a screen once, and the word under the weather is read', () => {
  const count = (markup, text) => says(markup).toLowerCase().split(text.toLowerCase()).length - 1;
  for (const shape of SHAPES) for (const [id, index] of [['gate-set', 0], ['gate-set', 1], ['gate-one', 0]]) {
    const doc = screensOf(Templates.find(id), shape)[index];
    for (const [moment, key] of [['boarding', 'boardNow'], ['final', 'stFinalCall'], ['closed', 'stGateClosed'], ['cancelled', 'stCancelled'], ['delayed', 'stDelayed']]) {
      const text = drawn(doc, gate([depart(MOMENTS[moment])])); assert.equal(count(text, word(key)), moment === 'closed' && index === 1 ? 2 : 1, [id, index, shape, moment, says(text)].join(' '));
    }
    if (index === 1) continue;
    const top = id === 'gate-set' ? 'gate1' : 'gate0', c = gate([depart()], { destinationWeather: { temperature: 21, unit: 'C', code: 2, condition: 'Partly Cloudy' } }), sky = partIn(drawn(doc, c), top + '-weather');
    const size = Number((/fx-piece-sub"[^>]*font-size:([\d.]+)cqw/.exec(sky) || [])[1]); assert.ok(size * doc.canvas.width / 100 >= 26, [id, shape, size, sky.slice(0, 200)].join(' '));
  }
});

test('the weather and the photo of the airport itself, where there is no one flight', () => {
  const rows = { departures: [], arrivals: [] }, tv = (air) => ({ family: 'bids', airport: air, rows, language: 'en', languages: ['en'], direction: 'ltr', strictWords: true, nowMs: NOON, flightNowMs: NOON, clock: { time: '1:00pm', minutes: 780 } });
  const photo = { id: 'p', type: 'city-photo', enabled: true, order: 1, props: { here: true }, layout: { x: 0, y: 0, w: 100, h: 100 } };
  const [ours, theirs] = [AIR, PORT].map((air) => Render.moduleHTML(photo, tv(air)));
  for (const markup of [ours, theirs]) assert.match(markup, /src="|url\(/);
  assert.notEqual(ours, theirs, 'each airport has its own');
  // with a flight on the screen it stays the airport's own, and the other one follows the flight
  const at = (props) => Render.moduleHTML(Object.assign({}, photo, { props }), gate([depart()])), image = (markup) => (/src="([^"]+)"/.exec(markup) || [])[1];
  assert.ok(image(at({}))); assert.notEqual(image(at({ here: true })), image(at({}))); assert.equal(image(at({ here: true })), image(ours));
  const weather = (props, flights) => says(Render.moduleHTML({ id: 'w', type: 'flight-piece', enabled: true, order: 1, props: Object.assign({ shows: 'weather' }, props), layout: { x: 5, y: 5, w: 40, h: 30 } }, gate(flights, { weather: { temperature: 3, unit: 'C' }, destinationWeather: { temperature: 21, unit: 'C' } })));
  assert.match(weather({ here: true }, [depart()]), /^WEATHER 3°C/i); assert.match(weather({}, [depart()]), /21°C/); assert.match(weather({ here: true }, []), /3°C/); assert.equal(weather({}, []), '');
});

test('large letters in a list: every part of the row is larger, the page is said once, and without the choice the list is as before', () => {
  const list = screensOf(Templates.find('flight-list'), 'wide')[0].modules.find((m) => m.type === 'flight-table');
  const context = Object.assign(gate([], { family: 'fids', screenShape: { width: 1920, height: 1080 } }), { rows: { departures: Data.PREVIEW_FLIGHTS.departures, arrivals: Data.PREVIEW_FLIGHTS.arrivals } });
  const big = Render.moduleContent(list, context), usual = Render.moduleContent(Object.assign({}, list, { props: Object.assign({}, list.props, { big: undefined }) }), context);
  assert.match(big, /^<div class="fx-table is-big/); assert.match(usual, /^<div class="fx-table"/); assert.doesNotMatch(usual, /is-big|has-page/);
  assert.equal(big.split('fx-page').length, 2); assert.equal((big.match(/class="fx-row/g) || []).length, 6);
});

test('a belt screen lists the flights of the belt it says large, those that are down first of all', () => {
  const list = screensOf(Templates.find('baggage'), 'wide')[0].modules.find((m) => m.type === 'claim-table');
  const row = (flight, belt, status) => [flight, 'Toronto (YYZ)', belt, '1:00pm', status], tv = (arrivals) => ({ family: 'bids', airport: AIR, rows: { departures: [], arrivals }, language: 'en', languages: ['en'], nowMs: NOON, flightNowMs: NOON, screenShape: { width: 1920, height: 1080 } });
  const flights = (arrivals, props) => [...new Set(says(Render.moduleContent(Object.assign({}, list, { props: Object.assign({}, list.props, props) }), tv(arrivals))).match(/AC ?\d+/g) || [])];
  const mixed = [row('AC 1', '2', 'Landed'), row('AC 2', '1', 'Landed'), row('AC 3', '2', 'On time'), row('AC 4', '2', 'On time'), row('AC 5', '2', 'On time')];
  assert.deepEqual(flights(mixed), ['AC 1', 'AC 3', 'AC 4'], 'of belt 2, and no second page of flights that come much later');
  assert.deepEqual(flights(mixed, { oneBelt: undefined }), ['AC 1', 'AC 2', 'AC 3'], 'without the choice, every belt');
  // four that are down at one belt: all of them, page after page
  assert.match(says(Render.moduleContent(list, tv(['1', '2', '3', '4'].map((n) => row('AC ' + n, '2', 'Landed'))))), /1 \/ 2/);
  // no belt is said by the airport: every flight stays
  assert.deepEqual(flights([row('AC 1', '—', 'Landed'), row('AC 2', '', 'Landed')]), ['AC 1', 'AC 2']);
});

test('the example of "Later at this gate" has flights at every airport, and a design without that list has the example it had', () => {
  const two = screensOf(Templates.find('gate-set'), 'wide')[1], one = screensOf(Templates.find('gate-one'), 'wide')[0];
  const first = Data.exampleMoment('YQM', 'waiting')[0], alone = Data.PREVIEW_FLIGHTS.departures.filter((row) => row.flight === first.flight || !Data.samePlace(row.gate, first.gate));
  const rows = (documentModel, flights, previewMoment) => plain(studio(['inMoment'], { documentModel, previewMoment: previewMoment || '' }).inMoment(flights, 'departures')).map((row) => [row.flight, row.gate]);
  const seen = rows(two, alone);
  assert.ok(seen.length > 1 && seen.every((row) => row[1] === first.gate), 'the next ones of the airport stand in: ' + JSON.stringify(seen));
  assert.deepEqual(rows(two, alone, 'last'), [[first.flight, first.gate]], 'the look for a gate with no other flight has none');
  assert.deepEqual(rows(one, alone), [[first.flight, first.gate]], 'no such list, no stand-in');
  assert.deepEqual(rows(two, Data.PREVIEW_FLIGHTS.departures), rows(one, Data.PREVIEW_FLIGHTS.departures), 'a gate with its own later flights keeps them');
});

test('the white logo of the airport, where the boards have one, and only on a dark ground', () => {
  const doc = screensOf(Templates.find('flight-list'), 'wide')[0], logo = doc.modules.find((m) => m.id === 'list-airport');
  const markup = (ground, props) => { const d = plain(doc); d.canvas.background = ground; d.modules = [Object.assign({}, logo, { props: Object.assign({}, logo.props, props) })]; return Render.canvasHTML(d, { family: 'fids', airport: AIR, canvas: d.canvas, scene: 'default', rows: { departures: [], arrivals: [] }, language: 'en', languages: ['en'] }); };
  assert.match(markup('#08203f'), /mark-CYQM-white\.svg/); assert.match(markup('#ffffff'), /mark-CYQM-colour\.svg/); assert.match(markup('#08203f', { white: undefined }), /mark-CYQM-colour\.svg/);
  // on the colour of an airline: the one that stands out, so not the blue one on orange or gold
  const set = screensOf(Templates.find('gate-one'), 'wide')[0], top = set.modules.find((m) => m.type === 'logo').id;
  const seen = (code) => partIn(drawn(set, gate([depart({ iata: code, number: code + ' 8995', name: code })])), top);
  for (const code of ['U2', 'EY', 'G3', 'PD', 'AC', 'WS']) assert.match(seen(code), /mark-CYQM-white\.svg/, code);
  assert.match(seen('HV'), /mark-CYQM-colour\.svg/, 'a green so bright that white is lost on it');
  const files = [...read('fids-current/js/studio-render.js').matchAll(/'(\/logos\/airports\/[\w-]+-white\.svg)'/g)].map((m) => m[1]); assert.ok(files.length >= 2);
  for (const file of files) { assert.ok(fs.existsSync(path.join(ROOT, 'fids-current', file)), file); assert.ok(fs.existsSync(path.join(ROOT, 'fids-current', file.replace('-white', '-colour'))), file); }
});

// ═══ THE SET ══════════════════════════════════════════════════════════════

test('the mark of a set: known shapes only, never a reason to lose a screen, and a set of one is just a screen', () => {
  assert.deepEqual(plain(Schema.setMark({ id: 'set_1', at: 2, of: 3, more: 'x' })), { id: 'set_1', at: 2, of: 3 });
  for (const wrong of [null, 'set', {}, { id: 'a b', at: 1, of: 3 }, { id: 's', at: 0, of: 3 }, { id: 's', at: 4, of: 3 }, { id: 's', at: 1, of: 1 }, { id: 's', at: 1, of: 99 }, { id: 's', at: '1', of: 3.5 }]) assert.ok(!Schema.setMark(wrong), JSON.stringify(wrong));
  const doc = screensOf(Templates.find('gate-set'), 'wide')[0]; assert.deepEqual([doc.set.at, doc.set.of], [1, 3]);
  const broken = Schema.normalizeDocument(Object.assign(plain(doc), { set: { id: '<b>', at: 9 } })); assert.equal('set' in broken, false); assert.equal(broken.modules.length, doc.modules.length);
  // the templates that are one screen have none
  for (const template of Templates.LIST) if (template.screens.length === 1) assert.equal(screensOf(template, 'wide')[0].set, undefined, template.id);
});

test('the server: three designs, each on its own, the mark in the list; one deleted leaves the others; a mark that is no mark is refused', async () => {
  const w = await world(), set = screensOf(Templates.find('gate-set'), 'wide');
  for (const doc of set) { assert.equal((await w.save(doc)).status, 200); await w.live(doc); }
  const marks = async () => (await w.list()).map((d) => d.set && d.set.at).filter(Boolean).sort();
  assert.deepEqual(await marks(), [1, 2, 3]);
  assert.equal((await w.staff('DELETE', '/api/studio/designs/YQM/' + set[1].id)).status, 200);
  assert.deepEqual(await marks(), [1, 3]);
  for (const doc of [set[0], set[2]]) { const back = await w.staff('GET', '/api/studio/live/YQM/' + doc.id); assert.equal(back.status, 200); assert.equal(back.json.document.modules.length, doc.modules.length); }
  for (const wrong of [{ id: 'x', at: 7, of: 3 }, { id: '<b>', at: 1, of: 3 }, 'three']) { const answer = await w.save(Object.assign(plain(set[0]), { set: wrong })); assert.equal(answer.status, 400, JSON.stringify(wrong)); assert.doesNotMatch(answer.json.error, /\bset\.(at|of)\b|undefined/); }
  // a design of the real board is of no set
  const board = plain(Boards.newDocument(Schema, { airport: AIR, family: 'gids', name: 'Board' })); board.id = 'board'; board.set = { id: 'x', at: 1, of: 3 };
  assert.equal((await w.save(board)).status, 400);
});

test('in the Studio: the three are made at once and stand together; a copy or a template kept of one is a screen alone', () => {
  const docs = [], box = studio(['templateNames', 'templateScreens', 'membersOf', 'matesOf', 'setNow', 'yourDesigns'], { documentModel: null, freshOne: null, nothingIn: () => false, loadDocuments: () => docs, syncedTimes: () => ({}) });
  const template = Templates.find('gate-set'), names = plain(box.templateNames(template));
  assert.deepEqual(names, ['Gate, screen 1 of 3', 'Gate, screen 2 of 3', 'Gate, screen 3 of 3']); for (const name of names) assert.doesNotMatch(name, STAFF);
  docs.push(...plain(box.templateScreens(template, names)));
  assert.deepEqual(plain(box.templateNames(template)), ['Gate (2), screen 1 of 3', 'Gate (2), screen 2 of 3', 'Gate (2), screen 3 of 3'], 'a second gate is told from the first');
  docs.push(...plain(box.templateScreens(Templates.find('flight-list'), ['Flight list'])));
  box.documentModel = docs[1];
  assert.deepEqual(plain(box.setNow().map((one) => [one.id, one.at])), docs.slice(0, 3).map((d) => [d.id, d.set.at]));
  assert.deepEqual(plain(box.matesOf(docs[0].id)).map((one) => one.id), [docs[1].id, docs[2].id]); assert.deepEqual(plain(box.matesOf(docs[3].id)), []);
  assert.deepEqual(plain(box.yourDesigns()).map((d) => d.name).filter((n) => /screen/.test(n)), names, 'in the list they stand together, in their order');
  // one deleted: two that belong together; one left: a screen like every other
  docs.splice(0, 1); assert.equal(box.setNow().length, 2); docs.splice(1, 1); assert.equal(box.setNow().length, 0);
  // from a gate of the boards, the names say which
  box.location = { search: '?ap=YQM&from=gids&gate=3' }; docs.length = 0; assert.equal(box.templateNames(template)[0], 'Gate 3, screen 1 of 3');
  for (const name of ['copyDesign', 'keepTemplate', 'makeFrom', 'ownCopy']) assert.match(lift(STUDIO, name), /\bset\b/, name + ' leaves the mark out');
});

// ═══ THE START PAGE ═══════════════════════════════════════════════════════

test('the start page: a card for each template, the three pictures of the set side by side, and no choice twice', () => {
  const ready = { innerHTML: '' }, box = studio(['drawTemplates'], { documentModel: Schema.newDocument({ airport: AIR, family: 'fids', fromEmpty: true, name: 'A', id: 'a' }), $: () => ready, $$: () => [], previewLanguage: 'en', clockNow: () => ({ time: '10:10am', date: 'Thursday', minutes: 610 }), freshOne: null, view: 'start' });
  const before = JSON.stringify(box.documentModel); box.drawTemplates();
  const cards = ready.innerHTML.split('<button ').slice(1);
  assert.deepEqual(cards.map((card) => [/data-template="([\w-]+)"/.exec(card)[1], card.split('class="scene-thumb').length - 1, /<strong>([^<]+)<\/strong>(?:<span class="easy-use">Use this one<\/span>)?<\/button>/.exec(card)[1]]), Templates.LIST.map((t) => [t.id, t.screens.length, box.TEMPLATE_NAMES[t.id]]));
  assert.match(cards[0], /easy-wide/); for (const card of cards.slice(1)) assert.doesNotMatch(card, /easy-wide/);
  assert.equal(JSON.stringify(box.documentModel), before, 'drawing them changes no design'); assert.deepEqual(Object.keys(box.store), [], 'and keeps nothing');
  // the boards of today under them keep their own way in
  assert.match(lift(STUDIO, 'renderStart'), /data-make="/); assert.doesNotMatch(lift(STUDIO, 'drawTemplates'), /data-make/);
});

test('a template pressed is a new screen and nothing else: kept from its first change, a set whole', () => {
  const calls = [], box = studio(['makeTemplate'], { documentModel: { id: 'other', family: 'fids', modules: [], languages: { primary: 'en' } }, freshOne: null, nothingIn: () => false, syncedTimes: () => ({}), startFresh: (doc, message, others) => calls.push([doc, others]), showView: (view) => calls.push(view) });
  box.makeTemplate('gate-set'); box.makeTemplate('baggage'); box.makeTemplate('no-such');
  assert.deepEqual(plain(calls.map((c) => (typeof c === 'string' ? c : [c[0].name].concat(c[1].map((d) => d.name))))), [['Gate, screen 1 of 3', 'Gate, screen 2 of 3', 'Gate, screen 3 of 3'], 'simple', ['Baggage'], 'simple']);
  assert.deepEqual(Object.keys(box.store), []);
  for (const [doc] of calls.filter((c) => typeof c !== 'string')) { assert.ok(Schema.madeFromEmpty(doc), 'an ordinary screen made of pieces'); assert.deepEqual(plain(doc.airport.iata), 'YQM'); }
});

test('a set that would not fit beside the designs the airport has is not begun, and staff are told', () => {
  const most = Number(/const DESIGNS_MOST = (\d+);/.exec(STUDIO)[1]); assert.equal(most, Number(/const STUDIO_DOCS_PER_AIRPORT = (\d+);/.exec(WORKER)[1]), 'the limit of the server');
  const press = (count, id, canChange) => {
    const made = [], told = [], docs = Object.fromEntries(Array.from({ length: count }, (none, i) => ['d' + i, {}]));
    studio(['makeTemplate'], { cloud: { signedIn: true, canChange: canChange !== false, docs, kit: { logo: '', pictures: [] }, sections: [], templates: [] }, toast: (text) => told.push(text), documentModel: { id: 'other', family: 'fids', modules: [], languages: { primary: 'en' } }, freshOne: null, nothingIn: () => false, syncedTimes: () => ({}), startFresh: (doc) => made.push(doc.name), showView() {} }).makeTemplate(id);
    return [made.length, told.length, told[0] || ''];
  };
  assert.deepEqual(press(most - 3, 'gate-set').slice(0, 2), [1, 0]); assert.deepEqual(press(most - 1, 'baggage').slice(0, 2), [1, 0]);
  const two = press(most - 1, 'gate-set'), one = press(most, 'baggage'); assert.deepEqual([two[0], two[1]], [0, 1]); assert.match(two[2], /Delete 2 first\./); assert.match(one[2], /Delete one first\./);
  for (const text of [two[2], one[2]]) assert.doesNotMatch(text, STAFF);
  // (who cannot keep a design there has no such limit)
  assert.deepEqual(press(most, 'gate-set', false).slice(0, 2), [1, 0]);
});

test('the example promises nothing a TV will not show, and the weather of two places is two', (t) => {
  const coords = {}, had = globalThis.AIRPORT_COORDS; vm.runInNewContext(read('fids-current/js/airport-coords.js'), { window: coords, self: coords }); globalThis.AIRPORT_COORDS = coords.AIRPORT_COORDS;
  t.after(() => { globalThis.AIRPORT_COORDS = had; });
  const doc = screensOf(Templates.find('gate-set'), 'wide')[2], box = studio(['renderContext'], { documentModel: doc, previewLanguage: 'en', previewMoment: 'waiting', clockNow: () => ({ minutes: 610 }), weatherNow: Data.exampleWeather('YQM', 'America/Moncton') });
  const c = box.renderContext({}); assert.ok(c.rows.departures.length);
  for (const row of c.rows.departures) assert.ok(!row.facts.board._arrSchedLocal, 'no hour of landing'); assert.ok(!Render.canvasHTML(doc, Object.assign({ scene: 'default' }, c)).includes('data-step="arrival"'));
  const at = (here) => says(Render.moduleHTML({ id: 'w', type: 'flight-piece', enabled: true, order: 1, props: { shows: 'weather', here }, layout: { x: 5, y: 5, w: 40, h: 30 } }, c)).replace(/^.*?(?=-?\d)/, '');
  assert.match(at(true), /\d/); assert.match(at(false), /\d/); assert.notEqual(at(true), at(false));
});

// ═══ BY HAND, IN A BROWSER ════════════════════════════════════════════════

test('staff make the three screens of a gate: nothing is kept before a change, each goes on its TV, one is deleted', { timeout: 300000 * PACE }, async (t) => {
  const s = await open(t, {}); if (!s) return;
  const p = s.studio, kept = () => p.js(`Object.keys(JSON.parse(localStorage.getItem('orion_studio_documents:v1:yqm')||'{}')||{}).length`), members = () => p.js(`[].map.call(document.querySelectorAll('#easySet [data-member]'),function(n){return [n.lastElementChild.innerText.trim(),n.getAttribute('aria-pressed')];})`);
  for (const [code, name, gate] of [['GATE55', 'Gate 4 middle', '4'], ['GATE66', 'Gate 5', '5']]) assert.equal((await s.staff('PUT', '/api/screens/' + code, { name, airport: 'YQM', board: 'gids', gate })).status, 200);
  const ours = async () => Object.entries((await s.staff('GET', '/api/studio/designs/YQM')).json.docs).map(([id, d]) => Object.assign({ id }, d)).filter((d) => d.set);
  await p.goto('/studio/index.html?ap=YQM'); await p.start();
  const before = await kept();
  assert.equal(await p.says('#easyStartTitle'), 'Pick a template');
  await p.click('[data-template="gate-set"]'); await p.editor();
  assert.deepEqual(await members(), [['Screen 1', 'true'], ['Screen 2', 'false'], ['Screen 3', 'false']]);
  // looked through, one after another, and nothing is kept of it
  for (const at of [2, 3, 1]) { await p.click('#easySet [data-member]', 'Screen ' + at); await p.until('screen ' + at, `document.querySelector('#easyName').value==='Gate, screen ${Number(at)} of 3'`); }
  assert.equal(await kept(), before); assert.equal((await ours()).length, 0);
  await p.home(); assert.doesNotMatch(await p.says('#easyDesigns'), /screen 1 of 3/, 'left as it was made, there is nothing of it');
  // one change in one of them keeps the three
  await p.click('[data-template="gate-set"]'); await p.editor(); await p.click('#easySet [data-member]', 'Screen 2'); await p.until('screen 2', `document.querySelector('#easyName').value==='Gate, screen 2 of 3'`);
  await p.click('#studioCanvas [data-module-id="gate2-todo"]'); await p.until('its panel', `document.querySelector('#easyPanel h2').textContent==='What to do now'`); await p.click('[data-easy="delete"]');
  await p.saved(); await s.till('the three at the airport', async () => (await ours()).length === 3);
  assert.equal(await p.js(`!!document.querySelector('#studioCanvas [data-module-id="gate2-todo"]')`), false);
  await p.click('#easyUndo'); await p.until('it is back', `!!document.querySelector('#studioCanvas [data-module-id="gate2-todo"]')`); await p.saved();
  // on three TVs: the gate once, then a TV for each
  await p.click('#easyPutOn'); await p.title('Put the 3 screens on TVs'); await p.type('#tvGate', '4'); await p.click('#easyDialog .easy-go', 'Next');
  for (const [at, tv, end] of [[1, 'Gate 4', 'Screen 1 is done'], [2, 'Gate 4 middle', 'Screen 2 is done'], [3, 'Gate 5', 'All 3 screens are done']]) {
    await p.title('Which TV for screen ' + at + '?'); await p.click('[data-tv-code]', tv);
    if (at === 3) assert.match(await p.says('#easyDialogBody'), /Gate 5 is at gate 5 now\. It goes to gate 4\./);
    await p.click('#easyDialog .easy-go', 'Put it on ' + tv); await p.title(end);
    if (at < 3) await p.click('#easyDialog .easy-go', 'Next screen');
  }
  await p.click('#easyDialog .easy-foot button'); await p.closed();
  const on = ['GATE44', 'GATE55', 'GATE66'].map((code) => s.screen(code)), list = await ours();
  assert.deepEqual(on.map((screen) => screen.gate), ['4', '4', '4']); assert.deepEqual(on.map((screen) => list.find((d) => d.id === screen.design).set.at), [1, 2, 3], 'each its own screen');
  const wall = await s.tv('GATE44'); await wall.until('the TV has the first', `location.pathname==='/studio/player.html'&&!!document.querySelector('#playerFrame [data-module-id="gate1-city"],#playerFrame .mod-city-photo')`, 40000);
  // one is deleted: the two others stay, on their TVs too
  await p.home(); const second = list.find((d) => d.set.at === 2).id;
  await p.click(`[data-menu="${second}"]`); await p.click('[data-menu-do="delete"]'); await p.until('the question', `/^Delete/.test(document.querySelector('#easyDialogTitle').textContent)`);
  assert.match(await p.says('#easyDialogBody'), /The other 2 screens stay\./); await p.click('#easyDialog .easy-foot button', 'Delete'); await p.closed();
  assert.deepEqual((await ours()).map((d) => d.set.at).sort(), [1, 3]); assert.deepEqual([s.screen('GATE44').design, s.screen('GATE66').design], [on[0].design, on[2].design]);
  await p.click(`#easyDesigns .easy-button[data-open="${on[0].design}"]`); await p.editor(); assert.deepEqual((await members()).map((m) => m[0]), ['Screen 1', 'Screen 3']);
  assert.deepEqual(s.errors, []);
});
