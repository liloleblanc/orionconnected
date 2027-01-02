// ═══════════════════════════════════════════════════════════════════════════
// SEVERAL THINGS AT ONCE (v24326): Shift and a click, or a frame drawn round
// them, picks several parts of a screen. They move, grow, line up, get equal
// gaps, one size and one colour, and are copied, here or to another screen.
// js/studio.js, SEVERAL THINGS AT ONCE.
//
//   the rules    what comes along, where it goes, one step of Undo each
//   another one  what is copied stands on another screen as it can, and the
//                server takes it
//   by hand      all of it is done in a browser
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

const empty = (family, id) => Schema.newDocument({ airport: AIR, family, fromEmpty: true, name: 'New', id: id || 'new-' + family });
const put = (doc, module) => { doc.modules.push(Schema.normalizeModule(Object.assign({ layout: { x: 5, y: 5, w: 40, h: 20 }, order: doc.modules.length, enabled: true, props: {} }, module), doc.family, doc.modules.length)); return doc; };
const HELLO = Object.fromEntries(NINE.map((lang) => [lang, 'Hello ' + lang]));
// three boxes and words, of different sizes, and a top line that is kept together
function screen(more) {
  const doc = empty('gids', 'gate-one');
  put(doc, { id: 'logo', type: 'logo', section: 's1', layout: { x: 4, y: 4, w: 10, h: 16 } });
  put(doc, { id: 'words', type: 'text', section: 's1', props: { text: HELLO, size: 3 }, layout: { x: 16, y: 6, w: 30, h: 12 } });
  put(doc, { id: 'a', type: 'box', props: { fill: '#d64545' }, layout: { x: 10, y: 30, w: 10, h: 10 } });
  put(doc, { id: 'b', type: 'box', props: { fill: '#2f8df4' }, layout: { x: 24, y: 36, w: 20, h: 14 } });
  put(doc, { id: 'c', type: 'box', props: { fill: '#2f8df4' }, layout: { x: 70, y: 32, w: 12, h: 30 } });
  put(doc, { id: 'city', type: 'flight-piece', props: { shows: 'city', size: 8 }, layout: { x: 4, y: 70, w: 50, h: 14 } });
  put(doc, { id: 'line', type: 'box', props: { fill: '#ffffff' }, layout: { x: 30, y: 90, w: 30, h: 0.5 } });
  doc.sections = [{ id: 's1', name: 'Top line' }];
  return Object.assign(doc, more);
}
const box4 = (doc, id, look) => { const m = Render.effectiveModules(doc, look || 'default').find((x) => x.id === id), at = m.layout; return [at.x, at.y, at.w, at.h]; };
const boxes = (doc) => Object.fromEntries(doc.modules.map((m) => [m.id, [m.layout.x, m.layout.y, m.layout.w, m.layout.h]]));
const NAMES = ['many', 'pickToo', 'pickSeveral', 'pickAll', 'severalNow', 'severalPanel', 'severalKeys', 'marksNow', 'pasteHere', 'takeAlong', 'copiedNow', 'choicesHere', 'doHere', 'chooseToo', 'doneChoosing', 'choosingPanel', 'inFrame', 'pasteLine'];
function editor(doc, given) {
  const said = [], store = {};
  let steps = 0;
  const box = studio(NAMES, Object.assign({ documentModel: doc, previewLanguage: 'en', previewMoment: '', foldsOpen: {}, SAFE_INSET: 2, toast: (t) => { if (t) said.push(t); }, saveDraft: (t) => { steps += 1; if (t) said.push(t); }, $: () => null, $$: () => [], pointerState: { mode: null, add: [] },
    localStorage: { getItem: (k) => k in store ? store[k] : null, setItem: (k, v) => { store[k] = v; } }, document: { execCommand: () => false } }, given));
  return { box, said, store, steps: () => { const n = steps; steps = 0; return n; }, pick: (...ids) => box.pickSeveral(ids), picked: () => box.selectedModuleId === 'several:' ? plain(box.several).sort() : box.selectedModuleId };
}
const words = (markup) => markup.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
const look = (doc) => { doc.scenes.push({ id: 'evening', name: 'Evening', priority: 5, condition: { type: 'daily', start: '18:00', end: '23:00' }, overrides: {} }); return Schema.normalizeDocument(plain(doc)); };

