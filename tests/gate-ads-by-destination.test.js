'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// AN AD CAN BE FOR THE FLIGHTS TO A CITY (v24274).
//
// The ads of a gate screen were picked by airline alone, the same at every
// airport. A library item can now say where the flights it plays on go
// (playback.to, airport codes): a tourism video about Moncton plays at the
// gates of flights going to Moncton, in Toronto or Ottawa, and not at the
// gates of Moncton, where people are leaving. An item that says nothing plays
// on every flight of its airline, as before.
//
// What is pinned here, on the shipped code:
//   - the rule (fidsAdForFlight): no list, or a list with no airport code in
//     it, is every flight; a list needs a flight, and one of its codes among
//     the places the flight goes to; a broken value never throws,
//   - where a flight goes (fidsAdFlightCodes): its destination and its stops,
//     from the fields the Algonquin page and the hotel lists read, never the
//     airport of the screen,
//   - the deck (_buildGateAdSlideList): the ads of other flights are left out
//     before the plan, so one ad only plays the first ad of this flight,
//   - the turn: a gate that goes to its next flight in the middle of a slide
//     shows no ad of the flight before it after that slide. Run on the real
//     rotation timer and painter, on a fake clock.
// The server part (mediaPlaybackProblem, handlePatchLibraryItem) and the
// settings page are in settings-page.test.js.
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const CORE = fs.readFileSync(path.join(ROOT, 'fids-current', 'js', 'fids-core.js'), 'utf8');
const LOCAL = fs.readFileSync(path.join(ROOT, 'fids-current', 'js', 'local-media.js'), 'utf8');

// A top-level function of fids-core.js: one line, or to the closing brace at the start of a line.
function topFn(name) {
  const at = CORE.indexOf('\nfunction ' + name + '(') + 1;
  assert.ok(at > 0, name + ' must exist');
  const first = CORE.slice(at, CORE.indexOf('\n', at));
  if (first.endsWith('}')) return first;
  const end = CORE.indexOf('\n}\n', at);
  assert.ok(end > at, name + ' must end');
  return CORE.slice(at, end + 2);
}
function topVar(name) {
  const m = new RegExp('\\nvar ' + name + ' = [^;]+;').exec(CORE);
  assert.ok(m, 'var ' + name);
  return m[0].trim();
}

const pure = {};
vm.createContext(pure);
vm.runInContext([topFn('_flightLegs'), topFn('fidsAdForFlight'), topFn('fidsAdFlightCodes')].join('\n'), pure);
const { fidsAdForFlight, fidsAdFlightCodes } = pure;
const goes = (...a) => Array.from(fidsAdFlightCodes(...a));
const ad = (to) => ({ id: 'x', playback: { to } });

// ── THE RULE ───────────────────────────────────────────────────────────────
test('an ad with no cities of its own plays on every flight, and with no flight, as before', () => {
  for (const none of [{}, { playback: null }, { playback: {} }, { playback: { loop: false, duration: 30 } }, ad(undefined), ad(null), ad([])]) {
    assert.equal(fidsAdForFlight(none, ['YYZ']), true, JSON.stringify(none));
    assert.equal(fidsAdForFlight(none, []), true, JSON.stringify(none) + ', no flight on the gate');
  }
});

test('an ad with cities plays on a flight that goes to one of them, or stops there, and nowhere else', () => {
  assert.equal(fidsAdForFlight(ad(['YQM']), ['YQM']), true, 'the destination');
  assert.equal(fidsAdForFlight(ad(['YQM']), ['YYT', 'YQM']), true, 'a stop on the way');
  assert.equal(fidsAdForFlight(ad(['YFC', 'YQM']), ['YQM']), true, 'one of several');
  assert.equal(fidsAdForFlight(ad(['YQM']), ['YYZ']), false, 'another city');
  assert.equal(fidsAdForFlight(ad(['YQM']), []), false, 'no flight on the gate');
  assert.equal(fidsAdForFlight(ad(['YQM']), null), false);
  assert.equal(fidsAdForFlight(ad(['YQM']), undefined), false);
});

