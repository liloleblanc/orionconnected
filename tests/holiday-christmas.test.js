'use strict';

// v24219 — Christmas, the winter snow look: body[data-fids-holiday="christmas-snow"]
// from 1 to 30 December on the airport's own calendar day, at airports in the
// countries where Christmas Day is a public holiday, and nowhere else; gone on
// 31 December (the New Year Eve hook). Snowflake panels placed by measuring
// the free space of each band, and a ribbon on a band edge, only while the
// look is set. Thanksgiving's layers stay Thanksgiving's.
// v24224: the hook now answers New Year (new-year, tests/holiday-newyear.test.js),
// so 31 December and 1 January read 'new-year' here where they read '' (no
// look) before; each such line still holds that the winter snow is gone.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const CORE = read('fids-current/js/fids-core.js');
const CSS = read('fids-current/css/display-overrides.css');
const R = require(path.join(ROOT, 'fids-current/js/remembrance.js'));

function fn(name) {
  const at = CORE.indexOf('function ' + name + '(');
  assert.ok(at >= 0, name);
  return CORE.slice(at, CORE.indexOf('\n}\n', at) + 2);
}
// the roster's own airport → country table and every airport with its zone
const COUNTRY_SRC = CORE.slice(CORE.indexOf('const _IATA_CC_GROUPS = {'), CORE.indexOf('\n}\n', CORE.indexOf('function airportCountry(')) + 2);
const airportCountry = new Function(COUNTRY_SRC + 'return airportCountry;')();
const AP = new Function(CORE.slice(CORE.indexOf('const AP = {'), CORE.indexOf('\n};\n', CORE.indexOf('const AP = {')) + 3) + 'return AP;')();

const HELPERS = () => fn('fidsLocalDateKey') + fn('_fidsAirportYmd') + fn('_fidsChristmasOn') + fn('_fidsNewYearOn') + fn('_fidsNewYearEveLook') + fn('_fidsHolidayFor');
const holidayWith = (search) => new Function('AP', 'location', 'FidsRemembrance', 'airportCountry', HELPERS() + 'return _fidsHolidayFor;')(
  AP, { search: search || '' }, R, airportCountry);
const christmasOn = new Function(fn('_fidsChristmasOn') + 'return _fidsChristmasOn;')();
const h = holidayWith('');
const XS = 'christmas-snow';
const NY = 'new-year';

// the country the board reads for an airport, as _fidsHolidayFor reads it
function countryOf(ap) {
  const c = (AP[ap] || {}).country || '';
  if (c) return /^(CA|CAN|Canada)$/i.test(String(c)) ? 'CA' : String(c).toUpperCase();
  return airportCountry(ap) || (/^Y[A-Z]{2}$/.test(ap) ? 'CA' : '');
}

test('1 to 30 December on the airport\'s own day; not 30 November, not 31 December', () => {
  // Moncton is UTC-4 in December
  assert.equal(h('YQM', new Date('2026-12-01T04:00:00Z')), XS, '00:00 on 1 December in Moncton');
  assert.equal(h('YQM', new Date('2026-12-01T03:59:00Z')), '', '23:59 on 30 November in Moncton');
  assert.equal(h('YQM', new Date('2026-11-30T16:00:00Z')), '');
  assert.equal(h('YQM', new Date('2026-12-17T12:00:00Z')), XS);
  assert.equal(h('YQM', new Date('2026-12-25T12:00:00Z')), XS);
  assert.equal(h('YQM', new Date('2026-12-30T16:00:00Z')), XS);
  assert.equal(h('YQM', new Date('2026-12-31T03:59:00Z')), XS, '23:59 on 30 December in Moncton');
  assert.equal(h('YQM', new Date('2026-12-31T04:00:00Z')), NY, '00:00 on 31 December in Moncton: New Year Eve');
  assert.equal(h('YQM', new Date('2026-12-31T16:00:00Z')), NY);
  assert.equal(h('YQM', new Date('2027-01-01T16:00:00Z')), NY);
  assert.equal(h('YQM', new Date('2027-01-02T16:00:00Z')), '');
  assert.equal(h('YQM', new Date('2027-12-01T16:00:00Z')), XS, 'every year');
  assert.equal(h('LHR', new Date('2026-12-15T12:00:00Z')), XS);
  assert.equal(h('SYD', new Date('2026-12-15T02:00:00Z')), XS);
  assert.equal(h('JFK', new Date('2026-12-15T17:00:00Z')), XS);
});

