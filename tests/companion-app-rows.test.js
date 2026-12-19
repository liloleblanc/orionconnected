'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// v24044 — TWO ROW BUGS IN THE COMPANION APP (app.html), seen on the phone
// shots of 2026-10-12.
//
// 1. A HANGING DOT. At Victoria, Air North's 4N527 to Whitehorse read
//    '· 4N527': Victoria's page names Whitehorse without its code, the row
//    had no code, and the separator in front of the flight number was drawn
//    anyway. The line is now its parts joined by '·' between two that are
//    there, and the code is read back from the boards' own city table (YXY).
// 2. CODESHARES LISTED AS FLIGHTS. At Sea-Tac the 1:45 PM to Amsterdam from
//    gate A8 showed five times (AF5597, DL142, KL6032, SV4469, VS3936): the
//    page gives every carrier selling a seat its own row. One row now, the
//    operator's, as the boards choose it where they merge a feed's codeshares.
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const APP = fs.readFileSync(path.join(ROOT, 'fids-current/app.html'), 'utf8');
// the word's margins and its nearest day, which adbToCard and claimAheadMs
// read (app.html copies them from the boards: tests/phone-same-as-boards)
const APP_CLAIM = (APP.match(/\nconst CLAIM_AHEAD_TIMED_MS = [^\n]*\nconst CLAIM_AHEAD_UNTIMED_MS = [^\n]*\n/) || [''])[0];
// mapADB's trail behind, which cardList cuts by
const APP_TRAIL = (APP.match(/\nconst DEPART_TRAIL_HRS = \d+;\n/) || [''])[0];
const SHARED = fs.readFileSync(path.join(ROOT, 'fids-current/js/shared-names.js'), 'utf8');

// A function's source, from the line it starts on to its closing brace
function fn(name) {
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
}
const line = (re) => { const m = APP.match(re); assert.ok(m, String(re)); return m[0]; };

// The app's city table as the page builds it (its own names, then the boards'
// table from shared-names.js, then the airport catalogue), with the code
// lookup and the row's parts, in one context like the page's globals
function page(v66) {
  // (v24069: the temperature's unit is the store's, by the app's airport)
  const ctx = { console, BoardStrings: require(path.join(ROOT, 'fids-current/js/board-strings.js')) };
  ctx.window = ctx;
  vm.runInNewContext(SHARED, ctx);
  // (v24066's app: its own copy of the boards' names, and no v24066 list)
  if (v66) { ctx.FIDS_SHARED_CITY = vm.runInNewContext('(' + JSON.stringify(Object.fromEntries(v66)) + ')'); delete ctx.FIDS_SHARED_CITY_V24066; }
  vm.runInNewContext(
    'var T=function(k){return k==="via"?"via":k;};'
    + 'var dispIata=function(c){return c;};'
    + 'var WX_ON=true;var WX={};var CURAP=\'YQM\';'
    + fn('esc')
    + line(/^const AIRPORTS=\{[\s\S]*?\n\};/m).replace('const AIRPORTS', 'var AIRPORTS')
    + line(/^const CITY=\{[\s\S]*?\};/m).replace('const CITY', 'var CITY')
    + fn('_tcCity')
    + line(/^if\(window\.FIDS_SHARED_CITY\)[^\n]*/m)
    + line(/^for\(var _ck in AIRPORTS\)[^\n]*/m)
    + 'var _CITY_CODE=null;' + fn('_cityKey') + fn('cityCodeOf')
    + fn('wxUnit') + fn('wxTemp') + fn('wxHtml')
    + 'var airlineName=function(f){return f.airline===undefined||f.airline?"An Airline":"";};' + fn('placeHtml') + fn('placeCodes') + fn('viaHtml') + fn('flightNo'),
    ctx);
  return ctx;
}

// The text of a row's markup, tags stripped to a fixpoint rather than in one pass
const strip = (html) => {
  let s = String(html), prev;
  do { prev = s; s = s.replace(/<[^>]+>/g, ''); } while (s !== prev);
  return s;
};

