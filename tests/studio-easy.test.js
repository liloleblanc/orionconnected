// ═══════════════════════════════════════════════════════════════════════════
// v24278 — THE STUDIO, THE EASY WAY. Somebody who never saw the page makes a
// check-in screen and has it on a TV without reading anything but buttons:
//
//   the start page   "What do you want to make?": four kinds of screen drawn
//                    by the Studio's renderer, and every design there is, the
//                    ones only in this browser included
//   the simple view  one bar, the picture, one panel with plain words; More
//                    tools leads to the whole Studio, and back
//   Put it on a TV   one window, one question at a time; published once, so a
//                    TV that did not take it is asked again without publishing
//                    again; every failure says what to do and keeps the work
//   Esc              closes what is on top, then goes one page back
//   the words        nine languages or off the TV, as before: a ready message
//                    fills all nine, typed ones are filled in by a person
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
const CORE = read('fids-current', 'js', 'fids-core.js');
const SETTINGS = read('settings-site', 'public', 'settings.js');
const Strings = require('../fids-current/js/board-strings.js');
const Schema = require('../fids-current/js/studio-schema.js');
const Render = require('../fids-current/js/studio-render.js');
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
// functions of studio.js, run together over what they read
function studio(names, constants, given) {
  const box = Object.assign({ NINE, Schema, Render, JSON, Promise, URLSearchParams, setTimeout, clearTimeout, console }, given);
  vm.createContext(box);
  vm.runInContext((constants || []).map(constant).join('').replace(/\n  const /g, '\n  var ') + names.map((n) => lift(STUDIO, n)).join('\n'), box);
  return box;
}
const nine = (word) => Object.fromEntries(NINE.map((l) => [l, word + ' ' + l]));
const AIR = { id: 'yqm', iata: 'YQM', name: 'Greater Moncton' };
const design = (family, name, id) => Schema.newDocument({ airport: AIR, family, name, id });

// ═══ THE START PAGE ═══════════════════════════════════════════════════════

