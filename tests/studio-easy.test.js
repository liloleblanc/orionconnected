// ═══════════════════════════════════════════════════════════════════════════
// v24278 — THE STUDIO, THE EASY WAY. Somebody who never saw the page makes a
// check-in screen and has it on a TV without reading anything but buttons:
//
//   the start page   "Pick a template" (v24310, studio-templates.test.js),
//                    smaller the four boards the airport has, and every
//                    design there is, the ones only in this browser included
//   the editor       one bar, the picture, one panel with plain words: the
//                    whole Studio, with what its second editor once had
//   Put it on a TV   one window, one question at a time; published once, so a
//                    TV that did not take it is asked again without publishing
//                    again; every failure says what to do and keeps the work
//   Esc              closes what is on top, then goes one page back
//   the words        the languages the screen shows, and no others, before a
//                    TV: a ready message fills all nine, typed ones are filled
//                    in by a person
//   nothing lost     a name, a typed word, a change of somebody who may only
//                    look; what was not saved says why
//
// The functions run here as they stand in studio.js, with the real schema,
// renderer, word store and shared names. Nothing leaves this process.
// ═══════════════════════════════════════════════════════════════════════════
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const STUDIO = read('fids-current', 'js', 'studio.js');
const HTML = read('fids-current', 'studio', 'index.html');
const CSS = read('fids-current', 'css', 'studio.css');
const BOARD_EDITOR = read('fids-current', 'js', 'studio-board.js');
const CORE = read('fids-current', 'js', 'fids-core.js');
const SETTINGS = read('settings-site', 'public', 'settings.js');
const Strings = require('../fids-current/js/board-strings.js');
const Schema = require('../fids-current/js/studio-schema.js');
const Render = require('../fids-current/js/studio-render.js');
const Boards = require('../fids-current/js/studio-board.js');
const Apart = require('../fids-current/js/studio-apart.js');
const Hours = require('../fids-current/js/screen-hours.js');
const NINE = ['en', 'fr', 'es', 'de', 'it', 'pt', 'ja', 'zh', 'ar'];
const plain = (value) => JSON.parse(JSON.stringify(value));

// shared-names.js writes its tables on window
const SHARED = (() => { const win = {}; vm.runInNewContext(read('fids-current', 'js', 'shared-names.js'), { window: win, globalThis: win, self: win }); return win; })();

