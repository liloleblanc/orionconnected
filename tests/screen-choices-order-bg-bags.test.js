// ═══════════════════════════════════════════════════════════════════════════
// v24246 — EACH TV KEEPS ITS OWN GATE BLOCK ORDER, BACKGROUND AND BAGGAGE ROW
// SIZE ON ITS LINE IN THE SCREENS LIST, LIKE ITS OTHER CHOICES (v24231).
//
// v24231 put a TV's languages, view, turn and gate blocks on its line. The
// order of the gate blocks, the background of a gate and the row size of a
// baggage board stayed in the browser of each TV. Now:
//
//   the server   (workers/fids-proxy.js) keeps choices.blocks.order (the
//                three blocks, each once), choices.bg (photo, airline, or
//                custom with pictures of the library, checked against the
//                library) and choices.bagSize (small, medium, large), with
//                the same rights as the other choices; a choice cleared puts
//                the TV back on what it does without one
//   the TV       (host-airport.js, gids-layout.js, fids-core.js) reads them
//                first; a TV with none does exactly as before
//   the page     (settings-site/) has Up and Down for the blocks (an
//                order moved there is kept, the usual one too) and a
//                background with pictures from the library. It offers no
//                bag row size: the belt sign of today (bidsv3) sizes its
//                rows by the width of the list, so the size would change
//                nothing on the TV. The server and the boards keep it ready.
//   the old menu (menu.js, menu.html) switches the matching controls off on
//                such a TV and says where they are set
//
// Everything runs here as written: the real worker over a store in memory,
// the real board files in a stand-in window, the real settings page in a
// small stand-in for a browser. Nothing leaves this process (fetch is
// refused), and passwords and signing secrets are made at run time.
// ═══════════════════════════════════════════════════════════════════════════
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const WORKER_PATH = path.join(ROOT, 'workers', 'fids-proxy.js');
const WORKER = read('workers', 'fids-proxy.js');
const HOST = read('fids-current', 'js', 'host-airport.js');
const CORE = read('fids-current', 'js', 'fids-core.js');
const MENU = read('fids-current', 'js', 'menu.js');
const MENU_HTML = read('fids-current', 'menu.html');
const BLOCKS = read('fids-current', 'js', 'gids-layout.js');
const PAGE = read('settings-site', 'public', 'settings.js');
const CSS = read('settings-site', 'public', 'settings.css');
const PASS = crypto.randomBytes(12).toString('hex');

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
const mem = (init) => {
  const s = Object.assign({}, init || {});
  return { _s: s, getItem: (k) => (k in s ? s[k] : null), setItem: (k, v) => { s[k] = String(v); }, removeItem: (k) => { delete s[k]; }, key: () => null, length: 0, clear() {} };
};

// ═══ THE SERVER ═══════════════════════════════════════════════════════════

const R2 = /const R2_PUBLIC_BASE = "([^"]+)";/.exec(WORKER)[1];
const LIBRARY = { items: [
  { id: 'aaaa-1111', type: 'image', category: 'background', source: 'upload', url: R2 + '/media-library/aaaa-1111.jpg', label: 'Harbour at dusk' },
  { id: 'bbbb-2222', type: 'image', category: 'ads', source: 'upload', url: R2 + '/media-library/bbbb-2222.png', label: 'Lobster supper' },
  { id: 'cccc-3333', type: 'video', category: 'ads', source: 'upload', url: R2 + '/media-library/cccc-3333.mp4', label: 'A film' },
  { id: 'dddd-4444', type: 'video', category: 'ads', source: 'youtube', ytType: 'video', ytId: 'x', label: 'A YouTube video' },
  { id: 'eeee-5555', type: 'image', category: 'background', source: 'upload', url: R2 + '/media-library/eeee-5555.jpg', label: 'Bridge in fog' }
] };

function fakeKv() {
  const m = new Map();
  return {
    m,
    async get(k, o) { if (!m.has(k)) return null; const v = m.get(k); return (o === 'json' || (o && o.type === 'json')) ? JSON.parse(v) : v; },
    async put(k, v) { m.set(k, String(v)); },
    async delete(k) { m.delete(k); },
    async list(o) { const p = (o && o.prefix) || ''; return { keys: [...m.keys()].filter((k) => k.startsWith(p)).sort().map((name) => ({ name })), list_complete: true }; }
  };
}
function account(role, airports) {
  const salt = crypto.randomBytes(16);
  const r = { password: { alg: 'pbkdf2-sha256', salt: salt.toString('base64'), iterations: 1000,
    hash: crypto.pbkdf2Sync(PASS, salt, 1000, 32, 'sha256').toString('base64') }, role, displayName: role, createdAt: '2026-01-01T00:00:00.000Z' };
  if (airports) r.airports = airports;
  return r;
}
const PEOPLE = { admin: ['admin'], yqm: ['operator', ['YQM']], yhz: ['operator', ['YHZ']], bare: ['operator'], wall: ['viewer'] };
const SCREENS = {
  GATE44: { name: 'Gate 4', airport: 'YQM', board: 'gids', gate: '4' },
  HALL22: { name: 'Hall', airport: 'YQM', board: 'fids', gate: '' },
  BAGS22: { name: 'Belts', airport: 'YQM', board: 'bids', gate: '' },
  HFX222: { name: 'Gate 2', airport: 'YHZ', board: 'gids', gate: '2' }
};

