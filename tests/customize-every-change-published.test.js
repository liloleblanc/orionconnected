'use strict';
// WHY THIS EXISTS
//
// v24200 (review). EVERY CUSTOMIZE CHANGE IS PUBLISHED. The push of the
// Customize panel to the airport waits 900 ms, so a run of clicks goes as one
// save, and each call used to start that wait again with its own fields only.
// A row size and then a font picked inside the wait sent the font alone: the
// airport never got the size, and the stamp alignment after the save took the
// size off this screen too, since the airport did not have it. A theme picked
// from the menu bar and a font picked right after it lost the theme the same
// way.
//
// Now the changes wait together in one body (_cuCloudPending in menu.js): each
// call adds its fields over the ones waiting, the theme, its preset and its
// colours replace each other as one look, a size clicked by any of the calls is
// sent (the size this device holds when the click named none), and a call
// that may not send (signed out, or an operator) drops what was waiting.
//
// Everything here runs the real _cuCloudPush of menu.js, with a clock the test
// moves by hand.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const MENU = fs.readFileSync(path.resolve(__dirname, '..', 'fids-current', 'js', 'menu.js'), 'utf8');

// from the timer of the push to the end of the function, as menu.js has them
const at = MENU.indexOf('var _cuCloudTimer = null;');
const fnAt = MENU.indexOf('function _cuCloudPush(code, prefs) {');
const PUSH = MENU.slice(at, MENU.indexOf('\n}\n', fnAt) + 3);
assert.ok(at > 0 && fnAt > at, 'the timer and the push are in menu.js');
assert.ok(PUSH.includes('var _cuCloudPending = null;'), 'the waiting body is declared with the timer');

// One screen of airport YQM: its device copy, the airport config before the
// save, the session, a clock, and every PUT the worker gets.
function screen(o) {
  const opts = o || {};
  const store = { fids_customize_YQM: JSON.stringify(opts.device || {}) };
  const timers = new Map();
  let now = 0, seq = 0;
  const sent = [], notes = [], refreshed = [];
  const ctx = {
    console: { log() {}, warn() {} },
    document: { getElementById: () => null },
    localStorage: {
      getItem: (k) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); }
    },
    setTimeout: (fn, ms) => { const id = ++seq; timers.set(id, { fn, at: now + (ms || 0) }); return id; },
    clearTimeout: (id) => { timers.delete(id); },
    _AC_WORKER_URL: 'https://worker.test',
    _cuSizePush: false,
    _cuSyncNote: (k) => notes.push(k),
    _cuLoad: () => JSON.parse(store.fids_customize_YQM || '{}'),
    refreshAirportConfig: (c) => refreshed.push(c),
    _acFetch: (url, init) => {
      const body = JSON.parse(init.body);
      sent.push({ code: decodeURIComponent(url.split('/').pop()), body });
      const config = Object.assign({}, opts.cloud || {}, body, { updatedAt: 9000 });
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true, config }) });
    }
  };
  let token = 'tok', role = 'admin';
  ctx._acGetToken = () => token;
  ctx.fidsSignedInRole = () => role;
  vm.createContext(ctx);
  vm.runInContext(PUSH, ctx);
  return {
    ctx, sent, notes, refreshed,
    push(code, prefs, sizeClick) { if (sizeClick) ctx._cuSizePush = true; ctx._cuCloudPush(code, prefs); },
    signOut() { token = ''; },
    become(r) { role = r; },
    advance(ms) {
      now += ms;
      for (const [id, t] of [...timers].sort((a, b) => a[1].at - b[1].at)) {
        if (t.at <= now && timers.has(id)) { timers.delete(id); t.fn(); }
      }
    },
    waiting: () => timers.size,
    device: () => JSON.parse(store.fids_customize_YQM || '{}'),
    settle: async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r)); }
  };
}

