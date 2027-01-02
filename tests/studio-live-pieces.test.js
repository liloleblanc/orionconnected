// ═══════════════════════════════════════════════════════════════════════════
// A SCREEN BUILT FROM PIECES (v24307): one fact of the flight of the screen
// each, and looks that follow that flight.
//
//   the copies   js/studio-flight.js holds the rules of the gate boards for
//                one flight. Each function is the one of fids-core.js, word
//                for word, and each table says the same: a gate board and a
//                Studio screen beside it say Boarding at the same minute.
//   the pieces   each fact, in English, French and Arabic; a fact that is not
//                known draws nothing on a TV; all of them of ONE flight.
//   the rules    one moment at a time; which look wins when two are true.
//   the server   the same lists as the page; a value it does not know refused.
//   the editor   what an empty screen is for, the list "Add", the moments.
//   the TV       a gate has its own gate, a belt its own belt.
//
// Nothing leaves this process.
// ═══════════════════════════════════════════════════════════════════════════
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { tokenize } = require('./i18n/tok.js');

const ROOT = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const CORE = read('fids-current/js/fids-core.js');
const FLIGHT = read('fids-current/js/studio-flight.js');
const STUDIO = read('fids-current/js/studio.js');
const PLAYER = read('fids-current/js/studio-player.js');
const WORKER = read('workers/fids-proxy.js');
const Strings = require('../fids-current/js/board-strings.js');
// the pages load the shared names before the Studio: the names of the airlines
// and the cities, and the art of the rows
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

