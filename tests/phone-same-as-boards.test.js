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
// fids-core.js, beside the app's over the same inputs. A list is made by
// the whole board (fids-core.js and the scripts it reads first, run as the
// page runs them: scripts/names/airport-list.js board()), from the feed's
// rows to render()'s and renderMobile()'s lists, beside the app's own steps
// from the same rows (fetchDir's), on rows drawn from a seeded generator.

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
  topFn(CORE, 'function _adbClaimAheadMs(list, mode) {'),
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
    + ' _fidsCollapseRevisions, _fidsBusyCount, renderList, claimAhead: _adbClaimAheadMs,'
    + ' lookahead(d, a) { _fidsSetLookahead(d, a); return LOOKAHEAD_HRS; } };',
].join('\n'));
const B = BOARD({ AIRCRAFT_IMG_MISSING: {}, AIRPORT_COORDS: COORDS_WIN.AIRPORT_COORDS }, QUIET);

// THE WHOLE BOARD, its clock held (__NOW): fetchLive's steps (the lookahead
// from both directions, mapADB, _fidsCollapseRevisions by the airport's
// day), then the lists render() and renderMobile() draw from them, lifted
// from their functions and run in the board's own context; and mapADB's
// reading of a far end by its name, lifted the same way
const RB = require('../scripts/names/airport-list.js').board(ROOT);
vm.runInContext('var __NOW = 0; Date.now = function () { return __NOW || new Date().getTime(); };\n'
  + 'function __renderList(all) { const nowTs = Date.now();\n'
  + block(CORE, 'const MAX_DEPARTED = ', 'const flights = [...departed, ...upcoming];') + '\nreturn flights; }\n'
  + 'function __renderMobileList(allRaw) { const nowTs = Date.now();\n'
  + block(CORE, 'const MAX_DEP = ', 'const all = [...departed, ...upcoming];') + '\nreturn all; }\n'
  + 'function __lists(dep, arr, mode, tz) { _fidsSetLookahead(dep, arr);\n'
  + '  const rows = _fidsCollapseRevisions(mapADB(mode === "dep" ? dep : arr, mode), tz);\n'
  + '  return { la: LOOKAHEAD_HRS, rows: rows, render: __renderList(rows), mobile: __renderMobileList(rows) }; }\n'
  + 'function __farOfName(cityName) { let locIata = "";\n'
  + between(CORE, '    if (!locIata && cityName) {', '    let locName=formatCityIata(') + '\nreturn locIata; }', RB);
const atNow = (now, fn) => { RB.__NOW = now; try { return fn(); } finally { RB.__NOW = 0; } };

// the app's far end by its name (the boards' tables and functions, folded),
// on the page's own FIDS_SHARED_CITY (js/shared-names.js)
const SHARED = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(WEB, 'js', 'shared-names.js'), 'utf8'), SHARED);
const FAR = block(APP, 'const FAR_CITY_FIRST=', '\nconst FAR_SEEN=new Map();') + '\n' + fnOf('farCode');
const PF = new Function('window', FAR + '\nreturn { FAR_CITY_FIRST, FAR_CITY, FAR_CITY_FRENCH, FAR_CITY_V24066, FAR_CITY_FR_V24066,'
  + ' FAR_AP_FOLDED, FAR_AP, FAR_AP_LIST, FAR_NAME_ALIAS, FAR_RENAMED, farOfName, farCode,'
  + ' index() { farIataFromName("xxx"); return { I: FAR_NAME_INDEX, S: FAR_SECOND }; } };')({ FIDS_SHARED_CITY: SHARED.window.FIDS_SHARED_CITY });
// the word's margins and nearest day, as the app holds them
const CLAIM = block(APP, 'const CLAIM_AHEAD_TIMED_MS = ', ';\n') + block(APP, 'const CLAIM_AHEAD_UNTIMED_MS = ', ';\n') + fnOf('nearestDayTs');

const AT = APP.indexOf('// ── THE AIRCRAFT, AS THE BOARDS NAME AND DRAW IT');
const PHONE_AC = APP.slice(AT, APP.indexOf('\nfunction fmtDur', AT));
const P = new Function(PHONE_AC + '\nreturn { ACTYPE, acType, acName, acEngine, acRougeEq, acSane, acPaths, acPlane, liveryImg };')();
const PHONE_WIN = { AIRPORT_COORDS: COORDS_WIN.AIRPORT_COORDS, FIDS_EARTH_PLACES: EARTH, FIDS_SHARED_CITY: SHARED.window.FIDS_SHARED_CITY };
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
const PHONE_FEED = new Function('window', 'REGIONAL_FAM', 'AIRLINE', 'BRAND', 'REGIONAL_OP', 'wmUrls',
  'const _CODE_CUT=Object.create(null), _CODE_SENT=Object.create(null);\n' + PHONE_ICAO + FAR + CLAIM + fnOf('wxPlaceAt')
  + fnOf('adbHHMM') + fnOf('inferOperator') + fnOf('claimAheadMs') + fnOf('adbToCard')
  + '\nreturn { adbToCard, claimAheadMs };')(PHONE_WIN, {}, AIRLINE, {}, {}, () => null);
const adbToCard = PHONE_FEED.adbToCard;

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
  // G 3 — mapADB's own cut, which the app's list makes (cardList): the
  // trail behind, the lookahead ahead
  // (v24312 - or an hour past the new time of a flight later than that)
  assert.ok(CORE.includes('    if(nowTs-schedTs>(kept===true?30:DEPART_TRAIL_HRS)*3600000&&!(kept!==true&&_adbLateStill(f,mode,schedTs,nowTs)))return null;\n'
    + '    if(schedTs-nowTs>LOOKAHEAD_HRS*3600000)return null;\n'), 'mapADB\'s cut has changed: change cardList\'s with it');
  assert.match(fnOf('cardList'), /all\.filter\(f=>!f\._ts\|\|\(\(now-f\._ts<=DEPART_TRAIL_HRS\*3600000\|\|\(f\._revTs&&now-f\._revTs<=60\*60000\)\)&&f\._ts-now<=la\)\)/);
  // G 2 — the word's margins and its nearest day
  sameCode(topFn(CORE, 'function _adbNearestDayTs(ts, refTs) {'), fnOf('nearestDayTs'), { _adbNearestDayTs: 'nearestDayTs' }, 'nearestDayTs');
  for (const k of ['TIMED', 'UNTIMED']) {
    const b = new RegExp('var _ADB_CLAIM_AHEAD_' + k + '_MS = ([^;]+);').exec(CORE)[1];
    const a = new RegExp('\\nconst CLAIM_AHEAD_' + k + '_MS = ([^;]+);').exec(APP)[1];
    assert.equal(tokensOf(a), tokensOf(b), 'CLAIM_AHEAD_' + k + '_MS is not _ADB_CLAIM_AHEAD_' + k + '_MS');
  }
  // PA 1 — the far end by its name: the boards' functions, and mapADB's
  // own lines (the lookup, and no row with no place)
  for (const [board, phone] of [['function _cityAsRowsRead(T, W) {', 'farAsRowsRead'], ['function _rowsCity() {', 'farRowsCity'],
    ['function _rowsCityFr() {', 'farRowsCityFr'], ['function _normCityKey(s) {', 'farNameKey'], ['function _cityIndex(tables, seconds) {', 'farNameIndex'],
    ['function _cityIsSecondName(nm) {', 'farIsSecondName'], ['function _rowsCityIs(code, name, cn, fold) {', 'farRowsCityIs']]) {
    sameCode(topFn(CORE, board), fnOf(phone), FAR_NAMES, phone + ' is not the boards\' ' + board);
  }
  // (fids-core.js has two _iataFromCityName: the later one is the one that runs)
  const lastFrom = CORE.lastIndexOf('\nfunction _iataFromCityName(name) {');
  sameCode(CORE.slice(lastFrom + 1, CORE.indexOf('\n}', lastFrom + 1) + 2), fnOf('farIataFromName'), FAR_NAMES, 'farIataFromName');
  sameCode(between(CORE, '    if (!locIata && cityName) {', '    let locName=formatCityIata('),
    between(topFn(APP, 'function farOfName(cityName) {'), '  if (!locIata && cityName) {', '\n  return locIata;'), FAR_NAMES, 'farOfName is not mapADB\'s own lookup');
  sameCode(block(CORE, '    if (!locIata && (!cityName || ', ') return null;'), block(fnOf('adbToCard'), '  if (!_far && (!_farNm || ', ') return null;'),
    { locIata: '_far', cityName: '_farNm' }, 'a row with no place');
});

