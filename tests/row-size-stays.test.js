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
// Now the board layers the size like every other look (this device, else the
// airport, else the start size), the menu only lights its pills from that same
// rule, opening the menu saves nothing, a save carries only the pick of the device,
// and the worker keeps only a size the boards know.
//
// v24200. The board menu is for signed-in staff, and the Customize copy of a
// browser layers over the airport look only while someone is signed in
// (fidsDeviceLook). So a pick of this device shows while staff are signed in
// here; a signed-out board shows the size of the airport, else the start size,
// and a click needs a session.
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
// a function kept in a var (var name = function (...) { ... };)
function varFnSource(src, name) {
  const i = src.indexOf('var ' + name + ' = function');
  assert.ok(i >= 0, name + ' must exist');
  let depth = 0, j = src.indexOf('{', i);
  for (; j < src.length; j++) { if (src[j] === '{') depth++; else if (src[j] === '}' && --depth === 0) break; }
  return src.slice(i, j + 1) + ';';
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

test('a pick on this device stays until the airport has a newer one, then the airport wins', () => {
  const b = board();
  b.signIn();   // a pick of this device shows while staff are signed in here (v24200)
  b.setDevice({ logoSize: 'medium', savedAt: 5000 });
  b.setCloud({ updatedAt: 5000, logoSize: 'medium' });
  assert.equal(b.apply(), 'medium');
  assert.equal(b.device().logoSize, 'medium', 'the same save: nothing is deleted');
  b.setDevice({ logoSize: 'medium', savedAt: 6000 });
  b.setCloud({ updatedAt: 5000, logoSize: 'small' });
  assert.equal(b.apply(), 'medium', 'this device is newer: it wins');
  b.setCloud({ updatedAt: 7000, logoSize: 'large' });
  assert.equal(b.apply(), 'large', 'the airport is newer: its size, not Small');
  assert.equal(b.device().logoSize, undefined, 'the older device copy gave its size up');
  assert.equal(b.apply(), 'large', 'and it keeps it');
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

function menuSave() {
  const calls = { save: 0, push: 0, apply: 0, render: 0 };
  const ctx = {
    localStorage: { getItem: () => '{}', setItem() {} },
    _cuStorageKey: () => 'fids_customize_YQM', _acCurrentCode: () => 'YQM',
    _acGetToken: () => 'tok',   // Customize saves for signed-in staff only (v24200)
    _cuReadForm: () => ({ theme: 'mist' }),
    _cuSave() { calls.save++; }, _cuCloudPush() { calls.push++; },
    applyAirportConfigToBoard() { calls.apply++; }, render() { calls.render++; },
    _cuThemeExplicitDefault: false, _cuFontExplicitDefault: false
  };
  // the save sends the airport what it changed (v24200), through the real _cuChangedFields
  vm.runInNewContext('var _cuRestoring = false;' + varFnSource(MENU, '_cuChangedFields') + fnSource(MENU, '_cuRestoreOnly') + fnSource(MENU, 'cuApplyAndSave')
    + ';this.restore = _cuRestoreOnly; this.save = cuApplyAndSave; this.flag = function () { return _cuRestoring; };', ctx);
  return { ctx, calls };
}

test('opening Customize paints the saved look back and saves nothing', () => {
  const { ctx, calls } = menuSave();
  ctx.restore(() => ctx.save());
  assert.deepEqual(calls, { save: 0, push: 0, apply: 1, render: 1 }, 'a restore only applies');
  assert.equal(ctx.flag(), false);
  assert.throws(() => ctx.restore(() => { throw new Error('x'); }));
  assert.equal(ctx.flag(), false, 'a restore that fails leaves saving on');
  ctx.restore(() => { ctx._cuThemeExplicitDefault = true; ctx.save(); });
  assert.equal(ctx._cuThemeExplicitDefault, false, 'a saved theme the select does not list is not a pick of Default');
  ctx.save();
  assert.equal(calls.save, 1, 'a real change still saves');
  assert.equal(calls.push, 1, 'and still goes to the airport');
  const at = MENU.indexOf('(function _cuInitTheme()');
  assert.ok(at > 0);
  const open = MENU.slice(at, at + 2600);
  assert.ok(open.includes('_cuRestoreOnly(cuThemeChanged)'));
  assert.ok(!/^\s*cuThemeChanged\(\);/m.test(open), 'no bare cuThemeChanged() on opening the menu');
});

function realForm() {
  const a = MENU.indexOf('// Hook into the existing _cuReadForm/Paint flow');
  const b = MENU.indexOf('function _cuFormSize(');
  assert.ok(a > 0 && b > a, 'the wrappers sit between these two marks');
  const state = { device: {} };
  const ctx = {
    document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] },
    _cuCurrentPos: '', _cuCurrentMode: '', _cuCurrentSize: '', _cuSizeClicked: false,
    _cuPaintForm() {}, _cuReadColorsFromEditor: () => ({}),
    _cuLoad: () => state.device,
    getAirportConfig: () => null, _acCurrentCode: () => 'YQM',
    BOARD_DENSITY_DEFAULTS: {}, BOARD_DENSITY_FALLBACK: 'small'
  };
  vm.runInNewContext(fnSource(MENU, '_cuReadForm') + fnSource(MENU, '_cuLightSize') + fnSource(MENU, '_cuOnBags') + fnSource(MENU, '_cuShownSize')
    + fnSource(CORE, '_fidsRowSize') + MENU.slice(a, b) + fnSource(MENU, '_cuFormSize')
    + ';this.read = function () { return _cuReadForm(); }; this.paint = function (p) { _cuPaintForm(p); };', ctx);
  return { ctx, state };
}

test('a save of the form, through the real form reader, carries a size only while it is the pick of this device', () => {
  const { ctx, state } = realForm();
  state.device = { logoSize: 'large' };
  ctx.paint(state.device);
  assert.equal(ctx.read().logoSize, 'large', 'painted from the device copy');
  state.device = {};
  assert.equal('logoSize' in ctx.read(), false, 'a newer airport pick shed it, the panel was not painted again: not saved again');
  ctx._cuCurrentSize = 'medium'; ctx._cuSizeClicked = true;
  assert.equal(ctx.read().logoSize, 'medium', 'the click being saved');
  ctx._cuSizeClicked = false; state.device = { logoSize: 'medium' };
  assert.equal(ctx.read().logoSize, 'medium', 'kept while the device copy holds it');
  state.device = {};
  assert.equal('logoSize' in ctx.read(), false, 'dropped once a newer airport pick shed it');
});

test('a click is saved with its own save, and only a click sends a size to the airport', async () => {
  const click = (onBags) => {
    const seen = {};
    const ctx = {
      _cuCurrentSize: '', _cuSizeClicked: false, _cuSizePush: false,
      _acGetToken: () => 'tok',   // signed in: a click needs a session (v24200)
      _cuLightSize() {}, _applyLogoSize() {}, _cuOnBags: () => onBags,
      cuApplyAndSave() { seen.clicked = ctx._cuSizeClicked; seen.push = ctx._cuSizePush; }
    };
    vm.runInNewContext(fnSource(MENU, 'cuSetSize') + ';cuSetSize("large");', ctx);
    return { seen, ctx };
  };
  const dep = click(false);
  assert.deepEqual(dep.seen, { clicked: true, push: true });
  assert.equal(dep.ctx._cuSizeClicked, false, 'after its own save the click is over');
  assert.equal(dep.ctx._cuSizePush, true, 'the push is still to come');
  const bags = click(true);
  assert.deepEqual(bags.seen, { clicked: true, push: false }, 'a click on a bag screen is saved there and never sent to the airport');

  const push = (token, flag, prefs) => {
    const sent = [];
    const c = {
      _acGetToken: () => token, _cuSyncNote() {}, _cuSizePush: flag,
      setTimeout: (fn) => { fn(); return 1; }, clearTimeout() {},
      localStorage: { getItem: () => null, setItem() {} },
      _AC_WORKER_URL: 'https://worker.test', console: { log() {}, warn() {} },
      _acFetch: (url, opts) => { sent.push(JSON.parse(opts.body)); return new Promise(() => {}); }
    };
    vm.runInNewContext('var _cuCloudTimer = null;' + fnSource(MENU, '_cuCloudPush') + ';_cuCloudPush("YQM", ' + JSON.stringify(prefs) + ');', c);
    return { sent, flag: c._cuSizePush };
  };
  const look = { theme: 'mist', font: 'bricolage', logoSize: 'large' };
  const plain = push('tok', false, look);
  assert.equal(plain.sent.length, 1);
  assert.equal('logoSize' in plain.sent[0], false, 'a change of another look never sends the size of this device');
  assert.equal(plain.sent[0].theme, 'mist');
  const clicked = push('tok', true, look);
  assert.equal(clicked.sent[0].logoSize, 'large', 'a click does');
  assert.equal(clicked.flag, false, 'once');
  const settle = async (flag, device, cloudSize) => {
    const store = { fids_customize_YQM: JSON.stringify(device) };
    const calls = { refresh: 0 };
    const c = {
      _acGetToken: () => 'tok', _cuSyncNote() {}, _cuSizePush: flag, document: { getElementById: () => null },
      setTimeout: (fn) => { fn(); return 1; }, clearTimeout() {},
      localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
      _AC_WORKER_URL: 'https://worker.test', console: { log() {}, warn() {} },
      refreshAirportConfig() { calls.refresh++; },
      _acFetch: (url, opts) => {
        const sent = JSON.parse(opts.body);
        const config = Object.assign({ logoSize: cloudSize }, sent, { updatedAt: 9000 });
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true, config }) });
      }
    };
    vm.runInNewContext('var _cuCloudTimer = null;' + fnSource(MENU, '_cuCloudPush') + ';_cuCloudPush("YQM", ' + JSON.stringify(Object.assign({ theme: 'mist' }, device)) + ');', c);
    for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r));
    return { device: JSON.parse(store.fids_customize_YQM), calls };
  };
  const stale = await settle(false, { logoSize: 'medium', savedAt: 100 }, 'large');
  assert.equal(stale.device.logoSize, undefined, 'a save of the theme gives an older size of this device up');
  assert.equal(stale.device.savedAt, 9000, 'and the stamps line up');
  assert.equal(stale.calls.refresh, 1, 'and the screen takes the airport size at once');
  const same = await settle(false, { logoSize: 'large', savedAt: 100 }, 'large');
  assert.equal(same.device.logoSize, 'large', 'the same size as the airport stays');
  const picked = await settle(true, { logoSize: 'medium', savedAt: 100 }, 'large');
  assert.equal(picked.device.logoSize, 'medium', 'a click that was sent stays (the airport took it)');
  const out = push('', true, look);
  assert.equal(out.sent.length, 0, 'signed out: nothing goes to the airport');
  assert.equal(out.flag, false, 'and a signed-out click is not sent later by the next signed-in save');
});

