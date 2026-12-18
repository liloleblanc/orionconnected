'use strict';

// v24232 — ESC CLOSES WHAT IS OPEN AND NEVER TAKES STAFF OFF THE BOARD.
//
// The Esc handler of the boards (_fidsEscape in fids-core.js) knew only the
// menus of the bar. Signed-in staff pressing Esc in the sign-in box, the
// library picker, the media pick or edit window, the framing window or the
// background addresses window were sent to the airport and screen picker,
// off the board, in the middle of an edit. One press now closes the topmost
// thing open, and only that; only with nothing open at all does someone
// signed in go to the picker. A visitor never leaves the board.
//
// These tests run the real code: _fidsEscape and the windows of fids-core.js,
// the library picker, the console listener and the media windows of menu.js,
// and the whole of media-adjust.js, against a small DOM that parses the real
// markup of the boards and of menu.html. Each key press goes through the
// keydown listeners of the page in the order the pages load them
// (fids-core.js before menu.js), as a browser does.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const FC = path.resolve(__dirname, '..', 'fids-current');
const read = (f) => fs.readFileSync(path.join(FC, f), 'utf8');
const CORE = read('js/fids-core.js');
const MENU = read('js/menu.js');
const ADJ = read('js/media-adjust.js');
const MENU_HTML = read('menu.html');
const BOARDS = ['fids.html', 'gids.html', 'bids.html', 'traffic.html'];

// ── lifting real code ───────────────────────────────────────────────────────
// From a head to the brace that closes the first brace after it, past strings
// and comments.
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
// a function declaration, by name (indented ones too)
function lift(src, name) {
  const m = new RegExp('(^|\\n)[ \\t]*(async )?function ' + name + '\\(').exec(src);
  assert.ok(m, 'must define ' + name);
  const start = m.index + m[1].length;
  return src.slice(start, upToClose(src, start, name));
}
// a top-level function whose body a brace matcher cannot walk (a regex literal
// with a quote in it): up to the first closing brace at the start of a line
function liftTop(src, name) {
  const at = src.indexOf('\nfunction ' + name + '(');
  assert.ok(at >= 0, 'must define ' + name);
  const end = src.indexOf('\n}\n', at);
  assert.ok(end > at, name + ' ends');
  return src.slice(at + 1, end + 2);
}
// a module of a file, from its head to the first line that closes it: })();
function liftModule(src, head) {
  const at = src.indexOf(head);
  assert.ok(at >= 0, 'must define ' + head);
  const end = src.indexOf('\n})();', at);
  assert.ok(end > at, head + ' ends');
  return src.slice(at, end + 6);
}
// a statement that starts with head and ends with the brace closing it, plus a tail
function liftFrom(src, head, tail) {
  const at = src.indexOf(head);
  const end = upToClose(src, at, head);
  assert.equal(src.slice(end, end + tail.length), tail, head + ' ends with ' + tail);
  return src.slice(at, end + tail.length);
}