test('the date is the airport\'s, not UTC\'s: Vancouver and Halifax at the same instant', () => {
  // 05:00 UTC on 31 December is 21:00 on the 30th in Vancouver, 01:00 on
  // the 31st in Halifax
  const at = new Date('2026-12-31T05:00:00Z');
  assert.equal(h('YVR', at), XS, 'still 30 December in Vancouver');
  assert.equal(h('YHZ', at), NY, 'already 31 December in Halifax');
  // and at the start: 05:00 UTC on 1 December is 1 December in Halifax and
  // still 30 November in Vancouver
  const start = new Date('2026-12-01T05:00:00Z');
  assert.equal(h('YHZ', start), XS);
  assert.equal(h('YVR', start), '');
  // Auckland is a day ahead: 30 December 12:00 UTC is already the 31st there
  assert.equal(h('AKL', new Date('2026-12-30T12:00:00Z')), NY);
  assert.equal(h('AKL', new Date('2026-11-30T12:00:00Z')), XS, '1 December in Auckland');
});

// _fidsAirportYmd reads the day in the airport's zone, and in UTC where it
// has none: every airport that keeps the look carries its zone, so the look
// starts and ends at its own midnight (Buenos Aires is UTC-3, Seoul UTC+9).
test('every airport that keeps the winter snow carries its own zone', () => {
  const at = new Date('2026-12-20T12:00:00Z');
  const missing = Object.keys(AP).filter((ap) => h(ap, at) === XS && !AP[ap].tz);
  assert.deepEqual(missing, []);
  for (const [ap, tz] of [['AEP', 'America/Argentina/Buenos_Aires'], ['GIG', 'America/Sao_Paulo'], ['SDU', 'America/Sao_Paulo'],
    ['CGH', 'America/Sao_Paulo'], ['CIA', 'Europe/Rome'], ['BMA', 'Europe/Stockholm'], ['GMP', 'Asia/Seoul']]) assert.equal(AP[ap].tz, tz, ap);
  // Aeroparque: 21:00 on 30 November there is not December yet, and 21:00
  // on 30 December is still the 30th
  assert.equal(h('AEP', new Date('2026-12-01T00:30:00Z')), '', '21:30 on 30 November in Buenos Aires');
  assert.equal(h('AEP', new Date('2026-12-01T03:00:00Z')), XS, '00:00 on 1 December in Buenos Aires');
  assert.equal(h('AEP', new Date('2026-12-31T00:30:00Z')), XS, '21:30 on 30 December in Buenos Aires');
  // Gimpo: 09:00 on 31 December there is New Year Eve, not the 30th
  assert.equal(h('GMP', new Date('2026-12-31T00:00:00Z')), NY, '09:00 on 31 December in Seoul');
  assert.equal(h('GMP', new Date('2026-11-30T15:00:00Z')), XS, '00:00 on 1 December in Seoul');
});

// Every country of the airports on the roster, decided: these are the ones
// where Christmas Day is not a public holiday.
const OFF_ON_ROSTER = ['AE', 'BH', 'CN', 'DZ', 'EG', 'ET', 'IL', 'JP', 'KW', 'MA', 'OM', 'QA', 'SA', 'TH', 'TN', 'TR', 'TW', 'VN'];

