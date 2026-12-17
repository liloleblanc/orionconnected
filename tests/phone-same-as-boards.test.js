'use strict';

// WHY THIS EXISTS (BD 6, step 1)
//
// A phone opens app.html, which does not load fids-core.js (76,000 lines),
// so the app carries its own code for what the boards decide about a flight.
// Each piece had drifted from the boards' own:
//   - the aircraft: the app's short type tables drew another file, or none,
//     for 283 of 853 spellings of the types the boards can draw (an E170 and
//     an ATR 72 had no picture, a 737-800 of WestJet or Delta drew the MAX 8,
//     an A330-300 the -200, an Air Canada 737 the -800 where its gate draws
//     the MAX 8);
//   - who flies it: bands of its own (7000-7599 read Jazz and 2200-2299 PAL,
//     where the boards name nobody; 7700-7799 Jazz, where they name Air
//     Canada Express), and Jazz where the boards print Jazz Aviation;
//   - how long a row stays: 25 minutes past a departure's time and 90 past an
//     arrival's, whatever its word, where the boards keep a Boarding, Delayed
//     or Cancelled flight on and drop an arrival after 30;
//   - the word Expected: the lower-case qualifier, where the boards print
//     their status word (Attendu, not prévu).
// The app now uses copies of the boards' code. This file holds every copy to
// the boards' source, and runs both sides over the same inputs.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { tokenize } = require('./i18n/tok.js');
const BS = require('../fids-current/js/board-strings.js');

const ROOT = path.resolve(__dirname, '..');
const WEB = path.join(ROOT, 'fids-current');
const CORE = fs.readFileSync(path.join(WEB, 'js', 'fids-core.js'), 'utf8');
const APP = fs.readFileSync(path.join(WEB, 'app.html'), 'utf8');

// A top-level function, from its header to the first closing brace at column 0.
function topFn(src, header) {
  const at = src.indexOf('\n' + header);
  assert.ok(at >= 0, header + ' must exist');
  return src.slice(at + 1, src.indexOf('\n}', at + 1) + 2);
}
function block(src, start, end) {
  const at = src.indexOf(start);
  assert.ok(at >= 0, start + ' must exist');
  return src.slice(at, src.indexOf(end, at) + end.length);
}
const has = (p) => fs.existsSync(path.join(WEB, p.split('?')[0]));

// ── THE TWO SIDES ──────────────────────────────────────────────────────────
const BOARD = new Function('window', [
  block(CORE, 'const IATA_AIRCRAFT = {', '\n};'),
  block(CORE, 'var AIRCRAFT_LIVERY_BY_REG = {', '\n};'),
  topFn(CORE, 'function _aircraftRegKey(reg) {'),
  topFn(CORE, 'function aircraftLiveryByReg(folder, eq, reg) {'),
  topFn(CORE, 'function aircraftCodeToIata(raw) {'),
  topFn(CORE, 'function formatAircraft(raw) {'),
  topFn(CORE, 'function engineVariantSuffix(rawModel, regCode) {'),
  block(CORE, 'var BOEING_ENGINE_BY_REG = {', '\n};'),
  topFn(CORE, 'function _rougeLiveryEq(eq) {'),
  topFn(CORE, 'function aircraftImgTag(airlineCode, equipRawOrCode, opts) {'),
  topFn(CORE, 'function _equipSaneForCarrier(mktCode, opCode, reg, acStr) {'),
  // who flies it
  "var AC_EXPRESS_OP = 'ACEX';",
  block(CORE, 'var _OP_LADDER_NAMES = {', '};'),
  block(CORE, 'var _AC_OP_BANDS = [', '];'),
  topFn(CORE, 'function acOperatorBand(fn) {'),
  topFn(CORE, 'function _opLadderName(op) {'),
  topFn(CORE, 'function _opEvLegId(f) {'),
  topFn(CORE, 'function _opEvFarGet(f) {'),
  block(CORE, 'var _OP_JAZZ_ONLY_TYPE = ', ';\n'),
  block(CORE, 'var _OP_WS_DASH8 = ', ';\n'),
  block(CORE, 'var _AC_OWN_OPERATORS = ', ';\n'),
  topFn(CORE, 'function fidsResolveOperator(f, home) {'),
  block(CORE, 'var _REGIONAL_MAX_KM = ', ';\n'),
  topFn(CORE, 'function _apLatLngFor(iata) {'),
  topFn(CORE, 'function _regionalOpFitsRoute(opCode, iataA, iataB) {'),
  topFn(CORE, 'function _haversineKm(lat1, lng1, lat2, lng2) {'),
  block(CORE, 'const CALLSIGN_TO_IATA = {', '\n};'),
  block(CORE, 'const CALLSIGN_ICAO = {', '\n};'),
  "var AIRLINE_NAME = { AC: 'AIR CANADA', WS: 'WESTJET' };",
  'var AIRPORT_COORDS = window.AIRPORT_COORDS;',
  topFn(CORE, 'function _fidsBoardRowPlace(f, nowTs) {'),
  'const DEPART_TRAIL_HRS = ' + /const DEPART_TRAIL_HRS = (\d+);/.exec(CORE)[1] + ';',
  'var BOARDING_HOLD_MIN = ' + /var BOARDING_HOLD_MIN = (\d+);/.exec(CORE)[1] + ';',
  'var BOARD_TRAIL_MIN = ' + /var BOARD_TRAIL_MIN = (\d+);/.exec(CORE)[1] + ';',
  'return { IATA_AIRCRAFT, BOEING_ENGINE_BY_REG, aircraftCodeToIata, formatAircraft, aircraftImgTag, _rougeLiveryEq,'
    + ' fidsResolveOperator, _OP_LADDER_NAMES, CALLSIGN_ICAO, CALLSIGN_TO_IATA, _fidsBoardRowPlace };',
].join('\n'));

