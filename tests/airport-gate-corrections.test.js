// ═══════════════════════════════════════════════════════════════════════════
// v24230 — GATE CORRECTIONS AND TEST FLIGHTS, FOR THE WHOLE AIRPORT.
//
// A correction staff make to a departure (its gate, status, new time,
// aircraft, a ready-made gate message) and a test flight were kept in the
// browser they were typed in. The worker keeps them now, for the airport
// (/api/airport-ops/{code}), with the rights of v24227: an Admin, or a
// Manager of that airport; a User and a signed-out screen never write. Every
// board of the airport reads them inside the airport settings it already
// reads every 10 seconds (ops), and the phone with its own refresh.
//
// Here: the worker as written, against a KV in memory, and the board code of
// fids-core.js and app.html, lifted and run against that same worker in this
// process (board A saves, board B never typed it and shows it). Nothing
// leaves this process: fetch to anywhere else is refused.
// ═══════════════════════════════════════════════════════════════════════════
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const FC = path.join(ROOT, 'fids-current');
const workerPath = path.join(ROOT, 'workers', 'fids-proxy.js');
const WORKER = fs.readFileSync(workerPath, 'utf8');
const CORE = fs.readFileSync(path.join(FC, 'js', 'fids-core.js'), 'utf8');
const APP = fs.readFileSync(path.join(FC, 'app.html'), 'utf8');
const BoardStrings = require(path.join(FC, 'js', 'board-strings.js'));
const PAGES = ['fids.html', 'gids.html', 'bids.html', 'traffic.html'].map((f) => [f, fs.readFileSync(path.join(FC, f), 'utf8')]);
const PASS = crypto.randomBytes(12).toString('hex');
const LANGS = ['en', 'fr', 'es', 'de', 'it', 'pt', 'ja', 'zh', 'ar'];
const BASE = 'https://fids-proxy.test';

// nothing in this file may reach the network
const realFetch = globalThis.fetch;
test.before(() => { globalThis.fetch = async (u) => { throw new Error('no network in this test: ' + String(u).slice(0, 60)); }; });
test.after(() => { globalThis.fetch = realFetch; });

// the clock, held: 23:30 in Moncton (AST, UTC-4) on 1 December 2026
const AST = (d, h, m) => Date.UTC(2026, 11, d, h + 4, m);
const realNow = Date.now;
let NOW = AST(1, 23, 30);
test.beforeEach(() => { NOW = AST(1, 23, 30); Date.now = () => NOW; });
test.afterEach(() => { Date.now = realNow; });

// ── the worker ──────────────────────────────────────────────────────────────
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
function record(role, airports) {
  const salt = crypto.randomBytes(16);
  const r = { password: { alg: 'pbkdf2-sha256', salt: salt.toString('base64'), iterations: 1000,
    hash: crypto.pbkdf2Sync(PASS, salt, 1000, 32, 'sha256').toString('base64') }, role, displayName: role, createdAt: '2026-01-01T00:00:00.000Z' };
  if (airports) r.airports = airports;
  return r;
}
const PEOPLE = { admin: ['admin'], yqm: ['operator', ['YQM']], yhz: ['operator', ['YHZ']], bare: ['operator'], wall: ['viewer'] };

