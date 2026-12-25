'use strict';
// WHY THIS EXISTS
//
// v24199. THE ROW SIZE STAYS. Customize, Row size (Small, Medium, Large) would
// not stay. The pick was saved on the device and, for a signed-in admin, in the
// airport config, but:
//   - nothing read the airport copy back, so no other screen ever took it;
//   - the board deletes the device copy of every look field as soon as the airport
//     config is newer (any save of anything for that airport), so the pick went
//     away on its own screen too;
//   - every menu path that applied a size read the device copy alone and put the
//     board on Small when it had none;
//   - opening Customize saved the whole look of the device again, so a browser that
//     had not caught up pushed its older size back over the airport.
// Since then the size of the departures and arrivals is the airport's. v24260: it
// is set on the settings page alone (Look, Row size), for every screen of the
// airport, and no copy one browser kept has a say, signed in or not.
// A baggage screen has a tier of its own (its belt rows were 68, 98 and 132 px).
// Until v24267 the old menu had three buttons for it; they are gone, because the
// hall board and the belt sign draw the same at every size
// (menu-idle-buttons-gone.test.js). What one browser saved with them before was
// still read until v24285; now no board reads it, signed in or not: a bag
// screen takes the size on its TV line (the settings page, Screens), else its
// start size. The menu has no row size and saves nothing, and the worker keeps
// only a size the boards know.
//
// Everything here reads the real files and runs the real functions.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const repo = path.resolve(__dirname, '..');
const root = path.join(repo, 'fids-current');
const CORE = fs.readFileSync(path.join(root, 'js', 'fids-core.js'), 'utf8');
const MENU = fs.readFileSync(path.join(root, 'js', 'menu.js'), 'utf8');
const MENU_HTML = fs.readFileSync(path.join(root, 'menu.html'), 'utf8');
const WORKER = fs.readFileSync(path.join(repo, 'workers', 'fids-proxy.js'), 'utf8');
const A = require('../scripts/logo-aspect/aspect.js');

function fnSource(src, name) {
  const i = src.indexOf('function ' + name + '(');
  assert.ok(i >= 0, name + ' must exist');
  let depth = 0, j = src.indexOf('{', i);
  for (; j < src.length; j++) { if (src[j] === '{') depth++; else if (src[j] === '}' && --depth === 0) break; }
  return src.slice(i, j + 1);
}
// a session token as the worker issues it: role and expiry, read by fidsSession
function token(role) {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  return b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ sub: 'staff', role, iat: now, exp: now + 3600 }) + '.sig';
}

// a stand-in object that swallows every read, write and call (as the board loader does)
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

function rowSizeFn(defaults) {
  const ctx = {};
  vm.runInNewContext('var BOARD_DENSITY_DEFAULTS = ' + JSON.stringify(defaults || {}) + '; var BOARD_DENSITY_FALLBACK = "small";'
    + fnSource(CORE, '_fidsRowSize') + '; this.f = _fidsRowSize;', ctx);
  return ctx.f;
}

// v24285 — no size of one browser: the airport, else the start size
test('one rule: the size of the airport, else the start size', () => {
  const f = rowSizeFn();
  assert.equal(f('YQM', { logoSize: 'large' }), 'large', 'the airport');
  assert.equal(f('YQM', { logoSize: '' }), 'small');
  assert.equal(f('YQM', { logoSize: 'xl' }), 'small', 'a size the boards do not know is no size');
  assert.equal(f('YQM', null), 'small', 'nothing picked anywhere: the start size');
  assert.equal(f('YQM', { logoSize: 'toString' }), 'small');
  assert.equal(rowSizeFn({ YHZ: 'medium' })('yhz', null), 'medium', 'the start size of the airport');
  assert.equal(rowSizeFn({ YHZ: 'medium' })('YHZ', { logoSize: 'large' }), 'large');
  assert.equal(rowSizeFn({})('CONSTRUCTOR', null), 'small');
  assert.equal(f.length, 2, 'two arguments: no copy of one browser');
});

