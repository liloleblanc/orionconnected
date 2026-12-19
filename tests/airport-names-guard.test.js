'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// NO AIRPORT CODE THE BOARDS CAN MEET PRINTS AS A BARE CODE, ON ANY SCREEN
//
// Reported from a live gate: Orlando's C241A, JetBlue B6 9000 to St. Louis
// Downtown (CPS), across the river from St Louis in Cahokia, Illinois,
// printed 'CPS'. No table of the board's named it, and the map's table
// (js/earth-places.js) held only the places with airline service: an
// airfield of charters and general aviation had no name anywhere. And where
// the map's table had a name, the boards read it for the Americas alone, so
// Sydney's gates printed 'Apw' for Apia and JFK's 'Abj' for Abidjan.
//
// HELD HERE, by the board's own code (tests/airport-names-surfaces.js cuts
// the gate's lines out of fids-core.js and runs the whole board script in a
// page of its own), in English and in French:
//   · every airport OurAirports gives an IATA code, closed ones left out
//     (tests/fixtures/ourairports-iata-2026-11-18.txt, 9,053 codes);
//   · codes the live boards met on 2026-11-18 at 56 airports, far ends and
//     via stops, with the airport names their feeds sent with them
//     (tests/fixtures/live-codes-2026-11-18.json, trimmed from the feeds).
//     The sweep met 828 codes; the file was lost before it was pushed, and
//     57 survive, among them every code the sweep found printing its code,
//     the three that are no IATA code, and the reported CPS. The 771 others
//     are held only where OurAirports has them (the first universe above);
// on the departures and arrivals rows, the gate (its destination and
// origin, the rail, the boarding row, the inbound lines, later at this
// gate, the weather card and the ads), the gate map label and its note,
// the belt sign (bids), the phone gate and the companion app (app.html).
// Each prints a place's name, never its code: a place
// whose own name is its code (Eek, Van, Moa) prints that name.
// The gate's surfaces print in English as CITY does, whatever the language
// on screen; they are held so.
// THE GUARD CATCHES A MISSING NAME: the same check, on a board whose table
// has lost one name, names that code and no other.
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const H = require('./airport-names-surfaces.js');

const PLACES = require(path.join(H.JS, 'earth-places.js'));
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');

const OA = Object.keys(H.OURAIRPORTS).sort();
const LIVE_ALL = Object.keys(H.LIVE).sort();
// (three codes of the live sweep are no IATA code: a local identifier,
// Grove City, Pennsylvania's 29D, on a NetJets row the feed mapper drops
// (FILTER_OUT), left out; and two fields of Ottawa's that hold several
// stops, held as a feed row on the boards and on the phone: STOPS)
const LIVE_ODD = LIVE_ALL.filter((c) => !/^[A-Z]{3}$/.test(c));
const LIVE = LIVE_ALL.filter((c) => /^[A-Z]{3}$/.test(c));
const STOPS = LIVE_ODD.filter((c) => c.includes(','));
const CODES = [...new Set(OA.concat(LIVE))].sort();

