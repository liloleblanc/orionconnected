'use strict';

// v24248 — THE SCREEN PICKER IN NINE LANGUAGES; BACK AND ESC SIGN NO ONE OUT.
//
// The picker (picker.html) is where the homepage's Open the live boards
// lands, and where Back to picker on the phone gate and baggage screens goes.
// It was English with one French line, a visitor saw a grey DEMO badge though
// the boards are always live, its Back ran Auth.logout() (whoever pressed it
// was signed out in every tab, without a word) and Esc did the same.
//
// These tests run the real page: its markup, its inline script, the store
// (js/board-strings.js) and the link helper (js/host-airport.js), against a
// small DOM. Auth is a stand-in that counts its sign-outs.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const FC = path.join(ROOT, 'fids-current');
const read = (f) => fs.readFileSync(path.join(FC, f), 'utf8');
const PICKER = read('picker.html');
const STORE_SRC = read('js/board-strings.js');
const HOST_SRC = read('js/host-airport.js');
const S = require('../fids-current/js/board-strings.js');
const POLICY = require('./i18n/policy.js');

// ── a DOM small enough to read ─────────────────────────────────────────────
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
function decode(s) {
  return s.replace(/&(amp|lt|gt|quot|#39);/g, (m, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" })[e]);
}
class Text { constructor(v) { this.nodeType = 3; this.value = v; this.parentNode = null; } get textContent() { return this.value; } }
class El {
  constructor(tag, attrs) {
    this.nodeType = 1; this.tagName = tag.toUpperCase(); this.attrs = new Map(attrs || []);
    this.childNodes = []; this.parentNode = null; this.style = {};
    for (const d of String(this.attrs.get('style') || '').split(';')) {
      const i = d.indexOf(':');
      if (i > 0) this.style[d.slice(0, i).trim().replace(/-([a-z])/g, (m, c) => c.toUpperCase())] = d.slice(i + 1).trim();
    }
    const self = this;
    this.classList = {
      contains: (c) => (self.getAttribute('class') || '').split(/\s+/).includes(c),
      add: (c) => { if (!self.classList.contains(c)) self.setAttribute('class', ((self.getAttribute('class') || '') + ' ' + c).trim()); },
      remove: (c) => self.setAttribute('class', (self.getAttribute('class') || '').split(/\s+/).filter((x) => x && x !== c).join(' ')),
      toggle: (c, on) => { if (on === undefined) on = !self.classList.contains(c); if (on) self.classList.add(c); else self.classList.remove(c); return on; }
    };
  }
  getAttribute(n) { return this.attrs.has(n) ? this.attrs.get(n) : null; }
  setAttribute(n, v) { this.attrs.set(n, String(v)); }
  removeAttribute(n) { this.attrs.delete(n); }
  hasAttribute(n) { return this.attrs.has(n); }
  get id() { return this.getAttribute('id') || ''; }
  get hidden() { return this.hasAttribute('hidden'); }
  set hidden(v) { if (v) this.setAttribute('hidden', ''); else this.removeAttribute('hidden'); }
  get children() { return this.childNodes.filter((c) => c.nodeType === 1); }
  appendChild(c) { c.parentNode = this; this.childNodes.push(c); return c; }
  get textContent() { return this.childNodes.map((c) => c.textContent).join(''); }
  set textContent(v) { this.childNodes = []; if (v !== '') this.appendChild(new Text(String(v))); }
  set innerHTML(v) { this.childNodes = []; parseInto(this, String(v)); }
  get innerHTML() { return this.textContent; }
  *walk() { for (const c of this.children) { yield c; yield* c.walk(); } }
  querySelectorAll(sel) { return [...this.walk()].filter((e) => matches(e, sel)); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
}
function parseInto(parent, html) {
  const re = /<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1\b[^>]*>|<(\/?)([a-zA-Z][\w-]*)(?=[\s\/>])((?:[^>"']|"[^"]*"|'[^']*')*)>|([^<]+)/gi;
  let m, cur = parent;
  while ((m = re.exec(html))) {
    if (m[0].startsWith('<!--') || m[1]) continue;
    if (m[5] != null) { if (m[5]) cur.appendChild(new Text(decode(m[5]))); continue; }
    const tag = m[3].toLowerCase();
    if (m[2] === '/') { let e = cur; while (e && e !== parent && e.tagName !== tag.toUpperCase()) e = e.parentNode; if (e && e !== parent) cur = e.parentNode; continue; }
    const attrs = [];
    const rawAttrs = m[4] || '', selfClose = /\/\s*$/.test(rawAttrs);
    for (const a of rawAttrs.matchAll(/([^\s=>\/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) attrs.push([a[1], decode(a[2] ?? a[3] ?? a[4] ?? '')]);
    const el = cur.appendChild(new El(tag, attrs));
    if (!VOID.has(tag) && !selfClose) cur = el;
  }
}
// selectors: compounds of tag, #id, .class and [attr] / [attr="v"], joined by spaces
function compound(e, c) {
  let rest = c;
  const tag = /^[a-zA-Z][\w-]*/.exec(rest);
  if (tag) { if (e.tagName !== tag[0].toUpperCase()) return false; rest = rest.slice(tag[0].length); }
  for (const p of rest.matchAll(/#([\w-]+)|\.([\w-]+)|\[([\w-]+)(?:="([^"]*)")?\]/g)) {
    if (p[1] && e.id !== p[1]) return false;
    if (p[2] && !e.classList.contains(p[2])) return false;
    if (p[3] && (!e.hasAttribute(p[3]) || (p[4] != null && e.getAttribute(p[3]) !== p[4]))) return false;
  }
  return true;
}
function matches(e, sel) {
  return sel.split(',').some((one) => {
    const parts = one.trim().split(/\s+/);
    if (!compound(e, parts[parts.length - 1])) return false;
    let k = parts.length - 2, a = e.parentNode;
    while (k >= 0 && a && a.nodeType === 1) { if (compound(a, parts[k])) k--; a = a.parentNode; }
    return k < 0;
  });
}
function store() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), _m: m };
}
const BODY = PICKER.slice(PICKER.indexOf('<body>') + 6, PICKER.indexOf('</body>'));
const INLINE = [...BODY.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\b[^>]*>/gi)].filter((m) => !/\bsrc\s*=/i.test(m[1])).map((m) => m[2]);
assert.equal(INLINE.length, 1, 'the picker has one inline script in its body');

// The page, run: { href, logouts, keys(), win }
function open(o = {}) {
  const html = new El('html', [['lang', 'en']]);
  const body = html.appendChild(new El('body'));
  parseInto(body, BODY);
  const listeners = { doc: {}, win: {} };
  const on = (bag) => (type, fn) => { (bag[type] = bag[type] || []).push(fn); };
  const document = {
    documentElement: html, body, title: '', referrer: o.referrer || '', readyState: 'loading',
    getElementById: (id) => [...html.walk()].find((e) => e.id === id) || null,
    querySelector: (s) => html.querySelector(s), querySelectorAll: (s) => html.querySelectorAll(s),
    addEventListener: on(listeners.doc)
  };
  const host = o.host || 'fids.orionconnected.com';
  const url = new URL('https://' + host + (o.path || '/picker') + (o.search || ''));
  const went = [];
  const location = {
    get href() { return went.length ? went[went.length - 1] : url.href; },
    set href(v) { went.push(String(v)); },
    replace(v) { went.push('replace:' + String(v)); },
    hostname: url.hostname, origin: url.origin, pathname: url.pathname, search: url.search, hash: ''
  };
  const sessionStorage = store(), localStorage = store();
  for (const [k, v] of Object.entries(o.session || { fids_mode: 'live' })) sessionStorage.setItem(k, v);
  let logouts = 0;
  const Auth = {
    init: () => !!o.signedIn,
    logout: () => { logouts++; },
    get user() { return o.signedIn ? { username: 'proof.staff', displayName: 'Proof Staff' } : null; }
  };
  const timers = [];
  const win = {
    document, location, sessionStorage, localStorage, Auth, URL, URLSearchParams, console: { log() {}, warn() {}, error() {} },
    navigator: { userAgent: 'Mozilla/5.0 (Macintosh)', languages: ['en-CA'], language: 'en-CA' },
    innerWidth: o.width || 1680, innerHeight: 1050, atob: (s) => Buffer.from(s, 'base64').toString('binary'),
    setTimeout: (fn) => { timers.push(fn); return timers.length; }, clearTimeout() {},
    addEventListener: on(listeners.win)
  };
  win.window = win; win.self = win; win.top = win; win.globalThis = win;
  const ctx = vm.createContext(win);
  vm.runInContext(HOST_SRC, ctx, { filename: 'host-airport.js' });
  vm.runInContext(STORE_SRC, ctx, { filename: 'board-strings.js' });
  vm.runInContext(INLINE[0], ctx, { filename: 'picker.html' });
  // the page loaded: what the store does at DOMContentLoaded
  for (const fn of listeners.doc.DOMContentLoaded || []) fn();
  const el = (id) => document.getElementById(id);
  return {
    win, document, el, went, timers, get logouts() { return logouts; },
    run: (code) => vm.runInContext(code, ctx),
    key: (key) => {
      const ev = { key, code: key, type: 'keydown', preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} };
      for (const fn of (listeners.doc.keydown || []).concat(listeners.win.keydown || [])) fn(ev);
    },
    shown: (e) => !!e && !e.hidden && e.style.display !== 'none',
    listeners
  };
}

// ── Back, Esc and LOGOUT ───────────────────────────────────────────────────

test('Back returns to the board the person came from and signs no one out', () => {
  const p = open({ host: 'yqm.orionconnected.com', referrer: 'https://yqm.orionconnected.com/gids?gate=2&mode=live', signedIn: true, session: { fids_mode: 'live', fids_airport: 'YQM' } });
  p.run('goBack()');
  assert.equal(p.logouts, 0, 'Back never calls Auth.logout');
  assert.deepEqual(p.went, ['/gids?gate=2&mode=live'], 'back to the gate screen it came from');
  assert.equal(p.win.sessionStorage.getItem('fids_mode'), 'live', 'the session is kept');
  // a board page by its .html name too, and the air traffic screen
  for (const from of ['/bids.html?belt=1', '/fids', '/traffic']) {
    const q = open({ host: 'yqm.orionconnected.com', referrer: 'https://yqm.orionconnected.com' + from, signedIn: true });
    q.run('goBack()');
    assert.deepEqual(q.went, [from], from);
    assert.equal(q.logouts, 0);
  }
});

test('Back with no board behind it goes to the airport board, still signing no one out', () => {
  // from the homepage (another origin): the departures board of the tab airport, at its address
  const p = open({ referrer: 'https://www.orionconnected.com/', session: { fids_mode: 'live', fids_airport: 'YHZ' } });
  p.run('goBack()');
  assert.equal(p.logouts, 0);
  assert.deepEqual(p.went, ['https://yhz.orionconnected.com/fids?mode=live']);
  // nothing known: the departures board, which finds its own airport
  const q = open({ referrer: '' });
  q.run('goBack()');
  assert.deepEqual(q.went, ['/fids']);
  // a page of this site that is not a board (the opener, the picker itself)
  for (const from of ['/', '/index.html', '/picker', '/app']) {
    const r = open({ referrer: 'https://fids.orionconnected.com' + from });
    r.run('goBack()');
    assert.deepEqual(r.went, ['/fids'], from);
  }
  // a board on another origin is not followed by name (only the origin is known there)
  const x = open({ referrer: 'https://evil.example/gids?gate=1' });
  x.run('goBack()');
  assert.deepEqual(x.went, ['/fids']);
  assert.equal(x.logouts, 0);
});

test('Back is still the way out of a demo: it lands on a live board and ends the demo in this tab', () => {
  // the entry page's Demo (the one writer of fids_mode=demo), then Back from
  // the picker with no board behind it: the airport board, live
  const p = open({ referrer: 'https://fids.orionconnected.com/', session: { fids_mode: 'demo', fids_airport: 'YHZ' } });
  assert.equal(p.shown(p.el('pickerBadgeDemo')), true, 'the demo session shows DEMO');
  p.run('goBack()');
  assert.deepEqual(p.went, ['https://yhz.orionconnected.com/fids?mode=live']);
  assert.equal(p.win.sessionStorage.getItem('fids_mode'), 'live', 'the demo session ends in this tab');
  assert.equal(p.logouts, 0, 'and no one is signed out');
  // a demo board behind it, whose address asked for the demo: the same board, live
  const q = open({ host: 'yqm.orionconnected.com', referrer: 'https://yqm.orionconnected.com/gids.html?ap=YQM&mode=demo&gate=2', session: { fids_mode: 'demo', fids_airport: 'YQM' } });
  q.run('goBack()');
  assert.deepEqual(q.went, ['/gids.html?ap=YQM&mode=live&gate=2'], 'back to gate 2, live');
  assert.equal(q.win.sessionStorage.getItem('fids_mode'), 'live');
  // with nothing known: the departures board, and the tab is live
  const r = open({ referrer: '', session: { fids_mode: 'demo' } });
  r.run('goBack()');
  assert.deepEqual(r.went, ['/fids']);
  assert.equal(r.win.sessionStorage.getItem('fids_mode'), 'live');
  // a live session keeps its board address as it was
  const s = open({ host: 'yqm.orionconnected.com', referrer: 'https://yqm.orionconnected.com/gids?gate=2&mode=live', session: { fids_mode: 'live' } });
  s.run('goBack()');
  assert.deepEqual(s.went, ['/gids?gate=2&mode=live']);
});

test('the cards and Back open the airport the words follow (?ap= first, then the tab)', () => {
  // picker?ap=YQB in a tab whose airport is Moncton: French first, and the boards of YQB
  for (const [screen, page] of [['fids', 'fids'], ['gids', 'gids'], ['bids', 'bids']]) {
    const p = open({ search: '?ap=YQB', session: { fids_mode: 'live', fids_airport: 'YQM' } });
    assert.equal(p.document.querySelector('.ocb-hero').textContent, S.bs('pickerTitle', 'fr'), 'the words are YQB');
    p.run("pickScreen('" + screen + "')");
    assert.equal(p.timers.length, 1);
    p.timers[0]();
    assert.match(p.went[0], new RegExp('^https://yqb\\.orionconnected\\.com/' + page + '(\\?|$)'), screen + ' opens YQB: ' + p.went[0]);
  }
  const b = open({ search: '?ap=YQB', referrer: 'https://www.orionconnected.com/', session: { fids_mode: 'live', fids_airport: 'YQM' } });
  b.run('goBack()');
  assert.deepEqual(b.went, ['https://yqb.orionconnected.com/fids?mode=live'], 'Back too');
  // no ?ap=: the tab airport, as before
  const t = open({ session: { fids_mode: 'live', fids_airport: 'YHZ' } });
  t.run("pickScreen('gids')");
  t.timers[0]();
  assert.match(t.went[0], /^https:\/\/yhz\.orionconnected\.com\/gids(\?|$)/);
  // a demo session still opens the demo boards from the cards
  const d = open({ session: { fids_mode: 'demo', fids_airport: 'YHZ' } });
  d.run("pickScreen('fids')");
  d.timers[0]();
  assert.match(d.went[0], /[?&]mode=demo\b/);
});

test('the second-language line sits at one height on the three cards', () => {
  const css = (BODY.match(/<style\b[^>]*>([\s\S]*?)<\/style\b[^>]*>/i) || [])[1] || '';
  assert.match(css, /#pickerScreen \.ocb-card\{\s*display:flex;\s*flex-direction:column;\s*\}/, 'a card is a column');
  assert.match(css, /#pickerScreen \.ocb-card-desc\{\s*flex:1 0 auto;\s*\}/, 'its first-language line takes the room left over');
});

test('Esc does nothing on the picker: no sign-out, no page change', () => {
  for (const signedIn of [false, true]) {
    const p = open({ signedIn, referrer: 'https://fids.orionconnected.com/gids?gate=2' });
    p.key('Escape');
    p.key('Escape');
    assert.equal(p.logouts, 0, 'Esc never calls Auth.logout');
    assert.deepEqual(p.went, [], 'Esc never leaves the page');
    assert.equal(p.timers.length, 0, 'nor starts anything');
  }
  assert.doesNotMatch(INLINE[0], /['"]Escape['"]/, 'the page listens for no Esc');
});

test('LOGOUT still signs out, and is the one way to', () => {
  const p = open({ signedIn: true, session: { fids_mode: 'live', fids_airport: 'YQM' } });
  assert.equal(p.shown(p.el('pickerUserInfo')), true, 'signed in, the name and LOGOUT show');
  assert.equal(p.el('pickerUser').textContent, 'PROOF STAFF');
  p.run('doLogout()');
  assert.equal(p.logouts, 1, 'LOGOUT signs out');
  assert.deepEqual(p.went, ['index.html']);
  assert.equal(p.win.sessionStorage.getItem('fids_mode'), null);
  // and nothing else on the page calls it
  const calls = INLINE[0].replace(/\/\/[^\n]*/g, '').match(/Auth\.logout\(\)/g) || [];
  assert.equal(calls.length, 1, 'Auth.logout() is called from doLogout only');
  const fn = INLINE[0].slice(INLINE[0].indexOf('function doLogout'), INLINE[0].indexOf('}', INLINE[0].indexOf('function doLogout')));
  assert.match(fn, /Auth\.logout\(\)/);
});

// ── the badges ─────────────────────────────────────────────────────────────

test('a visitor sees no DEMO badge: the boards are always live', () => {
  const v = open({ signedIn: false });
  assert.equal(v.shown(v.el('pickerBadgeDemo')), false, 'no DEMO for a visitor');
  assert.equal(v.shown(v.el('pickerBadgeLive')), false, 'and no staff badge at all');
  assert.equal(v.shown(v.el('pickerUserInfo')), false, 'nor the signed-in line');
  // a visitor whose tab has no mode yet: the same, and the tab is live from here
  const w = open({ signedIn: false, session: {} });
  assert.equal(w.shown(w.el('pickerBadgeDemo')), false);
  assert.equal(w.win.sessionStorage.getItem('fids_mode'), 'live');
  // staff signed in: LIVE
  const s = open({ signedIn: true });
  assert.equal(s.shown(s.el('pickerBadgeLive')), true);
  assert.equal(s.shown(s.el('pickerBadgeDemo')), false);
  // DEMO only in a demo session (the entry page's Demo), whose boards are the demo ones
  const d = open({ signedIn: false, session: { fids_mode: 'demo' } });
  assert.equal(d.shown(d.el('pickerBadgeDemo')), true);
  assert.equal(d.shown(d.el('pickerBadgeLive')), false);
  // ?mode=demo in the picker's own address is not read: the session decides
  const a = open({ signedIn: false, search: '?mode=demo', session: { fids_mode: 'live' } });
  assert.equal(a.shown(a.el('pickerBadgeDemo')), false, 'no DEMO from the address');
  assert.doesNotMatch(INLINE[0].replace(/\/\/[^\n]*/g, ''), /location\.search\)\.get\(['"]mode['"]\)/, 'the page never reads its own ?mode=');
  // the one writer of fids_mode=demo is the entry page's Demo
  const files = fs.readdirSync(FC).filter((f) => f.endsWith('.html'))
    .concat(fs.readdirSync(path.join(FC, 'js')).filter((f) => f.endsWith('.js')).map((f) => 'js/' + f));
  const writers = files.filter((f) => /setItem\(\s*['"]fids_mode['"]\s*,\s*['"]demo['"]\s*\)/.test(read(f)));
  assert.deepEqual(writers, ['index.html'], 'only the entry page starts a demo session');
  // the badges and the signed-in line are marked as staff parts, and their
  // words are never written by the script
  for (const id of ['pickerBadgeDemo', 'pickerBadgeLive', 'pickerUserInfo']) assert.ok(v.el(id).hasAttribute('data-operator'), id + ' carries data-operator');
  assert.doesNotMatch(INLINE[0], /textContent\s*=\s*['"](DEMO|LIVE)/);
});

// ── the words ──────────────────────────────────────────────────────────────

const KEYS_FIRST = [...BODY.matchAll(/data-i18n="([^"]+)"/g)].map((m) => m[1]);
const KEYS_SECOND = [...BODY.matchAll(/data-pick-two="([^"]+)"/g)].map((m) => m[1]);

test('every picker word is in the store, in all nine languages', () => {
  assert.ok(KEYS_FIRST.length >= 10, 'the page words are store keys');
  assert.deepEqual(S.LANGS, ['en', 'fr', 'es', 'de', 'it', 'pt', 'ja', 'zh', 'ar']);
  for (const k of new Set(KEYS_FIRST.concat(KEYS_SECOND))) {
    assert.ok(S.STR[k], k + ' is in the store');
    for (const l of S.LANGS) assert.ok(typeof S.STR[k][l] === 'string' && S.STR[k][l].trim(), k + ' has ' + l);
  }
  // the guard reads the page as a passenger page now
  assert.ok(POLICY.PASSENGER_PAGES.includes('fids-current/picker.html'), 'picker.html is a passenger page');
  assert.ok(!Object.prototype.hasOwnProperty.call(POLICY.NON_PASSENGER_PAGES, 'fids-current/picker.html'));
  assert.match(PICKER, /<script src="js\/board-strings\.js\?v=\d+"><\/script>/, 'the page loads the store');
});

test('the picker speaks each of the nine languages, the second under the title and each card', () => {
  for (const first of S.LANGS) {
    const second = first === 'en' ? 'fr' : 'en';
    const p = open({ search: '?langs=' + first + ',' + second });
    const els = p.document.querySelectorAll('[data-i18n]');
    assert.equal(els.length, KEYS_FIRST.length);
    for (const e of els) {
      const k = e.getAttribute('data-i18n');
      let w = S.bs(k, first);
      if (e.hasAttribute('data-i18n-upper')) w = w.toLocaleUpperCase(S.META[first].intl);
      assert.equal(e.textContent, w, first + ' ' + k);
      assert.equal(e.getAttribute('lang'), first, first + ' ' + k + ' is marked');
      assert.equal(e.getAttribute('dir'), first === 'ar' ? 'rtl' : null, first + ' ' + k + ' direction');
    }
    for (const e of p.document.querySelectorAll('[data-pick-two]')) {
      const k = e.getAttribute('data-pick-two');
      if (S.bs(k, second) === S.bs(k, first)) { assert.equal(p.shown(e), false); continue; }
      assert.equal(p.shown(e), true, first + ': the second language shows under ' + k);
      assert.equal(e.textContent, S.bs(k, second));
      assert.equal(e.getAttribute('lang'), second);
      assert.equal(e.getAttribute('dir'), S.META[second].dir);
    }
    assert.equal(p.document.querySelector('#pickerScreen .ocb-stage').getAttribute('dir'), first === 'ar' ? 'rtl' : 'ltr', first + ': the stage reads its way');
    assert.equal(p.document.documentElement.getAttribute('lang'), first);
    assert.equal(p.document.title, S.bs('pickerTitle', first));
  }
});

test('French first at a Québec airport (YQB), English first at Moncton, one language on a phone', () => {
  const qc = open({ session: { fids_mode: 'live', fids_airport: 'YQB' } });
  assert.ok(S.FR_FIRST.includes('YQB'));
  assert.equal(qc.document.querySelector('.ocb-hero').textContent, S.bs('pickerTitle', 'fr'), 'YQB leads in French');
  assert.equal(qc.document.querySelector('.ocb-sub').textContent, S.bs('pickerTitle', 'en'), 'then English');
  assert.equal(qc.document.querySelector('.ocb-card-name').textContent, S.bs('homeFidsPict', 'fr'));
  assert.equal(qc.document.querySelector('.ocb-card-two').textContent, S.bs('homeFidsPict', 'en'));
  // the address of the airport says the same (yqb.orionconnected.com/picker)
  const qh = open({ host: 'yqb.orionconnected.com', session: { fids_mode: 'live' } });
  assert.equal(qh.document.querySelector('.ocb-hero').textContent, S.bs('pickerTitle', 'fr'));
  // and ?ap=YQB in the address
  const qa = open({ search: '?ap=YQB' });
  assert.equal(qa.document.querySelector('.ocb-hero').textContent, S.bs('pickerTitle', 'fr'));
  // Moncton: English, then French
  const nb = open({ session: { fids_mode: 'live', fids_airport: 'YQM' } });
  assert.equal(nb.document.querySelector('.ocb-hero').textContent, S.bs('pickerTitle', 'en'));
  assert.equal(nb.document.querySelector('.ocb-sub').textContent, S.bs('pickerTitle', 'fr'));
  // a phone shows its one language (here the phone's own, English) and no second line
  const ph = open({ width: 390, search: '?ap=YQB' });
  assert.equal(ph.document.querySelector('.ocb-hero').textContent, S.bs('pickerTitle', 'en'));
  assert.equal(ph.document.querySelectorAll('[data-pick-two]').filter((e) => !e.hidden).length, 0, 'a phone: one language');
});

test('the brand stays as on the boot screen, and nothing else on the page is a word outside the store', () => {
  // the letters and what they spell: English by design, approved brand terms
  for (const b of ['Flight Information Display Screen', 'Gate & Advertisement Terminal Experience', 'Baggage Arrival Gateway Screen', 'Connecting Beyond']) {
    assert.ok(Object.prototype.hasOwnProperty.call(POLICY.BRAND_TERMS, b), b + ' is a brand term');
    assert.ok(BODY.includes(b), b + ' is on the page');
  }
  // the old English and French lines are gone
  for (const old of ['Select display', 'Choisir l\'affichage', 'Airport Display System', 'Departures · Arrivals', 'Système d\'information', '← BACK</button>']) {
    assert.ok(!BODY.includes(old), 'gone: ' + old);
  }
});

test('the picker head no longer reads the console light or dark', () => {
  const head = PICKER.slice(0, PICKER.indexOf('</head>'));
  assert.doesNotMatch(head, /getItem\(['"]fids_console_theme['"]\)/);
});