async function world() {
  const mod = await import(workerPath);
  const kv = fakeKv();
  const env = { FIDS_USERS: kv, JWT_SECRET: crypto.randomBytes(24).toString('hex') };
  for (const [n, [role, airports]] of Object.entries(PEOPLE)) kv.m.set('user:' + n, JSON.stringify(record(role, airports)));
  kv.m.set('airport:YQM', JSON.stringify({ displayName: 'Moncton', updatedAt: 1700000000000 }));
  kv.m.set('airport:YHZ', JSON.stringify({ displayName: 'Halifax', updatedAt: 1700000000000 }));
  const raw = async (method, p, body, token, headers) => {
    const h = Object.assign({ 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.7' }, headers || {});
    if (token) h.Authorization = 'Bearer ' + token;
    return mod.default.fetch(new Request(BASE + p, { method, headers: h, body }), env, { waitUntil() {}, passThroughOnException() {} });
  };
  async function call(method, p, body, token) {
    const res = await raw(method, p, body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), token);
    return { status: res.status, json: await res.json().catch(() => null), allow: res.headers.get('Allow') };
  }
  const tokens = {};
  const token = async (name) => {
    if (tokens[name]) return tokens[name];
    const r = await call('POST', '/auth/login', { username: name, password: PASS });
    assert.equal(r.status, 200, name + ' signs in');
    return (tokens[name] = r.json.token);
  };
  // a board's fetch, answered by this worker (any other address is refused)
  const boardFetch = (url, how) => {
    const u = String(url);
    if (!u.startsWith(BASE + '/')) return Promise.reject(new Error('no network: ' + u.slice(0, 60)));
    const o = Object.assign({}, how || {});
    delete o.cache;
    return mod.default.fetch(new Request(u, o), env, { waitUntil() {}, passThroughOnException() {} });
  };
  const kept = (k) => JSON.parse(kv.m.get(k) || 'null');
  return { kv, env, call, raw, token, boardFetch, kept };
}
const fixBody = (o) => Object.assign({ flight: 'AC1987', sched: AST(2, 0, 20), tz: 'America/Moncton' }, o || {});
const testBody = (o) => Object.assign({ flight: 'AC1234', airline: 'AC', gate: '3', dest: 'YYZ', time: '23:55', tz: 'America/Moncton' }, o || {});

// ── lifting real code ───────────────────────────────────────────────────────
function lift(src, name, file) {
  const m = new RegExp('(^|\\n)[ \\t]*(async )?function ' + name + '\\(').exec(src);
  assert.ok(m, `${file || 'the source'} must define ${name}`);
  return block(src, m.index + m[1].length, name);
}
function liftVar(src, re, name) {
  const m = re.exec(src);
  assert.ok(m, 'the source must declare ' + name);
  return block(src, m.index, name) + ';';
}
function block(src, start, name) {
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
const line = (src, re, what) => { const m = re.exec(src); assert.ok(m, what + ' must be declared'); return m[0]; };

// ── a board: a small DOM, the lifted code, the worker for a network ─────────
function dom() {
  const all = [];
  class El {
    constructor(tag, id) {
      this.tagName = String(tag).toUpperCase(); this.id = id || ''; this.children = []; this.style = {}; this.value = ''; this._text = '';
      this.attrs = {}; this.options = []; this._ev = {}; const c = new Set(); this._c = c;
      this.classList = { add: (x) => c.add(x), remove: (x) => c.delete(x), contains: (x) => c.has(x), toggle: (x, on) => { const v = on === undefined ? !c.has(x) : !!on; if (v) c.add(x); else c.delete(x); return v; } };
      all.push(this);
    }
    set textContent(v) { this._text = String(v); if (v === '') this.children = []; }
    get textContent() { return this._text + this.children.map((k) => k.textContent).join(''); }
    appendChild(k) { this.children.push(k); k.parentNode = this; return k; }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
    addEventListener(t, fn) { (this._ev[t] = this._ev[t] || []).push(fn); }
    click() { (this._ev.click || []).forEach((fn) => fn({})); }
    insertAdjacentHTML() {}
    querySelector() { return null; }
    scrollIntoView() {}
    remove() {}
  }
  const ids = {};
  const make = (tag, id, cls) => { const e = new El(tag, id); if (cls) e.classList.add(cls); ids[id] = e; return e; };
  const document = {
    body: new El('body'),
    createElement: (t) => new El(t),
    getElementById: (id) => ids[id] || null,
    querySelectorAll: (sel) => sel === '.gov-input' || sel === '#overridePanel .gov-input' ? all.filter((e) => e._c.has('gov-input')) : [],
    addEventListener() {}
  };
  return { document, make, El, all };
}
const BOARD_FNS = ['_normAirportCode', '_pageAirport', '_fidsOpsTake', '_fidsOpsOf', 'fidsIsStreamScreen', 'fidsOpsFixFor', '_fidsOpsRestore',
  'fidsOpsApplyFix', '_fidsOpsTestRow', 'fidsOpsTestsShown', '_fidsOpsSig', '_fidsAirportOpsSync', '_fidsOpsRepaint', 'getOverrideForFlight',
  'applyOverrideToFlight', '_fidsOpsMay', 'toggleOverridePanel', 'loadOverrideFields', '_fidsOpsNote', '_fidsOpsSend', '_fidsOpsHm',
  'saveOverride', 'clearOverride', 'showAllOverrides', 'updateOverrideBtn', 'getOverrideMessage', '_fidsOpsMsgPair', '_fidsOpsMsgHtml',
  '_fidsOpsAirportTz', '_fidsOpsWall', '_fidsOpsNextTs', 'openTestFlight', 'closeTestFlight', 'submitTestFlight', 'removeTestFlight',
  '_fidsOpsToast', 'refreshAirportConfig', '_fidsTestFlightsLive', '_fidsDemoClockWanted', 'fidsLocalDateKey', '_gateLbl', '_gateFlightsAt',
  '_fidsEscape', '_fidsScreenId', 'fidsTestFlightsSeenHere',
  // the session (who may change this airport)
  '_fidsTokenExpired', '_fidsTokenPayload', '_fidsSignedOutIat', '_fidsTokenEndedBy', '_fidsTokenSession', '_fidsAirportList',
  'fidsSession', 'fidsSignedIn', 'fidsSignedInRole', 'fidsSignedInAirports', 'fidsCanEdit', 'fidsCanChangeAirport'];
const defines = (src, name) => new RegExp('(^|\\n)[ \\t]*(async )?function ' + name + '\\(').test(src);
let BOARD_SRC = null;
function boardSrc() {
  if (BOARD_SRC) return BOARD_SRC;
  const optional = (re) => { const m = re.exec(CORE); return m ? m[0] : ''; };
  BOARD_SRC = [
    line(CORE, /var FIDS_ROLES = \[[^\]]*\];/, 'FIDS_ROLES'),
    optional(/var FIDS_EDITOR_ROLES = \[[^\]]*\];/), optional(/var FIDS_SIGNED_OUT_KEY = '[^']+';/),
    line(CORE, /var FIDS_OPS_MATCH_MS = [^;]+;/, 'FIDS_OPS_MATCH_MS'), line(CORE, /var FIDS_OPS_MESSAGES = \[[^\]]*\];/, 'FIDS_OPS_MESSAGES'),
    line(CORE, /var _FIDS_OPS_FIELDS = \[[^\]]*\];/, '_FIDS_OPS_FIELDS'), 'var _fidsOpsCache = Object.create(null);', 'var _fidsOpsTestRows = Object.create(null);',
    liftVar(CORE, /var _FIDS_TEST_OP_NAMES = \{/, '_FIDS_TEST_OP_NAMES'), liftVar(CORE, /var _GATE_LBL = \{/, '_GATE_LBL'),
    'var _airportConfigCache = {};',
    ...BOARD_FNS.filter((n) => defines(CORE, n)).map((n) => lift(CORE, n, 'fids-core.js'))
  ].join('\n');
  return BOARD_SRC;
}
function board(w, o) {
  const opts = o || {};
  const d = dom();
  for (const id of ['govGate', 'govAircraft', 'govReg', 'govStatus', 'govRevisedTime', 'govMessage']) d.make('input', id, 'gov-input');
  for (const id of ['govFlightTag', 'govStatusMsg', 'govList', 'tfList', 'overrideBtn', 'testFlightBtn', 'screenTypeSel']) d.make('div', id);
  // v24232 — the airport panel closed, as the boards draw it (class ap-panel hidden):
  // one press of Esc now closes one layer, so an airport panel left open here
  // took a press of its own
  d.make('div', 'apPanel', 'hidden');
  for (const id of ['tfGate', 'tfAirline', 'tfFlight', 'tfDestIata', 'tfTime', 'tfStatus', 'tfEquip', 'tfOperator', 'tfMinutes']) d.make('input', id);
  d.make('div', 'overridePanel', 'gate-override-panel');
  const modal = d.make('div', 'testFlightModal'); modal.style.display = 'none';
  const sub = d.make('select', 'subScreenSel'); sub.options = ['1', '2', '3', '4', '7'].map((v) => ({ value: v }));
  d.make('input', 'apSel').value = 'YQM';
  const local = new Map(Object.entries(opts.local || {}));
  const store = { getItem: (k) => (local.has(k) ? local.get(k) : null), setItem: (k, v) => local.set(k, String(v)), removeItem: (k) => local.delete(k) };
  const lobby = [];
  const ctx = {
    document: d.document, localStorage: store, sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    console: { log() {}, warn() {}, error() {} }, JSON, Date, Math, Object, Array, String, Number, Boolean, RegExp, Error, Intl, Promise, Set, Map, URLSearchParams,
    encodeURIComponent, isFinite, parseInt, setTimeout: () => 0, clearTimeout() {}, alert() {},
    atob: (s) => Buffer.from(s, 'base64').toString('binary'), btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
    CustomEvent: function (t, i) { this.type = t; this.detail = i && i.detail; }, dispatchEvent() { return true; },
    location: { search: opts.search || '', href: 'https://yqm.orionconnected.com/gids' + (opts.search || '') },
    FIDS_API_BASE: BASE, fetch: w ? w.boardFetch : (() => Promise.reject(new Error('no network'))),
    AP: { YQM: { tz: 'America/Moncton' }, YHZ: { tz: 'America/Halifax' } },
    BoardStrings, langs: ['en', 'fr'], data: { dep: [], arr: [] },
    CALLSIGN_TO_IATA: { JZA: 'QK', ACA: 'AC' }, AIRLINE_NAME: { AC: 'Air Canada', QK: 'Jazz' }, CITY: { YYZ: 'Toronto' },
    formatCityIata: (n, c) => n + '-' + c, formatAircraft: (c) => 'type ' + c, aircraftCodeToIata: () => '',
    _gateCsPick: (x) => x, _gateFlightLive: () => true, _gateHoldYields: () => false, _heritageCode: () => '',
    render() { ctx.renders = (ctx.renders || 0) + 1; }, dedicatedRenderKey: '', subScreenVal: '4', screenType: 'gate',
    _applyScreenChrome() {}, updateSubScreens() {}, _placeLatLon: () => null, fetchTomorrowWeather() {}, _fidsDemoClockChanged() {},
    applyAirportConfigToBoard() {}, returnToLobby: () => lobby.push(1), renders: 0
  };
  ctx.window = ctx;
  if (opts.framed) ctx.top = {}; else ctx.top = ctx;
  ctx.self = ctx;
  vm.createContext(ctx);
  vm.runInContext(boardSrc(), ctx);
  if (opts.token) local.set('fids_token', opts.token);
  return { ctx, d, modal, lobby, run: (s) => vm.runInContext(s, ctx) };
}
// Waits until cond() holds, or fails after ms. A click starts a real round
// trip through the worker in this process (sign-in check, record read and
// write), which a fixed number of ticks does not always cover on a slow runner.
const until = async (cond, what, ms = 5000) => {
  const end = realNow() + ms;
  while (!cond()) {
    if (realNow() > end) throw new Error('timed out waiting for: ' + what);
    await new Promise((r) => setTimeout(r, 5));
  }
};
const depRow = (o) => Object.assign({ flight: 'AC1987', airline: 'AC', gate: '4', status: 'ontime', time: '00:20', upd: null, _sortTs: AST(2, 0, 20), _flightKey: 'AC1987', dest: 'Toronto-YYZ' }, o || {});

// ═══ the worker: who may write ═════════════════════════════════════════════

test('only an Admin or a Manager of the airport saves or removes a correction or a test flight; a User and a signed-out screen never write', async () => {
  const w = await world();
  const who = { admin: 200, yqm: 200, yhz: 403, bare: 403, wall: 403 };
  for (const [name, want] of Object.entries(who)) {
    const t = await w.token(name);
    const fix = await w.call('PUT', '/api/airport-ops/YQM/fixes', fixBody({ gate: '7' }), t);
    assert.equal(fix.status, want, name + ' saves a correction at YQM');
    const tst = await w.call('POST', '/api/airport-ops/YQM/tests', testBody(), t);
    assert.equal(tst.status, want, name + ' adds a test flight at YQM');
    const delFix = await w.call('DELETE', '/api/airport-ops/YQM/fixes/AC1987_2026-12-02', undefined, t);
    assert.equal(delFix.status, want, name + ' removes a correction at YQM');
    if (want === 200) {
      const del = await w.call('DELETE', '/api/airport-ops/YQM/tests/' + tst.json.id, undefined, t);
      assert.equal(del.status, 200, name + ' removes a test flight');
    }
  }
  // the Manager of Halifax writes Halifax
  assert.equal((await w.call('PUT', '/api/airport-ops/YHZ/fixes', fixBody({ gate: '2', tz: 'America/Halifax' }), await w.token('yhz'))).status, 200);
  // signed out: the /api/ gate refuses before anything is read
  assert.equal((await w.call('PUT', '/api/airport-ops/YQM/fixes', fixBody({ gate: '7' }))).status, 401);
  assert.equal((await w.call('POST', '/api/airport-ops/YQM/tests', testBody())).status, 401);
  assert.equal((await w.call('PUT', '/api/airport-ops/YQM/fixes', fixBody({ gate: '7' }), 'not.a.token')).status, 401);
  // nothing a refused person sent was kept
  const ops = w.kept('airport:YQM').ops;
  assert.deepEqual(Object.keys(ops.fixes), [], 'every correction saved was removed again');
  assert.equal(ops.tests.length, 0);
  // anyone signed in reads them; the public settings carry them without names
  assert.equal((await w.call('GET', '/api/airport-ops/YQM', undefined, await w.token('wall'))).status, 200);
});