// a function of a source as it stands, by name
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
// a constant of studio.js, whole
function constant(name) {
  const m = new RegExp('\\n  const ' + name + ' = [\\s\\S]*?;\\n').exec(STUDIO);
  assert.ok(m, 'studio.js has ' + name);
  return m[0];
}
// What a function of studio.js calls is lifted with it, unless the test hands it
// something of its own; so are the tables and the plain starting values it reads.
const FUNCTIONS = new Set([...STUDIO.matchAll(/\n  (?:async )?function ([A-Za-z$]+)\(/g)].map((m) => m[1]));
const TABLES = new Set([...STUDIO.matchAll(/\n  const ([A-Z][A-Z_0-9]+) = /g)].map((m) => m[1]));
const STARTS = Object.fromEntries([...STUDIO.matchAll(/\n  let ([a-zA-Z]+) = ([^;\n]+);/g)].map((m) => [m[1], m[2]]));
function withHelpers(names, constants, box) {
  const run = names.slice(), tables = (constants || []).slice();
  const read = (code) => {
    for (const m of code.replace(/(^|\s)\/\/[^\n]*/g, '').matchAll(/(?<![.\w$])([A-Za-z$][\w$]*)/g)) {
      const word = m[1];
      if (word in box) continue;
      if (FUNCTIONS.has(word) && !run.includes(word)) { run.push(word); read(lift(STUDIO, word)); }
      else if (TABLES.has(word) && !tables.includes(word)) { tables.push(word); read(constant(word)); }
      else if (Object.prototype.hasOwnProperty.call(STARTS, word)) { try { box[word] = vm.runInNewContext('(' + STARTS[word] + ')', {}); } catch (e) { /* a start made with the page */ } }
    }
  };
  run.slice().forEach((name) => read(lift(STUDIO, name)));
  tables.sort((a, b) => STUDIO.indexOf('\n  const ' + a + ' = ') - STUDIO.indexOf('\n  const ' + b + ' = '));
  return { run, tables };
}
// functions of studio.js, run together over what they read
function studio(names, constants, given) {
  const box = Object.assign({ NINE, Schema, Render, Boards, Apart, $$: () => [], Hours, JSON, Promise, URLSearchParams, setTimeout, clearTimeout, setInterval() { return 1; }, console,
    // a design on a real board has an editor of its own (studio-board-editor.test.js); nothing here is one
    typedHere: '', boardEditor: null, freshOne: null, selectedScene: 'default', onHistory() {}, onBoard: () => Boards.isBoard(box.documentModel), untouched: () => false, keepFresh() {}, nothingIn: () => false, dropUnchanged() {}, tvsBehind: () => [], siteBehind: () => false, onWebsite: () => false, siteKnown: () => Promise.resolve(), sendWaitingSave: () => Promise.resolve(true), keepCopy() {} }, given);
  const all = withHelpers(names, constants, box);
  vm.createContext(box);
  vm.runInContext(all.tables.map(constant).join('').replace(/\n  const /g, '\n  var ') + all.run.map((n) => lift(STUDIO, n)).join('\n'), box);
  return box;
}
const nine = (word) => Object.fromEntries(NINE.map((l) => [l, word + ' ' + l]));
const AIR = { id: 'yqm', iata: 'YQM', name: 'Greater Moncton' };
const soon = () => new Promise((r) => setTimeout(r, 5));

// The page the windows are drawn on, as far as studio.js reaches for it: the
// window itself, the buttons and fields of what is drawn in it, and one node
// for every other id. A click on a button that waits does nothing, as in a
// browser; Esc closes the window unless its cancel listener says no.
function page() {
  const node = (tag, attrs, text) => {
    const n = { tag, attrs: attrs || {}, textContent: text || '', value: (attrs || {}).value || (tag === 'textarea' ? text : '') || '', disabled: !!attrs && 'disabled' in attrs, hidden: false, dataset: {}, heard: {}, classes: {},
      classList: { toggle(name, on) { n.classes[name] = !!on; } }, focus() { box.focused = n; }, setAttribute(k, v) { n.attrs[k] = v; }, getAttribute: (k) => (k in n.attrs ? n.attrs[k] : null),
      addEventListener(type, f) { (n.heard[type] = n.heard[type] || []).push(f); },
      send(type, event) { const e = Object.assign({ target: n, prevented: false, preventDefault() { e.prevented = true; } }, event); (n.heard[type] || []).forEach((f) => f.call(n, e)); return e; },
      click() { if (!n.disabled) n.send('click'); }, type(text) { n.value = text; n.send('input'); } };
    for (const [k, v] of Object.entries(n.attrs)) if (k.startsWith('data-')) n.dataset[k.slice(5).replace(/-(.)/g, (m, c) => c.toUpperCase())] = v;
    return n;
  };
  const ids = {}, drawn = [];
  const body = node('div'); let html = '';
  Object.defineProperty(body, 'innerHTML', { get: () => html, set(v) {
    html = v; drawn.length = 0;
    for (const m of v.matchAll(/<(h2|button|input|textarea|select|form|a|(?:p|div)(?=[^>]*\sid="))\b([^>]*)>([^<]*)/g)) {
      drawn.push(node(m[1], Object.fromEntries([...m[2].matchAll(/([\w-]+)(?:="([^"]*)")?/g)].map((a) => [a[1], a[2] || ''])), m[3]));
    }
  } });
  const dialog = node('dialog');
  Object.assign(dialog, { open: false, showModal() { dialog.open = true; }, close() { if (!dialog.open) return; dialog.open = false; dialog.send('close'); } });
  const fits = (n, one) => {
    const not = /:not\(\[([\w-]+)\]\)/.exec(one);
    if (not && not[1] in n.attrs) return false;
    const rest = one.replace(/:not\([^)]*\)/, '');
    const tag = /^[a-z][a-z0-9]*/.exec(rest);
    return (!tag || tag[0] === n.tag) && [...rest.matchAll(/#([\w-]+)/g)].every((m) => n.attrs.id === m[1]) && [...rest.matchAll(/\.([\w-]+)/g)].every((m) => (n.attrs.class || '').split(' ').includes(m[1])) &&
      [...rest.matchAll(/\[([\w-]+)(?:="([^"]*)")?\]/g)].every((m) => m[1] in n.attrs && (m[2] === undefined || n.attrs[m[1]] === m[2]));
  };
  const all = (q) => { const wanted = q.split(',').map((one) => one.trim().split(/\s+/).pop()); return drawn.filter((n) => wanted.some((one) => fits(n, one))); };
  const box = {
    $(q) { if (q === '#easyDialog') return dialog; if (q === '#easyDialogBody') return body; const found = all(q)[0]; if (found || !/^#[\w-]+$/.test(q)) return found || null; return ids[q] || (/^#(easy|studio)[A-Z]/.test(q) ? (ids[q] = node('div', { id: q.slice(1) })) : null); },
    $$: all, dialog, focused: null,
    title: () => (dialog.open && drawn.length ? drawn[0].textContent : ''),
    says: () => html.replace(/<[^>]*>/g, ' ').replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim(),
    button: (label) => { const n = drawn.find((x) => x.tag === 'button' && x.textContent === label); assert.ok(n, 'a button ' + label + ' in: ' + box.says()); return n; },
    has: (label) => drawn.some((x) => x.tag === 'button' && x.textContent === label),
    esc() { if (dialog.open && !dialog.send('cancel').prevented) dialog.close(); }
  };
  return box;
}
// what the TV step, its windows and its way back are made of, with a server
// that answers as told and a store that counts what is kept
const TV_STEP = ['tvSend', 'behindLine', 'sendWords', 'easyWindow', 'easyClose', 'easyBusy', 'errorLine', 'plainRefusal', 'tvNext', 'tvWords', 'tvWhich', 'tvAdd', 'newTvProblem', 'putItOn', 'publishOnce', 'publishedNow', 'notPublished', 'tvDone', 'offDone', 'askOff', 'offWhich', 'tvsWith', 'screensHere',
  'putNormalBack', 'normalLine', 'normalWords', 'tvLine', 'showsNow', 'loadScreensList', 'wordHome', 'wordFields', 'languageNames', 'wordsLine', 'languagesLeft', 'wordIn', 'mainLanguage', 'languageOf', 'missingWords', 'keepSoon', 'keepNow', 'playAddress', 'lookAddress', 'wireEasyWay', 'signInWindow', 'showHere', 'typedInWindow',
  'neverChosen', 'tvAsk', 'tvBack', 'inDesign', 'airlineNow', 'setAirline', 'sayAllAirlines', 'allAirlinesSaid', 'airlineOptions', 'airlinesOf', 'airlineKey', 'noFlightsLine', 'airlineChoices', 'countersOf', 'counterRange', 'commitProp', 'overrideTargetScene', 'overrideEntry',
  'siteKept', 'onWebsite', 'siteName', 'siteCan', 'siteAddress', 'siteSet', 'putOnSite', 'answerEnded', 'siteDone', 'askSiteOff', 'siteOffDone', 'siteKnown', 'siteBehind', 'changedSince', 'copyOf', 'keepCopy', 'asDrawn', 'wordsToMaps'];
const store = (kept) => ({ getItem: (k) => (k in kept ? kept[k] : null), setItem(k, v) { kept[k] = String(v); }, removeItem(k) { delete kept[k]; } });
function tvStep(doc, screens, given) {
  const p = page(), sent = [], saves = [];
  const box = studio(TV_STEP, ['publishedAs', 'BOARD_WORDS', 'SHOWS', 'COUNTERS_MOST', 'MAIN_CODES', 'ALL_AIRLINES_KEY', 'SITE_OLDER', 'SITE_UPDATE', 'copiesKept'], Object.assign({
    selectedScene: 'default', localStorage: store({}),
    $: p.$, $$: p.$$, escapeHTML: Render.escapeHTML, documentModel: doc, airportContext: AIR, Sign: { token: 't' }, view: 'simple', selectedModuleId: null, keepTimer: null, hushed: false, window: { addEventListener() {} }, document: { addEventListener() {} },
    tv: { asks: null, asked: 0, words: null, at: 0, code: '', change: null, added: '', error: '' }, cloud: { loaded: true, signedIn: true, canChange: true, docs: {}, refused: {}, error: '', screens: null },
    isReady: () => false, moduleById: (id) => doc.modules.find((m) => m.id === id), documentSnapshot: () => JSON.stringify(doc), readPublished: () => ({}), refreshCloud: () => Promise.resolve(),
    saveDraft() { clearTimeout(box.keepTimer); box.keepTimer = null; saves.push(JSON.stringify(doc)); },
    renderCanvas() { box.drew = true; }, renderEasyPanel() {}, renderStart() { box.restarted = true; }, closeMenu() {}, goStart() {}, undo() {}, redo() {}, openLivePreview() {}, putOnTv() {}, accountClick() {}, leaveStudio() {}, signInDialog() { box.asked = true; },
    cloudPublish() { sent.push('publish'); box.cloud.docs[doc.id] = { id: doc.id, name: doc.name, family: doc.family, updatedAt: 1, published: { version: 1 } }; return soon().then(() => true); },
    // a server as fids-proxy.js: the line as it was sent, and the one from before while a design of another kind plays
    api(method, url, body) {
      if (method === 'GET') return Promise.resolve({ status: 200, data: { screens } });
      sent.push([method + ' ' + url, plain(body)]);
      const code = url.split('/').pop(), was = screens[code] || {};
      const before = body.design && was.board !== body.board ? (was.before || { board: was.board, gate: was.gate, belt: was.belt, choices: was.choices }) : null;
      const line = before ? Object.assign({}, body, { before }) : Object.assign({}, was.before || was, body, { before: undefined });
      if (!line.design) delete line.design;
      screens[code] = line;
      return soon().then(() => ({ status: 200, data: { screen: plain(line) } }));
    }
  }, given));
  box.wireEasyWay();
  return Object.assign(p, { box, sent, saves });
}
const design = (family, name, id) => Schema.newDocument({ airport: AIR, family, name, id });

// ═══ THE START PAGE ═══════════════════════════════════════════════════════

test('the page opens on "Pick a template", then the four boards, an empty screen and the designs', () => {
  assert.match(HTML, /<div class="easy-start" id="easyStart">/);
  assert.match(HTML, /<h1 id="easyStartTitle"[^>]*>Pick a template<\/h1>/);
  assert.ok(HTML.indexOf('id="easyReady"') < HTML.indexOf('id="easyKinds"'), 'the templates stand over the boards there are');
  // which of the two a card is, in a few words; the airport by its code once the page knows it
  assert.match(HTML, /<h2 id="easyToday">Or change a board the airport has now<\/h2>\s*<div class="easy-kinds" id="easyKinds">/);
  assert.match(lift(STUDIO, 'renderStart'), /\$\('#easyToday'\)\.textContent = 'Or change a board ' \+ /);
  assert.match(HTML, /<div class="studio-app" id="studioApp" hidden>/, 'the editor waits');
  assert.ok(HTML.indexOf('id="easyKinds"') < HTML.indexOf('id="easyDesigns"'), 'the kinds, then the designs');
  assert.match(HTML, /id="easyEmergency"[\s\S]*id="easyBlank"/, 'the empty screen is still a start');
  const box = studio([], ['KINDS'], {});
  assert.deepEqual(plain(box.KINDS), [{ family: 'fids', label: 'Flight list' }, { family: 'gids', label: 'Gate' }, { family: 'bids', label: 'Baggage belt' }, { family: 'checkin', label: 'Check-in' }]);
  assert.match(lift(STUDIO, 'renderStart'), /pictureOf\(startDocument\(kind\.family, false, kind\.label\)\)/, 'each card shows what it makes');
  const { startDocument } = studio(['startDocument'], [], { airportContext: AIR });
  for (const family of ['fids', 'gids', 'bids']) {
    const made = startDocument(family, false, 'A');
    assert.deepEqual([made.base, plain(made.changes), made.modules.length], ['board', { v: 1 }, 0], family + ' starts as the board the airport has');
    assert.deepEqual([startDocument(family, true, 'A').base, startDocument(family, true, 'A').modules.length], [undefined, 0], 'the empty screen is empty');
  }
  assert.ok(startDocument('checkin', false, 'A').modules.length > 2 && !startDocument('checkin', false, 'A').base, 'check-in is the screen the Studio draws');
  assert.match(lift(STUDIO, 'pictureOf'), /Render\.canvasHTML\(doc, renderContext\(/);
  assert.match(lift(STUDIO, 'pictureOf'), /finally \{ documentModel = open; previewMoment = moment; \}/, 'drawing one never changes the design that is open, nor the moment that is looked at');
  assert.match(CSS, /\.easy-start \.scene-thumb\{text-align:start\}/, 'a button centres its words, a TV does not');
  assert.match(lift(STUDIO, 'openAtFirst'), /showView\('start'\)/);
  assert.match(lift(STUDIO, 'openAtFirst'), /params\.get\('design'\) \|\| params\.get\('doc'\)/, 'unless the address names a design');
});

test('every id the easy way reaches for is on the page, once', () => {
  const ids = new Set([...STUDIO.matchAll(/\$\('#((?:easy|studio)[A-Za-z]+)/g)].map((m) => m[1]));
  // drawn by the script itself, inside its windows and panels
  const drawn = new Set([...STUDIO.matchAll(/id="([A-Za-z]+)"|\.id = '([A-Za-z]+)'/g)].map((m) => m[1] || m[2]));
  let seen = 0;
  for (const id of ids) {
    if (drawn.has(id)) continue;
    assert.equal(HTML.split('id="' + id + '"').length, 2, id);
    if (/^easy/.test(id)) seen++;
  }
  assert.ok(seen > 15, 'the easy way is wired: ' + seen);
});

test('every design is listed: the ones of this browser and the ones the airport keeps, the newest copy of each', () => {
  const local = [Object.assign(design('checkin', 'Left side', 'a'), { updatedAt: '2026-12-01T10:00:00.000Z' }), Object.assign(design('gids', 'Old name', 'b'), { updatedAt: '2026-12-01T10:00:00.000Z' })];
  const box = studio(['yourDesigns', 'copyHereIsNewest'], [], {
    documentModel: local[0], loadDocuments: () => local, syncedTimes: () => ({ b: 5 }),
    cloud: { docs: { b: { name: 'New name', family: 'gids', updatedAt: Date.parse('2026-12-10T10:00:00Z') }, c: { name: 'Hall', family: 'fids', updatedAt: 1 } } }
  });
  const list = plain(box.yourDesigns().map((d) => [d.id, d.name, !!d.local]));
  assert.deepEqual(list, [['b', 'New name', false], ['a', 'Left side', true], ['c', 'Hall', false]]);
});

test('a screen put back as it was made leaves the list and the airport; one with a name of its own, a change, or a version for a TV stays', async () => {
  const made = { hall: design('checkin', 'Check-in', 'hall'), gate: Boards.newDocument(Schema, { airport: AIR, family: 'gids', name: 'Gate' }) };
  made.gate.id = 'gate';
  for (const id of ['hall', 'gate']) {
    const was = JSON.stringify(Object.assign({}, made[id], { updatedAt: '' }));
    const run = async (change, saved, given) => {
      const doc = plain(made[id]), gone = [];
      let byItself;
      change(doc);
      const box = studio(['rememberMade', 'madeAs', 'nothingIn', 'dropUnchanged', 'yourDesigns', 'copyHereIsNewest'], ['MADE_KEY'], Object.assign({ Sign: { token: 't' }, airportContext: AIR, view: 'start', dropping: false, cloudTimer: 1, clearTimeout() {}, localStorage: store({}), anyWindowOpen: () => false, renderStart() {},
        documentModel: doc, loadDocuments: () => (gone.length ? [] : [doc]), syncedTimes: () => (saved ? { [id]: 5 } : {}), removeDesign: (x, alone) => { gone.push(x); byItself = alone; return Promise.resolve(''); },
        cloud: { loaded: true, signedIn: true, canChange: true, docs: saved ? { [id]: Object.assign({ name: doc.name, family: doc.family, updatedAt: 5, published: null }, saved) } : {} } }, given));
      box.rememberMade(id, was);
      const list = box.yourDesigns().length;
      box.dropUnchanged(); await soon();
      if (gone.length) assert.equal(byItself, true, 'the server is told that nobody asked for it');
      return [list, gone.join(), box.cloudTimer];
    };
    const left = [0, id, null];
    assert.deepEqual(await run(() => {}), left, id + ': in this browser only');
    assert.deepEqual(await run((doc) => { doc.airport.timezone = 'America/Halifax'; doc.updatedAt = 'later'; }, {}), left, 'kept at the airport, which writes its time zone in');
    assert.deepEqual(await run((doc) => { doc.name = 'Our gate'; }, {}), [1, '', 1], 'a name somebody gave');
    assert.deepEqual(await run((doc) => { if (doc.base) doc.changes.map = false; else doc.canvas.background = '#123456'; }, {}), [1, '', 1], 'a change');
    assert.deepEqual(await run(() => {}, { published: { version: 1 } }), [1, '', 1], 'it was put on a TV');
    assert.deepEqual(await run(() => {}, { updatedAt: 9 }), [1, '', 1], 'changed on another computer since');
    assert.deepEqual(await run(() => {}, {}, { Sign: { token: 't' }, cloud: { loaded: false, docs: {} } }), [1, '', 1], 'before the airport has answered nothing goes');
    assert.deepEqual(await run(() => {}, {}, { anyWindowOpen: () => true }), [0, '', 1], 'not while a window is open: it may be about this one');
    assert.deepEqual(await run(() => {}, {}, { cloud: { loaded: true, signedIn: true, canChange: true, saving: 1, docs: { [id]: { name: made[id].name, family: made[id].family, updatedAt: 5, published: null } } } }), [0, '', 1], 'not while a save of it is on its way');
  }
  assert.match(lift(STUDIO, 'keepFresh'), /rememberMade\(documentModel\.id, freshOne\.was\)/);
});

test('"Which TV?" goes on about the design it was opened for: one put back as it was is cleared away only when the window closes', async () => {
  const doc = design('checkin', 'Desk', 'a'), gone = [];
  const step = tvStep(doc, TVS(), { view: 'start' });
  step.box.dropUnchanged = () => gone.push([step.title(), step.saves.length]);
  step.box.tvNext();
  assert.notEqual(step.title(), '');
  step.esc();
  assert.deepEqual(gone, [['', 0]], 'looked at once, after the window has closed');
  const inside = tvStep(doc, TVS(), { view: 'simple' }); inside.box.dropUnchanged = () => assert.fail('only from the start page');
  inside.box.tvNext(); inside.esc();
  // and what was typed in the window is kept before it is looked at
  const typed = tvStep(worded(), TVS(), { view: 'start' }); typed.box.dropUnchanged = () => gone.push(['typed', typed.saves.length]);
  typed.box.tvNext(); typed.$('#easyDialogBody [data-nine="fr"]').type('Passeport en main'); typed.esc();
  assert.deepEqual(gone[1], ['typed', 1]);
});

test('a design changed since it was put on a TV: the TV shows the earlier version, and one button sends the change', async () => {
  const then = design('checkin', 'Check-in', 'hall'), calls = [];
  const changed = plain(then); changed.canvas.background = '#123456';
  const renamed = plain(then); renamed.name = 'Hall, left'; renamed.updatedAt = 'later';
  const run = async (now, saved, screens, given) => {
    const box = studio(['tvsBehind', 'changedSince', 'copyOf', 'keepCopy', 'asDrawn', 'tvsWith', 'screensHere', 'behindLine', 'sendWords', 'wordsToMaps', 'wordsToMap', 'wordProps'].filter((n) => new RegExp('function ' + n + '\\(').test(STUDIO)), ['copiesKept'], Object.assign({ airportContext: AIR, view: 'start', drawn: 0, renderStart() { box.drawn += 1; },
      cloud: { canChange: true, docs: { hall: Object.assign({ id: 'hall', published: { version: 3, publishedAt: 100 }, updatedAt: 200 }, saved) }, screens },
      api: (method, address) => { calls.push(address); return Promise.resolve({ status: 200, data: /live/.test(address) ? { version: 3, document: Object.assign(plain(then), { status: 'published' }) } : { document: plain(now) } }); } }, given));
    calls.length = 0;
    const first = box.tvsBehind('hall').length; await soon();
    return [first, [...box.tvsBehind('hall')].map((s) => s.name), calls.length, box];
  };
  const one = [{ code: 'A', name: 'Gate 4', airport: 'YQM', design: 'hall' }], two = one.concat({ code: 'B', name: 'Hall', airport: 'YQM', design: 'hall' });
  const [first, behind, asked, box] = await run(changed, {}, one);
  assert.deepEqual([first, behind, asked, box.drawn], [0, ['Gate 4'], 2, 2], 'nothing is said before the two copies are read, each once');
  assert.deepEqual([box.behindLine(one), box.sendWords(one)], ['The TV still shows the earlier version.', 'Send the change to Gate 4']);
  assert.deepEqual([box.behindLine(two), box.sendWords(two)], ['The TVs still show the earlier version.', 'Send the change to the TVs']);
  // a save without a change, a change taken back, a new name: the TV is right
  assert.deepEqual((await run(renamed, {}, one)).slice(1, 3), [[], 2]);
  assert.deepEqual((await run(changed, { updatedAt: 100 }, one)).slice(1, 3), [[], 0], 'as it was put there: nothing is asked');
  assert.deepEqual((await run(changed, {}, [])).slice(1, 3), [[], 0], 'on no TV');
  assert.deepEqual((await run(changed, { published: null }, one)).slice(1, 3), [[], 0]);
  assert.deepEqual((await run(changed, {}, one, { cloud: { canChange: false, docs: {}, screens: null } }))[1], []);
  // a copy that could not be read is asked for again, after a pause
  let answers = 503, time = 1000; const asks = [];
  const late = studio(['tvsBehind', 'changedSince', 'copyOf', 'keepCopy', 'asDrawn', 'tvsWith', 'screensHere', 'wordsToMaps', 'wordsToMap', 'wordProps'].filter((n) => new RegExp('function ' + n + '\\(').test(STUDIO)), ['copiesKept'], { airportContext: AIR, view: 'start', renderStart() {}, Date: { now: () => time }, COPY_AGAIN_MS: 30000,
    cloud: { canChange: true, docs: { hall: { id: 'hall', published: { version: 3, publishedAt: 100 }, updatedAt: 200 } }, screens: one },
    api: (method, address) => { asks.push(address); return Promise.resolve(answers === 503 ? { status: 503, data: {} } : { status: 200, data: /live/.test(address) ? { version: 3, document: plain(then) } : { document: plain(changed) } }); } });
  late.tvsBehind('hall'); await soon(); late.tvsBehind('hall'); await soon();
  assert.equal(asks.length, 2, 'not at every drawing of the page');
  answers = 200; time += 30001;
  late.tvsBehind('hall'); await soon();
  assert.deepEqual([asks.length, late.tvsBehind('hall').length], [4, 1]);
  // a save and a publish tell this browser what the server keeps, so it does not ask
  box.keepCopy('designs', 'hall', 300, plain(then)); box.cloud.docs.hall.updatedAt = 300; calls.length = 0;
  assert.deepEqual([box.tvsBehind('hall').length, calls.length], [0, 0]);
});

test('a design says where it is in one plain line', () => {
  const { designStatus } = studio(['designStatus'], [], {});
  const tvs = [{ name: 'Gate 4', design: 'a' }, { name: 'Hall', design: 'a' }, { name: 'Bar', design: 'a' }, { name: 'Gate 1', design: 'b' }];
  assert.equal(designStatus('b', {}, tvs), 'On TV: Gate 1');
  assert.equal(designStatus('a', {}, tvs), 'On TV: Gate 4, Hall and 1 more');
  assert.equal(designStatus('c', {}, tvs), 'Saved, not on a TV');
  assert.equal(designStatus('c', {}, null), 'Saved', 'the list of TVs was not read: nothing is claimed of them');
  assert.equal(designStatus('d', undefined, tvs), 'Only on this computer');
  // v24283 — on the website, with a tag that says so: every TV with no design of its own shows it
  const site = studio(['designStatus'], [], { onWebsite: (id) => id === 'c' || id === 'b' });
  assert.equal(site.designStatus('c', {}, tvs), 'Saved'); assert.equal(site.designStatus('b', {}, tvs), 'On TV: Gate 1'); assert.equal(site.designStatus('e', {}, tvs), 'Saved, not on a TV');
});

test('a new screen has a name nothing else has', () => {
  const { freshName } = studio(['freshName'], [], {});
  assert.equal(freshName('Check-in', []), 'Check-in');
  assert.equal(freshName('Check-in', ['check-in ', 'Check-in 2']), 'Check-in 3');
});

test('a visit keeps nothing, and a draft an older Studio left joins the list', () => {
  assert.match(STUDIO, /addEventListener\('beforeunload', function \(\) \{ if \(view !== 'start'\) saveDraft\(\); else keepNow\(\); \}\)/);
  const run = (draft, docs) => {
    const calls = [];
    const box = studio(['openAtFirst'], [], {
      location: { search: '' }, airportContext: AIR, documentModel: { id: 'left' }, askedFor: '', loadDocuments: () => docs,
      localStorage: { getItem: () => draft }, persistDraft: () => calls.push('kept'), showView: (v) => calls.push(v), openDesign: (id) => calls.push('open ' + id), nameAddress() {}
    });
    box.openAtFirst();
    return calls;
  };
  assert.deepEqual(run(null, []), ['start']);
  assert.deepEqual(run('{}', []), ['kept', 'start']);
  assert.deepEqual(run('{}', [{ id: 'left' }]), ['start']);
});

test('signed in, what is only in this browser is saved for the airport with no question; what the airport deleted is not brought back', async () => {
  const saved = [];
  const docs = [design('fids', 'One', 'one'), design('bids', 'Two', 'two'), design('gids', 'Gone', 'gone'), design('gids', 'There', 'there')];
  const given = (canChange) => ({
    cloud: { canChange, docs: { there: {} }, error: '' }, documentModel: docs[1], view: 'simple', loadDocuments: () => docs, syncedTimes: () => ({ gone: 7 }),
    wordsToMaps: (d) => d, cloudSave: (d) => { saved.push(d.id); return Promise.resolve(true); }, updateSaveState() {}, renderStart() {}
  });
  assert.equal(await studio(['saveLocalQuietly'], [], given(true)).saveLocalQuietly(), 2);
  assert.deepEqual(saved, ['two', 'one'], 'the open one first');
  assert.equal(await studio(['saveLocalQuietly'], [], given(false)).saveLocalQuietly(), 0, 'somebody who only looks saves nothing');
  assert.match(lift(STUDIO, 'refreshCloud'), /settleOpenDocument\(\)\.then\(saveLocalQuietly\)/, 'and nobody waits for it');
});

test('a change still waiting to be sent is sent before another design opens', () => {
  assert.match(lift(STUDIO, 'adoptDocument'), /sendWaitingSave\(\);\s+documentModel = /);
  const sent = [];
  const box = studio(['sendWaitingSave'], [], { cloudTimer: 9, clearTimeout() {}, documentModel: { id: 'was' }, cloudSave: (d) => { sent.push(d.id); return Promise.resolve(true); } });
  box.sendWaitingSave(); box.sendWaitingSave();
  assert.deepEqual(sent, ['was'], 'once, and only when one was waiting');
});

test('Delete asks first, says what the TVs do, and takes the design off the airport', async () => {
  assert.match(lift(STUDIO, 'openMenu'), /askDelete\(id\)/);
  assert.match(lift(STUDIO, 'askDelete'), /'Keep it'/);
  assert.match(lift(STUDIO, 'askDelete'), /shows it now and goes back to ' \+ normalWords\(screen\)/, 'what each TV will show, by name');
  assert.match(lift(STUDIO, 'askDelete'), /'The design is gone for good\.<\/p>'/, 'what is gone is the design, not what the TV shows');
  const calls = [];
  let kept = [{ id: 'x' }, { id: 'y' }];
  const box = studio(['removeDesign', 'plainRefusal'], [], {
    airportContext: AIR, cloud: { docs: { x: {} }, refused: {}, screens: [{ design: 'x', board: 'checkin', gate: '', before: { board: 'gids', gate: '4', belt: '', choices: null } }] }, createdHere: {}, documentModel: { id: 'y' }, answer: { status: 200, data: {} },
    api(method, url) { calls.push(method + ' ' + url); return Promise.resolve(box.answer); },
    loadDocuments: () => kept, writeDocuments: (list) => { kept = list; }, readPublished: () => ({})
  });
  box.answer = { status: 500, data: { error: 'the store did not answer' } };
  assert.match(await box.removeDesign('x'), /^It was not deleted: the store did not answer\. Try again\.$/);
  assert.equal(kept.length, 2, 'refused: the copy here stays');
  box.answer = { status: 200, data: {} };
  assert.equal(await box.removeDesign('x'), '');
  assert.deepEqual(calls, ['DELETE /api/studio/designs/YQM/x', 'DELETE /api/studio/designs/YQM/x']);
  assert.deepEqual(kept, [{ id: 'y' }]);
  assert.deepEqual(plain(box.cloud.screens[0]), { design: '', board: 'gids', gate: '4', belt: '', choices: null, before: null }, 'the list says what the server did');
  // the Studio clears one away by itself: only the one it knows
  const theirs = { id: 'y', name: 'Hall, winter', updatedAt: 9, published: { version: 1 } };
  Object.assign(box, { view: 'start', drawn: 0, renderStart() { box.drawn += 1; }, answer: { status: 409, data: { error: 'The design has changed since', doc: theirs } } });
  box.cloud.docs.y = { id: 'y', updatedAt: 5, published: null }; calls.length = 0;
  assert.notEqual(await box.removeDesign('y', true), '');
  assert.deepEqual(calls, ['DELETE /api/studio/designs/YQM/y?as=5']);
  assert.deepEqual([plain(box.cloud.docs.y), kept, box.drawn], [theirs, [{ id: 'y' }], 1], 'a colleague changed it: it stays, as theirs');
});

// ═══ ESC AND THE WAY BACK ═════════════════════════════════════════════════

test('the way back goes where the Studio was opened from, and only to places of this list', () => {
  const { backAddress } = studio(['backAddress'], ['SETTINGS_PAGE'], {});
  assert.equal(backAddress('', 'YQM'), '../fids?ap=YQM');
  assert.equal(backAddress('?ap=YQM&from=fids', 'YQM'), '../fids?ap=YQM');
  assert.equal(backAddress('?from=gids&gate=4', 'YQM'), '../gids?ap=YQM&gate=4');
  assert.equal(backAddress('?from=gids&gate=c77', 'YUL'), '../gids?ap=YUL&gate=C77');
  assert.equal(backAddress('?from=gids&gate=%22%3E', 'YQM'), '../gids?ap=YQM', 'a gate that is none is left out');
  assert.equal(backAddress('?from=bids&gate=4', 'YQM'), '../bids?ap=YQM');
  assert.equal(backAddress('?from=settings', 'YQM'), 'https://settings.orionconnected.com/?ap=YQM');
  assert.equal(backAddress('?from=https://elsewhere.example', 'YQM'), '../fids?ap=YQM');
});

test('Esc closes what is on top, one thing at a time, then goes one page back', () => {
  const calls = [];
  const state = { overlay: true, menu: true };
  const box = studio(['stepBack'], [], {
    $: (q) => q === '.studio-preview-overlay' ? (state.overlay ? { closePreview() { state.overlay = false; calls.push('preview'); } } : null) : { hidden: true },
    closeMenu() { if (!state.menu) return false; state.menu = false; calls.push('menu'); return true; },
    leaveStudio: () => calls.push('leave'), goStart() { box.view = 'start'; calls.push('start'); },
    view: 'simple', selectedModuleId: 'm', renderCanvas() {}, renderEasyPanel() { calls.push('let go'); }, pointerState: { mode: null }
  });
  for (let i = 0; i < 5; i++) box.stepBack();
  assert.deepEqual(calls, ['preview', 'menu', 'let go', 'start', 'leave']);
  assert.match(HTML, /id="easyHome">← All screens</);
  assert.match(lift(STUDIO, 'wireEasyWay'), /\$\('#easyHome'\)\.addEventListener\('click', goStart\);/, 'the buttons do what Esc does');
  assert.match(lift(STUDIO, 'goStart'), /saveDraft\(\);\s+dropUnchanged\(\);\s+showView\('start'\);/, 'the work is kept, and what is none is not');
});

test('Esc: a window nobody typed in closes at the first; typed in, it says so first; a field of the page is only left', () => {
  const run = (target, open, typed) => {
    const calls = [], lines = [];
    const foot = { parentNode: { insertBefore: (line) => lines.push(line.textContent) } };
    const window = { open: !!open, dataset: {}, querySelector: (q) => (q === '[data-esc]' ? null : foot) };
    const box = studio(['onEscape', 'isField', 'typedInWindow'], [], { $: (q, at) => at ? at.querySelector(q) : q === '#easyDialog' ? window : { open: false }, stepBack: () => calls.push('back'),
      document: { createElement: () => ({ dataset: {}, setAttribute() {}, scrollIntoView() {} }) } });
    const event = { key: 'Escape', target: Object.assign({ blur: () => calls.push('blur'), closest: () => null }, target), preventDefault: () => calls.push('kept') };
    if (typed) box.typedInWindow(event);
    box.onEscape(event);
    return { calls, lines, again() { calls.length = 0; box.onEscape(event); return calls; } };
  };
  const field = { tagName: 'INPUT', type: 'text' };
  assert.deepEqual(run(field, true).calls, [], 'the cursor is in its field, nothing is typed: the browser closes the window');
  assert.deepEqual(run({ tagName: 'SELECT' }, true).calls, []);
  const typed = run(field, true, true);
  assert.deepEqual([typed.calls, typed.lines], [['kept', 'blur'], ['This is not kept yet. Press Esc again to close.']]);
  assert.deepEqual(typed.again(), [], 'the second one closes it');
  assert.deepEqual(run({ tagName: 'BUTTON' }, true, true).calls, ['kept'], 'also with the cursor on a button');
  assert.deepEqual(run(Object.assign({ }, field, { closest: () => ({}) }), true, true).calls, [], 'words in the languages are kept as they are typed');
  assert.deepEqual(run({ tagName: 'TEXTAREA' }, false).calls, ['kept', 'blur']);
  assert.deepEqual(run({ tagName: 'BODY' }, true).calls, [], 'the browser closes its window');
  assert.deepEqual(run({ tagName: 'BUTTON' }, false).calls, ['kept', 'back']);
  assert.match(STUDIO, /document\.addEventListener\('keydown', onEscape\);/);
  assert.doesNotMatch(lift(STUDIO, 'openLivePreview'), /addEventListener\('keydown'/, 'one place hears Esc');
});

// ═══ THE SIMPLE VIEW ══════════════════════════════════════════════════════

const panelBox = (doc) => studio(
  ['renderEasyPanel', 'partControls', 'wordControl', 'languageLine', 'wordsLine', 'languageNames', 'languagesLeft', 'wordIn', 'logoControl', 'swatches', 'choiceRow', 'sizeNow', 'nearestSize', 'countersOf', 'counterRange', 'counterControls', 'airlineOptions', 'airlinesOf', 'airlineKey', 'noFlightsLine', 'airlineChoices', 'airlineNow', 'mainLanguage', 'languageOf', 'hiddenParts'],
  ['PLAIN_NAMES', 'WORD_LABELS', 'PART_LABELS', 'COLOURS', 'SIZES', 'WORD_SIZES', 'BOX_SIZES', 'COUNTERS_MOST', 'MAIN_CODES'],
  { documentModel: doc, escapeHTML: Render.escapeHTML, previewLanguage: 'en', window: Object.assign({ BoardStrings: Strings }, SHARED), cloud: {}, $: () => null }
);

test('the simple panel speaks plainly: no pixels, percentages, tokens or Studio words', () => {
  for (const family of ['fids', 'gids', 'bids', 'checkin', 'baggage']) {
    const doc = design(family, 'A', 'a');
    doc.modules.push(...['text', 'box', 'image', 'clock'].map((type, i) => Schema.normalizeModule({ type, order: 50 + i, props: {}, layout: { x: 1, y: 1, w: 30, h: 20 } }, family, 50 + i)));
    const box = panelBox(doc);
    for (const module of doc.modules) {
      const seen = box.partControls(module).replace(/<option[\s\S]*?<\/option>/g, '').replace(/<[^>]*>/g, ' ');
      assert.ok(box.PLAIN_NAMES[module.type], module.type + ' has a plain name');
      assert.doesNotMatch(seen + box.PLAIN_NAMES[module.type], /\bpx\b|%|\{|\btoken|\bmodule|\bcanvas|\blayer|\bschema|\bpublish|coming soon/i, family + ' ' + module.type);
    }
  }
  assert.match(CSS, /\.studio-workspace\{[^}]*grid-template-columns:minmax\(0,1fr\) 320px/);
  assert.match(lift(STUDIO, 'screenPanel'), /Click anything on the picture to change it\./);
  for (const word of ['Words', 'Picture', 'Clock', 'Colour box']) assert.ok(lift(STUDIO, 'addList').includes("'" + word + "'"), word);
  assert.match(lift(STUDIO, 'screenPanel'), /<h3>Add<\/h3>' \+ pasteLine\(\) \+ addList\(\)/);
  assert.match(lift(STUDIO, 'screenPanel'), /<h3>Background<\/h3>/);
});

// v24287 — they can be hidden as every other part can: their room goes to the rest
test('the counters and the band of the airline are parts like any other (v24330): copied, put in front, hidden; deleted, they can be shown again', () => {
  const doc = design('checkin', 'A', 'a');
  const foot = (type) => {
    const panel = { dataset: {}, contains: () => false, innerHTML: '' };
    const box = panelBox(doc);
    Object.assign(box, { view: 'simple', document: {}, $: () => panel, selectedModule: () => doc.modules.find((m) => m.type === type), moduleDefinition: () => ({ label: '' }), bindEasyPanel() {} });
    box.renderEasyPanel(true);
    return [...panel.innerHTML.matchAll(/data-easy="(copy|hide|delete|front|behind)"/g)].map((m) => m[1]);
  };
  for (const type of ['airline-brand', 'counter-status']) {
    assert.deepEqual(foot(type), ['front', 'behind', 'copy', 'hide', 'delete'], type);
    const kept = doc.modules;
    doc.modules = kept.filter((m) => m.type !== type);
    assert.ok(plain(panelBox(doc).hiddenParts()).some((part) => part.type === type), 'deleted, it can be shown again');
    doc.modules = kept;
  }
  assert.deepEqual(foot('flight-assignment'), ['front', 'behind', 'copy', 'hide', 'delete']);
});

test('"Example flights" stands under the picture only where there are flights on it', () => {
  const { showsFlights } = studio(['showsFlights'], ['FLIGHT_PARTS'], {});
  for (const family of ['fids', 'gids', 'bids', 'checkin', 'baggage']) assert.equal(showsFlights(design(family, 'A', 'a').modules), true, family);
  const doc = design('checkin', 'A', 'a');
  doc.modules.find((m) => m.type === 'flight-assignment').enabled = false;
  assert.equal(showsFlights(doc.modules), false);
  assert.equal(showsFlights([]), false, 'an empty screen');
  assert.equal(showsFlights([{ type: 'text', props: { text: { en: 'Welcome' } } }]), false);
  assert.equal(showsFlights([{ type: 'text', props: { text: { en: 'To {flight.destination}' } } }]), true);
  assert.match(lift(STUDIO, 'renderCanvas'), /\$\('\.easy-example'\)\.hidden = !onBoard\(\) && !showsFlights\(/);
  assert.match(HTML, /<p class="easy-example">Example flights\./);
});


test('counters: from, to, the ones that are closed, in the names the TVs read; 1 to 99 and 12 at most', () => {
  const { counterRange, countersOf } = studio(['counterRange', 'countersOf'], ['COUNTERS_MOST'], {});
  assert.deepEqual(plain(counterRange(5, 8)), { from: 5, to: 8, cut: false });
  assert.deepEqual(plain(counterRange('', '')), { from: 1, to: 1, cut: false });
  assert.deepEqual(plain(counterRange(1, 40)), { from: 1, to: 12, cut: true });
  assert.deepEqual(plain(counterRange(98, 200)), { from: 98, to: 99, cut: false });
  assert.deepEqual(plain(counterRange(9, 3)), { from: 9, to: 9, cut: false });
  assert.deepEqual(plain(countersOf({ counters: 6 })), { from: 1, to: 6, cut: false }, 'a design from before counts from 1');
  assert.deepEqual(plain(countersOf({ counters: 6, counterFrom: 20, counterTo: 22 })), { from: 20, to: 22, cut: false });
  const bind = lift(STUDIO, 'bindCounters');
  for (const name of ['counterFrom', 'counterTo', 'closedCounters']) assert.ok(bind.includes("commitProp(module, '" + name + "'"), name);
  const doc = design('checkin', 'A', 'a');
  const part = doc.modules.find((m) => m.type === 'counter-status');
  part.props = { counterFrom: 5, counterTo: 8, closedCounters: [7] };
  const html = panelBox(doc).partControls(part);
  assert.equal((html.match(/data-counter="/g) || []).length, 4);
  assert.match(html, /data-counter="7" aria-pressed="true"><b>7<\/b><small>Closed</);
  assert.match(html, /data-counter="6" aria-pressed="false"><b>6<\/b><small>Open</);
});

test('airlines: every passenger airline of the boards by name, and All airlines; the Studio asks no flight list for them', () => {
  const { airlineChoices } = studio(['airlineChoices'], ['MAIN_CODES'], {});
  const choices = plain(airlineChoices(SHARED.FIDS_SHARED_AIRLINE, SHARED.FIDS_SHARED_OFF_BOARD)), codes = choices.map((a) => a.code);
  assert.ok(codes.length > 150 && ['AC', 'PD', 'WS'].every((code) => codes.includes(code)));
  assert.ok(!codes.includes('5X') && !codes.some((code) => SHARED.FIDS_SHARED_OFF_BOARD.includes(code)), 'cargo stays out');
  assert.ok(choices.every((a) => a.name && /^[A-Z0-9]{2}$/.test(a.code)));
  assert.deepEqual(choices.map((a) => a.name), choices.map((a) => a.name).sort((a, b) => a.localeCompare(b, 'en')));
  // and no way to the live ones is left: they are on a TV
  assert.doesNotMatch(STUDIO, /ensurePilotRouter|adbFetch/);
  const doc = design('checkin', 'A', 'a');
  const box = studio(['setAirline', 'airlineNow', 'sayAllAirlines', 'allAirlinesSaid', 'commitProp', 'overrideTargetScene', 'overrideEntry'], ['ALL_AIRLINES_KEY'], { documentModel: doc, selectedScene: 'default', localStorage: store({}) });
  box.setAirline('PD');
  assert.deepEqual(doc.modules.filter((m) => m.props.airline).map((m) => m.type).sort(), ['airline-brand', 'flight-assignment'], 'the name and the flights are of one airline');
  assert.equal(box.airlineNow(), 'PD');
  box.setAirline('');
  assert.equal(doc.modules.filter((m) => 'airline' in m.props).length, 0, 'All airlines writes nothing');
  assert.match(panelBox(doc).partControls(doc.modules.find((m) => m.type === 'airline-brand')), /<option value="">All airlines<\/option>/);
});

test('a list of arrivals is called Arrivals, in nine languages; a title somebody typed stays', () => {
  const run = (title, value) => {
    const doc = design('fids', 'A', 'a');
    const bar = doc.modules.find((m) => m.type === 'airport-header'), table = doc.modules.find((m) => m.type === 'flight-table');
    if (title) bar.props.title = title; else delete bar.props.title;
    const box = studio(['setDirection', 'readyWords', 'readyList', 'isReady'], ['READY_MESSAGES', 'CITY_IN_FRENCH'], {
      documentModel: doc, airportContext: AIR, window: { BoardStrings: Strings, FIDS_SHARED_CITY: SHARED.FIDS_SHARED_CITY }, commitProp: (m, k, v) => { m.props[k] = v; }
    });
    box.setDirection(table, value);
    return plain({ title: bar.props.title || '', direction: table.props.direction });
  };
  const arrivals = run('', 'arrivals');
  assert.equal(arrivals.direction, 'arrivals');
  assert.deepEqual(NINE.filter((l) => arrivals.title[l]), NINE);
  assert.equal(arrivals.title.fr, 'Arrivées');
  assert.deepEqual(run(arrivals.title, 'departures'), { title: '', direction: 'departures' });
  assert.deepEqual(run(nine('Hello'), 'arrivals').title, nine('Hello'));
});

test('Small, Medium, Large: words take a type size and room for it, a picture keeps its shape; all stay on the screen', () => {
  const { sizedLayout } = studio(['sizedLayout'], ['WORD_SIZES', 'BOX_SIZES'], {});
  const picture = sizedLayout('image', { x: 30, y: 30, w: 20, h: 10 }, 'large', 16 / 9);
  assert.equal(Math.round(picture.w / picture.h * 100), 200);
  assert.ok(picture.w > 20 && Math.abs(picture.x + picture.w / 2 - 40) < 0.01, 'bigger, round the same middle');
  const tall = sizedLayout('image', { x: 30, y: 5, w: 10, h: 80 }, 'large', 16 / 9);
  assert.ok(tall.h <= 90);
  const words = ['small', 'medium', 'large'].map((s) => sizedLayout('text', { x: 10, y: 10, w: 20, h: 5 }, s, 16 / 9));
  assert.ok(words[0].h < words[1].h && words[1].h < words[2].h);
});

test('something new lands beside the words that are there, not on them', () => {
  const { freePlace } = studio(['freePlace'], [], {});
  for (const family of ['fids', 'gids', 'bids', 'checkin']) {
    const modules = design(family, 'A', 'a').modules;
    const w = 24, h = 12, at = freePlace(modules, w, h);
    assert.ok(at.x >= 0 && at.y >= 0 && at.x + w <= 100 && at.y + h <= 100, family);
  }
  const gate = design('gids', 'A', 'a').modules.filter((m) => m.enabled !== false);
  const at = freePlace(gate, 38, 14), panel = gate.find((m) => m.type === 'gate-flight').layout;
  const middle = [panel.y + panel.h / 4, panel.y + panel.h * 3 / 4];
  assert.ok(at.y + 14 <= middle[0] + 0.01 || at.y >= middle[1] - 0.01 || at.x >= panel.x + panel.w, 'not over the flight number');
  const { x, y } = freePlace([{ layout: { x: 0, y: 0, w: 100, h: 50 } }], 20, 20);
  assert.ok(y >= 50 && x >= 0, 'the empty half');
});

// the Add buttons, Copy, Hide, Show and Delete on a check-in screen, as they are in studio.js
const ROOM_NAMES = ['arrangeScreen', 'showAgain', 'easyAdd', 'newWords', 'readyWords', 'topOrder', 'freePlace', 'sizedLayout', 'clampLayout', 'removeModule', 'duplicateModule', 'moduleById', 'overrideTargetScene', 'moduleKeepsSafe', 'moduleDefinition',
  'checkinRoom', 'checkinClose', 'roomGivers', 'onPicture', 'boxesMeet', 'tidyBox', 'moveAll', 'makesRoom'];
function desk(given) {
  const doc = design('checkin', 'A', 'a'), said = [];
  const box = studio(ROOM_NAMES, ['ROOM', 'GIVES', 'WAS', 'NO_ROOM', 'WORD_SIZES', 'BOX_SIZES', 'CITY_IN_FRENCH'], Object.assign({ documentModel: doc, airportContext: AIR, window: { BoardStrings: Strings }, selectedScene: 'default', selectedModuleId: null, view: 'simple', SAFE_INSET: 4,
    selectModule(id) { box.selectedModuleId = id; }, renderCanvas() {}, renderEasyPanel() {}, saveDraft() {}, toast: (m) => said.push(m), openAssetPicker: (then) => then('/logos/a.png') }, given));
  return { box, doc, said, part: (type) => doc.modules.filter((m) => m.type === type && m.enabled !== false), last: () => doc.modules[doc.modules.length - 1], places: () => doc.modules.filter((m) => m.enabled !== false).map((m) => [m.type, m.layout.x, m.layout.y, m.layout.w, m.layout.h].join(' ')) };
}
const onEachOther = (doc) => {
  const on = doc.modules.filter((m) => m.enabled !== false), bad = [];
  on.forEach((a, i) => on.slice(i + 1).forEach((b) => { const p = a.layout, q = b.layout; if (p.x < q.x + q.w - 0.01 && q.x < p.x + p.w - 0.01 && p.y < q.y + q.h - 0.01 && q.y < p.y + p.h - 0.01) bad.push(a.type + ' on ' + b.type); }));
  on.forEach((m) => { if (m.layout.x < 0 || m.layout.y < 0 || m.layout.x + m.layout.w > 100 || m.layout.y + m.layout.h > 100) bad.push(m.type + ' off the screen'); });
  return bad;
};
test('what is added to a check-in screen gets a place of its own: never over the flights or the counters, until it is full, and that is said', () => {
  for (const order of [['text', 'clock', 'text', 'image'], ['image', 'text', 'box', 'clock'], ['clock', 'clock', 'clock'], ['box', 'image', 'image']]) {
    const d = desk(); const before = d.places();
    let added = 0;
    for (const type of [...order, 'text', 'text', 'text', 'text']) {
      const was = d.places(); d.box.easyAdd(type);
      assert.deepEqual(onEachOther(d.doc), [], order.join() + ', then ' + type);
      if (d.said.length) { assert.deepEqual(d.places(), was, 'nothing moves for what does not come'); break; }
      added++;
      assert.equal(d.last().id, d.box.selectedModuleId, 'it is picked');
      assert.ok(d.part('flight-assignment')[0].layout.h >= 24 && d.part('counter-status')[0].layout.h >= 18, 'the flights and the counters stay readable');
    }
    // (a picture takes a taller row, and leaves room for one thing beside it)
    assert.ok(added >= (order.includes('image') ? 2 : 4), order.join() + ': ' + added + ' fit');
    assert.deepEqual(d.said, ['There is no room left on this screen. Delete or hide a part first.']);
    // deleted again, in any order: the screen it was
    const ids = d.doc.modules.slice(before.length).map((m) => m.id);
    for (const id of order.length % 2 ? ids : ids.slice().reverse()) { d.box.removeModule(d.box.moduleById(id)); assert.deepEqual(onEachOther(d.doc), []); }
    const back = d.places(); assert.equal(back.length, before.length);
    assert.deepEqual(back, before, order.join() + ': as it was');
  }
});
test('words on a check-in screen are one more message, two things share a row, and a copy gets its own place', () => {
  const d = desk(); d.box.easyAdd('text');
  const first = d.last();
  assert.equal(first.type, 'passenger-message'); assert.equal(first.props.title.en, 'Welcome'); assert.equal(first.props.title.fr, 'Bienvenue');
  assert.deepEqual(plain(first.layout), { x: 2, y: 76, w: 96, h: 12 }, 'a row under the counters');
  d.box.easyAdd('clock');
  assert.deepEqual([plain(first.layout), plain(d.last().layout)], [{ x: 2, y: 76, w: 47.5, h: 12 }, { x: 50.5, y: 76, w: 47.5, h: 12 }], 'beside each other');
  assert.equal(d.last().props.size, undefined, 'a clock is as big as its place');
  d.box.duplicateModule(first);
  assert.deepEqual(onEachOther(d.doc), []); assert.equal(d.last().props.title.en, 'Welcome');
  // nothing of it on the other kinds, or in another look
  const list = design('fids', 'A', 'a'); assert.equal(desk({ documentModel: list }).box.makesRoom(), false);
  // a screen somebody arranged: what stands between the flights and the counters is not moved
  const own = desk(); own.doc.modules.push(Schema.normalizeModule({ type: 'image', id: 'own', props: {}, layout: { x: 60, y: 40, w: 20, h: 20 } }, 'checkin', 9));
  const was = own.places(); own.box.easyAdd('text'); assert.deepEqual(own.places(), was); assert.equal(own.said.length, 1);
});
test('a part that is shown again on a check-in screen is not put over what took its place', () => {
  assert.match(lift(STUDIO, 'bindEasyPanel'), /on\('\[data-show-part\]', 'click', function \(button\) \{ if \(showAgain\(hidden\[Number\(button\.dataset\.showPart\)\]\)\) shown\(\); \}\);/);
  const source = lift(STUDIO, 'showAgain');
  assert.match(source, /boxesMeet\(module\.layout, at\)[\s\S]{0,80}checkinRoom\(placed\(\), back\.type\)/);
  assert.match(source, /taken && !room && [^\n]*toast\(NO_ROOM\); return false;/, 'on a full screen that is said');
  const d = desk(); d.box.easyAdd('clock'); const clock = d.last();
  // Hide gives the row back, as Delete does
  d.box.moveAll(d.box.checkinClose(d.doc.modules, clock)); clock.enabled = false;
  assert.equal(d.part('flight-assignment')[0].layout.h, 38);
  const there = d.doc.modules.some((m) => m !== clock && m.enabled !== false && d.box.boxesMeet(m.layout, clock.layout));
  assert.equal(there, true, 'the counters have its place');
  const room = d.box.checkinRoom(d.doc.modules, 'clock'); d.box.moveAll(room.moves); clock.layout = room.layout; clock.enabled = true;
  assert.deepEqual(onEachOther(d.doc), []);
});
test('the counters or the flights deleted after something was added: the other one takes their height, on the TV too, and they find room again', () => {
  for (const [gone, stays] of [['counter-status', 'flight-assignment'], ['flight-assignment', 'counter-status']]) {
    const d = desk(); d.box.easyAdd('text'); d.box.removeModule(d.part(gone)[0]);
    assert.deepEqual(onEachOther(d.doc), []);
    assert.deepEqual([d.part(stays)[0].layout.y, d.part(stays)[0].layout.h], [20, 54], stays + ' fills it down to the new row');
    Object.assign(d.part('counter-status')[0] ? d.part('counter-status')[0].props : {}, { counterFrom: 5, counterTo: 8 });
    // what a TV draws: no hole between the parts
    const html = Render.canvasHTML(d.doc, { airport: d.doc.airport, family: 'checkin', canvas: d.doc.canvas, language: 'en', scene: 'default', clock: { time: '1:20pm', time24: '13:20', date: 'Sunday' }, rows: { departures: [], arrivals: [] }, nowMs: 1797787205000 });
    const rows = [...html.matchAll(/top:([\d.]+)%;width:[\d.]+%;height:([\d.]+)%/g)].map((m) => [Number(m[1]), Number(m[1]) + Number(m[2])]).sort((a, b) => a[0] - b[0]);
    rows.reduce((end, row) => { assert.ok(row[0] - end <= 2.1, gone + ': a hole from ' + end + ' to ' + row[0]); return Math.max(end, row[1]); }, 0);
    const room = d.box.checkinRoom(d.doc.modules, gone);
    assert.ok(room && room.layout.h >= (gone === 'counter-status' ? 18 : 24), 'Show finds room again');
  }
});

test('the picture list holds pictures: a film is no tile', () => {
  const source = lift(STUDIO, 'openAssetPicker');
  const rule = /if \(!(\/.+?\/i)\.test\(item\.path\)\) return false;/.exec(source);
  assert.ok(rule);
  const only = vm.runInNewContext(rule[1]);
  const items = JSON.parse(read('fids-current', 'assets', 'asset-manifest.json')).items;
  assert.ok(items.some((i) => /\.mp4$/.test(i.path)), 'the library has films');
  assert.ok(!items.filter((i) => only.test(i.path)).some((i) => /\.(mp4|mov)$/i.test(i.path)));
  assert.ok(items.filter((i) => only.test(i.path)).length > 2000);
});

test('the picture window: two plain headings, a whole name a person can read under each picture, a tile it can be seen on', () => {
  const { pictureName, tileFor } = studio(['pictureName', 'light', 'tileFor'], ['PICTURE_NAMES', 'FILE_WORDS', 'LOGO_WORDS', 'TILES'], { window: { FIDS_SHARED_AIRLINE: SHARED.FIDS_SHARED_AIRLINE } });
  for (const [name, category, words] of [['flying blue940X360px', 'airline', 'Flying Blue'], ['my-photo_2026.JPG', '', 'My Photo 2026'], ['air canada@logotyp.us monochrome black', 'airline', 'Air Canada, black'], ['skyteam monochrome black', 'airline', 'Skyteam, black'], ['QR mono', 'airline', 'QATAR, one colour'],
    ['vivaaerobus wordmark light', 'airline', 'Vivaaerobus name, light'], ['AC', 'livery', 'AIR CANADA, tail'], ['031 The Fairmont Orchid', 'hotel', 'The Fairmont Orchid'], ['courtyard by marriott', 'hotel', 'Courtyard by Marriott'], ['adverttfs', 'ad', 'Air Canada map'], ['', '', 'Picture']]) assert.equal(pictureName({ name, category }), words, name);
  const all = JSON.parse(read('fids-current', 'assets', 'asset-manifest.json')).items.filter((i) => i.category !== 'weather' && /\.(svg|png|jpe?g|webp|gif)$/i.test(i.path)).map(pictureName);
  assert.deepEqual(all.filter((name) => !name.trim() || /_|\.(svg|png|jpe?g|webp|gif)$|\d{2,}\s*[x×]\s*\d{2,}|\d{6,}|\bwordmark\b|monochrome$/i.test(name)), []);
  // a tile: the grey of before where it does, another where the logo is lost on it
  const dots = (...colours) => colours.flatMap((c) => Array(50).fill([...c, c.length > 3 ? [] : 255].flat()).flat());
  const clear = [0, 0, 0, 0], grey = 'rgb(102,118,140)', dark = 'rgb(27,39,56)', white = 'rgb(255,255,255)';
  assert.deepEqual([tileFor(dots([255, 255, 255], clear)).tile, tileFor(dots([0, 0, 0], clear)).tile], [grey, grey], 'white and black letters');
  assert.equal(tileFor(dots([239, 20, 40], clear)).tile, dark, 'a red one is lost on the grey');
  assert.equal(tileFor(dots([239, 20, 40], [35, 31, 32], clear)).tile, white, 'red and black');
  assert.deepEqual([[[0, 0, 0]], [[255, 255, 255]], [[0, 0, 0], clear], [[18, 60, 110]], [[255, 255, 255], [239, 20, 40]]].map((c) => tileFor(dots(...c)).blank), [true, true, false, false, false], 'a black or a white square, and nothing else');
  const source = lift(STUDIO, 'openAssetPicker');
  for (const heading of ["group('Your pictures'", "group('Pictures and logos that come with it'"]) assert.ok(source.includes(heading), heading);
  const said = STUDIO.replace(/^\s*\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.deepEqual(said.match(/(asset|media) (library|catalog)/gi), null, 'no word of the trade anywhere on the page');
});

// ═══ THE WORDS ════════════════════════════════════════════════════════════

const words = (extra) => studio(['readyWords', 'readyList', 'isReady', 'languagesLeft', 'missingWords', 'languageNames', 'wordsLine', 'wordIn', 'languageOf', 'typedWords'], ['READY_MESSAGES', 'CITY_IN_FRENCH'],
  Object.assign({ airportContext: AIR, documentModel: design('gids', 'A', 'a'), window: { BoardStrings: Strings, FIDS_SHARED_CITY: SHARED.FIDS_SHARED_CITY } }, extra));

test('every ready message is whole in nine languages, straight from the word store, the settings page list included', () => {
  const box = words();
  const picks = new Function('return {' + CORE.slice(CORE.indexOf("'winter-delays': 'tickerPickWinter'"), CORE.indexOf('}', CORE.indexOf("'winter-delays': 'tickerPickWinter'"))) + '}')();
  const offered = [...SETTINGS.slice(SETTINGS.indexOf('var TICKER_MESSAGES = ['), SETTINGS.indexOf('];', SETTINGS.indexOf('var TICKER_MESSAGES = ['))).matchAll(/value: '([a-z-]+)'/g)].map((m) => m[1]);
  assert.ok(offered.length >= 8);
  for (const id of offered) assert.ok(box.READY_MESSAGES.includes(picks[id]), id);
  for (const key of box.READY_MESSAGES) {
    const map = box.readyWords(key, 'YQM', Strings, SHARED.FIDS_SHARED_CITY);
    assert.ok(map, key);
    assert.deepEqual(Object.keys(map).sort(), NINE.slice().sort());
    for (const lang of NINE) {
      assert.ok(map[lang] && !/\{/.test(map[lang]), key + ' ' + lang);
      assert.equal(map[lang], Strings.fill(Strings.bs(key, lang), { CITY: SHARED.FIDS_SHARED_CITY.YQM }, true));
    }
  }
  assert.equal(box.readyWords('tickerPickWelcome', 'XXX', Strings, {}), null, 'no name for the city: the message is not offered');
  assert.equal(box.readyWords('noSuchKey', 'YQM', { bs: () => '', fill: (w) => w }, {}), null);
});

test('the welcome names the city as the boards do, its French name in French', () => {
  const table = (name) => { const at = CORE.indexOf('\nconst ' + name + ' = {'); assert.ok(at > 0); return new Function('return ' + lift('\nfunction x() ' + CORE.slice(CORE.indexOf('{', at)), 'x').slice('function x() '.length))(); };
  const city = table('CITY'), french = table('CITY_FR');
  const box = words();
  const airports = new Function('return ' + SETTINGS.slice(SETTINGS.indexOf('[', SETTINGS.indexOf('var AIRPORTS = [')), SETTINGS.indexOf('];', SETTINGS.indexOf('var AIRPORTS = [')) + 1))().map((a) => a[0]);
  assert.ok(airports.length > 50);
  const named = {};
  for (const code of airports) if (french[code] && french[code] !== city[code]) named[code] = french[code];
  assert.deepEqual(plain(box.CITY_IN_FRENCH), named);
  assert.match(box.readyWords('tickerPickWelcome', 'YQB', Strings, SHARED.FIDS_SHARED_CITY).fr, /QUÉBEC/);
});

test('only the languages the screen shows are asked for: those of the design, else those of the airport; one short line says which lack', () => {
  const box = words(), at = (iata) => ({ iata });
  const drawn = (text, langs, iata) => ({ airport: at(iata || 'YQM'), languages: { enabled: langs || NINE }, modules: [{ id: 't', type: 'text', enabled: true, props: { text } }], scenes: [] });
  const board = (text, langs, iata) => ({ base: 'board', family: 'fids', airport: at(iata || 'YQM'), languages: { enabled: NINE }, changes: langs ? { v: 1, langs } : { v: 1 }, modules: [{ id: 't', type: 'text', enabled: true, place: 'left', span: 1, props: { text } }], scenes: [] });
  const same = Object.fromEntries(NINE.map((l) => [l, 'Welcome'])), both = { en: 'Welcome', fr: 'Bienvenue' };
  for (const [text, langs, iata, lack] of [
    [{ en: 'Welcome' }, null, 'YQM', ['fr']], [both, null, 'YQM', []], [{ fr: 'Salut' }, null, 'YQM', ['en']], [{ es: 'Hola' }, null, 'YQM', ['en', 'fr']], [{}, null, 'YQM', ['en', 'fr']],
    // another airport, and one of Quebec with French first
    [both, null, 'MIA', ['es']], [{}, null, 'YUL', ['fr', 'en']],
    // the languages of the design go before those of the airport
    [both, ['en', 'es'], 'YQM', ['es']], [{ en: 'Welcome' }, ['en'], 'YQM', []],
    // the English left in a language with its own script is no translation; a flight number is the same everywhere
    [same, ['en', 'ja'], 'YQM', ['ja']], [Object.fromEntries(NINE.map((l) => [l, 'AC 305'])), ['en', 'ja'], 'YQM', []], [same, null, 'YQM', []]
  ]) for (const make of [drawn, board]) {
    const doc = make(text, langs, iata), asked = box.missingWords(doc), what = make.name + ' ' + iata + ' ' + JSON.stringify([text, langs]);
    assert.deepEqual(plain(asked[0] ? asked[0].missing : []), lack, what);
    assert.deepEqual(plain(box.languagesLeft(text, doc)), lack, what + ', the line');
    box.documentModel = doc;
    assert.equal(box.wordsLine(text), !Object.keys(text).length ? 'No words yet.' : lack.length ? 'This screen still needs ' + lack.map((code) => Schema.LANGUAGES.find((l) => l.code === code).label).join(' and ') + '.' : 'In every language of this screen.', what);
  }
  assert.equal(box.languageNames(['en', 'fr', 'es']), 'English, Français and Español');
});

test('the other languages can be filled in under the words, whenever somebody likes, on a drawn screen and on a real board', () => {
  for (const [doc, first] of [[design('checkin', 'A', 'a'), ['en', 'fr']], [Object.assign(design('checkin', 'A', 'a'), { airport: { iata: 'YUL' } }), ['fr', 'en']], [Boards.newDocument(Schema, { airport: AIR, family: 'fids', name: 'A' }), ['en', 'fr']]]) {
    const p = page(), kept = [];
    const box = studio(['languagesWindow', 'wordFields', 'easyWindow', 'easyClose', 'wordIn', 'languageOf'], [], { $: p.$, $$: p.$$, escapeHTML: Render.escapeHTML, documentModel: doc, isReady: () => false });
    box.languagesWindow({ en: 'Keep left' }, (map) => kept.push(plain(map)), () => kept.push('done'), 60);
    assert.deepEqual(plain(p.$$('[data-nine]').map((field) => field.dataset.nine)), first.concat(NINE.filter((code) => !first.includes(code))), 'those of the screen first, then every other one');
    assert.match(p.says(), /Only if you like This screen does not show these languages now\./);
    p.$('[data-nine="fr"]').type('Serrez à gauche'); p.$('[data-nine="ar"]').type('ابق على اليسار');
    assert.deepEqual(kept.pop(), { en: 'Keep left', fr: 'Serrez à gauche', ar: 'ابق على اليسار' });
    p.button('Done').click();
    assert.equal(kept.pop(), 'done');
  }
  // another sentence over a ready message, in the main language: the others would go on saying the old one
  const ready = nine('Welcome'), p = page(); let last = null;
  const open = () => {
    const box = studio(['languagesWindow', 'wordFields', 'easyWindow', 'easyClose', 'wordIn', 'languageOf', 'mainLanguage'], [], { $: p.$, $$: p.$$, escapeHTML: Render.escapeHTML, documentModel: design('checkin', 'A', 'a'), isReady: (v) => !!v && NINE.every((l) => v[l] === ready[l]) });
    last = null; box.languagesWindow(ready, (map) => { last = plain(map); }, () => {}, 60);
  };
  open(); p.$('[data-nine="fr"]').type('Bienvenue chez nous');
  assert.deepEqual(last, { ...ready, fr: 'Bienvenue chez nous' }, 'one other language put right: the rest stays');
  open(); p.$('[data-nine="en"]').type('Gate closed');
  assert.deepEqual(last, { en: 'Gate closed' });
  assert.deepEqual(plain(p.$$('[data-nine]').map((field) => field.value).filter(Boolean)), ['Gate closed'], 'and the fields show it');
  p.$('[data-nine="fr"]').type('Porte fermée'); p.$('[data-nine="en"]').type('Gate closed now');
  assert.deepEqual(last, { en: 'Gate closed now', fr: 'Porte fermée' }, 'once');
  // a real board opens the same window
  assert.match(BOARD_EDITOR, /host\.languagesWindow\(now\.props\.text, /);
  assert.match(STUDIO, /wordsLine: wordsLine, languagesWindow: languagesWindow,/);
});

test('typing over a ready message drops the other eight languages; emptied, the word goes whole; nothing is translated', () => {
  const box = words();
  const ready = box.readyWords('greetBoard', 'YQM', Strings, {});
  assert.equal(box.isReady(ready), true);
  assert.equal(box.isReady(Object.assign({}, ready, { en: 'Hi' })), false);
  assert.deepEqual(plain(box.typedWords(ready, 'en', 'Wave goodbye', true)), { en: 'Wave goodbye' });
  assert.deepEqual(plain(box.typedWords({ en: 'Hi', fr: 'Salut' }, 'en', 'Hello', false)), { en: 'Hello', fr: 'Salut' }, 'words people wrote are kept');
  assert.equal(box.typedWords(ready, 'en', '  ', true), '');
  const doc = design('gids', 'A', 'a');
  const line = panelBox(doc);
  const part = { type: 'text', props: { text: { en: 'Wave goodbye' } } };
  assert.equal(line.languageLine(part, 'text'), 'This screen still needs Français.');
  assert.equal(line.languageLine({ type: 'text', props: { text: nine('x') } }, 'text'), 'In every language of this screen.');
  assert.match(line.wordControl(part, 'text'), /data-easy-ready="text">Pick a ready message</);
  assert.match(line.wordControl(part, 'text'), /data-easy-nine="text">Other languages</);
});

// ═══ A CHECK-IN SCREEN ════════════════════════════════════════════════════

const pairBox = (doc, langs) => studio(['checkinPair', 'airportLangs', 'setCheckinPair', 'pairControls', 'pickPair', 'languageOf'], [], {
  documentModel: doc, previewLanguage: 'en', escapeHTML: Render.escapeHTML, window: { BoardStrings: Strings }, Render: { airportRecord: () => ({ langs }) } });
const picked = (html) => [...html.matchAll(/<option value="([a-z]*)" selected>/g)].map((m) => m[1]);

test('the two languages of a check-in screen: those of the airport until somebody picks, as its TV shows them', () => {
  const at = (iata) => Object.assign(design('checkin', 'Desk', 'a'), { airport: { id: iata.toLowerCase(), iata, name: iata } });
  const doc = at('YQM'), box = pairBox(doc, ['en', 'es']);
  assert.deepEqual(plain(box.checkinPair(doc)), ['en', 'es'], 'the languages of the airport');
  assert.deepEqual(picked(box.pairControls()), ['en', 'es']);
  assert.doesNotMatch(box.pairControls(), /usual-pair/, 'nothing to go back from');
  box.pickPair(1, 'de');
  assert.deepEqual([plain(doc.languages.enabled), doc.languages.primary, box.previewLanguage], [['en', 'de'], 'en', 'en']);
  assert.match(box.pairControls(), /data-easy="usual-pair">Back to the usual</);
  // the one that is there already: the two change places
  box.pickPair(0, 'de');
  assert.deepEqual([plain(doc.languages.enabled), doc.languages.primary], [['de', 'en'], 'de']);
  box.pickPair(1, '');
  assert.deepEqual(plain(doc.languages.enabled), ['de'], 'one language alone');
  // the pair of the airport again is no choice of the design: it follows the airport
  box.pickPair(0, 'en'); box.pickPair(1, 'es');
  assert.deepEqual([doc.languages.enabled.length, doc.languages.primary], [9, 'en']);
  box.pickPair(1, 'ja'); box.setCheckinPair('', '');
  assert.equal(doc.languages.enabled.length, 9, 'Back to the usual');
  // a design an older Studio narrowed to more than two says so
  doc.languages.enabled = ['en', 'fr', 'es', 'ja'];
  assert.match(box.pairControls(), /Takes turns with Español, 日本語\./);
  // Quebec: French is first and stays, whatever is picked second
  const home = at('YUL'), yul = pairBox(home, ['en', 'fr']);
  assert.deepEqual(plain(yul.checkinPair(home)), ['fr', 'en']);
  assert.match(yul.pairControls(), /<select data-pair="0" disabled>[\s\S]*In Quebec, French comes first\./);
  yul.pickPair(1, 'es');
  assert.deepEqual(plain(yul.checkinPair(home)), ['fr', 'es']);
  yul.pickPair(1, 'fr');
  assert.deepEqual(plain(yul.checkinPair(home)), ['fr']);
});

test('counters nobody chose: empty fields, no counter to tap, and no word of 1 to 4', () => {
  const doc = design('checkin', 'A', 'a');
  const desk = doc.modules.find((m) => m.type === 'counter-status');
  delete desk.props.counters; delete desk.props.counterFrom; delete desk.props.counterTo;
  const html = panelBox(doc).partControls(desk);
  assert.match(html, /data-counter-from value=""[\s\S]*data-counter-to value=""/);
  assert.doesNotMatch(html, /data-counter="/);
  const { countersSaid } = studio(['countersSaid', 'countersOf', 'counterRange'], ['COUNTERS_MOST'], {});
  assert.deepEqual([{}, { counterFrom: 5, counterTo: 8 }, { counterFrom: 5, counterTo: 8, closedCounters: [6, 7, 40] }, { counterFrom: 3, counterTo: 3 }].map((p) => countersSaid(p)), ['', '5 to 8', '5 to 8, 6 and 7 closed', '3']);
});

test('a check-in screen on a TV: whose counters and which ones, asked first when nobody ever said', async () => {
  const doc = whole('checkin', 'Desk', 'a');
  const flights = doc.modules.find((m) => m.type === 'flight-assignment'), desk = doc.modules.find((m) => m.type === 'counter-status');
  delete flights.props.airline; desk.props = {};
  const kept = {}, step = tvStep(doc, TVS(), { localStorage: store(kept), window: Object.assign({ addEventListener() {} }, SHARED) });
  step.box.tvNext();
  assert.equal(step.title(), 'Which airline checks in here?');
  assert.match(step.says(), /Pick one All airlines /);
  step.$('#tvAirline').value = '?'; step.button('Next').click();
  assert.match(step.says(), /Pick an airline, or All airlines\./, 'a question is not an answer');
  step.$('#tvAirline').value = ''; step.button('Next').click();
  assert.equal('airline' in flights.props, false, 'All airlines writes nothing in the design');
  assert.equal(step.title(), 'Which counters?');
  step.button('Next').click();
  assert.match(step.says(), /Type the number of a counter, or show none\./);
  step.$('#tvFrom').value = '5'; step.$('#tvTo').value = '40'; step.button('Next').click();
  assert.match(step.says(), /One screen shows 12 counters at most\./);
  assert.deepEqual([step.$('#tvFrom').value, step.$('#tvTo').value], ['5', '16'], 'the twelve it can show are filled in');
  step.$('#tvTo').value = '8'; step.button('Next').click(); await soon();
  assert.deepEqual([desk.props.counterFrom, desk.props.counterTo], [5, 8]);
  assert.equal(step.title(), 'Which TV?');
  // back, one window at a time, with what was said in it
  step.button('Back').click();
  assert.deepEqual([step.title(), step.$('#tvFrom').value, step.$('#tvTo').value], ['Which counters?', '5', '8']);
  step.button('Back').click();
  assert.equal(step.title(), 'Which airline checks in here?');
  assert.doesNotMatch(step.says(), /Pick one /, 'All airlines was said');
  step.$('#tvAirline').value = 'PD'; step.button('Next').click();
  assert.equal(flights.props.airline, 'PD');
  // no counters on this screen: the part goes off, and comes back with a number
  step.button('Show no counters').click(); await soon();
  assert.deepEqual([desk.enabled, step.title()], [false, 'Which TV?']);
  step.button('Back').click(); step.$('#tvFrom').value = '3'; step.$('#tvTo').value = ''; step.button('Next').click(); await soon();
  assert.deepEqual([desk.enabled, desk.props.counterFrom, desk.props.counterTo], [true, 3, 3]);
  step.button('Back').click(); step.button('Back').click(); step.button('Back').click();
  assert.equal(step.dialog.open, false, 'and out');
});

test('a check-in screen is asked once: not what was said, not a part that is not there, not what a TV shows already', () => {
  const ask = (change, given) => {
    const doc = design('checkin', 'Desk', 'a'), part = (type) => doc.modules.find((m) => m.type === type);
    change(doc, part);
    return plain(studio(['neverChosen', 'allAirlinesSaid'], ['ALL_AIRLINES_KEY'], Object.assign({ cloud: { docs: {} }, localStorage: store({}) }, given)).neverChosen(doc));
  };
  assert.deepEqual(ask(() => {}), ['airline', 'counters']);
  assert.deepEqual(ask((doc, part) => { part('airline-brand').props.airline = 'PD'; part('counter-status').props.counterFrom = 5; }), []);
  assert.deepEqual(ask((doc, part) => { part('counter-status').enabled = false; }), ['airline']);
  assert.deepEqual(ask((doc) => { doc.modules = doc.modules.filter((m) => m.type !== 'airline-brand' && m.type !== 'flight-assignment'); }), ['counters']);
  assert.deepEqual(ask(() => {}, { localStorage: store({ 'orion_studio_all_airlines:v1': '["a"]' }) }), ['counters'], 'All airlines was an answer');
  assert.deepEqual(ask(() => {}, { cloud: { docs: { a: { published: { version: 2 } } } } }), ['counters'], 'a screen of before: its airline stands, its counters left the TV');
  const box = studio(['neverChosen', 'allAirlinesSaid'], ['ALL_AIRLINES_KEY'], { cloud: { docs: {} }, localStorage: store({}) });
  for (const family of ['fids', 'gids', 'bids', 'baggage']) assert.deepEqual(plain(box.neverChosen(design(family, 'A', 'a'))), [], family);
});

// ═══ PUT IT ON A TV ═══════════════════════════════════════════════════════

test('the sign-in is a real form the browser can fill in, and there is one', () => {
  const form = lift(STUDIO, 'signInWindow');
  assert.match(form, /<form id="easySignIn" method="post"/);
  assert.match(form, /name="username" autocomplete="username"/);
  assert.match(form, /type="password" autocomplete="current-password"/);
  assert.match(form, /<button type="submit"/);
  assert.match(lift(STUDIO, 'signInDialog'), /signInWindow\(/);
  assert.equal((STUDIO.match(/Sign\.login\(/g) || []).length, 1);
  const { signInProblem } = studio(['signInProblem'], [], {});
  assert.equal(signInProblem('Invalid credentials'), 'That name and password do not match. Try again.');
  assert.equal(signInProblem('Connection failed. Check network.'), 'The server did not answer. Check the internet, then try again.');
  assert.equal(signInProblem('Too many tries. Wait a minute, then try again.'), 'Too many tries. Wait a minute, then try again.');
});

test('one question at a time: the sign-in, then the words that lack a language, then which TV', async () => {
  const run = async (given) => {
    const calls = [];
    const box = studio(['tvNext'], [], Object.assign({
      Sign: null, airportContext: AIR, escapeHTML: String, documentModel: { family: 'checkin' }, neverChosen: () => [], tvAsk: () => calls.push('ask'), tv: { asks: null, asked: 0, words: null, at: 0 }, cloud: { signedIn: true, canChange: true, screens: [], docs: {} }, missingWords: () => [],
      signInWindow: (t) => calls.push(t), siteCan: () => false, tvWords: () => calls.push('words'), tvWhich: (e) => calls.push('which' + (e ? ': ' + e : '')), easyWindow: (t) => calls.push(t), easyClose() {},
      $: () => ({ open: true }), loadScreensList: () => Promise.resolve()
    }, given));
    box.tvNext();
    await new Promise((r) => setImmediate(r));
    return calls;
  };
  assert.deepEqual(await run({ cloud: { signedIn: false } }), ['Sign in first']);
  assert.deepEqual(await run({ cloud: { signedIn: false, ended: true } }), ['Your sign-in has ended'], 'said, not asked as if for the first time');
  assert.deepEqual(await run({ Sign: { token: 't' }, cloud: { signedIn: false, loaded: false }, refreshCloud: () => new Promise(() => {}) }), ['Put it on the board'], 'signed in, not answered yet: no second sign-in');
  assert.deepEqual(await run({ cloud: { signedIn: true, failed: 'no' } }), ['The server did not answer']);
  assert.deepEqual(await run({ cloud: { signedIn: true, canChange: false, docs: {} } }), ['You can look, not change']);
  assert.deepEqual(await run({ neverChosen: () => ['counters'], missingWords: () => [{ module: 'a', prop: 'text', missing: ['fr'] }] }), ['ask'], 'what a check-in screen is for, before its words');
  assert.deepEqual(await run({ missingWords: () => [{ module: 'a', prop: 'text', missing: ['fr'] }] }), ['words']);
  assert.deepEqual(await run({}), ['Which TV?', 'which']);
  // v24283 — a design on the real board, opened by somebody who may change the airport: the website first
  assert.deepEqual(await run({ siteCan: () => true }), ['Where should it show?', 'which']);
  assert.match((await run({ cloud: { signedIn: true, canChange: true, screens: null, docs: {} } }))[1], /^which: The list of TVs could not be read\./);
});

test('a new TV is checked as the settings page checks it', () => {
  const mine = studio(['newTvProblem'], [], {}).newTvProblem;
  const patterns = ['SCREEN_CODE', 'GATE'].map((n) => { const m = new RegExp('var ' + n + ' = (/.+?/[a-z]*)[;,]').exec(SETTINGS); assert.ok(m, n); return m[1]; });
  const theirs = new Function('f', 'taken', 'var SCREEN_CODE = ' + patterns[0] + ', GATE = ' + patterns[1] + ', SCREEN_BOARDS = [], airportName = function () { return 1; }, canChange = airportName, labelOf = airportName, place = String;' + lift(SETTINGS, 'screenProblem') + '\nreturn screenProblem(f, taken);');
  for (const code of ['GATE44', 'gate44', 'GATE4', 'GATE40', 'GAOE44', '']) for (const gate of ['', '4', 'A4', 'C77', '12B', 'GATE', '1234']) {
    const f = { code, name: 'Gate 4', airport: 'YQM', board: 'gids', gate, belt: '' };
    assert.equal(mine(f, 'gids'), theirs(f, ''), code + ' ' + gate);
  }
  assert.ok(mine({ code: 'GATE44', name: '' }, 'checkin'));
  assert.equal(mine({ code: 'GATE44', name: 'Check-in left' }, 'checkin'), '');
  const add = lift(STUDIO, 'tvAdd');
  assert.match(add, /fids\.orionconnected\.com\/screen/);
  assert.match(add, /api\('PUT', '\/api\/screens\/' \+ encodeURIComponent\(sent\.code\), body\)/);
  assert.match(add, /belongs to another airport, so it is not yours to change/);
});

// the last step, with a server that answers as told
function lastStep(family, screen, answers) {
  const calls = [];
  const doc = design(family, 'A', 'a');
  const box = studio(['putItOn', 'publishOnce', 'publishedNow', 'notPublished', 'plainRefusal', 'tvLine'], ['publishedAs', 'BOARD_WORDS', 'copiesKept'], {
    documentModel: doc, airportContext: AIR, tv: { change: null, words: [], at: 0 }, hushed: false,
    cloud: { docs: { a: {} }, error: '' }, documentSnapshot: () => JSON.stringify(doc), missingWords: () => [], easyBusy() {}, readPublished: () => ({}),
    cloudPublish() { calls.push('publish'); const ok = answers.publish !== false; if (ok) box.cloud.docs.a.published = 1; else box.cloud.error = 'Not published: the store did not answer.'; return Promise.resolve(ok); },
    // (the copy the TVs play cannot be read here: a design is weighed by this page alone)
    api(method, url, body) { if (method === 'GET') return Promise.resolve({ status: 404, data: {} }); calls.push([method + ' ' + url, plain(body)]); return Promise.resolve(answers.tv); },
    tvWhich: (error) => calls.push('asked: ' + error), tvDone: (s) => calls.push('done: ' + s.name), tvNext: () => calls.push('next'), refreshCloud: () => Promise.resolve()
  });
  return { box, calls, answers, screen, go: () => { box.putItOn(screen); return new Promise((r) => setTimeout(r, 5)); } };
}

test('a TV that did not take it is asked again without publishing again', async () => {
  const step = lastStep('checkin', { code: 'CHK234', name: 'Check-in left', board: 'checkin', gate: '' }, { tv: { status: 500, data: { error: 'the store did not answer' } } });
  await step.go();
  assert.equal(step.calls[0], 'publish');
  assert.equal(step.calls[2], 'asked: The design is saved. Check-in left did not take it: the store did not answer. Try again.');
  step.answers.tv = { status: 200, data: {} };
  await step.go();
  assert.deepEqual(step.calls.filter((c) => c === 'publish'), ['publish'], 'published once');
  assert.deepEqual(step.calls.slice(-2), [['PUT /api/screens/CHK234', { name: 'Check-in left', airport: 'YQM', board: 'checkin', gate: '', design: 'a' }], 'done: Check-in left']);
  step.box.documentModel.name = 'Changed';
  await step.go();
  assert.equal(step.calls.filter((c) => c === 'publish').length, 2, 'a changed design is published again');
});

test('the gate of a gate TV is kept; a TV of another airport, a lost answer and a failed publish are said plainly', async () => {
  const gate = lastStep('gids', { code: 'GATE44', name: 'Gate 4', board: 'gids', gate: '4' }, { tv: { status: 200, data: {} } });
  await gate.go();
  assert.equal(gate.calls[1][1].gate, '4');
  const other = lastStep('gids', { code: 'GATE44', name: 'Gate 4', board: 'gids', gate: '4' }, { tv: { status: 403, data: {} } });
  await other.go();
  assert.match(other.calls[2], /Gate 4 belongs to another airport now\. Pick another TV\.$/);
  const lost = lastStep('gids', { code: 'GATE44', name: 'Gate 4', board: 'gids', gate: '4' }, { tv: { status: 0, data: {} } });
  await lost.go();
  assert.match(lost.calls[2], /did not take it: the server did not answer\. Check the internet, then try again\.$/);
  const ended = lastStep('gids', { code: 'GATE44', name: 'Gate 4', board: 'gids', gate: '4' }, { tv: { status: 401, data: {} } });
  await ended.go();
  assert.equal(ended.calls[2], 'next', 'the sign-in ended: it is asked again, and the window goes on');
  const no = lastStep('gids', { code: 'GATE44', name: 'Gate 4', board: 'gids', gate: '4' }, { publish: false });
  await no.go();
  assert.deepEqual(no.calls, ['publish', 'asked: Not published: the store did not answer. Your design is kept. Try again.'], 'the TV is not touched');
});

test('the server has other languages of the airport than the page: its words are asked for in them, never "the server did not answer"', async () => {
  const doc = design('fids', 'Hall', 'hall');
  doc.modules = [{ id: 't', type: 'text', enabled: true, order: 0, layout: {}, props: { text: { en: 'Gate closed', fr: 'Porte fermée' } } }];
  const lacks = [{ module: 't', type: 'text', prop: 'text', scene: '', missing: ['es'] }], line = { code: 'HALL01', name: 'Hall', board: 'fids', design: '' };
  const run = async (then) => {
    let langs = ['en', 'fr'], reads = 0;
    const p = tvStep(doc, { HALL01: line }, {
      Render: Object.assign({}, Render, { languagesOf: () => langs, airportRecordAgain: () => { reads++; langs = then; return soon(); } }),
      cloudPublish() { p.box.cloud.lacks = lacks; p.box.cloud.error = ''; return soon().then(() => false); }
    });
    p.dialog.showModal(); p.box.cloud.screens = [line]; p.box.tv.words = [];
    p.box.putItOn(line); for (let i = 0; i < 12; i++) await soon();
    return { p, reads: () => reads };
  };
  const one = await run(['en', 'es']);
  assert.equal(one.reads(), 1, 'the languages of the airport are read again');
  assert.equal(one.p.title(), 'Some words are missing'); assert.doesNotMatch(one.p.says(), /did not answer/);
  // the page still finds nothing: what lacks is named, and it is true that the design is kept
  const two = await run(['en', 'fr']);
  assert.match(two.p.says(), /Your design is kept\. Some of its words are still needed in Español\./); assert.doesNotMatch(two.p.says(), /did not answer/);
  assert.equal(one.p.sent.length + two.p.sent.length, 0, 'no TV was touched');
});

test('the green button names the TV; after it: Look at it, and the normal board back', () => {
  assert.match(HTML, /class="easy-button easy-go" id="easyPutOn">Put it on the board</);
  const which = lift(STUDIO, 'tvWhich');
  assert.match(which, /'Put it on ' \+ \(picked \? picked\.name : 'a TV'\)/);
  assert.match(which, /Add a new TV/);
  assert.match(which, /Just show it on this computer/);
  const done = lift(STUDIO, 'tvDone');
  assert.match(done, /shows it within about a minute\./);
  assert.match(done, />Look at it</);
  assert.match(done, /'Put the normal board back'/);
  const { lookAddress } = studio(['playAddress', 'lookAddress'], [], { airportContext: AIR, documentModel: { id: 'a b' } });
  assert.equal(lookAddress(), 'player.html?ap=YQM&design=a%20b');
  // a design on a real board is played by that board, at the gate of the TV
  const at = (family, gate) => studio(['playAddress', 'lookAddress'], [], { airportContext: AIR, documentModel: { id: 'a', family, base: 'board' } }).lookAddress(gate);
  assert.deepEqual([at('fids'), at('gids', '4'), at('bids', '4')], ['../fids?ap=YQM&design=a', '../gids?ap=YQM&design=a&gate=4', '../bids?ap=YQM&design=a']);
});

const TVS = () => ({
  GATE44: { name: 'Gate 4', airport: 'YQM', board: 'gids', gate: '4', choices: { langs: ['fr', 'en'], blocks: { map: false } } },
  HALL22: { name: 'Departures hall', airport: 'YQM', board: 'fids', gate: '', choices: { view: 'dep' } },
  BAGS23: { name: 'Baggage hall', airport: 'YQM', board: 'bids', gate: '', belt: '2', choices: { langs: ['fr', 'en'] } },
  DESK24: { name: 'Porter desk', airport: 'YQM', board: 'checkin', gate: '' }
});
// a design with nothing left to ask: no words, and a check-in screen that knows its airline and its counters
const whole = (family, name, id) => {
  const doc = design(family, name, id);
  doc.modules = doc.modules.filter((m) => !(Render.WORD_PROPS[m.type] || []).length);
  for (const m of doc.modules) { if (m.type === 'flight-assignment') m.props.airline = 'PD'; if (m.type === 'counter-status') Object.assign(m.props, { counterFrom: 5, counterTo: 8 }); }
  return doc;
};

test('on a TV of each kind and back: the board, the gate, and the name it had; three presses publish and send once', async () => {
  const shows = { GATE44: 'its gate', HALL22: 'the flight list', BAGS23: 'the baggage list', DESK24: 'the flight list' };
  for (const code of Object.keys(TVS())) {
    const screens = TVS(), was = plain(screens[code]);
    const step = tvStep(whole('checkin', 'Desk', 'a'), screens);
    step.box.tvNext(); await soon();
    assert.equal(step.title(), 'Which TV?');
    step.$('#easyDialogBody [data-tv-code="' + code + '"]').click();
    const go = step.button('Put it on ' + was.name);
    go.click(); go.click(); go.click();
    await soon(); await soon(); await soon();
    assert.equal(step.title(), 'Done', code);
    assert.deepEqual(step.sent, ['publish', ['PUT /api/screens/' + code, { name: was.name, airport: 'YQM', board: 'checkin', gate: '', design: 'a' }]], 'one press, one publish');
    const back = step.button(code === 'DESK24' ? 'Show the flight list instead' : 'Put the normal board back');
    back.click(); back.click();
    await soon(); await soon();
    assert.deepEqual(step.sent[2], ['PUT /api/screens/' + code, { name: was.name, airport: 'YQM', board: was.board, gate: was.gate, design: null }], 'its own board and gate; belt and choices are the server\'s to put back');
    assert.equal(step.sent.length, 3);
    assert.deepEqual(plain(screens[code]), was, 'all of the line it had');
    assert.match(step.says(), new RegExp(was.name + ' shows ' + shows[code] + ' within about a minute\\. Your design is kept\\.'));
  }
});

test('a TV that was given another name and gate gets its own name and its own board back', async () => {
  const screens = TVS();
  const step = tvStep(whole('gids', 'Gate look', 'a'), screens);
  step.box.tvNext(); await soon();
  step.$('#easyDialogBody [data-tv-code="HALL22"]').click();
  assert.equal(step.title(), 'Which gate is it at?');
  assert.equal(step.focused.attrs.id, 'easyGate', 'the name is known: the cursor is in the question');
  step.$('#easyTvName').value = 'Gate 7'; step.$('#easyGate').value = '7';
  step.$('#easyNewTv').send('submit');
  step.button('Put it on Departures hall').click();
  await soon(); await soon(); await soon();
  assert.deepEqual(step.sent[1][1], { name: 'Gate 7', airport: 'YQM', board: 'gids', gate: '7', design: 'a' });
  step.button('Put the normal board back').click();
  await soon(); await soon();
  assert.deepEqual(step.sent[2][1], { name: 'Departures hall', airport: 'YQM', board: 'fids', gate: '', design: null });
});

test('off a TV at any time after: from the design\'s own menu and from Which TV?, asked once with what the TV will show', async () => {
  const screens = TVS();
  const line = { board: 'gids', gate: '4', choices: { langs: ['fr', 'en'] } };
  Object.assign(screens.GATE44, { board: 'checkin', gate: '', design: 'a', before: line });
  Object.assign(screens.DESK24, { design: 'a' });
  const step = tvStep(whole('checkin', 'Desk', 'a'), screens, { view: 'start' });
  step.box.cloud.docs.a = { published: { version: 1 } };
  await step.box.loadScreensList();
  // two TVs: which one first
  step.box.offWhich('a');
  assert.equal(step.title(), 'Take it off which TV?');
  assert.match(step.says(), /Gate 4 Goes back to its gate Porter desk Goes back to the flight list/);
  step.$('#easyDialogBody [data-off="0"]').click();
  assert.equal(step.title(), 'Take it off Gate 4?');
  assert.match(step.says(), /Gate 4 goes back to its gate\. Your design is kept\./);
  assert.equal(step.sent.length, 0, 'asked first');
  step.button('Take it off Gate 4').click();
  await soon(); await soon();
  assert.deepEqual(step.sent, [['PUT /api/screens/GATE44', { name: 'Gate 4', airport: 'YQM', board: 'gids', gate: '4', design: null }]]);
  assert.match(step.says(), /Gate 4 shows its gate within about a minute\./);
  step.button('Close').click();
  assert.equal(step.box.restarted, true, 'and the cards say so');
  assert.deepEqual(plain(step.box.tvsWith('a').map((s) => s.name)), ['Porter desk']);
  // from Which TV?, once the TV that shows it is picked
  step.box.tv.code = '';
  step.box.tvWhich('');
  assert.ok(!step.has('Take it off Porter desk'));
  step.$('#easyDialogBody [data-tv-code="DESK24"]').click();
  step.button('Take it off Porter desk').click();
  assert.equal(step.title(), 'Take it off Porter desk?');
  step.button('Back').click();
  assert.equal(step.title(), 'Which TV?');
  // the menu: for somebody who may change the airport, on a design that is on a TV
  const menu = lift(STUDIO, 'openMenu');
  assert.match(menu, /const on = cloud\.canChange \? tvsWith\(id\) : \[\];/);
  assert.match(menu, /if \(on\.length === 1\) askOff\(on\[0\]\); else offWhich\(id\);/);
});

test('a check-in TV without a design has nothing on it yet, as a TV that was just added; the board it goes back to has one name', () => {
  const step = tvStep(whole('checkin', 'Desk', 'a'), {});
  const now = (line) => step.box.showsNow(step.box.tvLine('X', line), 'a');
  assert.equal(now({ name: 'D', board: 'checkin' }), 'Nothing on it yet');
  assert.equal(now({ name: 'D', board: 'gids', gate: '4' }), 'Shows its gate now');
  step.box.tv.added = 'X';
  assert.equal(now({ name: 'D', board: 'gids', gate: '4' }), 'Nothing on it yet', 'added a moment ago');
  step.box.tv.added = '';
  assert.equal(step.box.normalWords({ board: 'checkin' }), step.box.normalWords({ board: 'fids' }), 'the same board');
  assert.doesNotMatch(STUDIO, /[Tt]he departures (instead|now)|'[Tt]he departures'/);
  assert.equal(now({ name: 'D', board: 'checkin', design: 'a' }), 'Shows this design now');
  step.box.cloud.docs.b = { name: 'Winter' };
  assert.equal(now({ name: 'D', board: 'checkin', design: 'b' }), 'Shows “Winter” now');
});

test('while the server works, Esc and the × do not close the window', async () => {
  const step = tvStep(whole('checkin', 'Desk', 'a'), TVS());
  step.box.tvNext(); await soon();
  step.$('#easyDialogBody [data-tv-code="DESK24"]').click();
  step.button('Put it on Porter desk').click();
  assert.equal(step.dialog.dataset.busy, 'yes');
  step.esc(); step.$('#easyDialogClose').click();
  assert.equal(step.dialog.open, true);
  await soon(); await soon(); await soon();
  assert.equal(step.title(), 'Done');
  step.esc();
  assert.equal(step.dialog.open, false, 'done: it closes again');
});

// a check-in screen with one sentence of a person, in English only
const worded = () => { const doc = whole('checkin', 'Desk', 'a'); doc.modules.push(Schema.normalizeModule({ id: 'w', type: 'text', order: 9, props: { text: { en: 'Have your passport ready' } }, layout: { x: 5, y: 5, w: 40, h: 10 } }, 'checkin', 9)); return doc; };

test('Next does not go on while a language is missing, and says which ones', async () => {
  const doc = worded();
  doc.languages.enabled = ['en', 'fr', 'es'];
  const step = tvStep(doc, TVS());
  step.box.tvNext();
  assert.equal(step.title(), 'Some words are missing');
  assert.match(step.says(), /This screen shows English, Français and Español\. Fill in what is missing, or pick a ready message\./);
  assert.deepEqual(plain(step.$$('#easyDialogBody [data-nine]').map((field) => field.dataset.nine)), ['fr', 'es'], 'the languages of this screen and no others');
  step.$('#easyDialogBody [data-nine="fr"]').type('Passeport en main');
  step.button('Next').click();
  assert.equal(step.title(), 'Some words are missing');
  assert.match(step.says(), /Still to fill in: Español\./);
  assert.deepEqual(step.sent, [], 'nothing is published');
  step.$('#easyDialogBody [data-nine="es"]').type('Pasaporte en mano');
  step.button('Next').click(); await soon();
  assert.equal(step.title(), 'Which TV?');
});

test('words typed in the window over the start page or the picture are kept, however it closes', () => {
  for (const view of ['start', 'simple']) for (const [name, close] of [['Esc', (s) => s.esc()], ['the ×', (s) => s.$('#easyDialogClose').click()], ['Back', (s) => s.button('Back').click()]]) {
    const doc = worded(), step = tvStep(doc, TVS(), { view });
    step.box.tvNext();
    step.$('#easyDialogBody [data-nine="fr"]').type('Passeport en main');
    assert.equal(step.saves.length, 0, 'not at every letter');
    close(step);
    assert.equal(step.dialog.open, false);
    assert.equal(step.saves.length, 1, view + ', ' + name);
    assert.equal(JSON.parse(step.saves[0]).modules.pop().props.text.fr, 'Passeport en main');
    assert.equal(view === 'start' ? step.box.restarted : step.box.drew, true, 'and drawn');
  }
  // a window closed with nothing typed keeps nothing
  const still = tvStep(worded(), TVS(), { view: 'start' });
  still.box.tvNext(); still.esc();
  assert.equal(still.saves.length, 0);
  // a picture chosen in the window waits the same way
  assert.match(lift(STUDIO, 'tvWords'), /home\.src = path; keepSoon\(\); tvWords\(''\);/);
});

test('a design as it is on the TVs is not published again after a reload; a changed one is', async () => {
  const doc = whole('checkin', 'Desk', 'a');
  const copy = JSON.parse(JSON.stringify(doc));
  const run = async (version) => {
    const step = tvStep(doc, TVS(), { readPublished: () => ({ a: { version, document: copy } }) });
    step.box.cloud.docs.a = { published: { version: 3 } };
    assert.equal(await step.box.publishOnce(), true);
    return step.sent.length;
  };
  doc.updatedAt = '2026-12-20T10:00:00.000Z';
  assert.equal(await run(3), 0);
  assert.equal(await run(2), 1, 'another computer published since');
  doc.modules[0].layout.x += 1;
  assert.equal(await run(3), 1);
  // published from this page; then a colleague puts another version on the TVs
  const step = tvStep(doc, TVS());
  await step.box.publishOnce(); await step.box.publishOnce();
  assert.equal(step.sent.length, 1);
  step.box.cloud.docs.a.published = { version: 2 };
  await step.box.publishOnce();
  assert.equal(step.sent.length, 2, 'theirs is on the TVs, not this one');
});

test('"Send the change" names the TVs that show it now, not those of when the page was opened; on none of them it says so and sends nothing', async () => {
  const shows = (codes) => Object.fromEntries(Object.entries(TVS()).map(([code, tv]) => [code, codes.includes(code) ? { ...tv, board: 'checkin', design: 'a' } : tv]));
  const send = async (before, now, read) => {
    const doc = whole('checkin', 'Desk', 'a'), step = tvStep(doc, now, Object.assign({ view: 'start', updateSaveState() {}, putOnTv(again) { step.box.tv.send = again === true; step.box.tvNext(); } }, read));
    step.box.cloud.docs.a = { id: 'a', updatedAt: 9, published: { version: 1, publishedAt: 1 } };
    step.box.cloud.screens = Object.entries(before).map(([code, tv]) => Object.assign({ code, airport: 'YQM' }, tv));
    step.dialog.showModal(); step.box.tv.send = true;
    step.box.tvSend(); for (let i = 0; i < 12; i++) await soon();
    return step;
  };
  let step = await send(shows(['GATE44']), shows(['GATE44', 'DESK24']));
  assert.deepEqual([step.title(), step.sent.length], ['Done', 1]); assert.match(step.says(), /The TVs show the change within about a minute\./);
  step = await send(shows(['GATE44', 'DESK24']), shows(['DESK24']));
  assert.match(step.says(), /Porter desk shows the change within about a minute\./);
  step = await send(shows(['GATE44']), TVS());
  assert.deepEqual([step.title(), step.sent.length], ['No TV shows it now', 0]);
  step.button('Put it on the board').click(); for (let i = 0; i < 6; i++) await soon();
  assert.equal(step.title(), 'Which TV?');
  // the list cannot be read just now: the change goes out all the same, to the TVs the page knows of
  step = await send(shows(['GATE44']), shows(['GATE44']), { cloudRefusal: () => 'not read', api: () => soon().then(() => ({ status: 503, data: {} })) });
  assert.equal(step.title(), 'Done'); assert.match(step.says(), /Gate 4 shows the change/);
});

// ═══ THE BOARD OF THE AIRPORT ON THE WEBSITE (v24283) ═══════════════════════
// A design made on the real board: the website is the first choice of the
// window, published once and then set (POST .../main); Done names the website
// and the TVs with no design of their own; taken off the same way.
const boardDoc = (family, name, id) => Object.assign(whole(family, name, id), { base: 'board', changes: { v: 1 }, modules: [] });
function siteStep(answers) {
  const step = tvStep(boardDoc('fids', 'Flight list', 'flight-list'), TVS(), { updateSaveState() { step.box.stateDrawn = (step.box.stateDrawn || 0) + 1; } });
  const screensApi = step.box.api;
  step.box.api = function (method, url, body) {
    if (!/\/main$/.test(url)) return screensApi(method, url, body);
    step.sent.push([method + ' ' + url, plain(body)]);
    const a = answers.shift() || { status: 200, data: { boardDesigns: body.on ? { fids: 'flight-list' } : {} } };
    return soon().then(() => a);
  };
  return step;
}

test('a design on the real board: the website is picked first, published once, then set; Done names the website and the TVs with no design', async () => {
  const step = siteStep([]);
  step.box.tvNext(); await soon();
  assert.equal(step.title(), 'Where should it show?');
  assert.match(step.says(), /^Where should it show\? The YQM board on the website and every TV that has no design of its own Or on one TV: /);
  assert.equal(step.$('#easyDialogBody [data-tv-site]').attrs['aria-pressed'], 'true', 'the website is the one picked');
  assert.match(step.says(), /Departures hall Shows the flight list now/);
  // a TV picked instead, and the website again
  step.$('#easyDialogBody [data-tv-code="HALL22"]').click();
  assert.ok(step.has('Put it on Departures hall'));
  step.$('#easyDialogBody [data-tv-site]').click();
  const go = step.button('Put it on the website');
  go.click(); go.click();
  for (let i = 0; i < 6; i++) await soon();
  assert.deepEqual(step.sent, ['publish', ['POST /api/studio/designs/YQM/flight-list/main', { on: true }]], 'published, then put on the website, once');
  assert.equal(step.title(), 'Done');
  assert.match(step.says(), /The YQM board on the website shows it within about a minute\. So does every TV of YQM without its own design\./);
  assert.ok(step.box.stateDrawn >= 1, 'the start page and the line under the name are drawn again');
  assert.equal(step.$('#easyDialogBody a').attrs.href, '../fids?ap=YQM', 'Look at it: the website board, as anyone sees it');
  // the next time: it is there; a TV with no design shows it from the website
  step.box.tvWhich('');
  assert.equal(step.$('#easyDialogBody [data-tv-site]').disabled, true);
  assert.match(step.says(), /The YQM board on the website On the website now/);
  assert.match(step.says(), /Departures hall Shows this design now, from the website/);
  step.button('Take it off the website').click();
  assert.equal(step.title(), 'Take it off the website?');
  assert.match(step.says(), /The YQM board on the website goes back to its usual look\. Your design is kept\./);
  step.button('Take it off the website').click();
  for (let i = 0; i < 4; i++) await soon();
  assert.deepEqual(step.sent.slice(2), [['POST /api/studio/designs/YQM/flight-list/main', { on: false }]]);
  assert.equal(step.title(), 'Done');
  assert.match(step.says(), /shows its usual look within about a minute\. Your design is kept\./);
  assert.deepEqual(plain(step.box.cloud.boardDesigns), {});
});

// A design that is on the website, opened from the list of the airport: the
// working copy and the published one are read from the server, as they are.
function onSite(change) {
  const step = siteStep([]), doc = step.box.documentModel, then = plain(doc), rest = step.box.api;
  change(doc);
  step.box.cloud.docs[doc.id] = { id: doc.id, name: doc.name, family: doc.family, updatedAt: 100, published: { version: 3, publishedAt: 100 } };
  step.box.cloud.boardDesigns = { fids: doc.id };
  // what was changed a moment ago waits to be saved
  step.box.sendWaitingSave = () => { step.sent.push('save'); return soon().then(() => { step.box.cloud.docs[doc.id].updatedAt = 200; return true; }); };
  step.box.api = (method, url, body) => (method === 'GET' && /\/api\/studio\/(designs|live)\//.test(url)
    ? soon().then(() => ({ status: 200, data: /live/.test(url) ? { version: 3, document: Object.assign(plain(then), { status: 'published' }) } : { document: plain(doc) } })) : rest(method, url, body));
  return step;
}
const wait = async (n) => { for (let i = 0; i < n; i++) await soon(); };

test('on the website already and changed since: the green button sends the change to the website; the same as there, the website is no choice', async () => {
  const step = onSite((doc) => { doc.changes.band = '#1a5c8a'; });
  step.box.tvNext(); await wait(6);
  assert.equal(step.title(), 'Where should it show?');
  assert.match(step.says(), /The YQM board on the website The website shows the older version\. Or on one TV:/);
  assert.doesNotMatch(step.says(), /On the website now/);
  const row = () => step.$('#easyDialogBody [data-tv-site]');
  assert.deepEqual([row().disabled, row().attrs['aria-pressed']], [false, 'true'], 'picked, and it can be');
  assert.ok(step.has('Take it off the website'), 'it can still be taken off');
  // a TV picked instead, and the website again
  step.$('#easyDialogBody [data-tv-code="HALL22"]').click();
  assert.ok(step.has('Put it on Departures hall')); assert.equal(row().attrs['aria-pressed'], 'false');
  row().click();
  step.button('Update the website').click();
  assert.ok(step.$$('button').every((b) => b.disabled), 'a second press while it is sent does nothing');
  await wait(8);
  assert.deepEqual(step.sent, ['save', 'publish'], 'the change was saved before the window said anything, then published once; it is not put there a second time');
  assert.equal(step.title(), 'Done');
  assert.match(step.says(), /The website shows the change within about a minute\./);
  // no change since: nothing to send, so a TV is what is left to pick
  const same = onSite(() => {});
  same.box.tvNext(); await wait(6);
  assert.match(same.says(), /The YQM board on the website On the website now/);
  assert.equal(same.$('#easyDialogBody [data-tv-site]').disabled, true);
  assert.equal(same.button('Put it on a TV').disabled, true);
  // a new name alone is no change of the board; a copy that cannot be read claims nothing
  const named = onSite((doc) => { doc.name = 'Winter list'; });
  named.box.tvNext(); await wait(6); assert.match(named.says(), /On the website now/);
  const unread = onSite((doc) => { doc.changes.band = '#1a5c8a'; }), api = unread.box.api;
  unread.box.api = (method, url, body) => (/\/live\//.test(url) ? Promise.resolve({ status: 503, data: {} }) : api(method, url, body));
  unread.box.tvNext(); await wait(6); assert.match(unread.says(), /On the website now/);
  // put on one TV, the change is on the website too: there is one published copy
  const tv = onSite((doc) => { doc.changes.band = '#1a5c8a'; });
  tv.box.tvNext(); await wait(6);
  tv.$('#easyDialogBody [data-tv-code="HALL22"]').click(); tv.button('Put it on Departures hall').click(); await wait(8);
  assert.equal(tv.title(), 'Done');
  assert.match(tv.says(), /Departures hall shows it within about a minute\. So does the website\./);
  tv.box.cloud.boardDesigns = {}; tv.box.tvDone({ code: 'HALL22', name: 'Departures hall', board: 'fids', gate: '' }, 'Departures hall');
  assert.doesNotMatch(tv.says(), /website/, 'a design that is only on TVs says nothing of it');
});

test('Delete says that the website shows the design, and after it the page knows that it does not any more', async () => {
  const step = onSite(() => {}), id = 'flight-list';
  Object.assign(step.box, { yourDesigns: () => [{ id, name: 'Flight list' }], matesOf: () => [], createdHere: {}, writeDocuments() {}, loadDocuments: () => [], toast() {} });
  vm.runInContext(['askDelete', 'removeDesign'].map((n) => lift(STUDIO, n)).join('\n'), step.box);
  const HALL = { code: 'HALL22', name: 'Departures hall', airport: 'YQM', board: 'fids', gate: '', design: '' };
  step.box.cloud.screens = [HALL];
  step.box.askDelete(id);
  assert.match(step.says(), /^Delete “Flight list”\? The YQM board on the website shows it now\. It goes back to its usual look\. The design is gone for good\. Keep it Delete$/);
  step.box.cloud.screens = [Object.assign({}, HALL, { design: id })];
  step.box.askDelete(id);
  assert.match(step.says(), /usual look\. Departures hall shows it now and goes back to the flight list\. The design is gone for good\./, 'the website first, then the TVs');
  step.box.cloud.screens = [HALL]; step.box.cloud.boardDesigns = { fids: id, gids: 'gate-look' };
  assert.equal(step.box.showsNow(HALL, 'another'), 'Shows “Flight list” now, from the website');
  step.box.documentModel = Object.assign({}, step.box.documentModel, { id: 'another' });
  step.box.api = (method, url) => { assert.equal(method + ' ' + url, 'DELETE /api/studio/designs/YQM/flight-list'); return Promise.resolve({ status: 200, data: { success: true } }); };
  assert.equal(await step.box.removeDesign(id), '');
  assert.deepEqual(plain(step.box.cloud.boardDesigns), { gids: 'gate-look' }, 'the other kinds of board stay');
  assert.equal(step.box.showsNow(HALL, 'another'), 'Shows the flight list now');
  // one that is not on the website says nothing of it
  step.box.cloud.docs.other = {}; step.box.yourDesigns = () => [{ id: 'other', name: 'Other' }];
  step.box.askDelete('other'); assert.doesNotMatch(step.says(), /website/);
});

test('the website says no: the reason in one sentence, the design kept; an ended sign-in is asked again; a design drawn on a blank screen gets the TVs only', async () => {
  const no = siteStep([{ status: 409, data: { error: 'Publish the design first' } }]);
  no.box.tvNext(); await soon();
  no.button('Put it on the website').click();
  for (let i = 0; i < 6; i++) await soon();
  assert.equal(no.title(), 'Where should it show?');
  assert.match(no.says(), /The design is saved\. It was not put on the website: Publish the design first\./);
  const ended = siteStep([{ status: 401, data: {} }]);
  let again = 0; ended.box.refreshCloud = () => { again++; return Promise.resolve(); };
  ended.box.tvNext(); await soon();
  ended.button('Put it on the website').click();
  for (let i = 0; i < 6; i++) await soon();
  assert.equal(again, 1, 'the sign-in is read again, and the window goes on from there');
  // a design drawn on a blank screen is not a board: the TVs, as before
  const canvas = tvStep(whole('fids', 'Hall', 'hall'), TVS());
  canvas.box.tvNext(); await soon();
  assert.equal(canvas.title(), 'Which TV?');
  assert.equal(canvas.$('#easyDialogBody [data-tv-site]'), null);
});

test('the start page tags the design on the website, and says when the website shows an older version', () => {
  const start = lift(STUDIO, 'renderStart');
  assert.match(start, /const site = !checking && onWebsite\(entry\.id\), siteOld = site && siteBehind\(entry\.id\);/);
  assert.match(start, /<small class="easy-site">On the website<\/small>/);
  assert.match(start, /SITE_OLDER/); assert.match(start, /SITE_UPDATE/);
  // the line under the name: the website first, the TVs after
  const doc = boardDoc('fids', 'Flight list', 'flight-list');
  const s = saver(doc, { siteBehind: () => true, tvsBehind: () => [] });
  s.box.updateSaveState();
  assert.equal(s.$('#easyBehind').hidden, false);
  assert.deepEqual([s.$('#easyBehindText').textContent, s.$('#easyBehindGo').textContent], ['The website shows the older version.', 'Update the website']);
  const none = saver(doc, { siteBehind: () => false, tvsBehind: () => [] });
  none.box.updateSaveState();
  assert.equal(none.$('#easyBehind').hidden, true);
});

// ═══ NOTHING IS LOST ══════════════════════════════════════════════════════

// a save as the Studio makes it, with the list of designs in a store
function saver(doc, given) {
  const p = page(), store = {}, said = [], sent = [];
  const local = { list: given && given.local || [] };
  const box = studio(['saveDraft', 'captureHistory', 'documentSnapshot', 'lookOnly', 'ownCopy', 'newId', 'freshName', 'yourDesigns', 'copyHereIsNewest', 'syncedTimes', 'markSynced', 'changedHere', 'noteChange', 'settleOpenDocument', 'updateSaveState',
    'notKept', 'refusedSave', 'nowKept', 'notKeptLine', 'cloudSave', 'readyForCloud', 'scheduleCloudSave', 'sendWaitingSave', 'keepNow'], ['HISTORY_LIMIT', 'SYNCED_KEY', 'CHANGED_KEY', 'SAVE_DELAY_MS', 'SAVE_AGAIN_MS', 'KEPT_HERE', 'SITE_OLDER', 'SITE_UPDATE'], Object.assign({
    $: p.$, documentModel: doc, view: 'simple', historyUndo: [], historyRedo: [], historySnapshot: null, keepTimer: null, cloudTimer: null, createdHere: {}, hushed: false,
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
    cloud: { signedIn: true, canChange: true, docs: {}, refused: {}, error: '', saving: false },
    loadDocuments: () => local.list, writeDocuments: (list) => { local.list = list; },
    persistDraft() { local.list = local.list.filter((d) => d.id !== box.documentModel.id).concat([plain(box.documentModel)]); return true; },
    toast: (t) => said.push(t), nameAddress: (id) => said.push('address ' + id), updateHistoryButtons() {}, renderAccount() {}, renderStart() { said.push('start'); }, wordsToMaps: (d) => d,
    movePastedLogo: () => Promise.resolve(true), pastedPicture: () => false, adoptZone() {}, adoptDocument(next) { box.documentModel = next; said.push('replaced'); },
    api(method, url, body) { sent.push(method + ' ' + url); return Promise.resolve(box.answer(method, body)); }, answer: () => ({ status: 200, data: { updatedAt: 5 } }),
    // no test waits: what would go later is asked for by hand
    setTimeout: (f, ms) => { box.later = { f, ms }; return 1; }, clearTimeout() { box.later = null; }
  }, given));
  vm.runInContext('documentSnapshot();', box);
  box.historySnapshot = box.documentSnapshot();
  p.$('#easyName').value = p.$('#easyName').value = doc.name;
  return Object.assign(p, { box, said, sent, local, store });
}

test('a change that waits its moment is not called saved: it says so from the change until the server has it', async () => {
  const doc = design('gids', 'Gate', 'a'), s = saver(doc); s.box.cloud.docs.a = { id: 'a', name: 'Gate', updatedAt: 1 };
  s.box.updateSaveState(); assert.equal(s.$('#easySaved').textContent, 'Saved');
  doc.canvas.background = '#123456'; s.box.saveDraft(); assert.equal(s.$('#easySaved').textContent, 'Saving…'); assert.deepEqual(s.sent, [], 'nothing has gone yet');
  await s.box.sendWaitingSave(); assert.equal(s.$('#easySaved').textContent, 'Saved'); assert.equal(s.sent.length, 1);
});

test('two saves on their way at once: nothing is called saved, and nothing is cleared away, before the second is answered', async () => {
  const doc = design('fids', 'Hall left', 'a'), waits = [], asked = [];
  const s = saver(doc, { view: 'start', dropUnchanged() { asked.push(s.box.cloud.saving); } });
  s.box.cloud.saving = 0;
  s.box.answer = () => new Promise((go) => waits.push(go));
  const both = [s.box.cloudSave(doc), s.box.cloudSave(doc)];
  await soon(); await soon();
  assert.deepEqual([waits.length, s.box.cloud.saving], [2, 2]);
  waits[0]({ status: 200, data: { updatedAt: 5 } }); await both[0];
  assert.equal(s.box.cloud.saving, 1, 'the second is still on its way');
  s.box.updateSaveState(); assert.equal(s.$('#easySaved').textContent, 'Saving…');
  waits[1]({ status: 503, data: {} }); await both[1];
  assert.equal(s.box.cloud.saving, 0, 'a save that was refused is over too');
  assert.deepEqual(asked, [1], 'asked after the first, while one is on its way (dropUnchanged waits)');
});

test('a design opened on a TV from the start page keeps its name: the name field has it only while it is on screen', () => {
  
  const s = saver(design('fids', 'Hall left', 'a'), { view: 'start' });
  for (const left of ['', 'YQM Departures · Master', 'Another one']) { s.$('#easyName').value = left; s.box.saveDraft(); assert.equal(s.box.documentModel.name, 'Hall left'); }
  s.box.view = 'simple';
  s.$('#easyName').value = 'Hall right'; s.box.saveDraft();
  assert.equal(s.box.documentModel.name, 'Hall right');
  s.$('#easyName').value = '  '; s.box.saveDraft();
  assert.equal(s.box.documentModel.name, 'Untitled display');
});

test('what somebody who may only look changes becomes a copy of their own, named so; the airport\'s stays', () => {
  const doc = design('fids', 'Airport hall', 'a');
  const s = saver(doc, { cloud: { signedIn: true, canChange: false, docs: { a: { id: 'a', name: 'Airport hall', family: 'fids', updatedAt: 5 } }, refused: {}, error: '' }, local: [plain(doc)] });
  s.box.saveDraft();
  assert.equal(s.box.documentModel.id, 'a', 'looking alone makes no copy');
  assert.equal(s.$('#easySaved').textContent, 'Look only');
  assert.equal(s.$('#easySaved').classes['is-look'], true);
  doc.canvas.background = '#123456';
  s.box.saveDraft();
  const mine = s.box.documentModel;
  assert.notEqual(mine.id, 'a');
  assert.deepEqual([mine.name, s.$('#easyName').value], ['Airport hall copy', 'Airport hall copy']);
  assert.deepEqual(s.said, ['address ' + mine.id, 'You can look at “Airport hall”, not change it. Your changes are in “Airport hall copy”, on this computer.']);
  assert.equal(s.$('#easySaved').textContent, 'Saved on this computer');
  assert.deepEqual(plain(s.local.list.map((d) => [d.id, d.canvas.background])), [[mine.id, '#123456']], 'the airport\'s own copy is read again, as it was');
  assert.ok(s.box.historyUndo.every((step) => JSON.parse(step).id === mine.id), 'a step back stays in the copy');
  assert.deepEqual(s.sent, []);
  doc.canvas.background = '#222222'; s.box.saveDraft();
  assert.equal(s.box.documentModel.id, mine.id, 'one copy, not one at each change');
  assert.match(lift(STUDIO, 'tvNext'), /cloud\.docs\[documentModel\.id\] \? '' : ' Your design is kept on this computer\.'/, 'and the TV window says kept only of what is');
});

test('a change made before the sign-in was read is kept as a copy too, not replaced by the airport\'s', async () => {
  const run = async (changed) => {
    const doc = design('fids', 'Airport hall', 'a');
    const s = saver(doc, { cloud: { signedIn: false, canChange: false, docs: {}, refused: {}, error: '' } });
    s.box.markSynced(doc, 5);
    if (changed) doc.canvas.background = '#123456';
    s.box.saveDraft();
    Object.assign(s.box.cloud, { signedIn: true, docs: { a: { id: 'a', name: 'Airport hall', family: 'fids', updatedAt: 6 } } });
    const theirs = design('fids', 'Airport hall', 'a'); theirs.canvas.background = '#ffffff';
    s.box.answer = () => ({ status: 200, data: { document: theirs, updatedAt: 6 } });
    await s.box.settleOpenDocument();
    return [s.box.documentModel.name, s.box.documentModel.canvas.background, s.said.includes('replaced')];
  };
  assert.deepEqual(await run(true), ['Airport hall copy', '#123456', false]);
  assert.deepEqual(await run(false), ['Airport hall', '#ffffff', true], 'nothing changed here: the newer copy of the airport opens');
});

test('not saved says why and what happens to the work, under the bar; what another try can mend is sent again', async () => {
  const s = saver(design('fids', 'Hall', 'a'));
  const refuse = async (answer) => { s.box.answer = () => answer; s.box.later = null; await s.box.cloudSave(); return [s.$('#easyProblem').hidden, s.$('#easyProblemText').textContent, s.$('#easyProblemGo').hidden, s.$('#easyProblemGo').textContent, !!s.box.later]; };
  assert.deepEqual(await refuse({ status: 400, data: { error: 'The name has markup or a script in it. Type plain words only.' } }),
    [false, 'Not saved for YQM: the name has markup or a script in it. Type plain words only. Your work is kept on this computer.', true, 'Try now', false]);
  assert.equal(s.$('#easySaved').textContent, 'Not saved');
  assert.deepEqual(await refuse({ status: 0, data: {} }), [false, 'Not saved for YQM: the server did not answer. Your work is kept on this computer, and is sent again by itself.', false, 'Try now', true]);
  assert.equal(s.box.later.ms, s.box.SAVE_AGAIN_MS);
  assert.deepEqual(await refuse({ status: 401, data: {} }), [false, 'Not saved for YQM: your sign-in has ended. Your work is kept on this computer. Sign in again to save it.', false, 'Sign in', false]);
  // a design the airport never had is sent again at the next change (it has no copy there yet)
  s.box.scheduleCloudSave();
  assert.ok(s.box.later, 'a refused design waits for its next try');
  s.box.answer = () => ({ status: 200, data: { updatedAt: 9 } });
  await s.box.sendWaitingSave();
  assert.deepEqual([s.$('#easyProblem').hidden, s.$('#easySaved').textContent, plain(s.box.cloud.refused)], [true, 'Saved', {}]);
  // the second in line, refused while another is open, says it on its card
  s.box.answer = () => ({ status: 400, data: { error: 'The name has markup or a script in it.' } });
  await s.box.cloudSave(design('bids', 'Belt <b>', 'b'));
  assert.equal(s.$('#easyProblem').hidden, true, 'not said of the one that is open');
  assert.equal(s.box.cloud.refused.b.why, 'the name has markup or a script in it');
  assert.match(lift(STUDIO, 'renderStart'), /cloud\.refused\[entry\.id\] \? '<p class="easy-why">' \+ escapeHTML\(iata \+ ' did not keep it: '/);
  assert.match(STUDIO, /addEventListener\('online', function \(\) \{ if \(cloud\.refused\[documentModel\.id\] && cloudTimer\) sendWaitingSave\(\); \}\)/);
  assert.match(HTML, /<p class="easy-problem" id="easyProblem" role="alert" hidden>/);
  assert.match(CSS, /\.easy-bar\{[^}]*display:flex;flex-wrap:wrap/, 'whole, on a line of its own');
});

test('a check-in message: the sentence first, the words after it on the same line, and each says what an empty one shows, as the TV draws it', () => {
  const doc = design('checkin', 'A', 'a');
  const part = doc.modules.find((m) => m.type === 'passenger-message');
  const box = panelBox(doc);
  const panel = () => box.partControls(part).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
  doc.modules = [part];
  const drawn = () => Render.canvasHTML(doc, { airport: doc.airport, family: doc.family, canvas: doc.canvas, language: 'en', direction: 'ltr', rows: { departures: [], arrivals: [] }, clock: { time: '10:10', date: 'Sunday, December 20', minutes: 610 } });
  part.props = {};
  assert.match(panel(), /^ ?Message .*Empty: it says Welcome, in all 9 languages\..*More words after it .*Empty: only Welcome shows\./);
  assert.match(drawn(), /Welcome/);
  assert.doesNotMatch(drawn(), /Sunday, December 20/, 'the date stands in the band, not here');
  part.props = { body: nine('Bags at counter 3') };
  assert.match(panel(), /^ ?Message .*Empty: only the words below show\./);
  assert.match(drawn(), /Bags at counter 3 en/);
  assert.doesNotMatch(drawn(), /Welcome/, 'the words below alone');
  part.props = { title: nine('Passport ready'), body: nine('Bags at counter 3') };
  assert.match(drawn(), /Passport ready en · Bags at counter 3 en/, 'one line, the message first');
  part.props = { title: nine('Passport ready') };
  assert.match(panel(), /In every language of this screen\. .*More words after it .*Empty: only the message shows\./);
  assert.doesNotMatch(panel(), /usual words/);
  assert.match(drawn(), /Passport ready en/);
  assert.doesNotMatch(drawn(), /Sunday, December 20/, 'no date beside the sentence');
  assert.match(lift(STUDIO, 'bindEasyPanel'), /\$\$\('\[data-langs\]', box\)\.forEach/, 'both lines follow what is typed');
});

// ═══ IT FITS ══════════════════════════════════════════════════════════════

test('nothing is off to the side: no least width, side by side from 1000 px, one above the other under it', () => {
  assert.doesNotMatch(CSS, /(html|body|\.studio-app)[^{}]*\{[^}]*min-(width|height):\s*(7|11)\d\dpx/, 'the page has no least size');
  assert.doesNotMatch(CSS, /grid-template-columns:[^;}]*minmax\([6-9]\d\dpx/, 'the canvas gives way');
  const small = CSS.slice(CSS.indexOf('@media(max-width:999px)'));
  assert.match(small, /\.studio-workspace,\.studio-main\{display:block\}/);
  assert.match(HTML, /<meta name="viewport" content="width=device-width, initial-scale=1">/);
});

// ═══ EVERY CONTROL DOES WHAT IT SAYS ══════════════════════════════════════

const ordered = (doc) => doc.modules.slice().sort((a, b) => a.order - b.order).map((m) => m.type);

test('a deleted part leaves nothing picked, so a second press deletes nothing else; the other looks forget it', () => {
  const doc = design('fids', 'A', 'a');
  const [head, table] = doc.modules;
  doc.scenes.push({ id: 'x', label: 'X', priority: 11, rule: { kind: 'none' }, overrides: {} });
  doc.scenes[1].overrides = { [table.id]: { enabled: false } };
  const said = [];
  const box = studio(['removeModule', 'overrideTargetScene'], [], { documentModel: doc, selectedScene: 'default', selectedModuleId: table.id, view: 'simple', renderEasyPanel() {}, renderCanvas() {}, saveDraft: (m) => said.push(m) });
  box.removeModule(table);
  assert.equal(box.selectedModuleId, null);
  assert.ok(doc.modules.length >= 2 && doc.modules.includes(head) && !doc.modules.includes(table));
  assert.ok(!(table.id in (doc.scenes[1].overrides || {})));
  assert.equal(said.length, 1);
  assert.match(lift(STUDIO, 'onKeyDown'), /event\.key === 'Delete' \|\| event\.key === 'Backspace'[\s\S]{0,80}removeModule\(module\)/);
});

test('one step back gives the panel the design it went back to, also with the cursor in a field', () => {
  const doc = design('fids', 'A', 'a');
  const calls = [];
  const box = studio(['restoreSnapshot'], [], { documentModel: doc, documentSnapshot: () => JSON.stringify(doc), historySnapshot: null, selectedModuleId: 'gone', selectedScene: 'default', persistDraft() { calls.push('kept here'); }, lookOnly: () => false, noteChange: (id, changed) => calls.push(id + ' ' + changed), scheduleCloudSave() { calls.push('for the airport'); }, render() { calls.push('render'); }, renderEasyPanel: (always) => calls.push(always), updateHistoryButtons() {} });
  box.restoreSnapshot(JSON.stringify(doc));
  assert.deepEqual(calls, ['kept here', 'a true', 'for the airport', 'render', true], 'a step back is a change, kept for the airport too');
  assert.equal(box.selectedModuleId, null, 'what is gone is not picked, and nothing is picked in its place');
});

test('the safe area is where the templates are: touching a part never makes it narrower', () => {
  const SAFE = /const SAFE_INSET = (\d+);/.exec(STUDIO)[1];
  for (const family of Object.keys(Schema.DISPLAY_FAMILIES)) {
    const doc = design(family, 'A', 'a');
    const box = studio(['clampLayout', 'moduleKeepsSafe'], ['SAFE_INSET'], { documentModel: doc, moduleDefinition: (m) => Schema.MODULE_REGISTRY[family].find((d) => d.type === m.type) });
    for (const m of doc.modules) assert.deepEqual(plain(box.clampLayout(m.layout, box.moduleKeepsSafe(m))), plain({ x: m.layout.x, y: m.layout.y, w: m.layout.w, h: m.layout.h }), family + ' ' + m.type);
  }
  assert.match(lift(STUDIO, 'onKeyDown'), /It is at the edge of the screen already\./, 'an arrow that cannot move it says so');
});



test('the airlines seen at the airport stand first in the list, each airline once', () => {
  const Examples = require('../fids-current/js/studio-examples.js');
  const list = (iata, now) => {
    const doc = design('checkin', 'A', 'a'); doc.airport.iata = iata;
    const html = studio(['airlineOptions', 'airlineChoices', 'airlinesOf', 'airlineKey'], ['MAIN_CODES'], { documentModel: doc, escapeHTML: Render.escapeHTML, window: Object.assign({}, SHARED, { OrionStudioExamples: Examples }) }).airlineOptions(now);
    return { html, codes: [...html.matchAll(/<option value="([A-Z0-9]{2})"/g)].map((m) => m[1]), groups: [...html.matchAll(/<optgroup label="([^"]+)">([\s\S]*?)<\/optgroup>/g)].map((m) => [m[1], [...m[2].matchAll(/value="([A-Z0-9]{2})"/g)].map((x) => x[1])]) };
  };
  const here = list('YQM', 'PD');
  assert.deepEqual(here.groups.map((g) => g[0]), ['At YQM', 'Every other airline']);
  assert.deepEqual(here.groups[0][1].slice().sort(), ['AC', 'PB', 'PD', 'TS', 'WS']);
  assert.equal(new Set(here.codes).size, here.codes.length, 'nobody is there twice');
  assert.equal((here.html.match(/ selected/g) || []).length, 1);
  // an airport the table does not know: one list, as long as before
  const far = list('ZZZ', null);
  assert.deepEqual(far.groups, []); assert.deepEqual(far.codes.slice().sort(), here.codes.slice().sort());
});

// Five lines said AIR CANADA, and the first of them gave a screen with no flights.
test('every name is in the airline list once, under one code of a known rule', () => {
  const Examples = require('../fids-current/js/studio-examples.js');
  const names = SHARED.FIDS_SHARED_AIRLINE, key = (code) => String(names[code]).trim().toLowerCase();
  const doc = design('checkin', 'A', 'a');
  const box = studio(['airlineOptions', 'airlineChoices', 'airlinesOf', 'airlineKey', 'noFlightsLine'], ['MAIN_CODES'], { documentModel: doc, escapeHTML: Render.escapeHTML, window: Object.assign({}, SHARED, { OrionStudioExamples: Examples }) });
  const flown = {};
  for (const code of box.airlinesOf('')) flown[code] = (flown[code] || 0) + 1;
  const kept = plain(box.airlineChoices(names, SHARED.FIDS_SHARED_OFF_BOARD, box.airlinesOf('')));
  assert.equal(new Set(kept.map((a) => a.name.toLowerCase())).size, kept.length, 'each name once');
  const codes = Object.keys(names).filter((code) => /^[A-Z0-9]{2}$/.test(code) && names[code] && !SHARED.FIDS_SHARED_OFF_BOARD.includes(code));
  assert.equal(kept.length, new Set(codes.map(key)).size, 'and no name is lost');
  const twice = {};
  for (const one of kept) {
    const all = codes.filter((code) => key(code) === one.name.toLowerCase());
    if (all.length < 2) continue;
    twice[one.name] = one.code;
    const most = Math.max(...all.map((code) => flown[code] || 0));
    if (most) assert.equal(flown[one.code], most, one.name + ': the code most of its flights carry');
    else assert.match(STUDIO.match(/const MAIN_CODES = (.*);/)[1], new RegExp("'" + one.code + "'"), one.name + ': no flight says which, so its main code is written down');
  }
  assert.deepEqual(twice, { 'AIR CANADA': 'AC', 'AIRASIA': 'AK', 'AMERICAN': 'AA', 'BRITISH AIRWAYS': 'BA', 'Chair Airlines': 'CS', 'DELTA': 'DL', 'LATAM': 'LA', 'NORWEGIAN': 'DY', 'PAL AIRLINES': 'PB', 'SKY AIRLINE': 'H2', 'TRANSAVIA': 'HV', 'WASAYA': 'WP' });
  // a design with another code of the name still opens on that name
  for (const code of ['QK', 'RV', 'ZX', '9L', 'Air Canada']) assert.match(box.airlineOptions(code), /<option value="AC" selected>AIR CANADA \(AC\)</, code);
  // one that does not fly here is said so, and can be picked
  assert.equal(box.noFlightsLine('LH'), 'We know no flight of this airline at YQM.');
  for (const none of ['AC', 'QK', '', null, '?']) assert.equal(box.noFlightsLine(none), '', String(none));
  doc.airport.iata = 'ZZZ';
  assert.equal(box.noFlightsLine('LH'), '', 'of an airport the table does not know nothing is said');
});

test('in a state, the counters and the airline of that state only', () => {
  const doc = design('checkin', 'A', 'a');
  const desk = doc.modules.find((m) => m.type === 'counter-status');
  desk.props = { counterFrom: 1, counterTo: 4, closedCounters: [2] };
  doc.scenes.push({ id: 'x', label: 'X', priority: 11, rule: { kind: 'none' }, overrides: {} });
  const scene = doc.scenes[1];
  const heard = {};
  const chip = { dataset: { counter: '2' }, addEventListener: (k, f) => { heard[k] = f; }, focus() {} };
  const box = studio(['bindCounters', 'counterRange', 'countersOf', 'commitProp', 'overrideTargetScene', 'overrideEntry'], ['COUNTERS_MOST'], {
    documentModel: doc, selectedScene: scene.id, effectiveModuleById: (id) => Render.effectiveModules(doc, scene.id).find((m) => m.id === id),
    $: () => null, $$: (sel) => (sel === '[data-counter]' ? [chip] : []) });
  box.bindCounters({}, desk, () => {});
  heard.click();
  assert.deepEqual(desk.props.closedCounters, [2], 'the design keeps its own');
  assert.deepEqual(plain(Render.effectiveModules(doc, scene.id).find((m) => m.id === desk.id).props.closedCounters), [], 'all open in the state');
});


test('the emergency starter is the red screen, its words whole in nine languages from the store', () => {
  const box = studio(['emergencyDocument', 'startDocument'], [], { airportContext: AIR, window: { BoardStrings: Strings } });
  const doc = box.emergencyDocument('Emergency');
  assert.equal(doc.canvas.background, '#7f1114');
  assert.deepEqual([...new Set(doc.modules.map((m) => m.type))], ['text']);
  for (const m of doc.modules) for (const l of NINE) assert.ok(m.props.text[l], l);
  assert.equal(doc.modules[1].props.text.fr, Strings.bs('followStaff', 'fr'));
  assert.ok(Schema.validateDocument(doc).valid);
  const blank = box.startDocument('fids', true, 'x');
  assert.equal(blank.modules.filter((m) => m.enabled !== false).length, 0);
});

test('a picture of this computer goes in the media library, for an Admin and for a Manager of the airport; anybody else is told what to do', async () => {
  const sent = [], said = [];
  const up = (cloud) => studio(['uploadPicture'], [], { cloud, toast: (t) => said.push(t), encodeURIComponent, mediaLibrary: [], documentModel: { airport: { iata: 'YQM' } }, cloudRefusal: () => '', api: (m, p) => { sent.push(m + ' ' + p); return Promise.resolve({ status: 200, data: { item: { url: '/x.png' } } }); } });
  const png = { type: 'image/png', size: 10 };
  assert.equal(await up({ signedIn: false }).uploadPicture(png, 'a'), '');
  assert.equal(await up({ signedIn: true, role: 'operator', canChange: false }).uploadPicture(png, 'a'), '');
  assert.equal(sent.length, 0); assert.equal(said.length, 2, 'and each is told what to do');
  assert.equal(await up({ signedIn: true, role: 'admin' }).uploadPicture(png, 'Sand & sea', 'background'), '/x.png');
  assert.deepEqual(sent, ['POST /api/media-library/upload?category=background&label=Sand%20%26%20sea']);
  // v24308 - a Manager: for the airport of the design, 10 MB at most, an SVG as a logo
  const manager = up({ signedIn: true, role: 'operator', canChange: true, kit: { logo: '', pictures: [] } });
  sent.length = said.length = 0;
  assert.equal(await manager.uploadPicture(png, 'A', 'background'), '/x.png');
  assert.equal(await manager.uploadPicture({ type: 'image/svg+xml', size: 10 }, 'B', 'background'), '/x.png');
  assert.equal(await manager.uploadPicture({ type: 'image/png', size: 11 * 1048576 }, 'C'), '');
  assert.deepEqual(sent, ['POST /api/media-library/upload?category=background&label=A&airport=YQM', 'POST /api/media-library/upload?category=airport-logo&label=B&airport=YQM']);
  assert.deepEqual(said, ['That picture is too big. It can be 10 MB at most.']);
});

test('the picture has its clock and its date in the language it is shown in, as the TV writes them', () => {
  const at = Date.parse('2026-12-20T18:05:00Z');
  const RealDate = Date;
  class FixedDate extends RealDate { constructor(...a) { super(...(a.length ? a : [at])); } static now() { return at; } }
  const words = { ...Strings, clockNow: (d) => d };
  const doc = design('fids', 'A', 'a');
  doc.airport.timezone = 'America/Moncton';
  const mine = studio(['clockNow'], [], { documentModel: doc, window: { BoardStrings: words }, Date: FixedDate }).clockNow;
  const tv = { documentModel: doc, BoardStrings: words, Date: FixedDate, sharedNow: (ms) => ms };
  vm.createContext(tv);
  vm.runInContext(lift(read('fids-current', 'js', 'studio-player.js'), 'clockNow') + '\nthis.clockNow = clockNow;', tv);
  for (const lang of NINE) assert.deepEqual(plain(mine(lang)), plain(tv.clockNow(lang)), lang);
  assert.equal(mine('en').time, '2:05pm');
  assert.equal(mine('fr').time, '14:05');
  assert.match(mine('fr').date, /dimanche 20 décembre/);
  assert.equal(mine('en').minutes, 14 * 60 + 5);
  assert.match(lift(STUDIO, 'renderContext'), /clock: clockNow\(language\.code\)/);
});

// ═══ WHAT THE SECOND EDITOR HAD, IN ITS NEW PLACE ═════════════════════════
// The page had a second, full editor behind a button. Everything in it that a
// person used is on the one page now; the rest is gone. (The same things with a
// real mouse, a TV and a server: tests/studio-one-editor.test.js.)

test('there is one editor: nothing of the second one is on the page or in its script, and what it kept in a browser is taken away', () => {
  for (const name of ['studio-pilot.css', 'studio-sections.css']) { assert.ok(!fs.existsSync(path.join(ROOT, 'fids-current', 'css', name)), name); assert.ok(!HTML.includes(name), name); }
  const seen = STUDIO.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/[^\n]*/g, '') + HTML;
  assert.doesNotMatch(seen, /More tools|Simple view|'full'|data-section=|data-tab=|rail-item|bottom-tools|studio-toolbar|id="studio(?:Simple|Snap|Grid|Safe|Zoom|Forward|Backward|Scenes|Inspector|Modules|Publish|Cloud|Rules|Flights)/);
  for (const gone of ['renderInspector', 'bindInspector', 'renderModulesPane', 'renderTemplateWorkspace', 'renderAssetWorkspace', 'renderDisplaysWorkspace', 'renderScenes', 'showSection', 'publishReview', 'rememberedView', 'templateDocument', 'shiftSelected', 'alignedLayout']) assert.ok(!FUNCTIONS.has(gone), gone);
  assert.doesNotMatch(seen, /coming soon|arrives? (?:with|in) |will connect|publishing phase|next phase|Validation<\/|Create a module/i, 'no promise, no stand-in');
  // the choice of the second editor, and a step of 50 pixels picked there
  const kept = { 'orion_studio_view:v1': 'full', 'orion_studio_snap:v1': '50', 'orion_studio_documents:v1:yqm': '[]' };
  const line = /\n  try \{ \['orion_studio_view:v1'[^\n]*\n/.exec(STUDIO);
  assert.ok(line, 'it is done as the page opens');
  vm.runInNewContext(line[0], { localStorage: store(kept) });
  assert.deepEqual(Object.keys(kept), ['orion_studio_documents:v1:yqm']);
  assert.ok(line.index < STUDIO.indexOf('let documentModel = loadDraft();'));
  // only two views there are
  assert.deepEqual([...new Set([...STUDIO.matchAll(/showView\('([a-z]+)'\)/g)].map((m) => m[1]))].sort(), ['simple', 'start']);
});

test('the two slim cards make the red screen and the empty one; no card makes a kind that is gone', () => {
  assert.match(HTML, /<button type="button" class="easy-kind easy-slim" id="easyEmergency">[\s\S]*?<button type="button" class="easy-kind easy-slim" id="easyBlank">/);
  const cards = {};
  const box = studio(['drawSlimCards'], [], { airportContext: AIR, window: { BoardStrings: Strings }, $: (id) => (cards[id] = cards[id] || {}), pictureOf: (doc) => '[' + doc.modules.length + ' ' + (doc.canvas.background || '') + ']' });
  box.drawSlimCards();
  assert.deepEqual([cards['#easyEmergency'].innerHTML, cards['#easyBlank'].innerHTML], ['[3 #7f1114]<span><strong>Emergency screen</strong><small>Red. It says: follow the staff.</small></span>', '[0 ]<span><strong>Empty screen</strong><small>Put on it what you want.</small></span>']);
  // a new screen is one of four kinds, and has the usual look alone
  assert.deepEqual(Object.keys(Schema.DISPLAY_FAMILIES), ['fids', 'gids', 'bids', 'checkin']);
  for (const doc of [box.emergencyDocument('E'), box.startDocument('fids', true, 'B'), box.startDocument('checkin', false, 'C')]) assert.deepEqual(doc.scenes.map((s) => s.id), ['default'], doc.name);
  assert.equal(Schema.newDocument({ family: 'baggage' }).family, 'fids', 'no new baggage office');
  for (const family of ['fids', 'gids', 'bids']) assert.equal(box.startDocument(family, false, 'A').base, 'board', family + ': the real board, never the old drawing of one');
  // one that was saved is named, and can only be copied off the list or deleted
  assert.equal(Schema.isRetired('baggage'), true); assert.equal(Schema.isRetired('checkin'), false); assert.equal(Schema.familyLabel('baggage'), 'Baggage office');
});

// the panel of one part of a drawn screen, with the folds closed
const panelOf = (type, props, family, more) => {
  const doc = design(family || 'fids', 'A', 'a');
  const module = Schema.normalizeModule({ type, order: 50, props: props || {}, layout: { x: 10, y: 20, w: 30, h: 40 } }, family || 'fids', 50);
  doc.modules.push(module);
  return studio(['partControls'], [], Object.assign({ documentModel: doc, escapeHTML: Render.escapeHTML, window: SHARED, languageLine: () => '', foldsOpen: {}, cloud: {}, $: () => null }, more)).partControls(module);
};
const pressed = (html, choice) => [...html.matchAll(new RegExp('data-choice="' + choice + '" data-value="([^"]+)" aria-pressed="(true|false)"[^>]*>([^<]*)<', 'g'))].map((m) => [m[1], m[3], m[2] === 'true']);

test('words: how thick, and how they line up; a clock: its date and 24 hours; a picture: all of it, or the whole place filled', () => {
  assert.deepEqual(pressed(panelOf('text'), 'weight'), [['400', 'Thin', false], ['700', 'Normal', true], ['900', 'Bold', false]]);
  assert.deepEqual(pressed(panelOf('text', { weight: 800, align: 'right' }), 'weight').filter((x) => x[2]).map((x) => x[1]), ['Normal'], 'a thickness of the second editor is the nearest one');
  assert.deepEqual(pressed(panelOf('text', { align: 'right' }), 'align'), [['left', 'Left', false], ['center', 'Middle', false], ['right', 'Right', true]]);
  const on = (html, name) => new RegExp('data-onoff="' + name + '" aria-checked="(true|false)"').exec(html)[1];
  assert.deepEqual([on(panelOf('clock'), 'showDate'), on(panelOf('clock'), 'clock24'), on(panelOf('clock', { showDate: false, clock24: true }), 'showDate'), on(panelOf('clock', { showDate: false, clock24: true }), 'clock24')], ['true', 'false', 'false', 'true']);
  assert.deepEqual(pressed(panelOf('image'), 'fit'), [['contain', 'Show all of it', true], ['cover', 'Fill the place', false]]);
  assert.equal(pressed(panelOf('image', { fit: 'cover' }), 'fit')[1][2], true);
  // the usual answer is not written in a design, the other one is
  const box = studio(['commitChoice'], [], { documentModel: design('fids', 'A', 'a') }), module = { id: 'm', props: {} };
  box.commitChoice(module, 'align', 'right', 'left'); box.commitChoice(module, 'showDate', false, true); box.commitChoice(module, 'fit', 'cover', 'contain');
  assert.deepEqual(module.props, { align: 'right', showDate: false, fit: 'cover' });
  box.commitChoice(module, 'align', 'left', 'left'); box.commitChoice(module, 'showDate', true, true); box.commitChoice(module, 'fit', 'contain', 'contain');
  assert.deepEqual(module.props, {});
  // and the TV draws what the panel says
  const drawn = (type, props) => Render.moduleContent({ id: 'm', type, enabled: true, order: 1, props, layout: { x: 1, y: 1, w: 30, h: 20 } }, { language: 'en', languages: ['en'], clock: { time: '5:35pm', time24: '17:35', date: 'Sunday, December 20' }, rows: { departures: [], arrivals: [] }, weather: {}, nowMs: 0, airport: AIR });
  assert.match(drawn('clock', {}), /Sunday, December 20/); assert.doesNotMatch(drawn('clock', { showDate: false }), /December/); assert.match(drawn('clock', { clock24: true }), /17:35/);
});

test('"Comes on" is there where the screen has another look, or where a part comes on already, so it can be set back to At once', () => {
  assert.doesNotMatch(panelOf('text'), /Comes on/, 'one look, and nothing comes on: nothing to say');
  const fades = panelOf('text', { entrance: 'fade', entranceMs: 1500 });
  assert.deepEqual(pressed(fades, 'entrance'), [['none', 'At once', false], ['fade', 'Fading in', true], ['slide', 'Sliding up', false]]);
  assert.deepEqual(pressed(fades, 'entranceMs').filter((x) => x[2]).map((x) => x[1]), ['Slow']);
});

test('the exact place and size: pixels of the screen, the finish, and the edge, in a fold of their own', () => {
  const html = panelOf('box');
  assert.match(html, /<details class="easy-fold" data-fold="exact"><summary>Exact place and size<\/summary>/, 'closed until somebody opens it');
  assert.deepEqual([...html.matchAll(/data-place="([xywh])" value="(\d+)"/g)].map((m) => [m[1], m[2]]), [['x', '192'], ['y', '216'], ['w', '576'], ['h', '432']], '10, 20, 30 and 40 percent of 1920 by 1080');
  const slides = (type, props) => [...panelOf(type, props).matchAll(/data-slide="([a-z]+)" min="(-?\d+)" max="(\d+)" step="1" value="(-?\d+)"/g)].map((m) => m.slice(1).join(' '));
  assert.deepEqual(slides('box'), ['radius 0 20 0', 'opacity 0 95 0', 'skew -45 45 0']);
  assert.deepEqual(slides('image', { opacity: 40, radius: 6 }), ['radius 0 20 6', 'opacity 0 95 60'], 'see-through, the other way round from what the design keeps');
  assert.deepEqual(slides('text'), []);
  assert.deepEqual(pressed(panelOf('text', { surface: 'solid' }), 'surface'), [['none', 'Nothing', false], ['glass', 'Half dark', false], ['solid', 'Dark', true], ['colour', 'A colour', false], ['picture', 'A picture', false]]);
  // the numbers typed there are the place, kept inside the screen and, unless it may touch the edge, off its rim
  const { percentFromPx, clampLayout } = studio(['percentFromPx', 'clampLayout'], ['SAFE_INSET'], { documentModel: design('fids', 'A', 'a') });
  assert.equal(percentFromPx(960, 'x'), 50); assert.equal(percentFromPx(270, 'y'), 25); assert.equal(percentFromPx('', 'x'), 0);
  assert.deepEqual(plain(clampLayout({ x: 0, y: 95, w: 20, h: 20 }, true)), { x: 2, y: 78, w: 20, h: 20 });
  assert.deepEqual(plain(clampLayout({ x: 0, y: 95, w: 20, h: 20 }, false)), { x: 0, y: 80, w: 20, h: 20 });
  // v24330 - the counters and the band of the airline have their numbers too
  for (const type of ['airline-brand', 'counter-status']) { const doc = design('checkin', 'A', 'a'); assert.match(panelBox(doc).partControls(doc.modules.find((m) => m.type === type)), /data-place="x"/, type); }
});

test('something live goes into the words where the cursor is, and stands in nine languages by itself', () => {
  const groups = (family) => { const doc = design(family, 'A', 'a'); return [...studio(['liveList'], [], { documentModel: doc, foldsOpen: {} }).liveList('text').matchAll(/<p>([^<]+)<\/p>|data-live="([^"]+)"/g)].map((m) => m[1] || m[2]); };
  assert.deepEqual(groups('fids'), ['The next flight out', '{flight.flight}', '{flight.airline}', '{flight.city}', '{flight.place}', '{gate}', '{flight.time}', '{flight.status}', 'The list beside it', '{list.page}', 'The airport', '{airport.name}', '{date}', '{time}', '{weather.condition}', '{weather.temp}', '{language.next}']);
  assert.equal(groups('gids')[0], 'The next flight at the gate');
  assert.deepEqual(groups('bids').slice(0, 6), ['The next flight in', '{arrival.flight}', '{arrival.city}', '{arrival.belt}', '{arrival.time}', '{arrival.status}']);
  assert.deepEqual(groups('checkin').slice(0, 2), ['The airport', '{airport.name}']);
  // every one of them is filled in by the TV
  for (const token of new Set(['fids', 'bids'].flatMap(groups).filter((x) => x[0] === '{'))) assert.equal(Render.resolveTokens(token, { language: 'en', airport: AIR, clock: { time: '5:35pm', date: 'Sunday' }, weather: { key: 'wxClear', temperature: 2, unit: 'C' }, rows: { departures: [['AC 1', 'Toronto (YYZ)', '4', '5:50pm', 'Boarding']], arrivals: [['AC 2', 'Toronto (YYZ)', '2', '5:50pm', 'Landed']] } }).includes('{'), false, token);
  const said = [], { putLive, sameEverywhere, byItself, inNine } = studio(['putLive', 'sameEverywhere', 'byItself', 'inNine'], [], { toast: (m) => said.push(m), window: { BoardStrings: Strings, FIDS_SHARED_CITY: SHARED.FIDS_SHARED_CITY }, airportContext: AIR });
  const field = (value, at, more) => Object.assign({ value, dataset: at == null ? {} : { been: 'yes' }, selectionStart: at, selectionEnd: at, maxLength: -1, focus() {}, setSelectionRange(a) { this.at = a; } }, more);
  const one = field('Gate open', 4); assert.equal(putLive(one, '{gate}'), false); assert.equal(one.value, 'Gate {gate} open'); assert.equal(one.at, 11);
  const end = field('Welcome'); assert.equal(putLive(end, '{airport.name}'), true); assert.equal(end.value, 'Welcome {airport.name}', 'a field nobody was in yet: at the end');
  const full = field('12345', 5, { maxLength: 8 }); assert.equal(putLive(full, '{gate}'), false); assert.equal(full.value, '12345'); assert.deepEqual(said, ['There is no room for more words.']);
  assert.deepEqual(['{time}', '{gate} / {flight.time}', 'At {time}', '', '10:10'].map(sameEverywhere), [true, true, false, false, true]);
  assert.equal(byItself(inNine(() => '{time}')), true); assert.equal(byItself({ en: '{time}' }), false); assert.equal(byItself(inNine((l) => 'Word ' + l)), false);
});

test('a screen that shows languages in turn says how long each stays, 4 to 60 seconds, as the player counts them', () => {
  const turns = (family, enabled, seconds) => { const doc = design(family, 'A', 'a'); doc.languages.enabled = enabled; if (seconds) doc.languages.rotationSeconds = seconds; return studio(['turnsControl'], [], { documentModel: doc, escapeHTML: Render.escapeHTML }).turnsControl(); };
  assert.match(turns('fids', ['en', 'fr']), /English and Français take turns\.[\s\S]*Seconds in each language<\/span><input type="number" inputmode="numeric" min="4" max="60" data-seconds value="12"/);
  assert.match(turns('checkin', ['en', 'fr', 'de', 'it'], 20), /Seconds for each two languages[\s\S]*data-seconds value="20"/);
  assert.equal(turns('fids', ['en']), ''); assert.equal(turns('checkin', ['en', 'fr']), '', 'two languages stand together on a check-in screen');
  assert.match(lift(STUDIO, 'bindEasyPanel'), /languages\.rotationSeconds = Math\.min\(60, Math\.max\(4, Math\.round\(Number\(input\.value\)\) \|\| 12\)\);/);
  assert.match(read('fids-current', 'js', 'studio-player.js'), /seconds = documentModel\.languages\.rotationSeconds \|\| 12;[\s\S]{0,420}rotationCounter < seconds/);
  // the language under the picture is to look at: it is no part of a design
  assert.match(lift(STUDIO, 'renderUnder'), /Only to look:/);
  assert.match(lift(STUDIO, 'wireEasyWay'), /if \(name === 'look'\) pickLook\(value\); else if \(name === 'moment'\) lookAtMoment\(value\); else \{ previewLanguage = value; renderCanvas\(\); \}/);
});

test('what is picked goes in front of everything, or behind everything; the order has no gaps and no two the same', () => {
  const doc = design('fids', 'A', 'a');
  const add = (type, order) => { const m = Schema.normalizeModule({ type, order, props: {}, layout: { x: 1, y: 1, w: 20, h: 20 } }, 'fids', order); doc.modules.push(m); return m; };
  const box = add('box', 10), words = add('text', 10);
  const order = () => doc.modules.slice().sort((a, b) => a.order - b.order);
  const { putInOrder } = studio(['putInOrder'], [], { documentModel: doc });
  putInOrder(box, true); assert.equal(order().pop(), box);
  putInOrder(words, false); assert.equal(order()[0], words); assert.equal(order().pop(), box);
  assert.deepEqual(doc.modules.map((m) => m.order).sort((a, b) => a - b), doc.modules.map((m, i) => i));
});

// Another look: the same screen, other words or colours between two hours or
// while the flights say so.
const lookBox = (doc, given) => {
  const p = page(), kept = [];
  const box = studio(['lookWindow', 'lowerLook', 'deleteLook', 'looksOf', 'lookWhen'], [], Object.assign({ $: p.$, $$: p.$$, escapeHTML: Render.escapeHTML, documentModel: doc, selectedScene: 'default', selectedModuleId: null, window: { BoardStrings: Strings }, render() {}, renderCanvas() {}, renderEasyPanel() {}, saveDraft: (m) => kept.push(m || '') }, given));
  return Object.assign(p, { box, kept });
};

test('another look: a name and when it shows, added, changed and deleted; the TV plays it by its rule', () => {
  const doc = design('fids', 'A', 'a'), words = Schema.normalizeModule({ type: 'text', id: 'hello', order: 9, props: { text: nine('Good day') }, layout: { x: 5, y: 5, w: 50, h: 20 } }, 'fids', 9);
  doc.modules.push(words);
  const p = lookBox(doc);
  p.box.lookWindow(null);
  assert.equal(p.title(), 'Another look at certain times');
  const press = (label, line) => { p.button(label).click(); assert.equal(p.dialog.open ? p.$('#lookLine').textContent : 'closed', line); };
  press('Add it', 'Give it a name.');
  p.$('#lookName').value = ' <Night> '; press('Add it', 'Say when it shows.');
  p.$('#lookWhen').value = 'time'; p.$('#lookFrom').value = '22:00'; press('Add it', 'Say from when to when.');
  p.$('#lookTo').value = '22:00'; press('Add it', 'From and To are the same hour.');
  p.$('#lookTo').value = '05:30'; press('Add it', 'closed');
  assert.deepEqual(plain(doc.scenes[1]), { id: 'scene_night', label: 'Night', priority: 11, rule: { kind: 'time', from: '22:00', to: '05:30' }, overrides: {} }, 'no < or > in a name: the server takes none');
  assert.equal(p.box.selectedScene, 'scene_night', 'and it is the one that is changed now');
  assert.equal(p.box.lookWhen(doc.scenes[1]), 'Every day, 10:00pm to 5:30am');
  // what is changed in it is of that look alone
  const there = studio(['commitProp'], [], { documentModel: doc, selectedScene: 'scene_night' });
  there.commitProp(words, 'text', nine('Good night'));
  assert.deepEqual([words.props.text.en, doc.scenes[1].overrides.hello.props.text.fr], ['Good day en', 'Good night fr']);
  // a second one, on top of the first; the same name is refused
  p.box.lookWindow(null); p.$('#lookName').value = 'night'; p.$('#lookWhen').value = 'any-delayed'; press('Add it', 'There is a look with that name already.');
  p.$('#lookName').value = 'Late'; press('Add it', 'closed');
  assert.deepEqual(plain(doc.scenes.slice(2).map((s) => [s.id, s.priority, s.rule])), [['scene_late', 12, { kind: 'data', condition: 'any-delayed' }]]);
  assert.deepEqual(plain(p.box.looksOf(doc).map((s) => s.label)), ['Night', 'Late']);
  // the TV, by the clock and by the flights: lower in the list wins
  const on = (clock, status) => Render.evaluateStateRules(doc, { clock: { minutes: clock }, rows: { departures: [['AC 1', 'Toronto', '4', '5:50pm', status]], arrivals: [] } });
  assert.deepEqual([on(21 * 60 + 59, 'OnTime'), on(22 * 60, 'OnTime'), on(5 * 60 + 29, 'OnTime'), on(5 * 60 + 30, 'OnTime'), on(12 * 60, 'Delayed'), on(23 * 60, 'Delayed')].map(String), ['default', 'scene_night', 'scene_night', 'default', 'scene_late', 'scene_late']);
  p.box.lowerLook('scene_night');
  assert.deepEqual(plain(p.box.looksOf(doc).map((s) => s.label)), ['Late', 'Night']);
  assert.equal(on(23 * 60, 'Delayed'), 'scene_night');
  // changed: its name and its rule, never what is on it
  p.box.lookWindow(doc.scenes[1]); assert.equal(p.title(), 'Change “Night”');
  p.$('#lookWhen').value = 'time'; p.$('#lookName').value = 'Evening'; p.$('#lookFrom').value = '18:00'; press('Keep it', 'closed');
  assert.deepEqual([doc.scenes[1].id, doc.scenes[1].label, doc.scenes[1].rule.from, doc.scenes[1].overrides.hello.props.text.en], ['scene_night', 'Evening', '18:00', 'Good night en']);
  // deleted: the usual look stays as it was, a part that stood in it alone goes with it
  const extra = Schema.normalizeModule({ type: 'box', id: 'extra', enabled: false, order: 10, props: {}, layout: { x: 5, y: 5, w: 5, h: 5 } }, 'fids', 10);
  doc.modules.push(extra); doc.scenes[1].overrides.extra = { enabled: true };
  p.box.selectedScene = 'scene_night'; p.box.deleteLook(doc.scenes[1]);
  assert.deepEqual([doc.scenes.map((s) => s.id), p.box.selectedScene, doc.modules.includes(words), doc.modules.some((m) => m.id === 'extra'), words.props.text.en], [['default', 'scene_late'], 'default', true, false, 'Good day en']);
  // twelve looks are what the server keeps of one screen: said before a thirteenth
  for (let i = 0; i < 10; i++) doc.scenes.push(Schema.normalizeScene({ id: 'l' + i, label: 'L' + i, priority: 20 + i, rule: { kind: 'data', condition: 'no-flights' } }, 2));
  p.box.lookWindow(null); assert.equal(p.title(), 'No more looks fit on this screen');
  assert.match(read('workers', 'fids-proxy.js'), /if \(rawScenes\.length > 12\)/);
});

test('a saved design with the ready states of before plays as it did; those that change something on a TV are in the list', () => {
  const doc = design('fids', 'A', 'a'), table = doc.modules.find((m) => m.type === 'flight-table');
  const ready = [['highlight', 'Operational highlight', 20, { kind: 'data', condition: 'any-boarding' }], ['delay', 'Delay emphasis', 30, { kind: 'data', condition: 'any-delayed' }], ['emergency', 'Emergency override', 100, { kind: 'none' }]];
  doc.scenes.push(...ready.map(([id, label, priority, rule]) => ({ id, label, priority, rule, overrides: {} })));
  doc.scenes[1].overrides[table.id] = { props: { maxRows: 3 } };
  const read2 = Schema.normalizeDocument(plain(doc));
  assert.deepEqual(plain(read2.scenes), plain(doc.scenes), 'it is read and kept as it was');
  const at = (statuses) => Render.evaluateStateRules(read2, { clock: { minutes: 600 }, rows: { departures: statuses.map((s) => ['AC 1', 'Toronto', '4', '5:50pm', s]), arrivals: [] } });
  assert.deepEqual([at(['OnTime']), at(['Boarding']), at(['Boarding', 'Delayed'])], ['default', 'highlight', 'delay']);
  assert.equal(Render.effectiveModules(read2, 'highlight').find((m) => m.id === table.id).props.maxRows, 3);
  const p = lookBox(read2);
  // the late one tints the late rows of the list, and wins over Boarding: it is in the list too
  assert.deepEqual(plain(p.box.looksOf(read2).map(p.box.lookName)), ['Boarding', 'Late flights'], 'the red one without a "when" changes nothing on a TV');
  read2.scenes[3].rule = { kind: 'data', condition: 'any-cancelled' };
  assert.deepEqual(plain(p.box.looksOf(read2).map((look) => [p.box.lookName(look), p.box.lookWhen(look)])), [['Boarding', 'When a flight is boarding'], ['Late flights', 'When a flight is late'], ['Emergency', 'When a flight is cancelled']]);
  // no list of flights: the late one wins over Boarding all the same, so it stands in the list;
  // below Boarding it changes nothing, and stays out of it
  const words = (delay) => { const d = design('fids', 'B', 'b'); d.modules = [Schema.normalizeModule({ type: 'text', id: 'hello', order: 0, props: { text: nine('Good day') }, layout: { x: 5, y: 5, w: 50, h: 20 } }, 'fids', 0)];
    d.scenes.push({ id: 'highlight', label: 'Operational highlight', priority: 20, rule: { kind: 'data', condition: 'any-boarding' }, overrides: { hello: { enabled: false } } }, { id: 'delay', label: 'Delay emphasis', priority: delay, rule: { kind: 'data', condition: 'any-delayed' }, overrides: {} }, { id: 'emergency', label: 'Emergency override', priority: 100, rule: { kind: 'none' }, overrides: {} });
    return Schema.normalizeDocument(d); };
  for (const [delay, list] of [[30, ['Boarding', 'Late flights']], [20, ['Boarding']], [10, ['Boarding']]]) {
    const doc2 = words(delay);
    assert.deepEqual(plain(lookBox(doc2).box.looksOf(doc2).map(p.box.lookName)), list, 'the late one at ' + delay);
    // what the list says is what a TV does: lower in the list wins
    const shown = lookBox(doc2).box.looksOf(doc2).map((look) => look.id);
    const at2 = (statuses) => Render.evaluateStateRules(doc2, { clock: { minutes: 600 }, rows: { departures: statuses.map((x) => ['AC 1', 'Toronto', '4', '5:50pm', x]), arrivals: [] } });
    const won = at2(['Boarding', 'Delayed']);
    assert.ok(shown.includes(won) || Render.effectiveModules(doc2, won).every((m, i) => JSON.stringify(m) === JSON.stringify(Render.effectiveModules(doc2, 'default')[i])), 'the look a TV takes is in the list, or is the usual one: ' + won);
  }
  // put lower, a look of the list never lands under one left out of it
  const three = words(10); three.scenes.push(Schema.normalizeScene({ id: 'scene_night', label: 'Night', priority: 21, rule: { kind: 'time', from: '22:00', to: '05:00' } }, 4));
  const box3 = lookBox(three).box; box3.lowerLook('highlight');
  assert.deepEqual(plain(box3.looksOf(three).map(p.box.lookName)), ['Night', 'Boarding']);
  assert.ok(three.scenes.filter((x) => ['highlight', 'scene_night'].includes(x.id)).every((x) => x.priority > 10), 'the late one stays under both');
  // a new look goes on top of them, and the red one goes on winning
  p.box.keepLook(null, 'Night', { kind: 'time', from: '22:00', to: '05:00' });
  assert.equal(read2.scenes[4].priority, 31);
});

test('the words about another look are the page\'s own, never "state", also when the server says no', () => {
  const { ofLooks } = studio(['ofLooks'], [], {});
  assert.equal(ofLooks('State 2 name has markup or a script in it. Type plain words only'), 'The name of a look has markup or a script in it. Type plain words only');
  assert.equal(ofLooks('State 3 module hello text is longer than 400 characters'), 'In another look, the text is longer than 400 characters');
  assert.equal(ofLooks('A design can have 12 states at most'), 'A design can have 12 looks at most');
  assert.equal(ofLooks('The name is longer than 80 characters'), 'The name is longer than 80 characters');
  // what the script puts on the screen: the text between tags and in its sentences
  const words = [...STUDIO.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/[^\n]*/g, '').matchAll(/'((?:[^'\\\n]|\\.)*)'/g)].map((m) => m[1].replace(/<[^>]*>/g, ' '));
  assert.deepEqual(words.filter((s) => /\bstates?\b/i.test(s) && /\s/.test(s.trim())), []);
  // the words of the page: what lies outside its comments and its tags (cut
  // apart, never replaced: CodeQL js/incomplete-multi-character-sanitization)
  const outside = (text, open, close) => text.split(open).map((part, i) => i ? part.slice(part.indexOf(close) + close.length) : part).join(' ');
  assert.doesNotMatch(outside(outside(HTML, '<!--', '-->'), '<', '>'), /\bstates?\b/i);
});

test('earlier versions: the list, what is lost, and back to one, for a check-in screen and for one on a real board', async () => {
  // the board design is the website board of the airport too: it is named with the TVs
  for (const [family, base, site] of [['checkin', undefined, false], ['fids', 'board', true]]) {
    const make = (n) => (base ? { ...plain(Boards.newDocument(Schema, { airport: AIR, family, name: 'A' })), id: 'a', changes: { v: 1, theme: n === 1 ? 'midnight' : 'cream' } } : Object.assign(plain(whole(family, 'A', 'a')), { canvas: { width: 1920, height: 1080, safeArea: true, background: n === 1 ? '#101010' : '#202020' } }));
    const now = make(2), old = make(1), p = page(), calls = [], written = [];
    const day = Date.parse('2026-12-20T15:36:00');
    const versions = [{ version: 1, publishedAt: day - 3 * 86400000 }, { version: 2, publishedAt: day - 86400000 }];
    const cloud = { docs: { a: { id: 'a', name: 'A', family, base, published: { version: 2 } } }, refused: {}, screens: null };
    // a save that waits its moment: going back must stop it (cleared, never raced)
    const waiting = setTimeout(() => calls.push('a save that waited'), 5000);
    const box = studio(['versionsWindow', 'tvLine'], [], { $: p.$, $$: p.$$, escapeHTML: Render.escapeHTML, airportContext: AIR, cloud, view: 'simple', documentModel: Schema.normalizeDocument(now), cloudTimer: waiting, copiesKept: {}, keepCopy: (which, id, mark) => calls.push('kept ' + which + ' ' + mark), copyOf: () => null,
      clearTimeout(timer) { if (timer === waiting) calls.push('the waiting save is stopped'); clearTimeout(timer); }, onWebsite: (id) => site && id === 'a',
      adoptDocument(doc) { box.documentModel = doc; calls.push('drawn'); }, markSynced: (doc, at) => calls.push('synced ' + at), publishLocalCopy: (doc, v) => calls.push('here ' + v), loadDocuments: () => [{ id: 'a' }, { id: 'b' }], writeDocuments: (list) => written.push(list.map((x) => x.id)), renderStart: () => calls.push('start'), updateSaveState() {},
      Date: class extends Date { constructor(...a) { super(...(a.length ? a : [day])); } static now() { return day; } },
      api(method, url, body) {
        calls.push([method + ' ' + url, body && plain(body)]);
        if (url === '/api/screens') return Promise.resolve({ status: 200, data: { screens: { HALL22: { name: 'Hall', airport: 'YQM', board: family, [base ? 'boardDesign' : 'design']: 'a', design: 'a' } } } });
        return Promise.resolve({ status: 200, data: method === 'POST' ? { document: old, version: 3, updatedAt: 777 } : { document: now, versions, published: { version: 2 } } });
      } });
    box.versionsWindow('a');
    await soon();
    assert.equal(p.title(), 'Earlier versions');
    assert.match(p.says(), new RegExp('Each time it was sent to ' + (site ? 'the TVs or the website' : 'the TVs') + '\\. Yesterday, 3:36pm ' + (site ? 'On the TVs and the website now' : 'On the TVs now') + ' Thursday, December 17, 3:36pm Go back to this one'), family);
    assert.equal(p.$$('#easyDialogBody [data-version]').length, 1, 'not the one that is there');
    p.button('Go back to this one').click();
    assert.equal(p.title(), 'Go back to this one?');
    assert.match(p.says(), site ? /This is the one of Thursday, December 17, 3:36pm\. Hall and the YQM board on the website change within about a minute\. So does every TV of YQM without its own design\./
      : /This is the one of Thursday, December 17, 3:36pm\. Hall changes within about a minute\. Back Go back to this one$/);
    p.button('Back').click(); assert.equal(p.title(), 'Earlier versions', 'one step back');
    p.button('Go back to this one').click(); p.$('#easyDialogBody .easy-go').click();
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(p.title(), 'Done'); assert.match(p.says(), site ? /Hall and the YQM board on the website show it within about a minute\. So does every TV of YQM without its own design\./ : /Hall shows it within about a minute\. Close$/);
    assert.deepEqual(calls.filter((c) => Array.isArray(c) && /^POST/.test(c[0])), [['POST /api/studio/designs/YQM/a/rollback', { version: 1 }]], 'asked once');
    assert.ok(calls.includes('the waiting save is stopped') && !calls.includes('a save that waited'), 'nothing puts back what was just left');
    clearTimeout(waiting);
    assert.ok(calls.includes('drawn') && calls.includes('here 3') && calls.includes('synced 777'), JSON.stringify(calls));
    assert.equal(cloud.docs.a.published.version, 3);
    assert.deepEqual(base ? plain(box.documentModel.changes.theme) : box.documentModel.canvas.background, base ? 'midnight' : '#101010', family);
    // over the start page the list has it too
    Object.assign(box, { view: 'start', documentModel: { id: 'other', modules: [] } });
    assert.equal(await box.goBackTo('a', 1), ''); assert.deepEqual(written, [['a', 'b']]);
  }
  // from the menu of the design, where there is one to go back to
  assert.match(STUDIO, /data-menu-do="versions"/);
});

test('going back says that a change kept and never sent is lost, from the copy the TVs play, read first; two sent in one minute say their seconds', async () => {
  const day = Date.parse('2026-12-20T15:36:00');
  const base = plain(whole('checkin', 'A', 'a')), doc = (colour) => Object.assign(plain(base), { canvas: { width: 1920, height: 1080, safeArea: true, background: colour } });
  // the page knows nothing of the copy on the TVs yet (opened again since): it reads it once
  const run = async (saved, updatedAt, live, versions) => {
    const p = page(), asked = [];
    const cloud = { docs: { a: { id: 'a', name: 'A', family: 'checkin', published: { version: 2, publishedAt: day - 5000 } } }, refused: {}, screens: null };
    const box = studio(['versionsWindow', 'tvLine', 'copyOf', 'keepCopy'], ['copiesKept'], { $: p.$, $$: p.$$, escapeHTML: Render.escapeHTML, airportContext: AIR, cloud, view: 'start', documentModel: { id: 'other', modules: [] }, renderStart() {}, updateSaveState() {},
      Date: class extends Date { constructor(...a) { super(...(a.length ? a : [day])); } static now() { return day; } },
      api(method, url) {
        asked.push(method + ' ' + url);
        if (url === '/api/screens') return Promise.resolve({ status: 200, data: { screens: {} } });
        if (/^\/api\/studio\/live\//.test(url)) return Promise.resolve(live ? { status: 200, data: { version: 2, document: live } } : { status: 0, data: {} });
        return Promise.resolve({ status: 200, data: { document: saved, published: { version: 2, publishedAt: day - 5000 }, updatedAt, versions: versions || [{ version: 1, publishedAt: day - 20000 }, { version: 2, publishedAt: day - 5000 }] } });
      } });
    box.versionsWindow('a');
    for (let n = 0; n < 5; n++) await soon();
    const list = p.says();
    p.button('Go back to this one').click();
    return [list, p.says(), asked.filter((x) => /\/live\//.test(x)).length];
  };
  const [list, changed, reads] = await run(doc('#202020'), day - 1000, doc('#101010'));
  assert.match(list, /Today, 3:35:55pm The last one sent Today, 3:35:40pm Go back to this one/, 'one minute, two versions: their seconds');
  assert.match(changed, /This is the one of today, 3:35:40pm\. No TV shows it now\. What you changed and did not send is lost\. Back Go back to this one$/);
  assert.equal(reads, 1, 'the copy on the TVs is read before the question');
  assert.doesNotMatch((await run(doc('#101010'), day - 1000, doc('#101010')))[1], /is lost/, 'saved again without a change: nothing is lost');
  assert.doesNotMatch((await run(doc('#202020'), day - 5000, doc('#101010')))[1], /is lost/, 'nothing saved since it was sent');
  assert.match((await run(doc('#202020'), day - 1000, null))[1], /What you changed and did not send is lost\./, 'the copy could not be read: said, to be safe');
  // in the same second (sent by a script), the older is the one before
  const [twins, asked] = await run(doc('#101010'), day - 5000, doc('#101010'), [{ version: 1, publishedAt: day - 5000 }, { version: 2, publishedAt: day - 5000 }]);
  assert.match(twins, /Today, 3:35:55pm The last one sent Today, 3:35:55pm, the one before Go back to this one/);
  assert.match(asked, /This is the one of today, 3:35:55pm, the one before\. No TV shows it now\. Back Go back to this one$/);
});

test('"Just show it on this computer" asks first when a TV or the website board shows the design and would change', async () => {
  const open = async (published, changed, website) => {
    // on the website: a design of the real board that is the board of the airport, and on no TV
    const doc = website ? Schema.normalizeDocument({ ...plain(Boards.newDocument(Schema, { airport: AIR, family: 'fids', name: 'Board' })), id: 'a' }) : whole('checkin', 'Desk', 'a'), tvs = TVS(), tabs = [];
    if (!website) tvs.DESK24.design = 'a';
    const step = tvStep(doc, tvs, { window: { addEventListener() {}, open() { const tab = { location: {}, close() {} }; tabs.push(tab); return tab; } }, location: { href: 'https://x.test/studio/', search: '' }, URL, gateAsked: () => '',
      openLivePreview() { step.looked = true; }, showView() {} });
    if (website) step.box.cloud.boardDesigns = { fids: 'a' };
    // the copy the TVs have, as told (set after: the steps of a TV bring the real copyOf with them)
    step.box.copyOf = () => (published ? Object.assign(JSON.parse(JSON.stringify(doc)), changed ? { canvas: { width: 1920, height: 1080, background: '#000001' } } : {}) : null);
    step.box.cloud.docs.a = { id: 'a', name: doc.name, family: doc.family, published: { version: 4 } };
    await step.box.loadScreensList();
    step.box.showHere();
    await soon();
    return Object.assign(step, { tabs });
  };
  const asks = await open(true, true);
  assert.equal(asks.title(), 'A TV shows this design too'); assert.match(asks.says(), /Porter desk still shows the earlier version\. To show the change here, it is sent there too\./);
  assert.deepEqual([asks.tabs.length, asks.sent], [0, []], 'nothing is sent, no tab is open');
  asks.button('Only look').click(); assert.ok(asks.looked); assert.deepEqual(asks.sent, []);
  const sends = await open(true, true); sends.button('Send the change and show it').click(); await soon(); await soon();
  assert.deepEqual([sends.sent, sends.tabs.length, sends.title()], [['publish'], 1, 'It is in the new tab']);
  const same = await open(true, false); await soon(); await soon();
  assert.equal(same.title(), 'It is in the new tab', 'the TV has it as it is: nothing to ask');
  assert.deepEqual([same.sent, same.tabs.length], [[], 1], 'and nothing is sent again as one more version of the same');
  // the board of the airport on the website, on no TV: asked the same way, by its name
  const site = await open(true, true, true);
  assert.equal(site.title(), 'The website shows this design too');
  assert.match(site.says(), /The YQM board on the website still shows the earlier version\. To show the change here, it is sent there too\. So does every TV of YQM without its own design\. Back Only look Send the change and show it$/);
  assert.deepEqual([site.tabs.length, site.sent], [0, []]);
  site.button('Send the change and show it').click(); await soon(); await soon();
  assert.deepEqual([site.sent, site.tabs.length, site.title()], [['publish'], 1, 'It is in the new tab']);
});

test('new words start whole in nine languages, in front of what is there; a picture is picked first', async () => {
  const doc = design('fids', 'A', 'a'), asked = [];
  const box = studio(['easyAdd', 'isReady'], [], { documentModel: doc, airportContext: AIR, selectedModuleId: null, view: 'simple', window: { BoardStrings: Strings, FIDS_SHARED_CITY: SHARED.FIDS_SHARED_CITY }, renderCanvas() {}, renderEasyPanel() {}, saveDraft() {}, toast() {}, openAssetPicker: (then) => asked.push(then) });
  box.easyAdd('text');
  const added = doc.modules[doc.modules.length - 1];
  assert.equal(added.type, 'text');
  assert.deepEqual(NINE.filter((l) => !added.props.text[l]), [], 'what the picture says, a TV says');
  assert.ok(box.isReady(added.props.text));
  assert.equal(added.order, Math.max(...doc.modules.map((m) => m.order)), 'in front');
  assert.equal(box.selectedModuleId, added.id);
  const before = doc.modules.length;
  box.easyAdd('image'); assert.equal(doc.modules.length, before, 'never an empty picture'); asked[0]('/assets/a.png'); await new Promise((go) => setTimeout(go, 20)); assert.equal(doc.modules[before].props.src, '/assets/a.png');
  // made in another look, it stands in that look alone
  doc.scenes.push(Schema.normalizeScene({ id: 'scene_night', label: 'Night', priority: 11, rule: { kind: 'time', from: '22:00', to: '05:00' } }, 1));
  box.selectedScene = 'scene_night'; box.easyAdd('box');
  const own = doc.modules[doc.modules.length - 1];
  assert.deepEqual([own.enabled, plain(doc.scenes[1].overrides[own.id])], [false, { enabled: true }]);
});

// ═══ v24287 — A CHECK-IN SCREEN SHAPED BY STAFF ═══════════════════════════
// Each piece of the header and of the next flights has a switch; the flights
// are rows or boxes; the whole screen has a layout, corners, letters and
// colours of its own. What the panel writes is what the TV draws and what the
// server keeps.
test('v24287: the header and the next flights have a switch for every piece; the airline and the flight number always stay', () => {
  const on = (html, name) => { const m = new RegExp('data-onoff="' + name + '" aria-checked="(true|false)"[^>]*><i></i><span>([^<]*)<').exec(html); return m ? [m[2], m[1] === 'true'] : null; };
  const head = panelOf('airline-brand', { airline: 'AC', showDate: false }, 'checkin');
  assert.deepEqual(['showClock', 'showDate', 'showCounters', 'showTitle'].map((n) => on(head, n)), [['Clock', true], ['Date', false], null, ['The word Check-in', true]], 'no counters chosen: no counter numbers to leave out');
  assert.match(head, /The airline always stays\./);
  assert.deepEqual(on(panelOf('airline-brand', { counters: { en: 'Counters 1-4' }, showCounters: false }, 'checkin'), 'showCounters'), ['Counter numbers', false], 'typed ones');
  const flights = panelOf('flight-assignment', { columns: { gate: false, heads: false } }, 'checkin');
  assert.deepEqual(pressed(flights, 'view'), [['rows', 'Rows', true], ['boxes', 'Boxes', false]]);
  assert.deepEqual(['time', 'destination', 'gate', 'status', 'heads'].map((n) => on(flights, 'col-' + n)), [['Time', true], ['City', true], ['Gate', false], ['Status', true], ['Column titles', false]]);
  assert.match(flights, /The airline and the flight number always stay\./);
  assert.deepEqual(on(panelOf('flight-assignment', { view: 'boxes' }, 'checkin'), 'col-heads'), ['The word Gate', true]);
  // the switches write what the server keeps, and nothing when all is on
  const doc = design('checkin', 'A', 'a'), module = doc.modules.find((m) => m.type === 'flight-assignment');
  const box = studio(['setColumn'], [], { documentModel: doc });
  box.setColumn(module, 'gate', false); box.setColumn(module, 'heads', false);
  assert.deepEqual(plain(module.props.columns), { gate: false, heads: false });
  box.setColumn(module, 'gate', true); box.setColumn(module, 'heads', true);
  assert.equal(module.props.columns, undefined);
  // in another look: what differs from the usual look, all five written so a piece comes back there too
  module.props.columns = { time: false };
  doc.scenes.push({ id: 'night', label: 'Night', priority: 40, rule: { kind: 'time', from: '22:00', to: '05:00' }, overrides: {} });
  box.selectedScene = 'night';
  box.setColumn(module, 'time', true);
  assert.deepEqual(plain(doc.scenes.find((s) => s.id === 'night').overrides[module.id].props.columns), { time: true, destination: true, gate: true, status: true, heads: true });
  box.setColumn(module, 'time', false);
  assert.equal(doc.scenes.find((s) => s.id === 'night').overrides[module.id], undefined, 'as in the usual look: nothing of its own');
  // the panel binds every switch and choice to them
  const bind = lift(STUDIO, 'bindEasyPanel');
  assert.match(bind, /name === 'showDate' \|\| name === 'showClock' \|\| name === 'showCounters' \|\| name === 'showTitle'\) commitChoice\(module, name, turned, true\)/);
  assert.match(bind, /name\.indexOf\('col-'\) === 0\) setColumn\(module, name\.slice\(4\), turned\)/);
  assert.match(bind, /name === 'view'\) commitChoice\(module, 'view', value, 'rows'\)/);
});

test('v24287: the whole check-in screen: its layout, corners, letters and colours, on the panel when nothing is picked, the same in every look', () => {
  const panel = (family, scene, change) => {
    const doc = design(family, 'A', 'a');
    if (change) change(doc);
    if (scene) doc.scenes.push({ id: scene, label: 'Night', priority: 40, rule: { kind: 'time', from: '22:00', to: '05:00' }, overrides: {} });
    return studio(['checkinLookControls', 'screenPanel'], [], { documentModel: doc, escapeHTML: Render.escapeHTML, window: Object.assign({ BoardStrings: Strings }, SHARED), selectedScene: scene || 'default', foldsOpen: { 'ck-letters': true, 'ck-colours': true }, previewLanguage: 'en', airportContext: AIR, cloud: { sections: [] } }).screenPanel([]);
  };
  const desk = panel('checkin');
  assert.deepEqual(pressed(desk, 'arrange'), [['flights-top', 'Flights on top', true], ['counters-top', 'Counters on top', false], ['side', 'Side by side', false]]);
  assert.deepEqual(pressed(desk, 'corners'), [['round', 'Rounded', true], ['square', 'Square', false]]);
  assert.deepEqual(pressed(desk, 'paintWay'), [['theirs', 'The airport’s', true], ['own', 'My own', false]]);
  // the letters of the boards: the families of the Letters page of a board design, and the airport's
  const fonts = [...desk.matchAll(/data-ck-font="([^"]*)" aria-pressed="(true|false)"[^>]*>([^<]*)</g)].map((m) => [m[1], m[3], m[2] === 'true']);
  assert.deepEqual(fonts, [['', 'The airport’s', true]].concat(Boards.LETTERS.map((item) => [item.cuts[0][0], item.label, false])));
  const cuts = panel('checkin', '', (doc) => { doc.canvas.font = 'cabinet-bold'; });
  assert.match(cuts, /How heavy/);
  assert.match(cuts, /data-ck-font="cabinet-bold" aria-pressed="true"/);
  // colours of its own: three rows of colours, and a word when the words would not be read
  const own = panel('checkin', '', (doc) => { doc.modules.find((m) => m.type === 'airline-brand').props.airline = 'AC'; doc.canvas.paint = { band: '#ffffff', rows: '#f0f0f0', words: '#ffffff' }; });
  assert.deepEqual(pressed(own, 'paintWay'), [['theirs', 'The airline’s', false], ['own', 'My own', true]]);
  for (const name of ['paint-band', 'paint-rows', 'paint-words']) assert.match(own, new RegExp('data-swatch="' + name + '"'), name);
  assert.match(own, /Hard to read on these rows\. The TV shows them in black or white\./);
  assert.doesNotMatch(panel('checkin', '', (doc) => { doc.canvas.paint = { band: '#ffffff', rows: '#0b2545', words: '#ffffff' }; }), /Hard to read/);
  // only on a check-in screen, and not in another look
  for (const html of [panel('fids'), panel('checkin', 'night')]) assert.doesNotMatch(html, /data-choice="arrange"|data-choice="corners"|data-ck-font|data-choice="paintWay"/);
  // what the panel writes: nothing for the first of each, as the server keeps it
  const doc = design('checkin', 'A', 'a');
  const box = studio(['bindEasyPanel', 'setPaint'], [], { documentModel: doc, renderContext: () => ({ airport: AIR, scene: 'default', rows: { departures: [], arrivals: [] }, language: 'en' }) });
  box.setPaint('rows', '#1FA65A');
  assert.deepEqual(Object.keys(doc.canvas.paint).sort(), ['band', 'rows', 'words']);
  assert.equal(doc.canvas.paint.rows, '#1fa65a');
  assert.equal(Schema.checkinLookProblem(doc.canvas), '', 'the server keeps it');
  const bind = lift(STUDIO, 'bindEasyPanel');
  assert.match(bind, /name === 'corners'\) \{ if \(value === 'square'\) documentModel\.canvas\.corners = 'square'; else delete documentModel\.canvas\.corners; \}/);
  assert.match(bind, /if \(font\) documentModel\.canvas\.font = font; else delete documentModel\.canvas\.font;/);
  assert.match(bind, /if \(value !== 'own'\) delete documentModel\.canvas\.paint;/);
  assert.match(bind, /name\.indexOf\('paint-'\) === 0\) asOneHead\(function \(\) \{ setPaint\(name\.slice\(6\), value\); \}\)/);
});

test('v24287: a layout puts every part in its place; what was added finds room again; in each layout things are added and deleted without covering another', () => {
  const ARRANGE = ['flights-top', 'counters-top', 'side'];
  for (const arrange of ARRANGE) {
    const d = desk({ toast: () => {} });
    const box = studio(['arrangeScreen'].concat(ROOM_NAMES), ['ROOM', 'GIVES', 'WAS', 'NO_ROOM', 'WORD_SIZES', 'BOX_SIZES', 'CITY_IN_FRENCH'], d.box);
    assert.equal(box.arrangeScreen(arrange), 0, arrange + ': nothing left without room');
    assert.equal(d.doc.canvas.arrange, arrange === 'flights-top' ? undefined : arrange, 'the first layout is not written');
    for (const m of d.doc.modules) assert.deepEqual(plain(m.layout), Schema.checkinSpot(arrange, m.type), arrange + ' ' + m.type);
    // added until full, then deleted again: the screen it was
    const before = d.places();
    let added = 0;
    for (const type of ['clock', 'text', 'image', 'text', 'text', 'text', 'text']) {
      box.easyAdd(type);
      assert.deepEqual(onEachOther(d.doc), [], arrange + ', then ' + type);
      if (d.said.length) break;
      added++;
      assert.ok(d.part('flight-assignment')[0].layout.h >= 24 && d.part('counter-status')[0].layout.h >= 18, 'the flights and the counters stay readable');
    }
    assert.ok(added >= 2, arrange + ': ' + added + ' fit');
    const ids = d.doc.modules.slice(before.length).map((m) => m.id);
    for (const id of ids.reverse()) { box.removeModule(box.moduleById(id)); assert.deepEqual(onEachOther(d.doc), []); }
    assert.deepEqual(d.places(), before, arrange + ': as it was');
    // a clock added, then another layout: it finds room in it
    box.easyAdd('clock');
    const other = ARRANGE[(ARRANGE.indexOf(arrange) + 1) % 3];
    assert.equal(box.arrangeScreen(other), 0);
    assert.deepEqual(onEachOther(d.doc), [], arrange + ' to ' + other);
  }
  // side by side, the flights and the counters give their room as one row, and get it back
  const d = desk();
  const box = studio(['arrangeScreen'].concat(ROOM_NAMES), ['ROOM', 'GIVES', 'WAS', 'NO_ROOM', 'WORD_SIZES', 'BOX_SIZES', 'CITY_IN_FRENCH'], d.box);
  box.arrangeScreen('side');
  box.easyAdd('text');
  const [f, c] = [d.part('flight-assignment')[0].layout, d.part('counter-status')[0].layout];
  assert.deepEqual([f.y, f.h], [c.y, c.h], 'one row, as tall');
  assert.deepEqual(plain(d.last().layout), { x: 2, y: 76, w: 96, h: 12 }, 'a row across the screen under both');
  // deleted, the counters leave the flights the whole row
  box.removeModule(d.part('counter-status')[0]);
  assert.deepEqual([d.part('flight-assignment')[0].layout.x, d.part('flight-assignment')[0].layout.w], [2, 96]);
  assert.deepEqual(onEachOther(d.doc), []);
});

// v24287 — after the first look at the layouts: two or more things added all
// find room in another layout (one was placed among the others still at their
// old places, so none did); a part added in another look finds room in that
// look; Show brings a deleted part back where the layout puts it.
test('v24287: a layout picked after two or more things were added: each finds room again, in every look it stands in; the ones that find none are counted', () => {
  const ARRANGE = ['flights-top', 'counters-top', 'side'];
  const d = desk({ toast: () => {} }), box = d.box;
  const fresh = () => { const doc = design('checkin', 'A', 'a'); box.documentModel = doc; box.selectedScene = 'default'; return doc; };
  const standard = (doc, type) => doc.modules.find((m) => m.type === type);
  for (const combo of [['text', 'clock'], ['text', 'image'], ['image', 'clock'], ['clock', 'text', 'text']]) {
    for (const from of ARRANGE) for (const to of ARRANGE) {
      if (from === to) continue;
      const doc = fresh();
      box.arrangeScreen(from);
      combo.forEach((type) => box.easyAdd(type));
      assert.equal(doc.modules.length, 5 + combo.length, combo.join('+') + ' fit in ' + from);
      assert.equal(box.arrangeScreen(to), 0, combo.join('+') + ': ' + from + ' to ' + to);
      assert.deepEqual(onEachOther(doc), [], combo.join('+') + ': ' + from + ' to ' + to);
      assert.ok(standard(doc, 'flight-assignment').layout.h >= 24 && standard(doc, 'counter-status').layout.h >= 18, 'the flights and the counters stay readable');
    }
  }
  // two things of one row stay in one row
  let doc = fresh();
  box.easyAdd('text'); box.easyAdd('clock');
  box.arrangeScreen('counters-top');
  const [words, clock] = doc.modules.slice(5);
  assert.deepEqual([plain(words.layout), plain(clock.layout)], [{ x: 2, y: 76, w: 47.5, h: 12 }, { x: 50.5, y: 76, w: 47.5, h: 12 }]);
  // more than the layout has room for: they are counted, they stay where they
  // were (to be moved or hidden), and the others have places of their own
  doc = fresh();
  box.arrangeScreen('side');
  for (let i = 0; i < 9; i++) box.easyAdd('text');
  const added = doc.modules.slice(5), before = added.map((m) => plain(m.layout));
  const lost = box.arrangeScreen('flights-top');
  assert.ok(added.length >= 5 && lost >= 2 && lost < added.length, added.length + ' added, ' + lost + ' without room');
  const subsets = (list, k) => (k === 0 ? [[]] : list.flatMap((m, i) => subsets(list.slice(i + 1), k - 1).map((rest) => [m].concat(rest))));
  const out = subsets(added, lost).find((set) => set.every((m) => JSON.stringify(plain(m.layout)) === JSON.stringify(before[added.indexOf(m)])) &&
    onEachOther({ modules: doc.modules.filter((m) => !set.includes(m)) }).length === 0);
  assert.ok(out, 'the ' + lost + ' without room are where they were; nothing else stands on another');
  // and the toast says how many
  const bind = lift(STUDIO, 'bindEasyPanel');
  assert.match(bind, /const lost = arrangeScreen\(value\);\s*if \(lost\) toast\(lost === 1 \? 'One part found no room in this layout\. Move it, or hide it\.' : lost \+ ' parts found no room in this layout\. Move them, or hide them\.'\);/);
  // added in another look: it finds room in that look, and the usual look is as it should be
  for (const to of ARRANGE) {
    doc = fresh();
    doc.scenes.push(Schema.normalizeScene({ id: 'night', label: 'Night', priority: 11, rule: { kind: 'time', from: '22:00', to: '05:00' } }, 1));
    box.easyAdd('text');
    box.selectedScene = 'night'; box.easyAdd('clock'); box.easyAdd('text'); box.selectedScene = 'default';
    assert.deepEqual(onEachOther({ modules: Render.effectiveModules(doc, 'night') }), [], 'night, before');
    for (const again of [to, to]) {
      assert.equal(box.arrangeScreen(again), 0, to);
      assert.equal(box.selectedScene, 'default', 'the look being changed is as it was');
      for (const look of ['default', 'night']) assert.deepEqual(onEachOther({ modules: Render.effectiveModules(doc, look) }), [], to + ', ' + look);
    }
    const night = Render.effectiveModules(doc, 'night');
    assert.equal(night.filter((m) => m.enabled !== false).length, 8, 'all three added stand in the night');
  }
});

test('v24287: Show brings back deleted next flights or counters where the layout puts them, and not over the other', () => {
  const d = desk(), box = d.box;
  for (const arrange of ['flights-top', 'counters-top', 'side']) for (const type of ['flight-assignment', 'counter-status']) {
    const doc = design('checkin', 'A', 'a');
    box.documentModel = doc; d.said.length = 0;
    box.arrangeScreen(arrange);
    box.removeModule(doc.modules.find((m) => m.type === type));
    assert.ok(!doc.modules.some((m) => m.type === type), 'deleted');
    assert.equal(box.showAgain({ type, name: type }), true, arrange + ' ' + type);
    assert.deepEqual(d.said, [], arrange + ' ' + type + ': nothing said');
    const back = doc.modules.find((m) => m.type === type);
    assert.deepEqual(plain(back.layout), Schema.checkinSpot(arrange, type), arrange + ' ' + type);
    assert.equal(back.enabled, true);
    assert.deepEqual(onEachOther(doc), [], arrange + ' ' + type);
    // deleted again after something was added: it comes back with room of its own
    box.easyAdd('text');
    box.removeModule(back);
    assert.equal(box.showAgain({ type, name: type }), true);
    assert.deepEqual(onEachOther(doc), [], arrange + ' ' + type + ', after words were added');
  }
});