// v24297 - the page of a gate reads the move the worker saw (the row's _gt)
// with the gate screens' own check: fids-core.js _gcGate and
// fidsServedGateMove, copied token for token, with the card's _ts for the
// row's _sortTs and the hours of the phone's list for LOOKAHEAD_HRS
test('the page of a gate reads the move the worker saw with the boards\' own check', () => {
  const REN = { _GATE_MOVE_V: 'GATE_MOVE_V', _gcGate: 'gcGate', _gtSrc: '_gt', _sortTs: '_ts', LOOKAHEAD_HRS: 'hrs', fidsServedGateMove: 'servedGateMove' };
  sameCode(topFn(CORE, 'function _gcGate(g) {'), topFn(APP, 'function gcGate(g) {'), REN, 'gcGate is not the boards\' _gcGate');
  const board = topFn(CORE, 'function fidsServedGateMove(f, cur) {'), phone = topFn(APP, 'function servedGateMove(f, cur, hrs) {');
  assert.ok(board.startsWith('function fidsServedGateMove(f, cur) {\n'), 'the boards\' header');
  assert.ok(phone.startsWith('function servedGateMove(f, cur, hrs) {\n'), 'the app\'s header: the hours of its list beside');
  const body = (fn) => fn.slice(fn.indexOf('{\n'));
  sameCode(body(board), body(phone), REN, 'servedGateMove is not the boards\' fidsServedGateMove');
  assert.equal(/\nconst GATE_MOVE_V = (\d+);\n/.exec(APP)[1], /\nvar _GATE_MOVE_V = (\d+);\n/.exec(CORE)[1], 'one version of the rules');
  // the card keeps the field exactly when mapADB keeps it (fidsGateMoveSource)
  assert.ok(topFn(CORE, 'function fidsGateMoveSource(row, f, mode) {').includes("if (!row || mode !== 'dep' || !g || typeof g !== 'object' || Array.isArray(g)) return;"));
  assert.match(fnOf('adbToCard'), /\n {4}_gt:\(dir==='dep'&&f\._gt&&typeof f\._gt==='object'&&!Array\.isArray\(f\._gt\)\)\?f\._gt:null\n {2}\};/);
  // and the hours of its list are the ones the page reads (plNote, fetchDir)
  assert.match(fnOf('fetchDir'), /plNote\(ap,dir,all,_la\);/);
  assert.match(fnOf('plNote'), /\{names:names,down:\[\],la:la\}/);
  // run beside each other on the same fields, they agree
  const B = new Function('LOOKAHEAD_HRS', topFn(CORE, 'function _gcGate(g) {') + 'var _GATE_MOVE_V = 1;\n' + board + 'return fidsServedGateMove;');
  const Pm = new Function(topFn(APP, 'function gcGate(g) {') + 'const GATE_MOVE_V = 1;\n' + phone + 'return servedGateMove;')();
  const T = Date.UTC(2026, 11, 26, 15, 0);
  const fields = [null, 'x', [], { v: 1, d: 'dep', g: '5', l: ['4'], t: [T - 600000], at: T - 600000 },
    { v: 1, d: 'dep', g: '5', l: ['3', '4'], t: [T - 30 * 3600000, T - 600000], at: T - 600000 },
    { v: 1, d: 'dep', g: '5', l: ['4'], t: [T - 20 * 3600000], at: T - 20 * 3600000 },
    { v: 2, d: 'dep', g: '5', l: ['4'], t: [T], at: T }, { v: 1, d: 'arr', g: '5', l: ['4'], t: [T], at: T },
    { v: 1, d: 'dep', g: '5', l: ['5'], t: [T], at: T }, { v: 1, d: 'dep', g: '5', l: [' 4'], t: [T], at: T },
    { v: 1, d: 'dep', g: '5', l: ['4', '4'], t: [T, T], at: T }, { v: 1, d: 'dep', g: '5', l: ['4'], t: [T], at: T + 1 }];
  let n = 0;
  for (const hrs of [12, 18, 24]) for (const gt of fields) for (const cur of ['5', '6', '']) {
    const want = B(hrs)({ _gtSrc: gt, _sortTs: T + 3600000 }, cur);
    assert.deepEqual(Pm({ _gt: gt, _ts: T + 3600000 }, cur, hrs), want, JSON.stringify([hrs, gt, cur]));
    if (want) n++;
  }
  assert.ok(n >= 6, 'some fit (' + n + ')');
});

// the boards' names for the far end by its name, as the app names its copies
const FAR_NAMES = { CITY: 'FAR_CITY', CITY_FR: 'FAR_CITY_FRENCH', _CITY_V24066: 'FAR_CITY_V24066', _CITY_FR_V24066: 'FAR_CITY_FR_V24066',
  AP: 'FAR_AP', AP_LIST: 'FAR_AP_LIST', _CITY2IATA_ALIAS: 'FAR_NAME_ALIAS', _IATA_RENAMED: 'FAR_RENAMED', _CITY2IATA: 'FAR_NAME_INDEX',
  _CITY_ROWS: 'FAR_ROWS', _CITY_FR_ROWS: 'FAR_ROWS_FR', _CITY_SECOND: 'FAR_SECOND', _cityAsRowsRead: 'farAsRowsRead', _rowsCity: 'farRowsCity',
  _rowsCityFr: 'farRowsCityFr', _normCityKey: 'farNameKey', _cityIndex: 'farNameIndex', _iataFromCityName: 'farIataFromName',
  _cityIsSecondName: 'farIsSecondName', _rowsCityIs: 'farRowsCityIs' };
// mapADB's two foldings of a name (its _fold, and _normCityKey), the
// boards' own, by which the app's folded tables are compared with theirs
const FOLD = new Function('return ' + /const _fold = (s => String\(s \|\| ''\)[\s\S]*?\.trim\(\));/.exec(between(CORE, '    if (!locIata && cityName) {', '    let locName=formatCityIata('))[1])();
const NKEY = new Function(topFn(CORE, 'function _normCityKey(s) {') + 'return _normCityKey;')();
const KEYFORM = (s) => String(s || '').split(/\s*\/\s*/).map(NKEY).join('/');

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
// the PAL rule to the carrier whose folder paints it, the picture's code
// when the feed names the type only, and (PA 2) the gate's own call of
// aircraftImgTag, whose files the app's picture must try (liveryImg's
// data-ac), the type it is asked by (rawModel) included.
const GATE = new Function('vars', '_opCode', '_equipCd', '_equipNm', 'formatAircraft', 'aircraftCodeToIata', '_rougeLiveryEq', 'AC_EXPRESS_OP',
  'aircraftImgTag',
  'var _acReg = "", _acRegPreVerdict = "", _acImg = "";\n'
  + block(CORE, "if (_opCode === 'PB' && (_equipCd || _equipNm)) {", "if (_opCode === 'PB') _liveryAirline = 'PB';")
  + '\nvar _regTrueImg = "";\n'
  + between(CORE, 'var _imgEq = _regTrueImg || _liveryEq;', "    } catch(e) { _acImg = ''; }")
  + '\nreturn { cd: _equipCd, nm: _equipNm, eq: _imgEq, al: _liveryAirline, img: _acImg };');
const gateOf = (mkt, op, raw) => GATE({ airlineCode: mkt }, op || mkt, raw, raw ? B.formatAircraft(raw) : '',
  B.formatAircraft, B.aircraftCodeToIata, B._rougeLiveryEq, 'ACEX', B.aircraftImgTag);
