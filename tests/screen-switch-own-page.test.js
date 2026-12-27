'use strict';

// ═════════════════════════════════════════════════════════════════════════
// A PAGE OF ITS OWN KEEPS ITS OWN SCREEN (v24299).
//
// gids.html and bids.html are each built for one screen; bids.html carries
// the belt stylesheet. The Display menu of the bar (screenTypeSel, moved
// there by menubar.js) called changeScreenType, which swapped the screen in
// place: a gate drawn under the belt stylesheet (huge tiles, two status
// words run together) and the departures with their header cut off, at an
// address that still read bids belt 2. Another screen type now opens its
// own page; the boot of each page, which asks for its own type, stays.
// ═════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const CORE = fs.readFileSync(path.join(__dirname, '..', 'fids-current', 'js', 'fids-core.js'), 'utf8');
const topFn = (name) => {
  const at = CORE.indexOf('\nfunction ' + name + '(');
  assert.ok(at >= 0, 'fids-core.js defines ' + name);
  const end = CORE.indexOf('\n}\n', at);
  return CORE.slice(at + 1, end + 2);
};

function page(dataPage, search, opts) {
  const o = opts || {};
  const sel = { value: o.shown || 'baggage' };
  const ctx = {
    document: {
      body: { getAttribute: (k) => (k === 'data-page' ? dataPage : null), classList: { toggle() {} } },
      getElementById: (id) => (id === 'apSel' ? { value: 'yqm' } : id === 'screenTypeSel' ? sel : null)
    },
    URLSearchParams, encodeURIComponent, LIVE_MODE: o.live !== false, screenType: o.shown || 'baggage',
    location: { search: search || '', href: 'https://yqm.orionconnected.com/' + (dataPage || 'fids') + (search || '') },
    _restoreApLangs() { ctx.swapped = true; }
  };
  if (o.boardUrl) ctx._menuBoardUrl = o.boardUrl;
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(topFn('_fidsScreenPageFor') + '\n' + topFn('changeScreenType'), ctx);
  return { ctx, sel };
}

test('on the belt page, the Display menu opens the gate page and the departures page, with the airport, mode, face and languages', () => {
  const urls = [];
  const P = page('bids', '?ap=YQM&belt=2&font=orion-nord&langs=fr,en', { boardUrl: (ap, target, params) => { urls.push([ap, target, params]); return '/' + target + '?ap=' + ap; } });
  try { P.ctx.changeScreenType('gate'); } catch (e) { /* the rest of the swap never runs */ }
  assert.equal(P.ctx.location.href, '/gids?ap=YQM', 'it opens the gate page');
  assert.deepEqual(JSON.parse(JSON.stringify(urls[0])), ['YQM', 'gids', { mode: 'live', font: 'orion-nord', langs: 'fr,en' }]);
  assert.notEqual(P.ctx.screenType, 'gate', 'and nothing is swapped in place');
  assert.equal(P.ctx.swapped, undefined);
  assert.equal(P.sel.value, 'baggage', 'the menu shows this page until the next has loaded');
  P.ctx.changeScreenType('main');
  assert.equal(P.ctx.location.href, '/fids?ap=YQM', 'and the departures page');
});

test('on the gate page the belts and the departures open their pages; with no menu helper the address is still the page', () => {
  const P = page('gids', '?ap=YQM&gate=4', { shown: 'gate', live: false });
  P.ctx.changeScreenType('baggage');
  assert.equal(P.ctx.location.href, 'bids.html?ap=YQM&mode=demo');
  P.ctx.changeScreenType('main');
  assert.equal(P.ctx.location.href, 'fids.html?ap=YQM&mode=demo&screen=main', 'told the main board, or it restores a gate this browser kept');
});

test('a paired TV keeps its registry id, a stream screen its keys, and lang= its languages, on the page it opens', () => {
  const P = page('bids', '?ap=YQM&belt=2&screen=ABC234&compact=1&lang=fr', { shown: 'baggage' });
  P.ctx._fidsScreenId = () => 'ABC234';
  P.ctx.changeScreenType('gate');
  assert.equal(P.ctx.location.href, 'gids.html?ap=YQM&mode=live&screen=ABC234&lang=fr&compact=1');
  P.ctx.changeScreenType('main');
  assert.equal(P.ctx.location.href, 'fids.html?ap=YQM&mode=live&screen=ABC234&lang=fr&compact=1', 'its id, not screen=main: the registry gives it its screen');
});

test('each page asking for its own screen, and the departures page, switch in place as before', () => {
  for (const [pg, own] of [['bids', 'baggage'], ['gids', 'gate'], [null, 'gate'], [null, 'baggage'], [null, 'main']]) {
    const P = page(pg, '?ap=YQM', { shown: 'main' });
    try { P.ctx.changeScreenType(own); } catch (e) { /* the swap needs the whole page; it began */ }
    assert.equal(P.ctx.swapped, true, (pg || 'the departures page') + ' asking for ' + own + ' swaps in place');
    assert.match(P.ctx.location.href, /^https:\/\/yqm\.orionconnected\.com\//, 'and stays on its address');
  }
});