// the real board in a stand-in page, with a real body and a real device store
function board(page) {
  const B = A.loadBoard(root);
  const body = { dataset: page ? { page } : {} };
  B.document = new Proxy(nothing(), { get(t, k) { return k === 'body' ? new Proxy(body, { get(b, kk) { return kk in b ? b[kk] : nothing(); }, set(b, kk, v) { b[kk] = v; return true; } }) : nothing(); } });
  let cloud = null;
  B.getAirportConfig = () => cloud;
  return {
    body,
    setCloud(c) { cloud = c; },
    setDevice(v) { if (v) B.localStorage.setItem('fids_customize_YQM', JSON.stringify(v)); else B.localStorage.removeItem('fids_customize_YQM'); },
    device() { return JSON.parse(B.localStorage.getItem('fids_customize_YQM') || 'null'); },
    signIn(role) { B.localStorage.setItem('fids_token', token(role || 'admin')); assert.equal(B.fidsSignedIn(), true); },
    signOut() { B.localStorage.removeItem('fids_token'); assert.equal(B.fidsSignedIn(), false); },
    apply() { B.applyAirportConfigToBoard('YQM'); return body.dataset.fidsLogoSize; },
    raw: B.localStorage
  };
}

test('the board takes the size of the airport: a TV or a stream with no copy of its own shows the pick', () => {
  const b = board();
  b.setCloud({ updatedAt: 2000, logoSize: 'large' });
  assert.equal(b.apply(), 'large');
  b.setCloud({ updatedAt: 3000, logoSize: 'medium' });
  assert.equal(b.apply(), 'medium', 'a new pick for the airport reaches the screen at the next refresh');
  b.setCloud({ updatedAt: 4000 });
  assert.equal(b.apply(), 'small', 'nothing picked: the start size');
  b.setCloud({ updatedAt: 5000, logoSize: 'huge' });
  assert.equal(b.apply(), 'small');
});

test('departures and arrivals: a size one browser kept never covers the size of the airport', () => {
  const b = board();
  b.setDevice({ logoSize: 'medium', savedAt: 9000 });
  b.setCloud({ updatedAt: 5000, logoSize: 'large' });
  assert.equal(b.apply(), 'large', 'signed out');
  for (const role of ['admin', 'operator', 'viewer']) {
    b.signIn(role);
    assert.equal(b.apply(), 'large', role + ': the airport, though this browser holds a newer pick');
    b.signOut();
  }
  b.signIn();
  b.setCloud({ updatedAt: 5000 });
  assert.equal(b.apply(), 'small', 'no size for the airport: the start size, never the copy');
  assert.equal(b.device().logoSize, 'medium', 'the copy is left as it was');
});

test('a bag screen: a size one browser kept is read by nobody, signed in or out, and the copy is left as it was', () => {
  const b = board('bids');
  const copy = { logoSize: 'medium', theme: 'mist', customColors: { bg: '#102030' }, savedAt: 6000 };
  b.setDevice(copy);
  for (const at of [5000, 7000]) {
    b.setCloud({ updatedAt: at, logoSize: 'large' });
    assert.equal(b.apply(), 'small', 'signed out: the start size of a bag screen, not the size of the departures');
    for (const role of ['admin', 'operator', 'viewer']) {
      b.signIn(role);
      assert.equal(b.apply(), 'small', role + ', airport save at ' + at + ': the start size');
      b.signOut();
    }
  }
  assert.deepEqual(b.device(), copy, 'nothing of the copy is taken or changed: the colours are still there to hand over');
});

test('the size is set before the rows are drawn again, from the airport or the line of a bag TV', () => {
  const fn = fnSource(CORE, 'applyAirportConfigToBoard');
  const size = fn.indexOf('_fidsRowSize(iata, _onBags ? null : _adminCfg)');
  const tv = fn.indexOf('if (_onBags && typeof _fidsTvBagSize === \'function\' && _fidsTvBagSize()) _rowSz = _fidsTvBagSize();');
  const draw = fn.lastIndexOf("if (typeof render === 'function') render();");
  assert.ok(size > 0 && tv > size && draw > tv, 'the size, then the TV line, then the rows');
  assert.doesNotMatch(fn, /_userCfg|fidsBagRowSize|fidsDeviceLook|'logoPosition', 'logoSize'/);
});

