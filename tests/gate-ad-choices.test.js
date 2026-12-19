'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// THE AIRLINE AD CHOICES WORK ON THE GATE SCREENS (v24225).
//
// Per airline, the ads are two lists (videos, pictures), each with a way of
// playing (mode: rotate = take turns, single = one ad only) and a main ad
// (primaryId, the star); each library item has a time on screen
// (playback.duration) and a loop switch (playback.loop). From 15 Aug 2026
// (v23168) nothing on a gate screen read any of it: the only reader was the
// destination video break, whose element had been removed, and the live ad
// deck played every ad of both lists in list order, 22 s each, looping, and
// took a YouTube playlist id for a video id (a broken frame). The menu said
// "Changes apply to all gate displays within a few minutes"; a gate screen
// read the lists once, when its page opened.
//
// What is pinned here:
//   - which ads the deck plays, in what order (fidsAdSlotPlan): one ad only
//     plays the main ad alone (else the first), take turns plays them all in
//     list order from the main ad; links pasted on one screen keep their turn
//     after the airline list,
//   - how long each stays (fidsAdSeconds, _getGateAdDwellMs, _gateAdOwnMs):
//     its own time on screen, 3 to 600 s, also the "30s" the old menu wrote,
//     and the deck default when it has none,
//   - loop (fidsAdLoops) and the YouTube address for a video or a playlist,
//     looped or played once (fidsAdYouTubeSrc),
//   - the deck itself, built from those lists (_buildGateAdSlideList), the
//     stream still dropping videos,
//   - the lists read again every 5 minutes and taken at the next turn
//     (_fidsMediaPoll, _fidsMediaApplyPending), and the end of a video played
//     once ending its turn (_gateAdEndNow).
// The headless proof of the same on a real gate page is in the pull request.
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const CORE = read('fids-current', 'js', 'fids-core.js');
const MENU = read('fids-current', 'js', 'menu.js');
const LOCAL = read('fids-current', 'js', 'local-media.js');
const PAGE = read('settings-site', 'public', 'settings.js');

function fnSource(name, src = CORE) {
  const at = src.indexOf('function ' + name + '(');
  assert.ok(at >= 0, name + ' must exist');
  let i = src.indexOf('{', at), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) break;
  }
  // an async function keeps its keyword
  const start = src.slice(Math.max(0, at - 6), at) === 'async ' ? at - 6 : at;
  return src.slice(start, i + 1);
}
const line = (re, what) => { const m = re.exec(CORE); assert.ok(m, what); return m[0]; };

const PURE = [
  line(/\nvar FIDS_AD_SECONDS_MIN = \d+;/, 'the least time on screen'),
  line(/\nvar FIDS_AD_SECONDS_MAX = \d+;/, 'the most time on screen'),
  fnSource('fidsAdSlotPlan'), fnSource('fidsAdSeconds'), fnSource('fidsAdLoops'), fnSource('fidsAdYouTubeSrc'),
  fnSource('_gateAdOwnMs')
].join('\n');
const box = {};
vm.createContext(box);
vm.runInContext(PURE, box);
const { fidsAdSlotPlan, fidsAdSeconds, fidsAdLoops, fidsAdYouTubeSrc, _gateAdOwnMs } = box;

const item = (id, extra = {}) => ({ id, type: 'image', source: 'upload', url: 'https://x.test/' + id + '.png', ...extra });
const list = (mode, primaryId, ids) => ids.map((id) => ({ item: item(id), mode, primaryId }));
// arrays made inside the sandbox are copied out, so they compare as plain arrays
const ids = (items) => Array.from(items, (i) => i.id);

// ── WHICH ADS, IN WHAT ORDER ───────────────────────────────────────────────
test('one ad only plays the main ad alone, every pass; with no main ad, or a stale one, the first', () => {
  assert.deepEqual(ids(fidsAdSlotPlan(list('single', 'c', ['a', 'b', 'c']))), ['c']);
  assert.deepEqual(ids(fidsAdSlotPlan(list('single', null, ['a', 'b', 'c']))), ['a']);
  assert.deepEqual(ids(fidsAdSlotPlan(list('single', 'gone', ['a', 'b', 'c']))), ['a']);
  assert.deepEqual(ids(fidsAdSlotPlan(list('single', 'a', ['a']))), ['a']);
});

