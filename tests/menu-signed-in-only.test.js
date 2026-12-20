'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// v24200 — THE BOARD MENU IS FOR SIGNED-IN STAFF; A VISITOR SEES AND CAN
// USE NOTHING OF IT.
//
// What a read of main found, and what is held here:
//   - Logout cleared sessionStorage only, while every token reader looks at
//     localStorage first: the next load was signed in again for up to 24 h.
//   - The menu bar opened for anyone who moved the pointer to the top edge,
//     and Customize showed every section with nobody signed in, because the
//     editor roles fell back to an admin lock.
//   - Operations (Override, Add flight) worked for any visitor, and an
//     override never expired: keyed by flight number, it came back every
//     day on that screen.
//   - The admin tabs showed from browser state anyone can type, checked for
//     about 8 s after load.
//   - A look saved while signed out was merged into, and published by, the
//     next signed-in save.
// The answer to "signed in?" is one helper, fidsSession (fids-core.js): a
// valid, unexpired session token, nothing else. The code run here is lifted
// from the files as written; only the DOM, the storage and the network
// around it are stand-ins.
//
// Later in v24200 a visitor got four things of the menu bar, on a screen over
// 700 px wide: the screen type, the gate or belt, search, and the Show only
// filters. Nothing else of the menu changed for visitors (see the visitor
// tests at the end).
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const JS = path.resolve(__dirname, '..', 'fids-current', 'js');
const CORE = fs.readFileSync(path.join(JS, 'fids-core.js'), 'utf8');
const MENU = fs.readFileSync(path.join(JS, 'menu.js'), 'utf8');
const MENUBAR = fs.readFileSync(path.join(JS, 'menubar.js'), 'utf8');
const ROLES = fs.readFileSync(path.join(JS, 'editor-roles.js'), 'utf8');
const UIOPT = fs.readFileSync(path.join(JS, 'ui-options.js'), 'utf8');
const LAYOUT = fs.readFileSync(path.join(JS, 'gids-layout.js'), 'utf8');
const MENU_CSS = fs.readFileSync(path.resolve(JS, '..', 'css', 'menu.css'), 'utf8');

// ── lifting real code ───────────────────────────────────────────────────────
// A function, by name, matched brace for brace, past strings and comments.
// Indented declarations (inside a module function) are found too.
function lift(src, name, file) {
  const m = new RegExp('(^|\\n)[ \\t]*(async )?function ' + name + '\\(').exec(src);
  assert.ok(m, `${file || 'the source'} must define ${name}`);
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
const line = (src, re, what) => { const m = re.exec(src); assert.ok(m, what + ' must be declared'); return m[0]; };

// The session helpers of fids-core.js, as one unit (lifted when a test asks,
// so each test reports its own failure). A helper a version does not have is
// left out, so a test that needs it fails on its own assertion.
const defines = (src, name) => new RegExp('(^|\\n)[ \\t]*(async )?function ' + name + '\\(').test(src);
let SESSION_ = null;
function SESSION() {
  if (SESSION_) return SESSION_;
  const optional = (re) => { const m = re.exec(CORE); return m ? m[0] : ''; };
  SESSION_ = [
    line(CORE, /var FIDS_ROLES = \[[^\]]*\];/, 'FIDS_ROLES'),
    line(CORE, /var FIDS_SIGNED_KEYS = '[^']+';/, 'FIDS_SIGNED_KEYS'),
    optional(/var FIDS_EDITOR_ROLES = \[[^\]]*\];/),
    optional(/var FIDS_SIGNED_OUT_KEY = '[^']+';/),
    optional(/var FIDS_FLIGHT_KEEP_MS = [^;]+;/),
    optional(/var FIDS_ACCOUNT_CHECK_MS = [^;]+;/), optional(/var FIDS_ACCOUNT_WAIT_MS = [^;]+;/),
    optional(/var FIDS_DN_LOOKS = \[[^\]]*\];/), optional(/var FIDS_DN_TIME = .*;/),
    optional(/var _fidsAccount = null;/), optional(/var _fidsAccountBusy = false;/), optional(/var _fidsAccountAt = 0;/),
    'var _fidsSignedInWas = null;',
    ...['_fidsTokenExpired', '_fidsTokenPayload', '_fidsSignedOutIat', '_fidsTokenEndedBy', '_fidsTokenSession', '_fidsAirportList',
      'fidsSession', 'fidsSignedIn', 'fidsSignedInRole', 'fidsSignedInAirports', 'fidsCanEdit', 'fidsCanChangeAirport',
      '_fidsAccountFor', '_fidsAccountCheck', '_fidsTokenDead', '_fidsPruneDeadTokens',
      'fidsSignOut', '_fidsSignedInSync', '_fidsSignedInRepaint', '_fidsSignedKeys', 'fidsDeviceMark', 'fidsDeviceUnmark',
      'fidsDeviceApplies', 'fidsDeviceValue', 'fidsDeviceLook', '_fidsDayNightOf', 'fidsDayNight', 'fidsFlightExpiry', 'fidsEndOfDay']
      .filter((n) => defines(CORE, n)).map((n) => lift(CORE, n, 'fids-core.js'))
  ].join('\n');
  return SESSION_;
}

// ── stand-ins ───────────────────────────────────────────────────────────────
function store(seed) {
  const m = new Map(Object.entries(seed || {}));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
    clear: () => m.clear(),
    key: (i) => [...m.keys()][i] || null,
    get length() { return m.size; },
    _m: m
  };
}
function jwt(role, expSecondsFromNow, iatSecondsFromNow) {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const body = { sub: 'staff', role, exp: now + expSecondsFromNow };
  if (typeof iatSecondsFromNow === 'number') body.iat = now + iatSecondsFromNow;
  return b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64(body) + '.sig';
}
// a token as the worker makes it since v24227: issued at a time, with the
// airports of a Manager (only what the menu shows: the worker decides)
function jwtWith(claims) {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  return b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ sub: 'staff', iat: now - 10, exp: now + 3600, ...claims }) + '.sig';
}
const ADMIN = jwt('admin', 3600);
const OPERATOR = jwt('operator', 3600);
const EXPIRED_ADMIN = jwt('admin', -60);

