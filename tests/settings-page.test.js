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
const CSS = read('settings-site', 'public', 'settings.css');
const HTML = read('settings-site', 'public', 'index.html');
const HEADERS = read('settings-site', 'public', '_headers');
const WORKER = read('workers', 'fids-proxy.js');
const CORE = read('fids-current', 'js', 'fids-core.js');

const make = (window) => {
  // The file is a plain browser script: run it with this window, as a <script>
  // would, and take what it hands to a test instead of starting by itself.
  const module = { exports: {} };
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
  scrollIntoView() {}
  // Writing markup is what a page must never do with a name from the server.
  set innerHTML(v) { throw new Error('innerHTML was used: ' + v); }
  set outerHTML(v) { throw new Error('outerHTML was used: ' + v); }
  insertAdjacentHTML() { throw new Error('insertAdjacentHTML was used'); }
}
function* walk(n) { yield n; for (const c of n.childNodes) yield* walk(c); }

function browser({ fetch, storage = {}, hash = '' }) {
  const doc = new Node(null, '#document');
  doc.ownerDocument = doc; doc.listeners = {}; doc.hidden = false; doc.title = '';
  doc.addEventListener = (t, f) => { (doc.listeners[t] = doc.listeners[t] || []).push(f); };
  doc.createElement = (t) => new Element(doc, t);
  doc.createElementNS = (ns, t) => new Element(doc, t);
  doc.createTextNode = (t) => new Text(doc, String(t));
  doc.getElementById = (id) => { for (const n of walk(doc)) if (n instanceof Element && n.id === id) return n; return null; };
  const body = doc.createElement('body'); doc.body = body; doc.activeElement = body; doc.appendChild(body);
  for (const id of ['signin', 'app', 'layers', 'announcer']) { const d = doc.createElement('div'); d.setAttribute('id', id); body.appendChild(d); }
  const store = new Map(Object.entries(storage));
  const steps = [{ state: null, hash }]; let at = 0;
  const listeners = {};
  const fire = (t, e) => (listeners[t] || []).forEach((f) => f(e || {}));
  const win = {
    document: doc, setTimeout, clearTimeout, atob, scrollTo() {},
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); } },
    get location() { return { hash: steps[at].hash }; },
    history: {
      get state() { return steps[at].state; },
      pushState(s) { steps.splice(at + 1); steps.push({ state: s, hash: steps[at].hash }); at++; },
      replaceState(s, t, url) { steps[at] = { state: s, hash: url || steps[at].hash }; },
      back() { setTimeout(() => { if (at > 0) { at--; fire('popstate'); } else win.left = true; }, 0); }
    },
    addEventListener(t, f) { (listeners[t] = listeners[t] || []).push(f); },
    fetch, left: false
  };
  return { win, doc, store, fire, steps, where: () => at };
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
const COLOURS = { accent: '#010203', hdr: '#040506', hdrText: '#ffd200', bg: '#002b7f', rowOdd: '#0b3c9b', rowEven: '#1a4fb5', text: '#ffffff' };

async function server(password) {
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
  put('media-assignments', { airlines: { AC: { videos: { mode: 'rotate', itemIds: ['film'], primaryId: 'film' }, images: { mode: 'primary', itemIds: ['pic'], primaryId: 'pic' } }, PD: { videos: { mode: 'rotate', itemIds: [], primaryId: null }, images: { mode: 'rotate', itemIds: ['pic'], primaryId: 'pic' } } } });
  put('screens', { v: 1, screens: { GATE44: { name: NASTY, airport: 'YQM', board: 'gids', gate: '4' } } });
  put('dry-dock', { v: 1, docked: ['SYD'] });

  const sent = [];
  let fault = null;
  const fetch = async (url, o = {}) => {
    assert.ok(url.startsWith(addresses.API + '/'), 'a request to another address: ' + url);
    const p = url.slice(addresses.API.length), method = o.method || 'GET';
    let body; try { body = typeof o.body === 'string' ? JSON.parse(o.body) : o.body; } catch (e) { body = o.body; }
    sent.push({ method, path: p, body, auth: (o.headers || {}).Authorization || '' });
    const f = fault && fault(method, p);
    if (f === 'offline') throw new TypeError('Failed to fetch');
    if (f) return new Response(JSON.stringify(f.body || { error: f.error }), { status: f.status });
    return worker.fetch(new Request(url, { method, headers: o.headers, body: method === 'GET' ? undefined : o.body }), env, { waitUntil() {}, passThroughOnException() {} });
  };
  return {
    fetch, sent, files, env,
    kept: (k) => JSON.parse(env.FIDS_USERS.m.get(k) || 'null'),
    writes: () => sent.filter((s) => s.method !== 'GET' && s.path !== '/auth/login'),
    breaks: (f) => { fault = f; }
  };
}