test('a broken value never throws: what is no airport code is passed over, and nothing left means no choice', () => {
  for (const junk of ['YQM', 7, true, {}, { 0: 'YQM', length: 1 }, ['', null, 7, {}, [], 'Moncton', 'YQ', 'CYQM', 'Y1M', undefined]]) {
    assert.equal(fidsAdForFlight(ad(junk), ['YYZ']), true, JSON.stringify(junk) + ' is no choice: every flight');
    assert.equal(fidsAdForFlight(ad(junk), []), true, JSON.stringify(junk));
  }
  const mixed = ad([null, 'Moncton', ' yqm ', 9]);
  assert.equal(fidsAdForFlight(mixed, ['YQM']), true, 'the one good code counts, whatever its case');
  assert.equal(fidsAdForFlight(mixed, ['YYZ']), false);
  for (const none of [null, undefined, 0, 'x', { playback: 'x' }, { playback: 3 }]) assert.equal(fidsAdForFlight(none, ['YYZ']), true);
});

test('where the flight goes: its destination and its stops, never the airport of the screen, none without a flight', () => {
  assert.deepEqual(goes({ _locIata: 'YQM' }, 'YYZ'), ['YQM']);
  assert.deepEqual(goes({ _locIata: 'yqm' }, 'YYZ'), ['YQM']);
  assert.deepEqual(goes({ _locIata: 'YYT', _stops: [{ iata: 'YQM' }, { iata: 'YYT' }] }, 'YUL'), ['YYT', 'YQM']);
  assert.deepEqual(goes({ _locIata: 'YQM', _stops: [{ iata: 'YQM' }] }, 'YYZ'), ['YQM'], 'one stop is the destination');
  assert.deepEqual(goes({ _locIata: 'YYZ', _stops: [{ iata: 'YQM' }, { iata: 'YYZ' }] }, 'YQM'), ['YYZ'], 'people at Moncton are leaving it');
  assert.deepEqual(goes(null, 'YYZ'), []);
  assert.deepEqual(goes({}, 'YYZ'), []);
  assert.deepEqual(goes({ _locIata: null, _stops: 'x' }, null), []);
  // the same fields as the cards that are for a destination already
  const ALG = fs.readFileSync(path.join(ROOT, 'fids-current', 'js', 'algonquin-card.js'), 'utf8');
  for (const [what, src] of [['the Algonquin page', ALG], ['the ads', topFn('fidsAdFlightCodes')]]) {
    assert.match(src, /cf\._locIata/, what); assert.match(src, /_flightLegs\(cf\)/, what);
  }
  assert.match(topFn('_buildGateAdSlideList'), /fidsAdFlightCodes\(window\._gateCurrentFlight, window\._gateIata\)/);
});

// ── THE DECK, AND ITS TURNS ────────────────────────────────────────────────
// The shipped deck builder, rotation timer and painter, with the library and
// the lists of one airline, a fake clock and a centre panel that notes what
// is painted on it. An ad of the board itself is shown by its name.
const S = 1000;
const DECK_VARS = (() => {
  const a = CORE.indexOf('\nvar _gateAdTimer = null;');
  const b = CORE.indexOf('\nvar _gateAdRetimeNow = null;', a);
  assert.ok(a > 0 && b > a, 'the state of the deck');
  return CORE.slice(a, b + '\nvar _gateAdRetimeNow = null;'.length);
})();
const CODE = [
  DECK_VARS,
  ['FIDS_AD_SECONDS_MIN', 'FIDS_AD_SECONDS_MAX', '_GATE_CARD_TYPES', '_GATE_CARD_DWELL_MS', 'GATE_ADS'].map(topVar).join('\n'),
  'var _mediaAssignCache = null, _mediaLibCache = null;',
  ...['_flightLegs', 'fidsAdForFlight', 'fidsAdFlightCodes', 'fidsAdSlotPlan', 'fidsAdSeconds', 'fidsAdLoops', 'fidsAdYouTubeSrc',
    '_gateAdRetime', '_gateAdOwnMs', '_resolveAssignedItems', 'getAssignedVideosForAirline', 'getAssignedImagesForAirline',
    '_buildGateAdSlideList', '_getGateAdTotalSlots', '_getGateAdSlideAt', '_getGateAdDwellMs', 'renderGateAd', '_restartGateAdsTimer'].map(topFn)
].join('\n');

