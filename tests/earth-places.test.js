'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// EARTH, NOW — EVERY PLACE THE BOARDS CAN MEET HAS A POSITION, A CLOCK AND A
// NAME ON THE MAP UNDER THE ROWS, AND NOTHING ELSE CHANGES (v24070)
//
// After v24067 the live boards still listed places the map could not draw,
// so they had no line: Abuja, Colombo, Abidjan, Enfidha, Qaanaaq, Lord Howe
// Island, Nuku'alofa, Apia, Busselton, Port Hardy, Braunschweig, Ulukhaktok,
// Gjoa Haven and the Yellowknife network. Now every code the boards can meet
// has a position (OurAirports), a clock (the IANA tz database) and a name:
//   · every code in the board's tables (CITY, CITY_FR, AP, AP_LIST, GATE_AP,
//     COORDS, AIRPORT_COORDS, the floor's zones, the country table
//     _IATA_CC_GROUPS and the board's other airport tables), every code the
//     live boards' rows were recorded with, and every airport OurAirports
//     gives airline service and an IATA code, or calls a medium or large
//     airport with one (tests/fixtures/earth-places-codes-2026-10-19.txt).
//
// THE MAP'S OWN TABLE. What no table of the board had (the positions, the
// clocks and the names) is in js/earth-places.js. Its clocks only the floor
// reads; its positions the floor reads and, since v24196, the lookup the
// weather is asked through, after the board's own tables
// (tests/weather-every-place.test.js). The board's own tables are exactly as
// they were.
//
// THE NAMES ARE THE BOARDS' TOO, EVERYWHERE. A gate to Río Hato printed
// 'Rih' and its map 'To RIH' (v24152 named the 1,055 places of the Americas
// this table names and CITY and CITY_FR do not); a gate at Orlando to St.
// Louis Downtown printed 'CPS' and Sydney's 'Apw' for Apia (v24196 filled the
// table with every airport OurAirports gives an IATA code, and lifted the
// limit of the Americas). The board pages and the companion app load the
// table with their own scripts, and each reads it through one function
// (fids-core.js _placeName, app.html placeOf), for a code its own tables do
// not name. So the rows, the belt, the gate and the weather card print
// every one of them by name; and every place the tables
// name, every row with no code, every row whose code the feed did not send
// (cut from an ICAO code) while the feed has not sent that code itself, the
// photo search and the weather query print exactly what a board without
// the table prints. Held here by running this checkout's
// whole fids-core.js with the table and the floor and without them (and
// v24084's, from the repository's history, while the rows' scripts are
// v24084's but for their cache tokens), over every code and name of their
// tables and the floor's, every row the live boards were recorded with, and
// every ICAO code a feed can send in place of one.
// (tests/airport-names.test.js states the rule of the names, and
// tests/airport-names-guard.test.js holds every code to one.)
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const JS = path.join(ROOT, 'fids-current', 'js');
const CORE = fs.readFileSync(path.join(JS, 'fids-core.js'), 'utf8');
const MOD = fs.readFileSync(path.join(JS, 'fids-earth.js'), 'utf8');
const PLACES_SRC = fs.readFileSync(path.join(JS, 'earth-places.js'), 'utf8');
const E = require(path.join(JS, 'fids-earth.js'));
const PLACES = require(path.join(JS, 'earth-places.js'));

function literalIn(src, marker) {
  const at = src.indexOf(marker);
  assert.ok(at >= 0, 'fids-core.js no longer declares ' + marker);
  const open = marker.slice(-1), close = open === '[' ? ']' : '}';
  let i = src.indexOf(open, at), d = 0, j = i;
  for (; j < src.length; j++) { if (src[j] === open) d++; else if (src[j] === close && --d === 0) break; }
  return src.slice(i, j + 1);
}
const table = (marker) => vm.runInNewContext('(' + literalIn(CORE, marker) + ')');
const AP = table('const AP = {'), COORDS = table('const COORDS = {'), GATE_AP = table('var GATE_AP={'), AP_LIST = table('const AP_LIST = [');
const CITY = table('const CITY = {'), CITY_FR = table('const CITY_FR = {');
const CC_GROUPS = table('const _IATA_CC_GROUPS = {');
const win = {};
vm.runInNewContext(fs.readFileSync(path.join(JS, 'airport-coords.js'), 'utf8'), { window: win });
const AIRPORT_COORDS = win.AIRPORT_COORDS;
const SHARED = {}; vm.runInNewContext(fs.readFileSync(path.join(JS, 'shared-names.js'), 'utf8'), { window: SHARED });
const pair = (v) => (v ? [+(v.lat != null ? v.lat : v[0]), +(v.lon != null ? v.lon : (v.lng != null ? v.lng : v[1]))] : null);
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
// the floor's own order (fids-earth.js boardAt, then coordsOf)
const boardAt = (c) => pair(COORDS[c]) || pair(AIRPORT_COORDS[c]) || pair(GATE_AP[c]);
const coordsOf = (c) => boardAt(c) || pair(PLACES.AT[c]);
const zoneOf = (c) => E.zoneOf(c, (AP[c] && AP[c].tz) || null, PLACES.zones);
const CC = {};
for (const [cc, list] of Object.entries(CC_GROUPS)) for (const c of list.split(' ')) if (c) CC[c] = cc;

// every code the boards can meet
function universe() {
  const codes = new Set();
  const add = (c) => { c = String(c || '').toUpperCase(); if (/^[A-Z]{3}$/.test(c)) codes.add(c); };
  [CITY, CITY_FR, AP, GATE_AP, COORDS, AIRPORT_COORDS, E.ZONES, CC].forEach((T) => Object.keys(T).forEach(add));
  AP_LIST.forEach((a) => add(a.c));
  // the board's other airport tables, by their keys
  for (const marker of ['const WIKI_CITY = {', 'const UNSPLASH_FB = {', 'const CITY_TYPE = {', 'var DEST_TYPE_MAP = {']) {
    for (const m of literalIn(CORE, marker).matchAll(/\b([A-Z]{3})\s*:/g)) add(m[1]);
  }
  for (const m of CORE.matchAll(/\bdi:'([A-Z]{3})'/g)) add(m[1]);
  const fx = fs.readFileSync(path.join(__dirname, 'fixtures', 'earth-places-codes-2026-10-19.txt'), 'utf8');
  const parts = {};
  let cur = null;
  for (const line of fx.split('\n')) {
    if (line.startsWith('#') || !line.trim()) continue;
    const h = /^\[(.*)\]$/.exec(line.trim()); if (h) { cur = h[1]; parts[cur] = []; continue; }
    line.trim().split(/\s+/).forEach((c) => { parts[cur].push(c); add(c); });
  }
  return { codes: [...codes].sort(), parts };
}
const U = universe();
// left with no position on purpose: El Borma (EBM), which stood on Pamplona
// in the gate table (v24067 took it out; a feed's EBM is not El Borma); the
// country table's codes OurAirports does not have (no source for where they
// are); and two whose code the board's table put in another country than
// OurAirports gives it until v24196 (a guess either way then: the table
// agrees since, and their positions are not read yet)
// (DPP, Datia, is in OurAirports since: placed in v24196)
const NOT_IN_OURAIRPORTS = ('AEI BPR BYY EKK FRU IQR KIV KVD MLH NVK PUM PXN QDU QJG QKL QMK QPP QQP QQS QUP RTW SXF SZC TJX UPK VIF VLO '
  + 'XDB XDS XEF XEG XNB XSH XWG XYD ZAJ ZFV ZGC ZWS ZYA ZYK ZYR').split(' ');
const WAS_OTHER_COUNTRY = { KUB: 'Seria, Brunei: KR in the country table until v24196', KRV: 'Kimwarer, Kenya: RU in the country table until v24196' };
const UNPLACED = ['EBM'].concat(NOT_IN_OURAIRPORTS, Object.keys(WAS_OTHER_COUNTRY)).sort();
const TAIL = /,|\b(AIRPORT|AIRFIELD|AERODROME|AIRSTRIP|HELIPORT|AIR BASE|AIR FORCE|ARMY AVIATION|AUTONOMOUS COUNTY|SEAPLANE BASE|NAVAL)\b/i;

test('every code the boards can meet: the board\'s tables, its country table, the live boards\' rows, every airport with airline service', () => {
  assert.deepEqual(Object.keys(U.parts), ['recorded', 'ourairports scheduled', 'ourairports medium and large']);
  assert.ok(U.parts.recorded.length >= 790, U.parts.recorded.length + ' recorded codes');
  assert.ok(U.parts['ourairports scheduled'].length >= 4100, U.parts['ourairports scheduled'].length + ' airports with airline service');
  assert.ok(U.parts['ourairports medium and large'].length >= 1300);
  assert.ok(U.codes.length >= 5600, U.codes.length + ' codes');
  assert.ok(Object.keys(CC).length >= 3900, Object.keys(CC).length + ' codes in the country table');
  // the reviewer's: places on the live boards with no line after v24067
  for (const c of ['ABV', 'CMB', 'ABJ', 'NBE', 'NAQ', 'LDH', 'TBU', 'APW', 'BQB', 'YZT', 'BWE', 'YHI', 'YHK', 'YBB', 'YPC', 'YSY', 'YLE', 'YWJ',
    'YGH', 'ZFN', 'YRA', 'YFR', 'YJF', 'YWY', 'YSG']) assert.ok(U.codes.includes(c), c);
});

test('every one of them has a position: the board\'s tables, else js/earth-places.js (OurAirports), but for the ones left off on purpose', () => {
  const none = U.codes.filter((c) => !coordsOf(c));
  assert.deepEqual(none, UNPLACED, 'codes the map cannot place');
  for (const c of NOT_IN_OURAIRPORTS) assert.ok(CC[c], c + ' is a country-table code');
  // the table holds only what no other table places, each once
  for (const c of Object.keys(PLACES.AT)) {
    assert.ok(!boardAt(c), c + ' is placed twice');
    const [lat, lon] = PLACES.AT[c];
    const r3 = (x) => Math.abs(x * 1000 - Math.round(x * 1000)) < 1e-6;
    assert.ok(Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && r3(lat) && r3(lon), c + ' ' + PLACES.AT[c]);
  }
  assert.ok(Object.keys(PLACES.AT).length >= 3200, Object.keys(PLACES.AT).length + ' positions');
  // OurAirports (airports.csv, 2026-10-19), three decimals
  const want = {
    ABV: [9.007, 7.263], CMB: [7.181, 79.884], ABJ: [5.261, -3.926], NBE: [36.076, 10.439], NAQ: [77.489, -69.389], LDH: [-31.538, 159.075],
    TBU: [-21.241, -175.149], APW: [-13.83, -172.008], BQB: [-33.687, 115.4], YZT: [50.681, -127.367], BWE: [52.319, 10.556], YHI: [70.763, -117.806],
    YHK: [68.636, -95.85], YBB: [68.536, -89.806], YWJ: [65.211, -123.436], YFR: [61.181, -113.69], YJF: [60.236, -123.469], YWY: [63.209, -123.437],
    // the country table's, with no airline service (scheduled_service no)
    FGI: [-13.849, -171.74], SWP: [-22.662, 14.568], YHS: [49.461, -123.719], NFO: [-15.571, -175.631], GJR: [65.995, -21.327]
  };
  for (const [c, p] of Object.entries(want)) assert.deepEqual(coordsOf(c), p, c);
});