// ═══ THE RULES ════════════════════════════════════════════════════════════

test('what is picked: a section comes as one, or its things alone when all is picked inside it; one that is left is a part as any other', () => {
  const e = editor(screen()), { box } = e;
  e.pick('a', 'b'); assert.deepEqual(e.picked(), ['a', 'b']);
  box.pickToo('words'); assert.deepEqual(e.picked(), ['a', 'b', 'logo', 'words']); box.pickToo('logo'); assert.deepEqual(e.picked(), ['a', 'b']);
  box.pickToo('a'); assert.equal(e.picked(), 'b'); box.pickToo('b'); assert.equal(e.picked(), null);
  box.selectedModuleId = 'logo'; box.pickToo('words'); assert.equal(e.picked(), 'section:s1'); box.pickToo('logo'); assert.equal(e.picked(), null, 'the whole of it goes as the whole of it came');
  // what is hidden is not among them, and neither is what fills the screen
  const doc = screen(); put(doc, { id: 'photo', type: 'city-photo', props: { keepSafe: false }, layout: { x: 0, y: 0, w: 100, h: 100 } }); doc.modules.find((m) => m.id === 'c').enabled = false;
  const f = editor(doc); f.box.pickAll(); assert.deepEqual(f.picked(), ['a', 'b', 'city', 'line', 'logo', 'words']);
  // the frame round them: the lines of each, and the handles of all
  const marks = plain(f.box.marksNow()); assert.equal(marks.chosen, true); assert.deepEqual(marks.frame, { id: 'several:', layout: { x: 4, y: 4, w: 56, h: 86.5 } });
  // more than half of a part in the frame that is drawn
  const at = (x, y, w, h) => plain(f.box.inFrame({ x, y, w, h })).sort();
  assert.deepEqual(at(5, 25, 30, 30), ['a', 'b']); assert.deepEqual(at(5, 25, 28, 30), ['a']); assert.deepEqual(at(0, 0, 15, 22), ['logo', 'words'], 'one of a section brings the rest');
  f.box.pointerState.add = ['city']; assert.deepEqual(at(5, 25, 28, 30), ['a', 'city'], 'with Shift the others stay');
  assert.equal(e.steps() + f.steps(), 0, 'to pick is no change');
  // the header of a check-in screen always stands in its own place
  const desk = editor(Schema.newDocument({ airport: AIR, family: 'checkin', name: 'Desk', id: 'desk-one' })); desk.box.pickAll();
  assert.ok(desk.box.several.length > 1); for (const type of ['airline-brand', 'counter-status']) for (const m of desk.box.documentModel.modules.filter((x) => x.type === type)) { assert.ok(!desk.box.several.includes(m.id), type); desk.box.pickToo(m.id); assert.match(desk.said.pop(), /own place/); }
});

test('without the key Shift: "Pick more", the things one after the other, Done', () => {
  const e = editor(screen()), { box } = e;
  box.choosing = { ids: ['a'], into: '', from: 'a', pick: true }; box.chooseToo('b'); box.chooseToo('logo'); assert.match(words(box.choosingPanel()), /Pick several/);
  box.doneChoosing(); assert.deepEqual([e.picked(), box.choosing, e.steps()], [['a', 'b', 'logo', 'words'], null, 0]);
  assert.equal(box.documentModel.sections.length, 1, 'nothing is kept together by it');
});