test('the page opens on "What do you want to make?" with four kinds, an empty screen and the designs', () => {
  assert.match(HTML, /<div class="easy-start" id="easyStart">/);
  assert.match(HTML, /<h1 id="easyStartTitle"[^>]*>What do you want to make\?<\/h1>/);
  assert.match(HTML, /<div class="studio-app" id="studioApp" hidden>/, 'the editor waits');
  assert.ok(HTML.indexOf('id="easyKinds"') < HTML.indexOf('id="easyDesigns"'), 'the kinds, then the designs');
  assert.match(HTML, /id="easyBlank">[^<]*empty screen</, 'the empty screen is still a start');
  const box = studio([], ['KINDS'], {});
  assert.deepEqual(plain(box.KINDS), [{ family: 'fids', label: 'Flight list' }, { family: 'gids', label: 'Gate' }, { family: 'bids', label: 'Baggage belt' }, { family: 'checkin', label: 'Check-in' }]);
  assert.match(lift(STUDIO, 'renderStart'), /pictureOf\(Schema\.newDocument\(\{ airport: airportContext, family: kind\.family/, 'each kind is drawn by the renderer');
  assert.match(lift(STUDIO, 'pictureOf'), /Render\.canvasHTML\(doc, renderContext\(/);
  assert.match(lift(STUDIO, 'pictureOf'), /finally \{ documentModel = open; \}/, 'drawing one never changes the design that is open');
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

test('a design says where it is in one plain line', () => {
  const { designStatus } = studio(['designStatus'], [], {});
  const tvs = [{ name: 'Gate 4', design: 'a' }, { name: 'Hall', design: 'a' }, { name: 'Bar', design: 'a' }, { name: 'Gate 1', design: 'b' }];
  assert.equal(designStatus('b', {}, tvs), 'On TV: Gate 1');
  assert.equal(designStatus('a', {}, tvs), 'On TV: Gate 4, Hall and 1 more');
  assert.equal(designStatus('c', {}, tvs), 'Saved, not on a TV');
  assert.equal(designStatus('c', {}, null), 'Saved', 'the list of TVs was not read: nothing is claimed of them');
  assert.equal(designStatus('d', undefined, tvs), 'Only on this computer');
});

test('a new screen has a name nothing else has', () => {
  const { freshName } = studio(['freshName'], [], {});
  assert.equal(freshName('Check-in', []), 'Check-in');
  assert.equal(freshName('Check-in', ['check-in ', 'Check-in 2']), 'Check-in 3');
});

test('a visit keeps nothing, and a draft an older Studio left joins the list', () => {
  assert.match(STUDIO, /addEventListener\('beforeunload', function \(\) \{ if \(view !== 'start'\) saveDraft\(\); \}\)/);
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
  assert.match(lift(STUDIO, 'refreshCloud'), /if \(view === 'full'\) return offerLocalOnce\(\); saveLocalQuietly\(\);/, 'and nobody waits for it');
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
  assert.match(lift(STUDIO, 'askDelete'), /back to the normal board/);
  const calls = [];
  let kept = [{ id: 'x' }, { id: 'y' }];
  const box = studio(['removeDesign', 'plainRefusal'], [], {
    airportContext: AIR, cloud: { docs: { x: {} }, screens: [{ design: 'x' }] }, createdHere: {}, documentModel: { id: 'y' }, answer: { status: 200, data: {} },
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
  assert.equal(box.cloud.screens[0].design, '');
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
  const state = { overlay: true, menu: true, section: true };
  const box = studio(['stepBack'], [], {
    $: (q) => q === '.studio-preview-overlay' ? (state.overlay ? { closePreview() { state.overlay = false; calls.push('preview'); } } : null) : { hidden: !state.section },
    closeMenu() { if (!state.menu) return false; state.menu = false; calls.push('menu'); return true; },
    closeSection() { state.section = false; calls.push('section'); }, leaveStudio: () => calls.push('leave'), goStart() { box.view = 'start'; calls.push('start'); },
    view: 'full', selectedModuleId: 'm', renderModulesPane() {}, renderCanvas() {}, renderInspector() { calls.push('let go'); }
  });
  for (let i = 0; i < 6; i++) box.stepBack();
  assert.deepEqual(calls, ['preview', 'menu', 'section', 'let go', 'start', 'leave']);
  assert.match(HTML, /id="easyHome">← All screens</);
  assert.match(HTML, /id="studioExit">← All screens</);
  assert.match(lift(STUDIO, 'wireEasyWay'), /\$\('#easyHome'\)\.addEventListener\('click', goStart\);\s+\$\('#studioExit'\)\.addEventListener\('click', goStart\);/, 'the buttons do what Esc does');
  assert.match(lift(STUDIO, 'goStart'), /saveDraft\(\);\s+showView\('start'\);/, 'the work is kept');
});

test('Esc in a field only leaves the field; an open window closes itself', () => {
  const run = (target, open) => {
    const calls = [];
    const box = studio(['onEscape', 'isField'], [], { $: () => ({ open }), stepBack: () => calls.push('back') });
    const event = { key: 'Escape', target: Object.assign({ blur: () => calls.push('blur') }, target), preventDefault: () => calls.push('kept') };
    box.onEscape(event);
    return calls;
  };
  assert.deepEqual(run({ tagName: 'INPUT', type: 'text' }, true), ['kept', 'blur']);
  assert.deepEqual(run({ tagName: 'TEXTAREA' }, false), ['kept', 'blur']);
  assert.deepEqual(run({ tagName: 'BODY' }, true), [], 'the browser closes its window');
  assert.deepEqual(run({ tagName: 'BUTTON' }, false), ['kept', 'back']);
  assert.match(STUDIO, /document\.addEventListener\('keydown', onEscape\);/);
  assert.doesNotMatch(lift(STUDIO, 'openLivePreview'), /addEventListener\('keydown'/, 'one place hears Esc');
});

// ═══ THE SIMPLE VIEW ══════════════════════════════════════════════════════

const panelBox = (doc) => studio(
  ['partControls', 'wordControl', 'languageLine', 'languagesLeft', 'wordIn', 'logoControl', 'swatches', 'choiceRow', 'sizeNow', 'nearestSize', 'countersOf', 'counterRange', 'counterControls', 'airlineOptions', 'airlineChoices', 'airlineNow', 'mainLanguage', 'languageOf', 'hiddenParts'],
  ['PLAIN_NAMES', 'WORD_LABELS', 'COLOURS', 'SIZES', 'WORD_SIZES', 'BOX_SIZES', 'COUNTERS_MOST'],
  { documentModel: doc, escapeHTML: Render.escapeHTML, airlinesToday: null, askAirlinesToday() {}, previewLanguage: 'en', window: SHARED }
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
  assert.match(CSS, /\.is-simple \.studio-workspace\{grid-template-columns:minmax\(0,1fr\) 320px\}/);
  assert.match(lift(STUDIO, 'renderEasyPanel'), /Click anything on the picture to change it\./);
  for (const word of ['Words', 'Picture', 'Clock', 'Colour box']) assert.ok(lift(STUDIO, 'renderEasyPanel').includes("'" + word + "'"), word);
  assert.match(lift(STUDIO, 'renderEasyPanel'), /<h3>Background<\/h3>/);
});

test('nothing left the Studio: More tools opens all of it, with a way back, and the choice is remembered', () => {
  for (const id of ['studioAddScene', 'studioUndo', 'studioRedo', 'studioPreview', 'studioAddModule', 'studioFlights', 'studioForward', 'studioBackward', 'studioDelete', 'studioRules',
    'studioScenes', 'studioFamilies', 'studioInspectorTabs', 'studioSearch', 'studioModules', 'studioZoomOut', 'studioZoomIn', 'studioGrid', 'studioSafe', 'studioSnap', 'studioState', 'studioCloud', 'studioPublish']) {
    assert.ok(HTML.includes('id="' + id + '"'), id);
  }
  for (const section of ['studio', 'templates', 'assets', 'displays', 'live']) assert.ok(HTML.includes('data-section="' + section + '"'), section);
  for (const tab of ['build', 'design', 'data', 'languages', 'motion']) assert.ok(HTML.includes('data-tab="' + tab + '"'), tab);
  assert.match(HTML, /id="studioSimple">← Simple view</);
  assert.match(lift(STUDIO, 'renderEasyPanel'), /data-easy="more">More tools</);
  assert.match(lift(STUDIO, 'bindEasyPanel'), /if \(what === 'more'\) \{ showView\('full'\); return; \}/);
  const kept = {};
  const store = { getItem: (k) => kept[k] || null, setItem: (k, v) => { kept[k] = v; } };
  const { rememberedView } = studio(['rememberedView'], ['VIEW_KEY'], { localStorage: store });
  assert.equal(rememberedView(), 'simple', 'the simple view until somebody chose');
  kept['orion_studio_view:v1'] = 'full';
  assert.equal(rememberedView(), 'full');
  assert.match(lift(STUDIO, 'showView'), /localStorage\.setItem\(VIEW_KEY, next\)/);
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

test('airlines: the ones flying today first, then every passenger airline of the boards, and All airlines', () => {
  const { airlineChoices } = studio(['airlineChoices'], [], {});
  const choices = plain(airlineChoices(['WS', 'AC', 'AC', '5X', 'ZZZ'], SHARED.FIDS_SHARED_AIRLINE, SHARED.FIDS_SHARED_OFF_BOARD));
  assert.deepEqual(choices.today.map((a) => a.code).sort(), ['AC', 'WS'], 'cargo and codes nobody knows stay out');
  assert.ok(choices.all.length > 150);
  assert.ok(!choices.all.some((a) => a.code === 'AC' || SHARED.FIDS_SHARED_OFF_BOARD.includes(a.code)));
  assert.ok(choices.all.every((a) => a.name && /^[A-Z0-9]{2}$/.test(a.code)));
  const doc = design('checkin', 'A', 'a');
  const box = studio(['setAirline', 'airlineNow', 'commitProp', 'overrideTargetScene', 'overrideEntry'], [], { documentModel: doc, selectedScene: 'default' });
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

// ═══ THE WORDS ════════════════════════════════════════════════════════════

const words = (extra) => studio(['readyWords', 'readyList', 'isReady', 'languagesLeft', 'typedWords'], ['READY_MESSAGES', 'CITY_IN_FRENCH'],
  Object.assign({ airportContext: AIR, window: { BoardStrings: Strings, FIDS_SHARED_CITY: SHARED.FIDS_SHARED_CITY } }, extra));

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

test('"In N of 9 languages" counts as the check before a TV does', () => {
  const missing = vm.runInNewContext('(' + lift(STUDIO, 'missingWords') + ')', { NINE, Render: { WORD_PROPS: Render.WORD_PROPS } });
  const box = words();
  const same = Object.fromEntries(NINE.map((l) => [l, 'Welcome']));
  for (const value of [{ en: 'Welcome' }, { en: 'Welcome', fr: 'Bienvenue' }, same, Object.fromEntries(NINE.map((l) => [l, 'AC 305'])), nine('Hello'), { fr: 'Salut' }]) {
    const asked = missing({ modules: [{ id: 't', type: 'text', enabled: true, props: { text: value } }], scenes: [] });
    assert.deepEqual(plain(box.languagesLeft(value)).sort(), plain(asked[0] ? asked[0].missing : []).sort(), JSON.stringify(value));
  }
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
  assert.equal(line.languageLine(part, 'text'), 'In 1 of 9 languages');
  assert.equal(line.languageLine({ type: 'text', props: { text: nine('x') } }, 'text'), 'In all 9 languages');
  assert.match(line.wordControl(part, 'text'), /data-easy-ready="text">Pick a ready message</);
  assert.match(line.wordControl(part, 'text'), /data-easy-nine="text">9 languages</);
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
      Sign: null, airportContext: AIR, escapeHTML: String, documentModel: { family: 'checkin' }, tv: { words: null, at: 0 }, cloud: { signedIn: true, canChange: true, screens: [] }, missingWords: () => [],
      signInWindow: (t) => calls.push(t), tvWords: () => calls.push('words'), tvWhich: (e) => calls.push('which' + (e ? ': ' + e : '')), tvOnlyHere: () => calls.push('here'), easyWindow: (t) => calls.push(t), easyClose() {},
      $: () => ({ open: true }), loadScreensList: () => Promise.resolve()
    }, given));
    box.tvNext();
    await new Promise((r) => setImmediate(r));
    return calls;
  };
  assert.deepEqual(await run({ cloud: { signedIn: false } }), ['Sign in first']);
  assert.deepEqual(await run({ Sign: { token: 't' }, cloud: { signedIn: false, loaded: false }, refreshCloud: () => new Promise(() => {}) }), ['Put it on a TV'], 'signed in, not answered yet: no second sign-in');
  assert.deepEqual(await run({ cloud: { signedIn: true, failed: 'no' } }), ['The server did not answer']);
  assert.deepEqual(await run({ cloud: { signedIn: true, canChange: false } }), ['You can look, not change']);
  assert.deepEqual(await run({ missingWords: () => [{ module: 'a', prop: 'text', missing: ['fr'] }] }), ['words']);
  assert.deepEqual(await run({}), ['Which TV?', 'which']);
  assert.match((await run({ cloud: { signedIn: true, canChange: true, screens: null } }))[1], /^which: The list of TVs could not be read\./);
  assert.deepEqual(await run({ documentModel: { family: 'baggage' } }), ['here'], 'a baggage office screen has no TV');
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
  const box = studio(['putItOn', 'publishOnce', 'notPublished', 'plainRefusal'], ['publishedAs'], {
    documentModel: doc, airportContext: AIR, tv: { change: null, words: [], at: 0 }, hushed: false,
    cloud: { docs: { a: {} }, error: '' }, documentSnapshot: () => JSON.stringify(doc), missingWords: () => [], easyBusy() {},
    cloudPublish() { calls.push('publish'); const ok = answers.publish !== false; if (ok) box.cloud.docs.a.published = 1; else box.cloud.error = 'Not published: the store did not answer.'; return Promise.resolve(ok); },
    api(method, url, body) { calls.push([method + ' ' + url, plain(body)]); return Promise.resolve(answers.tv); },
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

test('the green button names the TV; after it: Look at it, and the normal board back', () => {
  assert.match(HTML, /class="easy-button easy-go" id="easyPutOn">Put it on a TV</);
  const which = lift(STUDIO, 'tvWhich');
  assert.match(which, /'Put it on ' \+ \(picked \? picked\.name : 'a TV'\)/);
  assert.match(which, /Add a new TV/);
  assert.match(which, /Just show it on this computer/);
  const done = lift(STUDIO, 'tvDone');
  assert.match(done, /shows it within about a minute\./);
  assert.match(done, />Look at it</);
  assert.match(done, />Put the normal board back</);
  assert.match(done, /design: null/);
  const { lookAddress } = studio(['lookAddress'], [], { airportContext: AIR, documentModel: { id: 'a b' } });
  assert.equal(lookAddress(), 'player.html?ap=YQM&design=a%20b');
});

// ═══ IT FITS ══════════════════════════════════════════════════════════════

test('nothing is off to the side: no least width, side by side from 1000 px, one above the other under it', () => {
  assert.doesNotMatch(CSS, /(html|body|\.studio-app)[^{}]*\{[^}]*min-(width|height):\s*(7|11)\d\dpx/, 'the page has no least size');
  assert.doesNotMatch(CSS, /grid-template-columns:[^;}]*minmax\([6-9]\d\dpx/, 'the canvas gives way');
  const small = CSS.slice(CSS.indexOf('@media(max-width:999px)'));
  assert.match(small, /\.studio-workspace,\.is-simple \.studio-workspace\{display:block\}/);
  assert.match(small, /\.studio-bottombar\{position:sticky;bottom:0/, 'Save & publish stays in sight');
  for (const bar of ['studio-topbar', 'studio-toolbar', 'studio-bottombar']) assert.match(CSS, new RegExp('\\.' + bar + '\\{display:flex;flex-wrap:wrap'), bar);
  assert.match(HTML, /<meta name="viewport" content="width=device-width, initial-scale=1">/);
});

// ═══ EVERY CONTROL DOES WHAT IT SAYS (both views) ═════════════════════════

const ordered = (doc) => doc.modules.slice().sort((a, b) => a.order - b.order).map((m) => m.type);
test('Forward and Backward pass the next part the picked one lies on, and say when there is none left', () => {
  const doc = design('fids', 'A', 'a');
  const add = (type, order, layout) => { const m = Schema.normalizeModule({ type, order, props: {}, layout }, 'fids', order); doc.modules.push(m); return m; };
  const box = add('box', 10, { x: 0, y: 0, w: 20, h: 20 }), far = add('clock', 11, { x: 70, y: 70, w: 20, h: 20 }), over = add('text', 12, { x: 10, y: 10, w: 20, h: 20 });
  const run = studio(['stepInOrder', 'topOrder'], [], { documentModel: doc });
  const touches = (o) => o === over || o.type === 'airport-header';
  assert.equal(run.stepInOrder(box, 1, touches), true);
  assert.ok(ordered(doc).indexOf('box') > ordered(doc).indexOf('text'), 'past the clock it does not touch, over the words');
  assert.equal(run.stepInOrder(box, 1, touches), false, 'in front already');
  assert.equal(new Set(doc.modules.map((m) => m.order)).size, doc.modules.length, 'each has its own place');
  assert.equal(run.topOrder(), doc.modules.length);
  assert.ok(far);
  const shift = lift(STUDIO, 'shiftSelected');
  assert.match(shift, /in front of everything already/); assert.match(shift, /behind everything already/);
});

test('a deleted part leaves nothing picked, so a second press deletes nothing else; the states forget it', () => {
  for (const view of ['simple', 'full']) {
    const doc = design('fids', 'A', 'a');
    const [head, table] = doc.modules;
    doc.scenes[1].overrides = { [table.id]: { enabled: false } };
    const said = [];
    const box = studio(['removeModule', 'overrideTargetScene'], [], { documentModel: doc, selectedScene: 'default', selectedModuleId: table.id, view, renderModulesPane() {}, renderCanvas() {}, renderInspector() {}, saveDraft: (m) => said.push(m) });
    box.removeModule(table);
    assert.equal(box.selectedModuleId, null, view);
    assert.ok(doc.modules.length >= 2 && doc.modules.includes(head) && !doc.modules.includes(table));
    assert.ok(!(table.id in (doc.scenes[1].overrides || {})));
    assert.equal(said.length, 1);
  }
  assert.match(lift(STUDIO, 'onKeyDown'), /event\.key === 'Delete' \|\| event\.key === 'Backspace'[\s\S]{0,80}removeModule\(module\)/);
});

test('one step back gives the panel the design it went back to, also with the cursor in a field', () => {
  const doc = design('fids', 'A', 'a');
  const calls = [];
  const box = studio(['restoreSnapshot'], [], { documentModel: doc, documentSnapshot: () => JSON.stringify(doc), historySnapshot: null, selectedModuleId: 'gone', selectedScene: 'default', persistDraft() {}, render() { calls.push('render'); }, renderEasyPanel: (always) => calls.push(always), updateHistoryButtons() {} });
  box.restoreSnapshot(JSON.stringify(doc));
  assert.deepEqual(calls, ['render', true]);
  assert.equal(box.selectedModuleId, null, 'what is gone is not picked, and nothing is picked in its place');
});

test('the safe area is where the templates are: touching a part never makes it narrower', () => {
  const SAFE = /const SAFE_INSET = (\d+);/.exec(STUDIO)[1];
  assert.match(read('fids-current', 'css', 'studio-canvas.css'), new RegExp('\\.cm-safe\\{position:absolute;inset:' + SAFE + '%;'), 'the line drawn is the one that is kept');
  for (const family of Object.keys(Schema.DISPLAY_FAMILIES)) {
    const doc = design(family, 'A', 'a');
    const box = studio(['clampLayout', 'moduleKeepsSafe'], ['SAFE_INSET'], { documentModel: doc, moduleDefinition: (m) => Schema.MODULE_REGISTRY[family].find((d) => d.type === m.type) });
    for (const m of doc.modules) assert.deepEqual(plain(box.clampLayout(m.layout, box.moduleKeepsSafe(m))), plain({ x: m.layout.x, y: m.layout.y, w: m.layout.w, h: m.layout.h }), family + ' ' + m.type);
  }
  assert.match(lift(STUDIO, 'onKeyDown'), /It is at the edge of the screen already\./, 'an arrow that cannot move it says so');
});

test('every tab, section and button of More tools does something: no promise, no stand-in', () => {
  const seen = STUDIO.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/[^\n]*/g, '') + HTML.replace(/<!--[\s\S]*?-->/g, '');
  assert.doesNotMatch(seen, /coming soon|arrives? (?:with|in) |will connect|publishing phase|not (?:yet )?available|next phase|Validation<\/|Create a module/i);
  // Blocks: each free block, with a button that adds it
  const blocks = lift(STUDIO, 'renderModulesPane');
  assert.match(blocks, /Schema\.BUILDING_BLOCKS\.filter/); assert.match(blocks, /addModuleOfType\(button\.dataset\.addHere\)/);
  assert.match(STUDIO, /\$\('#studioAddHere'\)\.addEventListener\('click', openModulePalette\)/);
  // a column is a column: its handler reached every chip of the tab (align, picture)
  assert.match(lift(STUDIO, 'bindInspector'), /'#studioInspectorBody \[data-col\]'/);
  // the seconds of a language are the player's
  assert.match(lift(STUDIO, 'bindInspector'), /languages\.rotationSeconds = Math\.min\(60, Math\.max\(4,/);
  assert.match(read('fids-current', 'js', 'studio-player.js'), /rotationCounter < \(documentModel\.languages\.rotationSeconds \|\| 12\)/);
  // a section has the picture's place: the tools of the picture go with it
  assert.match(lift(STUDIO, 'showSection'), /has-tools-away/); assert.match(lift(STUDIO, 'closeSection'), /remove\('has-tools-away'\)/);
  assert.match(CSS, /\.has-tools-away \.studio-toolbar,\.has-tools-away \.bottom-tools\{display:none\}/);
});

test('More tools has the airline and the counters of a check-in screen, as the simple view', () => {
  const doc = design('checkin', 'A', 'a');
  const brand = doc.modules.find((m) => m.type === 'airline-brand'), desk = doc.modules.find((m) => m.type === 'counter-status');
  brand.props.airline = 'PD'; desk.props = { counterFrom: 5, counterTo: 7, closedCounters: [6] };
  const box = studio(['propsFields', 'counterControls', 'countersOf', 'counterRange', 'airlineOptions', 'airlineChoices'], ['COUNTERS_MOST'],
    { documentModel: doc, escapeHTML: Render.escapeHTML, airlinesToday: null, askAirlinesToday() {}, window: SHARED, wordField: (m, k) => '[' + k + ']' });
  assert.match(box.propsFields(brand), /<select data-airline>[\s\S]*<option value="PD" selected>/);
  assert.doesNotMatch(box.propsFields(brand), /\[counters\]/, 'the words of an older design only where it has them');
  brand.props.counters = 'Counters 5-7';
  assert.match(box.propsFields(brand), /\[counters\]/);
  assert.match(box.propsFields(desk), /data-counter="6" aria-pressed="true"/);
  for (const view of ['bindEasyPanel', 'bindInspector']) assert.match(lift(STUDIO, view), /bindCounters\(/, view);
});

test('in a state, the counters and the airline of that state only', () => {
  const doc = design('checkin', 'A', 'a');
  const desk = doc.modules.find((m) => m.type === 'counter-status');
  desk.props = { counterFrom: 1, counterTo: 4, closedCounters: [2] };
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

test('new words start whole in nine languages in both views; typed over in the main language, the old ones go', () => {
  const doc = design('fids', 'A', 'a');
  const given = { documentModel: doc, airportContext: AIR, window: { BoardStrings: Strings, FIDS_SHARED_CITY: SHARED.FIDS_SHARED_CITY }, selectModule() {}, renderScenes() {}, saveDraft() {}, openAssetPicker() {} };
  const box = studio(['addModuleOfType', 'newWords', 'topOrder', 'readyWords', 'readyList', 'isReady'], ['READY_MESSAGES', 'CITY_IN_FRENCH', 'WORD_SIZES'], given);
  box.addModuleOfType('text');
  const added = doc.modules[doc.modules.length - 1];
  assert.equal(added.type, 'text');
  assert.deepEqual(NINE.filter((l) => !added.props.text[l]), [], 'what the picture says, a TV says');
  assert.ok(box.isReady(added.props.text));
  assert.equal(added.order, Math.max(...doc.modules.map((m) => m.order)), 'in front');
  assert.match(lift(STUDIO, 'bindInspector'), /previewLanguage === mainLanguage\(\) && isReady\(words\) \? typedWords\(words, previewLanguage, typed, true\)/);
});

test('the emergency starter is the red screen, its words whole in nine languages from the store', () => {
  const box = studio(['templateDocument'], [], { airportContext: AIR, window: { BoardStrings: Strings } });
  const doc = box.templateDocument({ id: 'emergency-override', family: 'fids', name: 'Emergency' });
  assert.equal(doc.canvas.background, '#7f1114');
  assert.deepEqual([...new Set(doc.modules.map((m) => m.type))], ['text']);
  for (const m of doc.modules) for (const l of NINE) assert.ok(m.props.text[l], l);
  assert.equal(doc.modules[1].props.text.fr, Strings.bs('followStaff', 'fr'));
  assert.ok(Schema.validateDocument(doc).valid);
  const blank = box.templateDocument({ id: 'blank', family: 'fids', name: 'x' });
  assert.equal(blank.modules.filter((m) => m.enabled !== false).length, 0);
});

test('the Assets section puts a picture on the screen and takes one from this computer, for an Admin, in the media library', async () => {
  const assets = lift(STUDIO, 'renderAssetWorkspace');
  assert.match(assets, /addModuleOfType\('image', \{ src: path \}\)/);
  assert.match(assets, /pictureFromHere\(UPLOAD_KINDS\[selected\]/);
  const KINDS = studio([], ['UPLOAD_KINDS'], {}).UPLOAD_KINDS;
  const worker = read('workers', 'fids-proxy.js');
  for (const kind of new Set(Object.values(plain(KINDS)))) assert.ok(worker.includes("'" + kind + "'") || worker.includes('"' + kind + '"'), 'the server has ' + kind);
  const sent = [], said = [];
  const up = (cloud) => studio(['uploadPicture'], [], { cloud, toast: (t) => said.push(t), encodeURIComponent, mediaLibrary: [], cloudRefusal: () => '', api: (m, p) => { sent.push(m + ' ' + p); return Promise.resolve({ status: 200, data: { item: { url: '/x.png' } } }); } });
  const png = { type: 'image/png', size: 10 };
  assert.equal(await up({ signedIn: false }).uploadPicture(png, 'a'), '');
  assert.equal(await up({ signedIn: true, role: 'manager' }).uploadPicture(png, 'a'), '');
  assert.equal(sent.length, 0); assert.equal(said.length, 2, 'and each is told what to do');
  assert.equal(await up({ signedIn: true, role: 'admin' }).uploadPicture(png, 'Sand & sea', 'background'), '/x.png');
  assert.deepEqual(sent, ['POST /api/media-library/upload?category=background&label=Sand%20%26%20sea']);
});

test('the picture has its clock and its date in the language it is shown in, as the TV writes them', () => {
  const at = Date.parse('2026-12-20T18:05:00Z');
  const RealDate = Date;
  class FixedDate extends RealDate { constructor(...a) { super(...(a.length ? a : [at])); } static now() { return at; } }
  const words = { ...Strings, clockNow: (d) => d };
  const doc = design('fids', 'A', 'a');
  doc.airport.timezone = 'America/Moncton';
  const mine = studio(['clockNow'], [], { documentModel: doc, window: { BoardStrings: words }, Date: FixedDate }).clockNow;
  const tv = { documentModel: doc, BoardStrings: words, Date: FixedDate };
  vm.createContext(tv);
  vm.runInContext(lift(read('fids-current', 'js', 'studio-player.js'), 'clockNow') + '\nthis.clockNow = clockNow;', tv);
  for (const lang of NINE) assert.deepEqual(plain(mine(lang)), plain(tv.clockNow(lang)), lang);
  assert.equal(mine('en').time, '2:05pm');
  assert.equal(mine('fr').time, '14:05');
  assert.match(mine('fr').date, /dimanche 20 décembre/);
  assert.equal(mine('en').minutes, 14 * 60 + 5);
  assert.match(lift(STUDIO, 'renderContext'), /clock: clockNow\(language\.code\)/);
});