async function open({ who = 'admin', section = 'look', signIn = true } = {}) {
  const password = crypto.randomBytes(9).toString('hex');
  const api = await server(password);
  const b = browser({ fetch: api.fetch, hash: '#' + section });
  const page = make(b.win);
  page.tuning.writeGapMs = 0; page.tuning.againMs = 0;
  page.start();
  const $ = (id) => { const n = b.doc.getElementById(id); assert.ok(n, 'nothing on the page is called #' + id); return n; };
  const ui = {
    ...b, page, api, $, password,
    has: (id) => !!b.doc.getElementById(id),
    text: (id) => $(id).textContent,
    settled: async (ms = 25) => { await new Promise((r) => setTimeout(r, ms)); },
    until: async (f, what) => { for (let i = 0; i < 300; i++) { if (f()) return; await new Promise((r) => setTimeout(r, 10)); } assert.fail('waited too long for ' + what); },
    click: (id) => { const n = $(id); assert.ok(!n.disabled, '#' + id + ' is switched off'); return send(n, 'click'); },
    choose: (id) => { const n = $(id); assert.ok(!n.disabled, '#' + id + ' is switched off'); n.checked = true; return send(n, 'change'); },
    type: (id, text) => { const n = $(id); n.value = text; return send(n, 'input'); },
    key: (k, node) => send(node || b.doc.activeElement || b.doc.body, 'keydown', { key: k }),
    line: async (id, start) => { await ui.until(() => ui.has('line-' + id) && start.test(ui.text('line-' + id)), 'line ' + id + ' to read ' + start + ', it reads: ' + (ui.has('line-' + id) ? ui.text('line-' + id) : '(gone)')); return ui.text('line-' + id); },
    panels: () => $('layers').childNodes.length,
    words: () => $('main').textContent,
    async signIn(name = who, pass = password) {
      ui.type('signin-name', name); ui.type('signin-pass', pass);
      send($('signin-go').parentNode, 'submit');
      await ui.settled(60);
    }
  };
  if (signIn) { await ui.signIn(); await ui.until(() => !/Reading /.test(ui.words()), 'the section to load'); }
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
  ui.click('save-size');
  assert.equal(await ui.line('size', /^Saved/), 'Saved for the departures and arrivals boards at Moncton (YQM). Screens change within 2 minutes.');
  assert.deepEqual(ui.api.writes().map((w) => [w.method, w.path, w.body]), [['PUT', '/api/airport-config/YQM', { logoSize: 'large' }]]);
  const kept = ui.api.kept('airport:YQM');
  assert.equal(kept.logoSize, 'large');
  assert.equal(kept.tickerMessage, 'stays', 'everything else the airport has is untouched');
  assert.equal(kept.font, 'ac-nord-display-bold');
  assert.ok(!ui.has('save-size'), 'nothing is left to save');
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
  await one('theme-mist', 'colours', { theme: 'mist' });
  await one('', 'font', { font: 'cabinet-bold' }, () => { const f = ui.$('font'); f.value = 'cabinet-bold'; send(f, 'change'); });
  await one('numbers-1', 'numbers', { hideAirlinePrefix: true });
  await one('airline-1', 'airline', { airlineStyle: 'emblem' });
  await one('weather-1', 'weather', { hideWeather: true });
  await one('icons-1', 'icons', { wxIcons: 'classic' });
  await one('floor-1', 'floor', { floor: 'classic' });
  // Own colours: the look and its colours together, and the two parts no board
  // draws go back as they were stored.
  await one('', 'colours', { theme: 'custom', customColors: { ...COLOURS, rowOdd: '#123456' } }, () => {
    ui.choose('theme-custom');
    const f = ui.$('colour-rowOdd'); f.value = '#123456'; send(f, 'change');
  });
});

