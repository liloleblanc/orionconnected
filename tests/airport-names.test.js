'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// EVERY AIRPORT THAT HAS A NAME PRINTS IT, ON EVERY SCREEN, WORLDWIDE
//
// Reported from a live gate, twice. Montréal's A68, a flight to Río Hato in
// Panama (RIH), printed 'Rih' and its map 'To RIH' (v24152 named the 1,055
// places of the Americas the board's tables do not name, from the map's own
// table, js/earth-places.js NAME). Then Orlando's C241A, JetBlue B6 9000 to
// St. Louis Downtown (CPS, in Cahokia, Illinois), printed 'CPS': no table
// named it at all, because the map's table held only airports with airline
// service. And outside the Americas the table's names were never read:
// Sydney's gates printed 'Apw' for Apia, JFK's 'Abj' for Abidjan.
//
// THE RULE (v24196)
//   · The map's table names every airport OurAirports gives an IATA code
//     (closed ones left out), any type: airports, airfields, heliports,
//     seaplane bases. Where CITY and CITY_FR have no name for a code and the
//     table has one, every screen that prints a place prints that name,
//     anywhere in the world: the gate's destination and origin, its map
//     label, the departures and arrivals rows, the belt sign, the phone
//     screens, the companion app, the weather card.
//     Cased as every name is.
//   · A name that is another place's too is printed with where it is, as the
//     map prints it: 'London, KY', 'Valencia, Venezuela', 'Perth, United
//     Kingdom' (the country in the language on screen). Another place's: one
//     CITY names elsewhere (IN, v24073), another place of the table itself,
//     more than 100 km away or in another country (IN_MORE), or a country's
//     (Peru in Indiana). Of a name the table alone gives, the one airport
//     larger than every other of it keeps the bare name (Oxford's in
//     England; Oxford, CT and Oxford, OH beside it). A country is spelt as
//     the board's own French spells it (Belize, Venezuela), and where no
//     country's name can be had the name prints bare, never with the
//     country's two letters.
//   · A city's second airport, within 100 km, takes the city's name, and its
//     French name on a French board (Détroit for DET, Londres for BQH, St
//     Louis for CPS).
//   · A place CITY and CITY_FR name prints what it printed; and the 1,055 of
//     the Americas print what they printed at v24152
//     (tests/fixtures/americas-names-v24152.tsv).
//   · A code the feed never sent is never named from the table: a row whose
//     code was cut from an ICAO code (Belgrade's LYBE reads YBE, which is
//     Uranium City's), and a row with no code at all, print as before. A
//     CODE THE FEED HAS ITSELF SENT, in its IATA field, on that page,
//     outranks the cut. The row that was cut still reads the tables alone.
//   · A via stop is the bare name ('London', not 'London, KY': in a list of
//     stops a comma reads as one more stop).
//   · A code no table names at all takes the place in the airport name its
//     feed sent with it (the airport words off), only where that is a plain
//     name.
//   · Nothing is copied into CITY: the name indexes that find a row's code
//     from its words, the reading of a last word as a code, the photo search
//     and the weather query read the board's tables alone, as before.
//
// The board is the whole fids-core.js, run in a page of its own with the
// scripts the pages load before it, with the table and without it; the
// gate's lines are cut from its source (tests/airport-names-surfaces.js).
// The list of every airport the boards name is docs/airport-names.md, held
// to the same board at the end. (tests/airport-names-guard.test.js holds
// every OurAirports code and every code of the live sweep to a name;
// tests/earth-places.test.js compares the two boards over 33,000 feed rows.)
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const H = require('./airport-names-surfaces.js');

const { ROOT, JS, CORE, APP, LIST, BS, gate, through, mapped, surfaces, gateSurfaces, mapNote } = H;
const PLACES = require(path.join(JS, 'earth-places.js'));
const E = require(path.join(JS, 'fids-earth.js'));
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

const NINE = ['en', 'fr', 'es', 'de', 'it', 'pt', 'ja', 'zh', 'ar'];
// a country's name in a language, in the board's locale (fids-earth.js
// boardFns regionName); the board's own French where the browser's fr-CA
// differs from it (CITY_FR writes BELIZE: js/earth-places.js REGION_FR)
const FR_OWN = { BZ: 'Belize', VE: 'Venezuela' };
const regionNameOf = (cc, l) => { if (l === 'fr' && own(FR_OWN, cc)) return FR_OWN[cc]; try { return new Intl.DisplayNames([BS.intl(l)], { type: 'region' }).of(cc) || cc; } catch (e) { return cc; } };

// the board with the map's table, as the pages load it, and without
let WITH_ = null, WITHOUT_ = null;
const withTable = () => WITH_ || (WITH_ = LIST.board(ROOT));
const without = () => WITHOUT_ || (WITHOUT_ = LIST.board(ROOT, { places: false }));
let TABLES_ = null;
const tables = () => TABLES_ || (TABLES_ = { CITY: without().__table('CITY'), CITY_FR: without().__table('CITY_FR'), AP: without().__table('AP') });

// every place the table names, and the 1,055 of the Americas the boards
// named at v24152, with what they printed then
const ALL = Object.keys(PLACES.NAME).sort();
const V24152 = fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'americas-names-v24152.tsv'), 'utf8').split('\n')
  .filter((l) => l && !l.startsWith('#')).map((l) => { const [code, en, fr, mark] = l.split('\t'); return { code, en, fr, added: mark === '+' }; });
const AMERICAS = V24152.filter((r) => r.added).map((r) => r.code).sort();
const OURAIRPORTS = H.OURAIRPORTS;

// ── the rule, worked out from the table's data ─────────────────────────────

