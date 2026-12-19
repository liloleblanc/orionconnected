'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// v24029 — THE PHONE BOARD (fids.html under 800px: the #mobileView card list)
//
// Redone 2026-10-10 (it was in poor shape): a slim header (the logo on the
// light surface, no card behind it; the clock; the board's band), Departures |
// Arrivals tabs instead of the list flipping by itself, one scrolling list,
// the board's own clock (12-hour on a board that leads in English) with the
// wall board's "+1", and the place name never cut with "…".
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const rd = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const CORE = rd('fids-current/js/fids-core.js');
const HTML = rd('fids-current/fids.html');
const CSS = rd('fids-current/css/phone.css');

function fn(name) {
  const at = CORE.search(new RegExp('\\nfunction ' + name + '\\('));
  assert.ok(at >= 0, name + ' must exist');
  let i = CORE.indexOf('{', at), d = 0;
  for (; i < CORE.length; i++) { if (CORE[i] === '{') d++; else if (CORE[i] === '}' && --d === 0) return CORE.slice(at + 1, i + 1); }
  throw new Error(name);
}

test('the phone stylesheet is loaded last, and the guard scans it', () => {
  const links = [...HTML.matchAll(/<link rel="stylesheet" href="css\/([^"?]+)/g)].map((m) => m[1]);
  assert.equal(links[links.length - 1], 'phone.css');
  assert.match(rd('tests/i18n/policy.js'), /'fids-current\/css\/phone\.css'/);
  assert.match(CSS, /@media \(max-width: 800px\)/, 'the width fids.css shows #mobileView at');
});

test('the tabs choose Departures or Arrivals; the list never flips by itself', () => {
  assert.match(HTML, /<button class="m-tab" id="mTabDep" role="tab" onclick="fidsMobileTab\('dep'\)"><\/button>/);
  assert.match(HTML, /<button class="m-tab" id="mTabArr" role="tab" onclick="fidsMobileTab\('arr'\)"><\/button>/);
  assert.match(fn('fidsMobileTab'), /setViewMode\(m\)/);
  assert.match(fn('advancePage'), /^function advancePage\(\) \{\s*\/\/[^\n]*\n[^\n]*\n\s*if \(viewMode === 'rotate' && _fidsPhoneList\(\)\) return;/);
  const rm = fn('renderMobile');
  assert.match(rm, /tD\.textContent = TL\('dep'\); tA\.textContent = TL\('arr'\);/, 'their words from the store, in the phone\'s language');
  assert.match(rm, /const PER = _fidsPhoneList\(\) \? _M_PHONE_ROWS : MOBILE_ROWS;/, 'one scrolling list on a phone');
});

test('times in the board\'s own clock, with the wall board\'s +1', () => {
  const clock = new Function('window', 'fidsEscHtml', fn('_mClock') + '; return _mClock;');
  const en = clock({ fidsFormatTime12: () => '3:09 PM' }, String);
  assert.equal(en('15:09'), '3:09<span class="cc-ap">PM</span>');
  const fr = clock({ fidsFormatTime12: () => '15:09' }, String);
  assert.equal(fr('15:09'), '15:09', 'a board that leads in another language reads 24-hour');
  const day = new Function('window', fn('_mDayPlus') + '; return _mDayPlus;');
  const plus = day({ FIDSGateDate: { dayOffset: () => 1 } });
  assert.equal(plus({ _sortTs: 1 }, 'America/Moncton'), '<sup class="cc-dayplus">+1</sup>');
  assert.equal(day({ FIDSGateDate: { dayOffset: () => 0 } })({ _sortTs: 1 }, 'America/Moncton'), '');
  const card = fn('renderMobileCompactCard');
  assert.match(card, /let timeMain = _mClock\(f\.time\) \+ _mDayPlus\(f, tz\);/);
  assert.match(card, /→ \$\{_mClock\(f\.upd\)\}/);
});

test('a place name is never cut, and its code stays with it', () => {
  assert.match(CSS, /\.cc-city \{[^}]*white-space: normal !important;[^}]*text-overflow: clip !important;/);
  assert.match(fn('renderMobileCompactCard'), /\.replace\(\/\\s\\\|\\s\/g, '\\u00a0\|\\u00a0'\)/);
});

