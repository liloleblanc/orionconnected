// THE COLOURS OF AN AIRPORT, READ OUT OF ITS LOGO, AND THE LIGHT BEHIND IT.
//
// The flight list wears the colours of the airport's logo: its band, and the
// rows where the airport chose so (settings: Row colours), with a light middle
// as wide as the logo. A finished set of row colours picked there is read and
// painted by the same code too. The check-in screens (js/studio-render.js) wear the
// same. They do not load fids-core.js, which is far too big for that, so the
// functions that decide it are here, COPIED LETTER FOR LETTER from
// fids-core.js, where their reasons are written. Change them there, then here:
// tests/airport-colours.test.js holds the two equal.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.OrionAirportColours = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

// ── copied from fids-core.js ────────────────────────────────────────────────
var _FIDS_BAND_PAD = 12;
var _FIDS_BAND_FADE = 8;
var _FIDS_BAND_END_CR = 5.6;
var _FIDS_SILK_LIFT = 36;
var _bandPaletteBusy = {};
var _bandPaletteWaiting = {};
var FIDS_ROWPAL_L = 23.7;
var FIDS_ROWPAL_STEP = 9;
var FIDS_ROWPAL_MIN_C = 12;
var FIDS_ROWPAL_MIN_RED_DE = 60;
var FIDS_ROWPAL_SLATE = '#262D36';
var FIDS_ROWPAL_MIN_SLATE_DE = 6;
var FIDS_ROWPAL_INK = 7;
var FIDS_ROWPAL_REDS = ['#A50D24', '#D42341', '#A61B2B', '#DA3544', '#C8102E'];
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
function _extractLogoPalette(logoUrl, cb) {
  try {
    if (!logoUrl) return cb(null);
    var src = logoUrl;
    try {
      var lu = new URL(logoUrl, location.href);
      if (lu.origin !== location.origin) src = '/logoimg?u=' + encodeURIComponent(lu.toString());
    } catch (e) {}
    var img = new Image();
    img.crossOrigin = 'anonymous';
    var done = false;
    var finish = function (v) { if (!done) { done = true; cb(v); } };
    // Vector logos get read, not sampled. Two-to-four declared brand colours
    // ARE the palette — no area ranking to do, no deepening, no tail-shading:
    // every one of those steps exists to rescue a guess, and there is nothing
    // to guess at here. More than four (illustrative marks, gradients) still
    // go down the pixel path, where painted area decides which four matter.
    if (/\.svg(\?|#|$)/i.test(logoUrl)) {
      try {
        fetch(src, { cache: 'force-cache' })
          .then(function (r) { return r.ok ? r.text() : null; })
          .then(function (txt) {
            if (done) return;
            var decl = txt ? _svgDeclaredPalette(txt) : [];
            if (decl.length >= 2 && decl.length <= 4) {
              var ord = _orderBandColours(decl).slice(0, 4);
              while (ord.length < 4) ord.push(ord[ord.length - 1]);
              // The clock sits on the tail. Tampa's red carries white at
              // 5.17:1 and is left exactly as the logo draws it; an airport
              // whose last colour is a pale yellow would not, so that one
              // gets deepened until it can. Nothing else is touched.
              // 0.183 is the bare-colour threshold for white at 4.5:1, but the
              // band is not bare — the silk sheen sits over it at overlay .80
              // and LIFTS it. Orlando's gold tail passes at #a26600 (lum .172)
              // and then paints as (207,160,35): white on that measures
              // 2.36:1, under the floor even for the 44px clock. Red tails
              // survive the sheen; warm light ones do not. 0.115 leaves the
              // painted band dark enough that white still clears after the
              // sheen has had its way.
              var t = ord[3], tg = 0;
              while (_relLum(t.r, t.g, t.b) > 0.115 && tg++ < 18) {
                t = { r: t.r * 0.9, g: t.g * 0.9, b: t.b * 0.9 };
              }
              ord[3] = t;
              finish(ord.map(function (c) { return _hex(c.r, c.g, c.b); }));
            }
          })
          .catch(function () {});
      } catch (e) {}
    }
    setTimeout(function () { finish(null); }, 6000);
    img.onerror = function () { finish(null); };
    img.onload = function () {
      try {
        var N = 72;
        var cv = document.createElement('canvas');
        cv.width = N; cv.height = N;
        var cx = cv.getContext('2d', { willReadFrequently: true });
        cx.drawImage(img, 0, 0, N, N);
        var d = cx.getImageData(0, 0, N, N).data;
        // Bucket by coarse hue+lightness so anti-aliased edges collapse into
        // the solid colour they came from instead of inventing new ones.
        var buckets = {};
        for (var i = 0; i < d.length; i += 4) {
          var a = d[i + 3];
          if (a < 200) continue;
          var r = d[i], g = d[i + 1], b = d[i + 2];
          var hsl = _rgbToHsl(r, g, b);
          // Skip the paper and the ink: near-white backgrounds and the
          // near-black used for wordmark type are not brand colours.
          if (hsl[1] < 0.22) continue;
          if (hsl[2] > 0.90 || hsl[2] < 0.12) continue;
          var key = Math.round(hsl[0] / 18) + '|' + Math.round(hsl[2] * 8);
          var bk = buckets[key] || (buckets[key] = { n: 0, r: 0, g: 0, b: 0 });
          bk.n++; bk.r += r; bk.g += g; bk.b += b;
        }
        var list = Object.keys(buckets).map(function (k) {
          var bk = buckets[k];
          var r = bk.r / bk.n, g = bk.g / bk.n, b = bk.b / bk.n;
          var hsl = _rgbToHsl(r, g, b);
          return { n: bk.n, r: r, g: g, b: b, h: hsl[0], s: hsl[1], l: hsl[2], lum: _relLum(r, g, b) };
        }).filter(function (c) { return c.n >= 6; });
        // Rank by area, but weighted toward saturation — a logo's solid brand
        // colour should beat the larger drift of anti-aliased edge pixels
        // around it, which are the same hue washed out.
        list.sort(function (a, b) { return (b.n * (0.5 + b.s)) - (a.n * (0.5 + a.s)); });
        // Keep only colours visibly different from the ones already taken.
        // Hue-and-lightness was the wrong test for this: Tampa's deep blue
        // and light blue are 17 degrees apart and read as two obviously
        // different colours, while its red and the anti-aliased pink around
        // it share a hue exactly. Perceptual distance separates both cases
        // correctly — the blues land ~150 apart, the reds ~73.
        var dist = function (a, b) {
          var dr = a.r - b.r, dg = a.g - b.g, db = a.b - b.b;
          return Math.sqrt(2 * dr * dr + 4 * dg * dg + 3 * db * db);
        };
        var picked = [];
        for (var j = 0; j < list.length && picked.length < 4; j++) {
          var c = list[j], ok = true;
          for (var k2 = 0; k2 < picked.length; k2++) {
            if (dist(c, picked[k2]) < 80) { ok = false; break; }
          }
          if (ok) picked.push(c);
        }
        if (!picked.length) return finish(null);
        // Plenty of logos are one or two colours. Repeating a stop would just
        // flatten the band, so the gaps are filled with shades and tints of
        // the colours the airport actually uses — still its own palette, just
        // given somewhere to travel.
        var shade = function (c, f) {
          return { r: c.r * f, g: c.g * f, b: c.b * f,
                   h: c.h, s: c.s, l: c.l * f, lum: _relLum(c.r * f, c.g * f, c.b * f) };
        };
        var tint = function (c, f) {
          var m = function (v) { return v + (255 - v) * f; };
          var r = m(c.r), g = m(c.g), b = m(c.b);
          var hs = _rgbToHsl(r, g, b);
          return { r: r, g: g, b: b, h: hs[0], s: hs[1], l: hs[2], lum: _relLum(r, g, b) };
        };
        if (picked.length === 1) {
          var base = picked[0];
          picked = [shade(base, 0.62), base, tint(base, 0.45), shade(base, 0.80)];
        } else if (picked.length === 2) {
          picked = [shade(picked[0], 0.70), picked[0], picked[1], shade(picked[1], 0.82)];
        } else if (picked.length === 3) {
          picked = [picked[0], picked[1], picked[2], shade(picked[2], 0.80)];
        }
        picked = picked.map(_deepen);
        var ordered = _orderBandColours(picked).slice(0, 4);
        // The clock sits on the tail. If that colour is too light to carry
        // white text, deepen it until it can — every other stop is untouched.
        var tail = ordered[3];
        var guard = 0;
        while (_relLum(tail.r, tail.g, tail.b) > 0.175 && guard++ < 12) {
          tail = { r: tail.r * 0.88, g: tail.g * 0.88, b: tail.b * 0.88 };
        }
        ordered[3] = tail;
        finish(ordered.map(function (c) { return _hex(c.r, c.g, c.b); }));
      } catch (e) { finish(null); }
    };
    img.src = src;
  } catch (e) { cb(null); }
}
function _fidsBandStops(g) {
  try {
    if (!g || !g.left || !g.right || !g.left.length || !g.right.length) return null;
    var A = ((g.angle == null) ? 100 : g.angle) * Math.PI / 180;
    var sx = Math.sin(A), sy = -Math.cos(A);
    var L = Math.abs(g.W * sx) + Math.abs(g.H * sy);
    if (!(L > 0)) return null;
    var pad = (g.pad == null) ? _FIDS_BAND_PAD : g.pad;
    var fade = ((g.fade == null) ? _FIDS_BAND_FADE : g.fade) / L;
    var t = function (x, y) { return ((x - g.W / 2) * sx + (y - g.H / 2) * sy) / L + 0.5; };
    var ext = function (rs, p, hi) {
      var v = hi ? -1e9 : 1e9;
      for (var i = 0; i < rs.length; i++) {
        var r = rs[i], qs = [t(r.l - p, r.t), t(r.r + p, r.t), t(r.l - p, r.b), t(r.r + p, r.b)];
        for (var j = 0; j < 4; j++) v = hi ? Math.max(v, qs[j]) : Math.min(v, qs[j]);
      }
      return v;
    };
    // the words come this close to the centre (the nearer side sets both) ...
    var words = Math.min(0.5 - ext(g.left, 0, true), ext(g.right, 0, false) - 0.5);
    // ... and the mark reaches this far from it (the farther side sets both)
    var mark = (g.mark && g.mark.length) ? Math.max(0.5 - ext(g.mark, 0, false), ext(g.mark, 0, true) - 0.5) : 0.05;
    if (!(words > fade)) return null;
    mark = Math.min(mark, words);
    var room = words - mark;
    var p = Math.max(0, Math.min(pad / L, (room - fade) / 2));   // clearance gives way before the fade does
    var dS = words - p, dW = mark + p;
    if (dS - dW < fade) {                                        // no room left: a crisp edge between the two
      var mid = (words + mark) / 2;
      dS = mid + fade / 2; dW = Math.max(0, mid - fade / 2);
    }
    var pc = function (v) { return Math.round(v * 10000) / 100; };   // percent, to 0.17px
    return {
      s1: pc(0.5 - dS), m1: pc(0.5 - (dS + dW) / 2), w1: pc(0.5 - dW),
      w2: pc(0.5 + dW), m2: pc(0.5 + (dS + dW) / 2), s2: pc(0.5 + dS)
    };
  } catch (e) { return null; }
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
function _fidsLogoPaletteCached(ap, logo) {
  try {
    var cached = JSON.parse(localStorage.getItem('fids_logo_palette3_' + ap) || 'null');
    if (cached && cached.url === logo && cached.pal && cached.pal.length === 4) return cached.pal;
  } catch (e) {}
  return null;
}
function _fidsLogoPaletteRead(ap, logo, cb) {
  (_bandPaletteWaiting[ap] = _bandPaletteWaiting[ap] || []).push(cb);
  if (_bandPaletteBusy[ap]) return;
  _bandPaletteBusy[ap] = 1;
  _extractLogoPalette(logo, function (pal) {
    _bandPaletteBusy[ap] = 0;
    if (pal) { try { localStorage.setItem('fids_logo_palette3_' + ap, JSON.stringify({ url: logo, pal: pal })); } catch (e3) {} }
    var waiting = _bandPaletteWaiting[ap] || [];
    _bandPaletteWaiting[ap] = [];
    for (var i = 0; i < waiting.length; i++) { try { waiting[i](pal, logo); } catch (e4) {} }
  });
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
var FIDS_ROWSET_WAYS = ['match', 'complement', 'accent', 'one', 'own'];
var FIDS_ROWSET_DARK = '#0b1b2c';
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

  return {
    // the four colours of a logo (as the boards keep them in this browser, or
    // null), and the reading of them: cb gets the four, or null
    kept: _fidsLogoPaletteCached,
    read: _fidsLogoPaletteRead,
    // the ends of the band, deep enough for white words on the silk
    band: function (palette) { return [_fidsBandEnd(palette[0]), palette[1], palette[2], _fidsBandEnd(palette[3])]; },
    // the colours of the rows and of the column titles
    rows: _fidsRowPalPlan,
    // the finished set of colours an airport picked for its rows: the record
    // when it is of the right shape, else null; and what it paints
    set: _fidsRowSetOf,
    painted: _fidsRowSetPlan,
    // where the band is dark, where it turns and where it is light, in percent
    stops: _fidsBandStops
  };
});