async function world(opts) {
  const o = opts || {};
  const mod = await import(WORKER_PATH);
  const kv = fakeKv();
  const env = { FIDS_USERS: kv, JWT_SECRET: crypto.randomBytes(24).toString('hex') };
  for (const [n, [role, airports]] of Object.entries(PEOPLE)) kv.m.set('user:' + n, JSON.stringify(account(role, airports)));
  kv.m.set('screens', JSON.stringify({ v: 1, screens: SCREENS }));
  if (o.library !== null) kv.m.set('media-library', typeof o.library === 'string' ? o.library : JSON.stringify(o.library || LIBRARY));
  async function call(method, p, body, token) {
    const headers = { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.9' };
    if (token) headers.Authorization = 'Bearer ' + token;
    const res = await mod.default.fetch(new Request('https://fids-proxy.test' + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env, { waitUntil() {}, passThroughOnException() {} });
    return { status: res.status, json: await res.json().catch(() => null) };
  }
  const tokens = {};
  const token = async (name) => {
    if (tokens[name]) return tokens[name];
    const r = await call('POST', '/auth/login', { username: name, password: PASS });
    assert.equal(r.status, 200, name + ' signs in');
    return (tokens[name] = r.json.token);
  };
  const screen = (id) => JSON.parse(kv.m.get('screens')).screens[id];
  return { kv, call, token, screen };
}
const line = (id, extra) => Object.assign({}, SCREENS[id], extra || {});

test('the server keeps the order of the gate blocks, the background and the bag row size, and gives them to the TV', async () => {
  const w = await world();
  const admin = await w.token('admin');
  const gate = { blocks: { aircraft: true, media: true, map: true, order: ['map', 'aircraft', 'media'] }, bg: { mode: 'custom', pics: ['eeee-5555', 'aaaa-1111'] } };
  const r = await w.call('PUT', '/api/screens/GATE44', line('GATE44', { choices: gate }), admin);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual(w.screen('GATE44').choices, gate);
  assert.deepEqual(r.json.screen.choices, gate, 'the answer carries what was kept');
  const tv = await w.call('GET', '/api/screens/GATE44');
  assert.deepEqual(tv.json.choices, gate, 'the TV asks with no sign-in, as before');
  // an order of one or two: the rest after them, in the usual order
  await w.call('PUT', '/api/screens/GATE44', line('GATE44', { choices: { blocks: { aircraft: true, media: false, map: true, order: ['map'] } } }), admin);
  assert.deepEqual(w.screen('GATE44').choices, { blocks: { aircraft: true, media: false, map: true, order: ['map', 'aircraft', 'media'] } });
  // the two other backgrounds carry no pictures
  for (const mode of ['photo', 'airline']) {
    assert.equal((await w.call('PUT', '/api/screens/GATE44', line('GATE44', { choices: { bg: { mode } } }), admin)).status, 200, mode);
    assert.deepEqual((await w.call('GET', '/api/screens/GATE44')).json.choices, { bg: { mode } }, mode);
  }
  // a baggage TV
  assert.equal((await w.call('PUT', '/api/screens/BAGS22', line('BAGS22', { belt: '3', choices: { bagSize: 'large', langs: ['fr', 'en'] } }), admin)).status, 200);
  const bags = (await w.call('GET', '/api/screens/BAGS22')).json;
  assert.deepEqual([bags.belt, bags.choices], ['3', { langs: ['fr', 'en'], bagSize: 'large' }]);
  // the list for the settings page has them too
  const list = await w.call('GET', '/api/screens', undefined, await w.token('yqm'));
  assert.deepEqual(list.json.screens.BAGS22.choices, { langs: ['fr', 'en'], bagSize: 'large' });
});

test('each new value is checked: anything else is a 400, and nothing is kept', async () => {
  const w = await world();
  const admin = await w.token('admin');
  const many = Array.from({ length: 13 }, (x, i) => 'pic-' + i);
  const bad = [
    ['GATE44', { blocks: { order: 'map' } }, /order must be a list of the gate blocks/],
    ['GATE44', { blocks: { order: ['map', 'aircraft', 'media', 'map'] } }, /order must be a list of the gate blocks/],
    ['GATE44', { blocks: { order: ['map', 'sky'] } }, /order can only name aircraft, media and map/],
    ['GATE44', { blocks: { order: [3] } }, /order can only name/],
    ['GATE44', { blocks: { order: ['map', 'map'] } }, /same block twice/],
    ['HALL22', { blocks: { order: ['map', 'aircraft', 'media'] } }, /only a gate board has gate blocks/],
    ['GATE44', { bg: 'photo' }, /bg must be an object/],
    ['GATE44', { bg: ['photo'] }, /bg must be an object/],
    ['GATE44', { bg: { mode: 'sky' } }, /the background must be photo, airline or custom/],
    ['GATE44', { bg: { mode: 'photo', url: 'https://x.test/a.jpg' } }, /bg can only be a mode and its pictures/],
    ['GATE44', { bg: { mode: 'photo', pics: ['aaaa-1111'] } }, /pictures go with a custom background only/],
    ['GATE44', { bg: { pics: ['aaaa-1111'] } }, /pictures go with a custom background only/],
    ['GATE44', { bg: { mode: 'custom' } }, /needs at least one picture/],
    ['GATE44', { bg: { mode: 'custom', pics: [] } }, /needs at least one picture/],
    ['GATE44', { bg: { mode: 'custom', pics: many } }, /at most 12 pictures/],
    ['GATE44', { bg: { mode: 'custom', pics: 'aaaa-1111' } }, /pics must be a list of library pictures/],
    ['GATE44', { bg: { mode: 'custom', pics: ['https://x.test/a.jpg'] } }, /pics must be a list of library pictures/],
    ['GATE44', { bg: { mode: 'custom', pics: ['aaaa-1111', 'aaaa-1111'] } }, /same picture twice/],
    ['GATE44', { bg: { mode: 'custom', pics: ['aaaa-1111', 'zzzz-9999'] } }, /Not a picture in the library: zzzz-9999/],
    ['GATE44', { bg: { mode: 'custom', pics: ['cccc-3333'] } }, /Not a picture in the library: cccc-3333/],
    ['GATE44', { bg: { mode: 'custom', pics: ['dddd-4444'] } }, /Not a picture in the library: dddd-4444/],
    ['BAGS22', { bg: { mode: 'airline' } }, /only a gate board has a background/],
    ['HALL22', { bg: { mode: 'photo' } }, /only a gate board has a background/],
    ['BAGS22', { bagSize: 'huge' }, /bagSize must be small, medium or large/],
    ['BAGS22', { bagSize: 2 }, /bagSize must be small, medium or large/],
    ['GATE44', { bagSize: 'large' }, /only a baggage board has a bag row size/],
    ['HALL22', { bagSize: 'small' }, /only a baggage board has a bag row size/],
    ['GATE44', { size: 'large' }, /choices can only be langs, view, turned, blocks, bg and bagSize/]
  ];
  const before = w.kv.m.get('screens');
  for (const [id, choices, why] of bad) {
    const r = await w.call('PUT', '/api/screens/' + id, line(id, { choices }), admin);
    assert.equal(r.status, 400, JSON.stringify(choices));
    assert.match(r.json.error, why, JSON.stringify(choices));
    assert.equal(w.kv.m.get('screens'), before, 'nothing kept for ' + JSON.stringify(choices));
  }
  // the page offers the values the server takes, and the same number of pictures
  const lists = settingsLists();
  assert.deepEqual(lists.SCREEN_BGS.map((b) => b.value), [''].concat(JSON.parse(/const SCREEN_BG_MODES = (\[[^\]]*\]);/.exec(WORKER)[1])));
  assert.equal(lists.SCREEN_BAG_SIZES, undefined, 'the page offers no bag row size: the belt sign does not follow one yet');
  assert.equal(lists.SCREEN_BG_PICS_MAX, +/const SCREEN_BG_PICS_MAX = (\d+);/.exec(WORKER)[1]);
  // and the boards read the same sizes and modes
  assert.match(HOST, /var BG_MODES = \['photo', 'airline', 'custom'\];/);
  assert.match(HOST, /var BAG_SIZES = \['small', 'medium', 'large'\];/);
  assert.match(HOST, /var BG_PICS_MAX = 12;/);
});

test('a library that cannot be read changes nothing; one with no pictures takes none', async () => {
  const broken = await world({ library: '{not json' });
  const before = broken.kv.m.get('screens');
  const r = await broken.call('PUT', '/api/screens/GATE44', line('GATE44', { choices: { bg: { mode: 'custom', pics: ['aaaa-1111'] } } }), await broken.token('admin'));
  assert.equal(r.status, 500);
  assert.match(r.json.error, /library could not be read/);
  assert.equal(broken.kv.m.get('screens'), before);
  const empty = await world({ library: null });
  const e = await empty.call('PUT', '/api/screens/GATE44', line('GATE44', { choices: { bg: { mode: 'custom', pics: ['aaaa-1111'] } } }), await empty.token('admin'));
  assert.equal(e.status, 400);
  // the other backgrounds never read the library
  assert.equal((await broken.call('PUT', '/api/screens/GATE44', line('GATE44', { choices: { bg: { mode: 'airline' } } }), await broken.token('admin'))).status, 200);
});

test('empty values are none; an order sent is kept, the usual one too; cleared, the TV is back on what it does without them; a new board drops what it has not', async () => {
  const w = await world();
  const admin = await w.token('admin');
  // none: all three blocks on with an empty order, no background, no size
  await w.call('PUT', '/api/screens/GATE44', line('GATE44', { choices: { blocks: { aircraft: true, media: true, map: true, order: [] }, bg: { mode: '' } } }), admin);
  assert.ok(!('choices' in w.screen('GATE44')));
  // the usual order, sent: kept, so the TV takes it over the order its browser keeps
  const usual = { blocks: { aircraft: true, media: true, map: true, order: ['aircraft', 'media', 'map'] } };
  assert.equal((await w.call('PUT', '/api/screens/GATE44', line('GATE44', { choices: usual }), admin)).status, 200);
  assert.deepEqual(w.screen('GATE44').choices, usual);
  await w.call('PUT', '/api/screens/GATE44', line('GATE44', { choices: { blocks: { aircraft: true, media: true, map: true, order: ['media'] } } }), admin);
  assert.deepEqual(w.screen('GATE44').choices, { blocks: { aircraft: true, media: true, map: true, order: ['media', 'aircraft', 'map'] } }, 'a short order is filled up and kept');
  await w.call('PUT', '/api/screens/GATE44', line('GATE44', { choices: null }), admin);
  assert.ok(!('choices' in w.screen('GATE44')));
  await w.call('PUT', '/api/screens/GATE44', line('GATE44', { choices: { bg: {}, bagSize: '' } }), admin);
  assert.ok(!('choices' in w.screen('GATE44')), 'an empty background and an empty size are none');
  await w.call('PUT', '/api/screens/GATE44', line('GATE44', { choices: { bg: { mode: '', pics: [] } } }), admin);
  assert.ok(!('choices' in w.screen('GATE44')));
  // set, then the claim body of the old menu (no choices sent): kept
  const set = { turned: '90', blocks: { aircraft: true, media: true, map: true, order: ['media', 'map', 'aircraft'] }, bg: { mode: 'custom', pics: ['aaaa-1111'] } };
  await w.call('PUT', '/api/screens/GATE44', line('GATE44', { choices: set }), admin);
  assert.equal((await w.call('PUT', '/api/screens/GATE44', { name: 'Gate 4 east', airport: 'YQM', board: 'gids', gate: '5' }, admin)).status, 200);
  assert.deepEqual(w.screen('GATE44').choices, set, 'left out, they stay');
  // cleared one by one, as the settings page sends a line: what is left
  await w.call('PUT', '/api/screens/GATE44', line('GATE44', { choices: { turned: '90', bg: { mode: 'custom', pics: ['aaaa-1111'] } } }), admin);
  assert.deepEqual(w.screen('GATE44').choices, { turned: '90', bg: { mode: 'custom', pics: ['aaaa-1111'] } }, 'the order cleared: the TV takes the usual one again');
  await w.call('PUT', '/api/screens/GATE44', line('GATE44', { choices: { turned: '90' } }), admin);
  assert.deepEqual(w.screen('GATE44').choices, { turned: '90' }, 'the background cleared');
  // given another board, what that board has not goes
  await w.call('PUT', '/api/screens/GATE44', line('GATE44', { choices: set }), admin);
  await w.call('PUT', '/api/screens/GATE44', { name: 'Gate 4 belts', airport: 'YQM', board: 'bids' }, admin);
  assert.deepEqual(w.screen('GATE44').choices, { turned: '90' }, 'a baggage board has no gate blocks and no background');
  await w.call('PUT', '/api/screens/BAGS22', line('BAGS22', { choices: { bagSize: 'medium' } }), admin);
  await w.call('PUT', '/api/screens/BAGS22', { name: 'Belts', airport: 'YQM', board: 'gids', gate: '2' }, admin);
  assert.ok(!('choices' in w.screen('BAGS22')), 'a gate board has no bag row size');
  // null clears everything
  await w.call('PUT', '/api/screens/HFX222', line('HFX222', { choices: { bg: { mode: 'photo' } } }), admin);
  await w.call('PUT', '/api/screens/HFX222', line('HFX222', { choices: null }), admin);
  assert.ok(!('choices' in w.screen('HFX222')));
  // a picture taken out of the library since stays on the line until it is saved again
  const lib = JSON.parse(w.kv.m.get('media-library'));
  await w.call('PUT', '/api/screens/HFX222', line('HFX222', { choices: { bg: { mode: 'custom', pics: ['aaaa-1111', 'eeee-5555'] } } }), admin);
  w.kv.m.set('media-library', JSON.stringify({ items: lib.items.filter((i) => i.id !== 'eeee-5555') }));
  assert.equal((await w.call('PUT', '/api/screens/HFX222', { name: 'Gate 2 west', airport: 'YHZ', board: 'gids', gate: '2' }, admin)).status, 200, 'a line saved without its choices is not refused for it');
  assert.deepEqual(w.screen('HFX222').choices.bg.pics, ['aaaa-1111', 'eeee-5555']);
});

test('who may change them: an Admin, or a Manager of the airport; never a User, another Manager, or nobody signed in', async () => {
  const w = await world();
  const body = line('GATE44', { choices: { blocks: { aircraft: true, media: true, map: true, order: ['map', 'media', 'aircraft'] }, bg: { mode: 'airline' } } });
  const bags = line('BAGS22', { choices: { bagSize: 'large' } });
  const expect = { admin: 200, yqm: 200, yhz: 403, bare: 403, wall: 403 };
  for (const [who, status] of Object.entries(expect)) {
    await w.call('PUT', '/api/screens/GATE44', line('GATE44', { choices: null }), await w.token('admin'));
    await w.call('PUT', '/api/screens/BAGS22', line('BAGS22', { choices: null }), await w.token('admin'));
    const before = w.kv.m.get('screens');
    assert.equal((await w.call('PUT', '/api/screens/GATE44', body, await w.token(who))).status, status, who);
    assert.equal((await w.call('PUT', '/api/screens/BAGS22', bags, await w.token(who))).status, status, who + ' (bags)');
    if (status === 200) {
      assert.deepEqual(w.screen('GATE44').choices, body.choices, who);
      assert.deepEqual(w.screen('BAGS22').choices, { bagSize: 'large' }, who);
    } else assert.equal(w.kv.m.get('screens'), before, who + ' changed nothing');
  }
  const before = w.kv.m.get('screens');
  assert.equal((await w.call('PUT', '/api/screens/GATE44', body)).status, 401, 'nobody signed in');
  assert.equal((await w.call('PUT', '/api/screens/HFX222', line('HFX222', { choices: { bg: { mode: 'photo' } } }), await w.token('yqm'))).status, 403, 'a TV of another airport');
  assert.equal(w.kv.m.get('screens'), before);
});

// ═══ THE TV ═══════════════════════════════════════════════════════════════

/** The real board files in a stand-in window: a TV at this address, with
 *  this browser storage, and the board page it is (fids, gids, bids). */
function loadTv(page, search, seed) {
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const nothing = () => new Proxy(function () {}, {
    get(t, k) {
      if (k === Symbol.toPrimitive) return () => '';
      if (k === Symbol.iterator) return function* () {};
      if (k === 'then') return undefined;
      if (k === 'length') return 0;
      if (k === 'toString' || k === 'valueOf') return () => '';
      return nothing();
    },
    set() { return true; }, apply() { return nothing(); }, construct() { return nothing(); }, has() { return true; }
  });
  const store = Object.assign({}, seed || {});
  const ls = { getItem: (k) => (own(store, k) ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; }, key: () => null, length: 0, clear() {} };
  const body = { dataset: { page } };
  const bodyProxy = new Proxy(body, { get(b, k) { return k in b ? b[k] : nothing(); }, set(b, k, v) { b[k] = v; return true; } });
  const doc = new Proxy(nothing(), { get(t, k) { return k === 'body' ? bodyProxy : nothing(); } });
  const href = 'http://localhost/' + page + '.html' + search;
  const ctx = {
    console: { log() {}, warn() {}, error() {}, info() {}, debug() {} }, localStorage: ls, sessionStorage: mem(), document: doc,
    navigator: { userAgent: 'node', language: 'en' }, fetch: () => new Promise(() => {}), performance: { now: () => Date.now() },
    location: { search, hostname: 'localhost', href, pathname: '/' + page + '.html', origin: 'http://localhost' },
    setTimeout: () => 0, setInterval: () => 0, clearTimeout() {}, clearInterval() {}, requestAnimationFrame: () => 0, cancelAnimationFrame() {},
    URL, URLSearchParams, Intl, CustomEvent: function () {}, Event: function () {}, Image: function () { return nothing(); },
    MutationObserver: function () { return { observe() {}, disconnect() {} }; }, ResizeObserver: function () { return { observe() {}, disconnect() {} }; },
    IntersectionObserver: function () { return { observe() {}, disconnect() {} }; }, matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }),
    getComputedStyle: () => nothing(), addEventListener() {}, removeEventListener() {}, dispatchEvent() {},
    atob: (s) => Buffer.from(s, 'base64').toString('binary'), btoa: (s) => Buffer.from(s, 'binary').toString('base64')
  };
  ctx.window = ctx; ctx.self = ctx; ctx.top = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const f of ['host-airport.js', 'board-strings.js', 'feed-router.js', 'fids-core.js', 'gids-layout.js']) {
    vm.runInContext(read('fids-current', 'js', f), ctx, { filename: f });
  }
  vm.runInContext('var __the = function (n) { return eval(n); };', ctx);
  ctx.body = body;
  ctx.store = store;
  return ctx;
}
const kept = (id, choices) => ({ oc_screen_choices: JSON.stringify({ id, choices, at: 1 }) });
const signedToken = (role) => {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  return b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ sub: 'staff', role, iat: now, exp: now + 3600 }) + '.sig';
};

