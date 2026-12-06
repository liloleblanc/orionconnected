'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// v24198 — EVERY TIME ON THE BOARD IS ONE SIZE.
//
// The departures and arrivals board fits each time cell on its own (the
// shared fitter, fidsFitText through FIDS_FIT_RULES). Measured on the Moncton
// board at 1920x1080: every cell of the Time column is 28px in the
// stylesheet, but "10:25 AM" and "11:00 AM" with their next-day mark (+1)
// came down to 26.5px (the mark 19.08px), while "1:21 PM +1" and
// "5:17 PM +1" kept 28px (the mark 20.16px), and the Revised column (no
// mark) kept 28px: a delayed row showed its new time bigger than its old one.
//
// Now the scheduled and the revised times of a board take ONE size, the
// smallest any of them needs (FIDS_FIT_RULES: the time rule's group, the
// table), found again on every pass of the fitter (after every render,
// resize and font load); the mark is 0.72em of its time, so it keeps its
// proportion; and the no-cut pass (_fidsNoStatusClip) steps the two columns
// down as one. The real fidsFitAll and _fidsNoStatusClip are lifted out of
// fids-core.js and run here on a stand-in board.
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const CORE = fs.readFileSync(path.join(__dirname, '..', 'fids-current', 'js', 'fids-core.js'), 'utf8');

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
const RULES_AT = CORE.indexOf('var FIDS_FIT_RULES = [');
const RULES_SRC = CORE.slice(RULES_AT, CORE.indexOf('\n];', RULES_AT));
// the one line of a rule, as an object (a helper it names, such as the
// row height of _fxBoardCellH, stands in as an empty function). The rule is
// found by its whole selector, or one selector of its list, read to the
// closing quote: by its first letters alone, '.gcard .gc-t' (the card
// times) would find '.gcard .gc-ttl' (the card title, the line above).
function ruleOf(sel) {
  const found = RULES_SRC.split('\n').filter((l) => {
    const m = /^\s*\{ sel: '([^']*)'/.exec(l);
    return !!m && (m[1] === sel || m[1].split(',').map((s) => s.trim()).includes(sel));
  });
  assert.equal(found.length, 1, 'FIDS_FIT_RULES must fit ' + sel + ' in one rule: ' + found.map((l) => l.trim().slice(0, 70)).join(' | '));
  const line = found[0];
  const ctx = {};
  for (let k = 0; k < 8; k++) {
    try { return vm.runInNewContext('(' + line.trim().replace(/,$/, '') + ')', ctx); } catch (e) {
      const m = e && e.name === 'ReferenceError' && /^([\w$]+) is not defined$/.exec(e.message);
      if (!m) throw e;
      ctx[m[1]] = function () {};
    }
  }
  throw new Error('the rule for ' + sel + ' names too many helpers');
}
const TIME_RULE = ruleOf('#fidsTable tbody td.td-time, #fidsTable tbody td.td-time-rev');

// ── the stand-in board ─────────────────────────────────────────────────────
// A cell of the Time (td-time, its next-day mark inside) or Revised
// (td-time-rev) column; `own` is the size the shared fitter finds for it on
// its own at the board's size. The fitter keeps its answer per cell until
// the text or the box changes (__fxKey), as fidsFitText does, and on a new
// answer takes its own size off the cell first.
function makeBoard(rows) {
  const table = { id: 'fidsTable' }, tbody = { tag: 'tbody', parent: table };
  const cells = [];
  for (const [sched, rev] of rows) {
    for (const [cls, text] of [['td-time fids-cell-time td-time-sched', sched], ['td-time-rev fids-cell-time', rev]]) {
      const props = {};
      cells.push({
        cls, text, props,
        style: {
          setProperty: (p, v) => { props[p] = String(v); },
          removeProperty: (p) => { delete props[p]; },
          getPropertyValue: (p) => props[p] || ''
        },
        closest: (sel) => ({ '#fidsTable': table, table, tbody, '#fidsTable tbody': tbody }[sel] || null),
        querySelectorAll: () => []
      });
    }
  }
  return { table, cells, scope: { querySelectorAll: (sel) => (sel === TIME_RULE.sel ? cells.slice() : []) } };
}
function fitter(world) {
  const fit = (el) => {
    if (!el.text) return null;                       // an empty Revised cell
    const key = el.text + '|' + world.w;
    if (el.__fxKey === key) return el.__fxRes || null;
    world.fresh++;
    el.style.removeProperty('font-size');
    const px = world.own(el.text);
    el.style.setProperty('font-size', px + 'px', 'important');
    el.__fxKey = key;
    el.__fxRes = { px, wrap: false };
    return el.__fxRes;
  };
  return new Function('FIDS_FIT_RULES', 'fidsFitText', 'fidsFitFloor', '_fidsDestColumn', '_fxApRelang', '_wxFitTitles', '_g8BandOneLayout', 'window', 'document',
    'return (' + fnSource('fidsFitAll') + ');')([TIME_RULE], fit, () => 14.25, () => {}, () => {}, () => {}, () => {}, {}, null);
}
const sizes = (cells) => cells.filter((c) => c.text).map((c) => c.style.getPropertyValue('font-size'));

