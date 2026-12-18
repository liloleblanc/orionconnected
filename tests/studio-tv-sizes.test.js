'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// A STUDIO DESIGN ON A TV READS LIKE THE BOARDS: BIG TYPE, NOTHING TINY,
// NOTHING CUT (v24237).
//
// The Studio player draws a design in the real page, in headless Chrome, at
// the sizes of the wall (1920x1080, a 1920 TV, and 1680x1050, the boards'
// measuring size), and the size of every word on it is read from the page:
//
//   · NOTHING TINY: each kind of module has the smallest size its words may
//     take on a 1920-wide canvas (TARGETS, in px there; a 1680 window draws
//     the canvas 1680 wide and the sizes scale with it). Before v24237 the
//     modules were sized in vw of the window with caps of 10 to 17 px: on a
//     1920 TV the weather card's label and word were 10 px, the gate's status
//     13, the band 17. The flight number stays the biggest word of the gate,
//     the belt number the biggest of the belt.
//   · ROWS OF THE BOARDS: a flight table's rows are at least the boards'
//     Medium row (42 px at 1920).
//   · NOTHING CUT: every word stands inside its module and inside every box
//     on its way there that hides what passes it (a quarter of its size of
//     slack up and down, where glyphs stand past their line), and no box
//     ends its words with an ellipsis. On a TV the padding of a module once
//     pushed its last line out under it (the weather word, the line under an
//     ad).
//   · NO SIDEWAYS SCROLL on the page.
//   · THE WEATHER ICON: the weather card and the strip at the foot of a
//     board show the boards' flat icon for the sky, and it loads.
//
// Every family of design is drawn (the departures and arrivals hall, the
// gate, the belt, check-in, the baggage office), with the building blocks
// (an ad, a text, a clock) and the emergency screen, in the languages with
// the longest words (de, pt), French, and the scripts with their own fonts
// (ja, zh, ar, right to left). The page is the player with a design from
// this browser (?doc=, its sample flights and weather), every host but this
// checkout's unreachable. It skips when no Chrome or Chromium is installed.
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const HARNESS = pathToFileURL(path.join(__dirname, 'render', 'words.mjs')).href;

// The smallest size, in px on a 1920-wide canvas, of the words of each kind
// of module; 'all' is every word of it, the other keys a part of it (a
// class of the element the words are in).
const TARGETS = {
  'airport-header': { all: 18, 'fx-title': 40, 'fx-clock': 40 },
  'flight-table': { all: 18, cell: 22 },
  'claim-table': { all: 18, cell: 22 },
  'advertisement': { all: 18, 'ad-head': 40, 'ad-body': 22 },
  'weather': { all: 18, 'fx-temp': 28 },
  'destination-weather': { all: 18, 'wx-label': 18, 'wx-word': 24, 'wx-city': 40, 'wx-temp': 40 },
  'gate-flight': { all: 36, 'gf-dest': 40 },
  'boarding-state': { all: 28 },
  'oversize-message': { all: 28 },
  'passenger-message': { all: 28 },
  'queue-guidance': { all: 28 },
  'belt-hero': { all: 22 },
  'airline-brand': { all: 20 },
  'flight-assignment': { all: 30 },
  'counter-status': { all: 22 },
  'ramp-milestones': { all: 20 },
  'transfer-bags': { all: 20 },
  'belt-health': { all: 20 },
  'passenger-preview': { all: 20 },
  'text': { all: 18 },
  'clock': { all: 18 },
  'emergency': { all: 24 }
};
const ROW_MIN = 42;