test('the TV reads its order, background and bag size as it starts, on its own board only', () => {
  const host = (url, local) => {
    const u = new URL(url);
    const win = { location: { hostname: u.hostname, pathname: u.pathname, search: u.search }, localStorage: mem(local), sessionStorage: mem() };
    win.self = win; win.top = win;
    new Function('window', 'sessionStorage', HOST)(win, win.sessionStorage);
    return win.fidsScreenChoices;
  };
  const ALL = { blocks: { aircraft: true, media: true, map: true, order: ['map', 'aircraft', 'media'] }, bg: { mode: 'custom', pics: ['aaaa-1111', 'eeee-5555'] }, bagSize: 'large' };
  const g = host('http://127.0.0.1/gids.html?screen=GATE44&gate=4', kept('GATE44', ALL));
  assert.deepEqual(g.blocks(), { aircraft: true, media: true, map: true, order: ['map', 'aircraft', 'media'] });
  assert.deepEqual(g.bg(), { mode: 'custom', pics: ['aaaa-1111', 'eeee-5555'] });
  assert.equal(g.bagSize(), '', 'a gate board has no bag row size');
  const b = host('http://127.0.0.1/bids.html?screen=GATE44', kept('GATE44', ALL));
  assert.deepEqual([b.blocks(), b.bg(), b.bagSize()], [null, null, 'large']);
  const f = host('http://127.0.0.1/fids.html?screen=GATE44', kept('GATE44', ALL));
  assert.deepEqual([f.blocks(), f.bg(), f.bagSize()], [null, null, '']);
  // another TV, no TV at all, or in a frame: none
  assert.deepEqual(host('http://127.0.0.1/gids.html?screen=HALL22', kept('GATE44', ALL)).bg(), null);
  assert.deepEqual(host('http://127.0.0.1/gids.html', kept('GATE44', ALL)).bg(), null);
  // what the browser holds is read as the boards read it: junk is no choice
  const junk = host('http://127.0.0.1/gids.html?screen=GATE44', kept('GATE44', {
    blocks: { aircraft: true, media: true, map: true, order: ['sky', 'map', 'map'] }, bg: { mode: 'custom', pics: ['<b>', 7, 'ok-1', 'ok-1'] }, bagSize: 'huge' }));
  assert.deepEqual(junk.stored(), { blocks: { aircraft: true, media: true, map: true, order: ['map', 'aircraft', 'media'] }, bg: { mode: 'custom', pics: ['ok-1'] } });
  const none = host('http://127.0.0.1/gids.html?screen=GATE44', kept('GATE44', { blocks: { aircraft: true, media: true, map: true, order: [] }, bg: { mode: 'custom', pics: [] } }));
  assert.deepEqual(none.stored(), {}, 'an empty order, and custom with no pictures, are no choice');
  assert.deepEqual(host('http://127.0.0.1/gids.html?screen=GATE44', kept('GATE44', { blocks: { aircraft: true, media: true, map: true, order: ['sky'] } })).stored(), {}, 'an order naming no block is no order');
  const usual = host('http://127.0.0.1/gids.html?screen=GATE44', kept('GATE44', { blocks: { aircraft: true, media: true, map: true, order: ['aircraft', 'media', 'map'] } }));
  assert.deepEqual(usual.stored(), { blocks: { aircraft: true, media: true, map: true, order: ['aircraft', 'media', 'map'] } }, 'the usual order on the line is an order');
  assert.deepEqual(host('http://127.0.0.1/gids.html?screen=GATE44', kept('GATE44', { bg: { mode: 'sky' } })).stored(), {});
});

