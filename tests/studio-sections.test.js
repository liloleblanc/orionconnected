// ═══════════════════════════════════════════════════════════════════════════
// SECTIONS AND OWN TEMPLATES (v24308): several things kept together, a section
// kept for the other screens, and a whole screen kept to start others from.
//
//   the design   a small mark on each thing, and the names of the sections;
//                a TV draws the same with them and without them, and a design
//                that has none is kept byte for byte as before.
//   the editor   a section moves, grows, is copied, hidden and deleted as one,
//                each in one step of Undo, and never leaves the picture.
//   the server   what an airport keeps is its own: 40 sections and 30
//                templates, checked as the parts of a design are. A template is
//                no design: no TV, no website and no list of designs knows it.
//
// Nothing leaves this process.
// ═══════════════════════════════════════════════════════════════════════════
'use strict';

const test = require('node:test');
const { open } = require('./render/studio-browser.js');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const STUDIO = read('fids-current/js/studio.js');
const WORKER = read('workers/fids-proxy.js');
const Strings = require('../fids-current/js/board-strings.js');
const SHARED = {};
vm.runInNewContext(read('fids-current/js/shared-names.js'), { window: SHARED });
Object.assign(globalThis, SHARED);
const Schema = require('../fids-current/js/studio-schema.js');
const Templates = require('../fids-current/js/studio-templates.js');
const Render = require('../fids-current/js/studio-render.js');
const Data = require('../fids-current/js/studio-data.js');
const Flight = require('../fids-current/js/studio-flight.js');
const Boards = require('../fids-current/js/studio-board.js');

const NINE = ['en', 'fr', 'es', 'de', 'it', 'pt', 'ja', 'zh', 'ar'];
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
// until every call to the server is answered, however slow the machine is, and what follows it has run
let flying = 0;
const settle = async () => { for (let quiet = 0; quiet < 40; quiet = flying ? 0 : quiet + 1) await new Promise((r) => setImmediate(r)); };
const PNG = new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'));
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

// ═══ THE DESIGN ═══════════════════════════════════════════════════════════

const HELLO = Object.fromEntries(NINE.map((lang) => [lang, 'Hello ' + lang]));
// a gate screen with a line on top (the airport logo, words, a clock) and the flight under it
function gate(id, kept) {
  const doc = empty('gids', id || 'gate-one'), mark = kept ? { section: 's1' } : {};
  put(doc, Object.assign({ id: 'logo', type: 'logo', layout: { x: 4, y: 4, w: 10, h: 16 } }, mark));
  put(doc, Object.assign({ id: 'words', type: 'text', props: { text: HELLO, size: 3 }, layout: { x: 16, y: 6, w: 30, h: 12 } }, mark));
  put(doc, Object.assign({ id: 'clock', type: 'clock', layout: { x: 50, y: 6, w: 20, h: 12 } }, mark));
  put(doc, { id: 'city', type: 'flight-piece', props: { shows: 'city', size: 8 }, layout: { x: 4, y: 50, w: 60, h: 20 } });
  put(doc, { id: 'gate', type: 'flight-piece', props: { shows: 'gate' }, layout: { x: 70, y: 50, w: 20, h: 20 } });
  if (kept) doc.sections = [{ id: 's1', name: 'Top line' }];
  return doc;
}
const boxes = (doc) => Object.fromEntries(doc.modules.map((m) => [m.id, [m.layout.x, m.layout.y, m.layout.w, m.layout.h]]));
const marks = (doc) => Object.fromEntries(doc.modules.filter((m) => m.section).map((m) => [m.id, m.section]));
// (a design is written with the time it was read)
const timeless = (doc) => JSON.stringify(Object.assign(plain(doc), { updatedAt: '' }));
const inside = (doc) => { for (const m of doc.modules) { const at = m.layout; assert.ok(at.x >= 1.99 && at.y >= 1.99 && at.x + at.w <= 98.01 && at.y + at.h <= 98.01, m.id + ' ' + JSON.stringify(at)); } };

test('a design without sections is kept as before: no mark, no list, the same bytes from one time to the next', async () => {
  const designs = [gate('gate-plain')];
  for (const family of ['fids', 'gids', 'bids', 'checkin']) designs.push(empty(family, 'empty-' + family), Schema.newDocument({ airport: AIR, family, name: 'Old ' + family, id: 'old-' + family }));
  const w = await world();
  for (const doc of designs) {
    const once = Schema.normalizeDocument(plain(doc)), text = JSON.stringify(once);
    assert.doesNotMatch(text, /"sections?"/, doc.id); assert.equal(timeless(Schema.normalizeDocument(JSON.parse(text))), timeless(once), doc.id);
    const r = await w.call('PUT', '/api/studio/designs/YQM/' + doc.id, { document: once }, 'yqm'); assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.doesNotMatch(w.m.get('studio:doc:YQM:' + doc.id), /"sections?"/, doc.id);
  }
});

test('the marks of a design: known ones only, 20 at most, no section of one, a name for each; never a reason to lose a part', () => {
  const tidy = (change) => { const doc = plain(gate('gate-one', true)); change(doc); return Schema.normalizeDocument(doc); };
  const kept = Schema.normalizeDocument(plain(gate('gate-one', true)));
  assert.deepEqual(marks(kept), { logo: 's1', words: 's1', clock: 's1' }); assert.deepEqual(plain(kept.sections), [{ id: 's1', name: 'Top line' }]);
  assert.equal(timeless(Schema.normalizeDocument(plain(kept))), timeless(kept));
  for (const change of [(d) => { delete d.sections; }, (d) => { d.sections = 'x'; }, (d) => { d.sections[0].id = 'S 1'; }, (d) => { d.modules.forEach((m) => { m.section = 's7'; }); }, (d) => { delete d.modules[0].section; delete d.modules[1].section; }]) {
    const doc = tidy(change); assert.equal(doc.modules.length, 5); assert.deepEqual(marks(doc), {}); assert.equal('sections' in doc, false);
  }
  assert.equal(tidy((d) => { d.sections[0].name = ''; }).sections[0].name, 'Section 1'); assert.equal(tidy((d) => { d.sections[0].name = 'x'.repeat(90); }).sections[0].name.length, 40);
  const many = tidy((d) => { d.modules = []; d.sections = []; for (let i = 1; i <= 23; i++) { d.sections.push({ id: 's' + i, name: 'S' + i }); d.modules.push({ id: 'a' + i, type: 'box', section: 's' + i }, { id: 'b' + i, type: 'box', section: 's' + i }); } });
  assert.deepEqual([many.sections.length, many.modules.length, Object.keys(marks(many)).length], [20, 46, 40]);
  assert.match(WORKER, new RegExp('STUDIO_SECTIONS_MOST = ' + Schema.SECTIONS_MOST + ';'));
});

test('the server keeps the marks it knows, refuses the others in a line, and the design goes live and through the player as it is', async () => {
  const w = await world(), doc = Schema.normalizeDocument(plain(gate('gate-one', true)));
  const save = (d, who) => w.call('PUT', '/api/studio/designs/YQM/gate-one', { document: d }, who || 'yqm');
  const kept = await save(doc); assert.equal(kept.status, 200, JSON.stringify(kept.json));
  assert.deepEqual([marks(kept.json.document), kept.json.document.sections], [{ logo: 's1', words: 's1', clock: 's1' }, [{ id: 's1', name: 'Top line' }]]);
  const wrong = (change) => { const d = plain(doc); change(d); return d; };
  for (const [change, says] of [
    [(d) => { d.modules[0].section = 's9'; }, /section/], [(d) => { d.modules[0].section = '<b>'; }, /section/], [(d) => { d.sections = 'all'; }, /section/i], [(d) => { d.sections[0].id = '__proto__'; }, /section/i],
    [(d) => { d.sections.push({ id: 's1', name: 'Twice' }); }, /same/], [(d) => { d.sections[0].name = ''; }, /name/], [(d) => { delete d.modules[0].section; delete d.modules[1].section; }, /one thing/],
    [(d) => { for (let i = 2; i < 23; i++) d.sections.push({ id: 's' + i, name: 'S' + i }); }, /20 sections/]
  ]) { const r = await save(wrong(change)); assert.equal(r.status, 400, JSON.stringify(r.json)); assert.match(r.json.error, says); }
  // a board design has no parts of its own to keep together
  const board = Object.assign(Schema.newDocument({ airport: AIR, family: 'gids', name: 'Board', id: 'gate-one' }), { base: 'board', changes: { v: 1 }, modules: [], scenes: [] });
  const plainBoard = await save(board); assert.equal(plainBoard.status, 200, JSON.stringify(plainBoard.json));
  const no = await save(Object.assign(plain(board), { sections: [{ id: 's1', name: 'x' }] })); assert.equal(no.status, 400); assert.match(no.json.error, /has no sections/);
  assert.equal((await w.call('PUT', '/api/studio/templates/YQM/a-board', { name: 'Our board', document: board }, 'yqm')).json.item.base, 'board', 'a whole one can be a template all the same');
  await w.live(doc);
  const live = (await w.call('GET', '/api/studio/live/YQM/gate-one')).json.document; assert.deepEqual(marks(live), marks(doc));
  // drawn the same with them and without them, on a TV and in the editor with nothing picked
  const bare = plain(live); delete bare.sections; bare.modules.forEach((m) => { delete m.section; });
  for (const editing of [false, true]) {
    const context = { family: 'gids', airport: AIR, gate: '3', rows: { departures: Data.PREVIEW_FLIGHTS.departures, arrivals: [] }, language: 'en', languages: ['en'], direction: 'ltr', editing, clock: { time: '13:00', date: '', minutes: 780 }, nowMs: 1e12, flightNowMs: 1e12 };
    const one = Render.canvasHTML(Schema.normalizeDocument(plain(live)), context); assert.ok(one.length > 500); assert.equal(one, Render.canvasHTML(Schema.normalizeDocument(bare), context)); assert.doesNotMatch(one, /cm-mark|cm-frame/);
    // the lines of the editor are never on a TV, whatever it is handed
    if (!editing) assert.equal(Render.canvasHTML(Schema.normalizeDocument(plain(live)), Object.assign({ marks: { ids: ['logo'], chosen: true, frame: { id: 'section:s1', layout: { x: 1, y: 1, w: 9, h: 9 } } } }, context)), one);
  }
  // only kept together: the TVs have the design as it is
  const { asDrawn } = studio(['asDrawn'], { documentModel: doc, wordsToMaps: (d) => d }); assert.equal(asDrawn(doc), asDrawn(bare));
});