test('a size and then a font inside the wait are sent together, and the screen keeps its size', async () => {
  const s = screen({ device: { logoSize: 'large', font: 'bricolage', savedAt: 100 }, cloud: { logoSize: 'small' } });
  s.push('YQM', { logoSize: 'large' }, true);   // the click (cuSetSize, then its own save)
  s.advance(400);
  s.push('YQM', { font: 'bricolage' });          // a font, before the 900 ms are up
  assert.equal(s.sent.length, 0, 'nothing goes before the wait is over');
  s.advance(900);
  assert.equal(s.sent.length, 1, 'one save');
  assert.deepEqual(s.sent[0].body, { logoSize: 'large', font: 'bricolage' }, 'with both changes in it');
  await s.settle();
  assert.equal(s.device().logoSize, 'large', 'the screen keeps the size it picked');
  assert.equal(s.device().savedAt, 9000, 'and its stamp lines up with the airport');
  assert.deepEqual(s.refreshed, [], 'nothing to take back from the airport');
  assert.equal(s.ctx._cuCloudPending, null, 'nothing waits after the save');
  assert.equal(s.ctx._cuSizePush, false);
  assert.deepEqual(s.notes, ['saved'], 'and the panel says it is saved');
});

test('a theme and then a font are sent together, in either order', () => {
  const a = screen();
  a.push('YQM', { theme: 'mist' });           // the menu bar theme pick (_fidsPersistTheme)
  a.push('YQM', { font: 'bricolage' });       // then the font (cuApplyAndSave)
  a.advance(900);
  assert.deepEqual(a.sent.map((x) => x.body), [{ theme: 'mist', font: 'bricolage' }]);
  const b = screen();
  b.push('YQM', { font: 'bricolage' });
  b.push('YQM', { theme: 'tus-teal' });
  b.advance(900);
  assert.deepEqual(b.sent.map((x) => x.body), [{ font: 'bricolage', theme: 'tus-teal' }]);
});

test('a preset picked after colours replaces the whole look, and keeps every other change', () => {
  const colours = { accent: '#ff0000', hdr: '#000000', hdrText: '#ffffff', bg: '#101010', rowOdd: '#101010', rowEven: '#202020', text: '#ffffff' };
  const other = { accent: '#00ff00', hdr: '#111111', hdrText: '#ffffff', bg: '#003366', rowOdd: '#003366', rowEven: '#002244', text: '#ffffff' };
  // a board theme from the preset grid (smActivatePreset): the colours go
  const a = screen();
  a.push('YQM', { theme: 'custom', customColors: colours });
  a.push('YQM', { font: 'bricolage' });
  a.push('YQM', { theme: 'tus-teal' });
  a.advance(900);
  assert.deepEqual(a.sent.map((x) => x.body), [{ font: 'bricolage', theme: 'tus-teal' }], 'no colours of the look it replaced');
  // a custom preset: its own colours, not the ones before it
  const b = screen();
  b.push('YQM', { theme: 'custom', customColors: colours });
  b.push('YQM', { theme: 'custom', themePresetId: 'p_night', customColors: other });
  b.advance(900);
  assert.deepEqual(b.sent.map((x) => x.body), [{ theme: 'custom', customColors: other }]);
  // colours after a preset: the colours, with the theme the save names
  const c = screen();
  c.push('YQM', { theme: 'custom', themePresetId: 'p_night', customColors: other });
  c.push('YQM', { theme: 'custom', customColors: colours });
  c.advance(900);
  assert.deepEqual(c.sent.map((x) => x.body), [{ theme: 'custom', customColors: colours }]);
});

test('a click on the size this device already holds is sent: the airport gets it', () => {
  // the size was picked before (signed out, or by an operator) and never reached
  // the airport; clicking it again changes no field, so its save names no size
  const s = screen({ device: { logoSize: 'medium', savedAt: 100 }, cloud: { logoSize: 'small' } });
  s.push('YQM', {}, true);
  s.advance(900);
  assert.deepEqual(s.sent.map((x) => x.body), [{ logoSize: 'medium' }]);
  // with no click, a save never sends the size of this device
  const t = screen({ device: { logoSize: 'medium', savedAt: 100 } });
  t.push('YQM', { font: 'bricolage' });
  t.advance(900);
  assert.deepEqual(t.sent.map((x) => x.body), [{ font: 'bricolage' }]);
  // a size the boards do not know is not sent for a click
  const u = screen({ device: { logoSize: 'huge' } });
  u.push('YQM', {}, true);
  u.advance(900);
  assert.equal(u.sent.length, 0, 'nothing to send');
});