test('lined up with each other, six ways, each one step; a section as one, and its own things inside it', () => {
  const ends = { left: (b) => b[0], middle: (b) => b[0] + b[2] / 2, right: (b) => b[0] + b[2], top: (b) => b[1], centre: (b) => b[1] + b[3] / 2, bottom: (b) => b[1] + b[3] };
  const want = { left: 10, middle: 46, right: 82, top: 30, centre: 46, bottom: 62 };
  for (const way of Object.keys(ends)) {
    const doc = screen(), e = editor(doc), was = boxes(doc); e.pick('a', 'b', 'c'); e.box.many(way);
    for (const id of ['a', 'b', 'c']) { assert.ok(Math.abs(ends[way](box4(doc, id)) - want[way]) < 0.02, way + ' ' + id + ' ' + box4(doc, id)); assert.deepEqual(box4(doc, id).slice(2), was[id].slice(2)); }
    for (const id of ['logo', 'words', 'city', 'line']) assert.deepEqual(box4(doc, id), was[id]); assert.equal(e.steps(), 1);
  }
  // a whole section goes as one: its gap stays
  const doc = screen(), e = editor(doc); e.pick('logo', 'words', 'c'); e.box.many('right'); assert.deepEqual([box4(doc, 'words')[0], box4(doc, 'logo')[0], box4(doc, 'c')[0]], [52, 40, 70]);
  // and two things of one section are lined up inside it
  const own = screen(), f = editor(own); put(own, { id: 'more', type: 'clock', section: 's1', layout: { x: 60, y: 5, w: 20, h: 8 } }); f.pick('logo', 'words'); f.box.many('top'); assert.deepEqual([box4(own, 'logo'), box4(own, 'words'), box4(own, 'more')], [[4, 4, 10, 16], [16, 4, 30, 12], [60, 5, 20, 8]]);
  // one may touch the edge and another not: where both can stand
  const edge = screen(), g = editor(edge); Object.assign(edge.modules.find((m) => m.id === 'a'), { props: { fill: '#d64545', keepSafe: false }, layout: { x: 0, y: 30, w: 10, h: 10 } }); g.pick('a', 'b'); g.box.many('left'); assert.deepEqual([box4(edge, 'a')[0], box4(edge, 'b')[0]], [2, 2]);
  // on top of each other now: it is said
  const on = screen(), h = editor(on); h.pick('a', 'b'); h.box.many('left'); assert.match(h.said.pop(), /lie on each other now\. Undo/); h.box.many('left'); assert.equal(h.said.length, 0);
});

test('lined up left, middle and right the words go along in their place, where nothing is seen of that place', () => {
  const doc = screen(), e = editor(doc); put(doc, { id: 'sign', type: 'text', props: { text: HELLO, surface: 'solid' }, layout: { x: 60, y: 70, w: 20, h: 8 } }); put(doc, { id: 'ring', type: 'text', props: { text: HELLO, frame: { line: 0.5 } }, layout: { x: 60, y: 80, w: 20, h: 8 } }); put(doc, { id: 'free', type: 'text', props: { text: HELLO }, layout: { x: 60, y: 60, w: 20, h: 8 } });
  const align = (id) => doc.modules.find((m) => m.id === id).props.align;
  e.pick('city', 'sign', 'ring', 'free', 'a'); e.box.many('right'); assert.deepEqual(['city', 'sign', 'ring', 'free', 'a'].map(align), ['right', undefined, undefined, 'right', undefined]);
  e.box.many('middle'); assert.deepEqual([align('city'), align('free')], ['center', 'center']); e.box.many('left'); assert.deepEqual([align('city'), align('free')], [undefined, undefined], 'as it is without a word about it');
  e.box.many('right'); e.steps(); e.box.many('top'); assert.equal(align('city'), 'right');
});

