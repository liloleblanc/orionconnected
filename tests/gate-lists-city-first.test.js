'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// THE CITY OF THE FLIGHT FIRST (v24274).
//
// The airlines whose playlists play on the gates have one video for each city
// (Air Canada: 54 in English, 54 in French). Each turn went on through the
// playlist in its order, whatever the flight. Now a gate whose flight goes to
// a city with a video in the playlist starts with that video, then plays the
// others too: city turns and ordinary turns alternate.
//
// What is proven here:
//   - the table (data/ad-city-videos.js): ids, codes, the two Air Canada
//     playlists over the same airports, and the pages that load it,
//   - which video stands for a flight (fidsAdCityVideos, _gateAdCityCodes) and
//     which kind of turn comes now (fidsAdIsCityTurn, fidsAdCityNext),
//   - on the real deck code (the painter, the rotation timer and the listener
//     of the player messages, on a fake clock with a fake player that sends
//     what the real one was heard to send): the city video alone, once, whole,
//     and the turn ends with it; then the playlist from the place this screen
//     kept, which a city turn never moves; two playlists staggered; a new
//     flight; a video that fails; one ad only; a board rebuild,
//   - a screen whose page loads again on the same flight (a reload, or the
//     ?rotate= of the board pages, a new page every 30 s): on with the next turn,
//   - and that without a flight, a playlist in the table or a video of the
//     city, what is painted is what was painted before, to the letter.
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
const EN = 'PL361KjVt-YbLqNnKC78j1NsK4JZtIMsCw';
const FR = 'PL361KjVt-YbJ9rU7cwcvSj-LJ2oRfFZmP';
const PORTER = 'PL4KCaIm0vYQCW56pJR5o60lJA_gJJfLhO';
const YYZ_EN = 'D9kZNXBq6S8', YYZ_FR = 'W9psm0674Mg';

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
const KEEP_FNS = ['_gateAdCityBook', 'fidsAdCityKeep', '_gateAdCityKept'];
const CITY_FNS = ['fidsAdCityVideos', 'fidsAdCityStart', 'fidsAdIsCityTurn', 'fidsAdCityNext', 'fidsAdCityFailed', '_gateAdCityCodes',
  '_gateAdSameFlight', '_gateAdIsList', '_gateAdCityTurn', '_gateAdCityItem'].concat(KEEP_FNS);
const CODE = [
  DECK_VARS,
  ['FIDS_AD_SECONDS_MIN', 'FIDS_AD_SECONDS_MAX', 'FIDS_AD_VIDEO_CAP_MS', 'FIDS_AD_END_GRACE_MS', 'FIDS_AD_STALL_MS',
    'FIDS_AD_REVEAL_MS', 'FIDS_AD_LIST_STORE', '_gadListBook', '_gadListMemOnly', 'FIDS_AD_CITY_STORE', '_gadCityState', '_gadCityPick',
    '_GATE_CARD_TYPES', '_GATE_CARD_DWELL_MS', 'GATE_ADS'].map(topVar).join('\n'),
  ...['fidsAdSlotPlan', 'fidsAdSeconds', 'fidsAdLoops', 'fidsAdYouTubeSrc', '_gateAdEnded', '_gateAdWatchEnd', '_gateAdYouTubeMessage',
    '_gateAdRetime', '_gateAdOwnMs', '_gateAdListId', '_gateAdListBookNow', '_gateAdListKey', 'fidsAdListPlace', 'fidsAdListSeen',
    '_gateAdListTurnAt', '_gateAdListenSrc', '_gateAdShowFrame', '_gateAdVideoUp', '_gateAdVideoHoldMs', '_gateAdKeepVideo',
    '_gateAdPutVideoBack', '_getGateAdDwellMs', 'renderGateAd', '_restartGateAdsTimer', '_flightLegs'].concat(CITY_FNS).map(topFn)
].join('\n');

const S = 1000;
const list = (id, ytId, extra = {}) => ({ id, type: 'video', category: 'ads', source: 'youtube', ytType: 'playlist', ytId, label: id, ...extra });
const acEn = (extra) => list('ac-en', EN, extra);
const acFr = (extra) => list('ac-fr', FR, extra);
const picture = (id, extra = {}) => ({ id, type: 'image', source: 'upload', url: 'https://x.test/' + id + '.png', ...extra });
const flight = (no, dest, stops, at = 1e12) => ({ flight: no, _locIata: dest, _sortTs: at, _stops: (stops || []).map((iata) => ({ iata })) });
const DAY = 86400000;