const pic = (id, to, extra = {}) => ({ id, type: 'image', source: 'upload', url: 'https://x.test/' + id + '.png', playback: to === undefined ? undefined : { to }, ...extra });
const TO_YQM = { airline: 'AC', _locIata: 'YQM' }, TO_YOW = { airline: 'AC', _locIata: 'YOW' };

function gate({ items, images, videos, flight, at = 'YYZ', stream = false, local = [] }) {
  let now = 0, seq = 0;
  const timers = new Map(), shown = [];
  const setT = (fn, ms) => { const id = ++seq; timers.set(id, { id, fn, due: now + Math.max(0, Number(ms) || 0) }); return id; };
  const clearT = (id) => { timers.delete(id); };
  const el = {
    firstChild: null, children: [], style: {}, parentNode: null, offsetWidth: 0, closest: () => null, querySelector: () => null,
    set innerHTML(h) {
      const m = /x\.test\/([\w-]+)\.(?:png|mp4)/.exec(h) || /<i>(\w+)<\/i>/.exec(h);
      el.firstChild = h ? { html: h } : null;
      if (h) shown.push({ t: now, what: m ? m[1] : 'other' });
    }
  };
  const ctx = {
    console, JSON, Math, Array, Object, String, Number, parseInt, isFinite, encodeURIComponent, URL, URLSearchParams,
    Date: { now: () => now }, setTimeout: setT, clearTimeout: clearT, clearInterval: clearT, requestAnimationFrame: (fn) => setT(fn, 16),
    location: { search: '', origin: 'https://fids.orionconnected.com' },
    document: {
      documentElement: { classList: { contains: (c) => stream && c === 'fids-stream' } },
      getElementById: (id) => (id === 'gateAdCarousel' ? el : null), querySelector: () => null, querySelectorAll: () => []
    },
    langs: ['en', 'fr'],
    getGateAds: () => [], _welcomeCardData: () => ({ welcome: true }), buildGateAdHtml: () => '<i>Welcome</i>',
    _gateCardsDue: () => ({}), _gateCardsLive: () => null,
    _setGateStaticAdArt: () => {}, _adVisibleRect: () => null, _adBackdropHtml: () => '', _adTechFrameHtml: () => '',
    _preloadGateAdMediaForSlide: () => {}, _fidsMediaApplyPending: () => false, _gateAdVideoHoldMs: () => 0,
    _gateAdWatchEnd: () => {}, _gateAdListId: () => ''
  };
  ctx.window = ctx; ctx.self = ctx; ctx.top = ctx;
  vm.createContext(ctx);
  vm.runInContext(CODE, ctx, { filename: 'fids-core.js (the ad deck)' });
  ctx._mediaLibCache = { items };
  ctx._mediaAssignCache = { airlines: { AC: { images: images || { mode: 'rotate', itemIds: [] }, videos: videos || { mode: 'rotate', itemIds: [] } } } };
  ctx._gateCurrentAirline = 'AC'; ctx._gateIata = at; ctx._gateCurrentFlight = flight;
  ctx.FIDS_MEDIA = { getAssignedVideosForAirline: (c) => ctx.getAssignedVideosForAirline(c), getAssignedImagesForAirline: (c) => ctx.getAssignedImagesForAirline(c).concat(local) };
  const G = {
    ctx, shown,
    deck: () => Array.from(ctx._buildGateAdSlideList(), (s) => (s.type === 'custom' ? s.item.id : s.type)),
    flight(f) { ctx._gateCurrentFlight = f; return G; },
    start() { ctx._gateAdAuthChange = true; ctx.renderGateAd(0); ctx._gateAdAuthChange = false; ctx._restartGateAdsTimer(); return G; },
    runTo(T) {
      for (;;) {
        let next = null;
        for (const t of timers.values()) if (t.due <= T && (!next || t.due < next.due || (t.due === next.due && t.id < next.id))) next = t;
        if (!next) break;
        timers.delete(next.id); now = next.due; next.fn();
      }
      now = T;
      return G;
    },
    up: () => shown[shown.length - 1].what
  };
  return G;
}
const all = (ids, mode = 'rotate', primaryId = null) => ({ mode, itemIds: ids, primaryId });

