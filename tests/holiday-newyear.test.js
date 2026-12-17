'use strict';

// v24220 — New Year, "the ball drop": body[data-fids-holiday="new-year"] on
// 31 December and 1 January, by the airport's own calendar day and clock, at
// airports in the countries where 1 January is a public holiday. A gold
// year drawn from pictures of digits, a gold ball on a mast and a countdown
// capsule (digits and an hourglass) on 31 December; the ball drops over the
// last minute, the changing digits flip at 00:00:00, the ball lights, the
// bursts open; on 1 January the ball fades by 00:01:02 and one large burst
// takes its place. No words anywhere, nothing red.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const CORE = read('fids-current/js/fids-core.js');
const CSS = read('fids-current/css/display-overrides.css');
const R = require(path.join(ROOT, 'fids-current/js/remembrance.js'));

function fn(name) {
  const at = CORE.indexOf('function ' + name + '(');
  assert.ok(at >= 0, name);
  return CORE.slice(at, CORE.indexOf('\n}\n', at) + 2);
}
const COUNTRY_SRC = CORE.slice(CORE.indexOf('const _IATA_CC_GROUPS = {'), CORE.indexOf('\n}\n', CORE.indexOf('function airportCountry(')) + 2);
const airportCountry = new Function(COUNTRY_SRC + 'return airportCountry;')();
const AP = new Function(CORE.slice(CORE.indexOf('const AP = {'), CORE.indexOf('\n};\n', CORE.indexOf('const AP = {')) + 3) + 'return AP;')();

const HELPERS = () => fn('fidsLocalDateKey') + fn('_fidsAirportYmd') + fn('_fidsChristmasOn') + fn('_fidsNewYearOn') + fn('_fidsNewYearEveLook') + fn('_fidsHolidayFor');
const holidayWith = (search) => new Function('AP', 'location', 'FidsRemembrance', 'airportCountry', HELPERS() + 'return _fidsHolidayFor;')(
  AP, { search: search || '' }, R, airportCountry);
const h = holidayWith('');
const newYearOn = new Function(fn('_fidsNewYearOn') + 'return _fidsNewYearOn;')();
const NY = 'new-year';
const XS = 'christmas-snow';

function countryOf(ap) {
  const c = (AP[ap] || {}).country || '';
  if (c) return /^(CA|CAN|Canada)$/i.test(String(c)) ? 'CA' : String(c).toUpperCase();
  return airportCountry(ap) || (/^Y[A-Z]{2}$/.test(ap) ? 'CA' : '');
}

// the module, from its header to the line that starts it
const MOD_AT = CORE.indexOf('// v24220 — NEW YEAR: THE BALL DROP');
const MOD_END = CORE.indexOf('try { _ocEvery(_fidsNewYearLayers, 2000); } catch (e) {}');
const MOD = CORE.slice(MOD_AT, MOD_END);

// the pure parts of the module, run here as the board runs them (no Image
// in node: the picture sizes are the mock proportions the code falls back to)
const NYJS = new Function('document',
  "var _NY_ART = '/holidays/new-year/'; var _NY_SIZE = {}, _nyArtGen = 0; var _nyDays = {}; var _nyMem = {};" +
  fn('fidsLocalDateKey') + fn('_nyArt') + fn('_nySize') + fn('_nyClamp') + fn('_nyEase') + fn('_nyEdge') + fn('_nyWall') + fn('_nyState') +
  fn('_nyTimer') + fn('_nyPhase') + fn('_nyYear') + fn('_nyColumn') + fn('_nyPlan') + fn('_nyHold') + fn('_nyFlip') +
  'return { wall: _nyWall, state: _nyState, timer: _nyTimer, phase: _nyPhase, year: _nyYear, plan: _nyPlan, hold: _nyHold, flip: _nyFlip };');
const apSel = { value: 'YQM' };
const N = NYJS({ getElementById: (id) => (id === 'apSel' ? apSel : null) });
const at = (iso, tz) => N.state(N.wall(Date.parse(iso), tz));
const timerAt = (iso, tz) => { const s = at(iso, tz); assert.ok(s.eve, iso + ' is still 31 December in ' + tz); return N.timer(s.left); };