// ── A PAGE: the carousel, a clock, and a YouTube player ─────────────────────
// The playlists hold the videos of the table, in its order, 15 s each. The
// player sends what the real one sends (heard from www.youtube.com on 19 Dec
// 2026): one message with the playlist, the place and the second, the states,
// its second as it runs; a single video is at place -1 and tells 0 at its end;
// a playlist goes on to its next video with state -1 and tells no 0.
const LOAD_MS = 500, LEN = 15;
function page(opts = {}) {
  const o = { table: TABLE, store: new Map(), fails: [], moveBefore: false, flight: null, len: LEN, ...opts };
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
      tagName: tag.toUpperCase(), attrs, style, kids: [], isConnected: true, parentNode: parent || null,
      getAttribute: (k) => (Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null),
      setAttribute: (k, v) => { attrs[k] = String(v); },
      closest: () => null,
      classList: { add() {}, remove() {}, contains: () => false },
      addEventListener: (ev, fn) => { (L[ev] = L[ev] || []).push(fn); },
      fire: (ev) => (L[ev] || []).slice().forEach((fn) => fn({ type: ev })),
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 840, height: 620 }),
      remove() { if (n.parentNode) n.parentNode.kids = n.parentNode.kids.filter((k) => k !== n); n.parentNode = null; n.isConnected = false; },
      get firstChild() { return n.kids[0] || null; },
      appendChild(c) { c.parentNode = n; c.isConnected = n.isConnected; n.kids.push(c); return c; },
      removeChild(c) { n.kids = n.kids.filter((k) => k !== c); c.parentNode = null; c.isConnected = false; return c; },
      insertBefore(c, ref) { const i = n.kids.indexOf(ref); c.parentNode = n; c.isConnected = n.isConnected; n.kids.splice(i < 0 ? n.kids.length : i, 0, c); return c; }
    };
    if (tag === 'iframe') {
      n.src = attrs.src;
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
    const alive = () => frame.gen === gen && frame.isConnected;
    const u = new URL(frame.src), listId = u.searchParams.get('list');
    const ids = listId ? Object.keys(o.table[listId] || { v1xxxxxxxxx: '', v2xxxxxxxxx: '', v3xxxxxxxxx: '' }) : null;
    const one = listId ? null : u.pathname.split('/').pop();
    const loops = u.searchParams.get('loop') === '1';
    let k = 0, t = 0, state = 3, hears = false, tick = null;
    const id = () => (ids ? ids[k] : one);
    const say = (event, info) => {
      if (!hears || !alive()) return;
      const data = JSON.stringify({ event, info, id: 'gad', channel: 'widget' });
      setT(() => { if (alive()) P.ctx._gateAdYouTubeMessage({ origin: 'https://www.youtube.com', source: frame.contentWindow, data }); }, 0);
    };
    const place = () => ({ playlist: ids, playlistIndex: ids ? k : -1, videoData: { video_id: id(), isLive: false } });
    const step = () => {
      tick = null;
      if (!alive()) return;
      t += 1;
      const p = frame.plays[frame.plays.length - 1];
      p.to = t;
      if (frame.style.opacity !== '0') p.seen += 1;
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
      if (tick) clearT(tick);
      if (o.fails.includes(id())) { state = -1; say('infoDelivery', { playerState: -1, ...place() }); say('onError', 150); return; }
      state = 1;
      frame.plays.push({ id: id(), from: t, to: t, seen: 0, at: now });
      say('infoDelivery', { currentTime: t, duration: o.len, playerState: 1, ...place() });
      say('onStateChange', 1);
      tick = setT(step, S);
    };
    frame.hear = (m) => {
      if (!alive()) return;
      if (m.event === 'listening' && !hears) {
        hears = true;
        say('initialDelivery', { currentTime: t, duration: o.len, playerState: state, ...place() });
        if (o.fails.includes(id())) say('onError', 150);
      }
      if (m.func === 'playVideoAt') { k = m.args[0]; t = 0; play(); }
      if (m.func === 'seekTo') t = m.args[0];
    };
    setT(() => { if (alive()) { frame.fire('load'); setT(() => { if (alive()) play(); }, 200); } }, LOAD_MS);
  }

  const carousel = node('div', { id: 'gateAdCarousel' });
  carousel.children = []; carousel.offsetWidth = 0;
  Object.defineProperty(carousel, 'innerHTML', {
    set(h) {
      carousel.kids.forEach((x) => { x.isConnected = false; x.parentNode = null; });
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
  carousel.querySelector = (sel) => carousel.kids.find((x) => sel.split(',').some((s) => { const a = /\[([\w-]+)\]$/.exec(s.trim()); return a && x.getAttribute(a[1]) !== null; })) || null;
  carousel.contains = (n) => carousel.kids.includes(n);
  const body = node('body', {});
  const ctx = {
    console, JSON, Math, Array, Object, String, Number, parseInt, isFinite, encodeURIComponent, URL, URLSearchParams,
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
      querySelectorAll: (sel) => (/iframe/.test(sel) ? carousel.kids.filter((x) => x.tagName === 'IFRAME') : []),
      createElement: (tag) => { const n = node(tag, {}); n.isConnected = false; Object.defineProperty(n, 'id', { set(v) { n.attrs.id = v; }, get() { return n.attrs.id; } }); return n; }
    },
    getGateAds: () => [], _setGateStaticAdArt: () => {}, _bigCraftTeardown: () => {}, _adVisibleRect: () => null, _adBackdropHtml: () => '',
    _adTechFrameHtml: () => '', _adGlobeBackdrop: () => '', _preloadGateAdMediaForSlide: () => {}, _fidsMediaApplyPending: () => false, subScreenVal: '4'
  };
  ctx.window = ctx; ctx.self = ctx; ctx.top = ctx;
  ctx._gateIata = 'YQM'; ctx._gateCurrentFlight = o.flight; ctx.FIDS_AD_CITY_VIDEOS = o.table;
  if (o.noTable) delete ctx.FIDS_AD_CITY_VIDEOS;
  vm.createContext(ctx);
  vm.runInContext(CODE, ctx, { filename: 'fids-core.js (the ad deck)' });
  let deck = [];
  ctx._buildGateAdSlideList = () => deck;
  ctx._getGateAdTotalSlots = () => Math.max(1, deck.length);
  ctx._getGateAdSlideAt = (i) => deck[((i % deck.length) + deck.length) % deck.length] || null;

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
    // to the paint of the n-th video turn (counted from 1), and a moment into it
    toTurn(n, into = 0) { for (let i = 0; i < 4000 && frames.length < n; i++) P.runTo(now + S); assert.ok(frames.length >= n, 'video turn ' + n + ' came'); return P.runTo(Math.max(now, paints.find((p) => p.frame === frames[n - 1]).t + into)); },
    book: (ytId) => { const b = JSON.parse(o.store.get('fids_ad_list_at') || '{}')['YQM-4|' + ytId]; return b ? b.at : 0; },
    // the video turns, in short: city <video> or list <EN or FR> from its place
    turns() {
      return frames.map((f) => {
        const p = paints.findIndex((x) => x.frame === f);
        const u = new URL(f.src), listId = u.searchParams.get('list');
        return {
          kind: listId ? 'list' : 'city', of: listId || f.getAttribute('data-gad-city'), video: listId ? '' : u.pathname.split('/').pop(),
          at: f.getAttribute('data-gad-at'), seen: f.plays.filter((x) => x.seen).map((x) => x.id), plays: f.plays,
          from: paints[p].t, to: paints[p + 1] ? paints[p + 1].t : null
        };
      });
    },
    kinds(n) { const out = P.turns().map((t) => (t.kind === 'city' ? 'city ' : 'list ') + (t.of === EN ? 'EN' : t.of === FR ? 'FR' : t.of === PORTER ? 'PD' : t.of)); return n ? out.slice(0, n) : out; }
  };
  return P;
}
const pure = (() => { const c = { window: {} }; vm.createContext(c); vm.runInContext([topFn('_flightLegs'), topFn('_gateAdListId'), topVar('_gadCityState'), topVar('_gadCityPick')].concat(CITY_FNS.map(topFn)).join('\n'), c); return c; })();
const vids = (id, codes) => Array.from(pure.fidsAdCityVideos(id, codes, TABLE));
const indexIn = (listId, video) => Object.keys(TABLE[listId]).indexOf(video);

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

