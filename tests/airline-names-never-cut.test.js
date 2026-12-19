'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// v24263 — NO AIRLINE NAME IS CUT ON THE DEPARTURES AND ARRIVALS LISTS.
//
// An airline with no lettering file (or whose file did not load) has its name
// typed in its cell. Seen on the walls: "Contour Airlin..." at 1920x1080,
// "Eastern Air E..." and "GlobalX Airli..." at 1680x1050. Three faults:
//   1. the old fitter compared whole pixels (scrollWidth with clientWidth).
//      Contour Airlines is 198.203px wide in a 198px box: 198 against 198
//      read as fitting, and the browser cut the name for good;
//   2. it ran on a 2 s timer while the rows are rebuilt every 12 s, so every
//      longer name was drawn cut first and smaller a second later, on every
//      slide;
//   3. the search for a size returned a rounded size it had not measured, and
//      a face can be wider there than at the size that was measured.
//
// The first tests read the code. The last draws the real board in headless
// Chrome (tests/render/words.mjs serve/browser: no host but this checkout can
// be reached) with the feed answered from inside the page, and types the
// longest names of the board's own tables at 1920x1080, 1680x1050 and 1280x720
// (where most names stand on two lines), on Small, Medium and Large rows, then
// takes the lettering files of three airlines away. It skips when no Chrome is
// installed.
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ROOT = path.join(__dirname, '..', 'fids-current');
const CORE = fs.readFileSync(path.join(ROOT, 'js', 'fids-core.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'css', 'display-overrides.css'), 'utf8');
const HARNESS = pathToFileURL(path.join(__dirname, 'render', 'words.mjs')).href;

function fnSource(name) {
  const at = CORE.indexOf('function ' + name + '(');
  assert.ok(at >= 0, name + ' must exist');
  let depth = 0;
  for (let j = CORE.indexOf('{', at); j < CORE.length; j++) {
    if (CORE[j] === '{') depth++;
    else if (CORE[j] === '}' && --depth === 0) return CORE.slice(at, j + 1);
  }
  throw new Error('unterminated ' + name);
}

test('one fitter has the typed name of a row, and the two-second scan does not', () => {
  const at = CORE.indexOf('var FIDS_FIT_RULES = [');
  const rules = CORE.slice(at, CORE.indexOf('\n];', at));
  assert.match(rules, /^\s*_FIDS_ROW_NAME_FIT,$/m, 'the rule of the row name is one of the shared rules');
  assert.match(CORE, /var _FIDS_ROW_NAME_FIT = \{ sel: '#fidsTable tbody \.fids-airline-name', box: '\.fids-airline-wordmark-slot', lines: 2, keep: 1, h: _fxBoardCellH, hWrap: true \};/);
  assert.ok(CORE.indexOf('var _FIDS_ROW_NAME_FIT = {') < at, 'and exists before the list that holds it');
  // two fitters on one name see-saw: the scan that reads whole pixels left it
  const scan = fnSource('_scanAndUpgrade').replace(/^\s*\/\/.*$/gm, '');
  assert.doesNotMatch(scan, /fids-airline-name/, 'the whole-pixel scan never touches the name of a row');
});

test('the names are fitted in the task that draws the rows, before they are painted', () => {
  const at = CORE.indexOf('tbody.innerHTML = _newHtml;');
  assert.ok(at > 0);
  const after = CORE.slice(at, CORE.indexOf('window.flightsDep =', at));   // the rest of render() that is about the table
  const cols = after.indexOf('_fidsDestColumn()'), fit = after.indexOf("_fidsFitRowNames(document.getElementById('fidsTable'))"), timer = after.indexOf('setTimeout');
  assert.ok(cols > 0 && fit > cols, 'after the columns have their widths');
  assert.ok(timer < 0 || fit < timer, 'and not from a timer: the new rows would be painted once with a cut name');
});

test('a lettering that does not load becomes a whole name: asked once more, then typed and fitted at once', () => {
  const body = CORE.slice(CORE.indexOf('const _airlineLabelHtml = '), CORE.indexOf("const airlineCellHtml = '<td"));
  assert.equal((body.match(/onerror="fidsRowMarkFail\(this\)"/g) || []).length, 2, 'both pictures of a row name fail the same way');
  assert.doesNotMatch(body, /outerHTML/);
  const f = fnSource('fidsRowMarkFail');
  assert.match(f, /dataset\.r = '1'/);
  assert.match(f, /span\.textContent = img\.getAttribute\('alt'\)/, 'as text, never as markup');
  assert.match(f, /fidsFitText\(span, _FIDS_ROW_NAME_FIT\)/);
  assert.match(f, /classList\.add\('fids-cell-typed'\)/);
  assert.match(CSS, /#fidsTable \.td-airline \.fids-cell-airline\.fids-cell-typed \{\s*grid-template-columns: var\(--fids-logo-tile-size\) minmax\(0, 1fr\) !important;/,
    'a typed name has the whole column beside the mark');
  assert.match(CSS, /html #fidsTable \.fids-airline-name \{ font-size-adjust: none; \}/, 'and the width its size says');
  // the box of the name is as tall as its line: clipping there shaves the tails of g and y (AC Nord)
  assert.match(CSS, /html #fidsTable td\.td-airline \.fids-cell-typed \.fids-airline-name \{[^}]*overflow: visible !important;/);
  // two lines stand above the line between two rows (measured on the board, below)
  assert.match(CSS, /html #fidsTable td\.td-airline \.fids-cell-typed \.fids-airline-name\.fx-wrap \{ margin-top: -4px !important; \}/);
  assert.match(CSS, /html #fidsTable \.td-airline \.fids-cell-typed > \.fids-airline-wordmark-slot \{[^}]*overflow: clip visible !important;/);
});

test('the search never answers with a size it did not measure as fitting', () => {
  const search = new Function('return (' + fnSource('_fxSearch') + ');')();
  // a face five percent narrower from 16.8px to 17px, as measured on the board
  // (Norse Atlantic Airways, a 178.766px box): 16.75 does not hold, 16.8 does
  const em = (p) => (p >= 16.8 && p < 17.02 ? 10.538 : 11.07);
  const fits = (p) => em(p) * p <= 178.766;
  assert.equal(fits(16.75), false);
  assert.ok(fits(16.9));
  for (let hi = 18; hi <= 30; hi += 0.125) {
    const q = search(13.75, hi, fits);
    assert.ok(q >= 13.75 && fits(q), `from ${hi}px it answered ${q}px, which is ${(em(q) * q).toFixed(1)}px wide`);
  }
  // where the quarter pixel holds it is still the answer, and no fit is still 0
  assert.equal(search(12, 26, (p) => p <= 20.1), 20);
  assert.equal(search(12, 26, () => false), 0);
  assert.equal(search(12, 26, () => true) >= 25.75, true);
});

// ── on the screen ─────────────────────────────────────────────────────────
// the feed, answered from inside the page: ten flights of the airport asked for
const STUB = `(function () {
  var real = window.fetch;
  function rows(home, arr) {
    var out = [];
    for (var i = 0; i < 10; i++) {
      var d = new Date(Date.now() + (20 + i * 5) * 60000).toISOString().slice(0, 16), t = { local: d.replace('T', ' ') + '+00:00', utc: d.replace('T', ' ') + 'Z' };
      var al = { iata: 'XK', icao: null, name: 'Air Corsica' };
      var mine = { airport: { iata: home, icao: null, name: home }, gate: String(i + 1), scheduledTime: t, airline: al, quality: ['Live'] };
      var other = { airport: { iata: 'ATL', icao: null, name: 'Atlanta' }, scheduledTime: t, airline: al, quality: ['Live'] };
      out.push({ number: 'XK' + (300 + i), callSign: null, status: 'scheduled', codeshareStatus: 'IsOperator', isCargo: false, airline: al, departure: arr ? other : mine, arrival: arr ? mine : other });
    }
    return arr ? { arrivals: out } : { departures: out };
  }
  window.fetch = function (input) {
    var u = String((input && input.url) || input || '');
    if (/workers\\.dev|orionconnected/.test(u)) {
      if (window.__held) return new Promise(function () {});   // the test has the rows now: no later answer may replace them
      var w = /\\/flights\\/airports\\/iata\\/([A-Z]{3})\\//.exec(u);
      return Promise.resolve(w ? new Response(JSON.stringify(rows(w[1], /direction=Arrival/.test(u))), { status: 200, headers: { 'Content-Type': 'application/json', 'X-Feed-State': 'live' } }) : new Response('', { status: 404 }));
    }
    return real.apply(this, arguments);
  };
})()`;

// every typed name on the list: its size, its lines, how far its letters run past what clips them,
// how far its ink (the top of a capital, the tail of a y) is from the end of its row, and how much of it
// is past what clips it above and below
const NAMES = `(function () {
  return [].map.call(document.querySelectorAll('#fidsTable tbody .fids-airline-name'), function (el) {
    var t = el.firstChild, g = document.createRange(), tr = el.closest('tr').getBoundingClientRect(), L = 1e9, R = -1e9, T = 1e9, B = -1e9, tops = {}, broken = 0;
    g.selectNodeContents(el);
    [].forEach.call(g.getClientRects(), function (q) { if (q.width < 0.5) return; L = Math.min(L, q.left); R = Math.max(R, q.right); T = Math.min(T, q.top); B = Math.max(B, q.bottom); tops[Math.round(q.top)] = 1; });
    var r = /[^\\s-]+/g, m;
    while ((m = r.exec(t.nodeValue))) { g.setStart(t, m.index); g.setEnd(t, m.index + m[0].length); if ([].filter.call(g.getClientRects(), function (q) { return q.width > 0.5; }).length > 1) broken++; }
    var cs = getComputedStyle(el), cv = window.__cv || (window.__cv = document.createElement('canvas').getContext('2d')), hi = 1e9, lo = -1e9;
    cv.font = cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily; r.lastIndex = 0;
    while ((m = r.exec(t.nodeValue))) { g.setStart(t, m.index); g.setEnd(t, m.index + m[0].length); var k = cv.measureText(m[0]), bl = g.getBoundingClientRect().bottom - k.fontBoundingBoxDescent; hi = Math.min(hi, bl - k.actualBoundingBoxAscent); lo = Math.max(lo, bl + k.actualBoundingBoxDescent); }
    var ceil = -1e9, foot = 1e9, left = -1e9, right = el.closest('td').getBoundingClientRect().right;
    for (var a = el; a && a.tagName !== 'TABLE'; a = a.parentElement) {
      var b = a.getBoundingClientRect(), s = getComputedStyle(a);
      if (s.overflowY !== 'visible') { ceil = Math.max(ceil, b.top); foot = Math.min(foot, b.bottom); }
      if (s.overflowX === 'visible') continue;
      left = Math.max(left, b.left); right = Math.min(right, b.right);
    }
    return { t: el.textContent, px: parseFloat(getComputedStyle(el).fontSize), lines: Object.keys(tops).length, w: R - L, cut: Math.max(R - right, left - L), tall: (B - T) - tr.height, broken: broken, inkEnd: tr.bottom - lo, shaved: Math.max(ceil - hi, lo - foot), clips: cs.overflowY !== 'visible' };
  });
})()`;

test('on the board at 1920x1080, 1680x1050 and 1280x720, in three row sizes: every name whole when it is drawn, and one size after', { timeout: 15 * 60 * 1000 }, async (t) => {
  const { serve, browser, CHROME } = await import(HARNESS);
  if (!CHROME) { t.skip('no Chrome or Chromium installed'); return; }
  const server = await serve();
  const b = await browser(330);
  try {
    const { targetInfos } = await b.send('Target.getTargets');
    const page = targetInfos.find((x) => x.type === 'page');
    const tid = page ? page.targetId : (await b.send('Target.createTarget', { url: 'about:blank' })).targetId;
    const { sessionId } = await b.send('Target.attachToTarget', { targetId: tid, flatten: true });
    const S = (m, p, ms) => b.send(m, p, sessionId, ms);
    const ev = async (expression, ms) => {
      const r = await S('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, (ms || 60000) + 5000);
      if (r && r.exceptionDetails) throw new Error('page threw: ' + JSON.stringify(r.exceptionDetails).slice(0, 400));
      return r && r.result && r.result.value;
    };
    await S('Page.enable'); await S('Runtime.enable');
    await S('Emulation.setFocusEmulationEnabled', { enabled: true });
    await S('Page.addScriptToEvaluateOnNewDocument', { source: STUB });
    for (const [w, h, floor] of [[1920, 1080, 14.25], [1680, 1050, 13.75], [1280, 720, 12]]) {
      const at = `${w}x${h}`;
      await S('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
      await S('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/fids.html?ap=MIA&norotate=1&t=${w}` });
      const up = await ev(`new Promise(function (res) { var t0 = Date.now(); (function poll() {
        try { if (location.search.indexOf('t=${w}') > 0 && window._initialFetchDone === true && data.dep.length > 0 && data.arr.length > 0 && document.querySelector('#fidsTable tbody .fids-airline-name') && document.fonts.status === 'loaded') return res(1); } catch (e) {}
        if (Date.now() - t0 > 60000) return res(0); setTimeout(poll, 100); })(); })`, 65000);
      assert.equal(up, 1, at + ': the board came up with its flights');
      // the list as it draws itself, handed names: no slide and no poll of its own
      const names = await ev(`(function () {
        clearInterval(pageTimer); window.__held = true; window.fetchLive = function () { return Promise.resolve(); };
        var seen = {}, typed = [], all = [];
        [AIRLINE_NAME, _AIRLINE_NAME_OVERRIDE, window.FIDS_SHARED_AIRLINE || {}].forEach(function (tb) { Object.keys(tb).forEach(function (c) {
          var n = tcAirline(tb[c], c); if (!n || seen[n]) return; seen[n] = 1; (IATA_TO_WORDMARK[c] ? all : typed).push([c, tb[c], n]); }); });
        Object.keys(IATA_TO_WORDMARK).forEach(function (c) { delete IATA_TO_WORDMARK[c]; });
        var long = function (a, b) { return b[2].length - a[2].length; };
        var first = ['Contour Airlines', 'Eastern Air Express', 'GlobalX Airlines', 'World Atlantic Airlines', 'PAN AM World Airways Dominicana', 'A.P.G. Distribution Systems'].map(function (n) { return ['ZZ', n, n]; });
        window.__names = first.concat(typed.sort(long).slice(0, 30), all.sort(long).slice(0, 30));
        var tpl = data.dep[0];
        window.__show = function (list) {
          data.dep = list.map(function (x, i) { return Object.assign({}, tpl, { airline: x[0], _airlineName: x[1], flight: 'ZZ' + (100 + i), _sortTs: Date.now() + (20 + i) * 60000, status: 'scheduled' }); });
          mode = 'dep'; currentPage = 0; render();
        };
        return window.__names.length; })()`);
      assert.ok(names >= 60, at + ': ' + names + ' names');
      const got = await ev(`(async function () {
        var two = function () { return new Promise(function (r) { requestAnimationFrame(function () { requestAnimationFrame(r); }); }); };
        var out = [];
        // the board's own face in the three row sizes, then the face that stands tallest in a Small row
        for (var [size, face] of [['small', ''], ['medium', ''], ['large', ''], ['small', 'Cabinet Grotesk Black']]) {
          document.body.setAttribute('data-fids-logo-size', size);
          if (face) {
            document.head.appendChild(document.createElement('style')).textContent = '#fidsTable .fids-airline-name { font-family: "' + face + '" !important; }';
            if (!(await document.fonts.load('20px "' + face + '"')).length) throw new Error('no face ' + face);
          }
          window.dispatchEvent(new Event('resize')); await two();
          for (var i = 0; i < window.__names.length; i += 10) {
            var list = window.__names.slice(i, i + 10), want = list.map(function (x) { return x[2]; }).join(), names = function (l) { return l.map(function (x) { return x.t; }).join(); };
            var drawn, after, n = 0;
            // (an answer already on its way when the test took over can still put its own rows up: shown again)
            do {
              window.__show(list); drawn = ${NAMES}; await two();
              fidsFitAll(document); window.dispatchEvent(new Event('resize')); await two();
              after = ${NAMES};
            } while ((names(drawn) !== want || names(after) !== want) && ++n < 8);
            out.push({ size: size, face: face, rowH: document.querySelector('#fidsTable tbody tr').offsetHeight, want: want, drawn: drawn, after: after });
          }
        }
        document.head.lastElementChild.remove();
        return out; })()`, 300000);   // (27 s in all here, 57 to 85 on a usual CI machine, over 200 on a slow one: the time is no part of what is checked)
      assert.equal(new Set(got.map((s) => s.rowH)).size, 3, at + ': three row heights: ' + got.map((s) => s.rowH));
      const bad = [];
      for (const s of got) {
        for (const l of [s.drawn, s.after]) assert.equal(l.map((x) => x.t).join(), s.want, at + ': every name is on the list');
        for (const x of s.drawn.concat(s.after)) {
          const say = `${s.size} rows, ${s.face}${s.face ? ', ' : ''}${x.t}: ${x.px}px on ${x.lines} line(s), ${x.w.toFixed(1)}px wide`;
          if (x.cut > 0.02) bad.push(say + `, cut by ${x.cut.toFixed(2)}px`);
          if (x.px < floor) bad.push(say + `, under the ${floor}px floor`);
          if (x.lines > 2 || x.tall > 0.5) bad.push(say + ', taller than its row');
          if (x.broken) bad.push(say + ', broken inside a word');
          if (x.clips) bad.push(say + ', in a box that clips the tails of its letters');
          // the last 4px of a row are the line between two rows. Two lines ended 1.5px from the row end, and end
          // 3.5px from it at the least (2.7 here: another system rounds the same face by half a pixel)
          if (x.lines === 2 && x.inkEnd < 2.7) bad.push(say + `, its tails on the line under the row (${x.inkEnd.toFixed(1)}px from its end)`);
          if (x.shaved > 0.02) bad.push(say + `, shaved by ${x.shaved.toFixed(2)}px above or below`);
        }
        s.drawn.forEach((x, i) => { const y = s.after[i]; if (!y || y.px !== x.px || y.lines !== x.lines) bad.push(`${s.size} rows, ${x.t}: ${x.px}px when drawn, ${y && y.px}px after`); });
      }
      assert.deepEqual(bad, [], at + ':\n' + bad.join('\n'));
      for (const face of ['', 'Cabinet Grotesk Black']) assert.ok(got.some((s) => s.face === face && s.drawn.some((x) => x.lines === 2)), at + ': some names are on two lines ' + face);
      const of = (n) => got.filter((s) => s.size === 'small' && !s.face).flatMap((s) => s.drawn).find((x) => x.t === n);
      assert.equal(of('Contour Airlines').lines, 1);
      if (w === 1920) assert.equal(of('Contour Airlines').px, 26, 'at the size of every other typed name');
      // the fraction of a pixel: a box a fifth of a pixel short of the name still never cuts it
      const frac = await ev(`(async function () {
        document.body.setAttribute('data-fids-logo-size', 'small'); window.dispatchEvent(new Event('resize'));
        window.__show(window.__names.slice(0, 1));
        var el = document.querySelector('#fidsTable tbody .fids-airline-name'), slot = el.closest('.fids-airline-wordmark-slot');
        var g = document.createRange(); g.selectNodeContents(el); var w0 = g.getBoundingClientRect().width, pad = parseFloat(getComputedStyle(slot).paddingLeft) + parseFloat(getComputedStyle(slot).paddingRight);
        slot.style.setProperty('width', (w0 + pad - 0.2) + 'px', 'important'); slot.style.setProperty('max-width', 'none', 'important');
        el.style.setProperty('padding', '0', 'important'); el.__fxKey = null; fidsFitAll(document);
        await new Promise(function (r) { requestAnimationFrame(function () { requestAnimationFrame(r); }); });
        return { w0: w0, room: el.getBoundingClientRect().width, now: ${NAMES}[0] }; })()`);
      assert.ok(Math.abs(frac.w0 - frac.room - 0.2) < 0.05, at + ': the box is a fifth of a pixel short of the name: ' + JSON.stringify(frac));
      assert.ok(frac.now.cut <= 0.02, at + ': and the name is whole in it: ' + JSON.stringify(frac));
      // a lettering file that is not there: asked for once more, then the name, whole from the first frame it is in
      const lost = await ev(`(async function () {
        var two = function () { return new Promise(function (r) { requestAnimationFrame(function () { requestAnimationFrame(r); }); }); };
        // (three codes no airline holds: a known code brings its own name)
        var codes = ['ZZ', 'ZY', 'ZV', 'ZQ', 'QZ', 'XZ'].filter(function (c) { return tcAirline('Eastern Air Express', c) === 'Eastern Air Express'; }).slice(0, 3), asked = [];
        codes.forEach(function (c) { IATA_TO_WORDMARK[c] = 'no-such-lettering-' + c.toLowerCase(); });
        document.addEventListener('error', function (e) { if (e.target.closest('#fidsTable') && /no-such-lettering/.test(e.target.src || '')) asked.push(e.target.src.split('/').pop().replace(/=.*/, '')); }, true);
        window.__show(window.__names.slice(1, 4).map(function (x, i) { return [codes[i], x[1], x[2]]; }));
        var pictures = document.querySelectorAll('#fidsTable tbody img.fids-airline-wordmark').length, frames = 0, cut = [], typed = 0, t0 = performance.now();
        while (performance.now() - t0 < 20000) {
          await new Promise(requestAnimationFrame); frames++;
          var l = ${NAMES}; l.forEach(function (x) { if (x.cut > 0.02) cut.push(x.t + ' ' + x.cut.toFixed(1)); });
          if (l.length === 3 && ++typed > 5) break;
        }
        var was = ${NAMES}; fidsFitAll(document); await two(); var now = ${NAMES};
        codes.forEach(function (c) { delete IATA_TO_WORDMARK[c]; });
        return { pictures: pictures, asked: asked, cut: cut, was: was, now: now, typedCells: document.querySelectorAll('#fidsTable tbody .fids-cell-typed .fids-airline-name').length }; })()`, 40000);
      assert.equal(lost.pictures, 3, at + ': the three rows started with a lettering file: ' + JSON.stringify(lost));
      assert.equal(lost.asked.length, 6, at + ': each file was asked for twice: ' + lost.asked);
      assert.equal(lost.asked.filter((x) => /\?r$/.test(x)).length, 3, at + ': the second time past the cache: ' + lost.asked);
      assert.deepEqual(lost.was.map((x) => x.t), ['Eastern Air Express', 'GlobalX Airlines', 'World Atlantic Airlines'], at + ': then each is its name');
      assert.equal(lost.typedCells, 3, at + ': in the cell of a typed name');
      assert.deepEqual(lost.cut, [], at + ': never cut, in any frame');
      assert.deepEqual(lost.now.map((x) => x.px), lost.was.map((x) => x.px), at + ': and one size from the start');
    }
  } finally {
    b.close();
    server.close();
  }
});
