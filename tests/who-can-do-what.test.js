// ═══════════════════════════════════════════════════════════════════════════
// v24227 — WHO CAN DO WHAT, decided by the worker on every request.
//
//   Admin    everything.
//   Manager  ("operator") the look and the screens of the airports in their
//            account (user.airports, set by an Admin), and nothing else. A
//            Manager with no airport changes nothing.
//   User     ("viewer") signs in and looks; changes nothing.
//
// And a person removed, or given a lower role, is signed out of every screen
// at once: every sign-in made before the change is refused (accountOf reads
// the account on every request, sessionsFrom ends the older sign-ins).
//
// Every write route is called here as each kind of person: an Admin, a
// Manager of YQM, a Manager of YHZ, a Manager with no airport, a User, a
// removed person, a lowered person, an old sign-in after a change, and a
// sign-in that claims more than its account (a forged role). The worker runs
// as written against fakes; nothing leaves this process (fetch is refused).
// Passwords and signing secrets are made at run time.
// ═══════════════════════════════════════════════════════════════════════════
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const workerPath = path.join(ROOT, 'workers', 'fids-proxy.js');
const WORKER = fs.readFileSync(workerPath, 'utf8');
const PASS = crypto.randomBytes(12).toString('hex');

// nothing in this file may reach the network
const realFetch = globalThis.fetch;
test.before(() => { globalThis.fetch = async (u) => { throw new Error('no network in this test: ' + String(u).slice(0, 60)); }; });
test.after(() => { globalThis.fetch = realFetch; });

function fakeKv() {
  const m = new Map();
  return {
    m,
    async get(k, o) {
      if (!m.has(k)) return null;
      const v = m.get(k);
      return (o === 'json' || (o && o.type === 'json')) ? JSON.parse(v) : v;
    },
    async put(k, v) { m.set(k, String(v)); },
    async delete(k) { m.delete(k); },
    async list(o) {
      const p = (o && o.prefix) || '';
      return { keys: [...m.keys()].filter((k) => k.startsWith(p)).sort().map((name) => ({ name })), list_complete: true };
    }
  };
}
function record(role, airports) {
  const salt = crypto.randomBytes(16);
  const r = { password: { alg: 'pbkdf2-sha256', salt: salt.toString('base64'), iterations: 1000,
    hash: crypto.pbkdf2Sync(PASS, salt, 1000, 32, 'sha256').toString('base64') }, role, displayName: role, createdAt: '2026-01-01T00:00:00.000Z' };
  if (airports) r.airports = airports;
  return r;
}
const PEOPLE = {
  admin: ['admin'],
  yqm: ['operator', ['YQM']],
  yhz: ['operator', ['YHZ']],
  bare: ['operator'],
  wall: ['viewer'],
  gone: ['operator', ['YQM']],
  down: ['operator', ['YQM']]
};
const SCREENS = { GATE44: { name: 'Gate 4', airport: 'YQM', board: 'gids', gate: '4' }, HFX222: { name: 'Gate 2', airport: 'YHZ', board: 'gids', gate: '2' } };

async function world() {
  const mod = await import(workerPath);
  const kv = fakeKv();
  const files = new Map();
  const env = {
    FIDS_USERS: kv, JWT_SECRET: crypto.randomBytes(24).toString('hex'),
    FIDS_ASSETS: { async put(k, b, o) { files.set(k, b); types.set(k, o && o.httpMetadata && o.httpMetadata.contentType); }, async delete(k) { files.delete(k); }, async get() { return null; } }
  };
  const types = new Map();
  for (const [n, [role, airports]] of Object.entries(PEOPLE)) kv.m.set('user:' + n, JSON.stringify(record(role, airports)));
  kv.m.set('airport:YQM', JSON.stringify({ displayName: 'Moncton', logoSize: 'small' }));
  kv.m.set('airport:YHZ', JSON.stringify({ displayName: 'Halifax', logoSize: 'small' }));
  kv.m.set('screens', JSON.stringify({ v: 1, screens: SCREENS }));
  async function call(method, p, body, token, type) {
    const headers = { 'Content-Type': type || 'application/json', 'CF-Connecting-IP': '203.0.113.7' };
    if (token) headers.Authorization = 'Bearer ' + token;
    const sent = body === undefined ? undefined : (type ? body : JSON.stringify(body));
    const res = await mod.default.fetch(new Request('https://fids-proxy.test' + p, { method, headers, body: sent }), env, { waitUntil() {}, passThroughOnException() {} });
    return { status: res.status, json: await res.json().catch(() => null) };
  }
  const signIn = async (username) => call('POST', '/auth/login', { username, password: PASS });
  const token = async (name) => { const r = await signIn(name); assert.equal(r.status, 200, name + ' signs in'); return r.json.token; };
  const kept = (k) => JSON.parse(kv.m.get(k) || 'null');
  return { kv, env, files, types, call, signIn, token, kept };
}

// A token signed with the real secret that claims more than its account has.
function forge(secret, claims) {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ iat: now, exp: now + 3600, ...claims });
  return head + '.' + crypto.createHmac('sha256', secret).update(head).digest('base64url');
}

