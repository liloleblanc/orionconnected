'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// v24252 — GATE ADS AND THE LIBRARY IN THE OLD MENU: SMALL FIXES.
//
//  1. The pick window (Media, Airlines, + Pick from Library) is borrowed by
//     the library editor (Edit), which puts its own Save in the footer. A pick
//     opened after an edit that was left any way but its own Cancel showed
//     Save: pressing it saved the earlier library item, added nothing and said
//     Saved. Opening a pick now puts Add Selected back (every close already did,
//     v24232).
//  2. The library editor and the bulk tool told staff to run a programmer
//     command (wrangler deploy) when the server did not take a category: they
//     now say what to do in plain words.
//  3. The library picker (Pick from Library) wrote the label, the address and
//     the id of each item into its grid as they were: a label with markup in it
//     (a stock search title) broke its card. They are escaped.
//  4. Its upload strip was shown to everyone, and the worker takes a library
//     upload from an Admin alone: a Manager who chose a background file was
//     always refused. The strip is for an Admin; anyone else reads who can.
//  5. The framing window (Customize, Middle-Screen Media, Adjust): the gate
//     zooms an ad only when it fills the box (renderGateAd, cover), so Zoom is
//     off unless Fill box is picked and the preview shows what the gate shows,
//     in a box of the gate box shape. A YouTube video takes no Fit, Zoom or
//     position: they are hidden for it. Reset says what it resets; the duration
//     says what the time does on the gate (a video is never cut, v24240), and
//     why there is no Use full length for YouTube and pictures. The preview box
//     is never wider than the window, so it fits a phone (390 wide).
//  6. The background addresses window said all screens rotate through a list
//     kept in this browser: it says this screen, that other browsers and TVs do
//     not get it, and that a TV with its own background on its Screens line
//     shows that one.
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, 'fids-current', p), 'utf8');
const MENU = read('js/menu.js');
const ADJ = read('js/media-adjust.js');
const CORE = read('js/fids-core.js');

// ── lifting real code ───────────────────────────────────────────────────────
function upToClose(src, at, what) {
  assert.ok(at >= 0, 'the source must still have ' + what);
  let depth = 0;
  for (let i = src.indexOf('{', at); i < src.length; i++) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') { i = src.indexOf('\n', i); continue; }
    if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i) + 1; continue; }
    if (c === '"' || c === "'" || c === '`') {
      for (i++; i < src.length; i++) { if (src[i] === '\\') { i++; continue; } if (src[i] === c) break; }
      continue;
    }
    if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return i + 1;
  }
  throw new Error('unterminated ' + what);
}
function lift(src, name) {
  const m = new RegExp('(^|\\n)[ \\t]*(async )?function ' + name + '\\(').exec(src);
  assert.ok(m, 'must define ' + name);
  const start = m.index + m[1].length;
  return src.slice(start, upToClose(src, start, name));
}
function liftWindow(src, name) {
  const at = src.indexOf('window.' + name + ' = ');
  assert.ok(at >= 0, 'must define window.' + name);
  return src.slice(at, upToClose(src, at, name)) + ';';
}
function liftModule(src, head) {
  const at = src.indexOf(head);
  assert.ok(at >= 0, 'must define ' + head);
  const end = src.indexOf('\n})();', at);
  assert.ok(end > at, head + ' ends');
  return src.slice(at, end + 6);
}

