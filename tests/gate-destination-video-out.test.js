'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// THE 5-MINUTE DESTINATION VIDEO BREAK IS GONE FROM THE GATE SCREENS (v24241).
//
// startGateAds started a scheduler (startDestinationVideoScheduler): a retry
// every 3 s for the first 30 s, then a check every minute, behind a 5-minute
// cooldown, that picked one of the airline videos or pictures and played it
// over the gate photo (#gatePhotoBg), with its own YouTube player, its own
// <video> and <img>, a frame and a playlist harvester. #gatePhotoBg has not
// been on any gate page since v23168 (15 Aug 2026), so every try stopped at
// "no slot" and nothing played for four months. Since v24225 the gate ad deck
// plays the same airline videos and pictures in turn, with their loop and
// time on screen, playlists included. The break, and everything only it used,
// is taken out.
//
// Pinned here:
//   - none of its names is left in the board code, nor its stored key, nor the
//     element it drew into, nor the stylesheet rules of its frame,
//   - the shipped deck (lifted out of fids-core.js, on a virtual clock, as in
//     gate-boundary-without-deck.test.js) starts and stops without a single
//     interval and never asks for a destination video,
//   - the console no longer hides an overlay on open or resets a cooldown on
//     close,
//   - the deck still plays the airline videos as before (the harness of
//     gate-ad-choices.test.js): an uploaded video and a YouTube video reach the
//     deck from the airline list, the stream still drops them, and the loop and
//     time on screen the break once read are still read by the deck and still
//     set on the settings page and in Middle-Screen Media.
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const FC = path.join(ROOT, 'fids-current');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const CORE = read('fids-current', 'js', 'fids-core.js');
const MENU = read('fids-current', 'js', 'menu.js');
const LOCAL = read('fids-current', 'js', 'local-media.js');
const PAGE = read('settings-site', 'public', 'settings.js');

// every script, page and stylesheet of the boards
function boardFiles(dir = FC, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (!/^(node_modules|logos|textures|fonts|media|img|images)$/.test(e.name)) boardFiles(p, out); continue; }
    if (/\.(js|mjs|html|css)$/.test(e.name)) out.push(p);
  }
  return out;
}

// The end of the block that opens at the first brace after `start`, skipping
// comments and strings (the matcher of gate-boundary-without-deck.test.js).
function braceFrom(src, start, what) {
  assert.ok(start >= 0, what + ' must exist');
  let i = src.indexOf('{', start);
  let depth = 0;
  for (; i < src.length; i++) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') { i = src.indexOf('\n', i); if (i < 0) break; continue; }
    if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i) + 1; continue; }
    if (c === '"' || c === "'" || c === '`') {
      const q = c;
      for (i++; i < src.length; i++) {
        if (src[i] === '\\') { i++; continue; }
        if (src[i] === q) break;
      }
      continue;
    }
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  throw new Error('could not find the end of ' + what);
}
function fnSource(name, src = CORE) {
  const at = src.indexOf('\nfunction ' + name + '(');
  assert.ok(at >= 0, name + ' must be declared at the top level');
  return braceFrom(src, at + 1, name);
}
const line = (re, what) => { const m = re.exec(CORE); assert.ok(m, what); return m[0]; };