test('a gate TV lays its blocks out in its own order; with none, in the order this browser keeps, as before', () => {
  const parts = { aircraft: 'A', media: 'M', map: 'P' };
  const browserOrder = JSON.stringify({ order: ['media', 'aircraft', 'map'], enabled: { aircraft: true, media: true, map: true } });
  const staff = { fids_gids_blocks: browserOrder, fids_signed_in_keys: JSON.stringify({ fids_gids_blocks: 1 }) };
  // no choice: the browser order (staff saved it), or the usual one
  assert.equal(loadTv('gids', '?ap=YQM&screen=GATE44&gate=4', staff).GIDSBlocks.assemble(parts), 'MAP');
  assert.equal(loadTv('gids', '?ap=YQM&screen=GATE44&gate=4', {}).GIDSBlocks.assemble(parts), 'AMP');
  // its own order, over the browser order
  const own = loadTv('gids', '?ap=YQM&screen=GATE44&gate=4', Object.assign({}, staff, kept('GATE44', { blocks: { aircraft: true, media: true, map: true, order: ['map', 'aircraft', 'media'] } })));
  assert.equal(own.GIDSBlocks.assemble(parts), 'PAM');
  assert.equal(own.GIDSBlocks.orderFromScreen(), true);
  assert.equal(own.GIDSBlocks.fromScreen(), true);
  // its own order that is the usual one: over the browser order too
  const back = loadTv('gids', '?ap=YQM&screen=GATE44&gate=4', Object.assign({}, staff, kept('GATE44', { blocks: { aircraft: true, media: true, map: true, order: ['aircraft', 'media', 'map'] } })));
  assert.equal(back.GIDSBlocks.assemble(parts), 'AMP', 'the usual order from the line, not the one staff moved in the browser');
  assert.equal(back.GIDSBlocks.orderFromScreen(), true);
  // its own order with a block off
  const off = loadTv('gids', '?ap=YQM&screen=GATE44&gate=4', kept('GATE44', { blocks: { aircraft: false, media: true, map: true, order: ['map', 'media', 'aircraft'] } }));
  assert.equal(off.GIDSBlocks.assemble(parts), 'PM');
  // a line of v24231 with a block off and no order: the browser order, as before
  const old = loadTv('gids', '?ap=YQM&screen=GATE44&gate=4', Object.assign({}, staff, kept('GATE44', { blocks: { aircraft: true, media: true, map: false } })));
  assert.equal(old.GIDSBlocks.assemble(parts), 'MA');
  assert.equal(old.GIDSBlocks.orderFromScreen(), false);
  // the order is the board's: a departures page never takes it
  assert.equal(loadTv('fids', '?ap=YQM&screen=GATE44', kept('GATE44', { blocks: { aircraft: true, media: true, map: true, order: ['map', 'aircraft', 'media'] } })).GIDSBlocks.assemble(parts), 'AMP');
});

test('a gate TV starts on its own background: over the mode this browser keeps; with none, as before', () => {
  const mode = (seed) => loadTv('gids', '?ap=YQM&screen=GATE44&gate=4', seed).__the('GATE_BG_MODE');
  const staffAirline = { fids_gate_bg_mode: 'airline', fids_signed_in_keys: JSON.stringify({ fids_gate_bg_mode: 1 }) };
  assert.equal(mode({}), 'photo', 'nothing anywhere: the city photo');
  assert.equal(mode(staffAirline), 'airline', 'no choice: the mode staff saved here, as before');
  assert.equal(mode({ fids_gate_bg_mode: 'custom' }), 'photo', 'a mode nobody signed for is still no mode');
  assert.equal(mode(Object.assign({}, staffAirline, kept('GATE44', { bg: { mode: 'photo' } }))), 'photo', 'the line over the browser');
  assert.equal(mode(kept('GATE44', { bg: { mode: 'custom', pics: ['aaaa-1111'] } })), 'custom');
  assert.equal(mode(Object.assign({}, staffAirline, kept('HALL22', { bg: { mode: 'photo' } }))), 'airline', 'the line of another TV is not this one');
});

test('a gate TV with its own pictures shows them, from the library, in its order; with none, the list of this browser', async () => {
  const shown = async (seed, lib) => {
    const B = loadTv('gids', '?ap=YQM&screen=GATE44&gate=4', seed);
    const seen = [];
    B.loadMediaLibrary = async () => lib;
    B.tryLoadImage = async (div, url) => { seen.push(url); return true; };
    B.getSmartFallbackGradient = () => 'gradient';
    const div = { dataset: {}, className: '', classList: { add() {}, remove() {} }, style: {} };
    for (let i = 0; i < 3; i++) await B.setGateBg(div, 'YUL');
    return { seen, div };
  };
  const tv = kept('GATE44', { bg: { mode: 'custom', pics: ['eeee-5555', 'zzzz-gone', 'cccc-3333', 'aaaa-1111'] } });
  const a = await shown(tv, LIBRARY);
  // in turn: a picture no longer in the library, and a film, are left out
  assert.deepEqual(a.seen, [R2 + '/media-library/aaaa-1111.jpg', R2 + '/media-library/eeee-5555.jpg', R2 + '/media-library/aaaa-1111.jpg']);
  // none of its pictures left: the quiet gradient, as an empty list always drew
  const b = await shown(tv, { items: [] });
  assert.deepEqual([b.seen, b.div.style.background], [[], 'gradient']);
  // no choice: the list staff saved in this browser, exactly as before
  const mine = ['https://example.test/one.jpg', 'https://example.test/two.jpg'];
  const staff = { fids_gate_bg_mode: 'custom', fids_custom_bg_urls: JSON.stringify(mine), fids_signed_in_keys: JSON.stringify({ fids_gate_bg_mode: 1, fids_custom_bg_urls: 1 }) };
  const c = await shown(staff, LIBRARY);
  assert.deepEqual(c.seen, [mine[1], mine[0], mine[1]]);
  // a line with the photo over a browser kept on custom: the TV starts on the photo
  assert.equal(loadTv('gids', '?ap=YQM&screen=GATE44&gate=4', Object.assign({}, staff, kept('GATE44', { bg: { mode: 'photo' } }))).__the('GATE_BG_MODE'), 'photo');
});

test('a gate TV with its own background: the menu controls change nothing; with none they work as before', () => {
  const run = (choice, role) => {
    const B = loadTv('gids', '?ap=YQM&screen=GATE44&gate=4', Object.assign({ fids_token: signedToken(role || 'admin') }, choice ? kept('GATE44', { bg: choice }) : {}));
    const was = B.__the('GATE_BG_MODE');
    B.setGateBgMode('airline');
    const after = B.__the('GATE_BG_MODE');
    let opened = 0;
    const base = B.document;
    B.document = new Proxy(base, { get(t, k) {
      if (k === 'getElementById') return () => null;   // no window open yet
      if (k === 'createElement') return () => { opened++; return t.createElement(); };
      return t[k];
    } });
    B.manageCustomBgUrls();
    return { was, after, savedMode: B.store.fids_gate_bg_mode, opened };
  };
  assert.deepEqual(run({ mode: 'photo' }), { was: 'photo', after: 'photo', savedMode: undefined, opened: 0 }, 'the line decides');
  const none = run(null);
  assert.deepEqual([none.was, none.after, none.savedMode], ['photo', 'airline', 'airline'], 'no line: the pill sets the mode, as before');
  assert.ok(none.opened > 0, 'and the gear opens the window, as before');
  assert.equal(run(null, 'viewer').after, 'photo', 'a viewer changes nothing, as before');
});

test('the airline scene picked in the menu is kept for staff, like the mode: editors only, signed for', () => {
  const B = loadTv('gids', '?ap=YQM&gate=4', { fids_token: signedToken('operator') });
  B.setAirlineBgPick('2');
  assert.equal(B.store.fids_airline_bg_pick, '2');
  assert.ok(JSON.parse(B.store.fids_signed_in_keys).fids_airline_bg_pick, 'signed for');
  B.setAirlineBgPick('<img>');
  assert.equal(B.store.fids_airline_bg_pick, '2', 'only Auto or a scene number');
  const V = loadTv('gids', '?ap=YQM&gate=4', { fids_token: signedToken('viewer') });
  V.setAirlineBgPick('1');
  assert.equal(V.store.fids_airline_bg_pick, undefined, 'a viewer picks nothing');
  // read like the mode: one nobody signed for is Auto on a signed-out screen
  assert.equal(loadTv('gids', '?ap=YQM&gate=4', { fids_airline_bg_pick: '1' }).__the('GATE_AIRLINE_BG_PICK'), 'auto');
  assert.equal(loadTv('gids', '?ap=YQM&gate=4', { fids_airline_bg_pick: '1', fids_signed_in_keys: JSON.stringify({ fids_airline_bg_pick: 1 }) }).__the('GATE_AIRLINE_BG_PICK'), '1');
  // the menu list says what it does: 45 seconds, as the timer has it
  assert.match(MENU_HTML, /<option value="auto">Auto \(rotate every 45s\)<\/option>/);
  assert.match(CORE, /\}, 45000\);/);
});

