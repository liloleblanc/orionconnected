'use strict';

// ══════════════════════════════════════════════════════════════════════════
// DENVER AIR CONNECTION (KG) HAS ITS OWN TILE, LETTERING AND COLOURS
//
// The boards knew the airline by name only (about 83 of its rows on the
// Denver boards): its rows drew a monogram, its orbs printed the letters KG
// and its gate wore the stand-in blue. A tile and a lettering were drawn for
// the boards and supplied (docs/assets/airline-mark-sources.md):
//   · the tile, /logos/airline-tiles/DenverAirConnection-Emblem.svg: a white
//     italic DAC with its outline and shadow, on a navy ground over a green
//     wave. Only the Adobe metadata is left out; the classes of its style
//     block are written on each shape, its gradient kept; the frame is the
//     square inside its 384 x 385 canvas. Its rim is two colours, so its gate
//     is the case Pacific Coastal is: the tile fills the orb, five discs of
//     its navy (the ledger of tests/gate-orbs-every-airline.test.js).
//   · the lettering: Denver in green and Air in navy over CONNECTION, which is
//     cut out of a navy bar. For dark grounds the same letters in white: the
//     bar and the islands of its two O are left out, and the ten letters of
//     CONNECTION are filled white with the counters of the O cut out of them.
// The tile is filed under a name that is not a designator, so no three-letter
// code is folded to KG by it.
// ══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const CORE = read('fids-current/js/fids-core.js');
const COLORS = read('fids-current/data/airline-colors.js');
const APP = (() => { const win = {}; vm.runInNewContext(read('fids-current/js/shared-names.js'), { window: win }); return JSON.parse(JSON.stringify(win)); })();
const GEN = require(path.join(ROOT, 'scripts/orbs/tile-grounds.js'));
const TILE_PATH = '/logos/airline-tiles/DenverAirConnection-Emblem.svg';
const TILE = read('fids-current' + TILE_PATH);
const DIR = 'fids-current/logos/airlines/us-regional/';
const lum = (hex) => { const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4))); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