// ── NOTHING OF IT IS LEFT ──────────────────────────────────────────────────
const GONE = [
  // the scheduler and its tries
  'startDestinationVideoScheduler', 'stopDestinationVideoScheduler', 'tryPlayDestinationVideo', '_destVideoInterval',
  '_videoPlayTimeoutSafety', '_recentVideoIds', '_lastVideoEndedAt',
  // the overlay over the gate photo
  '_showDestinationVideoOverlay', '_hideDestinationVideoOverlay', 'acVideoLabel', 'hiddenByVideo',
  // its players
  'playDestinationVideo', 'stopDestinationVideo', 'playSavedVideo', 'playYouTubePlaylist', 'playUploadedVideo', 'playLibraryImage',
  '_hideNativeVideo', '_hideLibraryImage', '_nativeVideoEl', '_libImgEl', '_libImgTimeout',
  'fidsNativeVideo', 'fidsLibraryImage', '_ensureMediaFrame', '_positionMediaFrame', '_hideMediaFrame', '_mediaFrameEl', 'fidsMediaFrame',
  '_positionVideoHostOver', '_parkVideoHost', '_videoResizeObserver', '_videoScrollHandler', '_videoCurrentSlotId',
  'acVideoHost', 'acVideoMount', '_expectedVideoId', '_loopVideoId',
  // its YouTube player and the Air Canada playlist harvester
  'loadYouTubeApi', 'ensureVideoPlayer', '_ytPlayer', '_ytApiReady', '_ytApiLoading', 'onYouTubeIframeAPIReady',
  '_harvestPlaylistTitles', '_harvestPlayer', '_harvestStage', 'findVideoForDestination', 'markVideoPlayed',
  '_videoCooldownUntil', '_currentVideoIdx', '_currentVideoLang', '_nextVideoLang', '_ytPlaylistItems', '_ytPlaylistItemsByLang',
  'AC_VIDEO_PLAYLISTS', 'AC_VIDEO_PLAYLIST_ID', 'AC_VIDEO_COOLDOWN_MS', 'AC_VIDEO_DEST_MAP', 'AC_VIDEO_HARDCODED',
  // the one key it kept in the browser
  'fids_last_video_lang'
];

test('the break, its players, its stored key and the rules of its frame are gone from every board file', () => {
  const files = boardFiles();
  assert.ok(files.length > 40, 'the board files are read');
  const left = [];
  for (const f of files) {
    const text = fs.readFileSync(f, 'utf8');
    for (const name of GONE) {
      const re = new RegExp('(^|[^A-Za-z0-9_$])' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![A-Za-z0-9_$])');
      if (re.test(text)) left.push(path.relative(ROOT, f) + ': ' + name);
    }
  }
  assert.deepEqual(left, []);
  // the YouTube script and title lookups it alone made
  for (const f of files) {
    const text = fs.readFileSync(f, 'utf8');
    assert.doesNotMatch(text, /youtube\.com\/iframe_api|youtube\.com\/oembed|youtube-nocookie\.com/, path.relative(ROOT, f));
  }
});

test('the element it played into has not been on a gate page since v23168: why nothing played', () => {
  // No page, script or stylesheet makes it, whatever the way (an id in the
  // page, .id =, setAttribute): the name is in no board file but fids-core.js,
  // and there only in the three lookups of the gate background photo, which
  // fall back to the layers that are on the page (#gateWelcomePhotoBg,
  // #gateBgDiv). A fourth mention is a new way to make it, or a new reader.
  const where = [];
  for (const f of boardFiles()) {
    const n = (fs.readFileSync(f, 'utf8').match(/gatePhotoBg/g) || []).length;
    if (n) where.push(path.relative(FC, f).split(path.sep).join('/') + ' ' + n);
  }
  assert.deepEqual(where, ['js/fids-core.js 3']);
  const lookups = CORE.split('\n').filter((ln) => /gatePhotoBg/.test(ln)).map((ln) => ln.trim());
  assert.deepEqual(lookups, [
    "var ids = ['gatePhotoBg','gateWelcomePhotoBg','gateBgDiv'];",
    "var ids = ['gatePhotoBg','gateWelcomePhotoBg','gateBgDiv'];",
    "var _photoBg = document.getElementById('gatePhotoBg') || document.getElementById('gateBgDiv');"
  ]);
});

// ── NO TIMER OF ITS OWN ON THE GATE SCREEN ─────────────────────────────────
const DECK_VARS = (() => {
  const a = CORE.indexOf('\nvar _gateAdTimer = null;');
  const b = CORE.indexOf('\nvar _gateAdTurnNow = null;', a);
  assert.ok(a > 0 && b > a, 'the state of the deck');
  return CORE.slice(a, b + '\nvar _gateAdTurnNow = null;'.length);
})();
const DECK = (() => {
  const a = CORE.indexOf('\nfunction _restartGateAdsTimer() {');
  const b = CORE.indexOf('\nfunction stopGateAds() {', a);
  assert.ok(a > 0 && b > a, 'the deck, from its timer to stopGateAds');
  return CORE.slice(a, b + 1) + braceFrom(CORE, b + 1, 'stopGateAds');
})();

