'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// A GATE SCREEN FOR THE TESTS OF ITS VIDEOS (v24277), used by
// gate-video-clean-picture.test.js and gate-videos-now-and-then.test.js.
//
// The shipped deck code of fids-core.js (the painter, the rotation timer, the
// listener of the player messages, the playlists, the city of the flight, the
// video breaks), nothing of it left out or changed, on a fake clock, in a page
// with one panel and a YouTube player that does what the real one was seen to
// do on 20 Dec 2026, at the size of the gate panel:
//   - for WORDS_MS from the moment a video begins it shows the title, the
//     buttons and More videos, by the clock, whatever the speed of the video,
//   - a video with captions shows them once its captions have come in, until it
//     is told to take them off; the next video has them again,
//   - at its end it shows its poster, with the button to play it again,
//   - a playlist goes on to its next video by itself; a video by itself with
//     loop=1 starts again,
//   - it tells where it is four times a second, and each state as it comes,
//   - on a poor line (stall) it stops to load and goes on, again and again.
// The board can leave the screen and come back, as in rotate.html (hide, show):
// its deck and its videos run on meanwhile, and nobody sees them.
// frame.sights is what a passenger saw of all that: it must stay empty.
// ═══════════════════════════════════════════════════════════════════════════

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const CORE = read('fids-current', 'js', 'fids-core.js');
const fromTable = (name) => { const w = {}; vm.runInNewContext(read('fids-current', 'data', 'ad-city-videos.js'), { window: w }); return JSON.parse(JSON.stringify(w[name])); };
const TABLE = fromTable('FIDS_AD_CITY_VIDEOS'), LANGS = fromTable('FIDS_AD_LIST_LANG');
const EN = 'PL361KjVt-YbLqNnKC78j1NsK4JZtIMsCw', FR = 'PL361KjVt-YbJ9rU7cwcvSj-LJ2oRfFZmP', PORTER = 'PL4KCaIm0vYQCW56pJR5o60lJA_gJJfLhO';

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
// a stretch of the file, from one line to the function after it
const stretch = (from, to) => { const a = CORE.indexOf(from), b = CORE.indexOf(to, a); assert.ok(a > 0 && b > a, from + ' .. ' + to); return CORE.slice(a, b); };
const CODE = [
  stretch('\nvar _gateAdTimer = null;', '\nvar _gateAdRetimeNow = null;'), 'var _gateAdRetimeNow = null;',
  ['_GATE_CARD_TYPES', '_GATE_CARD_DWELL_MS', 'GATE_ADS'].map(topVar).join('\n'),
  topFn('_flightLegs'), topFn('_getGateAdDwellMs'), topFn('renderGateAd'), topFn('_firstRealAdIndex'),
  // everything of the videos, as one piece: the choices, the listener, the playlists, the city, the clean picture, the holds
  stretch('\nvar FIDS_AD_SECONDS_MIN = 3;', '\nfunction _buildGateAdSlideList('),
  // the video breaks
  stretch('\nvar FIDS_VIDEO_USUAL = 15;', '\nfunction _preloadGateAdMediaForSlide('), topFn('_preloadGateAdMediaForSlide'),
  topFn('_restartGateAdsTimer')
].join('\n');

const S = 1000, MIN = 60 * S, T0 = Date.UTC(2026, 11, 20, 12);
const WORDS_MS = 3900, LOAD_MS = 600;
const list = (id, ytId, extra = {}) => ({ id, type: 'video', category: 'ads', source: 'youtube', ytType: 'playlist', ytId, label: id, ...extra });
const film = (id, ytId, extra = {}) => ({ id, type: 'video', category: 'ads', source: 'youtube', ytType: 'video', ytId, label: id, ...extra });
const upload = (id, extra = {}) => ({ id, type: 'video', source: 'upload', url: 'https://x.test/' + id + '.mp4', ...extra });
const picture = (id, extra = {}) => ({ id, type: 'image', source: 'upload', url: 'https://x.test/' + id + '.png', ...extra });
const flight = (no, dest, stops, at = T0) => ({ flight: no, _locIata: dest, _sortTs: at, _stops: (stops || []).map((iata) => ({ iata })) });
const rng = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