const filesOf = (img) => (img ? ((/ data-ac="([^"]*)"/.exec(img) || [])[1] || '').split(' ').filter(Boolean) : []);

test('the app applies the gate\'s rules for which aeroplane a flight has', () => {
  let n = 0, pics = 0;
  // (every carrier with a folder of art, and every operator the rules name)
  for (const mkt of [...new Set([...FOLDERS, 'AC', 'WS', 'PD', 'TS', 'HA', 'AS', 'DL', 'F8', 'PB', ''])]) {
    for (const op of ['', 'RV', 'QK', 'ACEX', 'PB', 'WR', 'PD', 'AS', 'HA', 'ZX', 'AC', 'WS']) {
      for (const raw of ['', ...SPELLINGS]) {
        const g = gateOf(mkt, op, raw), p = P.acPlane(mkt, op, raw);
        assert.deepEqual({ cd: p.cd, nm: p.nm, eq: p.eq, al: p.al }, { cd: g.cd || '', nm: g.nm || '', eq: g.eq || '', al: g.al },
          `${mkt} ${op} ${raw}`);
        // the files the gate's own call tries, and the app's picture
        assert.deepEqual(filesOf(P.liveryImg(mkt, raw, '', '', op)), boardList(g.img), `${mkt} ${op} ${raw}: the files`);
        if (g.img) pics++;
        n++;
      }
    }
  }
  assert.ok(n > 40000 && pics > 20000, n + ' compared, ' + pics + ' pictures');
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

// N 1 — A FILE THAT FAILED, AS THE BOARDS REMEMBER IT (aircraftImgTag's
// _markMiss): only a file with an engine suffix, a name made up from the
// type, is remembered while the page is open; a real file that failed once
// (a dropped connection) is asked again the next time the page is drawn.
test('the app remembers a picture that failed as the boards do, and draws one that failed again', () => {
  const m = /var _markMiss = "var _p=this\.getAttribute\('src'\)\.split\('\?'\)\[0\];"\n\s*\+ "if\(\/(.+?)\/i\.test\(_p\)\)/.exec(CORE);
  assert.ok(m, 'the boards\' _markMiss');
  const boardRe = new RegExp(m[1].replace(/\\\\/g, '\\'), 'i');
  const PI2 = new Function(PHONE_AC + '\nreturn { IMG_MISS_RE };')();
  assert.equal(PI2.IMG_MISS_RE.source, boardRe.source, 'IMG_MISS_RE is _markMiss\'s rule');
  assert.equal(PI2.IMG_MISS_RE.flags, 'i');
  // the picture's own handler, run on a picture that fails file by file
  const tag = P.liveryImg('AC', 'Boeing 777-300ER', '', '', '');
  const code = /onerror="([^"]*)"/.exec(tag)[1];
  const files = [(/ src="([^"]*)"/.exec(tag) || [])[1]].concat(((/data-fb="([^"]*)"/.exec(tag) || [])[1] || '').split(' ').filter(Boolean));
  const win = {};
  const el = { _src: files[0], dataset: { fb: files.slice(1).join(' ') }, style: {},
    getAttribute(k) { return k === 'src' ? this._src : null; }, set src(v) { this._src = v; }, get src() { return this._src; } };
  const fire = new Function('window', 'IMG_MISS_RE', code);
  const asked = [el._src];
  for (let i = 0; i < 8 && el.style.display !== 'none'; i++) { fire.call(el, win, PI2.IMG_MISS_RE); if (el.style.display !== 'none') asked.push(el._src); }
  assert.equal(el.style.display, 'none', 'every file failed: no picture');
  assert.ok(asked.length >= 2, asked.join(' '));
  const remembered = Object.keys(win.APP_IMG_MISS || {});
  assert.deepEqual(remembered, asked.filter((f) => boardRe.test(f)), 'only the files with an engine suffix are remembered');
  assert.ok(remembered.length >= 1, 'an engine file failed: ' + asked.join(' '));
  assert.ok(asked.some((f) => !boardRe.test(f)), 'a real file failed too: ' + asked.join(' '));
  // and the next drawing asks the real files again (a remembered one is not)
  const again = (() => {
    const saved = global.window;
    global.window = win;
    try { return P.liveryImg('AC', 'Boeing 777-300ER', '', '', ''); } finally { global.window = saved; }
  })();
  const first = (/ src="([^"]*)"/.exec(again) || [])[1];
  assert.ok(first && !remembered.includes(first), 'drawn again from ' + first);
  // the page keeps a picture across a redraw only while it shows (openFlight)
  const of = topFn(APP, 'function openFlight(i){');
  assert.match(of, /const keepImg=!!\(oldImg&&illus&&oldImg\.getAttribute\('data-ac'\)===illusAc\n\s*&&oldImg\.style\.display!=='none'&&!\(oldImg\.complete&&!oldImg\.naturalWidth\)\);/);
  assert.match(of, /if\(keepImg\)\{const ph=document\.querySelector\('#detailBody \.dt-illus-keep'\);if\(ph\)ph\.replaceWith\(oldImg\);\}/);
  assert.doesNotMatch(fnOf('liveryImg'), /APP_IMG_MISS\[[^\]]*\]=1|m\[this\.getAttribute/, 'every failed file was remembered');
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

test('the app reads the far end of a row as the boards do, a code of four letters too, or a name', () => {
  // the whole board's mapADB, row by row: its far end (_locIata) and who
  // flies the flight (_opCode), or no row at all
  const NOW = Date.parse('2026-12-17T20:00:00Z');
  const t = (iso) => ({ utc: iso + 'Z', local: iso + 'Z' });
  const row = (num, far, ac) => ({ number: num, status: 'Scheduled', airline: { iata: num.slice(0, 2), name: '' },
    departure: { airport: { iata: 'YYZ', icao: 'CYYZ' }, scheduledTime: t('2026-12-17 21:00') },
    arrival: { airport: far, scheduledTime: t('2026-12-18 01:00') }, aircraft: ac ? { model: ac } : undefined });
  const boardRow = (f) => atNow(NOW, () => RB.mapADB({ departures: [f] }, 'dep'))[0] || null;
  const realNow = Date.now;
  let n = 0;
  try {
    Date.now = () => NOW;
    for (const far of [{ iata: 'YVR' }, { icao: 'CYVR' }, { iata: 'CYVR' }, { iata: 'CYVR', icao: 'CYVR' }, { icao: 'CYHZ' },
      { iata: 'YHZ' }, { iata: 'KBOS' }, { icao: 'KMIA' }, { iata: 'TNCA' }, { icao: 'TNCA' }, { iata: 'YFB,YRT,YZF' },
      { iata: 'yyc' }, { icao: 'CYYC' }, { iata: 'MIA' }, { iata: 'NCA' }, {}, { iata: '' }, { iata: 'CPBI' },
      // PA 1 — a far end by its name, or four letters no table reads, with a name
      { name: 'Cancun' }, { iata: 'TNCA', name: 'Aruba' }, { iata: 'EDDF', name: 'Frankfurt' }, { icao: 'EDDF', name: 'Frankfurt' }, { name: 'Toronto' },
      { name: 'Vancouver International Airport' }, { name: 'Montréal-Trudeau International Airport' }, { name: 'Halifax' },
      { municipalityName: 'Halifax' }, { name: 'Unknown' }, { name: 'St. John\'s' }, { name: 'Tenerife' }, { name: 'Paris' },
      { name: 'Nowhere At All' }, { iata: 'CPBI', name: 'West Palm Beach' }]) {
      for (const num of ['AC7653', 'AC8650', 'AC7754', 'WS3050', 'AC1650', 'AC7650']) {
        const f = row(num, far);
        const card = adbToCard(f, 'dep', 0, 'YYZ', [f]), b = boardRow(f);
        const label = num + ' ' + JSON.stringify(far);
        assert.equal(!!card, !!b, label + ': a row on one side only');
        if (b) {
          assert.equal(card._loc, b._locIata, label + ': the far end');
          assert.equal(card.opCode, b._opCode || '', label + ': who flies it');
        }
        n++;
      }
    }
  } finally { Date.now = realNow; }
  assert.ok(n >= 190);
  // Air Canada's A321 from Toronto to Vancouver: nobody's band, and no
  // PAL Dash 8 drawn, however the feed spells Vancouver
  for (const far of [{ iata: 'YVR' }, { icao: 'CYVR' }, { iata: 'CYVR' }, { name: 'Vancouver International Airport' }]) {
    const card = adbToCard(row('AC7653', far, 'Airbus A321'), 'dep', 0, 'YYZ', []);
    assert.equal(card.opCode, '', JSON.stringify(far));
    assert.equal(card.operatedBy, '', JSON.stringify(far));
    const img = P.liveryImg(card.airline, card.aircraft, card.operatedBy, card.reg, card.opCode);
    assert.doesNotMatch(img, /\/aircraft\/PB\//, JSON.stringify(far));
    assert.match(img, /\/aircraft\/AC\/321\.png/, JSON.stringify(far));
  }
  // and to Halifax, inside PAL's 1,900 km, it is PAL's
  assert.equal(adbToCard(row('AC7653', { icao: 'CYHZ' }), 'dep', 0, 'YYZ', []).opCode, 'PB');
  // Air Canada's A321 to Cancun, Aruba (TNCA) and Frankfurt (EDDF in the
  // field for the IATA code), by name: the boards read CUN, AUA and FRA,
  // too far for PAL (the app named
  // PAL, and drew its Dash 8, on all three)
  for (const [far, code] of [[{ name: 'Cancun' }, 'CUN'], [{ iata: 'TNCA', name: 'Aruba' }, 'AUA'], [{ iata: 'EDDF', name: 'Frankfurt' }, 'FRA']]) {
    const card = adbToCard(row('AC7650', far, 'Airbus A321'), 'dep', 0, 'YYZ', []);
    assert.deepEqual([card._loc, card.opCode, card.operatedBy], [code, '', ''], JSON.stringify(far));
    assert.doesNotMatch(P.liveryImg(card.airline, card.aircraft, card.operatedBy, card.reg, card.opCode), /\/aircraft\/PB\//, JSON.stringify(far));
  }
});

test('the app holds the boards\' tables of names for a far end, folded as the boards read them', () => {
  const T = (n) => RB.__table(n);
  const entries = (o) => Object.keys(o).map((k) => [k, o[k]]);
  assert.deepEqual(entries(PF.FAR_CITY_V24066), entries(T('_CITY_V24066')), '_CITY_V24066');
  assert.deepEqual(entries(PF.FAR_CITY_FR_V24066), entries(T('_CITY_FR_V24066')), '_CITY_FR_V24066');
  assert.deepEqual(entries(PF.FAR_NAME_ALIAS), entries(T('_CITY2IATA_ALIAS')), '_CITY2IATA_ALIAS');
  assert.deepEqual(entries(PF.FAR_RENAMED), entries(T('_IATA_RENAMED')), '_IATA_RENAMED');
  // CITY_FR and AP_LIST: the letters of each name and of its second name
  const FR = T('CITY_FR');
  assert.deepEqual(entries(PF.FAR_CITY_FRENCH), Object.keys(FR).map((k) => [k, KEYFORM(FR[k])]), 'CITY_FR');
  assert.deepEqual(PF.FAR_AP_LIST.map((a) => [a.c, a.n]), Array.from(T('AP_LIST'), (a) => [a.c, KEYFORM(a.n)]), 'AP_LIST');
  // AP: each name as _fold reads it
  const AP = T('AP');
  assert.deepEqual(Object.keys(PF.FAR_AP), Object.keys(AP), 'AP');
  for (const k of Object.keys(AP)) {
    assert.equal(PF.FAR_AP_FOLDED[k], FOLD(AP[k].name).toLowerCase().replace(/ /g, '_'), 'AP ' + k);
    assert.equal(FOLD(PF.FAR_AP[k].name), FOLD(AP[k].name), 'AP ' + k);
  }
  // CITY: the page's FIDS_SHARED_CITY, every code of the boards' CITY with
  // its name, and the codes the boards read first put first
  const C = T('CITY');
  assert.deepEqual(Object.keys(PF.FAR_CITY).sort(), Object.keys(C).sort(), 'CITY: the codes');
  for (const k of Object.keys(C)) assert.equal(FOLD(PF.FAR_CITY[k]), FOLD(C[k]), 'CITY ' + k);
  const firstOf = (o) => { const m = {}; for (const k of Object.keys(o)) { const f = FOLD(o[k]); if (!(f in m)) m[f] = k; } return m; };
  const want = firstOf(C), shared = firstOf(SHARED.window.FIDS_SHARED_CITY), first = [];
  for (const f of Object.keys(want)) if (shared[f] !== want[f]) first.push(want[f]);
  assert.deepEqual(PF.FAR_CITY_FIRST, first, 'FAR_CITY_FIRST: the codes FIDS_SHARED_CITY lists after another of the same name');
  assert.deepEqual(firstOf(PF.FAR_CITY), want, 'CITY: the first code of each name');
  // the name index the boards build from them
  RB.__table('_iataFromCityName')('xxx');
  const ix = PF.index();
  // (the board's objects are of its own context: compared as plain data)
  const plain = (x) => JSON.parse(JSON.stringify(x));
  assert.deepEqual(plain(ix.I), plain(T('_CITY2IATA')), 'the name index (_CITY2IATA)');
  assert.deepEqual(plain(ix.S), plain(T('_CITY_SECOND')), 'the second names (_CITY_SECOND)');
});

test('the app reads a far end from its name as mapADB reads it, for every name the boards hold', () => {
  const T = (n) => RB.__table(n);
  const names = new Set();
  const C = T('CITY'), FR = T('CITY_FR'), AP = T('AP');
  for (const k of Object.keys(C)) names.add(C[k]);
  for (const k of Object.keys(FR)) names.add(FR[k]);
  for (const k of Object.keys(AP)) names.add(AP[k].name);
  for (const a of T('AP_LIST')) names.add(a.n);
  for (const k of Object.keys(T('_CITY_V24066'))) names.add(T('_CITY_V24066')[k]);
  for (const nm of [...names]) {
    names.add(nm + ' International Airport');
    names.add(String(nm).toLowerCase());
    const w = String(nm).split(' ');
    if (w.length > 1) { names.add(w[0] + ' - ' + w.slice(1).join(' ')); names.add(w[0]); }
  }
  for (const nm of ['Cancun', 'Aruba', 'Frankfurt', 'Tenerife', 'London', 'Paris', 'Sydney', 'Melbourne', 'Washington', 'New York',
    'Philadelphie', 'Mexico', 'Gulfport-Biloxi', 'Raleigh/Durham', 'Unknown', '', 'xx', 'Toronto - Pearson', 'Montreal - Trudeau']) names.add(nm);
  // (each side reads a name against every row of its tables: one name in
  // eight of these, about 1,300, and the hard ones above all)
  const HARD = new Set(['Cancun', 'Aruba', 'Frankfurt', 'Tenerife', 'London', 'Paris', 'Toronto - Pearson', 'Montreal - Trudeau']);
  const list = [...names].filter((x, i) => i % 8 === 0 || HARD.has(x));
  let n = 0;
  for (const nm of list) { assert.equal(PF.farOfName(nm), RB.__farOfName(nm), JSON.stringify(nm)); n++; }
  assert.ok(n > 1200, n + ' names');
  // the lookup lifted above is mapADB's: a sample of the names through the
  // board's whole mapADB
  const NOW = Date.parse('2026-12-17T20:00:00Z');
  const iso = (ms) => new Date(ms).toISOString().slice(0, 16).replace('T', ' ') + 'Z';
  const sample = list.filter((x, i) => i % 5 === 0 && x);
  const rows = sample.map((nm, j) => ({ number: 'ZZ ' + (1000 + j), status: 'Scheduled', airline: { iata: 'ZZ', name: 'Zed' },
    departure: { airport: { iata: 'YQM' }, scheduledTime: { utc: iso(NOW + j * 60000), local: iso(NOW + j * 60000) } },
    arrival: { airport: { name: nm }, scheduledTime: { utc: iso(NOW + j * 60000 + 3600000), local: iso(NOW + j * 60000 + 3600000) } } }));
  const out = atNow(NOW, () => RB.mapADB({ departures: rows }, 'dep'));
  const by = {};
  for (const r of out) by[r.flight] = r._locIata;
  let m = 0;
  sample.forEach((nm, j) => { const k = 'ZZ' + (1000 + j); if (k in by) { assert.equal(PF.farOfName(nm), by[k], JSON.stringify(nm)); m++; } });
  assert.ok(m > 200, m + ' through mapADB');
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
    // G 2 — a feed's own clock-timed claim (_claimTimed: feed-router.js
    // marks a touchdown or takeoff it read as the revised time), which the
    // boards hold to their timed margin; and a new time 12 to 22 hours off
    // its schedule, which the nearest day moves (or not) by a day
    for (const dir of ['dep', 'arr']) {
      for (const st of ['', 'Scheduled', 'Delayed', 'Departed', 'EnRoute', 'Approaching', 'Active', 'Arrived', 'Landed', 'Cancelled']) {
        for (let s = -180; s <= 180; s += 20) {
          const sched = NOW + s * M;
          for (const kind of ['revisedTime', 'predictedTime', 'runwayTime']) {
            for (const d of [-25, -21, -19, 0, 15, 19, 21, 25, 29, 31, 45, 60, 85, 89, 91, 95,
              13 * 60, -13 * 60, 15 * 60, -15 * 60, 17 * 60 + 30, -17 * 60 - 30, 20 * 60, -20 * 60, 22 * 60, -22 * 60,
              12 * 60 + 25, -12 * 60 - 25, 23 * 60 + 40, -23 * 60 - 40]) {
              for (const timed of [false, true]) {
                for (const aheadMs of [0, 20 * M, 90 * M]) {
                  const here = { airport: { iata: 'YYZ' }, scheduledTime: time(sched) };
                  here[kind] = time(sched + d * M);
                  const other = { airport: { iata: 'ATL' }, scheduledTime: time(sched + 2 * H) };
                  const f = { number: 'DL 1234', status: st, airline: { iata: 'DL', name: 'Delta' } };
                  if (timed) f._claimTimed = true;
                  if (dir === 'dep') { f.departure = here; f.arrival = other; } else { f.arrival = here; f.departure = other; }
                  const want = B.adbStatus(f, dir, sched, NOW, aheadMs);
                  assert.equal(adbToCard(f, dir, aheadMs, 'YYZ', [f]).state, want, [dir, st, s, kind, d, timed, aheadMs].join(' '));
                  n++;
                }
              }
            }
          }
        }
      }
    }
    // the margin a list earns (claimAheadMs, the boards' _adbClaimAheadMs):
    // eight or more moved, three in four of them timed
    const margins = new Set();
    const mk = (k, timedN, stamp) => {
      const list = [];
      for (let i = 0; i < k; i++) {
        const sched = NOW - (i + 1) * 20 * M;
        const leg = { airport: { iata: 'YYZ' }, scheduledTime: time(sched) };
        if (i < timedN) leg.runwayTime = time(sched + 7 * M + stamp);
        list.push({ number: 'AC ' + (100 + i), status: i % 2 ? 'Departed' : 'Landed', departure: leg, arrival: leg });
      }
      return list;
    };
    for (const dir of ['dep', 'arr']) {
      for (const k of [0, 7, 8, 9, 12]) {
        for (let timedN = 0; timedN <= k; timedN++) {
          for (const stamp of [0, 24 * H, -24 * H, 13 * H, -15 * H, 20 * H]) {
            const list = mk(k, timedN, stamp), want = B.claimAhead(list, dir);
            assert.equal(PHONE_FEED.claimAheadMs(list, dir), want, [dir, k, timedN, stamp].join(' '));
            margins.add(want);
            n++;
          }
        }
      }
    }
    assert.deepEqual([...margins].sort((a, b) => a - b), [20 * M, 90 * M], 'both margins reached');
    // Delta's DL1234, due 23:50 and leaving at 00:40, sent as 00:40 on the
    // 17th: 50 minutes late, never 23 hours early
    const sched = Date.parse('2026-12-18T04:50:00Z');
    const f = { number: 'DL 1234', status: 'Scheduled', airline: { iata: 'DL', name: 'Delta' },
      departure: { airport: { iata: 'YYZ' }, scheduledTime: time(sched), revisedTime: { utc: '2026-12-17 05:40Z', local: '2026-12-17 00:40-05:00' } },
      arrival: { airport: { iata: 'ATL' }, scheduledTime: time(sched + 2 * H) } };
    assert.equal(adbToCard(f, 'dep', 0, 'YYZ', [f]).state, 'delayed');
    assert.equal(B.adbStatus(f, 'dep', sched, NOW, 0), 'delayed');
  } finally { Date.now = realNow; }
  assert.ok(n > 100000, n + ' compared');
});

// ── 5. THE LIST ────────────────────────────────────────────────────────────
const TRAIL = 'const DEPART_TRAIL_HRS = ' + /\nconst DEPART_TRAIL_HRS = (\d+);/.exec(APP)[1] + ';\n';
const cardList = new Function(TRAIL + ['_cityKey', '_fltNum', 'sameFlight', '_appCsLearn', 'oneRowPerFlight', 'rowPlace', 'dedupeRows',
  'collapseRevisions', 'adbFmt', 'localDateKey', 'cardList'].map(fnOf).join('') + 'return cardList;')();
const localDateKey = new Function(fnOf('adbFmt') + fnOf('localDateKey') + 'return localDateKey;')();
// (the feed router's kept copy of a list, which the app reads for the
// other direction before it has asked it: _feedLgLoad, stood in for)
const LG = { kept: {} };
const busy = new Function('_feedLgLoad', fnOf('adbTs') + TRAIL
  + fnOf('busyCount') + fnOf('lookaheadHrs') + 'const BUSY_RAW={};\n' + fnOf('lookaheadFor')
  + 'return { busyCount, lookaheadHrs, lookaheadFor, BUSY_RAW };')((ap, dir, now) => LG.kept[ap + '|' + dir] || null);

test('the app keeps a row as long as the boards do', () => {
  const now = Date.parse('2026-12-17T18:00:00Z');
  const M = 60000;
  let n = 0;
  for (const st of ['scheduled', 'ontime', 'expected', 'delayed', 'early', 'boarding', 'final', 'gateclosed', 'departed',
    'arrived', 'landed', 'active', 'cancelled', 'diverted', '']) {
    for (let off = -300; off <= 60; off += 5) {
      const sched = now + off * M;
      for (const rev of [null, sched + 20 * M, sched + 75 * M, sched + 200 * M, sched - 10 * M]) {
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

// A day at an airport, both directions, the same rows to both sides: the
// whole board's (_fidsSetLookahead, mapADB, _fidsCollapseRevisions, then
// render()'s and renderMobile()'s lists) and the app's fetchDir steps
// (lookaheadFor, claimAheadMs, adbToCard, the day of a row with none,
// cardList). The rows come from a seeded generator (mulberry32): carriers
// in the bands that name a partner, far ends as codes, ICAO codes, four
// letters in the field for the IATA code, several stops, names only;
// every word; new times either side, on their own day, stamped a day off,
// or 12 to 22 hours off; the feed's timed claim; gates and no gates;
// the same flight sent again (to YYZ and to CYYZ, minutes apart, with and
// without its gate) and revised numbers (AC2040Z).
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
const GEN_FARS = [{ iata: 'YUL' }, { icao: 'CYUL' }, { iata: 'CYYZ' }, { iata: 'YYZ', icao: 'CYYZ' }, { iata: 'YHZ' }, { iata: 'YVR' },
  { icao: 'CYVR' }, { iata: 'YYC' }, { iata: 'YOW' }, { iata: 'BOS' }, { iata: 'MIA' }, { iata: 'LAX' }, { iata: 'CUN' }, { name: 'Cancun' },
  { iata: 'TNCA', name: 'Aruba' }, { iata: 'EDDF', name: 'Frankfurt' }, { name: 'Toronto' }, { name: 'Montreal' }, { iata: 'YFB,YRT,YZF' },
  { name: 'Vancouver International Airport' }, { name: 'Halifax Stanfield International Airport' }, { iata: 'YYT' }, { iata: 'PBI' }];
const GEN_CARRIERS = [['AC', 1, 1999], ['AC', 7600, 7699], ['AC', 7700, 7799], ['AC', 7800, 8999], ['AC', 2000, 2099], ['WS', 200, 3999],
  ['PD', 100, 2999], ['DL', 1000, 5999], ['UA', 100, 5999], ['TS', 100, 999]];
const GEN_ST = ['', 'Scheduled', 'Expected', 'OnTime', 'Delayed', 'Early', 'Boarding', 'GateClosed', 'FinalCall', 'Departed', 'EnRoute',
  'Approaching', 'Arrived', 'Landed', 'Cancelled', 'Diverted', 'Unknown'];
function genDay(seed, now, ap) {
  const M = 60000, H = 60 * M;
  const r = mulberry32(seed), pick = (a) => a[Math.floor(r() * a.length)], int = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
  const iso = (ms) => new Date(ms).toISOString().slice(0, 16).replace('T', ' ');
  const time = (ms) => ({ utc: iso(ms) + 'Z', local: iso(ms - 4 * H) + '-04:00' });
  const out = { dep: [], arr: [] }, used = new Set();
  for (const mode of ['dep', 'arr']) {
    const count = int(8, 60);
    for (let i = 0; i < count; i++) {
      const prev = out[mode].length && r() < 0.18 ? pick(out[mode]) : null;
      const base = !prev && out[mode].length && r() < 0.08 ? pick(out[mode]) : null;
      let num, al, far, sched;
      if (base) {
        // a revised number of a flight already listed (AC2040, then AC2040Z)
        num = base.number.replace(/[AZ]$/, '') + pick(['A', 'Z']); al = base.airline.iata;
        far = Object.assign({}, (mode === 'dep' ? base.arrival : base.departure).airport);
        do { sched = Date.parse((mode === 'dep' ? base.departure : base.arrival).scheduledTime.utc.replace(' ', 'T')) + int(-40, 40) * M; }
        while (used.has(sched + '|' + mode));
      } else if (prev) {
        // the same flight again, minutes off, its far end as sent or as an ICAO code
        num = prev.number; al = prev.airline.iata;
        const pf = (mode === 'dep' ? prev.arrival : prev.departure).airport;
        far = r() < 0.3 && pf.iata && /^[A-Z]{3}$/.test(pf.iata) ? { iata: 'C' + pf.iata } : Object.assign({}, pf);
        sched = Date.parse((mode === 'dep' ? prev.departure : prev.arrival).scheduledTime.utc.replace(' ', 'T')) + int(-9, 9) * M;
      } else {
        const [c, lo, hi] = pick(GEN_CARRIERS);
        al = c; num = c + ' ' + int(lo, hi);
        if (r() < 0.06) num += pick(['A', 'Z']);
        far = Object.assign({}, pick(GEN_FARS));
        do { sched = r() < 0.3 ? now - int(0, 45) * M : now + int(-5 * 12, 27 * 12) * 5 * M + int(0, 4) * M; } while (used.has(sched + '|' + mode));
      }
      used.add(sched + '|' + mode);
      const here = { airport: { iata: ap, icao: 'C' + ap }, scheduledTime: time(sched) };
      if (r() < 0.6) here.gate = r() < 0.15 ? '' : String(int(1, 40)) + (r() < 0.3 ? pick(['A', 'B']) : '');
      if (r() < 0.3) here.terminal = pick(['1', '3', 'B']);
      const kind = pick(['', '', 'revisedTime', 'predictedTime', 'runwayTime']);
      if (kind) {
        let d = pick([-30, -6, -5, 0, 4, 6, 20, 50, 120, int(-60, 180)]) * M;
        const k = r();
        if (k < 0.12) d += pick([-1, 1]) * 24 * H;
        else if (k < 0.24) d += pick([-1, 1]) * int(12 * 60 + 1, 22 * 60) * M;
        here[kind] = time(sched + d);
      }
      const other = { airport: far, scheduledTime: time(sched + (mode === 'dep' ? 1 : -1) * int(60, 300) * M) };
      const moved = sched <= now && r() < 0.6;
      const f = { number: num, airline: { iata: al, name: '' },
        status: moved ? pick(mode === 'dep' ? ['Departed', 'EnRoute', 'Cancelled'] : ['Arrived', 'Landed', 'Cancelled']) : pick(GEN_ST) };
      if (r() < 0.1) f._claimTimed = true;
      if (mode === 'dep') { f.departure = here; f.arrival = other; } else { f.arrival = here; f.departure = other; }
      out[mode].push(f);
    }
  }
  return { dep: { departures: out.dep }, arr: { arrivals: out.arr } };
}
// the app's fetchDir, from the feed's list to the list it shows (the
// other direction asked first, as a reader who has opened both)
function phoneDay(day, mode, ap, tz, now, otherFirst) {
  const realNow = Date.now;
  Date.now = () => now;
  try {
    for (const k of Object.keys(busy.BUSY_RAW)) delete busy.BUSY_RAW[k];
    if (otherFirst !== false) {
      const o = mode === 'dep' ? 'arr' : 'dep';
      busy.lookaheadFor(ap, o, o === 'dep' ? day.dep.departures : day.arr.arrivals);
    }
    const raw = mode === 'dep' ? day.dep.departures : day.arr.arrivals;
    const la = busy.lookaheadFor(ap, mode, raw);
    const ahead = PHONE_FEED.claimAheadMs(raw, mode);
    const all = raw.map((x) => adbToCard(x, mode, ahead, ap, raw)).filter((f) => f && f.flight && f.schedTime);
    for (const f of all) if (!f.schedDate && f._ts) f.schedDate = localDateKey(f._ts, tz);
    return { la, list: cardList(all, mode, now, { la, tz }) };
  } finally { Date.now = realNow; }
}
const boardDay = (day, mode, tz, now) => atNow(now, () => RB.__lists(day.dep, day.arr, mode, tz));
const bLine = (r) => [r.flight, r.status, r._sortTs, r._revTs || null, r._locIata || '', r.gate === '—' ? '' : r.gate,
  r.terminal === '—' ? '' : r.terminal, r._opCode || ''].join(' ');
const pLine = (r) => [r.flight, r.state, r._ts, r._revTs || null, r._loc || '', r.gate || '', r.terminal || '', r.opCode || ''].join(' ');

test('the app lists the rows the boards list, in their order, from the same feed', () => {
  let n = 0, gone6 = 0, past2 = 0, dupes = 0, revs = 0, cut = 0, timed = 0, far12 = 0, names = 0, filled = 0;
  const las = new Set();
  for (const now of [Date.parse('2026-12-17T21:07:00Z'), Date.parse('2026-12-18T03:41:00Z')]) {
    for (let seed = 1; seed <= 110; seed++) {
      const day = genDay(seed, now, 'YQM');
      for (const mode of ['dep', 'arr']) {
        const b = boardDay(day, mode, 'America/Moncton', now), p = phoneDay(day, mode, 'YQM', 'America/Moncton', now);
        const label = 'seed ' + seed + ' ' + mode + ' at ' + new Date(now).toISOString();
        assert.equal(p.la, b.la, label + ': the lookahead');
        // (the board's lists are of its own context: read into this one)
        const want = Array.from(b.render, bLine);
        assert.deepEqual(p.list.map(pLine), want, label + ': render()');
        assert.deepEqual(p.list.map(pLine), Array.from(b.mobile, bLine), label + ': renderMobile()');
        n++;
        // what the board's own steps met on the way
        las.add(b.la);
        const past = b.rows.filter((r) => atNow(now, () => RB._fidsBoardRowPlace(r, now)) === 'past').length;
        if (past > 5) gone6++;
        if (past > 1) past2++;
        const raw = mode === 'dep' ? day.dep.departures : day.arr.arrivals;
        const keys = raw.map((f) => f.number);
        if (keys.length - new Set(keys).size > 0) dupes++;
        if (raw.some((f) => /[AZ]$/.test(f.number) && keys.includes(f.number.slice(0, -1)))) revs++;
        if (raw.some((f) => { const t = Date.parse((mode === 'dep' ? f.departure : f.arrival).scheduledTime.utc.replace(' ', 'T'));
          return now - t > 3 * 3600000 || t - now > b.la * 3600000; })) cut++;
        if (raw.some((f) => f._claimTimed)) timed++;
        if (raw.some((f) => { const l = mode === 'dep' ? f.departure : f.arrival, t = l.revisedTime || l.predictedTime || l.runwayTime;
          if (!t) return false; const d = Math.abs(Date.parse(t.utc.replace(' ', 'T')) - Date.parse(l.scheduledTime.utc.replace(' ', 'T')));
          return d > 12 * 3600000 && d < 23 * 3600000; })) far12++;
        if (b.rows.some((r) => r._locIata && !raw.some((f) => { const a = (mode === 'dep' ? f.arrival : f.departure).airport;
          return a.iata === r._locIata; }))) names++;
        if (b.rows.some((r) => r.gate && r.gate !== '—') && raw.some((f, i) => raw.some((g, j) => j > i && g.number === f.number
          && !!(mode === 'dep' ? f.departure : f.arrival).gate !== !!(mode === 'dep' ? g.departure : g.arrival).gate))) filled++;
      }
    }
  }
  // the inputs reach every step: more than five gone (render()'s five),
  // gone rows to order, the three lookaheads, the same flight twice, revised
  // numbers, rows past either cut, timed claims, new times 12 to 22 hours
  // off, far ends read from a name or an ICAO code, a gate on one copy only
  const reached = { n, gone6, past2, las: [...las].sort().join(' '), dupes, revs, cut, timed, far12, names, filled };
  assert.ok(gone6 >= 20 && past2 >= 200 && las.size === 3 && dupes >= 200 && revs >= 20 && cut >= 300 && timed >= 300
    && far12 >= 300 && names >= 300 && filled >= 100, JSON.stringify(reached));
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
  // the page makes its list by these steps
  const fd = fnOf('fetchDir');
  assert.match(fd, /const _aheadMs=claimAheadMs\(raw,dir\);[^\n]*\n\s*let all=raw\.map\(x=>adbToCard\(x,dir,_aheadMs,ap,raw\)\)\.filter\(f=>f&&f\.flight&&f\.schedTime\);/);
  assert.match(fd, /for\(const f of all\)\{ if\(!f\.schedDate&&f\._ts&&TZ\[ap\]\) f\.schedDate=adbFmt\(new Date\(f\._ts\),TZ\[ap\]\)\.slice\(0,10\); \}/);
  // (the boards' fetchLive: the lookahead from both lists, then mapADB and
  // the revised numbers folded by the airport's day)
  // These are fetchLive's own lines, once each and in this order (the
  // lookahead before the cut, both lists folded by the airport's day). The
  // list test above runs the same steps itself, so a change to these lines
  // on the board side must fail here, then be made on the page too.
  const live = topFn(CORE, 'async function fetchLive() {');
  const steps = [
    "_fidsSetLookahead(depRaw, arrRaw);",
    "var _revTz = '';",
    "try { _revTz = (AP[(document.getElementById('apSel') || {}).value] || {}).tz || ''; } catch (e) {}",
    "if (depRaw) data.dep = _fidsCollapseRevisions(mapADB(depRaw, 'dep'), _revTz);",
    "if (arrRaw) data.arr = _fidsCollapseRevisions(mapADB(arrRaw, 'arr'), _revTz);",
  ];
  let last = -1;
  for (const line of steps) {
    const at = live.indexOf(line);
    assert.ok(at >= 0, "fetchLive's step has changed: change the page's with it: " + line);
    assert.equal(live.indexOf(line, at + 1), -1, 'fetchLive has this step twice: ' + line);
    assert.ok(at > last, 'fetchLive has its steps in another order: ' + line);
    last = at;
  }
  assert.equal((live.match(/_fidsSetLookahead\(/g) || []).length, 1, 'fetchLive sets the lookahead once');
  assert.equal((live.match(/_fidsCollapseRevisions\(/g) || []).length, 2, 'fetchLive folds the two lists, and nothing else');
  assert.equal((live.match(/_revTz\s*=/g) || []).length, 2, 'fetchLive sets the airport day only as above');
});

test('the app keeps one row of one flight, as the boards do', () => {
  const NOW = Date.parse('2026-12-17T21:00:00Z');
  const t = (m) => { const iso = new Date(NOW + m * 60000).toISOString().slice(0, 16).replace('T', ' '); return { utc: iso + 'Z', local: iso + 'Z' }; };
  const dep = (num, st, m, far, gate, terminal, rev) => ({ number: num, status: st, airline: { iata: num.slice(0, 2), name: '' },
    departure: { airport: { iata: 'YQM' }, scheduledTime: t(m), gate, terminal, revisedTime: rev == null ? undefined : t(rev) },
    arrival: { airport: far, scheduledTime: t(m + 120) } });
  const both = (rows) => {
    const day = { dep: { departures: rows }, arr: { arrivals: [] } };
    const b = Array.from(boardDay(day, 'dep', 'UTC', NOW).render, bLine), p = phoneDay(day, 'dep', 'YQM', 'UTC', NOW);
    return { b, p: p.list.map(pLine) };
  };
  // G 4 — Air Canada's AC129 sent twice, Scheduled with no gate and
  // Departed at gate 12: one row, Departed, and (mapADB writes a dash for
  // no gate, so the boards fill nothing) no gate
  let r = both([dep('AC 129', 'Scheduled', -10, { iata: 'YYZ' }, undefined, undefined), dep('AC 129', 'Departed', -5, { iata: 'YYZ' }, '12', 'B', -2)]);
  assert.deepEqual(r.p, r.b);
  assert.equal(r.p.length, 1);
  assert.match(r.p[0], /^AC129 departed .* YYZ {3}/, r.p[0]);
  // the other way about: the gate stays
  r = both([dep('AC 129', 'Scheduled', -10, { iata: 'YYZ' }, '4', undefined), dep('AC 129', 'Departed', -5, { iata: 'YYZ' }, undefined, 'B', -2)]);
  assert.deepEqual(r.p, r.b);
  assert.match(r.p[0], /^AC129 departed .* YYZ 4 /, r.p[0]);
  // RW 4 — to YYZ, and again to CYYZ: one flight
  r = both([dep('AC 129', 'Scheduled', -10, { iata: 'YYZ' }, '4'), dep('AC 129', 'Departed', -5, { iata: 'CYYZ' }, '4', undefined, -2)]);
  assert.deepEqual(r.p, r.b);
  assert.equal(r.p.length, 1, r.p.join(' | '));
  // and by name: to Toronto, and again to YYZ
  r = both([dep('AC 129', 'Scheduled', -10, { name: 'Toronto' }, '4'), dep('AC 129', 'Departed', -5, { iata: 'YYZ' }, '4', undefined, -2)]);
  assert.deepEqual(r.p, r.b);
  assert.equal(r.p.length, 1, r.p.join(' | '));
  // eleven minutes apart, or to another place: two flights
  r = both([dep('AC 129', 'Scheduled', 0, { iata: 'YYZ' }, '4'), dep('AC 129', 'Scheduled', 11, { iata: 'YYZ' }, '5')]);
  assert.deepEqual(r.p, r.b);
  assert.equal(r.p.length, 2);
  r = both([dep('AC 129', 'Scheduled', 0, { iata: 'YYZ' }, '4'), dep('AC 129', 'Scheduled', 0, { iata: 'YUL' }, '5')]);
  assert.deepEqual(r.p, r.b);
  assert.equal(r.p.length, 2);
  // a revised number is its flight: AC2040 and AC2040Z on one day, one row
  r = both([dep('AC 2040', 'Scheduled', 60, { iata: 'YUL' }, '3'), dep('AC 2040Z', 'Delayed', 60, { iata: 'YUL' }, '3', undefined, 95)]);
  assert.deepEqual(r.p, r.b);
  assert.deepEqual(r.p.map((x) => x.split(' ').slice(0, 2).join(' ')), ['AC2040 delayed']);
  // the ranks are the boards'
  const rank = /const RANK=(\{[\s\S]*?\});/.exec(fnOf('dedupeRows'))[1];
  assert.deepEqual(new Function('return ' + rank)(), new Function(block(CORE, 'var _ROW_STATUS_RANK = {', '\n};') + 'return _ROW_STATUS_RANK;')());
  // G 4 — what the other copy fills is the boards' _FILL, by the card's
  // names, and where mapADB writes a dash for none the app reads the dash
  const dd = fnOf('dedupeRows');
  const fill = new Function('return ' + /const FILL=(\[[^\]]*\]);/.exec(dd)[1])();
  const bFill = new Function('return ' + /var _FILL = (\[[\s\S]*?\]);/.exec(topFn(CORE, 'function _fidsDedupeRows(rows, mode) {'))[1])();
  const CARD = { gate: 'gate', terminal: 'terminal', _reg: 'reg', _aircraft: 'aircraft', _aircraftCode: 'aircraft', _belt: 'belt',
    _checkIn: null, _callSign: null, _durationMins: null, _actualDepTime: null, _actualArrTime: null, _pushStatus: null };
  for (const k of bFill) assert.ok(Object.prototype.hasOwnProperty.call(CARD, k), k + ': the boards fill a field this test does not place on the card');
  assert.deepEqual(fill, [...new Set(bFill.map((k) => CARD[k]).filter(Boolean))], 'FILL is the boards\' _FILL');
  const none = new Function('return ' + /const NONE_IS=(\{[^}]*\});/.exec(dd)[1])();
  const dash = {};
  for (const k of ['gate', 'terminal']) {
    const m = new RegExp('    const ' + k + "=\\(mode==='dep'\\?f\\.departure\\?\\." + k + ':f\\.arrival\\?\\.' + k + "\\)\\|\\|'([^']*)';").exec(CORE);
    assert.ok(m, 'mapADB\'s ' + k);
    dash[k] = m[1];
  }
  assert.deepEqual(none, dash, 'NONE_IS: what mapADB writes for no gate and no terminal');
  assert.match(dd, /const key=String\(r\.flight\|\|''\)\.toUpperCase\(\)\+'\|'\+String\(r\._loc\|\|r\.cityName\|\|''\)\.toUpperCase\(\);/);
  assert.ok(topFn(CORE, 'function _fidsDedupeRows(rows, mode) {').includes("var ep = String(r._locIata || (mode === 'dep' ? r.dest : r.origin) || '').toUpperCase();"));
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
    for (const [nd, na] of [[5, 5], [15, 10], [30, 25], [60, 0], [0, 49], [10, 12], [40, 12]]) {
      const dep = [], arr = [];
      for (let i = 0; i < nd; i++) dep.push({ departure: leg((i % 17) - 4) });
      for (let i = 0; i < na; i++) arr.push({ arrival: leg((i % 17) - 4) });
      assert.equal(busy.busyCount({ departures: dep }, { arrivals: arr }), B._fidsBusyCount({ departures: dep }, { arrivals: arr }));
      const want = B.lookahead({ departures: dep }, { arrivals: arr });
      for (const k of Object.keys(busy.BUSY_RAW)) delete busy.BUSY_RAW[k];
      busy.lookaheadFor('YYZ', 'arr', arr);
      assert.equal(busy.lookaheadFor('YYZ', 'dep', dep), want, nd + ' / ' + na);
      // RW 5 — the first list of a page, the other direction never asked:
      // the feed router's kept copy of it is counted (never fetched for this)
      for (const k of Object.keys(busy.BUSY_RAW)) delete busy.BUSY_RAW[k];
      LG.kept = { 'YYZ|arr': { asOf: NOW - 60000, out: { arrivals: arr } } };
      assert.equal(busy.lookaheadFor('YYZ', 'dep', dep), want, nd + ' / ' + na + ': the first list, the arrivals kept');
      for (const k of Object.keys(busy.BUSY_RAW)) delete busy.BUSY_RAW[k];
      LG.kept = { 'YYZ|dep': { asOf: NOW - 60000, out: { departures: dep } } };
      assert.equal(busy.lookaheadFor('YYZ', 'arr', arr), want, nd + ' / ' + na + ': the first list, the departures kept');
      // and with none kept, the shown direction alone: never less far
      for (const k of Object.keys(busy.BUSY_RAW)) delete busy.BUSY_RAW[k];
      LG.kept = {};
      assert.ok(busy.lookaheadFor('YYZ', 'dep', dep) >= want, nd + ' / ' + na + ': nothing kept');
    }
  } finally { Date.now = realNow; LG.kept = {}; }
  // the page counts the list as it came, and the list is cut by it
  const fd = fnOf('fetchDir');
  assert.match(fd, /let raw=[^\n]*\n[^\n]*\n[\s\S]*?const _la=typeof lookaheadFor==='function'\?lookaheadFor\(ap,dir,raw\):24;/);
  assert.match(fd, /return cardList\(all,dir,Date\.now\(\),\{la:_la,tz:TZ\[ap\]\}\);/);
  // every row the feed sent reaches the rank-aware dedupe: none is dropped
  // first by its number and time (the first of two copies stood)
  assert.doesNotMatch(fd, /raw=raw\.filter\(/);
  assert.match(fd, /let all=raw\.map\(x=>adbToCard\(x,dir,_aheadMs,ap,raw\)\)/);
  // the kept copy is the feed router's own, under the key it keeps it by
  const FR = fs.readFileSync(path.join(WEB, 'js', 'feed-router.js'), 'utf8');
  assert.match(FR, /\nfunction _feedLgLoad\(iata, dir, now\) \{/);
  assert.match(FR, /_feedLgSave\(iata, dir, out, now\);/);
  assert.match(FR, /function _feedDirOf\(direction\) \{ return direction === 'Departure' \? 'dep' : 'arr'; \}/);
  assert.match(fnOf('lookaheadFor'), /_feedLgLoad\(ap,od,Date\.now\(\)\)/);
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

// ── v24229 — THE TRACKER'S COPIES (phone: tap a flight to follow it) ──────
// The open flight's tracker draws the plane with the boards' map plane art,
// puts its bags on the belt the Moncton boards pick, and says Landed and At
// the gate by the boards' two inbound rules. Each is a copy of the boards'
// code, renamed on the boards' side only.
test('the tracker\'s copies are the boards\' code: the map plane art, the Moncton belt pass, the inbound rules', () => {
  const REN = {
    _MAP_PLANE_DIMS: 'MAP_PLANE_DIMS', _MAP_PLANE_UNKNOWN: 'MAP_PLANE_UNKNOWN', _MAP_PLANE_ART: 'MAP_PLANE_ART',
    _mapPlaneAcArt: 'mapPlaneAcArt', _mapPlaneWsArt: 'mapPlaneWsArt', _mapPlaneTsArt: 'mapPlaneTsArt', _mapPlaneSpecFor: 'mapPlaneSpecFor', _mapPlaneScale: 'mapPlaneScale',
    aircraftCodeToIata: 'acType', AIRCRAFT_LIVERY_BY_REG: 'LIVERY_BY_REG', _aircraftRegKey: 'acRegKey',
    _yqmBagTs: 'yqmBagTs', _yqmLanded: 'yqmLanded', _yqmFlightDay: 'yqmFlightDay', _yqmAssignBelts: 'yqmAssignBelts',
    _b5LandedTs: 'b5LandedTs', fidsLocalDateKey: 'localDateKey',
    fidsInboundHasArrived: 'inboundHasArrived', fidsInboundOnStand: 'inboundOnStand',
  };
  const tables = [
    ['var _MAP_PLANE_DIMS = {', '\n};', 'var MAP_PLANE_DIMS = {'],
    ['var _MAP_PLANE_UNKNOWN = ', ';\n', 'var MAP_PLANE_UNKNOWN = '],
    ['var _MAP_PLANE_ART = {', '\n};', 'var MAP_PLANE_ART = {'],
  ];
  for (const [b, end, p] of tables) sameCode(block(CORE, b, end), block(APP, p, end), REN, p);
  const fns = [
    ['function _aircraftRegKey(reg) {', 'acRegKey'],
    ['function _mapPlaneAcArt(code, rows) {', 'mapPlaneAcArt'],
    ['function _mapPlaneWsArt(code, rows) {', 'mapPlaneWsArt'],
    ['function _mapPlaneTsArt(code, rows) {', 'mapPlaneTsArt'],
    ['function _mapPlaneSpecFor(raw, rows) {', 'mapPlaneSpecFor'],
    ['function _mapPlaneScale(ac, art, lat, zoom) {', 'mapPlaneScale'],
    ['function _b5LandedTs(f) {', 'b5LandedTs'],
    ['function _yqmBagTs(f) {', 'yqmBagTs'],
    ['function _yqmLanded(f) {', 'yqmLanded'],
    ['function _yqmFlightDay(f, tz) {', 'yqmFlightDay'],
    ['function _yqmAssignBelts(rows, o) {', 'yqmAssignBelts'],
    ['function fidsInboundHasArrived(inboundFlight, nowTs) {', 'inboundHasArrived'],
    ['function fidsInboundOnStand(inb) {', 'inboundOnStand'],
  ];
  for (const [b, p] of fns) sameCode(topFn(CORE, b), fnOf(p), REN, p + ' is not the boards\' ' + b);
  // the constants the pass reads, the same values
  for (const c of ['YQM_BELT_MAIN', 'YQM_BELT_OVERFLOW', 'YQM_BELT_MEMO_HRS', 'YQM_BELT_SHARE_MS', 'BIDS_WINDOW_TRAIL_MS']) {
    const rx = new RegExp('\\nvar ' + c + ' = ([^;\\n]+);');
    assert.equal((rx.exec(APP) || [])[1], (rx.exec(CORE) || [])[1], c);
  }
  // which kind of Moncton arrival (mapADB): the same carriers and the same Canadian codes
  const coreSet = (name) => new Function('return ' + (new RegExp('const ' + name + ' = new Set\\((\\[[\\s\\S]*?\\])\\)').exec(CORE) || [])[1])();
  const appList = (name) => new Function('return ' + (new RegExp('\\nconst ' + name + '=(\\[[\\s\\S]*?\\]);').exec(APP) || [])[1])();
  assert.deepEqual(appList('YQM_INTL_CARRIERS').sort(), coreSet('_YQM_INTL_CARRIERS').sort());
  assert.deepEqual(appList('YQM_CA_FALLBACK').sort(), coreSet('_CA_FALLBACK').sort());
  assert.match(CORE, /_isIntl = !isCanadian;/);
  assert.match(CORE, /\/\^Y\[A-Z0-9\]\{2\}\$\/i\.test\(locIata\)/);
  assert.match(fnOf('yqmBeltKind'), /\/\^Y\[A-Z0-9\]\{2\}\$\/i\.test\(loc\)/);
});

// ── v24280 — THE BAND OF THE AIRPORT'S OWN COLOURS ───────────────────────
// The boards wear the header colour of the airport's own colours only while
// the look they resolve is custom (applyAirportConfigToBoard): a look of none
// ('' or no theme) is the usual one there, and the record keeps those colours
// for later. A Colours save of the settings page stores theme '' with them
// kept, so the app read the old band on, where every board had dropped it.
// The boards' resolution of the look is run here as it stands, beside the
// app's brandOf, over records of every kind.
test('the app wears the band of the airport\'s own colours exactly when the boards do', () => {
  const A = topFn(CORE, 'function applyAirportConfigToBoard(iata) {');
  // the header colour is read from the own colours under theme custom alone
  assert.match(A, /\n  if \(_theme === 'custom'\) \{\n    var _cc = _adminCfg && _adminCfg\.customColors;\n    if \(_cc\) \{\n      var st = document\.body\.style;\n      if \(_cc\.hdr\)\s+st\.setProperty\('--fids-banner-bg',\s+_cc\.hdr,\s+'important'\);/);
  assert.equal(A.split('--fids-banner-bg').length, 3, 'set there, and taken off for every other look');
  const look = new Function('V2_AIRPORT_THEME', 'fidsDayNight', '_fidsDayNightTheme', '_fidsRowSetUrl', 'document', 'location', 'URLSearchParams',
    'return function (iata, _adminCfg) { var _userCfg = null;\n' + between(A, '  function _pref(field) {', '\n  // Board languages per airport') + '\n'
    + between(A, '  const _builtin = V2_AIRPORT_THEME[iata]', '  document.body.dataset.fidsLayout') + '\nreturn _theme; };')(
    new Function(block(CORE, 'const V2_AIRPORT_THEME = {', '\n};') + '\nreturn V2_AIRPORT_THEME;')(),
    () => null, () => '', () => null, { body: { dataset: {} } }, { search: '?ap=YQM' }, URLSearchParams);
  const ctx = {};
  vm.runInNewContext(block(APP, 'const BAND_OWN=', ';\n') + block(APP, 'const BAND_SEASON=', ';\n') + fnOf('adbFmt') + fnOf('bandSeasonOn')
    + fnOf('_wcr') + fnOf('bandOk') + fnOf('brandOf') + ';this.brandOf=brandOf;', ctx);
  const OWN = { rowOdd: '#004880', rowEven: '#8abcea', bg: '#474747', text: '#e1e1f9', hdr: '#5a1f7a', hdrText: '#ffffff', accent: '#2cb8d3' };
  const SET = { way: 'complement', option: 'strong', from: '#004880', logo: 'https://x/l.svg', odd: '#0b3a66', even: '#0e4a80', head: '#0b3a66', words: '#ffffff', touch: '#f28c00', touch2: '#f28c00', line: ['#f28c00'] };
  const records = [
    { theme: 'custom', customColors: OWN },
    { theme: '', customColors: OWN, rowColours: SET, rowPalette: '' },   // a Colours save
    { theme: '', customColors: OWN }, { customColors: OWN }, { theme: null, customColors: OWN },
    { theme: 'mist', customColors: OWN }, { theme: 'tus-teal-deep', customColors: OWN }, { theme: 'navy', customColors: OWN },
    { theme: 'custom' }, { theme: 'custom', customColors: { ...OWN, hdr: '' } }, { theme: '', rowColours: SET }, {},
  ];
  const winter = new Date('2026-12-20T16:00:00Z');   // (no Acadian red in Moncton)
  let worn = 0;
  for (const code of ['YQM', 'YUL', 'SYD']) {
    for (const rec of records) {
      const theme = look(code, rec), band = theme === 'custom' ? ((rec.customColors && rec.customColors.hdr) || '') : '';
      assert.equal(ctx.brandOf(code, rec, winter).band, band, code + ' ' + JSON.stringify(rec).slice(0, 90) + ': the boards resolve ' + theme);
      if (band) worn++;
    }
  }
  assert.equal(worn, 3, 'the own band, where the boards wear it');
});
