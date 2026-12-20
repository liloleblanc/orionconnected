// Writes the table of fids-current/js/studio-examples.js: the example flights of
// the Studio, airport by airport, out of what the repository knows.
//   node scripts/studio-examples/build.mjs
//
// WHERE THE FLIGHTS COME FROM. The recordings of the airports' own flight lists
// (recordings.mjs). A recorded departure from Orlando to Toronto is also an
// arrival at Toronto, so an airport is known by its own recordings and by those
// of the others. An airport where at least five departures come out of that gets
// a list of its own; the general set stands in at the rest. One foreign list
// alone does not say who flies most from a place (Zurich's knows little of
// Athens but its own airline), so there the general set stands in too.
// WHICH ONES. Each airline has its share of the rows, the one with the most
// flights the most rows, and other places before a second flight to the same.
// THE GATES are the recorded ones. Where the recording has none, a gate of the
// same airline there, then one of the airport's other recorded gates, then one
// of its gate map (fids-current/data/gates). An airport whose gates nobody here
// knows has plain low numbers, as the general set has.
// THE AIRCRAFT of a departure is the recorded type, or one the airline flies on
// that distance and the boards have a picture of (fids-current/aircraft).
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import vm from 'node:vm';
import { recordings } from './recordings.mjs';

const ROOT = new URL('../../', import.meta.url);
const OUT = new URL('fids-current/js/studio-examples.js', ROOT);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8');
const page = {}; page.window = page;
vm.createContext(page);
for (const f of ['fids-current/js/shared-names.js', 'fids-current/js/airport-coords.js']) vm.runInContext(read(f), page);
const CITY = page.FIDS_SHARED_CITY, AIRLINE = page.FIDS_SHARED_AIRLINE, OFF = page.FIDS_SHARED_OFF_BOARD, COORDS = page.AIRPORT_COORDS;
const CORE = read('fids-current/js/fids-core.js');
const AIRPORTS = [...CORE.slice(CORE.indexOf('\nconst AP = {'), CORE.indexOf('\n};', CORE.indexOf('\nconst AP = {'))).matchAll(/^\s*([A-Z0-9]{3}):\{.*?tz:'([^']+)'/gm)].map((m) => ({ iata: m[1], tz: m[2] }));

const COUNTRY = (() => { const g = new Function(CORE.slice(CORE.indexOf('const _IATA_CC_GROUPS = {'), CORE.indexOf('const _IATA_CC = (function')) + ';return _IATA_CC_GROUPS;')(), m = {}; for (const cc of Object.keys(g)) for (const c of g[cc].split(' ')) m[c] = cc; return m; })();

const DEPARTURES = 13, ARRIVALS = 10;
// Moncton is put in order by hand, out of the same recordings. The two sun
// routes of Air Transat are those of tests/gate-arrival-from-destination.test.js
// (Punta Cana TS626, Cancún TS682), at the gate the first example list had them.
const BY_HAND = {
  YQM: [
    ['AC7995 YUL 4 E75', 'PD2294 YTZ 3 DH4', 'PB923 YYY 2 DH3', 'WS813 YYC 1 7M8', 'AC647 YYZ 4 320', 'PD2370 YOW 3 DH4', 'PB924 YDF 2 DH3', 'AC7753 YOW 4 DH4', 'TS626 PUJ 3 321', 'AC659 YUL 4 320', 'PD2382 YHU 3 DH4', 'AC649 YYZ 4 320', 'AC1987 YYZ 4 319'],
    ['AC7992 YUL 2', 'PB923 YDF 2', 'AC644 YYZ 2', 'PD2293 YTZ 2', 'AC656 YUL 2', 'PD2371 YOW 2', 'WS812 YYC 2', 'TS683 CUN 2', 'AC648 YYZ 2', 'PD2381 YHU 2']
  ]
};
export const HAND_EVIDENCE = { YQM: [['TS', 'PUJ', 'tests/gate-arrival-from-destination.test.js'], ['TS', 'CUN', 'tests/gate-arrival-from-destination.test.js']] };

// ── the aircraft ───────────────────────────────────────────────────────────
const SMALL = 'DH1 DH2 DH3 DH4 AT7 ATR BEH BEE CR2 CR5 CR7 CR9 E70 E75 E7W ER4 RJ1 195 290 295 E90 E95'.split(' '), LARGE = '332 333 339 359 763 764 772 773 777 77W 77L 788 789 78J 388'.split(' ');
const pictures = (al) => { const d = new URL('fids-current/aircraft/' + al + '/', ROOT); return existsSync(d) ? readdirSync(d).map((f) => (/^([0-9A-Z]{3})\.png$/.exec(f) || [])[1]).filter(Boolean) : []; };
const boards = Object.fromEntries([...CORE.slice(CORE.indexOf('const RFG_AIRCRAFT_BY_AL'), CORE.indexOf('const RFG_AIRCRAFT_DEFAULT')).matchAll(/^\s*'(\w\w)': \[([^\]]+)\]/gm)].map((m) => [m[1], m[2].match(/\w+/g)]));
const km = (a, b) => { const r = Math.PI / 180, p = COORDS[a], q = COORDS[b]; if (!p || !q) return 1500; const x = Math.sin((q[0] - p[0]) * r / 2) ** 2 + Math.cos(p[0] * r) * Math.cos(q[0] * r) * Math.sin((q[1] - p[1]) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)); };
// what the airlines with no picture of their own here fly, near and far: the
// gate names the type and shows the airline's usual picture of none
const FLEET = { BA: '320 789', LH: '320 333', EI: '320 333', EK: '77W 77W', QR: '788 77W', IB: '320 333', TK: '321 77W', FI: '7M8 763', NH: '738 789', JL: '738 789', SQ: '359 359', CX: '321 359', TG: '320 77W', SK: '320 333', OS: '320 789', TP: '320 339', LX: '221 333', LO: '738 788', EY: '320 789', LY: '738 789', KE: '738 77W', MU: '320 77W', AI: '320 788', MH: '738 333', NZ: '320 789', QF: '738 789', VA: '738 738', JQ: '320 788', AV: '320 788', AM: '738 789', BW: '7M8 7M8', A3: '320 320', LS: '738 321', LA: '320 789', BR: '321 77W', '9M': 'DH3 DH3', AZ: '320 332', FR: '738 738', U2: '320 320' };
// Air Canada's numbers say who flies them (_AC_OP_BANDS of fids-core.js)
const acFleet = (n, d) => (n >= 1600 && n <= 2099 ? ['319', '321', '320'] : n >= 7600 && n <= 7799 ? ['DH4'] : n >= 7800 && n <= 8999 ? (d < 900 ? ['DH4', 'E75'] : ['E75', 'CR9']) : d > 5200 ? ['789', '77W', '333'] : d > 2500 ? ['7M8', '223', '321'] : ['223', '320']);
function aircraft(al, no, home, far, recorded) {
  const have = pictures(al), d = km(home, far), n = Number(no.slice(2));
  if (recorded && have.includes(recorded)) return recorded;
  if (!have.length) return FLEET[al] ? FLEET[al].split(' ')[d > 4500 ? 1 : 0] : '';
  let pool = al === 'AC' ? acFleet(n, d) : (boards[al] || have).filter((t) => have.includes(t));
  if (al !== 'AC') {
    const fits = pool.filter((t) => (d > 5500 ? LARGE.includes(t) : d < 900 ? !LARGE.includes(t) : !LARGE.includes(t) && !/^(DH|AT|BE)/.test(t)));
    if (fits.length) pool = fits;
  }
  pool = pool.filter((t) => have.includes(t));
  return pool.length ? pool[n % pool.length] : '';
}