test('a baggage TV shows its own row size from the first paint, over the size picked on it; with none, as before', () => {
  const tv = (seed) => loadTv('bids', '?ap=YQM&screen=BAGS22', seed);
  const B = tv(kept('BAGS22', { bagSize: 'large' }));
  assert.equal(B.body.dataset.fidsLogoSize, 'large', 'the first paint');
  B.getAirportConfig = () => ({ updatedAt: 2000, logoSize: 'medium' });
  B.applyAirportConfigToBoard('YQM');
  assert.equal(B.body.dataset.fidsLogoSize, 'large', 'and every pass after');
  // over a size an editor saved for this bag screen, signed in or not
  const staff = { fids_bag_size_YQM: 'medium', fids_signed_in_keys: JSON.stringify({ fids_bag_size_YQM: 1 }) };
  const S = tv(Object.assign({}, staff, kept('BAGS22', { bagSize: 'small' })));
  S.applyAirportConfigToBoard('YQM');
  assert.equal(S.body.dataset.fidsLogoSize, 'small');
  const I = tv(Object.assign({ fids_token: signedToken('admin'), fids_customize_YQM: JSON.stringify({ logoSize: 'medium', savedAt: 9e12 }) }, kept('BAGS22', { bagSize: 'large' })));
  I.applyAirportConfigToBoard('YQM');
  assert.equal(I.body.dataset.fidsLogoSize, 'large', 'over the Customize copy of a signed-in screen too');
  // no choice: as before (the size picked on it, else the start size)
  const N = tv(staff);
  assert.equal(N.body.dataset.fidsLogoSize, 'small', 'the start size at first paint, as before');
  N.applyAirportConfigToBoard('YQM');
  assert.equal(N.body.dataset.fidsLogoSize, 'medium');
  const E = tv({});
  E.applyAirportConfigToBoard('YQM');
  assert.equal(E.body.dataset.fidsLogoSize, 'small');
  // the size is a baggage board one: a departures TV with the same line keeps the airport size
  const D = loadTv('fids', '?ap=YQM&screen=BAGS22', kept('BAGS22', { bagSize: 'large' }));
  D.getAirportConfig = () => ({ updatedAt: 2000, logoSize: 'medium' });
  D.applyAirportConfigToBoard('YQM');
  assert.notEqual(D.body.dataset.fidsLogoSize, 'large');
});

test('from the server to the TV: what the settings page saves is what the TV shows', async () => {
  const w = await world();
  const admin = await w.token('admin');
  await w.call('PUT', '/api/screens/GATE44', line('GATE44', { choices: { blocks: { aircraft: true, media: true, map: true, order: ['map', 'media', 'aircraft'] }, bg: { mode: 'airline' } } }), admin);
  await w.call('PUT', '/api/screens/BAGS22', line('BAGS22', { choices: { bagSize: 'medium' } }), admin);
  const gate = (await w.call('GET', '/api/screens/GATE44')).json;
  const G = loadTv('gids', '?ap=YQM&screen=GATE44&gate=4', {});
  // the TV keeps the record it read, and starts again with it (_fidsScreenChoicesTake)
  let reloads = 0;
  G.location.reload = () => { reloads++; };
  vm.runInContext('_fidsScreenChoicesTake(' + JSON.stringify(gate) + ')', G);
  assert.equal(reloads, 1, 'new choices: the TV starts again with them');
  const G2 = loadTv('gids', '?ap=YQM&screen=GATE44&gate=4', G.store);
  assert.equal(G2.GIDSBlocks.assemble({ aircraft: 'A', media: 'M', map: 'P' }), 'PMA');
  assert.equal(G2.__the('GATE_BG_MODE'), 'airline');
  const bags = (await w.call('GET', '/api/screens/BAGS22')).json;
  const B = loadTv('bids', '?ap=YQM&screen=BAGS22', {});
  B.location.reload = () => {};
  vm.runInContext('_fidsScreenChoicesTake(' + JSON.stringify(bags) + ')', B);
  assert.equal(loadTv('bids', '?ap=YQM&screen=BAGS22', B.store).body.dataset.fidsLogoSize, 'medium');
  // cleared on the line: back to what the TV does without it
  await w.call('PUT', '/api/screens/GATE44', line('GATE44', { choices: null }), admin);
  const none = (await w.call('GET', '/api/screens/GATE44')).json;
  const G3 = loadTv('gids', '?ap=YQM&screen=GATE44&gate=4', G2.store);
  G3.location.reload = () => {};
  vm.runInContext('_fidsScreenChoicesTake(' + JSON.stringify(none) + ')', G3);
  const G4 = loadTv('gids', '?ap=YQM&screen=GATE44&gate=4', G3.store);
  assert.equal(G4.GIDSBlocks.assemble({ aircraft: 'A', media: 'M', map: 'P' }), 'AMP');
  assert.equal(G4.__the('GATE_BG_MODE'), 'photo');
});

// ═══ THE OLD MENU ═════════════════════════════════════════════════════════

function menuBox(tv) {
  const els = {};
  const el = (id) => (els[id] = els[id] || { id, disabled: false, style: {}, attrs: {}, setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }, removeAttribute(k) { delete this.attrs[k]; } });
  const box = {
    document: { getElementById: (id) => (/^(smBg_|smBgManage|smBgTv|cuSize|cuSizeTv|cuSizeNote)/.test(id) ? el(id) : null) },
    _fidsTvBg: () => tv.bg || null, _fidsTvBagSize: () => tv.bagSize || ''
  };
  vm.createContext(box);
  vm.runInContext('var _CU_TV_SET = ' + /var _CU_TV_SET = ('[^']*');/.exec(MENU)[1] + ';' + lift(MENU, '_cuTvLock') + lift(MENU, '_cuTvChoiceLocks') + '\nthis.locks = _cuTvChoiceLocks;', box);
  return { box, els, el };
}

test('the old menu: on a TV with its own background or bag row size, those controls are switched off and say where they are set', () => {
  assert.match(MENU, /var _CU_TV_SET = 'Set for this TV on the settings page\.';/);
  const on = menuBox({ bg: { mode: 'airline' }, bagSize: 'large' });
  assert.deepEqual(JSON.parse(JSON.stringify(on.box.locks())), { bg: true, size: true });
  for (const id of ['smBg_photo', 'smBg_airline', 'smBg_custom', 'smBgManage', 'cuSizeSmall', 'cuSizeMedium', 'cuSizeLarge']) {
    assert.equal(on.els[id].disabled, true, id);
    assert.equal(on.els[id].getAttribute('title'), 'Set for this TV on the settings page.', id);
  }
  assert.equal(on.els.smBgTv.style.display, '');
  assert.equal(on.els.cuSizeTv.style.display, '');
  assert.equal(on.els.cuSizeNote.style.display, 'none', 'the note about the airport size is not this TV');
  const off = menuBox({});
  off.el('smBg_custom').setAttribute('title', 'Set for this TV on the settings page.');
  assert.deepEqual(JSON.parse(JSON.stringify(off.box.locks())), { bg: false, size: false });
  for (const id of ['smBg_photo', 'smBg_airline', 'smBg_custom', 'smBgManage', 'cuSizeSmall', 'cuSizeMedium', 'cuSizeLarge']) {
    assert.equal(off.els[id].disabled, false, id);
    assert.equal(off.els[id].getAttribute('title'), null, id);
  }
  assert.equal(off.els.smBgTv.style.display, 'none');
  assert.equal(off.els.cuSizeTv.style.display, 'none');
  // the notes are in the staff part of the menu, with the controls they name
  const tab = MENU_HTML.slice(MENU_HTML.indexOf('id="smTab_customize"'), MENU_HTML.indexOf('id="smTab_airport"'));
  assert.match(MENU_HTML, /id="smTab_customize" class="sm-tab-content active" data-operator/);
  assert.match(tab, /id="cuSizeLarge"[\s\S]{0,600}<div id="cuSizeTv" style="display:none;[^"]*">Set for this TV on the settings page\./);
  assert.match(tab, /<button class="sm-pill" id="smBgManage" onclick="manageCustomBgUrls\(\)"[\s\S]{0,300}<div id="smBgTv" style="display:none;[^"]*">Set for this TV on the settings page\./);
  // painted when the menu opens and when Customize is painted
  assert.match(lift(MENU, '_syncMenu'), /_cuTvChoiceLocks\(\);/);
  assert.match(MENU, /_cuLightSize\(_cuShownSize\(prefs\)\);\s*try \{ _cuTvChoiceLocks\(\); \} catch \(eL\) \{\}/);
  // a size click on such a baggage TV does nothing
  const seen = { applied: [], saves: 0 };
  const c = { _cuCurrentSize: '', _acGetToken: () => 'tok', _cuOnBags: () => true, _fidsTvBagSize: () => 'large',
    _cuLightSize() {}, _applyLogoSize(s) { seen.applied.push(s); }, cuApplyAndSave() { seen.saves++; } };
  vm.runInNewContext(lift(MENU, 'cuSetSize') + ';cuSetSize("small");', c);
  assert.deepEqual(seen, { applied: [], saves: 0 });
  c._fidsTvBagSize = () => '';
  c._cuSaveBagSize = () => true;
  vm.runInNewContext(lift(MENU, 'cuSetSize') + ';cuSetSize("small");', c);
  assert.deepEqual(seen.applied, ['small'], 'with none, as before');
  // and the menu lights the size the TV shows
  assert.match(lift(MENU, '_cuShownSize'), /if \(_cuOnBags\(\) && typeof _fidsTvBagSize === 'function' && _fidsTvBagSize\(\)\) _sz = _fidsTvBagSize\(\);/);
  // the bar of controls on the gate goes grey too, and each button says where it is set
  const bar = (tvBg, note) => {
    const buttons = ['Photo', 'Airline', 'Custom (saved URLs)', 'Manage Custom URLs'].map((title) => ({ title, disabled: false, style: {} }));
    const c = { bgCtrls: { querySelectorAll: () => buttons }, _fidsTvBg: () => tvBg };
    if (note) c._CU_TV_SET = note;
    vm.runInNewContext(barBlock(), c);
    return buttons;
  };
  const NOTE = /var _CU_TV_SET = '([^']*)';/.exec(MENU)[1];
  for (const b of bar({ mode: 'photo' }, NOTE)) assert.deepEqual([b.disabled, b.style.opacity, b.title], [true, '0.4', 'Set for this TV on the settings page.']);
  assert.deepEqual(bar(null, NOTE).map((b) => [b.disabled, b.title]), [[false, 'Photo'], [false, 'Airline'], [false, 'Custom (saved URLs)'], [false, 'Manage Custom URLs']], 'with none, as before');
  assert.deepEqual(bar({ mode: 'photo' }, null).map((b) => [b.disabled, b.title]), [[true, 'Photo'], [true, 'Airline'], [true, 'Custom (saved URLs)'], [true, 'Manage Custom URLs']], 'without the menu, switched off all the same');
  // the note is the menu one: a top-level var of menu.js, which the gate page loads (not deferred) before the page is ready
  assert.match(MENU, /\nvar _CU_TV_SET = 'Set for this TV on the settings page\.';/);
  const GIDS_HTML = read('fids-current', 'gids.html');
  assert.match(GIDS_HTML, /<script src="js\/menu\.js\?v=\d+"><\/script>/);
  assert.ok(GIDS_HTML.indexOf('js/menu.js?v=') > GIDS_HTML.indexOf('js/fids-core.js?v='));
  assert.match(GIDS_HTML, /id="ctrlBgGroup" data-operator/, 'a staff bar');
});