// the Moncton board measured at 1920x1080: the two times with a long hour
// and a next-day mark need 26.5px, every other time fits at the 28px the
// stylesheet gives them
const MONCTON = [['10:25 AM +1', ''], ['11:00 AM +1', ''], ['1:21 PM +1', ''], ['5:17 PM +1', ''], ['9:40 AM', '10:05 AM'], ['2:15 PM', '']];
const OWN_1920 = (t) => (/^1[0-2]:\d\d [AP]M \+1$/.test(t) ? 26.5 : 28);

test('the times of a board are fitted as one column: the smallest size any of them needs', () => {
  const world = { w: 1920, own: OWN_1920, fresh: 0 };
  const fitAll = fitter(world);
  const B = makeBoard(MONCTON);
  fitAll(B.scope);
  assert.deepEqual(sizes(B.cells), Array(7).fill('26.5px'), 'every scheduled and revised time at the size the widest needs');
  assert.equal(world.fresh, 7);
  assert.equal(TIME_RULE.lines, 1, 'one line, as before');
  assert.equal(TIME_RULE.group, '#fidsTable', 'the time rule groups every time of the table');
  // the pass runs again every two seconds and after every mutation: the
  // fits are kept, the one size with them
  fitAll(B.scope);
  fitAll(B.scope);
  assert.equal(world.fresh, 7, 'nothing refitted');
  assert.deepEqual(sizes(B.cells), Array(7).fill('26.5px'));
  // an empty Revised cell is left alone (it has nothing to fit)
  assert.equal(B.cells.filter((c) => !c.text).every((c) => !c.style.getPropertyValue('font-size')), true);
});

test('the one size is found again when the rows are rebuilt and when the board is resized', () => {
  const world = { w: 1920, own: OWN_1920, fresh: 0 };
  const fitAll = fitter(world);
  // render() rebuilds the rows: the next page has no long time
  const next = makeBoard([['1:21 PM +1', ''], ['5:17 PM +1', '5:40 PM'], ['9:40 AM', '']]);
  fitAll(next.scope);
  assert.deepEqual(sizes(next.cells), Array(4).fill('28px'), 'no time needs less: the stylesheet size');
  // a time changes in place to one that needs less: the column follows it
  next.cells[2].text = '12:05 PM +1';
  fitAll(next.scope);
  assert.deepEqual(sizes(next.cells), Array(4).fill('26.5px'));
  // the board resized to 1280x720: every fit is new, the one size with them
  world.w = 1280;
  world.own = (t) => (/^1[0-2]:\d\d [AP]M \+1$/.test(t) ? 18.25 : 19.5);
  fitAll(next.scope);
  assert.deepEqual(sizes(next.cells), Array(4).fill('18.25px'));
});

test('only the times share a size: every other cell of the board is still fitted on its own', () => {
  // (the destination, status, gate and flight number keep their own
  // fits; the belts and the gate screens have rules of their own)
  const groups = [...RULES_SRC.matchAll(/group: '([^']+)'/g)].map((m) => m[1]);
  assert.equal(groups.filter((g) => /fidsTable/.test(g)).length, 1, 'one group on the departures board: its times');
  for (const sel of ['#fidsTable tbody td.td-dest', '#fidsTable tbody td.td-status', '#fidsTable tbody td.td-gate', '#fidsTable tbody td.td-flight']) {
    assert.equal(ruleOf(sel).group, undefined, sel + ' is fitted on its own');
  }
  // the hall board's times keep their own one size, per list (v24014)
  assert.equal(ruleOf('.b5 .b5-tm > .b5-t').group, '.b5-list');
  // the gate's card times are fitted by their own box: the times rule
  // itself, not the card title rule above it
  const cardTimes = ruleOf('.gcard .gc-t');
  assert.equal(cardTimes.sel, '.gcard .gc-t', 'the card times rule');
  assert.equal(cardTimes.box, '.gc-tcol');
  assert.equal(cardTimes.group, undefined, 'the card times are fitted one by one');
  assert.equal(ruleOf('.gcard .gc-ttl').sel, '.gcard .gc-ttl');
});

test('the next-day mark keeps its proportion to its time', () => {
  // 0.72em of the time, whatever size the column takes: 20.16px at 28px,
  // 19.08px at 26.5px, the ratio measured on the board
  const st = /const FIDS_DAYPLUS_STYLE = ([^;]*(?:;[^;]*)*?);\n/.exec(CORE);
  assert.ok(st, 'FIDS_DAYPLUS_STYLE');
  // v24204 — two forms, hung (every engine) and laid out (Safari): the same size either way
  const hostSrc = /const FIDS_DAYPLUS_HOST = ([^;]*(?:;[^;]*)*?);\n/.exec(CORE);
  assert.ok(hostSrc, 'FIDS_DAYPLUS_HOST');
  for (const flat of [false, true]) {
    const style = vm.runInNewContext(st[1], { _FIDS_DAYPLUS_FLAT: flat });
    assert.match(style, /font-size:0\.72em !important;/);
    assert.doesNotMatch(style, /font-size:[\d.]+px/);
    const host = vm.runInNewContext(hostSrc[1], { _FIDS_DAYPLUS_FLAT: flat });
    assert.doesNotMatch(host, /font-size/, 'the host takes the cell size');
  }
  assert.equal(+(0.72 * 26.5).toFixed(2), 19.08);
  assert.equal(+(0.72 * 28).toFixed(2), 20.16);
});

