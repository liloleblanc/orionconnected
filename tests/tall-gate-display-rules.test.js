'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// A TALL GATE, UPRIGHT OR TURNED: NO PHRASE CUT, NOTHING CLIPPED, THE ORB IN
// ITS COLUMN, AND THE SAME SIZES EITHER WAY UP.
//
// The gate is drawn in headless Chrome from this checkout (every other host
// unreachable, the board in its demonstration mode, nothing asked of any
// flight or aircraft service) at the tall sizes the gates run at, 1080x1920
// and 1050x1680, upright and turned both ways (?rot=90, ?rot=270, #1265), in
// pairs of languages that between them are all nine, with long names
// (Montréal-Trudeau, Charlottetown, Saint-Pierre, Frankfurt am Main,
// Philadelphia, São Paulo-Guarulhos). For each of a departure on time, a
// delayed one, the Your Aircraft card of an aircraft at the door, the
// arrival card of a gate with only an arrival, and the empty gate (and the
// Welcome card wherever the centre shows it), then boarding, final call and
// gate closed (the four shelves of the board-info row across the top), the
// other words of the status shelf (early, scheduled) and a cancelled flight,
// past which the gate moves on to the next departure, it judges what is on
// screen:
//
//   · EVERY PHRASE WHOLE: a phrase of the board (a word or words of its
//     string tables, a status, a caption half, a line of the Welcome card)
//     is drawn on one line. It was not: the status read On / Time / À /
//     l'heure on four lines at 52px.
//   · NOTHING CLIPPED: no text of the rails or the cards runs past a box
//     that clips it (Destination | Destination was cut at its column, the
//     second line of Aircraft From | Appareil en provenance de ran past the
//     Your Aircraft card), nor past the screen.
//   · THE ORB IN ITS COLUMN: the code drawn in the orb stays in the orb and
//     clear of the city beside it ("YULMontréal" ran together), the flight
//     number box does not overlap the orb, and no orb is cut at the rail. The
//     same for the four shelves across the top while boarding, where the orbs
//     were 92px in 63px columns and ran 14px into every value.
//   · THE SAME EITHER WAY UP: a turned gate is laid out as an upright one,
//     so the orbs, the airline band, the arrival card, the empty gate and the
//     Welcome card are the same size turned as upright (sizes written in the
//     board code were read off the long side).
//
// And the wide gate (1680x1050, 1920x1080) is untouched: none of the tall
// rules apply there (the before and after pictures are compared pixel for
// pixel in the pull request), nor in a window under 700px wide standing up
// (390x844, a phone or a small preview), which the tall rules of
// gate-display.css do not reach either. It skips when no Chrome or Chromium
// is installed.
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');

const HARNESS = pathToFileURL(path.join(__dirname, 'render', 'words.mjs')).href;
const ROOT = path.join(__dirname, '..', 'fids-current');

