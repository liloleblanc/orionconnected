'use strict';
// WHY THIS EXISTS
//
// v24199. ONE HEIGHT FOR EVERY LOGO IN A LIST.
// Asked: the logos must be one size, as the type is; some airlines and some
// institutions were drawn bigger than others, and that reads as a preference.
// Wherever the logos of several companies stand one under another (the rows of
// the departures and arrivals boards, the lines of every bags board, the phone
// list and its bags cards, the cards of the phone app, the hotel lists, the
// flight lists of a designed screen) every logo had a height of its own: tables
// by carrier in four stylesheets (WestJet 30px, Porter 28px, Air Canada 17px...),
// a bigger emblem square for four carriers, a two-line lockup drawn twice as tall
// on the belt, a backstop that shrank the widest mark of the board alone, a line
// of the bags hall taken down alone, a bigger cell for some hotels.
//
// Now every logo of a list is ONE height, the size of the text of the list (rule
// 1: a logo is never smaller than the text beside it), and a logo too wide for
// its room takes every logo of its list down by the same factor, never itself
// alone (_logoListK and its callers in fids-core.js; logos() in the hotel lists;
// listFit in the app).
//
// This file holds the stylesheets and the scripts to that, and draws a board in a
// stand-in page: the real stylesheets give each wordmark of the rows its height,
// the real board script fits them, and two carriers of one board come out the
// same height.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const A = require('../scripts/logo-aspect/aspect.js');

const ROOT = path.resolve(__dirname, '..');
const FC = path.join(ROOT, 'fids-current');
const read = (p) => fs.readFileSync(path.join(FC, p), 'utf8');
const CORE = read('js/fids-core.js');
const HOTEL = read('js/hotel-list-card.js');
const TEMPLATE = read('js/template-renderer.js');
const APP = read('app.html');
const noComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));

// ── a small reader of stylesheets: every rule, with the media query it sits in ──
function rulesOf(css) {
  const src = noComments(css);
  const out = [];
  let order = 0;
  (function walk(from, to, media) {
    let i = from, start = from;
    while (i < to) {
      const c = src[i];
      if (c === '"' || c === "'") { i = src.indexOf(c, i + 1) + 1 || to; continue; }
      if (c === ';' ) { start = i + 1; i++; continue; }
      if (c === '}') { start = i + 1; i++; continue; }
      if (c === '{') {
        const prelude = src.slice(start, i).trim();
        let d = 0, j = i;
        for (; j < to; j++) { if (src[j] === '{') d++; else if (src[j] === '}' && --d === 0) break; }
        if (prelude.startsWith('@media')) walk(i + 1, j, prelude);
        else if (!prelude.startsWith('@')) out.push({ sel: prelude, body: src.slice(i + 1, j), media, line: src.slice(0, i).split('\n').length, order: order++ });
        i = j + 1; start = i; continue;
      }
      i++;
    }
  })(0, src.length, '');
  return out;
}
// the selectors of a list, split at the top level (not inside :not(), :is() or :has())
function selectorsOf(list) {
  const out = []; let d = 0, s = 0;
  for (let i = 0; i < list.length; i++) {
    if (list[i] === '(') d++; else if (list[i] === ')') d--;
    else if (list[i] === ',' && d === 0) { out.push(list.slice(s, i).trim()); s = i + 1; }
  }
  out.push(list.slice(s).trim());
  return out.filter(Boolean);
}
function declsOf(body) {
  return body.split(';').map((d) => d.trim()).filter(Boolean).map((d) => {
    const k = d.indexOf(':');
    const v = d.slice(k + 1).trim();
    return { prop: d.slice(0, k).trim(), value: v.replace(/\s*!important\s*$/, ''), important: /!important\s*$/.test(v) };
  });
}

const CSS_FILES = fs.readdirSync(path.join(FC, 'css')).filter((f) => f.endsWith('.css'));
const APP_CSS = (APP.match(/<style>([\s\S]*?)<\/style>/g) || []).join('\n').replace(/<\/?style>/g, '');