test('31 December and 1 January on the airport\'s own day: Moncton, west of it (Vancouver) and east of UTC (Auckland, Osaka)', () => {
  assert.equal(AP.YQM.tz, 'America/Moncton');
  // Moncton, UTC-4 in winter
  assert.equal(h('YQM', new Date('2026-12-31T03:59:59Z')), XS, '23:59:59 on 30 December in Moncton: still the winter snow');
  assert.equal(h('YQM', new Date('2026-12-31T04:00:00Z')), NY, '00:00 on 31 December in Moncton');
  assert.equal(h('YQM', new Date('2027-01-02T03:59:59Z')), NY, '23:59:59 on 1 January in Moncton');
  assert.equal(h('YQM', new Date('2027-01-02T04:00:00Z')), '', '00:00 on 2 January in Moncton: gone');
  // Vancouver, UTC-8: the same instants are hours earlier there
  assert.equal(AP.YVR.tz, 'America/Vancouver');
  assert.equal(h('YVR', new Date('2026-12-31T07:59:59Z')), XS, '23:59:59 on 30 December in Vancouver');
  assert.equal(h('YVR', new Date('2026-12-31T08:00:00Z')), NY, '00:00 on 31 December in Vancouver');
  assert.equal(h('YVR', new Date('2027-01-02T05:00:00Z')), NY, '21:00 on 1 January in Vancouver, already 2 January in Moncton');
  assert.equal(h('YQM', new Date('2027-01-02T05:00:00Z')), '');
  assert.equal(h('YVR', new Date('2027-01-02T08:00:00Z')), '', '00:00 on 2 January in Vancouver');
  // Auckland, UTC+13 in summer
  assert.equal(AP.AKL.tz, 'Pacific/Auckland');
  assert.equal(h('AKL', new Date('2026-12-30T10:59:59Z')), XS, '23:59:59 on 30 December in Auckland');
  assert.equal(h('AKL', new Date('2026-12-30T11:00:00Z')), NY, '00:00 on 31 December in Auckland');
  assert.equal(h('AKL', new Date('2027-01-01T10:59:59Z')), NY, '23:59:59 on 1 January in Auckland');
  assert.equal(h('AKL', new Date('2027-01-01T11:00:00Z')), '', '00:00 on 2 January in Auckland');
  // Osaka Itami, UTC+9: given its zone for this look (Japan keeps no winter snow)
  assert.equal(AP.ITM.tz, 'Asia/Tokyo');
  assert.equal(h('ITM', new Date('2026-12-30T14:59:59Z')), '', '23:59:59 on 30 December in Osaka');
  assert.equal(h('ITM', new Date('2026-12-30T15:00:00Z')), NY, '00:00 on 31 December in Osaka');
  assert.equal(h('ITM', new Date('2027-01-01T15:00:00Z')), '', '00:00 on 2 January in Osaka');
  // the year turns by the same clock: one instant, two airports, two years
  const turn = new Date('2027-01-01T04:00:00Z');
  const yqm = at(turn.toISOString(), AP.YQM.tz), yvr = at(turn.toISOString(), AP.YVR.tz);
  assert.deepEqual([yqm.eve, yqm.year, yqm.since], [false, 2027, 0], 'midnight in Moncton');
  assert.deepEqual([yvr.eve, yvr.year, yvr.left], [true, 2026, 4 * 3600], 'four hours to go in Vancouver');
});

test('every airport that keeps New Year carries its own zone', () => {
  const missing = Object.keys(AP).filter((ap) => h(ap, new Date('2026-12-31T12:00:00Z')) === NY && !AP[ap].tz);
  assert.deepEqual(missing, []);
  for (const [ap, tz] of [['ITM', 'Asia/Tokyo'], ['DMK', 'Asia/Bangkok'], ['SHA', 'Asia/Shanghai'], ['SAW', 'Europe/Istanbul'], ['DWC', 'Asia/Dubai']]) {
    assert.equal(AP[ap].tz, tz, ap);
    assert.equal(h(ap, new Date('2026-12-31T12:00:00Z')), NY, ap);
  }
});

// Every country of the airports on the roster, decided: these are the ones
// where 1 January is not a public holiday (a bank holiday only, optional
// leave, or a new year on another day), with Iran and Afghanistan for when
// an airport of theirs joins the roster.
const OFF = ['AF', 'EG', 'ET', 'IL', 'IN', 'IR', 'LK', 'OM', 'PK', 'QA', 'SA'];
const OFF_ON_ROSTER = { CAI: 'EG', LXR: 'EG', ADD: 'ET', TLV: 'IL', DEL: 'IN', BOM: 'IN', BLR: 'IN', CMB: 'LK', MCT: 'OM', DOH: 'QA', RUH: 'SA', DMM: 'SA', ISB: 'PK' };

