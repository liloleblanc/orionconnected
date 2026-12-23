'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// v23751 — MEDIA UPLOADS STOPPED WORKING, AND THE CAUSE WAS NOT THE UPLOAD.
//
// The 24h token had aged out, every admin write was 401ing, and the board still
// presented as signed in — so an ended session read as a broken feature. The
// boards then held the admin writes of the media library (upload, stock
// pictures, a change of an item), a token reader of their own and a 401
// rescue for them.
//
// v24285 — those writes went with the old menu to the settings page, and with
// them the token reader and the rescue of the boards. What is held here now:
// no admin write of the library is left on a board, a session is judged in
// one place (fidsSession, both copies, the expiry checked), and the sign-in
// of the boards writes both copies.
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'fids-current', 'js', 'fids-core.js'), 'utf8');

// Brace-matched lift of a named function so the harness runs the REAL code.
function lift(name) {
  let at = SRC.indexOf('function ' + name + '(');
  assert.ok(at >= 0, `fids-core.js must still define ${name}`);
  // Keep the `async` modifier. Slicing from `function` drops it, and the lifted
  // body then throws "await is only valid in async functions" — which reads as
  // a broken test rather than a truncated lift.
  if (SRC.slice(Math.max(0, at - 6), at) === 'async ') at -= 6;
  let depth = 0;
  for (let k = SRC.indexOf('{', at); k < SRC.length; k++) {
    if (SRC[k] === '{') depth++;
    else if (SRC[k] === '}') { depth--; if (depth === 0) return SRC.slice(at, k + 1); }
  }
  throw new Error('unterminated ' + name);
}

// ── no admin write of the library is left on a board ───────────────────────

test('the boards hold no admin write of the media library, and no token reader or 401 rescue of their own', () => {
  for (const gone of ['uploadLibraryFile', 'vecteezySearchStock', 'vecteezyImportLibraryItem', 'updateLibraryItem', '_fidsAuthToken', '_fidsSaveAuthRescue']) {
    assert.equal(SRC.indexOf('function ' + gone + '('), -1, gone + ' is gone from fids-core.js');
  }
  // and no async function of the core sends a bearer token of its own: the
  // gate corrections and test flights go through fidsSession (_fidsOpsSend)
  const re = /async function (\w+)\([^)]*\)\s*\{/g;
  const senders = [];
  let m;
  while ((m = re.exec(SRC))) {
    let depth = 0; let body = '';
    for (let k = SRC.indexOf('{', m.index); k < SRC.length; k++) {
      if (SRC[k] === '{') depth++;
      else if (SRC[k] === '}') { depth--; if (depth === 0) { body = SRC.slice(m.index, k + 1); break; } }
    }
    if (/'Bearer ' \+/.test(body)) senders.push(m[1]);
  }
  assert.deepEqual(senders, [], 'no admin write with a token of its own: ' + senders.join(', '));
  const send = lift('_fidsOpsSend');
  assert.match(send, /s = fidsSession\(\)/, 'the corrections and test flights ask fidsSession for the session');
});

test('a session is judged in one place, both copies, the expiry checked', () => {
  const fn = lift('fidsSession');
  assert.ok(fn.indexOf("localStorage.getItem('fids_token')") >= 0
    && fn.indexOf("localStorage.getItem('fids_token')") < fn.indexOf("sessionStorage.getItem('fids_token')"),
    'the durable copy first, the per-tab mirror second');
  assert.match(lift('_fidsTokenSession'), /_fidsTokenExpired\(tok\)/, 'an expired copy is no session');
});

// ── the loop that made it unrecoverable ────────────────────────────────────

