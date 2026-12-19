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
// airport, and no copy one browser kept has a say, signed in or not. The old menu
// keeps the size of a baggage screen only (its belt rows are 68, 98 and 132 px, a
// tier of its own): the three buttons show on a baggage screen, change that screen,
// and never send anything to the airport. It shows there while staff are signed in
// (fidsDeviceLook) and, when an editor picked it, for visitors too (v24200).
// Opening the menu saves nothing, and the worker keeps only a size the boards know.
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

// (the size picked on this device comes from a baggage screen only, fidsDeviceLook)
test('one rule: the size picked on this device, else the size of the airport, else the start size', () => {
  const f = rowSizeFn();
  assert.equal(f('YQM', { logoSize: 'medium' }, { logoSize: 'large' }), 'medium', 'this device wins');
  assert.equal(f('YQM', {}, { logoSize: 'large' }), 'large', 'no pick here: the airport');
  assert.equal(f('YQM', { logoSize: '' }, { logoSize: 'large' }), 'large');
  assert.equal(f('YQM', { logoSize: 'huge' }, { logoSize: 'medium' }), 'medium', 'a size the boards do not know is no pick');
  assert.equal(f('YQM', null, { logoSize: 'xl' }), 'small');
  assert.equal(f('YQM', null, null), 'small', 'nothing picked anywhere: the start size');
  assert.equal(f('YQM', { logoSize: 'constructor' }, { logoSize: 'toString' }), 'small');
  assert.equal(rowSizeFn({ YHZ: 'medium' })('yhz', null, null), 'medium', 'the start size of the airport');
  assert.equal(rowSizeFn({ YHZ: 'medium' })('YHZ', null, { logoSize: 'large' }), 'large');
  assert.equal(rowSizeFn({})('CONSTRUCTOR', null, null), 'small');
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
    // staff sign in on this screen, and out again (v24200: the device copy applies only in between)
    signIn(role) { B.localStorage.setItem('fids_token', token(role || 'admin')); assert.equal(B.fidsSignedIn(), true); },
    signOut() { B.localStorage.removeItem('fids_token'); assert.equal(B.fidsSignedIn(), false); },
    apply() { B.applyAirportConfigToBoard('YQM'); return body.dataset.fidsLogoSize; },
    // v24200 (review) — the real writer of menu.js for a bag screen size, run on this board
    saveBagSize(size) {
      if (typeof B._cuSaveBagSize !== 'function') vm.runInContext(fnSource(MENU, '_cuSaveBagSize'), B);
      return B._cuSaveBagSize('YQM', size);
    },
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

test('a bag screen: the pick made on it stays until the airport has a newer save, and the rest of the copy is kept', () => {
  const b = board('bids');
  b.signIn();
  b.setDevice({ logoSize: 'medium', theme: 'mist', customColors: { bg: '#102030' }, savedAt: 6000 });
  b.setCloud({ updatedAt: 5000, logoSize: 'large' });
  assert.equal(b.apply(), 'medium', 'this screen is newer');
  b.setCloud({ updatedAt: 7000, logoSize: 'large' });
  assert.equal(b.apply(), 'small', 'the airport has a newer save: the start size of a bag screen, not the size of the departures');
  assert.deepEqual(b.device(), { theme: 'mist', customColors: { bg: '#102030' }, savedAt: 7000 }, 'only the size went; the older colours are still there to hand over');
});

test('a bag screen keeps its own size: a pick for the departures board is no pick for 68 to 132 px belt rows', () => {
  const b = board('bids');
  b.setCloud({ updatedAt: 2000, logoSize: 'large' });
  assert.equal(b.apply(), 'small');
  b.signIn();
  b.setDevice({ logoSize: 'medium', savedAt: 3000 });
  assert.equal(b.apply(), 'medium', 'a pick made on that screen itself still counts');
});

test('the size is set right after the newer-wins block and before the rows are drawn again', () => {
  const fn = fnSource(CORE, 'applyAirportConfigToBoard');
  const shed = fn.indexOf("'logoPosition', 'logoSize'");
  const size = fn.indexOf('_fidsRowSize(iata, _userCfg, ');
  const draw = fn.lastIndexOf("if (typeof render === 'function') render();");
  assert.ok(shed > 0, 'the newer-wins block still lists logoSize');
  assert.ok(size > shed, 'the size is read after the device copy is settled');
  assert.ok(draw > size, 'and the rows are drawn again after it');
});

test('opening Customize paints and saves nothing', () => {
  const paint = fnSource(MENU, '_cuPaintForm');
  assert.match(paint, /_cuLightSize\(_cuShownSize\(prefs\)\);/);
  assert.doesNotMatch(paint, /_cuKeep\(|_cuSaveBagSize\(|_cuCloudPush\(|_applyLogoSize\(|setItem/);
  const at = MENU.indexOf('(function _cuInitOnTabOpen() {');
  assert.ok(at > 0);
  const open = MENU.slice(at, MENU.indexOf('})();', at));
  assert.match(open, /_cuPaintForm\(_cuLoad\(\)\)/);
  assert.doesNotMatch(open, /_cuKeep\(|cuSetSize\(|_cuCloudPush\(/);
});

test('a click on a bag screen keeps the size there and sends nothing; elsewhere, or signed out, it does nothing', () => {
  const click = (o) => {
    const seen = { applied: [], lit: [], kept: [], bag: [] };
    vm.runInNewContext(fnSource(MENU, 'cuSetSize') + ';cuSetSize("large");', {
      _acGetToken: () => o.tok, _cuOnBags: () => o.bags, _acCurrentCode: () => 'YQM',
      _cuLightSize(s) { seen.lit.push(s); }, _applyLogoSize(s) { seen.applied.push(s); },
      _cuSaveBagSize(c, s) { seen.bag.push(c + ' ' + s); }, _cuKeep(f) { seen.kept.push(JSON.stringify(f)); }, _cuApplyHere() {}
    });
    return seen;
  };
  const none = { applied: [], lit: [], kept: [], bag: [] };
  assert.deepEqual(click({ tok: 'tok', bags: true }), { applied: ['large'], lit: ['large'], kept: ['{"logoSize":"large"}'], bag: ['YQM large'] });
  assert.deepEqual(click({ tok: 'tok', bags: false }), none, 'not a bag screen');
  assert.deepEqual(click({ tok: null, bags: true }), none, 'signed out');
  // nothing here reaches the airport record
  for (const fn of ['cuSetSize', '_cuKeep', '_cuSaveBagSize']) assert.doesNotMatch(fnSource(MENU, fn), /_acFetch|fetch\(|airport-config|_cuCloudPush/, fn);
  // _cuKeep, run: it adds to the copy and dates it
  const store = { fids_customize_YQM: JSON.stringify({ theme: 'mist', savedAt: 1 }) };
  const c = { localStorage: { getItem: (k) => store[k] || null, setItem: (k, v) => { store[k] = v; } }, _acCurrentCode: () => 'YQM', Date: { now: () => 77 } };
  vm.runInNewContext(fnSource(MENU, '_cuStorageKey') + fnSource(MENU, '_cuLoad') + fnSource(MENU, '_cuKeep') + ';_cuKeep({ logoSize: "large" });', c);
  assert.deepEqual(JSON.parse(store.fids_customize_YQM), { theme: 'mist', savedAt: 77, logoSize: 'large' });
});

// v24200 — a size picked on a bag screen shows while staff are signed in there
// (fidsDeviceLook, empty on a signed-out board); for visitors, the size an editor
// picked on it (fids_bag_size_IATA, signed for), else the start size, never the
// size of the airport.
test('signed out, a bag screen shows the size an editor picked on it, else the start size', () => {
  const g = board('bids');
  g.setDevice({ logoSize: 'medium', savedAt: 3000 });
  g.setCloud({ updatedAt: 2000, logoSize: 'large' });
  assert.equal(g.apply(), 'small', 'signed out, no size kept for visitors: the start size');
  g.signIn();
  assert.equal(g.apply(), 'medium');
  assert.equal(g.saveBagSize('medium'), true, 'an editor click on the bag screen keeps it for visitors too');
  g.signOut();
  assert.equal(g.apply(), 'medium', 'signed out: the size picked on this bag screen stays');
  assert.equal(g.device().logoSize, 'medium', 'and the Customize copy is as it was');
  g.signIn();
  assert.equal(g.saveBagSize(null), true, 'Reset takes it away');
  g.signOut();
  assert.equal(g.apply(), 'small', 'signed out after a Reset: the start size');
});

// v24200 (review) — THE BAG SCREENS KEEP THEIR ROW SIZE WHEN NOBODY IS SIGNED IN,
// and only a size an editor saved there counts: one written by hand, by a viewer,
// or a size the boards do not know is no size.
test('a bag screen size nobody signed for, or one the boards do not know, is ignored', () => {
  const g = board('bids');
  g.setCloud({ updatedAt: 2000, logoSize: 'large' });
  g.raw.setItem('fids_bag_size_YQM', 'large');   // put there by hand: nobody signed for it
  assert.equal(g.apply(), 'small', 'unsigned: the start size');
  g.signIn('viewer');
  assert.equal(g.saveBagSize('medium'), false, 'a viewer saves nothing for visitors');
  g.signOut();
  assert.equal(g.apply(), 'small', 'still the start size');
  g.signIn();
  assert.equal(g.saveBagSize('huge'), true);
  assert.equal(g.raw.getItem('fids_bag_size_YQM'), null, 'a size the boards do not know is not kept');
  assert.equal(g.saveBagSize('large'), true);
  g.raw.setItem('fids_bag_size_YQM', 'gigantic');   // changed by hand after an editor saved it
  g.signOut();
  assert.equal(g.apply(), 'small', 'a size the boards do not know is no size');
  // the departures board never reads it
  const d = board();
  d.raw.setItem('fids_bag_size_YQM', 'large');
  d.signIn();
  assert.equal(d.saveBagSize('large'), true);
  d.signOut();
  d.setCloud({ updatedAt: 2000, logoSize: 'medium' });
  assert.equal(d.apply(), 'medium', 'the departures board shows the size of the airport');
});

test('signed in, a bag screen whose copy lost its size to a newer airport save keeps the size picked on it', () => {
  const g = board('bids');
  g.signIn();
  g.setDevice({ logoSize: 'large', savedAt: 1000 });
  assert.equal(g.saveBagSize('large'), true);
  g.setCloud({ updatedAt: 5000, logoSize: 'small', font: 'x' });
  assert.equal(g.apply(), 'large', 'the size picked on this bag screen, not the start size');
  assert.equal(g.device().logoSize, undefined, 'the copy gave its size up to the newer airport save');
});

test('the menu lights the size the bag screen shows', () => {
  const shown = (o) => vm.runInNewContext(fnSource(CORE, '_fidsRowSize') + fnSource(MENU, '_cuShownSize') + ';_cuShownSize(' + JSON.stringify(o.prefs || {}) + ');', {
    BOARD_DENSITY_DEFAULTS: {}, BOARD_DENSITY_FALLBACK: 'small', _acCurrentCode: () => 'YQM',
    _fidsTvBagSize: () => o.tv || '', fidsBagRowSize: () => o.kept || ''
  });
  assert.equal(shown({}), 'small', 'nothing picked: the start size');
  assert.equal(shown({ kept: 'large' }), 'large', 'the size kept for this screen');
  assert.equal(shown({ prefs: { logoSize: 'medium' }, kept: 'large' }), 'medium', 'the pick of this browser first, as the board draws it');
  assert.equal(shown({ prefs: { logoSize: 'medium' }, tv: 'large' }), 'large', 'the size on the line of this TV (Screens) before both');
  assert.equal(shown({ prefs: { logoSize: 'huge' } }), 'small');
  assert.ok(!/function _initLogoSize/.test(MENU), 'the 600 ms pass that put boards on Small is gone');
});

test('the buttons are on a baggage screen only, and the other sizes are named with their place on the settings page', () => {
  const box = MENU_HTML.slice(MENU_HTML.indexOf('<div id="cuBagSize"'), MENU_HTML.indexOf('id="cuSizeTv"'));
  assert.match(box, /Row size of this baggage screen/);
  for (const n of ['Small', 'Medium', 'Large']) assert.match(box, new RegExp('id="cuSize' + n + '"'), n);
  const note = /<div id="cuSizeNote"[^>]*>([^<]+)<\/div>/.exec(box);
  assert.ok(note, 'a note under the buttons');
  assert.equal(note[1].trim(), 'This screen only, kept when nobody is signed in. The baggage screens of today look the same at all three sizes.');
  const css = fs.readFileSync(path.join(root, 'css', 'menu.css'), 'utf8');
  assert.match(css, /body:not\(\[data-page="bids"\]\) #cuBagSize \{ display: none; \}/);
  assert.match(MENU_HTML, /The departures and arrivals boards: the <a href="https:\/\/settings\.orionconnected\.com\/#look"[^>]*>settings page<\/a> \(Look, Row size\)/);
});

test('the worker keeps only a size the boards know', async () => {
  const store = {};
  const ctx = {
    __name() {}, Date,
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