// adbToCard with the tables it reads stubbed (as tests/companion-app.test.js)
const card = new Function(['REGIONAL_FAM', 'AIRLINE', 'BRAND', 'REGIONAL_OP', 'wmUrls'],
  fn('adbHHMM') + fn('inferOperator') + fn('nearestDayTs') + APP_CLAIM + fn('adbToCard') + '; return adbToCard;')({}, {}, {}, {}, () => null);

// A row as the worker's authority feeds send it (authorityFlight): the other
// end as {iata, name}, the home side with its gate
function feedRow(o) {
  const at = o.at || '2026-10-12 13:45';
  const t = { local: at + ':00-07:00', utc: at + ':00-07:00' };
  const air = { iata: o.code, icao: null, name: o.alName || o.code };
  const home = { airport: { iata: o.home || 'SEA' }, scheduledTime: t, airline: air };
  if (o.gate) home.gate = o.gate;
  if (o.belt) home.baggageBelt = o.belt;
  const other = { airport: { iata: o.to || null, icao: null, name: o.toName || null }, scheduledTime: t, airline: air };
  const f = { number: o.number, status: o.status || 'scheduled', codeshareStatus: 'IsOperator', airline: air };
  if (o.aircraft || o.reg) f.aircraft = { model: o.aircraft || '', reg: o.reg || '' };
  if (o.csKey) f._csKey = o.csKey;
  if (o.dir === 'arr') { f.arrival = home; f.departure = other; } else { f.departure = home; f.arrival = other; }
  return f;
}

// ── 1. THE HANGING DOT ─────────────────────────────────────────────────────

test('no part of a card that is empty leaves its separator behind', () => {
  const ctx = page();
  // v24267 — the code stands after the place, the flight number after its airline, the stops on
  // a line of their own: a '|' only between a name and a code that are both there
  const place = (f) => strip(ctx.placeHtml({ c: f.name || ctx.CITY[f.cityIata] || '' }, ctx.placeCodes(f))).replace(/&nbsp;/g, ' ');
  assert.equal(place({ cityIata: 'YYC' }), 'Calgary | YYC');
  assert.equal(place({ cityIata: '', name: 'Whitehorse' }), 'Whitehorse', 'no code: nothing after the name');
  assert.equal(place({ cityIata: 'QQQ', name: 'QQQ' }), 'QQQ', 'a place with no other name than its code says it once');
  assert.equal(strip(ctx.viaHtml({ via: ['YXY'] })), 'via Whitehorse');
  for (const via of [[], null, undefined]) assert.equal(ctx.viaHtml({ via }), '', 'no stops: no line');
  for (const f of [{ cityIata: '', flight: '4N527' }, { cityIata: 'YXY', flight: '' }, { cityIata: '', flight: '' }]) {
    for (const p of [place(Object.assign({ name: 'Whitehorse' }, f)), ctx.flightNo(f), strip(ctx.viaHtml(f))]) assert.doesNotMatch(p, /^\s*[·|]|[·|]\s*$|[·|]\s*[·|]/, JSON.stringify(f) + ' → ' + JSON.stringify(p));
  }
  // the temperature stands alone at the end of the line of the place, and only beside a code
  assert.equal(ctx.wxHtml(''), '');
  ctx.WX.YXY = { t: 3.4 };
  assert.equal(strip(ctx.wxHtml('YXY')), '3°C');
  assert.match(APP, /\.fcard \.wx:empty\{display:none;\}/);
  assert.match(fn('wxPaint'), /el\.innerHTML='<bdi>'\+esc\(t\)\+'<\/bdi>';/, 'and the same when it comes later');
  const rh = fn('rowHtml');
  assert.match(rh, /'<div class="pc"><div class="city">'\+placeHtml\(cardPlace\(f\),placeCodes\(f\)\)\+'<\/div>'\+wxHtml\(wxCodeOf\(f\)\)\+'<\/div>'/);
  assert.doesNotMatch(APP, /'<\/b> · <span class="fno">'/);
});

