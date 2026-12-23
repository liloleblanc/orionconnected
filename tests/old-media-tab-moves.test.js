'use strict';
// ═══════════════════════════════════════════════════════════════════════════
// v24260 — THE OLD MEDIA TAB MOVES TO THE SETTINGS PAGE.
//
// The Media tab of the old staff menu (menu.html, menu.js, menubar.js) held a
// Library part and an Airlines part. Media on the settings page does the same
// jobs, over the same two records (media-library, media-assignments), for the
// same people: an Admin. So they are gone from the old menu. Two jobs the
// settings page does not have stay, in a small part called Stock pictures:
// the Vecteezy stock search, and sorting the library (moving an item to
// another kind).
//
// These checks pin:
//   1. each copy is gone from the old menu, with the code that only it used;
//   2. its counterpart is on the settings page, for an Admin. That page does
//      not deploy on merge, so it is checked in this tree and in the copy that
//      is live (51885aa7), when git holds it (a shallow checkout skips that);
//   3. the way to it: a link in the rail and in the bar, two plain lines, and
//      an old smSwitchTab('media') that lands on those lines;
//   4. Stock pictures works, and never reads or writes the airline lists, so a
//      list built by hand stays as it was saved and plays in the same order;
//   5. what has no copy on the settings page stays where it was: the library
//      picker window, and the framing of the ads of one browser.
// v24285 — the board menu keeps only what works and is needed: Stock
// pictures (the stock search and the sort), the Media link, the library
// picker and the media of one browser with its framing are gone from the
// boards. The settings page has the stock search, the kind of each item and
// the framing of an ad (fit, posY), saved on the server for every TV.
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const MENU = read('fids-current', 'js', 'menu.js');
const BAR = read('fids-current', 'js', 'menubar.js');
const CORE = read('fids-current', 'js', 'fids-core.js');
const CSS = read('fids-current', 'css', 'menu.css');
const WORKER = read('workers', 'fids-proxy.js');

// HTML comments are stripped until none is left (a marker split around a
// comment cannot survive one pass), then script comments.
const noHtmlComments = (s) => { let prev; do { prev = s; s = s.replace(/<!--[\s\S]*?-->/g, ''); } while (s !== prev); return s; };
const noComments = (src) => noHtmlComments(src).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"\\])\/\/.*$/gm, '$1');
const HTML = noHtmlComments(read('fids-current', 'menu.html'));

const LIVE_COMMIT = '51885aa7';
const at51 = (file) => {
  try {
    return execFileSync('git', ['show', LIVE_COMMIT + ':' + file], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] });
  } catch (e) { return null; }
};
const PAGES = [['this tree', read('settings-site', 'public', 'settings.js')], ['the live copy (' + LIVE_COMMIT + ')', at51('settings-site/public/settings.js')]];

