'use strict';
// THE EXAMPLE FLIGHTS OF THE STUDIO (fids-current/js/studio-examples.js): every
// row is held to what the repository recorded of that airport, the hours fit ten
// past ten, the check-in editor and the previews of the real boards read the
// same list, and a TV never has it. (What the previews draw, and every address
// they ask, is in tests/board-design-render.test.js.)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const Examples = require('../fids-current/js/studio-examples.js');
const Data = require('../fids-current/js/studio-data.js');
const Boards = require('../fids-current/js/board-strings.js');
const tables = {}; tables.window = tables; vm.createContext(tables);
for (const f of ['shared-names.js', 'airport-coords.js']) vm.runInContext(read('fids-current', 'js', f), tables);
const CITY = tables.FIDS_SHARED_CITY, AIRLINE = tables.FIDS_SHARED_AIRLINE;
const all = (o) => [...o.dep, ...o.arr];
const GENERAL = ['YVO', 'PSE', 'BCN', 'NBO', 'LGW', 'XXX', ''];   // Canada, the United States, Europe, elsewhere, beside another, unknown, none

test('the table is what its script writes out of the recordings', () => {
  const r = spawnSync(process.execPath, ['--no-warnings', path.join(ROOT, 'scripts', 'studio-examples', 'build.mjs'), '--check'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
});

test('no airline, city or gate is made up for an airport: each is on a recording of it', async () => {
  const { recordings } = await import('../scripts/studio-examples/recordings.mjs');
  const flown = new Set(), gates = {}, numbers = new Set();
  for (const r of recordings()) {
    const al = r.no.slice(0, 2), n = Number(r.no.slice(2));
    flown.add([r.home, al, r.far].join()); flown.add([r.far, al, r.home].join());
    for (const k of [n - 1, n, n + 1]) numbers.add(al + k);       // the way out and the way back are neighbours
    if (r.gate) (gates[r.home] = gates[r.home] || new Set()).add(r.gate);
  }
  // Air Transat at Moncton: written down in another test of this repository
  const sun = read('tests', 'gate-arrival-from-destination.test.js');
  assert.match(sun, /TS626/); assert.match(sun, /Punta Cana/); assert.match(sun, /TS682/); assert.match(sun, /Canc[uú]n/);
  for (const far of ['PUJ', 'CUN']) flown.add('YQM,TS,' + far);
  for (const n of ['TS626', 'TS683']) numbers.add(n);
  assert.ok(Examples.airports().length > 100, 'airports with a list of their own: ' + Examples.airports().length);
  for (const ap of Examples.airports()) {
    const o = Examples.of(ap), file = path.join(ROOT, 'fids-current', 'data', 'gates', ap + '.json');
    const map = fs.existsSync(file) ? Object.keys(JSON.parse(fs.readFileSync(file, 'utf8')).gates || {}) : [];
    const known = new Set([...(gates[ap] || []), ...map]);
    assert.equal(o.known, true);
    for (const f of all(o)) {
      assert.ok(flown.has([ap, f.airline, f.far].join()), ap + ': ' + f.flight + ' to or from ' + f.far + ' is on no recording');
      assert.ok(numbers.has(f.airline + Number(f.number)), ap + ': ' + f.flight + ' is no recorded number');
    }
    for (const f of o.dep) assert.ok(known.has(f.gate) || (known.size < 4 && /^[1-4]$/.test(f.gate)), ap + ': gate ' + f.gate + ' of ' + f.flight);
  }
});

test('Moncton: its five airlines, to the cities they serve from there, at their gates, Air Canada the most', () => {
  const o = Examples.of('yqm'), n = {}, at = {};
  for (const f of all(o)) n[f.airline] = (n[f.airline] || 0) + 1;
  for (const f of o.dep) (at[f.airline] = at[f.airline] || new Set()).add(f.gate);
  assert.deepEqual(Object.keys(n).sort(), ['AC', 'PB', 'PD', 'TS', 'WS']);
  assert.equal(o.airline, 'AC'); assert.ok(n.AC > n.PD && n.AC > n.PB, JSON.stringify(n));
  assert.deepEqual(Object.fromEntries(Object.entries(at).map(([a, g]) => [a, [...g].join()])), { AC: '4', PD: '3', PB: '2', WS: '1', TS: '3' });
  assert.deepEqual([...new Set(all(o).map((f) => f.far))].sort(), ['CUN', 'PUJ', 'YDF', 'YHU', 'YOW', 'YTZ', 'YUL', 'YYC', 'YYY', 'YYZ']);
  const g = Examples.gateFlight(o.dep, o.airline);
  assert.deepEqual([g.flight, g.far, g.gate, g.aircraft, g.time, g.status], ['AC647', 'YYZ', '4', '320', '11:10', 'ontime']);
  assert.equal(o.gate, '4');
  assert.ok(fs.existsSync(path.join(ROOT, 'fids-current', 'aircraft', 'AC', g.aircraft + '.png')), 'the boards have its picture');
});

test('every airport: the hours fit ten past ten, and the gate has a flight with its aircraft', () => {
  assert.deepEqual([Boards.DEMO_CLOCK.h, Boards.DEMO_CLOCK.m], [10, 10], 'the hour the examples are written for');
  for (const ap of [...Examples.airports(), ...GENERAL]) {
    const o = Examples.of(ap), where = ap || '(none)';
    assert.deepEqual(o.dep.slice(0, 4).map((f) => [f.time, f.status]), [['09:55', 'departed'], ['10:20', 'final'], ['10:35', 'boarding'], ['10:50', 'delayed']], where);
    assert.equal(o.dep[3].revised, '11:35');
    assert.ok(o.dep.length >= 5 && o.dep.slice(4).every((f) => f.status === 'ontime' && f.time >= '11:10' && !f.revised), where);
    assert.deepEqual(o.arr.slice(0, 3).map((f) => [f.time, f.status]), [['09:30', 'arrived'], ['10:00', 'landed'], ['10:20', 'ontime']], where);
    if (o.arr[3]) assert.deepEqual([o.arr[3].time, o.arr[3].status, o.arr[3].revised], ['10:35', 'delayed', '11:10'], where);
    for (const list of [o.dep, o.arr]) assert.deepEqual(list.map((f) => f.time), list.map((f) => f.time).sort(), where + ': in the order of the hour');
    assert.equal(new Set(o.dep.map((f) => f.number + f.far)).size, o.dep.length, where + ': no flight twice');
    for (const f of all(o)) { assert.ok(f.far !== ap && CITY[f.far], where + ': ' + f.far + ' has a name'); assert.ok(AIRLINE[f.airline], where + ': ' + f.airline + ' has a name'); assert.ok(tables.AIRPORT_COORDS[f.far], f.far + ' has a place, so it has weather'); }
    for (const f of o.dep) assert.ok(f.gate, where); for (const f of o.arr) assert.ok(f.belt, where);
    const g = Examples.gateFlight(o.dep, o.airline);
    assert.ok(g && g.airline === o.airline && g.aircraft && g.gate === o.gate && g.status === 'ontime', where + ': the flight of the gate ' + JSON.stringify(g));
    // an aircraft of the same airline comes in before it, so the gate can say which
    assert.ok(o.arr.some((f) => f.airline === g.airline && f.min < g.min - 40), where + ': no aircraft comes in for ' + g.flight);
  }
});

test('an airport the repository knows nothing of has the general set, never a flight to itself or to its own city', () => {
  for (const ap of GENERAL) { const o = Examples.of(ap); assert.equal(o.known, false, ap); assert.ok(o.dep.length > 8 && o.arr.length > 5, ap); }
  const als = (ap) => new Set(all(Examples.of(ap)).map((f) => f.airline));
  assert.ok(als('YVO').has('AC') && als('YVO').has('PD') && !als('YVO').has('LH')); assert.ok(als('PSE').has('AA')); assert.ok(als('BCN').has('LH') && !als('BCN').has('AC'));
  assert.ok(!all(Examples.of('LGW')).some((f) => f.far === 'LHR'), 'London to London'); assert.ok(all(Examples.of('BCN')).some((f) => f.far === 'LHR'));
});

test('the example weather has the shape the site answers with, fits the season, and is the same at every look', () => {
  const july = Date.UTC(2026, 6, 15, 14), january = Date.UTC(2026, 0, 15, 14), at = (c, when) => Examples.weather(...tables.AIRPORT_COORDS[c], when);
  for (const c of ['YQM', 'YYC', 'PUJ', 'YZF', 'SYD', 'LHR', 'NBO']) for (const when of [july, january]) {
    const w = at(c, when);
    assert.equal(typeof w.current.temperature_2m, 'number'); assert.ok(Math.abs(w.current.temperature_2m) < 45, c + ' ' + w.current.temperature_2m);
    assert.ok(Object.prototype.hasOwnProperty.call(Data.WMO_KEY, w.current.weather_code), c); assert.equal(w.hourly.time.length, 72); assert.equal(w.daily.time.length, 9);
    if (w.current.temperature_2m > 5) assert.ok(![71, 73].includes(w.current.weather_code), c + ': no snow at ' + w.current.temperature_2m);
    assert.deepEqual(at(c, when), w);
  }
  const t = (c, when) => at(c, when).current.temperature_2m;
  assert.ok(t('YQM', july) > t('YQM', january) + 15); assert.ok(t('SYD', january) > t('SYD', july)); assert.ok(t('PUJ', january) > 20); assert.ok(t('YQM', january) < 0);
});

test('the check-in editor and the small pictures read the same flights, in the words of a Studio row', async () => {
  const had = globalThis.FIDS_SHARED_CITY, place = globalThis.AIRPORT_COORDS;
  globalThis.FIDS_SHARED_CITY = CITY; globalThis.AIRPORT_COORDS = tables.AIRPORT_COORDS;
  try {
    for (const iata of ['YQM', 'YHZ', 'YVO']) {
      const source = Data.choose({ mode: 'preview', airport: { iata } }), o = Examples.of(iata);
      for (const [direction, list, spot] of [['departures', o.dep, 'gate'], ['arrivals', o.arr, 'belt']]) {
        const rows = await source.flights(direction);
        assert.deepEqual(rows.map((r) => [r.flight.replace(' ', ''), r.airport, r[spot], r.status]), list.map((f) => [f.flight, f.far, f[spot], Data.readableStatus(f.status)]), iata + ' ' + direction);
        assert.deepEqual(Data.PREVIEW_FLIGHTS[direction], rows, 'and before the first answer is in');
      }
    }
    Data.choose({ mode: 'preview', airport: { iata: 'YQM' } });
    assert.deepEqual(Data.PREVIEW_FLIGHTS.departures.slice(0, 5).map((r) => [r.flight, r.city, r.time, r.status]), [['AC 7995', 'Montréal', '9:55 AM', 'Departed'], ['PD 2294', 'Toronto', '10:20 AM', 'Final call'],
      ['PB 923', 'Mont-Joli', '10:35 AM', 'Boarding'], ['WS 813', 'Calgary', '10:50 AM', 'Delayed'], ['AC 647', 'Toronto', '11:10 AM', 'On time']]);
    const weather = await Data.previewAdapter({ iata: 'YQM' }).weather();
    assert.equal(weather.temperature, Math.round(Examples.weather(...tables.AIRPORT_COORDS.YQM, Date.now()).current.temperature_2m), 'the weather of the belt sign is the weather here');
    // the names as a feed writes them
    const names = {}; for (const ap of [...Examples.airports(), ...GENERAL]) for (const d of ['departures', 'arrivals']) for (const r of await Data.previewAdapter({ iata: ap || 'XXX' }).flights(d)) names[r.airport] = r.city;
    assert.equal(names.YYT, "St. John's"); assert.equal(names.DFW, 'Dallas/Fort Worth'); assert.equal(names.YMM, 'Fort McMurray'); assert.ok(Object.entries(names).every(([c, n]) => n !== c && n !== n.toUpperCase()), JSON.stringify(names));
  } finally { globalThis.FIDS_SHARED_CITY = had; globalThis.AIRPORT_COORDS = place; Data.choose({ mode: 'preview', airport: { iata: 'YQM' } }); }
  // the page of the Studio has the file before the one that reads it
  const page = read('fids-current', 'studio', 'index.html'), at = (f) => page.indexOf('<script src="../js/' + f + '?v=');
  assert.ok(at('studio-examples.js') > 0 && at('studio-examples.js') < at('studio-data.js')); assert.ok(at('airport-coords.js') > 0, 'the places, for the weather');
});

test('a check-in screen in the editor leaves off a flight that has left, as its TV does', () => {
  const Render = require('../fids-current/js/studio-render.js'), Schema = require('../fids-current/js/studio-schema.js');
  const doc = Schema.newDocument({ family: 'checkin' });
  const rows = [['AC 7995', 'Montréal (YUL)', '4', '9:55 AM', 'Departed'], ['PD 2294', 'Toronto (YTZ)', '3', '10:20 AM', 'Final call'], ['AC 647', 'Toronto (YYZ)', '4', '11:10 AM', 'On time']];
  const html = Render.canvasHTML(doc, { airport: doc.airport, family: 'checkin', canvas: doc.canvas, language: 'en', direction: 'ltr', scene: 'default', clock: { time: '10:10 AM', date: 'Sunday', minutes: 610 }, rows: { departures: rows, arrivals: [] }, nowMs: 0 });
  assert.match(html, /2294/); assert.match(html, /647/); assert.doesNotMatch(html, /7995/);
});

test('a TV never has the examples: no page of a board or of the player loads the file, and nothing asks for it', async () => {
  for (const p of [['fids.html'], ['gids.html'], ['bids.html'], ['screen.html'], ['rotate.html'], ['studio', 'player.html']]) {
    const file = path.join(ROOT, 'fids-current', ...p);
    if (fs.existsSync(file)) assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /studio-examples/, p.join('/'));
  }
  assert.doesNotMatch(read('fids-current', 'js', 'fids-core.js'), /studio-examples|OrionStudioExamples/);
  // the board file writes the line in a preview, and nowhere else
  const board = read('fids-current', 'js', 'board-design.js');
  const line = '<script src="js/studio-examples.js?v=';
  assert.equal(board.split(line).length, 2);
  const start = board.slice(board.indexOf('function studioStart()'), board.indexOf(line));
  assert.ok(start.length > 0 && start.length < 900, 'inside the start of a preview');
  // the player, with a design and without one: no script is asked for, and an
  // empty feed is an empty list, never an example
  const PLAYER = ['board-strings.js', 'studio-airports.js', 'studio-data.js', 'studio-schema.js', 'shared-names.js', 'airport-coords.js', 'studio-render.js', 'studio-player.js'];
  const open = async (search, live) => {
    const nodes = {}, scripts = [], asked = [], kept = {};
    const node = (id) => nodes[id] || (nodes[id] = { hidden: true, innerHTML: '', textContent: '', dataset: {}, style: {}, setAttribute() {}, removeAttribute() {} });
    const win = { console, URLSearchParams, Intl, location: { search, hostname: 'yqm.orionconnected.com', replace() { throw new Error('it stays'); } }, setInterval: () => 1, setTimeout: () => 1, addEventListener() {},
      localStorage: { getItem: (k) => (k in kept ? kept[k] : null), setItem: (k, v) => { kept[k] = v; } },
      document: { currentScript: { src: 'https://x.test/js/studio-data.js?v=7' }, querySelector: (sel) => node(sel.slice(1)), createElement: () => ({ addEventListener() {} }), head: { appendChild(one) { scripts.push(one.src); } } },
      fetch: async (url) => { asked.push(String(url)); const doc = require('../fids-current/js/studio-schema.js').newDocument({ family: 'fids', airport: { iata: 'YQM', timezone: 'America/Moncton' } }); doc.data.flights = [{ flight: 'ZZ 1', city: 'Nowhere', gate: '9', time: '1:00 AM', status: 'Boarding' }]; if (!/api\/studio\/live/.test(url)) throw new Error('offline'); if (live) return live(); return { ok: true, status: 200, json: async () => ({ version: 2, document: doc }) }; },
      adbFetch: async () => ({ departures: [], arrivals: [] }) };
    // what an older player listed or drew from this browser
    kept['orion_studio_published:v1:yqm'] = JSON.stringify({ 'old-look': { version: 4, document: { id: 'old-look', name: 'Old look', family: 'fids', modules: [] } } });
    win.window = win; win.self = win; win.top = win; vm.createContext(win);
    for (const f of PLAYER) vm.runInContext(read('fids-current', 'js', f), win, { filename: f });
    for (let n = 0; n < 60; n++) await new Promise((r) => setImmediate(r));
    return { nodes, scripts, asked, win };
  };
  const look = await open('?ap=YQM&design=hall-look');
  assert.deepEqual(look.scripts, []);
  assert.equal(look.nodes.playerFrame.hidden, false); assert.match(look.nodes.playerFrame.innerHTML, /fx-empty/);
  assert.doesNotMatch(look.nodes.playerFrame.innerHTML, /ZZ 1|Nowhere|fx-row/, 'nor a flight that somebody typed');
  assert.match(look.nodes.playerBadge.innerHTML, /v2 · Read-only flights · YQM/); assert.equal(look.nodes.playerBadge.hidden, false);
  assert.equal(look.win.OrionStudioData.PREVIEW_FLIGHTS.departures.length, 0, 'there is no example to show');
  // no design in the address: one line and the way to the Studio, whatever an older page had there
  for (const [search, link] of [['', 'index.html'], ['?ap=YHZ', 'index.html?ap=YHZ'], ['?ap=YQM&doc=old-look', 'index.html?ap=YQM'], ['?ap=YQM&data=pilot', 'index.html?ap=YQM'], ['?ap=YQM&screen=GATE44', 'index.html?ap=YQM']]) {
    const bare = await open(search);
    assert.deepEqual([bare.nodes.playerSetup.hidden, bare.nodes.playerFrame.hidden, bare.nodes.playerBadge.hidden], [false, true, true], search);
    assert.equal(bare.nodes.playerSetupCopy.textContent, 'Nothing to show yet. Pick a design in the Studio.');
    assert.equal(bare.nodes.playerSetupLink.innerHTML, '<a href="' + link + '">Open the Studio</a>');
    assert.equal(bare.nodes.playerFrame.innerHTML, ''); assert.deepEqual([bare.asked, bare.scripts], [[], []], search + ': nothing is asked for');
  }
  // a design that cannot be played says why, in the words of the Studio (it has no Publish)
  const ramp = { ...require('../fids-current/js/studio-schema.js').newDocument({ family: 'fids', airport: { iata: 'YQM' } }), family: 'baggage', name: 'Ramp office' };
  for (const [live, says] of [
    [() => ({ ok: false, status: 404 }), 'The design “gone-look” is not on a TV of YQM yet. Open it in the Studio and put it on the board, then reload.'],
    [() => ({ ok: true, status: 200, json: async () => ({ version: 1, document: ramp }) }), 'This kind of screen cannot go on a TV.'],
    [() => { throw new Error('offline'); }, 'The design could not be read. Check the internet, then reload.']]) {
    const none = await open('?ap=YQM&design=gone-look', live);
    assert.deepEqual([none.nodes.playerSetup.hidden, none.nodes.playerFrame.hidden, none.nodes.playerSetupCopy.textContent], [false, true, says]);
    assert.doesNotMatch(none.nodes.playerSetupCopy.textContent, /[Pp]ublish/);
  }
  const page = read('fids-current', 'studio', 'player.html');
  for (const id of ['playerSetup', 'playerSetupCopy', 'playerSetupLink', 'playerFrame', 'playerBadge']) assert.equal(page.split('id="' + id + '"').length, 2, id);
});