test('a wrong method is 405 with Allow; a bad body, a bad field or a bad id is 400; too much is 413', async () => {
  const w = await world();
  const t = await w.token('yqm');
  for (const [m, p, allow] of [['POST', '/api/airport-ops/YQM/fixes', 'PUT'], ['GET', '/api/airport-ops/YQM/fixes', 'PUT'],
    ['PUT', '/api/airport-ops/YQM/tests', 'POST'], ['PUT', '/api/airport-ops/YQM/fixes/AC1_2026-12-01', 'DELETE'],
    ['GET', '/api/airport-ops/YQM/tests/abcdef123456', 'DELETE'], ['DELETE', '/api/airport-ops/YQM', 'GET']]) {
    const r = await w.call(m, p, m === 'GET' || m === 'DELETE' ? undefined : {}, t);
    assert.equal(r.status, 405, m + ' ' + p);
    assert.equal(r.allow, allow, m + ' ' + p + ' says what it takes');
  }
  const bad = {
    'a status word the boards do not know': fixBody({ status: 'Boarding soon' }),
    'a status in capitals': fixBody({ status: 'DELAYED' }),
    'free text for a message': fixBody({ msg: 'Flight cancelled, see agent' }),
    'a message id that is not one': fixBody({ msg: 'zones' }),
    'a gate that is words': fixBody({ gate: 'Gate four please' }),
    'a gate too long': fixBody({ gate: '1234567' }),
    'a gate with markup': fixBody({ gate: '<b>4' }),
    'a registration with symbols': fixBody({ reg: 'C-F$NQ' }),
    'a type too long': fixBody({ aircraft: 'BOEING737' }),
    'an equipment code too long': fixBody({ equip: '73HXX' }),
    'a time that is not HH:MM': fixBody({ revised: '7:05 pm' }),
    'an hour past 23': fixBody({ revised: '24:10' }),
    'no flight number': fixBody({ flight: '' }),
    'a flight number that is a sentence': fixBody({ flight: 'Flight to Toronto' }),
    'no schedule': fixBody({ sched: undefined }),
    'a schedule a week away': fixBody({ sched: AST(9, 0, 20) }),
    'no time zone for the airport': fixBody({ tz: 'Moncton time' })
  };
  for (const [what, body] of Object.entries(bad)) {
    const r = await w.call('PUT', '/api/airport-ops/YQM/fixes', body, t);
    assert.equal(r.status, 400, what);
    assert.equal(typeof r.json.error, 'string', what + ': says why');
  }
  const badTests = {
    'a destination typed as a name': testBody({ dest: 'Toronto' }),
    'a status word the boards do not know': testBody({ status: 'finalcall' }),
    'a time in 12-hour form': testBody({ time: '11:55 p.m.' }),
    'no airline': testBody({ airline: '' }),
    'an airline of four letters': testBody({ airline: 'ACAX' }),
    'no gate': testBody({ gate: '' }),
    'zero minutes': testBody({ minutes: 0 }),
    'more than four hours': testBody({ minutes: 241 }),
    'minutes as words': testBody({ minutes: '30' })
  };
  for (const [what, body] of Object.entries(badTests)) {
    const r = await w.call('POST', '/api/airport-ops/YQM/tests', body, t);
    assert.equal(r.status, 400, 'test flight: ' + what);
  }
  assert.equal((await w.call('PUT', '/api/airport-ops/YQM/fixes', 'not json', t)).status, 400, 'a body that is not JSON');
  assert.equal((await w.call('PUT', '/api/airport-ops/YQM/fixes', '[1,2]', t)).status, 400, 'a list for a body');
  assert.equal((await w.call('PUT', '/api/airport-ops/YQM/fixes', fixBody({ pad: 'x'.repeat(5000) }), t)).status, 413, 'too much at once');
  assert.equal((await w.call('DELETE', '/api/airport-ops/YQM/fixes/..%2Fuser%3Aadmin', undefined, t)).status, 404, 'a path that is not ours is no route');
  assert.equal((await w.call('DELETE', '/api/airport-ops/YQM/fixes/AC1987', undefined, t)).status, 400, 'a correction id is FLIGHT_DAY');
  assert.equal((await w.call('DELETE', '/api/airport-ops/YQM/tests/NOT-ONE', undefined, t)).status, 400, 'a test id is ours');
  assert.equal((await w.call('PUT', '/api/airport-ops/Y%20QM/fixes', fixBody(), t)).status, 404, 'an airport code is letters and digits');
  // nothing refused was kept
  const ops = (w.kept('airport:YQM') || {}).ops;
  assert.ok(!ops || (Object.keys(ops.fixes).length === 0 && ops.tests.length === 0), 'nothing refused was kept');
});

test('a correction is kept per airport, per flight and day, in the time zone of the airport, across midnight', async () => {
  const w = await world();
  const t = await w.token('yqm');
  // AC1987 is due out at 23:50 Moncton time on 1 December (03:50 UTC on the 2nd)
  // and is now expected at 00:30: the next morning, at the airport.
  const sched = AST(1, 23, 50);
  const r = await w.call('PUT', '/api/airport-ops/YQM/fixes', fixBody({ sched, gate: '7', status: 'delayed', revised: '00:30', msg: 'deIcing', aircraft: 'dh8d', reg: 'c-gkqa', equip: 'dh4' }), t);
  assert.equal(r.status, 200);
  assert.equal(r.json.key, 'AC1987_2026-12-01', 'the day of the airport, not the day in UTC');
  const fx = r.json.ops.fixes['AC1987_2026-12-01'];
  assert.equal(fx.revTs, AST(2, 0, 30), '00:30 the next morning in Moncton');
  assert.equal(fx.gate, '7');
  assert.equal(fx.aircraft, 'DH8D', 'codes are kept in capitals');
  assert.equal(fx.reg, 'C-GKQA');
  assert.equal(fx.equip, 'DH4');
  assert.equal(fx.msg, 'deIcing');
  assert.equal(fx.updatedBy, undefined, 'no name goes back to the screen');
  assert.equal(fx.expires, AST(2, 0, 30) + 3 * 3600000, 'it ends 3 hours past its new time, when the board drops the row');
  // kept with its author, and the look stamp untouched
  const rec = w.kept('airport:YQM');
  assert.equal(rec.ops.fixes['AC1987_2026-12-01'].updatedBy, 'yqm');
  assert.equal(rec.updatedAt, 1700000000000, 'a correction never moves the look stamp of the airport');
  assert.equal(rec.displayName, 'Moncton', 'the rest of the record is as it was');
  // the same flight the next evening is another correction
  const r2 = await w.call('PUT', '/api/airport-ops/YQM/fixes', fixBody({ sched: AST(2, 23, 50), status: 'cancelled' }), t);
  assert.equal(r2.json.key, 'AC1987_2026-12-02');
  assert.equal(Object.keys(r2.json.ops.fixes).length, 2);
  // a time before midnight for a flight after it is the evening before
  const r3 = await w.call('PUT', '/api/airport-ops/YQM/fixes', fixBody({ flight: 'PD924', sched: AST(2, 0, 20), revised: '23:58' }), t);
  assert.equal(r3.json.ops.fixes['PD924_2026-12-02'].revTs, AST(1, 23, 58));
  // the public settings carry them, without names, and the look as it was
  const pub = await w.call('GET', '/api/airport-config/YQM');
  assert.equal(pub.status, 200);
  assert.equal(pub.json.displayName, 'Moncton');
  assert.equal(pub.json.ops.fixes['AC1987_2026-12-01'].gate, '7');
  assert.ok(!JSON.stringify(pub.json).includes('updatedBy'), 'no author in what screens read');
  // an empty correction removes it; so does Remove
  const e = await w.call('PUT', '/api/airport-ops/YQM/fixes', fixBody({ sched: AST(2, 23, 50) }), t);
  assert.equal(e.json.removed, true);
  const d = await w.call('DELETE', '/api/airport-ops/YQM/fixes/AC1987_2026-12-01', undefined, t);
  assert.equal(d.status, 200);
  assert.deepEqual(Object.keys(d.json.ops.fixes), ['PD924_2026-12-02']);
});

