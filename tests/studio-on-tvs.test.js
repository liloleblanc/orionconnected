// ═══════════════════════════════════════════════════════════════════════════
// v24237 — A DESIGN MADE IN THE DISPLAY STUDIO IS SAVED FOR THE AIRPORT AND
// PLAYS ON A REAL TV.
//
//   the server   (workers/fids-proxy.js) keeps each design of an airport and
//                its last five published versions; an Admin, or a Manager of
//                that airport, saves, publishes, rolls back and deletes; a
//                User looks; what is stored is rebuilt field by field (known
//                modules, numbers clamped, colours in hex, no markup, no
//                pasted pictures, 256 KB at most); a design is published only
//                with every passenger word in all nine board languages
//   the line     (the Screens list) may name a published design of the
//                airport made for that kind of screen: Design, beside the
//                TV's own choices, on the settings page and in the Studio
//   the TV       (fids-core.js, screen.html, rotate.html) goes to the Studio
//                player for its design; the player (studio-player.js) reads
//                the published version, follows the line every 30 seconds,
//                and goes back to the normal board when the design is
//                cleared, missing, broken or fails to draw
//
// Everything runs here as written: the real worker over a store in memory,
// the real player and board functions in stubbed windows, the real settings
// page in a small stand-in for a browser. Nothing leaves this process (fetch
// is refused), and passwords and signing secrets are made at run time.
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
const CORE = read('fids-current', 'js', 'fids-core.js');
const SCREEN_PAGE = read('fids-current', 'screen.html');
const ROTATE = read('fids-current', 'rotate.html');
const PAGE = read('settings-site', 'public', 'settings.js');
const STUDIO = read('fids-current', 'js', 'studio.js');
const STUDIO_PAGE = read('fids-current', 'studio', 'index.html');
const PLAYER = read('fids-current', 'js', 'studio-player.js');
const Schema = require(path.join(ROOT, 'fids-current', 'js', 'studio-schema.js'));
const Render = require(path.join(ROOT, 'fids-current', 'js', 'studio-render.js'));
const PASS = crypto.randomBytes(12).toString('hex');
const NINE = ['en', 'fr', 'es', 'de', 'it', 'pt', 'ja', 'zh', 'ar'];
const API = 'https://fids-proxy.n-leblanc1984.workers.dev';
const R2 = 'https://pub-e392224bda1a4096843ed05df504ca91.r2.dev';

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
  return { _s: s, getItem: (k) => (k in s ? s[k] : null), setItem: (k, v) => { s[k] = String(v); }, removeItem: (k) => { delete s[k]; } };
};
const settle = async (n) => { for (let i = 0; i < (n || 40); i++) await new Promise((r) => setImmediate(r)); };
// one word in all nine languages (each its own, so none is the English left in)
const nine = (en) => Object.fromEntries(NINE.map((l) => [l, l === 'en' ? en : en + ' ·' + l]));
// a constant of the worker, read from its source
const workerConst = (name) => {
  const at = WORKER.indexOf('const ' + name + ' = ');
  assert.ok(at !== -1, 'the worker has ' + name);
  const end = WORKER.indexOf('};\n', at);
  return new Function('return ' + WORKER.slice(WORKER.indexOf('=', at) + 1, end + 1))();
};

// ═══ THE SERVER ═══════════════════════════════════════════════════════════

