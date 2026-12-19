'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// v24236 — DEAD AND DO-NOTHING LEFTOVERS OUT, AND ONLY THE APPROVED FONTS.
//
// Each of these was checked to do nothing (or to break the approved-fonts
// rule) on main before it went, and this file holds it out:
//   - Customize > Custom Colors: the Header BG swatch (the header band takes
//     the colours of the airport logo). A saved header colour is kept and
//     saved again unchanged, as the accent is (v24226).
//   - Customize > Logos: the airline logo override of one browser, and the
//     board reading it. The override of the whole airport (the Airport tab,
//     /api/airline-override) stays.
//   - Customize > Media source (address, Flat, Save, Use this site) and
//     js/media-base.js, which pointed the logos of one browser elsewhere.
//   - Logo Position: Default (never sent, so it undid nothing).
//   - The gear (#menuTrigger), never shown; the console tabs Display and
//     Search (never shown) and Operations (no page); the LIVE / DEMO word.
//   - The hidden LOAD LIVE and DEMO buttons of the airport panel.
//   - menuSetLogoSize and its replay of fids_logo_size.
//   - The ?src=oag source (the worker has no /oag route).
//   - The download of the old media document (/api/media-config) at the
//     start of every board, which nothing read.
//   - The worker taking gateBlocks (nothing sends or reads it).
//   - "Reset all to airport default", named for what it does.
//   - Fonts: the uploaded fonts (their group, the upload form, Delete, the
//     store of font files in the browser). A stored font that is not an
//     approved key is no font of its layer: a signed-in screen whose own copy
//     holds one draws the airport font, and with no approved font in either
//     layer the board draws the board default. The boot restore draws only an
//     approved key (not the system face, kept for ?font= previews). The
//     Customize picker shows Default for such a copy, not a blank box. The
//     worker takes only approved keys and no customFonts.
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const FC = path.join(ROOT, 'fids-current');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const MENU_HTML = read('fids-current', 'menu.html');
const MENU = read('fids-current', 'js', 'menu.js');
const BAR = read('fids-current', 'js', 'menubar.js');
const CORE = read('fids-current', 'js', 'fids-core.js');
const MENU_CSS = read('fids-current', 'css', 'menu.css');
const workerPath = path.join(ROOT, 'workers', 'fids-proxy.js');
const WORKER = fs.readFileSync(workerPath, 'utf8');
const PASS = crypto.randomBytes(12).toString('hex');
const BOARDS = ['fids.html', 'gids.html', 'bids.html', 'traffic.html'];

// nothing in this file may reach the network
const realFetch = globalThis.fetch;
test.before(() => { globalThis.fetch = async (u) => { throw new Error('no network in this test: ' + String(u).slice(0, 60)); }; });
test.after(() => { globalThis.fetch = realFetch; });

// A function, by name, matched brace for brace, past strings and comments.
function lift(src, name) {
  const m = new RegExp('(^|\\n)[ \\t]*(async )?function ' + name + '\\(').exec(src);
  assert.ok(m, 'the source must define ' + name);
  const start = m.index + m[1].length;
  let depth = 0;
  for (let i = src.indexOf('{', start); i < src.length; i++) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') { i = src.indexOf('\n', i); continue; }
    if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i) + 1; continue; }
    if (c === '"' || c === "'" || c === '`') {
      for (i++; i < src.length; i++) { if (src[i] === '\\') { i++; continue; } if (src[i] === c) break; }
      continue;
    }
    if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return src.slice(start, i + 1);
  }
  throw new Error('unterminated ' + name);
}
// HTML comments are stripped until none is left, so a marker split around a
// comment cannot join into a new one.
const noHtmlComments = (s) => { let prev; do { prev = s; s = s.replace(/<!--[\s\S]*?-->/g, ''); } while (s !== prev); return s; };
const noComments = (src) => noHtmlComments(src).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"\\])\/\/.*$/gm, '$1');

// every page, script and stylesheet of the boards
function boardFiles() {
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { if (!['logos', 'data', 'holidays', 'fonts', 'images', 'img', 'media', 'video', 'videos', 'aircraft'].includes(e.name)) walk(p); }
      else if (/\.(html|js|css)$/.test(e.name) && !/\.min\.js$/.test(e.name)) out.push(p);
    }
  };
  walk(FC);
  return out;
}
const CODE = boardFiles().map((f) => ({ f: path.relative(ROOT, f), src: noComments(fs.readFileSync(f, 'utf8')) }));
function nowhere(re, why, skip) {
  for (const { f, src } of CODE) if (!(skip || []).includes(f)) assert.doesNotMatch(src, re, f + ': ' + why);
}

