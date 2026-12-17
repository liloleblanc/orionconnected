'use strict';

// v24223 — PICKING AIRLINE ADS FROM THE MENU BAR MUST NOT THROW THE PICKS AWAY.
//
// On a wide screen the staff console lives in the menu bar: Media is one of its
// dropdowns. The picker that adds videos or pictures to an airline (and the
// library editor, Pick from Library, the ad framing window) is moved to the
// page body so it can cover the screen. The menu bar shuts every dropdown on
// any click on the page, and a click inside that window is a click on the
// page: ticking a video shut Media. Opening Media again fires the tab
// activation, which reloaded the saved lists over the unsaved ones and cleared
// the airline, so the picks were gone before Save Assignments could be
// pressed. Seen on the live board with real clicks; the v23752 picker test
// below covered the dialog itself, not the dropdown around it.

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
    'the old closer that shut Media on every click must be gone');
});

test('the bar does not fold away while such a window is open', () => {
  assert.match(BAR, /\|\| smOpen \|\| keptWindowOpen\(\)\) \{ armHide\(\); return; \}/);
});

test('every window the console moves to the body is marked', () => {
  const detach = new Function(lift(MENU, 'function _fidsDetachModal(') + '; return _fidsDetachModal;')();
  const attrs = {};
  const body = { appendChild(n) { n.parentElement = body; } };
  global.document = { body };
  try {
    const modal = { parentElement: null, setAttribute(k, v) { attrs[k] = v; } };
    assert.equal(detach(modal), modal);
    assert.equal(modal.parentElement, body);
    assert.ok('data-mbar-keep' in attrs, 'the Media picker and library editor are marked');
    assert.equal(detach(null), null, 'a missing window is no error');
  } finally { delete global.document; }
  // Pick from Library (FIDS_MEDIA_PICKER) and the ad framing window build their own
  assert.match(MENU, /modal\.setAttribute\('data-mbar-keep', ''\);[^\n]*\n\s*document\.body\.appendChild\(modal\);/);
  assert.match(ADJ, /ov\.setAttribute\('data-mbar-keep', ''\);[^\n]*\n\s*document\.body\.appendChild\(ov\);/);
});

// Run the real _onMediaTabOpen against stubs.
async function openMedia(state) {
  const calls = { assignments: 0, library: 0, flash: null, editor: 0, reset: 0 };
  const src = `
    var _libCache = state.lib, _assignWorking = state.working, _currentAirline = state.airline;
    var _assignDirty = state.dirty;
    function _renderLibrary() {}
    function _renderAssignEditor() { calls.editor++; }
    function _hideAssignEditor() { calls.reset++; }
    function _assignFlash(m) { calls.flash = m; }
    ${lift(MENU, 'async function _onMediaTabOpen(')}
    return _onMediaTabOpen().then(function () { return { working: _assignWorking, airline: _currentAirline }; });
  `;
  const sel = { value: '', querySelector: () => ({}) };
  const ed = { style: { display: 'none' } };
  const document = { getElementById: (id) => (id === 'mlAssignAirline' ? sel : id === 'mlAssignEditor' ? ed : null) };
  const window = { FIDS_MEDIA: {
    loadLibrary: async () => { calls.library++; return { items: [] }; },
    loadAssignments: async () => { calls.assignments++; return { airlines: { AC: { videos: { itemIds: [] }, images: { itemIds: [] } } } }; }
  } };
  const out = await new Function('state', 'calls', 'document', 'window', 'console', src)(state, calls, document, window, { error() {} });
  return { out, calls, sel, ed };
}

test('opening Media again keeps picks that are not saved yet', async () => {
  const working = { airlines: { AC: { videos: { mode: 'rotate', itemIds: ['v1'], primaryId: 'v1' }, images: { mode: 'rotate', itemIds: [], primaryId: null } } } };
  const { out, calls, sel, ed } = await openMedia({ working, airline: 'AC', dirty: true, lib: null });
  assert.equal(calls.assignments, 0, 'the saved lists are not loaded over the unsaved ones');
  assert.deepEqual(out.working.airlines.AC.videos.itemIds, ['v1']);
  assert.equal(out.airline, 'AC', 'the airline being edited stays chosen');
  assert.equal(sel.value, 'AC');
  assert.equal(ed.style.display, '', 'its editor stays on screen');
  assert.equal(calls.editor, 1);
  assert.match(calls.flash, /Not saved yet\. Press Save Assignments/);
  assert.equal(calls.library, 1, 'the library itself is still refreshed');
});

test('with nothing unsaved, opening Media loads the saved lists as before', async () => {
  const { out, calls } = await openMedia({ working: null, airline: null, dirty: false, lib: null });
  assert.equal(calls.assignments, 1);
  assert.ok(out.working.airlines.AC);
  assert.equal(out.airline, null);
  assert.equal(calls.reset, 1);
});

test('every change to an airline list counts as unsaved, and Save clears it', () => {
  for (const fn of ['mediaAssignSetMode', 'mediaAssignMove', 'mediaAssignRemove', 'mediaAssignSetPrimary', 'mediaPickerConfirm']) {
    assert.match(lift(MENU, 'window.' + fn + ' = function'), /_assignTouched\(\);/, fn + ' marks the lists unsaved');
  }
  const save = lift(MENU, 'window.mediaAssignSave = async function');
  assert.match(save, /await window\.FIDS_MEDIA\.saveAssignments\(_assignWorking\);\s*_assignDirty = false;/,
    'only a save that went through clears it');
});

test('choosing an airline before the lists have loaded is no error', () => {
  const src = `
    var _assignWorking = null, _currentAirline = null;
    function _renderAssignEditor() {}
    ${lift(MENU, 'function _selectAirline(')}
    _selectAirline('ac');
    return { w: _assignWorking, a: _currentAirline };
  `;
  const out = new Function('document', src)({ getElementById: () => null });
  assert.equal(out.a, 'AC');
  assert.deepEqual(out.w.airlines.AC.videos.itemIds, []);
});