test('off in every country where Christmas Day is not a public holiday, by a real airport of each', () => {
  const at = new Date('2026-12-20T12:00:00Z');
  const one = { AE: 'DXB', BH: 'BAH', CN: 'PEK', DZ: 'ALG', EG: 'CAI', ET: 'ADD', IL: 'TLV', JP: 'NRT', KW: 'KWI', MA: 'CMN', OM: 'MCT', QA: 'DOH', SA: 'RUH', TH: 'BKK', TN: 'TUN', TR: 'IST', TW: 'TPE', VN: 'HAN' };
  assert.deepEqual(Object.keys(one).sort(), OFF_ON_ROSTER);
  for (const [cc, ap] of Object.entries(one)) {
    assert.equal(countryOf(ap), cc, ap + ' is in ' + cc);
    assert.equal(h(ap, at), '', ap + ' (' + cc + ') keeps no look');
    assert.equal(christmasOn(cc), false, cc);
  }
  // and the ones that keep it, among them the near neighbours of the list
  for (const [ap, cc] of [['HKG', 'HK'], ['ISB', 'PK'], ['DEL', 'IN'], ['ICN', 'KR'], ['SIN', 'SG'], ['KUL', 'MY'], ['CGK', 'ID'], ['MNL', 'PH'],
    ['AMM', 'JO'], ['CMB', 'LK'], ['NBO', 'KE'], ['LOS', 'NG'], ['RMO', 'MD'], ['VRA', 'CU'], ['DUB', 'IE'], ['ZRH', 'CH'], ['KEF', 'IS'], ['YQM', 'CA']]) {
    assert.equal(countryOf(ap), cc, ap + ' is in ' + cc);
    assert.equal(h(ap, at), XS, ap + ' (' + cc + ') keeps the look');
  }
  // Macau keeps it too (mainland China does not); an unknown country, none
  assert.equal(christmasOn('MO'), true);
  assert.equal(christmasOn(''), false);
  assert.equal(christmasOn('cn'), false, 'any case');
});

test('every airport on the roster: the look follows its country, and the off list is exactly the decided one', () => {
  const at = new Date('2026-12-20T12:00:00Z');
  const off = new Set(), on = new Set();
  for (const ap of Object.keys(AP)) {
    const cc = countryOf(ap), look = h(ap, at);
    assert.equal(look, cc && christmasOn(cc) ? XS : '', ap + ' (' + cc + ')');
    (look ? on : off).add(cc || '?');
  }
  // the one airport whose country the roster cannot tell keeps no look
  assert.deepEqual([...off].sort(), ['?', ...OFF_ON_ROSTER].sort());
  assert.ok(on.has('CA') && on.has('US') && on.has('GB') && on.has('HK'));
  assert.ok(on.size > 60, on.size + ' countries keep the look');
  // the reason sits beside the list
  const list = fn('_fidsChristmasOn');
  for (const cc of OFF_ON_ROSTER) assert.match(list, new RegExp('\\b' + cc + ': 1\\b'), cc);
  const note = CORE.slice(CORE.indexOf('// The winter snow is shown only where 25 December is a public holiday.'), CORE.indexOf('function _fidsChristmasOn('));
  assert.match(note, /Hong Kong and Macau keep it/);
});

test('?holiday=christmas-snow previews it anywhere, any day; ?holiday=none turns it off', () => {
  assert.equal(holidayWith('?holiday=christmas-snow')('NRT', new Date('2026-03-01T12:00:00Z')), XS);
  assert.equal(holidayWith('?holiday=christmas-snow')('YQM', new Date('2026-12-31T16:00:00Z')), XS);
  assert.equal(holidayWith('?holiday=none')('YQM', new Date('2026-12-17T16:00:00Z')), '');
});

test('31 December is the New Year Eve hook, and New Year takes it', () => {
  assert.match(CORE, /\/\/ 31 DECEMBER: THE NEW YEAR EVE HOOK\./);
  assert.match(fn('_fidsNewYearEveLook'), /\{\n  return _fidsNewYearOn\(cc\) \? 'new-year' : '';\n\}/);
  assert.match(fn('_fidsHolidayFor'), /if \(t\.m === 12\) \{\s*if \(t\.d <= 30\) return _fidsChristmasOn\(cc\) \? 'christmas-snow' : '';\s*return _fidsNewYearEveLook\(cc, t\) \|\| '';\s*\}/);
});