// ── Customize: Header BG ──────────────────────────────────────────────────

test('the Header BG swatch is gone; a saved header colour is kept by the settings page and still painted', () => {
  assert.doesNotMatch(noComments(MENU_HTML), /id="cuColHdr"|id="cuColHdrHex"|<label>Header BG<\/label>/);
  // v24260 — the whole colour editor of the old menu is gone (settings page,
  // Look, Colours); what it keeps of a colour it does not offer is checked in
  // tests/settings-tidy-up.test.js
  assert.doesNotMatch(noComments(MENU), /cuCol[A-Z]/, 'nothing reads or paints a swatch');
  // the board still paints a stored header colour where it ever did
  assert.match(CORE, /if \(_cc\.hdr\)\s+st\.setProperty\('--fids-banner-bg',\s+_cc\.hdr,/);
});

// ── Customize: Logos ──────────────────────────────────────────────────────

test('the airline logo override of one browser is gone, and the board reads only the airport override', () => {
  const html = noComments(MENU_HTML);
  assert.doesNotMatch(html, /id="luAlCode"|id="luAlUrl"|luAddAirline|id="luList"|Airline logo override/);
  for (const fn of ['luAddAirline', 'luRemoveAirline']) assert.doesNotMatch(noComments(MENU), new RegExp(fn), fn);
  // (js/designer.js and js/template-renderer.js still read it for a template;
  // #1267 deletes the whole Template Designer with both files, so they are
  // left for that PR to take out)
  nowhere(/fids_airline_override_/, 'nothing reads or writes the copy of one browser', ['fids-current/js/designer.js', 'fids-current/js/template-renderer.js']);
  // v24250 — the airport logo of one browser in Customize went too: Logos
  // says where the airport logo is set (the settings page, Airport)
  assert.doesNotMatch(html, /id="luAirportLogo"|luSaveAirport|luClearAirport/);
  assert.match(html, /The airport logo: the <a [^>]*href="https:\/\/settings\.orionconnected\.com\/#airport"/);
  // the board, run: a copy this browser holds is not read; the airport override is
  const ctx = {
    _normAirportCode: (c) => String(c || '').trim().toUpperCase() || null,
    _airlineOverrideCache: { YQM: { AC: { url: 'https://media.example.test/ac.svg' } } },
    fidsDeviceValue: () => JSON.stringify({ url: 'https://elsewhere.example.test/x.svg' }),
    localStorage: { getItem: () => JSON.stringify({ url: 'https://elsewhere.example.test/x.svg' }) }
  };
  vm.createContext(ctx);
  vm.runInContext(lift(CORE, 'getAirlineLogoOverride') + ';this.get = getAirlineLogoOverride;', ctx);
  assert.equal(ctx.get('YQM', 'AC'), 'https://media.example.test/ac.svg', 'the airport override');
  assert.equal(ctx.get('YQM', 'WS'), null, 'no airport override: nothing, whatever this browser holds');
  // the airport override and its admin form stay
  assert.match(CORE, /fetch\(FIDS_API_BASE \+ '\/api\/airline-override\/' \+ ap/);
  assert.match(MENU, /\/api\/airline-override\//);
});

test('Media source and js/media-base.js are gone: every logo loads from this site', () => {
  assert.ok(!fs.existsSync(path.join(FC, 'js', 'media-base.js')), 'js/media-base.js is gone');
  const html = noComments(MENU_HTML);
  assert.doesNotMatch(html, /id="mbBase"|id="mbFlat"|id="mbPreview"|mbSave|mbClear|Media source/);
  nowhere(/media-base\.js|MediaBase|fids_media_base|fids_media_flat|mbRender/, 'nothing loads or reads the other address');
  for (const f of BOARDS) assert.doesNotMatch(read('fids-current', f), /media-base\.js/, f);
  assert.doesNotMatch(read('tests', 'i18n', 'policy.js'), /media-base\.js/, 'the guard lists no file that is gone');
});

// ── Customize: Logo Position ──────────────────────────────────────────────

test('Logo Position: Default is gone; with nothing saved the pill the board draws is lit, and painting saves nothing', () => {
  const html = noComments(MENU_HTML);
  assert.doesNotMatch(html, /id="cuPosDefault"|cuSetPosition\(''\)/);
  assert.match(html, /id="cuPosLeft"\s+onclick="cuSetPosition\('left'\)"/);
  assert.match(html, /id="cuPosRight"\s+onclick="cuSetPosition\('right'\)"/);
  const run = (airport) => {
    const pills = {};
    for (const n of ['Left', 'Right']) pills['cuPos' + n] = { on: false, classList: { toggle(c, v) { pills['cuPos' + n].on = !!v; } } };
    const ctx = { document: { getElementById: (id) => pills[id] || null } };   // no store here: painting writes nothing
    if (airport !== undefined) { ctx.getAirportConfig = () => airport; ctx._acCurrentCode = () => 'YQM'; }
    vm.createContext(ctx);
    vm.runInContext(lift(MENU, 'cuSetPositionUI'), ctx);
    return { lit: (p) => { ctx.cuSetPositionUI(p); return [pills.cuPosLeft.on, pills.cuPosRight.on]; } };
  };
  const none = run();
  assert.deepEqual(none.lit(''), [true, false], 'nothing saved anywhere: Left');
  assert.deepEqual(none.lit('right'), [false, true]);
  assert.deepEqual(none.lit('center'), [true, false], 'a saved center draws as Left');
  // the airport keeps a position of its own (its look, or the logo of the Airport tab)
  assert.deepEqual(run({ logo: { position: 'right' } }).lit(''), [false, true], 'the board draws Right for the airport');
  assert.deepEqual(run({ logoPosition: 'left', logo: { position: 'right' } }).lit(''), [true, false]);
  assert.deepEqual(run({ logoPosition: 'right' }).lit(''), [false, true]);
  // and only a click sends a position: painting calls neither of these
  assert.doesNotMatch(lift(MENU, '_cuPaintForm') + lift(MENU, 'cuSetPositionUI'), /_cuKeep\(|_cuCloudPush\(|localStorage\.setItem/);
  assert.match(lift(MENU, 'cuSetPosition'), /_cuKeep\(\{ logoPosition: pos \}\);\s*_cuCloudPush\(_acCurrentCode\(\), pos\);/);
});

// ── The console ───────────────────────────────────────────────────────────

test('the gear, the Display, Search and Operations tabs and the LIVE / DEMO word are gone from the console', () => {
  nowhere(/menuTrigger|menu-trigger/, 'the gear is gone');
  nowhere(/menuBadge|menuModeLabel|menuDot|sm-header-badge|sm-status-dot/, 'the LIVE / DEMO word is gone');
  const html = noComments(MENU_HTML);
  assert.doesNotMatch(html, /data-tab="(display|search|settings)"/, 'no tab without a page of its own');
  assert.doesNotMatch(html, />DEMO</);
  assert.doesNotMatch(MENU_CSS, /\.sm-tab\[data-tab="(display|search|settings|design)"\]/, 'no icon for a tab that is gone');
  // the tabs left all have a page, and the console opens on Customize
  const tabs = [...html.matchAll(/<button class="sm-tab[^"]*" data-tab="([a-z]+)"/g)].map((m) => m[1]);
  // v24250 — Users is a link to People on the settings page, not a tab;
  // v24260 — Media is a link to Media there, and the tab that kept its name in
  // the code is Stock pictures
  assert.deepEqual(tabs, ['customize', 'airport', 'media']);
  for (const t of tabs) assert.match(html, new RegExp('<div id="smTab_' + t + '" class="sm-tab-content'), t + ' has its page');
  assert.doesNotMatch(html, /id="smTab_users"|data-tab="users"/, 'no Users page');
  assert.match(html, /<a class="sm-tab sm-tab-admin" id="smUsersMoved" data-operator href="https:\/\/settings\.orionconnected\.com\/#people"/, 'the rail links to People');
  assert.match(html, /<button class="sm-tab active" data-tab="customize"/);
  assert.match(html, /<div id="smTab_customize" class="sm-tab-content active" data-operator>/);
  // the Board and Search sections a visitor meets in the bar are still there, unmarked active
  assert.match(html, /<div id="smTab_display" class="sm-tab-content mbar-visitor">/);
  assert.match(html, /<div id="smTab_search" class="sm-tab-content mbar-visitor">/);
  assert.doesNotMatch(noComments(BAR), /\.sm-tab\[data-tab=/, 'the bar hides no console tab any more');
  // nothing sends staff to a tab that is gone
  for (const gone of ['display', 'search', 'settings']) nowhere(new RegExp("smSwitchTab\\('" + gone + "'\\)"), 'no switch to the ' + gone + ' tab');
  assert.match(lift(MENU, '_menuSyncAdminTabs'), /window\.smSwitchTab\('customize'\)/, 'an admin tab left open goes back to Customize');
  assert.doesNotMatch(html, /the Display tab|the Search tab|the Operations tab/);
  assert.match(html, /Switch airport with Picker, or with Display in the menu bar, to configure a different one\./);
  // the screen and airport words of the status strip stay, staff only
  assert.match(html, /<div class="sm-status" data-operator>\s*<div>AP: <span id="menuApLabel"/);
  assert.match(html, /id="menuDisplayLabel"/);
  // the console still opens (narrow screens) from Options, on Customize
  assert.match(BAR, /window\.openOverlayMenu\(\);\s*if \(typeof window\.smSwitchTab === 'function'\) \{ try \{ window\.smSwitchTab\('customize'\); \}/);
});

test('the hidden LOAD LIVE and DEMO buttons are gone from the boards; Refresh live data stays', () => {
  for (const f of BOARDS) {
    const h = read('fids-current', f);
    assert.doesNotMatch(h, /LOAD LIVE|onclick="loadDemo\(\)"|btn-demo/, f);
    assert.match(h, /<div id="apPanel" class="ap-panel hidden" data-operator>/, f + ' keeps its airport panel');
  }
  nowhere(/\.btn-demo\b/, 'no style for a button that is gone');
  assert.match(BAR, /link\(gOps\.panel, 'Refresh live data', function \(\) \{ if \(typeof window\.fetchLive === 'function'\) window\.fetchLive\(\); \}\);/);
});

test('the old airline logo size of one browser is gone, with its replay at load', () => {
  nowhere(/menuSetLogoSize|fids_logo_size|logoSizeStyle|menuLogoSize/, 'nothing sets or replays it');
  // v24250 — and so is the airport logo of this browser, with its replay at
  // load: no board reads fids_airport_logo_ (only comments name it)
  assert.doesNotMatch(noComments(MENU), /Restore the airport logo on load|_loadAirportLogoForCode|menuSetAirportLogo|_applyAirportLogo/);
  nowhere(/fids_airport_logo_'/, 'nothing reads or writes the airport logo of one browser');
});

test('the ?src=oag source is gone: a board asks its feed for both directions', () => {
  nowhere(/oagFetch|\/oag\/|get\('src'\)/, 'no OAG path');
  assert.doesNotMatch(WORKER, /["'`]\/oag/, 'the worker never had the route');
  const body = lift(CORE, 'fetchLive');
  assert.match(body, /depRaw = await _fidsFetchLeg\('departures', \(\) => adbFetch\(iata, 'Departure'\)\);/);
  assert.match(body, /arrRaw = await _fidsFetchLeg\('arrivals',\s+\(\) => adbFetch\(iata, 'Arrival'\)\);/);
  assert.match(body, /if \(!depRaw && !arrRaw\) throw new Error\('both direction fetches failed'\);/);
  assert.equal((body.match(/adbFetch\(/g) || []).length, 2, 'once per direction, no second try');
});

test('the boards no longer download the old media document at start; the media library and assignments still load', () => {
  nowhere(/loadMediaConfig|getMediaConfig|saveMediaConfig|getAirlineVideos|getAirlineAdImages|_mediaCfg|fids-media-config-ready|\/api\/media-config/, 'nothing loads, reads or saves it');
  assert.match(CORE, /\ntry \{ loadMediaLibrary\(\); \} catch \(e\) \{\}\ntry \{ loadMediaAssignments\(\); \} catch \(e\) \{\}\n/);
  const media = CORE.slice(CORE.indexOf('window.FIDS_MEDIA = {'), CORE.indexOf('};', CORE.indexOf('window.FIDS_MEDIA = {')));
  for (const k of ['loadLibrary', 'loadAssignments', 'getAssignedVideosForAirline', 'getAssignedImagesForAirline']) assert.match(media, new RegExp('\\b' + k + ':'), k + ' stays');
  for (const k of ['load', 'get', 'save', 'getAirlineVideos', 'getAirlineAdImages']) assert.doesNotMatch(media, new RegExp('\\n\\s*' + k + ':'), k + ' is gone');
  // the gate ad still repaints when the assignments arrive
  assert.match(CORE, /window\.addEventListener\('fids-media-assignments-ready', function\(\)\{\n    if \(document\.getElementById\('gateAdCarousel'\)\) \{/);
  // the worker route is left for now (no caller on the boards or the settings page)
  assert.match(WORKER, /path === "\/api\/media-config" && request\.method === "GET"/);
});

test('"Reset all to airport default" is named for what it does, and changes nothing for the airport', () => {
  const html = noComments(MENU_HTML);
  assert.doesNotMatch(html, /Reset all to airport default/);
  const at = html.indexOf('>Clear what this screen keeps for itself</button>');
  assert.ok(at > 0, 'the button says what it does');
  assert.match(html.slice(html.lastIndexOf('<button', at), at), /onclick="cuResetAll\(\)"/);
  // in Customize, which is for signed-in staff (data-operator): the staff menu is English
  const cu = html.indexOf('<div id="smTab_customize"');
  assert.ok(cu > 0 && cu < at && at < html.indexOf('<div id="smTab_airport"'), 'inside Customize');
  const body = lift(MENU, 'cuResetAll');
  assert.match(body, /localStorage\.removeItem\(_cuStorageKey\(\)\)/, 'it clears the copy of this browser');
  // (v24234 — this browser keeps no night look of its own any more: the airport has it)
  assert.doesNotMatch(body, /_cuSaveDayNight/);
  assert.match(body, /_cuSaveBagSize\(_acCurrentCode\(\), null\)/);
  assert.doesNotMatch(body, /_cuCloudPush|_acFetch|fetch\(|airport-config/, 'and sends nothing to the airport');
});

// ── Fonts: only the approved fonts ────────────────────────────────────────

const APPROVED = (() => {
  const m = WORKER.match(/const BULK_FONT_KEYS = new Set\(\[([\s\S]*?)\]\);/);
  assert.ok(m, 'BULK_FONT_KEYS parsed');
  return [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]);
})();

test('the uploaded fonts are gone from the menu: their group, the upload form, Delete and the store of font files', () => {
  const html = noComments(MENU_HTML);
  assert.doesNotMatch(html, /cuFontCustomGroup|Custom fonts|Upload custom font|cuFontUploadPanel|id="cuFontFile"|id="cuFontName"|cuFontDeleteBtn|>Add font</);
  for (const fn of ['cuOpenFontUpload', 'cuSubmitFontUpload', 'cuDeleteCurrentFont', '_cuLoadCustomFonts', '_cuSaveCustomFonts', '_cuRegisterCustomFontFace', '_cuRefreshCustomFontGroup', '_cuFontFlash']) {
    nowhere(new RegExp('\\b' + fn + '\\b'), fn + ' is gone, and nothing calls it');
  }
  nowhere(/fids_custom_fonts|FIDS_CUSTOM_FONTS|fids-custom-font-/, 'nothing reads or writes the store of font files');
  nowhere(/['"]custom:/, 'no font key names an uploaded font');
  assert.doesNotMatch(noComments(MENU), /FileReader/, 'the menu reads no font file');
  // every font the picker offers is an approved key, and every approved key is
  // offered. v24260: the picker is the one of the settings page (Look, Font),
  // and the menu holds no font table
  const PAGE = read('settings-site', 'public', 'settings.js');
  const at = PAGE.indexOf('  var FONTS = [');
  const offered = [...PAGE.slice(at, PAGE.indexOf('\n  ];', at)).matchAll(/\{ value: '([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(offered.slice().sort(), APPROVED.slice().sort());
  assert.doesNotMatch(noComments(MENU_HTML) + noComments(MENU), /cuFont|_cuApplyFont|fids_font/);
});

// The font block of applyAirportConfigToBoard, run on its own (as
// tests/bulk-font.test.js runs it).
function fontBlock() {
  const a = CORE.indexOf("  var _urlFontKey = '';\n  try { _urlFontKey = String(new URLSearchParams(location.search).get('font')");
  const b = CORE.indexOf('  // v24226 — the display mode override (Auto / Light / Dark) is gone from the', a);
  assert.ok(a > 0 && b > a, 'the font block of applyAirportConfigToBoard must be readable');
  assert.doesNotMatch(CORE.slice(a, b), /_pref\(/, 'the font block reads each layer on its own, not the merged _pref');
  return new Function('_userCfg', '_adminCfg', 'location', 'document', 'localStorage', 'restoreFontChoice', 'FIDS_FONT_STACKS', 'FIDS_APPROVED_FONT_STACKS', 'BoardStrings', CORE.slice(a, b));
}
function fakeBoard(choice) {
  const style = { props: {}, setProperty(k, v) { this.props[k] = v; }, removeProperty(k) { delete this.props[k]; } };
  let ovr = { id: 'fids-font-override', textContent: "font-family: 'AC Nord Display Heavy'", removed: false, remove() { this.removed = true; } };
  const doc = {
    body: { style, dataset: { fidsFont: 'ac-nord-display-heavy' } },
    head: { appendChild(n) { ovr = n; n.removed = false; n.remove = function () { this.removed = true; }; } },
    getElementById: (id) => (id === 'fids-font-override' && ovr && !ovr.removed ? ovr : null),
    createElement: () => ({})
  };
  const calls = [];
  return { doc, style, calls, ovr: () => ovr, ls: { getItem: (k) => (k === 'fids_font_choice' ? choice : null) }, restore: () => calls.push('restore') };
}
const BS = { withScripts: (s) => s + ", 'Noto Sans JP'" };
const CORE_STACKS = new Function(CORE.match(/\nvar FIDS_FONT_STACKS = (\{[\s\S]*?\n\});/)[1].replace(/^/, 'return ') )();
const APPROVED_STACKS = new Function(CORE.match(/\nvar FIDS_APPROVED_FONT_STACKS = (\{[\s\S]*?\n\});/)[1].replace(/^/, 'return ') )();

test('the approved table of the boards is the keys the worker accepts; the system face is a preview only', () => {
  assert.deepEqual(Object.keys(APPROVED_STACKS).sort(), APPROVED.slice().sort());
  assert.ok(CORE_STACKS.system && !Object.prototype.hasOwnProperty.call(APPROVED_STACKS, 'system'));
  // one approved table: the font block no longer keeps a copy of its own
  assert.doesNotMatch(CORE, /var _fontStacks = \{/);
});

test('a stored airport font that is not an approved key draws the board default', () => {
  const run = fontBlock();
  for (const stored of ['custom:Frutiger LT', 'custom:', 'geist', 'airport-x', 'system', 'Bricolage Grotesque', 42, { font: 'x' }]) {
    // whatever this browser kept before: the board default (v24260)
    for (const kept of [null, 'Possibility', 'Bricolage Grotesque']) {
      const b1 = fakeBoard(kept);
      run(null, { font: stored }, { search: '' }, b1.doc, b1.ls, b1.restore, CORE_STACKS, APPROVED_STACKS, BS);
      assert.equal(b1.doc.body.dataset.fidsFont, undefined, JSON.stringify(stored) + ': no airport font is marked');
      assert.deepEqual(b1.calls, ['restore'], JSON.stringify(stored) + ': the board default (restoreFontChoice)');
      assert.equal(b1.style.props['--font-primary'], undefined, JSON.stringify(stored) + ': nothing drawn from the stored name');
    }
  }
  // the stylesheet default is Bricolage Grotesque
  assert.match(read('fids-current', 'css', 'shared.css'), /--font-primary: 'Bricolage Grotesque',/);
  // every approved key still draws, with the script faces
  for (const k of APPROVED) {
    const b = fakeBoard('Bricolage Grotesque');
    run(null, { font: k }, { search: '' }, b.doc, b.ls, b.restore, CORE_STACKS, APPROVED_STACKS, BS);
    assert.equal(b.doc.body.dataset.fidsFont, k, k + ' is drawn');
    assert.match(b.style.props['--font-primary'], /Noto Sans JP/, k + ' keeps the script faces');
    assert.ok(!b.ovr().removed && /font-family: '/.test(b.ovr().textContent), k + ' is put on every element');
    assert.deepEqual(b.calls, []);
  }
  // a ?font= preview of a face of the first table still draws for that load
  const p = fakeBoard('Bricolage Grotesque');
  run({ font: 'custom:Frutiger LT' }, { font: 'ac-nord-display-bold' }, { search: '?font=system' }, p.doc, p.ls, p.restore, CORE_STACKS, APPROVED_STACKS, BS);
  assert.equal(p.doc.body.dataset.fidsFont, 'system');
  assert.match(p.style.props['--font-primary'], /-apple-system/);
});

test('a font one browser kept is drawn nowhere: the font of the airport, or the board default', () => {
  // v24260 — the airport font is set on the settings page for every screen; a
  // copy of one browser, approved or not, signed in or not, has no say
  const run = fontBlock();
  for (const kept of ['cabinet', 'ac-nord-display-heavy', 'custom:Frutiger LT', 'system', 42, '', null, '__proto__']) {
    const b = fakeBoard('Possibility');
    run({ font: kept, theme: 'mist' }, { font: 'ac-nord-display-bold' }, { search: '' }, b.doc, b.ls, b.restore, CORE_STACKS, APPROVED_STACKS, BS);
    assert.equal(b.doc.body.dataset.fidsFont, 'ac-nord-display-bold', JSON.stringify(kept) + ': the airport font, as every other screen draws');
    assert.match(b.style.props['--font-primary'], /^'AC Nord Display Bold'/);
    assert.deepEqual(b.calls, [], 'not the board default');
    const d = fakeBoard('Possibility');
    run({ font: kept }, { font: '' }, { search: '' }, d.doc, d.ls, d.restore, CORE_STACKS, APPROVED_STACKS, BS);
    assert.equal(d.doc.body.dataset.fidsFont, undefined, JSON.stringify(kept));
    assert.deepEqual(d.calls, ['restore'], 'no airport font: the board default');
  }
});

test('the boot draws the board default, or a ?font= preview, and nothing one browser kept', () => {
  const body = lift(CORE, 'restoreFontChoice');
  assert.doesNotMatch(noComments(body), /custom:|fids_custom_fonts|fids_font_choice|fidsDeviceLook|localStorage/);
  // the boot writes nothing either: it used to keep the default as if it had been picked
  assert.doesNotMatch(noComments(lift(CORE, 'changeFont')), /localStorage/);
  const drawnFont = new Function('f', 'FIDS_FONT_STACKS', /var FIDS_SERVED_FONT = .+;/.exec(CORE)[0] + /function changeFont\(f\) \{\n(.+;)\n/.exec(CORE)[1] + ' return f;');
  const changed = [];
  const styles = [];
  const ctx = {
    window: {}, location: { search: '' },
    URLSearchParams,
    document: {
      getElementById: () => null,
      body: { style: { setProperty() { styles.push('set'); } } },
      head: { appendChild() { styles.push('override'); } },
      createElement: () => ({})
    },
    FIDS_FONT_STACKS: CORE_STACKS,
    FIDS_APPROVED_FONT_STACKS: APPROVED_STACKS,
    BoardStrings: BS,
    // the first line of changeFont, run: a font it does not know, or none, is the board default
    changeFont: (f) => changed.push(drawnFont(f, CORE_STACKS))
  };
  vm.createContext(ctx);
  vm.runInContext(body + ';this.restore = restoreFontChoice;', ctx);
  ctx.restore();
  assert.deepEqual(styles, []);
  assert.deepEqual(changed, ['Bricolage Grotesque'], 'the board default');
  changed.length = 0;
  ctx.restore('AC Nord Display Heavy');
  assert.deepEqual(changed, ['AC Nord Display Heavy'], 'a page with a default of its own');
  ctx.location = { search: '?font=system' };
  changed.length = 0;
  ctx.restore();
  assert.deepEqual(styles, ['set', 'override'], 'a ?font=system preview still draws it');
  assert.deepEqual(changed, []);
});

// ── The worker ────────────────────────────────────────────────────────────

function fakeKv() {
  const m = new Map();
  const puts = [];
  return {
    m, puts,
    async get(k, o) { if (!m.has(k)) return null; const v = m.get(k); return (o === 'json' || (o && o.type === 'json')) ? JSON.parse(v) : v; },
    async put(k, v) { puts.push(k); m.set(k, String(v)); },
    async delete(k) { m.delete(k); },
    async list(o) { const p = (o && o.prefix) || ''; return { keys: [...m.keys()].filter((k) => k.startsWith(p)).sort().map((name) => ({ name })), list_complete: true }; }
  };
}
function record(role, airports) {
  const salt = crypto.randomBytes(16);
  const r = { password: { alg: 'pbkdf2-sha256', salt: salt.toString('base64'), iterations: 1000,
    hash: crypto.pbkdf2Sync(PASS, salt, 1000, 32, 'sha256').toString('base64') }, role, displayName: role, createdAt: '2026-01-01T00:00:00.000Z' };
  if (airports) r.airports = airports;
  return r;
}
async function world() {
  const mod = await import(workerPath);
  const kv = fakeKv();
  const env = { FIDS_USERS: kv, JWT_SECRET: crypto.randomBytes(24).toString('hex'), FIDS_ASSETS: { async put() {}, async delete() {}, async get() { return null; } } };
  kv.m.set('user:admin', JSON.stringify(record('admin')));
  kv.m.set('user:yqm', JSON.stringify(record('operator', ['YQM'])));
  kv.m.set('user:wall', JSON.stringify(record('viewer')));
  // an airport record that holds what the old menu sent before (kept as it is)
  kv.m.set('airport:YQM', JSON.stringify({ displayName: 'Moncton', font: 'ac-nord-display-bold', gateBlocks: { order: ['a', 'b'] }, tickerMessage: 'Kept', updatedAt: 1 }));
  async function call(method, p, body, token) {
    const headers = { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.9' };
    if (token) headers.Authorization = 'Bearer ' + token;
    const res = await mod.default.fetch(new Request('https://fids-proxy.test' + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env, { waitUntil() {}, passThroughOnException() {} });
    return { status: res.status, json: await res.json().catch(() => null) };
  }
  const token = async (username) => { const r = await call('POST', '/auth/login', { username, password: PASS }); assert.equal(r.status, 200, username + ' signs in'); return r.json.token; };
  const kept = (k) => JSON.parse(kv.m.get(k) || 'null');
  return { kv, call, token, kept };
}

test('the worker refuses a font that is not an approved key, for an Admin and a Manager, and writes nothing', async () => {
  const w = await world();
  for (const who of ['admin', 'yqm']) {
    const t = await w.token(who);
    for (const font of ['custom:Frutiger LT', 'geist', 'system', 'Bricolage Grotesque', 'BRICOLAGE', ' bricolage', 42, true, ['bricolage'], { key: 'bricolage' }]) {
      const before = w.kv.m.get('airport:YQM');
      const puts = w.kv.puts.length;
      const r = await w.call('PUT', '/api/airport-config/YQM', { font, displayName: 'Changed with it' }, t);
      assert.equal(r.status, 400, who + ' ' + JSON.stringify(font));
      assert.match(r.json.error, /Unknown font/);
      assert.equal(w.kv.m.get('airport:YQM'), before, who + ' ' + JSON.stringify(font) + ': nothing changed');
      assert.equal(w.kv.puts.length, puts, 'nothing written');
    }
  }
  // an approved key, Default ("") and null are taken
  const admin = await w.token('admin');
  for (const font of ['cabinet-bold', 'ac-nord-text', '', null, 'bricolage']) {
    const r = await w.call('PUT', '/api/airport-config/YQM', { font }, admin);
    assert.equal(r.status, 200, JSON.stringify(font));
    assert.equal(w.kept('airport:YQM').font, font);
  }
  // a save that names no font leaves the stored one as it is
  assert.equal((await w.call('PUT', '/api/airport-config/YQM', { displayName: 'Moncton' }, admin)).status, 200);
  assert.equal(w.kept('airport:YQM').font, 'bricolage');
  // a User and a visitor are still refused before any of this
  assert.equal((await w.call('PUT', '/api/airport-config/YQM', { font: 'cabinet' }, await w.token('wall'))).status, 403);
  assert.equal((await w.call('PUT', '/api/airport-config/YQM', { font: 'cabinet' })).status, 401);
});

test('the worker no longer takes gateBlocks or customFonts; what an airport holds of them is kept', async () => {
  const w = await world();
  for (const who of ['admin', 'yqm']) {
    const t = await w.token(who);
    const r = await w.call('PUT', '/api/airport-config/YQM', { gateBlocks: { order: ['x'] }, customFonts: [{ name: 'F', url: 'https://x.invalid/f.woff2' }], logoSize: 'medium' }, t);
    assert.equal(r.status, 200, who);
    const kept = w.kept('airport:YQM');
    assert.deepEqual(kept.gateBlocks, { order: ['a', 'b'] }, who + ': the stored gate blocks are not replaced');
    assert.equal(kept.customFonts, undefined, who + ': no fonts from another address are kept');
    assert.equal(kept.logoSize, 'medium', who + ': the rest of the save is taken');
    assert.equal(kept.tickerMessage, 'Kept', 'tickerMessage is left as it is (#1262)');
  }
  const put = WORKER.slice(WORKER.indexOf('async function handlePutAirport('), WORKER.indexOf('__name(handlePutAirport'));
  const fields = put.slice(put.indexOf('const fields = ['), put.indexOf('];', put.indexOf('const fields = [')));
  const list = [...noComments(fields).matchAll(/"([A-Za-z]+)"/g)].map((m) => m[1]);
  assert.ok(list.includes('font') && list.includes('tickerMessages') && list.includes('rowPalette'), 'the list was read');
  for (const gone of ['gateBlocks', 'customFonts']) assert.ok(!list.includes(gone), gone + ' is not taken');
  // nothing on the boards or the settings page sends them
  nowhere(/gateBlocks|customFonts/, 'nothing sends them');
  assert.doesNotMatch(noComments(read('settings-site', 'public', 'settings.js')), /gateBlocks|customFonts/);
});
