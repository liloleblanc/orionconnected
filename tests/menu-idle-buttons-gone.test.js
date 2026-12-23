'use strict';
// ═══════════════════════════════════════════════════════════════════════════
// v24267 — TWO CHOICES OF CUSTOMIZE THAT CHANGED NO SCREEN ARE GONE.
//
// Logo Position (Left, Right): the band every board wears (silk) sets the
// logo in its middle, whatever the position says. Row size of this baggage
// screen (Small, Medium, Large): the hall board and the belt sign size their
// rows by the room they have. Before they went, each board was drawn with each
// value saved by its button and the pictures were the same, pixel for pixel.
//
// Held here:
//   1. the buttons, their notes, their handlers and their styles are gone, and
//      no handler of the menu is left without its button, nor the reverse;
//   2. v24285 — Customize is gone with the old menu; Board has its parts, in
//      order;
//   3. why a value saved before does no harm, so that a later change of the
//      band, or of the baggage screens, is checked against it;
//   4. v24285 — a value saved before is not read at all any more, so Clear
//      what this screen keeps for itself went with Customize.
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const FC = path.join(ROOT, 'fids-current');
const read = (...p) => fs.readFileSync(path.join(FC, ...p), 'utf8');
const MENU = read('js', 'menu.js');
const CORE = read('js', 'fids-core.js');

// HTML comments are stripped until none is left (a marker split around a
// comment cannot survive one pass), then script comments.
const noHtmlComments = (s) => { let prev; do { prev = s; s = s.replace(/<!--[\s\S]*?-->/g, ''); } while (s !== prev); return s; };
const noComments = (src) => noHtmlComments(src).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"\\])\/\/.*$/gm, '$1');
const HTML = noHtmlComments(read('menu.html'));
const CODE = noComments(MENU);
const css = (f) => read('css', f).replace(/\/\*[\s\S]*?\*\//g, '');

/** A function of a source by its name, matched brace for brace past strings and comments. */
function lift(src, name) {
  const at = src.indexOf('function ' + name + '(');
  assert.ok(at >= 0, name);
  let d = 0;
  for (let i = src.indexOf('{', at); i < src.length; i++) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') { i = src.indexOf('\n', i); continue; }
    if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i) + 1; continue; }
    if (c === "'" || c === '"' || c === '`') { for (i++; src[i] !== c; i++) if (src[i] === '\\') i++; continue; }
    if (c === '{') d++;
    else if (c === '}' && --d === 0) return src.slice(at, i + 1);
  }
  throw new Error('no end: ' + name);
}

test('the two choices are gone from the menu: the buttons, their notes, their handlers and their styles', () => {
  assert.doesNotMatch(HTML, /Logo Position|Row size of this baggage screen/);
  const ids = ['cuPosLeft', 'cuPosRight', 'cuCloudSyncNote', 'cuBagSize', 'cuSizeSmall', 'cuSizeMedium', 'cuSizeLarge', 'cuSizeNote', 'cuSizeTv'];
  const fns = ['cuSetPosition', 'cuSetPositionUI', 'cuSetSize', '_cuLightSize', '_cuShownSize', '_cuOnBags', '_applyLogoSize', '_cuSaveBagSize', '_cuKeep', '_cuApplyHere', '_cuSyncNote', '_cuCloudSend', '_cuCloudPush', '_cuCloudTimer', '_cuCloudPending', '_cuLoad'];
  const files = [];
  (function walk(dir) { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const f = path.join(dir, e.name); if (e.isDirectory()) { if (/^(css|js|studio|fids-current)$/.test(e.name)) walk(f); } else if (/\.(html|js|css)$/.test(e.name)) files.push(f); } })(FC);
  assert.ok(files.length > 40, 'the boards are read');
  for (const f of files) {
    const src = noComments(fs.readFileSync(f, 'utf8'));
    for (const n of ids.concat(fns)) assert.ok(!new RegExp('(^|[^\\w$])' + n + '(?![\\w$])').test(src), n + ' in ' + path.relative(FC, f));
  }
  // and the menu writes neither value, here or to the airport
  assert.doesNotMatch(CODE, /logoPosition|logoSize|fidsLogoSize/);
});

