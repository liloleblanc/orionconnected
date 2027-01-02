// ═══════════════════════════════════════════════════════════════════════════
// v24283 — A DESIGN OF THE STUDIO IS THE BOARD OF ITS AIRPORT, ON THE WEBSITE
//
//   the record   the airport record (GET /api/airport-config/{AP}, public)
//                names a design for each kind of board: boardDesigns
//                { fids?, gids?, bids? }
//   the server   POST /api/studio/designs/{AP}/{id}/main { on } sets it, for
//                an Admin or a Manager of that airport only, and only to a
//                published design made on the real board of a flight list, a
//                gate or a belt; the settings page save keeps it as stored;
//                deleting the design takes it off; a new version of it moves
//                the record on, so the boards read it again at once
//   the board    with no design in its address, and not in the Studio, plays
//                the design its airport named (js/board-design.js MAIN): from
//                the record the boards read from the server, never from a copy
//                one browser keeps; a new id is followed, none drops it at
//                once; a TV with its own design keeps it; a phone never
//                takes it
//   the Studio   "Put it on the board": the website first, then the TVs; the
//                start page says which design is on the website; a change
//                made after says "The website shows the older version"
//
// The real worker over a store in memory, the real board file in a stubbed
// window; nothing leaves this process, passwords are made at run time. In a
// real browser: tests/board-design-render.test.js (the website board).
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
const BOARD = read('fids-current', 'js', 'board-design.js');
const STRINGS = read('fids-current', 'js', 'board-strings.js');
const STUDIO = read('fids-current', 'js', 'studio.js');
const HTML = read('fids-current', 'studio', 'index.html');
const PASS = crypto.randomBytes(12).toString('hex');

const realFetch = globalThis.fetch;
test.before(() => { globalThis.fetch = async (u) => { throw new Error('no network in this test: ' + String(u).slice(0, 60)); }; });
test.after(() => { globalThis.fetch = realFetch; });

// ═══ THE SERVER, OVER A STORE IN MEMORY ═══════════════════════════════════

