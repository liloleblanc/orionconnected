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
// Now every logo of a list is ONE height, and rule 1 holds above everything: a
// logo is never smaller than the text beside it.
//   - The rows of the departures and arrivals boards draw every mark the row
//     text tall, and the airline column takes the width the widest mark of the
//     board needs from Destination (a third of it at most); a mark wider still is
//     drawn whole as wide as its slot (_fidsDestColumn, _fidsBoardMarkRatio).
//   - Every other list takes one factor for all of its logos, every page of it,
//     down to the text beside them; a logo that would have to go under that to
//     fit is drawn whole as wide as its room and takes no other logo down
//     (_logoListK and its callers in fids-core.js; logos() in the hotel lists;
//     listFit in the app).
//
// This file holds the stylesheets and the scripts to that, and draws a board in a
// stand-in page: the real stylesheets and the real board script lay out the
// airline column, and every carrier of the board comes out the row text tall.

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
  // the backstop that capped one wordmark of the board by itself, and the factor that took
  // every mark of the board under the row text when one was too wide for its slot
  assert.ok(!/dataset\.wmCap/.test(CORE), 'the per-mark cap of the board');
  assert.ok(!/img\.style\.setProperty\('height', maxH/.test(CORE), 'the per-mark cap of the board');
  assert.ok(!/_fidsWordmarkFit|--fids-wm-fit/.test(CORE), 'no factor on the board rows');
  for (const f of CSS_FILES) assert.ok(!/--fids-wm-fit/.test(read('css/' + f)), f + ': no factor on the board rows');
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


test('each list draws every logo at one height, its factor written on the list; the board rows at the row text', () => {
  const DO = noComments(read('css/display-overrides.css'));
  const FD = noComments(read('css/flight-display.css'));
  const BAGS = noComments(read('css/baggage-display.css'));
  const PHONE = noComments(read('css/phone.css'));
  const MOB = noComments(read('css/mobile-display.css'));
  const HL = noComments(read('css/hotel-list-card.css'));
  const FIDS_CSS = noComments(read('css/fids.css'));
  // the departures and arrivals rows: each mark the height its own ink calls for, in em of the row
  // text of the cell (which follows the tier), written on the img (--mark-em, _markK), no factor;
  // the slot of the lettering as wide as the widest mark of the board needs at its height
  assert.match(DO, /#fidsTable \.td-airline \.fids-airline-wordmark,\s*#fidsTable \.td-airline \.fids-airline-lockup \{[^}]*--wm-w: calc\(max\(var\(--fids-wordmark-slot-w\), var\(--fids-wm-slot-need, 0px\)\) - \(var\(--fids-wordmark-slot-pad-x\) \* 2\)\);[^}]*height: calc\(1em \* var\(--mark-em, 1\)\) !important;\s*max-height: calc\(var\(--fids-row-h, 58px\) - 6px\) !important;/);
  assert.match(DO, /#fidsTable \.td-airline \.fids-airline-wordmark-slot \{\s*width: max\(var\(--fids-wordmark-slot-w\), var\(--fids-wm-slot-need, 0px\)\) !important;/);
  // (the ceiling of the rows no longer holds a long mark to 198px: it is the slot)
  assert.match(DO, /max-width: max\(calc\(198px \* var\(--fids-tier-k, 1\)\), calc\(var\(--fids-wm-slot-need, 0px\) - \(var\(--fids-wordmark-slot-pad-x\) \* 2\)\)\) !important;/);
  assert.doesNotMatch(DO, /max-width: calc\(198px \* var\(--fids-tier-k, 1\)\) !important;/);
  assert.match(FD, /#fidsTable \.td-airline \.fids-airline-wordmark \{\s*height: calc\(1em \* var\(--mark-em, 1\)\);/);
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
  // the phone list: as tall as the place under it, times the factor of the list, in the room of its line
  assert.match(PHONE, /\.mobile-compact \.cc-logo-row > img \{ height: calc\(17px \* var\(--cc-logo-fit, 1\)\) !important; max-height: none !important;\s*width: auto !important; max-width: var\(--cc-logo-room, 100%\) !important;/);
  assert.match(MOB, /\.cc-logo-row \.card-logo,\s*\.cc-logo-row img \{\s*height: calc\(17px \* var\(--cc-logo-fit, 1\)\) !important;\s*max-height: none !important;\s*max-width: var\(--cc-logo-room, 100%\) !important;/);
  // the phone bags list: every picture one height, free of the 120px cap, and the monogram the same square
  assert.match(CORE, /replace\(\/<img \/g, '<img style="height:calc\(34px \* var\(--mb-logo-fit, 1\)\);min-height:0;max-height:none !important;width:auto;min-width:0;max-width:100% !important;object-fit:contain;margin:0;" '\)/);
  assert.match(FIDS_CSS, /\.mb-logo > \.full-logo\.logo-monogram \{\s*height: calc\(34px \* var\(--mb-logo-fit, 1\)\);\s*min-height: 0;\s*max-height: none;\s*width: calc\(34px \* var\(--mb-logo-fit, 1\)\);/);
  // the hotel lists of the gate: whole in their cells, never cut
  assert.match(HL, /\.hlc-img\{ display:block; height:calc\(62 \* var\(--hlc-px\) \* var\(--hlc-logo-fit, 1\)\); width:auto; min-width:0; max-width:100%; max-height:none;/);
  assert.match(HL, /\.hlc-logo\{ flex:0 0 var\(--hlc-col\); align-self:stretch; display:flex; align-items:center; justify-content:center;\s*padding:calc\(10 \* var\(--hlc-px\)\) calc\(18 \* var\(--hlc-px\)\); \}/);
  assert.match(HL, /\.hlc-hub-pic\{[^}]*height:var\(--hlc-hub-logo-h, 100%\);/);
  // the app: the cards and the hotel lists, whole in their cells
  assert.match(APP_CSS, /\.cards \.fcard \.wm\{height:calc\(var\(--wm-h\) \* var\(--wm-fit, 1\)\);\}/);
  assert.match(APP_CSS, /\.cards \.fcard span\.wm\{width:calc\(var\(--wm-r, 6\.9333\) \* var\(--wm-h\) \* var\(--wm-fit, 1\)\);\}/);
  assert.match(APP_CSS, /\.hl-logo\{flex:0 0 86px;display:flex;align-items:center;justify-content:center;padding:10px 9px;\}/);
  assert.match(APP_CSS, /\.hl-logo img\{display:block;height:calc\(46px \* var\(--hl-logo-fit, 1\)\);width:auto;min-width:0;max-width:100%;max-height:none;object-fit:contain;\}/);
  // a designed flight list: one height for the list, times its factor, never under the row text
  assert.match(TEMPLATE, /'<img class="fl-logo" src="' \+ _esc\(src\) \+ '" alt="' \+ _esc\(r\.airline \|\| ''\) \+ '" style="height:calc\(' \+ lh \+ 'px \* var\(--fl-logo-fit, 1\)\);width:auto;max-width:100%;object-fit:contain;"/);
  assert.match(TEMPLATE, /window\._logoListFit\(el, '--fl-logo-fit', 'img\.fl-logo', null, fit, \{ min: 1 \/ 1\.4 \}\)/);
  // and every list asks for its one factor after it is drawn, every page of it counted
  assert.match(CORE, /try \{ _bidsWordmarkFit\(bView, arrFlights\); \} catch \(e\) \{\}/);
  assert.match(CORE, /try \{ _b5HallFit\(view\); \} catch \(eW\) \{\}/);
  assert.match(CORE, /document\.getElementById\('mobileCards'\)\.innerHTML = restHtml;\s*\n\s*\/\/[^\n]*\n\s*try \{ _mobileLogoFit\(filtered\); \} catch \(e\) \{\}/);
  assert.match(CORE, /try \{ _mobileBagLogoFit\(bView\); \} catch \(eMb\) \{\}/);
  assert.match(TEMPLATE, /const draw = \(\) => \{ el\.innerHTML = _buildFlightListHTML\(p, _liveFlights\(p\.source\)\); fit\(\); \};/);
  assert.match(HOTEL, /\n {6}logos\(el\);\n {6}crops\(el\);\n/);
  // (the app: every wordmark at the one height first, the layout of the status chosen, then the factor
  // of the whole list, the cards not drawn yet counted)
  assert.match(APP, /cards\.style\.removeProperty\('--wm-fit'\);\n {2}fitRows\(true\);\n {2}fitMarks\(\);/);
  assert.match(APP, /fitRows\(false\);fitMarks\(\);/);
  assert.match(APP, /\},\{more:listMarkRatios\(\)\}\);\n\}/);
  assert.match(APP, /fitHotelLogos\(\);\n\}/);
});

// ── 2. the factor of a list ────────────────────────────────────────────────
const B = A.loadBoard(FC);
const the = (n) => B.__the(n);
const plainOf = (v) => JSON.parse(JSON.stringify(v));

test('_logoListK: one factor for the whole list, set by its widest logo, never one logo alone, never under the floor', () => {
  const K = the('_logoListK');
  // AIR CANADA (10.98 wide for 1 tall) and WESTJET (about 4.5) on one list: 17px logos, 150px of room
  const ac = { h: 17, r: 10.98, room: 150 }, ws = { h: 17, r: 4.5, room: 150 };
  const k = K([ac, ws], 1);
  assert.equal(k, Math.floor(150 / (17 * 10.98) * 1000) / 1000, 'the room over the width the widest needs');
  // both drawn at 17 * k: one height, and the widest ends inside its room
  assert.ok(17 * k * 10.98 <= 150 && 17 * k * 4.5 <= 150);
  // measured again at that factor, the same factor (the drawn height over the factor it has)
  assert.equal(K([{ h: 17 * k, r: 10.98, room: 150 }, { h: 17 * k, r: 4.5, room: 150 }], k), k);
  // a list where every logo fits keeps its full height, whatever their widths
  assert.equal(K([ws, { h: 17, r: 2.4, room: 150 }], 1), 1);
  // within half a pixel it fits
  assert.equal(K([{ h: 10, r: 15, room: 150 }], 1), 1);
  // nothing measurable (a hidden list, pictures not in yet): the factor it has
  assert.equal(K([{ h: 0, r: 10.98, room: 150 }, { h: 17, r: 0, room: 150 }], 0.8), 0.8);
  assert.equal(K([], 0.65), 0.65);
  // A LOGO TOO WIDE FOR THE LIST TAKES NO OTHER DOWN: one that would have to go under the floor
  // (half the one height unless the list names its own) is drawn whole in its room and sets nothing.
  // Before, Boliviana (15.58 wide for 1 tall) took every logo of its list to 0.3 of the height.
  const ob = { h: 17, r: 15.58, room: 100 };
  assert.equal(K([ob, ws], 1), 1, 'Boliviana in 100px of room at 17px: left out, WESTJET keeps its height');
  assert.equal(K([ob, { h: 17, r: 10.98, room: 100 }], 1), Math.floor(100 / (17 * 10.98) * 1000) / 1000, 'AIR CANADA sets the list, not Boliviana');
  // the floor of a list: the text beside the logos over their one height (rule 1)
  assert.equal(K([ac, ws], 1, 0.9), 1, 'at a floor of 0.9 AIR CANADA (0.80) is too wide for the list');
  assert.equal(K([{ h: 62, r: 19.57, room: 148 }, { h: 62, r: 4.9, room: 148 }], 1, 28 / 62), Math.floor(148 / (62 * 4.9) * 1000) / 1000,
    'the strap of the Barrington Hotel does not take the hotels of its card down; The Halliburton sets them');
});

test('the factor of a list counts the logos of its other pages, so a logo keeps its size when the page turns', () => {
  const E = the('_logoListEntries'), K = the('_logoListK');
  const imgs = [{ h: 17, r: 4.5, room: 150 }, { h: 17, r: 3.0, room: 140 }];
  const root = { querySelectorAll: () => imgs.map((e) => ({ e })) };
  const keep = B.getComputedStyle;
  B.getComputedStyle = (el) => ({ display: 'block', height: el.e.h + 'px', maxWidth: 'none' });
  try {
    const room = (el) => el.e.room;
    // this page alone: everything fits
    const page = E(root, 'img', room);
    page.forEach((x, i) => { x.r = imgs[i].r; });
    assert.equal(K(page, 1), 1);
    // AIR CANADA on the next page: at the one height and in the least room this page has
    const all = E(root, 'img', room, [10.98]);
    assert.equal(all.length, 3);
    assert.deepEqual(JSON.parse(JSON.stringify(all[2])), { h: 17, r: 10.98, room: 140 });
  } finally { B.getComputedStyle = keep; }
  // the belt reads the lettering of every flight of the belt, every page, once per carrier
  const R = the('_bidsWmRatios');
  const rs = R([{ airline: 'AC' }, { airline: 'WS' }, { airline: 'AC' }, { airline: 'ZZ' }]);
  assert.deepEqual(Array.from(rs, (x) => +x.toFixed(4)), [10.9834, 4.4474]);
  assert.match(CORE, /function _bidsWordmarkFit\(view, flights\) \{[\s\S]{0,300}if \(flights\) v\.__bidsWmMore = _bidsWmRatios\(flights\);[\s\S]{0,300}\{ min: BIDS_WM_K_MIN, more: v\.__bidsWmMore \}\);/);
  assert.equal(the('BIDS_WM_K_MIN'), 16 / 22, 'the floor of the belt: its typed name, 16 units of the 22');
  // the phone list counts every flight of the list, every page, keeps each logo to the room of its
  // line, and never takes one under the status pill beside it (rule 1)
  assert.match(CORE, /function _mobileLogoFit\(flights\) \{[\s\S]{0,900}_logoHtmlRatio\(mkCardLogo\(c, f\._airlineName\)\)[\s\S]{0,2400}\{ more: list\.__ccLogoMore, min: min \}\);/);
  assert.match(CORE, /row\.style\.setProperty\('--cc-logo-room', v\);/);
  assert.match(CORE, /var st = list\.querySelector\('\.cc-status'\), im0 = list\.querySelector\('\.cc-logo-row > img'\);[\s\S]{0,300}if \(fs > 0 && h1 > 0\) min = fs \/ h1;/);
  assert.ok(the('_logoHtmlRatio')(the('mkCardLogo')('AC', 'Air Canada')) > 10, 'the ratio of the lettering a phone card draws');
  // the gate hotel cards: one factor on the card for every page of the area, none per page
  assert.match(HOTEL, /setVar\(el, '--hlc-logo-fit', k < 1 \? String\(k\) : ''\);\n {8}Array\.prototype\.forEach\.call\(views, function \(v\) \{ setVar\(v, '--hlc-logo-fit', ''\); \}\);/);
  // the app: every wordmark of the list, the cards not drawn yet too
  assert.match(APP, /function listMarkRatios\(\)\{[\s\S]{0,200}\(RENDERED\|\|\[\]\)\.forEach/);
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
  for (const r of rulesOf(read('css/' + f))) if (mediaApplies(r.media) && /fids-airline-wordmark|colgroup col\.col-/.test(r.sel)) RULES.push(Object.assign(r, { sheet: i }));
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
  const types = partsOf(sel).filter((p) => /^(html|body|img|tbody|tr|td|col)/.test(p)).length;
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
// the width the stylesheets give a column of the board at 1680 (the last rule of its class wins)
function colCss(cls) {
  let w = NaN, best = null;
  for (const r of RULES) {
    for (const s of selectorsOf(r.sel)) {
      if (!new RegExp('^#fidsTable colgroup col\\.' + cls + '$').test(s.trim())) continue;
      for (const d of declsOf(r.body)) if (d.prop === 'width' && (!best || d.important >= best.important)) { best = d; w = px(d.value, {}); }
    }
  }
  return w;
}

const styleOf = () => {
  const p = {};
  return {
    p,
    getPropertyValue: (k) => (p[k] ? p[k].value : ''),
    getPropertyPriority: (k) => (p[k] && p[k].important ? 'important' : ''),
    setProperty: (k, v, imp) => { p[k] = { value: String(v), important: imp === 'important' }; },
    removeProperty: (k) => { delete p[k]; }
  };
};
const DEP_COLS = ['col-airline', 'col-flight', 'col-wx', 'col-dest', 'col-gate', 'col-time', 'col-time-rev', 'col-status'];
const PAD = 10, CELL_PAD = 18, GAP = 12, TILE = ROW_H - 4, BASE_SLOT = 218;

// One departures board at 1680x1050 Small: its flights (one row per carrier) in the board data,
// its columns laid out by the real board script (_fidsDestColumn), the slot of the lettering
// that leaves, and each wordmark of the rows drawn by the real stylesheets in that slot.
function board(codes) {
  const D = the('data');
  const keepData = { dep: D.dep, arr: D.arr };
  D.dep = codes.map((c, i) => ({ airline: c, flight: c + ' ' + (100 + i) }));
  D.arr = [];
  const cols = DEP_COLS.map((cls) => ({ className: cls, cls, classList: { contains: (c) => c === cls }, style: styleOf(), css: cls === 'col-dest' ? NaN : colCss(cls) }));
  const tbl = { id: 'fidsTable', offsetParent: {}, clientWidth: W, style: styleOf() };
  const slot = { kind: 'slot' }, tile = { offsetWidth: TILE }, rowEl = { kind: 'row' };
  const cell = { kind: 'cell', querySelector: (s) => (s === '.fids-airline-wordmark-slot' ? slot : s === '.fids-airline-logo' ? tile : s === '.fids-cell-airline' ? rowEl : null) };
  tbl.querySelectorAll = (sel) => (sel === 'colgroup col' ? cols
    : /col\.col-airline, colgroup col\.col-flight, colgroup col\.col-status/.test(sel) ? cols.filter((c) => /^col-(airline|flight|status)$/.test(c.cls)) : []);
  tbl.querySelector = (sel) => (sel === 'td.td-airline' ? cell : null);
  const body = { kind: 'body', className: '', getAttribute: (k) => (k === 'data-fids-logo-size' ? 'small' : null) };
  const doc = {
    getElementById: (id) => (id === 'fidsTable' ? tbl : id === 'apSel' ? { value: 'YQM' } : null),
    documentElement: { className: '', classList: { contains: () => false } },
    body
  };
  const cs = (el) => {
    if (el && el.cls) return { width: (el.style.p.width ? parseFloat(el.style.p.width.value) : el.css) + 'px' };
    if (el === body) return { getPropertyValue: (k) => ({ '--fids-brand-w': '262px', '--fids-brand-w0': '262px', '--fids-tier-k': '1' })[k] || '' };
    if (el === cell) return { paddingLeft: CELL_PAD + 'px', paddingRight: CELL_PAD + 'px' };
    if (el === slot) return { fontSize: ROW_TEXT + 'px', paddingLeft: PAD + 'px', paddingRight: PAD + 'px' };
    if (el === rowEl) return { columnGap: GAP + 'px' };
    return {};
  };
  const keep = { document: B.document, getComputedStyle: B.getComputedStyle, innerHeight: B.innerHeight };
  B.document = doc; B.getComputedStyle = cs; B.innerHeight = H;
  try { the('_fidsDestColumn')(); } finally {
    B.document = keep.document; B.getComputedStyle = keep.getComputedStyle; B.innerHeight = keep.innerHeight;
    D.dep = keepData.dep; D.arr = keepData.arr;
  }
  const widthOf = (c) => (c.style.p.width ? parseFloat(c.style.p.width.value) : c.css);
  const airline = widthOf(cols[0]);
  const dest = W - cols.filter((c) => c.cls !== 'col-dest').reduce((a, c) => a + widthOf(c), 0);
  const need = parseFloat(tbl.style.getPropertyValue('--fids-wm-slot-need')) || 0;
  // the slot: its width (the wider of its own and what the widest mark needs), in what the column leaves
  const slotW = Math.min(Math.max(BASE_SLOT, need), airline - 2 * CELL_PAD - TILE - GAP);
  const wmSrc = the('wordmarkSrc'), WM = JSON.parse(JSON.stringify(the('IATA_TO_WORDMARK')));
  const ASPECT = JSON.parse(JSON.stringify(the('LOGO_ASPECT')));
  const marks = codes.map((code) => {
    const src = wmSrc(WM[code], 'light');
    const r = ASPECT[src.split('?')[0]];
    assert.ok(r > 0, code + ': the shape of ' + src);
    // the height the board writes on the img from the file (_markKStyle)
    const won = cascade(code, 'fids-airline-wordmark', { '--mark-em': { value: String(the('_markK')(src)), important: false } });
    const vars = {
      '--fids-tier-k': '1', '--fids-row-h': ROW_H + 'px', '--fids-wordmark-h': '30px', '--fids-wordmark-w': '245px',
      '--fids-wordmark-slot-w': BASE_SLOT + 'px', '--fids-wordmark-slot-pad-x': PAD + 'px',
      '--fids-wm-slot-need': need ? need + 'px' : null
    };
    for (const [k, v] of Object.entries(won)) if (k.startsWith('--')) vars[k] = v.value;
    for (let i = 0; i < 3; i++) for (const k of Object.keys(vars)) if (vars[k] != null && /var\(/.test(vars[k])) vars[k] = String(px(vars[k], vars)) + 'px';
    const get = (p, dflt) => { const v = won[p] ? px(won[p].value, vars) : dflt; return Number.isNaN(v) ? dflt : v; };
    const h = Math.max(get('min-height', 0), Math.min(get('height', NaN), get('max-height', Infinity)));
    // the img as a flex item of the slot: its width, no more than its max-width or the content of the slot
    const w = Math.min(get('width', NaN), get('max-width', Infinity), slotW - 2 * PAD);
    // the art inside its box (object-fit: contain)
    const dh = Math.min(h, w / r);
    return { code, src, r, box: { h, w }, h: dh, w: dh * r };
  });
  return { airline, dest, need, slotW, marks, cols };
}

test('a board in a stand-in page: every mark the size its own ink calls for, AIR CANADA no longer across the column', () => {
  const K = the('_markK');
  const before = board(['WS', 'PD', 'F8']);
  const b = board(['AC', 'WS', 'PD']);
  const by = Object.fromEntries(b.marks.map((m) => [m.code, m]));
  for (const m of b.marks) {
    // drawn at its own height (its file box, so its ink is the height of the rule), whole in its slot
    assert.ok(Math.abs(m.h - K(m.src) * ROW_TEXT) < 0.01, m.code + ' drawn ' + m.h.toFixed(2) + 'px tall, its rule says ' + (K(m.src) * ROW_TEXT).toFixed(2));
    assert.ok(m.w <= b.slotW - 2 * PAD + 0.5, m.code + ' ' + m.w.toFixed(1) + ' wide in ' + (b.slotW - 2 * PAD));
  }
  // the long mark shorter, the short marks taller: AIR CANADA, then WESTJET, then porter
  assert.ok(by.AC.h < by.WS.h && by.WS.h < by.PD.h, 'heights ' + [by.AC.h, by.WS.h, by.PD.h].map((h) => h.toFixed(1)).join(' < '));
  // AIR CANADA is no longer the length of the column: within a fifth of the length of the others
  assert.ok(by.AC.w < 170, 'AIR CANADA ' + by.AC.w.toFixed(1) + 'px long');
  assert.ok(by.AC.w < 1.5 * by.WS.w, 'AIR CANADA ' + by.AC.w.toFixed(1) + ' against WESTJET ' + by.WS.w.toFixed(1));
  // the slot asks for the widest mark at its height; every mark fits the slot the column has, so it keeps its width
  assert.ok(Math.abs(b.need - (the('_fidsRowMarkRatio')('AC') * ROW_TEXT + 2 * PAD)) < 0.01, 'the slot needs ' + b.need);
  assert.ok(b.need <= BASE_SLOT, 'AIR CANADA fits the slot as it is: ' + b.need.toFixed(1));
  assert.equal(+b.airline.toFixed(2), +before.airline.toFixed(2), 'the airline column keeps its width');
  assert.equal(+b.dest.toFixed(2), +before.dest.toFixed(2), 'Destination keeps its width');
  // nothing is capped on its own: the script sets the widths of the columns and one property of the table
  assert.deepEqual(Object.keys(before.cols[0].style.p).concat(Object.keys(b.cols[0].style.p)).filter((k) => k !== 'width'), []);
});

test('a board where every mark fits keeps its columns, and every mark at its own height', () => {
  const K = the('_markK');
  const b = board(['WS', 'PD', 'F8']);
  for (const m of b.marks) assert.ok(Math.abs(m.h - K(m.src) * ROW_TEXT) < 0.01, m.code + ' ' + m.h.toFixed(2));
  assert.ok(b.slotW <= BASE_SLOT, 'the slot keeps its own width');
});

test('a mark longer than the slot (Boliviana) is drawn whole at the floor of the rule, and takes no other mark down', () => {
  const K = the('_markK'), S = plainOf(the('MARK_SIZE')), INK = plainOf(the('LOGO_INK'));
  const b = board(['OB', 'AC', 'WS']);
  const by = Object.fromEntries(b.marks.map((m) => [m.code, m]));
  // Boliviana, fifteen and a half times as wide as tall: at the floor of the rule, its ink a little under half the row text
  const obInk = by.OB.h * INK[by.OB.src.split('?')[0]][2];
  assert.ok(Math.abs(obInk - S.min * ROW_TEXT) < 0.05, 'Boliviana ink ' + obInk.toFixed(2) + 'px, the floor ' + (S.min * ROW_TEXT).toFixed(2));
  assert.ok(by.OB.w <= b.slotW - 2 * PAD + 0.5, 'Boliviana whole in its slot: ' + by.OB.w.toFixed(1) + ' in ' + (b.slotW - 2 * PAD));
  // the column makes the little room it needs, from Destination, a third at most
  assert.ok(b.need > BASE_SLOT, 'the slot asks for more: ' + b.need.toFixed(1));
  // every other mark keeps its own height
  assert.ok(Math.abs(by.WS.h - K(by.WS.src) * ROW_TEXT) < 0.01, 'WESTJET ' + by.WS.h.toFixed(2));
  assert.ok(Math.abs(by.AC.h - K(by.AC.src) * ROW_TEXT) < 0.01, 'AIR CANADA ' + by.AC.h.toFixed(2));
});

test('the column follows every row the board can show, both directions, so it keeps its width from page to page', () => {
  const R = the('_fidsBoardMarkRatio'), M = the('_fidsRowMarkRatio'), D = the('data');
  const keep = { dep: D.dep, arr: D.arr };
  try {
    D.dep = [{ airline: 'WS' }, { airline: 'PD' }];
    D.arr = [{ airline: 'AC' }];
    assert.equal(R(Date.now()), Math.max(M('WS'), M('PD'), M('AC')), 'Air Canada on the arrivals pages sets the departures pages too');
    assert.equal(R(Date.now()), M('AC'));
    D.arr = [];
    assert.equal(R(Date.now()), Math.max(M('WS'), M('PD')), 'the wider of WestJet and Porter');
    // a lockup of lettering alone counts (Sunwing); one with a symbol (Encore) never goes in the slot
    D.dep = [{ airline: 'WG' }, { airline: 'WR' }];
    assert.ok(M('WG') > 0, 'Sunwing counts');
    assert.equal(R(Date.now()), M('WG'));
  } finally { D.dep = keep.dep; D.arr = keep.arr; }
  // the width of a row is the ratio of its file times the height it is drawn at
  const wm = the('wordmarkSrc'), WM = plainOf(the('IATA_TO_WORDMARK')), asp = the('_logoAspect'), K = the('_markK');
  const ac = ['light', 'dark'].map((v) => wm(WM.AC, v)).map((u) => asp(u) * K(u));
  assert.equal(M('AC'), Math.max(...ac));
  // the board asks the widest mark into the key of its columns
  assert.match(CORE, /\+ '\|' \+ markR\.toFixed\(4\);\n {4}if \(cols\[0\]\.__destColKey === key\) return;/);
});

test('one rule for every carrier: the height of each mark from its own ink, never a size picked for a company', () => {
  const S = plainOf(the('MARK_SIZE')), INK = plainOf(the('LOGO_INK')), K = the('_markK'), inkEm = the('_markInkEm');
  // the rule: a mark five times as wide as tall with an ordinary weight of ink is ref tall
  assert.ok(Math.abs(inkEm([5, 0.38, 1]) - S.ref) < 1e-9);
  // longer is shorter, heavier is shorter, and it is held between min and max
  assert.ok(inkEm([10, 0.38, 1]) < inkEm([5, 0.38, 1]) && inkEm([5, 0.38, 1]) < inkEm([3, 0.38, 1]));
  assert.ok(inkEm([5, 0.6, 1]) < inkEm([5, 0.38, 1]) && inkEm([5, 0.38, 1]) < inkEm([5, 0.2, 1]));
  assert.equal(inkEm([40, 0.9, 1]), S.min);
  assert.equal(inkEm([1, 0.1, 1]), S.max);
  // the floor and the ceiling: never under 13px of a 28px row, never over the 30px the row holds
  assert.ok(S.min * 28 >= 12.99 && S.max * 28 <= 30.01, 'floor ' + S.min * 28 + ', ceiling ' + S.max * 28);
  // a file the table does not hold is drawn as before, 1em, and writes nothing
  assert.equal(K('/logos/nowhere.svg'), 1);
  assert.equal(the('_markKStyle')('/logos/nowhere.svg'), '');
  // a file with room above and below its letters is drawn taller, so its letters are the size of the rule
  const roomy = Object.keys(INK).filter((u) => INK[u][2] < 0.95 && inkEm(INK[u]) / INK[u][2] < S.max);
  assert.ok(roomy.length > 0, 'a file with room above and below its letters');
  for (const u of roomy) assert.ok(Math.abs(K(u) * INK[u][2] - inkEm(INK[u])) < 1e-3, u);
  // and the box itself is never taller than the row holds
  for (const u of Object.keys(INK)) assert.ok(K(u) <= S.max + 1e-9, u + ' ' + K(u));
  // the marks of the Moncton board, from the files: AIR CANADA the shortest, porter the tallest
  const wm = the('wordmarkSrc'), WM = plainOf(the('IATA_TO_WORDMARK'));
  const ink = (c) => { const u = wm(WM[c], 'light'); return K(u) * INK[u.split('?')[0]][2] * 28; };
  const hs = Object.fromEntries(['AC', 'PB', 'PD', 'WS', 'TS'].map((c) => [c, ink(c)]));
  assert.ok(hs.AC < hs.TS && hs.TS < hs.PB && hs.PB < hs.WS && hs.WS < hs.PD, JSON.stringify(hs));
  assert.ok(hs.AC > 13 && hs.AC < 15.5 && hs.PD > 29 && hs.PD <= 30.01, JSON.stringify(hs));
  // the rows write it on the img, the lettering lockup too, and the column counts it
  assert.match(CORE, /const _rowWmSrc = _wordmarkBase \? wordmarkSrc\(_wordmarkBase, _rowWmVariant\) : '';/);
  assert.match(CORE, /`<img class="fids-airline-wordmark" data-code="\$\{_airlineCodeForLogo\}"\$\{_markKStyle\(_rowWmSrc\)\} alt="\$\{_airlineDisplay\}" src="\$\{_rowWmSrc\}"/);
  assert.match(the('_fidsRowLockup')(the('mkLogo')('WG', 'Sunwing')), /^<img class="fids-airline-lockup" style="--mark-em:[\d.]+" data-code="WG"/);
  assert.match(CORE, /var a = _logoAspect\(srcs\[i\]\) \* _markK\(srcs\[i\]\);/);
  // no stylesheet names a company to size it (the first test of this file) and no hand table: the only
  // per-file numbers are the ink of LOGO_INK, written by scripts/logo-aspect/ink.mjs
  assert.match(CORE, /\/\/ logo-ink-table:start \(written by scripts\/logo-aspect\/ink\.mjs from the files, never by hand\)\nconst LOGO_INK = \{\n/);
});

test('LOGO_INK holds every lettering file the rows can draw, and only those', () => {
  const INK = plainOf(the('LOGO_INK'));
  const wm = the('wordmarkSrc'), WM = plainOf(the('IATA_TO_WORDMARK'));
  const want = new Set();
  for (const base of new Set(Object.values(WM))) for (const v of ['light', 'dark']) want.add(wm(base, v).split('?')[0]);
  for (const p of plainOf(the('ROW_LOCKUP_WORDS'))) want.add(p);
  const drawn = [...want].filter((u) => fs.existsSync(path.join(FC, u)));
  const missing = drawn.filter((u) => !INK[u]);
  assert.deepEqual(missing, [], 'run node scripts/logo-aspect/ink.mjs; no ink for:\n' + missing.join('\n'));
  const extra = Object.keys(INK).filter((u) => !drawn.includes(u));
  assert.deepEqual(extra, [], 'run node scripts/logo-aspect/ink.mjs; ink of a file the rows no longer draw:\n' + extra.join('\n'));
  for (const [u, v] of Object.entries(INK)) {
    assert.equal(v.length, 3, u);
    assert.ok(v[0] > 0.3 && v[0] < 40, u + ' ratio ' + v[0]);
    assert.ok(v[1] > 0.02 && v[1] <= 1, u + ' ink ' + v[1]);
    assert.ok(v[2] > 0.2 && v[2] <= 1, u + ' height ' + v[2]);
  }
});

test('a lockup of lettering alone (Sunwing) stands in the slot of the lettering; one with a symbol (Encore) never does', () => {
  const words = the('_fidsLockupIsWords'), mk = the('mkLogo');
  assert.equal(words(mk('WG', 'Sunwing')), true, 'sunwing: lettering alone');
  assert.equal(words(mk('WR', 'WestJet Encore')), false, 'WESTJET, the leaf and encore: a symbol in it');
  const lockup = the('_fidsRowLockup')(mk('WG', 'Sunwing'));
  assert.match(lockup, /^<img class="fids-airline-lockup" style="--mark-em:[\d.]+" data-code="WG"[^>]*data-logo-set="wordmark"/);
  assert.match(CORE, /if \(_airlineStyleForRow !== 'emblem' && !_rowNamesOff && !_wordmarkBase && _logoIsLockup\(_rowMarkHtml\)\) \{\n\s*if \(_fidsLockupIsWords\(_rowMarkHtml\)\) \{\n\s*_rowLabelHtml = _fidsRowLockup\(_rowMarkHtml\);\n\s*_rowMarkHtml = '';\n\s*\} else \{\n\s*_rowMarkHtml = _beltLogo\(_airlineCodeForLogo, f\._airlineName\);\n\s*\}/);
  // Encore: the square mark the belt draws for it (the WestJet leaf), and its name typed beside it
  assert.match(the('_beltLogo')('WR', 'WestJet Encore'), /^<img class="full-logo" data-code="WR" data-logo-set="emblem"[^>]*src="\/logos\/airlines\/canadian\/westjet-2025\/WestJet-leaf-colour\.svg"/);
  // the Safari switch takes the lockup in the slot as it takes a wordmark
  assert.match(FIDS_HTML, /wm: \[\['#fidsTable \.td-airline \.fids-airline-wordmark', '#fidsTable \.td-airline \.fids-airline-wordmark\[data-code\]', '#fidsTable \.td-airline \.fids-airline-lockup'\]/);
});

// ── 4. the hotel lists of the gate, in a stand-in card ─────────────────────
test('a hotel card: one factor for every hotel of the area on every page; a strap logo is drawn whole and takes nobody down', () => {
  const HL = require(path.join(FC, 'js/hotel-list-card.js'));
  // Halifax downtown at 1680x1050: 62 units of height for a logo, 148 of room in its cell, a 28-unit name
  const hotels = [['The Barrington Hotel', 19.57], ['Prince George Hotel', 2.72], ['Muir Hotel', 2.84], ['Delta Halifax', 0.81], ['Cambridge Suites', 8.92],
    ['Courtyard', 6.48], ['Four Points', 4.34], ['The Halliburton', 4.9], ['Commons Inn', 5.11], ['Westin', 3.13]];
  const el = { style: styleOf() };
  const views = [{ style: styleOf() }, { style: styleOf() }];
  views[0].style.setProperty('--hlc-logo-fit', '0.3');
  const cells = hotels.map(() => ({ clientWidth: 184, kind: 'cell' }));
  const imgs = hotels.map(([, r], i) => {
    const im = { style: styleOf(), parentElement: cells[i] };
    im.getBoundingClientRect = () => {
      const fit = parseFloat(el.style.getPropertyValue('--hlc-logo-fit')) || 1;
      const h = 62 * fit, natural = h * r, open = im.style.getPropertyValue('max-width') === 'none';
      return { width: open ? natural : Math.min(natural, 148), height: h };
    };
    return im;
  });
  const name = { kind: 'name' };
  el.querySelectorAll = (sel) => (sel === '.hlc-view' ? views : sel === '.hlc-list .hlc-img' ? imgs : sel === '.hlc-list .hlc-name' ? [name, { kind: 'long name' }] : []);
  const keep = globalThis.getComputedStyle;
  globalThis.getComputedStyle = (n) => (n.kind === 'cell' ? { paddingLeft: '18px', paddingRight: '18px' } : n.kind === 'name' ? { fontSize: '28px' }
    : n.kind === 'long name' ? { fontSize: '19px' } : {});
  try { HL.logos(el); } finally { if (keep) globalThis.getComputedStyle = keep; else delete globalThis.getComputedStyle; }
  const k = parseFloat(el.style.getPropertyValue('--hlc-logo-fit'));
  // Commons Inn (5.11) is the widest that can still be as tall as the name: it sets the card
  assert.equal(k, Math.floor(148 / (62 * 5.11) * 1000) / 1000, 'the factor of the area: ' + k);
  assert.ok(62 * k >= 28, 'every logo at least the name tall: ' + (62 * k).toFixed(1));
  // one factor on the card, none on a page
  for (const v of views) assert.equal(v.style.getPropertyValue('--hlc-logo-fit'), '');
  // the width limit the reading lifted is put back
  for (const im of imgs) assert.equal(im.style.getPropertyValue('max-width'), '');
});