test('which turn comes now: one playlist alternates; two or three are staggered, the city once each time round', () => {
  // a capital is a city turn; from: the playlist whose turn is the first on the flight
  const run = (lists, rounds, from = 0) => {
    const st = pure.fidsAdCityStart(), out = [];
    for (let r = 0; r < rounds; r++) out.push(lists.map((id, i) => (r === 0 && i < from ? '-' : pure.fidsAdCityNext(st, id, ['v' + id], lists).video ? id.toUpperCase() : id)).join(''));
    return out;
  };
  assert.deepEqual(run(['a'], 5), ['A', 'a', 'A', 'a', 'A']);
  assert.deepEqual(run(['a', 'b'], 5), ['Ab', 'aB', 'Ab', 'aB', 'Ab']);
  assert.deepEqual(run(['a', 'b', 'c'], 4), ['Abc', 'aBc', 'abC', 'Abc']);
  // a flight that comes to the gate in the middle of a pass: still the city once in each
  assert.deepEqual(run(['a', 'b'], 4, 1), ['-B', 'Ab', 'aB', 'Ab']);
  assert.deepEqual(run(['a', 'b', 'c'], 5, 1), ['-Bc', 'abC', 'Abc', 'aBc', 'abC']);
  assert.equal(pure.fidsAdIsCityTurn(0, 0, 0, 1), true);
  assert.equal(pure.fidsAdIsCityTurn(0, 0, 1, 1), false);
  assert.equal(pure.fidsAdIsCityTurn(1, 0, 1, 2), true);
  // two videos of one city take turns, and the ordinary turn after each knows which one it was
  const st = pure.fidsAdCityStart();
  const next = () => { const t = pure.fidsAdCityNext(st, 'a', ['one', 'two'], ['a']); return t.video || 'list after ' + t.skip; };
  assert.deepEqual([next(), next(), next(), next(), next()], ['one', 'list after one', 'two', 'list after two', 'one']);
  // a playlist without a video of the city is never counted
  const was = JSON.stringify(st);
  assert.deepEqual({ ...pure.fidsAdCityNext(st, 'b', [], ['a']) }, { video: '', skip: '' });
  assert.equal(JSON.stringify(st), was);
});