// ═══ THE EDITOR ═══════════════════════════════════════════════════════════

const manager = (more) => Object.assign({ signedIn: true, canChange: true, role: 'operator', kit: { logo: '', pictures: [] }, sections: [], templates: [] }, more);
const EDITOR = ['together', 'togetherLine', 'sectionPanel', 'choosingPanel', 'startChoosing', 'chooseToo', 'chooseWith', 'stopChoosing', 'doneChoosing', 'marksNow', 'commitSection', 'movedBy', 'sizedBy', 'sectionKeys', 'hiddenParts', 'showAgain', 'removeModule', 'addKept', 'keptOffered', 'keptList', 'partsOf', 'sectionNow', 'sectionAt'];
function editor(doc, given, more) {
  const said = [];
  let steps = 0;
  const box = studio(EDITOR.concat(more || []), Object.assign({ documentModel: doc, previewLanguage: 'en', previewMoment: '', foldsOpen: {}, languageLine: () => '', SAFE_INSET: 2, toast: (t) => { if (t) said.push(t); }, saveDraft: (t) => { steps += 1; if (t) said.push(t); }, cloud: manager(), $: () => null, $$: () => [], pointerState: { mode: null } }, given));
  return { box, said, steps: () => { const n = steps; steps = 0; return n; }, doc };
}
const pick = (e, id) => { e.box.selectedModuleId = 'section:' + (id || 's1'); };

test('things are chosen on the picture and kept together: Done from two on, one of another section brings the rest of it, a part is in one section at most', () => {
  const doc = gate(), e = editor(doc), { box } = e;
  assert.match(box.togetherLine(doc.modules[0]), /data-together="start">Keep together with others</);
  box.together('start', doc.modules[0]);
  assert.deepEqual([plain(box.choosing.ids), box.selectedModuleId, plain(box.marksNow())], [['logo'], null, { ids: ['logo'], chosen: true }]);
  box.doneChoosing(); assert.ok(box.choosing, 'one alone is no section'); assert.equal(e.steps(), 0);
  box.chooseToo('words'); box.chooseToo('city'); box.chooseToo('city'); box.chooseToo('clock');
  assert.match(words(box.choosingPanel()), /Airport logo\s+Words\s+Clock/); assert.doesNotMatch(words(box.choosingPanel()), STAFF);
  box.doneChoosing();
  assert.deepEqual([marks(doc), plain(doc.sections), box.selectedModuleId, e.steps()], [{ logo: 's1', words: 's1', clock: 's1' }, [{ id: 's1', name: 'Section 1' }], 'section:s1', 1]);
  // the frame is round all of it
  assert.deepEqual(plain(box.marksNow().frame), { id: 'section:s1', layout: { x: 4, y: 4, w: 66, h: 16 } });
  // one thing of it picked: a line round the others, and no frame
  const whole = box.selectedModuleId, all = plain(box.marksNow().ids); box.selectedModuleId = all[0];
  assert.deepEqual(plain(box.marksNow()), { ids: all.slice(1) }); box.selectedModuleId = whole;
  // a second one, and then one thing of the first: all of the first comes along
  box.startChoosing(['city']); box.chooseToo('gate'); box.doneChoosing(); assert.deepEqual(plain(doc.sections.map((s) => s.id)), ['s1', 's2']);
  box.startChoosing(['city', 'gate'], 's2'); box.chooseToo('words'); assert.equal(box.choosing.ids.length, 5); box.doneChoosing();
  assert.deepEqual(plain(doc.sections.map((s) => s.id)), ['s2']); assert.deepEqual([...new Set(Object.values(marks(doc)))], ['s2']);
  // one left out again stands by itself; Cancel changes nothing
  box.together('change'); box.chooseToo('gate'); box.doneChoosing(); assert.equal('section' in doc.modules[4], false);
  const was = JSON.stringify(doc); box.together('change'); box.chooseToo('city'); box.stopChoosing(); assert.equal(JSON.stringify(doc), was); assert.equal(box.selectedModuleId, 'section:s2');
  // 20 at most, said before anything is chosen
  doc.sections = Array.from({ length: 20 }, (x, i) => ({ id: 's' + (i + 1), name: 'S' })); box.choosing = null; box.startChoosing(['gate']);
  assert.equal(box.choosing, null); assert.match(e.said.pop(), /20 sections/);
  // the part of a check-in screen that never moves is not one of them
  const desk = editor(Schema.newDocument({ airport: AIR, family: 'checkin', name: 'Desk', id: 'desk-one' }));
  const brand = desk.doc.modules.find((m) => m.type === 'airline-brand'); assert.equal(desk.box.togetherLine(brand), '');
  desk.box.startChoosing([desk.doc.modules.find((m) => m.type === 'flight-assignment').id]); desk.box.chooseToo(brand.id); assert.equal(desk.box.choosing.ids.length, 1); assert.match(desk.said.pop(), /own place/);
});

