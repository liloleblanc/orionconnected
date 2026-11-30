#!/usr/bin/env node
'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// THE LIST OF EVERY AIRPORT THE BOARDS CAN NAME, WORLDWIDE (v24194)
//
//   node scripts/names/airport-list.js      writes docs/airport-names.md
//
// Every airport a board prints by name, with the name as the board prints
// it, read from the board's own code and tables, never typed here:
//   · the airports CITY and CITY_FR name (fids-current/js/fids-core.js);
//   · the airports the map's table names (fids-current/js/earth-places.js
//     NAME, label): the ones marked +. The boards read them for the Americas
//     from v24152, and for every place of the world from v24194, when the
//     table was filled with every airport OurAirports gives an IATA code.
// The list is the whole board script run in a page of its own (no screen, no
// network, no timers), asked for each code's row as a departures row prints
// it. tests/airport-names.test.js holds the file to this script, so a name
// added to a table and not listed, or listed and not printed, fails.
//
// ITS COUNTRY is OurAirports' (tests/fixtures/ourairports-iata-2026-11-18.txt),
// else the board's country table's (_IATA_CC_GROUPS), else the country that
// table gives the other airports of its zone (a zone of the tz database lies
// in one country), else one of the few written below; its name is
// OurAirports' (countries.csv, public domain), in English.
//
// A NAME PRINTED WITH ITS COUNTRY ('Perth, United Kingdom') carries the
// country in the language on screen, which on a board is the browser's to
// write (Intl.DisplayNames). Here it is written with the country's name below,
// so that the list reads the same on every machine that writes it.
//
// (It replaces docs/airport-names-americas.md, the list of v24152, which
// named the airports of the Americas alone: they are all here.)
// ═══════════════════════════════════════════════════════════════════════════

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..', '..');
const OUT = path.join('docs', 'airport-names.md');
const FIXTURE = path.join('tests', 'fixtures', 'ourairports-iata-2026-11-18.txt');
const BOARD_FILES = ['js/host-airport.js', 'js/board-strings.js', 'js/feed-router.js', 'js/earth-places.js', 'js/fids-core.js', 'js/airport-coords.js'];
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

// The whole board script, with the scripts it reads first and the coordinates
// after it, as the pages load them, in a page of its own. `places: false`
// leaves the map's table of names out, as a page that has not loaded it.
// `regions`: a country's name for each two letters, in place of the
// browser's (Intl.DisplayNames).
function board(root, opts) {
  const o = opts || {};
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
  const page = o.page || 'fids.html', search = '?ap=' + (o.ap || 'YQM');
  let intl = Intl;
  if (o.regions) {
    const R = o.regions;
    const Real = Intl.DisplayNames;
    intl = Object.assign(Object.create(Intl), {
      DisplayNames: function (locales, op) {
        const real = new Real(locales, op);
        return { of: (cc) => ((op && op.type === 'region') ? (own(R, String(cc).toUpperCase()) ? R[String(cc).toUpperCase()] : cc) : real.of(cc)) };
      }
    });
  }
  const ctx = {
    console: { log() {}, warn() {}, error() {}, info() {}, debug() {} }, localStorage: ls, sessionStorage: ls, document: nothing('document'),
    navigator: { userAgent: 'node', language: 'en' }, fetch: () => new Promise(() => {}), performance: { now: () => Date.now() },
    location: { search, hostname: 'localhost', href: 'http://localhost/' + page + search, pathname: '/' + page, origin: 'http://localhost' },
    setTimeout: () => 0, setInterval: () => 0, clearTimeout() {}, clearInterval() {}, requestAnimationFrame: () => 0, cancelAnimationFrame() {},
    URL, URLSearchParams, Intl: intl, CustomEvent: function () {}, Event: function () {}, Image: function () { return nothing('img'); },
    MutationObserver: function () { return { observe() {}, disconnect() {} }; }, ResizeObserver: function () { return { observe() {}, disconnect() {} }; },
    IntersectionObserver: function () { return { observe() {}, disconnect() {} }; }, matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }),
    getComputedStyle: () => nothing('style'), addEventListener() {}, removeEventListener() {}, dispatchEvent() {},
    atob: (s) => Buffer.from(s, 'base64').toString('binary'), btoa: (s) => Buffer.from(s, 'binary').toString('base64')
  };
  ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const f of BOARD_FILES) {
    if (o.places === false && f === 'js/earth-places.js') continue;
    vm.runInContext(fs.readFileSync(path.join(root, 'fids-current', f), 'utf8'), ctx, { filename: f });
  }
  // the board's language (a `let` of fids-core.js's), and a table of its own
  vm.runInContext('var __setLang = function (l) { lang = l; }; var __table = function (n) { return eval(n); };', ctx);
  return ctx;
}

