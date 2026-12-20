'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// THE CHECK-IN SCREEN IS A SISTER OF THE GATE AND THE FLIGHT LIST (v24277).
//
// It hangs beside them, so it is drawn with their art, words, typeface and
// colours (js/studio-render.js, CHECK-IN). The player page does not load
// fids-core.js, which is far too big for that, so what the boards keep in
// there is copied; every copy is held equal to its original here, and every
// picture it names is a file of the site. Then what the screen does: two
// languages at a time, no counters nobody chose, no empty band at the foot,
// the status in the row colours of the list, the winter snow on its days. And
// the other kinds of screen are drawn exactly as they were before it.
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const SITE = path.join(__dirname, '..', 'fids-current');
const read = (file) => fs.readFileSync(path.join(SITE, file), 'utf8');
// the page: the tables of shared-names.js on the window, as the player has them
const SHARED = {};
vm.runInNewContext(read('js/shared-names.js'), { window: SHARED });
Object.assign(globalThis, SHARED);
const Schema = require('../fids-current/js/studio-schema.js');
const Render = require('../fids-current/js/studio-render.js');
const Strings = require('../fids-current/js/board-strings.js');
const CORE = read('js/fids-core.js');
const CSS = read('css/studio-modules.css');
const T = Render.checkinTables;
const there = (url) => fs.existsSync(path.join(SITE, url.split('?')[0]));

// an object or a function as fids-core.js has it (strings and comments skipped)
function cut(start) {
  const at = CORE.indexOf(start);
  assert.ok(at >= 0 && CORE.indexOf(start, at + 1) === -1, start + ' is in fids-core.js, once');
  const open = CORE.indexOf('{', at);
  let end = open;
  for (let depth = 0; end < CORE.length; end++) {
    const ch = CORE[end];
    if (ch === "'" || ch === '"' || ch === '`') { for (end++; CORE[end] !== ch; end++) if (CORE[end] === '\\') end++; continue; }
    if (ch === '/' && CORE[end + 1] === '/') { end = CORE.indexOf('\n', end); continue; }
    if (ch === '/' && CORE[end + 1] === '*') { end = CORE.indexOf('*/', end) + 1; continue; }
    if (ch === '{') depth++; else if (ch === '}' && --depth === 0) break;
  }
  return { at, text: CORE.slice(at, end + 1), body: CORE.slice(open, end + 1) };
}
const table = (start) => vm.runInNewContext('(' + cut(start).body + ')');
const plain = (value) => JSON.parse(JSON.stringify(value));

const YQM = { id: 'yqm', iata: 'YQM', name: 'Greater Moncton Roméo LeBlanc International Airport', timezone: 'America/Moncton' };
const DEC20 = Date.parse('2026-12-20T17:20:05Z');
const ROWS = [
  ['AC 8657', 'Montréal (YUL)', '4', '1:45 PM', 'Final call'], ['PD 2254', 'Ottawa (YOW)', '3', '2:15 PM', 'On time'],
  ['AC 8661', 'Montréal (YUL)', '2', '5:30 PM', 'Delayed'], ['AC 651', 'Toronto (YYZ)', '—', '6:05 PM', 'Cancelled']
];
function screen(props, more) {
  const o = more || {};
  const doc = Schema.newDocument({ family: 'checkin', airport: o.airport || YQM });
  doc.modules.forEach((m, i) => { m.id = 'm' + i; Object.assign(m.props, (props || {})[m.type] || {}); });
  if (o.change) o.change(doc);
  const language = o.language || 'en';
  const html = Render.canvasHTML(doc, Object.assign({ airport: doc.airport, family: 'checkin', canvas: doc.canvas, language, direction: 'ltr', scene: 'default',
    clock: { time: '1:20pm', time24: '13:20', date: Strings.date(new Date(DEC20), language, { weekday: 'long', month: 'long', day: 'numeric' }, YQM.timezone), minutes: 800 },
    rows: { departures: ROWS, arrivals: [] }, nowMs: DEC20, strictWords: true }, o.context || {}));
  const parts = {};
  for (const m of html.matchAll(/<div class="canvas-module[^"]*" data-module-id="[^"]*" data-module-type="([^"]*)"[^>]*style="([^"]*)"/g)) {
    const at = (name) => Number(new RegExp('(?:^|;)' + name + ':([\\d.]+)%').exec(m[2])[1]);
    const next = html.indexOf('class="canvas-module', m.index + 20);
    parts[m[1]] = { x: at('left'), y: at('top'), w: at('width'), h: at('height'), html: html.slice(m.index, next === -1 ? undefined : html.lastIndexOf('<', next)) };
  }
  return { html, parts, doc };
}
const words = (html) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