// the places the ladder measures a leg by (the same table on both sides)
const COORDS = { YQM: [46.1122, -64.6786], YUL: [45.4706, -73.7408], YYZ: [43.6772, -79.6306], YVR: [49.1939, -123.1844],
  YHZ: [44.8808, -63.5086], YYT: [47.6186, -52.7519], YQB: [46.7911, -71.3933], YYC: [51.1225, -114.0133], LAX: [33.9425, -118.4081] };
const WIN = { AIRCRAFT_IMG_MISSING: {}, AIRPORT_COORDS: COORDS };
const B = BOARD(WIN);

const AT = APP.indexOf('// ── THE AIRCRAFT, AS THE BOARDS NAME AND DRAW IT');
const PHONE_AC = APP.slice(AT, APP.indexOf('\nfunction fmtDur', AT));
const P = new Function(PHONE_AC + '\nreturn { ACTYPE, acType, acName, acEngine, acRougeEq, acSane, acPaths, acPlane, liveryImg };')();
// app.html functions, lifted by the same rule
const appFn = (h) => topFn(APP, h);
// (with the app's one position lookup, wxPlaceAt)
const inferOperator = new Function('window', appFn('function wxPlaceAt(co,code){') + appFn('function inferOperator(code,num,x){') + '\nreturn inferOperator;')(WIN);
const rowPlace = new Function(appFn('function rowPlace(f,now){') + '\nreturn rowPlace;')();

// ── 1. THE COPIES ARE THE BOARDS' CODE ─────────────────────────────────────
const RENAMED = { IATA_AIRCRAFT: 'ACTYPE', aircraftCodeToIata: 'acType', formatAircraft: 'acName',
  engineVariantSuffix: 'acEngine', _rougeLiveryEq: 'acRougeEq', _equipSaneForCarrier: 'acSane' };
const tokensOf = (code) => tokenize(code).toks.map((t) => t.t + ':' + (t.t === 'id' && RENAMED[t.v] ? RENAMED[t.v] : t.v)).join(' ');

test('the app copies the boards\' aircraft code token for token, comments aside', () => {
  const pairs = [
    ['function aircraftCodeToIata(raw) {', 'function acType(raw){'],
    ['function formatAircraft(raw) {', 'function acName(raw){'],
    ['function engineVariantSuffix(rawModel, regCode) {', 'function acEngine(rawModel, regCode){'],
    ['function _rougeLiveryEq(eq) {', 'function acRougeEq(eq){'],
    ['function _equipSaneForCarrier(mktCode, opCode, reg, acStr) {', 'function acSane(mktCode, opCode, reg, acStr){'],
  ];
  for (const [board, phone] of pairs) {
    assert.equal(tokensOf(topFn(APP, phone)), tokensOf(topFn(CORE, board)), phone + ' is not the boards\' ' + board);
  }
  assert.deepEqual(P.ACTYPE, B.IATA_AIRCRAFT, 'ACTYPE is IATA_AIRCRAFT');
  // the boards' registration-to-engines table is empty; the app holds none
  assert.deepEqual(B.BOEING_ENGINE_BY_REG, {}, 'BOEING_ENGINE_BY_REG has entries: copy them into the app (acEngine)');
});

