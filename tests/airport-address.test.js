'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// v24144 — A BOARD LANDS ON ITS AIRPORT'S OWN ADDRESS, AND THE OLD BACKDROP
// SHOWS ONLY WHEN THE AIRPORT CHOSE IT.
//
//   fids.orionconnected.com/fids?ap=YYG  ->  https://yyg.orionconnected.com/fids
//
// localStorage is per origin, so one airport opened on two addresses kept two
// device copies of its settings. A device copy of the old Customize field
// "Bottom of the board" (Classic) outranked the airport and showed the old
// backdrop on one address and not the other. Both halves are pinned here:
//   · airportAddress() in host-airport.js (pure), and its thin caller;
//   · _fidsAirportFloorOf() in fids-core.js, and no device copy read.
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const rd = (p) => fs.readFileSync(path.join(ROOT, 'fids-current', p), 'utf8');
const CORE = rd('js/fids-core.js');
const MENU = rd('js/menu.js');
// HTML comments are stripped until none is left: a marker split around a
// comment cannot survive one pass
const noHtmlComments = (s) => { let prev; do { prev = s; s = s.replace(/<!--[\s\S]*?-->/g, ''); } while (s !== prev); return s; };

// The address half (v24144, made strict in v24145: every board on its airport
// address, .app the app only, the phone asked at every arrival, one link
// helper) is pinned in tests/strict-addresses.test.js.

// ── THE BOTTOM OF THE BOARD ────────────────────────────────────────────────

function liftCore(head) {
  const at = CORE.indexOf(head);
  assert.ok(at >= 0, head);
  let d = 0;
  for (let k = CORE.indexOf('{', at); k < CORE.length; k++) {
    if (CORE[k] === '{') d++;
    else if (CORE[k] === '}') { d--; if (d === 0) return CORE.slice(at, k + 1); }
  }
  throw new Error('unterminated ' + head);
}

test('the old backdrop is the airport choice only: classic in the cloud config, nothing else', () => {
  const box = {};
  vm.runInNewContext(liftCore('function _fidsAirportFloorOf(cfg)') + '\nthis.f = _fidsAirportFloorOf;', box);
  assert.equal(box.f({ floor: 'classic' }), 'classic');
  for (const cfg of [null, undefined, {}, { floor: '' }, { floor: 'earth' }, { floor: 'Classic' }, { floor: 'old' }]) {
    assert.equal(box.f(cfg), '', JSON.stringify(cfg));
  }
  // read from the KV copy itself, never getAirportConfig (whose per-browser
  // fids_airport_override_ would win) and never _pref (the device copy)
  const fn = liftCore('function _fidsAirportFloor(code)');
  assert.match(fn, /_airportConfigCache\[norm\]/);
  assert.doesNotMatch(fn, /getAirportConfig|_pref|localStorage/);
  assert.doesNotMatch(CORE, /_pref\('floor'\)/);
});

test('a device copy of the floor is read by nothing, and Customize has no floor control: the settings page does', () => {
  // v24260 — the copy of one browser (fidsDeviceLook) hands over no floor any
  // more, signed in or not, so nothing has to take it out of the store
  const box = {
    document: { body: { dataset: { page: '' } } }, JSON,
    localStorage: { getItem: () => JSON.stringify({ savedAt: 5, floor: 'classic', logoPosition: 'right' }) },
    fidsSignedIn: () => true
  };
  vm.runInNewContext(liftCore('function fidsDeviceLook(iata)') + '\nthis.f = fidsDeviceLook;', box);
  assert.deepEqual(JSON.parse(JSON.stringify(box.f('YYG'))), { savedAt: 5, logoPosition: 'right' });
  const MENU_HTML = noHtmlComments(rd('menu.html'));
  assert.doesNotMatch(MENU_HTML, /cuFloor/, 'no control in the old menu');
  assert.doesNotMatch(MENU, /cuFloor|\bfloor\b\s*[:=]/, 'and nothing of it in menu.js');
  const PAGE = fs.readFileSync(path.join(ROOT, 'settings-site', 'public', 'settings.js'), 'utf8');
  assert.match(PAGE, /simpleCard\(\{ key: 'floor', title: 'Bottom of the board', boards: 'departures and arrivals', field: 'floor', options: FLOORS/);
});