test('off in every country where 1 January is not a public holiday, by every such airport on the roster', () => {
  const eve = new Date('2026-12-31T12:00:00Z'), day = new Date('2027-01-01T12:00:00Z');
  for (const cc of OFF) assert.equal(newYearOn(cc), false, cc);
  for (const [ap, cc] of Object.entries(OFF_ON_ROSTER)) {
    assert.equal(countryOf(ap), cc, ap + ' is in ' + cc);
    assert.equal(h(ap, eve), '', ap + ' (' + cc + ') keeps no look on 31 December');
    assert.equal(h(ap, day), '', ap + ' (' + cc + ') keeps no look on 1 January');
  }
  // and the near neighbours that keep it
  for (const [ap, cc] of [['DXB', 'AE'], ['BAH', 'BH'], ['KWI', 'KW'], ['AMM', 'JO'], ['CMN', 'MA'], ['TUN', 'TN'], ['ALG', 'DZ'], ['KUL', 'MY'],
    ['IST', 'TR'], ['NRT', 'JP'], ['PEK', 'CN'], ['BKK', 'TH'], ['HAN', 'VN'], ['TPE', 'TW'], ['NBO', 'KE'], ['YQM', 'CA'], ['LAX', 'US'], ['SYD', 'AU']]) {
    assert.equal(countryOf(ap), cc, ap + ' is in ' + cc);
    assert.equal(h(ap, eve), NY, ap + ' (' + cc + ') keeps the look');
  }
  // Paris Le Bourget has no country on the roster: no look, as for Christmas
  assert.equal(countryOf('LBG'), '');
  assert.equal(h('LBG', eve), '');
  assert.equal(newYearOn(''), false);
  assert.equal(newYearOn('eg'), false, 'any case');
});

test('every airport on the roster: the look follows its country, and the off list is exactly the decided one', () => {
  const eve = new Date('2026-12-31T12:00:00Z');
  const off = new Set();
  for (const ap of Object.keys(AP)) {
    const cc = countryOf(ap), look = h(ap, eve);
    assert.equal(look, cc && newYearOn(cc) ? NY : '', ap + ' (' + cc + ')');
    if (!look) off.add(ap);
  }
  assert.deepEqual([...off].sort(), Object.keys(OFF_ON_ROSTER).concat('LBG').sort());
});

test('?holiday=new-year previews it anywhere, any day; ?holiday=none turns it off', () => {
  assert.equal(holidayWith('?holiday=new-year')('YQM', new Date('2026-07-01T12:00:00Z')), NY);
  assert.equal(holidayWith('?holiday=new-year')('TLV', new Date('2026-07-01T12:00:00Z')), NY);
  assert.equal(holidayWith('?holiday=none')('YQM', new Date('2026-12-31T12:00:00Z')), '');
  // a preview day counts down to the next midnight, as 31 December would
  const s = at('2026-07-01T18:28:00Z', 'America/Moncton'); // 15:28 ADT
  assert.equal(s.eve, true);
  assert.equal(N.timer(s.left).text, '8:32:00');
});

test('Remembrance, Christmas and Thanksgiving keep their days, and New Year comes after the winter snow', () => {
  assert.equal(h('YQM', new Date('2026-11-11T15:00:00Z')), 'remembrance-ca');
  assert.equal(h('YQM', new Date('2026-12-30T15:00:00Z')), XS);
  assert.equal(h('YQM', new Date('2026-10-12T15:00:00Z')), 'thanksgiving-ca');
  const body = fn('_fidsHolidayFor');
  const rem = body.indexOf('FidsRemembrance.lookFor'), xmas = body.indexOf("'christmas-snow'"), eve = body.indexOf('_fidsNewYearEveLook('),
    jan = body.indexOf("_fidsNewYearOn(cc) ? 'new-year'"), tg = body.indexOf("'thanksgiving-ca'");
  assert.ok(rem > 0 && rem < xmas && xmas < eve && eve < jan && jan < tg, 'remembrance, the winter snow, New Year Eve, 1 January, Thanksgiving');
  assert.match(fn('_fidsNewYearEveLook'), /return _fidsNewYearOn\(cc\) \? 'new-year' : '';/);
});