test('the gate deck starts and stops without an interval, and never asks for a destination video', () => {
  let now = 0, seq = 0;
  const timers = new Map(), intervals = [], asked = [];
  const setT = (fn, ms) => { const id = ++seq; timers.set(id, { id, fn, due: now + Math.max(0, Number(ms) || 0) }); return id; };
  const clearT = (id) => { timers.delete(id); };
  const carousel = { firstChild: null, children: [], style: {}, offsetWidth: 0, querySelector: () => null };
  const win = { addEventListener() {}, parent: null };
  win.self = win; win.top = win;   // a wall display
  const trap = (name) => () => { asked.push(name); };
  const ctx = vm.createContext({
    window: win,
    document: { getElementById: (id) => (id === 'gateAdCarousel' ? carousel : null), querySelector: () => null },
    setTimeout: setT, clearTimeout: clearT, clearInterval: clearT,
    setInterval: (fn, ms) => { intervals.push(ms); return setT(fn, ms); },
    requestAnimationFrame: (fn) => setT(fn, 16),
    getComputedStyle: () => ({ position: 'relative' }),
    screenType: 'gate',
    renderGateAd: () => {},
    _buildGateAdSlideList: () => [{ type: 'ad' }, { type: 'ad' }],
    _getGateAdTotalSlots: () => 2,
    _getGateAdSlideAt: (i) => ({ type: 'ad', i }),
    _getGateAdDwellMs: () => 15000,
    _preloadGateAdMediaForSlide: () => {},
    getGateAds: () => [],
    // what the break was started and stopped by: a call would land here
    startDestinationVideoScheduler: trap('start'),
    stopDestinationVideoScheduler: trap('stop'),
    tryPlayDestinationVideo: trap('try'),
    console
  });
  vm.runInContext(DECK_VARS + '\n' + DECK, ctx, { filename: 'fids-core.js (deck)' });
  ctx.startGateAds();
  // twelve minutes of a gate screen: two and more of the old 5-minute breaks
  const end = 12 * 60000;
  for (;;) {
    let next = null;
    for (const t of timers.values()) if (t.due <= end && (!next || t.due < next.due || (t.due === next.due && t.id < next.id))) next = t;
    if (!next) break;
    timers.delete(next.id);
    now = next.due;
    next.fn();
  }
  ctx.stopGateAds();
  assert.deepEqual(asked, [], 'no destination video asked for, started or stopped');
  assert.deepEqual(intervals, [], 'the deck times each turn on its own; no interval runs beside it');
  // and nowhere else in the board code: no other caller starts one
  assert.doesNotMatch(CORE, /DestinationVideo|60 \* 1000\);\s*\/\/ check every minute; the 5-min cooldown/);
});

test('the console no longer hides a video overlay when it opens, nor resets a video cooldown when it closes', () => {
  const open = fnSource('openOverlayMenu', MENU);
  const close = fnSource('closeOverlayMenu', MENU);
  assert.doesNotMatch(open, /Video|Overlay\(/);
  assert.doesNotMatch(close, /Video|cooldown/i);
  assert.match(open, /document\.body\.classList\.add\('sidebar-open'\);\s*_syncMenu\(\);/, 'it still opens as before');
  assert.match(close, /document\.body\.classList\.remove\('sidebar-open'\);\s*\}$/, 'and closes as before');
});