test('the deck of a gate: the ads for this flight and the ads for every flight, in list order', () => {
  const items = [pic('promo'), pic('moncton', ['YQM']), pic('ottawa', ['YOW']), pic('maritimes', ['YQM', 'YHZ'])];
  const images = all(['promo', 'moncton', 'ottawa', 'maritimes']);
  assert.deepEqual(gate({ items, images, flight: TO_YQM }).deck(), ['promo', 'moncton', 'maritimes'], 'a flight to Moncton');
  assert.deepEqual(gate({ items, images, flight: TO_YOW }).deck(), ['promo', 'ottawa'], 'a flight to Ottawa');
  assert.deepEqual(gate({ items, images, flight: { airline: 'AC', _locIata: 'YYT', _stops: [{ iata: 'YQM' }, { iata: 'YYT' }] }, at: 'YUL' }).deck(), ['promo', 'moncton', 'maritimes'], 'a flight that stops at Moncton');
  assert.deepEqual(gate({ items, images, flight: { airline: 'AC', _locIata: 'YYZ' }, at: 'YQM' }).deck(), ['promo'], 'a departure from Moncton: not the video about Moncton');
  assert.deepEqual(gate({ items, images, flight: null }).deck(), ['promo'], 'no flight on the gate');
  // the videos are one list of their own, read the same way
  const film = { id: 'film', type: 'video', source: 'upload', url: 'https://x.test/film.mp4', playback: { loop: false, to: ['YQM'] } };
  const tour = { id: 'tour', type: 'video', source: 'youtube', ytType: 'playlist', ytId: 'PL361KjVt-YbJ9rU7cwcvSj-LJ2oRfFZmP', playback: { to: ['YOW'] } };
  const withFilms = (flight, stream) => gate({ items: items.concat(film, tour), images, videos: all(['film', 'tour']), flight, stream }).deck();
  assert.deepEqual(withFilms(TO_YQM), ['film', 'promo', 'moncton', 'maritimes']);
  assert.deepEqual(withFilms(TO_YOW), ['tour', 'promo', 'ottawa']);
  assert.deepEqual(withFilms(TO_YQM, true), ['promo', 'moncton', 'maritimes'], 'the streams still play pictures only');
  // an ad nobody gave a city: the same deck on every flight, as before
  const plain = { items: [pic('a'), pic('b', [])], images: all(['a', 'b'], 'rotate', 'b') };
  for (const flight of [TO_YQM, TO_YOW, null]) assert.deepEqual(gate({ ...plain, flight }).deck(), ['b', 'a']);
  // links pasted on one screen have no cities: they play on, as before
  const local = [{ item: { id: 'loc_a', type: 'image', url: 'https://x.test/loc_a.png', playback: { loop: false } }, mode: 'rotate', primaryId: null, local: true }];
  assert.deepEqual(gate({ items, images, flight: TO_YOW, local }).deck(), ['promo', 'ottawa', 'loc_a']);
});

test('one ad only: a main ad for other flights gives its place to the first ad that is for this one', () => {
  const items = [pic('a', ['YOW']), pic('b'), pic('c', ['YQM']), pic('d')];
  const images = all(['a', 'b', 'c', 'd'], 'single', 'c');
  assert.deepEqual(gate({ items, images, flight: TO_YQM }).deck(), ['c'], 'its own flight: the main ad');
  assert.deepEqual(gate({ items, images, flight: TO_YOW }).deck(), ['a'], 'another flight: the first in the list that is for it');
  assert.deepEqual(gate({ items, images, flight: { airline: 'AC', _locIata: 'YHZ' } }).deck(), ['b'], 'and never one for other flights');
  // take turns: from the main ad where it plays, else from the first that plays
  const turns = all(['a', 'b', 'c', 'd'], 'rotate', 'c');
  assert.deepEqual(gate({ items, images: turns, flight: TO_YQM }).deck(), ['c', 'd', 'b']);
  assert.deepEqual(gate({ items, images: turns, flight: TO_YOW }).deck(), ['a', 'b', 'd']);
  // nothing for this flight: the Welcome card, never a blank panel
  assert.deepEqual(gate({ items: [items[2]], images: all(['c'], 'single', 'c'), flight: TO_YOW }).deck(), ['ad']);
});