// ── 2. EVERY PICTURE, BOTH WAYS ────────────────────────────────────────────
const ART = path.join(WEB, 'aircraft');
const FOLDERS = fs.readdirSync(ART).filter((d) => d !== 'heritage' && fs.statSync(path.join(ART, d)).isDirectory());
const STEMS = new Set();
for (const dir of [ART].concat(FOLDERS.map((d) => path.join(ART, d)))) {
  for (const f of fs.readdirSync(dir)) if (/^[0-9A-Z]{3}[a-z]?\.png$/.test(f)) STEMS.add(f.slice(0, -4));
}
const REMAP = /var _REMAP = \{([\s\S]*?)\};/.exec(CORE)[1];
const SPELLINGS = [...new Set([...STEMS, ...Object.keys(B.IATA_AIRCRAFT), ...Object.values(B.IATA_AIRCRAFT),
  ...[...REMAP.matchAll(/'([A-Z0-9]+)'\s*:/g)].map((m) => m[1]),
  'Airbus A320-214', 'Airbus A320-232', 'A321-271NX', 'A321-253NY', 'Airbus A319-112', 'A320-251N', 'Boeing 777-333ER',
  'Boeing 777-233LR', 'Boeing 737-8 MAX', 'DHC-8-402', 'De Havilland Canada DHC-8-400', 'Embraer 170', 'ATR 72-600',
  'ATR 42-500', 'Bombardier CRJ-900', 'Mitsubishi CRJ900', 'Beechcraft 1900D', 'Beechcraft King Air 350'])];
const CARRIERS = [...FOLDERS, 'AFR', 'KLM', 'WA', 'KLC', 'DWI', 'CRQ', 'ZZ', ''];
const boardList = (tag) => {
  if (!tag) return [];
  const src = (/ src="([^"]*)"/.exec(tag) || [])[1] || '';
  const fbs = /var fbs=(\[.*?\]);/.exec(tag.replace(/&quot;/g, '"'));
  return [src].concat(fbs ? JSON.parse(fbs[1]) : []).map((p) => '/' + p.split('?')[0]);
};

test('for every type the boards can draw, under every carrier, the app tries the same files in the same order', () => {
  let n = 0;
  for (const al of CARRIERS) {
    for (const raw of SPELLINGS) {
      for (const reg of ['', 'C-GNBN']) {
        for (const rawModel of ['', raw]) {
          const want = boardList(B.aircraftImgTag(al, raw, { rawModel, reg }));
          assert.deepEqual(P.acPaths(al, raw, { rawModel, reg }), want, `${al} ${raw} ${reg} ${rawModel}`);
          n++;
        }
      }
    }
  }
  assert.ok(n > 40000, n + ' compared');
});

