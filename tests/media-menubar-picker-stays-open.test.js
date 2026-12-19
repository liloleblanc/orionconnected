'use strict';

// v24223 — A WINDOW OPENED FROM THE MENU BAR MUST NOT SHUT ITS DROPDOWN.
//
// On a wide screen the staff console lives in the menu bar, one dropdown per
// part. A window opened from a dropdown (Pick from Library, the ad framing
// window) sits on the page body, so it can cover the screen. The menu bar shuts
// every dropdown on any click on the page, and a click inside that window is a
// click on the page: a pick shut the dropdown it was made from. Such a window
// is marked data-mbar-keep.
//
// This began with the pick window of the Media tab, which lost unsaved picks
// that way. The ads of each airline are on the settings page since v24260, so
// that window, and the tests of its unsaved lists, are gone
// (old-media-tab-moves.test.js); the two windows below still open this way.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const MENU = fs.readFileSync(path.join(ROOT, 'fids-current', 'js', 'menu.js'), 'utf8');
const BAR = fs.readFileSync(path.join(ROOT, 'fids-current', 'js', 'menubar.js'), 'utf8');
const ADJ = fs.readFileSync(path.join(ROOT, 'fids-current', 'js', 'media-adjust.js'), 'utf8');

function lift(src, head) {
  const at = src.indexOf(head);
  assert.ok(at >= 0, 'must still define: ' + head);
  let d = 0;
  for (let k = src.indexOf('{', at); k < src.length; k++) {
    if (src[k] === '{') d++;
    else if (src[k] === '}') { d--; if (d === 0) return src.slice(at, k + 1); }
  }
  throw new Error('unterminated ' + head);
}

test('a click inside a window marked data-mbar-keep leaves the dropdowns open', () => {
  const inKept = new Function(lift(BAR, 'function inKeptWindow(') + '; return inKeptWindow;')();
  const inside = { closest: (sel) => (sel === '[data-mbar-keep]' ? {} : null) };
  const outside = { closest: () => null };
  assert.equal(inKept(inside), true);
  assert.equal(inKept(outside), false);
  assert.equal(inKept(null), false);
  assert.equal(inKept({}), false, 'a target with no closest (a text node) is outside');
  // the page-wide closer asks first, then shuts the dropdowns
  assert.match(BAR, /document\.addEventListener\('click', function \(e\) \{ if \(inKeptWindow\(e && e\.target\)\) return; closeAll\(\); \}\);/);
  assert.doesNotMatch(BAR, /document\.addEventListener\('click', function \(\) \{ closeAll\(\); \}\);/,
    'the old closer that shut the dropdown on every click must be gone');
});

test('the bar does not fold away while such a window is open', () => {
  assert.match(BAR, /\|\| smOpen \|\| keptWindowOpen\(\)\) \{ armHide\(\); return; \}/);
});

test('every window the console opens on the body is marked', () => {
  // Pick from Library (FIDS_MEDIA_PICKER) and the ad framing window build their own
  assert.match(MENU, /modal\.setAttribute\('data-mbar-keep', ''\);[^\n]*\n\s*document\.body\.appendChild\(modal\);/);
  assert.match(ADJ, /ov\.setAttribute\('data-mbar-keep', ''\);[^\n]*\n\s*document\.body\.appendChild\(ov\);/);
});
