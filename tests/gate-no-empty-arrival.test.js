'use strict';

// v24306 — NO ARRIVAL TIME, NO ARRIVAL BOX.
//
// Some destinations never say when a flight lands, and the gate held an Arrival
// box with a dash in it all day (Moncton gate 4 to Toronto, 2026-12-30). The box
// in the left column, the row on the overview card and the line on the phone
// page are now there only with a time to print, or while the destination has
// not answered yet, so a flight that gets its time never sees the column move.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const CORE = fs.readFileSync(path.join(__dirname, '..', 'fids-current', 'js', 'fids-core.js'), 'utf8');
function fnSource(name) {
  const at = CORE.indexOf('function ' + name + '(');
  assert.ok(at >= 0, name + ' must exist');
  let i = CORE.indexOf('{', at), depth = 0;
  for (; i < CORE.length; i++) {
    if (CORE[i] === '{') depth++;
    else if (CORE[i] === '}' && --depth === 0) return CORE.slice(at, i + 1);
  }
  throw new Error('no end for ' + name);
}
const settle = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };
// a board with its own clock for the 12-second wait
function board(answer) {
  const st = { rebuilds: 0, timers: [] };
  const B = new Function('fetch', 'requestGateRebuild', 'setTimeout',
    "var _FARARR_BASE = 'https://fids-proxy.example/fararr';\nvar _FARARR_WAIT_MS = 12000;\n"
    + 'var _farArrStore = Object.create(null), _farArrTried = Object.create(null), _farArrSaid = Object.create(null);\n'
    + ['_farArrKey', '_farArrWaiting', '_farArrSettle', '_farArrGet', '_farArrKick'].map(fnSource).join('\n')
    + '\nreturn { kick: _farArrKick, get: _farArrGet, waiting: _farArrWaiting, tried: _farArrTried };')(
    answer, () => { st.rebuilds++; }, (f, ms) => { st.timers.push({ f, ms }); });
  return Object.assign(st, B);
}
const row = { flight: 'AC1983', _sortTs: Date.parse('2026-12-31T05:00:00-04:00'), _locIata: 'YYZ', dest: 'Toronto' };
const says = (j) => async () => ({ ok: true, json: async () => j });

test('while the destination is asked the box waits; its first "no" takes it off, once', async () => {
  for (const j of [{ found: false }, { found: false, unavailable: true }, { oops: 1 }]) {
    const b = board(says(j));
    assert.equal(b.waiting(row), false, 'nobody asked: nothing to wait for');
    b.kick(row, 'YQM');
    assert.equal(b.waiting(row), true, 'asked, no answer yet');
    await settle();
    assert.equal(b.waiting(row), false, JSON.stringify(j));
    assert.equal(b.rebuilds, 1, 'one repaint takes the box off');
    for (const k in b.tried) b.tried[k] = 0;
    b.kick(row, 'YQM'); await settle();
    assert.equal(b.waiting(row), false, 'asked again: the box does not come back to wait');
    assert.equal(b.rebuilds, 1, 'and nothing repaints');
  }
});

test('a time is one repaint and no wait; a time that comes after a "no" brings the box back', async () => {
  const time = { found: true, sched: '2026-12-31 06:15', schedTs: 1 };
  const b = board(says(time));
  b.kick(row, 'YQM'); await settle();
  assert.equal(b.waiting(row), false);
  assert.equal(b.get(row).found, true);
  assert.equal(b.rebuilds, 1);
  let next = { found: false, unavailable: true };
  const c = board(async () => ({ ok: true, json: async () => next }));
  c.kick(row, 'YQM'); await settle();
  next = time;
  for (const k in c.tried) c.tried[k] = 0;
  c.kick(row, 'YQM'); await settle();
  assert.equal(c.get(row).found, true);
  assert.equal(c.rebuilds, 2, 'off, then back with its time');
});

test('a destination that never answers, or a failed request, does not hold the box', async () => {
  const b = board(() => new Promise(() => {}));
  b.kick(row, 'YQM'); await settle();
  assert.equal(b.waiting(row), true);
  assert.deepEqual(b.timers.map((t) => t.ms), [12000]);
  b.timers[0].f();
  assert.equal(b.waiting(row), false, '12 seconds and no word');
  assert.equal(b.rebuilds, 1);
  const c = board(async () => { throw new Error('offline'); });
  c.kick(row, 'YQM'); await settle();
  assert.equal(c.waiting(row), false);
  c.timers[0].f();
  assert.equal(c.rebuilds, 1, 'the timer after an answer does nothing');
});

test('the three places read the same two facts: a time, or still being asked', () => {
  const render = fnSource('renderDedicatedScreen');
  assert.match(render, /_arrWait = !arrTimeStr && _farArrWaiting\(currentFlight\);/);
  assert.match(render, /renderMobileGateHtml\(\{[^}]*arrWait: _arrWait/);
  assert.match(render, /uxgGateHtml\(\{[^}]*arrWait: _arrWait/);
  // the left column
  assert.match(fnSource('uxgGateHtml'), /arrNone: !arrTimeStr && !ctx\.arrWait/);
  const at = CORE.indexOf('if (vars && vars.arrNone) return \'\';');
  assert.ok(at > 0 && CORE.indexOf('_shelf(_badge(_svgArrive)', at) - at < 2500, 'the Arrival shelf is the one left out');
  // the overview card
  assert.match(fnSource('uxgGateHtml'), /arrWait: !arrTimeStr && !!ctx\.arrWait,/);
  assert.match(fnSource('_gateCardHtml'), /if \(m\.arr \|\| m\.arrWait\) rows \+= _gcRow\('arrival'/);
  // the phone page: the label and the value go together
  const phone = fnSource('renderMobileGateHtml');
  assert.match(phone, /\(\(arrTimeStr \|\| ctx\.arrWait\)\s*\? '<div[^\n]*TL\('arrivesAt'\)[^\n]*\n[^\n]*\(arrTimeStr \|\| '—'\)[^\n]*\n\s*: ''\)/);
});
