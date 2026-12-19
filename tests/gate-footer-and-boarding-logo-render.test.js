'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// v24253 — TWO GATE SCREEN FAULTS, READ OFF THE SCREEN.
//
// 1. THE FOOTER BELONGS TO ITS SCREEN. The empty gate and a gate with only an
//    arrival end in a footer (.gate-footer: the airport name, the date). A rule
//    of gate-display.css written for the bottom banner of the gate layout
//    (.g8-r5, hidden since June) painted it white, while its text kept the
//    white of fids.css: a white band 68px tall at 1680x1050 and 107px at
//    1080x1920, its words unreadable. The footer now takes the look of the
//    gate, day (html.fids-day, and a board whose sun is not known) and night
//    (html.fids-night, js/fids-sun.js): read here on both screens, in both
//    looks, at 1680x1050, 1920x1080 and 1080x1920, its colour is the colour
//    of that look and every word on it reads at 4.5:1 or more (WCAG, the
//    colour as drawn, its opacity over the footer).
//
// 2. THE AIRPORT MARK IN THE BAND IS WHOLE WHILE BOARDING. Boarding, the
//    final call and the closed gate draw the band 112px tall; the clock row
//    under its date strip is 77px on a tall gate and 80px on a wide one, and
//    clips. The Moncton mark beside the clock kept its ordinary 9.2vh (120px
//    tall, 97px at 1680x1050) and was cut at the top and through the letters
//    YQM at its foot. Read here at the same three sizes in each of the three
//    states: the mark inside its row, inside the band and above the date
//    strip, drawn at its own shape (0.891 wide for 1 tall), at least as tall
//    as the clock beside it; and on the ordinary band, where there is room,
//    at its set size.
//
// 3. EVERY LINE OF THE FOOTER WHOLE, IN THE BOARD'S LANGUAGES. Once readable,
//    the footer showed where it broke: "Sexta-feira, 18 de dezembro de" over
//    "2026  10:10" on a tall gate, "Airport" alone under the airport name.
//    Read here in Portuguese, Spanish and German at the three sizes: the
//    name and the date line are each drawn on one line, inside the screen.
//    And the name is the departures header name (_apHeaderNameHtml,
//    v24069), not the English one: a Montréal gate (YUL 72) in English and
//    French reads "Aéroport international Montréal-Trudeau" first, then the
//    English, a language a line and each whole, in the footer and in the
//    small letters over the clock; in German, the German name alone.
//
// The page is the gate in its demonstration mode, every host but this
// checkout unreachable (tests/render/words.mjs). It skips when no Chrome or
// Chromium is installed.
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const HARNESS = pathToFileURL(path.join(__dirname, 'render', 'words.mjs')).href;

// [width, height, the look the page is opened in (?daynight=)]
const SIZES = [[1680, 1050, 'day'], [1920, 1080, 'day'], [1080, 1920, 'night']];
// the colour of each look (gate-display.css, v24253)
const LOOK = { day: 'rgb(21, 26, 34)', night: 'rgb(10, 14, 22)' };