test('the pass that keeps a time from being cut steps the two time columns down as one', () => {
  // _fidsNoStatusClip, lifted: a cell is cut when its words (and the mark
  // hung off its right) run past its box. A scheduled time with a mark is
  // cut at 28px; the revised times are not.
  const cells = [];
  const td = (cls, text, px, room) => {
    const c = { cls, text, px, clientWidth: room, style: { setProperty: (p, v) => { if (p === 'font-size') c.px = parseFloat(v); } } };
    Object.defineProperty(c, 'scrollWidth', { get: () => Math.ceil(c.text.replace(' +1', '').length * 0.56 * c.px + (/\+1$/.test(c.text) ? 1.6 * 0.72 * c.px : 0)) });
    cells.push(c);
    return c;
  };
  const row = (sched, rev, status) => {
    td('td-flight', 'AC8890', 28, 140); td('td-gate', '4', 28, 90);
    td('td-time fids-cell-time td-time-sched', sched, 28, 128);
    td('td-time-rev fids-cell-time', rev, 28, 128);
    td('td-status', status, 28, 220);
  };
  row('11:00 AM +1', '', 'Scheduled');
  row('9:40 AM', '10:05 AM', 'Delayed');
  row('2:15 PM', '2:35 PM', 'Delayed');
  const tbl = {
    querySelectorAll: (sel) => {
      const want = sel.split(',').map((s) => { const m = /^\s*tbody td\.([\w-]+)\s*$/.exec(s); assert.ok(m, 'a column: ' + s); return m[1]; });
      return cells.filter((c) => want.some((w) => c.cls.split(' ').includes(w)));
    }
  };
  const clip = new Function('getComputedStyle', 'return (' + fnSource('_fidsNoStatusClip') + ');')((el) => ({ fontSize: el.px + 'px' }));
  const time = () => cells.filter((c) => /td-time/.test(c.cls) && c.text);
  assert.ok(time()[0].scrollWidth > time()[0].clientWidth + 1, 'the marked time is cut at 28px');
  clip(tbl);
  const px = [...new Set(time().map((c) => c.px))];
  assert.equal(px.length, 1, 'one size for every time: ' + time().map((c) => c.text + ' ' + c.px).join(', '));
  assert.ok(px[0] < 28 && time().every((c) => c.scrollWidth <= c.clientWidth + 1), 'and none is cut: ' + px[0]);
  // the flight numbers and gates fitted, so they kept their size
  assert.deepEqual(cells.filter((c) => /td-flight|td-gate/.test(c.cls)).map((c) => c.px), [28, 28, 28, 28, 28, 28]);
  // from cells already at two sizes, every time steps from the smaller
  for (const c of time()) c.px = c.text === '11:00 AM +1' ? 30 : 26;
  clip(tbl);
  assert.equal(new Set(time().map((c) => c.px)).size, 1, 'one size again: ' + time().map((c) => c.px).join(', '));
});

test('the fitter runs again on every render, resize and font load', () => {
  // the shared pass (fidsFitAll, one frame after a change): a mutation of
  // the rows, a resize, a font arriving, and a two second heartbeat
  assert.match(CORE, /window\._fidsPairMO = new MutationObserver\(_fidsSchedulePairPass\);/);
  assert.match(CORE, /window\._fidsPairMO\.observe\(document\.body, \{ childList: true, subtree: true, characterData: true \}\);/);
  const rs = CORE.indexOf("window.addEventListener('resize', function () {", CORE.indexOf('var _startPairMO'));
  assert.ok(rs > 0 && CORE.slice(rs, CORE.indexOf('\n    });', rs)).includes('_fidsSchedulePairPass();'), 'a resize schedules the pass');
  assert.match(CORE, /document\.fonts\.addEventListener\('loadingdone', function \(\) \{ _fxFontsEpoch\+\+; try \{ _fidsSchedulePairPass\(\); \} catch \(e\) \{\} \}\);/);
  assert.match(CORE, /_fidsPairT = requestAnimationFrame\(function \(\) \{\s*_fidsPairT = null; try \{ fidsFitAll\(document\); \} catch \(e\) \{\}/);
  // and the group step is fidsFitAll own: the smallest size of a group, set on each of its cells
  const fitAll = fnSource('fidsFitAll');
  assert.match(fitAll, /var g = els\[j\]\.closest\(r\.group\);/);
  assert.match(fitAll, /if \(ge\[a\]\.__fxRes && ge\[a\]\.__fxRes\.px < mn\) mn = ge\[a\]\.__fxRes\.px;/);
  assert.match(fitAll, /ge\[b\]\.style\.setProperty\('font-size', mn \+ 'px', 'important'\);/);
});