test('the colours of each airline are those of its gate sign', () => {
  const accent = plain(table('\nconst AIRLINE_ACCENT = {'));
  const spec = plain(table('\n  var BANNER_COLOR_SPEC = {'));
  const box = { window: {} };
  vm.runInNewContext(read('data/airline-colors.js'), box);
  Object.assign(spec, plain(box.window.AIRLINE_BRAND_COLORS));
  const light = (hex) => { const n = parseInt(hex.slice(1), 16); return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) >= 120; };
  const want = {};
  for (const code of new Set([...Object.keys(accent), ...Object.keys(spec)])) {
    if (code.length !== 2) continue;
    const own = spec[code];
    // the dark of the band: its ground, or its words where the ground is light
    want[code] = ((accent[code] || own.r2) + (own ? ' ' + (light(own.r1) ? own.r1Text : own.r1) : '')).toUpperCase();
  }
  assert.deepEqual(Object.fromEntries(Object.entries(T.colours).sort()), Object.fromEntries(Object.entries(want).sort()));
});

test('the art on the band is that of the gate sign, and every picture is a file of the site', () => {
  const lockups = Object.keys(table('\nvar STAR_ALLIANCE_LOCKUP = {')).filter((c) => c.length === 2 && there('/logos/airlines/star-lockups/' + c + '.svg'));
  assert.deepEqual(T.lockups.split(' ').sort(), lockups.sort());
  const light = plain(table('\n  var BANNER_LIGHT_LOGO = {'));
  const own = Object.fromEntries(Object.entries(light).filter(([c]) => c.length === 2).map(([c, v]) => [c, typeof v === 'string' ? v : v.src]));
  assert.deepEqual(plain(T.lightArt), own);
  for (const src of Object.values(T.lightArt)) assert.ok(there(src), src);
  const alone = Object.keys(table('\n      var _NO_BANNER_EMBLEM = {')).filter((c) => c.length === 2);
  assert.deepEqual(T.letteringAlone.split(' '), alone);
  // the marks of the airports: every colour one the site has, under its code
  const exceptions = table('\nconst FIDS_ICAO_EXCEPTIONS = {');
  const marks = fs.readdirSync(path.join(SITE, 'logos', 'airports')).filter((f) => /^mark-.*-colour\.svg$/.test(f)).map((f) => '/logos/airports/' + f).sort();
  assert.deepEqual(Object.entries(T.airportMarks).map(([iata, src]) => { assert.equal(src, '/logos/airports/mark-' + (exceptions[iata] || 'C' + iata) + '-colour.svg'); return src; }).sort(), marks);
  assert.ok(read('js/host-airport.js').includes("var DISPLAY = { YHU: 'MET' };"), 'the one code shown another way');
  assert.match(screen({}, { context: { rows: { departures: [['PB 1', 'Montréal (YHU)', '1', '6:30 PM', 'On time'], ROWS[0]], arrivals: [] } } }).html, /<span class="ck-sub|MET</);
  const styles = CSS.slice(CSS.indexOf('/* ── CHECK-IN (v24277)'), CSS.indexOf('/* the baggage office'));
  const files = [...styles.matchAll(/url\("([^"]+)"\)/g)].map((m) => m[1]);
  assert.ok(files.length >= 8);
  for (const file of files) assert.ok(there(file), file);
});

test('the typefaces are the approved ones of the boards, with the fonts of Japanese, Chinese and Arabic; their file is loaded', () => {
  assert.deepEqual(plain(T.fonts), plain(table('\nvar FIDS_APPROVED_FONT_STACKS = {')));
  assert.ok(CSS.indexOf('@import url("font.css");') !== -1 && CSS.indexOf('@import') < CSS.indexOf('{'), 'an @import stands before every rule');
  const html = screen().parts['airline-brand'].html;
  assert.ok(html.includes(Render.escapeHTML(Strings.withScripts(T.fonts.bricolage))), 'the face of a board with no choice of its own');
});

test('the rows in their status are those of the departures list', () => {
  const list = read('css/flight-display.css') + read('css/display-overrides.css');
  for (const [cls, ground] of [['final', '#F28C00'], ['late', '#EDBB00'], ['shut', '#262D36'], ['off', '#A50D24'], ['away', '#A61B2B']]) {
    assert.match(CSS, new RegExp('\\.ck-row\\.is-' + cls + '\\{background:' + ground + ';'), cls);
    assert.match(list, new RegExp('background(-color)?: ' + ground + ' !important', 'i'), ground + ' is a row of the list');
  }
  const html = screen().parts['flight-assignment'].html;
  const rows = [...html.matchAll(/<div class="ck-row([^"]*)"/g)].map((m) => m[1].trim());
  assert.deepEqual(rows, ['is-final', 'is-even', 'is-late', 'is-off is-even']);
  // the dark cut of a lettering on the yellow and the orange, the white one on the others
  const ac = SHARED.FIDS_SHARED_WORDMARK.AC, at = (i) => html.split('<div class="ck-row')[i + 1];
  assert.ok(at(0).includes(ac[0]) && at(2).includes(ac[0]) && at(3).includes(ac[1]) && at(1).includes(SHARED.FIDS_SHARED_WORDMARK.PD[1]));
});

test('two languages at a time, French first in Quebec, a word that is the same in both once', () => {
  const two = screen({ 'airline-brand': { airline: 'AC' }, 'counter-status': { counterFrom: 5, counterTo: 8, closedCounters: [7] } });
  const band = two.parts['airline-brand'].html;
  assert.match(band, /lang="en"[^>]*>Check-in<\/span><span[^>]*lang="fr"[^>]*>Enregistrement</);
  assert.match(words(band), /Counters 5–8 \| Comptoirs 5–8/);
  assert.match(words(band), /Sunday, December 20 \| Dimanche 20 décembre/, 'the date in both, with a capital as on the boards');
  assert.match(words(band), /1:20PM/);
  const flights = words(two.parts['flight-assignment'].html);
  for (const said of ['Flight | Vol', 'Time | Heure', 'Gate | Porte', 'Status | Statut', 'Final call Dernier appel', 'Delayed En retard', 'Cancelled Annulé']) assert.ok(flights.includes(said), said);
  assert.ok(flights.includes('Destination Time'), 'Destination is the same word in both');
  assert.match(words(two.parts['counter-status'].html), /5 Open \| Ouvert 6 Open \| Ouvert 7 Closed \| Fermé 8 Open \| Ouvert/);
  assert.equal(words(two.parts['passenger-message'].html), 'Welcome | Bienvenue');
  const yul = screen({}, { airport: { id: 'yul', iata: 'YUL', name: 'x', timezone: 'America/Toronto' }, language: 'fr' }).parts['airline-brand'].html;
  assert.match(words(yul), /Enregistrement Check-in/);
  assert.match(words(yul), /13:20 Dimanche 20 décembre \| Sunday, December 20/, 'and the clock of the first of them');
  // one language, when the screen has one; another than the two of the airport alone
  const one = screen({}, { language: 'fr', context: { languages: ['fr'] } });
  assert.doesNotMatch(one.html, /lang="en"/);
  for (const language of ['de', 'ja', 'ar']) {
    const other = screen({}, { language });
    assert.ok(words(other.parts['airline-brand'].html).includes(Strings.bs('checkinWord', language)));
    assert.doesNotMatch(other.html.replace(/aria-label="[^"]*"/g, ''), /Enregistrement/);
  }
  // words staff typed are read in both
  const typed = screen({ 'queue-guidance': { body: { en: 'Bags to {airport.iata}', fr: 'Bagages pour {airport.iata}' } } });
  assert.equal(words(typed.parts['queue-guidance'].html), 'Bags to YQM | Bagages pour YQM');
});

test('no counters chosen: nothing of them on a TV, and the editor shows their place and asks', () => {
  const tv = screen();
  assert.ok(!('counter-status' in tv.parts));
  assert.doesNotMatch(tv.html, /ck-counter|Open|Ouvert|Which counters/);
  const editor = screen({}, { context: { editing: true, strictWords: false } });
  assert.equal(words(editor.parts['counter-status'].html), 'Which counters?');
  assert.doesNotMatch(editor.html, /class="ck-counter /);
  assert.equal(Render.countersChosen({}), false);
  for (const props of [{ counterFrom: 3 }, { counterTo: 4 }, { counters: 2 }]) assert.equal(Render.countersChosen(props), true);
  assert.equal(Render.countersChosen({ closedCounters: [3] }), false, 'a closed one alone chose none');
});

test('no empty band: the place of a part with nothing to show goes to the flights and the counters; what staff placed there stays, and the editor shows every part where it is kept', () => {
  const foot = (parts) => Math.max(...Object.values(parts).map((p) => p.y + p.h));
  const all = screen().parts;
  assert.ok(Math.abs(foot(all) - 98) < 0.05);
  assert.ok(all['flight-assignment'].h > 64, 'the flights take the place of the counters');
  assert.deepEqual([all['passenger-message'].x, all['passenger-message'].w], [2, 96], 'one line at the foot is as wide as the screen');
  const desks = { 'counter-status': { counterFrom: 5, counterTo: 8 } };
  const hidden = (types) => (doc) => doc.modules.forEach((m) => { if (types.includes(m.type)) m.enabled = false; });
  const full = screen(desks, { change: hidden(['queue-guidance', 'passenger-message']) }).parts;
  assert.ok(Math.abs(foot(full) - 98) < 0.05 && full['counter-status'].h > 28 && full['flight-assignment'].h > 38);
  assert.ok(full['counter-status'].y >= full['flight-assignment'].y + full['flight-assignment'].h, 'one under the other');
  // deleted is as hidden, both of them or one of each
  const deleted = (types) => (doc) => { doc.modules = doc.modules.filter((m) => !types.includes(m.type)); };
  const places = (parts) => Object.entries(parts).map(([type, p]) => [type, ...[p.x, p.y, p.w, p.h].map((n) => Math.round(n * 100))]);
  const gone = [deleted(['queue-guidance', 'passenger-message']), (doc) => { hidden(['queue-guidance'])(doc); deleted(['passenger-message'])(doc); }];
  for (const change of gone) assert.deepEqual(places(screen(desks, { change }).parts), places(full));
  assert.ok(Math.abs(foot(screen({}, { change: deleted(['counter-status', 'queue-guidance', 'passenger-message']) }).parts) - 98) < 0.05, 'the flights alone fill it');
  const none = screen(desks, { change: hidden(['flight-assignment']) }).parts;
  assert.ok(Math.abs(none['counter-status'].y - 20) < 0.05, 'the counters of a screen without flights start at the top');
  // the places of a design made before, and one where a picture stands in the free place
  const old = { 'airline-brand': [0, 0, 100, 20], 'flight-assignment': [2, 22, 96, 35], 'counter-status': [2, 59.5, 96, 18], 'queue-guidance': [2, 90, 96, 8], 'passenger-message': [2, 80, 96, 8.5] };
  const before = (doc) => doc.modules.forEach((m) => { const [x, y, w, h] = old[m.type]; m.layout = { x, y, w, h }; });
  const saved = screen({ 'airline-brand': { airline: 'Air Canada' }, 'counter-status': { counters: 4 } }, { change: before }).parts;
  assert.ok(Math.abs(foot(saved) - 98) < 0.05, 'no band at its foot either');
  assert.equal((saved['counter-status'].html.match(/class="ck-counter /g) || []).length, 4);
  assert.match(saved['airline-brand'].html, /star-lockups\/AC\.svg/);
  const picture = screen({ 'airline-brand': { airline: 'AC' } }, { change: (doc) => { before(doc); doc.modules.push(Schema.normalizeModule({ type: 'text', id: 'own', order: 20, props: { text: 'Hello' }, layout: { x: 10, y: 60, w: 50, h: 15 } }, 'checkin', 20)); } }).parts;
  assert.deepEqual([picture['flight-assignment'].y, picture['flight-assignment'].h], [22, 35], 'the place is taken: nothing is moved over it');
  const editor = screen({}, { change: before, context: { editing: true, strictWords: false } }).parts;
  for (const [type, [x, y, w, h]] of Object.entries(old)) assert.deepEqual([editor[type].x, editor[type].y, editor[type].w, editor[type].h], [x, y, w, h], type);
});

test('one flight is told on the cards of the gate sign, two and more in rows, at most eight, at the size they have room for', () => {
  const draw = (n, canvas) => screen({ 'airline-brand': { airline: 'AC' } }, { context: { rows: { departures: Array.from({ length: n }, (_, i) => ['AC ' + (100 + i), 'Toronto (YYZ)', '4', '1:45 PM', 'On time']), arrivals: [] }, ...(canvas ? { canvas } : {}) } }).parts['flight-assignment'].html;
  const one = draw(1);
  assert.match(one, /class="ck-flights is-cards"/);
  assert.match(words(one), /Flight \| Vol AC100 .*Destination Toronto · Pearson .*Departure \| Départ 1:45pm .*Gate \| Porte 4 .*Status \| Statut On time À l(&#39;|'|’)heure/);
  for (const [n, rows] of [[2, 2], [4, 4], [7, 7], [12, 7]]) assert.equal((draw(n).match(/<div class="ck-row/g) || []).length, rows, n + ' flights');
  assert.equal((draw(20, { width: 1080, height: 1920 }).match(/<div class="ck-row/g) || []).length, 8, 'upright');
  assert.match(draw(4, { width: 1080, height: 1920 }), /class="ck-flights is-two"/, 'and there a flight is two lines');
  const size = (html) => Number(/--ck-px:(\d+)/.exec(html)[1]);
  assert.ok(size(draw(2)) > 48 && size(draw(7)) >= 40);
  // what is not known is not filled in
  const open = screen({ 'airline-brand': { airline: 'AC' } }, { context: { rows: { departures: [['AC 1', 'Toronto (YYZ)', '—', '1:45 PM', 'Something new']], arrivals: [] } } }).parts['flight-assignment'].html;
  assert.doesNotMatch(open, /Something new/, 'a status the boards have no word for is not on a TV');
});

test('the winter snow falls from 1 to 30 December where the boards have it', () => {
  const off = Object.keys(vm.runInNewContext('(' + /var OFF = (\{[^}]*\})/.exec(cut('\nfunction _fidsChristmasOn(').text)[1] + ')'));
  assert.deepEqual(T.noChristmas.split(' ').sort(), off.sort());
  assert.match(cut('\nfunction _fidsHolidayFor(').text, /t\.d <= 30\) return _fidsChristmasOn\(cc\) \? 'christmas-snow' : ''/);
  const snow = (iso, airport) => /has-snow/.test(screen({}, { airport, context: { nowMs: Date.parse(iso) } }).html);
  assert.equal(snow('2026-12-20T17:20:00Z'), true);
  assert.equal(snow('2026-12-01T03:00:00Z'), false, 'still 30 November at Moncton');
  assert.equal(snow('2026-12-01T05:00:00Z'), true);
  assert.equal(snow('2026-12-31T17:00:00Z'), false);
  assert.equal(snow('2027-01-20T17:00:00Z'), false);
  const at = (iata, timezone, country) => snow('2026-12-20T12:00:00Z', { id: iata.toLowerCase(), iata, name: iata, timezone, country });
  assert.equal(at('MIA', 'America/New_York'), true);
  assert.equal(at('HND', 'Asia/Tokyo', 'JP'), false);
  assert.equal(at('HND', 'Asia/Tokyo'), false, 'no country known: none, as on the boards');
});

test('the other kinds of screen are drawn as they were before', () => {
  // canvasHTML of each kind at 0cab49dc, the commit before this screen
  const BEFORE = {
    'fids en': '1a5ca1e364c7cca1', 'fids en editor': '9e86a484c71a07cd', 'fids fr': '78c3255f47af557e', 'fids fr editor': '7e9e9e7e59443541', 'fids ar': 'dc502fafb40e448c', 'fids ar editor': 'd8de1ffb2c20762b',
    'gids en': '57cf335580a42b63', 'gids en editor': 'a77b94f4fbbe7682', 'gids fr': '08436490e69bca7e', 'gids fr editor': '25b8baa893faeb3b', 'gids ar': '131a35c36827b3ad', 'gids ar editor': '905b625838f612b0',
    'bids en': '458d25b09b53aa4c', 'bids en editor': 'cf312662ebb0759e', 'bids fr': '6ed613d4e453c760', 'bids fr editor': '9b3f23c685b53e42', 'bids ar': 'd9668c3043d5e8b6', 'bids ar editor': 'f9811552e7f40853',
    'baggage en': '274b8ed511bc6cf9', 'baggage en editor': 'f1647e5d4bb873ba', 'baggage fr': '97935e76f8287074', 'baggage fr editor': '5d9e06351b8e442e', 'baggage ar': 'eda06ae7cd7cddb4', 'baggage ar editor': '3ddf2baf0824fdd9'
  };
  const rows = { departures: [['AC 659', 'Montréal (YUL)', '4', '2:50 AM', 'Final call'], ['WS 813', 'Calgary (YYC)', '1', '4:05 AM', 'Delayed'], ['PD 2370', 'Ottawa (YOW)', '—', '6:00 AM', 'On time'], ['PB 923', 'Mont-Joli (YYY)', '2', '11:25 AM', 'Cancelled']],
    arrivals: [['AC 656', 'Montréal (YUL)', '2', '1:05 PM', 'Arrived'], ['PD 2253', 'Ottawa (YOW)', '1', '1:30 PM', 'On time']] };
  const now = {};
  for (const family of ['fids', 'gids', 'bids', 'baggage']) for (const language of ['en', 'fr', 'ar']) for (const editing of [false, true]) {
    const d = Schema.newDocument({ family, id: 'kind', airport: YQM });
    d.modules.forEach((m, i) => { m.id = 'm' + i; m.enabled = true; });
    const html = Render.canvasHTML(d, { airport: d.airport, family, canvas: d.canvas, language, direction: language === 'ar' ? 'rtl' : 'ltr', scene: 'default', clock: { time: '1:20pm', time24: '13:20', date: 'Sunday, December 20', minutes: 800 },
      weather: { temperature: -10, unit: 'C', key: 'wxSnow', code: 71 }, rows, nextLanguage: 'FR', brandLogo: '', nowMs: 1797787205000, strictWords: !editing, editing, selectedId: editing ? 'm1' : null });
    now[family + ' ' + language + (editing ? ' editor' : '')] = crypto.createHash('sha256').update(html).digest('hex').slice(0, 16);
  }
  assert.deepEqual(now, BEFORE);
  // and no rule of the check-in styles reaches another kind
  const styles = CSS.slice(CSS.indexOf('/* ── CHECK-IN (v24277)'), CSS.indexOf('/* the baggage office')).replace(/\/\*[\s\S]*?\*\//g, '');
  for (const rule of styles.matchAll(/([^{}]+)\{[^{}]*\}/g)) for (const part of rule[1].replace(/\([^()]*\)/g, (inner) => inner.replace(/,/g, ' ')).split(',')) assert.match(part, /\.ck-/, part.trim());
});