// ── a DOM small enough to read, real enough for these windows ──────────────
const VOID = new Set(['input', 'br', 'img', 'hr', 'meta', 'link', 'source', 'wbr', 'area', 'base', 'col', 'embed', 'param', 'track']);
function makeDom() {
  const all = [];
  const docEv = {};
  let runner = null;   // evaluates an inline onclick in the page
  function parseStyle(st, text) {
    String(text || '').split(';').forEach((decl) => {
      const i = decl.indexOf(':');
      if (i > 0) st[decl.slice(0, i).trim().replace(/-([a-z])/g, (x, c) => c.toUpperCase())] = decl.slice(i + 1).trim();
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
      this.id = ''; this.value = ''; this._text = ''; this._html = '';
      const cls = new Set(); this._cls = cls;
      this.classList = {
        add: (...c) => c.forEach((x) => cls.add(x)), remove: (...c) => c.forEach((x) => cls.delete(x)),
        contains: (c) => cls.has(c), toggle: (c, on) => { const v = on === undefined ? !cls.has(c) : !!on; if (v) cls.add(c); else cls.delete(c); return v; }
      };
      all.push(this);
    }
    set className(v) { this._cls.clear(); String(v).split(/\s+/).filter(Boolean).forEach((c) => this._cls.add(c)); }
    get className() { return [...this._cls].join(' '); }
    set innerHTML(h) {
      for (const c of this.children) c.parentNode = null;
      this.children = []; this._text = ''; this._html = String(h);
      parseInto(this, this._html);
    }
    get innerHTML() { return this._html; }
    set textContent(v) { for (const c of this.children) c.parentNode = null; this.children = []; this._text = String(v); }
    get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); }
    get firstChild() { return this.children[0] || null; }
    get lastElementChild() { return this.children[this.children.length - 1] || null; }
    get parentElement() { return this.parentNode; }
    get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n === html; }
    get offsetHeight() {
      if (!this.isConnected) return 0;
      for (let n = this; n; n = n.parentNode) if (n.style.display === 'none') return 0;
      return this.style.display ? 20 : 0;
    }
    appendChild(c) { if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = this; this.children.push(c); return c; }
    insertBefore(c, ref) {
      if (c.parentNode) c.parentNode.removeChild(c);
      const i = ref ? this.children.indexOf(ref) : -1;
      c.parentNode = this;
      if (i < 0) this.children.push(c); else this.children.splice(i, 0, c);
      return c;
    }
    removeChild(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); c.parentNode = null; return c; }
    remove() { if (this.parentNode) this.parentNode.removeChild(this); }
    setAttribute(k, v) {
      this._attrs[k] = String(v);
      if (k === 'id') this.id = String(v);
      else if (k === 'class') this.className = v;
      else if (k === 'style') parseStyle(this.style, v);
      else if (k === 'value') this.value = String(v);
    }
    getAttribute(k) { return k === 'id' ? (this.id || null) : (Object.prototype.hasOwnProperty.call(this._attrs, k) ? this._attrs[k] : null); }
    hasAttribute(k) { return this.getAttribute(k) !== null; }
    removeAttribute(k) { delete this._attrs[k]; }
    addEventListener(t, fn) { (this._ev[t] = this._ev[t] || []).push(fn); }
    focus() {} blur() { this.blurred = true; } scrollIntoView() {}
    // a click: its listeners, then its onclick (a function, or the inline words run in the page)
    click() {
      const e = { type: 'click', target: this, stopPropagation() {}, preventDefault() {} };
      for (const fn of (this._ev.click || []).slice()) fn(e);
      if (typeof this.onclick === 'function') this.onclick(e);
      else if (this.getAttribute('onclick') && runner) runner(this.getAttribute('onclick'));
    }
    *walk() { for (const c of this.children.slice()) { yield c; yield* c.walk(); } }
    matches(sel) { return String(sel).split(',').some((s) => matchChain(this, s.trim().split(/\s+/))); }
    closest(sel) { for (let n = this; n; n = n.parentNode) if (n.matches && n.matches(sel)) return n; return null; }
    querySelector(sel) { for (const n of this.walk()) if (n.matches(sel)) return n; return null; }
    querySelectorAll(sel) { const out = []; for (const n of this.walk()) if (n.matches(sel)) out.push(n); return out; }
  }
  // one compound selector: tag, #id, .class, [attr], [attr="v"], [attr*="v"]
  function matchOne(el, sel) {
    const re = /^[a-zA-Z][\w-]*|#[\w-]+|\.[\w-]+|\[([\w-]+)(?:(\*?=)"([^"]*)")?\]/g;
    let m, used = 0;
    while ((m = re.exec(sel)) && m.index === used) {
      used += m[0].length;
      const t = m[0];
      if (t[0] === '#') { if (el.id !== t.slice(1)) return false; }
      else if (t[0] === '.') { if (!el._cls.has(t.slice(1))) return false; }
      else if (t[0] === '[') {
        const v = el.getAttribute(m[1]);
        if (v === null) return false;
        if (m[2] === '=' && v !== m[3]) return false;
        if (m[2] === '*=' && v.indexOf(m[3]) < 0) return false;
      } else if (t.toUpperCase() !== el.tagName) return false;
    }
    assert.equal(used, sel.length, 'a selector form this DOM does not know: ' + sel);
    return true;
  }
  function matchChain(el, parts) {
    if (!matchOne(el, parts[parts.length - 1])) return false;
    if (parts.length === 1) return true;
    for (let n = el.parentNode; n && n.tagName; n = n.parentNode) if (matchChain(n, parts.slice(0, -1))) return true;
    return false;
  }
  function parseInto(parent, src) {
    const lower = src.toLowerCase();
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
      if (tag === 'script' || tag === 'style' || tag === 'textarea') {
        const end = lower.indexOf('</' + tag, re.lastIndex);
        re.lastIndex = end < 0 ? src.length : end;
        stack.push(el);
        continue;
      }
      if (!VOID.has(tag) && !m[4]) stack.push(el);
    }
  }
  const html = new El('html'); const head = new El('head'); const body = new El('body');
  html.appendChild(head); html.appendChild(body);
  const document = {
    readyState: 'complete', documentElement: html, head, body,
    createElement: (t) => new El(t),
    createTextNode: (t) => { const n = new El('#text'); n._text = String(t); return n; },
    getElementById: (id) => { for (const n of html.walk()) if (n.id === id) return n; return null; },
    querySelector: (s) => html.querySelector(s),
    querySelectorAll: (s) => html.querySelectorAll(s),
    addEventListener: (t, fn) => { (docEv[t] = docEv[t] || []).push(fn); }
  };
  // a key press, through the keydown listeners of the page in their order;
  // repeat true is one the key sends by itself while it is held down
  function press(key, target, repeat) {
    const e = {
      type: 'keydown', key, target: target || body, defaultPrevented: false, repeat: !!repeat,
      preventDefault() { this.defaultPrevented = true; }, stopPropagation() {}, stopImmediatePropagation() { this._stop = true; }
    };
    for (const fn of (docEv.keydown || []).slice()) { fn(e); if (e._stop) break; }
    return e;
  }
  return { document, html, body, El, parseInto, press, setRunner: (r) => { runner = r; }, listeners: (t) => (docEv[t] || []).length };
}