// ── a small DOM: enough markup parsing for these windows ────────────────────
const VOID = new Set(['input', 'br', 'img', 'hr', 'meta', 'link', 'source']);
function makeDom() {
  function parseStyle(st, text) {
    String(text || '').split(';').forEach((d) => {
      const i = d.indexOf(':');
      if (i > 0) st[d.slice(0, i).trim().replace(/-([a-z])/g, (x, c) => c.toUpperCase())] = d.slice(i + 1).trim();
    });
  }
  function newStyle() {
    const st = {};
    Object.defineProperty(st, 'cssText', {
      enumerable: false,
      set(v) { for (const k of Object.keys(st)) delete st[k]; parseStyle(st, v); },
      get() { return Object.keys(st).map((k) => k + ':' + st[k]).join(';'); }
    });
    return st;
  }
  class El {
    constructor(tag) {
      this.tagName = String(tag || 'div').toUpperCase();
      this.children = []; this.parentNode = null; this.style = newStyle(); this._attrs = {}; this._ev = {};
      this.id = ''; this.value = ''; this._text = ''; this._html = ''; this._cls = new Set();
      this.classList = { add: (c) => this._cls.add(c), remove: (c) => this._cls.delete(c), contains: (c) => this._cls.has(c) };
    }
    set innerHTML(h) { this.children.forEach((c) => { c.parentNode = null; }); this.children = []; this._text = ''; this._html = String(h); parseInto(this, this._html); }
    get innerHTML() { return this._html; }
    set textContent(v) { this.children.forEach((c) => { c.parentNode = null; }); this.children = []; this._text = String(v); }
    get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); }
    get firstChild() { return this.children[0] || null; }
    get lastElementChild() { return this.children[this.children.length - 1] || null; }
    get parentElement() { return this.parentNode; }
    appendChild(c) { if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = this; this.children.push(c); return c; }
    removeChild(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); c.parentNode = null; return c; }
    setAttribute(k, v) {
      this._attrs[k] = String(v);
      if (k === 'id') this.id = String(v);
      else if (k === 'class') String(v).split(/\s+/).filter(Boolean).forEach((c) => this._cls.add(c));
      else if (k === 'style') parseStyle(this.style, v);
      else if (k === 'value') this.value = String(v);
    }
    getAttribute(k) { return k === 'id' ? (this.id || null) : (Object.prototype.hasOwnProperty.call(this._attrs, k) ? this._attrs[k] : null); }
    addEventListener(t, fn) { (this._ev[t] = this._ev[t] || []).push(fn); }
    fire(t) { const e = { type: t, target: this, stopPropagation() {}, preventDefault() {} }; (this._ev[t] || []).slice().forEach((fn) => fn(e)); }
    click() { this.fire('click'); }
    *walk() { for (const c of this.children.slice()) { yield c; yield* c.walk(); } }
    matches(sel) {
      const re = /^[a-zA-Z][\w-]*|#[\w-]+|\.[\w-]+|\[([\w-]+)(?:(\*?=)"([^"]*)")?\]/g;
      let m, used = 0;
      while ((m = re.exec(sel)) && m.index === used) {
        used += m[0].length;
        const t = m[0];
        if (t[0] === '#') { if (this.id !== t.slice(1)) return false; }
        else if (t[0] === '.') { if (!this._cls.has(t.slice(1))) return false; }
        else if (t[0] === '[') {
          const v = this.getAttribute(m[1]);
          if (v === null) return false;
          if (m[2] === '=' && v !== m[3]) return false;
          if (m[2] === '*=' && v.indexOf(m[3]) < 0) return false;
        }
        else if (t.toUpperCase() !== this.tagName) return false;
      }
      assert.equal(used, sel.length, 'a selector this DOM does not know: ' + sel);
      return true;
    }
    querySelector(sel) { for (const n of this.walk()) if (n.matches(sel)) return n; return null; }
    querySelectorAll(sel) { const out = []; for (const n of this.walk()) if (n.matches(sel)) out.push(n); return out; }
  }
  function parseInto(parent, src) {
    const stack = [parent];
    const re = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>|([^<]+)/g;
    let m;
    while ((m = re.exec(src))) {
      if (m[0].startsWith('<!--')) continue;
      const top = stack[stack.length - 1];
      if (m[5] != null) { const t = m[5].replace(/\s+/g, ' ').trim(); if (t) top._text = top._text ? top._text + ' ' + t : t; continue; }
      const tag = m[2].toLowerCase();
      if (m[1]) { for (let k = stack.length - 1; k > 0; k--) if (stack[k].tagName === tag.toUpperCase()) { stack.length = k; break; } continue; }
      const el = new El(tag);
      for (const a of m[3].matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) el.setAttribute(a[1].toLowerCase(), a[2] != null ? a[2] : a[3]);
      top.appendChild(el);
      if (!VOID.has(tag) && !m[4]) stack.push(el);
    }
  }
  const html = new El('html'); const body = new El('body'); html.appendChild(body);
  const document = {
    body,
    createElement: (t) => new El(t),
    createTextNode: (t) => { const n = new El('#text'); n._text = String(t); return n; },
    getElementById: (id) => { for (const n of html.walk()) if (n.id === id) return n; return null; },
    querySelector: (s) => html.querySelector(s),
    querySelectorAll: (s) => html.querySelectorAll(s),
    addEventListener() {}
  };
  return { document, El, body };
}

// ═══ 1. the pick window after a library edit ════════════════════════════════

