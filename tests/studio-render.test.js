'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Schema = require('../fids-current/js/studio-schema.js');
const Render = require('../fids-current/js/studio-render.js');

// THE PAGE. The Studio and the player load js/shared-names.js before the
// renderer, and the renderer reads the airline tables of the boards off the
// page as it draws a row. Here the page is this process: the file fills a
// window of its own, and its three airline tables are put on globalThis, where
// the renderer looks for them (on window, in a browser).
const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const SHARED = {};
vm.runInNewContext(read('fids-current/js/shared-names.js'), { window: SHARED });
const AIRLINE_TABLES = ['FIDS_SHARED_AIRLINE', 'FIDS_SHARED_TILE', 'FIDS_SHARED_EMBLEM', 'FIDS_SHARED_WORDMARK', 'FIDS_SHARED_CITY', 'FIDS_SHARED_SUBLINE'];
for (const name of AIRLINE_TABLES) globalThis[name] = SHARED[name];

// A table of fids-core.js as it is written there: the object literal, cut at
// its own closing brace (quotes and comments skipped), and read.
function coreTable(name) {
  const CORE = read('fids-current/js/fids-core.js');
  const at = CORE.indexOf('\nconst ' + name + ' = {');
  assert.ok(at >= 0, name + ' is in fids-core.js');
  const start = CORE.indexOf('{', at);
  let depth = 0;
  let end = start;
  for (; end < CORE.length; end++) {
    const ch = CORE[end];
    if (ch === "'" || ch === '"') {
      for (end++; end < CORE.length && CORE[end] !== ch; end++) if (CORE[end] === '\\') end++;
      continue;
    }
    if (ch === '/' && CORE[end + 1] === '/') { end = CORE.indexOf('\n', end); continue; }
    if (ch === '/' && CORE[end + 1] === '*') { end = CORE.indexOf('*/', end) + 1; continue; }
    if (ch === '{') depth++;
    else if (ch === '}' && --depth === 0) break;
  }
  return vm.runInNewContext('(' + CORE.slice(start, end + 1) + ')');
}

function context(overrides) {
  return Object.assign({
    airport: { id: 'yqm', iata: 'YQM', name: 'Greater Moncton Roméo LeBlanc International Airport', siteHost: 'yqm.orionconnected.com' },
    family: 'fids',
    canvas: { width: 1920, height: 1080 },
    language: 'en',
    direction: 'ltr',
    scene: 'default',
    clock: { time: '9:21 PM', date: 'Tuesday, August 18' },
    weather: { temperature: 22, unit: 'C', condition: 'Clear' },
    rows: {
      departures: [['AC 1983', 'Toronto (YYZ)', '4', '5:30 AM', 'On time'], ['AC 7995', 'Montréal (YUL)', '4', '11:05 AM', 'Delayed']],
      arrivals: [['AC 1983', 'Toronto (YYZ)', '1', '9:08 PM', 'Arrived']]
    },
    nextLanguage: 'FR in 12s',
    selectedId: null,
    editing: false
  }, overrides || {});
}

// A design as one was saved to v24278, with the three ready states and their
// rules: a TV plays them as before, and a new design has none of them.
function savedDesign(family) {
  const document = Schema.newDocument({ family });
  delete document.scenes;
  return Schema.normalizeDocument(document);
}

// the words of a piece of a page, without its tags
const textOf = (html) => html.split('<').map((piece, i) => (i ? piece.slice(piece.indexOf('>') + 1) : piece)).join('');

test('the canvas is painted entirely from the document model', () => {
  const document = Schema.newDocument({ family: 'fids' });
  const html = Render.canvasHTML(document, context());
  for (const module of document.modules.filter((item) => item.enabled !== false)) {
    assert.ok(html.includes('data-module-id="' + module.id + '"'), module.type + ' rendered');
  }
  assert.ok(html.includes('AC 1983'));
  assert.ok(html.includes('left:' + document.modules[0].layout.x + '%'));
});

test('disabled modules stay off the canvas', () => {
  const document = Schema.newDocument({ family: 'fids' });
  document.modules[2].enabled = false;
  const html = Render.canvasHTML(document, context());
  assert.ok(!html.includes('data-module-id="' + document.modules[2].id + '"'));
});

test('tokens resolve from live context and never leak markup', () => {
  const resolved = Render.resolveTokens('{airport.iata} <b>{flight.flight}</b> to {flight.city} at {flight.time} — {weather.temp}', context());
  // the time is the boards' clock in the screen's language (board-strings.js)
  assert.equal(resolved, 'YQM &lt;b&gt;AC 1983&lt;/b&gt; to Toronto (YYZ) at 5:30am — 22°C');
  assert.equal(Render.resolveTokens('{flight.time} {flight.status}', context({ language: 'fr' })), '05:30 À l&#39;heure');
  assert.equal(Render.resolveTokens('{unknown.token}', context()), '{unknown.token}');
});

test('editing mode marks the selected module and offers resize handles', () => {
  const document = Schema.newDocument({ family: 'fids' });
  const selected = document.modules[1].id;
  const html = Render.canvasHTML(document, context({ editing: true, selectedId: selected }));
  assert.ok(html.includes('is-selected'));
  assert.ok(html.includes('data-handle="se"'));
  const viewer = Render.canvasHTML(document, context({ editing: false, selectedId: selected }));
  assert.ok(!viewer.includes('data-handle'));
});

test('the emergency state takes over every family without editing the modules', () => {
  const document = Schema.newDocument({ family: 'bids' });
  const html = Render.canvasHTML(document, context({ family: 'bids', scene: 'emergency' }));
  assert.ok(html.includes('cm-emergency'));
  assert.ok(html.includes('EMERGENCY'));
  assert.ok(html.includes('Follow staff instructions'));
  // in the language on screen, never English on an Arabic screen
  const ar = Render.canvasHTML(document, context({ family: 'bids', scene: 'emergency', language: 'ar', direction: 'rtl' }));
  assert.ok(ar.includes('حالة طوارئ') && ar.includes('يرجى اتباع تعليمات الموظفين'));
  assert.ok(!/Follow staff/.test(ar));
});

