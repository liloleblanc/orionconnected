'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// THE AIR TRAFFIC SCREEN (traffic.html): how it is put together.
//
//   the page      the baggage page with its board hidden, traffic.css and
//                 traffic.js last, its own boot (FidsTraffic.start)
//   the board     render, renderDedicatedScreen and the OpenSky ask stand down
//                 on this screen (the three guards in fids-core.js)
//   the airports  FIDS_TRAFFIC_AIRPORTS (fids-core.js) is the list of the
//                 route (RX_TRAFFIC, workers/home-planes.js), with the same
//                 reference point
//   the sources   two same-origin routes (the receiver, and the landings: the
//                 FR24 fixes the boards already paid for, read from KV) and
//                 the two map tile routes; no other position source, no
//                 receiver field, no outside tile host, no gate-screen taxi
//   the menu      a pill in menu.html, a visitor button in menubar.js, the
//                 address in host-airport.js
//   the words     the store, in the nine languages
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');

const ROOT = path.resolve(__dirname, '..');
const FC = path.join(ROOT, 'fids-current');
const rd = (rel) => fs.readFileSync(path.join(FC, rel), 'utf8');
const PAGE = rd('traffic.html');
// the body of a function of a source text, up to the next function at the same indent
function fnBodyIn(src, name) {
  const i = src.indexOf('function ' + name + '(');
  if (i < 0) return '';
  const ind = src.lastIndexOf('\n', i);
  const pad = src.slice(ind + 1, i);
  const j = src.indexOf('\n' + pad + 'function ', i + 1);
  return src.slice(i, j < 0 ? undefined : j);
}
const JS = rd('js/traffic.js');
const CSS = rd('css/traffic.css');
const CORE = rd('js/fids-core.js');
/** The build the boards ship in, read from the core, so a build bump never breaks this file. */
const BUILD = (CORE.match(/FIDS_BUILD_TAG = 'v(\d+)'/) || [])[1];

/** A function of fids-core.js, by its name: the last declaration, the one that runs. */
function fnBody(name) {
  const i = CORE.lastIndexOf('function ' + name + '(');
  assert.ok(i >= 0, name + ' must exist');
  let depth = 0, j = CORE.indexOf('{', i);
  for (; j < CORE.length; j++) {
    if (CORE[j] === '{') depth++;
    else if (CORE[j] === '}' && --depth === 0) break;
  }
  return CORE.slice(i, j + 1);
}

