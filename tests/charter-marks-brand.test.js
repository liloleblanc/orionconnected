'use strict';

// ══════════════════════════════════════════════════════════════════════════
// THE CHARTER AND REGIONAL AIRLINES THAT SHOWED NOTHING OF THEIR OWN
//
// Eastern Air Express, GlobalX and World Atlantic on the Miami boards, and
// Contour, Advanced Air, Rise Air and Sky under its Peru code elsewhere, drew a
// lettered square, most of them in the blue of no airline, where every other
// airline had its mark and its colours. Each now
// draws the mark its own site serves, as served, and wears the colours of that
// site. docs/assets/airline-mark-sources.md names the file and the page of
// each; this test holds the files and the table rows to that record.
//
// THE RULES HELD HERE
//   · a mark is the airline's own file: a tile is its paths on a ground the
//     same site paints behind them, each fill written on its own shape, no
//     style block, no text, no image, no script, no outside reference;
//   · a coloured emblem is never inked white, and no white box, disc or pill
//     is put behind lettering (none of these marks is lettering);
//   · a mark that fills its orb has no disc or ring round it;
//   · a disc is never the colour of the card behind it;
//   · every surface: the row and the belt (the tile table, or the emblem
//     table for the two airlines whose site serves a bitmap only), the gate
//     orb, the phone app, the colour row, the Welcome card;
//   · white words on the accent read at 4.5 to 1, with no airline excused;
//   · a picture that fills its orb is never set on a panel one of its bands
//     is lost in, on its own gate or on the gate of an airline it flies for,
//     and is left off a card of that colour. (The gates left as drawn keep
//     their panel under every operator, window._gateColumnKept: Delta,
//     American, Porter, Air Canada and the others. There the picture fills
//     its orb, and its navy band may be near the colour of the panel);
//   · Sky prints its whole name under both its codes, whatever short name the
//     airport sends;
//   · an airline whose file could not be recovered has no mark and no row:
//     nothing is drawn in its place.
// ══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const zlib = require('node:zlib');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..');
const FC = path.join(ROOT, 'fids-current');
const JS = path.join(FC, 'js');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const CORE = read('fids-current/js/fids-core.js');
const SHARED = read('fids-current/js/shared-names.js');
const COLORS = read('fids-current/data/airline-colors.js');
const APP = read('fids-current/app.html');
const DOC = read('docs/assets/airline-mark-sources.md');
const MARKS = require(path.join(ROOT, 'scripts/orbs/marks-shown.js'));
const { O, W } = MARKS.build(CORE, FC);
const AB = new Function('window', COLORS + '\nreturn window.AIRLINE_BRAND_COLORS;')({});
const plain = (o) => JSON.parse(JSON.stringify(o));

// ── the whole board script in a page of its own (as tests/airline-names-every-row.test.js) ──
function board() {
  const nothing = (name) => new Proxy(function () {}, {
    get(t, k) {
      if (k === Symbol.toPrimitive) return () => '';
      if (k === Symbol.iterator) return function* () {};
      if (k === 'then') return undefined;
      if (k === 'length') return 0;
      if (k === 'toString' || k === 'valueOf') return () => '';
      return nothing(name + '.' + String(k));
    },
    set() { return true; }, apply() { return nothing(name + '()'); }, construct() { return nothing('new ' + name); }, has() { return true; }
  });
  const store = {};
  const ls = { getItem: (k) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; }, key: () => null, length: 0, clear() {} };
  const ctx = {
    console: { log() {}, warn() {}, error() {}, info() {}, debug() {} }, localStorage: ls, sessionStorage: ls, document: nothing('document'),
    navigator: { userAgent: 'node', language: 'en' }, fetch: () => new Promise(() => {}), performance: { now: () => Date.now() },
    location: { search: '?ap=MIA', hostname: 'localhost', href: 'http://localhost/fids.html?ap=MIA', pathname: '/fids.html', origin: 'http://localhost' },
    setTimeout: () => 0, setInterval: () => 0, clearTimeout() {}, clearInterval() {}, requestAnimationFrame: () => 0, cancelAnimationFrame() {},
    URL, URLSearchParams, Intl, CustomEvent: function () {}, Event: function () {}, Image: function () { return nothing('img'); },
    MutationObserver: function () { return { observe() {}, disconnect() {} }; }, ResizeObserver: function () { return { observe() {}, disconnect() {} }; },
    IntersectionObserver: function () { return { observe() {}, disconnect() {} }; }, matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }),
    getComputedStyle: () => nothing('style'), addEventListener() {}, removeEventListener() {}, dispatchEvent() {},
    atob: (s) => Buffer.from(s, 'base64').toString('binary'), btoa: (s) => Buffer.from(s, 'binary').toString('base64')
  };
  ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const f of ['host-airport.js', 'board-strings.js', 'feed-router.js', 'fids-core.js', 'airport-coords.js']) vm.runInContext(fs.readFileSync(path.join(JS, f), 'utf8'), ctx, { filename: f });
  vm.runInContext(COLORS, ctx, { filename: 'airline-colors.js' });
  vm.runInContext('var __the = function (n) { return eval(n); };', ctx);
  return ctx;
}
const B = board();
const the = (n) => B.__the(n);

// ── the phone app: its own functions, cut from the page, over the tables it loads ──
const PHONE = (() => {
  const from = APP.indexOf('function esc(s){'), to = APP.indexOf('// ── THE AIRCRAFT, AS THE BOARDS NAME AND DRAW IT');
  assert.ok(from > 0 && to > from, 'app.html: the functions of the lists and of the header');
  const ctx = {}; ctx.window = ctx; ctx.globalThis = ctx; vm.createContext(ctx);
  vm.runInContext(SHARED, ctx); vm.runInContext(COLORS, ctx);
  // the names of the app: its own few, then the shared table of the boards
  const nameFrom = APP.indexOf('const AIRLINE={'), nameTo = APP.indexOf('let CURAP=', nameFrom);
  assert.ok(nameFrom > 0 && nameTo > nameFrom, 'app.html: the table of names');
  vm.runInContext(APP.slice(nameFrom, nameTo) + '\n' + APP.slice(from, to) + '\n;globalThis.__app = { heroBrand: heroBrand, heroColors: heroColors, tileOf: tileOf, tileHtml: tileHtml, airlineName: airlineName, TILE: window.FIDS_SHARED_TILE, WORDMARK: window.FIDS_SHARED_WORDMARK, EMBLEM: window.FIDS_SHARED_EMBLEM };', ctx);
  return ctx.__app;
})();