// The gate's equipment rules (the aircraft column of fids-core.js), which
// live inline in the gate's renderer: every pattern they test is acPlane's.
test('the app applies the gate\'s rules for which aeroplane a flight has', () => {
  const gate = block(CORE, "if (_opCode === 'PB' && (_equipCd || _equipNm)) {", "if (_opCode === 'PB') _liveryAirline = 'PB';");
  const regexes = (code) => new Set(tokenize(code).toks.filter((t) => t.t === 'regex').map((t) => t.v));
  const phone = regexes(topFn(APP, 'function acPlane(airline,op,raw){'));
  const board = [...regexes(gate)];
  assert.ok(board.length >= 6, 'found the gate rules');
  for (const r of board) assert.ok(phone.has(r), 'acPlane does not test ' + r);
  assert.match(gate, /_liveryEq = _rougeLiveryEq\(_liveryEq\)/);
  assert.match(gate, /if \(_opCode === 'RV' \|\| _opCode === 'QK'\) _liveryAirline = 'AC';/);
  assert.match(gate, /if \(_opCode === 'PB'\) _liveryAirline = 'PB';/);
  // and what they come to, as the gate shows it
  const drawn = (html) => [(/ src="([^"]*)"/.exec(html) || [])[1]].concat(((/data-fb="([^"]*)"/.exec(html) || [])[1] || '').split(' '))
    .find((p) => p && has(p)) || '';
  const cases = [
    // [airline, operator, feed type, name, file]
    ['AC', '', 'Boeing 737-800', 'Boeing 737 MAX 8', '/aircraft/AC/7M8.png'],
    ['AC', '', '73H', 'Boeing 737 MAX 8', '/aircraft/AC/7M8.png'],
    ['AC', 'RV', 'Boeing 737-800', 'Boeing 737 MAX 8', '/aircraft/AC/7M8r.png'],
    ['AC', 'RV', 'Airbus A320', 'Airbus A320', '/aircraft/AC/320r.png'],
    ['AC', 'PB', 'Canadair CRJ-900', 'De Havilland Dash 8-400', '/aircraft/PB/DH4.png'],
    ['AC', 'QK', 'Airbus A320', '', ''],
    ['AC', 'ACEX', 'Embraer E175', 'Embraer E175', '/aircraft/AC/E75.png'],
    ['AC', 'QK', 'Canadair CRJ-900', 'Canadair CRJ-900', '/aircraft/AC/CR9.png'],
    ['WS', 'WR', 'Boeing 737 MAX 8', 'De Havilland Dash 8-400', '/aircraft/WS/DH4.png'],
    ['PD', '', 'Airbus A320', '', ''],
    // (the gate tests the feed's own words: an A321 by name keeps its name,
    // and its picture is the A321neo, aircraftImgTag's Transat rule)
    ['TS', '', 'Airbus A321', 'Airbus A321', '/aircraft/TS/32Q.png'],
    ['TS', '', '321', 'Airbus A321neo', '/aircraft/TS/32Q.png'],
    ['WS', '', 'Boeing 737-800', 'Boeing 737-800', '/aircraft/WS/738.png'],
    ['DL', '', 'Boeing 737-800', 'Boeing 737-800', '/aircraft/DL/738.png'],
    ['AC', '', 'Embraer E170', 'Embraer E170', '/aircraft/AC/E7W.png'],
    ['AC', '', '77W', 'Boeing 777-300ER', '/aircraft/AC/77W-ge.png'],
    // (the boards' own name for this spelling: formatAircraft reads it as the
    // composite code 773; the picture is the -300ER's)
    ['AC', '', 'Boeing 777-300ER', 'Boeing 777-300', '/aircraft/AC/77W-ge.png'],
    ['AC', '', 'Airbus A330-300', 'Airbus A330-300', '/aircraft/AC/333.png'],
  ];
  for (const [al, op, raw, nm, file] of cases) {
    assert.equal(P.acPlane(al, op, raw).nm, nm, `${al} ${op} ${raw}: the name`);
    assert.equal(drawn(P.liveryImg(al, raw, '', '', op)), file, `${al} ${op} ${raw}: the picture`);
  }
  // a tail that cannot be the carrier's paints nothing and prints nothing
  assert.equal(P.acSane('AC', '', 'N123AA', ''), false);
  assert.equal(P.acSane('AC', '', 'C-GNBN', ''), true);
  assert.equal(drawn(P.liveryImg('AC', '223', '', 'N123AA', '')), '/aircraft/AC/223.png');
});

// ── 3. WHO FLIES IT ────────────────────────────────────────────────────────
test('the app names the carrier that flies a flight by the boards\' ladder, and by their names', () => {
  assert.deepEqual(
    new Function(/const NAMES=(\{[^}]*\});/.exec(topFn(APP, 'function inferOperator(code,num,x){'))[1].replace(/^/, 'return '))(),
    B._OP_LADDER_NAMES);
  const cs = new Function('return ' + /CS=(\{[^}]*\})/.exec(topFn(APP, 'function inferOperator(code,num,x){'))[1])();
  for (const [p, op] of Object.entries(cs)) assert.equal(B.CALLSIGN_ICAO[p], op, 'callsign ' + p);
  const MKT = { AC: 'AIR CANADA', WS: 'WESTJET' };
  let n = 0;
  const both = (mkt, num, home, far, ev, cs1, type) => {
    const b = B.fidsResolveOperator({ airline: mkt, flight: mkt + num, _locIata: far, _opEv: ev || undefined,
      _feedCs: cs1 || null, _feedAcCode: type || '', _sortTs: 0 }, home);
    const a = inferOperator(mkt, mkt + num, { ev: ev || null, cs: cs1 || '', type: type || '', home, far, mktName: MKT[mkt] });
    const label = [mkt + num, home, far, ev && ev.op, cs1, type].join(' ');
    assert.equal(a.op, b.op, label);
    if (b.op && B._OP_LADDER_NAMES[b.op]) assert.equal(a.name, b.name, label);
    n++;
  };
  for (const [home, far] of [['YQM', 'YUL'], ['YYZ', 'YVR'], ['YYZ', 'YHZ'], ['YQM', 'LAX'], ['YQM', 'XXX']]) {
    for (let num = 1; num <= 9999; num += 7) { both('AC', num, home, far); both('WS', num, home, far); }
    for (const num of [1599, 1600, 2099, 2100, 2200, 2299, 7000, 7599, 7600, 7699, 7700, 7799, 7800, 8999, 9000, 3000, 3999]) {
      both('AC', num, home, far); both('WS', num, home, far);
      for (const c of ['JZA', 'ROU', 'PVL', 'WEN', 'ACA', 'WJA', 'POE']) { both('AC', num, home, far, null, c + num); both('WS', num, home, far, null, c + num); }
      for (const t of ['Canadair CRJ-900', 'CR9', 'Embraer E175', 'E75', 'DHC-8-400', 'Dash 8 Q400', 'Boeing 737 MAX 8', 'Airbus A320']) {
        both('AC', num, home, far, null, '', t); both('WS', num, home, far, null, '', t);
      }
      for (const ev of [{ op: 'QK', src: 'own', basis: 'YUL JZA' }, { op: 'PB', src: 'own', basis: 'YUL PVL' }, { op: 'RV', src: 'own', basis: 'YUL ROU' },
        { op: 'ZX', src: 'own', basis: 'Air Canada' }, { op: 'ZX', src: 'own', basis: 'Air Georgian' }, { op: 'JZA', src: 'own', basis: 'operator field' }]) {
        both('AC', num, home, far, ev);
      }
    }
  }
  assert.ok(n > 10000, n + ' compared');
  // as the boards print them
  assert.equal(inferOperator('AC', 'AC8158', {}).name, 'Jazz Aviation');
  assert.equal(inferOperator('AC', 'AC7754', {}).name, 'Air Canada Express');
  assert.equal(inferOperator('AC', 'AC7653', {}).name, 'PAL Airlines');
  assert.equal(inferOperator('AC', 'AC7653', { home: 'YYZ', far: 'YVR' }).op, '', 'PAL cannot fly Toronto to Vancouver');
  assert.equal(inferOperator('AC', 'AC7053', {}).op, '', 'no band (the app read Jazz)');
  assert.equal(inferOperator('AC', 'AC2250', {}).op, '', 'no band');
});

