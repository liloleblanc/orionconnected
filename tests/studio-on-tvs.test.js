// ═══════════════════════════════════════════════════════════════════════════
// v24232 — A DESIGN MADE IN THE DISPLAY STUDIO IS SAVED FOR THE AIRPORT AND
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

async function world() {
  const mod = await import(WORKER_PATH);
  const kv = fakeKv();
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
const at = (id, ap) => '/api/studio/designs/' + (ap || 'YQM') + '/' + id;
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
  // a TV reads the published version with no sign-in, in one storage read
  const before = w.kv.reads;
  const live = await w.call('GET', '/api/studio/live/YQM/gate-look');
  assert.equal(live.status, 200);
  assert.equal(w.kv.reads - before, 1, 'one storage read per refresh');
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
  assert.equal(kept.json.document.modules.find((m) => m.id === 'words-block').props.size, 12);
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
  const scene = design('nasty-look', 'gids'); scene.scenes[1].label = '<i>x</i>';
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
  // deleting a design sends the TVs that played it back to their board
  assert.equal((await w.call('PUT', '/api/screens/GATE44', { ...SCREENS.GATE44, design: 'gate-look' }, admin)).status, 200);
  assert.equal(w.screen('GATE44').design, 'gate-look');
  assert.equal((await w.call('DELETE', at('gate-look'), undefined, admin)).status, 200);
  assert.equal(w.screen('GATE44').design, undefined);
  assert.equal((await w.call('GET', '/api/studio/live/YQM/gate-look')).status, 404);
  assert.equal(w.stored('studio:hist:YQM:gate-look'), null);
  assert.deepEqual(w.stored('studio:index:YQM').docs, {});
});