const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/['\u2019\u02bc]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').replace(/\b(SAINTE?|STE?)\b/g, 'ST').trim();
const km = (a, b) => { const r = Math.PI / 180, d = Math.sin((b[0] - a[0]) * r / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin((b[1] - a[1]) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(Math.min(1, d))); };
const pair = (v) => (v ? [+(v.lat != null ? v.lat : v[0]), +(v.lon != null ? v.lon : (v.lng != null ? v.lng : v[1]))] : null);
let AT_ = null;
const at = (c) => {
  if (!AT_) { const B0 = without(); AT_ = { COORDS: B0.__table('COORDS'), GATE_AP: B0.__table('GATE_AP'), AC: B0.AIRPORT_COORDS }; }
  return pair(AT_.COORDS[c]) || pair(AT_.AC[c]) || pair(AT_.GATE_AP[c]) || pair(PLACES.AT[c]);
};
// The name a board prints for a place of the table in a language, as the
// table writes it: NAME (in French NAME_FR, where it has one); with its state's or province's letters, or its
// country's name in that language, where IN or IN_MORE says the name is
// another place's too (inOf reads both); the city's own French name, cased
// as the board cases every name, where OF says the place is a second
// airport of a city CITY_FR writes otherwise.
function want(c, l) {
  const { CITY, CITY_FR } = tables();
  const n = (l === 'fr' && own(PLACES.NAME_FR, c)) ? PLACES.NAME_FR[c] : PLACES.NAME[c], of = PLACES.OF[c], w = PLACES.inOf(c);
  if (of) return (l === 'fr' && CITY_FR[of] && CITY_FR[of] !== CITY[of]) ? without().tc(CITY_FR[of]) : n;
  if (!w) return n;
  const st = /^(?:US|CA)-([A-Z]{2})$/.exec(w);
  return n + ', ' + (st ? st[1] : regionNameOf(w, l));
}
// and as the board writes it: in its shared casing (tc), from the capitals
// its tables hold. The same words but where a name holds what its capitals
// cannot give back (N'Djamena, Lac La Biche, Aydın): those, written out below.
const printedAs = (s) => without().tc(String(s).toUpperCase());

// ── 1. every place of the table ────────────────────────────────────────────

test('every place of the table is named on the boards, anywhere in the world: 6,572 that the board\'s tables do not name; the Americas are no longer a limit', () => {
  const { CITY, CITY_FR } = tables();
  assert.equal(ALL.length, 6572);
  assert.equal(AMERICAS.length, 1055);
  // each is in no table of the board's or the app's, has a position but for one, and is named
  const SHARED = {}; vm.runInNewContext(fs.readFileSync(path.join(JS, 'shared-names.js'), 'utf8'), { window: SHARED });
  for (const c of ALL) {
    assert.ok(!CITY[c] && !CITY_FR[c] && !SHARED.FIDS_SHARED_CITY[c], c + ' is in no table of the board\'s');
    assert.ok(PLACES.label(c, 'en'), c + ' is named');
    if (!['EBM', 'KUB', 'KRV'].includes(c)) assert.ok(at(c), c + ' has a position');
  }
  // (El Borma's EBM is named and left off the map, as since v24067: its
  // code once stood on Pamplona in the gate table; and KUB and KRV, which
  // the board's country table put in Korea and Russia and OurAirports in
  // Brunei and Kenya, as since v24070, a guess either way for a position:
  // the table agrees since v24196, and their positions are not read yet)
  assert.deepEqual(['EBM', 'KUB', 'KRV'].map((c) => [PLACES.NAME[c], at(c), PLACES.zones[c]]), [['El Borma', null, undefined], ['Seria', null, undefined], ['Kimwarer', null, undefined]]);
  // the ones the Americas had kept out, and the ones no table had
  for (const [c, n] of Object.entries({ ABJ: 'Abidjan', APW: 'Apia', CMB: 'Colombo', BWE: 'Braunschweig', NBE: 'Enfidha', TBU: "Nuku'alofa", LDH: 'Lord Howe Island', SUK: 'Sakkyryr',
    CPS: 'St Louis', DTX: 'McKinney', LCQ: 'Lake City', GXY: 'Greeley', ISL: 'Istanbul', BSI: 'Balesin', IVD: 'Nusantara', HSH: 'Las Vegas', SPA: 'Spartanburg', AAH: 'Aachen',
    KKY: 'Kilkenny', MFN: 'Milford Sound' })) assert.equal(PLACES.label(c, 'en'), n, c);
  // the 1,055 are of the Americas as they were, and no longer alone
  for (const c of AMERICAS) assert.ok(PLACES.americas(c) && own(PLACES.NAME, c), c);
  assert.ok(ALL.filter((c) => !PLACES.americas(c)).length > 4000);
  for (const c of ['YUL', 'JFK', 'ZZZ', 'QQQ', '', null, undefined, 'rih ']) assert.equal(PLACES.label(c, 'en'), '', String(c));
  assert.equal(PLACES.label('rih', 'en'), 'Río Hato'); assert.equal(PLACES.label('cps', 'en'), 'St Louis');
  // every OurAirports code is named, by a table of the board's or by this
  // one, but MET: the code the boards print for Montréal Saint-Hubert, YHU
  // (host-airport.js), which OurAirports gives to Moreton in Queensland
  const notNamed = Object.keys(OURAIRPORTS).filter((c) => !(CITY[c] || CITY_FR[c] || own(PLACES.NAME, c)));
  assert.deepEqual(notNamed, ['MET']);
  assert.equal(without().FIDS_DISPLAY_IATA.YHU, 'MET'); assert.equal(OURAIRPORTS.MET, 'AU');
  assert.equal(withTable()._realIata('MET'), 'YHU'); assert.equal(withTable()._dispIata('YHU'), 'MET');
  // (and a code MET asked for by itself is that airport, on the gate and in the app)
  assert.equal(withTable()._placeName('MET', 'en'), 'MONTRÉAL'); assert.equal(withTable()._gateMapCity('MET', 'fr'), 'Montréal · Métropolitain');
  assert.equal(without()._placeName('MET', 'en'), '');
  assert.equal(H.app(true).placeOf('MET').c, 'Montréal');
});

// ── 2. the name ────────────────────────────────────────────────────────────

test('the name: as the table writes it; with its state, province or country where the name is another place\'s too, the same words as the map; the city\'s name, and its French name, for a city\'s second airport', () => {
  const { CITY, CITY_FR } = tables();
  const cityOf = (k, l) => (l === 'fr' && CITY_FR[k]) || CITY[k] || '';
  const B0 = without();
  // the table's own answer, with the board's helpers, is the rule's
  for (const c of ALL) for (const l of (PLACES.inOf(c) || own(PLACES.OF, c)) ? NINE : ['en', 'fr']) {
    const got = PLACES.label(c, l, cityOf, regionNameOf);
    assert.equal(PLACES.OF[c] && got === got.toUpperCase() ? B0.tc(got) : got, want(c, l), c + ' ' + l);
  }
  // where they are: 342 carry it (189 whose name CITY gives a place
  // elsewhere, 153 whose name is another place's that CITY does not hold,
  // or a country's), and the map prints the same words
  const where = ALL.filter((c) => PLACES.inOf(c));
  assert.equal(Object.keys(PLACES.IN).length, 189); assert.equal(Object.keys(PLACES.IN_MORE).length, 153);
  assert.equal(where.length, 189 + 153);
  const BF = { inTables: (c) => !!(CITY[c] || CITY_FR[c]), placeName: PLACES.nameOf, placeIn: PLACES.inOf, regionName: regionNameOf };
  for (const c of where) for (const l of NINE) assert.equal(want(c, l), E.cityNameOf(BF, c, c + ' | ' + c, l), c + ' ' + l + ': the board and the map');
  for (const c of where) { const w = PLACES.inOf(c); assert.match(w, /^(US|CA)-[A-Z]{2}$|^[A-Z]{2}$/, c); assert.equal(w.slice(0, 2), OURAIRPORTS[c], c + ': OurAirports\' country'); }
  // written out, of the Americas as at v24152
  assert.equal(want('LOZ', 'en'), 'London, KY'); assert.equal(want('LOZ', 'ja'), 'London, KY');
  assert.equal(want('YHG', 'fr'), 'Charlottetown, NL'); assert.equal(want('PRX', 'es'), 'Paris, TX'); assert.equal(want('YQS', 'en'), 'St Thomas, ON');
  assert.equal(want('VLN', 'en'), 'Valencia, Venezuela'); assert.equal(want('BAI', 'en'), 'Punta Arenas, Costa Rica'); assert.equal(want('ZIC', 'en'), 'Victoria, Chile');
  assert.equal(want('VLN', 'fr'), 'Valencia, Venezuela'); assert.equal(want('CZH', 'fr'), 'Corozal, Belize'); assert.equal(want('SNC', 'fr'), 'Salinas, Équateur');
  assert.equal(want('SNS', 'en'), 'Salinas, CA'); assert.equal(want('IAL', 'en'), 'Salinas, Brazil'); assert.equal(want('MTH', 'ja'), 'Marathon, FL'); assert.equal(want('YSP', 'fr'), 'Marathon, ON');
  assert.equal(want('PUR', 'en'), 'Puerto Rico, Bolivia'); for (const l of NINE) assert.equal(want('GUS', l), 'Peru, IN', l);
  assert.equal(want('UOX', 'en'), 'Oxford, MS'); assert.equal(want('SPR', 'en'), 'San Pedro, Belize');
  // and everywhere else, from v24196
  assert.equal(want('PSL', 'en'), 'Perth, United Kingdom'); assert.equal(want('PSL', 'fr'), 'Perth, ' + regionNameOf('GB', 'fr')); assert.equal(want('RCS', 'en'), 'Rochester, United Kingdom');
  assert.equal(want('BLC', 'en'), 'Bali, Cameroon'); assert.equal(want('LMZ', 'es'), 'Palma, ' + regionNameOf('MZ', 'es')); assert.equal(want('REI', 'en'), 'Régina, French Guiana');
  assert.equal(want('CUS', 'en'), 'Columbus, NM'); assert.equal(want('SPG', 'en'), 'St Petersburg, FL'); assert.equal(want('BGT', 'fr'), 'Bagdad, AZ');
  assert.equal(want('VYS', 'en'), 'Peru, IL'); assert.equal(want('JDN', 'en'), 'Jordan, MT'); assert.equal(want('ANQ', 'en'), 'Angola, IN');
  assert.deepEqual(['PSN', 'HLM', 'IDI', 'NVD', 'LTW'].map((c) => want(c, 'en')), ['Palestine, TX', 'Holland, MI', 'Indiana, PA', 'Nevada, MO', 'California, MD']);
  // THE LARGER KEEPS THE BARE NAME. Oxford in England beside Oxford, CT and
  // Oxford, OH (and the v24152 Oxford, MS); Pulkovo's St. Petersburg beside
  // Albert Whitted's; Tripoli's Mitiga beside a Lebanese air base
  assert.deepEqual(['OXF', 'OXC', 'OXD', 'UOX', 'LED', 'SPG', 'MJI', 'KYE', 'CBG', 'CGE'].map((c) => want(c, 'en')),
    ['Oxford', 'Oxford, CT', 'Oxford, OH', 'Oxford, MS', 'St. Petersburg', 'St Petersburg, FL', 'Tripoli', 'Tripoli, Lebanon', 'Cambridge', 'Cambridge, MD']);
  // A COUNTRY AS THE BOARD'S OWN FRENCH SPELLS IT (CITY_FR writes BELIZE)
  assert.equal(B0.tc(CITY_FR.BZE), 'Belize');
  for (const c of where) {
    const w = PLACES.inOf(c);
    if (own(FR_OWN, w)) assert.equal(PLACES.label(c, 'fr', cityOf, (cc) => ({ BZ: 'Bélize', VE: 'Vénézuéla' })[cc]), PLACES.NAME[c] + ', ' + FR_OWN[w], c);
  }
  // WHERE NO COUNTRY'S NAME CAN BE HAD: the bare name, never two letters
  assert.equal(PLACES.label('VLN', 'en'), 'Valencia'); assert.equal(PLACES.label('PSL', 'ja', null, () => { throw new Error('none'); }), 'Perth');
  assert.equal(PLACES.label('ORA', 'en', null, (cc) => cc), 'Orán'); assert.equal(PLACES.label('LOZ', 'en'), 'London, KY');
  const NoIntl = LIST.board(ROOT);
  NoIntl.Intl = Object.assign(Object.create(Intl), { DisplayNames: undefined });
  for (const c of where) {
    const st = /^(?:US|CA)-([A-Z]{2})$/.exec(PLACES.inOf(c));
    const exp = printedAs(PLACES.NAME[c] + (st ? ', ' + st[1] : ''));
    assert.equal(NoIntl._stripCityCode(NoIntl.formatCityIata(c, c, 'en')), exp, c + ' on a board with no Intl.DisplayNames');
    assert.equal(NoIntl._gateMapCity(c, 'de'), exp, c);
  }

  // TWO PLACES OF THE TABLE, ONE NAME (IN_MORE): each is more than 100 km
  // from another place of the table of its name, or in another country, or
  // its name is a country's, a state's or a province's (as a reader takes
  // it: Holland, Palestine, Indiana); CITY gives the name to no place
  const READ_AS = ['Holland', 'Palestine', 'Indiana', 'Nevada', 'California'];
  const COUNTRIES = new Set(Object.keys(OURAIRPORTS).map((c) => fold(new Intl.DisplayNames(['en'], { type: 'region' }).of(OURAIRPORTS[c]))).concat(Object.values(LIST.COUNTRY).map(fold), READ_AS.map(fold)));
  const sameName = (c) => ALL.filter((d) => d !== c && fold(PLACES.NAME[d]) === fold(PLACES.NAME[c]));
  for (const c of Object.keys(PLACES.IN_MORE)) {
    assert.ok(!own(PLACES.IN, c) && !own(PLACES.OF, c), c);
    assert.ok(!Object.values(CITY).some((v) => fold(v) === fold(PLACES.NAME[c])), c + ': CITY gives the name to no place, which is why IN never held it');
    const others = sameName(c);
    assert.ok(COUNTRIES.has(fold(PLACES.NAME[c])) || others.some((d) => km(at(c), at(d)) > 100 || OURAIRPORTS[d] !== OURAIRPORTS[c]), c + ' ' + PLACES.NAME[c]);
  }
  // NO TWO PRINT THE SAME WORDS unless they are one town's airports (within
  // 100 km, in one country). Written out, the pairs that still do: two
  // villages or stations of one country that no state or country can tell
  // apart (Aappilattoq in Greenland, San Jose in the Philippines, Richmond
  // and Springvale in Australia), and Columbus, Mississippi's and Ohio's
  // second airports, whose cities CITY itself prints alike
  const byLabel = new Map();
  for (const c of ALL) { const k = want(c, 'en'); if (!byLabel.has(k)) byLabel.set(k, []); byLabel.get(k).push(c); }
  const alike = [];
  for (const cs of byLabel.values()) for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) {
    const a = cs[i], b = cs[j], pa = at(a), pb = at(b);
    if (!(pa && pb && km(pa, pb) <= 100 && OURAIRPORTS[a] === OURAIRPORTS[b])) alike.push(a + ' ' + b + ' ' + want(a, 'en'));
  }
  assert.deepEqual(alike.sort(), ['AOQ QUV Aappilattoq', 'CBM OSU Columbus', 'EUQ SJI San Jose, Philippines', 'KSV ZVG Springvale, Australia', 'OSU UBS Columbus', 'RCM XRH Richmond, Australia']);
  // and none prints a name CITY gives another place, but a city's own other airport
  const cityBy = new Map();
  for (const [d, v] of Object.entries(CITY)) { const k = fold(v); if (!cityBy.has(k)) cityBy.set(k, []); cityBy.get(k).push(d); }
  const clash = [];
  for (const c of ALL) {
    if (own(PLACES.OF, c)) continue;
    const ns = (cityBy.get(fold(want(c, 'en'))) || []).filter((d) => d !== c);
    if (ns.length && !ns.some((d) => OURAIRPORTS[d] === OURAIRPORTS[c] || ({ DEJ: 'CN' })[c] === OURAIRPORTS[d])) clash.push(c + ' ' + want(c, 'en') + ' ' + ns.join(','));
  }
  assert.deepEqual(clash, [], 'a name that reads as a place CITY names in another country');

  // 246 are a city's own other airport: the nearest airport of that name in
  // CITY, within 100 km, written as CITY writes the city
  assert.equal(Object.keys(PLACES.OF).length, 246);
  for (const [c, d] of Object.entries(PLACES.OF)) {
    assert.ok(CITY[d], d); assert.ok(!own(PLACES.OF, d), d); assert.equal(PLACES.cityCodeOf(c), d);
    assert.ok(km(at(c), at(d)) <= 100, c + ' is within 100 km of ' + d);
    assert.equal(PLACES.NAME[c].toUpperCase(), String(CITY[d]).toUpperCase(), c + ': the city as CITY writes it');
    const same = Object.keys(CITY).filter((x) => x !== c && fold(CITY[x]) === fold(PLACES.NAME[c])).sort((a, b) => km(at(c), at(a)) - km(at(c), at(b)) || (a < b ? -1 : 1));
    assert.equal(same[0], d, c + ': the nearest of that name');
  }
  // the reported one: St. Louis Downtown, in Cahokia, Illinois, 27 km from
  // St Louis Lambert in Missouri, is St Louis's second airport
  assert.equal(PLACES.OF.CPS, 'STL'); assert.ok(km(at('CPS'), at('STL')) < 30);
  for (const l of NINE) assert.equal(want('CPS', l), 'St Louis', l);
  // the ones a French board writes otherwise
  const french = Object.fromEntries(Object.keys(PLACES.OF).filter((c) => want(c, 'fr') !== want(c, 'en')).map((c) => [c, want(c, 'fr')]));
  assert.deepEqual(french, { BBU: 'Bucarest', BQH: 'Londres', DCF: 'Dominique', DET: 'Détroit', NBG: 'La Nouvelle-Orléans', NEW: 'La Nouvelle-Orléans', NHD: 'Dubaï', DST: 'Dubaï',
    PNE: 'Philadelphie', BBX: 'Philadelphie', PSQ: 'Philadelphie', TZA: 'Belize', UPB: 'La Havane', YIP: 'Détroit', NHT: 'Londres', ZXT: 'Bakou' });
  for (const c of Object.keys(PLACES.OF)) for (const l of NINE) if (l !== 'fr') assert.equal(want(c, l), PLACES.NAME[c], c + ' ' + l);
  assert.equal(want('BQH', 'fr'), 'Londres'); assert.equal(want('BBU', 'fr'), 'Bucarest'); assert.equal(want('DET', 'fr'), 'Détroit');
  // SEVEN READ AGAIN FROM THEIR OWN SOURCES (v24152), as they were
  assert.deepEqual(['POT', 'LOH', 'CNP', 'OBY', 'CUT', 'DRI', 'GUS', 'DCF'].map((c) => PLACES.NAME[c]),
    ['Port Antonio', 'Loja', 'Nerlerit Inaat', 'Ittoqqortoormiit', 'Cutral Có', 'DeRidder', 'Peru', 'Dominica']);
  // THE CASING KEEPS THE CAPITAL INSIDE DeRidder, and that word alone: no
  // other name of CITY, CITY_FR, AP or the table holds it, so no other name
  // is cased otherwise than it was
  const TC = B0.tc, APT = tables().AP;
  assert.deepEqual([TC('DERIDDER'), TC('Deridder'), TC('DERIDDER | DRI'), TC('DENVER'), TC('DERBY'), TC('DE RIDDER'), TC('DES MOINES')],
    ['DeRidder', 'DeRidder', 'DeRidder | DRI', 'Denver', 'Derby', 'De Ridder', 'Des Moines']);
  const held = [];
  const word = (t, c, v) => { if (/deridder/i.test(String(v || ''))) held.push(t + ' ' + c); };
  for (const [c, v] of Object.entries(CITY)) word('CITY', c, v);
  for (const [c, v] of Object.entries(CITY_FR)) word('CITY_FR', c, v);
  for (const [c, v] of Object.entries(APT)) for (const k of Object.keys(v || {})) if (typeof v[k] === 'string') word('AP', c, v[k]);
  for (const [c, v] of Object.entries(PLACES.NAME)) word('NAME', c, v);
  assert.deepEqual(held, ['NAME DRI']);
  // (and v24196: the i of Mazar-i-Sharif, and the y and the e of Treinta y
  // Tres and Pontes e Lacerda, small inside a name, never as a first word)
  assert.deepEqual([TC('MAZAR-I-SHARIF'), TC('TREINTA Y TRES'), TC('PONTES E LACERDA'), TC('Y BORTH'), TC('E LOUISE'), TC('MO I RANA')],
    ['Mazar-i-Sharif', 'Treinta y Tres', 'Pontes e Lacerda', 'Y Borth', 'E Louise', 'Mo i Rana']);
  // THE NAMES OF v24196 BY THE README'S RULES: the city a commune or a
  // municipio serves, the island one airfield serves, the place a mine, a
  // station or a mission stands at, the airport's own name where
  // OurAirports gives no town
  assert.deepEqual(['GAT', 'ORE', 'BAE', 'HSK', 'HYC', 'PSQ', 'IGN', 'SKL', 'OHR', 'BIC', 'AJS', 'TOB', 'PML', 'MGV', 'MQZ', 'GPD', 'ANZ', 'KYI', 'KHW', 'GMN', 'CBC', 'UGN', 'LCI'].map((c) => PLACES.NAME[c]),
    ['Gap', 'Orléans', 'Barcelonnette', 'Huesca', 'High Wycombe', 'Philadelphia', 'Iligan', 'Skye', 'Föhr', 'Belle-Île', 'Punta Abreojos', 'Tobruk', 'Port Moller',
      'Margaret River Station', 'Margaret River', 'Mount Gordon', 'Angus Downs', 'Yalata', 'Khwai River', 'Greymouth', 'Cherrabun', 'Waukegan', 'Laconia']);
  // (read again at review: the city a district, a suburb or a base serves,
  // Boryspil for Kyiv, Subang for Kuala Lumpur, Ndolo for Kinshasa, Tindal
  // for Katherine, Whiteman in Pacoima for Los Angeles, Northolt for London,
  // Grand Central in Midrand for Johannesburg, Zabrat for Baku, Boralday for
  // Almaty, Magan for Yakutsk; the town an airport is named for, McKinney
  // and not Dallas; the place a seaplane base stands at, Marigot on the
  // French side of Saint Martin, never the Dutch side's name, and Pender
  // Harbour, never a bare Sunshine Coast that reads as Queensland's; Solwezi
  // as the town spells it)
  assert.deepEqual(['KBP', 'IEV', 'SZB', 'NLO', 'KTR', 'WHP', 'NHT', 'GCJ', 'ZXT', 'BXJ', 'GYG', 'DTX', 'MSB', 'YPT', 'SLI'].map((c) => want(c, 'en')),
    ['Kyiv', 'Kyiv', 'Kuala Lumpur', 'Kinshasa', 'Katherine', 'Los Angeles', 'London', 'Johannesburg', 'Baku', 'Almaty', 'Yakutsk', 'McKinney', 'Marigot', 'Pender Harbour', 'Solwezi']);
  assert.deepEqual(['SZB', 'WHP', 'NHT', 'GCJ', 'ZXT', 'BXJ'].map((c) => PLACES.OF[c]), ['KUL', 'LAX', 'LHR', 'JNB', 'GYD', 'ALA']);
  assert.ok(!own(PLACES.OF, 'MSB') && !own(PLACES.OF, 'DTX'));
  // AN APOSTROPHE JOINS ITS WORD: St Johns, Arizona, is St. John's and St
  // Marys, Pennsylvania, St Mary's, Alaska, as a passenger reads them
  assert.deepEqual(['SJN', 'STQ'].map((c) => want(c, 'en')), ['St Johns, AZ', 'St Marys, PA']);
  // IN FRENCH, THE FRENCH NAME OF A CITY (NAME_FR), as CITY_FR writes LONDRES
  assert.deepEqual(['SVO', 'IKA', 'KBL', 'LED', 'KTM'].map((c) => want(c, 'fr')), ['Moscou', 'Téhéran', 'Kaboul', 'Saint-Pétersbourg', 'Katmandou']);
  for (const l of NINE) if (l !== 'fr') assert.equal(want('SVO', l), 'Moscow', l);
});

