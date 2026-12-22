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
const PANEL = (() => {
  const at = HTML.indexOf('<div id="smTab_media"');
  return HTML.slice(at, HTML.indexOf('\n    </div>\n', at));
})();
const MODULE = (() => {
  const at = MENU.indexOf('(function _initStockPictures() {');
  assert.ok(at > 0, 'menu.js has the Stock pictures part');
  return MENU.slice(at, MENU.indexOf('\n})();', at) + 6);
})();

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
test('Media is a link to Media on the settings page, in the rail and in the bar, for Admins', () => {
  assert.match(HTML, /<a class="sm-tab sm-tab-admin" id="smMediaMoved" data-operator href="https:\/\/settings\.orionconnected\.com\/#media" target="_blank" rel="noopener noreferrer"[^>]*style="display:none;[^"]*">Media ↗<\/a>/);
  assert.match(BAR, /\{ title: 'Media',\s+tab: 'mbarMediaMoved', gateBtn: 'smMediaMoved', href: SETTINGS_PAGE \+ '#media' \}/);
  assert.match(MENU, /\['smTabAirport', 'smMediaMoved', 'smTabMedia', 'smUsersMoved', 'smSectionAdmin'\]/, 'the Admin check shows it');
  assert.match(CSS, /#smMediaMoved::before,\n\.sm-tab\[data-tab="media"\]::before \{/, 'with its icon');
});

test('Stock pictures opens on two plain lines that say where the rest went', () => {
  assert.match(HTML, /<button class="sm-tab sm-tab-admin" data-tab="media" id="smTabMedia" onclick="smSwitchTab\('media'\)" style="display:none;">Stock pictures<\/button>/);
  assert.match(BAR, /\{ title: 'Stock pictures', tab: 'smTab_media', gateBtn: 'smTabMedia' \}/);
  assert.match(PANEL, /^<div id="smTab_media" class="sm-tab-content" data-operator>\s*<div class="sm-label"[^>]*>Moved to the settings page<\/div>\s*<div id="mlMoved"/, 'the lines come first');
  const links = [...PANEL.matchAll(/<a href="([^"]+)" ([^>]*)>([^<]+)<\/a>/g)];
  assert.deepEqual(links.map((l) => l[3]), ['Media, Ads by airline', 'Media, Library']);
  for (const l of links) {
    assert.equal(l[1], 'https://settings.orionconnected.com/#media');
    assert.match(l[2], /target="_blank" rel="noopener noreferrer"/, 'a new tab, no opener');
  }
});

// ── Stock pictures, run ─────────────────────────────────────────────────────
const LIB = () => ({ items: [
  { id: 'yt', type: 'video', source: 'youtube', ytType: 'playlist', ytId: 'PLabc', label: 'Summer', category: 'ads' },
  { id: 'vz', type: 'image', source: 'vecteezy', url: 'https://example.com/v.jpg', sizeBytes: 2048, label: 'Harbour <b>"x"', category: 'ads', attribution: { required: true } },
  { id: 'up', type: 'image', source: 'upload', url: 'https://example.com/u.png', sizeBytes: 900, label: 'Tail', category: 'airline-logo' }
] });
function stock(o) {
  const els = {}, calls = [], asked = [];
  const el = (id) => els[id] || (els[id] = { id, style: {}, value: '', textContent: '', innerHTML: '' });
  el('mlBulkCategory').options = [...PANEL.slice(PANEL.indexOf('<select id="mlBulkCategory"')).split('</select>')[0].matchAll(/<option value="([^"]+)">([^<]+)</g)].map((m) => ({ value: m[1], text: m[2].replace('&amp;', '&') }));
  Object.defineProperty(els.mlBulkCategory, 'selectedIndex', { get() { return this.options.findIndex((o) => o.value === this.value); } });
  ['mlLibraryList', 'mlItemCount', 'mlBulkCount', 'mlBulkCategory', 'mlBulkFlash', 'mlVzTerm', 'mlVzType', 'mlVzResults', 'mlVzStatus', 'mlLibFlash', 'mlFilterAll', 'mlFilterVideo', 'mlFilterImage'].forEach(el);
  // fail: the server does not answer. The boards then get an empty list that is
  // not the one they keep (loadMediaLibrary, fids-core.js).
  let lib = o && o.nothingYet ? null : LIB(), fail = false;
  const refuse = (what) => () => { throw new Error('Stock pictures touched ' + what); };
  const ctx = {
    document: { getElementById: (id) => els[id] || null },
    console: { error() {}, warn() {}, log() {} }, setTimeout() {}, confirm: (m) => { asked.push(m); return true; },
    localStorage: new Proxy({}, { get: refuse('localStorage') }), fetch: refuse('the network itself')
  };
  ctx.window = ctx;
  ctx.smSwitchTab = (t) => calls.push(['tab', t]);
  ctx.FIDS_MEDIA = {
    loadLibrary: async (fresh) => { calls.push(['load', fresh]); if (fail) return { items: [] }; lib = lib || LIB(); return lib; }, getLibrary: () => lib,
    loadAssignments: refuse('the airline lists'), getAssignments: refuse('the airline lists'),
    updateItem: async (id, patch) => {
      calls.push(['update', id, JSON.stringify(patch)]);
      lib = { items: lib.items.map((i) => (i.id === id ? Object.assign({}, i, patch) : i)) };
      return lib.items.find((i) => i.id === id);
    },
    vecteezySearch: async () => ({ resources: [], totalResources: 0 }),
    vecteezyImport: async (...a) => { calls.push(['import', ...a]); lib = { items: lib.items.concat({ id: 'new', type: 'image', source: 'vecteezy', label: a[1], category: a[2] }) }; return lib.items[3]; }
  };
  vm.createContext(ctx);
  vm.runInContext(MODULE, ctx);
  return { ctx, els, calls, asked, down: (v) => { fail = v; } };
}
const settle = () => new Promise((r) => setImmediate(r));

test('an old way to the Media tab opens Stock pictures, which reads the library and no airline list', async () => {
  const S = stock();
  S.ctx.smSwitchTab('media');
  await settle();
  assert.deepEqual(S.calls, [['tab', 'media'], ['load', true]]);
  assert.equal(S.els.mlItemCount.textContent, '3 items');
  const list = S.els.mlLibraryList.innerHTML;
  assert.equal((list.match(/class="ml-bulk-cb"/g) || []).length, 3, 'a tick box on every item');
  assert.match(list, /credit required/, 'a stock picture that needs a credit says so');
  assert.match(list, /Harbour &lt;b&gt;&quot;x&quot;/, 'a name is written as text');
  assert.doesNotMatch(list, /Edit|Delete/, 'neither is here any more');
  S.ctx.smSwitchTab('customize');
  await settle();
  assert.equal(S.calls.filter((c) => c[0] === 'load').length, 1, 'another tab reads nothing');
});

test('the sort moves one item, or all that show, to another kind, and writes nothing else', async () => {
  const S = stock();
  S.ctx.smSwitchTab('media');
  await settle();
  S.ctx.mediaLibBulkSelect('up', true);
  assert.equal(S.els.mlBulkCount.textContent, 1);
  S.els.mlBulkCategory.value = 'ads';
  await S.ctx.mediaLibBulkApply();
  assert.deepEqual(S.calls.filter((c) => c[0] === 'update'), [['update', 'up', '{"category":"ads"}']]);
  assert.deepEqual(S.asked, ['Move 1 item to Ads & Slides?'], 'it asks first, with the kind by its name');
  assert.match(S.els.mlBulkFlash.textContent, /Moved 1 item\./);
  // all that show: the pictures, not the playlist
  S.ctx.mediaLibFilter('image');
  assert.equal(S.els.mlItemCount.textContent, '2 items');
  S.ctx.mediaLibBulkSelectAll(true);
  S.els.mlBulkCategory.value = 'background';
  await S.ctx.mediaLibBulkApply();
  assert.deepEqual(S.calls.filter((c) => c[0] === 'update').slice(1).map((c) => c[1]).sort(), ['up', 'vz']);
  S.ctx.mediaLibBulkSelectAll(false);
  assert.equal(S.els.mlBulkCount.textContent, 0);
});

test('a tick on an item that is gone from the library is dropped when the part opens again', async () => {
  const S = stock();
  S.ctx.smSwitchTab('media');
  await settle();
  S.ctx.mediaLibBulkSelect('gone-since', true);
  S.ctx.mediaLibBulkSelect('yt', true);
  S.ctx.smSwitchTab('media');
  await settle();
  assert.equal(S.els.mlBulkCount.textContent, 1);
});

test('a ticked item that the filter hides moves too, and the question says so', async () => {
  const S = stock();
  S.ctx.smSwitchTab('media');
  await settle();
  S.ctx.mediaLibBulkSelect('yt', true);
  S.ctx.mediaLibBulkSelect('up', true);
  S.ctx.mediaLibFilter('image');
  S.els.mlBulkCategory.value = 'background';
  await S.ctx.mediaLibBulkApply();
  assert.deepEqual(S.asked, ['Move 2 items to Background? The filter hides 1 of them now.']);
});

test('a library that cannot be read is not an empty one: the list and the ticks stay, and a line says so', async () => {
  const S = stock();
  S.ctx.smSwitchTab('media');
  await settle();
  S.ctx.mediaLibBulkSelect('yt', true);
  S.ctx.mediaLibBulkSelect('up', true);
  S.down(true);
  S.ctx.smSwitchTab('media');
  await settle();
  assert.equal(S.els.mlBulkCount.textContent, 2, 'the ticks stay');
  assert.equal(S.els.mlItemCount.textContent, '3 items');
  assert.match(S.els.mlLibraryList.innerHTML, /^<div role="status"[^>]*>The library could not be read just now\. This is the list from before\. Close this and open it again\.<\/div>/);
  assert.equal((S.els.mlLibraryList.innerHTML.match(/data-item-id="\w+" checked/g) || []).length, 2);
  // and it goes with the next good read
  S.down(false);
  S.ctx.smSwitchTab('media');
  await settle();
  assert.doesNotMatch(S.els.mlLibraryList.innerHTML, /could not be read/);
  assert.equal(S.els.mlBulkCount.textContent, 2);
});

test('with nothing read yet, a failed read never says the library is empty', async () => {
  const S = stock({ nothingYet: true });
  S.down(true);
  S.ctx.smSwitchTab('media');
  await settle();
  assert.match(S.els.mlLibraryList.innerHTML, />The library could not be read\. Close this and open it again\.</);
  assert.doesNotMatch(S.els.mlLibraryList.innerHTML, /Nothing here/);
  assert.equal(S.els.mlItemCount.textContent, '', 'and no count of 0');
  // the boards do hand back such a list: not the one they keep
  const load = CORE.slice(CORE.indexOf('async function loadMediaLibrary('), CORE.indexOf('function getMediaLibrary('));
  assert.equal((load.match(/return \{ items: \[\] \};/g) || []).length, 2);
  assert.match(CORE, /function getMediaLibrary\(\) \{ return _mediaLibCache; \}/);
});

test('on a light board the boxes that stay dark have white ink', () => {
  // menubar.js paints every word of a dropdown navy on a light board; these
  // selectors carry an id, so they win over that rule
  assert.match(BAR, /'body\.fids-light-board \.mbar-panel \.sm-tab-content \*\{color:#16283C !important;\}'/);
  for (const id of ['#mlLibraryList \\*', '#mlVzResults \\*', '#mlLibFlash', '#mlFilterAll', '#mlFilterVideo',
    '#mlBulkPanel \\*:not\\(select\\):not\\(option\\):not\\(\\.sm-btn\\)']) assert.match(BAR, new RegExp("'body\\.fids-light-board \\.mbar-panel " + id + ",'"));
  assert.match(BAR, /'body\.fids-light-board \.mbar-panel #mlFilterImage\{color:#ffffff !important;\}'/);
});

test('the four kinds of the sort are the kinds the server knows, and the stock search keeps its four kinds', () => {
  const opts = (id) => [...PANEL.slice(PANEL.indexOf('<select id="' + id + '"')).split('</select>')[0].matchAll(/<option value="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(opts('mlBulkCategory'), ['ads', 'airport-logo', 'airline-logo', 'background']);
  assert.deepEqual(opts('mlVzType'), ['video', 'photo', 'png', 'vector']);
  // every function the panel calls is there
  for (const m of PANEL.matchAll(/on(?:click|keydown)="(?:if\([^"]*\))?(\w+)\(/g)) assert.ok(MODULE.includes('window.' + m[1] + ' = '), m[1]);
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

// ── what stays ──────────────────────────────────────────────────────────────
test('the library picker stays for its callers, and the framing of the ads of one browser stays in Customize', () => {
  assert.match(MENU, /window\.FIDS_MEDIA_PICKER = \(function\(\) \{/);
  assert.match(noComments(MENU), /FIDS_MEDIA_PICKER\.open\(\{\s*category: 'airline-logo'/, 'the airline logo overrides');
  assert.match(noComments(CORE), /FIDS_MEDIA_PICKER\.open\(\{\s*category: 'background'/, 'the background addresses');
  for (const k of ['uploadFile', 'updateItem', 'vecteezySearch', 'vecteezyImport', 'loadLibrary', 'getLibrary']) assert.match(CORE, new RegExp('\\n  ' + k + ': '), k);
  // Middle-Screen Media, with Adjust (fit, zoom, position, full length): the
  // settings page has none of it, and no other page writes fids_local_media
  const customize = HTML.slice(HTML.indexOf('<div id="smTab_customize"'), HTML.indexOf('<div id="smTab_airport"'));
  assert.match(customize, /id="lmUrl"[\s\S]*id="lmList"/);
  assert.match(MENU, /MediaAdjust\.open\(/);
  assert.doesNotMatch(PAGES[0][1], /fids_local_media/);
});
