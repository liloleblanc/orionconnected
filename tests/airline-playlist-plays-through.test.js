'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// AN AIRLINE PLAYLIST GOES ON FROM TURN TO TURN, AND NO VIDEO IS CUT (v24240).
//
// Reported on 18 Dec 2026 from the Air Canada gates at Moncton, after v24225
// made the airline ads play: the Air Canada playlists (two YouTube playlists,
// English and French, loop not set, no time on screen) showed the same video
// on every turn, and cut it part way. Three causes, all in fids-core.js:
//   - each turn painted a new frame of the playlist, which starts at its first
//     video: nothing kept the place in the list;
//   - a video turn was the 22 s of any slide, and the deck cut what was
//     playing at 22 s (a 16 s clip was followed by 6 s of the next);
//   - a board rebuild takes the ad panel out of the page and puts it back,
//     and a frame taken out of the page loads again, from its start.
//
// What is proven here, on the real deck code (the rotation timer, the painter
// of a library ad and the listener of the YouTube player messages, run on a
// fake clock with a fake player that speaks the iframe API messages):
//   - a playlist plays its videos 1, 2, 3 and back to 1, one turn after the
//     other, in the order of the list,
//   - the place is kept per screen (airport and gate) in the browser, so a
//     reload goes on from it and two gates in one browser keep their own,
//   - a video is never cut by the deck: when the time is up the play under
//     way plays to its end; a lost end is waited for (with a grace) and a
//     film is held 10 minutes at most (a live stream, with no end, is timed
//     as before),
//   - pictures keep their time on screen (22 s when none is set),
//   - loop off and one ad only keep what v24225 made them mean,
//   - a board rebuild never sends the playlist back to its first video,
//   - a player that never speaks is timed as before; one that fails ends
//     its turn at once; one that does not move to the video of the turn is
//     asked again, then shown where it is.
// The headless proof on a real gate page is in the pull request.
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const CORE = fs.readFileSync(path.join(ROOT, 'fids-current', 'js', 'fids-core.js'), 'utf8');

// A top-level function of fids-core.js, to the closing brace at the start of a line.
function topFn(name) {
  const at = CORE.indexOf('\nfunction ' + name + '(');
  assert.ok(at >= 0, name + ' must exist');
  const end = CORE.indexOf('\n}\n', at + 1);
  assert.ok(end > at, name + ' must end');
  return CORE.slice(at + 1, end + 2);
}
function topVar(name) {
  const m = new RegExp('\\nvar ' + name + ' = [^;]+;').exec(CORE);
  assert.ok(m, 'var ' + name);
  return m[0].trim();
}
const DECK_VARS = (() => {
  const a = CORE.indexOf('\nvar _gateAdTimer = null;');
  const b = CORE.indexOf('\nvar _gateAdRetimeNow = null;', a);
  assert.ok(a > 0 && b > a, 'the state of the deck');
  return CORE.slice(a, b + '\nvar _gateAdRetimeNow = null;'.length);
})();
// v24277 — a frame comes in sight once its video has played for a moment
// (_gateAdClean, gate-video-clean-picture.test.js). That moment is none here, so
// what this file says of the order, the place, the holds and the ends is read
// as it was; and its playlist has no videos of 11 letters, so it plays as a list.
const CLEAN = [...['FIDS_AD_WAKE_MS', 'FIDS_AD_SETTLE_RATE', 'FIDS_AD_SETTLE_MOST_MS', 'FIDS_AD_IDS_STORE', 'FIDS_AD_IDS_MS', '_gadIdsBook', '_gadOnePick'].map(topVar), 'var FIDS_AD_SETTLE_MS = 0;',
  ...['_gateAdTell', '_gateAdCaptionsOff', '_gateAdInSight', '_gateAdHideFrame', '_gateAdClean', '_gateAdUnderHtml', '_gateAdUnderGone'].map(topFn)].join('\n');
const CODE = [
  DECK_VARS,
  ['FIDS_AD_SECONDS_MIN', 'FIDS_AD_SECONDS_MAX', 'FIDS_AD_VIDEO_CAP_MS', 'FIDS_AD_END_GRACE_MS', 'FIDS_AD_STALL_MS',
    'FIDS_AD_REVEAL_MS', 'FIDS_AD_LIST_STORE', '_gadListBook', '_gadListMemOnly', '_GATE_CARD_TYPES', '_GATE_CARD_DWELL_MS', 'GATE_ADS'].map(topVar).join('\n'),
  ...['fidsAdSlotPlan', 'fidsAdSeconds', 'fidsAdLoops', 'fidsAdYouTubeSrc', '_gateAdEnded', '_gateAdWatchEnd', '_gateAdYouTubeMessage',
    '_gateAdRetime', '_gateAdOwnMs', '_gateAdListId', '_gateAdListBookNow', '_gateAdListKey', 'fidsAdListPlace', 'fidsAdListSeen',
    '_gateAdListKeep', '_gateAdListTurnAt', '_gateAdListenSrc', '_gateAdWakeFrame', '_gateAdMuteFrame', '_gateAdVideoUp', '_gateAdVideoHoldMs', '_gateAdKeepVideo',
    '_gateAdPutVideoBack', '_getGateAdDwellMs', 'renderGateAd', '_restartGateAdsTimer'].map(topFn),
  CLEAN
].join('\n');

const S = 1000;
const LIST = 'PL361KjVt-YbLqNnKC78j1NsK4JZtIMsCw';   // the English Air Canada playlist, as saved live
const playlist = (extra = {}) => ({ id: 'ac-en', type: 'video', category: 'ads', source: 'youtube', ytType: 'playlist', ytId: LIST, label: 'Air Canada Destinations English', ...extra });
const picture = (id, extra = {}) => ({ id, type: 'image', source: 'upload', url: 'https://x.test/' + id + '.png', ...extra });