// The Media tab as it is: the pick window of menu.html, and the real
// functions of menu.js that open, edit, close and confirm it.
function mediaTab() {
  const dom = makeDom();
  const d = dom.document;
  const at = read('menu.html').indexOf('<div id="mlPickerModal"');
  assert.ok(at >= 0, 'menu.html has the pick window');
  // the window markup, up to its own closing div
  const re = /<div\b|<\/div>/g; re.lastIndex = at; let depth = 0, m, end = -1;
  while ((m = re.exec(read('menu.html')))) { depth += m[0] === '</div>' ? -1 : 1; if (depth === 0) { end = re.lastIndex; break; } }
  const host = d.createElement('div');
  host.innerHTML = read('menu.html').slice(at, end);
  dom.body.appendChild(host);
  const sel = d.createElement('select'); sel.id = 'mlAssignAirline'; sel.value = 'AC'; dom.body.appendChild(sel);
  const calls = { updateItem: [], assignFlash: [], libFlash: [] };
  const src = `
    var _libCache = { items: [
      { id: 'lib-ad', type: 'image', label: 'Air Nova spread', url: 'https://example.com/a.png', category: 'ads', playback: {} },
      { id: 'lib-vid', type: 'video', label: 'Sky loop', url: 'https://example.com/b.mp4', category: 'ads', playback: {} },
      { id: 'lib-vid2', type: 'video', label: 'Cloud day', url: 'https://example.com/c.mp4', category: 'ads', playback: {} }
    ] };
    var _assignWorking = { airlines: { AC: { videos: { mode: 'rotate', itemIds: ['lib-vid'], primaryId: 'lib-vid' }, images: { mode: 'rotate', itemIds: [], primaryId: null } } } };
    var _currentAirline = 'AC', _pickerSlot = null, _pickerSelected = {};
    function _esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
    function _libFlash(m) { calls.libFlash.push(m); }
    function _assignFlash(m) { calls.assignFlash.push(m); }
    function _assignTouched() {}
    function _renderAssignList() {}
    function _renderLibrary() {}
    window.FIDS_MEDIA = { updateItem: async function (id, patch) { calls.updateItem.push(id); return Object.assign({ id: id }, patch); }, getLibrary: function () { return _libCache; } };
    ${lift(MENU, '_fidsDetachModal')}
    ${lift(MENU, '_renderPicker')}
    ${lift(MENU, '_pickerFlash')}
    ${lift(MENU, '_pickerClearFlash')}
    ${lift(MENU, '_pickerAddSelectedFooter')}
    ${liftWindow(MENU, 'mediaAssignPickItem')}
    ${liftWindow(MENU, 'mediaLibEdit')}
    ${liftWindow(MENU, 'mediaLibEditSave')}
    ${liftWindow(MENU, 'mediaPickerToggle')}
    ${liftWindow(MENU, 'mediaPickerConfirm')}
    ${liftWindow(MENU, 'mediaPickerClose')}
    var mediaPickerClose = window.mediaPickerClose;
    return { working: function () { return _assignWorking; } };
  `;
  const win = {};
  const state = new Function('document', 'window', 'calls', 'alert', 'console', src)(d, win, calls, () => {}, { warn() {}, error() {}, log() {} });
  // a click on a footer button runs what its onclick names, as the page would
  const press = (label) => {
    const b = d.getElementById('mlPickerFooter').querySelectorAll('button').find((x) => x.textContent.trim() === label);
    assert.ok(b, 'the footer has ' + label);
    const call = /^(\w+)\((?:'([^']*)')?\)$/.exec(b.getAttribute('onclick').replace(/&#39;/g, "'").trim());
    assert.ok(call && typeof win[call[1]] === 'function', 'the button calls a function of the page: ' + b.getAttribute('onclick'));
    return win[call[1]](call[2]);
  };
  const footer = () => d.getElementById('mlPickerFooter').querySelectorAll('button').map((b) => b.textContent.trim());
  const shown = () => d.getElementById('mlPickerModal').style.display !== 'none';
  return { d, win, calls, state, press, footer, shown };
}

test('a cancelled library edit, then a pick: Add Selected adds the picked item', async () => {
  const T = mediaTab();
  T.win.mediaLibEdit('lib-ad');
  assert.deepEqual(T.footer(), ['Save', 'Cancel'], 'the edit window has Save');
  T.press('Cancel');
  assert.equal(T.shown(), false, 'Cancel closes it');
  T.win.mediaAssignPickItem('videos');
  assert.deepEqual(T.footer(), ['Add Selected', 'Cancel'], 'the pick opens with Add Selected');
  T.win.mediaPickerToggle('lib-vid2', true);
  await T.press('Add Selected');
  assert.deepEqual(T.state.working().airlines.AC.videos.itemIds, ['lib-vid', 'lib-vid2'], 'the picked video is added');
  assert.deepEqual(T.calls.updateItem, [], 'the earlier library item is not saved again');
  assert.match(T.calls.assignFlash.join(' '), /Added 1 item to AC/);
  assert.deepEqual(T.calls.libFlash, [], 'and nothing says Saved');
});