// ── what is known of an airport ────────────────────────────────────────────
const ROWS = recordings().filter((r) => AIRLINE[r.no.slice(0, 2)] && !OFF.includes(r.no.slice(0, 2)) && CITY[r.far] && CITY[r.home] && COORDS[r.far]);
const at = {};
const note = (home, dir, r, own) => {
  const list = ((at[home] = at[home] || { dep: {}, arr: {} })[dir]), far = own ? r.far : r.home, key = r.no + ' ' + far;
  const f = list[key] = list[key] || { no: r.no, al: r.no.slice(0, 2), far, gates: {}, belts: {}, type: '', time: '', n: 0, from: new Set() };
  f.n++; f.from.add(r.home);
  if (own && r.gate) f.gates[r.gate] = (f.gates[r.gate] || 0) + 1;
  if (own && r.belt) f.belts[r.belt] = (f.belts[r.belt] || 0) + 1;
  if (r.type) f.type = r.type;
  if (own && r.at) f.time = r.at;
};
for (const r of ROWS) if (CITY[r.home] !== CITY[r.far]) { note(r.home, r.dir, r, true); note(r.far, r.dir === 'dep' ? 'arr' : 'dep', r, false); }
const first = (o) => Object.keys(o).sort((a, b) => o[b] - o[a] || (a < b ? -1 : 1))[0] || '';
// the airline with the most flights at an airport
const lead = (k) => { const n = {}; for (const d of ['dep', 'arr']) for (const f of Object.values(k[d])) n[f.al] = (n[f.al] || 0) + 1; return first(n); };
const share = (list, size, al) => {
  const by = {};
  for (const f of list) (by[f.al] = by[f.al] || []).push(f);
  const als = Object.keys(by).sort((a, b) => (b === al) - (a === al) || by[b].length - by[a].length || (a < b ? -1 : 1));
  const q = {};
  als.slice(0, Math.min(als.length, Math.ceil(size / 2))).forEach((a) => { q[a] = 1; });
  let left = Math.min(size, list.length) - Object.keys(q).length;
  while (left > 0) { const a = als.filter((x) => (q[x] || 0) < by[x].length).sort((x, y) => by[y].length / ((q[y] || 0) + 1) - by[x].length / ((q[x] || 0) + 1))[0]; if (!a) break; q[a] = (q[a] || 0) + 1; left--; }
  // the first airline has more rows than any other, when it has the flights
  for (let i = 1; i < als.length; i++) while (q[als[i]] >= q[als[0]] && q[als[0]] < by[als[0]].length) { q[als[i]]--; q[als[0]]++; }
  const out = [];
  for (const a of als) {
    const used = {};
    const order = by[a].slice().sort((x, y) => (first(y.gates) ? 1 : 0) - (first(x.gates) ? 1 : 0) || y.n - x.n || (x.no < y.no ? -1 : 1));
    for (let i = 0; i < (q[a] || 0); i++) { const f = order.filter((x) => !out.includes(x)).sort((x, y) => (used[x.far] || 0) - (used[y.far] || 0))[0]; used[f.far] = (used[f.far] || 0) + 1; out.push(f); }
  }
  return out;
};
// the way back of a flight, where only one of the two was recorded
const back = (f) => ({ ...f, n: 0, no: f.al + (Number(f.no.slice(2)) % 2 ? Number(f.no.slice(2)) + 1 : Number(f.no.slice(2)) - 1 || 1), gates: {}, belts: {}, type: f.type, time: '' });