test('the map under the rows names a city\'s other airport as the rows name it, in every language of the board: Londres for Biggin Hill and Northolt on a French board, as the rows print it', () => {
  // The floor's own helpers as the page builds them (fids-earth.js boardFns, cut from it and run
  // in the board's page, over the board's own functions and the table of places): the floor
  // printed the table's English name for the 246 places that are a city's other airport (OF),
  // under rows that print the city's own name in the language on screen.
  const MOD = fs.readFileSync(path.join(JS, 'fids-earth.js'), 'utf8');
  const fns = MOD.slice(MOD.indexOf('  var BFN = null;\n  function boardFns() {'), MOD.indexOf('\n  // the city exactly as the row prints it in a language'));
  assert.match(fns, /secondOf: function \(c\) \{ return \(PLACES && PLACES\.cityCodeOf\) \? PLACES\.cityCodeOf\(c\) : ''; \},/);
  const B = LIST.board(ROOT, { ap: 'YUL' });
  gate(B);
  const FB = vm.runInContext('(function () { var PLACES = window.FIDS_EARTH_PLACES, S = function () { return BoardStrings; }, boardAt = function () { return null; }, coordsOf = boardAt, rowWords = function () { return ""; };\n'
    + fns + '\n  return boardFns(); })()', B);
  const OF = Object.keys(PLACES.OF).sort();
  assert.equal(OF.length, 246);
  const rows = mapped(B, OF.map((c) => ({ iata: c })));
  const row = (f, l) => { B.__setLang(l); return String(B._stripCityCode(B.__row(f, true, l))).split(' · ')[0].trim(); };
  const bad = [];
  rows.forEach((f, i) => { for (const l of NINE) { const r = row(f, l), m = E.cityNameOf(FB, OF[i], f.dest, l); if (r !== m && bad.length < 20) bad.push(OF[i] + ' ' + l + ': row ' + r + ', map ' + m); } });
  assert.deepEqual(bad, [], 'the map and the rows name a city\'s other airport otherwise');
  // the reported ones, on a board at Montréal in French and in English
  const of = (c) => rows[OF.indexOf(c)];
  for (const [c, en, fr] of [['BQH', 'London', 'Londres'], ['NHT', 'London', 'Londres'], ['BBU', 'Bucharest', 'Bucarest'], ['DET', 'Detroit', 'Détroit'], ['UPB', 'Havana', 'La Havane'],
    ['DCF', 'Dominica', 'Dominique'], ['NEW', 'New Orleans', 'La Nouvelle-Orléans'], ['ZXT', 'Baku', 'Bakou'], ['CPS', 'St Louis', 'St Louis']]) {
    for (const [l, name] of [['en', en], ['fr', fr]]) { assert.equal(row(of(c), l), name, c + ' ' + l + ': the row'); assert.equal(E.cityNameOf(FB, c, of(c).dest, l), name, c + ' ' + l + ': the map'); }
  }
  // a place with a French name of its own, as before (Moscou), and one CITY names (Londres)
  const more = mapped(B, [{ iata: 'SVO' }, { iata: 'LHR' }]);
  for (const [f, en, fr] of [[more[0], 'Moscow', 'Moscou'], [more[1], 'London', 'Londres']]) {
    assert.equal(E.cityNameOf(FB, f._locIata, f.dest, 'en'), en); assert.equal(E.cityNameOf(FB, f._locIata, f.dest, 'fr'), fr);
  }
  B.__setLang('en');
});