test('the tile: the drawing as supplied, its metadata left out, its classes written on its shapes, square', () => {
  assert.match(TILE, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0\.5 384 384">/, 'the square inside the 384 x 385 canvas');
  assert.doesNotMatch(TILE, /<metadata|xpacket|cai-manifests|<style|class=|data-name|<text|<image|<script/i);
  const shapes = TILE.match(/<(?:path|polygon) [^>]*\/>/g);
  assert.equal(shapes.length, 32, 'every shape of the drawing, 32 as supplied');
  assert.match(shapes[0], /^<path fill="#004b85" d="M0,337\.5V0h384v34\.5/, 'the navy ground first');
  // its gradient, inside the A, as drawn
  assert.match(TILE, /<linearGradient id="linear-gradient" x1="181\.13" y1="182\.5" x2="203\.22" y2="182\.5" gradientUnits="userSpaceOnUse">/);
  assert.equal((TILE.match(/fill="url\(#linear-gradient\)"/g) || []).length, 1);
  // read with the sampler the orb tables are made with: navy and green round the rim, no single ground
  const m = GEN.build(TILE), [vx, vy, vw, vh] = m.vb, R = vw / 2, rim = {};
  assert.equal(vw, vh);
  for (let k = 0; k < 72; k++) {
    const a = k / 72 * 2 * Math.PI, s = GEN.shapeAt(m, vx + R + Math.cos(a) * R * 0.98, vy + R + Math.sin(a) * R * 0.98);
    rim[s ? s.fill : 'clear'] = (rim[s ? s.fill : 'clear'] || 0) + 1;
  }
  assert.deepEqual(Object.keys(rim).sort(), ['#004B85', '#58AE41'], 'navy and green, nothing clear');
  assert.equal(GEN.rimGround(TILE), null, 'two grounds: the generated table cannot list it');
  // the corners of the frame are painted: the ground covers the square
  for (const [x, y] of [[0.2, 0.7], [383.8, 0.7], [0.2, 384.3], [383.8, 384.3]]) assert.ok(GEN.shapeAt(m, x, y), x + ',' + y);
});

test('the lettering: one frame; its colours for light grounds; white letters with no bar for dark grounds', () => {
  const dark = read(DIR + 'denver-air-connection-wordmark-dark.svg'), light = read(DIR + 'denver-air-connection-wordmark-light.svg');
  const frame = (s) => /viewBox="([^"]+)"/.exec(s)[1];
  assert.equal(frame(dark), '0 0 406.97 137.73');
  assert.equal(frame(light), frame(dark));
  for (const s of [dark, light]) assert.doesNotMatch(s, /<metadata|<style|class=|data-name|<text|<image|<rect|<script/i);
  assert.deepEqual([...new Set(dark.match(/#[0-9a-f]{6}/gi))].sort(), ['#072f67', '#52a221'], 'green Denver, navy Air and its bar');
  assert.deepEqual([...new Set(light.match(/#[0-9a-f]{6}/gi))], ['#FFFFFF'], 'white lettering, nothing behind it');
  const d = (s) => [...s.matchAll(/ d="([^"]+)"/g)].map((x) => x[1]);
  const D = d(dark), L = d(light);
  assert.equal(D.length, 8);
  assert.deepEqual(L.slice(0, 6), D.slice(0, 6), 'Denver and Air: the same shapes');
  // CONNECTION: the bar left out, its ten letters filled, the counters of the two O cut out of them
  const RECT = 'M0,104.93v32.8s395.47,0,395.47,0v-32.81S0,104.93,0,104.93Z';
  assert.ok(D[6].startsWith(RECT));
  assert.equal(L.length, 7);
  assert.equal(L[6], D[6].slice(RECT.length) + D[7] + 'M323.85,121.35a7.39,7.39,0,1,0,14.78,0a7.39,7.39,0,1,0,-14.78,0Z');
  assert.match(light, /<path fill="#FFFFFF" fill-rule="evenodd" d="M22\.71,132\.11/);
  assert.match(dark, /<circle fill="#072f67" cx="331\.24" cy="121\.35" r="7\.39"\/>/, 'the second counter as supplied, a circle');
  // the counters are clear in the white cut, read with the sampler: at the centre of each O nothing is painted
  const m = GEN.build(light);
  assert.equal(GEN.shapeAt(m, 63.44, 121.35), null);
  assert.equal(GEN.shapeAt(m, 331.24, 121.35), null);
  assert.ok(GEN.shapeAt(m, 63.44, 112.0) && GEN.shapeAt(m, 331.24, 112.5), 'the rings of the two O are white');
});

test('every surface reaches the art, and nothing folds a designator to it', () => {
  assert.match(CORE, /\n  'KG':'DenverAirConnection-Emblem',   \/\/ Denver Air Connection/, 'IATA_TO_TILE_ICAO');
  assert.ok(CORE.includes("\n        'KG':  '" + TILE_PATH + "',\n"), 'AIRLINE_EMBLEM_FILES');
  assert.ok(CORE.includes("\n  'KG': '" + TILE_PATH + "',"), 'IATA_TO_EMBLEM');
  assert.match(CORE, /\n  'KG':'denver-air-connection',  \/\/ Denver Air Connection/, 'IATA_TO_WORDMARK');
  assert.ok(CORE.includes("'denver-air-connection-wordmark-light.svg':'airlines/us-regional', 'denver-air-connection-wordmark-dark.svg':'airlines/us-regional',"), 'LOGO_SUBFOLDER');
  assert.ok(CORE.includes("'" + TILE_PATH + "': { ground: '#004B85', second: '#58AE41' },"), 'the two grounds of its tile, as its file draws them');
  assert.match(CORE, /\n  'KG':  0\.49,  \/\/ Denver Air Connection/, 'the Welcome card: the capitals of Denver Air are 0.49 of the box');
  assert.match(CORE, /\n  'KG':  'Denver Air Connection: [^'\n]+',\n/, 'the Welcome card: its white lettering alone');
  assert.equal(APP.FIDS_SHARED_TILE.KG, TILE_PATH);
  assert.equal(APP.FIDS_SHARED_EMBLEM.KG, TILE_PATH);
  assert.deepEqual(APP.FIDS_SHARED_WORDMARK.KG, ['/logos/airlines/us-regional/denver-air-connection-wordmark-dark.svg', '/logos/airlines/us-regional/denver-air-connection-wordmark-light.svg']);
  assert.equal(APP.FIDS_SHARED_AIRLINE.KG, 'Denver Air Connection');
  assert.ok(!/'[A-Z]{3}'\s*:\s*'KG'/.test(CORE), 'no designator folds to KG');
  assert.ok(!/'KG'\s*:\s*\{[^}]*ground/.test(CORE.slice(CORE.indexOf('window._GATE_ORB_LOOKS = {'), CORE.indexOf('};', CORE.indexOf('window._GATE_ORB_LOOKS = {')))), 'no ground written by hand');
  assert.ok(!fs.existsSync(path.join(ROOT, 'fids-current/logos/symbols/airlines/KG.svg')), 'nothing shadows the tile');
});

test('the surfaces that ask carrierLogoUrl alone draw its white lettering: the Studio flight list and the sky watermark', () => {
  assert.match(CORE, /\n  'KG': '\/logos\/airlines\/us-regional\/denver-air-connection-wordmark-light\.svg', +\/\/ Denver Air Connection\n/, 'LOCAL_LOGOS');
});

test('the flight page of the phone app: its white lettering alone on its navy, as on the Welcome card', () => {
  // the header is its bar colour #072F67, day and night; the navy half of its tile reads at 1.5 to 1
  // on it (as on its navy Welcome card), so the header draws the white lettering alone
  const page = read('fids-current/app.html');
  const from = page.indexOf('function esc(s){'), to = page.indexOf('// ── THE AIRCRAFT, AS THE BOARDS NAME AND DRAW IT');
  assert.ok(from > 0 && to > from);
  const ctx = {};
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const f of ['js/shared-names.js', 'data/airline-colors.js']) vm.runInContext(read('fids-current/' + f), ctx, { filename: f });
  vm.runInContext(page.slice(from, to) + '\n;globalThis.__app = { heroBrand: heroBrand, heroColors: heroColors };', ctx, { filename: 'app.html' });
  const hc = ctx.__app.heroColors('KG');
  assert.deepEqual([hc.bg, hc.light, hc.night], ['#072F67', false, ''], 'its navy, day and night');
  assert.ok(ratio('#004B85', hc.bg) < 1.5, 'the navy of its tile on the header');
  assert.equal(ctx.__app.heroBrand('KG', 'Denver Air Connection', hc.light, [hc.bg]),
    '<div class="dt-brand wm-alone"><img class="wm" src="/logos/airlines/us-regional/denver-air-connection-wordmark-light.svg" alt="Denver Air Connection"></div>');
  assert.match(page, /\nconst HERO_LETTERING_ALONE=\{[^}\n]*\bKG:1\}/);
});

test('the capitals of Denver Air: 0.49 of the lettering, the share the header and the row are sized by', () => {
  // read from the white cut with the sampler the orb tables are made with: the D (the fifth shape)
  // and the A of Air (the third), capitals to their baseline, as a share of the box
  const m = GEN.build(read(DIR + 'denver-air-connection-wordmark-light.svg')), [, , , vh] = m.vb;
  const box = (p) => p.reduce((b, q) => [Math.min(b[0], q[0]), Math.min(b[1], q[1]), Math.max(b[2], q[0]), Math.max(b[3], q[1])], [Infinity, Infinity, -Infinity, -Infinity]);
  const D = box(m.shapes[4].polys[0]), A = box(m.shapes[2].polys[0]);
  assert.ok(D[0] < 0.5, 'the D is the first letter of the lettering');
  const d = (D[3] - D[1]) / vh, a = (A[3] - A[1]) / vh;
  assert.ok(d > 0.48 && d < 0.49 && a > 0.49 && a < 0.505, 'the D fills ' + d.toFixed(4) + ' and the A ' + a.toFixed(4) + ' of the box');
  const f = 0.49;
  // THE FLIGHT PAGE OF THE PHONE APP: the flight number is 30 px, its capitals 0.72 of that. The
  // lettering alone is drawn as the Welcome card draws a lettering whose letters fill part of its
  // box beside its greeting, its letters 0.8 of the type: 0.8 x 30 / 0.49 = 49 px. At 34 px, the
  // height of Cape Air alone, Denver Air stood 16.5 px under capitals of 21.6; at 49 px it is 23.8.
  const page = read('fids-current/app.html');
  assert.match(page, /\n  \.dt-hero \.flt\{font-size:30px;/, 'the flight number of the header');
  assert.match(page, /\n  \.dt-brand\.wm-alone \.wm\{height:34px;\}\n/, 'the lettering alone of Cape Air keeps its height');
  const rule = page.match(/\n  \.dt-brand\.wm-alone img\.wm\[src\*="denver-air-connection-wordmark"\]\{height:(\d+)px;\}\n/);
  assert.ok(rule, 'its own height on the header');
  const h = +rule[1];
  assert.equal(h, Math.round(0.8 * 30 / f));
  assert.ok(34 * d < 0.72 * 30 && h * d >= 0.72 * 30, 'Denver Air ' + (34 * d).toFixed(1) + ' px before, ' + (h * d).toFixed(1) + ' px now, over capitals of ' + (0.72 * 30).toFixed(1));
  assert.ok(h * 406.97 / 137.73 <= 0.58 * 320, 'inside the 58vw the header gives a lettering on a 320 px phone');
  // THE ROW OF THE BOARD: the stacked lockup at its own height, as Air Inuit (WestJet 30 px), the most
  // the row holds on Small (its 36 px less 6): Denver Air 14.6 px where the 25 px default gave it 12.2.
  const CSS = read('fids-current/css/display-overrides.css');
  const wmh = (code) => +(CSS.match(new RegExp('\\n#fidsTable \\.td-airline \\.fids-airline-wordmark\\[data-code="' + code + '"\\] \\{ --wm-h: (\\d+)px; \\}\\n')) || [])[1];
  assert.equal(wmh('KG'), 30);
  assert.equal(wmh('KG'), wmh('3H'), 'the height of the other stacked lockup of the row');
  assert.ok(CSS.includes('max-height: calc(var(--fids-row-h, 58px) - 6px) !important;') && wmh('KG') === 36 - 6, 'the ceiling of the Small row');
  // THE PHONE CARD (the board under 800 px wide): the lettering stands beside the gate on a line
  // 24 px tall, over the city name, and takes all of it: Denver Air 11.7 px over the capitals of the city name,
  // 11.2 px (17 px type, the capitals of the board face 0.66 of it). At 19 px, the height of Air
  // Inuit there, it stood 9.2 px; at the 16 px default, 7.8.
  const groupOf = (file, sel, code) => {
    const src = read('fids-current/css/' + file).replace(/\/\*[\s\S]*?\*\//g, '');
    const at = src.indexOf(sel + '[data-code="' + code + '"]');
    assert.ok(at >= 0, file + ' sizes ' + code);
    return +(src.slice(at).match(/\{\s*height:\s*(\d+)px/) || [])[1];
  };
  const PHONE = read('fids-current/css/phone.css');
  assert.ok(PHONE.includes('.mobile-compact .cc-top { display: block !important; margin: 6px 0 2px !important; min-height: 24px !important;'), 'the line of the lettering on the phone card');
  assert.ok(PHONE.includes('.mobile-compact .cc-city { font-size: 17px !important;'), 'the type of the city name under it');
  const card = groupOf('fids.css', '.card-logo.card-wordmark', 'KG');
  assert.equal(card, 24);
  // the phone board holds every lettering to 18 px (mobile-display.css), Denver Air 8.8 px there: the
  // line lifts the cap for it alone, to the 24 px of the line
  const cap = +(read('fids-current/css/mobile-display.css').match(/\.cc-logo-row \.card-logo\.card-wordmark \{\s*max-height: (\d+)px;/) || [])[1];
  assert.equal(cap, 18);
  assert.ok(cap * d < 0.66 * 17, 'under the cap: ' + (cap * d).toFixed(1));
  assert.ok(PHONE.includes('.mobile-compact .cc-logo-row .card-logo.card-wordmark[data-code="KG"] { max-height: 24px !important; }'), 'the lift');
  assert.equal((PHONE.match(/\.card-wordmark\[data-code="[^"]+"\] \{ max-height/g) || []).length, 1, 'for it alone');
  assert.ok(groupOf('fids.css', '.card-logo.card-wordmark', '3H') * d < 0.66 * 17 && card * d >= 0.66 * 17, 'Denver Air ' + (card * d).toFixed(1) + ' px over ' + (0.66 * 17).toFixed(1));
  assert.ok(PHONE.includes('.mobile-compact .cc-logo-row img { max-width: 100px !important; }') && card * 406.97 / 137.73 <= 100, 'under the 100 px the smallest phones give a lettering');
  // the two tables that mirror the row (the desktop board, the belt rows) carry it as Air Inuit
  for (const [file, sel] of [['flight-display.css', '#fidsTable .td-airline .fids-airline-wordmark'], ['baggage-display.css', '.bidsv2-airline-wordmark']]) {
    assert.equal(groupOf(file, sel, 'KG'), groupOf(file, sel, '3H'), file);
  }
});

test('the boarding strip and the countdown turn its DAC like the mark of every carrier', () => {
  // The whole tile is letters and no lettering-free mark was supplied, so the strip and the countdown
  // draw the tile and turn it like a coin, as they turn every mark (the motion of the boarding sign,
  // restored for every carrier in v24020): for part of each turn its letters read mirrored, as the p
  // of Porter and the white letters of Air Europa do. Reduced motion holds it still. Neither table
  // of those two names a file of its own for it, so both fall to the tile.
  for (const marker of ['window._BW_EMBLEM = {', 'window._CD_MARK = {']) {
    const a = CORE.indexOf(marker);
    assert.ok(a >= 0, marker);
    assert.ok(!/'KG'/.test(CORE.slice(a, CORE.indexOf('};', a))), marker + ' has no row for it');
  }
  assert.ok(CORE.includes("\n        'KG':  '" + TILE_PATH + "',\n"), 'AIRLINE_EMBLEM_FILES, which both ask after their own table');
  // the turn of the two marks, and the one thing that stills it
  const CSS = read('fids-current/css/display-overrides.css');
  assert.match(CSS, /\.g8-bw-clocked \.g8-bw-emblem,\n[^\n]*\.g8-cd-mark \.g8-cd-mark-still \{\n[^}]*animation: g8RondSpin 7s linear infinite !important;/);
  assert.match(CSS, /@media \(prefers-reduced-motion: reduce\) \{\n[^\n]*\.g8-bw-clocked \.g8-bw-emblem,\n[^\n]*\.g8-cd-mark \.g8-cd-mark-still \{\n\s*animation: none !important;/);
});

test('its colours: the navies and the green of its drawings, white words on the navies only', () => {
  assert.match(CORE, /\n  'KG':'#004B85',   \/\/ Denver Air Connection/, 'AIRLINE_ACCENT');
  assert.match(CORE, /\n  'KG': \{ bg1:'#072F67', bg2:'#051F44', bg3:'#004B85', accent:'#004B85', name:'Denver Air Connection' \},/, 'AIRLINE_BRAND');
  assert.match(COLORS, /'KG': \{ r1:'#072F67', r1Text:'#FFFFFF', r2:'#004B85', r3:'#52A221', body:'#EEF3F8', bodyText:'#072F67' \}, \/\/ Denver Air Connection/);
  for (const g of ['#072F67', '#051F44', '#004B85']) assert.ok(ratio('#FFFFFF', g) >= 4.5, 'white words on ' + g);
  assert.ok(ratio('#FFFFFF', '#52A221') < 4.5, 'the green carries no words');
  assert.ok(ratio('#072F67', '#EEF3F8') >= 4.5, 'the body');
  // the navy half of its tile sinks into its navy card, so the card shows its white lettering alone
  for (const g of ['#072F67', '#051F44']) assert.ok(ratio('#004B85', g) < 3, 'the navy of its tile on ' + g);
});