// ── ON THE GATE ────────────────────────────────────────────────────────────
test('a flight to Toronto: its video alone, once, whole, and the turn ends with it; then the playlist from its place; and again', () => {
  const store = new Map([['fids_ad_list_at', JSON.stringify({ ['YQM-4|' + EN]: { at: 4, n: 54, t: 1 } })]]);
  const P = page({ store, flight: flight('AC123', 'YYZ') }).deck([acEn(), picture('promo')]).start();
  P.runTo(10 * S);
  assert.equal(P.book(EN), 4, 'the city turn does not move the place');
  P.toTurn(5, 5 * S);
  const t = P.turns();
  assert.deepEqual(P.kinds(5), ['city EN', 'list EN', 'city EN', 'list EN', 'city EN']);
  for (const c of [t[0], t[2]]) {
    assert.equal(c.video, YYZ_EN);
    assert.deepEqual(c.plays.map((x) => [x.id, x.from, x.to, x.seen]), [[YYZ_EN, 0, LEN, LEN]], 'played once, from its start to its end, in sight');
    assert.ok(c.to - c.plays[0].ended <= 20, 'the turn ends as the video ends');
    assert.ok(c.to - c.from < 22 * S, 'before the 22 s of a turn: nothing plays after it');
  }
  const keys = Object.keys(TABLE[EN]);
  assert.equal(t[1].at, '4', 'the ordinary turn goes on from the place this screen kept');
  assert.deepEqual(t[1].seen, [keys[4], keys[5]], 'two videos of the playlist, none cut');
  assert.ok(t[1].plays.every((x) => x.to === LEN || !x.seen));
  assert.equal(t[3].at, '6', 'and the next one after those, the city turn between them aside');
  assert.deepEqual(t[3].seen, [keys[6], keys[7]]);
  // the address of a city turn: that one video by itself, played once, heard by the deck
  const f = P.frames[0], u = new URL(f.src);
  assert.equal(u.origin + u.pathname, 'https://www.youtube.com/embed/' + YYZ_EN);
  assert.deepEqual(Object.fromEntries(u.searchParams), { autoplay: '1', mute: '1', controls: '0', modestbranding: '1', playsinline: '1', rel: '0', enablejsapi: '1', origin: 'https://fids.orionconnected.com' });
  assert.equal(f.getAttribute('data-gad-end'), '1');
  assert.equal(f.getAttribute('data-gad-list'), null, 'no place in a playlist to keep');
  assert.equal(f.paintedOpacity, '', 'its player opens at it: in sight from the first moment');
  assert.ok(!P.sent.some((s) => s.frame === f && /playVideoAt|loadPlaylist/.test(s.m.func)), 'and it is never asked to move');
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

test('English and French in the deck: each pass has the city once, and both languages come round', () => {
  const P = page({ flight: flight('AC123', 'YYZ') }).deck([acEn(), acFr(), picture('promo')]).start().toTurn(9);
  assert.deepEqual(P.kinds(8), ['city EN', 'list FR', 'list EN', 'city FR', 'city EN', 'list FR', 'list EN', 'city FR']);
  const t = P.turns();
  assert.deepEqual([t[0].video, t[3].video, t[4].video], [YYZ_EN, YYZ_FR, YYZ_EN]);
  // the ordinary turns of each go on through it, two videos a turn
  assert.deepEqual([t[1], t[5]].map((x) => x.at), ['0', '2']);
  assert.deepEqual([t[2], t[6]].map((x) => x.at), ['0', '2']);
});

test('Australia has two videos: they take turns', () => {
  const P = page({ flight: flight('AC33', 'SYD') }).deck([acEn(), picture('promo')]).start().toTurn(6);
  assert.deepEqual(P.turns().filter((x) => x.kind === 'city').map((x) => x.video), ['KmZ4jMNtCRc', 'S5J26x1hFMM', 'KmZ4jMNtCRc']);
});

test('a stop on the way with a video, when the destination has none', () => {
  const P = page({ flight: flight('AC872', 'FRA', ['YYZ', 'FRA']) }).deck([acEn(), picture('promo')]).start().toTurn(3);
  assert.deepEqual(P.kinds(3), ['city EN', 'list EN', 'city EN']);
  assert.equal(P.turns()[0].video, YYZ_EN);
});

test('one ad only with the playlist as the main ad: its turns alternate', () => {
  const P = page({ flight: flight('AC123', 'YYZ') });
  const plan = Array.from(P.ctx.fidsAdSlotPlan([{ item: acEn(), mode: 'single', primaryId: 'ac-en' }, { item: acFr(), mode: 'single', primaryId: 'ac-en' }]));
  assert.deepEqual(plan.map((i) => i.id), ['ac-en']);
  P.deck(plan).start().toTurn(5);
  assert.deepEqual(P.kinds(4), ['city EN', 'list EN', 'city EN', 'list EN']);
  assert.deepEqual(P.turns().slice(0, 4).map((x) => x.at), [null, '0', null, '2']);
});

test('an ordinary turn that would start on the city video just shown starts at the one after it, and that one is never seen', () => {
  const at = indexIn(EN, YYZ_EN), keys = Object.keys(TABLE[EN]);
  let store = new Map([['fids_ad_list_at', JSON.stringify({ ['YQM-4|' + EN]: { at, n: 54, t: 1 } })]]);
  let P = page({ store, flight: flight('AC123', 'YYZ') }).deck([acEn(), picture('promo')]).start().toTurn(4);
  let t = P.turns();
  assert.deepEqual(t[1].seen, [keys[at + 1], keys[at + 2]], 'Toronto passed over');
  assert.equal(P.frames[1].paintedOpacity, '0', 'out of sight until its player is there');
  assert.equal(P.frames[1].style.opacity, '');
  assert.equal(t[3].at, String(at + 3), 'and the place goes on from there');
  // the first video of the playlist (Honolulu): its player opens at it, so the frame waits out of sight too
  P = page({ flight: flight('AC519', 'HNL') }).deck([acEn(), picture('promo')]).start().toTurn(3);
  t = P.turns();
  assert.equal(t[0].video, keys[0]);
  assert.deepEqual(t[1].seen, [keys[1], keys[2]], 'never a glimpse of the video just shown');
  // further on in the same turn it is a video of the playlist like any other
  store = new Map([['fids_ad_list_at', JSON.stringify({ ['YQM-4|' + EN]: { at: at - 1, n: 54, t: 1 } })]]);
  P = page({ store, flight: flight('AC123', 'YYZ') }).deck([acEn(), picture('promo')]).start().toTurn(3);
  assert.deepEqual(P.turns()[1].seen, [keys[at - 1], keys[at]]);
  // the other playlist did not just show it: its turn is the turn it always was
  store = new Map([['fids_ad_list_at', JSON.stringify({ ['YQM-4|' + FR]: { at: 0, n: 54, t: 1 } })]]);
  P = page({ store, flight: flight('AC519', 'HNL') }).deck([acEn(), acFr()]).start().toTurn(3);
  assert.equal(P.frames[1].getAttribute('data-gad-skip'), null);
  assert.equal(P.frames[1].paintedOpacity, '');
});

// ── A NEW FLIGHT ───────────────────────────────────────────────────────────
test('a new flight starts again with the city, at the first of the playlists whose turn comes; the same flight does not', () => {
  const P = page({ flight: flight('AC123', 'YYZ') }).deck([acEn(), acFr(), picture('promo')]).start();
  P.toTurn(1, 5 * S);
  // the gate turns to the next flight while the Toronto video plays: it plays on, and a repaint leaves it
  P.ctx._gateCurrentFlight = flight('AC7', 'YUL', [], 1e12 + 3600000);
  P.ctx.renderGateAd(0);
  assert.equal(P.frames.length, 1, 'the video up is not cut');
  P.toTurn(4);
  assert.deepEqual(P.kinds(4), ['city EN', 'city FR', 'city EN', 'list FR'], 'French first on this flight, then the city once in each pass');
  assert.deepEqual(P.turns().slice(0, 3).map((x) => x.video), [YYZ_EN, 'm4JzH5FdIl4', 'ftbKSINl-eA'], 'Montréal, in French, then in English');
  // the printed time moves by an hour, the rows are read again: the same flight
  P.ctx._gateCurrentFlight = flight('AC7', 'YUL', [], 1e12 + 2 * 3600000);
  P.toTurn(6);
  assert.deepEqual(P.kinds(6).slice(4), ['list EN', 'city FR'], 'its turns go on where they were');
  // the same number a day later is another flight
  P.ctx._gateCurrentFlight = flight('AC7', 'YUL', [], 1e12 + DAY + 3600000);
  P.toTurn(7);
  assert.deepEqual(P.kinds(7).slice(6), ['city EN']);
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
const short = (t) => (t.kind === 'city' ? 'city ' : 'list ') + (t.of === EN ? 'EN' : 'FR') + ' ' + (t.kind === 'city' ? t.video : t.at);
function visits(n, secs, opts, deck) {
  const out = [];
  for (let i = 0; i < n; i++) out.push(page(opts).deck(deck()).start().runTo(secs * S).turns());
  return out;
}
const acDeck = () => [acEn(), acFr(), picture('promo')];

test('a screen whose page changes every 30 s: the city, then the others, not the city video alone each time', () => {
  const store = new Map(), keys = Object.keys(TABLE[EN]);
  const v = visits(6, 30, { store, flight: flight('AC123', 'YYZ') }, acDeck);
  assert.deepEqual(v.map((t) => short(t[0])), ['city EN ' + YYZ_EN, 'list EN 0', 'city EN ' + YYZ_EN, 'list EN 2', 'city EN ' + YYZ_EN, 'list EN 4']);
  assert.deepEqual([v[1], v[3], v[5]].map((t) => t[0].seen), [[keys[0], keys[1]], [keys[2], keys[3]], [keys[4], keys[5]]], 'two videos of the playlist each, as before there were city videos');
  assert.deepEqual([v[0], v[2], v[4]].map((t) => short(t[1])), ['list FR 0', 'list FR 1', 'list FR 2'], 'and the French playlist after the city, from its place');
});

test('pages that stay long enough for both playlists: each visit has the city once, in English, then in French', () => {
  const v = visits(4, 55, { store: new Map(), flight: flight('AC123', 'YYZ') }, acDeck);
  assert.deepEqual(v.map((t) => t.slice(0, 2).map(short)), [
    ['city EN ' + YYZ_EN, 'list FR 0'], ['list EN 0', 'city FR ' + YYZ_FR], ['city EN ' + YYZ_EN, 'list FR 2'], ['list EN 2', 'city FR ' + YYZ_FR]]);
});

test('a reload keeps the two videos of one city in turn, and passes over the one just shown', () => {
  const at = indexIn(EN, 'KmZ4jMNtCRc'), keys = Object.keys(TABLE[EN]);
  const store = new Map([['fids_ad_list_at', JSON.stringify({ ['YQM-4|' + EN]: { at, n: 54, t: 1 } })]]);
  const v = visits(4, 30, { store, flight: flight('AC33', 'SYD') }, () => [acEn()]);
  // one playlist alone in the deck: the second turn of a visit begins within its 30 s, so it counts
  assert.deepEqual(v.map((t) => t.map(short).join(', ')), [
    'city EN KmZ4jMNtCRc, list EN ' + at, 'city EN S5J26x1hFMM, list EN ' + (at + 2), 'city EN KmZ4jMNtCRc, list EN ' + (at + 3), 'city EN S5J26x1hFMM, list EN ' + (at + 4)]);
  assert.deepEqual(v[0][1].seen, [keys[at + 1]], 'the city video just shown passed over');
  // the same with the page gone between the two turns
  const again = new Map([['fids_ad_list_at', JSON.stringify({ ['YQM-4|' + EN]: { at, n: 54, t: 1 } })]]);
  const w = visits(2, 15, { store: again, flight: flight('AC33', 'SYD') }, () => [acEn()]);
  assert.deepEqual(w.map((t) => t.map(short)), [['city EN KmZ4jMNtCRc'], ['list EN ' + at]]);
  assert.deepEqual(w[1][0].seen, [keys[at + 1]]);
});

test('a page that loads again for another flight, on another gate or half a day later starts with the city', () => {
  const store = new Map(), first = (opts, gate) => {
    const P = page({ store, ...opts }).deck(acDeck());
    if (gate) P.ctx.subScreenVal = gate;
    return short(P.start().runTo(10 * S).turns()[0]);
  };
  const toronto = { flight: flight('AC123', 'YYZ') };
  assert.equal(first(toronto), 'city EN ' + YYZ_EN);
  assert.equal(first(toronto, '5'), 'city EN ' + YYZ_EN, 'gate 5 has its own count');
  assert.equal(first(toronto), 'list EN 0', 'and gate 4 goes on from its own');
  assert.equal(first({ flight: flight('AC7', 'YUL') }), 'city EN ftbKSINl-eA', 'the next flight');
  assert.equal(first({ flight: flight('AC7', 'YUL', [], 1e12 + DAY) }), 'city EN ftbKSINl-eA', 'the same number a day later');
  const set = (change) => { const b = JSON.parse(store.get(CITY_STORE)); change(b['YQM-4|']); store.set(CITY_STORE, JSON.stringify(b)); };
  const next = { flight: flight('AC7', 'YUL', [], 1e12 + DAY) };
  set((e) => { e.t = -DAY; });
  assert.equal(first(next), 'city EN ftbKSINl-eA', 'what was kept a day ago is not read');
  assert.equal(first(next), 'list EN 1');
});

test('a page that goes away before the video of its turn begins has counted nothing', () => {
  const store = new Map(), o = { store, flight: flight('AC123', 'YYZ') };
  page(o).deck(acDeck()).start().runTo(600);
  assert.equal(store.has(CITY_STORE), false);
  assert.equal(short(page(o).deck(acDeck()).start().runTo(10 * S).turns()[0]), 'city EN ' + YYZ_EN);
  // the boot of a gate screen can draw another gate first: that one is not counted either
  const P = page({ store: new Map(), flight: flight('AC7', 'YUL') }).deck(acDeck());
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
  assert.equal(show('4', flight('AC123', 'YYZ')), 'list EN 0');
  assert.equal(show('5', flight('AC7', 'YUL')), 'list EN 0', 'from the place of gate 5');
  assert.equal(show('4', flight('AC123', 'YYZ')), 'city EN ' + YYZ_EN);
});

test('a city video that failed is not tried again by a page that loads again on the same flight', () => {
  const store = new Map(), o = { store, flight: flight('AC123', 'YYZ'), fails: [YYZ_EN] };
  const v = visits(3, 30, o, () => [acEn(), picture('promo')]);
  assert.deepEqual(v.map((t) => short(t[0])), ['city EN ' + YYZ_EN, 'list EN 1', 'list EN 3'], 'the first visit goes on to the playlist at once');
  assert.equal(short(page({ ...o, flight: flight('AC7', 'YUL') }).deck(acDeck()).start().runTo(5 * S).turns()[0]), 'city EN ftbKSINl-eA', 'the next flight tries its own');
});

test('a browser that keeps nothing, or something damaged: the turns of one page are as they were', () => {
  const want = ['city EN', 'list FR', 'list EN', 'city FR'];
  assert.deepEqual(page({ noStorage: true, flight: flight('AC123', 'YYZ') }).deck(acDeck()).start().toTurn(5).kinds(4), want);
  for (const bad of ['"x"', '[]', '{', JSON.stringify({ 'YQM-4|': 7 }), JSON.stringify({ 'YQM-4|': { t: 0 } }),
    JSON.stringify({ 'YQM-4|': { flight: { no: 'AC123', dest: 'YYZ', at: 1e12 }, t: 0, first: 'a', round: -3, place: null, shown: 4, last: { [EN]: '" onload="x' }, failed: 'yes' } })]) {
    const P = page({ store: new Map([[CITY_STORE, bad]]), flight: flight('AC123', 'YYZ') }).deck(acDeck()).start().toTurn(5);
    assert.deepEqual(P.kinds(4), want, bad);
    assert.ok(!P.html.some((h) => /onload/.test(h)), 'nothing of it reaches the page');
  }
});

test('at most 40 gates are kept, and nothing is kept where the city has no part', () => {
  const many = {};
  for (let i = 0; i < 45; i++) many['YYZ-' + i + '|'] = { flight: { no: 'AC1', dest: 'YUL', at: 1 }, t: -100 + i };
  const store = new Map([[CITY_STORE, JSON.stringify(many)]]);
  page({ store, flight: flight('AC123', 'YYZ') }).deck(acDeck()).start().runTo(5 * S);
  const left = Object.keys(JSON.parse(store.get(CITY_STORE)));
  assert.equal(left.length, 40);
  assert.ok(left.includes('YQM-4|') && !left.includes('YYZ-5|') && left.includes('YYZ-6|'), 'the oldest go first');
  for (const fl of [null, flight('AC872', 'FRA')]) assert.equal(page({ flight: fl }).deck(acDeck()).start().toTurn(3).store.has(CITY_STORE), false);
  // a flight with a city, then one without: what was kept is left as it was
  const P = page({ flight: flight('AC123', 'YYZ') }).deck([acEn()]).start().toTurn(1, 5 * S), was = P.store.get(CITY_STORE);
  assert.ok(was);
  P.ctx._gateCurrentFlight = flight('AC872', 'FRA');
  P.toTurn(3, 5 * S);
  assert.deepEqual(P.kinds(3), ['city EN', 'list EN', 'list EN']);
  assert.equal(P.store.get(CITY_STORE), was);
});

// ── NOTHING TO DO: AS BEFORE ───────────────────────────────────────────────
test('no flight, no city video, a playlist that is not in the table, or no table: painted as before, to the letter', () => {
  const seen = (opts, deck) => { const P = page(opts).deck(deck()).start().toTurn(5); return { html: P.html, sent: P.sent.map((s) => [s.t, s.m]) }; };
  const other = () => [list('other', 'PLanother-airline-list'), picture('promo')];
  const ac = () => [acEn(), acFr(), picture('promo')];
  const before = seen({ noTable: true, flight: flight('AC123', 'YYZ') }, ac);
  assert.equal(before.html[0], '<iframe src="https://www.youtube.com/embed/videoseries?list=' + EN + '&autoplay=1&mute=1&controls=0&modestbranding=1&playsinline=1&rel=0&loop=1&enablejsapi=1&origin=https%3A%2F%2Ffids.orionconnected.com"'
    + ' data-gad-video="1" data-gad-list="' + EN + '" data-gad-at="0" style="position:absolute;inset:0;width:100%;height:100%;border:0;pointer-events:none;" allow="autoplay; encrypted-media" allowfullscreen></iframe>');
  assert.deepEqual(seen({ flight: null }, ac), before, 'no flight on the gate');
  assert.deepEqual(seen({ flight: flight('AC872', 'FRA') }, ac), before, 'no Frankfurt video');
  assert.deepEqual(seen({ flight: { flight: 'AC1' } }, ac), before, 'a flight that says no destination');
  assert.deepEqual(seen({ flight: flight('AC123', 'YYZ') }, other), seen({ noTable: true }, other), 'a playlist that is not in the table');
  // a library video and a picture are never touched
  const single = () => [{ id: 'yt1', type: 'video', source: 'youtube', ytType: 'video', ytId: YYZ_EN }, picture('promo')];
  assert.deepEqual(seen({ flight: flight('AC123', 'YYZ') }, single), seen({ noTable: true }, single));
});

test('the stream plays no videos: with a flight to Toronto its deck has no playlist to start with the city', () => {
  const at = CORE.indexOf('\nfunction _buildGateAdSlideList(');
  const build = CORE.slice(at + 1, CORE.indexOf('\n}\n', at) + 2);
  const deck = (stream) => {
    const ctx = {
      console, location: { search: '', origin: 'https://fids.orionconnected.com' }, URLSearchParams,
      document: { documentElement: { classList: { contains: (c) => stream && c === 'fids-stream' } } },
      getGateAds: () => [], _gateCardsDue: () => ({}), _gateCardsLive: () => null, _welcomeCardData: () => ({}),
      _gateCurrentAirline: 'AC', _gateCurrentFlight: flight('AC123', 'YYZ'), FIDS_AD_CITY_VIDEOS: TABLE,
      FIDS_MEDIA: {
        getAssignedVideosForAirline: () => [acEn(), acFr()].map((item) => ({ item, mode: 'rotate', primaryId: null })),
        getAssignedImagesForAirline: () => [{ item: picture('p1'), mode: 'rotate', primaryId: null }]
      }
    };
    ctx.window = ctx;
    vm.createContext(ctx);
    vm.runInContext([topFn('fidsAdSlotPlan'), topFn('fidsAdLoops'), topFn('fidsAdYouTubeSrc'), build].join('\n'), ctx);
    return Array.from(ctx._buildGateAdSlideList(), (s) => s.item && s.item.id);
  };
  assert.deepEqual(deck(false), ['ac-en', 'ac-fr', 'p1']);
  assert.deepEqual(deck(true), ['p1']);
});

// ── A CITY VIDEO THAT FAILS ────────────────────────────────────────────────
test('a city video that fails ends its turn at once, and its playlist has ordinary turns for the rest of the flight', () => {
  const store = new Map([['fids_ad_list_at', JSON.stringify({ ['YQM-4|' + EN]: { at: 4, n: 54, t: 1 } })]]);
  let P = page({ store, flight: flight('AC123', 'YYZ'), fails: [YYZ_EN] }).deck([acEn(), picture('promo')]).start();
  P.runTo(2 * S);
  assert.ok(P.turns()[0].to && P.turns()[0].to < 2 * S, 'at once, as any video that fails');
  assert.equal(P.book(EN), 4, 'the place stays');
  P.toTurn(4);
  assert.deepEqual(P.kinds(4), ['city EN', 'list EN', 'list EN', 'list EN']);
  assert.deepEqual(P.turns().slice(1, 4).map((x) => x.at), ['4', '6', '8']);
  // the next flight tries its own video
  P.ctx._gateCurrentFlight = flight('AC7', 'YUL');
  P.toTurn(5);
  assert.deepEqual(P.turns()[4].video, 'ftbKSINl-eA');
  // with the other language in the deck, the city comes with that one, at its next turn and then every second one
  P = page({ flight: flight('AC123', 'YYZ'), fails: [YYZ_EN] }).deck([acEn(), acFr(), picture('promo')]).start().toTurn(8);
  assert.deepEqual(P.kinds(8), ['city EN', 'city FR', 'list EN', 'list FR', 'list EN', 'city FR', 'list EN', 'list FR']);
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

test('a board rebuild in an ordinary turn never passes over the video it was at', () => {
  // the turn goes on from the video before Toronto into Toronto, where the rebuild takes it
  const at = indexIn(EN, YYZ_EN);
  const store = new Map([['fids_ad_list_at', JSON.stringify({ ['YQM-4|' + EN]: { at: at - 1, n: 54, t: 1 } })]]);
  const P = page({ store, flight: flight('AC123', 'YYZ') }).deck([acEn(), picture('promo')]).start().toTurn(2, 21 * S);
  const f = P.frames[1];
  assert.equal(f._gadListAt, at, 'at Toronto, the second video of the turn');
  P.ctx._gateAdKeepVideo(P.carousel);
  P.load(f);
  P.runTo(P.now + 3 * S);
  const moved = P.sent.filter((s) => s.frame === f && s.m.func === 'playVideoAt').map((s) => s.m.args[0]);
  assert.deepEqual(moved, [at - 1, at], 'back to the same video');
});

// ── THE WIRING ─────────────────────────────────────────────────────────────
test('nothing is asked of a server, and the new comments carry no apostrophes', () => {
  assert.doesNotMatch(CITY_FNS.map(topFn).join('\n'), /fetch\(|XMLHttpRequest|FIDS_API_BASE|sendBeacon/);
  // the browser keeps the count through two functions, and the places of the playlists are not theirs
  assert.deepEqual(CITY_FNS.filter((f) => /localStorage/.test(topFn(f))), ['_gateAdCityBook', 'fidsAdCityKeep']);
  assert.doesNotMatch(CITY_FNS.map(topFn).join('\n'), /FIDS_AD_LIST_STORE|_gateAdListBookNow|fidsAdListSeen/);
  const a = CORE.indexOf('// v24274 — THE CITY OF THE FLIGHT FIRST.');
  const b = CORE.indexOf('\nfunction _gateAdListenSrc(', a);
  assert.ok(a > 0 && b > a);
  const notes = (CORE.slice(a, b) + topFn('renderGateAd').split('\n').filter((l) => /city/i.test(l)).join('\n')).split('\n').filter((l) => /^\s*(\/\/|\*|\/\*\*)/.test(l)).join('\n');
  assert.doesNotMatch(notes, /'/);
});