/** The block of the page-ready handler of fids-core.js that switches the gate control bar off. */
function barBlock() {
  const head = "if (bgCtrls && typeof _fidsTvBg === 'function' && _fidsTvBg()) {";
  const at = CORE.indexOf(head);
  assert.ok(at > 0, 'fids-core.js switches the gate control bar off on a TV with its own background');
  let depth = 0;
  for (let i = CORE.indexOf('{', at); i < CORE.length; i++) {
    const ch = CORE[i];
    if (ch === '/' && CORE[i + 1] === '/') { i = CORE.indexOf('\n', i); continue; }
    if (ch === '"' || ch === "'") { for (i++; i < CORE.length; i++) { if (CORE[i] === '\\') { i++; continue; } if (CORE[i] === ch) break; } continue; }
    if (ch === '{') depth++;
    else if (ch === '}' && --depth === 0) return CORE.slice(at, i + 1);
  }
  throw new Error('unterminated');
}

test('the old menu says when an airline scene kept here is not one visitors get (it is signed for now)', () => {
  const run = (store) => {
    const c = { localStorage: { getItem: (k) => (k in store ? store[k] : null) }, getAirportConfig: () => null, document: { getElementById: () => null } };
    vm.createContext(c);
    vm.runInContext(/var _CU_VISITOR_LOOK = \[[^\]]*\];/.exec(MENU)[0] + lift(MENU, '_cuFontOffered') + lift(MENU, '_cuDeviceKeys') + lift(MENU, '_cuVisitorDiff') + ';this.diff = _cuVisitorDiff;', c);
    return Array.from(c.diff('YQM').keys);
  };
  assert.deepEqual(run({ fids_airline_bg_pick: '2' }), ['airline scene'], 'a scene picked before v24246, or while signed out');
  assert.deepEqual(run({ fids_airline_bg_pick: '2', fids_signed_in_keys: JSON.stringify({ fids_airline_bg_pick: 1 }) }), [], 'picked again while signed in');
  assert.deepEqual(run({ fids_airline_bg_pick: 'auto' }), [], 'Auto is what visitors get anyway');
  assert.deepEqual(run({ fids_gate_bg_mode: 'airline' }), ['background mode'], 'the others as before');
});

test('the old menu: on a TV with its own block order, the arrows are switched off and say where it is set; the order of a TV is never kept in the browser', () => {
  const from = MENU.indexOf('(function _cuGidsBlocksUI()');
  const ui = MENU.slice(from, MENU.indexOf('})();', from) + 5);
  const make = (fromScreen, orderFromScreen) => {
    let saved = { order: ['aircraft', 'media', 'map'], enabled: { aircraft: true, media: true, map: true } };
    const host = { innerHTML: '' };
    const ctx = {
      _CU_TV_SET: 'Set for this TV on the settings page.',
      document: { getElementById: (id) => (id === 'cuGidsBlocks' ? host : null) },
      requestGateRebuild() {},
      GIDSBlocks: {
        get: () => (orderFromScreen ? { order: ['map', 'aircraft', 'media'], enabled: { aircraft: true, media: false, map: true } } : JSON.parse(JSON.stringify(saved))),
        // as the real set (gids-layout.js): what is given replaces that part only
        set: (c) => { saved = Object.assign({}, saved, JSON.parse(JSON.stringify(c))); ctx.sets.push(c); },
        reset() {}, fromScreen: () => fromScreen, orderFromScreen: () => orderFromScreen
      },
      sets: []
    };
    ctx.window = ctx;
    vm.createContext(ctx);
    vm.runInContext(ui, ctx);
    ctx.cuRenderGidsBlocks();
    return { ctx, host };
  };
  const own = make(true, true);
  assert.match(own.host.innerHTML, /Set for this TV on the settings page\. This TV is in the Screens list: its gate blocks and their order are set on its line there\./);
  assert.equal((own.host.innerHTML.match(/ disabled title="Set for this TV on the settings page\."/g) || []).length, 6, 'all six arrows');
  own.ctx.cuMoveGidsBlock('map', 1);
  assert.deepEqual(own.ctx.sets, [], 'an arrow changes nothing');
  // the blocks from the line, the order still this browser's: the arrows move it, and only it
  const blocks = make(true, false);
  assert.match(blocks.host.innerHTML, /its gate blocks are set on its line there\. The arrows here still order them\./);
  assert.doesNotMatch(blocks.host.innerHTML, /disabled title=/);
  blocks.ctx.cuMoveGidsBlock('map', -1);
  assert.deepEqual(JSON.parse(JSON.stringify(blocks.ctx.sets)), [{ order: ['aircraft', 'map', 'media'] }], 'the order only, never the blocks of the line');
  // no line: as before
  const none = make(false, false);
  assert.doesNotMatch(none.host.innerHTML, /Screens list/);
  none.ctx.cuMoveGidsBlock('map', -1);
  assert.deepEqual(none.ctx.sets[0].order, ['aircraft', 'map', 'media']);
  assert.ok(none.ctx.sets[0].enabled, 'the whole layout of this browser, as before');
});

// ═══ THE SETTINGS PAGE ════════════════════════════════════════════════════

function settingsLists() {
  const module = { exports: {} };
  new Function('window', 'module', PAGE)({}, module);
  return module.exports.lists;
}
class Node {
  constructor(doc, tag) { this.ownerDocument = doc; this.tagName = tag; this.childNodes = []; this.parentNode = null; }
  get firstChild() { return this.childNodes[0] || null; }
  appendChild(n) { if (n.parentNode) n.parentNode.removeChild(n); n.parentNode = this; this.childNodes.push(n); return n; }
  removeChild(n) { const i = this.childNodes.indexOf(n); this.childNodes.splice(i, 1); n.parentNode = null; return n; }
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
  set innerHTML(v) { throw new Error('innerHTML was used: ' + v); }
}
function* walk(n) { yield n; for (const c of n.childNodes) yield* walk(c); }
function send(node, type, extra = {}) {
  const e = { type, target: node, defaultPrevented: false, stopped: false, preventDefault() { e.defaultPrevented = true; }, stopPropagation() { e.stopped = true; }, ...extra };
  for (let n = node; n; n = n.parentNode) {
    for (const f of (n.listeners && n.listeners[type]) || []) f(e);
    if (e.stopped) break;
  }
  return e;
}
const NASTY = '<img src=x onerror=alert(1)>';