test('the board\'s country table puts every place the boards name where OurAirports puts it, but for four, each with its reason; KUB, KRV and AHA are in the country of the name they print', () => {
  // The country table (fids-core.js _IATA_CC_GROUPS, from a dataset of v22886) decides where a row
  // is domestic and where the hotel card sends the phone to search; the names come from
  // OurAirports (CITY, the table of places), and so does the country of the place they name. It
  // put KUB in Korea and KRV in Russia, with nothing behind either (no recorded feed sends them,
  // OurAirports has no airport with those codes there), while every board printed Seria (Brunei)
  // and Kimwarer (Kenya): the phone was sent to search for Seria, South Korea. Corrected in
  // v24196, with AHA, filed under Japan while CITY, COORDS and its clock place Ambikapur in
  // India (the phone searched for Ambikapur, Japan). The four left as they are, each read in
  // this repository:
  const KEPT = {
    EUN: 'MA here, EH to OurAirports. El Aaiún, in Western Sahara, which the dataset files under Morocco: left as it is.',
    VIL: 'MA here, EH to OurAirports. Dakhla, in Western Sahara: the same.',
    LYR: 'SJ here, NO to OurAirports. Longyearbyen is in Svalbard, which has its own code: this table names it more closely.',
    MHQ: 'AX here, FI to OurAirports. Mariehamn is in Åland, which has its own code: the same.'
  };
  const B = without(), G = B.__table('_IATA_CC_GROUPS'), CC = {};
  for (const cc of Object.keys(G)) for (const c of String(G[cc]).split(/\s+/)) if (c) { assert.ok(!own(CC, c), c + ' is in the country table twice'); CC[c] = cc; }
  const { CITY, CITY_FR } = tables();
  const differ = {};
  let both = 0;
  for (const c of Object.keys(CC)) {
    if (!(CITY[c] || CITY_FR[c] || own(PLACES.NAME, c)) || !own(OURAIRPORTS, c)) continue;
    both++;
    if (CC[c] !== OURAIRPORTS[c]) differ[c] = CC[c] + ' here, ' + OURAIRPORTS[c] + ' to OurAirports.';
  }
  assert.ok(both >= 3800, both + ' codes named, in the country table and in OurAirports');
  assert.deepEqual(Object.keys(differ).sort(), Object.keys(KEPT).sort(), JSON.stringify(differ));
  for (const c of Object.keys(KEPT)) assert.ok(KEPT[c].startsWith(differ[c]), c + ': ' + differ[c]);
  // the three corrected: their country is the one of the name the boards print, and the hotel
  // card sends the phone to search for them there
  const W = LIST.board(ROOT, { page: 'gids.html' });
  vm.runInContext(fs.readFileSync(path.join(JS, 'hotel-list-card.js'), 'utf8'), W);
  for (const [c, name, cc, search] of [['KUB', 'Seria', 'BN', 'Seria, Brunei'], ['KRV', 'Kimwarer', 'KE', 'Kimwarer, Kenya'], ['AHA', 'Ambikapur', 'IN', 'Ambikapur, India']]) {
    // (the name: the table of places for KUB and KRV, CITY for AHA)
    assert.equal(String(PLACES.NAME[c] || CITY[c]).toLowerCase(), name.toLowerCase()); assert.equal(OURAIRPORTS[c], cc); assert.equal(CC[c], cc); assert.equal(W.airportCountry(c), cc);
    assert.equal(W.HotelListCard.whereOf(c), cc, c + ': the scan code of its card');
    assert.equal(W.HotelListCard.searchPlace(W.HotelListCard.findName(c, 'en'), W.HotelListCard.whereOf(c), 'en'), search, c + ': the search on the phone');
  }
});

// ── 3. the reported gates ──────────────────────────────────────────────────