function fakeKv() {
  const m = new Map();
  const kv = {
    m, writes: [],
    async get(k, o) { if (!m.has(k)) return null; const v = m.get(k); return (o === 'json' || (o && o.type === 'json')) ? JSON.parse(v) : v; },
    async put(k, v) { kv.writes.push(k); m.set(k, String(v)); },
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

async function world() {
  const mod = await import(WORKER_PATH);
  const kv = fakeKv();
  const env = { FIDS_USERS: kv, JWT_SECRET: crypto.randomBytes(24).toString('hex') };
  for (const [n, [role, airports]] of Object.entries(PEOPLE)) kv.m.set('user:' + n, JSON.stringify(account(role, airports)));
  kv.m.set('screens', JSON.stringify({ v: 1, screens: {} }));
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
  const stored = (key) => (kv.m.has(key) ? JSON.parse(kv.m.get(key)) : null);
  return { kv, call, token, stored };
}

const BOARD_DOC = (id, family, changes) => ({ schema: 'orion.airport-display-studio', schemaVersion: 1, id, name: 'Look ' + id, family, base: 'board', changes: { v: 1, ...changes }, modules: [] });
const CANVAS_DOC = (id, family) => ({ schema: 'orion.airport-display-studio', schemaVersion: 1, id, name: 'Canvas ' + id, family, modules: [] });
const at = (id, ap) => '/api/studio/designs/' + (ap || 'YQM') + '/' + id;
// his "Flight list", as kept on Dec 21: a font, a band, a large logo
const FLIGHT_LIST = BOARD_DOC('flight-list', 'fids', { font: 'ac-nord-display-bold', band: '#a52a2a', logo: { size: 'large' } });

async function designs(w) {
  const admin = await w.token('admin');
  for (const doc of [FLIGHT_LIST, BOARD_DOC('gate-look', 'gids', { font: 'cabinet-bold' }), BOARD_DOC('belt-look', 'bids', { font: 'cabinet-bold' }), CANVAS_DOC('canvas-list', 'fids'), CANVAS_DOC('desk', 'checkin')]) {
    const r = await w.call('POST', at(doc.id) + '/publish', { document: doc }, admin);
    assert.equal(r.status, 200, doc.id + ' is published: ' + JSON.stringify(r.json));
  }
  const draft = await w.call('PUT', at('draft-list'), BOARD_DOC('draft-list', 'fids', { font: 'cabinet-bold' }), admin);
  assert.equal(draft.status, 200, 'a draft is saved');
  // the airport has settings of its own before any of this
  const put = await w.call('PUT', '/api/airport-config/YQM', { displayName: 'Moncton', theme: 'mist' }, admin);
  assert.equal(put.status, 200);
  return admin;
}

test('the board of the airport is set by an Admin or a Manager of that airport, and by nobody else', async () => {
  const w = await world();
  await designs(w);
  const main = (who, id, on) => (who ? w.token(who) : Promise.resolve(null)).then((tok) => w.call('POST', at(id || 'flight-list') + '/main', { on: on !== false }, tok));
  assert.equal((await main(null)).status, 401, 'signed out');
  for (const who of ['yhz', 'bare', 'wall']) {
    const r = await main(who);
    assert.equal(r.status, 403, who);
    assert.match(r.json.error, /Only an Admin, or a Manager of this airport/);
  }
  assert.equal(w.stored('airport:YQM').boardDesigns, undefined, 'nothing was written');
  const r = await main('yqm');
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual(r.json.boardDesigns, { fids: 'flight-list' });
  assert.equal((await main('admin', 'gate-look')).status, 200);
  assert.deepEqual(w.stored('airport:YQM').boardDesigns, { fids: 'flight-list', gids: 'gate-look' });
  // everything else of the record stays
  assert.equal(w.stored('airport:YQM').displayName, 'Moncton'); assert.equal(w.stored('airport:YQM').theme, 'mist');
  // anyone reads it, with the record the boards already ask for
  const pub = await w.call('GET', '/api/airport-config/YQM');
  assert.equal(pub.status, 200); assert.deepEqual(pub.json.boardDesigns, { fids: 'flight-list', gids: 'gate-look' });
  assert.equal(pub.json.updatedBy, undefined, 'and not who changed it');
  // the list of designs of the Studio says it too
  const list = await w.call('GET', '/api/studio/designs/YQM', undefined, await w.token('wall'));
  assert.deepEqual(list.json.boardDesigns, { fids: 'flight-list', gids: 'gate-look' });
  // (v24335: and the colour its flight list wears at the top, for a new screen "as on our boards")
  assert.equal(list.json.boardBand, '#a52a2a');
  const none = await w.call('GET', '/api/studio/designs/YHZ', undefined, await w.token('admin')); assert.equal(none.status, 200); assert.ok(!('boardBand' in none.json), 'an airport without one');
  // another airport is not touched
  assert.equal(w.stored('airport:YHZ'), null);
});

test('only a published design made on the real board of a flight list, a gate or a belt can be it; the body is { on }', async () => {
  const w = await world();
  const admin = await designs(w);
  const main = (id, body) => w.call('POST', at(id) + '/main', body === undefined ? { on: true } : body, admin);
  const cases = [
    ['nothing-here', 404, /No design here/],
    ['draft-list', 409, /Publish the design first/],
    ['canvas-list', 409, /made on the real board/],
    ['desk', 409, /made on the real board/]
  ];
  for (const [id, status, says] of cases) { const r = await main(id); assert.equal(r.status, status, id); assert.match(r.json.error, says, id); }
  for (const body of [{}, { on: 'yes' }, { on: 1 }, [], 'x']) { const r = await main('flight-list', body); assert.equal(r.status, 400, JSON.stringify(body)); }
  assert.equal((await w.call('POST', '/api/studio/designs/YQM/__proto__/main', { on: true }, admin)).status, 400, 'an id an object already has');
  assert.equal((await w.call('GET', at('flight-list') + '/main', undefined, admin)).status, 404, 'POST only');
  assert.equal(w.stored('airport:YQM').boardDesigns, undefined, 'none of them was kept');
  for (const id of ['flight-list', 'gate-look', 'belt-look']) assert.equal((await main(id)).status, 200, id);
  assert.deepEqual(w.stored('airport:YQM').boardDesigns, { fids: 'flight-list', gids: 'gate-look', bids: 'belt-look' });
});

test('on and off move the record on, so the boards see it; the same answer twice writes nothing', async () => {
  const w = await world();
  const admin = await designs(w);
  const was = w.stored('airport:YQM').updatedAt;
  const on = await w.call('POST', at('flight-list') + '/main', { on: true }, admin);
  const after = w.stored('airport:YQM').updatedAt;
  assert.ok(after > was, 'updatedAt moved: ' + was + ' then ' + after);
  assert.equal(on.json.updatedAt, after);
  w.kv.writes.length = 0;
  assert.equal((await w.call('POST', at('flight-list') + '/main', { on: true }, admin)).status, 200);
  assert.equal((await w.call('POST', at('gate-look') + '/main', { on: false }, admin)).status, 200, 'off for one that is not on');
  assert.deepEqual(w.kv.writes, [], 'nothing changed: nothing written');
  const off = await w.call('POST', at('flight-list') + '/main', { on: false }, admin);
  assert.equal(off.status, 200); assert.deepEqual(off.json.boardDesigns, {});
  assert.equal(w.stored('airport:YQM').boardDesigns, undefined, 'none left: the field goes');
  assert.ok(w.stored('airport:YQM').updatedAt > after);
  // another design of the same kind takes the place of the first
  await w.call('POST', at('flight-list') + '/main', { on: true }, admin);
  const second = BOARD_DOC('xmas-list', 'fids', { font: 'cabinet-bold' });
  assert.equal((await w.call('POST', at('xmas-list') + '/publish', { document: second }, admin)).status, 200);
  await w.call('POST', at('xmas-list') + '/main', { on: true }, admin);
  assert.deepEqual(w.stored('airport:YQM').boardDesigns, { fids: 'xmas-list' });
  // a record that does not read is never overwritten
  w.kv.m.set('airport:YHZ', '{nope');
  const yhz = BOARD_DOC('hfx', 'fids', {});
  assert.equal((await w.call('POST', at('hfx', 'YHZ') + '/publish', { document: yhz }, admin)).status, 200);
  const bad = await w.call('POST', at('hfx', 'YHZ') + '/main', { on: true }, admin);
  assert.equal(bad.status, 500); assert.equal(w.kv.m.get('airport:YHZ'), '{nope');
});

test('a new version of the design that is the board moves the record on; any other design writes nothing there', async () => {
  const w = await world();
  const admin = await designs(w);
  await w.call('POST', at('flight-list') + '/main', { on: true }, admin);
  let was = w.stored('airport:YQM').updatedAt;
  // published with the design, published as saved, and an earlier version back
  const v2 = BOARD_DOC('flight-list', 'fids', { font: 'ac-nord-display-bold', band: '#1a5c8a', logo: { size: 'large' } });
  assert.equal((await w.call('POST', at('flight-list') + '/publish', { document: v2 }, admin)).status, 200);
  assert.ok(w.stored('airport:YQM').updatedAt > was, 'publish with the design'); was = w.stored('airport:YQM').updatedAt;
  assert.equal((await w.call('POST', at('flight-list') + '/publish', '', admin)).status, 200);
  assert.ok(w.stored('airport:YQM').updatedAt > was, 'publish of the saved copy'); was = w.stored('airport:YQM').updatedAt;
  assert.equal((await w.call('POST', at('flight-list') + '/rollback', { version: 1 }, admin)).status, 200);
  assert.ok(w.stored('airport:YQM').updatedAt > was, 'an earlier version again'); was = w.stored('airport:YQM').updatedAt;
  assert.deepEqual(w.stored('airport:YQM').boardDesigns, { fids: 'flight-list' }, 'the same design');
  w.kv.writes.length = 0;
  assert.equal((await w.call('POST', at('gate-look') + '/publish', { document: BOARD_DOC('gate-look', 'gids', { font: 'cabinet-bold' }) }, admin)).status, 200);
  assert.ok(!w.kv.writes.includes('airport:YQM'), 'another design: ' + w.kv.writes.join(', '));
  assert.equal(w.stored('airport:YQM').updatedAt, was);
});

test('deleting the design takes it off the board of the airport; the other kinds stay', async () => {
  const w = await world();
  const admin = await designs(w);
  for (const id of ['flight-list', 'gate-look']) await w.call('POST', at(id) + '/main', { on: true }, admin);
  const was = w.stored('airport:YQM').updatedAt;
  // a clean-up of a design put back as it was is refused for a published one, before anything
  assert.equal((await w.call('DELETE', at('flight-list') + '?as=1', undefined, admin)).status, 409);
  assert.deepEqual(w.stored('airport:YQM').boardDesigns, { fids: 'flight-list', gids: 'gate-look' });
  assert.equal((await w.call('DELETE', at('flight-list'), undefined, admin)).status, 200);
  assert.deepEqual(w.stored('airport:YQM').boardDesigns, { gids: 'gate-look' });
  assert.ok(w.stored('airport:YQM').updatedAt > was);
  // a design that was not the board leaves the record alone
  w.kv.writes.length = 0;
  assert.equal((await w.call('DELETE', at('belt-look'), undefined, admin)).status, 200);
  assert.ok(!w.kv.writes.includes('airport:YQM'));
});

test('an airport record that does not read stops no delete: the design goes, its TV too, and the record is left as it is', async () => {
  const w = await world();
  const admin = await designs(w);
  w.kv.m.set('airport:YQM', '{nope');
  w.kv.m.set('screens', JSON.stringify({ v: 1, screens: { GATE22: { name: 'Gate 1', airport: 'YQM', board: 'gids', gate: '1', design: 'gate-look' } } }));
  const r = await w.call('DELETE', at('gate-look'), undefined, admin);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(w.stored('studio:live:YQM:gate-look'), null, 'the design is gone');
  assert.equal(w.stored('screens').screens.GATE22.design, undefined, 'and off the TV');
  assert.equal(w.kv.m.get('airport:YQM'), '{nope', 'never overwritten');
  // a store that refuses the airport record: nothing at all was changed
  w.kv.m.set('airport:YQM', JSON.stringify({ theme: 'mist', boardDesigns: { fids: 'flight-list' } }));
  w.kv.m.set('screens', JSON.stringify({ v: 1, screens: { HALL22: { name: 'Hall', airport: 'YQM', board: 'fids', gate: '', design: 'flight-list' } } }));
  const put = w.kv.put;
  w.kv.put = async (k, v) => { if (k === 'airport:YQM') throw new Error('storage is down'); return put(k, v); };
  const no = await w.call('DELETE', at('flight-list'), undefined, admin);
  assert.equal(no.status, 503); assert.match(no.json.error, /could not do this just now/);
  assert.equal(w.stored('screens').screens.HALL22.design, 'flight-list', 'the TV has it still');
  assert.ok(w.stored('studio:live:YQM:flight-list'), 'and so does the airport');
});

// The record holds the settings and the gate corrections too, and the store
// takes one write a second to a key. Somebody else saves between the reading
// and the writing of the Studio: its write is refused, and what they saved
// must still be there after the next try.
test('two people save in the same moment: the Studio reads the record again, and the save of the other one stays', async () => {
  const w = await world();
  const admin = await designs(w), yqm = await w.token('yqm');
  const put = w.kv.put, get = w.kv.get, last = new Map();
  let refused = 0, between = null;
  w.kv.put = async (k, v) => {
    if (last.has(k) && Date.now() - last.get(k) < 1000) { refused++; throw new Error('KV PUT failed: 429 Too Many Requests'); }
    last.set(k, Date.now()); return put(k, v);
  };
  w.kv.get = async (k, o) => { const v = await get(k, o); if (between && k === 'airport:YQM') { const f = between; between = null; await f(); } return v; };
  const meanwhile = async (save, press) => {
    let theirs = null; refused = 0;
    // the limit is over before each of the two begins
    await new Promise((r) => setTimeout(r, 1050));
    between = async () => { theirs = await save(); };
    const r = await press();
    assert.equal(theirs && theirs.status, 200, 'the other save was taken: ' + JSON.stringify(theirs));
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.equal(refused, 1, 'the write of the Studio was refused once');
  };
  // a gate correction, while the design is put on the website
  const fix = (flight) => () => w.call('PUT', '/api/airport-ops/YQM/fixes', { flight, sched: Date.now() + 2 * 3600e3, gate: '4', tz: 'America/Moncton' }, yqm);
  await meanwhile(fix('AC8888'), () => w.call('POST', at('flight-list') + '/main', { on: true }, admin));
  let rec = w.stored('airport:YQM');
  assert.deepEqual(rec.boardDesigns, { fids: 'flight-list' });
  assert.deepEqual(Object.values(rec.ops.fixes).map((f) => f.gate), ['4'], 'the gate correction is still there');
  // the settings, while it is taken off
  await meanwhile(() => w.call('PUT', '/api/airport-config/YQM', { theme: 'tus-teal-deep' }, yqm), () => w.call('POST', at('flight-list') + '/main', { on: false }, admin));
  rec = w.stored('airport:YQM');
  assert.equal(rec.boardDesigns, undefined); assert.equal(rec.theme, 'tus-teal-deep', 'the look they saved is still there');
  // and while a design is deleted, or published again
  await new Promise((r) => setTimeout(r, 1050));
  assert.equal((await w.call('POST', at('flight-list') + '/main', { on: true }, admin)).status, 200);
  await meanwhile(() => w.call('PUT', '/api/airport-config/YQM', { theme: 'mist' }, yqm), () => w.call('DELETE', at('flight-list'), undefined, admin));
  rec = w.stored('airport:YQM');
  assert.equal(rec.boardDesigns, undefined); assert.equal(rec.theme, 'mist');
  assert.equal(Object.values(rec.ops.fixes).length, 1);
  // refused again after the wait: said, never written over
  w.kv.put = async (k, v) => { if (k === 'airport:YQM') throw new Error('KV PUT failed: 429 Too Many Requests'); return put(k, v); };
  const busy = await w.call('POST', at('gate-look') + '/main', { on: true }, admin);
  assert.equal(busy.status, 503); assert.match(busy.json.error, /Try again in a moment/);
  assert.equal(w.stored('airport:YQM').theme, 'mist');
});

test('the settings page save never drops or forges the board of the airport', async () => {
  const w = await world();
  const admin = await designs(w);
  const yqm = await w.token('yqm');
  // none stored: a save that names one keeps none
  for (const [who, tok] of [['admin', admin], ['manager', yqm]]) {
    const r = await w.call('PUT', '/api/airport-config/YQM', { theme: 'tus-teal', boardDesigns: { fids: 'flight-list' } }, tok);
    assert.equal(r.status, 200, who);
    assert.equal(w.stored('airport:YQM').boardDesigns, undefined, who + ' forged none');
    assert.equal(r.json.config.boardDesigns, undefined);
  }
  await w.call('POST', at('flight-list') + '/main', { on: true }, admin);
  await w.call('POST', at('gate-look') + '/main', { on: true }, admin);
  const kept = { fids: 'flight-list', gids: 'gate-look' };
  // a page open since before sends nothing of it, or what it read then, or a forged one, or null
  for (const body of [{ theme: 'mist' }, { theme: 'mist', boardDesigns: null }, { theme: 'mist', boardDesigns: {} }, { theme: 'mist', boardDesigns: { fids: 'canvas-list', bids: 'belt-look' } }, { theme: 'mist', boardDesigns: 'x' }]) {
    for (const tok of [admin, yqm]) {
      const r = await w.call('PUT', '/api/airport-config/YQM', body, tok);
      assert.equal(r.status, 200, JSON.stringify(body));
      assert.deepEqual(w.stored('airport:YQM').boardDesigns, kept, JSON.stringify(body));
      assert.equal(w.stored('airport:YQM').theme, 'mist');
    }
  }
  // the other writers of the record keep it too: the logo size, the gate corrections
  await w.call('PUT', '/api/airport-config/YQM', { logoSize: 'large' }, yqm);
  assert.deepEqual(w.stored('airport:YQM').boardDesigns, kept);
  assert.match(WORKER, /const keptBoardDesigns = cfg && typeof cfg === "object" \? cfg\.boardDesigns : undefined;/);
  assert.match(WORKER, /if \(keptBoardDesigns !== undefined\) cfg\.boardDesigns = keptBoardDesigns; else delete cfg\.boardDesigns;/);
  // the field list of the save does not name it
  const fields = /const fields = \[([\s\S]*?)\];/.exec(WORKER.slice(WORKER.indexOf('async function handlePutAirport(')))[1];
  assert.doesNotMatch(fields, /boardDesigns/);
});

// ═══ THE BOARD, IN A WINDOW OF ITS OWN ═════════════════════════════════════

// An element that takes whatever the board asks of it.
function element(id) {
  const attrs = {}, style = {};
  const el = {
    id, attrs, children: [], parentNode: null, textContent: '', value: '',
    style: Object.assign(style, { removeProperty(k) { delete style[k]; }, setProperty(k, v) { style[k] = v; }, getPropertyValue(k) { return style[k] || ''; } }),
    setAttribute(k, v) { attrs[k] = String(v); }, getAttribute(k) { return k in attrs ? attrs[k] : null; }, removeAttribute(k) { delete attrs[k]; },
    appendChild(c) { c.parentNode = el; el.children.push(c); return c; }, removeChild(c) { el.children = el.children.filter((x) => x !== c); c.parentNode = null; return c; },
    insertBefore(c) { return el.appendChild(c); }, querySelector() { return null; }, querySelectorAll() { return []; },
    getBoundingClientRect() { return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }; }, classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } }
  };
  return el;
}