test('signed out, or as an operator, nothing is sent and nothing is left waiting', () => {
  // an admin change waits; the session ends before the 900 ms are up
  const s = screen();
  s.push('YQM', { font: 'bricolage' });
  s.push('YQM', { logoSize: 'large' }, true);
  s.signOut();
  s.push('YQM', { theme: 'mist' });
  assert.deepEqual(s.notes, ['local'], 'the panel says it is kept here');
  assert.equal(s.ctx._cuCloudPending, null, 'nothing waits');
  assert.equal(s.ctx._cuSizePush, false, 'no click waits either');
  assert.equal(s.waiting(), 0, 'no timer is left');
  s.advance(5000);
  assert.equal(s.sent.length, 0, 'nothing is sent');
  // an operator, the same: the worker would refuse it
  const o = screen();
  o.push('YQM', { font: 'bricolage' });
  o.become('operator');
  o.push('YQM', { logoSize: 'large' }, true);
  assert.deepEqual(o.notes, ['notAdmin']);
  assert.equal(o.ctx._cuCloudPending, null);
  assert.equal(o.ctx._cuSizePush, false);
  o.advance(5000);
  assert.equal(o.sent.length, 0);
  // an admin save after it carries nothing of what was dropped
  o.become('admin');
  o.push('YQM', { theme: 'mist' });
  o.advance(900);
  assert.deepEqual(o.sent.map((x) => x.body), [{ theme: 'mist' }]);
});

test('a change still waiting for one airport is sent at once when a change for another comes', () => {
  const s = screen();
  s.push('YQM', { font: 'bricolage' });
  s.push('YHZ', { theme: 'mist' });
  assert.deepEqual(s.sent.map((x) => [x.code, x.body]), [['YQM', { font: 'bricolage' }]], 'the first airport gets its change now');
  s.advance(900);
  assert.deepEqual(s.sent.map((x) => [x.code, x.body]), [['YQM', { font: 'bricolage' }], ['YHZ', { theme: 'mist' }]]);
});

test('the direct pushes of menu.js go through the waiting body', () => {
  // the preset grid, the menu bar theme and Publish call _cuCloudPush like the
  // panel does, so a change already waiting is never dropped by them
  for (const [what, re] of [
    ['smActivatePreset', /_cuCloudPush\(_acCurrentCode\(\), preset\.builtin \? \{ theme: _gpPrefs\.theme \}/],
    ['_fidsPersistTheme', /_cuCloudPush\(_acCurrentCode\(\), \{ theme: name \}\);/],
    ['cuPublishLook', /_cuCloudPush\(_acCurrentCode\(\), send\);/]
  ]) assert.match(MENU, re, what + ' pushes through _cuCloudPush');
  assert.equal(PUSH.split('_acFetch(').length - 1, 1, 'the push sends one request, the waiting body');
});

test('a size re-click is sent with the size of its own airport, even when the screen switched airports inside the wait', () => {
  const s = screen({ device: { logoSize: 'large', savedAt: 100 } });
  s.ctx.localStorage.setItem('fids_customize_YHZ', JSON.stringify({ logoSize: 'small' }));
  // a click on the size this YQM screen already holds: the change names no size
  s.push('YQM', {}, true);
  // inside the wait the screen moves to YHZ: the device copy shown is now YHZ
  s.ctx._cuLoad = () => JSON.parse(s.ctx.localStorage.getItem('fids_customize_YHZ'));
  s.push('YHZ', { font: 'x' });
  s.advance(1000);
  const yqm = s.sent.find((p) => p.code === 'YQM');
  assert.ok(yqm, 'the YQM change was sent');
  assert.equal(yqm.body.logoSize, 'large', 'YQM gets its own size, never the one of YHZ');
  const yhz = s.sent.find((p) => p.code === 'YHZ');
  assert.ok(yhz && yhz.body.font === 'x', 'YHZ gets its own change');
});