// ── THE ROUTES ─────────────────────────────────────────────────────────────
// Changes to the look and the screens of one airport: an Admin, or a Manager
// of that airport.
// v24251 — a real PNG: an upload is kept as what its first bytes say it is
const PNG = new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'));
const AIRPORT_ROUTES = [
  { what: 'the look of YQM', method: 'PUT', path: '/api/airport-config/YQM', body: { logoSize: 'large' }, airport: 'YQM' },
  { what: 'the look of YHZ', method: 'PUT', path: '/api/airport-config/YHZ', body: { logoSize: 'large' }, airport: 'YHZ' },
  { what: 'the logo of YQM', method: 'POST', path: '/api/airport-config/YQM/logo', body: PNG, type: 'image/png', airport: 'YQM' },
  { what: 'the logo of YHZ', method: 'POST', path: '/api/airport-config/YHZ/logo', body: PNG, type: 'image/png', airport: 'YHZ' },
  { what: 'a new screen at YQM', method: 'PUT', path: '/api/screens/NEW222', body: { name: 'Lobby', airport: 'YQM', board: 'fids' }, airport: 'YQM' },
  { what: 'a new screen at YHZ', method: 'PUT', path: '/api/screens/NEW333', body: { name: 'Lobby', airport: 'YHZ', board: 'fids' }, airport: 'YHZ' },
  { what: 'a screen of YQM', method: 'PUT', path: '/api/screens/GATE44', body: { name: 'Gate 4', airport: 'YQM', board: 'gids', gate: '5' }, airport: 'YQM' },
  { what: 'a screen of YHZ', method: 'PUT', path: '/api/screens/HFX222', body: { name: 'Gate 2', airport: 'YHZ', board: 'gids', gate: '3' }, airport: 'YHZ' },
  { what: 'a screen of YHZ moved to YQM', method: 'PUT', path: '/api/screens/HFX222', body: { name: 'Gate 2', airport: 'YQM', board: 'gids', gate: '3' }, airport: 'YHZ', also: 'YQM' },
  { what: 'removing a screen of YQM', method: 'DELETE', path: '/api/screens/GATE44', airport: 'YQM' },
  { what: 'removing a screen of YHZ', method: 'DELETE', path: '/api/screens/HFX222', airport: 'YHZ' }
];
// Everything else that writes, and the lists only an Admin reads.
const ADMIN_ROUTES = [
  ['GET', '/auth/users'],
  ['POST', '/auth/users', { username: 'new.one', password: 'x'.repeat(4) + crypto.randomBytes(8).toString('hex'), role: 'viewer' }],
  ['PUT', '/auth/users/wall', { role: 'operator' }],
  ['PUT', '/auth/users/bare', { airports: ['YQM'] }],
  ['DELETE', '/auth/users/wall'],
  ['GET', '/api/bulk-font'],
  ['POST', '/api/bulk-font', { font: 'ac-nord-display-bold', airports: ['YQM'] }],
  ['POST', '/api/bulk-font/undo', {}],
  ['PUT', '/api/airline-override/YQM/AC', { url: 'https://example.invalid/a.png' }],
  ['DELETE', '/api/airline-override/YQM/AC'],
  ['POST', '/api/airline-override/YQM/AC/logo', PNG, 'image/png'],
  ['PUT', '/api/media-config', {}],
  ['POST', '/api/media-library/youtube', { url: 'https://www.youtube.com/watch?v=aaaaaaaaaaa' }],
  ['POST', '/api/media-library/upload', PNG, 'image/png'],
  ['PATCH', '/api/media-library/abc', { label: 'x' }],
  ['DELETE', '/api/media-library/abc'],
  ['PUT', '/api/dry-dock', { docked: [] }],
  ['PUT', '/api/media-assignments', { airlines: {} }],
  ['GET', '/api/vecteezy/search?q=plane'],
  ['POST', '/api/vecteezy/import', { id: '1' }]
];

// What each kind of person may do with an airport route.
function allowed(who, r) {
  if (who === 'admin') return true;
  const mine = (PEOPLE[who][1] || []);
  return PEOPLE[who][0] === 'operator' && mine.includes(r.airport) && (!r.also || mine.includes(r.also));
}

test('look and screens: an Admin and the Manager of that airport only; never a User or another Manager', async () => {
  for (const who of ['admin', 'yqm', 'yhz', 'bare', 'wall']) {
    for (const r of AIRPORT_ROUTES) {
      const w = await world();
      const before = w.kv.m.get(r.path.startsWith('/api/screens') ? 'screens' : 'airport:' + r.airport);
      const res = await w.call(r.method, r.path, r.body, await w.token(who), r.type);
      const after = w.kv.m.get(r.path.startsWith('/api/screens') ? 'screens' : 'airport:' + r.airport);
      if (allowed(who, r)) {
        assert.equal(res.status, 200, `${who}: ${r.what} — ${JSON.stringify(res.json)}`);
        assert.notEqual(after, before, `${who}: ${r.what} is kept`);
      } else {
        assert.equal(res.status, 403, `${who}: ${r.what} must be refused — ${JSON.stringify(res.json)}`);
        assert.equal(after, before, `${who}: ${r.what} — nothing changed`);
        assert.equal(w.files.size, 0, `${who}: ${r.what} — no file kept`);
      }
    }
  }
});

test('everything else stays with an Admin: people, media, airline logos, dry dock, fonts for many airports, stock pictures', async () => {
  for (const who of ['yqm', 'yhz', 'bare', 'wall']) {
    const w = await world();
    const t = await w.token(who);
    const before = JSON.stringify([...w.kv.m.entries()]);
    for (const [method, p, body, type] of ADMIN_ROUTES) {
      const res = await w.call(method, p, body, t, type);
      assert.equal(res.status, 403, `${who}: ${method} ${p} must be refused — ${JSON.stringify(res.json)}`);
    }
    assert.equal(JSON.stringify([...w.kv.m.entries()]), before, who + ': nothing at all changed');
    assert.equal(w.files.size, 0);
  }
  // and an Admin is let through every one of them, as before (each on a fresh store)
  for (const [method, p, body, type] of ADMIN_ROUTES) {
    const w = await world();
    const res = await w.call(method, p, body, await w.token('admin'), type);
    assert.ok(res.status !== 401 && res.status !== 403, `admin: ${method} ${p} — ${res.status} ${JSON.stringify(res.json)}`);
  }
});

