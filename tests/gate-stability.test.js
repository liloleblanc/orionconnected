'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..', 'fids-current');
const core = fs.readFileSync(path.join(root, 'js', 'fids-core.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'css', 'display-overrides.css'), 'utf8');
const flightCss = fs.readFileSync(path.join(root, 'css', 'flight-display.css'), 'utf8');
const baggageCss = fs.readFileSync(path.join(root, 'css', 'baggage-display.css'), 'utf8');

test('boarding fit has no standing resize heartbeat', () => {
  assert.doesNotMatch(core, /_gateFitTick\s*=\s*setInterval/);
  assert.match(core, /addEventListener\('resize', window\._gateFitResizeHandler/);
  assert.match(core, /function gateLanguageLayout\(root\)/);
  assert.match(core, /function gateAutofit\(root\)[\s\S]*gateLanguageLayout\(root\);/);
  const periodicScan = core.slice(core.indexOf('function _scanAndUpgrade()'), core.indexOf('// Initial scan after a tick'));
  assert.doesNotMatch(periodicScan, /g8-board-lane/);
  assert.match(css, /\.g8-board-grp-num[\s\S]*transition:\s*none\s*!important/);
});

test('aircraft enrichment uses the flight operating date and persists the type', () => {
  assert.match(core, /fidsLocalDateKey\(currentFlight\._sortTs\s*\|\|\s*Date\.now\(\)/);
  assert.match(core, /_acResolvedPut\(currentFlight,/);
  assert.match(core, /if \(changed && typeof requestGateRebuild === 'function'\) requestGateRebuild\(\)/);
});

test('all display entry points load the date-context helper before core', () => {
  // The core cache-buster is read from fids-core.js itself rather than pinned
  // as a literal: the pinned form broke on every release bump and taught
  // nothing when it did. Matching the HTML against the live tag also catches
  // the real failure mode — a bumped FIDS_BUILD_TAG whose ?v= busters were
  // not bumped with it, which would strand every deployed screen on cache.
  const buildTag = (core.match(/var FIDS_BUILD_TAG = 'v(\d+)'/) || [])[1];
  assert.ok(buildTag, 'fids-core.js must declare FIDS_BUILD_TAG');
  for (const file of ['fids.html', 'gids.html', 'bids.html']) {
    const html = fs.readFileSync(path.join(root, file), 'utf8');
    const helper = html.indexOf('js/gate-date-context.js?v=');
    const main = html.indexOf(`js/fids-core.js?v=${buildTag}`);
    assert.ok(helper >= 0, `${file} is missing the date helper`);
    assert.ok(main >= 0, `${file} must bust fids-core.js at the current build tag v${buildTag}`);
    assert.ok(main > helper, `${file} must load the date helper before core`);
    // v23925 — the status words now live in three files that must move
    // together: the router names the airport's word, core turns it into the
    // board's status, and fids-v2.js prints it. A new core running against a
    // cached old router or status map would print "Boarding" for a final call
    // or "Scheduled" for a gate closed, so the two shared scripts carry the
    // build tag too.
    for (const shared of ['js/feed-router.js', 'js/fids-v2.js']) {
      const m = html.match(new RegExp(shared.replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&') + '\\?v=(\\d+)'));
      assert.ok(m, `${file} must load ${shared} with a cache buster`);
      assert.equal(m[1], buildTag, `${file} must bust ${shared} at the current build tag v${buildTag}`);
    }
  }
  // v23925 — and every other page that loads the shared router: the companion
  // app (which reads the router's new 'final' word) and the studio player
  // (studio-data.js reads it too). A router change that left one of them on a
  // cached old copy would print the old words there. (The studio editor shows
  // example flights and has no router: tests/studio-easy.test.js.)
  for (const file of ['app.html', 'js/studio-player.js']) {
    const src = fs.readFileSync(path.join(root, file), 'utf8');
    const all = src.match(/feed-router\.js\?v=(\d+)/g) || [];
    assert.ok(all.length > 0, `${file} must load feed-router.js with a cache buster`);
    for (const one of all) {
      assert.equal(one.replace(/^.*\?v=/, ''), buildTag, `${file} must bust feed-router.js at the current build tag v${buildTag}`);
    }
  }
});

test('gate rendering carries one status key and a next-day context', () => {
  // v23968 — one key, and it is the airport's word: Scheduled stays Scheduled.
  assert.match(core, /if \(!stKey\) stKey = 'scheduled';/);
  assert.doesNotMatch(core, /stKey === 'scheduled' \|\| !stKey\) stKey = 'ontime'/);
  // v23935 — the day lines under the rail times (tests/gate-next-day.test.js).
  assert.match(core, /stKey:\s*stKey,[\s\S]*dayBoard:\s*_dayBoard,\s*dayDepart:\s*_dayDepart,\s*dayArrive:\s*_dayArrive/);
});

test('diverted flights use a full red row on flight and baggage boards', () => {
  // v24198 — one red on every row, #A61B2B (white 7.47:1): the even rows'
  // lighter strip (#DA3544, v23967) made two diverted rows two reds.
  // tests/status-rows-one-colour.test.js holds every status row to one colour.
  assert.doesNotMatch(flightCss, /row-diverted[^}]*#185A9D/i);
  assert.doesNotMatch(baggageCss, /row-diverted[^}]*#185A9D/i);
  assert.match(css, /tr\.row-diverted:nth-child\(n\) > td,[\s\S]*?bidsv2-row-diverted:nth-child\(n\) \{\s*background-color:\s*#A61B2B\s*!important/);
  assert.doesNotMatch(css, /row-diverted:nth-child\((odd|even)\)/);
});

test('the gate banner date refreshes itself over a day boundary', () => {
  // The date is painted once by the gate rebuild and _computeGateKey has no
  // time term, so without a heartbeat an overnight gate with no data churn
  // shows yesterday until its flight data next moves — measured at six hours
  // on a real board. The node has to carry its zone and the day it was built
  // for, and the existing 5s clock tick has to roll it when that day changes.
  assert.match(core, /<div class="octb-date" data-tz="' \+ _e\(_tbTz\) \+ '" data-day="' \+ _e\(_tbDay1\) \+ '">/);
  assert.match(core, /_tbDay1 = _ocLocalDayKey\(_tbTz \|\| null\)/);
  assert.match(core, /function _ocLocalDayKey\(tz\)/);
  const tick = core.slice(core.indexOf('/* Local-time shelf clock'), core.indexOf('/* Accor hotel slide'));
  assert.match(tick, /querySelectorAll\('\.octb-date\[data-tz\]'\)/);
  assert.match(tick, /getAttribute\('data-day'\) === day\) continue/);
  assert.match(tick, /innerHTML = _ocClockDate\(new Date\(\), dtz \|\| null\)/);
  // The rebuild must NOT be the mechanism: a day term in the gate key repaints
  // the whole screen unattended at midnight, which is what v23166 and the
  // aircraft retry both exist to prevent.
  const gateKey = core.slice(core.indexOf('var _computeGateKey = function ()'));
  assert.doesNotMatch(gateKey.slice(0, 400), /_ocLocalDayKey|fidsLocalDateKey|dayKey/);
});

test('the gate banner never paints text in its own background colour', () => {
  // --airline-r1 is the carrier's DARK shade: it backs the date bar and inks
  // the clock. Porter's r1 is #EFE8DA, the cream the band is made of, and the
  // old guard only rejected the literal '#FFFFFF' — so it was painted onto
  // itself at 1.08:1. The guard is luminance now, falling back to the
  // carrier's own r1Text ink.
  // Scoped to the --airline-r1 publication on purpose. The same string guard
  // still appears on _silkDark, where Porter's cream IS the intended band
  // (v23120) and _silkLum already darkens the ink for it, and on --banner-bg,
  // which has the same latent bug but paints a different surface.
  const r1From = core.indexOf("+ ';--airline-r1:'");
  const r1To = core.indexOf("+ ';--airline-accent-ink:'");
  assert.ok(r1From >= 0 && r1To > r1From, 'could not isolate the --airline-r1 publication');
  const r1Pub = core.slice(r1From, r1To);
  assert.doesNotMatch(r1Pub, /!== '#FFFFFF'/);
  assert.match(r1Pub, /_hexIsLight\(s\.r1\)/);
  assert.match(core, /\(s\.r1Text && !_hexIsLight\(s\.r1Text\)\) \? s\.r1Text : '#0c1119'/);
  // And the date, which sits ON that bar, must not be coloured with it.
  //
  // v23644 — these two now read .g8-wrap, not .g8-ap-YQM. The banner treatment
  // built for Moncton was rolled out to every airport, so the ink rules moved
  // from airport-scoped to global. The INVARIANT is unchanged and is the whole
  // point of this test: the clock sits on the BAND and takes --airline-r1; the
  // date sits ON the --airline-r1 bar and must never be inked with it, or it
  // is painted onto itself.
  //
  // The date assertion is deliberately left un-scoped — it now rejects that
  // pairing anywhere in the stylesheet rather than only under one airport,
  // which is stricter than before, not weaker.
  assert.doesNotMatch(css, /\.octb-date \{\s*color: var\(--airline-r1/);
  assert.match(css, /\.g8-wrap \.g8-r1-timebox \.octb-clock \{\s*color: var\(--airline-r1/);
});

test('the bilingual gate titles fit their pill instead of being cut', () => {
  // gateLanguageLayout stacks an over-wide title by adding .g8-lane-stacked,
  // and the stacking rules work by setting the two halves to display:block.
  // The titles are display:flex, where a flex item ignores display:block — so
  // the stack has been dead since they became flex, every title carries the
  // class regardless, and long strings were simply clipped ('Embarquemen').
  // Measured on the shipped board: 17px over at 1920x1080, 22px at 1366x768.
  assert.match(core, /function _gateTitleFit\(root\)/);
  assert.match(core, /gateLanguageLayout\(root\);\s*\n\s*_gateTitleFit\(root\);/);
  // Shrink by RATIO, so the separator keeps its size relative to the words.
  assert.match(core, /bases\[j\] \* ratio/);
  // Cached on text+width like the other fitters, so it is shrink-only and
  // re-measures when the column width changes.
  assert.match(core, /dataset\.titleFitKey/);
});

test('the shelf code follows the carrier, and the aircraft hold is logo-only', () => {
  // v23472 painted the value-line code a flat #4DA3FF, so the same YYZ rendered
  // in two colours on one screen — accent red in the left column, blue here.
  const from = css.indexOf('v23472 — THE VALUE-LINE CODE');
  const to = css.indexOf('v23476 — AND IT CLEARS THE CARD EDGE');
  assert.ok(from >= 0 && to > from, 'could not isolate the value-line code block');
  const codeBlock = css.slice(from, to);
  assert.doesNotMatch(codeBlock, /color:\s*#4DA3FF/);
  assert.match(codeBlock, /--airline-accent-ink/);
  // The hold panel is the carrier mark alone — no 'Aircraft details updating'.
  assert.doesNotMatch(core, /v2-rc-aircraft-hold-text/);
  assert.match(core, /acUpdating:\{ en:'Aircraft details updating'/);  // string kept in TL
});

test('the silk airport logo rule outranks the ID branch that collapsed it', () => {
  // v23496 — flight-display.css lists .fids-airport-pill #fidsAirportLogoImg (1,1,0)
  // beside the class branch. The static main-board <img id="fidsAirportLogoImg">
  // matched it, so height:auto beat the silk theme's height:84px (0,3,1) — one ID
  // outranks three classes regardless of sheet order. Inside the shrink-to-fit silk
  // pill, auto height on an SVG with no intrinsic px size resolves to 0 and the pill
  // collapses onto it. Bisected: id present -> 0x0, id removed -> 74.88x84.
  const silk = css.slice(css.indexOf('v23496 — ONE RULE GOVERNS THE SILK AIRPORT LOGO'));
  assert.ok(silk.length > 0, 'the silk airport-logo rule must carry its reasoning');
  const rule = silk.slice(0, silk.indexOf('}') + 1);
  // Both ID branches present — this is what wins the cascade.
  assert.match(rule, /body\[data-fids-banner="silk"\] \.fids-airport-pill #fidsAirportLogoImg/);
  assert.match(rule, /body\[data-fids-banner="silk-acadian"\] \.fids-airport-pill #fidsAirportLogoImg/);
  // A DEFINITE height and a DEFINITE max-height, both in px. That is the invariant,
  // not the particular number: max-height:72% against an auto-height pill is
  // circular, so a winning height alone would still have been clamped to zero.
  // Pinning the literal 84 made this test fail the moment the logo was made bigger
  // in v23500, which is a test asserting a design choice rather than a defect.
  assert.match(rule, /(^|\s)height: \d+px !important/m);
  assert.match(rule, /max-height: \d+px !important/);
  assert.doesNotMatch(rule, /max-height: \d+% !important/, 'a percentage max-height is what collapsed it');
  // The element the rule has to reach still carries that id.
  const fidsHtml = fs.readFileSync(path.join(root, 'fids.html'), 'utf8');
  assert.match(fidsHtml, /id="fidsAirportLogoImg"/);
});