test('an edit window left any other way: the next pick still opens with Add Selected', async () => {
  const T = mediaTab();
  T.win.mediaLibEdit('lib-ad');
  // hidden without its own Cancel, x or Esc (the case the old open missed)
  T.d.getElementById('mlPickerModal').style.display = 'none';
  assert.deepEqual(T.footer(), ['Save', 'Cancel'], 'the edit footer is still there');
  T.win.mediaAssignPickItem('videos');
  assert.equal(T.shown(), true);
  assert.deepEqual(T.footer(), ['Add Selected', 'Cancel'], 'opening a pick puts Add Selected back');
  T.win.mediaPickerToggle('lib-vid2', true);
  await T.press('Add Selected');
  assert.deepEqual(T.state.working().airlines.AC.videos.itemIds, ['lib-vid', 'lib-vid2']);
  assert.deepEqual(T.calls.updateItem, [], 'Save of the earlier item is never pressed');
  assert.equal(T.shown(), false, 'and the window closes');
});

test('the library editor still saves with its own Save, and the window comes back as a pick window', async () => {
  const T = mediaTab();
  T.win.mediaLibEdit('lib-ad');
  await T.press('Save');
  assert.deepEqual(T.calls.updateItem, ['lib-ad'], 'Save of the editor saves its item');
  assert.deepEqual(T.footer(), ['Add Selected', 'Cancel'], 'and the footer is the pick footer again');
});

// ═══ 2. no programmer command in what staff read ════════════════════════════

