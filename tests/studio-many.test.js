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
const NAMES = ['many', 'pickToo', 'pickSeveral', 'pickAll', 'severalNow', 'severalPanel', 'severalKeys', 'marksNow', 'pasteHere', 'takeAlong', 'copiedNow', 'choicesHere', 'doHere', 'chooseToo', 'doneChoosing', 'choosingPanel', 'inFrame', 'pasteLine', 'colourAll', 'cutPicked', 'duplicateModule'];
function editor(doc, given) {
  const said = [], store = {};
  let steps = 0;
  const box = studio(NAMES, Object.assign({ documentModel: doc, previewLanguage: 'en', previewMoment: '', foldsOpen: {}, SAFE_INSET: 2, toast: (t) => { if (t) said.push(t); }, saveDraft: (t) => { steps += 1; if (t) said.push(t); }, $: () => null, $$: () => [], pointerState: { mode: null, add: [] },
    localStorage: { getItem: (k) => k in store ? store[k] : null, setItem: (k, v) => { store[k] = v; } }, document: { execCommand: () => false } }, given));
  return { box, said, store, steps: () => { const n = steps; steps = 0; return n; }, pick: (...ids) => box.pickSeveral(ids), picked: () => box.selectedModuleId === 'several:' ? plain(box.several).sort() : box.selectedModuleId };
}
const words = (markup) => markup.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
const look = (doc) => { doc.scenes.push({ id: 'evening', label: 'Evening', priority: 5, condition: { type: 'daily', start: '18:00', end: '23:00' }, overrides: {} }); return Schema.normalizeDocument(plain(doc)); };

// ═══ THE RULES ════════════════════════════════════════════════════════════

test('what is picked: a section comes as one, or its things alone when all is picked inside it; one that is left is a part as any other', () => {
  const e = editor(screen()), { box } = e;
  e.pick('a', 'b'); assert.deepEqual(e.picked(), ['a', 'b']);
  box.pickToo('words'); assert.deepEqual(e.picked(), ['a', 'b', 'logo', 'words']); box.pickToo('logo'); assert.deepEqual(e.picked(), ['a', 'b']);
  box.pickToo('a'); assert.equal(e.picked(), 'b'); box.pickToo('b'); assert.equal(e.picked(), null);
  box.selectedModuleId = 'logo'; box.pickToo('words'); assert.equal(e.picked(), 'section:s1'); box.pickToo('logo'); assert.equal(e.picked(), null, 'the whole of it goes as the whole of it came');
  // (all of a section is that section, and no longer things inside it)
  assert.equal(box.insideOne(['logo', 'words']), null); assert.equal(box.insideOne(['logo']).id, 's1'); assert.equal(box.insideOne(['logo', 'a']), null);
  // what is hidden is not among them, and neither is what fills the screen
  const doc = screen(); put(doc, { id: 'photo', type: 'city-photo', props: { keepSafe: false }, layout: { x: 0, y: 0, w: 100, h: 100 } }); doc.modules.find((m) => m.id === 'c').enabled = false;
  const f = editor(doc); f.box.pickAll(); assert.deepEqual(f.picked(), ['a', 'b', 'city', 'line', 'logo', 'words']);
  // the frame round them: the lines of each, and the handles of all
  const marks = plain(f.box.marksNow()); assert.equal(marks.chosen, true); assert.deepEqual(marks.frame, { id: 'several:', layout: { x: 4, y: 4, w: 56, h: 86.5 } });
  // more than half of a part in the frame that is drawn
  const at = (x, y, w, h) => plain(f.box.inFrame({ x, y, w, h })).sort();
  assert.deepEqual(at(5, 25, 30, 30), ['a', 'b']); assert.deepEqual(at(5, 25, 28, 30), ['a']); assert.deepEqual(at(0, 0, 15, 22), ['logo'], 'things of one section alone: these'); assert.deepEqual(at(0, 0, 25, 45), ['a', 'logo', 'words'], 'beside others, one of a section brings the rest');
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
  // (as they stand on the picture, whichever of them was made first)
  const turned = screen(); turned.modules.find((m) => m.id === 'a').layout.x = 80; const g = editor(turned); g.pick('a', 'b', 'c'); g.box.many('gaps-x'); assert.deepEqual(['b', 'c', 'a'].map((id) => box4(turned, id)[0]), [24, 56, 80]);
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
  for (let i = 0; i < 4; i++) list.box.pasteHere({ x: 99, y: 99 }); for (const m of doc.modules) assert.ok(m.layout.x + m.layout.w <= 98.01 && m.layout.y + m.layout.h <= 98.01, m.type + JSON.stringify(m.layout));
  // a tall one: as big as it was, or as big as it can be
  const tall = empty('gids', 'tall-one'); tall.canvas.width = 1080; tall.canvas.height = 1920; const t = editor(tall, shared); t.box.pasteHere(null); assert.equal(tall.modules.length, 4); for (const m of tall.modules) assert.ok(m.layout.x >= 1.99 && m.layout.x + m.layout.w <= 98.01, m.id + JSON.stringify(m.layout));
  // one alone is one alone; and nothing copied is said
  e.pick('words'); e.box.takeAlong(e.box.pickedParts()); const one = editor(empty('fids', 'list-two'), shared); one.box.pasteHere(null); assert.deepEqual([one.box.documentModel.modules.length, one.box.documentModel.sections, one.picked()], [1, undefined, one.box.documentModel.modules[0].id]);
  const none = editor(empty('fids', 'list-three')); none.box.pasteHere(null); assert.match(none.said.pop(), /Nothing is copied yet/); assert.equal(none.box.pasteLine(), '');
});