test('Remembrance and Thanksgiving keep their days and their order', () => {
  assert.equal(h('YQM', new Date('2026-11-11T15:00:00Z')), 'remembrance-ca');
  assert.equal(h('DCA', new Date('2026-11-11T15:00:00Z')), 'veterans-us');
  assert.equal(h('YQM', new Date('2026-10-12T15:00:00Z')), 'thanksgiving-ca');
  const body = fn('_fidsHolidayFor');
  const rem = body.indexOf('FidsRemembrance.lookFor'), xmas = body.indexOf("'christmas-snow'"), tg = body.indexOf("'thanksgiving-ca'");
  assert.ok(rem > 0 && rem < xmas && xmas < tg, 'remembrance, then the winter snow, then Thanksgiving');
});

test('the band colours go in through the palette hook, with a near-white centre', () => {
  assert.match(CORE, /'christmas-snow': \['#071B3C', '#1D4C86', '#1D4C86', '#071B3C'\]/);
  const block = xmasBlock();
  assert.match(block, /#F5FAFF var\(--fids-band-w1, 39%\), #F5FAFF var\(--fids-band-w2, 54%\)/);
});

function xmasBlock() {
  const at = CSS.indexOf('A HOLIDAY LOOK: CHRISTMAS, "WINTER SNOW"');
  assert.ok(at > 0);
  return CSS.slice(at, CSS.indexOf('/* ══', at + 10));
}

test('the CSS is keyed on the look, draws no words, moves nothing and needs a big screen', () => {
  const block = xmasBlock();
  const rules = block.slice(block.indexOf('*/') + 2).split('}').filter((r) => r.includes('{'));
  assert.ok(rules.length >= 8);
  for (const r of rules) {
    const sel = r.slice(0, r.lastIndexOf('{')).replace(/@media[^{]*\{/, '');
    for (const one of sel.split(',')) if (one.trim()) assert.match(one, /\[data-fids-holiday="christmas-snow"\]/, one.slice(0, 90));
  }
  assert.doesNotMatch(block, /content:\s*['"][^'"]+['"]/, 'no words drawn by CSS');
  assert.doesNotMatch(block, /animation|transition|@keyframes/, 'the flakes are still');
  // the ice and gate ribbons and the mock's colours
  assert.match(block, /linear-gradient\(90deg, #9FC4E8, #FFFFFF 35%, #C9DDF0 60%, #7FA9D4\)/);
  assert.match(block, /linear-gradient\(90deg, #1D4C86, #9FC4E8 45%, #FFFFFF 60%, #5E93C6\)/);
  // every panel and ribbon is shown only on a screen 701px wide or more
  const base = /\.b5-band > \.xs-ribbon \{ display: none; position: absolute; pointer-events: none; \}/;
  assert.match(block, base);
  for (const m of block.matchAll(/display: block/g)) {
    const before = block.slice(0, m.index);
    assert.ok(before.lastIndexOf('@media (min-width: 701px)') > before.lastIndexOf('\n}\n'), 'display: block only inside the 701px query');
  }
  // the art files the CSS names, with a cache token
  const urls = [...block.matchAll(/url\("(\/holidays\/christmas\/[a-z-]+\.webp)\?v=\d+"\)/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(urls)].sort(), ['/holidays/christmas/snowflakes-blue.webp', '/holidays/christmas/snowflakes-ice.webp']);
  assert.match(block, /\.g8-r1 > \.xs-flakes \{[^}]*snowflakes-blue\.webp/, 'blue flakes on the light gate band');
});

// ── the layers, run on a small stand-in page ──────────────────────────────
function el(cls, rect, opts = {}) {
  const e = {
    className: cls, children: [], parentNode: null, style: {}, dataset: {}, attrs: {},
    _rect: rect || [0, 0, 0, 0], _sel: opts.sel || {}, clientTop: 0, _after: opts.after || null,
    setAttribute(k, v) { this.attrs[k] = v; },
    getBoundingClientRect() { const [l, t, w, h] = this._rect; return { left: l, top: t, width: w, height: h, right: l + w, bottom: t + h }; },
    appendChild(c) { c.parentNode = this; this.children.push(c); return c; },
    insertBefore(c, ref) { c.parentNode = this; const i = this.children.indexOf(ref); this.children.splice(i < 0 ? this.children.length : i, 0, c); return c; },
    removeChild(c) { this.children = this.children.filter((x) => x !== c); c.parentNode = null; return c; },
    querySelector(q) {
      const m = /^:scope > \.([\w-]+)$/.exec(q);
      if (m) return this.children.find((c) => String(c.className).split(' ').includes(m[1])) || null;
      return (this._sel[q] || [])[0] || null;
    },
    querySelectorAll(q) {
      // a comma list: every part the stand-in knows
      return q.split(',').map((s) => s.trim()).flatMap((s) => this._sel[s] || []);
    }
  };
  return e;
}
// the 1080p boards as measured on the real pages (departures banner, Air
// Canada gate 4, baggage band)
function page(width = 1920, slotSel) {
  const k = width / 1920;
  const box = (l, t, w, h) => el('', [l * k, t, w * k, h]);
  const banner = el('fids-banner', [0, 0, 1920 * k, 128], { sel: {
    '#hdrBoard > *': [box(200, 12, 253, 52), box(200, 64, 178, 52)], '.fids-board-icon': [box(124, 36, 56, 56)],
    '#fidsAirportPill': [box(820, 20, 280, 88)], '#clock': [box(1597, 19, 233, 65)], '#clockDate > *': [box(1367, 85, 250, 26), box(1634, 85, 196, 26)]
  } });
  const slot = el('g8-r1-logoslot', [38 * k, 7, 478 * k, 100]);
  const right = el('g8-r1-right', [1478 * k, 0, 442 * k, 138]);
  const slotIn = slotSel ? Object.fromEntries(Object.entries(slotSel).map(([q, list]) => [q, list.map((b) => box(...b))]))
    : { '.g8-r1-logoslot img': [box(38, 7, 416, 100)] };
  const band = el('g8-r1 g8-r1-silk', [0, 0, 1920 * k, 140], { sel: {
    ...slotIn, '.octb-apmark': [box(1083, 10, 89, 99)], '.octb-apsep': [box(1176, 27, 14, 64)],
    '.octb-clock': [box(1194, 23, 273, 64)], '.octb-date > *': [box(1025, 117, 218, 22), box(1287, 117, 173, 22)]
  }, after: { position: 'absolute', top: '113px' } });
  band.appendChild(slot); band.appendChild(right);
  const bin = el('b5-bin', [0, 0, 1920 * k, 176]);
  const bags = el('b5-band', [0, 0, 1920 * k, 176], { sel: {
    '.b5-kick > *': [box(92, 46, 172, 30), box(299, 46, 235, 30)], '.b5-kico': [box(40, 42, 38, 38)],
    '.b5-welcome': [box(40, 88, 906, 46)], '.b5-welcome > *': [box(40, 84, 425, 53), box(523, 84, 418, 53)], '.b5-clockwx': [box(982, 26, 906, 125)]
  } });
  bags.appendChild(el('b5-scrim', [0, 0, 1920 * k, 176])); bags.appendChild(bin);
  const body = { dataset: {} };
  const hosts = { '#fidsBanner': [banner], '.g8-r1': [band], '#baggageView .b5 .b5-band': [bags] };
  const document = {
    body, getElementById: (id) => (id === 'fidsBanner' ? banner : null),
    querySelectorAll: (q) => hosts[q] || [], querySelector: (q) => (hosts[q] || [])[0] || null,
    createElement: () => el('', [0, 0, 0, 0])
  };
  const getComputedStyle = (e, pseudo) => (pseudo === '::after' && e._after) || { position: 'static', top: 'auto' };
  // v24286 — _ocPhonePage: no layer over the phone list of fids.html (no window here: never a phone)
  const run = new Function('document', 'getComputedStyle', fn('_ocPhonePage') + fn('_tgEdges') + fn('_xsPanel') + fn('_xsRibbon')
    + CORE.slice(CORE.indexOf('var _XMAS_LAYERS = ['), CORE.indexOf('];', CORE.indexOf('var _XMAS_LAYERS = [')) + 2)
    + fn('_fidsXmasLayers') + 'return _fidsXmasLayers;')(document, getComputedStyle);
  return { run, body, banner, band, bags, bin };
}
const kids = (h) => h.children.map((c) => c.className).filter((c) => /^(xs|tg)-/.test(c));
const box = (e) => { const s = e.style; return { l: parseFloat(s.left), t: parseFloat(s.top), w: parseFloat(s.width), h: parseFloat(s.height) }; };

test('the layers exist only while the look is set, and go the moment it is not', () => {
  const P = page();
  P.run();
  assert.deepEqual([kids(P.banner), kids(P.band), kids(P.bags)], [[], [], []], 'no look: nothing made');
  P.body.dataset.fidsHoliday = 'thanksgiving-ca';
  P.run();
  assert.deepEqual([kids(P.banner), kids(P.band), kids(P.bags)], [[], [], []], 'not under another look');
  P.body.dataset.fidsHoliday = XS;
  P.run();
  assert.deepEqual(kids(P.banner), ['xs-flakes-a', 'xs-flakes-b', 'xs-ribbon']);
  assert.deepEqual(P.band.children.map((c) => c.className), ['xs-ribbon', 'g8-r1-logoslot', 'g8-r1-right', 'xs-flakes'],
    'the gate ribbon under the airline artwork (a lockup drawn to the foot of the band sits over it)');
  assert.deepEqual(P.bags.children.map((c) => c.className), ['b5-scrim', 'xs-flakes', 'xs-ribbon', 'b5-bin'], 'over the scrim, under the words');
  P.run();
  assert.equal(kids(P.banner).length, 3, 'made once');
  for (const c of [...P.banner.children, ...P.band.children, ...P.bags.children]) if (/^xs-/.test(c.className)) assert.equal(c.attrs['aria-hidden'], 'true');
  delete P.body.dataset.fidsHoliday;
  P.run();
  assert.deepEqual([kids(P.banner), kids(P.band), kids(P.bags)], [[], [], []], '31 December: gone without a reload');
  assert.match(CORE, /_ocEvery\(_fidsXmasLayers, 2000\)/);
});

test('each panel sits in its free gap, 24px clear of every word, logo, clock and date', () => {
  for (const width of [1920, 1680]) {
    const P = page(width), k = width / 1920;
    P.body.dataset.fidsHoliday = XS;
    P.run();
    const pick = (h, c) => h.children.find((x) => x.className === c);
    // the banner: title (right edge 453) to the logo (820), logo (1100) to the date (1367)
    const a = box(pick(P.banner, 'xs-flakes-a')), b = box(pick(P.banner, 'xs-flakes-b'));
    assert.equal(pick(P.banner, 'xs-flakes-a').style.display, '');
    assert.ok(a.l >= 453 * k + 24 - 1 && a.l + a.w <= 820 * k - 24 + 1, JSON.stringify(a));
    assert.ok(b.l >= 1100 * k + 24 - 1 && b.l + b.w <= 1367 * k - 24 + 1, JSON.stringify(b));
    assert.ok(a.t === 0 && a.t + a.h <= 128 - 7, 'above the ribbon');
    const rb = box(pick(P.banner, 'xs-ribbon'));
    assert.deepEqual(rb, { l: 0, t: 121, w: Math.round(1920 * k), h: 7 }, 'the ice ribbon on the banner bottom edge');
    // the gate: the Air Canada lockup (right edge 454) to the date words (1025)
    const g = box(pick(P.band, 'xs-flakes'));
    assert.ok(g.l >= 454 * k + 24 - 1 && g.l + g.w <= 1025 * k - 24 + 1, JSON.stringify(g));
    const gr = box(pick(P.band, 'xs-ribbon'));
    assert.deepEqual(gr, { l: 0, t: 106, w: Math.round(1478 * k), h: 7 }, 'on the date bar top edge, left of the gate number');
    assert.ok(g.t + g.h <= gr.t, 'the flakes stay above the ribbon');
    // baggage: right of the Baggage claim line (534), left of the clock glass
    // (982), above the welcome line (84)
    const f = box(pick(P.bags, 'xs-flakes'));
    assert.ok(f.l >= 534 * k + 24 - 1 && f.l + f.w <= 982 * k - 24 + 1 && f.t + f.h <= 84 - 24 + 1, JSON.stringify(f));
    assert.deepEqual(box(pick(P.bags, 'xs-ribbon')), { l: 0, t: 169, w: Math.round(1920 * k), h: 7 });
  }
});

test('the gate panel never covers a typed airline name beside the artwork', () => {
  // the name typed where a lettering did not load beside the emblem
  // (g8LogoFail in pair mode), the name after a oneworld ball and its
  // divider, and a name typed alone: the panel starts 24px past the name
  const cases = {
    'pair mode, the lettering did not load': { '.g8-r1-logoslot img': [[38, 25, 64, 64]], '.g8-r1-logoslot span.g8-r1-airline': [[118, 33, 352, 48]] },
    'oneworld, no lettering file': { '.g8-r1-logoslot img': [[38, 30, 58, 58]], '.g8-r1-logoslot span.g8-r1-airline': [[130, 33, 410, 48]] },
    'the name alone': { '.g8-r1-logoslot span.g8-r1-airline': [[38, 33, 380, 48]] }
  };
  for (const width of [1920, 1680]) {
    const k = width / 1920;
    for (const [name, sel] of Object.entries(cases)) {
      const P = page(width, sel);
      P.body.dataset.fidsHoliday = XS;
      P.run();
      const g = P.band.children.find((x) => x.className === 'xs-flakes');
      const words = sel['.g8-r1-logoslot span.g8-r1-airline'][0], end = (words[0] + words[2]) * k;
      assert.equal(g.style.display, '', name + ' at ' + width + ': the panel still fits');
      const b = box(g);
      assert.ok(b.l >= end + 24 - 1, name + ' at ' + width + ': ' + JSON.stringify(b) + ' starts past the name (' + end + ')');
      assert.ok(b.l + b.w <= 1025 * k - 24 + 1, name + ' at ' + width + ': and ends before the date');
    }
  }
  assert.match(fn('_fidsXmasLayers'), /_tgEdges\(band, '\.g8-r1-logoslot img, \.g8-r1-logoslot svg, \.g8-r1-logoslot canvas, \.g8-r1-logoslot span\.g8-r1-airline', hr, 'right'\)/);
});

test('a panel that does not fit is hidden, never squeezed in; a phone gets none', () => {
  const P = page(600);
  P.body.dataset.fidsHoliday = XS;
  P.run();
  for (const [h, c] of [[P.banner, 'xs-flakes-a'], [P.banner, 'xs-flakes-b'], [P.band, 'xs-flakes'], [P.bags, 'xs-flakes']]) {
    assert.equal(h.children.find((x) => x.className === c).style.display, 'none', c + ' on a 600px screen');
  }
  const panel = fn('_xsPanel');
  assert.match(panel, /var ok = isFinite\(w\) && isFinite\(h\) && w >= minW && h >= 36 \* k;/);
  assert.match(panel, /el\.style\.display = ok \? '' : 'none';/);
});

test('the board decides the look again by itself, every minute, not only at load', () => {
  const keeper = fn('_bannerSeasonKeeper');
  assert.match(keeper, /hol = _fidsHolidayFor\(ap, new Date\(\)\) \|\| '';/);
  assert.match(keeper, /hol !== \(document\.body\.dataset\.fidsHoliday \|\| ''\)\) _applyBannerStyle\(L\.iata, L\.screen\);/);
  const reg = /_ocEvery\(_bannerSeasonKeeper, (\d+)\)/.exec(CORE);
  assert.ok(reg && +reg[1] <= 60000);
  // run it: the look ends at midnight on 30 December, the banner is applied again
  const calls = [];
  const run = (hol, now) => new Function('document', 'localStorage', '_bannerStyleFor', '_fidsHolidayFor', '_applyBannerStyle', '_bannerStyleLast',
    keeper + '_bannerSeasonKeeper();')({ body: { dataset: { fidsHoliday: hol } } }, { getItem: () => '' },
    () => ({ style: 'silk', acadian: false }), () => now, (a, s) => calls.push([a, s]), { iata: 'YQM', screen: 'bids', style: 'silk', acadian: false });
  run(XS, XS);
  assert.equal(calls.length, 0, 'nothing changed, nothing applied');
  run(XS, '');
  assert.deepEqual(calls, [['YQM', 'bids']], 'the snow ends: applied again');
  run(undefined, XS);
  assert.equal(calls.length, 2, 'the snow starts: applied again');
});

test('Thanksgiving keeps its own layers, made for thanksgiving-ca only', () => {
  const tg = fn('_fidsHolidayLayers');
  assert.match(tg, /var on = document\.body\.dataset\.fidsHoliday === 'thanksgiving-ca';/);
  assert.doesNotMatch(tg, /xs-|christmas/);
  const xs = fn('_fidsXmasLayers');
  assert.match(xs, /var on = document\.body\.dataset\.fidsHoliday === 'christmas-snow';/);
  assert.doesNotMatch(xs, /'tg-/);
  assert.doesNotMatch(CORE.slice(CORE.indexOf('var _XMAS_LAYERS = ['), CORE.indexOf('];', CORE.indexOf('var _XMAS_LAYERS = ['))), /tg-/);
});

// ── the art: the licensed snowflakes, recoloured ──────────────────────────
const ART = path.join(ROOT, 'fids-current/holidays/christmas');
const FILES = ['snowflakes-blue.webp', 'snowflakes-ice.webp'];

test('the snowflakes are the licensed file, small WebP pictures, with their note', () => {
  assert.deepEqual(fs.readdirSync(ART).sort(), FILES, 'only the files in use ship');
  for (const f of FILES) {
    const b = fs.readFileSync(path.join(ART, f));
    assert.ok(b.length < 160000, f + ' stays small (' + b.length + ' bytes)');
    assert.equal(b.toString('latin1', 0, 4), 'RIFF', f + ' is a WebP file');
    assert.equal(b.toString('latin1', 8, 12), 'WEBP', f + ' is a WebP file');
    // a WebP with transparency is the extended form (VP8X) with its alpha flag set
    assert.equal(b.toString('latin1', 12, 16), 'VP8X', f + ' is the extended WebP form');
    assert.ok(b[20] & 0x10, f + ' carries transparency');
    const w = 1 + b.readUIntLE(24, 3), h = 1 + b.readUIntLE(27, 3);
    assert.equal(w, 1280, f + ' is 1280 wide');
    assert.ok(h > 250 && h < 420, f + ' keeps the flakes band proportions (' + h + ' high)');
  }
  const doc = read('docs/licenses/holiday-snowflakes.md');
  assert.match(doc, /Vecteezy item 51570906/);
  assert.match(doc, /Vecteezy Pro licence/);
  for (const f of FILES) assert.ok(doc.includes('`' + f + '`'), f + ' is named in the note');
});
