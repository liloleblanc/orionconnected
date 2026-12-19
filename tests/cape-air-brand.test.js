'use strict';

// ══════════════════════════════════════════════════════════════════════════
// CAPE AIR (9K) HAS ITS OWN EMBLEM, LETTERING AND COLOURS
//
// The boards knew the airline by name only: its rows and its belt drew a
// monogram, its orbs printed the letters 9K and its gate wore the stand-in
// blue. An emblem and a lettering were supplied for the boards
// (docs/assets/airline-mark-sources.md) and are used as they came:
//   · the emblem, a big blue gull and a small white gull on light blue, with
//     the line "We're your wings." under them. Only editor attributes and an
//     off-artboard copy of the lettering are left out of the public copy.
//   · the tile, /logos/airline-tiles/KAP.svg: the same file with its line of
//     words removed, the two gulls set at 0.9 of their size about the centre
//     of the circle that holds them, so the round orb keeps the wing tips.
//   · the lettering, the name and its registered mark, in its blue for light
//     grounds and in white for dark grounds, one frame for both.
// The whole emblem is drawn on the map hold alone: it is the one surface
// large enough to read the line (its capitals 16 px tall at 305 px), and it
// never turns. The countdown and the boarding strip turn their mark like a
// coin, so the line would read mirrored there: they draw the gulls.
// ══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const CORE = read('fids-current/js/fids-core.js');
const SHARED = read('fids-current/js/shared-names.js');
const APP = (() => { const win = {}; vm.runInNewContext(SHARED, { window: win }); return JSON.parse(JSON.stringify(win)); })();
const COLORS = read('fids-current/data/airline-colors.js');
const GEN = require(path.join(ROOT, 'scripts/orbs/tile-grounds.js'));
const DIR = 'fids-current/logos/airlines/us-regional/';
const TILE = read('fids-current/logos/airline-tiles/KAP.svg');
const EMBLEM = read(DIR + 'cape-air-emblem.svg');
const shapes = (s) => (s.match(/<path [^>]*\/>/g) || []);
const lum = (hex) => { const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4))); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

test('the emblem: the supplied drawing, its line of words included, with no editor attributes and no copy off its artboard', () => {
  assert.match(EMBLEM, /^<svg [^>]*viewBox="0 0 200 200"/);
  assert.doesNotMatch(EMBLEM, /vectornator|<clipPath|<text|<style|<image|<script|<metadata|class=/i);
  assert.equal(shapes(EMBLEM).length, 14, 'the ground, the eleven shapes of the big gull, the small gull and the line');
  assert.match(shapes(EMBLEM)[0], /^<path d="M0 0L200 0L200 200L0 200L0 0Z" fill="#a6d5ec"/, 'the light blue ground first');
  // the lettering the editor left above the artboard (y from -117 to -52) is not in the public copy
  assert.ok(!EMBLEM.includes('d="M147.918-117.443') && !EMBLEM.includes('d="M169.79-72.1067'));
  assert.ok(EMBLEM.includes('d="M33.8377 177.685'), 'the line of words');
  assert.deepEqual([...new Set(EMBLEM.match(/fill="#[0-9a-f]{6}"/gi))].sort(), ['fill="#1f4fa2"', 'fill="#a6d5ec"', 'fill="#ffffff"']);
});

test('the tile: the same shapes byte for byte, the line of words removed, the gulls inside the round orb', () => {
  assert.match(TILE, /^<svg [^>]*viewBox="0 0 200 200"/);
  assert.doesNotMatch(TILE, /vectornator|<clipPath|<text|<style|<image|<script|<metadata|class=/i);
  const t = shapes(TILE), e = shapes(EMBLEM);
  assert.equal(t.length, 13, 'the ground, the eleven shapes of the big gull and the small gull');
  assert.equal(t[0], e[0], 'the ground first, untransformed');
  for (const p of t) assert.ok(e.includes(p), 'every shape as supplied: ' + p.slice(0, 40));
  assert.ok(!TILE.includes('d="M33.8377 177.685'), 'no line of words: at orb size it could not be read');
  // one group, one placement: about the centre of the circle that holds both gulls, at 0.9
  const g = TILE.match(/<g transform="([^"]*)">/g) || [];
  assert.deepEqual(g, ['<g transform="translate(100 100) scale(0.9) translate(-130.91 -94.78)">']);
  assert.ok(TILE.indexOf(g[0]) > TILE.indexOf(t[0]), 'the ground is outside the group');
  // measured with the sampler the orb tables are made with (curves flattened, not control points):
  // the farthest point of either gull is inside 95 per cent of the radius of the orb
  const m = GEN.build(TILE);
  let far = 0;
  m.shapes.slice(1).forEach((s) => s.polys.forEach((p) => p.forEach((q) => { far = Math.max(far, Math.hypot(q[0] - 100, q[1] - 100)); })));
  assert.ok(far <= 0.95 * 100 && far > 0.9 * 100, 'the farthest point at ' + (far / 100).toFixed(4) + ' of the radius');
  assert.equal(GEN.rimGround(TILE), '#A6D5EC', 'one ground round the rim the orb crops');
});