const lum = (h) => {
  const l = [1, 3, 5].map((i) => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
  return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2];
};
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const luma = (h) => 0.299 * parseInt(h.slice(1, 3), 16) + 0.587 * parseInt(h.slice(3, 5), 16) + 0.114 * parseInt(h.slice(5, 7), 16);
const up = (h) => String(h || '').toUpperCase();
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(path.join(FC, f))).digest('hex');

// A PNG, decoded with what node ships: 8 bits a channel, RGBA, not interlaced (the three files here).
function png(file) {
  const b = fs.readFileSync(path.join(FC, file));
  assert.equal(b.slice(0, 8).toString('latin1'), '\x89PNG\r\n\x1a\n', file + ' is a PNG');
  let i = 8, w = 0, h = 0;
  const idat = [], chunks = [];
  while (i < b.length) {
    const n = b.readUInt32BE(i), type = b.slice(i + 4, i + 8).toString('latin1'), data = b.slice(i + 8, i + 8 + n);
    chunks.push(type);
    if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); assert.deepEqual([data[8], data[9], data[12]], [8, 6, 0], file + ': 8 bit RGBA, not interlaced'); }
    if (type === 'IDAT') idat.push(data);
    i += 12 + n;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat)), bpp = 4, stride = w * bpp, px = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], line = raw.slice(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? px[y * stride + x - bpp] : 0, up2 = y ? px[(y - 1) * stride + x] : 0, c = (x >= bpp && y) ? px[(y - 1) * stride + x - bpp] : 0;
      let v = line[x];
      if (f === 1) v += a; else if (f === 2) v += up2; else if (f === 3) v += (a + up2) >> 1;
      else if (f === 4) { const p = a + up2 - c, pa = Math.abs(p - a), pb = Math.abs(p - up2), pc = Math.abs(p - c); v += (pa <= pb && pa <= pc) ? a : (pb <= pc ? up2 : c); }
      px[y * stride + x] = v & 255;
    }
  }
  const at = (x, y) => [px[(y * w + x) * 4], px[(y * w + x) * 4 + 1], px[(y * w + x) * 4 + 2], px[(y * w + x) * 4 + 3]];
  return { w, h, at, chunks, px };
}
const hex = (p) => '#' + p.slice(0, 3).map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();

// ── the tiles ──────────────────────────────────────────────────────────────
// name: the ground it paints first, the fills of the mark (the colours of the airline own file), the
// number of paths of that file, and the checksum of the tile as it was built from it
const TILES = {
  'VTE': { ground: '#003082', rect: /<rect fill="#003082" width="400" height="400"\/>/, fills: ['#005EB8', '#0067C7', '#0077C8', '#00A3E0', '#014FB7', '#0195DF', '#082C88', '#71C5E8', '#FFFFFF'], paths: 9, sum: '5571af2fd51c6ac05bdffde0b5436c7752d0596d270b4fd3d15bbef6464aed7b' },
  // GlobalX: its brush X, one path, blue on white, as the icon of its investor site shows it alone
  'GXA': { ground: '#FFFFFF', rect: /<rect fill="#FFFFFF" width="400" height="400"\/>/, fills: ['#0096DB'], paths: 1, sum: 'd495f465b258ff2e48d3b12d920026b44cbf18389f2fc710cf9e4cb278d8454d' },
  // World Atlantic: its emblem in its own four colours, on the navy of the footer of its site
  'WAL': { ground: '#0A2D79', rect: /<rect fill="#0A2D79" width="400" height="400"\/>/, fills: ['#124E65', '#23B0E6', '#94C11F', '#9DC633'], paths: 5, sum: '4be88b253112136b16aed91ede337951924ec6e9c22b7dfa7f54e61f9628589f' },
  // Rise Air: its goose in its two colours on white, as the round icon of its own site shows it alone
  'RiseAir-Emblem': { ground: '#FFFFFF', rect: /<rect fill="#FFFFFF" width="400" height="400"\/>/, fills: ['#5BB8E7', '#66686D'], paths: 2, sum: '0cfb9f544500985969aff431985c923abc432f1e458787c024c7d8f96e6ef97c' },
  // Sky, both its codes: the chevron of the logo its site draws on its violet header, its one path as
  // served, on that violet. (It was a tile of unrecorded origin: another purple, another green, a
  // chevron of other proportions, its fill written in a style attribute.)
  'SKU': { ground: '#50015C', rect: /<rect [^>]*fill="#50015C"[^>]*\/>/, fills: ['#46DC28'], paths: 1, sum: '709e22e2ce5048343a5d28b1ee22451fd8183cac507be9a4279fe6f41bda4faf' }
};