// v24308 — what a Manager brings for the Studio of an airport of theirs: a
// picture of its own, and the logo of the company that runs its screens. Both
// name the airport, and are refused for another one; an upload that names none
// stays with an Admin (ADMIN_ROUTES, above).
test('pictures and the company logo of an airport: its Managers and an Admin; never a User or another Manager', async () => {
  const routes = [];
  for (const airport of ['YQM', 'YHZ']) {
    routes.push({ what: 'the company logo of ' + airport, airport, method: 'PUT', path: '/api/studio/kit/' + airport, body: { logo: '/logos/a.png' } });
    // v24308 — a section kept for its other screens, a screen kept as a template
    const box = (id, x) => ({ id, type: 'box', enabled: true, order: 1, props: {}, layout: { x, y: 5, w: 20, h: 20 } }), canvas = { width: 1920, height: 1080 };
    routes.push({ what: 'a section kept by ' + airport, airport, method: 'PUT', path: '/api/studio/sections/' + airport + '/first', body: { name: 'Two', family: 'gids', canvas, modules: [box('box-a', 5), box('box-b', 40)] } });
    routes.push({ what: 'a template of ' + airport, airport, method: 'PUT', path: '/api/studio/templates/' + airport + '/first', body: { name: 'Ours', document: { name: 'x', family: 'gids', canvas, modules: [box('box-a', 5)] } } });
    routes.push({ what: 'a picture for ' + airport, airport, method: 'POST', path: '/api/media-library/upload?label=x&category=background&airport=' + airport, body: PNG, type: 'image/png' });
  }
  for (const who of ['admin', 'yqm', 'yhz', 'bare', 'wall']) for (const r of routes) {
    const w = await world(), t = await w.token(who), before = JSON.stringify([...w.kv.m.entries()]);
    const res = await w.call(r.method, r.path, r.body, t, r.type);
    assert.equal(res.status, allowed(who, r) ? 200 : 403, `${who}: ${r.what} — ${JSON.stringify(res.json)}`);
    if (!allowed(who, r)) { assert.equal(JSON.stringify([...w.kv.m.entries()]), before, `${who}: ${r.what} — nothing changed`); assert.equal(w.files.size, 0); }
  }
  // the account says which airports, on every request: taken away, the next one is refused
  const w = await world(), t = await w.token('yqm'), admin = await w.token('admin');
  assert.equal((await w.call('PUT', '/auth/users/yqm', { airports: ['YHZ'] }, admin)).status, 200);
  assert.equal((await w.call('POST', routes.find((r) => r.type).path, PNG, t, 'image/png')).status, 403);
  // a sign-in that claims the airport without having it
  assert.equal((await w.call('PUT', '/api/studio/kit/YQM', { logo: '' }, forge(w.env.JWT_SECRET, { sub: 'yhz', role: 'operator', airports: ['YQM'] }))).status, 403);
});

test('the list of screens: an Admin sees every one, a Manager only those of their airports, a User none', async () => {
  const w = await world();
  const ids = async (who) => { const r = await w.call('GET', '/api/screens', undefined, await w.token(who)); return r.status === 200 ? Object.keys(r.json.screens).sort() : r.status; };
  assert.deepEqual(await ids('admin'), ['GATE44', 'HFX222']);
  assert.deepEqual(await ids('yqm'), ['GATE44']);
  assert.deepEqual(await ids('yhz'), ['HFX222']);
  assert.deepEqual(await ids('bare'), []);
  assert.equal(await ids('wall'), 403);
  // removing a screen that is not there changes nothing, for anyone allowed at all
  assert.equal((await w.call('DELETE', '/api/screens/ZZZ222', undefined, await w.token('yqm'))).status, 200);
  assert.equal((await w.call('DELETE', '/api/screens/ZZZ222', undefined, await w.token('bare'))).status, 403);
});

test('a removed person is refused at once, everywhere, and a new account with the name does not revive the old sign-in', async () => {
  const w = await world();
  const admin = await w.token('admin');
  const old = await w.token('gone');
  assert.equal((await w.call('GET', '/api/me', undefined, old)).status, 200);
  assert.equal((await w.call('DELETE', '/auth/users/gone', undefined, admin)).status, 200);
  for (const r of AIRPORT_ROUTES) assert.equal((await w.call(r.method, r.path, r.body, old, r.type)).status, 401, 'removed: ' + r.what);
  assert.equal((await w.call('GET', '/api/me', undefined, old)).status, 401);
  assert.equal((await w.call('GET', '/api/airport-config', undefined, old)).status, 401, 'not even the list');
  // the same name made again, at once
  const made = await w.call('POST', '/auth/users', { username: 'gone', password: crypto.randomBytes(10).toString('hex'), role: 'operator', airports: ['YQM'] }, admin);
  assert.equal(made.status, 201);
  assert.equal((await w.call('PUT', '/api/airport-config/YQM', { logoSize: 'large' }, old)).status, 401, 'the old sign-in is not one of the new account');
  assert.equal(w.kept('airport:YQM').logoSize, 'small');
});

test('a lower role signs the person out at once; signing in again gives only the new role', async () => {
  const w = await world();
  const admin = await w.token('admin');
  const old = await w.token('down');
  assert.equal((await w.call('PUT', '/api/airport-config/YQM', { logoSize: 'medium' }, old)).status, 200, 'a Manager of YQM, before');
  assert.equal((await w.call('PUT', '/auth/users/down', { role: 'viewer' }, admin)).status, 200);
  // in the same second: the old sign-in is refused
  assert.equal((await w.call('GET', '/api/me', undefined, old)).status, 401);
  for (const r of AIRPORT_ROUTES) assert.equal((await w.call(r.method, r.path, r.body, old, r.type)).status, 401, 'lowered, old sign-in: ' + r.what);
  // a sign-in made right after the change counts, as a User
  const now = await w.token('down');
  const me = await w.call('GET', '/api/me', undefined, now);
  assert.equal(me.status, 200);
  assert.equal(me.json.role, 'viewer');
  assert.equal((await w.call('PUT', '/api/airport-config/YQM', { logoSize: 'large' }, now)).status, 403);
  assert.equal(w.kept('airport:YQM').logoSize, 'medium');
});