test('every one of them has a clock (the IANA tz database), or none on purpose, never a guess', () => {
  const noZone = U.codes.filter((c) => !zoneOf(c)).sort();
  assert.deepEqual(noZone, PLACES.NONE.concat(UNPLACED).sort(), 'codes with no zone');
  // left out on purpose: communities near Ontario's 90th meridian that keep
  // their own clocks, south-west Amazonas, a Sakha district the tz database
  // does not name, and YMU (a seaplane base in British Columbia to
  // OurAirports, Musselwhite to the boards)
  assert.deepEqual(PLACES.NONE, ['CAF', 'KIF', 'LBR', 'SUK', 'SUR', 'TBT', 'WNN', 'XKS', 'YAX', 'YER', 'YFH', 'YLH', 'YMU', 'YPL', 'YTL', 'YWP']);
  for (const c of PLACES.NONE) assert.ok(coordsOf(c), c + ' is still on the map, with no time');
  // the table's zones are the ones AP and the floor's list do not give, each once, each one the browser knows
  const seen = new Set();
  // (and five one by one: a string of Québec codes alone would be a second
  // list of Québec's airports, which BoardStrings.FR_FIRST is)
  assert.deepEqual(PLACES.ONE, { YBX: 'America/Blanc-Sablon', YIF: 'America/Blanc-Sablon', ZGS: 'America/Blanc-Sablon', ZLT: 'America/Blanc-Sablon', ZTB: 'America/Blanc-Sablon' });
  for (const [z, list] of Object.entries(PLACES.ZONE).concat(Object.entries(PLACES.ONE).map(([c, z1]) => [z1, c]))) {
    assert.doesNotThrow(() => new Intl.DateTimeFormat('en-US', { timeZone: z }).format(0), z);
    for (const c of list.split(' ')) {
      assert.match(c, /^[A-Z]{3}$/, z + ': ' + JSON.stringify(c));
      assert.ok(!seen.has(c), c + ' twice'); seen.add(c);
      assert.ok(!(AP[c] && AP[c].tz) && !E.ZONES[c], c + ' has a zone in AP or ZONE_LIST');
    }
  }
  assert.ok(seen.size >= 4800, seen.size + ' zones');
  // each clock agrees with the sun there (its offset within 2.6 h of the
  // longitude's), but where a country keeps one clock across far more:
  // western China on Beijing time, north Greenland on Nuuk's
  const off = (z, d) => { const p = new Intl.DateTimeFormat('en', { timeZone: z, timeZoneName: 'longOffset' }).formatToParts(d).find((x) => x.type === 'timeZoneName').value; const m = /GMT([+-])(\d\d):?(\d\d)?/.exec(p); return m ? (m[1] === '-' ? -1 : 1) * (+m[2] + (+m[3] || 0) / 60) : 0; };
  const jan = new Date('2026-01-15T12:00:00Z'), far = [];
  for (const c of seen) {
    const p = coordsOf(c), z = PLACES.zones[c];
    let d = off(z, jan) - p[1] / 15; if (d > 12) d -= 24; if (d < -12) d += 24;
    if (Math.abs(d) > 2.6) far.push(c);
  }
  assert.deepEqual(far.sort(), ['AKU', 'HQL', 'HTN', 'KHG', 'NAQ', 'NGQ', 'QSZ', 'SRK', 'TWC']);
});

test('the clocks that are easy to get wrong', () => {
  const want = {
    // the Aleutians west of 169.5°W on Hawaii-Aleutian time; St Lawrence Island and the Pribilofs on Alaska's
    ADK: 'America/Adak', AKB: 'America/Adak', GAM: 'America/Anchorage', SNP: 'America/Anchorage', JNU: 'America/Juneau', SIT: 'America/Sitka',
    // the Florida panhandle, the Nebraska Panhandle, northwest Indiana, El Paso, Kentucky and Tennessee by their lines
    DSI: 'America/Chicago', BFF: 'America/Denver', MCK: 'America/Chicago', GYY: 'America/Chicago', BIF: 'America/Denver', BWG: 'America/Chicago',
    LOZ: 'America/New_York', CSV: 'America/Chicago', RCA: 'America/Denver', ONO: 'America/Boise',
    // Canada: Labrador's south-east coast to Black Tickle on Newfoundland time, Cartwright and the north coast Atlantic
    YHA: 'America/St_Johns', YMH: 'America/St_Johns', YFX: 'America/St_Johns', YBI: 'America/St_Johns', YRF: 'America/Goose_Bay', YDP: 'America/Goose_Bay',
    // Québec east of Natashquan on Atlantic time
    ZGS: 'America/Blanc-Sablon', YBX: 'America/Blanc-Sablon', YIF: 'America/Blanc-Sablon', YGV: 'America/Toronto',
    // Nunavut by its regions; Coral Harbour on EST all year; the Northwest Territories' Mountain time; Ontario west of 90.5°W
    YHK: 'America/Cambridge_Bay', YBB: 'America/Cambridge_Bay', YUT: 'America/Rankin_Inlet', YZS: 'America/Atikokan', YRB: 'America/Resolute',
    YSK: 'America/Iqaluit', YHI: 'America/Inuvik', YFR: 'America/Edmonton', YSG: 'America/Edmonton', YHD: 'America/Winnipeg', YIB: 'America/Atikokan',
    YDQ: 'America/Dawson_Creek', YYN: 'America/Swift_Current', YOC: 'America/Dawson',
    // Mexico's border, Brazil's islands, Chile's, Ecuador's, Polynesia's, Bougainville, Kwajalein, northern Cyprus
    CJS: 'America/Ciudad_Juarez', PDS: 'America/Matamoros', FEN: 'America/Noronha', IPC: 'Pacific/Easter', GPS: 'Pacific/Galapagos', NHV: 'Pacific/Marquesas',
    GMR: 'Pacific/Gambier', BUA: 'Pacific/Bougainville', KWA: 'Pacific/Kwajalein', ECN: 'Asia/Famagusta', LDH: 'Australia/Lord_Howe', BHQ: 'Australia/Broken_Hill',
    // Sakha's three clocks; China on Beijing time
    SYA: 'America/Adak', YKS: 'Asia/Yakutsk', USR: 'Asia/Ust-Nera', SEK: 'Asia/Srednekolymsk', BGN: 'Asia/Srednekolymsk', URC: 'Asia/Shanghai', KHG: 'Asia/Shanghai',
    // the reviewer's: Prestwick printed no time
    PIK: 'Europe/London', TBU: 'Pacific/Tongatapu', APW: 'Pacific/Apia', NBE: 'Africa/Tunis', NAQ: 'America/Nuuk', BQB: 'Australia/Perth',
    // Chetwynd keeps Mountain time all year with Dawson Creek; Valparaiso,
    // Indiana is Central (Porter County); Sevastopol is on Simferopol's
    // clock; Aysén on Punta Arenas's (America/Coyhaique keeps the same clock
    // all year, and older browsers do not know it)
    YCQ: 'America/Dawson_Creek', VPZ: 'America/Chicago', UKS: 'Europe/Simferopol', BBA: 'America/Punta_Arenas', GXQ: 'America/Punta_Arenas',
    // the country table's: Kiribati's Line Islands, Karakalpakstan, Tierra del Fuego
    TNV: 'Pacific/Kiritimati', TNQ: 'Pacific/Kiritimati', MOK: 'Asia/Samarkand', DPB: 'America/Punta_Arenas', CZN: 'America/Anchorage'
  };
  for (const [c, z] of Object.entries(want)) assert.equal(zoneOf(c), z, c);
  // the floor reads AP, then its list, then the table
  assert.equal(E.zoneOf('ABJ', null, PLACES.zones), 'Africa/Abidjan');
  assert.equal(E.zoneOf('YQM', 'America/Halifax', PLACES.zones), 'America/Halifax');
  assert.equal(E.zoneOf('ZZZ', null, PLACES.zones), null);
});

