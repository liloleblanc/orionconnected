'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// THE CITY OF THE FLIGHT FIRST (v24275).
//
// The airlines whose playlists play on the gates have one video for each city
// (Air Canada, in English and in French). Each turn went on through the
// playlist in its order, whatever the flight. Now a gate whose flight goes to
// a city with a video in the playlists plays the city in English, then right
// after it in French (French first where the board puts French first), and the
// next time round the deck ordinary turns, at random, then the city again.
//
// What is proven here:
//   - the table (data/ad-city-videos.js): ids, codes, the two Air Canada
//     playlists over the same airports, their languages, and the pages that
//     load it,
//   - which video stands for a flight (fidsAdCityVideos, _gateAdCityCodes),
//     which turn comes now (fidsAdCityNext) and how the playlists of the city
//     stand side by side in the deck, no slide lost or said twice
//     (fidsAdCityTogether, and the real _buildGateAdSlideList),
//   - on the real deck code (the painter, the rotation timer and the listener
//     of the player messages, on a fake clock with a fake player that sends
//     what the real one was heard to send): the city videos alone, once, whole,
//     one right after the other; the round after it at random, no video a
//     second time until the others had their turn, also over a reload, and no
//     other video ever in sight; a new flight; a video that fails; one ad only;
//     a board rebuild,
//   - a screen whose page loads again on the same flight (a reload, or the
//     ?rotate= of the board pages, a new page every 30 s): on from there,
//   - a video about the airport of the gate itself never plays there,
//   - and that a playlist that is not in the table, and a page without the
//     table, are painted as before, to the letter.
// Chance is drawn from a seed (rng), the same in every run.
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const CORE = read('fids-current', 'js', 'fids-core.js');

const TABLE = (() => { const w = {}; vm.runInNewContext(read('fids-current', 'data', 'ad-city-videos.js'), { window: w }); return JSON.parse(JSON.stringify(w.FIDS_AD_CITY_VIDEOS)); })();
const LANGS = (() => { const w = {}; vm.runInNewContext(read('fids-current', 'data', 'ad-city-videos.js'), { window: w }); return JSON.parse(JSON.stringify(w.FIDS_AD_LIST_LANG)); })();
const EN = 'PL361KjVt-YbLqNnKC78j1NsK4JZtIMsCw';
const FR = 'PL361KjVt-YbJ9rU7cwcvSj-LJ2oRfFZmP';
const PORTER = 'PL4KCaIm0vYQCW56pJR5o60lJA_gJJfLhO';
const YYZ_EN = 'D9kZNXBq6S8', YYZ_FR = 'W9psm0674Mg';
// the airport of the gate, unless a test says another: one that no video is about
const HOME = 'HBA';

// ── THE REAL CODE ──────────────────────────────────────────────────────────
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
  const last = '\nvar _gateAdRetimeNow = null;';
  const b = CORE.indexOf(last, a);
  assert.ok(a > 0 && b > a, 'the state of the deck');
  return CORE.slice(a, b + last.length);
})();
const CITY_FNS = ['fidsAdCityVideos', 'fidsAdAwayTable', '_gateAdHome', '_gateAdCityTable', 'fidsAdCityTogether', '_gateAdCityTogether', 'fidsAdCityStart', 'fidsAdCityNext', 'fidsAdCityFailed', '_gateAdCityBook',
  'fidsAdCityKeep', '_gateAdCityKept', '_gateAdCityCodes', '_gateAdCityFlight', '_gateAdCityLists', '_gateAdSameFlight', '_gateAdIsList', '_gateAdCityOf', '_gateAdCityTurn', '_gateAdCityItem',
  '_gateAdMixOut', '_gateAdMixHome', '_gateAdIsHome', '_gateAdHomeUp', '_gateAdHomeEnd', '_gateAdMixFrom', '_gateAdMixVain', '_gateAdMixOutOf', 'fidsAdShuffle', '_gateAdMixHad', 'fidsAdMixOrder', 'fidsAdMixSeen', '_gateAdMixMove', '_gateAdWakeFrame'];
// v24277 — a turn of a playlist whose videos are known plays one of them by its
// own address, and a frame comes in sight once its video has played for a moment
// (both in gate-video-clean-picture.test.js, with the city turns as they are
// seen). This file is the turn that plays the playlist itself, to hear its
// videos: no videos known, and no moment, so what it says of the order, the
// place, the city and the airport of the gate is read as it was.
const CLEAN = [...['FIDS_AD_SETTLE_RATE', 'FIDS_AD_SETTLE_MOST_MS', 'FIDS_AD_IDS_STORE', 'FIDS_AD_IDS_MS', '_gadIdsBook', '_gadOnePick'].map(topVar), 'var FIDS_AD_SETTLE_MS = 0;', 'function _gateAdOneTurn() { return null; }',
  ...['_gateAdTell', '_gateAdCaptionsOff', '_gateAdInSight', '_gateAdHideFrame', '_gateAdClean', '_gateAdUnderHtml', '_gateAdUnderGone'].map(topFn)].join('\n');
const CODE = [
  DECK_VARS,
  ['FIDS_AD_SECONDS_MIN', 'FIDS_AD_SECONDS_MAX', 'FIDS_AD_VIDEO_CAP_MS', 'FIDS_AD_END_GRACE_MS', 'FIDS_AD_STALL_MS',
    'FIDS_AD_REVEAL_MS', 'FIDS_AD_LIST_STORE', '_gadListBook', '_gadListMemOnly', 'FIDS_AD_CITY_STORE', 'FIDS_AD_MIX_MIN', 'FIDS_AD_WAKE_MS', '_gadCityState', '_gadCityPick', '_gadMixNo', '_gadHomeEndAt',
    '_GATE_CARD_TYPES', '_GATE_CARD_DWELL_MS', 'GATE_ADS'].map(topVar).join('\n'),
  ...['fidsAdSlotPlan', 'fidsAdSeconds', 'fidsAdLoops', 'fidsAdYouTubeSrc', '_gateAdEnded', '_gateAdWatchEnd', '_gateAdYouTubeMessage',
    '_gateAdRetime', '_gateAdOwnMs', '_gateAdListId', '_gateAdListBookNow', '_gateAdListKey', 'fidsAdListPlace', 'fidsAdListSeen',
    '_gateAdListKeep', '_gateAdListTurnAt', '_gateAdListenSrc', '_gateAdMuteFrame', '_gateAdVideoUp', '_gateAdVideoHoldMs', '_gateAdKeepVideo',
    '_gateAdPutVideoBack', '_getGateAdDwellMs', 'renderGateAd', '_restartGateAdsTimer', '_flightLegs'].concat(CITY_FNS).map(topFn),
  CLEAN
].join('\n');

const S = 1000;
const list = (id, ytId, extra = {}) => ({ id, type: 'video', category: 'ads', source: 'youtube', ytType: 'playlist', ytId, label: id, ...extra });
const acEn = (extra) => list('ac-en', EN, extra);
const acFr = (extra) => list('ac-fr', FR, extra);
const picture = (id, extra = {}) => ({ id, type: 'image', source: 'upload', url: 'https://x.test/' + id + '.png', ...extra });
const flight = (no, dest, stops, at = 1e12) => ({ flight: no, _locIata: dest, _sortTs: at, _stops: (stops || []).map((iata) => ({ iata })) });
const DAY = 86400000;
/** Chance from a seed: the same numbers in every run. */
const rng = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const mathFrom = (seed) => { const m = Object.create(Math); m.random = rng(seed); return m; };