test('an Admin lowered to Manager loses the old sign-in; a higher role or other airports keep it, with the new rights at once', async () => {
  const w = await world();
  const admin = await w.token('admin');
  // a second Admin, so the first can be lowered
  w.kv.m.set('user:second', JSON.stringify(record('admin')));
  const second = await w.token('second');
  assert.equal((await w.call('PUT', '/auth/users/second', { role: 'operator', airports: ['YQM'] }, admin)).status, 200);
  assert.equal((await w.call('GET', '/auth/users', undefined, second)).status, 401, 'the Admin sign-in is gone');
  const again = await w.token('second');
  assert.equal((await w.call('GET', '/auth/users', undefined, again)).status, 403, 'and the new one is a Manager');
  assert.equal((await w.call('PUT', '/api/airport-config/YQM', { logoSize: 'large' }, again)).status, 200, 'of YQM');
  // a higher role: no sign-out, more at once
  const wall = await w.token('wall');
  assert.equal((await w.call('PUT', '/auth/users/wall', { role: 'operator', airports: ['YHZ'] }, admin)).status, 200);
  assert.equal((await w.call('GET', '/api/me', undefined, wall)).status, 200, 'raised: still signed in');
  assert.equal((await w.call('PUT', '/api/airport-config/YHZ', { logoSize: 'large' }, wall)).status, 200, 'raised: the new rights at once');
  // other airports: no sign-out, the old airport refused at once
  const yqm = await w.token('yqm');
  assert.equal((await w.call('PUT', '/auth/users/yqm', { airports: ['YHZ'] }, admin)).status, 200);
  assert.equal((await w.call('PUT', '/api/airport-config/YQM', { logoSize: 'medium' }, yqm)).status, 403, 'no longer a Manager of YQM');
  assert.equal((await w.call('PUT', '/api/airport-config/YHZ', { logoSize: 'medium' }, yqm)).status, 200, 'now a Manager of YHZ');
  // the airports taken away: changes nothing
  assert.equal((await w.call('PUT', '/auth/users/yqm', { airports: [] }, admin)).status, 200);
  assert.equal((await w.call('PUT', '/api/airport-config/YHZ', { logoSize: 'large' }, yqm)).status, 403);
});

test('an old sign-in after a new password is refused', async () => {
  const w = await world();
  const admin = await w.token('admin');
  const old = await w.token('yqm');
  await new Promise((r) => setTimeout(r, 1100));
  assert.equal((await w.call('PUT', '/auth/users/yqm', { password: crypto.randomBytes(10).toString('hex') }, admin)).status, 200);
  assert.equal((await w.call('PUT', '/api/airport-config/YQM', { logoSize: 'large' }, old)).status, 401);
});

test('a sign-in that claims more than its account gets only what the account has', async () => {
  const w = await world();
  // signed with the real secret, as only a leaked secret could make: the
  // account still decides
  const forged = forge(w.env.JWT_SECRET, { sub: 'wall', role: 'admin', name: 'x', airports: ['YQM', 'YHZ'] });
  const me = await w.call('GET', '/api/me', undefined, forged);
  assert.equal(me.json.role, 'viewer');
  assert.deepEqual(me.json.airports, []);
  for (const r of AIRPORT_ROUTES) assert.equal((await w.call(r.method, r.path, r.body, forged, r.type)).status, 403, 'forged: ' + r.what);
  for (const [method, p, body, type] of ADMIN_ROUTES) assert.equal((await w.call(method, p, body, forged, type)).status, 403, `forged: ${method} ${p}`);
  // a Manager claiming another airport
  const more = forge(w.env.JWT_SECRET, { sub: 'yqm', role: 'operator', airports: ['YQM', 'YHZ'] });
  assert.equal((await w.call('PUT', '/api/airport-config/YHZ', { logoSize: 'large' }, more)).status, 403);
  // a wrong secret, or a person who is not there
  assert.equal((await w.call('GET', '/api/me', undefined, forge('not-the-secret-' + crypto.randomBytes(8).toString('hex'), { sub: 'admin', role: 'admin' }))).status, 401);
  assert.equal((await w.call('GET', '/api/me', undefined, forge(w.env.JWT_SECRET, { sub: 'nobody', role: 'admin' }))).status, 401);
  assert.equal(w.kept('airport:YHZ').logoSize, 'small');
});

test('airports: an Admin sets them, as codes; the list and sign-in say them; never a password or a sessionsFrom', async () => {
  const w = await world();
  const admin = await w.token('admin');
  for (const bad of ['YQM', [12], ['Y'], ['YQM!'], new Array(101).fill('YQM')]) {
    assert.equal((await w.call('PUT', '/auth/users/bare', { airports: bad }, admin)).status, 400, JSON.stringify(bad).slice(0, 40));
  }
  assert.equal((await w.call('PUT', '/auth/users/bare', { airports: [' yqm', 'YHZ', 'yqm'] }, admin)).status, 200);
  assert.deepEqual(w.kept('user:bare').airports, ['YQM', 'YHZ']);
  const list = (await w.call('GET', '/auth/users', undefined, admin)).json.users;
  assert.deepEqual(list.find((u) => u.username === 'bare').airports, ['YQM', 'YHZ']);
  assert.deepEqual(list.find((u) => u.username === 'admin').airports, []);
  assert.doesNotMatch(JSON.stringify(list), /password|sessionsFrom|hash|salt/);
  const signed = await w.signIn('bare');
  assert.deepEqual(signed.json.user.airports, ['YQM', 'YHZ']);
  assert.doesNotMatch(JSON.stringify(signed.json.user), /password|sessionsFrom/);
  // a Manager cannot give themselves an airport
  assert.equal((await w.call('PUT', '/auth/users/yqm', { airports: ['YQM', 'YHZ'] }, await w.token('yqm'))).status, 403);
  assert.deepEqual(w.kept('user:yqm').airports, ['YQM']);
  // a new person: a bad list is refused, a good one kept
  assert.equal((await w.call('POST', '/auth/users', { username: 'n1', password: crypto.randomBytes(10).toString('hex'), role: 'operator', airports: 'YQM' }, admin)).status, 400);
  assert.equal((await w.call('POST', '/auth/users', { username: 'n2', password: PASS, role: 'operator', airports: ['yhz'] }, admin)).status, 201);
  assert.deepEqual(w.kept('user:n2').airports, ['YHZ']);
  assert.ok((await w.signIn('n2')).status === 200, 'a new person signs in at once');
});