// The designs, put in the airport's published store before the player
// loads: the starter of each family, a hall with every building block that
// shows words, the gate with its ad, and the emergency screen.
const SEED = `(function () {
  var S = window.OrionStudioSchema, A = window.OrionStudioAirports;
  var ap = A.resolve(location.hostname, location.search);
  var pub = {};
  var put = function (d) { pub[d.id] = { version: 1, document: d }; };
  ['fids', 'gids', 'bids', 'checkin', 'baggage'].forEach(function (fam) {
    var d = S.newDocument({ family: fam, airport: ap, id: 'size-' + fam, name: 'size ' + fam });
    d.modules.forEach(function (m) { m.enabled = true; });
    put(d);
  });
  var b = S.newDocument({ family: 'fids', airport: ap, id: 'size-blocks', name: 'size blocks' });
  b.modules = b.modules.filter(function (m) { return m.type !== 'flight-table'; });
  var words = { en: 'Welcome to the airport', fr: 'Bienvenue \\u00e0 l\\u2019a\\u00e9roport', es: 'Bienvenidos al aeropuerto', de: 'Willkommen am Flughafen',
    it: 'Benvenuti in aeroporto', pt: 'Bem-vindos ao aeroporto', ja: '\\u7a7a\\u6e2f\\u3078\\u3088\\u3046\\u3053\\u305d', zh: '\\u6b22\\u8fce\\u5149\\u4e34\\u673a\\u573a', ar: '\\u0645\\u0631\\u062d\\u0628\\u064b\\u0627 \\u0628\\u0643\\u0645 \\u0641\\u064a \\u0627\\u0644\\u0645\\u0637\\u0627\\u0631' };
  b.modules.push(S.normalizeModule({ id: 'blk-text', type: 'text', props: { text: words, size: 2.2 }, layout: { x: 3, y: 24, w: 60, h: 14 } }, 'fids', 10));
  b.modules.push(S.normalizeModule({ id: 'blk-clock', type: 'clock', props: { size: 4 }, layout: { x: 3, y: 42, w: 30, h: 22 } }, 'fids', 11));
  put(b);
  var e = S.newDocument({ family: 'fids', airport: ap, id: 'size-emergency', name: 'size emergency' });
  e.scenes.forEach(function (sc) { if (sc.id === 'emergency') sc.rule = { kind: 'data', condition: 'any-boarding' }; });
  put(e);
  localStorage.setItem(S.airportStorageKey('orion_studio_published:v1', ap), JSON.stringify(pub));
  return Object.keys(pub).length;
})()`;

const DOCS = ['size-fids', 'size-gids', 'size-bids', 'size-checkin', 'size-baggage', 'size-blocks', 'size-emergency'];

// Read once the design is drawn and fitted (fitText runs at the end of each
// draw), the fonts in and the icons loaded or failed.
const UP = `new Promise(function (res) { var t0 = Date.now(); (function poll() {
  var f = document.getElementById('playerFrame');
  var ok = f && f.querySelector('.canvas-module') && document.fonts && document.fonts.status === 'loaded'
    && [].every.call(f.querySelectorAll('img'), function (i) { return i.complete; });
  if (ok) return requestAnimationFrame(function () { requestAnimationFrame(function () { res(1); }); });
  if (Date.now() - t0 > 20000) return res(0);
  setTimeout(poll, 150); })(); })`;

const MEASURE = `(function () {
  var f = document.getElementById('playerFrame');
  var out = { frameW: f.getBoundingClientRect().width, canvasW: Number(getComputedStyle(f).getPropertyValue('--canvas-w')) || 0,
    scroll: document.scrollingElement.scrollWidth - innerWidth, modules: [] };
  var boxes = [].map.call(f.querySelectorAll('.canvas-module'), function (m) { return { el: m, type: m.getAttribute('data-module-type') }; });
  var em = f.querySelector('.cm-emergency');
  if (em) boxes.push({ el: em, type: 'emergency' });
  boxes.forEach(function (box) {
    var m = box.el, mr = m.getBoundingClientRect();
    if (getComputedStyle(m).display === 'none' || !mr.width) return;
    var rec = { type: box.type, texts: [], rows: [], icons: [] };
    var walk = document.createTreeWalker(m, NodeFilter.SHOW_TEXT);
    for (var n = walk.nextNode(); n; n = walk.nextNode()) {
      var t = n.nodeValue.replace(/\\s+/g, ' ').trim();
      var el = n.parentElement;
      if (!t || !el) continue;
      var cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || el.closest('.fx-row-blank')) continue;
      var r = document.createRange(); r.selectNodeContents(n);
      var rb = r.getBoundingClientRect();
      if (!rb.width) continue;
      var px = parseFloat(cs.fontSize), v = px * 0.25, cut = '';
      var past = function (b) { return rb.left < b.left - 1 || rb.right > b.right + 1 || rb.top < b.top - v || rb.bottom > b.bottom + v; };
      if (past(mr)) cut = 'outside its module';
      for (var a = el; !cut && a && a !== m.parentElement; a = a.parentElement) {
        var as = getComputedStyle(a);
        if (as.textOverflow === 'ellipsis' && a.scrollWidth > a.clientWidth + 1) cut = 'ended with an ellipsis';
        else if ((as.overflowX !== 'visible' || as.overflowY !== 'visible') && past(a.getBoundingClientRect())) cut = 'hidden by ' + (a.className || a.tagName);
      }
      var cls = (el.className || '') + ' ' + (el.closest('.fx-row') ? 'cell' : '');
      rec.texts.push({ t: t.slice(0, 40), px: px, cls: cls.trim(), tag: el.tagName.toLowerCase(), cut: cut });
    }
    [].forEach.call(m.querySelectorAll('.fx-row:not(.fx-row-blank)'), function (row) { rec.rows.push(row.getBoundingClientRect().height); });
    [].forEach.call(m.querySelectorAll('img.wx-icon'), function (i) { rec.icons.push({ src: i.getAttribute('src'), ok: i.complete && i.naturalWidth > 0, w: i.getBoundingClientRect().width }); });
    out.modules.push(rec);
  });
  return out;
})()`;