test('a Studio screen speaks the language it is showing: heads, statuses, the empty table', () => {
  const document = Schema.newDocument({ family: 'fids' });
  for (const [l, words] of [['de', ['Fluggesellschaft', 'Pünktlich']], ['ja', ['航空会社', '定刻']], ['ar', ['شركة الطيران', 'في الموعد']]]) {
    const html = Render.canvasHTML(document, context({ language: l }));
    for (const w of words) assert.ok(html.includes(w), `${l}: ${w}`);
    assert.ok(!/>Airline<|>On time</.test(html), `${l}: no English head or status`);
  }
});

test('scene emphasis reaches flight rows through data, not extra CSS files', () => {
  const document = Schema.newDocument({ family: 'fids' });
  const html = Render.canvasHTML(document, context({ scene: 'delay' }));
  assert.ok(html.includes('row-alert'));
});

test('a state is its own design — overrides change layout, visibility and props per state', () => {
  const document = savedDesign('fids');
  const table = document.modules.find((module) => module.type === 'flight-table');
  const advertisement = document.modules.find((module) => module.type === 'advertisement');
  const delay = document.scenes.find((scene) => scene.id === 'delay');
  delay.overrides = {
    [table.id]: { layout: { x: 2, y: 23, w: 96, h: 64 } },
    [advertisement.id]: { enabled: false, props: { headline: 'Delays in effect' } }
  };
  const effective = Render.effectiveModules(document, 'delay');
  assert.equal(effective.find((module) => module.id === table.id).layout.w, 96);
  assert.equal(effective.find((module) => module.id === advertisement.id).enabled, false);
  assert.equal(effective.find((module) => module.id === advertisement.id).props.headline, 'Delays in effect');
  const base = Render.effectiveModules(document, 'default');
  assert.equal(base.find((module) => module.id === table.id).layout.w, table.layout.w);
  assert.notEqual(base.find((module) => module.id === advertisement.id).enabled, false);
  const html = Render.canvasHTML(document, context({ scene: 'delay' }));
  assert.ok(!html.includes('data-module-id="' + advertisement.id + '"'));
});

test('state rules pick the layout from live data, honouring priority, defaulting otherwise', () => {
  const document = savedDesign('fids');
  assert.equal(Render.evaluateStateRules(Schema.newDocument({ family: 'fids' }), context()), 'default', 'a new design has the usual look alone');
  assert.equal(Render.evaluateStateRules(document, context()), 'delay');
  const calm = context({ rows: { departures: [['AC 1', 'X', '1', '5:00 AM', 'On time']], arrivals: [] } });
  assert.equal(Render.evaluateStateRules(document, calm), 'default');
  const boarding = context({ rows: { departures: [['AC 1', 'X', '1', '5:00 AM', 'Boarding'], ['AC 2', 'Y', '2', '6:00 AM', 'Delayed']], arrivals: [] } });
  assert.equal(Render.evaluateStateRules(document, boarding), 'delay');
  document.scenes.find((scene) => scene.id === 'highlight').priority = 90;
  assert.equal(Render.evaluateStateRules(document, boarding), 'highlight');
});

