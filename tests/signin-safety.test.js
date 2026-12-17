'use strict';

// ══════════════════════════════════════════════════════════════════════════
// SIGN-IN AND ACCOUNTS.
//
//   - a new password is saved even where the platform refuses 210,000 rounds
//   - sign-in tries are counted, and a broken counter locks nobody out
//   - the role comes from the account on every request, not from the token:
//     a deleted account stops at once, and one moved down loses its rights
//   - the last admin account can be neither deleted nor moved down
//   - the first account is made on a sign-in only, and only with none at all
//   - public reads never carry an account name
//
// The worker runs as written against an in-memory KV. Every password and
// signing secret here is made up for the run.
// ══════════════════════════════════════════════════════════════════════════
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const workerPath = path.join(ROOT, 'workers', 'fids-proxy.js');
const PASS = crypto.randomBytes(12).toString('hex');

function fakeKv() {
  const m = new Map();
  return {
    m,
    async get(k) { return m.has(k) ? m.get(k) : null; },
    async put(k, v) { m.set(k, String(v)); },
    async delete(k) { m.delete(k); },
    async list(o) {
      const p = (o && o.prefix) || '';
      let keys = [...m.keys()].filter((k) => k.startsWith(p)).sort();
      if (o && o.limit) keys = keys.slice(0, o.limit);
      return { keys: keys.map((name) => ({ name })), list_complete: true };
    }
  };
}
function record(role) {
  const salt = crypto.randomBytes(16);
  return { password: { alg: 'pbkdf2-sha256', salt: salt.toString('base64'), iterations: 1000,
    hash: crypto.pbkdf2Sync(PASS, salt, 1000, 32, 'sha256').toString('base64') }, role, displayName: role };
}
async function world(accounts = { admin: 'admin', marie: 'operator', wall: 'viewer' }, extra) {
  const mod = await import(workerPath);
  const kv = fakeKv();
  const env = Object.assign({ FIDS_USERS: kv, JWT_SECRET: crypto.randomBytes(24).toString('hex') }, extra);
  for (const [n, role] of Object.entries(accounts)) kv.m.set('user:' + n, JSON.stringify(record(role)));
  async function call(method, p, body, token) {
    const headers = { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.7' };
    if (token) headers.Authorization = 'Bearer ' + token;
    const res = await mod.default.fetch(new Request('https://fids-proxy.test' + p, {
      method, headers, body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)) }), env, { waitUntil() {} });
    return { status: res.status, json: await res.json().catch(() => null), cors: res.headers.get('Access-Control-Allow-Origin') };
  }
  const signIn = async (username, password = PASS) => call('POST', '/auth/login', { username, password });
  const token = async (name) => (await signIn(name)).json.token;
  return { kv, env, call, signIn, token };
}

test('a new password is saved when the platform refuses the higher round count', async () => {
  const w = await world();
  const t = await w.token('admin');
  const real = crypto.webcrypto.subtle.deriveBits;
  const asked = [];
  crypto.webcrypto.subtle.deriveBits = function (a, k, n) {
    if (a && a.name === 'PBKDF2') { asked.push(a.iterations); if (a.iterations > 100000) return Promise.reject(new Error('iteration counts above 100000 are not supported')); }
    return real.call(this, a, k, n);
  };
  try {
    const next = crypto.randomBytes(10).toString('hex');
    const r = await w.call('POST', '/auth/users', { username: 'Luc.B', password: next, role: 'viewer' }, t);
    assert.equal(r.status, 201, JSON.stringify(r.json));
    assert.equal(r.json.user.username, 'luc.b', 'names are kept in lower case');
    assert.equal(JSON.parse(w.kv.m.get('user:luc.b')).password.iterations, 100000);
    assert.equal((await w.signIn('LUC.B', next)).status, 200, 'and the new person signs in');
    assert.ok(asked.includes(210000), 'the higher count is still tried first');
  } finally { crypto.webcrypto.subtle.deriveBits = real; }
});