test('the library editor and the bulk tool say what to do in plain words, not wrangler', () => {
  for (const name of ['mediaLibEditSave', 'mediaLibBulkApply']) {
    const body = liftWindow(MENU, name);
    const said = (body.match(/_(lib|bulk)Flash\('([^']*)'/g) || []).join(' ');
    assert.doesNotMatch(body, /wrangler|fids-proxy|redeploy|hard-refresh/i, name + ' names no programmer command');
    assert.match(said, /Reload this page and try once more/, name + ' says what to do');
    assert.match(said, /tell the person who looks after the boards/, name + ' says who to tell when it still fails');
  }
  assert.doesNotMatch(MENU, /wrangler deploy/, 'menu.js tells nobody to run wrangler deploy');
});

test('a category the server did not take: the editor says so in words, and still closes', async () => {
  const T = mediaTab();
  // a server that answers 200 and drops the category (an old worker)
  T.win.FIDS_MEDIA.updateItem = async function (id, patch) { T.calls.updateItem.push(id); return { id, label: patch.label, category: 'ads' }; };
  T.win.mediaLibEdit('lib-ad');
  T.d.getElementById('mlEditCategory').value = 'background';
  await T.press('Save');
  assert.match(T.calls.libFlash.join(' '), /The name is saved, but the category is not: the server did not take it\. Reload this page/);
  assert.equal(T.shown(), false);
});

// ═══ 3 and 4. the library picker: escaped cards, the upload strip by role ═══

function libraryPicker(role, items, opts) {
  const dom = makeDom();
  const d = dom.document;
  // the picker window as _ensureModal draws it
  const src = `
    function _menuIsAdmin() { return role === 'admin'; }
    window.FIDS_MEDIA = { loadLibrary: async function () { return { items: items }; }, getLibrary: function () { return { items: items }; } };
    ${liftModule(MENU, 'window.FIDS_MEDIA_PICKER = (function() {')}
  `;
  const win = { CSS: { escape: (s) => s } };
  new Function('document', 'window', 'role', 'items', 'setTimeout', 'console', src)(d, win, role, items, (f) => f(), { warn() {}, error() {}, log() {} });
  return win.FIDS_MEDIA_PICKER.open(Object.assign({ category: 'background', type: 'image', title: 'Pick background image from Library', allowUpload: true }, opts || {}))
    .then(() => ({ d, picker: win.FIDS_MEDIA_PICKER, modal: d.getElementById('fmpModal') }));
}
const STOCK = { id: 'lib-stock', type: 'image', category: 'background', source: 'upload', label: 'Harbour <b>sunset</b> "50% off" <img src=x onerror=alert(1)>', url: 'https://example.com/h.jpg?a=1&b="2"', playback: {} };

test('a label with markup in it is shown as text: its card stays one card with one picture', async () => {
  const P = await libraryPicker('admin', [STOCK, { id: 'lib-sky', type: 'image', category: 'background', label: 'Night sky', url: 'https://example.com/s.jpg' }]);
  const grid = P.d.getElementById('fmpGrid');
  const cards = grid.querySelectorAll('.fmp-card');
  assert.equal(cards.length, 2, 'two items, two cards');
  const stock = cards.find((c) => c.getAttribute('data-item-id') === 'lib-stock');
  assert.ok(stock, 'the card carries its own id');
  assert.equal(stock.querySelectorAll('img').length, 1, 'only its thumbnail is a picture');
  assert.equal(stock.querySelectorAll('b').length, 0, 'no markup from the label');
  assert.match(grid.innerHTML, /Harbour &lt;b&gt;sunset&lt;\/b&gt; &quot;50% off&quot; &lt;img src=x onerror=alert\(1\)&gt;/, 'the label is escaped');
  assert.match(grid.innerHTML, /src="https:\/\/example\.com\/h\.jpg\?a=1&amp;b=&quot;2&quot;"/, 'and so is the address');
  assert.equal(stock.getAttribute('onclick'), "FIDS_MEDIA_PICKER._select(this.getAttribute('data-item-id'))", 'the click reads the id back from the card');
});

test('an id or a YouTube id with markup cannot leave its attribute', async () => {
  const P = await libraryPicker('admin', [{ id: 'x" onmouseover="alert(1)', type: 'video', category: 'background', source: 'youtube', ytId: "abc');background:url(evil", label: 'Film' }], { type: 'any' });
  const grid = P.d.getElementById('fmpGrid');
  const card = grid.querySelector('.fmp-card');
  assert.equal(card.getAttribute('data-item-id'), 'x&quot; onmouseover=&quot;alert(1)', 'the id stays inside data-item-id');
  assert.equal(card.getAttribute('onmouseover'), null);
  assert.doesNotMatch(grid.innerHTML, /evil/, 'a YouTube id that is not a YouTube id is left out of the thumbnail address');
});

test('the upload strip: an Admin sees it; a Manager reads who can upload', async () => {
  const A = await libraryPicker('admin', [STOCK]);
  assert.equal(A.d.getElementById('fmpUploadStrip').style.display, 'block', 'an Admin can upload');
  assert.equal(A.d.getElementById('fmpUploadWho').style.display, 'none');
  const M = await libraryPicker('operator', [STOCK]);
  assert.equal(M.d.getElementById('fmpUploadStrip').style.display, 'none', 'a Manager gets no upload strip (the worker would refuse it)');
  assert.equal(M.d.getElementById('fmpUploadWho').style.display, 'block');
  assert.equal(M.d.getElementById('fmpUploadWho').textContent, 'Only an Admin can add a new file to the library. Pick one that is here, or ask an Admin to upload it.');
  const V = await libraryPicker('viewer', [STOCK]);
  assert.equal(V.d.getElementById('fmpUploadStrip').style.display, 'none', 'nor does anyone else');
  // a caller that asks for no upload gets neither
  const N = await libraryPicker('operator', [STOCK], { allowUpload: false });
  assert.equal(N.d.getElementById('fmpUploadStrip').style.display, 'none');
  assert.equal(N.d.getElementById('fmpUploadWho').style.display, 'none');
  // an empty kind says who can add one
  const E = await libraryPicker('operator', []);
  assert.match(E.d.getElementById('fmpGrid').textContent, /No items in this category yet\.\s*An Admin can upload one\./);
  const EA = await libraryPicker('admin', []);
  assert.match(EA.d.getElementById('fmpGrid').textContent, /Use the upload strip below to add one\./);
});

test('a Manager who reaches the upload anyway is told, and nothing is sent', async () => {
  const M = await libraryPicker('operator', [STOCK]);
  M.d.getElementById('fmpUploadFile').files = [{ name: 'a.png', type: 'image/png' }];
  // FIDS_MEDIA.uploadFile is not even defined here: a call would throw
  await M.picker._submitUpload();
  assert.equal(M.d.getElementById('fmpUploadFlash').textContent, 'Only an Admin can add a new file to the library. Pick one that is here, or ask an Admin to upload it.');
});

// ═══ 5. the framing window ══════════════════════════════════════════════════

// media-adjust.js, all of it, over the ads of this browser (LocalMedia)
function framing(records, opts) {
  const dom = makeDom();
  const d = dom.document;
  if (opts && opts.gateBox) {
    const g = d.createElement('div'); g.id = 'gateAdCarousel';
    g.getBoundingClientRect = () => ({ width: opts.gateBox[0], height: opts.gateBox[1] });
    dom.body.appendChild(g);
  }
  const saved = [];
  const LM = read('js/local-media.js');
  // parseUrl of local-media.js, as the gate reads an address
  const parseUrl = new Function(lift(LM, 'parseUrl') + '; return parseUrl;')();
  const win = { LocalMedia: { list: () => records, update: (id, patch) => { saved.push([id, patch]); return { ok: true }; }, parseUrl } };
  if (opts && opts.innerWidth) win.innerWidth = opts.innerWidth;
  const timers = [];
  new Function('document', 'window', 'setTimeout', 'console', ADJ)(d, win, (f) => timers.push(f), { warn() {}, error() {}, log() {} });
  const $ = (id) => d.getElementById(id);
  const zoomTo = (v) => { $('maZoom').value = v; $('maZoom').fire('input'); };
  const fit = (f) => d.querySelectorAll('.maFit').find((b) => b.getAttribute('data-fit') === f).click();
  const preview = () => $('maBox').firstChild;
  return { d, win, $, saved, zoomTo, fit, preview, open: (id) => win.MediaAdjust.open(id) };
}
const PIC = { id: 'loc_pic', url: 'https://example.com/ad.jpg', label: 'Moncton', airline: 'ALL', fit: 'contain', zoom: 1.6, posX: 50, posY: 50, dwellMs: 12000, order: 999 };
const VID = { id: 'loc_vid', url: 'https://example.com/clip.mp4', label: 'Clip', airline: 'ALL', fit: 'contain', zoom: 1, posX: 50, posY: 50, dwellMs: 12000, order: 999 };
const YT = { id: 'loc_yt', url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ', label: 'Film', airline: 'ALL', fit: 'cover', zoom: 2, posX: 20, posY: 50, dwellMs: 30000, order: 2 };
const YTL = { id: 'loc_ytl', url: 'https://www.youtube.com/playlist?list=PL1234567890', label: 'List', airline: 'ALL', fit: 'contain', zoom: 1, dwellMs: 30000, order: 3 };

test('Zoom is off with Whole ad, as on the gate: the preview shows no zoom the gate would not show', () => {
  const F = framing([PIC]);
  F.open('loc_pic');
  assert.equal(F.$('maZoom').disabled, true, 'Zoom is switched off with Whole ad');
  assert.equal(F.$('maZoomVal').textContent, '×1.00', 'a zoom of 1.6 kept with Whole ad never reached the gate');
  assert.equal(F.preview().style.transform, 'scale(1)', 'the preview shows the ad unzoomed, as the gate does');
  assert.equal(F.$('maZoomHint').textContent, 'Zoom works with Fill box only: a whole ad is always shown whole on the gate.');
  F.zoomTo(2);
  assert.equal(F.preview().style.transform, 'scale(1)', 'moving the slider anyway changes nothing');
  F.$('maSave').click();
  assert.equal(F.saved[0][1].fit, 'contain');
  assert.equal(F.saved[0][1].zoom, 1, 'Whole ad is saved with no zoom');
});

test('Fill box turns Zoom on; the preview and the save carry it; back to Whole ad turns it off again', () => {
  const F = framing([PIC]);
  F.open('loc_pic');
  F.fit('cover');
  assert.equal(F.$('maZoom').disabled, false, 'Zoom works with Fill box');
  F.zoomTo(1.6);
  assert.equal(F.preview().style.transform, 'scale(1.6)');
  assert.match(F.preview().style.backgroundSize || F.preview().style.cssText, /cover/);
  F.$('maSave').click();
  assert.equal(F.saved[0][1].fit, 'cover');
  assert.equal(F.saved[0][1].zoom, 1.6, 'the zoom is saved with Fill box');
  F.fit('contain');
  assert.equal(F.$('maZoom').disabled, true);
  assert.equal(F.preview().style.transform, 'scale(1)');
});

test('the gate applies the zoom with Fill box only, the way the preview now does', () => {
  // renderGateAd: a cover picture or video carries transform:scale(zoom); a
  // contain one carries none
  const body = CORE.slice(CORE.indexOf("if (slide && slide.type === 'custom' && slide.item) {"), CORE.indexOf('// include framing controls in the dedupe key'));
  assert.ok(body.length > 1000, 'renderGateAd still paints a custom slide');
  const contain = [...body.matchAll(/if \(fit === 'contain'\) \{([\s\S]*?)\} else \{([\s\S]*?)\n      \}/g)];
  assert.equal(contain.length, 2, 'a video and a picture, each contain or cover');
  for (const [, whole, fill] of contain) {
    assert.doesNotMatch(whole, /scale\(/, 'Whole ad: no zoom on the gate');
    assert.match(fill, /transform:scale\(' \+ zoom \+ '\)/, 'Fill box: the zoom on the gate');
  }
});

test('the preview box has the shape of the gate ad box', () => {
  const F = framing([PIC], { gateBox: [842, 803] });
  F.open('loc_pic');
  const st = F.$('maBox').style;
  assert.deepEqual([st.width, st.height], ['420px', '401px'], 'the gate box on this page, scaled down');
  const G = framing([PIC]);
  G.open('loc_pic');
  assert.deepEqual([G.$('maBox').style.width, G.$('maBox').style.height], ['420px', '401px'], 'a wall gate box (842 x 803) where no gate is on the page');
  const T = framing([PIC], { gateBox: [700, 1200] });
  T.open('loc_pic');
  assert.deepEqual([T.$('maBox').style.width, T.$('maBox').style.height], ['274px', '470px'], 'a tall gate keeps its tall box');
});

test('the preview box is never wider than the window: on a phone it fits the screen and keeps the shape', () => {
  // the window is min(760px, 94vw), border-box, inside 22 px of padding and a
  // 1 px border: on a 390 phone 366.6 - 46 = 320 px are left for the box
  assert.match(ADJ, /<div style="box-sizing:border-box;[^"]*padding:22px;width:min\(760px,94vw\);/, 'the window is border-box, 22 px of padding, min(760px, 94vw)');
  assert.match(ADJ, /<div id="maBox" style="box-sizing:border-box;width:/, 'the box width counts its border');
  const P = framing([PIC], { innerWidth: 390 });
  P.open('loc_pic');
  const w = parseInt(P.$('maBox').style.width, 10), h = parseInt(P.$('maBox').style.height, 10);
  assert.ok(w <= 364, 'the box fits a 390 phone (was 420, its right edge at 445)');
  assert.deepEqual([w, h], [320, 305], 'the room left in the window, in the gate box shape (842 x 803)');
  const W = framing([PIC], { innerWidth: 1680 });
  W.open('loc_pic');
  assert.deepEqual([W.$('maBox').style.width, W.$('maBox').style.height], ['420px', '401px'], 'a wall screen keeps the full size');
  const N = framing([PIC], { innerWidth: 200 });
  N.open('loc_pic');
  assert.equal(N.$('maBox').style.width, '160px', 'never smaller than 160 px');
  const PT = framing([PIC], { innerWidth: 390, gateBox: [700, 1200] });
  PT.open('loc_pic');
  assert.deepEqual([PT.$('maBox').style.width, PT.$('maBox').style.height], ['274px', '470px'], 'a tall gate box already fits a phone');
});

test('a YouTube video: no Fit, Zoom or position, nothing to reset, and the preview fetches nothing', () => {
  for (const rec of [YT, YTL]) {
    const F = framing([rec]);
    F.open(rec.id);
    for (const id of ['maFitRow', 'maZoomRow', 'maPosXRow', 'maPosYRow', 'maReset']) assert.equal(F.$(id).style.display, 'none', id + ' hidden for YouTube');
    assert.equal(F.$('maYtNote').style.display, 'block');
    assert.equal(F.$('maYtNote').textContent, 'A YouTube video plays whole in the gate box, in its own player, and the gate never cuts it: it plays to its end. Fit, Zoom and position do not apply to it; the play order does.');
    assert.equal(F.$('maSave').textContent, 'Save');
    assert.match(F.preview().textContent, rec === YTL ? /YouTube playlist: shown whole/ : /YouTube video: shown whole/);
    assert.equal(F.preview().style.backgroundImage, undefined, 'no picture is asked of the YouTube address');
    assert.equal(F.$('maDurHint').textContent, 'The gate never cuts a video: it plays to its end, up to 10 minutes past this time. With Loop on, it plays again until this time is up. This time is also used when YouTube does not say how long the video is (a live stream). Loop is off for this one: it plays once.');
    assert.doesNotMatch(F.$('maDurHint').textContent + F.$('maYtNote').textContent, /type the seconds it should play|only the duration/, 'nothing says the time cuts a video');
    F.$('maDwell').value = '45'; F.$('maDwell').fire('input');
    F.$('maSave').click();
    assert.equal(F.saved[0][1].dwellMs, 45000, 'the duration is saved');
    assert.equal(F.$('maMsg').textContent, 'Saved. The gate display will use this order and time.');
  }
});

test('a picture says why there is no Use full length; a video file keeps it', () => {
  const F = framing([PIC]);
  F.open('loc_pic');
  assert.equal(F.$('maDurHint').textContent, 'How long the picture stays on the gate: 2 to 600 seconds. Use full length is for video files only.');
  const V = framing([VID]);
  V.open('loc_vid');
  assert.equal(V.$('maDurHint').textContent, 'The gate never cuts a video: it plays to its end, up to 10 minutes past this time. With Loop on, it plays again until this time is up. Loop is off for this one: it plays once.', 'a video file says what the time does');
  const L = framing([Object.assign({}, VID, { loop: true })]);
  L.open('loc_vid');
  assert.match(L.$('maDurHint').textContent, / Loop is on for this one\.$/, 'with Loop on it says so');
  // its length, once read from the file, goes on a line of its own under that
  assert.match(ADJ, /var line = document\.createElement\('div'\);\s*line\.id = 'maFullLen';[\s\S]*?ufBtn\.textContent = 'Use full length';[\s\S]*?durHint\.appendChild\(line\);/, 'Use full length is added under the hint, not in its place');
});

test('what the hint says is what the gate does: a video is held to its end, 10 minutes at most past its time', () => {
  assert.match(CORE, /var FIDS_AD_VIDEO_CAP_MS = 600000;/, 'the most a video is held past its time: 10 minutes');
  assert.match(CORE, /function _gateAdVideoHoldMs\(now\)/, 'the gate holds a video in the middle of a play');
  assert.match(CORE, /function fidsAdLoops\(item\) \{\s*var pb = item && item\.playback;\s*return !\(pb && pb\.loop === false\);/, 'Loop is read from playback.loop');
  // a link pasted on one screen carries its own Loop box to the gate
  const LM = read('js/local-media.js');
  assert.match(LM, /base\.playback = \{ loop: !!rec\.loop \};/, 'the Loop box of the item is its playback.loop');
});

test('Reset framing says what it resets, and leaves the duration and the play order', () => {
  const F = framing([Object.assign({}, PIC, { fit: 'cover', zoom: 2, posX: 10, posY: 80, dwellMs: 40000, order: 3 })]);
  F.open('loc_pic');
  assert.equal(F.$('maReset').textContent, 'Reset framing');
  assert.match(F.$('maReset').getAttribute('title'), /Fit, Zoom and position go back to the start: Whole ad, ×1, centred\. Duration and play order stay as they are\./);
  F.$('maReset').click();
  assert.equal(F.$('maMsg').textContent, 'Framing reset: Whole ad, zoom ×1, centred. Duration and play order are as they were. Press Save framing to keep it.');
  assert.equal(F.$('maZoom').disabled, true);
  F.$('maSave').click();
  const p = F.saved[0][1];
  assert.deepEqual([p.fit, p.zoom, p.posX, p.posY], ['contain', 1, 50, 50], 'the framing is back to the start');
  assert.deepEqual([p.dwellMs, p.order], [40000, 3], 'the duration and the order are as they were');
});

// ═══ 6. the background addresses window ═════════════════════════════════════

test('the background addresses window says this screen, and that a Screens line wins', () => {
  const fn = CORE.slice(CORE.indexOf('\nfunction manageCustomBgUrls('), CORE.indexOf('\n// (Legacy CUSTOM VIDEO COLLECTION MANAGER'));
  assert.ok(fn.length > 500, 'manageCustomBgUrls is there');
  assert.doesNotMatch(fn, /all screens will rotate/, 'not every screen: the list is kept in this browser');
  assert.match(fn, /When Background is set to Custom, this screen takes turns through these pictures\. The list is kept in this browser only, so other browsers and TVs do not get it\./,
    'boards in one browser share the list (rotate.html keeps three): it is other browsers and TVs that do not get it');
  assert.match(fn, /A TV with its own background on its line in the Screens list \(settings page\) shows that one instead\./);
  // A TV with its own background never gets the window, and its choices are
  // read once when the page starts (a change reloads it): a line for that
  // case inside the window could never show, so there is none
  assert.match(fn, /if \(typeof _fidsTvBg === 'function' && _fidsTvBg\(\)\) return;/, 'a TV with its own background: no window');
  assert.doesNotMatch(fn, /customBgTvWins/, 'no line that could never show');
  const HA = read('js/host-airport.js');
  assert.match(HA, /var atStart = effective\(\);/, 'the choices of a TV are read once, when the page starts');
  assert.match(HA, /bg: function \(\) \{\s*if \(!atStart\.bg\) return null;/, 'its background is the one it started with');
});