// Installed in the page once it is up. Nothing from this file is spliced
// into page code but the page's own constants below and whole numbers.
const PAGE = `(function () {
  var SETS = [['en', 'fr'], ['de', 'pt'], ['es', 'it'], ['ja', 'zh'], ['ar', 'en']];
  // the first five for every pair; boarding, final call and gate closed
  // (the board-info row across the top) for the two longest pairs
  var STATES = ['ontime', 'delayed', 'door', 'arrival', 'empty', 'boarding', 'final', 'gateclosed'];
  // the other words of the status shelf, at the narrower tall size. A
  // cancelled flight is not drawn: the gate moves on to the next departure
  // (in the demonstration a WestJet one, whose Welcome card parted
  // Willkommen an Bord over two lines in de+pt), so that case is judged as
  // the next departure.
  var STATUSES = ['early', 'scheduled', 'cancelled'];
  // the long names: code, the city as a feed sends it, the carrier
  var PLACES = [['YUL', 'MONTRÉAL', 'AC'], ['YYG', 'CHARLOTTETOWN', 'AC'], ['FSP', 'SAINT-PIERRE', 'PJ'],
    ['FRA', 'FRANKFURT AM MAIN', 'LH'], ['PHL', 'PHILADELPHIA', 'AA'], ['GRU', 'SÃO PAULO', 'LA']];
  var frames = function (n) { return new Promise(function (res) { (function f(k) { if (!k) return res(); requestAnimationFrame(function () { f(k - 1); }); })(n); }); };
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var r1 = function (v) { return Math.round(v * 10) / 10; };
  var vis = function (rs) { return [].filter.call(rs, function (q) { return q.width > 0.5 && q.height > 0.5; }); };
  // every phrase of the board in the languages on the screen
  var phrases = function (L) {
    var set = Object.create(null);
    var add = function (o) { if (!o) return; for (var i = 0; i < L.length; i++) { var w = o[L[i]]; if (typeof w === 'string' && w.trim() && w.indexOf('{') < 0) set[w.replace(/\\s+/g, ' ').trim().toLowerCase()] = 1; } };
    try { var S = BoardStrings.STR; Object.keys(S).forEach(function (k) { add(S[k]); }); } catch (e) {}
    try { Object.keys(_GATE_LBL).forEach(function (k) { add(_GATE_LBL[k]); }); } catch (e) {}
    try { Object.keys(SS).forEach(function (k) { add(SS[k]); }); } catch (e) {}
    return set;
  };
  var flightRow = null, flightRowJson = '', orig = null;
  window.__tallT = {
    sets: SETS.length, states: 5, takeover: [5, 6, 7], statuses: STATUSES.length,
    setLangs: function (si) { try { setBoardLangs(SETS[si]); } catch (e) {} return SETS[si].join(','); },
    stateName: function (k) { return STATES[k]; },
    // the word of the status shelf is the one asked for, on the flight drawn
    statusShown: function (s) { var f = window._gateCurrentFlight || {}; return !!flightRow && f.flight === flightRow.flight && f.status === STATUSES[s]; },
    placeName: function (p) { return PLACES[p][1]; },
    // the state, as the board would draw it from its feeds; s, a word of
    // the status shelf on a departure 50 minutes out
    show: function (k, p, s) {
      var kind = STATES[k], P = PLACES[p];
      if (!orig) orig = { fa: window._gateFlightsAt, aa: window._gateArrivalsAt, ifd: window._gateInboundForDeparture };
      window._gateFlightsAt = orig.fa; window._gateArrivalsAt = orig.aa; window._gateInboundForDeparture = orig.ifd;
      if (!flightRow) { flightRow = window._gateCurrentFlight; flightRowJson = JSON.stringify(flightRow); }
      if (!flightRow) return Promise.resolve('no flight at the gate');
      var o = JSON.parse(flightRowJson);
      Object.keys(o).forEach(function (key) { flightRow[key] = o[key]; });
      flightRow._locIata = P[0]; flightRow.dest = P[1];
      try { setGateHistory({}); } catch (e) {}
      var tz = ((AP.YQM || {}).tz) || 'America/Moncton';
      var hhmm = function (ts) { return new Date(ts).toLocaleTimeString('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }); };
      var arriving = function (mins) {
        var src = (data.arr || []).filter(function (r) { return r && r.flight; })[0] || {};
        var r = JSON.parse(JSON.stringify(src));
        r.flight = 'AC8657'; r._flightKey = 'AC8657'; r.airline = 'AC'; r._airlineName = 'AIR CANADA';
        r.gate = String(flightRow.gate || subScreenVal); r._sortTs = flightRow._sortTs + mins * 60000; r.time = hhmm(r._sortTs);
        r._revTs = null; r.upd = null; r.status = 'ontime'; r._locIata = P[0]; r.origin = P[1];
        delete r._seenLandAt; delete r._seenLandCold;
        return r;
      };
      var at = function (mins) { flightRow._sortTs = Date.now() + mins * 60000; flightRow.time = hhmm(flightRow._sortTs); flightRow.upd = null; flightRow._revTs = null; };
      if (kind === 'delayed') { flightRow.status = 'delayed'; flightRow._revTs = flightRow._sortTs + 45 * 60000; flightRow.upd = hhmm(flightRow._revTs); }
      if (kind === 'boarding') { at(24); flightRow.status = 'boarding'; }
      if (kind === 'final') { at(8); flightRow.status = 'final'; }
      if (kind === 'gateclosed') { at(3); flightRow.status = 'gateclosed'; }
      if (s >= 0 && STATUSES[s]) { flightRow.status = STATUSES[s]; kind = kind + ':' + STATUSES[s]; }
      if (kind === 'empty') { window._gateFlightsAt = function () { return []; }; window._gateArrivalsAt = function () { return []; }; }
      if (kind === 'arrival') { var a = arriving(-30); window._gateFlightsAt = function () { return []; }; window._gateArrivalsAt = function () { return [a]; }; }
      if (kind === 'door') { var d = arriving(-50); window._gateInboundForDeparture = function () { return null; }; window._gateArrivalsAt = function () { return [d]; }; }
      window._lastGateKey = null;
      renderDedicatedScreen();
      var gv = document.getElementById('gateView');
      return frames(2).then(function () { try { gateAutofit(gv); gateAutofit(gv); } catch (e) {} try { fidsFitAll(); } catch (e) {} return wait(500); })
        .then(function () { try { gateAutofit(gv); } catch (e) {} return frames(2); }).then(function () { return kind; });
    },
    // the problems on the screen, as words, and the sizes to hold turned against upright
    judge: function (si) {
      var out = [], sizes = {}, info = {};
      var gv = document.getElementById('gateView');
      var W = window.innerWidth, H = window.innerHeight;
      var PH = phrases(SETS[si]);
      var roots = [].slice.call(gv.querySelectorAll('.gad-aircraft-col, .g8-board-info-row, .gad-map-col-v2 .v2-rc-shelf-asleft, .gate-screen, .gwc'));
      var seenNode = new Set();
      roots.forEach(function (root) {
        var tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null), n;
        while ((n = tw.nextNode())) {
          if (seenNode.has(n)) continue; seenNode.add(n);
          var txt = n.nodeValue.replace(/\\s+/g, ' ').trim();
          if (!txt) continue;
          var pe = n.parentElement;
          if (!pe || pe.closest('.leaflet-container, .gate-bg, svg')) continue;
          var cs = getComputedStyle(pe);
          if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) continue;
          var rg = document.createRange(); rg.selectNodeContents(n);
          var rs = vis(rg.getClientRects());
          if (!rs.length) continue;
          var label = JSON.stringify(txt.slice(0, 40));
          // one line: a phrase of the board, or a line of the Welcome card,
          // or a half of a status or a caption
          var isPhrase = PH[txt.toLowerCase()] === 1 || !!pe.closest('.gwc-ph, .v2-fi-st2, .v2-fi-lbl-en, .v2-fi-lbl-2');
          if (isPhrase && !pe.closest('.v2-fi-code, .v2-fi-sep')) {
            var tops = [];
            rs.forEach(function (q) { if (!tops.some(function (t) { return Math.abs(t - q.top) < q.height * 0.5; })) tops.push(q.top); });
            if (tops.length > 1) out.push(label + ' is cut over ' + tops.length + ' lines');
          }
          // nothing clipped: inside every box that clips it, and the screen
          var fsz = parseFloat(cs.fontSize) || 0;
          rs.forEach(function (q) {
            if (q.left < -0.5 || q.right > W + 0.5 || q.top < -0.5 || q.bottom > H + 0.5) out.push(label + ' runs off the screen');
            for (var a = pe; a && a !== document.body; a = a.parentElement) {
              var acs = getComputedStyle(a);
              var cx = acs.overflowX !== 'visible', cy = acs.overflowY !== 'visible';
              if (!cx && !cy) continue;
              var b = a.getBoundingClientRect();
              var L0 = b.left + a.clientLeft, T0 = b.top + a.clientTop;
              if (cx && (q.left < L0 - 1 || q.right > L0 + a.clientWidth + 1)) { out.push(label + ' is clipped across by ' + (a.className && a.className.baseVal == null ? String(a.className).split(' ')[0] : a.tagName)); break; }
              // (down, the letters are held to their em: a line box of 1.1 em
              // holds its letters, while the text box is the whole height of
              // the face, accents and all, and stands past it)
              var slack = Math.max(0, (q.height - fsz) / 2) + 1;
              if (cy && (q.top < T0 - slack || q.bottom > T0 + a.clientHeight + slack)) { out.push(label + ' is clipped down by ' + (a.className && a.className.baseVal == null ? String(a.className).split(' ')[0] : a.tagName)); break; }
            }
          });
          if (pe.getAttribute('data-fx-over') || (pe.closest('[data-fx-over]') && pe.closest('.v2-fi-title, .gate-arr-card'))) out.push(label + ': its fitter reports it does not fit');
        }
      });
      // the orbs of the rail, and of the shelves across the top while
      // boarding: inside their column, the code clear of the city, the flight
      // number clear of the orb
      var rows = [].slice.call(gv.querySelectorAll('.gad-aircraft-col .v2-flightinfo-block > .v2-fi-row'))
        .concat([].slice.call(gv.querySelectorAll('.g8-board-info-row .v2-flightinfo-block > .v2-fi-row')));
      rows.forEach(function (row, ri) {
        var orb = row.querySelector('.v2-fi-iconcol > .v2-fi-icon-wrap');
        var tc = row.querySelector('.v2-fi-textcol');
        var bir = !row.closest('.gad-aircraft-col');
        var col = bir ? row : row.closest('.gad-aircraft-col');
        if (!orb || !tc || !col) return;
        var O = orb.getBoundingClientRect(), T = tc.getBoundingClientRect(), C = col.getBoundingClientRect();
        if (!(O.width > 0.5)) return;
        var rn = (bir ? 'shelf ' : 'row ') + ri;
        sizes[(bir ? 'bir-orb' : 'orb') + ri] = [r1(O.width), r1(O.height)];
        if (O.left < C.left - 0.5 || O.right > C.right + 0.5) out.push(rn + ': the orb is cut at the ' + (bir ? 'shelf' : 'rail') + ' (' + r1(O.left) + '-' + r1(O.right) + ' in ' + r1(C.left) + '-' + r1(C.right) + ')');
        if (O.right > T.left + 0.5) out.push(rn + ': the orb runs ' + r1(O.right - T.left) + 'px into the text column');
        // the ink of the value beside the orb, clear of it
        var vv = row.querySelector('.v2-fi-value');
        if (vv) {
          var vr = document.createRange(); vr.selectNodeContents(vv);
          var VQ = vis(vr.getClientRects()).filter(function (q) { return q.bottom > O.top && q.top < O.bottom; });
          if (VQ.length) {
            var vgap = Math.min.apply(null, VQ.map(function (q) { return q.left; })) - O.right;
            if (vgap < 2) out.push(rn + ': the value ' + JSON.stringify(vv.textContent.trim().slice(0, 20)) + ' runs into the orb (' + r1(vgap) + 'px)');
          }
        }
        var fn = row.querySelector('.v2-fi-flight-number');
        if (fn) {
          var F = fn.getBoundingClientRect();
          info.flight = r1(F.left - O.right);
          if (F.left < O.right && F.right > O.left && F.top < O.bottom && F.bottom > O.top) out.push('the flight number box overlaps the orb by ' + r1(O.right - F.left) + 'px');
        }
        var code = orb.querySelector('.v2-fi-orbcode');
        var dest = row.querySelector('.v2-fi-dest');
        if (code && parseFloat(getComputedStyle(code).fontWeight) < 600) out.push(rn + ': the code ' + JSON.stringify(code.textContent.trim()) + ' is drawn thin on its badge');
        if (code && dest) {
          var cr = document.createRange(); cr.selectNodeContents(code);
          var K = vis(cr.getClientRects())[0];
          var dr = document.createRange(); dr.selectNodeContents(dest);
          var D = vis(dr.getClientRects()).filter(function (q) { return q.bottom > O.top && q.top < O.bottom; });
          if (K) {
            sizes.orbcode = [r1(parseFloat(getComputedStyle(code).fontSize) * (O.width / (orb.offsetWidth || O.width)))];
            if (K.left < O.left - 0.5 || K.right > O.right + 0.5) out.push('the code ' + JSON.stringify(code.textContent.trim()) + ' runs out of its orb');
            if (D.length) {
              var gap = Math.min.apply(null, D.map(function (q) { return q.left; })) - K.right;
              info.codeGap = r1(gap);
              if (gap < 6) out.push('the code and the city run together (' + r1(gap) + 'px apart)');
            }
          }
        }
      });
      // the sizes to hold turned against upright: type and boxes written by
      // the board, in each surface
      var put = function (key, el, box) {
        if (!el) return;
        var b = el.getBoundingClientRect();
        if (!(b.width > 0.5)) return;
        sizes[key] = box ? [r1(b.width), r1(b.height)] : [r1(parseFloat(getComputedStyle(el).fontSize))];
      };
      put('band-logo', gv.querySelector('.g8-r1-logoslot'), true);
      put('emblem-img', gv.querySelector('.gad-aircraft-col .v2-fi-emblem-img'), true);
      [].forEach.call(gv.querySelectorAll('.gad-aircraft-col .v2-fi-value'), function (v, i) { put('value' + i, v); });
      var card = gv.querySelector('.gate-arr-card');
      if (card) {
        [].forEach.call(card.children, function (c, i) { put('arr' + i, c); });
        put('arr-orb', card.querySelector('.gl-gc-orb'), true);
      }
      if (gv.querySelector('.gate-screen') && !card) {
        put('empty-time', gv.querySelector('#dedicatedEmptyTime'));
        put('empty-name', gv.querySelector('.ffn-foot-name > div'));
      }
      var gwc = gv.querySelector('.gwc');
      if (gwc) {
        info.welcome = 1;
        [].forEach.call(gwc.querySelectorAll('.gwc-ph'), function (p, i) { put('gwc-ph' + i, p); });
        put('gwc-mid', gwc.querySelector('.gwc-mid'), true);
      }
      return { problems: out, sizes: sizes, info: info };
    },
    // the wide gate: none of the tall rules may apply
    wide: function () {
      var out = [], gv = document.getElementById('gateView');
      var de = document.documentElement;
      if (getComputedStyle(de).getPropertyValue('--oc-tvh').trim()) out.push('the turned units are defined on an upright page');
      if (/var\\(--oc-t/.test(gv.innerHTML)) out.push('a size written by the board was rewritten on an upright page');
      [].forEach.call(gv.querySelectorAll('.gad-aircraft-col .v2-fi-iconcol > .v2-fi-icon-wrap'), function (o) {
        if (o.style.getPropertyValue('transform') || o.style.getPropertyValue('scale') || o.dataset.tallScale) out.push('a rail orb is scaled on a wide gate');
      });
      if (gv.querySelector('.g8-fi-row-stack')) out.push('a card is stacked on a wide gate');
      if (gv.querySelector('.gate-arr-card .gac-kick, .gate-arr-card .gac-verb, .gate-arr-card .fx-unit')) out.push('the arrival card is written as on a tall gate');
      var row = gv.querySelector('.gad-aircraft-col .v2-flightinfo-block > .v2-fi-row');
      if (row) {
        var g = getComputedStyle(row).gridTemplateColumns.split(' ').map(parseFloat);
        if (!(g.length === 2 && Math.abs(g[0] / (g[0] + g[1]) - 0.25) < 0.01)) out.push('the rail grid is ' + getComputedStyle(row).gridTemplateColumns + ', not 25% 75%');
      }
      var st = gv.querySelector('.gad-aircraft-col .v2-fi-st2');
      if (st && getComputedStyle(st).whiteSpace === 'nowrap') out.push('the tall status rule applies on a wide gate');
      var dt = gv.querySelector('.gad-aircraft-col .v2-fi-dest');
      var dtitle = dt && dt.parentElement && dt.parentElement.querySelector('.v2-fi-title');
      if (dtitle && (dtitle.querySelector('.v2-fi-lbl-2') || !dtitle.querySelector('.v2-fi-lbl-en .v2-fi-sep'))) out.push('the Destination caption is not the one piece a wide gate draws');
      return out;
    }
  };
  return 1;
})()`;