test('corrections and test flights end by themselves: a correction when its flight leaves the board, a test flight at its end time', async () => {
  const w = await world();
  const t = await w.token('admin');
  await w.call('PUT', '/api/airport-ops/YQM/fixes', fixBody({ gate: '7' }), t);
  const a = await w.call('POST', '/api/airport-ops/YQM/tests', testBody(), t);
  const b = await w.call('POST', '/api/airport-ops/YQM/tests', testBody({ flight: 'AC1235', minutes: 240 }), t);
  assert.equal(a.json.ops.tests[0].until, NOW + 30 * 60000, 'a test flight shows 30 minutes unless chosen');
  assert.equal(b.json.ops.tests[1].until, NOW + 240 * 60000, 'and 4 hours at most');
  assert.equal(a.json.ops.tests[0].sched, AST(1, 23, 55), '23:55 at the airport, today');
  const tomorrow = await w.call('POST', '/api/airport-ops/YQM/tests', testBody({ flight: 'AC1236', time: '06:15', minutes: 240 }), t);
  assert.equal(tomorrow.json.ops.tests[2].sched, AST(2, 6, 15), 'a time already gone by more than an hour is tomorrow');
  const read = async () => (await w.call('GET', '/api/airport-ops/YQM', undefined, t)).json.ops;
  NOW = AST(2, 0, 1);
  let ops = await read();
  assert.deepEqual(ops.tests.map((x) => x.flight), ['AC1235', 'AC1236'], 'the 30-minute test flight has ended');
  assert.equal(Object.keys(ops.fixes).length, 1, 'the correction is there while its flight is on the board');
  NOW = AST(2, 3, 21);
  ops = await read();
  assert.equal(Object.keys(ops.fixes).length, 0, 'gone once its flight has left the board');
  assert.deepEqual(ops.tests.map((x) => x.flight), ['AC1235', 'AC1236']);
  NOW = AST(2, 3, 31);
  assert.deepEqual((await read()).tests.map((x) => x.flight), [], 'four hours after they were added, both have ended');
  // and the next save drops what has ended from the record itself
  await w.call('PUT', '/api/airport-ops/YQM/fixes', fixBody({ flight: 'WS3338', sched: AST(2, 6, 0), status: 'boarding' }), t);
  assert.deepEqual(Object.keys(w.kept('airport:YQM').ops.fixes), ['WS3338_2026-12-02']);
});

test('an airport with no settings of its own gets a record of corrections that the airport list does not show', async () => {
  const w = await world();
  const t = await w.token('admin');
  assert.equal((await w.call('PUT', '/api/airport-ops/YYG/fixes', fixBody({ gate: '2', tz: 'America/Halifax' }), t)).status, 200);
  assert.ok(w.kept('airport:YYG').ops, 'kept for the airport');
  const list = await w.call('GET', '/api/airport-config', undefined, t);
  assert.equal(list.status, 200);
  assert.ok(!JSON.stringify(list.json).includes('YYG'), 'a record that holds only corrections is not an airport with settings');
  assert.ok(JSON.stringify(list.json).includes('YQM'));
  // (review) nor an airport of the font list of the Admin
  const fonts = await w.call('GET', '/api/bulk-font', undefined, t);
  assert.equal(fonts.status, 200);
  assert.ok(!('YYG' in fonts.json.airports), 'the font list leaves it out');
  assert.ok('YQM' in fonts.json.airports);
});

test('(review) a gate or a registration that is a word is refused: the boards print both as typed', async () => {
  const w = await world();
  const t = await w.token('yqm');
  for (const [what, body] of Object.entries({
    'a gate that is a word': fixBody({ gate: 'CLOSED' }),
    'a gate of two letters': fixBody({ gate: 'NO' }),
    'a registration that is two words': fixBody({ reg: 'CALL-AGENT' }),
    'a registration that is one word': fixBody({ reg: 'DELAYED' })
  })) {
    const r = await w.call('PUT', '/api/airport-ops/YQM/fixes', body, t);
    assert.equal(r.status, 400, what);
    assert.equal(typeof r.json.error, 'string', what + ': says why');
  }
  assert.equal((await w.call('POST', '/api/airport-ops/YQM/tests', testBody({ gate: 'FULL' }), t)).status, 400, 'a test flight at gate FULL');
  // real ones pass: a gate with a digit or of one letter, a mark and a dash, or one run with a digit
  for (const [gate, reg] of [['4', 'C-FSNQ'], ['15B', 'N123AB'], ['C-3', '9H-AEO'], ['A', 'JA801A'], ['D24', 'B-18901']]) {
    const r = await w.call('PUT', '/api/airport-ops/YQM/fixes', fixBody({ gate, reg }), t);
    assert.equal(r.status, 200, gate + ' ' + reg);
  }
});

test('(review) a write the store refuses is said (503, JSON), never lost without a word', async () => {
  const w = await world();
  const t = await w.token('yqm');
  const before = w.kv.m.get('airport:YQM');
  w.kv.put = async () => { throw new Error('KV PUT failed: 429 Too Many Requests'); };
  const r = await w.call('PUT', '/api/airport-ops/YQM/fixes', fixBody({ gate: '7' }), t);
  assert.equal(r.status, 503);
  assert.match(r.json.error, /Not saved/, 'the panel shows why');
  const tst = await w.call('POST', '/api/airport-ops/YQM/tests', testBody(), t);
  assert.equal(tst.status, 503, 'a test flight too');
  assert.equal(w.kv.m.get('airport:YQM'), before, 'the record is as it was');
});

// ═══ the boards ════════════════════════════════════════════════════════════

test('a correction saved on one gate screen shows on every board of the airport: the flight moves to the gate typed, and leaves the old one', async () => {
  const w = await world();
  const yqm = await w.token('yqm');
  // board A: the gate 4 screen, where a Manager of Moncton types the correction
  const A = board(w, { token: yqm });
  A.ctx.data.dep = [depRow()];
  A.ctx._gateCurrentFlight = A.ctx.data.dep[0];
  A.ctx.toggleOverridePanel();
  assert.equal(A.d.document.getElementById('overridePanel').classList.contains('open'), true, 'the Manager opens the panel');
  A.d.document.getElementById('govGate').value = '7';
  A.d.document.getElementById('govStatus').value = 'boarding';
  A.d.document.getElementById('govMessage').value = 'carryOn';
  const r = await A.ctx.saveOverride();
  assert.equal(r.status, 200, 'saved for the airport');
  // board B: another screen of the airport, signed out, that typed nothing
  const B = board(w, {});
  B.ctx.data.dep = [depRow(), depRow({ flight: 'PD924', gate: '7', _sortTs: AST(2, 6, 0), _flightKey: 'PD924' })];
  assert.deepEqual(B.ctx._gateFlightsAt('4').map((f) => f.flight), ['AC1987'], 'before: AC1987 at gate 4');
  const before = B.ctx.renders;
  await B.ctx.refreshAirportConfig('YQM');   // the 10-second read of the airport settings
  assert.ok(B.ctx.renders > before, 'what the rows show changed, and the board painted again');
  assert.deepEqual(B.ctx._gateFlightsAt('7').map((f) => f.flight), ['AC1987', 'PD924'], 'the gate 7 screen shows it');
  assert.deepEqual(B.ctx._gateFlightsAt('4').map((f) => f.flight), [], 'the gate 4 screen no longer does');
  const row = B.ctx.data.dep.find((f) => f.flight === 'AC1987');
  assert.equal(row.status, 'boarding');
  assert.equal(row._stExplicit, true, 'the word of the airport');
  assert.equal(B.ctx.getOverrideMessage('AC1987', row), 'carryOn');
  assert.match(B.ctx._fidsOpsMsgHtml(row, false), /Cabin space is limited/, 'the ready-made message, in English');
  assert.match(B.ctx._fidsOpsMsgHtml(row, false), /L’espace en cabine est limité/, 'and in French');
  // a new feed list comes in: the correction is on it again, before the gates are tracked
  B.ctx.data.dep = [depRow()];
  B.ctx._fidsAirportOpsSync('feed');
  assert.equal(B.ctx.data.dep[0].gate, '7');
  // removed in one tap on board A: board B puts the gate of the feed back
  const c = await A.ctx.clearOverride();
  assert.equal(c.status, 200);
  await B.ctx.refreshAirportConfig('YQM');
  B.ctx._fidsAirportOpsSync('poll');
  assert.equal(B.ctx.data.dep[0].gate, '4', 'the gate of the feed again');
  assert.equal(B.ctx.data.dep[0].status, 'ontime');
  assert.equal(B.ctx.data.dep[0]._opsOrig, undefined, 'nothing of the correction is left on the row');
});