test('each tile: a square, its ground painted first, the paths of the airline file in their own colours, nothing else inside', () => {
  for (const [name, T] of Object.entries(TILES)) {
    const f = 'logos/airline-tiles/' + name + '.svg', svg = fs.readFileSync(path.join(FC, f), 'utf8');
    const box = /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="([^"]+)">/.exec(svg);
    assert.ok(box, name + ': a frame and nothing else on the root');
    const [, , w, h] = box[1].split(' ').map(Number);
    assert.equal(w, h, name + ': a square frame');
    // the ground is the first paint, and it fills the frame
    assert.ok(svg.slice(svg.indexOf('>') + 1).trimStart().startsWith('<rect') && T.rect.test(svg), name + ': its ground first');
    // paths only after it: no style block, no text, no bitmap, no script, no class, no outside reference
    assert.doesNotMatch(svg, /<text|<style|<image|<script|class=|href|url\(|<use|<foreignObject|\son[a-z]+=/i, name);
    assert.deepEqual([...new Set((svg.match(/<([a-zA-Z]+)/g) || []).map((s) => s.slice(1)))].sort(), ['g', 'path', 'rect', 'svg'], name);
    const tags = svg.match(/<path\b[^>]*>/g) || [];
    assert.equal(tags.length, T.paths, name + ': the paths of the file it was built from');
    for (const tag of tags) assert.match(tag, /^<path fill="#[0-9A-F]{6}"/, name + ': a fill written on every shape');
    // the mark keeps the colours of the airline file: never inked white, never recoloured
    assert.deepEqual([...new Set(tags.map((t) => /fill="([^"]+)"/.exec(t)[1]))].sort(), T.fills, name);
    assert.equal(sha(f), T.sum, name + ': the tile as built from the airline file (rebuild it from that file, never by hand)');
    // the script that reads tiles finds a rim of one colour: the orb crops it to a clean disc
    assert.equal(W._ORB_TILE_GROUNDS[name], T.ground, name + ': its rim, as scripts/orbs/tile-grounds.js reads it');
  }
});

test('the two bitmaps: the whole square the site serves, and the navy cut of the winged A on a clear ground', () => {
  // Eastern Air Express: the site icon, an opaque square of its bands from edge to edge
  const e = png('logos/airlines/us-regional/eastern-air-express-emblem.png');
  assert.deepEqual([e.w, e.h], [512, 512]);
  let clear = 0;
  for (let k = 3; k < e.px.length; k += 4) if (e.px[k] !== 255) clear++;
  assert.equal(clear, 0, 'no clear pixel: the emblem fills its orb with no disc behind it');
  // its bands, where the picture shows them: the sky blue that holds most of it, the navy, the gold
  // (the picture is a soft crop the site made of its own artwork, so each band is within a few steps
  // of the colour its stylesheet states, not on it: the stylesheet is what the tables take)
  const near = (p, want) => Math.max(...[0, 1, 2].map((k) => Math.abs(p[k] - parseInt(want.slice(1 + 2 * k, 3 + 2 * k), 16)))) <= 30;
  assert.ok(near(e.at(20, 256), '#68B1CD'), 'sky blue at the left: ' + hex(e.at(20, 256)));
  assert.ok(near(e.at(440, 60), '#010F3C'), 'navy at the upper right: ' + hex(e.at(440, 60)));
  assert.ok(near(e.at(120, 370), '#FFB340'), 'gold at the lower left: ' + hex(e.at(120, 370)));
  // Advanced Air: its site icon, an opaque slate blue square with the white winged A
  const a = png('logos/airlines/us-regional/advanced-air-emblem.png');
  assert.deepEqual([a.w, a.h], [500, 500]);
  for (const [x, y] of [[0, 0], [499, 0], [0, 499], [499, 499], [250, 40], [250, 460]]) assert.deepEqual([hex(a.at(x, y)), a.at(x, y)[3]], ['#313E64', 255], x + ',' + y);
  // and the navy cut for a white disc: one colour, clear corners, reading on white
  const s = png('logos/airlines/us-regional/advanced-air-symbol-blue.png');
  for (const [x, y] of [[0, 0], [s.w - 1, 0], [0, s.h - 1], [s.w - 1, s.h - 1]]) assert.equal(s.at(x, y)[3], 0, 'a clear corner');
  const inks = new Set();
  for (let k = 0; k < s.px.length; k += 4) if (s.px[k + 3] === 255) inks.add(hex([s.px[k], s.px[k + 1], s.px[k + 2]]));
  assert.deepEqual([...inks], ['#0D1F3C'], 'one navy');
  assert.ok(contrast('#0D1F3C', '#FFFFFF') >= 7);
  // no file carries text or metadata chunks: the picture and nothing else
  for (const p of [e, a, s]) assert.deepEqual([...new Set(p.chunks)].sort(), ['IDAT', 'IEND', 'IHDR']);
  assert.deepEqual(['eastern-air-express-emblem', 'advanced-air-emblem', 'advanced-air-symbol-blue'].map((n) => sha('logos/airlines/us-regional/' + n + '.png')), [
    'caadd070f7563a09fac7641fed587340bb896615333fadbc1afef5448d81e4af',
    '6368d1050d57a88ac57faaf1ce1521d02f3e60545bb2437326291f8ee9d71d04',
    'e5a7401b93583f9c28e78dcb38ea728b524d8addf89777cee0256bcb1e442348']);
});

test('the Sky tile is the chevron of the site: its path, its green, its violet', () => {
  const svg = fs.readFileSync(path.join(FC, 'logos/airline-tiles/SKU.svg'), 'utf8');
  // the path of sky-logo-white.svg as the site serves it, digit for digit (arm over height 0.3037)
  assert.ok(svg.includes('<path fill="#46DC28" d="M25.9658 0.378906H18.9062L27.4527 12L18.9062 23.6212H25.9658L34.5123 12L25.9658 0.378906Z"/>'));
  assert.doesNotMatch(svg, /59237F|5DBC5E|style=/i, 'nothing of the tile it replaces');
  // green on the violet reads as a mark (8 to 1), and the gate of both codes takes that violet
  assert.ok(contrast('#46DC28', '#50015C') >= 4.5);
  for (const code of ['H2', 'H8']) assert.equal(up(O.accent(code)), '#50015C', code);
});

// ── the lettering of World Atlantic ────────────────────────────────────────
const WA_COLOR = '/logos/airlines/us-regional/world-atlantic-wordmark-color.svg';
const WA_LIGHT = '/logos/airlines/us-regional/world-atlantic-wordmark-light.svg';

test('the lettering of World Atlantic is the lettering of its own logo files: outlines only, navy and lime for light grounds, white and lime for dark', () => {
  const color = fs.readFileSync(path.join(FC, WA_COLOR), 'utf8'), light = fs.readFileSync(path.join(FC, WA_LIGHT), 'utf8');
  for (const [name, svg, fills] of [['colour', color, ['#0A2D79', '#94C11F']], ['light', light, ['#94C11F', '#FFFFFF']]]) {
    // a frame cut to the letters (wider than 4 to 1: one slot on the belt, as a line of lettering), paths only
    assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="166 8\.8 459\.74 112\.4">/, name);
    assert.doesNotMatch(svg, /<text|<style|<image|<script|class=|href|url\(|<use|<foreignObject|\son[a-z]+=|<rect/i, name);
    assert.deepEqual([...new Set((svg.match(/<([a-zA-Z]+)/g) || []).map((t) => t.slice(1)))].sort(), ['path', 'svg'], name);
    const tags = svg.match(/<path\b[^>]*>/g) || [];
    assert.equal(tags.length, 21, name + ': the 13 shapes of World Atlantic and the 8 of Airlines, no emblem (the tile beside it is the emblem)');
    for (const tag of tags) assert.match(tag, /^<path fill="#[0-9A-F]{6}" d="[MmLlHhVvCcSsQqTtAaZz0-9eE.,\s+-]+"\/>$/, name);
    assert.deepEqual([...new Set(tags.map((t) => /fill="([^"]+)"/.exec(t)[1]))].sort(), fills, name);
  }
  // one drawing: the cut for dark grounds is the cut for light ones with its navy letters white, as the
  // footer logo of the site is its header logo with that one fill changed. Airlines keeps its lime.
  assert.equal(color.split('#0A2D79').join('#FFFFFF'), light);
  assert.equal((color.match(/fill="#0A2D79"/g) || []).length, 13);
  assert.deepEqual([sha(WA_COLOR.slice(1)), sha(WA_LIGHT.slice(1))], [
    '5e395d1b3b5e68d614e1ac28b6f76a801245f3a774b0049e69a286358ac4a8b4',
    '82f1c4252b07fc0871c3020ffc25827f2fd17e5966c805187a2061d968592ff3']);
  // every surface names these two files, under both codes; the bitmaps of the earlier lettering are gone
  assert.deepEqual([the('wordmarkSrc')('world-atlantic', 'light').split('?')[0], the('wordmarkSrc')('world-atlantic', 'dark').split('?')[0]], [WA_LIGHT, WA_COLOR]);
  for (const code of ['WL', 'WAL']) {
    assert.equal(the('IATA_TO_WORDMARK')[code], 'world-atlantic', code);
    assert.deepEqual(plain(PHONE.WORDMARK[code]), [WA_COLOR, WA_LIGHT], code + ': the phone app');
    assert.equal(the('_welcomeCardData')(code).wordmark.split('?')[0], WA_LIGHT, code + ': the Welcome card');
  }
  for (const cut of ['color', 'dark', 'light']) assert.ok(!fs.existsSync(path.join(FC, 'logos/airlines/us-regional/world-atlantic-wordmark-' + cut + '.png')), cut);
  for (const src of [CORE, SHARED, APP]) assert.doesNotMatch(src, /world-atlantic-wordmark-[a-z]+\.png|#004280/i);
  // white letters on its navy card, and its lime beside them, read
  assert.ok(contrast('#94C11F', '#0A2D79') >= 4.5 && contrast('#0A2D79', '#FFFFFF') >= 7);
  // the share of the height of the picture its main line fills, as the Welcome card is told (ascenders to baseline)
  assert.equal(the('WELCOME_CARD_LETTER_HEIGHT').WL, 0.5);
});

// ── every surface ──────────────────────────────────────────────────────────
const EAE = '/logos/airlines/us-regional/eastern-air-express-emblem.png';
const ADV = '/logos/airlines/us-regional/advanced-air-emblem.png';

test('every surface reads the mark: the row and belt tables, the orb table and the phone app', () => {
  // rows, belt, strip, countdown: the tile table, keyed as the rows carry the code
  assert.deepEqual([O.TILE.LF, O.TILE.H8, O.TILE.H2], ['VTE', 'SKU', 'SKU']);
  assert.deepEqual([O.TILE.G6, O.TILE.WL, O.TILE.WAL, O.TILE['4T']], ['GXA', 'WAL', 'WAL', 'RiseAir-Emblem']);
  // the two bitmaps: the emblem table of the rows and the emblem table of the orb name the same file
  assert.deepEqual([the('IATA_TO_EMBLEM').BBQ, the('IATA_TO_EMBLEM').AN], [EAE, ADV]);
  assert.deepEqual([O.FILES.BBQ, O.FILES.AN], [EAE, ADV]);
  // the row draws the mark itself, whole and in its own colours: never the lettered square, never inked white
  const mk = the('mkLogo');
  for (const [code, src, set] of [['BBQ', EAE, 'emblem'], ['AN', ADV, 'emblem'], ['LF', '/logos/airline-tiles/VTE.svg', 'tile'], ['H8', '/logos/airline-tiles/SKU.svg', 'tile'], ['H2', '/logos/airline-tiles/SKU.svg', 'tile'],
    ['G6', '/logos/airline-tiles/GXA.svg', 'tile'], ['WL', '/logos/airline-tiles/WAL.svg', 'tile'], ['WAL', '/logos/airline-tiles/WAL.svg', 'tile'], ['4T', '/logos/airline-tiles/RiseAir-Emblem.svg', 'tile']]) {
    const html = mk(code, '');
    assert.ok(html.startsWith('<img class="full-logo') && html.includes('src="' + src + '"') && html.includes('data-logo-set="' + set + '"'), code + ': ' + html.slice(0, 200));
    assert.doesNotMatch(html, /data-needs-invert|logo-monogram/, code);
    // a file that fails to load falls to the lettered square, as a tile does, never to a blank
    assert.ok(html.includes('onerror="logoFallback(this)"'), code);
    // the belt sign: the same mark, and the name beside it
    const hall = the('_b5Airline')({ airline: code, _airlineName: the('AIRLINE_NAME')[code] });
    assert.ok(/^<span class="b5-emb"><img (?:style="[^"]*" )?class="full-logo/.test(hall) && hall.includes('src="' + src + '"'), code + ': the belt line: ' + hall.slice(0, 200));
  }
  // the branch that draws an emblem with no lettering serves these two and no other code of the tables
  const E = plain(the('IATA_TO_EMBLEM')), WM = the('IATA_TO_WORDMARK');
  const alone = Object.keys(E).filter((c) => /data-logo-set="emblem"/.test(mk(c, '')) && !WM[c]);
  assert.deepEqual(alone.sort(), ['AN', 'BBQ']);
  // the phone app: the same tiles and the same emblems
  assert.deepEqual([PHONE.TILE.LF, PHONE.TILE.H8, PHONE.TILE.H2], ['/logos/airline-tiles/VTE.svg', '/logos/airline-tiles/SKU.svg', '/logos/airline-tiles/SKU.svg']);
  assert.deepEqual([PHONE.TILE.G6, PHONE.TILE.WL, PHONE.TILE.WAL, PHONE.TILE['4T']], ['/logos/airline-tiles/GXA.svg', '/logos/airline-tiles/WAL.svg', '/logos/airline-tiles/WAL.svg', '/logos/airline-tiles/RiseAir-Emblem.svg']);
  assert.deepEqual([PHONE.EMBLEM.BBQ, PHONE.EMBLEM.AN], [EAE, ADV]);
  // Sky under its Peru code is named as Sky under its Chile code, on the boards and in the app
  for (const src of [CORE, SHARED]) assert.match(src, /'H2':'SKY AIRLINE', 'H8':'SKY AIRLINE',/);
  // every new file is in the generated manifest
  const manifest = read('fids-current/assets/asset-manifest.json');
  for (const f of ['eastern-air-express-emblem.png', 'advanced-air-emblem.png', 'advanced-air-symbol-blue.png', 'world-atlantic-wordmark-color.svg', 'world-atlantic-wordmark-light.svg']) assert.ok(manifest.includes('logos/airlines/us-regional/' + f), f + ': run npm run assets:build');
  for (const f of ['GXA', 'WAL', 'RiseAir-Emblem']) assert.ok(manifest.includes('/logos/airline-tiles/' + f + '.svg'), f + ': run npm run assets:build');
  // the lists of the tile folder name Contour for the tile that is its emblem, and Vietravel for none
  const LIST = read('fids-current/logos/airline-tiles/MANIFEST.csv'), JLIST = read('fids-current/logos/airline-tiles/MANIFEST.json');
  assert.match(LIST, /^VTE,LF,Contour Airlines,United States,VTE\.svg$/m);
  assert.match(LIST, /^SKU,H2,Sky Airline,Chile,SKU\.svg$/m);
  for (const l of [LIST, JLIST, manifest]) assert.ok(l.includes('Contour Airlines') && !l.includes('Vietravel'));
  // and a row for each tile of GlobalX, World Atlantic and Rise Air, the same in the two lists
  const J = JSON.parse(JLIST).commercial;
  for (const [file, iata, name, country] of [['GXA', 'G6', 'GlobalX Airlines', 'United States'], ['WAL', 'WL', 'World Atlantic Airlines', 'United States'], ['RiseAir-Emblem', '4T', 'Rise Air', 'Canada']]) {
    assert.ok(LIST.split('\n').includes([file, iata, name, country, file + '.svg'].join(',')), file + ': MANIFEST.csv');
    assert.deepEqual(J[file], { iata, name, country, file: file + '.svg' }, file + ': MANIFEST.json');
  }
});

test('the designator Miami files wears every colour of its carrier: the Welcome card, the lower right pair, the phone header', () => {
  const card = (c) => the('_welcomeCardData')(c);
  assert.deepEqual(AB.WAL, AB.WL, 'data/airline-colors.js: one row, under both codes');
  assert.deepEqual(O.BRAND.WAL, O.BRAND.WL, 'AIRLINE_BRAND: one row, under both codes');
  assert.deepEqual([O.ACCENT.WL, O.ACCENT.WAL, up(O.accent('WAL'))], ['#0A2D79', undefined, '#0A2D79'], 'the accent folds to WL');
  assert.equal(card('WAL').bg, 'linear-gradient(135deg,#0A2D79 0%,#124E65 100%)');
  assert.equal(card('WAL').bg, card('WL').bg);
  assert.deepEqual(plain(the('_rc2Pair')('WAL')), plain(the('_rc2Pair')('WL')));
  assert.deepEqual(plain(B._gateLowerPair('WAL')), plain(B._gateLowerPair('WL')));
  assert.deepEqual(plain(B._gateCardPaint('WAL')), plain(B._gateCardPaint('WL')));
  assert.deepEqual(plain(PHONE.heroColors('WAL')), plain(PHONE.heroColors('WL')));
  assert.equal(up(PHONE.heroColors('WAL').bg), '#0A2D79');
  // and none of the three falls to a house default on these surfaces
  for (const code of ['G6', 'WL', 'WAL', '4T']) {
    assert.doesNotMatch(card(code).bg, /#14213d|#0b1020/i, code + ': the Welcome card');
    assert.notEqual(String(PHONE.heroColors(code).bg).toLowerCase(), '#0b1f3a', code + ': the phone header');
  }
});

test('the name of each is the name in the casing of the airline, on the boards and on the phone', () => {
  for (const [code, name] of [['G6', 'GlobalX Airlines'], ['WL', 'World Atlantic'], ['WAL', 'World Atlantic'], ['4T', 'Rise Air']]) {
    assert.equal(the('tcAirline')(the('AIRLINE_NAME')[code], code), name, code + ' on the boards');
    assert.equal(O.BRAND[code].name, name, code + ' on the Welcome card');
    assert.equal(PHONE.airlineName({ airline: code, alName: name }), name, code + ' on the phone');
  }
});

// ── the gate: the orb, its five badges, and the card behind them ───────────
const orbOf = (code) => ({ L: W._gateColumnLook(code), P: W._gateOrbParts(code), K: W._gateCardPaint(code) });
const standsClear = (code) => { const { L, K } = orbOf(code); return K.at.every((p) => !W._gateDiscSinks(L.ground, p)); };

test('the gate orb of each: the mark in its own colours, no white filter, no disc round a mark that fills, no disc the colour of its card', () => {
  // a tile on the navy or the violet of the airline: it fills the orb, the five badges take its ground,
  // and the card behind them is the dark plate, which that ground stands clear of
  for (const [code, tile, ground] of [['LF', 'VTE', '#003082'], ['H8', 'SKU', '#50015C'], ['H2', 'SKU', '#50015C'], ['WL', 'WAL', '#0A2D79'], ['WAL', 'WAL', '#0A2D79']]) {
    const { L, P, K } = orbOf(code);
    assert.deepEqual([L.art, up(L.ground), L.white, L.whitened, K.kind], ['/logos/airline-tiles/' + tile + '.svg', ground, false, false, 'dark'], code);
    assert.match(P.badge, /background:transparent;padding:0;/, code + ': nothing drawn behind a mark that fills its orb');
    assert.match(P.imgStyle, /object-fit:cover;border-radius:50%;/, code);
    assert.doesNotMatch(P.imgStyle, /invert|brightness/, code);
    assert.ok(contrast('#FFFFFF', ground) >= 3 && /^#f{3,6}$/i.test(L.ink), code + ': white glyphs on its discs');
    assert.ok(standsClear(code), code + ': ' + ground + ' on ' + K.at.join(' '));
  }
  // a tile on white, as each airline shows its emblem alone: the tile fills the orb, the five badges are
  // that white, the glyphs take the colour of the brand, and the card is a shade of that colour
  for (const [code, tile, ink] of [['G6', 'GXA', '#0096DB'], ['4T', 'RiseAir-Emblem', '#222832']]) {
    const { L, P, K } = orbOf(code);
    assert.deepEqual([L.art, up(L.ground), up(L.ink), L.whitened, L.inset, K.kind], ['/logos/airline-tiles/' + tile + '.svg', '#FFFFFF', ink, false, false, 'shade'], code);
    assert.match(P.badge, /background:transparent;padding:0;/, code + ': the tile is the disc, no ring round it');
    assert.match(P.imgStyle, /object-fit:cover;border-radius:50%;/, code);
    assert.doesNotMatch(P.imgStyle, /invert|brightness/, code);
    assert.ok(contrast(ink, '#FFFFFF') >= 3, code + ': ' + ink + ' on white at ' + contrast(ink, '#FFFFFF').toFixed(2));
    assert.ok(standsClear(code), code + ': white on ' + K.at.join(' '));
  }
  // Eastern Air Express: its square of bands fills the orb (no disc behind it), the five badges take the
  // sky blue its stylesheet states (the band of the picture is 4 from it by CIEDE2000), the glyphs its
  // navy; the card is the dark plate
  const b = orbOf('BBQ');
  assert.deepEqual([b.L.art, up(b.L.ground), up(b.L.ink), b.L.white, b.L.whitened, b.K.kind], [EAE, '#68B1CD', '#010F3C', false, false, 'dark']);
  assert.match(b.P.badge, /background:#68B1CD;padding:0;/);
  assert.match(b.P.imgStyle, /object-fit:cover;border-radius:50%;/);
  assert.doesNotMatch(b.P.imgStyle, /invert|brightness/);
  assert.ok(contrast('#010F3C', '#68B1CD') >= 4.5 && standsClear('BBQ'));
  assert.ok(B._orbDeltaE('#68B1CD', '#7DB2C2') < 5, 'the stated sky blue beside the sky band of the picture');
  // Advanced Air: its slate blue sinks into every dark card, so the column is white, and the white disc
  // carries the navy cut of its winged A, set inside the disc (never the slate square in a circle)
  const a = orbOf('AN');
  assert.deepEqual([a.L.art, up(a.L.ground), up(a.L.ink), a.L.white, a.L.whitened], ['/logos/airlines/us-regional/advanced-air-symbol-blue.png', '#FFFFFF', '#313E64', true, false]);
  assert.match(a.P.imgStyle, /object-fit:contain;/);
  assert.doesNotMatch(a.P.imgStyle, /invert|brightness/);
  assert.ok(contrast('#313E64', '#FFFFFF') >= 4.5 && standsClear('AN'));
  // the surfaces beside the orb draw its site icon, which fills a round box as it is
  assert.deepEqual(plain(W._BADGE_TILE_BRANDS.AN), { bg: '#313E64', icon: ADV, fill: true });
  assert.deepEqual(plain(W._BADGE_TILE_BRANDS.BBQ), { bg: '#68B1CD', icon: EAE, fill: true });
});

// the bands of the Eastern picture, each as the stylesheet of the airline states it and as the picture
// paints it (the two navies are one to the eye, and a panel near black stood clear of one and not the other)
const BANDS = ['#010F3C', '#020C3C', '#68B1CD', '#7DB2C2', '#FFB340', '#F2B743', '#FFFFFF'];

test('the Eastern emblem is never set on its own navy: no emblem on its Welcome card or its phone header, and a panel its navy band stands clear of', () => {
  // the picture: a quarter of it is one navy, and that navy holds most of the edge that faces a name
  const e = png('logos/airlines/us-regional/eastern-air-express-emblem.png');
  let navy = 0, right = 0;
  for (let k = 0; k < e.px.length; k += 4) if (hex([e.px[k], e.px[k + 1], e.px[k + 2]]) === '#020C3C') navy++;
  for (let y = 0; y < e.h; y++) if (hex(e.at(e.w - 2, y)) === '#020C3C') right++;
  assert.ok(navy / (e.w * e.h) > 0.2 && right / e.h > 0.6, 'navy ' + (navy / (e.w * e.h)).toFixed(3) + ', of the right edge ' + (right / e.h).toFixed(3));
  // the bands that reach the edge of the round orb: white, navy, sky blue (the ground of its row) and gold
  const edge = {};
  for (let i = 0; i < 3600; i++) { const t = Math.PI * i / 1800, k = hex(e.at(Math.floor(256 + 253 * Math.cos(t)), Math.floor(256 + 253 * Math.sin(t)))); edge[k] = (edge[k] || 0) + 1; }
  assert.deepEqual(Object.keys(edge).filter((k) => edge[k] > 180).sort(), ['#020C3C', '#7DB2C2', '#F2B743', '#FFFFFF'], 'each over 5 per cent of it');
  // that navy is the navy of its card, its panel and its bar to the eye
  const NAVY = '#020C3C', OWN = '#010F3C';
  assert.ok(B._orbDeltaE(NAVY, OWN) < 2 && B._gateDiscSinks(NAVY, OWN));
  assert.deepEqual(plain(B._GATE_ORB_LOOKS.BBQ), { ink: '#010F3C', rim: [OWN, '#FFB340'] });
  // the Welcome card types the name alone, on its navy (as Advanced Air, whose square sinks likewise)
  const card = the('_welcomeCardData')('BBQ');
  assert.deepEqual([card.emblem, card.emblemKind, card.name, card.bg], ['', 'none', 'Eastern Air Express', 'linear-gradient(135deg,#010F3C 0%,#010F3C 100%)']);
  assert.ok(the('WELCOME_CARD_NO_EMBLEM').BBQ && the('WELCOME_CARD_NO_EMBLEM').AN);
  // the Your Aircraft panel: the pair of the airline keeps its navy, and the panel behind the orb takes
  // the first flat every band of the picture stands clear of, which every word of the panel reads on
  const pair = B._gateLowerPair('BBQ'), lower = B._gateCardPaint('BBQ').lower;
  assert.deepEqual([pair.own, pair.b, lower], [OWN, '#444645', '#444645']);
  for (const band of BANDS) assert.ok(!B._gateDiscSinks(band, lower), band + ' on ' + lower);
  for (const w of the('RC2_B_WORDS')) assert.ok(contrast(w, lower) >= 4.5, w + ' on ' + lower);
  // the orb of that panel is the emblem as it is, on no disc, with no filter
  const orb = B._gateCardOrb('BBQ', '');
  assert.deepEqual([orb.src, orb.white, orb.whitened, orb.panel], [EAE, false, false, '']);
  // the rail: the same picture on a card every band stands clear of too
  const K = B._gateCardPaint('BBQ');
  assert.equal(K.kind, 'dark');
  for (const p of K.at) assert.ok(!B._gateDiscSinks(NAVY, p), NAVY + ' on ' + p);
  // no other gate reads a rim: the rule of the panel is as it was for every other carrier
  assert.deepEqual(Object.keys(B._GATE_ORB_LOOKS).filter((k) => B._GATE_ORB_LOOKS[k].rim), ['BBQ']);
  // the phone: the header (its bar colour, that navy) types the name alone; the lists keep the emblem
  assert.equal(up(PHONE.heroColors('BBQ').bg), OWN);
  assert.equal(PHONE.heroBrand('BBQ', 'Eastern Air Express', false, [OWN]), '<div class="dt-brand"><div class="dt-name">Eastern Air Express</div></div>');
  assert.match(PHONE.tileHtml('BBQ'), /^<img class="tile emb sq" src="\/logos\/airlines\/us-regional\/eastern-air-express-emblem\.png"/);
});

test('Eastern flying for another airline: the picture fills the orb of that gate, never inside a white disc, on a panel every band stands clear of', () => {
  const gates = [...new Set([...Object.keys(O.TILE), ...Object.keys(O.FILES), ...Object.keys(B._GATE_ORB_LOOKS)])].filter((g) => g !== 'BBQ');
  let judged = 0, kept = 0;
  for (const g of gates) {
    const r = B._gateCardOrb(g, 'BBQ'), at = g + ' flown by Eastern: ';
    assert.deepEqual([r.src, r.white, r.whitened, r.inset, r.panelOpen], [EAE, false, false, false, false], at + 'its picture as it is');
    assert.match(r.html, /padding:0;/, at + 'no ring of padding round it');
    assert.doesNotMatch(r.html, /background:#FFFFFF|object-fit:contain|invert|brightness/i, at + 'no white disc, no filter');
    assert.match(r.html, /object-fit:cover;border-radius:50%;/, at + 'it fills the orb');
    // a gate left as drawn keeps its panel under every operator
    if (B._gateColumnKept(g)) { assert.equal(r.panel, '', at + 'the panel of a gate left as drawn'); kept++; continue; }
    const on = r.panel || B._gateCardPaint(g).lower;
    for (const band of BANDS) assert.ok(!B._gateDiscSinks(band, on), at + band + ' on ' + on);
    for (const w of the('RC2_B_WORDS')) assert.ok(contrast(w, on) >= 4.5, at + w + ' on ' + on);
    judged++;
  }
  assert.ok(judged > 100 && kept >= 6, judged + ' judged, ' + kept + ' left as drawn');
  // the panels that had it in a white ring: a deep blue its sky blue sinks into (Advanced Air, Frontier)
  for (const g of ['AN', 'F9']) assert.equal(B._gateCardOrb(g, 'BBQ').panel, '#444645', g);
});

test('Sky under its Peru code: Miami sends the short name, the board and the phone print the whole one', () => {
  const sent = JSON.parse(read('tests/fixtures/rows-off-board-2026-11-18.json'));
  const names = new Set();
  (function walk(v) { if (v && typeof v === 'object') { if (v.CXR === 'H8') names.add(v.airlineName); Object.values(v).forEach(walk); } })(sent);
  assert.deepEqual([...names], ['Sky'], 'the name the airport sends');
  // the table is read before the name of the feed (tests/rows-off-board.test.js runs whole rows)
  assert.equal(the('tcAirline')(the('AIRLINE_NAME').H8, 'H8'), 'Sky Airline');
  assert.equal(the('tcAirline')('SKY', 'H8'), 'Sky', 'what a row printed with no name on file');
  for (const code of ['H8', 'H2']) assert.equal(PHONE.airlineName({ airline: code, alName: 'Sky' }), 'Sky Airline', code + ' on the phone');
});

test('the phone app draws the two square emblems as it draws a tile: filled, with its corners', () => {
  for (const code of ['BBQ', 'AN']) assert.deepEqual({ ...PHONE.tileOf(code) }, { u: code === 'BBQ' ? EAE : ADV, k: 'emb sq' }, code);
  // every other emblem the lists draw is on a clear ground: it keeps its square box and its whole picture
  const others = Object.keys(PHONE.EMBLEM).filter((c) => !PHONE.TILE[c] && c !== 'BBQ' && c !== 'AN');
  assert.ok(others.length >= 3, others.join(' '));
  for (const code of others) assert.equal(PHONE.tileOf(code).k, 'emb', code);
  for (const code of ['LF', 'H8', 'H2', 'G6', 'WL', 'WAL', '4T']) assert.equal(PHONE.tileOf(code).k, 'tile', code);
  assert.match(APP, /\n  \.tile\.emb\{object-fit:contain;border-radius:0;\}\n[^\n]*\n  \.tile\.emb\.sq\{object-fit:cover;border-radius:6px;\}\n/);
  assert.match(APP, /\n  \.dt-brand \.tile\{width:34px;height:34px;border-radius:9px;\}\n  \.dt-brand \.tile\.emb\.sq\{border-radius:9px;\}\n/);
  // both files are opaque from corner to corner: nothing shows through a filled box
  for (const f of ['eastern-air-express-emblem', 'advanced-air-emblem']) {
    const p = png('logos/airlines/us-regional/' + f + '.png');
    for (const [x, y] of [[0, 0], [p.w - 1, 0], [0, p.h - 1], [p.w - 1, p.h - 1]]) assert.equal(p.at(x, y)[3], 255, f);
  }
});

// ── the colours ────────────────────────────────────────────────────────────
// code: its row in data/airline-colors.js, its row in AIRLINE_BRAND, the colour of its rail, and the site
const LOOK = {
  BBQ: { site: 'goeasternair.com', accent: '#010F3C', row: { r1: '#010F3C', r1Text: '#FFFFFF', r2: '#010F3C', r3: '#FFB340', body: '#E2E5ED', bodyText: '#010F3C' },
    brand: { bg1: '#010F3C', bg2: '#010F3C', bg3: '#68B1CD', accent: '#010F3C', name: 'Eastern Air Express' } },
  LF: { site: 'contourairlines.com', accent: '#003082', row: { r1: '#003082', r1Text: '#FFFFFF', r2: '#003082', r3: '#0097D9', body: '#F3F5F8', bodyText: '#003082' },
    brand: { bg1: '#003082', bg2: '#001871', bg3: '#005EB8', accent: '#003082', name: 'Contour Airlines' } },
  AN: { site: 'advancedairlines.com', accent: '#313E64', row: { r1: '#0C233F', r1Text: '#FFFFFF', r2: '#313E64', r3: '#97BEE5', body: '#EEF2F7', bodyText: '#0C233F' },
    brand: { bg1: '#0C233F', bg2: '#0A1423', bg3: '#313E64', accent: '#313E64', name: 'Advanced Air' } },
  G6: { site: 'globalxair.com', accent: '#001A2A', row: { r1: '#001A2A', r1Text: '#FFFFFF', r2: '#001A2A', r3: '#0096DB', body: '#D8E4EB', bodyText: '#001A2A' },
    brand: { bg1: '#001A2A', bg2: '#303E49', bg3: '#0096DB', accent: '#001A2A', name: 'GlobalX Airlines' } },
  WL: { site: 'flywaa.com', accent: '#0A2D79', row: { r1: '#0A2D79', r1Text: '#FFFFFF', r2: '#0A2D79', r3: '#65A050', body: '#F9FAFB', bodyText: '#0A2D79' },
    brand: { bg1: '#0A2D79', bg2: '#124E65', bg3: '#0097B2', accent: '#0A2D79', name: 'World Atlantic' } },
  '4T': { site: 'riseair.ca', accent: '#222832', row: { r1: '#1C2026', r1Text: '#FFFFFF', r2: '#222832', r3: '#3FB3E2', body: '#EEF0F3', bodyText: '#1C2026' },
    brand: { bg1: '#222832', bg2: '#1C2026', bg3: '#3FB3E2', accent: '#222832', name: 'Rise Air' } }
};

test('each airline wears the colours of its own site in the three colour tables, and the stand-in blue is gone from its gate', () => {
  for (const [code, c] of Object.entries(LOOK)) {
    assert.deepEqual(AB[code], c.row, code + ': data/airline-colors.js');
    assert.deepEqual(O.BRAND[code], c.brand, code + ': AIRLINE_BRAND');
    assert.equal(up(O.accent(code)), c.accent, code + ': the colour of its rail');
    assert.equal(O.ACCENT[code], c.accent, code + ': AIRLINE_ACCENT');
    // the site each value was read from is named beside its row, and in the record with every value
    assert.ok(COLORS.includes(c.site) && DOC.includes(c.site), code + ': ' + c.site);
    const line = DOC.split('## Colours')[1].split('\n').find((l) => l.startsWith('| ' + (code === 'WL' ? 'WL, WAL' : code) + ' |'));
    for (const v of [c.row.r1, c.row.r2, c.row.r3, c.row.body, c.brand.bg1, c.brand.bg2, c.brand.bg3]) assert.ok(line.includes(v), code + ': ' + v + ' is in the record');
    // one brand is one colour in the three tables, never two shades of one hue
    assert.deepEqual([c.brand.accent, c.row.r2], [c.accent, c.accent], code);
  }
  // Sky under its Peru code takes the ground of the tile it shares with its Chile code
  assert.equal(up(O.accent('H8')), up(O.accent('H2')));
  for (const code of [...Object.keys(LOOK), 'H8']) assert.notEqual(up(O.accent(code)), '#0033A1', code + ': the blue of no airline');
});

test('words read on every surface these colours paint', () => {
  for (const [code, c] of Object.entries(LOOK)) {
    const r = c.row, b = c.brand;
    // the date bar and the map ground are r1 under white words; the band is lettered in r1
    assert.ok(luma(r.r1) < 120 && contrast('#FFFFFF', r.r1) >= 4.5, code + ': the bar ' + r.r1);
    // the tabs under white words and the titles of the light cards are r2
    assert.ok(contrast(r.r2, '#FFFFFF') >= 4.5, code + ': the titles ' + r.r2);
    assert.ok(contrast(r.bodyText, r.body) >= 4.5, code + ': the body, ' + contrast(r.bodyText, r.body).toFixed(2));
    // the Welcome card: white words from one end of its gradient to the other
    assert.ok(contrast('#FFFFFF', b.bg1) >= 4.5 && contrast('#FFFFFF', b.bg2) >= 4.5, code + ': the Welcome card');
    // the gate tab, the label of the rail card and the title of the general boarding panel
    assert.ok(contrast('#FFFFFF', c.accent) >= 4.5, code + ': white on ' + c.accent + ' at ' + contrast('#FFFFFF', c.accent).toFixed(2));
  }
});

test('the record names every installed file with the site it came from and its checksum', () => {
  for (const [file, host] of [
    ['airlines/us-regional/eastern-air-express-emblem.png', 'goeasternair.com'],
    ['airline-tiles/VTE.svg', 'www.contourairlines.com'],
    ['airline-tiles/SKU.svg', 'www.skyairline.com'],
    ['airline-tiles/GXA.svg', 'globalxair.com/wp-content/uploads/2025/01/X-blue-2.svg'],
    ['airline-tiles/WAL.svg', 'www.flywaa.com/waa-isotype.svg'],
    ['airlines/us-regional/world-atlantic-wordmark-color.svg', 'www.flywaa.com/waa-imagotype.svg'],
    ['airlines/us-regional/world-atlantic-wordmark-light.svg', 'www.flywaa.com/waa-imagotype-white.svg'],
    ['airline-tiles/RiseAir-Emblem.svg', 'riseair.ca'],
    ['airlines/us-regional/advanced-air-emblem.png', 'flyadvancedair.com'],
    ['airlines/us-regional/advanced-air-symbol-blue.png', 'flyadvancedair.com']]) {
    const line = DOC.split('\n').find((l) => l.includes('`' + file + '`'));
    assert.ok(line && line.includes(host), file + ' is in docs/assets/airline-mark-sources.md with ' + host);
    assert.ok(DOC.includes('| `' + path.basename(file) + '` | `' + sha('logos/' + file) + '` |'), file + ': its checksum');
  }
  // and the checksum of each file as GlobalX, World Atlantic and Rise Air served it
  for (const served of ['a8dd678d8008f03c6e51e2cb39d89db0', '37b12597f0fc9750bb6d0435d535a75c', 'b609480cd59aceea3af1a7fc588fa326', '3450e47e59c5e40364e0786b2256d3c4', '52116916d0cff9546f178a8ac90f3ca0']) assert.ok(DOC.includes('`' + served + '`'), served);
  // an address is written as it answers: the Eastern file name holds a narrow no-break space, percent-encoded
  assert.ok(DOC.includes('cropped-Screenshot-2024-04-15-at-3.42.12%E2%80%AFPM.png') && !/3\.42\.12[ \u202f]PM/.test(DOC));
  // no mark from a collection of logos or an encyclopaedia is named as a source of this part (the second
  // part of the record is the art supplied for the boards, each original named by its own file name)
  const taken = DOC.split('## Installed')[1].split('## 2. Supplied for the boards');
  assert.equal(taken.length, 2, 'the record has its two parts');
  assert.doesNotMatch(taken[0], /wikipedia|wikimedia|seeklogo|brandsoftheworld|logos-world|1000logos|vectorlogo/i);
});
