'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// THE CHECK-IN SCREEN WEARS THE LOGO OF ITS AIRPORT AS THE FLIGHT LIST DOES.
//
// With no airline chosen, its rows take the colours read out of the logo where
// the airport has them so (settings: Row colours), its band takes them outside
// a holiday, and the light behind the logo is as wide as the logo. What decides
// that is in fids-core.js, which the check-in pages do not load: the copy in
// js/airport-colours.js is held equal to it here, letter for letter.
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const SITE = path.join(__dirname, '..', 'fids-current');
const read = (file) => fs.readFileSync(path.join(SITE, file), 'utf8');
const CORE = read('js/fids-core.js');
const COPY = read('js/airport-colours.js');
const CSS = read('css/studio-modules.css');
const LIST = read('css/display-overrides.css');
const Colours = require('../fids-current/js/airport-colours.js');
const Schema = require('../fids-current/js/studio-schema.js');

const copied = COPY.slice(COPY.indexOf('\n', COPY.indexOf('── copied from fids-core.js')) + 1, COPY.indexOf('\n// ── end of the copy') + 1);
// the copy in its pieces: a value on its line, a function to its closing brace
const pieces = copied.match(/^(?:var \w+ = [^;]+;|function \w+\(.*\}$|function [\s\S]*?^\})/gm);