test('too many tries answer 429 in plain words, and a broken counter locks nobody out', async () => {
  let left = 3; const keys = [];
  const w = await world(undefined, { LOGIN_LIMIT: { async limit({ key }) { keys.push(key); return { success: left-- > 0 }; } } });
  for (let i = 0; i < 3; i++) assert.equal((await w.signIn('admin', 'not-it')).status, 401);
  const r = await w.signIn('admin');
  assert.equal(r.status, 429);
  assert.match(r.json.error, /Wait a minute/);
  assert.equal(new Set(keys).size, 1, 'counted by address, not by name');
  const broken = await world(undefined, { LOGIN_LIMIT: { async limit() { throw new Error('down'); } } });
  assert.equal((await broken.signIn('admin')).status, 200);
  assert.equal((await (await world()).signIn('admin')).status, 200, 'no binding: sign-in still works');
  const cfg = fs.readFileSync(path.join(ROOT, 'workers', 'wrangler.fids-proxy.jsonc'), 'utf8');
  assert.match(cfg, /"ratelimits":\s*\[\s*\{\s*"name":\s*"LOGIN_LIMIT"/);
});

test('the role is the account\'s, on every request', async () => {
  const w = await world({ admin: 'admin', boss: 'admin' });
  const t = await w.token('boss');
  assert.equal((await w.call('GET', '/auth/users', undefined, t)).status, 200);
  w.kv.m.set('user:boss', JSON.stringify(record('viewer')));
  assert.equal((await w.call('GET', '/auth/users', undefined, t)).status, 403, 'moved down: no longer an admin, with the same token');
  assert.equal((await w.call('PUT', '/api/airport-config/YQM', { font: '' }, t)).status, 403);
  assert.equal((await w.call('GET', '/api/me', undefined, t)).json.role, 'viewer');
  w.kv.m.delete('user:boss');
  assert.equal((await w.call('GET', '/auth/users', undefined, t)).status, 401, 'deleted: signed out');
});

test('GET /api/me says who is signed in, and needs a sign-in', async () => {
  const w = await world();
  const r = await w.call('GET', '/api/me', undefined, await w.token('marie'));
  assert.equal(r.status, 200);
  assert.deepEqual([r.json.username, r.json.role], ['marie', 'operator']);
  assert.ok(r.json.expiresAt > Date.now());
  assert.equal((await w.call('GET', '/api/me')).status, 401);
});

test('the last admin account stays an admin and stays', async () => {
  const w = await world({ admin: 'admin', boss: 'admin' });
  const t = await w.token('boss');
  assert.equal((await w.call('DELETE', '/auth/users/Admin', undefined, t)).status, 200, 'one of two can go, whatever the capitals');
  assert.equal((await w.call('PUT', '/auth/users/boss', { role: 'viewer' }, t)).status, 409);
  assert.equal(JSON.parse(w.kv.m.get('user:boss')).role, 'admin');
  assert.equal((await w.call('DELETE', '/auth/users/boss', undefined, t)).status, 400, 'nobody deletes themselves');
  assert.equal((await w.call('DELETE', '/auth/users/nobody', undefined, t)).status, 404);
});

test('a refused change changes nothing', async () => {
  const w = await world();
  const t = await w.token('admin');
  const before = w.kv.m.get('user:marie');
  for (const body of [{ password: 'short' }, { password: PASS + 'x', role: 'king' }, 'not json']) {
    assert.equal((await w.call('PUT', '/auth/users/marie', body, t)).status, 400);
    assert.equal(w.kv.m.get('user:marie'), before);
  }
  for (const body of [{ username: 'a b', password: PASS, role: 'viewer' }, { username: 'ok', password: 'short', role: 'viewer' }, { username: 'ok', password: PASS, role: 'king' }, 'not json']) {
    assert.equal((await w.call('POST', '/auth/users', body, t)).status, 400);
  }
  assert.equal(w.kv.m.size, 3);
});

test('the first account is made on a sign-in only, and only with none at all', async () => {
  const seedPass = crypto.randomBytes(12).toString('hex');
  const empty = await world({}, { SEED_ADMIN_PASSWORD: seedPass });
  await empty.call('GET', '/');
  await empty.call('GET', '/api/airport-config/YQM');
  assert.equal(empty.kv.m.size, 0, 'a board request makes no account');
  assert.equal((await empty.signIn('admin', seedPass)).status, 200);
  const other = await world({ boss: 'admin' }, { SEED_ADMIN_PASSWORD: seedPass });
  assert.equal((await other.signIn('admin', seedPass)).status, 401);
  assert.equal(other.kv.m.has('user:admin'), false, 'a deleted "admin" does not come back by itself');
});

test('a sign-in with a bad body answers 400 the page can read', async () => {
  const w = await world();
  for (const body of ['not json', [], { username: 'admin' }, { username: {}, password: {} }]) {
    const r = await w.call('POST', '/auth/login', body);
    assert.equal(r.status, 400, JSON.stringify(body));
    assert.ok(r.cors);
  }
});

test('public reads never carry an account name', async () => {
  const w = await world();
  const by = 'marie';
  const put = (k, v) => w.kv.m.set(k, JSON.stringify(v));
  put('airport:YQM', { font: '', updatedAt: 5, updatedBy: by, logo: { url: 'https://x.test/a.png', uploadedBy: by } });
  put('overrides:YQM', { AC: { logo: 'x', updatedBy: by } });
  put('media-config', { airlines: {}, global: {}, updatedBy: by });
  put('media-library', { items: [{ id: '1', label: 'Clip', uploadedBy: by }] });
  put('media-assignments', { airlines: { AC: { ids: ['1'] } }, updatedBy: by });
  put('dry-dock', { v: 1, docked: ['KEF'], updatedBy: by });
  for (const p of ['/api/airport-config/YQM', '/api/airline-override/YQM', '/api/media-config', '/api/media-library', '/api/media-assignments', '/api/dry-dock']) {
    const r = await w.call('GET', p);
    assert.equal(r.status, 200, p);
    assert.doesNotMatch(JSON.stringify(r.json), /marie|updatedBy|uploadedBy/, p);
  }
  assert.equal((await w.call('GET', '/api/airport-config/YQM')).json.updatedAt, 5, 'everything else is as stored');
  assert.deepEqual((await w.call('GET', '/api/media-library')).json.items[0].label, 'Clip');
  assert.match(w.kv.m.get('airport:YQM'), /marie/, 'the stored record keeps it');
});

// ── after the review (Dec 17) ─────────────────────────────────────────────
test('a new password cannot start or end with a space (the boards trim what is typed)', async () => {
  const w = await world();
  const t = await w.token('admin');
  for (const pw of [' ' + crypto.randomBytes(8).toString('hex'), crypto.randomBytes(8).toString('hex') + ' ']) {
    const add = await w.call('POST', '/auth/users', { username: 'gate.crew', password: pw, role: 'viewer' }, t);
    assert.equal(add.status, 400);
    assert.equal(add.json.problem, 'password-spaces');
    const upd = await w.call('PUT', '/auth/users/wall', { password: pw }, t);
    assert.equal(upd.status, 400);
    assert.equal(upd.json.problem, 'password-spaces');
  }
  assert.equal(w.kv.m.has('user:gate.crew'), false);
  const inner = 'two words ' + crypto.randomBytes(4).toString('hex');
  assert.equal((await w.call('POST', '/auth/users', { username: 'gate.crew', password: inner, role: 'viewer' }, t)).status, 201, 'a space inside is fine');
});

test('a new password ends the sign-ins made before it; the person who changed their own stays signed in', async () => {
  const w = await world();
  const adminOld = await w.token('admin');
  const wallOld = await w.token('wall');
  await new Promise((r) => setTimeout(r, 1100));          // the next whole second
  const theirs = crypto.randomBytes(8).toString('hex');
  assert.equal((await w.call('PUT', '/auth/users/wall', { password: theirs }, adminOld)).status, 200);
  assert.equal((await w.call('GET', '/api/me', undefined, wallOld)).status, 401, 'the old sign-in of the person whose password changed ends');
  assert.equal((await w.signIn('wall', theirs)).status, 200, 'and the new password signs in');
  const mine = crypto.randomBytes(8).toString('hex');
  const own = await w.call('PUT', '/auth/users/admin', { password: mine }, adminOld);
  assert.equal(own.status, 200);
  assert.ok(own.json.token, 'changing your own password hands back a new sign-in');
  assert.equal((await w.call('GET', '/api/me', undefined, adminOld)).status, 401, 'the older admin sign-in ends too');
  const me = await w.call('GET', '/api/me', undefined, own.json.token);
  assert.equal(me.status, 200);
  assert.equal(me.json.role, 'admin');
  const list = await w.call('GET', '/auth/users', undefined, own.json.token);
  assert.ok(list.json.users.every((u) => !('sessionsFrom' in u) && !('password' in u)), 'the list never shows it');
});

test('with no admin left, the seed password brings "admin" back, and only then', async () => {
  const SEED = crypto.randomBytes(12).toString('hex');
  const none = await world({ marie: 'operator', wall: 'viewer' }, { SEED_ADMIN_PASSWORD: SEED });
  const back = await none.signIn('admin', SEED);
  assert.equal(back.status, 200, JSON.stringify(back.json));
  assert.equal(back.json.user.role, 'admin');
  assert.equal(JSON.parse(none.kv.m.get('user:admin')).role, 'admin');
  // an "admin" account moved down to viewer is moved back up, with the seed password
  const down = await world({ admin: 'viewer', wall: 'viewer' }, { SEED_ADMIN_PASSWORD: SEED });
  assert.equal((await down.signIn('admin', SEED)).json.user.role, 'admin');
  // an admin still exists: the seed password is just a wrong password
  const fine = await world({ boss: 'admin', wall: 'viewer' }, { SEED_ADMIN_PASSWORD: SEED });
  assert.equal((await fine.signIn('admin', SEED)).status, 401);
  assert.equal(fine.kv.m.has('user:admin'), false);
  // a wrong password, another name, or no seed set: nothing changes
  assert.equal((await none.signIn('wall', SEED)).status, 401);
  const noSeed = await world({ marie: 'operator' });
  assert.equal((await noSeed.signIn('admin', SEED)).status, 401);
  assert.equal(noSeed.kv.m.has('user:admin'), false);
  const wrong = await world({ marie: 'operator' }, { SEED_ADMIN_PASSWORD: SEED });
  assert.equal((await wrong.signIn('admin', SEED + 'x')).status, 401);
  assert.equal(wrong.kv.m.has('user:admin'), false);
});

test('sign-in tries from one IPv6 /64 share one count', async () => {
  const keys = [];
  const w = await world(undefined, { LOGIN_LIMIT: { async limit({ key }) { keys.push(key); return { success: true }; } } });
  const mod = await import(workerPath);
  for (const ip of ['2001:db8:12:34::1', '2001:0db8:0012:0034:ffff:1:2:3', '2001:db8:12:34:abcd::9', '203.0.113.7']) {
    await mod.default.fetch(new Request('https://fids-proxy.test/auth/login', { method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip },
      body: JSON.stringify({ username: 'wall', password: crypto.randomBytes(8).toString('hex') }) }), w.env, { waitUntil() {} });
  }
  assert.equal(keys[0], keys[1]);
  assert.equal(keys[1], keys[2]);
  assert.equal(keys[0], 'login:2001:db8:12:34::/64');
  assert.equal(keys[3], 'login:203.0.113.7');
});

test('a name that does not exist costs the same hashing as one that does', async () => {
  const w = await world();
  const real = crypto.webcrypto.subtle.deriveBits;
  let n = 0;
  crypto.webcrypto.subtle.deriveBits = function (a, k, b) { if (a && a.name === 'PBKDF2') n++; return real.call(this, a, k, b); };
  try {
    assert.equal((await w.signIn('zz-nobody', crypto.randomBytes(8).toString('hex'))).status, 401);
  } finally { crypto.webcrypto.subtle.deriveBits = real; }
  assert.ok(n >= 1, 'the unknown name still runs the password hash');
});
