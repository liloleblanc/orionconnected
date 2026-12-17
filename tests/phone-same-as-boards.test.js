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
//     Canada Express), Jazz where the boards print Jazz Aviation, seven
//     callsigns of the boards' 51, and no far end at all for a row whose
//     code came as four letters (an Air Canada A321 from Toronto to
//     Vancouver read PAL, with PAL's Dash 8 drawn);
//   - the word: a new time stamped with its schedule's day read 23 hours
//     early (Early for a flight 50 minutes late past midnight), and Expected
//     was the lower-case qualifier where the boards print their status word
//     (Attendu, not prévu);
//   - the list: 25 minutes past a departure's time and 90 past an arrival's,
//     whatever its word, where the boards keep a Boarding, Delayed or
//     Cancelled flight on and drop an arrival after 30; gone rows among the
//     others where the boards put them on top; a flight sent twice, or as a
//     revised number (AC2040Z), listed twice; nothing past the boards'
//     lookahead cut.
// The app now uses copies of the boards' code. This file holds every copy to
// the boards' source as it stands (the boards' names renamed to the app's,
// on the boards' side only), and runs the boards' own code, lifted out of
// fids-core.js, beside the app's over the same inputs.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { tokenize } = require('./i18n/tok.js');
const BS = require('../fids-current/js/board-strings.js');
const EARTH = require('../fids-current/js/earth-places.js');

const ROOT = path.resolve(__dirname, '..');
const WEB = path.join(ROOT, 'fids-current');
const CORE = fs.readFileSync(path.join(WEB, 'js', 'fids-core.js'), 'utf8');
const APP = fs.readFileSync(path.join(WEB, 'app.html'), 'utf8');

// A top-level function, from its header to the first closing brace at column
// 0 (or its one line, when it closes on it).
function topFn(src, header) {
  const at = src.indexOf('\n' + header);
  assert.ok(at >= 0, header + ' must exist');
  const line = src.slice(at + 1, src.indexOf('\n', at + 1));
  if (line.split('{').length === line.split('}').length) return line + '\n';
  return src.slice(at + 1, src.indexOf('\n}', at + 1) + 2);
}
function block(src, start, end) {
  const at = src.indexOf(start);
  assert.ok(at >= 0, start + ' must exist');
  const to = src.indexOf(end, at);
  assert.ok(to >= 0, end + ' must follow ' + start);
  return src.slice(at, to + end.length);
}
// from start up to (not including) end
function between(src, start, end) {
  const at = src.indexOf(start);
  assert.ok(at >= 0, start + ' must exist');
  const to = src.indexOf(end, at);
  assert.ok(to >= 0, end + ' must follow ' + start);
  return src.slice(at, to);
}
// An app.html function by its name, to its matching brace (a one-line
// function too)
function fnOf(name) {
  const at = APP.search(new RegExp('\\n(?:async )?function ' + name + '\\('));
  assert.ok(at >= 0, name + ' must exist');
  let i = APP.indexOf('{', APP.indexOf(')', at)), d = 0;
  for (; i < APP.length; i++) {
    const c = APP[i];
    if (c === "'" || c === '"') { const q = c; for (i++; i < APP.length && APP[i] !== q; i++) if (APP[i] === '\\') i++; continue; }
    if (c === '/' && APP[i + 1] === '/') { i = APP.indexOf('\n', i); continue; }
    if (c === '{') d++; else if (c === '}' && --d === 0) return APP.slice(at + 1, i + 1) + '\n';
  }
  throw new Error(name + ' never closes');
}
const has = (p) => fs.existsSync(path.join(WEB, p.split('?')[0]));
const QUIET = { log() {}, warn() {}, error() {} };

// the places, as each side reads them for the ladder: the boards' GATE_AP,
// then js/airport-coords.js, then their AP; the app js/airport-coords.js (the
// weather's js/earth-places.js beside it, which the ladder must not read)
const COORDS_WIN = {};
vm.runInNewContext(fs.readFileSync(path.join(WEB, 'js', 'airport-coords.js'), 'utf8'), { window: COORDS_WIN });

// ── THE TWO SIDES ──────────────────────────────────────────────────────────
const BOARD = new Function('window', 'console', [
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
  block(CORE, 'var GATE_AP={', '};'),
  block(CORE, 'const AP = {', '\n};'),
  // a far end of four letters
  block(CORE, 'const _IATA_CC_GROUPS = {', '\n};'),
  block(CORE, 'const _IATA_CC = (function () {', '\n})();'),
  block(CORE, 'const FIDS_ICAO_EXCEPTIONS = {', '\n};'),
  topFn(CORE, 'function _icaoIata(code) {'),
  topFn(CORE, 'function _feedIata(code) {'),
  // the word
  topFn(CORE, 'function adbTs(str) {'),
  topFn(CORE, 'function _adbNearestDayTs(ts, refTs) {'),
  block(CORE, 'var _ADB_CLAIM_AHEAD_TIMED_MS = ', ';\n'),
  block(CORE, 'var _ADB_CLAIM_AHEAD_UNTIMED_MS = ', ';\n'),
  topFn(CORE, 'function _adbLegUpdateTs(leg, schedTs) {'),
  topFn(CORE, 'function _adbHappenedWord(raw, mode) {'),
  topFn(CORE, 'function adbStatus(f, mode, schedTs, nowTs, aheadMs) {'),
  // the list
  topFn(CORE, 'function _fidsBoardRowPlace(f, nowTs) {'),
  'const DEPART_TRAIL_HRS = ' + /const DEPART_TRAIL_HRS = (\d+);/.exec(CORE)[1] + ';',
  'var BOARDING_HOLD_MIN = ' + /var BOARDING_HOLD_MIN = (\d+);/.exec(CORE)[1] + ';',
  'var BOARD_TRAIL_MIN = ' + /var BOARD_TRAIL_MIN = (\d+);/.exec(CORE)[1] + ';',
  block(CORE, 'var _ROW_STATUS_RANK = {', '\n};'),
  topFn(CORE, 'function _rowStatusRank(s) {'),
  topFn(CORE, 'function _fidsDedupeRows(rows, mode) {'),
  topFn(CORE, 'function fidsLocalDateKey(ts, timeZone) {'),
  topFn(CORE, 'function _fidsCollapseRevisions(list, tz) {'),
  topFn(CORE, 'function _fidsBusyCount(depRaw, arrRaw) {'),
  'var LOOKAHEAD_HRS = 24;',
  topFn(CORE, 'function _fidsSetLookahead(depRaw, arrRaw) {'),
  // render(): the newest gone rows on top, then the rows to come
  'function renderList(all, nowTs, la) { LOOKAHEAD_HRS = la;\n'
    + block(CORE, 'const MAX_DEPARTED = ', 'const flights = [...departed, ...upcoming];') + '\nreturn flights; }',
  'return { IATA_AIRCRAFT, BOEING_ENGINE_BY_REG, aircraftCodeToIata, formatAircraft, aircraftImgTag, _rougeLiveryEq,'
    + ' fidsResolveOperator, _OP_LADDER_NAMES, CALLSIGN_ICAO, CALLSIGN_TO_IATA, _AC_OP_BANDS, _REGIONAL_MAX_KM,'
    + ' _IATA_CC, FIDS_ICAO_EXCEPTIONS, _icaoIata, _feedIata, adbStatus, _fidsBoardRowPlace, _fidsDedupeRows,'
    + ' _fidsCollapseRevisions, _fidsBusyCount, renderList,'
    + ' lookahead(d, a) { _fidsSetLookahead(d, a); return LOOKAHEAD_HRS; } };',
].join('\n'));
const B = BOARD({ AIRCRAFT_IMG_MISSING: {}, AIRPORT_COORDS: COORDS_WIN.AIRPORT_COORDS }, QUIET);