const TALL = [[1080, 1920], [1050, 1680]];
const MODES = ['', '&rot=90', '&rot=270'];
const WIDE = [[1680, 1050], [1920, 1080]];

// THE CLOCK EVERY PAGE STARTS AT. The sizes of a turned page are held against
// those of an upright page drawn minutes before it, and the board writes real
// times: on the real clock the upright page could draw 9:59PM and the turned
// one 10:00PM, a wider time in a smaller size, and the test failed for it.
// Each page starts at the same time of today (13:20 UTC, so the demonstration
// departure and its delay are both four-digit times at Moncton) and runs on.
const CLOCK = new Date(new Date().toISOString().slice(0, 10) + 'T13:20:05Z').getTime();
const pinClock = (start) => `(function () {
  var Real = Date, shift = ${Number(start)} - Real.now();
  function Pinned(a, b, c, d, e, f, g) {
    var n = arguments.length;
    if (!(this instanceof Pinned)) return new Real(Real.now() + shift).toString();
    if (n === 0) return new Real(Real.now() + shift);
    if (n === 1) return new Real(a);
    return new Real(a, b, c === undefined ? 1 : c, d || 0, e || 0, f || 0, g || 0);
  }
  Pinned.prototype = Real.prototype; Pinned.UTC = Real.UTC; Pinned.parse = Real.parse;
  Pinned.now = function () { return Real.now() + shift; };
  window.Date = Pinned;
})()`;