test('a new time is read at the airport, whatever the clock of the computer that typed it', async () => {
  const w = await world();
  const A = board(w, { token: await w.token('yqm') });
  A.ctx.data.dep = [depRow({ _sortTs: AST(1, 23, 50), time: '23:50' })];
  A.ctx._gateCurrentFlight = A.ctx.data.dep[0];
  A.d.document.getElementById('govRevisedTime').value = '00:30';
  await A.ctx.saveOverride();
  A.ctx._fidsAirportOpsSync('saved');
  const row = A.ctx.data.dep[0];
  assert.equal(row.upd, '00:30');
  assert.equal(row._revTs, AST(2, 0, 30), '00:30 the next morning in Moncton, from any computer');
});

test('a Manager of another airport, a User and a signed-out screen send nothing from a board', async () => {
  const w = await world();
  for (const tok of [await w.token('yhz'), await w.token('wall'), null]) {
    const B = board(w, tok ? { token: tok } : {});
    B.ctx.data.dep = [depRow()];
    B.ctx._gateCurrentFlight = B.ctx.data.dep[0];
    B.ctx.toggleOverridePanel();
    assert.equal(B.d.document.getElementById('overridePanel').classList.contains('open'), false);
    B.ctx.openTestFlight();
    assert.equal(B.modal.style.display, 'none');
    assert.equal(await B.ctx.saveOverride(), null);
    assert.equal(await B.ctx.submitTestFlight(), null);
  }
  assert.equal(w.kept('airport:YQM').ops, undefined, 'nothing reached the record');
});

test('a test flight shows on every paired TV of the airport and to signed-in staff until its end, never on a public board or a stream screen', async () => {
  const w = await world();
  const A = board(w, { token: await w.token('admin') });
  A.ctx.openTestFlight();
  assert.equal(A.modal.style.display, 'flex');
  assert.equal(A.d.document.getElementById('tfTime').value, '00:30', 'the time box opens filled: an hour from now at the airport, HH:MM');
  for (const [id, v] of Object.entries({ tfGate: '3', tfAirline: 'jza', tfFlight: 'JZA 8800', tfDestIata: 'yyz', tfStatus: 'boarding', tfOperator: '', tfMinutes: '60' })) A.d.document.getElementById(id).value = v;
  const p = A.ctx.submitTestFlight();
  assert.equal(A.ctx._testFlights.length, 1, 'shown in this tab while the worker is asked');
  assert.equal(A.ctx._fidsDemoClockWanted(), false, 'and that never turns the 10:10 demo clock on');
  const r = await p;
  assert.equal(r.status, 200);
  assert.equal(A.ctx._testFlights.length, 0, 'the airport carries it now');
  const t = r.json.ops.tests[0];
  assert.equal(t.airline, 'JZA', 'a three-letter airline code is kept whole');
  assert.equal(t.time, '00:30');
  assert.equal(t.sched, AST(2, 0, 30));
  assert.equal(t.until, NOW + 60 * 60000);
  // a departures wall of the airport that typed nothing: a TV paired in the Screens list
  const wall = board(w, { search: '?ap=YQM&screen=ABCDEF' });
  wall.ctx.data.dep = [depRow()];
  await wall.ctx.refreshAirportConfig('YQM');
  wall.ctx._fidsAirportOpsSync('poll');
  const test1 = wall.ctx.data.dep.find((f) => f._opsTest);
  assert.ok(test1, 'the wall shows it');
  assert.equal(test1.flight, 'JZA8800');
  assert.equal(test1.airline, 'QK', 'drawn as the airline its code names');
  assert.equal(test1.gate, '3');
  assert.equal(test1.dest, 'Toronto-YYZ', 'the place named from the board tables, never typed');
  assert.equal(wall.ctx._fidsDemoClockWanted(), false, 'a real board keeps its real clock');
  // screens that stream, or may be streamed: none of them shows it
  for (const o of [{ search: '?ap=YQM&mode=live&stream=1' }, { search: '?ap=MIA&stream=2' }, { search: '?yt=1' }, { search: '?compact=1' }, { framed: true }]) {
    const s = board(w, o);
    s.ctx.data.dep = [depRow()];
    await s.ctx.refreshAirportConfig('YQM');
    s.ctx._fidsAirportOpsSync('poll');
    assert.equal(s.ctx.fidsIsStreamScreen(), true, JSON.stringify(o) + ' is a stream screen');
    assert.equal(s.ctx.data.dep.filter((f) => f._opsTest).length, 0, JSON.stringify(o) + ': no test flight');
    assert.equal(s.ctx.data.dep.length, 1);
  }
  assert.equal(board(w, { search: '?ap=YQM&gate=4' }).ctx.fidsIsStreamScreen(), false, 'a gate screen of the airport is not');
  // the public website, a hotel lobby page or any board nobody paired: a test flight would read as a real one
  for (const o of [{ search: '?ap=YQM' }, { search: '?ap=YQM&gate=4' }, { search: '?ap=YQM&hotel=1' }, { search: '?ap=YQM&screen=ABCDEF&stream=1' }]) {
    const s = board(w, o);
    s.ctx.data.dep = [depRow()];
    await s.ctx.refreshAirportConfig('YQM');
    s.ctx._fidsAirportOpsSync('poll');
    assert.equal(s.ctx.fidsTestFlightsSeenHere(), false, JSON.stringify(o) + ' is not a screen that sees test flights');
    assert.equal(s.ctx.data.dep.filter((f) => f._opsTest).length, 0, JSON.stringify(o) + ': no test flight');
  }
  // signed-in staff on any board of the airport see it
  const staff = board(w, { search: '?ap=YQM&gate=4', token: await w.token('yqm') });
  staff.ctx.data.dep = [depRow()];
  await staff.ctx.refreshAirportConfig('YQM');
  staff.ctx._fidsAirportOpsSync('poll');
  assert.equal(staff.ctx.fidsTestFlightsSeenHere(), true, 'a signed-in browser sees test flights');
  assert.equal(staff.ctx.data.dep.filter((f) => f._opsTest).length, 1, 'signed-in staff see the test flight');
  // the form lists it with its end time and removes it in one tap
  A.ctx.showAllOverrides();
  const list = A.d.document.getElementById('tfList');
  assert.match(list.textContent, /JZA8800/);
  assert.match(list.textContent, /ends 00:30/, 'its end time, at the airport');
  const removeBtn = list.children.find((c) => /JZA8800/.test(c.textContent)).children[0];
  removeBtn.click();
  await until(() => w.kept('airport:YQM').ops.tests.length === 0, 'the test flight removed for the airport');
  assert.equal(w.kept('airport:YQM').ops.tests.length, 0, 'removed for the airport');
  await wall.ctx.refreshAirportConfig('YQM');
  assert.equal(wall.ctx.data.dep.filter((f) => f._opsTest).length, 0, 'and from the wall');
  // a test flight left to its end goes by itself
  await A.ctx.submitTestFlight();
  await wall.ctx.refreshAirportConfig('YQM');
  wall.ctx._fidsAirportOpsSync('poll');
  assert.equal(wall.ctx.data.dep.filter((f) => f._opsTest).length, 1);
  NOW += 61 * 60000;
  assert.equal(wall.ctx._fidsAirportOpsSync('poll'), true, 'its end time passed');
  assert.equal(wall.ctx.data.dep.filter((f) => f._opsTest).length, 0);
});

