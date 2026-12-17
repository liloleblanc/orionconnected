'use strict';

// WHY THIS EXISTS
//
// The CRJ family is printed as Canadair on every surface: the boards' name
// table (IATA_AIRCRAFT, through formatAircraft), the gate caption
// (gateAircraftShortname), a registration's type a screen kept
// (_regTrueType, which the caption prints as it is) and the phone app
// (app.html ACTYPE and acName). Never Mitsubishi, never Bombardier. CRJ
// stands for Canadair Regional Jet: the boards use the name the family was
// born with, and the short maker keeps the gate caption on one row. Each
// output keeps its own spelling of the model and only the maker changed:
// 'Mitsubishi CRJ-900' is now 'Canadair CRJ-900', the caption's
// 'Mitsubishi CRJ900' is 'Canadair CRJ900', 'Bombardier CRJ-200' is
// 'Canadair CRJ-200'.
//
// Feeds still send the other makers, so those spellings keep being
// understood: 'Mitsubishi CRJ900', 'Bombardier CRJ-900', 'CRJ-900' or
// 'Canadair Regional Jet 900' all come out as the Canadair name of that
// model, and the type lookups (aircraftCodeToIata, the gate's
// _gateAcFamily) read the old and the new names as the same family.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const CORE = fs.readFileSync(path.join(ROOT, 'fids-current', 'js', 'fids-core.js'), 'utf8');
const APP = fs.readFileSync(path.join(ROOT, 'fids-current', 'app.html'), 'utf8');

// A top-level function, from its header to the first closing brace at column
// 0 (both sources are full of regex literals with unbalanced quotes and
// braces, so a brace counter would walk past the end).
function topFn(src, header) {
  const at = src.indexOf('\n' + header);
  assert.ok(at >= 0, header + ' must exist');
  const end = src.indexOf('\n}', at + 1);
  assert.ok(end > at, 'the end of ' + header);
  return src.slice(at + 1, end + 2);
}
function block(src, start, end) {
  const at = src.indexOf(start);
  assert.ok(at >= 0, start + ' must exist');
  return src.slice(at, src.indexOf(end, at) + end.length);
}

const BOARD = new Function([
  block(CORE, 'const IATA_AIRCRAFT = {', '\n};'),
  topFn(CORE, 'function aircraftCodeToIata(raw) {'),
  topFn(CORE, 'function formatAircraft(raw) {'),
  topFn(CORE, 'function gateAircraftShortname(s) {'),
  topFn(CORE, 'function _gateAcFamily(s) {'),
  'return { IATA_AIRCRAFT, aircraftCodeToIata, formatAircraft, gateAircraftShortname, _gateAcFamily };',
].join('\n'))();
const PHONE = new Function([
  (APP.match(/^const ACTYPE=\{[\s\S]*?\};/m) || [''])[0],
  // (BD 6: acName is the boards' formatAircraft, which reads an ICAO code
  // through aircraftCodeToIata, the app's acType)
  topFn(APP, 'function acType(raw){'),
  topFn(APP, 'function acName(raw){'),
  'return { ACTYPE, acName };',
].join('\n'))();

const { formatAircraft, gateAircraftShortname: caption, aircraftCodeToIata: code, _gateAcFamily: fam } = BOARD;
const { acName } = PHONE;

const SERIES = ['200', '550', '700', '900', '1000'];
// every way a feed or an older table spells one CRJ model
const SPELLINGS = (n) => [
  `Mitsubishi CRJ${n}`, `Mitsubishi CRJ-${n}`, `Bombardier CRJ-${n}`, `Bombardier CRJ${n}`, `Bombardier CRJ ${n}`,
  `CRJ-${n}`, `CRJ${n}`, `Canadair Regional Jet ${n}`, `Canadair CRJ-${n}`, `Canadair CRJ ${n}`,
];
// the codes: ICAO (FR24, ADS-B, /acinfo) and IATA (the airport feeds)
const CODES = { CRJ2: '200', CRJ7: '700', CRJ9: '900', CRJX: '1000', CR2: '200', CR5: '550', CR7: '700', CR9: '900', CRK: '1000' };
// spellings no table names (a sub-model, a suffix, no series at all): the
// feed wording is kept, only the maker becomes Canadair
const OTHER_CRJ = {
  'Bombardier CRJ-701ER': 'Canadair CRJ-701ER', 'Mitsubishi CRJ701': 'Canadair CRJ701',
  'Bombardier CRJ-100': 'Canadair CRJ-100', 'Mitsubishi CRJ-705': 'Canadair CRJ-705', 'Mitsubishi CRJ': 'Canadair CRJ',
  'Bombardier CRJ': 'Canadair CRJ', 'Bombardier Regional Jet': 'Canadair Regional Jet',
};
const OTHER_MAKER = /Mitsubishi|Bombardier/i;