test('every one of them the map can draw has a name: the board\'s (CITY, CITY_FR), else the floor\'s own (NAME), by the naming rules', () => {
  const bad = [];
  for (const c of U.codes) {
    if (UNPLACED.includes(c)) continue;
    const inTables = !!(CITY[c] || CITY_FR[c]), mine = PLACES.nameOf(c);
    if (!inTables && !mine) bad.push(c + ' has no name');
    if (inTables && own(PLACES.NAME, c)) bad.push(c + ' is named twice: CITY/CITY_FR and the floor\'s table');
  }
  assert.deepEqual(bad, []);
  // the floor's names are its own: no table the rows or the companion app
  // read names any of its codes
  for (const c of Object.keys(PLACES.NAME)) {
    assert.ok(!CITY[c] && !CITY_FR[c] && !SHARED.FIDS_SHARED_CITY[c], c + ' is in the board\'s tables');
    const n = PLACES.NAME[c];
    // (no figure but in a name whose figure is its name: La Grande-4 and
    // La Grande-3, the hydro towns of Québec, and 108 Mile in British Columbia)
    const FIGURED = { YAH: 'La Grande-4', YAR: 'La Grande-3', ZMH: '108 Mile' };
    assert.ok(n && n === n.trim() && !TAIL.test(n) && !/[|()]/.test(n) && (!/[0-9]/.test(n) || FIGURED[c] === n) && !/\//.test(n), `${c} '${n}'`);
    // written as the place writes it, never the board's title case of it
    // (three towns of Angola write a small letter after their N': N'zeto,
    // N'dalatando, Lumbala N'guimbo)
    if (!['ARZ', 'NDF', 'GGC'].includes(c)) assert.ok(!/\b[A-Z]'[a-zà-ÿ]|-(I|Na|Ul|Al|El|Le|La|De)-|\bMc [A-Z]/.test(n), `${c} '${n}'`);
    assert.equal(PLACES.nameOf(c.toLowerCase()), n);
  }
  assert.ok(Object.keys(PLACES.NAME).length >= 3190, Object.keys(PLACES.NAME).length + ' names');
  // (v24196: a French board prints NAME as it is but for the cities French
  // has its own name for, NAME_FR, as CITY_FR writes LONDRES: Moscou,
  // Téhéran, Kaboul. Each is a place of NAME, never a second airport of a
  // city CITY names, which takes CITY_FR's, and never one printed with
  // where it is; every other language prints NAME)
  assert.equal(Object.keys(PLACES.NAME_FR).length, 79);
  for (const [c, f] of Object.entries(PLACES.NAME_FR)) {
    assert.ok(own(PLACES.NAME, c) && !own(PLACES.OF, c) && !PLACES.inOf(c) && f !== PLACES.NAME[c], c);
    assert.equal(PLACES.nameOf(c, 'fr'), f, c); assert.equal(PLACES.nameOf(c), PLACES.NAME[c], c);
    for (const l of ['en', 'es', 'de', 'it', 'pt', 'ja', 'zh', 'ar']) assert.equal(PLACES.nameOf(c, l), PLACES.NAME[c], c + ' ' + l);
  }
  assert.deepEqual(['SVO', 'IKA', 'KBL', 'LED', 'TAS', 'ULN', 'KTM', 'RGN', 'MFM'].map((c) => PLACES.label(c, 'fr')),
    ['Moscou', 'Téhéran', 'Kaboul', 'Saint-Pétersbourg', 'Tachkent', 'Oulan-Bator', 'Katmandou', 'Rangoun', 'Macao']);
  assert.equal(PLACES.label('SVO', 'es'), 'Moscow');
  // (each French name is Wikidata's French label of the city, read
  // 2026-11-18: docs/licenses/places-data.md. These five were written
  // otherwise before they were checked; and Odesa, whose French label is the
  // name NAME writes, has no entry)
  assert.deepEqual(['CIT', 'DZN', 'MHD', 'UKK', 'UUD'].map((c) => PLACES.NAME_FR[c]), ['Chimkent', 'Djezkazgan', 'Machhad', 'Öskemen', 'Oulan-Oudé']);
  assert.ok(!own(PLACES.NAME_FR, 'ODS')); assert.equal(PLACES.label('ODS', 'fr'), 'Odesa');
  const want = {
    ABJ: 'Abidjan', CMB: 'Colombo', NBE: 'Enfidha', NAQ: 'Qaanaaq', LDH: 'Lord Howe Island', TBU: "Nuku'alofa", APW: 'Apia', BQB: 'Busselton',
    BWE: 'Braunschweig', YHI: 'Ulukhaktok', YHK: 'Gjoa Haven', YBB: 'Kugaaruk', YPC: 'Paulatuk', YLE: 'Whatì', YWJ: 'Déline', YGH: 'Fort Good Hope',
    ZFN: 'Tulita', YRA: 'Gamètì', YFR: 'Fort Resolution', YJF: 'Fort Liard', YWY: 'Wrigley', YSG: "Lutselk'e",
    // a village or a district: the city the airport serves; an island's name; two places joined: the one it is named for
    BNX: 'Banja Luka', DJJ: 'Jayapura', LLW: 'Lilongwe', KNO: 'Medan', KUT: 'Kutaisi', JRO: 'Kilimanjaro', BBQ: 'Barbuda', INU: 'Nauru', IUE: 'Niue',
    HLE: 'Saint Helena', RAR: 'Rarotonga', NEV: 'Nevis', SCT: 'Socotra', ISC: 'Isles of Scilly', ILR: 'Ilorin', RVY: 'Rivera',
    // Aosta (OurAirports' town is 'Saint-Christophe (AO)', a province
    // code) and Jask by their airports' own names; Ndolo, Kinshasa's other
    // airport in a district of the city, by the city (v24196), as Boryspil
    // is Kyiv, Subang Kuala Lumpur, Northolt London and Tindal Katherine
    AOT: 'Aosta', JSK: 'Jask', NLO: 'Kinshasa', KBP: 'Kyiv', SZB: 'Kuala Lumpur', NHT: 'London', KTR: 'Katherine',
    // as the places write them (the board's title case made 'N'djamena',
    // 'Mazar-I-Sharif', 'Mc Alester')
    NDJ: "N'Djamena", NGE: "N'Gaoundéré", HRM: "Hassi R'Mel", MZR: 'Mazar-i-Sharif', NLI: 'Nikolayevsk-on-Amur', MLC: 'McAlester',
    // a name that is its own code is a name: the map draws it
    AHE: 'Ahe', YAP: 'Yap', UFA: 'Ufa',
    // the country table's, by the same rules (the city an airstrip serves, the island)
    FGI: 'Apia', SLV: 'Shimla', LLI: 'Lalibela', DRK: 'Drake Bay', XZM: 'Macau', NFO: "Niuafo'ou", CXY: 'Cat Cay', SWP: 'Swakopmund'
  };
  for (const [c, n] of Object.entries(want)) assert.equal(PLACES.nameOf(c), n, c);
  assert.equal(CITY.ABV, 'ABUJA', 'Abuja had its name, and now its position');
  assert.equal(CITY.YZT, 'PORT HARDY');
});

// ── who reads the table ────────────────────────────────────────────────────

// (It was the floor's alone, and this test said so. The names of the
// Americas are now read by the boards and the app too, the reason is in the
// header above; what is held is that each reads them in one place, and that
// the clocks are still read by the floor alone. Its positions are read once
// more: by the lookup the weather is asked through, in the board and in the
// app, after the board's own three tables of positions, so that a place this
// table alone holds has its weather: tests/weather-every-place.test.js.
// v24317: and by the Earth of a Studio screen, for the position and the clock
// of a place the table of the Studio does not have: tests/studio-earth.test.js.)
test('the floor and, for the names and the positions the weather is asked at, the three board pages and the air traffic page, the board\'s one naming function and position lookup and the app\'s read js/earth-places.js, and nothing else; the floor writes to no table of the board\'s', () => {
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((x) => (x.isDirectory() ? walk(path.join(d, x.name)) : [path.join(d, x.name)]));
  const readers = [];
  for (const f of walk(path.join(ROOT, 'fids-current')).concat(walk(path.join(ROOT, 'workers')), [path.join(ROOT, 'worker-entry.js')])) {
    if (!/\.(js|html|mjs|css)$/.test(f)) continue;
    if (/\/fids-current\/js\/(fids-earth|earth-places)\.js$/.test(f)) continue;
    if (/earth-places|FIDS_EARTH_PLACES/.test(fs.readFileSync(f, 'utf8'))) readers.push(path.relative(ROOT, f));
  }
  assert.deepEqual(readers.sort(), ['fids-current/app.html', 'fids-current/bids.html', 'fids-current/fids.html', 'fids-current/gids.html', 'fids-current/js/fids-core.js', 'fids-current/js/studio-earth.js', 'fids-current/js/studio-render.js', 'fids-current/traffic.html'],
    'the floor, the three board pages, the air traffic page (it names the cities of the flights it matches as the belt does), the board\'s script, the app and the Earth of a Studio screen (v24317: loaded where one of its flights goes to a place its own table does not have) read the table, and nothing else');
  const tag = /var FIDS_BUILD_TAG = 'v(\d+)';/.exec(CORE)[1];
  const count = (src, re) => (src.match(re) || []).length;
  // the pages load it once, on the build's token: the boards before the
  // core, the app after its shared names; and no page reads it by itself
  for (const page of ['fids.html', 'gids.html', 'bids.html', 'traffic.html', 'app.html']) {
    const html = fs.readFileSync(path.join(ROOT, 'fids-current', page), 'utf8');
    assert.equal(count(html, /<script src="js\/earth-places\.js\?v=\d+"><\/script>/g), 1, page + ' loads the table once');
    assert.equal(/<script src="js\/earth-places\.js\?v=(\d+)"><\/script>/.exec(html)[1], tag, page + ': on the build\'s token');
    const at = html.indexOf('<script src="js/earth-places.js?v=');
    if (page === 'app.html') assert.ok(html.indexOf('<script src="js/shared-names.js?v=') < at && at < html.indexOf('\nfunction placeOf('), 'the app loads it after its shared names, before its own script');
    else {
      assert.ok(at < html.indexOf('<script src="js/fids-core.js?v='), page + ' loads it before the core');
      assert.equal(count(html, /FIDS_EARTH_PLACES/g), 0, page + ' reads nothing of it itself');
    }
  }
  // the board reads it in two functions: its names where it prints a place
  // (label), and its positions where it asks for a place's weather (AT, the
  // last of the four tables of positions: tests/weather-every-place.test.js);
  // never a clock, which stays the floor's
  const fnOf = (src, head) => { const i = src.indexOf(head); assert.ok(i >= 0, head); let d = 0, j = src.indexOf('{', i); for (; j < src.length; j++) { if (src[j] === '{') d++; else if (src[j] === '}' && --d === 0) break; } return src.slice(i, j + 1); };
  const naming = fnOf(CORE, '\nfunction _placeName(code, langOverride, noFeed) {');
  assert.equal(count(CORE, /FIDS_EARTH_PLACES/g), 2, 'fids-core.js reads the table in two places');
  assert.equal(count(naming, /FIDS_EARTH_PLACES/g), 1, 'inside _placeName');
  assert.match(naming, /var P = \(typeof window !== 'undefined'\) \? window\.FIDS_EARTH_PLACES : null;/);
  // (v24196: and NAME, the names it reads the words of a feed by: _placeFeedWords)
  assert.deepEqual([...new Set(naming.match(/\bP\.[A-Za-z_]+/g))], ['P.label', 'P.NAME'], 'and reads only the names it prints');
  const placing = fnOf(CORE, '\nfunction _placeLatLon(code) {');
  assert.equal(count(placing, /FIDS_EARTH_PLACES/g), 1, 'and inside _placeLatLon');
  assert.deepEqual([...new Set(placing.match(/\bP\.[A-Za-z_]+/g))], ['P.AT'], 'which reads only its positions');
  const APP = fs.readFileSync(path.join(ROOT, 'fids-current', 'app.html'), 'utf8');
  const appNaming = fnOf(APP, '\nfunction placeOf(code,feedName,cut){');
  assert.equal(count(APP, /FIDS_EARTH_PLACES/g), 2, 'app.html reads the table in two places');
  assert.equal(count(appNaming, /FIDS_EARTH_PLACES/g), 1, 'inside placeOf');
  assert.deepEqual([...new Set(appNaming.match(/\bP\.[A-Za-z_]+/g))], ['P.label']);
  const appPlacing = fnOf(APP, '\nfunction wxPlaceAt(co,code){');
  assert.equal(count(appPlacing, /FIDS_EARTH_PLACES/g), 1, 'and inside wxPlaceAt');
  assert.deepEqual([...new Set(appPlacing.match(/\bP\.[A-Za-z_]+/g))], ['P.AT']);
  // the floor loads it itself where a page has not (it finds the page's)
  assert.match(MOD, /if \(root\.FIDS_EARTH_PLACES\) \{ PLACES = root\.FIDS_EARTH_PLACES; return; \}/);
  assert.match(MOD, /var PLACES_URL = '\/js\/earth-places\.js\?v=\d+';/);
  assert.equal(/earth-places\.js\?v=(\d+)/.exec(MOD)[1], tag, 'the table\'s cache token is the build\'s');
  assert.match(MOD, /function loadPlaces\(\) \{\s*if \(placesAsked\) return;/);
  assert.match(MOD, /loadPlaces\(\);\s*if \(!placesReady\(\)\) return;/, 'measure waits for it');
  assert.match(MOD, /var PLACES_WAIT_MS = 6000;/);
  assert.match(MOD, /function coordsOf\(c\) \{\s*var v = boardAt\(c\);\s*if \(!v && PLACES && PLACES\.AT && Object\.prototype\.hasOwnProperty\.call\(PLACES\.AT, c\)\) v = asPair\(PLACES\.AT\[c\]\);\s*return v;/);
  assert.match(MOD, /function apTz\(c\) \{[^\n]*return zoneOf\(c, z, PLACES && PLACES\.zones\); \}/);
  assert.match(MOD, /placeName: function \(c, l\) \{ return \(PLACES && PLACES\.nameOf\) \? PLACES\.nameOf\(c, l\) : ''; \},/);
  // the floor never writes into a table of the board's (an assignment to one
  // of its entries, or a merge into it)
  const TABLES = 'CITY|CITY_FR|CITY_ES|AP|AP_LIST|COORDS|GATE_AP|AIRPORT_COORDS|FIDS_SHARED_CITY|_IATA_CC|_IATA_CC_GROUPS|WIKI_CITY';
  const writes = MOD.split('\n').filter((l) => new RegExp('\\b(?:root\\.)?(' + TABLES + ')\\s*(\\[[^\\]]*\\]|\\.[A-Za-z_]\\w*)\\s*=(?!=)').test(l)
    || new RegExp('Object\\.assign\\(\\s*(?:root\\.)?(' + TABLES + ')\\b').test(l) || new RegExp('\\b(' + TABLES + ')\\s*=(?!=)').test(l.replace(/var GATE0 = \{\};/, '')));
  assert.deepEqual(writes, [], 'the floor writes no table of the board\'s');
  // it is one compact table, its size kept down: 173,902 characters at
  // v24152, 330,687 since v24196 filled it with every airport OurAirports
  // gives an IATA code (positions 3 decimals, names 6 to a line; about 124
  // KB as the browser fetches it, brotli). A table that grows past this is
  // one more look at what it holds.
  assert.ok(PLACES_SRC.length < 335000, PLACES_SRC.length + ' characters');
  assert.match(PLACES_SRC, /OurAirports/); assert.match(PLACES_SRC, /IANA tz database/);
});

// ── the rows and every other screen print what v24084 printed ──────────────

// The whole board script (fids-core.js, with the scripts it reads first and
// the coordinates after it, as fids.html loads them) in a page of its own:
// no screen, no network, no timers. `extra`: scripts loaded after it, as the
// departures board loads the floor.
function board(files, extra) {
  const nothing = (name) => new Proxy(function () {}, {
    get(t, k) {
      if (k === Symbol.toPrimitive) return () => '';
      if (k === Symbol.iterator) return function* () {};
      if (k === 'then') return undefined;
      if (k === 'length') return 0;
      if (k === 'toString' || k === 'valueOf') return () => '';
      return nothing(name + '.' + String(k));
    },
    set() { return true; }, apply() { return nothing(name + '()'); }, construct() { return nothing('new ' + name); }, has() { return true; }
  });
  const store = {};
  const ls = { getItem: (k) => (own(store, k) ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; }, key: () => null, length: 0, clear() {} };
  const ctx = {
    console: { log() {}, warn() {}, error() {}, info() {}, debug() {} }, localStorage: ls, sessionStorage: ls, document: nothing('document'),
    navigator: { userAgent: 'node', language: 'en' }, fetch: () => new Promise(() => {}), performance: { now: () => Date.now() },
    location: { search: '?ap=YQM', hostname: 'localhost', href: 'http://localhost/fids.html?ap=YQM', pathname: '/fids.html', origin: 'http://localhost' },
    setTimeout: () => 0, setInterval: () => 0, clearTimeout() {}, clearInterval() {}, requestAnimationFrame: () => 0, cancelAnimationFrame() {},
    URL, URLSearchParams, Intl, CustomEvent: function () {}, Event: function () {}, Image: function () { return nothing('img'); },
    MutationObserver: function () { return { observe() {}, disconnect() {} }; }, ResizeObserver: function () { return { observe() {}, disconnect() {} }; },
    IntersectionObserver: function () { return { observe() {}, disconnect() {} }; }, matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }),
    getComputedStyle: () => nothing('style'), addEventListener() {}, removeEventListener() {}, dispatchEvent() {},
    atob: (s) => Buffer.from(s, 'base64').toString('binary'), btoa: (s) => Buffer.from(s, 'binary').toString('base64')
  };
  ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const [name, src] of files.concat(extra || [])) vm.runInContext(src, ctx, { filename: name });
  const core = files.find(([n]) => n === 'js/fids-core.js')[1];
  // what each screen prints, by the board's own code, cut from its own source:
  // the departures and arrivals row (render), the gate's photo search
  // (setGateBg), the weather card's city (_renderWxCard) and its cities'
  // plates (_wxCityOf)
  const cut = (a, b) => { const i = core.indexOf(a), j = core.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return core.slice(i, j); };
  const line = (re) => { const m = re.exec(core); assert.ok(m, String(re)); return m[1]; };
  vm.runInContext([
    'var __row = function (f, isDep, lang) {',
    cut('    const loc       = isDep ? f.dest : f.origin;', '    // v23925 — the row as shown (_fidsShownRow)'),
    '  return cityDisp; };',
    // (the photo search reads the tables alone, by _cityForIata's second
    // argument; the weather card's title reads the name of the Americas)
    'var __photo = function (locIata) { return ' + line(/var cityName = (CITY\[locIata\] \|\| _cityForIata\(locIata, true\) \|\| '');\n  if \(cityName\) \{\n    var ov = await fetchOpenversePhoto/) + '; };',
    'var __wxCard = function (dest) { var city = ""; ' + line(/\n(    try \{ city = \(typeof CITY !== 'undefined' && CITY\[dest\]\) \|\| \(AP\[dest\] && AP\[dest\]\.city\) \|\| \(typeof _placeName === 'function' && _placeName\(dest, 'en'\)\) \|\| dest; \} catch \(e\) \{ city = dest; \}\n    if \(typeof tc === 'function'\) \{ try \{ city = tc\(city\); \} catch \(e2\) \{\} \})/) + ' return city; };',
    line(/\n    (var _wxCityOf = function \(iata\) \{[\s\S]*?\n    \};)/),
    // the feed's airport code as mapADB reads it: the IATA code, else the
    // last three letters of the ICAO code
    'var __locIata = function (f, mode) { ' + line(/\n    (let locIata=mode==='dep'\n[^;]*;)/) + ' return locIata; };',
    // the board's language (a \`let\` of fids-core.js's)
    'var __setLang = function (l) { lang = l; };'
  ].join('\n'), ctx);
  return ctx;
}
const atBase = (() => {
  // v24084: main as this change was rebased onto (e8cd4063, #1083)
  const C = 'e8cd40636adee853f2d5c11786eda68450a9ace9';
  try { execFileSync('git', ['cat-file', '-e', C + '^{commit}'], { cwd: ROOT, stdio: 'ignore' }); } catch (e) { return null; }
  return (rel) => execFileSync('git', ['show', C + ':' + rel], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] });
})();
const BOARD_FILES = ['js/host-airport.js', 'js/board-strings.js', 'js/feed-router.js', 'js/fids-core.js', 'js/airport-coords.js'];
const here = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
let BOARD_ = null;
// the board as fids.html loads it: the table before the core, the floor after
const tabled = () => {
  const files = BOARD_FILES.map((f) => [f, here('fids-current/' + f)]);
  files.splice(files.findIndex(([n]) => n === 'js/fids-core.js'), 0, ['js/earth-places.js', PLACES_SRC]);
  return board(files, [['js/fids-earth.js', MOD]]);
};
const thisBoard = () => BOARD_ || (BOARD_ = tabled());
// The comparison with v24084 holds while the rows' scripts are v24084's but
// for their cache tokens and the build tag, as this change leaves them. A
// later change that means the rows to print otherwise is not held to v24084
// (that comparison stands aside, and says which files moved); what keeps
// holding the table to the names of the Americas and away from everything
// else the rows print is the board with and without the table and the
// floor, which needs no history.
const ROW_FILES = BOARD_FILES.map((f) => 'fids-current/' + f).concat(['fids-current/app.html', 'fids-current/js/shared-names.js']);
const untokened = (s) => s.replace(/\?v=\d+/g, '?v=').replace(/var FIDS_BUILD_TAG = 'v\d+';/, "var FIDS_BUILD_TAG = 'v';");
let MOVED_ = null;
const movedSinceBase = () => MOVED_ || (MOVED_ = atBase ? ROW_FILES.filter((rel) => untokened(here(rel)) !== untokened(atBase(rel))) : null);
const ROWS = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'rows-v24067.json'), 'utf8'));
const LANGS = ['en', 'fr', 'ja'];
// every feed row's time: an hour from now, the hour started (mapADB keeps a
// row from DEPART_TRAIL_HRS before now to LOOKAHEAD_HRS after; a fixed date
// would have every row dropped, on both sides of every comparison, once it
// was past), the same for every board compared
const FLIGHT_AT = new Date(Math.floor(Date.now() / 3600000) * 3600000 + 3600000).toISOString().slice(0, 16).replace('T', ' ') + 'Z';

