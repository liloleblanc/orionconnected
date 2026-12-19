'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// THE HUNDREDTH YEAR OF LUFTHANSA ON THE BOARDING STRIP, TO 31 DEC 2026.
//
// While a Lufthansa flight boards, the white strip under the flight facts
// wears the Lufthansa centenary mark (the number 100 with the crane across its
// 1, over 1926 | 2026, in Lufthansa navy) on the left of "Now Boarding", in
// the place of the mark of the carrier, with the Star Alliance star as the
// divider between the two languages, as a United gate wears the United mark
// (tests/united-centennial.test.js). It ends by itself at the airport's own
// midnight going into 1 January 2027.
//
// The traps this guards:
//  · the cut-off counted on the host's or UTC's calendar — at 20:00 on
//    31 December in New York it is already 1 January in UTC, and in Tokyo it
//    is 1 January hours before it is anywhere in Europe;
//  · an airline of the Lufthansa group other than Lufthansa getting the mark
//    (Lufthansa City Airlines, CityLine, Eurowings, Discover, Austrian, SWISS
//    and Brussels keep their own strip), and a United gate getting both marks;
//  · the mark turning like the emblem it stands for: its dates would read
//    mirrored halfway round, so it is still, and no animation is written;
//  · the words shrinking: an image takes no room until it loads and the fitter
//    sizes the words beside it once, so the box of the mark is held, and the
//    row keeps the height the star at its end gave it;
//  · the strip builder run where the switch is not loaded (the sandbox of
//    tests/one-language-pairs.test.js): the switch is asked by typeof first.
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const CORE = fs.readFileSync(path.join(ROOT, 'fids-current', 'js', 'fids-core.js'), 'utf8');
const OVR = fs.readFileSync(path.join(ROOT, 'fids-current', 'css', 'display-overrides.css'), 'utf8');
const ART = path.join(ROOT, 'fids-current', 'logos', 'airlines', 'european', 'lufthansa-100-years.svg');

function bracketed(at, open) {
  let i = CORE.indexOf(open, at), depth = 0;
  for (; i < CORE.length; i++) {
    if (CORE[i] === '{') depth++;
    else if (CORE[i] === '}' && --depth === 0) break;
  }
  return CORE.slice(at, i + 1);
}
function fnSource(name) {
  const at = CORE.indexOf('function ' + name + '(');
  assert.ok(at >= 0, name + ' must exist in fids-core.js');
  return bracketed(at, '{');
}
function varObjSource(name) {
  const at = CORE.indexOf('var ' + name + ' = {');
  assert.ok(at >= 0, name + ' must be declared in fids-core.js');
  return bracketed(at, '{') + ';';
}

const SRC = [varObjSource('LH_CENTENNIAL'), fnSource('fidsLocalDateKey'), fnSource('_lhCentennialOn')].join('\n');
const box = { Intl, Date, Object, String };
vm.createContext(box);
vm.runInContext(SRC, box);
const { _lhCentennialOn, LH_CENTENNIAL } = box;

// Local wall time → UTC instant, for a fixed winter offset (no airport here
// changes its clocks between late December and early January).
const local = (wall, offsetMin) => Date.parse(wall + 'Z') - offsetMin * 60000;

// Airports Lufthansa serves, with their winter offsets from UTC in minutes.
const AIRPORTS = [
  ['Europe/Berlin', 60], ['Europe/London', 0], ['America/New_York', -300], ['America/Chicago', -360],
  ['America/Los_Angeles', -480], ['America/Toronto', -300], ['America/Sao_Paulo', -180],
  ['Africa/Johannesburg', 120], ['Asia/Dubai', 240], ['Asia/Kolkata', 330], ['Asia/Singapore', 480],
  ['Asia/Tokyo', 540],
];

test('the last day is 31 December 2026, on the airport\'s own calendar', () => {
  assert.equal(LH_CENTENNIAL.last, '2026-12-31');
  for (const [tz, off] of AIRPORTS) {
    assert.equal(_lhCentennialOn('LH', tz, local('2026-12-31T23:59:30', off)), true, tz + ': still on at 23:59:30 on 31 December');
    assert.equal(_lhCentennialOn('LH', tz, local('2027-01-01T00:00:30', off)), false, tz + ': off at 00:00:30 on 1 January');
  }
});