test('refused, not an Admin, broken and unreachable: the line says why and the pick is still there', async () => {
  for (const [fault, line] of [
    [{ status: 400, error: 'logoSize must be small, medium, large or empty' }, /^Not saved: the server refused it \(logoSize must be small, medium, large or empty\)\.$/],
    [{ status: 403, error: 'Admin access required' }, /^Not saved: only an Admin can change this\.$/],
    [{ status: 500, error: 'x' }, /^Not saved: something went wrong on the server/],
    ['offline', /^Not saved: cannot reach the server/]]) {
    const ui = await open();
    ui.api.breaks((m) => (m === 'PUT' ? fault : null));
    ui.choose('size-2'); ui.click('save-size');
    await ui.line('size', line);
    assert.ok(ui.has('save-size'), 'the pick is kept, with Save to try again');
    assert.equal(ui.api.kept('airport:YQM').logoSize, 'small');
  }
});

test('"Saved" needs the server to have kept it: an answer without the change is not a save', async () => {
  const ui = await open();
  ui.api.breaks((m) => (m === 'PUT' ? { status: 200, body: { success: true, config: { logoSize: 'small' } } } : null));
  ui.choose('size-2'); ui.click('save-size');
  assert.equal(await ui.line('size', /^Not saved/), 'Not saved: the server answered, but it did not keep this change. Try again.');
});

test('a 401 shows the sign-in box, and the same change goes again after signing in', async () => {
  const ui = await open();
  ui.choose('size-1');
  ui.api.breaks((m) => (m === 'PUT' ? { status: 401, error: 'Invalid or expired token' } : null));
  ui.click('save-size');
  await ui.until(() => !ui.$('signin').hidden, 'the sign-in box');
  assert.equal(ui.$('app').hidden, true, 'nothing but the sign-in box shows');
  assert.equal(ui.store.has('settings_session'), false, 'the dead sign-in is thrown away');
  ui.api.breaks(null);
  await ui.signIn('admin');
  assert.match(await ui.line('size', /^Saved/), /^Saved for the departures and arrivals boards at Moncton/);
  assert.equal(ui.api.kept('airport:YQM').logoSize, 'medium');
});

test('after a 401, someone else signing in does not send the change', async () => {
  const ui = await open();
  ui.choose('size-1');
  ui.api.breaks((m) => (m === 'PUT' ? { status: 401, error: 'x' } : null));
  ui.click('save-size');
  await ui.until(() => !ui.$('signin').hidden, 'the sign-in box');
  ui.api.breaks(null);
  await ui.signIn('desk');
  await ui.until(() => ui.has('line-size'), 'the page');
  assert.match(ui.text('line-size'), /^Not saved: you signed in as someone else/);
  assert.equal(ui.api.kept('airport:YQM').logoSize, 'small');
});