test('the reported gates: Orlando\'s flight to St. Louis Downtown prints St Louis, and Montréal\'s to Río Hato Río Hato, as the destination, on the map label, the row, the belt sign and in the app; without the table they printed their codes', () => {
  const B = withTable(), B0 = without();
  for (const [c, n] of [['CPS', 'St Louis'], ['RIH', 'Río Hato'], ['APW', 'Apia'], ['ABJ', 'Abidjan']]) {
    for (const words of ['', c, 'Scarlett Martinez Intl']) {
      const ap = { iata: c }; if (words) ap.name = words;
      const f = mapped(B, [ap])[0], a = mapped(B, [ap], false)[0];
      assert.equal(f._locIata, c); assert.equal(f.dest, n + ' | ' + c, 'the row as the feed is read, whatever words came with the code');
      assert.equal(a.origin, n + ' | ' + c);
      for (const l of NINE) for (const [name, v] of surfaces(B, c, l, f)) {
        const whole = ['row', 'belt, phone', 'cityCode'].includes(name);
        assert.equal(v, name === 'name for a code' ? n.toUpperCase() : (whole ? n + ' | ' + c : n), c + ' ' + name + ' in ' + l);
      }
      for (const [name, v] of gateSurfaces(B, c, f)) assert.equal(v, n, c + ' ' + name);
    }
    assert.match(mapNote(B, c, 'out'), new RegExp('^To ' + n + ' · ')); assert.match(mapNote(B, c, 'in'), new RegExp('^From ' + n + ' · '));
    // as it was, and still is on a page that has not loaded the table
    const f0 = mapped(B0, [{ iata: c }])[0];
    assert.equal(f0.dest, B0.tc(c) + ' | ' + c);
    assert.equal(gate(B0).__railDest(c, f0), B0.tc(c)); assert.match(mapNote(B0, c, 'out'), new RegExp('^To ' + c + ' · '));
    assert.equal(B0._gateMapCity(c, 'en'), c); assert.equal(B0._cityForIata(c), c); assert.equal(B0.cityCode(c, '', 'en'), c);
  }
  assert.equal(B._cityForIata('CPS'), 'ST LOUIS', 'in capitals, as CITY holds its names');
  // the app
  const A = H.app(true), A0 = H.app(false);
  for (const l of NINE) { A.__lang = l; assert.equal(A.placeOf('CPS').c, 'St Louis'); assert.equal(A.placeOf('APW', 'Apia Faleolo').c, 'Apia'); }
  A.__lang = 'en';
  assert.equal(A0.placeOf('CPS').c, 'CPS');
});

// ── 4. every one of them, on every screen ──────────────────────────────────

test('every place of the table prints its name on the gate, the gate map, the rows, the belt sign, the weather card and the ads, in every language that writes it otherwise, and in English, French and Japanese for the rest', () => {
  const B = withTable();
  const rows = mapped(B, ALL.map((c) => ({ iata: c }))), arr = mapped(B, ALL.map((c) => ({ iata: c, name: 'Some Field Intl' })), false);
  assert.equal(rows.length, ALL.length); assert.equal(arr.length, ALL.length);
  const by = new Map(rows.map((f) => [f._locIata, f])), byArr = new Map(arr.map((f) => [f._locIata, f]));
  const bad = [];
  let checked = 0;
  for (const c of ALL) {
    const f = by.get(c), a = byArr.get(c);
    assert.ok(f && a, c + ' is a row');
    const en = printedAs(want(c, 'en'));
    if (f.dest !== en + ' | ' + c) bad.push(`${c} row: '${f.dest}'`);
    if (a.origin !== en + ' | ' + c) bad.push(`${c} arrival: '${a.origin}'`);
    const langs = (PLACES.inOf(c) || own(PLACES.OF, c)) ? NINE : ['en', 'fr', 'ja'];
    for (const l of langs) {
      const n = printedAs(want(c, l));
      for (const [name, v] of surfaces(B, c, l, f)) {
        const exp = name === 'name for a code' ? want(c, l).toUpperCase() : (['row', 'belt, phone', 'cityCode'].includes(name) ? n + ' | ' + c : n);
        checked++;
        if (v !== exp && bad.length < 30) bad.push(`${c} ${name} in ${l}: '${v}', not '${exp}'`);
      }
    }
    for (const [name, v] of gateSurfaces(B, c, f)) {
      checked++;
      // (Colombo, CMB, is the one airport AP names and CITY does not: the
      // surfaces that read AP's own name print it as they did, Bandaranaike)
      const exp = (c === 'CMB' && ['rail destination', 'boarding row destination', 'later at this gate', 'weather strip label'].includes(name)) ? 'Bandaranaike' : en;
      if (v !== exp && bad.length < 30) bad.push(`${c} ${name}: '${v}', not '${exp}'`);
    }
  }
  assert.deepEqual(bad, []);
  // (one surface a place fewer since v24241: the 5-minute destination video
  // break of the gate is gone; 248144 at v24241)
  assert.ok(checked > 248000, checked + ' prints');
  // THE NAMES THE BOARD'S CASING CANNOT WRITE BACK from the capitals its
  // tables hold (it reads every name so): written out, and none of the
  // 1,055 of v24152. The map prints them as the table writes them.
  const recased = ALL.filter((c) => printedAs(want(c, 'en')) !== want(c, 'en')).map((c) => c + ' ' + printedAs(want(c, 'en')));
  assert.deepEqual(recased, ['BGJ Borgarfjörður Eystri', 'BMD Belo Sur Tsiribihina', 'BYB Dibba Al Baya', 'CII Aydin', 'HRM Hassi R\'mel', 'KDJ N\'djolé', 'LGC Lagrange', 'MBC M\'bigou',
    'NDJ N\'djamena', 'NDL N\'délé', 'NGE N\'gaoundéré', 'NKL N\'kolo-Fuma', 'PCJ Puerto la Victoria', 'YLB Lac la Biche', 'FNG Fada N\'gourma'].sort((a, b) => (a < b ? -1 : 1)));
  for (const c of AMERICAS) assert.equal(printedAs(want(c, 'en')), want(c, 'en'), c);
  // (the casing of v24196: the i of Mazar-i-Sharif, the y and the e of
  // Treinta y Tres and Pontes e Lacerda, small inside a name)
  assert.deepEqual(['MZR', 'LQN', 'ONU', 'TYT', 'LCB'].map((c) => printedAs(PLACES.NAME[c])), ['Mazar-i-Sharif', 'Qala-i-Naw', 'Ono-i-Lau', 'Treinta y Tres', 'Pontes e Lacerda']);
  // written out
  const print = (c, l) => { B.__setLang(l); return B.cityCode(c, '', l); };
  assert.equal(print('LOZ', 'fr'), 'London, KY | LOZ'); assert.equal(print('VLN', 'en'), 'Valencia, Venezuela | VLN');
  assert.equal(print('DET', 'fr'), 'Détroit | DET'); assert.equal(print('BQH', 'fr'), 'Londres | BQH'); assert.equal(print('BQH', 'en'), 'London | BQH');
  assert.equal(print('PSL', 'en'), 'Perth, United Kingdom | PSL'); assert.equal(print('OXC', 'en'), 'Oxford, CT | OXC'); assert.equal(print('OXF', 'fr'), 'Oxford | OXF');
  assert.equal(print('TBU', 'en'), "Nuku'alofa | TBU"); assert.equal(print('MZR', 'en'), 'Mazar-i-Sharif | MZR'); assert.equal(print('YAR', 'en'), 'La Grande-3 | YAR');
  assert.equal(print('MOA', 'en'), 'Moa | MOA'); assert.equal(print('EEK', 'en'), 'Eek | EEK'); assert.equal(print('YAH', 'en'), 'La Grande-4 | YAH');

  // THE VIA STOPS OF A THROUGH FLIGHT: each prints its name, bare
  const thru = through(B, ALL);
  assert.equal(thru.length, ALL.length);
  const viaBad = [];
  thru.forEach((f, i) => {
    const c = ALL[i], exp = printedAs(own(PLACES.OF, c) ? want(c, 'en') : PLACES.NAME[c]) + ', Albany';
    if ((f.dest !== exp || B.tc(f.dest) !== exp || f._locIata !== 'ALB') && viaBad.length < 20) viaBad.push(c + ': ' + f.dest + ' / ' + B.tc(f.dest) + ', not ' + exp);
  });
  assert.deepEqual(viaBad, []);
  assert.deepEqual(through(B, ['RIH', 'LOZ', 'PSL', 'CPS', 'RIH,PSL', 'RDU', 'Raleigh']).map((f) => f.dest),
    ['Río Hato, Albany', 'London, Albany', 'Perth, Albany', 'St Louis, Albany', 'Río Hato, Perth, Albany', 'Raleigh, Albany', 'Raleigh, Albany']);
  const B9 = without();
  assert.equal(through(B9, ['CPS'])[0].dest, 'Cps, Albany');
  // the phone gate keeps where the place is (its cleaner cuts a feed's
  // 'Saint_John,_NB' at the comma, and still does)
  const psl = by.get('PSL'), ph = gate(B).__phone(psl.dest, 'PSL', psl, { _locIata: 'PSL', origin: '' });
  assert.equal(ph.dest, 'Perth, United Kingdom | PSL'); assert.equal(ph.from, 'Perth, United Kingdom');
  const B0 = gate(without());
  for (const [words, code] of [['Saint_John,_NB', ''], ['Saint John, NB', 'YSJ'], ['Paris, Texas | CDG', 'CDG']]) {
    const now = B.__phone(words, code, { _locIata: code }, { _locIata: code, origin: words }), was = B0.__phone(words, code, { _locIata: code }, { _locIata: code, origin: words });
    assert.deepEqual([now.dest, now.from], [was.dest, was.from], words);
  }
});