// ── 1. no company has a size of its own on a list ──────────────────────────
// the logo of a list, by its class, on every list surface
const LIST_LOGO = /\.(fids-airline-wordmark(?!-slot)|fids-airline-logo|fids-airline-lockup|airline-emblem|full-logo|bidsv2-airline-wordmark|bidsv2-airline-block|b3-wordmark|b3-tile|b5-wm|b5-emb|b5-temb|card-wordmark|card-logo|cc-logo-row|hlc-img|hl-logo|fl-logo|mb-logo|wm|tile)\b/;
// a qualifier that picks out one company or one file
const ONE_COMPANY = /\[data-code\s*=|\[src\s*[*^$]?=|\[alt\s*=|\[data-airline\s*=|\.hlc-img--fill|\.fill\b|\.wm-stacked/;
const SIZE = /^(height|width|max-height|max-width|min-height|min-width|--wm-h|--wm-k|transform|zoom|scale|flex-basis|flex)$/;

test('no list logo has a size of its own in any stylesheet: no rule picks out a company to size it', () => {
  const found = [];
  const scan = (name, css) => {
    for (const r of rulesOf(css)) {
      for (const s of selectorsOf(r.sel)) {
        if (!LIST_LOGO.test(s) || !ONE_COMPANY.test(s)) continue;
        // the brand of the flight page of the app is one company alone (not a list)
        if (/\.dt-brand\b/.test(s)) continue;
        const sizes = declsOf(r.body).filter((d) => SIZE.test(d.prop));
        if (sizes.length) found.push(name + ':' + r.line + ' ' + s + ' { ' + sizes.map((d) => d.prop + ': ' + d.value).join('; ') + ' }');
      }
    }
  };
  for (const f of CSS_FILES) scan('css/' + f, read('css/' + f));
  scan('app.html', APP_CSS);
  assert.deepEqual(found, [], found.length + ' rules size a company of a list on its own:\n' + found.slice(0, 40).join('\n'));
});

test('no script gives a list logo a size of its own: no table, no stacked lockup, no backstop that caps one mark', () => {
  // the stacked lockup of the belt (a slot up to twice as tall for a two-line file)
  for (const t of ['_wmStackAttrs', '_wmStackOnLoad', '_wmLinesK', '_wmLineProfile', 'WM_STACK_MAX_K', '_WM_STACK_K', 'wm-stacked', '--wm-k']) {
    assert.ok(!CORE.includes(t), 'fids-core.js still has ' + t);
  }
  // the backstop that capped one wordmark of the board by itself
  assert.ok(!/dataset\.wmCap/.test(CORE), 'the per-mark cap of the board');
  assert.ok(!/img\.style\.setProperty\('height', maxH/.test(CORE), 'the per-mark cap of the board');
  // the line of the bags hall taken down alone
  const rowFit = CORE.slice(CORE.indexOf('function _b5RowFit(row) {'), CORE.indexOf('function _b5HallFit(root) {'));
  assert.ok(rowFit.length > 0, '_b5RowFit and _b5HallFit');
  assert.doesNotMatch(rowFit, /setProperty\('--b5-k'/, 'a line no longer sets its own step');
  // the belt bar writes no size per file
  assert.match(CORE, /'<img class="b3-wordmark" alt="' \+ _bSafeName \+ '" src="' \+ _b3Src \+ '" onerror=/);
  // the hotel lists: no bigger cell for a stacked lockup, on the gate or in the app
  assert.doesNotMatch(HOTEL, /hlc-img--fill|logo\.fill ?===/);
  assert.doesNotMatch(APP, /logo\.fill ?===|img\.fill\{/);
  // the app: Southwest and jetBlue are sized by their own rule only on the flight page (one company alone)
  for (const m of APP_CSS.matchAll(/([^{}]*\[src\*="(?:southwest|jetblue)-wordmark"\][^{}]*)\{/g)) {
    assert.match(m[1], /\.dt-brand img\.wm/, 'only the brand of the flight page: ' + m[1].trim());
  }
  // the welcome card, the gate caption and the gate band are one company alone: their tables stay
  for (const t of ['WELCOME_CARD_LETTER_HEIGHT', 'OPBY_MARK_LETTER_H', '_EMBLEM_SIZE']) assert.ok(CORE.includes(t), t + ' (a hero, not a list)');
});

test('each list draws every logo at one height, times one factor written on the list', () => {
  const DO = noComments(read('css/display-overrides.css'));
  const FD = noComments(read('css/flight-display.css'));
  const BAGS = noComments(read('css/baggage-display.css'));
  const PHONE = noComments(read('css/phone.css'));
  const MOB = noComments(read('css/mobile-display.css'));
  const HL = noComments(read('css/hotel-list-card.css'));
  // the departures and arrivals rows: 1em, the row text of the cell (which follows the tier), times the board factor
  assert.match(DO, /#fidsTable \.td-airline \.fids-airline-wordmark,\s*#fidsTable \.td-airline \.fids-airline-lockup \{[^}]*height: calc\(1em \* var\(--fids-wm-fit, 1\)\) !important;[^}]*max-height: calc\(1em \* var\(--fids-wm-fit, 1\)\) !important;/);
  assert.match(FD, /#fidsTable \.td-airline \.fids-airline-wordmark \{\s*height: 1em;/);
  // the emblem square beside it: one square for every carrier (the tile box follows the row)
  assert.match(DO, /#fidsTable \.td-airline \.fids-airline-logo \.full-logo,[\s\S]{0,400}?width: calc\(var\(--fids-row-h, 58px\) - 4px\) !important;/);
  // the bars of the belt sign and the rows of the older belt screen
  assert.match(DO, /\.bidsv3 \.b3-wordmark \{ height: calc\(22 \* var\(--b3u, 1px\) \* var\(--bids-wm-fit, 1\)\);/);
  assert.match(DO, /html \.bidsv2-airline-wordmark \{ height: calc\(19px \* var\(--bids-wm-size, 1\) \* var\(--bids-wm-fit, 1\)\); max-height: none; \}/);
  assert.match(BAGS, /\.bidsv2-airline-wordmark \{\s*height: calc\(15px \* var\(--bids-wm-size, 1\) \* var\(--bids-wm-fit, 1\)\);/);
  // (the Small and Large picks of Customize scale every belt wordmark the same, as part of its height)
  assert.match(BAGS, /body\[data-fids-logo-size="small"\] \.bidsv2-airline-wordmark \{ --bids-wm-size: 0\.85; \}/);
  assert.match(BAGS, /body\[data-fids-logo-size="large"\] \.bidsv2-airline-wordmark \{ --bids-wm-size: 1\.2; \}/);
  // the bags hall: every line at the step of its widest (_b5HallFit), its mark 1em of the city
  assert.match(BAGS, /#baggageView \.b5 \.b5-wm img \{ grid-area: 1 \/ 1; height: 1em;/);
  // the phone list: as tall as the place under it, times the factor of the list
  assert.match(PHONE, /\.mobile-compact \.cc-logo-row > img \{ height: calc\(17px \* var\(--cc-logo-fit, 1\)\) !important;/);
  assert.match(MOB, /\.cc-logo-row \.card-logo,\s*\.cc-logo-row img \{\s*height: calc\(17px \* var\(--cc-logo-fit, 1\)\) !important;/);
  // the hotel lists of the gate
  assert.match(HL, /\.hlc-img\{ display:block; height:calc\(62 \* var\(--hlc-px\) \* var\(--hlc-logo-fit, 1\)\); width:auto; max-width:none; max-height:none;/);
  assert.match(HL, /\.hlc-hub-pic\{[^}]*height:var\(--hlc-hub-logo-h, 100%\);/);
  // the app: the cards and the hotel lists
  assert.match(APP_CSS, /\.cards \.fcard \.wm\{height:calc\(var\(--wm-h\) \* var\(--wm-fit, 1\)\);\}/);
  assert.match(APP_CSS, /\.cards \.fcard span\.wm\{width:calc\(var\(--wm-r, 6\.9333\) \* var\(--wm-h\) \* var\(--wm-fit, 1\)\);\}/);
  assert.match(APP_CSS, /\.hl-logo img\{display:block;height:calc\(46px \* var\(--hl-logo-fit, 1\)\);width:auto;max-width:none;max-height:none;object-fit:contain;\}/);
  // a designed flight list: one height for the list, times its factor
  assert.match(TEMPLATE, /'<img class="fl-logo" src="' \+ _esc\(src\) \+ '" alt="' \+ _esc\(r\.airline \|\| ''\) \+ '" style="height:calc\(' \+ lh \+ 'px \* var\(--fl-logo-fit, 1\)\);width:auto;max-width:100%;object-fit:contain;"/);
  // and every list asks the one factor after it is drawn
  assert.match(CORE, /try \{ _fidsWordmarkFit\(document\.getElementById\('fidsTable'\)\); \} catch \(e\) \{\}/);
  assert.match(CORE, /try \{ _bidsWordmarkFit\(bView\); \} catch \(e\) \{\}/);
  assert.match(CORE, /try \{ _b5HallFit\(view\); \} catch \(eW\) \{\}/);
  assert.match(CORE, /document\.getElementById\('mobileCards'\)\.innerHTML = restHtml;\s*\n\s*\/\/[^\n]*\n\s*try \{ _mobileLogoFit\(\); \} catch \(e\) \{\}/);
  assert.match(CORE, /try \{ _mobileBagLogoFit\(bView\); \} catch \(eMb\) \{\}/);
  assert.match(TEMPLATE, /const draw = \(\) => \{ el\.innerHTML = _buildFlightListHTML\(p, _liveFlights\(p\.source\)\); fit\(\); \};/);
  assert.match(HOTEL, /\n {6}logos\(el\);\n {6}crops\(el\);\n/);
  // (the app: every wordmark at the one height first, the layout of the status chosen, then the factor)
  assert.match(APP, /cards\.style\.removeProperty\('--wm-fit'\);\n {2}fitRows\(true\);\n {2}fitMarks\(\);/);
  assert.match(APP, /fitRows\(false\);fitMarks\(\);/);
  assert.match(APP, /fitHotelLogos\(\);\n\}/);
});

// ── 2. the factor of a list ────────────────────────────────────────────────
const B = A.loadBoard(FC);
const the = (n) => B.__the(n);

test('_logoListK: one factor for the whole list, set by its widest logo, never one logo alone', () => {
  const K = the('_logoListK');
  // AIR CANADA (10.98 wide for 1 tall) and WESTJET (about 4.5) on one board: 28px rows, 182px of slot
  const ac = { h: 28, r: 10.98, room: 182 }, ws = { h: 28, r: 4.5, room: 182 };
  const k = K([ac, ws], 1);
  assert.equal(k, Math.floor(182 / (28 * 10.98) * 1000) / 1000, 'the room over the width the widest needs');
  // both drawn at 28 * k: one height, and the widest ends inside its slot
  assert.ok(28 * k * 10.98 <= 182 && 28 * k * 4.5 <= 182);
  // measured again at that factor, the same factor (the drawn height over the factor it has)
  assert.equal(K([{ h: 28 * k, r: 10.98, room: 182 }, { h: 28 * k, r: 4.5, room: 182 }], k), k);
  // a list where every logo fits keeps its full height, whatever their widths
  assert.equal(K([ws, { h: 28, r: 2.4, room: 182 }], 1), 1);
  // within half a pixel it fits
  assert.equal(K([{ h: 10, r: 18.2, room: 182 }], 1), 1);
  // nothing measurable (a hidden list, pictures not in yet): the factor it has
  assert.equal(K([{ h: 0, r: 10.98, room: 182 }, { h: 28, r: 0, room: 182 }], 0.8), 0.8);
  assert.equal(K([], 0.65), 0.65);
  // never below the floor, however long a name
  assert.equal(K([{ h: 28, r: 60, room: 182 }], 1), the('LOGO_LIST_K_MIN'));
});

// ── 3. a board in a stand-in page ──────────────────────────────────────────
// The stylesheets fids.html loads, in its order, and only what reaches a 1680x1050 screen.
const FIDS_HTML = read('fids.html');
const SHEETS = [...FIDS_HTML.matchAll(/<link rel="stylesheet" href="css\/([\w-]+\.css)\?v=[^"]*">/g)].map((m) => m[1]);
const W = 1680, H = 1050, ROW_TEXT = 28, ROW_H = 36;
function mediaApplies(q) {
  if (!q) return true;
  const min = /\(min-width:\s*(\d+)px\)/.exec(q), max = /\(max-width:\s*(\d+)px\)/.exec(q);
  if (/prefers-color-scheme|hover|orientation|print|aspect/.test(q)) return false;
  return (!min || W >= +min[1]) && (!max || W <= +max[1]);
}
const RULES = [];
SHEETS.forEach((f, i) => {
  for (const r of rulesOf(read('css/' + f))) if (mediaApplies(r.media) && /fids-airline-wordmark/.test(r.sel)) RULES.push(Object.assign(r, { sheet: i }));
});

// a selector reaches the wordmark img of a row of carrier code on the plain board (Small, no
// state on the row, names shown): its last part is the img, every part before it an ancestor
// that board has (html, body, the table, the airline cell, the slot)
const ANCESTOR = /^(html|:root|body(\[data-fids-logo-size(="small")?\]|\[data-fids-theme\])?|#fidsTable|tbody|tr|td|td\.td-airline|\.td-airline|\.fids-cell-airline|\.fids-airline-wordmark-slot)$/;
function partsOf(sel) { return sel.replace(/\s*>\s*/g, ' ').split(/\s+/).filter(Boolean); }
function bare(part) { return part.replace(/:not\(#_\)|:not\(\._\)/g, ''); }
function reaches(sel, code, cls) {
  const parts = partsOf(sel);
  const last = bare(parts.pop() || '');
  const tokens = last.match(/^img|\.[\w-]+|\[[^\]]+\]|:[\w-]+(\([^)]*\))?/g) || [];
  if (tokens.join('') !== last || !tokens.length) return false;
  if (!tokens.includes('.' + cls)) return false;
  for (const t of tokens) {
    if (t === 'img' || t === '.' + cls || t === '[data-code]') continue;
    if (t === '[data-code="' + code + '"]') continue;
    return false;
  }
  return parts.every((p) => ANCESTOR.test(bare(p)));
}
function specificity(sel) {
  const ids = (sel.match(/#/g) || []).length;
  const cls = (sel.replace(/:not\(/g, '(').match(/\.[\w-]+|\[[^\]]+\]|:(?!not)[\w-]+/g) || []).length;
  const types = partsOf(sel).filter((p) => /^(html|body|img|tbody|tr|td)/.test(p)).length;
  return [Math.min(ids, 255), cls, types];
}
const beats = (a, b) => {
  if (a.important !== b.important) return a.important;
  for (let i = 0; i < 3; i++) if (a.spec[i] !== b.spec[i]) return a.spec[i] > b.spec[i];
  return a.order >= b.order;
};
// the winning declaration of each property on the img, the inline style (set by the script) over all
function cascade(code, cls, inline) {
  const won = {};
  let order = 0;
  for (const r of RULES) {
    for (const s of selectorsOf(r.sel)) {
      if (!reaches(s, code, cls)) continue;
      const spec = specificity(s);
      for (const d of declsOf(r.body)) {
        const c = { value: d.value, important: d.important, spec, order: order++ };
        if (!won[d.prop] || beats(c, won[d.prop])) won[d.prop] = c;
      }
    }
  }
  for (const [prop, v] of Object.entries(inline || {})) {
    const c = { value: v.value, important: v.important, spec: [1e9, 0, 0], order: 1e9 };
    if (!won[prop] || beats(c, won[prop])) won[prop] = c;
  }
  return won;
}
// a length, in px, on that board: var(), calc(), clamp(), min(), max(), px, em (the row text), vw, vh
function px(expr, vars) {
  let e = String(expr);
  for (let guard = 0; /var\(/.test(e) && guard < 20; guard++) {
    e = e.replace(/var\((--[\w-]+)\s*(?:,\s*([^()]*(?:\([^()]*\)[^()]*)*))?\)/g, (m, name, fb) => (vars[name] != null ? vars[name] : (fb != null ? fb : 'NaN')));
  }
  e = e.replace(/calc\(/g, '(');
  e = e.replace(/(\d*\.?\d+)px/g, '($1)').replace(/(\d*\.?\d+)em/g, '($1*' + ROW_TEXT + ')')
    .replace(/(\d*\.?\d+)vw/g, '($1*' + W / 100 + ')').replace(/(\d*\.?\d+)vh/g, '($1*' + H / 100 + ')');
  // only numbers, arithmetic and the three functions the board writes its sizes with
  if (!/^[\d\s.+\-*/(),]*$/.test(e.replace(/\b(clamp|min|max)\(/g, '('))) return NaN;
  try {
    return Number(Function('const min = Math.min, max = Math.max, clamp = (a, b, c) => Math.max(a, Math.min(b, c)); return (' + e + ');')());
  } catch (err) { return NaN; }
}

// One board: a table of rows, one wordmark img in each, its picture the shape of its file.
function board(codes) {
  const wmSrc = the('wordmarkSrc'), WM = JSON.parse(JSON.stringify(the('IATA_TO_WORDMARK')));
  const ASPECT = JSON.parse(JSON.stringify(the('LOGO_ASPECT')));
  const SLOT = 202, PAD = 10;   // the slot of the lettering at 1680 Small: 202 wide, 10px each side
  const styleOf = () => {
    const p = {};
    return {
      p,
      getPropertyValue: (k) => (p[k] ? p[k].value : ''),
      setProperty: (k, v, imp) => { p[k] = { value: String(v), important: imp === 'important' }; },
      removeProperty: (k) => { delete p[k]; }
    };
  };
  const tbl = { id: 'fidsTable', offsetParent: {}, style: styleOf(), listeners: 0, addEventListener() { this.listeners++; } };
  const slot = { clientWidth: SLOT };
  const imgs = codes.map((code) => {
    const src = wmSrc(WM[code], 'light');
    const r = ASPECT[src.split('?')[0]];
    assert.ok(r > 0, code + ': the shape of ' + src);
    const img = {
      code, src, tagName: 'IMG', naturalWidth: Math.round(r * 1000), naturalHeight: 1000, dataset: {}, style: styleOf(),
      parentElement: slot,
      getAttribute: (n) => (n === 'src' ? src : n === 'data-code' ? code : null),
      closest: (s) => (s === '.fids-airline-wordmark-slot' ? slot : s === '#fidsTable' ? tbl : null),
      classList: { contains: (c) => c === 'fids-airline-wordmark' },
      // what the stylesheets and the inline style give the img, on this board
      box() {
        const won = cascade(code, 'fids-airline-wordmark', img.style.p);
        const vars = {
          '--fids-tier-k': '1', '--fids-row-h': ROW_H + 'px', '--fids-wordmark-optical-h': '25px', '--fids-wordmark-h': '30px',
          '--fids-wordmark-w': '245px', '--fids-wordmark-slot-w': '218px', '--fids-wordmark-slot-pad-x': PAD + 'px',
          '--fids-wm-fit': tbl.style.getPropertyValue('--fids-wm-fit') || null
        };
        for (const [k, v] of Object.entries(won)) if (k.startsWith('--')) vars[k] = v.value;
        for (let i = 0; i < 3; i++) for (const k of Object.keys(vars)) if (vars[k] != null && /var\(/.test(vars[k])) vars[k] = String(px(vars[k], vars)) + 'px';
        const get = (p, dflt) => { const v = won[p] ? px(won[p].value, vars) : dflt; return Number.isNaN(v) ? dflt : v; };
        let h = get('height', NaN);
        const maxH = get('max-height', Infinity), minH = get('min-height', 0);
        h = Math.max(minH, Math.min(h, maxH));
        let w = get('width', NaN);
        const maxW = get('max-width', Infinity);
        w = Math.min(w, maxW);
        return { h, w, maxW };
      },
      get clientHeight() { return Math.floor(img.box().h); },
      // the art inside its box (object-fit: contain): its height and width as drawn
      drawn() { const b = img.box(); const ratio = img.naturalWidth / img.naturalHeight; const dh = Math.min(b.h, b.w / ratio); return { h: dh, w: dh * ratio }; }
    };
    return img;
  });
  const cs = (el) => {
    if (el === slot) return { paddingLeft: PAD + 'px', paddingRight: PAD + 'px' };
    const b = el.box();
    return { height: b.h + 'px', maxWidth: isFinite(b.maxW) ? b.maxW + 'px' : 'none', display: 'block' };
  };
  tbl.querySelectorAll = (sel) => (/fids-airline-wordmark|fids-airline-lockup/.test(sel) ? imgs : []);
  const doc = {
    getElementById: (id) => (id === 'fidsTable' ? tbl : null),
    querySelectorAll: (sel) => (/fids-airline-wordmark/.test(sel) ? imgs : []),
    querySelector: () => null,
    body: { getAttribute: () => null, dataset: {} },
    documentElement: { classList: { contains: () => false } }
  };
  return { tbl, imgs, slot, doc, cs, room: SLOT - 2 * PAD };
}

test('a board in a stand-in page: the stylesheets and the board script draw two carriers of one board one height', () => {
  const b = board(['AC', 'WS', 'PD']);
  const keep = { document: B.document, getComputedStyle: B.getComputedStyle };
  B.document = b.doc; B.getComputedStyle = b.cs;
  try {
    the('boardAutofit')(false);
  } finally { B.document = keep.document; B.getComputedStyle = keep.getComputedStyle; }
  const drawn = b.imgs.map((img) => Object.assign({ code: img.code }, img.drawn()));
  const hs = drawn.map((d) => +d.h.toFixed(2));
  // ONE height: AIR CANADA, WESTJET and porter, the same letters tall
  assert.equal(new Set(hs).size, 1, 'one height on the board: ' + drawn.map((d) => d.code + ' ' + d.h.toFixed(2) + 'px').join(', '));
  // the widest ends inside its slot, at the one height (the board took one factor for all three)
  for (const d of drawn) assert.ok(d.w <= b.room + 0.5, d.code + ' ' + d.w.toFixed(1) + ' wide in ' + b.room);
  const fit = parseFloat(b.tbl.style.getPropertyValue('--fids-wm-fit'));
  assert.ok(fit > 0 && fit < 1, 'the factor of the board: ' + fit);
  assert.ok(Math.abs(hs[0] - ROW_TEXT * fit) < 0.01, 'the row text times the factor of the board');
  // nothing is capped on its own: no inline size on any img
  for (const img of b.imgs) assert.deepEqual(Object.keys(img.style.p), [], img.code + ' has a size of its own');
});

test('a board where every mark fits keeps the row text height, rule 1: the mark is never smaller than the text', () => {
  const b = board(['WS', 'PD', 'F8']);
  const keep = { document: B.document, getComputedStyle: B.getComputedStyle };
  B.document = b.doc; B.getComputedStyle = b.cs;
  try { the('boardAutofit')(false); } finally { B.document = keep.document; B.getComputedStyle = keep.getComputedStyle; }
  const hs = b.imgs.map((img) => +img.drawn().h.toFixed(2));
  assert.deepEqual(hs, [ROW_TEXT, ROW_TEXT, ROW_TEXT], 'every mark the row text tall: ' + hs.join(', '));
  assert.equal(b.tbl.style.getPropertyValue('--fids-wm-fit'), '', 'no factor where nothing is too wide');
});

test('a lockup of the row (Sunwing) stands in the slot of the lettering at the one height, not squeezed into the square', () => {
  const lockup = the('_fidsRowLockup')(the('mkLogo')('WG', 'Sunwing'));
  assert.match(lockup, /^<img class="fids-airline-lockup" data-code="WG"[^>]*data-logo-set="wordmark"/);
  assert.match(CORE, /if \(_airlineStyleForRow !== 'emblem' && !_rowNamesOff && !_wordmarkBase && _logoIsLockup\(_rowMarkHtml\)\) \{\n\s*_rowLabelHtml = _fidsRowLockup\(_rowMarkHtml\);\n\s*_rowMarkHtml = '';/);
  // the board fits it with the wordmarks
  assert.match(CORE, /'td\.td-airline \.fids-airline-wordmark, td\.td-airline \.fids-airline-lockup'/);
});