test('lists the server replaces whole are read first, and only one thing in them changes', async () => {
  const ui = await open();
  // colour sets
  ui.choose('theme-custom');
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

test('Airport: the name, a logo from the library, and taking the logo off', async () => {
  const ui = await open({ section: 'airport' });
  ui.type('name', '  Greater   Moncton '); ui.click('save-name');
  await ui.line('name', /^Saved/);
  assert.deepEqual(ui.api.writes().pop().body, { displayName: 'Greater Moncton' });
  ui.click('logo-pick'); ui.click('logo-0');
  await ui.line('logo', /^Saved/);
  const { addresses } = ui.page;
  assert.deepEqual(ui.api.writes().pop().body, { logo: { url: addresses.PICTURES + 'media-library/logo.png', library_id: 'logo' } });
  ui.click('logo-remove');
  assert.equal(ui.api.writes().length, 2, 'it asks first');
  ui.click('answer-yes');
  await ui.line('logo', /^Removed/);
  assert.deepEqual(ui.api.writes().pop().body, { logo: null });
  assert.equal(ui.api.kept('airport:YQM').logo, null);
});

test('Airport: a logo file goes up as it is, and the wrong kind never leaves the page', async () => {
  const ui = await open({ section: 'airport' });
  const pickFile = (f) => { const n = ui.$('logo-file'); n.files = [f]; send(n, 'change'); };
  pickFile(new File(['x'], 'notes.pdf', { type: 'application/pdf' }));
  await ui.line('logo', /^Not saved: a logo must be a PNG, JPEG, SVG or WebP picture/);
  assert.equal(ui.api.writes().length, 0);
  pickFile(new File(['picture'], 'new.png', { type: 'image/png' }));
  await ui.line('logo', /^Saved/);
  const w = ui.api.writes().pop();
  assert.deepEqual([w.method, w.path], ['POST', '/api/airport-config/YQM/logo']);
  assert.equal(ui.api.files.size, 1);
  assert.ok(ui.api.kept('airport:YQM').logo.url.startsWith(ui.page.addresses.PICTURES));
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

test('Media: rename, upload, a YouTube video, and delete', async () => {
  const ui = await open({ section: 'media' });
  ui.click('item-film'); ui.type('item-name', 'Cabin tour'); ui.click('save-item');
  await ui.line('item', /^Saved: it is called "Cabin tour" now\.$/);
  assert.deepEqual(ui.api.writes().pop(), { ...ui.api.writes().pop(), method: 'PATCH', path: '/api/media-library/film', body: { label: 'Cabin tour' } });
  ui.key('Escape');

  ui.click('add-youtube'); ui.type('youtube-address', 'https://www.youtube.com/playlist?list=PL123'); ui.type('youtube-name', 'Talk'); ui.click('add-it');
  assert.match(ui.text('line-youtube'), /not the address of one YouTube video/);
  ui.type('youtube-address', 'https://youtu.be/abcDEF12345?t=3'); ui.click('add-it');
  await ui.line('library', /^Added "Talk"/);
  assert.deepEqual(ui.api.writes().pop().body, { ytType: 'video', ytId: 'abcDEF12345', label: 'Talk' });

  ui.click('add-file');
  const n = ui.$('file'); n.files = [new File(['picture'], 'winter_sale.png', { type: 'image/png' })]; send(n, 'change');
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
  assert.ok(!ui.has('ad-list'), 'a playlist is not offered: a gate screen cannot play one');
  assert.ok(!ui.has('ad-pic'), 'what plays already is not offered again');
  ui.choose('ad-film'); ui.click('ads-go');
  assert.match(await ui.line('ads', /^Saved/), /^Saved for the gate screens of Porter \(PD\) at every airport\. A gate screen shows it the next time its page opens/);
  const now = ui.api.kept('media-assignments').airlines;
  assert.deepEqual(now.AC, before.AC);
  assert.deepEqual(now.PD.videos, { mode: 'rotate', itemIds: ['film'], primaryId: 'film' });
  assert.deepEqual(now.PD.images, before.PD.images);
  ui.click('ads-PD'); ui.click('ads-AC'); ui.click('ad-off-0'); ui.click('answer-yes');
  await ui.line('ads', /^Taken off/);
  assert.deepEqual(ui.api.kept('media-assignments').airlines.AC, { videos: { mode: 'rotate', itemIds: [], primaryId: null }, images: before.AC.images });
});

test('People: a role and a removal are read back before the page says so; your own row has no controls', async () => {
  const ui = await open({ section: 'people' });
  for (const id of ['role-admin-0', 'remove-person-admin']) assert.ok(!ui.has(id), id);
  ui.choose('role-lobby-1'); ui.click('save-role-lobby');
  await ui.line('people', /^Saved: .* is a Manager/);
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

// ═══ WHO SEES WHAT ════════════════════════════════════════════════════════

test('signed out, there is the sign-in box and nothing else; a wrong password says so', async () => {
  const ui = await open({ signIn: false });
  assert.equal(ui.$('app').hidden, true);
  assert.equal(ui.$('app').childNodes.length, 0);
  assert.deepEqual(ui.api.sent, [], 'nothing is asked of the server before signing in');
  await ui.signIn('admin', 'wrong');
  await ui.until(() => ui.text('signin-line'), 'the answer');
  assert.equal(ui.text('signin-line'), 'Wrong name or password.');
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
    for (const s of ['look', 'airport', 'media', 'screens', 'people']) {
      ui.click('nav-' + s); await ui.settled(40);
      assert.equal(ui.words().split('You can look here, but not change anything: only an Admin can.').length, 2, who + ' in ' + s);
      for (const n of walk(ui.$('main'))) {
        if (!(n instanceof Element)) continue;
        if (n.tagName === 'button') assert.doesNotMatch(n.textContent, /^(Save|Add|Remove|Delete|Put|Take|Upload|Pick|Change|Keep)/, who + ' in ' + s + ': a button that changes something');
        if (n.tagName === 'input' && n.getAttribute('type') === 'file') assert.fail('a file can be sent');
        if (n.tagName === 'input' && /^(size|theme|set|floor|numbers|airline|weather|icons)-/.test(n.id)) assert.equal(n.disabled, true, n.id);
      }
    }
    assert.deepEqual(ui.api.writes(), []);
    assert.ok(!ui.api.sent.some((s) => ['/api/screens', '/auth/users', '/api/bulk-font'].includes(s.path)), 'lists only an Admin may read are not asked for');
  }
});

test('the five sections, Moncton first, and no control for anything that does not work', async () => {
  const ui = await open();
  const list = [...walk(ui.$('nav'))].filter((n) => n instanceof Element && /^nav-(?!open)/.test(n.id)).map((n) => n.id.slice(4));
  assert.deepEqual(list, ['screens', 'look', 'airport', 'media', 'people']);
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
  assert.doesNotMatch(PAGE.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ''), /coming soon|not available yet|logoPosition|tickerMessage|displayMode|airline-override/i);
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

// ═══ ESC, BACK, AND OUTSIDE ═══════════════════════════════════════════════

test('one press of Esc closes everything that is open, and leaves the page where it was', async () => {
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
  ui.key('Escape'); ui.key('Escape'); await ui.settled();
  assert.equal(ui.win.left, false, 'with nothing open, Esc does nothing');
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
  await ui.until(() => ui.has('theme-mist'), 'the look of Halifax');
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
});

test('looks, airline column, boards, roles, media kinds and limits are theirs too', () => {
  const { lists } = make({});
  const all = (l) => l.map((o) => o.value).sort();
  assert.deepEqual(all(lists.THEMES), Object.keys(listOf(CORE, /_ALLOWED_THEMES\s*=\s*(\{[^}]*\})/, 'the looks')).sort());
  assert.match(CORE, /airlineStyle === 'emblem'/);
  assert.deepEqual(all(lists.AIRLINE_COLUMN), ['emblem', 'full']);
  assert.deepEqual(all(lists.SCREEN_BOARDS), [...listOf(WORKER, /(\["fids", ?"gids", ?"bids"\])\.indexOf\(board\)/, 'the boards')].sort());
  assert.deepEqual(all(lists.ROLES), ['admin', 'operator', 'viewer']);
  for (const r of all(lists.ROLES)) assert.match(WORKER, new RegExp('["\']' + r + '["\']'));
  const kinds = listOf(WORKER, /ALLOWED_CATEGORIES = (\[[^\]]*\])/, 'the media kinds');
  assert.deepEqual(all(lists.MEDIA_KINDS), [...kinds].sort());
  for (const k of all(lists.UPLOAD_KINDS)) assert.ok(kinds.includes(k), k);
  assert.ok(WORKER.includes(`isVideo ? ${lists.LIMITS.video} * 1024 * 1024 : ${lists.LIMITS.image} * 1024 * 1024`));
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
  assert.deepEqual(cfg.routes, [{ pattern: 'settings.orionconnected.com', custom_domain: true }]);
  assert.equal(cfg.workers_dev, false); assert.equal(cfg.preview_urls, false);
  assert.deepEqual(fs.readdirSync(SITE).sort(), ['public', 'wrangler.jsonc']);
  assert.deepEqual(fs.readdirSync(PUBLIC).sort(), ['_headers', 'fonts', 'icon.svg', 'index.html', 'settings.css', 'settings.js']);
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
  assert.equal(csp['connect-src'], addresses.API);
  assert.equal(addresses.API, /FIDS_API_BASE\s*=\s*[^;]*?'(https:[^']+)'/.exec(CORE)[1], 'the server the boards use');
  assert.equal(csp['img-src'], "'self' " + addresses.PICTURES.replace(/\/$/, ''));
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
  for (const m of CSS.matchAll(/--text: ([\d.]+)px/g)) assert.ok(Number(m[1]) >= 14, m[0]);
  const named = new Set([...CSS.matchAll(/fonts\/([\w-]+\.woff2)/g)].map((m) => m[1]));
  const there = fs.readdirSync(path.join(PUBLIC, 'fonts'));
  assert.deepEqual([...named].sort(), there.filter((f) => f.endsWith('.woff2')).sort());
  assert.ok(there.includes('BricolageGrotesque-OFL.txt'), 'its licence asks to travel with it');
  assert.ok(!there.some((f) => /possibility/i.test(f)), 'its licence does not allow passing it on');
});

test('the deploy button sends the boards first, and this page in a job of its own', () => {
  const yml = read('.github', 'workflows', 'deploy.yml');
  const at = yml.indexOf('\n  settings:');
  assert.ok(at > yml.indexOf('\n  deploy:'), 'a second job, after the boards\'');
  const boards = yml.slice(0, at), mine = yml.slice(at);
  assert.doesNotMatch(boards.replace(/^\s*#.*$/gm, ''), /settings-site/, 'the boards\' job does not know this page');
  assert.match(mine, /\n    needs: deploy\n/);
  assert.match(mine, /workingDirectory: settings-site\n/);
  assert.match(mine, /settings-page\.test\.js/);
});
