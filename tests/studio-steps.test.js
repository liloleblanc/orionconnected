// ═══════════════════════════════════════════════════════════════════════════
// THE PIECES THE READY SCREENS ARE MADE OF (v24310): what a screen of a gate
// needs beyond one fact at a time.
//
//   the copies   js/studio-aircraft.js names and draws the aeroplane as the
//                gate boards do: their functions and tables, word for word,
//                and a list of pictures that is what the folders hold.
//   the colour   the airline of the flight, for a ground; what stands on it is
//                read (4.5 to 1), and with no flight the design has its own.
//   the cards    two boxes of one size are two cards alike.
//   the steps    where the flight is at, only of what is known.
//   what to do   the words of the gate boards for the moment, said once.
//   the aircraft its own picture or its name alone, never another airline's.
//   later        the flights of the gate after the one on the screen.
//   the server   the same lists, and each kind of screen has its own pieces.
//   the editor   how staff add and set them, by hand in a browser too.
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
const { tokenize } = require('./i18n/tok.js');
const { open, PACE, pageText } = require('./render/studio-browser.js');

const ROOT = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const CORE = read('fids-current/js/fids-core.js');
const AIRCRAFT = read('fids-current/js/studio-aircraft.js');
const RENDER = read('fids-current/js/studio-render.js');
const STUDIO = read('fids-current/js/studio.js');
const WORKER = read('workers/fids-proxy.js');
const Strings = require('../fids-current/js/board-strings.js');
// the pages load the shared names before the Studio: the names of the airlines
// and the cities, and the art of the rows
const SHARED = {};
vm.runInNewContext(read('fids-current/js/shared-names.js'), { window: SHARED });
vm.runInNewContext(read('fids-current/js/airport-coords.js'), { window: SHARED });
// (and how each airline calls its passengers)
const BoardSeq = globalThis.FIDSBoardSeq = require('../fids-current/js/boarding-sequence.js');
Object.assign(globalThis, SHARED);
const Schema = require('../fids-current/js/studio-schema.js');
const Templates = require('../fids-current/js/studio-templates.js');
const Render = require('../fids-current/js/studio-render.js');
const Data = require('../fids-current/js/studio-data.js');
const Flight = require('../fids-current/js/studio-flight.js');
const Boards = require('../fids-current/js/studio-board.js');
const Aircraft = require('../fids-current/js/studio-aircraft.js');

const NINE = ['en', 'fr', 'es', 'de', 'it', 'pt', 'ja', 'zh', 'ar'];
const MIN = 60000;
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

// ═══ THE COPIES ═══════════════════════════════════════════════════════════

const tokens = (code) => tokenize(code).toks.map((t) => t.t + ':' + t.v).join(' ');

test('the aeroplane is named and drawn by the functions and the tables of the gate boards, word for word', () => {
  for (const name of ['gateAircraftShortname', 'formatAircraft', '_gateFamily', '_gateAcFamily', '_gateRefNorm', '_gateOpClash', '_rougeLiveryEq']) assert.equal(tokens(lift(AIRCRAFT, name)), tokens(lift(CORE, name)), name + ' is the one of the boards');
  // nothing else in the file passes for a copy
  const own = ['aircraftCodeToIata', 'acOperatorBand', 'numberOf', 'operatorOf', 'typeShown', 'pictureOf', 'aircraftOf', 'inboundFor'];
  assert.deepEqual([...AIRCRAFT.matchAll(/\n  function (\w+)\(/g)].map((m) => m[1]).sort(), ['gateAircraftShortname', 'formatAircraft', '_gateFamily', '_gateAcFamily', '_gateRefNorm', '_gateOpClash', '_rougeLiveryEq'].concat(own).sort());
  assert.deepEqual(plain(Aircraft.NAMES), table(CORE, 'IATA_AIRCRAFT'));
  assert.deepEqual(plain(Aircraft.FOLDERS), table(CORE, 'LIVERY_FOLDERS'));
  assert.deepEqual(plain(Aircraft.ALIAS), table(CORE, 'LIVERY_FOLDER_ALIAS'));
  assert.deepEqual(plain(Aircraft.SIBLINGS), table(CORE, 'FAMILY_SIBLINGS'));
  assert.deepEqual(table(AIRCRAFT, '_GATE_AC_EXPRESS_OPS'), table(CORE, '_GATE_AC_EXPRESS_OPS'));
  assert.equal(Aircraft.PICTURE_VERSION, /var _imgCacheBuster = '([^']+)'/.exec(CORE)[1]);
  for (const name of ['_OP_JAZZ_ONLY_TYPE', '_OP_WS_DASH8']) assert.equal(new RegExp(name + ' = (.+);').exec(AIRCRAFT)[1], new RegExp(name + ' = (.+);').exec(CORE)[1], name);
  // who flies a number of Air Canada: asked of both, number by number
  const mine = vm.runInNewContext('const _AC_OP_BANDS = ' + JSON.stringify(table(AIRCRAFT, '_AC_OP_BANDS')) + '; ' + lift(AIRCRAFT, 'acOperatorBand') + '; acOperatorBand');
  const boards = vm.runInNewContext("var AC_EXPRESS_OP = 'ACEX'; " + /var _AC_OP_BANDS = \[[\s\S]*?\];/.exec(CORE)[0] + ' ' + lift(CORE, 'acOperatorBand') + '; acOperatorBand');
  for (let n = 0; n < 10000; n++) assert.equal(mine(n), boards(n), 'AC ' + n);
  assert.equal(mine(NaN), null);
});

test('the list of pictures is what the folders hold, each a true picture of one airline', () => {
  for (const [airline, list] of Object.entries(Aircraft.PICTURES)) {
    assert.ok(Aircraft.FOLDERS[airline], airline);
    const there = fs.readdirSync(path.join(ROOT, 'fids-current/aircraft', airline)).filter((f) => /\.png$/.test(f)).map((f) => f.slice(0, -4));
    for (const one of list.split(' ')) assert.ok(there.includes(one), airline + ' ' + one);
    // a file the list does not name is one no code can ask for
    for (const one of there) if (!list.split(' ').includes(one)) assert.ok(!Aircraft.NAMES[one] || /-|_/.test(one), airline + ': ' + one + '.png is not in the list');
  }
  assert.deepEqual(Object.keys(Aircraft.PICTURES).sort(), Object.keys(Aircraft.FOLDERS).sort());
});