test('on every day of the year before the end, off every day after', () => {
  for (const [tz, off] of AIRPORTS) {
    for (const day of ['2026-01-06', '2026-04-15', '2026-11-29', '2026-12-25']) {
      assert.equal(_lhCentennialOn('LH', tz, local(day + 'T12:00:00', off)), true, tz + ' ' + day);
    }
    for (const day of ['2027-01-01', '2027-04-15', '2030-06-01']) {
      assert.equal(_lhCentennialOn('LH', tz, local(day + 'T12:00:00', off)), false, tz + ' ' + day);
    }
  }
});

test('the cut-off does not follow UTC: New York at 20:00 on 31 December, Tokyo at 08:00 on 1 January', () => {
  // 20:00 EST on 31 Dec is 01:00 UTC on 1 Jan: UTC is already past the end.
  assert.equal(_lhCentennialOn('LH', 'America/New_York', Date.parse('2027-01-01T01:00:00Z')), true);
  // 08:00 on 1 Jan in Tokyo is still 31 Dec in UTC (23:00): Tokyo is already past it.
  assert.equal(_lhCentennialOn('LH', 'Asia/Tokyo', Date.parse('2026-12-31T23:00:00Z')), false);
  // Kolkata, half an hour off the hour: on at 23:59 on 31 December, off at 00:01 on 1 January
  assert.equal(_lhCentennialOn('LH', 'Asia/Kolkata', Date.parse('2026-12-31T18:29:00Z')), true);
  assert.equal(_lhCentennialOn('LH', 'Asia/Kolkata', Date.parse('2026-12-31T18:31:00Z')), false);
});

test('Lufthansa only: LH and DLH; the airlines of its group, its partners and United keep their strip', () => {
  const ts = local('2026-11-29T12:00:00', 60);
  for (const code of ['LH', 'DLH', 'lh', ' LH ']) assert.equal(_lhCentennialOn(code, 'Europe/Berlin', ts), true, code);
  for (const code of ['VL', 'CL', 'EN', '4Y', 'EW', 'OS', 'LX', 'SN', 'UA', 'UAL', 'AC', 'LHX', 'CLH', '', null, undefined]) {
    assert.equal(_lhCentennialOn(code, 'Europe/Berlin', ts), false, String(code));
  }
});

test('the answer does not depend on the machine\'s own time zone', () => {
  const probe = SRC + '\n;process.stdout.write(JSON.stringify(['
    + "_lhCentennialOn('LH','Europe/Berlin'," + local('2026-12-31T23:59:30', 60) + '),'
    + "_lhCentennialOn('LH','Europe/Berlin'," + local('2027-01-01T00:00:30', 60) + '),'
    + "_lhCentennialOn('LH','America/Los_Angeles'," + local('2026-12-31T23:59:30', -480) + '),'
    + "_lhCentennialOn('LH','America/Los_Angeles'," + local('2027-01-01T00:00:30', -480) + ')]))';
  for (const TZ of ['Pacific/Kiritimati', 'Pacific/Pago_Pago', 'UTC', 'Asia/Kathmandu']) {
    const out = execFileSync(process.execPath, ['-e', probe], { env: { ...process.env, TZ } }).toString();
    assert.deepEqual(JSON.parse(out), [true, false, true, false], 'host TZ=' + TZ);
  }
});