test('the header is slim: the logo with nothing behind it, the clock, the band', () => {
  assert.match(CSS, /\.fids-airport-pill \{[^}]*background: none !important; box-shadow: none !important;/);
  assert.match(CSS, /\.fids-board-icon \{[^}]*background: none !important;/, 'no disc behind the board glyph');
  assert.match(CSS, /\.fids-banner \{[^}]*position: sticky !important;/);
});

// v24265 — a status pill stood on the airline's name or lettering: on a 390px phone with
// two languages one card in three had its name under "Delayed · En retard · 4:25 PM".
test('the airline and the status never share a spot: beside each other, or the whole list in the other layout', () => {
  const card = fn('renderMobileCompactCard');
  assert.match(card, /<div class="cc-top">\s*<div class="cc-logo-row">\$\{airlineLogo\}<\/div>\s*<div class="cc-status \$\{cls\}">\$\{stWhole\}<\/div>\s*<\/div>/, 'both on the first line, in one box');
  assert.match(fn('renderMobile'), /\.innerHTML = restHtml;\n\s*_fidsPhoneFitCards\(\);/, 'fitted in the task that draws them');
  const rules = CSS.replace(/(:not\(#_\))+/g, '');
  assert.match(rules, /body \.mobile-compact \.cc-top \{ display: flex !important;/);
  assert.match(rules, /body \.cc-tight \.mobile-compact \.cc-top \{ display: contents !important; \}/);
  assert.match(rules, /body \.cc-tight \.mobile-compact \.cc-logo-row \{ flex: 0 0 100% !important;/);
  assert.match(rules, /body \.cc-tight \.mobile-compact \.cc-status \{ order: 2 !important;/);
  assert.doesNotMatch(rules, /\.cc-status \{[^}]*(grid-column|position:|z-index)/, 'never laid over the name');

  // the list: a card is its name width, its status width and its line
  const run = (cards) => {
    const later = [], cls = new Set(['cc-tight']);
    const el = (w, extra) => Object.assign({ getBoundingClientRect: () => ({ width: w }), querySelector: () => null }, extra || {});
    const tops = cards.map(([name, st, line, im]) => el(line, {
      firstElementChild: el(name, { querySelector: () => (im ? { complete: im === 'in', addEventListener: (e) => later.push(e) } : null) }),
      lastElementChild: el(st)
    }));
    const box = {
      querySelector: () => tops[0] || null, querySelectorAll: () => tops,
      classList: { remove: (c) => cls.delete(c), toggle: (c, on) => (on ? cls.add(c) : cls.delete(c)) }
    };
    new Function('document', '_fidsPhoneFitSoon', fn('_fidsPhoneFitCards') + '; _fidsPhoneFitCards();')({ getElementById: () => box }, () => {});
    return { tight: cls.has('cc-tight'), later };
  };
  assert.equal(run([[100, 64, 242], [80, 121, 242]]).tight, false, 'every card has room: the status beside the airline');
  assert.equal(run([[100, 64, 242], [144, 91, 242]]).tight, true, 'one card without room takes the whole list');
  assert.equal(run([[143, 91, 242]]).tight, false, 'the eight pixels between them counted once');
  const wait = run([[0, 140, 242, 'loading']]);
  assert.deepEqual([wait.tight, wait.later], [true, ['load', 'error']], 'a lettering on its way counts at its widest, and the list is read again');
  assert.equal(run([[60, 140, 242, 'in']]).tight, false);
});

test('a status on two lines breaks between its phrases, never inside one', () => {
  const m = /const stWhole = (String\(stTxt[^\n]*);\n/.exec(CORE);
  const whole = new Function('stTxt', 'return ' + m[1] + ';');
  assert.equal(whole('Letzter Aufruf · Última chamada'), 'Letzter\u00a0Aufruf · Última\u00a0chamada');
  assert.equal(whole('Delayed · En retard · 4:25 PM'), 'Delayed · En\u00a0retard · 4:25\u00a0PM');
  assert.equal(whole('On time'), 'On\u00a0time');
  assert.equal(whole(''), '');
});