test('what was left in the browser and is no copy of ours changes nothing; the later copy counts; a full screen takes no more', () => {
  for (const odd of ['', 'x', '{}', '[]', '{"modules":[]}', '{"modules":[{"type":"box"}]}', '{"modules":[{"type":"box"}],"canvas":{"width":0,"height":0}}']) { const e = editor(screen(), { localStorage: { getItem: () => odd, setItem() {} } }); assert.equal(e.box.copiedNow(), null, odd); }
  const e = editor(screen(), { localStorage: { getItem: () => null, setItem() { throw new Error('full'); } } }); e.pick('a', 'b'); e.box.many('take'); assert.equal(e.box.copiedNow().modules.length, 2, 'without a store it is kept in the page');
  // (copied here, and then something else in another tab)
  const tab = editor(screen()); tab.pick('a', 'b'); tab.box.many('take'); const key = Object.keys(tab.store)[0], here = JSON.parse(tab.store[key]); tab.store[key] = JSON.stringify(Object.assign({}, here, { at: here.at + 1, modules: here.modules.slice(0, 1) })); assert.equal(tab.box.copiedNow().modules.length, 1);
  tab.store[key] = JSON.stringify(Object.assign({}, here, { at: here.at - 1, modules: here.modules.slice(0, 1) })); assert.equal(tab.box.copiedNow().modules.length, 2);
  const full = screen(); while (full.modules.length < 59) put(full, { id: 'box-' + full.modules.length, type: 'box' }); const f = editor(full); f.pick('a', 'b'); f.box.many('take'); f.said.length = 0; f.box.pasteHere(null); assert.match(f.said.pop(), /60 things/); f.box.many('copy'); assert.match(f.said.pop(), /60 things/); assert.equal(full.modules.length, 59); assert.equal(f.steps(), 0);
});

test('pasted where the same stands already it goes on, never a step back, and what is as wide as the screen only goes down; with no place left that is said', () => {
  const made = Templates.make(Templates.find('gate-one').screens[0], 'wide', (key) => (key ? HELLO : null)), doc = Object.assign(empty('gids', 'whole'), { modules: made.modules, scenes: made.scenes }), e = editor(doc), was = boxes(doc), parts = doc.modules.length, kind = (m) => m.type + (m.props.shows || '');
  e.box.pickAll(); e.box.many('take'); e.said.length = 0; e.box.pasteHere(null); assert.deepEqual(e.said, ['Pasted.']);
  const first = doc.modules.slice(parts); assert.ok(first.length > 8);
  for (const m of first) { const from = was[doc.modules.slice(0, parts).find((x) => kind(x) === kind(m) && x.type !== 'text').id]; assert.ok(m.layout.x >= from[0] - 0.01 && m.layout.y >= from[1] - 0.01, kind(m) + ' went back: ' + JSON.stringify([from, m.layout])); }
  // three boxes, one of them from edge to edge: each paste stands a little lower
  const three = empty('gids', 'three'); put(three, { id: 'band', type: 'box', props: { keepSafe: false }, layout: { x: 0, y: 0, w: 100, h: 16 } }); put(three, { id: 'mark', type: 'box', layout: { x: 2.5, y: 3, w: 9, h: 10 } });
  const t = editor(three); t.box.pickAll(); t.box.many('take'); for (let i = 0; i < 3; i++) t.box.pasteHere(null);
  const at = plain(three.modules.filter((m) => m.layout.w === 100).map((m) => [m.layout.x, m.layout.y])), marks = plain(three.modules.filter((m) => m.layout.w === 9).map((m) => [m.layout.x, m.layout.y]));
  assert.deepEqual(at, [[0, 0], [0, 2], [0, 4], [0, 6]]); assert.deepEqual(marks, [[2.5, 3], [2.5, 5], [2.5, 7], [2.5, 9]]);
  // as large as the screen: there is no other place
  const full = empty('gids', 'full'); put(full, { id: 'all', type: 'box', props: { keepSafe: false }, layout: { x: 0, y: 0, w: 100, h: 100 } }); const f = editor(full); f.pick('all'); f.box.takeAlong(f.box.pickedParts()); f.said.length = 0; f.box.pasteHere(null);
  assert.equal(full.modules.length, 2); assert.match(f.said.pop(), /right over the same things/);
});

