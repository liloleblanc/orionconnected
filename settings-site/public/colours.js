/* ============================================================================
   ROW COLOURS - how the rows of an airport's departures and arrivals get their
   colours (settings.js, Look, the Colours card).

   One question, five ways: match the logo, its opposite, an accent, one colour
   with the rest matched, or every colour by hand. What is chosen here becomes
   ONE FINISHED SET of colours in the airport's record (rowColours): the two
   rows, the column titles, the words, two touches and the thin line under the
   band. The boards paint that set and never work anything out themselves
   (rowColoursOf in fids-proxy.js takes it, fids-core.js paints it).

   No build step and no page in here: settings.js draws, this file only counts,
   and it runs in node for tests/settings-colours.test.js.

   THE WORDS. Every name and reason is a sentence of the settings page: a text,
   or { text, colours } where {a} and {b} are names of colours. settings.js says
   them (told), so each has its French in words-fr.js.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else root.SETTINGS_COLOURS = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  var WHITE = '#ffffff', DARK = '#0b1b2c';
  // an airport that picked nothing: the usual blue and teal of the boards
  var USUAL = { odd: '#1e7eb8', even: '#2da4c4', head: '#0d4d8b' };
  // what a word must have against its ground, and a hair more where we make it
  var READS = 4.5, MADE = 4.6;

  // ── COLOUR SUMS ───────────────────────────────────────────────────────────
  // OKLCH: lightness, strength and hue, where the same step looks the same to
  // the eye whatever the colour.
  function channels(hex) { return [1, 3, 5].map(function (i) { return parseInt(hex.slice(i, i + 2), 16) / 255; }); }
  function straight(v) { return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
  function curved(v) { return v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055; }
  function two(n) { return n.toString(16).padStart(2, '0'); }
  function toLch(hex) {
    var c = channels(hex).map(straight), r = c[0], g = c[1], b = c[2];
    var l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    var m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    var s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    var A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
    var B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(A, B), Math.atan2(B, A) * 180 / Math.PI];
  }
  function mixed(L, C, H) {
    var a = C * Math.cos(H * Math.PI / 180), b = C * Math.sin(H * Math.PI / 180);
    var l = Math.pow(L + 0.3963377774 * a + 0.2158037573 * b, 3);
    var m = Math.pow(L - 0.1055613458 * a - 0.0638541728 * b, 3);
    var s = Math.pow(L - 0.0894841775 * a - 1.291485548 * b, 3);
    return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  }
  /** The colour a screen can show: weaker, never of another hue or lightness. */
  function fromLch(L, C, H) {
    var c = mixed(L, C, H);
    while (C > 0 && c.some(function (v) { return v < -0.0005 || v > 1.0005; })) { C -= 0.004; c = mixed(L, Math.max(C, 0), H); }
    return '#' + c.map(function (v) { return two(Math.round(curved(Math.min(1, Math.max(0, v))) * 255)); }).join('');
  }
  function luminance(hex) { var c = channels(hex).map(straight); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }
  function contrast(a, b) { var x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
  /** White or near black, whichever reads on a ground (white first). */
  function ink(ground) { return contrast(WHITE, ground) >= READS || contrast(WHITE, ground) > contrast(DARK, ground) ? WHITE : DARK; }
  function hue(hex) { return (toLch(hex)[2] + 360) % 360; }
  function strength(hex) { return Math.min(toLch(hex)[1], 0.15); }
  function isGrey(hex) { return toLch(hex)[1] < 0.035; }
  /** The lightest step of a hue on which white still reads. */
  function deep(L, C, H) {
    var h = fromLch(L, C, H);
    while (contrast(WHITE, h) < MADE && L > 0.1) h = fromLch(L -= 0.01, C, H);
    return h;
  }

  // ── THE COLOUR WHEEL ──────────────────────────────────────────────────────
  // The painters' wheel (red, yellow and blue a third apart), so the opposite
  // of blue is orange, as people learn it, and not the yellow of a screen.
  // WHEEL[i] is the screen hue found at i * 15 degrees of it.
  var WHEEL = [0, 8, 17, 26, 34, 41, 48, 54, 60, 81, 103, 123, 138, 155, 171, 187, 204, 219, 234, 251, 267, 282, 298, 329, 360];
  function screenHue(hex) {
    var c = channels(hex), r = c[0], g = c[1], b = c[2], M = Math.max(r, g, b), d = M - Math.min(r, g, b);
    if (!d) return 0;
    var x = M === r ? (g - b) / d : M === g ? 2 + (b - r) / d : 4 + (r - g) / d;
    return (x * 60 + 360) % 360;
  }
  function fromHsl(h, s, l) {
    var f = function (n) { var k = (n + h / 30) % 12; return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
    return '#' + [0, 8, 4].map(function (n) { return two(Math.round(f(n) * 255)); }).join('');
  }
  /** Where a colour stands on the wheel, in degrees. */
  function place(hex) {
    var h = screenHue(hex);
    for (var i = 0; i < 24; i++) if (h <= WHEEL[i + 1]) return i * 15 + 15 * (h - WHEEL[i]) / (WHEEL[i + 1] - WHEEL[i]);
    return 0;
  }
  /** The colour at a place of the wheel. */
  function at(w, s, l) {
    w = (w + 360) % 360;
    var i = Math.min(23, Math.floor(w / 15));
    return fromHsl(WHEEL[i] + (WHEEL[i + 1] - WHEEL[i]) * (w - i * 15) / 15, s, l);
  }
  function apart(a, b) { var d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; }

  // the names of colours, by where they stand: alone (and first in a sentence), and inside one
  var NAMES = ['Red', 'Orange', 'Yellow', 'Green', 'Teal', 'Blue', 'Purple', 'Pink'];
  var INSIDE = ['red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink'];
  function nth(hex) {
    var w = place(hex);
    return w < 20 || w >= 350 ? 0 : w < 78 ? 1 : w < 138 ? 2 : w < 196 ? 3 : w < 222 ? 4 : w < 272 ? 5 : w < 322 ? 6 : 7;
  }
  function name(hex) { return NAMES[nth(hex)]; }
  function inside(hex) { return INSIDE[nth(hex)]; }

  // ── WHAT MAY PAINT WHAT ───────────────────────────────────────────────────
  // A red, orange or yellow row would read as Cancelled, Final call or Delayed.
  function statusLike(hex) { var x = hue(hex); return toLch(hex)[1] > 0.05 && (x < 125 || x > 335); }
  function nearStatus(hex) { var x = hue(hex); return statusLike(hex) || (!isGrey(hex) && (x < 135 || x > 320)); }
  function mayFillRows(hex) { return !isGrey(hex) && !nearStatus(hex); }
  // Red means Cancelled on a flight board: never a touch at full strength.
  function isRed(hex) { var h = screenHue(hex); return toLch(hex)[1] > 0.13 && (h > 342 || h < 14); }
  function soft(hex) { return at(place(hex), 0.72, 0.8); }
  function notRed(hex) { return isRed(hex) ? soft(hex) : hex; }
  /** The colours of a logo that look different, each once, without the greys. */
  function several(list) {
    var out = [];
    list.forEach(function (c) {
      if (!isGrey(c) && out.every(function (o) { return apart(place(o), place(c)) > 25; })) out.push(c);
    });
    return out;
  }

  // ── THE FIVE WAYS ─────────────────────────────────────────────────────────
  var QUIET = ['#0c1219', '#1a232e'];
  var RED_NOTE = 'Red means Cancelled on a flight board, so it is only a soft touch here.';
  var WARM_NOTE = 'Red, orange and yellow rows would look like Cancelled, Final call or Delayed. So this colour is a touch, and the rows stay quiet.';
  // whole sentences, because the French changes around the colour
  var BESIDE = { red: 'The two beside red', orange: 'The two beside orange', yellow: 'The two beside yellow', green: 'The two beside green', teal: 'The two beside teal', blue: 'The two beside blue', purple: 'The two beside purple', pink: 'The two beside pink' };
  var ON_ROWS = { green: 'On green rows', teal: 'On teal rows', blue: 'On blue rows', purple: 'On purple rows', pink: 'On pink rows' };

  var WAY_NAMES = { match: 'Match the logo', complement: 'Complement the logo', accent: 'Accent the logo', one: 'One colour, the rest matched', own: 'My own colours' };

  function look(rows, head, more) {
    var o = { odd: rows[0], even: rows[1], head: head, touch: '', touch2: '', line: [], wheel: null, parts: null };
    Object.keys(more || {}).forEach(function (k) { o[k] = more[k]; });
    return o;
  }
  function option(id, words, more, its, note) { return { id: id, name: words, more: more || '', look: its, note: note || '' }; }
  function named(text, a, b) { return { text: text, colours: { a: name(a), b: inside(b) } }; }
  /** Two steps of one hue, both dark enough for white words. */
  function rowsOf(hex, a, b, k) {
    var C = strength(hex) * (k || 1), H = hue(hex);
    return [deep(a, C, H), deep(b, C, H)];
  }
  /** One colour leads the rows, the other is only a touch. */
  function lit(rows, touch, touch2, wheel) { return look(rows, rows[0], { touch: touch, touch2: touch2 || touch, line: [touch], wheel: wheel }); }

  function shades(c) {
    if (!mayFillRows(c)) return [option('quiet', 'Quiet rows', '', lit(QUIET, notRed(c), '', [c]), WARM_NOTE)];
    return [option('brighter', 'Brighter', '', look(rowsOf(c, 0.37, 0.55), deep(0.3, strength(c), hue(c)), { wheel: [c] })),
      option('darker', 'Darker', '', look(rowsOf(c, 0.26, 0.34, 0.8), deep(0.4, strength(c), hue(c)), { wheel: [c] }))];
  }
  /** The colour beside it on the wheel, of another name when there is one. */
  function neighbours(c) {
    if (!mayFillRows(c)) return [];
    var w = place(c);
    var n = [w + 25, w - 25].map(function (x) { return at(x, 0.75, 0.42); }).filter(mayFillRows)
      .sort(function (a, b) { return (inside(a) === inside(c)) - (inside(b) === inside(c)); })[0];
    if (!n) return [];
    return [option('beside', named(inside(n) === inside(c) ? '{a} and the {b} beside it' : '{a} and {b}', c, n), 'Side by side on the wheel',
      look([rowsOf(c, 0.36, 0.4)[0], rowsOf(n, 0.4, 0.46)[1]], deep(0.26, Math.min(toLch(c)[1], 0.12), hue(c)), { wheel: [c, n] }))];
  }
  /** The other side of the wheel. The one that may fill rows leads. */
  function opposites(c) {
    var o = at(place(c) + 180, 0.9, 0.56), lead = mayFillRows(c) ? c : o, other = lead === c ? o : c;
    var rows = mayFillRows(lead) ? rowsOf(lead, 0.27, 0.36, 0.85) : QUIET, w = place(other), full = at(w, 0.92, 0.58);
    var note = isRed(full) ? RED_NOTE : '';
    var split = [at(w - 30, 0.9, 0.62), at(w + 30, 0.9, 0.6)].map(notRed);
    return (note ? [] : [option('strong', named('{a} with {b}', lead, other), 'Strongest contrast', lit(rows, full, '', [lead, full]))]).concat([
      option('soft', named('{a} with soft {b}', lead, other), 'Calmer', lit(rows, soft(other), '', [lead, soft(other)]), note),
      option('split', 'Split', BESIDE[inside(other)], lit(rows, split[0], split[1], [lead].concat(split)))]);
  }
  /** The colours of the logo for the thin line: four at most, the accent always among them. */
  function lineOf(list, accent) {
    var four = list.slice(0, 4);
    if (list.length > 4 && four.indexOf(accent) === -1) four[3] = accent;
    return four;
  }
  /** Quiet rows, and one colour of the logo in small places: about 60-30-10. */
  function accents(all, strip, leads, acc) {
    if (!acc) return [];
    var a = notRed(acc);
    var on = function (id, words, rows, head, t) {
      return option(id, words, '', look(rows, head, { touch: t, touch2: t, line: strip.length > 1 && all.length > 1 ? lineOf(strip, acc) : [t], parts: [rows[1], head, t] }));
    };
    var other = leads.filter(function (c) { return c !== acc; })[0], base = other || leads[0];
    return [on('dark-rows', 'On dark rows', QUIET, '#0c1219', a), on('light-rows', 'On light rows', ['#f5f8fb', '#e2eaf2'], WHITE, a)].concat(
      base ? on('logo-rows', ON_ROWS[inside(base)], rowsOf(base, 0.27, 0.35, 0.7), deep(0.19, 0.07, hue(base)), other ? a : at(place(base), 0.85, 0.68)) : []);
  }
  /** Two choices with one name are one choice. */
  function once(options) {
    var seen = {};
    return options.filter(function (o) { var k = JSON.stringify(o.name); if (seen[k]) return false; seen[k] = true; return true; });
  }

  /** The ways for the colours of a logo, the main one first ([] without a
   *  logo: then only the last two are offered), and what is picked so far:
   *  { lead, acc, one }. A way has its words, the dots to pick from, the one
   *  picked (dot), the colour it was worked out from (from) and its options. */
  function ways(logo, picked) {
    logo = logo || []; picked = picked || {};
    var all = several(logo), leads = all.filter(mayFillRows), strip = logo.filter(function (c) { return !isGrey(c); });
    var from = leads.length ? leads : all, lead = from.indexOf(picked.lead) !== -1 ? picked.lead : from[0];
    var pops = all.filter(function (c) { return !isRed(c); });
    var acc = pops.indexOf(picked.acc) !== -1 ? picked.acc : pops.filter(function (c) { return c !== lead; })[0] || pops[0] || all[0];
    var one = picked.one || logo[0] || USUAL.odd;
    var next = leads.filter(function (c) { return c !== lead; })[0];
    var match = !lead ? [option('quiet', 'Quiet rows', 'This logo has no colour', look(QUIET, '#2a3542'))]
      : shades(lead).concat(neighbours(lead), next ? option('two', named(inside(next) === inside(lead) ? '{a} and another {b}' : '{a} and {b}', lead, next), 'Two colours of the logo',
        look([rowsOf(lead, 0.36, 0.4)[0], rowsOf(next, 0.36, 0.44)[1]], '#0f1726', { wheel: [lead, next] })) : []);
    var list = logo.length ? [
      { id: 'match', name: WAY_NAMES.match, say: 'Shades of the logo\'s own colour', ask: 'Shades of one colour, or two that sit side by side.', which: 'Which logo colour?',
        key: 'lead', dots: leads, dot: lead, from: lead || logo[0], options: once(match) },
      { id: 'complement', name: WAY_NAMES.complement, say: 'The opposite colour on the colour wheel', ask: 'Opposites stand out the most. One leads, the other is only a touch.', which: 'Which logo colour?',
        key: 'lead', dots: from, dot: lead, from: lead, options: lead ? once(opposites(lead)) : [] },
      { id: 'accent', name: WAY_NAMES.accent, say: 'Quiet rows with small pops of one logo colour', ask: 'About 60% rows, 30% titles and band, 10% accent.', which: 'Which logo colour is the accent?',
        key: 'acc', dots: pops, dot: acc, from: acc, options: accents(all, strip, leads, acc), note: acc && isRed(acc) ? RED_NOTE : '' }] : [];
    return list.concat(
      { id: 'one', name: WAY_NAMES.one, say: 'You pick one, the page finds the others', ask: 'Pick any colour, then how to match it.', which: 'Which colour?', free: true,
        key: 'one', dots: all, dot: one, from: one, options: once(shades(one).concat(neighbours(one), isGrey(one) ? [] : opposites(one).slice(0, 1))) },
      { id: 'own', name: WAY_NAMES.own, say: 'Every colour by hand' }
    ).filter(function (w) { return !w.options || w.options.length; });
  }

  // ── WHAT IS KEPT ──────────────────────────────────────────────────────────
  /** An option of a way as it is stored: a finished set, never a recipe. */
  function record(way, opt, logo) {
    var l = opt.look, out = { way: way.id, option: opt.id, from: way.from };
    if (way.id !== 'one') out.logo = logo;
    // both rows of a set made here take the same ink, white or near black
    out.odd = l.odd; out.even = l.even; out.head = l.head; out.words = ink(l.odd);
    out.touch = l.touch; out.touch2 = l.touch2; out.line = l.line.slice();
    return out;
  }
  /** Colours picked one by one: { odd, even, head, words }. */
  function ownRecord(c) {
    return { way: 'own', option: 'by-hand', odd: c.odd, even: c.even, head: c.head, words: c.words, touch: '', touch2: '', line: [] };
  }
  /** A set for one load of a board, not saved (?rowlook=, fids-core.js). */
  function lookAddress(set) {
    var bare = function (c) { return c ? c.slice(1) : '-'; };
    return [bare(set.odd), bare(set.even), bare(set.head), bare(set.words), bare(set.touch), bare(set.touch2), set.line.length ? set.line.map(bare).join('_') : '-'].join('.');
  }
  // ── THE COLOURS OF A LOGO ─────────────────────────────────────────────────
  // The boards read four colours out of the logo for their band. Here the same
  // reading gives two things: those four (band), so the sample wears the band
  // the boards wear, and the colours themselves (colours), before the shades
  // and the deepening that fit them to a band: the main one first, each once.
  //
  // What reads them, what takes a stored set and what paints it are the code of
  // the boards, COPIED LETTER FOR LETTER from fids-current/js/airport-colours.js
  // (this page is a site of its own, and may run only its own files).
  // tests/settings-colours.test.js holds the two equal.

// ── copied from airport-colours.js ──────────────────────────────────────────
var _FIDS_BAND_END_CR = 5.6;
var _FIDS_SILK_LIFT = 36;
var FIDS_ROWPAL_L = 23.7;
var FIDS_ROWPAL_STEP = 9;
var FIDS_ROWPAL_MIN_C = 12;
var FIDS_ROWPAL_MIN_RED_DE = 60;
var FIDS_ROWPAL_SLATE = '#262D36';
var FIDS_ROWPAL_MIN_SLATE_DE = 6;
var FIDS_ROWPAL_INK = 7;
var FIDS_ROWPAL_REDS = ['#A50D24', '#D42341', '#A61B2B', '#DA3544', '#C8102E'];
var FIDS_ROWSET_WAYS = ['match', 'complement', 'accent', 'one', 'own'];
var FIDS_ROWSET_DARK = '#0b1b2c';
function _fidsRelLum(c) {
  var r = 0, g = 0, b = 0, s = String(c || '').trim();
  var m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s);
  if (m) {
    var h = m[1];
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    r = parseInt(h.slice(0, 2), 16); g = parseInt(h.slice(2, 4), 16); b = parseInt(h.slice(4, 6), 16);
  } else {
    var n = s.match(/[\d.]+/g);
    if (!n || n.length < 3) return null;          // unparseable → caller keeps the colour
    r = +n[0]; g = +n[1]; b = +n[2];
  }
  var f = [r, g, b].map(function (v) {
    v = v / 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2];
}
function _fidsContrast(a, b) {
  var la = _fidsRelLum(a), lb = _fidsRelLum(b);
  if (la === null || lb === null) return null;
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
function _fidsInk(fg, bg, floor) {
  var c = _fidsContrast(fg, bg);
  if (c === null || c >= (floor || 3)) return fg;   // honour the operator's pick
  var lb = _fidsRelLum(bg);
  return (lb !== null && lb > 0.45) ? '#111111' : '#ffffff';
}
function _fidsStatusInk(fg, bg, floor) {
  floor = floor || 4.5;
  var c = _fidsContrast(fg, bg);
  if (c === null || c >= floor) return fg;
  var m = /^#([0-9a-f]{6})$/i.exec(String(fg || '').trim());
  if (!m) return _fidsInk(fg, bg, floor);
  var rgb = [0, 2, 4].map(function (i) { return parseInt(m[1].slice(i, i + 2), 16); });
  var hex = function (t, to) {
    return '#' + rgb.map(function (v) {
      var x = Math.round(v + (to - v) * t);
      return (x < 16 ? '0' : '') + x.toString(16);
    }).join('');
  };
  for (var t = 0.05; t <= 1.0001; t += 0.05) {
    var dark = hex(t, 0), light = hex(t, 255);
    var cd = _fidsContrast(dark, bg), cl = _fidsContrast(light, bg);
    if (cd >= floor || cl >= floor) return cd >= cl ? dark : light;
  }
  return _fidsInk(fg, bg, floor);
}
function _rc2Rgb(hex) {
  var m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  return m ? [0, 2, 4].map(function (i) { return parseInt(m[1].slice(i, i + 2), 16); }) : null;
}
function _rc2Lin(v) { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
function _rc2DeltaE(h1, h2) {
  var lab = function (hex) {
    var c = _rc2Rgb(hex).map(_rc2Lin);
    var X = (0.4124 * c[0] + 0.3576 * c[1] + 0.1805 * c[2]) / 0.95047;
    var Y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    var Z = (0.0193 * c[0] + 0.1192 * c[1] + 0.9505 * c[2]) / 1.08883;
    var f = function (t) { return t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116; };
    return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))];
  };
  if (!_rc2Rgb(h1) || !_rc2Rgb(h2)) return Infinity;
  var p = lab(h1), q = lab(h2);
  return Math.sqrt(Math.pow(p[0] - q[0], 2) + Math.pow(p[1] - q[1], 2) + Math.pow(p[2] - q[2], 2));
}
function _rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  var mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  var h = 0, s = 0, l = (mx + mn) / 2;
  if (d) {
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    if (mx === r) h = ((g - b) / d + (g < b ? 6 : 0));
    else if (mx === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return [h, s, l];
}
function _relLum(r, g, b) {
  var f = function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function _hslToRgb(h, s, l) {
  h = ((h % 360) + 360) % 360;
  var c = (1 - Math.abs(2 * l - 1)) * s;
  var x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  var m = l - c / 2;
  var r = 0, g = 0, b = 0;
  if (h < 60) { r = c; g = x; }
  else if (h < 120) { r = x; g = c; }
  else if (h < 180) { g = c; b = x; }
  else if (h < 240) { g = x; b = c; }
  else if (h < 300) { r = x; b = c; }
  else { r = c; b = x; }
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}
function _deepen(c) {
  var hs = _rgbToHsl(c.r, c.g, c.b);
  var h = hs[0];
  var s = Math.min(1, hs[1] * 1.20 + 0.10);
  var l = hs[2];
  // Anything lighter than mid gets pulled most of the way back down; deeper
  // stops are left where they are so a genuinely dark navy stays navy.
  if (l > 0.50) l = 0.50 + (l - 0.50) * 0.32;
  var rgb = _hslToRgb(h, s, l);
  return { r: rgb[0], g: rgb[1], b: rgb[2], h: h, s: s, l: l, lum: _relLum(rgb[0], rgb[1], rgb[2]) };
}
function _hex(r, g, b) {
  return '#' + [r, g, b].map(function (v) {
    return Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  }).join('');
}
function _orderBandColours(cands) {
  if (cands.length < 2) return cands;
  var sorted = cands.slice().sort(function (a, b) { return a.lum - b.lum; });
  var anchor = sorted[0];
  var rest = cands.filter(function (c) { return c !== anchor; });
  rest.sort(function (a, b) {
    var da = (anchor.h - a.h + 360) % 360;
    var db = (anchor.h - b.h + 360) % 360;
    return da - db;
  });
  return [anchor].concat(rest);
}
function _svgDeclaredPalette(txt) {
  var out = [], seen = {};
  var re = /(?:fill|stop-color|stroke)\s*[:=]\s*["']?\s*(#[0-9a-fA-F]{6}|#[0-9a-fA-F]{3}|rgb\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*\))/g;
  var m;
  while ((m = re.exec(txt))) {
    var raw = m[1], r, g, b;
    if (raw.charAt(0) === '#') {
      var h = raw.slice(1);
      if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
      r = parseInt(h.slice(0, 2), 16); g = parseInt(h.slice(2, 4), 16); b = parseInt(h.slice(4, 6), 16);
    } else {
      var p = raw.replace(/[^0-9,]/g, '').split(',');
      r = +p[0]; g = +p[1]; b = +p[2];
    }
    if (!isFinite(r) || !isFinite(g) || !isFinite(b)) continue;
    var hsl = _rgbToHsl(r, g, b);
    if (hsl[1] < 0.22) continue;
    if (hsl[2] > 0.90 || hsl[2] < 0.12) continue;
    var key = r + ',' + g + ',' + b;
    if (seen[key]) continue;
    seen[key] = 1;
    out.push({ r: r, g: g, b: b, h: hsl[0], s: hsl[1], l: hsl[2], lum: _relLum(r, g, b) });
  }
  return out;
}
function _fidsSilkPainted(r, g, b) {
  var f = function (c) { return c + _FIDS_SILK_LIFT * (1 - c / 255); };
  return [f(r), f(g), f(b)];
}
function _fidsBandEnd(hex) {
  try {
    var m = /^#([0-9a-f]{6})$/i.exec(String(hex || '').trim());
    if (!m) return hex;
    var r = parseInt(m[1].slice(0, 2), 16), g = parseInt(m[1].slice(2, 4), 16), b = parseInt(m[1].slice(4, 6), 16);
    for (var k = 0; k < 80; k++) {
      // judged on the colour as it will be written, after rounding
      var p = _fidsSilkPainted(Math.round(r), Math.round(g), Math.round(b));
      if (1.05 / (_relLum(p[0], p[1], p[2]) + 0.05) >= _FIDS_BAND_END_CR) break;
      r *= 0.95; g *= 0.95; b *= 0.95;
    }
    return _hex(r, g, b);
  } catch (e) { return hex; }
}
function _fidsRowPalLab(hex) {
  var c = _rc2Rgb(hex);
  if (!c) return null;
  c = c.map(_rc2Lin);
  var X = (0.4124 * c[0] + 0.3576 * c[1] + 0.1805 * c[2]) / 0.95047;
  var Y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  var Z = (0.0193 * c[0] + 0.1192 * c[1] + 0.9505 * c[2]) / 1.08883;
  var f = function (t) { return t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116; };
  var L = 116 * f(Y) - 16, a = 500 * (f(X) - f(Y)), b = 200 * (f(Y) - f(Z));
  return [L, a, b, Math.sqrt(a * a + b * b)];
}
function _fidsRowPalShade(hex, L) {
  var c = _rc2Rgb(hex);
  if (!c) return '';
  var mx = Math.max(c[0], c[1], c[2]);
  if (!mx) return '';
  var lo = 0, hi = 255 / mx;
  for (var i = 0; i < 30; i++) {
    var k = (lo + hi) / 2;
    var t = _fidsRowPalLab(_hex(c[0] * k, c[1] * k, c[2] * k));
    if (t && t[0] > L) hi = k; else lo = k;
  }
  return _hex(c[0] * lo, c[1] * lo, c[2] * lo);
}
function _fidsRowPalRefusal(hex) {
  var hi = _fidsRowPalShade(hex, FIDS_ROWPAL_L);
  var lo = _fidsRowPalShade(hex, FIDS_ROWPAL_L - FIDS_ROWPAL_STEP);
  var src = _fidsRowPalLab(hex), a = _fidsRowPalLab(hi), b = _fidsRowPalLab(lo);
  if (!src || !a || !b) return 'grey';
  // C* 12 in the logo colour and on the lighter stripe
  if (src[3] < FIDS_ROWPAL_MIN_C || a[3] < FIDS_ROWPAL_MIN_C) return 'grey';
  // the darker stripe off the slate of a past flight: a muted steel blue
  // lands on it, a turquoise or a teal keeps its colour there though its
  // chroma falls under C* 12
  if (_rc2DeltaE(lo, FIDS_ROWPAL_SLATE) < FIDS_ROWPAL_MIN_SLATE_DE) return 'grey';
  var rgb = _rc2Rgb(hi);
  var h = _rgbToHsl(rgb[0], rgb[1], rgb[2])[0];
  if (h >= 340 || h < 95) return 'warm';
  for (var i = 0; i < FIDS_ROWPAL_REDS.length; i++) {
    if (_rc2DeltaE(hi, FIDS_ROWPAL_REDS[i]) < FIDS_ROWPAL_MIN_RED_DE
        || _rc2DeltaE(lo, FIDS_ROWPAL_REDS[i]) < FIDS_ROWPAL_MIN_RED_DE) return 'red';
  }
  return '';
}
function _fidsRowPalHead(hex) {
  var c = _rc2Rgb(_fidsBandEnd(hex));
  if (!c) return '';
  var r = c[0], g = c[1], b = c[2];
  for (var i = 0; i < 80 && _fidsContrast('#ffffff', _hex(r, g, b)) < FIDS_ROWPAL_INK; i++) {
    r *= 0.95; g *= 0.95; b *= 0.95;
  }
  return _hex(r, g, b);
}
function _fidsRowPalPlan(pal) {
  if (!pal || pal.length < 4) return null;
  var order = [0, 3, 1, 2], main = '', held = '', why = '';
  for (var i = 0; i < order.length && !main; i++) {
    var r = _fidsRowPalRefusal(pal[order[i]]);
    if (!r) main = String(pal[order[i]]).toLowerCase();
    else if (r !== 'grey') { why = 'status'; if (!held) held = String(pal[order[i]]).toLowerCase(); }
    else if (!why) why = 'grey';
  }
  if (!main) {
    var head0 = held ? _fidsRowPalHead(held) : '';
    return head0 ? { rows: false, main: '', held: held, head: head0, why: why } : null;
  }
  var even = _fidsRowPalShade(main, FIDS_ROWPAL_L);
  var odd = _fidsRowPalShade(main, FIDS_ROWPAL_L - FIDS_ROWPAL_STEP);
  var head = _fidsRowPalHead(main);
  // the light inks have the least room on the lighter ground
  var g = (_fidsRelLum(even) >= _fidsRelLum(odd)) ? even : odd;
  return {
    rows: true, main: main, why: why, odd: odd, even: even, head: head,
    amber: _fidsStatusInk('#FFB000', g, FIDS_ROWPAL_INK),
    green: _fidsStatusInk('#2FD467', g, FIDS_ROWPAL_INK),
    rev: _fidsStatusInk('#ffae42', g, FIDS_ROWPAL_INK)
  };
}
function _fidsRowSetOf(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v) || FIDS_ROWSET_WAYS.indexOf(v.way) < 0) return null;
  var own = v.way === 'own', logo = !own && v.way !== 'one';
  var names = ['way', 'option'].concat(own ? [] : ['from'], logo ? ['logo'] : [], ['odd', 'even', 'head', 'words', 'touch', 'touch2', 'line']);
  var colour = function (c) { return typeof c === 'string' && /^#[0-9a-f]{6}$/.test(c); };
  if (!Object.keys(v).every(function (k) { return names.indexOf(k) >= 0; })) return null;
  if (typeof v.option !== 'string' || !/^[a-z-]{1,24}$/.test(v.option)) return null;
  if (!own && !colour(v.from)) return null;
  if (logo && !(typeof v.logo === 'string' && v.logo.length <= 500 && /^[^\s\x22\x27<>\\]+$/.test(v.logo))) return null;
  if (![v.odd, v.even, v.head, v.words].every(colour)) return null;
  if (![v.touch, v.touch2].every(function (c) { return c === '' || colour(c); })) return null;
  if (!Array.isArray(v.line) || v.line.length > 4 || !v.line.every(colour)) return null;
  return v;
}
function _fidsOkOf(hex) {
  var c = _rc2Rgb(hex).map(_rc2Lin);
  var l = Math.cbrt(0.4122214708 * c[0] + 0.5363325363 * c[1] + 0.0514459929 * c[2]);
  var m = Math.cbrt(0.2119034982 * c[0] + 0.6806995451 * c[1] + 0.1073969566 * c[2]);
  var s = Math.cbrt(0.0883024619 * c[0] + 0.2817188376 * c[1] + 0.6299787005 * c[2]);
  var a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, b = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.sqrt(a * a + b * b), Math.atan2(b, a)];
}
function _fidsOkHex(L, C, h) {
  var at = function (k) {
    var a = k * Math.cos(h), b = k * Math.sin(h);
    var l = Math.pow(L + 0.3963377774 * a + 0.2158037573 * b, 3), m = Math.pow(L - 0.1055613458 * a - 0.0638541728 * b, 3), s = Math.pow(L - 0.0894841775 * a - 1.291485548 * b, 3);
    return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  };
  var c = at(C);
  while (C > 0 && c.some(function (v) { return v < -0.0005 || v > 1.0005; })) { C -= 0.004; c = at(Math.max(C, 0)); }
  c = c.map(function (v) { v = Math.min(1, Math.max(0, v)); return 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055); });
  return _hex(c[0], c[1], c[2]);
}
function _fidsRowSetInk(words, ground) {
  if (words && _fidsContrast(words, ground) >= 4.5) return words;
  var w = _fidsContrast('#ffffff', ground);
  return _fidsStatusInk(w >= 4.5 || w > _fidsContrast(FIDS_ROWSET_DARK, ground) ? '#ffffff' : FIDS_ROWSET_DARK, ground);
}
function _fidsRowSetCode(ground) {
  var o = _fidsOkOf(ground), w = _fidsContrast('#ffffff', ground);
  var light = w >= 4.5 || w > _fidsContrast(FIDS_ROWSET_DARK, ground);
  return _fidsStatusInk(_fidsOkHex(light ? 0.87 : 0.36, Math.min(o[1] + 0.03, 0.09), o[2]), ground);
}
function _fidsRowSetTouch(colour, ground) {
  var o = _fidsOkOf(colour), L = Math.min(0.98, Math.max(0.06, o[0])), C = o[1], up = _fidsRelLum(ground) < 0.2;
  for (;;) {
    var l = L, h = _fidsOkHex(l, C, o[2]);
    while (_fidsContrast(h, ground) < 4.6 && l > 0.05 && l < 0.99) { l += up ? 0.01 : -0.01; h = _fidsOkHex(l, C, o[2]); }
    var c = _rc2Rgb(h), hue = _rgbToHsl(c[0], c[1], c[2])[0];
    if (C < 0.03 || !(_fidsOkOf(h)[1] > 0.13 && (hue > 342 || hue < 14))) return _fidsStatusInk(h, ground);
    C -= 0.01;
  }
}
function _fidsRowSetPlan(set) {
  var on = [set.odd, set.even].map(function (g) {
    var words = _fidsRowSetInk(set.words, g);
    var toward = function (t) { var a = _rc2Rgb(words), b = _rc2Rgb(g); return _hex(a[0] * t + b[0] * (1 - t), a[1] * t + b[1] * (1 - t), a[2] * t + b[2] * (1 - t)); };
    var pick = function (bright, deep) { return _fidsStatusInk(_fidsContrast(bright, g) >= _fidsContrast(deep, g) ? bright : deep, g); };
    return {
      words: words, old: _fidsStatusInk(toward(0.75), g), dash: toward(0.45),
      code: set.touch ? _fidsRowSetTouch(set.touch, g) : _fidsRowSetCode(g),
      gate: set.touch2 ? _fidsRowSetTouch(set.touch2, g) : words,
      amber: pick('#FFB000', '#A66F00'), green: pick('#2FD467', '#0C7337'), rev: pick('#ffae42', '#A66F00'),
      art: _fidsRelLum(_fidsRowSetInk('', g)) > _fidsRelLum(g) ? 'light' : 'dark'
    };
  });
  return { odd: set.odd, even: set.even, head: set.head, titles: set.touch ? _fidsRowSetTouch(set.touch, set.head) : _fidsRowSetInk('', set.head), edge: set.touch2, line: set.line, on: on };
}
// ── end of the copy ─────────────────────────────────────────────────────────

  function hexOf(c) { return _hex(c.r, c.g, c.b); }
  function tooClose(a, b) {
    var dr = a.r - b.r, dg = a.g - b.g, db = a.b - b.b;
    return Math.sqrt(2 * dr * dr + 4 * dg * dg + 3 * db * db) < 80;
  }
  /** The first few that look different from each other, in their order. */
  function distinct(list, most) {
    var out = [];
    list.forEach(function (c) { if (out.length < most && !out.some(function (o) { return tooClose(c, o); })) out.push(c); });
    return out;
  }
  /** The last colour of the band, dark enough for the white time on it. */
  function tailDown(c, limit, step, tries) {
    for (var i = 0; _relLum(c.r, c.g, c.b) > limit && i < tries; i++) c = { r: c.r * step, g: c.g * step, b: c.b * step };
    return c;
  }
  /** A drawn logo (SVG) says its colours itself. Two to four of them are the
   *  band as they are; { band, colours }, each null when the picture has to
   *  be looked at instead. */
  function fromSvg(text) {
    var said = _svgDeclaredPalette(text), each = distinct(said, 7), band = null;
    if (said.length >= 2 && said.length <= 4) {
      band = _orderBandColours(said).slice(0, 4);
      while (band.length < 4) band.push(band[band.length - 1]);
      band[3] = tailDown(band[3], 0.115, 0.9, 18);
    }
    return { band: band && band.map(hexOf), colours: said.length >= 2 && each.length <= 6 ? each.map(hexOf) : null };
  }
  /** A logo as 72 by 72 points (the four bytes of each): the same two things
   *  by the room each colour takes. A logo of greys only gives one grey, and
   *  no band; one with nothing in it gives null. */
  function fromPoints(d) {
    var buckets = {}, inked = 0, sum = 0;
    for (var i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 200) continue;
      var r = d[i], g = d[i + 1], b = d[i + 2], hsl = _rgbToHsl(r, g, b);
      if (hsl[2] <= 0.90) { inked++; sum += (r + g + b) / 3; }
      // the paper and the ink of the words are not brand colours
      if (hsl[1] < 0.22 || hsl[2] > 0.90 || hsl[2] < 0.12) continue;
      var key = Math.round(hsl[0] / 18) + '|' + Math.round(hsl[2] * 8), bk = buckets[key] || (buckets[key] = { n: 0, r: 0, g: 0, b: 0 });
      bk.n++; bk.r += r; bk.g += g; bk.b += b;
    }
    var list = Object.keys(buckets).map(function (k) {
      var bk = buckets[k], c = { n: bk.n, r: bk.r / bk.n, g: bk.g / bk.n, b: bk.b / bk.n }, hsl = _rgbToHsl(c.r, c.g, c.b);
      c.h = hsl[0]; c.s = hsl[1]; c.l = hsl[2]; c.lum = _relLum(c.r, c.g, c.b);
      return c;
    }).filter(function (c) { return c.n >= 6; });
    list.sort(function (a, b) { return (b.n * (0.5 + b.s)) - (a.n * (0.5 + a.s)); });
    var each = distinct(list, 6);
    if (!each.length) { var v = Math.round(sum / inked); return inked ? { band: null, colours: [_hex(v, v, v)] } : null; }
    return { band: bandOf(each.slice(0, 4)), colours: each.map(hexOf) };
  }
  /** One to four colours as the four of the band: the gaps are shades and tints of them. */
  function bandOf(p) {
    var made = function (r, g, b) { var hs = _rgbToHsl(r, g, b); return { r: r, g: g, b: b, h: hs[0], s: hs[1], l: hs[2], lum: _relLum(r, g, b) }; };
    var shade = function (c, f) { return { r: c.r * f, g: c.g * f, b: c.b * f, h: c.h, s: c.s, l: c.l * f, lum: _relLum(c.r * f, c.g * f, c.b * f) }; };
    var tint = function (c, f) { var m = function (v) { return v + (255 - v) * f; }; return made(m(c.r), m(c.g), m(c.b)); };
    if (p.length === 1) p = [shade(p[0], 0.62), p[0], tint(p[0], 0.45), shade(p[0], 0.80)];
    else if (p.length === 2) p = [shade(p[0], 0.70), p[0], p[1], shade(p[1], 0.82)];
    else if (p.length === 3) p = [p[0], p[1], p[2], shade(p[2], 0.80)];
    p = _orderBandColours(p.map(_deepen)).slice(0, 4);
    p[3] = tailDown(p[3], 0.175, 0.88, 12);
    return p.map(hexOf);
  }

  /** Reads the logo at `address`, which must be one a page may look into (the
   *  /logoimg address of the boards). Answers { colours, band } or null. `page`
   *  is the window: what fetches and what draws is its own. */
  function readLogo(address, isSvg, page, waitMs) {
    return new Promise(function (answer) {
      var late = page.setTimeout(function () { answer(null); }, waitMs || 8000);
      var done = function (a) { page.clearTimeout(late); answer(a); };
      var svg = { band: null, colours: null };
      var said = !isSvg ? Promise.resolve() : Promise.resolve().then(function () { return page.fetch(address, { cache: 'force-cache' }); })
        .then(function (r) { return r.ok ? r.text() : ''; })
        .then(function (text) { svg = fromSvg(text); }).then(null, function () {});
      said.then(function () {
        if (svg.band && svg.colours) { done(svg); return; }
        var img = new page.Image();
        img.crossOrigin = 'anonymous';
        img.onerror = function () { done(null); };
        img.onload = function () {
          try {
            var sheet = page.document.createElement('canvas'), N = 72;
            sheet.width = N; sheet.height = N;
            var cx = sheet.getContext('2d', { willReadFrequently: true });
            cx.drawImage(img, 0, 0, N, N);
            var seen = fromPoints(cx.getImageData(0, 0, N, N).data);
            done(seen && { band: svg.band || seen.band, colours: svg.colours || seen.colours });
          } catch (e) { done(null); }
        };
        img.src = address;
      }).then(null, function () { done(null); });
    });
  }

  return {
    USUAL: USUAL, NAMES: WAY_NAMES, ways: ways, record: record, ownRecord: ownRecord, lookAddress: lookAddress,
    // a stored set when it is of the shape the boards take, else null; and what they paint of it
    kept: _fidsRowSetOf, painted: _fidsRowSetPlan,
    ink: ink, contrast: contrast, deep: deep, hue: hue, toLch: toLch, apart: apart,
    name: name, inside: inside, place: place, at: at, isRed: isRed, statusLike: statusLike,
    readLogo: readLogo, fromSvg: fromSvg, fromPoints: fromPoints,
    // the band as it is painted, and what the older choice (rowPalette) makes of those four
    bandEnds: function (p) { return [_fidsBandEnd(p[0]), p[1], p[2], _fidsBandEnd(p[3])]; },
    logoRows: _fidsRowPalPlan
  };
});
