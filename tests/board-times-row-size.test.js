'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// v24206 — THE TIMES AT THE ROW SIZE, AND THE SAME COLUMNS IN SAFARI.
//
// Measured on the Moncton board (Large tier, row type 37.33px):
//   - a time read smaller than the flight number beside it: 10:25 AM +1 did
//     not fit its 178px column at the row size, and the one-size time fit
//     took every time on the board down with it (26px, 32px with the AM or
//     PM made smaller). Now the AM or PM is a span of its own at 0.6em, the
//     next-day mark is 0.6em, and on a board 1600px or wider the two time
//     columns are 5.36 times the row type (200px at 1920x1080 and
//     1680x1050): the times are drawn at 35-37px.
//   - Safari gives a <col> no width (its computed width is 0px), so the pass
//     that stretches the airline, flight and status columns gave up there:
//     AIR CANADA, as wide as its column allows, was 18px tall in Safari at
//     1920x1080 (15px at 1680x1050) and 23px in Chrome. The widths are read
//     off the cells of the same column where a col says 0.
//   - AIR CANADA one step up on the row (--wm-h 17px to 18px: 24px on Large).
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', 'fids-current');
const CORE = fs.readFileSync(path.join(ROOT, 'js', 'fids-core.js'), 'utf8');
const FD = fs.readFileSync(path.join(ROOT, 'css', 'flight-display.css'), 'utf8');
const DO = fs.readFileSync(path.join(ROOT, 'css', 'display-overrides.css'), 'utf8');

function fnSource(name) {
  const at = CORE.indexOf('function ' + name + '(');
  assert.ok(at >= 0, name + ' must exist');
  let depth = 0;
  for (let j = CORE.indexOf('{', at); j < CORE.length; j++) {
    if (CORE[j] === '{') depth++;
    else if (CORE[j] === '}' && --depth === 0) return CORE.slice(at, j + 1);
  }
  throw new Error('unterminated ' + name);
}

test('the AM or PM is a span of its own; a 24-hour time and the words are left alone', () => {
  const amPm = new Function('return (' + fnSource('_fidsAmPmSpan') + ');')();
  assert.equal(amPm('10:25 AM'), '10:25<span class="fids-ampm"> AM</span>');
  assert.equal(amPm('12:20 PM'), '12:20<span class="fids-ampm"> PM</span>');
  assert.equal(amPm('14:25'), '14:25', 'a 24-hour board has no AM or PM');
  assert.equal(amPm(''), '');
  assert.equal(amPm(null), '');
  assert.equal(amPm(undefined), '');
  // the text a passenger (and every test that reads it) sees is unchanged
  assert.equal(amPm('9:05 PM').split('<span class="fids-ampm">').join('').split('</span>').join(''), '9:05 PM');
  // a class, never an inline size: the portrait rules that size or hide every
  // part of a time cell (display-overrides.css) must still win there
  assert.doesNotMatch(fnSource('_fidsAmPmSpan'), /style=/);
});