// ── THE DECK STILL PLAYS THE AIRLINE VIDEOS ────────────────────────────────
// the harness of gate-ad-choices.test.js (v24225): the shipped deck builder,
// fed one airline list from the library
const PURE = [
  line(/\nvar FIDS_AD_SECONDS_MIN = \d+;/, 'the least time on screen'),
  line(/\nvar FIDS_AD_SECONDS_MAX = \d+;/, 'the most time on screen'),
  fnSource('fidsAdSlotPlan'), fnSource('fidsAdSeconds'), fnSource('fidsAdLoops'), fnSource('fidsAdYouTubeSrc'),
  fnSource('fidsAdForFlight'), fnSource('fidsAdFlightCodes')
].join('\n');

function deckFor({ assign, stream = false }) {
  const libItems = [
    { id: 'p1', type: 'image', source: 'upload', url: 'https://x.test/p1.png' },
    { id: 'v1', type: 'video', source: 'upload', url: 'https://x.test/v1.mp4', playback: { loop: false, duration: 30 } },
    { id: 'yt', type: 'video', source: 'youtube', ytType: 'video', ytId: 'abcDEF12345' }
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
  ctx.FIDS_MEDIA = {
    getAssignedVideosForAirline: (c) => ctx.getAssignedVideosForAirline(c),
    getAssignedImagesForAirline: (c) => ctx.getAssignedImagesForAirline(c)
  };
  return Array.from(ctx._buildGateAdSlideList(), (s) => (s.type === 'custom' ? s.item.id : s.type));
}

test('the airline videos still reach the gate deck from the airline list, in turn; the stream still drops them', () => {
  const assign = { videos: { mode: 'rotate', itemIds: ['v1', 'yt'], primaryId: 'v1' }, images: { mode: 'rotate', itemIds: ['p1'] } };
  const deck = deckFor({ assign });
  for (const id of ['v1', 'yt', 'p1']) assert.ok(deck.includes(id), id + ' is in the deck: ' + deck.join(' '));
  assert.ok(deck.indexOf('v1') < deck.indexOf('yt'), 'in list order, from the main ad');
  const streamDeck = deckFor({ assign, stream: true });
  assert.ok(!streamDeck.includes('v1') && !streamDeck.includes('yt') && streamDeck.includes('p1'), 'pictures only on the YouTube streams');
  assert.deepEqual(deckFor({ assign: { videos: { mode: 'single', itemIds: ['v1', 'yt'], primaryId: 'yt' }, images: { mode: 'rotate', itemIds: [] } } }), ['yt'], 'one ad only');
});

test('the deck paints those videos itself and keeps the frame fitter the break shared with it', () => {
  const painter = fnSource('renderGateAd');
  assert.match(painter, /'<video src="' \+ item\.url \+ '"/, 'an uploaded video is a <video> in the deck');
  assert.match(painter, /fidsAdYouTubeSrc\(item, /, 'a YouTube video or playlist is the embed of the deck');
  // the fitter of the tech frame runs for the deck frames (#gateAdCarousel)
  assert.match(CORE, /var frames = document\.querySelectorAll\('\.ad-tech-frame'\);/);
  assert.match(CORE, /_ocEvery\(_tick, 300\);/);
  for (const css of ['gate-display.css', 'display-overrides.css']) {
    const text = read('fids-current', 'css', css);
    assert.match(text, /#gateAdCarousel \.ad-tech-frame \{/, css + ' keeps the deck frame rule');
  }
});

test('loop and time on screen, the settings the break once read, are read by the deck and still set where they were', () => {
  const box = {};
  vm.createContext(box);
  vm.runInContext(PURE, box);
  assert.equal(box.fidsAdLoops({ playback: { loop: false } }), false);
  assert.equal(box.fidsAdLoops({}), true);
  assert.equal(box.fidsAdSeconds({ playback: { duration: '30s' } }), 30);
  // the settings page (the edit window of the old menu moved there, v24260)
  // and Middle-Screen Media
  assert.match(PAGE, /function adLoops\(i\)/);
  assert.match(PAGE, /id: 'item-loop'/);
  assert.match(PAGE, /id: 'item-seconds'/);
  assert.match(LOCAL, /base\.playback = \{ loop: !!rec\.loop \};/);
});