test('the band goes midnight navy through the palette hook, ivory behind the logo, a gold line at the foot', () => {
  assert.match(CORE, /'new-year': \['#07101F', '#22385C', '#22385C', '#07101F'\]/);
  const block = nyBlock();
  assert.match(block, /#FFF8E8 var\(--fids-band-w1, 39%\), #FFF8E8 var\(--fids-band-w2, 54%\)/);
  assert.match(block, /#fidsBanner > div\.ny-ribbon \{ display: block; z-index: 2; left: 0; right: 0; bottom: 0; height: 7px;/);
});

test('the countdown at fixed airport times: H:MM:SS, no AM or PM, with seconds', () => {
  for (const [tz, off] of [['America/Moncton', 4], ['America/Vancouver', 8], ['Pacific/Auckland', -13]]) {
    // the instant that reads hh:mm:ss on 31 December at the airport
    const local = (hh, mm, ss) => new Date(Date.UTC(2026, 11, 31, hh + off, mm, ss)).toISOString();
    assert.equal(timerAt(local(0, 0, 0), tz).text, '24:00:00', tz + ' 00:00:00');
    assert.equal(timerAt(local(15, 28, 0), tz).text, '8:32:00', tz + ' 15:28');
    assert.equal(timerAt(local(23, 0, 0), tz).text, '1:00:00', tz + ' 23:00');
    assert.equal(timerAt(local(23, 59, 0), tz).text, '0:01:00', tz + ' 23:59:00');
    assert.equal(timerAt(local(23, 59, 30), tz).text, '0:00:30', tz + ' 23:59:30');
    assert.equal(timerAt(local(23, 59, 49), tz).text, '0:00:11', tz + ' 23:59:49');
    assert.equal(timerAt(local(23, 59, 49), tz).big, false);
  }
  // part of a second left counts as that second: 23:59:29.5 shows 0:00:31
  assert.equal(timerAt('2027-01-01T03:59:29.500Z', 'America/Moncton').text, '0:00:31');
  // it reads the clock the board shows: the airport zone, through clockNow
  const now = fn('_nyNow');
  assert.match(now, /BoardStrings\.clockNow\(d, tz\)/);
  assert.match(now, /AP\[iata\]\) \|\| \{\}\)\.tz/);
  assert.doesNotMatch(MOD, /America\/Moncton/, 'no zone written into the look');
});