test('a far end the feed names without its code gets the code from the boards\' table', () => {
  const ctx = page();
  // Victoria's page: 'Whitehorse', no code (the worker's city table for
  // Victoria has no Whitehorse); the boards' table has YXY
  assert.match(SHARED, /YXY:'WHITEHORSE'/);
  assert.equal(ctx.cityCodeOf('Whitehorse'), 'YXY');
  assert.equal(ctx.cityCodeOf('WHITEHORSE'), 'YXY');
  assert.equal(ctx.cityCodeOf('Whitehorse International Airport'), 'YXY');
  assert.equal(ctx.cityCodeOf('Prince George'), 'YXS');
  // accents folded both ways, as the boards fold them
  assert.equal(ctx.cityCodeOf('Iles de la Madeleine'), 'YGR');
  assert.equal(ctx.cityCodeOf('Îles-de-la-Madeleine'), 'YGR');
  // a name two airports share names neither: no code beats a wrong one
  for (const n of ['Toronto', 'Montréal', 'London', 'Sydney', 'Chicago', 'New York', '', 'Zz']) {
    assert.equal(ctx.cityCodeOf(n), '', n);
  }
  // the whole way: the feed's row → the card → the fill → the line
  const raw = feedRow({ number: '4N527', code: '4N', alName: 'Air North', home: 'YYJ', gate: '3', to: null, toName: 'Whitehorse', at: '2026-10-12 11:05' });
  const c = card(raw, 'dep');
  assert.equal(c.cityIata, '', 'the feed carries no code');
  assert.equal(c.cityName, 'Whitehorse');
  const fill = new Function('cityCodeOf', 'all', line(/^\s*for\(const f of all\)\{ if\(!f\.cityIata&&f\.cityName\) f\.cityIata=cityCodeOf\(f\.cityName\); \}/m));
  fill(ctx.cityCodeOf, [c]);
  assert.equal(c.cityIata, 'YXY');
  assert.equal(ctx.placeCodes(c).join(), 'YXY');
  assert.equal(ctx.flightNo(c), '527');
  // fetchDir fills it before the list is made
  const fd = fn('fetchDir');
  assert.ok(fd.indexOf('f.cityIata=cityCodeOf(f.cityName)') > 0 && fd.indexOf('f.cityIata=cityCodeOf(f.cityName)') < fd.indexOf('return cardList('));
});

// v24067 — this build renames places in the boards' table (FIDS_SHARED_CITY,
// as in CITY) and names others. The app finds a flight's code by those
// names, so it reads each changed entry as v24066 had it
// (FIDS_SHARED_CITY_V24066): every name of either build reads the code it
// read in v24066's app, whose table is tests/fixtures/city-tables-v24066.json
// (verbatim from main at fd928aac).
test('a name with no code reads on the app as it did in v24066, every name of either build', () => {
  const V66 = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'city-tables-v24066.json'), 'utf8')).FIDS_SHARED_CITY;
  const now = page(), then = page(V66);
  const key = (n) => String(n || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+(international\s+|regional\s+)?airport$/, '').replace(/[^a-z]/g, '');
  // each entry this build changed is there, as the letters of v24066's name
  const was = now.FIDS_SHARED_CITY_V24066, v66 = Object.fromEntries(V66), sh = now.FIDS_SHARED_CITY;
  for (const c of new Set(Object.keys(sh).concat(Object.keys(v66)))) {
    if (key(sh[c]) === key(v66[c])) assert.ok(!(c in was) || was[c] === key(v66[c]), c);
    else assert.equal(was[c], key(v66[c]), 'FIDS_SHARED_CITY_V24066.' + c);
  }
  const strip = (x) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const names = new Set(['Eagle', 'Beaver', 'Leon', 'León', 'West Palm Beach', 'Savoy', 'Champaign', 'Turin', 'Chisasibi', 'Kuujjuarapik', 'Fort Worth', 'Tacoma']);
  for (const X of [now, then]) { for (const c in X.FIDS_SHARED_CITY) names.add(X.FIDS_SHARED_CITY[c]); for (const c in X.CITY) names.add(X.CITY[c]); }
  const bad = [];
  let n = 0;
  for (const nm of names) for (const x of [nm, strip(nm), nm.toUpperCase(), nm.toLowerCase(), nm + ' Airport']) {
    n++;
    if (now.cityCodeOf(x) !== then.cityCodeOf(x)) bad.push(`'${x}': ${then.cityCodeOf(x) || '-'} -> ${now.cityCodeOf(x) || '-'}`);
  }
  assert.ok(n > 20000, n + ' names');
  assert.deepEqual(bad, []);
  // the review's cases: West Palm Beach is PBI (its new code DJT is the same
  // airport, and was no name of v24066's), the old names keep their codes,
  // and a new name is no code yet
  for (const [x, code] of [['West Palm Beach', 'PBI'], ['Savoy', 'CMI'], ['Sarasota', 'SRQ'], ['Beaver', ''], ['Champaign', ''], ['Turin', ''], ['Kuujjuarapik', '']]) {
    assert.equal(now.cityCodeOf(x), code, x);
  }
});

