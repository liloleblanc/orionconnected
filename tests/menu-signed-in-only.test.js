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
function lift(src, name, file) {
  const m = new RegExp('(^|\\n)(async )?function ' + name + '\\(').exec(src);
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
// so each test reports its own failure).
let SESSION_ = null;
function SESSION() {
  if (SESSION_) return SESSION_;
  SESSION_ = [
    line(CORE, /var FIDS_ROLES = \[[^\]]*\];/, 'FIDS_ROLES'),
    line(CORE, /var FIDS_SIGNED_KEYS = '[^']+';/, 'FIDS_SIGNED_KEYS'),
    'var _fidsSignedInWas = null;',
    ...['_fidsTokenExpired', '_fidsTokenPayload', 'fidsSession', 'fidsSignedIn', 'fidsSignedInRole', 'fidsSignOut',
      '_fidsSignedInSync', '_fidsSignedInRepaint', '_fidsSignedKeys', 'fidsDeviceMark', 'fidsDeviceUnmark',
      'fidsDeviceApplies', 'fidsDeviceValue', 'fidsDeviceLook', 'fidsEndOfDay'].map((n) => lift(CORE, n, 'fids-core.js'))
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
function jwt(role, expSecondsFromNow) {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ sub: 'staff', role, exp: Math.floor(Date.now() / 1000) + expSecondsFromNow }) + '.sig';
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
  const ctx = {
    document: dom.document, localStorage: store(opts.local), sessionStorage: store(opts.session),
    console: { log() {}, warn() {}, error() {} }, JSON, Date, Math, Object, Array, String, Number, Boolean, RegExp, Error, URL, URLSearchParams,
    atob: (s) => Buffer.from(s, 'base64').toString('binary'), btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, clearTimeout() {},
    setInterval: () => 0, clearInterval() {},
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
  return { ctx, dom, timers, run: (src) => vm.runInContext(src, ctx) };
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
  dom.make('div', 'ctrlBgGroup', 'ctrl-bg-group', ctrl);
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

test('menu.css draws no part of the menu on a page that is not signed in', () => {
  const at = MENU_CSS.indexOf('html:not(.fids-signed-in) body .ctrl');
  assert.ok(at >= 0, 'the gate rule exists');
  const rule = MENU_CSS.slice(at, MENU_CSS.indexOf('}', at) + 1);
  for (const sel of ['.ctrl', '.ap-panel', '#mbarHotzone', '#overlayMenu', '#overridePanel', '#testFlightModal', '#mlPickerModal', '#mediaAdjustOverlay', '#customBgManager']) {
    assert.ok(rule.includes('html:not(.fids-signed-in) body ' + sel), sel + ' is gated');
  }
  assert.match(rule, /display: none !important;\s*visibility: hidden !important;\s*pointer-events: none !important;/);
  assert.ok(!rule.includes('#loginModal'), 'the login dialog stays reachable');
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

function menuBarPage(local) {
  const p = page({ local });
  menuBarMarkup(p.dom);
  p.run(MENUBAR);
  return p;
}

test('signed out, the menu bar never opens: no hover reveal, no dropdown', () => {
  const p = menuBarPage({});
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

// ═══ Operations ═════════════════════════════════════════════════════════════

function opsPage(local) {
  const p = page({ local });
  const d = p.dom;
  const panel = d.make('div', 'overridePanel', 'gate-override-panel');
  const modal = d.make('div', 'testFlightModal'); modal.style.display = 'none';
  for (const id of ['govGate', 'govAircraft', 'govReg', 'govEquipCode', 'govStatus', 'govRevisedTime', 'govMessage', 'govFlightTag', 'govStatusMsg', 'tfTime']) d.make('input', id, 'gov-input');
  const ap = d.make('input', 'apSel'); ap.value = 'YQM';
  Object.assign(p.ctx, { AP: {}, renderDedicatedScreen() {}, updateOverrideBtn() {}, dedicatedRenderKey: '' });
  p.ctx._gateCurrentFlight = { flight: 'AC123' };
  p.run(['var _GATE_OVERRIDES_KEY = \'fids_gate_overrides\';',
    ...['_gateOverrideLive', 'getGateOverrides', 'setGateOverrides', 'getOverrideForFlight', 'toggleOverridePanel',
      'loadOverrideFields', 'saveOverride', 'openTestFlight'].filter((n) => n !== '_gateOverrideLive' || /function _gateOverrideLive\(/.test(CORE))
      .map((n) => lift(CORE, n, 'fids-core.js'))].join('\n'));
  return { p, panel, modal };
}

test('signed out, Operations does nothing: no override panel, no added flight, nothing saved', () => {
  const { p, panel, modal } = opsPage({});
  p.ctx.toggleOverridePanel();
  assert.equal(panel.classList.contains('open'), false, 'the override panel stays shut');
  p.ctx.openTestFlight();
  assert.equal(modal.style.display, 'none', 'the add-flight dialog stays shut');
  p.dom.document.getElementById('govStatus').value = 'cancelled';
  p.dom.document.getElementById('govMessage').value = 'Flight cancelled, see agent';
  p.ctx.saveOverride();
  assert.equal(p.ctx.localStorage.getItem('fids_gate_overrides'), null, 'a visitor cannot save an override');
});

test('an override is signed for and lasts until the end of the day it was saved on', () => {
  const { p, panel } = opsPage({ fids_token: OPERATOR });
  p.ctx.toggleOverridePanel();
  assert.equal(panel.classList.contains('open'), true, 'staff open the panel');
  p.dom.document.getElementById('govStatus').value = 'delayed';
  p.ctx.saveOverride();
  const saved = JSON.parse(p.ctx.localStorage.getItem('fids_gate_overrides')).AC123;
  assert.equal(saved.status, 'delayed');
  assert.equal(saved._signedIn, true);
  const end = new Date(); end.setHours(23, 59, 59, 999);
  assert.equal(saved._expires, end.getTime(), 'the end of today, on this screen');
  assert.equal(p.ctx.getOverrideForFlight('AC123').status, 'delayed', 'it applies today');
  // the next day, the same flight number: nothing
  const realNow = Date.now;
  try {
    p.ctx.Date.now = () => end.getTime() + 1;
    assert.equal(p.ctx.getOverrideForFlight('AC123'), null, 'gone at the end of its day');
  } finally { p.ctx.Date.now = realNow; }
});

test('an override with no signature or no end (saved before v24200, or by a visitor) applies nowhere', () => {
  const legacy = JSON.stringify({ AC123: { status: 'cancelled', message: 'Go home', _savedAt: '2026-11-01T10:00:00.000Z' } });
  for (const local of [{ fids_gate_overrides: legacy }, { fids_gate_overrides: legacy, fids_token: ADMIN }]) {
    const { p } = opsPage(local);
    assert.equal(p.ctx.getOverrideForFlight('AC123'), null, local.fids_token ? 'not for staff either' : 'signed out');
  }
});

// ═══ the admin tabs and the Customize sections ══════════════════════════════

test('the admin tabs follow the token role, not a role anyone can type', () => {
  const ids = ['smTabAirport', 'smTabMedia', 'smTabUsers', 'smSectionAdmin'];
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

test('a signed-in save publishes what it changed, never the fields saved while signed out', () => {
  // This browser holds a look nobody signed in for: a font, a palette and a
  // toggle. Staff sign in and pick Teal Deep. The panel was painted from the
  // device copy, so the form reads the font and the toggle back unchanged.
  const stored = { theme: 'custom', customColors: { bg: '#ff00ff', text: '#00ff00' }, font: 'comic-sans', hideWeather: true, savedAt: 1 };
  const ls = new Map([['fids_customize_YQM', JSON.stringify(stored)]]);
  const out = { pushed: null, saved: null };
  const env = {
    document: { getElementById: () => null },
    localStorage: { getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, String(v)) },
    _cuStorageKey: () => 'fids_customize_YQM',
    _cuReadForm: () => ({ theme: 'tus-teal-deep', font: 'comic-sans', hideWeather: true }),
    _cuSave: (p) => { out.saved = JSON.parse(JSON.stringify(p)); },
    _acCurrentCode: () => 'YQM', _acGetToken: () => ADMIN, _cuSyncNote: () => {},
    _acFetch: (url, init) => { out.pushed = JSON.parse(init.body); return { then: () => ({ then: () => ({ catch: () => {} }) }) }; },
    setTimeout: (fn) => { fn(); return 1; }, clearTimeout: () => {}
  };
  const slice = (from, to) => { const a = MENU.indexOf(from); assert.ok(a >= 0, from); return MENU.slice(a, MENU.indexOf(to, a) + to.length); };
  const names = Object.keys(env);
  const hooks = new Function(...names,
    'var _AC_WORKER_URL = "https://worker.test"; var _cuCloudTimer = null; var applyAirportConfigToBoard, render;\n'
    + slice('function _cuCloudPush(code, prefs) {', '\n}\n') + slice('var _cuThemeExplicitDefault = false;', '\n}\n')
    + 'return { cuApplyAndSave: cuApplyAndSave };')(...names.map((n) => env[n]));
  hooks.cuApplyAndSave();
  assert.equal(out.saved.theme, 'tus-teal-deep', 'the device copy takes the pick');
  assert.deepEqual(out.pushed, { theme: 'tus-teal-deep' }, 'the airport gets the pick, and only the pick');
});

test('a signed-in preset save publishes that preset, never the rest of the library of this browser', async () => {
  const cloud = [{ id: 'p_cloud', name: 'Airport', colors: { bg: '#003366' }, savedAt: 5 }];
  const local = cloud.concat([{ id: 'p_junk', name: 'Left by a visitor', colors: { bg: '#ff00ff' }, savedAt: 9 }]);
  const puts = [];
  const el = (v) => ({ value: v, style: {}, trim() { return v; } });
  const doc = { cuPresetName: { value: 'Night' }, cuThemeSelect: el(''), cuDeletePresetBtn: el('') };
  const env = {
    document: { getElementById: (id) => doc[id] || null },
    localStorage: { getItem: () => null, setItem: () => {} },
    _cuPresetsAll: () => JSON.parse(JSON.stringify(local)),
    _cuReadColorsFromEditor: () => ({ bg: '#101820', text: '#ffffff' }),
    _cuRenderPresetGroup: () => {}, cuApplyAndSave: () => {},
    _acGetToken: () => ADMIN, _acCurrentCode: () => 'YQM',
    _acFetch: (url, init) => { puts.push(JSON.parse(init.body)); return Promise.resolve({ ok: true }); },
    fetch: () => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ presets: cloud }) }),
    setTimeout: (fn) => { fn(); return 1; }, clearTimeout: () => {}, console: { log() {}, warn() {} }
  };
  const names = Object.keys(env);
  const from = MENU.indexOf('var _cuPresetPushTimer = null;');
  const hooks = new Function(...names,
    'var _AC_WORKER_URL = "https://worker.test"; var _cuActivePresetId = null;\n'
    + lift(MENU, '_cuPresetsSave', 'menu.js') + '\n' + MENU.slice(from, MENU.indexOf('function _cuPresetsPull()', from)) + '\n'
    + lift(MENU, 'cuSavePreset', 'menu.js') + '\nreturn { cuSavePreset: cuSavePreset };')(...names.map((n) => env[n]));
  hooks.cuSavePreset();
  for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r));
  assert.equal(puts.length, 1, 'one push');
  const ids = puts[0].presets.map((p) => p.id);
  assert.ok(ids.includes('p_cloud'), 'the airport keeps its library');
  assert.ok(ids.some((id) => /^p_\d+_/.test(id)), 'and gains the palette just saved');
  assert.ok(!ids.includes('p_junk'), 'a palette this browser kept from a signed-out save is not published');
});

test('on a signed-out screen the airport look is the look, and browser settings apply only when staff saved them', () => {
  const look = JSON.stringify({ theme: 'custom', customColors: { bg: '#ff00ff' } });
  // the look
  let p = page({ local: { fids_customize_YQM: look } });
  p.run(MENU.slice(MENU.indexOf('window.FIDS_CUSTOMIZE = {'), MENU.indexOf('};', MENU.indexOf('window.FIDS_CUSTOMIZE = {')) + 2));
  assert.equal(p.ctx.FIDS_CUSTOMIZE.load('YQM'), null, 'signed out: the device copy does not layer over the airport');
  p.ctx.localStorage.setItem('fids_token', ADMIN);
  assert.equal(p.ctx.FIDS_CUSTOMIZE.load('YQM').theme, 'custom', 'signed in: it does');
  // the ticker text and the gate blocks, saved before v24200 (no signature)
  p = page({ local: { fids_ticker_custom: 'Free upgrades at the desk', fids_gids_blocks: JSON.stringify({ order: ['map', 'media', 'aircraft'], enabled: { aircraft: false, media: true, map: true } }) } });
  p.ctx.updateTicker = function () {};
  p.run(UIOPT); p.run(LAYOUT);
  assert.equal(p.ctx.UIOptions.ticker.get(), '', 'a ticker text nobody signed for is not shown');
  assert.deepEqual(Array.from(p.ctx.GIDSBlocks.get().order), ['aircraft', 'media', 'map'], 'nor a gate layout');
  p.ctx.UIOptions.ticker.set('Changed by a visitor');
  assert.equal(p.ctx.localStorage.getItem('fids_ticker_custom'), 'Free upgrades at the desk', 'a visitor cannot set one');
  // staff save one: it is signed for, and stays on this screen once signed out
  p.ctx.localStorage.setItem('fids_token', OPERATOR);
  p.ctx.UIOptions.ticker.set('Boarding by zone today');
  p.ctx.GIDSBlocks.set({ order: ['map', 'media', 'aircraft'], enabled: { aircraft: true, media: true, map: true } });
  p.ctx.localStorage.removeItem('fids_token');
  assert.equal(p.ctx.UIOptions.ticker.get(), 'Boarding by zone today');
  assert.deepEqual(Array.from(p.ctx.GIDSBlocks.get().order), ['map', 'media', 'aircraft'], 'a layout staff saved stays');
});