test('a test flight the worker never answered stays on this screen only, and says so', async () => {
  const w = await world();
  const B = board({ boardFetch: () => Promise.reject(new Error('offline')) }, { token: await w.token('admin') });
  for (const [id, v] of Object.entries({ tfGate: '3', tfAirline: 'AC', tfFlight: 'AC1234', tfDestIata: 'YYZ', tfTime: '23:55', tfMinutes: '30' })) B.d.document.getElementById(id).value = v;
  const r = await B.ctx.submitTestFlight();
  assert.equal(r.offline, true);
  assert.equal(B.ctx._testFlights.length, 1, 'kept in this tab');
  assert.equal(B.ctx._testFlights[0]._pending, false);
  assert.equal(B.ctx.data.dep.filter((f) => f._opsTest).length, 1, 'shown here');
  assert.match(B.d.document.body.children.map((c) => c.textContent).join(' '), /this screen only/, 'and the notice says so');
});

test('the ready-made gate messages: the same ids on the worker, the board and the panel, each in all nine languages; typed text never shows', () => {
  const worker = JSON.parse(line(WORKER, /const OPS_MESSAGES = \[[^\]]*\];/, 'OPS_MESSAGES').replace(/^const OPS_MESSAGES = /, '').replace(/;$/, ''));
  const B = board(null, {});
  const ids = Array.from(B.ctx.FIDS_OPS_MESSAGES || vm.runInContext('FIDS_OPS_MESSAGES', B.ctx));
  assert.deepEqual(ids, worker, 'the board and the worker know the same messages');
  for (const [file, html] of PAGES) {
    const sel = /<select id="govMessage"[\s\S]*?<\/select>/.exec(html);
    assert.ok(sel, file + ': the message is a list to pick from');
    const vals = [...sel[0].matchAll(/<option value="([^"]*)"/g)].map((m) => m[1]).filter(Boolean);
    assert.deepEqual(vals, worker, file + ': the list holds exactly the ready-made messages');
    assert.doesNotMatch(html, /<input id="govMessage"/, file + ': no box to type a message into');
  }
  for (const id of ids) {
    const row = depRow();
    row._opsFix = { flight: 'AC1987', day: '2026-12-01', sched: row._sortTs, msg: id, expires: NOW + 3600000 };
    const seen = new Set();
    for (const L of LANGS) {
      B.ctx.langs = [L];
      const html = B.ctx._fidsOpsMsgHtml(row, false);
      assert.ok(html.length > 40, id + ' ' + L + ': shown');
      assert.match(html, new RegExp('lang="' + L + '"'), id + ' ' + L + ': marked with its language');
      if (L === 'ar') assert.match(html, /dir="rtl"/, id + ': Arabic reads right to left');
      let words = html, was;
      do { was = words; words = words.replace(/<[^>]*>/g, ''); } while (words !== was);
      assert.ok(words.trim().length > 3, id + ' ' + L + ': has words');
      seen.add(words);
    }
    assert.ok(seen.size >= 8, id + ': its own words in each language (' + seen.size + ')');
  }
  // French first at a Quebec airport
  B.ctx.langs = ['en', 'fr'];
  const row = depRow();
  row._opsFix = { flight: 'AC1987', day: '2026-12-01', sched: row._sortTs, msg: 'flightFull', expires: NOW + 3600000 };
  let fr = B.ctx._fidsOpsMsgHtml(row, true), frWas;
  do { frWas = fr; fr = fr.replace(/<[^>]*>/g, '|'); } while (fr !== frWas);
  assert.ok(fr.indexOf('Ce vol est complet') < fr.indexOf('This flight is full'), 'French leads in Quebec');
  // a message that is not a ready-made one, kept anywhere, is never shown
  row._opsFix = { flight: 'AC1987', day: '2026-12-01', sched: row._sortTs, msg: 'Go to gate 9 now', expires: NOW + 3600000 };
  assert.equal(B.ctx.getOverrideMessage('AC1987', row), null);
  assert.equal(B.ctx._fidsOpsMsgHtml(row, false), '');
  // the gate draws it in its message strip, by its id in the repaint key
  assert.match(CORE, /var _ovMsg = _fidsOpsMsgHtml\(currentFlight, _frF\);/);
  assert.match(CORE, /\n\s+\+ '\|' \+ \(getOverrideMessage\(currentFlight\.flight, currentFlight\) \|\| ''\)\n/);
  assert.doesNotMatch(CORE, /fids_gate_overrides'\)/, 'nothing reads the old browser store');
});

test('Esc closes the Override panel and the Test flight form and stays on the board', () => {
  const B = board(null, { token: null });
  const panel = B.d.document.getElementById('overridePanel');
  // a signed-in screen (Esc with nothing open takes staff to the picker)
  B.ctx.fidsSignedIn = () => true;
  panel.classList.add('open');
  B.ctx._fidsEscape({ key: 'Escape', target: B.d.document.body });
  assert.equal(panel.classList.contains('open'), false, 'the panel shuts');
  assert.deepEqual(B.lobby, [], 'and staff stay on the board');
  B.modal.style.display = 'flex';
  B.ctx._fidsEscape({ key: 'Escape', target: B.d.document.body });
  assert.equal(B.modal.style.display, 'none', 'the form shuts');
  assert.deepEqual(B.lobby, [], 'still on the board');
  B.ctx._fidsEscape({ key: 'Escape', target: B.d.document.body });
  assert.deepEqual(B.lobby, [1], 'with nothing open, as before: the picker');
});

test('the form: the time box opens as HH:MM, the airline keeps three letters, Operated by names what the board names', () => {
  NOW = AST(2, 13, 5);
  const B = board(null, { token: null });
  B.ctx.fidsCanChangeAirport = () => true;
  B.ctx.openTestFlight();
  assert.match(B.d.document.getElementById('tfTime').value, /^([01]\d|2[0-3]):[0-5]\d$/, 'a value a time box takes');
  assert.equal(B.d.document.getElementById('tfTime').value, '14:05', 'an hour from now, at the airport, on a 24-hour clock');
  assert.doesNotMatch(CORE, /airline\.slice\(0, ?2\)/, 'no airline code is cut to two letters');
  const unknown = B.ctx._fidsOpsTestRow({ id: 'abcdef123456', flight: 'XYZ12', airline: 'XYZ', gate: '3', dest: 'YYZ', time: '14:05', sched: NOW, until: NOW + 1 });
  assert.equal(unknown.airline, 'XYZ', 'an airline the board does not know keeps its three letters');
  for (const [file, html] of PAGES) {
    assert.match(html, /<option value="9X">Mokulele \(9X\)<\/option>/, file + ': 9X is Mokulele, as the board names it');
    assert.doesNotMatch(html, /WestJet Link \(9X\)/, file);
    assert.match(html, /<select id="tfMinutes"[\s\S]*?<option value="30" selected>/, file + ': 30 minutes unless chosen');
    assert.match(html, /<option value="240">4 hours<\/option>/, file + ': 4 hours at most');
    assert.doesNotMatch(html, /<input id="tfDest"/, file + ': no destination typed as a name');
    assert.match(html, /<div id="tfList"><\/div>/, file + ': the test flights of the airport, listed with their end times');
    // (review) no number of a real flight is typed in for staff: AC 1234 pulled real data for it
    assert.match(html, /<input id="tfFlight" value="" maxlength="10"/, file + ': the flight number box opens empty');
  }
  assert.equal(vm.runInContext('_FIDS_TEST_OP_NAMES', B.ctx)['9X'], 'Mokulele');
  assert.match(CORE, /var _OPNAMES = \{[^}]*'9X':'Mokulele'/, 'the board names 9X Mokulele');
});

test('a correction kept in this browser before v24230 applies nowhere', () => {
  const legacy = JSON.stringify({ AC1987: { gate: '9', status: 'cancelled', message: 'Go home', _signedIn: true, _expires: NOW + 3600000 } });
  const B = board(null, { local: { fids_gate_overrides: legacy } });
  B.ctx.data.dep = [depRow()];
  B.ctx._fidsAirportOpsSync('feed');
  assert.equal(B.ctx.data.dep[0].gate, '4');
  assert.equal(B.ctx.getOverrideForFlight('AC1987', B.ctx.data.dep[0]), null);
});

// ═══ the review round ══════════════════════════════════════════════════════