// ── 2. CODESHARES ──────────────────────────────────────────────────────────

const cardList = new Function(APP_TRAIL + fn('_cityKey') + fn('_fltNum') + fn('sameFlight') + fn('_appCsLearn') + fn('oneRowPerFlight') + fn('rowPlace') + fn('dedupeRows') + fn('collapseRevisions') + fn('adbFmt') + fn('localDateKey') + fn('cardList') + '; return cardList;')();
const NOW = Date.parse('2026-10-12T11:05:00-07:00');
// (these rows are about the codeshare pass, some days ahead of NOW: the list
// is let reach them. How far ahead it reaches on the phone is the boards'
// lookahead, held in tests/phone-same-as-boards.)
const WIDE = { la: 24 * 365 };
const list = (rows, dir) => cardList(rows.map((r) => card(r, dir || 'dep')).filter(Boolean), dir || 'dep', NOW, WIDE);
const flights = (out) => out.map((f) => f.schedTime + ' ' + f.flight);

// Sea-Tac's departures to Amsterdam on 2026-10-12, as the worker served them
const SEA_AMS = [
  ['AF3584', 'AF', 'Air France', '17:45', 'A4'], ['AF5597', 'AF', 'Air France', '13:45', 'A8'],
  ['DL142', 'DL', 'Delta Air Lines', '13:45', 'A8'], ['DL144', 'DL', 'Delta Air Lines', '17:45', 'A4'],
  ['KL6032', 'KL', 'KLM', '13:45', 'A8'], ['KL6053', 'KL', 'KLM', '17:45', 'A4'],
  ['SV4469', 'SV', 'Saudi Arabian', '13:45', 'A8'], ['SV4471', 'SV', 'Saudi Arabian', '17:45', 'A4'],
  ['VS3936', 'VS', 'Virgin Atlantic Airways', '13:45', 'A8'], ['VS4060', 'VS', 'Virgin Atlantic Airways', '17:45', 'A4']
].map(([number, code, alName, t, gate]) => feedRow({ number, code, alName, gate, to: 'AMS', toName: 'Amsterdam', at: '2026-10-12 ' + t }));
const SEA_ANC = [
  ['AS1333', '11:43', 'N3'], ['AS1381', '12:59', 'N19'], ['AS67', '15:47', 'C3']
].map(([number, t, gate]) => feedRow({ number, code: 'AS', alName: 'Alaska', gate, to: 'ANC', toName: 'Anchorage', at: '2026-10-12 ' + t }));

