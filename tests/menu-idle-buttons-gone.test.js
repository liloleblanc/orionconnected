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
//   2. nothing else left Customize: its sections, in order;
//   3. why a value saved before does no harm, so that a later change of the
//      band, or of the baggage screens, is checked against it;
//   4. Clear what this screen keeps for itself takes the old values out.
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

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
  assert.ok(called.size > 15, 'the menu has presses: ' + [...called].join(', '));
  for (const n of called) assert.match(js, new RegExp('function ' + n + '\\(|window\\.' + n + '\\s*='), n + ' is called by a control of the menu');
  // the reverse, for the functions of Customize with a name of their own (cu...)
  const made = [...CODE.matchAll(/function (cu[A-Z]\w*)\(/g)].map((m) => m[1]);
  assert.ok(made.includes('cuResetAll'));
  for (const n of made) {
    const used = called.has(n) || (js.match(new RegExp('(?<![\\w$])' + n + '(?![\\w$])', 'g')) || []).length > 1;
    assert.ok(used, n + ' has no control and no caller left');
  }
});

test('nothing else left Customize: the same sections, in the same order, and the line that says where the row size is', () => {
  const tab = HTML.slice(HTML.indexOf('<div id="smTab_customize"'), HTML.indexOf('<div id="smTab_airport"'));
  const labels = [...tab.matchAll(/<div class="sm-label"[^>]*>([\s\S]*?)<\/div>/g)].map((m) => m[1].split('<')[0].replace(/\s+/g, ' ').trim());
  assert.deepEqual(labels, ['Theme and colours', 'Day &amp; night', 'Font', 'Row size', 'GIDS Gate Blocks', 'Ticker Messages', 'Logos', 'Middle-Screen Media', 'Display Options', 'Background']);
  const at = tab.indexOf('>Row size</div>');
  assert.match(tab.slice(at), /^>Row size<\/div>\s*<div class="sm-moved"[^>]*>The departures and arrivals boards: the <a href="https:\/\/settings\.orionconnected\.com\/#look"[^>]*>settings page<\/a> \(Look, Row size\), for every screen of the airport\.<\/div>\s*<div class="sm-label" data-sec="blocks">/);
  // a section goes to the roles of the last data-sec before it (editor-roles.js):
  // the row size line is for the same people as the Font line above it, as before
  assert.equal([...tab.slice(0, at).matchAll(/data-sec="([\w-]+)"/g)].pop()[1], 'look-adv');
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

test('Clear what this screen keeps for itself takes an old position and an old row size out of this browser', () => {
  const run = (o) => {
    const store = { fids_customize_YQM: '{"logoPosition":"right","logoSize":"large","savedAt":5}', fids_bag_size_YQM: 'large', fids_customize_YHZ: '{"logoSize":"large"}', fids_bag_size_YHZ: 'large' };
    const seen = { unmarked: [], painted: 0, applied: [] };
    vm.runInNewContext(lift(MENU, '_cuStorageKey') + lift(MENU, 'cuResetAll') + ';cuResetAll();', {
      localStorage: { removeItem: (k) => { delete store[k]; } }, _acGetToken: () => (o.signed ? 'tok' : null), _acCurrentCode: () => 'YQM',
      fidsCanEdit: () => o.edit, fidsDeviceUnmark: (k) => seen.unmarked.push(k), _cuPaintForm() { seen.painted++; }, applyAirportConfigToBoard: (c) => seen.applied.push(c)
    });
    return [Object.keys(store).sort(), seen];
  };
  assert.deepEqual(run({ signed: true, edit: true }), [['fids_bag_size_YHZ', 'fids_customize_YHZ'], { unmarked: ['fids_bag_size_YQM'], painted: 1, applied: ['YQM'] }], 'of this airport, and no other');
  assert.deepEqual(run({ signed: false, edit: false }), [['fids_bag_size_YHZ', 'fids_bag_size_YQM', 'fids_customize_YHZ', 'fids_customize_YQM'], { unmarked: [], painted: 0, applied: [] }], 'signed out: nothing');
});