test('(review) with no flight at the gate, SAVE says so, and the panel keeps no field of the flight that was there', async () => {
  const w = await world();
  const A = board(w, { token: await w.token('yqm') });
  const $ = (id) => A.d.document.getElementById(id);
  A.ctx.data.dep = [depRow()];
  A.ctx._gateCurrentFlight = A.ctx.data.dep[0];
  A.ctx.toggleOverridePanel();
  $('govGate').value = '7';
  $('govMessage').value = 'carryOn';
  assert.equal((await A.ctx.saveOverride()).status, 200);
  // the flight is at gate 7 now: this gate 4 screen has no flight
  A.ctx._gateCurrentFlight = null;
  A.ctx.loadOverrideFields();
  assert.match($('govFlightTag').textContent, /no flight at this gate/, 'the panel says there is no flight');
  assert.doesNotMatch($('govFlightTag').textContent, /AC1987/, 'and no longer names the flight that left');
  for (const id of ['govGate', 'govAircraft', 'govReg', 'govStatus', 'govRevisedTime', 'govMessage']) {
    assert.equal($(id).value, '', id + ': no value of the flight that left');
    assert.equal($(id).classList.contains('has-override'), false, id);
  }
  // SAVE now says so, and sends nothing
  $('govStatus').value = 'boarding';
  assert.equal(await A.ctx.saveOverride(), null);
  assert.match($('govStatusMsg').textContent, /No flight at this gate/);
  assert.equal($('govStatusMsg').style.color, '#ef4444', 'as a refusal');
  const kept = w.kept('airport:YQM').ops.fixes;
  assert.deepEqual(Object.keys(kept), ['AC1987_2026-12-02']);
  assert.equal(kept['AC1987_2026-12-02'].status, undefined, 'the status typed with no flight went nowhere');
});

test('(review) a correction changes only the fields it holds: what a lookup writes on the row stays through every 10-second read, and a corrected type comes back on the next paint', () => {
  const B = board(null, {});
  let at = 1;
  // each read is a new answer of the worker (new objects, the same correction)
  const read = (fixes) => { B.ctx._fidsOpsTake('YQM', { at: at++, fixes: JSON.parse(JSON.stringify(fixes)), tests: [] }); return B.ctx._fidsAirportOpsSync('poll'); };
  const key = 'AC1987_2026-12-02';
  const gateFix = { [key]: { flight: 'AC1987', day: '2026-12-02', sched: AST(2, 0, 20), gate: '7', savedAt: 1, expires: AST(2, 3, 20) } };
  B.ctx.data.dep = [depRow({ _aircraft: 'Airbus A320', _aircraftCode: '320' })];
  const row = B.ctx.data.dep[0];
  assert.equal(read(gateFix), true);
  assert.equal(row.gate, '7');
  assert.deepEqual(Array.from(row._opsOrig.keys), ['gate'], 'a gate correction holds the gate alone');
  // the airframe of the day, written on the row by a lookup
  row._reg = 'C-FDQQ'; row._aircraft = 'Airbus A320-211';
  assert.equal(read(gateFix), false, 'the same correction read again changes nothing the rows show');
  assert.equal(row._reg, 'C-FDQQ', 'the registration a lookup wrote stays');
  assert.equal(row._aircraft, 'Airbus A320-211', 'and so does the type it wrote');
  assert.equal(row.gate, '7');
  // the correction saved again as a type only: the gate goes back to the feed, the type is the one saved
  const typeFix = { [key]: { flight: 'AC1987', day: '2026-12-02', sched: AST(2, 0, 20), aircraft: 'DH8D', savedAt: 2, expires: AST(2, 3, 20) } };
  assert.equal(read(typeFix), true);
  assert.equal(row.gate, '4', 'the gate of the feed again');
  assert.equal(row._aircraft, 'type DH8D');
  assert.equal(row._reg, 'C-FDQQ');
  // a lookup writes over the corrected type; the next paint of the gate puts it back
  row._aircraft = 'Airbus A320-211'; row._aircraftCode = '320';
  B.ctx.applyOverrideToFlight(row);
  assert.equal(row._aircraft, 'type DH8D', 'what staff saved is painted');
  row._aircraft = 'Airbus A320-211';
  read(typeFix);
  assert.equal(row._aircraft, 'type DH8D', 'and the next 10-second read keeps it too');
  // removed: the fields it held go back to what was there before it, nothing else moves
  read({});
  assert.equal(row._aircraft, 'Airbus A320-211');
  assert.equal(row._aircraftCode, '320');
  assert.equal(row._reg, 'C-FDQQ');
  assert.equal(row.gate, '4');
  assert.equal(row._opsOrig, undefined);
  assert.equal(row._opsFix, undefined);
});

test('(review) a correction lands on the departure it was saved for, not on the same number earlier that day', () => {
  const B = board(null, {});
  assert.equal(vm.runInContext('FIDS_OPS_MATCH_MS', B.ctx), 3 * 3600000, 'three hours each side of its schedule');
  const morning = depRow({ gate: '4', _sortTs: AST(2, 6, 30), time: '06:30' });
  const evening = depRow({ gate: '5', _sortTs: AST(2, 17, 0), time: '17:00' });
  B.ctx.data.dep = [morning, evening];
  B.ctx._fidsOpsTake('YQM', { at: 1, tests: [], fixes: { 'AC1987_2026-12-02': { flight: 'AC1987', day: '2026-12-02', sched: AST(2, 17, 0), gate: '9', status: 'delayed', savedAt: 1, expires: AST(2, 20, 0) } } });
  B.ctx._fidsAirportOpsSync('poll');
  assert.equal(evening.gate, '9');
  assert.equal(evening.status, 'delayed');
  assert.equal(morning.gate, '4', 'the morning departure is left as its feed has it');
  assert.equal(morning.status, 'ontime');
  // the phone reads it the same way (phone-same-as-boards)
  assert.match(APP, /if\(gap>=3\*3600000\)continue;/);
  assert.doesNotMatch(APP, /gap>=12\*3600000/);
});

test('(review) a heritage board shows a carrier of the past: no correction and no test flight of the airport of today', () => {
  const B = board(null, { search: '?ap=YQM&screen=ABCDEF' });
  B.ctx._heritageCode = () => 'ANV';
  B.ctx._fidsOpsTake('YQM', { at: 1,
    fixes: { 'AC1987_2026-12-02': { flight: 'AC1987', day: '2026-12-02', sched: AST(2, 0, 20), gate: '9', savedAt: 1, expires: AST(2, 3, 20) } },
    tests: [{ id: 'abcdef123456', flight: 'AC1234', airline: 'AC', gate: '3', dest: 'YYZ', time: '23:55', sched: AST(1, 23, 55), until: NOW + 3600000 }] });
  B.ctx.data.dep = [depRow()];
  B.ctx._fidsAirportOpsSync('demo');
  assert.equal(B.ctx.data.dep.length, 1, 'no test flight');
  assert.equal(B.ctx.data.dep[0].gate, '4', 'no correction');
  B.ctx.applyOverrideToFlight(B.ctx.data.dep[0]);
  assert.equal(B.ctx.data.dep[0].gate, '4', 'not on the paint of the gate either');
  // the same board of today takes both
  B.ctx._heritageCode = () => '';
  B.ctx._fidsAirportOpsSync('demo');
  assert.equal(B.ctx.data.dep.length, 2);
  assert.equal(B.ctx.data.dep.find((f) => !f._opsTest).gate, '9');
});

test('(review) a gate corrected by the 10-second read is a gate change at once on a live board: the old gate says where the flight went', async () => {
  const w = await world();
  const A = board(w, { token: await w.token('yqm') });
  const liftGateHistory = (X) => X.run([line(CORE, /var _GATE_HISTORY_KEY = '[^']+';/, '_GATE_HISTORY_KEY'),
    'var _GATE_MOVE_V = 1;',
    ...['_gateRowKey', '_gcGate', 'getGateHistory', 'setGateHistory', '_gateLegacyRecord', 'trackGateChanges', 'getInboundGateRedirect',
      'fidsServedGateMove', '_gateServedSkew', '_gateSameSet', '_gateServedRecord', '_gateRecordKept'].map((n) => lift(CORE, n, 'fids-core.js')),
    'var LIVE_MODE = true;'].join('\n'));
  const B = board(w, {});
  const D = board(w, {});
  liftGateHistory(B); liftGateHistory(D);
  D.ctx._fidsBoardIsDemo = true;
  for (const X of [B, D]) { X.ctx.data.dep = [depRow()]; X.ctx.trackGateChanges(X.ctx.data.dep); }
  assert.equal(B.ctx.getInboundGateRedirect('4'), null, 'the feed has it at gate 4');
  // a Manager moves it to gate 7 on another screen
  A.ctx.data.dep = [depRow()];
  A.ctx._gateCurrentFlight = A.ctx.data.dep[0];
  A.d.document.getElementById('govGate').value = '7';
  assert.equal((await A.ctx.saveOverride()).status, 200);
  await B.ctx.refreshAirportConfig('YQM');
  assert.deepEqual(JSON.parse(JSON.stringify(B.ctx.getInboundGateRedirect('4'))), { flight: 'AC1987', fromGate: '4', toGate: '7', changedAt: NOW },
    'gate 4 says AC1987 is at gate 7 now, not at the next feed refresh');
  await D.ctx.refreshAirportConfig('YQM');
  assert.equal(D.ctx.data.dep[0].gate, '7', 'a demo board shows the correction');
  assert.equal(D.ctx.getInboundGateRedirect('4'), null, 'but a demo list is no feed: no gate change is recorded');
});

