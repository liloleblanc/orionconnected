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
    // v24224 — New Year: the year and its bursts in the gap left of the logo
    // and the ball with its countdown in the gap right of it, both placed 24px
    // off the logo (_fidsNewYearLayers); the gold line along the foot of the band
    if (c === 'ny-left') kids.push(box('ny-art', () => { const p = img.getBoundingClientRect(); return { left: 524, right: p.left - 24, top: 0, bottom: 121, width: p.left - 548, height: 121 }; }, 'absolute'));
    if (c === 'ny-right') kids.push(box('ny-art', () => { const p = img.getBoundingClientRect(); return { left: p.right + 24, right: 1476, top: 0, bottom: 121, width: 1452 - p.right, height: 121 }; }, 'absolute'));
    if (c === 'ny-ribbon') kids.push(box('ny-ribbon', R(0, 1920), 'absolute'));
  }
  const banner = { children: kids, getBoundingClientRect: R(0, 1920) };
  const document = { body, querySelector: (s) => (s.indexOf('logo-img') >= 0 ? img : banner) };
  const getComputedStyle = (el) => ({ display: 'block', visibility: 'visible', position: el._pos });
  const fit = new Function('document', 'getComputedStyle', fn('_fidsLogoFitDecor') + fn('_fidsApLogoScale') + fn('_fidsAirportLogoFit') + 'return _fidsAirportLogoFit;')(document, getComputedStyle);
  return { fit, img, style, banner };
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