// the day from ten in the morning on, no gate twice within the hour and not one
// airline after the other where it can be helped
const SLOTS = [-15, 10, 25, 40, 60, 75, 95, 120, 150, 185, 230, 290, 360, 450];
// (`fixed` stands at the place `at`: see table)
function inOrder(list, at, fixed) {
  const late = (f) => { const m = /(\d\d):(\d\d)/.exec(f.time); return m ? (m[1] * 60 + +m[2] - 600 + 1440) % 1440 : 2000; };
  const left = list.slice().sort((a, b) => late(a) - late(b) || (a.no < b.no ? -1 : 1)), out = [], last = {};
  while (left.length) {
    const t = SLOTS[out.length] || 600, prev = out[out.length - 1];
    const bad = (f) => (fixed && (out.length === at) !== (f === fixed) && left.length > 1 && out.length <= at ? 9 : 0) + (f.gate && last[f.gate] !== undefined && t - last[f.gate] < 50 ? 2 : 0) + (prev && prev.al === f.al ? 1 : 0);
    const f = left.reduce((best, x) => (bad(x) < bad(best) ? x : best), left[0]);
    left.splice(left.indexOf(f), 1); out.push(f); last[f.gate] = t;
  }
  return out;
}
const numeric = (a, b) => a.localeCompare(b, 'en', { numeric: true });
function gatesOf(iata) {
  const own = new Set();
  for (const d of ['dep', 'arr']) for (const f of Object.values((at[iata] || { [d]: {} })[d])) Object.keys(f.gates).forEach((g) => own.add(g));
  const file = new URL('fids-current/data/gates/' + iata + '.json', ROOT);
  const map = existsSync(file) ? Object.keys(JSON.parse(readFileSync(file, 'utf8')).gates || {}).filter((g) => /^[A-Z]?[0-9]{1,3}$/.test(g)).sort(numeric) : [];
  return { own: [...own].sort(numeric), map };
}
function table(iata) {
  const k = at[iata];
  if (!k) return null;
  const al = lead(k), seen = new Set(['dep', 'arr'].flatMap((d) => Object.values(k[d])).filter((f) => f.al === al).flatMap((f) => [...f.from]));
  if (!seen.has(iata) && seen.size < 2 && COUNTRY[[...seen][0]] !== COUNTRY[iata]) return null;
  const dep = Object.values(k.dep), arr = Object.values(k.arr), pair = (f) => f.al + f.far;
  const missing = (from, to) => from.filter((f) => !to.some((x) => pair(x) === pair(f))).map(back);
  if (dep.length < DEPARTURES) dep.push(...missing(arr, dep).slice(0, DEPARTURES - dep.length));
  if (arr.length < ARRIVALS) arr.push(...missing(dep, arr).slice(0, ARRIVALS - arr.length));
  if (dep.length < 5 || arr.length < 3) return null;
  const g = gatesOf(iata), pick = (list, i) => list[Math.floor((i * 0.618034 % 1) * list.length)];
  const byAirline = {};
  for (const d of ['dep', 'arr']) for (const f of Object.values(k[d])) Object.keys(f.gates).forEach((x) => (byAirline[f.al] = byAirline[f.al] || new Set()).add(x));
  const chosen = share(dep, DEPARTURES, al);
  chosen.forEach((f, i) => { const mine = byAirline[f.al] ? [...byAirline[f.al]].sort(numeric) : []; f.gate = first(f.gates) || pick(mine, i) || (g.own.length > 3 ? pick(g.own, i) : '') || pick(g.map, i) || pick(g.own, i) || String(i % 4 + 1); });
  const type = (f) => aircraft(f.al, f.no, iata, f.far, f.type);
  const busy = {};
  for (const f of dep) busy[f.al + f.far] = (busy[f.al + f.far] || 0) + 1;
  // the fifth departure is the flight of the example gate, the next one still
  // waiting at ten past ten: of the airline with the most flights there, to the
  // place it flies to most. The third arrival is the aircraft that comes in for
  // it, at twenty past ten: of the same airline, from the same place where one is
  const leaves = chosen.filter((f) => f.al === al).sort((a, b) => (type(b) ? 1 : 0) - (type(a) ? 1 : 0) || busy[b.al + b.far] - busy[a.al + a.far])[0];
  const came = share(arr, ARRIVALS, al).map((f) => { f.gate = ''; return f; });
  const same = arr.filter((f) => f.al === al && f.far === leaves.far)[0];
  if (same && !came.some((f) => f.al === al && f.far === leaves.far)) came[came.findLastIndex((f) => f.al === al)] = same;
  const brings = came.filter((f) => f.al === al).sort((a, b) => (b.far === leaves.far) - (a.far === leaves.far))[0];
  const belts = [...new Set(Object.values(k.arr).flatMap((f) => Object.keys(f.belts)))].sort(numeric);
  const landed = inOrder(came, 2, brings);
  landed.forEach((f, i) => { f.belt = first(f.belts) || belts[i % belts.length] || String(i % 3 + 1); });
  return [inOrder(chosen, 4, leaves).map((f) => [f.no, f.far, f.gate, type(f)].join(' ').trim()), landed.map((f) => [f.no, f.far, f.belt].join(' '))];
}