test('every spelling of a CRJ model is named Canadair, the model as each surface spells it', () => {
  for (const n of SERIES) {
    for (const s of SPELLINGS(n)) {
      assert.equal(formatAircraft(s), `Canadair CRJ-${n}`, `the board name of ${s}`);
      assert.equal(caption(s), `Canadair CRJ${n}`, `the gate caption of ${s}`);
      assert.equal(caption(formatAircraft(s)), `Canadair CRJ${n}`, `the gate caption of the board name of ${s}`);
      assert.equal(acName(s), `Canadair CRJ-${n}`, `the phone app name of ${s}`);
    }
  }
});

test('every CRJ code is named Canadair on the boards, the gate caption and the phone app', () => {
  for (const [c, n] of Object.entries(CODES)) {
    assert.equal(formatAircraft(c), `Canadair CRJ-${n}`, c);
    assert.equal(caption(formatAircraft(c)), `Canadair CRJ${n}`, c);
    assert.equal(acName(c), `Canadair CRJ-${n}`, c);
  }
  // IATA CRJ: a CRJ of no series
  assert.equal(formatAircraft('CRJ'), 'Canadair CRJ');
  assert.equal(caption(formatAircraft('CRJ')), 'Canadair CRJ');
  assert.equal(acName('CRJ'), 'Canadair CRJ');
});

test('a CRJ no table names keeps its wording, under the Canadair name', () => {
  for (const [s, want] of Object.entries(OTHER_CRJ)) {
    assert.equal(formatAircraft(s), want, s);
    assert.equal(acName(s), want, s);
    assert.match(caption(s), /^Canadair CRJ|^Canadair Regional Jet$/, s);
  }
  // a suffix after a series the table names: the board and the phone app
  // (BD 6: the boards' own formatAircraft) keep the feed wording, the
  // caption its own short form
  assert.equal(formatAircraft('Bombardier CRJ-900LR'), 'Canadair CRJ-900LR');
  assert.equal(caption('Bombardier CRJ-900LR'), 'Canadair CRJ900');
  assert.equal(acName('Bombardier CRJ-900LR'), 'Canadair CRJ-900LR');
  // and the other makers are left as they were
  for (const s of ['Bombardier Dash 8 Q400', 'De Havilland Dash 8-400', 'Embraer E175', 'Boeing 737-800', 'Airbus A220-300']) {
    assert.doesNotMatch(caption(formatAircraft(s)), /Canadair/, s);
    assert.doesNotMatch(acName(s), /Canadair/, s);
  }
  assert.equal(formatAircraft('Mitsubishi Regional Jet'), 'Mitsubishi Regional Jet', 'the MRJ is not a CRJ');
});