test('the page: the baggage page with its board hidden, the screen stylesheet and script last of their kind', () => {
  assert.ok(PAGE.includes('<body data-page="traffic">'));
  assert.ok(PAGE.includes('<div id="trafficView" class="trf-view"></div>'));
  // stylesheets: traffic.css is the last one linked
  const links = [...PAGE.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(links[links.length - 1], 'css/traffic.css?v=' + BUILD);
  // scripts: host-airport.js first, then the store; fids-core.js before menu.js, menubar.js and traffic.js; traffic.js last
  const srcs = [...PAGE.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(srcs[0], 'js/host-airport.js?v=' + BUILD);
  assert.equal(srcs[1], 'js/board-strings.js?v=' + BUILD);
  assert.equal(srcs[srcs.length - 1], 'js/traffic.js?v=' + BUILD);
  const at = (s) => srcs.findIndex((x) => x.startsWith(s));
  for (const s of ['/mapcdn/leaflet.js', 'js/fids-core.js', 'js/airport-runways.js', 'js/menu.js', 'js/menubar.js']) {
    assert.ok(at(s) >= 0 && at(s) < at('js/traffic.js'), s + ' before traffic.js');
  }
  // the head hides the board before any stylesheet arrives
  assert.ok(PAGE.includes('body[data-page="traffic"] #mobileView { display: none !important; }'));
  // its own boot: the airport list, the screen type, the menu, then the screen (which takes the
  // loader down when its map is drawn), and only then the live or demo flights, which name the planes
  const boot = PAGE.slice(PAGE.indexOf('THE AIR TRAFFIC SCREEN (js/traffic.js)'));
  const order = ["window.FIDS_TRAFFIC_AIRPORTS || {})[tap]", "screenType = 'traffic';", '_restoreApLangs()', "_menuSyncDisplay('traffic')",
    "window.FidsTraffic.start(tap, { demo: startMode === 'demo', onReady: _fidsHideLoader })", 'if (!_trf) _fidsHideLoader();',
    'await fetchLive()', 'loadDemo()', 'window.FidsTraffic.refreshBanner()'];
  let last = -1;
  for (const s of order) {
    const i = boot.indexOf(s);
    assert.ok(i > last, s + ' in order');
    last = i;
  }
  // the screen calls the page back once, when the first tiles are in, or after 3 s at the latest
  assert.ok(JS.includes("osm.once('load', ready);"));
  assert.ok(JS.includes('S.readyT = setTimeout(ready, 3000);'));
  assert.ok(boot.includes("window.fidsBoardUrl(tap, 'fids'"), 'an airport with no screen opens its departures board');
  // nothing copied from the baggage page that this page does not use, and no new language exception
  for (const s of ['requestedBelt', 'subScreenVal', 'i18n-ok', 'translate="no"', 'data-i18n-all', 'data-i18n-feed']) {
    assert.ok(!PAGE.includes(s), 'traffic.html: ' + s);
  }
});

test('the loader belongs to the air traffic screen: no baggage name, its greeting the screen name from the store', () => {
  const loader = PAGE.slice(PAGE.indexOf('<div id="fidsLoader"'), PAGE.indexOf('<!-- ─── FIDS BOARD'));
  assert.ok(loader.length > 1000, 'the loader block');
  for (const s of ['B.A.G.S.', 'Baggage Arrival Gateway Screen', 'greetBags']) assert.ok(!loader.includes(s), 'the loader: ' + s);
  assert.ok(loader.includes('<div id="fidsLoader" data-screen="traffic">'));
  assert.ok(loader.includes('<div class="ocb-code ocb-word" id="ocbCode"></div>'));
  assert.ok(loader.includes('<div class="ocb-name" id="ocbName"></div>'));
  assert.ok(loader.includes("BoardStrings.bs('trafficTitle', l)"), 'the greeting and the rail are the store word');
});

test('the airport code in the list is white: the accent pass skips the list, and the sheet holds it', () => {
  assert.ok(fnBody('applyCodeAccents').includes("if (el.closest && el.closest('.trf-item')) return;"));
  assert.ok(fnBody('applyCodeAccents').indexOf(".trf-item')) return;") < fnBody('applyCodeAccents').indexOf('_caScreenAccent('), 'before any paint');
  assert.ok(CSS.includes('body[data-page="traffic"] .trf-city .dest-iata { color: #fff !important; font-weight: 800; }'));
  assert.ok(CSS.includes('body[data-page="traffic"] .trf-city .dest-iata-sep { color: rgba(255, 255, 255, 0.4) !important; opacity: 1 !important; }'));
  assert.ok(JS.includes(`'<span class="trf-city">'`), 'the codes sit in .trf-city, in a .trf-item');
  assert.ok(JS.includes('trf-item'));
});

test('the board under the screen never draws: the three guards of fids-core.js', () => {
  assert.ok(fnBody('render').includes("if (screenType === 'traffic') return;"), 'render');
  assert.ok(fnBody('renderDedicatedScreen').includes("if (screenType === 'traffic') return;"), 'renderDedicatedScreen');
  assert.ok(fnBody('_oskyWantBoard').includes("document.body.getAttribute('data-page') === 'traffic') return;"), 'the OpenSky ask');
  // the guards come first
  assert.ok(fnBody('render').indexOf("screenType === 'traffic'") < fnBody('render').indexOf('_fidsLoggedHidePrefix'));
  assert.ok(fnBody('renderDedicatedScreen').indexOf("screenType === 'traffic'") < fnBody('renderDedicatedScreen').indexOf("screenType === 'gate'"));
});

test('the airports of the screen are the airports of the route, at the same point', async () => {
  const hp = await import(pathToFileURL(path.join(ROOT, 'workers', 'home-planes.js')).href);
  const ctx = { window: {} };
  vm.createContext(ctx);
  const a = CORE.indexOf('var _TRAFFIC_AIRPORTS = ');
  const b = CORE.indexOf('\n', CORE.indexOf('window.FIDS_TRAFFIC_AIRPORTS = _TRAFFIC_AIRPORTS;', a));
  vm.runInContext(CORE.slice(a, b), ctx);
  const screen = JSON.parse(JSON.stringify(ctx.window.FIDS_TRAFFIC_AIRPORTS));
  assert.deepEqual(Object.keys(screen).sort(), Object.keys(hp.RX_TRAFFIC).sort());
  for (const k of Object.keys(screen)) {
    assert.deepEqual(screen[k].ref, [hp.RX_TRAFFIC[k].lat, hp.RX_TRAFFIC[k].lon], k);
  }
  assert.ok(screen.YQM, 'Moncton first');
});

test('Moncton has its two runways, both ends usable for the landing', () => {
  const ctx = { window: {} };
  vm.createContext(ctx);
  vm.runInContext(rd('js/airport-runways.js'), ctx);
  const rws = ctx.window.AIRPORT_RUNWAYS.YQM;
  assert.equal(rws.length, 2);
  for (const r of rws) {
    assert.equal(r.length, 4);
    assert.ok(r.every((v) => typeof v === 'number' && isFinite(v)));
    assert.ok(Math.abs(r[0] - 46.11) < 0.03 && Math.abs(r[1] + 64.68) < 0.03, 'at Moncton');
  }
});

test('the sources: two same-origin routes and our two tile routes; no other position source, no receiver field, no outside tile host', () => {
  // THE CONTRACT CHANGED (the full landing): the screen now also reads the
  // FR24 fixes of a matched arrival, from the landings route of its own
  // Worker (workers/traffic-landings.js, read from KV, no credit spent). So
  // FR24 may be NAMED in a comment, never in code; every other source, and
  // the paid position routes themselves, stay banned everywhere.
  const FORBIDDEN = ['rssi', 'r_dst', 'r_dir', '/adsb/', 'flightradar', 'adsb.fi', 'adsb.lol', 'airplanes.live', 'opensky', 'wingbits',
    'carto', ':has(', '.fids-ap-YQM', '/fltrack/', '/acinfo', '/oskywant', '/oskypos', 'mlat', 'tisb'];
  const code = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  for (const [name, src] of [['traffic.js', JS], ['traffic.css', CSS]]) {
    const low = src.toLowerCase();
    for (const f of FORBIDDEN) assert.ok(!low.includes(f.toLowerCase()), name + ' names ' + f);
    assert.ok(!code(src).toLowerCase().includes('fr24'), name + ': fr24 only in comments');
  }
  // two fetches, each to a route of this Worker, with no cache and only this origin
  assert.equal(JS.split('fetch(').length - 1, 2, 'two fetches');
  assert.ok(JS.includes("var url = '/traffic/' + encodeURIComponent(S.ap) + '?w=' + pace.w + (keep ? '&keep=' + keep : '');"));
  assert.ok(JS.includes("fetch(url, { cache: 'no-store', credentials: 'same-origin', signal: ctl ? ctl.signal : undefined })"));
  assert.ok(JS.includes("var lurl = '/traffic/' + encodeURIComponent(S.ap) + '/landings?f=' + fl.map(encodeURIComponent).join(',');"));
  assert.ok(JS.includes("fetch(lurl, { cache: 'no-store', credentials: 'same-origin', signal: ctl ? ctl.signal : undefined })"));
  // the landings are asked at most every 10 s, one at a time, never in the demo
  assert.ok(JS.includes('var LAND_ASK_S = 10,'));
  assert.ok(JS.includes('if (!S || S.demo || S.landBusy || paused()) return;'));
  assert.ok(JS.includes('if (nowS - S.landAt < LAND_ASK_S) return;'));
  // the gate screen's own plane is never driven from here: none of its
  // live-position, glide or taxi functions is named
  for (const n of ['_adsbTelemetry', '_adsbFetchOne', '_adsbPublish', '_adsbLast', '_gateTaxiApply', '_gateTaxiRun', '_gateTaxiFromGlide',
    '_gateTaxiWhere', '_gateTaxiEnd', '_gateGlide', '_startGateMapGlide', '_gateVisit']) {
    assert.ok(!JS.includes(n), 'traffic.js names ' + n);
  }
  // the tiles: the street map of our tile route, the airport photo through _gatePhotoAdd
  assert.ok(JS.includes("L.tileLayer('/tiles/osm/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '', zIndex: 1 })"));
  assert.equal(JS.split('L.tileLayer(').length - 1, 1, 'one tile layer of its own');
  assert.ok(JS.includes('_gatePhotoAdd(m)'));
  assert.ok(!/https?:\/\//.test(JS.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')), 'no outside address in code');
  // the credit OpenStreetMap asks for
  assert.ok(CSS.includes("body[data-page=\"traffic\"] #trafficMap::before {\n  content: '\\00A9  OpenStreetMap';"));
});

test('the nose turns at most 60 degrees a second, as on the gate maps; and the pictures have no spinning parts', () => {
  assert.ok(CORE.includes('var _MAX_SLEW_DPS = 60;'));
  assert.ok(JS.includes('var SLEW_DPS = 60;'));
  for (const [name, src] of [['traffic.js', JS], ['traffic.css', CSS]]) {
    for (const w of ['disc', 'blade', 'rotor', 'propeller', 'spinner']) assert.ok(!src.toLowerCase().includes(w), name + ': ' + w);
  }
});

// v24250 — the staff pill of Board (smDisplay_traffic) is gone with the other
// display-type pills: it repeated Air traffic in the bar, which everyone has.
test('the menu: a visitor button only at an airport with a screen, and its own address', () => {
  const MENU_HTML = rd('menu.html');
  assert.ok(!MENU_HTML.includes('id="smDisplay_traffic"'), 'no staff pill: Air traffic in the bar is the one');
  assert.ok(!/id="smDisplay_(main|gate|baggage)"/.test(MENU_HTML), 'nor the other display-type pills');
  const MENU = rd('js/menu.js');
  assert.ok(!MENU.includes("['main','gate','baggage','traffic'].forEach"), 'no pills to light');
  assert.ok(MENU.includes("var tHas = !!(window.FIDS_TRAFFIC_AIRPORTS || {})[tAp];"));
  assert.ok(MENU.includes("var tBtn = document.getElementById('mbarTraffic');"));
  assert.ok(MENU.includes("if (tBtn) tBtn.style.display = tHas ? '' : 'none';"));
  // v24285 — the console and its label of the screen shown are gone
  assert.ok(!MENU.includes('menuDisplayLabel'), 'no console label');
  assert.ok(MENU.includes("var targetMap = { main: 'fids', gate: 'gids', baggage: 'bids', traffic: 'traffic' };"));
  assert.ok(MENU.includes("if (currentPage === 'traffic' && target === 'traffic') return;"));
  assert.ok(MENU.includes('_menuBoardUrl(ap, target, { mode: mode })'));
  const BAR = rd('js/menubar.js');
  assert.ok(BAR.includes("if (document.body.getAttribute('data-page') !== 'traffic') {"));
  assert.ok(BAR.includes("tb.className = 'mbar-link ' + VISITOR;"));
  assert.ok(BAR.includes("tb.id = 'mbarTraffic';"));
  assert.ok(BAR.includes("tb.style.display = 'none';"));
  assert.ok(BAR.includes("storeLabel(tb, 'trafficTitle', 'Air traffic');"));
  assert.ok(BAR.includes("window.menuChangeDisplay('traffic')"));
  const HOST = rd('js/host-airport.js');
  assert.ok(HOST.includes('var TRAFFIC_PATH = /^\\/(traffic)(\\.html)?\\/?$/;'));
  assert.ok(HOST.includes("return pageOf(pathname) || (TRAFFIC_PATH.test(String(pathname || '')) ? 'traffic' : '');"));
  // the screen type list of the page offers this screen at run time only
  assert.ok(JS.includes("o.value = 'traffic';"));
  assert.ok(!rd('fids.html').includes('value="traffic"'), 'the boards themselves are unchanged');
});

test('the words of the screen are store words in the nine languages, and the screen draws no word of its own', () => {
  const ctx = { window: {} };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(rd('js/board-strings.js'), ctx);
  const B = ctx.window.BoardStrings || ctx.BoardStrings;
  const KEYS = ['trafficTitle', 'trafficArriving', 'trafficLanding', 'trafficTakingOff', 'trafficDeparting', 'trafficNearby',
    'trafficSmallPlane', 'trafficPlane', 'trafficEmpty', 'trafficNoData', 'stLanded',
    'trafficCamFollow', 'trafficCamWide', 'trafficZoomIn', 'trafficZoomOut'];
  for (const k of KEYS) {
    assert.ok(JS.includes("'" + k + "'"), 'traffic.js uses ' + k);
    const seen = new Set();
    for (const l of ['en', 'fr', 'es', 'de', 'it', 'pt', 'ja', 'zh', 'ar']) {
      const w = B.bs(k, l);
      assert.ok(w && w.trim(), k + ' ' + l);
      seen.add(w);
    }
    assert.ok(seen.size >= 8, k + ': translated, not copied');
  }
  assert.ok(!/textContent = '[A-Za-z]/.test(JS), 'no English written into the page');
  assert.ok(!/innerHTML = '[A-Za-z]/.test(JS));
});

test('every new address of the screen carries the build it ships in', () => {
  assert.ok(BUILD, 'the build tag is read from fids-core.js');
  for (const m of PAGE.matchAll(/(traffic\.(?:js|css))\?v=(\d+)/g)) assert.equal(m[2], BUILD, m[1]);
});

test('the demo asks for no flight list: the mode is read before the first airport change of the board', () => {
  const core = PAGE.indexOf('<script src="js/fids-core.js?v=' + BUILD + '"></script>');
  const pre = PAGE.indexOf("if (m ? m === 'demo' : (!signed && sessionStorage.getItem('fids_mode') === 'demo')) LIVE_MODE = false;");
  assert.ok(core > 0 && pre > core, 'right after fids-core.js');
  assert.ok(pre < PAGE.indexOf('<script src="js/menu.js?v=' + BUILD + '"></script>'), 'before menu.js, whose arrival starts the first airport change');
});

test('a narrow screen gets a header made for its width; the wall banner is kept for the wall', () => {
  assert.ok(JS.includes("'<div class=\"bidsv2-screen trf-screen\"><div class=\"trf-top\">' + bannerHtml(ap) + '</div>' + miniHtml(ap)"));
  assert.ok(JS.includes("S.miniClock.textContent = bc.textContent"), 'the clock of the narrow header is the banner clock');
  const narrow = CSS.slice(CSS.indexOf('@media (max-width: 700px)'));
  assert.ok(narrow.includes('body[data-page="traffic"] .trf-top {\n    display: none;\n  }'));
  assert.ok(narrow.includes('body[data-page="traffic"] .trf-mini {\n    grid-row: 1;\n    display: flex;'));
  assert.ok(CSS.indexOf('body[data-page="traffic"] .trf-mini {\n  display: none;\n}') < CSS.indexOf('@media (max-width: 700px)'));
  // the board rule for .full-logo asks for at least 54 by 80 px: in the 40 px box of a phone the
  // mark ran into the name, so the box is the limit
  assert.ok(CSS.includes('body[data-page="traffic"] .trf-logo .full-logo {\n  min-width: 0;\n  min-height: 0;\n  max-width: 100%;\n  max-height: 100%;'));
});

test('a plane fades from the end of its carry, so one last heard while the page was hidden is not shown again', () => {
  assert.ok(JS.includes('if (nowS - p.fix.t >= capS) p.out = Math.min(nowS, p.fix.t + capS);'));
  assert.ok(JS.includes('var capS = num(p.capS) ? Math.min(Math.max(p.capS, LOW_HOLD_S), DR_CAP_S) : DR_CAP_S;'));
  // the carry fade is for a plane not on the ground phase (that one fades at its stand)
  assert.ok(JS.includes('if (!p.landing && !p.gnd && !p.out) {'));
  // and a landing plane with no full landing still fades on its own path, before the runway
  assert.ok(JS.includes('if ((p.out && nowS - p.out >= FADE_OUT_S) || (p.landing && pos.done)) { dropPlane(p); S.listDirty = true; return; }'));
  assert.ok(JS.includes('if (p.landing && !p.gnd && p.gndReady && p.drawn && num(pos.fadeStart) && nowS >= pos.fadeStart && nowS - pos.fadeStart < HANDOFF_LATE_S) {'),
    'the handoff only for a plane whose full landing is ready');
  // a plane on the ground phase heard again on its way in is timed again and kept on the ground (the
  // camera stays on it); only a go-around or a position off its way in ends it
  const ans = JS.slice(JS.indexOf('function onAnswer(j, recvS) {'), JS.indexOf('function findRow(arr, key) {'));
  assert.ok(/var gf = groundFix\(p, q\);\s+if \(gf === 'ignore'\) return;\s+if \(gf === 'final' && groundRefix\(p, q, t\)\) \{\s+p\.fix = \{[^}]*\};\s+p\.q = q;\s+S\.listDirty = true;\s+return;\s+\}\s+onGround = p\.drawn;\s+endGround\(p, gf, recvS\);/.test(ans));
});

test('a dropped plane leaves its memo; a new plane of the same id starts from it', () => {
  assert.ok(/function dropPlane\(p\) \{\s+var nowS = Date\.now\(\) \/ 1000;\s+var memo = histMemo\(p, nowS, S\.ref\);\s+if \(memo\) S\.recent\[p\.id\] = memo;/.test(JS));
  assert.ok(JS.includes('hist: histFromMemo(memo, nowS)'));
  assert.ok(JS.includes('if (!(recvS < S.recent[id].until)) delete S.recent[id];'), 'old memos are pruned');
});

test('the banner clock of the traffic screen is the baggage banner clock, at boot and on every tick', () => {
  const body = fnBody('updateDedicatedTimeOnly');
  assert.ok(body.includes("if (screenType === 'baggage' || screenType === 'traffic') {"));
});

test('the plane picture takes its size from the zoom, and the tag sits just off it', () => {
  assert.match(CSS, /\.trf-plane-in \{[^}]*width: var\(--trf-box, 56px\);[^}]*height: var\(--trf-box, 56px\);/);
  assert.match(CSS, /\.trf-plane-in img \{[^}]*width: 100%;[^}]*height: 100%;/);
  assert.match(CSS, /\.leaflet-marker-icon\.trf-plane \{[^}]*display: flex;[^}]*align-items: center;[^}]*justify-content: center;/);
  assert.doesNotMatch(CSS, /76px|34px/, 'no fixed plane size or tag offset left');
  assert.match(CSS, /calc\(-100% - var\(--trf-box, 56px\) \* 0\.45\)/);
  const js = rd('js/traffic.js');
  assert.match(js, /setProperty\('--trf-box', box \+ 'px'\)/);
});

test('the camera buttons: Follow and Wide view kept per screen, + and -, a hand move stops the camera until a mode is tapped', () => {
  const js = rd('js/traffic.js');
  // the map can be moved by hand: drag, wheel, pinch, double tap; whole zooms 8 to 18
  assert.match(js, /dragging: true, scrollWheelZoom: true,/);
  assert.match(js, /doubleClickZoom: true, boxZoom: false, keyboard: false, touchZoom: true,/);
  assert.match(js, /zoomSnap: 1, zoomDelta: 1, minZoom: ZOOM_MIN, maxZoom: ZOOM_MAX/);
  // a hand move stops the camera; the camera then leaves the map alone
  assert.match(js, /m\.on\('dragstart', handMove\); m\.on\('dblclick', handMove\);/);
  assert.match(js, /el\.addEventListener\('wheel', handMove, \{ passive: true \}\);/);
  assert.match(js, /ev\.touches && ev\.touches\.length > 1\) handMove\(\);/);
  assert.match(js, /function camera\(nowMs\) \{\n    if \(S\.cam === 'free'\) return;/);
  // only Follow or Wide view is kept, under the airport, and read with the address
  assert.match(js, /var CAM_MODES = \['follow', 'wide'\], CAM_STORE = 'trafficCam:';/);
  assert.match(js, /localStorage\.setItem\(CAM_STORE \+ S\.ap, m\)/);
  assert.match(js, /S\.cam = camModeFrom\(root\.location \? root\.location\.search : '', camKept\(\)\);/);
  assert.match(js, /mode: S\.cam \}\);/);
  // a tap on the list follows a plane; the rows say which one
  assert.match(js, /data-id="' \+ esc\(p\.id\) \+ '" role="button" tabindex="0" aria-pressed="/);
  assert.match(js, /setCam\('follow', S\.pin === id \? null : id\);/);
  assert.match(js, /if \(S\.pin === p\.id\) \{ S\.pin = null; S\.ctlDirty = true; \}/);
  // the buttons go after 8 s, never while stopped by hand or following a plane, never on a phone
  assert.match(js, /var shown = !S\.ctlHidden \|\| S\.cam === 'free' \|\| !!S\.pin;/);
  // hidden at load: a wall screen or a stream nobody touches never shows them
  assert.match(js, /ctl: null, ctlHidden: true,/);
  assert.doesNotMatch(fnBodyIn(js, 'wireCam'), /\bwake\(\);/);
  assert.match(CSS, /\.trf-cam\.is-hidden \{\s*opacity: 0;\s*pointer-events: none;/);
  assert.match(CSS, /@media \(max-width: 700px\) \{[\s\S]*\.trf-cam\.is-hidden \{ opacity: 1; pointer-events: auto; \}/);
  // the words are store words in the lead language; the + and - are named
  assert.match(js, /var l = leadLang\(\);/);
  assert.match(js, /b\.setAttribute\('aria-label', a\)/);
  // big enough to touch
  assert.match(CSS, /\.trf-cam-btn \{[^}]*min-width: clamp\(44px,[^}]*min-height: clamp\(44px,/);
  // at the top of the map: the photo credit and the map credit at the bottom stay readable
  const box = CSS.match(/body\[data-page="traffic"\] \.trf-cam \{[^}]*\}/)[0];
  assert.match(box, /top: clamp\(/);
  assert.doesNotMatch(box, /bottom:/);
});

test('the camera buttons after review: no jump on a mode tapped again, quick zoom taps add up, a drag ends sharp, a phone scrolls, the list keeps a press and the focus', () => {
  const js = rd('js/traffic.js');
  const setCam = fnBodyIn(js, 'setCam');
  // the mode on screen tapped again moves nothing (no new shot)
  assert.match(setCam, /if \(S\.cam === m && S\.pin === pin\) \{ wake\(\); paintCam\(\); return; \}/);
  assert.ok(setCam.indexOf('return; }') < setCam.indexOf('S.shot = null;'), 'the early return comes before the new shot');
  // quick taps step on from the zoom being flown to
  const zb = fnBodyIn(js, 'zoomBy');
  assert.match(zb, /var base = \(S\.zoomTo != null && S\.map\._fidsCamFly > Date\.now\(\)\) \? S\.zoomTo : Math\.round\(S\.map\.getZoom\(\)\);/);
  assert.match(zb, /S\.zoomTo = z;/);
  assert.match(fnBodyIn(js, 'handMove'), /S\.zoomTo = null;/);
  // stopped by hand, a drag that ends between two zooms goes to a whole one
  const wc = fnBodyIn(js, 'wireCam');
  assert.match(wc, /m\.on\('moveend', function \(\) \{\s*if \(!S \|\| S\.cam !== 'free' \|\| S\.map\._fidsCamFly > Date\.now\(\)\) return;/);
  assert.match(wc, /S\.map\.setView\(S\.map\.getCenter\(\), Math\.round\(z\), \{ animate: false \}\)/);
  // a phone: one finger scrolls the page, no drag of the map
  assert.match(wc, /root\.matchMedia\('\(max-width: 700px\)'\)/);
  assert.match(wc, /if \(mq && mq\.matches\) m\.dragging\.disable\(\); else m\.dragging\.enable\(\);/);
  // the list: a press holds the repaint (at most 1.5 s), the focused row keeps the focus
  const pl = fnBodyIn(js, 'paintList');
  assert.match(js, /var LIST_HOLD_MS = 1500;/);
  assert.match(pl, /S\.listDownAt && Date\.now\(\) - S\.listDownAt < LIST_HOLD_MS\) \{\s*S\.listDirty = true;/);
  assert.match(pl, /back\.focus\(\{ preventScroll: true \}\)/);
  assert.match(wc, /S\.list\.addEventListener\('pointerdown', function \(\) \{ S\.listDownAt = Date\.now\(\); \}/);
  // the names of + and - carry their language
  assert.match(fnBodyIn(js, 'paintCam'), /b\.setAttribute\('aria-label', a\); try \{ BoardStrings\.setLang\(b, l\); \} catch \(e\) \{\} \}/);
});


test('the page hands a landing plane off with no landings answer, and the camera follows a runway-only roll-out at one zoom', () => {
  // readyFor: the FR24 leg when the landings route has answered, else none, and never waits for it
  const rf = fnBodyIn(JS, 'readyFor');
  assert.match(rf, /leg: got \? got\.leg : null/);
  assert.doesNotMatch(rf, /if \(!got\) return null/);
  // camera: with no stand, what is left never drops under the zoom 16 step, so it never closes in to 17 before the fade
  assert.match(fnBodyIn(JS, 'camera'), /left: p\.gnd\.place \? Math\.max\(0, p\.gnd\.plan\.total - p\.gnd\.s\) : Math\.max\(GROUND_Z16_M - 1, p\.gnd\.plan\.total - p\.gnd\.s\)/);
});