test('the hotels panel of a row on the phone board names its city in its empty line as in its heading and its cards, in the language of the board; the code only where nothing names it', () => {
  // (renderHeroHotelsAsync, run: its hotel list stubbed, and the moment it waits for the list
  // passed at once. Its empty line printed the code for every city, No stays found for LHR.)
  const B = LIST.board(ROOT);
  let list = {};
  B._accorCacheFor = (c) => list[c] || null;
  B.fetchAccorHotels = () => {};
  const wait = B.setTimeout;
  B.setTimeout = (fn) => { fn(); return 0; };
  const text = (html) => { let s = String(html), was; do { was = s; s = s.replace(/<[^>]*>/g, ' '); } while (s !== was); return s.replace(/\s+/g, ' ').trim(); };
  const panel = (c, l, hotels) => {
    B.__setLang(l); list = hotels ? { [c]: { hotels } } : {};
    const t = { innerHTML: '' };
    B.renderHeroHotelsAsync({ _locIata: c }, t);
    return text(t.innerHTML);
  };
  try {
    for (const [c, en, fr] of [['LHR', 'London', 'Londres'], ['SVO', 'Moscow', 'Moscou'], ['PSL', 'Perth, United Kingdom', 'Perth, Royaume-Uni'], ['BQH', 'London', 'Londres'],
      ['CPS', 'St Louis', 'St Louis'], ['YHU', 'Montréal', 'Montréal'], ['RIH', 'Río Hato', 'Río Hato'], ['QQZ', 'QQZ', 'QQZ']]) {
      for (const [l, name] of [['en', en], ['fr', fr]]) {
        assert.equal(panel(c, l), BS.fmt('noStaysFor', l, { CITY: name }), c + ' ' + l + ': the empty line');
        assert.equal(panel(c, l, [{ name: 'Novotel', brandCode: 'nov' }]), BS.fmt('staysIn', l, { CITY: name }) + ' NOV Novotel ' + name, c + ' ' + l + ': the heading and the card');
      }
    }
  } finally { B.setTimeout = wait; B.__setLang('en'); }
});

// ── 5. a place the board's tables name, as before ──────────────────────────

test('a place the board\'s tables name prints what it printed, and the 1,055 of the Americas what they printed at v24152; a code no table names prints as the code', () => {
  const B = withTable(), B0 = without(), { CITY, CITY_FR } = tables();
  // every code CITY and CITY_FR name, and two that nothing names: as without the table
  const codes = [...new Set(Object.keys(CITY).concat(Object.keys(CITY_FR)))].filter((c) => /^[A-Z0-9]{3}$/.test(c)).sort().concat(['ZZZ', 'QQQ']);
  assert.ok(codes.length > 2400);
  const aps = codes.map((c, i) => (i % 2 ? { iata: c } : { iata: c, name: 'Some Field Intl' }));
  const rows = mapped(B, aps), rows0 = mapped(B0, aps);
  assert.equal(rows.length, codes.length); assert.equal(rows0.length, codes.length);
  const bad = [];
  rows.forEach((f, i) => {
    const f0 = rows0[i], c = f._locIata;
    if (f.dest !== f0.dest || c !== f0._locIata) bad.push(`${c}: '${f0.dest}' -> '${f.dest}'`);
    for (const l of ['en', 'fr', 'ja']) {
      const a = JSON.stringify(surfaces(B, c, l, f)), b = JSON.stringify(surfaces(B0, c, l, f0));
      if (a !== b && bad.length < 20) bad.push(`${c} in ${l}: ${b} -> ${a}`);
    }
    const a = JSON.stringify(gateSurfaces(B, c, f)), b = JSON.stringify(gateSurfaces(B0, c, f0));
    if (a !== b && bad.length < 20) bad.push(`${c}: ${b} -> ${a}`);
  });
  assert.deepEqual(bad, []);
  for (const c of codes) assert.equal(B._placeName(c, 'en'), '', c + ' is the tables\' (or nothing\'s)');
  assert.equal(mapped(B, [{ iata: 'ZZZ' }])[0].dest, 'Zzz | ZZZ'); assert.equal(B._gateMapCity('ZZZ', 'en'), 'ZZZ');
  // THE AMERICAS AS AT v24152: every airport the list of v24152 named, by
  // its table or by the map's, prints the same words now, in English and
  // where it was written in French
  assert.equal(V24152.length, 2293);
  const was = [];
  // (a board of its own: the ones above have been a gate at Montréal, whose
  // airports' names are written the French way)
  {
  const B = LIST.board(ROOT);
  for (const r of V24152) {
    B.__setLang('en');
    const en = String(B._stripCityCode(B.formatCityIata(r.code, r.code, 'en')));
    if (en !== r.en) was.push(r.code + ': ' + r.en + ' -> ' + en);
    if (r.fr) { B.__setLang('fr'); const fr = String(B._stripCityCode(B.formatCityIata(r.code, r.code, 'fr'))); if (fr !== r.fr) was.push(r.code + ' fr: ' + r.fr + ' -> ' + fr); }
  }
  assert.deepEqual(was, []);
  }
  // CMB, the one airport only AP names, as before on the surfaces that read
  // AP's own name (Bandaranaike), and Colombo where they read none
  assert.equal(B._cityForIata('CMB'), 'Bandaranaike'); assert.equal(B0._cityForIata('CMB'), 'Bandaranaike');
  assert.equal(mapped(B, [{ iata: 'CMB' }])[0].dest, 'Colombo | CMB');
});

// ── 6. a code the feed never sent ──────────────────────────────────────────

