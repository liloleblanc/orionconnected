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
const AIRLINE_TABLES = ['FIDS_SHARED_AIRLINE', 'FIDS_SHARED_TILE', 'FIDS_SHARED_EMBLEM'];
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
    sceneLabel: 'Default',
    dataBadge: 'PREVIEW',
    clock: { time: '9:21 PM', date: 'Tuesday, August 18' },
    weather: { temperature: 22, unit: 'C', condition: 'Clear' },
    rows: {
      departures: [['AC 1983', 'Toronto (YYZ)', '4', '5:30 AM', 'On time'], ['AC 7995', 'Montréal (YUL)', '4', '11:05 AM', 'Delayed']],
      arrivals: [['AC 1983', 'Toronto (YYZ)', '1', '9:08 PM', 'Arrived']]
    },
    nextLanguage: 'FR in 12s',
    selectedId: null,
    editing: false,
    showGrid: false,
    showSafe: false
  }, overrides || {});
}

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
  const document = Schema.newDocument({ family: 'fids' });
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
  const document = Schema.newDocument({ family: 'fids' });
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
  assert.ok(image.includes('asset library'));
  assert.equal(Render.moduleContent(Schema.normalizeModule({ type: 'image', props: {} }, 'fids', 0), context()), '');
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

test('editing mode tags rows with stored indices and cells with fields for direct editing', () => {
  const document = Schema.newDocument({ family: 'fids' });
  const rows = [['AC 2', 'B', '1', '11:05 AM', 'On time'], ['AC 1', 'A', '1', '5:30 AM', 'On time']];
  const html = Render.canvasHTML(document, context({ rows: { departures: rows, arrivals: [] }, editing: true, nowMs: 0, selectedId: document.modules.find((m) => m.type === 'flight-table').id }));
  const sortedFirst = html.indexOf('data-flight-index="1"');
  const sortedSecond = html.indexOf('data-flight-index="0"');
  assert.ok(sortedFirst !== -1 && sortedSecond !== -1 && sortedFirst < sortedSecond);
  assert.ok(html.includes('data-field="city"'));
  assert.ok(html.includes('cm-edit-pill'));
  const viewer = Render.canvasHTML(document, context({ rows: { departures: rows, arrivals: [] }, editing: false, nowMs: 0 }));
  assert.ok(!viewer.includes('data-flight-index') && !viewer.includes('cm-edit-pill'));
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