test('every word of the new pieces is one of the gate boards, in the nine languages', () => {
  const words = (name, key) => { const at = CORE.indexOf(name); return plain(vm.runInNewContext('({' + new RegExp('\\n\\s*' + key + ':\\s*(\\{[^}]*\\})').exec(CORE.slice(at))[0] + '})')[key]); };
  for (const [mine, theirs] of [['pieceAircraft', words('_GATE_LBL = {', 'yourAircraftHdr')], ['pieceComesLate', words('LS = {', 'inbDelayed')], ['pieceNewTime', words('LS = {', 'depDelayed')]]) {
    assert.deepEqual(NINE.map((lang) => Strings.bs(mine, lang)), NINE.map((lang) => theirs[lang]), mine);
  }
  // and what the drawing asks for is in the store, in each of them
  const drawn = RENDER.slice(RENDER.indexOf('// ── WHAT ONLY A GATE SHOWS'), RENDER.indexOf('function gatePieceContent('));
  const keys = new Set([...drawn.matchAll(/(?:said|say|T|TF)\('([a-zA-Z]+)'/g)].map((m) => m[1]).concat(['stLanded', 'stArrived', 'stDelayed', 'stOnTime', 'stDeparted', 'appStEarly', 'seatedUntilZone', 'seatedUntilGroup', 'seatedUntilRow', 'seatedUntilGen'], Object.values(Flight.GATE_CLOSE_WORDS).map((w) => w.band).filter(Boolean)));
  assert.ok(keys.size > 25, [...keys].join(' '));
  for (const key of keys) for (const lang of NINE) assert.ok(String(Strings.STR[key] && Strings.STR[key][lang] || '').trim(), key + ' ' + lang);
});

// ═══ ONE FLIGHT ═══════════════════════════════════════════════════════════

// The flights as the feed writes them, at an airport, so many minutes from a
// time; and the rows of a screen made of them, as the player makes them.
const NOON = Date.UTC(2026, 5, 10, 16, 0);
// (a local time comes with its offset, as the server writes it: the moment is
// then the same on a computer in any time zone)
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
  return { number: o.number, status: o.status, airline: { iata: o.iata, name: o.name }, aircraft: o.type ? { model: o.type } : undefined, arrival: { baggageBelt: o.belt, gate: o.gate, airline: { iata: o.iata, name: o.name }, scheduledTime: { utc: new Date(at).toISOString().slice(0, 16).replace('T', ' ') + 'Z', local: local(at, o.zone) }, revisedTime: o.late ? { local: local(at + o.late * MIN, o.zone) } : undefined }, departure: { airport: { name: o.city, iata: o.code } } };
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

const place = (x, y, w, h) => ({ x, y, w, h });
const part = (type, props, layout, id) => ({ id: id || 'p-' + type + (props.shows || ''), type, enabled: true, order: 1, props, layout: layout || place(5, 5, 40, 40) });
const piece = (shows, props, layout) => part('flight-piece', Object.assign({ shows }, props), layout);
const design = (family, modules, canvas) => { const doc = Schema.newDocument({ airport: AIR, family, fromEmpty: true, name: 'T', id: 't-' + family }); Object.assign(doc.canvas, canvas); doc.modules = modules; return doc; };
const draw = (doc, context) => Render.canvasHTML(doc, Object.assign({ canvas: doc.canvas, scene: 'default' }, context));
const html = (shows, context, props, layout) => Render.moduleContent(piece(shows, props, layout), Object.assign({ screenShape: { width: 1920, height: 1080 } }, context));
const lang = (code) => ({ language: code, languages: [code], direction: code === 'ar' ? 'rtl' : 'ltr' });
// a gate of an airport, its flights and the arrivals it knows, as the player hands them over
function gate(flights, coming, given) {
  const f = (list, side) => list.map((flight) => Data.normalizeOperationalFlight(flight, side));
  const out = f(flights, 'departures'), arriving = f(coming || [], 'arrivals'), others = Data.boardList(arriving), leaving = Data.boardList(out);
  const c = tv('gids', [], Object.assign({ gate: '4', listsRead: { departures: true, arrivals: true } }, given));
  c.rows.departures = out.map((one) => Data.withFacts([one.flight, one.city + (one.airport ? ' (' + one.airport + ')' : ''), one.gate || '—', one.time, one.status], one, others, leaving));
  return c;
}
const time = (minutes, code, zone) => Strings.time(NOON + minutes * MIN, code || 'en', zone || 'America/Moncton');
const word = (key, code) => Strings.bs(key, code || 'en');

// ═══ THE COLOUR OF THE AIRLINE ════════════════════════════════════════════

const rel = (hex) => { const n = parseInt(hex.slice(1), 16), c = [n >> 16 & 255, n >> 8 & 255, n & 255].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const contrast = (a, b) => { const x = rel(a), y = rel(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const COLOURS = (() => { const all = {}; for (const m of /const CK_COLOURS = Object\.freeze\(\{([\s\S]*?)\}\);/.exec(RENDER)[1].matchAll(/'?([A-Z0-9]{2})'?: '([^']+)'/g)) all[m[1]] = m[2].split(' ')[1] || m[2]; return all; })();

test('the colour of the airline: the background, a colour box and the ground of a piece follow the flight, and words on it are read', () => {
  const doc = design('gids', [part('box', { fill: '#f9c20b', fillFrom: 'airline' }, place(0, 0, 100, 20), 'band'), part('flight-piece', { shows: 'flight', size: 4 }, place(2, 2, 30, 14), 'number'),
    part('flight-piece', { shows: 'time', size: 4, surface: 'airline', color: '#f9c20b' }, place(2, 30, 30, 20), 'card'), part('text', { text: { en: 'Hello', fr: 'Bonjour' }, size: 4 }, place(40, 2, 30, 14), 'hello')], { background: '#eef2f7', backgroundFrom: 'airline' });
  const of = (markup, id) => new RegExp('data-module-id="' + id + '"[\\s\\S]*?(?=data-module-id=|$)').exec(markup)[0];
  for (const [code, own] of Object.entries(COLOURS)) {
    const markup = draw(doc, gate([depart({ number: code + ' 100', iata: code, name: 'An Airline', type: '' })])), ground = own.toLowerCase();
    const said = markup.toLowerCase();
    assert.ok(said.includes('background-color:' + ground), code + ': the background');
    assert.ok(of(said, 'band').includes('background:' + ground), code + ': the box'); assert.ok(of(said, 'card').includes('background:' + ground), code + ': the ground of the piece');
    for (const id of ['number', 'card', 'hello']) for (const m of of(said, id).replace(/background:#[0-9a-f]{6}/g, '').matchAll(/(?:^|[;"])color:(#[0-9a-f]{6})/g)) assert.ok(contrast(m[1], ground) >= 4.5, code + ' ' + id + ': ' + m[1] + ' on ' + ground + ' ' + contrast(m[1], ground).toFixed(2));
  }
  // the dark of the band of the gate boards where the airline has one, else its one colour
  assert.equal(COLOURS.PD, '#152C53'); assert.equal(COLOURS.AC, '#0A0A0A'); assert.equal(COLOURS.WS, '#003366');
  // it goes with the flight; with none, or an airline without a colour, the design has its own
  const plainOne = JSON.parse(JSON.stringify(doc)); delete plainOne.canvas.backgroundFrom; delete plainOne.modules[0].props.fillFrom; plainOne.modules[2].props.surface = 'solid';
  for (const flights of [[], [depart({ number: 'QQ 100', iata: 'QQ', name: 'Nobody Air' })]]) assert.equal(draw(doc, gate(flights)), draw(plainOne, gate(flights)));
  // only where the screen follows one flight
  assert.deepEqual(Object.keys(Schema.DISPLAY_FAMILIES).filter(Schema.followsOneFlight).sort(), ['bids', 'gids']);
  assert.equal(Render.airlineColour(tv('fids', [depart()])), ''); assert.equal(Render.airlineColour(tv('checkin', [depart()])), '');
  const belt = tv('bids', [arrive({ number: 'WS 311', iata: 'WS', name: 'WestJet', status: 'Landed' })], { belt: '2' });
  assert.equal(Render.airlineColour(belt), '#003366'); assert.match(draw(design('bids', [], { background: '#eef2f7', backgroundFrom: 'airline' }), belt), /background-color:#003366/);
});

test('the logo of the airline on its own colour is its lettering for that ground, never a square of another colour', () => {
  const doc = (surface) => design('gids', [part('flight-piece', { shows: 'logo' }, place(4, 4, 30, 12), 'mark')], surface ? { background: '#eef2f7', backgroundFrom: 'airline' } : { background: '#eef2f7' });
  for (const [code, name] of [['PD', 'Porter'], ['AC', 'Air Canada'], ['WS', 'WestJet'], ['TS', 'Air Transat'], ['PB', 'PAL Airlines']]) {
    const c = gate([depart({ number: code + ' 100', iata: code, name })]), on = draw(doc(true), c), files = SHARED.FIDS_SHARED_WORDMARK[code];
    assert.ok(on.includes('src="' + files[1] + '"'), code + ': the white lettering'); assert.doesNotMatch(on, /airline-tiles/, code); assert.ok(fs.existsSync(path.join(ROOT, 'fids-current', files[1].split('?')[0])), files[1]);
    // on any other ground nothing changes
    assert.match(draw(doc(false), c), /airline-tiles/, code);
  }
  // an airline without lettering keeps its square
  const bare = Object.keys(COLOURS).find((code) => !SHARED.FIDS_SHARED_WORDMARK[code] && SHARED.FIDS_SHARED_TILE && SHARED.FIDS_SHARED_TILE[code]);
  if (bare) assert.match(draw(doc(true), gate([depart({ number: bare + ' 100', iata: bare, name: 'X' })])), /<img/);
});

test('an airline whose lettering has its own colour shows it white there, and no airline is lost on its own colour', () => {
  const doc = design('gids', [part('flight-piece', { shows: 'logo' }, place(4, 4, 30, 12), 'mark')], { background: '#eef2f7', backgroundFrom: 'airline' });
  // every colour a drawing is filled with
  const fills = (file) => { const svg = read('fids-current' + file.split('?')[0]); return /<image|data:image/.test(svg) ? null : [...new Set((svg.match(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/g) || []).map((x) => (x.length === 4 ? '#' + [...x.slice(1)].map((c) => c + c).join('') : x).toLowerCase()).concat(/fill="white"|fill:white/i.test(svg) ? '#ffffff' : []))]; };
  const white = [];
  for (const [code, own] of Object.entries(COLOURS)) {
    const files = SHARED.FIDS_SHARED_WORDMARK[code]; if (!files || !files.every((file) => /\.svg/.test(file))) continue;
    const on = draw(doc, gate([depart({ number: code + ' 100', iata: code, name: 'An Airline' })])), file = files.find((one) => on.includes('src="' + one + '"'));
    assert.ok(file, code + ': its lettering'); const colours = fills(file); if (!colours) continue;
    assert.ok(colours.some((colour) => contrast(colour, own.toLowerCase()) >= 2), code + ': ' + colours + ' on ' + own);
    if (file === files[1] && files[0] !== files[1] && contrast('#ffffff', own) < 4.5) white.push(code);
  }
  for (const code of ['U2', 'EC', 'HV', 'TO', 'EY', 'G3', 'CS', 'GM']) assert.ok(white.includes(code), code);
});

test('an airline with no logo of ours has its name in the place, in letters, on a screen of its colour; never its code', () => {
  const mark = (props) => part('flight-piece', Object.assign({ shows: 'logo', align: 'left' }, props), place(4, 4, 30, 12), 'mark'), doc = design('gids', [mark()], { background: '#eef2f7', backgroundFrom: 'airline' });
  const art = (code) => ['FIDS_SHARED_TILE', 'FIDS_SHARED_EMBLEM', 'FIDS_SHARED_WORDMARK'].some((name) => SHARED[name] && SHARED[name][code]);
  let named = 0;
  for (const code of Object.keys(COLOURS)) {
    const c = gate([depart({ number: code + ' 100', iata: code, name: SHARED.FIDS_SHARED_AIRLINE[code] || '' })]), on = draw(doc, c), name = SHARED.FIDS_SHARED_AIRLINE[code];
    if (art(code)) { assert.match(on, /<img/, code); continue; }
    if (!name) { assert.equal(says(on), '', code + ': nothing is made up'); continue; }
    named += 1; assert.equal(says(on), name, code); assert.doesNotMatch(on, /<img/, code); assert.ok(/class="[^"]*is-card/.test(on), code + ': as large as the place allows');
  }
  assert.ok(named >= 15, 'tried: ' + named);
  // on a screen that has no colour of the airline the piece is the one of before
  const plainDoc = design('gids', [mark()], { background: '#eef2f7' }); assert.equal(says(draw(plainDoc, gate([depart({ number: 'KP 100', iata: 'KP', name: SHARED.FIDS_SHARED_AIRLINE.KP })]))), '');
  // lettering with no square beside it is a logo too
  const only = Object.keys(COLOURS).filter((code) => SHARED.FIDS_SHARED_WORDMARK[code] && !SHARED.FIDS_SHARED_TILE[code] && !SHARED.FIDS_SHARED_EMBLEM[code]); assert.ok(only.length);
  for (const code of only) assert.ok(SHARED.FIDS_SHARED_WORDMARK[code].some((file) => draw(doc, gate([depart({ number: code + ' 100', iata: code, name: 'An Airline' })])).includes('src="' + file + '"')), code);
});

// ═══ A CARD ═══════════════════════════════════════════════════════════════

test('two boxes of one size are two cards alike: the small word and the fact take their sizes from the box', () => {
  const c = gate([depart({ inMinutes: 85 })], [], { destinationWeather: { temperature: 21, unit: 'C', code: 0 }, destinationWeatherOf: 'YYZ' });
  const sizes = (shows, layout, context) => { const markup = html(shows, context || c, { fitBox: true, surface: 'glass' }, layout); return [...markup.matchAll(/class="(fx-piece-label|fx-piece-value)[^>]*?data-fit-group="([^"]+)"[^>]*?font-size:([\d.]+)cqw/g)].map((m) => m.slice(1)); };
  const box = place(4, 10, 22, 26), boarding = sizes('boarding', box), leaves = sizes('time', box);
  assert.equal(boarding.length, 2); assert.deepEqual(boarding.map((s) => s[1]), leaves.map((s) => s[1]), 'measured together');
  assert.equal(boarding[0][2], leaves[0][2], 'the small words'); assert.ok(Math.abs(boarding[1][2] - leaves[1][2]) < 0.35, boarding + ' ' + leaves);
  // a larger box is a larger card, with the word still over the fact
  const large = sizes('boarding', place(4, 10, 40, 48)); assert.ok(large[1][2] > boarding[1][2] * 1.4 && large[0][2] > boarding[0][2] * 1.4);
  assert.ok(Number(large[1][2]) > 2 * Number(large[0][2]));
  // the same in every language, and nothing of a fact that is not known
  for (const code of NINE) { const markup = html('boarding', Object.assign({}, c, lang(code)), { fitBox: true, surface: 'glass' }, box); assert.match(says(markup).toUpperCase(), new RegExp(word('pieceBoarding', code).toUpperCase().slice(0, 4))); }
  assert.equal(html('countdown', gate([]), { fitBox: true, surface: 'glass' }, box), '');
  // a third line (the airport of a city with two) stands in the box too, whole
  for (const [w, h] of [[50, 19], [30, 12], [22, 26], [40, 40]]) {
    const markup = html('city', gate([depart({ inMinutes: 85, to: 'YTZ', city: 'Toronto' })]), { fitBox: true, surface: 'glass', showLabel: true }, place(4, 10, w, h));
    const [name, value, sub] = ['label', 'value', 'sub'].map((part) => Number(new RegExp('fx-piece-' + part + '"[^>]*font-size:([\\d.]+)cqw').exec(markup)[1])), gap = Number(/gap:([\d.]+)cqw/.exec(markup)[1]), pad = Number(/padding:([\d.]+)cqw/.exec(markup)[1]);
    assert.ok(name * 1.2 + value * 1.1 + sub * 1.2 + 2 * gap + 2 * pad <= h * 0.5625 + 0.02, w + 'x' + h);
  }
  // a piece without the choice is the one of before
  assert.doesNotMatch(html('boarding', c, { size: 4 }), /is-card|data-fit-group/);
});

test('in a card a time that holds no more is struck, at the size of the card; a piece without it is as before', () => {
  const card = { fitBox: true, surface: 'glass' }, box = place(4, 10, 27, 22), struck = (markup) => (/<s class="is-off"><bdi>([^<]*)<\/bdi><\/s>/.exec(markup) || [])[1];
  for (const given of [{ status: 'Cancelled' }, { inMinutes: 40, status: 'Delayed' }]) {
    const c = gate([depart(given)]); assert.equal(struck(html('time', c, card, box)), time(given.inMinutes || 60), given.status);
    assert.doesNotMatch(html('time', c, { size: 4 }), /<s[ >]/, 'not a card');
  }
  // late with a new time: the old one is struck beside it, and the new one holds
  const late = html('time', gate([depart({ inMinutes: 40, late: 45, status: 'Delayed' })]), card, box); assert.equal(struck(late), undefined); assert.match(late, new RegExp('<s>' + time(40) + '</s>')); assert.match(says(late), new RegExp(time(85)));
  assert.equal(struck(html('time', gate([depart()]), card, box)), undefined); assert.match(read('fids-current/css/studio-modules.css'), /\.fx-piece-value s\.is-off\{font-size:1em/);
});

// ═══ STEPS OF THE FLIGHT ══════════════════════════════════════════════════

const stepsIn = (markup) => [...markup.matchAll(/class="fx-step is-(\w+)[^"]*" data-step="(\w+)">([\s\S]*?)(?=<div class="fx-step is-|$)/g)].map((m) => [m[2], m[1], says(m[3])]);
const porter = (more) => depart(Object.assign({ number: 'PD 2370', iata: 'PD', name: 'Porter Airlines', city: 'Ottawa', code: 'YOW', type: 'DH4' }, more));
const inbound = (more) => arrive(Object.assign({ number: 'PD 2293', iata: 'PD', name: 'Porter Airlines', city: 'Toronto', code: 'YTZ', gate: '4', inMinutes: 18 }, more));
const lands = (flight, minutes, zone) => { flight.arrival.scheduledTime = { local: local(NOON + minutes * MIN, zone) }; return flight; };

test('the steps of the flight: what is known, in order, at the times of the gate boards, and the one it is at', () => {
  const c = gate([lands(porter({ inMinutes: 62 }), 150, 'America/Toronto')], [inbound()]);
  const board = c.rows.departures[0].facts.board, moment = Flight.momentOf(board, { now: NOON, iata: 'YQM' });
  // a Dash 8 of Porter boards 20 minutes before, and its gate closes 10 before
  const close = Math.round((Flight.stepsOf(board, moment, { now: NOON, iata: 'YQM' }).find((s) => s.id === 'closes').ts - NOON) / MIN);
  assert.ok(close > 42 && close < 62, String(close));
  for (const code of ['en', 'fr', 'ar']) {
    const seen = stepsIn(html('steps', Object.assign({}, c, lang(code)))), t = (minutes, zone) => time(minutes, code, zone);
    assert.deepEqual(seen.map((s) => s.slice(0, 2)), [['aircraft', 'now'], ['boarding', 'next'], ['closes', 'next'], ['departure', 'next'], ['arrival', 'next']], code);
    assert.ok(seen[0][2].startsWith(word('pieceAircraft', code)) && /PD 2293/.test(seen[0][2]) && seen[0][2].includes('Toronto') && seen[0][2].includes(t(18)), seen[0][2]);
    assert.equal(seen[1][2], word('pieceBoarding', code) + ' ' + t(42)); assert.ok(seen[2][2].endsWith(t(close)), seen[2][2]);
    assert.equal(seen[3][2], word('appDepTime', code) + ' ' + t(62));
    // it lands by the clock of the place, and the place is named
    assert.ok(seen[4][2].startsWith(word('appArrTime', code)) && seen[4][2].includes('Ottawa') && seen[4][2].endsWith(t(150, 'America/Toronto')), seen[4][2]);
  }
  // the times are those of the pieces beside it
  const alone = (shows) => says(html(shows, c, { showLabel: false }));
  assert.equal(alone('boarding'), time(42)); assert.equal(alone('time'), time(62));
  // the symbols are files of ours
  for (const m of html('steps', c).matchAll(/--symbol:url\(([^)]+)\)/g)) assert.ok(fs.existsSync(path.join(ROOT, 'fids-current', m[1])), m[1]);
});

test('a step that is not known is not there, and the rest closes up', () => {
  const ids = (c) => stepsIn(html('steps', c)).map((s) => s[0] + ' ' + s[1]);
  // no arrival names the aeroplane; the feed has no time of landing
  assert.deepEqual(ids(gate([porter()])), ['boarding now', 'closes next', 'departure next']);
  // another airline came to the gate, or it came too late to be this one
  assert.deepEqual(ids(gate([porter()], [inbound({ number: 'WS 311', iata: 'WS', name: 'WestJet' })])), ['boarding now', 'closes next', 'departure next']);
  assert.deepEqual(ids(gate([porter()], [inbound({ inMinutes: 55 })]))[0], 'boarding now');
  // an airline whose rule is no closing time says none
  const free = Object.keys(Flight.AIRPORT_ZONES).length && ['ZZ'].find((code) => !Flight.GATE_CLOSE_POLICY[code]);
  assert.deepEqual(ids(gate([depart({ number: free + ' 10', iata: free, name: 'Nobody Air', type: 'DH4' })])), ['boarding now', 'departure next']);
  // nobody to follow
  assert.equal(html('steps', gate([])), '');
  assert.match(html('steps', Object.assign(gate([]), { editing: true, pieceNames: { steps: 'Steps of the flight' } })), /Steps of the flight/);
});

test('at each moment the step it is at stands out, and what is past or off says so', () => {
  const steps = (flight, coming) => stepsIn(html('steps', gate([flight], coming || [])));
  const now = (list) => list.find((s) => s[1] === 'now');
  const come = [inbound({ inMinutes: -50, status: 'Arrived' })];
  // the aeroplane is in: boarding is next
  const wait = steps(porter({ inMinutes: 50 }), [inbound({ inMinutes: -5, status: 'Arrived' })]);
  assert.equal(now(wait)[0], 'boarding'); assert.equal(wait[0][1], 'past'); assert.ok(wait[0][2].includes(word('stArrived')));
  const board = steps(porter({ inMinutes: 15, status: 'Boarding' }), come);
  assert.deepEqual(now(board), ['boarding', 'now', word('boardNow')], 'what has begun is said, its hour is past');
  assert.deepEqual(now(steps(porter({ inMinutes: 12, status: 'Final Call' }), come)), ['boarding', 'now', word('stFinalCall')]);
  assert.deepEqual(now(steps(porter({ inMinutes: 6, status: 'GateClosed' }), come)), ['closes', 'now', word('stGateClosed')]);
  // a new time: the old one is struck, and the landing of the schedule is not promised
  const late = lands(porter({ inMinutes: 40, late: 45, status: 'Delayed' }), 120, 'America/Toronto'), markup = html('steps', gate([late], [])), said = stepsIn(markup);
  assert.ok(!said.some((s) => s[0] === 'arrival')); assert.match(markup, new RegExp('<s>' + time(40) + '</s>')); assert.equal(said.find((s) => s[0] === 'departure')[2], word('appDepTime') + ' ' + time(85) + ' ' + word('stDelayed'));
  // cancelled: that alone, its time struck
  const off = html('steps', gate([lands(porter({ status: 'Canceled' }), 150, 'America/Toronto')], [inbound()]));
  assert.deepEqual(stepsIn(off).map((s) => s.slice(0, 2)), [['departure', 'now']]); assert.match(off, new RegExp('<b[^>]*><s>' + time(60) + '</s></b>')); assert.ok(says(off).includes(word('stCancelled')));
  // the thin line stops before the step it is at; one step alone, in a wide box
  // too, stands in the middle and stands out from nothing
  assert.deepEqual([...html('steps', gate([porter({ inMinutes: 15, status: 'Boarding' })], come)).matchAll(/is-before" data-step="(\w+)"/g)].map((m) => m[1]), ['aircraft']);
  const alone = html('steps', gate([porter({ status: 'Canceled' })]), {}, place(3, 26, 94, 24)); assert.match(alone, /class="fx-facts fx-steps is-alone/);
  assert.ok(Number(/font-size:([\d.]+)cqw/.exec(alone)[1]) > 2.4, 'read from afar: ' + /font-size:([\d.]+)cqw/.exec(alone)[1]);
  assert.match(read('fids-current/css/studio-modules.css'), /\.fx-facts \.fx-step\.is-now:only-child\{background:none;box-shadow:none\}/);
  // the words of the closing time are those of the airline
  for (const [code, name] of [['PD', 'Porter'], ['WS', 'WestJet'], ['AC', 'Air Canada']]) {
    const c = gate([depart({ number: code + ' 100', iata: code, name, inMinutes: 80, type: 'DH4' })]), board2 = c.rows.departures[0].facts.board, m = Flight.momentOf(board2, { now: NOON, iata: 'YQM' }), step = Flight.stepsOf(board2, m, { now: NOON, iata: 'YQM' }).find((s) => s.id === 'closes');
    const band = word(Flight.GATE_CLOSE_WORDS[step.kind].band).replace('{TIME}', '').trim();
    assert.equal(stepsIn(html('steps', c)).find((s) => s[0] === 'closes')[2], band + ' ' + Strings.time(step.ts, 'en', 'America/Moncton'), code);
  }
});

test('its hour is past and nobody said that it left: the way is still there and the card says what to do, at every airport', () => {
  const ports = [AIR, { id: 'yhz', iata: 'YHZ', name: 'Halifax', timezone: 'America/Halifax' }, { id: 'yul', iata: 'YUL', name: 'Montreal', timezone: 'America/Toronto' }, { id: 'yyc', iata: 'YYC', name: 'Calgary', timezone: 'America/Edmonton' }];
  let open = 0;
  for (const airport of ports) for (const minutes of [-1, -5, -9]) for (const code of NINE) {
    const c = gate([porter({ inMinutes: minutes, zone: airport.timezone })], [inbound({ inMinutes: -50, status: 'Arrived', zone: airport.timezone })], Object.assign({ airport }, lang(code))), name = [airport.iata, minutes, code].join(' ');
    const steps = stepsIn(html('steps', c)), card = says(html('todo', c));
    assert.ok(steps.length >= 2 && steps[steps.length - 1][0] === 'departure', name + ': ' + JSON.stringify(steps)); assert.equal(steps.filter((s) => s[1] === 'now').length, 1, name);
    assert.ok(card.length > 1, name); assert.ok(!card.includes(word('boardNow', code)), name + ': nobody said that it boards');
    // (at Moncton the gate closes by the clock; elsewhere nobody knows that it did)
    if (!card.includes(word('stGateClosed', code))) { open += 1; assert.equal(card.replace(/\s+/g, ''), word('seeAgent', code).replace(/\s+/g, ''), name); }
  }
  assert.ok(open > 0, 'some airport does not close by the clock');
  // its aeroplane is still on the way: that is what there is to say, and the hours of the door say nothing any more
  const behind = gate([porter({ inMinutes: -4, zone: 'America/Halifax' })], [inbound({ inMinutes: -60, late: 90, status: 'Delayed', zone: 'America/Halifax' })], { airport: ports[1] });
  assert.equal(says(html('todo', behind)), word('pieceComesLate')); assert.deepEqual(stepsIn(html('steps', behind)).map((s) => s.slice(0, 2)), [['aircraft', 'now'], ['departure', 'next']]);
  // a flight that has left, and one sent elsewhere, have no such card
  for (const status of ['Departed', 'Diverted']) assert.equal(html('todo', gate([porter({ inMinutes: -4, status })])), '', status);
});

test('beside the card What to do now the steps do not say its word again', () => {
  const both = (flight, coming, code) => draw(design('gids', [Object.assign(piece('steps', {}, place(2, 2, 50, 80)), { id: 'g-steps' }), Object.assign(piece('todo', {}, place(54, 2, 44, 80)), { id: 'g-todo' })]), gate([flight], coming || [], lang(code || 'en')));
  const times = (markup, text) => says(markup).split(text).length - 1, come = [inbound({ inMinutes: -50, status: 'Arrived' })];
  for (const code of NINE) for (const [given, key] of [[{ status: 'Cancelled' }, 'stCancelled'], [{ inMinutes: 40, late: 45, status: 'Delayed' }, 'stDelayed'], [{ inMinutes: 40, status: 'Delayed' }, 'stDelayed'], [{ inMinutes: 12, status: 'Final Call' }, 'stFinalCall'], [{ inMinutes: 15, status: 'Boarding' }, 'boardNow']]) {
    const markup = both(porter(given), come, code), steps = stepsIn(/data-module-id="g-steps"[\s\S]*?(?=data-module-id="g-todo")/.exec(markup)[0]);
    assert.ok(says(markup).includes(word(key, code)), code + ' ' + key); assert.ok(!steps.some((s) => s[2].endsWith(word(key, code)) && word(key, code) !== word('pieceBoarding', code)), code + ' ' + key + ': ' + JSON.stringify(steps));
  }
  // what is off is struck there all the same
  assert.match(both(porter({ inMinutes: 40, status: 'Delayed' })), new RegExp('<b[^>]*><s>' + time(40) + '</s></b>')); assert.equal(times(both(porter({ status: 'Cancelled' })), word('stCancelled')), 1);
});

// ═══ WHAT TO DO NOW ═══════════════════════════════════════════════════════

test('what to do now: the words of the gate boards for each moment, in the nine languages', () => {
  const at = { boarding: { inMinutes: 15, status: 'Boarding' }, final: { inMinutes: 12, status: 'Final Call' }, closed: { inMinutes: 6, status: 'GateClosed' }, delayed: { inMinutes: 40, late: 45, status: 'Delayed' }, cancelled: { status: 'Canceled' } };
  const want = { boarding: ['boardNow'], final: ['stFinalCall', 'paxRemainGo'], closed: ['stGateClosed', 'seeAgent'], delayed: ['stDelayed', 'pieceNewTime'], cancelled: ['stCancelled', 'seeAgent'] };
  const flat = (text) => text.replace(/\s+/g, '');
  for (const code of NINE) {
    for (const [moment, given] of Object.entries(at)) {
      const markup = html('todo', gate([porter(given)], [], lang(code)));
      assert.match(markup, new RegExp('fx-todo is-' + moment + '[ "]'), code + ' ' + moment); assert.equal(flat(says(markup)), flat(want[moment].map((key) => word(key, code)).join('')), code + ' ' + moment);
    }
    // seated until called, as that airline calls: by zone, by group, by row, or all together
    const seat = (iata) => says(html('todo', gate([depart({ number: iata + ' 100', iata, name: 'An Airline', type: '' })], [], lang(code))));
    const unit = { zone: 'seatedUntilZone', groupLabel: 'seatedUntilGroup', rows: 'seatedUntilRow' };
    for (const iata of ['AC', 'WS', 'PD', 'TS', 'PB', 'UA', 'AA', 'DL', 'F8', 'QQ']) assert.equal(flat(seat(iata)), flat(word(unit[(BoardSeq.plan(iata, {}) || {}).unit] || 'seatedUntilGen', code)), iata + ' ' + code);
    // no flight, and one that went to another gate
    assert.equal(flat(says(html('todo', gate([], [], lang(code))))), flat(word('appAwaitNext', code)));
    const moved = says(html('todo', gate([], [], Object.assign({ gateMoves: [{ flight: 'PD 2370', city: 'Ottawa', to: '6' }] }, lang(code)))));
    assert.ok(moved.includes(word('gateChange', code)) && moved.includes('PD 2370') && moved.includes('Ottawa') && moved.includes('6'), moved);
  }
  assert.equal(new Set(['AC', 'PD', 'UA', 'PB'].map((iata) => says(html('todo', gate([depart({ number: iata + ' 100', iata, name: 'An Airline' })]))))).size, 4, 'four ways to call, four sentences');
  // "no flight" is of a list that was read
  assert.equal(html('todo', gate([], [], { listsRead: { departures: false, arrivals: true } })), ''); assert.equal(html('todo', gate([], [], { rowsPending: true })), '');
  // a closed gate and a cancelled flight have no symbol; the others have a file of ours
  for (const moment of ['closed', 'cancelled']) assert.doesNotMatch(html('todo', gate([porter(at[moment])])), /fx-symbol/, moment);
  for (const c of [gate([porter()]), gate([porter(at.boarding)]), gate([porter(at.final)]), gate([porter(at.delayed)]), gate([])]) { const file = /--symbol:url\(([^)]+)\)/.exec(html('todo', c)); assert.ok(file && fs.existsSync(path.join(ROOT, 'fids-current', file[1]))); }
  assert.doesNotMatch(RENDER.slice(RENDER.indexOf('// ── WHAT ONLY A GATE SHOWS')), /icons\/lock|padlock/);
});

test('it counts as saying an urgent message, so that the band does not say it twice', () => {
  const band = (doc, c) => /cm-always|cm-room/.test(draw(doc, c)), todo = design('gids', [piece('todo', {}, place(4, 4, 60, 40))]), bare = design('gids', [piece('city', {}, place(4, 4, 60, 40))]);
  for (const [name, c] of [['final', gate([porter({ inMinutes: 12, status: 'Final Call' })])], ['cancelled', gate([porter({ status: 'Canceled' })])], ['moved', gate([], [], { gateMoves: [{ flight: 'PD 2370', city: 'Ottawa', to: '6' }] })]]) {
    assert.equal(band(bare, c), true, name + ': the band says it'); assert.equal(band(todo, c), false, name + ': the piece says it');
  }
  // with a flight at the gate the piece is about that one: the one that moved is still said
  assert.equal(band(todo, gate([porter()], [], { gateMoves: [{ flight: 'WS 311', city: 'Calgary', to: '6' }] })), true);
  // and one that is hidden says nothing
  const hidden = design('gids', [Object.assign(piece('todo', {}, place(4, 4, 60, 40)), { enabled: false }), piece('city', {}, place(4, 50, 60, 40))]);
  assert.equal(band(hidden, gate([porter({ status: 'Canceled' })])), true);
});

// ═══ YOUR AIRCRAFT ════════════════════════════════════════════════════════

test('the aircraft: its own picture and its name as the boards say it, or its name alone, or nothing', () => {
  const of = (flight) => { const markup = html('aircraft', gate([depart(flight)])); return [(/src="([^"?]+)/.exec(markup) || [])[1] || '', says(markup).replace(word('pieceAircraft'), '').trim()]; };
  const cases = [
    [{ number: 'PD 2370', iata: 'PD', name: 'Porter', type: 'DHC-8-400' }, '/aircraft/PD/DH4.png', 'De Havilland Dash 8-400'],
    [{ number: 'PD 465', iata: 'PD', name: 'Porter', type: 'Embraer E195-E2' }, '/aircraft/PD/295.png', 'Embraer E195-E2'],
    [{ number: 'AC 8995', iata: 'AC', name: 'Air Canada', type: 'Embraer 175' }, '/aircraft/AC/E75.png', 'Embraer E175'],
    [{ number: 'AC 8822', iata: 'AC', name: 'Air Canada', type: 'Bombardier CRJ900' }, '/aircraft/AC/CR9.png', 'Canadair CRJ900'],
    [{ number: 'AC 1986', iata: 'AC', name: 'Air Canada', type: 'A321' }, '/aircraft/AC/321r.png', 'Airbus A321'],
    [{ number: 'WS 811', iata: 'WS', name: 'WestJet', type: '7M8' }, '/aircraft/WS/7M8.png', 'Boeing 737 MAX 8'],
    [{ number: 'TS 626', iata: 'TS', name: 'Air Transat', type: 'Airbus A321neo' }, '/aircraft/TS/32Q.png', 'Airbus A321neo'],
    [{ number: 'PB 922', iata: 'PB', name: 'PAL Airlines', type: 'DH8D' }, '/aircraft/PB/DH4.png', 'De Havilland Dash 8-400'],
    // no picture of that one: the name alone, and never the white aeroplane of somebody
    [{ number: 'LH 100', iata: 'LH', name: 'Lufthansa', type: 'Airbus A320' }, '', 'Airbus A320'],
    // a Dash 8 with a number that Jazz and PAL both fly: which paint is not known
    [{ number: 'AC 7754', iata: 'AC', name: 'Air Canada', type: 'DH4' }, '', 'De Havilland Dash 8-400'],
    // not known, or a code no table names
    [{ number: 'LH 100', iata: 'LH', name: 'Lufthansa', type: '' }, '', ''], [{ number: 'LH 100', iata: 'LH', name: 'Lufthansa', type: 'QX9' }, '', '']
  ];
  for (const [flight, picture, name] of cases) assert.deepEqual(of(flight), [picture, name], flight.number + ' ' + flight.type);
  assert.equal(html('aircraft', gate([])), '');
  // never the name of another maker, never a code
  for (const type of ['CR2', 'CR7', 'CR9', 'CRJ-900', 'Mitsubishi CRJ-900', 'Bombardier CRJ 700']) assert.match(of({ number: 'AC 8822', iata: 'AC', name: 'Air Canada', type })[1], /^Canadair CRJ/, type);
  // every picture there is, asked for by its own airline
  for (const [airline, list] of Object.entries(Aircraft.PICTURES)) for (const type of list.split(' ')) {
    const its = Aircraft.aircraftOf({ airline, flight: airline + '100', _feedAcCode: type }, type);
    if (its.picture) assert.ok(its.picture.startsWith('/aircraft/' + airline + '/'), airline + ' ' + type + ': ' + its.picture);
  }
  // nothing turns and nothing is drawn: a picture, its name, where it comes from
  assert.doesNotMatch(RENDER.slice(RENDER.indexOf('// ── YOUR AIRCRAFT'), RENDER.indexOf('// ── LATER AT THIS GATE')), /propell|spin|rotate|<svg|<path|<circle/i);
});

test('it says where it comes from only when the lists say which arrival brings it', () => {
  const from = (flights, coming) => says(html('aircraft', gate(flights, coming)));
  assert.match(from([porter()], [inbound()]), new RegExp('PD 2293 · Toronto · ' + time(18)));
  assert.match(from([porter()], [inbound({ inMinutes: -10, status: 'Arrived' })]), /PD 2293 · Toronto .*Arrived/);
  for (const [why, flights, coming] of [
    ['another gate', [porter()], [inbound({ gate: '2' })]], ['another airline', [porter()], [inbound({ number: 'AC 8820', iata: 'AC', name: 'Air Canada' })]], ['another type', [porter({ type: 'E195-E2' })], [inbound({ type: 'DH4' })]],
    ['no time to turn round', [porter({ inMinutes: 30 })], [inbound({ inMinutes: 25 })]], ['taken by the flight before', [porter({ number: 'PD 2368', inMinutes: 45 }), porter({ inMinutes: 200 })].reverse(), [inbound({ inMinutes: 5 })]],
    ['cancelled', [porter()], [inbound({ status: 'Canceled' })]], ['this morning', [porter({ inMinutes: 400 })], [inbound({ inMinutes: 10 })]]
  ]) assert.doesNotMatch(from(flights, coming), /2293|8820|Toronto/, why);
  // the same number that goes on is that aeroplane
  assert.match(from([porter({ number: 'PD 2293' })], [inbound({ gate: '' })]), /PD 2293 · Toronto/);
  // its words stand in the height of a low box beside the picture
  for (const [w, h] of [[41, 21], [60, 14], [35, 12], [92, 20]]) {
    const markup = html('aircraft', gate([porter()], [inbound()]), { surface: 'glass' }, place(3, 3, w, h)), size = Number(/font-size:([\d.]+)cqw/.exec(markup)[1]), small = Number(/<small[^>]*font-size:([\d.]+)cqw/.exec(markup)[1]), pad = Number(/padding:([\d.]+)cqw/.exec(markup)[1]);
    assert.ok(size * 1.44 + small * (1.2 + (/is-parted/.test(markup) ? 2.5 : 1.35)) + 2 * pad <= h * 0.5625 + 0.05, w + 'x' + h);
  }
});

// ═══ LATER AT THIS GATE ═══════════════════════════════════════════════════

test('later at this gate: the flights after the one on the screen, today, as many as the box takes', () => {
  const list = [porter({ inMinutes: 40 }), porter({ number: 'PD 2294', city: 'Toronto', code: 'YTZ', inMinutes: 200 }), depart({ number: 'WS 811', iata: 'WS', name: 'WestJet', city: 'Calgary', code: 'YYC', inMinutes: 260 }),
    porter({ number: 'PD 2296', status: 'Canceled', inMinutes: 300 }), depart({ number: 'LH 6811', iata: 'LH', name: 'Lufthansa', city: 'Calgary', code: 'YYC', inMinutes: 260 }), porter({ number: 'PD 2298', inMinutes: 20 * 60 })];
  const table = (props, layout) => part('flight-table', props, layout), context = Object.assign(gate(list), { screenShape: { width: 1920, height: 1080 } });
  const rows = (layout, c) => [...Render.moduleContent(table({ later: true }, layout), c || context).matchAll(/<b[^>]*>(.*?)<\/b><span[^>]*>(.*?)<\/span><span[^>]*>(.*?)<\/span>/g)].map((m) => m.slice(1).map(says));
  const both = [[time(200), 'PD 2294', 'Toronto'], [time(260), 'WS 811', 'Calgary']];
  assert.deepEqual(rows(place(4, 60, 40, 30)), both, 'not the one on the screen, one cancelled, one sold twice, or tomorrow');
  assert.deepEqual(rows(place(4, 90, 92, 6)), both.slice(0, 1), 'one line');
  assert.match(says(Render.moduleContent(table({ later: true }, place(4, 60, 40, 30)), context)), new RegExp('^' + word('laterAtGate')));
  for (const code of NINE) assert.ok(says(Render.moduleContent(table({ later: true }, place(4, 60, 40, 30)), Object.assign({}, context, lang(code)))).includes(word('laterAtGate', code)), code);
  // nothing later: nothing at all, not even its title
  const last = Object.assign(gate(list.slice(0, 1)), { screenShape: { width: 1920, height: 1080 } });
  assert.equal(Render.moduleContent(table({ later: true }), last), ''); assert.doesNotMatch(Render.moduleHTML(table({ later: true, surface: 'glass' }), last), /surface/);
  // it is one choice of the list there was: without it the list is as before
  assert.match(Render.moduleContent(table({}), context), /fx-table/); assert.match(says(Render.moduleContent(table({}), context)), /2370/);
});

// ═══ THE SERVER ═══════════════════════════════════════════════════════════

function fakeKv() {
  const m = new Map();
  return { m, async get(k, o) { if (!m.has(k)) return null; const v = m.get(k); return (o === 'json' || (o && o.type === 'json')) ? JSON.parse(v) : v; }, async put(k, v) { m.set(k, String(v)); }, async delete(k) { m.delete(k); },
    async list(o) { const p = (o && o.prefix) || ''; return { keys: [...m.keys()].filter((k) => k.startsWith(p)).sort().map((name) => ({ name })), list_complete: true }; } };
}
async function world() {
  const mod = await import(path.join(ROOT, 'workers', 'fids-proxy.js'));
  const kv = fakeKv(), pass = crypto.randomBytes(12).toString('hex'), salt = crypto.randomBytes(16);
  kv.m.set('user:admin', JSON.stringify({ password: { alg: 'pbkdf2-sha256', salt: salt.toString('base64'), iterations: 1000, hash: crypto.pbkdf2Sync(pass, salt, 1000, 32, 'sha256').toString('base64') }, role: 'admin', displayName: 'admin', createdAt: '2026-01-01T00:00:00.000Z' }));
  const env = { FIDS_USERS: kv, JWT_SECRET: crypto.randomBytes(24).toString('hex') };
  const call = async (method, p, body, token) => {
    const headers = { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.9' };
    if (token) headers.Authorization = 'Bearer ' + token;
    const res = await mod.default.fetch(new Request('https://fids-proxy.test' + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env, { waitUntil() {}, passThroughOnException() {} });
    return { status: res.status, json: await res.json().catch(() => null) };
  };
  const token = (await call('POST', '/auth/login', { username: 'admin', password: pass })).json.token;
  const save = (doc) => call('PUT', '/api/studio/designs/YQM/' + doc.id, { document: doc }, token);
  return { call, save, publish: (id) => call('POST', '/api/studio/designs/YQM/' + id + '/publish', undefined, token), live: async (doc) => {
    assert.equal((await save(doc)).status, 200); const p = await call('POST', '/api/studio/designs/YQM/' + doc.id + '/publish', undefined, token);
    assert.equal(p.status, 200, JSON.stringify(p.json)); return (await call('GET', '/api/studio/live/YQM/' + doc.id)).json.document;
  } };
}
const empty = (family, id) => Schema.newDocument({ airport: AIR, family, fromEmpty: true, name: 'New', id: id || 'new-' + family });
const put = (doc, module) => { doc.modules.push(Schema.normalizeModule(Object.assign({ layout: { x: 5, y: 5, w: 40, h: 20 }, order: doc.modules.length, enabled: true, props: {} }, module), doc.family, doc.modules.length)); return doc; };

test('the server keeps the new choices, and refuses them where they mean nothing', async () => {
  const rules = table(WORKER, 'STUDIO_PROP_RULES'), w = await world();
  assert.deepEqual(table(WORKER, 'STUDIO_GATE_FACTS'), [...Schema.GATE_FACTS]); assert.equal(table(WORKER, 'STUDIO_AIRLINE_COLOUR'), Schema.AIRLINE_COLOUR);
  assert.deepEqual(table(WORKER, 'STUDIO_ONE_FLIGHT').sort(), Object.keys(Schema.DISPLAY_FAMILIES).filter(Schema.followsOneFlight).sort());
  for (const name of ['surface', 'plate', 'fillFrom']) assert.ok(rules[name].one.includes('airline'), name);
  const doc = design('gids', [], { background: '#0b2545', backgroundFrom: 'airline' });
  for (const shows of Schema.GATE_FACTS) put(doc, { type: 'flight-piece', props: { shows, surface: 'airline' } });
  put(doc, { type: 'flight-piece', props: { shows: 'time', fitBox: true, surface: 'glass' } }); put(doc, { type: 'flight-table', props: { later: true, surface: 'glass' } }); put(doc, { type: 'box', props: { fill: '#f9c20b', fillFrom: 'airline' } }); put(doc, { type: 'flight-piece', props: { shows: 'logo', plate: 'airline' } });
  const back = await w.live(doc), open = plain(Schema.normalizeDocument(back));
  assert.deepEqual(open.modules, plain(Schema.normalizeDocument(plain(doc))).modules); assert.equal(open.canvas.backgroundFrom, 'airline'); assert.equal(open.canvas.background, '#0b2545');
  assert.equal(draw(open, gate([porter()])), draw(Schema.normalizeDocument(plain(doc)), gate([porter()])), 'the TV draws what the editor drew');
  const refused = async (family, module, canvas, want) => { const answer = await w.save(design(family, module ? [Object.assign({ id: 'one', enabled: true, order: 1, layout: place(1, 1, 20, 20) }, module)] : [], canvas)); assert.equal(answer.status, 400, family + ' ' + JSON.stringify(module || canvas)); assert.match(answer.json.error, want); };
  for (const family of ['fids', 'bids']) for (const shows of Schema.GATE_FACTS) await refused(family, { type: 'flight-piece', props: { shows } }, {}, /for the screen of a gate only/);
  await refused('fids', { type: 'flight-table', props: { later: true } }, {}, /for the screen of a gate only/);
  for (const family of ['fids', 'checkin']) { await refused(family, { type: 'box', props: { fill: '#f9c20b', fillFrom: 'airline' } }, {}, /for the screen of a gate or of a belt only/); await refused(family, null, { backgroundFrom: 'airline' }, /for the screen of a gate or of a belt only/); }
  await refused('gids', { type: 'box', props: { fillFrom: 'weather' } }, {}, /fillFrom/); await refused('gids', { type: 'flight-piece', props: { shows: 'time', fitBox: 'yes' } }, {}, /fitBox/);
  // a belt has the colour too
  assert.equal((await w.save(design('bids', [], { backgroundFrom: 'airline' }))).status, 200);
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
const STAFF = /\bmodule|\btoken|\bfield|\bprop\b|\bschema|\bcanvas|%|\bpx\b/i;

test('the three pieces and the later list are in the list Add of a gate, stand beside each other, and have few choices', async () => {
  const w = await world(), names = { todo: 'What to do now', steps: 'Steps of the flight', aircraft: 'Your aircraft', later: 'Later at this gate' };
  for (const [wide, high] of [[1920, 1080], [1080, 1920]]) {
    const doc = design('gids', [], { width: wide, height: high }), box = studio(['easyAdd', 'addList', 'partControls', 'partName'], { documentModel: doc, foldsOpen: {}, languageLine: () => '' });
    const list = box.addList();
    for (const [shows, name] of Object.entries(names)) {
      assert.ok(list.includes(name), name); box.easyAdd(shows === 'later' ? 'flight-table' : 'flight-piece', shows);
      const made = doc.modules[doc.modules.length - 1], markup = box.partControls(made), seen = markup.replace(/<[^>]*>/g, ' ');
      assert.equal(box.partName(made), name); assert.doesNotMatch(seen, STAFF, name);
      const at = made.layout; assert.ok(at.x >= 0 && at.y >= 0 && at.x + at.w <= 100.01 && at.y + at.h <= 100.01, name + JSON.stringify(at));
    }
    doc.modules.forEach((a, i) => doc.modules.slice(i + 1).forEach((b) => { const p = a.layout, q = b.layout; assert.ok(!(p.x < q.x + q.w - 0.01 && q.x < p.x + p.w - 0.01 && p.y < q.y + q.h - 0.01 && q.y < p.y + p.h - 0.01), wide + ': one on another ' + JSON.stringify(doc.modules.map((m) => m.layout))); }));
    assert.equal((await w.save(doc)).status, 200);
  }
  // on no other kind
  for (const family of ['fids', 'bids', 'checkin']) { const list = studio(['addList'], { documentModel: Schema.newDocument({ airport: AIR, family, fromEmpty: family !== 'checkin', name: 'A', id: 'a-' + family }) }).addList(); for (const name of Object.values(names)) assert.ok(!list.includes(name), family + ': ' + name); }
});

test('the colour of the airline is one more choice beside the colours, on a gate and on a belt alone', () => {
  const panel = (family, canvas) => { const doc = design(family, [], canvas), box = studio(['screenPanel'], { documentModel: doc, foldsOpen: {}, overrideTargetScene: () => null, turnsControl: () => '', looksControl: () => '', languageLine: () => '' }); return box.screenPanel([]); };
  const box = (family) => { const doc = design(family, [part('box', { fill: '#f9c20b' }, place(5, 5, 20, 20), 'b')]); return studio(['partControls'], { documentModel: doc, foldsOpen: {}, languageLine: () => '' }).partControls(doc.modules[0]); };
  const behind = (family) => { const doc = design(family, [part('text', { text: { en: 'A' } }, place(5, 5, 20, 20), 'b')]); return studio(['partControls'], { documentModel: doc, foldsOpen: {}, languageLine: () => '', $: () => null }).partControls(doc.modules[0]); };
  const name = /The airline(’|&#8217;|&#39;|')s colour/;
  for (const family of ['gids', 'bids']) for (const markup of [panel(family), box(family), behind(family)]) { assert.match(markup, name, family); assert.doesNotMatch(markup.replace(/<[^>]*>/g, ' '), STAFF); }
  for (const family of ['fids', 'checkin']) for (const markup of [panel(family), box(family), behind(family)]) assert.doesNotMatch(markup, name, family);
});

// ═══ THE TV ═══════════════════════════════════════════════════════════════

const settle = async () => { for (let i = 0; i < 40; i++) await new Promise((r) => setImmediate(r)); };
// the scripts of the player, in the order its page has them, as far as they
// draw; the answers are handed in, the timers run by hand
const PAGE = read('fids-current/studio/player.html');
const FILES = ['board-strings.js', 'studio-airports.js', 'studio-flight.js', 'studio-data.js', 'studio-schema.js', 'shared-names.js', 'airport-coords.js', 'studio-city.js', 'studio-aircraft.js', 'studio-render.js', 'studio-player.js'];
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
  return { nodes, asked, win, skew(ms) { ahead += ms; }, html: () => nodes.playerFrame.innerHTML, says: () => says(nodes.playerFrame.innerHTML), run: async (ms) => { for (const t of timers.filter((x) => x.ms === ms)) t.f(); await settle(); } };
}

test('a gate TV plays them: the words, the steps, the aeroplane and the colour of its own flight, by the clock', async () => {
  // (both pages load what they need before the drawing, and at one build)
  for (const page of [PAGE, read('fids-current/studio/index.html')]) {
    const at = (file) => page.indexOf('js/' + file); assert.ok(at('studio-flight.js') < at('studio-aircraft.js') && at('studio-aircraft.js') < at('studio-render.js') && at('boarding-sequence.js') > 0 && at('boarding-sequence.js') < at('studio-render.js'));
    assert.equal(new Set([...page.matchAll(/js\/(?:studio-aircraft|boarding-sequence|studio-render)\.js\?v=(\d+)/g)].map((m) => m[1])).size, 1);
  }
  const doc = design('gids', Schema.GATE_FACTS.map((shows, i) => Object.assign(piece(shows, {}, place(2, 2 + i * 30, 60, 28)), { id: 'g-' + shows })).concat(part('flight-table', { later: true }, place(66, 60, 30, 30), 'g-later')), { background: '#0b2545', backgroundFrom: 'airline' });
  const now = Date.now(), flights = { departures: [porter({ now, inMinutes: 50 }), porter({ now, number: 'PD 2294', city: 'Toronto', code: 'YTZ', inMinutes: 51.5 }), porter({ now, number: 'PD 9', gate: '2', inMinutes: 30 })], arrivals: [inbound({ now, inMinutes: -4, status: 'Arrived' }), inbound({ now, number: 'PD 77', gate: '2', inMinutes: -9, status: 'Arrived' })] };
  const answers = { '/api/screens/GATE44': { claimed: true, id: 'GATE44', name: 'TV', airport: 'YQM', board: 'gids', gate: '4', belt: '', choices: { langs: ['en'] }, design: doc.id }, ['/api/studio/live/YQM/' + doc.id]: { version: 1, document: plain(Schema.normalizeDocument(plain(doc))) }, '/api/dry-dock': { docked: [], auto: [] } };
  const t = await playerTv('?ap=YQM&screen=GATE44&design=' + doc.id + '&board=gids&gate=4', answers, () => flights, { FIDSBoardSeq: BoardSeq });
  await t.run(1000);
  assert.ok(t.says().includes(word('seatedUntilRow')), t.says()); assert.match(t.html(), /src="\/aircraft\/PD\/DH4\.png/); assert.match(t.says(), /PD 2293 · Toronto/); assert.doesNotMatch(t.says(), /PD 77|PD 9 /);
  assert.match(t.html(), /background-color:#152C53/i);
  // its boarding time comes, by the clock of the airline: the screen turns by itself
  t.skew(32 * MIN); await t.run(20000); await t.run(1000);
  assert.match(t.says(), new RegExp('^' + word('boardNow') + ' ')); assert.ok(!t.says().includes(word('seatedUntilRow')), t.says());
  assert.deepEqual(stepsIn(t.html()).find((s) => s[1] === 'now').slice(0, 1), ['boarding']);
});

// ═══ BY HAND, IN A BROWSER ════════════════════════════════════════════════

test('staff make a gate with them: added, set by one choice each, taken off again, and the TV shows the same', { timeout: 300000 * PACE }, async (t) => {
  const s = await open(t, {}); if (!s) return;
  const p = s.studio, of = (doc, shows) => doc.modules.find((m) => m.props.shows === shows), colour = (sel) => `getComputedStyle(document.querySelector('#studioCanvas ${sel}')).backgroundColor`;
  const add = async (name) => { await p.click('[data-easy="up"]').catch(() => {}); await p.click('[data-easy-add]', name); await p.until('its panel', `document.querySelector('#easyPanel h2').textContent===${pageText(name)}`); };
  await p.goto('/studio/index.html?ap=YQM'); await p.start();
  await p.click('#easyBlank'); await p.title('What is it for?'); await p.click('[data-purpose="gids"]'); await p.editor();
  // the background: the colour of the airline, and another pick ends it
  await p.click('[data-onoff="airline-background"]');
  assert.equal((await p.doc((d) => d.canvas.backgroundFrom)).canvas.backgroundFrom, 'airline');
  const its = await p.js(colour('.cm-backdrop')); assert.notEqual(its, 'rgba(0, 0, 0, 0)');
  await p.click('[data-swatch="background"][data-colour="#ffffff"]'); assert.deepEqual([(await p.doc((d) => !d.canvas.backgroundFrom)).canvas.background, await p.js(colour('.cm-backdrop'))], ['#ffffff', 'rgb(255, 255, 255)']);
  await p.click('[data-onoff="airline-background"]'); assert.equal(await p.js(colour('.cm-backdrop')), its);
  assert.equal((await p.doc((d) => d.canvas.backgroundFrom)).canvas.background, '#ffffff', 'the colour with no flight is kept');
  // the pieces, each with words of its own at once
  for (const name of ['What to do now', 'Steps of the flight', 'Your aircraft', 'Later at this gate']) await add(name);
  for (const sel of ['.fx-todo', '.fx-steps', '.fx-craft', '.fx-later']) assert.ok(await p.js(`(document.querySelector('#studioCanvas ${sel}')||{innerText:''}).innerText.length`) > 8, sel);
  // the later list is the list of the gate with one choice made, and back
  await p.click('[data-choice="later"]', 'All of the gate'); await p.until('the whole list', `!!document.querySelector('#studioCanvas .fx-table')`);
  await p.click('[data-choice="later"]', 'Only the later ones'); await p.until('the later ones', `!!document.querySelector('#studioCanvas .fx-later')`);
  // a card: it fills its box, and a size takes it back
  await add('Boarding time'); await p.click('[data-choice="size"]', 'Fill its box'); await p.click('[data-choice="surface"]', 'The airline’s colour');
  assert.deepEqual((({ fitBox, surface }) => [fitBox, surface])(of(await p.doc((d) => of(d, 'boarding').props.surface === 'airline'), 'boarding').props), [true, 'airline']);
  assert.equal(await p.js(`!!document.querySelector('#studioCanvas .mod-surface-own .fx-piece.is-card')`), true);
  await p.click('[data-choice="size"]', 'Small'); assert.equal(of(await p.doc((d) => !of(d, 'boarding').props.fitBox), 'boarding').props.fitBox, undefined);
  await p.click('[data-choice="size"]', 'Fill its box'); await p.click('[data-choice="surface"]', 'Nothing'); assert.equal(await p.js(`!!document.querySelector('#studioCanvas .mod-surface-own')`), false);
  // on the TV of a gate
  await p.saved(); await p.click('#easyPutOn'); await p.title('Which TV?'); await p.click('[data-tv-code]', 'Gate 4'); await p.click('#easyDialog .easy-go', 'Put it on Gate 4'); await p.title('Done');
  await p.click('#easyDialog .easy-foot button'); await p.closed();
  const wall = await s.tv('GATE44');
  await wall.until('the TV has it', `location.pathname==='/studio/player.html'&&!!document.querySelector('#playerFrame .fx-todo')`, 40000);
  assert.equal(await wall.js(`!!document.querySelector('#playerFrame .fx-step')`), true); assert.notEqual(await wall.js(`getComputedStyle(document.querySelector('#playerFrame .cm-backdrop')).backgroundColor`), 'rgb(255, 255, 255)');
});