// v24221 — the baggage and air traffic screens draw their own band
// (.bidsv2-fids-banner) and the measured fit never sees it (the main band is
// hidden there). A stylesheet rule keyed on the same body stamp takes that
// band's 104px x 420px logo box to the same parts.
const CSS = fs.readFileSync(path.join(__dirname, '..', 'fids-current/css/display-overrides.css'), 'utf8');
function silkBlock() {
  const at = CSS.indexOf("BANNER STYLE 'silk'");
  assert.ok(at >= 0, 'the silk banner block');
  const open = CSS.indexOf('@media (min-width: 701px) {', at);
  let depth = 0;
  for (let i = CSS.indexOf('{', open); i < CSS.length; i++) {
    if (CSS[i] === '{') depth++;
    else if (CSS[i] === '}' && --depth === 0) return CSS.slice(open, i + 1);
  }
  throw new Error('the silk block never closes');
}
function ruleFor(block, needle) {
  const at = block.indexOf(needle);
  if (at < 0) return null;
  const from = block.lastIndexOf('}', at) + 1;
  return { selector: block.slice(from, block.indexOf('{', at)).replace(/\/\*[\s\S]*?\*\//g, '').trim(), body: block.slice(block.indexOf('{', at) + 1, block.indexOf('}', at)) };
}

test('the baggage and air traffic band follow the logo size, at the same parts', () => {
  const block = silkBlock();
  const base = ruleFor(block, 'body[data-fids-banner="silk"] .fids-airport-pill .fids-airport-logo-img');
  assert.ok(base, 'the silk logo box');
  assert.match(base.body, /height: 104px !important;/);
  assert.match(base.body, /max-width: 420px !important;/);
  const scale = new Function(fn('_fidsApLogoScale') + 'return _fidsApLogoScale;')();
  for (const size of ['medium', 'small']) {
    const r = ruleFor(block, '[data-fids-ap-logo-size="' + size + '"]');
    assert.ok(r, size + ': a rule inside the silk block (wall screens only)');
    assert.match(r.selector, /\.bidsv2-fids-banner \.fids-airport-pill \.fids-airport-logo-img$/, size + ': the band of the baggage and traffic screens only');
    assert.match(r.selector, /\[data-fids-banner="silk"\]/);
    assert.match(r.selector, /\[data-fids-banner="silk-acadian"\]/);
    assert.match(r.selector, /:not\(#_\)/, size + ': outranks the silk box, which has no id');
    const k = String(scale(size));
    for (const [prop, px] of [['height', 104], ['max-height', 104], ['max-width', 420]]) {
      assert.ok(r.body.includes(prop + ': calc(' + px + 'px * ' + k + ') !important;'), size + ' ' + prop + ' at ' + k);
    }
  }
  assert.equal(ruleFor(block, '[data-fids-ap-logo-size="large"]'), null, 'large keeps the box as it is');
  // both bands that carry the class: the baggage screen and the traffic screen
  assert.ok(CORE.includes("return '<div class=\"fids-banner bidsv2-fids-banner\">'"), 'the baggage band');
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'fids-current/js/traffic.js'), 'utf8'), /'<div class="fids-banner bidsv2-fids-banner trf-banner">'/);
});

// v24221 — the old staff menu (Airport, Pick from Library) sent the picture
// alone, and a PUT replaces the whole logo: a size picked in Settings went
// back to Large. v24250 — the old menu does not set the airport logo at all
// now (the Airport Logo card is gone: the settings page, Airport, Airport
// logo), so nothing there can send a logo without its size. The settings page
// keeps the rest of the logo when a picture is picked from the library.
const MENU = fs.readFileSync(path.join(__dirname, '..', 'fids-current/js/menu.js'), 'utf8');
const MENU_HTML = fs.readFileSync(path.join(__dirname, '..', 'fids-current/menu.html'), 'utf8');
const SETTINGS = fs.readFileSync(path.join(__dirname, '..', 'settings-site/public/settings.js'), 'utf8');

test('the old menu sends no airport logo; a pick from the library on the settings page keeps the logo size and position', () => {
  for (const gone of ['function acPickLogoFromLibrary(', 'function _acLogoForLibraryPick(', 'function acRemoveLogo(', 'function acHandleLogoFile(', 'function acSaveAirportConfig(']) {
    assert.equal(MENU.indexOf(gone), -1, gone + ' is gone from the old menu');
  }
  assert.doesNotMatch(MENU, /logo\s*:\s*\{\s*url/, 'no logo record is built in the old menu');
  assert.doesNotMatch(MENU_HTML, /id="acLogo|acPickLogoFromLibrary|acRemoveLogo/, 'no airport logo card in the Airport tab');
  // v24285 — and the Airport tab that said where it went is gone with the old menu
  assert.doesNotMatch(MENU_HTML, /id="smTab_airport"/, 'no Airport tab: the settings page, Airport, has the logo');
  // the settings page: the old logo is read first and kept, but for its file
  const at = SETTINGS.indexOf('function pickedLogo(code, item)');
  assert.ok(at >= 0, 'pickedLogo on the settings page');
  const fn = SETTINGS.slice(at, SETTINGS.indexOf('\n  }\n', at) + 4);
  assert.match(fn, /readAirport\(code\)\.then/, 'reads the record before it writes');
  assert.match(fn, /k !== 'r2Key' && k !== 'uploadedAt'\) logo\[k\] = old\[k\]/, 'keeps size and position, drops the old file');
  assert.match(fn, /logo\.url = item\.url; logo\.library_id = item\.id;/, 'the picked picture');
});

test('New Year: the year and the ball are placed from the logo, so without the skip the logo would shrink every pass', () => {
  // the same fit with the skip taken out: proof that the New Year layers are
  // laid out from the logo and would feed back into its size
  const noSkip = fn('_fidsAirportLogoFit').replace('if (_fidsLogoFitDecor(el)) continue;', '');
  assert.notEqual(noSkip, fn('_fidsAirportLogoFit'), 'the fit skips the holiday layers by _fidsLogoFitDecor');
  const b = band(['ny-left', 'ny-right']);
  const fit = new Function('document', 'getComputedStyle', fn('_fidsApLogoScale') + noSkip + 'return _fidsAirportLogoFit;')(
    { querySelector: (q) => (q.indexOf('logo-img') >= 0 ? b.img : b.banner) },
    (el) => ({ display: 'block', visibility: 'visible', position: el._pos }));
  const seen = [];
  for (let i = 0; i < 6; i++) { fit(); seen.push(b.img.h()); }
  assert.ok(seen[5] < seen[0], 'without the skip it shrinks: ' + seen.join(','));
  const held = band(['ny-left', 'ny-right']);
  for (let i = 0; i < 6; i++) held.fit();
  assert.equal(held.img.h(), 100, 'with it, it holds');
});
