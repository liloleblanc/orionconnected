'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// THE SETTINGS PAGE (settings-site/), a site of its own that asks the
// flight-data Worker to change what every screen at an airport shows.
//
// Most cases here run the page itself, in a small stand-in for a browser,
// against the REAL server code (workers/fids-proxy.js) over a store in memory.
// So a case that says "only this field is sent" looks at the request the
// server got, and one that says "saved" looks at what the server kept.
// Nothing reaches the network, and the only sign-ins are made up per run.
//
// The rest hold the page to the server's and the boards' own source: every
// value it offers is one they take, and the folder stays apart from the boards.
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const SITE = path.join(ROOT, 'settings-site');
const PUBLIC = path.join(SITE, 'public');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const PAGE = read('settings-site', 'public', 'settings.js');
const FRENCH = read('settings-site', 'public', 'words-fr.js');
const RULES = read('settings-site', 'public', 'colours.js');
const CSS = read('settings-site', 'public', 'settings.css');
const HTML = read('settings-site', 'public', 'index.html');
const HEADERS = read('settings-site', 'public', '_headers');
const WORKER = read('workers', 'fids-proxy.js');
const CORE = read('fids-current', 'js', 'fids-core.js');

const make = (window) => {
  // The file is a plain browser script: run it with this window, as a <script>
  // would, and take what it hands to a test instead of starting by itself.
  const module = { exports: {} };
  new Function('window', FRENCH)(window);   // its French and its colour rules, loaded before it in index.html
  new Function('window', 'module', RULES)(window);
  new Function('window', 'module', PAGE)(window, module);
  return module.exports;
};

// ── A SMALL STAND-IN FOR A BROWSER ────────────────────────────────────────
class Node {
  constructor(doc, tag) { this.ownerDocument = doc; this.tagName = tag; this.childNodes = []; this.parentNode = null; }
  get firstChild() { return this.childNodes[0] || null; }
  appendChild(n) { if (n.parentNode) n.parentNode.removeChild(n); n.parentNode = this; this.childNodes.push(n); return n; }
  removeChild(n) { const i = this.childNodes.indexOf(n); assert.notEqual(i, -1, 'removing a node that is not there'); this.childNodes.splice(i, 1); n.parentNode = null; return n; }
  contains(n) { for (let x = n; x; x = x.parentNode) if (x === this) return true; return false; }
  get textContent() { return this.childNodes.map((c) => c.textContent).join(''); }
  set textContent(v) { this.childNodes.slice().forEach((c) => this.removeChild(c)); if (v !== '') this.appendChild(this.ownerDocument.createTextNode(v)); }
}
class Text extends Node {
  constructor(doc, text) { super(doc, '#text'); this.data = text; }
  get textContent() { return this.data; }
  set textContent(v) { this.data = String(v); }
}
class Element extends Node {
  constructor(doc, tag) {
    super(doc, String(tag).toLowerCase());
    this.attributes = new Map(); this.listeners = {}; this.hidden = false; this.disabled = false; this.checked = false;
    this.style = { set: {}, setProperty: (k, v) => { this.style.set[k] = v; } };
    this.classList = { toggle: () => {} };
    this._value = '';
  }
  get id() { return this.attributes.get('id') || ''; }
  get className() { return this.attributes.get('class') || ''; }
  set className(v) { this.attributes.set('class', String(v)); }
  get value() { return this._value; }
  set value(v) { this._value = String(v); }
  setAttribute(k, v) { this.attributes.set(k, String(v)); }
  getAttribute(k) { return this.attributes.has(k) ? this.attributes.get(k) : null; }
  removeAttribute(k) { this.attributes.delete(k); }
  addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); }
  focus() { this.ownerDocument.activeElement = this; }
  blur() { if (this.ownerDocument.activeElement === this) this.ownerDocument.activeElement = this.ownerDocument.body; }
  scrollIntoView() {}
  // Writing markup is what a page must never do with a name from the server.
  set innerHTML(v) { throw new Error('innerHTML was used: ' + v); }
  set outerHTML(v) { throw new Error('outerHTML was used: ' + v); }
  insertAdjacentHTML() { throw new Error('insertAdjacentHTML was used'); }
}
function* walk(n) { yield n; for (const c of n.childNodes) yield* walk(c); }

function browser({ fetch, storage = {}, hash = '', search = '', closable = false, language = 'en-CA' }) {
  const doc = new Node(null, '#document');
  doc.ownerDocument = doc; doc.listeners = {}; doc.hidden = false; doc.title = '';
  doc.addEventListener = (t, f) => { (doc.listeners[t] = doc.listeners[t] || []).push(f); };
  doc.createElement = (t) => new Element(doc, t);
  doc.createElementNS = (ns, t) => new Element(doc, t);
  doc.createTextNode = (t) => new Text(doc, String(t));
  doc.getElementById = (id) => { for (const n of walk(doc)) if (n instanceof Element && n.id === id) return n; return null; };
  const html = doc.createElement('html'); html.setAttribute('lang', 'en'); doc.documentElement = html; doc.appendChild(html);
  const body = doc.createElement('body'); doc.body = body; doc.activeElement = body; html.appendChild(body);
  for (const id of ['signin', 'app', 'layers', 'announcer']) { const d = doc.createElement('div'); d.setAttribute('id', id); body.appendChild(d); }
  const store = new Map(Object.entries(storage));
  const tab = new Map(), went = [], closes = [];
  const steps = [{ state: null, hash, search }]; let at = 0;
  const listeners = {};
  const fire = (t, e) => (listeners[t] || []).forEach((f) => f(e || {}));
  const win = {
    document: doc, navigator: { language }, setTimeout, clearTimeout, atob, scrollTo() {}, crypto: globalThis.crypto,
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); } },
    sessionStorage: { getItem: (k) => (tab.has(k) ? tab.get(k) : null), setItem: (k, v) => { tab.set(k, String(v)); }, removeItem: (k) => { tab.delete(k); } },
    // going to another address, as a browser does it: it asks first
    // (beforeunload), and a step back under way would stop it
    get location() { return { hash: steps[at].hash, search: steps[at].search, pathname: '/', assign(url) { const e = { preventDefault() { e.stopped = true; } }; fire('beforeunload', e); went.push({ url, asked: !!e.stopped, at }); } }; },
    // a tab a link opened can be closed while it has one step in its history
    close() { closes.push(steps.length); if (closable && steps.length === 1) win.closed = true; }, closed: false,
    history: {
      get state() { return steps[at].state; },
      pushState(s) { steps.splice(at + 1); steps.push({ state: s, hash: steps[at].hash, search: steps[at].search }); at++; },
      // as a browser reads the address: '#look' changes the hash alone, '/#look' takes the ?… away too
      replaceState(s, t, url) {
        const u = url == null ? null : new URL(url, 'https://settings.orionconnected.com/' + steps[at].search + steps[at].hash);
        steps[at] = { state: s, hash: u ? u.hash : steps[at].hash, search: u ? u.search : steps[at].search };
      },
      back() { setTimeout(() => { if (at > 0) { at--; fire('popstate'); } else win.left = true; }, 0); }
    },
    addEventListener(t, f) { (listeners[t] = listeners[t] || []).push(f); },
    fetch, left: false
  };
  return { win, doc, store, tab, went, closes, fire, steps, where: () => at };
}

/** An event that starts at `node` and climbs, as a browser's does. */
function send(node, type, extra = {}) {
  const e = { type, target: node, defaultPrevented: false, stopped: false, preventDefault() { e.defaultPrevented = true; }, stopPropagation() { e.stopped = true; }, ...extra };
  for (let n = node; n; n = n.parentNode) {
    for (const f of (n.listeners && n.listeners[type]) || []) f(e);
    if (e.stopped) break;
  }
  return e;
}

// ── THE REAL SERVER, OVER A STORE IN MEMORY ───────────────────────────────
function memory() {
  const m = new Map();
  return {
    m,
    async get(k, o) { if (!m.has(k)) return null; const v = m.get(k); return (o === 'json' || (o && o.type === 'json')) ? JSON.parse(v) : v; },
    async put(k, v) { m.set(k, String(v)); },
    async delete(k) { m.delete(k); },
    async list(o) { const p = (o && o.prefix) || ''; return { keys: [...m.keys()].filter((k) => k.startsWith(p)).map((name) => ({ name })), list_complete: true }; }
  };
}
const NASTY = '<img src=x onerror=alert(1)>';
// v24251 — the server keeps a file as what its first bytes say: a real PNG
const PNG_BYTES = new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'));
const COLOURS = { accent: '#010203', hdr: '#040506', hdrText: '#ffd200', bg: '#002b7f', rowOdd: '#0b3c9b', rowEven: '#1a4fb5', text: '#ffffff' };

async function server(password, more) {
  const { default: worker } = await import(path.join(ROOT, 'workers', 'fids-proxy.js'));
  const { addresses } = make({});
  const person = (role, displayName) => {
    const salt = crypto.randomBytes(16);
    const hash = crypto.pbkdf2Sync(password, salt, 1000, 32, 'sha256');
    return JSON.stringify({ password: { alg: 'pbkdf2-sha256', salt: salt.toString('base64'), iterations: 1000, hash: hash.toString('base64') }, role, displayName, createdAt: '2026-01-01T00:00:00.000Z' });
  };
  const files = new Map();
  const env = {
    FIDS_USERS: memory(), FIDS_LIVE_FLIGHTS: memory(), CITY_BG_CACHE: memory(), JWT_SECRET: crypto.randomBytes(24).toString('hex'),
    FIDS_ASSETS: { async put(k, b) { files.set(k, b); }, async delete(k) { files.delete(k); } }
  };
  const put = (k, v) => env.FIDS_USERS.m.set(k, typeof v === 'string' ? v : JSON.stringify(v));
  const pic = (n) => addresses.PICTURES + 'media-library/' + n;
  put('user:admin', person('admin', 'Admin ' + NASTY)); put('user:desk', person('operator', 'Desk')); put('user:lobby', person('viewer', NASTY));
  put('airport:YQM', {
    displayName: NASTY, theme: 'custom', customColors: COLOURS, font: 'ac-nord-display-bold', logoSize: 'small', tickerMessage: 'stays',
    logo: { url: pic('old.png'), library_id: 'old' }, presets: [{ id: 'p_1_aaaa', name: NASTY, colors: COLOURS }, { id: 'p_2_bbbb', name: 'Night', colors: COLOURS }]
  });
  put('media-library', { items: [
    { id: 'pic', type: 'image', category: 'ads', source: 'upload', r2Key: 'media-library/pic.png', url: pic('pic.png'), sizeBytes: 5000, label: NASTY, uploadedAt: 5 },
    { id: 'film', type: 'video', category: 'ads', source: 'upload', r2Key: 'media-library/film.mp4', url: pic('film.mp4'), sizeBytes: 5000, label: 'Film', uploadedAt: 4 },
    { id: 'list', type: 'video', category: 'ads', source: 'youtube', ytType: 'playlist', ytId: 'PL123', label: 'A playlist', uploadedAt: 3 },
    { id: 'bad', type: 'image', category: 'ads', source: 'upload', url: 'javascript:alert(1)', label: 'Elsewhere', uploadedAt: 2 },
    { id: 'logo', type: 'image', category: 'airport-logo', source: 'upload', r2Key: 'media-library/logo.png', url: pic('logo.png'), label: 'Moncton', uploadedAt: 1 }] });
  put('media-assignments', { airlines: { AC: { videos: { mode: 'rotate', itemIds: ['film'], primaryId: 'film' }, images: { mode: 'single', itemIds: ['pic'], primaryId: 'pic' } }, PD: { videos: { mode: 'rotate', itemIds: [], primaryId: null }, images: { mode: 'rotate', itemIds: ['pic'], primaryId: 'pic' } } } });
  put('screens', { v: 1, screens: { GATE44: { name: NASTY, airport: 'YQM', board: 'gids', gate: '4' } } });
  put('dry-dock', { v: 1, docked: ['SYD'] });
  // more people or records, for one test (v24227)
  if (more) more(put, person);

  const sent = [];
  const waits = [];   // what the server does after its answer (ctx.waitUntil)
  let fault = null;
  // v24280 — a logo comes from the boards' own address, for its colours: the SVG
  // a test put here by the logo's address (logos), else none. Never counted as sent.
  const logos = new Map();
  const answer = async (url, o = {}) => {
    const asked = new URL(url);
    if (asked.origin + '/' === addresses.BOARDS && asked.pathname === '/logoimg') {
      const art = logos.get(asked.searchParams.get('u'));
      return new Response(art || '', { status: art ? 200 : 404 });
    }
    assert.ok(url.startsWith(addresses.API + '/'), 'a request to another address: ' + url);
    const p = url.slice(addresses.API.length), method = o.method || 'GET';
    let body; try { body = typeof o.body === 'string' ? JSON.parse(o.body) : o.body; } catch (e) { body = o.body; }
    sent.push({ method, path: p, body, auth: (o.headers || {}).Authorization || '' });
    const f = fault && fault(method, p);
    if (f === 'offline') throw new TypeError('Failed to fetch');
    if (f) return new Response(JSON.stringify(f.body || { error: f.error }), { status: f.status });
    return worker.fetch(new Request(url, { method, headers: o.headers, body: method === 'GET' ? undefined : o.body }), env, { waitUntil(p) { waits.push(Promise.resolve(p).catch(() => {})); }, passThroughOnException() {} });
  };
  let asked = 0;   // requests without an answer yet
  const fetch = async (url, o) => { asked++; try { return await answer(url, o); } finally { asked--; } };
  return {
    fetch, sent, files, env, logos, pic, asked: () => asked,
    // until what the server does after its answers is done
    idle: async () => { while (waits.length) await Promise.all(waits.splice(0)); },
    kept: (k) => JSON.parse(env.FIDS_USERS.m.get(k) || 'null'),
    // a sign-in made straight at the server, as another tab or TV would
    login: async (username, pass = password) => (await (await fetch(addresses.API + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password: pass }) })).json()).token,
    me: async (token) => (await fetch(addresses.API + '/api/me', { headers: { Authorization: 'Bearer ' + token } })).status,
    writes: () => sent.filter((s) => s.method !== 'GET' && s.path !== '/auth/login'),
    breaks: (f) => { fault = f; }
  };
}

async function open({ who = 'admin', section = 'look', signIn = true, more = null, tuning = {}, search = '', storage = {}, closable = false, language, french, arts = {} } = {}) {
  const password = crypto.randomBytes(9).toString('hex');
  const api = await server(password, more);
  for (const [url, art] of Object.entries(arts)) api.logos.set(url, art);   // the pictures behind logos (SVG)
  const b = browser({ fetch: api.fetch, hash: '#' + section, search, storage, closable, language });
  const page = make(b.win);
  if (french) b.win.SETTINGS_FR = french;   // other words than words-fr.js (settings-french.test.js)
  page.tuning.writeGapMs = 0; page.tuning.againMs = 0; page.tuning.closeMs = 20;
  Object.assign(page.tuning, tuning);
  page.start();
  const $ = (id) => { const n = b.doc.getElementById(id); assert.ok(n, 'nothing on the page is called #' + id); return n; };
  const ui = {
    ...b, page, api, $, password,
    has: (id) => !!b.doc.getElementById(id),
    text: (id) => $(id).textContent,
    // the time given, then until the page has had every answer it asked for (a
    // slow machine can take longer than the time given to make one)
    settled: async (ms = 25) => {
      const rest = (n) => new Promise((r) => setTimeout(r, n));
      await rest(ms);
      for (let quiet = 0, i = 0; quiet < 2 && i < 600; i++) { await rest(5); quiet = api.asked() ? 0 : quiet + 1; }
    },
    until: async (f, what) => { for (let i = 0; i < 300; i++) { if (f()) return; await new Promise((r) => setTimeout(r, 10)); } assert.fail('waited too long for ' + what); },
    click: (id) => { const n = $(id); assert.ok(!n.disabled, '#' + id + ' is switched off'); return send(n, 'click'); },
    choose: (id) => { const n = $(id); assert.ok(!n.disabled, '#' + id + ' is switched off'); n.checked = true; return send(n, 'change'); },
    type: (id, text) => { const n = $(id); n.value = text; return send(n, 'input'); },
    key: (k, node, extra) => send(node || b.doc.activeElement || b.doc.body, 'keydown', { key: k, ...extra }),
    line: async (id, start) => { await ui.until(() => ui.has('line-' + id) && start.test(ui.text('line-' + id)), 'line ' + id + ' to read ' + start + ', it reads: ' + (ui.has('line-' + id) ? ui.text('line-' + id) : '(gone)')); return ui.text('line-' + id); },
    panels: () => $('layers').childNodes.length,
    words: () => $('main').textContent,
    async signIn(name = who, pass = password) {
      ui.type('signin-name', name); ui.type('signin-pass', pass);
      send($('signin-go').parentNode, 'submit');
      await ui.settled(60);
    }
  };
  if (signIn) { await ui.signIn(); await ui.until(() => !/Reading |Chargement /.test(ui.words()), 'the section to load'); }
  return ui;
}

// ═══ SAVING ═══════════════════════════════════════════════════════════════

test('what a save says: saved, refused, signed out, not an Admin, broken, unreachable', () => {
  const { words } = make({});
  assert.equal(words.savedLine('every screen at Moncton (YQM)'), 'Saved for every screen at Moncton (YQM). Screens change within 2 minutes.');
  assert.equal(words.notSavedLine(400, 'name is required'), 'Not saved: the server refused it (name is required).');
  assert.equal(words.notSavedLine(400), 'Not saved: the server refused it.');
  assert.equal(words.notSavedLine(401), 'Not saved: you were signed out. Sign in again; your change is kept and sent again.');
  assert.equal(words.notSavedLine(403), 'Not saved: only an Admin can change this.');
  assert.equal(words.notSavedLine(500), 'Not saved: something went wrong on the server. Try again in a minute.');
  assert.equal(words.notSavedLine(0), 'Not saved: cannot reach the server. Check the connection, then press Save again.');
  assert.match(words.notSavedLine(413, 'File too large (max 5MB)'), /^Not saved: the file is too big/);
  for (const status of [0, 200, 400, 401, 403, 404, 413, 500, 503]) assert.match(words.notSavedLine(status, 'x'), /^Not saved: /, 'status ' + status);
});

test('a pick changes the sample, sends nothing, and Save sends that one field', async () => {
  const ui = await open();
  ui.choose('size-2');
  assert.match(ui.words(), /With your picks, not saved yet/);
  await ui.settled();
  assert.deepEqual(ui.api.writes(), [], 'nothing is sent before Save');
  ui.click('save-rows');
  assert.equal(await ui.line('rows', /^Saved/), 'Saved for the departures and arrivals boards at Moncton (YQM). Screens change within 2 minutes.');
  assert.deepEqual(ui.api.writes().map((w) => [w.method, w.path, w.body]), [['PUT', '/api/airport-config/YQM', { logoSize: 'large' }]]);
  const kept = ui.api.kept('airport:YQM');
  assert.equal(kept.logoSize, 'large');
  assert.equal(kept.tickerMessage, 'stays', 'everything else the airport has is untouched');
  assert.equal(kept.font, 'ac-nord-display-bold');
  assert.ok(!ui.has('save-rows'), 'nothing is left to save');
});

test('every Look control sends its own field and no other', async () => {
  const ui = await open();
  const one = async (id, key, body, act) => {
    const before = ui.api.writes().length;
    act ? act() : ui.choose(id);
    ui.click('save-' + key);
    await ui.line(key, /^Saved/);
    const now = ui.api.writes().slice(before);
    assert.deepEqual(now.map((w) => w.body), [body], key);
  };
  await one('', 'font', { font: 'cabinet-bold' }, () => { const f = ui.$('font'); f.value = 'cabinet-bold'; send(f, 'change'); });
  // v24285 — the row parts share one card and one Save: each still sends its own field
  await one('numbers-1', 'rows', { hideAirlinePrefix: true });
  await one('airline-1', 'rows', { airlineStyle: 'emblem' });
  await one('weather-1', 'rows', { hideWeather: true });
  await one('icons-1', 'icons', { wxIcons: 'classic' });
  await one('floor-1', 'floor', { floor: 'classic' });
  // v24242 — the board languages, the two picks as one field
  await one('', 'langs', { langs: ['de', 'en'] }, () => {
    for (const [id, v] of [['langs-main', 'de'], ['langs-second', 'en']]) { const f = ui.$(id); f.value = v; send(f, 'change'); }
  });
  // v24280 — the row colours: one finished set, and the two older choices it
  // replaces emptied with it (every way: tests/settings-colours.test.js)
  await one('', 'colours', { rowColours: { way: 'own', option: 'by-hand', odd: '#123456', even: '#1a4fb5', head: '#002b7f', words: '#ffffff', touch: '', touch2: '', line: [] }, rowPalette: '', theme: '' }, () => {
    const f = ui.$('colour-odd'); f.value = '#123456'; send(f, 'change');
  });
  assert.deepEqual(ui.api.kept('airport:YQM').customColors, COLOURS, 'the older own colours stay as they were stored');
});

test('refused, not an Admin, broken and unreachable: the line says why and the pick is still there', async () => {
  for (const [fault, line] of [
    [{ status: 400, error: 'logoSize must be small, medium, large or empty' }, /^Not saved: the server refused it \(logoSize must be small, medium, large or empty\)\.$/],
    [{ status: 403, error: 'Admin access required' }, /^Not saved: only an Admin, or a Manager of Moncton \(YQM\), can change this\.$/],
    [{ status: 500, error: 'x' }, /^Not saved: something went wrong on the server/],
    ['offline', /^Not saved: cannot reach the server/]]) {
    const ui = await open();
    ui.api.breaks((m) => (m === 'PUT' ? fault : null));
    ui.choose('size-2'); ui.click('save-rows');
    await ui.line('rows', line);
    assert.ok(ui.has('save-rows'), 'the pick is kept, with Save to try again');
    assert.equal(ui.api.kept('airport:YQM').logoSize, 'small');
  }
});

test('"Saved" needs the server to have kept it: an answer without the change is not a save', async () => {
  const ui = await open();
  ui.api.breaks((m) => (m === 'PUT' ? { status: 200, body: { success: true, config: { logoSize: 'small' } } } : null));
  ui.choose('size-2'); ui.click('save-rows');
  assert.equal(await ui.line('rows', /^Not saved/), 'Not saved: the server answered, but it did not keep this change. Try again.');
});

test('a 401 shows the sign-in box, and the same change goes again after signing in', async () => {
  const ui = await open();
  ui.choose('size-1');
  ui.api.breaks((m) => (m === 'PUT' ? { status: 401, error: 'Invalid or expired token' } : null));
  ui.click('save-rows');
  await ui.until(() => !ui.$('signin').hidden, 'the sign-in box');
  assert.equal(ui.$('app').hidden, true, 'nothing but the sign-in box shows');
  assert.equal(ui.store.has('settings_session'), false, 'the dead sign-in is thrown away');
  ui.api.breaks(null);
  await ui.signIn('admin');
  assert.match(await ui.line('rows', /^Saved/), /^Saved for the departures and arrivals boards at Moncton/);
  assert.equal(ui.api.kept('airport:YQM').logoSize, 'medium');
});

test('after a 401, someone else signing in does not send the change', async () => {
  const ui = await open();
  ui.choose('size-1');
  ui.api.breaks((m) => (m === 'PUT' ? { status: 401, error: 'x' } : null));
  ui.click('save-rows');
  await ui.until(() => !ui.$('signin').hidden, 'the sign-in box');
  ui.api.breaks(null);
  await ui.signIn('desk');
  await ui.until(() => ui.has('line-rows'), 'the page');
  assert.equal(ui.text('line-rows'), 'Not sent: someone else signed in. Sign in, then press Save again.');
  assert.equal(ui.api.kept('airport:YQM').logoSize, 'small');
});

test('every change refused while signed out waits, in order; none goes without a sign-in', async () => {
  const ui = await open();
  ui.choose('size-1'); ui.choose('icons-1');
  ui.api.breaks((m) => (m === 'PUT' ? { status: 401, error: 'Invalid or expired token' } : null));
  ui.click('save-rows'); ui.click('save-icons');
  await ui.until(() => !ui.$('signin').hidden && ui.has('signin-again') && /2 changes/.test(ui.text('signin-again-box')), 'both changes waiting');
  assert.equal(ui.text('signin-again-box'), 'Send my 2 changes again, in order');
  const puts = () => ui.api.sent.filter((s) => s.method === 'PUT');
  assert.equal(puts().length, 1, 'the second waited its turn and was never sent signed out');
  assert.ok(ui.api.sent.every((s) => s.auth || s.path === '/auth/login' || s.method === 'GET'), 'no change goes without a sign-in');
  ui.api.breaks(null);
  const before = puts().length;
  await ui.signIn('admin');
  await ui.line('icons', /^Saved/);
  await ui.line('rows', /^Saved/);
  assert.deepEqual(puts().slice(before).map((w) => w.body), [{ logoSize: 'medium' }, { wxIcons: 'classic' }], 'in the order they were made');
  const kept = ui.api.kept('airport:YQM');
  assert.equal(kept.logoSize, 'medium'); assert.equal(kept.wxIcons, 'classic');
});