// ── 4. HOW LONG A ROW STAYS ────────────────────────────────────────────────
test('the app keeps a row as long as the boards do', () => {
  const now = Date.parse('2026-12-17T18:00:00Z');
  const M = 60000;
  let n = 0;
  for (const st of ['scheduled', 'ontime', 'expected', 'delayed', 'early', 'boarding', 'final', 'gateclosed', 'departed',
    'arrived', 'landed', 'active', 'cancelled', 'diverted', '']) {
    for (let off = -240; off <= 60; off += 5) {
      const sched = now + off * M;
      for (const rev of [null, sched + 20 * M, sched + 75 * M, sched - 10 * M]) {
        for (const ex of [true, false]) {
          const want = B._fidsBoardRowPlace({ _sortTs: sched, _revTs: rev, status: st, _stExplicit: ex }, now);
          assert.equal(rowPlace({ _ts: sched, _revTs: rev, state: st, _stExplicit: ex }, now), want, `${st} ${off} ${rev} ${ex}`);
          n++;
        }
      }
    }
  }
  assert.ok(n > 5000);
  assert.equal(rowPlace({ _ts: 0 }, now), 'live', 'a row with no time stays');
  // the list: at most the five latest that have gone, as the boards list them
  const cl = topFn(APP, 'function cardList(all,dir,now){');
  assert.match(cl, /rowPlace\(f,now\)==='past'\)\.sort\(\(a,b\)=>b\._ts-a\._ts\)\.slice\(5\)/);
  assert.match(CORE, /const MAX_DEP = 5;/);
  // the card carries what the boards place a row by
  const card = topFn(APP, 'function adbToCard(f,dir,aheadMs,ap,list){');
  assert.match(card, /_revTs:_upd\?\(_own\|\|null\):null, _stExplicit:_stExplicit,/);
  assert.ok(card.indexOf(/_ADB_EXPLICIT_STATUS = (\/[^;]*\/);/.exec(CORE)[1].slice(0, -1)) >= 0, 'the boards\' explicit words');
});

// ── 5. THE WORDS ───────────────────────────────────────────────────────────
test('the app says Expected in the boards\' word, in all nine languages', () => {
  const KEY = new Function((APP.match(/^const APP_KEY=\{[^\n]*\};/m) || [''])[0] + '; return APP_KEY;')();
  const ST = new Function((APP.match(/^const ST_WORD=\{[\s\S]*?\};/m) || [''])[0] + '; return ST_WORD;')();
  for (const L of BS.LANGS) {
    assert.equal(BS.bs(KEY[ST.expected[0]], L), BS.STR.stExpected[L], 'Expected in ' + L);
  }
});