test('the lettering: one frame, the same two shapes, its blue for light grounds and white for dark', () => {
  const dark = read(DIR + 'cape-air-wordmark-dark.svg'), light = read(DIR + 'cape-air-wordmark-light.svg');
  const frame = (s) => /viewBox="([^"]+)"/.exec(s)[1];
  assert.equal(frame(dark), '-13.1552 -117.716 187.566 65.5979');
  assert.equal(frame(light), frame(dark));
  const geom = (s) => (s.match(/ d="[^"]+"/g) || []);
  assert.equal(geom(dark).length, 2, 'the name and its registered mark');
  assert.deepEqual(geom(light), geom(dark), 'the same letters');
  assert.deepEqual([...new Set(dark.match(/#[0-9a-f]{6}/gi))], ['#1f4fa2']);
  assert.deepEqual([...new Set(light.match(/#[0-9a-f]{6}/gi))], ['#FFFFFF'], 'white lettering, nothing behind it');
  for (const s of [dark, light]) assert.doesNotMatch(s, /vectornator|<text|<style|<image|<rect|<script|class=/i);
});

test('every surface reaches the art: rows, belt, orbs, the map hold, the app', () => {
  assert.match(CORE, /\n  '9K':'KAP',   \/\/ Cape Air/, 'IATA_TO_TILE_ICAO');
  assert.match(CORE, /\n        '9K':  '\/logos\/airline-tiles\/KAP\.svg',\n/, 'AIRLINE_EMBLEM_FILES: the tile, so the orb draws it whole and never inks it white');
  assert.match(CORE, /\n  '9K': '\/logos\/airline-tiles\/KAP\.svg',/, 'IATA_TO_EMBLEM: the same file for the rows and the belt');
  assert.match(CORE, /\n  '9K':'cape-air',  \/\/ Cape Air/, 'IATA_TO_WORDMARK');
  assert.ok(CORE.includes("'cape-air-wordmark-light.svg':'airlines/us-regional', 'cape-air-wordmark-dark.svg':'airlines/us-regional',"), 'LOGO_SUBFOLDER');
  assert.match(CORE, /\n    '9K': '\/logos\/airlines\/us-regional\/cape-air-emblem\.svg'\n  \};/, 'the map hold draws the whole emblem');
  assert.match(CORE, /'\/logos\/airlines\/us-regional\/cape-air-emblem\.svg': \{ ground: '#A6D5EC' \}/, 'its ground, for the rules of the card');
  // the marks that turn like a coin, and the small plate, draw the gulls: no table of theirs names the whole emblem
  const table = (marker) => { const a = CORE.indexOf(marker); assert.ok(a >= 0, marker); return CORE.slice(a, CORE.indexOf('}', a)); };
  for (const m of ['window._BW_EMBLEM = {', 'window._CD_MARK = {', 'var _HOLD_MARK = {']) assert.ok(!/'9K'|cape-air-emblem/.test(table(m)), m);
  assert.equal((CORE.match(/cape-air-emblem\.svg/g) || []).length, 2, 'named twice: the map hold and its ground');
  assert.match(CORE, /\n  '9K':  'Cape Air: [^'\n]+',\n/, 'the Welcome card: its white lettering alone');
  assert.equal(APP.FIDS_SHARED_TILE['9K'], '/logos/airline-tiles/KAP.svg', 'FIDS_SHARED_TILE');
  assert.equal(APP.FIDS_SHARED_EMBLEM['9K'], '/logos/airline-tiles/KAP.svg', 'FIDS_SHARED_EMBLEM');
  assert.deepEqual(APP.FIDS_SHARED_WORDMARK['9K'], ['/logos/airlines/us-regional/cape-air-wordmark-dark.svg', '/logos/airlines/us-regional/cape-air-wordmark-light.svg'], 'FIDS_SHARED_WORDMARK');
  assert.ok(!fs.existsSync(path.join(ROOT, 'fids-current/logos/symbols/airlines/9K.svg')), 'nothing shadows the tile');
});

test('the surfaces that ask carrierLogoUrl alone draw its white lettering: the Studio flight list and the sky watermark', () => {
  // LOCAL_LOGOS: the logo cell of the Studio flight list (a dark canvas) typed the code 9K in grey,
  // and the sky slide of the gate painted the sky with no mark (airlineWatermarkUrl falls to it)
  assert.match(CORE, /\n  '9K': '\/logos\/airlines\/us-regional\/cape-air-wordmark-light\.svg', +\/\/ Cape Air\n/, 'LOCAL_LOGOS');
  assert.ok(!/\n  '9K':/.test(CORE.slice(CORE.indexOf('var WATERMARK_OVERRIDE = {'), CORE.indexOf('};', CORE.indexOf('var WATERMARK_OVERRIDE = {')))), 'the sky watermark falls to that row');
});

test('the Welcome card: its letters fill 0.70 of the lettering, so the card draws it that much taller', () => {
  // the share of the box the name fills, capitals to baseline, read from the art: the name path
  // (the registered mark is the second), its top, and its lowest ink outside the stem of the p,
  // the one descender (the ink in the bottom quarter of the box)
  const m = GEN.build(read(DIR + 'cape-air-wordmark-light.svg')), [, vy, , vh] = m.vb, name = [];
  m.shapes[0].polys.forEach((p) => p.forEach((q) => name.push(q)));
  const tail = name.filter((q) => q[1] > vy + 0.75 * vh), xa = Math.min(...tail.map((q) => q[0])) - 1, xb = Math.max(...tail.map((q) => q[0])) + 1;
  assert.ok(tail.length > 0 && xb - xa < 10, 'one descender, the stem of the p: ' + xa.toFixed(1) + ' to ' + xb.toFixed(1));
  const top = Math.min(...name.map((q) => q[1])), base = Math.max(...name.filter((q) => q[0] < xa || q[0] > xb).map((q) => q[1]));
  const letters = (base - top) / vh;
  assert.ok(Math.abs(letters - 0.70) < 0.01, 'the letters fill ' + letters.toFixed(4) + ' of the box');
  assert.match(CORE, /\n  '9K':  0\.70,  \/\/ Cape Air: one line, the descender of its p under the baseline\n/, 'WELCOME_CARD_LETTER_HEIGHT');
});

test('the flight page of the phone app: its white lettering alone on its blue, as tall as the tile it stands in for', () => {
  // the builders of app.html as they stand, over the tables the app loads (the stretch
  // tests/airline-colours-missing.test.js runs)
  const page = read('fids-current/app.html');
  const from = page.indexOf('function esc(s){'), to = page.indexOf('// ── THE AIRCRAFT, AS THE BOARDS NAME AND DRAW IT');
  assert.ok(from > 0 && to > from);
  const ctx = {};
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const f of ['js/shared-names.js', 'data/airline-colors.js']) vm.runInContext(read('fids-current/' + f), ctx, { filename: f });
  vm.runInContext(page.slice(from, to) + '\n;globalThis.__app = { heroBrand: heroBrand, heroColors: heroColors };', ctx, { filename: 'app.html' });
  const hc = ctx.__app.heroColors('9K');
  assert.deepEqual([hc.bg, hc.light, hc.night], ['#1F4FA2', false, ''], 'its blue, day and night');
  // no light blue square on the blue header: the tile is left out, as on the Welcome card
  assert.equal(ctx.__app.heroBrand('9K', 'Cape Air', hc.light, [hc.bg]),
    '<div class="dt-brand wm-alone"><img class="wm" src="/logos/airlines/us-regional/cape-air-wordmark-light.svg" alt="Cape Air"></div>');
  assert.match(page, /\nconst HERO_LETTERING_ALONE=\{'9K':1,/);
});

test('the belt draws its name as tall as the names beside it', () => {
  // its capitals reach 0.70 of the box, the descender of its p the rest: one line, drawn 1/0.70 taller
  const line = CORE.match(/\nvar WM_BELT_K_SET = [^\n]+;\n/);
  assert.ok(line, 'WM_BELT_K_SET');
  const box = { WM_STACK_MAX_AR: 4, WM_STACK_MAX_K: 2 };
  vm.createContext(box);
  const fn = (name) => { const a = CORE.indexOf('\nfunction ' + name + '('); return CORE.slice(a + 1, CORE.indexOf('\n}\n', a) + 2); };
  vm.runInContext(line[0] + 'var _WM_STACK_K = {};\n' + fn('_wmArtKey') + fn('_wmStackAttrs') + fn('_wmStackOnLoad')
    + 'function _wmLineProfile() { throw new Error("no canvas read for a file the table sizes"); }', box);
  for (const cut of ['light', 'dark']) {
    const src = '/logos/airlines/us-regional/cape-air-wordmark-' + cut + '.svg?v=1';
    assert.deepEqual({ ...box._wmStackAttrs(src) }, { cls: ' wm-stacked', style: ' style="--wm-k:1.429"' }, cut);
    const st = {}, cls = new Set();
    box._wmStackOnLoad({ getAttribute: () => src, classList: { add: (c) => cls.add(c), remove: (c) => cls.delete(c) },
      style: { setProperty: (p, v) => { st[p] = v; }, removeProperty: (p) => { delete st[p]; } } });
    assert.deepEqual([st['--wm-k'], cls.has('wm-stacked')], ['1.429', true], cut + ' on load');
  }
  assert.ok(22 * 1.429 <= 44, 'under the ceiling of twice the slot');
});

test('the row of the board draws its capitals at least as tall as the digits of the flight number', () => {
  // its capitals read from the art: the C (the leftmost shape of the name) and the A (the tallest)
  const m = GEN.build(read(DIR + 'cape-air-wordmark-light.svg')), [, , , vh] = m.vb;
  const boxes = m.shapes[0].polys.map((p) => p.reduce((b, q) => [Math.min(b[0], q[0]), Math.min(b[1], q[1]), Math.max(b[2], q[0]), Math.max(b[3], q[1])], [Infinity, Infinity, -Infinity, -Infinity]));
  const C = boxes.reduce((x, b) => (b[0] < x[0] ? b : x)), A = boxes.reduce((x, b) => (b[3] - b[1] > x[3] - x[1] && b[3] < -60 ? b : x), boxes[0]);
  const c = (C[3] - C[1]) / vh, a = (A[3] - A[1]) / vh;
  assert.ok(Math.abs(c - 0.64) < 0.005 && Math.abs(a - 0.70) < 0.005, 'the C fills ' + c.toFixed(4) + ' and the A ' + a.toFixed(4) + ' of the box');
  // the table of the board (display-overrides.css) and its ceiling, the row less 6 px
  const CSS = read('fids-current/css/display-overrides.css');
  const row = CSS.match(/\n#fidsTable \.td-airline \.fids-airline-wordmark\[data-code="9K"\] \{ --wm-h: (\d+)px; \}\n/);
  assert.ok(row, 'its row in the table');
  const h = +row[1];
  assert.ok(/--fids-wordmark-optical-h:\s*25px;/.test(CSS) && CSS.includes('max-height: calc(var(--fids-row-h, 58px) - 6px) !important;'));
  assert.equal(h, Math.min(25 * 1.429, 36 - 6), 'the 1.429 of the belt on the 25 px default, held by the Small row (36 px less 6)');
  // the flight number on the Small row: the board fits the type of a cell to 0.72 of its 36 px row
  // and takes a pixel off (_boardFitCol), 24 px, whose digits the pictures measure 18 px tall. The
  // Medium and Large tiers scale the lettering by 7/6 and 4/3 and the type a little more (29 and
  // 33 px), so the capitals stay over the digits there by less: 22.4 against 21.75, 25.7 against 24.75.
  assert.ok(25 * c < 18 && 25 * a < 18, 'the default: capitals of ' + (25 * c).toFixed(1) + ' to ' + (25 * a).toFixed(1) + ' px');
  assert.ok(h * c >= 18, 'now: capitals of ' + (h * c).toFixed(1) + ' to ' + (h * a).toFixed(1) + ' px over digits of 18');
  assert.ok(h * 187.566 / 65.5979 <= 198, 'one line inside the 198 px of the slot');
  // THE PHONE CARD (the board under 800 px wide): the lettering stands over the city name, whose
  // capitals are 11.2 px (17 px type, the capitals of the board face 0.66 of it). At the 16 px
  // default the capitals stood 10.2 to 11.2 px; at the height of WestJet, as on the row, 12.2 to 13.3.
  const groupOf = (file, sel, code) => {
    const src = read('fids-current/css/' + file).replace(/\/\*[\s\S]*?\*\//g, '');
    const at = src.indexOf(sel + '[data-code="' + code + '"]');
    assert.ok(at >= 0, file + ' sizes ' + code);
    return +(src.slice(at).match(/\{\s*height:\s*(\d+)px/) || [])[1];
  };
  const PHONE = read('fids-current/css/phone.css');
  assert.ok(PHONE.includes('.mobile-compact .cc-logo-row { flex: 0 0 auto !important; height: auto !important; min-height: 24px !important;'), 'the line of the lettering on the phone card');
  assert.ok(PHONE.includes('.mobile-compact .cc-city { font-size: 17px !important;'), 'the type of the city name under it');
  const card = groupOf('fids.css', '.card-logo.card-wordmark', '9K');
  assert.equal(card, groupOf('fids.css', '.card-logo.card-wordmark', 'WS'), 'at the height of WestJet, as on the row');
  // the phone board holds every lettering to 18 px (mobile-display.css), WestJet and Cape Air with it
  const cap = +(read('fids-current/css/mobile-display.css').match(/\.cc-logo-row \.card-logo\.card-wordmark \{\s*max-height: (\d+)px;/) || [])[1];
  assert.equal(cap, 18);
  assert.ok(!/\[data-code="9K"\][^{]*\{ max-height/.test(PHONE), 'no lift of the cap for it');
  const drawn = Math.min(card, cap);
  assert.ok(16 * c < 0.66 * 17 && drawn * c >= 0.66 * 17, 'capitals of ' + (drawn * c).toFixed(1) + ' to ' + (drawn * a).toFixed(1) + ' px over ' + (0.66 * 17).toFixed(1));
  // the two tables that mirror the row (the desktop board, the belt rows) carry it as WestJet
  for (const [file, sel] of [['flight-display.css', '#fidsTable .td-airline .fids-airline-wordmark'], ['baggage-display.css', '.bidsv2-airline-wordmark']]) {
    assert.equal(groupOf(file, sel, '9K'), groupOf(file, sel, 'WS'), file);
  }
});

test('its colours: the blue and the light blue of its emblem, and inks that read', () => {
  assert.match(CORE, /\n  '9K':'#1F4FA2',   \/\/ Cape Air/, 'AIRLINE_ACCENT');
  assert.match(CORE, /\n  '9K': \{ bg1:'#1F4FA2', bg2:'#14346B', bg3:'#255FC2', accent:'#A6D5EC', name:'Cape Air' \},/, 'AIRLINE_BRAND');
  assert.match(CORE, /\n  '9K':  \{ ink: '#1F4FA2' \},/, 'the glyphs of its column in its blue');
  assert.match(COLORS, /'9K': \{ r1:'#1F4FA2', r1Text:'#FFFFFF', r2:'#1F4FA2', r3:'#A6D5EC', body:'#EDF6FB', bodyText:'#1F4FA2' \}, \/\/ Cape Air/);
  assert.ok(ratio('#FFFFFF', '#1F4FA2') >= 4.5 && ratio('#FFFFFF', '#14346B') >= 4.5, 'white words on the Welcome card and the bar');
  assert.ok(ratio('#1F4FA2', '#A6D5EC') >= 4.5, 'its blue glyphs on the light blue of its discs');
  assert.ok(ratio('#1F4FA2', '#EDF6FB') >= 4.5, 'its blue on the body');
  assert.ok(ratio('#FFFFFF', '#A6D5EC') < 3, 'white would not read on the light blue, which is why it is not the accent');
});
