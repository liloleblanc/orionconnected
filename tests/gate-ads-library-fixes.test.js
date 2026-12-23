'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// v24252 — GATE ADS AND THE LIBRARY IN THE OLD MENU: SMALL FIXES.
//
// The bulk tool (Stock pictures, Sort the library), the library picker (Pick
// from Library) with its upload strip, the framing window of the ads of one
// browser (Middle-Screen Media, Adjust, media-adjust.js) and the background
// addresses window were fixed here in v24252.
//
// v24285 — every one of them went with the old menu: the settings page has
// the library, its kinds, its uploads, the stock pictures, the framing of an
// ad of the library (Fill / Show all and the part kept in view) and the
// background of each TV. The windows that stayed open over a dropdown of the
// menu bar (data-mbar-keep, media-menubar-picker-stays-open.test.js until
// v24285) went with them. Held here: none of it is left on a board, and the
// gate still frames an ad of the library the way the settings page sets it.
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const FC = path.join(ROOT, 'fids-current');
const read = (p) => fs.readFileSync(path.join(FC, p), 'utf8');
const MENU = read('js/menu.js');
const BAR = read('js/menubar.js');
const CORE = read('js/fids-core.js');
const PAGES = ['fids.html', 'gids.html', 'bids.html', 'traffic.html'];

test('the bulk tool, the library picker, the framing window and the background window are gone from the boards', () => {
  assert.ok(!fs.existsSync(path.join(FC, 'js', 'media-adjust.js')), 'media-adjust.js is gone');
  assert.ok(!fs.existsSync(path.join(FC, 'js', 'local-media.js')), 'local-media.js is gone');
  for (const p of PAGES) assert.doesNotMatch(read(p), /media-adjust\.js|local-media\.js/, p + ' loads neither');
  for (const gone of ['mediaLibBulkApply', 'FIDS_MEDIA_PICKER', 'fmpModal', 'MediaAdjust', 'LocalMedia', 'wrangler deploy']) {
    assert.equal(MENU.indexOf(gone), -1, gone + ' is gone from menu.js');
  }
  for (const gone of ['function manageCustomBgUrls(', 'function closeCustomBgManager(', 'customBgManager', 'mediaAdjustOverlay', 'fmpModal']) {
    assert.equal(CORE.indexOf(gone), -1, gone + ' is gone from fids-core.js');
  }
});

test('no window of the menu is kept open over a dropdown any more: data-mbar-keep is gone', () => {
  assert.doesNotMatch(BAR, /data-mbar-keep/, 'the menu bar marks nothing');
  assert.doesNotMatch(MENU, /data-mbar-keep/, 'and the menu opens no such window');
  // a click anywhere on the page shuts every dropdown, as it always did
  assert.match(BAR, /document\.addEventListener\('click', function \(\) \{ closeAll\(\); \}\);/);
});

test('the gate still frames an ad of the library as the settings page sets it: Fill box or Show all, the part kept in view', () => {
  const PAGE = fs.readFileSync(path.join(ROOT, 'settings-site', 'public', 'settings.js'), 'utf8');
  assert.match(PAGE, /posY/, 'the settings page sets the part kept in view');
  assert.match(CORE, /\.fit === 'cover'/, 'the gate reads Fill box');
  assert.match(CORE, /posY/, 'and the part kept in view');
});