test('the logo: a Manager names only a picture of ours, never another airport\'s file; removing settings only removes this airport\'s', async () => {
  const w = await world();
  const yqm = await w.token('yqm');
  const PICS = WORKER.match(/const R2_PUBLIC_BASE = "([^"]+)"/)[1];
  // an address anywhere else, or no address: refused, nothing kept
  for (const logo of [{ url: 'https://x.invalid/l.png' }, 'https://x.invalid/l.png', { r2Key: 'airports/yqm/logo.png' }, [1]]) {
    assert.equal((await w.call('PUT', '/api/airport-config/YQM', { logo }, yqm)).status, 400, JSON.stringify(logo));
  }
  assert.equal(w.kept('airport:YQM').logo, undefined);
  // fonts from other addresses are left out
  assert.equal((await w.call('PUT', '/api/airport-config/YQM', { customFonts: [{ url: 'https://x.invalid/f.woff2' }], logoSize: 'medium' }, yqm)).status, 200);
  assert.equal(w.kept('airport:YQM').customFonts, undefined);
  assert.equal(w.kept('airport:YQM').logoSize, 'medium');
  const r = await w.call('PUT', '/api/airport-config/YQM', { logo: { url: PICS + '/media-library/l.png', r2Key: 'airports/yhz/logo.png' } }, yqm);
  assert.equal(r.status, 200);
  assert.equal(w.kept('airport:YQM').logo.r2Key, undefined, 'the other airport\'s file is not kept');
  assert.equal((await w.call('PUT', '/api/airport-config/YQM', { logo: { url: PICS + '/media-library/l.png', r2Key: 'media-library/pic.png' } }, yqm)).status, 200);
  assert.equal(w.kept('airport:YQM').logo.r2Key, undefined, 'nor one of the media library');
  // the logo the airport has now, kept as it is with a new size, even from elsewhere
  w.kv.m.set('airport:YHZ', JSON.stringify({ logo: { url: 'https://fids.example.invalid/yhz.svg' } }));
  assert.equal((await w.call('PUT', '/api/airport-config/YHZ', { logo: { url: 'https://fids.example.invalid/yhz.svg', size: 'small' } }, await w.token('yhz'))).status, 200);
  // an Admin too names only a picture of ours (the address is written into
  // the boards), or a logo with no picture (its place only, as the old menu saves it)
  const admin0 = await w.token('admin');
  assert.equal((await w.call('PUT', '/api/airport-config/YQM', { logo: { url: 'https://x.invalid/l.png' } }, admin0)).status, 400);
  assert.equal((await w.call('PUT', '/api/airport-config/YQM', { logo: { url: PICS + '/media-library/l.png' } }, admin0)).status, 200);
  assert.equal((await w.call('PUT', '/api/airport-config/YQM', { logo: { position: 'left' } }, admin0)).status, 200);
  assert.equal((await w.call('PUT', '/api/airport-config/YQM', { logo: { position: 'left' } }, yqm)).status, 400, 'a Manager sends a picture');
  // its own file stays: since v24247 an upload is a picture of the media
  // library (with the airport logos), and the airport has it from there
  assert.equal((await w.call('POST', '/api/airport-config/YQM/logo', PNG, yqm, 'image/png')).status, 200);
  const up = w.kept('airport:YQM').logo;
  assert.equal(up.r2Key, undefined, 'the file is the library item\'s');
  const item = w.kept('media-library').items.find((i) => i.id === up.library_id);
  assert.ok(item && item.category === 'airport-logo' && up.url === PICS + '/' + item.r2Key, JSON.stringify(up));
  // deleting an airport's whole settings is refused for every role (v24226):
  // nothing is removed, the record and its files stay
  w.files.set('media-library/pic.png', 'x');
  w.kv.m.set('airport:YHZ', JSON.stringify({ logo: { url: 'u', r2Key: 'media-library/pic.png' } }));
  for (const who of ['admin', 'yqm', 'yhz', 'bare', 'wall']) {
    const keptYqm = w.kv.m.get('airport:YQM');
    const r = await w.call('DELETE', '/api/airport-config/YQM', undefined, await w.token(who));
    assert.equal(r.status, 405, who);
    assert.equal(w.kv.m.get('airport:YQM'), keptYqm, who + ': the record stays');
  }
  assert.equal(w.files.has(item.r2Key), true);
  assert.equal(w.files.has('media-library/pic.png'), true);
});