test('what nobody picked stays: a section of which one thing is on the picture is not the whole section; a screen takes no more than it can keep', () => {
  const doc = screen(), e = editor(doc); doc.modules.find((m) => m.id === 'words').enabled = false;
  e.pick('logo', 'c'); e.box.many('delete'); assert.deepEqual(doc.modules.map((m) => m.id), ['words', 'a', 'b', 'city', 'line']); assert.equal(doc.modules[0].enabled, false);
  // (with two on the picture it is the whole of it, and the hidden one goes too)
  const whole = screen(), w = editor(whole); put(whole, { id: 'more', type: 'box', section: 's1', enabled: false }); w.pick('logo', 'words', 'c'); w.box.many('delete'); assert.ok(!whole.modules.some((m) => ['logo', 'words', 'more', 'c'].includes(m.id)));
  const many = empty('gids', 'many'); for (let i = 0; i < 60; i++) put(many, { id: 'box-' + i, type: 'box' }); const m = editor(many); m.box.duplicateModule(many.modules[0]); assert.equal(many.modules.length, 60); assert.match(m.said.pop(), /60 things at most/); assert.equal(m.steps(), 0);
});

test('cut: copied and taken off in one step; kept together is no choice of one look', () => {
  const doc = screen(), e = editor(doc); e.pick('a', 'b'); e.steps(); e.box.cutPicked(); assert.ok(!doc.modules.some((m) => ['a', 'b'].includes(m.id))); assert.equal(e.steps(), 1); assert.equal(e.said.pop(), 'Cut. Paste it here or on another screen.');
  e.box.pasteHere(null); assert.deepEqual(doc.modules.slice(-2).map((m) => m.props.fill), ['#d64545', '#2f8df4']);
  e.box.selectedModuleId = 'city'; e.box.cutPicked(); assert.ok(!doc.modules.some((m) => m.id === 'city')); e.box.selectedModuleId = null; const left = doc.modules.length; e.box.cutPicked(); assert.equal(doc.modules.length, left);
  // (the head of a check-in screen keeps its place, and is not cut)
  const desk = Schema.newDocument({ airport: AIR, family: 'checkin', name: 'Desk', id: 'desk' }), d = editor(desk), head = desk.modules.find((m) => m.type === 'airline-brand'); assert.ok(head); d.box.selectedModuleId = head.id; d.box.cutPicked(); assert.ok(desk.modules.includes(head)); assert.equal(d.steps(), 0); assert.equal(Object.keys(d.store).length, 0);
  const evening = look(screen()); const l = editor(evening, { selectedScene: 'evening' }); l.pick('a', 'b');
  assert.ok(!plain(l.box.choicesHere()).some((item) => item[0] === 'together')); assert.doesNotMatch(l.box.severalPanel(l.box.severalNow()), /Keep together/); l.box.cutPicked(); assert.equal(evening.modules.length, 7); assert.match(l.said.pop(), /^Hidden in “Evening” only/);
});