test('every press in the menu has its function, and every function made for a press of Customize has its control', () => {
  const pages = ['fids.html', 'gids.html', 'bids.html', 'traffic.html'];
  const js = fs.readdirSync(path.join(FC, 'js')).filter((f) => f.endsWith('.js')).map((f) => noComments(read('js', f))).join('\n')
    + pages.map((f) => noComments(read(f))).join('\n');
  const called = new Set();
  for (const m of HTML.matchAll(/\son(?:click|change|input|keydown|submit)="([^"]*)"/g)) for (const c of m[1].matchAll(/(?<![.\w$])([A-Za-z_$][\w$]*)\s*\(/g)) if (!/^(if|typeof|return|function)$/.test(c[1])) called.add(c[1]);
  assert.ok(called.size >= 8, 'the menu has presses: ' + [...called].join(', '));
  for (const n of called) assert.match(js, new RegExp('function ' + n + '\\(|window\\.' + n + '\\s*='), n + ' is called by a control of the menu');
  // the reverse, for the functions of the menu with a name of their own (cu...)
  const made = [...CODE.matchAll(/function (cu[A-Z]\w*)\(/g)].map((m) => m[1]);
  assert.deepEqual(made, ['cuSaveKeptSets'], 'Save to the airport of the colour sets is the one left');
  for (const n of made) {
    const used = called.has(n) || (js.match(new RegExp('(?<![\\w$])' + n + '(?![\\w$])', 'g')) || []).length > 1;
    assert.ok(used, n + ' has no control and no caller left');
  }
});

test('Customize is gone, and Board has its parts in order: languages, departures or arrivals, the way it stands, Show only', () => {
  assert.equal(HTML.indexOf('id="smTab_customize"'), -1, 'no Customize');
  const tab = HTML.slice(HTML.indexOf('<div id="smTab_display"'), HTML.indexOf('<div id="smTab_search"'));
  const labels = [...tab.matchAll(/<div class="sm-label[^"]*"[^>]*>([\s\S]*?)<\/div>/g)].map((m) => m[1].split('<')[0].replace(/\s+/g, ' ').trim());
  assert.deepEqual(labels, ['Languages', 'Departures or arrivals', 'How the screen stands', 'Show only']);
  assert.doesNotMatch(tab, /pick 1 or 2/i, 'no Pick 1 or 2');
});

test('a logo position saved before draws nothing else: over 700 px the band sets its three parts itself', () => {
  // the only styles that read the position
  const readers = fs.readdirSync(path.join(FC, 'css')).filter((f) => f.endsWith('.css') && /data-fids-layout/.test(css(f)));
  assert.deepEqual(readers, ['flight-display.css', 'mobile.css']);
  const rules = [...css('flight-display.css').matchAll(/body\[data-fids-layout="right"\] ([^{]+)\{([^}]*)\}/g)].map((m) => [m[1].trim(), m[2].replace(/\s+/g, ' ').trim()]);
  assert.deepEqual(rules, [
    ['.fids-banner', 'flex-direction: row-reverse; padding: 0 96px 0 36px;'],
    ['.fids-banner-board', 'margin-left: 0; margin-right: auto; margin-left: 200px;'],
    ['.fids-banner-time-block', '']
  ]);
  // each part is out of the flow of the band, and the board label gives its margin up
  const band = css('display-overrides.css');
  for (const look of ['silk', 'silk-acadian']) for (const part of ['.fids-banner-time-block', '.fids-airport-pill', '.fids-banner-board']) {
    const own = [...band.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find((m) => m[1].split(',').map((x) => x.trim()).includes('body[data-fids-banner="' + look + '"] ' + part) && /position: absolute !important/.test(m[2]));
    assert.ok(own, look + ' ' + part);
    if (part === '.fids-banner-board') assert.match(own[2], /margin: 0 !important/);
  }
});

test('a row size saved on a baggage screen before draws nothing else: no style of the hall board or of the belt sign reads it', () => {
  for (const f of fs.readdirSync(path.join(FC, 'css')).filter((n) => n.endsWith('.css'))) assert.doesNotMatch(css(f), /data-fids-logo-size[^{},]*\.b[35]-/, f);
  // the hall board returns before the size is read; the belt sign takes it for the first guess of a page only
  const at = CORE.indexOf('if (_bids5On(iata)) { _b5Render(bView, iata, now); return; }');
  assert.ok(at > 0 && at < CORE.indexOf('const _logoSize = document.body.dataset.fidsLogoSize || BOARD_DENSITY_FALLBACK;'));
  assert.match(CORE, /const _rows = bView\.querySelectorAll\('\.b3-row, \.bidsv2-flight-row'\);/, 'and the page is then measured on the rows drawn');
});

test('an old position and an old row size kept in this browser are read by nothing, so nothing has to clear them', () => {
  // v24285 — the boards follow the airport record (logoPosition, logoSize)
  // and the line of a baggage TV; the copy of one browser is not read
  assert.doesNotMatch(CORE, /fids_customize_' \+|fids_bag_size_' \+|function fidsDeviceLook\(|function fidsBagRowSize\(/);
  assert.doesNotMatch(CODE, /function cuResetAll\(|function _cuStorageKey\(/, 'Clear what this screen keeps for itself is gone');
  assert.match(lift(CORE, '_fidsRowSize'), /^function _fidsRowSize\(iata, adminCfg\)/, 'the row size of a board is the one of its airport');
});