test('what reads the colours of a logo and lays out the light is the code of the boards, letter for letter', () => {
  assert.equal(pieces.join('\n') + '\n', copied, 'every line of the copy is looked at');
  assert.ok(pieces.length >= 47, String(pieces.length));
  for (const piece of pieces) {
    const at = CORE.indexOf('\n' + piece);
    assert.ok(at >= 0, 'not as in fids-core.js: ' + piece.slice(0, 60));
    assert.equal(CORE.indexOf('\n' + piece.slice(0, piece.search(/[(=]/) + 1), at + 1), -1, 'there twice: ' + piece.slice(0, 60));
  }
});

test('both pages load it before what draws the screens, at one build', () => {
  for (const page of ['studio/index.html', 'studio/player.html']) {
    const html = read(page), at = (file) => new RegExp('<script src="\\.\\./js/' + file + '\\?v=(\\d+)"').exec(html);
    const a = at('airport-colours\\.js'), b = at('studio-render\\.js');
    assert.ok(a && b && a.index < b.index, page);
    assert.equal(a[1], b[1], page);
  }
});

// ── a page whose airport has its record and its logo ───────────────────────
const LOGO = 'https://pub-e392224bda1a4096843ed05df504ca91.r2.dev/airports/yqm/logo.svg?v=1';
const YQM = { id: 'yqm', iata: 'YQM', name: 'Greater Moncton Roméo LeBlanc International Airport', timezone: 'America/Moncton' };
const OWN = { rowOdd: '#004880', rowEven: '#6D88A2', bg: '#0054A3', text: '#E1E1F9' };
const BLUES = ['#004473', '#1b75bc', '#1b9ad6', '#005580'];
const DEC = Date.parse('2026-12-20T17:20:05Z'), FEB = Date.parse('2027-02-10T17:20:05Z'), EVE = Date.parse('2026-12-31T21:20:05Z'), AUG = Date.parse('2027-08-15T17:20:05Z');
const ROWS = [['PD 2254', 'Ottawa (YOW)', '3', '2:15 PM', 'On time'], ['AC 651', 'Toronto (YYZ)', '4', '6:05 PM', 'On time']];
// (a page of its own: what one page was still reading is not the next one's)
const fresh = () => { delete globalThis.OrionAirportColours; ['studio-render', 'airport-colours'].forEach((name) => { delete require.cache[require.resolve('../fids-current/js/' + name + '.js')]; }); };
async function page(record, palette, use) {
  const names = ['document', 'fetch', 'Image', 'localStorage', 'Event', 'dispatchEvent', 'OrionStudioRender'];
  const was = names.map((n) => Object.getOwnPropertyDescriptor(globalThis, n));
  const heard = {}, seen = { drawn: 0, asked: [] }, kept = {};
  const set = (n, value) => Object.defineProperty(globalThis, n, { value, configurable: true, writable: true });
  set('document', { addEventListener: (what, fn) => { heard[what] = fn; } });
  set('fetch', async (url) => { seen.asked.push(String(url)); return { ok: true, status: 200, json: async () => record }; });
  set('Image', class { set src(v) { seen.picture = this; seen.pictures = (seen.pictures || 0) + 1; this.at = v; } });
  set('localStorage', { getItem: (k) => kept[k] || null, setItem: (k, v) => { kept[k] = v; } });
  set('Event', class { constructor(type) { this.type = type; } });
  set('dispatchEvent', (e) => { if (e.type === 'resize') seen.drawn += 1; return true; });
  if (palette) kept.fids_logo_palette3_YQM = JSON.stringify({ url: LOGO, pal: palette });
  try {
    fresh();
    const Render = require('../fids-current/js/studio-render.js');
    const draw = (o) => {
      const doc = Schema.newDocument({ family: 'checkin', airport: YQM });
      [doc.canvas.width, doc.canvas.height] = (o || {}).size || [1920, 1080];
      const langs = (o || {}).langs || ['en', 'fr'];
      return Render.canvasHTML(doc, { airport: YQM, family: 'checkin', canvas: doc.canvas, language: langs[0], languages: langs, direction: langs[0] === 'ar' ? 'rtl' : 'ltr', scene: 'default', clock: { time: '1:20pm', time24: '13:20', minutes: 800 },
        rows: { departures: (o || {}).rows || ROWS, arrivals: [] }, nowMs: (o || {}).at || DEC, strictWords: true });
    };
    draw();
    for (let i = 0; i < 20; i++) await new Promise((done) => setImmediate(done));
    const arrives = (src, w, h) => heard.load({ target: { tagName: 'IMG', closest: () => ({}), getAttribute: () => src, naturalWidth: w, naturalHeight: h } });
    return await use({ draw, seen, arrives, Render });
  } finally {
    names.forEach((n, i) => { if (was[i]) Object.defineProperty(globalThis, n, was[i]); else delete globalThis[n]; });
    fresh();
  }
}
const value = (html, name) => (new RegExp('--ck-' + name + ':([^;"]*)').exec(html) || [])[1];
const head = (html) => /<div class="ck-head is-airport[^>]*>/.exec(html)[0];
const four = (html) => ['b1', 'b2', 'b3', 'b4'].map((n) => value(head(html), n));

// the board's own functions, run as the boards run them
const board = vm.runInNewContext('(function(){' + copied + '\nreturn { plan: _fidsRowPalPlan, end: _fidsBandEnd }; })()');
const RECORD = { theme: 'custom', customColors: OWN, rowPalette: 'airport', logo: { url: LOGO } };

test('the rows and the column titles are in the colours of the logo where the airport chose so, and as before where it did not', async () => {
  const plan = board.plan(BLUES);
  assert.deepEqual([plan.odd, plan.even, plan.head], ['#002742', '#003a63', '#004473'], 'the dark blues of the flight list of Moncton');
  await page(RECORD, BLUES, ({ draw, Render }) => {
    const html = draw();
    assert.deepEqual([value(html, 'odd'), value(html, 'even'), value(html, 'odd-ink'), value(html, 'even-ink'), value(html, 'back')], [plan.odd, plan.even, '#FFFFFF', '#FFFFFF', OWN.bg]);
    assert.ok(value(html, 'cols').endsWith(',' + plan.head), value(html, 'cols'));
    // and the small drawing of the usual look of the flight list has them
    assert.deepEqual(Render.logoRows('YQM'), { rowOdd: plan.odd, rowEven: plan.even, text: '#ffffff' });
  });
  for (const record of [{ ...RECORD, rowPalette: '' }, { ...RECORD, rowPalette: undefined }]) await page(record, BLUES, ({ draw, Render }) => {
    const html = draw();
    assert.equal(Render.logoRows('YQM'), null);
    assert.deepEqual([value(html, 'odd'), value(html, 'even'), value(html, 'cols')], [OWN.rowOdd, OWN.rowEven, undefined]);
  });
  // it stands over the look of the hour too, as on the board
  await page({ ...RECORD, dayNight: { enabled: true, day: 'mist', night: 'tus-teal', dayStart: '06:00', nightStart: '20:00' } }, BLUES, ({ draw }) => assert.equal(value(draw(), 'odd'), plan.odd));
  // a logo all in red reads as Cancelled: the column titles alone
  const reds = ['#8e1020', '#c8102e', '#d42341', '#a50d24'], red = board.plan(reds);
  assert.equal(red.rows, false);
  await page(RECORD, reds, ({ draw, Render }) => { const html = draw(); assert.equal(Render.logoRows('YQM'), null); assert.equal(value(html, 'odd'), OWN.rowOdd); assert.ok(value(html, 'cols').endsWith(',' + red.head)); });
  assert.match(CSS, /\.ck-cols\{[^}]*background:var\(--ck-cols,linear-gradient\(180deg,#9AA2AC/);
});

// the finished set of colours an airport picked for its rows (rowColours)
const PICK = { way: 'own', option: 'own', odd: '#f2f2ea', even: '#12324f', head: '#8fb7d9', words: '#1a2b3c', touch: '#0060a9', touch2: '#f5a623', line: ['#0060a9'] };
const contrast = (a, b) => { const l = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0); const x = l(a), y = l(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

test('the row colours picked for an airport are on its check-in screens and in the small drawings too', async () => {
  const picked = Colours.painted(Colours.set(PICK));
  const PLAN = ['odd', 'even', 'odd-ink', 'even-ink', 'odd-code', 'even-code', 'odd-gate', 'even-gate', 'cols', 'cols-ink', 'edge'];
  const want = [PICK.odd, PICK.even, picked.on[0].words, picked.on[1].words, picked.on[0].code, picked.on[1].code, picked.on[0].gate, picked.on[1].gate, PICK.head, picked.titles, PICK.touch2];
  await page({ ...RECORD, rowColours: PICK }, BLUES, ({ draw, Render }) => {
    const html = draw();
    assert.deepEqual(PLAN.map((name) => value(html, name)), want, 'over the theme and over the older choice, as the list paints them');
    assert.deepEqual(Render.logoRows('YQM'), { rowOdd: PICK.odd, rowEven: PICK.even, text: PICK.words });
    // each row has the lettering made for its ground: deep on the light one
    const marks = [...html.matchAll(/<span class="ck-lettering"><img [^>]*src="([^"]+)"/g)].map((m) => m[1]);
    if (marks.length) assert.ok(!/-(white|light)\./.test(marks[0]) && /-(white|light)\./.test(marks[1]), marks.join(' '));
    // white words stand on the colours of the cards beside them
    for (const name of ['accent', 'dark', 'label']) assert.ok(contrast('#ffffff', value(html, name)) >= 4.5, name + ' ' + value(html, name));
  });
  const light = { ...PICK, even: '#e2eaf2', head: '#ffffff', touch: '', touch2: '' };
  await page({ ...RECORD, rowColours: light }, BLUES, ({ draw }) => {
    const html = draw();
    for (const name of ['accent', 'dark', 'label']) assert.ok(contrast('#ffffff', value(html, name)) >= 4.5, 'a set with no dark row: ' + name + ' ' + value(html, name));
    assert.deepEqual([value(html, 'odd-gate'), value(html, 'edge')], [PICK.words, undefined], 'with no second touch the gate is a word of the row, and there is no bar');
    assert.ok(contrast(value(html, 'cols-ink'), '#ffffff') >= 4.5, 'and the titles read on white');
  });
  // a look the schedule names for the hour is drawn without it; its own look is with it
  const plan = (day) => ({ enabled: true, day, night: 'tus-teal', dayStart: '06:00', nightStart: '20:00' });
  await page({ ...RECORD, rowPalette: '', rowColours: PICK, dayNight: plan('mist') }, BLUES, ({ draw }) => assert.deepEqual([value(draw(), 'odd'), value(draw(), 'edge')], ['#E7E3DD', undefined]));
  await page({ ...RECORD, rowColours: PICK, dayNight: plan('') }, BLUES, ({ draw }) => assert.equal(value(draw(), 'odd'), PICK.odd));
  // and one of another shape is nothing chosen
  await page({ ...RECORD, rowPalette: '', rowColours: { ...PICK, night: '#000000' } }, BLUES, ({ draw, Render }) => { assert.equal(value(draw(), 'odd'), OWN.rowOdd); assert.equal(Render.logoRows('YQM'), null); });
  assert.match(CSS, /\.ck-cols\{[^}]*border-bottom:[^;]*var\(--ck-cols-line,#FAC120\);color:var\(--ck-cols-ink,#fff\)\}/);
  assert.match(CSS, /\.ck-row:is\(\.is-final,\.is-late,\.is-shut,\.is-off,\.is-away\) :is\(\.ck-code,\.ck-gate\)\{color:inherit\}/, 'a row in its status keeps its own words');
  assert.match(CSS, /\.ck-row:is\(\.is-final,\.is-late,\.is-shut,\.is-off,\.is-away\)\{box-shadow:none\}/, 'and has no bar');
});

test('the band wears the holiday of the day, else the colours of the logo, else the navy of the list', async () => {
  const core = CORE.slice(CORE.indexOf('\nvar HOLIDAY_BAND = {'), CORE.indexOf('\n};', CORE.indexOf('\nvar HOLIDAY_BAND = {')) + 3);
  const HOLIDAY = vm.runInNewContext(core + ' HOLIDAY_BAND');
  const same = (a, b, what) => assert.deepEqual(a.map((c) => c.toUpperCase()), [...b].map((c) => c.toUpperCase()), what);
  await page(RECORD, BLUES, ({ draw }) => {
    same(four(draw()), HOLIDAY['christmas-snow'], 'the winter snow');
    same(four(draw({ at: EVE })), HOLIDAY['new-year'], 'New Year');
    same(four(draw({ at: FEB })), [board.end(BLUES[0]), BLUES[1], BLUES[2], board.end(BLUES[3])], 'a day like any other');
    assert.deepEqual([DEC, EVE, FEB].map((at) => value(head(draw({ at })), 'white')), ['#F5FAFF', '#FFF8E8', '#ffffff']);
    // the flag of Acadia, the first half of August at Moncton
    const season = vm.runInNewContext('(' + /var ACADIAN_SEASON = (\{[^}]*\});/.exec(CORE)[1] + ')');
    assert.deepEqual({ ...season }, { iata: 'YQM', style: 'silk-acadian', tz: 'America/Moncton', month: 8, from: 1, to: 15 });
    const flag = /body\[data-fids-banner="silk-acadian"\] \.fids-banner \{\s*background: linear-gradient\(100deg,\s*(#\w+) 0%, (#\w+) 18%, (#\w+) 43%, #\w+ 57%, (#\w+) 82%, (#\w+) 100%\)/.exec(LIST);
    same(four(draw({ at: AUG })), [flag[1], flag[2], flag[4], flag[5]], 'Acadia'); assert.equal(value(head(draw({ at: AUG })), 'white'), flag[3]);
    assert.doesNotMatch(head(draw({ at: AUG })), /has-snow|has-year/);
    for (const at of [AUG + 86400000, AUG - 15 * 86400000]) same(four(draw({ at })), [board.end(BLUES[0]), BLUES[1], BLUES[2], board.end(BLUES[3])], new Date(at).toISOString());
  });
  await page({ ...RECORD, logo: undefined }, null, ({ draw }) => {
    const bare = four(draw({ at: FEB }));
    bare.forEach((colour, i) => assert.ok(LIST.includes('var(--fids-band-' + (i + 1) + ', ' + colour + ')'), colour));
  });
});

test('a logo that is not known yet is read once, as the board reads it, and the screen is drawn again when its colours or its shape are in', async () => {
  await page(RECORD, null, async ({ draw, seen, arrives, Render }) => {
    draw();
    assert.equal(value(draw(), 'odd'), OWN.rowOdd, 'the look of the airport until the logo is read');
    assert.match(seen.picture.at, /^https:|^\/logoimg\?u=/);
    const before = [seen.drawn, Render.airportLook('YQM')];
    arrives(LOGO, 860, 350);
    assert.equal(seen.drawn, before[0] + 1);
    assert.notEqual(Render.airportLook('YQM'), before[1], 'and the small pictures of the Studio know of it');
    arrives(LOGO, 860, 350); arrives(LOGO, 1720, 700);
    assert.equal(seen.drawn, before[0] + 1, 'once');
    arrives(LOGO, 0, 0);
    assert.equal(seen.drawn, before[0] + 1, 'a picture that says no size changes nothing');
    // the logo a design brought with it is another picture: its shape counts too
    const known = Render.airportLook('YQM');
    arrives('data:image/png;base64,AAAA', 1200, 300);
    assert.notEqual(Render.airportLook('YQM'), known);
  });
});

test('a TV that starts before its network reads the logo again, a logo with no colours less and less often', async () => {
  const clock = Date.now;
  let later = 0;
  Date.now = () => clock() + later;
  try {
    await page(RECORD, null, async ({ draw, seen }) => {
      const rest = async () => { for (let i = 0; i < 20; i++) await new Promise((done) => setImmediate(done)); };
      const fails = async () => { seen.picture.onerror(); await rest(); draw(); await rest(); };
      const minutes = [];
      draw(); await rest(); await fails();
      for (let m = 1; m <= 60; m++) { const before = seen.pictures; later = m * 60000 + 1000; draw(); await rest(); if (seen.pictures > before) { minutes.push(m); await fails(); } }
      assert.deepEqual(minutes, [1, 3, 7, 15, 25, 35, 45, 55], 'after a minute, then later and later, then every ten');
      // the network is there: the colours are in with the next reading
      localStorage.setItem('fids_logo_palette3_YQM', JSON.stringify({ url: LOGO, pal: BLUES }));
      later = 70 * 60000;
      assert.equal(value(draw(), 'odd'), board.plan(BLUES).odd);
      const last = seen.pictures; later = 700 * 60000; draw(); await rest();
      assert.equal(seen.pictures, last, 'and it is not read again');
    });
  } finally { Date.now = clock; }
});

test('the logo is as large as the airport has it on its boards', async () => {
  const size = (name) => vm.runInNewContext('(' + /function _fidsApLogoScale\(size\) \{[\s\S]*?\n\}/.exec(CORE)[0] + ')')(name);
  let wide = Infinity;
  for (const name of ['large', 'medium', 'small']) await page({ ...RECORD, logo: { url: LOGO, size: name } }, BLUES, ({ draw, arrives }) => {
    arrives(LOGO, 860, 350);
    const band = head(draw()), light = parseFloat(value(band, 'w2')) - parseFloat(value(band, 'w1'));
    assert.equal(value(band, 'logo-h'), (10.2 * size(name)).toFixed(2) + 'em', name);
    assert.ok(light < wide, name + ': and its light with it'); wide = light;
  });
});

test('the light is as wide as the logo, the words stand on solid colour on both sides of it, and the year is clear of it', async () => {
  const turn = 100 * Math.PI / 180, sx = Math.sin(turn), sy = -Math.cos(turn);
  await page(RECORD, BLUES, ({ draw, arrives }) => {
    for (const shape of [0.6, 1, 1.7, 2.46, 4]) {
      arrives(LOGO, shape * 350, 350);
      for (const size of [[1920, 1080], [1920, 1200], [1280, 720], [1080, 1920]]) for (const langs of [['en', 'fr'], ['de', 'en'], ['pt', 'zh'], ['ar', 'en'], ['fr']]) for (const at of [DEC, EVE, FEB]) {
        const html = draw({ size, langs, at }), band = head(html), what = [shape, size, langs, new Date(at).toISOString().slice(0, 10)].join(' ');
        const s = Object.fromEntries(['s1', 'm1', 'w1', 'w2', 'm2', 's2'].map((n) => [n, parseFloat(value(band, n))]));
        assert.ok(s.s1 <= s.m1 && s.m1 <= s.w1 && s.w1 < s.w2 && s.w2 < s.m2 && s.m2 < s.s2 && s.s2 <= 100, what + ' ' + JSON.stringify(s));
        const tall = size[1] > size[0], h = size[1] * 0.18, em = (tall ? Math.min(size[0] / 760, h / 250) : h / 133) * 10, W = size[0] / em, H = h / em;
        const along = W * sx + H * sy, of = (x, y) => (((x - W / 2) * sx + (y - H / 2) * sy) / along + 0.5) * 100;
        // the logo as css/studio-modules.css draws it, in its own proportions
        const most = parseFloat(value(band, 'logo')), w = Math.min(most, 10.2 * shape), tallness = Math.min(10.2, w / shape);
        assert.ok(most <= 24 && most >= W * 0.2 - 4, what);
        if (tall) assert.ok(of(3.4 + w, 7.25 + tallness / 2) <= s.w2, what + ': the whole logo in the light');
        else {
          assert.ok(of((W - w) / 2, (H - tallness) / 2) >= s.w1 && of((W + w) / 2, (H + tallness) / 2) <= s.w2, what + ': the whole logo in the light ' + JSON.stringify(s));
          assert.ok(Math.abs(s.w1 + s.w2 - 100) < 0.2 && Math.abs(s.s1 + s.s2 - 100) < 0.2, what + ': the same on both sides');
        }
        const year = /class="ck-ny [^>]*inset-inline-start:([\d.]+)em;width:([\d.]+)em/.exec(html);
        assert.equal(!!year, at === EVE, what);
        if (year) assert.ok(Number(year[1]) >= (tall ? 3.4 + w : (W + w) / 2), what + ': the year beside the logo');
        // (the stops are written to a tenth: at the limit itself either will do)
        if (Math.abs(s.w1 - s.s1 - 4) > 0.15 || tall) assert.equal((html.match(/class="ck-flakes"/g) || []).length, at === DEC && (tall || s.w1 - s.s1 > 4) ? 1 : 0, what + ': no sliver of snow');
      }
    }
  });
  const rule = /\.ck-head\.is-airport\{[^}]*\}/.exec(CSS)[0];
  assert.match(rule, /linear-gradient\(var\(--ck-turn,100deg\),var\(--ck-b1\) 0%,var\(--ck-b1\) var\(--ck-s1\),var\(--ck-b2\) var\(--ck-m1\),var\(--ck-white\) var\(--ck-w1\),var\(--ck-white\) var\(--ck-w2\),var\(--ck-b3\) var\(--ck-m2\),var\(--ck-b4\) var\(--ck-s2\),var\(--ck-b4\) 100%\)/);
  assert.match(CSS, /\.is-airport \.ck-apmark img\{height:var\(--ck-logo-h,10\.2em\);max-width:var\(--ck-logo,24em\)/);
  // upright in a language written from the right, the logo and its light are at the right
  assert.match(CSS, /\[data-direction="rtl"\] \.ck-head\.is-airport\.is-tall\{--ck-turn:260deg\}/);
  // and the wide one leans the other way: the same on both sides, so every stop holds
  assert.match(CSS, /\[data-direction="rtl"\] \.ck-head\.is-airport:not\(\.is-tall\)\{--ck-turn:80deg\}/);
});