test('the last Admin stays, and the seeded Admin still signs in', async () => {
  const w = await world();
  const admin = await w.token('admin');
  assert.equal((await w.call('PUT', '/auth/users/admin', { role: 'operator' }, admin)).status, 409);
  assert.equal(w.kept('user:admin').role, 'admin');
  assert.equal((await w.call('GET', '/api/me', undefined, admin)).status, 200, 'a refused change ends nothing');
  // an empty store: the first sign-in makes the Admin, as before
  const mod = await import(workerPath);
  const kv = fakeKv();
  const secret = crypto.randomBytes(12).toString('hex');
  const env = { FIDS_USERS: kv, JWT_SECRET: crypto.randomBytes(24).toString('hex'), SEED_ADMIN_PASSWORD: secret };
  const res = await mod.default.fetch(new Request('https://fids-proxy.test/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.9' }, body: JSON.stringify({ username: 'admin', password: secret }) }), env, { waitUntil() {} });
  assert.equal(res.status, 200, 'the seeded Admin signs in');
  const t = (await res.json()).token;
  const me = await mod.default.fetch(new Request('https://fids-proxy.test/api/me', { headers: { Authorization: 'Bearer ' + t } }), env, { waitUntil() {} });
  assert.equal(me.status, 200);
  const who = await me.json();
  assert.equal(who.role, 'admin');
  assert.deepEqual(who.airports, [], 'an Admin needs no airport: it may change every one');
  assert.equal((await mod.default.fetch(new Request('https://fids-proxy.test/api/airport-config/YQM', { method: 'PUT', headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: JSON.stringify({ logoSize: 'large' }) }), env, { waitUntil() {} })).status, 200);
});

test('a logo address that would end its attribute is refused for everyone, and so is the airport one when it has such a character', async () => {
  const w = await world();
  const PICS = WORKER.match(/const R2_PUBLIC_BASE = "([^"]+)"/)[1];
  const bad = [
    PICS + '/x" onerror="alert(document.domain)" y="',
    PICS + "/x' onerror='alert(1)",
    PICS + '/x><script>alert(1)</script>',
    PICS + '/x y.png',
    PICS + '/x.png?v=1"',
    PICS + '/x\\y.png',
    PICS + '/x`y.png',
    PICS + '.evil.invalid/x.png',
    PICS + '/',
    'javascript:alert(1)'
  ];
  for (const who of ['admin', 'yqm']) {
    const t = await w.token(who);
    for (const url of bad) {
      const r = await w.call('PUT', '/api/airport-config/YQM', { logo: { url } }, t);
      assert.equal(r.status, 400, who + ': ' + url);
    }
  }
  assert.equal(w.kept('airport:YQM').logo, undefined, 'nothing kept');
  // a plain address of ours, an uploaded one with its time, are kept
  const yqm = await w.token('yqm');
  for (const url of [PICS + '/media-library/0b6f-4c1d.svg', PICS + '/airports/yqm/logo.png?v=1734400000000', PICS + '/media-library/a%20b.png']) {
    assert.equal((await w.call('PUT', '/api/airport-config/YQM', { logo: { url } }, yqm)).status, 200, url);
    assert.equal(w.kept('airport:YQM').logo.url, url);
  }
  // the logo kept now, from before: kept again only when its address is a plain one
  const odd = PICS + '/x" onerror="alert(1)';
  w.kv.m.set('airport:YHZ', JSON.stringify({ logo: { url: odd } }));
  for (const who of ['admin', 'yhz']) {
    assert.equal((await w.call('PUT', '/api/airport-config/YHZ', { logo: { url: odd, size: 'small' } }, await w.token(who))).status, 400, who);
  }
  // and it can still be taken off, or replaced
  assert.equal((await w.call('PUT', '/api/airport-config/YHZ', { logo: null }, await w.token('yhz'))).status, 200);
});

test('the file of the logo: a Manager keeps only this airport\'s own name for it, or the one kept now', async () => {
  const w = await world();
  const PICS = WORKER.match(/const R2_PUBLIC_BASE = "([^"]+)"/)[1];
  const yqm = await w.token('yqm');
  const put = (logo) => w.call('PUT', '/api/airport-config/YQM', { logo }, yqm);
  assert.equal((await put({ url: PICS + '/airports/yqm/logo.png?v=1', r2Key: 'airports/yqm/logo.png' })).status, 200);
  assert.equal(w.kept('airport:YQM').logo.r2Key, 'airports/yqm/logo.png');
  for (const key of ['airports/yqm/../yhz/logo.png', 'airports/yqm/other.png', 'airports/yqm/logo.png/x', 'airports/yqmx/logo.png']) {
    assert.equal((await put({ url: PICS + '/airports/yqm/logo.png?v=1', r2Key: key })).status, 200, key);
    assert.equal(w.kept('airport:YQM').logo.r2Key, undefined, key);
  }
  // a file an Admin named, kept as it is when the size changes (the page compares what it sent)
  w.kv.m.set('airport:YQM', JSON.stringify({ logo: { url: PICS + '/media-library/m.png', r2Key: 'media-library/m.png' } }));
  const r = await put({ url: PICS + '/media-library/m.png', r2Key: 'media-library/m.png', size: 'small' });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.config.logo, { url: PICS + '/media-library/m.png', r2Key: 'media-library/m.png', size: 'small' });
});

