'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '..');
const staticRoot = path.join(repoRoot, 'fids-current');

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });
}

test('the public directory contains no development or source-package debris', () => {
  const forbiddenDirectories = new Set([
    '__qr', 'models', 'patch-notes', 'tests', 'tools', 'various-assorted-images', 'worker'
  ]);
  for (const name of forbiddenDirectories) {
    assert.equal(fs.existsSync(path.join(staticRoot, name)), false, `${name}/ must not be publicly deployed`);
  }

  const forbiddenExtensions = new Set([
    '.ai', '.bak', '.cdr', '.eps', '.ipynb', '.md', '.pdf', '.py', '.rtf', '.sh', '.txt', '.zip'
  ]);
  // ONE carve-out, and it is the opposite case to the Dinamo licence that
  // must never be published: the SIL Open Font License REQUIRES its text to
  // travel with any redistribution of the font files, and serving woff2 to a
  // browser is redistribution. So this .txt is not debris — it is the
  // condition on which those faces may be here at all. Named exactly, by
  // full path, so it exempts that file and nothing else.
  // v24039 — the second is the same case for Google's Material Symbols: the
  // Apache License 2.0 asks for its text to go with any redistribution, and
  // six of the board's icons (logos/icons/) are those files.
  const licensedText = new Set([
    path.join(staticRoot, 'fonts', 'bricolage', 'OFL.txt'),
    // v24298 - Orion Nord, the board face: a modified Inter (OFL 1.1) with
    // the upright g of Work Sans (OFL 1.1), so both texts travel with it
    path.join(staticRoot, 'fonts', 'orion-nord', 'OFL.txt'),
    path.join(staticRoot, 'fonts', 'orion-nord', 'Work-Sans-OFL.txt'),
    // the two faces of the Algonquin Resort page
    path.join(staticRoot, 'fonts', 'alegreya', 'OFL.txt'),
    path.join(staticRoot, 'fonts', 'libre-caslon-text', 'OFL.txt'),
    // the two faces of the hotel lists
    path.join(staticRoot, 'fonts', 'playfair-display', 'OFL.txt'),
    path.join(staticRoot, 'fonts', 'montserrat', 'OFL.txt'),
    path.join(staticRoot, 'logos', 'icons', 'LICENSE-Apache-2.0.txt'),
    // the Meteocons weather icons' MIT notice, which must travel with them
    path.join(staticRoot, 'logos', 'weather', 'animated', 'LICENSE-MIT.txt')
  ]);
  const debris = walk(staticRoot).filter((file) =>
    forbiddenExtensions.has(path.extname(file).toLowerCase()) && !licensedText.has(file));
  assert.deepEqual(debris, []);
  for (const f of licensedText) {
    assert.ok(fs.existsSync(f), `${path.basename(f)} must ship beside the fonts it licenses`);
    assert.match(fs.readFileSync(f, 'utf8'), /SIL Open Font License, Version 1\.1|Apache License\s+Version 2\.0, January 2004|^MIT License\n\nCopyright \(c\) [^\n]+\n\nPermission is hereby granted, free of charge/m, 'the carve-out is for an open-licence text only');
  }
});

test('public filenames do not contain copy suffixes or generated download names', () => {
  const bad = walk(staticRoot).filter((file) => {
    const name = path.basename(file);
    return /ChatGPT Image/i.test(name) || /\(\d+\)/.test(name) || /\s\d+\.[^.]+$/.test(name);
  });
  assert.deepEqual(bad, []);
});

test('only supported production pages sit at the public root', () => {
  const pages = fs.readdirSync(staticRoot)
    .filter((name) => name.endsWith('.html'))
    .sort();
  assert.deepEqual(pages, [
    // (designer.html, the Template Designer, retired in v24238)
    'app.html', 'bids.html', 'fids.html', 'gids.html',
    // The homepage of www.orionconnected.com and its Credits & Contact page,
    // served at "/" and "/credits" on that host and the bare domain
    // (worker-entry.js homeRoute; tests/homepage.test.js).
    'home.html', 'credits.html',
    // v23759 — the heritage archive: a chooser for carriers that no longer
    // fly, each opening a gate board rendered in that carrier's identity with
    // an invented schedule. Deliberately standalone — it pulls its own small
    // script rather than fids-core.js, so the archive cannot be broken by a
    // change to the live boards.
    'heritage.html',
    // The archive board itself, standalone for the same reason and more
    // strictly: it loads only its own script and stylesheet, makes no network
    // request at all, and reads no clock but the one it depicts. The heritage
    // gate built INSIDE the live board spent its life being overwritten — the
    // live refresh timer painted that day's real flights over a 1998
    // demonstration every five minutes, because a board wired to a feed will
    // eventually be given one. tests/heritage-board-standalone.test.js asserts
    // the isolation by name, and asserts the recalled network too: Air
    // Atlantic flew Halifax from Moncton and nowhere else, Air Nova never flew
    // Toronto, and there is no flight 666.
    'heritage-board.html',
    'index.html', 'menu.html', 'picker.html', 'rotate.html',
    // v23798 — the page a TV opens once and never again. It generates a
    // six-character identity, keeps it, and shows it until an admin claims the
    // screen from the console; then it hands over to the board it was assigned.
    // Deliberately standalone and tiny: it is the first thing a new display
    // ever loads, often over an airport network, and it must work when the
    // registry does not answer.
    'screen.html',
    // The air traffic screen: the planes the airport receiver hears around
    // the airport, on a map beside their list (js/traffic.js), for an
    // airport listed in FIDS_TRAFFIC_AIRPORTS (fids-core.js).
    'traffic.html',
    // v23265 — the multi-airport tour: rotate.html's scene rotation plus an
    // airport layer and an arrival card between them.
    'tour.html'
  ].sort());
});

test('public text files contain no hidden control characters', () => {
  const textExtensions = new Set(['.css', '.html', '.js', '.json', '.svg']);
  const bad = [];
  for (const file of walk(staticRoot).filter((item) => textExtensions.has(path.extname(item)))) {
    const text = fs.readFileSync(file, 'utf8');
    if (/[\x00-\x08\x0B\x0C\x0E-\x1F]/.test(text)) bad.push(path.relative(staticRoot, file));
  }
  assert.deepEqual(bad, []);
});