const PAGE = `(function () {
  var frames = function (n) { return new Promise(function (res) { (function f(k) { if (!k) return res(); requestAnimationFrame(function () { f(k - 1); }); })(n); }); };
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var R = function (el) { var b = el.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
  var shown = function (el) {
    if (!el || !el.getClientRects().length) return false;
    for (var e = el; e && e.nodeType === 1; e = e.parentElement) { var cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden') return false; }
    return true;
  };
  var opac = function (el) { var o = 1; for (var e = el; e && e.nodeType === 1; e = e.parentElement) o *= parseFloat(getComputedStyle(e).opacity || '1'); return o; };
  // the lines a piece of text is drawn on: the text of each, read off the
  // tops of its letters
  var lines = function (el) {
    var out = [], tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), n, cur = null, last = null;
    while ((n = tw.nextNode())) {
      if (!shown(n.parentElement)) continue;
      for (var i = 0; i < n.nodeValue.length; i++) {
        var rg = document.createRange(); rg.setStart(n, i); rg.setEnd(n, i + 1);
        var rs = rg.getClientRects(); if (!rs.length) continue;
        var top = Math.round(rs[0].top);
        if (last === null || Math.abs(top - last) > 4) { cur = { top: top, text: '' }; out.push(cur); last = top; }
        cur.text += n.nodeValue[i];
      }
    }
    return out.map(function (x) { return x.text.trim(); }).filter(Boolean);
  };
  // the screen of the gate with its departure in a state (the row the gate
  // shows, changed and repainted), or with no departure: no flight at all, or
  // one arrival due at its door in 25 minutes
  window.__gfT = {
    show: function (st) {
      try {
        if (!window.__gfO) window.__gfO = { fa: window._gateFlightsAt, aa: window._gateArrivalsAt };
        window._gateFlightsAt = window.__gfO.fa; window._gateArrivalsAt = window.__gfO.aa;
        if (!window.__gfF && window._gateCurrentFlight) window.__gfF = window._gateCurrentFlight;
        var f = window.__gfF;
        if (!f) return Promise.resolve('no flight on the gate');
        if (!window.__gfOrig) window.__gfOrig = JSON.stringify(f);
        var o = JSON.parse(window.__gfOrig);
        Object.keys(o).forEach(function (k) { f[k] = o[k]; });
        var tz = (AP.YQM || {}).tz;
        var fmt = function (ts) { return new Date(ts).toLocaleTimeString('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }); };
        var at = function (mins) { f._sortTs = Date.now() + mins * 60000; f.time = fmt(f._sortTs); f.upd = null; f._revTs = null; };
        try { setGateHistory({}); } catch (e) {}
        if (st === 'empty') { window._gateFlightsAt = function () { return []; }; window._gateArrivalsAt = function () { return []; }; }
        else if (st === 'arrival') {
          var src = (data.arr || []).filter(function (r) { return r && r.flight; })[0] || {};
          var a = JSON.parse(JSON.stringify(src));
          a.flight = 'AC8657'; a._flightKey = 'AC8657'; a.airline = 'AC'; a._airlineName = 'AIR CANADA';
          a.gate = String(f.gate || subScreenVal); a._sortTs = Date.now() + 25 * 60000; a.time = fmt(a._sortTs);
          a._revTs = null; a.upd = null; a.status = 'ontime'; a._locIata = 'YUL'; a.origin = 'MONTREAL';
          delete a._seenLandAt; delete a._seenLandCold;
          window._gateFlightsAt = function () { return []; }; window._gateArrivalsAt = function () { return [a]; };
        }
        else if (st === 'next') { at(70); f.status = 'ontime'; }
        else if (st === 'boarding') { at(24); f.status = 'boarding'; }
        else if (st === 'final') { at(8); f.status = 'final'; }
        else if (st === 'gateclosed') { at(3); f.status = 'gateclosed'; }
        window._lastGateKey = null;
        renderDedicatedScreen();
      } catch (e) { return Promise.resolve('error ' + e.message); }
      return frames(3).then(function () { return wait(900); }).then(function () { return frames(2); }).then(function () { return 'ok'; });
    },
    // the look, as the day and night engine sets it on <html> (fids-sun.js
    // applyDoc), with its crossfade at 0 s so the colour is read at its end
    look: function (dn) {
      var el = document.documentElement;
      el.style.setProperty('--fids-dn-fade', '0s');
      el.classList.toggle('fids-day', dn === 'day'); el.classList.toggle('fids-night', dn === 'night');
      el.setAttribute('data-daynight', dn);
      return frames(3).then(function () { return el.getAttribute('data-daynight'); });
    },
    footer: function () {
      var gv = document.getElementById('gateView');
      var all = [].filter.call(gv.querySelectorAll('.gate-footer'), shown);
      if (all.length !== 1) return { count: all.length };
      var ft = all[0], cs = getComputedStyle(ft), words = [];
      var tw = document.createTreeWalker(ft, NodeFilter.SHOW_TEXT), n;
      while ((n = tw.nextNode())) {
        if (!/\\S/.test(n.nodeValue) || !shown(n.parentElement)) continue;
        words.push({ t: n.nodeValue.trim().slice(0, 40), color: getComputedStyle(n.parentElement).color, op: opac(n.parentElement) / opac(ft) });
      }
      return { count: 1, box: R(ft), screen: [innerWidth, innerHeight], bg: cs.backgroundColor, words: words, dn: document.documentElement.getAttribute('data-daynight') };
    },
    // the pieces of the footer that must each stay whole: the airport name
    // (each language of it), the date line; and the small name over the clock
    pieces: function () {
      var gv = document.getElementById('gateView');
      var all = [].filter.call(gv.querySelectorAll('.gate-footer'), shown);
      if (all.length !== 1) return { count: all.length };
      var ft = all[0], out = [];
      var unit = function (el, where) { var b = R(el); return { where: where, t: el.textContent.trim(), lang: el.getAttribute('lang') || '', lines: lines(el), l: b.l, r: b.r }; };
      var halves = [].slice.call(ft.querySelectorAll('.gate-footer-left .ap-hdr-h'));
      if (halves.length) halves.forEach(function (h) { out.push(unit(h, 'name')); });
      else out.push(unit(ft.querySelector('.gate-footer-left > span') || ft.querySelector('.gate-footer-left'), 'name'));
      out.push(unit(ft.querySelector('.gate-footer-right'), 'date'));
      var small = [].filter.call(gv.querySelectorAll('.gate-ap-name'), shown)[0];
      [].forEach.call(small ? small.querySelectorAll('.ap-hdr-h') : [], function (h) { out.push(unit(h, 'small name')); });
      return { count: 1, box: R(ft), screen: [innerWidth, innerHeight], pieces: out, small: !!small,
        bars: [].filter.call(gv.querySelectorAll('.gate-footer-left .bs-sep, .gate-ap-name .bs-sep'), shown).length };
    },
    mark: function () {
      var gv = document.getElementById('gateView');
      var mk = gv.querySelector('.g8-ap-YQM .octb-clockrow .octb-apmark');
      if (!shown(mk)) return { shown: false, kind: [].map.call(gv.querySelectorAll('.g8-wrap, .gate-screen'), function (e) { return e.className.slice(0, 60); }) };
      var row = mk.closest('.octb-clockrow'), band = mk.closest('.g8-r1'), tab = mk.closest('.octb-tab');
      var date = tab && tab.querySelector('.octb-date'), clock = row.querySelector('.octb-clock');
      var cs = getComputedStyle(mk);
      return { shown: true, mark: R(mk), row: R(row), band: R(band), date: date && shown(date) ? R(date) : null,
        clockFont: clock ? parseFloat(getComputedStyle(clock).fontSize) : 0, bgSize: cs.backgroundSize,
        takeover: !!mk.closest('.g8-takeover'), vh: innerHeight };
    }
  };
  return 1;
})()`;

