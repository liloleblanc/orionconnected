'use strict';
// WHY THIS EXISTS
//
// v24200 (review). THE VISITOR BAR SPEAKS THE LANGUAGES OF THE BOARD. A visitor
// (nobody signed in) uses part of the menu bar: the screen type and the gate or
// belt (Display), the search box, Find a Flight (Search) and the Show only
// filters (Board). Those words were English only. They are store words now
// (board-strings.js, all nine languages), in the language the board leads with:
// the first of its pair, French first at an airport of Quebec, the language
// the fixed one-language words of the boards use (data-i18n-one,
// BoardStrings.loaderLine). Never the rotation, so a control keeps its words
// while a visitor uses it. They are painted again when the languages of the
// board change. The words of staff stay English.
//
// The real store, the real markup of the boards and of menu.html, the real
// menubar.js and the real helpers of fids-core.js and menu.js run here.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const PUB = path.resolve(__dirname, '..', 'fids-current');
const JS = path.join(PUB, 'js');
const read = (f) => fs.readFileSync(path.join(PUB, f), 'utf8');
const CORE = read('js/fids-core.js');
const MENU = read('js/menu.js');
const MENUBAR = read('js/menubar.js');
const BS_SRC = read('js/board-strings.js');
const MENU_HTML = read('menu.html');
const STORE = require('../fids-current/js/board-strings.js');
const P = require('./i18n/policy.js');
const NINE = ['en', 'fr', 'es', 'de', 'it', 'pt', 'ja', 'zh', 'ar'];