test('the final call is said at the foot of a gate screen when a tile of any ground lies over the Status that says it', () => {
  for (const [surface, hides] of [['glass', true], ['solid', true], [Schema.AIRLINE_COLOUR, true], ['none', false]]) {
    const doc = empty('gids', 'hidden'); put(doc, { id: 'says', type: 'flight-piece', props: { shows: 'status', size: 5 }, layout: { x: 3, y: 20, w: 20, h: 9 } }); put(doc, { id: 'over', type: 'flight-piece', props: { shows: 'city', size: 5, surface }, layout: { x: 3, y: 20, w: 27, h: 22 } });
    const noon = Date.UTC(2027, 0, 2, 16, 0), context = { family: 'gids', airport: AIR, language: 'en', languages: ['en'], direction: 'ltr', strictWords: true, nowMs: noon, flightNowMs: noon, screenShape: { width: 1920, height: 1080 }, rows: { departures: [['AC 8821', 'Toronto (YYZ)', '4', '2:00 PM', 'Final call']], arrivals: [] }, clock: { time: '1:00pm', time24: '13:00', date: '', minutes: 780 } };
    const html = Render.canvasHTML(doc, context);
    assert.match(html, /data-module-id="says"/); assert.equal(/class="cm-always/.test(html), hides, surface);
  }
});

test('the right button has the same choices, for what is picked and for none', () => {
  const e = editor(screen()), names = () => plain(e.box.choicesHere()).map((item) => item[0]);
  assert.deepEqual(names(), ['all']); e.pick('a', 'b'); assert.deepEqual(names(), ['copy', 'take', 'front', 'forward', 'back', 'behind', 'together', 'hide', 'delete']);
  e.box.doHere('take'); assert.ok(names().includes('paste')); e.box.doHere('front'); assert.equal(e.steps(), 1); e.box.doHere('delete'); assert.equal(e.box.documentModel.modules.length, 5); assert.deepEqual(names(), ['paste', 'all']);
  e.box.selectedModuleId = 'section:s1'; assert.ok(!names().includes('together')); e.box.doHere('copy'); assert.equal(e.box.documentModel.modules.length, 7);
  e.box.selectedModuleId = 'c'; e.box.doHere('hide'); assert.equal(e.box.documentModel.modules.find((m) => m.id === 'c').enabled, false);
});

// ═══ BY HAND ══════════════════════════════════════════════════════════════

const on = (id) => `#studioCanvas .canvas-module[data-module-id="${id}"]`;
const MAC = 4, CTRL = 2, SHIFT = 8;
async function at(s, template) {
  const p = s.studio;
  const go = async (words) => { await p.goto('/studio/?ap=YQM'); await p.start(); await p.click(`[data-template="${words}"]`); await p.editor(); };
  await go(template || 'gate-one');
  const mouse = (type, x, y, down, button, mods) => p.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' && !down ? 'none' : button || 'left', buttons: down ? button === 'right' ? 2 : 1 : 0, clickCount: type === 'mouseMoved' ? 0 : 1, modifiers: mods || 0 });
  // a place on the picture, in hundredths of it
  const spot = async (x, y) => { const r = await p.js(`(function(){var r=document.querySelector('#studioCanvas').getBoundingClientRect();return [r.left,r.top,r.width,r.height]})()`); return [r[0] + r[2] * x / 100, r[1] + r[3] * y / 100]; };
  const rest = (ms) => p.js('new Promise(function(go){setTimeout(go,' + Number(ms || 500) + ')})');
  const press = async (x, y, mods, button) => { await mouse('mouseMoved', x, y); await mouse('mousePressed', x, y, true, button, mods); await mouse('mouseReleased', x, y, false, button, mods); };
  const pull = async (a, b, mods) => { await mouse('mouseMoved', a[0], a[1]); await mouse('mousePressed', a[0], a[1], true, 'left', mods); for (let i = 1; i <= 6; i++) await mouse('mouseMoved', a[0] + (b[0] - a[0]) * i / 6, a[1] + (b[1] - a[1]) * i / 6, true, 'left', mods); };
  const middle = async (id) => p.js(`(function(){var r=document.querySelector('${on(id)}').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()`);
  return { p, go, mouse, spot, rest, press, pull, middle,
    command: (await p.js('navigator.platform')).indexOf('Mac') === 0 ? MAC : CTRL,
    up: () => p.js(`(function(){var u=document.querySelector('#easyPanel [data-easy="up"],#easyPanel [data-together="up"],#easyPanel [data-many="up"]');if(u)u.click()})()`),
    picked: () => p.js(`[].map.call(document.querySelectorAll('#easyPanel [data-line]'),function(n){return n.dataset.line})`),
    title: () => p.js(`document.querySelector('#easyPanel h2').textContent`),
    toast: () => p.js(`document.querySelector('#studioToast').innerText`),
    menu: () => p.js(`[].map.call(document.querySelectorAll('#easyHere [data-here]'),function(n){return n.dataset.here})`),
    // where things stand on the picture now, in hundredths
    places: () => p.js(`(function(){var out={};document.querySelectorAll('#studioCanvas .canvas-module').forEach(function(n){var c=n.style;out[n.dataset.moduleId]=[c.left,c.top,c.width,c.height].map(parseFloat)});return out})()`),
    give: (files, words) => p.js(`(async function(){var d=new DataTransfer(),c=document.createElement('canvas');c.width=640;c.height=360;c.getContext('2d').fillRect(0,0,640,360);for(var i=0;i<${Number(files)};i++){var b=await new Promise(function(go){c.toBlob(go,'image/png')});d.items.add(new File([b],'image.png',{type:'image/png'}))}if(${words ? 1 : 0})d.setData('text/plain',${words ? 'atob("' + Buffer.from(words).toString('base64') + '")' : '""'});document.body.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:d}))})()`) };
}
const near = (a, b, more) => assert.ok(Math.abs(a - b) < 0.06, `${a} and ${b} ${more || ''}`);

test('by hand: a frame drawn on the picture picks what is in it; lined up, pulled, moved with the keys and coloured together, each one step back; Shift adds and leaves out', { timeout: 240000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const { p, mouse, spot, rest, press, pull, middle, picked, places, toast, title } = await at(s), command = (await p.js('navigator.platform')).indexOf('Mac') === 0 ? MAC : CTRL;
  // from a place where only the photo lies: the photo stays where it is, and a frame is seen
  const a = await spot(59.6, 17.5), b = await spot(1, 53); await pull(a, b); assert.equal(await p.js(`document.querySelectorAll('#studioCanvas .cm-pick').length`), 1); assert.match(await p.js(`(function(n){var c=getComputedStyle(n);return c.position+' '+(parseFloat(c.borderTopWidth)>0)+' '+c.pointerEvents})(document.querySelector('#studioCanvas .cm-pick'))`), /^absolute true none$/); await mouse('mouseReleased', b[0], b[1]);
  assert.equal(await p.js(`document.querySelectorAll('#studioCanvas .cm-pick').length`), 0); assert.deepEqual((await picked()).sort(), ['gate0-city', 'gate0-flight', 'gate0-status']); assert.equal(await title(), '3 things picked');
  const was = await places(); assert.deepEqual(was['gate0-photo'], [0, 0, 100, 100]);
  await p.click('#easyPanel [data-many="right"]'); let now = await places(); for (const id of ['gate0-city', 'gate0-flight', 'gate0-status']) near(now[id][0] + now[id][2], 58.5, id);
  const words = (await p.doc((d) => d.modules.find((m) => m.id === 'gate0-city').props.align === 'right')); assert.equal(words.modules.find((m) => m.id === 'gate0-status').layout.x, was['gate0-status'][0]);
  await p.click('#easyUndo'); await p.until('back', `parseFloat(document.querySelector('${on('gate0-flight')}').style.left)===2.5`); assert.deepEqual(await places(), was); assert.equal((await picked()).length, 3, 'they stay picked');
  // pulled by one of them, all go, and as far
  await rest(); const c = await middle('gate0-status'); await pull(c, [c[0] + 30, c[1] + 24]); await mouse('mouseReleased', c[0] + 30, c[1] + 24); now = await places();
  const dx = now['gate0-status'][0] - was['gate0-status'][0], dy = now['gate0-status'][1] - was['gate0-status'][1]; assert.ok(dx > 1 && dy > 1, dx + ' ' + dy); for (const id of ['gate0-city', 'gate0-flight']) { near(now[id][0] - was[id][0], dx, id); near(now[id][1] - was[id][1], dy, id); } assert.deepEqual(now['gate0-clock'], was['gate0-clock']);
  await p.key('ArrowUp', SHIFT); const keyed = await places(); for (const id of ['gate0-city', 'gate0-flight', 'gate0-status']) near(keyed[id][1], now[id][1] - 2, id); await p.click('#easyUndo'); await rest(200); assert.deepEqual(await places(), now); await p.click('#easyUndo'); await rest(200); assert.deepEqual(await places(), was);
  // one colour for the words of all
  await p.click('#easyPanel [data-swatch="many-ink"][data-colour="#f9c20b"]'); await p.doc((d) => ['gate0-city', 'gate0-flight'].every((id) => d.modules.find((m) => m.id === id).props.color === '#f9c20b'));
  // Shift leaves one out and adds another; with one left it is a part as any other
  await rest(); let m = await middle('gate0-status'); await press(m[0], m[1], SHIFT); assert.deepEqual((await picked()).sort(), ['gate0-city', 'gate0-flight']); await rest(); m = await middle('gate0-time'); await press(m[0], m[1], SHIFT); assert.deepEqual((await picked()).sort(), ['gate0-city', 'gate0-flight', 'gate0-time']);
  // all but what fills the screen; deleted, and back with one step
  await p.key('a', command); const all = (await picked()).length, before = Object.keys(await places()).length; assert.ok(all > 10 && !(await picked()).includes('gate0-photo')); await p.key('Delete'); assert.deepEqual(Object.keys(await places()), ['gate0-photo']); assert.match(await toast(), /Undo/); await p.click('#easyUndo'); await rest(200); assert.equal(Object.keys(await places()).length, before);
  // a press on the photo picks the photo, and no frame is left behind
  await rest(); const free = await spot(59.6, 17.5); await press(free[0], free[1]); assert.equal(await title(), 'City photo'); assert.deepEqual(s.errors, []);
});

test('by hand: copied and pasted on another screen with the keys and with the right button; the airport keeps it, and a TV shows it', { timeout: 240000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const { p, go, spot, rest, press, middle, picked, menu, toast, title, give, command } = await at(s);
  // the right button: what is under it is picked, and the choices stand there
  let m = await middle('gate0-clock'); await press(m[0], m[1], 0, 'right'); assert.equal(await title(), 'Clock'); assert.ok((await menu()).includes('take') && !(await menu()).includes('paste')); await p.key('Escape'); assert.deepEqual(await menu(), []);
  await rest(); m = await middle('gate0-aircraft'); await press(m[0], m[1], SHIFT); assert.equal((await picked()).length, 2); await press(m[0], m[1], 0, 'right'); assert.equal((await picked()).length, 2, 'they stay picked'); await p.click('#easyHere [data-here="take"]'); assert.match(await toast(), /Copied\. Open the other screen/);
  const kept = JSON.parse(await p.js(`localStorage.getItem('orion_studio_copied:v1')`)); assert.deepEqual(kept.modules.map((x) => x.id).sort(), ['gate0-aircraft', 'gate0-clock']);
  // on the list of flights: the aircraft of a gate has no place there, and it is said
  await go('flight-list'); assert.match(await p.js(`document.querySelector('#easyPanel [data-easy="paste"]').textContent`), /Paste/); await p.click('#easyPanel [data-easy="paste"]'); let doc = await p.doc((d) => d.modules.some((x) => /^module/.test(x.id))); assert.equal(doc.modules.filter((x) => /^module/.test(x.id)).length, 1); assert.match(await toast(), /left out: Your aircraft\./);
  // where the right button is pressed
  await p.click('#easyUndo'); await rest(); const a = await spot(50, 60); await press(a[0], a[1], 0, 'right'); await p.click('#easyHere [data-here="paste"]'); doc = await p.doc((d) => d.modules.some((x) => /^module/.test(x.id))); const one = doc.modules.find((x) => /^module/.test(x.id)); assert.ok(Math.abs(one.layout.x + one.layout.w / 2 - 50) < 0.3 && Math.abs(one.layout.y + one.layout.h / 2 - 60) < 0.3, JSON.stringify(one.layout));
  await p.saved(); const there = (await s.design(doc.id)).document; assert.deepEqual(there.modules.find((x) => x.id === one.id).layout, one.layout);
  await p.click('#easyPutOn'); await p.click('[data-tv-code="HALL22"]'); await p.click('#easyDialog .easy-go'); await p.title('Done'); await p.click('#easyDialog button'); const tv = await s.tv('HALL22', '10:00:00'); await tv.until('the clock', `!!document.querySelector('.canvas-module[data-module-id="${one.id}"]')`);
  // the keys: the later copy counts, and what the computer holds: a picture is put on, other words are not
  await up2(p); await p.click(on(one.id)); await p.key('c', command); assert.equal(JSON.parse(await p.js(`localStorage.getItem('orion_studio_copied:v1')`)).modules.length, 1);
  await give(1); doc = await p.doc((d) => d.modules.some((x) => x.type === 'image')); assert.equal(await title(), 'Picture'); const count = doc.modules.length; await rest(); await give(0, 'some words'); assert.match(await toast(), /Add “Words” first/); await rest(300); assert.equal((await p.doc(() => true)).modules.length, count);
  // in a field for words a paste is a paste of words
  await up2(p); await p.click('#easyPanel [data-easy-add="text"]'); await p.doc((d) => d.modules.some((x) => x.type === 'text')); const full = (await p.doc(() => true)).modules.length; await p.js(`(function(){var f=document.querySelector('#easyPanel textarea'),d=new DataTransfer();d.setData('text/plain','x');f.focus();window.stopped=!f.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:d}))})()`); assert.equal(await p.js('window.stopped'), false); assert.equal((await p.doc(() => true)).modules.length, full);
  assert.deepEqual(s.errors, []);
});
async function up2(p) { await p.js(`(function(){var u=document.querySelector('#easyPanel [data-easy="up"],#easyPanel [data-together="up"],#easyPanel [data-many="up"]');if(u)u.click()})()`); }

test('by hand: a card taken apart counts as one among the things picked, and its own things line up inside it; in another look only that look changes; a check-in screen and a tall one', { timeout: 240000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const { p, go, rest, press, middle, picked, places, title, up, pull, mouse } = await at(s);
  await p.click(on('gate0-time')); await p.click('#easyPanel [data-easy="pieces"]'); await p.doc((d) => (d.sections || []).length === 1); await up(); await up(); await rest();
  let m = await middle('gate0-boarding'); await press(m[0], m[1]); await rest(); m = await middle('gate0-time__value'); await press(m[0], m[1], SHIFT); assert.deepEqual((await picked()).sort(), ['gate0-boarding', 'gate0-time__box', 'gate0-time__title', 'gate0-time__value', 'section:s1']);
  const was = await places(), ids = ['gate0-time__box', 'gate0-time__title', 'gate0-time__value']; await p.click('#easyPanel [data-many="left"]'); let now = await places(); const by = now[ids[0]][0] - was[ids[0]][0]; assert.ok(by < -10); for (const id of ids) near(now[id][0] - was[id][0], by, id); await p.click('#easyUndo'); await rest(200);
  // another look
  await up(); await p.click('.easy-under-picture [data-choice="look"][data-value="gate-cancelled"]'); await rest(); m = await middle('gate0-gate'); await press(m[0], m[1]); await rest(); m = await middle('gate0-clock'); await press(m[0], m[1], SHIFT); await p.click('#easyPanel [data-many="bottom"]');
  const doc = await p.doc((d) => !!((d.scenes.find((x) => x.id === 'gate-cancelled') || {}).overrides || {})['gate0-clock']); const clock = doc.modules.find((x) => x.id === 'gate0-clock').layout, own = doc.scenes.find((x) => x.id === 'gate-cancelled').overrides['gate0-clock'].layout; near(own.y + own.h, 16); assert.deepEqual([clock.x, clock.y, clock.w, clock.h], was['gate0-clock']);
  // the header of a check-in screen has its own place
  await go('check-in'); await p.click('#easyPanel [data-easy-add="box"]:not([data-shows])'); await p.doc((d) => d.modules.some((x) => /^module/.test(x.id))); await rest(); m = await middle('desk-airline'); await press(m[0], m[1], SHIFT); assert.equal(await title(), 'Colour box'); assert.match(await p.js(`document.querySelector('#studioToast').innerText`), /own place/);
  // a tall screen: the frame is drawn there as well
  await go('gate-one'); await p.click('#easyPanel [data-choice="shape"][data-value="tall"]'); await p.doc((d) => d.canvas.height > d.canvas.width); await rest(); const tall = await places(), box = Object.entries(tall).filter(([id]) => /boarding|-time$/.test(id)).map(([, b]) => b), left = Math.min(...box.map((b) => b[0])) - 1, top = Math.min(...box.map((b) => b[1])) - 0.6, right = Math.max(...box.map((b) => b[0] + b[2])) + 1, foot = Math.max(...box.map((b) => b[1] + b[3])) + 0.6;
  const r = await p.js(`(function(){var r=document.querySelector('#studioCanvas').getBoundingClientRect();return [r.left,r.top,r.width,r.height]})()`), to = (x, y) => [r[0] + r[2] * x / 100, r[1] + r[3] * y / 100]; await pull(to(left, top), to(right, foot)); await mouse('mouseReleased', ...to(right, foot)); assert.deepEqual((await picked()).sort(), ['gate0-boarding', 'gate0-time']);
  assert.deepEqual(s.errors, []);
});

test('by hand: Esc lets go of a frame that is drawn; the keys are for the picture after a press on it and after a slider; cut; the menu of the right button goes with its screen; what was copied is no words for passengers', { timeout: 240000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const { p, mouse, spot, rest, press, pull, middle, picked, places, toast, menu, command, up } = await at(s), frames = () => p.js(`document.querySelectorAll('#studioCanvas .cm-pick').length`), kept = () => p.js(`(JSON.parse(localStorage.getItem('orion_studio_copied:v1')||'{}').modules||[]).map(function(m){return m.id})`), editing = () => p.js(`!document.querySelector('#studioApp').hidden`);
  // nothing picked, a frame half drawn, Esc: it is gone, nothing is picked and the editor stays
  await up(); const a = await spot(59.6, 17.5), b = await spot(1, 53); await pull(a, b); assert.equal(await frames(), 1); await p.key('Escape'); assert.equal(await frames(), 0); await mouse('mouseReleased', b[0], b[1]); await rest(300);
  assert.equal(await editing(), true); assert.deepEqual(await picked(), []);
  // the same while a part is pulled: it stays where it was
  const was = await places(), c = await middle('gate0-clock'); await pull(c, [c[0] - 60, c[1] + 60]); await p.key('Escape'); await mouse('mouseReleased', c[0] - 60, c[1] + 60); await rest(300); assert.equal(await editing(), true); assert.deepEqual(await places(), was);
  // the cursor in the name of the screen, then a frame: the keys are for the picture
  await p.click('#easyName'); await pull(a, b); await mouse('mouseReleased', b[0], b[1]); await rest(300); assert.equal((await picked()).length, 3); const name = await p.value('#easyName'); await p.key('Backspace'); await rest(300);
  assert.equal(await p.value('#easyName'), name); assert.equal(Object.keys(await places()).length, Object.keys(was).length - 3); await p.click('#easyUndo'); await rest(300);
  // after a slider the keys for Copy work as before
  await up(); const sky = await spot(59.6, 17.5); await press(sky[0], sky[1]); await rest(200);
  assert.equal(await p.js(`(function(){document.querySelectorAll('#easyPanel details').forEach(function(d){d.open=true});document.querySelector('#easyPanel input[type="range"]').focus();return document.activeElement.type})()`), 'range'); await p.key('c', command); await rest(200); assert.deepEqual(await kept(), ['gate0-photo']);
  // words of the page that are marked are so no longer after a press on the picture
  await p.js(`(function(){var r=document.createRange();r.selectNodeContents(document.querySelector('.easy-under-picture'));var w=window.getSelection();w.removeAllRanges();w.addRange(r)})()`); await p.click(on('gate0-clock')); await p.key('c', command); await rest(200); assert.deepEqual(await kept(), ['gate0-clock']);
  // what was copied is a thing: in a field for words it is no text
  await p.click(on('gate0-airport')); await rest(200); const paste = async (words) => { await p.js("window.given=atob('" + Buffer.from(words).toString('base64') + "')"); return p.js(`(function(){var n=document.querySelector('#easyName'),d=new DataTransfer();n.focus();d.setData('text/plain',window.given);var e=new ClipboardEvent('paste',{clipboardData:d,bubbles:true,cancelable:true});n.dispatchEvent(e);return e.defaultPrevented})()`); };
  assert.equal(await paste('Things of a screen of the Studio'), true); assert.match(await toast(), /Click the picture first/); assert.equal(await paste('Gate four'), false);
  // cut, and one step back
  await p.click(on('gate0-clock')); await p.key('x', command); await rest(300); assert.equal((await places())['gate0-clock'], undefined); assert.deepEqual(await kept(), ['gate0-clock']); assert.match(await toast(), /^Cut\./); await p.click('#easyUndo'); await rest(300); assert.deepEqual((await places())['gate0-clock'], was['gate0-clock']);
  // the menu of the right button: a key does something else, or the screen is left
  const clock = await middle('gate0-clock'); await press(clock[0], clock[1], 0, 'right'); assert.ok((await menu()).length > 5); await p.key('ArrowDown'); await rest(200); assert.ok((await menu()).length === 0 || (await menu()).length > 5);
  await p.js(`document.activeElement.blur()`); await press(clock[0], clock[1], 0, 'right'); await p.js(`document.activeElement.blur()`); await p.key('Delete'); await rest(300); assert.deepEqual(await menu(), []); assert.equal((await places())['gate0-clock'], undefined); await p.click('#easyUndo'); await rest(300);
  await press(clock[0], clock[1], 0, 'right'); assert.ok((await menu()).length > 5); await p.js('history.back()'); await p.until('the start page', `!document.querySelector('#easyStart').hidden`); assert.deepEqual(await menu(), []);
  assert.deepEqual(s.errors, []);
});

test('the words of it are short and plain', () => {
  for (const words of ['Draw a frame round things to pick several.', 'Some lie on each other now. Undo takes it back.', 'There is no room between them. Make them smaller first.', 'Nothing is copied yet.']) assert.ok(STUDIO.includes(words), words);
  assert.doesNotMatch(read('fids-current/js/studio-render.js'), /pick several|lie on each other/, 'no words of the editor on a TV');
});