// v24200 — THE ROW SIZE FOLLOWS THE SIGNED-IN RULE. applyAirportConfigToBoard hands
// _fidsRowSize the device layer of the rest of the look (fidsDeviceLook), which is
// empty on a signed-out board, so a visitor sees the size of the airport, else the
// start size. A click needs a session, and a size an operator clicked (the worker
// refuses the push) is not sent later by an admin save or Publish on that screen.
test('signed out, the row size is the size of the airport: no copy of this device and no click of this screen sets it', () => {
  // the real board: the pick of this device waits for staff, and nothing of it is deleted
  const b = board();
  b.setDevice({ logoSize: 'large', savedAt: 9000 });
  b.setCloud({ updatedAt: 5000, logoSize: 'medium' });
  assert.equal(b.apply(), 'medium', 'signed out: the airport size, though this device holds a newer pick');
  assert.equal(b.device().logoSize, 'large', 'the pick is kept for staff, not deleted');
  b.signIn();
  assert.equal(b.apply(), 'large', 'signed in: the pick of this device');
  b.signOut();
  assert.equal(b.apply(), 'medium', 'signed out again: the airport size');
  b.setCloud({ updatedAt: 5000 });
  assert.equal(b.apply(), 'small', 'no airport size: the start size, never the device copy');
  // a bag screen: its own pick while staff are signed in; for visitors the size an
  // editor picked on it (v24200 review: fids_bag_size_IATA, signed for), else the
  // start size, never the size of the airport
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

  // a click on a signed-out screen sets nothing and leaves nothing waiting to be sent
  const seen = { applied: [], lit: [], saves: 0 };
  const c = {
    _cuCurrentSize: '', _cuSizeClicked: false, _cuSizePush: false, _acGetToken: () => null,
    _cuLightSize(s) { seen.lit.push(s); }, _applyLogoSize(s) { seen.applied.push(s); }, _cuOnBags: () => false,
    cuApplyAndSave() { seen.saves++; }
  };
  vm.runInNewContext(fnSource(MENU, 'cuSetSize') + ';cuSetSize("large");', c);
  assert.deepEqual(seen, { applied: [], lit: [], saves: 0 }, 'signed out: the rows keep the airport size');
  assert.equal(c._cuCurrentSize, '');
  assert.equal(c._cuSizePush, false, 'no size waits for the next signed-in save');

  // an operator clicks a size: the airport is not sent it, then or later
  const sent = [], notes = [];
  const p = {
    role: 'operator', _acGetToken: () => 'tok', _cuSyncNote: (k) => notes.push(k), _cuSizePush: true,
    setTimeout: (fn) => { fn(); return 1; }, clearTimeout() {},
    localStorage: { getItem: () => null, setItem() {} },
    _AC_WORKER_URL: 'https://worker.test', console: { log() {}, warn() {} },
    _acFetch: (url, opts) => { sent.push(JSON.parse(opts.body)); return new Promise(() => {}); }
  };
  p.fidsSignedInRole = () => p.role;
  vm.runInNewContext('var _cuCloudTimer = null;' + fnSource(MENU, '_cuCloudPush') + ';this.push = _cuCloudPush;', p);
  p.push('YQM', { logoSize: 'large' });
  assert.equal(sent.length, 0, 'the worker refuses an operator: nothing is sent');
  assert.deepEqual(notes, ['notAdmin']);
  assert.equal(p._cuSizePush, false, 'and the click is dropped like a signed-out one');
  p.role = 'admin';   // an admin signs in on this screen and publishes the look kept here
  p.push('YQM', { theme: 'mist', logoSize: 'large' });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].theme, 'mist');
  assert.equal('logoSize' in sent[0], false, 'the size the operator clicked is not sent with it');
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