test('the presses on the picture: the whole first, then the one thing; Shift on a second thing picks both', () => {
  const doc = gate('gate-one', true), timers = [], e = editor(doc, { snapped: 0, doublePress: { id: null, time: 0, x: 0, y: 0 }, setTimeout: (f) => timers.push(f), snap: (v) => v,
    pointerState: { mode: null, moduleId: null, handle: '', startX: 0, startY: 0, origin: null, moved: false, parts: null, inside: '' }, showGuides() {}, handsFree() {}, $: () => ({ setPointerCapture() {}, getBoundingClientRect: () => ({ width: 1000, height: 1000 }) } ), moduleDoubleClick: (m) => { e.box.selectedModuleId = m.id; } }, ['onCanvasPointerDown', 'onCanvasPointerMove', 'onCanvasPointerUp']);
  const box = e.box;
  let x = 0;
  const at = (id, more) => Object.assign({ button: 0, pointerId: 1, clientX: x += 20, clientY: 5, shiftKey: false, preventDefault() {}, target: { closest: (sel) => sel === '.cm-handle' ? null : id ? { dataset: { moduleId: id }, getBoundingClientRect: () => ({ left: 0, top: 0, width: 1000, height: 1000 }) } : null } }, more);
  const press = (id, more) => { const event = at(id, more); box.onCanvasPointerDown(event); box.onCanvasPointerUp(event); };
  press('words'); assert.equal(box.selectedModuleId, 'section:s1');
  press('words'); assert.equal(box.selectedModuleId, 'words'); assert.match(words(box.togetherLine(doc.modules[1])), /In “Top line”\.\s+Back to the whole section/);
  press('clock'); assert.equal(box.selectedModuleId, 'clock', 'from one of them straight to the other');
  box.together('whole', doc.modules[2]); assert.equal(box.selectedModuleId, 'section:s1');
  press('city'); assert.equal(box.selectedModuleId, 'city'); press(''); assert.equal(box.selectedModuleId, null);
  assert.equal(e.steps(), 0, 'to pick is no change');
  // moved as one: 100 of the 1000 wide picture is 10 of 100
  press('words'); const down = at('words'); box.onCanvasPointerDown(down); const move = Object.assign({}, down, { clientX: down.clientX + 100, clientY: down.clientY + 200 }); box.onCanvasPointerMove(move); box.onCanvasPointerUp(move);
  assert.deepEqual([boxes(doc).logo, boxes(doc).words, boxes(doc).clock, boxes(doc).city], [[14, 24, 10, 16], [26, 26, 30, 12], [60, 26, 20, 12], [4, 50, 60, 20]]);
  assert.deepEqual([box.selectedModuleId, e.steps()], ['section:s1', 1]);
  // Shift
  const picked = () => box.selectedModuleId === 'several:' ? plain(box.several).sort() : box.selectedModuleId;
  press('city'); press('gate', { shiftKey: true }); assert.deepEqual(picked(), ['city', 'gate']);
  press('gate', { shiftKey: true }); assert.equal(picked(), 'city', 'pressed again it is left out');
  box.selectedModuleId = 'section:s1'; press('city', { shiftKey: true }); assert.deepEqual(picked(), ['city', 'clock', 'logo', 'words']);
  press('clock', { shiftKey: true }); assert.equal(picked(), 'city', 'a section comes and goes as one');
  box.selectedModuleId = 'words'; press('city', { shiftKey: true }); assert.deepEqual(picked(), ['city', 'clock', 'logo', 'words'], 'from one of a section: with the rest of it');
  box.selectedModuleId = 'words'; press('clock', { shiftKey: true }); assert.deepEqual(picked(), ['clock', 'words'], 'but two things of the same one are picked inside it');
  press('logo', { shiftKey: true }); assert.equal(picked(), 'section:s1', 'all of them are the section');
  assert.equal(e.steps(), 0, 'to pick is no change');
  // twice quickly: that thing, ready to change
  box.selectedModuleId = null; const twice = at('words'); box.onCanvasPointerDown(twice); box.onCanvasPointerUp(twice); box.onCanvasPointerDown(twice); timers.splice(0).forEach((f) => f()); assert.equal(box.selectedModuleId, 'words');
});

test('a section moves as one and stops at the edge as one; the help lines see it as one box', () => {
  const doc = gate('gate-one', true), e = editor(doc), was = boxes(doc); pick(e);
  const apart = (d) => { const b = boxes(d); return [b.words[0] - b.logo[0], b.clock[0] - b.logo[0], b.words[1] - b.logo[1]].map((n) => Math.round(n * 100) / 100); };
  const gaps = apart(doc);
  for (const [dx, dy] of [[10, 10], [80, 0], [-90, -90], [500, 500]]) {
    e.box.commitSection(e.box.sectionNow(), e.box.movedBy(e.box.partsOf('s1'), dx, dy)); inside(doc);
    assert.deepEqual(apart(doc), gaps, 'nothing in it moved on its own'); assert.deepEqual(['logo', 'words', 'clock'].map((id) => boxes(doc)[id].slice(2)), ['logo', 'words', 'clock'].map((id) => was[id].slice(2)));
  }
  assert.deepEqual(boxes(doc).clock, [78, 84, 20, 12], 'the farthest corner, with its gap to the logo');
  assert.deepEqual([boxes(doc).city, boxes(doc).gate], [was.city, was.gate]);
  const key = { key: 'ArrowLeft', preventDefault() {} }; e.box.sectionKeys(key, e.box.sectionNow()); assert.equal(boxes(doc).clock[0], 77.5); assert.equal(e.steps(), 1);
  // the lines of its own things are not among those it is pulled to
  const { guideLines } = studio(['guideLines'], { documentModel: doc }); const lines = JSON.stringify(guideLines('x', ['logo', 'words', 'clock']));
  assert.ok(lines.includes('64') && !lines.includes('97.5'), lines);
});

test('a section grows and shrinks as one: everything in proportion, the letters too, nothing out of the picture or too small', () => {
  const ratio = (doc) => { const b = boxes(doc), m = Object.fromEntries(doc.modules.map((x) => [x.id, x])); return [(b.words[0] - b.logo[0]) / b.logo[2], b.words[2] / b.logo[2], b.clock[3] / b.logo[3], (m.words.props.size || 2) / b.words[2], (m.clock.props.size || 3.2) / b.clock[2]]; };
  const near = (a, b, what) => a.forEach((n, i) => assert.ok(Math.abs(n - b[i]) < 0.03 * Math.max(1, b[i]), what + ' ' + i + ': ' + n + ' / ' + b[i]));
  for (const handle of ['se', 'nw', 'ne', 'sw', '']) for (const times of [1.1, 1.4, 9, 0.8, 0.01]) {
    const doc = gate('gate-one', true); doc.modules[1].props.radius = 1; doc.modules.slice(0, 3).forEach((m) => { m.layout.x += 8; m.layout.y += 20; });
    const e = editor(doc), was = ratio(doc); pick(e);
    const change = e.box.sizedBy(e.box.partsOf('s1'), times, handle); e.box.commitSection(e.box.sectionNow(), change);
    inside(doc); near(ratio(doc), was, handle + ' x' + times);
    doc.modules.forEach((m) => { assert.ok(m.layout.w >= 3.99 && m.layout.h >= 3.99, m.id); assert.ok(!m.props.size || m.props.size >= 1 && m.props.size <= 12); });
    if (times === 1.4 && handle === 'se') { assert.equal(change.by, 1.4 > change.by ? change.by : 1.4); assert.deepEqual(boxes(doc).logo.slice(0, 2), [12, 24], 'the corner across stays'); assert.ok(doc.modules[1].props.radius > 1.2); }
  }
  // the buttons, as far as they go, and then it is said
  const doc = gate('gate-one', true), e = editor(doc); pick(e);
  for (let i = 0; i < 40; i++) e.box.together('bigger'); inside(doc); assert.match(e.said.pop(), /as big as it can be/); assert.ok(e.steps() < 12);
  for (let i = 0; i < 60; i++) e.box.together('smaller'); inside(doc); assert.match(e.said.pop(), /as small as it can be/);
  // a clock on a check-in screen is as big as its place: no size is written for it
  const desk = Schema.newDocument({ airport: AIR, family: 'checkin', name: 'Desk', id: 'desk-one' }); put(desk, { id: 'c1', type: 'clock', section: 's1' }); put(desk, { id: 'c2', type: 'box', section: 's1', layout: { x: 5, y: 30, w: 40, h: 20 } }); desk.sections = [{ id: 's1', name: 'A' }];
  const d = editor(desk); pick(d); d.box.together('smaller'); assert.equal('size' in desk.modules.find((m) => m.id === 'c1').props, false);
});

test('copied, hidden, put in front, deleted and taken apart as one, each one step of Undo', () => {
  const doc = gate('gate-one', true), e = editor(doc), { box } = e; pick(e);
  assert.doesNotMatch(words(box.sectionPanel(box.sectionNow())), STAFF);
  box.together('copy');
  assert.deepEqual([doc.modules.length, plain(doc.sections), e.steps(), box.selectedModuleId], [8, [{ id: 's1', name: 'Top line' }, { id: 's2', name: 'Top line 2' }], 1, 'section:s2']);
  const copy = doc.modules.filter((m) => m.section === 's2'); assert.deepEqual(copy.map((m) => [m.type, m.layout.x, m.layout.y]), [['logo', 6, 6], ['text', 18, 8], ['clock', 52, 8]]); assert.equal(new Set(doc.modules.map((m) => m.id)).size, 8);
  // in front, and behind, in the order they had
  pick(e); box.together('front'); const order = () => doc.modules.slice().sort((a, b) => a.order - b.order).map((m) => m.section || m.id).join(' ');
  assert.match(order(), /s1 s1 s1$/); box.together('behind'); assert.match(order(), /^s1 s1 s1 /); assert.deepEqual(doc.modules.filter((m) => m.section === 's1').sort((a, b) => a.order - b.order).map((m) => m.id), ['logo', 'words', 'clock']); assert.equal(e.steps(), 2);
  // hidden, one line in the list, and back as one
  box.together('hide'); assert.deepEqual(box.partsOf('s1').length, 0); const off = plain(box.hiddenParts()).filter((p) => p.ids); assert.deepEqual(off, [{ ids: ['logo', 'words', 'clock'], name: 'Top line' }]); assert.equal(e.steps(), 1);
  assert.equal(box.showAgain(off[0]), true); assert.deepEqual([box.partsOf('s1').length, box.selectedModuleId], [3, 'section:s1']);
  box.together('delete'); assert.deepEqual([doc.modules.length, doc.sections.map((s) => s.id), box.selectedModuleId, e.steps()], [5, ['s2'], null, 1]);
  pick(e, 's2'); const places = boxes(doc); box.together('apart'); assert.deepEqual([marks(doc), 'sections' in doc, e.steps()], [{}, false, 1]); assert.deepEqual(boxes(doc), places, 'where they stand');
  // one of two deleted: what is left is a single thing again
  const two = gate('gate-two', true); delete two.modules[2].section; const t = editor(two); t.box.removeModule(two.modules[0]); assert.deepEqual([marks(two), 'sections' in two], [{}, false]);
  // too much for a screen is said, and nothing is put on
  const full = gate('gate-full', true); while (full.modules.length < 58) put(full, { id: 'b' + full.modules.length, type: 'box' }); const f = editor(full); pick(f); f.box.together('copy'); assert.equal(full.modules.length, 58); assert.match(f.said.pop(), /60 things at most/);
});