let B_ = null, A_ = null;
const board = () => B_ || (B_ = H.LIST.board(H.ROOT));
const theApp = () => A_ || (A_ = H.app(true));
// a feed row read by the phone app (app.html adbToCard): its card
const phoneCard = (A, ap, dep) => A.adbToCard(H.feedRow(ap, 0, dep), dep === false ? 'arr' : 'dep');
// the text of the app's line under the place: its stops on the way (viaHtml)
const lineOf = (A, card) => { let s = String(A.viaHtml(card)), was; do { was = s; s = s.replace(/<[^>]*>/g, ''); } while (s !== was); return s.replace(/&#39;/g, "'").replace(/&amp;/g, '&'); };

// what is a name of a place, not its code: something, never a dash, and
// read without the code after it never the code itself, unless the place
// is called so
function isName(B, c, v) {
  const s = String(v == null ? '' : v).replace(/\s*\|\s*[A-Z0-9]{3}\s*$/, '').replace(/\s*\(\s*[A-Z0-9]{3}\s*\)\s*$/, '').trim();
  if (!s || s === '—' || s === '-') return false;
  if (fold(s) !== c) return true;
  const named = B.__table('CITY')[c] || B.__table('CITY_FR')[c] || PLACES.NAME[c] || '';
  return fold(named) === c;
}

// Every code given, on every surface, in English and French: the ones that
// print no name, as 'CODE surface lang: what it printed'
function unnamed(B, A, codes, opts) {
  const o = opts || {};
  const bad = [];
  const say = (c, what, v) => { if (bad.length < (o.max || 60)) bad.push(c + ' ' + what + ": '" + v + "'"); };
  const deps = H.mapped(B, codes.map((c) => ({ iata: c }))), arrs = H.mapped(B, codes.map((c) => ({ iata: c })), false);
  assert.equal(deps.length, codes.length, 'every departure is a row'); assert.equal(arrs.length, codes.length, 'every arrival is a row');
  const dep = new Map(deps.map((f) => [f._locIata, f])), arr = new Map(arrs.map((f) => [f._locIata, f]));
  for (const c of codes) {
    const f = dep.get(c), a = arr.get(c);
    if (!f || !a) { say(c, 'row', 'no row'); continue; }
    if (!isName(B, c, f.dest)) say(c, 'departures row', f.dest);
    if (!isName(B, c, a.origin)) say(c, 'arrivals row', a.origin);
    for (const l of ['en', 'fr']) {
      for (const [name, v] of H.surfaces(B, c, l, f)) if (!isName(B, c, v)) say(c, name + ' ' + l, v);
      A.__lang = l;
      const ap = A.placeOf(c).c;
      if (!isName(B, c, ap)) say(c, 'companion app ' + l, ap);
    }
    A.__lang = 'en';
    for (const [name, v] of H.gateSurfaces(B, c, f)) if (!isName(B, c, v)) say(c, name, v);
    for (const leg of ['out', 'in']) {
      const n = H.mapNote(B, c, leg).replace(/^(?:To|From)\s+/, '').replace(/\s*·.*$/, '');
      if (!isName(B, c, n)) say(c, 'gate map note ' + leg, n);
    }
  }
  return bad;
}

// The fields of several stops, as the phone app reads a feed row: the card's
// code is the first stop, and its place names every stop of the field in the
// field's order (the boards flip them so), in English and French, never a
// code or the field. The line under it has no Via: Via names the stops
// before a place, and on a departure these come after the first.
function unnamedStops(B, A, fields) {
  const bad = [];
  for (const field of fields) {
    const codes = field.split(',');
    for (const dep of [true, false]) {
      const card = phoneCard(A, { iata: field, name: 'Iqaluit,Rankin Inlet,Yellowknife' }, dep);
      for (const l of ['en', 'fr']) {
        A.__lang = l;
        const at = field + ' ' + (dep ? 'departure' : 'arrival') + ' ' + l;
        if (!card) { bad.push(at + ': no card'); continue; }
        if (card.cityIata !== codes[0]) bad.push(at + ': the code ' + card.cityIata);
        const names = A.cityOf(card).split(', ');
        if (names.length !== codes.length) bad.push(at + ": the phone prints '" + A.cityOf(card) + "'");
        codes.forEach((c, i) => { if (!isName(B, c, names[i])) bad.push(at + ' stop ' + c + ": '" + names[i] + "'"); });
        if (/\bvia\b|vía/i.test(lineOf(A, card))) bad.push(at + ": the line under it reads '" + lineOf(A, card) + "'");
      }
    }
  }
  A.__lang = 'en';
  return bad;
}

test('the universes: every non-closed OurAirports IATA code (9,053) and the codes kept from the live sweep (57 of its 828, at 56 airports), and the three of the sweep that are no IATA code', () => {
  assert.equal(OA.length, 9053);
  assert.ok(OA.every((c) => /^[A-Z]{3}$/.test(c) && /^[A-Z]{2}$/.test(H.OURAIRPORTS[c])));
  assert.equal(LIVE_ALL.length, 57);
  assert.deepEqual(LIVE_ODD, ['29D', 'YFB,YRT,YZF', 'YFB,YRT,YZF,YEG']);
  // the reported ones, and the ones the sweep found printing their code
  for (const c of ['CPS', 'DTX', 'LCQ', 'GXY', 'FCM', 'JVL', 'STE', 'UES', 'ISL', 'ABJ', 'DSS', 'CMB', 'JRO', 'RAI', 'VXE', 'APW', 'BQB', 'BXG', 'LDH', 'NLK', 'RAR', 'VLI', 'OSN']) {
    assert.ok(LIVE.includes(c), c + ' was met live'); assert.ok(OA.includes(c), c + ' is an OurAirports code');
  }
  assert.deepEqual(H.LIVE.CPS, ['MCO']);
  assert.ok(CODES.length >= 9053);
});

test('every one of them prints a place name, never its code, on the rows, the gate, the gate map, the belt sign, the phone gate and the companion app, in English and French', () => {
  const bad = unnamed(board(), theApp(), CODES);
  assert.deepEqual(bad, [], 'a code prints no name');
  // and Ottawa's fields of several stops, on the phone (the boards: below),
  // with stops that only the table of places names (Igloolik YGT, Pangnirtung
  // YXP, Pond Inlet YIO, Tasiujaq YTQ): a review found them printed as codes
  assert.deepEqual(STOPS, ['YFB,YRT,YZF', 'YFB,YRT,YZF,YEG']);
  const ownless = ['YFB,YGT', 'YFB,YXP,YIO', 'YVP,YTQ'];
  assert.ok(ownless.every((fl) => fl.split(',').slice(1).every((c) => !theApp().CITY[c] && PLACES.NAME[c])), "the app's own table names none of them, the table of places each");
  assert.deepEqual(unnamedStops(board(), theApp(), STOPS.concat(ownless)), [], 'a field of several stops prints no name on the phone');
  // the reported gate, written out: Orlando's C241A, B6 9000 to CPS
  const B = board();
  const f = H.mapped(B, [{ iata: 'CPS' }])[0];
  assert.equal(f.dest, 'St Louis | CPS');
  for (const l of ['en', 'fr']) {
    assert.equal(B._gateMapCity('CPS', l), 'St Louis'); assert.equal(B.cityCode('CPS', '', l), 'St Louis | CPS');
    B.__setLang(l); assert.equal(B.__row(f, true, l), 'St Louis | CPS');
  }
  for (const [name, v] of H.gateSurfaces(B, 'CPS', f)) assert.equal(v, 'St Louis', name);
});

test('with the names the feeds sent: every code of the live sweep, with each airport name its feed sent, prints a place name on its row and its gate', () => {
  const B = board();
  const aps = [];
  for (const c of LIVE) for (const n of H.LIVE[c].slice(1)) aps.push({ iata: c, name: n });
  assert.equal(aps.length, 56, aps.length + ' rows with words');
  const deps = H.mapped(B, aps), arrs = H.mapped(B, aps, false);
  assert.equal(deps.length, aps.length); assert.equal(arrs.length, aps.length);
  const bad = [];
  deps.forEach((f, i) => {
    const c = aps[i].iata, a = arrs[i];
    if (!isName(B, c, f.dest)) bad.push(c + ' row: ' + f.dest);
    if (!isName(B, c, a.origin)) bad.push(c + ' arrival: ' + a.origin);
    for (const [name, v] of H.gateSurfaces(B, c, f)) if (!isName(B, c, v) && bad.length < 40) bad.push(c + ' ' + name + ': ' + v);
  });
  assert.deepEqual(bad, []);
});

test('Ottawa\'s fields of several stops: the first stop is the code of the row, named, and the stops are its route, on the boards and on the phone', () => {
  const B = board(), A = theApp();
  // the phone's card: its code, the place it prints, its stops, the code of its weather
  const phone = (card, l) => { A.__lang = l; return { code: card.cityIata, place: A.cityOf(card), stops: Array.from(card.stops), weather: A.wxCodeOf(card) }; };
  const board_ = (f, l) => ({ code: f._locIata, place: Array.from(f._stops, (s) => B._gateMapCity(s.iata, l)).join(', '), stops: Array.from(f._stops, (s) => s.iata), weather: f._locIata });
  for (const field of STOPS) {
    for (const dep of [true, false]) {
      const ap = { iata: field, name: 'Iqaluit,Rankin Inlet,Yellowknife' };
      const f = H.mapped(B, [ap], dep)[0];
      assert.equal(f._locIata, 'YFB', field);
      assert.equal(dep ? f.dest : f.origin, 'Iqaluit | YFB', field);
      assert.equal(f._stops.map((s) => s.iata).join(','), field, 'its stops, in its order');
      // (the gate of a departure)
      if (dep) for (const [name, v] of H.gateSurfaces(B, 'YFB', f)) assert.ok(isName(B, 'YFB', v) && !/,/.test(v), field + ' ' + name + ': ' + v);
      // the phone: the same first code as the board, every stop named in the board's order,
      // and the weather of the first stop (the card took the whole field, and printed
      // 'Iqaluit,rankin Inlet,yellowknife' with no weather; then it put the later stops after
      // Via, which reads as stops before the first)
      const card = phoneCard(A, ap, dep);
      for (const l of ['en', 'fr']) assert.deepEqual(phone(card, l), board_(f, l), field + (dep ? ' departure ' : ' arrival ') + l);
      assert.equal(card.cityName, '', 'the field\'s words, a list, are no name of one place');
    }
  }
  // the code noted as sent is the first stop, never the field
  assert.ok(A._CODE_SENT.YFB && !Object.keys(A._CODE_SENT).some((c) => c.includes(',')));
  // Ottawa's own row, 5T128 from Kuujjuaq and Iqaluit (recorded 2026-11-07), an hour from now
  const rec = JSON.parse(fs.readFileSync(path.join(H.ROOT, 'tests', 'fixtures', 'yow-arrivals-2026-11-07T1804Z.json'), 'utf8')).arrivals.find((r) => r.number === '5T128');
  assert.deepEqual(rec.departure.airport, { iata: 'YVP,YFB', icao: null, name: 'Kuujjuaq,Iqaluit' });
  const row = JSON.parse(JSON.stringify(rec));
  row.departure.scheduledTime = row.arrival.scheduledTime = { local: H.FLIGHT_AT, utc: H.FLIGHT_AT };
  B.__setLang('en');
  const f = [...B.mapADB({ arrivals: [row] }, 'arr')][0];
  assert.equal(f.origin, 'Kuujjuaq | YVP');
  const card = A.adbToCard(row, 'arr');
  for (const l of ['en', 'fr']) assert.deepEqual(phone(card, l), board_(f, l), '5T128 ' + l);
  assert.deepEqual(phone(card, 'en'), { code: 'YVP', place: 'Kuujjuaq, Iqaluit', stops: ['YVP', 'YFB'], weather: 'YVP' });
  // the search finds the flight by every stop, by name and by code (the card that held the
  // whole field found it so; with the later stops after Via, by the first stop alone)
  for (const q of ['kuujjuaq', 'yvp', 'iqaluit', 'yfb']) assert.ok(A.matches(card, q), '5T128 ' + q);
  const yzf = phoneCard(A, { iata: 'YFB,YRT,YZF', name: 'Iqaluit,Rankin Inlet,Yellowknife' }, true);
  for (const q of ['iqaluit', 'yfb', 'rankin inlet', 'yrt', 'yellowknife', 'yzf']) assert.ok(A.matches(yzf, q), q);
  assert.ok(!A.matches(yzf, 'edmonton') && !A.matches(yzf, 'yeg'));
  // the city line breaks between two stops, never inside a name
  assert.equal(A.placeHtml(A.cardPlace(yzf)), '<span class="pl-in"><span class="pl-c">Iqaluit, Rankin&nbsp;Inlet, Yellowknife</span></span>');
  assert.ok(B._placeLatLon('YVP') && !B._placeLatLon('YVP,YFB'), 'a position for the first stop, none for the field');
  A.__lang = 'en';
  // (a field of one code is as it was)
  assert.equal(H.mapped(B, [{ iata: 'YFB' }])[0]._stops, null);
  assert.equal(phoneCard(A, { iata: 'YFB', name: 'Iqaluit' }).stops, null);
  assert.equal(phoneCard(A, { iata: 'YFB', name: 'Iqaluit' }).cityName, 'Iqaluit');
});

test('the guard catches a missing name: on a board whose table has lost one, that code prints no name and the check names it, and no other', () => {
  const B = H.LIST.board(H.ROOT), A = H.app(true);
  const some = ['CPS', 'APW', 'ABJ', 'YUL', 'RIH', 'BQH', 'PSL', 'ZZV'];
  assert.deepEqual(unnamed(B, A, some), []);
  const P = B.FIDS_EARTH_PLACES, AP2 = A.FIDS_EARTH_PLACES;
  assert.ok(own(P.NAME, 'CPS') && own(AP2.NAME, 'CPS'));
  delete P.NAME.CPS; delete AP2.NAME.CPS;
  const bad = unnamed(B, A, some, { max: 500 });
  assert.ok(bad.length > 20, bad.length + ' prints of a code with no name');
  assert.deepEqual([...new Set(bad.map((s) => s.split(' ')[0]))], ['CPS']);
  assert.ok(bad.some((s) => /^CPS departures row: 'Cps \| CPS'$/.test(s)), bad.slice(0, 3).join('; '));
  assert.ok(bad.some((s) => /^CPS gate map label en: 'CPS'$/.test(s)), 'the gate map label');
});