const AT = APP.indexOf('// ── THE AIRCRAFT, AS THE BOARDS NAME AND DRAW IT');
const PHONE_AC = APP.slice(AT, APP.indexOf('\nfunction fmtDur', AT));
const P = new Function(PHONE_AC + '\nreturn { ACTYPE, acType, acName, acEngine, acRougeEq, acSane, acPaths, acPlane, liveryImg };')();
const PHONE_WIN = { AIRPORT_COORDS: COORDS_WIN.AIRPORT_COORDS, FIDS_EARTH_PLACES: EARTH };
// the app's far end of four letters (icaoIata and its tables)
const PHONE_ICAO = [block(APP, 'const ICAO_EXC = {', '};\n'), block(APP, 'const ICAO_CC_GROUPS = {', '\n};'),
  block(APP, 'const ICAO_CC = (function () {', '\n})();'), fnOf('icaoIata')].join('\n');
const PI = new Function(PHONE_ICAO + '\nreturn { ICAO_EXC, ICAO_CC, icaoIata };')();
// (with the app's one position lookup, wxPlaceAt)
const inferOperator = new Function('window', fnOf('wxPlaceAt') + fnOf('inferOperator') + '\nreturn inferOperator;')(PHONE_WIN);
const rowPlace = new Function(fnOf('rowPlace') + '\nreturn rowPlace;')();
// the card, as fetchDir makes it (the app's tables, as the other app tests
// hand them in)
const AIRLINE = { AC: 'Air Canada', WS: 'WestJet', DL: 'Delta', PD: 'Porter', UA: 'United', AA: 'American' };
const adbToCard = new Function('window', 'REGIONAL_FAM', 'AIRLINE', 'BRAND', 'REGIONAL_OP', 'wmUrls',
  'const _CODE_CUT=Object.create(null), _CODE_SENT=Object.create(null);\n' + PHONE_ICAO + fnOf('wxPlaceAt')
  + fnOf('adbHHMM') + fnOf('inferOperator') + fnOf('adbToCard') + '\nreturn adbToCard;')(PHONE_WIN, {}, AIRLINE, {}, {}, () => null);

// ── 1. THE COPIES ARE THE BOARDS' CODE ─────────────────────────────────────
// The boards' names become the app's on the boards' side only: a copy that
// calls a board name (formatAircraft, where the app has acName) is not one.
const tokensOf = (code, ren) => tokenize(code).toks.map((t) => t.t + ':' + (ren && t.t === 'id' && Object.prototype.hasOwnProperty.call(ren, t.v) ? ren[t.v] : t.v)).join(' ');
const AIRCRAFT_NAMES = { IATA_AIRCRAFT: 'ACTYPE', aircraftCodeToIata: 'acType', formatAircraft: 'acName',
  engineVariantSuffix: 'acEngine', _rougeLiveryEq: 'acRougeEq', _equipSaneForCarrier: 'acSane' };
const sameCode = (board, phone, ren, label) => assert.equal(tokensOf(phone), tokensOf(board, ren), label);

test('the app copies the boards\' code token for token, comments aside', () => {
  const pairs = [
    ['function aircraftCodeToIata(raw) {', 'function acType(raw){'],
    ['function formatAircraft(raw) {', 'function acName(raw){'],
    ['function engineVariantSuffix(rawModel, regCode) {', 'function acEngine(rawModel, regCode){'],
    ['function _rougeLiveryEq(eq) {', 'function acRougeEq(eq){'],
    ['function _equipSaneForCarrier(mktCode, opCode, reg, acStr) {', 'function acSane(mktCode, opCode, reg, acStr){'],
  ];
  for (const [board, phone] of pairs) sameCode(topFn(CORE, board), topFn(APP, phone), AIRCRAFT_NAMES, phone + ' is not the boards\' ' + board);
  assert.deepEqual(P.ACTYPE, B.IATA_AIRCRAFT, 'ACTYPE is IATA_AIRCRAFT');
  // the boards' registration-to-engines table is empty; the app holds none
  assert.deepEqual(B.BOEING_ENGINE_BY_REG, {}, 'BOEING_ENGINE_BY_REG has entries: copy them into the app (acEngine)');
  // a far end of four letters
  const ICAO = { _icaoIata: 'icaoIata', FIDS_ICAO_EXCEPTIONS: 'ICAO_EXC', _IATA_CC: 'ICAO_CC', _IATA_CC_GROUPS: 'ICAO_CC_GROUPS' };
  sameCode(topFn(CORE, 'function _icaoIata(code) {'), fnOf('icaoIata'), ICAO, 'icaoIata is not the boards\' _icaoIata');
  sameCode(block(CORE, 'const _IATA_CC = (function () {', '\n})();'), block(APP, 'const ICAO_CC = (function () {', '\n})();'), ICAO, 'ICAO_CC');
  // the list
  sameCode(topFn(CORE, 'function _fidsCollapseRevisions(list, tz) {'), fnOf('collapseRevisions'),
    { _fidsCollapseRevisions: 'collapseRevisions', _sortTs: '_ts', fidsLocalDateKey: 'localDateKey' }, 'collapseRevisions');
  sameCode(topFn(CORE, 'function _fidsBusyCount(depRaw, arrRaw) {'), fnOf('busyCount'), { _fidsBusyCount: 'busyCount' }, 'busyCount');
  sameCode(topFn(CORE, 'function adbTs(str) {'), fnOf('adbTs'), null, 'adbTs');
  assert.equal(/\nconst DEPART_TRAIL_HRS = (\d+);/.exec(APP)[1], /const DEPART_TRAIL_HRS = (\d+);/.exec(CORE)[1]);
});