// Every way a screen can print a place, for one board. `feeds`: rows as a
// feed sends them, [iata, icao, name]; `codes`: every code.
function prints(B, feeds, codes) {
  const out = [];
  const flight = (x, i, dep) => {
    const ap = {}; if (x[0]) ap.iata = x[0]; if (x[1]) ap.icao = x[1]; if (x[2]) ap.name = x[2];
    const t = { local: FLIGHT_AT, utc: FLIGHT_AT };
    return dep ? { number: 'AC ' + (100000 + i), airline: { iata: 'AC', name: 'Air Canada' }, status: 'Expected', departure: { scheduledTime: t }, arrival: { airport: ap, scheduledTime: t } }
      : { number: 'AC ' + (100000 + i), airline: { iata: 'AC', name: 'Air Canada' }, status: 'Expected', arrival: { scheduledTime: t }, departure: { airport: ap, scheduledTime: t } };
  };
  for (const dep of [true, false]) {
    // (arrivals: the same reading of the feed, by its other airport; every
    // row with a code, and the recorded ones)
    const list = dep ? feeds : feeds.filter((x) => x[0] && !x[1]);
    B.__setLang('en');
    const rows = [];
    for (let i = 0; i < list.length; i += 400) rows.push(...B.mapADB({ [dep ? 'departures' : 'arrivals']: list.slice(i, i + 400).map((x, k) => flight(x, i + k, dep)) }, dep ? 'dep' : 'arr'));
    const by = new Map(rows.map((f) => [f.flight, f]));
    list.forEach((x, i) => {
      const f = by.get('AC' + (100000 + i));
      if (!f) { out.push('dropped'); return; }
      const loc = dep ? f.dest : f.origin, r = [f._locIata || '', loc || ''];
      for (const l of (dep ? LANGS : ['en', 'fr'])) {
        B.__setLang(l);
        r.push(B.__row(f, dep, l));
        // the belt and the gate: the row's place as fetchLive named it, read again
        r.push(f._locIata ? B.formatCityIata(loc || f._locIata, f._locIata, l) : B.formatCityIata(loc || '—', '', l));
        r.push(f._locIata ? B.cityCode(f._locIata, '', l) : '');
      }
      // a via stop (_destFlipStops)
      if (dep) r.push(String(B._destFlipStops([{ iata: x[0], city: x[2] }, { iata: 'YYZ', city: 'Toronto' }], 'c')));
      out.push(JSON.stringify(r));
    });
  }
  for (const c of codes) {
    const r = [c];
    for (const l of LANGS) { B.__setLang(l); r.push(B.airportCityNameSafe_v21877(c, l), B.formatCityIata(c, c, l), B._wxCityOf(c)); }
    B.__setLang('en');
    r.push(B.__photo(c), B._wxCityQuery(c), B.__wxCard(c), B._cityForIata(c), String(B._iataFromCityName(c)));
    // every ICAO code a feed can send for it: its first letter, any
    for (const p of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') r.push(B.__locIata({ arrival: { airport: { icao: p + c } } }, 'dep') + B.__locIata({ departure: { airport: { icao: p + c } } }, 'arr'));
    out.push(JSON.stringify(r));
  }
  return out;
}
// the companion app's names (app.html placeOf and cityCodeOf, over shared-names.js), as tests/companion-app-rows.test.js builds them
function app(APP, SHAREDSRC) {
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
  const line = (re) => { const m = APP.match(re); assert.ok(m, String(re)); return m[0]; };
  const ctx = { console };
  ctx.window = ctx;
  vm.runInNewContext(SHAREDSRC, ctx);
  ctx.BoardStrings = require(path.join(JS, 'board-strings.js'));
  vm.runInNewContext('var dispIata=function(c){return c;};var CURAP=\'YQM\';var langRes=function(){return \'en\';};' + line(/^const AIRPORTS=\{[\s\S]*?\n\};/m).replace('const AIRPORTS', 'var AIRPORTS')
    + line(/^const CITY=\{[\s\S]*?\};/m).replace('const CITY', 'var CITY') + fn('_tcCity') + line(/^if\(window\.FIDS_SHARED_CITY\)[^\n]*/m)
    + line(/^for\(var _ck in AIRPORTS\)[^\n]*/m) + 'var _CITY_CODE=null;' + fn('_cityKey') + fn('cityCodeOf') + fn('apSub') + fn('placeOf'), ctx);
  return ctx;
}

// the corpus: every code and name in v24084's tables and this checkout's and
// the floor's table, as a feed sends them (with its code, without it, with an
// ICAO code in its place), and every row the live boards were recorded with
function corpus(...boards) {
  const tables = (B) => ['CITY', 'CITY_FR', 'AP', 'AP_LIST'].map((t) => vm.runInContext(t, B));
  const codes = new Set(U.codes.concat(Object.keys(PLACES.NAME), Object.keys(PLACES.AT)));
  const names = new Map();
  const name = (c, n) => { if (!n) return; if (!names.has(c)) names.set(c, new Set()); names.get(c).add(String(n)); };
  for (const B of boards) {
    const [C, F, A, L] = tables(B);
    for (const T of [C, F]) for (const [c, n] of Object.entries(T)) { codes.add(c); name(c, n); }
    for (const [c, a] of Object.entries(A)) { codes.add(c); name(c, a && a.name); name(c, a && a.city); }
    for (const a of L) if (a && a.c) { codes.add(a.c); name(a.c, a.n); }
  }
  for (const [c, n] of Object.entries(PLACES.NAME)) name(c, n);
  const tcw = (s) => String(s).toLowerCase().replace(/(^|[\s\-\/(.])[a-zà-ÿ]/g, (m) => m.toUpperCase());
  const feeds = [], seen = new Set();
  let sixth = 0;
  const add = (iata, icao, nm) => { const k = iata + '\u0001' + icao + '\u0001' + nm; if (!seen.has(k)) { seen.add(k); feeds.push([iata, icao, nm]); } };
  for (const c of codes) {
    if (!/^[A-Z0-9]{3}$/.test(c)) continue;
    // with its code, and its name as the feed writes it; and a place of the
    // floor's table without its code, by its name and by its code written
    // as a word ('Gao'), which the board reads from the words: every sixth
    // (two thousandths of a second a row, the board's own lookup; every
    // name of every table was read so, with and without its code, in every
    // way, when this test was written)
    add(c, '', ''); add(c, '', c);
    for (const n of names.get(c) || []) { add(c, '', n); add(c, '', tcw(n)); }
    if (own(PLACES.NAME, c) && ++sixth % 6 === 0) { add('', '', PLACES.NAME[c]); add('', '', tcw(c)); }
    // a feed that sends an ICAO code in place of the IATA one: the board
    // reads its last three letters (mapADB), whatever its first (every first
    // letter is read below, prints: __locIata); the whole row once each way
    add('', 'L' + c, '');
    const n0 = [...(names.get(c) || [])][0];
    if (n0) add('', 'E' + c, tcw(n0));
  }
  // the reviews': three letters written as a name, a code written as a word
  for (const w of ['Gao', 'Osh', 'Sui', 'Bor', 'Jam', 'Oyo', 'Abj', 'ABJ', 'Yhi', 'YHI', 'Aaa', 'AAA', 'Abidjan', 'Ulukhaktok', 'Paris', 'Rome', 'Athens', 'Naples']) add('', '', w);
  // the reviewer's: a feed's ICAO code that names another place than the board's code does
  for (const [icao, nm] of [['LYBE', 'Belgrade Nikola Tesla'], ['LSGG', 'Geneva'], ['LSZB', 'Bern'], ['OOMS', 'Muscat'], ['EGNS', 'Isle of Man'], ['UAAA', 'Almaty']]) { add('', icao, ''); add('', icao, nm); }
  for (const [raw, code] of ROWS.recorded) { add(code || '', '', raw); add(code || '', '', String(raw).replace(/\s*\|\s*[A-Z0-9]{3}$/, '')); add('', '', raw); }
  return { feeds, codes: [...codes].filter((c) => /^[A-Z0-9]{3}$/.test(c)).sort() };
}

// the boards compared, the corpus over all their tables, and what each prints (once for both tests)
let RUN_ = null;
function run() {
  if (RUN_) return RUN_;
  const B1 = thisBoard();
  const Bare = board(BOARD_FILES.map((f) => [f, here('fids-current/' + f)]));
  const moved = movedSinceBase();
  const B0 = moved && !moved.length ? board(BOARD_FILES.map((f) => [f, atBase('fids-current/' + f)])) : null;
  const { feeds, codes } = corpus(...[B0, Bare, B1].filter(Boolean));
  // the floor names every place first, by its own naming and the board's
  // helpers, as it does on screen: whatever it did to a table of the board's
  // would show in what the board prints after it
  const E1 = B1.FidsEarth;
  const BF = { formatCityIata: B1.formatCityIata, stripCode: B1._stripCityCode, tableCity: B1.airportCityNameSafe_v21877, normalize: B1.normalizeDisplayCity,
    inTables: (c) => !!(vm.runInContext('CITY', B1)[c] || vm.runInContext('CITY_FR', B1)[c]), placeName: B1.FIDS_EARTH_PLACES.nameOf,
    onlyHere: (c) => !boardAt(c) && own(B1.FIDS_EARTH_PLACES.AT, c), readWords: (w) => B1._iataFromCityName(w) || B1._iataFromRowName(w) || '', at: coordsOf };
  for (const c of codes) {
    for (const text of [c, c + ' | ' + c, 'Belgrade Nikola Tesla | ' + c]) {
      E1.namedBy(BF, c, text); E1.misread(BF, c, text);
      for (const l of LANGS) E1.cityNameOf(BF, c, text, l);
    }
  }
  // ONE BOARD, IN THE ORDER THAT TRIES ITS TWO NOTES. A row whose code the
  // feed did not send is read from the last three letters of its ICAO code,
  // and the board notes that code (_placeCut) and does not name it from
  // the table. First every such row (the corpus sends 'L' + code for each
  // code), and every code by itself: on a board that has met every code
  // that way and no other, nothing at all may differ from a board without
  // the table (Pcut). Then, ON THE SAME BOARD, every row with the feed's own
  // code or none: a code the feed has itself sent outranks the cut, so each
  // place of the table has its name on a board that cut it first (P1). Then the
  // cut rows once more: they are mapped as before, whatever the notes say
  // (Pcut2). (The two kinds were on two boards while a cut lasted as long as
  // the page; a properly coded row then lost its name for weeks to one row
  // with an ICAO code alone, and no test ran one after the other.)
  const sent = feeds.filter((x) => !x[1]), cut = feeds.filter((x) => x[1]);
  const Pcut = prints(B1, cut, codes), PbareCut = prints(Bare, cut, codes);
  const P1 = prints(B1, sent, codes), Pbare = prints(Bare, sent, codes), P0 = B0 ? prints(B0, sent, codes) : null;
  const Pcut2 = prints(B1, cut, []);
  return (RUN_ = { B0, Bare, B1, feeds, sent, cut, codes, P0, Pbare, P1, Pcut, PbareCut, Pcut2 });
}
const diffOf = (A, B, a, b) => {
  const out = [];
  for (let i = 0; i < A.length && out.length < 20; i++) if (A[i] !== B[i]) out.push('\n    ' + a + ': ' + A[i] + '\n    ' + b + ': ' + B[i]);
  return out;
};

// THE NAME A BOARD PRINTS FOR A PLACE ITS TABLES DO NOT NAME, worked out
// here from the table's own data and never by the function under test
// (label): NAME (in French NAME_FR, where it has one); with its state's or province's letters, or its country's
// name in the language on screen, where IN says the name is another place's
// too (IN and IN_MORE, through inOf; the country as the board's own French
// spells it); the city's own French name, cased as the board cases every
// name, where OF says the place is a second airport of a city CITY_FR
// writes otherwise. As the board writes it: in its shared casing (tc), from
// the capitals it holds. (tests/airport-names.test.js holds label, IN and
// OF to this, and the scope: every place of the table, 1,055 of the
// Americas from v24152, every other from v24196.)
const NAMED = Object.keys(PLACES.NAME);
function amName(B, c, l) {
  // (v24196: in French, the French name of NAME_FR where it has one)
  const n = (l === 'fr' && own(PLACES.NAME_FR, c)) ? PLACES.NAME_FR[c] : PLACES.NAME[c], of = PLACES.OF[c], w = PLACES.inOf(c);
  const out = of ? ((l === 'fr' && CITY_FR[of] && CITY_FR[of] !== CITY[of]) ? B.tc(CITY_FR[of]) : n)
    : (!w ? n : n + ', ' + ((/^(?:US|CA)-([A-Z]{2})$/.exec(w) || [])[1] || regionNameOf(w, l)));
  return B.tc(String(out).toUpperCase());
}
// what prints() gives for a place of the Americas the tables do not name:
// a row the feed coded (`dep`: a departure, else an arrival), and the code
// by itself (`bare`: the same code on a board without the table, for what
// must not move: the photo search, the weather query, the name index and
// the reading of an ICAO code)
function amRow(B, c, dep) {
  const r = [c, amName(B, c, 'en') + ' | ' + c];
  for (const l of (dep ? LANGS : ['en', 'fr'])) { const s = amName(B, c, l) + ' | ' + c; r.push(s, s, s); }
  if (dep) {
    // (the via stop, in the language the board was left in, the last; the
    // name as it is, as _destFlipFromItems writes every stop's)
    const n = amName(B, c, LANGS[LANGS.length - 1]);
    r.push('<span class="dest-flip" data-destflip="' + encodeURIComponent(JSON.stringify([{ c: n, ia: c }, { c: 'Toronto', ia: 'YYZ' }])) + '" data-dfk="c">' + n + '</span>');
  }
  return JSON.stringify(r);
}
function amCode(B, c, bare) {
  const r = JSON.parse(bare);
  assert.equal(r[0], c);
  LANGS.forEach((l, i) => {
    const n = amName(B, c, l);
    r[1 + 3 * i] = n.toUpperCase();      // airportCityNameSafe_v21877: in capitals, as CITY is
    r[2 + 3 * i] = n + ' | ' + c;        // formatCityIata
    r[3 + 3 * i] = n;                    // the weather plates' city (_wxCityOf)
  });
  const en = amName(B, c, 'en');
  //  r[10]  the photo search: as on a board without the table
  //  r[11]  the weather query: the same
  r[12] = en;                            // the weather card's title
  // (Colombo, CMB, the one airport AP names and CITY does not:
  // _cityForIata reads AP's own name, Bandaranaike, as before)
  if (c !== 'CMB') r[13] = en.toUpperCase(); // _cityForIata
  //  r[14]  the name index, and r[15..] an ICAO code read as its last three letters: the same
  return JSON.stringify(r);
}

test('the table and the floor change nothing the rows, the belt, the gate, the photos or the weather print, but the name of a place the tables do not name: the board with them and without them', () => {
  const { Bare, B1, sent, cut, codes, Pbare, P1, Pcut, PbareCut, Pcut2 } = run();
  assert.equal(typeof B1.FIDS_EARTH_PLACES, 'object', 'the table is loaded, as the pages load it');
  assert.equal(B1.FidsEarth && typeof B1.FidsEarth.cityNameOf, 'function', 'and the floor');
  assert.equal(Bare.FIDS_EARTH_PLACES, undefined); assert.equal(Bare.FidsEarth, undefined);
  assert.ok(sent.length + cut.length > 33000 && codes.length > 5600, (sent.length + cut.length) + ' feed rows, ' + codes.length + ' codes');
  assert.ok(sent.length > 20000 && cut.length > 10000, sent.length + ' rows with the feed\'s own code or none, ' + cut.length + ' with an ICAO code alone');
  assert.equal(P1.length, Pbare.length);
  // every feed row is a row on the board, so the comparison reads rows
  assert.equal(P1.filter((r) => r === 'dropped').length, 0, 'a feed row was dropped (its time outside the board\'s window?)');
  assert.equal(Pcut.filter((r) => r === 'dropped').length, 0);

  // WHAT MAY DIFFER, AND EXACTLY HOW. prints() gives a departure for every
  // row, then an arrival for every row with a code, then every code. A row
  // the feed coded with a place the tables do not name prints that name,
  // whatever words came with it, in every language; that code by itself
  // prints it too. Everything else is what the board without the table
  // prints: every place the tables name, every row with no code (words that
  // are a code of the table, 'Yhi', are read as before: 'Yhi | YHI'). So the
  // only prints that move are of codes no table named, which printed their
  // code before (where the feed sent no words, and on the gate always).
  assert.ok(NAMED.length >= 6572, NAMED.length + ' places');
  const am = new Set(NAMED);
  const arrivals = sent.filter((x) => x[0]);
  const want = [];
  sent.forEach((x, i) => want.push(am.has(x[0]) ? amRow(Bare, x[0], true) : Pbare[i]));
  arrivals.forEach((x, i) => want.push(am.has(x[0]) ? amRow(Bare, x[0], false) : Pbare[sent.length + i]));
  codes.forEach((c, i) => { const k = sent.length + arrivals.length + i; want.push(am.has(c) ? amCode(Bare, c, Pbare[k]) : Pbare[k]); });
  assert.equal(want.length, P1.length);
  assert.deepEqual(diffOf(want, P1, 'expected', 'printed '), [], 'the table changed something other than the name of a place the tables do not name, or did not name one');
  // (each of them at least with no words, with its code as its words and
  // with its name; a row whose words were the name already printed it)
  const named = sent.filter((x) => am.has(x[0])).length;
  assert.ok(named >= 3 * NAMED.length, named + ' rows of places the tables do not name');
  const moved = P1.filter((r, i) => r !== Pbare[i]).length;
  assert.ok(moved > 4 * NAMED.length && moved <= 2 * named + NAMED.length, moved + ' printed lines differ from the board without the table');
  // (samples, written out)
  const rowOf = (iata, words) => JSON.parse(P1[sent.findIndex((x) => x[0] === iata && x[2] === words)]);
  assert.deepEqual(rowOf('RIH', '').slice(0, 5), ['RIH', 'Río Hato | RIH', 'Río Hato | RIH', 'Río Hato | RIH', 'Río Hato | RIH']);
  assert.equal(rowOf('LOZ', '')[2], 'London, KY | LOZ');
  assert.deepEqual([rowOf('VLN', '')[2], rowOf('VLN', '')[5]], ['Valencia, Venezuela | VLN', 'Valencia, ' + regionNameOf('VE', 'fr') + ' | VLN']);
  assert.deepEqual([rowOf('DET', '')[2], rowOf('DET', '')[5]], ['Detroit | DET', 'Détroit | DET']);
  // (and outside the Americas since v24196: Abidjan, which read 'Abj | ABJ'
  // and the code alone; St. Louis Downtown, which no table named)
  assert.deepEqual(rowOf('ABJ', '').slice(0, 5), ['ABJ', 'Abidjan | ABJ', 'Abidjan | ABJ', 'Abidjan | ABJ', 'Abidjan | ABJ']);
  assert.deepEqual(JSON.parse(Pbare[sent.findIndex((x) => x[0] === 'ABJ' && x[2] === '')]).slice(0, 5), ['ABJ', 'Abj | ABJ', 'ABJ', 'Abj | ABJ', 'ABJ'], 'as it was');
  const codeless = (words) => P1[sent.findIndex((x) => !x[0] && x[2] === words)];
  assert.match(codeless('Yhi'), /^\["","Yhi \| YHI","Yhi \| YHI"/, 'a row with no code prints as before');
  assert.match(codeless('Ulukhaktok'), /^\["","Ulukhaktok","Ulukhaktok"/, 'and a name of the table with no code finds none: the name indexes do not read the table');

  // A CODE THE FEED DID NOT SEND, on the board before the feed sent it:
  // nothing differs, row or code
  assert.equal(Pcut.length, PbareCut.length);
  assert.deepEqual(diffOf(PbareCut, Pcut, 'without the table', 'with it          '), [], 'a row with an ICAO code alone printed otherwise with the table loaded');
  const lybe = cut.findIndex((x) => x[1] === 'LYBE' && x[2]);
  assert.match(Pcut[lybe], /^\["YBE","Belgrade Nikola Tesla \| YBE"/, 'Belgrade\'s LYBE reads YBE on the rows, as it always has, and is never named Uranium City');

  // AFTER THE FEED HAS SENT EVERY CODE ITSELF, on that same board: P1 above
  // is every place of the table by its name on the board that had cut it; and
  // the rows that were cut, mapped again, are mapped as before, every one
  // (the row's code and its words: its first two prints). What the board
  // prints for such a row by its code alone may then be the name the feed's
  // own rows of that code have, and only for a code of the table.
  assert.equal(Pcut2.length, cut.length);
  const asMapped = (r) => JSON.stringify(JSON.parse(r).slice(0, 2));
  const remapped = [];
  let healed = 0;
  cut.forEach((x, i) => {
    if (asMapped(Pcut2[i]) !== asMapped(PbareCut[i]) && remapped.length < 20) remapped.push(x[1] + ' ' + JSON.stringify(x[2]) + ': ' + asMapped(PbareCut[i]) + ' -> ' + asMapped(Pcut2[i]));
    if (Pcut2[i] !== PbareCut[i]) { healed++; assert.ok(am.has(JSON.parse(Pcut2[i])[0]), x[1] + ': ' + Pcut2[i]); }
  });
  assert.deepEqual(remapped, [], 'a row whose code was cut from an ICAO code took the table\'s name as it was mapped');
  assert.ok(healed >= NAMED.length, healed + ' cut rows of a code the feed has since sent');
  assert.match(Pcut2[lybe], /^\["YBE","Belgrade Nikola Tesla \| YBE"/);

  // and the board's tables are as they were, every entry
  for (const B of [B1]) {
    for (const t of ['CITY', 'CITY_FR', 'AP', 'AP_LIST', 'COORDS', 'GATE_AP', 'window.AIRPORT_COORDS']) {
      assert.equal(JSON.stringify(vm.runInContext(t, B)), JSON.stringify(vm.runInContext(t, Bare)), t);
    }
  }
});

test('the rows, the belt, the gate, the companion app, the photos and the weather print every place as v24084 did, the floor\'s table loaded beside them', (t) => {
  if (!atBase) { t.skip('v24084 (e8cd4063) is not in this checkout\'s history'); return; }
  const moved = movedSinceBase();
  if (moved.length) { t.skip('the rows\' scripts have changed since v24084 (' + moved.join(', ') + '): the board with and without the table holds it to the names of the Americas'); return; }
  const { sent, cut, P0, P1, Pcut } = run();
  assert.equal(P1.length, P0.length);
  assert.deepEqual(diffOf(P0, P1, 'v24084', 'now   '), [], 'printed differently from v24084');
  // the reviewer's: an ICAO code is read as its last three letters, as it was
  const at = cut.findIndex((x) => x[1] === 'LYBE' && x[2]);
  assert.match(Pcut[at], /^\["YBE","Belgrade Nikola Tesla \| YBE"/, 'Belgrade\'s LYBE reads YBE on the rows, as v24084 read it');
  // the companion app: its names and its lookup, v24084's
  const A0 = app(atBase('fids-current/app.html'), atBase('fids-current/js/shared-names.js'));
  const A1 = app(here('fids-current/app.html'), here('fids-current/js/shared-names.js'));
  const bad = [];
  for (const [c, , nm] of sent) {
    const k = JSON.stringify([A0.placeOf(c, nm), A0.cityCodeOf(nm)]), k1 = JSON.stringify([A1.placeOf(c, nm), A1.cityCodeOf(nm)]);
    if (k !== k1 && bad.length < 20) bad.push(`${c} ${JSON.stringify(nm)}: ${k} -> ${k1}`);
  }
  assert.deepEqual(bad, [], 'the companion app names a place differently from v24084');
});

// the board's row helpers out of fids-core.js, as the fixture's rows were
// printed (tests/earth-floor-places.test.js makes them so too)
function rowHelpers() {
  const blockFrom = (src, at) => { let d = 0, j = src.indexOf('{', at); for (; j < src.length; j++) { if (src[j] === '{') d++; else if (src[j] === '}' && --d === 0) break; } return src.slice(at, j + 1); };
  const fn = (name) => { const i = CORE.lastIndexOf('\nfunction ' + name + '('); assert.ok(i >= 0, name); return blockFrom(CORE, i + 1); };
  const between = (a, b) => { const i = CORE.indexOf(a), j = CORE.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return CORE.slice(i, j); };
  const upAt = CORE.indexOf('const _UPPER_TOKENS');
  const src = [
    'var AIRPORT_DISPLAY_IATA = { YHU: "MET" };',
    CORE.slice(upAt, CORE.indexOf(']);', upAt) + 3),
    CORE.slice(CORE.indexOf('var _CITY_CODE_TAIL = '), CORE.indexOf('\n', CORE.indexOf('var _CITY_CODE_TAIL = '))),
    CORE.slice(CORE.indexOf('\nvar _CITY2IATA = null;') + 1, CORE.indexOf('\nfunction formatCityIata(') + 1),
    ...['_dispIata', '_realIata', 'tc', 'airportCityNameSafe_v21877', '_isRealApCode', '_cityWholeName', '_cityWordIsCode', 'normalizeDisplayCity',
      'formatCityIata', '_stripCityCode', '_cityHasCode', 'cityCode'].map(fn),
    'function rowCity(f, isDep, lang) {',
    between('    const loc       = isDep ? f.dest : f.origin;', '    // v23925 — the row as shown (_fidsShownRow)'),
    '  return cityDisp;',
    '}',
    'return { rowCity, airportCityNameSafe_v21877 };'
  ].join('\n');
  return new Function('CITY', 'CITY_FR', 'AP', 'AP_LIST', 'COORDS', 'GATE_AP', 'window', 'BoardStrings', 'getLang', src)(CITY, CITY_FR, AP, AP_LIST, COORDS, GATE_AP, { AIRPORT_COORDS },
    require(path.join(JS, 'board-strings.js')), () => 'en');
}

test('every row the live boards were recorded with prints what it printed in v24067, in English and in French', (t) => {
  // (held while the rows' scripts are v24084's, as the comparison with
  // v24084 is: a later change that means a row to print otherwise is not
  // held to v24067)
  const moved = movedSinceBase();
  if (moved && moved.length) { t.skip('the rows\' scripts have changed since v24084 (' + moved.join(', ') + ')'); return; }
  const B = rowHelpers();
  assert.ok(ROWS.recorded.length >= 860, ROWS.recorded.length + ' rows');
  const bad = [];
  for (const [raw, code, en, fr] of ROWS.recorded) {
    const e = B.rowCity({ dest: raw, _locIata: code }, true, 'en'), f = B.rowCity({ dest: raw, _locIata: code }, true, 'fr');
    if (e !== en) bad.push(`${raw} | ${code}: '${en}' -> '${e}'`);
    if (f !== fr) bad.push(`${raw} | ${code} (fr): '${fr}' -> '${f}'`);
  }
  assert.deepEqual(bad, []);
  // a row the feed named keeps its words; a row with nothing but a code the
  // board's tables do not name prints the code, as it always has
  assert.equal(B.rowCity({ dest: 'Abidjan Felix Houphouet-Boigny | ABJ', _locIata: 'ABJ' }, true, 'en'), 'Abidjan Felix Houphouet-Boigny | ABJ');
  assert.equal(B.rowCity({ dest: 'ABJ', _locIata: 'ABJ' }, true, 'en'), 'ABJ');
  assert.equal(B.airportCityNameSafe_v21877('ABJ', 'en'), '', 'the rows\' tables do not name Abidjan');
});

// ── the floor names them ───────────────────────────────────────────────────

test('the map names a place CITY and CITY_FR do not name by its own table, whatever the row\'s words, and keeps the row\'s words for the rest', () => {
  const B = thisBoard();
  const BF = { formatCityIata: B.formatCityIata, stripCode: B._stripCityCode, tableCity: B.airportCityNameSafe_v21877, normalize: B.normalizeDisplayCity,
    inTables: (c) => !!(CITY[c] || CITY_FR[c]), placeName: PLACES.nameOf };
  for (const l of ['en', 'fr', 'de', 'ja']) {
    assert.equal(E.cityNameOf(BF, 'ABJ', 'Abidjan Felix Houphouet-Boigny | ABJ', l), 'Abidjan');
    assert.equal(E.cityNameOf(BF, 'ABJ', 'Abj | ABJ', l), 'Abidjan', 'a row that prints the code alone');
    assert.equal(E.cityNameOf(BF, 'BWE', 'Braunschweig/Wolfsburg | BWE', l), 'Braunschweig');
    assert.equal(E.cityNameOf(BF, 'NDJ', "N'djamena | NDJ", l), "N'Djamena");
  }
  // a place the board's tables name keeps its row's words, as before
  assert.equal(E.cityNameOf(BF, 'YUL', 'Montreal | YUL', 'fr'), 'Montréal');
  assert.equal(E.cityNameOf(BF, 'ORD', "Chicago · O'Hare | ORD", 'en'), 'Chicago');
  // a name that is its own code is a name (Ahe, Yap, Ufa), and a code no table names is not drawn
  for (const c of ['AHE', 'YAP', 'UFA', 'ABJ']) assert.equal(E.namedBy(BF, c, c), true, c);
  assert.equal(E.namedBy(BF, 'ZZZ', 'ZZZ'), false);
  assert.equal(E.namedBy(Object.assign({}, BF, { placeName: null }), 'AHE', 'AHE'), false, 'without the floor\'s table, as before');
  assert.match(MOD, /function hasName\(code, text\) \{[\s\S]{0,600}return \(nameSeen\[k\] = namedBy\(B, code, text\) && !misread\(B, code, text\)\);/);
});

test('a code the feed never sent is not drawn: Belgrade\'s LYBE reads YBE on the rows, and the map draws no line to Uranium City', () => {
  const B = thisBoard();
  const BF = { inTables: (c) => !!(CITY[c] || CITY_FR[c]), placeName: PLACES.nameOf, onlyHere: (c) => !boardAt(c) && own(PLACES.AT, c),
    readWords: (w) => B._iataFromCityName(w) || B._iataFromRowName(w) || '', at: coordsOf };
  for (const [code, words] of [['YBE', 'Belgrade Nikola Tesla | YBE'], ['SGG', 'Geneva Cointrin | SGG'], ['OMS', 'Muscat International | OMS'], ['GNS', 'Isle of Man | GNS']]) {
    assert.ok(BF.onlyHere(code), code + ' is placed by the floor\'s table alone');
    assert.equal(E.misread(BF, code, words), true, words);
  }
  // words that name the place, or no other place, or no words at all: drawn
  for (const [code, words] of [['AHN', 'Athens Ben Epps | AHN'], ['PRX', 'Paris Cox Field | PRX'], ['DJJ', 'Sentani | DJJ'], ['YBE', 'Ybe | YBE'], ['YBE', 'Uranium City | YBE'],
    ['ABJ', 'Abidjan Felix Houphouet-Boigny | ABJ'], ['AFW', 'Fort Worth Alliance | AFW'], ['YBE', '']]) assert.equal(E.misread(BF, code, words), false, words);
  // a place the board's own tables place is drawn as v24067 drew it
  assert.equal(E.misread(BF, 'BEG', 'Uranium City | BEG'), false);
  assert.equal(E.MISREAD_KM, 300);
});

// ── a name that is another place's too (v24073) ────────────────────────────

const kmApart = (a, b) => { const r = Math.PI / 180, d = Math.sin((b[0] - a[0]) * r / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin((b[1] - a[1]) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(Math.min(1, d))); };
const BS_ = require(path.join(JS, 'board-strings.js'));
const NINE = ['en', 'fr', 'es', 'de', 'it', 'pt', 'ja', 'zh', 'ar'];
// the board's own (fids-earth.js boardFns regionName)
// (and the board's own French first, where the browser's fr-CA differs from
// it: CITY_FR writes BELIZE, Intl writes Bélize and Vénézuéla; js/earth-places.js REGION_FR)
const FR_OWN = { BZ: 'Belize', VE: 'Venezuela' };
const regionNameOf = (cc, l) => { if (l === 'fr' && own(FR_OWN, cc)) return FR_OWN[cc]; try { return new Intl.DisplayNames([BS_.intl(l)], { type: 'region' }).of(cc) || cc; } catch (e) { return cc; } };

test('a name of the floor\'s table that CITY gives a place elsewhere is printed with where it is, in the language on screen; a city\'s own other airports keep its name', () => {
  // (read as a passenger reads them: without accents, case, punctuation or
  // the difference between St and Saint, so Mérida is Merida and Saint
  // Louis is St Louis)
  const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/['\u2019\u02bc]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').replace(/\b(SAINTE?|STE?)\b/g, 'ST').trim();
  assert.equal(fold('Mérida'), fold('MERIDA')); assert.equal(fold('Saint Louis'), fold('ST LOUIS')); assert.equal(fold('St. Thomas'), fold('St Thomas'));
  assert.notEqual(fold('La Grande-4'), fold('LA GRANDE'));
  // (v24196: an apostrophe joins its word, so St Johns is St. John's and St Marys St Mary's)
  assert.equal(fold('St Johns'), fold("ST. JOHN'S")); assert.equal(fold('St Marys'), fold("ST MARY'S"));
  const byFold = (T) => { const o = new Map(); for (const [d, v] of Object.entries(T)) { const k = fold(v); if (!o.has(k)) o.set(k, []); o.get(k).push(d); } return o; };
  const CITY_BY = byFold(CITY), CITY_FR_BY = byFold(CITY_FR);
  // (v24196: by CITY's names and CITY_FR's, which hold one more: Bagdad,
  // Arizona, and Baghdad, which CITY_FR writes BAGDAD)
  const namesakes = (c) => [...new Set((CITY_BY.get(fold(PLACES.NAME[c])) || []).concat(CITY_FR_BY.get(fold(PLACES.NAME[c])) || []))].filter((d) => d !== c);
  const homonyms = Object.keys(PLACES.NAME).filter((c) => namesakes(c).length);
  // (v24152: 213 with Ogle, named Georgetown as the city it serves, and
  // Canefield, named Dominica as the island's main airport is; v24196: 439
  // with the places of the whole world, every airport OurAirports codes)
  assert.equal(homonyms.length, 439, 'the floor\'s names that CITY or CITY_FR gives another place');
  assert.equal(Object.keys(PLACES.IN).length, 189);
  assert.ok(homonyms.includes('BGT') && (CITY_FR_BY.get('BAGDAD') || []).includes('BGW'), 'Bagdad, AZ');
  // (153 more carry where they are that this rule cannot find, IN_MORE:
  // their name is another place's of the table itself, or a country's, and
  // CITY gives it to no one. inOf reads both; tests/airport-names.test.js
  // holds them.)
  assert.equal(Object.keys(PLACES.IN_MORE).length, 153);
  for (const [c, w] of Object.entries(PLACES.IN_MORE)) { assert.ok(!homonyms.includes(c) && !own(PLACES.IN, c), c); assert.equal(PLACES.inOf(c), w); }
  for (const [c, w] of Object.entries(PLACES.IN)) {
    assert.ok(homonyms.includes(c), c + ' is one of them');
    assert.match(w, /^(US|CA)-[A-Z]{2}$|^[A-Z]{2}$/, c);
    assert.equal(/^(US|CA)-/.test(w) ? w.slice(0, 2) : w, CC[c] || (/^(US|CA)-/.test(w) ? w.slice(0, 2) : w), c + ': the country table agrees');
    // farther than 100 km from every place CITY gives the name, and in
    // another country (or, in the United States and Canada, maybe another
    // state or province)
    for (const d of namesakes(c)) {
      assert.ok(kmApart(coordsOf(c), coordsOf(d)) > 100, c + ' and ' + d);
      if (!/^(US|CA)-/.test(w) && CC[d]) assert.notEqual(CC[d], w, c + ' and ' + d + ' share a country');
    }
  }
  // the 250 others are the city's own other airports: within 100 km of a
  // place CITY gives the name (OF, 246 of them: Batajnica for Belgrade, the
  // Hong Kong heliport, Biggin Hill for London, Allegheny County for
  // Pittsburgh, North Island for San Diego, St. Louis Downtown for St
  // Louis), or in its country (four prefectures of China whose two
  // airports stand farther apart)
  // (one the country table does not have: OurAirports puts Dejiang in
  // Guizhou with Tongren's other airport)
  const kept = homonyms.filter((c) => !own(PLACES.IN, c)), ccOf = (c) => CC[c] || { DEJ: 'CN' }[c];
  assert.equal(kept.length, 250);
  assert.deepEqual(kept.filter((c) => !own(PLACES.OF, c)), ['DEJ', 'GZG', 'LGZ', 'SYM']);
  for (const c of kept) {
    const near = namesakes(c).some((d) => kmApart(coordsOf(c), coordsOf(d)) <= 100);
    assert.ok(near || namesakes(c).some((d) => CC[d] && CC[d] === ccOf(c)), c + ' ' + PLACES.NAME[c]);
  }
  for (const c of ['BJY', 'HHP', 'BQH', 'AGC', 'NZY', 'BLB']) assert.ok(kept.includes(c), c);
  // La Grande-4 is named as OurAirports names it, not as La Grande
  // Rivière's La Grande (YGL), 265 km away in the same province, where no
  // two letters could tell them apart
  assert.equal(PLACES.nameOf('YAH'), 'La Grande-4'); assert.ok(!homonyms.includes('YAH'));
  assert.ok(kmApart(coordsOf('YAH'), coordsOf('YGL')) > 260);
  // (Zhukovsky's Moscow and Ratmalana's Colombo share their names with the
  // floor's own Sheremetyevo and Bandaranaike, not with CITY: the same city)
  assert.equal(PLACES.nameOf('ZIA'), 'Moscow'); assert.equal(PLACES.nameOf('DWO'), 'Colombo');
  assert.deepEqual(Object.fromEntries(['YHG', 'LOZ', 'YQS', 'ONO', 'AHN', 'PRX', 'VLN', 'BLA', 'BQT', 'NCS', 'HLT', 'ZIC'].map((c) => [c, PLACES.inOf(c)])),
    { YHG: 'CA-NL', LOZ: 'US-KY', YQS: 'CA-ON', ONO: 'US-OR', AHN: 'US-GA', PRX: 'US-TX', VLN: 'VE', BLA: 'VE', BQT: 'BY', NCS: 'ZA', HLT: 'AU', ZIC: 'CL' });
  // the five that differ from CITY's by an accent or by St and Saint alone
  // (Mérida in Venezuela and Mexico's Merida, Córdoba in Spain and
  // Argentina's Cordoba, Concepción in Paraguay and Chile's Concepcion, Orán
  // in Argentina and Algeria's Oran, Saint Louis in Senegal and St Louis)
  assert.deepEqual(Object.fromEntries(['MRD', 'ODB', 'CIO', 'ORA', 'XLS'].map((c) => [c, [PLACES.inOf(c), namesakes(c).join()]])),
    { MRD: ['VE', 'MID'], ODB: ['ES', 'COR'], CIO: ['PY', 'CCP'], ORA: ['AR', 'ORN'], XLS: ['SN', 'STL'] });
  assert.equal(PLACES.inOf('yhg'), 'CA-NL'); assert.equal(PLACES.inOf('YYG'), ''); assert.equal(PLACES.inOf('ZIA'), '');

  // the floor prints them so, in the language on screen (the board's locale)
  const BF = { inTables: (c) => !!(CITY[c] || CITY_FR[c]), placeName: PLACES.nameOf, placeIn: PLACES.inOf, regionName: regionNameOf };
  const of = (c, l) => E.cityNameOf(BF, c, c + ' | ' + c, l);
  assert.equal(of('YHG', 'en'), 'Charlottetown, NL');
  assert.equal(of('LOZ', 'fr'), 'London, KY');
  assert.equal(of('YQS', 'en'), 'St Thomas, ON');
  assert.equal(of('ONO', 'de'), 'Ontario, OR');
  assert.equal(of('AHN', 'en'), 'Athens, GA');
  assert.equal(of('PRX', 'es'), 'Paris, TX');
  assert.equal(of('VLN', 'en'), 'Valencia, Venezuela');
  // (v24152: the country as the board's own French spells it, as CITY_FR
  // writes BELIZE; the browser's fr-CA gave 'Valencia, Vénézuéla')
  assert.equal(of('VLN', 'fr'), 'Valencia, Venezuela'); assert.equal(of('CZH', 'fr'), 'Corozal, Belize');
  assert.equal(CITY_FR.BZE, 'BELIZE', 'the board\'s own French table writes it so');
  const frCA = (cc) => new Intl.DisplayNames(['fr-CA'], { type: 'region' }).of(cc);
  assert.deepEqual([PLACES.regionOf('VE', 'fr', frCA), PLACES.regionOf('BZ', 'fr', frCA), PLACES.regionOf('CL', 'fr', frCA), PLACES.regionOf('EC', 'fr', frCA)], ['Venezuela', 'Belize', 'Chili', 'Équateur']);
  assert.deepEqual([PLACES.regionOf('VE', 'fr', () => 'Vénézuéla'), PLACES.regionOf('VE', 'es', () => 'Vénézuéla'), PLACES.regionOf('VE', 'fr'), PLACES.regionOf('VE', 'fr', () => 'VE')], ['Venezuela', 'Vénézuéla', '', '']);
  assert.equal(of('BLA', 'it'), 'Barcelona, Venezuela');
  assert.equal(of('BQT', 'pt'), 'Brest, Bielorrússia');
  assert.equal(of('NCS', 'de'), 'Newcastle, Südafrika');
  assert.equal(of('HLT', 'es'), 'Hamilton, Australia');
  assert.equal(of('ZIC', 'fr'), 'Victoria, Chili');
  assert.equal(of('VLN', 'ja'), 'Valencia, ベネズエラ');
  assert.equal(of('VLN', 'zh'), 'Valencia, 委内瑞拉');
  assert.equal(of('VLN', 'ar'), 'Valencia, فنزويلا');
  assert.equal(of('LOZ', 'ja'), 'London, KY');
  assert.equal(of('MRD', 'es'), 'Mérida, Venezuela');
  assert.equal(of('ODB', 'en'), 'Córdoba, Spain');
  assert.equal(of('XLS', 'fr'), 'Saint Louis, Sénégal');
  assert.equal(of('ORA', 'de'), 'Orán, Argentinien');
  assert.equal(of('CIO', 'pt'), 'Concepción, Paraguai');
  assert.equal(of('YAH', 'en'), 'La Grande-4');
  for (const c of ['ZIA', 'BJY', 'DWO', 'HHP', 'YYG']) for (const l of NINE) assert.ok(!/,/.test(of(c, l)), c + ' ' + l + ': ' + of(c, l));
  // every country's name is the language's own, never the English one or
  // the code, in each of the nine
  for (const w of new Set(Object.values(PLACES.IN).filter((x) => !/^(US|CA)-/.test(x)))) {
    const n = NINE.map((l) => E.placeIn(BF, 'X', w, l));
    for (const [i, s] of n.entries()) assert.ok(!s.endsWith(' ' + w), w + ' in ' + NINE[i] + ': ' + s);
    assert.notEqual(n[6], n[0], w + ': Japanese is not English');
    assert.notEqual(n[8], n[0], w + ': Arabic is not English');
  }
  // without a country's name in the language (no Intl.DisplayNames), its two letters
  assert.equal(E.placeIn({}, 'Valencia', 'VE', 'fr'), 'Valencia, VE');
  assert.equal(E.placeIn({ regionName: () => '' }, 'Valencia', 'VE', 'fr'), 'Valencia, VE');
  // what a row's words are read against is the name itself (misread)
  assert.match(MOD, /var mine = wordsOf\(floorNameBare\(B, c, 'en'\)\)/);
  // and the browser's helpers give it (js/earth-places.js inOf; the
  // country's name in the board's locale, BoardStrings.intl)
  assert.match(MOD, /placeIn: function \(c\) \{ return \(PLACES && PLACES\.inOf\) \? PLACES\.inOf\(c\) : ''; \},/);
  assert.match(MOD, /regionName: function \(cc, l\) \{\n        var B = S\(\), ask = function \(c2, l2\) \{ return new Intl\.DisplayNames\(\[B\.intl\(l2\)\], \{ type: 'region' \}\)\.of\(c2\) \|\| ''; \};\n        try \{ return \(\(PLACES && PLACES\.regionOf\) \? PLACES\.regionOf\(cc, l, ask\) : ask\(cc, l\)\) \|\| cc; \} catch \(e\) \{ return cc; \}\n      \},/);
});

test('a longer name is measured with what it adds and placed by the same rules: Charlottetown and Charlottetown, NL on one floor', () => {
  const here = coordsOf('YQM');
  const P = E.placesFrom([{ _locIata: 'YYG', dest: 'Charlottetown | YYG', status: 'scheduled', _sortTs: Date.UTC(2026, 9, 20, 15) }, { _locIata: 'YHG', dest: 'Charlottetown | YHG', status: 'scheduled', _sortTs: Date.UTC(2026, 9, 20, 16) }],
    { dir: 'dep', ap0: 'YQM', now: Date.UTC(2026, 9, 20, 12), coords: coordsOf, tz: zoneOf });
  const BF = { inTables: (c) => !!(CITY[c] || CITY_FR[c]), placeName: PLACES.nameOf, placeIn: PLACES.inOf, regionName: regionNameOf, tableCity: (c) => (CITY[c] ? 'Charlottetown' : '') };
  const places = P.list.map((p) => { const names = ['en', 'fr'].map((l) => E.cityNameOf(BF, p.code, p.raw, l)); return Object.assign({}, p, { name: names[0], names }); });
  assert.deepEqual(places.map((p) => p.name), ['Charlottetown', 'Charlottetown, NL']);
  const W = 1920, H = 420, measure = (s, f) => String(s).length * f * 0.56;
  const view = E.chooseView(here, places, W, H);
  const L = E.layout({ view, W, H, here, full: true, places, timeOf: () => '', hereTz: 'America/Moncton', measure });
  const lab = L.labels.find((l) => l.code === 'YHG');
  assert.ok(lab, 'named');
  assert.equal(lab.rows[0].texts[0].s, 'Charlottetown, NL');
  assert.ok(lab.box.x1 - lab.box.x0 >= measure('Charlottetown, NL', lab.rows[0].texts[0].fs) - 0.01, 'its box holds the whole name');
  assert.ok(L.labels.some((l) => l.code === 'YYG' && l.rows[0].texts[0].s === 'Charlottetown'), 'and Prince Edward Island\'s is Charlottetown');
});