test('equal gaps, to a tenth of a percent; none where there is no room; offered from three on', () => {
  const doc = screen(), e = editor(doc); e.pick('c', 'a', 'b'); e.box.many('gaps-x');
  const at = ['a', 'b', 'c'].map((id) => box4(doc, id)), gaps = [at[1][0] - at[0][0] - at[0][2], at[2][0] - at[1][0] - at[1][2]];
  assert.ok(Math.abs(gaps[0] - gaps[1]) < 0.1, gaps.join()); assert.deepEqual([at[0][0], at[2][0] + at[2][2]], [10, 82], 'the first and the last stay'); assert.deepEqual(at.map((b) => b[1]), [30, 36, 32]);
  const was = boxes(doc); e.said.length = 0; e.box.many('gaps-y'); assert.match(e.said[0], /no room between them/); assert.deepEqual(boxes(doc), was);
  // a section is one of them
  const all = screen(), f = editor(all); f.pick('logo', 'words', 'a', 'city'); f.box.many('gaps-y');
  const rows = [box4(all, 'logo'), box4(all, 'a'), box4(all, 'city')]; assert.ok(Math.abs((rows[1][1] - 20) - (rows[2][1] - rows[1][1] - 10)) < 0.1); assert.deepEqual(box4(all, 'words'), [16, 6, 30, 12]);
  e.pick('a', 'b'); assert.doesNotMatch(words(e.box.severalPanel(e.box.severalNow())), /Equal gaps/); f.pick('logo', 'words', 'a'); assert.doesNotMatch(words(f.box.severalPanel(f.box.severalNow())), /Equal gaps|All as wide/);
});

test('one size and one colour: as wide as the widest, a thin line stays thin, each colour only where it belongs', () => {
  const doc = screen(), e = editor(doc); e.pick('a', 'b', 'line'); e.box.many('same-w'); assert.deepEqual(['a', 'b', 'line'].map((id) => box4(doc, id)[2]), [30, 30, 30]); assert.deepEqual(box4(doc, 'a'), [2, 30, 30, 10], 'round its own middle, and on the screen');
  e.box.many('same-h'); assert.deepEqual(['a', 'b', 'line'].map((id) => box4(doc, id)[3]), [14, 14, 0.5]);
  const props = (id) => doc.modules.find((m) => m.id === id).props;
  doc.modules.find((m) => m.id === 'a').props.fillFrom = Schema.AIRLINE_COLOUR;
  e.pick('a', 'b', 'city', 'words', 'logo'); e.box.colourAll('many-ink', '#f9c20b'); assert.deepEqual(['a', 'b', 'city', 'words', 'logo'].map((id) => props(id).color), [undefined, undefined, '#f9c20b', '#f9c20b', undefined]);
  e.box.colourAll('many-fill', '#000000'); assert.deepEqual(['a', 'b', 'city', 'words', 'logo'].map((id) => props(id).fill), ['#000000', '#000000', undefined, undefined, undefined]); assert.equal(props('a').fillFrom, undefined); assert.equal(props('c').fill, '#2f8df4');
});

test('in another look only that look changes; the order and what is kept together are not asked there', () => {
  const doc = look(screen()), e = editor(doc, { selectedScene: 'evening' }), was = boxes(doc); e.pick('a', 'b', 'c');
  const panel = words(e.box.severalPanel(e.box.severalNow())); assert.match(panel, /only in “Evening”/); assert.doesNotMatch(panel, /overlap/);
  e.box.many('top'); e.box.colourAll('many-fill', '#000000'); assert.deepEqual(boxes(doc), was); assert.deepEqual(['a', 'b', 'c'].map((id) => box4(doc, id, 'evening')[1]), [30, 30, 30]); assert.equal(doc.modules.find((m) => m.id === 'a').props.fill, '#d64545');
  e.box.many('delete'); assert.equal(doc.modules.length, 7); assert.deepEqual(Render.effectiveModules(doc, 'evening').filter((m) => m.enabled !== false).map((m) => m.id), ['logo', 'words', 'city', 'line']); assert.match(e.said.pop(), /only/);
  // copies stand in that look alone
  e.pick('city', 'line'); e.box.many('copy'); assert.equal(doc.modules.length, 9); assert.deepEqual(doc.modules.slice(7).map((m) => m.enabled), [false, false]); assert.equal(Render.effectiveModules(doc, 'evening').filter((m) => m.enabled !== false).length, 6);
});