test('the menu paints and saves no row size: Customize is gone', () => {
  for (const n of ['_cuPaintForm', '_cuInitOnTabOpen', 'cuResetAll', '_cuStorageKey']) assert.equal(MENU.includes('function ' + n + '(') || MENU.includes(n + '() {'), false, n);
  assert.doesNotMatch(MENU_HTML, /id="cuSize|id="cuBagSize"|Row size/);
  assert.ok(!/function _initLogoSize/.test(MENU), 'the 600 ms pass that put boards on Small is gone');
});

// v24285 — the bag size an older menu kept (fids_bag_size_IATA, signed for in
// fids_signed_in_keys) is read by no board: the line of the TV says it now.
test('a bag size an older menu kept, signed for or not, is ignored on every board', () => {
  const g = board('bids');
  g.setCloud({ updatedAt: 2000, logoSize: 'large' });
  g.raw.setItem('fids_bag_size_YQM', 'medium');
  g.raw.setItem('fids_signed_in_keys', JSON.stringify({ fids_bag_size_YQM: 1 }));
  assert.equal(g.apply(), 'small', 'signed out: the start size');
  g.signIn();
  assert.equal(g.apply(), 'small', 'signed in: the start size');
  assert.equal(g.raw.getItem('fids_bag_size_YQM'), 'medium', 'and it is left where it is');
  const d = board();
  d.raw.setItem('fids_bag_size_YQM', 'large');
  d.setCloud({ updatedAt: 2000, logoSize: 'medium' });
  assert.equal(d.apply(), 'medium', 'the departures board shows the size of the airport');
  assert.doesNotMatch(CORE.replace(/\/\/.*$/gm, ''), /fids_bag_size_|fids_signed_in_keys|function fidsBagRowSize\(/);
});

test('the worker keeps only a size the boards know', async () => {
  const store = {};
  const ctx = {
    __name() {}, Date,
    // v24290: the save tells the brain of the airport (tests/airport-brain.test.js)
    brainPoke: async () => {},
    jsonResponse: (data, status) => ({ data, status }),
    env: { FIDS_USERS: { get: async (k) => (k in store ? store[k] : null), put: async (k, v) => { store[k] = v; } } }
  };
  // v24227: who may change an airport (canChangeAirport) goes with it
  // (the review of v24227: the logo address rule and the size of what a Manager sends)
  const consts = ['AIRPORT_CODE_RE', 'R2_PUBLIC_BASE', 'LOGO_URL_RE', 'LOGO_URL_UNSAFE_RE', 'AIRPORT_BODY_MAX'].map((n) => WORKER.match(new RegExp('const ' + n + ' = [^\\n]+'))[0]).join('\n');
  vm.runInNewContext(consts + '\n' + fnSource(WORKER, 'isAdmin') + '\n' + fnSource(WORKER, 'normIata') + '\n' + fnSource(WORKER, 'canChangeAirport') + '\n' + fnSource(WORKER, 'airportRefused') + '\n' + fnSource(WORKER, 'withoutNames')
    + '\nasync ' + fnSource(WORKER, 'handlePutAirport') + ';this.put = handlePutAirport;', ctx);
  const put = (body, role, airports) => ctx.put({ json: async () => body, text: async () => JSON.stringify(body) }, ctx.env, { role: role || 'admin', sub: 't', airports: airports || [] }, '', 'yqm');
  for (const v of ['small', 'medium', 'large', '']) {
    const r = await put({ logoSize: v });
    assert.equal(r.status, 200);
    assert.equal(JSON.parse(store['airport:YQM']).logoSize, v);
  }
  await put({ logoSize: 'large' });
  await put({ logoSize: 'huge' });
  assert.equal(JSON.parse(store['airport:YQM']).logoSize, undefined, 'an unknown size is not stored');
  await put({ logoSize: 'medium' });
  const r = await put({ logoSize: 'large' }, 'operator', ['YHZ']);
  assert.equal(r.status, 403, 'only an Admin, or a Manager of this airport, sets the airport');
  assert.equal(JSON.parse(store['airport:YQM']).logoSize, 'medium');
  assert.equal((await put({ logoSize: 'large' }, 'viewer', ['YQM'])).status, 403, 'never a User');
  assert.equal((await put({ logoSize: 'small' }, 'operator', ['YQM'])).status, 200, 'a Manager of this airport (v24227)');
  assert.equal(JSON.parse(store['airport:YQM']).logoSize, 'small');
});
