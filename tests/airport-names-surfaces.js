'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// EVERY SCREEN THAT PRINTS THE PLACE AT THE OTHER END OF A FLIGHT, AS THE
// BOARD'S OWN CODE PRINTS IT (shared by tests/airport-names.test.js and
// tests/airport-names-guard.test.js; not a test file of its own)
//
// The board is the whole fids-core.js, run in a page of its own with the
// scripts the pages load before it (scripts/names/airport-list.js board).
// The lines a gate prints a place with are cut from its source and run
// there, so what is held is the board's code, not a copy of it. The
// companion app's place names are its own functions, cut from app.html.
// ═══════════════════════════════════════════════════════════════════════════

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const JS = path.join(ROOT, 'fids-current', 'js');
const CORE = fs.readFileSync(path.join(JS, 'fids-core.js'), 'utf8');
const APP = fs.readFileSync(path.join(ROOT, 'fids-current', 'app.html'), 'utf8');
// the word's margins and its nearest day, which adbToCard and claimAheadMs
// read (app.html copies them from the boards: tests/phone-same-as-boards)
const APP_CLAIM = (APP.match(/\nconst CLAIM_AHEAD_TIMED_MS = [^\n]*\nconst CLAIM_AHEAD_UNTIMED_MS = [^\n]*\n/) || [''])[0];
const LIST = require(path.join(ROOT, 'scripts', 'names', 'airport-list.js'));
const BS = require(path.join(JS, 'board-strings.js'));

// ── the gate's own lines, cut from fids-core.js ────────────────────────────