test('no CRJ name the boards or the phone app print says Mitsubishi or Bombardier', () => {
  const crjEntry = ([k, v]) => /CRJ/.test(v) || /^CR[0-9JK]$|^CRJ/.test(k);
  const tables = { 'fids-core.js IATA_AIRCRAFT': BOARD.IATA_AIRCRAFT, 'app.html ACTYPE': PHONE.ACTYPE };
  for (const [where, table] of Object.entries(tables)) {
    const rows = Object.entries(table).filter(crjEntry);
    assert.ok(rows.length >= 6, where + ' names the CRJ family');
    for (const [k, v] of rows) assert.match(v, /^Canadair CRJ/, `${where} ${k}`);
  }
  const inputs = [].concat(...SERIES.map(SPELLINGS), Object.keys(CODES), ['CRJ'], Object.keys(OTHER_CRJ),
    ['Bombardier CRJ-900LR', 'CL-600 Regional Jet CRJ-200', 'CRJ1000 Regional Jet', 'Bombardier CRJ-200ER', ' Bombardier CRJ-701ER']);
  for (const s of inputs) {
    for (const out of [formatAircraft(s), caption(s), caption(formatAircraft(s)), acName(s)]) {
      assert.doesNotMatch(out, OTHER_MAKER, `${s} -> ${out}`);
    }
  }
  // Nor does any line of code that names a CRJ hold a string that starts with
  // another maker ('Mitsubishi CRJ-900', or a maker composed in front of the
  // model, 'Bombardier'). Comments aside, where the feed spellings are
  // recorded; the regular expressions that read a maker in a feed name are
  // not strings.
  for (const [file, src] of [['fids-current/js/fids-core.js', CORE], ['fids-current/app.html', APP]]) {
    src.split('\n').forEach((line, i) => {
      if (!/CRJ/.test(line) || /^\s*(\/\/|\*|\/\*)/.test(line)) return;
      const code = line.replace(/\s\/\/\s.*$/, '');
      assert.doesNotMatch(code, /['"`](?:Mitsubishi|Bombardier)(?:['"`]|\s+CRJ)/i, `${file}:${i + 1}`);
    });
  }
});

test('the type lookups read the old and the new names as one family', () => {
  const want = { '200': 'CR2', '550': 'CR7', '700': 'CR7', '900': 'CR9', '1000': 'CRK' };
  for (const [n, c] of Object.entries(want)) {
    // the names the boards print now
    for (const s of [`Canadair CRJ-${n}`, `Canadair CRJ${n}`, `Canadair Regional Jet ${n}`]) {
      assert.equal(code(s), c, s);
      assert.equal(fam(s), c, s);
    }
    // the names feeds still send (a 550 under another maker had no family before this either)
    if (n === '550') continue;
    for (const s of [`Mitsubishi CRJ-${n}`, `Mitsubishi CRJ${n}`, `Bombardier CRJ-${n}`, `Bombardier CRJ${n}`]) {
      assert.equal(code(s), c, s);
      assert.equal(fam(s), c, s);
    }
  }
  // the gate-map pairing: a tail arriving under one name departs under another
  assert.equal(fam('Canadair CRJ-900'), fam('Mitsubishi CRJ-900'));
  assert.equal(fam('Canadair CRJ900'), fam('Bombardier CRJ900'));
  // A CRJ-700 sub-model under the Canadair name is still a CRJ-700, as it
  // was under Bombardier or Mitsubishi
  for (const s of ['Canadair CRJ-701ER', 'Canadair CRJ701', 'Bombardier CRJ-701ER', 'Mitsubishi CRJ701']) {
    assert.equal(code(s), 'CR7', s);
  }
  for (const c of ['CRJ2', 'CRJ7', 'CRJ9', 'CRJX', 'CR2', 'CR7', 'CR9', 'CRK']) {
    assert.equal(code(formatAircraft(c)), code(c), `the board name of ${c} reads back as ${code(c)}`);
  }
});

test('a registration type a screen kept, or the registry sends, reads Canadair too', async () => {
  const kept = { 'C-GJZA': 'Bombardier CRJ900', 'C-GJZB': 'Mitsubishi CRJ-900', N705SK: 'Bombardier CRJ-701ER', 'C-FAAA': 'Airbus A320' };
  const answers = {
    'C-GJZC': { typeName: 'CRJ900', productionLine: 'Bombardier CRJ' },
    'C-GJZD': { typeName: 'CRJ-900', productionLine: 'Mitsubishi CRJ' },
    'C-GJZE': { typeName: 'Canadair CRJ-900', productionLine: 'Bombardier CRJ' },
    'C-FBBB': { typeName: 'A320', productionLine: 'Airbus A320' },
  };
  const window = {};
  const localStorage = { getItem: () => JSON.stringify(kept), setItem() {} };
  const fetchStub = (url) => {
    const reg = decodeURIComponent(String(url).split('/aircrafts/reg/')[1].split('?')[0]);
    return Promise.resolve({ ok: true, json: () => Promise.resolve(answers[reg] || null) });
  };
  const regType = new Function('window', 'localStorage', 'adbPacedFetch', 'formatAircraft', 'console',
    topFn(CORE, 'function _regTrueType(reg) {') + '\nreturn _regTrueType;')(window, localStorage, fetchStub, formatAircraft, { log() {} });
  assert.equal(regType('C-GJZA'), 'Canadair CRJ900');
  assert.equal(regType('C-GJZB'), 'Canadair CRJ-900');
  assert.equal(regType('N705SK'), 'Canadair CRJ-701ER');
  assert.equal(regType('C-FAAA'), 'Airbus A320', 'another maker is left as it was');
  for (const r of Object.keys(answers)) assert.equal(regType(r), '', r + ': asked, not answered yet');
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(window._regTypeCache['C-GJZC'], 'Canadair CRJ900');
  assert.equal(window._regTypeCache['C-GJZD'], 'Canadair CRJ-900');
  assert.equal(window._regTypeCache['C-GJZE'], 'Canadair CRJ-900', 'a type that starts with Canadair takes no second maker');
  assert.equal(window._regTypeCache['C-FBBB'], 'Airbus A320');
});

test('the phone board card shows Canadair as the maker of a CRJ', () => {
  // renderHeroAircraft splits a known maker from the model (Type, Manufacturer)
  assert.match(CORE, /const knownMakers = \[[^\]]*'Canadair'/);
});