test('the strip builder wears it only while boarding, only through the switch, never with the United mark', () => {
  const strip = fnSource('_boardWelcomeStripHtml');
  assert.match(strip, /var _lh100 = !_u100 && \/\^\(boarding\|finalcall\|final-call\|final\)\$\/\.test\(String\(_stripState \|\| ''\)\)\s*&& \(typeof _lhCentennialOn === 'function'\) && _lhCentennialOn\(airlineCode, tz, Date\.now\(\)\);/,
    'on only while the strip says Now Boarding, only when _lhCentennialOn says so, and the switch is asked before tz is read');
  // the United statement and the lines both tests pin stay as they are
  assert.match(strip, /var _u100 = \/\^\(boarding\|finalcall\|final-call\|final\)\$\/\.test\(String\(_stripState \|\| ''\)\)\s*&& \(typeof _uaCentennialOn === 'function'\) && _uaCentennialOn\(airlineCode, tz, Date\.now\(\)\);/);
  assert.match(strip, /_bwMidWords = _gateLbl\('nowBoarding', _frF, function \(w\) \{ return w; \}, ' <span class="g8-bw-sep">\|<\/span> ', true\);/, 'every strip keeps the bar');
  const united = "      if (_u100 && _bwStar) _bwMidWords = _gateLbl('nowBoarding', _frF, function (w) { return w; }, ' <span class=\"g8-bw-star g8-bw-star-mid\">' + _bwStar + '</span> ', true);\n";
  const lufthansa = united.replace('_u100 && _bwStar', '_lh100 && _bwStar');
  assert.ok(strip.includes(united + '      // and on a Lufthansa gate in its hundredth year\n' + lufthansa), 'the star is the divider on a line of its own, after the United one');
  // a row filed under DLH has no ALLIANCE_MAP entry: the star is made here, behind the switch
  assert.match(strip, /if \(_lh100 && !_bwStar\) \{[\s\S]{0,200}?_bwStar = '<img class="g8-r1-star g8-r1-alliance-star" src="' \+ ALLIANCE_LOGOS\.star\.replace\('star-3d-tile\.jpg', 'star-3d-symbol\.webp'\)/);
  // the markup: its own branch, between the United one and the plain strip
  const markup = strip.slice(strip.indexOf('var _bwMid;'));
  const branch = markup.slice(markup.indexOf('} else if (_lh100) {'), markup.lastIndexOf('} else {'));
  assert.ok(markup.indexOf('if (_u100) {') < markup.indexOf('} else if (_lh100) {'), 'after the United branch');
  assert.match(branch, /'<img class="g8-bw-lh100" src="\/logos\/airlines\/european\/lufthansa-100-years\.svg\?v=\d+" width="598" height="385" alt="">'/,
    'the mark, its box held by its width and height, no words in the markup (the dates are the artwork, alt is empty)');
  assert.match(branch, /'<div class="g8-bw-text">' \+ _bwMidWords \+ '<\/div>'/);
  assert.match(branch, /\(_bwStar && !_lh100StarMid \? '<span class="g8-bw-star">' \+ _bwStar \+ '<\/span>' : ''\)/, 'one language: the star after the words, once');
  // still: none of the turning mark of the carrier, nothing of the United mark
  for (const s of ['g8-bw-emblem', '_bwSpin', '--rond-delay', 'g8-bw-u100', 'united']) assert.ok(!branch.includes(s), s + ' is not on the Lufthansa branch');
  assert.equal(markup.split('lufthansa-100-years.svg').length - 1, 1, 'the mark is drawn nowhere else');
  assert.match(strip, /'<div class="g8-bw-mid' \+ \(_u100 \? ' g8-bw-u100-mid' : ''\) \+ \(_lh100 \? ' g8-bw-lh100-mid' : ''\) \+ '">'/);
});

function rulesFor(cls) {
  const out = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(OVR))) if (m[1].includes(cls)) out.push({ sel: m[1].trim(), body: m[2] });
  return out;
}