test('moved, grown, copied, hidden, deleted, put in front and kept together as one, each one step', () => {
  const key = (name, more) => Object.assign({ key: name, preventDefault() {} }, more);
  let doc = screen(), e = editor(doc), was = boxes(doc); e.pick('a', 'c');
  e.box.severalKeys(key('ArrowRight')); assert.deepEqual([box4(doc, 'a')[0], box4(doc, 'c')[0], box4(doc, 'b')[0], e.steps()], [10.5, 70.5, 24, 1]);
  for (let i = 0; i < 20; i++) e.box.severalKeys(key('ArrowRight', { shiftKey: true })); assert.deepEqual([box4(doc, 'a')[0], box4(doc, 'c')[0]], [26, 86], 'they stop at the edge as one'); assert.match(e.said.pop(), /edge/);
  e.box.many('smaller'); assert.ok(box4(doc, 'a')[2] < was.a[2] && box4(doc, 'c')[3] < was.c[3]); e.steps();
  e.box.many('front'); assert.deepEqual(doc.modules.slice().sort((x, y) => x.order - y.order).map((m) => m.id).slice(-2), ['a', 'c']); assert.equal(e.steps(), 1);
  // copied with the section that is whole among them
  e.pick('logo', 'words', 'b'); e.box.severalKeys(key('d', { metaKey: true })); assert.equal(doc.modules.length, 10); assert.equal(e.steps(), 1);
  assert.deepEqual(plain(doc.sections).map((s) => s.name), ['Top line', 'Top line 2']); assert.equal(doc.modules.filter((m) => m.section === doc.sections[1].id).length, 2); assert.equal(e.box.several.length, 3); assert.ok(e.box.several.every((id) => !['logo', 'words', 'b'].includes(id)), 'the copies are picked');
  e.box.many('hide'); assert.equal(doc.modules.filter((m) => m.enabled === false).length, 3); assert.equal(e.picked(), null); assert.equal(e.steps(), 1);
  // with what is hidden of a whole section
  doc = screen(); put(doc, { id: 'asleep', type: 'clock', section: 's1', enabled: false }); e = editor(doc); e.pick('logo', 'words', 'a'); e.box.many('left'); e.box.severalKeys(key('Delete')); assert.deepEqual(doc.modules.map((m) => m.id), ['b', 'c', 'city', 'line']); assert.equal(doc.sections, undefined); assert.match(e.said.pop(), /Deleted/); assert.equal(e.steps(), 2);
  doc = screen(); e = editor(doc); e.pick('a', 'b'); e.box.many('together'); assert.deepEqual([e.picked(), doc.sections.length, doc.modules.filter((m) => m.section === 's2').map((m) => m.id), e.steps()], ['section:s2', 2, ['a', 'b'], 1]);
});

// ═══ ANOTHER SCREEN ═══════════════════════════════════════════════════════