// A DOM small enough to read, real enough for the menu bar: elements with ids,
// classes, children, events and the simple selectors these files use.
function makeDom() {
  const all = new Set();
  class El {
    constructor(tag) {
      this.tagName = String(tag || 'div').toUpperCase();
      this.children = []; this.parentNode = null; this.style = {}; this._ev = {}; this._attrs = {};
      this.id = ''; this.value = ''; this.textContent = ''; this.innerHTML = ''; this.options = [];
      const cls = new Set(); this._cls = cls;
      this.classList = {
        add: (...c) => c.forEach((x) => cls.add(x)), remove: (...c) => c.forEach((x) => cls.delete(x)),
        contains: (c) => cls.has(c), toggle: (c, on) => { const v = on === undefined ? !cls.has(c) : !!on; if (v) cls.add(c); else cls.delete(c); return v; }
      };
      all.add(this);
    }
    set className(v) { this._cls.clear(); String(v).split(/\s+/).filter(Boolean).forEach((c) => this._cls.add(c)); }
    get className() { return [...this._cls].join(' '); }
    get firstChild() { return this.children[0] || null; }
    get parentElement() { return this.parentNode; }
    // a height only when drawn: nothing in it or above it is display none, and
    // its own display is set (an airport search list is drawn by its inline
    // display; with none the stylesheet keeps it out of sight)
    get offsetHeight() {
      for (let n = this; n; n = n.parentNode) if (n.style && n.style.display === 'none') return 0;
      return this.style.display ? 20 : 0;
    }
    blur() { this.blurred = true; }
    get nextSibling() { const p = this.parentNode; if (!p) return null; const i = p.children.indexOf(this); return p.children[i + 1] || null; }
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
    setAttribute(k, v) { this._attrs[k] = String(v); if (k === 'id') this.id = String(v); }
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this._attrs, k) ? this._attrs[k] : null; }
    hasAttribute(k) { return Object.prototype.hasOwnProperty.call(this._attrs, k); }
    removeAttribute(k) { delete this._attrs[k]; }
    addEventListener(t, fn) { (this._ev[t] = this._ev[t] || []).push(fn); }
    fire(t) { const e = { type: t, target: this, stopPropagation() { this._stop = true; }, preventDefault() {} }; (this._ev[t] || []).forEach((fn) => fn(e)); return e; }
    click() { this.fire('click'); }
    *walk() { for (const c of this.children) { yield c; yield* c.walk(); } }
    matches(sel) {
      if (sel[0] === '#') return this.id === sel.slice(1);
      const parts = sel.split('.').filter(Boolean);
      const tag = sel[0] !== '.' ? parts.shift() : null;
      if (tag && tag.toUpperCase() !== this.tagName) return false;
      return parts.every((c) => this._cls.has(c));
    }
    querySelector(sel) { for (const n of this.walk()) if (n.matches(sel)) return n; return null; }
    querySelectorAll(sel) { const out = []; for (const n of this.walk()) if (n.matches(sel)) out.push(n); return out; }
  }
  const html = new El('html'); const head = new El('head'); const body = new El('body');
  html.appendChild(head); html.appendChild(body);
  const make = (tag, id, cls, parent) => { const e = new El(tag); if (id) e.id = id; if (cls) e.className = cls; (parent || body).appendChild(e); return e; };
  const docEv = {};
  const document = {
    readyState: 'complete', documentElement: html, head, body,
    createElement: (t) => new El(t),
    getElementById: (id) => { for (const n of html.walk()) if (n.id === id) return n; return null; },
    querySelector: (s) => html.querySelector(s),
    querySelectorAll: (s) => html.querySelectorAll(s),
    addEventListener: (t, fn) => { (docEv[t] = docEv[t] || []).push(fn); }
  };
  return { El, document, html, body, make };
}
// One page: the stand-in DOM, the two stores, a window that is the global.
function page(o) {
  const opts = o || {};
  const dom = makeDom();
  const winEv = {};
  const timers = [];
  const intervals = [];
  const ctx = {
    document: dom.document, localStorage: opts.localStore || store(opts.local), sessionStorage: store(opts.session),
    console: { log() {}, warn() {}, error() {} }, JSON, Date, Math, Object, Array, String, Number, Boolean, RegExp, Error, URL, URLSearchParams,
    atob: (s) => Buffer.from(s, 'base64').toString('binary'), btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, clearTimeout() {},
    setInterval: (fn, ms) => { intervals.push({ fn, ms }); return intervals.length; }, clearInterval() {},
    getComputedStyle: (el) => ({ display: (el && el.style && el.style.display) || 'block' }),
    innerWidth: opts.width || 1200,
    CustomEvent: function (t, init) { this.type = t; this.detail = init && init.detail; },
    addEventListener: (t, fn) => { (winEv[t] = winEv[t] || []).push(fn); },
    dispatchEvent: (e) => { (winEv[e.type] || []).forEach((fn) => fn(e)); return true; },
    location: { href: opts.href || 'https://yqm.orionconnected.com/gids?gate=4', search: '', hash: '' }
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(SESSION(), ctx);
  return { ctx, dom, timers, intervals, run: (src) => vm.runInContext(src, ctx) };
}
// The board's menu bar markup, as fids.html, gids.html and bids.html carry it.
function menuBarMarkup(dom) {
  const ctrl = dom.make('div', '', 'ctrl show');
  const stw = dom.make('div', '', 'screen-type-wrap', ctrl);
  dom.make('select', 'screenTypeSel', '', stw);
  dom.make('select', 'subScreenSel', '', stw);
  dom.make('button', 'testFlightBtn', '', stw);
  dom.make('button', 'overrideBtn', '', stw);
  dom.make('button', 'btnAirport', 'btn', ctrl);
  // v24250 — no Background squares in the bar of the board any more
  dom.make('div', 'apPanel', 'ap-panel hidden');
  return ctrl;
}
const titleOf = (dom, text) => dom.document.querySelectorAll('.mbar-title').find((b) => String(b.innerHTML).indexOf(text) === 0);

// ═══ the one helper ═════════════════════════════════════════════════════════

test('signed in means a valid, unexpired session token, and nothing else', () => {
  const cases = [
    [{}, {}, false, 'nothing stored'],
    [{}, { fids_user: JSON.stringify({ role: 'admin' }) }, false, 'a role typed into fids_user is not a session'],
    [{ fids_user: JSON.stringify({ role: 'admin' }) }, {}, false, 'nor in the durable copy'],
    [{ fids_token: EXPIRED_ADMIN }, {}, false, 'an expired token'],
    [{ fids_token: 'not-a-jwt' }, {}, false, 'an unreadable one'],
    [{ fids_token: jwt('superuser', 3600) }, {}, false, 'a role the server does not issue'],
    [{ fids_token: OPERATOR }, {}, true, 'an operator'],
    [{}, { fids_token: ADMIN }, true, 'the per-tab copy alone still counts']
  ];
  for (const [local, session, want, why] of cases) {
    const p = page({ local, session });
    assert.equal(p.ctx.fidsSignedIn(), want, why);
  }
  const p = page({ local: { fids_token: ADMIN }, session: { fids_user: JSON.stringify({ role: 'viewer' }) } });
  assert.equal(p.ctx.fidsSignedInRole(), 'admin', 'the role is the one the token names');
});

test('the page carries html.fids-signed-in only while signed in, and says when that changes', () => {
  const p = page({ local: {} });
  const seen = [];
  p.ctx.addEventListener('fids-signed-in-change', (e) => seen.push(e.detail.signedIn));
  p.ctx._fidsSignedInSync();
  assert.equal(p.dom.html.classList.contains('fids-signed-in'), false);
  p.ctx.localStorage.setItem('fids_token', ADMIN);
  p.ctx._fidsSignedInSync();
  assert.equal(p.dom.html.classList.contains('fids-signed-in'), true);
  p.ctx.localStorage.setItem('fids_token', EXPIRED_ADMIN);
  p.ctx._fidsSignedInSync();
  assert.equal(p.dom.html.classList.contains('fids-signed-in'), false, 'a token that expires takes the class with it');
  assert.deepEqual(seen, [false, true, false]);
});

test('menu.css draws no part of the menu on a page that is not signed in, but the visitor bar on a wide screen', () => {
  const at = MENU_CSS.indexOf('html:not(.fids-signed-in) body .ap-panel');
  assert.ok(at >= 0, 'the gate rule exists');
  const rule = MENU_CSS.slice(at, MENU_CSS.indexOf('}', at) + 1);
  // v24236 — #menuTrigger is gone from menu.html (tests/q12-leftovers-and-fonts.test.js)
  for (const sel of ['.ap-panel', '#apPanel', '#overlayMenu', '#overridePanel', '#testFlightModal', '#fmpModal', '#mediaAdjustOverlay', '#customBgManager', '#customBgBackdrop']) {
    assert.ok(rule.includes('html:not(.fids-signed-in) body ' + sel + ',') || rule.includes('html:not(.fids-signed-in) body ' + sel + ' {'), sel + ' is gated');
  }
  // v24200 (visitors): of the bar, everything not marked mbar-visitor, at every level a visitor control sits
  for (const sel of ['.ctrl > :not(.mbar-visitor)', '.ctrl .mbar-panel > :not(.mbar-visitor)',
    '.ctrl .mbar-panel > .sm-tab-content > :not(.mbar-visitor)', '.ctrl .mbar-panel > .sm-tab-content > .sm-pills > :not(.mbar-visitor)']) {
    assert.ok(rule.includes('html:not(.fids-signed-in) body ' + sel), sel + ' is gated');
  }
  assert.match(rule, /display: none !important;\s*visibility: hidden !important;\s*pointer-events: none !important;/);
  assert.ok(!rule.includes('#loginModal'), 'the login dialog stays reachable');
  // the bar and its hot zone themselves: not drawn at 700 px and under, as before
  const narrow = /@media \(max-width: 700px\) \{\s*html:not\(\.fids-signed-in\) body \.ctrl,\s*html:not\(\.fids-signed-in\) body #mbarHotzone \{\s*display: none !important;\s*visibility: hidden !important;\s*pointer-events: none !important;\s*\}\s*\}/;
  assert.match(MENU_CSS, narrow);
  // (0,2,2) beats the bar's own body .ctrl.show (0,2,1), both !important
  assert.match(MENUBAR, /'body \.ctrl\.show\{display:flex !important;\}'/);
});

// ═══ logout ═════════════════════════════════════════════════════════════════

test('Logout empties the session from both stores and reloads this screen signed out', () => {
  const href = 'https://yqm.orionconnected.com/gids?gate=4&login';
  const p = page({
    local: { fids_token: ADMIN, fids_user: '{"role":"admin"}', fids_customize_YQM: '{"theme":"mist"}' },
    session: { fids_token: ADMIN, fids_user: '{"role":"admin"}', fids_mode: 'live' },
    href
  });
  const went = [];
  p.ctx.location = { href, search: '?gate=4&login', hash: '', reload: () => went.push('reload'), replace: (u) => went.push(u) };
  Object.defineProperty(p.ctx.location, 'href', { get: () => href, set: (v) => went.push('href=' + v) });
  p.ctx.closeOverlayMenu = () => {};
  p.run(lift(MENU, 'menuLogout', 'menu.js') + '\n' + (/function _menuReloadSignedOut\(/.test(MENU) ? lift(MENU, '_menuReloadSignedOut', 'menu.js') : ''));
  p.ctx.menuLogout();
  for (const k of ['fids_token', 'fids_user']) {
    assert.equal(p.ctx.localStorage.getItem(k), null, 'localStorage ' + k + ' must go: every reader looks there first');
    assert.equal(p.ctx.sessionStorage.getItem(k), null, 'sessionStorage ' + k + ' must go');
  }
  assert.equal(p.ctx.fidsSignedIn(), false, 'the next load is signed out');
  assert.equal(p.ctx.localStorage.getItem('fids_customize_YQM'), '{"theme":"mist"}', 'only the session is cleared');
  assert.deepEqual(went, ['https://yqm.orionconnected.com/gids?gate=4'], 'the same screen, without login in its address');
});

// ═══ the menu bar ═══════════════════════════════════════════════════════════

function menuBarPage(local, width) {
  const p = page({ local, width });
  menuBarMarkup(p.dom);
  p.run(MENUBAR);
  return p;
}

// v24200 (visitors): at 700 px and under, the width of a phone, nothing
// changed: a visitor gets no bar. Over it, see the visitor tests below.
test('signed out at 700 px and under, the menu bar never opens: no hover reveal, no dropdown', () => {
  const p = menuBarPage({}, 700);
  const body = p.dom.body;
  assert.equal(body.classList.contains('mbar-hidden'), true, 'folded from the start');
  const hz = p.dom.document.getElementById('mbarHotzone');
  if (hz) { hz.fire('mouseenter'); hz.fire('touchstart'); }
  p.dom.document.querySelector('.ctrl').fire('mouseenter');
  p.dom.document.querySelector('.ctrl').fire('click');
  assert.equal(body.classList.contains('mbar-hidden'), true, 'the top edge reveals nothing');
  const ops = titleOf(p.dom, 'Operations');
  assert.ok(ops, 'the bar is built (for staff, later)');
  ops.click();
  assert.equal(ops.parentNode.classList.contains('open'), false, 'Operations does not open');
  const disp = titleOf(p.dom, 'Display');
  disp.click();
  assert.equal(disp.parentNode.classList.contains('open'), false, 'nor Display: the visitor bar is for a wide screen');
  assert.equal(p.dom.document.querySelectorAll('.mbar-group.open').length, 0);
});

test('signed in, the same bar works, and folds the moment the session ends', () => {
  const p = menuBarPage({ fids_token: OPERATOR });
  const body = p.dom.body;
  assert.equal(body.classList.contains('mbar-hidden'), false, 'shown at load, folding after 8 s');
  const ops = titleOf(p.dom, 'Operations');
  ops.click();
  assert.equal(ops.parentNode.classList.contains('open'), true, 'Operations opens');
  assert.ok(p.dom.document.querySelectorAll('.mbar-link').some((b) => b.textContent === 'Sign out'), 'and there is a way out');
  p.ctx.localStorage.removeItem('fids_token');
  p.ctx._fidsSignedInSync();
  assert.equal(body.classList.contains('mbar-hidden'), true, 'folded');
  assert.equal(p.dom.document.querySelectorAll('.mbar-group.open').length, 0, 'every dropdown shut');
});

// v24260 — the titles of an Admin reach far enough right that a dropdown opened
// from the left edge of its title ran off a screen 1280 wide.
test('a dropdown that would pass the right edge of the screen moves left by what is missing', () => {
  const p = menuBarPage({ fids_token: OPERATOR });
  p.dom.document.documentElement.clientWidth = 1280;
  const open = (name, at, width) => {
    const title = titleOf(p.dom, name);
    const panel = title.parentNode.querySelector('.mbar-panel');
    panel.getBoundingClientRect = () => { const left = at + (parseFloat(panel.style.left) || 0); return { left, right: left + width }; };
    title.click();
    assert.equal(title.parentNode.classList.contains('open'), true, name + ' opens');
    return panel.style.left;
  };
  assert.equal(open('Options', 1063, 250), '-41px', '1313 becomes 1272, 8 px inside');
  assert.equal(open('Operations', 248, 250), '0px', 'one that fits stays under its title');
  assert.equal(open('Options', 900, 250), '0px', 'and the next opening measures from the title again');
  assert.equal(open('Operations', 40, 1300), '-32px', 'never past the left edge');
});

// ═══ Operations ═════════════════════════════════════════════════════════════

// v24230 — gate corrections and test flights are kept by the worker for the
// airport (PUT /api/airport-ops/{code}/fixes), never in this browser: the
// page here answers every request itself and records it.
const OPS_FNS = ['_normAirportCode', '_pageAirport', '_fidsOpsTake', '_fidsOpsOf', 'fidsOpsFixFor', '_fidsOpsRestore', 'fidsOpsApplyFix',
  'getOverrideForFlight', 'applyOverrideToFlight', '_fidsOpsMay', 'toggleOverridePanel', 'loadOverrideFields', '_fidsOpsNote',
  '_fidsOpsSend', 'saveOverride', 'clearOverride', 'showAllOverrides', '_fidsOpsAirportTz', '_fidsOpsHm', '_fidsOpsWall', 'openTestFlight'];
function opsPage(local, answer) {
  const p = page({ local });
  const d = p.dom;
  const panel = d.make('div', 'overridePanel', 'gate-override-panel');
  const modal = d.make('div', 'testFlightModal'); modal.style.display = 'none';
  for (const id of ['govGate', 'govAircraft', 'govReg', 'govEquipCode', 'govStatus', 'govRevisedTime', 'govMessage', 'govFlightTag', 'govStatusMsg', 'tfTime']) d.make('input', id, 'gov-input');
  const ap = d.make('input', 'apSel'); ap.value = 'YQM';
  const sent = [];
  Object.assign(p.ctx, {
    AP: { YQM: { tz: 'America/Moncton' } }, renderDedicatedScreen() {}, updateOverrideBtn() {}, dedicatedRenderKey: '', subScreenVal: '4',
    FIDS_API_BASE: 'https://worker.invalid', Intl, Promise, encodeURIComponent,
    fidsLocalDateKey: (ts, tz) => new Date(ts).toLocaleDateString('en-CA', { timeZone: tz || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }),
    _fidsAirportOpsSync() { return false; }, _fidsOpsRepaint() {},
    fetch: (url, how) => {
      sent.push({ url, method: how && how.method, body: how && how.body ? JSON.parse(how.body) : null, auth: how && how.headers && how.headers.Authorization });
      const r = answer ? answer(url, how) : { status: 200, json: { success: true, ops: { at: 1, fixes: {}, tests: [] } } };
      return Promise.resolve({ ok: r.status >= 200 && r.status < 300, status: r.status, json: () => Promise.resolve(r.json) });
    }
  });
  p.ctx._gateCurrentFlight = { flight: 'AC123' };
  p.run([line(CORE, /var FIDS_OPS_MATCH_MS = [^;]+;/, 'FIDS_OPS_MATCH_MS'), 'var _fidsOpsCache = Object.create(null);',
    line(CORE, /var _FIDS_OPS_FIELDS = \[[^\]]*\];/, '_FIDS_OPS_FIELDS'), line(CORE, /var FIDS_OPS_MESSAGES = \[[^\]]*\];/, 'FIDS_OPS_MESSAGES'),
    ...OPS_FNS.filter((n) => defines(CORE, n)).map((n) => lift(CORE, n, 'fids-core.js'))].join('\n'));
  return { p, panel, modal, sent };
}
const MONCTON_MANAGER = jwtWith({ role: 'operator', airports: ['YQM'] });
const HALIFAX_MANAGER = jwtWith({ role: 'operator', airports: ['YHZ'] });
const settle = () => new Promise((r) => setImmediate(r));

test('signed out, Operations does nothing: no override panel, no added flight, nothing sent', async () => {
  const { p, panel, modal, sent } = opsPage({});
  p.ctx.toggleOverridePanel();
  assert.equal(panel.classList.contains('open'), false, 'the override panel stays shut');
  p.ctx.openTestFlight();
  assert.equal(modal.style.display, 'none', 'the test-flight form stays shut');
  p.dom.document.getElementById('govStatus').value = 'cancelled';
  p.dom.document.getElementById('govMessage').value = 'flightFull';
  await p.ctx.saveOverride();
  assert.equal(sent.length, 0, 'a visitor sends nothing');
  assert.equal(p.ctx.localStorage.getItem('fids_gate_overrides'), null, 'and nothing is kept in this browser');
});

test('a correction is saved for the airport by its Manager, and lasts as long as its flight, not to midnight', async () => {
  // Saved at 23:30 for the 00:20 departure: it is still there at 00:20 and
  // through the morning, and the same number the next night is not touched.
  const at = (d, h, m) => Date.UTC(2026, 11, d, h + 4, m);   // Moncton, AST (UTC-4)
  const realNow = Date.now;
  try {
    Date.now = () => at(1, 23, 30);
    const { p, panel, sent } = opsPage({ fids_token: MONCTON_MANAGER });
    p.ctx._gateCurrentFlight = { flight: 'AC123', _sortTs: at(2, 0, 20) };
    p.ctx.toggleOverridePanel();
    assert.equal(panel.classList.contains('open'), true, 'a Manager of the airport opens the panel');
    p.dom.document.getElementById('govStatus').value = 'delayed';
    p.dom.document.getElementById('govMessage').value = 'flightFull';
    await p.ctx.saveOverride();
    assert.equal(sent.length, 1);
    assert.equal(sent[0].url, 'https://worker.invalid/api/airport-ops/YQM/fixes');
    assert.equal(sent[0].method, 'PUT');
    assert.match(sent[0].auth, /^Bearer /, 'signed with the session');
    assert.equal(sent[0].body.flight, 'AC123');
    assert.equal(sent[0].body.sched, at(2, 0, 20), 'the departure it is for, by its schedule');
    assert.equal(sent[0].body.status, 'delayed');
    assert.equal(sent[0].body.msg, 'flightFull', 'a ready-made message, by its id');
    assert.equal(p.ctx.localStorage.getItem('fids_gate_overrides'), null, 'nothing is kept in this browser');
    // what the worker keeps (handleAirportOps): its end is 3 hours past the flight
    const fx = { flight: 'AC123', day: '2026-12-02', sched: at(2, 0, 20), status: 'delayed', msg: 'flightFull', savedAt: at(1, 23, 30), expires: at(2, 3, 20) };
    p.ctx._fidsOpsTake('YQM', { at: at(1, 23, 30), fixes: { 'AC123_2026-12-02': fx }, tests: [] });
    const tonight = { flight: 'AC123', _sortTs: at(2, 0, 20) };
    const tomorrow = { flight: 'AC123', _sortTs: at(3, 0, 20) };
    for (const [h, m, d] of [[0, 10, 2], [0, 20, 2], [3, 0, 2]]) {
      Date.now = () => at(d, h, m);
      assert.equal((p.ctx.getOverrideForFlight('AC123', tonight) || {}).status, 'delayed', `it still applies at ${h}:${m} to the flight it was saved for`);
    }
    Date.now = () => at(2, 3, 0);
    assert.equal(p.ctx.getOverrideForFlight('AC123', tomorrow), null, 'never to the same number the next night');
    Date.now = () => at(2, 3, 21);
    assert.equal(p.ctx.getOverrideForFlight('AC123', tonight), null, 'gone once its flight has left the board');
  } finally { Date.now = realNow; }
});

test('a Manager of another airport opens nothing here and sends nothing', async () => {
  const { p, panel, modal, sent } = opsPage({ fids_token: HALIFAX_MANAGER });
  p.ctx.toggleOverridePanel();
  assert.equal(panel.classList.contains('open'), false);
  p.ctx.openTestFlight();
  assert.equal(modal.style.display, 'none');
  await p.ctx.saveOverride();
  assert.equal(sent.length, 0);
});

test('an override kept in this browser before v24230 applies nowhere, its typed message with it', () => {
  const legacy = JSON.stringify({ AC123: { status: 'cancelled', message: 'Go home', _signedIn: true, _expires: Date.now() + 3600000 } });
  for (const local of [{ fids_gate_overrides: legacy }, { fids_gate_overrides: legacy, fids_token: ADMIN }]) {
    const { p } = opsPage(local);
    assert.equal(p.ctx.getOverrideForFlight('AC123', { flight: 'AC123', _sortTs: Date.now() }), null, local.fids_token ? 'not for staff either' : 'signed out');
  }
});

// ═══ the admin tabs and the Customize sections ══════════════════════════════

test('the admin tabs follow the token role, not a role anyone can type', () => {
  // v24250 — the Users tab is a link to People on the settings page (smUsersMoved);
  // v24260 — so is Media (smMediaMoved), and smTabMedia is Stock pictures
  const ids = ['smTabAirport', 'smMediaMoved', 'smTabMedia', 'smUsersMoved', 'smSectionAdmin'];
  const run = (local, session) => {
    const p = page({ local, session });
    ids.forEach((id) => { const e = p.dom.make('button', id); e.style.display = ''; });
    p.ctx.smSwitchTab = () => {};
    p.run(lift(MENU, '_menuIsAdmin', 'menu.js') + '\n' + lift(MENU, '_menuSyncAdminTabs', 'menu.js'));
    p.ctx._menuSyncAdminTabs();
    return ids.map((id) => p.dom.document.getElementById(id).style.display);
  };
  const hidden = ids.map(() => 'none'), shown = ids.map(() => '');
  assert.deepEqual(run({}, { fids_user: JSON.stringify({ role: 'admin' }) }), hidden, 'sessionStorage fids_user.role is not a session');
  assert.deepEqual(run({ fids_token: EXPIRED_ADMIN }), hidden, 'an expired admin token is not one');
  assert.deepEqual(run({ fids_token: OPERATOR }), hidden, 'an operator is not an admin');
  assert.deepEqual(run({ fids_token: ADMIN }), shown, 'an admin sees them');
  // and it is checked for as long as the page is up, not for 8 s after load
  assert.match(MENU, /setInterval\(function \(\) \{ try \{ _menuSyncAdminTabs\(\); \} catch \(e\) \{\} \}, 2000\);/);
  assert.match(MENU, /addEventListener\('fids-signed-in-change', function \(\) \{ try \{ _menuSyncAdminTabs\(\); \}/);
  assert.doesNotMatch(MENU, /setTimeout\(function\(\) \{ clearInterval\(_adminTabSyncTimer\)/);
});

function customizePanel(p) {
  const panel = p.dom.make('div', 'smTab_customize');
  const secs = ['look-basic', null, 'look-adv', 'blocks', 'display-opts', 'admin', null];
  return secs.map((sec) => { const e = p.dom.make('div', '', 'sm-label', panel); if (sec) e.setAttribute('data-sec', sec); return e; });
}

test('Customize with no token is no editing at all, never the old admin lock', () => {
  const p = page({ local: { fids_editor_lock: 'admin' } });
  const els = customizePanel(p);
  p.run(ROLES);
  assert.equal(p.ctx.EditorRoles.current(), null, 'no token: no role (it said admin)');
  p.ctx.EditorRoles.apply();
  assert.deepEqual(els.map((e) => e.style.display), els.map(() => 'none'), 'every section hidden');
  // signed in, the role decides
  p.ctx.localStorage.setItem('fids_token', OPERATOR);
  p.ctx.EditorRoles.apply();
  assert.equal(p.ctx.EditorRoles.current(), 'operator');
  assert.deepEqual(els.map((e) => e.style.display), ['', '', '', '', '', 'none', 'none'], 'an operator: all but the admin section');
  p.ctx.localStorage.setItem('fids_token', ADMIN);
  p.ctx.EditorRoles.apply();
  assert.deepEqual(els.map((e) => e.style.display), els.map(() => ''), 'an admin: everything');
});

// ═══ what a signed-out save left behind ═════════════════════════════════════

test('on a signed-out screen the airport look is the look, and browser settings apply only when staff saved them', () => {
  const look = JSON.stringify({ theme: 'custom', customColors: { bg: '#ff00ff' }, logoPosition: 'right', savedAt: 5 });
  // the look
  let p = page({ local: { fids_customize_YQM: look } });
  p.run(MENU.slice(MENU.indexOf('window.FIDS_CUSTOMIZE = {'), MENU.indexOf('};', MENU.indexOf('window.FIDS_CUSTOMIZE = {')) + 2));
  assert.equal(p.ctx.FIDS_CUSTOMIZE.load('YQM'), null, 'signed out: the device copy does not layer over the airport');
  p.ctx.localStorage.setItem('fids_token', ADMIN);
  // v24260 — signed in, only the two picks of one screen (v24267: one saved
  // before, the menu sets neither any more): the theme and the colours are the
  // airport's (tests/old-customize-look-moves.test.js)
  assert.deepEqual(JSON.parse(JSON.stringify(p.ctx.FIDS_CUSTOMIZE.load('YQM'))), { logoPosition: 'right', savedAt: 5 }, 'signed in: the logo position does');
  // the gate blocks, saved before v24200 (no signature). v24234: and a ticker
  // text typed here is shown nowhere, signed for or not: the messages of the
  // scrolling bar are the airport's, picked on the settings page
  // (tests/airport-ticker-night.test.js)
  p = page({ local: { fids_ticker_custom: 'Free upgrades at the desk', fids_gids_blocks: JSON.stringify({ order: ['map', 'media', 'aircraft'], enabled: { aircraft: false, media: true, map: true } }) } });
  const drawn = [];
  const draw = function () { drawn.push('standard'); };
  p.ctx.updateTicker = draw;
  p.run(UIOPT); p.run(LAYOUT);
  assert.equal(p.ctx.updateTicker, draw, 'the ticker is not wrapped with typed words');
  assert.equal(p.ctx.UIOptions.ticker, undefined, 'there is no ticker text to get or set');
  assert.deepEqual(Array.from(p.ctx.GIDSBlocks.get().order), ['aircraft', 'media', 'map'], 'nor a gate layout');
  // staff save one: it is signed for, and stays on this screen once signed out
  p.ctx.localStorage.setItem('fids_token', OPERATOR);
  p.ctx.GIDSBlocks.set({ order: ['map', 'media', 'aircraft'], enabled: { aircraft: true, media: true, map: true } });
  p.ctx.localStorage.setItem('fids_signed_in_keys', JSON.stringify({ fids_ticker_custom: 1, fids_gids_blocks: 1 }));
  p.ctx.localStorage.removeItem('fids_token');
  p.ctx.UIOptions.applyTicker();
  assert.deepEqual(drawn, ['standard'], 'drawn again from the airport record, the typed words left where they were kept');
  assert.equal(p.ctx.localStorage.getItem('fids_ticker_custom'), 'Free upgrades at the desk', 'nothing a browser holds is removed');
  assert.deepEqual(Array.from(p.ctx.GIDSBlocks.get().order), ['map', 'media', 'aircraft'], 'a layout staff saved stays');
});

// ═══ review fixes (v24200) ══════════════════════════════════════════════════
// Each test below failed before these fixes, on the first commit of v24200,
// and passes now.

const HOST = fs.readFileSync(path.join(JS, 'host-airport.js'), 'utf8');
const AUTH = fs.readFileSync(path.join(JS, 'auth.js'), 'utf8');
const BOARD = (f) => fs.readFileSync(path.resolve(JS, '..', f), 'utf8');

// F1 — a session the worker no longer accepts can be replaced.
test('login in the address opens the dialog on a signed-in screen too, and leaves the address once signed in', () => {
  const boot = /\nif \(_fidsLoginAsked\(\)[^\n]*\n/.exec(CORE);
  assert.ok(boot, 'the boot line that answers login in the address');
  const run = (href, local) => {
    const u = new URL(href);
    const p = page({ local, href });
    p.ctx.location = { href, search: u.search, hash: u.hash };
    const replaced = [];
    p.ctx.history = { state: null, replaceState: (s, t, url) => { replaced.push(url); } };
    const modal = p.dom.make('div', 'loginModal'); modal.style.display = 'none';
    p.run(['_fidsLoginAsked', 'showLoginModal', '_fidsLoginWordsDrop'].filter((n) => defines(CORE, n)).map((n) => lift(CORE, n, 'fids-core.js')).join('\n') + boot[0]);
    return { p, modal, replaced };
  };
  const r = run('https://yqm.orionconnected.com/gids?gate=4&login', { fids_token: ADMIN });
  assert.equal(r.modal.style.display, 'flex', 'the dialog opens although a token is held: the worker may refuse it');
  assert.equal(run('https://yqm.orionconnected.com/gids?gate=4', { fids_token: ADMIN }).modal.style.display, 'none', 'no word, no dialog');
  // the session restore must not shut it again when the address asked for it
  assert.match(CORE, /if \(lm && !_fidsLoginAsked\(\)\) lm\.style\.display = 'none';/);
  // once signed in from the dialog, the word leaves the address
  r.p.ctx._fidsLoginWordsDrop();
  assert.deepEqual(r.replaced, ['https://yqm.orionconnected.com/gids?gate=4']);
  const at = CORE.indexOf("/auth/login'");
  assert.match(CORE.slice(at, at + 3000), /_fidsLoginWordsDrop\(\);/, 'attemptLogin calls it after a sign-in');
});

test('a 401 saying the token itself is no good ends the session; any other 401 leaves it alone', async () => {
  const run = async (body) => {
    const tok = jwt('admin', 3600, -60);
    const p = page({ local: { fids_token: tok, fids_user: '{}' }, session: { fids_token: tok, fids_user: '{}' } });
    let shown = 0; const flashes = [];
    p.ctx.showLoginModal = () => { shown++; };
    p.ctx._acFlash = (m) => flashes.push(m);
    p.ctx.fetch = async () => ({ status: 401, ok: false, clone() { return { json: async () => body }; }, json: async () => body });
    p.run(lift(MENU, '_acGetToken', 'menu.js') + '\n' + lift(MENU, '_acFetch', 'menu.js'));
    await p.ctx._acFetch('https://worker.test/api/airport-config/YQM', { method: 'PUT' });
    return { p, shown, flashes };
  };
  let r = await run({ error: 'Invalid or expired token' });
  assert.equal(r.p.ctx.localStorage.getItem('fids_token'), null, 'the worker refused the token: it is ended');
  assert.equal(r.p.ctx.sessionStorage.getItem('fids_token'), null);
  assert.equal(r.p.ctx.fidsSignedIn(), false, 'the menu goes with it');
  assert.equal(r.shown, 1, 'and the login dialog opens, to sign in again');
  assert.ok(!r.flashes.some((m) => /still active/.test(m)), 'never "your login is still active"');
  r = await run({ error: 'Authentication required' });
  assert.equal(r.p.ctx.fidsSignedIn(), true, 'another 401 is about this request, not the session (v23170)');
  assert.equal(r.shown, 0);
});

// F2 — the Day and night schedule. v24234: it is the airport record (dayNight,
// chosen on the settings page) on every screen, signed in or out; a schedule
// a browser holds (the Customize copy, fids_daynight_IATA) switches nothing.
test('the Day and night schedule is the airport record on every screen, and no browser copy switches one', () => {
  const dn = { enabled: true, day: 'mist', night: 'tus-teal-deep', dayStart: '07:00', nightStart: '19:00' };
  const held = { enabled: true, day: 'tus-teal', night: 'tus-teal', dayStart: '00:00', nightStart: '00:01' };
  for (const tok of [OPERATOR, ADMIN, null]) {
    const local = { fids_customize_YQM: JSON.stringify({ dayNight: held }), fids_daynight_YQM: JSON.stringify(held), fids_signed_in_keys: JSON.stringify({ fids_daynight_YQM: 1 }) };
    if (tok) local.fids_token = tok;
    const p = page({ local });
    assert.equal(p.ctx.fidsDayNight('YQM'), null, String(tok) + ': a schedule a browser holds is followed nowhere');
    p.ctx._airportConfigCache = { YQM: { dayNight: dn } };
    assert.deepEqual(JSON.parse(JSON.stringify(p.ctx.fidsDayNight('YQM'))), dn, String(tok) + ': the airport record is');
    // the board turns it into a look at the time of the airport (America/Moncton)
    p.ctx.AP = { YQM: { tz: 'America/Moncton' } };
    p.run(['_fidsDayNightPeriod', '_fidsDayNightTheme'].map((n) => lift(CORE, n, 'fids-core.js')).join('\n'));
    const RealDate = p.ctx.Date;
    for (const [iso, look] of [['2026-12-17T03:00:00Z', 'tus-teal-deep'], ['2026-12-17T15:00:00Z', 'mist']]) {
      const at = Date.parse(iso);
      p.ctx.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(at); } static now() { return at; } };
      assert.equal(p.ctx._fidsDayNightTheme(p.ctx.fidsDayNight('YQM'), 'YQM'), look, iso);
      p.ctx.Date = RealDate;
    }
  }
  // the board and the boundary watchdog read it there
  assert.match(CORE, /var _dnT = _fidsDayNightTheme\(fidsDayNight\(iata\), iata\);/);
  assert.match(CORE, /var dn = fidsDayNight\(iata\);/);
  // Customize no longer reads, keeps or sends a schedule: it shows the airport one
  assert.equal(defines(MENU, '_cuSaveDayNight'), false);
  assert.doesNotMatch(MENU, /localStorage\.setItem\(['"]fids_daynight_/);
  const html = fs.readFileSync(path.resolve(JS, '..', 'menu.html'), 'utf8');
  assert.doesNotMatch(html, /id="cuDnEnabled"|id="cuDnDay"|id="cuDnNight"|cuDayNightChanged/);
  assert.match(html, /<div id="cuDnSummary"/);
  assert.match(html, /href="https:\/\/settings\.orionconnected\.com\/#look" target="_blank" rel="noopener noreferrer"/);
});

// F3 and F6 — Sign out ends the session in every tab; a dead copy hides nothing.
test('Sign out in one tab ends the session another tab holds, and auth.js never copies it back', () => {
  const shared = store({});
  const T1 = jwt('admin', 3600, -600);
  const T0 = jwt('operator', 3600, -1200);   // an older sign-in, kept by tab B alone
  shared.setItem('fids_token', T1);
  const A = page({ localStore: shared, session: { fids_token: T1, fids_user: '{}' } });
  const B = page({ localStore: shared, session: { fids_token: T0, fids_user: '{}' } });
  assert.equal(B.ctx.fidsSignedIn(), true);
  A.ctx.fidsSignOut();
  B.ctx._fidsSignedInSync();   // the storage event in tab B
  assert.equal(B.ctx.fidsSignedIn(), false, 'tab B is signed out too');
  assert.equal(B.ctx.sessionStorage.getItem('fids_token'), null, 'and drops its own copy');
  // a tab that held its copy on the picker (auth.js) does not sign everyone in again
  const C = page({ localStore: shared, session: { fids_token: T0, fids_user: '{"role":"operator"}' } });
  C.run(AUTH + '\n;globalThis.__Auth = Auth;');
  assert.equal(C.ctx.__Auth.init(() => {}), false, 'auth.js refuses the ended session');
  assert.equal(shared.getItem('fids_token'), null, 'and does not promote it to the durable copy');
  assert.equal(A.ctx.fidsSignedIn(), false, 'so tab A stays signed out');
  // a sign-in made after the Sign out is not touched
  const T2 = jwt('admin', 3600, 5);
  shared.setItem('fids_token', T2);
  shared.setItem('fids_user', '{"role":"admin"}');
  assert.equal(A.ctx.fidsSignedIn(), true);
  assert.equal(B.ctx.fidsSignedIn(), true);
  // and the picker Sign out (auth.js) ends it for the boards as well
  C.ctx.__Auth.init(() => {});
  C.ctx.__Auth.logout();
  A.ctx.sessionStorage.setItem('fids_token', T2);
  assert.equal(A.ctx.fidsSignedIn(), false, 'Auth.logout records the Sign out too');
});

test('a dead durable copy does not hide a good per-tab one, and dead copies are dropped quietly', () => {
  const fresh = jwt('operator', 3600, -10);
  const p = page({ local: { fids_token: EXPIRED_ADMIN, fids_user: '{}' }, session: { fids_token: fresh, fids_user: '{}' } });
  assert.equal(p.ctx.fidsSignedIn(), true, 'a sign-in whose durable write failed (a full storage) still shows the menu');
  assert.equal(p.ctx.fidsSignedInRole(), 'operator');
  p.ctx._fidsSignedInSync();
  assert.equal(p.ctx.localStorage.getItem('fids_token'), null, 'the expired copy is dropped');
  assert.equal(p.ctx.localStorage.getItem('fids_user'), null);
  assert.equal(p.ctx.sessionStorage.getItem('fids_token'), fresh, 'the good one is kept');
  const q = page({ local: { fids_token: EXPIRED_ADMIN }, session: { fids_token: 'not-a-jwt' } });
  q.ctx._fidsSignedInSync();
  assert.equal(q.ctx.localStorage.getItem('fids_token'), null);
  assert.equal(q.ctx.sessionStorage.getItem('fids_token'), null, 'an unreadable copy can never be a session either');
  // the board login removes the old durable copy before it writes the new one
  const at = CORE.indexOf("/auth/login'");
  assert.match(CORE.slice(at, at + 3000), /localStorage\.removeItem\('fids_token'\);\s*localStorage\.removeItem\('fids_user'\);\s*localStorage\.setItem\('fids_token', data\.token\);/);
});

test('checks that looked only for a token ask for a session: the error line, the start mode, the address move', () => {
  // the cold-start error line for passengers
  assert.match(CORE, /_pOp = fidsSignedIn\(\) \|\| \/\[\?&\]debug=\/\.test\(location\.search\);/);
  // the start mode of the three boards: an expired token no longer outranks the demo this tab chose
  for (const f of ['fids.html', 'gids.html', 'bids.html']) {
    const html = BOARD(f);
    const a = html.indexOf('var _signedIn = false;');
    const b = html.indexOf('\n', html.indexOf('var startMode =', a));
    assert.ok(a > 0 && b > a, f);
    const mode = new Function('_urlMode', '_urlView', 'localStorage', 'sessionStorage', 'fidsSignedIn', html.slice(a, b) + '; return startMode;')(
      null, '', { getItem: (k) => (k === 'fids_token' ? EXPIRED_ADMIN : null) }, { getItem: (k) => (k === 'fids_mode' ? 'demo' : null) }, () => false);
    assert.equal(mode, 'demo', f + ': a dead token is not a session');
  }
  // host-airport.js runs in the head, before fids-core.js: an expired token does not hold the page off its address
  const win = (tok) => ({ atob: (x) => Buffer.from(x, 'base64').toString('binary'), localStorage: { getItem: (k) => (k === 'fids_token' ? tok : null) }, sessionStorage: { getItem: () => null } });
  const adminNow = (tok) => new Function('window', ['liveToken', 'adminNow'].filter((n) => defines(HOST, n)).map((n) => lift(HOST, n, 'host-airport.js')).join('\n') + '\nreturn adminNow();')(win(tok));
  assert.equal(adminNow(EXPIRED_ADMIN), false, 'expired: no admin');
  assert.equal(adminNow(ADMIN), true);
  assert.equal(adminNow('t'), true, 'unreadable still counts, as before (tests/strict-addresses)');
});

// F4 — signing out of a #login screen
test('Sign out on a screen opened with #login or #live reloads it once, without the word', () => {
  for (const hash of ['#login', '#live']) {
    const href = 'https://yqm.orionconnected.com/gids?gate=4' + hash;
    const p = page({ local: { fids_token: ADMIN }, href });
    const went = [];
    p.ctx.location = { href, search: '?gate=4', hash, reload: () => went.push('reload'), replace: (u) => went.push(u) };
    Object.defineProperty(p.ctx.location, 'href', { get: () => href });
    p.ctx.closeOverlayMenu = () => {};
    p.run(lift(MENU, 'menuLogout', 'menu.js') + '\n' + lift(MENU, '_menuReloadSignedOut', 'menu.js'));
    p.ctx.menuLogout();
    assert.deepEqual(went, ['https://yqm.orionconnected.com/gids?gate=4'],
      hash + ': one navigation; a reload after it went back to ' + hash + ' and cancelled it');
  }
});

// F7 — a viewer is read-only
test('a viewer account changes nothing visitors see: no Operations, no override, no ticker, nothing signed for', async () => {
  const VIEWER = jwt('viewer', 3600);
  const { p, panel, sent } = opsPage({ fids_token: VIEWER });
  assert.equal(p.ctx.fidsSignedIn(), true, 'signed in');
  p.ctx.toggleOverridePanel();
  assert.equal(panel.classList.contains('open'), false, 'the override panel stays shut for a viewer');
  p.dom.document.getElementById('govStatus').value = 'cancelled';
  await p.ctx.saveOverride();
  assert.equal(sent.length, 0, 'no correction is sent');
  assert.equal(p.ctx.localStorage.getItem('fids_gate_overrides'), null, 'no override is saved');
  assert.equal(p.ctx.fidsDeviceMark('fids_ticker_custom'), false, 'nothing is signed for by a viewer');
  p.ctx.updateTicker = function () {};
  p.run(UIOPT); p.run(LAYOUT);
  assert.equal(p.ctx.UIOptions.ticker, undefined, 'no ticker text either (v24234: for anyone; the airport picks its messages)');
  assert.equal(p.ctx.localStorage.getItem('fids_ticker_custom'), null);
  // the menu bar hides Operations from a viewer, and shows it to an operator
  const bar = (tok) => { const q = menuBarPage({ fids_token: tok }); return titleOf(q.dom, 'Operations').parentNode.style.display; };
  assert.equal(bar(VIEWER), 'none');
  assert.equal(bar(OPERATOR), '');
  // the ticker section of Customize is an editor section (v24234: it shows the
  // messages of the airport and links the settings page; nothing to type)
  const menuHtml = fs.readFileSync(path.resolve(JS, '..', 'menu.html'), 'utf8');
  assert.match(menuHtml, /<div class="sm-label" data-sec="display-opts">Ticker Messages/);
  assert.doesNotMatch(menuHtml, /id="cuTickerText"|cuSaveTicker|cuResetTicker|<textarea[^>]*cuTicker/);
});

// v24227 — a Manager saves their own airports, and no other. (v24267 — the one
// look the menu still sent, the logo position, is gone with its buttons; what
// it sends now is a colour set, tests/old-customize-look-moves.test.js, and the
// worker decides each save itself.)
test('a Manager of Moncton may change Moncton, and not Halifax; a Manager with no airport and a viewer change nothing; an Admin every airport', () => {
  const p = page({ local: { fids_token: jwtWith({ role: 'operator', airports: ['YQM'] }) } });
  p.run(['_menuIsAdmin', '_menuMayPublish'].map((n) => lift(MENU, n, 'menu.js')).join('\n'));
  for (const [code, may] of [['YQM', true], ['YHZ', false]]) {
    assert.equal(p.ctx.fidsCanChangeAirport(code), may, code);
    assert.equal(p.ctx._menuMayPublish(code), may, code + ': the menu asks the same');
  }
  const none = page({ local: { fids_token: jwtWith({ role: 'operator', airports: [] }) } });
  assert.equal(none.ctx.fidsCanChangeAirport('YQM'), false);
  const viewer = page({ local: { fids_token: jwtWith({ role: 'viewer', airports: ['YQM'] }) } });
  assert.equal(viewer.ctx.fidsCanChangeAirport('YQM'), false, 'a viewer, whatever the token lists');
  const admin = page({ local: { fids_token: jwtWith({ role: 'admin' }) } });
  assert.equal(admin.ctx.fidsCanChangeAirport('YHZ'), true);
});

test('once a minute, a signed-in screen asks the worker who it is: a 401 signs it out, a new role or airports show', async () => {
  const MANAGER = jwtWith({ role: 'operator', airports: ['YQM'] });
  const make = (answer) => {
    const p = page({ local: { fids_token: MANAGER } });
    const asked = [];
    p.ctx.FIDS_API_BASE = 'https://worker.test';
    p.ctx.Promise = Promise;
    p.ctx.fetch = (u, o) => { asked.push({ u, auth: o.headers.Authorization }); return answer === 'offline' ? Promise.reject(new TypeError('Failed to fetch')) : Promise.resolve({ status: answer.status, ok: answer.status === 200, json: () => Promise.resolve(answer.body) }); };
    p.ctx._fidsSignedInSync();
    return { p, asked };
  };
  const settle = () => new Promise((r) => setImmediate(r));
  // removed, or a lower role: the worker answers 401
  let { p, asked } = make({ status: 401, body: { error: 'Invalid or expired token' } });
  assert.equal(p.ctx._fidsAccountCheck(), true);
  await settle(); await settle();
  assert.equal(asked.length, 1);
  assert.equal(asked[0].u, 'https://worker.test/api/me');
  assert.equal(asked[0].auth, 'Bearer ' + MANAGER);
  assert.equal(p.ctx.fidsSignedIn(), false, 'signed out');
  assert.equal(p.ctx.localStorage.getItem('fids_token'), null);
  assert.equal(p.dom.html.classList.contains('fids-signed-in'), false, 'the menu goes; the board stays');
  assert.equal(p.ctx._fidsAccountCheck(), false, 'signed out: nothing is asked');
  // other airports, a higher role: kept for this token, announced, no sign-out
  ({ p, asked } = make({ status: 200, body: { role: 'operator', airports: ['YHZ'] } }));
  const seen = [];
  p.ctx.addEventListener('fids-signed-in-change', (e) => seen.push(e.detail.role));
  p.ctx._fidsAccountCheck();
  await settle(); await settle();
  assert.equal(p.ctx.fidsSignedIn(), true);
  assert.equal(p.ctx.fidsCanChangeAirport('YQM'), false);
  assert.equal(p.ctx.fidsCanChangeAirport('YHZ'), true);
  assert.deepEqual(seen, ['operator'], 'announced');
  assert.equal(p.ctx._fidsAccountCheck(), false, 'not again inside the minute');
  // no answer: nothing changes
  ({ p, asked } = make('offline'));
  p.ctx._fidsAccountCheck();
  await settle(); await settle();
  assert.equal(p.ctx.fidsSignedIn(), true, 'offline is not signed out');
  assert.equal(p.ctx.fidsSignedInRole(), 'operator');
  // a token the worker did not issue at a time (no iat) is not asked about
  const q = page({ local: { fids_token: OPERATOR } });
  q.ctx.FIDS_API_BASE = 'https://worker.test'; q.ctx.fetch = () => assert.fail('asked');
  assert.equal(q.ctx._fidsAccountCheck(), false);
  // once a minute, only while the page is in view (_ocEvery skips a hidden page)
  assert.match(CORE, /var FIDS_ACCOUNT_CHECK_MS = 60000;/);
  assert.match(CORE, /_ocEvery\(_fidsAccountCheck, FIDS_ACCOUNT_CHECK_MS\)/);
});

test('a check of the account that never answers is given up after 15 s, and the next minute asks again', async () => {
  const MANAGER = jwtWith({ role: 'operator', airports: ['YQM'] });
  const p = page({ local: { fids_token: MANAGER } });
  p.ctx.FIDS_API_BASE = 'https://worker.test';
  p.ctx.Promise = Promise;
  p.ctx.AbortController = AbortController;
  const asked = [];
  // an answer that never comes, unless the request is called off
  p.ctx.fetch = (u, o) => { asked.push(o); return new Promise((res, rej) => { if (o.signal) o.signal.addEventListener('abort', () => rej(new Error('aborted'))); }); };
  p.ctx._fidsSignedInSync();
  assert.equal(p.ctx._fidsAccountCheck(), true);
  assert.ok(asked[0].signal, 'the request can be called off');
  assert.equal(p.ctx._fidsAccountBusy, true);
  const wait = p.timers.find((t) => t.ms === 15000);
  assert.ok(wait, 'given up after 15 s');
  wait.fn();
  await new Promise((r) => setImmediate(r));
  assert.equal(p.ctx._fidsAccountBusy, false, 'not stuck');
  assert.equal(p.ctx.fidsSignedIn(), true, 'no answer is not a sign-out');
  p.ctx._fidsAccountAt = 0;
  assert.equal(p.ctx._fidsAccountCheck(), true, 'asked again');
});

test('a new role or new airports while signed in leave a folded menu bar folded', () => {
  const MANAGER = jwtWith({ role: 'operator', airports: ['YQM'] });
  const p = menuBarPage({ fids_token: MANAGER });
  const body = p.dom.body;
  p.ctx._fidsSignedInSync();   // as the board does at load
  assert.equal(body.classList.contains('mbar-hidden'), false, 'shown at sign-in, as before');
  body.classList.add('mbar-hidden');
  p.ctx._fidsAccount = { token: MANAGER, role: 'operator', airports: ['YHZ'] };
  const seen = [];
  p.ctx.addEventListener('fids-signed-in-change', (e) => seen.push(e.detail.wasSignedIn));
  p.ctx._fidsSignedInSync();
  assert.deepEqual(seen, [true], 'announced, as a change while signed in');
  assert.equal(body.classList.contains('mbar-hidden'), true, 'the bar stays folded');
});

// F8 — a Designer template replaced the whole board. v24238: the Template
// Designer is retired, and no board reads a template kept in a browser any
// more, signed for or not (tests/retire-template-designer.test.js).
test('a Designer template kept in a browser replaces no board, signed for or not', () => {
  for (const f of ['fids.html', 'gids.html', 'bids.html', 'traffic.html']) {
    assert.doesNotMatch(BOARD(f), /template-renderer|screen-capture|designer\.js/, f);
  }
  for (const f of fs.readdirSync(JS).filter((n) => n.endsWith('.js'))) {
    assert.doesNotMatch(fs.readFileSync(path.join(JS, f), 'utf8'), /['"]fids_template_assigned|['"]fids_templates['"]/, f);
  }
});

// F9 — no address bar
test('typing login on a board opens the dialog, for a kiosk without an address bar', () => {
  const p = page({ local: {} });
  const modal = p.dom.make('div', 'loginModal'); modal.style.display = 'none';
  assert.ok(defines(CORE, '_fidsLoginKey'), 'fids-core.js listens for it');
  p.run('var _fidsLoginTyped = "", _fidsLoginTypedAt = 0;\n' + lift(CORE, 'showLoginModal', 'fids-core.js') + '\n' + lift(CORE, '_fidsLoginKey', 'fids-core.js'));
  const type = (word, target, mods) => [...word].forEach((key) => p.ctx._fidsLoginKey(Object.assign({ key, target: target || p.dom.body }, mods || {})));
  type('logi');
  assert.equal(modal.style.display, 'none', 'nothing shows before the last letter');
  type('n');
  assert.equal(modal.style.display, 'flex', 'login: the dialog opens');
  modal.style.display = 'none';
  type('login', p.dom.make('input', 'apSearch'));
  assert.equal(modal.style.display, 'none', 'not while typing in a field');
  type('login', null, { ctrlKey: true });
  assert.equal(modal.style.display, 'none', 'not with a modifier held');
  assert.match(CORE, /document\.addEventListener\('keydown', _fidsLoginKey\)/);
});

// F10 — what visitors see. v24260: a look kept in one browser shows on no screen
// any more, so the note names only the settings not signed for, and there is
// nothing to publish from here.
test('Customize says what visitors do not get of the settings kept in this browser', () => {
  const look = { theme: 'custom', customColors: { bg: '#102030' }, font: 'ac-nord-display-bold', logoPosition: 'right', savedAt: 5 };
  const p = page({ local: { fids_token: ADMIN, fids_customize_YQM: JSON.stringify(look), fids_ticker_custom: 'Old text', fids_gids_blocks: '{}' } });
  p.ctx.getAirportConfig = () => ({ theme: 'mist', updatedAt: 9 });
  ['cuVisitorNote', 'cuVisitorNoteText'].forEach((id) => p.dom.make('div', id));
  p.ctx._acCurrentCode = () => 'YQM';
  p.run(['_acGetToken', '_cuDeviceKeys', '_cuVisitorDiff', '_cuPaintVisitorNote'].map((n) => lift(MENU, n, 'menu.js')).join('\n'));
  const note = p.dom.document.getElementById('cuVisitorNote');
  // the ticker was signed for; the gate blocks were not
  p.ctx.localStorage.setItem('fids_signed_in_keys', JSON.stringify({ fids_ticker_custom: 1 }));
  assert.deepEqual(JSON.parse(JSON.stringify(p.ctx._cuVisitorDiff('YQM'))), { keys: ['gate blocks'] }, 'kept here, not signed for; the older look is no difference');
  p.ctx._cuPaintVisitorNote();
  assert.equal(note.style.display, '', 'the note shows');
  assert.match(p.dom.document.getElementById('cuVisitorNoteText').textContent, /gate blocks\.$/);
  p.ctx.localStorage.setItem('fids_signed_in_keys', JSON.stringify({ fids_gids_blocks: 1 }));
  p.ctx._cuPaintVisitorNote();
  assert.equal(note.style.display, 'none', 'nothing to say: no note');
  for (const src of [MENU, fs.readFileSync(path.resolve(JS, '..', 'menu.html'), 'utf8')]) assert.doesNotMatch(src, /cuPublishLook/, 'no Publish this look');
});

// ═══ visitors: the screen, the gate, search and filters (v24200) ════════════
// A visitor (nobody signed in) may move around the boards and look, and
// nothing else: on a screen over 700 px wide the top edge brings a menu bar
// with the screen type and the gate or belt (Display), the search box, Find a
// Flight (Search) and the Show only filters with Clear Filters (Board). Each is
// checked here the way a browser meets it: the real markup of the boards and
// of menu.html, the real menubar.js, and menu.css read for the rules that take
// an element out. A control is drawn when no such rule matches it or one of
// its ancestors.

const PUB = path.resolve(JS, '..');
const MENU_HTML = fs.readFileSync(path.join(PUB, 'menu.html'), 'utf8');
const BS_SRC = fs.readFileSync(path.join(JS, 'board-strings.js'), 'utf8');

// Markup, parsed into the stand-in DOM: tags, ids, classes, attributes, inline
// styles and text. Script, style and textarea content is skipped, a void tag
// holds nothing, and a close tag shuts what it closes.
const VOID_TAGS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
function parseHtmlInto(dom, parent, html) {
  const lower = html.toLowerCase();
  const stack = [parent];
  const re = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>|([^<]+)/g;
  let m;
  while ((m = re.exec(html))) {
    if (m[0].startsWith('<!--')) continue;
    const top = stack[stack.length - 1];
    if (m[5] != null) {
      const t = m[5].replace(/\s+/g, ' ').trim();
      if (t) top.textContent = top.textContent ? top.textContent + ' ' + t : t;
      continue;
    }
    const tag = m[2].toLowerCase();
    if (m[1]) {
      for (let k = stack.length - 1; k > 0; k--) if (stack[k].tagName === tag.toUpperCase()) { stack.length = k; break; }
      continue;
    }
    const el = dom.document.createElement(tag);
    for (const a of m[3].matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
      const k = a[1].toLowerCase(), v = a[2] != null ? a[2] : a[3];
      el.setAttribute(k, v);
      if (k === 'class') el.className = v;
      else if (k === 'value') el.value = v;
      else if (k === 'style') {
        v.split(';').forEach((decl) => {
          const i = decl.indexOf(':');
          if (i > 0) el.style[decl.slice(0, i).trim().replace(/-([a-z])/g, (x, c) => c.toUpperCase())] = decl.slice(i + 1).trim();
        });
      }
    }
    top.appendChild(el);
    if (tag === 'script' || tag === 'style' || tag === 'textarea') {
      const end = lower.indexOf('</' + tag, re.lastIndex);
      re.lastIndex = end < 0 ? html.length : end;
      stack.push(el);
      continue;
    }
    if (!VOID_TAGS.has(tag) && !m[4]) stack.push(el);
  }
}

// A board as a visitor or staff meet it: the body of fids.html, gids.html or
// bids.html with menu.html first in it (as menu.js puts it), html.fids-signed-in
// as fids-core.js sets it at load, the bar menubar.js builds, and the sections
// it moves into the bar (its poll, run once).
function boardPage(o) {
  const opts = o || {};
  const p = page({ local: opts.local || {}, width: opts.width });
  const html = BOARD(opts.file || 'fids.html');
  const b = /\n<body\b([^>]*)>/.exec(html);
  assert.ok(b, 'the page has a body');
  for (const a of b[1].matchAll(/([\w:-]+)\s*=\s*"([^"]*)"/g)) p.dom.body.setAttribute(a[1], a[2]);
  const end = html.lastIndexOf('</body>');
  parseHtmlInto(p.dom, p.dom.body, html.slice(b.index + b[0].length, end > 0 ? end : html.length));
  const box = p.dom.document.createElement('div');
  p.dom.body.insertBefore(box, p.dom.body.firstChild);
  parseHtmlInto(p.dom, box, MENU_HTML);
  // the dialogs the menu makes when it opens them: stand-ins where the markup has none
  ['fmpModal', 'mediaAdjustOverlay', 'customBgManager', 'customBgBackdrop']
    .forEach((id) => { if (!p.dom.document.getElementById(id)) p.dom.make('div', id); });
  p.ctx._fidsSignedInSync();
  p.run(MENUBAR);
  p.intervals.slice().forEach((t) => t.fn());
  return p;
}

// menu.css, read for the rules that take an element out (display: none
// !important) at a screen width: the signed-in gate and the visitor rules, in
// the selector forms they use (tags, #ids, .classes, :not() of one id or
// class, descendant and child). Any other form fails here, never silently.
function hidingSelectors(css, width) {
  const out = [];
  const src = css.replace(/\/\*[\s\S]*?\*\//g, '');
  let i = 0;
  while (i < src.length) {
    const open = src.indexOf('{', i);
    if (open < 0) break;
    const prelude = src.slice(i, open).trim();
    if (prelude[0] === '@') {
      let depth = 1, j = open + 1;
      for (; j < src.length && depth; j++) { if (src[j] === '{') depth++; else if (src[j] === '}') depth--; }
      const max = /max-width:\s*(\d+)px/.exec(prelude), min = /min-width:\s*(\d+)px/.exec(prelude);
      if (/^@media\b/.test(prelude) && (!max || width <= +max[1]) && (!min || width >= +min[1])) out.push(...hidingSelectors(src.slice(open + 1, j - 1), width));
      i = j;
      continue;
    }
    const close = src.indexOf('}', open);
    if (/display:\s*none\s*!important/.test(src.slice(open + 1, close))) out.push(...prelude.split(',').map((s) => s.trim()));
    i = close + 1;
  }
  return out.filter((s) => s.startsWith('html:not(.fids-signed-in)') || s.includes('mbar-visitor'));
}
function compileSelector(sel) {
  const steps = [];
  let comb = ' ';
  for (const t of sel.replace(/\s*>\s*/g, ' > ').trim().split(/\s+/)) {
    if (t === '>') { comb = '>'; continue; }
    const parts = [];
    const rest = t.replace(/^[a-zA-Z][\w-]*|#[\w-]+|\.[\w-]+|:not\([.#][\w-]+\)/g, (x) => { parts.push(x); return ''; });
    assert.equal(rest, '', 'menu.css: a selector form this reader does not know, in ' + sel);
    steps.push({ comb, parts });
    comb = ' ';
  }
  return steps;
}
function partMatches(el, x) {
  if (x[0] === '#') return el.id === x.slice(1);
  if (x[0] === '.') return el.classList.contains(x.slice(1));
  if (x.startsWith(':not(')) return !partMatches(el, x.slice(5, -1));
  return el.tagName === x.toUpperCase();
}
function selectorMatches(el, steps, k) {
  if (k === undefined) k = steps.length - 1;
  if (!el || !el.classList || !steps[k].parts.every((x) => partMatches(el, x))) return false;
  if (k === 0) return true;
  if (steps[k].comb === '>') return selectorMatches(el.parentNode, steps, k - 1);
  for (let a = el.parentNode; a; a = a.parentNode) if (selectorMatches(a, steps, k - 1)) return true;
  return false;
}
// el => true when menu.css does not draw it (it, or an ancestor, is taken out)
function cssHides(width) {
  const sels = hidingSelectors(MENU_CSS, width).map(compileSelector);
  assert.ok(sels.length > 10, 'menu.css has its signed-in rules');
  return (el) => { for (let n = el; n; n = n.parentNode) if (sels.some((s) => selectorMatches(n, s))) return true; return false; };
}

// The four things of a visitor, and what the bar holds for staff only.
function barControls(p) {
  const d = p.dom.document;
  const id = (x) => { const e = d.getElementById(x); assert.ok(e, '#' + x + ' is on the page'); return e; };
  const title = (t) => { const e = titleOf(p.dom, t); assert.ok(e, 'the ' + t + ' dropdown is built'); return e; };
  const named = (sel, text) => { const e = d.querySelectorAll(sel).find((x) => x.textContent === text); assert.ok(e, sel + ' ' + text); return e; };
  const calling = (fn) => { for (const n of p.dom.html.walk()) if (n.getAttribute('onclick') === fn) return n; return assert.fail(fn + ' is on the page'); };
  const display = title('Display').parentNode;
  const options = title('Options').parentNode;
  // (a RegExp for words with markup in them: this page keeps the text of each element alone)
  const inside = (root, sel, text) => { const e = root.querySelectorAll(sel).find((x) => (text instanceof RegExp ? text.test(x.textContent) : x.textContent === text)); assert.ok(e, sel + ' ' + text); return e; };
  return {
    visitor: {
      'the bar': d.querySelector('.ctrl'), 'its hot zone': id('mbarHotzone'),
      'Display': title('Display'), 'the Screen type label': named('.mbar-sec', 'Screen type'), 'the screen type': id('screenTypeSel'),
      'the gate or belt': id('subScreenSel'),
      'the search box': d.querySelector('.search-wrap'), 'its field': id('searchInput'), 'its clear button': id('searchClear'),
      'Search': title('Search'), 'the Find a Flight label': named('.sm-label', 'Find a flight'), 'Find a Flight': id('menuFlightSearch'),
      'its results': id('menuFlightResult'), 'its empty note': id('menuFlightEmpty'),
      'Board': title('Board'), 'the Show Only label': named('.sm-label', 'Show only'), 'the terminal filter': id('menuFilterTerminal'),
      'the airline filter': id('menuFilterAirline'), 'the traffic filter': id('menuFilterRegion'), 'Clear Filters': calling('menuClearScreenFilters()')
    },
    staff: {
      'Operations': title('Operations'), 'Options': title('Options'), 'Customize': title('Customize'), 'Airport': title('Airport'),
      // v24250 — Users is a link to People on the settings page, not a dropdown
      'the Media link': id('mbarMediaMoved'), 'Stock pictures': title('Stock pictures'), 'the Users link': id('mbarUsersMoved'),
      'the Airport button': id('btnAirport'), 'the airport panel': id('apPanel'), 'its airport search': id('apSelInput'),
      // v24250 — the Background squares, the Font list of Display and the Quick
      // theme of Options are gone: one staff line each says where they are
      // (v24260: the font and the theme on the settings page)
      'the line in Display': inside(display, '.mbar-moved', /^Font: the /),
      // v24277 — how often a video plays at the gates of this airport
      'the Videos at the gates label': inside(display, '.mbar-sec', 'Videos at the gates'), 'the videos choice': id('mbarVideos'),
      'what became of it': id('mbarVideosSaid'), 'the link to the videos': inside(display, '.mbar-videos-more', 'Choose the videos'),
      'the line in Options': inside(options, '.mbar-moved', /^Theme: the /), 'the Customize link of Options': inside(options, '#mbarCustomize', 'Customize'),
      'Add flight': id('testFlightBtn'), 'Override': id('overrideBtn'),
      'Refresh live data': named('.mbar-link', 'Refresh live data'), 'Sign out': named('.mbar-link', 'Sign out'),
      // v24250 — the display-type pills and the second gate list of Board are
      // gone (Display in the bar has them, for everyone): a staff line says so
      'the airport search of Board': id('menuApInput'), 'the line in Board': inside(id('smTab_display'), 'div', /^Screen type, gate or carousel, and Air traffic:/),
      'Languages': id('smLangPills'),
      'View Mode': id('menuMode_dep'), 'Orientation': id('menuRot_0'), 'Copy Screen URL': id('menuCopyUrlBtn'),
      'the Customize theme line': inside(id('smTab_customize'), 'div', /^The theme, your own colours and the colour sets:/), 'the Customize row size line': inside(id('smTab_customize'), 'div', /^The departures and arrivals boards: the/),
      'the time of the last update': id('lastUp'), 'the feed': id('apiLabel'), 'the mode badge': id('modeBadge'), 'the live pill': d.querySelector('.live-pill'),
      // v24226 — the links to the settings page: the bar, and the head of the console
      'the Settings page link': id('mbarSettingsPage'), 'the Settings page link of the console': id('smSettingsPage'),
      'the console': id('overlayMenu'), 'the override panel': id('overridePanel'), 'the added-flight dialog': id('testFlightModal'),
      'the media framing': id('mediaAdjustOverlay'), 'the custom backgrounds': id('customBgManager')
    }
  };
}
const openTitles = (p) => p.dom.document.querySelectorAll('.mbar-group.open').map((g) => String(g.querySelector('.mbar-title').innerHTML).split('<')[0]);

test('signed out, menu.css draws the bar, its hot zone and the four visitor things, and nothing of the staff menu', () => {
  for (const file of ['fids.html', 'gids.html', 'bids.html']) {
    const p = boardPage({ file });
    assert.equal(p.dom.html.classList.contains('fids-signed-in'), false);
    const hides = cssHides(1200);
    const c = barControls(p);
    for (const [what, el] of Object.entries(c.visitor)) assert.equal(hides(el), false, file + ': ' + what + ' is drawn for a visitor');
    for (const [what, el] of Object.entries(c.staff)) assert.equal(hides(el), true, file + ': ' + what + ' is not drawn for a visitor');
  }
});

test('signed in, the visitor rules take nothing out: the staff bar is as it was', () => {
  const p = boardPage({ local: { fids_token: ADMIN } });
  assert.equal(p.dom.html.classList.contains('fids-signed-in'), true);
  const hides = cssHides(1200);
  const c = barControls(p);
  for (const [what, el] of Object.entries(Object.assign({}, c.visitor, c.staff))) assert.equal(hides(el), false, what + ' is drawn for staff');
  for (const t of ['Display', 'Board', 'Search', 'Customize', 'Operations', 'Options']) {
    titleOf(p.dom, t).click();
    assert.deepEqual(openTitles(p), [t], t + ' opens for staff');
  }
});

test('signed out at 700 px and under, no bar and no hot zone are drawn, as before', () => {
  const p = boardPage({ width: 700 });
  const d = p.dom.document;
  const hides = cssHides(700);
  // v24200 (review) — the visitor sections are built at any width, and none of the bar is drawn here
  const board = titleOf(p.dom, 'Board'), search = titleOf(p.dom, 'Search');
  assert.ok(board && search, 'Board and Search are built at 700 px too');
  for (const el of [d.querySelector('.ctrl'), d.getElementById('mbarHotzone'), d.getElementById('screenTypeSel'), d.getElementById('subScreenSel'),
    d.querySelector('.search-wrap'), board, search, d.getElementById('menuFlightSearch'), d.getElementById('menuFilterTerminal')]) {
    assert.equal(hides(el), true, (el.id || el.className) + ' is not drawn');
  }
  assert.equal(titleOf(p.dom, 'Customize'), undefined, 'a staff section is built on a wide screen only, as before');
  assert.equal(cssHides(701)(d.querySelector('.ctrl')), false, 'over 700 px the bar is drawn');
});

// v24200 (review) — a window opened narrow and made wider has the whole visitor
// bar: its sections were built at load. Staff get theirs when it becomes wide.
test('a window opened at 700 px or under and made wider has the whole visitor bar; staff sections come with the width', () => {
  const p = boardPage({ width: 600 });
  const d = p.dom.document;
  assert.ok(titleOf(p.dom, 'Board') && titleOf(p.dom, 'Search'), 'the visitor sections are built at load');
  assert.equal(titleOf(p.dom, 'Customize'), undefined, 'the staff sections wait');
  assert.ok(d.getElementById('smTab_customize').parentNode, 'Customize stays where it is');
  p.ctx.innerWidth = 1200;
  p.ctx.dispatchEvent({ type: 'resize' });
  const hides = cssHides(1200);
  const c = barControls(p);
  for (const [what, el] of Object.entries(c.visitor)) assert.equal(hides(el), false, what + ' is drawn for a visitor once the window is wide');
  for (const [what, el] of Object.entries(c.staff)) assert.equal(hides(el), true, what + ' is still not drawn for a visitor');
  d.getElementById('mbarHotzone').fire('mouseenter');
  assert.equal(p.dom.body.classList.contains('mbar-hidden'), false, 'the top edge brings the bar');
  for (const t of ['Display', 'Search', 'Board']) {
    titleOf(p.dom, t).click();
    assert.deepEqual(openTitles(p), [t], t + ' opens for a visitor');
  }
  // staff in a window made wide: their sections join the bar then, once
  const q = boardPage({ width: 600, local: { fids_token: ADMIN } });
  assert.equal(titleOf(q.dom, 'Customize'), undefined);
  q.ctx.innerWidth = 1200;
  q.ctx.dispatchEvent({ type: 'resize' });
  q.ctx.dispatchEvent({ type: 'resize' });
  const titles = q.dom.document.querySelectorAll('.mbar-title').map((b) => String(b.innerHTML).split('<')[0]);
  for (const t of ['Board', 'Search', 'Customize', 'Airport', 'Stock pictures']) assert.equal(titles.filter((x) => x === t).length, 1, t + ' is in the bar once');
  // v24250 — Users is a link to People on the settings page now, in the bar once, and no dropdown
  assert.equal(titles.filter((x) => x === 'Users').length, 0, 'no Users dropdown');
  assert.equal(q.dom.document.querySelectorAll('#mbarUsersMoved').length, 1, 'the Users link is in the bar once');
  titleOf(q.dom, 'Customize').click();
  assert.deepEqual(openTitles(q), ['Customize']);
});

// v24250 — Quick theme and Custom colours left Options. On a screen of 700 px
// or less a staff section is not built in the bar, so the plain Customize
// link of Options is the way to the console there; where Customize is in the
// bar, the link steps aside.
test('on a narrow screen staff reach the console from Options, Customize; on a wide one the link steps aside', () => {
  const q = boardPage({ width: 600, local: { fids_token: ADMIN } });
  const link = q.dom.document.getElementById('mbarCustomize');
  assert.ok(link, 'the link is in Options');
  assert.equal(titleOf(q.dom, 'Customize'), undefined, 'no Customize dropdown at 600 px');
  assert.notEqual(link.style.display, 'none', 'so the link is shown');
  const seen = [];
  q.ctx.openOverlayMenu = () => seen.push('open');
  q.ctx.smSwitchTab = (t) => seen.push(t);
  link.click();
  assert.deepEqual(seen, ['open', 'customize'], 'it opens the console on Customize');
  q.ctx.innerWidth = 1200;
  q.ctx.dispatchEvent({ type: 'resize' });
  assert.ok(titleOf(q.dom, 'Customize'), 'wide: Customize is in the bar');
  assert.equal(link.style.display, 'none', 'and the link steps aside');
});

test('signed out on a wide screen, the top edge brings the visitor bar: Display, Search and Board open, no staff dropdown does', () => {
  const p = boardPage({});
  const d = p.dom.document, body = p.dom.body;
  assert.equal(body.classList.contains('mbar-hidden'), true, 'folded at load: a public screen never shows it by itself');
  d.getElementById('mbarHotzone').fire('mouseenter');
  assert.equal(body.classList.contains('mbar-hidden'), false, 'the top edge brings it');
  body.classList.add('mbar-hidden');
  d.getElementById('mbarHotzone').fire('touchstart');
  assert.equal(body.classList.contains('mbar-hidden'), false, 'and so does a touch at the top');
  for (const t of ['Display', 'Search', 'Board']) {
    titleOf(p.dom, t).click();
    assert.deepEqual(openTitles(p), [t], t + ' opens for a visitor');
  }
  d.querySelector('.ctrl').fire('mouseleave');
  assert.deepEqual(openTitles(p), ['Board'], 'and stays open when the pointer leaves the bar');
  // v24250 — Users is a link now, not a dropdown (barControls: never drawn for a visitor)
  for (const t of ['Operations', 'Options', 'Customize', 'Airport', 'Stock pictures']) {
    titleOf(p.dom, t).click();
    assert.deepEqual(openTitles(p), [], t + ' never opens for a visitor');
  }
  // it folds as the staff bar does: 8 s on, never while a dropdown is open
  const hideTimer = () => p.timers.filter((t) => t.ms === 8000).pop();
  titleOf(p.dom, 'Search').click();
  hideTimer().fn();
  assert.equal(body.classList.contains('mbar-hidden'), false, 'not while Search is open');
  titleOf(p.dom, 'Search').click();
  assert.deepEqual(openTitles(p), [], 'a second click shuts it');
  hideTimer().fn();
  assert.equal(body.classList.contains('mbar-hidden'), true, 'then it folds');
});

// The Studio card stood under everything else in Customize: the bottom of the
// dropdown cut it, and a person who looked for the Studio did not find it.
test('Customize begins with the Display Studio card, for Managers and Admins only, and the rest of the panel is seen by whom it was', () => {
  const seen = (token) => {
    const p = boardPage({ local: token ? { fids_token: token } : {} });
    p.run(ROLES);
    p.ctx.EditorRoles.apply();
    const panel = p.dom.document.getElementById('smTab_customize');
    const out = cssHides(1200);
    const shown = panel.children.filter((e) => e.getAttribute('data-er-hidden') !== '1' && !out(e));
    return { first: panel.children[0], has: (id) => shown.some((e) => e.id === id), labels: shown.filter((e) => e.classList.contains('sm-label')).map((e) => e.textContent.split(/ \(/)[0].trim()) };
  };
  const nobody = seen(''), viewer = seen(jwt('viewer', 3600)), manager = seen(OPERATOR), admin = seen(ADMIN);
  for (const who of [nobody, viewer, manager, admin]) assert.equal(who.first.id, 'cuStudioLink', 'the card is first in the panel');
  assert.equal(nobody.has('cuStudioLink'), false, 'a visitor');
  assert.equal(viewer.has('cuStudioLink'), false, 'a viewer');
  assert.equal(manager.has('cuStudioLink'), true, 'a Manager');
  assert.equal(admin.has('cuStudioLink'), true, 'an Admin');
  // what stands under it has kept its own rule
  assert.deepEqual(nobody.labels, []);
  assert.deepEqual(viewer.labels, ['Theme and colours']);
  assert.deepEqual(manager.labels.slice(0, 3), ['Theme and colours', 'Font', 'Row size']);
  assert.ok(admin.labels.length >= manager.labels.length);
  // one line that says what it does
  const line = /class="studio-menu-card-sub">([^<]*)</.exec(MENU_HTML)[1];
  assert.equal(line, 'Change a screen, then put it on a TV.');
  // on a light board the menu bar turns every word navy: not on the blue of the card
  assert.match(MENUBAR, /body\.fids-light-board \.mbar-panel \.sm-tab-content \*\{color:#16283C !important;\}/);
  assert.match(MENU_CSS, /body\.fids-light-board \.mbar-panel #cuStudioLink \* \{ color: #ffffff !important; \}/);
});

test('when the session ends every dropdown shuts and the bar folds, and no staff dropdown outlives it', () => {
  const p = boardPage({ local: { fids_token: ADMIN } });
  const d = p.dom.document, body = p.dom.body;
  titleOf(p.dom, 'Customize').click();
  d.getElementById('apPanel').classList.remove('hidden');
  assert.deepEqual(openTitles(p), ['Customize']);
  p.ctx.localStorage.removeItem('fids_token');
  p.ctx._fidsSignedInSync();   // the two-second check, or a Sign out in another tab
  assert.deepEqual(openTitles(p), [], 'Customize shut');
  assert.equal(body.classList.contains('mbar-hidden'), true, 'the bar folded');
  assert.equal(d.getElementById('apPanel').classList.contains('hidden'), true, 'the airport panel shut');
  d.getElementById('mbarHotzone').fire('mouseenter');
  assert.equal(body.classList.contains('mbar-hidden'), false, 'the top edge brings the visitor bar');
  titleOf(p.dom, 'Customize').click();
  assert.deepEqual(openTitles(p), [], 'Customize does not open again');
  // a session that ends between two checks: the next move at the top shuts a staff dropdown
  const q = boardPage({ local: { fids_token: ADMIN } });
  titleOf(q.dom, 'Operations').click();
  assert.deepEqual(openTitles(q), ['Operations']);
  q.ctx.localStorage.removeItem('fids_token');
  q.dom.document.getElementById('mbarHotzone').fire('mouseenter');
  assert.deepEqual(openTitles(q), [], 'Operations shut');
});

test('what a visitor does changes this screen and its address only: no request to the worker, nothing kept but the last screen type', () => {
  for (const file of ['fids.html', 'gids.html', 'bids.html']) {
    // menu.js loads after fids-core.js and takes its words from it. Find a
    // Flight is the one of menu.js (the flights already loaded): the older one
    // of fids-core.js, which asked the worker, is gone (v24200 review)
    const html = BOARD(file);
    assert.ok(html.indexOf('src="js/menu.js') > html.indexOf('src="js/fids-core.js') && html.indexOf('src="js/fids-core.js') > 0, file + ': menu.js after fids-core.js');
    assert.equal(defines(CORE, 'menuSearchFlight'), false, 'fids-core.js has no Find a Flight of its own');
    const p = boardPage({ file });
    const S = p.ctx, d = p.dom.document;
    assert.equal(S.fidsSignedIn(), false, 'nobody signed in');
    const fetched = [], written = [], addresses = [], went = [];
    S.fetch = (u) => { fetched.push(String(u)); return Promise.resolve({ ok: true, status: 200, json: async () => ({}) }); };
    const ls = S.localStorage, set = ls.setItem, rm = ls.removeItem;
    ls.setItem = (k, v) => { written.push(k); set(k, v); };
    ls.removeItem = (k) => { written.push(k); rm(k); };
    ls.clear = () => { written.push('(all)'); };
    S.history = { state: null, replaceState: (s, t, u) => addresses.push(String(u)) };
    const loc = { search: '', pathname: '/' + file, hash: '' };
    Object.defineProperty(loc, 'href', { get: () => 'https://yqm.orionconnected.com/' + file, set: (v) => went.push(String(v)) });
    S.location = loc;
    S.self = S; S.top = S;
    // the real store, so the words a visitor reads are the ones the board shows;
    // the languages of the board stay as this test sets them
    p.run(BS_SRC);
    Object.assign(S.BoardStrings, { resolveLangs: () => ({ source: 'default', langs: ['en'] }), langsChanged() {} });
    p.run([
      "var screenType = 'main', subScreenVal = '', searchQuery = '', filterAirline = '', filterTerminal = '', filterStatus = '', filterTimeFrom = '', filterTimeTo = '', filterRegion = '';",
      "var currentPage = 0, mobileCurrentPage = 0, _renderBlocked = false, _renderBlockTimer = null, _gateAdTimer = null, viewMode = 'rotate', langs = ['en', 'fr'], LIVE_MODE = true, _searchDebounceTimer = null, renders = 0;",
      "var data = { dep: [{ flight: 'AC123', airline: 'AC', dest: 'Toronto', _locIata: 'YYZ', gate: '4', terminal: '1' }, { flight: 'PD456', airline: 'PD', dest: 'Ottawa', _locIata: 'YOW', gate: '', terminal: '1' }],",
      "  arr: [{ flight: 'WS789', airline: 'WS', origin: 'Calgary', _locIata: 'YYC', _belt: '2', terminal: '1' }] };",
      "var AIRLINE_NAME = { AC: 'Air Canada', PD: 'Porter', WS: 'WestJet' };",
      // the board around them, which draws: out of this test
      'function render() { renders++; } function updateFilterCount() {} function updateSubScreens() {}',
      'function stopGateAds() {} function startGateAds() {} function _applyScreenChrome() {} function scheduleGateControlsAutoHide() {}',
      ...['changeScreenType', 'changeSubScreen', 'onSearch', 'clearSearch', '_fidsOwnsScreenState', '_fidsSyncUrl', '_fidsSafeSub', '_restoreApLangs',
        'fidsBarLang', 'fidsBarSubName', 'fidsBarFilterWord', 'fidsBarResult', 'fidsBarNoMatch', 'fidsBarNotYet']
        .map((n) => lift(CORE, n, 'fids-core.js')),
      // the escape of the board (its quote regexes are past what lift() reads)
      CORE.slice(CORE.indexOf('function fidsEscHtml(v) {'), CORE.indexOf('\nif (typeof window !== \'undefined\') window.fidsEscHtml')),
      ...['menuSetScreenFilter', 'menuClearScreenFilters', '_menuScreenUrl', '_menuSyncUrl', '_syncMenu', '_menuSyncDisplay', '_menuFillScreenFilters', '_menuOption',
        '_menuFilterWord', '_menuEsc', '_menuBarLangOn',
        'menuSearchFlight', '_searchFlightNow', 'menuSearchPickFirst', 'menuSearchPick', '_navigateToFlight', '_menuBoardUrl', '_flightToast', 'closeOverlayMenu']
        .map((n) => lift(MENU, n, 'menu.js'))
    ].join('\n'));
    // 1 and 2: the screen type, the gate or belt
    S.changeScreenType('gate');
    S.changeSubScreen('4');
    assert.deepEqual([S.screenType, S.subScreenVal], ['gate', '4'], file + ': a gate screen, gate 4');
    S.changeScreenType('baggage');
    S.changeSubScreen('2');
    assert.deepEqual([S.screenType, S.subScreenVal], ['baggage', '2'], file + ': the baggage hall, belt 2');
    S.changeScreenType('main');
    // 3: the search box, and Find a Flight (the flights already loaded, then the gate or belt page)
    S.onSearch('AC');
    assert.equal(S.searchQuery, 'ac');
    S.clearSearch();
    assert.equal(S.searchQuery, '');
    d.getElementById('menuFlightSearch').value = 'AC';
    S.menuSearchFlight();
    p.timers.filter((t) => t.ms === 150).pop().fn();
    const found = d.getElementById('menuFlightResult').innerHTML;
    assert.match(found, /AC123/, file + ': Find a Flight lists AC123');
    // in the store words of the board (English leads here), what the feed says escaped
    assert.match(found, />DEP<\/span>/, file + ': its direction');
    assert.match(found, />Gate 4<\/span>/, file + ': its gate');
    assert.equal(d.getElementById('menuFlightResult').getAttribute('lang'), 'en');
    d.getElementById('menuFlightSearch').value = '<img src=x>';
    S.menuSearchFlight();
    p.timers.filter((t) => t.ms === 150).pop().fn();
    assert.equal(d.getElementById('menuFlightResult').innerHTML.indexOf('<img'), -1, file + ': what the visitor typed is never markup');
    assert.match(d.getElementById('menuFlightResult').innerHTML, /No results for \u201c&lt;img src=x&gt;\u201d/, file + ': and nothing found says so');
    d.getElementById('menuFlightSearch').value = 'AC';
    S.menuSearchFlight();
    p.timers.filter((t) => t.ms === 150).pop().fn();
    S.menuSearchPickFirst();
    S._navigateToFlight(S.data.arr[0], 'arr');
    S._navigateToFlight(S.data.dep[1], 'dep');   // no gate yet: it says so and stays
    assert.deepEqual(went, ['gids.html?ap=YQM&gate=4', 'bids.html?ap=YQM&belt=2'], file + ': to the gate, to the belt');
    assert.equal(d.getElementById('_flightToast').textContent, 'Flight PD456 to Ottawa-YOW has no gate yet.', file + ': the note, from the store');
    // 4: the Show only filters, and Clear Filters: this view, this address
    S.menuSetScreenFilter('terminal', '1');
    S.menuSetScreenFilter('airline', 'ac');
    S.menuSetScreenFilter('region', 'dom');
    assert.deepEqual([S.filterTerminal, S.filterAirline, S.filterRegion], ['1', 'AC', 'dom']);
    assert.match(addresses[addresses.length - 1], /\?ap=YQM&terminal=1&airline=AC&region=dom$/, file + ': the address carries them');
    S.menuClearScreenFilters();
    assert.deepEqual([S.filterTerminal, S.filterAirline, S.filterRegion], ['', '', '']);
    assert.ok(S.renders > 0, 'the board redrew');
    // nothing went to the worker, and nothing was kept but the last screen type
    assert.deepEqual(fetched.filter((u) => /\/(api|auth)\//.test(u)), [], file + ': no request to /api/ or /auth/');
    assert.deepEqual(fetched, [], file + ': no request at all');
    assert.ok(written.every((k) => k === 'fids_screen_state'), file + ': only fids_screen_state is written: ' + written.join(', '));
    // the departures board remembers its screen type, as before; gids and bids own theirs from the address
    assert.equal(written.length > 0, file === 'fids.html', file + ': fids_screen_state written by the departures board only');
  }
});

test('Esc shuts every open dropdown and panel of the bar in one press and stays on the board; with nothing open a visitor stays too', () => {
  assert.match(CORE, /\ndocument\.addEventListener\('keydown', _fidsEscape\);/, 'fids-core.js listens with _fidsEscape');
  const p = boardPage({});
  const d = p.dom.document;
  const picker = [];
  p.ctx.returnToLobby = () => picker.push('picker.html');
  p.run(lift(CORE, '_fidsEscape', 'fids-core.js') + '\n' + lift(MENU, 'closeOverlayMenu', 'menu.js'));
  // a click anywhere on a board shuts the airport search lists (fids-core.js): the state of a board in use
  for (const x of ['apDropdownCtrl', 'apDropdownMenu']) d.getElementById(x).style.display = 'none';
  const esc = () => p.ctx._fidsEscape({ key: 'Escape', target: d.body });
  // a visitor with Find a Flight open
  d.getElementById('mbarHotzone').fire('mouseenter');
  titleOf(p.dom, 'Search').click();
  assert.deepEqual(openTitles(p), ['Search']);
  esc();
  assert.deepEqual(openTitles(p), [], 'one press shuts it');
  assert.deepEqual(picker, [], 'and the board stays');
  // a dropdown, the airport panel, a search list and the console: one press for all
  titleOf(p.dom, 'Board').click();
  d.getElementById('apPanel').classList.remove('hidden');
  d.getElementById('apDropdownMenu').style.display = 'block';
  d.getElementById('overlayMenu').classList.add('open');
  esc();
  assert.deepEqual(openTitles(p), []);
  assert.equal(d.getElementById('apPanel').classList.contains('hidden'), true, 'the airport panel shut');
  assert.equal(d.getElementById('apDropdownMenu').style.display, 'none', 'the search list shut');
  assert.equal(d.getElementById('overlayMenu').classList.contains('open'), false, 'the console shut');
  assert.deepEqual(picker, [], 'all in one press, still on the board');
  // nothing open: a visitor is never taken off the board (v24200 review)
  esc();
  esc();
  assert.deepEqual(picker, [], 'nothing open, a visitor stays on the board');
  p.ctx._fidsEscape({ key: 'Enter', target: d.body });
  assert.deepEqual(picker, [], 'another key does nothing');
});

// v24200 (review) — Esc never takes a visitor off the board; staff keep the old
// way, and the first press after load is not spent on a list nobody sees.
function escPage(local) {
  const p = boardPage({ local: local || {} });
  const picker = [], cleared = [];
  p.ctx.returnToLobby = () => picker.push('picker.html');
  p.ctx.clearSearch = () => { cleared.push('searchInput'); p.dom.document.getElementById('searchInput').value = ''; };
  p.run(lift(CORE, '_fidsEscape', 'fids-core.js') + '\n' + lift(MENU, 'closeOverlayMenu', 'menu.js'));
  const esc = (target) => p.ctx._fidsEscape({ key: 'Escape', target: target || p.dom.document.body });
  return { p, d: p.dom.document, picker, cleared, esc };
}

test('Esc with nothing open: staff go to the picker on the first press after load, a visitor stays', () => {
  // the board as it loads: no click yet, so the airport search list of the
  // Board section has no inline display (the stylesheet keeps it out of sight)
  const staff = escPage({ fids_token: ADMIN });
  assert.equal(staff.d.getElementById('apDropdownMenu').style.display || '', '', 'the list has no inline display at load');
  assert.equal(staff.d.getElementById('apDropdownMenu').offsetHeight, 0, 'and nobody sees it');
  staff.esc();
  assert.deepEqual(staff.picker, ['picker.html'], 'staff: the first press goes to the picker, as before');
  // a list somebody sees is closed first, then the next press goes
  const again = escPage({ fids_token: ADMIN });
  titleOf(again.p.dom, 'Board').click();
  again.d.getElementById('apDropdownMenu').style.display = 'block';
  again.esc();
  assert.equal(again.d.getElementById('apDropdownMenu').style.display, 'none');
  assert.deepEqual(again.picker, [], 'what was open is closed, nothing more');
  again.esc();
  assert.deepEqual(again.picker, ['picker.html']);
  // a visitor: never off the board, however many presses
  const v = escPage();
  v.esc(); v.esc(); v.esc();
  assert.deepEqual(v.picker, [], 'a visitor stays on the board');
});

test('Esc in the search box or in Find a Flight empties that field and leaves it, and does nothing else', () => {
  for (const local of [{}, { fids_token: ADMIN }]) {
    const who = local.fids_token ? 'staff' : 'a visitor';
    const e = escPage(local);
    e.d.getElementById('mbarHotzone').fire('mouseenter');
    // the search box of the bar
    const box = e.d.getElementById('searchInput');
    box.value = 'AC1';
    titleOf(e.p.dom, 'Board').click();
    e.esc(box);
    assert.deepEqual(e.cleared, ['searchInput'], who + ': the search is cleared');
    assert.equal(box.value, '');
    assert.equal(box.blurred, true, who + ': and the field left');
    assert.deepEqual(openTitles(e.p), ['Board'], who + ': an open dropdown stays open');
    // Find a Flight
    const find = e.d.getElementById('menuFlightSearch');
    find.value = 'AC1';
    titleOf(e.p.dom, 'Search').click();
    e.esc(find);
    assert.equal(find.value, '', who + ': Find a Flight is emptied');
    assert.equal(find.blurred, true);
    assert.deepEqual(openTitles(e.p), ['Search'], who + ': Search stays open');
    // empty fields, nothing else open: still only the field
    titleOf(e.p.dom, 'Search').click();
    assert.deepEqual(openTitles(e.p), []);
    e.esc(box);
    e.esc(find);
    assert.deepEqual(e.picker, [], who + ': never to the picker from a field');
  }
});

// ═══ the settings page, one click away (v24226) ═════════════════════════════
// While settings move to the settings page, staff reach it from the menu in
// one click: first in the bar (a wide screen) and in the head of the console
// (the menu of a narrow screen), in a new tab. A visitor gets neither.
test('staff find the Settings page first in the bar and in the head of the console, in a new tab; a visitor never sees it', () => {
  const PAGE = 'https://settings.orionconnected.com/';
  const p = boardPage({ local: { fids_token: ADMIN } });
  const d = p.dom.document;
  const bar = d.getElementById('mbarSettingsPage');
  assert.ok(bar, 'the bar has it');
  assert.equal(d.querySelector('.ctrl').firstChild, bar, 'first in the bar, before Display');
  assert.equal(bar.tagName, 'A', 'a plain link');
  assert.equal(bar.href, PAGE);
  assert.equal(bar.target, '_blank', 'in a new tab');
  assert.equal(bar.rel, 'noopener noreferrer');
  assert.equal(bar.classList.contains('mbar-visitor'), false, 'a staff part of the bar');
  assert.match(String(bar.textContent), /^Settings page/);
  const head = d.getElementById('smSettingsPage');
  assert.ok(head, 'the console has it');
  assert.ok(head.parentNode.classList.contains('sm-header-right'), 'in the head of the console');
  assert.equal(head.tagName, 'A');
  assert.equal(head.getAttribute('href'), PAGE);
  assert.equal(head.getAttribute('target'), '_blank');
  assert.equal(head.getAttribute('rel'), 'noopener noreferrer');
  assert.equal(cssHides(1200)(bar), false, 'drawn for staff');
  // signed out: menu.css draws neither, at any width, and the rule menubar.js adds says the same on its own
  const v = boardPage({});
  for (const w of [1200, 700]) {
    const hides = cssHides(w);
    for (const id of ['mbarSettingsPage', 'smSettingsPage']) assert.equal(hides(v.dom.document.getElementById(id)), true, w + ' px: ' + id + ' is not drawn for a visitor');
  }
  assert.match(MENUBAR, /'html:not\(\.fids-signed-in\) \.ctrl \.mbar-settings-page\{display:none !important;\}'/);
  // a click closes an open dropdown and leaves the board where it is (the browser opens the tab)
  titleOf(p.dom, 'Customize').click();
  assert.deepEqual(openTitles(p), ['Customize']);
  bar.click();
  assert.deepEqual(openTitles(p), [], 'the open dropdown closes');
});

// ── v24277: Videos at the gates, in Display ─────────────────────────────────
const SETTINGS_SRC = fs.readFileSync(path.resolve(JS, '..', '..', 'settings-site', 'public', 'settings.js'), 'utf8');
// a board with the real choice and the real save; only the request is a stand-in
function videosPage(o) {
  const p = boardPage({ local: o.token ? { fids_token: o.token } : {}, file: o.file });
  const sent = [];
  p.ap = { value: o.ap || 'YQM' };
  const by = p.dom.document.getElementById;
  p.dom.document.getElementById = (id) => (id === 'apSel' ? p.ap : by(id));
  p.ctx._airportConfigCache = o.cache || { YQM: { videoEvery: '30' }, YHZ: null };
  p.ctx.refreshAirportConfig = async (code) => { p.ctx._airportConfigCache[code] = { videoEvery: JSON.parse(sent[sent.length - 1].body).videoEvery }; };
  p.ctx.fetch = async (url, q) => {
    sent.push({ url, method: q.method, auth: q.headers.Authorization, body: q.body });
    const a = o.answer ? o.answer(JSON.parse(q.body)) : { status: 200, json: { success: true, config: JSON.parse(q.body) } };
    if (a === 'offline') throw new TypeError('Failed to fetch');
    return { ok: a.status < 400, status: a.status, json: async () => a.json, clone() { return this; } };
  };
  p.run([/\nvar _AC_WORKER_URL = [^;]+;/.exec(MENU)[0], 'var langs = [];', ...['_acGetToken', '_acFetch', '_menuIsAdmin', '_menuMayPublish', '_acCurrentCode', 'menuVideoEvery', 'menuSaveVideoEvery'].map((n) => lift(MENU, n, 'menu.js'))].join('\n'));
  const d = p.dom.document, sel = d.getElementById('mbarVideos');
  return Object.assign(p, { sent, sel, said: () => d.getElementById('mbarVideosSaid').textContent,
    shown: () => [d.querySelectorAll('.mbar-sec').find((x) => x.textContent === 'Videos at the gates'), sel, d.querySelector('.mbar-videos-more')].map((x) => x.style.display !== 'none'),
    open: () => { p.ctx._syncMenu = () => {}; titleOf(p.dom, 'Display').click(); },
    async pick(v) { sel.value = v; sel.fire('change'); for (let i = 0; i < 20; i++) await Promise.resolve(); await new Promise((r) => setImmediate(r)); } });
}

test('Videos at the gates in Display: the words and the values of the settings page, the value of this airport, saved with one request', async () => {
  for (const file of ['fids.html', 'gids.html', 'bids.html']) {
    const p = videosPage({ token: ADMIN, file });
    p.open();
    assert.deepEqual(p.shown(), [true, true, true], file);
    const list = /\n  var VIDEO_EVERY = \[\n([\s\S]*?)\n  \];/.exec(SETTINGS_SRC)[1];
    const offered = [...list.matchAll(/\{ value: '([^']*)', label: '([^']*)'/g)].map((m) => [m[1], m[2]]);
    assert.equal(offered.length, 6);
    assert.deepEqual(p.sel.children.map((x) => [x.value, x.textContent]), offered, 'as on the settings page');
    assert.equal(p.sel.value, '30', 'what the airport has');
    assert.equal(p.said(), '');
    await p.pick('off');
    assert.equal(p.said(), 'Saved');
    assert.equal(p.sent.length, 1);
    assert.equal(new URL(p.sent[0].url).pathname, '/api/airport-config/YQM');
    assert.deepEqual([p.sent[0].method, p.sent[0].auth, JSON.parse(p.sent[0].body)], ['PUT', 'Bearer ' + ADMIN, { videoEvery: 'off' }], 'that field alone');
    assert.equal(p.sel.value, 'off');
    const more = p.dom.document.querySelector('.mbar-videos-more');
    assert.deepEqual([more.href, more.target, more.rel], ['https://settings.orionconnected.com/#media', '_blank', 'noopener noreferrer']);
    // opened again: the line is gone, the value stays
    p.open(); p.open();
    assert.equal(p.said(), '');
    assert.equal(p.sel.value, 'off');
  }
});

test('Videos at the gates in Display: for an Admin, or a Manager of this airport; nobody else has it', () => {
  const who = (token, ap) => { const p = videosPage({ token, ap }); p.open(); return p.shown(); };
  const yes = [true, true, true], no = [false, false, false];
  assert.deepEqual(who(ADMIN, 'YHZ'), yes);
  assert.deepEqual(who(jwtWith({ role: 'operator', airports: ['YQM'] }), 'YQM'), yes);
  assert.deepEqual(who(jwtWith({ role: 'operator', airports: ['YQM'] }), 'YHZ'), no, 'a Manager of another airport');
  assert.deepEqual(who(jwtWith({ role: 'viewer' }), 'YQM'), no, 'a User');
  assert.deepEqual(who('', 'YQM'), no, 'a visitor');
  // the sign-in ends while the page is up
  const p = videosPage({ token: ADMIN });
  p.open();
  p.ctx.localStorage.removeItem('fids_token');
  p.ctx.dispatchEvent(new p.ctx.CustomEvent('fids-signed-in-change', { detail: {} }));
  assert.deepEqual(p.shown(), no);
});

test('Videos at the gates in Display: not saved says why, and the value goes back to what the airport has', async () => {
  const said = async (answer) => { const p = videosPage({ token: ADMIN, answer: () => answer }); p.open(); await p.pick('10'); assert.equal(p.sel.value, '30'); assert.ok(!p.sel.disabled); return p.said(); };
  assert.equal(await said('offline'), 'Not saved: cannot reach the server. Check the connection, then pick it again.');
  assert.equal(await said({ status: 403, json: {} }), 'Not saved: only an Admin, or a Manager of YQM, can change this.');
  assert.equal(await said({ status: 400, json: { error: 'Pick how often a video plays at the gates' } }), 'Not saved: Pick how often a video plays at the gates.');
  assert.equal(await said({ status: 500, json: {} }), 'Not saved: something went wrong on the server. Try again in a minute.');
  assert.equal(await said({ status: 200, json: { success: true, config: { videoEvery: '30' } } }), 'Not saved: something went wrong on the server. Try again in a minute.', 'an older server that does not know the field');
  // signed out by the time it is picked: nothing is sent
  const p = videosPage({ token: ADMIN });
  p.open();
  p.ctx.localStorage.removeItem('fids_token');
  await p.pick('10');
  assert.equal(p.sent.length, 0);
});

test('Videos at the gates in Display: an airport not read yet is read first; one with no record has the usual; another airport of the board has its own', async () => {
  const p = videosPage({ token: ADMIN, cache: {} });
  p.ctx.loadAirportConfig = async () => { p.ctx._airportConfigCache.YQM = { videoEvery: 'always' }; };
  p.open();
  assert.equal(p.sel.disabled, true, 'nothing to choose from yet');
  await new Promise((r) => setImmediate(r));
  assert.equal(p.sel.disabled, false);
  assert.equal(p.sel.value, 'always');
  const q = videosPage({ token: ADMIN, ap: 'YHZ' });
  q.open();
  assert.deepEqual([q.sel.disabled, q.sel.value], [false, ''], 'the usual');
  q.ap.value = 'YQM';
  q.ctx.dispatchEvent(new q.ctx.CustomEvent('fids-airport-config-ready', { detail: { code: 'YQM' } }));
  assert.equal(q.sel.value, '30');
});

// v24266 — the settings page opens on the airport of the board the link is on
// v24278 — and knows which board it was (?from=, and the gate), to come back to it
test('every link of the menu to the settings page names the airport and the board it is on when it is pressed', () => {
  const PAGE = 'https://settings.orionconnected.com/';
  const p = boardPage({ local: { fids_token: ADMIN } });
  const d = p.dom.document;
  const at = /\n  function boardNow\(\) \{[\s\S]*?\n  function settingsAddress\(href\) \{[\s\S]*?\n  \['pointerdown', 'focusin', 'click'\]\.forEach\(function \(t\) \{ document\.addEventListener\(t, settingsForThisBoard, true\); \}\);\n/.exec(MENUBAR);
  assert.ok(at, 'written on the press, before the browser follows the link, whatever pressed it');
  const on = {}, sel = { value: 'YHZ' }, sub = { value: '' }, shown = { page: '', type: 'main' };
  const doc = { getElementById: (id) => (id === 'apSel' ? sel : id === 'subScreenSel' ? sub : null), body: { getAttribute: () => shown.page || null }, addEventListener: (t, f, capture) => { assert.equal(capture, true); on[t] = f; } };
  const none = { getItem: () => null };
  // screenType is the board's own (fids-core.js), read at each press
  new Function('document', 'SETTINGS_PAGE', 'sessionStorage', 'localStorage', 'shown', at[0].replace(/\bscreenType\b/g, 'shown.type'))(doc, PAGE, none, none, shown);
  assert.deepEqual(Object.keys(on), ['pointerdown', 'focusin', 'click']);
  const press = (href, t) => { const a = { href }; on[t || 'click']({ target: { closest: (s) => (s === 'a[href]' ? a : null) } }); return a.href; };
  // the links that are there: the bar and the console
  const links = [...MENU_HTML.matchAll(/href="(https:\/\/settings\.orionconnected\.com\/[^"]*)"/g)].map((m) => m[1])
    .concat([d.getElementById('mbarSettingsPage').href, PAGE + '#media', PAGE + '#people']);
  assert.ok(links.length > 15);
  for (const href of links) {
    const hash = href.slice(PAGE.length);
    assert.match(hash, /^(#[a-z]+)?$/, href);
    for (const t of Object.keys(on)) assert.equal(press(href, t), PAGE + '?ap=YHZ&from=fids' + hash);
  }
  // pressed again after the board changed airport
  const first = press(PAGE + '#look');
  sel.value = 'YQM';
  assert.equal(press(first), PAGE + '?ap=YQM&from=fids#look');
  // the board: what is shown, or a gate or belt page before its flights are in
  for (const [page, type, gate, want] of [
    ['', 'main', '', 'from=fids'], ['', 'gate', '4', 'from=gids&gate=4'], ['gids', 'main', '', 'from=gids'], ['gids', 'gate', 'C77', 'from=gids&gate=C77'],
    ['gids', 'gate', 'AC 1983 x', 'from=gids'], ['bids', 'main', '', 'from=bids'], ['bids', 'baggage', '2', 'from=bids'], ['traffic', 'traffic', '', 'from=fids']
  ]) {
    Object.assign(shown, { page, type }); sub.value = gate;
    assert.equal(press(PAGE + '#look'), PAGE + '?ap=YQM&' + want + '#look', page + ' ' + type);
  }
  Object.assign(shown, { page: '', type: 'main' }); sub.value = '';
  // no airport known: only the board; any other link is left alone
  sel.value = '';
  assert.equal(press(PAGE + '#look'), PAGE + '?from=fids#look');
  sel.value = 'YQM';
  for (const href of ['https://fids.orionconnected.com/studio/?ap=YUL', 'https://settings.orionconnected.com.example/', '/fids']) assert.equal(press(href), href);
  assert.doesNotThrow(() => on.click({ target: d }));
});