const VIEWS = [
  { w: 1920, h: 1080, langs: ['en', 'fr', 'de', 'pt', 'ja', 'zh', 'ar'] },
  { w: 1680, h: 1050, langs: ['fr', 'de', 'ar'] }
];

function judge(view, lang, doc, page) {
  const problems = [];
  const where = (m) => `${view.w}x${view.h} ${lang} ${doc} ${m.type}`;
  if (page.scroll > 0) problems.push(`${view.w}x${view.h} ${lang} ${doc}: the page scrolls ${page.scroll}px sideways`);
  // the canvas is in design pixels: a 1920-wide canvas draws them 1:1
  const scale = page.frameW / (page.canvasW || 1920);
  for (const m of page.modules) {
    const want = TARGETS[m.type];
    assert.ok(want, `${where(m)}: a kind of module with no size here (add it to TARGETS)`);
    for (const t of m.texts) {
      if (t.cut) problems.push(`${where(m)}: "${t.t}" is cut (${t.cut})`);
      let min = want.all;
      for (const k of Object.keys(want)) if (k !== 'all' && t.cls.split(' ').includes(k)) min = Math.max(min, want[k]);
      if (t.px < min * scale - 0.5) problems.push(`${where(m)}: "${t.t}" is ${t.px.toFixed(1)}px, under its ${(min * scale).toFixed(1)}px`);
    }
    for (const h of m.rows) if (h < ROW_MIN * scale - 0.5) problems.push(`${where(m)}: a row ${h.toFixed(1)}px tall, under the boards' ${(ROW_MIN * scale).toFixed(1)}px`);
    for (const i of m.icons) if (!i.ok) problems.push(`${where(m)}: the weather icon ${i.src} did not load`);
    if (m.type === 'gate-flight') {
      const flight = m.texts.find((t) => t.tag === 'h1');
      const biggest = Math.max(...m.texts.map((t) => t.px));
      if (!flight || flight.px < biggest) problems.push(`${where(m)}: the flight number is not the biggest word`);
    }
    if (m.type === 'belt-hero') {
      const belt = m.texts[m.texts.length - 1];
      if (!belt || belt.px < Math.max(...m.texts.map((t) => t.px))) problems.push(`${where(m)}: the belt number is not the biggest word`);
    }
    if ((m.type === 'destination-weather' || m.type === 'weather') && !m.icons.length) problems.push(`${where(m)}: no weather icon`);
    // a block that fits keeps the size staff gave it (the seed's: the clock
    // 4% of the canvas's width, the text 2.2%): nothing is made smaller that
    // does not need it
    const given = { clock: ['b', 4], text: ['div', 2.2] }[m.type];
    if (given) {
      const t = m.texts.find((x) => x.tag === given[0]);
      const want = page.frameW * given[1] / 100;
      if (!t || Math.abs(t.px - want) > 0.5) problems.push(`${where(m)}: drawn at ${t ? t.px.toFixed(1) : 'no'}px, not the ${want.toFixed(1)}px it was given`);
    }
  }
  return problems;
}