// a function by name, brace for brace, past strings and comments
function lift(src, name) {
  const m = new RegExp('(^|\\n)[ \\t]*function ' + name + '\\(').exec(src);
  assert.ok(m, name + ' must be defined');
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
// the escape of the board, as written (its quote regexes are past what lift reads)
const ESC = CORE.slice(CORE.indexOf('function fidsEscHtml(v) {'), CORE.indexOf("\nif (typeof window !== 'undefined') window.fidsEscHtml"));

// ── a small DOM: elements with attributes, children, text, events ───────────
function makeDom() {
  class El {
    constructor(tag) {
      this.tagName = String(tag).toUpperCase(); this.children = []; this.parentNode = null;
      this._attrs = {}; this.style = {}; this._ev = {}; this.id = ''; this.value = '';
      this._text = ''; this.innerHTML = '';
      const cls = new Set(); this._cls = cls;
      this.classList = { add: (...c) => c.forEach((x) => cls.add(x)), remove: (...c) => c.forEach((x) => cls.delete(x)), contains: (c) => cls.has(c),
        toggle: (c, on) => { const v = on === undefined ? !cls.has(c) : !!on; if (v) cls.add(c); else cls.delete(c); return v; } };
    }
    set className(v) { this._cls.clear(); String(v).split(/\s+/).filter(Boolean).forEach((c) => this._cls.add(c)); }
    get className() { return [...this._cls].join(' '); }
    set textContent(v) { this._text = String(v); this.children = []; }
    get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); }
    get firstChild() { return this.children[0] || null; }
    get nextSibling() { const p = this.parentNode; if (!p) return null; return p.children[p.children.indexOf(this) + 1] || null; }
    get options() { return this.children.filter((c) => c.tagName === 'OPTION'); }
    appendChild(c) { if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = this; this.children.push(c); return c; }
    insertBefore(c, ref) { if (c.parentNode) c.parentNode.removeChild(c); const i = ref ? this.children.indexOf(ref) : -1; c.parentNode = this; if (i < 0) this.children.push(c); else this.children.splice(i, 0, c); return c; }
    removeChild(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); c.parentNode = null; return c; }
    setAttribute(k, v) { this._attrs[k] = String(v); if (k === 'id') this.id = String(v); if (k === 'class') this.className = v; }
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this._attrs, k) ? this._attrs[k] : null; }
    hasAttribute(k) { return Object.prototype.hasOwnProperty.call(this._attrs, k); }
    removeAttribute(k) { delete this._attrs[k]; }
    addEventListener(t, fn) { (this._ev[t] = this._ev[t] || []).push(fn); }
    click() { (this._ev.click || []).forEach((fn) => fn({ stopPropagation() {}, preventDefault() {} })); }
    *walk() { for (const c of this.children) { yield c; yield* c.walk(); } }
    matches(sel) {
      if (sel[0] === '[') return this.hasAttribute(sel.slice(1, -1));
      if (sel[0] === '#') return this.id === sel.slice(1);
      const parts = sel.split('.').filter(Boolean);
      const tag = sel[0] !== '.' ? parts.shift() : null;
      if (tag && tag.toUpperCase() !== this.tagName) return false;
      return parts.every((c) => this._cls.has(c));
    }
    querySelector(sel) { for (const n of this.walk()) if (n.matches(sel)) return n; return null; }
    querySelectorAll(sel) { const out = []; for (const n of this.walk()) if (n.matches(sel)) out.push(n); return out; }
  }
  const html = new El('html'), head = new El('head'), body = new El('body');
  html.appendChild(head); html.appendChild(body);
  const document = {
    readyState: 'complete', documentElement: html, head, body,
    createElement: (t) => new El(t),
    createComment: () => new El('#comment'),
    getElementById: (id) => { for (const n of html.walk()) if (n.id === id) return n; return null; },
    querySelector: (s) => html.querySelector(s), querySelectorAll: (s) => html.querySelectorAll(s),
    addEventListener() {}
  };
  return { El, document, html, body };
}
const VOID = new Set(['br', 'hr', 'img', 'input', 'link', 'meta', 'source', 'wbr']);
function parseInto(dom, parent, html) {
  const stack = [parent];
  const re = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>|([^<]+)/g;
  let m;
  while ((m = re.exec(html))) {
    if (m[0].startsWith('<!--')) continue;
    const top = stack[stack.length - 1];
    if (m[5] != null) { const t = m[5].replace(/\s+/g, ' ').trim(); if (t) top._text = top._text ? top._text + ' ' + t : t; continue; }
    const tag = m[2].toLowerCase();
    if (m[1]) { for (let k = stack.length - 1; k > 0; k--) if (stack[k].tagName === tag.toUpperCase()) { stack.length = k; break; } continue; }
    const el = dom.document.createElement(tag);
    for (const a of m[3].matchAll(/([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'))?/g)) {
      const v = a[2] != null ? a[2] : (a[3] != null ? a[3] : '');
      el.setAttribute(a[1].toLowerCase(), v);
      if (a[1].toLowerCase() === 'value') el.value = v;
    }
    top.appendChild(el);
    if (tag === 'script' || tag === 'style') { const end = html.toLowerCase().indexOf('</' + tag, re.lastIndex); re.lastIndex = end < 0 ? html.length : end; continue; }
    if (!VOID.has(tag) && !m[4]) stack.push(el);
  }
}

// One page with the real store loaded, the board languages `langs` and the
// rotation language `lang` as fids-core.js keeps them.
function page(langs, lang) {
  const dom = makeDom();
  const winEv = {};
  const ctx = {
    document: dom.document, console: { log() {}, warn() {}, error() {} },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, sessionStorage: { getItem: () => null, setItem() {} },
    location: { search: '', hostname: 'yul.orionconnected.com', href: 'https://yul.orionconnected.com/fids' },
    setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {},
    getComputedStyle: () => ({ display: 'block' }), innerWidth: 1200,
    addEventListener: (t, fn) => { (winEv[t] = winEv[t] || []).push(fn); }, dispatchEvent: () => true
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(BS_SRC, ctx);
  vm.runInContext('var langs = ' + JSON.stringify(langs) + '; var lang = ' + JSON.stringify(lang || langs[0]) + ';', ctx);
  return { ctx, dom, run: (src) => vm.runInContext(src, ctx), set: (L, l) => vm.runInContext('langs = ' + JSON.stringify(L) + '; lang = ' + JSON.stringify(l || L[0]) + ';', ctx) };
}

// the words of the visitor bar: the keys its markup, menubar.js and the helpers use
const MARKUP_KEYS = (html) => [...html.matchAll(/data-i18n="([^"]+)"/g)].map((m) => m[1]);
const CTRL = (() => { const h = read('fids.html'); const a = h.indexOf('<div class="ctrl show"'); return h.slice(a, h.indexOf('<div class="ctrl-spacer">', a)); })();
const VISITOR_SECTIONS = MENU_HTML.slice(MENU_HTML.indexOf('<div id="smTab_display"'), MENU_HTML.indexOf('<div id="smTab_customize"'));
const BAR_KEYS = ['barDisplay', 'barScreenType', 'barBoard', 'barSearch', 'trafficTitle'];
const HELPER_KEYS = ['gateWord', 'appBelt', 'terminal', 'barAnyTerminal', 'barAnyAirline', 'appDepShort', 'appArrShort', 'barNoGateYet', 'barNoBeltYet', 'noResultsFor', 'barNoGateToast', 'barNoBeltToast'];

test('every word of the visitor bar is in the store in the nine languages', () => {
  const keys = new Set([...MARKUP_KEYS(CTRL), ...MARKUP_KEYS(VISITOR_SECTIONS), ...BAR_KEYS, ...HELPER_KEYS]);
  assert.ok(keys.size >= 30, 'the bar has its words: ' + keys.size);
  for (const k of keys) {
    const e = STORE.entry(k);
    assert.ok(e, k + ' is in the store');
    for (const l of NINE) assert.ok(typeof e[l] === 'string' && e[l].trim(), k + ' has ' + l);
  }
  for (const k of BAR_KEYS) assert.ok(MENUBAR.includes("'" + k + "'"), 'menubar.js paints ' + k);
  // the three boards carry the same bar
  for (const f of ['gids.html', 'bids.html']) {
    const h = read(f), a = h.indexOf('<div class="ctrl show"');
    assert.equal(h.slice(a, h.indexOf('<div class="ctrl-spacer">', a)), CTRL, f + ' has the bar of fids.html');
  }
});

test('the guard reads the visitor words: menu.html is a passenger page, its staff parts and the staff controls of the bar are marked', () => {
  assert.ok(P.PASSENGER_PAGES.includes('fids-current/menu.html'), 'menu.html is checked like a board');
  assert.ok(!Object.prototype.hasOwnProperty.call(P.NON_PASSENGER_PAGES || {}, 'fids-current/menu.html'));
  const coreStaff = (P.OPERATOR_FUNCTIONS || {})['fids-current/js/fids-core.js'];
  assert.ok(coreStaff && Object.prototype.hasOwnProperty.call(coreStaff, 'saveOverride'), 'the staff functions of fids-core.js are listed by name');
  for (const fn of ['menuSearchFlight', 'updateSubScreens', 'changeScreenType']) {
    assert.ok(!Object.prototype.hasOwnProperty.call(coreStaff, fn), fn + ' is read by the guard');
  }
  // the whole bar of each board, its status words after the spacer too
  for (const f of ['fids.html', 'gids.html', 'bids.html']) {
    const h = read(f), at = h.indexOf('<div class="ctrl show"');
    const bar = h.slice(at, h.indexOf('<div id="apPanel"', at));
    assert.ok(at > 0 && bar.includes('id="modeBadge"'), f + ' has the whole bar');
    assert.doesNotMatch(bar.slice(0, 40), /data-operator/, f + ': the bar itself is not marked staff-only');
    for (const id of ['btnAirport', 'testFlightBtn', 'overrideBtn', 'lastUp', 'apiLabel', 'modeBadge']) {
      assert.match(bar, new RegExp('id="' + id + '"[^>]*data-operator|data-operator[^>]*id="' + id + '"'), f + ': ' + id + ' is staff-only');
    }
    // v24250 — the Background squares are gone from the bar (since v24285 a
    // gate TV takes its background from its line on the settings page)
    assert.doesNotMatch(bar, /id="ctrlBgGroup"/, f + ': no Background squares');
    assert.match(bar, /<div class="live-pill" data-operator>/, f + ': the live pill is staff-only');
  }
  // v24236 — the gear (#menuTrigger) is gone from menu.html (tests/q12-leftovers-and-fonts.test.js)
  // v24285 — and the whole console with it: Board and Search are what is left
  for (const m of ['id="smTab_customize"', 'id="smTab_airport"', 'id="smTab_media"', 'id="smMediaMoved"', 'id="smUsersMoved"', 'class="sm-header"', 'class="sm-tabs"', 'class="sm-footer"', 'class="sm-status"']) {
    assert.equal(MENU_HTML.indexOf(m), -1, m + ' is gone');
  }
  // every part of Board is for visitors (mbar-visitor) or marked staff-only (data-operator)
  const board = MENU_HTML.slice(MENU_HTML.indexOf('<div id="smTab_display"'), MENU_HTML.indexOf('<div id="smTab_search"'));
  const parts = board.split('\n').filter((l) => /^      <div /.test(l));
  assert.ok(parts.length >= 10, 'the parts of Board: ' + parts.length);
  for (const l of parts) assert.match(l, /data-operator|mbar-visitor/, l.trim());
  assert.match(board, /<button class="sm-pill" data-operator onclick="menuCopyScreenUrl\(\)" id="menuCopyUrlBtn">Copy Screen URL<\/button>/);
});

test('at an airport of Quebec the bar leads in French; elsewhere in English; never in the rotation', () => {
  const dom = (langs, lang) => {
    const p = page(langs, lang);
    const box = p.dom.document.createElement('div');
    p.dom.body.appendChild(box);
    parseInto(p.dom, box, CTRL + '</div>');
    parseInto(p.dom, box, VISITOR_SECTIONS);
    p.ctx.BoardStrings.applyStatic(box);
    const d = p.dom.document;
    const opt = (sel, v) => d.getElementById(sel).options.find((o) => o.value === v);
    return { p, d, opt };
  };
  // Montreal: French first
  const fr = dom(['fr', 'en']);
  assert.deepEqual(fr.d.getElementById('screenTypeSel').options.map((o) => o.textContent), ['TABLEAU PRINCIPAL', 'ÉCRAN DE PORTE', 'RETRAIT DES BAGAGES']);
  assert.equal(fr.opt('screenTypeSel', 'main').getAttribute('lang'), 'fr');
  assert.equal(fr.d.getElementById('searchInput').getAttribute('placeholder'), 'VOL · VILLE · COMPAGNIE');
  assert.equal(fr.d.getElementById('searchInput').getAttribute('lang'), 'fr');
  const label = (key) => fr.d.querySelectorAll('[data-i18n]').find((e) => e.getAttribute('data-i18n') === key).textContent;
  assert.equal(label('barShowOnly'), 'Afficher seulement');
  assert.equal(label('barClearFilters'), 'Effacer les filtres');
  assert.equal(label('barFindFlight'), 'Trouver un vol');
  assert.equal(label('barFindEmpty'), 'Commencez à taper pour trouver un vol.');
  assert.match(label('barFindHelp'), /^Cherche parmi les départs et les arrivées du jour\./);
  assert.deepEqual(fr.d.getElementById('menuFilterRegion').options.map((o) => o.textContent),
    ['Tous les vols', 'Vols intérieurs seulement', 'Vols transfrontaliers seulement', 'Vols internationaux seulement', 'Vols intérieurs et transfrontaliers']);
  assert.equal(fr.d.getElementById('menuFlightSearch').getAttribute('placeholder'), 'Trouvez votre vol — numéro ou ville');
  // Moncton: English first, while the rotation shows French
  const en = dom(['en', 'fr'], 'fr');
  assert.equal(en.opt('screenTypeSel', 'baggage').textContent, 'BAGGAGE CLAIM');
  assert.equal(en.d.getElementById('searchInput').getAttribute('placeholder'), 'FLIGHT · CITY · AIRLINE');
  // a board in Arabic and English: Arabic words, right to left
  const ar = dom(['ar', 'en']);
  assert.equal(ar.opt('screenTypeSel', 'gate').getAttribute('dir'), 'rtl');
  assert.equal(ar.d.getElementById('menuFlightSearch').getAttribute('placeholder'), STORE.bs('appFindFlight', 'ar'));
  // the staff words of menu.html are not filled from the store
  assert.equal(fr.d.getElementById('menuCopyUrlBtn').textContent, 'Copy Screen URL');
});

test('the menu bar titles and the Screen type label follow the languages of the board', () => {
  const p = page(['fr', 'en']);
  const d = p.dom.document;
  const ctrl = d.createElement('div'); ctrl.className = 'ctrl show'; p.dom.body.appendChild(ctrl);
  parseInto(p.dom, ctrl, CTRL.replace(/^<div class="ctrl show">/, ''));
  const box = d.createElement('div'); p.dom.body.insertBefore(box, p.dom.body.firstChild);
  parseInto(p.dom, box, MENU_HTML);
  // the timers of menubar.js, run by hand: its poll builds the Board and Search sections
  const every = [];
  p.ctx.setInterval = (fn) => { every.push(fn); return every.length; };
  p.run(MENUBAR);
  every.forEach((fn) => fn());
  // the dropdown titles carry a caret (innerHTML); Sign in is a plain word (textContent)
  const titles = () => d.querySelectorAll('.mbar-title').map((b) => String(b.innerHTML || b.textContent).split('<')[0]);
  // v24285 — the bar has only what works and is needed; Sign out is the staff end of it
  assert.deepEqual(titles(), ['Affichage', 'Operations', 'Tableau', 'Recherche', 'Se connecter', 'Sign out'],
    'the visitor titles lead in French; staff titles stay English; Sign in ends the visitor bar (v24204)');
  assert.equal(d.getElementById('mbarUsersMoved'), null, 'no Users link');
  const out = d.getElementById('mbarSignOut');
  assert.ok(out && !String(out.className).includes('mbar-visitor'), 'Sign out is a staff part of the bar, in English');
  const signIn = d.querySelector('#mbarSignIn');
  assert.ok(signIn && String(signIn.className).includes('mbar-visitor'), 'Sign in is a visitor part of the bar');
  assert.equal(signIn.getAttribute('lang'), 'fr');
  const sec = d.querySelectorAll('.mbar-sec').map((s) => s.textContent);
  assert.ok(sec.includes('Type d’écran'), 'the Screen type label in French: ' + sec.join(', '));
  // v24250 — Background and Font left Display; v24285 — and the lines that said where they went
  assert.ok(!sec.includes('Background') && !sec.includes('Font'), 'no Background or Font label in the bar');
  assert.deepEqual(d.querySelectorAll('.mbar-moved').map((s) => s.textContent), [], 'no where-it-went line');
  assert.equal(d.querySelector('.mbar-title').getAttribute('lang'), 'fr');
  // the board changes languages (toggleLang, the airport config): painted again
  p.set(['en', 'fr']);
  p.ctx.BoardStrings.langsChanged();
  assert.deepEqual(titles().slice(0, 4), ['Display', 'Operations', 'Board', 'Search']);
  assert.deepEqual(titles().slice(-2), ['Sign in', 'Sign out']);
  assert.ok(d.querySelectorAll('.mbar-sec').map((s) => s.textContent).includes('Screen type'));
  assert.equal(d.querySelector('.mbar-title').getAttribute('lang'), 'en');
});

test('the gate or belt list, the Show only lists, Find a Flight and its notes are store words of the lead language', () => {
  const p = page(['fr', 'en'], 'en');
  p.run([ESC].concat(['fidsBarLang', 'fidsBarSubName', 'fidsBarFilterWord', 'fidsBarResult', 'fidsBarNoMatch', 'fidsBarNotYet', '_fidsSubRelabel'].map((n) => lift(CORE, n))).join('\n'));
  const S = p.ctx;
  assert.equal(S.fidsBarSubName(false, '4'), 'PORTE 4');
  assert.equal(S.fidsBarSubName(true, '2'), 'CARROUSEL 2');
  assert.equal(S.fidsBarFilterWord('terminal', ''), 'Tous les terminaux');
  assert.equal(S.fidsBarFilterWord('terminal', 'A'), 'Terminal A');
  assert.equal(S.fidsBarFilterWord('airline'), 'Toutes les compagnies');
  assert.deepEqual(JSON.parse(JSON.stringify(S.fidsBarResult('dep', '4', ''))), { tag: 'DÉP', where: 'Porte 4', none: false });
  assert.deepEqual(JSON.parse(JSON.stringify(S.fidsBarResult('dep', '', ''))), { tag: 'DÉP', where: 'Porte à venir', none: true });
  assert.deepEqual(JSON.parse(JSON.stringify(S.fidsBarResult('arr', '', '1-4'))), { tag: 'ARR', where: 'Terminal 1 · Carrousel 4', none: false });
  assert.equal(S.fidsBarResult('arr', '', '<b>').where, 'Carrousel &lt;b&gt;', 'what the feed says is escaped');
  assert.equal(S.fidsBarNoMatch('<x>'), 'Aucun résultat pour « &lt;x&gt; »', 'what the visitor typed is escaped');
  assert.equal(S.fidsBarNotYet('dep', 'AC1', 'Toronto'), 'Le vol AC1 à destination de Toronto n’a pas encore de porte.');
  assert.equal(S.fidsBarNotYet('arr', 'WS2', 'Calgary'), 'Le vol WS2 en provenance de Calgary n’a pas encore de carrousel.');
  // a gate list built in French is labelled again when the board goes English first
  const sel = p.dom.document.createElement('select'); sel.id = 'subScreenSel'; p.dom.body.appendChild(sel);
  for (const n of ['3', '4']) { const o = p.dom.document.createElement('option'); o.value = n; o._fidsSubBelt = false; o._fidsSubN = n; o.textContent = S.fidsBarSubName(false, n); sel.appendChild(o); }
  assert.deepEqual(sel.options.map((o) => o.textContent), ['PORTE 3', 'PORTE 4']);
  p.set(['en', 'fr']);
  S._fidsSubRelabel();
  assert.deepEqual(sel.options.map((o) => o.textContent), ['GATE 3', 'GATE 4']);
  // and fids-core.js asks for that at every change of the languages
  assert.match(CORE, /BoardStrings\.onLangs\(_fidsSubRelabel\)/);
});

test('menu.js paints its lists and results again when the languages change, and fills the fragment at load', () => {
  const p = page(['fr', 'en']);
  const calls = [];
  const d = p.dom.document;
  const t = d.createElement('select'); t.id = 'menuFilterTerminal'; p.dom.body.appendChild(t);
  const q = d.createElement('input'); q.id = 'menuFlightSearch'; q.value = 'AC'; p.dom.body.appendChild(q);
  p.ctx._menuFillScreenFilters = () => calls.push('filters');
  p.ctx._searchFlightNow = () => calls.push('results');
  const a = MENU.indexOf('// v24200 (review) — the Show only lists and Find a Flight again');
  const b = MENU.indexOf('function menuSearchFlight() {', a);
  assert.ok(a > 0 && b > a, 'menu.js registers with BoardStrings.onLangs');
  p.run(MENU.slice(a, b));
  p.ctx.BoardStrings.langsChanged();
  assert.deepEqual(calls, ['filters', 'results']);
  // the loader of menu.html fills its words from the store once it is in the page
  const loader = MENU.slice(MENU.indexOf('(async function loadMenuFragment() {'), MENU.indexOf('// TAB SWITCHING'));
  assert.match(loader, /document\.body\.insertBefore\(container, document\.body\.firstChild\);[\s\S]*BoardStrings\.applyStatic\(container\)/);
});
