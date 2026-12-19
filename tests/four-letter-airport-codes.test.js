'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// A CODE OF FOUR LETTERS IS AN ICAO CODE, NEVER ITS FIRST THREE LETTERS
//
// Ottawa's feed, recorded on 2026-11-07 (tests/fixtures/
// yow-arrivals-2026-11-07T1804Z.json), lists PD740 from Aruba with
// { iata: 'TNCA', name: 'Oranjestad, Aruba' }: the ICAO code of Aruba in the
// field for the IATA code (Aruba is AUA). Every name lookup of the board cut
// a code to its first three letters, and TNC is Tin City, Alaska. On v24193:
//   · the gate map's label for that inbound read 'From Tin City · 7:10pm';
//   · the arrivals row read 'Oranjestad, Aruba | TNC';
//   · a through flight's stop so coded would flip to 'Tin City', with the
//     chip TNC, and ask for the weather of TNC;
//   · Belgrade sent as LYBE would read Little Cayman (LYB) the same way.
//
// THE RULE (fids-core.js _icaoIata, _feedIata):
//   · four letters are an ICAO code, read by the board's own tables alone:
//     the airports it serves by an ICAO code of their own
//     (FIDS_ICAO_EXCEPTIONS), K before an airport its country table
//     (_IATA_CC) puts in the United States, C before one it puts in Canada.
//     KJFK is New York and CYUL is Montréal, on every screen, as JFK and YUL;
//   · any other code of four letters names no airport. The row has no code
//     and prints the words the feed sent ('Oranjestad, Aruba'), as a row the
//     feed sends with no code does, and the gate map writes no label for a
//     place it cannot read;
//   · a code the feed sends in its ICAO field alone is read as it always was
//     (its last three letters, noted as cut: tests/americas-airport-names.test.js).
//
// The board is the whole script with the scripts the pages load around it,
// in a page of its own: no screen, no network, no timers. The rows are the
// recorded row and that row with its airport changed, through the real
// mapADB; the gate map's label is the board's own answer (_gateAircraftWhereIn)
// written by _gateMapNote.
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const CORE = fs.readFileSync(path.join(ROOT, 'fids-current', 'js', 'fids-core.js'), 'utf8');
const own = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
const NINE = ['en', 'fr', 'es', 'de', 'it', 'pt', 'ja', 'zh', 'ar'];

// ── the board, as gids.html loads it, for Ottawa ───────────────────────────
const BOARD_FILES = ['js/host-airport.js', 'js/board-strings.js', 'js/feed-router.js', 'js/earth-places.js', 'js/fids-core.js', 'js/airport-coords.js'];
function board() {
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
  const search = '?ap=YOW';
  const ctx = {
    console: { log() {}, warn() {}, error() {}, info() {}, debug() {} }, localStorage: ls, sessionStorage: ls, document: nothing('document'),
    navigator: { userAgent: 'node', language: 'en' }, fetch: () => new Promise(() => {}), performance: { now: () => Date.now() },
    location: { search, hostname: 'localhost', href: 'http://localhost/gids.html' + search, pathname: '/gids.html', origin: 'http://localhost' },
    setTimeout: () => 0, setInterval: () => 0, clearTimeout() {}, clearInterval() {}, requestAnimationFrame: () => 0, cancelAnimationFrame() {},
    URL, URLSearchParams, Intl, CustomEvent: function () {}, Event: function () {}, Image: function () { return nothing('img'); },
    MutationObserver: function () { return { observe() {}, disconnect() {} }; }, ResizeObserver: function () { return { observe() {}, disconnect() {} }; },
    IntersectionObserver: function () { return { observe() {}, disconnect() {} }; }, matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }),
    getComputedStyle: () => nothing('style'), addEventListener() {}, removeEventListener() {}, dispatchEvent() {},
    atob: (s) => Buffer.from(s, 'base64').toString('binary'), btoa: (s) => Buffer.from(s, 'binary').toString('base64')
  };
  ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const f of BOARD_FILES) vm.runInContext(fs.readFileSync(path.join(ROOT, 'fids-current', f), 'utf8'), ctx, { filename: f });
  // the board's language (a `let` of fids-core.js's), and its tables by name
  vm.runInContext('var __setLang = function (l) { lang = l; }; var __the = function (n) { return eval(n); };', ctx);
  return ctx;
}
let BOARD_ = null;
const B = () => BOARD_ || (BOARD_ = board());
const the = (n) => B().__the(n);

// ── the recorded row, at the mapper's door ─────────────────────────────────
const RECORDED = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'yow-arrivals-2026-11-07T1804Z.json'), 'utf8'))
  .arrivals.find((r) => r.number === 'PD740');