test('nine languages: a design is published only with every passenger word in all nine, and a TV never shows one language for all', async () => {
  const w = await world();
  const admin = await w.token('admin');
  const publish = async (doc) => {
    const s = await w.call('PUT', at(doc.id), { document: doc }, admin);
    assert.equal(s.status, 200, JSON.stringify(s.json));
    return { saved: s.json, published: await w.call('POST', at(doc.id) + '/publish', undefined, admin) };
  };
  // two languages of nine: saved (a draft), never published
  const two = await publish(design('words-look', 'gids', { en: 'Welcome', fr: 'Bienvenue' }));
  assert.deepEqual(two.saved.missing, [{ module: 'words-block', type: 'text', prop: 'text', scene: '', missing: ['es', 'de', 'it', 'pt', 'ja', 'zh', 'ar'] }], 'the save says what is missing');
  assert.equal(two.published.status, 422);
  assert.equal(two.published.json.missing[0].prop, 'text');
  assert.match(two.published.json.error, /all nine languages/);
  assert.equal((await w.call('GET', '/api/studio/live/YQM/words-look')).status, 404);
  // a plain string, from a design made before: one language
  const plain = await publish(design('words-look', 'gids', 'Welcome'));
  assert.deepEqual(plain.published.json.missing[0].missing, NINE);
  // the English left in a language with its own script is not a translation
  const left = nine('Welcome'); left.ja = 'Welcome';
  assert.deepEqual((await publish(design('words-look', 'gids', left))).published.json.missing[0].missing, ['ja']);
  // a code or a number may stay as it is
  const code = Object.fromEntries(NINE.map((l) => [l, 'AC 8821']));
  assert.equal((await publish(design('code-look', 'gids', code))).published.status, 200);
  // a picture block with no picture
  const pic = design('words-look', 'gids');
  pic.modules.push({ id: 'pic-1', type: 'image', props: {}, layout: {} });
  assert.deepEqual((await publish(pic)).published.json.missing, [{ module: 'pic-1', type: 'image', prop: 'src', scene: '', missing: ['picture'] }]);
  // the words of a state
  const st = design('words-look', 'gids');
  st.scenes[2].overrides = { 'words-block': { props: { text: { en: 'Delayed', fr: 'Retardé' } } } };
  const sr = await publish(st);
  assert.equal(sr.published.status, 422);
  assert.equal(sr.published.json.missing[0].scene, st.scenes[2].id);
  // every word in all nine: published
  const all = design('words-look', 'gids');
  all.modules.push({ id: 'ad-1', type: 'advertisement', props: { headline: nine('Fly'), body: nine('Every day') }, layout: {} });
  const ok = await publish(all);
  assert.deepEqual(ok.saved.missing, []);
  assert.equal(ok.published.status, 200);
  // the Studio asks the same before it lets Publish be pressed
  const box = { NINE, Render: { WORD_PROPS: Render.WORD_PROPS } };
  vm.createContext(box);
  vm.runInContext(lift(STUDIO, 'missingWords') + '\nthis.missing = missingWords;', box);
  for (const doc of [design('a', 'gids', { en: 'Welcome', fr: 'Bienvenue' }), design('b', 'gids', 'Welcome'), design('c', 'gids', left), pic, st, all]) {
    const server = (await w.call('PUT', at('mirror'), { document: { ...doc, id: 'mirror' } }, admin)).json.missing;
    assert.deepEqual(JSON.parse(JSON.stringify(box.missing(Schema.normalizeDocument({ ...doc, id: 'mirror' })))), server, 'the Studio and the server agree');
  }
  assert.match(lift(STUDIO, 'publishReview'), /missing\.length \? 'Not yet: every word a passenger reads needs all nine languages/);
  assert.match(lift(STUDIO, 'publishReview'), /' disabled title="' \+ escapeHTML\(reason\)/, 'Publish is switched off with the reason');
  // one list of the words a passenger reads, in the renderer and the server
  assert.deepEqual(workerConst('STUDIO_WORD_PROPS'), JSON.parse(JSON.stringify(Render.WORD_PROPS)));
  // on a TV a word missing in the language on screen is not drawn; the editor shows what there is
  assert.equal(Render.wordsFor({ en: 'Welcome' }, { language: 'fr', strictWords: true }), '');
  assert.equal(Render.wordsFor({ en: 'Welcome' }, { language: 'fr' }), 'Welcome');
  assert.equal(Render.wordsFor('Welcome', { language: 'en', strictWords: true }), '', 'a one-language string never reaches a TV');
  assert.equal(Render.wordsFor(nine('Welcome'), { language: 'ar', strictWords: true }), 'Welcome ·ar');
  assert.match(PLAYER, /strictWords: liveDesign \? true : false,/);
});

test('the server knows the modules of the Studio, kind by kind', () => {
  const types = workerConst('STUDIO_MODULE_TYPES');
  for (const family of Object.keys(Schema.DISPLAY_FAMILIES)) {
    assert.deepEqual(types[family], Schema.MODULE_REGISTRY[family].map((m) => m.type), family);
  }
  const blocks = (Schema.BUILDING_BLOCKS || []).map((b) => b.type);
  assert.deepEqual(blocks.slice().sort(), ['box', 'clock', 'image', 'text']);
  assert.match(WORKER, /const STUDIO_BLOCK_TYPES = \["text", "box", "image", "clock"\];/);
  assert.deepEqual(workerConst('STUDIO_BOARD_FAMILY'), { fids: 'fids', gids: 'gids', bids: 'bids' });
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
  assert.equal(box.drift({ ...line, design: 'gate-look' }, 'GATE44'), '/studio/player.html?ap=YQM&screen=GATE44&design=gate-look');
  assert.equal(box.drift({ ...line, design: '<x>' }, 'GATE44'), '', 'not a design id: its board');
  // the player left a note: the same design on the same TV, a moment ago
  box.localStorage.setItem('oc_screen_design_off', JSON.stringify({ id: 'GATE44', design: 'gate-look', at: now - 60000 }));
  assert.equal(box.drift({ ...line, design: 'gate-look' }, 'GATE44'), '', 'it stays on its board');
  assert.equal(box.drift({ ...line, design: 'gate-look', gate: '5' }, 'GATE44'), '/gids.html?ap=YQM&screen=GATE44&gate=5', 'and still follows its line');
  assert.equal(box.drift({ ...line, design: 'new-look' }, 'GATE44'), '/studio/player.html?ap=YQM&screen=GATE44&design=new-look', 'another design is tried at once');
  box.localStorage.setItem('oc_screen_design_off', JSON.stringify({ id: 'GATE44', design: 'gate-look', at: now - 11 * 60000 }));
  assert.equal(box.drift({ ...line, design: 'gate-look' }, 'GATE44'), '/studio/player.html?ap=YQM&screen=GATE44&design=gate-look', 'ten minutes on, it tries again');
  assert.match(CORE, /var FIDS_SCREEN_DESIGN_OFF_MS = 600000;/);
  // the follow that runs this every 30 seconds keeps the TV's own choices before it leaves
  assert.match(lift(CORE, '_fidsScreenFollow'), /if \(to\) \{[^}]*_fidsScreenChoicesKeep\(doc\);\s*window\.location\.replace\(to\);/);
  // the pairing page and the tour send it the same way
  const pair = { ID: 'GATE44', localStorage: mem(), JSON, Date, Number };
  vm.createContext(pair);
  vm.runInContext(lift(SCREEN_PAGE, 'boardUrl') + '\nthis.url = boardUrl;', pair);
  assert.equal(pair.url({ ...line, design: 'gate-look' }), '/studio/player.html?ap=YQM&screen=GATE44&design=gate-look');
  assert.equal(pair.url(line), '/gids.html?ap=YQM&screen=GATE44&gate=4');
  pair.localStorage.setItem('oc_screen_design_off', JSON.stringify({ id: 'GATE44', design: 'gate-look', at: Date.now() }));
  assert.equal(pair.url({ ...line, design: 'gate-look' }), '/gids.html?ap=YQM&screen=GATE44&gate=4');
  assert.match(lift(ROTATE, 'checkHome'), /if \(typeof doc\.design === 'string' && \/\^\[A-Za-z0-9_-\]\{3,64\}\$\/\.test\(doc\.design\)\) \{\s*u = '\/studio\/player\.html\?ap=' \+ encodeURIComponent\(ap\) \+ '&screen=' \+ encodeURIComponent\(_homeScreen\) \+ '&design=' \+ encodeURIComponent\(doc\.design\);/);
});

// The Studio player as a TV runs it: its page's scripts in a window of
// their own, the server's answers handed in, the timers run by hand.
const PLAYER_FILES = ['board-strings.js', 'studio-airports.js', 'studio-data.js', 'studio-schema.js', 'shared-names.js', 'studio-render.js', 'studio-player.js'];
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
      const u = String(url).replace(/[?&]_oc=\d+$/, '');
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
// the server, answering the TV (a line that can be changed by hand)
function server(w, lines) {
  return async (u) => {
    assert.ok(u.startsWith(API + '/api/screens/') || u.startsWith(API + '/api/studio/live/') || u === API + '/api/dry-dock',
      'a TV asks only for its line, its design and the dock (never a paid route): ' + u);
    if (u.startsWith(API + '/api/screens/')) { const id = u.slice((API + '/api/screens/').length); return { status: 200, body: lines[id] || { claimed: false, id } }; }
    if (u === API + '/api/dry-dock') return { status: 200, body: lines.dock || { docked: [], auto: [] } };
    const r = await w.call('GET', u.slice(API.length));
    return { status: r.status, body: r.json };
  };
}
// the player asks synchronously-looking questions of a server that answers
// asynchronously: the answers are read ahead (prime) and handed over as asked
const answerFrom = (fn) => { const cache = new Map(); return Object.assign((u) => cache.get(u), { prime: async (us) => { for (const u of us) cache.set(u, await fn(u)); } }); };

test('a paired TV plays its published design, in its own languages, with the live rows of its gate; cleared, it goes back to its board', async () => {
  const w = await publishedWorld();
  const lines = { GATE44: { claimed: true, id: 'GATE44', name: 'Gate 4', airport: 'YQM', board: 'gids', gate: '4', belt: '', choices: { langs: ['fr', 'en'] }, design: 'gate-look' } };
  const answer = answerFrom(server(w, lines));
  await answer.prime([API + '/api/screens/GATE44', API + '/api/studio/live/YQM/gate-look', API + '/api/dry-dock']);
  // the rows as the router of the boards hands them over
  const row = (number, iata, name, city, code, gate) => ({ number, status: 'Expected', airline: { iata, name },
    departure: { gate, airline: { iata, name }, scheduledTime: { local: '2026-12-17 10:40-04:00' } }, arrival: { airport: { name: city, iata: code } } });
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
  assert.deepEqual(tv.went, ['/studio/player.html?ap=YQM&screen=GATE44&design=other-look']);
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

async function settings(who) {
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

test('Screens list: each TV line has a Design choice, Normal board or a published design that fits; Save sends it only when it changed', async () => {
  const ui = await settings('yqm.manager');
  // a TV that plays a design says so on its line
  await ui.until(() => ui.has('design-PLAY22') && /Winter gate/.test(ui.text('design-PLAY22')), 'the design named on the line');
  assert.equal(ui.text('design-PLAY22'), 'Plays the Studio design "Winter gate" instead of the normal board.');
  assert.ok(!ui.has('design-GATE44'), 'a TV on its normal board says nothing more');
  ui.click('choices-GATE44');
  await ui.until(() => ui.has('design-of-GATE44'), 'the Design choice');
  assert.deepEqual(ui.options('design-of-GATE44'), [['', 'Normal board'], ['gate-look', 'Winter gate (version 2)']], 'a published design for a gate screen only');
  assert.equal(ui.$('design-of-GATE44').value, '');
  assert.match(ui.text('choices-area-GATE44'), /a TV that cannot play it shows its normal board/);
  // a departures TV is offered the departures design
  ui.click('choices-HALL22');
  await ui.until(() => ui.has('design-of-HALL22'), 'the Design choice of the hall');
  assert.deepEqual(ui.options('design-of-HALL22'), [['', 'Normal board'], ['hall-look', 'Hall look (version 1)']]);
  // pick, save: the line as it is, with its design
  ui.pick('design-of-GATE44', 'gate-look');
  ui.click('save-choices-GATE44');
  await ui.line('choices-GATE44', /^Saved/);
  const first = ui.writes().pop();
  assert.deepEqual([first.method, first.path], ['PUT', '/api/screens/GATE44']);
  assert.equal(first.body.design, 'gate-look');
  assert.deepEqual(first.body.choices, { langs: ['fr', 'en'] }, 'its own choices go with it as they are');
  assert.equal(ui.screen('GATE44').design, 'gate-look');
  assert.deepEqual(ui.screen('GATE44').choices, { langs: ['fr', 'en'] });
  await ui.until(() => ui.has('design-GATE44'), 'the line to say it');
  // other choices saved alone leave the design out, and the server keeps it
  ui.pick('langs-main-GATE44', 'de');
  ui.click('save-choices-GATE44');
  await ui.until(() => ui.screen('GATE44').choices.langs[0] === 'de', 'the language saved');
  assert.equal('design' in ui.writes().pop().body, false, 'the design was not sent');
  assert.equal(ui.screen('GATE44').design, 'gate-look', 'and is kept');
  // back to the normal board
  ui.pick('design-of-GATE44', '');
  ui.click('save-choices-GATE44');
  await ui.until(() => ui.screen('GATE44').design === undefined, 'the design cleared');
  assert.equal(ui.writes().pop().body.design, null);
  assert.ok(!ui.has('design-GATE44'));
});

test('Screens list: the design a TV plays is picked in its list, and one the server refuses is not kept', async () => {
  const ui = await settings('admin');
  const index = JSON.parse(ui.kv.m.get('studio:index:YQM'));
  ui.click('choices-PLAY22');
  await ui.until(() => ui.has('design-of-PLAY22'), 'the Design choice');
  assert.equal(ui.$('design-of-PLAY22').value, 'gate-look');
  assert.equal(index.docs['gate-look'].published.version, 2);
  // the server keeps the rule: a design that is not published is refused
  ui.pick('design-of-PLAY22', 'draft-look');
  ui.click('save-choices-PLAY22');
  await ui.line('choices-PLAY22', /That design is not published for YQM/);
  assert.equal(ui.screen('PLAY22').design, 'gate-look', 'nothing changed');
});

// ═══ THE STUDIO ═══════════════════════════════════════════════════════════

test('the Studio saves for the airport, offers a design only in this browser once, and lists the real screens with their Design', () => {
  // the sign-in of the boards, loaded before the Studio
  assert.match(STUDIO_PAGE, /<script src="\.\.\/js\/auth\.js\?v=\d+"><\/script>\s*<script src="\.\.\/js\/studio\.js\?v=\d+"><\/script>/);
  assert.match(STUDIO_PAGE, /id="studioCloud"/);
  // the server, under the rights of the airport
  assert.match(lift(STUDIO, 'cloudSave'), /api\('PUT', '\/api\/studio\/designs\/' \+ encodeURIComponent\(iata\) \+ '\/' \+ encodeURIComponent\(model\.id\), \{ document: model \}\)/);
  assert.match(lift(STUDIO, 'cloudPublish'), /api\('POST', '\/api\/studio\/designs\/' \+ encodeURIComponent\(iata\) \+ '\/' \+ encodeURIComponent\(id\) \+ '\/publish'\)/);
  assert.match(lift(STUDIO, 'rollBack'), /'\/rollback', \{ version: version \}\)/);
  // the browser copy is a draft: a save there schedules one to the airport
  assert.match(lift(STUDIO, 'saveDraft'), /scheduleCloudSave\(\);/);
  assert.match(lift(STUDIO, 'scheduleCloudSave'), /if \(!cloud\.canChange\) return;/);
  // a design only here is offered once, with a Save to the airport button, and never removed
  const offer = lift(STUDIO, 'offerLocalOnce');
  assert.match(offer, /data-offer-save="/);
  assert.match(offer, />Save to the airport</);
  assert.match(offer, /localStorage\.setItem\(key, JSON\.stringify\(offered\.concat/);
  assert.match(offer, /Nothing is deleted/);
  assert.doesNotMatch(offer, /removeItem|saveDocuments|delete /);
  assert.match(lift(STUDIO, 'renderTemplateWorkspace'), /Only in this browser/);
  assert.match(lift(STUDIO, 'renderTemplateWorkspace'), /data-save-document=/);
  // pictures: to the media library, by their address
  assert.match(lift(STUDIO, 'uploadPicture'), /api\('POST', '\/api\/media-library\/upload\?category=airport-logo&label=' \+ encodeURIComponent\(label\), file, type\)/);
  assert.doesNotMatch(STUDIO, /readAsDataURL/, 'no picture is pasted into a design');
  // the Displays list is the real screens, and each has its Design
  const displays = lift(STUDIO, 'renderDisplaysWorkspace');
  assert.match(lift(STUDIO, 'loadScreensList'), /api\('GET', '\/api\/screens'\)/);
  assert.match(displays, /data-screen-design="/);
  assert.match(displays, /api\('PUT', '\/api\/screens\/' \+ encodeURIComponent\(screen\.code\), body\)/);
  assert.match(displays, /const body = \{ name: screen\.name, airport: screen\.airport, board: screen\.board, gate: screen\.gate, design: select\.value \|\| null \};/, 'belt and choices left out: the server keeps them');
  assert.doesNotMatch(STUDIO, /seedDisplays|orion_studio_displays/, 'no sample displays any more');
  const options = new Function('cloud', lift(STUDIO, 'designOptions') + '\nreturn designOptions;')({ docs: {
    'gate-look': { name: 'Winter gate', family: 'gids', published: { version: 2 } },
    'draft-look': { name: 'Draft', family: 'gids', published: null },
    'hall-look': { name: 'Hall', family: 'fids', published: { version: 1 } }
  } });
  assert.deepEqual(options('gids', ''), [['', 'Normal board'], ['gate-look', 'Winter gate (v2)']]);
  assert.deepEqual(options('gids', 'gone-look'), [['', 'Normal board'], ['gate-look', 'Winter gate (v2)'], ['gone-look', 'A design not published any more']]);
  // the player of a staff preview stays (?doc=), and the old local displays address is gone
  assert.match(PLAYER, /const directDocumentId = params\.get\('doc'\) \|\| '';/);
  assert.doesNotMatch(PLAYER, /params\.get\('display'\)|DISPLAYS_KEY/);
  // a word typed in one language at a time, the nine shown beside it
  const field = new Function('Schema', 'escapeHTML', 'previewLanguage', lift(STUDIO, 'wordIn') + lift(STUDIO, 'wordField') + '\nreturn wordField;')(Schema, Render.escapeHTML, 'ar');
  const html = field({ props: { headline: { en: 'Fly', ar: 'سافر' } } }, 'headline', 'Headline', false, '', false);
  assert.match(html, /lang="ar" dir="rtl"/);
  assert.match(html, /value="سافر"/);
  assert.equal((html.match(/data-word-lang="/g) || []).length, 9);
  assert.equal((html.match(/is-done/g) || []).length, 2);
  // an older design's one-language string becomes the words of its main language
  const maps = new Function('Render', lift(STUDIO, 'wordsToMaps') + '\nreturn wordsToMaps;')(Render);
  const old = maps({ languages: { primary: 'fr' }, modules: [{ id: 'm1', type: 'text', props: { text: 'Bonjour', size: 3 } }], scenes: [{ id: 's1', overrides: { m1: { props: { text: 'Retard' } } } }] });
  assert.deepEqual(old.modules[0].props.text, { fr: 'Bonjour' });
  assert.deepEqual(old.scenes[0].overrides.m1.props.text, { fr: 'Retard' });
});

test('the Template Designer is left as it is', () => {
  assert.ok(fs.existsSync(path.join(ROOT, 'fids-current', 'designer.html')));
  assert.ok(fs.existsSync(path.join(ROOT, 'fids-current', 'js', 'designer.js')));
  assert.match(PAGE, /tool\('open-designer', 'Template Designer'/);
});