test('a copy has a name that reads like one: the next number, never a number after a number', () => {
  const name = (names, copied) => { const doc = gate('gate-one', true); doc.sections = names.map((n, i) => ({ id: 's' + (i + 1), name: n })); names.slice(1).forEach((n, i) => { for (const more of ['a', 'b']) put(doc, { id: more + i, type: 'box', section: 's' + (i + 2) }); }); const e = editor(doc); pick(e, 's' + (names.indexOf(copied) + 1)); e.box.together('copy'); return doc.sections[doc.sections.length - 1].name; };
  assert.equal(name(['Section 1'], 'Section 1'), 'Section 2'); assert.equal(name(['Section 1', 'Section 2'], 'Section 1'), 'Section 3');
  assert.equal(name(['Top line'], 'Top line'), 'Top line 2'); assert.equal(name(['Top line', 'Top line 2'], 'Top line 2'), 'Top line 3'); assert.equal(name(['Top line', 'Top line 2'], 'Top line'), 'Top line 3');
  // a number that somebody typed is a part of the name
  assert.equal(name(['Gate 4'], 'Gate 4'), 'Gate 4 2'); assert.ok(name(['A'.repeat(40)], 'A'.repeat(40)).length <= 40);
});

test('Undo and Redo take a section back and forth in one step, with what is picked', () => {
  const doc = gate('gate-one', true), before = JSON.stringify(Schema.normalizeDocument(plain(doc)));
  const box = studio(EDITOR.concat(['captureHistory', 'documentSnapshot', 'restoreSnapshot', 'undo', 'redo']), { documentModel: Schema.normalizeDocument(plain(doc)), SAFE_INSET: 2, historyUndo: [], historyRedo: [], historySnapshot: null, coming: [], keepTimer: null, HISTORY_LIMIT: 50, updateHistoryButtons() {}, persistDraft() {}, lookOnly: () => true, foldsOpen: {}, cloud: manager(), $: () => null, saveDraft() { box.captureHistory(); } });
  box.captureHistory();
  const shape = (d) => JSON.stringify(Object.assign(plain(d), { updatedAt: '' })), start = shape(box.documentModel), after = [];
  for (const what of ['bigger', 'copy', 'hide', 'delete', 'apart']) {
    box.selectedModuleId = 'section:s1'; box.together(what); assert.equal(box.historyUndo.length, 1, what); after.push(shape(box.documentModel)); assert.notEqual(after[after.length - 1], start);
    box.undo(); assert.equal(shape(box.documentModel), start, what + ' undone'); assert.ok(!box.selectedModuleId || box.sectionNow(), 'nothing is picked that is not there');
    box.redo(); assert.equal(shape(box.documentModel), after[after.length - 1]); box.undo(); box.historyRedo = [];
  }
  assert.ok(before);
});

test('in another look a section stands and is as big as that look says; what is kept together is the same everywhere', async () => {
  const doc = gate('gate-late', true); doc.scenes.push({ id: 'late', label: 'Late', priority: 20, rule: { kind: 'data', condition: 'gate-delayed' }, overrides: {} });
  const usual = boxes(doc), e = editor(doc, { selectedScene: 'late' }), { box } = e; pick(e);
  assert.match(words(box.sectionPanel(box.sectionNow())), /only in “Late”/); assert.doesNotMatch(box.sectionPanel(box.sectionNow()), /data-together="front"/);
  box.commitSection(box.sectionNow(), box.movedBy(box.partsOf('s1'), 10, 60)); box.together('bigger');
  assert.deepEqual(boxes(doc), usual, 'the usual look stays'); const late = doc.scenes.find((s) => s.id === 'late').overrides; assert.deepEqual(Object.keys(late).sort(), ['clock', 'logo', 'words']); assert.ok(late.words.props.size > 3);
  box.together('copy'); const made = doc.modules.filter((m) => m.section === 's2'); assert.deepEqual([made.length, made.every((m) => m.enabled === false && late[m.id].enabled)], [3, true]);
  box.together('delete'); assert.equal(doc.modules.length, 5, 'made here, deleted here'); pick(e); box.together('delete'); assert.match(e.said.pop(), /Hidden in “Late” only/); assert.deepEqual([doc.modules.length, Object.keys(marks(doc)).length], [5, 3]);
  const w = await world(); await w.live(doc);
  const kept = (await w.call('GET', '/api/studio/live/YQM/gate-late')).json.document; assert.deepEqual([marks(kept), kept.scenes.find((s) => s.id === 'late').overrides.logo.enabled], [marks(doc), false]);
  // one of its things hidden in a look: the others are still the section there; one alone is picked by itself
  const two = gate('gate-two', true); two.modules[0].enabled = false; const t = editor(two); assert.equal(t.box.sectionAt('words').id, 's1'); two.modules[1].enabled = false; assert.equal(t.box.sectionAt('clock'), null);
});

// ═══ WHAT AN AIRPORT KEEPS ════════════════════════════════════════════════

const keepBody = (doc, ids, name) => ({ name: name || 'Top line', family: doc.family, canvas: { width: doc.canvas.width, height: doc.canvas.height }, modules: doc.modules.filter((m) => !ids || ids.includes(m.id)).map(plain) });

test('kept sections and templates: read by who sees the designs, changed by who changes them, of one airport alone', async () => {
  const w = await world(), doc = gate('gate-one', true), top = keepBody(doc, ['logo', 'words', 'clock']);
  const put1 = { sections: top, templates: { name: 'Our gate', document: plain(doc) } };
  for (const kind of ['sections', 'templates']) {
    const list = '/api/studio/' + kind + '/YQM', one = list + '/first';
    assert.equal((await w.call('GET', list)).status, 401); assert.equal((await w.call('PUT', one, put1[kind])).status, 401);
    for (const who of ['yhz', 'bare', 'wall']) for (const [method, body] of [['PUT', put1[kind]], ['PATCH', { name: 'X' }], ['DELETE']]) assert.equal((await w.call(method, one, body, who)).status, 403, who + ' ' + method);
    assert.equal([...w.m.keys()].some((k) => /studio:(sections|tpl)/.test(k) && k.includes(kind === 'sections' ? 'sections' : 'tpl')), false);
    for (const who of ['yqm', 'admin']) assert.equal((await w.call('PUT', one, put1[kind], who)).status, 200, who);
    const seen = await w.call('GET', list, undefined, 'wall'); assert.equal(seen.json.canChange, false); assert.deepEqual(Object.keys(seen.json.items), ['first']); assert.doesNotMatch(JSON.stringify(seen.json), /updatedBy|"admin"/, 'no names of people');
    assert.deepEqual((await w.call('GET', '/api/studio/' + kind + '/YHZ', undefined, 'admin')).json.items, {}, 'nothing of it at another airport');
    // renamed, two of one name refused, deleted
    assert.equal((await w.call('PATCH', one, { name: '  New name ' }, 'yqm')).json.item.name, 'New name'); assert.equal((await w.call('PATCH', one, { name: '' }, 'yqm')).status, 400); assert.equal((await w.call('PATCH', list + '/other', { name: 'x' }, 'yqm')).status, 404);
    const twin = await w.call('PUT', list + '/second', Object.assign({}, put1[kind], { name: 'NEW NAME' }), 'yqm'); assert.equal(twin.status, 409); assert.match(twin.json.error, /that name already/);
    assert.equal((await w.call('DELETE', one, undefined, 'yqm')).status, 200); assert.equal((await w.call('DELETE', one, undefined, 'yqm')).status, 404);
    assert.deepEqual((await w.call('GET', list, undefined, 'yqm')).json.items, {}); assert.equal([...w.m.keys()].some((k) => k.startsWith('studio:tpl:')), false);
    // a list that cannot be read is never written over
    w.m.set(kind === 'sections' ? 'studio:sections:YQM' : 'studio:tpls:YQM', '{broken'); assert.equal((await w.call('PUT', one, put1[kind], 'yqm')).status, 500);
    assert.equal(w.m.get(kind === 'sections' ? 'studio:sections:YQM' : 'studio:tpls:YQM'), '{broken'); w.m.delete(kind === 'sections' ? 'studio:sections:YQM' : 'studio:tpls:YQM');
  }
});