test('take turns plays every ad in list order, starting from the main ad', () => {
  assert.deepEqual(ids(fidsAdSlotPlan(list('rotate', 'c', ['a', 'b', 'c', 'd']))), ['c', 'd', 'a', 'b']);
  assert.deepEqual(ids(fidsAdSlotPlan(list('rotate', 'a', ['a', 'b', 'c']))), ['a', 'b', 'c']);
  assert.deepEqual(ids(fidsAdSlotPlan(list('rotate', null, ['a', 'b', 'c']))), ['a', 'b', 'c']);
  assert.deepEqual(ids(fidsAdSlotPlan(list('rotate', 'gone', ['a', 'b']))), ['a', 'b']);
  // anything that is not single takes turns (what the server stores it as)
  assert.deepEqual(ids(fidsAdSlotPlan(list('primary', 'b', ['a', 'b']))), ['b', 'a']);
  assert.deepEqual(ids(fidsAdSlotPlan(list(undefined, null, ['a', 'b']))), ['a', 'b']);
});

test('links pasted on one screen are not in the airline list: they keep their turn after it', () => {
  const local = [{ item: item('loc_1'), mode: 'rotate', primaryId: null, local: true }, { item: item('loc_2'), mode: 'rotate', primaryId: null, local: true }];
  assert.deepEqual(ids(fidsAdSlotPlan(list('single', 'b', ['a', 'b']).concat(local))), ['b', 'loc_1', 'loc_2']);
  assert.deepEqual(ids(fidsAdSlotPlan(list('rotate', 'b', ['a', 'b']).concat(local))), ['b', 'a', 'loc_1', 'loc_2']);
  assert.deepEqual(ids(fidsAdSlotPlan(local)), ['loc_1', 'loc_2'], 'no airline list: the pasted links alone');
  assert.match(LOCAL, /out\.push\(\{ item: it, mode: 'rotate', primaryId: null, local: true \}\);/, 'local-media.js marks its entries');
  assert.deepEqual(Array.from(fidsAdSlotPlan([])), []);
  assert.deepEqual(Array.from(fidsAdSlotPlan(null)), []);
  assert.deepEqual(ids(fidsAdSlotPlan([null, { mode: 'single' }].concat(list('single', 'a', ['a'])))), ['a'], 'a broken entry is passed over');
});

// ── HOW LONG ───────────────────────────────────────────────────────────────
test('the time on screen: seconds, 3 to 600, also as the old menu wrote it; 0 when it has none', () => {
  const t = (duration) => fidsAdSeconds({ playback: { duration } });
  assert.equal(t(5), 5); assert.equal(t(8), 8); assert.equal(t(12), 12); assert.equal(t(600), 600);
  assert.equal(t('30s'), 30); assert.equal(t('15s'), 15); assert.equal(t('60s'), 60); assert.equal(t(' 45 '), 45); assert.equal(t('7.6s'), 8);
  assert.equal(t('indefinite'), 0, 'stay until the next flight (old menu, still on a live Air Canada picture): the usual, as before, never 10 minutes');
  assert.equal(t('Indefinite '), 0);
  assert.equal(t(1), 3, 'never a flicker'); assert.equal(t(5000), 600, 'never frozen');
  for (const none of [undefined, null, '', 0, -4, 'abc', true, {}, NaN]) assert.equal(t(none), 0, String(none));
  assert.equal(fidsAdSeconds({}), 0); assert.equal(fidsAdSeconds(null), 0); assert.equal(fidsAdSeconds({ playback: null }), 0);
});