// The countries and territories, as OurAirports names them in English
// (countries.csv, read 2026-11-18; public domain)
const COUNTRY = {
  AD: 'Andorra', AE: 'United Arab Emirates', AF: 'Afghanistan', AG: 'Antigua and Barbuda', AI: 'Anguilla', AL: 'Albania', AM: 'Armenia',
  AO: 'Angola', AQ: 'Antarctica', AR: 'Argentina', AS: 'American Samoa', AT: 'Austria', AU: 'Australia', AW: 'Aruba', AZ: 'Azerbaijan',
  BA: 'Bosnia and Herzegovina', BB: 'Barbados', BD: 'Bangladesh', BE: 'Belgium', BF: 'Burkina Faso', BG: 'Bulgaria', BH: 'Bahrain',
  BI: 'Burundi', BJ: 'Benin', BL: 'Saint Barthélemy', BM: 'Bermuda', BN: 'Brunei', BO: 'Bolivia', BQ: 'Caribbean Netherlands',
  BR: 'Brazil', BS: 'Bahamas', BT: 'Bhutan', BW: 'Botswana', BY: 'Belarus', BZ: 'Belize', CA: 'Canada', CC: 'Cocos (Keeling) Islands',
  CD: 'Democratic Republic of the Congo', CF: 'Central African Republic', CG: 'Republic of the Congo', CH: 'Switzerland',
  CI: 'Côte d\'Ivoire', CK: 'Cook Islands', CL: 'Chile', CM: 'Cameroon', CN: 'China', CO: 'Colombia', CR: 'Costa Rica', CU: 'Cuba',
  CV: 'Cape Verde', CW: 'Curaçao', CX: 'Christmas Island', CY: 'Cyprus', CZ: 'Czech Republic', DE: 'Germany', DJ: 'Djibouti',
  DK: 'Denmark', DM: 'Dominica', DO: 'Dominican Republic', DZ: 'Algeria', EC: 'Ecuador', EE: 'Estonia', EG: 'Egypt',
  EH: 'Western Sahara (disputed territory)', ER: 'Eritrea', ES: 'Spain', ET: 'Ethiopia', FI: 'Finland', FJ: 'Fiji', FK: 'Falkland Islands',
  FM: 'Micronesia', FO: 'Faroe Islands', FR: 'France', GA: 'Gabon', GB: 'United Kingdom', GD: 'Grenada', GE: 'Georgia',
  GF: 'French Guiana', GG: 'Guernsey', GH: 'Ghana', GI: 'Gibraltar', GL: 'Greenland', GM: 'Gambia', GN: 'Guinea', GP: 'Guadeloupe',
  GQ: 'Equatorial Guinea', GR: 'Greece', GS: 'South Georgia and the South Sandwich Islands', GT: 'Guatemala', GU: 'Guam',
  GW: 'Guinea-Bissau', GY: 'Guyana', HK: 'Hong Kong', HM: 'Heard and McDonald Islands', HN: 'Honduras', HR: 'Croatia', HT: 'Haiti',
  HU: 'Hungary', ID: 'Indonesia', IE: 'Ireland', IL: 'Israel', IM: 'Isle of Man', IN: 'India', IO: 'British Indian Ocean Territory',
  IQ: 'Iraq', IR: 'Iran', IS: 'Iceland', IT: 'Italy', JE: 'Jersey', JM: 'Jamaica', JO: 'Jordan', JP: 'Japan', KE: 'Kenya',
  KG: 'Kyrgyzstan', KH: 'Cambodia', KI: 'Kiribati', KM: 'Comoros', KN: 'Saint Kitts and Nevis', KP: 'North Korea', KR: 'South Korea',
  KW: 'Kuwait', KY: 'Cayman Islands', KZ: 'Kazakhstan', LA: 'Laos', LB: 'Lebanon', LC: 'Saint Lucia', LI: 'Liechtenstein', LK: 'Sri Lanka',
  LR: 'Liberia', LS: 'Lesotho', LT: 'Lithuania', LU: 'Luxembourg', LV: 'Latvia', LY: 'Libya', MA: 'Morocco', MC: 'Monaco', MD: 'Moldova',
  ME: 'Montenegro', MF: 'Saint Martin', MG: 'Madagascar', MH: 'Marshall Islands', MK: 'North Macedonia', ML: 'Mali', MM: 'Myanmar',
  MN: 'Mongolia', MO: 'Macau', MP: 'Northern Mariana Islands', MQ: 'Martinique', MR: 'Mauritania', MS: 'Montserrat', MT: 'Malta',
  MU: 'Mauritius', MV: 'Maldives', MW: 'Malawi', MX: 'Mexico', MY: 'Malaysia', MZ: 'Mozambique', NA: 'Namibia', NC: 'New Caledonia',
  NE: 'Niger', NF: 'Norfolk Island', NG: 'Nigeria', NI: 'Nicaragua', NL: 'Netherlands', NO: 'Norway', NP: 'Nepal', NR: 'Nauru', NU: 'Niue',
  NZ: 'New Zealand', OM: 'Oman', PA: 'Panama', PE: 'Peru', PF: 'French Polynesia', PG: 'Papua New Guinea', PH: 'Philippines',
  PK: 'Pakistan', PL: 'Poland', PM: 'Saint Pierre and Miquelon', PN: 'Pitcairn', PR: 'Puerto Rico', PS: 'Palestinian Territory',
  PT: 'Portugal', PW: 'Palau', PY: 'Paraguay', QA: 'Qatar', RE: 'Réunion', RO: 'Romania', RS: 'Serbia', RU: 'Russia', RW: 'Rwanda',
  SA: 'Saudi Arabia', SB: 'Solomon Islands', SC: 'Seychelles', SD: 'Sudan', SE: 'Sweden', SG: 'Singapore',
  SH: 'Saint Helena, Ascension and Tristan da Cunha', SI: 'Slovenia', SK: 'Slovakia', SL: 'Sierra Leone', SM: 'San Marino', SN: 'Senegal',
  SO: 'Somalia', SR: 'Suriname', SS: 'South Sudan', ST: 'São Tomé and Principe', SV: 'El Salvador', SX: 'Sint Maarten', SY: 'Syria',
  SZ: 'Eswatini', TC: 'Turks and Caicos Islands', TD: 'Chad', TF: 'French Southern and Antarctic Lands', TG: 'Togo', TH: 'Thailand',
  TJ: 'Tajikistan', TK: 'Tokelau', TL: 'Timor-Leste', TM: 'Turkmenistan', TN: 'Tunisia', TO: 'Tonga', TR: 'Turkey',
  TT: 'Trinidad and Tobago', TV: 'Tuvalu', TW: 'Taiwan', TZ: 'Tanzania', UA: 'Ukraine', UG: 'Uganda',
  UM: 'United States Minor Outlying Islands', US: 'United States', UY: 'Uruguay', UZ: 'Uzbekistan', VA: 'Vatican City',
  VC: 'Saint Vincent and the Grenadines', VE: 'Venezuela', VG: 'British Virgin Islands', VI: 'U.S. Virgin Islands', VN: 'Vietnam',
  VU: 'Vanuatu', WF: 'Wallis and Futuna', WS: 'Samoa', XK: 'Kosovo', XP: 'Paracel Islands (disputed)', YE: 'Yemen', YT: 'Mayotte',
  ZA: 'South Africa', ZM: 'Zambia', ZW: 'Zimbabwe', ZZ: 'Unknown or unassigned country'
};
// The airports OurAirports has no row for, and their country (Musselwhite
// in Ontario, under its two codes; Carauari in Amazonas)
const CODE_COUNTRY = { CAF: 'BR', YMU: 'CA', KM8: 'CA' };