test('a kept section is checked as the parts of a design are; 40 at most, and 30 templates', async () => {
  const w = await world(), doc = gate('gate-one', true), top = keepBody(doc, ['logo', 'words', 'clock']), address = '/api/studio/sections/YQM/';
  const kept = (await w.call('PUT', address + 'first', top, 'yqm')).json.item;
  assert.deepEqual(kept.modules.map((m) => m.type), ['logo', 'text', 'clock']); assert.doesNotMatch(JSON.stringify(kept.modules), /"section"/); assert.deepEqual([kept.family, kept.canvas], ['gids', { width: 1920, height: 1080 }]);
  for (const change of [(b) => { b.modules = b.modules.slice(0, 1); }, (b) => { b.modules = []; }, (b) => { b.modules = 'all'; }, (b) => { b.name = ''; }, (b) => { b.family = 'other'; }, (b) => { b.modules[0].type = 'script'; }, (b) => { b.modules[0].type = 'claim-table-x'; }, (b) => { b.modules[1].props.text = 7; },
    (b) => { b.modules.push({ id: 'pic', type: 'image', enabled: true, order: 9, props: { src: 'https://elsewhere.invalid/a.png' }, layout: { x: 1, y: 1, w: 9, h: 9 } }); }]) {
    const body = plain(top); body.name = 'Another'; change(body); const r = await w.call('PUT', address + 'other', body, 'yqm'); assert.equal(r.status, 400, change + ' ' + JSON.stringify(r.json));
  }
  // what the server does not know of a part is not kept, as in a design
  const odd = plain(top); odd.name = 'Odd'; odd.modules[0].onload = 'x'; odd.modules[0].props.hidden = 'y'; assert.doesNotMatch(JSON.stringify((await w.call('PUT', address + 'odd-one', odd, 'yqm')).json.item || {}), /onload|"hidden"/);
  for (const [kind, most, body] of [['sections', 40, (n) => Object.assign(plain(top), { name: n })], ['templates', 30, (n) => ({ name: n, document: plain(doc) })]]) {
    const list = '/api/studio/' + kind + '/YQM', there = async () => Object.keys((await w.call('GET', list, undefined, 'yqm')).json.items).length;
    for (let i = await there(); i < most; i++) assert.equal((await w.call('PUT', list + '/n-' + i, body('Number ' + i), 'yqm')).status, 200);
    const over = await w.call('PUT', list + '/one-more', body('One more'), 'yqm'); assert.equal(over.status, 409); assert.match(over.json.error, new RegExp('has ' + most + ' ' + kind + '\\. Delete one first')); assert.equal(await there(), most);
    assert.equal((await w.call('PUT', list + '/n-20', body('Number 20'), 'yqm')).status, 200, 'the same one again is no new one');
  }
});

test('the name of a kept one: 40 letters as in the Studio, and what is wrong is said of a name, not of a design', async () => {
  const w = await world(), doc = gate('gate-one', true), body = { sections: (n) => keepBody(doc, ['logo', 'words', 'clock'], n), templates: (n) => ({ name: n, document: plain(doc) }) };
  assert.match(lift(STUDIO, 'askName'), /maxlength="40"/);
  for (const kind of ['sections', 'templates']) {
    const address = '/api/studio/' + kind + '/YQM/one', send = (method, name) => w.call(method, address, method === 'PUT' ? Object.assign(body[kind]('x'), { name }) : { name }, 'yqm');
    const long = 'N'.repeat(40), kept = await send('PUT', long); assert.deepEqual([kept.status, kept.json.item.name], [200, long], kind);
    for (const method of ['PUT', 'PATCH']) for (const [name, said] of [['', /^Type a name$/], ['   ', /^Type a name$/], [null, /^Type a name$/], [long + 'N', /^The name is longer than 40 characters$/], ['<b>x</b>', /^The name has markup/]]) {
      const no = await send(method, name); assert.equal(no.status, 400, kind + ' ' + method + ' ' + name); assert.match(no.json.error, said);
    }
    assert.equal((await w.call('GET', '/api/studio/' + kind + '/YQM', undefined, 'yqm')).json.items.one.name, long);
  }
});

test('a template is no design: no TV plays it, not by its address either, no list has it, and it takes no place of the 60', async () => {
  const w = await world(), doc = gate('gate-one', true); doc.name = 'Night gate';
  const before = [...w.m.keys()].sort();
  assert.equal((await w.call('PUT', '/api/studio/templates/YQM/tpl-one', { name: 'Our gate', document: plain(doc) }, 'yqm')).status, 200);
  assert.deepEqual([...w.m.keys()].filter((k) => !before.includes(k)).sort(), ['studio:tpl:YQM:tpl-one', 'studio:tpls:YQM'], 'nothing of the designs, of the TVs or of the website is touched');
  for (const id of ['tpl-one', 'tpl', 'tpl:YQM:tpl-one']) assert.ok([400, 401, 404].includes((await w.call('GET', '/api/studio/live/YQM/' + id)).status), id);
  assert.equal((await w.call('GET', '/api/studio/designs/YQM/tpl-one', undefined, 'yqm')).status, 404); assert.deepEqual((await w.call('GET', '/api/studio/designs/YQM', undefined, 'yqm')).json.docs, {});
  assert.equal((await w.call('POST', '/api/studio/designs/YQM/tpl-one/publish', undefined, 'admin')).status, 404); assert.notEqual((await w.call('POST', '/api/studio/designs/YQM/tpl-one/main', { on: true }, 'admin')).status, 200);
  assert.equal((await w.call('POST', '/api/studio/templates/YQM/tpl-one/publish', undefined, 'admin')).status, 404); assert.equal((await w.call('GET', '/api/studio/templates/YQM/tpl-one')).status, 401);
  // on a TV: refused as any design that is not there
  await w.call('POST', '/api/screens/hello', { id: 'GATE44' }); w.m.set('screen:GATE44', JSON.stringify({ id: 'GATE44', name: 'TV', airport: 'YQM', board: 'gids', gate: '3', claimed: true }));
  const on = await w.call('PUT', '/api/screens/GATE44', { design: 'tpl-one' }, 'admin'); assert.ok(on.status >= 400, JSON.stringify(on.json)); assert.doesNotMatch(w.m.get('screen:GATE44') || '', /tpl-one/);
  // the copy it keeps is the design, checked, under its own name
  const kept = (await w.call('GET', '/api/studio/templates/YQM/tpl-one', undefined, 'wall')).json.document; assert.deepEqual([kept.name, marks(kept), boxes(kept)], ['Our gate', marks(doc), boxes(doc)]);
  assert.equal((await w.call('PUT', '/api/studio/templates/YQM/bad-one', { name: 'Bad', document: Object.assign(plain(doc), { family: 'x' }) }, 'yqm')).status, 400); assert.equal((await w.call('PUT', '/api/studio/templates/YQM/bad-one', { name: 'Bad' }, 'yqm')).status, 400);
  // 60 designs and then some templates; and 61 designs are refused as before
  for (let i = 0; i < 60; i++) assert.equal((await w.call('PUT', '/api/studio/designs/YQM/d-' + i, { document: Object.assign(plain(gate('d-' + i)), { name: 'D ' + i }) }, 'yqm')).status, 200);
  assert.equal((await w.call('PUT', '/api/studio/templates/YQM/tpl-two', { name: 'Another', document: plain(doc) }, 'yqm')).status, 200); assert.ok((await w.call('PUT', '/api/studio/designs/YQM/d-60', { document: plain(gate('d-60')) }, 'yqm')).status >= 400);
  assert.doesNotMatch(read('fids-current/js/studio-player.js') + read('fids-current/js/fids-core.js'), /studio\/templates|studio:tpl/, 'and no board asks for one');
});