test('a codeshare is one row, the operator\'s, as at Sea-Tac', () => {
  const out = list([...SEA_AMS, ...SEA_ANC]);
  assert.deepEqual(flights(out), ['11:43 AS1333', '12:59 AS1381', '13:45 DL142', '15:47 AS67', '17:45 DL144']);
  const ams = out.find((f) => f.flight === 'DL142');
  assert.equal(ams.gate, 'A8');
  assert.equal(ams.airline, 'DL');
  // the sellers' numbers stay on the row for the search
  assert.deepEqual(ams.codeshares.slice().sort(), ['AF5597', 'KL6032', 'SV4469', 'VS3936']);
  const match = new Function('cityOf', 'dispIata', 'airlineName', fn('matches') + '; return matches;')(
    () => 'Amsterdam', (c) => c, () => 'Delta');
  assert.ok(match(ams, 'af5597'), 'an Air France ticket finds its flight');
  assert.ok(match(ams, 'dl142'));
  assert.ok(!match(out.find((f) => f.flight === 'AS67'), 'af5597'));
  // the order of the feed does not choose the row
  assert.deepEqual(flights(list([...SEA_AMS].reverse())), ['13:45 DL142', '17:45 DL144']);
  // with no mainline number in the group, the carrier that flies most here
  const regional = [
    feedRow({ number: 'AS2489', code: 'AS', gate: 'C9', to: 'YYJ', toName: 'Victoria', at: '2026-10-12 13:22' }),
    feedRow({ number: 'AA7413', code: 'AA', gate: 'C9', to: 'YYJ', toName: 'Victoria', at: '2026-10-12 13:22' })
  ];
  assert.deepEqual(flights(list([...regional, ...SEA_ANC])), ['11:43 AS1333', '12:59 AS1381', '13:22 AS2489', '15:47 AS67']);
});

test('the same minute and the same city are not enough: different flights stay apart', () => {
  const base = { code: 'AC', to: 'YVR', toName: 'Vancouver', home: 'YYJ', at: '2026-10-12 15:05' };
  const two = (a, b) => assert.equal(list([feedRow(Object.assign({}, base, a)), feedRow(Object.assign({}, base, b))]).length, 2, JSON.stringify([a, b]));
  const one = (a, b) => assert.equal(list([feedRow(Object.assign({}, base, a)), feedRow(Object.assign({}, base, b))]).length, 1, JSON.stringify([a, b]));
  // the merge itself, for contrast: one gate, one minute, one city
  one({ number: 'AC8158', gate: '9' }, { number: 'UA8158', code: 'UA', gate: '9' });
  // two gates: two aircraft
  two({ number: 'AC8158', gate: '9' }, { number: 'WS3326', code: 'WS', gate: '10' });
  // no gate on either (or on one): nothing ties them together
  two({ number: 'AC8158' }, { number: 'WS3326', code: 'WS' });
  two({ number: 'AC8158', gate: '9' }, { number: 'WS3326', code: 'WS' });
  // a different operator, aircraft type or registration on the two rows
  two({ number: 'AC8158', gate: '9' }, { number: 'WS3326', code: 'WS', gate: '9' });   // Jazz / WestJet Encore
  two({ number: 'XY1234', code: 'XY', gate: '9', aircraft: 'Dash 8-400' }, { number: 'ZQ2345', code: 'ZQ', gate: '9', aircraft: 'Boeing 737-800' });
  two({ number: 'XY1234', code: 'XY', gate: '9', reg: 'C-GKQJ' }, { number: 'ZQ2345', code: 'ZQ', gate: '9', reg: 'C-FJZS' });
  // two mainline numbers of two carriers: each is someone's own aircraft
  two({ number: 'DL142', code: 'DL', gate: 'A8' }, { number: 'AS142', code: 'AS', gate: 'A8' });
  // another day, another minute or another city: never compared
  two({ number: 'AC8158', gate: '9' }, { number: 'UA8158', code: 'UA', gate: '9', at: '2026-10-13 15:05' });
  two({ number: 'AC8158', gate: '9' }, { number: 'UA8158', code: 'UA', gate: '9', at: '2026-10-12 15:06' });
  two({ number: 'AC8158', gate: '9' }, { number: 'UA8158', code: 'UA', gate: '9', to: 'YYC', toName: 'Calgary' });
  // the rule in words, on the function that applies it
  const sf = fn('sameFlight');
  assert.match(sf, /\['gate','terminal','belt','operatedBy','aircraft','reg'\]/);
  assert.match(sf, /_fltNum\(a\)<1000&&_fltNum\(b\)<1000/);
});

