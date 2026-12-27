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
//   7. the archive card line and the rules of the stylesheets.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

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
    assert.match(url, /^fonts\/orion-nord\/OrionNord(Text|Display)-[A-Za-z]+\.woff2$/);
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
  // ss01 of AC Heritage stays off the Fairmont ads and the gate list strip
  assert.match(OVR, /html\[data-fids-face="ac-heritage"\] body(:not\(#_\)){16} :is\(\.axr, \.gl-strip\) \{\n  font-feature-settings: normal;\n\}/);
  // the narrow step of the gate caption closes up the letters under both faces
  assert.match(OVR, /:is\(html\[data-fids-face="orion-nord"\], html\[data-fids-face="ac-heritage"\]\) body(:not\(#_\))+(:not\(\._\))+ \.g8-wrap \.gad-map-col-v2 \.v2-rc-shelf-illus \.v2-rc-acb-cap\.acb-narrow :is\(div, span, b\):not\(:lang\(ja\)\):not\(:lang\(zh\)\):not\(:lang\(ar\)\) \{\n  letter-spacing: -0\.06em !important;/);
  // and a light wordmark in that row gives up its side padding
  assert.match(OVR, /\.v2-rc-acb-cap\.acb-narrow img\.v2-rc-opby-logo\[data-op\]\[src="\/logos\/airlines\/canadian-regional\/aircanada-express-wordmark-light\.svg"\][^{]*\{\n  padding-left: 0 !important;\n  padding-right: 0 !important;\n\}/);
});