test('the rules of the gate boards are copied word for word, and their tables say the same', () => {
  const tokens = (code) => tokenize(code).toks.map((t) => t.t + ':' + t.v).join(' ');
  const copies = ['getAircraftCategory', 'getBoardingLeadMins', '_porterSeriesEquipment', '_gateBoardsByClock', '_feedSaysGateWords', '_gateCloseCarrier', 'adbTs', '_gateRawStatus', '_gateRawAirborne',
    '_gatePushLeft', '_gateOutboundAtGate', '_gateDepLeft', '_gateDelayHasTime', '_gateDepDisplayState', '_gateBoardingFloorTs', '_gateBoardingTimes', '_schedBoardingOn', '_gateClosedOnTime', '_gateFinalCallTs', '_gateSignPhase',
    '_gateIsProp', '_gateMinTurnMs', 'fidsInboundHasArrived', '_gateInbLateNotice', 'aircraftCodeToIata', 'fidsAdbStatusKey', '_yqmCacheAircraftMerge',
    // (v24308: and those of a flight that moved to another gate)
    'getGateHistory', 'setGateHistory', '_gateLegacyRecord', '_gateServedSkew', 'fidsServedGateMove', '_gateSameSet', '_gateServedRecord', '_gateRecordKept', 'trackGateChanges', '_gcGate', '_gateRowKey', '_gateOverrideWord', '_gateBoardingBeganHere', '_gateFlightLive', '_gateCsPick', '_gateMovedAway',
    // (v24310: the closing time, where the flight lands, the time of the aeroplane that comes)
    '_gateCloseBandInfo', '_gateFarArrival', '_gateInboundShownTs'];
  for (const name of copies) assert.equal(tokens(lift(FLIGHT, name)), tokens(lift(CORE, name)), name + ' is the one of the boards');
  // nothing else in the file passes for a copy
  const own = ['_gateCloseRouteOk', 'zoneOf', 'typeEntry', 'typeOf', 'typeToAsk', 'typeSaid', 'boardingKnown', 'lastIn', 'seenOf', 'finalOn', 'momentOf', '_pageAirport', 'watchGates', 'movedFrom', 'stepsOf'];
  assert.deepEqual([...FLIGHT.matchAll(/\n  (?:async )?function (\w+)\(/g)].map((m) => m[1]).sort(), copies.concat(own).sort());
  assert.deepEqual(plain(Flight.AIRCRAFT_CATEGORY), table(CORE, 'AIRCRAFT_CATEGORY'));
  const feed = table(CORE, 'FEED_SAYS_GATE_WORDS'), clock = table(CORE, 'GATE_BOARDS_BY_CLOCK');
  assert.deepEqual(Object.keys(Flight.FEED_SAYS_GATE_WORDS).sort(), Object.keys(feed).sort());
  assert.deepEqual(Object.keys(Flight.GATE_BOARDS_BY_CLOCK).sort(), Object.keys(clock).sort());
  assert.deepEqual(plain(Flight.GATE_CLOSE_ALIAS), table(CORE, '_GATE_CLOSE_ALIAS'));
  assert.equal(Flight.GATE_FINAL_DEFAULT_MIN, table(CORE, 'GATE_FINAL_DEFAULT_MIN'));
  // (v24308: how long a gate change is kept, and how it is counted)
  for (const name of ['_GATE_MOVE_V', 'BOARDING_HOLD_MIN', 'GATE_GRACE_MIN', 'DELAY_HOLD_MIN', 'DEPART_TRAIL_HRS', 'GATE_LATER_MAX']) assert.equal(table(FLIGHT, name), table(CORE, name), name);
  assert.deepEqual(table(FLIGHT, '_WEBHOOK_PUSH_ENABLED'), table(CORE, '_WEBHOOK_PUSH_ENABLED'));
  // (of the closing times, what the final call reads)
  const close = table(CORE, 'GATE_CLOSE_POLICY'), short = (all) => Object.fromEntries(Object.entries(all).map(([code, p]) => [code, [p.min, p.kind, p.route || '']]));
  assert.deepEqual(short(Flight.GATE_CLOSE_POLICY), short(close));
  for (const [code, p] of Object.entries(close)) if (p.route) assert.equal(p.kind, 'gateBeAt', code + ': a rule with a route is no closing time, so its route is never asked');
  assert.deepEqual(plain(Flight.GATE_CLOSE_WORDS), table(CORE, 'GATE_CLOSE_WORDS'));
  // the time zones are those of the server, which are those of the boards
  assert.deepEqual(plain(Flight.AIRPORT_ZONES), table(WORKER, 'STUDIO_AIRPORT_TZ'));
});

test('the words of the boarding time and of the countdown are those of the gate boards, in the nine languages', () => {
  const words = (key) => plain(vm.runInNewContext('({' + new RegExp('\\n\\s*' + key + ':\\s*\\{[^}]*\\}').exec(CORE)[0] + '})')[key]);
  // (the word above a boarding time, and not the status of the same name)
  assert.deepEqual(NINE.map((lang) => Strings.bs('pieceBoarding', lang)), NINE.map((lang) => plain(table(CORE, '_GATE_LBL')).boarding[lang]));
  assert.notEqual(Strings.bs('pieceBoarding', 'es'), Strings.bs('stBoarding', 'es'));
  for (const [mine, board] of [['pieceBoardsIn', 'boardsIn'], ['pieceMin', 'minShort']]) {
    assert.deepEqual(NINE.map((lang) => Strings.bs(mine, lang)), NINE.map((lang) => words(board)[lang]), mine);
  }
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
  return { number: o.number, status: o.status, airline: { iata: o.iata, name: o.name }, arrival: { baggageBelt: o.belt, airline: { iata: o.iata, name: o.name }, scheduledTime: { utc: new Date(at).toISOString().slice(0, 16).replace('T', ' ') + 'Z', local: local(at, o.zone) }, revisedTime: o.late ? { local: local(at + o.late * MIN, o.zone) } : undefined }, departure: { airport: { name: o.city, iata: o.code } } };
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
const piece = (shows, props) => ({ id: 'p', type: 'flight-piece', enabled: true, order: 1, props: Object.assign({ shows }, props), layout: { x: 5, y: 5, w: 40, h: 20 } });
const html = (shows, context, props) => Render.moduleContent(piece(shows, props), context);
const says = (markup) => markup.replace(/<svg[\s\S]*?<\/svg>/g, ' ').replace(/<s>[^<]*<\/s>/g, ' ').replace(/<[^>]*>/g, ' ').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
const lang = (code) => ({ language: code, languages: [code], direction: code === 'ar' ? 'rtl' : 'ltr' });

test('each fact of a departure, in English, French and Arabic', () => {
  const flight = depart({ inMinutes: 85, late: 0 });
  for (const code of ['en', 'fr', 'ar']) {
    const c = tv('gids', [flight], Object.assign({ gate: '4', destinationWeather: { temperature: 21, unit: 'C', code: 0 }, destinationWeatherOf: 'YYZ' }, lang(code)));
    const word = (key) => Strings.bs(key, code), time = (ms, zone) => Strings.time(ms, code, zone);
    assert.match(html('logo', c), /<img src="[^"]*airline-tiles\/ACA[^"]*" alt="AIR CANADA"/, code + ': the art of the rows');
    assert.match(says(html('airline', c)), /^air canada$/i);
    assert.match(says(html('flight', c)), /^AC ?8821$/);
    assert.match(says(html('city', c)), /^Toronto/);
    assert.equal(says(html('gate', c)).toUpperCase(), (word('gateWord') + ' 4').toUpperCase());
    assert.equal(says(html('status', c)), word('stExpected'), 'the status in ' + code);
    assert.ok(says(html('time', c)).toUpperCase().startsWith(word('appDepTime').toUpperCase()), says(html('time', c)));
    assert.ok(says(html('time', c)).includes(time(NOON + 85 * MIN, 'America/Moncton')), says(html('time', c)));
    // an E75 boards 25 minutes before
    assert.equal(says(html('boarding', c, { showLabel: false })), time(NOON + 60 * MIN, 'America/Moncton'));
    assert.equal(says(html('countdown', c)), word('pieceBoardsIn') + ' 60 ' + word('pieceMin'));
    assert.ok(says(html('weather', c)).includes('21°C') && says(html('weather', c)).includes('TORONTO'), says(html('weather', c)));
    assert.equal(says(html('localtime', c)), 'TORONTO ' + time(NOON, 'America/Toronto'));
    // a belt is of an arrival
    assert.equal(html('belt', c), '');
    if (code === 'ar') { assert.match(html('city', c), /dir="rtl"/); assert.match(html('city', c), /text-align:right/); assert.match(html('flight', c), /<bdi>/, 'a flight number is read left to right in it'); }
  }
});

test('each fact of an arrival, on the screen of its belt and on a flight list', () => {
  for (const code of ['en', 'fr', 'ar']) {
    const c = tv('bids', [arrive({ status: 'Landed' })], Object.assign({ belt: '2' }, lang(code)));
    const word = (key) => Strings.bs(key, code);
    assert.equal(says(html('belt', c)).toUpperCase(), (word('colBelt') + ' 2').toUpperCase());
    assert.equal(says(html('status', c)), word('stLanded'));
    assert.match(says(html('city', c)), /^Toronto/);
    assert.ok(says(html('time', c)).toUpperCase().startsWith(word('appArrTime').toUpperCase()));
    for (const shows of ['gate', 'boarding', 'countdown', 'weather', 'localtime']) assert.equal(html(shows, c), '', shows + ' is of a departure');
  }
  // a flight list: the next departure, or the next arrival where the piece says so
  const c = tv('fids', [depart()]);
  c.rows.arrivals = rowsOf([arrive({ number: 'WS 311', iata: 'WS', city: 'Calgary', code: 'YYC' })], 'arrivals');
  assert.match(says(html('flight', c)), /8821/);
  assert.match(says(html('flight', c, { direction: 'arrivals' })), /311/);
  assert.match(says(html('belt', c, { direction: 'arrivals' })), /2$/);
  assert.equal(html('belt', c), '', 'a departure has no belt');
  // a check-in screen lists the flights of its airline: no piece of one flight there
  assert.equal(html('flight', Object.assign({}, c, { family: 'checkin' })), '');
});

test('a fact that is not known draws nothing on a TV; the editor alone writes which piece stands there', () => {
  // no flight at all: nothing but the number of the gate itself, and that the
  // next flight is awaited (v24310, What to do now)
  const empty = tv('gids', [], { gate: '4' });
  for (const shows of Schema.FLIGHT_FACTS) {
    if (shows === 'gate') assert.match(says(html(shows, empty)), /4$/); else if (shows === 'todo') assert.equal(says(html(shows, empty)), Strings.bs('appAwaitNext', 'en')); else assert.equal(html(shows, empty), '', shows);
  }
  // no ground either: a glass panel with nothing on it says nothing
  assert.doesNotMatch(Render.moduleHTML(piece('flight', { surface: 'glass' }), empty), /surface/);
  // an airline, a city or a time zone nobody knows is no code on the wall
  const odd = tv('gids', [depart({ number: 'Q9 100', iata: 'Q9', name: '', city: 'QZZ', code: 'QZZ', gate: '' })]);
  for (const shows of ['airline', 'city', 'gate', 'localtime', 'weather', 'logo']) assert.doesNotMatch(says(html(shows, odd)), /Q9|QZZ/, shows);
  assert.equal(html('city', odd), ''); assert.equal(html('localtime', odd), ''); assert.equal(html('gate', odd), '');
  // the weather read for another place is not the weather there
  const c = tv('gids', [depart()], { destinationWeather: { temperature: 21, unit: 'C', code: 0 }, destinationWeatherOf: 'YUL' });
  assert.equal(html('weather', c), '');
  // an unknown piece, from a page to come
  assert.equal(html('seat-map', c), '');
  // the editor
  const names = { flight: 'Flight number' };
  assert.match(html('flight', Object.assign({}, empty, { editing: true, pieceNames: names })), /Flight number/);
  assert.equal(html('flight', Object.assign({}, empty, { editing: true })), '');
  assert.equal(html('flight', Object.assign({}, empty, { pieceNames: names })), '', 'never on a TV');
});

test('every piece of a screen, its words with a live value and its ready parts speak of one flight', () => {
  const flights = [depart({ number: 'AC 8821', city: 'Toronto', code: 'YYZ', inMinutes: 40 }), depart({ number: 'WS 3355', iata: 'WS', name: 'WestJet', city: 'Calgary', code: 'YYC', inMinutes: 45, status: 'Boarding' })];
  const c = tv('gids', flights, { gate: '4' });
  assert.match(says(html('flight', c)), /8821/); assert.match(says(html('city', c)), /Toronto/); assert.match(html('logo', c), /AIR CANADA/);
  assert.doesNotMatch(says(html('status', c)), /Boarding/, 'the status of the first, not of the one that boards');
  assert.match(Render.moduleContent({ id: 't', type: 'text', props: { text: { en: '{flight.flight} {flight.city}' } } }, c), /8821.*Toronto/);
  assert.match(Render.moduleContent({ id: 'g', type: 'gate-flight', props: {} }, c), /8821/);
  // each row carries its facts out of sight: five words, as every reader has them
  const row = c.rows.departures[0];
  assert.deepEqual([row.length, Object.keys(row), JSON.stringify(row).includes('facts')], [5, ['0', '1', '2', '3', '4'], false]);
  assert.equal(row.facts.code, 'YYZ');
});

test('the status follows the flight: its colour is not a choice, a late flight shows its new time beside the old one', () => {
  const tint = (status) => (/status-[a-z]+/.exec(html('status', tv('gids', [depart({ status })]), { color: '#ff00ff' })) || [''])[0];
  assert.deepEqual(['Cancelled', 'Diverted', 'Delayed', 'GateClosed', 'Boarding', 'Expected'].map(tint), ['status-bad', 'status-bad', 'status-warn', 'status-warn', 'status-good', 'status-plain']);
  const late = html('time', tv('gids', [depart({ inMinutes: 60, late: 45, status: 'Delayed' })]));
  assert.ok(late.includes('<s>' + Strings.time(NOON + 60 * MIN, 'en', 'America/Moncton') + '</s>'), late);
  assert.ok(says(late).includes(Strings.time(NOON + 105 * MIN, 'en', 'America/Moncton')), late);
  assert.doesNotMatch(html('time', tv('gids', [depart()])), /<s>/);
});

test('on a pale screen a piece is in dark letters until staff pick a colour, and a status has its darker colours', () => {
  const drawn = (background, props, more) => { const doc = put(empty('gids'), { type: 'flight-piece', props: Object.assign({ shows: 'status' }, props) }); Object.assign(doc.canvas, { background }, more); return Render.canvasHTML(doc, tv('gids', [depart()])); };
  assert.match(drawn('#ffffff'), /is-on-pale[^>]*color:#0b2545/); assert.doesNotMatch(drawn('#0b2545'), /is-on-pale/); assert.match(drawn('#0b2545'), /color:#ffffff/);
  assert.doesNotMatch(drawn('#ffffff', { surface: 'solid' }), /is-on-pale/); assert.doesNotMatch(drawn('#ffffff', {}, { backgroundImage: '/logos/a.png' }), /is-on-pale/);
  assert.match(drawn('#ffffff', { shows: 'flight', color: '#d64545' }), /color:#d64545/);
  const css = read('fids-current/css/studio-modules.css');
  for (const tint of ['good', 'warn', 'bad']) assert.match(css, new RegExp('\\.fx-piece\\.is-on-pale \\.status-' + tint));
});

test('what staff choose on a piece: its title, size, thickness, colour, where it lines up; it always fits its box', () => {
  const c = tv('gids', [depart()], { gate: '4' });
  assert.match(says(html('gate', c)), /^gate 4$/i); assert.equal(says(html('gate', c, { showLabel: false })), '4');
  assert.match(says(html('flight', c)), /^AC ?8821$/); assert.match(says(html('flight', c, { showLabel: true })), /^flight /i);
  const styled = html('flight', c, { size: 7.5, weight: 900, color: '#ffcc00', align: 'center' });
  for (const want of [/font-size:7\.5cqw/, /font-weight:900/, /color:#ffcc00/, /text-align:center/]) assert.match(styled, want);
  for (const shows of ['airline', 'flight', 'city', 'gate', 'status', 'time', 'boarding', 'countdown']) assert.match(html(shows, c), /data-fit(?: |=|>)/, shows + ' is made smaller, never cut');
  assert.doesNotMatch(read('fids-current/css/studio-modules.css').match(/\.fx-piece[^}]*\}/g).join(''), /ellipsis|letter-spacing/);
});

test('a boarding time says what it is, in the language on screen, and its title goes when the time goes', async () => {
  const at = (code, given, props) => html('boarding', tv('gids', [depart(given)], lang(code)), props);
  assert.match(says(at('en')), /^BOARDING \d/); assert.match(says(at('fr')), /^EMBARQUEMENT \d/); assert.match(says(at('es')), /^EMBARQUE \d/);
  // no time to print: no title over an empty place
  assert.equal(at('en', { status: 'Delayed' }), ''); assert.equal(at('en', { status: 'Departed' }), '');
  // staff take it off like the title of any other piece, and the server keeps that
  assert.doesNotMatch(at('en', {}, { showLabel: false }), /fx-piece-label/);
  const doc = put(empty('gids', 'titled'), { type: 'flight-piece', props: { shows: 'boarding', showLabel: false } });
  assert.equal((await (await world()).live(doc)).modules[0].props.showLabel, false);
});

// ═══ THE MOMENT OF THE FLIGHT ═════════════════════════════════════════════

test('boarding time and countdown are those of the gate boards, to the minute, for every aircraft', () => {
  // the lead of the boards, run from fids-core.js itself
  const board = {};
  vm.runInNewContext('const AIRCRAFT_CATEGORY = ' + JSON.stringify(table(CORE, 'AIRCRAFT_CATEGORY')) + ';' + lift(CORE, 'getAircraftCategory') + lift(CORE, 'getBoardingLeadMins') + 'out.lead = getBoardingLeadMins;', { out: board });
  const halifax = Object.assign({}, AIR, { iata: 'YHZ', timezone: 'America/Halifax' });
  for (const type of ['', 'E75', 'DH4', 'CR9', '320', '223', '738', '7M8', '321', '789', '77W', '333', 'Boeing 737-800']) {
    const flight = depart({ type, inMinutes: 120, zone: 'America/Halifax' }), lead = board.lead(type);
    const boards = NOON + (120 - lead) * MIN;
    const at = (ms) => { const c = tv('gids', [flight], { airport: halifax, flightNowMs: ms }); return { name: Render.gateMoment(c), count: says(html('countdown', c, { showLabel: false })), time: says(html('boarding', c, { showLabel: false })), status: says(html('status', c)) }; };
    assert.equal(at(NOON).time, Strings.time(boards, 'en', 'America/Halifax'), type + ' boards ' + lead + ' minutes before');
    assert.equal(at(boards - 10 * MIN - 1000).name, 'waiting', type);
    assert.deepEqual([at(boards - 10 * MIN).name, at(boards - 10 * MIN).count], ['countdown', '10 min'], type + ': the last ten minutes, as the gate boards');
    assert.equal(at(boards - 1000).count, '1 min', type);
    const on = at(boards);
    assert.deepEqual([on.name, on.count, on.status], ['boarding', '', Strings.bs('stBoarding', 'en')], type + ': boarding, and nothing to count');
  }
});

test('the countdown says nothing when there is nothing to count', () => {
  const count = (given, more) => html('countdown', tv('gids', [depart(given)], more));
  assert.notEqual(count({ inMinutes: 60 }), '');
  for (const status of ['Boarding', 'Final call', 'GateClosed', 'Departed', 'Cancelled', 'Diverted', 'Delayed']) assert.equal(count({ inMinutes: 60, status }), '', status);
  assert.notEqual(count({ inMinutes: 40, late: 45, status: 'Delayed' }), '', 'late, with a new time');
  assert.equal(count({ inMinutes: 200 }), '', 'more than 99 minutes');
  // at an airport that says Boarding itself, a type nobody named yet is asked for first (THE AIRCRAFT NO LIST NAMES, below)
  assert.equal(count({ inMinutes: 60, type: '' }), ''); assert.equal(html('boarding', tv('gids', [depart({ type: '' })])), '');
  assert.notEqual(html('boarding', tv('gids', [depart({ type: '' })], { airport: Object.assign({}, AIR, { iata: 'YHZ' }) })), '');
  // while the aeroplane for it comes in too late to board then, the gate boards count nothing: nor does this, and the time it boards stays
  const late = tv('gids', [depart({ inMinutes: 45 })]), row = late.rows.departures[0];
  const inbound = (given) => { const f = Data.normalizeOperationalFlight(arrive(Object.assign({ inMinutes: -25 }, given)), 'arrivals'); f._facts.gate = '4'; return Object.assign({}, late, { rows: { arrivals: [], departures: [Data.withFacts(row.slice(), Data.normalizeOperationalFlight(depart({ inMinutes: 45 }), 'departures'), [f])] } }); };
  const soon = inbound({}), behind = inbound({ late: 60, status: 'Delayed' });
  assert.deepEqual([Flight.momentOf(soon.rows.departures[0].facts.board, { now: NOON, iata: 'YQM', arrivals: soon.rows.departures[0].facts.arrivals }).late, says(html('countdown', soon)) !== ''], [false, true]);
  assert.deepEqual([Flight.momentOf(behind.rows.departures[0].facts.board, { now: NOON, iata: 'YQM', arrivals: behind.rows.departures[0].facts.arrivals }).late, html('countdown', behind)], [true, '']);
  assert.notEqual(html('boarding', behind), '');
  // the TV draws it again at its minute, with no new list of flights
  const turn = (ms) => Render.turnOf(piece('countdown'), tv('gids', [depart()], { flightNowMs: ms }));
  assert.equal(turn(NOON), turn(NOON + 30000)); assert.notEqual(turn(NOON), turn(NOON + MIN));
  assert.match(PLAYER, /turnsAt\(sceneDrawn, rows, Date\.now\(\)\) !== turnsDrawn/);
});

test('each rule of the flight comes on in its moment and in no other; the rules of all the flights work as before', () => {
  const look = (condition) => ({ family: '', scenes: [{ id: 'default', rule: { kind: 'none' } }, { id: 'it', priority: 20, rule: { kind: 'data', condition }, overrides: {} }] });
  const on = (family, condition, context) => Render.evaluateStateRules(Object.assign(look(condition), { family }), context) === 'it';
  const gate = {
    'gate-none': tv('gids', []),
    'gate-waiting': tv('gids', [depart({ inMinutes: 80 })]),
    'gate-countdown': tv('gids', [depart({ inMinutes: 32 })]),
    'gate-boarding': tv('gids', [depart({ inMinutes: 22, status: 'Boarding' })]),
    'gate-final': tv('gids', [depart({ inMinutes: 12, status: 'Final call' })]),
    'gate-closed': tv('gids', [depart({ inMinutes: 8, status: 'GateClosed' })]),
    'gate-delayed': tv('gids', [depart({ inMinutes: 30, status: 'Delayed' })]),
    'gate-cancelled': tv('gids', [depart({ status: 'Cancelled' })])
  };
  // (v24310: the one of the flights after it, and the one of a flight with no
  // boarding time, go beside a moment: studio-templates.test.js)
  const beside = ['gate-last', 'gate-no-boarding'], all = Schema.SCENE_RULE_CONDITIONS.filter((c) => c.family === 'gids').map((c) => c.id), wanted = all.filter((id) => !beside.includes(id));
  assert.deepEqual(Object.keys(gate).concat(beside), all, 'every rule of a gate is tried');
  for (const [moment, context] of Object.entries(gate)) {
    assert.deepEqual(wanted.filter((condition) => on('gids', condition, context)), [moment]);
    for (const condition of wanted) assert.equal(on('fids', condition, Object.assign({}, context, { family: 'fids' })), false, 'on a flight list it is of no flight');
  }
  assert.ok(on('gids', 'gate-delayed', tv('gids', [depart({ inMinutes: 40, late: 60, status: 'Delayed' })])), 'late with a new time, before its last minutes');
  // a flight that has left or was sent elsewhere is in none of them
  for (const status of ['Departed', 'Diverted']) assert.deepEqual(wanted.filter((condition) => on('gids', condition, tv('gids', [depart({ status, inMinutes: -5 })]))), [], status);
  // no list yet, or no answer, is not "no flight"
  assert.equal(on('gids', 'gate-none', tv('gids', [], { rowsPending: true })), false); assert.equal(on('gids', 'gate-none', tv('gids', [], { feedDown: true })), false);
  // nor is a list that could not be read, though the other one came in
  const read = (departures, arrivals) => ({ listsRead: { departures, arrivals } });
  assert.deepEqual([read(false, true), read(true, false)].map((lists) => on('gids', 'gate-none', tv('gids', [], lists))), [false, true]);
  assert.deepEqual([read(true, false), read(false, true)].map((lists) => on('bids', 'belt-none', tv('bids', [], lists))), [false, true]);
  assert.equal(on('gids', 'no-flights', tv('gids', [], read(false, true))), true, 'the rule of before reads the list as it did');
  // a belt
  const here = tv('bids', [arrive({ status: 'Landed' })]), coming = tv('bids', [arrive()]), none = tv('bids', []);
  assert.deepEqual([here, coming, none].map((c) => [on('bids', 'belt-bags', c), on('bids', 'belt-none', c)]), [[true, false], [false, false], [false, true]]);
  assert.equal(on('bids', 'belt-none', tv('bids', [], { rowsPending: true })), false);
  // the five of before
  for (const [condition, context, other] of [['any-boarding', gate['gate-boarding'], gate['gate-waiting']], ['any-delayed', gate['gate-delayed'], gate['gate-waiting']], ['any-cancelled', gate['gate-cancelled'], gate['gate-waiting']], ['no-flights', gate['gate-none'], gate['gate-waiting']]]) {
    assert.deepEqual([on('gids', condition, context), on('gids', condition, other)], [true, false], condition);
  }
});

test('a flight never goes back: after the final call of the clock comes the word of the airport, or nothing', () => {
  // an airport that never says that a flight left; from an hour before to nine minutes after
  for (const iata of ['YHZ', 'YQM']) {
    const airport = Object.assign({}, AIR, { iata }), seen = [];
    for (let minute = -60; minute < 10; minute += 1) {
      const c = tv('gids', [depart({ inMinutes: 0 })], { airport, flightNowMs: NOON + minute * MIN });
      const now = [says(html('status', c)), Render.gateMoment(c)].join('/');
      if (seen[seen.length - 1] !== now) seen.push(now);
    }
    assert.deepEqual(seen, ['Expected/waiting', 'Expected/countdown', 'Boarding/boarding', 'Final Call/final', iata === 'YQM' ? 'Gate Closed/closed' : '/'].map((s) => s.replace('Final Call', Strings.bs('stFinalCall', 'en')).replace('Gate Closed', Strings.bs('stGateClosed', 'en'))), iata);
  }
  // the word of the airport stands, whatever the time
  const word = (status, iata, given) => { const c = tv('gids', [depart(Object.assign({ inMinutes: -4, status }, given))], { airport: Object.assign({}, AIR, { iata: iata || 'YQM' }) }); return [says(html('status', c)), Render.gateMoment(c)]; };
  assert.deepEqual(word('Boarding')[0], Strings.bs('stBoarding', 'en')); assert.deepEqual(word('GateClosed'), [Strings.bs('stGateClosed', 'en'), 'closed']); assert.deepEqual(word('Departed'), [Strings.bs('stDeparted', 'en'), '']);
  // where no sign of the clock was up, Delayed is still the last word there is, and a flight past its time waits no more
  assert.deepEqual(word('Delayed', 'MSP', { inMinutes: -34, late: 30 }), [Strings.bs('stDelayed', 'en'), 'delayed']);
  assert.deepEqual(word('Expected', 'MSP'), [Strings.bs('stExpected', 'en'), '']);
});

test('two rules true at once: the look lower in the list wins, whatever the kind of rule', () => {
  const doc = Schema.newDocument({ airport: AIR, family: 'gids', fromEmpty: true, name: 'G', id: 'g-one' });
  doc.scenes.push({ id: 'boards', label: 'Boarding', priority: 20, rule: { kind: 'data', condition: 'gate-boarding' }, overrides: {} }, { id: 'day', label: 'Day', priority: 30, rule: { kind: 'time', from: '06:00', to: '22:00' }, overrides: {} });
  const context = Object.assign(tv('gids', [depart({ inMinutes: 22, status: 'Boarding' })]), { clock: { minutes: 600 } });
  assert.equal(Render.evaluateStateRules(doc, context), 'day');
  doc.scenes[1].priority = 40;
  assert.equal(Render.evaluateStateRules(doc, context), 'boards');
});

// ═══ THE DESIGN AND THE SERVER ════════════════════════════════════════════

test('the server and the page have the same lists', () => {
  assert.deepEqual(table(WORKER, 'STUDIO_SCENE_CONDITIONS'), Schema.SCENE_RULE_CONDITIONS.map((c) => c.id));
  assert.deepEqual(table(WORKER, 'STUDIO_OPEN_TYPES'), plain(Schema.OPEN_PARTS));
  const rules = table(WORKER, 'STUDIO_PROP_RULES');
  assert.deepEqual(rules.shows.one, [...Schema.FLIGHT_FACTS]);
  assert.deepEqual(rules.showLabel, { yes: true });
  // a part is of its kind of screen or open to it, never both
  for (const [family, parts] of Object.entries(Schema.OPEN_PARTS)) for (const type of parts) assert.ok(!Schema.MODULE_REGISTRY[family].some((m) => m.type === type), family + ' ' + type);
  // every fact is offered for a departure or for an arrival
  assert.deepEqual(Schema.FLIGHT_FACTS.filter((fact) => !Schema.flightFacts('departures', 'gids').includes(fact) && !Schema.flightFacts('arrivals').includes(fact)), []);
  // (v24310: and what only a gate shows is offered on no other kind)
  assert.deepEqual(table(WORKER, 'STUDIO_GATE_FACTS'), [...Schema.GATE_FACTS]);
  for (const family of ['fids', 'bids', undefined]) for (const side of ['departures', 'arrivals']) assert.ok(!Schema.flightFacts(side, family).some((fact) => Schema.GATE_FACTS.includes(fact)), family + ' ' + side);
});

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

test('an empty screen of each kind is saved, published and read back as it is, with every piece on it', async () => {
  const w = await world();
  for (const family of ['fids', 'gids', 'bids', 'checkin']) {
    const doc = family === 'checkin' ? Schema.newDocument({ airport: AIR, family, blank: true, name: 'New', id: 'new-checkin' }) : empty(family);
    assert.deepEqual([doc.modules.length, doc.family, doc.base], [0, family, undefined]);
    assert.deepEqual(plain(Schema.normalizeDocument(plain(doc))).modules, [], family + ' stays empty when it is opened again');
    if (family === 'checkin') { put(doc, { type: 'airline-brand', props: { airline: 'AC' } }); }
    else {
      for (const fact of Schema.flightFacts(Schema.flightSide(family), family)) put(doc, { type: 'flight-piece', props: { shows: fact, showLabel: true, size: 4.5, weight: 900, color: '#ffffff', align: 'center', surface: 'glass' } });
      for (const type of Schema.OPEN_PARTS[family]) if (type !== 'flight-piece') put(doc, { type, props: type === 'advertisement' ? { images: ['/logos/a.png'] } : {} });
    }
    doc.scenes = doc.scenes.concat(Schema.SCENE_RULE_CONDITIONS.filter((c) => c.family === family).map((c, i) => ({ id: 'scene_' + i, label: 'Look ' + i, priority: 20 + i, rule: { kind: 'data', condition: c.id }, overrides: {} })));
    const back = await w.live(doc), open = plain(Schema.normalizeDocument(back));
    assert.deepEqual(open.modules, plain(Schema.normalizeDocument(plain(doc))).modules, family);
    assert.deepEqual(open.scenes.map((s) => s.rule), plain(Schema.normalizeDocument(plain(doc))).scenes.map((s) => s.rule), family);
    assert.equal(open.brand.fontFamily, doc.brand.fontFamily);
  }
});

test('the server refuses what it does not know, and says why in plain words', async () => {
  const w = await world();
  const bad = async (family, module, want) => { const answer = await w.save(Object.assign(empty(family, 'bad-one'), { modules: [module] })); assert.equal(answer.status, 400, JSON.stringify(answer.json)); assert.match(answer.json.error, want); };
  const at = { layout: { x: 1, y: 1, w: 20, h: 20 }, enabled: true, order: 1 };
  await bad('gids', Object.assign({ id: 'piece-1', type: 'flight-piece', props: { shows: 'seat-map' } }, at), /seat-map is not a piece of the flight the Studio has/);
  await bad('gids', Object.assign({ id: 'piece-1', type: 'flight-piece', props: { shows: 'gate', showLabel: 'yes' } }, at), /showLabel must be true or false/);
  await bad('checkin', Object.assign({ id: 'piece-1', type: 'flight-piece', props: { shows: 'gate' } }, at), /kind the Studio does not have: flight-piece/);
  await bad('gids', Object.assign({ id: 'piece-1', type: 'claim-table', props: {} }, at), /kind the Studio does not have: claim-table/);
  const doc = empty('gids', 'bad-two');
  doc.scenes.push({ id: 'x-look', label: 'X', priority: 20, rule: { kind: 'data', condition: 'gate-party' }, overrides: {} });
  const odd = await w.save(doc); assert.equal(odd.status, 400, 'a rule nobody has'); assert.match(odd.json.error, /The look "X" waits for something the Studio does not have/);
});

test('a design of before opens and is kept as it was, and its rules are its own', () => {
  for (const family of Object.keys(Schema.DISPLAY_FAMILIES)) {
    const old = plain(Schema.newDocument({ airport: AIR, family, name: 'Old', id: 'old-' + family }));
    old.brand.fontFamily = 'SF Pro';
    old.modules.push({ id: 'words', type: 'text', enabled: true, order: 40, props: { text: { en: 'Hello' }, size: 3 }, layout: { x: 5, y: 5, w: 40, h: 12 } });
    old.scenes.push({ id: 'late', label: 'Late', priority: 20, rule: { kind: 'data', condition: 'any-delayed' }, overrides: {} });
    const once = plain(Schema.normalizeDocument(plain(old))), twice = plain(Schema.normalizeDocument(plain(once)));
    assert.deepEqual(once.modules, old.modules, family); assert.deepEqual(once.brand, old.brand);
    // (opening stamps the time, which can be a millisecond later)
    assert.deepEqual(Object.assign(twice, { updatedAt: '' }), Object.assign({}, once, { updatedAt: '' }));
    assert.doesNotMatch(JSON.stringify(once), /shows|showLabel|Airport"/, 'nothing new is written on it');
  }
  // the letters of the airport are for a screen that says so in its brand
  const list = (font) => { const doc = put(empty('fids'), { type: 'flight-table' }); doc.brand.fontFamily = font; return Render.canvasHTML(doc, tv('fids', [depart()])); };
  assert.match(list(Schema.AIRPORT_LETTERS), /data-module-type="flight-table" style="[^"]*font-family/);
  assert.doesNotMatch(list('SF Pro'), /data-module-type="flight-table" style="[^"]*font-family/);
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

test('an empty screen is asked what it is for, and each answer makes a blank screen of that kind', () => {
  const asked = [];
  const box = studio(['askPurpose', 'startDocument', 'makeNew'], { documentModel: empty('fids'), easyWindow: (title, body, buttons) => asked.push([title, body, buttons.map((b) => b[0])]), easyClose() {}, $$: () => [] });
  box.askPurpose();
  const [title, body] = asked[0];
  assert.equal(title, 'What is it for?');
  assert.deepEqual([...body.matchAll(/data-purpose="(\w+)"><strong>([^<]*)</g)].map((m) => m.slice(1)), [['gids', 'Gate'], ['list', 'Flight list'], ['bids', 'Baggage belt'], ['checkin', 'Check-in'], ['fids', 'Anything else']]);
  assert.doesNotMatch(body.replace(/<[^>]*>/g, ' '), STAFF);
  for (const family of ['gids', 'fids', 'bids', 'checkin']) {
    const made = box.startDocument(family, true, 'A');
    assert.deepEqual([made.family, made.modules.length, made.base], [family, 0, undefined]);
    assert.equal(box.olderKind(made), false, 'opened in the editor, never listed as an older kind');
  }
  assert.match(STUDIO, /\$\('#easyBlank'\)\.addEventListener\('click', askPurpose\);/);
});

test('the list Add: groups with plain names, the pieces that make sense for the screen, a check-in screen keeps its own', () => {
  const groups = (family) => {
    const markup = studio(['addList'], { documentModel: family === 'checkin' ? Schema.newDocument({ airport: AIR, family }) : empty(family) }).addList();
    assert.doesNotMatch(markup.replace(/<[^>]*>/g, ' '), STAFF);
    return Object.fromEntries(markup.split('<h4>').slice(1).map((part) => [part.slice(0, part.indexOf('<')), [...part.matchAll(/data-easy-add="([\w-]+)"(?: data-shows="(\w+)")?/g)].map((m) => (m[1] === 'logo' ? m[2] + ' logo' : m[2] || m[1]))]));
  };
  // (v24308: the logos stand together, on a check-in screen too)
  assert.deepEqual(groups('gids'), { Flight: ['airline', 'flight', 'city', 'gate', 'status', 'time', 'boarding', 'countdown', 'todo', 'steps', 'aircraft'], Logos: ['airport logo', 'logo', 'own logo', 'other logo'], Lists: ['flight-table', 'later'], 'Pictures and words': ['text', 'moving', 'image', 'city-photo', 'earth-map', 'advertisement', 'box', 'line', 'sign'], 'Time and weather': ['clock', 'weather', 'localtime'] });
  assert.deepEqual(groups('bids'), { Flight: ['airline', 'flight', 'city', 'belt', 'status', 'time'], Logos: ['airport logo', 'logo', 'own logo', 'other logo'], Lists: ['claim-table', 'flight-table'], 'Pictures and words': ['text', 'moving', 'image', 'city-photo', 'earth-map', 'advertisement', 'box', 'line', 'sign'], 'Time and weather': ['clock', 'here'] });
  assert.deepEqual(groups('fids').Lists, ['flight-table', 'claim-table']);
  assert.deepEqual(groups('fids').Flight, ['airline', 'flight', 'city', 'gate', 'belt', 'status', 'time', 'boarding', 'countdown']);
  assert.deepEqual(groups('checkin'), { Header: ['airline', 'title', 'counters', 'time', 'date', 'sign'], Logos: ['airport logo', 'own logo', 'other logo'] }, 'the four it had, the things of its header (v24330), and the logos');
});

test('the emergency screen, and an empty screen of before, take the four things they took, and never turn into an older kind', () => {
  const box = studio(['emergencyDocument', 'addList', 'olderKind', 'easyAdd'], {});
  const four = (doc) => { box.documentModel = doc; return [...box.addList().matchAll(/data-easy-add="([\w-]+)"(?: data-shows="(\w+)")?/g)].map((m) => m[2] || m[1]); };
  const before = Schema.newDocument({ airport: AIR, family: 'fids', blank: true, name: 'Empty screen', id: 'e-one' });
  for (const doc of [box.emergencyDocument('Emergency'), before]) {
    assert.deepEqual(four(doc), ['text', 'image', 'clock', 'box']);
    for (const type of four(doc)) box.easyAdd(type);
    assert.deepEqual(four(doc), ['text', 'image', 'clock', 'box'], 'with those on it too'); assert.equal(box.olderKind(doc), false);
  }
  // a screen built from empty, and one that has more on it already, are offered the pieces
  assert.ok(four(empty('fids')).includes('flight'));
  assert.ok(four(put(Schema.newDocument({ airport: AIR, family: 'fids', blank: true, name: 'A', id: 'a-one' }), { type: 'flight-piece', props: { shows: 'flight' } })).includes('flight'));
});

test('an empty gate can start with its usual things, each in a place of its own', async () => {
  const doc = empty('gids', 'gate-start'), box = studio(['startGate', 'screenPanel'], { documentModel: doc, overrideTargetScene: () => null, turnsControl: () => '', looksControl: () => '', swatches: () => '', fold: () => '' });
  assert.match(box.screenPanel([]), /data-easy="gate-start"/); assert.doesNotMatch(box.screenPanel([]).replace(/<[^>]*>/g, ' '), STAFF);
  box.startGate();
  assert.doesNotMatch(box.screenPanel([]), /gate-start/, 'offered on an empty one alone');
  assert.deepEqual(doc.modules.map((m) => m.props.shows || m.type), ['logo', 'flight', 'status', 'gate', 'city', 'boarding', 'time', 'countdown', 'weather', 'clock']);
  doc.modules.forEach((a, i) => {
    const p = a.layout; assert.ok(p.x >= 2 && p.y >= 2 && p.x + p.w <= 98 && p.y + p.h <= 98, JSON.stringify(p));
    doc.modules.slice(i + 1).forEach((b) => { const q = b.layout; assert.ok(!(p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h), a.props.shows + ' on ' + b.props.shows); });
  });
  assert.deepEqual(plain((await (await world()).live(doc)).modules.map((m) => m.layout)), plain(doc.modules.map((m) => m.layout)));
  for (const family of ['fids', 'bids']) assert.doesNotMatch(studio(['screenPanel'], { documentModel: empty(family), overrideTargetScene: () => null, turnsControl: () => '', looksControl: () => '', swatches: () => '', fold: () => '' }).screenPanel([]), /gate-start/);
});

test('what is added is on the picture, in a free place, picked, and the server keeps it', async () => {
  const w = await world();
  for (const family of ['gids', 'bids', 'fids']) {
    const doc = empty(family, 'add-' + family), box = studio(['easyAdd', 'addList'], { documentModel: doc });
    const adds = [...box.addList().matchAll(/data-easy-add="([\w-]+)"(?: data-shows="(\w+)")?/g)].map((m) => [m[1], m[2]]);
    // (v24322: another logo is picked from the pictures first, tests/studio-behind.test.js)
    for (const [type, shows] of adds.filter((add) => add[1] !== 'other')) {
      const fresh = empty(family, 'one-' + family), one = studio(['easyAdd'], { documentModel: fresh });
      one.easyAdd(type, shows);
      await settle();
      const made = fresh.modules[0];
      assert.equal(fresh.modules.length, 1, type); assert.deepEqual([made.type, type === 'logo' ? made.props.whose || 'airport' : made.props.later ? 'later' : shows === 'line' && made.type === 'box' && made.layout.h < 1 ? 'line' : made.props.moves ? 'moving' : made.props.here ? 'here' : made.props.shows, one.selectedModuleId], [type, shows, made.id]);
      const at = made.layout;
      assert.ok(at.x >= 0 && at.y >= 0 && at.x + at.w <= 100.01 && at.y + at.h <= 100.01 && at.w >= (type === 'sign' ? 7 : 8) && at.h >= (shows === 'line' ? 0.5 : 6), type + ' ' + shows + ' ' + JSON.stringify(at));
      // it says something at once, with the example flight
      if (type === 'flight-piece' && !['weather', 'here'].includes(shows)) {
        const side = Schema.flightSide(family, made.props);
        assert.ok(Schema.flightFacts(side, family).includes(shows), family + ': ' + shows + ' of ' + side);
      }
      assert.equal((await w.save(fresh)).status, 200, type + ' ' + shows);
    }
    // every piece of it, one after the other: none on another, and in line with those beside it
    // (v24310: the three large ones of a gate are on a screen of their own, tests/studio-steps.test.js)
    const five = adds.filter(([type, shows]) => type === 'flight-piece' && !Schema.GATE_FACTS.includes(shows));
    five.forEach(([type, shows]) => box.easyAdd(type, shows));
    doc.modules.forEach((a, i) => doc.modules.slice(i + 1).forEach((b) => { const p = a.layout, q = b.layout; assert.ok(!(p.x < q.x + q.w - 0.01 && q.x < p.x + p.w - 0.01 && p.y < q.y + q.h - 0.01 && q.y < p.y + p.h - 0.01), family + ': ' + a.props.shows + ' on ' + b.props.shows + JSON.stringify(doc.modules.map((m) => m.layout))); }));
    const lefts = new Set(doc.modules.map((m) => m.layout.y)); assert.ok(lefts.size <= 7, family + ': rows ' + [...lefts]);
  }
});

test('the panel of each piece speaks plainly: which flight, its title, its look; a status has its own colour', () => {
  for (const family of ['gids', 'bids', 'fids']) for (const shows of Schema.flightFacts(Schema.flightSide(family), family).concat(family === 'fids' ? ['belt'] : [])) {
    const doc = put(empty(family), { type: 'flight-piece', props: { shows } }), module = doc.modules[0];
    const box = studio(['partControls', 'partName', 'exactControls'], { documentModel: doc, foldsOpen: {}, languageLine: () => '', $: () => null });
    const markup = box.partControls(module), seen = markup.replace(/<[^>]*>/g, ' ');
    assert.doesNotMatch(seen, STAFF, family + ' ' + shows);
    assert.ok(box.partName(module) && !/^Flight$/.test(box.partName(module)), shows + ' has a name of its own');
    const has = (name) => markup.includes('data-choice="' + name + '"');
    // (v24310: what a gate shows in its own size has no thickness and no title, and only words are lined up)
    const filled = Schema.GATE_FACTS.includes(shows);
    assert.ok(has('size'), shows); assert.equal(has('align'), !filled || shows === 'todo', shows);
    assert.equal(/data-value="box"/.test(markup), !filled && shows !== 'logo', shows + ': as large as its box, or a size of its own');
    assert.equal(markup.includes('<h3>Colour</h3>'), shows !== 'status' && shows !== 'logo', shows);
    assert.equal(has('weight'), shows !== 'logo' && !filled, shows);
    assert.equal(has('direction'), family === 'fids' && Schema.flightFacts('departures').includes(shows) && Schema.flightFacts('arrivals').includes(shows), shows);
    assert.equal(markup.includes('data-onoff="showLabel"'), shows !== 'logo' && !filled, shows + ': its title on or off');
    assert.doesNotMatch(markup, /data-easy-word/, shows + ': no words to write nine times');
    assert.doesNotMatch(seen, /does not name the aircraft/);
    // (v24308: a logo has a white or a dark plate instead)
    assert.equal(has('surface'), shows !== 'logo', 'none, glass or solid behind it'); assert.doesNotMatch(box.exactControls(module), /surface/, 'in one place');
    assert.equal(has('plate'), shows === 'logo');
  }
});

test('the choices of a look: the moments of the one flight first, for a gate and for a belt; an old look keeps its own', () => {
  const choices = (family, now) => { const markup = studio(['whenChoices'], { documentModel: empty(family) }).whenChoices(now); return [...markup.matchAll(/<option value="([\w-]+)"/g)].map((m) => m[1]); };
  const five = ['any-boarding', 'any-delayed', 'any-cancelled', 'no-flights', 'arrivals-active'];
  assert.deepEqual(choices('fids'), ['time'].concat(five));
  assert.deepEqual(choices('gids'), ['time', 'gate-none', 'gate-waiting', 'gate-countdown', 'gate-boarding', 'gate-final', 'gate-closed', 'gate-delayed', 'gate-cancelled', 'gate-last', 'gate-no-boarding'].concat(five));
  assert.deepEqual(choices('bids'), ['time', 'belt-bags', 'belt-none'].concat(five));
  const said = vm.runInNewContext('(' + /const LOOK_WHEN = (\[[\s\S]*?\]);\n/.exec(STUDIO)[1] + ')');
  assert.deepEqual(plain(said.map((item) => item[0])), Schema.SCENE_RULE_CONDITIONS.map((c) => c.id), 'each has its words for staff');
  assert.doesNotMatch(said.map((item) => item[1]).join(' '), STAFF);
});

test('"Only to look": each moment of a gate and of a belt is the one it says, and nothing of it is kept', () => {
  const doc = put(empty('gids'), { type: 'flight-piece', props: { shows: 'status' } }), was = JSON.stringify(doc);
  const box = studio(['momentsOf', 'momentNow', 'baseRows', 'exampleClock', 'lookAtMoment', 'renderContext'], { documentModel: doc, clockNow: () => ({ minutes: 610 }), renderContext: undefined });
  delete box.renderContext;
  const seen = (family, moment) => { box.previewMoment = moment; return { family, airport: AIR, rows: { departures: box.baseRows('departures'), arrivals: box.baseRows('arrivals') }, flightNowMs: box.exampleClock(), nowMs: Date.now(), languages: ['en'], language: 'en' }; };
  assert.deepEqual(plain(box.momentsOf(doc)).map((m) => m[0]), ['waiting', 'countdown', 'boarding', 'final', 'closed', 'delayed', 'cancelled', 'moved', 'none']);
  // (v24308: a flight that moved is no longer the one of the gate: the next is)
  for (const [moment] of box.momentsOf(doc)) if (moment !== 'moved') assert.equal(Render.gateMoment(seen('gids', moment)), moment);
  box.documentModel = put(empty('bids'), { type: 'flight-piece', props: { shows: 'status' } });
  assert.deepEqual(plain(box.momentsOf(box.documentModel)).map((m) => m[0]), ['bags', 'coming', 'none']);
  const belt = (moment, condition) => Render.evaluateStateRules({ family: 'bids', scenes: [{ id: 'it', priority: 1, rule: { kind: 'data', condition } }] }, seen('bids', moment)) === 'it';
  assert.deepEqual([belt('bags', 'belt-bags'), belt('coming', 'belt-bags'), belt('coming', 'belt-none'), belt('none', 'belt-none')], [true, false, false, true]);
  assert.equal(JSON.stringify(doc), was);
  // a ready gate screen of before has the example flights it had, and no such row
  const old = Schema.newDocument({ airport: AIR, family: 'gids', name: 'Old', id: 'old' });
  assert.deepEqual(plain(box.momentsOf(old)), []);
});

// ═══ THE TV ═══════════════════════════════════════════════════════════════

const settle = async () => { for (let i = 0; i < 40; i++) await new Promise((r) => setImmediate(r)); };
// the scripts of the player, in the order its page has them, as far as they
// draw; the answers are handed in, the timers run by hand
const PAGE = read('fids-current/studio/player.html');
const FILES = ['board-strings.js', 'studio-airports.js', 'studio-flight.js', 'studio-data.js', 'studio-schema.js', 'shared-names.js', 'airport-coords.js', 'studio-city.js', 'studio-render.js', 'studio-player.js'];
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

test('the page of the player and that of the Studio load the rules of one flight before the data and the renderer', () => {
  for (const [page, name] of [[PAGE, 'player'], [read('fids-current/studio/index.html'), 'Studio']]) {
    const order = ['board-strings.js', 'studio-flight.js', 'studio-data.js', 'studio-render.js'].map((f) => page.indexOf('js/' + f));
    assert.ok(order.every((at, i) => at > (i ? order[i - 1] : 0)), name + ': ' + order);
  }
});

test('a gate TV and a belt TV play a screen built from empty, each with its own flight; its look changes with it, and the weather is that of its city', async () => {
  const w = await world();
  const doc = empty('gids', 'gate-new');
  for (const fact of ['logo', 'flight', 'city', 'gate', 'status', 'time', 'weather']) put(doc, { type: 'flight-piece', props: { shows: fact } });
  put(doc, { id: 'come', type: 'text', enabled: false, props: { text: { en: 'Come now', fr: 'Venez' } } });
  const come = doc.modules[doc.modules.length - 1]; come.enabled = false;
  doc.scenes.push({ id: 'scene_b', label: 'Boarding', priority: 20, rule: { kind: 'data', condition: 'gate-boarding' }, overrides: { [come.id]: { enabled: true } } });
  const live = await w.live(doc);
  const now = Date.now(), flights = (status) => () => ({ departures: [depart({ number: 'WS 3355', iata: 'WS', name: 'WestJet', city: 'Calgary', code: 'YYC', gate: '2', inMinutes: 30, now }), depart({ inMinutes: 70, now, status: status.now })], arrivals: [arrive({ now, belt: '2', status: 'Landed', inMinutes: -3 }), arrive({ number: 'WS 311', iata: 'WS', name: 'WestJet', city: 'Calgary', code: 'YYC', belt: '1', inMinutes: -9, status: 'Landed', now })] });
  const status = { now: 'Expected' };
  const answers = { '/api/screens/GATE44': { claimed: true, id: 'GATE44', name: 'Gate 4', airport: 'YQM', board: 'gids', gate: '4', belt: '', choices: { langs: ['en'] }, design: 'gate-new' }, '/api/studio/live/YQM/gate-new': { version: 1, document: live }, '/api/dry-dock': { docked: [], auto: [] }, '/wxcurrent': { current: { temperature_2m: 12.2, weather_code: 0 }, hourly: {} } };
  const gate = await playerTv('?ap=YQM&screen=GATE44&design=gate-new&board=gids&gate=4', answers, flights(status));
  assert.equal(gate.win.went, undefined, 'it stays and plays');
  await gate.run(1000);
  assert.match(gate.says(), /8821/); assert.match(gate.says(), /Toronto/); assert.doesNotMatch(gate.says(), /3355|Calgary/, 'its own gate alone');
  assert.match(gate.says(), /12°C/); assert.ok(gate.asked.some((u) => u.startsWith('/wxcurrent') && /YYZ|43\.\d|-79/.test(u)), 'the weather of the city it goes to: ' + gate.asked.filter((u) => /wx/.test(u)));
  assert.doesNotMatch(gate.says(), /Come now/);
  // the belt
  const bag = empty('bids', 'belt-new');
  for (const fact of ['flight', 'city', 'belt', 'status']) put(bag, { type: 'flight-piece', props: { shows: fact } });
  const bagLive = await w.live(bag);
  const beltTv = (belt) => playerTv('?ap=YQM&screen=BAGS22&design=belt-new&board=bids&belt=' + belt, Object.assign({}, answers, { '/api/screens/BAGS22': { claimed: true, id: 'BAGS22', name: 'Belt', airport: 'YQM', board: 'bids', gate: '', belt, choices: { langs: ['fr'] }, design: 'belt-new' }, '/api/studio/live/YQM/belt-new': { version: 1, document: bagLive } }), flights(status));
  // (two flights six minutes apart: the belts are the ones the boards of this airport give them)
  const two = await beltTv('2'), one = await beltTv('1');
  assert.match(two.says(), /311 Calgary .* 2 /); assert.doesNotMatch(two.says(), /8820|Toronto/);
  assert.match(one.says(), /8820 Toronto .* 1 /); assert.doesNotMatch(one.says(), /311|Calgary/);
  assert.ok(one.says().includes(Strings.bs('stLanded', 'fr')), one.says());
  // the flight boards: the look comes on
  status.now = 'Boarding';
  const boards = await playerTv('?ap=YQM&screen=GATE44&design=gate-new&board=gids&gate=4', answers, flights(status));
  assert.match(boards.says(), /Come now/);
});

// a gate TV of an airport with a design, as the server hands both over
const gateTv = (doc, rows, answers, more) => playerTv('?ap=' + doc.airport.iata + '&screen=GATE44&design=' + doc.id + '&board=' + doc.family + '&' + (doc.family === 'bids' ? 'belt=2' : 'gate=4'),
  Object.assign({ '/api/screens/GATE44': { claimed: true, id: 'GATE44', name: 'TV', airport: doc.airport.iata, board: doc.family, gate: doc.family === 'gids' ? '4' : '', belt: doc.family === 'bids' ? '2' : '', choices: { langs: ['en'] }, design: doc.id }, ['/api/studio/live/' + doc.airport.iata + '/' + doc.id]: { version: 1, document: plain(Schema.normalizeDocument(plain(doc))) }, '/api/dry-dock': { docked: [], auto: [] }, '/wxcurrent': { current: { temperature_2m: 1, weather_code: 0 }, hourly: {} } }, answers), rows, more);
// a look that writes its own name when it is on
function look(doc, condition) {
  put(doc, { id: 'says-' + condition, type: 'text', enabled: false, props: { text: { en: 'LOOK ' + condition } } });
  const words = doc.modules[doc.modules.length - 1]; words.enabled = false;
  doc.scenes.push({ id: 'scene-' + condition, label: condition, priority: 20 + doc.scenes.length, rule: { kind: 'data', condition }, overrides: { [words.id]: { enabled: true } } });
  return doc;
}

test('at Moncton, whose list names no aircraft, every flight has its boarding time and boards by the clock as the gate board does', async () => {
  // the reader of the list of Moncton, from the router of the boards
  const router = { console: { log() {}, warn() {} }, Date, Intl, fetch: async () => { throw new Error('offline'); } };
  router.window = router; vm.createContext(router); vm.runInContext(read('fids-current/js/feed-router.js'), router);
  const now = Math.floor(Date.now() / MIN) * MIN, wall = (ms) => Strings.time(ms, 'en', 'America/Moncton').replace(/ ?([ap])\.?m\.?$/i, (all, half) => ' ' + half.toUpperCase() + 'M');
  // (the feed writes the wall clock of the airport as if it were UTC)
  const asUtc = (ms) => Date.parse(new Date(ms).toLocaleString('sv-SE', { timeZone: 'America/Moncton' }).replace(' ', 'T') + 'Z');
  const row = (number, name, code, city, minutes) => plain(router.yqmToAdbFlight({ flightId: number, airlineCode: number.slice(0, 2), flightNumber: number.slice(2), airlineName: name, airportCode: code, airportCity: city, gate: '4', localTimestamp: asUtc(now + minutes * MIN) / 1000, scheduledTime: wall(now + minutes * MIN), actualTime: wall(now + minutes * MIN), status: 'On Time' }, 'Departure'));
  const design = () => { const doc = empty('gids', 'gate-yqm'); for (const shows of ['status', 'boarding', 'countdown']) put(doc, { type: 'flight-piece', props: { shows } }); ['gate-waiting', 'gate-countdown', 'gate-boarding', 'gate-final'].forEach((c) => look(doc, c)); return doc; };
  const time = (minutes) => Strings.time(now + minutes * MIN, 'en', 'America/Moncton');
  const play = async (flight, answers) => { const t = await gateTv(design(), (iata, direction) => direction === 'Departure' ? { departures: [plain(flight)] } : { arrivals: [] }, answers); await t.run(1000); return t; };
  for (const [number, name, code, city] of [['AC7997', 'Air Canada', 'YUL', 'Montreal'], ['AC1986', 'Air Canada', 'YYZ', 'Toronto'], ['PB922', 'PAL Airlines', 'YDF', 'Deer Lake'], ['WS3355', 'WestJet', 'YYC', 'Calgary'], ['PD465', 'Porter', 'YYZ', 'Toronto']]) {
    assert.equal(row(number, name, code, city, 60).aircraft, undefined, 'the list names no aircraft');
    // nobody knows the aircraft: 35 minutes, as the gate board counts
    const early = await play(row(number, name, code, city, 60));
    assert.ok(early.says().includes(time(25)) && /BOARDS IN 2[45] min/.test(early.says()) && /LOOK gate-waiting/.test(early.says()), number + ': ' + early.says());
    assert.match((await play(row(number, name, code, city, 40))).says(), /LOOK gate-countdown/, number); assert.match((await play(row(number, name, code, city, 30))).says(), /Boarding .*LOOK gate-boarding/, number); assert.match((await play(row(number, name, code, city, 6))).says(), /LOOK gate-final/, number);
    // it asks our own server once, by the free address of the gate boards
    const asks = early.asked.filter((u) => u.includes('/acinfo'));
    assert.equal(asks.length, 1); assert.match(asks[0], new RegExp('/acinfo\\?f=' + number + '&other=' + code + '&at=arr&ts=\\d+$')); await early.run(20000); assert.equal(early.asked.filter((u) => u.includes('/acinfo')).length, 1, 'and not again at every draw');
  }
  // the answer names it: a Dash 8 boards 20 minutes before, and the screen turns at once
  const known = await play(row('PB922', 'PAL Airlines', 'YDF', 'Deer Lake', 60), { '/acinfo': { type: 'DH8D', basis: 'usual' } });
  assert.ok(known.says().includes(time(40)), known.says());
  // asked again after ten minutes while nobody knows
  const again = await play(row('AC1986', 'Air Canada', 'YYZ', 'Toronto', 90)); again.skew(11 * MIN); await again.run(20000);
  assert.equal(again.asked.filter((u) => u.includes('/acinfo')).length, 2);
  // and until the first answer there is no boarding time: the gate board may count another
  const f = { flight: 'AC9999', status: 'ontime', gate: '4', _sortTs: now + 60 * MIN, _locIata: 'YYZ', _feedAcCode: '' };
  assert.equal(Flight.momentOf(f, { now, iata: 'YQM' }).boardTs, 0); assert.notEqual(Flight.typeToAsk(f, 'YQM', now), ''); assert.equal(Flight.typeToAsk(f, 'YHZ', now), '', 'elsewhere nothing is asked');
  Flight.typeSaid(f, 'E75L'); assert.equal(Flight.momentOf(f, { now, iata: 'YQM' }).boardTs, now + 35 * MIN);
  // a number that is no airline's is not asked for, and counted with 35
  const odd = Object.assign({}, f, { flight: 'CFABC1' }); assert.equal(Flight.typeToAsk(odd, 'YQM', now), ''); assert.equal(Flight.momentOf(odd, { now, iata: 'YQM' }).boardTs, now + 25 * MIN);
});

test('the step of the boards that adds the aircraft runs for a screen that needs it, and for no other', async () => {
  const home = new Date(Date.now() + 60 * MIN).toISOString().slice(0, 16).replace('T', ' ') + 'Z';
  const answers = { '/flights/cached/CYQM': { flights: [{ received_at: new Date().toISOString(), flight: { number: 'AC 7997', status: 'Expected', departure: { scheduledTime: { utc: home } }, aircraft: { reg: 'C-GABC', model: 'Embraer 175' } } }] } };
  const merge = async (doc) => { const t = await gateTv(doc, null, answers, { adbFetch: undefined }), rows = [{ number: 'AC7997', departure: { scheduledTime: { utc: home } } }]; await t.win._yqmCacheAircraftMerge(rows, 'Departure', 'CYQM'); return [plain(rows[0].aircraft || {}).model, t.asked.filter((u) => /cached|acinfo/.test(u)).length]; };
  assert.deepEqual(await merge(put(empty('gids', 'needs-one'), { type: 'flight-piece', props: { shows: 'boarding' } })), ['Embraer 175', 1]);
  assert.deepEqual(await merge(look(empty('gids', 'needs-two'), 'gate-boarding')), ['Embraer 175', 1]);
  assert.deepEqual(await merge(put(empty('gids', 'plain-one'), { type: 'flight-piece', props: { shows: 'city' } })), ['Embraer 175', 1], 'every gate screen made from pieces: it says a final call by itself (v24308), and the aircraft decides that time');
  assert.deepEqual(await merge(put(empty('bids', 'plain-two'), { type: 'flight-piece', props: { shows: 'city' } })), [undefined, 0]);
  assert.deepEqual(await merge(Schema.newDocument({ airport: AIR, family: 'gids', name: 'Old', id: 'old-one' })), [undefined, 0]);
});

test('"no flight" is said of a list that was read well lately, never of one that could not be read', async () => {
  const said = (t) => /LOOK (gate|belt)-none/.test(t.says());
  const gate = () => look(empty('gids', 'gate-none-tv'), 'gate-none'), belt = () => look(empty('bids', 'belt-none-tv'), 'belt-none');
  const lists = (bad) => (iata, direction) => { if (bad === direction) throw new Error('502'); return direction === 'Departure' ? { departures: [] } : { arrivals: [] }; };
  assert.deepEqual([said(await gateTv(gate(), lists(''))), said(await gateTv(gate(), lists('Departure'))), said(await gateTv(gate(), lists('Arrival')))], [true, false, true]);
  assert.deepEqual([said(await gateTv(belt(), lists(''))), said(await gateTv(belt(), lists('Arrival'))), said(await gateTv(belt(), lists('Departure')))], [true, false, true]);
  // the router answers a list it could not read with nothing, and says so beside it
  const health = {}, page = { fidsFeedStatus: (iata, dir) => health[dir] || { state: 'live', asOf: null } };
  health.dep = { state: 'unavailable', asOf: null };
  assert.equal(said(await gateTv(gate(), lists(''), {}, page)), false); assert.equal(said(await gateTv(belt(), lists(''), {}, page)), true);
  // read well, then not any more: a miss or two change nothing, a silence of five minutes does, and the next good read brings it back
  health.dep = null;
  const t = await gateTv(gate(), lists(''), {}, page); assert.equal(said(t), true);
  const from = Date.now(); health.dep = { state: 'stale', asOf: from };
  t.skew(3 * MIN); await t.run(60000); assert.equal(said(t), true, 'three minutes');
  t.skew(3 * MIN); await t.run(60000); await t.run(1000); assert.equal(said(t), false, 'six minutes');
  health.dep = null; await t.run(60000); assert.equal(said(t), true);
});

test('a second on a TV costs what it did: nothing is made of a flight whose facts nobody reads', () => {
  let made = 0;
  const flights = Array.from({ length: 50 }, (x, i) => Data.normalizeOperationalFlight(arrive({ number: 'AC ' + (100 + i) }), 'arrivals'));
  flights.map = function (f) { made += 1; return Array.prototype.map.call(this, f); };
  const shared = Data.boardList(flights), rows = Array.from({ length: 50 }, () => Data.withFacts(['AC 1', 'Toronto (YYZ)', '4', '', 'Expected'], Data.normalizeOperationalFlight(depart(), 'departures'), shared));
  assert.equal(made, 0, 'fifty rows, and no arrival was read');
  assert.equal(rows[0].facts.code, 'YYZ'); assert.equal(made, 0, 'its city alone does not need them');
  assert.equal(rows[0].facts.arrivals.length, 50); assert.equal(rows[1].facts.arrivals, rows[0].facts.arrivals); assert.equal(made, 1, 'one list for all the rows');
  assert.equal(rows[0].facts, rows[0].facts, 'made once');
  assert.match(PLAYER, /const comingIn = StudioData\.boardList\(/);
});