test('an uploaded logo is kept as one of five kinds of picture, with the type of its kind', async () => {
  const w = await world();
  const yqm = await w.token('yqm');
  const up = (body, type) => w.call('POST', '/api/airport-config/YQM/logo', body, yqm, type);
  // v24251 — the kind is read from the file itself: a page is refused, whatever
  // type it is sent as, and a picture is kept as what it is, whatever type it
  // is sent as (so never as the page type it may claim)
  const PAGE = new TextEncoder().encode('<!DOCTYPE html><html><script>alert(1)</script></html>');
  const TYPES = ['image/png', 'image/svg+xml', 'text/html', 'text/html; image/png', 'application/octet-stream', 'image/x-icon', 'image/svg', 'text/xml', 'constructor', 'toString', '__proto__'];
  for (const type of TYPES) {
    w.files.clear();
    assert.equal((await up(PAGE, type)).status, 415, type);
    assert.equal(w.files.size, 0, type + ': no file kept');
  }
  const b = (...p) => new Uint8Array(Buffer.concat(p.map((x) => Buffer.from(x, typeof x === 'string' ? 'latin1' : undefined))));
  const KINDS = [['png', 'image/png', PNG], ['jpg', 'image/jpeg', b([0xff, 0xd8, 0xff, 0xe0, 0, 0x10], 'JFIF')], ['webp', 'image/webp', b('RIFF', [26, 0, 0, 0], 'WEBPVP8L')],
    ['gif', 'image/gif', b('GIF89a', [1, 0, 1, 0])], ['svg', 'image/svg+xml', b('<svg xmlns="http://www.w3.org/2000/svg"/>'), 'image/svg+xml; charset=utf-8']];
  // v24251 — an SVG is stored as UTF-8 (stored), so it is read as it was checked
  for (const [ext, kept, body, stored] of KINDS) for (const type of TYPES) {
    w.files.clear();
    const r = await up(body, type);
    assert.equal(r.status, 200, type);
    // v24247 — a picture of the media library, one file per upload
    const key = [...w.files.keys()][0];
    assert.match(key, new RegExp('^media-library/[0-9a-f-]{36}\\.' + ext + '$'), type);
    assert.equal(w.files.size, 1, type);
    assert.equal(w.types.get(key), stored || kept, type);
    assert.ok(w.kept('airport:YQM').logo.url.endsWith('/' + key), type);
    assert.equal(w.kept('media-library').items.find((i) => i.r2Key === key).mimeType, kept, type);
  }
});

test('the boards site shows a logo as a picture only, never as a page that runs script', async () => {
  const before = globalThis.fetch;
  globalThis.fetch = async () => new Response('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', { status: 200, headers: { 'Content-Type': 'image/svg+xml' } });
  try {
    const mod = await import(path.join(ROOT, 'worker-entry.js'));
    const res = await mod.default.fetch(new Request('https://fids.orionconnected.com/logoimg?u=' + encodeURIComponent('https://pub-e392224bda1a4096843ed05df504ca91.r2.dev/airports/yqm/logo.svg')), {}, { waitUntil() {} });
    assert.equal(res.status, 200);
    await res.text();
    assert.equal(res.headers.get('Content-Type'), 'image/svg+xml');
    const csp = res.headers.get('Content-Security-Policy') || '';
    assert.match(csp, /default-src 'none'/);
    assert.match(csp, /(^|; )sandbox($|;)/);
    assert.doesNotMatch(csp, /script-src/);
    assert.equal(res.headers.get('X-Content-Type-Options'), 'nosniff');
    assert.equal(res.headers.get('Access-Control-Allow-Origin'), '*', 'the colours are still read from it');
  } finally {
    globalThis.fetch = before;
  }
});

test('the logo address reads from our own bucket only', async () => {
  const before = globalThis.fetch; let asked = 0;
  globalThis.fetch = async () => { asked++; return new Response('x', { status: 200, headers: { 'Content-Type': 'image/png' } }); };
  try {
    const mod = await import(path.join(ROOT, 'worker-entry.js'));
    const get = async (u) => (await mod.default.fetch(new Request('https://fids.orionconnected.com/logoimg?u=' + encodeURIComponent(u)), {}, { waitUntil() {} })).status;
    const own = 'pub-e392224bda1a4096843ed05df504ca91.r2.dev';
    for (const u of ['https://someone.r2.cloudflarestorage.com/bucket/a.png', 'https://pub-0.r2.dev/a.png', 'https://' + own + '.example.com/a.png', 'https://example.com/?' + own, 'http://' + own + '/a.png', 'https://' + own + '@example.com/a.png']) assert.equal(await get(u), 403, u);
    assert.equal(asked, 0, 'nothing was asked of another host');
    assert.equal(await get('https://' + own + '/airports/yqm/logo.png'), 200);
    assert.equal(asked, 1);
  } finally {
    globalThis.fetch = before;
  }
});

test('a Manager sends at most 256 KB to an airport, and is not told who else changed it', async () => {
  const w = await world();
  const yqm = await w.token('yqm');
  const big = { presets: [{ id: 'p1', name: 'x'.repeat(300 * 1024) }] };
  assert.equal((await w.call('PUT', '/api/airport-config/YQM', big, yqm)).status, 413);
  assert.equal(w.kept('airport:YQM').presets, undefined);
  assert.equal((await w.call('PUT', '/api/airport-config/YQM', big, await w.token('admin'))).status, 200, 'an Admin, as before');
  const r = await w.call('PUT', '/api/airport-config/YQM', { logoSize: 'large' }, yqm);
  assert.equal(r.status, 200);
  assert.equal('updatedBy' in r.json.config, false);
  assert.equal(w.kept('airport:YQM').updatedBy, 'yqm', 'the record keeps it');
  // the screens of their airport, without the names of who changed them
  w.kv.m.set('screens', JSON.stringify({ v: 1, screens: { GATE44: { ...SCREENS.GATE44, updatedBy: 'admin' } }, updatedBy: 'admin' }));
  const list = await w.call('GET', '/api/screens', undefined, yqm);
  assert.equal(list.status, 200);
  assert.doesNotMatch(JSON.stringify(list.json), /updatedBy|"admin"/);
  const all = await w.call('GET', '/api/screens', undefined, await w.token('admin'));
  assert.equal(all.json.screens.GATE44.updatedBy, 'admin', 'an Admin sees them');
});