// ── the general set: airlines flying to their own home ─────────────────────
const GENERAL = {
  CA: [['AC8501 YUL 2 E75', 'WS3401 YYC 3 DH4', 'PD451 YTZ 1 DH4', 'AC7621 YOW 4 DH4', 'AC8785 YYZ 2 CR9', 'WS571 YYZ 3 7M8', 'AC313 YVR 4 223', 'PD2287 YOW 1 DH4', 'AC8507 YUL 2 E75', 'WS243 YEG 3 7M8', 'AC8793 YYZ 4 CR9'],
    ['AC8500 YUL 1', 'WS3400 YYC 2', 'PD450 YTZ 1', 'AC8784 YYZ 2', 'WS570 YYZ 1', 'AC7620 YOW 2', 'PD2286 YOW 1', 'AC312 YVR 2', 'AC8506 YUL 1']],
  US: [['AA1520 DFW 4 738', 'DL1193 ATL 2 739', 'UA1745 ORD 6 738', 'WN2210 DEN 8 73H', 'AA2417 CLT 4 321', 'AA3390 ORD 5 E75', 'UA628 DEN 6 320', 'DL2046 MSP 2 321', 'AA877 MIA 4 738', 'WN1381 LAS 8 7M8', 'UA2251 IAH 6 739', 'DL930 SLC 2 321'],
    ['AA1519 DFW 1', 'DL1192 ATL 2', 'UA1744 ORD 3', 'AA2416 CLT 1', 'WN2209 DEN 4', 'AA3389 ORD 1', 'UA627 DEN 3', 'DL2045 MSP 2', 'AA876 MIA 1']],
  EUROPE: [['LH1173 FRA 12 320', 'KL1692 AMS 8 73H', 'AF1401 CDG 10 320', 'BA479 LHR 14 320', 'LH1833 MUC 12 321', 'LX1957 ZRH 6 221', 'LH1129 FRA 11 321', 'TP1041 LIS 9 320', 'SK582 CPH 7 320', 'KL1698 AMS 8 E90', 'TK1854 IST 15 321', 'LH1835 MUC 12 320', 'OS398 VIE 5 320'],
    ['LH1172 FRA 2', 'KL1691 AMS 1', 'AF1400 CDG 3', 'BA478 LHR 2', 'LH1832 MUC 1', 'LX1956 ZRH 3', 'LH1128 FRA 2', 'TP1040 LIS 1', 'TK1853 IST 3', 'LH1834 MUC 1']],
  WORLD: [['TK165 IST 8 333', 'EK722 DXB 12 77W', 'QR1336 DOH 10 788', 'KL566 AMS 6 789', 'TK167 IST 8 77W', 'AF815 CDG 14 77W', 'BA64 LHR 4 789', 'LH591 FRA 7 333', 'EK720 DXB 12 77W', 'ET309 ADD 9 788', 'TK169 IST 8 333', 'SQ479 SIN 11 359'],
    ['TK164 IST 2', 'EK721 DXB 3', 'QR1335 DOH 1', 'KL565 AMS 2', 'TK166 IST 4', 'BA65 LHR 3', 'AF814 CDG 1', 'LH590 FRA 4', 'TK168 IST 2']]
};
const area = ({ iata, tz }) => (/^Y/.test(iata) ? 'CA' : /^(Europe\/(?!Istanbul)|Atlantic\/(Azores|Canary|Madeira|Faroe|Reykjavik))/.test(tz) ? 'EUROPE' : /^(America\/(New_York|Chicago|Denver|Phoenix|Los_Angeles|Detroit|Anchorage|Indiana.*|Boise|Puerto_Rico)|Pacific\/Honolulu)$/.test(tz) ? 'US' : 'WORLD');

