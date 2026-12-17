'use strict';

// v24220 — the airport logo in the departures band shrank 4px every 5 seconds,
// without end, under the Christmas snow: the logo fit counted the snow panels
// as neighbours, and the snow panels are placed from the logo itself. The fit
// now passes over every holiday layer of the band (xs-, tg-, rem-, and from
// v24224 the New Year ny-art and ny-ribbon).

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const CORE = fs.readFileSync(path.join(__dirname, '..', 'fids-current/js/fids-core.js'), 'utf8');
function fn(name) {
  const at = CORE.indexOf('function ' + name + '(');
  assert.ok(at >= 0, name);
  return CORE.slice(at, CORE.indexOf('\n}\n', at) + 2);
}

// A 1920x128 band: the board title ends at 500, the clock starts at 1500, the
// pill is centred at 960 and holds a logo 474x200. The snow panels sit 24px
// off the pill on each side, as _fidsXmasLayers places them on every pass.
function band(classes) {
  const RATIO = 474 / 200;
  const style = {};
  const img = {
    naturalWidth: 474, naturalHeight: 200, dataset: {},
    style: { setProperty: (k, v) => { style[k] = v; } },
    h() { return parseFloat(style.height) || 92; },
    getBoundingClientRect() { const w = this.h() * RATIO; return { left: 960 - w / 2, right: 960 + w / 2, top: 18, bottom: 18 + this.h(), width: w, height: this.h() }; }
  };
  const box = (cls, rect, pos) => ({ className: cls, _pos: pos || 'static', contains: () => false, getBoundingClientRect: rect });
  const pill = { className: 'fids-airport-pill', _pos: 'static', contains: (x) => x === img, getBoundingClientRect: () => img.getBoundingClientRect() };
  const R = (l, r) => () => ({ left: l, right: r, top: 0, bottom: 128, width: r - l, height: 128 });
  const kids = [
    box('fids-banner-time-block', R(0, 500)),
    pill,
    box('fids-banner-board', R(1500, 1920))
  ];
  for (const c of classes) {
    if (c === 'left') kids.push(box('xs-flakes-a', () => { const p = img.getBoundingClientRect(); return { left: 524, right: p.left - 24, top: 0, bottom: 121, width: p.left - 548, height: 121 }; }, 'absolute'));
    if (c === 'right') kids.push(box('xs-flakes-b', () => { const p = img.getBoundingClientRect(); return { left: p.right + 24, right: 1476, top: 0, bottom: 121, width: 1452 - p.right, height: 121 }; }, 'absolute'));
    if (c === 'tg') kids.push(box('tg-fall-a', () => { const p = img.getBoundingClientRect(); return { left: p.left - 120, right: p.left - 10, top: 0, bottom: 128, width: 110, height: 128 }; }, 'absolute'));
    if (c === 'rem') kids.push(box('rem-pin', () => { const p = img.getBoundingClientRect(); return { left: p.right + 6, right: p.right + 60, top: 10, bottom: 70, width: 54, height: 60 }; }, 'absolute'));
    // v24224 — New Year: the year and its bursts in the gap left of the logo
    // and the ball with its countdown in the gap right of it, both placed 24px
    // off the logo (_fidsNewYearLayers); the gold line along the foot of the band
    if (c === 'ny-left') kids.push(box('ny-art', () => { const p = img.getBoundingClientRect(); return { left: 524, right: p.left - 24, top: 0, bottom: 121, width: p.left - 548, height: 121 }; }, 'absolute'));
    if (c === 'ny-right') kids.push(box('ny-art', () => { const p = img.getBoundingClientRect(); return { left: p.right + 24, right: 1476, top: 0, bottom: 121, width: 1452 - p.right, height: 121 }; }, 'absolute'));
    if (c === 'ny-ribbon') kids.push(box('ny-ribbon', R(0, 1920), 'absolute'));
  }
  const banner = { children: kids, getBoundingClientRect: R(0, 1920) };
  const document = { querySelector: (s) => (s.indexOf('logo-img') >= 0 ? img : banner) };
  const getComputedStyle = (el) => ({ display: 'block', visibility: 'visible', position: el._pos });
  const fit = new Function('document', 'getComputedStyle', fn('_fidsLogoFitDecor') + fn('_fidsAirportLogoFit') + 'return _fidsAirportLogoFit;')(document, getComputedStyle);
  return { fit, img, banner };
}

test('the airport logo keeps its size under the Christmas snow, pass after pass', () => {
  const plain = band([]);
  plain.fit();
  const size = plain.img.h();
  assert.equal(size, 100, 'the band less 14px above and below');
  for (const layers of [['left'], ['right'], ['left', 'right'], ['tg'], ['rem'], ['left', 'right', 'tg', 'rem'],
    ['ny-left'], ['ny-right'], ['ny-left', 'ny-right'], ['ny-left', 'ny-right', 'ny-ribbon']]) {
    const b = band(layers);
    const seen = [];
    for (let i = 0; i < 40; i++) { b.fit(); seen.push(b.img.h()); }
    assert.deepEqual([...new Set(seen)], [size], layers.join('+') + ': ' + seen.slice(0, 6).join(','));
  }
});

test('the real neighbours of the logo still bound it', () => {
  const b = band(['left', 'right']);
  b.fit();
  const w = b.img.getBoundingClientRect().width;
  assert.ok(w <= 1000 - 56, 'never wider than the room between the title and the clock, less its gaps');
});

test('only the holiday layers are passed over', () => {
  const decor = new Function(fn('_fidsLogoFitDecor') + 'return _fidsLogoFitDecor;')();
  for (const c of ['xs-flakes-a', 'xs-flakes-b', 'xs-ribbon', 'tg-fall-a', 'tg-grade', 'rem-pin', 'ny-art', 'ny-ribbon', 'ny-art ny-light']) assert.equal(decor({ className: c }), true, c);
  for (const c of ['fids-banner-time-block', 'fids-banner-board', 'fids-banner-chevrons', 'fids-airport-pill', 'boxes-left', 'tiny-mark', 'sunny-x', '']) assert.equal(decor({ className: c }), false, c);
  assert.equal(decor({ className: { baseVal: 'xs-x' } }), false, 'an SVG child is measured as before');
});

test('New Year: the year and the ball are placed from the logo, so without the skip the logo would shrink every pass', () => {
  // the same fit with the skip taken out: proof that the New Year layers are
  // laid out from the logo and would feed back into its size
  const noSkip = fn('_fidsAirportLogoFit').replace('if (_fidsLogoFitDecor(el)) continue;', '');
  assert.notEqual(noSkip, fn('_fidsAirportLogoFit'), 'the fit skips the holiday layers by _fidsLogoFitDecor');
  const b = band(['ny-left', 'ny-right']);
  const fit = new Function('document', 'getComputedStyle', noSkip + 'return _fidsAirportLogoFit;')(
    { querySelector: (q) => (q.indexOf('logo-img') >= 0 ? b.img : b.banner) },
    (el) => ({ display: 'block', visibility: 'visible', position: el._pos }));
  const seen = [];
  for (let i = 0; i < 6; i++) { fit(); seen.push(b.img.h()); }
  assert.ok(seen[5] < seen[0], 'without the skip it shrinks: ' + seen.join(','));
  const held = band(['ny-left', 'ny-right']);
  for (let i = 0; i < 6; i++) held.fit();
  assert.equal(held.img.h(), 100, 'with it, it holds');
});