// mapADB keeps a row from DEPART_TRAIL_HRS before now to LOOKAHEAD_HRS after,
// so the row's own time is set an hour from now. Nothing else of it is
// touched but, where a check says so, the airport it comes from.
const AT = new Date(Math.floor(Date.now() / 3600000) * 3600000 + 3600000).toISOString().slice(0, 16).replace('T', ' ') + 'Z';
function mapArrival(airport) {
  const g = JSON.parse(JSON.stringify(RECORDED));
  if (airport) g.departure.airport = airport;
  g.arrival.scheduledTime = { local: AT, utc: AT };
  delete g.arrival.revisedTime; delete g.arrival.runwayTime; delete g.arrival.predictedTime;
  B().__setLang('en');
  const out = B().mapADB({ arrivals: [g] }, 'arr');
  assert.equal(out.length, 1, 'the row is on the board');
  return out[0];
}
const textOf = (html) => String(html).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
// The label of the map of a gate whose inbound is this row: the board's one
// answer for where the aeroplane is, and the label it writes for an empty
// stand. (No departure at the gate: what is drawn is the inbound alone.)
function gateLabel(row) {
  const b = B();
  b._gateIata = 'YOW';
  const res = b._gateAircraftWhereIn(row, null, Date.now(), 'YOW', [], [row], 'America/Toronto');
  return { res, text: textOf(b._gateMapNote(res)) };
}
const TIN = /tin\s*city|\bTNC\b/i;
const flipItems = (html) => JSON.parse(decodeURIComponent((/data-destflip="([^"]*)"/.exec(String(html || '')) || [])[1] || '%5B%5D'));

// ── 1. the recorded row ────────────────────────────────────────────────────

test('Ottawa lists PD740 from Aruba as TNCA: the row prints the name Ottawa sent, and the gate map never reads From Tin City', () => {
  // what was recorded, and what the cut made of it
  assert.deepEqual(RECORDED.departure.airport, { iata: 'TNCA', icao: null, name: 'Oranjestad, Aruba' });
  assert.equal(B().airportCityNameSafe_v21877('TNC', 'en'), 'TIN CITY', 'TNC, the first three letters, is Tin City on the board');
  const row = mapArrival();
  assert.equal(row.origin, 'Oranjestad, Aruba', 'the words of the feed, with no code cut from TNCA');
  assert.equal(row._locIata, '', 'no table reads TNCA, so the row has no code: no place, weather or map of another airport');
  assert.doesNotMatch(JSON.stringify(row), TIN);
  // the gate: an inbound with no code is not drawn, and its map is labelled
  // by what else the gate has (here nothing): never From Tin City
  const g = gateLabel(row);
  assert.equal(g.res.other, '');
  assert.doesNotMatch(g.text, TIN);
  // a gate that still holds the row as an older build mapped it (TNCA, kept
  // after the feed dropped it) writes no label rather than another place
  const kept = gateLabel(Object.assign({}, row, { _locIata: 'TNCA' }));
  assert.equal(kept.res.other, 'TNCA');
  assert.equal(kept.text, '', 'no label for a place no table reads');
});

// ── 2. every lookup that cut a code ────────────────────────────────────────

test('no lookup cuts TNCA to TNC, in any of the nine languages', () => {
  const b = B();
  for (const l of NINE) {
    b.__setLang(l);
    assert.equal(b.airportCityNameSafe_v21877('TNCA', l), '', 'airportCityNameSafe_v21877 ' + l);
    assert.equal(b._gateMapCity('TNCA', l), '', '_gateMapCity ' + l);
    assert.equal(b.formatCityIata('Oranjestad, Aruba', 'TNCA', l), 'Oranjestad, Aruba', 'formatCityIata ' + l);
    assert.equal(b.cityCode('TNCA', 'Oranjestad, Aruba', l), 'Oranjestad, Aruba', 'cityCode ' + l);
    assert.doesNotMatch(b.cityCode('TNCA', '', l), TIN, 'cityCode, no words ' + l);
  }
  b.__setLang('en');
  assert.equal(b.normalizeDisplayCity('Oranjestad, Aruba', 'TNCA'), 'Oranjestad, Aruba');
  // a through flight with a stop coded TNCA: the stop is the feed's words,
  // with no code, so the row shows no chip (as for a stop named without one)
  const stops = [{ iata: 'TNCA', city: 'Oranjestad, Aruba' }, { iata: 'YYZ', city: 'Toronto' }];
  assert.deepEqual(flipItems(b._destFlipStops(stops, 'c')), [{ c: 'Oranjestad, Aruba', ia: '' }, { c: 'Toronto', ia: 'YYZ' }]);
  assert.equal(b._destFlipStops(stops, 'ia'), null);
  // its weather is never asked for TNC, nor the length of its route measured from there
  assert.deepEqual(Array.from(b._flightWxCodes({ _stops: stops })), ['YYZ']);
  assert.equal(b._apLatLngFor('TNCA'), null);
  // Belgrade's LYBE, sent the same way, read Little Cayman (LYB): its row now
  // finds Belgrade by the name the feed sent
  assert.equal(b.airportCityNameSafe_v21877('LYBE', 'en'), '');
  const bel = mapArrival({ iata: 'LYBE', icao: null, name: 'Belgrade' });
  assert.equal(bel._locIata, 'BEG');
  assert.doesNotMatch(bel.origin, /cayman/i);
});

// ── 3. the codes of the United States and Canada ───────────────────────────

test('KJFK and CYUL still name New York and Montréal: in the IATA field and the ICAO field, by every lookup, in the nine languages', () => {
  const b = B();
  assert.equal(b.airportCityNameSafe_v21877('KJFK', 'en'), 'NEW YORK');
  assert.equal(b.airportCityNameSafe_v21877('CYUL', 'fr'), 'MONTRÉAL');
  for (const [icao, iata, words] of [['KJFK', 'JFK', 'New York'], ['CYUL', 'YUL', 'Montreal']]) {
    for (const l of NINE) {
      b.__setLang(l);
      const named = b.airportCityNameSafe_v21877(iata, l);
      assert.ok(named, iata + ' has a name in ' + l);
      assert.equal(b.airportCityNameSafe_v21877(icao, l), named, icao + ' ' + l);
      assert.equal(b.airportCityNameSafe_v21877(icao.toLowerCase(), l), named, icao + ' in small letters ' + l);
      assert.equal(b._gateMapCity(icao, l), b._gateMapCity(iata, l), '_gateMapCity ' + icao + ' ' + l);
      assert.equal(b.cityCode(icao, '', l), b.cityCode(iata, '', l), 'cityCode ' + icao + ' ' + l);
      assert.equal(b.formatCityIata(words, icao, l), b.formatCityIata(words, iata, l), 'formatCityIata ' + icao + ' ' + l);
    }
    b.__setLang('en');
    const plain = mapArrival({ iata, icao: null, name: words });
    for (const [how, ap] of [['in the IATA field', { iata: icao, icao: null, name: words }], ['in the ICAO field', { iata: null, icao: icao, name: words }]]) {
      const r = mapArrival(ap);
      assert.equal(r._locIata, iata, icao + ' ' + how);
      assert.equal(r.origin, plain.origin, icao + ' ' + how);
    }
    const label = gateLabel(mapArrival({ iata: icao, icao: null, name: words })).text;
    assert.ok(label.startsWith('From ' + b._gateMapCity(iata, 'en') + ' · '), icao + ' on the gate map: ' + label);
  }
});

// ── 4. the rule ────────────────────────────────────────────────────────────

test('four letters are read by the board tables alone: its own ICAO codes, K for the United States, C for Canada, nothing else', () => {
  const b = B(), I = b._icaoIata, CC = the('_IATA_CC'), EX = the('FIDS_ICAO_EXCEPTIONS'), CITY = the('CITY');
  // the airports the board serves by an ICAO code of their own
  for (const k of Object.keys(EX)) assert.equal(I(EX[k]), k, EX[k]);
  assert.equal(I('EGLL'), 'LHR');
  // every airport of the country table: K reads it only in the United States,
  // C only in Canada (the table itself, never the guess for a code it lacks)
  let us = 0, ca = 0;
  for (const c of Object.keys(CC)) {
    if (!/^[A-Z]{3}$/.test(c)) continue;
    assert.equal(I('K' + c), CC[c] === 'US' ? c : '', 'K' + c);
    assert.equal(I('C' + c), CC[c] === 'CA' ? c : '', 'C' + c);
    if (CC[c] === 'US') us++;
    if (CC[c] === 'CA') ca++;
  }
  assert.ok(us > 300 && ca > 100, us + ' in the United States, ' + ca + ' in Canada');
  // any other first letter names nothing; the cut named some of these
  for (const c of ['TNCA', 'LYBE', 'LSGG', 'MMMX', 'TJSJ', 'PANC', 'PHNL', 'SKBO', 'tnca']) assert.equal(I(c), '', c);
  // what is not four letters is no ICAO code
  for (const c of ['', null, undefined, 'JFK', 'KJF', 'KJFKX', 'K1G4', 'YVP,YFB', 'toString', '__proto__', 0, 1234]) assert.equal(I(c), '', String(c));
  // a feed code: four letters as an ICAO code, any other as it came
  assert.equal(b._feedIata(' cyul '), 'YUL');
  assert.equal(b._feedIata('TNCA'), '');
  assert.equal(b._feedIata('yow'), 'YOW');
  assert.equal(b._feedIata('YVP,YFB'), 'YVP,YFB');
  assert.equal(b._feedIata(null), '');
  // and no code of four letters is ever named by its first three: for every
  // code the board names, that code with a letter after it is named as the
  // rule reads it, or not at all
  b.__setLang('en');
  let n = 0;
  for (const c of Object.keys(CITY)) {
    if (!/^[A-Z]{3}$/.test(c)) continue;
    const four = c + 'A', read = I(four);
    assert.equal(b.airportCityNameSafe_v21877(four, 'en'), read ? b.airportCityNameSafe_v21877(read, 'en') : '', four);
    n++;
  }
  assert.ok(n > 1000, n + ' codes');
  // the inbound lookup by registration reads the feed code the same way (the second copy, never called, went in v24272)
  assert.equal((CORE.match(/\n\s*_locIata: _feedIata\(depAp\.iata\),\n/g) || []).length, 1);
});