const flights = {};
for (const { iata } of AIRPORTS) { const t = BY_HAND[iata] || table(iata); if (t) flights[iata] = t; }
const areas = { US: [], EUROPE: [] };
for (const a of AIRPORTS) if (!flights[a.iata] && areas[area(a)]) areas[area(a)].push(a.iata);
// an airport whose general set flies to another airport of its own city
const twins = {};
for (const a of AIRPORTS) if (!flights[a.iata]) for (const far of new Set(GENERAL[area(a)].flat().map((one) => one.split(' ')[1]))) if (far !== a.iata && CITY[far] === CITY[a.iata]) twins[a.iata] = [...(twins[a.iata] || []), far];
const q = (v) => "'" + v.replace(/[\\']/g, '\\$&') + "'";
const pairs = (t) => '[' + q(t[0].join(',')) + ', ' + q(t[1].join(',')) + ']';
const body = `  // <examples>
  // written by scripts/studio-examples/build.mjs, not by hand
  var FLIGHTS = {
${Object.keys(flights).map((k) => '    ' + k + ': ' + pairs(flights[k])).join(',\n')}
  };
  // the general set, by the part of the world of the airport, and the airports
  // of the boards that are not in the first or the last of them
  var GENERAL = {
${Object.keys(GENERAL).map((k) => '    ' + k + ': ' + pairs(GENERAL[k])).join(',\n')}
  };
  var AREAS = { US: ${q(areas.US.join(' '))},
    EUROPE: ${q(areas.EUROPE.join(' '))} };
  var TWINS = { ${Object.keys(twins).sort().map((k) => k + ': ' + q(twins[k].join(' '))).join(', ')} };
  // </examples>`;
const was = readFileSync(OUT, 'utf8'), a = was.indexOf('  // <examples>'), z = was.indexOf('  // </examples>');
const next = was.slice(0, a) + body + was.slice(z + '  // </examples>'.length);
if (process.argv.includes('--check')) { if (next !== was) { console.error('studio-examples.js is not what build.mjs writes'); process.exit(1); } }
else { writeFileSync(OUT, next); console.log(Object.keys(flights).length + ' airports with a list of their own, ' + next.length + ' bytes'); }