test('the gate goes to its next flight: the slide up ends its turn, and no ad of the flight before comes after it', () => {
  const items = [pic('promo'), pic('moncton', ['YQM']), pic('ottawa', ['YOW'])];
  const G = gate({ items, images: all(['promo', 'moncton', 'ottawa']), flight: TO_YQM }).start();
  G.runTo(30 * S);
  assert.equal(G.up(), 'moncton', 'the second slide, 22 s in');
  G.flight(TO_YOW);              // in the middle of that slide, the gate turns to its next flight
  const before = G.shown.length;
  G.runTo(43 * S);
  assert.equal(G.shown.length, before, 'the slide under way keeps its turn');
  G.runTo(300 * S);
  const after = G.shown.slice(before).map((x) => x.what);
  assert.ok(after.length >= 10, 'the deck went on');
  assert.ok(near(G.shown[before].t, 44 * S), 'the next slide came at the end of that turn');
  assert.ok(!after.includes('moncton'), 'and the ad of the flight before is gone: ' + after.join(' '));
  assert.deepEqual([...new Set(after)].sort(), ['ottawa', 'promo']);
  // and back: a flight to Moncton again brings it back
  G.flight(TO_YQM).runTo(360 * S);
  assert.ok(G.shown.slice(before + after.length).some((x) => x.what === 'moncton'));
  assert.notEqual(G.up(), 'ottawa');
});

test('the only ad of the gate is for the flight before: its turn ends and the Welcome card takes its place', () => {
  const G = gate({ items: [pic('moncton', ['YQM'])], images: all(['moncton']), flight: TO_YQM }).start();
  G.runTo(50 * S);
  assert.equal(G.up(), 'moncton');
  G.flight(TO_YOW).runTo(70 * S);
  assert.equal(G.up(), 'Welcome');
  // a repaint in the middle of a turn (a board rebuild that lost the panel) asks the deck too
  const H = gate({ items: [pic('moncton', ['YQM'])], images: all(['moncton']), flight: TO_YQM }).start();
  H.flight(TO_YOW);
  H.ctx.renderGateAd(0);
  assert.equal(H.up(), 'Welcome');
});
function near(a, b) { return Math.abs(a - b) <= 200; }

// ── THE OTHER READERS OF THE LIBRARY ───────────────────────────────────────
test('the item reaches the deck whole: the board hands it over as the server sent it, and local-media.js adds to it only', () => {
  const item = pic('moncton', ['YQM']);
  const G = gate({ items: [item], images: all(['moncton']), flight: TO_YQM });
  assert.deepEqual(JSON.parse(JSON.stringify(G.ctx.getAssignedImagesForAirline('AC')[0].item)), JSON.parse(JSON.stringify(item)));
  const win = { FIDS_MEDIA: { getAssignedVideosForAirline: () => [], getAssignedImagesForAirline: () => [{ item, mode: 'single', primaryId: 'moncton' }] } };
  const ctx = { window: win, setInterval: () => 0, clearInterval() {} };
  vm.createContext(ctx);
  vm.runInContext(LOCAL, ctx);
  assert.equal(win.FIDS_MEDIA.__localWrapped, true);
  const got = win.FIDS_MEDIA.getAssignedImagesForAirline('AC');
  assert.equal(got.length, 1);
  assert.equal(got[0].item, item, 'the same item, its playback untouched');
  assert.deepEqual(item.playback, { to: ['YQM'] });
});