test('the app reads a code of four letters as the boards do', () => {
  assert.deepEqual(PI.ICAO_EXC, B.FIDS_ICAO_EXCEPTIONS);
  // the app holds the Canadian and American rows of the boards' country table
  const codes = new Set([...Object.keys(B._IATA_CC), ...Object.keys(PI.ICAO_CC)]);
  for (const t of codes) {
    const cc = B._IATA_CC[t] === 'CA' || B._IATA_CC[t] === 'US' ? B._IATA_CC[t] : '';
    assert.equal(PI.ICAO_CC[t] || '', cc, t);
  }
  let n = 0;
  for (const t of codes) {
    for (const p of ['C', 'K', 'P', 'E', 'T']) { assert.equal(PI.icaoIata(p + t), B._icaoIata(p + t), p + t); n++; }
  }
  for (const c of [...Object.values(B.FIDS_ICAO_EXCEPTIONS), 'TNCA', 'cyvr', ' KJFK ', 'YVR', '', null, 'CY1R']) {
    assert.equal(PI.icaoIata(c), B._icaoIata(c), String(c));
  }
  assert.ok(n > 3000, n + ' compared');
  assert.equal(PI.icaoIata('CYVR'), 'YVR');
  assert.equal(PI.icaoIata('TNCA'), '', 'Aruba is no code, never Tin City');
});

// ── 2. EVERY PICTURE, BOTH WAYS ────────────────────────────────────────────
const ART = path.join(WEB, 'aircraft');
const FOLDERS = fs.readdirSync(ART).filter((d) => d !== 'heritage' && fs.statSync(path.join(ART, d)).isDirectory());
const STEMS = new Set();
for (const dir of [ART].concat(FOLDERS.map((d) => path.join(ART, d)))) {
  for (const f of fs.readdirSync(dir)) if (/^[0-9A-Z]{3}[a-z]?\.png$/.test(f)) STEMS.add(f.slice(0, -4));
}
const REMAP = /var _REMAP = \{([\s\S]*?)\};/.exec(CORE)[1];
// (the four-letter ICAO spellings a feed sends, beside the names)
const ICAO_SPELLINGS = ['B38M', 'B39M', 'B789', 'B788', 'B77W', 'B763', 'B738', 'B737', 'CRJ9', 'CRJ2', 'A21N', 'A20N', 'A319',
  'A320', 'A321', 'A333', 'DH8D', 'DH8C', 'DH8A', 'E75L', 'E190', 'E295', 'BCS3', 'BCS1', 'AT76', 'AT75', 'B190', 'B350'];