// every non-closed OurAirports IATA code and its country (the fixture)
function ourAirports(root) {
  const out = {};
  for (const line of fs.readFileSync(path.join(root, FIXTURE), 'utf8').split('\n')) {
    if (!line.trim() || line.startsWith('#')) continue;
    const t = line.trim().split(/\s+/);
    for (const c of t.slice(1)) out[c] = t[0];
  }
  return out;
}

function build(root) {
  const R = root || ROOT;
  const B = board(R, { regions: COUNTRY });
  const P = B.FIDS_EARTH_PLACES;
  const E = require(path.join(R, 'fids-current', 'js', 'fids-earth.js'));
  const T = (n) => B.__table(n);
  const CITY = T('CITY'), CITY_FR = T('CITY_FR'), AP = T('AP'), GROUPS = T('_IATA_CC_GROUPS');
  const OA = ourAirports(R);
  const CC = {};
  for (const cc of Object.keys(GROUPS)) String(GROUPS[cc]).split(/\s+/).forEach((c) => { if (c) CC[c] = cc; });
  const zoneOf = (c) => E.zoneOf(c, (AP[c] && AP[c].tz) || null, P.zones) || '';
  const codes = [...new Set(Object.keys(CITY).concat(Object.keys(CITY_FR), Object.keys(P.NAME)))].filter((c) => /^[A-Z0-9]{3}$/.test(c)).sort();
  const listed = codes.filter((c) => CITY[c] || CITY_FR[c] || P.label(c, 'en'));
  // a zone's country: the one OurAirports or the country table gives its airports
  const zoneCountry = {};
  for (const c of listed) {
    const z = zoneOf(c), cc = OA[c] || CC[c];
    if (z && cc && !own(zoneCountry, z)) zoneCountry[z] = cc;
  }
  const printed = (c, l) => { B.__setLang(l); return String(B._stripCityCode(B.formatCityIata(c, c, l)) || ''); };
  const rows = listed.map((c) => {
    const cc = OA[c] || CC[c] || CODE_COUNTRY[c] || zoneCountry[zoneOf(c)] || '';
    if (!own(COUNTRY, cc)) throw new Error(c + ': no country (' + (cc || 'none') + ', ' + (zoneOf(c) || 'no zone') + ')');
    const en = printed(c, 'en');
    if (!en || (en.toUpperCase() === c && String(CITY[c] || P.NAME[c] || '').toUpperCase() !== c)) throw new Error(c + ' prints no name: ' + en);
    // In French, where a table of the board's writes the name otherwise (a
    // name with its country after a comma is listed in English only)
    const byCountry = /^[A-Z]{2}$/.test(P.inOf(c)) && !(CITY[c] || CITY_FR[c]);
    const fr = byCountry ? en : printed(c, 'fr');
    return { code: c, shown: String(B._dispIata(c)), en, fr: fr !== en ? fr : '', cc, country: COUNTRY[cc], zone: zoneOf(c), added: !(CITY[c] || CITY_FR[c]) };
  });
  B.__setLang('en');
  rows.sort(order);
  return { rows, text: markdown(rows) };
}
// By country, then by name, then by code: read without accents, capitals or
// punctuation, letter by letter (the same order on every machine, which a
// locale's own collation is not)
const sortKey = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const cmp = (a, b) => (a < b ? -1 : (a > b ? 1 : 0));
function order(a, b) {
  return cmp(sortKey(a.country), sortKey(b.country)) || cmp(sortKey(a.en), sortKey(b.en)) || cmp(a.en, b.en) || cmp(a.code, b.code);
}

