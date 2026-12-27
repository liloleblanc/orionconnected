'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// v24039 — THE BOARD'S ICONS ARE OUR OWN, NOT AIR CANADA'S.
//
// The gate info rows, the BIDS suitcase, the board-title plane, the boarding
// lane arrows and the hotel ads' two marks were glyphs of Air Canada's own
// icon font (icomoon). They are now SVG files in logos/icons/.
// v24298 — every one of the eleven is a symbol of Orion Nord Icons 1.5,
// drawn for this project (no third-party licence): departures, arrivals,
// baggage, boarding-pass, arrow-up-right, alarm, clock, passenger,
// plane-circle, plane and home, each under the file name it replaced. The
// Apache text stays beside them for the Material drawings still inlined
// elsewhere (the lane pictograms, the Algonquin and hotel list cards).
// Each is drawn as a mask on the ::before box, so it takes `color` exactly as
// the glyph did. Porter's own illustrations still replace three of them on a
// Porter gate, and nothing is drawn over them.
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const SITE = path.join(ROOT, 'fids-current');
const ICONS = path.join(SITE, 'logos/icons');
const rd = (p) => fs.readFileSync(path.join(SITE, p), 'utf8');

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : [p];
  });
}

test('the Air Canada icon font is gone, and nothing names it', () => {
  assert.ok(!fs.existsSync(path.join(SITE, 'fonts/ac-icons')));
  for (const f of walk(SITE).filter((x) => /\.(css|js|html)$/.test(x))) {
    const src = fs.readFileSync(f, 'utf8');
    assert.ok(!/['"]ac-icons['"]|icomoon\.woff/.test(src), path.relative(ROOT, f) + ' still draws with the Air Canada icon font');
  }
});

const MARKS = {
  flight: 'passengers', dest: 'plane-ring', status: 'bell', boarding: 'boarding-pass',
  depart: 'takeoff', time: 'timer', landing: 'landing', baggage: 'suitcase',
};

test('every icon class is drawn from its own file in logos/icons', () => {
  const css = rd('css/font.css');
  assert.match(css, /\.ac-ico::before \{ content:'' !important; display:block; width:1em; height:1em;[^}]*background-color:currentColor;/);
  for (const [cls, file] of Object.entries(MARKS)) {
    const re = new RegExp(`\\.ac-ico-${cls}::before\\s*\\{ -webkit-mask-image:url\\('\\.\\./logos/icons/${file}\\.svg'\\);\\s+mask-image:url\\('\\.\\./logos/icons/${file}\\.svg'\\); \\}`);
    assert.match(css, re, cls);
    assert.ok(fs.existsSync(path.join(ICONS, file + '.svg')), file + '.svg');
  }
});

test('every icon the boards ask for has a drawing, and one without paints nothing', () => {
  const css = rd('css/font.css');
  const asked = new Set();
  for (const f of walk(SITE).filter((x) => /\.(js|html)$/.test(x))) {
    for (const m of fs.readFileSync(f, 'utf8').matchAll(/ac-ico-([a-z]+)/g)) asked.add(m[1]);
  }
  assert.ok(asked.size >= 8);
  for (const cls of asked) assert.ok(MARKS[cls], `ac-ico-${cls} is used but has no drawing`);
  assert.match(css, /\.ac-ico::before \{[^}]*mask-image:linear-gradient\(transparent, transparent\); \}/);
});

test('the title badge, the lane arrows and the hotel ads use our files too', () => {
  const over = rd('css/display-overrides.css');
  assert.match(over, /\.fids-banner \.fids-board-icon::before \{[^}]*mask: url\('\.\.\/logos\/icons\/takeoff\.svg'\)/);
  assert.match(over, /\[data-fids-mode="arr"\] \.fids-banner \.fids-board-icon::before \{[^}]*mask-image: url\('\.\.\/logos\/icons\/landing\.svg'\)/);
  assert.match(over, /\.g8-lanes-pd \.g8-pd-arr::before \{[^}]*mask: url\('\.\.\/logos\/icons\/arrow-diagonal\.svg'\)/);
  const ads = rd('css/hotel-ads.css');
  assert.match(ads, /\.axr-loc-pin::before\{[^}]*mask:url\('\.\.\/logos\/icons\/plane\.svg'\)/);
  assert.match(ads, /\.axr-loc-line \+ \.axr-loc-line \.axr-loc-pin::before\{[^}]*mask-image:url\('\.\.\/logos\/icons\/home\.svg'\)/);
});

// v24298 — the kit symbol each file now draws
const KIT = {
  'takeoff.svg': 'departures', 'landing.svg': 'arrivals', 'suitcase.svg': 'baggage',
  'boarding-pass.svg': 'boarding-pass', 'arrow-diagonal.svg': 'arrow-up-right', 'bell.svg': 'alarm',
  'timer.svg': 'clock', 'passengers.svg': 'passenger', 'plane-ring.svg': 'plane-circle',
  'plane.svg': 'plane', 'home.svg': 'home',
};

test('every icon file says where it came from: a symbol of Orion Nord Icons 1.5', () => {
  const files = fs.readdirSync(ICONS).filter((f) => f.endsWith('.svg')).sort();
  assert.deepEqual(files, Object.keys(KIT).sort());
  for (const f of files) {
    const svg = fs.readFileSync(path.join(ICONS, f), 'utf8');
    const m = /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="([-\d. ]+)"><!-- Orion Nord Icons 1\.5 \(([a-z-]+)\), drawn for this project --><path d="[^"]+"\/><\/svg>$/.exec(svg);
    assert.ok(m, f);
    assert.equal(m[2], KIT[f], f + ' draws ' + KIT[f]);
    // cropped square to its ink: one font-size, one visible size
    const vb = m[1].split(' ').map(Number);
    assert.equal(vb.length, 4);
    assert.equal(vb[2], vb[3], f + ' is square');
    assert.doesNotMatch(svg, /<image|<text|font-family|fill=/, f + ' is plain shapes, its colour from the mask');
    assert.doesNotMatch(svg, /Material Symbols|Vecteezy/, f + ' is no longer the file it replaced');
  }
  // the Apache text stays for the Material drawings still inlined elsewhere
  assert.match(fs.readFileSync(path.join(ICONS, 'LICENSE-Apache-2.0.txt'), 'utf8'), /Apache License\s+Version 2\.0, January 2004/);
});

test('on a Porter gate, Porter\'s own art stays and nothing is drawn over it', () => {
  const over = rd('css/display-overrides.css');
  const at = over.indexOf('.ac-ico-boarding::before,\nhtml body[data-gate-airline="PD"]');
  assert.ok(at > 0);
  const rule = over.slice(at, over.indexOf('}', at));
  assert.match(rule, /content: '' !important;\s+display: none !important;/);
  assert.match(over, /\[data-gate-airline="PD"\][^{]* \.ac-ico-boarding \{\s+background-image: url\('\/logos\/airlines\/canadian\/porter\/tickets\.svg'\)/);
});