test('the last ten seconds: the seconds alone, bigger', () => {
  const tz = 'America/Moncton';
  assert.deepEqual(timerAt('2027-01-01T03:59:50Z', tz), { big: true, text: '10' });
  assert.deepEqual(timerAt('2027-01-01T03:59:55Z', tz), { big: true, text: '5' });
  assert.deepEqual(timerAt('2027-01-01T03:59:59.900Z', tz), { big: true, text: '1' });
  assert.deepEqual(N.timer(0), { big: true, text: '0' });
  assert.deepEqual(N.timer(10.2), { big: false, text: '0:00:11' });
  // the big capsule is brighter and heavier in the CSS
  const block = nyBlock();
  assert.match(block, /div\.ny-cap\.ny-big div\.ny-num \{ font-weight: 650;/);
  assert.match(block, /div\.ny-num \{ font-family: var\(--font-primary\); font-variant-numeric: tabular-nums lining-nums; line-height: 1;\n\s+font-weight: 500;/);
});

test('the ball drops at one steady speed over the last minute and reaches the foot at 00:00:00', () => {
  const eve = (left) => N.phase({ eve: true, year: 2026, left }, false, 3, true);
  assert.equal(eve(3600).drop, 0);
  assert.equal(eve(61).drop, 0);
  assert.equal(eve(60).drop, 0);
  assert.equal(eve(45).drop, 0.25);
  assert.equal(eve(30).drop, 0.5);
  assert.equal(eve(15).drop, 0.75);
  assert.equal(eve(0).drop, 1);
  for (let s = 60; s > 0; s -= 5) assert.ok(Math.abs((eve(s - 5).drop - eve(s).drop) - 5 / 60) < 1e-9, 'steady at ' + s);
  // nothing flips, lights or opens before midnight
  const p = eve(0.01);
  assert.deepEqual([p.flip, p.lit, p.gone, p.center, p.halo], [0, 0, 0, 0, 0]);
  assert.deepEqual(p.open, [0, 0, 0]);
  assert.ok(p.timer, 'the timer shows to the last moment');
});

test('00:00:00: the changing digits flip in 0.7 s, the timer goes, the ball lights, the bursts open in turn', () => {
  const day = (since) => N.phase({ eve: false, year: 2027, since }, false, 3, true);
  assert.equal(day(0).flip, 0);
  assert.equal(day(0).timer, null, 'no timer after midnight');
  assert.equal(day(0.35).flip, 0.5);
  assert.equal(day(0.7).flip, 1);
  assert.equal(day(0.25).lit, 1, 'the ball lit in a quarter second');
  assert.equal(day(0).drop, 1, 'at the foot');
  const o = day(0.4).open;
  assert.ok(o[0] > o[1] && o[1] > o[2], 'one after another: ' + o.join(' '));
  assert.deepEqual(day(2).open, [1, 1, 1]);
  assert.ok(day(0.5).halo > 0.9, 'the burst behind the lit ball opens with it');
  // only the digits that change: 2026 to 2027 flips the last one alone
  const slots = N.year(60, 2026, 2027).slots;
  assert.deepEqual(slots.map((s) => s.a === s.b), [true, true, true, false]);
  assert.deepEqual(N.year(60, 2029, 2030).slots.map((s) => s.a === s.b), [true, true, false, false]);
  assert.match(MOD, /same: S\.a === S\.b/);
  // a digit that does not change never turns
  const face = () => ({ style: {} });
  const same = { a: face(), b: face(), same: true };
  N.flip(same, 0.3);
  assert.equal(same.a.style.display, 'none');
  assert.equal(same.b.style.transform, '');
  const turn = { a: face(), b: face(), same: false };
  N.flip(turn, 0.25);
  assert.match(turn.a.style.transform, /rotateX\(45deg\)/);
});

test('1 January: the lit ball stays the first minute, is gone by 00:01:02, one large burst in its place; the year and bursts all day', () => {
  const day = (since, ball) => N.phase({ eve: false, year: 2027, since }, false, 3, ball !== false);
  assert.equal(day(30).col, 1);
  assert.equal(day(59.9).col, 1);
  assert.equal(day(59.9).center, 0);
  assert.ok(day(61).col > 0 && day(61).col < 1, 'fading at 00:01:01');
  assert.equal(day(62).col, 0, 'gone at 00:01:02');
  assert.equal(day(62).gone, 1);
  assert.equal(day(62).center, 1, 'the large burst in its place');
  assert.equal(day(62).halo, 0);
  const later = day(14 * 3600 + 40 * 60);
  assert.deepEqual([later.flip, later.col, later.center, later.timer], [1, 0, 1, null]);
  assert.deepEqual(later.open, [1, 1, 1]);
  // with no ball (baggage), the large burst opens at midnight with the others
  assert.equal(day(0.1, false).center, 0);
  assert.equal(day(1, false).center, 1);
  // the states on the airport clock
  const s = at('2027-01-01T04:01:02Z', 'America/Moncton');
  assert.deepEqual([s.eve, s.year, s.since], [false, 2027, 62]);
});

test('prefers-reduced-motion: no flip and no drop, and every state still changes', () => {
  const eve = (left) => N.phase({ eve: true, year: 2026, left }, true, 2, true);
  assert.equal(eve(30).drop, 0, 'the ball does not slide');
  assert.equal(eve(30).timer.text, '0:00:30', 'the timer still counts');
  assert.equal(eve(5).timer.big, true, 'and grows for the last ten');
  const day = (since) => N.phase({ eve: false, year: 2027, since }, true, 2, true);
  assert.deepEqual([day(0).flip, day(0).lit, day(0).timer], [1, 1, null], 'the new year at once');
  assert.deepEqual(day(0).open, [1, 1]);
  assert.equal(day(59).col, 1);
  assert.deepEqual([day(60).col, day(60).gone, day(60).center], [0, 1, 1], 'the ball gone, the burst in its place, at once');
  assert.match(fn('_nyReduce'), /prefers-reduced-motion: reduce/);
  assert.match(fn('_nyTick'), /var live = !reduce &&/);
});

// every colour the look draws, from its CSS and its code
function colours(src) {
  const out = [];
  for (const m of src.matchAll(/(?:#|%23)([0-9A-Fa-f]{6}|[0-9A-Fa-f]{3})\b/g)) {
    let x = m[1];
    if (x.length === 3) x = x.split('').map((c) => c + c).join('');
    out.push([m[0], parseInt(x.slice(0, 2), 16), parseInt(x.slice(2, 4), 16), parseInt(x.slice(4, 6), 16)]);
  }
  for (const m of src.matchAll(/rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)/g)) out.push([m[0], +m[1], +m[2], +m[3]]);
  return out;
}
function isRed(r, g, b) {
  const mx = Math.max(r, g, b) / 255, mn = Math.min(r, g, b) / 255, l = (mx + mn) / 2, d = mx - mn;
  if (d < 0.08) return false;
  const s = d / (1 - Math.abs(2 * l - 1));
  let hue;
  if (mx === r / 255) hue = 60 * (((g - b) / 255 / d) % 6);
  else if (mx === g / 255) hue = 60 * ((b - r) / 255 / d + 2);
  else hue = 60 * ((r - g) / 255 / d + 4);
  if (hue < 0) hue += 360;
  return s > 0.3 && (hue < 22 || hue > 330);
}

test('nothing red: gold and navy only, so nothing red beside the Air Canada maple', () => {
  assert.equal(isRed(0xD2, 0x2E, 0x1E), true, 'the check finds a red');
  const all = colours(nyBlock()).concat(colours(MOD)).concat(colours("'new-year': ['#07101F', '#22385C', '#22385C', '#07101F']"));
  assert.ok(all.length > 20, all.length + ' colours read');
  const red = all.filter((c) => isRed(c[1], c[2], c[3])).map((c) => c[0]);
  assert.deepEqual(red, []);
  // the gate keeps the airline band; the art on it is the same gold pictures
  assert.doesNotMatch(nyBlock(), /\.g8-r1[^{]*\{[^}]*background(-color)?:\s*(red|#[Cc]|#[Dd]|#[Ee]|#[Ff])[0-9A-Fa-f]{2}[0-4]/);
});

test('no words: digits, an hourglass and pictures only', () => {
  const block = nyBlock();
  assert.doesNotMatch(block, /content:\s*['"][^'"]+['"]/, 'no words drawn by CSS');
  assert.doesNotMatch(MOD, /innerHTML|insertAdjacentHTML|createTextNode|\.nodeValue\s*=|BoardStrings\.bs\(|\bbs\(/, 'no words written');
  // the two text writes: the countdown, and the board clock brought to the second
  const writes = [...MOD.matchAll(/\.textContent = ([^;]+);/g)].map((m) => m[1]);
  assert.deepEqual(writes, ['tm.text', 's']);
  assert.match(fn('_nyClocks'), /var s = _ocClockTime1\(new Date\(\), /);
  for (let left = 0; left <= 86400; left += 7.3) assert.match(N.timer(left).text, /^(\d{1,2}|\d{1,2}:\d\d:\d\d)$/, String(left));
  // every layer is hidden from screen readers; the year is pictures of digits
  assert.match(fn('_fidsNewYearLayers'), /el\.setAttribute\('aria-hidden', 'true'\)/);
  assert.match(fn('_nyArt'), /return _NY_ART \+ name \+ '\.webp\?v=24220';/);
});

function nyBlock() {
  const a = CSS.indexOf('A HOLIDAY LOOK: NEW YEAR, "THE BALL DROP"');
  assert.ok(a > 0);
  return CSS.slice(a, CSS.indexOf('/* ══', a + 10));
}

test('the CSS is keyed on the look, moves nothing itself and needs a screen 701px wide', () => {
  const block = nyBlock();
  const rules = block.slice(block.indexOf('*/') + 2).split('}').filter((r) => r.includes('{'));
  assert.ok(rules.length >= 12, rules.length + ' rules');
  for (const r of rules) {
    const sel = r.slice(0, r.lastIndexOf('{')).replace(/@media[^{]*\{/, '');
    for (const one of sel.split(',')) if (one.trim()) assert.match(one, /\[data-fids-holiday="new-year"\]/, one.slice(0, 90));
  }
  assert.doesNotMatch(block, /animation|transition|@keyframes/, 'the code moves the pieces, the minute it should');
  assert.match(block, /\.b5-band > div\.ny-ribbon \{ display: none; position: absolute; pointer-events: none; \}/);
  for (const m of block.matchAll(/display: (block|flex)/g)) {
    const before = block.slice(0, m.index);
    assert.ok(before.lastIndexOf('@media (min-width: 701px)') > before.lastIndexOf('\n}\n'), 'shown only inside the 701px query');
  }
  // and the code places nothing on a band narrower than 700px
  const L = fn('_fidsNewYearLayers');
  assert.equal((L.match(/\.width >= 700/g) || []).length, 3, 'departures, gate and baggage');
});

// a stand-in band: the free spans the board measured, and what lands there
function inside(P, gaps, y0, y1) {
  const boxes = [];
  if (P.year) boxes.push(['year', P.year.x, P.year.top, P.year.x + P.year.w, P.year.yb]);
  if (P.col) {
    const c = P.col, capW = c.maxW;
    if (!c.noBall) boxes.push(['ball', c.cx - c.D / 2, c.mTop - c.fz / 2, c.cx + c.D / 2, c.capBot]);
    boxes.push(['capsule', c.cx - capW / 2, c.capBot - c.bigH, c.cx + capW / 2, c.capBot]);
  }
  for (const [name, l, t, r, b] of boxes) {
    assert.ok(gaps.some((g) => l >= g[0] - 0.5 && r <= g[1] + 0.5), name + ' ' + [l, r].map(Math.round) + ' inside a free span ' + JSON.stringify(gaps));
    assert.ok(t >= y0 - 0.5 && b <= y1 + 0.5, name + ' ' + [t, b].map(Math.round) + ' inside ' + y0 + '..' + y1);
  }
  for (const s of P.bursts) {
    if (s.role === 'center' || s.role === 'halo') continue;
    assert.ok(gaps.some((g) => s.x >= g[0] - 1 && s.x + s.w <= g[1] + 1), s.role + ' burst inside a free span');
  }
  return boxes.map((b) => b[0]);
}

test('each piece lands in the free span measured for it, and a span too small gets nothing', () => {
  // departures at 1080p: the title to the logo, the logo to the clock
  const dg = [[480, 790], [1120, 1340]];
  const dep = N.plan('dep', dg, 0, 121, 2026, 2027);
  assert.deepEqual(inside(dep, dg, 0, 121), ['year', 'ball', 'capsule']);
  assert.equal(dep.year.x >= 480 && dep.year.x + dep.year.w <= 790, true);
  assert.ok(dep.col.cx > 1120 && dep.col.cx < 1340);
  assert.ok(dep.bursts.some((b) => b.role === 'center'), 'the large burst where the ball stood');
  // a narrower ball span (1680 wide): the burst opens behind the lit ball
  const narrow = N.plan('dep', [[455, 680], [1000, 1112]], 0, 121, 2026, 2027);
  assert.ok(narrow.col && !narrow.col.noBall, 'the ball and the timer fit');
  assert.ok(narrow.bursts.some((b) => b.role === 'halo'));
  assert.ok(!narrow.bursts.some((b) => b.role === 'side'));
  // the gate: the year, a smaller ball and the timer in one span
  const gg = [[478, 1046]];
  const gate = N.plan('gate', gg, 0, 106, 2026, 2027);
  assert.deepEqual(inside(gate, gg, 0, 106), ['year', 'ball', 'capsule']);
  assert.ok(gate.col.D < dep.col.D + 1 && gate.col.D <= 30);
  // baggage: the year and the timer, no ball
  const bg = [[580, 966]];
  const bags = N.plan('bags', bg, 0, 92, 2026, 2027);
  assert.deepEqual(inside(bags, bg, 0, 92), ['year', 'capsule']);
  assert.equal(bags.col.noBall, 1);
  // too small: nothing at all rather than squeezed in
  const none = N.plan('gate', [[600, 640]], 0, 106, 2026, 2027);
  assert.equal(none.year, null);
  assert.equal(none.col, null);
  assert.equal(N.plan('dep', [[0, 900]], 0, 30, 2026, 2027).year, null, 'a band too short');
});

test('the spans measured before midnight are kept on 1 January, so nothing moves the moment the year turns', () => {
  apSel.value = 'YQM';
  const st = (iso) => at(iso, 'America/Moncton');
  // 23:59:30: the date is long, the span to the clock short
  let g = N.hold('dep', 1680, 128, [[455, 680], [1005, 1110]], 121, st('2027-01-01T03:59:30Z'));
  assert.deepEqual(g.g, [[455, 680], [1005, 1110]]);
  // 00:00:01: the date is shorter, the span wider; the kept one is used
  g = N.hold('dep', 1680, 128, [[455, 680], [1005, 1189]], 121, st('2027-01-01T04:00:01Z'));
  assert.deepEqual(g.g, [[455, 680], [1005, 1110]]);
  // another airport, another size or a span that moved: measured anew
  apSel.value = 'YHZ';
  g = N.hold('dep', 1680, 128, [[455, 680], [1005, 1189]], 121, st('2027-01-01T04:00:01Z'));
  assert.deepEqual(g.g, [[455, 680], [1005, 1189]]);
  apSel.value = 'YQM';
  g = N.hold('dep', 1920, 128, [[455, 680], [1005, 1189]], 121, st('2027-01-01T04:00:01Z'));
  assert.deepEqual(g.g, [[455, 680], [1005, 1189]]);
  g = N.hold('dep', 1680, 128, [[455, 680], [1300, 1500]], 121, st('2027-01-01T04:00:01Z'));
  assert.deepEqual(g.g, [[455, 680], [1300, 1500]]);
  // earlier on 31 December nothing is kept
  g = N.hold('gate', 1680, 137, [[450, 880]], 100, st('2026-12-31T19:28:00Z'));
  assert.deepEqual(g.g, [[450, 880]]);
  g = N.hold('gate', 1680, 137, [[450, 900]], 100, st('2027-01-01T05:00:00Z'));
  assert.deepEqual(g.g, [[450, 900]]);
});

test('the layers exist only while the look is set, and the painter stops when it goes', () => {
  const L = fn('_fidsNewYearLayers');
  assert.match(L, /var on = document\.body\.dataset\.fidsHoliday === 'new-year';/);
  assert.match(L, /if \(!on\) \{ if \(el\) el\.parentNode\.removeChild\(el\); continue; \}/);
  assert.match(fn('_nyTick'), /if \(!arts\.length \|\| document\.body\.dataset\.fidsHoliday !== 'new-year'\) \{ _nyLoop = 0; return; \}/);
  assert.match(CORE, /try \{ _ocEvery\(_fidsNewYearLayers, 2000\); \} catch \(e\) \{\}/);
  // every frame only over the two live minutes, once a second otherwise
  assert.match(fn('_nyTick'), /st\.eve \? st\.left <= 62 : st\.since < 64/);
});

// ─────────────────────────────────────────────────────────────────────────
// ART PENDING — THIS TEST FAILS UNTIL THE LICENSED ART IS INSTALLED.
// The look is coded against fids-current/holidays/new-year/ ball.webp,
// burst.webp and digit-0.webp to digit-9.webp (WebP with transparency). Until
// they are downloaded and installed this test fails on purpose, so the look
// cannot ship without them.
// ─────────────────────────────────────────────────────────────────────────
const ART = path.join(ROOT, 'fids-current/holidays/new-year');
const ART_FILES = ['ball.webp', 'burst.webp'].concat([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => 'digit-' + d + '.webp')).sort();

test('ART PENDING (fails until installed): the ball, the burst and the ten digits, WebP pictures with transparency', () => {
  const have = fs.existsSync(ART) ? fs.readdirSync(ART).filter((f) => !f.startsWith('.')).sort() : [];
  const missing = ART_FILES.filter((f) => !have.includes(f));
  assert.deepEqual(missing, [], 'ART PENDING: install the licensed New Year art in fids-current/holidays/new-year/');
  for (const f of ART_FILES) {
    const b = fs.readFileSync(path.join(ART, f));
    assert.ok(b.length < 200000, f + ' stays small (' + b.length + ' bytes)');
    assert.equal(b.toString('latin1', 0, 4), 'RIFF', f + ' is a WebP file');
    assert.equal(b.toString('latin1', 8, 12), 'WEBP', f + ' is a WebP file');
    assert.equal(b.toString('latin1', 12, 16), 'VP8X', f + ' is the extended WebP form');
    assert.ok(b[20] & 0x10, f + ' carries transparency');
  }
});