test('one carrier\'s two rows, or two rows whose state or time differ, are two flights (Moncton PB924 / PB9241)', () => {
  const pb = (number, status) => feedRow({ dir: 'arr', number, code: 'PB', alName: 'PAL Airlines', gate: '2', home: 'YQM', to: 'YDF', toName: 'Deer Lake', at: '2026-10-12 18:15', status });
  // PB924 has landed; PB9241 is still delayed: both stay on the list
  const out = list([pb('PB924', 'Arrived'), pb('PB9241', 'Delayed')], 'arr');
  assert.deepEqual(out.map((f) => f.flight).sort(), ['PB924', 'PB9241']);
  // two carriers, same gate and minute, but one Delayed and one on time: apart
  const two = list([
    feedRow({ number: 'XY1234', code: 'XY', gate: '9', to: 'YVR', toName: 'Vancouver', home: 'YYJ', at: '2026-10-12 15:05', status: 'Delayed' }),
    feedRow({ number: 'ZQ2345', code: 'ZQ', gate: '9', to: 'YVR', toName: 'Vancouver', home: 'YYJ', at: '2026-10-12 15:05' })
  ]);
  assert.equal(two.length, 2);
  const sf = fn('sameFlight');
  assert.match(sf, /v\(a\.airline\)===v\(b\.airline\)\)return false/);
  assert.match(sf, /v\(a\.state\)!==v\(b\.state\)/);
});

test('v24071 — Sea-Tac\'s own record ties a flight\'s sellers before any gate is given, and keeps two flights apart', () => {
  // tomorrow's 1:45 PM to Amsterdam: no gate yet, one record (as the worker serves it, _csKey)
  const ams = [['AF5597', 'AF'], ['DL142', 'DL'], ['KL6032', 'KL'], ['SV4469', 'SV'], ['VS3936', 'VS']].map(([number, code]) =>
    feedRow({ number, code, to: 'AMS', toName: 'Amsterdam', at: '2026-10-13 13:45', csKey: 'SEA:1900077479' }));
  const out = list(ams);
  assert.deepEqual(flights(out), ['13:45 DL142']);
  assert.deepEqual(out[0].codeshares.slice().sort(), ['AF5597', 'KL6032', 'SV4469', 'VS3936']);
  // two records at one gate, minute and city, nothing else apart: two flights
  const msp = [feedRow({ number: 'AS555', code: 'AS', gate: 'D2', to: 'MSP', toName: 'Minneapolis', at: '2026-10-13 08:25', csKey: 'SEA:1' }),
    feedRow({ number: 'DL5360', code: 'DL', gate: 'D2', to: 'MSP', toName: 'Minneapolis', at: '2026-10-13 08:25', csKey: 'SEA:2' })];
  assert.equal(list(msp).length, 2);
  // one record, but the state differs: still apart
  assert.equal(list([ams[0], feedRow({ number: 'DL142', code: 'DL', to: 'AMS', toName: 'Amsterdam', at: '2026-10-13 13:45', csKey: 'SEA:1900077479', status: 'Cancelled' })]).length, 2);
  // a feed with no records: the gate rule, unchanged
  assert.equal(list(ams.map((f) => Object.assign({}, f, { _csKey: undefined }))).length, 5);
});