test('an ad with its own time keeps it, shorter or longer than the deck floor; without one, the deck default', () => {
  const slide = (duration) => ({ type: 'custom', item: { id: 'x', type: 'image', playback: duration === undefined ? undefined : { duration } } });
  assert.equal(_gateAdOwnMs(slide(5)), 5000);
  assert.equal(_gateAdOwnMs(slide('30s')), 30000);
  assert.equal(_gateAdOwnMs(slide()), 0);
  assert.equal(_gateAdOwnMs({ type: 'ad', data: {} }), 0, 'every other slide keeps its own dwell');
  assert.equal(_gateAdOwnMs(null), 0);
  // the dwell function reads it first, and keeps the old default without it
  const dwellBox = { fidsAdSeconds, _GATE_CARD_TYPES: [], _GATE_CARD_DWELL_MS: 60000, document: { querySelectorAll: () => [] } };
  vm.createContext(dwellBox);
  vm.runInContext(line(/\nvar FIDS_AD_SECONDS_MIN = \d+;/, 'min') + line(/\nvar FIDS_AD_SECONDS_MAX = \d+;/, 'max') + '\n' + fnSource('_getGateAdDwellMs'), dwellBox);
  assert.equal(dwellBox._getGateAdDwellMs(slide(8)), 8000);
  assert.equal(dwellBox._getGateAdDwellMs(slide()), 12000, 'no time of its own: 12 s, held at the deck floor of 22 s as before');
  assert.equal(dwellBox._getGateAdDwellMs({ type: 'custom', item: { dwellMs: 30000 } }), 30000, 'a pasted link keeps its own dwell');
  // the tick: the 22 s floor first, then the time of its own
  const tick = fnSource('_restartGateAdsTimer');
  assert.match(tick, /dwell = Math\.max\(22000, dwell\);[^\n]*\n\s*\/\/[^\n]*\n\s*try \{ if \(_gateAdOwnMs\(nowSlide\)\) dwell = _gateAdOwnMs\(nowSlide\); \} catch \(e\) \{\}/);
  assert.match(tick, /initDwell = Math\.max\(22000, initDwell\);[^\n]*\n\s*try \{ if \(_gateAdOwnMs\(firstSlide\)\) initDwell = _gateAdOwnMs\(firstSlide\); \} catch \(e\) \{\}/);
});

// ── LOOP, AND THE YOUTUBE ADDRESS ──────────────────────────────────────────
test('a video loops unless loop is set off', () => {
  assert.equal(fidsAdLoops({}), true);
  assert.equal(fidsAdLoops({ playback: {} }), true);
  assert.equal(fidsAdLoops({ playback: { loop: true } }), true);
  assert.equal(fidsAdLoops({ playback: { loop: false } }), false);
  assert.equal(fidsAdLoops(null), true);
});

test('a YouTube video and a YouTube playlist each get an address that plays, looped or once', () => {
  const ORIGIN = 'https://fids.orionconnected.com';
  const q = (src) => Object.fromEntries(new URL(src).searchParams);
  const video = { source: 'youtube', ytType: 'video', ytId: 'abcDEF12345' };
  let src = fidsAdYouTubeSrc(video, ORIGIN);
  assert.equal(new URL(src).pathname, '/embed/abcDEF12345');
  assert.deepEqual(q(src), { autoplay: '1', mute: '1', controls: '0', modestbranding: '1', playsinline: '1', rel: '0', loop: '1', playlist: 'abcDEF12345' });
  src = fidsAdYouTubeSrc({ ...video, playback: { loop: false } }, ORIGIN);
  assert.deepEqual(q(src), { autoplay: '1', mute: '1', controls: '0', modestbranding: '1', playsinline: '1', rel: '0', enablejsapi: '1', origin: ORIGIN }, 'played once: no loop, and its end can be heard');

  const pl = { source: 'youtube', ytType: 'playlist', ytId: 'PL361KjVt-YbJ9rU7cwcvSj-LJ2oRfFZmP' };
  src = fidsAdYouTubeSrc(pl, ORIGIN);
  assert.equal(new URL(src).pathname, '/embed/videoseries', 'a playlist plays as a playlist, never as a video id');
  assert.deepEqual(q(src), { list: pl.ytId, autoplay: '1', mute: '1', controls: '0', modestbranding: '1', playsinline: '1', rel: '0', loop: '1' });
  src = fidsAdYouTubeSrc({ ...pl, playback: { loop: false } }, ORIGIN);
  assert.deepEqual(q(src), { list: pl.ytId, autoplay: '1', mute: '1', controls: '0', modestbranding: '1', playsinline: '1', rel: '0', enablejsapi: '1', origin: ORIGIN });

  assert.equal(fidsAdYouTubeSrc({ ...video, ytId: 'PL361KjVt-YbJ9rU7cwcvSj' }, ORIGIN), '', 'a playlist id saved as a video cannot play: no broken frame');
  assert.equal(fidsAdYouTubeSrc({ ...video, ytId: '"><script>' }, ORIGIN), '', 'nothing but an id gets into the address');
  assert.equal(fidsAdYouTubeSrc({ source: 'upload', url: 'x.mp4' }, ORIGIN), '');
  assert.equal(fidsAdYouTubeSrc(null, ORIGIN), '');
});

