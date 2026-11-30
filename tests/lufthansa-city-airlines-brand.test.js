'use strict';

// ══════════════════════════════════════════════════════════════════════════
// LUFTHANSA CITY AIRLINES (VL) HAS ITS OWN NAME, EMBLEM, LETTERING AND COLOURS
//
// The boards did not know the airline. Its emblem and its lettering were
// supplied for the boards (docs/assets/airline-mark-sources.md). The files
// were named CityLine, but the lettering reads Lufthansa City Airlines, the
// airline of the Lufthansa group whose code is VL; Lufthansa CityLine is CL.
//   · the tile, /logos/airline-tiles/LufthansaCityAirlines-Emblem.svg: the
//     crane of the supplied emblem, its path as supplied, on the yellow of
//     the Lufthansa tile (DLH.svg), as wide as the crane of that tile. The
//     ring the crane was drawn in is left out: the edge of the orb is its one
//     circle (no circle inside a circle).
//   · the lettering, Lufthansa in its navy and City Airlines in its blue grey
//     for light grounds, the same letters in white for dark grounds, one
//     frame for both, fitted to the ink. A copy of the crane and its ring
//     that sat above the artboard is left out.
// Its ICAO designator is not confirmed on any source this project reads, so
// no table folds a three-letter code to VL and the tile is filed under a
// name that is not a designator.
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
const TILE_PATH = '/logos/airline-tiles/LufthansaCityAirlines-Emblem.svg';
const TILE = read('fids-current' + TILE_PATH);
const DIR = 'fids-current/logos/airlines/european/';
const lum = (hex) => { const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4))); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

test('the tile: the crane alone on the yellow of the Lufthansa tile, as wide as its crane, no ring', () => {
  assert.match(TILE, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 100 100">/);
  const dlh = read('fids-current/logos/airline-tiles/DLH.svg');
  const ground = '<path fill="#FFAD00" d="M0 0h100v100H0z"/>';
  assert.ok(dlh.includes(ground) && TILE.indexOf(ground) > 0 && TILE.indexOf(ground) < TILE.indexOf('<g '), 'the ground of DLH.svg, first');
  const paths = TILE.match(/<path [^>]*\/>/g);
  assert.equal(paths.length, 2, 'the ground and the crane');
  // one subpath: the crane, closed; the two circles of the ring are not in the file
  const d = /<path d="([^"]+)"/.exec(paths[1])[1];
  assert.equal((d.match(/M/g) || []).length, 1);
  assert.ok(d.startsWith('M677.182-719.451C') && d.endsWith('Z'));
  assert.ok(!TILE.includes('M698.682-673.151') && !TILE.includes('M708.182-673.051'), 'no ring');
  assert.match(paths[1], /fill="#05164d"/);
  assert.doesNotMatch(TILE, /vectornator|<clipPath|<text|<style|<image|<script|<metadata|class=/i);
  assert.deepEqual(TILE.match(/<g transform="[^"]*">/g), ['<g transform="translate(50 50) scale(0.208) translate(-495.7325 675.799)">']);
  // read with the sampler the orb tables are made with: as wide as the crane of DLH.svg, inside the orb
  const box = (svg) => { const m = GEN.build(svg).shapes[1]; let b = [1e9, 1e9, -1e9, -1e9]; m.polys.forEach((p) => p.forEach((q) => { b = [Math.min(b[0], q[0]), Math.min(b[1], q[1]), Math.max(b[2], q[0]), Math.max(b[3], q[1])]; })); return b; };
  const a = box(TILE), b = box(dlh);
  assert.ok(Math.abs((a[2] - a[0]) - (b[2] - b[0])) < 0.5, 'as wide as the crane of Lufthansa: ' + (a[2] - a[0]).toFixed(2) + ' and ' + (b[2] - b[0]).toFixed(2));
  let far = 0;
  GEN.build(TILE).shapes[1].polys.forEach((p) => p.forEach((q) => { far = Math.max(far, Math.hypot(q[0] - 50, q[1] - 50)); }));
  assert.ok(far <= 0.81 * 50, 'the crane reaches ' + (far / 50).toFixed(3) + ' of the radius');
  assert.equal(GEN.rimGround(TILE), '#FFAD00');
});