function fakeKv() {
  const m = new Map();
  const kv = {
    m, reads: 0,
    async get(k, o) { kv.reads++; if (!m.has(k)) return null; const v = m.get(k); return (o === 'json' || (o && o.type === 'json')) ? JSON.parse(v) : v; },
    async put(k, v) { m.set(k, String(v)); },
    async delete(k) { m.delete(k); },
    async list(o) { const p = (o && o.prefix) || ''; return { keys: [...m.keys()].filter((k) => k.startsWith(p)).sort().map((name) => ({ name })), list_complete: true }; }
  };
  return kv;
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

async function world(makeKv) {
  const mod = await import(WORKER_PATH);
  const kv = (makeKv || fakeKv)();
  const env = { FIDS_USERS: kv, JWT_SECRET: crypto.randomBytes(24).toString('hex') };
  for (const [n, [role, airports]] of Object.entries(PEOPLE)) kv.m.set('user:' + n, JSON.stringify(account(role, airports)));
  kv.m.set('screens', JSON.stringify({ v: 1, screens: SCREENS }));
  // body: an object (sent as JSON) or a string (sent as it is)
  async function call(method, p, body, token) {
    const headers = { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.9' };
    if (token) headers.Authorization = 'Bearer ' + token;
    const sent = body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body);
    const res = await mod.default.fetch(new Request('https://fids-proxy.test' + p, { method, headers, body: sent }), env, { waitUntil() {}, passThroughOnException() {} });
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
  const stored = (key) => (kv.m.has(key) ? JSON.parse(kv.m.get(key)) : null);
  return { kv, call, token, screen, stored };
}

// A design as the Studio sends it: a starter of its family, with a text
// block whose words are in all nine languages.
function design(id, family, words, extra) {
  const doc = Schema.newDocument({ id, family, name: (extra && extra.name) || 'Look ' + id });
  doc.modules.push({ id: 'words-block', type: 'text', enabled: true, order: 20, props: { text: words === undefined ? nine('Welcome to Moncton') : words, size: 3 }, layout: { x: 5, y: 5, w: 40, h: 12 } });
  return Object.assign(doc, extra || {});
}
// The states a design was given to v24278, with their rules: a new one has none.
function withStates(doc) {
  doc.scenes.push({ id: 'highlight', label: 'Operational highlight', priority: 20, rule: { kind: 'data', condition: 'any-boarding' }, overrides: {} },
    { id: 'delay', label: 'Delay emphasis', priority: 30, rule: { kind: 'data', condition: 'any-delayed' }, overrides: {} });
  return doc;
}
const at = (id, ap) => '/api/studio/designs/' + (ap || 'YQM') + '/' + id;
const plain = (value) => JSON.parse(JSON.stringify(value));
async function saveAndPublish(w, who, doc, ap) {
  const t = await w.token(who);
  const s = await w.call('PUT', at(doc.id, ap), { document: doc }, t);
  assert.equal(s.status, 200, JSON.stringify(s.json));
  const p = await w.call('POST', at(doc.id, ap) + '/publish', undefined, t);
  assert.equal(p.status, 200, JSON.stringify(p.json));
  return p.json;
}

test('rights: an Admin and a Manager of the airport save and publish; a User and a Manager of another airport look; signed out, nothing', async () => {
  const w = await world();
  const doc = design('gate-look', 'gids');
  // signed out
  assert.equal((await w.call('GET', '/api/studio/designs/YQM')).status, 401);
  assert.equal((await w.call('PUT', at('gate-look'), { document: doc })).status, 401);
  assert.equal((await w.call('POST', at('gate-look') + '/publish')).status, 401);
  // a Manager of YQM saves; nothing is published by saving
  const yqm = await w.token('yqm');
  const saved = await w.call('PUT', at('gate-look'), { document: doc }, yqm);
  assert.equal(saved.status, 200, JSON.stringify(saved.json));
  assert.equal(saved.json.document.airport.iata, 'YQM');
  assert.equal(saved.json.published, null);
  assert.equal((await w.call('GET', '/api/studio/live/YQM/gate-look')).status, 404, 'saved is not published');
  // a User opens and looks, and the list carries no names
  const wall = await w.token('wall');
  const list = await w.call('GET', '/api/studio/designs/YQM', undefined, wall);
  assert.equal(list.status, 200);
  assert.equal(list.json.canChange, false);
  assert.deepEqual(Object.keys(list.json.docs), ['gate-look']);
  assert.equal(list.json.docs['gate-look'].name, 'Look gate-look');
  assert.equal(list.json.docs['gate-look'].updatedBy, undefined, 'who saved it is not shown');
  assert.equal((await w.call('GET', at('gate-look'), undefined, wall)).status, 200);
  for (const [method, p, body] of [['PUT', at('gate-look'), { document: doc }], ['POST', at('gate-look') + '/publish'], ['POST', at('gate-look') + '/rollback', { version: 1 }], ['DELETE', at('gate-look')]]) {
    assert.equal((await w.call(method, p, body, wall)).status, 403, 'a User may not ' + method + ' ' + p);
  }
  // a Manager of another airport, and a Manager of none
  const yhz = await w.token('yhz');
  assert.equal((await w.call('GET', '/api/studio/designs/YQM', undefined, yhz)).json.canChange, false);
  assert.equal((await w.call('PUT', at('gate-look'), { document: doc }, yhz)).status, 403);
  assert.equal((await w.call('POST', at('gate-look') + '/publish', undefined, yhz)).status, 403);
  assert.equal((await w.call('PUT', at('gate-look'), { document: doc }, await w.token('bare'))).status, 403);
  const own = await w.call('PUT', at('hfx-look', 'YHZ'), { document: design('hfx-look', 'gids') }, yhz);
  assert.equal(own.status, 200, 'a Manager of YHZ saves for YHZ');
  assert.equal(own.json.document.airport.iata, 'YHZ', 'the airport is the one of the address, whatever the design says');
  assert.equal((await w.call('GET', '/api/studio/designs/YHZ', undefined, yhz)).json.canChange, true);
  // a Manager of YQM publishes; an Admin publishes anywhere
  assert.equal((await w.call('POST', at('gate-look') + '/publish', undefined, yqm)).json.version, 1);
  const admin = await w.token('admin');
  assert.equal((await w.call('POST', at('hfx-look', 'YHZ') + '/publish', undefined, admin)).json.version, 1);
  // a TV reads the published version with no sign-in, in two storage reads: the
  // design, and the logos of its airport (v24329), for it has a logo in it
  const before = w.kv.reads;
  const live = await w.call('GET', '/api/studio/live/YQM/gate-look');
  assert.equal(live.status, 200);
  assert.equal(w.kv.reads - before, 2, 'two storage reads per refresh');
  assert.equal(live.json.version, 1);
  assert.equal(live.json.document.family, 'gids');
  assert.equal(live.json.document.status, 'published');
  assert.deepEqual(live.json.document.modules.find((m) => m.id === 'words-block').props.text, nine('Welcome to Moncton'));
  assert.equal((await w.call('GET', '/api/studio/live/YQM/not-here')).status, 404);
  assert.equal((await w.call('GET', '/api/studio/live/YHZ/gate-look')).status, 404, 'a design is the airport\'s own');
});

test('validation: known modules only, numbers clamped, colours in hex, unknown fields left out, 256 KB at most', async () => {
  const w = await world();
  const admin = await w.token('admin');
  const put = (doc, id) => w.call('PUT', at(id || doc.id), { document: doc }, admin);
  // a kind of module the Studio does not have, or one of another kind of screen
  const odd = design('odd-look', 'gids');
  odd.modules.push({ id: 'frame-1', type: 'iframe', props: {}, layout: {} });
  assert.match((await put(odd)).json.error, /kind the Studio does not have: iframe/);
  const other = design('odd-look', 'gids');
  other.modules.push({ id: 'claims-1', type: 'claim-table', props: {}, layout: {} });
  assert.equal((await put(other)).status, 400, 'a baggage claim table is not a gate module');
  const family = design('odd-look', 'gids'); family.family = 'kiosk';
  assert.match((await put(family)).json.error, /unknown display type/);
  // numbers clamped
  const big = design('big-look', 'fids');
  big.canvas = { width: 99999, height: -5, safeArea: true };
  big.modules[0].layout = { x: 500, y: -20, w: 100, h: 1 };
  big.modules.find((m) => m.id === 'words-block').props.size = 99;
  big.modules.push({ id: 'box-1', type: 'box', props: { opacity: -3, radius: 400, fill: '#ff0000' }, layout: { x: 1, y: 1, w: 5, h: 5 } });
  const kept = await put(big);
  assert.equal(kept.status, 200, JSON.stringify(kept.json));
  assert.deepEqual([kept.json.document.canvas.width, kept.json.document.canvas.height], [3840, 360]);
  assert.deepEqual(kept.json.document.modules[0].layout, { x: 96, y: 0, w: 4, h: 4 });
  assert.equal(kept.json.document.modules.find((m) => m.id === 'words-block').props.size, 60);
  // v24328 — letters up to 60 for words, a clock and a piece of the flight, in
  // the design and in its looks (a look says only what it has of its own)
  const pieces = design('piece-look', 'gids');
  pieces.modules.push({ id: 'bare-piece', type: 'flight-piece', props: { shows: 'gate', only: 'bare', size: 99 }, layout: { x: 1, y: 1, w: 30, h: 30 } },
    { id: 'whole-piece', type: 'flight-piece', props: { shows: 'gate', size: 30 }, layout: { x: 40, y: 1, w: 30, h: 30 } },
    { id: 'date-alone', type: 'clock', props: { showTime: false, size: 30 }, layout: { x: 1, y: 60, w: 30, h: 20 } });
  pieces.scenes = [{ id: 'piece-look-2', label: 'Another look', priority: 10, rule: { type: 'manual' }, overrides: { 'bare-piece': { props: { size: 44 } }, 'whole-piece': { props: { size: 44 } } } }];
  const alone = await put(pieces);
  assert.equal(alone.status, 200, JSON.stringify(alone.json));
  const its = (id) => alone.json.document.modules.find((m) => m.id === id).props, looks = alone.json.document.scenes[0].overrides;
  assert.deepEqual([its('bare-piece').only, its('bare-piece').size, its('whole-piece').size, its('date-alone').showTime, its('date-alone').size], ['bare', 60, 30, false, 30]);
  assert.deepEqual([looks['bare-piece'].props.size, looks['whole-piece'].props.size], [44, 44]);
  const half = design('half-look', 'gids');
  half.modules.push({ id: 'half-piece', type: 'flight-piece', props: { shows: 'gate', only: 'half' }, layout: { x: 1, y: 1, w: 30, h: 30 } });
  assert.match((await put(half)).json.error, /only cannot be half/);
  // a text block is 1 at least, as it is drawn (0.6 was 11 px on a 1920 TV)
  const small = design('small-look', 'fids');
  small.modules.find((m) => m.id === 'words-block').props.size = 0.6;
  const smallKept = await put(small);
  assert.equal(smallKept.status, 200, JSON.stringify(smallKept.json));
  assert.equal(smallKept.json.document.modules.find((m) => m.id === 'words-block').props.size, 1);
  assert.deepEqual(kept.json.document.modules.find((m) => m.id === 'box-1').props, { opacity: 5, radius: 20, fill: '#ff0000' });
  // colours in hex only
  for (const bad of ['red', 'url(javascript:alert(1))', 'expression(alert(1))', '#12345g']) {
    const c = design('colour-look', 'fids');
    c.brand.colors.accent = bad;
    assert.match((await put(c)).json.error, /accent colour must be a colour written like #1a2b3c/, bad);
  }
  const fill = design('colour-look', 'fids');
  fill.modules.push({ id: 'box-2', type: 'box', props: { fill: 'rgb(0,0,0);background:url(x)' }, layout: {} });
  assert.equal((await put(fill)).status, 400);
  // a setting the Studio does not have, and a field the design does not have, are left out
  const extra = design('extra-look', 'fids');
  extra.script = '<script>alert(1)</script>';
  extra.modules.find((m) => m.id === 'words-block').props.onclick = 'alert(1)';
  extra.modules.find((m) => m.id === 'words-block').props.style = 'position:fixed;inset:0';
  const ex = await put(extra);
  assert.equal(ex.status, 200);
  assert.equal(ex.json.document.script, undefined);
  assert.deepEqual(Object.keys(ex.json.document.modules.find((m) => m.id === 'words-block').props).sort(), ['size', 'text']);
  // one-of settings and switches
  const one = design('one-look', 'fids');
  one.modules.find((m) => m.id === 'words-block').props.align = 'justify; color:red';
  assert.match((await put(one)).json.error, /align cannot be/);
  // the id of the address, and an id that is a name an object already has
  assert.match((await put(design('one-look', 'fids'), 'two-look')).json.error, /does not match its address/);
  for (const id of ['__proto__', 'constructor', 'prototype']) {
    assert.equal((await w.call('PUT', at(id), { document: design(id, 'fids') }, admin)).status, 400, id);
    assert.equal((await w.call('GET', '/api/studio/live/YQM/' + id)).status, 400, id);
  }
  // 256 KB at most, before anything is read
  const huge = design('huge-look', 'fids');
  huge.data.flights = [];
  const body = JSON.stringify({ document: huge, padding: 'x'.repeat(260 * 1024) });
  const tooBig = await w.call('PUT', at('huge-look'), body, admin);
  assert.equal(tooBig.status, 413);
  assert.match(tooBig.json.error, /larger than 256 KB/);
  assert.equal(w.stored('studio:doc:YQM:huge-look'), null);
  // at most 60 designs an airport
  const index = w.stored('studio:index:YQM');
  for (let i = 0; i < 60; i++) index.docs['filler-' + i] = { id: 'filler-' + i, name: 'x', family: 'fids', published: null };
  w.kv.m.set('studio:index:YQM', JSON.stringify(index));
  assert.equal((await put(design('one-more', 'fids'))).status, 409);
  assert.equal((await put(big)).status, 200, 'a design already there still saves');
});

test('injection is refused: markup and script addresses in words, prototype keys, pictures pasted in', async () => {
  const w = await world();
  const admin = await w.token('admin');
  const put = (doc) => w.call('PUT', at(doc.id), { document: doc }, admin);
  for (const nasty of ['<img src=x onerror=alert(1)>', 'Hi <script>alert(1)</script>', 'javascript:alert(1)', 'a onmouseover=alert(1)', 'data:text/html,<b>x</b>', '< svg/onload=alert(1)>']) {
    const words = nine('Welcome');
    words.de = nasty;
    const r = await put(design('nasty-look', 'gids', words));
    assert.equal(r.status, 400, nasty);
    assert.match(r.json.error, /markup or a script/, nasty);
  }
  const named = design('nasty-look', 'gids'); named.name = '<b>Gate</b>';
  assert.equal((await put(named)).status, 400);
  const scene = withStates(design('nasty-look', 'gids')); scene.scenes[1].label = '<i>x</i>';
  assert.equal((await put(scene)).status, 400);
  // a language the boards do not show
  const lang = design('nasty-look', 'gids', Object.assign(nine('Welcome'), { xx: 'Hello' }));
  assert.match((await put(lang)).json.error, /language the boards do not show/);
  // prototype keys, at any depth, sent as raw JSON
  const base = JSON.stringify({ document: design('proto-look', 'gids') });
  for (const raw of [
    base.replace('"schema":', '"__proto__":{"polluted":true},"schema":'),
    base.replace('"size":3', '"size":3,"constructor":{"prototype":{"polluted":true}}'),
    base.replace('"overrides":{}', '"overrides":{"__proto__":{"enabled":false}}')
  ]) {
    const r = await w.call('PUT', at('proto-look'), raw, admin);
    assert.equal(r.status, 400, raw.slice(0, 80));
    assert.match(r.json.error, /not allowed/);
  }
  assert.equal(({}).polluted, undefined, 'nothing reached a prototype');
  assert.equal(w.stored('studio:doc:YQM:proto-look'), null);
  // pictures: by their address in the asset or media library, never pasted in
  const pasted = design('logo-look', 'gids'); pasted.brand.logo = 'data:image/png;base64,iVBORw0KGgo=';
  const pr = await put(pasted);
  assert.equal(pr.status, 400);
  assert.match(pr.json.error, /pasted into the design\. Upload it to the media library/);
  for (const src of ['https://evil.example/x.png', '//evil.example/x.png', '/logos/../../secret.png', 'javascript:alert(1)', '/logos/x.html', R2 + '/other/x.png']) {
    const img = design('img-look', 'gids');
    img.modules.push({ id: 'pic-1', type: 'image', props: { src }, layout: {} });
    assert.equal((await put(img)).status, 400, src);
  }
  for (const src of ['/logos/airlines/AC.svg', '/assets/media/welcome.jpg?v=24232', R2 + '/media-library/0b9c-11.png', R2 + '/airports/YQM/logo.svg']) {
    const img = design('img-look', 'gids');
    img.modules.push({ id: 'pic-1', type: 'image', props: { src }, layout: {} });
    img.brand.logo = src;
    const r = await put(img);
    assert.equal(r.status, 200, src + ' ' + JSON.stringify(r.json));
    assert.equal(r.json.document.brand.logo, src);
  }
  // and the renderer escapes what it shows, whatever came in
  const esc = Schema.normalizeDocument(design('esc-look', 'gids', { en: '<b>x</b>' }));
  const html = Render.canvasHTML(esc, { airport: esc.airport, family: esc.family, canvas: esc.canvas, language: 'en', direction: 'ltr', rows: { departures: [], arrivals: [] }, clock: { time: '10:10', date: '', minutes: 610 } });
  assert.doesNotMatch(html, /<b>x<\/b>/);
});

test('version history: the last five published versions, and a roll back that puts one on the TVs again', async () => {
  const w = await world();
  const admin = await w.token('admin');
  for (let v = 1; v <= 7; v++) {
    const r = await saveAndPublish(w, 'admin', design('gate-look', 'gids', nine('Edition ' + v)));
    assert.equal(r.version, v);
  }
  const got = await w.call('GET', at('gate-look'), undefined, admin);
  assert.deepEqual(got.json.versions.map((v) => v.version), [7, 6, 5, 4, 3], 'the last five');
  // one time for the design and its version: a later one says it was saved since
  assert.equal(got.json.updatedAt, got.json.published.publishedAt);
  assert.equal(got.json.published.version, 7);
  assert.equal((await w.call('GET', '/api/studio/live/YQM/gate-look')).json.document.modules.find((m) => m.id === 'words-block').props.text.en, 'Edition 7');
  // an older one is gone; a Manager of another airport may not roll back
  assert.equal((await w.call('POST', at('gate-look') + '/rollback', { version: 2 }, admin)).status, 404);
  assert.equal((await w.call('POST', at('gate-look') + '/rollback', { version: 'x' }, admin)).status, 400);
  assert.equal((await w.call('POST', at('gate-look') + '/rollback', { version: 4 }, await w.token('yhz'))).status, 403);
  // back to v4, as v8
  const back = await w.call('POST', at('gate-look') + '/rollback', { version: 4 }, await w.token('yqm'));
  assert.equal(back.status, 200, JSON.stringify(back.json));
  assert.deepEqual([back.json.version, back.json.from], [8, 4]);
  const live = await w.call('GET', '/api/studio/live/YQM/gate-look');
  assert.equal(live.json.version, 8);
  assert.equal(live.json.document.modules.find((m) => m.id === 'words-block').props.text.en, 'Edition 4');
  const after = await w.call('GET', at('gate-look'), undefined, admin);
  assert.equal(after.json.document.modules.find((m) => m.id === 'words-block').props.text.en, 'Edition 4', 'the working copy follows');
  assert.deepEqual(after.json.versions.map((v) => v.version), [8, 7, 6, 5, 4]);
  // a published design keeps its kind of screen
  assert.equal((await w.call('PUT', at('gate-look'), { document: design('gate-look', 'fids') }, admin)).status, 409);
  // the Studio clears an unchanged design away by itself: not one that was published, or saved again since
  const as = (t) => w.call('DELETE', at('gate-look') + '?as=' + t, undefined, admin), known = w.stored('studio:index:YQM').docs['gate-look'];
  const no = await as(known.updatedAt); assert.equal(no.status, 409); assert.deepEqual(no.json.doc, known);
  assert.equal((await w.call('PUT', at('plain'), { document: design('plain', 'fids') }, admin)).status, 200);
  const first = w.stored('studio:index:YQM').docs.plain, gone = (t) => w.call('DELETE', at('plain') + '?as=' + t, undefined, admin);
  assert.equal((await gone(first.updatedAt - 1)).status, 409); assert.ok(w.stored('studio:doc:YQM:plain'));
  assert.equal((await gone(first.updatedAt)).status, 200); assert.equal(w.stored('studio:doc:YQM:plain'), null);
  // deleting a design sends the TVs that played it back to their board
  assert.equal((await w.call('PUT', '/api/screens/GATE44', { ...SCREENS.GATE44, design: 'gate-look' }, admin)).status, 200);
  assert.equal(w.screen('GATE44').design, 'gate-look');
  assert.equal((await w.call('DELETE', at('gate-look'), undefined, admin)).status, 200);
  assert.equal(w.screen('GATE44').design, undefined);
  assert.equal((await w.call('GET', '/api/studio/live/YQM/gate-look')).status, 404);
  assert.equal(w.stored('studio:hist:YQM:gate-look'), null);
  assert.deepEqual(w.stored('studio:index:YQM').docs, {});
});

test('the words staff type: published in the languages the screen shows, and shown in the ones they have where a TV has others', async () => {
  const w = await world();
  const admin = await w.token('admin');
  const publish = async (doc) => {
    const s = await w.call('PUT', at(doc.id), { document: doc }, admin);
    assert.equal(s.status, 200, JSON.stringify(s.json));
    return { saved: s.json, published: await w.call('POST', at(doc.id) + '/publish', undefined, admin) };
  };
  // a language of the airport missing (YQM shows English and French): saved (a draft), never published
  const one = await publish(design('words-look', 'gids', { en: 'Welcome' }));
  assert.deepEqual(one.saved.missing, [{ module: 'words-block', type: 'text', prop: 'text', scene: '', missing: ['fr'] }], 'the save says what is missing');
  assert.equal(one.published.status, 422);
  assert.equal(one.published.json.missing[0].prop, 'text');
  assert.match(one.published.json.error, /^Not published: words lack a language of this screen/);
  // none of the languages of the screen
  assert.deepEqual((await publish(design('words-look', 'gids', { es: 'Hola', ar: 'مرحبا' }))).published.json.missing[0].missing, ['en', 'fr']);
  assert.equal((await w.call('GET', '/api/studio/live/YQM/words-look')).status, 404);
  // a plain string, from a design made before, does not say its language
  const plain = await publish(design('words-look', 'gids', 'Welcome'));
  assert.deepEqual(plain.published.json.missing[0].missing, ['en', 'fr']);
  // both languages of the airport are enough, in one request and in two
  const two = design('two-look', 'gids', { en: 'Welcome', fr: 'Bienvenue' });
  assert.equal((await publish(two)).published.status, 200);
  assert.equal((await w.call('POST', at('two-look') + '/publish', { document: two }, admin)).status, 200);
  // the languages of the record of the airport, and those of the design before them
  w.kv.m.set('airport:YQM', JSON.stringify({ code: 'YQM', langs: ['en', 'es'] }));
  assert.deepEqual((await publish(two)).published.json.missing[0].missing, ['es']);
  assert.deepEqual((await w.call('POST', at('two-look') + '/publish', { document: two }, admin)).json.missing[0].missing, ['es']);
  const own = design('own-look', 'gids', { en: 'Welcome', fr: 'Bienvenue' }); own.languages = Object.assign({}, own.languages, { enabled: ['en', 'fr'] });
  assert.equal((await publish(own)).published.status, 200);
  w.kv.m.delete('airport:YQM');
  // the English left in a language with its own script is not a translation
  const left = nine('Welcome'); left.ja = 'Welcome';
  const inJapanese = design('words-look', 'gids', left); inJapanese.languages = Object.assign({}, inJapanese.languages, { enabled: ['en', 'ja'] });
  assert.deepEqual((await publish(inJapanese)).published.json.missing[0].missing, ['ja']);
  // a code or a number may stay as it is
  const code = design('code-look', 'gids', Object.fromEntries(NINE.map((l) => [l, 'AC 8821']))); code.languages = inJapanese.languages;
  assert.equal((await publish(code)).published.status, 200);
  // a picture block with no picture
  const pic = design('words-look', 'gids');
  pic.modules.push({ id: 'pic-1', type: 'image', props: {}, layout: {} });
  assert.deepEqual((await publish(pic)).published.json.missing, [{ module: 'pic-1', type: 'image', prop: 'src', scene: '', missing: ['picture'] }]);
  // the words of a state
  const st = withStates(design('words-look', 'gids'));
  st.scenes[2].overrides = { 'words-block': { props: { text: { en: 'Delayed' } } } };
  const sr = await publish(st);
  assert.equal(sr.published.status, 422);
  assert.equal(sr.published.json.missing[0].scene, st.scenes[2].id);
  // every word there: published
  const all = design('words-look', 'gids');
  all.modules.push({ id: 'ad-1', type: 'advertisement', props: { headline: nine('Fly'), body: nine('Every day') }, layout: {} });
  const ok = await publish(all);
  assert.deepEqual(ok.saved.missing, []);
  assert.equal(ok.published.status, 200);
  // the Studio asks the same before it puts a design on a TV
  const box = { Render };
  vm.createContext(box);
  vm.runInContext(lift(STUDIO, 'missingWords') + lift(STUDIO, 'languagesLeft') + '\nthis.missing = missingWords;', box);
  for (const doc of [design('a', 'gids', { en: 'Welcome', fr: 'Bienvenue' }), design('b', 'gids', 'Welcome'), design('c', 'gids', { de: 'Hallo' }), inJapanese, pic, st, all]) {
    const server = (await w.call('PUT', at('mirror'), { document: { ...doc, id: 'mirror' } }, admin)).json.missing;
    assert.deepEqual(JSON.parse(JSON.stringify(box.missing(Schema.normalizeDocument({ ...doc, id: 'mirror' })))), server, 'the Studio and the server agree');
  }
  // and asks for each missing word before any TV: no window of a TV opens with one left
  assert.match(lift(STUDIO, 'tvNext'), /if \(tv\.at < tv\.words\.length\) \{ tvWords\(''\); return; \}\s*const left = missingWords\(documentModel\);\s*if \(left\.length\) \{[^}]*tvWords\(''\); return; \}/);
  // one list of the words a passenger reads, in the renderer and the server
  assert.deepEqual(workerConst('STUDIO_WORD_PROPS'), JSON.parse(JSON.stringify(Render.WORD_PROPS)));
  // on a TV a word missing in the language on screen is shown in one it has, as in the editor
  assert.equal(Render.wordsFor({ en: 'Welcome' }, { language: 'fr', strictWords: true }), 'Welcome');
  assert.equal(Render.wordsFor({ en: 'Welcome' }, { language: 'fr' }), 'Welcome');
  assert.equal(Render.wordsFor('Welcome', { language: 'en', strictWords: true }), '', 'words that do not say their language never reach a TV');
  assert.equal(Render.wordsFor(nine('Welcome'), { language: 'ar', strictWords: true }), 'Welcome ·ar');
  assert.match(PLAYER, /strictWords: true,/);
});

test('the server knows the modules of the Studio, kind by kind', () => {
  const types = workerConst('STUDIO_MODULE_TYPES');
  for (const family of Object.keys(Schema.DISPLAY_FAMILIES)) {
    assert.deepEqual(types[family], Schema.MODULE_REGISTRY[family].map((m) => m.type), family);
  }
  const blocks = (Schema.BUILDING_BLOCKS || []).map((b) => b.type);
  assert.deepEqual(blocks.slice().sort(), ['box', 'clock', 'image', 'text']);
  assert.match(WORKER, /const STUDIO_BLOCK_TYPES = \["text", "box", "image", "clock"\];/);
  // v24278: a check-in design has its TV; a baggage office one has none,
  // since nothing measures the numbers it shows
  assert.deepEqual(workerConst('STUDIO_BOARD_FAMILY'), { fids: 'fids', gids: 'gids', bids: 'bids', checkin: 'checkin' });
  // v24285: and the air traffic TV, which plays no design
  assert.match(WORKER, /const SCREEN_BOARDS = \["fids", "gids", "bids", "checkin", "traffic"\];/);
  assert.equal(workerConst('STUDIO_BOARD_FAMILY').traffic, undefined);
});

// ═══ THE LINE IN THE SCREENS LIST ═════════════════════════════════════════

test('a TV line names a design: a published design of its airport, made for its kind of screen; left out, it is kept; cleared, it is gone', async () => {
  const w = await world();
  const admin = await w.token('admin');
  await saveAndPublish(w, 'admin', design('gate-look', 'gids'));
  await saveAndPublish(w, 'admin', design('hall-look', 'fids'));
  assert.equal((await w.call('PUT', at('draft-look'), { document: design('draft-look', 'gids') }, admin)).status, 200);
  const put = (id, extra, who) => w.call('PUT', '/api/screens/' + id, { ...SCREENS[id], ...extra }, who || admin);
  // the public record says nothing of a design until one is set
  assert.deepEqual((await w.call('GET', '/api/screens/HALL22')).json, { claimed: true, id: 'HALL22', name: 'Hall', airport: 'YQM', board: 'fids', gate: '', belt: '', choices: {} });
  const set = await put('GATE44', { design: 'gate-look' });
  assert.equal(set.status, 200, JSON.stringify(set.json));
  assert.equal(set.json.screen.design, 'gate-look');
  assert.equal((await w.call('GET', '/api/screens/GATE44')).json.design, 'gate-look');
  // refused: another kind of screen, not published, another airport, not an id
  assert.match((await put('GATE44', { design: 'hall-look' })).json.error, /made for another kind of screen/);
  assert.match((await put('GATE44', { design: 'draft-look' })).json.error, /not published for YQM/);
  assert.match((await put('HFX222', { design: 'gate-look' })).json.error, /not published for YHZ/);
  for (const bad of ['<x>', 'a', '__proto__', 42, { id: 'gate-look' }]) assert.equal((await put('GATE44', { design: bad })).status, 400, JSON.stringify(bad));
  assert.equal(w.screen('GATE44').design, 'gate-look', 'nothing refused was kept');
  // left out (the settings page saving a name or choices): kept
  assert.equal((await put('GATE44', { name: 'Gate four' })).status, 200);
  assert.equal(w.screen('GATE44').design, 'gate-look');
  // moved to another kind of screen: the design does not go with it
  assert.equal((await put('GATE44', { board: 'fids', gate: '' })).status, 200);
  assert.equal(w.screen('GATE44').design, undefined);
  assert.equal((await put('GATE44', { design: 'gate-look' })).status, 200);
  // cleared
  assert.equal((await put('GATE44', { design: null })).status, 200);
  assert.equal(w.screen('GATE44').design, undefined);
  assert.equal((await w.call('GET', '/api/screens/GATE44')).json.design, undefined);
  assert.equal((await put('GATE44', { design: 'gate-look' })).status, 200);
  assert.equal((await put('GATE44', { design: '' })).status, 200);
  assert.equal(w.screen('GATE44').design, undefined);
  // who: a Manager of the airport, not a User or a Manager of another airport
  assert.equal((await put('GATE44', { design: 'gate-look' }, await w.token('yqm'))).status, 200);
  assert.equal((await put('GATE44', { design: null }, await w.token('wall'))).status, 403);
  assert.equal((await put('GATE44', { design: null }, await w.token('yhz'))).status, 403);
  assert.equal(w.screen('GATE44').design, 'gate-look');
});

// ═══ THE TV ═══════════════════════════════════════════════════════════════

test('a paired TV on its board goes to the Studio player for its design, and stays on its board for ten minutes after the player could not play it', () => {
  const now = Date.now();
  const box = { URLSearchParams, Date, JSON, Number, localStorage: mem(), window: { location: { pathname: '/gids.html', search: '?ap=YQM&screen=GATE44&gate=4' } } };
  vm.createContext(box);
  vm.runInContext(lift(CORE, '_fidsScreenBoardPage') + lift(CORE, '_fidsScreenDrift') + '\nvar FIDS_SCREEN_DESIGN_OFF_MS = 600000;\nthis.drift = _fidsScreenDrift;', box);
  const line = { claimed: true, airport: 'YQM', board: 'gids', gate: '4', belt: '' };
  assert.equal(box.drift(line, 'GATE44'), '', 'no design: its board, as before');
  // the board and its gate ride along, for the player to fall back to when it can read nothing
  assert.equal(box.drift({ ...line, design: 'gate-look' }, 'GATE44'), '/studio/player.html?ap=YQM&screen=GATE44&design=gate-look&board=gids&gate=4');
  assert.equal(box.drift({ claimed: true, airport: 'YQM', board: 'bids', gate: '', belt: '2', design: 'bag-look' }, 'GATE44'), '/studio/player.html?ap=YQM&screen=GATE44&design=bag-look&board=bids&belt=2');
  assert.equal(box.drift({ ...line, design: '<x>' }, 'GATE44'), '', 'not a design id: its board');
  // the player left a note: the same design on the same TV, a moment ago
  box.localStorage.setItem('oc_screen_design_off', JSON.stringify({ id: 'GATE44', design: 'gate-look', at: now - 60000 }));
  assert.equal(box.drift({ ...line, design: 'gate-look' }, 'GATE44'), '', 'it stays on its board');
  assert.equal(box.drift({ ...line, design: 'gate-look', gate: '5' }, 'GATE44'), '/gids.html?ap=YQM&screen=GATE44&gate=5', 'and still follows its line');
  assert.equal(box.drift({ ...line, design: 'new-look' }, 'GATE44'), '/studio/player.html?ap=YQM&screen=GATE44&design=new-look&board=gids&gate=4', 'another design is tried at once');
  box.localStorage.setItem('oc_screen_design_off', JSON.stringify({ id: 'GATE44', design: 'gate-look', at: now - 11 * 60000 }));
  assert.equal(box.drift({ ...line, design: 'gate-look' }, 'GATE44'), '/studio/player.html?ap=YQM&screen=GATE44&design=gate-look&board=gids&gate=4', 'ten minutes on, it tries again');
  assert.match(CORE, /var FIDS_SCREEN_DESIGN_OFF_MS = 600000;/);
  // the follow that runs this every 30 seconds keeps the TV's own choices before it leaves
  assert.match(lift(CORE, '_fidsScreenFollow'), /if \(to\) \{[^}]*_fidsScreenChoicesKeep\(doc\);\s*window\.location\.replace\(to\);/);
  // the pairing page and the tour send it the same way
  const pair = { ID: 'GATE44', localStorage: mem(), JSON, Date, Number };
  vm.createContext(pair);
  vm.runInContext(lift(SCREEN_PAGE, 'boardUrl') + '\nthis.url = boardUrl;', pair);
  assert.equal(pair.url({ ...line, design: 'gate-look' }), '/studio/player.html?ap=YQM&screen=GATE44&design=gate-look&board=gids&gate=4');
  assert.equal(pair.url(line), '/gids.html?ap=YQM&screen=GATE44&gate=4');
  pair.localStorage.setItem('oc_screen_design_off', JSON.stringify({ id: 'GATE44', design: 'gate-look', at: Date.now() }));
  assert.equal(pair.url({ ...line, design: 'gate-look' }), '/gids.html?ap=YQM&screen=GATE44&gate=4');
  assert.match(lift(ROTATE, 'checkHome'), /if \(typeof doc\.design === 'string' && \/\^\[A-Za-z0-9_-\]\{3,64\}\$\/\.test\(doc\.design\)\) \{\s*u = '\/studio\/player\.html\?ap=' \+ encodeURIComponent\(ap\) \+ '&screen=' \+ encodeURIComponent\(_homeScreen\) \+ '&design=' \+ encodeURIComponent\(doc\.design\) \+ '&board=' \+ encodeURIComponent\(doc\.board\);\s*if \(doc\.gate\) u \+= '&gate=' \+ encodeURIComponent\(doc\.gate\);\s*if \(doc\.belt && doc\.board === 'bids'\) u \+= '&belt=' \+ encodeURIComponent\(doc\.belt\);/);
});

// The Studio player as a TV runs it: its page's scripts in a window of
// their own, the server's answers handed in, the timers run by hand.
const PLAYER_FILES = ['board-strings.js', 'studio-airports.js', 'studio-flight.js', 'studio-data.js', 'studio-schema.js', 'shared-names.js', 'airport-coords.js', 'studio-render.js', 'studio-player.js'];
async function playerTv(search, answer, opts) {
  const o = opts || {};
  const went = [], asked = [], timers = [];
  const nodes = {};
  const node = (id) => nodes[id] || (nodes[id] = { id, hidden: true, innerHTML: '', textContent: '', className: '', dataset: {}, style: {}, attrs: {},
    setAttribute(k, v) { this.attrs[k] = String(v); }, removeAttribute(k) { delete this.attrs[k]; } });
  const win = {
    URLSearchParams, URL, console, Intl, TextEncoder,
    location: { search, hostname: 'yqm.orionconnected.com', replace(u) { went.push(u); } },
    localStorage: o.storage || mem(),
    document: { querySelector: (sel) => node(sel.replace(/^#/, '')), createElement: () => ({ addEventListener() {} }), head: { appendChild() {} }, title: '' },
    fetch: async (url) => {
      // (v: as of when the line is asked for, v24318; the line is the same)
      const u = String(url).replace(/[?&]_oc=\d+$/, '').replace(/(\/api\/screens\/[A-Z0-9]+)\?v=(now|\d+)$/, '$1');
      asked.push(u);
      const a = answer(u);
      if (!a) throw new Error('offline');
      return { ok: a.status === 200, status: a.status, json: async () => JSON.parse(JSON.stringify(a.body)) };
    },
    setInterval: (f, ms) => { timers.push({ f, ms }); return timers.length; },
    setTimeout: (f, ms) => { timers.push({ f, ms, once: true }); return timers.length; },
    clearTimeout() {}, clearInterval() {}, addEventListener() {},
    // the router of the boards, as the page has it: the rows of the airport
    adbFetch: async () => o.rows || { departures: [], arrivals: [] }
  };
  win.window = win; win.self = win; win.top = win;
  vm.createContext(win);
  for (const f of PLAYER_FILES) {
    if (f === 'studio-player.js' && o.beforePlayer) o.beforePlayer(win);
    vm.runInContext(read('fids-current', 'js', f), win, { filename: f });
  }
  await settle();
  return {
    win, went, asked, nodes,
    run: async (ms) => { for (const t of timers.filter((x) => x.ms === ms)) { if (t.once) t.ran = (t.ran || 0) + 1; if (!t.once || t.ran === 1) t.f(); } await settle(); }
  };
}
async function publishedWorld() {
  const w = await world();
  await saveAndPublish(w, 'admin', design('gate-look', 'gids', nine('Welcome to Moncton')));
  await saveAndPublish(w, 'admin', design('hall-look', 'fids', nine('Hall')));
  return w;
}
// the server, answering the TV (a line that can be changed by hand), and
// the site's weather (MET Norway through /wxcurrent, as the boards ask it)
const WX = (t, code) => ({ status: 200, body: { current: { temperature_2m: t, weather_code: code }, hourly: {} } });
function server(w, lines) {
  return async (u) => {
    assert.ok(u.startsWith(API + '/api/screens/') || u.startsWith(API + '/api/studio/live/') || u === API + '/api/dry-dock' || u.startsWith('/wxcurrent?location='),
      'a TV asks only for its line, its design, the dock and the weather of the boards (never a paid route): ' + u);
    if (u.startsWith('/wxcurrent?location=')) return (lines.wx && lines.wx(u)) || WX(-3.4, 71);
    if (u.startsWith(API + '/api/screens/')) { const id = u.slice((API + '/api/screens/').length); return { status: 200, body: lines[id] || { claimed: false, id } }; }
    if (u === API + '/api/dry-dock') return { status: 200, body: lines.dock || { docked: [], auto: [] } };
    const r = await w.call('GET', u.slice(API.length));
    return { status: r.status, body: r.json };
  };
}
// the player asks synchronously-looking questions of a server that answers
// asynchronously: the answers are read ahead (prime) and handed over as asked
// a feed time, so many minutes from now ('2026-12-17 14:40Z')
const inMinutes = (m) => new Date(Date.now() + m * 60000).toISOString().replace('T', ' ').slice(0, 16) + 'Z';
const answerFrom = (fn) => { const cache = new Map(); return Object.assign((u) => cache.get(u), { prime: async (us) => { for (const u of us) cache.set(u, await fn(u)); } }); };

test('TVs side by side with one list are in the same language at the same moment, whenever each was turned on; a TV of its own counts for itself', async () => {
  const w = await publishedWorld(), line = (id, part) => Object.assign({ claimed: true, id, name: id, airport: 'YQM', board: 'fids', gate: '', belt: '', choices: {}, design: 'hall-look' }, part && { part });
  const lines = { HALL22: line('HALL22', { at: 1, of: 2 }), HALL33: line('HALL33', { at: 2, of: 2 }), HALL44: line('HALL44') }, answer = answerFrom(server(w, lines)), ids = Object.keys(lines);
  await answer.prime([...ids.map((id) => API + '/api/screens/' + id), API + '/api/studio/live/YQM/hall-look', API + '/api/dry-dock']);
  let now = 1.8e12;
  const tvs = await Promise.all(ids.map((id) => playerTv('?ap=YQM&screen=' + id + '&design=hall-look', answer, { beforePlayer: (win) => { win.FidsStatus = { now: () => now }; } })));
  // (the second one counts seven seconds more, as if it was turned on before)
  for (let i = 0; i < 7; i++) await tvs[1].run(1000);
  const seen = [[], [], []];
  for (let i = 0; i < 40; i++) { now += 1000; for (const tv of tvs) await tv.run(1000); tvs.forEach((tv, n) => seen[n].push(tv.nodes.playerFrame.attrs.lang)); }
  assert.deepEqual(seen[0], seen[1]);
  const turns = (list) => list.filter((lang, i) => i && lang !== list[i - 1]).length;
  assert.deepEqual([turns(seen[0]), turns(seen[2])], [3, 3], 'every twelve seconds');
  // the other one is gone: it goes on by itself
  delete lines.HALL22.part; await answer.prime([API + '/api/screens/HALL22']); await tvs[0].run(30000); assert.equal(tvs[0].win.localStorage.getItem('oc_screen_part'), null);
});

test('a paired TV plays its published design, in its own languages, with the live rows of its gate; cleared, it goes back to its board', async () => {
  const w = await publishedWorld();
  const lines = { GATE44: { claimed: true, id: 'GATE44', name: 'Gate 4', airport: 'YQM', board: 'gids', gate: '4', belt: '', choices: { langs: ['fr', 'en'] }, design: 'gate-look' } };
  const answer = answerFrom(server(w, lines));
  await answer.prime([API + '/api/screens/GATE44', API + '/api/studio/live/YQM/gate-look', API + '/api/dry-dock']);
  // the rows as the router of the boards hands them over
  const row = (number, iata, name, city, code, gate) => ({ number, status: 'Expected', airline: { iata, name },
    departure: { gate, airline: { iata, name }, scheduledTime: { utc: inMinutes(40) } }, arrival: { airport: { name: city, iata: code } } });
  const rows = { departures: [row('AC 8821', 'AC', 'Air Canada', 'Toronto', 'YYZ', '4'), row('WS 3355', 'WS', 'WestJet', 'Calgary', 'YYC', '2')], arrivals: [] };
  const tv = await playerTv('?ap=YQM&screen=GATE44&design=gate-look', answer, { rows });
  assert.deepEqual(tv.went, [], 'it stays and plays');
  const frame = tv.nodes.playerFrame;
  assert.equal(frame.hidden, false);
  assert.equal(frame.attrs.lang, 'fr', 'the first language of its line');
  assert.match(frame.innerHTML, /Welcome to Moncton ·fr/);
  assert.doesNotMatch(frame.innerHTML, /PREVIEW|READ-ONLY FLIGHTS/, 'nothing of the operator on the canvas');
  assert.equal(tv.nodes.playerBadge.hidden, true, 'nor beside it');
  assert.equal(tv.nodes.playerSetup.hidden, true);
  assert.match(frame.innerHTML, /AC ?8821|8821/, 'the flight of its gate');
  assert.doesNotMatch(frame.innerHTML, /3355/, 'not a flight of another gate');
  // its status in the language on screen, never the feed's English
  assert.match(frame.innerHTML, /Attendu/);
  assert.doesNotMatch(frame.innerHTML, /Expected/);
  // the line is cleared: within the next 30-second turn, back to its board, with its own choices kept
  delete lines.GATE44.design;
  await answer.prime([API + '/api/screens/GATE44']);
  await tv.run(30000);
  assert.deepEqual(tv.went, ['/gids.html?ap=YQM&screen=GATE44&gate=4']);
  assert.deepEqual(JSON.parse(tv.win.localStorage.getItem('oc_screen_choices')).choices, { langs: ['fr', 'en'] });
  assert.equal(tv.win.localStorage.getItem('oc_screen_design_off'), null, 'a cleared design is no failure: no note');
  // every request was the TV's own line, its design or the dock
  assert.ok(tv.asked.length >= 3);
});

test('the TV follows its line: another design, forgotten, docked; offline it keeps playing', async () => {
  const w = await publishedWorld();
  const base = { claimed: true, id: 'GATE44', name: 'Gate 4', airport: 'YQM', board: 'gids', gate: '4', belt: '', choices: {}, design: 'gate-look' };
  const lines = { GATE44: { ...base } };
  const answer = answerFrom(server(w, lines));
  const urls = [API + '/api/screens/GATE44', API + '/api/studio/live/YQM/gate-look', API + '/api/dry-dock'];
  await answer.prime(urls);
  let tv = await playerTv('?ap=YQM&screen=GATE44&design=gate-look', answer);
  lines.GATE44.design = 'other-look';
  await answer.prime(urls);
  await tv.run(30000);
  assert.deepEqual(tv.went, ['/studio/player.html?ap=YQM&screen=GATE44&design=other-look&board=gids&gate=4']);
  // forgotten in the list: the pairing page
  lines.GATE44 = { ...base };
  await answer.prime(urls);
  tv = await playerTv('?ap=YQM&screen=GATE44&design=gate-look', answer);
  delete lines.GATE44;
  await answer.prime(urls);
  await tv.run(30000);
  assert.deepEqual(tv.went, ['/screen.html']);
  // offline: no answer at all, it keeps playing what it has
  lines.GATE44 = { ...base };
  await answer.prime(urls);
  let cut = false;
  tv = await playerTv('?ap=YQM&screen=GATE44&design=gate-look', (u) => (cut ? null : answer(u)));
  cut = true;
  await tv.run(30000);
  await tv.run(60000);
  assert.deepEqual(tv.went, []);
  assert.equal(tv.nodes.playerFrame.hidden, false);
  // docked: the tour, as the boards go
  lines.dock = { docked: ['YQM'], auto: [] };
  const dockAnswer = answerFrom(server(w, lines));
  await dockAnswer.prime(urls);
  const docked = await playerTv('?ap=YQM&screen=GATE44&design=gate-look', dockAnswer);
  await docked.run(8000);
  assert.deepEqual(docked.went, ['/rotate?tour=1&screen=GATE44']);
});

test('a TV goes from the player straight to the board for a design made on the real board, and back, without a loop', async () => {
  const w = await publishedWorld();
  const drawn = { claimed: true, id: 'GATE44', name: 'Gate 4', airport: 'YQM', board: 'gids', gate: '4', belt: '', choices: { langs: ['fr', 'en'] }, design: 'gate-look' };
  const { design: none, ...bare } = drawn, onBoard = { ...bare, boardDesign: 'sea-look' };
  const lines = { GATE44: { ...drawn } };
  const answer = answerFrom(server(w, lines));
  const urls = [API + '/api/screens/GATE44', API + '/api/studio/live/YQM/gate-look', API + '/api/dry-dock'];
  await answer.prime(urls);
  const tv = await playerTv('?ap=YQM&screen=GATE44&design=gate-look', answer);
  assert.deepEqual(tv.went, [], 'a design drawn in the Studio plays here');
  lines.GATE44 = { ...onBoard };
  await answer.prime(urls);
  await tv.run(30000);
  const there = '/gids.html?ap=YQM&screen=GATE44&gate=4&design=sea-look';
  assert.deepEqual(tv.went, [there], 'one step, never by way of the player again');
  assert.deepEqual(JSON.parse(tv.win.localStorage.getItem('oc_screen_choices')).choices, { langs: ['fr', 'en'] }, 'with its own choices');
  assert.equal(tv.win.localStorage.getItem('oc_screen_design_off'), null, 'no failure: no note');
  // what the board and the pairing page make of the same line
  const drift = (address, doc) => {
    const u = new URL(address, 'https://x');
    const box = { URLSearchParams, Date, JSON, Number, localStorage: mem(), window: { location: { pathname: u.pathname, search: u.search } } };
    vm.createContext(box);
    vm.runInContext(lift(CORE, '_fidsScreenBoardPage') + lift(CORE, '_fidsScreenDrift') + '\nvar FIDS_SCREEN_DESIGN_OFF_MS = 600000;\nthis.drift = _fidsScreenDrift;', box);
    return box.drift(doc, 'GATE44');
  };
  const pairing = (doc) => {
    const box = { ID: 'GATE44', localStorage: mem(), JSON, Date, Number };
    vm.createContext(box); vm.runInContext(lift(read('fids-current', 'screen.html'), 'boardUrl') + '\nthis.url = boardUrl;', box);
    return box.url(doc);
  };
  assert.equal(drift(there, onBoard), '', 'the board stays: no loop');
  assert.equal(pairing(onBoard), there, 'and the pairing page opens the very same address');
  // and back: the board sends it to the player, which plays and stays
  const back = drift(there, drawn);
  assert.equal(back, '/studio/player.html?ap=YQM&screen=GATE44&design=gate-look&board=gids&gate=4');
  lines.GATE44 = { ...drawn };
  await answer.prime(urls);
  const again = await playerTv(back.slice(back.indexOf('?')), answer);
  assert.deepEqual(again.went, []);
  assert.match(again.nodes.playerFrame.innerHTML, /Welcome to Moncton/);
  // the player opened for a design made on the board (an address kept from
  // before, or the same id): it leaves at once and draws nothing of it
  for (const [board, extra, page] of [['fids', {}, '/fids.html?ap=YQM&screen=GATE44'], ['bids', { belt: '2' }, '/bids.html?ap=YQM&screen=GATE44&belt=2'], ['gids', { gate: '4' }, '/gids.html?ap=YQM&screen=GATE44&gate=4']]) {
    lines.GATE44 = { ...onBoard, gate: '', ...extra, board };
    await answer.prime(urls);
    const first = await playerTv('?ap=YQM&screen=GATE44&design=sea-look&board=' + board, answer);
    assert.deepEqual(first.went, [page + '&design=sea-look'], board);
    assert.ok(!first.nodes.playerFrame || !first.nodes.playerFrame.innerHTML, board + ': nothing is drawn before it leaves');
    assert.equal(drift(page + '&design=sea-look', lines.GATE44), '', board + ': the board stays');
  }
  // a name that is no design id: the usual board, as everywhere else
  lines.GATE44 = { ...onBoard, boardDesign: '../x' };
  await answer.prime(urls);
  assert.deepEqual((await playerTv('?ap=YQM&screen=GATE44&design=gate-look', answer)).went, ['/gids.html?ap=YQM&screen=GATE44&gate=4']);
});

test('a line that names a design made on a board without saying so: the TV ends on its normal board, and never goes back and forth', async () => {
  const live = { status: 200, body: { version: 3, document: { ...design('sea-look', 'gids'), base: 'board', changes: { v: 1, theme: 'mist' }, modules: [], scenes: [] } } };
  const line = { claimed: true, id: 'GATE44', name: 'Gate 4', airport: 'YQM', board: 'gids', gate: '4', belt: '', choices: {}, design: 'sea-look' };
  const answer = (u) => (u === API + '/api/studio/live/YQM/sea-look' ? live : u === API + '/api/screens/GATE44' ? { status: 200, body: line } : null);
  const tv = await playerTv('?ap=YQM&screen=GATE44&design=sea-look&board=gids&gate=4', answer);
  const home = '/gids.html?ap=YQM&screen=GATE44&gate=4';
  assert.deepEqual(tv.went, [home], 'its normal board');
  const note = tv.win.localStorage.getItem('oc_screen_design_off');
  assert.deepEqual([JSON.parse(note).id, JSON.parse(note).design], ['GATE44', 'sea-look'], 'and a note that it cannot play here');
  const kept = mem(); kept.setItem('oc_screen_design_off', note);
  const u = new URL(home, 'https://x'), box = { URLSearchParams, Date, JSON, Number, localStorage: kept, window: { location: { pathname: u.pathname, search: u.search } } };
  vm.createContext(box);
  vm.runInContext(lift(CORE, '_fidsScreenBoardPage') + lift(CORE, '_fidsScreenDrift') + '\nvar FIDS_SCREEN_DESIGN_OFF_MS = 600000;\nthis.drift = _fidsScreenDrift;', box);
  assert.equal(box.drift(line, 'GATE44'), '', 'the board stays');
});

test('a TV whose line cannot be read still goes to its board for a design made on one, and the player draws nothing of it', async () => {
  const live = { status: 200, body: { version: 3, document: { ...design('sea-look', 'gids'), base: 'board', changes: { v: 1, theme: 'mist' }, modules: [], scenes: [] } } };
  const answer = (family) => (u) => (u === API + '/api/studio/live/YQM/sea-look' ? { ...live, body: { ...live.body, document: { ...live.body.document, family } } } : null);   // everything else: no answer
  const open = async (search, family) => {
    const storage = mem(); storage.setItem('oc_screen_choices', '{"id":"GATE44","choices":{"langs":["fr","en"]}}');
    const tv = await playerTv(search, answer(family), { storage });
    assert.ok(!tv.nodes.playerFrame || !tv.nodes.playerFrame.innerHTML, 'nothing is drawn: ' + search);
    assert.equal(storage.getItem('oc_screen_design_off'), null, 'it is no failure');
    assert.match(storage.getItem('oc_screen_choices'), /"fr","en"/, 'the TV keeps its own choices');
    return tv.went;
  };
  assert.deepEqual(await open('?ap=YQM&screen=GATE44&design=sea-look&board=gids&gate=4', 'gids'), ['/gids.html?ap=YQM&screen=GATE44&gate=4&design=sea-look']);
  assert.deepEqual(await open('?ap=YQM&screen=GATE44&design=sea-look&board=bids&belt=2', 'bids'), ['/bids.html?ap=YQM&screen=GATE44&belt=2&design=sea-look']);
  assert.deepEqual(await open('?ap=YQM&screen=GATE44&design=sea-look', 'fids'), ['/fids.html?ap=YQM&screen=GATE44&design=sea-look'], 'an address that names no board');
  // and somebody on a computer, with a player address from before
  assert.deepEqual(await open('?ap=YQM&design=sea-look', 'fids'), ['/fids.html?ap=YQM&design=sea-look']);
});

test('a design missing, broken, for another kind of screen or failing to draw: the TV shows its normal board, and the board does not send it straight back', async () => {
  const w = await publishedWorld();
  const line = (designId, extra) => ({ claimed: true, id: 'GATE44', name: 'Gate 4', airport: 'YQM', board: 'gids', gate: '4', belt: '', choices: {}, design: designId, ...extra });
  const cases = [
    ['missing', line('gone-look'), null],
    ['for another kind of screen', line('hall-look'), null],
    ['broken', line('gate-look'), (u) => (u.includes('/api/studio/live/') ? { status: 200, body: { version: 3, document: { family: 'gids', modules: 'not a list' } } } : null)],
    ['not a document', line('gate-look'), (u) => (u.includes('/api/studio/live/') ? { status: 200, body: { version: 3 } } : null)]
  ];
  for (const [what, l, override] of cases) {
    const lines = { GATE44: l };
    const base = answerFrom(server(w, lines));
    const designId = l.design;
    await base.prime([API + '/api/screens/GATE44', API + '/api/studio/live/YQM/' + designId, API + '/api/dry-dock']);
    const storage = mem();
    const tv = await playerTv('?ap=YQM&screen=GATE44&design=' + designId, (u) => (override && override(u)) || base(u), { storage });
    assert.deepEqual(tv.went, ['/gids.html?ap=YQM&screen=GATE44&gate=4'], what);
    const note = JSON.parse(storage.getItem('oc_screen_design_off'));
    assert.deepEqual([note.id, note.design], ['GATE44', designId], what + ': the note for the board');
    // the board reads the note: it stays, though the line still names the design
    const box = { URLSearchParams, Date, JSON, Number, localStorage: storage, window: { location: { pathname: '/gids.html', search: '?ap=YQM&screen=GATE44&gate=4' } } };
    vm.createContext(box);
    vm.runInContext(lift(CORE, '_fidsScreenBoardPage') + lift(CORE, '_fidsScreenDrift') + '\nvar FIDS_SCREEN_DESIGN_OFF_MS = 600000;\nthis.drift = _fidsScreenDrift;', box);
    assert.equal(box.drift(l, 'GATE44'), '', what + ': no loop between the board and the player');
  }
  // the design draws, then fails to draw
  const lines = { GATE44: line('gate-look') };
  const answer = answerFrom(server(w, lines));
  await answer.prime([API + '/api/screens/GATE44', API + '/api/studio/live/YQM/gate-look', API + '/api/dry-dock']);
  const tv = await playerTv('?ap=YQM&screen=GATE44&design=gate-look', answer, {
    beforePlayer: (win) => { win.OrionStudioRender.canvasHTML = () => { throw new Error('a module that cannot draw'); }; }
  });
  assert.deepEqual(tv.went, ['/gids.html?ap=YQM&screen=GATE44&gate=4']);
  assert.equal(JSON.parse(tv.win.localStorage.getItem('oc_screen_design_off')).design, 'gate-look');
  // a staff look at a design that is not there shows the setup words, and never moves
  const look = await playerTv('?ap=YQM&design=gone-look', answer);
  assert.deepEqual(look.went, []);
  assert.equal(look.nodes.playerSetup.hidden, false);
  // the player covers nothing that changes the screen: the line is changed
  // in the Screens list (the settings page, the Studio), which it follows
  assert.doesNotMatch(read('fids-current', 'studio', 'player.html'), /<(button|input|select|a)\b/i);
});

// ═══ A CHECK-IN TV (v24278) ═══════════════════════════════════════════════
// Its line has the board `checkin`. It plays a check-in design; with none, or
// one that cannot play, it shows the departures of its airport (fids.html).

test('a check-in TV: the server takes the line and its design, with languages and a turned screen only; a baggage office design stays off every TV', async () => {
  const w = await world();
  const admin = await w.token('admin');
  await saveAndPublish(w, 'admin', design('desk-look', 'checkin'));
  await saveAndPublish(w, 'admin', design('hall-look', 'fids'));
  // (no new baggage office can be made; the server still keeps one that was)
  assert.equal(Schema.newDocument({ family: 'baggage' }).family, 'fids');
  await saveAndPublish(w, 'admin', Object.assign(design('ramp-look', 'fids'), { family: 'baggage', modules: [{ id: 'ramp-1', type: 'ramp-milestones', enabled: true, order: 0, props: {}, layout: { x: 2, y: 21, w: 44, h: 60 } }] }));
  const line = { name: 'Check-in hall', airport: 'YQM', board: 'checkin', gate: '' };
  const put = (extra) => w.call('PUT', '/api/screens/CHKN22', { ...line, ...extra }, admin);
  const made = await put({});
  assert.equal(made.status, 200, JSON.stringify(made.json));
  assert.equal(w.screen('CHKN22').board, 'checkin');
  // its normal board is the departures: the TV is told so, its line is not changed
  const read1 = (await w.call('GET', '/api/screens/CHKN22')).json;
  assert.deepEqual([read1.claimed, read1.board, read1.choices], [true, 'checkin', { view: 'dep' }]);
  assert.equal(w.screen('CHKN22').choices, undefined);
  // what the TV can have of its own
  assert.equal((await put({ choices: { langs: ['fr', 'en'], turned: '90' } })).status, 200);
  assert.deepEqual(w.screen('CHKN22').choices, { langs: ['fr', 'en'], turned: '90' });
  assert.deepEqual((await w.call('GET', '/api/screens/CHKN22')).json.choices, { langs: ['fr', 'en'], turned: '90', view: 'dep' });
  for (const [extra, why] of [
    [{ choices: { view: 'arr' } }, /only a departures and arrivals board has a view/],
    [{ choices: { blocks: { map: false } } }, /./], [{ choices: { bg: { mode: 'photo' } } }, /./], [{ choices: { bagSize: 'large' } }, /./],
    [{ gate: '4' }, /only a gate board has a gate/], [{ belt: '2' }, /only a baggage board has a belt/],
    [{ design: 'hall-look' }, /made for another kind of screen/], [{ design: 'ramp-look' }, /made for another kind of screen/]
  ]) {
    const r = await put(extra);
    assert.equal(r.status, 400, JSON.stringify(extra));
    assert.match(r.json.error, why, JSON.stringify(extra));
  }
  assert.equal((await put({ design: 'desk-look' })).status, 200);
  assert.equal((await w.call('GET', '/api/screens/CHKN22')).json.design, 'desk-look');
  // a baggage office design is refused on every kind of TV, and is no kind of TV
  for (const board of ['fids', 'gids', 'bids', 'checkin']) {
    assert.match((await put({ board, design: 'ramp-look' })).json.error, /made for another kind of screen/, board);
  }
  assert.match((await put({ board: 'baggage' })).json.error, /board must be fids, gids, bids, checkin or traffic/);
  // set to another board, it is an ordinary TV again: no design, no view of its own
  assert.equal((await put({ board: 'fids' })).status, 200);
  const hall = (await w.call('GET', '/api/screens/CHKN22')).json;
  assert.deepEqual([hall.board, hall.design, hall.choices], ['fids', undefined, { langs: ['fr', 'en'], turned: '90' }]);
});

// v24278 — a design of another kind made the line another board's: the gate,
// the belt and the choices were gone once it was taken off again
test('a TV that plays a design of another kind is its own board again after it: gate, belt, choices, whichever way the design goes', async () => {
  const asked = new Function('Hours', /\n  const BOARD_WORDS = .*?;\n/.exec(STUDIO)[0] + lift(STUDIO, 'tvLine') + lift(STUDIO, 'normalLine') + '\nreturn function (code, raw) { return normalLine(tvLine(code, raw)); };')(require('../fids-current/js/screen-hours.js'));
  const choices = { langs: ['fr', 'en'], blocks: { aircraft: true, media: true, map: false } };
  const lines = {
    GATE44: { name: 'Gate 4', airport: 'YQM', board: 'gids', gate: '4', choices },
    HALL22: { name: 'Hall', airport: 'YQM', board: 'fids', gate: '', choices: { view: 'dep' } },
    BAGS22: { name: 'Belts', airport: 'YQM', board: 'bids', gate: '', belt: '2', choices: { langs: ['fr', 'en'] } },
    DESK22: { name: 'Desk', airport: 'YQM', board: 'checkin', gate: '' }
  };
  const bare = (line) => { const { claimedAt, updatedAt, updatedBy, ...rest } = line; return rest; };
  const start = async () => {
    const w = await world();
    const token = await w.token('yqm');
    const put = async (id, body) => { const r = await w.call('PUT', '/api/screens/' + id, body, token); assert.equal(r.status, 200, id + ' ' + JSON.stringify(r.json)); return r.json.screen; };
    await saveAndPublish(w, 'yqm', design('desk-look', 'checkin'));
    await saveAndPublish(w, 'yqm', design('gate-look', 'gids'));
    for (const id of Object.keys(lines)) { await put(id, lines[id]); await put(id, { name: lines[id].name, airport: 'YQM', board: 'checkin', gate: '', design: 'desk-look' }); }
    return { w, put, token };
  };
  const one = await start();
  // the line from before stays with it for the staff pages, and is not read out to the TV
  const kept = one.w.screen('GATE44');
  assert.deepEqual([kept.board, kept.gate, kept.before], ['checkin', '', { board: 'gids', gate: '4', choices }]);
  assert.equal('before' in (await one.w.call('GET', '/api/screens/GATE44')).json, false);
  assert.equal('before' in one.w.screen('DESK22'), false, 'a check-in TV was one already');
  // 1: the Studio takes the design off (its own request, as it makes it)
  for (const id of Object.keys(lines)) { await one.put(id, asked(id, one.w.screen(id))); assert.deepEqual(bare(one.w.screen(id)), lines[id], id); }
  // 2: the design is deleted
  const two = await start();
  // a line saved again with its design (another name) does not lose it
  await two.put('GATE44', { name: 'Gate 4', airport: 'YQM', board: 'checkin', gate: '' });
  assert.equal((await two.w.call('DELETE', at('desk-look'), undefined, two.token)).status, 200);
  for (const id of Object.keys(lines)) assert.deepEqual(bare(two.w.screen(id)), lines[id], id + ' after the delete');
  // 3: a design of its own kind next: the choices of the gate are there, and nothing is left of the line from before
  const three = await start();
  await three.put('GATE44', { name: 'Gate 4', airport: 'YQM', board: 'gids', gate: '4', design: 'gate-look' });
  assert.deepEqual(bare(three.w.screen('GATE44')), { ...lines.GATE44, design: 'gate-look' });
  // a page cannot send one, and a TV moved to another airport leaves it behind
  await three.put('HALL22', { name: 'Hall', airport: 'YQM', board: 'fids', gate: '', before: { board: 'gids', gate: '9' } });
  assert.equal('before' in three.w.screen('HALL22'), false);
  const admin = await three.w.token('admin');
  assert.equal((await three.w.call('PUT', '/api/screens/BAGS22', { name: 'Belts', airport: 'YHZ', board: 'checkin', gate: '' }, admin)).status, 200);
  assert.equal('before' in three.w.screen('BAGS22'), false);
});

test('a TV that gets its earlier board back keeps nothing of the design: no design, no designBase, no line from before', async () => {
  const onBoard = (id, family) => ({ ...design(id, family), base: 'board', changes: { v: 1, langs: ['fr', 'en'] }, modules: [], scenes: [] });
  const choices = { langs: ['fr', 'en'], blocks: { aircraft: true, media: true, map: false } };
  const start = async () => {
    const w = await world(), token = await w.token('yqm');
    await saveAndPublish(w, 'yqm', onBoard('hall-sea', 'fids')); await saveAndPublish(w, 'yqm', onBoard('gate-sea', 'gids'));
    const put = async (id, body) => { const r = await w.call('PUT', '/api/screens/' + id, body, token); assert.equal(r.status, 200, JSON.stringify(r.json)); };
    // a gate TV that plays a flight list, and one that plays a design of its own kind
    await put('GATE44', { name: 'Gate 4', airport: 'YQM', board: 'gids', gate: '4', choices });
    await put('GATE44', { name: 'Gate 4', airport: 'YQM', board: 'fids', gate: '', design: 'hall-sea' });
    await put('GATE33', { name: 'Gate 3', airport: 'YQM', board: 'gids', gate: '3', design: 'gate-sea' });
    const has = w.screen('GATE44'); assert.deepEqual([has.board, has.boardDesign, has.before], ['fids', 'hall-sea', { board: 'gids', gate: '4', choices }]);
    assert.equal(w.screen('GATE33').boardDesign, 'gate-sea');
    return { w, put, token };
  };
  const clean = async (w, id, line, how) => {
    const { claimedAt, updatedAt, updatedBy, ...rest } = w.screen(id); assert.deepEqual(rest, line, how);
    const read = (await w.call('GET', '/api/screens/' + id)).json;
    for (const key of ['design', 'designBase', 'boardDesign', 'before']) { assert.equal(key in w.screen(id), false, how + ': ' + key + ' is kept'); assert.equal(read[key], undefined, how + ': ' + key + ' is read out'); }
  };
  const gate4 = { name: 'Gate 4', airport: 'YQM', board: 'gids', gate: '4', choices }, gate3 = { name: 'Gate 3', airport: 'YQM', board: 'gids', gate: '3' };
  // the designs are deleted (screenWithoutDesign)
  const one = await start();
  for (const id of ['hall-sea', 'gate-sea']) assert.equal((await one.w.call('DELETE', at(id), undefined, one.token)).status, 200);
  await clean(one.w, 'GATE44', gate4, 'deleted'); await clean(one.w, 'GATE33', gate3, 'deleted, its own kind');
  // the normal board is put back by a page
  const two = await start();
  await two.put('GATE44', { name: 'Gate 4', airport: 'YQM', board: 'gids', gate: '4', design: null }); await two.put('GATE33', { name: 'Gate 3', airport: 'YQM', board: 'gids', gate: '3', design: '' });
  await clean(two.w, 'GATE44', gate4, 'put back'); await clean(two.w, 'GATE33', gate3, 'put back, its own kind');
});

test('the counters of a check-in design: 1 to 99, twelve at most, and the closed ones', async () => {
  const w = await world();
  const admin = await w.token('admin');
  const props = async (p) => {
    const doc = design('desk-look', 'checkin');
    doc.modules.find((m) => m.type === 'counter-status').props = p;
    const r = await w.call('PUT', at('desk-look'), { document: doc }, admin);
    return r.status === 200 ? r.json.document.modules.find((m) => m.type === 'counter-status').props : r.json.error;
  };
  assert.deepEqual(await props({ counterFrom: 5, counterTo: 8, closedCounters: [8, 6, 6] }), { counterFrom: 5, counterTo: 8, closedCounters: [6, 8] });
  assert.deepEqual(await props({ counterFrom: 1, counterTo: 40 }), { counterFrom: 1, counterTo: 12 }, 'twelve at most');
  assert.deepEqual(await props({ counterFrom: 9, counterTo: 3 }), { counterFrom: 3, counterTo: 9 }, 'either way round');
  assert.deepEqual(await props({ counterFrom: 0, counterTo: 500 }), { counterFrom: 1, counterTo: 12 });
  assert.deepEqual(await props({ counterFrom: '', counterTo: null, closedCounters: [] }), { closedCounters: [] });
  assert.deepEqual(await props({ counters: 6 }), { counters: 6 }, 'a design made before keeps its count');
  assert.match(await props({ counterFrom: 'x' }), /must be a number from 1 to 99/);
  assert.match(await props({ closedCounters: 3 }), /must be a list of counter numbers/);
  for (const bad of [[0], [100], [2.5], ['x'], [null], [{}]]) assert.match(await props({ closedCounters: bad }), /can only hold counter numbers from 1 to 99/, JSON.stringify(bad));
  // the renderer reads them the same way
  for (const [p, want] of [[{ counterFrom: 5, counterTo: 8 }, [5, 8]], [{ counterFrom: 1, counterTo: 40 }, [1, 12]], [{ counterFrom: 9, counterTo: 3 }, [3, 9]], [{ counterFrom: 7 }, [7, 7]], [{ counters: 6 }, [1, 6]], [{}, [1, 4]]]) {
    const r = Render.counterRange(p);
    assert.deepEqual([r.from, r.to], want, JSON.stringify(p));
  }
});

// v24287 — a check-in screen shaped by staff: the pieces of its header and of
// its next flights, its flights as boxes, and for the whole screen its
// corners, layout, letters and own colours. The server keeps what the Studio
// may send, refuses anything else with a reason, and holds the same lists.
test('a check-in design keeps its pieces, its boxes, its corners, layout, letters and own colours; anything else is refused, in the words the Studio has', async () => {
  const w = await world();
  const admin = await w.token('admin');
  const send = async (change, family) => {
    const doc = design('desk-shape', family || 'checkin');
    change(doc);
    const r = await w.call('PUT', at('desk-shape'), { document: doc }, admin);
    return r.status === 200 ? r.json.document : r.json.error;
  };
  const part = (doc, type) => doc.modules.find((m) => m.type === type).props;
  // the pieces, on and off
  const kept = await send((doc) => {
    Object.assign(part(doc, 'airline-brand'), { airline: 'AC', showClock: false, showDate: true, showCounters: false, showTitle: false });
    Object.assign(part(doc, 'flight-assignment'), { view: 'boxes', columns: { time: false, destination: true, gate: false, status: false, heads: false } });
  });
  assert.deepEqual(plain(part(kept, 'airline-brand')), { airline: 'AC', showClock: false, showDate: true, showCounters: false, showTitle: false });
  assert.deepEqual(plain(part(kept, 'flight-assignment')), { view: 'boxes', columns: { time: false, destination: true, gate: false, status: false, heads: false } });
  assert.equal(part(await send((doc) => { part(doc, 'flight-assignment').view = 'rows'; }), 'flight-assignment').view, 'rows');
  assert.match(await send((doc) => { part(doc, 'flight-assignment').view = 'grid'; }), /view cannot be grid/);
  for (const key of ['showClock', 'showCounters', 'showTitle']) assert.match(await send((doc) => { part(doc, 'airline-brand')[key] = 'no'; }), new RegExp(key + ' must be true or false'), key);
  // the whole screen: kept on its canvas, each only when set
  const shaped = await send((doc) => Object.assign(doc.canvas, { corners: 'square', arrange: 'side', font: 'cabinet-bold', paint: { band: '#1A2B3C', rows: '#0b2545', words: '#FFFFFF' } }));
  assert.deepEqual(plain(shaped.canvas), { width: 1920, height: 1080, safeArea: true, corners: 'square', arrange: 'side', font: 'cabinet-bold', paint: { band: '#1a2b3c', rows: '#0b2545', words: '#ffffff' } });
  assert.deepEqual(plain((await send(() => {})).canvas), { width: 1920, height: 1080, safeArea: true }, 'a design that chose none has none');
  assert.deepEqual(plain((await send((doc) => Object.assign(doc.canvas, { corners: '', font: null, paint: null }))).canvas), { width: 1920, height: 1080, safeArea: true });
  // on another kind of screen they are not kept
  assert.deepEqual(plain((await send((doc) => Object.assign(doc.canvas, { corners: 'square', arrange: 'side' }), 'fids')).canvas), { width: 1920, height: 1080, safeArea: true });
  // one wrong value refuses the design, with the reason the Studio gives
  const wrong = [{ corners: 'oval' }, { arrange: 'diagonal' }, { arrange: 7 }, { font: 'comic-sans' }, { font: 12 }, { paint: 'red' }, { paint: [] }, { paint: { band: '#fff', rows: '#000000', words: '#ffffff' } },
    { paint: { band: '#ffffff', rows: 'blue', words: '#ffffff' } }, { paint: { band: '#ffffff', rows: '#000000' } }, { paint: { band: '#ffffff', rows: '#000000', words: '#12345' } }];
  for (const canvas of wrong) {
    const said = Schema.checkinLookProblem(canvas);
    assert.ok(said, 'the Studio refuses ' + JSON.stringify(canvas));
    assert.equal(await send((doc) => Object.assign(doc.canvas, canvas)), said, JSON.stringify(canvas));
  }
  for (const canvas of [{ corners: 'round' }, { arrange: 'flights-top' }, { arrange: 'counters-top' }, { font: 'bricolage' }, { paint: { band: '#000000', rows: '#FFFFFF', words: '#123abc' } }]) {
    assert.equal(Schema.checkinLookProblem(canvas), '', JSON.stringify(canvas));
    assert.equal(typeof await send((doc) => Object.assign(doc.canvas, canvas)), 'object', 'kept: ' + JSON.stringify(canvas));
  }
  // the same lists as the Studio
  const look = workerConst('STUDIO_CHECKIN_LOOK');
  for (const key of ['corners', 'arrange', 'paint']) assert.deepEqual(look[key], [...Schema.CHECKIN_LOOK[key]], key);
  const fonts = new Function('return ' + /const BULK_FONT_KEYS = new Set\((\[[\s\S]*?\])\);/.exec(WORKER)[1])();
  assert.deepEqual(fonts.slice().sort(), [...Schema.CHECKIN_LOOK.font].sort(), 'the letters are the typefaces of the boards');
  assert.deepEqual(Object.keys(Render.checkinTables.fonts).sort(), [...Schema.CHECKIN_LOOK.font].sort(), 'and the renderer draws each');
  const rules = workerConst('STUDIO_PROP_RULES');
  for (const key of Schema.CHECKIN_COLUMNS) assert.ok(rules.columns.columns.includes(key), 'the server keeps the piece ' + key);
  assert.deepEqual(rules.view.one.filter(Boolean), [...Schema.CHECKIN_VIEWS]);
  for (const key of Schema.CHECKIN_HEAD_PIECES) assert.deepEqual(rules[key], { yes: true }, key);
});

test('a check-in TV with no design: every page that reads its line picks the departures board, so it never goes back and forth', () => {
  const line = { claimed: true, airport: 'YQM', board: 'checkin', gate: '', belt: '' };
  const box = { URLSearchParams, Date, JSON, Number, localStorage: mem(), window: { location: { pathname: '/fids.html', search: '?ap=YQM&screen=CHKN22' } } };
  vm.createContext(box);
  vm.runInContext(lift(CORE, '_fidsScreenBoardPage') + lift(CORE, '_fidsScreenDrift') + '\nvar FIDS_SCREEN_DESIGN_OFF_MS = 600000;\nthis.drift = _fidsScreenDrift; this.page = _fidsScreenBoardPage;', box);
  const pair = { ID: 'CHKN22', localStorage: mem(), JSON, Date, Number };
  vm.createContext(pair);
  vm.runInContext(lift(SCREEN_PAGE, 'boardUrl') + '\nthis.url = boardUrl;', pair);
  const home = { tvScreen: 'CHKN22' };
  vm.createContext(home);
  vm.runInContext(lift(PLAYER, 'boardAddress') + '\nthis.url = boardAddress;', home);
  for (const board of ['fids', 'gids', 'bids', 'checkin']) {
    const want = { fids: 'fids.html', gids: 'gids.html', bids: 'bids.html', checkin: 'fids.html' }[board];
    const l = { ...line, board };
    assert.equal(box.page(board), want, board);
    assert.equal(pair.url(l), '/' + want + '?ap=YQM&screen=CHKN22', board + ': the pairing page');
    assert.equal(home.url(l), '/' + want + '?ap=YQM&screen=CHKN22', board + ': the player');
  }
  assert.equal(box.drift(line, 'CHKN22'), '', 'on the departures board: it stays');
  assert.equal(box.drift({ ...line, design: 'desk-look' }, 'CHKN22'), '/studio/player.html?ap=YQM&screen=CHKN22&design=desk-look&board=checkin');
  // a page that does not know the board sends the TV to a gate board (an older
  // page still open, and the tour, rotate.html): it comes over once, then stays
  box.window.location.pathname = '/gids.html';
  assert.equal(box.drift(line, 'CHKN22'), '/fids.html?ap=YQM&screen=CHKN22');
});

test('a check-in TV plays its design with the next departures of its airline, live rows only; a design that cannot play leaves it on the departures board', async () => {
  const w = await world();
  const doc = design('desk-look', 'checkin', nine('Check-in hall'));
  doc.modules.find((m) => m.type === 'airline-brand').props.airline = 'AC';
  Object.assign(doc.modules.find((m) => m.type === 'counter-status').props, { counterFrom: 5, counterTo: 8, closedCounters: [7] });
  await saveAndPublish(w, 'admin', doc);
  const lines = { CHKN22: { claimed: true, id: 'CHKN22', name: 'Check-in', airport: 'YQM', board: 'checkin', gate: '', belt: '', choices: { langs: ['fr'], view: 'dep' }, design: 'desk-look' } };
  const answer = answerFrom(server(w, lines));
  const urls = [API + '/api/screens/CHKN22', API + '/api/studio/live/YQM/desk-look', API + '/api/dry-dock'];
  await answer.prime(urls);
  const row = (number, iata, city, code, minutes, gate, status) => ({ number, status: status || 'Expected', airline: { iata },
    departure: { gate, airline: { iata }, scheduledTime: { utc: inMinutes(minutes) } }, arrival: { airport: { name: city, iata: code } } });
  const rows = { departures: [row('WS 3355', 'WS', 'Calgary', 'YYC', 20, '2'), row('AC 8821', 'AC', 'Toronto', 'YYZ', 40, '4'), row('AC 8800', 'AC', 'Ottawa', 'YOW', 5, '3', 'Departed'), row('AC 8655', 'AC', 'Halifax', 'YHZ', 300, '')], arrivals: [] };
  const address = '?ap=YQM&screen=CHKN22&design=desk-look&board=checkin';
  const tv = await playerTv(address, answer, { rows });
  assert.deepEqual(tv.went, [], 'it stays and plays');
  const html = tv.nodes.playerFrame.innerHTML;
  assert.match(html, />AIR CANADA</, 'the name of the airline, as the boards write it');
  assert.ok(html.indexOf('8821') !== -1 && html.indexOf('8821') < html.indexOf('8655'), 'its next flights, in order');
  // (the number of a flight, before the end of its cell: the size of a letter can hold the same digits)
  assert.doesNotMatch(html, /(3355|8800)</, 'no flight of another airline, none that has left');
  const desks = Object.fromEntries([...html.slice(html.indexOf('data-module-type="counter-status"')).matchAll(/<b>(\d+)<\/b><small[^>]*>([\s\S]*?)<\/small>/g)]
    .map((m) => [m[1], m[2].split('<').map((piece, i) => (i ? piece.slice(piece.indexOf('>') + 1) : piece)).join('')]));
  assert.deepEqual([desks[5], desks[7]], ['Ouvert', 'Fermé']);
  assert.doesNotMatch(html, /minutes|AC 1983/, 'no waiting time, no sample flight');
  // before the rows are in, nothing is said of the flights
  let shown = null;
  await playerTv(address, answer, { rows, beforePlayer: (win) => { const draw = win.OrionStudioRender.canvasHTML; win.OrionStudioRender.canvasHTML = (d, c) => { const out = draw(d, c); if (shown === null) shown = { out, pending: c.rowsPending }; return out; }; } });
  assert.equal(shown.pending, true, 'the first draw is before the rows');
  assert.doesNotMatch(shown.out, /Aucun départ/);
  // no departures left: a line says so, in the language of the TV
  const quiet = await playerTv(address, answer, { rows: { departures: rows.departures.slice(0, 1), arrivals: [] } });
  assert.match(quiet.nodes.playerFrame.innerHTML, /Aucun départ pour le moment/);
  assert.doesNotMatch(quiet.nodes.playerFrame.innerHTML, /3355</);
  // cleared: the departures board, and it stays there
  delete lines.CHKN22.design;
  await answer.prime(urls);
  await tv.run(30000);
  assert.deepEqual(tv.went, ['/fids.html?ap=YQM&screen=CHKN22']);
  // a design for another kind of screen, or gone: the same board, with the note
  for (const id of ['gone-look', 'hall-look']) {
    if (id === 'hall-look') await saveAndPublish(w, 'admin', design('hall-look', 'fids'));
    lines.CHKN22.design = id;
    const again = answerFrom(server(w, lines));
    await again.prime([urls[0], API + '/api/studio/live/YQM/' + id, urls[2]]);
    const storage = mem();
    const off = await playerTv('?ap=YQM&screen=CHKN22&design=' + id + '&board=checkin', again, { storage });
    assert.deepEqual(off.went, ['/fids.html?ap=YQM&screen=CHKN22'], id);
    const box = { URLSearchParams, Date, JSON, Number, localStorage: storage, window: { location: { pathname: '/fids.html', search: '?ap=YQM&screen=CHKN22' } } };
    vm.createContext(box);
    vm.runInContext(lift(CORE, '_fidsScreenBoardPage') + lift(CORE, '_fidsScreenDrift') + '\nvar FIDS_SCREEN_DESIGN_OFF_MS = 600000;\nthis.drift = _fidsScreenDrift;', box);
    assert.equal(box.drift(lines.CHKN22, 'CHKN22'), '', id + ': no loop');
  }
  // moved to another design: the player carries the kind of TV along
  lines.CHKN22.design = 'other-look';
  const moved = answerFrom(server(w, lines));
  await moved.prime(urls);
  const other = await playerTv(address, moved, { rows });
  assert.deepEqual(other.went, ['/studio/player.html?ap=YQM&screen=CHKN22&design=other-look&board=checkin']);
});

// v24277 — a check-in TV speaks two languages at a time, as the boards do, and
// fills the screen it is on.
test('a check-in TV shows two languages at a time: those of its line, else of its design, else of the airport; every other kind turns through one at a time', async () => {
  const w = await world();
  await saveAndPublish(w, 'admin', design('desk-look', 'checkin'));
  const narrowed = design('desk-three', 'checkin');
  narrowed.languages.enabled = ['en', 'fr', 'es'];
  await saveAndPublish(w, 'admin', narrowed);
  await saveAndPublish(w, 'admin', design('hall-look', 'fids', nine('Hall')));
  const seen = async (designId, board, choices, record, opts) => {
    const lines = { CHKN22: { claimed: true, id: 'CHKN22', name: 'x', airport: 'YQM', board, gate: '', belt: '', choices: choices || {}, design: designId } };
    const base = answerFrom(server(w, lines));
    await base.prime([API + '/api/screens/CHKN22', API + '/api/studio/live/YQM/' + designId, API + '/api/dry-dock']);
    const asked = [], drawn = [];
    const tv = await playerTv('?ap=YQM&screen=CHKN22&design=' + designId + '&board=' + board, (u) => {
      if (u.startsWith(API + '/api/airport-config/')) { asked.push(u); return record ? { status: 200, body: record } : null; }
      return base(u);
    }, { beforePlayer: (win) => {
      Object.assign(win, (opts || {}).win || {});
      const draw = win.OrionStudioRender.canvasHTML;
      win.OrionStudioRender.canvasHTML = (d, c) => { drawn.push({ langs: [...c.languages], lang: c.language, canvas: [c.canvas.width, c.canvas.height], own: [d.canvas.width, d.canvas.height] }); return draw(d, c); };
    } });
    const turn = async () => { for (let i = 0; i < 12; i++) await tv.run(1000); return drawn[drawn.length - 1]; };
    return { tv, asked, drawn, last: () => drawn[drawn.length - 1], turn };
  };
  // all nine in the design, nothing of its own: the pair of the airport, and no turns
  let tv = await seen('desk-look', 'checkin');
  assert.deepEqual([tv.last().langs, tv.last().lang], [['en', 'fr'], 'en']);
  assert.match(tv.tv.nodes.playerFrame.innerHTML, /Check-in<[\s\S]*Enregistrement</);
  const drawnOnce = tv.last();
  assert.deepEqual((await tv.turn()).langs, drawnOnce.langs);
  assert.deepEqual(tv.asked, [API + '/api/airport-config/YQM'], 'the record of the airport is asked for once, from the same server as the design');
  // the record of the airport names others
  tv = await seen('desk-look', 'checkin', {}, { langs: ['de', 'it'] });
  await tv.turn();
  await tv.tv.run(20000);
  assert.deepEqual(tv.last().langs, ['de', 'it']);
  // the line of the TV decides; more than two take turns in pairs
  tv = await seen('desk-look', 'checkin', { langs: ['fr'] }, { langs: ['de', 'it'] });
  assert.deepEqual(tv.last().langs, ['fr']);
  tv = await seen('desk-three', 'checkin');
  assert.deepEqual(tv.last().langs, ['en', 'fr']);
  assert.deepEqual((await tv.turn()).langs, ['es']);
  // a flight list: one at a time, as before, and the record is not asked for
  tv = await seen('hall-look', 'fids', { langs: ['en', 'fr'] });
  assert.deepEqual([tv.last().langs, tv.last().lang], [['en'], 'en']);
  assert.deepEqual([(await tv.turn()).lang, tv.asked], ['fr', []]);
  // nothing of its own and nothing of the TV: the languages of the airport
  // take turns, not all nine the boards know
  tv = await seen('hall-look', 'fids');
  assert.deepEqual([tv.last().lang, (await tv.turn()).lang, (await tv.turn()).lang], ['en', 'fr', 'en']);
  // the canvas of check-in takes the shape of the screen; the design is not changed
  for (const [win, canvas] of [[{ innerWidth: 1680, innerHeight: 1050 }, [1920, 1200]], [{ innerWidth: 1080, innerHeight: 1920 }, [1080, 1920]], [{ innerWidth: 3840, innerHeight: 2160 }, [1920, 1080]]]) {
    const check = (await seen('desk-look', 'checkin', {}, null, { win })).last();
    assert.deepEqual([check.canvas, check.own], [canvas, [1920, 1080]]);
    assert.deepEqual((await seen('hall-look', 'fids', {}, null, { win })).last().canvas, [1920, 1080], 'a flight list keeps its own');
  }
});

// v24278 — a TV hung on its side, as its line says, or as its address does
test('a check-in TV whose line says it is turned: drawn upright and painted on its side, right or left, as the boards do; a window that is upright already is left alone', async () => {
  // the two directions of the boards: fids.html reads them, the styles paint them
  const css = read('fids-current', 'css', 'display-overrides.css');
  assert.match(css, /html\.fids-rot90 body\s*\{ transform: rotate\(90deg\) translateY\(-100%\) !important; \}/);
  assert.match(css, /html\.fids-rot270 body\s*\{ transform: rotate\(-90deg\) translateX\(-100%\) !important; \}/);
  const w = await world();
  await saveAndPublish(w, 'admin', design('desk-look', 'checkin'));
  await saveAndPublish(w, 'admin', design('hall-look', 'fids', nine('Hall')));
  const play = async (o) => {
    const id = o.design || 'desk-look', board = o.board || 'checkin';
    const lines = { CHKN22: { claimed: true, id: 'CHKN22', name: 'x', airport: 'YQM', board, gate: '', belt: '', choices: o.turned ? { turned: o.turned } : {}, design: id } };
    const answer = answerFrom(server(w, lines));
    const urls = [API + '/api/screens/CHKN22', API + '/api/studio/live/YQM/' + id, API + '/api/dry-dock'];
    await answer.prime(urls);
    const drawn = [], fitted = [];
    const tv = await playerTv('?ap=YQM&screen=CHKN22&design=' + id + '&board=' + board + (o.address || ''), (u) => (o.offline && u === urls[0] ? null : answer(u)), { storage: o.storage, beforePlayer: (win) => {
      win.innerWidth = o.w || 1920; win.innerHeight = o.h || 1080;
      const draw = win.OrionStudioRender.canvasHTML;
      win.OrionStudioRender.canvasHTML = (d, c) => { drawn.push([c.canvas.width, c.canvas.height]); return draw(d, c); };
      // what does not fit is measured with the picture upright, never on its side
      win.OrionStudioRender.fitText = (frame) => { fitted.push(frame.style.transform || 'none'); };
    } });
    const style = () => { const s = tv.nodes.playerFrame.style; return { canvas: drawn[drawn.length - 1], width: s.width, position: s.position, left: s.left, top: s.top, transform: s.transform, ratio: s.aspectRatio }; };
    return { tv, lines, answer, urls, style, drawn, fitted };
  };
  const side = (deg) => ({ canvas: [1080, 1920], width: 'min(100vh, calc(100vw * 0.5625))', position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%, -50%) rotate(' + deg + 'deg)', ratio: '1080 / 1920' });
  const flat = { canvas: [1920, 1080], width: 'min(100vw, calc(100vh * 1.7778))', position: '', left: '', top: '', transform: '', ratio: '1920 / 1080' };
  for (const [size, turned, want] of [
    [{ w: 1920, h: 1080 }, '90', side(90)], [{ w: 1920, h: 1080 }, '270', side(-90)], [{ w: 3840, h: 2160 }, '90', side(90)], [{ w: 3840, h: 2160 }, '270', side(-90)],
    [{ w: 1920, h: 1080 }, '', flat], [{ w: 1920, h: 1080 }, 'up', flat]
  ]) {
    const got = await play({ ...size, turned });
    assert.deepEqual(got.tv.went, []);
    assert.deepEqual(got.style(), want, JSON.stringify([size, turned]));
    assert.ok(got.fitted.length && got.fitted.every((at) => at === 'none'), 'measured upright');
  }
  // 16:10: the same shape, the other way up
  assert.deepEqual((await play({ w: 1680, h: 1050, turned: '90' })).style().canvas, [1080, 1728]);
  // the TV turns its own picture: its window is upright, and it is not turned twice
  for (const turned of ['90', '270', 'up', '']) {
    const got = (await play({ w: 1080, h: 1920, turned })).style();
    assert.deepEqual([got.canvas, got.transform, got.position], [[1080, 1920], '', ''], turned);
  }
  // the address decides before the line, as on the boards
  assert.deepEqual((await play({ address: '&rot=270', turned: '90' })).style(), side(-90));
  assert.deepEqual((await play({ address: '&rot=90' })).style(), side(90));
  for (const address of ['&rot=0', '&orient=portrait', '&rot=45']) assert.deepEqual((await play({ address, turned: '90' })).style(), flat, address);
  // turned in the Screens list while it plays, then put back
  const live = await play({});
  assert.deepEqual(live.style(), flat);
  live.lines.CHKN22.choices = { turned: '270' };
  await live.answer.prime(live.urls);
  await live.tv.run(30000); await live.tv.run(20000);
  assert.deepEqual(live.style(), side(-90));
  live.lines.CHKN22.choices = {};
  await live.answer.prime(live.urls);
  await live.tv.run(30000); await live.tv.run(20000);
  assert.deepEqual(live.style(), flat);
  assert.deepEqual(live.tv.went, []);
  // no line can be read: the choices this TV kept of its own stand, never another's
  const kept = (id) => { const storage = mem(); storage.setItem('oc_screen_choices', JSON.stringify({ id, choices: { turned: '90' }, at: Date.now() })); return storage; };
  assert.deepEqual((await play({ offline: true, storage: kept('CHKN22') })).style(), side(90));
  assert.deepEqual((await play({ offline: true, storage: kept('OTHER2') })).style(), flat);
  assert.deepEqual((await play({ storage: kept('CHKN22') })).style(), flat, 'its line, once read, is what stands');
  // the other kinds of design are played as before
  assert.deepEqual((await play({ design: 'hall-look', board: 'fids', turned: '90' })).style(), flat);
});

test('a check-in TV on 31 December: the countdown runs each second, the year turns at midnight, and no timer runs on other days', async () => {
  const w = await world();
  await saveAndPublish(w, 'admin', design('desk-look', 'checkin'));
  const lines = { CHKN22: { claimed: true, id: 'CHKN22', name: 'x', airport: 'YQM', board: 'checkin', gate: '', belt: '', choices: {}, design: 'desk-look' } };
  const answer = answerFrom(server(w, lines));
  await answer.prime([API + '/api/screens/CHKN22', API + '/api/studio/live/YQM/desk-look', API + '/api/dry-dock']);
  const play = async (iso) => {
    const clock = { ms: Date.parse(iso) };
    const ticks = [], waits = [];
    const tv = await playerTv('?ap=YQM&screen=CHKN22&design=desk-look&board=checkin', answer, { beforePlayer: (win) => {
      vm.runInContext('this.setClock = function (c) { var R = Date; Date = class extends R { constructor(...a) { if (a.length) super(...a); else super(c.ms); } static now() { return c.ms; } }; };', win);
      win.setClock(clock);
      const tick = win.OrionStudioRender.newYearTick;
      win.OrionStudioRender.newYearTick = (root, c) => { ticks.push(c.nowMs); return tick({ querySelector: (sel) => {
        const html = tv0().innerHTML;
        return sel === '.ck-ny' && /data-ck-ny="/.test(html) ? { getAttribute: () => /data-ck-ny="([^"]*)"/.exec(html)[1], querySelector: () => null } : null;
      } }, c); };
      const wait = win.setTimeout;
      win.setTimeout = (f, ms) => { if (ms <= 1020 && /newYearTick/.test(String(f))) { waits.push({ f, ms }); return 1; } return wait(f, ms); };
      const tv0 = () => win.document.querySelector('#playerFrame');
    } });
    const pass = async (iso2) => { clock.ms = Date.parse(iso2); const next = waits.pop(); assert.ok(next, 'the next second is waited for'); next.f(); await settle(); };
    const state = () => (/data-ck-ny="([^"]*)"/.exec(tv.nodes.playerFrame.innerHTML) || [])[1] || '';
    return { tv, clock, ticks, waits, pass, state };
  };
  const eve = await play('2027-01-01T03:59:58.400Z');
  assert.equal(eve.state(), 'eve:2026');
  assert.equal(eve.waits.length, 1, 'one timer, however often the screen is drawn');
  assert.equal(eve.waits[0].ms, 620, 'as the next second begins');
  await eve.pass('2027-01-01T03:59:59.020Z');
  assert.equal(eve.state(), 'eve:2026');
  await eve.pass('2027-01-01T04:00:00.020Z');
  assert.equal(eve.state(), 'first:2027', 'midnight at Moncton, drawn at once');
  await eve.pass('2027-01-01T04:01:00.020Z');
  assert.equal(eve.state(), 'new:2027');
  assert.equal(eve.waits.length, 1);
  await eve.pass('2027-01-02T04:00:00.020Z');
  assert.equal(eve.state(), '', 'the day is over');
  assert.equal(eve.waits.length, 0, 'and so is the timer');
  for (const iso of ['2026-12-20T17:20:05Z', '2026-12-30T17:20:05Z', '2027-01-02T17:20:05Z']) assert.equal((await play(iso)).waits.length, 0, iso);
});

// ═══ THE SETTINGS PAGE ════════════════════════════════════════════════════
// The page itself in a small stand-in for a browser (as in
// screen-own-choices.test.js), against the real server over a store in memory.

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

async function settings(who, more) {
  const password = crypto.randomBytes(9).toString('hex');
  const { default: worker } = await import(WORKER_PATH);
  const module = { exports: {} };
  new Function('window', 'module', PAGE)({}, module);
  const PAGE_API = module.exports.addresses.API;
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
  kv.m.set('screens', JSON.stringify({ v: 1, screens: {
    GATE44: { name: 'Gate 4', airport: 'YQM', board: 'gids', gate: '4', choices: { langs: ['fr', 'en'] } },
    HALL22: { name: 'Hall', airport: 'YQM', board: 'fids', gate: '' },
    PLAY22: { name: 'Gate 9', airport: 'YQM', board: 'gids', gate: '9', design: 'gate-look' }
  } }));
  // the designs of YQM: two published, one for each kind; one not published
  const published = (version) => ({ version, publishedAt: 1 });
  kv.m.set('studio:index:YQM', JSON.stringify({ v: 1, docs: {
    'gate-look': { id: 'gate-look', name: 'Winter gate', family: 'gids', updatedAt: 1, published: published(2) },
    'hall-look': { id: 'hall-look', name: 'Hall look', family: 'fids', updatedAt: 1, published: published(1) },
    'draft-look': { id: 'draft-look', name: 'Draft gate', family: 'gids', updatedAt: 1, published: null }
  } }));
  if (more) more(kv);
  const env = { FIDS_USERS: kv, FIDS_LIVE_FLIGHTS: fakeKv(), CITY_BG_CACHE: fakeKv(), JWT_SECRET: crypto.randomBytes(24).toString('hex') };
  const sent = [];
  const fetch = async (url, o = {}) => {
    assert.ok(url.startsWith(PAGE_API + '/'), 'a request to another address: ' + url);
    const p = url.slice(PAGE_API.length), method = o.method || 'GET';
    sent.push({ method, path: p, body: typeof o.body === 'string' ? JSON.parse(o.body) : o.body });
    return worker.fetch(new Request(url, { method, headers: o.headers, body: method === 'GET' ? undefined : o.body }), env, { waitUntil() {}, passThroughOnException() {} });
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
    pick: (id, value) => { const n = $(id); assert.ok(!n.disabled, '#' + id + ' is switched off'); n.value = value; return send(n, 'change'); },
    options: (id) => $(id).childNodes.map((o) => [o.getAttribute('value') === null ? o.value : o.getAttribute('value'), o.textContent]),
    line: async (id, start) => { await ui.until(() => ui.has('line-' + id) && start.test(ui.text('line-' + id)), 'line ' + id + ' to read ' + start); return ui.text('line-' + id); },
    writes: () => sent.filter((s) => s.method !== 'GET' && s.path !== '/auth/login'),
    screen: (id) => JSON.parse(kv.m.get('screens')).screens[id]
  };
  ui.type = (id, text) => { const n = $(id); n.value = text; return send(n, 'input'); };
  ui.type('signin-name', who); ui.type('signin-pass', password);
  send($('signin-go').parentNode, 'submit');
  await new Promise((r) => setTimeout(r, 60));
  await ui.until(() => ui.has('main') && !/Reading /.test(ui.words()), 'the section to load');
  return ui;
}

test('Screens list: the window of each TV has a Design choice, Board of the airport or a published design that fits; Save sends it only when it changed', async () => {
  const ui = await settings('yqm.manager');
  const change = async (code) => { ui.click('change-' + code); await ui.until(() => ui.has('design-of-' + code), 'the Design choice of ' + code); };
  // a TV that plays a design says so on its line
  await ui.until(() => ui.has('design-PLAY22') && /Winter gate/.test(ui.text('design-PLAY22')), 'the design named on the line');
  assert.equal(ui.text('design-PLAY22'), 'Plays the design "Winter gate".');
  assert.ok(!ui.has('design-GATE44'), 'a TV on its normal board says nothing more');
  await change('GATE44');
  assert.deepEqual(ui.options('design-of-GATE44'), [['', 'Board of the airport'], ['gate-look', 'Winter gate (version 2)']], 'a published design for a gate screen only');
  assert.equal(ui.$('design-of-GATE44').value, '');
  ui.click('cancel-screen');
  // a departures TV is offered the departures design
  await change('HALL22');
  assert.deepEqual(ui.options('design-of-HALL22'), [['', 'Board of the airport'], ['hall-look', 'Hall look (version 1)']]);
  ui.click('cancel-screen');
  // pick, save: the line as it is, with its design
  await change('GATE44');
  ui.pick('design-of-GATE44', 'gate-look');
  ui.click('save-screen');
  await ui.line('screens', /^Saved/);
  const first = ui.writes().pop();
  assert.deepEqual([first.method, first.path], ['PUT', '/api/screens/GATE44']);
  assert.equal(first.body.design, 'gate-look');
  assert.deepEqual(first.body.choices, { langs: ['fr', 'en'] }, 'its own choices go with it as they are');
  assert.equal(ui.screen('GATE44').design, 'gate-look');
  assert.deepEqual(ui.screen('GATE44').choices, { langs: ['fr', 'en'] });
  await ui.until(() => ui.has('design-GATE44'), 'the line to say it');
  // other choices saved alone leave the design out, and the server keeps it
  await change('GATE44');
  ui.pick('langs-main-GATE44', 'de');
  ui.click('save-screen');
  await ui.until(() => ui.screen('GATE44').choices.langs[0] === 'de', 'the language saved');
  assert.equal('design' in ui.writes().pop().body, false, 'the design was not sent');
  assert.equal(ui.screen('GATE44').design, 'gate-look', 'and is kept');
  // back to the normal board
  await change('GATE44');
  ui.pick('design-of-GATE44', '');
  ui.click('save-screen');
  await ui.until(() => ui.screen('GATE44').design === undefined, 'the design cleared');
  assert.equal(ui.writes().pop().body.design, null);
  assert.ok(!ui.has('design-GATE44'));
});

test('Screens list: the design a TV plays is picked in its window, and one the server refuses is not kept', async () => {
  const ui = await settings('admin');
  const index = JSON.parse(ui.kv.m.get('studio:index:YQM'));
  ui.click('change-PLAY22');
  await ui.until(() => ui.has('design-of-PLAY22'), 'the Design choice');
  assert.equal(ui.$('design-of-PLAY22').value, 'gate-look');
  assert.equal(index.docs['gate-look'].published.version, 2);
  // the server keeps the rule: a design that is not published is refused
  ui.pick('design-of-PLAY22', 'draft-look');
  ui.click('save-screen');
  await ui.line('screen', /That design is not published for YQM/);
  assert.equal(ui.screen('PLAY22').design, 'gate-look', 'nothing changed');
});

test('a check-in TV on the settings page: added as Check-in, it is offered the check-in designs, languages and how it stands, and nothing of a gate, a belt or a view', async () => {
  const ui = await settings('yqm.manager');
  ui.click('add-screen');
  const options = [...walk(ui.$('layers'))].filter((n) => n instanceof Element && n.getAttribute('name') === 'screen-board');
  assert.equal(options.length, 5, 'and the air traffic screen, at Moncton');
  options[3].checked = true; send(options[3], 'change');
  assert.ok(!ui.has('screen-gate'), 'no gate to give');
  // no check-in design published yet: it says so (the line is named after the
  // code of the TV, so it is read before one is typed)
  await ui.until(() => ui.has('design-of-new'), 'the Design line');
  assert.equal(ui.text('design-of-new'), 'Make a check-in design first.');
  ui.type('screen-code', 'CHKN22'); ui.type('screen-name', 'Check-in hall');
  ui.click('save-screen');
  await ui.until(() => ui.screen('CHKN22') && ui.has('change-CHKN22'), 'the TV in the list');
  assert.deepEqual([ui.screen('CHKN22').board, ui.screen('CHKN22').gate], ['checkin', '']);
  ui.click('change-CHKN22');
  await ui.until(() => ui.has('design-of-CHKN22'), 'the Design line');
  assert.equal(ui.text('design-of-CHKN22'), 'Make a check-in design first.');
  for (const id of ['view-CHKN22-0', 'belt-CHKN22', 'flights-CHKN22', 'block-map-CHKN22', 'bg-CHKN22-0']) assert.ok(!ui.has(id), id);
  assert.ok(ui.has('turned-CHKN22') && ui.has('langs-main-CHKN22'));
  ui.click('cancel-screen');
  // once one is published, it is offered, alone, and kept by the server
  const index = JSON.parse(ui.kv.m.get('studio:index:YQM'));
  index.docs['desk-look'] = { id: 'desk-look', name: 'Desk', family: 'checkin', updatedAt: 1, published: { version: 3, publishedAt: 1 } };
  ui.kv.m.set('studio:index:YQM', JSON.stringify(index));
  const again = await settings('yqm.manager', (kv) => { kv.m.set('studio:index:YQM', JSON.stringify(index)); kv.m.set('screens', ui.kv.m.get('screens')); });
  again.click('change-CHKN22');
  await again.until(() => again.has('design-of-CHKN22') && again.$('design-of-CHKN22').tagName === 'select', 'the Design choice');
  assert.deepEqual(again.options('design-of-CHKN22'), [['', 'No design (the departures board)'], ['desk-look', 'Desk (version 3)']]);
  assert.match(again.text('layers'), /With none, it shows the departures of Moncton \(YQM\)\./);
  again.pick('design-of-CHKN22', 'desk-look');
  again.click('save-screen');
  await again.line('screens', /^Saved/);
  assert.equal(again.screen('CHKN22').design, 'desk-look');
});

test('Screens list: a gate TV that plays a check-in design says what its normal board is, and gets its gate and choices back', async () => {
  const choices = { langs: ['fr', 'en'], blocks: { aircraft: true, media: true, map: false } };
  const ui = await settings('yqm.manager', (kv) => {
    const index = JSON.parse(kv.m.get('studio:index:YQM')), list = JSON.parse(kv.m.get('screens'));
    index.docs['desk-look'] = { id: 'desk-look', name: 'Desk', family: 'checkin', updatedAt: 1, published: { version: 3, publishedAt: 1 } };
    list.screens.GATE44 = { name: 'Gate 4', airport: 'YQM', board: 'checkin', gate: '', design: 'desk-look', before: { board: 'gids', gate: '4', choices } };
    kv.m.set('studio:index:YQM', JSON.stringify(index)); kv.m.set('screens', JSON.stringify(list));
  });
  ui.click('change-GATE44');
  await ui.until(() => ui.has('design-of-GATE44'), 'the Design choice');
  assert.deepEqual(ui.options('design-of-GATE44'), [['', 'Board of the airport (Gate 4)'], ['desk-look', 'Desk (version 3)']]);
  ui.pick('design-of-GATE44', '');
  ui.click('save-screen');
  await ui.line('screens', /^Saved/);
  const line = ui.screen('GATE44');
  assert.deepEqual([line.board, line.gate, line.choices, line.design, line.before], ['gids', '4', choices, undefined, undefined]);
});

// ═══ THE STUDIO ═══════════════════════════════════════════════════════════

test('the Studio saves for the airport, a design only in this browser too, and the TV list is the real one', async () => {
  // the sign-in of the boards, loaded before the Studio
  assert.match(STUDIO_PAGE, /<script src="\.\.\/js\/auth\.js\?v=\d+"><\/script>\s*<script src="\.\.\/js\/studio\.js\?v=\d+"><\/script>/);
  // the server, under the rights of the airport
  assert.match(lift(STUDIO, 'cloudSave'), /api\('PUT', '\/api\/studio\/designs\/' \+ encodeURIComponent\(iata\) \+ '\/' \+ encodeURIComponent\(model\.id\), \{ document: model \}\)/);
  // saved and published in one request (the index of the airport written once)
  assert.match(lift(STUDIO, 'cloudPublish'), /api\('POST', '\/api\/studio\/designs\/' \+ encodeURIComponent\(iata\) \+ '\/' \+ encodeURIComponent\(id\) \+ '\/publish', \{ document: model \}\)/);
  assert.doesNotMatch(lift(STUDIO, 'cloudPublish'), /cloudSave\(/, 'no separate save before the publish');
  assert.match(lift(STUDIO, 'goBackTo'), /'\/rollback', \{ version: version \}\)/);
  // the browser copy is a draft: a save there schedules one to the airport
  assert.match(lift(STUDIO, 'saveDraft'), /scheduleCloudSave\(\);/);
  assert.match(lift(STUDIO, 'scheduleCloudSave'), /if \(!cloud\.canChange\) return;/);
  // a design only here is kept for the airport too, the open one first, and never removed here;
  // one the airport had and has no more was deleted there, and is not brought back
  const quiet = lift(STUDIO, 'saveLocalQuietly');
  assert.doesNotMatch(quiet, /removeItem|writeDocuments|delete /);
  const saved = [], here = [{ id: 'other' }, { id: 'open' }, { id: 'there' }, { id: 'deleted-there' }, { id: 'empty' }, { id: 'ramp', family: 'baggage' }];
  const cloud = { canChange: true, docs: { there: {} }, error: '' };
  const keep = new Function('cloud', 'documentModel', 'syncedTimes', 'loadDocuments', 'cloudSave', 'wordsToMaps', 'Schema', 'nothingIn', 'updateSaveState', 'view', 'renderStart', quiet + '\nreturn saveLocalQuietly;')(
    cloud, { id: 'open' }, () => ({ 'deleted-there': 5 }), () => here, async (model) => { saved.push(model.id); return true; }, (doc) => doc, Object.assign({}, Schema, { normalizeDocument: (doc) => doc }), (doc) => doc.id === 'empty', () => {}, 'start', () => {});
  assert.equal(await keep(), 2);
  assert.deepEqual(saved, ['open', 'other']);
  cloud.canChange = false;
  assert.equal(await keep(), 0, 'somebody who may only look sends nothing');
  // pictures: to the media library, by their address
  assert.match(lift(STUDIO, 'sendPicture'), /api\('POST', '\/api\/media-library\/upload\?category=' \+ encodeURIComponent\(as\) \+ '&label=' \+ encodeURIComponent\(label\) \+ \(admin \? '' : '&airport=' \+ encodeURIComponent\(iata\)\), file, type\)/);
  assert.doesNotMatch(STUDIO, /readAsDataURL/, 'no picture is pasted into a design');
  // the list of the TVs is the real screens, and a design is taken off one without touching its belt and choices
  assert.match(lift(STUDIO, 'loadScreensList'), /api\('GET', '\/api\/screens'\)/);
  assert.doesNotMatch(STUDIO, /seedDisplays|orion_studio_displays/, 'no sample displays any more');
  const says = new Function(/\n  const SHOWS = .*?;\n/.exec(STUDIO)[0] + lift(STUDIO, 'normalWords') + lift(STUDIO, 'normalLine') + '\nreturn [normalWords, normalLine];')();
  const gate = { name: 'Gate 4', airport: 'YQM', board: 'gids', gate: '4', design: 'gate-look' };
  assert.deepEqual(says[1](gate), { name: 'Gate 4', airport: 'YQM', board: 'gids', gate: '4', design: null }, 'belt and choices left out: the server keeps them');
  // v24278 — what the normal board is, where the kind of the TV does not say it
  assert.deepEqual([gate, { board: 'checkin' }, { board: 'checkin', before: { board: 'gids', gate: '4' } }, { board: 'old' }].map(says[0]), ['its gate', 'the flight list', 'its gate', 'its normal board']);
  // the player has published designs only: no draft of this browser (?doc=), no local display
  assert.doesNotMatch(PLAYER, /params\.get\('(?:doc|display|data)'\)|DISPLAYS_KEY|PUBLISHED_KEY/);
  // an older design's one-language string becomes the words of its main language
  const maps = new Function('Render', lift(STUDIO, 'wordsToMaps') + '\nreturn wordsToMaps;')(Render);
  const old = maps({ languages: { primary: 'fr' }, modules: [{ id: 'm1', type: 'text', props: { text: 'Bonjour', size: 3 } }], scenes: [{ id: 's1', overrides: { m1: { props: { text: 'Retard' } } } }] });
  assert.deepEqual(old.modules[0].props.text, { fr: 'Bonjour' });
  assert.deepEqual(old.scenes[0].overrides.m1.props.text, { fr: 'Retard' });
});

// v24238 — the Template Designer was left as it was here; it is retired
// since (tests/retire-template-designer.test.js)
test('the Template Designer is retired: the settings page links the Studio alone', () => {
  assert.ok(!fs.existsSync(path.join(ROOT, 'fids-current', 'designer.html')));
  assert.ok(!fs.existsSync(path.join(ROOT, 'fids-current', 'js', 'designer.js')));
  assert.doesNotMatch(PAGE, /open-designer|Template Designer'/);
});

// ═══ REVIEW FIXES ═════════════════════════════════════════════════════════

// The store as Cloudflare's behaves: one write a second to the same key, a
// second one inside the second throws (429). Every write is counted.
function strictKv() {
  const kv = fakeKv();
  const last = new Map();
  kv.puts = new Map();
  const put = kv.put;
  kv.put = async (k, v) => {
    const now = Date.now();
    if (last.has(k) && now - last.get(k) < 1000) throw new Error('KV PUT failed: 429 Too Many Requests');
    last.set(k, now);
    kv.puts.set(k, (kv.puts.get(k) || 0) + 1);
    return put(k, v);
  };
  return kv;
}

test('one write a second to a key: publish saves and publishes in one request, a write refused as too soon is tried again, and a store that fails answers in JSON', async () => {
  const w = await world(strictKv);
  const admin = await w.token('admin');
  const doc = design('gate-look', 'gids');
  // the Studio's publish: one request, each key written once
  const p = await w.call('POST', at('gate-look') + '/publish', { document: doc }, admin);
  assert.equal(p.status, 200, JSON.stringify(p.json));
  assert.equal(p.json.version, 1);
  assert.ok(Number.isFinite(p.json.updatedAt), 'the server time of the copy');
  for (const k of ['studio:doc:YQM:gate-look', 'studio:live:YQM:gate-look', 'studio:hist:YQM:gate-look', 'studio:index:YQM']) assert.equal(w.kv.puts.get(k), 1, k + ' written once');
  assert.equal(w.stored('studio:doc:YQM:gate-look').name, 'Look gate-look', 'the working copy is saved too');
  assert.equal((await w.call('GET', '/api/studio/live/YQM/gate-look')).json.version, 1);
  // words missing: not published, the working copy kept, still one write each
  const two = design('words-look', 'gids', { en: 'Welcome' });
  const r = await w.call('POST', at('words-look') + '/publish', { document: two }, admin);
  assert.equal(r.status, 422);
  assert.equal(w.stored('studio:doc:YQM:words-look').name, 'Look words-look');
  assert.equal(w.kv.puts.get('studio:live:YQM:words-look'), undefined);
  // a save, then a publish of the saved copy straight after (an older Studio):
  // the index is refused once inside the second, and written a moment later
  const t0 = Date.now();
  assert.equal((await w.call('PUT', at('hall-look'), { document: design('hall-look', 'fids') }, admin)).status, 200);
  const late = await w.call('POST', at('hall-look') + '/publish', undefined, admin);
  assert.equal(late.status, 200, JSON.stringify(late.json));
  assert.ok(Date.now() - t0 >= 1000, 'the second write waited for its turn');
  assert.equal(w.stored('studio:index:YQM').docs['hall-look'].published.version, 1, 'the index names the version on the TVs');
  // a store that cannot write: JSON the Studio can read, not an error page
  w.kv.put = async () => { throw new Error('storage is down'); };
  const down = await w.call('PUT', at('gate-look'), { document: doc }, admin);
  assert.equal(down.status, 503);
  assert.match(down.json.error, /could not do this just now/);
  assert.equal((await w.call('POST', at('gate-look') + '/publish', { document: doc }, admin)).status, 503);
  w.kv.get = async () => { throw new Error('storage is down'); };
  assert.equal((await w.call('GET', '/api/studio/live/YQM/gate-look')).status, 503);
  assert.match(WORKER, /return studioSafe\(origin, \(\) => handleStudioLive\(/);
  for (const h of ['handleStudioList', 'handleStudioGet', 'handleStudioSave', 'handleStudioDelete', 'handleStudioPublish', 'handleStudioRollback']) {
    assert.match(WORKER, new RegExp('return studioSafe\\(origin, \\(\\) => ' + h + '\\('), h + ' answers in JSON when it throws');
  }
});

test('the Studio sends its writes one after another, a little over a second apart; reads go at once', async () => {
  const sent = [];
  const box = {
    API: '', Sign: null, JSON, Promise, Date, Math,
    setTimeout: (f, ms) => setTimeout(f, ms),
    fetch: async (u, o) => { sent.push({ u, method: o.method, at: Date.now() }); return { status: 200, json: async () => ({}) }; }
  };
  vm.createContext(box);
  const src = lift(STUDIO, 'api') + lift(STUDIO, 'apiNow');
  const gap = /const WRITE_GAP_MS = (\d+);/.exec(STUDIO);
  assert.ok(gap && Number(gap[1]) >= 1000, 'a write waits a second or more after the last');
  vm.runInContext('const WRITE_GAP_MS = ' + gap[1] + '; let writeChain = Promise.resolve(); let lastWriteAt = 0;\n' + src + '\nthis.api = api;', box);
  await Promise.all([box.api('PUT', '/a', {}), box.api('PUT', '/b', {}), box.api('GET', '/c')]);
  const [a, b] = sent.filter((x) => x.method === 'PUT');
  assert.ok(b.at - a.at >= 1000, 'Save all and an autosave never meet inside a second');
  assert.ok(sent.find((x) => x.method === 'GET').at - a.at < 500, 'a read does not wait');
});

test('every state: a module a state switches on is asked for its words and its picture, and nothing of the editor reaches a TV', async () => {
  const w = await world();
  const admin = await w.token('admin');
  const sneaky = design('scene-look', 'gids');
  sneaky.modules.push({ id: 'eng-only', type: 'text', enabled: false, props: { text: { en: 'English only line' } }, layout: {} });
  sneaky.modules.push({ id: 'pic-off', type: 'image', enabled: false, props: {}, layout: {} });
  sneaky.scenes.push({ id: 'all-day', label: 'All day', priority: 90, rule: { kind: 'time', from: '00:00', to: '23:59' }, overrides: { 'eng-only': { enabled: true }, 'pic-off': { enabled: true } } });
  const saved = await w.call('PUT', at('scene-look'), { document: sneaky }, admin);
  assert.deepEqual(saved.json.missing.map((m) => [m.module, m.prop, m.scene]), [['eng-only', 'text', ''], ['pic-off', 'src', '']], 'the words of the design itself, listed once');
  assert.equal((await w.call('POST', at('scene-look') + '/publish', undefined, admin)).status, 422);
  assert.equal((await w.call('POST', at('scene-look') + '/publish', { document: sneaky }, admin)).status, 422);
  assert.equal((await w.call('GET', '/api/studio/live/YQM/scene-look')).status, 404, 'never on a TV');
  // switched off in every state: nothing to ask
  const off = design('off-look', 'gids');
  off.modules.push({ id: 'eng-only', type: 'text', enabled: false, props: { text: { en: 'English only line' } }, layout: {} });
  assert.deepEqual((await w.call('PUT', at('off-look'), { document: off }, admin)).json.missing, []);
  // the Studio asks the same
  const box = { Render };
  vm.createContext(box);
  vm.runInContext(lift(STUDIO, 'missingWords') + lift(STUDIO, 'languagesLeft') + '\nthis.missing = missingWords;', box);
  for (const doc of [sneaky, off]) {
    const server = (await w.call('PUT', at('mirror'), { document: { ...doc, id: 'mirror' } }, admin)).json.missing;
    assert.deepEqual(JSON.parse(JSON.stringify(box.missing(Schema.normalizeDocument({ ...doc, id: 'mirror' })))), server, 'the Studio and the server agree');
  }
  // an empty picture block draws its hint in the editor only
  assert.equal(Render.moduleContent({ id: 'p', type: 'image', props: {} }, { editing: false, language: 'fr' }), '');
  assert.match(Render.moduleContent({ id: 'p', type: 'image', props: {} }, { editing: true }), /Pick a picture/);
});

test('flight statuses on a TV are in the language on screen: Expected, Landed and Early have their words, and a status with none is not drawn', () => {
  const Data = require(path.join(ROOT, 'fids-current', 'js', 'studio-data.js'));
  assert.equal(Data.readableStatus('Landed'), 'Landed', 'down, not yet at the gate (v24120)');
  assert.equal(Data.readableStatus('Early'), 'Early');
  assert.equal(Data.readableStatus('Approaching'), 'En route');
  assert.equal(Data.readableStatus('Unknown'), 'Scheduled');
  const fr = { language: 'fr', strictWords: true };
  assert.equal(Render.statusText('Expected', fr), 'Attendu');
  assert.equal(Render.statusText('Landed', fr), 'Atterri');
  assert.equal(Render.statusText('Early', fr), 'En avance');
  assert.equal(Render.statusText('Arrived', fr), 'Arrivé');
  assert.equal(Render.statusText('Boarding soon', fr), '', 'no English on a TV');
  assert.equal(Render.statusText('Boarding soon', { language: 'fr' }), 'Boarding soon', 'the editor shows what there is');
  for (const code of ['On time', 'Scheduled', 'Expected', 'En route', 'Boarding', 'Final call', 'Gate closed', 'Departed', 'Arrived', 'Landed', 'Delayed', 'Cancelled', 'Diverted', 'Early']) {
    for (const l of NINE) assert.ok(Render.statusText(code, { language: l, strictWords: true }), code + ' in ' + l);
  }
});

test('each airport keeps its own time: a design is stored with the zone of the boards, and the TV runs its clock in it', async () => {
  // the server's table is the boards' AP, zone for zone
  const src = CORE.slice(CORE.indexOf('const AP = {'));
  const AP = new Function('return ' + src.slice('const AP = '.length, src.indexOf('\n};') + 3))();
  const boards = Object.fromEntries(Object.keys(AP).filter((k) => AP[k].tz).map((k) => [k, AP[k].tz]));
  assert.deepEqual(workerConst('STUDIO_AIRPORT_TZ'), boards);
  const w = await world();
  const admin = await w.token('admin');
  // the Studio knew Moncton's zone alone, and sent UTC for the others
  const hfx = design('hfx-look', 'gids', nine('Welcome to Halifax'));
  hfx.airport = { ...hfx.airport, iata: 'YHZ', timezone: 'UTC' };
  await saveAndPublish(w, 'admin', hfx, 'YHZ');
  assert.equal(w.stored('studio:doc:YHZ:hfx-look').airport.timezone, 'America/Halifax');
  assert.equal(w.stored('studio:live:YHZ:hfx-look').document.airport.timezone, 'America/Halifax');
  // one published before the zone was kept is sent with it
  const old = w.stored('studio:live:YHZ:hfx-look');
  old.document.airport.timezone = 'UTC';
  w.kv.m.set('studio:live:YHZ:hfx-look', JSON.stringify(old));
  assert.equal((await w.call('GET', '/api/studio/live/YHZ/hfx-look')).json.document.airport.timezone, 'America/Halifax');
  const nowhere = design('zz-look', 'gids');
  nowhere.airport = { ...nowhere.airport, timezone: 'UTC' };
  assert.equal((await w.call('PUT', at('zz-look', 'ZZZ'), { document: nowhere }, admin)).json.document.airport.timezone, '', 'UTC is no airport\'s zone');
  // a Halifax TV: its clock is Halifax's
  const lines = { HFX222: { claimed: true, id: 'HFX222', name: 'Gate 2', airport: 'YHZ', board: 'gids', gate: '2', belt: '', choices: { langs: ['en'] }, design: 'hfx-look' } };
  const answer = answerFrom(server(w, lines));
  await answer.prime([API + '/api/screens/HFX222', API + '/api/studio/live/YHZ/hfx-look', API + '/api/dry-dock']);
  const tv = await playerTv('?ap=YHZ&screen=HFX222&design=hfx-look', answer);
  const BS = tv.win.BoardStrings;
  const halifax = BS.time(BS.clockNow(new Date(), 'America/Halifax'), 'en', 'America/Halifax');
  const utc = BS.time(BS.clockNow(new Date(), 'UTC'), 'en', 'UTC');
  assert.notEqual(halifax, utc);
  assert.ok(tv.nodes.playerFrame.innerHTML.includes('>' + halifax + '<'), 'the clock of Halifax: ' + halifax);
  assert.ok(!tv.nodes.playerFrame.innerHTML.includes('>' + utc + '<'), 'not the clock of UTC');
  assert.match(PLAYER, /window\.AP\[airport\.iata\] = window\.AP\[airport\.iata\] \|\| \{ tz: airport\.timezone \|\| 'UTC' \};/);
  // the Studio takes the zone the server keeps, for the clock of its preview
  const box = { documentModel: null, drawn: 0, renderCanvas() { box.drawn++; } };
  vm.createContext(box);
  vm.runInContext(lift(STUDIO, 'adoptZone') + '\nthis.adoptZone = adoptZone;', box);
  const open = { airport: { iata: 'YHZ', timezone: 'UTC' } };
  vm.runInContext('documentModel = this.open', Object.assign(box, { open }));
  box.adoptZone(open, { airport: { timezone: 'America/Halifax' } });
  assert.equal(open.airport.timezone, 'America/Halifax');
  assert.equal(box.drawn, 1);
  box.adoptZone(open, undefined);
  assert.equal(open.airport.timezone, 'America/Halifax');
  assert.match(lift(STUDIO, 'cloudSave'), /adoptZone\(model, answer\.data\.document\);/);
  assert.match(lift(STUDIO, 'cloudPublish'), /adoptZone\(model, answer\.data\.document\);/);
  assert.match(PLAYER, /if \(next\.airport && next\.airport\.timezone\) airport\.timezone = next\.airport\.timezone;/, 'the router is handed the zone of the published design');
});

// ADB-shaped rows, as the router of the boards hands them over
const depRow = (number, status, gate, minutes, city, code) => ({ number, status, airline: { iata: number.slice(0, 2), name: 'Air Canada' },
  departure: { gate, airline: { iata: number.slice(0, 2), name: 'Air Canada' }, scheduledTime: { utc: inMinutes(minutes) } }, arrival: { airport: { name: city || 'Toronto', iata: code || 'YYZ' } } });
const arrRow = (number, status, belt, minutes, city) => ({ number, status, airline: { iata: number.slice(0, 2), name: 'Air Canada' },
  arrival: { baggageBelt: belt, airline: { iata: number.slice(0, 2), name: 'Air Canada' }, scheduledTime: { utc: inMinutes(minutes) } }, departure: { airport: { name: city || 'Toronto', iata: 'YYZ' } } });

test('a gate TV shows its next flight, not the one gone this morning; a belt TV its own belt; each header says what the screen is', async () => {
  const w = await publishedWorld();
  await saveAndPublish(w, 'admin', design('bag-look', 'bids', nine('Welcome to Moncton')));
  const hfxBags = design('bag-hfx', 'bids', nine('Welcome to Halifax'));
  hfxBags.airport = { ...hfxBags.airport, iata: 'YHZ', timezone: 'America/Halifax' };
  await saveAndPublish(w, 'admin', hfxBags, 'YHZ');
  const lines = {
    GATE44: { claimed: true, id: 'GATE44', name: 'Gate 4', airport: 'YQM', board: 'gids', gate: '4', belt: '', choices: { langs: ['fr'] }, design: 'gate-look' },
    BAGS22: { claimed: true, id: 'BAGS22', name: 'Belts', airport: 'YQM', board: 'bids', gate: '', belt: '2', choices: { langs: ['fr'] }, design: 'bag-look' },
    BAGS33: { claimed: true, id: 'BAGS33', name: 'Belts', airport: 'YHZ', board: 'bids', gate: '', belt: '2', choices: { langs: ['fr'] }, design: 'bag-hfx' }
  };
  const answer = answerFrom(server(w, lines));
  await answer.prime([API + '/api/screens/GATE44', API + '/api/screens/BAGS22', API + '/api/screens/BAGS33', API + '/api/studio/live/YQM/gate-look',
    API + '/api/studio/live/YQM/bag-look', API + '/api/studio/live/YHZ/bag-hfx', API + '/api/dry-dock']);
  const rows = {
    departures: [depRow('AC 1001', 'Departed', '4', -480), depRow('AC 1002', 'Departed', '4', 5), depRow('AC 1003', 'Boarding', '04', 20), depRow('AC 1004', 'Expected', '4', 180), depRow('AC 1005', 'Expected', '2', 30)],
    arrivals: [arrRow('AC 2001', 'Arrived', '1', -120), arrRow('AC 2002', 'Arrived', '2', -10), arrRow('AC 2003', 'Expected', '1', 30), arrRow('AC 2004', 'Arrived', '2', -200), arrRow('AC 2005', 'Expected', '2', 300)]
  };
  const gate = await playerTv('?ap=YQM&screen=GATE44&design=gate-look', answer, { rows });
  const g = gate.nodes.playerFrame.innerHTML;
  assert.match(g, /<h1 class="mod-huge">AC 1003<\/h1>/, 'the flight boarding now, at gate 04 = 4');
  assert.doesNotMatch(g, /AC 1001|AC 1002/, 'gone from the gate: this morning\'s and the one departed early');
  assert.doesNotMatch(g, /AC 1005/, 'another gate');
  assert.match(g, /<div class="fx-title">Porte 4</, 'the header names the gate');
  // a belt TV lists the belt the airport gives (Halifax here)
  const hbags = await playerTv('?ap=YHZ&screen=BAGS33&design=bag-hfx', answer, { rows });
  const hb = hbags.nodes.playerFrame.innerHTML;
  assert.match(hb, /AC 2002/, 'the arrival on its belt now');
  assert.doesNotMatch(hb, /AC 2001|AC 2003/, 'another belt');
  assert.doesNotMatch(hb, /AC 2004|AC 2005/, 'gone hours ago, or hours away');
  assert.match(hb, /<div class="fx-title">Retrait des bagages</, 'the header of a belt screen');
  // v24297 - at Moncton the belt is the one the boards deal (Moncton sends
  // none, so the belts of these rows are not its own): the two arrivals of
  // the belt window, 40 minutes apart, are both on belt 2, the normal belt
  // (tests/studio-yqm-belts.test.js)
  const bags = await playerTv('?ap=YQM&screen=BAGS22&design=bag-look', answer, { rows });
  const b = bags.nodes.playerFrame.innerHTML;
  assert.match(b, /AC 2002/, 'the arrival on belt 2 now');
  assert.match(b, /AC 2003/, 'the next one, on belt 2 by the boards\' pass');
  assert.doesNotMatch(b, /AC 2001/, 'gone from the belt');
  assert.doesNotMatch(b, /AC 2004|AC 2005/, 'gone hours ago, or hours away');
  assert.match(b, /<div class="fx-title">Retrait des bagages</, 'the header of a belt screen');
  assert.doesNotMatch(b, /Départs/);
  // the windows of the boards, by name
  const Data = require(path.join(ROOT, 'fids-current', 'js', 'studio-data.js'));
  const now = Date.now();
  const f = (status, minutes) => ({ status, at: now + minutes * 60000 });
  assert.deepEqual(Data.tvRows([f('On time', -31), f('On time', -29), f('Delayed', -59), f('Delayed', -61)], 'board', now).map((x) => (x.at - now) / 60000), [-59, -29]);
  assert.deepEqual(Data.tvRows([f('On time', -11), f('On time', -9), f('Boarding', -50), f('Cancelled', -1)], 'gate', now).map((x) => (x.at - now) / 60000), [-50, -9]);
  assert.deepEqual(Data.tvRows([f('Arrived', -46), f('Arrived', -44), f('Expected', 59), f('Expected', 61)], 'belt', now).map((x) => (x.at - now) / 60000), [-44, 59]);
  assert.ok(Data.samePlace('Gate 04', '4') && Data.samePlace('a4', 'A04') && !Data.samePlace('', '') && !Data.samePlace('4', '14'));
});

// v24291 — ONE SET OF STATUS RULES (js/flight-status.js, tests/flight-status.test.js).
// A TV printed the word of the airport as it came. With the rules of the
// boards on its page, it reads what the board beside it reads; without the
// file, as before (every other test here runs without it).
test('with the status rules of the boards on the page, a TV reads what the board beside it reads: Delayed from a new time, an early Departed held; without them, the word of the airport', async () => {
  const Data = require(path.join(ROOT, 'fids-current', 'js', 'studio-data.js'));
  const FidsStatus = require(path.join(ROOT, 'fids-current', 'js', 'flight-status.js'));
  const moved = (row, leg, kind, minutes) => { row[leg][kind] = { utc: inMinutes(minutes) }; return row; };
  const rows = {
    departures: [
      moved(depRow('AC 100', 'Expected', '4', 40), 'departure', 'revisedTime', 80),     // its new time 40 minutes late
      depRow('AC 101', 'Departed', '4', 150),                                          // Departed, its time two and a half hours ahead
      depRow('AC 102', 'Arrived', '5', -30),                                           // Arrived on a departure row, 30 minutes past
      depRow('AC 103', 'Arrived', '6', 5),                                             // the same, its time still to come
      depRow('AC 104', 'CanceledUncertain', '7', 60),
      moved(depRow('AC 105', 'Scheduled', '8', 30), 'departure', 'revisedTime', 15)    // its new time 15 minutes early
    ],
    arrivals: [
      arrRow('AC 200', 'Arrived', '1', 150),                                           // Arrived, its time two and a half hours ahead
      arrRow('AC 201', 'Departed', '1', 60),                                           // a departure word on an arrival: in the air
      arrRow('AC 202', 'Landed', '2', -5),
      moved(arrRow('AC 203', 'Expected', '2', 10), 'arrival', 'runwayTime', -2)        // down on the runway
    ]
  };
  const router = async () => JSON.parse(JSON.stringify(rows));
  const wordsOf = async (scope) => {
    const tv = Data.operationalReadOnlyAdapter(router, { iata: 'YHZ' }, scope);
    const words = {};
    for (const dir of ['departures', 'arrivals']) for (const f of await tv.flights(dir)) words[f.flight] = f.status;
    return words;
  };
  const board = {
    'AC 100': 'Delayed', 'AC 101': 'Scheduled', 'AC 102': 'Departed', 'AC 103': 'Scheduled', 'AC 104': 'Cancelled', 'AC 105': 'Early',
    'AC 200': 'Scheduled', 'AC 201': 'En route', 'AC 202': 'Landed', 'AC 203': 'Arrived'
  };
  assert.deepEqual(await wordsOf({ FidsStatus }), board);
  // each the word of the boards' own rules for the row at this moment
  const now = Date.now();
  for (const [dir, mode] of [['departures', 'dep'], ['arrivals', 'arr']]) {
    const margin = FidsStatus.claimAheadMs(rows[dir], mode);
    for (const f of rows[dir]) assert.equal(board[f.number], Data.readableStatus(FidsStatus.judge(f, mode, FidsStatus.schedTsOf(f, mode), now, margin)), f.number);
  }
  // without the file on the page, the word of the airport, exactly as before
  assert.deepEqual(await wordsOf({}), {
    'AC 100': 'Expected', 'AC 101': 'Departed', 'AC 102': 'Arrived', 'AC 103': 'Arrived', 'AC 104': 'CanceledUncertain', 'AC 105': 'Scheduled',
    'AC 200': 'Arrived', 'AC 201': 'Departed', 'AC 202': 'Landed', 'AC 203': 'Expected'
  });
  assert.deepEqual(await wordsOf({ FidsStatus: { code: 'not a function' } }), await wordsOf({}), 'a broken file: as before');
  assert.equal(Data.normalizeOperationalFlight(rows.departures[0], 'departures').status, 'Expected', 'called as before, as before');
  // a row the rules cannot read keeps the word of the airport
  const ctxRows = { departures: [{ number: 'AC 300', status: 'Boarding', departure: { gate: '4', scheduledTime: { utc: 'soon' } }, arrival: { airport: { iata: 'YYZ' } } }], arrivals: [] };
  assert.deepEqual((await Data.operationalReadOnlyAdapter(async () => ctxRows, { iata: 'YHZ' }, { FidsStatus }).flights('departures')).map((f) => f.status), ['Boarding']);
  // a stamp from the server is read before the rules (PR 2 sends them)
  const stamped = FidsStatus.stampList(rows.departures, 'dep', now).rows;
  stamped[1]._st = Object.assign({}, stamped[1]._st, { c: 'boarding', s: undefined });
  assert.deepEqual((await Data.operationalReadOnlyAdapter(async () => ({ departures: stamped, arrivals: [] }), { iata: 'YHZ' }, { FidsStatus }).flights('departures')).map((f) => f.status),
    ['Delayed', 'Boarding', 'Departed', 'Scheduled', 'Cancelled', 'Early']);
  // every code the rules can give has its word on a TV, in each of the nine languages
  for (const code of FidsStatus.CODES) {
    const label = Data.readableStatus(code);
    for (const l of NINE) assert.ok(Render.statusText(label, { language: l, strictWords: true }), code + ' (' + label + ') in ' + l);
  }

  // and on a real TV: the page loads the file before the player
  // (studio/player.html), and its gate prints the word of the boards
  const w = await publishedWorld();
  const lines = { GATE44: { claimed: true, id: 'GATE44', name: 'Gate 4', airport: 'YQM', board: 'gids', gate: '4', belt: '', choices: { langs: ['fr'] }, design: 'gate-look' } };
  const answer = answerFrom(server(w, lines));
  await answer.prime([API + '/api/screens/GATE44', API + '/api/studio/live/YQM/gate-look', API + '/api/dry-dock']);
  const withRules = { beforePlayer: (win) => vm.runInContext(read('fids-current', 'js', 'flight-status.js'), win, { filename: 'flight-status.js' }) };
  const late = { departures: [rows.departures[0]], arrivals: [] };
  let tv = await playerTv('?ap=YQM&screen=GATE44&design=gate-look', answer, Object.assign({ rows: late }, withRules));
  assert.equal(typeof tv.win.FidsStatus.code, 'function');
  assert.match(tv.nodes.playerFrame.innerHTML, /<h1 class="mod-huge">AC 100<\/h1>/);
  assert.match(tv.nodes.playerFrame.innerHTML, /En retard/, 'Delayed, in the language on screen');
  assert.doesNotMatch(tv.nodes.playerFrame.innerHTML, /Attendu/);
  tv = await playerTv('?ap=YQM&screen=GATE44&design=gate-look', answer, { rows: late });
  assert.match(tv.nodes.playerFrame.innerHTML, /Attendu/, 'without the file: the word of the airport');
  // a flight the airport calls Departed hours early stays on its gate
  const early = { departures: [rows.departures[1]], arrivals: [] };
  tv = await playerTv('?ap=YQM&screen=GATE44&design=gate-look', answer, Object.assign({ rows: early }, withRules));
  assert.match(tv.nodes.playerFrame.innerHTML, /<h1 class="mod-huge">AC 101<\/h1>/, 'still at its gate');
  assert.match(tv.nodes.playerFrame.innerHTML, /Prévu/);
  tv = await playerTv('?ap=YQM&screen=GATE44&design=gate-look', answer, { rows: early });
  assert.doesNotMatch(tv.nodes.playerFrame.innerHTML, /AC 101/, 'without the file: gone from its gate, as before');
  // the page itself loads the file after the asker of the brain and before the player
  const page = read('fids-current', 'studio', 'player.html');
  assert.ok(page.indexOf('../js/flight-status.js?v=') > page.indexOf('../js/brain-ask.js?v=') && page.indexOf('../js/flight-status.js?v=') < page.indexOf('../js/studio-player.js?v='));
});

// v24292 — ONE STATUS PER ROW (tests/one-status-per-row.test.js). The row
// carries the status the server worked out (row._st), and the 20 s draw of
// the player reads it again at the clock of the proxy (studio-data.js
// restatus): a TV turns a status at its time with no new read of the list.
test('a flight the airport calls Departed hours early stays on its gate TV until its time comes, and leaves it on the next 20 s draw, with no new read of the list', async () => {
  const FidsStatus = require(path.join(ROOT, 'fids-current', 'js', 'flight-status.js'));
  const w = await publishedWorld();
  const lines = { GATE44: { claimed: true, id: 'GATE44', name: 'Gate 4', airport: 'YQM', board: 'gids', gate: '4', belt: '', choices: { langs: ['fr'] }, design: 'gate-look' } };
  const answer = answerFrom(server(w, lines));
  await answer.prime([API + '/api/screens/GATE44', API + '/api/studio/live/YQM/gate-look', API + '/api/dry-dock']);
  const now = Date.now();
  const clock = { t: now };
  // its time two and a half hours ahead: held back until 90 minutes before it
  const rows = { departures: FidsStatus.stampList([depRow('AC 101', 'Departed', '4', 150)], 'dep', now).rows, arrivals: [] };
  const withRules = { beforePlayer: (win) => {
    vm.runInContext(read('fids-current', 'js', 'flight-status.js'), win, { filename: 'flight-status.js' });
    win.ocBrain = { serverNow: () => clock.t };   // the clock of the proxy (brain-ask.js)
  } };
  const tv = await playerTv('?ap=YQM&screen=GATE44&design=gate-look', answer, Object.assign({ rows }, withRules));
  assert.match(tv.nodes.playerFrame.innerHTML, /<h1 class="mod-huge">AC 101<\/h1>/, 'at its gate');
  assert.match(tv.nodes.playerFrame.innerHTML, /Prévu/);
  const asked = tv.asked.length;
  clock.t = now + 59 * 60000;
  await tv.run(20000);
  assert.match(tv.nodes.playerFrame.innerHTML, /<h1 class="mod-huge">AC 101<\/h1>/, 'a minute before its step: still at its gate');
  clock.t = now + 61 * 60000;
  await tv.run(20000);
  assert.doesNotMatch(tv.nodes.playerFrame.innerHTML, /AC 101/, 'Departed: gone from its gate');
  assert.equal(tv.asked.length, asked, 'no new read of anything');
});

// v24291 — WHAT HOLDS A ROW ON A TV is the word of the airport, as on the
// boards (fids-core.js _gateFlightLive, _fidsBoardRowPlace): a Delayed the
// rules worked out from a new time leaves with that time, as any row.
test('a Delayed worked out from a new time leaves a gate TV 10 minutes and a list TV 30 minutes past that time; the airport\'s own words hold a row as on the boards', async () => {
  const Data = require(path.join(ROOT, 'fids-current', 'js', 'studio-data.js'));
  const FidsStatus = require(path.join(ROOT, 'fids-current', 'js', 'flight-status.js'));
  const moved = (row, minutes) => { row.departure.revisedTime = { utc: inMinutes(minutes) }; return row; };
  const rows = {
    departures: [
      moved(depRow('AC 110', 'Expected', '4', -40), -20),   // its new time 20 minutes late, and 20 minutes ago
      moved(depRow('AC 111', 'Delayed', '4', -40), -20),    // the airport says Delayed, with a new time
      depRow('AC 112', 'Delayed', '4', -40),                // the airport says Delayed, with no new time
      depRow('AC 113', 'Boarding', '4', -40)
    ],
    arrivals: []
  };
  const read = async (scope) => {
    const out = {};
    for (const f of await Data.operationalReadOnlyAdapter(async () => JSON.parse(JSON.stringify(rows)), { iata: 'YHZ' }, scope).flights('departures')) out[f.flight] = f;
    return out;
  };
  const listed = (f, kind, minutes) => Data.tvRows([f], kind, f.at + minutes * 60000).length === 1;
  const ruled = await read({ FidsStatus }), plain = await read({});
  assert.equal(ruled['AC 110'].status, 'Delayed', 'with the rules: Delayed, from its new time');
  assert.equal(plain['AC 110'].status, 'Expected', 'without them: the word of the airport');
  for (const [name, r] of [['with the rules', ruled], ['without them', plain]]) {
    assert.equal(r['AC 110'].held, false, name);
    assert.ok(listed(r['AC 110'], 'gate', 10) && !listed(r['AC 110'], 'gate', 11), name + ': a gate TV, 10 minutes past its new time');
    assert.ok(listed(r['AC 110'], 'board', 30) && !listed(r['AC 110'], 'board', 31), name + ': a list TV, 30 minutes past it');
    // the airport says Delayed with a new time: an hour on a list; on a gate the new time plus the grace, as the board gate
    assert.ok(r['AC 111'].held && r['AC 111'].newTime, name);
    assert.ok(listed(r['AC 111'], 'board', 60) && !listed(r['AC 111'], 'board', 61), name + ': own Delayed, a list TV');
    assert.ok(listed(r['AC 111'], 'gate', 10) && !listed(r['AC 111'], 'gate', 11), name + ': own Delayed with a new time, a gate TV');
    // Delayed with no new time, and Boarding: the hour, on a gate and on a list
    for (const n of ['AC 112', 'AC 113']) {
      assert.ok(r[n].held && !r[n].newTime, name + ' ' + n);
      for (const kind of ['gate', 'board']) assert.ok(listed(r[n], kind, 60) && !listed(r[n], kind, 61), name + ' ' + n + ' ' + kind);
    }
  }
  // a row from elsewhere carries no word of the airport: read by its word, as before
  assert.equal(Data.tvRows([{ status: 'Delayed', at: 0 }], 'gate', 60 * 60000).length, 1);
  assert.equal(Data.tvRows([{ status: 'Delayed', at: 0, held: false }], 'gate', 11 * 60000).length, 0);
});

test('weather on a TV: the airport\'s own and where its next flight goes, from MET Norway as the boards ask it, at most every half hour', async () => {
  const w = await publishedWorld();
  const asked = [];
  const lines = {
    GATE44: { claimed: true, id: 'GATE44', name: 'Gate 4', airport: 'YQM', board: 'gids', gate: '4', belt: '', choices: { langs: ['fr'] }, design: 'gate-look' },
    HALL22: { claimed: true, id: 'HALL22', name: 'Hall', airport: 'YQM', board: 'fids', gate: '', belt: '', choices: { langs: ['fr'] }, design: 'hall-look' },
    wx: (u) => { asked.push(u); return u === '/wxcurrent?location=43.68,-79.63' ? WX(5.2, 3) : WX(-3.4, 71); }
  };
  const answer = answerFrom(server(w, lines));
  const home = '/wxcurrent?location=46.11,-64.68', toronto = '/wxcurrent?location=43.68,-79.63';
  await answer.prime([API + '/api/screens/GATE44', API + '/api/screens/HALL22', API + '/api/studio/live/YQM/gate-look', API + '/api/studio/live/YQM/hall-look', API + '/api/dry-dock', home, toronto]);
  const rows = { departures: [depRow('AC 8821', 'Expected', '4', 40, 'Toronto', 'YYZ')], arrivals: [] };
  const gate = await playerTv('?ap=YQM&screen=GATE44&design=gate-look', answer, { rows });
  const BS = gate.win.BoardStrings;
  const g = gate.nodes.playerFrame.innerHTML;
  assert.match(g, /<img class="wx-icon" src="\/logos\/weather\/night-flat\/overcast\.svg"[^>]*><b class="wx-temp">5°C<\/b><\/div><b class="wx-city">Toronto<\/b>/, 'the weather where the flight goes, with the boards\' icon for its sky');
  assert.ok(g.includes(BS.bs('wxCloudy', 'fr')), 'in the language on screen');
  assert.doesNotMatch(g, /Aucune donnée/);
  const hall = await playerTv('?ap=YQM&screen=HALL22&design=hall-look', answer, { rows });
  const h = hall.nodes.playerFrame.innerHTML;
  assert.match(h, /<span class="fx-temp"><img class="wx-icon" src="\/logos\/weather\/night-flat\/snow\.svg"[^>]*>-3°C<small>/, 'the airport\'s own, with its icon');
  assert.ok(h.includes(BS.bs('wxLightSnow', 'fr')));
  // asked once a place, and not again inside the half hour
  const before = hall.asked.filter((u) => u.startsWith('/wxcurrent')).length;
  await hall.run(60000);
  assert.equal(hall.asked.filter((u) => u.startsWith('/wxcurrent')).length, before);
  // the words of the weather are the boards' (fids-core.js TIO_KEY, its WMO half)
  const Data = require(path.join(ROOT, 'fids-current', 'js', 'studio-data.js'));
  const tio = CORE.slice(CORE.indexOf('const TIO_KEY = {'));
  const TIO = new Function('return ' + tio.slice('const TIO_KEY = '.length, tio.indexOf('\n};') + 3))();
  for (const [code, key] of Object.entries(TIO)) if (Number(code) < 100) assert.equal(Data.WMO_KEY[code], key, 'WMO ' + code);
  assert.equal(Object.keys(Data.WMO_KEY).length, Object.keys(TIO).filter((c) => Number(c) < 100).length);
  assert.deepEqual(Data.metWeather({ current: { temperature_2m: 20.4, weather_code: 0 } }, 'F'), { temperature: 68, unit: 'F', key: 'wxClear', code: 0 }, 'Fahrenheit as the boards round it');
  assert.equal(Data.metWeather({ error: true }, 'C'), null);
});

test('Japanese, Chinese and Arabic have their fonts on a TV', () => {
  const page = read('fids-current', 'studio', 'player.html');
  assert.match(page, /https:\/\/fonts\.googleapis\.com\/css2\?family=Noto\+Sans\+JP[^"]*Noto\+Sans\+SC[^"]*Noto\+Sans\+Arabic/);
  assert.match(page, /<script src="\.\.\/js\/airport-coords\.js\?v=\d+"><\/script>/);
  const css = read('fids-current', 'css', 'studio-player.css');
  assert.match(css, /\[lang\|="zh"\]\{--fids-script-fonts:'Noto Sans SC'/);
  assert.match(css, /\[lang="ar"\]\{--fids-script-fonts:'Noto Sans Arabic'/);
  assert.match(css, /\.player-frame\{[^}]*font-family:[^}]*var\(--fids-script-fonts\)/, 'set on the frame, whose lang is the language on screen');
});

test('a TV leaves its design only when the server says it is gone: a moment of trouble keeps it playing; offline from the start, it goes to its board', async () => {
  const w = await publishedWorld();
  const line = { claimed: true, id: 'GATE44', name: 'Gate 4', airport: 'YQM', board: 'gids', gate: '4', belt: '', choices: { langs: ['en'] }, design: 'gate-look' };
  const base = answerFrom(server(w, { GATE44: line }));
  await base.prime([API + '/api/screens/GATE44', API + '/api/studio/live/YQM/gate-look', API + '/api/dry-dock']);
  for (const [code, leaves] of [[503, false], [429, false], [500, false], [404, true]]) {
    const storage = mem();
    const tv = await playerTv('?ap=YQM&screen=GATE44&design=gate-look', (u) => (u.includes('/api/studio/live/') && u.includes('have=') ? { status: code, body: { error: 'x' } } : base(u)), { storage });
    await tv.run(60000);
    assert.deepEqual(tv.went, leaves ? ['/gids.html?ap=YQM&screen=GATE44&gate=4'] : [], code + (leaves ? ': gone, its board' : ': keeps playing'));
  }
  // the design unchanged: the server answers without it
  const same = await w.call('GET', '/api/studio/live/YQM/gate-look?have=1');
  assert.deepEqual(same.json, { id: 'gate-look', airport: 'YQM', version: 1, same: true });
  assert.ok((await w.call('GET', '/api/studio/live/YQM/gate-look?have=7')).json.document, 'another version: the design');
  const reads = w.kv.reads;
  await w.call('GET', '/api/studio/live/YQM/gate-look?have=1');
  assert.equal(w.kv.reads - reads, 2, 'still two reads');
  // nothing can be read at the start: after its turn, the board its address names
  const storage = mem({ oc_screen_choices: JSON.stringify({ id: 'GATE44', choices: { langs: ['fr'] }, at: 1 }) });
  const dark = await playerTv('?ap=YQM&screen=GATE44&design=gate-look&board=gids&gate=4', () => null, { storage });
  assert.deepEqual(dark.went, []);
  await dark.run(30000);
  assert.deepEqual(dark.went, ['/gids.html?ap=YQM&screen=GATE44&gate=4'], 'not the pairing code on the wall');
  assert.deepEqual(JSON.parse(storage.getItem('oc_screen_choices')).choices, { langs: ['fr'] }, 'its own choices, as the board kept them');
  const bare = await playerTv('?ap=YQM&screen=GATE44&design=gate-look', () => null);
  await bare.run(30000);
  assert.deepEqual(bare.went, ['/screen.html'], 'an address with no board: the pairing page, as before');
});

test('the store is read by own names only, and a design is measured in bytes', async () => {
  const w = await world();
  const admin = await w.token('admin');
  // an id an object already has (isPrototypeOf) is a design like any other, and counts
  const docs = {};
  for (let i = 0; i < 60; i++) docs['look-' + i] = { id: 'look-' + i, name: 'L', family: 'gids', updatedAt: 1, published: null };
  w.kv.m.set('studio:index:YQM', JSON.stringify({ v: 1, docs }));
  assert.equal((await w.call('PUT', at('isPrototypeOf'), { document: design('isPrototypeOf', 'gids') }, admin)).status, 409, 'the sixty-design cap holds');
  w.kv.m.set('studio:index:YQM', JSON.stringify({ v: 1, docs: {} }));
  assert.equal((await w.call('PUT', at('isPrototypeOf'), { document: design('isPrototypeOf', 'gids') }, admin)).status, 200);
  assert.deepEqual(Object.keys(w.stored('studio:index:YQM').docs), ['isPrototypeOf']);
  // a state naming toString or hasOwnProperty changes nothing
  const st = withStates(design('state-look', 'gids'));
  st.scenes[1].overrides = { toString: { enabled: false }, hasOwnProperty: { enabled: false }, valueOf: { enabled: false }, 'words-block': { enabled: false } };
  const saved = await w.call('PUT', at('state-look'), { document: st }, admin);
  assert.deepEqual(Object.keys(saved.json.document.scenes[1].overrides), ['words-block']);
  // 140,000 characters of two bytes each: under 256 K characters, over 256 KB
  const big = design('big-look', 'gids');
  big.pad = 'é'.repeat(140000);
  assert.equal((await w.call('PUT', at('big-look'), { document: big }, admin)).status, 413);
  assert.equal((await w.call('POST', at('big-look') + '/publish', { document: big }, admin)).status, 413);
  assert.match(lift(WORKER, 'studioBody'), /request\.headers\.get\("content-length"\)/, 'the size the request declares is checked first');
});

test('the Studio weighs its draft against the airport copy by the server time, never by this computer clock', () => {
  const settle = lift(STUDIO, 'settleOpenDocument');
  assert.match(settle, /const synced = syncedTimes\(documentModel\.airport\)\[documentModel\.id\];/);
  assert.match(settle, /const oursIsNewer = synced \? synced === saved\.updatedAt : localTime >= \(saved\.updatedAt \|\| 0\);/);
  assert.match(lift(STUDIO, 'cloudSave'), /markSynced\(model, answer\.data\.updatedAt\);/);
  assert.match(lift(STUDIO, 'cloudPublish'), /markSynced\(model, answer\.data\.updatedAt\);/);
  assert.match(WORKER, /updatedAt: index\.docs\[id\]\.updatedAt, missing: studioMissingWords\(doc, await studioScreenLangs\(env, ap, doc\)\)/, 'the server says the time of the copy it keeps');
  // nothing of the Studio is left unreachable: the conversion to a Template Designer template went with its button
  // (and the Template Designer itself is retired since v24238)
  assert.ok(!fs.existsSync(path.join(ROOT, 'fids-current', 'js', 'studio-compat.js')));
  assert.doesNotMatch(STUDIO_PAGE, /studio-compat/);
});

test('how a part comes on is kept by the server and played by the TV', async () => {
  const w = await world();
  const admin = await w.token('admin');
  const keep = async (props) => {
    const doc = design('lobby-look', 'fids', nine('Hall'));
    Object.assign(doc.modules.find((m) => m.type === 'flight-table').props, props);
    const r = await w.call('PUT', at('lobby-look'), { document: doc }, admin);
    if (r.status !== 200) return r.json.error;
    const kept = r.json.document.modules.find((m) => m.type === 'flight-table').props;
    return { entrance: kept.entrance, entranceMs: kept.entranceMs };
  };
  assert.deepEqual(await keep({ entrance: 'slide', entranceMs: 1500 }), { entrance: 'slide', entranceMs: 1500 });
  assert.deepEqual(await keep({ entrance: 'fade', entranceMs: 90000 }), { entrance: 'fade', entranceMs: 3000 });
  assert.equal(typeof await keep({ entrance: 'spin' }), 'string', 'a way nobody made is refused');
  const doc = design('lobby-look', 'fids', nine('Hall'));
  doc.modules.find((m) => m.type === 'flight-table').props.entrance = 'fade';
  await saveAndPublish(w, 'admin', doc);
  const lines = { HALL22: { claimed: true, id: 'HALL22', name: 'Hall', airport: 'YQM', board: 'fids', gate: '', belt: '', choices: { langs: ['en'] }, design: 'lobby-look' } };
  const answer = answerFrom(server(w, lines));
  await answer.prime([API + '/api/screens/HALL22', API + '/api/studio/live/YQM/lobby-look', API + '/api/dry-dock']);
  const tv = await playerTv('?ap=YQM&screen=HALL22&design=lobby-look', answer, {});
  assert.match(tv.nodes.playerFrame.innerHTML, /cm-in-fade" data-module-id="[^"]*" data-module-type="flight-table"/, 'on the first drawing');
});
