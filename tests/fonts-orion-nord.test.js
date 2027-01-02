'use strict';
// v24298 — ORION NORD, THE BOARD FACE; AC HERITAGE 1965, A PRIVATE CHOICE.
//
// Orion Nord (SIL OFL 1.1, fonts/orion-nord/) is the face of every board
// that chose none: one key, FIDS_DEFAULT_FONT_KEY in fids-core.js, and the
// lines that still name the face where a stylesheet cannot read the key (the
// partners below, held here so a later change of the key leaves none behind).
// AC Heritage 1965 Mixed is a choice of the settings page and the Studio, is
// served from private storage on our own hosts only (tests/private-font.test.js),
// sets the "From the archive" line of the Air Canada archive cards, and, once
// that face has loaded, the two-tone flight line of the Welcome card at an
// Air Canada family gate. Pinned here:
//   1. the key and its partners;
//   2. the two stacks, the same in every table;
//   3. font.css: each family covers the weights 1 to 1000 once, its files exist;
//   4. _fidsMarkFace: the face on <html>, the weights asked for, and
//      data-fids-ach set only once the private file has loaded;
//   5. the flight line in all nine languages, from the store words only;
//   6. the Welcome card carries it only where it is drawn;
//   7. the archive card line and the rules of the stylesheets;
//   8. v24316, ORION NORD HORIZON 1.9.1: every file is 1.9.1 inside, under names of
//      its own; numbers that are read have their natural widths, numbers that
//      change while watched one width and a little air, the gate clock among
//      them, so that nothing beside it moves; nothing pulls its letters
//      together; and no other face of the picker is touched.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const zlib = require('node:zlib');

const ROOT = path.resolve(__dirname, '..');
const PUB = path.join(ROOT, 'fids-current');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const CORE = read('fids-current', 'js', 'fids-core.js');
const FONT_CSS = read('fids-current', 'css', 'font.css');
const SHARED = read('fids-current', 'css', 'shared.css');
const OVR = read('fids-current', 'css', 'display-overrides.css');
const FD = read('fids-current', 'css', 'flight-display.css');
const SETTINGS = read('settings-site', 'public', 'settings.js');
const STUDIO_BOARD = read('fids-current', 'js', 'studio-board.js');
const STUDIO_RENDER = read('fids-current', 'js', 'studio-render.js');
const BS = require(path.join(PUB, 'js', 'board-strings.js'));

// A brace block of fids-core from `start` (strings and comments skipped).
function braceFrom(src, start, what) {
  assert.ok(start >= 0, what + ' must exist');
  let i = src.indexOf('{', start), depth = 0;
  for (; i < src.length; i++) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') { i = src.indexOf('\n', i); continue; }
    if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i) + 1; continue; }
    if (c === '"' || c === "'" || c === '`') {
      for (i++; i < src.length; i++) { if (src[i] === '\\') { i++; continue; } if (src[i] === c) break; }
      continue;
    }
    if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return src.slice(start, i + 1);
  }
  throw new Error('no end to ' + what);
}
const fn = (name) => braceFrom(CORE, CORE.search(new RegExp('\\nfunction ' + name + '\\(')) + 1, name) + '\n';
// a top-level function to its closing brace at the start of a line (for one
// whose patterns hold quotes)
const fnTop = (name) => { const a = CORE.search(new RegExp('\\nfunction ' + name + '\\(')) + 1; assert.ok(a > 0, name); return CORE.slice(a, CORE.indexOf('\n}\n', a) + 3); };
const table = (decl) => { const at = CORE.indexOf('\n' + decl); return braceFrom(CORE, at + 1, decl) + ';\n'; };
const stacks = (decl) => new Function(table(decl).replace(/^[^=]+=/, 'return '))();
const first = (stack) => String(stack).split("'")[1];

const KEY = (/^var FIDS_DEFAULT_FONT_KEY = '([a-z-]+)';$/m.exec(CORE) || [])[1];