const UP = `new Promise(function (res) { var t0 = Date.now(), held = false; (function poll() {
  try {
    if (!held && Date.now() - t0 > 3000 && typeof loadDemo === 'function' && data
        && (window._initialFetchDone === true || Date.now() - t0 > 50000)) { held = true; LIVE_MODE = false; loadDemo(); }
  } catch (e) {}
  try { if (held && window._gateCurrentFlight && document.querySelector('#gateView .g8-wrap') && document.fonts && document.fonts.status === 'loaded' && Date.now() - t0 > 5000) return res(1); } catch (e) {}
  if (Date.now() - t0 > 65000) return res(0); setTimeout(poll, 400); })(); })`;

// WCAG contrast of a colour as drawn (its alpha and opacity over the ground)
function rgba(c) {
  const m = /rgba?\(([^)]*)\)/.exec(String(c));
  const v = m ? m[1].split(',').map(Number) : [0, 0, 0, 0];
  return { rgb: v.slice(0, 3), a: v.length > 3 ? v[3] : 1 };
}
function lum(rgb) {
  const f = rgb.map((x) => { x /= 255; return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); });
  return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2];
}
function contrast(fg, op, bg) {
  const F = rgba(fg), B = rgba(bg).rgb, a = F.a * op;
  const drawn = F.rgb.map((x, i) => x * a + B[i] * (1 - a));
  const l1 = lum(drawn), l2 = lum(B);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

async function onEachSize(t, fn, opts) {
  const o = opts || {};
  const sizes = o.sizes || SIZES, ap = o.ap || 'YQM', gate = o.gate || '4';
  const { serve, browser, CHROME } = await import(HARNESS);
  if (!CHROME) { t.skip('no Chrome or Chromium installed'); return false; }
  const server = await serve();
  const port = server.address().port;
  try {
    for (const [w, h, dn] of sizes) {
      const b = await browser(240);
      try {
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
        await S('Page.enable'); await S('Runtime.enable');
        await S('Page.navigate', { url: `http://127.0.0.1:${port}/gids.html?ap=${ap}&mode=demo&gate=${gate}&wxspeed=0.5&daynight=${dn}` });
        assert.equal(await ev(UP, 75000), 1, `${w}x${h}: the gate came up`);
        assert.equal(await ev(PAGE), 1);
        assert.equal(await ev(`document.documentElement.getAttribute('data-daynight')`), dn, `${w}x${h}: the page opened in the ${dn} look`);
        await ev(`setBoardLangs(['en', 'fr'])`, 20000);
        await fn({ w, h, dn, ev });
      } finally {
        b.close();
      }
    }
  } finally {
    server.close();
  }
  return true;
}

test('the footer of the empty gate and of an arrival-only gate takes the look of the gate, its words at 4.5:1 or more', { timeout: 8 * 60 * 1000 }, async (t) => {
  const findings = [], seen = [];
  const ran = await onEachSize(t, async ({ w, h, dn, ev }) => {
    // the look the page opened in, then the other one
    for (const look of [dn, dn === 'day' ? 'night' : 'day']) {
      if (look !== dn) assert.equal(await ev(`window.__gfT.look('${look}')`, 10000), look);
      for (const st of ['empty', 'arrival']) {
        assert.equal(await ev(`window.__gfT.show('${st}')`, 20000), 'ok', `${w}x${h} ${st}`);
        const f = await ev('window.__gfT.footer()');
        const where = `${w}x${h} ${look} ${st}`;
        seen.push(where);
        if (f.count !== 1) { findings.push(`${where}: ${f.count} footers on the screen`); continue; }
        if (Math.abs(f.box.b - h) > 1 || f.box.w < w - 1) findings.push(`${where}: the footer is not the foot of the screen (${JSON.stringify(f.box)})`);
        if (f.bg !== LOOK[look]) findings.push(`${where}: the footer is ${f.bg}, not the ${look} look (${LOOK[look]})`);
        if (lum(rgba(f.bg).rgb) > 0.05) findings.push(`${where}: the footer is a light band (${f.bg}) under a dark screen`);
        if (f.words.length < 2) findings.push(`${where}: the airport name and the date are not both on the footer (${f.words.map((x) => x.t).join(' / ')})`);
        for (const x of f.words) {
          const c = contrast(x.color, x.op, f.bg);
          if (!(c >= 4.5)) findings.push(`${where}: "${x.t}" reads at ${c.toFixed(2)}:1 (${x.color} at ${x.op} on ${f.bg})`);
        }
      }
    }
    // the longest date lines (Portuguese, Spanish, German): the name and the
    // date line each on one line, inside the screen
    for (const L of [['pt'], ['es'], ['de']]) {
      await ev(`setBoardLangs(${JSON.stringify(L)})`, 20000);
      for (const st of ['empty', 'arrival']) {
        assert.equal(await ev(`window.__gfT.show('${st}')`, 20000), 'ok', `${w}x${h} ${st} ${L}`);
        const p = await ev('window.__gfT.pieces()');
        const where = `${w}x${h} ${L.join(',')} ${st}`;
        seen.push(where);
        if (p.count !== 1) { findings.push(`${where}: ${p.count} footers on the screen`); continue; }
        wholeLines(findings, where, p, w);
      }
    }
  });
  if (!ran) return;
  assert.deepEqual(findings, []);
  assert.equal(seen.length, 30, 'three sizes: two looks and two screens, then three languages and two screens');
});

// each piece on one line and inside the screen; the bar between two names is
// not drawn (a language a line)
function wholeLines(findings, where, p, w) {
  if (p.pieces.length < 2) findings.push(`${where}: the name and the date are not both on the footer`);
  for (const x of p.pieces) {
    if (x.lines.length !== 1) findings.push(`${where}: the ${x.where} "${x.t}" is broken over ${x.lines.length} lines (${x.lines.join(' / ')})`);
    if (x.l < -0.5 || x.r > w + 0.5) findings.push(`${where}: the ${x.where} "${x.t}" runs off the screen (${x.l} to ${x.r})`);
  }
  if (p.box.r > w + 0.5) findings.push(`${where}: the footer runs off the screen`);
  if (p.bars) findings.push(`${where}: a bar is drawn between the names`);
}

test('a Montréal gate prints the airport name French first, a language a line, each whole', { timeout: 6 * 60 * 1000 }, async (t) => {
  const findings = [], seen = [];
  const ran = await onEachSize(t, async ({ w, h, ev }) => {
    // the board in English and French (set on opening): French first at YUL
    assert.equal(await ev(`window.__gfT.show('empty')`, 20000), 'ok', `${w}x${h} empty`);
    let p = await ev('window.__gfT.pieces()');
    let where = `${w}x${h} en,fr`;
    seen.push(where);
    assert.equal(p.count, 1, where);
    wholeLines(findings, where, p, w);
    const names = (k) => p.pieces.filter((x) => x.where === k).map((x) => x.lang + ': ' + x.t);
    const pair = ['fr: Aéroport international Montréal-Trudeau', 'en: Montréal-Trudeau International Airport'];
    assert.deepEqual(names('name'), pair, `${where}: the footer`);
    assert.ok(p.small, `${where}: the small name over the clock is drawn`);
    assert.deepEqual(names('small name'), pair, `${where}: over the clock`);
    // a German board: the German name alone
    await ev(`setBoardLangs(['de'])`, 20000);
    assert.equal(await ev(`window.__gfT.show('empty')`, 20000), 'ok', `${w}x${h} empty de`);
    p = await ev('window.__gfT.pieces()');
    where = `${w}x${h} de`;
    seen.push(where);
    wholeLines(findings, where, p, w);
    assert.deepEqual(names('name'), ['de: Internationaler Flughafen Montréal-Trudeau'], `${where}: the footer`);
  }, { sizes: [[1080, 1920, 'night'], [1024, 768, 'day']], ap: 'YUL', gate: '72' });
  if (!ran) return;
  assert.deepEqual(findings, []);
  assert.equal(seen.length, 4, 'two sizes, two language sets');
});

// v24259 — Moncton had its English name alone; its pair is the longest of the
// store, so it is read whole at the tall size and at a narrow one.
test('a Moncton gate prints the airport name in both languages, each whole', { timeout: 6 * 60 * 1000 }, async (t) => {
  const findings = [], seen = [];
  const ran = await onEachSize(t, async ({ w, h, ev }) => {
    for (const st of ['empty', 'arrival']) {
      assert.equal(await ev(`window.__gfT.show('${st}')`, 20000), 'ok', `${w}x${h} ${st}`);
      const p = await ev('window.__gfT.pieces()');
      const where = `${w}x${h} en,fr ${st}`;
      seen.push(where);
      assert.equal(p.count, 1, where);
      wholeLines(findings, where, p, w);
      const names = p.pieces.filter((x) => x.where === 'name').map((x) => x.lang + ': ' + x.t);
      assert.deepEqual(names, ['en: Greater Moncton Roméo LeBlanc International Airport', 'fr: Aéroport international Roméo-LeBlanc du Grand Moncton'], `${where}: the footer`);
    }
  }, { sizes: [[1080, 1920, 'night'], [1024, 768, 'day']] });
  if (!ran) return;
  assert.deepEqual(findings, []);
  assert.equal(seen.length, 4, 'two sizes, two screens');
});

test('the airport mark in the band is whole while boarding, at the final call and with the gate closed', { timeout: 8 * 60 * 1000 }, async (t) => {
  const findings = [], seen = [];
  const ran = await onEachSize(t, async ({ w, h, ev }) => {
    for (const st of ['next', 'boarding', 'final', 'gateclosed']) {
      assert.equal(await ev(`window.__gfT.show('${st}')`, 20000), 'ok', `${w}x${h} ${st}`);
      const m = await ev('window.__gfT.mark()');
      const where = `${w}x${h} ${st}`;
      seen.push(where);
      if (!m.shown) { findings.push(`${where}: no airport mark in the band (${JSON.stringify(m.kind)})`); continue; }
      if ((st !== 'next') !== m.takeover) findings.push(`${where}: the screen is ${m.takeover ? '' : 'not '}the boarding takeover`);
      const k = m.mark, e = 0.5;
      if (k.t < m.row.t - e || k.b > m.row.b + e || k.l < m.row.l - e || k.r > m.row.r + e) findings.push(`${where}: the mark ${JSON.stringify(k)} runs out of its row ${JSON.stringify(m.row)}, which cuts it`);
      if (k.t < m.band.t - e || k.b > m.band.b + e) findings.push(`${where}: the mark runs out of the band`);
      if (m.date && k.b > m.date.t + e) findings.push(`${where}: the date strip (top ${m.date.t}) covers the foot of the mark (${k.b})`);
      if (k.h < m.clockFont) findings.push(`${where}: the mark (${k.h}px) is smaller than the clock beside it (${m.clockFont}px)`);
      if (Math.abs(k.w / k.h - 0.891) > 0.01) findings.push(`${where}: the mark is not drawn at its shape (${(k.w / k.h).toFixed(3)} wide for 1 tall)`);
      if (m.bgSize !== 'contain') findings.push(`${where}: the mark is painted ${m.bgSize}, not whole (contain)`);
      // its set size (9.2vh between 52 and 120px) where the row has the room,
      // else the height of the row: smaller as a whole, never cut
      const set = Math.min(120, Math.max(52, 0.092 * m.vh));
      const want = Math.min(set, m.row.h);
      if (Math.abs(k.h - want) > 1) findings.push(`${where}: the mark is ${k.h}px tall, not its set ${set.toFixed(1)}px or the ${m.row.h}px its row has`);
      if (st === 'next' && Math.abs(k.h - set) > 1) findings.push(`${where}: on the ordinary band the mark is ${k.h}px, not its set ${set.toFixed(1)}px`);
    }
  });
  if (!ran) return;
  assert.deepEqual(findings, []);
  assert.equal(seen.length, 12, 'three sizes, four screens');
});