test('a code the feed never sent takes no name: Belgrade\'s LYBE reads YBE and is never Uranium City; a code the feed has itself sent outranks a cut; a row with no code prints as before; the name indexes and the last-word reading do not know the table', () => {
  const B = LIST.board(ROOT), B0 = without();
  assert.equal(B._cityForIata('YBE'), 'URANIUM CITY'); assert.equal(B._cityForIata('SGG'), 'SERMILIGAAQ');
  const aps = [{ icao: 'LYBE', name: 'Belgrade Nikola Tesla' }, { icao: 'LSGG', name: 'Geneva' }, { icao: 'LYBE' }, { icao: 'MPSM', name: 'Rio Hato' }];
  const rows = mapped(B, aps), rows0 = mapped(B0, aps);
  const texts = (list) => JSON.stringify([...list].map((f) => [f._locIata, f.dest]));
  const AS_EVER = JSON.stringify([['YBE', 'Belgrade Nikola Tesla | YBE'], ['SGG', 'Geneva | SGG'], ['YBE', 'Ybe | YBE'], ['PSM', 'Portsmouth | PSM']]);
  assert.equal(texts(rows), texts(rows0)); assert.equal(texts(rows), AS_EVER);
  for (const [i, c] of [[0, 'YBE'], [1, 'SGG'], [2, 'YBE']]) {
    for (const l of ['en', 'fr', 'ja']) assert.deepEqual(surfaces(B, c, l, rows[i]), surfaces(B0, c, l, rows0[i]), c + ' ' + l);
    assert.deepEqual(gateSurfaces(B, c, rows[i]), gateSurfaces(B0, c, rows0[i]), c);
  }
  assert.equal(B._cityForIata('YBE'), 'YBE', 'and it stays so while the feed has not sent YBE'); assert.equal(B._placeName('YBE', 'en'), '');
  const dests = (list) => [...list].map((f) => f.dest);
  assert.deepEqual(dests(mapped(B, [{ iata: 'YHI' }])), ['Ulukhaktok | YHI']);
  assert.deepEqual(dests(mapped(B, [{ icao: 'CYHI' }])), ['Yhi | YHI'], 'the row that was cut is mapped as before');
  assert.deepEqual(dests(mapped(B, [{ iata: 'YHI' }])), ['Ulukhaktok | YHI'], 'and the coded row after it keeps its name');
  // (and outside the Americas now, as inside: Apia cut, then sent)
  assert.deepEqual(dests(mapped(B, [{ icao: 'NSFA' }])), ['Sfa | SFA']);
  assert.deepEqual(dests(mapped(B, [{ icao: 'XAPW' }, { iata: 'APW' }, { icao: 'XAPW' }])), ['Apw | APW', 'Apia | APW', 'Apw | APW']);
  assert.equal(B._gateMapCity('APW', 'en'), 'Apia');
  assert.deepEqual(dests(mapped(B, [{ iata: 'YBE' }])), ['Uranium City | YBE']);
  assert.equal(texts(mapped(B, aps)), AS_EVER);
  assert.equal(B._cityForIata('SGG'), 'SGG', 'a code that was cut and never sent stays unnamed');
  // every place of the table, cut, then sent, then cut again, on one board
  const C = LIST.board(ROOT);
  const cutAll = ALL.map((c) => ({ icao: 'L' + c })), bare = dests(mapped(B0, cutAll));
  assert.deepEqual(dests(mapped(C, cutAll)), bare);
  for (const c of ALL) assert.equal(C._placeName(c, 'en'), '', c);
  assert.deepEqual(dests(mapped(C, ALL.map((c) => ({ iata: c })))), ALL.map((c) => printedAs(want(c, 'en')) + ' | ' + c));
  assert.deepEqual(dests(mapped(C, cutAll)), bare, 'the rows that were cut never take the name as they are mapped');
  for (const c of ALL) assert.equal(C._placeName(c, 'en'), want(c, 'en').toUpperCase(), c);
  // the two notes, and the row that was cut, where the feed is read
  assert.match(CORE, /const _locSent=!!String\(\(mode==='dep'\?f\.arrival\?\.airport\?\.iata:f\.departure\?\.airport\?\.iata\)\|\|''\)\.trim\(\);\n    const _locCut=!!locIata&&!_locSent;\n    if \(locIata\) _placeCut\(locIata, _locSent\);/);
  assert.match(CORE, /let locName=formatCityIata\(CITY\[locIata\] \|\| cityName \|\| locIata \|\| '—', locIata, undefined, _locCut\);/);
  assert.match(CORE, /if \(locIata && !_locCut && !CITY\[locIata\]\) \{ const _amName=_placeName\(locIata, 'en'\);/);
  assert.match(CORE, /if \(!\/\^\[A-Z\]\{3\}\$\/\.test\(c\) \|\| \(_PLACE_CUT\[c\] === true && _PLACE_SENT\[c\] !== true\)\) return '';/);

  // A ROW WITH NO CODE: its words are read as they always were
  const W = withTable();
  const words = ['Rih', 'RIH', 'Rio Hato', 'Río Hato', 'Yhi', 'Ulukhaktok', 'Apw', 'Apia', 'Cps', 'St Louis', 'Abidjan', 'Gol', 'Skye', 'North End', 'Staniel Cay', 'Big', 'End', 'London', 'West End'];
  const cl = mapped(W, words.map((name) => ({ name }))), cl0 = mapped(B0, words.map((name) => ({ name })));
  cl.forEach((f, i) => {
    const f0 = cl0[i];
    assert.deepEqual([f._locIata, f.dest], [f0._locIata, f0.dest], words[i]);
    for (const l of ['en', 'fr']) {
      W.__setLang(l); B0.__setLang(l);
      assert.equal(gate(W).__row(f, true, l), gate(B0).__row(f0, true, l), words[i] + ' ' + l);
      assert.equal(W.cityCode('', words[i], l), B0.cityCode('', words[i], l), words[i] + ' ' + l);
      assert.equal(W.normalizeDisplayCity(words[i], ''), B0.normalizeDisplayCity(words[i], ''), words[i] + ' ' + l);
    }
  });
  // the gate of a row with no code reads the tables alone, for every code of the table written as a word
  gate(W); gate(B0);
  const gateBad = [];
  for (const c of ALL) for (const w of [c, W.tc(c)]) {
    const f = { dest: w };
    const now = [W.__railDest('', f), W.__boardDest('', f)], was = [B0.__railDest('', f), B0.__boardDest('', f)];
    if (JSON.stringify(now) !== JSON.stringify(was) && gateBad.length < 20) gateBad.push(w + ': ' + JSON.stringify(was) + ' -> ' + JSON.stringify(now));
  }
  assert.deepEqual(gateBad, []);
  for (const c of ['END', 'CAY', 'BIG', 'RIH', 'YHI', 'APW', 'CPS', 'GOL']) assert.equal(W._isRealApCode(c), B0._isRealApCode(c), c);
  for (const n of ['Río Hato', 'Ulukhaktok', 'Apia', 'Abidjan', 'Skye', 'St Louis', 'London', 'Perth']) {
    assert.equal(String(W._iataFromCityName(n)), String(B0._iataFromCityName(n)), n); assert.equal(String(W._iataFromRowName(n)), String(B0._iataFromRowName(n)), n);
  }
});

// ── 7. the queries ─────────────────────────────────────────────────────────

test('nothing is copied into the board\'s tables, and the photo search and the weather query ask what they asked: a name of the table is never searched for a picture', () => {
  const B = withTable(), B0 = without();
  gate(B); gate(B0);
  for (const c of ALL.filter((x, i) => i % 3 === 0).concat(['YUL', 'JFK', 'ZZZ', 'CPS', 'APW'])) {
    assert.equal(B.__photo(c), B0.__photo(c), c + ': the photo search');
    assert.equal(B._wxCityQuery(c), B0._wxCityQuery(c), c + ': the weather query');
    assert.equal(B._cityForIata(c, true), B0._cityForIata(c), c + ': the tables alone');
    assert.equal(B.airportCityNameSafe_v21877(c, 'en', true), B0.airportCityNameSafe_v21877(c, 'en'), c);
  }
  assert.equal(B.__photo('CPS'), 'CPS'); assert.equal(B._wxCityQuery('CPS'), '');
  for (const t of ['CITY', 'CITY_FR', 'AP', 'AP_LIST', 'COORDS', 'GATE_AP', '_CITY_V24066', '_CITY_FR_V24066']) assert.equal(JSON.stringify(B.__table(t)), JSON.stringify(B0.__table(t)), t);
  // the one function is the board's one reading of the table, and every
  // caller outside the feed mapper asks whether it is there
  const calls = CORE.split('\n').filter((ln) => /_placeName\(/.test(ln) && !/^\s*\/\//.test(ln) && !/^function _placeName\(/.test(ln));
  // (thirteen, each held by what it prints in the tests above: one more, or
  // one fewer, is a surface to add to them or one that lost its name; one of
  // them, v24196, keeps the last word of a name that is its own code, New
  // Ulm at ULM, normalizeDisplayCity. The hotels panel of a row on the phone
  // board, a fifteenth until it named its city in the language of the board,
  // asks airportCityNameSafe_v21877 instead: its test is above. The 5-minute
  // destination video break of the gate, a fourteenth, is gone since v24241.)
  assert.equal(calls.length, 13, calls.length + ' callers');
  const mapAt = CORE.indexOf('\nfunction mapADB('), mapper = CORE.slice(mapAt, CORE.indexOf('\n}\n', mapAt));
  for (const ln of calls) assert.ok(/typeof _placeName === 'function'/.test(ln) || mapper.includes(ln), ln.trim().slice(0, 120));
  assert.ok(!/_placeNameAm|_placeAmCut|_PLACE_AM_/.test(CORE), 'the names of v24152 are gone');
});

// ── 8. the companion app ───────────────────────────────────────────────────

test('the companion app prints the same names, through its one function, in its rows, its header and its airport picker; a code cut from an ICAO code and never sent, and a name with no code, are as before; its own table is not written', () => {
  const A = H.app(true), A0 = H.app(false);
  const bad = [];
  let own_ = 0;
  for (const c of ALL) {
    if (A0.CITY[c]) { assert.equal(A.placeOf(c, 'Some Field Intl').c, A0.CITY[c], c); own_++; continue; }
    for (const l of (PLACES.inOf(c) ? NINE : ['en', 'fr'])) {
      A.__lang = l;
      // (the app has no French names of its own: a city's second airport reads as the table writes it)
      const exp = own(PLACES.OF, c) ? PLACES.NAME[c] : want(c, l);
      const got = A.placeOf(c, 'Some Field Intl').c;
      if (got !== exp && bad.length < 20) bad.push(`${c} ${l}: '${got}', not '${exp}'`);
    }
  }
  A.__lang = 'en';
  assert.deepEqual(bad, []);
  assert.ok(own_ < 120, own_ + ' of them are named by the app\'s own tables');
  assert.equal(A.placeOf('LOZ').c, 'London, KY'); assert.equal(A.placeOf('PSL').c, 'Perth, United Kingdom'); assert.equal(A.placeOf('CPS').c, 'St Louis'); assert.equal(A.placeOf('APW').c, 'Apia');
  // a code the feed did not send is noted as the app reads the feed, and prints as before
  const noted = /\n  (const _stops=String\(\(other\.airport&&other\.airport\.iata\)\|\|''\)\.indexOf\(','\)<0\?\[\]\n    :String\(other\.airport\.iata\)\.split\(','\)\.map\(s=>s\.trim\(\)\.toUpperCase\(\)\)\.filter\(s=>\/\^\[A-Z\]\{3\}\$\/\.test\(s\)\);\n(?:  \/\/[^\n]*\n)*  const cityCut=!!\(other\.airport&&!other\.airport\.iata&&other\.airport\.icao\);\n  if\(cityCut\)_CODE_CUT\[String\(other\.airport\.icao\)\.slice\(1\)\.toUpperCase\(\)\]=1;\n  else if\(typeof _CODE_SENT!=='undefined'&&other\.airport&&other\.airport\.iata\)_CODE_SENT\[_stops\.length\?_stops\[0\]:String\(other\.airport\.iata\)\.trim\(\)\.toUpperCase\(\)\]=1;)\n/.exec(APP);
  assert.ok(noted, 'adbToCard notes a code it cut from an ICAO code, and a code the feed sent');
  const note = (other) => vm.runInContext('(function (other) { ' + noted[1] + ' return cityCut; })', A)(other);
  assert.equal(note({ airport: { icao: 'NSFA' } }), true); assert.equal(note({ airport: { icao: 'XAPW' } }), true);
  assert.equal(A.placeOf('APW').c, 'APW', 'cut and never sent'); assert.equal(A.placeOf('APW', 'Faleolo').c, 'Faleolo');
  assert.equal(note({ airport: { iata: 'APW' } }), false); assert.equal(A.placeOf('APW').c, 'Apia');
  assert.equal(A.cityOf({ cityIata: 'APW', cityName: '', cityCut: true }), 'APW');
  // the airport picker names a linked airport as the header does
  const option = (X, code) => {
    let made = null;
    X.document = { getElementById: () => ({ querySelector: () => null, insertBefore: (o) => { made = o; }, firstChild: null }), createElement: () => ({}) };
    X.ensureOption(code);
    return made.textContent;
  };
  assert.equal(option(A, 'RIH'), 'Río Hato (RIH)'); assert.equal(option(A, 'CPS'), 'St Louis (CPS)'); assert.equal(option(A, 'ABJ'), 'Abidjan (ABJ)');
  assert.equal(option(A0, 'CPS'), 'CPS', 'as it was, and is on a page without the table');
  for (const c of ['YUL', 'YYZ', 'JFK', 'ZZZ', '']) assert.equal(JSON.stringify(A.placeOf(c, 'Some Field')), JSON.stringify(A0.placeOf(c, 'Some Field')), c);
  for (const n of ['Río Hato', 'Apia', 'Abidjan', 'St Louis', 'London', 'Perth']) assert.equal(A.cityCodeOf(n), A0.cityCodeOf(n), n);
  assert.equal(JSON.stringify(A.CITY), JSON.stringify(A0.CITY), 'the app\'s own table is not written');
});

// ── 9. the feed's own words, last ──────────────────────────────────────────

test('a code no table names at all takes the place in the airport name its feed sent with it, where its first words name a place the tables name; never a person, never a cut code, never a list, never an airport word, never on a page without the table', () => {
  const B = LIST.board(ROOT), B0 = without();
  // (QQX, QQY, QQZ, QQV, QQW, QQU: no table names them, nor OurAirports)
  for (const c of ['QQX', 'QQY', 'QQZ', 'QQV', 'QQW', 'QQU']) assert.ok(!own(PLACES.NAME, c) && !own(OURAIRPORTS, c) && !tables().CITY[c], c);
  assert.equal(B._placeName('QQX', 'en'), '');
  const f = mapped(B, [{ iata: 'QQX', name: 'Janesville Regional Airport' }])[0];
  assert.equal(f.dest, 'Janesville | QQX');
  assert.equal(B._placeName('QQX', 'en'), 'JANESVILLE'); assert.equal(B._gateMapCity('QQX', 'fr'), 'Janesville'); assert.equal(B._cityForIata('QQX'), 'JANESVILLE');
  // (never for a card whose scan code opens the phone app, which has no feed words: the hotel
  // card asks without them, airportCityNameSafe_v21877 with a fourth argument of true)
  assert.equal(B.airportCityNameSafe_v21877('QQX', 'en'), 'JANESVILLE'); assert.equal(B.airportCityNameSafe_v21877('QQX', 'en', false, true), '');
  assert.equal(B._placeName('QQX', 'en', true), ''); assert.equal(B.airportCityNameSafe_v21877('RIH', 'en', false, true), 'RÍO HATO');
  for (const [name, v] of gateSurfaces(B, 'QQX', f)) assert.equal(v, 'Janesville', name);
  // THE PLACE: the longest run of its first words that is a place the
  // tables name, read as they are compared (no accents, case or
  // punctuation); the short forms of the airport words the feeds send
  // (Intl and its kin, Fld, Natl) and a code after the city are no place
  const W = (w) => B._placeFeedWords(w, PLACES.NAME);
  const named = {
    'Janesville Regional Airport': 'Janesville', 'Stevens Point Municipal Airport': 'Stevens Point', 'Waukesha County Airport': 'Waukesha', 'Osan Afb': 'Osan',
    'Tulum Int\'l': 'Tulum', 'ALEXANDRIA INT\'L': 'ALEXANDRIA', 'New York JFK': 'New York', 'Abidjan Felix Houphouet-Boigny': 'Abidjan', 'St Louis Lambert': 'St Louis',
    'Springfield Branson Natl': 'Springfield', 'Kenmore Air Harbor Seaplane Base': 'Kenmore', "Coeur d'Alene": "Coeur d'Alene"
  };
  for (const [w, n] of Object.entries(named)) assert.equal(W(w), n, w);
  // NEVER A PERSON (an airport named for one: no place of the tables is
  // named so), never words that are no place, a code, a list or an airport word
  for (const w of ['Queen Alia International Airport', 'Licenciado Manuel Crescencio Rejon Int Airport', 'Benazir Bhutto', 'Scarlett Martinez', 'Alama Iqbal', 'Bob Hope',
    'John Wayne', 'Wiley Post Airport', 'Downtown', 'Smith Fld', 'Some Field Intl', 'Grove City Airport', 'ISL', 'Iqaluit,Rankin Inlet', 'Dakar, Senegal', 'Geneve\\Geneva',
    'OrangeCo/SantaAna', 'Gate 12', 'Big Island Heliport', 'Tor', 'St. Petersburg-Clearwater Intl', '']) assert.equal(W(w), '', w);
  // and without the table of places, the tables of the board alone
  assert.equal(B._placeFeedWords('Janesville Regional Airport'), ''); assert.equal(B._placeFeedWords('New York JFK'), 'New York');
  const g = mapped(B, [{ iata: 'QQY', name: 'ISL' }, { iata: 'QQZ', name: 'Queen Alia International Airport' }, { iata: 'QQV', name: 'Gate 12' }]);
  assert.deepEqual(g.map((x) => x.dest), ['Isl | QQY', 'Queen Alia International Airport | QQZ', 'Gate 12 | QQV'], 'the row keeps the feed\'s words where they name no place, as before');
  assert.deepEqual(['QQY', 'QQZ', 'QQV'].map((c) => B._gateMapCity(c, 'en')), ['QQY', 'QQZ', 'QQV']);
  // a code that has sent words naming no place and then words naming one takes the place
  mapped(B, [{ iata: 'QQZ', name: 'Tulum Int\'l' }]);
  assert.equal(B._gateMapCity('QQZ', 'en'), 'Tulum');
  // never a cut code, never on a page without the table, never over a name a table gives
  assert.equal(mapped(B, [{ icao: 'KQQW', name: 'Janesville Regional Airport' }])[0].dest, mapped(B0, [{ icao: 'KQQW', name: 'Janesville Regional Airport' }])[0].dest); assert.equal(B._placeName('QQW', 'en'), '');
  assert.equal(mapped(B0, [{ iata: 'QQU', name: 'Janesville Regional Airport' }])[0].dest, 'Janesville Regional Airport | QQU'); assert.equal(B0._gateMapCity('QQU', 'en'), 'QQU');
  assert.equal(mapped(B, [{ iata: 'CPS', name: 'Cahokia Downtown Airport' }])[0].dest, 'St Louis | CPS');
  assert.equal(mapped(B, [{ iata: 'YUL', name: 'Grove City Airport' }])[0].dest, mapped(B0, [{ iata: 'YUL', name: 'Grove City Airport' }])[0].dest);
  // and the source: noted where the feed is read, for a code the feed sent,
  // and read where the one reader of the table of places is
  assert.match(CORE, /\n    if \(locIata && _locSent && !_locStops && cityName\) _placeFeedName\(locIata, cityName\);\n/);
  assert.match(CORE, /\n    if \(!n && noFeed !== true && Object\.prototype\.hasOwnProperty\.call\(_PLACE_FEED, c\)\) \{\n      for \(var fi = 0; fi < _PLACE_FEED\[c\]\.length && !n; fi\+\+\) \{\n        n = _placeFeedWords\(_PLACE_FEED\[c\]\[fi\], P\.NAME\);\n/);
});

// ── 10. the list ───────────────────────────────────────────────────────────

test('docs/airport-names.md is the list of every airport the boards name, worldwide, as they print it, by country then name, with how many there are and how many the map\'s table names', () => {
  const { rows, text } = LIST.build(ROOT);
  const file = fs.readFileSync(path.join(ROOT, LIST.OUT), 'utf8');
  assert.equal(file, text, 'the list is not what the board prints now: node scripts/names/airport-list.js writes it');
  assert.ok(!fs.existsSync(path.join(ROOT, 'docs', 'airport-names-americas.md')), 'the list of the Americas alone is replaced by this one');
  const added = rows.filter((r) => r.added);
  assert.deepEqual(added.map((r) => r.code).sort(), ALL, 'the ones marked + are every place of the table');
  const { CITY, CITY_FR } = tables();
  for (const r of rows) {
    assert.equal(r.added, !(CITY[r.code] || CITY_FR[r.code]), r.code);
    assert.ok(r.en && r.country && LIST.COUNTRY[r.cc] === r.country, r.code);
    // as the board prints it, the country after a comma as OurAirports names it
    if (r.added && !/^[A-Z]{2}$/.test(PLACES.inOf(r.code))) assert.equal(r.en, printedAs(want(r.code, 'en')), r.code);
  }
  assert.equal(new Set(rows.map((r) => r.code)).size, rows.length, 'each airport once');
  for (const c of Object.keys(OURAIRPORTS)) if (c !== 'MET') assert.ok(rows.some((r) => r.code === c), c + ' is listed');
  const flat = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1], b = rows[i];
    assert.ok(flat(a.country) < flat(b.country) || (a.country === b.country && flat(a.en) <= flat(b.en)), a.country + ' / ' + a.en + ' before ' + b.country + ' / ' + b.en);
  }
  const n = (x) => x.toLocaleString('en-US');
  assert.equal(file.split('\n')[0], '# ' + n(rows.length) + ' airports have a name on the boards; ' + n(added.length) + ' of them from the map\'s table of places');
  assert.equal(added.length, 6572); assert.ok(rows.length >= 9052, rows.length + ' airports');
  assert.ok(file.includes('\n| RIH | Río Hato |  | Panama | + |\n'));
  assert.ok(file.includes('\n| CPS | St Louis |  | United States | + |\n'));
  assert.ok(file.includes('\n| BQH | London | Londres | United Kingdom | + |\n'));
  assert.ok(file.includes('\n| PSL | Perth, United Kingdom |  | United Kingdom | + |\n'));
  assert.ok(file.includes('\n| APW | Apia |  | Samoa | + |\n'));
  assert.ok(file.includes('\n| YUL | Montréal · Trudeau |  | Canada |  |\n'));
  assert.equal(file.split('\n').filter((ln) => /^\| [A-Z0-9]{3}[ |]/.test(ln)).length, rows.length, 'a line for each');
  // the screens that print the names, as they are: the destination card left the gate (v24170),
  // and the gate's hotel card prints them ("Hotels in" the city, js/hotel-list-card.js)
  assert.equal(file.split('\n')[3], 'the departures and arrivals rows, the belt sign, the companion app and the gate\'s "Hotels in" card.');
  for (const f of [LIST.OUT, 'docs/licenses/places-data.md', 'scripts/names/airport-list.js', 'fids-current/js/earth-places.js']) {
    assert.doesNotMatch(fs.readFileSync(path.join(ROOT, f), 'utf8'), /destination card/i, f);
  }
});