test('the board time cells, scheduled and revised, both take the span', () => {
  assert.match(CORE, /const fmt12 = \(t\) => _fidsAmPmSpan\(\(typeof window\.fidsFormatTime12 === 'function'\) \? window\.fidsFormatTime12\(t\) : t\);/);
  assert.match(CORE, /let timeCellHtml = fmt12\(f\.time\);/);
  assert.match(CORE, /const _revDisplay {3}= _hasRevision \? fmt12\(f\.upd\) : '';/);
  assert.match(FD, /#fidsTable tbody td \.fids-ampm \{\n {2}font-size: 0\.6em !important;\n {2}letter-spacing: 0 !important;\n\}/);
});

test('the time columns hold a time at the row size on a board 1600px or wider, never narrower than before', () => {
  const m = /@media \(min-width: 1600px\) \{\n {2}#fidsTable colgroup col\.col-time,\n {2}#fidsTable colgroup col\.col-time-rev {2}\{ width: max\(clamp\(124px, 10vw, 178px\), calc\(clamp\(20px, 1\.7vw, 28px\) \* var\(--fids-tier-k, 1\) \* ([\d.]+)\)\) !important; \}\n\}/.exec(FD);
  assert.ok(m, 'the wide-board time column rule');
  const f = Number(m[1]);
  const clamp = (lo, v, hi) => Math.min(hi, Math.max(lo, v));
  const width = (vw, k) => Math.max(clamp(124, vw * 0.10, 178), clamp(20, vw * 0.017, 28) * k * f);
  // Large: 200px at 1920 and at 1680, the width 10:25 AM +1 needs at 37.33px
  assert.ok(Math.abs(width(1920, 4 / 3) - 200) < 0.5, String(width(1920, 4 / 3)));
  assert.ok(Math.abs(width(1680, 4 / 3) - 200) < 0.5, String(width(1680, 4 / 3)));
  // Small and Medium keep the 178px they had at 1920
  assert.equal(width(1920, 1), 178);
  assert.equal(width(1920, 1.16667), 178);
  // the base rule is untouched, so boards under 1600px are as they were
  assert.match(FD, /#fidsTable colgroup col\.col-time {6}\{ width: clamp\(124px, 10vw, 178px\) !important; \}/);
  assert.match(FD, /#fidsTable colgroup col\.col-time-rev {2}\{ width: clamp\(124px, 10vw, 178px\) !important; \}/);
});

test('a col with no width (Safari) is measured by the cell of its column in the first full row', () => {
  const make = (computed) => new Function('getComputedStyle', 'return (' + fnSource('_fidsColWidths') + ');')(
    (el) => ({ width: computed(el) }));
  const col = (cls) => ({ cls });
  const cols = [col('col-airline'), col('col-flight'), col('col-dest'), col('col-status')];
  const cell = (w) => ({ getBoundingClientRect: () => ({ width: w }) });
  const row = (ws) => ({ children: ws.map(cell), getBoundingClientRect: () => ({ width: ws.reduce((a, b) => a + b, 0) }) });
  const header = row([292, 138, 600, 250]);
  const tbl = (rows) => ({ querySelectorAll: (sel) => { assert.equal(sel, 'thead tr, tbody tr'); return rows; } });
  // Safari: every col says 0px; the header row has one cell per col
  const safari = make(() => '0px')(tbl([header]), cols);
  assert.deepEqual(cols.map(safari), [292, 138, 600, 250]);
  // Chrome: the col says its width, and that is what is used
  const chrome = make((c) => ({ 'col-airline': '292px', 'col-flight': '138px', 'col-dest': 'auto', 'col-status': '250px' })[c.cls])(tbl([row([1, 1, 1, 1])]), cols);
  assert.deepEqual([cols[0], cols[1], cols[3]].map(chrome), [292, 138, 250]);
  // a row with another count of cells (a group or banner row) or no width (hidden) is passed over
  const skip = make(() => '0px')(tbl([row([1920]), row([0, 0, 0, 0]), row([300, 150, 500, 260])]), cols);
  assert.deepEqual(cols.map(skip), [300, 150, 500, 260]);
  // no row at all: 0, as before, and the pass gives up as it always did
  assert.deepEqual(cols.map(make(() => '0px')(tbl([]), cols)), [0, 0, 0, 0]);
});

test('the stretch pass reads every width through the measured widths', () => {
  const dc = fnSource('_fidsDestColumn');
  assert.match(dc, /var colW = _fidsColWidths\(tbl, cols\);/);
  assert.match(dc, /sum \+= colW\(c\);/);
  assert.match(dc, /ws\.push\(colW\(held\[k\]\) \* s\);/);
  assert.match(dc, /others \+= hi >= 0 \? ws\[hi\] : colW\(cols\[n\]\);/);
  assert.doesNotMatch(dc, /parseFloat\(getComputedStyle\((c|held\[k\]|cols\[n\])\)\.width\)/, 'no width read straight off a col');
});

test('AIR CANADA one step up on the row; Rouge keeps its height', () => {
  const wmh = (code) => {
    const m = DO.match(new RegExp('#fidsTable \\.td-airline \\.fids-airline-wordmark\\[data-code="' + code + '"\\] \\{ --wm-h: (\\d+)px; \\}'));
    return m ? +m[1] : NaN;
  };
  assert.equal(wmh('AC'), 18);
  assert.equal(wmh('RV'), 17);
  // 24px on Large (the tier factor 4/3), the height asked for
  assert.equal(Math.round(18 * 4 / 3), 24);
});