async function settings(who, opts) {
  const o = opts || {};
  const password = crypto.randomBytes(9).toString('hex');
  const { default: worker } = await import(WORKER_PATH);
  const module = { exports: {} };
  new Function('window', 'module', PAGE)({}, module);
  const API = module.exports.addresses.API;
  const PICS = module.exports.addresses.PICTURES;
  const kv = fakeKv();
  const person = (role, airports) => {
    const salt = crypto.randomBytes(16);
    const r = { password: { alg: 'pbkdf2-sha256', salt: salt.toString('base64'), iterations: 1000, hash: crypto.pbkdf2Sync(password, salt, 1000, 32, 'sha256').toString('base64') }, role, displayName: role, createdAt: '2026-01-01T00:00:00.000Z' };
    if (airports) r.airports = airports;
    return JSON.stringify(r);
  };
  kv.m.set('user:admin', person('admin'));
  kv.m.set('user:yqm.manager', person('operator', ['YQM']));
  kv.m.set('airport:YQM', JSON.stringify({ displayName: 'Moncton' }));
  kv.m.set('dry-dock', JSON.stringify({ v: 1, docked: [] }));
  const pic = (id, label, extra) => Object.assign({ id, type: 'image', category: 'background', source: 'upload', url: PICS.replace(/\/$/, '') + '/media-library/' + id + '.jpg', label, sizeBytes: 5000, uploadedAt: 1 }, extra || {});
  kv.m.set('media-library', JSON.stringify({ items: [
    pic('aaaa-1111', 'Harbour at dusk'), pic('bbbb-2222', NASTY, { category: 'ads' }), pic('eeee-5555', 'Bridge in fog'),
    { id: 'cccc-3333', type: 'video', category: 'ads', source: 'upload', url: PICS + 'media-library/cccc-3333.mp4', label: 'A film', uploadedAt: 1 }
  ].filter((i) => (o.drop || []).indexOf(i.id) === -1) }));
  kv.m.set('media-assignments', JSON.stringify({ airlines: {} }));
  kv.m.set('screens', JSON.stringify({ v: 1, screens: o.screens || {
    GATE44: { name: NASTY, airport: 'YQM', board: 'gids', gate: '4' },
    BAGS22: { name: 'Belts', airport: 'YQM', board: 'bids', gate: '' },
    HFX222: { name: 'Halifax gate 2', airport: 'YHZ', board: 'gids', gate: '2', choices: { blocks: { aircraft: true, media: true, map: true, order: ['map', 'aircraft', 'media'] }, bg: { mode: 'airline' } } }
  } }));
  const env = { FIDS_USERS: kv, FIDS_LIVE_FLIGHTS: fakeKv(), CITY_BG_CACHE: fakeKv(), JWT_SECRET: crypto.randomBytes(24).toString('hex') };
  const sent = [];
  const fetch = async (url, op = {}) => {
    assert.ok(url.startsWith(API + '/'), 'a request to another address: ' + url);
    const p = url.slice(API.length), method = op.method || 'GET';
    sent.push({ method, path: p, body: typeof op.body === 'string' ? JSON.parse(op.body) : op.body });
    if (o.list && method === 'GET' && p === '/api/screens') return new Response(JSON.stringify(o.list), { status: 200 });
    return worker.fetch(new Request(url, { method, headers: op.headers, body: method === 'GET' ? undefined : op.body }), env, { waitUntil() {}, passThroughOnException() {} });
  };
  const doc = new Node(null, '#document');
  doc.ownerDocument = doc; doc.listeners = {}; doc.hidden = false; doc.title = '';
  doc.addEventListener = (t, f) => { (doc.listeners[t] = doc.listeners[t] || []).push(f); };
  doc.createElement = (t) => new Element(doc, t);
  doc.createElementNS = (ns, t) => new Element(doc, t);
  doc.createTextNode = (t) => new Text(doc, String(t));
  doc.getElementById = (id) => { for (const n of walk(doc)) if (n instanceof Element && n.id === id) return n; return null; };
  const body = doc.createElement('body'); doc.body = body; doc.activeElement = body; doc.appendChild(body);
  for (const id of ['signin', 'app', 'layers', 'announcer']) { const d = doc.createElement('div'); d.setAttribute('id', id); body.appendChild(d); }
  const store = new Map();
  const steps = [{ state: null, hash: '#screens' }]; let at = 0;
  const win = {
    document: doc, setTimeout, clearTimeout, atob, scrollTo() {}, crypto: globalThis.crypto,
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); } },
    get location() { return { hash: steps[at].hash }; },
    history: { get state() { return steps[at].state; }, pushState(s) { steps.splice(at + 1); steps.push({ state: s, hash: steps[at].hash }); at++; }, replaceState(s, t, url) { steps[at] = { state: s, hash: url || steps[at].hash }; }, back() {} },
    addEventListener() {}, fetch
  };
  const pm = { exports: {} };
  new Function('window', 'module', PAGE)(win, pm);
  const page = pm.exports;
  page.tuning.writeGapMs = 0; page.tuning.againMs = 0;
  page.start();
  const $ = (id) => { const n = doc.getElementById(id); assert.ok(n, 'nothing on the page is called #' + id); return n; };
  const ui = {
    $, sent, kv,
    has: (id) => !!doc.getElementById(id),
    text: (id) => $(id).textContent,
    words: () => $('main').textContent,
    until: async (f, what) => { for (let i = 0; i < 300; i++) { if (f()) return; await new Promise((r) => setTimeout(r, 10)); } assert.fail('waited too long for ' + what); },
    click: (id) => { const n = $(id); assert.ok(!n.disabled, '#' + id + ' is switched off'); return send(n, 'click'); },
    choose: (id) => { const n = $(id); assert.ok(!n.disabled, '#' + id + ' is switched off'); n.checked = true; return send(n, 'change'); },
    tick: (id, on) => { const n = $(id); assert.ok(!n.disabled, '#' + id + ' is switched off'); n.checked = on; return send(n, 'change'); },
    type: (id, text) => { const n = $(id); n.value = text; return send(n, 'input'); },
    line: async (id, start) => { await ui.until(() => ui.has('line-' + id) && start.test(ui.text('line-' + id)), 'line ' + id + ' to read ' + start); return ui.text('line-' + id); },
    writes: () => sent.filter((s) => s.method !== 'GET' && s.path !== '/auth/login'),
    screen: (id) => JSON.parse(kv.m.get('screens')).screens[id],
    layers: () => $('layers').childNodes.length
  };
  ui.type('signin-name', who); ui.type('signin-pass', password);
  send($('signin-go').parentNode, 'submit');
  await new Promise((r) => setTimeout(r, 60));
  await ui.until(() => ui.has('main') && !/Reading /.test(ui.words()), 'the section to load');
  return ui;
}
/** The labels of the gate blocks, in the order the panel lists them. */
const blockList = (ui, code) => [...walk(ui.$('choices-area-' + code))].filter((n) => n instanceof Element && /^block-(aircraft|media|map)-/.test(n.id) && n.tagName === 'input').map((n) => n.id.split('-')[1]);

test('Screens list: Up and Down order a gate TV\'s blocks, from the left; Save sends the order with the screen as it is', async () => {
  const ui = await settings('admin');
  ui.click('choices-GATE44');
  assert.deepEqual(blockList(ui, 'GATE44'), ['aircraft', 'media', 'map'], 'the usual order');
  assert.ok(!ui.has('block-up-aircraft-GATE44'), 'the first has no Up');
  assert.ok(!ui.has('block-down-map-GATE44'), 'the last has no Down');
  assert.match(ui.text('choices-area-GATE44'), /From the left of the screen: the first one here is on the left\. Up and Down move a block\./);
  // no order of its own yet: the page says the TV may show another one
  assert.equal(ui.text('block-order-tv-GATE44'), 'No order of its own yet: the TV shows the order kept on it, which is this one unless staff moved a block in the menu on that TV. Moving a block here gives this TV its own order.');
  ui.click('block-up-map-GATE44');
  assert.ok(!ui.has('block-order-tv-GATE44'), 'moved: an order of its own');
  ui.click('block-up-map-GATE44');
  assert.deepEqual(blockList(ui, 'GATE44'), ['map', 'aircraft', 'media']);
  assert.deepEqual(ui.writes(), [], 'nothing is sent before Save');
  ui.click('save-choices-GATE44');
  assert.equal(await ui.line('choices-GATE44', /^Saved/), 'Saved for screen ' + NASTY + ' (GATE44). The TV changes within 2 minutes.');
  assert.deepEqual(ui.writes().map((w) => [w.method, w.path, w.body]), [['PUT', '/api/screens/GATE44',
    { name: NASTY, airport: 'YQM', board: 'gids', gate: '4', belt: '', choices: { blocks: { aircraft: true, media: true, map: true, order: ['map', 'aircraft', 'media'] } } }]]);
  assert.deepEqual(ui.screen('GATE44').choices, { blocks: { aircraft: true, media: true, map: true, order: ['map', 'aircraft', 'media'] } });
  assert.equal(ui.text('own-GATE44'), 'Own choices: From the left: map and weather, then aircraft, then advertisement.');
  assert.ok(!ui.has('block-order-tv-GATE44'), 'the line has an order now');
  // back to the usual order, with a block off: the usual order is kept, so
  // the TV shows it whatever order the browser on it keeps
  ui.click('block-down-map-GATE44');
  ui.click('block-down-map-GATE44');
  ui.tick('block-media-GATE44', false);
  ui.click('save-choices-GATE44');
  await ui.until(() => (ui.screen('GATE44').choices.blocks || {}).media === false, 'the block off');
  assert.deepEqual(ui.screen('GATE44').choices, { blocks: { aircraft: true, media: false, map: true, order: ['aircraft', 'media', 'map'] } });
  assert.equal(ui.text('own-GATE44'), 'Own choices: Without the advertisement. From the left: aircraft, then map and weather.');
  // a TV of v24231 with a block off and no order: Save leaves the order out
  const old = await settings('admin', { screens: { GATE44: { name: 'Gate 4', airport: 'YQM', board: 'gids', gate: '4', choices: { blocks: { aircraft: true, media: true, map: false } } } } });
  old.click('choices-GATE44');
  assert.ok(old.has('block-order-tv-GATE44'));
  old.choose('turned-GATE44-2');
  old.click('save-choices-GATE44');
  await old.line('choices-GATE44', /^Saved/);
  assert.deepEqual(old.screen('GATE44').choices, { turned: '90', blocks: { aircraft: true, media: true, map: false } });
});