test('the CSS: scoped to the strip, the box held, the row kept, nothing that moves', () => {
  const GUARDS = 'html body' + ':not(#_)'.repeat(16) + ' .g8-board-welcome ';
  for (const cls of ['g8-bw-lh100', 'g8-bw-star-mid']) {
    const rules = rulesFor(cls);
    assert.ok(rules.length, cls + ' has rules');
    for (const r of rules) assert.match(r.sel, /\.g8-board-welcome /, cls + ' rule is scoped to the boarding strip: ' + r.sel.slice(-80));
  }
  const mark = rulesFor('.g8-bw-lh100 ').concat(rulesFor('.g8-bw-lh100{')).filter((r) => /\.g8-bw-lh100\s*$/.test(r.sel));
  assert.equal(mark.length, 1, 'one rule sizes the mark');
  assert.ok(mark[0].sel.endsWith(GUARDS + '.g8-bw-lh100'), 'sixteen guards, scoped to the strip');
  assert.match(mark[0].body, /height: clamp\(44px, 6\.4vh, 80px\) !important;/, 'the height of the mark it stands for');
  assert.match(mark[0].body, /aspect-ratio: 598 \/ 385 !important;/, 'its width held before it loads');
  assert.match(mark[0].body, /width: auto !important;/);
  const mid = rulesFor('.g8-bw-lh100-mid').find((r) => /min-height/.test(r.body));
  assert.ok(mid && mid.sel.endsWith(GUARDS + '.g8-bw-mid.g8-bw-lh100-mid') && /min-height: clamp\(48px, 7vh, 82px\) !important;/.test(mid.body), 'the row keeps the height the star gave it');
  for (const r of rulesFor('g8-bw-lh100')) assert.doesNotMatch(r.body, /animation|transition|transform|filter|background/, 'nothing moves, nothing is painted over it: ' + r.sel.slice(-40));
  // the block: after the United block and its still media query, before the sign blocks the
  // tests of the sign read to the end of the file, and never at the end of the file itself
  const at = OVR.indexOf('2026 — THE HUNDREDTH YEAR OF LUFTHANSA on the boarding strip');
  assert.ok(at > OVR.indexOf('2026-10-30 — 100 YEARS OF UNITED on the boarding strip'), 'after the United block');
  const united = OVR.slice(OVR.indexOf('2026-10-30 — 100 YEARS OF UNITED on the boarding strip'));
  assert.ok(OVR.indexOf('@media (prefers-reduced-motion: reduce)', OVR.indexOf('2026-10-30 — 100 YEARS OF UNITED')) < at, 'after its still media query');
  assert.ok(united.indexOf('@media (prefers-reduced-motion: reduce)') < united.indexOf('2026 — THE HUNDREDTH YEAR OF LUFTHANSA'));
  assert.ok(at < OVR.indexOf('v23773 — THE SIGN, TO THE PICTURE'), 'before the sign blocks');
  assert.ok(OVR.trimEnd().length - at > 10000, 'not at the end of the file');
});

test('the art: the supplied mark, one navy, no clip, its frame the drawing', () => {
  const svg = fs.readFileSync(ART, 'utf8');
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 598 385">/, 'no size of its own: the frame alone, 598 by 385');
  assert.doesNotMatch(svg, /<svg[^>]*\s(?:width|height)=/);
  assert.doesNotMatch(svg, /clip|style=|rgb\(|<text|<image|<script|<metadata|class=/i);
  const paths = svg.match(/<path [^>]*\/>/g);
  assert.equal(paths.length, 13, 'the 100, the crane, and 1926 | 2026');
  for (const p of paths) assert.match(p, /^<path fill="#05164D" d="M [^"]+"\/>$/, 'one ink, written as the hex it is');
  // the navy of Lufthansa, the bar of its gates
  assert.match(fs.readFileSync(path.join(ROOT, 'fids-current', 'data', 'airline-colors.js'), 'utf8'), /'LH': \{ r1:'#05164D'/);
  const manifest = fs.readFileSync(path.join(ROOT, 'fids-current', 'assets', 'asset-manifest.json'), 'utf8');
  assert.ok(manifest.includes('lufthansa-100-years.svg'), 'it is in the asset manifest');
  // the other forms of the mark were not copied into the public folder
  for (const ext of ['ai', 'pdf', 'png']) assert.ok(!fs.existsSync(ART.replace(/\.svg$/, '.' + ext)), ext);
  const note = fs.readFileSync(path.join(ROOT, 'docs', 'licenses', 'lufthansa-100-years.md'), 'utf8');
  for (const s of ['lufthansa-100-years.svg', '_lhCentennialOn', 'tests/lufthansa-centennial.test.js', 'd5f638722792dbdead8331e14dafc029']) assert.ok(note.includes(s), 'the note names ' + s);
});