test('signing in on a board writes BOTH copies, not just the one nobody reads first', () => {
  // The loop behind the repeated ejections, and behind signing in again never
  // helping. The board's own login wrote sessionStorage alone, while
  // _fidsAuthToken() reads localStorage FIRST (v23492). A stale durable token —
  // left by an earlier sign-in on index.html or picker.html, where auth.js DOES
  // write localStorage — outranked every fresh login done on the board. So:
  //   sign in -> fresh token into sessionStorage
  //   next admin write -> _fidsAuthToken returns the OLD localStorage token
  //   401 -> thrown back to the modal -> sign in again -> identical outcome
  // Refreshing the copy nobody reads first cannot break that cycle.
  // Anchor on the login POST itself. 'LIVE_MODE = true' appears earlier in the
  // file (the session-restore block), so slicing to its first occurrence ran
  // backwards and searched an empty string — the test failed while the code was
  // correct, which is its own kind of useless.
  const at = SRC.indexOf("/auth/login'");
  assert.ok(at >= 0, 'the board login POST must still exist');
  const src = SRC.slice(at, at + 2000);
  assert.match(src, /localStorage\.setItem\('fids_token'/,
    'the board login must write the DURABLE copy — it is the one read first, ' +
    'so a login that skips it can be outranked by an expired token forever');
  assert.match(src, /sessionStorage\.setItem\('fids_token'/,
    'and the per-tab mirror, which thirteen direct readers still use');
});

// ── the session the boards read, and the one save of the board menu ────────
// Tokens made up here, signed by nothing and sent nowhere.
const vm = require('node:vm');
const MENU = fs.readFileSync(path.join(ROOT, 'fids-current', 'js', 'menu.js'), 'utf8');
function token(payload) {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64(payload) + '.sig';
}
const now = () => Math.floor(Date.now() / 1000);
const LIVE = token({ role: 'admin', exp: now() + 3600, iat: now() - 60 });
const DEAD = token({ role: 'admin', exp: now() - 3600, iat: now() - 90000 });
function store(seed) {
  const m = new Map(Object.entries(seed || {}));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), has: (k) => m.has(k) };
}
function liftFrom(src, name) {
  let at = src.indexOf('function ' + name + '(');
  assert.ok(at >= 0, name);
  if (src.slice(Math.max(0, at - 6), at) === 'async ') at -= 6;
  let depth = 0;
  for (let k = src.indexOf('{', at); k < src.length; k++) {
    if (src[k] === '{') depth++;
    else if (src[k] === '}') { depth--; if (depth === 0) return src.slice(at, k + 1); }
  }
  throw new Error('unterminated ' + name);
}
function board(local, session, answer) {
  const seen = { signedOut: 0, login: 0 };
  const ctx = {
    localStorage: store(local), sessionStorage: store(session), seen,
    atob: (s) => Buffer.from(s, 'base64').toString('binary'),
    fetch: async () => answer
  };
  vm.createContext(ctx);
  vm.runInContext([
    "var FIDS_ROLES = ['admin', 'operator', 'viewer']; var FIDS_SIGNED_OUT_KEY = 'fids_signed_out_iat';",
    ...['_fidsTokenExpired', '_fidsTokenPayload', '_fidsSignedOutIat', '_fidsTokenEndedBy', '_fidsTokenSession', '_fidsAirportList', 'fidsSession'].map(lift),
    liftFrom(MENU, '_acGetToken'), liftFrom(MENU, '_acFetch'),
    'function fidsSignOut() { seen.signedOut++; localStorage.removeItem("fids_token"); sessionStorage.removeItem("fids_token"); }',
    'function showLoginModal() { seen.login++; }'
  ].join('\n'), ctx);
  return ctx;
}

test('fidsSession: a live token is the session; an expired one is none; the durable copy first, the mirror when it is the only good one', () => {
  assert.equal(board({ fids_token: LIVE }).fidsSession().token, LIVE);
  assert.equal(board({ fids_token: DEAD }).fidsSession(), null, 'an expired token is no session');
  const other = token({ role: 'viewer', exp: now() + 3600, iat: now() - 30 });
  assert.equal(board({ fids_token: LIVE }, { fids_token: other }).fidsSession().token, LIVE, 'the durable copy first');
  assert.equal(board({}, { fids_token: LIVE }).fidsSession().token, LIVE, 'the per-tab copy when there is no durable one');
  assert.equal(board({ fids_token: DEAD }, { fids_token: LIVE }).fidsSession().token, LIVE, 'an expired durable copy does not hide a good per-tab one');
  assert.equal(board({ fids_token: token({ role: 'admin' }) }).fidsSession(), null, 'no expiry, no session');
  assert.equal(board({ fids_token: 'not-a-token' }).fidsSession(), null, 'unreadable, no session');
});

test('the save of the board menu: a 401 for a token that ran out ends the session and brings up the sign-in box', async () => {
  // the session ran out while the menu was open: no token is handed out, so the refusal ends it
  const b = board({ fids_token: DEAD }, {}, { status: 401, clone: () => ({ json: async () => ({}) }) });
  await b._acFetch('https://api.test/x', { method: 'PUT' });
  assert.deepEqual([b.seen.signedOut, b.seen.login], [1, 1]);
  // the worker says the token itself is no good (a new secret, a clock behind)
  const c = board({ fids_token: LIVE }, {}, { status: 401, clone: () => ({ json: async () => ({ error: 'Invalid or expired token' }) }) });
  await c._acFetch('https://api.test/x', { method: 'PUT' });
  assert.deepEqual([c.seen.signedOut, c.seen.login], [1, 1]);
});

test('the save of the board menu: any other refusal leaves a good session alone', async () => {
  for (const answer of [
    { status: 401, clone: () => ({ json: async () => ({ error: 'Not allowed for this airport' }) }) },
    { status: 403, clone: () => ({ json: async () => ({}) }) },
    { status: 500, clone: () => ({ json: async () => ({}) }) }
  ]) {
    const b = board({ fids_token: LIVE }, {}, answer);
    const res = await b._acFetch('https://api.test/x', { method: 'PUT' });
    assert.equal(res, answer, 'the answer goes back to the caller');
    assert.deepEqual([b.seen.signedOut, b.seen.login], [0, 0], 'status ' + answer.status + ': the session stays');
    assert.equal(b.localStorage.getItem('fids_token'), LIVE);
  }
});