test('the menu lights the size the board shows and never sets the board by painting', () => {
  const shown = (prefs, cloud, page) => {
    const ctx = {
      BOARD_DENSITY_DEFAULTS: {}, BOARD_DENSITY_FALLBACK: 'small',
      document: { body: { dataset: page ? { page } : {} } },
      _acCurrentCode: () => 'YQM', getAirportConfig: () => cloud
    };
    vm.runInNewContext(fnSource(CORE, '_fidsRowSize') + fnSource(MENU, '_cuOnBags') + fnSource(MENU, '_cuShownSize') + ';this.out = _cuShownSize(' + JSON.stringify(prefs) + ');', ctx);
    return ctx.out;
  };
  assert.equal(shown({}, { logoSize: 'large' }), 'large', 'no pick here: the pill of the airport size lights');
  assert.equal(shown({}, { logoSize: 'large' }, 'bids'), 'small', 'a bag screen lights its own size');
  assert.equal(shown({ logoSize: 'medium' }, { logoSize: 'large' }), 'medium');
  assert.equal(shown({}, null), 'small');
  const wrap = MENU.slice(MENU.indexOf('if (_origPaintForm) {'), MENU.indexOf('function _cuFormSize('));
  assert.ok(wrap.includes('_cuLightSize(_cuShownSize(prefs))'));
  assert.ok(!wrap.includes('_applyLogoSize('), 'painting the form does not set the board');
  assert.ok(!/function _initLogoSize/.test(MENU), 'the 600 ms pass that put boards on Small is gone');
  assert.ok(!MENU.includes("_applyLogoSize((p && p.logoSize) || 'small')"));
  assert.match(fnSource(MENU, 'cuSetSize'), /_applyLogoSize\(_cuCurrentSize\);[\s\S]*cuApplyAndSave\(\);/, 'a click still applies at once and saves');
});

test('the menu says what the buttons set and where it goes', () => {
  assert.match(MENU_HTML, /<div class="sm-label">Row size <span[^>]*>\(the rows and their logos\)<\/span><\/div>/);
  assert.ok(!MENU_HTML.includes('Logo Size <span'), 'the old name is gone');
  const note = /<div id="cuSizeNote"[^>]*>([^<]+)<\/div>/.exec(MENU_HTML);
  assert.ok(note, 'a note under the buttons');
  assert.match(note[1], /every screen at this airport/);
  assert.match(note[1], /this screen only/);
  const pills = MENU_HTML.indexOf('id="cuSizeLarge"');
  assert.ok(pills > 0 && note.index > pills, 'the note sits under the buttons');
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