test('the lettering: one frame fitted to the ink, the same letters, its colours for light grounds and white for dark', () => {
  const dark = read(DIR + 'lufthansa-city-airlines-wordmark-dark.svg'), light = read(DIR + 'lufthansa-city-airlines-wordmark-light.svg');
  const frame = (s) => /viewBox="([^"]+)"/.exec(s)[1];
  assert.equal(frame(dark), '83.987 44.79 3986.113 367.21');
  assert.equal(frame(light), frame(dark));
  for (const s of [dark, light]) {
    assert.doesNotMatch(s, /<svg[^>]*\s(?:width|height)="/, 'no size in points: the frame alone gives the shape');
    assert.doesNotMatch(s, /vectornator|<clipPath|<text|<style|<image|<rect|<script|class=/i);
    assert.ok(!s.includes('M677.182-719.451'), 'no copy of the crane above the artboard');
  }
  const geom = (s) => (s.match(/ d="[^"]+"/g) || []);
  assert.equal(geom(dark).length, 13, 'Lufthansa, and the twelve shapes of City Airlines');
  assert.deepEqual(geom(light), geom(dark), 'the same letters');
  assert.deepEqual([...new Set(dark.match(/#[0-9a-f]{6}/gi))], ['#05164d', '#6e8bb7']);
  assert.deepEqual([...new Set(light.match(/#[0-9a-f]{6}/gi))], ['#FFFFFF'], 'white lettering, nothing behind it');
});

test('every surface reaches the art, and nothing folds a designator to it', () => {
  assert.match(CORE, /\n  'VL':  'Lufthansa City Airlines', /, 'AIRLINE_NAME');
  assert.equal(APP.FIDS_SHARED_AIRLINE.VL, 'Lufthansa City Airlines', 'FIDS_SHARED_AIRLINE');
  assert.match(CORE, /\n  'VL':'LufthansaCityAirlines-Emblem',   \/\/ Lufthansa City Airlines/, 'IATA_TO_TILE_ICAO');
  assert.ok(CORE.includes("\n        'VL':  '" + TILE_PATH + "',\n"), 'AIRLINE_EMBLEM_FILES: the tile, so the orb draws it whole');
  assert.ok(CORE.includes("\n  'VL': '" + TILE_PATH + "',"), 'IATA_TO_EMBLEM: the same file');
  assert.match(CORE, /\n  'VL': 'lufthansa-city-airlines',   \/\/ Lufthansa City Airlines/, 'IATA_TO_WORDMARK');
  assert.ok(CORE.includes("'lufthansa-city-airlines-wordmark-light.svg':'airlines/european', 'lufthansa-city-airlines-wordmark-dark.svg':'airlines/european',"), 'LOGO_SUBFOLDER');
  assert.equal(APP.FIDS_SHARED_TILE.VL, TILE_PATH, 'FIDS_SHARED_TILE');
  assert.equal(APP.FIDS_SHARED_EMBLEM.VL, TILE_PATH, 'FIDS_SHARED_EMBLEM');
  assert.deepEqual(APP.FIDS_SHARED_WORDMARK.VL, ['/logos/airlines/european/lufthansa-city-airlines-wordmark-dark.svg', '/logos/airlines/european/lufthansa-city-airlines-wordmark-light.svg'], 'FIDS_SHARED_WORDMARK');
  // its designator is not confirmed: no three-letter code is named for it anywhere
  assert.ok(!/'[A-Z]{3}'\s*:\s*'VL'/.test(CORE), 'no designator folds to VL');
  assert.ok(!fs.existsSync(path.join(ROOT, 'fids-current/logos/symbols/airlines/VL.svg')), 'nothing shadows the tile');
});

test('the surfaces that ask carrierLogoUrl alone draw its white lettering: the Studio flight list and the sky watermark', () => {
  assert.match(CORE, /\n  'VL': '\/logos\/airlines\/european\/lufthansa-city-airlines-wordmark-light\.svg', +\/\/ Lufthansa City Airlines\n/, 'LOCAL_LOGOS');
});

test('the Welcome card: its capitals fill 0.77 of the lettering, so the greeting comes down to them', () => {
  // read from the art with the sampler the orb tables are made with: the L of Lufthansa (the first
  // shape of the file, its first letter) and the A of Airlines (the sixth shape), capitals to their
  // baseline, as a share of the box. The C of City overshoots them and the y of City is the one
  // descender, the foot of the box.
  const m = GEN.build(read(DIR + 'lufthansa-city-airlines-wordmark-light.svg')), [vx, , , vh] = m.vb;
  const box = (p) => p.reduce((b, q) => [Math.min(b[0], q[0]), Math.min(b[1], q[1]), Math.max(b[2], q[0]), Math.max(b[3], q[1])], [Infinity, Infinity, -Infinity, -Infinity]);
  const L = box(m.shapes[0].polys[0]), A = box(m.shapes[5].polys[0]);
  assert.ok(Math.abs(L[0] - vx) < 0.5, 'the L is the first letter of the lettering');
  for (const [name, b] of [['L', L], ['A', A]]) {
    const share = (b[3] - b[1]) / vh;
    assert.ok(Math.abs(share - 0.77) < 0.005, 'the ' + name + ' fills ' + share.toFixed(4) + ' of the box');
  }
  assert.match(CORE, /\n  'VL':  0\.77,  \/\/ Lufthansa City Airlines: [^\n]+\n/, 'WELCOME_CARD_LETTER_HEIGHT');
  // The card at 1680 x 1050 (its 770 px, the greeting at 78 px): the lettering, 10.86 times as wide as it
  // is tall, is held by the width beside its tile, as British Airways is. Without its letter height the
  // card took the whole box for letters and kept the greeting over them; with it the lettering keeps its
  // size and the greeting comes down until its capitals (0.72 of its size) are no taller than these.
  const a = CORE.indexOf('\nfunction _welcomeCardSizes(');
  const sizes = new Function(CORE.slice(a + 1, CORE.indexOf('\n}\n', a) + 2) + '; return _welcomeCardSizes;')();
  const at = { W: 770, base: 78, gap: 28, emblem: true, emblemAspect: 1, wordmarkAspect: 3986.113 / 367.21 };
  const before = sizes(at), after = sizes(Object.assign({ letterHeight: 0.77 }, at));
  assert.ok(Math.abs(after.wordmark - before.wordmark) < 1e-9, 'the lettering keeps its size: ' + after.wordmark.toFixed(1) + ' px');
  assert.equal(before.phrase, 78);
  assert.ok(0.77 * before.wordmark < 0.72 * before.phrase, 'before: capitals ' + (0.77 * before.wordmark).toFixed(1) + ' px under the greeting at ' + (0.72 * 78).toFixed(1));
  assert.ok(after.phrase < 78 && 0.72 * after.phrase <= after.letters + 1e-9,
    'after: the greeting at ' + after.phrase + ' px, its capitals ' + (0.72 * after.phrase).toFixed(1) + ' px, the capitals of the name ' + after.letters.toFixed(1) + ' px');
});

test('its colours: the navy of Lufthansa, the yellow of its tile, the blue grey of its lettering', () => {
  assert.match(CORE, /\n  'VL':'#05164D',   \/\/ Lufthansa City Airlines/, 'AIRLINE_ACCENT');
  assert.match(CORE, /\n  'VL': \{ bg1:'#05164D', bg2:'#030D2E', bg3:'#0A2470', accent:'#FFAD00', name:'Lufthansa City Airlines' \},/, 'AIRLINE_BRAND');
  assert.match(CORE, /\n  'VL':  \{ ink: '#05164D' \},/, 'the glyphs of its column in its navy');
  assert.match(COLORS, /'VL': \{ r1:'#05164D', r1Text:'#FFFFFF', r2:'#FFAD00', r3:'#6E8BB7', body:'#F1F2F4', bodyText:'#05164D' \}, \/\/ Lufthansa City Airlines/);
  assert.ok(ratio('#FFFFFF', '#05164D') >= 4.5 && ratio('#FFFFFF', '#030D2E') >= 4.5, 'white words on the Welcome card and the bar');
  assert.ok(ratio('#05164D', '#FFAD00') >= 4.5, 'its navy glyphs on the yellow of its discs');
  assert.ok(ratio('#FFFFFF', '#FFAD00') < 3, 'white would not read on the yellow, which is why it is not the accent');
});