// ── A FAKE PAGE: the carousel, a few DOM calls, a clock ─────────────────────
function parseStyle(s) {
  const o = {};
  String(s || '').split(';').forEach((p) => { const i = p.indexOf(':'); if (i > 0) o[p.slice(0, i).trim()] = p.slice(i + 1).trim(); });
  return o;
}
function page(opts = {}) {
  const o = { gate: '4', airport: 'YQM', store: new Map(), moveBefore: false, ...opts };
  let now = 0, seq = 0;
  const timers = new Map();
  const setT = (fn, ms) => { const id = ++seq; timers.set(id, { id, fn, due: now + Math.max(0, Number(ms) || 0) }); return id; };
  const clearT = (id) => { timers.delete(id); };
  const log = [];          // what the screen showed: paints, video starts and ends
  const sent = [];         // commands sent to a player
  const frames = [];       // every frame painted, in order
  const onFrame = [];      // test hooks: a frame was painted

  function node(tag, attrs, parent) {
    const L = {};
    const n = {
      tagName: tag.toUpperCase(), attrs, isConnected: true, parentNode: parent || null, kids: [],
      style: parseStyle(attrs.style),
      getAttribute: (k) => (Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null),
      setAttribute: (k, v) => { attrs[k] = String(v); },
      hasAttribute: (k) => Object.prototype.hasOwnProperty.call(attrs, k),
      closest: () => null,
      classList: { add() {}, remove() {}, contains: () => false },
      addEventListener: (ev, fn) => { (L[ev] = L[ev] || []).push(fn); },
      fire: (ev) => (L[ev] || []).slice().forEach((fn) => fn({ type: ev })),
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 840, height: 620 }),
      remove() { if (n.parentNode) { n.parentNode.kids = n.parentNode.kids.filter((k) => k !== n); n.parentNode = null; } n.isConnected = false; },
      get firstChild() { return n.kids[0] || null; },
      appendChild(c) { c.parentNode = n; c.isConnected = n.isConnected; n.kids.push(c); return c; },
      removeChild(c) { n.kids = n.kids.filter((k) => k !== c); c.parentNode = null; c.isConnected = false; return c; },
      insertBefore(c, ref) { const i = n.kids.indexOf(ref); c.parentNode = n; c.isConnected = n.isConnected; n.kids.splice(i < 0 ? n.kids.length : i, 0, c); return c; }
    };
    if (tag === 'iframe') {
      n.src = attrs.src;
      // delivered a moment later, as a real postMessage is
      n.contentWindow = { postMessage: (msg, to) => { const m = JSON.parse(msg); sent.push({ t: now, frame: n, m, to }); setT(() => { if (n.player) n.player.hear(m); }, 0); } };
    }
    if (tag === 'video') { n.loop = Object.prototype.hasOwnProperty.call(attrs, 'loop'); n.paused = false; n.ended = false; n.currentTime = 0; n.duration = NaN; }
    if (o.moveBefore) {
      // an atomic move: the node never leaves the page, a frame never loads again
      n.moveBefore = (c, ref) => {
        if (c.parentNode) c.parentNode.kids = c.parentNode.kids.filter((k) => k !== c);
        const i = ref ? n.kids.indexOf(ref) : -1;
        c.parentNode = n; n.kids.splice(i < 0 ? n.kids.length : i, 0, c);
      };
    }
    return n;
  }
  function parse(html, parent) {
    const out = [];
    const re = /<(\w+)((?:\s+[\w-]+(?:="[^"]*")?)*)\s*\/?>/g;
    let m;
    while ((m = re.exec(html))) {
      const attrs = {};
      m[2].replace(/([\w-]+)(?:="([^"]*)")?/g, (_, k, v) => { attrs[k] = v === undefined ? '' : v; return ''; });
      out.push(node(m[1].toLowerCase(), attrs, parent));
    }
    return out;
  }
  const carousel = node('div', { id: 'gateAdCarousel' });
  carousel.parentNode = null;   // the turn paints over the slide up (the crossfade cover is not modelled)
  carousel.children = [];
  carousel.offsetWidth = 0;
  Object.defineProperty(carousel, 'innerHTML', {
    set(h) {
      carousel.kids.forEach((k) => { k.isConnected = false; k.parentNode = null; });
      carousel.kids = parse(h, carousel);
      const f = carousel.kids.find((k) => k.tagName === 'IFRAME' || k.tagName === 'VIDEO');
      const img = carousel.kids.find((k) => k.tagName === 'IMG');
      log.push({ t: now, paint: f ? f.tagName.toLowerCase() : img ? img.getAttribute('src').replace(/^.*\//, '') : 'other', at: f ? f.getAttribute('data-gad-at') : null, node: f || img || null });
      if (f) { f._paintOpacity = f.style.opacity || ''; frames.push(f); onFrame.forEach((fn) => fn(f)); }
    }
  });
  const find = (sel) => {
    const one = (s) => {
      const m = /^(\w+)?\[([\w-]+)\]$/.exec(s.trim());
      if (!m) return null;
      return carousel.kids.find((k) => (!m[1] || k.tagName === m[1].toUpperCase()) && k.hasAttribute(m[2])) || null;
    };
    for (const s of sel.split(',')) { const r = one(s); if (r) return r; }
    return null;
  };
  carousel.querySelector = find;
  carousel.contains = (n) => carousel.kids.includes(n);
  const body = node('body', {});
  // storageOff: a browser that keeps nothing (private mode, or a TV with storage turned off)
  const storage = o.storageOff
    ? { getItem: () => { throw new Error('storage off'); }, setItem: () => { throw new Error('storage off'); } }
    : { getItem: (k) => (o.store.has(k) ? o.store.get(k) : null), setItem: (k, v) => { o.store.set(k, String(v)); } };
  const ctx = {
    console, JSON, Math, Array, Object, String, Number, parseInt, isFinite, encodeURIComponent, URL, URLSearchParams,
    Date: { now: () => now },
    setTimeout: setT, clearTimeout: clearT, clearInterval: clearT,
    requestAnimationFrame: (fn) => setT(fn, 16),
    getComputedStyle: () => ({ position: 'relative' }),
    localStorage: storage,
    location: { search: '', origin: 'https://fids.orionconnected.com' },
    document: {
      body,
      getElementById: (id) => (id === 'gateAdCarousel' ? carousel : id === 'gadPark' ? body.kids.find((k) => k.attrs.id === 'gadPark') || null : null),
      querySelector: () => null,
      querySelectorAll: (sel) => (/iframe/.test(sel) ? carousel.kids.filter((k) => k.tagName === 'IFRAME' && (k.hasAttribute('data-gad-video') || k.hasAttribute('data-gad-end'))) : []),
      createElement: (tag) => { const n = node(tag, {}); n.isConnected = false; Object.defineProperty(n, 'id', { set(v) { n.attrs.id = v; }, get() { return n.attrs.id; } }); return n; }
    },
    getGateAds: () => [],
    _setGateStaticAdArt: () => {}, _bigCraftTeardown: () => {},
    _adVisibleRect: () => null, _adBackdropHtml: () => '', _adTechFrameHtml: () => '', _adGlobeBackdrop: () => '',
    _preloadGateAdMediaForSlide: () => {}, _fidsMediaApplyPending: () => false,
    subScreenVal: o.gate
  };
  ctx.window = ctx; ctx.self = ctx; ctx.top = ctx;
  ctx._gateIata = o.airport;
  vm.createContext(ctx);
  vm.runInContext(CODE, ctx, { filename: 'fids-core.js (the ad deck)' });
  // the deck: the slides of this airline, as _buildGateAdSlideList hands them over
  let deck = [];
  ctx._buildGateAdSlideList = () => deck;
  ctx._getGateAdTotalSlots = () => Math.max(1, deck.length);
  ctx._getGateAdSlideAt = (i) => deck[((i % deck.length) + deck.length) % deck.length] || null;

  const P = {
    ctx, log, sent, frames, carousel, body, store: o.store,
    get now() { return now; },
    deck(slides) { deck = slides.map((item) => ({ type: 'custom', item, fit: 'cover' })); return P; },
    start() {
      ctx._gateAdAuthChange = true;
      ctx.renderGateAd(0);
      ctx._gateAdAuthChange = false;
      ctx._restartGateAdsTimer();
      return P;
    },
    at(ms, fn) { setT(fn, ms - now); return P; },
    runTo(T) {
      for (;;) {
        let next = null;
        for (const t of timers.values()) {
          if (t.due <= T && (!next || t.due < next.due || (t.due === next.due && t.id < next.id))) next = t;
        }
        if (!next) break;
        timers.delete(next.id);
        now = next.due;
        next.fn();
      }
      now = T;
      return P;
    },
    onFrame(fn) { onFrame.push(fn); return P; },
    // what the panel shows now: iframe, video, or the name of the picture
    up() { const paints = log.filter((x) => x.paint); return paints.length ? paints[paints.length - 1].paint : null; },
    // what the panel showed, one line a paint: picture, or the playlist video that played in it
    turns() {
      const paints = log.filter((x) => x.paint);
      return paints.map((x, i) => {
        const end = i + 1 < paints.length ? paints[i + 1].t : null;
        const plays = log.filter((y) => y.play && y.seen && y.node === x.node);
        return { what: x.paint, from: x.t, to: end, at: x.at, plays: plays.map((y) => y.video), ends: log.filter((y) => y.ended && y.node === x.node).map((y) => y.t) };
      });
    },
    setT, sleep: (ms) => P.runTo(now + ms)
  };
  return P;
}

// ── A FAKE YOUTUBE PLAYER: the iframe API messages a real one sends ─────────
// It loads LOAD_MS after its frame is painted: it starts the first video of
// the address (autoplay), then the frame fires its load event. Once the deck
// sends the listening message it answers with its state, then sends its
// second every second, the end of a video (state 0) and, GAP later, the next
// video of the playlist (looping when the address says loop=1, else it stops
// after the last). It obeys playVideoAt and seekTo. Its messages arrive a
// moment after they are sent, as real ones do. A play is counted as seen
// once it has played a second in sight. Painting the frame again (a reload)
// starts a new player in it; the old one goes quiet.
// As YouTube does, a single video says it is at no place in a list
// (playlist null, playlistIndex -1), and a single looping video (loop=1 with
// playlist=its id) is a list of one. The order of its messages can be set to
// the other orders a real player may use:
//   indexFirst: at the end of a video, the index of the next one is told
//     first (the last state told is still 1), then state 0;
//   noEndState: no state 0 at the end of a video of the list, only the next
//     video, its index and its state 1 in one message;
//   stateFirst: a video that begins tells its state 1 first, then its index
//     with no state, and no state again until its end (a player tells only
//     what changed).
const LOAD_MS = 600;
const GAP = 300;
function player(P, frame, lengths, opts = {}) {
  const o = { silent: false, quietAfterEnd: false, failAt: null, deaf: [], indexFirst: false, noEndState: false, stateFirst: false, ...opts };
  const gen = (frame._pgen = (frame._pgen || 0) + 1);
  const alive = () => frame._pgen === gen && frame.isConnected;
  const q = new URL(frame.src).searchParams;
  const isList = !!q.get('list');
  const loop = q.get('loop') === '1';
  const loopOne = !isList && loop && !!q.get('playlist');
  const ids = isList ? lengths.map((_, i) => 'vid' + i) : (loopOne ? ['one'] : null);
  const idxOf = (i) => (isList ? i : (loopOne ? 0 : -1));
  let k = 0, t = 0, state = -1, listening = false, events = false, ticking = null, quiet = false, cur = null;
  const say = (m) => {
    if (!listening || o.silent || quiet || !alive()) return;
    const data = JSON.stringify({ ...m, id: 'gad', channel: 'widget' });
    P.setT(() => { if (alive()) P.ctx._gateAdYouTubeMessage({ origin: 'https://www.youtube.com', source: frame.contentWindow, data }); }, 0);
  };
  const info = (extra) => say({ event: 'infoDelivery', info: extra });
  const stopTick = () => { if (ticking) P.ctx.clearTimeout(ticking); ticking = null; };
  const play = (i, from = 0, told = false) => {
    if (!alive()) return;
    stopTick();
    k = i; t = from;
    if (o.failAt === k) {
      state = -1;
      info({ playlistIndex: idxOf(k) });
      if (events) say({ event: 'onError', info: 150 });
      return;
    }
    cur = { t: P.now, play: true, node: frame, video: k + 1, seen: false };
    P.log.push(cur);
    state = 1;
    if (told) {
      // its index was told already (indexFirst)
      info({ currentTime: t, playerState: 1 });
      if (events) say({ event: 'onStateChange', info: 1 });
    } else if (o.stateFirst) {
      if (events) say({ event: 'onStateChange', info: 1 });
      info({ playlistIndex: idxOf(k), duration: lengths[k], currentTime: t });
    } else {
      info({ playlistIndex: idxOf(k), duration: lengths[k], currentTime: t, playerState: 1 });
      if (events) say({ event: 'onStateChange', info: 1 });
    }
    const step = () => {
      ticking = null;
      if (!alive()) return;
      t += 1;
      if (frame.style.opacity !== '0' && cur) cur.seen = true;
      if (t < lengths[k]) { info({ currentTime: t }); ticking = P.setT(step, S); return; }
      P.log.push({ t: P.now, ended: true, node: frame, video: k + 1 });
      if (o.quietAfterEnd) { state = 0; quiet = true; return; }
      const next = isList ? (k < lengths.length - 1 ? k + 1 : (loop ? 0 : -1)) : (loop ? 0 : -1);
      if (isList && next >= 0 && next !== k && o.indexFirst) {
        info({ playlistIndex: next, duration: lengths[next], currentTime: 0 });
        P.setT(() => { if (!alive()) return; state = 0; info({ playerState: 0 }); if (events) say({ event: 'onStateChange', info: 0 }); }, 50);
        P.setT(() => play(next, 0, true), GAP);
        return;
      }
      if (isList && next >= 0 && next !== k && o.noEndState) {
        P.setT(() => play(next), GAP);
        return;
      }
      state = 0;
      info({ playerState: 0 });
      if (events) say({ event: 'onStateChange', info: 0 });
      if (next >= 0) P.setT(() => play(next), GAP);
    };
    ticking = P.setT(step, S);
  };
  frame.player = {
    hear(m) {
      if (!alive()) return;
      if (m.event === 'listening' && !listening) {
        listening = true;
        say({ event: 'initialDelivery', info: { playlist: ids, playlistIndex: idxOf(k), playerState: state, duration: lengths[k], currentTime: t } });
        say({ event: 'onReady' });
      }
      if (m.event === 'command' && m.func === 'addEventListener' && m.args[0] === 'onStateChange') events = true;
      if (m.event === 'command' && o.deaf.includes(m.func)) return;
      if (m.event === 'command' && m.func === 'playVideoAt') play(m.args[0]);
      if (m.event === 'command' && m.func === 'loadPlaylist' && m.args[0].list === q.get('list')) play(m.args[0].index);
      if (m.event === 'command' && m.func === 'seekTo') t = m.args[0];
    }
  };
  P.setT(() => { if (!alive()) return; play(0); frame.fire('load'); }, LOAD_MS);
  return frame.player;
}

const near = (a, b, tol = 1200) => Math.abs(a - b) <= tol;

// ── A FAKE YOUTUBE LIVE STREAM ─────────────────────────────────────────────
// The iframe API gives a live stream a length that is the time since it
// began, growing as it runs, with the second close behind it; it never ends.
// grows: false keeps the length still, so only videoData.isLive tells it.
function livePlayer(P, frame, opts = {}) {
  const o = { isLive: false, grows: true, base: 3600, ...opts };
  const alive = () => frame.isConnected;
  let listening = false, t0 = null;
  const say = (m) => {
    if (!listening || !alive()) return;
    const data = JSON.stringify({ ...m, id: 'gad', channel: 'widget' });
    P.setT(() => { if (alive()) P.ctx._gateAdYouTubeMessage({ origin: 'https://www.youtube.com', source: frame.contentWindow, data }); }, 0);
  };
  const where = () => {
    const ran = (P.now - t0) / 1000;
    return o.grows ? { duration: o.base + ran, currentTime: o.base + ran - 4 } : { duration: o.base, currentTime: ran };
  };
  const tick = () => { if (!alive()) return; say({ event: 'infoDelivery', info: where() }); P.setT(tick, S); };
  frame.player = {
    hear(m) {
      if (m.event === 'listening' && !listening) {
        listening = true;
        say({ event: 'initialDelivery', info: { playlist: null, playlistIndex: -1, playerState: 1, videoData: { video_id: 'live', isLive: o.isLive }, ...where() } });
        say({ event: 'onStateChange', info: 1 });
        P.setT(tick, S);
      }
    }
  };
  P.setT(() => { if (!alive()) return; t0 = P.now; frame.fire('load'); }, LOAD_MS);
}
const single = (extra = {}) => ({ id: 'yt1', type: 'video', category: 'ads', source: 'youtube', ytType: 'video', ytId: 'abcdefghijk', label: 'One video', ...extra });
const moves = (P) => P.sent.filter((s) => s.m.func === 'playVideoAt' || s.m.func === 'loadPlaylist' || s.m.func === 'setLoop');

// ── THE ORDER ACROSS TURNS ─────────────────────────────────────────────────
test('the playlist plays 1, 2, 3 and back to 1, one turn after the other, each video to its end', () => {
  const LEN = [41, 33, 52];   // seconds: each longer than the 22 s of a turn
  const P = page().deck([playlist(), picture('promo')]);
  P.onFrame((f) => player(P, f, LEN));
  P.start().runTo(400 * S);
  const turns = P.turns();
  const lists = turns.filter((x) => x.what === 'iframe');
  assert.ok(lists.length >= 4, 'four turns of the playlist in 400 s');
  assert.deepEqual(lists.slice(0, 4).map((x) => x.plays[0]), [1, 2, 3, 1], 'video 1, then 2, then 3, then 1 again');
  assert.deepEqual(lists.slice(0, 4).map((x) => x.at), ['0', '1', '2', '0'], 'each turn starts at its place in the list');
  for (const x of lists.slice(0, 3)) {
    const len = LEN[x.plays[0] - 1] * S;
    assert.equal(x.plays.length, 1, 'one video a turn: each is longer than the time of the turn');
    assert.ok(x.to - x.from > 22 * S, 'never cut at 22 s');
    assert.equal(x.ends.length, 1, 'the video played to its end');
    assert.ok(near(x.to, x.ends[0], 50), 'and the turn ended there: ' + JSON.stringify(x));
    assert.ok(near(x.to - x.from, LOAD_MS + len, 1500), 'the turn lasts the video');
  }
  // every turn is painted out of sight (v24277), and shown once its player is there: on
  // a turn that starts further on the first video, which the player opens at, is never seen
  assert.deepEqual(P.frames.slice(0, 4).map((f) => f._paintOpacity), ['0', '0', '0', '0']);
  assert.ok(P.frames.slice(0, 3).every((f) => P.log.some((y) => y.play && y.seen && y.node === f)), 'each was shown');
  const unseen = P.log.filter((y) => y.play && !y.seen && P.frames.slice(0, 3).includes(y.node));
  assert.deepEqual(unseen.map((y) => y.video), [1, 1], 'opened at video 1 on turns 2 and 3, moved on before it was seen');
  // the player was asked to move, once a turn, and only to the video of the turn
  const moves = P.sent.filter((s) => s.m.func === 'playVideoAt' && P.frames.indexOf(s.frame) < 4);
  assert.deepEqual(moves.map((s) => s.m.args[0]), [1, 2], 'turns 2 and 3 move the player; turns 1 and 4 start where it opens');
  assert.ok(moves.every((s) => s.to === 'https://www.youtube.com'), 'only to the player, never anything else');
  // the pictures between keep the usual 22 s
  for (const x of turns.filter((t) => t.what === 'promo.png' && t.to)) assert.equal(x.to - x.from, 22 * S + 10);
});

test('the embed of each turn: the playlist itself, muted, looping, heard by the deck', () => {
  const P = page().deck([playlist(), picture('promo')]);
  P.onFrame((f) => player(P, f, [41, 33, 52]));
  P.start().runTo(120 * S);
  const f = P.frames[0];
  const u = new URL(f.src);
  assert.equal(u.pathname, '/embed/videoseries', 'the playlist, never a video id of it (its videos may not be embeddable alone)');
  assert.equal(u.searchParams.get('list'), LIST);
  assert.equal(u.searchParams.get('mute'), '1');
  assert.equal(u.searchParams.get('loop'), '1', 'loop not set: loops the list, as v24225');
  assert.equal(u.searchParams.get('enablejsapi'), '1', 'the deck hears it now, looping or not');
  assert.equal(u.searchParams.get('origin'), 'https://fids.orionconnected.com');
  assert.equal(f.getAttribute('data-gad-list'), LIST);
  assert.equal(f.getAttribute('data-gad-video'), '1');
  const second = P.frames[1];
  assert.equal(second.getAttribute('data-gad-at'), '1');
  assert.equal(new URL(second.src).toString(), u.toString(), 'the same address each turn: the place is asked of the player, not of YouTube');
});

// ── THE PLACE, PER SCREEN ──────────────────────────────────────────────────
test('the place is kept per screen: a reload goes on from it, another gate in the browser keeps its own', () => {
  const store = new Map();
  const LEN = [41, 33, 52];
  let P = page({ store }).deck([playlist(), picture('promo')]);
  P.onFrame((f) => player(P, f, LEN));
  P.start().runTo(60 * S);   // video 1 played, the picture is up
  const book = JSON.parse(store.get('fids_ad_list_at'));
  assert.deepEqual(Object.keys(book), ['YQM-4|' + LIST], 'one place: airport, gate and playlist');
  assert.equal(book['YQM-4|' + LIST].at, 1, 'the next turn starts at video 2');
  assert.equal(book['YQM-4|' + LIST].n, 3);

  // the TV reloads: the same browser, a new page
  P = page({ store }).deck([playlist(), picture('promo')]);
  P.onFrame((f) => player(P, f, LEN));
  P.start().runTo(50 * S);
  assert.equal(P.frames[0].getAttribute('data-gad-at'), '1', 'after a reload the first turn goes on at video 2');
  assert.deepEqual(P.turns()[0].plays, [2]);

  // gate 5 in the same browser: its own place, from the first video
  const G5 = page({ store, gate: '5' }).deck([playlist(), picture('promo')]);
  G5.onFrame((f) => player(G5, f, LEN));
  G5.start().runTo(30 * S);
  assert.equal(G5.frames[0].getAttribute('data-gad-at'), '0');
  const both = JSON.parse(store.get('fids_ad_list_at'));
  assert.deepEqual(Object.keys(both).sort(), ['YQM-4|' + LIST, 'YQM-5|' + LIST]);
  assert.equal(both['YQM-4|' + LIST].at, 2, 'gate 4 moved on to video 3');
  assert.equal(both['YQM-5|' + LIST].at, 1, 'gate 5 to video 2');
});

test('the place wraps at the end of the list, and a list that got shorter starts again inside it', () => {
  const store = new Map([['fids_ad_list_at', JSON.stringify({ ['YQM-4|' + LIST]: { at: 5, n: 6, t: 1 } })]]);
  const P = page({ store }).deck([playlist(), picture('promo')]);
  P.onFrame((f) => player(P, f, [30, 30, 30, 30]));   // the list has 4 videos now
  P.start().runTo(20 * S);
  assert.equal(P.frames[0].getAttribute('data-gad-at'), '5', 'the place as kept');
  const move = P.sent.find((s) => s.m.func === 'playVideoAt');
  assert.deepEqual(move.m.args, [1], 'video 6 of a list of 4 is its video 2 (counted from 0: 5 mod 4)');
  assert.equal(JSON.parse(store.get('fids_ad_list_at'))['YQM-4|' + LIST].at, 2);
  // a place kept as nonsense starts at the first video
  const bad = new Map([['fids_ad_list_at', '"x"']]);
  const Q = page({ store: bad }).deck([playlist(), picture('promo')]);
  Q.onFrame((f) => player(Q, f, [30, 30]));
  Q.start().runTo(5 * S);
  assert.equal(Q.frames[0].getAttribute('data-gad-at'), '0');
});

test('a repaint inside a turn asks for the same video and paints nothing new', () => {
  const P = page().deck([playlist(), picture('promo')]);
  P.onFrame((f) => player(P, f, [41, 33, 52]));
  P.start().runTo(10 * S);
  const before = P.frames.length;
  // the ready events and a refill repaint the slot that is up (renderGateAd)
  P.ctx.renderGateAd(0); P.ctx.renderGateAd(0);
  assert.equal(P.frames.length, before, 'the frame up is left playing');
  assert.equal(P.frames[0].isConnected, true);
});

// ── NO CUT ─────────────────────────────────────────────────────────────────
test('no cut: at 22 s the video under way plays on; the deck turns at its end, not before', () => {
  const P = page().deck([playlist(), picture('promo')]);
  P.onFrame((f) => player(P, f, [41, 33, 52]));
  P.start().runTo(22 * S + 100);
  assert.equal(P.up(), 'iframe', 'the time of the turn is up and the playlist is still up');
  assert.equal(P.carousel.firstChild, P.frames[0]);
  assert.equal(P.frames[0]._gadHold, 22 * S, 'held, from the moment the time was up, to the end of the play');
  P.runTo(41 * S + LOAD_MS - 50);
  assert.equal(P.up(), 'iframe', 'still up a moment before the end');
  P.runTo(41 * S + LOAD_MS + 100);
  assert.equal(P.up(), 'promo.png', 'the end took the turn');
});

test('an end that is not heard is waited for, with a grace, and never cut before the video ends', () => {
  const P = page().deck([playlist(), picture('promo')]);
  P.onFrame((f) => player(P, f, [41, 33, 52], { quietAfterEnd: true }));
  P.start().runTo(41 * S + LOAD_MS - 100);
  assert.equal(P.up(), 'iframe');
  P.runTo(41 * S + LOAD_MS + 8 * S - 1500);
  assert.equal(P.up(), 'iframe', 'inside the grace');
  P.runTo(41 * S + LOAD_MS + 8 * S + 1500);
  assert.equal(P.up(), 'promo.png', 'taken once the play is overdue');
});

test('a short video: loop not set plays on (the next video of the playlist) and the turn ends at the end of the one under way', () => {
  const LEN = [16, 16, 16, 16];   // the Air Canada clips were measured at about 16 s
  const P = page().deck([playlist(), picture('promo')]);
  P.onFrame((f) => player(P, f, LEN));
  P.start().runTo(200 * S);
  const lists = P.turns().filter((x) => x.what === 'iframe');
  assert.deepEqual(lists[0].plays, [1, 2], 'video 1 ended before the 22 s: video 2 follows, and ends the turn');
  assert.ok(near(lists[0].to, lists[0].ends[1], 50), 'at the end of video 2, never in its middle');
  assert.equal(lists[1].at, '2', 'the next turn starts at video 3, after the last one that began');
  assert.deepEqual(lists[1].plays, [3, 4]);
  assert.equal(lists[2].at, '0', 'and the one after at video 1 again');
});

test('a film is held 10 minutes at most past the time of its turn, and the list then goes on; a stream that tells no length is timed as before', () => {
  const P = page().deck([playlist(), picture('promo')]);
  P.onFrame((f) => player(P, f, [7200, 30]));
  P.start().runTo(22 * S + 600 * S - 2 * S);
  assert.equal(P.up(), 'iframe', 'held');
  P.runTo(22 * S + 600 * S + 2 * S);
  assert.equal(P.up(), 'promo.png', 'cut at the cap');
  P.runTo(22 * S + 600 * S + 30 * S);
  assert.equal(P.frames[1].getAttribute('data-gad-at'), '1', 'the next turn goes on at the next video');
  assert.equal(P.ctx.FIDS_AD_VIDEO_CAP_MS, 600000);
  // a stream that tells no length: no end to wait for
  const L = page().deck([playlist(), picture('promo')]);
  L.onFrame((f) => player(L, f, [Infinity, 30]));
  L.start().runTo(22 * S + 100);
  assert.equal(L.up(), 'promo.png', 'the usual 22 s');
});

test('a player that never speaks is timed as before; one that fails ends its turn at once and the list goes on', () => {
  let P = page().deck([playlist(), picture('promo')]);
  P.onFrame((f) => player(P, f, [41, 33], { silent: true }));
  P.start().runTo(22 * S + 100);
  assert.equal(P.up(), 'promo.png', 'no word from the player: the usual 22 s');

  const store = new Map([['fids_ad_list_at', JSON.stringify({ ['YQM-4|' + LIST]: { at: 1, n: 3, t: 1 } })]]);
  P = page({ store }).deck([playlist(), picture('promo')]);
  P.onFrame((f) => player(P, f, [41, 33, 52], { failAt: 1 }));
  P.start().runTo(3 * S);
  assert.equal(P.up(), 'promo.png', 'video 2 cannot play: the turn ends at once');
  assert.equal(JSON.parse(store.get('fids_ad_list_at'))['YQM-4|' + LIST].at, 2, 'and the next turn tries video 3');
});

test('a player that does not move is asked again (loadPlaylist, as the destination player did), then taken where it is', () => {
  const store = new Map([['fids_ad_list_at', JSON.stringify({ ['YQM-4|' + LIST]: { at: 2, n: 3, t: 1 } })]]);
  let P = page({ store }).deck([playlist(), picture('promo')]);
  P.onFrame((f) => player(P, f, [41, 33, 52], { deaf: ['playVideoAt'] }));
  P.start().runTo(80 * S);
  let asked = P.sent.filter((s) => s.m.func === 'playVideoAt' || s.m.func === 'loadPlaylist');
  assert.deepEqual(asked.map((s) => s.m.func), ['playVideoAt', 'loadPlaylist']);
  assert.deepEqual(asked[1].m.args, [{ list: LIST, listType: 'playlist', index: 2 }]);
  assert.ok(asked[1].t - asked[0].t >= 3 * S, 'three seconds apart');
  const loopAgain = P.sent.filter((s) => s.m.func === 'setLoop');
  assert.deepEqual(loopAgain.map((s) => [s.t, s.m.args]), [[asked[1].t, [true]]], 'a looping list loaded again is told to loop, with it');
  assert.deepEqual(P.turns()[0].plays, [3], 'video 3, the one of the turn');
  assert.ok(P.turns()[0].to > 52 * S, 'played to its end');

  // a player that moves for neither: after four asks it is shown where it is, and still never cut
  const store2 = new Map([['fids_ad_list_at', JSON.stringify({ ['YQM-4|' + LIST]: { at: 1, n: 3, t: 1 } })]]);
  P = page({ store: store2 }).deck([playlist(), picture('promo')]);
  P.onFrame((f) => player(P, f, [41, 33, 52], { deaf: ['playVideoAt', 'loadPlaylist'] }));
  P.start().runTo(30 * S);
  asked = P.sent.filter((s) => s.m.func === 'playVideoAt' || s.m.func === 'loadPlaylist');
  assert.equal(asked.length, 4);
  assert.equal(P.frames[0].style.opacity, '', 'in sight');
  assert.equal(P.up(), 'iframe', 'video 1, taken where it is, is not cut at 22 s');
  assert.equal(JSON.parse(store2.get('fids_ad_list_at'))['YQM-4|' + LIST].at, 1, 'the place counts the video that played (video 1: the next turn asks for video 2 again)');
  P.runTo(41 * S + LOAD_MS + 100);
  assert.equal(P.up(), 'promo.png', 'at its end');

  // a list played once, loaded again: never told to loop
  const store3 = new Map([['fids_ad_list_at', JSON.stringify({ ['YQM-4|' + LIST]: { at: 1, n: 3, t: 1 } })]]);
  P = page({ store: store3 }).deck([playlist({ playback: { loop: false } }), picture('promo')]);
  P.onFrame((f) => player(P, f, [41, 33, 52], { deaf: ['playVideoAt'] }));
  P.start().runTo(30 * S);
  assert.deepEqual(P.sent.filter((s) => s.m.func === 'loadPlaylist').length, 1);
  assert.deepEqual(P.sent.filter((s) => s.m.func === 'setLoop'), []);
});

test('a YouTube live stream is timed as before: its growing length, or YouTube saying it is live, is no end to wait for', () => {
  // its length grows as it runs: once seen growing it is live
  let P = page().deck([single(), picture('promo')]);
  P.onFrame((f) => livePlayer(P, f));
  P.start().runTo(22 * S + 100);
  assert.equal(P.frames[0]._gadLive, true, 'seen growing');
  assert.equal(P.up(), 'promo.png', 'the usual 22 s, never held to the 10-minute cap');
  P.runTo(200 * S);
  const t = P.turns().filter((x) => x.what === 'iframe' && x.to);
  assert.ok(t.length >= 3);
  for (const x of t) assert.ok(near(x.to - x.from, 22 * S, 100), 'every turn of it 22 s: ' + (x.to - x.from));
  // YouTube says isLive, and the length it tells stays still
  P = page().deck([single(), picture('promo')]);
  P.onFrame((f) => livePlayer(P, f, { isLive: true, grows: false }));
  P.start().runTo(22 * S + 100);
  assert.equal(P.up(), 'promo.png', 'isLive: the usual 22 s');
  // the same length kept still with no isLive is a film (held), so it is the flag that counts
  P = page().deck([single(), picture('promo')]);
  P.onFrame((f) => livePlayer(P, f, { isLive: false, grows: false }));
  P.start().runTo(22 * S + 100);
  assert.equal(P.up(), 'iframe', 'a long video without the flag is held');
  // and with its own time on screen, a live stream keeps it
  P = page().deck([single({ playback: { duration: 40 } }), picture('promo')]);
  P.onFrame((f) => livePlayer(P, f));
  P.start().runTo(40 * S + 100);
  assert.equal(P.up(), 'promo.png', 'its own 40 s');
});

test('a single YouTube video (not a playlist) is never asked to move: its player says -1; played once, its end ends the turn', () => {
  // played once, 6 s: v24225 ends its turn at its end
  let P = page().deck([single({ playback: { loop: false } }), picture('promo')]);
  P.onFrame((f) => player(P, f, [6]));
  P.start().runTo(40 * S);
  assert.equal(P.frames[0].getAttribute('data-gad-list'), null, 'no list on a single video');
  assert.equal(P.frames[0]._gadListAt, undefined, '-1 is no place in a list');
  assert.deepEqual(moves(P), [], 'no playVideoAt, no loadPlaylist: it is not steered');
  let first = P.turns()[0];
  assert.deepEqual(first.plays, [1]);
  assert.ok(near(first.to, LOAD_MS + 6 * S, 100), 'the turn ends at the end of the video, 6.6 s in: ' + first.to);
  assert.equal(P.frames[0]._paintOpacity, '0', 'painted out of sight (v24277)');
  const seen = P.log.find((y) => y.play && y.node === P.frames[0]);
  assert.equal(seen.seen, true, 'and in sight as it plays');
  assert.equal(P.frames[0].style.opacity, '0', 'out of sight again the moment it has ended');
  // looping (loop not set), 30 s: a list of one at 0; held at 22 s to the end of its play
  P = page().deck([single(), picture('promo')]);
  P.onFrame((f) => player(P, f, [30]));
  P.start().runTo(80 * S);
  assert.equal(new URL(P.frames[0].src).searchParams.get('playlist'), 'abcdefghijk');
  assert.deepEqual(moves(P), [], 'never steered');
  first = P.turns()[0];
  assert.ok(near(first.to, LOAD_MS + 30 * S, 100), 'not cut at 22 s, ended at the end of the play: ' + first.to);
  // a single video played once, 40 s: never cut at 22 s either
  P = page().deck([single({ playback: { loop: false } }), picture('promo')]);
  P.onFrame((f) => player(P, f, [40]));
  P.start().runTo(80 * S);
  assert.deepEqual(moves(P), []);
  assert.ok(near(P.turns()[0].to, LOAD_MS + 40 * S, 100));
});

test('the next index told before the end of the video before it: no video is skipped, in any order the player tells it', () => {
  const LEN = [16, 16, 16, 16, 16, 16, 16];   // seven clips of about 16 s, as Air Canada
  const starts = (opts) => {
    const P = page().deck([playlist(), picture('promo')]);
    P.onFrame((f) => player(P, f, LEN, opts));
    P.start().runTo(260 * S);
    return P.turns().filter((x) => x.what === 'iframe').slice(0, 5);
  };
  const base = starts({});
  assert.deepEqual(base.map((x) => x.at), ['0', '2', '4', '6', '1'], 'two clips a turn: each turn starts after the last one that began');
  for (const opts of [{ indexFirst: true }, { noEndState: true }, { stateFirst: true }]) {
    const t = starts(opts);
    assert.deepEqual(t.map((x) => x.at), ['0', '2', '4', '6', '1'], JSON.stringify(opts) + ': the same places, nothing skipped');
    assert.deepEqual(t.map((x) => x.plays), base.map((x) => x.plays), JSON.stringify(opts) + ': the same videos played');
    for (const x of t) assert.ok(x.to - x.from > 22 * S, JSON.stringify(opts) + ': never cut at 22 s');
  }
});

test('a state told before the index of its video: the video is counted, and held, once its second is seen moving on', () => {
  const LEN = [41, 33, 52];
  const P = page().deck([playlist(), picture('promo')]);
  P.onFrame((f) => player(P, f, LEN, { stateFirst: true }));
  P.start().runTo(400 * S);
  const lists = P.turns().filter((x) => x.what === 'iframe');
  assert.deepEqual(lists.slice(0, 4).map((x) => x.plays[0]), [1, 2, 3, 1], 'video 1, then 2, then 3, then 1 again');
  for (const x of lists.slice(0, 3)) {
    assert.ok(x.to - x.from > 22 * S, 'never cut at 22 s');
    assert.ok(near(x.to, x.ends[0], 50), 'ended at the end of its video');
  }
});

test('two boards in one browser never put back an old copy of the place of the other', () => {
  const store = new Map();
  const LEN = [41, 33, 52];
  const A = page({ store, gate: '4' }).deck([playlist(), picture('promo')]);
  A.onFrame((f) => player(A, f, LEN));
  const B = page({ store, gate: '5' }).deck([playlist(), picture('promo')]);
  B.onFrame((f) => player(B, f, LEN));
  A.start().runTo(30 * S);   // gate 4 begins video 1: its place moves to 2
  B.start().runTo(30 * S);   // gate 5 begins video 1
  A.runTo(110 * S);          // gate 4 begins video 2: it writes again
  const book = JSON.parse(store.get('fids_ad_list_at'));
  assert.equal(book['YQM-4|' + LIST].at, 2, 'gate 4 at video 3');
  assert.equal(book['YQM-5|' + LIST] && book['YQM-5|' + LIST].at, 1, 'gate 5 kept: not overwritten by the old copy gate 4 read first');
});

test('a browser that keeps nothing: the place is kept in the page, and the list still goes on', () => {
  const P = page({ storageOff: true }).deck([playlist(), picture('promo')]);
  P.onFrame((f) => player(P, f, [41, 33, 52]));
  P.start().runTo(400 * S);
  const lists = P.turns().filter((x) => x.what === 'iframe');
  assert.deepEqual(lists.slice(0, 4).map((x) => x.plays[0]), [1, 2, 3, 1]);
  assert.equal(P.ctx._gadListMemOnly, true);
});

test('the standby lists still take the centre on their minute, video or not', () => {
  const P = page().deck([playlist(), picture('promo')]);
  P.onFrame((f) => player(P, f, [41, 33, 52]));
  P.start().runTo(25 * S);
  assert.ok(P.frames[0]._gadHold, 'held');
  P.ctx._gateAdTurnNow();
  P.runTo(25 * S + 100);
  assert.equal(P.up(), 'promo.png', 'the turn was taken at once');
});

// ── PICTURES, LOOP OFF, ONE AD ONLY, UPLOADED VIDEOS ────────────────────────
test('pictures keep their time on screen: 22 s when none is set, their own when one is', () => {
  const P = page().deck([picture('p1'), picture('p2', { playback: { duration: 8 } }), picture('p3', { playback: { duration: 45 } })]);
  P.start().runTo(200 * S);
  const t = P.turns().filter((x) => x.to);
  const held = (id) => t.filter((x) => x.what === id + '.png').map((x) => x.to - x.from);
  assert.deepEqual([...new Set(held('p1'))], [22 * S + 10]);
  assert.deepEqual([...new Set(held('p2'))], [8 * S + 10]);
  assert.deepEqual([...new Set(held('p3'))], [45 * S + 10]);
});

test('loop off keeps its v24225 meaning: a playlist plays on to its last video, which ends the turn; the next turn starts after it', () => {
  // all within the time of the turn: the last video ends it (before 22 s)
  let P = page().deck([playlist({ playback: { loop: false } }), picture('promo')]);
  P.onFrame((f) => player(P, f, [5, 5]));
  P.start().runTo(60 * S);
  let lists = P.turns().filter((x) => x.what === 'iframe');
  assert.equal(new URL(P.frames[0].src).searchParams.get('loop'), null);
  assert.equal(P.frames[0].getAttribute('data-gad-end'), 'list');
  assert.deepEqual(lists[0].plays, [1, 2]);
  assert.ok(near(lists[0].to, LOAD_MS + 10 * S + GAP, 100), 'ended at the end of its last video, 10 s in');
  // longer than the turn: the video under way when the time is up ends it
  P = page().deck([playlist({ playback: { loop: false } }), picture('promo')]);
  P.onFrame((f) => player(P, f, [8, 8, 8, 8]));
  P.start().runTo(100 * S);
  lists = P.turns().filter((x) => x.what === 'iframe');
  assert.deepEqual(lists[0].plays, [1, 2, 3], 'videos 1 and 2 end before 22 s, video 3 is under way at 22 s');
  assert.ok(near(lists[0].to, LOAD_MS + 24 * S + 2 * GAP, 100), 'the turn ends at the end of video 3');
  assert.equal(lists[1].at, '3', 'the next turn starts at video 4');
});

test('one ad only with a playlist as the main ad: each of its turns plays the next video', () => {
  const vids = [{ item: playlist(), mode: 'single', primaryId: 'ac-en' }, { item: { id: 'v2', type: 'video', source: 'upload', url: 'https://x.test/v2.mp4' }, mode: 'single', primaryId: 'ac-en' }];
  const P = page();
  assert.deepEqual(Array.from(P.ctx.fidsAdSlotPlan(vids), (i) => i.id), ['ac-en'], 'v24225: the main ad alone');
  P.deck([playlist()]);   // the deck of one ad: the playlist alone
  P.onFrame((f) => player(P, f, [30, 31, 32]));
  P.start().runTo(200 * S);
  const lists = P.turns().filter((x) => x.what === 'iframe');
  assert.deepEqual(lists.slice(0, 4).map((x) => Number(x.at) + 1), [1, 2, 3, 1], 'a new frame each turn, at the next video');
});

test('an uploaded video is never cut either: looping until the time is up, then to the end of the play under way', () => {
  const P = page().deck([{ id: 'mp4', type: 'video', source: 'upload', url: 'https://x.test/wifi.mp4' }, picture('promo')]);
  const LEN = 9;
  P.onFrame((v) => {
    if (v.tagName !== 'VIDEO') return;
    v.duration = LEN;
    let pos = 0;
    const step = () => {
      if (!v.isConnected) return;
      pos += 0.25;
      if (pos >= LEN) {
        if (v.loop) { pos = 0; } else { v.currentTime = LEN; v.ended = true; v.paused = true; P.log.push({ t: P.now, ended: true, node: v }); v.fire('ended'); return; }
      }
      v.currentTime = pos; v.fire('timeupdate');
      P.setT(step, 250);
    };
    P.setT(step, 250);
  });
  P.start().runTo(60 * S);
  const first = P.turns()[0];
  assert.equal(P.frames[0].getAttribute('data-gad-video'), '1');
  assert.ok(P.frames[0].hasAttribute('loop'), 'loop not set: it loops, as before');
  assert.equal(P.frames[0].loop, false, 'told to stop looping when the time was up');
  assert.ok(near(first.to, 27 * S, 400), 'the third play ends at 27 s and the turn with it, never at 22 s: ' + first.to);
});

// ── A BOARD REBUILD ────────────────────────────────────────────────────────
test('a board rebuild with moveBefore: the frame is moved off and back, still playing, never loaded again', () => {
  const P = page({ moveBefore: true }).deck([playlist(), picture('promo')]);
  let loads = 0;
  P.onFrame((f) => { player(P, f, [41, 33, 52]); f.addEventListener('load', () => { loads++; }); });
  P.start().runTo(15 * S);
  const f = P.frames[0];
  const kept = P.ctx._gateAdKeepVideo(P.carousel);
  assert.ok(kept, 'moved off');
  assert.equal(f.isConnected, true, 'never out of the page');
  assert.equal(f.parentNode.attrs.id, 'gadPark');
  assert.equal(P.carousel.firstChild, kept.mark, 'a mark holds its place');
  // (the panel is lifted out and put back here by renderDedicatedScreen)
  assert.equal(P.ctx._gateAdPutVideoBack(kept), true);
  assert.equal(P.carousel.firstChild, f, 'back where it was');
  assert.equal(P.carousel.kids.length, 1, 'the mark is gone');
  P.runTo(41 * S + LOAD_MS + 100);
  assert.equal(loads, 1, 'loaded once');
  assert.deepEqual(P.log.filter((y) => y.play && y.node === f).map((y) => y.video), [1], 'video 1 played on, from where it was');
});

test('a board rebuild without moveBefore: the frame loads again at the video and second it was at', () => {
  const store = new Map([['fids_ad_list_at', JSON.stringify({ ['YQM-4|' + LIST]: { at: 2, n: 3, t: 1 } })]]);
  const P = page({ store }).deck([playlist(), picture('promo')]);
  P.onFrame((f) => player(P, f, [41, 33, 52]));
  P.start().runTo(30 * S);
  const f = P.frames[0];
  assert.equal(f._gadListAt, 2);
  assert.equal(P.ctx._gateAdKeepVideo(P.carousel), null, 'nothing to move it with');
  assert.equal(f.getAttribute('data-gad-at'), '2', 'the video it was at');
  assert.ok(f._gadFrom >= 28 && f._gadFrom <= 30, 'the second it was at: ' + f._gadFrom);
  assert.equal(f.style.opacity, '0', 'out of sight while it loads again');
  // taken out and put back: the frame loads again, its player from the first video
  player(P, f, [41, 33, 52]);
  P.runTo(30 * S + LOAD_MS + 100);
  const asked = P.sent.filter((s) => s.frame === f && s.t > 30 * S).map((s) => s.m.func).filter(Boolean);
  assert.deepEqual(asked.filter((x) => x === 'playVideoAt' || x === 'seekTo'), ['playVideoAt', 'seekTo'], 'back to video 3, then to its second');
  const seek = P.sent.find((s) => s.frame === f && s.m.func === 'seekTo');
  assert.ok(seek.m.args[0] >= 28 && seek.m.args[0] <= 30, 'not from its start: ' + seek.m.args[0]);
  P.sleep(500);
  assert.equal(f.style.opacity, '', 'in sight again');
});

test('the wiring in the page: the rebuild, the painter, the tick', () => {
  const rds = CORE.slice(CORE.indexOf('\nfunction renderDedicatedScreen('), CORE.indexOf('\nfunction ', CORE.indexOf('\nfunction renderDedicatedScreen(') + 10));
  const keep = rds.indexOf('_gadKept = _gateAdKeepVideo(_savedAd);');
  const lift = rds.indexOf('{ _savedAd.remove(); }');
  const back = rds.indexOf('if (_savedAd && _newAd) { _newAd.replaceWith(_savedAd); }');
  const put = rds.indexOf('_gateAdPutVideoBack(_gadKept);');
  assert.ok(keep > 0 && keep < lift && lift < back && back < put, 'moved off before the panel is lifted, back after it is put back');
  const painter = topFn('renderGateAd');
  assert.match(painter, /_ytSrc = _gateAdListenSrc\(_ytSrc, location\.origin\);/);
  assert.match(painter, /if \(_listAt !== null\) customKey \+= '\|at' \+ _listAt;/);
  const tick = topFn('_restartGateAdsTimer');
  assert.match(tick, /var _tick = function\(_now\) \{\s*if \(gen !== _gateAdGen\) return; \/\/ superseded — abandon this chain\s*(\/\/[^\n]*\n\s*)+if \(_now !== true\) \{\s*var _vHold = 0;\s*try \{ _vHold = _gateAdVideoHoldMs\(Date\.now\(\)\); \} catch \(eVh\) \{ _vHold = 0; \}/,
    'the hold is the first thing a timed turn looks at, before any boundary is posted');
  // nothing here asks a server: the place is kept in the browser only
  const added = ['fidsAdListPlace', 'fidsAdListSeen', '_gateAdListTurnAt', '_gateAdVideoHoldMs', '_gateAdKeepVideo', '_gateAdPutVideoBack', '_gateAdYouTubeMessage', '_gateAdWatchEnd'].map(topFn).join('\n');
  assert.doesNotMatch(added, /fetch\(|XMLHttpRequest|FIDS_API_BASE|sendBeacon/);
  // the new comments carry no apostrophes (the quote counters of other tests read them)
  const a = CORE.indexOf('// v24240 — A PLAYLIST GOES ON FROM TURN TO TURN');
  const b = CORE.indexOf('\nfunction _gateAdPutVideoBack(', a);
  assert.ok(a > 0 && b > a);
  const notes = [CORE.slice(a, b), topFn('_gateAdYouTubeMessage'), topFn('_gateAdWatchEnd')].join('\n')
    .split('\n').filter((l) => /^\s*(\/\/|\*|\/\*\*)/.test(l)).join('\n');
  assert.doesNotMatch(notes, /'/);
});