test('a Studio design on a TV: board-size type in every module, nothing cut, no sideways scroll, the weather icon', { timeout: 15 * 60 * 1000 }, async (t) => {
  const { serve, browser, CHROME } = await import(HARNESS);
  if (!CHROME) { t.skip('no Chrome or Chromium installed'); return; }
  const server = await serve();
  const port = server.address().port;
  const problems = [];
  const seen = new Set();
  try {
    for (const view of VIEWS) {
      const b = await browser(400);
      try {
        const { targetInfos } = await b.send('Target.getTargets');
        const pg = targetInfos.find((x) => x.type === 'page');
        const tid = pg ? pg.targetId : (await b.send('Target.createTarget', { url: 'about:blank' })).targetId;
        const { sessionId } = await b.send('Target.attachToTarget', { targetId: tid, flatten: true });
        const S = (m, p, ms) => b.send(m, p, sessionId, ms);
        const ev = async (expression, ms) => {
          const r = await S('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, ms);
          if (r && r.exceptionDetails) throw new Error('page threw: ' + JSON.stringify(r.exceptionDetails).slice(0, 400));
          return r && r.result && r.result.value;
        };
        await S('Emulation.setDeviceMetricsOverride', { width: view.w, height: view.h, deviceScaleFactor: 1, mobile: false });
        await S('Page.enable'); await S('Runtime.enable');
        const go = async (url) => {
          await S('Page.navigate', { url });
          await ev(`new Promise(function (r) { (function w() { if (document.readyState === 'complete' && window.OrionStudioSchema) return r(1); setTimeout(w, 100); })(); })`, 30000);
        };
        await go(`http://127.0.0.1:${port}/studio/player.html?ap=YQM`);
        assert.equal(await ev(SEED), DOCS.length, 'the designs are in the store');
        for (const lang of view.langs) {
          for (const doc of DOCS) {
            await go(`http://127.0.0.1:${port}/studio/player.html?ap=YQM&doc=${doc}&lang=${lang}`);
            assert.equal(await ev(UP, 30000), 1, `${view.w}x${view.h} ${lang} ${doc}: the design came up`);
            const page = await ev(MEASURE);
            assert.ok(page.modules.length, `${view.w}x${view.h} ${lang} ${doc}: modules on the screen`);
            for (const m of page.modules) seen.add(m.type);
            problems.push(...judge(view, lang, doc, page));
          }
        }
        assert.deepEqual(b.errors, [], `${view.w}x${view.h}: no error in the page`);
      } finally {
        b.close();
      }
    }
  } finally {
    server.close();
  }
  const missing = Object.keys(TARGETS).filter((type) => !seen.has(type));
  assert.deepEqual(missing, [], 'every kind of module was drawn and measured');
  assert.deepEqual(problems, [], problems.length + ' problems:\n' + problems.join('\n'));
});

// The icon beside the weather's word is the boards' own: the name fids-core.js
// gives the WMO code (_wmoAnimIcon), from the flat set of their weather card,
// in its night form (_wxAnimIcon) when the sun is down where the reading is.
test('the weather icon is the boards\' own: their name for each code, a file of the flat set, the night form after sunset', () => {
  const fs = require('node:fs');
  const Data = require('../fids-current/js/studio-data.js');
  const Render = require('../fids-current/js/studio-render.js');
  const flat = path.join(__dirname, '..', 'fids-current', 'logos', 'weather', 'flat');
  const BOARD = { 0: 'clear-day', 1: 'clear-day', 2: 'partly-cloudy-day', 3: 'overcast', 45: 'fog', 51: 'drizzle', 56: 'sleet', 61: 'rain',
    65: 'extreme-rain', 71: 'snow', 75: 'extreme-snow', 95: 'thunderstorms-day-rain', 99: 'thunderstorms-day-rain' };
  for (const [code, name] of Object.entries(BOARD)) assert.equal(Render.wxIconName({ code: Number(code) }), name, 'WMO ' + code);
  for (const code of Object.keys(Data.WMO_KEY)) {
    for (const night of [false, true]) {
      const name = Render.wxIconName({ code: Number(code), night });
      assert.ok(name && fs.existsSync(path.join(flat, name + '.svg')), `WMO ${code}${night ? ' at night' : ''}: ${name}.svg is in the flat set`);
    }
  }
  assert.equal(Render.wxIconName({ code: 0, night: true }), 'clear-night');
  assert.equal(Render.wxIconName({ code: 2, night: true }), 'partly-cloudy-night');
  assert.equal(Render.wxIconName({ code: 96, night: true }), 'thunderstorms-rain');
  assert.equal(Render.wxIconName({ code: 71, night: true }), 'snow', 'snow has no night form');
  // the editor's sample has words and no code: the code of its words
  assert.equal(Render.wxIconName({ temperature: 22, unit: 'C', condition: 'Clear' }), 'clear-day');
  assert.equal(Render.wxIconName({}), '', 'no reading, no icon');
  // the sun at Moncton on 18 December 2026 (up about 07:50 to 16:30 AST) and
  // at Sydney the same day (up about 05:40 to 20:05 AEDT)
  const at = (iso) => Date.parse(iso);
  assert.equal(Data.sunDown(46.11, -64.68, at('2026-12-18T16:00Z')), false, 'Moncton at noon');
  assert.equal(Data.sunDown(46.11, -64.68, at('2026-12-18T11:30Z')), true, 'Moncton before sunrise');
  assert.equal(Data.sunDown(46.11, -64.68, at('2026-12-18T20:45Z')), true, 'Moncton after sunset');
  assert.equal(Data.sunDown(-33.95, 151.18, at('2026-12-18T08:50Z')), false, 'Sydney before sunset');
  assert.equal(Data.sunDown(-33.95, 151.18, at('2026-12-18T09:20Z')), true, 'Sydney after sunset');
  assert.equal(Data.sunDown('x', 0, 0), false, 'no place, no night');
});