const cut = (a, b, whole) => { const i = CORE.indexOf(a), j = CORE.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return CORE.slice(i, whole ? j + b.length : j); };
const blockOf = (head) => { const i = CORE.indexOf(head); assert.ok(i >= 0, head); let d = 0, j = CORE.indexOf('{', i); for (; j < CORE.length; j++) { if (CORE[j] === '{') d++; else if (CORE[j] === '}' && --d === 0) break; } return CORE.slice(i, j + 1); };
const line = (re) => { const m = re.exec(CORE); assert.ok(m, String(re)); return m[1]; };
const GATE_SRC = [
  // the rail's Destination shelf (the gate printed 'Rih' here, and 'Cps')
  'var __railDest = function (locIata, currentFlight) {', cut("      var _destCityName = '';", '      var _destCityHtml = '), ' return _destCityName; };',
  // the boarding row's Destination
  'var __boardDest = function (locIata, currentFlight) {', cut("    var _bDest = '';", '    // v23688 — the code the destination badge wears while boarding'), ' return _bDest; };',
  // the Your Aircraft line's origin
  'var __aircraftFrom = function (_origIata, _ib) {', cut('      // Origin display: "Calgary (YYC)"', 'var _origDisplay = '), ' return _origCity; };',
  // the inbound panel's origin
  'var __inboundFrom = function (inboundFlight) {', cut("    var _fromIata = inboundFlight._locIata || '';", "    } catch(e) { _fromCity = inboundFlight.origin || ''; }", true), ' return _fromCity; };',
  // the phone gate: its destination and its inbound origin, through its own city cleaner
  'var __phone = function (loc, locIata, currentFlight, _inb) {', blockOf('  function _cleanCity(s){'),
  "  var dest = tc(loc || currentFlight.dest || currentFlight._locCity || '—'), destIata = locIata || currentFlight._locIata || '';",
  cut('  var _destAmWhere = false;', "  var _destCity = _cleanCity(dest, _destAmWhere) || destIata || '—';", true),
  cut("      var _fromIata = _inb._locIata || '';", "      if (typeof _cityAp === 'function') _fromCity = _cityAp(_fromCity, _fromIata);", true),
  ' return { dest: _destCity, from: _fromCity }; };',
  // the 3D map's place names (_map3dFlightCtx)
  'var __map3dCity = function (ia) {', cut('    var cityOf = function (ia) {', '    var _hav = function (a, b) {'), ' return cityOf(ia); };',
  // the gate's photo search (a query, never a print)
  'var __photo = function (locIata) { return ' + line(/var cityName = (CITY\[locIata\] \|\| _cityForIata\(locIata, true\) \|\| '');\n  if \(cityName\) \{\n    var ov = await fetchOpenversePhoto/) + '; };',
  // the weather card's title
  'var __wxCard = function (dest) { var city = ""; ' + line(/\n(    try \{ city = \(typeof CITY !== 'undefined' && CITY\[dest\]\)[^\n]*\n    if \(typeof tc === 'function'\) \{ try \{ city = tc\(city\); \} catch \(e2\) \{\} \})/) + ' return city; };',
  // the departures and arrivals row (render)
  'var __row = function (f, isDep, lang) {', cut('    const loc       = isDep ? f.dest : f.origin;', '    // v23925 — the row as shown (_fidsShownRow)'), '  return cityDisp; };',
  // the hotels panel of a row on the phone board (renderHeroHotelsAsync): the one name of its
  // heading and its empty line, in the language of the board
  'var __stays = function (f) { ' + line(/\n    (const _named = [^\n]*;\n    const cityName = _named [^\n]*;)/) + ' return cityName; };',
  // the ads that print the destination
  'var __adVideo = function (destIata, cf) { ' + line(/\n  (var destCity = \(typeof CITY !== 'undefined' && CITY\[destIata\]\) [^\n]*;)/) + ' return tc(destCity); };',
  'var __adHotel = function (destIata, cf) { var destCity = ""; ' + line(/\n      (destCity = \(typeof CITY !== 'undefined' && CITY\[destIata\]\) [^\n]*;)/) + ' return tc(destCity); };',
  'var __adFull = function (_gIata) { var _gCity = ""; ' + line(/\n      (_gCity = \(typeof CITY !== 'undefined' && CITY\[_gIata\]\)\n[^;]*;)/) + ' return tc(_gCity); };'
].join('\n');
const GATED = new WeakSet();
const gate = (B) => { if (!GATED.has(B)) { vm.runInContext(GATE_SRC, B); GATED.add(B); } return B; };

// ── feed rows, as the feeds send them (the AeroDataBox shape) ──────────────

// an hour from now (mapADB keeps a window around now)
const FLIGHT_AT = new Date(Math.floor(Date.now() / 3600000) * 3600000 + 3600000).toISOString().slice(0, 16).replace('T', ' ') + 'Z';
const feedRow = (ap, i, dep) => {
  const t = { local: FLIGHT_AT, utc: FLIGHT_AT }, base = { number: 'TS ' + (200 + i), airline: { iata: 'TS', name: 'Air Transat' }, status: 'Expected' };
  return dep === false ? Object.assign(base, { arrival: { scheduledTime: t }, departure: { airport: ap, scheduledTime: t } })
    : Object.assign(base, { departure: { scheduledTime: t }, arrival: { airport: ap, scheduledTime: t } });
};
// a through flight as Orlando's feed sends it: its stops as codes, before a final stop CITY names
const through = (B, vias) => { B.__setLang('en'); return [...B.mapADB({ departures: vias.map((v, i) => Object.assign(feedRow({ iata: 'ALB' }, i), { _mcoViaStop: v })) }, 'dep')]; };
// rows mapped by the board, in slices (a whole universe at once is a long array)
const mapped = (B, aps, dep) => {
  B.__setLang('en');
  const out = [];
  for (let i = 0; i < aps.length; i += 500) {
    const part = aps.slice(i, i + 500).map((a, k) => feedRow(a, i + k, dep));
    out.push(...B.mapADB({ [dep === false ? 'arrivals' : 'departures']: part }, dep === false ? 'arr' : 'dep'));
  }
  return out;
};

// ── every way a screen prints the place ────────────────────────────────────

// For a code and a language: [surface, what it prints], language by language.
function surfaces(B, c, l, f) {
  gate(B); B.__setLang(l);
  const out = [];
  const p = (name, v) => out.push([name, String(v)]);
  p('row', B.__row(f, true, l));
  p('belt, phone', B.formatCityIata(f.dest || f._locIata, f._locIata, l));
  p('belt sign city', B._b5CityHtml({ _locIata: c, origin: f.dest }, { L: [l] }).city);
  p('cityCode', B.cityCode(c, '', l));
  p('gate map label', B._gateMapCity(c, l));
  p('name for a code', B.airportCityNameSafe_v21877(c, l));
  // in the board's language of the moment
  p('via stop', JSON.parse(decodeURIComponent(/data-destflip="([^"]*)"/.exec(String(B._destFlipStops([{ iata: c, city: '' }, { iata: 'YYZ', city: 'Toronto' }], 'c')))[1]))[0].c);
  return out;
}
// The surfaces that read CITY, in English whatever the language on screen,
// as they print every place CITY names.
function gateSurfaces(B, c, f) {
  gate(B); B.__setLang('en');
  const out = [];
  const p = (name, v) => out.push([name, String(v)]);
  p('rail destination', B.__railDest(c, f));
  // (the boarding row's is markup: its text)
  p('boarding row destination', String(B.__boardDest(c, f)).replace(/&#39;/g, "'").replace(/&amp;/g, '&'));
  p('Your Aircraft origin', B.__aircraftFrom(c, { origin: 'Scarlett Martinez Intl' }));
  p('inbound panel origin', B.__inboundFrom({ _locIata: c, origin: 'Scarlett Martinez Intl' }));
  const ph = B.__phone(f.dest, c, f, { _locIata: c, origin: 'Scarlett Martinez Intl' });
  p('phone gate destination', B._stripCityCode(ph.dest)); p('phone gate origin', ph.from);
  p('later at this gate', B._gateLaterPlace(f).city);
  p('weather card title', B.__wxCard(c));
  p('weather strip label', B.tc(B._cityForIata(c)));
  p('3D map place', B.tc(B.__map3dCity(c)));
  p('stays panel', B.__stays(f)); p('ad: video', B.__adVideo(c, f)); p('ad: hotels', B.__adHotel(c, f)); p('ad: full', B.__adFull(c));
  return out;
}
// the gate map's note under the flight ('To Río Hato · 4:05pm')
function mapNote(B, c, leg) {
  B._gateIata = 'YUL';
  let s = String(B._gateMapNote({ leg, other: c, at: Date.UTC(2026, 10, 13, 20, 5) })), was;
  do { was = s; s = s.replace(/<[^>]*>/g, ''); } while (s !== was);
  return s;
}

// ── the companion app ──────────────────────────────────────────────────────

// app.html's place names (placeOf and cityCodeOf over shared-names.js), as
// tests/companion-app-rows.test.js builds them; `places`: with the table
function app(places) {
  const fn = (name) => {
    const at = APP.search(new RegExp('\\n(?:async )?function ' + name + '\\('));
    assert.ok(at >= 0, name + ' must exist');
    let i = APP.indexOf('{', APP.indexOf(')', at)), d = 0;
    for (; i < APP.length; i++) {
      const c = APP[i];
      if (c === "'" || c === '"') { const q = c; for (i++; i < APP.length && APP[i] !== q; i++) if (APP[i] === '\\') i++; continue; }
      if (c === '/' && APP[i + 1] === '/') { i = APP.indexOf('\n', i); continue; }
      if (c === '{') d++; else if (c === '}' && --d === 0) return APP.slice(at + 1, i + 1) + '\n';
    }
    throw new Error(name);
  };
  const ln = (re) => { const m = APP.match(re); assert.ok(m, String(re)); return m[0]; };
  const ctx = { console, Intl };
  ctx.window = ctx;
  vm.createContext(ctx);
  // (the page loads the code passengers see for each airport first: MET for YHU)
  vm.runInContext(fs.readFileSync(path.join(JS, 'host-airport.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(JS, 'shared-names.js'), 'utf8'), ctx);
  if (places) vm.runInContext(fs.readFileSync(path.join(JS, 'earth-places.js'), 'utf8'), ctx);
  ctx.BoardStrings = BS;
  vm.runInContext('var dispIata=function(c){return c;};var CURAP=\'YUL\';var __lang=\'en\';var langRes=function(){return __lang;};' + ln(/^const AIRPORTS=\{[\s\S]*?\n\};/m).replace('const AIRPORTS', 'var AIRPORTS')
    + ln(/^const CITY=\{[\s\S]*?\};/m).replace('const CITY', 'var CITY') + fn('_tcCity') + ln(/^if\(window\.FIDS_SHARED_CITY\)[^\n]*/m)
    + ln(/^for\(var _ck in AIRPORTS\)[^\n]*/m) + 'var _CITY_CODE=null;' + fn('_cityKey') + fn('cityCodeOf') + fn('apSub')
    + ln(/^const _CODE_CUT=Object\.create\(null\);/m).replace('const _CODE_CUT', 'var _CODE_CUT')
    + ln(/^const _CODE_SENT=Object\.create\(null\);/m).replace('const _CODE_SENT', 'var _CODE_SENT') + fn('placeOf') + fn('stopName') + fn('cardPlace') + fn('cityOf') + fn('ensureOption'), ctx);
  // and how it reads a feed row into a card (adbToCard, the airline tables
  // it reads left empty), the code a card has its weather by (wxCodeOf), the
  // line under the city (rowSubParts) and the city line's markup (placeHtml),
  // in the language of the moment; and its search (matches, the airline's
  // name left out)
  vm.runInContext('var REGIONAL_FAM={},AIRLINE={},BRAND={},REGIONAL_OP={};var wmUrls=function(){return null;};var I18N={en:{}};'
    + ln(/^const APP_KEY=\{[^\n]*\};/m).replace('const APP_KEY', 'var APP_KEY') + fn('T') + ln(/^function esc\(s\)[^\n]*/m) + fn('adbHHMM') + fn('inferOperator') + fn('nearestDayTs') + APP_CLAIM + fn('adbToCard')
    + fn('wxCodeOf') + fn('rowSubParts') + fn('placeHtml') + 'var airlineName=function(){return \'\';};' + fn('matches'), ctx);
  return ctx;
}

// ── the universes ──────────────────────────────────────────────────────────

// every non-closed OurAirports IATA code, and its country (2026-11-18)
const OURAIRPORTS = LIST.ourAirports(ROOT);
// every code the live boards met on 2026-11-18, with the airports that met
// it and the airport names their feeds sent with it
const LIVE = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'live-codes-2026-11-18.json'), 'utf8')).codes;

module.exports = { ROOT, JS, CORE, APP, LIST, BS, GATE_SRC, gate, FLIGHT_AT, feedRow, through, mapped, surfaces, gateSurfaces, mapNote, app, OURAIRPORTS, LIVE };