test('one key names the board face, and every line that names it in its place follows it', () => {
  assert.equal(KEY, 'orion-nord');
  assert.equal((CORE.match(/^var FIDS_DEFAULT_FONT_KEY = /gm) || []).length, 1, 'set once');
  const FS = stacks('var FIDS_FONT_STACKS = {');
  const face = first(FS[KEY]);
  assert.equal(face, 'Orion Nord Text');
  // fids-core: changeFont, the boot and its fallbacks read the key
  assert.match(CORE, /function changeFont\(f\) \{\n  if \(!FIDS_SERVED_FONT\.test\(String\(f \|\| ''\)\)\) f = FIDS_FONT_STACKS\[FIDS_DEFAULT_FONT_KEY\]\.split\("'"\)\[1\];/);
  assert.match(CORE, /try \{ restoreFontChoice\(FIDS_FONT_STACKS\[FIDS_DEFAULT_FONT_KEY\]\.split\(String\.fromCharCode\(39\)\)\[1\]\); \} catch \(e\) \{\}/);
  assert.doesNotMatch(CORE, /FIDS_FONT_STACKS\.bricolage\.split/, 'no default still read from the Bricolage key');
  // the stylesheet default
  assert.match(SHARED, new RegExp("--font-primary: '" + face + "',"));
  // the partners: a stylesheet or a page that cannot read the key names the face
  const partners = [
    ['fids-current/css/baggage-display.css', "font-family: '" + face + "', -apple-system, BlinkMacSystemFont, sans-serif;", 1],
    ['fids-current/css/mobile-display.css', "var(--font-primary, '" + face + "')", 5],
    ['fids-current/css/display-overrides.css', "  font-family: '" + face + "', -apple-system, BlinkMacSystemFont, var(--fids-script-fonts, 'Noto Sans JP', 'Noto Sans SC', 'Noto Sans Arabic'), sans-serif !important;", 1],
    ['fids-current/index.html', "font-family: '" + face + "', system-ui, -apple-system, Segoe UI, Roboto, sans-serif;", 1],
    ['fids-current/tour.html', "font-family: '" + face + "', 'AC Nord Text', system-ui, -apple-system, sans-serif;", 1],
    ['fids-current/js/fids-core.js', "BoardStrings.withScripts('\\'" + face + "\\',system-ui,sans-serif')", 2],
    ['fids-current/app.html', "--app-font:'" + face + "',", 1],
  ];
  for (const [file, line, n] of partners) {
    assert.equal(read(file).split(line).length - 1, n, file + ' names the board face ' + n + ' times: ' + line);
  }
  // the .gcard rule is the one display-overrides line above
  const gcard = OVR.indexOf('.gcard {', OVR.indexOf('html body:not(#_)', OVR.indexOf('shared fitter (FIDS_FIT_RULES')));
  assert.ok(gcard > 0 && OVR.slice(gcard, OVR.indexOf('}', gcard)).includes("font-family: '" + face + "'"), '.gcard is in the board face');
  // the settings page: the first face offered, the usual of the Look, of the
  // label and of the font list
  assert.match(SETTINGS, new RegExp("var FONTS = \\[\\n(    //[^\\n]*\\n)*    \\{ group: 'Orion Nord', items: \\[\\n      \\{ value: '" + KEY + "', label: 'Orion Nord \\(the usual\\)'"));
  assert.match(SETTINGS, new RegExp("if \\(!key\\) return sayLabel\\(FONTS\\[0\\]\\.items, '" + KEY + "'\\);"));
  assert.match(SETTINGS, new RegExp("font: function \\(cfg\\) \\{ return cfg\\.font \\? String\\(cfg\\.font\\) : '" + KEY + "'; \\},"));
  assert.match(SETTINGS, new RegExp("if \\(!fontItem\\(font\\)\\) font = '" + KEY + "';"));
  // the Studio: the first letters, the usual of a board, the check-in screen
  assert.match(STUDIO_BOARD, new RegExp("const LETTERS = \\[\\n    \\{ label: 'Orion Nord', face: '" + face + "', cuts: \\[\\['" + KEY + "', "));
  assert.match(STUDIO_BOARD, new RegExp("\\? cfg\\.font : '" + KEY + "',"));
  assert.match(STUDIO_RENDER, new RegExp("CK_FONTS\\[pick\\] : CK_FONTS\\['" + KEY + "'\\];"));
});

test('the two stacks are the same in every table, AC Heritage with Orion Nord behind it', () => {
  const FS = stacks('var FIDS_FONT_STACKS = {');
  const APPROVED = stacks('var FIDS_APPROVED_FONT_STACKS = {');
  const CK = new Function('return ' + braceFrom(STUDIO_RENDER, STUDIO_RENDER.indexOf('const CK_FONTS = Object.freeze(') + 'const CK_FONTS = Object.freeze('.length, 'CK_FONTS'))();
  for (const k of ['orion-nord', 'ac-heritage']) {
    assert.equal(FS[k], APPROVED[k], k + ': the two tables of fids-core');
    assert.equal(CK[k], FS[k], k + ': the check-in screens of the Studio');
    assert.match(FS[k], /, -apple-system, BlinkMacSystemFont, sans-serif$/);
  }
  assert.equal(first(FS['orion-nord']), 'Orion Nord Text');
  assert.equal(FS['ac-heritage'].split("'")[1], 'AC Heritage 1965 Mixed');
  assert.equal(FS['ac-heritage'].split("'")[3], 'Orion Nord Text', 'a letter the 1965 face lacks is drawn in the board face');
  // the font.css variables say the same
  assert.match(FONT_CSS, /--font-orion-nord: +'Orion Nord Text', /);
  assert.match(FONT_CSS, /--font-ac-heritage: +'AC Heritage 1965 Mixed', 'Orion Nord Text', /);
  // both are names the board draws, and the old default is still one
  const served = new RegExp(/var FIDS_SERVED_FONT = (\/.+\/);/.exec(CORE)[1].slice(1, -1));
  for (const n of ['Orion Nord Text', 'Orion Nord Display', 'AC Heritage 1965 Mixed', 'Bricolage Grotesque']) assert.ok(served.test(n), n);
});

test('font.css: each family covers the weights 1 to 1000 once, from files that are there', () => {
  const faces = [...FONT_CSS.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((m) => m[1]);
  const of = (fam, style) => faces.filter((b) => b.includes("font-family:'" + fam + "'") && (b.includes('font-style:italic') ? 'italic' : 'normal') === style);
  for (const [fam, style] of [['Orion Nord Text', 'normal'], ['Orion Nord Text', 'italic'], ['Orion Nord Display', 'normal'], ['AC Heritage 1965 Mixed', 'normal']]) {
    const spans = of(fam, style).map((b) => {
      const m = /font-weight:\s*(\d+)\s+(\d+)\s*;/.exec(b);
      assert.ok(m, fam + ' ' + style + ': a weight range in ' + b);
      return [Number(m[1]), Number(m[2])];
    }).sort((a, b) => a[0] - b[0]);
    assert.ok(spans.length >= 1, fam + ' ' + style);
    assert.equal(spans[0][0], 1, fam + ' ' + style + ' starts at 1');
    for (let i = 1; i < spans.length; i++) assert.equal(spans[i][0], spans[i - 1][1] + 1, fam + ' ' + style + ': no gap, no overlap at ' + spans[i][0]);
    assert.equal(spans[spans.length - 1][1], 1000, fam + ' ' + style + ' ends at 1000');
  }
  for (const b of faces.filter((x) => /Orion Nord/.test(x))) {
    const url = /url\('\.\.\/([^']+)'\)/.exec(b)[1];
    assert.match(url, /^fonts\/orion-nord\/OrionNordHorizon191(Text|Display)-[A-Za-z]+\.woff2$/);
    assert.ok(fs.existsSync(path.join(PUB, url)), url);
  }
  // the private face: one file, never in the repository
  const ach = faces.filter((b) => b.includes("font-family:'AC Heritage 1965 Mixed'"));
  assert.equal(ach.length, 1);
  assert.match(ach[0], /src:url\('\.\.\/fonts\/AC-Heritage-1965-Mixed-3\.2\.woff2'\) format\('woff2'\)/);
  assert.ok(!fs.existsSync(path.join(PUB, 'fonts', 'AC-Heritage-1965-Mixed-3.2.woff2')));
  assert.doesNotMatch(ach[0], /font-synthesis/, 'not a descriptor of @font-face');
  // the two licence texts travel with the files
  for (const f of ['OFL.txt', 'Work-Sans-OFL.txt']) assert.match(read('fids-current', 'fonts', 'orion-nord', f), /SIL Open Font License, Version 1\.1/, f);
});

// _fidsMarkFace in a sandbox: an <html> and a document.fonts of its own.
function marker(fonts) {
  const attrs = {};
  const root = { setAttribute(k, v) { attrs[k] = String(v); }, removeAttribute(k) { delete attrs[k]; }, getAttribute(k) { return k in attrs ? attrs[k] : null; } };
  const ctx = { document: { documentElement: root, fonts }, Promise, String };
  vm.createContext(ctx);
  vm.runInContext(/^var FIDS_ORION_WEIGHTS = .+;$/m.exec(CORE)[0] + '\n' + fn('_fidsMarkFace') + ';this.mark = _fidsMarkFace;', ctx);
  return { mark: ctx.mark, attrs };
}
const tick = () => new Promise((r) => setImmediate(r));

test('the face is marked on the page: Orion Nord asks for its five weights at once', async () => {
  const asked = [];
  const { mark, attrs } = marker({ load: (f) => { asked.push(f); return Promise.resolve([]); }, forEach() {} });
  const FS = stacks('var FIDS_FONT_STACKS = {');
  assert.equal(mark(FS['orion-nord']), 'orion-nord');
  assert.equal(attrs['data-fids-face'], 'orion-nord');
  assert.deepEqual(asked, ["500 1em 'Orion Nord Text'", "700 1em 'Orion Nord Text'", "800 1em 'Orion Nord Text'", "700 1em 'Orion Nord Display'", "800 1em 'Orion Nord Display'"]);
  assert.equal(mark(FS.possibility), 'other');
  assert.equal(attrs['data-fids-face'], 'other');
  assert.equal(mark(FS['bricolage']), 'other');
  // no document: no throw
  const bare = { Promise, String };
  vm.createContext(bare);
  vm.runInContext(/^var FIDS_ORION_WEIGHTS = .+;$/m.exec(CORE)[0] + '\n' + fn('_fidsMarkFace') + ';this.mark = _fidsMarkFace;', bare);
  assert.equal(bare.mark(FS['orion-nord']), 'orion-nord');
});

test('AC Heritage is ready only once its private file has really loaded, never on an error', async () => {
  const FS = stacks('var FIDS_FONT_STACKS = {');
  // loaded
  let status = 'loaded';
  const loaded = marker({ load: () => Promise.resolve([]), forEach(cb) { cb({ family: '"AC Heritage 1965 Mixed"', status }); cb({ family: 'Orion Nord Text', status: 'loaded' }); } });
  assert.equal(loaded.mark(FS['ac-heritage']), 'ac-heritage');
  assert.equal(loaded.attrs['data-fids-face'], 'ac-heritage');
  assert.equal(loaded.attrs['data-fids-ach'], undefined, 'not before the file has answered');
  await tick(); await tick();
  assert.equal(loaded.attrs['data-fids-ach'], 'ready');
  // another face takes it away
  loaded.mark(FS['orion-nord']);
  assert.equal(loaded.attrs['data-fids-ach'], undefined);
  // the file refused (a preview host, another site): never ready
  status = 'error';
  const refused = marker({ load: () => Promise.resolve([]), forEach(cb) { cb({ family: 'AC Heritage 1965 Mixed', status }); } });
  refused.mark(FS['ac-heritage']);
  await tick(); await tick();
  assert.equal(refused.attrs['data-fids-ach'], undefined);
  const failed = marker({ load: () => Promise.reject(new Error('404')), forEach() {} });
  failed.mark(FS['ac-heritage']);
  await tick(); await tick();
  assert.equal(failed.attrs['data-fids-ach'], undefined);
  // the face changed before the file answered: not ready either
  const late = marker({ load: () => Promise.resolve([]), forEach(cb) { cb({ family: 'AC Heritage 1965 Mixed', status: 'loaded' }); } });
  late.mark(FS['ac-heritage']); late.mark(FS['orion-nord']);
  await tick(); await tick();
  assert.equal(late.attrs['data-fids-ach'], undefined);
  // every writer of the face marks it
  assert.match(fn('changeFont'), /_fidsMarkFace\(fam\)/);
  assert.match(fn('restoreFontChoice'), /if \(typeof _fidsMarkFace === 'function'\) _fidsMarkFace\(_stack\);/);
  assert.match(fn('applyAirportConfigToBoard'), /if \(typeof _fidsMarkFace === 'function'\) _fidsMarkFace\(_stack\);/);
});

// The flight line, with the real store and the real city tables.
function flightLines(ready, gateAirline, flight) {
  const attrs = ready ? { 'data-fids-ach': 'ready' } : {};
  const ctx = {
    BoardStrings: BS,
    document: { documentElement: { getAttribute: (k) => (k in attrs ? attrs[k] : null) } },
    window: { _gateCurrentAirline: gateAirline, _gateCurrentFlight: flight },
    String, Array
  };
  vm.createContext(ctx);
  vm.runInContext(table('const CITY = {').replace(/^const /, 'var ') + table('const CITY_FR = {').replace(/^const /, 'var ') +
    table('const AIRLINE_NAME = {').replace(/^const /, 'var ') + /^var HERITAGE_AC_FAMILY = .+;$/m.exec(CORE)[0] + '\n' +
    ['tc', 'airportCityNameSafe_v21877', '_heritageIsAirCanada', '_welcomeFlightCity', '_welcomeFlightLines', '_welcomeFlightLinesNow', '_welcomeCardEsc', '_welcomeFlightLineHtml'].map(fnTop).join('\n') +
    ';this.lines = _welcomeFlightLines; this.now = _welcomeFlightLinesNow; this.html = _welcomeFlightLineHtml;', ctx);
  // (answers of the sandbox, made plain for deepEqual)
  const plain = (f) => (...a) => JSON.parse(JSON.stringify(f(...a)));
  return { lines: plain(ctx.lines), now: plain(ctx.now), html: ctx.html };
}
const AC668 = { flight: 'AC 668', airline: 'AC', dest: 'Moncton', _locIata: 'YQM' };
const textOf = (line) => line.parts.map((p) => p.t + (p.k === 'w' || p.k === 'r' ? '' : ' ')).join('');

test('the flight line in all nine languages: airline, number and city in red, the store words around them', () => {
  const S = flightLines(true, 'AC', AC668);
  const lines = S.lines(AC668, BS.LANGS);
  assert.deepEqual(lines.map((l) => l.lang), [...BS.LANGS], 'one line per language');
  for (const line of lines) {
    const L = line.lang;
    const tpl = BS.bs('flightToCity', L), word = BS.bs('colFlight', L);
    const own = tpl.replace(/\{[A-Z]+\}/g, '').includes(word);
    // (the airline as the table writes it; the stylesheet sets it in capitals)
    const want = 'AIR CANADA ' + (own ? '' : word + ' ') + tpl.replace('{FLIGHT}', '668').replace('{CITY}', 'Moncton');
    assert.equal(textOf(line), want, L);
    // red: the airline, the number and the city, nothing else
    assert.deepEqual(line.parts.filter((p) => p.k === 'r' || p.k === 'al').map((p) => p.t).sort(), ['668', 'AIR CANADA', 'Moncton'].sort(), L + ': the red parts');
    for (const p of line.parts.filter((x) => x.k === 'w' || x.k === 'fw')) assert.ok(tpl.includes(p.t) || p.t === word, L + ': ' + p.t + ' is a store word');
  }
  // Japanese and Arabic hold their word for a flight in the line already
  for (const L of ['ja', 'ar']) assert.ok(!lines.find((l) => l.lang === L).parts.some((p) => p.k === 'fw'), L);
  // a city has its own name in a language that has one
  const london = { flight: 'AC 868', airline: 'AC', dest: 'London', _locIata: 'LHR' };
  const two = S.lines(london, ['en', 'fr']);
  assert.ok(two[0].parts.some((p) => p.k === 'r' && p.t === 'London'), 'en');
  assert.ok(two[1].parts.some((p) => p.k === 'r' && p.t === 'Londres'), 'fr');
  // the family: Jazz and Rouge too; never another airline, a flight with no
  // number or no city
  assert.match(S.lines({ flight: 'QK 8661', airline: 'QK', dest: 'Halifax', _locIata: 'YHZ' }, ['en'])[0].parts[0].t, /^AIR CANADA/);
  assert.ok(S.lines({ flight: 'RV 1700', airline: 'RV', dest: 'Toronto', _locIata: 'YYZ' }, ['en']).length === 1);
  assert.deepEqual(S.lines({ flight: 'PD 2294', airline: 'PD', dest: 'Ottawa', _locIata: 'YOW' }, ['en']), []);
  assert.deepEqual(S.lines({ flight: 'AC', airline: 'AC', dest: 'Moncton', _locIata: 'YQM' }, ['en']), []);
  assert.deepEqual(S.lines({ flight: 'AC 668', airline: 'AC', dest: '', _locIata: '' }, ['en']), []);
  assert.deepEqual(S.lines(null, ['en']), []);
});

test('the line is drawn as text, Arabic from the right with each red part kept whole', () => {
  const S = flightLines(true, 'AC', AC668);
  const [en, ar] = S.lines(AC668, ['en', 'ar']);
  const h = S.html(en);
  assert.match(h, /^<div class="gwc-fl-ln" lang="en"><span class="gwc-fl-al">AIR CANADA<\/span> <span class="gwc-fl-fw">Flight<\/span> /);
  assert.match(h, /<span class="gwc-fl-r">668<\/span>/);
  assert.match(h, /<span class="gwc-fl-r">Moncton<\/span>/);
  assert.doesNotMatch(h, /\{|roundel/, 'the roundel is drawn by the stylesheet, never in the text');
  const a = S.html(ar);
  assert.match(a, /^<div class="gwc-fl-ln" lang="ar" dir="rtl">/);
  assert.match(a, /<bdi><span class="gwc-fl-r">668<\/span><\/bdi>/);
  assert.match(a, /<bdi><span class="gwc-fl-al">AIR CANADA<\/span><\/bdi>/);
  // no store key is missing from any language
  for (const L of BS.LANGS) for (const k of ['flightToCity', 'colFlight']) assert.ok(BS.bs(k, L), k + ' in ' + L);
});

test('the Welcome card carries the line only once the 1965 face is ready, at a gate of that airline', () => {
  const lines = [{ lang: 'en' }, { lang: 'fr' }];
  assert.equal(flightLines(true, 'AC', AC668).now('AC', lines).length, 2);
  assert.deepEqual(flightLines(false, 'AC', AC668).now('AC', lines), [], 'the face not loaded: the card as before');
  assert.deepEqual(flightLines(true, 'WS', AC668).now('AC', lines), [], 'another airline at the gate');
  assert.deepEqual(flightLines(true, 'AC', AC668).now('QK', lines), [], 'the card of another code');
  assert.deepEqual(flightLines(true, 'PD', { flight: 'PD 2294', airline: 'PD', dest: 'Ottawa', _locIata: 'YOW' }).now('PD', lines), []);
  // the data of the card: the line only when there is one, so every other card is as before
  const data = fn('_welcomeCardData');
  assert.match(data, /lines: _welcomeCardLines\(frF\),/);
  assert.match(data, /var fl = \(typeof _welcomeFlightLinesNow === 'function'\) \? _welcomeFlightLinesNow\(code, d\.lines\) : \[\];\n  if \(fl && fl\.length\) d\.flightLines = fl;\n  return d;/);
  // the card: the greeting, the lines, the greeting; fitted to its height too
  const card = fn('_welcomeCardHtml');
  assert.match(card, /gwc gwc-fl gwc-pending/);
  assert.match(card, /_welcomeFlightLineHtml/);
  const fit = fn('_welcomeCardFitOne');
  assert.match(fit, /gwc-fl/);
  assert.match(fit, /scrollHeight > [a-zA-Z.]*clientHeight \+ 1/);
});

test('the archive card of Air Canada sets its line in the 1965 face; the stylesheets hold the rest', () => {
  assert.match(fn('_renderHeritageCard'), /if \(el\.classList\) el\.classList\.toggle\('hcard-ac-host', mark\.name === 'Air Canada'\);/);
  const kicker = OVR.indexOf('.hcard-ac-host .hcard-wrap .hcard-kicker');
  assert.ok(kicker > 0);
  const rule = OVR.slice(kicker, OVR.indexOf('}', kicker));
  assert.match(rule, /font-family: 'AC Heritage 1965 Mixed', 'Orion Nord Text', var\(--fids-script-fonts, /);
  assert.match(rule, /line-height: 1\.1 !important;/);
  // the Display cut on the gate number and the board title, under Orion Nord only
  assert.match(OVR, /html\[data-fids-face="orion-nord"\] body(:not\(#_\)){16} :is\(\.g8-r1-gate, \.fids-board-label\) \{\n  font-family: 'Orion Nord Display', 'Orion Nord Text', /);
  // AC Heritage as the whole board: its braces back (ss01), the date of the
  // clock in the board face
  assert.match(OVR, /html\[data-fids-face="ac-heritage"\] body(:not\(#_\)){16} \{\n  font-feature-settings: "ss01" 1;\n\}/);
  assert.match(FD, /html\[data-fids-face="ac-heritage"\] #fidsTable \{\n  font-feature-settings: "kern" 1, "liga" 1, "calt" 1, "ccmp" 1, "mark" 1, "mkmk" 1, "ss01" 1;/);
  // the time columns of a wider face, never on an upright board
  assert.match(FD, /html\[data-fids-face="orion-nord"\]:not\(\.fids-portrait\) #fidsTable colgroup col\.col-time,[^{]*\{ width: max\(clamp\(124px, 10vw, 178px\), calc\(clamp\(20px, 1\.7vw, 28px\) \* var\(--fids-tier-k, 1\) \* 5\.9\)\) !important; \}/);
  assert.match(FD, /html\[data-fids-face="ac-heritage"\]:not\(\.fids-portrait\) #fidsTable colgroup col\.col-time,[^{]*\{ width: max\(clamp\(124px, 10vw, 178px\), calc\(clamp\(20px, 1\.7vw, 28px\) \* var\(--fids-tier-k, 1\) \* 6\.8\)\) !important; \}/);
  assert.match(FD, /html\[data-fids-face="ac-heritage"\]:not\(\.fids-portrait\) #fidsTable colgroup col\.col-flight \{ width: clamp\(152px, 7\.7vw, 165px\) !important; \}/);
  // the roundel of the flight line: the 1965 face itself, only once it is ready
  assert.match(OVR, /html\[data-fids-ach="ready"\] body(:not\(#_\)){20} \.gwc\.gwc-fl \.gwc-fl-ln::before \{\n  content: '\\7B' !important;[^}]*font-family: 'AC Heritage 1965 Mixed' !important;\n  font-feature-settings: normal !important;/);
  // a late face refits the gate rail
  assert.match(CORE, /function _fidsGateFontRefit\(\) \{/);
});

test('a face changed on a running board, and the pieces that keep their own letters', () => {
  // the stretch of the board columns is worked out again for a new face
  assert.match(CORE, /\+ '\|' \+ \(de\.getAttribute\('data-fids-face'\) \|\| ''\);\n    if \(cols\[0\]\.__destColKey === key\) return;/);
  // the next flight at the gate gets its own Welcome card in the 1965 face
  assert.match(CORE, /var _flAt = html \? html\.indexOf\('class="gwc-fl-mid"'\) : -1;/);
  assert.match(CORE, /\+ \(_flAt > 0 \? '\|' \+ html\.substr\(_flAt, 1600\) : ''\);/);
  // an Air Canada archive card fading out keeps its title in the 1965 face
  assert.match(CORE, /if \(el3\.classList && el3\.classList\.contains\('hcard-ac-host'\)\) _old\.classList\.add\('hcard-ac-host'\);/);
  // ss01 of AC Heritage stays off the Fairmont ads and what the gate list strip
  // still has in Cabinet Grotesk (its times, days and lines have it back: 8)
  assert.match(OVR, /\n:root\[data-fids-face="ac-heritage"\] :is\(\.axr, \.gl-strip, \.gl-solo-apname\) \{\n  font-feature-settings: normal;\n\}/);
  // the narrow step of the gate caption closes up the letters of AC Heritage
  // alone: Orion Nord has its spacing in the letters (v24300)
  assert.match(OVR, /\nhtml\[data-fids-face="ac-heritage"\] body(:not\(#_\))+(:not\(\._\))+ \.g8-wrap \.gad-map-col-v2 \.v2-rc-shelf-illus \.v2-rc-acb-cap\.acb-narrow :is\(div, span, b\):not\(:lang\(ja\)\):not\(:lang\(zh\)\):not\(:lang\(ar\)\) \{\n  letter-spacing: -0\.06em !important;/);
  // under Orion Nord the step is the Medium weight, a little narrower, with the
  // letters as they are drawn
  assert.match(FONT_CSS, /html\[data-fids-face="orion-nord"\] body \.v2-rc-acb-cap\.acb-narrow :is\(div, span, b\):not\(:lang\(ja\)\):not\(:lang\(zh\)\):not\(:lang\(ar\)\) \{\n    font-weight: 500 !important;/);
  // and a light wordmark in that row gives up its side padding
  assert.match(OVR, /\.v2-rc-acb-cap\.acb-narrow img\.v2-rc-opby-logo\[data-op\]\[src="\/logos\/airlines\/canadian-regional\/aircanada-express-wordmark-light\.svg"\][^{]*\{\n  padding-left: 0 !important;\n  padding-right: 0 !important;\n\}/);
});

// ── 8. ORION NORD HORIZON 1.9.1 ────────────────────────────────────────────

// The tables of a woff2 file that are kept as they are in it.
const WOFF2_TAGS = ['cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post', 'cvt ', 'fpgm', 'glyf', 'loca', 'prep', 'CFF ', 'VORG', 'EBDT', 'EBLC', 'gasp', 'hdmx', 'kern', 'LTSH', 'PCLT', 'VDMX', 'vhea', 'vmtx', 'BASE', 'GDEF', 'GPOS', 'GSUB'];
function woff2(file) {
  const b = fs.readFileSync(file);
  assert.equal(b.toString('latin1', 0, 4), 'wOF2', file);
  let p = 48;
  const num = () => { let v = 0; for (;;) { const c = b[p++]; v = v * 128 + (c & 127); if (!(c & 128)) return v; } };
  const dir = [];
  for (let i = b.readUInt16BE(12); i > 0; i--) {
    const flags = b[p++];
    const tag = (flags & 63) === 63 ? b.toString('latin1', p, p += 4) : WOFF2_TAGS[flags & 63] || '';
    const len = num(), own = /^(glyf|loca)$/.test(tag) ? flags >> 6 !== 3 : flags >> 6 !== 0;
    dir.push({ tag, own, len: own ? num() : len });
  }
  const all = zlib.brotliDecompressSync(b.subarray(p, p + b.readUInt32BE(20)));
  const out = {};
  let at = 0;
  for (const t of dir) { if (!t.own) out[t.tag] = all.subarray(at, at + t.len); at += t.len; }
  return out;
}
const versionIn = (file) => {
  const n = woff2(file).name;
  for (let i = 0; i < n.readUInt16BE(2); i++) {
    const r = 6 + i * 12;
    if (n.readUInt16BE(r) !== 3 || n.readUInt16BE(r + 6) !== 5) continue;
    const at = n.readUInt16BE(4) + n.readUInt16BE(r + 10);
    return Buffer.from(n.subarray(at, at + n.readUInt16BE(r + 8))).swap16().toString('utf16le');
  }
  return '';
};

test('every file of Orion Nord is version 1.9.1, under names of its own, on the boards, in the app and on the settings page', () => {
  const at = (dir, css, re) => [dir, [...new Set([...css.matchAll(re)].map((m) => m[1]))].sort()];
  const APP = read('fids-current', 'app.html');
  const places = [
    at('fids-current/fonts/orion-nord', FONT_CSS, /url\('\.\.\/fonts\/orion-nord\/([^']+)'\)/g),
    at('fids-current/fonts/orion-nord', APP, /url\('fonts\/orion-nord\/([^']+)'\)/g),
    at('settings-site/public/fonts', read('settings-site', 'public', 'settings.css'), /url\(['"]?fonts\/(OrionNord[^'")]+)['"]?\)/g)
  ];
  assert.deepEqual(places.map((x) => x[1].length), [10, places[1][1].length, 4]);
  assert.ok(places[1][1].length >= 3, 'the app has faces of its own');
  for (const [dir, files] of places) {
    for (const f of files) {
      // a browser keeps the files of the settings page for a day, and a screen
      // may hold one of 1.5: a new version is a new name, so the two never mix
      assert.match(f, /^OrionNordHorizon191(Text|Display)-[A-Z][a-z]+\.woff2$/, dir);
      assert.equal(versionIn(path.join(ROOT, dir, f)), 'Version 1.901', dir + '/' + f);
    }
  }
  // and nothing of an older version is left behind, or lies there unused
  assert.deepEqual(fs.readdirSync(path.join(PUB, 'fonts', 'orion-nord')).filter((f) => f.endsWith('.woff2')).sort(), places[0][1]);
  assert.deepEqual(fs.readdirSync(path.join(ROOT, 'settings-site', 'public', 'fonts')).filter((f) => /^OrionNord.*\.woff2$/.test(f)).sort(), places[2][1]);
  // the settings page draws with the same letters as the boards
  for (const f of places[2][1]) assert.ok(fs.readFileSync(path.join(ROOT, places[2][0], f)).equals(fs.readFileSync(path.join(ROOT, places[0][0], f))), f);
  // digits of their own widths, and the equal ones behind tnum
  const t = woff2(path.join(PUB, 'fonts', 'orion-nord', 'OrionNordHorizon191Text-Bold.woff2'));
  assert.ok(t.GSUB.includes('tnum') && t.hmtx, 'the feature the rules below ask for');
});

// The rules of a stylesheet as [selector, body], comments out.
function rulesOf(css) {
  const out = [], bare = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of bare.matchAll(/([^{};]+)\{([^{}]*)\}/g)) out.push([m[1].trim().replace(/\s+/g, ' '), m[2].trim()]);
  return out;
}
// The @layer block of a file, and nothing around it.
function layerOf(src, where, name = 'orion-nord') {
  const head = new RegExp('@layer ' + name + '\\s*\\{', 'g');
  const at = src.search(head);
  assert.ok(at > 0, where + ' has the layer');
  assert.equal((src.match(head) || []).length, 1, where + ': one place');
  return rulesOf(braceFrom(src.slice(at).replace(/\/\*[\s\S]*?\*\//g, ''), 0, where).replace(/^[^{]*\{/, '').replace(/\}$/, ''));
}
const LAYER = layerOf(FONT_CSS, 'font.css');

test('only the face that is on is touched: every rule for it asks for Orion Nord on <html>', () => {
  for (const [where, rules] of [['font.css', LAYER], ['app.html', layerOf(read('fids-current', 'app.html'), 'app.html')]]) {
    assert.ok(rules.length >= 3, where);
    for (const [sel, body] of rules) {
      assert.match(sel, /^(html|:root)\[data-fids-face="orion-nord"\] body\b/, where + ': ' + sel.slice(0, 90));
      // one selector list, the face at the head of each member
      let depth = 0, top = [''];
      for (const c of sel) { if (c === '(') depth++; if (c === ')') depth--; if (c === ',' && !depth) top.push(''); else top[top.length - 1] += c; }
      for (const one of top) assert.match(one.trim(), /^(html|:root)\[data-fids-face="orion-nord"\] body\b/, where + ': ' + one.slice(0, 90));
      // !important in a layer is what holds over the !important of the boards
      for (const d of body.split(';').map((x) => x.trim()).filter(Boolean)) assert.match(d, /!important$/, where + ': ' + d);
      assert.doesNotMatch(body, /letter-spacing:\s*-/, where + ': nothing pulled together');
      assert.doesNotMatch(sel, /:has\(/);
    }
  }
  // the app is in Orion Nord until an airport has a face of its own, and says so
  const APP = read('fids-current', 'app.html');
  assert.match(APP, /<html lang="en" data-fids-face="orion-nord">/);
  assert.match(APP, /root\.setAttribute\('data-fids-face',fs\?'other':'orion-nord'\);/);
});

test('numbers that are read have their natural widths; numbers that change have one width and a little air', () => {
  const natural = LAYER.findIndex(([sel, body]) => /^font-variant-numeric: normal !important;?$/.test(body) && /body :where\(:not\(/.test(sel));
  const live = LAYER.findIndex(([, body]) => /font-variant-numeric: tabular-nums !important/.test(body));
  // the cells of 1.9.1 have their air inside: nothing is added, and nothing of the boards pulls them together
  const air = LAYER.findIndex(([sel, body]) => /\.num-live/.test(sel) && body.replace(/;$/, '') === 'letter-spacing: 0 !important');
  assert.ok(natural >= 0 && live > natural && air > live, 'the rule for the few after the rule for all');
  assert.equal(LAYER.filter(([, b]) => /tabular-nums/.test(b)).length, 1, 'one place asks for equal widths');
  // speed, height, distance and the minutes left (data-gtelem and its like),
  // the New Year countdown, the loading figure, the clock of the gate band
  // (measured in the next test), and the class for the rest
  const CHANGING = ['[data-gtelem]', '.ny-num', '.trf-alt', '.ocb-pct span', '#gateArrEta', '.v2-inbound-time', '.v2-fi-clock-val', '.num-live'];
  for (const k of CHANGING) assert.ok(LAYER[live][0].includes(k), k + ' keeps one width');
  for (const k of CHANGING.filter((x) => x !== '.ny-num')) assert.ok(LAYER[air][0].includes(k), k + ' is not pulled together');
  assert.match(LAYER[air][0], /:not\(:lang\(ar\)\)$/, 'Arabic letters stay joined');
  // .ny-num has more than that of its own already
  assert.match(OVR + read('fids-current', 'css', 'gate-display.css') + CORE + BAGS_AND_MORE, /\.ny-num\s*\{[^}]*letter-spacing:\s*\.0[3-9]/);
  // what a passenger reads is on neither list
  for (const k of ['.fids-cell-time', '.td-time', '.td-flight', '.fids-cell-flight', '.td-gate', '.fids-banner-time', '.b5-clock', '.b5-t', '.v2-fi-value', '.v2-fi-time', '.wxc-pt-temp', '.gc-bigt']) {
    assert.ok(!LAYER[live][0].includes(k) && !LAYER[air][0].includes(k), k + ' is read, not watched');
  }
  // the phone's gate card marks its minutes
  assert.equal((CORE.match(/class="num-live"|class="gate-inbound-eta num-live"/g) || []).length, 2);
});

// The clock of the gate band ends at the gate number, with the bar and the
// airport mark (or the code in letters) before it: a clock that changes its
// width at a new minute steps both sideways. Measured in a browser: the band
// as fids-core writes it, the stylesheets of gids.html, the font files.
test('at a new minute the airport mark and the bar beside the gate clock stay where they are', { timeout: 120000 }, async (t) => {
  // both bands, the silk one and the classic one, have their clock in the class
  assert.deepEqual(CORE.match(/<span class="[^"]*\bv2-fi-clock-val\b[^"]*"/g), ['<span class="v2-fi-clock-val octb-clock"', '<span class="v2-fi-clock-val"']);
  const { serve, browser, CHROME } = await import('./render/words.mjs');
  if (!CHROME) { t.skip('no Chrome or Chromium installed'); return; }
  const sheets = [...read('fids-current', 'gids.html').matchAll(/<link rel="stylesheet" href="(css\/[^"?]+)/g)].map((m) => m[1]);
  assert.ok(sheets.includes('css/font.css') && sheets.includes('css/display-overrides.css'));
  const band = (iata, inner) => `<div class="g8-wrap" style="position:relative;width:1680px;height:136px"><div class="g8-ap-${iata}"><div class="g8-r1 g8-r1-bg g8-r1-silk" style="position:relative;width:1680px;height:136px">${inner}</div></div></div>`;
  const silk = (iata, mark) => band(iata, '<div class="g8-r1-timebox g8-r1-timebox-silk octb-wrap octb-attached" style="position:absolute;top:0;right:var(--gate-rcw, 23%);bottom:0;box-sizing:border-box;display:flex;align-items:stretch;z-index:4;">'
    + `<div class="octb octb-tab octb-stack"><span class="octb-clockrow">${mark}<span class="octb-apsep" data-bar>|</span><span class="v2-fi-clock-val octb-clock">9:09PM</span></span><div class="octb-date">Sunday, December 27</div></div></div>`);
  const page = '<!DOCTYPE html><html lang="en" data-fids-face="orion-nord"><head><base href="/css/">' + sheets.map((h) => `<style>${read('fids-current', h)}</style>`).join('') + '</head><body>'
    + silk('YQM', '<span class="octb-apmark" data-mark></span>') + silk('YHZ', '<span class="octb-ap" data-mark>YHZ</span>')
    + band('YHZ', '<div class="g8-r1-timebox" style="position:absolute;top:0;right:360px;bottom:0;width:440px;display:flex;align-items:center;justify-content:center;"><span style="display:flex;align-items:baseline;gap:.34em;">'
      + '<span style="font-size:30px" data-mark>YHZ</span><span style="font-size:26px" data-bar>|</span><span class="v2-fi-clock-val" style="font-size:63px;font-weight:900;white-space:nowrap;">9:09PM</span></span></div>')
    + '</body></html>';
  const READ_AT = `(async () => {
    await Promise.all(['700', '900'].map((w) => document.fonts.load(w + " 57px 'Orion Nord Text'")));
    const left = (e) => e.getBoundingClientRect().left;
    const at = (times, natural) => [...document.querySelectorAll('.g8-wrap')].map((b) => times.map((time) => {
      const c = b.querySelector('.v2-fi-clock-val');
      c.style.cssText = c.style.cssText.replace(/font-variant-numeric[^;]*;?/, '');
      if (natural) c.style.setProperty('font-variant-numeric', 'normal', 'important');
      c.textContent = time;
      return [left(b.querySelector('[data-mark]')), left(b.querySelector('[data-bar]')), c.getBoundingClientRect().width];
    }));
    return { size: getComputedStyle(document.querySelector('.octb-clock')).fontSize, face: document.fonts.check("900 57px 'Orion Nord Text'"), one: at(['9:09PM', '9:10PM', '9:11PM', '9:47PM', '1:00PM']), two: at(['10:00PM', '10:11PM', '11:11PM', '12:44PM']), natural: at(['9:09PM', '9:11PM'], true) };
  })()`;
  const server = await serve();
  let got;
  try {
    const port = server.address().port, b = await browser(60);
    try {
      const { targetInfos } = await b.send('Target.getTargets');
      const { sessionId } = await b.send('Target.attachToTarget', { targetId: targetInfos.find((x) => x.type === 'page').targetId, flatten: true });
      const S = (m, p) => b.send(m, p, sessionId);
      await S('Emulation.setDeviceMetricsOverride', { width: 1680, height: 1050, deviceScaleFactor: 1, mobile: false });
      await S('Page.enable');
      // a plain text page of the checkout, for its origin: the fonts come from it
      const { frameId } = await S('Page.navigate', { url: `http://127.0.0.1:${port}/css/font.css` });
      await S('Page.setDocumentContent', { frameId, html: page });
      const r = await S('Runtime.evaluate', { expression: READ_AT, awaitPromise: true, returnByValue: true });
      assert.ok(!r.exceptionDetails, JSON.stringify(r.exceptionDetails || '').slice(0, 300));
      got = r.result.value;
    } finally { b.close(); }
  } finally { server.close(); }
  assert.equal(got.face, true, 'drawn in Orion Nord');
  assert.equal(got.size, '57.12px', 'the stylesheets of the gate are on: 3.4vw');
  assert.equal(got.one.length, 3, 'the mark, the code, the classic band');
  const spread = (rows, i) => Math.max(...rows.map((r) => r[i])) - Math.min(...rows.map((r) => r[i]));
  ['the mark of YQM', 'the code of YHZ', 'the classic band'].forEach((what, k) => {
    for (const rows of [got.one[k], got.two[k]]) {
      assert.ok(spread(rows, 0) < 0.1 && spread(rows, 1) < 0.1, what + ' moves with the minute: ' + JSON.stringify(rows));
    }
    // and the page would show it: with a width for each digit they do move
    assert.ok(spread(got.natural[k], 0) > 8 && spread(got.natural[k], 1) > 8, what + ': the measure sees the step ' + JSON.stringify(got.natural[k]));
  });
});

// The stylesheets of the boards, the ones with a page and a face of their own
// (tests/homepage, heritage) left out.
const CSS_DIR = path.join(PUB, 'css');
const OWN_PAGES = new Set(['home.css', 'hotel-ads.css', 'heritage-board.css', 'studio.css', 'entry.css', 'menu.css']);
const BOARD_CSS = fs.readdirSync(CSS_DIR).filter((f) => f.endsWith('.css') && !OWN_PAGES.has(f));
var BAGS_AND_MORE = BOARD_CSS.map((f) => read('fids-current', 'css', f)).join('\n');

test('no letter is pulled together under Orion Nord: every squeeze of the boards is taken away, the gate rail first', () => {
  const none = LAYER.find(([, body]) => /^letter-spacing: 0 !important;?$/.test(body));
  assert.ok(none, 'the rule that takes the squeeze away');
  // the left rail (flight, city, times), the lines beside the aircraft and the belt screen
  for (const k of ['.v2-fi-value', '.v2-fi-title', '.v2-rc-fi-tlbl', '.v2-rc-fi-tval', '.b5-clock', '.b5-disc', '.b5-chip', '.b5-welcome', '.fids-banner-time', '.fids-board-label']) assert.match(none[0], new RegExp('\\' + k + '(?![\\w-])'), k);
  assert.match(none[0], /\[style\*="letter-spacing:-"\], \[style\*="letter-spacing: -"\]/, 'and one written on the element by a script');
  // the pieces in a face of their own keep what their face asks for
  for (const k of ['.gl-strip *', '.gl-gc *', '.axr *', '.hlc *']) assert.ok(none[0].slice(none[0].lastIndexOf(':not(')).includes(k), k);
  // a value of the rail stops short of the edge of its tile
  const edge = LAYER.find(([sel]) => /\.v2-fi-textcol \.v2-fi-value$/.test(sel));
  assert.match(edge[0], /:is\(\.gad-aircraft-col, \.g8-board-info-row\)/, 'the rail and the tiles over a boarding sign');
  assert.match(edge[1], /^max-width: calc\(100% - clamp\(9px, \.8vw, 15px\)\) !important;?$/);

  // THE COMPLETE LIST. Every rule of the boards with a negative spacing is
  // taken away above, or drawn by no page, or named here with the reason it stays.
  const STAYS = {
    'gl-time': 'taken away by the rule of the strip (the test after this one)', 'gl-gc-flight': 'Cabinet Grotesk', 'gl-solo-clock': 'Cabinet Grotesk',
    'v2-fi-orb-code': 'the letters of a carrier in the round mark of a notice',
    'hlc-title': 'the hotel list: a face of its own', 'bidsv2-carousel-number': 'the old belt screen: a face of its own',
    'wxc-hi': 'the thin weather figures: a face of their own', 'wxc-ht': 'as wxc-hi', 'wxc-lo': 'as wxc-hi',
    'g8-r1-gate': 'a later rule opens it by a pixel', 'g8-city-code': 'a later rule opens it', 'g8-iata': 'a later rule opens it'
  };
  const pages = fs.readdirSync(PUB).filter((f) => f.endsWith('.html')).map((f) => read('fids-current', f)).join('\n')
    + fs.readdirSync(path.join(PUB, 'js')).filter((f) => f.endsWith('.js')).map((f) => read('fids-current', 'js', f)).join('\n');
  const drawn = (c) => new RegExp('(?<![\\w-])' + c + '(?![\\w-])').test(pages);
  const left = [];
  for (const f of BOARD_CSS) {
    for (const [sel, body] of rulesOf(read('fids-current', 'css', f))) {
      if (!/letter-spacing:\s*-(?!0(\.0+)?(em|px)?\s*[;!}]|0*\.00[0-5]\d*em)/.test(body)) continue;
      if (/data-fids-face="ac-heritage"/.test(sel) && !/data-fids-face="orion-nord"/.test(sel)) continue;
      if (none[0].includes(sel)) continue;
      const classes = [...sel.replace(/:not\([^)]*\)/g, '').matchAll(/\.([a-zA-Z][\w-]*)/g)].map((m) => m[1]);
      if (!classes.length) { left.push(f + ': ' + sel.slice(-120)); continue; }
      if (classes.some((c) => new RegExp('\\.' + c + '(?![\\w-])').test(none[0]) || STAYS[c])) continue;
      if (!drawn(classes[classes.length - 1])) continue;
      left.push(f + ': ' + sel.slice(-120) + ' {' + (/letter-spacing:[^;]*/.exec(body) || [''])[0] + '}');
    }
  }
  assert.deepEqual([...new Set(left)], []);
});

// v24303 - the airport code in the round badge (YYZ beside Toronto) named AC Nord whatever the board was drawn in.
test('the airport code in the round badge is drawn in the face of the board, and the fitter keeps it inside', () => {
  const rules = BOARD_CSS.flatMap((f) => rulesOf(read('fids-current', 'css', f))).filter(([sel]) => /\.v2-fi-orbcode(?![\w-])/.test(sel));
  const faces = rules.filter(([, body]) => /font-family:/.test(body));
  assert.equal(faces.length, 1, 'one rule names its face');
  assert.match(faces[0][1], /font-family: var\(--font-primary\) !important;/);
  assert.match(faces[0][1], /letter-spacing: 0 !important;/);
  assert.match(CORE, /\{ sel: '\.v2-fi-orbcode', box: '\.v2-fi-icon-badge', lines: 1 \}/);
});

// v24301 - LATER AT THIS GATE IN THE FACE OF THE BOARD, AND THE EDGE OF THE
// GATE TILES. The strip named Cabinet Grotesk for its times, its days and the
// line under them whatever the board was drawn in. Measured in a browser: the
// markup as fids-core writes it, the stylesheets of gids.html, each face.
const HERITAGE = layerOf(FONT_CSS, 'font.css', 'ac-heritage');
const STRIP = '.gl-strip :is(.gl-time, .gl-day-w, .gl-sub)';

test('the rules for AC Heritage ask for AC Heritage on <html>, and the rail has the margin it has under Orion Nord', () => {
  for (const [sel, body] of HERITAGE) {
    assert.match(sel, /^html\[data-fids-face="ac-heritage"\] body\b/);
    assert.doesNotMatch(sel, /:has\(|\], |,\s*html/);
    for (const d of body.split(';').map((x) => x.trim()).filter(Boolean)) assert.match(d, /!important$/, d);
  }
  const edge = (rules) => rules.find(([sel]) => /:is\(\.gad-aircraft-col, \.g8-board-info-row\) \.v2-fi-textcol \.v2-fi-value$/.test(sel));
  assert.ok(edge(HERITAGE));
  assert.equal(edge(HERITAGE)[1], edge(LAYER)[1], 'one margin for both faces');
  // the strip: the board's own stack (its script faces with it), in both faces
  const strip = (rules) => rules.find(([sel]) => sel.endsWith(' body ' + STRIP));
  assert.match(strip(LAYER)[1], /font-family: var\(--font-primary\) !important;/);
  assert.match(strip(LAYER)[1], /font-variant-numeric: normal !important;/);
  assert.match(strip(HERITAGE)[1], /font-family: var\(--font-primary\) !important;/);
  assert.match(strip(HERITAGE)[1], /font-feature-settings: "ss01" 1 !important;/);
});

test('the strip Later at this gate is drawn in the face of the board, its digits apart; other faces keep what they had', { timeout: 120000 }, async (t) => {
  const { serve, browser, CHROME } = await import('./render/words.mjs');
  if (!CHROME) { t.skip('no Chrome or Chromium installed'); return; }
  const sheets = [...read('fids-current', 'gids.html').matchAll(/<link rel="stylesheet" href="(css\/[^"?]+)/g)].map((m) => m[1]);
  // the markup is the one of _gateLaterSlotHtml
  for (const k of ['<span class="gl-time">', '<span class="gl-day" data-day-offset="', '<span class="gl-day-w">', '<div class="gl-sub">', '<span class="gl-fl">']) assert.ok(fn('_gateLaterSlotHtml').includes(k), k);
  const page = '<!DOCTYPE html><html lang="en"><head><base href="/css/">' + sheets.map((h) => `<style>${read('fids-current', h)}</style>`).join('') + '</head><body>'
    + '<div class="g8-wrap" style="position:relative;width:1680px;height:1050px"><div class="gad-media-col gl-on" style="position:absolute;left:390px;top:140px;width:900px;height:900px"><div class="gl-strip" style="--gl-v:84px"><div class="gl-card"><div class="gl-body"><div class="gl-list"><div class="gl-slot">'
    + '<div class="gl-top"><span class="gl-time">12:00pm</span><span class="gl-day"><span class="gl-day-w" lang="en">Tomorrow</span></span></div><div class="gl-sub"><span class="gl-fl">AC7993</span></div></div></div></div></div></div></div>'
    + '<div class="gad-aircraft-col" style="width:300px"><div class="v2-fi-row"><div class="v2-fi-textcol" style="width:266px"><div class="v2-fi-value">AC1983</div></div></div></div></div></body></html>';
  const FS = stacks('var FIDS_FONT_STACKS = {');
  const READ_IT = `(() => {
    const stacks = ${JSON.stringify({ 'orion-nord': FS['orion-nord'], 'ac-heritage': FS['ac-heritage'], other: FS.possibility })}, out = {};
    for (const [face, stack] of Object.entries(stacks)) {
      document.documentElement.setAttribute('data-fids-face', face);
      document.body.style.setProperty('--font-primary', stack);
      out[face] = {};
      for (const k of ['.gl-time', '.gl-day-w', '.gl-sub']) {
        const c = getComputedStyle(document.querySelector(k)), px = parseFloat(c.fontSize);
        out[face][k] = [c.fontFamily.split(',')[0].replace(/"/g, ''), Math.round((parseFloat(c.letterSpacing) || 0) / px * 1000) / 1000, c.fontVariantNumeric];
      }
      document.querySelector('.gl-strip').style.setProperty('--gl-k', '.6', 'important');
      out[face].line = parseFloat(getComputedStyle(document.querySelector('.gl-sub')).fontSize);
      document.querySelector('.gl-strip').style.removeProperty('--gl-k');
      out[face].edge = getComputedStyle(document.querySelector('.v2-fi-value')).maxWidth;
      // at the foot of the scale of the strip: the day under its time
      document.querySelector('.gl-strip').classList.add('gl-low');
      const box = (k) => document.querySelector(k).getBoundingClientRect();
      out[face].low = box('.gl-day').top >= box('.gl-time').bottom - 1 && Math.abs(box('.gl-day').left - box('.gl-time').left) < 1;
      document.querySelector('.gl-slot').classList.add('gl-moved');
      out[face].moved = getComputedStyle(document.querySelector('.gl-top')).flexDirection;
      document.querySelector('.gl-slot').classList.remove('gl-moved');
      document.querySelector('.gl-strip').classList.remove('gl-low');
      out[face].beside = box('.gl-day').left > box('.gl-time').right;
    }
    return out;
  })()`;
  const server = await serve();
  let got;
  try {
    const port = server.address().port, b = await browser(61);
    try {
      const { targetInfos } = await b.send('Target.getTargets');
      const { sessionId } = await b.send('Target.attachToTarget', { targetId: targetInfos.find((x) => x.type === 'page').targetId, flatten: true });
      const S = (m, p) => b.send(m, p, sessionId);
      await S('Emulation.setDeviceMetricsOverride', { width: 1680, height: 1050, deviceScaleFactor: 1, mobile: false });
      await S('Page.enable');
      const { frameId } = await S('Page.navigate', { url: `http://127.0.0.1:${port}/css/font.css` });
      await S('Page.setDocumentContent', { frameId, html: page });
      const r = await S('Runtime.evaluate', { expression: READ_IT, returnByValue: true });
      assert.ok(!r.exceptionDetails, JSON.stringify(r.exceptionDetails || '').slice(0, 300));
      got = r.result.value;
    } finally { b.close(); }
  } finally { server.close(); }
  const ON = 'Orion Nord Text', AH = 'AC Heritage 1965 Mixed', CG = 'Cabinet Grotesk Bold';
  assert.deepEqual(got['orion-nord']['.gl-time'], [ON, 0, 'normal'], 'natural widths, nothing pulled together');
  assert.deepEqual(got['orion-nord']['.gl-day-w'], [ON, 0, 'normal']);
  assert.deepEqual(got['orion-nord']['.gl-sub'], [ON, 0, 'normal']);
  assert.deepEqual(got['ac-heritage']['.gl-time'], [AH, -0.02, 'normal'], 'two zeros stay apart');
  assert.deepEqual(got['ac-heritage']['.gl-day-w'], [AH, 0, 'normal']);
  assert.deepEqual(got['ac-heritage']['.gl-sub'], [AH, 0, 'normal']);
  assert.deepEqual(got.other['.gl-time'], [CG, -0.03, 'normal'], 'the other faces as before');
  assert.deepEqual(got.other['.gl-day-w'], [CG, 0, 'normal']);
  assert.deepEqual(got.other['.gl-sub'], [CG, 0, 'normal']);
  // the wide face: the line under a time does not come down all the way with it
  assert.ok(got['ac-heritage'].line >= 16.7 && got['ac-heritage'].line <= 16.9, String(got['ac-heritage'].line));
  assert.ok(got['orion-nord'].line < 14 && got.other.line < 14, 'the scale of the strip, as before');
  // an upright gate: the day under its time in these two faces, and only at the
  // foot of the scale; the new gate of a flight that moved stays on its row
  for (const [face, low] of [['orion-nord', true], ['ac-heritage', true], ['other', false]]) {
    assert.equal(got[face].low, low, face);
    assert.equal(got[face].moved, 'row', face);
    assert.equal(got[face].beside, true, face);
  }
  // and the tiles of the rail
  assert.equal(got['ac-heritage'].edge, got['orion-nord'].edge);
  assert.match(got['ac-heritage'].edge, /^calc\(100% - 13\.44px\)$/);
  assert.notEqual(got.other.edge, got['ac-heritage'].edge);
});

test('an upright gate: a destination too long for one line at the smallest size takes two, whole, inside the margin of its tile', { timeout: 120000 }, async (t) => {
  // v24301. The margin (above) took 9px from a name that was already at the
  // floor on one line, and its box cut the last letter: "Îles-de-la-Madelein".
  // The fitter kept one line because it counts the lines by their glyph boxes,
  // and in a tall face at the line height of a name two of those overlap.
  const { serve, browser, CHROME } = await import('./render/words.mjs');
  if (!CHROME) { t.skip('no Chrome or Chromium installed'); return; }
  const sheets = [...read('fids-current', 'gids.html').matchAll(/<link rel="stylesheet" href="(css\/[^"?]+)/g)].map((m) => m[1]);
  // the 1965 face is not in the repository: a repository face with its width
  // and with letter boxes as tall as its own (1.4 of the size)
  const face = '@font-face{font-family:"Tall Test";src:url("/fonts/orion-nord/OrionNordHorizon191Text-Bold.woff2") format("woff2");font-weight:1 1000;size-adjust:104%;ascent-override:100%;descent-override:35%;line-gap-override:0%}';
  const page = '<!DOCTYPE html><html lang="en" data-fids-face="ac-heritage"><head><base href="/css/">' + sheets.map((h) => `<style>${read('fids-current', h)}</style>`).join('') + `<style>${face}</style></head><body style="--font-primary:'Tall Test'">`
    + '<div class="g8-wrap"><div class="gad-aircraft-col" style="width:240px"><div class="v2-flightinfo-block"><div class="v2-fi-row" style="height:291px"><div class="v2-fi-textcol" style="display:block!important;width:154px!important;min-width:0!important;max-width:none!important;flex:none!important;padding:0!important"><div class="v2-fi-value v2-fi-dest" style="font-family:\'Tall Test\' !important"></div></div></div></div></div></div></body></html>';
  const LONG = ['Îles-de-la-Madeleine', 'Manley Hot Springs', 'Santiago del Estero', 'Santiago de Compostela', 'King Khaled Military City', 'Klagenfurt am Wörthersee'];
  const ONE = ['Toronto', 'Charlottetown'];
  const FIT = ['fidsFitFloor', '_fxRects', '_fxClip', '_fxInner', '_fxMeasure', '_fxSearch', '_fxBrkClear', '_fxBreakSeps', '_apSubOff'].map(fnTop).join('\n')
    + (/^var _FX_EPS = [\d.]+;$/m.exec(CORE) || [''])[0] + '\n'
    + CORE.slice(CORE.indexOf('  function _textOverflowsFractionally(el) {'), CORE.indexOf('  function _plateInset('));
  const READ_IT = `(async () => {
    ${FIT}
    await document.fonts.load('900 20px "Tall Test"'); await document.fonts.ready;
    const el = document.querySelector('.v2-fi-dest'), tc = el.parentElement, out = { floor: Math.ceil(fidsFitFloor()), names: {} };
    for (const name of ${JSON.stringify(LONG.concat(ONE))}) {
      el.textContent = name;
      _boxAssign(el, tc.clientWidth, 220, Infinity);
      const g = document.createRange(); g.selectNodeContents(el);
      const rs = [...g.getClientRects()], px = parseFloat(getComputedStyle(el).fontSize), box = el.getBoundingClientRect();
      out.names[name] = { px, lines: new Set(rs.map((r) => Math.round(r.top))).size, over: Math.max(...rs.map((r) => r.right)) - box.right, edge: tc.getBoundingClientRect().right - box.right, tall: rs[0].height / px };
    }
    return out;
  })()`;
  const server = await serve();
  let got;
  try {
    const port = server.address().port, b = await browser(61);
    try {
      const { targetInfos } = await b.send('Target.getTargets');
      const { sessionId } = await b.send('Target.attachToTarget', { targetId: targetInfos.find((x) => x.type === 'page').targetId, flatten: true });
      const S = (m, p) => b.send(m, p, sessionId);
      await S('Emulation.setDeviceMetricsOverride', { width: 1080, height: 1920, deviceScaleFactor: 1, mobile: false });
      await S('Page.enable');
      const { frameId } = await S('Page.navigate', { url: `http://127.0.0.1:${port}/css/font.css` });
      await S('Page.setDocumentContent', { frameId, html: page });
      const r = await S('Runtime.evaluate', { expression: READ_IT, returnByValue: true, awaitPromise: true });
      assert.ok(!r.exceptionDetails, JSON.stringify(r.exceptionDetails || '').slice(0, 300));
      got = r.result.value;
    } finally { b.close(); }
  } finally { server.close(); }
  assert.equal(got.floor, 15);
  for (const [name, n] of Object.entries(got.names)) {
    const say = name + ' ' + JSON.stringify(n);
    assert.ok(n.tall > 1.3, 'the test face is the one drawn, with tall letter boxes: ' + say);
    assert.ok(n.edge > 8.9, 'the margin of the tile: ' + say);
    assert.ok(n.over <= 0.5, 'no letter cut: ' + say);
    assert.equal(n.lines, LONG.includes(name) ? 2 : 1, say);
    assert.ok(n.px >= got.floor, 'never under the floor: ' + say);
  }
});

test('a line beside the aircraft is not left on two lines, broken inside its place, when a slightly smaller size holds it', () => {
  const fit = CORE.slice(CORE.indexOf('A SECOND LINE IS NOT KEPT FOR NOTHING'), CORE.indexOf('A LONE PAIR TAKES TWO LINES WHEN'));
  assert.match(fit, /if \(!ln\.classList\.contains\('fx-wrap'\)\) return;/, 'only a line its guard has wrapped');
  assert.match(fit, />= Math\.max\(fidsFitFloor\(\), px \* 0\.8\)\) \{/, 'over the readable floor, and no more than a fifth smaller');
  assert.match(fit, /ln\.classList\.add\('fx-wrap'\);\n\s*ln\.style\.setProperty\('white-space', ws \|\| 'normal', 'important'\);/, 'a longer one keeps its two lines');
  // measured with the name of the airport off, as the pass sizes its lines
  assert.ok(CORE.indexOf('_apSubOff(sb, true); sb.style.removeProperty') < CORE.indexOf('A SECOND LINE IS NOT KEPT FOR NOTHING'));
});

test('the tails of g, j, p, q and y are drawn on the destination card of a gate', () => {
  // AC Heritage needs no rule: its letter boxes are tall, and its tails end inside the line box
  const css = fs.readFileSync(path.join(__dirname, '..', 'fids-current', 'css', 'font.css'), 'utf8');
  const rule = 'html[data-fids-face="orion-nord"] body :is(.gad-aircraft-col, .g8-board-info-row) .v2-fi-textcol .v2-fi-value.v2-fi-dest {';
  const at = css.indexOf(rule);
  assert.ok(at > 0 && /^\s*overflow: visible !important;/.test(css.slice(at + rule.length)),
    'the destination clips at its own line box, and Calgary loses its tails');
});