// The board of a page, with its address, its width and what this browser kept.
// The server answers from `live` (id: { version, document }); the record the
// boards read from the server is `cache`.
function board(o) {
  const listeners = {}, timers = [], asked = [], applied = [];
  const apSel = element('apSel'); apSel.value = o.shown || o.ap || 'YQM';
  const byId = { apSel };
  const doc = {
    hidden: false, readyState: 'loading',
    documentElement: element('html'), body: element('body'), head: element('head'),
    getElementById: (id) => byId[id] || null, querySelector: () => null, querySelectorAll: () => [],
    createElement: (t) => element(t), addEventListener() {}
  };
  const kept = Object.assign({}, o.kept || {});
  const win = {
    document: doc, innerWidth: o.width || 1920, innerHeight: 1080,
    location: { search: o.search || '', pathname: o.page || '/fids.html', origin: 'http://127.0.0.1', href: 'http://127.0.0.1' + (o.page || '/fids.html') + (o.search || '') },
    localStorage: { getItem: (k) => (k in kept ? kept[k] : null), setItem: (k, v) => { kept[k] = String(v); }, removeItem: (k) => { delete kept[k]; } },
    addEventListener(t, f) { (listeners[t] = listeners[t] || []).push(f); }, removeEventListener() {},
    setTimeout(f, ms) { timers.push({ f, ms }); return timers.length; }, clearTimeout() {}, setInterval() { return 0; }, clearInterval() {},
    URLSearchParams, URL, JSON, Promise, Object, Array, String, Number, Math, Date, RegExp, Error, console,
    AbortController: class { constructor() { this.signal = {}; } abort() {} },
    Response: class {},
    fetch(u) {
      asked.push(String(u));
      const m = /\/api\/studio\/live\/([A-Z0-9]+)\/([A-Za-z0-9_-]+)\?(.*)$/.exec(String(u));
      const have = m && new URLSearchParams(m[3]).get('have');
      const d = m && (o.live || {})[m[2]];
      const status = !m || !d ? 404 : 200;
      const body = !d ? { error: 'No published design here' } : have === String(d.version) ? { same: true, version: d.version } : { version: d.version, document: d.document };
      return Promise.resolve({ status, ok: status === 200, json: () => Promise.resolve(body) });
    }
  };
  win.window = win; win.self = win;
  vm.createContext(win);
  vm.runInContext(STRINGS, win);
  vm.runInContext('var _airportConfigCache = {}; var FIDS_API_BASE = "https://fids-proxy.test";', win);
  // the board applies its airport, and the file is told at the end (fids-core.js)
  win.applyAirportConfigToBoard = (iata) => { applied.push(iata); win.boardDesign.applied(iata); };
  vm.runInContext(BOARD, win);
  const fire = (type, detail) => (listeners[type] || []).forEach((f) => f({ type, detail }));
  const b = {
    win, kept, asked, applied, timers, apSel, design: win.boardDesign,
    ready() { doc.readyState = 'complete'; fire('DOMContentLoaded'); },
    // the record the boards read, and the event they say it with (loadAirportConfig, refreshAirportConfig)
    record(ap, rec) { vm.runInContext('_airportConfigCache[' + JSON.stringify(ap) + '] = ' + JSON.stringify(rec) + ';', win); fire('fids-airport-config-ready', { code: ap, config: rec }); },
    resize(width) { win.innerWidth = width; fire('resize'); const t = timers.filter((x) => x.ms === 200).pop(); if (t) t.f(); },
    // the copy the board lays over the record, with the design or without
    look(ap) { return b.design.cfg(ap || 'YQM', Object.freeze({ iata: ap || 'YQM', theme: 'tus-teal', font: 'bricolage' })); },
    live() { return asked.filter((u) => /\/api\/studio\/live\//.test(u)).map((u) => u.replace(/^.*\/api\/studio\/live\//, '').replace(/[?&]_oc=\d+/, '').replace(/\?$/, '')); }
  };
  return b;
}
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
const LIVE = (doc, version) => ({ version: version || 1, document: doc });
const XMAS = BOARD_DOC('xmas-list', 'fids', { theme: 'mist', band: '#14665a' });

test('the website board plays the design its airport names, follows a new one, and drops it at once when it is taken off', async () => {
  const b = board({ search: '?ap=YQM', live: { 'flight-list': LIVE(FLIGHT_LIST), 'xmas-list': LIVE(XMAS) } });
  assert.equal(b.design.main, true, 'no design in the address: the board of the airport');
  assert.equal(b.design.on, true);
  b.ready(); await settle();
  assert.deepEqual(b.live(), [], 'nothing named yet: nothing asked');
  assert.equal(b.look().font, 'bricolage', 'the record as it is');
  // the record names his Flight list
  b.record('YQM', { iata: 'YQM', updatedAt: 1, boardDesigns: { fids: 'flight-list' } }); await settle();
  assert.deepEqual(b.live(), ['YQM/flight-list'], 'read as a TV reads its own');
  assert.equal(b.design.id, 'flight-list');
  assert.equal(b.look().font, 'ac-nord-display-bold');
  assert.deepEqual(Array.from(b.design.band()).slice(1, 3), ['#a52a2a', '#a52a2a']);
  assert.ok(b.applied.length >= 1, 'the board is drawn again with it');
  assert.equal(b.kept['oc_board_main:YQM:fids'], 'flight-list', 'kept for the next start');
  assert.ok(b.kept['oc_board_design:YQM:flight-list'], 'and the design with it');
  // the record moves on under the same id (a new version): asked again now, with the version it has
  b.record('YQM', { iata: 'YQM', updatedAt: 2, boardDesigns: { fids: 'flight-list' } }); await settle();
  assert.deepEqual(b.live(), ['YQM/flight-list', 'YQM/flight-list?have=1']);
  // the same record again (the boards say it on every load): nothing asked
  b.record('YQM', { iata: 'YQM', updatedAt: 2, boardDesigns: { fids: 'flight-list' } }); await settle();
  assert.equal(b.live().length, 2);
  // another design of the airport
  b.record('YQM', { iata: 'YQM', updatedAt: 3, boardDesigns: { fids: 'xmas-list' } }); await settle();
  assert.deepEqual(b.live().slice(2), ['YQM/xmas-list']);
  assert.equal(b.look().theme, 'mist'); assert.equal(b.look().font, 'bricolage', 'nothing of the first one is left');
  // taken off: the usual board at once, with no question
  const before = b.asked.length, drawn = b.applied.length;
  b.record('YQM', { iata: 'YQM', updatedAt: 4 });
  assert.equal(b.design.id, '');
  const rec = Object.freeze({ iata: 'YQM', theme: 'tus-teal' });
  assert.equal(b.design.cfg('YQM', rec), rec, 'the very same record, at once');
  assert.equal(b.design.band(), null);
  assert.ok(b.applied.length > drawn, 'drawn again without it');
  await settle(); assert.equal(b.asked.length, before, 'nothing asked to drop it');
  assert.equal(b.kept['oc_board_main:YQM:fids'], undefined);
  // a design the server does not have any more: the usual board
  b.record('YQM', { iata: 'YQM', updatedAt: 5, boardDesigns: { fids: 'gone-list' } }); await settle();
  assert.equal(b.design.cfg('YQM', rec), rec);
});

test('the design is read from the record of the server only: never from a copy this browser keeps of the airport', async () => {
  const kept = {
    fids_airport_override_YQM: JSON.stringify({ iata: 'YQM', boardDesigns: { fids: 'flight-list' } }),
    fids_customize_YQM: JSON.stringify({ boardDesigns: { fids: 'flight-list' } })
  };
  const b = board({ search: '?ap=YQM', kept, live: { 'flight-list': LIVE(FLIGHT_LIST) } });
  b.ready(); b.record('YQM', { iata: 'YQM', updatedAt: 1 }); await settle();
  assert.deepEqual(b.live(), []);
  assert.equal(b.design.id, '');
  // and the file names no copy of one browser
  const main = BOARD.slice(BOARD.indexOf('// ── THE BOARD OF THE AIRPORT (v24283)'), BOARD.indexOf('// ── THE STUDIO ──'));
  assert.doesNotMatch(main, /getItem\(['"]fids_(airport_override|customize)_/);
  assert.match(main, /_airportConfigCache/);
});

test('the next start draws the kept design before the record is in, and drops it if the record says none', async () => {
  const first = board({ search: '?ap=YQM', live: { 'flight-list': LIVE(FLIGHT_LIST, 3) } });
  first.ready(); first.record('YQM', { iata: 'YQM', updatedAt: 1, boardDesigns: { fids: 'flight-list' } }); await settle();
  const again = board({ search: '?ap=YQM', kept: first.kept, live: { 'flight-list': LIVE(FLIGHT_LIST, 3) } });
  assert.equal(again.design.id, 'flight-list', 'before anything is asked');
  assert.equal(again.look().font, 'ac-nord-display-bold');
  again.ready(); await settle();
  assert.deepEqual(again.live(), ['YQM/flight-list?have=3'], 'only asked whether it is still that version');
  again.record('YQM', { iata: 'YQM', updatedAt: 1, boardDesigns: { fids: 'flight-list' } }); await settle();
  assert.equal(again.live().length, 1, 'the record it was kept from: nothing more');
  // a start where the airport took it off meanwhile
  const off = board({ search: '?ap=YQM', kept: first.kept, live: {} });
  off.ready(); off.record('YQM', { iata: 'YQM', updatedAt: 9 });
  const rec = Object.freeze({ iata: 'YQM' });
  assert.equal(off.design.cfg('YQM', rec), rec);
});

test('who wins: the own design of a TV over the board of the airport, the airport over the usual board', async () => {
  // a TV with a design on its line: that one, whatever the record names
  const tv = board({ search: '?ap=YQM&screen=ABCDEF&design=tv-look', live: { 'tv-look': LIVE(BOARD_DOC('tv-look', 'fids', { theme: 'mist' })), 'flight-list': LIVE(FLIGHT_LIST) } });
  assert.equal(tv.design.main, false);
  tv.ready(); await settle();
  tv.record('YQM', { iata: 'YQM', updatedAt: 1, boardDesigns: { fids: 'flight-list' } }); await settle();
  assert.deepEqual(tv.live(), ['YQM/tv-look']);
  assert.equal(tv.look().theme, 'mist'); assert.equal(tv.look().font, 'bricolage');
  // a TV with no design of its own: the board of the airport
  const plain = board({ search: '?ap=YQM&screen=ABCDEF', live: { 'flight-list': LIVE(FLIGHT_LIST) } });
  plain.ready(); plain.record('YQM', { iata: 'YQM', updatedAt: 1, boardDesigns: { fids: 'flight-list' } }); await settle();
  assert.equal(plain.look().font, 'ac-nord-display-bold');
  // the preview of the Studio follows the Studio, never the record
  const studio = board({ search: '?ap=YQM&studio=1' });
  assert.equal(studio.design.main, false);
  // the order, as the file says it
  const head = BOARD.slice(0, BOARD.indexOf('(function (root)'));
  const order = ['the own choice of the TV', 'the own design of the TV', 'the design of the board of the airport', 'the settings of the airport', 'the usual board'].map((x) => head.indexOf(x));
  assert.ok(order.every((x, i) => x > 0 && (!i || x > order[i - 1])), 'WHO WINS, first to last: ' + order);
});

test('a phone never takes the design of the airport, and asks nothing for it; a window made wide does', async () => {
  for (const [page, width] of [['/fids.html', 799], ['/fids.html', 390], ['/gids.html', 600], ['/bids.html', 600]]) {
    const b = board({ search: '?ap=YQM', page, width, live: { 'flight-list': LIVE(FLIGHT_LIST), 'gate-look': LIVE(BOARD_DOC('gate-look', 'gids', { font: 'cabinet-bold' })), 'belt-look': LIVE(BOARD_DOC('belt-look', 'bids', { font: 'cabinet-bold' })) } });
    b.ready(); b.record('YQM', { iata: 'YQM', updatedAt: 1, boardDesigns: { fids: 'flight-list', gids: 'gate-look', bids: 'belt-look' } }); await settle();
    assert.deepEqual(b.live(), [], page + ' at ' + width);
    assert.equal(b.look().font, 'bricolage', page + ' at ' + width);
  }
  const b = board({ search: '?ap=YQM', width: 390, live: { 'flight-list': LIVE(FLIGHT_LIST) } });
  b.ready(); b.record('YQM', { iata: 'YQM', updatedAt: 1, boardDesigns: { fids: 'flight-list' } }); await settle();
  b.resize(1920); await settle();
  assert.deepEqual(b.live(), ['YQM/flight-list']);
  assert.equal(b.look().font, 'ac-nord-display-bold');
  b.resize(700); assert.equal(b.look().font, 'bricolage', 'narrow again: the card of the phone');
  // the phone app has no board file at all, and keeps its own card
  const app = read('fids-current', 'app.html');
  assert.doesNotMatch(app, /board-design\.js/);
});

test('a tablet turned over the width of a phone: the board is drawn again without the design, and with it when it is wide again', async () => {
  const DOCS = { 'flight-list': LIVE(FLIGHT_LIST), 'gate-look': LIVE(BOARD_DOC('gate-look', 'gids', { font: 'cabinet-bold' })), 'belt-look': LIVE(BOARD_DOC('belt-look', 'bids', { font: 'cabinet-bold' })) };
  const rec = { iata: 'YQM', updatedAt: 1, boardDesigns: { fids: 'flight-list', gids: 'gate-look', bids: 'belt-look' } };
  for (const [page, narrow, own] of [['/fids.html', 768, 'ac-nord-display-bold'], ['/gids.html', 600, 'cabinet-bold'], ['/bids.html', 600, 'cabinet-bold']]) {
    // the letters the board had when it was drawn last
    const start = (width, kept) => {
      const b = board({ search: '?ap=YQM', page, width, kept, live: DOCS });
      const draw = b.win.applyAirportConfigToBoard;
      b.win.applyAirportConfigToBoard = (iata) => { b.drawn = b.look().font; draw(iata); };
      b.win.applyAirportConfigToBoard('YQM');
      return b;
    };
    const b = start(1024);
    b.ready(); b.record('YQM', rec); await settle();
    assert.equal(b.drawn, own, page + ' opened wide');
    b.resize(narrow); await settle();
    assert.equal(b.drawn, 'bricolage', page + ' turned narrow: drawn again, as the phone has it');
    const n = b.live().length;
    assert.equal(n, 1, page + ': nothing asked on a phone');
    const times = b.applied.length;
    b.resize(narrow - 20); await settle();
    assert.equal(b.applied.length, times, page + ': the same side of that width, nothing is drawn again');
    b.resize(1024); await settle();
    assert.equal(b.drawn, own, page + ' wide again');
    assert.equal(b.live().length, n + 1, page + ': and asked whether it is still that version');
    // opened narrow with the design kept from before, then turned
    const again = start(narrow, b.kept);
    again.ready(); again.record('YQM', rec); await settle();
    assert.equal(again.drawn, 'bricolage'); assert.deepEqual(again.live(), []);
    again.resize(1024); await settle();
    assert.equal(again.drawn, own, page + ' opened narrow, then turned wide');
  }
});

test('another airport on screen has its own design, or the usual board', async () => {
  const b = board({ search: '?ap=YQM', live: { 'flight-list': LIVE(FLIGHT_LIST), 'hfx-list': LIVE(Object.assign(BOARD_DOC('hfx-list', 'fids', { theme: 'mist' }))) } });
  b.ready(); b.record('YQM', { iata: 'YQM', updatedAt: 1, boardDesigns: { fids: 'flight-list' } }); await settle();
  assert.equal(b.look('YQM').font, 'ac-nord-display-bold');
  // the picker: the airport on screen is Halifax, and the board applies it
  b.apSel.value = 'YHZ';
  b.win.applyAirportConfigToBoard('YHZ');
  const yhz = Object.freeze({ iata: 'YHZ', theme: 'tus-teal' });
  assert.equal(b.design.cfg('YHZ', yhz), yhz, 'Moncton design: not on Halifax');
  assert.equal(b.design.airport, 'YHZ');
  // its record comes in, with a design of its own
  b.record('YHZ', { iata: 'YHZ', updatedAt: 1, boardDesigns: { fids: 'hfx-list' } }); await settle();
  assert.equal(b.live().pop(), 'YHZ/hfx-list');
  assert.equal(b.design.cfg('YHZ', yhz).theme, 'mist');
  // a record of an airport that is not on screen changes nothing
  b.record('YQM', { iata: 'YQM', updatedAt: 2, boardDesigns: { fids: 'flight-list' } }); await settle();
  assert.equal(b.design.airport, 'YHZ'); assert.equal(b.design.cfg('YHZ', yhz).theme, 'mist');
  // and back: Moncton draws its own from the record it has
  b.apSel.value = 'YQM';
  b.win.applyAirportConfigToBoard('YQM');
  for (const t of b.timers.filter((x) => x.ms === 0)) t.f();
  await settle();
  assert.equal(b.look('YQM').font, 'ac-nord-display-bold');
});

test('a board asks nothing more than before: no new address, one question a minute for a design that is on, none for a page nobody looks at', () => {
  const ask = BOARD.slice(BOARD.indexOf('  function ask() {'), BOARD.indexOf('  // the pictures that were missing'));
  assert.match(ask, /if \(MAIN && \(!ID \|\| !APT \|\| small\(\) \|\| doc\.hidden\)\) return Promise\.resolve\(\);/);
  assert.equal((BOARD.match(/root\.fetch\(/g) || []).length, 1, 'one address of its own, as before: /api/studio/live');
  assert.doesNotMatch(BOARD, /api\/airport-config/, 'the record is the one the boards already read');
  // every board reads the record again (fids-core.js refreshAirportConfig, every 10 seconds) and has the airport picker it reads
  const CORE = read('fids-current', 'js', 'fids-core.js');
  assert.match(CORE, /window\._fidsCfgPoll = window\._fidsCfgPoll \|\| setInterval\(function \(\) \{[\s\S]{0,400}if \(_code\) refreshAirportConfig\(_code\);[\s\S]{0,40}\}, 10000\);/);
  for (const p of ['fids.html', 'gids.html', 'bids.html']) {
    const html = read('fids-current', p);
    assert.match(html, /<script[^>]*src="js\/fids-core\.js\?v=\d+"/, p);
    assert.match(html, /<input type="hidden" id="apSel"/, p);
  }
});

// ═══ THE STUDIO ════════════════════════════════════════════════════════════

test('the Studio: Put it on the board, the website first, its tag on the start page, and the line when the website is behind', () => {
  assert.match(HTML, /class="easy-button easy-go" id="easyPutOn">Put it on the board</);
  assert.doesNotMatch(STUDIO, />Put it on a TV</);
  assert.match(STUDIO, /'The ' \+ airportContext\.iata \+ ' board on the website'/);
  assert.match(STUDIO, /'and every TV that has no design of its own'/);
  assert.match(STUDIO, /'On the website now'/);
  assert.match(STUDIO, /Take it off the website/);
  assert.match(STUDIO, /<small class="easy-site">On the website<\/small>/);
  assert.match(STUDIO, /const SITE_OLDER = 'The website shows the older version\.';/);
  assert.match(STUDIO, /const SITE_UPDATE = 'Update the website';/);
  assert.match(STUDIO, /'\/main', \{ on: on \}/);
  // published first, then set; never at each change
  const put = STUDIO.slice(STUDIO.indexOf('  function putOnSite() {'), STUDIO.indexOf('  function answerEnded('));
  assert.ok(put.indexOf('publishOnce()') !== -1 && put.indexOf('publishOnce()') < put.indexOf('siteSet(id, true)'));
  assert.equal((STUDIO.match(/siteSet\(/g) || []).length, 4, 'set by a press only: on, off from Done, off from the window, and the function');
});