// whoever brought it: a Manager for the airport, or an Admin for every one
for (const [who, query] of [['yqm', '&airport=YQM'], ['admin', '']]) test('a picture that only a kept section or a template has stays in the library, and that is said: one that ' + (query ? 'a Manager' : 'an Admin') + ' brought', async () => {
  const w = await world(), item = (await w.bring(who, '&category=background' + query)).json.item, doc = gate('gate-one', true); assert.equal(item.airport, query ? 'YQM' : undefined);
  put(doc, { id: 'pic', type: 'image', props: { src: item.url }, section: 's1' });
  for (const [address, body] of [['/api/studio/sections/YQM/with-pic', keepBody(doc, ['logo', 'pic'], 'With a picture')], ['/api/studio/templates/YQM/with-pic', { name: 'With a picture', document: plain(doc) }]]) {
    assert.equal((await w.call('PUT', address, body, 'yqm')).status, 200, address);
    const no = await w.call('DELETE', '/api/media-library/' + item.id, undefined, 'admin'); assert.equal(no.status, 409); assert.match(no.json.error, /template or a kept section of YQM/); assert.equal(w.lib().length, 1);
    const record = address.includes('sections') ? 'studio:sections:YQM' : 'studio:tpl:YQM:with-pic'; w.broken.add(record); assert.equal((await w.call('DELETE', '/api/media-library/' + item.id, undefined, 'admin')).status, 503, 'not known is not free'); w.broken.clear();
    assert.equal((await w.call('DELETE', address, undefined, 'yqm')).status, 200);
  }
  assert.equal((await w.call('DELETE', '/api/media-library/' + item.id, undefined, 'admin')).status, 200); assert.equal(w.lib().length, 0);
});

// ═══ A KEPT SECTION ON EACH KIND OF SCREEN ════════════════════════════════

const keptItem = (doc, ids, name, id) => Object.assign(keepBody(doc, ids, name), { id: id || 'kept', updatedAt: 1 });
function shelf(doc, items, given) { return editor(doc, Object.assign({ cloud: manager({ sections: items }), previewMoment: '', newWords: () => ({ text: HELLO }) }, given)); }

test('one click puts a kept section on, as a section, in a free place; what makes no sense there is left out and said', () => {
  const from = gate('from', true), all = keptItem(from, ['logo', 'words', 'clock', 'city', 'gate'], 'Everything');
  const types = (doc) => doc.modules.map((m) => m.type === 'flight-piece' ? m.props.shows : m.type).sort().join(' ');
  // another gate: all of it, where it stood
  const other = shelf(empty('gids', 'other-gate'), [all]); other.box.addKept('kept');
  assert.equal(types(other.doc), 'city clock gate logo text'); assert.deepEqual(Object.values(boxes(other.doc)), Object.values(boxes(from))); assert.deepEqual([plain(other.doc.sections), other.steps(), other.said, other.box.selectedModuleId], [[{ id: 's1', name: 'Everything' }], 1, [], 'section:s1']);
  assert.ok(other.doc.modules.every((m) => !['logo', 'words', 'clock', 'city', 'gate'].includes(m.id)), 'its own parts');
  // the flight list says of which flights; a belt has no gate
  const list = shelf(empty('fids', 'a-list'), [all]); list.box.addKept('kept'); assert.equal(types(list.doc), 'city clock gate logo text'); assert.ok(list.doc.modules.every((m) => !m.props.direction));
  const belt = shelf(empty('bids', 'a-belt'), [all]); belt.box.addKept('kept'); assert.equal(types(belt.doc), 'city clock logo text'); assert.deepEqual(belt.said, ['Not for this kind of screen, so left out: Gate.']); assert.ok(belt.doc.modules.every((m) => !m.props.direction));
  // and from a belt to the flight list: the arrivals
  const sacks = put(put(empty('bids', 'b'), { id: 'a', type: 'flight-piece', props: { shows: 'city' } }), { id: 'b', type: 'flight-piece', props: { shows: 'belt' }, layout: { x: 50, y: 5, w: 20, h: 20 } }), back = shelf(empty('fids', 'l'), [keptItem(sacks)]); back.box.addKept('kept');
  assert.deepEqual(back.doc.modules.map((m) => [m.props.shows, m.props.direction]), [['city', 'arrivals'], ['belt', 'arrivals']]);
  // check-in: its four things and the logos, on a row of its own; the flights make room and stay readable
  const desk = Schema.newDocument({ airport: AIR, family: 'checkin', name: 'Desk', id: 'desk' }), d = shelf(desk, [all]), count = desk.modules.length; d.box.addKept('kept');
  assert.equal(desk.modules.length, count + 3); assert.deepEqual(d.said, ['Not for this kind of screen, so left out: City, Gate.']);
  const on = desk.modules.filter((m) => m.enabled !== false); on.forEach((a, i) => on.slice(i + 1).forEach((b) => { if (a.section && b.section) return; const p = a.layout, q = b.layout; assert.ok(!(p.x < q.x + q.w - 0.01 && q.x < p.x + p.w - 0.01 && p.y < q.y + q.h - 0.01 && q.y < p.y + p.h - 0.01), a.type + ' on ' + b.type); }));
  // deleted again, the flights and the counters are as they were
  d.box.together('delete'); assert.deepEqual(Object.values(boxes(desk)), Object.values(boxes(Schema.newDocument({ airport: AIR, family: 'checkin', name: 'Desk', id: 'desk' }))));
  // the emergency screen takes words, pictures, clocks and colours
  const red = Schema.newDocument({ airport: AIR, family: 'fids', name: 'Emergency', id: 'red' }); red.modules = []; put(red, { id: 't', type: 'text' }); const r = shelf(red, [all]); r.box.addKept('kept'); assert.equal(types(red), 'clock text text'); assert.match(r.said[0], /left out: Airport logo, City, Gate\./);
  // one thing left of it stands by itself; none left, it is not offered
  const one = shelf(empty('bids', 'b1'), [keptItem(from, ['clock', 'gate'], 'Two')]); one.box.addKept('kept'); assert.deepEqual([one.doc.modules.length, 'sections' in one.doc, one.box.selectedModuleId], [1, false, one.doc.modules[0].id]);
  const gates = put(put(empty('gids', 'g'), { id: 'a', type: 'flight-piece', props: { shows: 'gate' } }), { id: 'b', type: 'flight-piece', props: { shows: 'boarding' } }), none = shelf(empty('bids', 'b2'), [keptItem(gates)]);
  assert.equal(none.box.keptOffered().length, 0); assert.equal(none.box.keptList(), ''); none.box.addKept('kept'); assert.equal(none.doc.modules.length, 0);
});