// Each control taken out, the field it wrote, and the control of the settings
// page that writes the same one.
const MOVED = [
  { what: 'the airline list and the custom code box', gone: /mlAssignAirline|mlAssignCustom/,
    there: [/finder\(\{ id: 'ads-airline', label: 'Airline'[^\n]*free: \/\^\[A-Z0-9\]\{2\}\$\//, /id: 'ads-' \+ c, class: 'pill'|pill\(c, 'ads-' \+ c\)/] },
  { what: 'adding an item to an airline (itemIds)', gone: /mlPickerModal|mediaAssignPickItem|mediaPickerConfirm/,
    there: [/button\('Add from the library', \{ id: 'add-ads'/] },
  { what: 'the order (itemIds)', gone: /mediaAssignMove/,
    there: [/button\('Up', \{ id: 'ad-up-' \+ n/, /button\('Down', \{ id: 'ad-down-' \+ n/] },
  { what: 'taking an item off (itemIds)', gone: /mediaAssignRemove/, there: [/button\('Take off', \{ id: 'ad-off-' \+ n/] },
  { what: 'taking turns or one ad only (mode)', gone: /mediaAssignSetMode/,
    there: [/\{ value: 'rotate', label: 'Take turns' \},\s*\{ value: 'single', label: 'One ad only' \}/, /mine\[slot\]\.mode = mode/] },
  { what: 'the main ad (primaryId)', gone: /mediaAssignSetPrimary/, there: [/mine\[slot\]\.primaryId = id/] },
  { what: 'Save Assignments (PUT /api/media-assignments)', gone: /mediaAssignSave|saveAssignments|saveMediaAssignments/,
    there: [/method: 'PUT', path: '\/api\/media-assignments', body: \{ airlines: all \}/] },
  { what: 'Add YouTube (video or playlist)', gone: /mlYT|mediaLibAddYouTube|addYouTubeLibraryItem/,
    there: [/button\('Add a YouTube video or playlist', \{ id: 'add-youtube'/, /method: 'POST', path: '\/api\/media-library\/youtube', body: \{ ytType: ref\.ytType, ytId: id, label: label \}/] },
  { what: 'Upload, with a label', gone: /mlUpload|mediaLibUpload/,
    there: [/button\('Add a file', \{ id: 'add-file'/, /path: '\/api\/media-library\/upload\?label=' \+ encodeURIComponent\(label\) \+ '&category=' \+ forWhat/] },
  { what: 'the name of an item (label)', gone: /mlEditLabel|mediaLibEdit/, there: [/id: 'item-name'/, /body: \{ label: label \}|body\.label = label;/] },
  { what: 'the time on screen and the loop of an item (playback)', gone: /mlEditDuration|mlEditLoop/,
    there: [/id: 'item-seconds'/, /id: 'item-loop'/, /body: \{ playback: body \}|body\.playback = play;/] },
  { what: 'Delete, with its in-use check', gone: /mediaLibDelete|deleteLibraryItem/,
    there: [/button\('Delete it', \{ id: 'delete-item'/, /method: 'DELETE', path: '\/api\/media-library\/'/, /a\.status === 409 && a\.data \? codesOf\(a\.data\.airports\)/] }
];

test('the Library and Airlines controls are gone from the old menu, with the code only they used', () => {
  const code = [HTML, noComments(MENU), noComments(BAR), noComments(CORE), noComments(CSS)].join('\n');
  for (const m of MOVED) assert.doesNotMatch(code, m.gone, m.what);
  assert.doesNotMatch(code, /mediaSubSwitch|mlSubLib|mlSubAssign|_fidsDetachModal|_assignWorking/);
  // no script of the old menu sends a list of the airlines any more
  for (const src of [MENU, BAR, CORE]) assert.doesNotMatch(noComments(src), /method: 'PUT'[\s\S]{0,200}media-assignments|media-assignments'[^)]{0,80}method: 'PUT'/);
});

test('each of those names was in the old menu, so its absence says something', (t) => {
  const was = ['fids-current/menu.html', 'fids-current/js/menu.js', 'fids-current/js/fids-core.js'].map(at51);
  if (was.some((s) => !s)) { t.skip('git does not hold ' + LIVE_COMMIT + ' here (a shallow checkout)'); return; }
  const all = was.join('\n');
  for (const m of MOVED) for (const name of m.gone.source.split('|')) assert.ok(all.includes(name), name + ' (' + m.what + ')');
});

for (const [name, src] of PAGES) {
  test('Media on the settings page in ' + name + ' does each of those jobs, for an Admin', (t) => {
    if (!src) { t.skip('git does not hold ' + LIVE_COMMIT + ' here (a shallow checkout)'); return; }
    for (const m of MOVED) for (const re of m.there) assert.match(src, re, m.what + ': ' + re);
    assert.match(src, /\{ id: 'media', label: 'Media'/, 'the section the links open');
    for (const fn of ['libraryCard', 'itemPanel', 'adsCard']) assert.match(src.slice(src.indexOf('function ' + fn + '(')), /admin = isAdmin\(\)/, fn + ' asks for an Admin');
  });
}

test('the server takes those writes from an Admin alone, as it did: nobody loses or gains a right', () => {
  for (const fn of ['handlePutMediaAssignments', 'handleAddYouTubeLibraryItem', 'handleUploadLibraryItem', 'handlePatchLibraryItem', 'handleDeleteLibraryItem', 'handleVecteezySearch', 'handleVecteezyImport']) {
    const at = WORKER.indexOf('async function ' + fn + '(');
    assert.ok(at > 0, fn);
    assert.match(WORKER.slice(at, at + 700), /isAdmin\(payload\)/, fn);
  }
});

// ── the way there ───────────────────────────────────────────────────────────
test('no Media link and no Stock pictures on a board: the Settings page link of the bar is the way to Media', () => {
  for (const src of [HTML, noComments(MENU), noComments(BAR), noComments(CSS)]) {
    assert.doesNotMatch(src, /smMediaMoved|mbarMediaMoved|smTabMedia|smTab_media|Stock pictures|_initStockPictures|mlLibraryList|mlVz|mlBulk/);
  }
  assert.match(BAR, /var SETTINGS_PAGE = 'https:\/\/settings\.orionconnected\.com\/';/);
  assert.doesNotMatch(noComments(BAR), /#ml[A-Z]/, 'no light-board rule for parts that are gone');
});

const SETTINGS = PAGES[0][1];
test('the settings page does what Stock pictures did: the stock search, and the kind of an item, for an Admin', () => {
  // the stock search: photos, pictures without ground and videos, copied into the library
  assert.match(SETTINGS, /path: '\/api\/vecteezy\/import', body: \{ id: String\(r\.id\), label: label, category: forWhat \}/);
  // the sort: what an item is for, in its window
  assert.match(SETTINGS, /choice\(\{ id: 'item-kind', label: 'What it is for', options: kinds, value: f\.kind, disabled: !admin/);
  assert.match(SETTINGS, /if \(f\.kind !== was\.kind\) body\.category = f\.kind;/);
});

test('a failed read of the library on a board is not the list it keeps', () => {
  const load = CORE.slice(CORE.indexOf('async function loadMediaLibrary('), CORE.indexOf('function getMediaLibrary('));
  assert.equal((load.match(/return \{ items: \[\] \};/g) || []).length, 2);
  assert.match(CORE, /function getMediaLibrary\(\) \{ return _mediaLibCache; \}/);
});

// ── what an airline plays ───────────────────────────────────────────────────
test('a list built by hand in the old menu plays as saved: the same items in the same order, from its main ad', () => {
  const at = CORE.indexOf('\nfunction _resolveAssignedItems(');
  const src = CORE.slice(at, CORE.indexOf('// Kick off a load on page boot', at));
  const ids = ['v3', 'v1', 'v2'];
  const saved = { airlines: { AC: { videos: { mode: 'rotate', itemIds: ids.slice(), primaryId: 'v3' }, images: { mode: 'rotate', itemIds: [], primaryId: null } } } };
  const before = JSON.stringify(saved);
  const ctx = { _mediaAssignCache: saved, _mediaLibCache: { items: ['v1', 'v2', 'v3'].map((id) => ({ id, type: 'video', category: 'ads' })) } };
  vm.createContext(ctx);
  vm.runInContext(src, ctx);
  const got = ctx.getAssignedVideosForAirline('AC');
  assert.deepEqual(Array.from(got, (x) => x.item.id), ids);
  assert.ok(got.every((x) => x.mode === 'rotate' && x.primaryId === 'v3'));
  assert.equal(JSON.stringify(ctx._mediaAssignCache), before, 'and reading it changes nothing');
});

// ── what is left ────────────────────────────────────────────────────────────
test('the library picker and the media of one browser are gone; the boards read the library and the lists alone', () => {
  assert.doesNotMatch(noComments(MENU) + noComments(CORE), /FIDS_MEDIA_PICKER|MediaAdjust|LocalMedia/);
  assert.doesNotMatch(HTML, /id="lmUrl"|id="lmList"|smTab_customize/);
  for (const f of ['local-media.js', 'media-adjust.js']) assert.equal(fs.existsSync(path.join(ROOT, 'fids-current', 'js', f)), false, f);
  // what a board keeps of FIDS_MEDIA: reading, no writing
  const media = CORE.slice(CORE.indexOf('window.FIDS_MEDIA = {'), CORE.indexOf('};', CORE.indexOf('window.FIDS_MEDIA = {')));
  for (const k of ['loadLibrary', 'getLibrary', 'loadAssignments', 'getAssignments']) assert.match(media, new RegExp('\\n  ' + k + ': '), k);
  for (const k of ['uploadFile', 'updateItem', 'vecteezySearch', 'vecteezyImport']) assert.doesNotMatch(media, new RegExp('\\n  ' + k + ': '), k);
  // no board reads the media one browser kept
  assert.doesNotMatch(noComments(CORE), /fids_local_media/);
  assert.doesNotMatch(PAGES[0][1], /fids_local_media/);
});