test('(review) the panel sends no aircraft the board cannot name, and the form no airline or place it cannot name: they would print as typed', async () => {
  const w = await world();
  const A = board(w, { token: await w.token('yqm') });
  const $ = (id) => A.d.document.getElementById(id);
  const NAMES = { DH8D: 'De Havilland Dash 8-400', '7M8': 'Boeing 737 MAX 8' };
  A.ctx.formatAircraft = (c) => NAMES[c] || c;   // as the board does: a code it does not know comes back as typed
  A.ctx.data.dep = [depRow()];
  A.ctx._gateCurrentFlight = A.ctx.data.dep[0];
  // v24285 — one Aircraft type box, for a name code (DH8D) or a short one (7M8)
  for (const v of ['delayed', 'FULL']) {
    $('govAircraft').value = v;
    assert.equal(await A.ctx.saveOverride(), null, v + ' is not sent');
    assert.match($('govStatusMsg').textContent, new RegExp('does not know the aircraft ' + v.toUpperCase()));
  }
  assert.equal(w.kept('airport:YQM').ops, undefined, 'nothing reached the airport');
  $('govAircraft').value = 'dh8d';
  assert.equal((await A.ctx.saveOverride()).status, 200, 'a type the board names is saved');
  assert.equal(A.ctx.data.dep[0]._aircraft, 'De Havilland Dash 8-400');
  // the test flight form: an airline or a destination the board does not name
  const toast = () => A.d.document.body.children.map((c) => c.textContent).join(' ');
  const fill = (o) => { for (const [id, v] of Object.entries(Object.assign({ tfGate: '3', tfAirline: 'AC', tfFlight: 'AC1234', tfDestIata: 'YYZ', tfTime: '23:55', tfMinutes: '30' }, o))) $(id).value = v; };
  fill({ tfAirline: 'ZZ' });
  assert.equal(await A.ctx.submitTestFlight(), null);
  assert.match(toast(), /does not know the airline ZZ/);
  fill({ tfDestIata: 'QQQ' });
  assert.equal(await A.ctx.submitTestFlight(), null);
  assert.match(toast(), /does not know the destination QQQ/);
  assert.equal(w.kept('airport:YQM').ops.tests.length, 0, 'no test flight was sent');
  assert.equal((A.ctx._testFlights || []).length, 0, 'none shown in this tab either');
  assert.equal(A.ctx.data.dep.filter((f) => f._opsTest).length, 0);
  fill({});
  assert.equal((await A.ctx.submitTestFlight()).status, 200, 'an airline and a place the board names');
});

// ═══ the phone ═════════════════════════════════════════════════════════════

test('the phone shows a correction of the airport as the boards do: gate, status and new time; never a test flight', async () => {
  const ctx = { Date, Math, Object, Array, String, Number, isFinite, Infinity, PROXY: BASE };
  vm.createContext(ctx);
  vm.runInContext([line(APP, /const OPS=\{\};/, 'OPS'), line(APP, /const OPS_STATE=\{[^}]*\};/, 'OPS_STATE'),
    lift(APP, 'opsFixFor', 'app.html'), lift(APP, 'applyOps', 'app.html'), 'this.OPS=OPS;'].join('\n'), ctx);
  const sched = AST(1, 23, 50);
  ctx.OPS.YQM = { at: 1, tests: [{ id: 'abcdef123456', flight: 'AC1234', gate: '3', sched, until: NOW + 3600000 }],
    fixes: { 'AC1987_2026-12-01': { flight: 'AC1987', sched, gate: '7', status: 'finalcall', revised: '00:30', revTs: AST(2, 0, 30), expires: AST(2, 3, 30) } } };
  const cards = [
    { flight: 'AC1987', gate: '4', state: 'ontime', timeliness: 'onTime', estTime: '23:50', _ts: sched },
    { flight: 'AC1987', gate: '4', state: 'ontime', timeliness: 'onTime', estTime: '23:50', _ts: sched + 24 * 3600000 },
    { flight: 'PD924', gate: '2', state: 'ontime', _ts: sched }
  ];
  const out = ctx.applyOps(cards, 'YQM', 'dep');
  assert.equal(out[0].gate, '7');
  assert.equal(out[0].state, 'final', 'Final call, in the phone word for it');
  assert.equal(out[0].estTime, '00:30');
  assert.equal(out[0]._revTs, AST(2, 0, 30));
  assert.equal(out[1].gate, '4', 'the same number the next night is untouched');
  assert.equal(out[2].gate, '2');
  assert.equal(cards[0].gate, '4', 'the feed list itself is left as it came');
  assert.equal(out.length, 3, 'no test flight on a phone');
  assert.equal(ctx.applyOps(cards, 'YQM', 'arr'), cards, 'arrivals are not corrected');
  assert.match(APP, /const opsP=dir==='dep'\?fetchOps\(ap\):null;/, 'read beside the feed on every refresh');
  assert.match(APP, /mapped=applyOps\(mapped,ap,dir\);/);
});

// ═══ the stream screens ════════════════════════════════════════════════════

test('the stream screens are told apart: rotate.html and tour.html frame every board they show, and pass stream= on', () => {
  const rotate = fs.readFileSync(path.join(FC, 'rotate.html'), 'utf8');
  const tour = fs.readFileSync(path.join(FC, 'tour.html'), 'utf8');
  assert.match(rotate, /document\.createElement\('iframe'\)/, 'rotate.html shows each board in a frame');
  assert.match(tour, /iframe/, 'tour.html frames its boards too');
  // a board in a frame, or with stream=, yt= or compact=, is a stream screen
  assert.match(CORE, /if \(typeof window !== 'undefined' && window\.top !== window\.self\) return true;/);
  assert.match(CORE, /\/\[\?&\]\(stream\|yt\|compact\)\(\[=&\]\|\$\)\//);
  // and the test flights are left out of what such a screen shows
  assert.match(CORE, /var tests = fidsOpsTestsShown\(ops, now, !fidsTestFlightsSeenHere\(\)\);/);
});

test('(v24299) a test flight typed as its number alone, beside its airline, is that flight of that airline', async () => {
  const w = await world();
  const t = await w.token('admin');
  // the worker: a board of an earlier build sends the number as typed
  const r = await w.call('POST', '/api/airport-ops/YQM/tests', testBody({ flight: '1234' }), t);
  assert.equal(r.status, 200, 'saved');
  assert.equal(r.json.ops.tests.find((x) => x.flight === 'AC1234').airline, 'AC', 'as AC1234');
  assert.equal((await w.call('POST', '/api/airport-ops/YQM/tests', testBody({ flight: '1234', airline: '' }), t)).status, 400, 'a number with no airline is still refused');
  assert.equal((await w.call('POST', '/api/airport-ops/YQM/tests', testBody({ flight: 'Flight 1234' }), t)).status, 400, 'and words are');
  // the form: AC in the airline box, 7754 in the flight box
  const A = board(w, { token: await w.token('admin') });
  A.ctx.openTestFlight();
  for (const [id, v] of Object.entries({ tfGate: '4', tfAirline: 'ac', tfFlight: ' 7754 ', tfDestIata: 'yyz', tfStatus: 'ontime', tfOperator: '', tfMinutes: '30' })) A.d.document.getElementById(id).value = v;
  const r2 = await A.ctx.submitTestFlight();
  assert.equal(r2.status, 200, 'the form saves it');
  assert.ok(r2.json.ops.tests.some((x) => x.flight === 'AC7754' && x.gate === '4'), 'as AC7754 at gate 4');
});