async function openGate(b, port, w, h, q, noRail, start = CLOCK) {
  const { targetInfos } = await b.send('Target.getTargets');
  const page = targetInfos.find((x) => x.type === 'page');
  const tid = page ? page.targetId : (await b.send('Target.createTarget', { url: 'about:blank' })).targetId;
  const { sessionId } = await b.send('Target.attachToTarget', { targetId: tid, flatten: true });
  const S = (m, p, ms) => b.send(m, p, sessionId, ms);
  const ev = async (expression, ms) => {
    const r = await S('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, ms);
    if (r && r.exceptionDetails) throw new Error('page threw: ' + JSON.stringify(r.exceptionDetails).slice(0, 400));
    return r && r.result && r.result.value;
  };
  await S('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  await S('Emulation.setFocusEmulationEnabled', { enabled: true });
  await S('Page.enable'); await S('Runtime.enable');
  await S('Page.addScriptToEvaluateOnNewDocument', { source: pinClock(start) });
  await S('Page.navigate', { url: `http://127.0.0.1:${port}/gids.html?ap=YQM&mode=demo&gate=4${q}` });
  const up = await ev(`new Promise(function (res) { var t0 = Date.now(), held = false; (function poll() {
    try { if (!held && Date.now() - t0 > 3000 && typeof loadDemo === 'function' && data
        && (window._initialFetchDone === true || Date.now() - t0 > 50000)) { held = true; LIVE_MODE = false; loadDemo(); } } catch (e) {}
    try { if (held && typeof gateAutofit === 'function' && typeof renderDedicatedScreen === 'function' && window._gateCurrentFlight
      && (${noRail ? 'true' : 'false'} || document.querySelector('.gad-aircraft-col .v2-fi-row')) && document.fonts && document.fonts.status === 'loaded') return res(1); } catch (e) {}
    if (Date.now() - t0 > 65000) return res(0); setTimeout(poll, 400); })(); })`, 75000);
  return { ev, up };
}

test('a tall gate, upright or turned: every phrase whole, nothing clipped, the orb in its column, the same sizes either way up', { timeout: 30 * 60 * 1000 }, async (t) => {
  const { serve, browser, CHROME } = await import(HARNESS);
  if (!CHROME) { t.skip('no Chrome or Chromium installed'); return; }
  const server = await serve();
  const port = server.address().port;
  const findings = [];
  const seen = [];
  const upright = new Map();
  let welcome = 0, birSeen = 0, statusSeen = 0;
  const runTall = async (w, h, q) => {
    const b = await browser(300);
    try {
      // a turned screen is a wide panel standing on its side: the window is
      // wide, and the page is laid out tall inside it
      const { ev, up } = await openGate(b, port, q ? h : w, q ? w : h, q);
      const mode = q ? q.slice(1) : 'upright';
      assert.equal(up, 1, `${w}x${h} ${mode}: the gate came up`);
      assert.equal(await ev(PAGE), 1);
      assert.equal(await ev('window.innerHeight > window.innerWidth'), true, `${w}x${h} ${mode}: the page is laid out tall`);
      const nSets = await ev('window.__tallT.sets'), nStates = await ev('window.__tallT.states');
      const takeover = await ev('window.__tallT.takeover');
      const one = async (si, set, k, p, st) => {
        const kind = await ev(`window.__tallT.show(${k | 0}, ${p | 0}, ${st | 0})`, 30000);
        const place = await ev(`window.__tallT.placeName(${p | 0})`);
        const r = await ev(`window.__tallT.judge(${si | 0})`);
        const id = `${w}x${h} ${mode} ${set} ${kind} ${place}`;
        seen.push(`${id}: ${JSON.stringify(r.info)}`);
        if (r.info.welcome) welcome++;
        if (/^(boarding|final|gateclosed)$/.test(kind)) {
          if (r.sizes['bir-orb0']) birSeen++;
          else findings.push(`${id}: the board-info row is not on the screen`);
        }
        for (const pr of r.problems) findings.push(`${id}: ${pr}`);
        const key = `${w}x${h} ${set} ${kind}`;
        if (!q) upright.set(key, r.sizes);
        else if (upright.has(key)) {
          const u = upright.get(key);
          for (const [name, v] of Object.entries(r.sizes)) {
            if (!u[name]) continue;
            const tol = v.length === 1 ? 0.6 : 2;
            if (v.some((x, i) => Math.abs(x - u[name][i]) > tol)) findings.push(`${id}: ${name} is ${v.join('x')} turned, ${u[name].join('x')} upright`);
          }
        }
      };
      for (let si = 0; si < nSets; si++) {
        const set = await ev(`window.__tallT.setLangs(${si | 0})`);
        await ev('new Promise(function (r) { setTimeout(r, 700); })');
        for (let k = 0; k < nStates; k++) await one(si, set, k, (si * nStates + k) % 6, -1);
      }
      // boarding, final call and gate closed, in the two longest pairs (after
      // every other state, so nothing of a takeover stays behind on them)
      for (const si of [0, 1]) {
        const set = await ev(`window.__tallT.setLangs(${si | 0})`);
        await ev('new Promise(function (r) { setTimeout(r, 700); })');
        for (const k of takeover) await one(si, set, k, 0, -1);
      }
      // every other word of the status shelf, at the narrower tall size,
      // upright: on one line and fitted, never cut (each line is nowrap);
      // and a cancelled flight, past which the gate moves on
      if (!q && w === 1050) {
        const nSt = await ev('window.__tallT.statuses');
        for (const si of [0, 1, 2, 4]) {
          const set = await ev(`window.__tallT.setLangs(${si | 0})`);
          await ev('new Promise(function (r) { setTimeout(r, 700); })');
          for (let s = 0; s < nSt; s++) {
            await one(si, set, 0, 3, s);
            if (await ev(`window.__tallT.statusShown(${s | 0})`)) statusSeen++;
          }
        }
      }
      // A WIDER ARABIC FACE. The faces a screen has for Arabic differ (the
      // Linux runners of CI draw it wider than a Mac): spaced out here to
      // stand in for a wide one, the status must still be fitted, not cut.
      // A right-to-left line runs out to the left, where scrollWidth does
      // not reach, unless the line is as wide as its words (gate-display.css).
      if (!q && w === 1080) {
        await ev('window.__tallT.setLangs(4)');
        await ev(`(function () { var st = document.createElement('style'); st.id = 'tall-wide-ar';
          st.textContent = 'html body' + new Array(61).join(':not(#_)') + ' .gad-aircraft-col .v2-fi-value .v2-fi-st2[lang="ar"]{letter-spacing:20px !important}';
          document.head.appendChild(st); return 1; })()`);
        await ev('new Promise(function (r) { setTimeout(r, 700); })');
        for (const k of [0, 1]) {
          const kind = await ev(`window.__tallT.show(${k | 0}, 2)`, 30000);
          const r = await ev('window.__tallT.judge(4)');
          seen.push(`${w}x${h} ${mode} ar,en wider Arabic face ${kind}: ${JSON.stringify(r.info)}`);
          for (const pr of r.problems) findings.push(`${w}x${h} ${mode} ar,en ${kind} with a wider Arabic face: ${pr}`);
        }
        await ev(`(function () { var st = document.getElementById('tall-wide-ar'); if (st) st.remove(); return 1; })()`);
      }
    } finally {
      b.close();
    }
  };
  const wide = [];
  const runWide = async (w, h, narrow) => {
    const b = await browser(300);
    try {
      const { ev, up } = await openGate(b, port, w, h, '', narrow);
      assert.equal(up, 1, `${w}x${h}: the gate came up`);
      assert.equal(await ev(PAGE), 1);
      await ev('window.__tallT.setLangs(0)');
      if (narrow) assert.equal(await ev('window.innerHeight > window.innerWidth && window.innerWidth < 700'), true, `${w}x${h}: a narrow window standing up`);
      for (const k of (narrow ? [0, 3] : [0, 2, 3])) {
        await ev(`window.__tallT.show(${k | 0}, 0)`, 30000);
        // in a narrow window the arrival card is on the screen, and must be
        // written as on a wide gate (it was written as on a tall one)
        if (narrow && k === 3 && !(await ev("!!document.querySelector('#gateView .gate-arr-card')"))) wide.push(`${w}x${h}: the arrival card is not on the screen`);
        for (const pr of await ev('window.__tallT.wide()')) wide.push(`${w}x${h} ${k}: ${pr}`);
      }
    } finally {
      b.close();
    }
  };
  try {
    for (const [w, h] of TALL) for (const q of MODES) await runTall(w, h, q);
    for (const [w, h] of WIDE) await runWide(w, h);
    await runWide(390, 844, true);
  } finally {
    server.close();
  }
  if (process.env.TALL_GATE_LOG) fs.writeFileSync(process.env.TALL_GATE_LOG, seen.join('\n') + '\n\n' + findings.join('\n') + '\n' + wide.join('\n') + '\n');
  assert.ok(seen.length >= TALL.length * MODES.length * 5 * 5, 'every case was drawn: ' + seen.length);
  assert.ok(welcome > 0, 'the Welcome card was on the screen in at least one case');
  assert.equal(birSeen, TALL.length * MODES.length * 2 * 3, 'the board-info row was drawn in every boarding, final call and gate closed case');
  assert.equal(statusSeen, 4 * 2, 'early and scheduled were drawn on the status shelf of the flight at the gate');
  assert.deepEqual(findings, [], '\n' + findings.slice(0, 60).join('\n'));
  assert.deepEqual(wide, [], '\n' + wide.join('\n'));
});

// What makes the wide gate safe, in the source: every tall rule sits under a
// tall media query or behind a tall check, and the turned page alone
// rewrites the sizes the board writes.
test('the tall rules are written for tall and turned pages only', () => {
  const css = fs.readFileSync(path.join(ROOT, 'css', 'gate-display.css'), 'utf8');
  const at = css.indexOf('/* v24254 — A TALL GATE KEEPS EVERY PHRASE WHOLE');
  assert.ok(at > 0, 'the tall block is in gate-display.css');
  const media = css.slice(at, css.indexOf('/* v24254 — THE YOUR AIRCRAFT CARD STACKS'));
  assert.match(media, /@media \(orientation: portrait\) and \(min-width: 700px\) \{/);
  for (const sel of ['.v2-fi-value .v2-fi-st2', '.gad-aircraft-col .v2-flightinfo-block > .v2-fi-row', '.g8-board-info-row .v2-flightinfo-block > .v2-fi-row', '.g8-fi-title-2line .v2-fi-lbl-2 .v2-fi-sep']) {
    const i = media.indexOf(sel);
    assert.ok(i > media.indexOf('@media'), sel + ' is inside the tall media rule');
  }
  const st2 = media.slice(media.indexOf('.v2-fi-value .v2-fi-st2'), media.indexOf('}', media.indexOf('.v2-fi-value .v2-fi-st2')));
  for (const d of ['white-space: nowrap !important', 'width: max-content !important', 'min-width: 100% !important']) {
    assert.ok(st2.includes(d), 'the tall status line has ' + d + ' (a right-to-left line runs out where the fitter measures)');
  }
  const core = fs.readFileSync(path.join(ROOT, 'js', 'fids-core.js'), 'utf8');
  const orbs = core.slice(core.indexOf('function _gateTallOrbs('), core.indexOf('function _gateTallOrbs(') + 1600);
  assert.match(orbs, /var tall = H > W && W >= 700;/);
  // the scale is a transform: the scale property is Chrome 104 and later,
  // and some kiosks are older, where it did nothing (the orb stayed 92px)
  assert.match(orbs, /o\.style\.setProperty\('transform', 'scale\(' \+ v \+ '\)', 'important'\)/);
  assert.match(orbs, /o\.style\.removeProperty\('transform'\)/);
  assert.doesNotMatch(orbs, /setProperty\('scale'|removeProperty\('scale'\)/, 'no orb is scaled with the scale property');
  assert.match(orbs, /\.g8-board-info-row \.v2-fi-iconcol > \.v2-fi-icon-badge, \.g8-board-info-row \.v2-fi-iconcol > \.v2-fi-emblem-wrap/, 'the shelves across the top are held to their columns too');
  // a narrow window standing up (a phone, a small preview) is not a tall gate:
  // the tall rules of gate-display.css start at 700px wide
  assert.match(core, /var _railTall = \(window\.innerHeight \|\| 0\) > \(window\.innerWidth \|\| 0\) && \(window\.innerWidth \|\| 0\) >= 700;\s*\n\s*var _destPair = _railTall \? _railPair\('dest'\) : \[_destLabel, ''\];/);
  assert.match(core, /_gateTitleFit\(root\);\s*\n\s*_gateTallOrbs\(root\);/);
  const card = core.slice(core.indexOf('function _gateArrivalOnlyHtml('), core.indexOf('function _gateLaterKeyNow('));
  assert.match(card, /var tallCard = \(window\.innerHeight \|\| 0\) > \(window\.innerWidth \|\| 0\) && \(window\.innerWidth \|\| 0\) >= 700;/);
  assert.match(card, /var bar = tallCard \? ' <span class="fx-brk">\|<\/span> ' : ' \| ';/, 'a wide gate keeps its plain bar');
  const gids = fs.readFileSync(path.join(ROOT, 'gids.html'), 'utf8');
  const turned = gids.slice(gids.indexOf("if (rot === '90' || rot === '270') {"), gids.indexOf("} else if (orient === 'portrait') {"));
  assert.match(turned, /var vvar = function \(v\)/, 'the size rewrite is in the turned branch');
  assert.match(turned, /html\.fids-rot90,html\.fids-rot270\{/);
  // the many plain px sizes the fitters write are passed by on the cheap
  // test first, before the stylesheet rule is asked for
  assert.equal((turned.match(/\(hasV\(v\) && !this\.parentRule\)/g) || []).length, 2, 'setProperty and cssText test the value before the rule');
  // the rewrite itself, run as the page runs it
  const vsrc = /var vvar = function \(v\) \{[\s\S]*?\n {8}\};/.exec(turned);
  assert.ok(vsrc, 'the rewrite is found');
  const ctx = vm.createContext({});
  vm.runInContext(vsrc[0] + '\nthis.vvar = vvar;', ctx);
  const cases = [
    ['5vh', 'calc(5 * var(--oc-tvh))'],
    ['clamp(36px,3vw,56px)', 'clamp(36px,calc(3 * var(--oc-tvw)),56px)'],
    ['margin:-2vh 1.5vw', 'margin:calc(-2 * var(--oc-tvh)) calc(1.5 * var(--oc-tvw))'],
    ['translate(-50%,-2vh)', 'translate(-50%,calc(-2 * var(--oc-tvh)))'],
    ['height:.5svh', 'height:calc(.5 * var(--oc-tsvh))'],
    ['calc(100dvh - 12vh)', 'calc(calc(100 * var(--oc-tdvh)) - calc(12 * var(--oc-tvh)))'],
    ['--x-2vh:1px;a2vh', '--x-2vh:1px;a2vh'],
    ['width:12px', 'width:12px'],
  ];
  for (const [inp, out] of cases) {
    assert.equal(ctx.vvar(inp), out, 'the turned size of ' + inp);
    assert.equal(ctx.vvar(ctx.vvar(inp)), out, 'turned twice, ' + inp + ' stays the same');
  }
  // and every vw or vh size the board writes in fids-core goes through a
  // path the turned page rewrites (setProperty, cssText, a style attribute,
  // markup): never a plain assignment, which it cannot see. The hotel ad
  // name (clamp(36px,3vw,56px)) was one, 56px turned against 36px upright.
  assert.match(core, /name\.style\.setProperty\('font-size','clamp\(36px,3vw,56px\)'\)/);
  const plain = core.split('\n').filter((l) => /\.style\.[A-Za-z]+\s*=\s*(['"])[^'"]*\d[sld]?v[wh]\b[^'"]*\1/.test(l)
    || /\.style\.[A-Za-z]+\s*=[^;]*\+\s*(['"])[sld]?v[wh]\1/.test(l));
  assert.deepEqual(plain, [], 'a vw or vh size set by plain assignment');
});