test('copied on a gate screen and pasted on others: as it stood, with its section, without what that screen cannot hold; and it is a design the server takes', () => {
  const gate = screen(), e = editor(gate); put(gate, { id: 'left', type: 'flight-piece', props: { shows: 'countdown' }, layout: { x: 60, y: 70, w: 30, h: 14 } }); gate.modules.find((m) => m.id === 'a').props.fillFrom = Schema.AIRLINE_COLOUR;
  e.pick('logo', 'words', 'a', 'left'); e.box.many('take'); assert.match(e.said.pop(), /Copied\. Open the other screen/); assert.equal(e.steps(), 0, 'a copy changes nothing');
  const shared = { localStorage: { getItem: (k) => e.store[k] || null, setItem() {} } };
  // a list of another tab: what was copied is there
  const list = editor(empty('fids', 'list-one'), shared); assert.match(words(list.box.pasteLine()), /Paste the 4 things you copied/); list.box.pasteHere(null);
  const doc = list.box.documentModel, kinds = doc.modules.map((m) => m.type);
  assert.deepEqual(kinds.slice(0, 3), ['logo', 'text', 'box']); assert.deepEqual(boxes(gate).logo, boxes(doc)[doc.modules[0].id]); assert.equal(doc.modules[2].props.fillFrom, undefined, 'the colour of an airline is of a gate'); assert.deepEqual(plain(doc.sections), [{ id: 's1', name: 'Top line' }]); assert.equal(list.steps(), 1);
  assert.deepEqual(plain(Schema.normalizeDocument(plain(doc)).modules), plain(doc.modules));
  // once more: a little lower; and all of it stays on the screen
  list.box.pasteHere(null); assert.deepEqual(box4(doc, doc.modules[kinds.length].id).slice(0, 2), [6, 6]); assert.equal(doc.sections[1].name, 'Top line 2');
  for (let i = 0; i < 4; i++) list.box.pasteHere({ x: 99, y: 99 }); for (const m of doc.modules) assert.ok(m.layout.x + m.layout.w <= 98.01 && m.layout.y + m.layout.h <= 98.01, m.id);
  // a tall one: as big as it was, or as big as it can be
  const tall = empty('gids', 'tall-one'); tall.canvas.width = 1080; tall.canvas.height = 1920; const t = editor(tall, shared); t.box.pasteHere(null); assert.equal(tall.modules.length, 4); for (const m of tall.modules) assert.ok(m.layout.x >= 1.99 && m.layout.x + m.layout.w <= 98.01, m.id + JSON.stringify(m.layout));
  // one alone is one alone; and nothing copied is said
  e.pick('words'); e.box.takeAlong(e.box.pickedParts()); const one = editor(empty('fids', 'list-two'), shared); one.box.pasteHere(null); assert.deepEqual([one.box.documentModel.modules.length, one.box.documentModel.sections, one.picked()], [1, undefined, one.box.documentModel.modules[0].id]);
  const none = editor(empty('fids', 'list-three')); none.box.pasteHere(null); assert.match(none.said.pop(), /Nothing is copied yet/); assert.equal(none.box.pasteLine(), '');
});

test('what was left in the browser and is no copy of ours changes nothing; the later copy counts; a full screen takes no more', () => {
  for (const odd of ['', 'x', '{}', '[]', '{"modules":[]}', '{"modules":[{"type":"box"}]}', '{"modules":[{"type":"box"}],"canvas":{"width":0,"height":0}}']) { const e = editor(screen(), { localStorage: { getItem: () => odd, setItem() {} } }); assert.equal(e.box.copiedNow(), null, odd); }
  const e = editor(screen(), { localStorage: { getItem: () => null, setItem() { throw new Error('full'); } } }); e.pick('a', 'b'); e.box.many('take'); assert.equal(e.box.copiedNow().modules.length, 2, 'without a store it is kept in the page');
  const full = screen(); while (full.modules.length < 59) put(full, { id: 'box-' + full.modules.length, type: 'box' }); const f = editor(full); f.pick('a', 'b'); f.box.many('take'); f.said.length = 0; f.box.pasteHere(null); assert.match(f.said.pop(), /60 things/); f.box.many('copy'); assert.match(f.said.pop(), /60 things/); assert.equal(full.modules.length, 59); assert.equal(f.steps(), 0);
});

test('the right button has the same choices, for what is picked and for none', () => {
  const e = editor(screen()), names = () => e.box.choicesHere().map((item) => item[0]);
  assert.deepEqual(names(), ['all']); e.pick('a', 'b'); assert.deepEqual(names(), ['copy', 'take', 'front', 'forward', 'back', 'behind', 'together', 'hide', 'delete']);
  e.box.doHere('take'); assert.ok(names().includes('paste')); e.box.doHere('front'); assert.equal(e.steps(), 1); e.box.doHere('delete'); assert.equal(e.box.documentModel.modules.length, 5); assert.deepEqual(names(), ['paste', 'all']);
  e.box.selectedModuleId = 'section:s1'; assert.ok(!names().includes('together')); e.box.doHere('copy'); assert.equal(e.box.documentModel.modules.length, 7);
  e.box.selectedModuleId = 'c'; e.box.doHere('hide'); assert.equal(e.box.documentModel.modules.find((m) => m.id === 'c').enabled, false);
});