test('Screens list: a gate TV\'s background, and pictures from the library that take turns', async () => {
  const ui = await settings('admin');
  ui.click('choices-GATE44');
  assert.equal(ui.$('bg-GATE44-0').checked, true, 'As the TV has it, at first');
  assert.match(ui.text('choices-area-GATE44'), /The city photo, or what staff picked in the menu on this TV\. It shows where a gate shows a picture: when no flight is at the gate, at a gate for arrivals only, and on the welcome panel\./);
  ui.choose('bg-GATE44-2');
  assert.match(ui.text('choices-area-GATE44'), /For this TV, over what was picked in the menu on it\. It shows where a gate shows a picture:/);
  ui.click('save-choices-GATE44');
  await ui.line('choices-GATE44', /^Saved/);
  assert.deepEqual(ui.screen('GATE44').choices, { bg: { mode: 'airline' } });
  assert.equal(ui.text('own-GATE44'), 'Own choices: Background: airline scenes.');
  // custom: no picture yet is not a background
  ui.choose('bg-GATE44-3');
  await ui.until(() => /No pictures yet\./.test(ui.text('choices-area-GATE44')) && !/Reading the library/.test(ui.text('choices-area-GATE44')), 'the library read');
  const n = ui.writes().length;
  ui.click('save-choices-GATE44');
  assert.equal(ui.text('line-choices-GATE44'), 'Add at least one picture from the library, or pick another background.');
  assert.equal(ui.writes().length, n, 'nothing sent');
  // Add a picture: the pictures of the library, no films
  ui.click('bgpic-add-GATE44');
  assert.equal(ui.layers(), 1, 'a panel');
  const tiles = [...walk(ui.$('layers'))].filter((x) => x instanceof Element && /^bgpick-\d+$/.test(x.id));
  assert.deepEqual(tiles.map((t) => t.textContent), ['Harbour at duskBackgrounds', 'Bridge in fogBackgrounds', NASTY + 'Gate screen ads'], 'names as text, never markup; the backgrounds first, then ads and logos');
  ui.type('bgpick-words', 'fog');
  ui.click('bgpick-0');
  assert.equal(ui.layers(), 0, 'the panel closes');
  ui.click('bgpic-add-GATE44');
  ui.click('bgpick-0');
  assert.match(ui.text('choices-area-GATE44'), /Bridge in fogPicture 1 of 2\.[\s\S]*Harbour at duskPicture 2 of 2\./);
  ui.click('bgpic-up-1-GATE44');
  assert.match(ui.text('choices-area-GATE44'), /Harbour at duskPicture 1 of 2\.[\s\S]*Bridge in fogPicture 2 of 2\./);
  ui.click('save-choices-GATE44');
  await ui.until(() => (ui.screen('GATE44').choices.bg || {}).mode === 'custom', 'the pictures saved');
  assert.deepEqual(ui.screen('GATE44').choices, { bg: { mode: 'custom', pics: ['aaaa-1111', 'eeee-5555'] } });
  assert.equal(ui.text('own-GATE44'), 'Own choices: Background: 2 pictures from the library.');
  // a picture taken out of the library since: shown as such, left out of the next save
  const ui2 = await settings('admin', { screens: JSON.parse(ui.kv.m.get('screens')).screens, drop: ['eeee-5555'] });
  ui2.click('choices-GATE44');
  await ui2.until(() => /Not in the library any more/.test(ui2.text('choices-area-GATE44')), 'the library read');
  assert.match(ui2.text('choices-area-GATE44'), /It is left out when the choices are saved\./);
  ui2.click('bgpic-off-0-GATE44');
  ui2.click('save-choices-GATE44');
  assert.equal(ui2.text('line-choices-GATE44'), 'Add at least one picture from the library, or pick another background.', 'the one left is not in the library: no background');
  ui2.click('bgpic-add-GATE44');
  ui2.click('bgpick-0');
  ui2.click('save-choices-GATE44');
  await ui2.line('choices-GATE44', /^Saved/);
  assert.deepEqual(ui2.screen('GATE44').choices.bg.pics, ['aaaa-1111'], 'the vanished one is left out');
  // back to As the TV has it: no background kept
  ui2.choose('bg-GATE44-0');
  ui2.click('save-choices-GATE44');
  await ui2.until(() => !('choices' in ui2.screen('GATE44')), 'the background cleared');
});

test('Screens list: a baggage TV has no row size to pick (the belt sign does not follow one); Undo sends nothing; a Manager of another airport only looks', async () => {
  const ui = await settings('yqm.manager');
  ui.click('choices-BAGS22');
  assert.ok(!ui.has('bg-BAGS22-0') && !ui.has('block-map-BAGS22'), 'a baggage TV has no background and no gate blocks');
  // no row size control: the belt rows of today (bidsv3) are sized by the
  // width of the list (--b3u), so a size would change nothing on the TV
  const area = [...walk(ui.$('choices-area-BAGS22'))].filter((n) => n instanceof Element);
  assert.deepEqual(area.filter((n) => /^bagsize-/.test(n.id)).map((n) => n.id), [], 'no bagsize- control');
  assert.doesNotMatch(ui.text('choices-area-BAGS22'), /Row size|belt rows/);
  assert.doesNotMatch(PAGE, /bagsize-/, 'nor anywhere on the page');
  assert.match(CORE, /var _BIDSV3_ON = true;/, 'the belt sign of today is the one that sizes its rows by the list width');
  // its other choices still work: a turn, Undo sends nothing
  ui.choose('turned-BAGS22-2');
  ui.click('save-choices-BAGS22');
  await ui.line('choices-BAGS22', /^Saved/);
  assert.deepEqual(ui.screen('BAGS22').choices, { turned: '90' });
  ui.choose('turned-BAGS22-1');
  const n = ui.writes().length;
  ui.click('undo-choices-BAGS22');
  assert.equal(ui.writes().length, n);
  assert.equal(ui.$('turned-BAGS22-2').checked, true, 'back to what is kept');
  // a size put on the line some other way: not shown, and a save from here
  // leaves it out, so the TV (and its menu size pills) are its own again
  const sized = await settings('yqm.manager', { screens: { BAGS22: { name: 'Belts', airport: 'YQM', board: 'bids', gate: '', choices: { bagSize: 'large', turned: '90' } } } });
  assert.equal(sized.text('own-BAGS22'), 'Own choices: Turned right.');
  sized.click('choices-BAGS22');
  sized.choose('turned-BAGS22-0');
  sized.click('save-choices-BAGS22');
  await sized.until(() => !('choices' in sized.screen('BAGS22')), 'the line saved without the size');
  assert.equal(sized.writes().pop().body.choices, null);
  // a list holding a TV of another airport: its choices shown, switched off
  const all = JSON.parse(ui.kv.m.get('screens'));
  const ro = await settings('yqm.manager', { list: all });
  ro.click('choices-HFX222');
  assert.deepEqual(blockList(ro, 'HFX222'), ['map', 'aircraft', 'media'], 'its own order, as kept');
  assert.ok(!ro.has('block-order-tv-HFX222'), 'it has an order of its own');
  assert.equal(ro.$('bg-HFX222-2').checked, true);
  assert.ok(ro.$('bg-HFX222-0').disabled && ro.$('block-map-HFX222').disabled);
  assert.ok(!ro.has('block-up-aircraft-HFX222') && !ro.has('block-down-map-HFX222'), 'no Up or Down to press');
  assert.equal(ro.text('own-HFX222'), 'Own choices: From the left: map and weather, then aircraft, then advertisement. Background: airline scenes.');
});

test('Screens list: the new choices fit a phone 390 px wide', () => {
  // the blocks list: on a wide screen the tick box and the arrows on one
  // line; on a phone the arrows under the name on every row (one shape for
  // all three, as the other lists of the page); the pictures wrap like every list
  assert.match(CSS, /\.choices \.rows \.actions \{ margin-top: 0; \}/);
  assert.match(CSS, /\.rows\.order \.ticks \{ flex: 1 1 180px; min-width: 0; margin-top: 0; \}/);
  assert.match(CSS, /\.rows\.order \.actions \{ flex: 0 1 auto; \}/);
  const phone = /@media \(max-width: 800px\) \{([\s\S]*?)\n\}/.exec(CSS)[1];
  assert.match(phone, /\.rows > li \{ flex-wrap: wrap; \}/);
  assert.match(phone, /\.rows\.order \.actions \{ flex: 1 1 100%; \}/, 'on a phone the arrows take their own line on every row');
  assert.ok(CSS.indexOf('.rows.order .actions { flex: 1 1 100%; }') > CSS.indexOf('.rows.order .actions { flex: 0 1 auto; }'), 'and the phone rule comes after, so it wins');
  const room = 390 - 32 - 32 - 24 - 5;
  assert.ok(180 <= room, 'a block fits beside nothing');
  const fixed = [...CSS.matchAll(/\.(?:choices|rows\.order|rows\.pics)[^{]*\{([^}]*)\}/g)].flatMap((m) => [...m[1].matchAll(/(?:^|;)\s*(?:width|min-width)\s*:\s*(\d+)px/g)].map((x) => +x[1]));
  assert.ok(fixed.every((px) => px <= room), 'fixed widths ' + fixed.join(', ') + ' within ' + room);
});

test('Staff words only: the boards say nothing new, and the page says when it goes online', () => {
  // nothing a passenger reads is added: the new words are the settings page's
  // and the staff menu's, in English like the rest of them
  for (const src of [HOST, BLOCKS]) assert.doesNotMatch(src, /Set for this TV/);
  const added = CORE.slice(CORE.indexOf('THE BACKGROUND OF A GATE TV, ON ITS LINE'), CORE.indexOf('// ── AIRLINE BG ROTATION STATE'));
  assert.doesNotMatch(added.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, ''), /'[A-Z][a-z]+ [a-z]+/, 'no sentence in the board code');
});