// The markup of a window, out of a page: from <div id="..."> to its closing </div>
function block(src, id) {
  const at = src.indexOf('<div id="' + id + '"');
  assert.ok(at >= 0, id + ' is in the page');
  const re = /<div\b|<\/div>/g;
  re.lastIndex = at;
  let depth = 0, m;
  while ((m = re.exec(src))) {
    depth += m[0] === '</div>' ? -1 : 1;
    if (depth === 0) return src.slice(at, re.lastIndex);
  }
  throw new Error('unclosed ' + id);
}

function store(seed) {
  const m = new Map(Object.entries(seed || {}));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } };
}
// a token that has run out (an hour ago); no secret, never sent anywhere
function expiredToken() {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ sub: 'staff', role: 'admin', exp: Math.floor(Date.now() / 1000) - 3600 }) + '.sig';
}

// ── one board page ──────────────────────────────────────────────────────────
// order 'board-first' registers the listeners as the pages load them
// (fids-core.js, then menu.js); 'menu-first' the other way round.
function boardPage(o) {
  const opts = o || {};
  const dom = makeDom();
  const page = read(opts.file || 'gids.html');
  const went = [];
  const timers = [];
  const ctx = {
    document: dom.document, console: { log() {}, warn() {}, error() {} },
    localStorage: store(opts.local), sessionStorage: store(),
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, clearTimeout() {},
    alert() {}, confirm: () => true,
    atob: (s) => Buffer.from(s, 'base64').toString('binary'), btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
    getComputedStyle: (el) => ({ display: (el && el.style && el.style.display) || 'block' }),
    location: { href: 'https://yqm.orionconnected.com/gids?gate=4', search: '', hash: '' },
    signedIn: opts.signedIn !== false, went, bgUrls: []
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  const run = (src) => vm.runInContext(src, ctx);
  dom.setRunner(run);
  // the windows the page itself carries, and the console with what it holds (menu.html)
  for (const id of ['apPanel', 'overridePanel', 'loginModal', 'testFlightModal']) dom.parseInto(dom.body, block(page, id));
  dom.parseInto(dom.body, MENU_HTML);
  // the phone menu sheet a narrow gate screen draws (fids-core.js _mobileNavHtml), folded;
  // a browser reads its max-height:0 back as 0px
  dom.parseInto(dom.body, '<div id="gidsMobileNav"><div id="gmnOpts" style="max-height:0px;opacity:0;padding:0 14px;"></div></div>');
  // a dropdown of the menu bar (menubar.js builds them; .mbar-group.open is an open one)
  dom.parseInto(dom.body, '<div class="ctrl"><div class="mbar-group" id="barCustomize"><button class="mbar-title">Customize</button><div class="mbar-panel"></div></div></div>');

  // the board: the session as a switch, the trip to the picker recorded
  run(`
    function fidsSignedIn() { return signedIn === true; }
    function fidsCanEdit() { return signedIn === true; }
    function returnToLobby() { went.push('picker.html'); }
    function clearSearch() {}
    function menuSearchFlight() {}
    function _loadCustomBgUrls() { return bgUrls.slice(); }
    function _saveCustomBgUrls(u) { bgUrls = u.slice(); }
    var GATE_BG_MODE = 'photo', dedicatedRenderKey = '';
    function renderDedicatedScreen() {}
    ${lift(CORE, '_fidsTokenExpired')}
    ${lift(CORE, '_fidsAuthToken')}
    ${lift(CORE, 'showLoginModal')}
    ${lift(CORE, 'cancelLogin')}
    ${lift(CORE, 'closeCustomBgManager')}
    ${liftTop(CORE, 'manageCustomBgUrls')}
    ${lift(CORE, 'gidsNavToggle')}
    ${lift(CORE, '_fidsEscape')}
  `);
  // menu.js: the console, the library picker, the media pick and edit window
  const menuPart = `
    ${lift(MENU, 'closeOverlayMenu')}
    ${lift(MENU, '_fidsDetachModal')}
    ${liftFrom(MENU, "document.addEventListener('keydown', function(e) {\n  if (e.key === 'Escape'", ');')}
    window.FIDS_MEDIA = { loadLibrary: async function () { return { items: [] }; }, getLibrary: function () { return { items: [] }; } };
    ${liftModule(MENU, 'window.FIDS_MEDIA_PICKER = (function() {')}
    var _libCache = { items: [
      { id: 'lib1', type: 'image', label: 'Moncton sunset', url: 'https://example.com/a.jpg', category: 'ads', playback: {} },
      { id: 'lib2', type: 'video', label: 'Terminal walk', url: 'https://example.com/b.mp4', category: 'ads', playback: {} }
    ] };
    var _assignWorking = { airlines: { AC: { videos: { mode: 'rotate', itemIds: [], primaryId: null }, images: { mode: 'rotate', itemIds: [], primaryId: null } } } };
    var _currentAirline = 'AC', _pickerSlot = null, _pickerSelected = {};
    // _esc of menu.js, as it reads (not lifted: the brace matcher cannot walk its regex of a quote)
    function _esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
    function _libFlash() {}
    ${lift(MENU, '_renderPicker')}
    ${lift(MENU, '_pickerClearFlash')}
    ${liftFrom(MENU, 'window.mediaAssignPickItem = function', ';')}
    ${liftFrom(MENU, 'window.mediaLibEdit = function', ';')}
    ${liftFrom(MENU, 'window.mediaPickerClose = function', ';')}
    ${lift(MENU, '_pickerAddSelectedFooter')}
  `;
  const boardListens = "document.addEventListener('keydown', _fidsEscape);";
  assert.ok(CORE.includes('\n' + boardListens + '\n'), 'fids-core.js listens with _fidsEscape');
  if (opts.order === 'menu-first') { run(menuPart); run(boardListens); }
  else { run(boardListens); run(menuPart); }
  // the framing window (all of media-adjust.js), over one ad of this browser
  run("window.LocalMedia = { list: function () { return [{ id: 'ad1', url: 'https://example.com/ad.jpg', type: 'image' }]; }, update: function () {} };");
  run(ADJ);
  const d = dom.document;
  const $ = (id) => d.getElementById(id);
  const shows = (id) => { const el = $(id); return !!(el && el.style.display && el.style.display !== 'none'); };
  const esc = (target) => dom.press('Escape', target);
  const held = (target) => dom.press('Escape', target, true);
  const buttons = (el) => el.querySelectorAll('button').map((b) => b.textContent.trim());
  return { ctx, dom, d, $, shows, esc, held, went, run, buttons, timers };
}

// ═══ each window: one press closes it, and the board stays ═══════════════════

test('signed in: one Esc closes each window, the board stays; with nothing open the next Esc goes to the picker', async () => {
  const B = boardPage();
  const { $, shows, esc, went } = B;
  const staysOn = (what) => assert.deepEqual(went, [], what + ': still on the board');

  // the sign-in box (Sign in in the bar, login in the address)
  B.ctx.showLoginModal();
  assert.equal(shows('loginModal'), true, 'the sign-in box is open');
  esc();
  assert.equal(shows('loginModal'), false, 'one press closes the sign-in box');
  staysOn('the sign-in box');

  // the sign-in box that came up because a sign-in ran out
  B.ctx.localStorage.setItem('fids_token', expiredToken());
  assert.equal(B.ctx._fidsAuthToken(), null, 'a token that ran out is no token');
  assert.equal(shows('loginModal'), true, 'and the sign-in box comes up');
  esc();
  assert.equal(shows('loginModal'), false, 'one press closes it');
  staysOn('the sign-in box of a sign-in that ran out');

  // the library picker (Pick from Library)
  await B.ctx.FIDS_MEDIA_PICKER.open({ category: 'background', type: 'image', title: 'Pick background image from Library' });
  assert.equal(shows('fmpModal'), true, 'the library picker is open');
  esc();
  assert.equal(shows('fmpModal'), false, 'one press closes the library picker');
  staysOn('the library picker');

  // the media pick window (Media, pick items for an airline)
  B.ctx.mediaAssignPickItem('videos');
  assert.equal(shows('mlPickerModal'), true, 'the media pick window is open');
  assert.deepEqual(B.buttons($('mlPickerFooter')), ['Add Selected', 'Cancel']);
  esc();
  assert.equal(shows('mlPickerModal'), false, 'one press closes it');
  staysOn('the media pick window');

  // the media edit window (Media, Library, Edit), which borrows the same window
  B.ctx.mediaLibEdit('lib1');
  assert.equal(shows('mlPickerModal'), true, 'the edit window is open');
  assert.deepEqual(B.buttons($('mlPickerFooter')), ['Save', 'Cancel'], 'with Save in its footer');
  esc();
  assert.equal(shows('mlPickerModal'), false, 'one press closes it');
  staysOn('the media edit window');
  assert.deepEqual(B.buttons($('mlPickerFooter')), ['Add Selected', 'Cancel'], 'and Add Selected is back in the footer');
  B.ctx.mediaAssignPickItem('images');
  assert.deepEqual(B.buttons($('mlPickerFooter')), ['Add Selected', 'Cancel'], 'the next pick opens with Add Selected');
  esc();

  // the framing window (Customize, Middle-Screen Media, Adjust)
  B.ctx.MediaAdjust.open('ad1');
  assert.equal(shows('mediaAdjustOverlay'), true, 'the framing window is open');
  esc();
  assert.equal($('mediaAdjustOverlay'), null, 'one press closes the framing window, and nothing of it is left');
  staysOn('the framing window');

  // the background addresses window (Customize, Background, Manage URLs)
  B.ctx.manageCustomBgUrls();
  assert.equal(shows('customBgManager'), true, 'the background window is open');
  assert.equal(shows('customBgBackdrop'), true, 'with its dark layer');
  esc();
  assert.equal($('customBgManager'), null, 'one press closes the background window');
  assert.equal($('customBgBackdrop'), null, 'and its dark layer');
  staysOn('the background window');

  // the Test flight form and the correction panel (v24230)
  $('testFlightModal').style.display = 'flex';
  esc();
  assert.equal(shows('testFlightModal'), false, 'one press closes the Test flight form');
  staysOn('the Test flight form');
  $('overridePanel').classList.add('open');
  esc();
  assert.equal($('overridePanel').classList.contains('open'), false, 'one press closes the correction panel');
  staysOn('the correction panel');

  // the menu sheet at the foot of a narrow gate screen
  B.ctx.gidsNavToggle();
  assert.notEqual($('gmnOpts').style.maxHeight, '0', 'the phone menu sheet is open');
  esc();
  assert.equal($('gmnOpts').style.maxHeight, '0', 'one press folds it');
  staysOn('the phone menu sheet');
  $('gidsMobileNav').classList.add('open');   // the sheet as gids-mobile-nav.js draws it
  esc();
  assert.equal($('gidsMobileNav').classList.contains('open'), false, 'and the other maker of it');
  staysOn('the phone menu sheet of gids-mobile-nav.js');

  // the menus of the bar: the console and an open dropdown, one layer
  $('overlayMenu').classList.add('open');
  $('barCustomize').classList.add('open');
  esc();
  assert.equal($('overlayMenu').classList.contains('open'), false, 'the console closes');
  assert.equal($('barCustomize').classList.contains('open'), false, 'and the dropdown of the bar with it');
  staysOn('the menus of the bar');

  // nothing open at all: staff go to the airport and screen picker, as before
  esc();
  assert.deepEqual(went, ['picker.html'], 'with nothing open, Esc goes to the picker');
});

test('a visitor: Esc closes the sign-in box and never leaves the board', () => {
  const V = boardPage({ signedIn: false });
  V.ctx.showLoginModal();
  V.esc();
  assert.equal(V.shows('loginModal'), false, 'one press closes the sign-in box');
  V.esc(); V.esc();
  assert.deepEqual(V.went, [], 'nothing open: a visitor stays on the board, as before');
});

// ═══ one press, one layer ═════════════════════════════════════════════════════

test('one press closes the topmost thing only: picker, then background window, then the menus, then the picker page', async () => {
  const B = boardPage();
  const { $, shows, esc, went, d } = B;
  // the picker made once before (an airport logo, say), so it sits early in the page
  await B.ctx.FIDS_MEDIA_PICKER.open({ category: 'airport-logo' });
  esc();
  // the console and a dropdown of the bar, then Manage URLs, then Pick from Library in it
  $('overlayMenu').classList.add('open');
  $('barCustomize').classList.add('open');
  B.ctx.manageCustomBgUrls();
  $('customBgPickLibraryBtn').click();
  await new Promise((r) => setImmediate(r));
  assert.equal(shows('fmpModal'), true, 'the library picker is open over the background window');
  const order = d.body.children;
  assert.ok(order.indexOf($('fmpModal')) > order.indexOf($('customBgManager')),
    'the picker is drawn after the background window (same z-index), so it is the one on top');

  esc();
  assert.equal(shows('fmpModal'), false, 'press 1: the library picker');
  assert.equal(shows('customBgManager'), true, 'the background window stays');
  assert.equal($('overlayMenu').classList.contains('open'), true, 'the console stays: the console listener of menu.js did not use the same press');
  assert.deepEqual(went, []);

  esc();
  assert.equal($('customBgManager'), null, 'press 2: the background window');
  assert.equal($('customBgBackdrop'), null, 'with its dark layer');
  assert.equal($('overlayMenu').classList.contains('open'), true, 'the console still stays');
  assert.equal($('barCustomize').classList.contains('open'), true, 'and the dropdown of the bar');
  assert.deepEqual(went, []);

  esc();
  assert.equal($('overlayMenu').classList.contains('open'), false, 'press 3: the menus of the bar, together');
  assert.equal($('barCustomize').classList.contains('open'), false);
  assert.deepEqual(went, [], 'still on the board');

  esc();
  assert.deepEqual(went, ['picker.html'], 'press 4: nothing open, the picker');
});

test('a window over the sign-in box closes first, then the sign-in box, then the Test flight form under it', async () => {
  const B = boardPage();
  const { $, shows, esc, went } = B;
  $('testFlightModal').style.display = 'flex';
  B.ctx.showLoginModal();
  B.ctx.mediaLibEdit('lib2');
  esc();
  assert.deepEqual([shows('mlPickerModal'), shows('loginModal'), shows('testFlightModal')], [false, true, true], 'the media edit window (drawn over the sign-in box)');
  esc();
  assert.deepEqual([shows('loginModal'), shows('testFlightModal')], [false, true], 'then the sign-in box');
  esc();
  assert.equal(shows('testFlightModal'), false, 'then the form');
  assert.deepEqual(went, [], 'and never the picker on the way');
});

test('the listeners of menu.js heard first: a press they used is never also a trip to the picker', async () => {
  const B = boardPage({ order: 'menu-first' });
  const { $, shows, esc, went } = B;
  await B.ctx.FIDS_MEDIA_PICKER.open({ category: 'background' });
  esc();
  assert.equal(shows('fmpModal'), false, 'the picker closes itself');
  assert.deepEqual(went, [], 'and the board does not go to the picker on the same press');
  $('overlayMenu').classList.add('open');
  esc();
  assert.equal($('overlayMenu').classList.contains('open'), false, 'the console closes itself');
  assert.deepEqual(went, [], 'still on the board');
  esc();
  assert.deepEqual(went, ['picker.html'], 'nothing open: the picker');
});

test('Esc in Find a Flight inside the console empties the field and leaves the console open', () => {
  const B = boardPage();
  const { $, esc, went } = B;
  $('overlayMenu').classList.add('open');
  const find = $('menuFlightSearch');
  find.value = 'AC1';
  esc(find);
  assert.equal(find.value, '', 'the field is emptied');
  assert.equal($('overlayMenu').classList.contains('open'), true, 'the console stays: that press was the field');
  assert.deepEqual(went, []);
});

// ═══ review round: a held Esc, and a window over a search field ══════════════

test('a held Esc is one press: its repeats close nothing more and never go to the picker', () => {
  const B = boardPage();
  const { $, shows, esc, held, went } = B;
  $('overlayMenu').classList.add('open');
  $('testFlightModal').style.display = 'flex';
  B.ctx.showLoginModal();
  B.ctx.mediaLibEdit('lib1');

  // the key goes down: the top window closes
  esc();
  assert.deepEqual([shows('mlPickerModal'), shows('loginModal'), shows('testFlightModal')], [false, true, true], 'the first press closes the media edit window only');
  // and stays down: the repeats it sends close nothing
  for (let i = 0; i < 6; i++) {
    const e = held();
    assert.equal(e.defaultPrevented, true, 'a repeat is used, so the listeners of menu.js leave it alone too');
  }
  assert.deepEqual([shows('loginModal'), shows('testFlightModal')], [true, true], 'the repeats close neither the sign-in box nor the form');
  assert.equal($('overlayMenu').classList.contains('open'), true, 'nor the console');
  assert.deepEqual(went, [], 'and never go to the picker');

  // pressed again, one layer at a time
  esc();
  assert.deepEqual([shows('loginModal'), shows('testFlightModal')], [false, true], 'a new press: the sign-in box');
  esc();
  assert.equal(shows('testFlightModal'), false, 'a new press: the form');
  esc();
  assert.equal($('overlayMenu').classList.contains('open'), false, 'a new press: the console');
  assert.deepEqual(went, []);

  // nothing open, the key held: the repeats never take staff off the board
  for (let i = 0; i < 6; i++) held();
  assert.deepEqual(went, [], 'a held key with nothing open stays on the board');
  esc();
  assert.deepEqual(went, ['picker.html'], 'only a new press with nothing open goes to the picker');
});

test('a window that comes up over Find a Flight takes the first Esc; the next one empties the field', () => {
  const B = boardPage();
  const { $, shows, esc, went } = B;
  $('overlayMenu').classList.add('open');
  const find = $('menuFlightSearch');
  find.value = 'AC1';
  // a sign-in runs out while the cursor is still in the field
  B.ctx.localStorage.setItem('fids_token', expiredToken());
  assert.equal(B.ctx._fidsAuthToken(), null);
  assert.equal(shows('loginModal'), true, 'the sign-in box is up over the console');

  esc(find);
  assert.equal(shows('loginModal'), false, 'press 1 closes the sign-in box');
  assert.equal(find.value, 'AC1', 'and leaves the field as it was');
  assert.equal($('overlayMenu').classList.contains('open'), true, 'and the console open');

  esc(find);
  assert.equal(find.value, '', 'press 2 empties the field');
  assert.equal($('overlayMenu').classList.contains('open'), true, 'and still leaves the console open');
  assert.deepEqual(went, [], 'on the board all the way');
});

// ═══ the background addresses window leaves no dark layer ════════════════════

test('the background window: the x, the gear again, a click on the dark layer and Esc each take the dark layer too', () => {
  const B = boardPage();
  const { $, shows, esc, went, d } = B;
  const layers = () => d.querySelectorAll('#customBgBackdrop').length + d.querySelectorAll('#customBgManager').length;

  // the close button (x)
  B.ctx.manageCustomBgUrls();
  const x = $('customBgManager').querySelector('button');
  assert.equal(x.getAttribute('onclick'), 'closeCustomBgManager()', 'the first button is the close button, and it closes both');
  x.click();
  assert.equal(layers(), 0, 'the x: no window, no dark layer');

  // the gear pressed again while it is open
  B.ctx.manageCustomBgUrls();
  assert.equal(layers(), 2);
  B.ctx.manageCustomBgUrls();
  assert.equal(layers(), 0, 'the gear again: no window, no dark layer');

  // a click on the dark layer
  B.ctx.manageCustomBgUrls();
  $('customBgBackdrop').click();
  assert.equal(layers(), 0, 'a click on the dark layer: neither is left');

  // Esc
  B.ctx.manageCustomBgUrls();
  esc();
  assert.equal(layers(), 0, 'Esc: neither is left');
  assert.deepEqual(went, []);

  // a dark layer left alone (an older page) goes before a new window is drawn, and Esc takes it too
  const stray = d.createElement('div');
  stray.id = 'customBgBackdrop';
  stray.style.cssText = 'display:block;position:fixed;inset:0;background:rgba(0,0,0,0.6);z-index:9999;';
  d.body.appendChild(stray);
  B.ctx.manageCustomBgUrls();
  assert.equal(d.querySelectorAll('#customBgBackdrop').length, 1, 'one dark layer, never two');
  esc();
  assert.equal(layers(), 0);
  d.body.appendChild(stray);
  esc();
  assert.equal(layers(), 0, 'a stray dark layer is closed by Esc');
  assert.deepEqual(went, [], 'still on the board');
  assert.equal(shows('customBgManager'), false);

  // nothing in the code takes the window away without its dark layer
  assert.doesNotMatch(CORE, /getElementById\(\\'customBgManager\\'\)\.remove\(\)/, 'the old x is gone');
  assert.match(CORE, /backdrop\.onclick = function\(\) \{ closeCustomBgManager\(\); \};/);
});

// ═══ the pages ═════════════════════════════════════════════════════════════════

test('every board page hears Esc on the board first, carries the windows Esc closes, and loads the new framing window', () => {
  for (const f of BOARDS) {
    const page = read(f);
    const core = page.indexOf('js/fids-core.js?v=');
    const menu = page.indexOf('js/menu.js?v=');
    assert.ok(core > 0 && menu > core, f + ': fids-core.js loads before menu.js, so _fidsEscape hears a press first');
    // ?v=8 brought MediaAdjust.close; every later change of the file bumps it again (v24252: 9)
    const adjV = /js\/media-adjust\.js\?v=(\d+)"/.exec(page);
    assert.ok(adjV && Number(adjV[1]) >= 8, f + ': media-adjust.js with its own ?v= bumped (MediaAdjust.close is new)');
    for (const id of ['loginModal', 'testFlightModal', 'overridePanel', 'apPanel']) assert.ok(page.includes('id="' + id + '"'), f + ': carries #' + id);
  }
  assert.match(ADJ, /window\.MediaAdjust = \{ open: open, close: closeAll \};/);
  assert.match(MENU_HTML, /<div id="mlPickerFooter" style="margin-top:12px;display:flex;gap:8px;">/, 'the footer Esc puts back is still found by its id');
});