test('v24071 — one record with no mainline number folds only onto the carrier the records show operating', () => {
  const row = (number, code, at, to, toName, csKey) => feedRow({ number, code, to, toName, at, csKey });
  // Delta operates records others sell (DL142 to Amsterdam, a mainline number)
  const ams = [['DL142', 'DL'], ['AF5597', 'AF'], ['KL6032', 'KL']].map(([n, c]) => row(n, c, '2026-10-12 13:45', 'AMS', 'Amsterdam', 'SEA:1'));
  // the 9:43 PM to Anchorage: Delta's DL2367, over 1000, with its sellers
  const anc = [['AF6814', 'AF'], ['DL2367', 'DL'], ['KL5382', 'KL'], ['WS8069', 'WS']].map(([n, c]) => row(n, c, '2026-10-12 21:43', 'ANC', 'Anchorage', 'SEA:2'));
  const out = list([...ams, ...anc]);
  assert.deepEqual(flights(out), ['13:45 DL142', '21:43 DL2367']);
  assert.deepEqual(out[1].codeshares.slice().sort(), ['AF6814', 'KL5382', 'WS8069']);
  // Delta's own row absent (the 8:15 PM to Phoenix: Air France and WestJet
  // only): no row is the operator's, and both stay, as on the boards
  const phx = [['AF3692', 'AF'], ['WS7631', 'WS']].map(([n, c]) => row(n, c, '2026-10-12 20:15', 'PHX', 'Phoenix', 'SEA:3'));
  assert.deepEqual(flights(list([...ams, ...phx])).sort(), ['13:45 DL142', '20:15 AF3692', '20:15 WS7631']);
  // nothing in the records says who operates: the group stays whole
  assert.equal(list(anc).length, 4);
});

test('v24071 — a flight number is the digits after the carrier\'s code: JetBlue\'s B6073 and Delta\'s DL208 at one belt are two flights', () => {
  const num = new Function(fn('_fltNum') + '; return _fltNum;')();
  for (const [f, want] of [['B6073', 73], ['F93406', 3406], ['DL208', 208], ['AC2040Z', 2040], ['9E5012', 5012], ['1234', 1234], ['', 1e9]]) {
    assert.equal(num({ flight: f }), want, f);
  }
  // Edinburgh, 2026-10-20 09:20 from New York JFK, belt 8
  const edi = (number, code) => feedRow({ dir: 'arr', number, code, belt: '8', home: 'EDI', to: 'JFK', toName: 'New York', at: '2026-10-20 09:20' });
  assert.deepEqual(list([edi('DL208', 'DL'), edi('B6073', 'B6')], 'arr').map((f) => f.flight).sort(), ['B6073', 'DL208']);
});

test('arrivals: one belt and one minute from one city is one flight, two belts are two', () => {
  const arr = (number, code, belt, gate) => feedRow({ dir: 'arr', number, code, belt, gate, to: 'AMS', toName: 'Amsterdam', at: '2026-10-12 11:52' });
  const one = list([arr('DL143', 'DL', '22', 'A4'), arr('AF8992', 'AF', '22', 'A4'), arr('KL6033', 'KL', '22', '')], 'arr');
  assert.deepEqual(flights(one), ['11:52 DL143']);
  assert.deepEqual(one[0].codeshares.slice().sort(), ['AF8992', 'KL6033']);
  assert.equal(list([arr('XY1234', 'XY', '22', ''), arr('ZQ2345', 'ZQ', '23', '')], 'arr').length, 2);
  assert.equal(list([arr('XY1234', 'XY', '', ''), arr('ZQ2345', 'ZQ', '', '')], 'arr').length, 2);
});

test('the list keeps its other rules: the cutoff, one row per flight per day, in time order', () => {
  const cl = fn('cardList');
  // (BD 6: the cutoff, the order and the duplicates are the boards' own:
  // tests/phone-same-as-boards)
  assert.match(cl, /oneRowPerFlight\(dedupeRows\(all\.filter\(/);
  assert.match(cl, /\.sort\(\(a,b\)=>a\._ts-b\._ts\),dir\),all\)/);
  // a row with no far end at all, neither a code nor a name, is on no board
  // (mapADB returns null for it), so it is on no phone list either
  const out = list([feedRow({ number: 'XY1', code: 'XY', gate: '1', to: null, toName: null }), feedRow({ number: 'ZQ2', code: 'ZQ', gate: '1', to: null, toName: null })]);
  assert.equal(out.length, 0);
  const CORE_MAPADB_DROP = fs.readFileSync(path.join(ROOT, 'fids-current/js/fids-core.js'), 'utf8');
  assert.match(CORE_MAPADB_DROP, /if \(!locIata && \(!cityName \|\| \/\^unknown\$\/i\.test\(String\(cityName\)\.trim\(\)\)\)\) return null;/);
});