test('the words of a kept section follow the rule of the editor: a flight that this kind of screen does not offer is no words of it', () => {
  // what the editor itself offers on a kind of screen, and what stays of a section there
  const offers = (family) => [...studio(['liveList'], { documentModel: empty(family, 'o'), foldsOpen: {} }).liveList('text').matchAll(/data-live="([^"]+)"/g)].map((m) => m[1]);
  const goes = (from, to, text, more) => {
    const doc = empty(from, 'from'); put(doc, { id: 'w', type: 'text', props: { text } }); put(doc, Object.assign({ id: 'c', type: 'clock', layout: { x: 5, y: 40, w: 20, h: 12 } }, more));
    const e = shelf(empty(to, 'to'), [keptItem(doc)]); e.box.addKept('kept'); return { stays: e.doc.modules.some((m) => m.type === 'text'), said: e.said.join(), doc: e.doc, e };
  };
  const ALL = ['gids', 'fids', 'bids', 'checkin'], live = [...new Set(ALL.flatMap(offers))]; assert.ok(live.includes('{gate}') && live.includes('{arrival.belt}') && live.includes('{airport.name}'));
  for (const from of ALL) for (const to of ALL) for (const word of offers(from).concat(live.filter((w) => /airport|time}|date|weather/.test(w) && !/flight|arrival/.test(w)))) {
    const r = goes(from, to, { en: 'See ' + word + ' now' }), fits = offers(to).includes(word);
    assert.equal(r.stays, fits, from + ' to ' + to + ': ' + word); assert.equal(r.said, fits ? '' : 'Not for this kind of screen, so left out: Words about a flight.');
  }
  // typed by hand in one language of two, and by a name the lists do not have
  assert.equal(goes('gids', 'checkin', { en: 'Welcome', fr: 'Le vol {flight.flight} part' }).stays, false); assert.equal(goes('gids', 'bids', 'Gate {flight.gate}').stays, false); assert.equal(goes('gids', 'fids', 'Gate {flight.gate}').stays, true);
  // said once, beside the pieces that go too, and the other words of the section stay
  const from = gate('from', true); put(from, { id: 'w1', type: 'text', props: { text: { en: 'Flight {flight.flight} boards at gate {gate}' } }, layout: { x: 5, y: 75, w: 30, h: 8 } }); put(from, { id: 'w2', type: 'text', props: { text: { en: 'To {flight.city}' } }, layout: { x: 45, y: 75, w: 30, h: 8 } });
  const desk = shelf(Schema.newDocument({ airport: AIR, family: 'checkin', name: 'Desk', id: 'desk' }), [keptItem(from)]); desk.box.addKept('kept');
  assert.deepEqual(desk.said, ['Not for this kind of screen, so left out: City, Gate, Words about a flight.']); assert.doesNotMatch(desk.said[0], STAFF);
  assert.deepEqual(desk.doc.modules.filter((m) => m.type === 'text').map((m) => plain(m.props.text)), [HELLO]); assert.doesNotMatch(JSON.stringify(desk.doc.modules), /\{flight|\{gate/);
  // the small picture of it in the list shows what would go on, and one of such words alone is not offered
  assert.doesNotMatch(desk.box.keptList(), /boards at gate/);
  const only = put(put(empty('gids', 'g'), { id: 'a', type: 'flight-piece', props: { shows: 'gate' } }), { id: 'b', type: 'text', props: { text: { en: 'Gate {gate}' } } });
  assert.equal(shelf(empty('checkin', 'd'), [keptItem(only)]).box.keptOffered().length, 0); assert.equal(shelf(empty('gids', 'g2'), [keptItem(only)]).box.keptOffered().length, 1);
});

test('a kept section never lands on what is there while there is room, keeps its shape on a tall screen, and the server takes the screen', async () => {
  const from = gate('from', true), top = keptItem(from, ['logo', 'words', 'clock']), w = await world();
  const apart = (doc) => { const on = doc.modules; on.forEach((a, i) => on.slice(i + 1).forEach((b) => { if (a.section && a.section === b.section) return; const p = a.layout, q = b.layout; assert.ok(p.x >= q.x + q.w - 0.31 || q.x >= p.x + p.w - 0.31 || p.y >= q.y + q.h - 0.31 || q.y >= p.y + p.h - 0.31, a.id + ' on ' + b.id); })); };
  for (const [family, tall] of [['gids', false], ['fids', false], ['bids', false], ['gids', true], ['fids', true]]) {
    const doc = empty(family, 'to-' + family + tall); if (tall) Object.assign(doc.canvas, { width: 1080, height: 1920 });
    put(doc, { id: 'there', type: 'box', layout: { x: 4, y: 5, w: 60, h: 20 } });
    const e = shelf(doc, [top]); for (let i = 0; i < 3; i++) e.box.addKept('kept');
    inside(doc); apart(doc); assert.deepEqual(plain(doc.sections.map((s) => s.name)), ['Top line', 'Top line', 'Top line']);
    // the logo is as wide for its height as it was
    const logo = doc.modules.find((m) => m.type === 'logo').layout, was = from.modules[0].layout, shape = (l, c) => l.w * c.width / (l.h * c.height); assert.ok(Math.abs(shape(logo, doc.canvas) - shape(was, from.canvas)) < 0.05, family + tall);
    const saved = await w.call('PUT', '/api/studio/designs/YQM/' + doc.id, { document: Schema.normalizeDocument(plain(doc)) }, 'yqm'); assert.equal(saved.status, 200, JSON.stringify(saved.json)); assert.deepEqual(boxes(saved.json.document), boxes(Schema.normalizeDocument(plain(doc))));
  }
});

test('"Your sections" in the list Add: a picture and a name each, four in sight, the way to rename or delete for who may change', () => {
  const from = gate('from', true), items = Array.from({ length: 6 }, (x, i) => keptItem(from, ['logo', 'words'], 'Kept <' + i + '>', 'kept-' + i)), given = { easyWindow() {}, languages: null };
  const list = (cloud) => shelf(empty('gids', 'g'), items, Object.assign({ cloud }, given)).box.keptList();
  const mine = list(manager({ sections: items })); assert.match(mine, /<h4>Your sections<\/h4>/); assert.equal((mine.match(/data-kept="/g) || []).length, 6); assert.match(mine, /2 more of your sections/); assert.match(mine, /Kept &lt;0&gt;/); assert.equal((mine.match(/class="easy-cut"/g) || []).length, 6);
  assert.equal((mine.match(/data-kept-more="/g) || []).length, 6); assert.doesNotMatch(list(manager({ sections: items, canChange: false })), /data-kept-more/); assert.equal(list(manager()), ''); assert.doesNotMatch(words(mine).replace(/Kept &lt;\d&gt;/g, ''), STAFF);
  assert.match(lift(STUDIO, 'screenPanel'), /addList\(\) \+ keptList\(\)/);
});

// ═══ THE WINDOWS, AND A SCREEN MADE FROM A TEMPLATE ═══════════════════════

// a window with one field, pressed by the words of its buttons
function windows(given) {
  const seen = [], field = { value: '', addEventListener() {} };
  const w = { seen, field, open: null, press(label) { const button = w.open.buttons.find((b) => b[0] === label); assert.ok(button, label + ' in ' + w.open.buttons.map((b) => b[0])); return button[1](); } };
  w.given = Object.assign({ easyWindow(title, body, buttons) { field.value = (/id="keptName"[^>]* value="([^"]*)"/.exec(body) || [])[1] || ''; w.open = { title, body, buttons }; seen.push(title + ' ' + words(body)); }, easyClose() { w.open = null; }, easyBusy() {}, $: (sel) => sel === '#keptName' ? field : null, newId: () => 'fresh-id' }, given);
  return w;
}

test('to keep a section: a name is asked, the server answers, and the one on the screen takes that name; what went wrong is said in the window', async () => {
  const doc = gate('gate-one', true), sent = [], cloud = manager(); let answer = { status: 200 };
  doc.sections[0].name = 'Section 1';
  const w = windows({ cloud, api: async (method, address, body) => { sent.push([method, address, plain(body || null)]); return answer.status === 200 ? { status: 200, data: { item: Object.assign({ id: 'fresh-id', updatedAt: 1 }, plain(body || {})) } } : answer; } });
  const e = editor(doc, w.given, ['keptWindow']); pick(e);
  e.box.together('keep'); assert.match(w.open.title, /Keep this section/); assert.equal(w.field.value, '', 'a number is no name to find it by'); w.press('Keep it'); assert.match(w.seen.pop(), /Give it a name/); assert.equal(sent.length, 0);
  answer = { status: 409, data: { error: 'There is one with that name already. Type another name' } }; w.field.value = 'Top line'; w.press('Keep it'); await settle(); assert.match(w.seen.pop(), /There is one with that name already/); assert.equal(w.field.value, 'Top line'); assert.equal(cloud.sections.length, 0);
  answer = { status: 200 }; w.press('Keep it'); await settle(); assert.equal(w.open, null); assert.deepEqual([sent[1][0], sent[1][1], sent[1][2].modules.length, sent[1][2].family], ['PUT', '/api/studio/sections/YQM/fresh-id', 3, 'gids']); assert.deepEqual([cloud.sections.length, doc.sections[0].name], [1, 'Top line']);
  // its other name, and away with it, asked first
  e.box.keptWindow('sections', 'fresh-id'); w.press('Change its name'); w.field.value = 'First line'; w.press('Keep it'); await settle(); assert.deepEqual([sent.at(-1)[0], cloud.sections[0].name], ['PATCH', 'First line']);
  e.box.keptWindow('sections', 'fresh-id'); w.press('Delete'); assert.match(w.seen.at(-1), /Delete “First line”\? .*Screens that have it keep theirs/); assert.equal(sent.at(-1)[0], 'PATCH', 'nothing before the answer'); w.press('Delete'); await settle(); assert.deepEqual([sent.at(-1)[0], cloud.sections.length, doc.modules.length], ['DELETE', 0, 5]);
  w.seen.forEach((text) => assert.doesNotMatch(text, STAFF)); e.said.forEach((text) => assert.doesNotMatch(text, STAFF));
  // who may not is told who may, and gets no button
  for (const who of [manager({ canChange: false }), manager({ signedIn: false, canChange: false })]) { e.box.cloud = who; const panel = e.box.sectionPanel(e.box.sectionNow()); assert.doesNotMatch(panel, /data-together="keep"/); assert.match(words(panel), /Only an Admin or a Manager of YQM|Sign in to keep it/); }
});

test('a whole screen kept as a template, and a new screen made from it: named after it, its own from the first change, the template untouched', async () => {
  const doc = Object.assign(gate('gate-one', true), { name: 'Gate 3' }), w = await world(), started = [], cloud = manager();
  const api = async (method, address, body) => { const r = await w.call(method, address, body, 'yqm'); return { status: r.status, data: r.json }; };
  const ui = windows({ cloud, api, templatesRead: {}, documentModel: doc, readyForCloud: async () => true, view: 'simple', KINDS: [], yourDesigns: () => [{ name: 'Our gate' }], wordsToMaps: (d) => d, startFresh: (d) => started.push(d), showView: (v) => started.push(v), saveDraft() {}, toast() {} });
  ui.given.newId = (() => { let n = 0; return () => 'made-' + (++n); })();
  const box = studio(['keepTemplate', 'makeFrom', 'keptWindow'], ui.given);
  box.keepTemplate(); assert.equal(ui.field.value, 'Gate 3'); ui.field.value = 'Our gate'; ui.press('Keep it'); await settle(); assert.equal(ui.open, null, ui.seen.at(-1));
  assert.deepEqual(plain(cloud.templates.map((t) => [t.id, t.name, t.family])), [['made-1', 'Our gate', 'gids']]); const kept = w.m.get('studio:tpl:YQM:made-1'); assert.equal(doc.name, 'Gate 3'); assert.equal(doc.id, 'gate-one');
  box.templatesRead = {}; await box.makeFrom('made-1');
  const made = started[0]; assert.deepEqual([made.id, made.name, made.status, started[1]], ['made-2', 'Our gate 2', 'draft', 'simple']); assert.deepEqual([boxes(made), marks(made), plain(made.sections)], [boxes(doc), marks(doc), plain(doc.sections)]);
  made.modules.length = 0; await box.makeFrom('made-1'); assert.equal(started[2].modules.length, 5, 'the next one is whole'); assert.equal(w.m.get('studio:tpl:YQM:made-1'), kept); assert.deepEqual((await w.call('GET', '/api/studio/designs/YQM', undefined, 'yqm')).json.docs, {}, 'nothing is kept before it is changed');
  // it is a design like any other
  assert.equal((await w.call('PUT', '/api/studio/designs/YQM/made-3', { document: started[2] }, 'yqm')).status, 200);
  box.keptWindow('templates', 'made-1'); ui.press('Delete'); assert.match(ui.seen.at(-1), /Screens made from it stay as they are/); ui.press('Delete'); await settle(); assert.deepEqual([cloud.templates.length, w.m.has('studio:tpl:YQM:made-1')], [0, false]);
  // nothing on it: nothing to keep
  const said = [], none = studio(['keepTemplate'], Object.assign({}, ui.given, { documentModel: empty('gids'), toast: (t) => said.push(t) })); none.documentModel.canvas.background = ''; ui.open = null; none.keepTemplate(); assert.equal(ui.open, null); assert.match(said[0], /Put something on the screen first/);
});

test('the start page has "Your templates" under the ready ones, only when there are any; the bar has "Keep as a template" for who may change', () => {
  const html = read('fids-current/studio/index.html');
  assert.match(html, /class="easy-slims"[\s\S]*<section id="easyTemplates" hidden>\s*<h2>Your templates<\/h2>[\s\S]*<h2>Your designs<\/h2>/); assert.match(html, /id="easyKeep" hidden>Keep as a template</); assert.match(lift(STUDIO, 'updateSaveState'), /\$\('#easyKeep'\)\.hidden = !cloud\.canChange;/);
  assert.match(html, /id="easyChoosing" role="status" hidden><span>Click the other things, then Done<\/span>/);
  const nodes = { '#easyTemplates': { hidden: true }, '#easyTemplateCards': { innerHTML: '' } }, item = { id: 'tpl-one', name: 'Our <gate>', family: 'gids', updatedAt: 5 };
  const draw = (cloud) => { nodes['#easyTemplateCards'].innerHTML = ''; const box = studio(['renderTemplates'], { cloud, documentModel: empty('gids'), templatesRead: { 'tpl-one|5': gate('tpl-one') }, KINDS: [{ family: 'gids', label: 'Gate' }], view: 'start', boardEditor: { fill() {} }, $: (s) => nodes[s], $$: () => [], previewMoment: '', previewLanguage: 'en', readTemplates() {} }); box.renderTemplates(); return nodes['#easyTemplateCards'].innerHTML; };
  assert.equal(draw(manager()), ''); assert.equal(nodes['#easyTemplates'].hidden, true);
  const cards = draw(manager({ templates: [item] })); assert.equal(nodes['#easyTemplates'].hidden, false); assert.match(cards, /<h3>Our &lt;gate&gt;<\/h3><p class="easy-status">Gate<\/p>/); assert.match(cards, /data-from="tpl-one">Make a screen from it</); assert.match(cards, /data-template-more="tpl-one"/); assert.match(cards, /scene-thumb/);
  assert.doesNotMatch(draw(manager({ canChange: false, templates: [item] })), /data-template-more/);
  // signed out, or at another airport, nothing of it is left
  const refresh = lift(STUDIO, 'refreshCloud'); assert.match(refresh, /cloud\.sections = \[\]; cloud\.templates = \[\];/); assert.match(lift(STUDIO, 'readKept'), /iata !== documentModel\.airport\.iata \|\| !cloud\.signedIn/);
});

// Two functions of one name in the same place: the second takes the place of
// the first without a word, and a test that lifts the first one still passes.
test('no two functions of a script of the Studio, or of the server, have the same name in the same place', () => {
  const fs = require('node:fs'), path = require('node:path'), dir = path.join(__dirname, '../fids-current/js');
  const files = fs.readdirSync(dir).filter((f) => /^(studio.*|screen-hours|brain-ask)\.js$/.test(f)).map((f) => path.join(dir, f)).concat(['fids-proxy.js', 'airport-brain.js'].map((f) => path.join(__dirname, '../workers', f)));
  assert.ok(files.length > 12);
  for (const file of files) {
    const seen = new Set(), twice = [];
    for (const line of fs.readFileSync(file, 'utf8').split('\n')) { const m = /^((?:  )?)(?:export )?(?:async )?function\*? ([\w$]+)\s*\(/.exec(line); if (!m) continue; const name = m[1].length + ' ' + m[2]; if (seen.has(name)) twice.push(m[2]); seen.add(name); }
    assert.deepEqual(twice, [], path.basename(file));
  }
});

test('by hand: two things kept together are pulled, made bigger and copied; and a clock and words are added to the ready check-in screen', { timeout: 240000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const p = s.studio, boxes = (doc) => doc.modules.filter((m) => m.type === 'box').map((m) => m.layout), whole = (doc) => doc.modules.every((m) => ['x', 'y', 'w', 'h'].every((k) => Number.isFinite(m.layout[k])));
  await p.goto('/studio/?ap=YQM'); await p.start(); await p.click('#easyBlank'); await p.click('[data-purpose="fids"]'); await p.editor();
  await p.click('#easyPanel [data-easy-add="box"]'); let doc = await p.doc((d) => boxes(d).length === 1);
  await p.click('#easyPanel [data-easy="up"]'); await p.click('#easyPanel [data-easy-add="box"]'); doc = await p.doc((d) => boxes(d).length === 2);
  const ids = doc.modules.filter((m) => m.type === 'box').map((m) => m.id), on = (id) => `#studioCanvas .canvas-module[data-module-id="${id}"]`;
  await p.click('#easyPanel [data-together="start"]'); await p.click(on(ids[0])); await p.click('#easyChooseDone');
  doc = await p.doc((d) => d.modules.filter((m) => m.section).length === 2); const was = boxes(doc), apart = (l) => [l[1].x - l[0].x, l[1].y - l[0].y].map((n) => Math.round(n * 10) / 10);
  await s.sleep(500); await p.drag(on(ids[0]), 60, 40);
  doc = await p.doc((d) => boxes(d)[0].x !== was[0].x); assert.ok(whole(doc)); assert.ok(boxes(doc)[0].x > was[0].x && boxes(doc)[0].y > was[0].y); assert.deepEqual(apart(boxes(doc)), apart(was), 'both went the same way');
  const before = boxes(doc)[0].w; await p.click('#easyPanel [data-together="bigger"]'); doc = await p.doc((d) => boxes(d)[0].w !== before); assert.ok(whole(doc)); assert.ok(boxes(doc)[0].w > before);
  await p.click('#easyPanel [data-together="copy"]'); doc = await p.doc((d) => boxes(d).length === 4); assert.ok(whole(doc));
  await p.goto('/studio/?ap=YQM'); await p.start(); await p.click('[data-template="check-in"]'); await p.editor();
  const first = await p.js(`document.querySelectorAll('#studioCanvas .canvas-module').length`); assert.ok(first >= 3);
  await p.click('#easyPanel [data-easy-add="clock"]'); doc = await p.doc((d) => d.family === 'checkin' && d.modules.length === first + 1); assert.ok(whole(doc) && doc.modules.some((m) => m.type === 'clock'));
  await p.click('#easyPanel [data-easy="up"]'); await p.click('#easyPanel [data-easy-add="text"]'); doc = await p.doc((d) => d.family === 'checkin' && d.modules.length === first + 2); assert.ok(whole(doc));
  assert.deepEqual(s.errors, []);
});