function markdown(rows) {
  const n = (x) => x.toLocaleString('en-US');
  const added = rows.filter((r) => r.added).length;
  const countries = [...new Set(rows.map((r) => r.country))];
  // a backslash first, so a bar escaped below stays the only thing escaped
  const cell = (s) => String(s).replace(/\\/g, '\\\\').replace(/\|/g, '\\|');
  const out = [
    '# ' + n(rows.length) + ' airports have a name on the boards; ' + n(added) + ' of them from the map\'s table of places',
    '',
    'Every airport the boards print by name, anywhere in the world: the gate\'s destination and origin, its map label,',
    'the departures and arrivals rows, the belt sign, the companion app and the gate\'s "Hotels in" card.',
    '',
    '- **Name on the boards** is what a departures row prints before the code, in English.',
    '- **In French** is filled only where a French board prints the name otherwise (a country after a comma is',
    '  written in the language on screen, and is listed in English only, as OurAirports names the country).',
    '- **+** marks the ' + n(added) + ' airports the boards name from the map\'s table of places',
    '  (`fids-current/js/earth-places.js`, from OurAirports, public domain): the airports of the Americas since',
    '  v24152, and every other since v24194, when the table was filled with every airport OurAirports gives an',
    '  IATA code (read 2026-11-18). Before that they printed their three-letter code: a gate to Río Hato read "Rih",',
    '  a gate at Orlando to St. Louis Downtown "CPS", the gates at Sydney "Apw" for Apia. The other',
    '  ' + n(rows.length - added) + ' are named by the board\'s own tables (`CITY` and `CITY_FR` in `fids-current/js/fids-core.js`).',
    '- Where a name is another place\'s too, it is printed with its state, province or country, as the map under the',
    '  rows prints it ("London, KY", "Valencia, Venezuela", "Perth, United Kingdom"). A city\'s second airport takes',
    '  the city\'s name ("St Louis" for St. Louis Downtown, "London" for Biggin Hill).',
    '',
    'This file is written by `node scripts/names/airport-list.js` from the board\'s own code and tables, and',
    '`tests/airport-names.test.js` fails when the two differ. ' + n(countries.length) + ' countries and territories, sorted by country,',
    'then by name. (It replaces `docs/airport-names-americas.md`, the list of the Americas alone.)',
    '',
    '| Code | Name on the boards | In French | Country or territory | |',
    '|---|---|---|---|---|'
  ];
  for (const r of rows) {
    out.push('| ' + [r.code + (r.shown && r.shown !== r.code ? ' (printed ' + r.shown + ')' : ''), cell(r.en), cell(r.fr), r.country, r.added ? '+' : ''].join(' | ') + ' |');
  }
  return out.join('\n') + '\n';
}

module.exports = { board, build, markdown, order, ourAirports, OUT, FIXTURE, BOARD_FILES, COUNTRY };

if (require.main === module) {
  const { rows, text } = build(ROOT);
  fs.writeFileSync(path.join(ROOT, OUT), text);
  console.log(OUT + ': ' + rows.length + ' airports, ' + rows.filter((r) => r.added).length + ' from the table of places');
}