// ── THE DECK ITSELF ────────────────────────────────────────────────────────
function deckFor({ assign, stream = false, local = [] }) {
  const libItems = [
    item('p1'), item('p2'), item('p3'),
    { id: 'v1', type: 'video', source: 'upload', url: 'https://x.test/v1.mp4' },
    { id: 'pl', type: 'video', source: 'youtube', ytType: 'playlist', ytId: 'PL361KjVt-YbJ9rU7cwcvSj-LJ2oRfFZmP' },
    { id: 'bad', type: 'video', source: 'youtube', ytType: 'video', ytId: 'PL361KjVt-YbJ9rU7cwcvSj' }
  ];
  const ctx = {
    console, Math, JSON, Date, URLSearchParams, Array, Object, String, Number,
    location: { search: '', origin: 'https://fids.orionconnected.com' },
    document: { documentElement: { classList: { contains: (c) => stream && c === 'fids-stream' } } },
    getGateAds: () => [],
    _welcomeCardData: (code) => ({ welcome: code }),
    _gateCardsDue: () => ({}), _gateCardsLive: () => null
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext([
    PURE,
    'var _mediaAssignCache = null, _mediaLibCache = null;',
    fnSource('_resolveAssignedItems'), fnSource('getAssignedVideosForAirline'), fnSource('getAssignedImagesForAirline'),
    fnSource('_buildGateAdSlideList')
  ].join('\n'), ctx);
  ctx._mediaAssignCache = { airlines: { AC: assign } };
  ctx._mediaLibCache = { items: libItems };
  ctx._gateCurrentAirline = 'AC';
  const localEntries = local.map((id) => ({ item: { id, type: 'image', url: 'https://x.test/' + id + '.png', dwellMs: 12000 }, mode: 'rotate', primaryId: null, local: true }));
  ctx.FIDS_MEDIA = {
    getAssignedVideosForAirline: (c) => ctx.getAssignedVideosForAirline(c),
    getAssignedImagesForAirline: (c) => ctx.getAssignedImagesForAirline(c).concat(localEntries)
  };
  return Array.from(ctx._buildGateAdSlideList(), (s) => (s.type === 'custom' ? s.item.id : s.type));
}

test('the deck plays what the lists say: one ad only, take turns from the main ad, videos then pictures', () => {
  assert.deepEqual(deckFor({ assign: { videos: { mode: 'rotate', itemIds: [], primaryId: null }, images: { mode: 'single', itemIds: ['p1', 'p2', 'p3'], primaryId: 'p2' } } }), ['p2']);
  assert.deepEqual(deckFor({ assign: { videos: { mode: 'rotate', itemIds: [] }, images: { mode: 'rotate', itemIds: ['p1', 'p2', 'p3'], primaryId: 'p2' } } }), ['p2', 'p3', 'p1']);
  assert.deepEqual(deckFor({ assign: { videos: { mode: 'single', itemIds: ['v1', 'pl'], primaryId: 'pl' }, images: { mode: 'rotate', itemIds: ['p1', 'p2'], primaryId: 'p1' } } }), ['pl', 'p1', 'p2']);
  assert.deepEqual(deckFor({ assign: { videos: { mode: 'rotate', itemIds: ['v1', 'pl'], primaryId: 'v1' }, images: { mode: 'single', itemIds: ['p3'], primaryId: null } } }), ['v1', 'pl', 'p3']);
  // before v24225 this airline played all three pictures from the first, whatever was chosen
  assert.notDeepEqual(deckFor({ assign: { images: { mode: 'single', itemIds: ['p1', 'p2', 'p3'], primaryId: 'p3' } } }), ['p1', 'p2', 'p3']);
});

test('the deck: the stream drops videos as before, a playlist saved as a video is left out, pasted links follow', () => {
  const assign = { videos: { mode: 'rotate', itemIds: ['v1', 'pl', 'bad'], primaryId: 'v1' }, images: { mode: 'single', itemIds: ['p1', 'p2'], primaryId: 'p2' } };
  assert.deepEqual(deckFor({ assign }), ['v1', 'pl', 'p2'], 'the broken one never reaches a screen');
  assert.deepEqual(deckFor({ assign, stream: true }), ['p2'], 'pictures only on the YouTube streams');
  assert.deepEqual(deckFor({ assign, local: ['loc_a'] }), ['v1', 'pl', 'p2', 'loc_a']);
  assert.deepEqual(deckFor({ assign: { videos: { mode: 'rotate', itemIds: [] }, images: { mode: 'rotate', itemIds: [] } } }), ['ad'], 'no ads of its own: the Welcome card, as before');
  // one ad only whose main ad cannot play: the first ad that plays, never an empty list
  assert.deepEqual(deckFor({ assign: { videos: { mode: 'single', itemIds: ['bad', 'pl', 'v1'], primaryId: 'bad' }, images: { mode: 'rotate', itemIds: [] } } }), ['pl']);
  assert.deepEqual(deckFor({ assign: { videos: { mode: 'rotate', itemIds: ['v1', 'bad', 'pl'], primaryId: 'bad' }, images: { mode: 'rotate', itemIds: [] } } }), ['v1', 'pl'], 'take turns from a main ad that cannot play: from the first');
});

// ── READ AGAIN EVERY 5 MINUTES, TAKEN AT THE NEXT TURN ─────────────────────
function pollBox({ carousel = true, timer = null, lib, assign }) {
  const fetched = [];
  const ctx = {
    JSON, Promise, Array, console,
    FIDS_API_BASE: 'https://api.test',
    document: { getElementById: (id) => (carousel && id === 'gateAdCarousel' ? {} : null) },
    fetch: async (url) => { fetched.push(url); const body = /library/.test(url) ? lib : assign; return { ok: true, json: async () => JSON.parse(JSON.stringify(body)) }; },
    _gateAdTimer: timer
  };
  vm.createContext(ctx);
  vm.runInContext([
    'var _mediaLibCache = null, _mediaAssignCache = null;',
    line(/\nvar FIDS_MEDIA_POLL_MS = [^;]+;/, 'the poll interval'),
    'var _mediaPending = null;',
    fnSource('_fidsMediaApplyPending'), fnSource('_fidsMediaPoll')
  ].join('\n'), ctx);
  return { ctx, fetched };
}

test('every 5 minutes a gate page reads the ads again; a change waits for the next turn of the deck', async () => {
  assert.equal(vm.runInNewContext(line(/\nvar FIDS_MEDIA_POLL_MS = [^;]+;/, 'poll') + '\nFIDS_MEDIA_POLL_MS;'), 5 * 60000);
  const oldLib = { items: [item('p1')], updatedAt: 1 }, oldAssign = { airlines: { AC: { images: { mode: 'rotate', itemIds: ['p1'] } } }, updatedAt: 1 };
  const newAssign = { airlines: { AC: { images: { mode: 'single', itemIds: ['p1'], primaryId: 'p1' } } }, updatedAt: 2 };

  // the deck is running: held, then taken at its turn
  let { ctx, fetched } = pollBox({ timer: 7, lib: oldLib, assign: newAssign });
  ctx._mediaLibCache = oldLib; ctx._mediaAssignCache = oldAssign;
  assert.equal(await ctx._fidsMediaPoll(), true);
  assert.deepEqual(fetched, ['https://api.test/api/media-library', 'https://api.test/api/media-assignments'], 'two public reads');
  assert.equal(ctx._mediaAssignCache, oldAssign, 'the slide up is not swapped mid-turn');
  assert.equal(ctx._fidsMediaApplyPending(), true);
  assert.equal(ctx._mediaAssignCache.airlines.AC.images.mode, 'single', 'taken at the turn');
  assert.equal(ctx._fidsMediaApplyPending(), false, 'and only once');

  // the same lists, saved again (new stamps): nothing to take
  ({ ctx } = pollBox({ timer: 7, lib: { ...oldLib, updatedAt: 9 }, assign: { ...oldAssign, updatedAt: 9, updatedBy: 'x' } }));
  ctx._mediaLibCache = oldLib; ctx._mediaAssignCache = oldAssign;
  assert.equal(await ctx._fidsMediaPoll(), false);
  assert.equal(ctx._fidsMediaApplyPending(), false);

  // no deck running: taken at once
  ({ ctx } = pollBox({ timer: null, lib: oldLib, assign: newAssign }));
  ctx._mediaLibCache = oldLib; ctx._mediaAssignCache = oldAssign;
  assert.equal(await ctx._fidsMediaPoll(), true);
  assert.equal(ctx._mediaAssignCache.airlines.AC.images.mode, 'single');

  // a page with no ad deck (departures, baggage) reads nothing
  ({ ctx, fetched } = pollBox({ carousel: false, lib: oldLib, assign: newAssign }));
  assert.equal(await ctx._fidsMediaPoll(), false);
  assert.deepEqual(fetched, []);
});

test('the turn takes the held lists first; the poll never repaints the slide up; admin saves drop a stale held copy', () => {
  const tick = fnSource('_restartGateAdsTimer');
  const take = tick.indexOf('_fidsMediaApplyPending()');
  assert.ok(take > 0 && take < tick.indexOf('totalSlots = _getGateAdTotalSlots()'), 'taken before the deck is counted for the turn');
  assert.ok(take < tick.indexOf('renderGateAd(_gateAdIndex)'), 'and before the next slide is drawn');
  const poll = fnSource('_fidsMediaPoll');
  assert.doesNotMatch(poll, /dispatchEvent|renderGateAd/, 'the ready events repaint the slide up: the poll sends none');
  assert.match(CORE, /setInterval\(function \(\) \{ try \{ _fidsMediaPoll\(\); \} catch \(e\) \{\} \}, FIDS_MEDIA_POLL_MS\);/);
  for (const fn of ['addYouTubeLibraryItem', 'uploadLibraryFile', 'vecteezyImportLibraryItem', 'updateLibraryItem', 'deleteLibraryItem', 'saveMediaAssignments']) {
    assert.match(fnSource(fn), /_media(Lib|Assign)Cache = json\.(library|config);\n\s*_mediaPending = null;/, fn);
  }
  // a fresh read (the menu reloads the lists) drops the held copy of the same list only
  assert.match(fnSource('loadMediaLibrary'), /_mediaLibCache = await res\.json\(\);\n.*\n\s*try \{ if \(_mediaPending\) _mediaPending\.lib = null; \} catch/);
  assert.match(fnSource('loadMediaAssignments'), /_mediaAssignCache = await res\.json\(\);\n.*\n\s*try \{ if \(_mediaPending\) _mediaPending\.assign = null; \} catch/);
});

test('a fresh read of one list wins over the held copy of it; the other held list still comes at the turn', async () => {
  const oldLib = { items: [item('p1')] }, oldAssign = { airlines: { AC: { images: { mode: 'rotate', itemIds: ['p1'] } } } };
  const polledLib = { items: [item('p1'), item('p2')] }, polledAssign = { airlines: { AC: { images: { mode: 'single', itemIds: ['p1'], primaryId: 'p1' } } } };
  const freshLib = { items: [item('p1'), item('p2'), item('p3')] };
  const { ctx } = pollBox({ timer: 7, lib: polledLib, assign: polledAssign });
  ctx._mediaLibCache = oldLib; ctx._mediaAssignCache = oldAssign;
  assert.equal(await ctx._fidsMediaPoll(), true);
  // the menu reloads the library (loadMediaLibrary(true)): fresher than the held one
  ctx.fetch = async () => ({ ok: true, json: async () => JSON.parse(JSON.stringify(freshLib)) });
  ctx.window = { dispatchEvent() {} }; ctx.CustomEvent = function () {};
  vm.runInContext('var _mediaLibInflight = null;\n' + fnSource('loadMediaLibrary'), ctx);
  await ctx.loadMediaLibrary(true);
  assert.equal(ctx._fidsMediaApplyPending(), true);
  assert.equal(ctx._mediaLibCache.items.length, 3, 'the fresh library stays, never the older held one');
  assert.equal(ctx._mediaAssignCache.airlines.AC.images.mode, 'single', 'the held lists still come');
});

// ── A VIDEO PLAYED ONCE ENDS ITS TURN ──────────────────────────────────────
test('a video played once ends its turn at its end, from the slide that is up only, once', () => {
  const tick = fnSource('_restartGateAdsTimer');
  assert.match(tick, /_gateAdEndNow = function \(\) \{\s*if \(gen !== _gateAdGen\) return false;\s*try \{ clearTimeout\(_gateAdTimer\); \} catch \(e\) \{\}\s*try \{ clearTimeout\(_gateAdFadeTimer\); \} catch \(e\) \{\}\s*_tick\(\);\s*return true;\s*\};/,
    'the turn is taken as a timed one, boundary and all, on this chain only');
  let ended = 0;
  const carousel = { contains: (n) => n.inDeck };
  const ctx = { document: { getElementById: (id) => (id === 'gateAdCarousel' ? carousel : null) }, _gateAdEndNow: () => { ended++; return true; } };
  vm.createContext(ctx);
  vm.runInContext(fnSource('_gateAdEnded'), ctx);
  const node = (o) => ({ isConnected: true, inDeck: true, closest: (sel) => (o.fading && sel === '[data-ad-fading]' ? {} : null), ...o });
  assert.equal(ctx._gateAdEnded(node({})), true);
  assert.equal(ended, 1);
  const n = node({}); ctx._gateAdEnded(n); ctx._gateAdEnded(n);
  assert.equal(ended, 2, 'once for one paint');
  assert.equal(ctx._gateAdEnded(node({ fading: true })), false, 'never from the copy dissolving away');
  assert.equal(ctx._gateAdEnded(node({ inDeck: false })), false, 'never from anything outside the deck');
  assert.equal(ctx._gateAdEnded(node({ isConnected: false })), false);
  assert.equal(ended, 2);
  // the painter: loop off means no loop attribute and an end to listen for
  const painter = fnSource('renderGateAd');
  assert.match(painter, /'<video src="' \+ item\.url \+ '" autoplay muted' \+ \(_loops \? ' loop' : ''\) \+ ' playsinline' \+ _endAttr/);
  assert.match(painter, /_ytSrc = fidsAdYouTubeSrc\(item, location\.origin\)/);
  assert.match(painter, /if \(!_loops && item\.type === 'video'\) customKey \+= '\|t' \+ \(window\._gateAdTurnSeq \|\| 0\);/, 'played again from the start on its next turn');
});

test('a YouTube frame played once is heard at its end; a playlist only at its last video', () => {
  let ended = [];
  const frame = (end) => ({ contentWindow: { id: end }, getAttribute: (a) => (a === 'data-gad-end' ? end : null) });
  const one = frame('1'), list = frame('list');
  const ctx = { JSON, document: { querySelectorAll: () => [one, list] }, _gateAdEnded: (f) => { ended.push(f.getAttribute('data-gad-end')); return true; } };
  vm.createContext(ctx);
  vm.runInContext(fnSource('_gateAdYouTubeMessage'), ctx);
  const say = (from, data, origin = 'https://www.youtube.com') => ctx._gateAdYouTubeMessage({ origin, source: from.contentWindow, data: JSON.stringify(data) });
  say(one, { event: 'onStateChange', info: 1 });
  say(one, { event: 'onStateChange', info: 0 }, 'https://evil.test');
  assert.deepEqual(ended, [], 'playing, or a message from elsewhere: nothing');
  say(one, { event: 'onStateChange', info: 0 });
  assert.deepEqual(ended, ['1']);
  say(list, { event: 'infoDelivery', info: { playlist: ['a', 'b', 'c'], playlistIndex: 0, playerState: 0 } });
  assert.deepEqual(ended, ['1'], 'the first video of three ended: the playlist goes on');
  say(list, { event: 'infoDelivery', info: { playlistIndex: 2 } });
  say(list, { event: 'onStateChange', info: 0 });
  assert.deepEqual(ended, ['1', 'list'], 'its last video ended: the turn ends');
  assert.match(CORE, /window\.addEventListener\('message', _gateAdYouTubeMessage\)/);
});

test('an ad that a skip brings up in the middle of a turn keeps its own time, once, and never during a turn', () => {
  // seen in the headless proof: the big map gave way 8 s into its 45 s turn
  // (no map tiles) and a picture of 12 s stood the 37 s that were left
  const tick = fnSource('_restartGateAdsTimer');
  const m = /_gateAdRetimeNow = function \(slot, ms\) \{[\s\S]*?\n  \};/.exec(tick);
  assert.ok(m, 'the retime call is made on the chain');
  const timers = [];
  const ctx = {
    gen: 5, _gateAdGen: 5, _gateAdDueSlot: 1, _gateAdTimer: 'old', _tick: 'tick',
    clearTimeout: (t) => timers.push('clear ' + t), setTimeout: (f, ms) => { timers.push('set ' + ms); return 'new' + ms; }
  };
  vm.createContext(ctx);
  vm.runInContext('var _gateAdRetimeNow;\n' + m[0], ctx);
  assert.equal(ctx._gateAdRetimeNow(1, 12000), false, 'the slot the turn was timed for: nothing to do');
  assert.equal(ctx._gateAdRetimeNow(3, 12000), true, 'a skip onto slot 3: its own 12 s from now');
  assert.deepEqual(timers, ['clear old', 'set 12000']);
  assert.equal(ctx._gateAdDueSlot, 3);
  assert.equal(ctx._gateAdRetimeNow(3, 12000), false, 'a repaint of the same slide never stretches it');
  ctx._gateAdDueSlot = null;
  assert.equal(ctx._gateAdRetimeNow(4, 5000), false, 'never while a turn is being taken');
  ctx._gateAdDueSlot = 3; ctx._gateAdGen = 6;
  assert.equal(ctx._gateAdRetimeNow(4, 5000), false, 'never on a chain that was stopped or replaced');
  ctx._gateAdGen = 5;
  assert.equal(ctx._gateAdRetimeNow(4, 0), false, 'only for an ad of its own time');
  assert.equal(timers.length, 2);
  // where the slot is recorded and cleared
  assert.match(tick, /_gateAdDueSlot = null;\s*_gateAdFadeTimer = setTimeout\(function\(\) \{/);
  assert.match(tick, /_gateAdDueSlot = _gateAdIndex;\s*_gateAdTimer = setTimeout\(_tick, dwell\);/);
  assert.match(tick, /_gateAdDueSlot = _gateAdIndex;\s*_gateAdTimer = setTimeout\(_tick, initDwell\);/);
  // the painter asks only for an ad; inside a turn the call above refuses (no slot is due)
  assert.match(fnSource('renderGateAd'), /if \(slide && slide\.type === 'custom'\) \{\s*try \{ _gateAdRetime\(slot, slide\); \} catch \(eRt\) \{\}\s*\}/);
  // the big map giving way when its tiles do not come is one of those moves
  assert.match(fnSource('_renderBigCraft'), /_bigCraftTeardown\(\);\s*if \(typeof _gateAdIndex === 'number'\) _gateAdIndex = _gateAdIndex \+ 1;\s*window\._gateAdAuthChange = true;\s*try \{ renderGateAd\(_gateAdIndex\); \}/);
  const rt = { _gateAdOwnMs, _gateAdRetimeNow: (slot, ms) => [slot, ms] };
  vm.createContext(rt);
  vm.runInContext(fnSource('_gateAdRetime'), rt);
  assert.deepEqual(Array.from(rt._gateAdRetime(2, { type: 'custom', item: { playback: { duration: 12 } } })), [2, 12000]);
  assert.equal(rt._gateAdRetime(2, { type: 'custom', item: {} }), false, 'no time of its own: as before');
});

// ── THE WORDS THAT PROMISED IT ─────────────────────────────────────────────
test('the save messages say what now happens: within about 5 minutes', () => {
  assert.doesNotMatch(MENU, /within a few minutes/);
  assert.match(MENU, /_assignFlash\('Saved\. The gate screens take the change within about 5 minutes\.', 'success'\);/);
  assert.doesNotMatch(MENU, /always plays the first item|Loop is not applicable|Stay until next flight/);
  assert.match(MENU, /'<input id="mlEditLoop" type="checkbox"' \+ \(pb\.loop !== false \? ' checked' : ''\)/, 'the menu shows a video looping, as it plays, when loop was never set');
  assert.match(MENU, /'<option value=""' \+ \(!dur \? ' selected' : ''\) \+ '>Usual \(22 seconds\)<\/option>'/, 'and a picture with no time of its own at the usual 22 s');
  // indefinite (still on a live Air Canada picture) is the usual: the menu shows and keeps it so
  assert.match(MENU, /if \(dur === 'indefinite'\) dur = '';/, 'the edit dialog opens it on Usual');
  assert.match(MENU, /\(!dur \|\| dur === 'indefinite'\) \? 'Usual \(22s\)'/, 'the list says Usual');
  assert.doesNotMatch(MENU, /<option value="indefinite"/, 'the menu no longer writes indefinite');
  assert.match(MENU, /'<option value="600s"' \+ \(dur === '600s' \? ' selected' : ''\) \+ '>10 minutes \(the longest\)<\/option>'/);
  assert.match(MENU, /\+ durOther\n\s*\+ '<\/select>'/, 'a time set on the settings page is kept by a save here');
  assert.match(PAGE, /var GATE_LATER = 'The gate screens take the change within about 5 minutes\.';/);
  assert.doesNotMatch(PAGE, /next time its page opens|cannot play a whole playlist/);
});