test('a new password ends a sign-in made earlier in the same second; a sign-in is never dated more than a minute ahead', async () => {
  const w = await world();
  const admin = await w.token('admin');
  const old = await w.token('yqm');
  assert.equal((await w.call('PUT', '/auth/users/yqm', { password: crypto.randomBytes(10).toString('hex') }, admin)).status, 200);
  assert.equal((await w.call('GET', '/api/me', undefined, old)).status, 401, 'no wait needed');
  // an Admin changing their own password stays signed in with the new pass the answer carries
  const own = await w.call('PUT', '/auth/users/admin', { password: PASS }, admin);
  assert.equal(own.status, 200);
  assert.equal(typeof own.json.token, 'string');
  assert.equal((await w.call('GET', '/api/me', undefined, own.json.token)).status, 200, 'the new pass works at once');
  assert.equal((await w.call('GET', '/api/me', undefined, admin)).status, 401, 'the old one ends');
  // a sessionsFrom far ahead (a damaged record): the sign-in is dated at most a minute ahead, and so refused
  const rec = w.kept('user:yhz');
  rec.sessionsFrom = Math.floor(Date.now() / 1000) + 30 * 86400;
  w.kv.m.set('user:yhz', JSON.stringify(rec));
  const s = await w.signIn('yhz');
  assert.equal(s.status, 200);
  const iat = JSON.parse(Buffer.from(s.json.token.split('.')[1], 'base64url').toString()).iat;
  assert.ok(iat <= Math.floor(Date.now() / 1000) + 61, 'dated ' + (iat - Math.floor(Date.now() / 1000)) + ' s ahead');
  assert.equal((await w.call('GET', '/api/me', undefined, s.json.token)).status, 401);
});

test('the boards write the airport logo address as text in the gate banner and the gate footer', () => {
  const CORE = fs.readFileSync(path.join(ROOT, 'fids-current', 'js', 'fids-core.js'), 'utf8');
  assert.match(CORE, /'<img src="' \+ fidsEscHtml\(_apLogoTop\) \+ '" alt="' \+ fidsEscHtml\(_apNameTop\) \+ '"/);
  const foot = CORE.slice(CORE.indexOf("'<div class=\"g8-r5-airport\">'"), CORE.indexOf("'<div class=\"g8-r5-airport\">'") + 1500);
  assert.match(foot, /'<img src="'\+fidsEscHtml\(u\)\+'"/);
  assert.doesNotMatch(CORE, /'<img src="' \+ _apLogoTop|'<img src="'\+u\+'"/);
});

// ── THE SOURCE ─────────────────────────────────────────────────────────────
test('every write route is below the gate, and every handler is given the account, not the token', () => {
  const gate = WORKER.indexOf('if (path.startsWith("/auth/users") || path.startsWith("/api/")) {');
  assert.ok(gate > 0);
  const gateBody = WORKER.slice(gate, WORKER.indexOf('if (path === "/api/me"', gate));
  assert.match(gateBody, /const claims = await verifyJwt\(token, env\.JWT_SECRET\);/);
  assert.match(gateBody, /const payload = claims && await accountOf\(env, claims\);/);
  assert.match(gateBody, /if \(!payload\) \{?\s*return jsonResponse\(\{ error: "Invalid or expired token" \}, 401/);
  // the raw claims are used nowhere below the gate
  assert.doesNotMatch(WORKER.slice(WORKER.indexOf('if (path === "/api/me"', gate)), /\bclaims\b/, 'no route reads the token itself');
  // every write is registered inside the gate, but for these, which have no
  // sign-in and check their own secret (or none: sign-in itself)
  const OUTSIDE = ['/auth/login', '/subscriptions/refill', '/subscriptions/create-yqm', '/subscriptions/webhook/', '/webhook/flight', '/flights/cached/'];
  const router = WORKER.indexOf('async fetch(request, env, ctx)');
  const gateEnd = WORKER.indexOf('if (path.startsWith("/proxy/"))', gate);
  assert.ok(router > 0 && router < gate && gateEnd > gate);
  const outside = [];
  let inside = 0;
  for (const m of WORKER.slice(router).matchAll(/^.*request\.method === "(PUT|POST|DELETE|PATCH)".*$/gm)) {
    const at = router + m.index;
    if (at > gate && at < gateEnd) { inside++; continue; }
    outside.push(m[0].trim());
  }
  assert.ok(inside >= 20, 'the writes inside the gate: ' + inside);
  assert.equal(outside.length, OUTSIDE.length, 'writes outside the gate:\n' + outside.join('\n'));
  for (const line of outside) assert.ok(OUTSIDE.some((p) => line.includes('"' + p)), 'a write outside the gate: ' + line);
});

test('accountOf: the role and the airports are the account\'s; a lower role and a new account end older sign-ins', () => {
  const at = WORKER.indexOf('async function accountOf');
  const body = WORKER.slice(at, WORKER.indexOf('\n}', at));
  assert.match(body, /role: user\.role/);
  assert.match(body, /airports: airportList\(user\.airports\) \|\| \[\]/);
  assert.match(body, /payload\.iat \|\| 0\) >= user\.sessionsFrom/);
  const upd = WORKER.slice(WORKER.indexOf('async function handleUpdateUser'), WORKER.indexOf('__name(handleUpdateUser'));
  assert.match(upd, /RANK_OF_ROLE\[updates\.role\] < \(RANK_OF_ROLE\[user\.role\] \|\| 0\)[\s\S]{0,120}user\.sessionsFrom = Math\.max\(/);
  const create = WORKER.slice(WORKER.indexOf('async function handleCreateUser'), WORKER.indexOf('__name(handleCreateUser'));
  assert.match(create, /sessionsFrom: Math\.floor\(Date\.now\(\) \/ 1e3\) \+ 1/);
  // a token, or a hash, is never written to the log by these
  for (const fn of ['accountOf', 'handleLogin', 'handleUpdateUser', 'handleCreateUser', 'canChangeAirport', 'handleListScreens', 'handlePutScreen', 'handleDeleteScreen']) {
    const f = WORKER.indexOf('function ' + fn);
    const b = WORKER.slice(f, WORKER.indexOf('\n}', f));
    assert.doesNotMatch(b, /console\.(log|warn|error)\([^)]*(token|password|hash)/i, fn);
  }
});
