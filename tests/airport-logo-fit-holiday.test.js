'use strict';

// v24220 — the airport logo in the departures band shrank 4px every 5 seconds,
// without end, under the Christmas snow: the logo fit counted the snow panels
// as neighbours, and the snow panels are placed from the logo itself. The fit
// now passes over every holiday layer of the band (xs-, tg-, rem-).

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
function band(classes, body) {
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
  }
  const banner = { children: kids, getBoundingClientRect: R(0, 1920) };
  const document = { body, querySelector: (s) => (s.indexOf('logo-img') >= 0 ? img : banner) };
  const getComputedStyle = (el) => ({ display: 'block', visibility: 'visible', position: el._pos });
  const fit = new Function('document', 'getComputedStyle', fn('_fidsLogoFitDecor') + fn('_fidsApLogoScale') + fn('_fidsAirportLogoFit') + 'return _fidsAirportLogoFit;')(document, getComputedStyle);
  return { fit, img, style };
}

test('the airport logo keeps its size under the Christmas snow, pass after pass', () => {
  const plain = band([]);
  plain.fit();
  const size = plain.img.h();
  assert.equal(size, 100, 'the band less 14px above and below');
  for (const layers of [['left'], ['right'], ['left', 'right'], ['tg'], ['rem'], ['left', 'right', 'tg', 'rem']]) {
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
  for (const c of ['xs-flakes-a', 'xs-flakes-b', 'xs-ribbon', 'tg-fall-a', 'tg-grade', 'rem-pin']) assert.equal(decor({ className: c }), true, c);
  for (const c of ['fids-banner-time-block', 'fids-banner-board', 'fids-banner-chevrons', 'fids-airport-pill', 'boxes-left', '']) assert.equal(decor({ className: c }), false, c);
  assert.equal(decor({ className: { baseVal: 'xs-x' } }), false, 'an SVG child is measured as before');
});

// v24221 — the size of the airport logo, picked in Settings (Airport logo) and
// stamped on the body by applyAirportConfigToBoard: large is the whole fit,
// medium 85% and small 70% of it.
function sizedBody(size) {
  const a = {};
  if (size) a['data-fids-ap-logo-size'] = size;
  return { getAttribute: (k) => (k in a ? a[k] : null), setAttribute: (k, v) => { a[k] = String(v); } };
}

test('the logo size: small is 70% of large, medium 85%, and nothing chosen is large', () => {
  const at = (size) => { const b = band([], sizedBody(size)); b.fit(); return b.img.h(); };
  assert.equal(at('large'), 100);
  assert.equal(at(''), 100, 'nothing chosen is the whole fit');
  assert.equal(at('medium'), 85);
  assert.equal(at('small'), 70);
  assert.equal(at('huge'), 100, 'a word the boards do not know is large, never above the fit');
});

test('the logo size never shrinks pass after pass, under the snow or not', () => {
  for (const size of ['small', 'medium', 'large']) {
    for (const layers of [[], ['left', 'right', 'tg', 'rem']]) {
      const b = band(layers, sizedBody(size));
      const seen = [];
      for (let i = 0; i < 40; i++) { b.fit(); seen.push(b.img.h()); }
      assert.equal(new Set(seen).size, 1, size + ' ' + layers.join('+') + ': ' + seen.slice(0, 6).join(','));
    }
  }
});

test('a new size refits on the next pass, without a reload', () => {
  const body = sizedBody('large');
  const b = band(['left', 'right'], body);
  b.fit();
  assert.equal(b.img.h(), 100);
  body.setAttribute('data-fids-ap-logo-size', 'small');
  b.fit();
  assert.equal(b.img.h(), 70);
  assert.equal(b.style['max-height'], '70px');
  body.setAttribute('data-fids-ap-logo-size', 'medium');
  b.fit();
  assert.equal(b.img.h(), 85);
  body.setAttribute('data-fids-ap-logo-size', 'large');
  b.fit();
  assert.equal(b.img.h(), 100, 'and back to the whole fit');
});

test('the boards stamp the size from the airport record, large when there is none', () => {
  const scale = new Function(fn('_fidsApLogoScale') + 'return _fidsApLogoScale;')();
  assert.deepEqual(['large', 'medium', 'small', '', 'huge', undefined].map(scale), [1, 0.85, 0.7, 0, 0, 0]);
  const apply = fn('applyAirportConfigToBoard');
  assert.match(apply, /_adminCfg\.logo\.size/, 'read from the airport record');
  assert.match(apply, /setAttribute\('data-fids-ap-logo-size', _apLogoSize\)/);
  assert.match(apply, /if \(!_fidsApLogoScale\(_apLogoSize\)\) _apLogoSize = 'large';/);
  assert.match(apply, /_fidsAirportLogoFit\(\);/, 'and refits at once');
});
