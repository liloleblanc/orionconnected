// ═══════════════════════════════════════════════════════════════════════════
// A FONT CHOSEN ON THE SETTINGS PAGE IS ON EVERY BOARD OF THE AIRPORT
//
// The font of an airport is in its record (font). A design of the Studio can
// be a board of the airport (boardDesigns in the same record), and a design
// with letters of its own (changes.font) is laid over the record by
// js/board-design.js: a font chosen on the settings page then changed every
// screen but that one, and nobody was told. The latest choice wins now:
//
//   the save     of one airport (PUT /api/airport-config/{AP}) with a font,
//                also the one its record has already, and the same font at
//                many airports (POST /api/bulk-font), take the font out of
//                the designs that are boards of the airport: a new version of
//                each, the saved copy too, and nothing else of them
//   afterwards   letters published in the Studio win again, and so does an
//                earlier version, until the next choice on the settings page
//   not touched  a design that only a TV has on its line; any design by a
//                save with no font in it
//   a failure    never keeps the font from being saved, and is told
//   the undo     of the change of many airports gives the designs their font
//                back, while nobody chose or published anything since
//
// The real worker over a store in memory, the real board file in a stubbed
// window; nothing leaves this process, passwords are made at run time.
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
const BOARD = read('fids-current', 'js', 'board-design.js');
const STRINGS = read('fids-current', 'js', 'board-strings.js');
const SETTINGS = read('settings-site', 'public', 'settings.js');
const PASS = crypto.randomBytes(12).toString('hex');
const clone = (v) => JSON.parse(JSON.stringify(v));

const realFetch = globalThis.fetch;
test.before(() => { globalThis.fetch = async (u) => { throw new Error('no network in this test: ' + String(u).slice(0, 60)); }; });
test.after(() => { globalThis.fetch = realFetch; });

// ═══ THE SERVER, OVER A STORE IN MEMORY ═══════════════════════════════════