// ── A PAGE: the carousel, a clock, and a YouTube player ─────────────────────
// The playlists hold the videos of the table, in its order, 15 s each. The
// player sends what the real one sends (heard from www.youtube.com on 19 Dec
// 2026): one message with the playlist, the place and the second, the states,
// its second as it runs; a single video is at place -1 and tells 0 at its end;
// a playlist goes on to its next video with state -1 and tells no 0. Given an
// order of videos (loadPlaylist with their ids), it tells that order with the
// video it had still up, goes back to the list of its address once, as that one
// lands, and keeps the order when it is given again. Every order starts the
// load of its first video over (startMs, the time it takes to start; it goes on
// telling that it loads); a slow one says its first word late (lateMs), or takes longer over its orders
// (netMs). Asked to go to a place, it tells that place at once with the video it
// had, and the video there as it plays. Of a playlist that is private or gone it tells no
// videos, no place and one error.
// The browser draws nothing of a frame at opacity 0: what it shows first of it
// after that is the last picture it had, of the video the player opened at,
// until it has drawn it again (DRAW_MS; a screenshot of the real one had it in
// 11 turns of 24). Below a twentieth nobody sees it, but it is drawn.
const LOAD_MS = 500, LEN = 15, DRAW_MS = 300;
const unseen = (op) => !!op && Number(op) < 0.05;
let pages = 0;
function page(opts = {}) {
  const o = { table: TABLE, store: new Map(), fails: [], gone: [], startMs: 700, lateMs: 0, netMs: 0, moveBefore: false, flight: null, len: LEN, langs: ['en', 'fr'], seed: ++pages, ...opts };
  let now = 0, seq = 0;
  const timers = new Map();
  const setT = (fn, ms) => { const id = ++seq; timers.set(id, { id, fn, due: now + Math.max(0, Number(ms) || 0) }); return id; };
  const clearT = (id) => { timers.delete(id); };
  const paints = [], frames = [], html = [], sent = [];

  function node(tag, attrs, parent) {
    const L = {};
    const style = {};
    String(attrs.style || '').split(';').forEach((p) => { const i = p.indexOf(':'); if (i > 0) style[p.slice(0, i).trim()] = p.slice(i + 1).trim(); });
    const n = {
      tagName: tag.toUpperCase(), attrs, style, kids: [], inSight: [], parentNode: parent || null, root: false, off: false,
      get isConnected() { return !n.off && (n.root || !!(n.parentNode && n.parentNode.isConnected)); },
      set isConnected(v) { n.off = !v; },
      getAttribute: (k) => (Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null),
      setAttribute: (k, v) => { attrs[k] = String(v); },
      closest: (sel) => { const a = /^\[([\w-]+)\]$/.exec(sel); for (let x = n; a && x; x = x.parentNode) if (x.getAttribute(a[1]) !== null) return x; return null; },
      querySelector: (sel) => n.kids.find((x) => sel.split(',').some((s) => { const a = /\[([\w-]+)\]$/.exec(s.trim()); return a && x.getAttribute(a[1]) !== null; })) || null,
      classList: { add() {}, remove() {}, contains: () => false },
      addEventListener: (ev, fn) => { (L[ev] = L[ev] || []).push(fn); },
      fire: (ev) => (L[ev] || []).slice().forEach((fn) => fn({ type: ev })),
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 840, height: 620 }),
      remove() { if (n.parentNode) n.parentNode.kids = n.parentNode.kids.filter((k) => k !== n); n.parentNode = null; },
      get firstChild() { return n.kids[0] || null; },
      // a frame put in another place loads again (no moveBefore)
      appendChild(c) { if (c.parentNode) c.remove(); c.parentNode = n; n.kids.push(c); [c, ...c.kids].forEach((x) => { if (x.plays && x.isConnected) load(x); }); return c; },
      removeChild(c) { c.remove(); return c; },
      insertBefore(c, ref) { const i = n.kids.indexOf(ref); c.parentNode = n; n.kids.splice(i < 0 ? n.kids.length : i, 0, c); return c; }
    };
    if (tag === 'iframe') {
      n.src = attrs.src;
      // what is up in the player when the frame comes in sight, or while it is
      let op = style.opacity, drawnFrom = 0;
      Object.defineProperty(style, 'opacity', { get: () => op, set: (v) => {
        const was = op; op = v;
        if (was === '0' && v !== '0') drawnFrom = now;
        if (!unseen(was) || unseen(v) || !n.up) return;
        if (now - drawnFrom < DRAW_MS) n.sees(n.openedAt);
        n.sees(n.up());
      } });
      n.sees = (id) => {
        if (unseen(op) || !id || !n.isConnected) return;
        if (n.closest('[data-ad-fading]')) n.copySeen = true;
        if (n.inSight[n.inSight.length - 1] !== id) n.inSight.push(id);
      };
      n.contentWindow = { postMessage: (msg) => { const m = JSON.parse(msg); sent.push({ t: now, frame: n, m }); setT(() => { if (n.hear) n.hear(m); }, 0); } };
    }
    if (o.moveBefore) {
      n.moveBefore = (c, ref) => {
        if (c.parentNode) c.parentNode.kids = c.parentNode.kids.filter((k) => k !== c);
        const i = ref ? n.kids.indexOf(ref) : -1;
        c.parentNode = n; n.kids.splice(i < 0 ? n.kids.length : i, 0, c);
      };
    }
    return n;
  }

  // the player of a frame; loading the frame again starts a new one in it
  function load(frame) {
    const gen = (frame.gen = (frame.gen || 0) + 1);
    if (frame.closest('[data-ad-fading]')) frame.copied = true;
    const alive = () => frame.gen === gen && frame.isConnected;
    const u = new URL(frame.src), listId = u.searchParams.get('list');
    const gone = o.gone.includes(listId);
    const own = listId && !gone ? Object.keys(o.table[listId] || { v1xxxxxxxxx: '', v2xxxxxxxxx: '', v3xxxxxxxxx: '' }) : null;
    const one = own ? null : u.pathname.split('/').pop();
    let ids = own, orders = 0, up = own ? own[0] : one;
    const loops = u.searchParams.get('loop') === '1';
    let k = 0, t = 0, state = gone ? -1 : 3, hears = false, waits = false, tick = null;
    const id = () => (ids ? ids[k] : one);
    const say = (event, info) => {
      if (!hears || !alive()) return;
      const data = JSON.stringify({ event, info, id: 'gad', channel: 'widget' });
      setT(() => { if (alive()) P.ctx._gateAdYouTubeMessage({ origin: 'https://www.youtube.com', source: frame.contentWindow, data }); }, 0);
    };
    const place = () => ({ ...(o.tellsNoList ? {} : { playlist: ids }), playlistIndex: ids ? k : -1, videoData: { video_id: up, isLive: false } });
    const tells = (st) => { state = st; say('infoDelivery', { currentTime: t, duration: o.len, playerState: st, ...place() }); say('onStateChange', st); };
    frame.up = () => up;
    frame.openedAt = up;
    const step = () => {
      tick = null;
      if (!alive()) return;
      t += 1;
      const p = frame.plays[frame.plays.length - 1];
      p.to = t;
      if (!unseen(frame.style.opacity)) p.seen += 1;
      if (t < o.len) { say('infoDelivery', { currentTime: t }); tick = setT(step, S); return; }
      p.ended = now;
      if (ids && (k < ids.length - 1 || loops)) {
        k = (k + 1) % ids.length; t = 0; state = -1;
        say('infoDelivery', { currentTime: 0, duration: 0, playerState: -1, ...place() });
        say('onStateChange', -1);
        setT(() => { if (alive()) play(); }, 400);
        return;
      }
      state = 0;
      say('infoDelivery', { currentTime: t, duration: o.len, playerState: 0, ...place() });
      say('onStateChange', 0);
    };
    const play = () => {
      if (gone) return;
      if (tick) clearT(tick);
      up = id();
      frame.sees(up);
      if (o.fails.includes(id())) { state = -1; say('infoDelivery', { playerState: -1, ...place() }); say('onError', 150); return; }
      state = 1;
      frame.plays.push({ id: id(), from: t, to: t, seen: 0, at: now, copy: !!frame.closest('[data-ad-fading]') });
      say('infoDelivery', { currentTime: t, duration: o.len, playerState: 1, ...place() });
      say('onStateChange', 1);
      tick = setT(step, S);
    };
    frame.hear = (m) => {
      if (!alive()) return;
      const late = typeof o.lateMs === 'function' ? o.lateMs(now) : o.lateMs;
      if (m.event === 'listening' && !hears && late && !m.late && !waits) { waits = true; setT(() => frame.hear({ ...m, late: true }), late); }
      if (m.event === 'listening' && waits && !m.late) return;
      if (m.event === 'listening' && !hears) {
        hears = true;
        say('initialDelivery', { currentTime: t, duration: gone ? 0 : o.len, playerState: state, ...place() });
        if (gone || o.fails.includes(id())) say('onError', 150);
      }
      if (m.func === 'playVideoAt' || (m.func === 'loadPlaylist' && !Array.isArray(m.args[0]))) {
        // the place it goes to first, with the video it had; the one there as it plays
        if (tick) clearT(tick);
        k = m.func === 'playVideoAt' ? m.args[0] : m.args[0].index; t = 0; const go = ++orders;
        tells(-1);
        setT(() => { if (alive() && orders === go) play(); }, 500);
      }
      if (m.func === 'loadPlaylist' && Array.isArray(m.args[0]) && !o.takesNoOrder) {
        const turn = ++orders, still = () => alive() && orders === turn, net = typeof o.netMs === 'function' ? o.netMs(now) : o.netMs;
        ids = m.args[0].slice(); k = 0;
        say('infoDelivery', { currentTime: t, duration: o.len, playerState: state, ...place() });
        if (turn === 1) {
          setT(() => { if (!still()) return; ids = own; k = Math.max(0, own.indexOf(m.args[0][0])); t = 0; tells(-1); setT(() => { if (still()) play(); }, 400); }, 130 + net);
        } else {
          setT(() => { if (still()) tells(1); }, 120 + net);   // the one it had, a last time
          setT(() => { if (!still()) return; if (tick) clearT(tick); up = id(); t = 0; frame.sees(up); tells(-1); }, 250 + net);
          for (let ms = S; ms < o.startMs; ms += S) setT(() => { if (still()) tells(3); }, ms);
          setT(() => { if (still()) play(); }, o.startMs + net);
        }
      }
      if (m.func === 'seekTo') t = m.args[0];
    };
    setT(() => { if (alive()) { frame.fire('load'); frame.sees(up); setT(() => { if (alive() && !orders) play(); }, 200); } }, LOAD_MS);
  }

  const body = node('body', {}), column = node('div', {}, body), carousel = node('div', { id: 'gateAdCarousel' }, column);
  body.root = true; body.kids.push(column); column.kids.push(carousel);
  carousel.children = []; carousel.offsetWidth = 0;
  Object.defineProperty(carousel, 'innerHTML', {
    set(h) {
      carousel.kids.forEach((x) => { x.parentNode = null; });
      carousel.kids = [];
      html.push(h);
      const re = /<(iframe|img|div)((?:\s+[\w-]+(?:="[^"]*")?)*)\s*\/?>/g;
      let m;
      while ((m = re.exec(h))) {
        const attrs = {};
        m[2].replace(/([\w-]+)(?:="([^"]*)")?/g, (_, a, v) => { attrs[a] = v === undefined ? '' : v; return ''; });
        carousel.kids.push(node(m[1], attrs, carousel));
      }
      const f = carousel.kids.find((x) => x.tagName === 'IFRAME');
      const img = carousel.kids.find((x) => x.tagName === 'IMG');
      paints.push({ t: now, frame: f || null, what: f ? 'video' : img ? img.attrs.src.replace(/^.*\//, '') : 'other' });
      if (f) { f.plays = []; f.paintedOpacity = f.style.opacity || ''; frames.push(f); load(f); }
    }
  });
  carousel.contains = (n) => carousel.kids.includes(n);
  const ctx = {
    console, JSON, Math: mathFrom(o.seed), Array, Object, String, Number, parseInt, isFinite, encodeURIComponent, URL, URLSearchParams,
    Date: { now: () => now }, setTimeout: setT, clearTimeout: clearT, clearInterval: clearT, requestAnimationFrame: (fn) => setT(fn, 16),
    getComputedStyle: () => ({ position: 'relative' }),
    localStorage: {
      getItem: (k) => { if (o.noStorage) throw new Error('storage is off'); return o.store.has(k) ? o.store.get(k) : null; },
      setItem: (k, v) => { if (o.noStorage) throw new Error('storage is off'); o.store.set(k, String(v)); }
    },
    location: { search: '', origin: 'https://fids.orionconnected.com' },
    document: {
      body,
      getElementById: (id) => (id === 'gateAdCarousel' ? carousel : id === 'gadPark' ? body.kids.find((x) => x.attrs.id === 'gadPark') || null : null),
      querySelector: () => null,
      // the copy of the slide before, dissolving over the panel, is in the page too
      querySelectorAll: (sel) => (/iframe/.test(sel) ? column.kids.flatMap((x) => x.kids).concat(body.kids.flatMap((x) => (x === column ? [] : x.kids))).filter((x) => x.tagName === 'IFRAME') : []),
      createElement: (tag) => { const n = node(tag, {}); Object.defineProperty(n, 'id', { set(v) { n.attrs.id = v; }, get() { return n.attrs.id; } }); return n; }
    },
    getGateAds: () => [], _setGateStaticAdArt: () => {}, _bigCraftTeardown: () => {}, _adVisibleRect: () => null, _adBackdropHtml: () => '',
    _adTechFrameHtml: () => '', _adGlobeBackdrop: () => '', _preloadGateAdMediaForSlide: () => {}, _fidsMediaApplyPending: () => false, subScreenVal: '4'
  };
  ctx.window = ctx; ctx.self = ctx; ctx.top = ctx;
  ctx._gateIata = o.home || HOME; ctx._gateCurrentFlight = o.flight; ctx.FIDS_AD_CITY_VIDEOS = o.table; ctx.FIDS_AD_LIST_LANG = LANGS;
  ctx._boardLangPair = () => o.langs;
  if (o.noTable) { delete ctx.FIDS_AD_CITY_VIDEOS; delete ctx.FIDS_AD_LIST_LANG; }
  vm.createContext(ctx);
  vm.runInContext(CODE, ctx, { filename: 'fids-core.js (the ad deck)' });
  // the deck: the slides of this airline, and the last step of _buildGateAdSlideList
  let deck = [];
  const built = () => ctx._gateAdCityTogether(deck);
  ctx._buildGateAdSlideList = built;
  ctx._getGateAdTotalSlots = () => Math.max(1, built().length);
  ctx._getGateAdSlideAt = (i) => { const d = built(); return d[((i % d.length) + d.length) % d.length] || null; };

  const P = {
    ctx, carousel, frames, html, sent, store: o.store, load,
    get now() { return now; },
    deck(items) { deck = items.map((item) => ({ type: 'custom', item, fit: 'cover' })); return P; },
    start() { P.repaint(0); ctx._restartGateAdsTimer(); return P; },
    repaint(i) { ctx._gateAdAuthChange = true; ctx.renderGateAd(i); ctx._gateAdAuthChange = false; return P; },
    runTo(T) {
      for (;;) {
        let next = null;
        for (const t of timers.values()) if (t.due <= T && (!next || t.due < next.due || (t.due === next.due && t.id < next.id))) next = t;
        if (!next) break;
        timers.delete(next.id); now = next.due; next.fn();
      }
      now = T;
      return P;
    },
    // a board rebuild: the ad panel out of the page and back in it
    rebuild() { const kept = P.ctx._gateAdKeepVideo(carousel), up = carousel.parentNode; up.removeChild(carousel); up.appendChild(carousel); P.ctx._gateAdPutVideoBack(kept); return P; },
    // to the paint of the n-th video turn (counted from 1), and a moment into it
    toTurn(n, into = 0) { for (let i = 0; i < 4000 && frames.length < n; i++) P.runTo(now + S); assert.ok(frames.length >= n, 'video turn ' + n + ' came'); return P.runTo(Math.max(now, paints.find((p) => p.frame === frames[n - 1]).t + into)); },
    book: (ytId) => JSON.parse(o.store.get('fids_ad_list_at') || '{}')[HOME + '-4|' + ytId] || {},
    // every slide shown so far, in short
    shown: () => paints.map((p) => (p.frame ? short(P.turns()[frames.indexOf(p.frame)]) : p.what.replace('.png', ''))),
    // the video turns, in short: city <video> or list <EN or FR> from its place
    turns() {
      return frames.map((f) => {
        const p = paints.findIndex((x) => x.frame === f);
        const u = new URL(f.src), listId = u.searchParams.get('list');
        return {
          kind: listId ? 'list' : 'city', of: listId || f.getAttribute('data-gad-city'), video: listId ? '' : u.pathname.split('/').pop(),
          at: f.getAttribute('data-gad-at'), seen: f.plays.filter((x) => x.seen && !x.copy).map((x) => x.id), plays: f.plays.filter((x) => !x.copy), inSight: f.inSight,
          f, from: paints[p].t, to: paints[p + 1] ? paints[p + 1].t : null
        };
      });
    },
    kinds(n) { const out = P.turns().map((t) => (t.kind === 'city' ? 'city ' : 'list ') + (t.of === EN ? 'EN' : t.of === FR ? 'FR' : t.of === PORTER ? 'PD' : t.of)); return n ? out.slice(0, n) : out; }
  };
  return P;
}
const pure = (() => { const c = { window: {}, Math: mathFrom(7), Object, Array, String, console, localStorage: { getItem: () => null, setItem: () => {} } }; vm.createContext(c); vm.runInContext([topFn('_flightLegs'), topFn('_gateAdListId'), topFn('_gateAdListKey'), topFn('_gateAdListBookNow'), topFn('_gateAdListKeep'), 'Date = { now: function () { return 1; } };',
  ...['FIDS_AD_LIST_STORE', 'FIDS_AD_MIX_MIN', '_gadListBook', '_gadListMemOnly', '_gadCityState', '_gadCityPick', '_gadMixNo', '_gadHomeEndAt'].map(topVar)].concat(CITY_FNS.map(topFn)).join('\n'), c); return c; })();
const vids = (id, codes) => Array.from(pure.fidsAdCityVideos(id, codes, TABLE));
const short = (t) => (t.kind === 'city' ? 'city ' : 'list ') + (t.of === EN ? 'EN' : t.of === FR ? 'FR' : t.of === PORTER ? 'PD' : t.of) + (t.kind === 'city' ? ' ' + t.video : '');

// ── THE TABLE ──────────────────────────────────────────────────────────────
test('the table: video ids of 11, airport codes of 3, one video a city (Australia has two), the same airports in both languages', () => {
  assert.deepEqual(Object.keys(TABLE), [EN, FR, PORTER]);
  for (const [id, videos] of Object.entries(TABLE)) {
    assert.match(id, /^PL[A-Za-z0-9_-]+$/);
    const by = {};
    for (const [v, codes] of Object.entries(videos)) {
      assert.match(v, /^[A-Za-z0-9_-]{11}$/, v);
      assert.equal(typeof codes, 'string');
      for (const c of codes.split(' ')) { assert.match(c, /^[A-Z]{3}$/, v + ' ' + codes); (by[c] = by[c] || []).push(v); }
    }
    const twice = Object.keys(by).filter((c) => by[c].length > 1).sort();
    assert.deepEqual(twice, id === PORTER ? [] : ['BNE', 'MEL', 'SYD'], id + ': only Australia has two videos');
    for (const c of twice) assert.deepEqual([by[c].length, by[c]], [2, by.SYD], 'and they are the same two');
  }
  const airports = (id) => [...new Set(Object.values(TABLE[id]).join(' ').split(' '))].sort();
  assert.deepEqual(airports(EN), airports(FR), 'English and French cover the same airports');
  // video for video, they are about the same places
  assert.deepEqual(Object.values(TABLE[EN]).sort(), Object.values(TABLE[FR]).sort());
  assert.deepEqual(vids(EN, ['YYZ']), [YYZ_EN]);
  assert.deepEqual(vids(FR, ['YYZ']), [YYZ_FR]);
  assert.deepEqual(vids(PORTER, ['YQM']), ['thb5rjKQJ2Y']);
  assert.deepEqual(LANGS, { [EN]: 'en', [FR]: 'fr', [PORTER]: 'en' }, 'and the language of each list');
});

test('the pages that can show a gate load the table, at the build number, before the board script that reads it', () => {
  const tag = /var FIDS_BUILD_TAG = 'v(\d+)';/.exec(CORE)[1];
  const dir = path.join(ROOT, 'fids-current');
  const boards = fs.readdirSync(dir).filter((f) => f.endsWith('.html') && !/ \d+\.html$/.test(f) && read('fids-current', f).includes('<script src="js/fids-core.js?v='));
  assert.deepEqual(boards.sort(), ['bids.html', 'fids.html', 'gids.html', 'traffic.html'], 'every page with the board script has the gate in its screen choice');
  for (const f of boards) {
    const s = read('fids-current', f);
    assert.match(s, /<option value="gate"/, f);
    const at = s.indexOf('<script src="data/ad-city-videos.js?v=' + tag + '"></script>');
    assert.ok(at > 0 && at < s.indexOf('<script src="js/fids-core.js?v='), f);
  }
});

// ── WHICH VIDEO, WHICH TURN ────────────────────────────────────────────────
test('the airports of a flight: its destination, then its stops from the last one; none without a flight', () => {
  const codes = (cf) => Array.from(pure._gateAdCityCodes(cf));
  assert.deepEqual(codes(flight('AC1', 'YYZ')), ['YYZ']);
  assert.deepEqual(codes(flight('AC1', 'yyz')), ['YYZ'], 'upper case');
  assert.deepEqual(codes(flight('AC1', 'SFO', ['EWR', 'ORD', 'SFO'])), ['SFO', 'ORD', 'EWR']);
  assert.deepEqual(codes(flight('AC1', 'YYZ', ['YYZ'])), ['YYZ'], 'the one stop is the destination');
  assert.deepEqual(codes(null), []);
  assert.deepEqual(codes({ flight: 'AC1', _locIata: '' }), []);
  assert.deepEqual(codes({ flight: 'AC1', _locIata: 'CYYZ' }), [], 'nothing but a three-letter code');
});

test('the video of a city: the destination first, a stop only when the destination has none, nothing otherwise', () => {
  assert.deepEqual(vids(EN, ['YYZ', 'YUL']), [YYZ_EN]);
  assert.deepEqual(vids(EN, ['YTZ']), [YYZ_EN], 'the airport on the island is Toronto');
  assert.deepEqual(vids(EN, ['FRA', 'YYZ']), [YYZ_EN], 'no Frankfurt video: the stop');
  assert.deepEqual(vids(EN, ['FRA', 'YUL', 'YYZ']), ['ftbKSINl-eA'], 'the first airport of the order that has one');
  assert.deepEqual(vids(EN, ['FRA']), []);
  assert.deepEqual(vids(EN, []), []);
  assert.deepEqual(vids('PLnot-in-the-table', ['YYZ']), []);
  assert.deepEqual(vids('constructor', ['YYZ']), []);
  assert.deepEqual(vids(EN, ['SYD']), ['KmZ4jMNtCRc', 'S5J26x1hFMM'], 'Australia has two');
  assert.deepEqual(Array.from(pure.fidsAdCityVideos(EN, ['YYZ'])), [], 'no table on the page: none');
});

test('which turn comes now: a city round, an ordinary one, a city round; the city in every playlist of its round', () => {
  // a capital is a city turn; from: the playlist whose turn is the first on the flight
  const start = () => pure.fidsAdCityStart();
  const videos = (lists) => Object.fromEntries(lists.map((id) => [id, ['v' + id]]));
  const run = (lists, rounds, from = 0, st = start()) => {
    const out = [];
    for (let r = 0; r < rounds; r++) out.push(lists.map((id, i) => (r === 0 && i < from ? '-' : pure.fidsAdCityNext(st, id, lists, videos(lists)).video ? id.toUpperCase() : id)).join(''));
    return out;
  };
  assert.deepEqual(run(['a'], 5), ['A', 'a', 'A', 'a', 'A'], 'one playlist alternates');
  assert.deepEqual(run(['a', 'b'], 5), ['AB', 'ab', 'AB', 'ab', 'AB']);
  assert.deepEqual(run(['a', 'b', 'c'], 3), ['ABC', 'abc', 'ABC']);
  // a flight that comes to the gate in the middle of a round: the city at once, then a whole city round
  assert.deepEqual(run(['a', 'b'], 5, 1), ['-B', 'AB', 'ab', 'AB', 'ab']);
  // one that failed has ordinary turns, the other still gives the city
  const failed = start();
  failed.failed.a = true;
  assert.deepEqual(run(['a', 'b'], 4, 0, failed), ['aB', 'ab', 'aB', 'ab']);
  // two videos of one city take turns, one a city round, the same one in both languages
  const st = start(), two = { a: ['a1', 'a2'], b: ['b1', 'b2'] }, next = (id) => pure.fidsAdCityNext(st, id, ['a', 'b'], two).video || '-';
  assert.deepEqual([0, 1, 2, 3, 4].map(() => next('a') + ' ' + next('b')), ['a1 b1', '- -', 'a2 b2', '- -', 'a1 b1']);
  // a page that loads again after the first of two begins again at the first: the rest of the round, then an ordinary one
  const again = start(), say = (id) => { const t = pure.fidsAdCityNext(again, id, ['a', 'b'], videos(['a', 'b'])); return t.video ? t.list.toUpperCase() : id; };
  assert.deepEqual([say('a'), say('a'), say('b'), say('a'), say('b'), say('a')], ['A', 'B', 'b', 'A', 'B', 'a']);
  // a playlist without a video of the city is never counted
  const was = JSON.stringify(st);
  assert.deepEqual({ ...pure.fidsAdCityNext(st, 'c', ['a', 'b'], two) }, { video: '', list: '' });
  assert.equal(JSON.stringify(st), was);
});

// ── SIDE BY SIDE IN THE DECK ───────────────────────────────────────────────
const slideOf = (item) => ({ type: 'custom', item, fit: 'cover' });
const other = (type) => ({ type });
const nameOf = (s) => (s.item ? s.item.id : s.type);

test('the playlists of the city stand side by side, at the place of the first, English before French, French first where the board puts it first', () => {
  const at = (deck, first = 'en', codes = ['YYZ']) => Array.from(pure.fidsAdCityTogether(deck, codes, first, TABLE, LANGS));
  const en = slideOf(acEn()), fr = slideOf(acFr()), map = other('bigcraft'), wx = other('wxcard'), hotel = other('ad'), pic = slideOf(picture('p1'));
  const deck = [en, map, hotel, fr, wx, pic];
  assert.deepEqual(at(deck).map(nameOf), ['ac-en', 'ac-fr', 'bigcraft', 'ad', 'wxcard', 'p1']);
  assert.deepEqual(at(deck, 'fr').map(nameOf), ['ac-fr', 'ac-en', 'bigcraft', 'ad', 'wxcard', 'p1']);
  assert.deepEqual(at(deck, 'es').map(nameOf).slice(0, 2), ['ac-en', 'ac-fr'], 'any other language first: English, then French');
  assert.deepEqual(at([map, fr, pic, en]).map(nameOf), ['bigcraft', 'ac-en', 'ac-fr', 'p1'], 'the place of the first, whichever it is');
  assert.deepEqual(deck.map(nameOf), ['ac-en', 'bigcraft', 'ad', 'ac-fr', 'wxcard', 'p1'], 'the deck it was given is not changed');
  // the same slides, the same answer every time
  assert.deepEqual(at(deck), at(deck));
  assert.deepEqual(new Set(at(deck)), new Set(deck));
  assert.deepEqual(at(at(deck)), at(deck), 'and done again it changes nothing');
  // a short deck has each ad twice in a pass: two pairs, each in its own place
  assert.deepEqual(at([en, map, fr, hotel, en, fr, wx]).map(nameOf), ['ac-en', 'ac-fr', 'bigcraft', 'ad', 'ac-en', 'ac-fr', 'wxcard']);
  // without two such playlists it is the very deck it was
  const same = (d, codes) => assert.equal(pure.fidsAdCityTogether(d, codes, 'en', TABLE, LANGS), d);
  same(deck, ['FRA']); same(deck, []); same([en, map, pic], ['YYZ']); same([en, map, slideOf(list('x', 'PLother')), wx], ['YYZ']); same([], ['YYZ']);
  same([slideOf({ ...acEn(), ytType: 'video', ytId: YYZ_EN }), map, fr], ['YYZ']);
  same([en, map, en], ['YYZ']);
});

// the real builder, with two hotels, the map, the weather, a picture and a hotel list
function builder(o = {}) {
  const at = CORE.indexOf('\nfunction _buildGateAdSlideList(');
  const build = CORE.slice(at + 1, CORE.indexOf('\n}\n', at) + 2);
  const items = o.items || [acEn(), acFr()];
  const hotels = [1, 2, 3].map((n) => ({ isAccorHotel: true, n }));
  const ctx = {
    console, Math, location: { search: '', origin: 'https://fids.orionconnected.com' }, URLSearchParams,
    document: { documentElement: { classList: { contains: (c) => !!o.stream && c === 'fids-stream' } } },
    getGateAds: () => hotels, _gateCardsDue: () => o.cards || {}, _gateCardsLive: () => null, _welcomeCardData: () => ({}),
    _map3dFlightCtx: () => ({}), TOMORROW_WX: { YYZ: { current: { temp: 1 } }, FRA: { current: { temp: 1 } } }, _wxFetchDaily: () => {},
    HotelListCard: { due: () => true },
    _gateIata: o.home || HOME, _gateCurrentAirline: 'AC', _gateCurrentFlight: o.flight === undefined ? flight('AC123', 'YYZ') : o.flight, _gateAccorPass: o.pass || 0,
    FIDS_AD_CITY_VIDEOS: TABLE, FIDS_AD_LIST_LANG: LANGS, _boardLangPair: () => o.langs || ['en', 'fr'],
    FIDS_MEDIA: {
      getAssignedVideosForAirline: () => items.map((item) => ({ item, mode: o.mode || 'rotate', primaryId: o.main || null })),
      getAssignedImagesForAirline: () => (o.pictures || ['p1']).map((id) => ({ item: picture(id), mode: 'rotate', primaryId: null }))
    }
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  const fns = ['fidsAdSlotPlan', 'fidsAdForFlight', 'fidsAdFlightCodes', 'fidsAdLoops', 'fidsAdYouTubeSrc', '_flightLegs', '_gateAdListId', '_gateAdIsList', '_gateAdCityCodes', 'fidsAdCityVideos', 'fidsAdAwayTable', '_gateAdHome', '_gateAdCityTable', 'fidsAdCityTogether'];
  vm.runInContext([...fns.map(topFn), o.without ? '' : topFn('_gateAdCityTogether'), build].join('\n'), ctx);
  return () => Array.from(ctx._buildGateAdSlideList());
}
const word = (s) => (s.data && s.data.isAccorHotel ? 'hotel' + s.data.n : nameOf(s));

test('the real deck: the pair together after every splice, the same at every build, no slide lost or shown twice in two whole rounds', () => {
  const build = builder(), plain = builder({ without: true });
  // three of the list, then a hotel, twice round: each of them twice a pass
  assert.deepEqual(plain().map(word), ['ac-en', 'bigcraft', 'ac-fr', 'wxcard', 'p1', 'hotel1', 'ac-en', 'ac-fr', 'p1', 'hotel2', 'hotellist']);
  assert.deepEqual(build().map(word), ['ac-en', 'ac-fr', 'bigcraft', 'wxcard', 'p1', 'hotel1', 'ac-en', 'ac-fr', 'p1', 'hotel2', 'hotellist']);
  assert.deepEqual(builder({ langs: ['fr', 'en'] })().map(word).slice(0, 3), ['ac-fr', 'ac-en', 'bigcraft']);
  for (const o of [{}, { langs: ['fr', 'en'] }, { pictures: [] }, { pictures: ['p1', 'p2', 'p3', 'p4'] }, { cards: { ovcard: true, docscard: true, closecard: true } }, { items: [acFr(), list('x', 'PLother'), acEn()] }]) {
    const made = builder(o), was = builder({ ...o, without: true });
    // two whole rounds as the rotation takes them: the deck built again at every turn, the index one further on
    const walk = (b) => { const out = []; for (let i = 0, turn = 0; turn < 2 * b().length; turn++) { out.push(word(b()[i])); i = (i + 1) % b().length; } return out; };
    const a = walk(made), z = walk(was);
    assert.equal(a.length, z.length);
    assert.deepEqual(a.slice().sort(), z.slice().sort(), 'the same slides as without it, as many times');
    assert.deepEqual(a.slice(0, a.length / 2), a.slice(a.length / 2), 'the second round is the first');
    assert.deepEqual(made().map(word), made().map(word));
    const pair = (o.langs || ['en'])[0] === 'fr' ? ['ac-fr', 'ac-en'] : ['ac-en', 'ac-fr'];
    a.forEach((w, i) => { if (w === pair[0]) assert.equal(a[(i + 1) % a.length], pair[1], 'the other right after it, every time'); });
  }
  // no flight, a city without a video, one playlist, the lists that hold the centre: the deck it was
  for (const o of [{ flight: null }, { flight: flight('AC872', 'FRA') }, { items: [acEn()] }, { items: [acEn(), acFr()], mode: 'single', main: 'ac-fr' }, { cards: { sbcard: true } }]) {
    assert.deepEqual(builder(o)().map(word), builder({ ...o, without: true })().map(word));
  }
  assert.deepEqual(builder({ cards: { sbcard: true } })().map(word), ['sbcard']);
});

test('the stream plays no videos: with a flight to Toronto its deck has no playlist to start with the city', () => {
  assert.ok(builder()().some((s) => s.item && s.item.ytType === 'playlist'));
  const deck = builder({ stream: true })();
  assert.ok(!deck.some((s) => s.item && s.item.type === 'video'));
  assert.deepEqual(deck.map(word), builder({ stream: true, without: true })().map(word));
});

// ── ON THE GATE ────────────────────────────────────────────────────────────
const bothDeck = () => [acEn(), picture('map'), acFr(), picture('promo')];
// an ordinary turn: whole videos of the playlist, never the city, nothing else in sight
function ordinary(t, listId, out, msg = '') {
  assert.equal(t.kind, 'list', msg); assert.equal(t.of, listId, msg);
  const ids = Object.keys(TABLE[listId]);
  assert.equal(t.seen.length, 2, msg + 'two videos of 15 s in a turn of 22 s');
  t.seen.forEach((v) => assert.ok(ids.includes(v) && !out.includes(v), msg + v));
  assert.deepEqual(t.inSight, t.seen, msg + 'no other video in sight, not for a moment');
  assert.ok(!t.f.copySeen, msg + 'nor in the copy that dissolves');
  t.plays.filter((x) => x.seen).forEach((x) => assert.deepEqual([x.from, x.to, x.seen], [0, LEN, LEN], msg + 'each whole'));
}

test('a flight to Toronto: the city in English, right after it in French, each whole, once; then an ordinary round at random; then the city again', () => {
  const P = page({ flight: flight('AC123', 'YYZ') }).deck(bothDeck()).start().toTurn(9);
  assert.deepEqual(P.shown().slice(0, 13), ['city EN ' + YYZ_EN, 'city FR ' + YYZ_FR, 'map', 'promo', 'list EN', 'list FR', 'map', 'promo', 'city EN ' + YYZ_EN, 'city FR ' + YYZ_FR, 'map', 'promo', 'list EN']);
  const t = P.turns();
  for (const c of [t[0], t[1], t[4], t[5]]) {
    assert.deepEqual(c.plays.map((x) => [x.id, x.from, x.to, x.seen]), [[c.video, 0, LEN, LEN]], 'played once, from its start to its end, in sight');
    assert.deepEqual(c.inSight, [c.video]);
    assert.ok(c.f.copied && !c.f.copySeen, 'the copy that dissolves over the next slide loads again: out of sight');
    assert.ok(c.to - c.plays[0].ended <= 20, 'the turn ends as the video ends');
    assert.ok(c.to - c.from < 22 * S, 'before the 22 s of a turn: nothing plays after it');
  }
  assert.equal(t[0].to, t[1].from, 'the French one is the next slide');
  ordinary(t[2], EN, [YYZ_EN]); ordinary(t[3], FR, [YYZ_FR]);
  ordinary(t[6], EN, [YYZ_EN]); ordinary(t[7], FR, [YYZ_FR]);
  assert.equal(new Set([...t[2].seen, ...t[6].seen]).size, 4, 'and other videos the next time');
  // the address of a city turn: that one video by itself, played once, heard by the deck
  const f = P.frames[0], u = new URL(f.src);
  assert.equal(u.origin + u.pathname, 'https://www.youtube.com/embed/' + YYZ_EN);
  assert.deepEqual(Object.fromEntries(u.searchParams), { autoplay: '1', mute: '1', controls: '0', modestbranding: '1', playsinline: '1', rel: '0', enablejsapi: '1', origin: 'https://fids.orionconnected.com' });
  assert.equal(f.getAttribute('data-gad-end'), '1');
  assert.equal(f.getAttribute('data-gad-list'), null, 'no place in a playlist to keep');
  assert.equal(f.paintedOpacity, '0', 'out of sight until it plays (v24277)');
  assert.ok(!P.sent.some((s) => s.frame === f && /playVideoAt|loadPlaylist/.test(s.m.func)), 'and it is never asked to move');
});

test('a board that puts French first: the city in French, then in English; the language of a board that has neither first: English first', () => {
  const kinds = (langs) => page({ langs, flight: flight('AC123', 'YYZ') }).deck(bothDeck()).start().toTurn(5).shown().slice(0, 6);
  assert.deepEqual(kinds(['fr', 'en']), ['city FR ' + YYZ_FR, 'city EN ' + YYZ_EN, 'map', 'promo', 'list FR', 'list EN']);
  assert.deepEqual(kinds(['es', 'en']).slice(0, 2), ['city EN ' + YYZ_EN, 'city FR ' + YYZ_FR]);
  // the board puts French first at the airports of Quebec, and only there
  const BS = {};
  vm.runInNewContext(read('fids-current', 'js', 'board-strings.js'), { window: BS, self: BS, globalThis: BS, console });
  assert.equal(BS.BoardStrings.pairLangs(BS.BoardStrings.defaultLangs('YUL'), 'YUL')[0], 'fr');
  assert.equal(BS.BoardStrings.pairLangs(BS.BoardStrings.defaultLangs('YQM'), 'YQM')[0], 'en');
  assert.match(topFn('_boardLangPair'), /BoardStrings\.pairLangs\(langs\)/);
});

test('the address of an ordinary turn is the playlist as before; its player is given the order of the turn, out of sight until it plays it', () => {
  const P = page({ flight: flight('AC123', 'YYZ') }).deck(bothDeck()).start().toTurn(3, 10 * S);
  const f = P.frames[2], had = page({ noTable: true }).deck(bothDeck()).start().frames[0];
  assert.equal(f.src, had.src, 'byte for byte');
  assert.equal(f.paintedOpacity, '0');
  assert.equal(f.style.opacity, '');
  const orders = P.sent.filter((s) => s.frame === f && s.m.func === 'loadPlaylist').map((s) => s.m.args);
  assert.equal(orders.length, 2, 'the player goes back to its own list once: told again at once, and no more');
  assert.deepEqual(orders[0], orders[1]);
  const [ids, index, second] = orders[0];
  assert.deepEqual([index, second], [0, 0]);
  assert.ok(ids.length >= 60 && !ids.includes(YYZ_EN));
  const others = Object.keys(TABLE[EN]).length - 1;
  assert.equal(new Set(ids.slice(0, others)).size, others, 'the others, each once, before any comes again');
  assert.ok(ids.every((v, i) => v !== ids[i + 1]));
  assert.deepEqual(P.turns()[2].seen[0], ids[0]);
});

test('a city video longer than the time of a turn, or with a time of its own, is still whole', () => {
  let P = page({ flight: flight('AC123', 'YYZ'), len: 47 }).deck([acEn(), picture('promo')]).start().toTurn(2);
  assert.deepEqual(P.turns()[0].plays.map((x) => [x.id, x.to]), [[YYZ_EN, 47]]);
  P = page({ flight: flight('AC123', 'YYZ') }).deck([acEn({ playback: { duration: 6 } }), picture('promo')]).start().toTurn(2);
  assert.deepEqual(P.turns()[0].plays.map((x) => [x.id, x.to]), [[YYZ_EN, LEN]], 'its 6 s are up in the middle: held to the end');
  P = page({ flight: flight('AC123', 'YYZ') }).deck([acEn({ playback: { duration: 60 } }), picture('promo')]).start().toTurn(2);
  assert.deepEqual(P.turns()[0].plays.map((x) => [x.id, x.to]), [[YYZ_EN, LEN]], 'one play, never again to fill 60 s');
  assert.ok(P.turns()[0].to < 17 * S);
});

test('one playlist with the city: its city turn, an ordinary one, its city turn', () => {
  const P = page({ flight: flight('AC123', 'YYZ') }).deck([acEn(), picture('promo')]).start().toTurn(6);
  assert.deepEqual(P.kinds(5), ['city EN', 'list EN', 'city EN', 'list EN', 'city EN']);
  [1, 3].forEach((i) => ordinary(P.turns()[i], EN, [YYZ_EN]));
  // the three Porter videos: Moncton, then the two others, one after the other
  const D = page({ flight: flight('PD2281', 'YQM') }).deck([list('pd', PORTER), picture('promo')]).start().toTurn(8);
  assert.deepEqual(D.turns().map((t) => (t.kind === 'city' ? 'city' : t.seen.length)).slice(0, 7), ['city', 2, 'city', 2, 'city', 2, 'city']);
  assert.ok(D.turns().slice(0, 7).every((t) => t.kind === 'list' ? new Set(t.seen).size === 2 && !t.seen.includes('thb5rjKQJ2Y') : t.video === 'thb5rjKQJ2Y'));
  const told = D.turns().slice(0, 7).flatMap((t) => (t.kind === 'city' ? [t.video] : t.seen));
  assert.ok(told.every((v, i) => v !== told[i + 1]), 'never the same video twice in a row: ' + told);
});

test('one ad only with the playlist as the main ad: its turns alternate', () => {
  const P = page({ flight: flight('AC123', 'YYZ') });
  const plan = Array.from(P.ctx.fidsAdSlotPlan([{ item: acEn(), mode: 'single', primaryId: 'ac-en' }, { item: acFr(), mode: 'single', primaryId: 'ac-en' }]));
  assert.deepEqual(plan.map((i) => i.id), ['ac-en']);
  P.deck(plan).start().toTurn(5);
  assert.deepEqual(P.kinds(4), ['city EN', 'list EN', 'city EN', 'list EN']);
});

test('Australia has two videos: they take turns, one a city round, and neither is in the ordinary turns', () => {
  const P = page({ flight: flight('AC33', 'SYD') }).deck(bothDeck()).start().toTurn(13);
  const two = [vids(EN, ['SYD']), vids(FR, ['SYD'])], t = P.turns();
  assert.deepEqual(t.filter((x) => x.kind === 'city').map((x) => x.video).slice(0, 6), [two[0][0], two[1][0], two[0][1], two[1][1], two[0][0], two[1][0]]);
  [2, 6, 10].forEach((i) => { ordinary(t[i], EN, two[0]); ordinary(t[i + 1], FR, two[1]); });
});

test('a stop on the way with a video, when the destination has none', () => {
  const P = page({ flight: flight('AC872', 'FRA', ['YYZ', 'FRA']) }).deck(bothDeck()).start().toTurn(5);
  assert.deepEqual(P.kinds(4), ['city EN', 'city FR', 'list EN', 'list FR']);
  assert.deepEqual(P.turns().slice(0, 2).map((t) => t.video), [YYZ_EN, YYZ_FR]);
});

// ── AT RANDOM ──────────────────────────────────────────────────────────────
// the videos seen in the ordinary turns of one playlist, over pages that load again after so many turns
function bag(listId, opts, turnsEach, want) {
  const store = new Map(), out = [], first = [];
  for (let seed = 1; out.length < want && seed < 200; seed++) {
    const P = page({ ...opts, store, seed: (opts.seed || 0) + seed }).deck(opts.deck ? opts.deck() : [list('l', listId), picture('promo')]).start();
    P.toTurn(turnsEach + 1);
    const t = P.turns().slice(0, turnsEach).filter((x) => x.kind === 'list' && x.of === listId);
    t.forEach((x) => { assert.deepEqual(x.inSight, x.seen); out.push(...x.seen); });
    first.push(t[0] && t[0].seen[0]);
  }
  return out;
}

test('ordinary turns at random: every other video once before any comes again, on this screen, over reloads', () => {
  for (const [name, opts, out] of [
    ['no flight', { flight: null }, []],
    ['a city without a video', { flight: flight('AC872', 'FRA') }, []],
    ['Toronto', { flight: flight('AC123', 'YYZ') }, [YYZ_EN]]
  ]) {
    const others = Object.keys(TABLE[EN]).filter((v) => !out.includes(v)), n = others.length;
    for (const each of [2, 3, 60]) {
      const seen = bag(EN, { ...opts, seed: each * 1000 }, each, 2 * n + 2);
      const label = name + ', a page of ' + each + ' turns: ';
      assert.deepEqual(seen.slice(0, n).sort(), others.slice().sort(), label + 'each once');
      // an odd number of videos, two a turn: the turn that empties the bag goes on with the next one
      assert.deepEqual(seen.slice(n, 2 * n).sort(), others.slice().sort(), label + 'and again');
      assert.ok(seen.every((v, i) => v !== seen[i + 1]), label + 'never twice in a row');
      assert.notDeepEqual(seen.slice(0, n), others, label + 'not in the order of the playlist');
      assert.notDeepEqual(seen.slice(0, n), seen.slice(n, 2 * n), label + 'another order each time');
    }
  }
});

test('the order is drawn by chance: every video can come first, and the order is the one of the seed', () => {
  const firsts = new Set();
  for (let seed = 1; seed <= 400; seed++) { const c = page({ seed }).ctx; firsts.add(c.fidsAdMixOrder(EN, Object.keys(TABLE[EN]), [], true)[0]); }
  assert.equal(firsts.size, Object.keys(TABLE[EN]).length);
  const order = (seed) => Array.from(page({ seed }).ctx.fidsAdMixOrder(EN, Object.keys(TABLE[EN]), [], true));
  assert.deepEqual(order(5), order(5));
  assert.notDeepEqual(order(5), order(6));
  // a playlist with the same video twice, or with nothing but videos of the city
  const c = page().ctx;
  assert.deepEqual(Array.from(c.fidsAdMixOrder(EN, ['aaaaaaaaaaa', 'bbbbbbbbbbb', 'aaaaaaaaaaa'], [], false)).sort(), ['aaaaaaaaaaa', 'bbbbbbbbbbb']);
  assert.deepEqual(Array.from(c.fidsAdMixOrder(EN, ['aaaaaaaaaaa', 'bbbbbbbbbbb'], ['aaaaaaaaaaa', 'bbbbbbbbbbb'], false)).sort(), ['aaaaaaaaaaa', 'bbbbbbbbbbb']);
});

test('a playlist that gained or lost videos: the new ones have their turn, the ones gone are forgotten', () => {
  const c = page().ctx, had = () => Array.from(c._gateAdMixHad(EN));
  const v = (n) => 'video00000' + n, all = [v(1), v(2), v(3)];
  [1, 2].forEach((n) => c.fidsAdMixSeen(EN, v(n), all, []));
  assert.deepEqual(had(), [v(1), v(2)]);
  const now = [v(2), v(3), v(4)];
  assert.deepEqual(Array.from(c.fidsAdMixOrder(EN, now, [], false)).sort(), [v(3), v(4)]);
  c.fidsAdMixSeen(EN, v(4), now, []);
  assert.deepEqual(had(), [v(2), v(4)]);
  assert.equal(c.fidsAdMixSeen(EN, v(4), now, []), false, 'the same play told again counts nothing');
  c.fidsAdMixSeen(EN, v(3), now, []);
  c.fidsAdMixSeen(EN, v(2), now, []);
  assert.deepEqual(had(), [v(2)], 'all had their turn: the next round begins');
  // one shown again before its time (a player that took no order) counts nothing twice
  c.fidsAdMixSeen(EN, v(3), now, []); c.fidsAdMixSeen(EN, v(2), now, []);
  assert.deepEqual(had(), [v(3), v(2)]);
  // a city video has had its turn too, for the flight after
  c.fidsAdMixSeen(EN, v(4), null, []);
  assert.deepEqual(had(), [v(3), v(2), v(4)]);
  assert.equal(c.fidsAdMixSeen(EN, undefined, now, []), false);
});

test('the city shown to one flight waits for the others before it comes at random to the next', () => {
  const store = new Map();
  page({ store, flight: flight('AC123', 'YYZ') }).deck([acEn()]).start().runTo(10 * S);
  assert.deepEqual(Array.from(page({ store }).ctx._gateAdMixHad(EN)), [YYZ_EN]);
  const others = Object.keys(TABLE[EN]).length - 1, turns = Math.floor(others / 2);
  const P = page({ store, flight: null }).deck([acEn()]).start().toTurn(turns + 1);
  const told = P.turns().slice(0, turns).flatMap((t) => t.seen);
  assert.equal(new Set(told).size, 2 * turns);
  assert.ok(!told.includes(YYZ_EN));
});

test('loop off: the turn ends with the last video left, as it did with the last one of the list', () => {
  const ids = Object.keys(TABLE[EN]), store = new Map([['fids_ad_list_at', JSON.stringify({ [HOME + '-4|' + EN]: { at: 0, n: 0, t: 1, seen: ids.slice(0, 51) } })]]);
  const P = page({ store }).deck([acEn({ playback: { loop: false, duration: 600 } }), picture('promo')]).start().toTurn(2);
  const t = P.turns()[0];
  assert.deepEqual(t.seen.slice().sort(), ids.slice(51).sort(), 'the three left');
  assert.ok(t.to - t.from < 50 * S);
  assert.ok(!P.sent.some((s) => s.m.func === 'setLoop'));
});

test('a player that does not tell its videos: the playlist in its order, from the place kept, as before', () => {
  const ids = Object.keys(TABLE[EN]), store = new Map([['fids_ad_list_at', JSON.stringify({ [HOME + '-4|' + EN]: { at: 4, n: 54, t: 1 } })]]);
  const P = page({ store, tellsNoList: true, flight: flight('AC123', 'YYZ') }).deck([acEn(), picture('promo')]).start().toTurn(5);
  const t = P.turns();
  assert.deepEqual(P.kinds(4), ['city EN', 'list EN', 'city EN', 'list EN']);
  assert.deepEqual([t[1].seen, t[3].seen], [[ids[4], ids[5]], [ids[6], ids[7]]]);
  assert.ok(!P.sent.some((s) => s.m.func === 'loadPlaylist'));
});

test('a player that does not take the order is asked four times, then shown where it is', () => {
  const P = page({ takesNoOrder: true }).deck([acEn(), picture('promo')]).start().runTo(8 * S);
  const f = P.frames[0];
  assert.equal(f.style.opacity, '0', 'out of sight while it is asked');
  P.runTo(14 * S);
  assert.equal(f.style.opacity, '');
  P.toTurn(2);
  const asks = P.sent.filter((s) => s.frame === f && s.m.func === 'loadPlaylist').map((s) => s.t);
  assert.equal(asks.length, 4);
  asks.slice(1).forEach((x, i) => assert.ok(x - asks[i] >= 3 * S, 'every 3 s'));
  assert.ok(P.turns()[0].seen.length >= 1, 'and its turn goes on');
  // a player that never speaks is shown after 6 s, as before
  const M = page().deck([acEn(), picture('promo')]);
  M.ctx._gateAdYouTubeMessage = () => {};
  M.start().runTo(7 * S);
  assert.equal(M.frames[0].style.opacity, '');
});

test('a frame at random is drawn before it is shown, so the video its player opened at never flashes', () => {
  const P = page().deck([acEn(), picture('promo')]).start(), f = P.frames[0], ops = [];
  for (let t = 0; t <= 4 * S; t += 10) { P.runTo(t); if (!ops.length || ops[ops.length - 1][1] !== f.style.opacity) ops.push([t, f.style.opacity]); }
  assert.deepEqual(ops.map((x) => x[1]), ['0', '0.01', '']);
  assert.ok(ops[1][0] - f.plays[0].at <= 20, 'drawn as its first video starts');
  assert.ok(ops[2][0] - ops[1][0] >= 400 && ops[2][0] - ops[1][0] <= 420);
  assert.deepEqual(f.inSight, [f._gadQueue[0]]);
  // out of sight again in between (it is taken by the copy that dissolves): it stays so
  const Q = page().deck([acEn(), picture('promo')]).start(), g = Q.frames[0];
  while (g.style.opacity !== '0.01') Q.runTo(Q.now + 10);
  g.style.opacity = '0';
  Q.runTo(Q.now + 2 * S);
  assert.equal(g.style.opacity, '0');
  // a playlist that is not in the table comes in sight as it did
  const W = page({ store: new Map([['fids_ad_list_at', JSON.stringify({ [HOME + '-4|PLanother-airline-list']: { at: 1, n: 3, t: 1 } })]]) }).deck([list('other', 'PLanother-airline-list')]).start(), h = W.frames[0], had = [];
  for (let t = 0; t <= 4 * S; t += 10) { W.runTo(t); if (had[had.length - 1] !== h.style.opacity) had.push(h.style.opacity); }
  assert.deepEqual(had, ['0', '0.01', ''], 'drawn first as well (v24277)');
});

test('a slow link: a player at the first video of its order is left to load it, never asked again', () => {
  const ids = Object.keys(TABLE[EN]), firstLeft = () => new Map([['fids_ad_list_at', JSON.stringify({ [HOME + '-4|' + EN]: { at: 0, n: 0, t: 1, seen: ids.slice(1) } })]]);
  // the last one: only the first video of the playlist is left, so the first order is at it before the player goes back to its list
  for (const [startMs, store] of [[700], [2900], [3500], [8000], [3500, firstLeft()]]) {
    const P = page({ startMs, store: store || new Map() }).deck([acEn(), picture('promo')]).start().toTurn(2);
    const t = P.turns()[0], f = t.f, label = 'starts after ' + startMs + ' ms: ';
    const orders = P.sent.filter((s) => s.frame === f && s.m.func === 'loadPlaylist');
    assert.equal(orders.length, 2, label + 'the order once, and once more as the player goes back to its list');
    assert.equal(t.plays.find((x) => x.seen).at, orders[1].t + startMs, label + 'in sight the moment it starts');
    assert.deepEqual(t.seen, orders[1].m.args[0].slice(0, startMs < 5000 ? 2 : 1), label + 'the videos the time of the turn has room for');
    assert.deepEqual(t.inSight, t.seen, label + 'and no other');
    if (store) assert.equal(t.seen[0], ids[0]);
  }
  // longer than the 12 s a silent player stays out of sight: this one says that it loads, so it
  // stays out of sight until it plays (v24277), and the video is still whole
  const P = page({ startMs: 14000 }).deck([acEn(), picture('promo')]).start().runTo(12 * S);
  const f = P.frames[0];
  assert.equal(f.style.opacity, '0');
  P.runTo(13 * S);
  assert.equal(f.style.opacity, '0');
  P.toTurn(2);
  assert.deepEqual(P.turns()[0].plays.filter((x) => x.seen).map((x) => [x.from, x.to]), [[0, LEN]]);
  assert.equal(P.sent.filter((s) => s.frame === f && s.m.func === 'loadPlaylist').length, 2);
  // one that never starts: the turn ends at its time
  const N = page({ startMs: 600 * S }).deck([acEn(), picture('promo')]).start().toTurn(2);
  assert.ok(N.turns()[0].to >= 22 * S && N.turns()[0].to < 22.1 * S, 'ended after ' + N.turns()[0].to);
});

// ── A NEW FLIGHT ───────────────────────────────────────────────────────────
test('a new flight starts with a city round; one that comes between the two languages has the city at once, then a whole round', () => {
  const YUL_EN = 'ftbKSINl-eA', YUL_FR = 'm4JzH5FdIl4';
  const P = page({ flight: flight('AC123', 'YYZ') }).deck(bothDeck()).start();
  P.toTurn(1, 5 * S);
  // the gate turns to the next flight while the Toronto video plays: it plays on, and a repaint leaves it
  P.ctx._gateCurrentFlight = flight('AC7', 'YUL', [], 1e12 + 3600000);
  P.ctx.renderGateAd(0);
  assert.equal(P.frames.length, 1, 'the video up is not cut');
  P.toTurn(5);
  assert.deepEqual(P.shown(), ['city EN ' + YYZ_EN, 'city FR ' + YUL_FR, 'map', 'promo', 'city EN ' + YUL_EN, 'city FR ' + YUL_FR, 'map', 'promo', 'list EN']);
  // the printed time moves by an hour, the rows are read again: the same flight
  P.ctx._gateCurrentFlight = flight('AC7', 'YUL', [], 1e12 + 2 * 3600000);
  P.toTurn(10);
  assert.deepEqual(P.kinds(10).slice(4), ['list EN', 'list FR', 'city EN', 'city FR', 'list EN', 'list FR'], 'its rounds go on where they were');
  // the same number a day later is another flight: from the city again
  P.toTurn(12);
  P.ctx._gateCurrentFlight = flight('AC7', 'YUL', [], 1e12 + DAY + 3600000);
  P.toTurn(14);
  assert.deepEqual(P.kinds(14).slice(10), ['city EN', 'city FR', 'city EN', 'city FR']);
});

test('a panel emptied by another gate of the same airline takes the city of the new flight, not the video of the one before', () => {
  const P = page({ flight: flight('AC123', 'YYZ') }).deck([acEn()]);
  P.repaint(0);
  P.carousel.kids = [];
  P.repaint(0);
  assert.deepEqual(P.turns().map((x) => x.video), [YYZ_EN, YYZ_EN], 'the same flight: the same turn');
  P.carousel.kids = [];
  P.ctx._gateCurrentFlight = flight('AC7', 'YUL');
  P.repaint(0);
  assert.equal(P.turns()[2].video, 'ftbKSINl-eA');
});

test('a repaint inside the turn paints nothing new, city or ordinary', () => {
  const P = page({ flight: flight('AC123', 'YYZ') }).deck([acEn()]).start();
  P.runTo(5 * S); P.ctx.renderGateAd(0); P.ctx.renderGateAd(0);
  assert.equal(P.frames.length, 1);
  P.toTurn(2, 5 * S); P.ctx.renderGateAd(0); P.ctx.renderGateAd(0);
  assert.equal(P.frames.length, 2);
  P.toTurn(4);
  assert.deepEqual(P.kinds(4), ['city EN', 'list EN', 'city EN', 'list EN'], 'and counts no turn');
});

// ── THE PAGE LOADS AGAIN ───────────────────────────────────────────────────
// n visits of the same screen, each a new page of so many seconds, one browser
const CITY_STORE = 'fids_ad_city_at';
function visits(n, secs, opts, deck) {
  const out = [];
  for (let i = 0; i < n; i++) out.push(page(opts).deck(deck()).start().runTo(secs * S).turns().map(short));
  return out;
}
const CEN = 'city EN ' + YYZ_EN, CFR = 'city FR ' + YYZ_FR;

test('the round survives a reload: the rest of a city round first, then an ordinary one, then the city again', () => {
  const toronto = { flight: flight('AC123', 'YYZ') };
  // gone in the middle of the English one: the French one is next, in the place of the first
  assert.deepEqual(visits(5, 10, { store: new Map(), ...toronto }, bothDeck), [[CEN], [CFR], ['list EN'], [CEN], [CFR]]);
  // pages that stay 30 s (?rotate=fids,gids): both begin, the round has been
  assert.deepEqual(visits(4, 30, { store: new Map(), ...toronto }, bothDeck), [[CEN, CFR], ['list EN'], [CEN, CFR], ['list EN']]);
  // pages that stay for both
  assert.deepEqual(visits(3, 70, { store: new Map(), ...toronto }, bothDeck).map((t) => t.slice(0, 2)), [[CEN, CFR], ['list EN', 'list FR'], [CEN, CFR]]);
  // in the rest of the round the frame is that of the French playlist, so its failure is the French one
  const store = new Map(), o = { store, ...toronto, fails: [YYZ_FR] };
  page(o).deck(bothDeck()).start().runTo(10 * S);
  const P = page(o).deck(bothDeck()).start().runTo(5 * S);
  assert.deepEqual(P.frames[0].getAttribute('data-gad-city'), FR);
  assert.deepEqual(JSON.parse(store.get(CITY_STORE))[HOME + '-4|'].failed, { [FR]: true });
});

test('a page that loads again for another flight, on another gate or half a day later starts with the city', () => {
  const store = new Map(), first = (opts, gate) => {
    const P = page({ store, ...opts }).deck([acEn(), picture('promo')]);
    if (gate) P.ctx.subScreenVal = gate;
    return short(P.start().runTo(10 * S).turns()[0]);
  };
  const toronto = { flight: flight('AC123', 'YYZ') };
  assert.equal(first(toronto), CEN);
  assert.equal(first(toronto, '5'), CEN, 'gate 5 has its own count');
  assert.equal(first(toronto), 'list EN', 'and gate 4 goes on from its own');
  assert.equal(first({ flight: flight('AC7', 'YUL') }), 'city EN ftbKSINl-eA', 'the next flight');
  assert.equal(first({ flight: flight('AC7', 'YUL', [], 1e12 + DAY) }), 'city EN ftbKSINl-eA', 'the same number a day later');
  const set = (change) => { const b = JSON.parse(store.get(CITY_STORE)); change(b[HOME + '-4|']); store.set(CITY_STORE, JSON.stringify(b)); };
  const next = { flight: flight('AC7', 'YUL', [], 1e12 + DAY) };
  set((e) => { e.t = -DAY; });
  assert.equal(first(next), 'city EN ftbKSINl-eA', 'what was kept a day ago is not read');
  assert.equal(first(next), 'list EN');
});

test('a page that goes away before the video of its turn begins has counted nothing', () => {
  const store = new Map(), o = { store, flight: flight('AC123', 'YYZ') };
  page(o).deck(bothDeck()).start().runTo(600);
  assert.equal(store.has(CITY_STORE), false);
  assert.equal(short(page(o).deck(bothDeck()).start().runTo(10 * S).turns()[0]), CEN);
  // the boot of a gate screen can draw another gate first: that one is not counted either
  const P = page({ store: new Map(), flight: flight('AC7', 'YUL') }).deck(bothDeck());
  P.repaint(0); P.carousel.kids = []; P.ctx._gateCurrentFlight = flight('AC123', 'YYZ');
  P.repaint(0); P.carousel.kids = []; P.ctx._gateCurrentFlight = flight('AC7', 'YUL');
  P.repaint(0);
  assert.equal(P.turns().pop().video, 'ftbKSINl-eA');
});

test('one page that goes from gate to gate and back goes on with the turns of each', () => {
  const P = page({ flight: flight('AC123', 'YYZ') }).deck([acEn(), picture('promo')]).start().toTurn(1, 5 * S);
  const show = (gate, fl) => {
    P.ctx.subScreenVal = gate; P.ctx._gateCurrentFlight = fl; P.carousel.kids.forEach((k) => { k.isConnected = false; }); P.carousel.kids = [];
    P.repaint(0); P.runTo(P.now + 5 * S);
    return short(P.turns().pop());
  };
  assert.equal(show('5', flight('AC7', 'YUL')), 'city EN ftbKSINl-eA');
  assert.equal(show('4', flight('AC123', 'YYZ')), 'list EN');
  assert.equal(show('5', flight('AC7', 'YUL')), 'list EN');
  assert.equal(show('4', flight('AC123', 'YYZ')), CEN);
});

test('a browser that keeps nothing, or something damaged: the turns of one page are as they were', () => {
  const want = ['city EN', 'city FR', 'list EN', 'list FR', 'city EN'];
  const P = page({ noStorage: true, flight: flight('AC123', 'YYZ') }).deck(bothDeck()).start().toTurn(60);
  assert.deepEqual(P.kinds(5), want);
  const en = P.turns().filter((t) => t.kind === 'list' && t.of === EN).slice(0, 13).flatMap((t) => t.seen);
  assert.equal(new Set(en).size, 26, 'no video a second time, kept in the page alone');
  // full: what is there is read, nothing more is written
  const full = page({ flight: flight('AC123', 'YYZ') }).deck(bothDeck());
  full.ctx.localStorage.setItem = () => { throw new Error('full'); };
  full.start().toTurn(8);
  assert.deepEqual(full.kinds(5), want);
  const t = full.turns().filter((x) => x.kind === 'list' && x.of === EN).slice(0, 2).flatMap((x) => x.seen);
  assert.equal(new Set(t).size, 4);
  for (const bad of ['"x"', '[]', '{', JSON.stringify({ [HOME + '-4|']: 7 }), JSON.stringify({ [HOME + '-4|']: { t: 0 } }),
    JSON.stringify({ [HOME + '-4|']: { flight: { no: 'AC123', dest: 'YYZ', at: 1e12 }, t: 0, round: -3, city: 'x', place: null, whole: 4, failed: 'yes' } })]) {
    const B = page({ store: new Map([[CITY_STORE, bad]]), flight: flight('AC123', 'YYZ') }).deck(bothDeck()).start().toTurn(6);
    assert.deepEqual(B.kinds(5), want, bad);
  }
  for (const seen of ['x', 7, { a: 1 }, ['" onload="x', 5, null, YYZ_EN], [[YYZ_EN]]]) {
    const B = page({ store: new Map([['fids_ad_list_at', JSON.stringify({ [HOME + '-4|' + EN]: { at: 'x', n: -1, t: 1, seen } })]]) }).deck([acEn()]).start().toTurn(3);
    B.turns().slice(0, 2).forEach((x) => assert.equal(x.seen.length, 2, JSON.stringify(seen)));
    assert.ok(!B.html.some((h) => /onload/.test(h)), 'nothing of it reaches the page');
  }
});

test('at most 40 gates are kept, and nothing is kept where the city has no part', () => {
  const many = {};
  for (let i = 0; i < 45; i++) many['YYZ-' + i + '|'] = { flight: { no: 'AC1', dest: 'YUL', at: 1 }, t: -100 + i };
  const store = new Map([[CITY_STORE, JSON.stringify(many)]]);
  page({ store, flight: flight('AC123', 'YYZ') }).deck(bothDeck()).start().runTo(5 * S);
  const left = Object.keys(JSON.parse(store.get(CITY_STORE)));
  assert.equal(left.length, 40);
  assert.ok(left.includes(HOME + '-4|') && !left.includes('YYZ-5|') && left.includes('YYZ-6|'), 'the oldest go first');
  for (const fl of [null, flight('AC872', 'FRA')]) assert.equal(page({ flight: fl }).deck(bothDeck()).start().toTurn(3).store.has(CITY_STORE), false);
  // a flight with a city, then one without: what was kept is left as it was
  const P = page({ flight: flight('AC123', 'YYZ') }).deck([acEn()]).start().toTurn(1, 5 * S), was = P.store.get(CITY_STORE);
  assert.ok(was);
  P.ctx._gateCurrentFlight = flight('AC872', 'FRA');
  P.toTurn(3, 5 * S);
  assert.deepEqual(P.kinds(3), ['city EN', 'list EN', 'list EN']);
  assert.equal(P.store.get(CITY_STORE), was);
});

// ── NOTHING TO DO: AS BEFORE ───────────────────────────────────────────────
test('a playlist that is not in the table, or no table: painted as before, to the letter, and played in its order', () => {
  const seen = (opts, deck) => { const P = page(opts).deck(deck()).start().toTurn(5); return { html: P.html, sent: P.sent.map((s) => [s.t, s.m]), plays: P.turns().map((t) => t.seen) }; };
  const foreign = () => [list('other', 'PLanother-airline-list'), picture('promo')];
  const ac = () => [acEn(), acFr(), picture('promo')];
  const embed = (id) => '<iframe src="https://www.youtube.com/embed/videoseries?list=' + id + '&autoplay=1&mute=1&controls=0&modestbranding=1&playsinline=1&rel=0&loop=1&enablejsapi=1&origin=https%3A%2F%2Ffids.orionconnected.com"'
    + ' data-gad-video="1" data-gad-list="' + id + '" data-gad-at="0" style="position:absolute;inset:0;width:100%;height:100%;border:0;pointer-events:none;opacity:0;" allow="autoplay; encrypted-media" allowfullscreen></iframe>';
  const before = seen({ noTable: true, flight: flight('AC123', 'YYZ') }, ac);
  assert.equal(before.html[0], embed(EN));
  assert.deepEqual(before.plays[0], Object.keys(TABLE[EN]).slice(0, 2));
  assert.deepEqual(before.plays[2], Object.keys(TABLE[EN]).slice(2, 4), 'on from its place');
  for (const fl of [null, flight('AC123', 'YYZ'), flight('AC872', 'FRA')]) {
    const got = seen({ flight: fl }, foreign);
    assert.equal(got.html[0], embed('PLanother-airline-list'));
    assert.deepEqual(got, seen({ noTable: true, flight: fl }, foreign), 'a playlist that is not in the table');
    assert.deepEqual(got.plays.slice(0, 2), [['v1xxxxxxxxx', 'v2xxxxxxxxx'], ['v3xxxxxxxxx', 'v1xxxxxxxxx']]);
  }
  // beside the Air Canada ones too
  const P = page({ flight: flight('AC123', 'YYZ') }).deck([acEn(), list('other', 'PLanother-airline-list'), acFr()]).start().toTurn(7);
  assert.deepEqual(P.kinds(6), ['city EN', 'city FR', 'list PLanother-airline-list', 'list EN', 'list FR', 'list PLanother-airline-list']);
  assert.deepEqual([P.turns()[2], P.turns()[5]].map((t) => [t.at, t.seen[0]]), [['0', 'v1xxxxxxxxx'], ['2', 'v3xxxxxxxxx']]);
  // a library video and a picture are never touched
  const single = () => [{ id: 'yt1', type: 'video', source: 'youtube', ytType: 'video', ytId: YYZ_EN }, picture('promo')];
  assert.deepEqual(seen({ flight: flight('AC123', 'YYZ') }, single), seen({ noTable: true }, single));
});

test('a gate without a flight, and a flight to a city without a video: the two playlists where they were, at random', () => {
  for (const fl of [null, flight('AC872', 'FRA'), { flight: 'AC1' }]) {
    const P = page({ flight: fl }).deck(bothDeck()).start().toTurn(5);
    assert.deepEqual(P.shown().slice(0, 7), ['list EN', 'map', 'list FR', 'promo', 'list EN', 'map', 'list FR']);
    P.turns().slice(0, 4).forEach((t) => ordinary(t, t.of, []));
    assert.equal(P.frames[0].getAttribute('data-gad-mix'), '');
  }
});

// ── NEVER AT ITS OWN AIRPORT ───────────────────────────────────────────────
const MONCTON = 'thb5rjKQJ2Y', FREDERICTON = 'QoHmqoi1p0E', SAINT_JOHN = '6NRhRwUeY58';

// to a far turn, 60 turns at a time (toTurn gives up after 4000 seconds)
const farTurn = (P, n) => { for (let i = 60; i < n; i += 60) P.toTurn(i); return P.toTurn(n); };

test('a video about the airport of the gate does not play there: Moncton not in Moncton, Saint John not in Saint John, all three elsewhere', () => {
  for (const [home, out] of [['YQM', MONCTON], ['YFC', FREDERICTON], ['YSJ', SAINT_JOHN], ['YOW', '']]) {
    for (const fl of [null, flight('PD2470', 'YTZ')]) {
      const P = page({ home, flight: fl, seed: 3 }).deck([list('pd', PORTER), picture('promo')]).start().toTurn(13);
      const t = P.turns().slice(0, 12), seen = t.flatMap((x) => x.seen);
      assert.deepEqual([...new Set(seen)].sort(), [MONCTON, FREDERICTON, SAINT_JOHN].filter((v) => v !== out).sort(), home);
      t.forEach((x) => { assert.equal(x.kind, 'list', home); assert.deepEqual(x.inSight, x.seen, home + ': nor in sight for a moment'); assert.ok(!x.f.copySeen, home); });
    }
  }
});

test('the city of the flight still comes first at another airport, and the airport of the gate never comes after it', () => {
  const P = page({ home: 'YSJ', flight: flight('PD1', 'YQM') }).deck([list('pd', PORTER), picture('promo')]).start().toTurn(9);
  const t = P.turns().slice(0, 8);
  assert.deepEqual(t.map((x) => x.kind), ['city', 'list', 'city', 'list', 'city', 'list', 'city', 'list']);
  t.forEach((x) => (x.kind === 'city' ? assert.equal(x.video, MONCTON) : assert.ok(x.seen.length && x.seen.every((v) => v === FREDERICTON))));
  // Air Canada from Toronto to Montreal: Montreal in both languages, and Toronto in neither, over two whole rounds of the playlists
  const A = farTurn(page({ home: 'YYZ', flight: flight('AC400', 'YUL') }).deck([acEn(), acFr()]).start(), 221), a = A.turns().slice(0, 220);
  assert.deepEqual(a.slice(0, 2).map((x) => x.video), [vids(EN, ['YUL'])[0], vids(FR, ['YUL'])[0]]);
  const seen = new Set(a.flatMap((x) => (x.kind === 'city' ? [x.video] : x.seen)));
  assert.ok(!seen.has(YYZ_EN) && !seen.has(YYZ_FR));
  assert.equal(seen.size, Object.keys(TABLE[EN]).length + Object.keys(TABLE[FR]).length - 2, 'all the others play');
});

test('a video of a whole province does not play in it: from Calgary to Edmonton no city turn, and no Alberta at random', () => {
  const alberta = [...vids(EN, ['YYC']), ...vids(FR, ['YYC'])];
  assert.equal(alberta.length, 2);
  const P = farTurn(page({ home: 'YYC', flight: flight('AC8130', 'YEG') }).deck(bothDeck()).start(), 121), t = P.turns().slice(0, 120);
  assert.deepEqual(P.shown().slice(0, 4), ['list EN', 'map', 'list FR', 'promo'], 'the deck stays as it was');
  assert.ok(t.every((x) => x.kind === 'list' && x.seen.every((v) => !alberta.includes(v))));
  assert.equal(new Set(t.flatMap((x) => x.seen)).size, Object.keys(TABLE[EN]).length * 2 - 2);
  // the same flight number to the same city from another province has it
  assert.deepEqual(page({ home: 'YYZ', flight: flight('AC8130', 'YEG') }).deck(bothDeck()).start().toTurn(3).turns().slice(0, 2).map((x) => x.video), alberta);
});

test('a player that is slow, stuck or silent never shows the airport of its own gate: its turn ends, and the others still play', () => {
  const porter = () => [list('pd', PORTER), picture('promo')];
  for (const [label, opts, plays] of [
    ['takes no order', { takesNoOrder: true }, true],
    ['tells no videos', { tellsNoList: true }, true],
    ['tells nothing and takes nothing', { tellsNoList: true, takesNoOrder: true }, true],
    ['first word after 5 s', { lateMs: 5 * S }, true],
    ['first word after 9 s', { lateMs: 9 * S }, true],
    ['first word after 20 s', { lateMs: 20 * S }, false]
  ]) {
    for (const [home, own] of [['YQM', MONCTON], ['YFC', FREDERICTON], ['YSJ', SAINT_JOHN]]) {
      const P = page({ home, seed: 5, ...opts }).deck(porter()).start().toTurn(11), t = P.turns().slice(0, 10), at = home + ', ' + label + ': ';
      t.forEach((x) => { assert.ok(!x.inSight.includes(own), at + 'in sight'); assert.ok(!x.f.copySeen, at + 'nor in the copy'); assert.ok(x.to - x.from <= 60 * S, at + 'no turn hangs'); });
      const seen = [...new Set(t.flatMap((x) => x.inSight))].sort();
      assert.deepEqual(seen, plays ? [MONCTON, FREDERICTON, SAINT_JOHN].filter((v) => v !== own).sort() : [], at + 'what plays');
    }
  }
  // a player that never speaks: out of sight, and the turn ends after 12 s
  const M = page({ home: 'YQM' }).deck(porter());
  M.ctx._gateAdYouTubeMessage = () => {};
  M.start().toTurn(2);
  assert.deepEqual(M.turns()[0].inSight, []);
  assert.ok(M.turns()[0].to >= 12 * S && M.turns()[0].to <= 13 * S, 'ended after ' + M.turns()[0].to);
  // at an airport without a video of its own it is shown after 6 s, as before
  const N = page({ home: 'YOW' }).deck(porter());
  N.ctx._gateAdYouTubeMessage = () => {};
  N.start().runTo(7 * S);
  assert.equal(N.frames[0].style.opacity, '');
});

test('a board rebuild while the player is slow does not end the turn before its time', () => {
  const P = page({ home: 'YQM', lateMs: 5 * S }).deck([list('pd', PORTER), picture('promo')]).start().runTo(11 * S), f = P.frames[0];
  P.load(f);
  P.runTo(13 * S);
  assert.ok(!f._gadDone, 'the clock of the first load is not the one of the second');
});

test('a playlist that shrinks: nothing left but the airport of the gate and the city of the flight, and only the first', () => {
  const two = { [PORTER]: { [MONCTON]: 'YQM', [FREDERICTON]: 'YFC' } }, one = { [PORTER]: { [MONCTON]: 'YQM' } };
  const P = page({ home: 'YQM', table: two, flight: flight('PD1', 'YFC') }).deck([list('pd', PORTER), picture('promo')]).start().toTurn(7);
  P.turns().slice(0, 6).forEach((t) => assert.deepEqual(t.inSight, [FREDERICTON], t.kind));
  const Q = page({ home: 'YQM', table: one }).deck([list('pd', PORTER), picture('promo')]).start().toTurn(4);
  Q.turns().slice(0, 3).forEach((t) => { assert.deepEqual(t.inSight, []); assert.ok(t.to - t.from <= 13 * S); });
});

test('a player that takes no order plays the playlist on in its order, from its third turn: not the same two videos at every turn', () => {
  const P = page({ takesNoOrder: true }).deck([acEn(), picture('promo')]).start().toTurn(7), ids = Object.keys(TABLE[EN]), t = P.turns().slice(0, 6);
  const on = t.slice(2).flatMap((x) => x.seen), from = ids.indexOf(on[0]);
  assert.ok(from > 0, 'on from the place kept');
  assert.deepEqual(on, ids.slice(from, from + 8));
  const asked = P.frames.map((f) => P.sent.filter((s) => s.frame === f && s.m.func === 'loadPlaylist' && Array.isArray(s.m.args[0])).length);
  assert.deepEqual(asked.slice(0, 2), [4, 4]);
  assert.ok(asked.slice(2).every((x) => x === 0), 'asked for no order in the next hour: ' + asked);
  // and it does not start with the city of the flight, which has turns of its own
  const spot = ids.indexOf(YYZ_EN), store = new Map([['fids_ad_list_at', JSON.stringify({ [HOME + '-4|' + EN]: { at: spot, n: 54, t: 1 } })]]);
  const C = page({ takesNoOrder: true, store, flight: flight('AC123', 'YYZ') }).deck([acEn(), picture('promo')]);
  C.ctx._gateAdMixVain(EN, 1); C.ctx._gateAdMixVain(EN, 1);
  C.start().toTurn(3);
  assert.deepEqual(C.kinds(2), ['city EN', 'list EN']);
  assert.equal(C.turns()[1].seen[0], ids[spot + 1]);
});

test('one slow turn changes nothing after it: the others at random again, at any airport', () => {
  // the orders of the first turn take 4 s to land, or its first word comes late
  for (const [label, opts] of [['orders', { netMs: (now) => (now < 14 * S ? 4 * S : 0) }], ['first word', { lateMs: (now) => (now < 5 * S ? 11.5 * S : 0) }]]) {
    const P = page({ home: 'YQM', ...opts }).deck([list('pd', PORTER), picture('promo')]).start().toTurn(13), t = P.turns().slice(1, 12);
    t.forEach((x, i) => { assert.ok(x.inSight.length, label + ', Porter at Moncton: turn ' + (i + 2) + ' shows a video'); assert.ok(!x.inSight.includes(MONCTON)); });
    const A = page({ flight: flight('AC1', 'YYZ'), netMs: (now) => (now < 110 * S ? 4 * S : 0) }).deck([acEn(), acFr(), picture('promo')]).start().toTurn(30), ids = Object.keys(TABLE[EN]);
    const late = A.turns().filter((x) => x.from > 130 * S && x.kind === 'list' && x.of === EN).flatMap((x) => x.seen.slice(1).map((v, i) => ids.indexOf(v) - ids.indexOf(x.seen[i])));
    assert.ok(late.length >= 4 && late.filter((d) => d === 1).length <= late.length / 2, label + ', in order: ' + late);
    assert.ok(A.turns().filter((x) => x.kind === 'list').every((x) => !x.seen.includes(YYZ_EN) && !x.seen.includes(YYZ_FR)), 'the city only in its own turns');
  }
});

test('a board rebuild at any moment, or a slide taken off early, never brings the airport of the gate in sight', () => {
  for (const opts of [{}, { startMs: 8 * S }, { startMs: 14 * S }]) for (let at = 1 * S; at <= 16 * S; at += 100) {
    const P = page({ home: 'YQM', seed: 5, ...opts }).deck([list('pd', PORTER), picture('promo')]).start().runTo(at);
    if (P.frames[0].isConnected) P.rebuild();
    P.runTo(at + 14 * S);
    if (!opts.startMs && at <= 11 * S) assert.ok(P.frames[0].inSight.length || P.frames.length > 1, 'and its turn goes on, rebuilt at ' + at);
    P.frames.forEach((f) => assert.ok(!f.inSight.includes(MONCTON), 'rebuilt at ' + at + ' ' + JSON.stringify(opts)));
  }
});

test('a late player that takes no order is out of sight again as its list moves on to the airport of the gate', () => {
  for (const [home, own] of [['YFC', FREDERICTON], ['YSJ', SAINT_JOHN], ['YQM', MONCTON]]) for (const late of [4, 5, 7, 9, 10, 11]) {
    const P = page({ home, lateMs: late * S, takesNoOrder: true }).deck([list('pd', PORTER), picture('promo')]).start().runTo(240 * S);
    P.frames.forEach((f) => assert.ok(!f.inSight.includes(own), home + ', ' + late + ' s late'));
  }
});

test('a playlist by itself in the deck with only the airport of the gate left does not open one player after the other', () => {
  const P = page({ home: 'YQM', table: { [PORTER]: { [MONCTON]: 'YQM' } } }).deck([list('pd', PORTER)]).start().runTo(120 * S);
  assert.ok(P.frames.length <= 45, P.frames.length + ' frames in 2 minutes');
  P.frames.forEach((f) => assert.deepEqual(f.inSight, []));
});

test('the table of a gate: the videos about its airport are out, every playlist and every other video stays, the table itself is not touched', () => {
  const was = JSON.stringify(TABLE), away = pure.fidsAdAwayTable(TABLE, 'YQM');
  assert.deepEqual(Object.keys(away), Object.keys(TABLE));
  assert.deepEqual(Object.keys(away[PORTER]), [FREDERICTON, SAINT_JOHN]);
  for (const l of Object.keys(TABLE)) for (const v of Object.keys(TABLE[l])) assert.equal(away[l][v], TABLE[l][v].split(' ').includes('YQM') ? undefined : TABLE[l][v]);
  for (const none of ['', 'HBA']) assert.equal(JSON.stringify(pure.fidsAdAwayTable(TABLE, none)), was);
  assert.equal(JSON.stringify(pure.fidsAdAwayTable(undefined, 'YQM')), '{}', 'a page without the table');
  assert.equal(JSON.stringify(TABLE), was);
});

// ── A CITY VIDEO THAT FAILS ────────────────────────────────────────────────
test('a city video that fails ends its turn at once, its playlist has ordinary turns for the rest of the flight, and the other language still gives the city', () => {
  const P = page({ flight: flight('AC123', 'YYZ'), fails: [YYZ_EN] }).deck(bothDeck()).start();
  P.runTo(2 * S);
  assert.ok(P.turns()[0].to && P.turns()[0].to < 2 * S, 'at once, as any video that fails');
  P.toTurn(9);
  assert.deepEqual(P.kinds(8), ['city EN', 'city FR', 'list EN', 'list FR', 'list EN', 'city FR', 'list EN', 'list FR']);
  [2, 4, 6].forEach((i) => ordinary(P.turns()[i], EN, [YYZ_EN]));
  // the next flight tries its own video
  P.ctx._gateCurrentFlight = flight('AC7', 'YUL');
  P.toTurn(11);
  assert.ok(P.turns().slice(9, 11).map((t) => t.video).includes('ftbKSINl-eA'));
  // the French one fails: the English one gives the city
  const F = page({ flight: flight('AC123', 'YYZ'), fails: [YYZ_FR] }).deck(bothDeck()).start().toTurn(7);
  assert.deepEqual(F.kinds(6), ['city EN', 'city FR', 'list EN', 'list FR', 'city EN', 'list FR']);
  // one playlist: ordinary turns from then on, and a page that loads again does not try it either
  const store = new Map(), o = { store, flight: flight('AC123', 'YYZ'), fails: [YYZ_EN] };
  const v = visits(3, 30, o, () => [acEn(), picture('promo')]);
  assert.deepEqual(v.map((t) => t[0]), [CEN, 'list EN', 'list EN']);
  assert.equal(short(page({ ...o, flight: flight('AC7', 'YUL') }).deck(bothDeck()).start().runTo(5 * S).turns()[0]), 'city EN ftbKSINl-eA');
});

test('a video that fails in an ordinary turn ends the turn, and has had its turn', () => {
  const ids = Object.keys(TABLE[EN]), P = page({ seed: 3, fails: ids.slice(0, 30) }).deck([acEn(), picture('promo')]).start().toTurn(20);
  const had = P.book(EN).seen;
  assert.equal(new Set(had).size, had.length);
  assert.ok(had.filter((v) => ids.indexOf(v) < 30).length >= 5);
  P.turns().slice(0, 19).forEach((t) => assert.ok(t.to - t.from < 45 * S));
});

test('a playlist that fails as a whole (private, or gone) ends its turn at once, at any place kept', () => {
  const kept = (id) => new Map([['fids_ad_list_at', JSON.stringify({ [HOME + '-4|' + id]: { at: 4, n: 54, t: 1 } })]]);
  for (const store of [new Map(), kept(EN)]) {
    const P = page({ gone: [EN], store }).deck(bothDeck()).start().toTurn(5);
    assert.deepEqual(P.shown().slice(0, 6), ['list EN', 'map', 'list FR', 'promo', 'list EN', 'map']);
    [0, 2].forEach((i) => assert.ok(P.turns()[i].to - P.turns()[i].from < S, 'not 22 s of a black panel: ' + (P.turns()[i].to - P.turns()[i].from)));
    [1, 3].forEach((i) => ordinary(P.turns()[i], FR, []));
  }
  // its city video is a video by itself: it plays, and the ordinary turn after it ends at once
  const C = page({ gone: [EN], flight: flight('AC123', 'YYZ') }).deck(bothDeck()).start().toTurn(5);
  assert.deepEqual(C.kinds(4), ['city EN', 'city FR', 'list EN', 'list FR']);
  assert.deepEqual(C.turns()[0].seen, [YYZ_EN]);
  assert.ok(C.turns()[2].to - C.turns()[2].from < S);
  ordinary(C.turns()[3], FR, [YYZ_FR]);
  // the first video of the list alone cannot play: the videos were told, the order of the turn goes on
  const F = page({ fails: [Object.keys(TABLE[EN])[0]], seed: 4 }).deck([acEn(), picture('promo')]).start().toTurn(2);
  ordinary(F.turns()[0], EN, [Object.keys(TABLE[EN])[0]]);
  // a playlist that is not in the table: as it was, at the first place and further on
  for (const store of [() => new Map(), () => kept('PLanother-airline-list')]) {
    const turn = (noTable) => { const t = page({ noTable, gone: ['PLanother-airline-list'], store: store() }).deck([list('other', 'PLanother-airline-list'), picture('promo')]).start().toTurn(2).turns()[0]; return t.to - t.from; };
    assert.equal(turn(false), turn(true));
  }
});

// ── A BOARD REBUILD ────────────────────────────────────────────────────────
test('a board rebuild in a city turn: the frame plays on where it can be moved, else it comes back at its second', () => {
  let P = page({ moveBefore: true, flight: flight('AC123', 'YYZ') }).deck([acEn(), picture('promo')]).start();
  P.runTo(8 * S);
  const kept = P.ctx._gateAdKeepVideo(P.carousel);
  assert.equal(P.ctx._gateAdPutVideoBack(kept), true);
  P.toTurn(2);
  assert.deepEqual(P.turns()[0].plays.map((x) => [x.id, x.from, x.to]), [[YYZ_EN, 0, LEN]]);
  // no moveBefore: it loads again
  P = page({ flight: flight('AC123', 'YYZ') }).deck([acEn(), picture('promo')]).start();
  P.runTo(8 * S);
  const f = P.frames[0];
  assert.equal(P.ctx._gateAdKeepVideo(P.carousel), null);
  assert.equal(f.style.opacity, '0', 'out of sight while it loads');
  P.load(f);
  P.runTo(10 * S);
  assert.equal(f.style.opacity, '', 'back in sight');
  const seek = P.sent.find((s) => s.frame === f && s.m.func === 'seekTo');
  assert.ok(seek.m.args[0] >= 6 && seek.m.args[0] <= 8, 'at the second it was at: ' + seek.m.args[0]);
  P.toTurn(2);
  assert.deepEqual(P.kinds(2), ['city EN', 'list EN']);
});

test('a board rebuild in an ordinary turn: the same video at its second, and the same order after it', () => {
  // in the second video of the turn, with a time on screen that leaves room for a third
  const P = page({}).deck([acEn({ playback: { duration: 40 } }), picture('promo')]).start().runTo(24 * S);
  const f = P.frames[0], at = f._gadListAt, order = f._gadQueue.slice();
  assert.equal(at, 1);
  P.ctx._gateAdKeepVideo(P.carousel);
  assert.equal(f.style.opacity, '0');
  P.load(f);
  P.runTo(P.now + 3 * S);
  assert.deepEqual(f._gadQueue, order.slice(1));
  assert.equal(f.style.opacity, '');
  assert.equal(f.up(), order[1], 'back to the same video');
  assert.ok(P.sent.some((s) => s.frame === f && s.m.func === 'seekTo' && s.m.args[0] >= 4));
  P.toTurn(2);
  assert.deepEqual(P.turns()[0].inSight, order.slice(0, f.inSight.length), 'and never another one in sight');
  assert.deepEqual(P.book(EN).seen.slice(0, 2), order.slice(0, 2), 'counted once');
});

// ── THE WIRING ─────────────────────────────────────────────────────────────
test('nothing is asked of a server, the deck takes the step last, and the new comments carry no apostrophes', () => {
  const code = CITY_FNS.map(topFn).join('\n');
  assert.doesNotMatch(code, /fetch\(|XMLHttpRequest|FIDS_API_BASE|sendBeacon/);
  // the browser keeps the rounds through two functions; the turns at random through the book of the playlists
  assert.deepEqual(CITY_FNS.filter((f) => /localStorage/.test(topFn(f))), ['_gateAdCityBook', 'fidsAdCityKeep']);
  const at = CORE.indexOf('\nfunction _buildGateAdSlideList('), build = CORE.slice(at, CORE.indexOf('\n}\n', at));
  assert.match(build, /return \(typeof _gateAdCityTogether === 'function'\) \? _gateAdCityTogether\(deck\) : deck;$/);
  assert.ok(!/data-gad-skip|fidsAdIsCityTurn/.test(CORE), 'what it replaces is gone');
  const a = CORE.indexOf('// v24275 — THE CITY OF THE FLIGHT FIRST.');
  const b = CORE.indexOf('\nfunction _gateAdListenSrc(', a);
  assert.ok(a > 0 && b > a);
  const notes = CORE.slice(a, b).split('\n').concat(['renderGateAd', '_gateAdYouTubeMessage', '_gateAdWatchEnd', '_gateAdKeepVideo'].flatMap((f) => topFn(f).split('\n').filter((l) => /v24275|random/i.test(l))))
    .filter((l) => /^\s*(\/\/|\*|\/\*\*)/.test(l)).join('\n');
  assert.doesNotMatch(notes, /'/);
});