test('changes not sent again after a sign-in say so', async () => {
  const ui = await open();
  ui.choose('size-1');
  ui.api.breaks((m) => (m === 'PUT' ? { status: 401, error: 'x' } : null));
  ui.click('save-rows');
  await ui.until(() => ui.has('signin-again'), 'the tick');
  ui.$('signin-again').checked = false;
  ui.api.breaks(null);
  await ui.signIn('admin');
  assert.equal(await ui.line('rows', /^Not sent/), 'Not sent: sign in, then press Save again.');
  assert.equal(ui.api.kept('airport:YQM').logoSize, 'small');
});

test('a 401 to anything signs out: a removed account stops at once', async () => {
  const ui = await open();
  ui.api.env.FIDS_USERS.m.delete('user:admin');
  ui.click('nav-people');
  await ui.until(() => !ui.$('signin').hidden, 'the sign-in box');
  assert.equal(ui.$('app').hidden, true);
  assert.equal(ui.store.has('settings_session'), false);
});

test('signed out in another tab, or someone else signed in there: this tab signs out too', async () => {
  const ui = await open();
  // the same person with a new pass in the other tab: this tab goes on with it
  await ui.settled(1100);
  const fresh = await ui.api.login('admin');
  const kept = JSON.parse(ui.store.get('settings_session'));
  ui.store.set('settings_session', JSON.stringify({ ...kept, token: fresh }));
  ui.fire('storage', { key: 'settings_session' });
  assert.equal(ui.$('app').hidden, false);
  ui.choose('size-2'); ui.click('save-rows');
  await ui.line('rows', /^Saved/);
  assert.equal(ui.api.writes().pop().auth, 'Bearer ' + fresh);
  // signed out there
  ui.choose('size-0');
  ui.store.delete('settings_session');
  ui.fire('storage', { key: 'settings_session', newValue: null });
  assert.equal(ui.$('signin').hidden, false);
  assert.equal(ui.$('app').hidden, true);
  assert.equal(ui.$('app').childNodes.length, 0, 'nothing of the page is left behind the box');
  assert.equal(ui.text('signin-line'), 'You signed out in another tab.');
  // someone else signed in there
  await ui.signIn('admin');
  const desk = await ui.api.login('desk');
  ui.store.set('settings_session', JSON.stringify({ token: desk, ends: Date.now() + 3600e3, user: { name: 'desk', shown: 'Desk', role: 'operator' } }));
  ui.fire('storage', { key: 'settings_session' });
  assert.equal(ui.$('signin').hidden, false);
  assert.match(ui.text('signin-line'), /^Someone else signed in on this browser/);
  assert.equal(JSON.parse(ui.store.get('settings_session')).token, desk, 'their sign-in is theirs: it stays');
});

test('lists the server replaces whole are read first, and only one thing in them changes', async () => {
  const ui = await open();
  // colour sets
  ui.type('set-name', 'Evening'); ui.click('keep-set');
  await ui.line('sets', /^Kept as "Evening"/);
  let w = ui.api.writes().pop();
  assert.deepEqual(Object.keys(w.body), ['presets']);
  assert.deepEqual(w.body.presets.slice(0, 2), [{ id: 'p_1_aaaa', name: NASTY, colors: COLOURS }, { id: 'p_2_bbbb', name: 'Night', colors: COLOURS }]);
  assert.equal(w.body.presets.length, 3);
  ui.click('remove-sets'); ui.click('drop-1'); ui.click('answer-yes');
  await ui.line('drop-set', /^Removed "Night"/);
  assert.deepEqual(ui.api.kept('airport:YQM').presets.map((p) => p.name), [NASTY, 'Evening']);
  ui.key('Escape');
  // dry dock: another airport put in by someone else in the meantime stays
  ui.click('nav-airport'); await ui.until(() => ui.has('dock'), 'the dry dock');
  ui.api.env.FIDS_USERS.m.set('dry-dock', JSON.stringify({ v: 1, docked: ['SYD', 'KEF'] }));
  ui.click('dock'); ui.click('answer-yes');
  assert.equal(await ui.line('dock', /dry dock\. /), 'Moncton (YQM) is in dry dock. Screens change within 2 minutes.');
  assert.deepEqual(ui.api.kept('dry-dock').docked, ['SYD', 'KEF', 'YQM']);
  ui.click('undock');
  await ui.line('dock', /is out of dry dock/);
  assert.deepEqual(ui.api.kept('dry-dock').docked, ['SYD', 'KEF']);
});

// ═══ EACH SECTION, END TO END ═════════════════════════════════════════════

test('Airport: a logo from the library, taking the logo off, and the name, which shows only with no logo', async () => {
  const ui = await open({ section: 'airport' });
  // v24285 — a board with a logo shows no name: no card for one
  assert.ok(!ui.has('name'), 'with a logo there is no name to set');
  ui.click('logo-pick'); ui.click('logo-0');
  await ui.line('logo', /^Saved/);
  const { addresses } = ui.page;
  assert.deepEqual(ui.api.writes().pop().body, { logo: { url: addresses.PICTURES + 'media-library/logo.png', library_id: 'logo' } });
  assert.equal(ui.text('logo-file-words'), 'PNG, JPEG, WebP, GIF or SVG, shown on white.');
  ui.click('logo-remove');
  assert.equal(ui.api.writes().length, 1, 'it asks first');
  ui.click('answer-yes');
  assert.equal(await ui.line('logo', /^Removed/), 'Removed from the departures, arrivals, baggage, check-in and air traffic boards at Moncton (YQM). Screens change within 2 minutes.');
  assert.deepEqual(ui.api.writes().pop().body, { logo: null });
  assert.equal(ui.api.kept('airport:YQM').logo, null);
  // no logo now: the name card is back
  await ui.until(() => ui.has('name'), 'the name card');
  ui.type('name', '  Greater   Moncton '); ui.click('save-name');
  await ui.line('name', /^Saved/);
  assert.deepEqual(ui.api.writes().pop().body, { displayName: 'Greater Moncton' });
});

test('Airport: a logo from the library keeps its place and size in the band', async () => {
  const ui = await open({ section: 'airport' });
  const { addresses } = ui.page;
  const cfg = ui.api.kept('airport:YQM');
  cfg.logo = { url: addresses.PICTURES + 'airports/yqm/logo.png?v=1', r2Key: 'airports/yqm/logo.png', position: 'center', maxHeight: 80, uploadedAt: 5 };
  ui.api.env.FIDS_USERS.m.set('airport:YQM', JSON.stringify(cfg));
  ui.click('logo-pick'); ui.click('logo-0');
  await ui.line('logo', /^Saved/);
  assert.deepEqual(ui.api.writes().pop().body, { logo: { url: addresses.PICTURES + 'media-library/logo.png', library_id: 'logo', position: 'center', maxHeight: 80 } });
  ui.click('logo-remove');
  assert.match([...walk(ui.$('layers'))].map((n) => (n instanceof Text ? n.data : '')).join(' '), /The band at the top goes back to the airport's usual layout\./);
});

test('going back to the usual colours drops a colour picked before, so nothing is left unsaved', async () => {
  const ui = await open();
  const code = (v) => { const f = ui.$('colour-odd-code'); f.value = v; send(f, 'change'); };
  code('#123456');
  assert.ok(ui.has('save-colours'));
  code('#0b3c9b');
  assert.equal(ui.$('colour-odd-code').value, '#0b3c9b');
  code('#123456');
  ui.click('other-ways'); ui.click('usual-colours');
  ui.click('save-colours');
  await ui.line('colours', /^Saved/);
  assert.deepEqual(ui.api.writes().pop().body, { rowColours: null, rowPalette: '', theme: '' });
  assert.ok(!ui.has('save-colours'), 'nothing is waiting to be saved');
  assert.match(ui.words(), /As it is now/);
  assert.doesNotMatch(ui.words(), /not saved yet/i);
});

test('a save that fails after its panel closed says so on the section\'s own line', async () => {
  const ui = await open({ section: 'screens' });
  ui.api.breaks((m, p) => (m === 'PUT' && p.startsWith('/api/screens/') ? { status: 500, error: 'x' } : null));
  ui.click('add-screen'); ui.type('screen-code', 'abc234'); ui.type('screen-name', 'Gate 9'); ui.click('save-screen');
  // the window of a TV asks before what was typed in it is thrown away
  ui.key('Escape');
  assert.equal(ui.panels(), 2); assert.equal(ui.text('answer-yes'), 'Close without saving');
  ui.click('answer-yes');
  assert.equal(ui.panels(), 0);
  assert.equal(await ui.line('screens', /not saved/), 'Screen Gate 9 (ABC234): not saved: something went wrong on the server. Try again in a minute.');
  ui.click('nav-media'); await ui.until(() => ui.has('item-pic'), 'the library');
  ui.api.breaks((m) => (m === 'PATCH' ? 'offline' : m === 'PUT' ? { status: 400, error: 'no' } : null));
  // every window with something not saved in it asks first (v24285)
  ui.click('item-pic'); ui.type('item-name', 'Spring'); ui.click('save-item'); ui.key('Escape'); ui.click('answer-yes');
  assert.match(await ui.line('library', /not saved/), /^"Spring": not saved: cannot reach the server/);
  ui.click('ads-PD'); ui.click('add-ads'); ui.choose('ad-film'); ui.click('ads-go'); ui.key('Escape'); ui.click('answer-yes');
  assert.match(await ui.line('ads', /not saved/), /^The ads of Porter \(PD\): not saved: the server refused it/);
});

test('Flight numbers and the airline column say baggage too, as the baggage board reads them', async () => {
  // the fields the belt screen reads from the airport's settings
  const bids = new Set([...CORE.matchAll(/hasOwnProperty\.call\(_cfg, '(\w+)'\)\) _bids\w+ =/g)].map((m) => m[1]));
  assert.deepEqual([...bids].sort(), ['airlineStyle', 'hideAirlinePrefix']);
  const ui = await open();
  // v24285 — one card for the rows: each part the belt screen reads says so on its own line
  for (const [part, field] of [['numbers', 'hideAirlinePrefix'], ['airline', 'airlineStyle'], ['size', 'logoSize'], ['weather', 'hideWeather']]) {
    assert.equal(/Baggage boards too\./.test(ui.text('part-' + part)), bids.has(field), part);
  }
  assert.doesNotMatch(ui.text('card-floor'), /baggage/i);
  ui.choose('numbers-1'); ui.click('save-rows');
  assert.equal(await ui.line('rows', /^Saved/), 'Saved for the departures, arrivals and baggage boards at Moncton (YQM). Screens change within 2 minutes.');
  // the size alone is the departures and arrivals boards
  ui.choose('size-1'); ui.click('save-rows');
  await ui.until(() => ui.api.writes().length === 2 && /^Saved/.test(ui.text('line-rows')), 'the second save');
  assert.equal(ui.text('line-rows'), 'Saved for the departures and arrivals boards at Moncton (YQM). Screens change within 2 minutes.');
});

test('Airport: a logo file goes up as it is, and the wrong kind never leaves the page', async () => {
  const ui = await open({ section: 'airport' });
  const pickFile = (f) => { const n = ui.$('logo-file'); n.files = [f]; send(n, 'change'); };
  pickFile(new File(['x'], 'notes.pdf', { type: 'application/pdf' }));
  await ui.line('logo', /^Not saved: a logo must be a PNG, JPEG, WebP, GIF or SVG picture/);
  assert.equal(ui.api.writes().length, 0);
  pickFile(new File([PNG_BYTES], 'new.png', { type: 'image/png' }));
  await ui.line('logo', /^Saved/);
  const w = ui.api.writes().pop();
  assert.deepEqual([w.method, w.path], ['POST', '/api/airport-config/YQM/logo']);
  assert.equal(ui.api.files.size, 1);
  assert.ok(ui.api.kept('airport:YQM').logo.url.startsWith(ui.page.addresses.PICTURES));
});

test('Airport: the logo size is sent with the rest of the logo as it is, and a new logo keeps it', async () => {
  const ui = await open({ section: 'airport' });
  const { addresses } = ui.page;
  assert.equal(ui.$('logo-size-0').checked, true, 'nothing chosen is Large');
  assert.deepEqual(['logo-size-0', 'logo-size-1', 'logo-size-2'].map((id) => ui.$(id).parentNode.textContent), ['Large', 'Medium', 'Small']);
  const cfg = ui.api.kept('airport:YQM');
  cfg.logo = { url: addresses.PICTURES + 'airports/yqm/logo.png?v=1', r2Key: 'airports/yqm/logo.png', position: 'center', maxHeight: 80, uploadedAt: 5 };
  ui.api.env.FIDS_USERS.m.set('airport:YQM', JSON.stringify(cfg));
  ui.choose('logo-size-2');
  assert.equal(await ui.line('logo-size', /^Saved/), 'Saved for the departures, arrivals, baggage, check-in and air traffic boards at Moncton (YQM). Screens change within 2 minutes.');
  const small = { ...cfg.logo, size: 'small' };
  const w = ui.api.writes().pop();
  assert.deepEqual([w.method, w.path, w.body], ['PUT', '/api/airport-config/YQM', { logo: small }], 'the logo as it is, with the size');
  const kept = ui.api.kept('airport:YQM');
  assert.deepEqual(kept.logo, small);
  assert.equal(kept.tickerMessage, 'stays', 'everything else the airport has is untouched');
  assert.equal(kept.logoSize, 'small', 'the row size is another thing');
  assert.equal(ui.$('logo-size-2').checked, true);
  ui.choose('logo-size-1');
  await ui.line('logo-size', /^Saved/);
  assert.equal(ui.api.kept('airport:YQM').logo.size, 'medium');
  // a logo from the library, or a file, keeps the size picked
  ui.click('logo-pick'); ui.click('logo-0');
  await ui.line('logo', /^Saved/);
  assert.equal(ui.api.writes().pop().body.logo.size, 'medium');
  const n = ui.$('logo-file'); n.files = [new File([PNG_BYTES], 'new.png', { type: 'image/png' })]; send(n, 'change');
  await ui.until(() => ui.api.writes().at(-1).method === 'POST', 'the upload');
  await ui.line('logo', /^Saved/);
  assert.equal(ui.api.kept('airport:YQM').logo.size, 'medium');
  assert.equal(ui.$('logo-size-1').checked, true);
  // no logo, no size to pick
  ui.click('logo-remove'); ui.click('answer-yes');
  await ui.line('logo', /^Removed/);
  assert.ok(!ui.has('logo-size-0'), 'no size without a logo');
});

test('Airport: a logo size that is not kept says so, and the choice shows what is kept', async () => {
  const ui = await open({ section: 'airport' });
  ui.api.breaks((m) => (m === 'PUT' ? { status: 500, error: 'x' } : null));
  ui.choose('logo-size-2');
  assert.equal(await ui.line('logo-size', /^Not saved/), 'Not saved: something went wrong on the server. Try again in a minute.');
  assert.equal(ui.$('logo-size-0').checked, true, 'still Large');
  assert.equal(ui.$('logo-size-2').checked, false);
  ui.api.breaks(null);
  // the logo was taken off in another tab: nothing is sent
  const cfg = ui.api.kept('airport:YQM'); delete cfg.logo;
  ui.api.env.FIDS_USERS.m.set('airport:YQM', JSON.stringify(cfg));
  const before = ui.api.writes().length;
  ui.choose('logo-size-1');
  assert.equal(await ui.line('logo-size', /^Not saved/), 'Not saved: it is not there any more. Reload the page.');
  assert.equal(ui.api.writes().length, before);
  assert.equal(ui.api.kept('airport:YQM').logo, undefined);
});