const SPELLINGS = [...new Set([...STEMS, ...Object.keys(B.IATA_AIRCRAFT), ...Object.values(B.IATA_AIRCRAFT),
  ...[...REMAP.matchAll(/'([A-Z0-9]+)'\s*:/g)].map((m) => m[1]), ...ICAO_SPELLINGS,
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
  // and every spelling is named as the boards name it, the ICAO codes too
  for (const raw of SPELLINGS) assert.equal(P.acName(raw), B.formatAircraft(raw), raw);
  for (const [raw, nm] of [['B38M', 'Boeing 737 MAX 8'], ['B789', 'Boeing 787-9'], ['CRJ9', 'Canadair CRJ-900'], ['A21N', 'Airbus A321neo']]) {
    assert.equal(P.acName(raw), nm, raw);
  }
});

// The gate's equipment rules (the aircraft column of fids-core.js), which
// live inline in the gate's renderer: lifted out and run beside acPlane, from
// the PAL rule to the carrier whose folder paints it, and the picture's code
// when the feed names the type only.
const GATE = new Function('vars', '_opCode', '_equipCd', '_equipNm', 'formatAircraft', 'aircraftCodeToIata', '_rougeLiveryEq', 'AC_EXPRESS_OP',
  'var _acReg = "", _acRegPreVerdict = "";\n'
  + block(CORE, "if (_opCode === 'PB' && (_equipCd || _equipNm)) {", "if (_opCode === 'PB') _liveryAirline = 'PB';")
  + '\nvar _regTrueImg = "";\n'
  + between(CORE, 'var _imgEq = _regTrueImg || _liveryEq;', "if (typeof aircraftImgTag === 'function' && _imgEq) {")
  + '\nreturn { cd: _equipCd, nm: _equipNm, eq: _imgEq, al: _liveryAirline };');
const gateOf = (mkt, op, raw) => GATE({ airlineCode: mkt }, op || mkt, raw, raw ? B.formatAircraft(raw) : '',
  B.formatAircraft, B.aircraftCodeToIata, B._rougeLiveryEq, 'ACEX');

test('the app applies the gate\'s rules for which aeroplane a flight has', () => {
  let n = 0;
  // (every carrier with a folder of art, and every operator the rules name)
  for (const mkt of [...new Set([...FOLDERS, 'AC', 'WS', 'PD', 'TS', 'HA', 'AS', 'DL', 'F8', 'PB', ''])]) {
    for (const op of ['', 'RV', 'QK', 'ACEX', 'PB', 'WR', 'PD', 'AS', 'HA', 'ZX', 'AC', 'WS']) {
      for (const raw of ['', ...SPELLINGS]) {
        const g = gateOf(mkt, op, raw), p = P.acPlane(mkt, op, raw);
        assert.deepEqual({ cd: p.cd, nm: p.nm, eq: p.eq, al: p.al }, { cd: g.cd || '', nm: g.nm || '', eq: g.eq || '', al: g.al },
          `${mkt} ${op} ${raw}`);
        n++;
      }
    }
  }
  assert.ok(n > 40000, n + ' compared');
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
const LADDER = topFn(APP, 'function inferOperator(code,num,x){');
const tableIn = (name) => new Function('return ' + new RegExp('const ' + name + '=(\\{[\\s\\S]*?\\}|\\[[\\s\\S]*?\\]);').exec(LADDER)[1])();
// the routes the ladder measures, on the places each side reads (real
// positions: partners' limits are 1,900 and 2,900 km, and these legs run
// from 1,630 to 3,050 km and beyond)
const HOMES = ['YQM', 'YUL', 'YYZ', 'YOW', 'YHZ', 'YYC', 'YVR', 'YTZ', 'YQB', 'YWG', 'YEG', 'YYT'];
const FARS = ['YQM', 'YUL', 'YYZ', 'YOW', 'YHZ', 'YYT', 'YQB', 'YYC', 'YVR', 'YEG', 'YWG', 'YFC', 'YSJ', 'YDF', 'YQX', 'YYG',
  'YXU', 'YTZ', 'YQT', 'YXE', 'YQR', 'YLW', 'YKA', 'YYJ', 'YZF', 'YFB', 'MIA', 'FLL', 'MCO', 'TPA', 'BOS', 'EWR', 'LGA', 'ORD',
  'DFW', 'LAX', 'SFO', 'DCA', 'YXY', 'PBI', 'RSW', 'ATL', 'DEN', 'LAS', 'PHX', 'CUN', 'PUJ', 'XXX', ''];
const MKT = { AC: 'AIR CANADA', WS: 'WESTJET' };
const both = (mkt, num, home, far, ev, cs1, type) => {
  const b = B.fidsResolveOperator({ airline: mkt, flight: mkt + num, _locIata: far, _opEv: ev || undefined,
    _feedCs: cs1 || null, _feedAcCode: type || '', _sortTs: 0 }, home);
  const a = inferOperator(mkt, mkt + num, { ev: ev || null, cs: cs1 || '', type: type || '', home, far, mktName: MKT[mkt] });
  const label = [mkt + num, home, far, ev && ev.op, cs1, type].join(' ');
  assert.equal(a.op, b.op, label);
  if (b.op && B._OP_LADDER_NAMES[b.op]) assert.equal(a.name, b.name, label);
};

test('the app holds the boards\' tables for who flies it', () => {
  assert.deepEqual(tableIn('NAMES'), B._OP_LADDER_NAMES);
  assert.deepEqual(tableIn('CS_ICAO'), B.CALLSIGN_ICAO, 'the callsigns: CALLSIGN_ICAO');
  assert.deepEqual(tableIn('CS_IATA'), B.CALLSIGN_TO_IATA, 'a record\'s operator: CALLSIGN_TO_IATA');
  assert.deepEqual(tableIn('MAX_KM'), B._REGIONAL_MAX_KM, 'how far a partner flies: _REGIONAL_MAX_KM');
  // (the app's blocks are keyed by who flies them, in the boards' order)
  assert.deepEqual(Object.entries(tableIn('AC_BANDS')).map(([op, [lo, hi]]) => ({ lo, hi, op })), B._AC_OP_BANDS,
    'Air Canada\'s number blocks: _AC_OP_BANDS');
});

test('the app names the carrier that flies a flight by the boards\' ladder, and by their names', () => {
  let n = 0;
  for (const [home, far] of [['YQM', 'YUL'], ['YYZ', 'YVR'], ['YYZ', 'YHZ'], ['YQM', 'LAX'], ['YQM', 'XXX']]) {
    for (let num = 1; num <= 9999; num += 7) { both('AC', num, home, far); both('WS', num, home, far); n += 2; }
    for (const num of [1599, 1600, 2099, 2100, 2200, 2299, 7000, 7599, 7600, 7699, 7700, 7799, 7800, 8999, 9000, 3000, 3999]) {
      both('AC', num, home, far); both('WS', num, home, far);
      for (const c of Object.keys(B.CALLSIGN_ICAO)) { both('AC', num, home, far, null, c + num); both('WS', num, home, far, null, c + num); n += 2; }
      for (const t of ['Canadair CRJ-900', 'CR9', 'Embraer E175', 'E75', 'DHC-8-400', 'Dash 8 Q400', 'Boeing 737 MAX 8', 'Airbus A320']) {
        both('AC', num, home, far, null, '', t); both('WS', num, home, far, null, '', t); n += 2;
      }
      for (const ev of [{ op: 'QK', src: 'own', basis: 'YUL JZA' }, { op: 'PB', src: 'own', basis: 'YUL PVL' }, { op: 'RV', src: 'own', basis: 'YUL ROU' },
        { op: 'ZX', src: 'own', basis: 'Air Canada' }, { op: 'ZX', src: 'own', basis: 'Air Georgian' }, { op: 'JZA', src: 'own', basis: 'operator field' },
        ...Object.keys(B.CALLSIGN_TO_IATA).map((op) => ({ op, src: 'own', basis: 'operator field' }))]) {
        both('AC', num, home, far, ev); n++;
      }
    }
  }
  // every carrier's callsign, on its own numbers: United's UA5123 flown as
  // SkyWest's SKW5123 is SkyWest
  for (const mkt of ['UA', 'AA', 'DL', 'AS', 'B6', 'LH']) {
    for (const c of Object.keys(B.CALLSIGN_ICAO)) {
      const b = B.fidsResolveOperator({ airline: mkt, flight: mkt + '5123', _feedCs: c + '5123', _sortTs: 0 }, 'YYZ');
      assert.equal(inferOperator(mkt, mkt + '5123', { cs: c + '5123', home: 'YYZ', far: 'ORD' }).op, b.op, mkt + ' ' + c);
      n++;
    }
  }
  assert.ok(n > 30000, n + ' compared');
  // as the boards print them
  assert.equal(inferOperator('AC', 'AC8158', {}).name, 'Jazz Aviation');
  assert.equal(inferOperator('AC', 'AC7754', {}).name, 'Air Canada Express');
  assert.equal(inferOperator('AC', 'AC7653', {}).name, 'PAL Airlines');
  assert.equal(inferOperator('AC', 'AC7653', { home: 'YYZ', far: 'YVR' }).op, '', 'PAL cannot fly Toronto to Vancouver');
  assert.equal(inferOperator('AC', 'AC7053', {}).op, '', 'no band (the app read Jazz)');
  assert.equal(inferOperator('AC', 'AC2250', {}).op, '', 'no band');
  assert.equal(inferOperator('UA', 'UA5123', { cs: 'SKW5123' }).op, 'OO', 'SkyWest');
  assert.equal(inferOperator('AA', 'AA3456', { cs: 'ENY3456' }).op, 'MQ', 'Envoy');
});

test('the app measures a partner\'s leg on the places the boards measure it by', () => {
  let n = 0;
  for (const home of HOMES) {
    for (const far of FARS) {
      if (far === home) continue;
      for (const num of [7653, 7754, 8650, 1650, 123]) { both('AC', num, home, far); n++; }
      for (const num of [3050, 256]) { both('WS', num, home, far); n++; }
      for (const ev of [{ op: 'PB', src: 'own', basis: 'PVL' }, { op: 'QK', src: 'own', basis: 'JZA' }, { op: 'ZX', src: 'own', basis: 'Air Georgian' }]) {
        both('AC', 1234, home, far, ev); n++;
      }
    }
  }
  assert.ok(n > 4000, n + ' compared');
  // the legs nearest the limits, as the boards read them
  const op = (num, home, far) => inferOperator('AC', 'AC' + num, { home, far, mktName: 'AIR CANADA' }).op;
  assert.equal(op(7650, 'YUL', 'YYT'), 'PB', 'Montreal to St. John\'s, 1,630 km: PAL');
  assert.equal(op(7650, 'YTZ', 'PBI'), 'PB', 'Toronto City to West Palm Beach, 1,886 km: PAL');
  assert.equal(op(7650, 'YYZ', 'MIA'), '', 'Toronto to Miami, 1,990 km: not PAL');
  assert.equal(op(8650, 'YYZ', 'YYC'), 'QK', 'Toronto to Calgary: Jazz');
  assert.equal(op(8650, 'YOW', 'YYC'), 'QK', 'Ottawa to Calgary, 2,879 km: Jazz');
  assert.equal(op(8650, 'YUL', 'YYC'), '', 'Montreal to Calgary, 3,006 km: not Jazz');
});

test('the app reads the far end of a row as the boards do, a code of four letters too', () => {
  // mapADB's own far end (its _locIata: the code, else the ICAO code's last
  // three letters; four letters through _feedIata; the first of several)
  const boardFar = new Function('f', 'mode', '_feedIata',
    between(CORE, "    let locIata=mode==='dep'\n", '    const cityName=mode')
    + "if (/,/.test(locIata)) { const _ls=locIata.split(',').map(s=>s.trim()).filter(s=>/^[A-Z]{3}$/.test(s)); if (_ls.length) locIata=_ls[0]; }\n"
    + 'return locIata;');
  assert.match(CORE, /if \(\/,\/\.test\(locIata\)\) \{\n\s+const _ls=locIata\.split\(','\)\.map\(s=>s\.trim\(\)\)\.filter\(s=>\/\^\[A-Z\]\{3\}\$\/\.test\(s\)\);\n\s+if \(_ls\.length\) \{ locIata=_ls\[0\];/);
  const t = (iso) => ({ utc: iso + 'Z', local: iso + 'Z' });
  const row = (num, far, ac) => ({ number: num, status: 'Scheduled', airline: { iata: num.slice(0, 2), name: '' },
    departure: { airport: { iata: 'YYZ', icao: 'CYYZ' }, scheduledTime: t('2026-12-17 18:00') },
    arrival: { airport: far, scheduledTime: t('2026-12-17 23:00') }, aircraft: ac ? { model: ac } : undefined });
  let n = 0;
  for (const far of [{ iata: 'YVR' }, { icao: 'CYVR' }, { iata: 'CYVR' }, { iata: 'CYVR', icao: 'CYVR' }, { icao: 'CYHZ' },
    { iata: 'YHZ' }, { iata: 'KBOS' }, { icao: 'KMIA' }, { iata: 'TNCA' }, { icao: 'TNCA' }, { iata: 'YFB,YRT,YZF' },
    { iata: 'yyc' }, { icao: 'CYYC' }, { iata: 'MIA' }, { iata: 'NCA' }, {}, { iata: '' }]) {
    for (const num of ['AC7653', 'AC8650', 'AC7754', 'WS3050', 'AC1650']) {
      const f = row(num, far);
      const card = adbToCard(f, 'dep', 0, 'YYZ', [f]);
      const b = B.fidsResolveOperator({ airline: num.slice(0, 2), flight: num, _locIata: boardFar(f, 'dep', B._feedIata), _sortTs: 0 }, 'YYZ');
      assert.equal(card.opCode, b.op, num + ' ' + JSON.stringify(far));
      n++;
    }
  }
  assert.ok(n >= 80);
  // Air Canada's A321 from Toronto to Vancouver: nobody's band, and no
  // PAL Dash 8 drawn, however the feed spells Vancouver
  for (const far of [{ iata: 'YVR' }, { icao: 'CYVR' }, { iata: 'CYVR' }]) {
    const card = adbToCard(row('AC7653', far, 'Airbus A321'), 'dep', 0, 'YYZ', []);
    assert.equal(card.opCode, '', JSON.stringify(far));
    assert.equal(card.operatedBy, '', JSON.stringify(far));
    const img = P.liveryImg(card.airline, card.aircraft, card.operatedBy, card.reg, card.opCode);
    assert.doesNotMatch(img, /\/aircraft\/PB\//, JSON.stringify(far));
    assert.match(img, /\/aircraft\/AC\/321\.png/, JSON.stringify(far));
  }
  // and to Halifax, inside PAL's 1,900 km, it is PAL's
  assert.equal(adbToCard(row('AC7653', { icao: 'CYHZ' }), 'dep', 0, 'YYZ', []).opCode, 'PB');
});

// ── 4. THE WORD ────────────────────────────────────────────────────────────
test('the app gives a flight the boards\' word, past midnight too', () => {
  const NOW = Date.parse('2026-12-18T04:30:00Z');   // 23:30 at Toronto, 17 December
  const M = 60000, H = 60 * M;
  const iso = (ms) => new Date(ms).toISOString().slice(0, 16).replace('T', ' ');
  const loc = (ms) => iso(ms - 5 * H) + '-05:00';
  const time = (ms) => ({ utc: iso(ms) + 'Z', local: loc(ms) });
  const realNow = Date.now;
  let n = 0;
  try {
    Date.now = () => NOW;
    for (const dir of ['dep', 'arr']) {
      for (const st of ['', 'Scheduled', 'Expected', 'OnTime', 'Delayed', 'Early', 'Boarding', 'GateClosed', 'FinalCall', 'Departed',
        'EnRoute', 'Approaching', 'Arrived', 'Landed', 'Cancelled', 'Diverted', 'Unknown']) {
        for (let s = -180; s <= 180; s += 30) {
          const sched = NOW + s * M;
          for (const kind of ['', 'revisedTime', 'predictedTime', 'runwayTime']) {
            for (const d of kind ? [-30, -6, -5, 0, 4, 6, 50, 120] : [0]) {
              // the new time on its own day, and stamped with its schedule's
              // day (a feed's habit: 00:40 the next morning sent as 00:40 on
              // the day the flight was due at 23:50)
              for (const stamp of kind ? [0, -1, 1] : [0]) {
                const upd = sched + d * M + stamp * 24 * H;
                for (const aheadMs of [0, 20 * M]) {
                  const here = { airport: { iata: 'YYZ' }, scheduledTime: time(sched) };
                  if (kind) here[kind] = time(upd);
                  const other = { airport: { iata: 'ATL' }, scheduledTime: time(sched + 2 * H) };
                  const f = { number: 'DL 1234', status: st, airline: { iata: 'DL', name: 'Delta' } };
                  if (dir === 'dep') { f.departure = here; f.arrival = other; } else { f.arrival = here; f.departure = other; }
                  const want = B.adbStatus(f, dir, sched, NOW, aheadMs);
                  const card = adbToCard(f, dir, aheadMs, 'YYZ', [f]);
                  assert.equal(card.state, want, [dir, st, s, kind, d, stamp, aheadMs].join(' '));
                  n++;
                }
              }
            }
          }
        }
      }
    }
    // Delta's DL1234, due 23:50 and leaving at 00:40, sent as 00:40 on the
    // 17th: 50 minutes late, never 23 hours early
    const sched = Date.parse('2026-12-18T04:50:00Z');
    const f = { number: 'DL 1234', status: 'Scheduled', airline: { iata: 'DL', name: 'Delta' },
      departure: { airport: { iata: 'YYZ' }, scheduledTime: time(sched), revisedTime: { utc: '2026-12-17 05:40Z', local: '2026-12-17 00:40-05:00' } },
      arrival: { airport: { iata: 'ATL' }, scheduledTime: time(sched + 2 * H) } };
    assert.equal(adbToCard(f, 'dep', 0, 'YYZ', [f]).state, 'delayed');
    assert.equal(B.adbStatus(f, 'dep', sched, NOW, 0), 'delayed');
  } finally { Date.now = realNow; }
  assert.ok(n > 30000, n + ' compared');
});

// ── 5. THE LIST ────────────────────────────────────────────────────────────
const cardList = new Function(['_cityKey', '_fltNum', 'sameFlight', '_appCsLearn', 'oneRowPerFlight', 'rowPlace', 'dedupeRows',
  'collapseRevisions', 'adbFmt', 'localDateKey', 'cardList'].map(fnOf).join('') + 'return cardList;')();
const localDateKey = new Function(fnOf('adbFmt') + fnOf('localDateKey') + 'return localDateKey;')();
const busy = new Function(fnOf('adbTs') + 'const DEPART_TRAIL_HRS = ' + /\nconst DEPART_TRAIL_HRS = (\d+);/.exec(APP)[1] + ';\n'
  + fnOf('busyCount') + fnOf('lookaheadHrs') + 'const BUSY_RAW={};\n' + fnOf('lookaheadFor') + 'return { busyCount, lookaheadHrs, lookaheadFor };')();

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
  // the card carries what the boards place a row by
  const card = fnOf('adbToCard');
  assert.match(card, /_revTs:_upd\?\(_updMs\|\|null\):null, _stExplicit:_stExplicit,/);
  assert.ok(card.indexOf(/_ADB_EXPLICIT_STATUS = (\/[^;]*\/);/.exec(CORE)[1].slice(0, -1)) >= 0, 'the boards\' explicit words');
});

// A day of rows, the same on both sides: the boards' (mapADB's window, its
// sort and _fidsDedupeRows, _fidsCollapseRevisions by the airport's day, then
// render()'s gone rows and rows to come) and the app's cardList. (No gates:
// the codeshare passes, each side's own, are held elsewhere.)
function rowsFor(seed, now) {
  let x = seed;
  const rnd = (k) => { x = (x * 1103515245 + 12345) % 2147483648; return x % k; };
  const FL = ['AC8740', 'AC8740Z', 'AC2040', 'AC2040A', 'AC2040Z', 'WS256', 'PD2294', 'TS634', 'DL1234', 'UA8158', 'AC610', 'AC620'];
  const CITIES = ['YUL', 'YYZ', 'YHZ'];
  const ST = ['scheduled', 'ontime', 'expected', 'delayed', 'early', 'boarding', 'final', 'gateclosed', 'departed', 'arrived',
    'landed', 'active', 'cancelled', 'diverted'];
  const out = [];
  for (let i = 0; i < 40; i++) {
    const prev = out.length && rnd(4) === 0 ? out[rnd(out.length)] : null;
    const flight = prev ? prev.flight : FL[rnd(FL.length)];
    const city = prev ? prev.city : CITIES[rnd(CITIES.length)];
    const ts = prev ? prev.ts + (rnd(31) - 15) * 60000 : now + (rnd(34 * 12) - 5 * 12) * 5 * 60000;
    const rev = rnd(3) === 0 ? ts + (rnd(25) - 5) * 5 * 60000 : null;
    out.push({ flight, city, ts, rev, state: ST[rnd(ST.length)], ex: rnd(2) === 0 });
  }
  return out;
}
function boardRows(spec, now, la, tz) {
  const rows = spec.map((r) => ({ flight: r.flight, status: r.state, _sortTs: r.ts, _revTs: r.rev, _stExplicit: r.ex, _locIata: r.city, dest: r.city }))
    .filter((r) => !(now - r._sortTs > 3 * 3600000) && !(r._sortTs - now > la * 3600000))
    .sort((a, b) => a._sortTs - b._sortTs);
  return B.renderList(B._fidsCollapseRevisions(B._fidsDedupeRows(rows, 'dep'), tz), now, la)
    .map((r) => [r.flight, r.status, r._sortTs, r._revTs || null].join(' '));
}
function phoneRows(spec, now, la, tz) {
  const pad = (v) => String(v).padStart(2, '0');
  const rows = spec.map((r) => {
    const d = new Date(r.ts);
    return { flight: r.flight, airline: r.flight.slice(0, 2), state: r.state, _ts: r.ts, _revTs: r.rev, _stExplicit: r.ex,
      cityIata: r.city, cityName: '', gate: '', schedDate: d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()),
      schedTime: pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()) };
  });
  return cardList(rows, 'dep', now, { la, tz }).map((r) => [r.flight, r.state, r._ts, r._revTs || null].join(' '));
}

test('the app lists the rows the boards list, in their order', () => {
  const now = Date.parse('2026-12-17T21:00:00Z');
  let n = 0, gone6 = 0, dups = 0, revs = 0, cut = 0;
  for (let seed = 1; seed <= 400; seed++) {
    for (const la of [24, 18, 12]) {
      const spec = rowsFor(seed, now);
      const want = boardRows(spec, now, la, 'America/Moncton');
      assert.deepEqual(phoneRows(spec, now, la, 'America/Moncton'), want, 'seed ' + seed + ' lookahead ' + la);
      if (spec.filter((r) => B._fidsBoardRowPlace({ _sortTs: r.ts, _revTs: r.rev, status: r.state, _stExplicit: r.ex }, now) === 'past').length > 5) gone6++;
      if (spec.length - new Set(spec.map((r) => r.flight + r.city)).size > 0) dups++;
      if (want.some((w) => /^AC2040 |^AC8740 /.test(w)) && spec.some((r) => /Z$|A$/.test(r.flight))) revs++;
      if (spec.some((r) => r.ts - now > la * 3600000)) cut++;
      n++;
    }
  }
  // the inputs reach every rule: more than five gone, duplicates, revised
  // numbers, rows past the lookahead
  assert.ok(gone6 > 50 && dups > 50 && revs > 50 && cut > 50, [n, gone6, dups, revs, cut].join(' '));
  // the boards' counts, on the boards' every list
  const cl = fnOf('cardList');
  const mine = /const MAX_DEPARTED=(\d+)/.exec(cl)[1];
  for (const m of CORE.matchAll(/const MAX_DEPARTED = (\d+);/g)) assert.equal(m[1], mine, 'MAX_DEPARTED');
  for (const m of CORE.matchAll(/const MAX_DEP = (\d+);/g)) assert.equal(m[1], mine, 'MAX_DEP (the boards\' phone list)');
  assert.ok([...CORE.matchAll(/const MAX_DEPARTED = (\d+);/g)].length >= 2 && /const MAX_DEP = \d+;/.test(CORE));
  // the airport's day, by which a revised number is folded
  const dayKey = new Function(topFn(CORE, 'function fidsLocalDateKey(ts, timeZone) {') + 'return fidsLocalDateKey;')();
  for (const tz of ['America/Moncton', 'America/Toronto', 'America/Vancouver', 'America/St_Johns', 'Asia/Kolkata', 'Pacific/Auckland', 'UTC', undefined, 'Not/AZone']) {
    for (let h = 0; h < 72; h += 0.25) {
      const ts = Date.parse('2026-12-17T00:00:00Z') + h * 3600000;
      assert.equal(localDateKey(ts, tz), dayKey(ts, tz), tz + ' ' + new Date(ts).toISOString());
    }
  }
  // gone rows on top, oldest first, as the boards list them
  const S = (flight, state, ts) => ({ flight, city: 'YUL', ts: now + ts * 60000, rev: null, state, ex: true });
  const spec = [S('AC610', 'delayed', -20), S('AC620', 'arrived', -10), S('AC630', 'scheduled', 30), S('AC600', 'landed', -25)];
  assert.deepEqual(phoneRows(spec, now, 24, 'UTC').map((r) => r.split(' ')[0]), ['AC600', 'AC620', 'AC610', 'AC630']);
});

test('the app keeps one row of one flight, as the boards do', () => {
  const now = Date.parse('2026-12-17T21:00:00Z');
  const T = (m) => now + m * 60000;
  // Air Canada's AC129 sent twice, Scheduled and Departed: Departed, with
  // the other copy's gate
  const two = [{ flight: 'AC129', state: 'scheduled', _ts: T(-10), cityIata: 'YYZ', gate: '4', terminal: '' },
    { flight: 'AC129', state: 'departed', _ts: T(-5), cityIata: 'YYZ', gate: '', terminal: 'B', _revTs: T(-2), _stExplicit: true }];
  const bTwo = [{ flight: 'AC129', status: 'scheduled', _sortTs: T(-10), _locIata: 'YYZ', gate: '4', terminal: '' },
    { flight: 'AC129', status: 'departed', _sortTs: T(-5), _locIata: 'YYZ', gate: '', terminal: 'B', _revTs: T(-2), _stExplicit: true }];
  const dedupe = new Function(fnOf('dedupeRows') + 'return dedupeRows;')();
  const p = dedupe(two, 'dep'), b = B._fidsDedupeRows(bTwo, 'dep');
  assert.equal(p.length, 1); assert.equal(b.length, 1);
  assert.deepEqual([p[0].state, p[0].gate, p[0].terminal, p[0]._revTs, p[0]._stExplicit], [b[0].status, b[0].gate, b[0].terminal, b[0]._revTs, b[0]._stExplicit]);
  assert.equal(p[0].state, 'departed');
  // eleven minutes apart, or to another place: two flights
  assert.equal(dedupe([{ flight: 'AC129', _ts: T(0), cityIata: 'YYZ' }, { flight: 'AC129', _ts: T(11), cityIata: 'YYZ' }]).length, 2);
  assert.equal(dedupe([{ flight: 'AC129', _ts: T(0), cityIata: 'YYZ' }, { flight: 'AC129', _ts: T(0), cityIata: 'YUL' }]).length, 2);
  // the ranks are the boards'
  const rank = /const RANK=(\{[\s\S]*?\});/.exec(fnOf('dedupeRows'))[1];
  assert.deepEqual(new Function('return ' + rank)(), new Function(block(CORE, 'var _ROW_STATUS_RANK = {', '\n};') + 'return _ROW_STATUS_RANK;')());
  // a revised number is its flight: AC2040 and AC2040Z on one day, one row
  const now2 = Date.parse('2026-12-17T15:00:00Z');
  const rows = [{ flight: 'AC2040', state: 'scheduled', _ts: now2 + 3600000, cityIata: 'YUL', cityName: '', gate: '', airline: 'AC' },
    { flight: 'AC2040Z', state: 'delayed', _ts: now2 + 3600000, cityIata: 'YUL', cityName: '', gate: '', airline: 'AC' }];
  const out = cardList(rows, 'dep', now2, { la: 24, tz: 'America/Moncton' });
  assert.deepEqual(out.map((f) => f.flight + ' ' + f.state), ['AC2040 delayed']);
});

test('the app reaches as far ahead as the boards do', () => {
  // (the boards' own step, run on a count: _fidsBusyCount stood in)
  const step = new Function('console', 'var LOOKAHEAD_HRS = 0; function _fidsBusyCount(n) { return n; }\n'
    + topFn(CORE, 'function _fidsSetLookahead(depRaw, arrRaw) {') + '\nreturn (n) => { _fidsSetLookahead(n); return LOOKAHEAD_HRS; };')(QUIET);
  for (let n = 0; n <= 120; n++) assert.equal(busy.lookaheadHrs(n), step(n), 'flights ' + n);
  // counted off both directions as they came, as the boards count them
  const realNow = Date.now;
  try {
    const NOW = Date.parse('2026-12-17T12:00:00Z');
    Date.now = () => NOW;
    const leg = (h) => ({ scheduledTime: { local: new Date(NOW + h * 3600000).toISOString().slice(0, 16).replace('T', ' ') + 'Z' } });
    for (const [nd, na] of [[5, 5], [15, 10], [30, 25], [60, 0], [0, 49]]) {
      const dep = [], arr = [];
      for (let i = 0; i < nd; i++) dep.push({ departure: leg((i % 17) - 4) });
      for (let i = 0; i < na; i++) arr.push({ arrival: leg((i % 17) - 4) });
      assert.equal(busy.busyCount({ departures: dep }, { arrivals: arr }), B._fidsBusyCount({ departures: dep }, { arrivals: arr }));
      const want = B.lookahead({ departures: dep }, { arrivals: arr });
      busy.lookaheadFor('YYZ', 'arr', arr);
      assert.equal(busy.lookaheadFor('YYZ', 'dep', dep), want, nd + ' / ' + na);
    }
  } finally { Date.now = realNow; }
  // the page counts the list as it came, and the list is cut by it
  const fd = fnOf('fetchDir');
  assert.match(fd, /let raw=[^\n]*\n[^\n]*\n[\s\S]*?const _la=typeof lookaheadFor==='function'\?lookaheadFor\(ap,dir,raw\):24;/);
  assert.match(fd, /return cardList\(all,dir,Date\.now\(\),\{la:_la,tz:TZ\[ap\]\}\);/);
  // every row the feed sent reaches the rank-aware dedupe: none is dropped
  // first by its number and time (the first of two copies stood)
  assert.doesNotMatch(fd, /raw=raw\.filter\(/);
  assert.match(fd, /let all=raw\.map\(x=>adbToCard\(x,dir,_aheadMs,ap,raw\)\)/);
});

// ── 6. THE WORDS ───────────────────────────────────────────────────────────
test('the app says every status in the boards\' word, in all nine languages', () => {
  const KEY = new Function((APP.match(/^const APP_KEY=\{[^\n]*\};/m) || [''])[0] + '; return APP_KEY;')();
  const ST = new Function((APP.match(/^const ST_WORD=\{[\s\S]*?\};/m) || [''])[0] + '; return ST_WORD;')();
  const word = new Function('BoardStrings', 'let lang = "en";\n' + block(CORE, 'const SS = {', '\n};') + '\n'
    + topFn(CORE, 'function _ssEntry(k) {') + block(CORE, 'const SL = k => {', '\n};') + '\n' + topFn(CORE, 'function _statusWord(k) {')
    + '\nreturn (k, l) => { lang = l; return _statusWord(k); };')(BS);
  const states = Object.keys(ST);
  assert.ok(states.length >= 14, states.join(' '));
  for (const st of states) {
    assert.ok(KEY[ST[st][0]], st + ': its word comes from js/board-strings.js');
    for (const L of BS.LANGS) {
      const want = word(st, L);
      assert.ok(want, st + ' in ' + L + ': the boards have a word');
      assert.equal(BS.bs(KEY[ST[st][0]], L), want, st + ' in ' + L);
    }
  }
  assert.equal(BS.LANGS.length, 9);
});