// refuse(key) may answer an Error, thrown in place of the write. With `rate`,
// a second write to a key inside a second is refused, as Cloudflare does.
function fakeKv() {
  const m = new Map(), last = new Map();
  const kv = {
    m, writes: [], rate: false, refuse: null, onGet: null, flying: 0, most: 0,
    async during(f) { kv.flying++; kv.most = Math.max(kv.most, kv.flying); await new Promise((r) => setImmediate(r)); try { return f(); } finally { kv.flying--; } },
    async get(k, o) {
      const v = await kv.during(() => (m.has(k) ? m.get(k) : null));
      if (kv.onGet) await kv.onGet(k);
      return v !== null && (o === 'json' || (o && o.type === 'json')) ? JSON.parse(v) : v;
    },
    put: (k, v) => kv.during(() => {
      const no = kv.refuse && kv.refuse(k);
      if (no) throw no;
      if (kv.rate && last.has(k) && Date.now() - last.get(k) < 1000) throw new Error('KV PUT failed: 429 Too Many Requests');
      last.set(k, Date.now()); kv.writes.push(k); m.set(k, String(v));
    }),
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
const PEOPLE = { admin: ['admin'], yqm: ['operator', ['YQM']], yhz: ['operator', ['YHZ']], wall: ['viewer'] };

async function world() {
  const mod = await import(WORKER_PATH);
  const kv = fakeKv();
  const env = { FIDS_USERS: kv, JWT_SECRET: crypto.randomBytes(24).toString('hex') };
  for (const [n, [role, airports]] of Object.entries(PEOPLE)) kv.m.set('user:' + n, JSON.stringify(account(role, airports)));
  kv.m.set('screens', JSON.stringify({ v: 1, screens: {} }));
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
  const w = { kv, call, token, stored: (key) => (kv.m.has(key) ? JSON.parse(kv.m.get(key)) : null) };
  w.admin = await token('admin');
  w.kept = (kind, id, ap) => w.stored('studio:' + kind + ':' + (ap || 'YQM') + ':' + id);
  w.listed = (id, ap) => w.stored('studio:index:' + (ap || 'YQM')).docs[id];
  w.record = (ap) => w.stored('airport:' + (ap || 'YQM'));
  w.save = (body, who, ap) => w.token(who || 'admin').then((t) => call('PUT', '/api/airport-config/' + (ap || 'YQM'), body, t));
  w.bulk = (font, airports) => call('POST', '/api/bulk-font', { font, airports: airports || ['YQM'] }, w.admin);
  w.undo = (id) => call('POST', '/api/bulk-font/undo', { id }, w.admin);
  w.publish = async (doc, ap) => {
    const r = await call('POST', at(doc.id, ap) + '/publish', { document: doc }, w.admin);
    assert.equal(r.status, 200, doc.id + ' is published: ' + JSON.stringify(r.json));
    return r.json;
  };
  w.board = async (id, ap) => { const r = await call('POST', at(id, ap) + '/main', { on: true }, w.admin); assert.equal(r.status, 200, JSON.stringify(r.json)); };
  // what anyone reads, as a board does
  w.live = async (id, ap) => (await call('GET', '/api/studio/live/' + (ap || 'YQM') + '/' + id)).json;
  return w;
}

const DOC = (id, family, changes, modules) => ({ schema: 'orion.airport-display-studio', schemaVersion: 1, id, name: 'Look ' + id, family, base: 'board', changes: { v: 1, ...changes }, modules: modules || [] });
const at = (id, ap) => '/api/studio/designs/' + (ap || 'YQM') + '/' + id;
const PINNED = 'ac-nord-display-bold';
const LIST = DOC('flight-list', 'fids', { font: PINNED, rowSize: 'large', band: '#a52a2a', logo: { size: 'large' }, hideDate: true },
  [{ id: 'my-clock', type: 'clock', place: 'left', props: { color: '#ffffff' } }]);
const GATE = DOC('gate-look', 'gids', { font: 'cabinet-bold', hideClock: true });
const BELT = DOC('belt-look', 'bids', { font: 'cabinet-bold', corners: 'square' });

// Moncton as it was found: a font in the record, and a flight list with
// letters of its own that is the board of the airport
async function moncton(more) {
  const w = await world();
  assert.equal((await w.save({ displayName: 'Moncton', theme: 'mist', font: 'bricolage' })).status, 200);
  for (const d of [LIST].concat(more || [])) { await w.publish(d); await w.board(d.id); }
  w.kv.writes.length = 0;
  // (the times of the store are in milliseconds: what comes next is later)
  await new Promise((r) => setTimeout(r, 5));
  return w;
}
const withoutFont = (changes) => { const c = clone(changes); delete c.font; return c; };

// ═══ THE BOARD ITSELF ═════════════════════════════════════════════════════

// js/board-design.js in a window that shows this airport on this kind of
// board, with the record and the designs of the store: the font it draws.
async function drawn(w, family, ap) {
  ap = ap || 'YQM';
  const el = () => ({ style: { setProperty() {}, removeProperty() {} }, children: [], value: ap, setAttribute() {}, getAttribute: () => null, removeAttribute() {}, appendChild(c) { return c; }, insertBefore(c) { return c; }, removeChild(c) { return c; }, querySelector: () => null, querySelectorAll: () => [], getBoundingClientRect: () => ({ width: 0, height: 0, left: 0, top: 0 }), classList: { add() {}, remove() {}, toggle() {}, contains: () => false } });
  const listeners = {}, kept = {}, sel = el();
  const win = {
    document: { hidden: false, readyState: 'complete', documentElement: el(), body: el(), head: el(), getElementById: (id) => (id === 'apSel' ? sel : null), querySelector: () => null, querySelectorAll: () => [], createElement: el, addEventListener() {} },
    innerWidth: 1920, innerHeight: 1080, location: { search: '?ap=' + ap, pathname: '/' + family + '.html', origin: 'http://127.0.0.1', href: 'http://127.0.0.1/' + family + '.html?ap=' + ap },
    localStorage: { getItem: (k) => (k in kept ? kept[k] : null), setItem: (k, v) => { kept[k] = String(v); }, removeItem: (k) => { delete kept[k]; } },
    addEventListener(t, f) { (listeners[t] = listeners[t] || []).push(f); }, removeEventListener() {}, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {},
    URLSearchParams, URL, JSON, Promise, Object, Array, String, Number, Math, Date, RegExp, Error, console, AbortController: class { constructor() { this.signal = {}; } abort() {} }, Response: class {},
    fetch: async (u) => { const p = new URL(String(u)); const r = await w.call('GET', p.pathname + p.search); return { status: r.status, ok: r.status === 200, json: async () => r.json }; }
  };
  win.window = win; win.self = win;
  vm.createContext(win);
  vm.runInContext(STRINGS + '\nvar _airportConfigCache = {}; var FIDS_API_BASE = "https://fids-proxy.test"; function applyAirportConfigToBoard() {}', win);
  vm.runInContext(BOARD, win);
  const rec = (await w.call('GET', '/api/airport-config/' + ap)).json;
  vm.runInContext('_airportConfigCache.' + ap + ' = ' + JSON.stringify(rec) + ';', win);
  (listeners['fids-airport-config-ready'] || []).forEach((f) => f({ detail: { code: ap, config: rec } }));
  for (let i = 0; i < 60; i++) await new Promise((r) => setImmediate(r));
  return { font: win.boardDesign.cfg(ap, rec).font || '', check: (doc) => win.boardDesign.check(family, doc) };
}

// ═══ ONE AIRPORT ══════════════════════════════════════════════════════════

test('one airport: another font takes the font out of its board design, and out of nothing else; the board draws the choice', async () => {
  const w = await moncton();
  assert.equal((await drawn(w, 'fids')).font, PINNED, 'the fault: the design wins over the record');
  assert.equal((await drawn(w, 'gids')).font, 'bricolage', 'and only on that board');
  const live = w.kept('live', 'flight-list'), saved = w.kept('doc', 'flight-list'), was = w.record();
  const r = await w.save({ font: 'cabinet-bold' }, 'yqm');
  assert.equal(r.status, 200, JSON.stringify(r.json));
  // the record, as the settings page reads it back
  assert.equal(r.json.success, true); assert.equal(r.json.config.font, 'cabinet-bold');
  assert.equal(w.record().font, 'cabinet-bold');
  assert.deepEqual(w.record().boardDesigns, { fids: 'flight-list' }, 'the design is the board still');
  assert.equal(w.record().theme, 'mist');
  assert.deepEqual(r.json.designFonts, { cleared: [{ board: 'fids', id: 'flight-list', font: PINNED, version: 2 }], failed: [] });
  assert.equal(r.json.warning, undefined);
  assert.doesNotMatch(JSON.stringify(r.json), /updatedBy|"admin"/, 'a Manager is told no names');
  // what is live: a new version, byte for byte but for the font
  const now = w.kept('live', 'flight-list');
  assert.equal(now.version, 2);
  assert.equal(JSON.stringify(now.document.changes), JSON.stringify(withoutFont(live.document.changes)));
  const rest = (d) => { const c = clone(d); delete c.changes; delete c.updatedAt; return JSON.stringify(c); };
  assert.equal(rest(now.document), rest(live.document), 'its pieces, name and the rest too');
  // the saved copy
  const copy = w.kept('doc', 'flight-list');
  assert.equal(JSON.stringify(copy.changes), JSON.stringify(withoutFont(saved.changes)));
  assert.equal(rest(copy), rest(saved));
  // the list of the Studio: this version, and nothing left to send
  const entry = w.listed('flight-list');
  assert.deepEqual(entry.published, { version: 2, publishedAt: now.publishedAt });
  assert.equal(entry.updatedAt, now.publishedAt); assert.equal(entry.name, 'Look flight-list'); assert.equal(entry.updatedBy, 'yqm');
  // each key once, the record last: its new time tells the boards of both
  assert.deepEqual(w.kv.writes, ['studio:doc:YQM:flight-list', 'studio:live:YQM:flight-list', 'studio:hist:YQM:flight-list', 'studio:index:YQM', 'airport:YQM']);
  assert.ok(w.record().updatedAt >= now.publishedAt && w.record().updatedAt > was.updatedAt);
  for (const f of ['fids', 'gids', 'bids']) assert.equal((await drawn(w, f)).font, 'cabinet-bold', f);
});

test('every kind of board, and the Default font as well; a choice again finds nothing to take', async () => {
  const w = await moncton([GATE, BELT]);
  const r = await w.save({ font: '' });
  assert.deepEqual(r.json.designFonts.cleared.map((d) => [d.board, d.id, d.font]), [['fids', 'flight-list', PINNED], ['gids', 'gate-look', 'cabinet-bold'], ['bids', 'belt-look', 'cabinet-bold']]);
  assert.equal(w.kv.writes.filter((k) => k === 'studio:index:YQM').length, 1, 'the list is written once for the three');
  for (const f of ['fids', 'gids', 'bids']) assert.equal((await drawn(w, f)).font, '', f + ' has the font of every day');
  w.kv.writes.length = 0;
  const again = await w.save({ font: 'possibility' });
  assert.equal(again.json.designFonts, undefined);
  assert.deepEqual(w.kv.writes, ['airport:YQM']);
});

test('a font the record has already is a choice as well: chosen before, by default, or before letters sent from the Studio', async () => {
  // as an airport was left: the font was saved while the design kept its own
  const w = await moncton();
  w.kv.m.set('airport:YQM', JSON.stringify({ ...w.record(), font: 'orion-nord' }));
  assert.equal((await drawn(w, 'fids')).font, PINNED, 'the fault');
  let r = await w.save({ font: 'orion-nord' }, 'yqm');
  assert.deepEqual(r.json.designFonts, { cleared: [{ board: 'fids', id: 'flight-list', font: PINNED, version: 2 }], failed: [] });
  assert.equal((await drawn(w, 'fids')).font, 'orion-nord');
  assert.equal(w.kept('live', 'flight-list').document.changes.band, LIST.changes.band, 'nothing else of it');
  // letters sent from the Studio since, and the font shown in the settings again
  await w.publish(LIST);
  assert.equal((await drawn(w, 'fids')).font, PINNED);
  await w.save({ font: 'orion-nord' });
  assert.equal((await drawn(w, 'fids')).font, 'orion-nord');
  // no font in the record: the usual one, by its name or as none
  for (const [id, font] of [['one', 'orion-nord'], ['two', ''], ['three', null]]) {
    w.kv.m.delete('airport:YHZ');
    await w.publish(DOC(id, 'fids', { font: PINNED }), 'YHZ'); await w.board(id, 'YHZ');
    r = await w.save({ font }, 'admin', 'YHZ');
    assert.equal(r.json.designFonts.cleared.length, 1, id);
    assert.equal((await drawn(w, 'fids', 'YHZ')).font, font || '', id);
  }
});

test('a save with no font in it does not touch the design; nor does one that is refused', async () => {
  const w = await moncton();
  const all = () => [...w.kv.m].filter(([k]) => /^studio:\w+:YQM/.test(k)).map(String).join('\n'), before = all();
  const same = () => assert.ok(all() === before, 'the design is as it was');
  for (const body of [{ theme: 'tus-teal' }, { theme: 'mist', logoSize: 'large' }, { displayName: 'YQM' }]) {
    const r = await w.save(body);
    assert.equal(r.status, 200); assert.equal(r.json.designFonts, undefined, JSON.stringify(body)); same();
  }
  // refused: nothing at all is written
  w.kv.writes.length = 0;
  assert.equal((await w.save({ font: 'comic-sans' })).status, 400);
  assert.equal((await w.save({ font: 'cabinet', logo: { url: 'https://elsewhere.invalid/x.png' } })).status, 400);
  for (const who of ['yhz', 'wall']) assert.equal((await w.save({ font: 'cabinet' }, who)).status, 403, who);
  assert.equal((await w.call('PUT', '/api/airport-config/YQM', { font: 'cabinet' })).status, 401);
  assert.deepEqual(w.kv.writes, []);
  same();
});

test('a design that is only on the line of a TV keeps its font, with one airport and with many', async () => {
  const w = await moncton();
  const tv = DOC('tv-look', 'fids', { font: 'cabinet-black', band: '#123456' });
  await w.publish(tv);
  w.kv.m.set('screens', JSON.stringify({ v: 1, screens: { HALL22: { name: 'Hall', airport: 'YQM', board: 'fids', gate: '', design: 'tv-look' } } }));
  const all = () => ['doc', 'live', 'hist'].map((k) => w.kv.m.get('studio:' + k + ':YQM:tv-look')).concat(JSON.stringify(w.listed('tv-look')), w.kv.m.get('screens')).join('\n');
  const was = all();
  assert.equal((await w.save({ font: 'cabinet-bold' })).status, 200);
  assert.equal((await w.bulk('possibility')).json.success, true);
  assert.equal(all(), was);
  assert.equal(w.kept('live', 'flight-list').document.changes.font, undefined, 'the board design lost its own');
});

test('a design with nothing but a font is the board of every day after it, and still a good design', async () => {
  const w = await world();
  for (const [id, family] of [['only-fids', 'fids'], ['only-gids', 'gids'], ['only-bids', 'bids']]) { await w.publish(DOC(id, family, { font: PINNED })); await w.board(id); }
  const r = await w.save({ font: 'cabinet-bold' });
  assert.equal(r.json.designFonts.cleared.length, 3);
  for (const [id, family] of [['only-fids', 'fids'], ['only-gids', 'gids'], ['only-bids', 'bids']]) {
    const doc = (await w.live(id)).document;
    assert.deepEqual(doc.changes, { v: 1 }, id);
    const b = await drawn(w, family);
    assert.ok(b.check(doc).design, 'the board takes it: ' + JSON.stringify(b.check(doc)));
    assert.equal(b.font, 'cabinet-bold');
    // and so does the server: the saved copy is published again as it is
    assert.equal((await w.call('POST', at(id) + '/publish', undefined, w.admin)).status, 200, id);
  }
});

test('what was changed in the Studio and not sent yet stays, and is still said to be not sent; a font not sent goes too', async () => {
  const w = await moncton();
  // saved after it was sent: another band and another name, and other letters
  const draft = { ...LIST, name: 'Winter list', changes: { ...LIST.changes, band: '#14665a', font: 'cabinet-black' } };
  await new Promise((r) => setTimeout(r, 5));
  assert.equal((await w.call('PUT', at('flight-list'), { document: draft }, w.admin)).status, 200);
  const synced = w.listed('flight-list').updatedAt;
  await w.save({ font: 'cabinet-bold' });
  const saved = w.kept('doc', 'flight-list'), live = w.kept('live', 'flight-list'), entry = w.listed('flight-list');
  assert.equal(saved.name, 'Winter list'); assert.equal(saved.changes.band, '#14665a'); assert.equal(saved.changes.font, undefined);
  assert.equal(live.document.changes.band, '#a52a2a', 'not sent by this'); assert.equal(live.document.name, 'Look flight-list');
  assert.equal(entry.name, 'Winter list'); assert.equal(entry.published.version, 2);
  assert.ok(entry.updatedAt > entry.published.publishedAt, 'the Studio says that the website shows the older version');
  assert.ok(entry.updatedAt > synced, 'and a browser that had it open takes this copy');
  // letters picked before the choice on the settings page and never sent:
  // sending the rest later does not bring them back
  const only = { ...draft, changes: { ...withoutFont(draft.changes), font: 'cabinet-black' } };
  assert.equal((await w.call('PUT', at('flight-list'), { document: only }, w.admin)).status, 200);
  const r = await w.save({ font: 'possibility' });
  assert.deepEqual(r.json.designFonts, { cleared: [{ board: 'fids', id: 'flight-list', font: 'cabinet-black', version: null }], failed: [] });
  assert.equal(w.kept('live', 'flight-list').version, 2, 'what is live had none: no new version');
  assert.equal((await w.call('POST', at('flight-list') + '/publish', undefined, w.admin)).status, 200);
  assert.equal(w.kept('live', 'flight-list').document.changes.band, '#14665a');
  assert.equal((await drawn(w, 'fids')).font, 'possibility');
});

test('letters published in the Studio afterwards win again, and an earlier version can be put back; the next choice wins over both', async () => {
  const w = await moncton();
  await w.save({ font: 'cabinet-bold' });
  assert.equal((await drawn(w, 'fids')).font, 'cabinet-bold');
  // letters of its own again, sent from the Studio
  assert.equal((await w.publish({ ...LIST, changes: { ...LIST.changes, font: 'possibility' } })).version, 3);
  assert.equal((await drawn(w, 'fids')).font, 'possibility');
  assert.equal((await drawn(w, 'gids')).font, 'cabinet-bold');
  await w.save({ font: 'orion-nord' });
  assert.equal((await drawn(w, 'fids')).font, 'orion-nord');
  // Earlier versions: all of them are there, and the first one comes back whole
  const got = await w.call('GET', at('flight-list'), undefined, w.admin);
  assert.deepEqual(got.json.versions.map((v) => v.version), [4, 3, 2, 1]);
  const back = await w.call('POST', at('flight-list') + '/rollback', { version: 1 }, w.admin);
  assert.equal(back.status, 200, JSON.stringify(back.json)); assert.equal(back.json.version, 5);
  assert.deepEqual(w.kept('live', 'flight-list').document.changes, w.kept('hist', 'flight-list').versions.find((v) => v.version === 1).document.changes);
  assert.equal((await drawn(w, 'fids')).font, PINNED);
  await w.save({ font: 'cabinet' });
  assert.equal((await drawn(w, 'fids')).font, 'cabinet');
});

test('the version with the font is kept to go back to, even when the list of versions had lost it', async () => {
  const w = await moncton();
  w.kv.m.delete('studio:hist:YQM:flight-list');
  await w.save({ font: 'cabinet-bold' });
  assert.deepEqual(w.kept('hist', 'flight-list').versions.map((v) => [v.version, v.document.changes.font]), [[2, undefined], [1, PINNED]]);
});

// ═══ MANY AIRPORTS ════════════════════════════════════════════════════════

test('many airports: the designs lose their font, also where the record had the chosen font already', async () => {
  const w = await moncton([GATE]);
  await w.publish(DOC('hfx', 'fids', { font: 'cabinet-black', band: '#123456' }), 'YHZ'); await w.board('hfx', 'YHZ');
  w.kv.writes.length = 0;
  // the record of Moncton has this font: only its designs stand in the way
  const r = await w.bulk('bricolage', ['YQM', 'YHZ', 'YFC']);
  assert.equal(r.status, 200); assert.equal(r.json.success, true, JSON.stringify(r.json));
  assert.equal(r.json.changed, 3); assert.equal(r.json.failed, 0);
  const by = Object.fromEntries(r.json.results.map((x) => [x.code, x]));
  assert.equal(by.YQM.from, 'bricolage'); assert.equal(by.YQM.to, 'bricolage');
  assert.deepEqual(by.YQM.designs, { cleared: [{ board: 'fids', id: 'flight-list', font: PINNED, version: 2 }, { board: 'gids', id: 'gate-look', font: 'cabinet-bold', version: 2 }], failed: [] });
  assert.equal(by.YHZ.designs.cleared.length, 1);
  assert.equal('designs' in by.YFC, false, 'an airport with no board design is answered as before');
  assert.equal(w.kept('live', 'hfx', 'YHZ').document.changes.band, '#123456');
  for (const [f, ap] of [['fids', 'YQM'], ['gids', 'YQM'], ['fids', 'YHZ']]) assert.equal((await drawn(w, f, ap)).font, 'bricolage', ap + ' ' + f);
  // the undo record before anything, and no key twice
  assert.equal(w.kv.writes[0], 'font-bulk-last');
  assert.equal(new Set(w.kv.writes).size, w.kv.writes.length, w.kv.writes.join(', '));
  for (const ap of ['YQM', 'YHZ']) assert.ok(w.kv.writes.indexOf('airport:' + ap) > w.kv.writes.indexOf('studio:index:' + ap), ap + ': the record after its designs');
});

test('many airports with designs: never more than eight reads or writes at once', async () => {
  const w = await world();
  const codes = ['AAA', 'BBB', 'CCC', 'DDD', 'EEE', 'FFF', 'GGG', 'HHH', 'JJJ', 'KKK', 'LLL', 'MMM'];
  for (const ap of codes) for (const d of [LIST, GATE, BELT]) { await w.publish(d, ap); await w.board(d.id, ap); }
  w.kv.most = 0;
  const r = await w.bulk('possibility', codes);
  assert.equal(r.json.success, true);
  assert.ok(r.json.results.every((x) => x.designs.cleared.length === 3));
  assert.ok(w.kv.most > 1 && w.kv.most <= 8, w.kv.most + ' at once');
});

// ═══ WHEN THE STORE FAILS ═════════════════════════════════════════════════

// what the settings page makes of an answer (settings.js fontResults)
const fontResults = (() => {
  const from = SETTINGS.indexOf('  function fontResults(a, font, codes) {');
  assert.ok(from > 0, 'the settings page reads the answer with fontResults');
  return new Function('serverReason', 'tidy', 'say', SETTINGS.slice(from, SETTINGS.indexOf('\n  }\n', from) + 4) + '\nreturn fontResults;')((s) => s, (s) => String(s || '').trim(), (s) => s);
})();

test('a design that cannot be changed: the font is saved all the same, and it is told', async () => {
  const quiet = console.warn; console.warn = () => {};
  try {
    const w = await moncton([GATE]);
    await w.publish(DOC('hfx', 'fids', { font: PINNED }), 'YHZ'); await w.board('hfx', 'YHZ');
    w.kv.refuse = (k) => (k === 'studio:live:YQM:flight-list' ? new Error('storage is down') : null);
    const one = await w.save({ font: 'cabinet-bold' });
    assert.equal(one.status, 200); assert.equal(one.json.config.font, 'cabinet-bold');
    assert.equal(w.record().font, 'cabinet-bold', 'the font is saved');
    assert.deepEqual(one.json.designFonts.failed, [{ board: 'fids', id: 'flight-list', error: 'storage is down' }]);
    assert.deepEqual(one.json.designFonts.cleared.map((d) => d.id), ['gate-look'], 'the other design is done');
    assert.match(one.json.warning, /the font is saved, but a Studio design keeps its own/);
    assert.equal(w.kept('live', 'flight-list').document.changes.font, PINNED);
    // many: the airport is named with the reason, the others are changed
    const many = await w.bulk('possibility', ['YQM', 'YHZ']);
    assert.equal(many.status, 200); assert.equal(many.json.success, false); assert.equal(many.json.failed, 1); assert.equal(many.json.changed, 1);
    const yqm = many.json.results.find((x) => x.code === 'YQM');
    assert.equal(yqm.ok, false); assert.equal(yqm.saved, true); assert.equal(yqm.to, 'possibility');
    assert.equal(w.record().font, 'possibility'); assert.equal(w.record('YHZ').font, 'possibility');
    const page = fontResults(many.json, 'possibility', ['YQM', 'YHZ']);
    assert.deepEqual(page.changed, ['YHZ']);
    assert.deepEqual(page.failed.map((f) => [f.code, f.why()]), [['YQM', 'the font is saved, but a Studio design keeps its own']], 'the whole sentence, on the settings page');
    // Try again on that page: the same font, for that airport
    w.kv.refuse = null;
    const again = await w.bulk('possibility', ['YQM']);
    assert.equal(again.json.success, true);
    assert.equal((await drawn(w, 'fids')).font, 'possibility');
    // a list of designs that does not read is never written over
    await w.publish(LIST);
    w.kv.m.set('studio:index:YQM', '{nope');
    const bad = await w.save({ font: 'cabinet' });
    assert.equal(bad.status, 200); assert.equal(w.record().font, 'cabinet'); assert.match(bad.json.designFonts.failed[0].error, /unreadable/);
    assert.equal(w.kv.m.get('studio:index:YQM'), '{nope'); assert.equal(w.kept('live', 'flight-list').document.changes.font, PINNED);
  } finally { console.warn = quiet; }
});

test('a version that could not be listed is live all the same, and its number is never given again', async () => {
  const quiet = console.warn; console.warn = () => {};
  try {
    for (const publish of [(w) => w.publish({ ...LIST, changes: { v: 1, band: '#14665a' } }), async (w) => (await w.call('POST', at('flight-list') + '/publish', undefined, w.admin)).json, async (w) => (await w.call('POST', at('flight-list') + '/rollback', { version: 1 }, w.admin)).json]) {
      const w = await moncton();
      w.kv.refuse = (k) => (k === 'studio:index:YQM' ? new Error('storage is down') : null);
      const r = await w.save({ font: 'cabinet-bold' });
      assert.equal(r.json.designFonts.cleared[0].incomplete, true); assert.deepEqual(r.json.designFonts.failed, []);
      assert.equal((await drawn(w, 'fids')).font, 'cabinet-bold');
      w.kv.refuse = null;
      // a board that plays version 2 asks with that number: another design under it would never be shown
      assert.equal(w.kept('live', 'flight-list').version, 2); assert.equal(w.listed('flight-list').published.version, 1);
      assert.equal((await publish(w)).version, 3);
      assert.equal(w.listed('flight-list').published.version, 3);
    }
  } finally { console.warn = quiet; }
});

// ═══ TWO PEOPLE AT ONCE ═══════════════════════════════════════════════════

// The store takes one write a second to a key, and refuses the second: that
// is how the worker learns that somebody saved the same thing in between.
test('somebody publishes the design, saves another design, or corrects a gate in the same moment: none of it is lost', async () => {
  const w = await moncton();
  const yqm = await w.token('yqm');
  w.kv.rate = true;
  const pause = () => new Promise((r) => setTimeout(r, 1050));
  await pause();
  // between the reading of the design and its writing, another band is sent
  let between = async () => { await w.publish({ ...LIST, changes: { ...LIST.changes, band: '#14665a' } }); };
  w.kv.onGet = async (k) => { if (between && k === 'studio:doc:YQM:flight-list') { const f = between; between = null; await f(); } };
  let r = await w.save({ font: 'cabinet-bold' });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual(r.json.designFonts.failed, []);
  let live = w.kept('live', 'flight-list');
  assert.equal(live.document.changes.band, '#14665a', 'their band'); assert.equal(live.document.changes.font, undefined, 'and the font chosen');
  assert.equal(live.version, 3); assert.equal(w.kept('doc', 'flight-list').changes.band, '#14665a');
  assert.deepEqual(w.kept('hist', 'flight-list').versions.map((v) => v.version), [3, 2, 1]);
  assert.equal(w.record().font, 'cabinet-bold');

  // a new design is saved while the list of designs is being written, and a
  // gate is corrected in the record
  await w.publish({ ...LIST, changes: { ...LIST.changes, font: 'possibility' } });
  await pause();
  let reads = 0;
  w.kv.onGet = async (k) => {
    if (k !== 'studio:index:YQM' || ++reads !== 2) return;
    assert.equal((await w.call('PUT', at('new-look'), { document: DOC('new-look', 'gids', { font: 'cabinet' }) }, w.admin)).status, 200);
    const fix = await w.call('PUT', '/api/airport-ops/YQM/fixes', { flight: 'AC8888', sched: Date.now() + 2 * 3600e3, gate: '4', tz: 'America/Moncton' }, yqm);
    assert.equal(fix.status, 200, JSON.stringify(fix.json));
  };
  r = await w.save({ theme: 'tus-teal', font: 'orion-nord' });
  w.kv.onGet = null;
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(w.listed('new-look').name, 'Look new-look', 'their new design is in the list');
  assert.equal(w.listed('flight-list').published.version, 5);
  assert.deepEqual(Object.values(w.record().ops.fixes).map((f) => f.gate), ['4'], 'the gate correction is there');
  assert.equal(w.record().font, 'orion-nord'); assert.equal(w.record().theme, 'tus-teal');

  // the letters were taken off in the Studio and that is sent just now, only
  // what is live being written: it stays as it was sent
  await w.publish(LIST);
  await pause();
  assert.equal((await w.call('PUT', at('flight-list'), { document: { ...LIST, changes: { v: 1, band: '#1a5c8a' } } }, w.admin)).status, 200);
  await pause();
  between = async () => { assert.equal((await w.call('POST', at('flight-list') + '/publish', undefined, w.admin)).status, 200); };
  w.kv.onGet = async (k) => { if (between && k === 'studio:doc:YQM:flight-list') { const f = between; between = null; await f(); } };
  r = await w.save({ font: 'cabinet-black' });
  assert.equal(r.status, 200, JSON.stringify(r.json)); assert.equal(w.record().font, 'cabinet-black');
  w.kv.onGet = null;
  live = w.kept('live', 'flight-list');
  assert.deepEqual(live.document.changes, { v: 1, band: '#1a5c8a' }); assert.equal(live.version, w.listed('flight-list').published.version);

  // many airports: the record is written in the same second by somebody else
  await pause();
  let first = true;
  w.kv.onGet = async (k) => { if (k === 'airport:YQM' && first) { first = false; assert.equal((await w.save({ theme: 'mist' }, 'yqm')).status, 200); } };
  r = await w.bulk('cabinet');
  w.kv.onGet = null;
  assert.equal(r.json.success, true, JSON.stringify(r.json));
  assert.equal(w.record().font, 'cabinet'); assert.equal(w.record().theme, 'mist', 'the look they saved is there');
});

// ═══ THE UNDO OF MANY AIRPORTS ════════════════════════════════════════════

test('the undo gives the design its font back with the font of the airport, everything else as it was', async () => {
  for (const font of ['possibility', 'bricolage']) {   // another font, and the one the record had
    const w = await moncton([GATE]);
    const live = w.kept('live', 'flight-list').document.changes, saved = w.kept('doc', 'flight-list').changes;
    const did = await w.bulk(font);
    assert.equal((await drawn(w, 'fids')).font, font);
    assert.equal(JSON.stringify(await w.live('flight-list')).includes('fontOut'), false, 'no board is told what is kept for the undo');
    const moved = w.record().updatedAt;
    const u = await w.undo(did.json.undo.id);
    assert.equal(u.json.success, true, JSON.stringify(u.json)); assert.equal(u.json.restored, 1);
    assert.deepEqual([u.json.results[0].status, u.json.results[0].to], ['restored', 'bricolage']);
    assert.deepEqual(u.json.results[0].designs.restored.map((d) => [d.id, d.font, d.version]), [['flight-list', PINNED, 3], ['gate-look', 'cabinet-bold', 3]]);
    assert.equal(w.record().font, 'bricolage'); assert.ok(w.record().updatedAt > moved, 'the boards read it again');
    assert.equal(JSON.stringify(w.kept('live', 'flight-list').document.changes), JSON.stringify(live));
    assert.equal(JSON.stringify(w.kept('doc', 'flight-list').changes), JSON.stringify(saved));
    assert.equal((await drawn(w, 'fids')).font, PINNED); assert.equal((await drawn(w, 'gids')).font, 'cabinet-bold');
    assert.deepEqual(w.kept('hist', 'flight-list').versions.map((v) => v.version), [3, 2, 1]);
    const entry = w.listed('flight-list');
    assert.equal(entry.published.version, 3); assert.equal(entry.updatedAt, entry.published.publishedAt, 'nothing left to send');
    assert.equal((await w.undo(did.json.undo.id)).status, 409, 'once');
  }
});

test('the undo leaves a design alone that was published since, and an airport whose font was chosen since', async () => {
  // published since, with no letters of its own: that is newer
  let w = await moncton();
  let did = await w.bulk('possibility');
  await w.publish({ ...LIST, changes: { v: 1, band: '#14665a' } });
  let u = await w.undo(did.json.undo.id);
  assert.equal(u.json.success, true); assert.equal(w.record().font, 'bricolage');
  assert.deepEqual(w.kept('live', 'flight-list').document.changes, { v: 1, band: '#14665a' });
  // a font chosen since on the settings page, another one or the old one
  for (const [font, status] of [['cabinet', 'kept'], ['bricolage', 'unchanged']]) {
    w = await moncton();
    did = await w.bulk('possibility');
    await w.save({ font });
    u = await w.undo(did.json.undo.id);
    assert.equal(u.json.results[0].status, status); assert.equal(w.record().font, font);
    assert.equal((await drawn(w, 'fids')).font, font, 'the choice made last is on every board');
  }
});

test('an undo that fails can be run again; an airport whose record could not be written goes back as well', async () => {
  const quiet = console.warn; console.warn = () => {};
  try {
    let w = await moncton();
    let did = await w.bulk('possibility');
    w.kv.refuse = (k) => (k === 'studio:live:YQM:flight-list' ? new Error('storage is down') : null);
    let u = await w.undo(did.json.undo.id);
    assert.equal(u.json.success, false); assert.equal(u.json.results[0].status, 'failed');
    assert.equal(w.record().font, 'possibility', 'both or neither');
    w.kv.refuse = null;
    u = await w.undo(did.json.undo.id);
    assert.equal(u.json.success, true, JSON.stringify(u.json));
    assert.equal(w.record().font, 'bricolage'); assert.equal((await drawn(w, 'fids')).font, PINNED);
    assert.equal(w.kept('doc', 'flight-list').changes.font, PINNED);

    // the design lost its font and then the record was refused
    w = await moncton();
    w.kv.refuse = (k) => (k === 'airport:YQM' ? new Error('storage is down') : null);
    did = await w.bulk('possibility');
    assert.equal(did.json.success, false); assert.match(did.json.results[0].error, /Write failed/); assert.equal(did.json.results[0].saved, undefined);
    w.kv.refuse = null;
    u = await w.undo(did.json.undo.id);
    assert.equal(u.json.success, true); assert.equal(w.record().font, 'bricolage');
    assert.equal((await drawn(w, 'fids')).font, PINNED, 'as it was before the change');
  } finally { console.warn = quiet; }
});