test('the server keeps only a logo size the boards know, and the rest of the logo as sent', async () => {
  const password = crypto.randomBytes(9).toString('hex');
  const api = await server(password);
  const { addresses } = make({});
  const token = await api.login('admin');
  const put = async (body) => {
    const r = await api.fetch(addresses.API + '/api/airport-config/YQM', { method: 'PUT', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    assert.equal(r.status, 200);
    return api.kept('airport:YQM').logo;
  };
  const url = addresses.PICTURES + 'media-library/logo.png';
  for (const size of ['small', 'medium', 'large']) assert.deepEqual(await put({ logo: { url, position: 'center', size } }), { url, position: 'center', size });
  for (const size of ['huge', '', 'SMALL', 70, null, { a: 1 }, ['small']]) assert.deepEqual(await put({ logo: { url, position: 'center', size } }), { url, position: 'center' }, JSON.stringify(size));
  assert.deepEqual(await put({ logo: { url, size: 'medium' } }), { url, size: 'medium' });
  assert.deepEqual(await put({ displayName: 'Moncton' }), { url, size: 'medium' }, 'a change to something else leaves the logo alone');
  assert.equal(await put({ logo: null }), null, 'and the logo still comes off');
  // a new file keeps the size, and only a size the boards know
  const upload = async () => {
    const r = await api.fetch(addresses.API + '/api/airport-config/YQM/logo', { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'image/png' }, body: PNG_BYTES });
    assert.equal(r.status, 200);
    return api.kept('airport:YQM').logo;
  };
  await put({ logo: { url, size: 'small' } });
  assert.equal((await upload()).size, 'small');
  const cfg = api.kept('airport:YQM'); cfg.logo.size = 'huge'; api.env.FIDS_USERS.m.set('airport:YQM', JSON.stringify(cfg));
  assert.ok(!('size' in (await upload())), 'a stored word that is not a size is not carried');
});

test('Airport: the four kinds of trouble are told apart, and only staff\'s own can be undone here', () => {
  const { words } = make({});
  const since = Date.parse('2026-12-01T10:00:00Z');
  const l = words.dockLists({ docked: ['SYD'], auto: ['KEF', 'YYZ'], autoInfo: { KEF: { state: 'error', since }, YYZ: { state: 'blocked', since } },
    watch: { DUB: { state: 'error', since }, YQM: { state: 'blocked', since, noAuto: 'second source' } }, partial: { LHR: { since, dirs: { arr: 1 } }, ZRH: { since } } });
  assert.deepEqual(l.staff.map((x) => x.code), ['SYD']);
  assert.deepEqual(l.itself.map((x) => x.code), ['KEF', 'YYZ']);
  assert.match(l.itself[0].words, /^Its own flight list is down since .*It comes back by itself/);
  assert.match(l.itself[1].words, /^Its own flight list is refusing us since /);
  assert.match(l.trouble[0].words, /goes into dry dock by itself\.$/);
  assert.match(l.trouble[1].words, /It stays on the boards: second source\.$/);
  assert.match(l.today[0].words, /Tomorrow's arrivals are missing/);
  assert.match(l.today[1].words, /Tomorrow's are missing/);
  // `partial`, `watch` and `autoInfo` are the server's own words.
  for (const word of ['partial', 'watch', 'autoInfo', 'noAuto']) assert.match(WORKER, new RegExp('\\b' + word + '\\b'));
});

test('Screens: add, change and remove one; the others stay', async () => {
  const ui = await open({ section: 'screens' });
  ui.click('add-screen');
  ui.click('save-screen');
  assert.match(ui.text('line-screen'), /six letters and numbers/);
  ui.type('screen-code', 'abc234'); ui.type('screen-name', 'Arrivals hall'); ui.click('save-screen');
  await ui.line('screens', /^Saved for screen Arrivals hall \(ABC234\)\. The TV changes within 2 minutes\.$/);
  assert.equal(ui.panels(), 0, 'the panel closes once it is saved');
  assert.deepEqual(ui.api.writes().pop().body, { name: 'Arrivals hall', airport: 'YQM', board: 'fids', gate: '' });
  ui.click('change-GATE44'); ui.type('screen-gate', 'b12'); ui.type('screen-name', 'Gate B12'); ui.click('save-screen');
  await ui.line('screens', /^Saved for screen Gate B12/);
  assert.equal(ui.api.kept('screens').screens.GATE44.gate, 'B12');
  ui.click('remove-ABC234');
  assert.equal(ui.api.writes().length, 2, 'it asks first');
  ui.click('answer-yes');
  await ui.line('screens', /^Removed Arrivals hall/);
  assert.deepEqual(Object.keys(ui.api.kept('screens').screens), ['GATE44']);
});

test('Media: rename, upload, a YouTube video and a playlist, and delete', async () => {
  const ui = await open({ section: 'media' });
  ui.click('item-film'); ui.type('item-name', 'Cabin tour'); ui.click('save-item');
  await ui.line('item', /^Saved: "Cabin tour"\. The gate screens take the change within about 5 minutes\.$/);
  assert.deepEqual(ui.api.writes().pop(), { ...ui.api.writes().pop(), method: 'PATCH', path: '/api/media-library/film', body: { label: 'Cabin tour' } });
  ui.key('Escape');

  const sentBefore = ui.api.writes().length;
  ui.click('add-youtube'); ui.type('youtube-address', 'https://www.youtube.com/playlist?list=PL123'); ui.type('youtube-name', 'Talk'); ui.click('add-it');
  assert.match(ui.text('line-youtube'), /not the address of a YouTube video or playlist/);
  // a mix is made for one viewer: no gate screen can play it, and the page says so
  ui.type('youtube-address', 'https://www.youtube.com/watch?list=RDabcDEF12345xyzQQ'); ui.click('add-it');
  assert.match(ui.text('line-youtube'), /a gate screen cannot play it/);
  await ui.settled();
  assert.equal(ui.api.writes().length, sentBefore, 'nothing was sent for either');
  ui.type('youtube-address', 'https://youtu.be/abcDEF12345?t=3'); ui.click('add-it');
  await ui.line('library', /^Added "Talk"/);
  assert.deepEqual(ui.api.writes().pop().body, { ytType: 'video', ytId: 'abcDEF12345', label: 'Talk' });
  // a whole playlist now plays on the gate screens, so it can be added
  ui.click('add-youtube'); ui.type('youtube-address', 'https://www.youtube.com/playlist?list=PLabcdefghij0123456789'); ui.type('youtube-name', 'Tour');
  ui.click('add-it');
  await ui.line('library', /^Added "Tour"/);
  assert.deepEqual(ui.api.writes().pop().body, { ytType: 'playlist', ytId: 'PLabcdefghij0123456789', label: 'Tour' });
  assert.ok(ui.api.kept('media-library').items.some((i) => i.ytType === 'playlist' && i.ytId === 'PLabcdefghij0123456789'));

  ui.click('add-file');
  const n = ui.$('file'); n.files = [new File([PNG_BYTES], 'winter_sale.png', { type: 'image/png' })]; send(n, 'change');
  ui.click('upload');
  await ui.line('library', /^Added "winter sale"/);
  assert.equal(ui.api.writes().pop().path, '/api/media-library/upload?label=winter%20sale&category=ads');

  ui.click('item-pic'); ui.click('delete-item'); ui.click('answer-yes');
  await ui.line('library', /^Deleted/);
  assert.ok(!ui.api.kept('media-library').items.some((i) => i.id === 'pic'));
  assert.deepEqual(ui.api.kept('media-assignments').airlines.PD.images.itemIds, [], 'it stops playing too');
});

test('Media: an ad goes on one airline, the others and their ways of playing stay', async () => {
  const ui = await open({ section: 'media' });
  const before = ui.api.kept('media-assignments').airlines;
  ui.click('ads-PD'); ui.click('add-ads');
  assert.ok(ui.has('ad-list'), 'a playlist is offered: the gate screens play it as a playlist');
  assert.ok(!ui.has('ad-pic'), 'what plays already is not offered again');
  ui.choose('ad-film'); ui.click('ads-go');
  assert.match(await ui.line('ads', /^Saved/), /^Saved for the gate screens of Porter \(PD\) at every airport\. The gate screens take the change within about 5 minutes\.$/);
  const now = ui.api.kept('media-assignments').airlines;
  assert.deepEqual(now.AC, before.AC);
  assert.deepEqual(now.PD.videos, { mode: 'rotate', itemIds: ['film'], primaryId: 'film' });
  assert.deepEqual(now.PD.images, before.PD.images);
  ui.click('ads-PD'); ui.click('ads-AC'); ui.click('ad-off-0'); ui.click('answer-yes');
  await ui.line('ads', /^Taken off/);
  assert.deepEqual(ui.api.kept('media-assignments').airlines.AC, { videos: { mode: 'rotate', itemIds: [], primaryId: null }, images: before.AC.images });
});

test('Media: one ad only, the main ad and the order are saved for one list of one airline, and nothing else', async () => {
  const ui = await open({ section: 'media' });
  // Porter: two videos (a file and a playlist), one picture
  ui.click('ads-PD'); ui.click('add-ads'); ui.choose('ad-film'); ui.choose('ad-list'); ui.click('ads-go');
  await ui.line('ads', /^Saved/);
  const before = ui.api.kept('media-assignments').airlines;
  assert.deepEqual(before.PD.videos, { mode: 'rotate', itemIds: ['film', 'list'], primaryId: 'film' });
  assert.match(ui.words(), /They take turns, in this order, from the main ad\./);
  assert.ok(!ui.has('ad-main-0') && ui.has('ad-main-1'), 'the first is the main ad, the other can be made it');
  assert.ok(!ui.has('ad-up-0') && ui.has('ad-down-0') && ui.has('ad-up-1') && !ui.has('ad-down-1'), 'moves only where there is somewhere to go');

  // one ad only, for the videos alone
  ui.choose('ads-mode-videos-1');
  assert.match(await ui.line('ads', /^One ad only/), /^One ad only for the videos of Porter \(PD\)\. The gate screens take the change within about 5 minutes\.$/);
  let now = ui.api.kept('media-assignments').airlines;
  assert.deepEqual(now.PD.videos, { mode: 'single', itemIds: ['film', 'list'], primaryId: 'film' });
  assert.deepEqual(now.PD.images, before.PD.images, 'the pictures keep their way');
  assert.deepEqual(now.AC, before.AC, 'another airline is untouched');
  assert.equal(ui.$('ads-mode-videos-1').checked, true, 'the page shows what was kept');
  assert.match(ui.words(), /Only the main ad plays\./);
  // v24285 — the others fold away, easy to open again; no order while one plays
  assert.ok(!ui.has('ad-main-1') && !ui.has('ad-up-1') && !ui.has('ad-down-0'), 'folded, and no order to set');
  assert.equal(ui.text('ads-others-videos'), 'Show the others (1)');
  ui.click('ads-others-videos');
  assert.equal(ui.text('ads-others-videos'), 'Fold the others away');

  // the playlist becomes the main ad
  ui.click('ad-main-1');
  assert.match(await ui.line('ads', /main ad/), /^"A playlist" is the main ad of Porter \(PD\)\./);
  now = ui.api.kept('media-assignments').airlines;
  assert.deepEqual(now.PD.videos, { mode: 'single', itemIds: ['film', 'list'], primaryId: 'list' });
  assert.ok(ui.has('ad-main-0') && !ui.has('ad-main-1'));

  // taking turns again, and moves up: the order is the list itself
  ui.choose('ads-mode-videos-0');
  assert.match(await ui.line('ads', /^Take turns/), /^Take turns for the videos of Porter \(PD\)\./);
  ui.click('ad-up-1');
  assert.match(await ui.line('ads', /^Moved/), /^Moved "A playlist" up for Porter \(PD\)\./);
  now = ui.api.kept('media-assignments').airlines;
  assert.deepEqual(now.PD.videos, { mode: 'rotate', itemIds: ['list', 'film'], primaryId: 'list' });
  ui.click('ad-down-0');
  await ui.line('ads', /^Moved "A playlist" down/);
  assert.deepEqual(ui.api.kept('media-assignments').airlines.PD.videos.itemIds, ['film', 'list']);

  // every one of these read the list first and sent the whole of it
  for (const w of ui.api.writes().filter((x) => x.path === '/api/media-assignments')) {
    assert.equal(w.method, 'PUT');
    assert.deepEqual(Object.keys(w.body.airlines).sort(), ['AC', 'PD']);
  }
});

test('Media: a way of playing that is not saved goes back to the one the server has', async () => {
  const ui = await open({ section: 'media' });
  ui.click('ads-AC');
  assert.ok(!ui.has('ads-mode-videos-0'), 'v24285 — one video only: no way of playing to pick');
  ui.click('ads-PD'); ui.click('add-ads'); ui.choose('ad-film'); ui.choose('ad-list'); ui.click('ads-go');
  await ui.line('ads', /^Saved/);
  assert.equal(ui.$('ads-mode-videos-0').checked, true, 'two videos take turns');
  // a main ad or a move that fails leaves the list as it was
  ui.api.breaks((m, p) => (m === 'PUT' && p === '/api/media-assignments' ? 'offline' : null));
  ui.click('ad-up-1');
  assert.match(await ui.line('ads', /^Not saved/), /^Not saved: cannot reach the server/);
  ui.click('ad-main-1');
  assert.match(await ui.line('ads', /^Not saved/), /^Not saved: cannot reach the server/);
  assert.deepEqual(ui.api.kept('media-assignments').airlines.PD.videos, { mode: 'rotate', itemIds: ['film', 'list'], primaryId: 'film' });
  assert.ok(ui.has('ad-up-1') && ui.has('ad-main-1') && !ui.has('ad-main-0'), 'the page still shows the film first, as the main ad');
  // a way of playing that fails goes back to the one the server has
  ui.api.breaks((m, p) => (m === 'PUT' && p === '/api/media-assignments' ? { status: 500, error: 'x' } : null));
  ui.choose('ads-mode-videos-1');
  assert.match(await ui.line('ads', /^Not saved: something/), /^Not saved: something went wrong on the server/);
  assert.equal(ui.$('ads-mode-videos-0').checked, true, 'back to Take turns');
  assert.equal(ui.$('ads-mode-videos-1').checked, false);
  assert.equal(ui.api.kept('media-assignments').airlines.PD.videos.mode, 'rotate', 'and the server still has it');
});

test('Media: time on screen and loop are saved on the item, checked first, and an empty time is the usual', async () => {
  const ui = await open({ section: 'media' });
  ui.click('item-film');
  assert.equal(ui.$('item-seconds').value, '', 'no time of its own yet');
  assert.equal(ui.$('item-loop-0').checked, true, 'a video loops unless told not to');
  // a time out of range is refused here, and nothing is sent
  const sent = ui.api.writes().length;
  for (const bad of ['2', '601', 'ten', '8.5']) {
    ui.type('item-seconds', bad); ui.click('save-item');
    assert.match(ui.text('line-item'), /^Give a number of seconds from 3 to 600/, bad);
  }
  await ui.settled();
  assert.equal(ui.api.writes().length, sent);
  // v24285 — one Save for the whole window
  ui.type('item-seconds', '8'); ui.click('save-item');
  assert.match(await ui.line('item', /^Saved/), /^Saved: "Film"\. The gate screens take the change within about 5 minutes\.$/);
  assert.deepEqual(ui.api.writes().pop().body, { playback: { duration: 8 } });
  let film = ui.api.kept('media-library').items.find((i) => i.id === 'film');
  assert.deepEqual(film.playback, { duration: 8 });
  assert.equal(film.label, 'Film', 'the name is untouched');
  // played once, a single video ends at its own end: no time to set, and the one kept is left alone
  ui.choose('item-loop-1');
  assert.ok(!ui.has('item-seconds'), 'no time for a video played once');
  ui.click('save-item');
  await ui.until(() => ui.api.writes().length === sent + 2, 'the second save');
  assert.deepEqual(ui.api.writes().pop().body, { playback: { loop: false } });
  await ui.line('item', /^Saved/);
  assert.deepEqual(ui.api.kept('media-library').items.find((i) => i.id === 'film').playback, { duration: 8, loop: false });
  // back to the usual time, looping
  ui.choose('item-loop-0'); ui.type('item-seconds', ''); ui.click('save-item');
  await ui.until(() => ui.api.writes().length === sent + 3, 'the third save');
  assert.deepEqual(ui.api.writes().pop().body, { playback: { duration: null, loop: true } });
  await ui.line('item', /^Saved/);
  film = ui.api.kept('media-library').items.find((i) => i.id === 'film');
  assert.deepEqual(film.playback, { loop: true });
  ui.key('Escape');
  // a picture has a time and no loop; the time the old menu wrote ("30s") reads as 30
  ui.api.env.FIDS_USERS.m.set('media-library', JSON.stringify({ ...ui.api.kept('media-library'), items: ui.api.kept('media-library').items.map((i) => (i.id === 'pic' ? { ...i, playback: { duration: '30s' } } : i)) }));
  ui.page.tuning.writeGapMs = 0;
  ui.click('nav-look'); ui.click('nav-media'); await ui.until(() => ui.has('item-pic'), 'the library');
  ui.click('item-pic');
  assert.ok(!ui.has('item-loop-0'), 'no loop for a picture');
  ui.type('item-seconds', '12'); ui.click('save-item');
  await ui.line('item', /^Saved/);
  assert.deepEqual(ui.api.writes().pop().body, { playback: { duration: 12 } });
  // a save the server refuses leaves the item as it was
  ui.api.breaks((m) => (m === 'PATCH' ? { status: 400, error: 'duration must be 3 to 600 seconds' } : null));
  ui.type('item-seconds', '20'); ui.click('save-item');
  assert.match(await ui.line('item', /not saved/i), /^Not saved: the server refused it \(duration must be 3 to 600 seconds\)/);
  assert.equal(ui.api.kept('media-library').items.find((i) => i.id === 'pic').playback.duration, 12);
});

test('Media: an ad can be kept to the flights to some cities, saved on the item alone, and the airline list says so', async () => {
  const ui = await open({ section: 'media', more: (put) => {
    put('media-library', { items: [{ id: 'film', type: 'video', category: 'ads', source: 'youtube', ytType: 'video', ytId: 'abcDEF12345', label: 'Film', uploadedAt: 4, playback: { duration: 30, loop: false } }] });
  } });
  const film = () => ui.api.kept('media-library').items.find((i) => i.id === 'film');
  const add = (words) => { send(ui.$('flights-find'), 'click'); ui.type('flights-find', words); ui.key('Enter', ui.$('flights-find')); };
  ui.click('ads-AC');
  assert.doesNotMatch(ui.words(), /Only on flights/);
  ui.click('item-film');
  assert.match(ui.text('item-flights-part'), /^Which flights.*Every flight of the airline.*Only flights to these cities/);
  assert.equal(ui.$('item-flights-0').checked, true, 'every flight, until told otherwise');
  assert.ok(!ui.has('flights-find'), 'no cities to pick yet');

  // only some cities, and none picked: it says what is missing, and nothing goes
  ui.choose('item-flights-1');
  assert.ok(ui.has('flights-find'));
  assert.equal(ui.$('flights-find').getAttribute('aria-label'), 'Add a city');
  ui.click('save-item');
  assert.equal(ui.text('line-item'), 'Not saved: no city is picked. Add one, or choose "Every flight of the airline".');
  await ui.settled();
  assert.deepEqual(ui.api.writes(), []);

  // a city by its name or its code, shown by both; one no board of ours runs at, by its code
  add('monc');
  assert.match(ui.text('item-flights-part'), /Moncton \(YQM\)/);
  assert.equal(ui.$('flight-off-YQM').getAttribute('aria-label'), 'Remove Moncton (YQM)');
  assert.equal(ui.text('line-item'), '', 'the warning goes with the pick');
  add('yhz'); add('cun');
  assert.ok(ui.has('flight-off-YHZ') && ui.has('flight-off-CUN'));
  ui.click('flight-off-YHZ');
  assert.ok(!ui.has('flight-off-YHZ'));
  ui.click('save-item');
  assert.equal(await ui.line('item', /^Saved/), 'Saved: "Film". The gate screens take the change within about 5 minutes.');
  assert.deepEqual(ui.api.writes().map((w) => [w.method, w.path, w.body]), [['PATCH', '/api/media-library/film', { playback: { to: ['YQM', 'CUN'] } }]]);
  assert.deepEqual(film().playback, { duration: 30, loop: false, to: ['YQM', 'CUN'] }, 'its time and its loop are untouched');
  // looping, with a time, saved with the rest, and the cities as they are
  ui.choose('item-loop-0'); ui.type('item-seconds', '45'); ui.click('save-item');
  await ui.until(() => ui.api.writes().length === 2, 'the second save');
  await ui.line('item', /^Saved/);
  assert.deepEqual(ui.api.writes().pop().body, { playback: { duration: 45, loop: true } });
  assert.deepEqual(film().playback, { duration: 45, loop: true, to: ['YQM', 'CUN'] });
  ui.key('Escape');
  assert.match(ui.words(), /Film.*Loops, on screen 45 seconds, then to the end of the video under way\. Only on flights to Moncton \(YQM\), CUN\./, 'the airline list');

  // opened again it stands as saved; a city taken off and put back is no change
  ui.click('item-film');
  assert.equal(ui.$('item-flights-1').checked, true);
  assert.equal(leaving(ui), false);
  ui.click('flight-off-YQM'); assert.equal(leaving(ui), true);
  add('yqm'); assert.equal(leaving(ui), false);
  // the last city taken off is not every flight
  ui.click('flight-off-YQM'); ui.click('flight-off-CUN'); ui.click('save-item');
  assert.match(ui.text('line-item'), /^Not saved: no city is picked/);
  assert.deepEqual(film().playback.to, ['YQM', 'CUN']);
  // every flight again takes it off the item
  ui.choose('item-flights-0'); ui.click('save-item');
  await ui.until(() => ui.api.writes().length === 3, 'the third save');
  await ui.line('item', /^Saved/);
  assert.deepEqual(ui.api.writes().pop().body, { playback: { to: null } });
  assert.deepEqual(film().playback, { duration: 45, loop: true });

  // a server that answers without keeping it is no save
  ui.api.breaks((m) => (m === 'PATCH' ? { status: 200, body: { success: true, item: { id: 'film', playback: {} } } } : null));
  ui.choose('item-flights-1'); add('yqm'); ui.click('save-item');
  assert.equal(await ui.line('item', /^Not saved: the server/), 'Not saved: the server answered, but it did not keep this change. Try again.');
  // more cities than the server takes
  ui.api.breaks(null);
  const sent = ui.api.writes().length, { lists } = make({});
  assert.equal(lists.AD_CITIES_MOST, Number(/MEDIA_CITIES_MAX = (\d+)/.exec(WORKER)[1]), 'the limit is the one of the server');
  const more = lists.AIRPORTS.map((a) => a[0]).filter((c) => c !== 'YQM').slice(0, lists.AD_CITIES_MOST);
  more.forEach(add);
  ui.click('save-item');
  assert.equal(ui.text('line-item'), 'Not saved: that is 21 cities. Pick 20 at most.');
  await ui.settled();
  assert.equal(ui.api.writes().length, sent);
});

test('Media: the words of an ad kept to some flights, as a gate screen reads its list', () => {
  const { words } = make({});
  const pic = (playback) => ({ id: 'x', type: 'image', playback });
  assert.equal(words.playWords(pic()), 'On screen the usual 22 seconds');
  assert.equal(words.playWords(pic({ to: [] })), 'On screen the usual 22 seconds');
  assert.equal(words.playWords(pic({ duration: 8, to: ['YQM'] })), 'On screen 8 seconds. Only on flights to Moncton (YQM)');
  assert.equal(words.playWords(pic({ to: ['yqm', 'YQM', 7, 'Moncton', 'YHZ'] })), 'On screen the usual 22 seconds. Only on flights to Moncton (YQM), Halifax (YHZ)');
  for (const junk of ['YQM', 7, {}, [null, 'x']]) assert.equal(words.adCities(pic({ to: junk })).length, 0, JSON.stringify(junk));
});

test('Media: one ad only whose main ad is for some flights: the hint says what plays on the others', async () => {
  const ui = await open({ section: 'look' });
  const lib = ui.api.kept('media-library');
  ui.api.env.FIDS_USERS.m.set('media-library', JSON.stringify({ ...lib, items: lib.items.map((i) => (i.id === 'pic' ? { ...i, playback: { to: ['YQM'] } } : i)) }));
  const ads = ui.api.kept('media-assignments');
  ads.airlines.AC.images = { mode: 'single', itemIds: ['pic', 'bad'], primaryId: 'pic' };
  ui.api.env.FIDS_USERS.m.set('media-assignments', JSON.stringify(ads));
  ui.click('nav-media'); await ui.until(() => ui.has('ads-AC'), 'the ads');
  ui.click('ads-AC');
  assert.match(ui.words(), /Only the main ad plays\. On a flight it is not for, the first ad for that flight plays instead\./);
  await ui.settled();
});

test('Media: "indefinite", the old menu\'s stay until the next flight, is the usual 22 seconds, as on the gate screens', () => {
  const { words } = make({});
  const t = (duration) => words.adSeconds({ playback: { duration } });
  assert.equal(t('indefinite'), 0, 'an Air Canada picture still carries it: the usual, never 10 minutes');
  assert.equal(t('Indefinite'), 0);
  assert.equal(t('30s'), 30); assert.equal(t(600), 600); assert.equal(t('600s'), 600); assert.equal(t(''), 0);
});

test('Media: the star sits where the gate screens play from, never on an ad gone from the library', async () => {
  const ui = await open({ section: 'look' });
  ui.api.env.FIDS_USERS.m.set('media-assignments', JSON.stringify({ airlines: { PD: { videos: { mode: 'single', itemIds: ['gone', 'film'], primaryId: 'gone' }, images: { mode: 'rotate', itemIds: [] } } } }));
  ui.click('nav-media'); await ui.until(() => ui.has('ads-PD'), 'the ads');
  ui.click('ads-PD');
  assert.match(ui.words(), /Film\s*★ Main ad/, 'the gate screens play Film, so Film has the star');
  assert.doesNotMatch(ui.words(), /Not in the library any more/, 'one ad only: the others are folded away');
  ui.click('ads-others-videos');
  assert.match(ui.words(), /Not in the library any more/);
  assert.ok(!ui.has('ad-main-0'), 'an ad gone from the library cannot be made the main ad');
  assert.ok(!ui.has('ad-main-1'), 'Film is the main ad already');
  await ui.settled();
});

test('Videos at the gates: first on Media, for the airport at the top, saved like its other choices, one field', async () => {
  const ui = await open({ section: 'media' });
  await ui.until(() => ui.has('card-videos'), 'the card');
  const titles = [...walk(ui.$('main'))].filter((n) => n instanceof Element && n.tagName === 'h2').map((n) => n.textContent);
  assert.deepEqual(titles.slice(0, 2), ['Videos at the gates', 'Ads by airline'], 'above the ads');
  // the choice is of one airport: only the ads are said to be the same at every airport
  assert.ok(!/The same at every airport/.test(ui.words()), 'not said of the whole page');
  assert.match(ui.words(), /the gate screens of that airline, at every airport/);
  const group = [...walk(ui.$('card-videos'))].find((n) => n instanceof Element && n.getAttribute('role') === 'radiogroup');
  assert.equal(group.getAttribute('aria-label'), 'How often a video plays');
  assert.deepEqual([...walk(group)].filter((n) => n instanceof Element && n.tagName === 'label').map((n) => n.textContent),
    ['Every round', 'One every 10 minutes', 'One every 15 minutes (usual)', 'One every 30 minutes', 'One an hour', 'No videos']);
  assert.equal(ui.text('card-videos'), 'Videos at the gatesHow often a video plays' + group.textContent + 'On each gate screen of Moncton. Pictures and the other pages play in between.');
  assert.equal(ui.$('videos-2').checked, true, 'nothing chosen yet: the usual');
  ui.choose('videos-5');
  await ui.settled();
  assert.deepEqual(ui.api.writes(), [], 'a pick sends nothing');
  ui.click('save-videos');
  assert.equal(await ui.line('videos', /^Saved/), 'Saved for the gate screens at Moncton (YQM). Screens change within 2 minutes.');
  assert.deepEqual(ui.api.writes().map((w) => [w.method, w.path, w.body]), [['PUT', '/api/airport-config/YQM', { videoEvery: 'off' }]]);
  const kept = ui.api.kept('airport:YQM');
  assert.equal(kept.videoEvery, 'off');
  assert.equal(kept.logoSize, 'small', 'the rest of the airport stays');
  // back to the usual is an empty value, as with the other choices
  ui.choose('videos-2'); ui.click('save-videos');
  await ui.until(() => ui.api.kept('airport:YQM').videoEvery === '', 'the usual again');
  await ui.settled();
  // another airport has its own
  send(ui.$('airport'), 'click'); ui.type('airport', 'YHZ'); ui.key('Enter', ui.$('airport'));
  await ui.until(() => ui.has('card-videos') && /On each gate screen of Halifax/.test(ui.text('card-videos')), 'the card of Halifax');
  ui.choose('videos-4'); ui.click('save-videos');
  await ui.until(() => (ui.api.kept('airport:YHZ') || {}).videoEvery === '60', 'Halifax');
  assert.equal(ui.api.kept('airport:YQM').videoEvery, '');
  // nowhere else on the page
  for (const s of ['look', 'screens', 'airport']) { ui.click('nav-' + s); await ui.settled(40); assert.ok(!/Videos at the gates/.test(ui.words()), s); }
});

test('Videos at the gates: a User sees it and cannot change it; a refusal says why', async () => {
  const user = await open({ who: 'lobby', section: 'media', more: (put) => put('airport:YQM', { videoEvery: '60' }) });
  await user.until(() => user.has('card-videos'), 'the card');
  for (let i = 0; i < 6; i++) assert.equal(user.$('videos-' + i).disabled, true);
  assert.equal(user.$('videos-4').checked, true, 'what the airport has');
  assert.ok(!user.has('save-videos'));
  const ui = await open({ section: 'media' });
  await ui.until(() => ui.has('card-videos'), 'the card');
  ui.api.breaks((m, p) => (m === 'PUT' && p === '/api/airport-config/YQM' ? 'offline' : null));
  ui.choose('videos-0'); ui.click('save-videos');
  assert.match(await ui.line('videos', /^Not saved/), /cannot reach the server/);
  assert.equal(ui.$('videos-0').checked, true, 'the pick is kept to try again');
});

test('the server keeps how often a video plays as one of its values, refuses any other in a plain sentence, and answers it', async () => {
  const ui = await open({ who: 'yqm.manager', more: MANAGERS }), API = ui.page.addresses.API;
  const put = async (who, code, body) => {
    const token = await ui.api.login(who, ui.password);
    const r = await ui.api.fetch(API + '/api/airport-config/' + code, { method: 'PUT', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { status: r.status, json: await r.json() };
  };
  for (const v of ['always', '10', '15', '30', '60', 'off', '']) {
    const r = await put('yqm.manager', 'YQM', { videoEvery: v });
    assert.equal(r.status, 200, v);
    assert.equal(r.json.config.videoEvery, v, 'answered with the rest of the record');
  }
  await put('admin', 'YQM', { videoEvery: '30' });
  for (const bad of ['5', '15 ', 'OFF', 15, 0, null, true, ['off'], { every: 10 }, '<b>off</b>']) {
    for (const who of ['admin', 'yqm.manager']) {
      const r = await put(who, 'YQM', { videoEvery: bad, logoSize: 'large' });
      assert.equal(r.status, 400, JSON.stringify(bad));
      assert.equal(r.json.error, 'Pick how often a video plays at the gates: every round, every 10, 15, 30 or 60 minutes, or no videos');
    }
  }
  assert.equal(ui.api.kept('airport:YQM').videoEvery, '30', 'what was there stays');
  assert.equal(ui.api.kept('airport:YQM').logoSize, 'small', 'and nothing sent with it is kept');
  assert.equal((await put('yqm.manager', 'YHZ', { videoEvery: 'off' })).status, 403, 'another airport');
  assert.equal((await put('lobby', 'YQM', { videoEvery: 'off' })).status, 403, 'a User');
  // a screen reads it with the record it reads already
  const r = await ui.api.fetch(API + '/api/airport-config/YQM', {});
  assert.equal((await r.json()).videoEvery, '30');
});

test('Media: only an Admin has the ad controls', async () => {
  const ui = await open({ who: 'desk', section: 'media', more: (put) => put('media-assignments', { airlines: {
    AC: { videos: { mode: 'rotate', itemIds: ['film', 'list'], primaryId: 'film' }, images: { mode: 'single', itemIds: ['pic', 'bad'], primaryId: 'pic' } } } }) });
  ui.click('ads-AC');
  for (const id of ['add-ads', 'ad-off-0', 'ad-main-0', 'ad-main-1', 'ad-up-1', 'ad-down-0']) assert.ok(!ui.has(id), id);
  assert.equal(ui.$('ads-mode-videos-0').disabled, true, 'the way of playing is shown, not offered');
  assert.equal(ui.$('ads-mode-images-1').checked, true, 'Air Canada pictures: one ad only');
  assert.match(ui.words(), /★ Main ad/);
  ui.click('item-film');
  assert.equal(ui.$('item-seconds').disabled, true);
  assert.ok(!ui.has('save-item'));
  assert.equal(ui.$('item-flights-0').disabled, true, 'which flights: shown, not offered');
  assert.equal(ui.$('item-fit-0').disabled, true, 'how it sits in its place: shown, not offered');
  await ui.settled();
  assert.deepEqual(ui.api.writes(), []);
});

test('Media: without an Admin the cities of an ad are named, and cannot be changed', async () => {
  for (const who of ['desk', 'lobby']) {
    const ui = await open({ who, section: 'media', more: (put) => put('media-library', { items: [{ id: 'pic', type: 'image', category: 'ads', source: 'upload', url: make({}).addresses.PICTURES + 'media-library/pic.png', label: 'Beach', playback: { to: ['YQM'] } }] }) });
    ui.click('item-pic');
    assert.equal(ui.$('item-flights-1').checked, true, who);
    for (const id of ['item-flights-0', 'item-flights-1']) assert.equal(ui.$(id).disabled, true, who + ' ' + id);
    assert.match(ui.text('item-flights-part'), /Moncton \(YQM\)/);
    for (const id of ['flights-find', 'flight-off-YQM', 'save-flights']) assert.ok(!ui.has(id), who + ' ' + id);
    // and the server refuses them whatever the page shows
    const token = await ui.api.login(who, ui.password);
    const r = await ui.api.fetch(make({}).addresses.API + '/api/media-library/pic', { method: 'PATCH', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify({ playback: { to: null } }) });
    assert.equal(r.status, 403, who);
    assert.deepEqual(ui.api.kept('media-library').items[0].playback, { to: ['YQM'] });
  }
});

test('Media: the server keeps the cities of an ad as codes, refuses anything else, and hands them to the gate screens', async () => {
  const ui = await open({ section: 'media' });
  const token = await ui.api.login('admin', ui.password), API = make({}).addresses.API;
  const patch = async (body) => { const r = await ui.api.fetch(API + '/api/media-library/film', { method: 'PATCH', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, json: await r.json() }; };
  const film = () => ui.api.kept('media-library').items.find((i) => i.id === 'film');
  const codes = (n) => Array.from({ length: n }, (_, i) => 'Y' + String.fromCharCode(65 + Math.floor(i / 26)) + String.fromCharCode(65 + (i % 26)));

  // taken: trimmed, in capitals, each once
  let r = await patch({ playback: { to: [' yqm ', 'YFC', 'YQM', 'yfc'], duration: 30 } });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.item.playback, { duration: 30, to: ['YQM', 'YFC'] });
  assert.deepEqual(film().playback, { duration: 30, to: ['YQM', 'YFC'] });
  // the public answer the gate screens read has them, with no sign-in
  const open1 = await (await ui.api.fetch(API + '/api/media-library')).json();
  assert.deepEqual(open1.items.find((i) => i.id === 'film').playback, { duration: 30, to: ['YQM', 'YFC'] });

  // a change that does not name them leaves them (a name, a kind, a time, a loop)
  for (const body of [{ label: 'Film two' }, { category: 'ads' }, { playback: {} }, { playback: { loop: false, duration: 45 } }]) {
    assert.equal((await patch(body)).status, 200);
    assert.deepEqual(film().playback.to, ['YQM', 'YFC'], JSON.stringify(body));
  }
  // refused with the reason, and nothing of that change is kept
  const before = JSON.stringify(ui.api.kept('media-library'));
  for (const bad of ['YQM', '', 7, true, false, {}, ['Moncton'], ['YQ'], ['CYQM'], ['Y1M'], [''], [null], [7], ['YQM', 'x'], [['YQM']], codes(21)]) {
    r = await patch({ label: 'Other', playback: { to: bad, duration: 60 } });
    assert.equal(r.status, 400, JSON.stringify(bad));
    assert.match(r.json.error, /^to must be (a list of three-letter airport codes, like YQM|20 airports at most)$/, JSON.stringify(bad));
    assert.equal(JSON.stringify(ui.api.kept('media-library')), before, JSON.stringify(bad));
  }
  // twenty is the most, counted once each
  r = await patch({ playback: { to: codes(20).concat(codes(5)) } });
  assert.equal(r.status, 200);
  assert.deepEqual(film().playback.to, codes(20));
  // none, or an empty list, takes them off: every flight again
  for (const none of [null, []]) {
    await patch({ playback: { to: ['YQM'] } });
    assert.deepEqual(film().playback.to, ['YQM']);
    assert.equal((await patch({ playback: { to: none } })).status, 200);
    assert.deepEqual(film().playback, { duration: 45, loop: false }, JSON.stringify(none));
  }
  // the time and the loop are still checked beside them
  assert.match((await patch({ playback: { to: ['YQM'], duration: 2 } })).json.error, /seconds/);
  assert.match((await patch({ playback: { to: ['YQM'], loop: 1 } })).json.error, /true or false/);
  assert.equal(film().playback.to, undefined);
});

test('Media: the server keeps only what a gate screen can play', async () => {
  const ui = await open({ section: 'media' });
  const token = await ui.api.login('admin', ui.password);
  const { addresses } = make({});
  const at = (p) => addresses.API + p;
  const patch = async (body) => { const r = await ui.api.fetch(at('/api/media-library/film'), { method: 'PATCH', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, json: await r.json() }; };
  for (const bad of [{ duration: 2 }, { duration: 601 }, { duration: 'ten' }, { duration: '1000s' }, { duration: true }, { loop: 'yes' }, { loop: 1 }]) {
    const r = await patch({ playback: bad });
    assert.equal(r.status, 400, JSON.stringify(bad));
    assert.match(r.json.error, /seconds|true or false/);
  }
  assert.equal(ui.api.kept('media-library').items.find((i) => i.id === 'film').playback, undefined, 'nothing refused was kept');
  for (const [sent, kept] of [[{ duration: '30s' }, { duration: '30s' }], [{ duration: 'Indefinite' }, { duration: 'indefinite' }], [{ duration: 45, loop: false }, { duration: 45, loop: false }], [{ duration: '', loop: null }, {}]]) {
    const r = await patch({ playback: sent });
    assert.equal(r.status, 200, JSON.stringify(sent));
    assert.deepEqual(ui.api.kept('media-library').items.find((i) => i.id === 'film').playback, kept, JSON.stringify(sent));
  }
  // the lists: a way of playing is single or rotate, the ids are ids
  const put = async (airlines) => { const r = await ui.api.fetch(at('/api/media-assignments'), { method: 'PUT', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify({ airlines }) }); return { status: r.status, json: await r.json() }; };
  const r = await put({ AC: { videos: { mode: 'primary', itemIds: ['film', 7, null, 'list'], primaryId: 'list', note: 'kept' }, images: { mode: 'single', itemIds: ['pic'], primaryId: 9 } }, WS: 'left alone' });
  assert.equal(r.status, 200);
  assert.deepEqual(ui.api.kept('media-assignments').airlines, {
    AC: { videos: { mode: 'rotate', itemIds: ['film', 'list'], primaryId: 'list', note: 'kept' }, images: { mode: 'single', itemIds: ['pic'], primaryId: null } },
    WS: 'left alone'
  });
});

test('People: a role and a removal are read back before the page says so; your own row has no controls', async () => {
  const ui = await open({ section: 'people' });
  for (const id of ['role-admin', 'remove-person-admin']) assert.ok(!ui.has(id), id);
  // v24285 — the role is a word, with one Change: a window for the role and the airports
  assert.equal(ui.text('role-word-lobby'), 'User');
  ui.click('role-lobby'); ui.choose('role-of-lobby-1'); ui.click('save-role');
  await ui.line('people', /^Saved: .* is a Manager/);
  assert.equal(ui.panels(), 0, 'the window closes once it is saved');
  assert.equal(ui.text('role-word-lobby'), 'Manager');
  assert.deepEqual(ui.api.writes().pop().body, { role: 'operator' });
  assert.equal(ui.api.kept('user:lobby').role, 'operator');
  ui.click('remove-person-desk'); ui.click('answer-yes');
  await ui.line('people', /^Removed Desk/);
  assert.equal(ui.api.kept('user:desk'), null);
  // The server says "done" whether or not it was: the list decides.
  ui.api.breaks((m) => (m === 'DELETE' ? { status: 200, body: { success: true } } : null));
  ui.click('remove-person-lobby'); ui.click('answer-yes');
  await ui.line('people', /^Not saved/);
});

test('People: the words say what the server does now, and a Manager is not a User', async () => {
  const ui = await open({ section: 'people' });
  assert.match(ui.words(), /Admin: everything\. Manager: their airports\. User: can only look\./);
  ui.click('role-lobby'); ui.choose('role-of-lobby-1'); ui.click('save-role');
  assert.equal(await ui.line('people', /^Saved/), 'Saved: ' + NASTY + ' is a Manager. It applies from the next thing they do, within about a minute.');
  ui.click('remove-person-desk');
  assert.match([...walk(ui.$('layers'))].map((n) => (n instanceof Text ? n.data : '')).join(' '), /a sign-in they have open stops at once/);
  ui.click('answer-yes');
  assert.equal(await ui.line('people', /^Removed/), 'Removed Desk. If they were signed in, that has stopped.');
  assert.doesNotMatch(PAGE, /24 hours/);
  // the last Admin
  ui.api.breaks((m) => (m === 'DELETE' ? { status: 409, error: 'last admin' } : null));
  ui.click('remove-person-lobby'); ui.click('answer-yes');
  assert.equal(await ui.line('people', /^Not saved/), 'Not saved: this is the last Admin, so it cannot be removed.');
});

test('People: adding someone, checked before it is sent, refused words in plain words', async () => {
  const ui = await open({ section: 'people' });
  ui.click('add-person');
  ui.type('person-name', 'Gate.Desk');
  assert.equal(ui.$('person-name').value, 'gate.desk', 'small letters as it is typed');
  ui.type('person-shown', 'Gate desk');
  assert.ok(ui.$('person-role-2').checked, 'a User unless picked');
  for (const [a, b, line] of [['short', 'short', /10 characters or more/], [' with an edge ', ' with an edge ', /cannot start or end with a space/], ['long enough 1', 'long enough 2', /are not the same/]]) {
    ui.type('pass-1', a); ui.type('pass-2', b); ui.click('save-person');
    assert.match(ui.text('line-person'), line);
  }
  ui.type('person-name', 'no spaces here'); ui.click('save-person');
  assert.match(ui.text('line-person'), /^A user name is/);
  assert.deepEqual(ui.api.writes(), [], 'nothing is sent before it is right');
  // Show, and Make one for me
  ui.type('person-name', 'gate.desk');
  assert.equal(ui.$('pass-1').getAttribute('type'), 'password');
  ui.click('pass-make');
  const made = ui.$('pass-1').value;
  assert.match(made, /^[a-km-zA-HJ-NP-Z2-9]{4}(-[a-km-zA-HJ-NP-Z2-9]{4}){3}$/);
  assert.ok(!ui.has('pass-2'), 'v24285 — a password that is shown needs no second box');
  assert.equal(ui.$('pass-1').getAttribute('type'), 'text', 'a password made here is shown, to be copied');
  ui.click('save-person');
  assert.equal(await ui.line('people', /^Added/), 'Added Gate desk as a User. They sign in as gate.desk.');
  assert.equal(ui.panels(), 0);
  assert.deepEqual(ui.api.writes().pop().body, { username: 'gate.desk', displayName: 'Gate desk', role: 'viewer', password: made });
  assert.equal(ui.api.kept('user:gate.desk').role, 'viewer');
  assert.ok(await ui.api.login('gate.desk', made), 'the new person can sign in');
  // a name taken since the list was read: the server's 409
  ui.api.env.FIDS_USERS.m.set('user:taken', ui.api.env.FIDS_USERS.m.get('user:desk'));
  ui.click('add-person'); ui.type('person-name', 'taken'); ui.type('pass-1', 'long enough pass'); ui.type('pass-2', 'long enough pass'); ui.click('save-person');
  assert.equal(await ui.line('person', /^Not saved/), 'Not saved: that user name is taken. Pick another.');
  assert.equal(ui.$('pass-1').value, '', 'a password is not kept after it was sent');
  // the server's own refusals
  ui.api.breaks((m) => (m === 'POST' ? { status: 400, body: { error: 'x', problem: 'password-spaces' } } : null));
  ui.type('person-name', 'another'); ui.type('pass-1', 'long enough pass'); ui.type('pass-2', 'long enough pass'); ui.click('save-person');
  assert.equal(await ui.line('person', /^Not saved/), 'Not saved: a password cannot start or end with a space.');
  // Esc forgets what was typed, once that is said yes to
  ui.type('pass-1', 'typed then left'); ui.key('Escape');
  assert.equal(ui.text('answer-yes'), 'Close without saving');
  ui.click('answer-yes');
  ui.click('add-person');
  assert.equal(ui.$('pass-1').value, '');
  for (const v of ui.store.values()) assert.doesNotMatch(v, /long enough pass|typed then left/);
});

test('People: the server\'s password problems all have words', () => {
  const { words } = make({});
  const codes = /const PASSWORD_WORDS = \{([^}]*)\}/.exec(WORKER)[1].match(/^\s*(\w+):/gm).map((k) => 'password-' + k.trim().slice(0, -1));
  assert.deepEqual(Object.keys(words.PASSWORD_REFUSED).sort(), codes.sort());
  assert.equal(String(words.USER_NAME), String(/^[a-z0-9][a-z0-9._-]{1,31}$/));
  assert.ok(WORKER.includes('const USER_NAME_RE = ' + String(words.USER_NAME) + ';'), 'the server\'s own rule');
});

test('People: a new password; yours keeps you signed in, theirs ends their other sign-ins', async () => {
  const ui = await open({ section: 'people' });
  // signed out in the middle: a password is never kept to send again
  ui.api.breaks((m, p) => (m === 'PUT' && p.startsWith('/auth/users/') ? { status: 401, error: 'x' } : null));
  ui.click('password-desk'); ui.type('pass-1', 'never kept 12'); ui.type('pass-2', 'never kept 12'); ui.click('save-password');
  await ui.until(() => !ui.$('signin').hidden, 'the sign-in box');
  assert.equal(ui.text('line-password'), 'Not sent: sign in, then press Save again.');
  assert.ok(!ui.has('signin-again'), 'nothing waits to be sent');
  ui.api.breaks(null);
  const tries = ui.api.writes().length;
  await ui.signIn('admin'); await ui.settled(60);
  assert.equal(ui.api.writes().length, tries, 'and nothing is sent again');
  assert.equal(ui.$('pass-1').value, '', 'nor left in the field');
  ui.key('Escape');
  const desk = await ui.api.login('desk');
  const mine = JSON.parse(ui.store.get('settings_session')).token;
  await ui.settled(1100);   // a sign-in made in an earlier second than the new password
  ui.click('password-desk');
  ui.type('pass-1', 'a new one for desk'); ui.type('pass-2', 'a new one for desk'); ui.click('save-password');
  assert.equal(await ui.line('people', /^Saved/), 'Saved: Desk has a new password. Their other sign-ins end now.');
  assert.equal(await ui.api.me(desk), 401, 'their old sign-in ended');
  assert.equal(await ui.api.me(mine), 200, 'not mine');
  ui.click('password-admin');
  ui.type('pass-1', 'my own new one 1'); ui.type('pass-2', 'my own new one 1'); ui.click('save-password');
  assert.equal(await ui.line('people', /^Saved: your/), 'Saved: your new password works now. Your other sign-ins have ended; this one goes on.');
  const now = JSON.parse(ui.store.get('settings_session')).token;
  assert.notEqual(now, mine);
  assert.equal(await ui.api.me(mine), 401, 'the old pass is dead');
  assert.equal(await ui.api.me(now), 200, 'the new one works');
  assert.equal(ui.$('app').hidden, false, 'still signed in here');
  ui.click('nav-look'); await ui.until(() => ui.has('size-2'), 'the look');
  ui.choose('size-2'); ui.click('save-rows');
  await ui.line('rows', /^Saved/);
  for (const v of ui.store.values()) assert.doesNotMatch(v, /a new one for desk|my own new one/);
});

test('one font at many airports, and the way back', async () => {
  const ui = await open();
  ui.click('many-fonts');
  await ui.until(() => ui.has('tick-YHZ'), 'the airports');
  ui.choose('tick-YHZ'); ui.choose('tick-YUL');
  const f = ui.$('many-font'); f.value = 'cabinet'; send(f, 'change');
  ui.click('put-fonts');
  assert.equal(ui.api.writes().length, 0, 'it asks first');
  ui.click('answer-yes');
  await ui.line('many', /^Saved for every screen at 3 airports/);
  assert.deepEqual(ui.api.writes().pop().body, { font: 'cabinet', airports: ['YHZ', 'YQM', 'YUL'] });
  assert.equal(ui.api.kept('airport:YQM').font, 'cabinet');
  ui.click('undo-fonts'); ui.click('answer-yes');
  await ui.line('many', /^Undone/);
  assert.equal(ui.api.kept('airport:YQM').font, 'ac-nord-display-bold');
  assert.equal(ui.$('font').value, 'ac-nord-display-bold', 'and the page behind shows it');
});

test('one font at many airports: a part done is told as a part, and only the rest can go again', async () => {
  const ui = await open();
  const kv = ui.api.env.FIDS_USERS, put = kv.put.bind(kv);
  let broken = true;
  kv.put = async (k, v) => { if (broken && k === 'airport:YUL') throw new Error('store full'); return put(k, v); };
  ui.click('many-fonts');
  await ui.until(() => ui.has('tick-YHZ'), 'the airports');
  ui.choose('tick-YHZ'); ui.choose('tick-YUL');
  const f = ui.$('many-font'); f.value = 'cabinet'; send(f, 'change');
  ui.click('put-fonts'); ui.click('answer-yes');
  const said = await ui.line('many', /^Changed/);
  assert.match(said, /^Changed at 2 of 3: YHZ, YQM\. Screens change within 2 minutes\. Not changed: YUL \(Write failed: store full\)\.$/);
  assert.equal(ui.$('font').value, 'cabinet', 'the ones that changed show it');
  assert.equal(ui.$('put-fonts').disabled, true, 'nothing stays ticked: the whole set cannot go again by a slip');
  assert.equal(ui.api.kept('airport:YQM').font, 'cabinet');
  const undo = ui.api.kept('font-bulk-last');
  assert.deepEqual(undo.changes.map((a) => a.code).sort(), ['YHZ', 'YQM', 'YUL'], 'the first try\'s undo record');
  broken = false;
  ui.click('retry-fonts');
  assert.match([...walk(ui.$('layers'))].map((n) => (n instanceof Text ? n.data : '')).join(' '), /Undo will then cover this airport only, not the ones changed before/);
  ui.click('answer-yes');
  await ui.line('many', /^Saved/);
  assert.deepEqual(ui.api.writes().pop().body, { font: 'cabinet', airports: ['YUL'] }, 'only the one that failed');
  assert.ok(!ui.has('retry-fonts'));
});

test('a Studio design with a font of its own on a board here: the font shown can be saved again, and is on that board then', async () => {
  const WORDS = /A board here shows a Studio design with a font of its own\. Save puts the font above on that board too\./;
  const pinned = (font, own) => (put) => {
    put('airport:YQM', { displayName: 'Moncton', ...(font ? { font } : {}), boardDesigns: { fids: 'flight-list' } });
    put('studio:live:YQM:flight-list', { version: 1, publishedAt: 5, document: { id: 'flight-list', name: 'List', family: 'fids', base: 'board', changes: { v: 1, band: '#a52a2a', ...(own ? { font: own } : {}) }, modules: [] } });
  };
  const drawnOver = (ui) => ui.api.kept('studio:live:YQM:flight-list').document.changes.font;
  // chosen before, and none in the record (the page shows the usual one)
  for (const [font, sent] of [['cabinet-bold', 'cabinet-bold'], ['', 'orion-nord']]) {
    const ui = await open({ more: pinned(font, 'ac-nord-display-bold') });
    await ui.until(() => ui.has('save-font'), 'Save on the Font card');
    assert.match(ui.text('card-font'), WORDS);
    assert.ok(!ui.has('back-font'), 'nothing to put back'); assert.doesNotMatch(ui.text('card-font'), /Not saved yet/);
    // another one, and back to the one shown: Save is still there
    const pick = (id, v) => { const f = ui.$(id); f.value = v; send(f, 'change'); };
    pick('font-face', 'Possibility'); assert.ok(ui.has('back-font')); ui.click('back-font');
    assert.ok(ui.has('save-font')); assert.deepEqual(ui.api.writes(), []);
    // the store does not take the design: it is still offered
    const kv = ui.api.env.FIDS_USERS, put = kv.put, quiet = console.warn;
    kv.put = async (k, v) => { if (k.startsWith('studio:live:')) throw new Error('store full'); return put(k, v); }; console.warn = () => {};
    try { ui.click('save-font'); await ui.line('font', /^Saved/); } finally { kv.put = put; console.warn = quiet; }
    assert.equal(drawnOver(ui), 'ac-nord-display-bold'); assert.match(ui.text('card-font'), WORDS);
    ui.click('save-font');
    await ui.until(() => !ui.has('save-font'), 'Save to go');
    assert.deepEqual(ui.api.writes().map((x) => x.body), [{ font: sent }, { font: sent }]);
    assert.equal(ui.api.kept('airport:YQM').font, sent); assert.equal(drawnOver(ui), undefined);
    assert.doesNotMatch(ui.text('card-font'), WORDS); assert.match(ui.text('line-font'), /^Saved for every screen at Moncton/);
  }
  // many airports, and the way back
  let ui = await open({ more: pinned('cabinet-bold', 'ac-nord-display-bold') });
  await ui.until(() => ui.has('save-font'), 'Save on the Font card');
  ui.click('many-fonts'); await ui.until(() => ui.has('put-fonts'), 'the airports');
  ui.click('put-fonts'); ui.click('answer-yes'); await ui.line('many', /^Saved/);
  assert.equal(drawnOver(ui), undefined); assert.ok(!ui.has('save-font'));
  ui.click('undo-fonts'); ui.click('answer-yes'); await ui.line('many', /^Undone/);
  assert.equal(drawnOver(ui), 'ac-nord-display-bold'); assert.ok(ui.has('save-font'), 'its own font is back');
  // a design with no font of its own; and a person who may only look
  for (const how of [{ more: pinned('cabinet-bold', '') }, { who: 'lobby', more: pinned('cabinet-bold', 'ac-nord-display-bold') }]) {
    ui = await open(how);
    await ui.settled();
    assert.ok(!ui.has('save-font')); assert.doesNotMatch(ui.text('card-font'), WORDS);
  }
  assert.ok(!ui.api.sent.some((x) => x.path.startsWith('/api/studio/live/')), 'not asked for by who may only look');
});

// ═══ WHO SEES WHAT ════════════════════════════════════════════════════════

test('signed out, there is the sign-in box and nothing else; a wrong password says so', async () => {
  const ui = await open({ signIn: false });
  assert.equal(ui.$('app').hidden, true);
  assert.equal(ui.$('app').childNodes.length, 0);
  assert.deepEqual(ui.api.sent, [], 'nothing is asked of the server before signing in');
  await ui.signIn('admin', 'wrong');
  await ui.until(() => ui.text('signin-line'), 'the answer');
  assert.equal(ui.text('signin-line'), 'Wrong user name or password.');
  assert.match(ui.text('signin'), /User name/, 'it is the name they sign in with, and the box says so');
  assert.equal(ui.store.has('settings_session'), false);
});

test('the sign-in is remembered with its end, and an ended one is not used', async () => {
  const ui = await open();
  const kept = JSON.parse(ui.store.get('settings_session'));
  assert.ok(kept.ends > Date.now() + 23 * 3600e3 && kept.ends <= Date.now() + 24 * 3600e3 + 5000, 'the server\'s own end time');
  for (const [ends, inside] of [[kept.ends, true], [Date.now() - 1, false]]) {
    const b = browser({ fetch: ui.api.fetch, storage: { settings_session: JSON.stringify({ ...kept, ends }) } });
    make(b.win).start();
    assert.equal(b.doc.getElementById('app').hidden, !inside);
    assert.equal(b.doc.getElementById('signin').hidden, inside);
  }
  ui.click('sign-out');
  assert.equal(ui.store.has('settings_session'), false);
  assert.equal(ui.$('app').childNodes.length, 0);
});

test('a Manager or a User sees the settings, one line why they cannot change them, and no way to', async () => {
  for (const who of ['desk', 'lobby']) {
    const ui = await open({ who });
    // v24285 — what they cannot open is not in the side column
    assert.ok(!ui.has('nav-people'), who + ': no People');
    assert.ok(!ui.has('nav-screens'), who + ': no screens of their own, so no Screens');
    for (const s of ['look', 'airport', 'media']) {
      ui.click('nav-' + s); await ui.settled(40);
      assert.equal(ui.words().split('Look only. ').length, 2, who + ' in ' + s);
      // who can, here: an Admin, or a Manager of this airport for its look and its name and logo
      assert.match(ui.words(), s === 'media' ? /Look only\. An Admin can change this\./ : /Look only\. An Admin or a Manager of this airport can change this\./, who + ' in ' + s);
      for (const n of walk(ui.$('main'))) {
        if (!(n instanceof Element)) continue;
        if (n.tagName === 'button') assert.doesNotMatch(n.textContent, /^(Save|Add|Remove|Delete|Put|Take|Upload|Pick|Change|Keep)/, who + ' in ' + s + ': a button that changes something');
        if (n.tagName === 'input' && n.getAttribute('type') === 'file') assert.fail('a file can be sent');
        if (n.tagName === 'input' && /^(size|floor|numbers|airline|weather|icons|logo-size)-/.test(n.id)) assert.equal(n.disabled, true, n.id);
        // the row colours are shown, with nothing to press (tests/settings-colours.test.js)
        assert.doesNotMatch(n.id, /^(way|option|dot|colour|set|usual|other|match)-/, who + ' in ' + s);
      }
    }
    assert.deepEqual(ui.api.writes(), []);
    assert.ok(!ui.api.sent.some((s) => ['/api/screens', '/auth/users', '/api/bulk-font'].includes(s.path)), 'lists only an Admin may read are not asked for');
  }
});

// ═══ WHO CAN DO WHAT (v24227) ═════════════════════════════════════════════
// A Manager changes the look and the screens of their own airports; a User
// looks. The server decides (canChangeAirport); the page leaves out what it
// would refuse, and a page left open finds out within a minute when a person
// was removed or given a lower role.
const MANAGERS = (put, person) => {
  put('user:yqm.manager', { ...JSON.parse(person('operator', 'Moncton manager')), airports: ['YQM'] });
  put('user:yhz.manager', { ...JSON.parse(person('operator', 'Halifax manager')), airports: ['YHZ'] });
  put('airport:YHZ', { displayName: 'Halifax', logoSize: 'medium' });
  put('screens', { v: 1, screens: { GATE44: { name: NASTY, airport: 'YQM', board: 'gids', gate: '4' }, HFX222: { name: 'Halifax gate 2', airport: 'YHZ', board: 'gids', gate: '2' } } });
};

test('a Manager of Moncton changes the look, the name and logo, and the screens of Moncton', async () => {
  const ui = await open({ who: 'yqm.manager', more: MANAGERS });
  assert.equal(ui.words().split('Look only').length, 1, 'no look-only line at their own airport');
  ui.choose('size-2'); ui.click('save-rows');
  assert.match(await ui.line('rows', /^Saved/), /^Saved for the departures and arrivals boards at Moncton/);
  assert.equal(ui.api.kept('airport:YQM').logoSize, 'large');
  assert.equal(ui.api.kept('airport:YQM').updatedBy, 'yqm.manager');
  assert.ok(!ui.has('many-fonts'), 'a font for many airports stays with an Admin');
  // Airport: name and logo yes, dry dock no
  ui.click('nav-airport'); await ui.settled(40);
  assert.ok(ui.has('logo-pick') && ui.has('logo-file') && !ui.has('name'), 'the logo; no name while there is a logo');
  assert.match(ui.words(), /Only an Admin can put an airport in dry dock or take it out\./);
  assert.ok(!/dock-/.test([...walk(ui.$('main'))].filter((n) => n instanceof Element && n.tagName === 'button').map((n) => n.id).join(' ')), 'no dry dock button');
  // Screens: only their own, and only their airports to put one at
  ui.click('nav-screens'); await ui.until(() => ui.has('change-GATE44'), 'the screens of Moncton');
  assert.ok(!ui.has('change-HFX222') && !/Halifax gate 2/.test(ui.words()), 'a screen of Halifax is not sent to them');
  ui.click('change-GATE44'); ui.type('screen-gate', 'b12'); ui.click('save-screen');
  await ui.until(() => ui.api.kept('screens').screens.GATE44.gate === 'B12', 'the gate saved');
  assert.equal(ui.api.kept('screens').screens.HFX222.gate, '2', 'the other airport untouched');
  ui.click('add-screen');
  send(ui.$('screen-airport'), 'click');
  const found = [...walk(ui.$('screen-airport-list'))].filter((n) => n instanceof Element && n.getAttribute && n.getAttribute('role') === 'option').map((n) => n.textContent);
  assert.equal(found.length, 1, 'their airports only: ' + found.join(', '));
  assert.ok(found[0].endsWith('YQM'), found[0]);
  // People stays with an Admin, and is not even asked for; so does Media, but
  // for the one choice there that belongs to the airport (v24277)
  assert.ok(!ui.has('nav-people'), 'People is not offered');
  ui.click('nav-media'); await ui.until(() => ui.has('videos-0') && ui.has('ads-AC'), 'Media');
  assert.match(ui.words(), /Look only, but for Videos at the gates\. An Admin can change the rest\./);
  assert.equal(ui.words().split('Look only').length, 2, 'said once');
  ui.click('ads-AC');
  assert.ok(!ui.has('add-ads') && !ui.has('ad-off-0') && !ui.has('add-stock'), 'the ads stay with an Admin');
  ui.choose('videos-3'); ui.click('save-videos');
  assert.match(await ui.line('videos', /^Saved/), /^Saved for the gate screens at Moncton \(YQM\)/);
  assert.equal(ui.api.kept('airport:YQM').videoEvery, '30');
  assert.ok(!ui.api.sent.some((x) => x.path === '/auth/users' || x.path === '/api/bulk-font'));
});

test('a Manager of Halifax only looks at Moncton, and the server refuses a change sent anyway', async () => {
  const ui = await open({ who: 'yhz.manager', more: MANAGERS });
  assert.match(ui.words(), /Look only\. An Admin or a Manager of this airport can change this\./);
  for (const n of walk(ui.$('main'))) if (n instanceof Element && n.tagName === 'input' && /^(size|floor|numbers|airline|weather|icons)-/.test(n.id)) assert.equal(n.disabled, true, n.id);
  // sent straight at the server with their own sign-in: refused, nothing kept
  const token = JSON.parse(ui.store.get('settings_session')).token;
  const answer = await ui.api.fetch(ui.page.addresses.API + '/api/airport-config/YQM', { method: 'PUT', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify({ logoSize: 'large' }) });
  assert.equal(answer.status, 403);
  assert.equal(ui.api.kept('airport:YQM').logoSize, 'small');
  // their own airport: changeable
  send(ui.$('airport'), 'click'); ui.type('airport', 'yhz'); ui.key('Enter', ui.$('airport'));
  await ui.until(() => ui.has('size-1') && !ui.$('size-1').disabled, 'the look of Halifax, changeable');
  ui.choose('size-0'); ui.click('save-rows');
  await ui.line('rows', /^Saved/);
  // Screens: Halifax only
  ui.click('nav-screens'); await ui.until(() => ui.has('change-HFX222'), 'the screens of Halifax');
  assert.ok(!ui.has('change-GATE44'));
});

// ═══ v24234: THE NIGHT LOOK AND THE MESSAGES ON THE SCROLLING BAR ═════════

test('Night look: on, the two looks and the two times go as one field, and off keeps the times', async () => {
  const ui = await open();
  assert.ok(ui.has('card-night'));
  assert.ok(!ui.has('day-start'), 'no times while it is off');
  ui.choose('night-on-1');
  assert.match(ui.text('card-night'), /Airport time\./);
  ui.choose('night-look-3');
  const t = (id, v) => { const n = ui.$(id); n.value = v; send(n, 'change'); };
  t('day-start', '06:30'); t('night-start', '20:15');
  await ui.settled();
  assert.deepEqual(ui.api.writes(), [], 'nothing is sent before Save');
  ui.click('save-night');
  assert.equal(await ui.line('night', /^Saved/), 'Saved for the departures and arrivals boards at Moncton (YQM). Screens change within 2 minutes.');
  const on = { enabled: true, day: '', night: 'mist', dayStart: '06:30', nightStart: '20:15' };
  assert.deepEqual(ui.api.writes().map((w) => [w.method, w.path, w.body]), [['PUT', '/api/airport-config/YQM', { dayNight: on }]]);
  const kept = ui.api.kept('airport:YQM');
  assert.deepEqual(kept.dayNight, on);
  assert.equal(kept.tickerMessage, 'stays', 'everything else the airport has is untouched');
  assert.equal(kept.logoSize, 'small');
  assert.ok(!ui.has('save-night'), 'nothing is left to save');
  // a time that is no time, and two the same: said, and nothing sent
  t('night-start', '25:00');
  assert.match(await ui.line('night', /^A time/), /^A time is hours and minutes, like 07:00\.$/);
  t('night-start', '06:30');
  assert.match(ui.text('card-night'), /The day and the night start at the same time\. Change one of them\./);
  ui.click('save-night');
  assert.match(await ui.line('night', /^The day/), /^The day and the night cannot start at the same time\.$/);
  assert.equal(ui.api.writes().length, 1, 'not sent');
  t('night-start', '20:15');
  // off: the times and looks stay for next time
  ui.choose('night-on-0');
  ui.click('save-night');
  await ui.line('night', /^Saved/);
  assert.deepEqual(ui.api.writes().slice(1).map((w) => w.body), [{ dayNight: { ...on, enabled: false } }]);
  assert.deepEqual(ui.api.kept('airport:YQM').dayNight, { ...on, enabled: false });
  // on again, the two times made the same, then off: the times are hidden,
  // and turning it off is still kept (the server takes the same times while off)
  ui.choose('night-on-1');
  t('night-start', '06:30');
  assert.match(ui.text('card-night'), /The day and the night start at the same time\. Change one of them\./);
  ui.choose('night-on-0');
  assert.ok(!ui.has('night-start'), 'the times are hidden while it is off');
  ui.click('save-night');
  await ui.line('night', /^Saved/);
  const offSame = { ...on, nightStart: '06:30', enabled: false };
  assert.deepEqual(ui.api.writes().slice(2).map((w) => w.body), [{ dayNight: offSame }]);
  assert.deepEqual(ui.api.kept('airport:YQM').dayNight, offSame);
  // and on again, the page says it and sends nothing until one time changes
  ui.choose('night-on-1');
  assert.match(ui.text('card-night'), /The day and the night start at the same time\. Change one of them\./);
  ui.click('save-night');
  assert.match(await ui.line('night', /^The day/), /^The day and the night cannot start at the same time\.$/);
  assert.equal(ui.api.writes().length, 3, 'not sent');
});

test('Messages on the scrolling bar: ticked from the list, saved by id in the order of the list, never typed', async () => {
  const ui = await open();
  assert.ok(ui.has('card-ticker'));
  assert.equal([...walk(ui.$('card-ticker'))].filter((n) => n instanceof Element && (n.tagName === 'textarea' || (n.tagName === 'input' && n.getAttribute('type') === 'text'))).length, 0, 'nothing to type in');
  // v24285 — one line, and no count
  assert.match(ui.text('card-ticker'), /Shown in the board's languages, before the usual lines\./);
  assert.doesNotMatch(ui.text('card-ticker'), /no scrolling bar|ticked|Changes:/);
  ui.choose('tick-msg-de-icing');
  ui.choose('tick-msg-welcome-city');
  assert.doesNotMatch(ui.text('card-ticker'), /ticked/);
  ui.click('save-ticker');
  assert.equal(await ui.line('ticker', /^Saved/), 'Saved for the departures and arrivals boards at Moncton (YQM). Screens change within 2 minutes.');
  assert.deepEqual(ui.api.writes().map((w) => w.body), [{ tickerMessages: ['welcome-city', 'de-icing'] }]);
  assert.deepEqual(ui.api.kept('airport:YQM').tickerMessages, ['welcome-city', 'de-icing']);
  assert.equal(ui.api.kept('airport:YQM').tickerMessage, 'stays', 'the old slot is not touched by the page');
  // none: an empty list, which the boards read as none
  for (const id of ['tick-msg-de-icing', 'tick-msg-welcome-city']) { const n = ui.$(id); n.checked = false; send(n, 'change'); }
  ui.click('save-ticker');
  await ui.until(() => ui.api.writes().length === 2 && /^Saved/.test(ui.text('line-ticker')), 'the second save');
  assert.deepEqual(ui.api.writes()[1].body, { tickerMessages: [] });
  assert.deepEqual(ui.api.kept('airport:YQM').tickerMessages, []);
  // sent straight at the server: words, an unknown id or one twice are refused; the old slot is kept no more
  const token = JSON.parse(ui.store.get('settings_session')).token;
  const put = async (body) => (await ui.api.fetch(ui.page.addresses.API + '/api/airport-config/YQM', { method: 'PUT', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).status;
  for (const bad of [{ tickerMessages: ['Free upgrades at the desk'] }, { tickerMessages: ['de-icing', 'de-icing'] }, { tickerMessages: 'de-icing' }, { tickerMessages: [{ en: 'x' }] }]) assert.equal(await put(bad), 400, JSON.stringify(bad));
  assert.equal(await put({ tickerMessage: 'Typed words' }), 200);
  assert.equal(ui.api.kept('airport:YQM').tickerMessage, 'stays', 'typed words are not kept');
  assert.deepEqual(ui.api.kept('airport:YQM').tickerMessages, []);
});

test('the night look and the messages follow who can do what: a Manager of the airport yes, another airport no', async () => {
  const mine = await open({ who: 'yqm.manager', more: MANAGERS });
  mine.choose('tick-msg-winter-delays'); mine.click('save-ticker');
  await mine.line('ticker', /^Saved/);
  mine.choose('night-on-1'); mine.click('save-night');
  await mine.line('night', /^Saved/);
  assert.deepEqual(mine.api.kept('airport:YQM').tickerMessages, ['winter-delays']);
  assert.equal(mine.api.kept('airport:YQM').dayNight.enabled, true);
  assert.equal(mine.api.kept('airport:YQM').updatedBy, 'yqm.manager');
  const other = await open({ who: 'yhz.manager', more: MANAGERS });
  for (const n of walk(other.$('main'))) if (n instanceof Element && n.tagName === 'input' && /^(tick-msg|night-on)-/.test(n.id)) assert.equal(n.disabled, true, n.id);
  assert.ok(!other.has('save-ticker') && !other.has('save-night'));
  const token = JSON.parse(other.store.get('settings_session')).token;
  for (const body of [{ tickerMessages: ['de-icing'] }, { dayNight: { enabled: true, day: '', night: 'mist', dayStart: '07:00', nightStart: '19:00' } }]) {
    const answer = await other.api.fetch(other.page.addresses.API + '/api/airport-config/YQM', { method: 'PUT', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    assert.equal(answer.status, 403, JSON.stringify(body));
  }
  assert.equal(other.api.kept('airport:YQM').tickerMessages, undefined);
  assert.equal(other.api.kept('airport:YQM').dayNight, undefined);
  // a User sees them and changes nothing
  const user = await open({ who: 'lobby' });
  for (const n of walk(user.$('main'))) if (n instanceof Element && n.tagName === 'input' && /^(tick-msg|night-on)-/.test(n.id)) assert.equal(n.disabled, true, n.id);
});

// ═══ v24242: THE BOARD LANGUAGES OF THE WHOLE AIRPORT ═════════════════════
// One or two of the nine board languages, the first the main one, each shown
// by its own name; or none, and the boards show the usual ones of the
// airport. A TV with its own languages, and an address that names some, keep
// theirs (tests/airport-board-languages.test.js runs the boards).

/** The options of a list on the page: [value, words, lang]. */
const optionsOf = (ui, id) => [...walk(ui.$(id))].filter((n) => n instanceof Element && n.tagName === 'option').map((n) => [n.value, n.textContent, n.getAttribute('lang')]);
const pickFrom = (ui, id, v) => { const f = ui.$(id); assert.ok(!f.disabled, '#' + id + ' is switched off'); f.value = v; send(f, 'change'); };
const OWN_NAMES = [['en', 'English'], ['fr', 'Français'], ['es', 'Español'], ['de', 'Deutsch'], ['it', 'Italiano'], ['pt', 'Português'], ['ja', '日本語'], ['zh', '中文'], ['ar', 'العربية']];

test('Board languages: one or two, each by its own name, saved as one field; the usual ones again with nothing picked', async () => {
  const ui = await open();
  assert.ok(ui.has('card-langs'));
  const card = () => ui.text('card-langs');
  assert.match(card(), /^Board languagesChanges: departures and arrivals with the scrolling bar, gates, baggage and air traffic\./);
  assert.match(card(), /The boards show English, then Français\./);
  assert.match(card(), /One TV can have its own, in Screens\./);
  // the drawing is in English whatever is picked: said while a pick waits
  const sample = () => ui.text('main').match(/Sample(With your picks, not saved yet|As it is now)/)[1];
  assert.equal(sample(), 'As it is now');
  assert.ok(!ui.has('sample-langs'), 'no languages waiting, nothing to say');
  assert.doesNotMatch(card(), /Québec/, 'Moncton is not in Québec');
  assert.deepEqual(optionsOf(ui, 'langs-main'), [['', 'The usual ones', null], ...OWN_NAMES.map(([v, w]) => [v, w, v])]);
  const arabic = [...walk(ui.$('langs-main'))].find((n) => n instanceof Element && n.value === 'ar');
  assert.equal(arabic.getAttribute('dir'), 'rtl', 'Arabic is written right to left');
  assert.ok(!ui.has('langs-second'), 'a second language waits for a main one: no list that does nothing');
  // French, then English: nothing goes before Save
  pickFrom(ui, 'langs-main', 'fr');
  assert.deepEqual(optionsOf(ui, 'langs-second').map((o) => o[0]), ['', 'en', 'es', 'de', 'it', 'pt', 'ja', 'zh', 'ar'], 'never the main one twice');
  pickFrom(ui, 'langs-second', 'en');
  assert.match(card(), /The boards show Français, then English\./);
  assert.equal(sample(), 'With your picks, not saved yet');
  assert.equal(ui.text('sample-langs'), 'Not drawn here: see the board.', 'the sample says it is not drawing the languages');
  const link = [...walk(ui.$('main'))].find((n) => n instanceof Element && n.tagName === 'a' && /Open the departures board/.test(n.textContent));
  assert.equal(link.getAttribute('href'), 'https://fids.orionconnected.com/fids?ap=YQM&langs=fr,en', 'the board in the picked languages, named in its address');
  await ui.settled();
  assert.deepEqual(ui.api.writes(), [], 'nothing is sent before Save');
  ui.click('save-langs');
  assert.equal(await ui.line('langs', /^Saved/), 'Saved for the boards at Moncton (YQM). Screens change within 2 minutes.');
  assert.deepEqual(ui.api.writes().map((w) => [w.method, w.path, w.body]), [['PUT', '/api/airport-config/YQM', { langs: ['fr', 'en'] }]]);
  let kept = ui.api.kept('airport:YQM');
  assert.deepEqual(kept.langs, ['fr', 'en']);
  assert.equal(kept.tickerMessage, 'stays', 'everything else the airport has is untouched');
  assert.equal(kept.logoSize, 'small');
  assert.ok(!ui.has('save-langs'), 'nothing is left to save');
  assert.ok(!ui.has('sample-langs'), 'saved: the hint goes with the pick');
  // one only
  pickFrom(ui, 'langs-second', '');
  assert.match(card(), /The boards show Français only\./);
  ui.click('save-langs');
  await ui.until(() => ui.api.writes().length === 2 && /^Saved/.test(ui.text('line-langs')), 'the second save');
  assert.deepEqual(ui.api.writes()[1].body, { langs: ['fr'] });
  assert.deepEqual(ui.api.kept('airport:YQM').langs, ['fr']);
  // the second language made the main one: the two swap places
  pickFrom(ui, 'langs-second', 'ja');
  pickFrom(ui, 'langs-main', 'ja');
  assert.match(card(), /The boards show 日本語, then Français\./);
  assert.equal(ui.$('langs-second').value, 'fr');
  // another main language keeps the second
  pickFrom(ui, 'langs-main', 'de');
  assert.match(card(), /The boards show Deutsch, then Français\./);
  // back to the usual ones: null, and the server keeps no languages
  pickFrom(ui, 'langs-main', '');
  assert.match(card(), /The boards show English, then Français\./);
  ui.click('save-langs');
  await ui.until(() => ui.api.writes().length === 3 && /^Saved/.test(ui.text('line-langs')), 'the third save');
  assert.deepEqual(ui.api.writes()[2].body, { langs: null });
  kept = ui.api.kept('airport:YQM');
  assert.ok(!('langs' in kept), 'none kept: the boards show the usual ones');
  assert.equal(kept.tickerMessage, 'stays');
  assert.match(card(), /The boards show English, then Français\./);
});

test('Board languages: a refusal says why and keeps the pick; the server takes nothing else', async () => {
  const ui = await open();
  ui.api.breaks((m) => (m === 'PUT' ? { status: 400, error: 'langs can only be en, fr, es, de, it, pt, ja, zh or ar' } : null));
  pickFrom(ui, 'langs-main', 'es');
  ui.click('save-langs');
  assert.equal(await ui.line('langs', /^Not saved/), 'Not saved: the server refused it (langs can only be en, fr, es, de, it, pt, ja, zh or ar).');
  assert.ok(ui.has('save-langs'), 'the pick is kept, with Save to try again');
  assert.equal(ui.api.kept('airport:YQM').langs, undefined);
  ui.api.breaks(null);
  // sent straight at the server: anything but one or two known languages, each once
  const token = JSON.parse(ui.store.get('settings_session')).token;
  const put = async (body, code = 'YQM') => {
    const a = await ui.api.fetch(ui.page.addresses.API + '/api/airport-config/' + code, { method: 'PUT', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return [a.status, (await a.json()).error];
  };
  for (const [body, why] of [
    [{ langs: 'en' }, /^langs must be a list of one or two languages/],
    [{ langs: ['en', 'fr', 'es'] }, /^langs must be a list of one or two languages/],
    [{ langs: ['xx'] }, /^langs can only be en, fr, es, de, it, pt, ja, zh or ar$/],
    [{ langs: ['EN'] }, /^langs can only be/],
    [{ langs: [{ en: 1 }] }, /^langs can only be/],
    [{ langs: ['en', 'en'] }, /^langs has the same language twice$/],
    [{ langs: { 0: 'en' } }, /^langs must be a list/]]) {
    const [status, error] = await put(body);
    assert.equal(status, 400, JSON.stringify(body));
    assert.match(error, why, JSON.stringify(body));
  }
  assert.equal(ui.api.kept('airport:YQM').langs, undefined, 'nothing refused was kept');
  assert.equal(ui.api.kept('airport:YQM').tickerMessage, 'stays');
  // and [] is none, as null is
  assert.deepEqual(await put({ langs: ['it'] }), [200, undefined]);
  assert.deepEqual(await put({ langs: [] }), [200, undefined]);
  assert.equal(ui.api.kept('airport:YQM').langs, undefined);
});

test('Board languages in Québec: French is the main language, said on the card and kept by the server', async () => {
  const ui = await open();
  send(ui.$('airport'), 'click'); ui.type('airport', 'yul'); ui.key('Enter', ui.$('airport'));
  await ui.until(() => ui.has('card-langs') && /Québec/.test(ui.text('card-langs')), 'the look of Montréal-Trudeau');
  const card = () => ui.text('card-langs');
  assert.match(card(), /French comes first in Québec\./);
  assert.match(card(), /The boards show Français, then English\./, 'the usual ones there');
  assert.deepEqual(optionsOf(ui, 'langs-main'), [['', 'The usual ones', null], ['fr', 'Français', 'fr']], 'French or the usual ones, nothing else first');
  pickFrom(ui, 'langs-main', 'fr');
  pickFrom(ui, 'langs-second', 'es');
  assert.match(card(), /The boards show Français, then Español\./);
  ui.click('save-langs');
  assert.equal(await ui.line('langs', /^Saved/), 'Saved for the boards at Montréal-Trudeau (YUL). Screens change within 2 minutes.');
  assert.deepEqual(ui.api.writes().map((w) => [w.path, w.body]), [['/api/airport-config/YUL', { langs: ['fr', 'es'] }]]);
  assert.deepEqual(ui.api.kept('airport:YUL').langs, ['fr', 'es']);
  // the server: French one of the two, and first
  const token = JSON.parse(ui.store.get('settings_session')).token;
  const put = async (body) => {
    const a = await ui.api.fetch(ui.page.addresses.API + '/api/airport-config/YUL', { method: 'PUT', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return [a.status, (await a.json())];
  };
  for (const langs of [['en'], ['en', 'es'], ['de', 'ar']]) {
    const [status, answer] = await put({ langs });
    assert.equal(status, 400, langs.join(','));
    assert.equal(answer.error, 'The boards of a Québec airport keep French: pick French as one of the two languages');
  }
  assert.deepEqual(ui.api.kept('airport:YUL').langs, ['fr', 'es'], 'nothing refused was kept');
  const [ok, answer] = await put({ langs: ['en', 'fr'] });
  assert.equal(ok, 200);
  assert.deepEqual(answer.config.langs, ['fr', 'en'], 'kept French first, as the boards show it');
  assert.deepEqual(ui.api.kept('airport:YUL').langs, ['fr', 'en']);
  // the page's own check, for a pick it would never offer
  assert.equal(ui.page.words.langsProblem(['en', 'fr'], 'YUL'), 'At a Québec airport French is one of the two languages, and comes first.');
  assert.equal(ui.page.words.langsProblem(['en', 'es'], 'YQB'), 'At a Québec airport French is one of the two languages, and comes first.');
  assert.equal(ui.page.words.langsProblem(['fr', 'en'], 'YUL'), '');
  assert.equal(ui.page.words.langsProblem(['en', 'es'], 'YQM'), '');
  // what the boards read is what the page shows: French first there, as stored or not
  assert.deepEqual(ui.page.words.langsOf(['en', 'fr'], 'YUL'), ['fr', 'en']);
  assert.deepEqual(ui.page.words.langsOf(['en', 'fr'], 'YQM'), ['en', 'fr']);
  assert.deepEqual(ui.page.words.langsOf(['de', 'xx', 'de', 'en', 'fr'], 'YQM'), ['de', 'en']);
});

test('Board languages follow who can do what: a Manager of the airport yes, of another airport no, a User looks', async () => {
  const mine = await open({ who: 'yqm.manager', more: MANAGERS });
  pickFrom(mine, 'langs-main', 'en'); pickFrom(mine, 'langs-second', 'es');
  mine.click('save-langs');
  await mine.line('langs', /^Saved/);
  assert.deepEqual(mine.api.kept('airport:YQM').langs, ['en', 'es']);
  assert.equal(mine.api.kept('airport:YQM').updatedBy, 'yqm.manager');
  const other = await open({ who: 'yhz.manager', more: MANAGERS });
  assert.equal(other.$('langs-main').disabled, true);
  assert.ok(!other.has('save-langs'));
  const token = JSON.parse(other.store.get('settings_session')).token;
  const answer = await other.api.fetch(other.page.addresses.API + '/api/airport-config/YQM', { method: 'PUT', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify({ langs: ['de'] }) });
  assert.equal(answer.status, 403);
  assert.equal(other.api.kept('airport:YQM').langs, undefined, 'refused: nothing kept');
  // and at their own airport they can
  send(other.$('airport'), 'click'); other.type('airport', 'yhz'); other.key('Enter', other.$('airport'));
  await other.until(() => other.has('langs-main') && !other.$('langs-main').disabled, 'the look of Halifax, changeable');
  pickFrom(other, 'langs-main', 'fr');
  other.click('save-langs');
  await other.line('langs', /^Saved/);
  assert.deepEqual(other.api.kept('airport:YHZ').langs, ['fr']);
  const user = await open({ who: 'lobby' });
  assert.equal(user.$('langs-main').disabled, true);
  assert.ok(!user.has('save-langs'));
  assert.match(user.text('card-langs'), /The boards show English, then Français\./, 'a User sees what the boards show');
});

test('an Admin gives a Manager their airports on the People card', async () => {
  const ui = await open({ section: 'people', more: MANAGERS });
  assert.equal(ui.text('airports-of-desk'), 'No airport yet, so they can change nothing.');
  assert.equal(ui.text('role-word-yhz.manager'), 'Manager');
  assert.equal(ui.text('airports-of-yhz.manager'), 'Airport: Halifax (YHZ).', 'the role is said once');
  assert.ok(!ui.has('airports-of-lobby'), 'a User has no airports');
  // v24285 — in the window of the role
  ui.click('role-desk');
  assert.equal(ui.$('role-of-desk-1').checked, true, 'a Manager');
  send(ui.$('airports-find'), 'click'); ui.type('airports-find', 'yqm'); ui.key('Enter', ui.$('airports-find'));
  await ui.until(() => ui.has('airport-off-YQM'), 'Moncton picked');
  ui.click('save-role');
  assert.equal(await ui.line('people', /^Saved/), 'Saved: Desk is a Manager of Moncton (YQM). It applies from the next thing they do.');
  assert.deepEqual(ui.api.kept('user:desk').airports, ['YQM']);
  assert.equal(ui.text('airports-of-desk'), 'Airport: Moncton (YQM).');
  // lowering a role says what happens
  ui.click('role-yhz.manager'); ui.choose('role-of-yhz.manager-2');
  assert.ok(!ui.has('airports-find'), 'a User has no airports to pick');
  ui.click('save-role');
  assert.equal(await ui.line('people', /^Saved: Halifax/), 'Saved: Halifax manager is a User. They are signed out of every screen, within about a minute, and sign in again as a User.');
  // a new Manager gets airports in the same window
  const pass = crypto.randomBytes(9).toString('hex');
  ui.click('add-person'); ui.type('person-name', 'gate.three'); ui.choose('person-role-1');
  send(ui.$('airports-find'), 'click'); ui.type('airports-find', 'yhz'); ui.key('Enter', ui.$('airports-find'));
  await ui.until(() => ui.has('airport-off-YHZ'), 'Halifax picked');
  ui.type('pass-1', pass); ui.type('pass-2', pass); ui.click('save-person');
  await ui.line('people', /^Added/);
  const sent = ui.api.writes().pop().body;
  assert.deepEqual([sent.username, sent.role, sent.airports], ['gate.three', 'operator', ['YHZ']]);
  assert.deepEqual(ui.api.kept('user:gate.three').airports, ['YHZ']);
});

test('a page left open signs out within a minute when the person is removed or given a lower role', async () => {
  for (const change of ['removed', 'lowered']) {
    const ui = await open({ who: 'yqm.manager', more: MANAGERS, tuning: { checkMs: 30 } });
    await ui.settled(80);
    assert.ok(ui.api.sent.some((x) => x.path === '/api/me'), 'it asks while signed in');
    assert.equal(ui.$('signin').hidden, true, change + ': still signed in before the change');
    const admin = await ui.api.login('admin');
    const how = change === 'removed' ? { method: 'DELETE' } : { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role: 'viewer' }) };
    const r = await ui.api.fetch(ui.page.addresses.API + '/auth/users/yqm.manager', { ...how, headers: { ...(how.headers || {}), Authorization: 'Bearer ' + admin } });
    assert.equal(r.status, 200);
    await ui.until(() => !ui.$('signin').hidden, change + ': the sign-in box');
    assert.equal(ui.store.has('settings_session'), false, change + ': the sign-in is thrown away');
    const asked = ui.api.sent.filter((x) => x.path === '/api/me').length;
    await ui.settled(120);
    assert.equal(ui.api.sent.filter((x) => x.path === '/api/me').length, asked, change + ': nothing is asked while signed out');
    if (change === 'lowered') {
      await ui.signIn('yqm.manager');
      await ui.until(() => ui.has('size-1') && /Look only\./.test(ui.words()), 'signed in again, as a User');
      assert.equal(ui.$('size-1').disabled, true);
    }
  }
});

test('a sign-in kept from an earlier visit is asked about at once: removed is signed out, new airports show', async () => {
  const ui = await open({ who: 'desk', more: MANAGERS });
  const kept = ui.store.get('settings_session');
  const admin = await ui.api.login('admin');
  const put = (body) => ui.api.fetch(ui.page.addresses.API + '/auth/users/desk', { method: 'PUT', headers: { Authorization: 'Bearer ' + admin, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  await put({ airports: ['YQM'] });
  const again = browser({ fetch: ui.api.fetch, storage: { settings_session: kept }, hash: '#look' });
  make(again.win).start();
  const size1 = () => again.doc.getElementById('size-1');
  for (let i = 0; i < 300 && !(size1() && !size1().disabled); i++) await new Promise((r) => setTimeout(r, 10));
  assert.equal(size1().disabled, false, 'the airports of the account, not of the kept sign-in');
  // removed since: the kept sign-in ends at once
  await ui.api.fetch(ui.page.addresses.API + '/auth/users/desk', { method: 'DELETE', headers: { Authorization: 'Bearer ' + admin } });
  const gone = browser({ fetch: ui.api.fetch, storage: { settings_session: kept }, hash: '#look' });
  make(gone.win).start();
  for (let i = 0; i < 300 && gone.doc.getElementById('signin').hidden; i++) await new Promise((r) => setTimeout(r, 10));
  assert.equal(gone.doc.getElementById('signin').hidden, false, 'the sign-in box');
  assert.equal(gone.store.has('settings_session'), false);
});

test('airports given while the page is open show within a minute, without signing out', async () => {
  const ui = await open({ who: 'desk', more: MANAGERS, tuning: { checkMs: 30 } });
  assert.equal(ui.$('size-1').disabled, true);
  const admin = await ui.api.login('admin');
  await ui.api.fetch(ui.page.addresses.API + '/auth/users/desk', { method: 'PUT', headers: { Authorization: 'Bearer ' + admin, 'Content-Type': 'application/json' }, body: JSON.stringify({ airports: ['YQM'] }) });
  await ui.until(() => ui.has('size-1') && !ui.$('size-1').disabled, 'the look of Moncton, changeable');
  assert.equal(ui.$('signin').hidden, true, 'still signed in');
  assert.deepEqual(JSON.parse(ui.store.get('settings_session')).user.airports, ['YQM']);
});

test('airports taken away while picks are not saved: the picks go, so nothing asks to be saved that cannot be', async () => {
  const ui = await open({ who: 'yqm.manager', more: MANAGERS, tuning: { checkMs: 30 } });
  await ui.until(() => ui.has('size-2') && !ui.$('size-2').disabled, 'the look of Moncton, changeable');
  ui.choose('size-2');
  assert.match(ui.words(), /With your picks, not saved yet/);
  const admin = await ui.api.login('admin');
  await ui.api.fetch(ui.page.addresses.API + '/auth/users/yqm.manager', { method: 'PUT', headers: { Authorization: 'Bearer ' + admin, 'Content-Type': 'application/json' }, body: JSON.stringify({ airports: ['YHZ'] }) });
  await ui.until(() => ui.has('size-1') && ui.$('size-1').disabled, 'Moncton no longer theirs');
  assert.doesNotMatch(ui.words(), /not saved yet/i);
  ui.click('sign-out');
  assert.equal(ui.store.has('settings_session'), false, 'signed out at once: no question about picks that cannot be saved');
});

test('the six sections, Moncton first, and no control for anything that does not work', async () => {
  const ui = await open();
  const list = [...walk(ui.$('nav'))].filter((n) => n instanceof Element && /^nav-(?!open)/.test(n.id)).map((n) => n.id.slice(4));
  assert.deepEqual(list, ['screens', 'look', 'airport', 'media', 'design', 'people']);
  assert.equal(ui.$('airport').value, 'Moncton (YQM)');
  for (const s of list) {
    ui.click('nav-' + s); await ui.until(() => !/Reading /.test(ui.words()), s);
    for (const n of walk(ui.$('main'))) {
      if (!(n instanceof Element) || !['button', 'input', 'select'].includes(n.tagName)) continue;
      assert.equal(n.disabled, false, `${s}: #${n.id} "${n.textContent}" is shown to an Admin but does nothing`);
      if (n.tagName === 'button') assert.ok(n.listeners.click, `${s}: "${n.textContent}" has nothing behind it`);
      else assert.ok(n.listeners.change || n.listeners.input, `${s}: #${n.id} has nothing behind it`);
    }
  }
  // v24234 — the ticked messages (tickerMessages) work; the free text slot
  // (tickerMessage) is still never offered
  // v24285 — the airline logos of an airport work here now (airline-override)
  assert.doesNotMatch(PAGE.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ''), /coming soon|not available yet|logoPosition|tickerMessage(?!s)|displayMode|old staff menu/i);
});

// v24285 — the old staff menu is gone from this page. Its one job left, the
// gate corrections and the test flights of a gate screen, is one link under
// the sections: a gate screen of the airport picked, in a new tab, with login
// in the address, the route by which a board opens its own sign-in box.
test('Gate corrections and test flights: one link under the sections, to a gate screen of the airport picked', async () => {
  const ui = await open();
  const gate = (code) => 'https://fids.orionconnected.com/gids?ap=' + code + '&login';
  const a = ui.$('gate-desk');
  assert.equal(a.tagName, 'a', 'a plain link');
  assert.equal(a.getAttribute('href'), gate('YQM'));
  assert.equal(a.getAttribute('target'), '_blank');
  assert.equal(a.getAttribute('rel'), 'noopener noreferrer');
  assert.equal(a.textContent, 'Gate corrections and test flights');
  assert.ok(ui.$('nav').contains(a), 'under the sections');
  for (const id of ['old-menu-top', 'old-menu', 'old-menu-note']) assert.ok(!ui.has(id), id);
  assert.doesNotMatch(ui.$('app').textContent, /old staff menu/i);
  // the six sections are still the six
  assert.deepEqual([...walk(ui.$('nav'))].filter((n) => n instanceof Element && /^nav-(?!open)/.test(n.id)).map((n) => n.id), ['nav-screens', 'nav-look', 'nav-airport', 'nav-media', 'nav-design', 'nav-people']);
  // another airport: the link follows it
  send(ui.$('airport'), 'click'); ui.type('airport', 'yhz'); ui.key('Enter', ui.$('airport'));
  await ui.until(() => ui.$('airport').value.endsWith('(YHZ)'), 'Halifax');
  assert.equal(ui.$('gate-desk').getAttribute('href'), gate('YHZ'));
  // the route is the one the boards take, and a gate screen loads it
  assert.match(CORE, /function _fidsLoginAsked\(\) \{\s*try \{\s*var q = new URLSearchParams\(location\.search\);\s*return q\.has\('login'\)/);
  assert.match(CORE, /\nif \(_fidsLoginAsked\(\)\) showLoginModal\(\);/);
  assert.match(read('fids-current', 'gids.html'), /<script src="js\/fids-core\.js\?v=\d+"><\/script>/);
  // signed out, there is nothing of it
  const out = await open({ signIn: false });
  assert.equal(out.has('gate-desk'), false, 'signed out: no link');
});

test('another airport is found by name, accents or not, or by code, and is remembered', async () => {
  const ui = await open();
  for (const [typed, code] of [['montreal-t', 'YUL'], ['yhz', 'YHZ'], ['reykjavik', 'KEF'], ['Québec', 'YQB']]) {
    send(ui.$('airport'), 'click'); ui.type('airport', typed); ui.key('Enter', ui.$('airport'));
    await ui.until(() => ui.$('airport').value.endsWith('(' + code + ')'), typed);
    assert.equal(ui.store.get('settings_airport'), code);
  }
  await ui.until(() => ui.has('size-1'), 'the look of Québec City');
  ui.choose('size-1');
  send(ui.$('airport'), 'click'); ui.type('airport', 'yqm'); ui.key('Enter', ui.$('airport'));
  assert.equal(ui.panels(), 1, 'a pick that is not saved is not dropped without asking');
  ui.click('answer-no');
  assert.equal(ui.$('airport').value, 'Québec City (YQB)');
});

// v24266 — the links on a board name the airport of that board
test('a link from a board opens the page on the airport of that board, and a reload keeps the one picked since', async () => {
  const ui = await open({ search: '?ap=YHZ', storage: { settings_airport: 'YUL' } });
  assert.ok(ui.$('airport').value.endsWith('(YHZ)'), 'the airport of the board, not the last one used here');
  assert.equal(ui.store.get('settings_airport'), 'YHZ', 'remembered as if picked');
  assert.deepEqual([ui.win.location.search, ui.win.location.hash], ['', '#look'], 'gone from the address, the section kept');
  // nothing asked for, or an airport the page does not have: the last one used here
  for (const search of ['', '?ap=', '?ap=ZZZ', '?ap=%3Cb%3E', '?lap=YHZ', '?ap=YHZYHZ']) {
    const other = await open({ search, storage: { settings_airport: 'YUL' } });
    assert.ok(other.$('airport').value.endsWith('(YUL)'), search + ': the last one used here');
    assert.equal(other.store.get('settings_airport'), 'YUL');
  }
  // small letters, and other words in the address
  const low = await open({ search: '?x=1&ap=yqb', section: 'airport' });
  assert.ok(low.$('airport').value.endsWith('(YQB)'));
  assert.equal(low.win.location.hash, '#airport');
});

// ═══ WHAT WAS BROKEN ON THE PAGE (v24247) ═════════════════════════════════

const layerWords = (ui) => [...walk(ui.$('layers'))].map((n) => (n instanceof Text ? n.data : '')).join(' ');
/** Closing the tab: true when the page asks first. */
const leaving = (ui) => { const e = { asked: false, preventDefault() { e.asked = true; } }; ui.fire('beforeunload', e); return e.asked; };

test('the link to the departures board shows at every width; only the note that the sample is a drawing goes when narrow', async () => {
  const ui = await open();
  const a = ui.$('open-board');
  assert.equal(a.textContent, 'Open the departures board in a new tab');
  assert.equal(a.parentNode.className, 'hint board-link');
  // every rule that hides a line of the sample leaves the link
  const hides = CSS.split('\n').map((l) => l.match(/^\s*([.#a-z][^{}]*?)\s*\{[^}]*display:\s*none/i)).filter(Boolean).map((m) => m[1]);
  assert.ok(hides.includes('.sample .hint:not(.strong):not(.board-link)'), hides.join(' | '));
  for (const sel of hides) {
    if (/\.sample/.test(sel) && /\.hint|\bp\b|\ba\b/.test(sel)) assert.match(sel, /:not\(\.board-link\)/, sel + ' would hide the link');
    assert.doesNotMatch(sel.replace(/:not\([^)]*\)/g, ''), /board-link|open-board/, sel);
  }
  // a languages pick not saved yet: its line is a strong one, which no width hides, and the link carries it
  const f = ui.$('langs-main'); f.value = 'de'; send(f, 'change');
  assert.equal(ui.$('sample-langs').className, 'hint strong');
  assert.match(ui.$('open-board').getAttribute('href'), /&langs=de/);
});

test('leaving with something typed and not saved asks first: the airport name, a role, a half-filled panel; nothing typed, no question', async () => {
  // no logo: the boards show the name, so it can be typed (v24285)
  const ui = await open({ section: 'airport', more: (put) => put('airport:YQM', { displayName: NASTY, logoSize: 'small', tickerMessage: 'stays' }) });
  assert.equal(leaving(ui), false, 'nothing typed');
  ui.type('name', '  ' + NASTY + ' ');
  assert.equal(leaving(ui), false, 'the name as it is kept is no change');
  assert.ok(!ui.has('name-not-yet'));
  ui.type('name', 'Greater Moncton');
  assert.equal(ui.text('name-not-yet'), 'Not saved yet');
  assert.equal(leaving(ui), true, 'a typed name');
  // changing airport asks, and leaving drops the name
  send(ui.$('airport'), 'click'); ui.type('airport', 'yhz'); ui.key('Enter', ui.$('airport'));
  assert.equal(ui.panels(), 1, 'it asks');
  assert.match(layerWords(ui), /You picked or typed something for Moncton \(YQM\) and did not save it/);
  ui.click('answer-yes');
  await ui.until(() => ui.$('airport').value.endsWith('(YHZ)'), 'Halifax');
  assert.equal(leaving(ui), false, 'the typed name went with the airport');
  assert.deepEqual(ui.api.writes(), []);

  // a half-filled panel of Screens, Media and People; an empty one is nothing
  const panels = [
    ['screens', 'add-screen', () => ui.type('screen-name', 'Lobby')],
    ['media', 'add-file', () => { const n = ui.$('file'); n.files = [new File([PNG_BYTES], 'sale.png', { type: 'image/png' })]; send(n, 'change'); }],
    ['media', 'add-youtube', () => ui.type('youtube-address', 'https://youtu.be/abcDEF12345')],
    ['media', 'item-film', () => ui.type('item-seconds', '30')],
    ['media', 'item-film', () => ui.choose('item-flights-1')],
    ['media', 'item-pic', () => ui.type('item-name', 'Winter sale')],
    ['people', 'add-person', () => ui.type('person-name', 'gate.two')],
    ['people', 'role-desk', () => ui.choose('role-of-desk-2')],
    ['people', 'password-desk', () => ui.type('pass-1', 'x')]
  ];
  for (const [section, opens, fill] of panels) {
    ui.click('nav-' + section); await ui.until(() => ui.has(opens), opens);
    ui.click(opens);
    assert.equal(leaving(ui), false, opens + ': nothing filled in');
    fill();
    assert.equal(leaving(ui), true, opens + ': half filled');
    ui.key('Escape');
    // v24285 — every window asks first; on that question, Esc is Stay here
    assert.equal(ui.panels(), 2, opens + ': it asks'); assert.match(layerWords(ui), /It is lost if you close this window now\./);
    ui.key('Escape'); assert.equal(ui.panels(), 1, opens + ': Stay here'); assert.equal(leaving(ui), true, opens + ': still filled in');
    if (opens === 'add-screen') {
      assert.equal(ui.$('screen-name').value, 'Lobby');
      ui.click('cancel-screen'); assert.equal(ui.panels(), 2); ui.click('answer-no'); assert.equal(ui.panels(), 1);
      ui.click('cancel-screen');
    } else {
      // its Cancel asks too, and the X
      const button = (is) => [...walk(ui.$('layers'))].find((n) => n instanceof Element && n.tagName === 'button' && is(n));
      const cancel = button((b) => b.textContent === 'Cancel');
      assert.ok(cancel, opens + ': a Cancel'); send(cancel, 'click'); assert.equal(ui.panels(), 2, opens + ': Cancel asks'); ui.click('answer-no');
      send(button((b) => /(^| )x( |$)/.test(b.className)), 'click'); assert.equal(ui.panels(), 2, opens + ': the X asks');
    }
    ui.click('answer-yes');
    assert.equal(ui.panels(), 0, opens + ': closed');
    assert.equal(leaving(ui), false, opens + ': closed');
  }
  // a name typed back as it was is no change either
  ui.click('nav-media'); await ui.until(() => ui.has('item-pic'), 'the library');
  ui.click('item-pic'); ui.type('item-name', 'Winter sale'); ui.type('item-name', NASTY);
  assert.equal(leaving(ui), false);
  ui.key('Escape');

  // a role picked in its window and not saved: asked about on leaving and on signing out
  ui.click('nav-people'); await ui.until(() => ui.has('role-desk'), 'the people');
  ui.click('role-desk'); ui.choose('role-of-desk-2');
  assert.equal(leaving(ui), true, 'a role');
  ui.click('sign-out');
  assert.match(layerWords(ui), /Sign out without saving\?.*You picked or typed something and did not save it/);
  ui.click('answer-no');
  assert.ok(ui.$('signin').hidden, 'still signed in');
  ui.choose('role-of-desk-1');
  assert.equal(leaving(ui), false, 'back as it is: nothing to save');
  ui.key('Escape');
  assert.deepEqual(ui.api.writes(), [], 'none of it was sent');
});

test('a library picture that is the logo of an airport is not deleted: the page names the airports, the server refuses and names them too', async () => {
  const PIC = make({}).addresses.PICTURES;
  const ui = await open({ section: 'media', more: (put) => {
    put('airport:YQM', { displayName: 'Moncton', logo: { url: PIC + 'media-library/logo.png', library_id: 'logo' } });
    put('airport:YHZ', { logo: { url: PIC + 'media-library/logo.png?v=3' } });   // by its address alone
  } });
  ui.choose('kind-0');
  ui.click('item-logo');
  assert.equal(ui.text('item-logo-of'), 'It is the logo of Halifax (YHZ), Moncton (YQM).');
  ui.click('delete-item');
  assert.ok(!ui.has('answer-yes'), 'no way to delete it');
  assert.equal(ui.text('answer-no'), 'Close');
  assert.match(layerWords(ui), /"Moncton" cannot be deleted.*It is the logo of Halifax \(YHZ\), Moncton \(YQM\)\..*Under Airport, pick another logo for those airports or take their logo off\. Then this one can be deleted\./);
  ui.key('Escape');
  await ui.settled();
  assert.deepEqual(ui.api.writes(), []);
  // the server refuses a delete sent anyway, and names them; nothing goes
  const admin = await ui.api.login('admin');
  const r = await ui.api.fetch(ui.page.addresses.API + '/api/media-library/logo', { method: 'DELETE', headers: { Authorization: 'Bearer ' + admin } });
  assert.equal(r.status, 409);
  const said = await r.json();
  assert.deepEqual(said.airports, ['YHZ', 'YQM']);
  assert.match(said.error, /^It is the logo of YHZ, YQM: give them another logo, or take the logo off, first$/);
  assert.ok(ui.api.kept('media-library').items.some((i) => i.id === 'logo'));

  // a logo the page did not know of yet: the server's refusal names the airport, on the line
  ui.api.env.FIDS_USERS.m.set('airport:YUL', JSON.stringify({ logo: { url: PIC + 'media-library/pic.png', library_id: 'pic' } }));
  ui.click('item-pic'); ui.click('delete-item'); ui.click('answer-yes');
  assert.equal(await ui.line('library', /^Not deleted/), 'Not deleted: it is the logo of Montréal-Trudeau (YUL). Under Airport, pick another logo for that airport or take its logo off. Then this one can be deleted.');
  assert.ok(ui.api.kept('media-library').items.some((i) => i.id === 'pic'));
  await ui.until(() => { ui.click('item-pic'); const on = ui.has('item-logo-of'); ui.key('Escape'); return on; }, 'the page to know it now');

  // once an airport has another logo, or none, it can go: here Moncton takes its logo off on this page
  ui.api.env.FIDS_USERS.m.set('airport:YHZ', JSON.stringify({}));
  ui.click('nav-airport'); await ui.until(() => ui.has('logo-remove'), 'the logo');
  ui.click('logo-remove'); ui.click('answer-yes');
  await ui.line('logo', /^Removed/);
  ui.click('nav-media'); await ui.until(() => ui.has('kind-0'), 'the library');
  ui.choose('kind-0');
  await ui.until(() => {
    ui.click('item-logo'); ui.click('delete-item');
    if (/No airport has it as its logo\./.test(layerWords(ui))) return true;
    ui.key('Escape'); return false;
  }, 'the logos read again');
  assert.ok(!ui.has('item-logo-of'));
  ui.click('answer-yes');
  await ui.line('library', /^Deleted "Moncton"/);
  assert.ok(!ui.api.kept('media-library').items.some((i) => i.id === 'logo'));
});

test('colour sets: a name already used is refused; the repeated sets go with one question, and only exact repeats', async () => {
  const ui = await open({ more: (put) => put('airport:YQM', { theme: 'custom', customColors: COLOURS, presets: [
    { id: 'p_1', name: 'YQM', colors: COLOURS },
    { id: 'p_2', name: 'YQM', colors: { ...COLOURS } },                          // a repeat of p_1
    { id: 'p_3', name: 'YQM', colors: { ...COLOURS, bg: '#000000' } },           // the same name, other colours: stays
    { id: 'p_4', name: 'Night', colors: COLOURS },                               // another name, the same colours: stays
    { id: 'p_5', name: ' YQM ', colors: { ...COLOURS, accent: '#010203'.toUpperCase() } },  // a repeat, written differently
    { id: 'p_6', name: 'yqm', colors: COLOURS },                                 // other capitals: not the same name
    { id: 'p_7', name: 'Night', colors: COLOURS }                                // a repeat of p_4
  ] }) });
  // one name, one set: whatever its capitals or accents
  ui.type('set-name', ' níght '); ui.click('keep-set');
  assert.equal(ui.text('line-sets'), 'There is a set called "Night" already. Give this one another name.');
  assert.equal(leaving(ui), true, 'the typed name is kept, and not saved');
  ui.type('set-name', 'Evening'); ui.click('keep-set');
  await ui.line('sets', /^Kept as "Evening"/);
  assert.equal(leaving(ui), false);
  // the repeats: one press, one question, one write
  const before = ui.api.writes().length;
  ui.click('remove-sets');
  assert.equal(ui.text('drop-repeats'), 'Remove the repeated sets (3)');
  ui.click('drop-repeats');
  assert.match(layerWords(ui), /Remove 3 repeated sets\?.*The first of each stays\./);
  ui.click('answer-yes');
  assert.equal(await ui.line('drop-set', /^Removed/), 'Removed the repeated sets from Moncton (YQM). The first of each stays.');
  assert.equal(ui.api.writes().length, before + 1);
  assert.deepEqual(ui.api.kept('airport:YQM').presets.map((p) => p.id).filter((id) => id.length === 3), ['p_1', 'p_3', 'p_4', 'p_6']);
  assert.equal(ui.api.kept('airport:YQM').presets.length, 5, 'Evening stays');
  assert.ok(!ui.has('drop-repeats'), 'none left');
});

test('a logo uploaded from a file goes into the library too, and the files earlier uploads left in the airport\'s folder go', async () => {
  const PIC = make({}).addresses.PICTURES;
  const ui = await open({ section: 'airport', more: (put) => {
    put('airport:YQM', { displayName: 'Moncton', logo: { url: PIC + 'airports/yqm/logo.png?v=1', r2Key: 'airports/yqm/logo.png', position: 'center', size: 'small' } });
    put('airport:YHZ', { logo: { url: PIC + 'airports/yqm/logo.webp?v=1' } });   // another airport names one: it stays
  } });
  for (const k of ['airports/yqm/logo.png', 'airports/yqm/logo.svg', 'airports/yqm/logo.webp', 'airports/yhz/logo.png']) ui.api.files.set(k, 'x');
  const n = ui.$('logo-file'); n.files = [new File(['<svg/>'], 'new.svg', { type: 'image/svg+xml' })]; send(n, 'change');
  assert.equal(await ui.line('logo', /^Saved/), 'Saved for the departures, arrivals, baggage, check-in and air traffic boards at Moncton (YQM). Screens change within 2 minutes. It is in the library too, with the airport logos.');
  await ui.api.idle();   // the old files are cleared after the answer
  const logo = ui.api.kept('airport:YQM').logo;
  const item = ui.api.kept('media-library').items.find((i) => i.id === logo.library_id);
  assert.deepEqual([item.category, item.type, item.source, item.label, item.mimeType], ['airport-logo', 'image', 'upload', 'YQM logo', 'image/svg+xml']);
  assert.equal(logo.url, PIC + item.r2Key);
  assert.deepEqual([logo.position, logo.size, logo.r2Key], ['center', 'small', undefined], 'its place and size stay; the file is the library\'s');
  assert.deepEqual([...ui.api.files.keys()].sort(), ['airports/yhz/logo.png', 'airports/yqm/logo.webp', item.r2Key].sort(), 'Moncton\'s old files went; the one Halifax names, and Halifax\'s own, stay');
  // the page has it in the library at once: the picker shows it
  ui.click('logo-pick');
  assert.match(layerWords(ui), /YQM logo/);
});

test('the in-use check of a delete: by its file alone, an airline logo at the gates of an airport, a record that is not an object; a record not read refuses it', async () => {
  const PIC = make({}).addresses.PICTURES;
  const ui = await open({ section: 'media' });
  const admin = await ui.api.login('admin');
  const del = async (id) => { const r = await ui.api.fetch(ui.page.addresses.API + '/api/media-library/' + id, { method: 'DELETE', headers: { Authorization: 'Bearer ' + admin } }); return { status: r.status, said: await r.json() }; };
  const set = (k, v) => ui.api.env.FIDS_USERS.m.set(k, typeof v === 'string' ? v : JSON.stringify(v));
  ui.api.files.set('media-library/pic.png', 'x');
  // by its file alone (another address)
  set('airport:YHZ', { logo: { url: PIC + 'media-library/elsewhere.png', r2Key: 'media-library/pic.png' } });
  let r = await del('pic');
  assert.deepEqual([r.status, r.said.airports, r.said.airlines], [409, ['YHZ'], []]);
  set('airport:YHZ', {});
  // an airline logo that stands for an airline at the gates of an airport
  set('overrides:YQM', { AC: { url: PIC + 'media-library/pic.png?v=2', r2Key: null, library_id: null }, PD: { url: PIC + 'media-library/other.png' } });
  r = await del('pic');
  assert.deepEqual([r.status, r.said.airports, r.said.airlines], [409, [], [{ airline: 'AC', airport: 'YQM' }]]);
  assert.equal(r.said.error, 'It is the airline logo of AC at YQM: give it another logo, or take the logo off, first');
  // the page says it in its words
  ui.click('item-pic'); ui.click('delete-item'); ui.click('answer-yes');
  assert.equal(await ui.line('library', /^Not deleted/), 'Not deleted: at the gates, it stands for Air Canada (AC) at Moncton (YQM). Remove that first, in its window. Then this one can be deleted.');
  ui.api.env.FIDS_USERS.m.delete('overrides:YQM');
  // a record that is not an object: its text names it, so it is taken as a use
  set('airport:YUL', '{"logo":{"url":"' + PIC + 'media-library/pic.png"');
  r = await del('pic');
  assert.deepEqual([r.status, r.said.airports], [409, ['YUL']]);
  set('airport:YUL', '{"displayName":"Montreal"');   // names nothing
  // a record the store did not give: not known, so not deleted (503, try again)
  const get = ui.api.env.FIDS_USERS.get;
  ui.api.env.FIDS_USERS.get = async (k, o) => { if (k === 'airport:YOW') throw new Error('store busy'); return get(k, o); };
  set('airport:YOW', {});
  r = await del('pic');
  assert.equal(r.status, 503);
  assert.match(r.said.error, /not known whether this picture is a logo in use\. Try again in a minute$/);
  assert.ok(ui.api.kept('media-library').items.some((i) => i.id === 'pic'));
  assert.ok(ui.api.files.has('media-library/pic.png'));
  // read again, nothing names it: it goes
  ui.api.env.FIDS_USERS.get = get;
  r = await del('pic');
  assert.equal(r.status, 200);
  assert.ok(!ui.api.kept('media-library').items.some((i) => i.id === 'pic'));
  assert.ok(!ui.api.files.has('media-library/pic.png'));
});

test('the old logo files of an airport: one a Studio design, the library or an unreadable record names stays; a record not read leaves them all', async () => {
  const PIC = make({}).addresses.PICTURES;
  const api = await server(crypto.randomBytes(9).toString('hex'), (put) => {
    put('airport:YQM', { logo: { url: PIC + 'airports/yqm/logo.png?v=1', r2Key: 'airports/yqm/logo.png' } });
    put('studio:doc:YQM:d1', { els: [{ src: PIC + 'airports/yqm/logo.gif' }] });
    put('airport:YUL', '{"logo":{"url":"' + PIC + 'airports/yqm/logo.webp');   // not an object, but it names one
  });
  const lib = api.kept('media-library');
  lib.items.push({ id: 'jpg', type: 'image', category: 'airport-logo', source: 'upload', url: PIC + 'airports/yqm/logo.jpg', label: 'Old' });
  api.env.FIDS_USERS.m.set('media-library', JSON.stringify(lib));
  const OLD = ['png', 'gif', 'jpg', 'webp', 'svg'].map((x) => 'airports/yqm/logo.' + x);
  const upload = async () => {
    const t = await api.login('admin');
    const r = await api.fetch(make({}).addresses.API + '/api/airport-config/YQM/logo', { method: 'POST', headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'image/png' }, body: PNG_BYTES });
    assert.equal(r.status, 200);
    await api.idle();   // cleared after the answer
    return api.kept('media-library').items.find((i) => i.id === api.kept('airport:YQM').logo.library_id).r2Key;
  };
  for (const k of OLD) api.files.set(k, 'x');
  const first = await upload();
  assert.deepEqual([...api.files.keys()].sort(), ['airports/yqm/logo.gif', 'airports/yqm/logo.jpg', 'airports/yqm/logo.webp', first].sort(),
    'the one the airport had, and one nothing names, go; the Studio design\'s, the library\'s and the one the unreadable record names stay');
  // an airport record the store did not give may name one: every file stays
  for (const k of OLD) api.files.set(k, 'x');
  const get = api.env.FIDS_USERS.get;
  api.env.FIDS_USERS.get = async (k, o) => { if (k === 'airport:YUL') throw new Error('store busy'); return get(k, o); };
  const second = await upload();
  assert.deepEqual([...api.files.keys()].sort(), OLD.concat([first, second]).sort());
});

test('a person\'s row wraps in every window: a role not saved yet and four buttons never run off the card', () => {
  const block = (q) => { const i = CSS.indexOf(q); assert.ok(i !== -1, q); return CSS.slice(i, CSS.indexOf('\n}', i)); };
  const wide = block('@media (min-width: 801px) {');
  assert.match(wide, /\.rows\.people > li \{ flex-wrap: wrap; \}/);
  assert.match(wide, /\.rows\.people \.row-words \{ flex: 1 1 180px; \}/);
  assert.match(wide, /\.rows\.people \.actions \{ flex: 0 1 auto; flex-wrap: wrap; margin-left: auto; \}/);
  const phone = block('@media (max-width: 800px) {');
  assert.match(phone, /\.rows > li \{ flex-wrap: wrap; \}/);
  assert.match(phone, /\.rows \.actions \{ flex: 1 1 100%; flex-wrap: wrap;/);
  // the two windows meet: nothing between 800 and 801 px is left to the one-line rule
  assert.match(CSS, /\n\.rows \.actions \{ flex: none; flex-wrap: nowrap; \}/);
});

test('the airport name: an accent being composed is not drawn over, and Enter that ends it is no Save', async () => {
  const ui = await open({ section: 'airport', more: (put) => put('airport:YQM', { displayName: 'Old name' }) });
  const f = ui.$('name');
  f.value = 'Moncté'; send(f, 'input', { isComposing: true });
  assert.equal(ui.$('name'), f, 'the box is not drawn again in the middle of an accent');
  assert.ok(!ui.has('name-not-yet'));
  send(f, 'keydown', { key: 'Enter', isComposing: true });
  send(f, 'compositionend');
  assert.equal(ui.text('name-not-yet'), 'Not saved yet');
  assert.deepEqual(ui.api.writes(), [], 'the Enter that ended the accent saved nothing');
  // typing on draws only when the tag comes or goes
  const now = ui.$('name');
  now.value = 'Moncton'; send(now, 'input');
  assert.equal(ui.$('name'), now);
  ui.key('Enter', now);
  await ui.line('name', /^Saved/);
});

test('a file can be added as each kind of the library: an airline logo and a background too, as pictures; still an Admin only', async () => {
  const ui = await open({ section: 'media' });
  assert.deepEqual(ui.page.lists.UPLOAD_KINDS.map((k) => k.value), ['ads', 'airport-logo', 'airline-logo', 'background']);
  for (const [n, kind, refused] of [[2, 'airline-logo', 'A logo must be a picture.'], [3, 'background', 'A background must be a picture.']]) {
    ui.click('add-file'); ui.choose('file-kind-' + n);
    const pickFile = (f) => { const x = ui.$('file'); x.files = [f]; send(x, 'change'); };
    pickFile(new File(['v'], 'clip.mp4', { type: 'video/mp4' }));
    ui.click('upload');
    assert.equal(ui.text('line-file'), refused);
    pickFile(new File([PNG_BYTES], 'tail_fin.png', { type: 'image/png' }));
    ui.type('file-name', kind);
    ui.click('upload');
    assert.equal(await ui.line('library', new RegExp('^Added "' + kind)), 'Added "' + kind + '" to the library. ' + (kind === 'background' ? 'Pick it in Screens, Change, Background.' : 'Open it to pick the airline it stands for.'));
    assert.equal(ui.api.writes().pop().path, '/api/media-library/upload?label=' + kind + '&category=' + kind);
    assert.ok(ui.api.kept('media-library').items.some((i) => i.label === kind && i.category === kind && i.type === 'image'));
    assert.equal(ui.$('kind-' + (n + 1)).checked, true, 'the library shows that kind');
  }
  // the server takes them from an Admin only, as every library upload
  for (const who of ['desk', 'lobby']) {
    const t = await ui.api.login(who);
    const r = await ui.api.fetch(ui.page.addresses.API + '/api/media-library/upload?label=x&category=background', { method: 'POST', headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'image/png' }, body: 'picture' });
    assert.equal(r.status, 403, who);
  }
});

test('uploads: each hint says exactly what the server takes for that kind, the chooser offers only that, and a refusal says why', async () => {
  // v24251 — the server reads the kind from the file itself (UPLOAD_USES in
  // workers/fids-proxy.js): pictures for everything, videos for ads only, an
  // SVG for logos only, and only a plain one
  const ui = await open({ section: 'media' });
  const KINDS = [
    // v24285 — the short words; a file too big is said when it is picked
    ['ads', 'PNG, JPEG, WebP, GIF, MP4 or WebM.', 'image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm'],
    ['airport-logo', 'PNG, JPEG, WebP, GIF or SVG.', 'image/png,image/jpeg,image/webp,image/gif,image/svg+xml'],
    ['airline-logo', 'PNG, JPEG, WebP, GIF or SVG.', 'image/png,image/jpeg,image/webp,image/gif,image/svg+xml'],
    ['background', 'PNG, JPEG, WebP or GIF.', 'image/png,image/jpeg,image/webp,image/gif']
  ];
  ui.click('add-file');
  KINDS.forEach(([kind, words, accept], n) => {
    ui.choose('file-kind-' + n);
    assert.equal(ui.text('file-words'), words, kind);
    assert.equal(ui.$('file').getAttribute('accept'), accept, kind);
  });
  // the same lists as the server's
  for (const [use, kinds] of [['ads', 'png jpg webp gif mp4 webm'], ['background', 'png jpg webp gif'], ['logo', 'png jpg webp gif svg']]) {
    assert.ok(WORKER.includes('  ' + use + ': { kinds: [' + kinds.split(' ').map((k) => '"' + k + '"').join(', ') + ']'), use);
  }
  const pickFile = (f) => { const x = ui.$('file'); x.files = [f]; send(x, 'change'); };
  // an SVG is no ad, and the page says so before anything is sent
  ui.choose('file-kind-0');
  pickFile(new File(['<svg xmlns="http://www.w3.org/2000/svg"/>'], 'badge.svg', { type: 'image/svg+xml' }));
  ui.click('upload');
  assert.equal(ui.text('line-file'), 'An SVG picture can only be a logo.');
  assert.equal(ui.api.writes().length, 0);
  // a GIF is a picture the server takes, now offered too
  const GIF = new Uint8Array(Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64'));
  pickFile(new File([GIF], 'wave.gif', { type: 'image/gif' }));
  ui.type('file-name', 'Wave');
  ui.click('upload');
  await ui.line('library', /^Added "Wave"/);
  assert.ok(ui.api.kept('media-library').items.some((i) => i.label === 'Wave' && i.mimeType === 'image/gif'));
  // a file that only says it is a picture: the server refuses it, and the line says why
  ui.click('add-file');
  pickFile(new File([new Uint8Array([0x50, 0x4b, 0x03, 0x04, 20, 0])], 'vectors.png', { type: 'image/png' }));
  ui.type('file-name', 'Vectors');
  ui.click('upload');
  assert.equal(await ui.line('file', /^Not saved/), 'Not saved: an ad must be a PNG, JPEG, WebP or GIF picture, or an MP4 or WebM video, and this file is a ZIP package.');
  // an SVG logo is 5 MB at most, as the server has it, said before it is sent
  const sent = ui.api.writes().length;
  ui.choose('file-kind-1');
  pickFile(new File([new Uint8Array(6 * 1048576)], 'big.svg', { type: 'image/svg+xml' }));
  ui.click('upload');
  assert.equal(ui.text('line-file'), 'That file is 6.0 MB. The most is 5 MB.');
  assert.equal(ui.api.writes().length, sent);
  ui.key('Escape'); ui.click('answer-yes');

  // the logo on the Airport card
  ui.click('nav-airport'); await ui.until(() => ui.has('logo-file'), 'the Airport card');
  assert.equal(ui.text('logo-file-words'), 'PNG, JPEG, WebP, GIF or SVG, shown on white.');
  assert.equal(ui.$('logo-file').getAttribute('accept'), 'image/png,image/jpeg,image/webp,image/gif,image/svg+xml');
  const logo = (f) => { const x = ui.$('logo-file'); x.files = [f]; send(x, 'change'); };
  logo(new File(['<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>'], 'logo.svg', { type: 'image/svg+xml' }));
  assert.equal(await ui.line('logo', /^Not saved/), 'Not saved: an SVG logo must be a plain drawing, and this one holds an event handler (onload, onclick and the like).');
  logo(new File(['<svg xmlns="http://www.w3.org/2000/svg"><rect width="4" height="2" fill="#036"/></svg>'], 'logo.svg', { type: 'image/svg+xml' }));
  await ui.line('logo', /^Saved/);
  // and the words for a refusal from the server, as a sentence of their own
  const { words } = make({});
  assert.equal(words.notSavedLine(415, 'A logo must be a PNG, JPEG, WebP, GIF or SVG picture, and this file is a video'), 'Not saved: a logo must be a PNG, JPEG, WebP, GIF or SVG picture, and this file is a video.');
  assert.equal(words.notSavedLine(413, 'A picture can be 25 MB at most'), 'Not saved: the file is too big. A picture can be 25 MB at most.');
  assert.equal(words.notSavedLine(413, 'An SVG logo can be 5 MB at most.'), 'Not saved: the file is too big. An SVG logo can be 5 MB at most.');
  assert.equal(words.notSavedLine(413, ''), 'Not saved: the file is too big.');
  assert.equal(words.notSavedLine(415, ''), 'Not saved: the server refused it.');
});

// ═══ ESC, BACK, AND OUTSIDE ═══════════════════════════════════════════════

test('one press of Esc closes everything that is open, and leaves the page where it was; the next one goes back to the board', async () => {
  const ui = await open({ section: 'media' });
  const start = ui.where();
  ui.click('item-pic'); ui.click('delete-item');
  assert.equal(ui.panels(), 2, 'a question on top of a panel');
  const e = ui.key('Escape');
  assert.equal(ui.panels(), 0, 'one press, both closed');
  assert.equal(e.defaultPrevented, true);
  await ui.settled();
  assert.equal(ui.where(), start, 'and the browser is back on its own step');
  assert.ok(!ui.$('app').getAttribute('inert') && ui.$('app').getAttribute('inert') !== '', 'the page behind can be used again');
  assert.deepEqual(ui.went, [], 'and still on the page');
  // a key held down closes and no more
  ui.click('item-pic'); ui.key('Escape'); for (let i = 0; i < 5; i++) ui.key('Escape', null, { repeat: true });
  await ui.settled();
  assert.equal(ui.panels(), 0);
  assert.deepEqual(ui.went, [], 'holding the key does not leave');
  assert.equal(ui.win.location.hash, '#media');
  assert.deepEqual(ui.api.writes(), [], 'and it never counts as a yes');

  // a panel with a list dropped down in it
  ui.click('nav-screens'); await ui.until(() => ui.has('add-screen'), 'the screens');
  ui.click('add-screen'); send(ui.$('screen-airport'), 'click');
  assert.equal(ui.$('screen-airport-list').hidden, false);
  ui.key('Escape');
  assert.equal(ui.panels(), 0);
  assert.ok(!ui.has('screen-airport-list'));
  // the airport list at the top
  send(ui.$('airport'), 'click'); ui.key('Escape', ui.$('airport'));
  assert.equal(ui.$('airport-list').hidden, true);
  assert.equal(ui.$('airport').value, 'Moncton (YQM)');
  // with nothing open and nothing in a field, Esc is the way back (v24278)
  ui.$('main').focus();
  await ui.settled();
  ui.key('Escape'); await ui.settled();
  assert.deepEqual(ui.went.map((w) => w.url), ['https://fids.orionconnected.com/fids?ap=YQM']);
});

// ═══ BACK TO THE BOARD (v24278) ═══════════════════════════════════════════
// Esc with nothing open did nothing here, and no button led back to a board.
const BOARD = 'https://fids.orionconnected.com/';

test('Back to the board: Esc with nothing open, the button at the top and the one of the sign-in box all go to the board of the airport picked', async () => {
  const ui = await open({ section: 'media' });
  assert.match(ui.text('back-to-board'), /^\u2190 Back to the board/);
  ui.$('main').focus();
  ui.key('Escape'); await ui.settled();
  assert.deepEqual(ui.went, [{ url: BOARD + 'fids?ap=YQM', asked: false, at: 0 }]);
  assert.deepEqual(ui.closes, [], 'a tab nobody opened from a board is never closed');
  // the button, on an airport picked since
  const two = await open({ section: 'media' });
  send(two.$('airport'), 'click'); two.type('airport', 'YHZ'); two.key('Enter', two.$('airport')); await two.settled(40);
  two.click('back-to-board'); two.click('back-to-board'); await two.settled();
  assert.deepEqual(two.went.map((w) => w.url), [BOARD + 'fids?ap=YHZ'], 'pressed twice, gone once');
  // in a field the first Esc leaves the field, what was typed stays
  const three = await open({ section: 'media' });
  three.$('library-words').focus(); three.type('library-words', 'fil');
  const e = three.key('Escape'); await three.settled();
  assert.equal(e.defaultPrevented, true, 'a search field is not emptied');
  assert.notEqual(three.doc.activeElement, three.$('library-words'));
  assert.equal(three.$('library-words').value, 'fil');
  assert.deepEqual(three.went, []);
  three.key('Escape'); await three.settled();
  assert.equal(three.went.length, 1);
  // an accent being composed is the keyboard's
  const four = await open({ section: 'media' });
  four.$('main').focus(); four.key('Escape', null, { isComposing: true }); await four.settled();
  assert.deepEqual(four.went, []);
  // signed out: the field first, then the board; and the button
  const out = await open({ signIn: false });
  assert.equal(out.doc.activeElement.id, 'signin-name');
  out.key('Escape'); await out.settled(); assert.deepEqual(out.went, []);
  out.key('Escape'); await out.settled(); assert.deepEqual(out.went.map((w) => w.url), [BOARD + 'fids?ap=YQM']);
  const box = await open({ signIn: false });
  assert.match(box.text('signin-back'), /^\u2190 Back to the board/);
  // drawn at every width: no rule of the page hides it, and the picker beside it keeps its room
  assert.doesNotMatch(CSS.replace(/\.btn\.back kbd/g, ''), /(\.back|#back-to-board|#signin-back|\.top \.btn|\.on-navy)\s*\{[^}]*(display:\s*none|visibility:\s*hidden)/);
  assert.match(CSS, /\.finder\.airport \{[^}]*min-width: 220px/);
  box.click('signin-back'); await box.settled();
  assert.deepEqual(box.went.map((w) => w.url), [BOARD + 'fids?ap=YQM']);
});

test('Back to the board asks first when something is not saved, or is still on its way', async () => {
  const ui = await open();
  ui.choose('size-2'); ui.$('main').focus();
  ui.key('Escape');
  assert.equal(ui.panels(), 1);
  assert.match(ui.text('layers'), /Leave without saving\?/);
  ui.key('Escape'); await ui.settled();
  assert.equal(ui.panels(), 0, 'Esc is Stay here');
  assert.deepEqual(ui.went, []);
  assert.ok(ui.has('save-rows'), 'the pick is still there');
  ui.click('back-to-board'); ui.click('answer-no'); await ui.settled();
  assert.deepEqual(ui.went, []);
  ui.click('back-to-board'); ui.click('answer-yes'); await ui.settled(120);
  assert.deepEqual(ui.went, [{ url: BOARD + 'fids?ap=YQM', asked: false, at: 0 }], 'asked once, not again by the browser, and after the step of the question is gone');
  assert.deepEqual(ui.api.writes(), [], 'and nothing is saved by leaving');
  // a save under way
  const two = await open({ tuning: { againMs: 150 } });
  let once = true;
  two.api.breaks((m, p) => (m === 'PUT' && once ? ((once = false), 'offline') : null));
  two.choose('size-2'); two.click('save-rows'); two.$('main').focus();
  await new Promise((r) => setTimeout(r, 30));
  two.click('back-to-board');
  assert.match(two.text('layers'), /Leave without saving\?/);
  two.click('answer-no');
  await two.line('rows', /^Saved/);
  two.click('back-to-board'); await two.settled();
  assert.equal(two.went.length, 1, 'saved: no question');
  // signed out by the server with a change waiting: the sign-in box asks
  const three = await open();
  three.choose('size-2');
  three.api.breaks((m) => (m === 'PUT' ? { status: 401, error: 'no' } : null));
  three.click('save-rows'); await three.until(() => three.has('signin-back'), 'the sign-in box');
  await three.settled();
  three.click('signin-back');
  assert.match(three.text('signin'), /Leave without saving\?/);
  three.key('Escape');
  assert.ok(three.has('signin-pass'), 'Esc is Stay here');
  assert.ok(three.has('signin-again'), 'and the change still waits');
  three.click('signin-back'); three.click('signin-leave'); await three.settled();
  assert.deepEqual(three.went.map((w) => w.url), [BOARD + 'fids?ap=YQM']);
});

test('opened from a board (?from=): the tab closes, or goes to that board; the address is never taken from the link', async () => {
  // the browser closes it: the board is behind it
  const ui = await open({ search: '?ap=YHZ&from=gids&gate=4', section: 'media', closable: true });
  assert.equal(ui.win.location.search, '', 'it leaves the address');
  assert.equal(ui.win.location.hash, '#media');
  ui.$('main').focus(); ui.key('Escape'); await ui.settled(60);
  assert.equal(ui.win.closed, true);
  assert.deepEqual(ui.went, []);
  // the browser keeps it open: that board, at that gate
  const kept = await open({ search: '?ap=YHZ&from=gids&gate=c77', section: 'media' });
  kept.click('back-to-board'); await kept.settled(60);
  assert.equal(kept.closes.length, 1);
  assert.deepEqual(kept.went.map((w) => w.url), [BOARD + 'gids?ap=YHZ&gate=C77']);
  // another airport picked since: its gate board, not the gate of the other one
  const moved = await open({ search: '?ap=YHZ&from=gids&gate=4', section: 'media' });
  send(moved.$('airport'), 'click'); moved.type('airport', 'YQM'); moved.key('Enter', moved.$('airport')); await moved.settled(40);
  moved.click('back-to-board'); await moved.settled(60);
  assert.deepEqual(moved.went.map((w) => w.url), [BOARD + 'gids?ap=YQM']);
  const belt = await open({ search: '?ap=YHZ&from=bids', section: 'media' });
  belt.click('back-to-board'); await belt.settled(60);
  assert.deepEqual(belt.went.map((w) => w.url), [BOARD + 'bids?ap=YHZ']);
  // signed out, from a board: the same way back
  const out = await open({ search: '?ap=YHZ&from=bids', signIn: false });
  out.click('signin-back'); await out.settled(60);
  assert.deepEqual([out.closes.length, out.went.map((w) => w.url)], [1, [BOARD + 'bids?ap=YHZ']]);
  // anything else is no board: never closed, and the departures board
  for (const bad of ['https://example.com/', 'javascript:alert(1)', 'constructor', 'toString', 'settings', 'studio', '//example.com', '']) {
    const p = await open({ search: '?ap=YHZ&from=' + encodeURIComponent(bad), signIn: false });
    p.click('signin-back'); await p.settled(60);
    assert.deepEqual([p.closes.length, p.went.map((w) => w.url)], [0, [BOARD + 'fids?ap=YHZ']], bad);
  }
  const gate = await open({ search: '?ap=YHZ&from=gids&gate=' + encodeURIComponent('4&x=1'), signIn: false });
  gate.click('signin-back'); await gate.settled(60);
  assert.deepEqual(gate.went.map((w) => w.url), [BOARD + 'gids?ap=YHZ']);
});

test('Back on a phone closes what is open, all of it, and stays on the page', async () => {
  const ui = await open({ section: 'media' });
  const start = ui.where();
  for (let i = 0; i < 3; i++) {
    ui.click('item-pic'); ui.click('delete-item'); await ui.settled();
    assert.equal(ui.where(), start + 1, 'one step for Back to use up, however much is open');
    ui.win.history.back(); await ui.settled();
    assert.equal(ui.panels(), 0);
    assert.equal(ui.where(), start);
  }
  // closing one thing and opening the next in the same press keeps the step
  ui.click('item-pic'); ui.key('Escape'); ui.click('item-film'); await ui.settled();
  assert.equal(ui.panels(), 1);
  ui.win.history.back(); await ui.settled();
  assert.equal(ui.panels(), 0);
  assert.equal(ui.win.left, false);
});

test('every panel has an X, and a press outside closes it', async () => {
  const ui = await open({ section: 'media' });
  ui.click('item-pic');
  const x = [...walk(ui.$('layers'))].find((n) => n instanceof Element && n.getAttribute('aria-label') === 'Close');
  send(x, 'click');
  assert.equal(ui.panels(), 0);
  ui.click('item-pic');
  const shade = ui.$('layers').childNodes[0];
  send(ui.$('item-name'), 'pointerdown');
  assert.equal(ui.panels(), 1, 'a press inside does not');
  send(shade, 'pointerdown');
  assert.equal(ui.panels(), 0);
});

// ═══ NOTHING FROM THE SERVER IS TRUSTED ═══════════════════════════════════

test('names from the server are drawn as words, never as markup', async () => {
  const ui = await open();
  const look = (where) => {
    let seen = 0;
    for (const n of walk(ui.doc)) {
      if (n instanceof Text && n.data.includes(NASTY)) seen++;
      if (!(n instanceof Element)) continue;
      assert.ok(!(n.tagName === 'img' && n.getAttribute('src') === 'x'), where);
      for (const [k, v] of n.attributes) {
        assert.doesNotMatch(k, /^on|^style$/i, where + ': ' + k);
        if (/^(src|href)$/.test(k)) assert.match(v, /^(https:\/\/pub-[0-9a-f]+\.r2\.dev\/|https:\/\/fids\.orionconnected\.com\/)/, where + ': ' + v);
      }
      if (n.tagName === 'a') assert.equal(n.getAttribute('rel'), 'noopener noreferrer');
    }
    return seen;
  };
  let seen = look('look');
  for (const s of ['screens', 'airport', 'media', 'people']) {
    ui.click('nav-' + s); await ui.until(() => !/Reading /.test(ui.words()), s); await ui.settled();
    seen += look(s);
  }
  ui.click('nav-media'); ui.click('item-pic'); seen += look('an item');
  assert.ok(seen >= 6, 'the hostile name really was on the page (' + seen + ')');
});

test('the source never writes HTML, runs text as code or sets a style attribute', () => {
  const code = PAGE.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '');
  for (const bad of [/innerHTML/, /outerHTML/, /insertAdjacentHTML/, /document\.write/, /\beval\(/, /new Function/, /setAttribute\('style'/, /srcdoc/, /DOMParser/, /javascript:/]) assert.doesNotMatch(code, bad);
});

test('only a six-digit colour reaches a style, and only our own picture store a src', async () => {
  const ui = await open({ section: 'media' });
  ui.click('item-bad');
  assert.match(ui.$('layers').textContent, /This page cannot show it/);
  ui.key('Escape');
  ui.api.env.FIDS_USERS.m.set('airport:YHZ', JSON.stringify({ theme: 'custom', customColors: { bg: 'red;background:url(//x)', rowOdd: '#12345', text: '#ABCDEF' }, presets: [null, 7, { id: 'p', name: {}, colors: { bg: 'url(x)' } }] }));
  ui.click('nav-look'); send(ui.$('airport'), 'click'); ui.type('airport', 'YHZ'); ui.key('Enter', ui.$('airport'));
  await ui.until(() => ui.has('colour-odd') && /Halifax/.test(ui.words()), 'the look of Halifax');
  for (const n of walk(ui.$('main'))) if (n instanceof Element) for (const [k, v] of Object.entries(n.style.set)) if (k !== '--board-font') assert.match(v, /^#[0-9a-f]{6}$/, k);
});

// ═══ EVERY CHOICE IS ONE THE SERVER AND THE BOARDS TAKE ═══════════════════

const listOf = (src, re, what) => { const m = re.exec(src); assert.ok(m, 'cannot find ' + what + ' in its source'); return new Function('return ' + m[1])(); };
const values = (list) => list.flatMap((o) => [o.value, ...(o.same || [])]).sort();

test('fonts, row sizes, icons and bottoms are the server\'s own lists', () => {
  const { lists } = make({});
  assert.deepEqual(lists.FONTS.flatMap((g) => g.items.map((f) => f.value)).sort(), [...listOf(WORKER, /const BULK_FONT_KEYS = (?:new Set\()?(\[[^\]]*\])/, 'the fonts')].filter(Boolean).sort());
  const field = (name) => listOf(WORKER, new RegExp('(\\[[^\\]]*\\])\\.(?:includes|indexOf)\\([^)]*\\b' + name + '\\b'), name);
  assert.deepEqual(values(lists.ROW_SIZES), [...field('logoSize')].sort());
  assert.deepEqual(values(lists.WEATHER_ICONS), [...field('wxIcons')].sort());
  assert.deepEqual(values(lists.FLOORS), [...field('floor')].sort());
  // v24277 — how often a video plays: the server's values, and the minutes the gate screens count
  assert.deepEqual(values(lists.VIDEO_EVERY), [...listOf(WORKER, /const VIDEO_EVERY = (\[[^\]]*\])/, 'the video choices')].sort());
  const ve = CORE.indexOf('function fidsVideoEvery(');
  const every = new Function(/\nvar FIDS_VIDEO_USUAL = \d+;/.exec(CORE)[0] + CORE.slice(ve, CORE.indexOf('\n}\n', ve) + 2) + 'return fidsVideoEvery;')();
  assert.deepEqual(lists.VIDEO_EVERY.map((o) => [every(o.value), o.label]), [[0, 'Every round'], [10, 'One every 10 minutes'], [15, 'One every 15 minutes (usual)'], [30, 'One every 30 minutes'], [60, 'One an hour'], [-1, 'No videos']]);
  // v24280 — the row colours are a set of colours now (rowColours). Of the older
  // choice the page still reads that one word, and empties it with a pick.
  assert.deepEqual([...field('rowPalette')].sort(), ['', 'airport']);
  assert.match(PAGE, /stored\(\)\.rowPalette === 'airport'/);
  // and the boards paint the logo colours for that one word (_fidsAirportRowPalOf)
  assert.match(CORE, /function _fidsAirportRowPalOf\(cfg\) \{\n  return \(cfg && cfg\.rowPalette === 'airport'\) \? 'airport' : '';/);
  // the airport logo sizes: what the page sends is what the server keeps and the boards draw
  const sizes = listOf(WORKER, /const AIRPORT_LOGO_SIZES = (\[[^\]]*\])/, 'the airport logo sizes');
  assert.deepEqual(lists.LOGO_SIZES.map((o) => o.value).sort(), [...sizes].sort());
  const at = CORE.indexOf('function _fidsApLogoScale(');
  const scale = new Function(CORE.slice(at, CORE.indexOf('\n}\n', at) + 2) + 'return _fidsApLogoScale;')();
  for (const s of sizes) assert.ok(scale(s) > 0 && scale(s) <= 1, s);
  assert.equal(lists.LOGO_SIZES.find((o) => (o.same || []).includes('')).value, 'large', 'nothing stored is Large, as on the boards');
});

test('looks, airline column, boards, roles, media kinds and limits are theirs too', () => {
  const { lists } = make({});
  const all = (l) => l.map((o) => o.value).sort();
  assert.deepEqual(all(lists.THEMES), Object.keys(listOf(CORE, /_ALLOWED_THEMES\s*=\s*(\{[^}]*\})/, 'the looks')).sort());
  // v24234 — the looks of the night look: the server's and the boards' own
  assert.deepEqual(all(lists.DAY_NIGHT_LOOKS), [...listOf(WORKER, /const DAY_NIGHT_LOOKS = (\[[^\]]*\])/, 'the night looks')].sort());
  assert.deepEqual(all(lists.DAY_NIGHT_LOOKS), [...listOf(CORE, /var FIDS_DN_LOOKS = (\[[^\]]*\])/, 'the night looks of the boards')].sort());
  // and the messages for the scrolling bar: the server's ids, each with its words on the boards
  assert.deepEqual(all(lists.TICKER_MESSAGES), [...listOf(WORKER, /const TICKER_MESSAGE_IDS = (\[[^\]]*\])/, 'the messages')].sort());
  assert.match(CORE, /airlineStyle === 'emblem'/);
  assert.deepEqual(all(lists.AIRLINE_COLUMN), ['emblem', 'full']);
  assert.deepEqual(all(lists.SCREEN_BOARDS), [...listOf(WORKER, /const SCREEN_BOARDS = (\[[^\]]*\])/, 'the boards')].sort());
  assert.deepEqual(all(lists.ROLES), ['admin', 'operator', 'viewer']);
  for (const r of all(lists.ROLES)) assert.match(WORKER, new RegExp('["\']' + r + '["\']'));
  const kinds = listOf(WORKER, /ALLOWED_CATEGORIES = (\[[^\]]*\])/, 'the media kinds');
  assert.deepEqual(all(lists.MEDIA_KINDS), [...kinds].sort());
  for (const k of all(lists.UPLOAD_KINDS)) assert.ok(kinds.includes(k), k);
  // v24251 — the limits as the server reads each upload (takeUpload)
  assert.ok(WORKER.includes(`{ image: ${lists.LIMITS.image} * UPLOAD_MB, video: ${lists.LIMITS.video} * UPLOAD_MB }`), 'a picture and a video of the library');
  assert.ok(WORKER.includes(`takeUpload(request, "logo", { image: ${lists.LIMITS.logo} * UPLOAD_MB })`), 'an airport logo');
  assert.ok(WORKER.includes(`served: "image/svg+xml; charset=utf-8", most: ${lists.LIMITS.svg} * UPLOAD_MB,`), 'an SVG, on every route');
  assert.ok(WORKER.includes('SCREEN_ID_RE = ' + lists.SCREEN_CODE), 'the code on a TV');
  assert.ok(WORKER.includes(String(lists.GATE) + '.test(gate)'), 'a gate');
});

test('the airports are the ones whose boards run, each once and named', () => {
  const { lists } = make({});
  const from = CORE.indexOf('const FIDS_LIVE_AIRPORTS = new Set([');
  const body = CORE.slice(CORE.indexOf('[', from), CORE.indexOf(']);', from) + 1).replace(/\/\/.*$/gm, '');
  const live = new Function('return ' + body)();
  assert.ok(live.length > 50);
  const codes = lists.AIRPORTS.map((a) => a[0]);
  assert.deepEqual([...codes].sort(), [...live].sort());
  assert.equal(new Set(lists.AIRPORTS.map((a) => a[1])).size, codes.length, 'two airports share a name');
  for (const [code, name] of lists.AIRPORTS) assert.ok(name && name !== code, code);
});

test('the sample paints each look as the boards do', () => {
  const { lists, colours } = make({});
  const sheet = read('fids-current', 'css', 'flight-display.css').toLowerCase() + read('fids-current', 'css', 'display-overrides.css').toLowerCase();
  for (const t of lists.THEMES.filter((x) => x.paint)) for (const c of Object.values(t.paint)) assert.ok(sheet.includes(c) || c === '#ffffff', t.value + ' ' + c);
  // and keeps the boards' rule for words that cannot be read (_fidsInk)
  const from = CORE.indexOf('function _fidsRelLum('), to = CORE.indexOf('function _fidsStatusInk(');
  const ink = new Function(CORE.slice(from, to) + '\nreturn _fidsInk;')();
  for (const a of ['#ffffff', '#111111', '#d8e2ec', '#ffd200', '#16283c', '#7f7f7f']) for (const b of ['#f2f5f8', '#0b3c9b', '#2da4c4', '#e7e3dd', '#767676']) assert.equal(colours.readable(a, b), ink(a, b), a + ' on ' + b);
  // every font the sample names is one this page carries
  for (const f of lists.FONTS.flatMap((g) => g.items)) assert.ok(CSS.includes('font-family: ' + f.family + ';'), f.family);
});

// ═══ THE FOLDER, THE HEADERS, THE DEPLOY ══════════════════════════════════

test('the page is a site of its own: not among the boards\' files, and with no server code', () => {
  assert.ok(!fs.existsSync(path.join(ROOT, 'fids-current', 'settings-site')));
  const cfg = JSON.parse(read('settings-site', 'wrangler.jsonc').replace(/^\s*\/\/.*$/gm, ''));
  assert.equal(cfg.name, 'fids-settings');
  assert.equal(cfg.main, undefined, 'files only');
  assert.equal(cfg.assets.directory, 'public');
  // a route, more specific than the boards' wildcard route: a custom domain
  // would lose to that wildcard and the board page would answer here
  assert.deepEqual(cfg.routes, [{ pattern: 'settings.orionconnected.com/*', zone_name: 'orionconnected.com' }]);
  assert.equal(cfg.workers_dev, false); assert.equal(cfg.preview_urls, false);
  assert.deepEqual(fs.readdirSync(SITE).sort(), ['public', 'wrangler.jsonc']);
  assert.deepEqual(fs.readdirSync(PUBLIC).sort(), ['_headers', 'colours.js', 'fonts', 'icon.svg', 'index.html', 'settings.css', 'settings.js', 'words-fr.js']);
  const site = JSON.parse(read('wrangler.jsonc').replace(/^\s*\/\/.*$/gm, '').replace(/,(\s*[}\]])/g, '$1'));
  assert.notEqual(site.name, cfg.name);
});

test('the headers: no inline script, one server to talk to, never framed, kept or indexed', () => {
  const { addresses } = make({});
  const head = (name) => { const m = new RegExp('^  ' + name + ': (.*)$', 'm').exec(HEADERS); assert.ok(m, name); return m[1]; };
  const csp = Object.fromEntries(head('Content-Security-Policy').split(';').map((d) => { const [k, ...v] = d.trim().split(/\s+/); return [k, v.join(' ')]; }));
  assert.equal(csp['default-src'], "'none'");
  assert.equal(csp['script-src'], "'self'");
  assert.equal(csp['style-src'], "'self'");
  assert.doesNotMatch(HEADERS, /unsafe-|\*\.|data:|blob:/);
  // v24280 — two addresses of the boards too, and nothing else of theirs: the
  // one that hands out a logo (its colours are read there) and the folder of
  // the airlines' pictures the sample shows
  const boards = addresses.BOARDS.replace(/\/$/, '');
  assert.equal(boards, 'https://fids.orionconnected.com');
  assert.equal(csp['connect-src'], addresses.API + ' ' + boards + '/logoimg');
  assert.equal(addresses.API, /FIDS_API_BASE\s*=\s*[^;]*?'(https:[^']+)'/.exec(CORE)[1], 'the server the boards use');
  // v24285 — and the small pictures of the stock search, from the stock site itself
  assert.equal(csp['img-src'], "'self' " + addresses.PICTURES.replace(/\/$/, '') + ' ' + boards + '/logoimg ' + boards + '/logos/airline-tiles/ https://static.vecteezy.com');
  assert.equal(HEADERS.split(boards).length, 4, 'in those three places and no other');
  assert.equal(csp['media-src'], addresses.PICTURES.replace(/\/$/, ''));
  assert.ok(WORKER.includes(addresses.PICTURES.replace(/\/$/, '')), 'the store the server writes to');
  for (const none of ['form-action', 'base-uri', 'frame-ancestors', 'trusted-types']) assert.equal(csp[none], "'none'", none);
  assert.equal(csp['require-trusted-types-for'], "'script'");
  assert.equal(head('Cache-Control'), 'no-store');
  assert.equal(head('Referrer-Policy'), 'no-referrer');
  assert.match(head('X-Robots-Tag'), /noindex/);
  assert.equal(head('X-Content-Type-Options'), 'nosniff');
  // and the page keeps to them
  assert.doesNotMatch(HTML, /<script(?![^>]*\bsrc=)|\son\w+=|\sstyle=|<style/i);
  assert.match(HTML, /<meta name="robots" content="noindex, nofollow">/);
  assert.doesNotMatch(CSS, /url\((?!['"]fonts\/)/);
});

test('nothing on the page is under 14 pixels, and every font file it names is there', () => {
  for (const m of CSS.matchAll(/font(?:-size)?:[^;{}]*?([\d.]+)px/g)) assert.ok(Number(m[1]) >= 14, m[0]);
  // v24280 — the sample is a picture of a board that keeps its shape: 14 pixels
  // or more beside the cards, and smaller only with a narrower picture
  const sample = [...CSS.matchAll(/--text: ([^;]+);/g)].map((m) => m[1]);
  assert.equal(sample.length, 3, 'one size of words for each row size');
  for (const t of sample) { const m = /^min\(([\d.]+)cqw, ([\d.]+)px\)$/.exec(t); assert.ok(m && Number(m[2]) >= 14 && Number(m[1]) * 5.58 >= 14, t); }
  const named = new Set([...CSS.matchAll(/fonts\/([\w-]+\.woff2)/g)].map((m) => m[1]));
  const there = fs.readdirSync(path.join(PUBLIC, 'fonts'));
  assert.deepEqual([...named].sort(), there.filter((f) => f.endsWith('.woff2')).sort());
  assert.ok(there.includes('BricolageGrotesque-OFL.txt'), 'its licence asks to travel with it');
  // v24298 - Orion Nord, the board face (Horizon 1.9.1 since v24316: a new
  // version has new file names, a browser may keep a file here for a day), and
  // the two licences of its letters
  for (const f of ['OrionNordHorizon191Text-Regular.woff2', 'OrionNordHorizon191Text-Medium.woff2', 'OrionNordHorizon191Text-Bold.woff2', 'OrionNordHorizon191Text-Heavy.woff2', 'OrionNord-OFL.txt', 'WorkSans-OFL.txt']) assert.ok(there.includes(f), f);
  assert.ok(!there.some((f) => /heritage/i.test(f)), 'AC Heritage 1965 is kept private: never in a public folder');
  assert.ok(!there.some((f) => /possibility/i.test(f)), 'its licence does not allow passing it on');
});

test('this page ships in a workflow of its own, by hand only, and the boards\' deploy does not know it', () => {
  const boards = read('.github', 'workflows', 'deploy.yml');
  assert.doesNotMatch(boards.replace(/^\s*#.*$/gm, ''), /settings/i, 'the boards\' deploy is untouched');
  const yml = read('.github', 'workflows', 'deploy-settings.yml');
  const live = yml.split('\n').filter((l) => l.trim() && !l.trim().startsWith('#')).join('\n');
  // by hand only: a merge to main never ships this page by itself
  assert.match(live, /\non:\n  workflow_dispatch:\n/);
  assert.doesNotMatch(live, /^\s*(push|pull_request|pull_request_target|schedule|workflow_run):/m);
  assert.match(live, /concurrency:\n  group: deploy-settings\n/);
  assert.notEqual(/group: (\S+)/.exec(boards)[1], 'deploy-settings');
  assert.match(live, /ref: main/);
  const order = live.split('\n').filter((l) => /^\s*(-\s*)?(run|uses):/.test(l)).join('\n');
  assert.ok(order.indexOf('settings-page.test.js') >= 0 && order.indexOf('settings-page.test.js') < order.indexOf('wrangler-action'), 'the test before the deploy');
  assert.match(live, /wranglerVersion: '4\.144\.0'\n          workingDirectory: settings-site\n/);
  assert.match(live, /apiToken: \$\{\{ secrets\.CLOUDFLARE_API_TOKEN \}\}/);
  for (const l of live.split('\n')) if (/^\s*(-\s*)?run:/.test(l)) assert.doesNotMatch(l, /secrets\./);
  assert.doesNotMatch(live, /fids-proxy|--config/);
  // the check fails on a board page: the wildcard route answers 200 too
  assert.match(live, /seq 1 20/); assert.match(live, /sleep 15/);
  assert.match(live, /<title>Settings<\/title>/); assert.match(live, /src="settings\.js"/); assert.match(live, /! grep -q 'FIDS — '/);
  assert.match(read('fids-current', 'index.html'), /<title>FIDS — /, 'what the board page is told apart by');
  assert.match(HTML, /<title>Settings<\/title>/); assert.match(HTML, /src="settings\.js"/);
});

// v24238 — one tool: the Template Designer is retired (/designer lands on
// the Studio), and the Studio opens for the airport chosen here
test('Design opens the Display Studio itself, for the airport, for every role, in a new tab', async () => {
  for (const who of [undefined, 'desk', 'lobby']) {
    const ui = await open(who ? { who } : {});
    // v24285 — the side column opens the Studio directly
    const a = ui.$('nav-design');
    assert.equal(a.tagName, 'a', String(who));
    assert.match(a.getAttribute('href'), /^https:\/\/fids\.orionconnected\.com\/studio\/\?ap=YQM&from=settings$/, String(who));
    assert.equal(a.getAttribute('target'), '_blank');
    assert.match(a.getAttribute('rel'), /noopener/);
    assert.ok(!ui.has('open-designer'), String(who));
    send(ui.$('airport'), 'click'); ui.type('airport', 'yhz'); ui.key('Enter', ui.$('airport'));
    await ui.until(() => /ap=YHZ&/.test(ui.$('nav-design').getAttribute('href')), 'the Studio of Halifax');
    assert.deepEqual(ui.api.writes(), []);
  }
});