test('building blocks render styled content with sanitized values', () => {
  const text = Schema.normalizeModule({ type: 'text', props: { text: '{airport.iata} loves you', size: 3, color: '#f9c20b' } }, 'fids', 0);
  const textHTML = Render.moduleContent(text, context());
  assert.ok(textHTML.includes('YQM loves you'));
  assert.ok(textHTML.includes('font-size:3cqw'));
  assert.ok(textHTML.includes('color:#f9c20b'));
  const hostile = Render.moduleContent(Schema.normalizeModule({ type: 'text', props: { text: 'x', color: 'red;background:url(evil)' } }, 'fids', 0), context());
  assert.ok(hostile.includes('color:#ffffff'));
  const box = Render.moduleContent(Schema.normalizeModule({ type: 'box', props: { fill: '#123456', skew: -20 } }, 'fids', 0), context());
  assert.ok(box.includes('skewX(-20deg)'));
  // an empty picture block: a hint in the editor, nothing on a TV
  const image = Render.moduleContent(Schema.normalizeModule({ type: 'image', props: {} }, 'fids', 0), context({ editing: true }));
  assert.ok(image.includes('Pick a picture'));
  assert.equal(Render.moduleContent(Schema.normalizeModule({ type: 'image', props: {} }, 'fids', 0), context()), '');
  // a screen made from empty is in the letters of the boards; an older design keeps its own
  const drawn = (with_) => { const d = Schema.newDocument({ family: 'fids', airport: context().airport }); d.modules = (with_ ? d.modules : []).concat(['text', 'clock'].map((type, i) => Schema.normalizeModule({ type, id: 'own' + i, order: 30 + i, props: type === 'text' ? { text: { en: 'Hello' } } : {} }, 'fids', i))); return Render.canvasHTML(d, context()); };
  // v24298 - the board face, Orion Nord
  assert.equal((drawn(false).match(/class="fx-(text|clockblock)"[^>]*font-family:[^"]*Orion Nord/g) || []).length, 2);
  assert.doesNotMatch(drawn(true), /Bricolage|Orion Nord/);
  const clock = Render.moduleContent(Schema.normalizeModule({ type: 'clock', props: {} }, 'fids', 0), context());
  assert.ok(clock.includes('9:21 PM'));
});

test('an empty display invites building instead of rendering nothing', () => {
  const blank = Schema.newDocument({ family: 'fids', blank: true, name: 'Blank' });
  assert.ok(Render.canvasHTML(blank, context({ editing: true })).includes('cm-blank'));
  assert.ok(!Render.canvasHTML(blank, context({ editing: false })).includes('cm-blank'));
});

test('airline codes parse from flight numbers, digits included', () => {
  const NAMES = SHARED.FIDS_SHARED_AIRLINE;
  assert.equal(Render.airlineFromFlight('AC 1983').name, NAMES.AC);
  assert.equal(Render.airlineFromFlight('F8 1620').name, NAMES.F8);
  assert.equal(Render.airlineFromFlight('AC1983').code, 'AC');
  assert.equal(Render.airlineFromFlight('WS 3452').name, NAMES.WS);
  // a code that ends in a digit with no space before the number, and a number
  // with a letter after it: these read as F, G, U and AC1
  for (const [flight, code] of [['F81620', 'F8'], ['G31234', 'G3'], ['U21234', 'U2'], ['9K123', '9K'],
    ['BBQ2211A', 'BBQ'], ['AC123A', 'AC'], ['9K', '9K'], ['ws 3452', 'WS'], ['', '']]) {
    assert.equal(Render.airlineFromFlight(flight).code, code, JSON.stringify(flight));
  }
});

// ── AN AIRLINE PRINTS ITS NAME OR NOTHING, NEVER ITS CODE ──────────────────
// Offline renders of 2026-11-30 showed 9K, KG and VL as bare codes, in the
// logo cell and in the Airline column: the Studio named 15 carriers from a
// table of its own and asked for art by the code of the flight. A row names
// its airline from AIRLINE_NAME of the boards and draws the art of the row of
// the board (IATA_TO_TILE_ICAO, then IATA_TO_EMBLEM), all through
// js/shared-names.js. The row below has only those two cells.
const LOGO_CELL = /^<span class="fx-logo">(?:<img src="([^"]*)" alt="" onerror="this\.style\.visibility='hidden'">)?<\/span>/;
// (data-fit: a name too long for its column is made smaller, never cut, and
// its column with it, data-fit-group; v24237)
const NAME_CELL = /<span class="fx-airline" data-field="flight" data-fit data-fit-group="[A-Za-z0-9_-]+:airline">([^<]*)<\/span>$/;
const AIRLINE_ONLY = (() => {
  const table = Schema.newDocument({ family: 'fids' }).modules.find((module) => module.type === 'flight-table');
  table.props.columns = { destination: false, flight: false, gate: false, time: false, status: false };
  return table;
})();
function airlineRow(flight) {
  const html = Render.moduleContent(AIRLINE_ONLY, context({ rows: { departures: [[flight, 'Toronto (YYZ)', '4', '5:30 AM', 'On time']], arrivals: [] }, nowMs: 0 }));
  const row = html.match(/<div class="fx-row" style="[^"]*">([\s\S]*?)<\/div>/);
  assert.ok(row, JSON.stringify(flight) + ' is drawn as a row');
  return row[1];
}

test('every airline the boards name prints its name on a Studio row, beside the art of the row of the board, never its code', () => {
  const NAMES = coreTable('AIRLINE_NAME');
  const codes = Object.keys(NAMES);
  assert.ok(codes.length > 200, codes.length + ' codes in AIRLINE_NAME');
  // the two the renders showed that the boards name today (VL joins with its art)
  assert.ok(NAMES['9K'] && NAMES.KG, '9K and KG are named on the boards');
  for (const code of codes) {
    const name = String(NAMES[code]).trim();
    assert.ok(name && name.toUpperCase() !== code, code + ' is named by more than its code');
    const art = SHARED.FIDS_SHARED_TILE[code] || SHARED.FIDS_SHARED_EMBLEM[code];
    for (const flight of [code + ' 123', code + '123']) {
      const row = airlineRow(flight);
      const logo = row.match(LOGO_CELL);
      const named = row.match(NAME_CELL);
      assert.ok(logo, flight + ': the logo cell holds art or nothing, never letters: ' + row);
      assert.ok(named, flight + ': the Airline cell: ' + row);
      assert.equal(logo[0].length + named[0].length, row.length, flight + ': the two cells and nothing else: ' + row);
      assert.equal(named[1], Render.escapeHTML(name), flight + ' prints ' + name);
      assert.equal(logo[1], art ? Render.escapeHTML(art) : undefined, flight + ': ' + (art || 'no art, an empty square'));
    }
  }
});

test('a code the boards do not name prints nothing of its airline, and a page without their tables names none', () => {
  const NAMES = coreTable('AIRLINE_NAME');
  // P3 and WR were named by the table of the Studio alone; ZZ, Q9 and ZZZ by nobody
  const unnamed = ['P3', 'WR', 'ZZ', 'Q9', 'ZZZ'].filter((code) => !Object.prototype.hasOwnProperty.call(NAMES, code));
  assert.ok(unnamed.length >= 3, unnamed.join(' '));
  for (const code of unnamed) {
    for (const flight of [code + ' 123', code + '123']) {
      const row = airlineRow(flight);
      assert.match(row, /^<span class="fx-logo">(?:<img [^>]*>)?<\/span><span class="fx-airline" data-field="flight" data-fit data-fit-group="[A-Za-z0-9_-]+:airline"><\/span>$/, flight + ': ' + row);
    }
  }
  // shared-names.js did not arrive: no name, no art, and still no code
  const saved = AIRLINE_TABLES.map((name) => globalThis[name]);
  try {
    for (const name of AIRLINE_TABLES) delete globalThis[name];
    for (const flight of ['AC 1983', '9K 123', 'KG123']) {
      assert.equal(airlineRow(flight), '<span class="fx-logo"></span><span class="fx-airline" data-field="flight" data-fit data-fit-group="' + AIRLINE_ONLY.id + ':airline"></span>', flight);
    }
  } finally {
    AIRLINE_TABLES.forEach((name, index) => { globalThis[name] = saved[index]; });
  }
});

test('the Studio and the player load the tables of the boards before the renderer, which keeps none of its own', () => {
  for (const page of ['fids-current/studio/index.html', 'fids-current/studio/player.html']) {
    const html = read(page);
    const at = (file) => html.indexOf('<script src="../js/' + file + '?v=');
    const build = (file) => (html.slice(at(file)).match(/\?v=(\d+)"/) || [])[1];
    assert.ok(at('shared-names.js') > 0, page + ' loads shared-names.js');
    assert.ok(at('shared-names.js') < at('studio-render.js'), page + ' loads shared-names.js before studio-render.js');
    assert.equal(build('shared-names.js'), build('studio-render.js'), page + ' loads both at one build');
  }
  const SRC = read('fids-current/js/studio-render.js');
  assert.doesNotMatch(SRC, /AIRLINE_NAMES|-glossy\.svg|logos\/airline-tiles\//, 'studio-render.js holds no table of airlines and no logo path of its own');
  assert.match(SRC, /page\.FIDS_SHARED_TILE[\s\S]*page\.FIDS_SHARED_EMBLEM/, 'the tile first, then the emblem, as the row of the board');
});

test('flight tables page automatically and honour column toggles', () => {
  const document = Schema.newDocument({ family: 'fids' });
  const table = document.modules.find((module) => module.type === 'flight-table');
  table.props.maxRows = 3;
  table.props.columns = { airline: false };
  const rows = [];
  for (let index = 0; index < 8; index += 1) rows.push(['AC ' + (100 + index), 'City ' + index, '4', '5:30 AM', 'On time']);
  const pageOne = Render.canvasHTML(document, context({ rows: { departures: rows, arrivals: [] }, nowMs: 0 }));
  assert.ok(pageOne.includes('PAGE 1 / 3'));
  assert.ok(pageOne.includes('AC 100') && !pageOne.includes('AC 104'));
  assert.ok(!pageOne.includes('>Airline<'));
  const pageTwo = Render.canvasHTML(document, context({ rows: { departures: rows, arrivals: [] }, nowMs: 9000 }));
  assert.ok(pageTwo.includes('PAGE 2 / 3'));
  assert.ok(pageTwo.includes('AC 104'));
});

test('the header carries a changeable brand logo', () => {
  const document = Schema.newDocument({ family: 'fids' });
  const withLogo = Render.canvasHTML(document, context({ brandLogo: 'data:image/svg+xml;base64,AAAA' }));
  assert.ok(withLogo.includes('fx-brand-logo'));
  const withoutLogo = Render.canvasHTML(document, context({}));
  assert.ok(withoutLogo.includes('fx-orbit'));
});

test('departure boards sort by time, offer manual order, and show cancelled in red', () => {
  const document = Schema.newDocument({ family: 'fids' });
  const table = document.modules.find((module) => module.type === 'flight-table');
  const rows = [
    ['AC 2', 'B', '1', '11:05 AM', 'On time'],
    ['AC 1', 'A', '1', '5:30 AM', 'Cancelled'],
    ['AC 3', 'C', '1', '9:15 PM', 'On time']
  ];
  const sorted = Render.canvasHTML(document, context({ rows: { departures: rows, arrivals: [] }, nowMs: 0 }));
  assert.ok(sorted.indexOf('AC 1') < sorted.indexOf('AC 2'));
  assert.ok(sorted.indexOf('AC 2') < sorted.indexOf('AC 3'));
  assert.ok(sorted.includes('status-bad'));
  table.props.sort = 'manual';
  const manual = Render.canvasHTML(document, context({ rows: { departures: rows, arrivals: [] }, nowMs: 0 }));
  assert.ok(manual.indexOf('AC 2') < manual.indexOf('AC 1'));
});

test('the picture in the Studio is the one of the TV: no grid, no safe line, no button and no name of a state on it', () => {
  const document = savedDesign('fids');
  const given = { rows: { departures: [['AC 2', 'B', '1', '11:05 AM', 'On time'], ['AC 1', 'A', '1', '5:30 AM', 'On time']], arrivals: [] }, nowMs: 0, scene: 'delay', sceneLabel: 'Delay emphasis', dataBadge: 'PREVIEW', showGrid: true, showSafe: true };
  const draw = (more) => Render.canvasHTML(document, context(Object.assign({}, given, more)));
  assert.equal(draw({ editing: true }), draw({ editing: false }));
  // picked, it has its frame and nothing else more
  const table = document.modules.find((module) => module.type === 'flight-table');
  const picked = draw({ editing: true, selectedId: table.id });
  assert.equal(picked.slice(0, picked.indexOf('<div class="cm-frame"')).replace(' is-selected', ''), draw({ editing: false }));
  assert.doesNotMatch(picked, /<button|Delay emphasis|PREVIEW|cm-grid|cm-safe/);
});

// The baggage office is gone. One that was saved is still read, and nothing of
// it throws: its parts draw nothing, in the Studio and anywhere else.
test('a saved baggage office screen draws nothing of its own and throws nowhere', () => {
  const layout = { x: 2, y: 21, w: 44, h: 60 };
  const saved = Schema.normalizeDocument({ schema: 'orion.airport-display-studio', schemaVersion: 1, id: 'ramp', name: 'Ramp', family: 'baggage', canvas: { width: 2560, height: 1080 },
    modules: ['ramp-milestones', 'transfer-bags', 'belt-health', 'passenger-preview'].map((type, i) => ({ id: 'm' + i, type, enabled: true, order: i, props: {}, layout })) });
  for (const scene of saved.scenes) for (const editing of [false, true]) for (const language of NINE) {
    const given = context({ family: 'baggage', canvas: saved.canvas, scene: scene.id, editing, language, nowMs: 0 });
    const html = Render.canvasHTML(saved, given);
    assert.deepEqual([...html.matchAll(/data-module-type="([^"]+)" style="[^"]*"><\/div>/g)].map((m) => m[1]), ['ramp-milestones', 'transfer-bags', 'belt-health', 'passenger-preview']);
    assert.equal(Render.evaluateStateRules(saved, given), 'delay');
    assert.deepEqual(Object.keys(Render.partsSince({}, saved, scene.id, 5)), ['m0', 'm1', 'm2', 'm3']);
  }
  for (const word of ['Ramp milestones', 'BELT HEALTH', 'ops-panel']) for (const file of ['js/studio-render.js', 'css/studio-modules.css', 'js/studio-schema.js']) assert.ok(!read('fids-current/' + file).includes(word), file + ': ' + word);
});

test('time-window rules match daily windows, including overnight wrap', () => {
  const rule = { kind: 'time', from: '22:00', to: '05:00' };
  assert.equal(Render.sceneRuleMatches(rule, context({ clock: { minutes: 23 * 60 } })), true);
  assert.equal(Render.sceneRuleMatches(rule, context({ clock: { minutes: 3 * 60 } })), true);
  assert.equal(Render.sceneRuleMatches(rule, context({ clock: { minutes: 12 * 60 } })), false);
  const daytime = { kind: 'time', from: '09:00', to: '17:00' };
  assert.equal(Render.sceneRuleMatches(daytime, context({ clock: { minutes: 10 * 60 } })), true);
  assert.equal(Render.sceneRuleMatches(daytime, context({ clock: { minutes: 18 * 60 } })), false);
});

// ═══ CHECK-IN: ONLY WHAT IS KNOWN (v24278) ════════════════════════════════
// The check-in screen named Air Canada when no airline was picked, put the
// first departure of any airline under that name, called every counter open
// and gave a waiting time nothing measures.
const NINE = ['en', 'fr', 'es', 'de', 'it', 'pt', 'ja', 'zh', 'ar'];
const Strings = require('../fids-current/js/board-strings.js');
const HALL = [
  ['WS 3355', 'Calgary (YYC)', '2', '5:10 AM', 'Boarding'], ['AC 1983', 'Toronto (YYZ)', '4', '5:30 AM', 'On time'],
  ['PD 2294', 'Ottawa (YOW)', '—', '6:00 AM', 'Delayed'], ['AC 7995', 'Montréal (YUL)', '—', '11:05 AM', 'Scheduled'],
  ['AC 8001', 'Halifax (YHZ)', '1', '12:05 PM', 'Cancelled'], ['AC 8002', 'Halifax (YHZ)', '1', '1:05 PM', 'On time'], ['AC 8003', 'Halifax (YHZ)', '1', '2:05 PM', 'On time']
];
function desk(props, overrides) {
  const document = Schema.newDocument({ family: 'checkin' });
  for (const [type, p] of Object.entries(props || {})) {
    if (type === 'words') continue;
    document.modules.find((m) => m.type === type).props = p;
  }
  const html = Render.canvasHTML(document, context(Object.assign({ family: 'checkin', strictWords: true, rows: { departures: HALL, arrivals: [] } }, overrides || {})));
  const part = (type) => { const at = html.indexOf('data-module-type="' + type + '"'); const next = html.indexOf('class="canvas-module', at); return html.slice(at, next === -1 ? undefined : next); };
  return { html, part };
}

// Words that staff typed are there in the languages of the screen when a
// design goes on a TV; the airport or the TV can have others afterwards.
test('a screen in languages its words do not have: the words are shown in the ones they have, marked as such, and no place is empty', () => {
  const said = { en: 'Keep left!', fr: 'Serrez à gauche!' }, only = { ar: 'ابق على اليسار!' };
  const kinds = [['fids', 'text', ['text']], ['fids', 'advertisement', ['headline', 'body']], ['fids', 'airport-header', ['title', 'brandName']], ['fids', 'weather', ['ticker']], ['gids', 'boarding-state', ['body']], ['bids', 'oversize-message', ['title', 'body']]];
  const drawn = (family, type, props, over) => Render.moduleContent({ id: 'w', type, props }, context(Object.assign({ family, strictWords: true }, over)));
  for (const [family, type, keys] of kinds) {
    const own = (words) => Object.fromEntries(keys.map((key) => [key, words]));
    const times = (html, piece) => html.split(piece).length - 1;
    // the language on screen: as it always was, with no mark round it
    const plain = drawn(family, type, own(said), { language: 'fr', direction: 'ltr', turns: ['en', 'fr'] });
    assert.equal(times(plain, 'Serrez à gauche!'), keys.length, type);
    assert.equal(times(plain, 'class="bs-h"'), 0, type);
    // a TV in Japanese and Arabic: English, then French, each read from the left
    for (const [language, direction, lang, words] of [['ja', 'ltr', 'en', 'Keep left!'], ['ar', 'rtl', 'fr', 'Serrez à gauche!']]) {
      const html = drawn(family, type, own(said), { language, direction, turns: ['ja', 'ar'] });
      assert.equal(times(html, '<span class="bs-h" lang="' + lang + '" dir="ltr">' + words + '</span>'), keys.length, type + ' in ' + language + ': ' + html.slice(0, 300));
    }
    // one language of the screen is there: it stays
    assert.equal(times(drawn(family, type, own(said), { language: 'es', direction: 'ltr', turns: ['en', 'es'] }), '<span class="bs-h" lang="en" dir="ltr">Keep left!</span>'), keys.length, type);
    // words in Arabic read from the right on an English screen
    assert.equal(times(drawn(family, type, own(only), { language: 'en', direction: 'ltr', turns: ['en', 'fr'] }), '<span class="bs-h" lang="ar" dir="rtl">' + only.ar + '</span>'), keys.length, type);
  }
  // Quebec: French first of the two
  assert.equal(Render.wordsFor(said, { language: 'es', turns: ['es', 'de'], airport: { iata: 'YUL' } }), 'Serrez à gauche!');
  // a check-in screen shows two at a time: those of the two it has, else two it has
  const halves = (languages, words, direction, type) => [...desk({ [type || 'queue-guidance']: typeof words === 'string' || words.en || words.ar ? { body: words } : words }, { languages, language: languages[0], direction: direction || 'ltr' }).part(type || 'queue-guidance').matchAll(/<span class="bs-h ck-half[^"]*" lang="(\w+)"( dir="rtl")?>((?:<bdi dir="ltr">)?)([^<]*)/g)].map((m) => [m[1], m[2] ? 'rtl' : '', m[3] ? 'ltr' : '', m[4]]);
  assert.deepEqual(halves(['en', 'fr'], said), [['en', '', '', 'Keep left!'], ['fr', '', '', 'Serrez à gauche!']]);
  assert.deepEqual(halves(['en', 'es'], said), [['en', '', '', 'Keep left!']]);
  assert.deepEqual(halves(['de', 'it'], said), [['en', '', '', 'Keep left!'], ['fr', '', '', 'Serrez à gauche!']]);
  assert.deepEqual(halves(['ar', 'ja'], said, 'rtl'), [['en', '', 'ltr', 'Keep left!'], ['fr', '', 'ltr', 'Serrez à gauche!']]);
  assert.deepEqual(halves(['en', 'fr'], only), [['ar', 'rtl', '', only.ar]]);
  // the message and the words after it: both in a language they were both typed in
  const line = { title: { en: 'Passport ready', fr: 'Passeport en main', es: 'Pasaporte' }, body: { en: 'Keep left!', fr: 'Serrez à gauche!', de: 'Links' } };
  assert.deepEqual(halves(['es', 'de'], line, 'ltr', 'passenger-message').map((half) => half[3]), ['Passport ready · Keep left!', 'Passeport en main · Serrez à gauche!']);
});
const flightsOf = (part) => [...part.matchAll(/data-field="flight" data-fit data-fit-group="[^"]*:flight">([^<]*)</g)].map((m) => m[1]);

test('check-in: the airline that was picked, by the art and name of the boards; none picked is the airport, and never an airline nobody chose', () => {
  const ac = desk({ 'airline-brand': { airline: 'ac' } });
  assert.match(ac.part('airline-brand'), /<img class="ck-letters" src="\/logos\/airlines\/star-lockups\/AC\.svg"/, 'the lettering of the gate sign');
  assert.match(ac.part('airline-brand'), />AIR CANADA</, 'and its name, for when the picture does not load');
  assert.deepEqual(flightsOf(ac.part('flight-assignment')), ['AC1983', 'AC7995', 'AC8001', 'AC8002', 'AC8003'], 'its own flights, as many as stand there');
  // an emblem beside the lettering, or the lettering alone where it is the whole mark
  const ws = desk({ 'airline-brand': { airline: 'WS' } }).part('airline-brand');
  assert.ok(ws.includes('class="ck-mark" src="' + SHARED.FIDS_SHARED_EMBLEM.WS + '"') && ws.includes('class="ck-letters" src="' + SHARED.FIDS_SHARED_WORDMARK.WS[0] + '"'));
  const pd = desk({ 'airline-brand': { airline: 'PD' } }).part('airline-brand');
  assert.ok(pd.includes(SHARED.FIDS_SHARED_WORDMARK.PD[0])); assert.doesNotMatch(pd, /ck-mark/);
  const all = desk({});
  assert.doesNotMatch(all.part('airline-brand'), /AIR CANADA|ck-art|ck-tab/i);
  assert.match(all.part('airline-brand'), /class="ck-head is-airport/);
  assert.match(all.part('airline-brand'), /aria-label="[^"]*Greater Moncton Roméo LeBlanc International Airport[^"]*"><img src="\/logos\/airports\/mark-CYQM-colour\.svg"/);
  assert.deepEqual(flightsOf(all.part('flight-assignment')).slice(0, 4), ['3355', '1983', '2294', '7995'], 'beside its airline a number has no code, as on the departures list');
  for (const code of ['WS', 'AC', 'PD']) assert.ok(all.part('flight-assignment').includes('src="' + SHARED.FIDS_SHARED_WORDMARK[code][1] + '"') || all.part('flight-assignment').includes('src="' + SHARED.FIDS_SHARED_WORDMARK[code][0] + '"'), code);
  // an older design holds a name: the airline it names, with its art and its flights
  const named = desk({ 'airline-brand': { airline: 'WestJet' } });
  assert.match(named.part('airline-brand'), />WestJet</);
  assert.ok(named.part('airline-brand').includes(SHARED.FIDS_SHARED_WORDMARK.WS[0]));
  assert.match(named.part('flight-assignment'), /class="ck-flights is-cards"[\s\S]*WS3355/);
  const typed = desk({ 'airline-brand': { airline: 'Counter A & B' } });
  assert.match(typed.part('airline-brand'), /class="ck-art no-art"><b class="ck-name"[^>]*>Counter A &amp; B</);
  assert.ok(flightsOf(typed.part('flight-assignment')).length >= 4, 'a name no airline has takes no flight off');
  // a code the boards have no name for is never shown bare
  const odd = desk({ 'airline-brand': { airline: 'Q9' } });
  assert.doesNotMatch(odd.part('airline-brand'), /Q9/);
  assert.match(odd.part('airline-brand'), /Greater Moncton/);
  // the part itself may name another airline than the header
  assert.match(desk({ 'airline-brand': { airline: 'AC' }, 'flight-assignment': { airline: 'PD' } }).part('flight-assignment'), />PD2294</);
  // a word about the flight tells of the airline on the screen
  const words = desk({ 'airline-brand': { airline: 'PD' }, 'passenger-message': { title: Object.fromEntries(NINE.map((l) => [l, '{flight.flight}'])) } });
  assert.match(words.part('passenger-message'), />PD 2294</);
});

// Air Canada flies here under AC, and its partners fly for it under QK, RV, ZX
// and 9L: one name on the boards, so one check-in screen.
test('check-in: the screen of an airline has every flight the boards show under its name, under whichever code it was picked', () => {
  const names = SHARED.FIDS_SHARED_AIRLINE, byName = {};
  for (const code of Object.keys(names)) if (/^[A-Z0-9]{2}$/.test(code) && names[code]) (byName[String(names[code]).trim().toLowerCase()] = byName[String(names[code]).trim().toLowerCase()] || []).push(code);
  const shared = Object.values(byName).filter((codes) => codes.length > 1);
  assert.ok(shared.some((codes) => ['AC', 'QK', 'RV', 'ZX'].every((code) => codes.includes(code))));
  for (const codes of shared) {
    const rows = codes.map((code, i) => [code + ' ' + (100 + i), 'Halifax (YHZ)', '1', '1:05 PM', 'On time']);
    for (const code of codes) assert.deepEqual(flightsOf(desk({ 'airline-brand': { airline: code } }, { rows: { departures: rows.concat([['Z9 999', 'Ottawa (YOW)', '1', '2:05 PM', 'On time']]), arrivals: [] } }).part('flight-assignment')), rows.map((row) => row[0].replace(' ', '')), names[code] + ' as ' + code);
  }
});

test('check-in: each flight has its time in the language, its gate once known and its status in the words of the boards; none left says so in all nine', () => {
  const de = desk({ 'airline-brand': { airline: 'AC' } }, { language: 'de' }).part('flight-assignment');
  assert.match(de, /05:30/); assert.match(de, /Pünktlich/); assert.match(de, /Annulliert/);
  assert.match(de, /<span class="ck-city">Toronto<\/span><small class="ck-sub"><i>·<\/i> Pearson<\/small><span class="ck-code"><i>\|<\/i> YYZ</, 'the city, its airport and its code, as on the departures list');
  const gates = [...de.matchAll(/<span class="ck-gate[^"]*" data-field="gate"[^>]*>([^<]*)</g)].map((m) => m[1]);
  assert.deepEqual(gates, ['4', '—', '1', '1', '1'], 'the dash of the boards where no gate is known');
  for (const language of NINE) {
    const none = desk({ 'airline-brand': { airline: 'TS' } }, { language }).part('flight-assignment');
    assert.ok(none.includes(Strings.bs('appNoDep', language)), language);
    assert.deepEqual(flightsOf(none), [], language + ': no flight of another airline');
    const down = desk({}, { language, feedDown: true, rows: { departures: [], arrivals: [] } }).part('flight-assignment');
    assert.ok(down.includes(Strings.bs('feedUnavailable', language)), language + ': a feed that cannot be read is said so');
  }
  const early = desk({}, { rowsPending: true, rows: { departures: [], arrivals: [] } }).part('flight-assignment');
  assert.match(early, /class="ck-flights is-waiting" style="[^"]*"><\/div>/, 'nothing is said before the rows are in');
  // an airline without lettering is named beside its number, on a screen of all the airlines
  const bare = Object.keys(SHARED.FIDS_SHARED_AIRLINE).find((c) => /^[A-Z]{2}$/.test(c) && !SHARED.FIDS_SHARED_TILE[c] && !SHARED.FIDS_SHARED_EMBLEM[c] && !SHARED.FIDS_SHARED_WORDMARK[c]);
  const rows = { departures: [[bare + ' 12', 'Gander (YQX)', '1', '5:30 AM', 'On time'], HALL[0]], arrivals: [] };
  assert.ok(desk({}, { rows }).part('flight-assignment').includes('>' + SHARED.FIDS_SHARED_AIRLINE[bare] + '<'));
});

test('check-in: the counters that were given, open or closed as staff set them, in all nine languages', () => {
  const cells = (part) => [...part.matchAll(/<div class="ck-counter is-(open|closed)"><b>(\d+)<\/b><small[^>]*>([\s\S]*?)<\/small>/g)].map((m) => [m[1], m[2], textOf(m[3])]);
  for (const language of NINE) {
    const open = Strings.bs('counterOpen', language), shut = Strings.bs('counterClosed', language);
    assert.ok(shut && shut !== open && (language === 'en' || shut !== 'Closed'), language);
    const part = desk({ 'counter-status': { counterFrom: 9, counterTo: 11, closedCounters: [10, 40] } }, { language, languages: [language] }).part('counter-status');
    assert.deepEqual(cells(part), [['open', '9', open], ['closed', '10', shut], ['open', '11', open]], language);
  }
  assert.equal(cells(desk({ 'counter-status': { counters: 3 } }).part('counter-status')).length, 3, 'the count of an older design');
  const twelve = desk({ 'counter-status': { counterFrom: 1, counterTo: 12 } }).part('counter-status');
  assert.match(twelve, /class="ck-counters is-foot is-low" style="[^"]*grid-template-columns:repeat\(6,/, 'twelve stand in two lines');
  // the header says the same counters, never 01 to 04 by itself
  assert.match(desk({ 'counter-status': { counterFrom: 9, counterTo: 11 } }).part('airline-brand'), /9–11/);
  assert.doesNotMatch(desk({ 'counter-status': { counterFrom: 9, counterTo: 9 } }).part('airline-brand'), /ck-range/);
  assert.doesNotMatch(desk({}).part('airline-brand'), /ck-range/);
});

test('check-in: no waiting time that nobody measured: a TV shows the words staff typed or nothing, and only the editor shows the place', () => {
  const bare = desk({});
  assert.ok(!bare.html.includes('data-module-type="queue-guidance"'), 'nothing is drawn');
  assert.doesNotMatch(bare.html, /minute|2 hours/i);
  const typed = desk({ 'queue-guidance': { body: Object.fromEntries(NINE.map((l) => [l, 'Bags here ' + l])) } }, { language: 'fr' });
  assert.match(typed.part('queue-guidance'), /Bags here en[\s\S]*Bags here fr/, 'in the two languages of the screen');
  // a preview that is not the editor (the state thumbnails, the full screen) is as the TV
  assert.ok(!desk({}, { strictWords: false }).html.includes('data-module-type="queue-guidance"'));
  const editor = desk({}, { strictWords: false, editing: true }).part('queue-guidance');
  assert.match(editor, /ck-example/);
  assert.equal(textOf('<' + editor.slice(editor.indexOf('ck-line'))).trim().slice(0, 20), 'Words for the queue?', 'a question, and nothing that reads like the truth');
});

test('a part that is picked stays where it is in the pile: its frame is above the picture, not the part', () => {
  const doc = Schema.newDocument({ family: 'fids' });
  const first = doc.modules[0].id;
  const z = (html, id) => (new RegExp('data-module-id="' + id + '"[^>]*style="[^"]*z-index:(\\d+)').exec(html) || [])[1];
  const at = (id) => z(Render.canvasHTML(doc, context({ editing: true, selectedId: id })), first);
  assert.equal(at(first), at(null), 'picked or not, as the TV shows it');
  const html = Render.canvasHTML(doc, context({ editing: true, selectedId: first }));
  const frame = html.indexOf('class="cm-frame" data-frame="' + first + '"');
  assert.ok(frame > html.lastIndexOf('data-module-id='), 'one frame, after every part');
  assert.equal((html.slice(frame).match(/data-handle="/g) || []).length, 8);
  assert.equal((html.slice(0, frame).match(/data-handle="/g) || []).length, 0);
  assert.doesNotMatch(Render.canvasHTML(doc, context({ editing: false, selectedId: first })), /cm-frame/, 'never on a TV');
  const style = /data-frame="[^"]*" style="([^"]*)"/.exec(html)[1];
  const l = doc.modules[0].layout;
  for (const part of ['left:' + l.x + '%', 'top:' + l.y + '%', 'width:' + l.w + '%', 'height:' + l.h + '%']) assert.ok(style.includes(part), part);
});

test('how a part comes on: it plays once, from when the part is on the screen, and drawing the picture again does not start it over', () => {
  const doc = Schema.newDocument({ family: 'fids' });
  const [a, b] = doc.modules;
  a.props.entrance = 'fade';
  b.props = { ...b.props, entrance: 'slide', entranceMs: 1500 };
  const tag = (html, id) => new RegExp('<div class="([^"]*)" data-module-id="' + id + '"[^>]*style="([^"]*)"').exec(html);
  const on = Render.partsSince({}, doc, 'default', 1000);
  assert.deepEqual(Object.keys(on).sort(), doc.modules.filter((m) => m.enabled !== false).map((m) => m.id).sort());
  const at = (nowMs, since) => Render.canvasHTML(doc, context({ since: since || on, nowMs }));
  let t = tag(at(1000), a.id);
  assert.match(t[1], /\bcm-in-fade\b/); assert.match(t[2], /animation-duration:800ms;animation-delay:-0ms/);
  t = tag(at(1300), b.id);
  assert.match(t[1], /\bcm-in-slide\b/); assert.match(t[2], /animation-duration:1500ms;animation-delay:-300ms/, 'drawn again: it goes on from where it is');
  assert.doesNotMatch(tag(at(1900), a.id)[1], /cm-in-/, 'over');
  // the next drawing keeps the time of what is still there; a part a state switches on starts then
  doc.scenes.push(Schema.normalizeScene({ id: 'late', label: 'Late', overrides: { [b.id]: { enabled: false } } }, 4));
  const hidden = Render.partsSince(on, doc, 'late', 5000);
  assert.equal(hidden[a.id], 1000); assert.ok(!(b.id in hidden));
  assert.equal(Render.partsSince(hidden, doc, 'default', 9000)[b.id], 9000);
  // no time given (a small picture, a TV of before), or a way nobody made: nothing moves
  assert.doesNotMatch(Render.canvasHTML(doc, context({ nowMs: 1000 })), /cm-in-/);
  a.props.entrance = 'spin" onload="x';
  assert.doesNotMatch(at(1000), /spin|onload/);
  const css = read('fids-current/css/studio-modules.css');
  for (const name of ['cm-in-fade', 'cm-in-slide']) assert.match(css, new RegExp('@keyframes ' + name));
  assert.match(css, /prefers-reduced-motion: ?reduce\)[^@]*cm-in-/, 'a screen set to show less motion has it there at once');
});

test('Surface is behind words and a clock too, and is offered only for the parts that take it', () => {
  const doc = Schema.newDocument({ family: 'fids' });
  for (const type of ['text', 'clock', 'box']) doc.modules.push(Schema.normalizeModule({ type, order: 20, props: { surface: 'glass', text: 'Hello' }, layout: { x: 1, y: 1, w: 20, h: 10 } }, 'fids', 20));
  const html = Render.canvasHTML(doc, context());
  const cls = (type) => new RegExp('<div class="([^"]*)"[^>]*data-module-type="' + type + '"').exec(html)[1];
  assert.match(cls('text'), /mod-surface-glass/); assert.match(cls('clock'), /mod-surface-glass/); assert.doesNotMatch(cls('box'), /surface/);
  for (const type of ['flight-table', 'claim-table', 'gate-flight', 'text', 'clock']) {
    const family = type === 'gate-flight' ? 'gids' : type === 'claim-table' ? 'bids' : 'fids';
    const draw = (surface) => Render.moduleHTML(Schema.normalizeModule({ id: 'm', type, order: 1, props: surface ? { surface, text: 'Hello' } : { text: 'Hello' }, layout: { x: 1, y: 1, w: 50, h: 50 } }, family, 1), context({ family }));
    assert.ok(Render.takesSurface(type), type);
    assert.notEqual(draw('solid'), draw(''), type + ' is drawn with it');
  }
  for (const type of ['airport-header', 'advertisement', 'box', 'image', 'weather']) assert.ok(!Render.takesSurface(type), type);
});

test('a French screen writes the airport in French, from the store of the boards; a name of its own stays', () => {
  const doc = Schema.newDocument({ family: 'checkin' });
  const draw = (language, name) => Render.canvasHTML(doc, context({ family: 'checkin', language, languages: [language], airport: { id: 'yqm', iata: 'YQM', name: name || Strings.bs('apHdrYQM', 'en') } }));
  for (const lang of NINE) assert.ok(draw(lang).includes(Render.escapeHTML(Strings.bs('apHdrYQM', lang))), lang);
  assert.ok(!draw('fr').includes(Strings.bs('apHdrYQM', 'en')));
  assert.ok(draw('fr', 'Moncton Flight College').includes('Moncton Flight College'));
  // the header of a flight list, and a line that names the airport
  const list = Schema.newDocument({ family: 'fids' });
  list.modules.push(Schema.normalizeModule({ type: 'text', order: 20, props: { text: { fr: 'Ici : {airport.name}' } }, layout: { x: 1, y: 1, w: 20, h: 10 } }, 'fids', 20));
  const fr = Render.canvasHTML(list, context({ language: 'fr' }));
  assert.ok(fr.split(Render.escapeHTML(Strings.bs('apHdrYQM', 'fr'))).length >= 3);
});

test('check-in: a flight number is written as on the gate sign, also when the feed has a space in it or none', () => {
  const seen = (number) => /data-field="flight" data-fit[^>]*><bdi dir="ltr">([^<]*)</.exec(desk({}, { rows: { departures: [[number, 'Montréal', '4', '8:15 PM', 'On time']], arrivals: [] } }).part('flight-assignment'))[1];
  for (const [from, to] of [['AC659', 'AC659'], ['AC 659', 'AC659'], ['9K1234', '9K1234'], ['PD 2370', 'PD2370'], ['JZA659', 'JZA659']]) assert.equal(seen(from), to);
});