let pages = 0;
/**
 * every: the setting of the airport (undefined: a record that has none; null: not read yet).
 * store: what the browser keeps, handed from page to page; storage: 'off' throws, 'full' takes nothing more.
 * at: the clock of the page as it opens.
 */
function page(opts = {}) {
  const o = { table: TABLE, home: 'HBA', gate: '4', airline: 'AC', store: new Map(), storage: 'on', flight: null, len: 15, lens: {}, fails: [], gone: [], dead: false, silent: false, captions: true,
    startMs: 700, lists: {}, every: 'always', at: T0, langs: ['en', 'fr'], seed: ++pages, map: false, wx: false, stops: null, isLive: false, moveBefore: false, stall: null, hidden: false, real: false, ...opts };
  let now = o.at, seq = 0;
  const timers = new Map();
  const setT = (fn, ms) => { const id = ++seq; timers.set(id, { id, fn, due: now + Math.max(0, Number(ms) || 0) }); return id; };
  const clearT = (id) => { timers.delete(id); };
  const paints = [], frames = [], sent = [], html = [];

  function node(tag, attrs, parent) {
    const L = {}, style = {};
    String(attrs.style || '').split(';').forEach((p) => { const i = p.indexOf(':'); if (i > 0) style[p.slice(0, i).trim()] = p.slice(i + 1).trim(); });
    const n = {
      tagName: tag.toUpperCase(), attrs, style, kids: [], parentNode: parent || null, root: false,
      get isConnected() { return n.root || !!(n.parentNode && n.parentNode.isConnected); },
      getAttribute: (k) => (Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null),
      setAttribute: (k, v) => { attrs[k] = String(v); },
      closest: (sel) => { const a = /^\[([\w-]+)\]$/.exec(sel); for (let x = n; a && x; x = x.parentNode) if (x.getAttribute(a[1]) !== null) return x; return null; },
      querySelector: (sel) => n.kids.find((x) => sel.split(',').some((s) => { const a = /^(\w+)?\[([\w-]+)\]$/.exec(s.trim()); return a && (!a[1] || x.tagName === a[1].toUpperCase()) && x.getAttribute(a[2]) !== null; })) || null,
      classList: { add() {}, remove() {}, contains: () => false },
      addEventListener: (ev, fn) => { (L[ev] = L[ev] || []).push(fn); }, removeEventListener() {},
      fire: (ev) => (L[ev] || []).slice().forEach((fn) => fn({ type: ev })),
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 842, height: 849 }),
      remove() { if (n.parentNode) n.parentNode.kids = n.parentNode.kids.filter((k) => k !== n); n.parentNode = null; },
      get firstChild() { return n.kids[0] || null; },
      appendChild(c) { if (c.parentNode) c.remove(); c.parentNode = n; n.kids.push(c); [c, ...c.kids].forEach((x) => { if (x.plays && x.tagName === 'IFRAME' && x.isConnected) load(x); }); return c; },
      removeChild(c) { c.remove(); return c; },
      insertBefore(c, ref) { const i = n.kids.indexOf(ref); c.parentNode = n; n.kids.splice(i < 0 ? n.kids.length : i, 0, c); return c; }
    };
    if (o.moveBefore) n.moveBefore = (c, ref) => { if (c.parentNode) c.parentNode.kids = c.parentNode.kids.filter((k) => k !== c); const i = ref ? n.kids.indexOf(ref) : -1; c.parentNode = n; n.kids.splice(i < 0 ? n.kids.length : i, 0, c); };
    if (tag === 'iframe') {
      let src = attrs.src, op = style.opacity;
      Object.defineProperty(n, 'src', { get: () => src, set: (v) => { src = v; n.srcs.push(v); if (n.isConnected) load(n); } });
      Object.defineProperty(style, 'opacity', { get: () => op, set: (v) => { op = v; if (n.look) n.look(); } });
      n.srcs = [src]; n.plays = []; n.sights = []; n.look = null;
      n.contentWindow = { postMessage: (msg, to) => { const m = JSON.parse(msg); sent.push({ t: now, frame: n, m, to }); setT(() => { if (n.hear) n.hear(m); }, 1); } };
    }
    if (tag === 'video') { n.loop = attrs.loop !== undefined; n.paused = false; n.ended = false; n.currentTime = 0; n.duration = NaN; n.plays = []; }
    return n;
  }
  const wakes = [];
  const visible = (f) => f.isConnected && !o.hidden && (!f.style.opacity || Number(f.style.opacity) > 0.05);

  // ── the player of a frame; loading the frame again starts a new one in it ──
  function load(f) {
    const gen = (f.gen = (f.gen || 0) + 1), alive = () => f.gen === gen && f.isConnected;
    const u = new URL(f.src), listId = u.searchParams.get('list'), loops = u.searchParams.get('loop') === '1';
    const own = listId ? (o.gone.includes(listId) ? [] : o.lists[listId] || Object.keys(o.table[listId] || {})) : null;
    let ids = own, one = own ? null : u.pathname.split('/').pop(), k = 0, pos = 0, since = now, rate = 1, state = -1;
    let hears = false, api = false, caps = false, words = 0, poster = false, beat = null, endT = null, play = null, orders = 0;
    const id = () => (ids ? ids[k] : one), len = () => o.lens[id()] || o.len;
    const at = () => (state === 1 ? Math.min(len(), pos + (now - since) / 1000 * rate) : pos);
    const saw = (what) => { if (!f.sights.includes(what)) f.sights.push(what); };
    // what a passenger sees this moment (a moment later for what is told with a message)
    f.look = () => {
      if (!alive() || !visible(f)) return;
      if (now < words) saw('the words of YouTube, ' + id());
      if (caps && state === 1) saw('captions, ' + id());
      if (poster) saw('the poster at the end, ' + id());
      if ((state === 3 && !o.stall) || state === -1) saw('a video that has not begun, ' + id());
      if (play && play.first === null && state === 1) play.first = at();
    };
    const soon = () => setT(() => f.look && f.look(), 40);
    const say = (event, info) => { if (!hears || o.silent || !alive()) return; const data = JSON.stringify({ event, info, id: 'gad', channel: 'widget' }); setT(() => { if (alive()) ctx._gateAdYouTubeMessage({ origin: 'https://www.youtube.com', source: f.contentWindow, data }); }, 1); };
    const all = () => ({ currentTime: at(), duration: len(), playerState: state, playlist: ids, playlistIndex: ids ? k : -1, videoData: { video_id: id(), isLive: o.isLive } });
    const become = (st) => { state = st; say('infoDelivery', all()); say('onStateChange', st); soon(); };
    const still = () => { clearT(beat); clearT(endT); };
    const count = () => { still(); endT = setT(end, (len() - at()) / rate * 1000); beat = setT(function tick() { if (!alive()) return; if (play && visible(f)) { play.seen += 0.25; if (play.first === null) play.first = at(); } say('infoDelivery', { currentTime: at() }); beat = setT(tick, 250); }, 250); };
    function begin() {
      if (!alive() || o.dead) return;
      if (o.fails.includes(id()) || (ids && !ids.length)) { state = -1; say('infoDelivery', { playerState: -1, ...(ids && ids.length ? { playlist: ids, playlistIndex: k, videoData: { video_id: id() } } : {}) }); say('onError', 150); return; }
      still(); pos = 0; rate = 1; poster = false; since = now; words = now + WORDS_MS;
      caps = o.captions && !o.isLive;
      if (api) say('onApiChange', null);
      play = { id: id(), at: now, first: null, seen: 0, ended: 0, copy: !!f.closest('[data-ad-fading]') };
      f.plays.push(play);
      become(1);
      if (o.stall) pause(play, now);
      if (!o.isLive) count(); else beat = setT(function tick() { if (!alive()) return; if (visible(f)) play.seen += 0.25; say('infoDelivery', { currentTime: at(), duration: 3600 + at() }); beat = setT(tick, 250); }, 250);
    }
    // a line too slow for it: every stall.every s it stops for stall.wait s, until stall.until s after it began
    function pause(p, from) {
      const on = () => alive() && play === p && !p.ended;
      setT(() => {
        if (!on() || now - from > (o.stall.until || Infinity) * 1000) return;
        pos = at(); since = now; still(); become(3);
        setT(() => { if (!on()) return; since = now; become(1); count(); pause(p, from); }, o.stall.wait * 1000);
      }, o.stall.every * 1000);
    }
    function end() {
      if (!alive()) return;
      still(); pos = len(); play.ended = now;
      if (ids && (k < ids.length - 1 || loops)) { k = (k + 1) % ids.length; pos = 0; become(-1); setT(begin, 400); return; }
      poster = true; become(0);
      if (loops) setT(begin, 300);
    }
    f.hear = (m) => {
      if (!alive()) return;
      if (m.event === 'listening' && !hears) { hears = true; say('initialDelivery', all()); }
      if (m.func === 'addEventListener' && m.args[0] === 'onApiChange') api = true;
      if (m.func === 'unloadModule' && m.args[0] === 'captions') caps = false;
      if (m.func === 'setPlaybackRate' && !o.isLive) { pos = at(); since = now; rate = m.args[0]; if (state === 1) count(); }
      if (m.func === 'seekTo') { pos = m.args[0]; since = now; words = now + WORDS_MS; if (state === 1) { state = 3; become(3); state = 1; become(1); count(); } }
      if (m.func === 'playVideoAt' && ids) { k = m.args[0]; still(); state = -1; pos = 0; setT(begin, 300); }
      if (m.func === 'loadPlaylist' && Array.isArray(m.args[0])) { const turn = ++orders; ids = m.args[0].slice(); k = 0; still(); pos = 0; become(-1); setT(() => { if (orders === turn) begin(); }, 500); }
    };
    setT(() => { if (!alive()) return; f.fire('load'); state = 3; setT(() => { if (alive() && !orders) begin(); }, o.startMs); }, LOAD_MS);
  }
  // an uploaded video
  function roll(v) {
    if (o.dead || o.fails.includes(v.attrs.src)) return;
    v.duration = o.lens[v.attrs.src] || o.len;
    const play = { id: v.attrs.src.replace(/^.*\//, ''), at: now, seen: 0, ended: 0 };
    v.plays.push(play);
    const step = () => {
      if (!v.isConnected || v.ended) return;
      v.currentTime = Math.min(v.duration, v.currentTime + 0.25);
      if (!o.hidden && !v.closest('[data-ad-fading]')) play.seen += 0.25;
      v.fire('timeupdate');
      if (v.currentTime >= v.duration) { if (v.loop) v.currentTime = 0; else { v.ended = true; play.ended = now; v.fire('ended'); return; } }
      setT(step, 250);
    };
    setT(step, 250);
  }

  const body = node('body', {}), column = node('div', {}, body), carousel = node('div', { id: 'gateAdCarousel' }, column);
  body.root = true; body.kids.push(column); column.kids.push(carousel);
  carousel.children = []; carousel.offsetWidth = 0;
  carousel.contains = (n) => carousel.kids.includes(n);
  const paint = (what, frame) => paints.push({ t: now, what, frame: frame || null });
  Object.defineProperty(carousel, 'innerHTML', { set(h) {
    carousel.kids.forEach((x) => { x.parentNode = null; });
    carousel.kids = [];
    if (!h) return;
    html.push(h);
    const re = /<(iframe|img|video|div)((?:\s+[\w-]+(?:="[^"]*")?)*)\s*\/?>/g;
    let m;
    while ((m = re.exec(h))) {
      const attrs = {};
      m[2].replace(/([\w-]+)(?:="([^"]*)")?/g, (_, a, v) => { attrs[a] = v === undefined ? '' : v; return ''; });
      carousel.kids.push(node(m[1], attrs, carousel));
    }
    const f = carousel.kids.find((x) => x.tagName === 'IFRAME' || x.tagName === 'VIDEO'), img = carousel.kids.find((x) => x.tagName === 'IMG');
    if (f) { paint('video', f); frames.push(f); f.paintedOpacity = f.style.opacity || ''; if (f.tagName === 'IFRAME') load(f); else roll(f); } else paint(img ? img.attrs.src.replace(/^.*\/|\.png$/g, '') : (/<i>([\w ]+)<\/i>/.exec(h) || [0, 'other'])[1]);
  } });

  const M = Object.create(Math); M.random = rng(o.seed);
  const ctx = {
    console, JSON, Math: M, Array, Object, String, Number, parseInt, isFinite, Infinity, encodeURIComponent, URL, URLSearchParams,
    Date: { now: () => now }, setTimeout: setT, clearTimeout: clearT, clearInterval: clearT, requestAnimationFrame: (fn) => setT(fn, 16),
    getComputedStyle: () => ({ position: 'relative' }),
    localStorage: {
      getItem: (k) => { if (o.storage === 'off') throw new Error('storage is off'); return o.store.has(k) ? o.store.get(k) : null; },
      setItem: (k, v) => { if (o.storage !== 'on') throw new Error('storage is ' + o.storage); o.store.set(k, String(v)); }
    },
    location: { search: '', origin: 'https://fids.orionconnected.com' },
    document: {
      body, documentElement: { classList: { contains: (c) => c === 'fids-stream' && o.stream === true } },
      getElementById: (id) => (id === 'gateAdCarousel' ? carousel : id === 'gadPark' ? body.kids.find((x) => x.attrs.id === 'gadPark') || null : null),
      querySelector: () => null,
      querySelectorAll: (sel) => (/iframe/.test(sel) ? column.kids.flatMap((x) => x.kids).concat(body.kids.flatMap((x) => (x === column ? [] : x.kids))).filter((x) => x.tagName === 'IFRAME') : []),
      createElement: (tag) => { const n = node(tag, {}); Object.defineProperty(n, 'id', { set(v) { n.attrs.id = v; }, get() { return n.attrs.id; } }); return n; }
    },
    Image: function () {}, langs: ['en', 'fr'],
    getGateAds: () => [], _setGateStaticAdArt: () => {}, _bigCraftTeardown: () => {}, _adVisibleRect: () => null, _adBackdropHtml: () => '', _adTechFrameHtml: () => '', _adGlobeBackdrop: () => '',
    _fidsMediaApplyPending: () => false, _welcomeCardFit: () => {}, _renderGateCard: () => false,
    _welcomeCardData: (code) => ({ name: 'Welcome ' + code }), buildGateAdHtml: (ad) => '<i>' + ad.name + '</i>',
    // a page that draws itself, beside the ads
    _map3dFlightCtx: () => (o.map ? {} : null), _renderBigCraft: () => { carousel.innerHTML = ''; paint('map'); },
    _wxTurnDue: () => o.wx === true, _renderWxCard: (el) => { el.innerHTML = '<i>weather</i>'; return true; },
    _ocIdle: () => o.hidden, _ocAfterShow: (fn) => { wakes.push(fn); },
    _airportConfigCache: {}, _normAirportCode: (c) => String(c || '').toUpperCase(), subScreenVal: o.gate
  };
  ctx.window = ctx; ctx.self = ctx; ctx.top = ctx;
  ctx._gateIata = o.home; ctx._gateCurrentAirline = o.airline; ctx._gateCurrentFlight = o.flight; ctx.FIDS_AD_CITY_VIDEOS = o.table; ctx.FIDS_AD_LIST_LANG = LANGS;
  ctx._boardLangPair = () => o.langs;
  if (o.every !== null) ctx._airportConfigCache[o.home] = o.every === undefined ? {} : { videoEvery: o.every };
  vm.createContext(ctx);
  vm.runInContext(CODE, ctx, { filename: 'fids-core.js (the ad deck)' });
  let deck = [];
  const built = o.real ? () => ctx._buildGateAdSlideList() : () => ctx._gateAdCityTogether(deck);
  if (o.real) {
    // the deck builder of the board, with the library of the airline
    ctx.FIDS_MEDIA = { getAssignedVideosForAirline: () => deck.filter((x) => x.item && x.item.type === 'video').map((x) => ({ item: x.item })), getAssignedImagesForAirline: () => deck.filter((x) => x.item && x.item.type === 'image').map((x) => ({ item: x.item })) };
    vm.runInContext(topFn('_buildGateAdSlideList'), ctx);
  } else ctx._buildGateAdSlideList = built;
  ctx._getGateAdTotalSlots = () => Math.max(1, built().length);
  ctx._getGateAdSlideAt = (i) => { const d = built(); return d[((i % d.length) + d.length) % d.length] || null; };

  const P = {
    ctx, carousel, column, frames, sent, html, paints, store: o.store,
    get now() { return now; }, get sec() { return (now - o.at) / 1000; },
    /** library items, or the name of a page of the board: map, weather, or any ad */
    deck(...items) { deck = items.map((x) => (typeof x === 'object' ? { type: 'custom', item: x, fit: 'cover' } : x === 'map' ? { type: 'bigcraft' } : x === 'weather' ? { type: 'wxcard' } : { type: 'ad', data: { name: x } })); return P; },
    start() { P.paint(ctx._firstRealAdIndex()); ctx._restartGateAdsTimer(); return P; },
    /** an authorised paint, as the boot and a new carrier do it */
    paint(i) { ctx._gateAdIndex = i; ctx._gateAdAuthChange = true; ctx.renderGateAd(i); ctx._gateAdAuthChange = false; return P; },
    /** a repaint inside the turn: the ad lists read again, the language of the board */
    repaint() { ctx.renderGateAd(ctx._gateAdIndex); return P; },
    to(sec) {
      const T = o.at + sec * 1000;
      for (;;) {
        let next = null;
        for (const t of timers.values()) if (t.due <= T && (!next || t.due < next.due || (t.due === next.due && t.id < next.id))) next = t;
        if (!next) break;
        timers.delete(next.id); now = Math.max(now, next.due); next.fn();
      }
      now = Math.max(now, T);
      return P;
    },
    run(sec) { return P.to(P.sec + sec); },
    /** the clock of the machine set to another time; what was to come keeps its distance */
    setClock(t) { const d = t - now; for (const x of timers.values()) x.due += d; now = t; o.at += d; return P; },
    set(every) { ctx._airportConfigCache[o.home] = { videoEvery: every }; return P; },
    /** the link to YouTube is back */
    revive() { o.dead = false; return P; },
    /** the board leaves the screen, and comes back (a board that was told nothing is on screen) */
    hide() { o.hidden = true; return P; },
    show() { o.hidden = false; frames.forEach((f) => f.look && f.look()); wakes.forEach((fn) => fn()); return P; },
    to_turn(n) { for (let i = 0; i < 200000 && frames.length < n; i++) P.run(1); assert.ok(frames.length >= n, 'video turn ' + n + ' came'); return P; },
    rebuild() { const kept = ctx._gateAdKeepVideo(carousel); column.removeChild(carousel); column.appendChild(carousel); ctx._gateAdPutVideoBack(kept); return P; },
    up: () => (carousel.kids.find((x) => x.plays) ? 'video' : paints[paints.length - 1].what),
    book: () => JSON.parse(o.store.get('fids_ad_video_at') || '{}'),
    list: (ytId) => JSON.parse(o.store.get('fids_ad_list_at') || '{}')[o.home + '-' + o.gate + '|' + ytId] || {},
    /** every paint in short: what, and the second it came; a video by the item it is of */
    shown: () => paints.map((p) => (p.frame ? P.name(p.frame) : p.what)),
    name: (f) => { const id = f.tagName === 'VIDEO' ? f.attrs.src.replace(/^.*\/|\.mp4$/g, '') : f.attrs['data-gad-city'] || f.attrs['data-gad-one'] || f.attrs['data-gad-list'] || f.src.replace(/^.*\/embed\/|\?.*$/g, ''); return (f.attrs['data-gad-city'] ? 'city ' : '') + (id === EN ? 'EN' : id === FR ? 'FR' : id === PORTER ? 'PD' : /^(\d)\1{10}$/.test(id) ? 'film' + id[0] : id); },
    /** the video turns: the item, when it came, the videos played in it and how much of each was seen */
    turns: () => frames.map((f) => { const i = paints.findIndex((p) => p.frame === f); const plays = f.plays.filter((x) => !x.copy); return { name: P.name(f), f, at: (paints[i].t - o.at) / 1000, to: paints[i + 1] ? (paints[i + 1].t - o.at) / 1000 : null, ids: plays.map((x) => x.id), plays }; })
  };
  return P;
}

module.exports = { page, CORE, topFn, TABLE, LANGS, EN, FR, PORTER, S, MIN, T0, WORDS_MS, list, film, upload, picture, flight, read, assertClean(P) { P.frames.forEach((f, i) => assert.deepEqual(f.sights || [], [], 'video turn ' + (i + 1) + ', ' + P.name(f))); } };
