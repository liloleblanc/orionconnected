'use strict';

// ═════════════════════════════════════════════════════════════════════════
// THE COLOURS CARD (settings page, Look) AND ITS RULES (v24280)
//
// How the rows get their colours is one question with five answers, and what
// is saved is one finished set (rowColours). Held here:
// - the rules (settings-site/public/colours.js): the same colours as the
//   approved ones (tests/fixtures/row-colours-approved.js) for a few hundred
//   logos, every word readable, no status colour on a row;
// - the part of them that is the boards' own code is that code, letter for
//   letter, so the sample and the boards paint one thing;
// - the card, in the stand-in browser of settings-page.test.js and against the
//   real server code: every way, back, the dots, what a save sends, the usual
//   colours, an airport on the older choice, a changed logo, no logo, a logo
//   that cannot be read, someone who may only look, the kept sets.
// What only a drawing shows is in tests/settings-colours-shown.test.js.
// ═════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const RULES = read('settings-site', 'public', 'colours.js');
const BOARDS = read('fids-current', 'js', 'airport-colours.js');
const FR = require('../settings-site/public/words-fr.js');
const C = require('../settings-site/public/colours.js');
const Approved = require('./fixtures/row-colours-approved.js');
const Painted = require('../fids-current/js/airport-colours.js');

// ═══ THE RULES ════════════════════════════════════════════════════════════

const LOGO = 'https://pictures.example/logo.svg';
const OWN = { odd: '#004880', even: '#8abcea', words: '#e1e1f9', head: '#28364d' };
const NAMED = {
  red: ['#c8102e'], orange: ['#f58220'], yellow: ['#ffd100', '#111111'], grey: ['#777777', '#222222'], black: ['#000000'], white: ['#ffffff'],
  'red and blue': ['#c8102e', '#003da5'], green: ['#00843d'], lime: ['#a4d65e'], pink: ['#ff6fae'], turquoise: ['#00b2a9'], wine: ['#6f263d'],
  Sydney: ['#0097d5', '#3f2a7d', '#23835a', '#cc2131', '#e2982f'], Moncton: ['#1b75bc', '#004473', '#1b9ad6', '#005580']
};
/** The named logos and `n` made up ones, the same at every run. */
function logos(n) {
  let seed = 7;
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const colour = () => '#' + [0, 0, 0].map(() => Math.floor(next() * 256).toString(16).padStart(2, '0')).join('');
  return Object.entries(NAMED).concat(Array.from({ length: n }, (_, i) => ['made up ' + i, Array.from({ length: 1 + Math.floor(next() * 5) }, colour)]));
}
const english = (w) => (typeof w === 'string' ? w : w.text.replace(/\{(\w)\}/g, (all, k) => w.colours[k]));
/** Every way of every logo, with each colour a person can press there. */
function* everyLook(n) {
  for (const [name, logo] of logos(n)) {
    const picks = [{}];
    for (const w of C.ways(logo, {})) for (const c of w.dots || []) picks.push({ [w.key]: c });
    for (const c of logo) picks.push({ one: c });
    for (const pick of picks) yield { name: name + ' ' + JSON.stringify(pick), logo, pick, ways: C.ways(logo, pick) };
  }
}

test('the rules give the approved colours, names, dots and notes, for 314 logos', () => {
  const shape = (p) => ({ odd: p.odd, even: p.even, head: p.head, touch: p.touch || '', touch2: p.touch2 || '', line: p.line || [], wheel: p.wheel || null, parts: p.parts || null });
  let looks = 0;
  for (const { name, logo, pick, ways } of everyLook(300)) {
    const old = Approved.waysFor(logo, OWN, pick);
    assert.deepEqual(ways.map((w) => [w.id, w.name]), old.map((w) => [w.id, w.name]), name);
    old.forEach((w, i) => {
      if (!w.opts) return;
      const v = ways[i];
      assert.deepEqual([v.dots, v.dot, v.note || ''], [w.dots, w.dot, w.note || ''], name + ' ' + w.id);
      assert.equal(v.options.length, w.opts.length, name + ' ' + w.id);
      w.opts.forEach(([title, more, look], j) => {
        const o = v.options[j], was = shape(look), is = shape(o.look);
        // the record takes four colours in the line: a fifth goes, the accent never
        if (was.line.length > 4) { assert.equal(is.line.length, 4); assert.ok(is.line.includes(v.dot) && is.line.every((c) => was.line.includes(c)), name); was.line = is.line; }
        assert.deepEqual(is, was, name + ' ' + w.id + ' ' + title);
        // (two colours of one name are called "Blue and another blue")
        assert.equal(english(o.name).replace('another ', ''), title, name);
        assert.equal(o.more, more, name);
        looks++;
      });
    });
  }
  assert.ok(looks > 30000, 'looks compared: ' + looks);
});

test('whatever the logo: words read, no status colour fills a row, red is never a touch, and there is always a choice', () => {
  const reads = (ink, ground, what) => assert.ok(C.contrast(ink, ground) >= 4.5, what + ': ' + ink + ' on ' + ground);
  for (const { name, logo, ways } of everyLook(300)) {
    // a logo of greys only has no opposite and nothing to accent with: its first way says so
    const grey = ways[0].options[0].more === 'This logo has no colour';
    assert.deepEqual(ways.map((w) => w.id), grey ? ['match', 'one', 'own'] : ['match', 'complement', 'accent', 'one', 'own'], name);
    assert.equal(grey, logo.every((c) => C.toLch(c)[1] < 0.035), name);
    for (const w of ways.filter((x) => x.options)) {
      const what = name + ' ' + w.id;
      assert.ok(w.options.length >= 1 && w.options.length <= 4, what + ': ' + w.options.length);
      assert.equal(new Set(w.options.map((o) => english(o.name))).size, w.options.length, what + ': two choices with one name');
      for (const o of w.options) {
        const p = o.look, at = what + ' ' + english(o.name), plan = C.painted(C.record(w, o, LOGO));
        for (const c of [p.odd, p.even, p.head]) assert.match(c, /^#[0-9a-f]{6}$/, at);
        for (const on of plan.on) for (const k of ['words', 'code', 'gate', 'old', 'amber', 'green', 'rev']) reads(on[k], on === plan.on[0] ? p.odd : p.even, at + ' ' + k);
        reads(plan.titles, p.head, at + ' titles');
        for (const ground of [p.odd, p.even]) assert.ok(!C.statusLike(ground), at + ': ' + ground + ' looks like a status');
        for (const c of [p.touch && plan.on[0].code, p.touch && plan.on[1].code, p.touch && plan.titles, p.touch2 && plan.on[0].gate, p.touch2 && plan.on[1].gate]) if (c) assert.ok(!C.isRed(c), at + ': a red touch ' + c);
        const apart = C.apart(C.hue(p.odd), C.hue(p.even));
        if (w.id === 'complement' && C.toLch(p.odd)[1] > 0.03) assert.ok(apart <= 40, at + ': half and half, ' + p.odd + ' ' + p.even);
        assert.ok(Math.abs(C.toLch(p.odd)[0] - C.toLch(p.even)[0]) >= 0.025 || apart >= 15, at + ': the two rows are alike, ' + p.odd + ' ' + p.even);
      }
    }
  }
});

test('the names: a logo with several colours, with one, with none to use', () => {
  const said = (logo) => Object.fromEntries(C.ways(logo, {}).slice(0, 4).map((w) => [w.id, w.options.map((o) => english(o.name))]));
  assert.deepEqual(said(NAMED.Sydney), {
    match: ['Brighter', 'Darker', 'Blue and teal', 'Blue and purple'], complement: ['Blue with orange', 'Blue with soft orange', 'Split'],
    accent: ['On dark rows', 'On light rows', 'On blue rows'], one: ['Brighter', 'Darker', 'Blue and teal', 'Blue with orange']
  });
  assert.deepEqual(said(NAMED.red).match, ['Quiet rows'], 'red never fills a row');
  assert.deepEqual(C.ways([], {}).map((w) => w.id), ['one', 'own'], 'no logo: the two ways that need none');
  assert.deepEqual(C.ways(NAMED.Moncton, {}).slice(0, 3).map((w) => w.dots.length), [1, 1, 1], 'one blue in four shades is one colour');
});

// ═══ ONE CODE WITH THE BOARDS ═════════════════════════════════════════════

test('what reads a logo, takes a set and paints it is the boards\' own code, letter for letter', () => {
  const from = RULES.indexOf('\n', RULES.indexOf('── copied from airport-colours.js')) + 1, copy = RULES.slice(from, RULES.indexOf('// ── end of the copy'));
  const pieces = copy.match(/^(?:var \w+ = .+;|function \w+\(.*\}$|function [\s\S]*?^\})$/gm);
  assert.equal(pieces.join('\n') + '\n', copy, 'nothing else stands in the copy');
  assert.ok(pieces.length > 30, String(pieces.length));
  for (const p of pieces) assert.ok(BOARDS.includes('\n' + p + '\n'), 'not as the boards have it: ' + p.slice(0, 60));
  // and every one of the set's own functions is among them
  for (const name of BOARDS.match(/function (_fids(?:RowSet|Ok)\w+)/g)) assert.ok(copy.includes(name + '('), name);
});

test('a set painted here is the set painted there, and the server keeps every set the page can make', async () => {
  const { default: worker } = await import(path.join(ROOT, 'workers', 'fids-proxy.js'));
  assert.ok(worker.fetch);
  const src = read('workers', 'fids-proxy.js'), at = src.indexOf('const ROW_COLOURS_WAYS');
  const server = new Function('__name', src.slice(at, src.indexOf('__name(rowColoursOf', at)) + 'return rowColoursOf;')();
  let n = 0;
  for (const { name, ways } of everyLook(40)) {
    for (const w of ways.filter((x) => x.options)) for (const o of w.options) {
      const set = C.record(w, o, LOGO);
      assert.deepEqual(server(set), { value: set }, name);
      assert.deepEqual(C.kept(set), set); assert.deepEqual(Painted.set(set), set);
      assert.deepEqual(C.painted(set), Painted.painted(set));
      n++;
    }
  }
  assert.ok(n > 3000, String(n));
  const own = C.ownRecord(OWN);
  assert.deepEqual(own, { way: 'own', option: 'by-hand', ...{ odd: OWN.odd, even: OWN.even, head: OWN.head, words: OWN.words }, touch: '', touch2: '', line: [] });
  assert.deepEqual(server(own), { value: own });
  // the address for one load of a board: as the boards read it (_fidsRowSetUrl)
  const core = read('fids-current', 'js', 'fids-core.js'), u = core.indexOf('function _fidsRowSetUrl(');
  assert.ok(u > 0, 'the boards read ?rowlook=');
  const sydney = C.ways(NAMED.Sydney, {}), strong = sydney[1].options[0], set = C.record(sydney[1], strong, LOGO);
  assert.match(C.lookAddress(set), /^[0-9a-f]{6}(\.[0-9a-f]{6}){3}(\.([0-9a-f]{6}|-)){2}\.(-|[0-9a-f]{6}(_[0-9a-f]{6}){0,3})$/);
  assert.match(C.lookAddress(own), /\.-\.-\.-$/);
});

test('the older choice (rows in the logo\'s colours) is painted in the sample as the boards paint it', () => {
  for (const pal of [['#c8102e', '#ffffff', '#00426f', '#c8102e'], ['#c8102e', '#ffffff', '#000000', '#c8102e'], ['#000000', '#ffffff', '#808080', '#c0c0c0'], ['#0c6eb3', '#066fb6', '#066fb6', '#055a93']]) {
    assert.deepEqual(C.logoRows(pal), Painted.rows(pal));
    assert.deepEqual(C.bandEnds(pal), Painted.band(pal));
  }
  // red, orange, yellow and brown never paint a row, and a logo with no other colour only the titles
  assert.equal(C.logoRows(['#c8102e', '#ffffff', '#000000', '#c8102e']).rows, false);
  assert.equal(C.logoRows(['#000000', '#ffffff', '#808080', '#c0c0c0']), null);
});

// ═══ THE COLOURS OF A LOGO ════════════════════════════════════════════════

const flat = (...colours) => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 10">' + colours.map((c, i) => '<rect x="' + i * 10 + '" width="10" height="10" fill="' + c + '"/>').join('') + '</svg>';

test('the colours of a logo: those an SVG names, else those of its picture, each once, the main one first', async () => {
  assert.deepEqual(C.fromSvg(flat('#0097d5', '#3f2a7d', '#23835a')).colours, ['#0097d5', '#3f2a7d', '#23835a']);
  assert.equal(C.fromSvg(flat('#0097d5', '#3f2a7d', '#23835a')).band.length, 4);
  // our own two: Sydney's five colours, Moncton's blue
  const mark = (f) => read('fids-current', 'logos', 'airports', f);
  assert.deepEqual(C.fromSvg(mark('mark-YSSY-colour.svg')).colours, ['#0097d5', '#cc2131', '#3f2a7d', '#23835a', '#e2982f']);
  // a picture: 72 by 72 points, mostly blue, some green, a white paper and black words
  const points = (parts) => Uint8ClampedArray.from(parts.flatMap(([n, r, g, b, a = 255]) => Array(n).fill([r, g, b, a]).flat()));
  const seen = C.fromPoints(points([[2000, 0, 94, 168], [600, 60, 160, 70], [1500, 255, 255, 255], [300, 8, 8, 8], [784, 0, 0, 0, 0]]));
  assert.deepEqual(seen.colours, ['#005ea8', '#3ca046']);
  assert.equal(seen.band.length, 4);
  assert.deepEqual(C.fromPoints(points([[3000, 90, 90, 90], [2184, 255, 255, 255]])), { band: null, colours: ['#5a5a5a'] }, 'a grey logo is one grey');
  assert.equal(C.fromPoints(points([[5184, 0, 0, 0, 0]])), null, 'nothing drawn');
  // the reading itself: the address asked, and no answer for what cannot be read
  const asked = [], page = { setTimeout, clearTimeout, fetch: async (a) => { asked.push(a); return new Response(/good/.test(a) ? flat('#0097d5', '#3f2a7d') : '', { status: /good/.test(a) ? 200 : 404 }); } };
  assert.deepEqual((await C.readLogo('https://x.example/good.svg', true, page)).colours, ['#0097d5', '#3f2a7d']);
  assert.equal(await C.readLogo('https://x.example/gone.svg', true, page), null, 'nothing there, and no picture to look at');
  assert.equal(await C.readLogo('https://x.example/logo.png', false, page), null);
  assert.deepEqual(asked, ['https://x.example/good.svg', 'https://x.example/gone.svg'], 'a picture is not fetched as words');
  class Never { set src(v) { asked.push(v); } }
  assert.equal(await C.readLogo('https://x.example/slow.png', false, { ...page, Image: Never }, 20), null, 'an answer that never comes is not waited for');
  class Refused { set src(v) { asked.push(this.crossOrigin); setTimeout(() => this.onerror(), 0); } }
  assert.equal(await C.readLogo('https://x.example/no.png', false, { ...page, Image: Refused }), null);
  assert.equal(asked.pop(), 'anonymous', 'asked so that its points may be read');
});

test('the band of the sample is the band of the boards: one picture read by both', () => {
  // the boards read a picture with their own code; here it is given the same points
  const points = Uint8ClampedArray.from(Array.from({ length: 5184 }, (_, i) => (i < 2600 ? [63, 42, 125, 255] : i < 4000 ? [0, 151, 213, 255] : i < 4600 ? [35, 131, 90, 255] : [255, 255, 255, 255])).flat());
  class Picture { set src(v) { this.onload(); } }
  const document = { createElement: () => ({ getContext: () => ({ drawImage() {}, getImageData: () => ({ data: points }) }) }) };
  const module = { exports: {} };
  new Function('module', 'window', 'document', 'Image', 'fetch', 'localStorage', 'location', BOARDS)(module, {}, document, Picture, () => Promise.reject(new Error('no')), { getItem: () => null, setItem() {} }, { origin: 'https://x.example', search: '' });
  let four = null;
  module.exports.read('YQM', 'https://pictures.example/logo.png', (p) => { four = p; });
  assert.ok(four, 'the boards read it');
  assert.deepEqual(C.fromPoints(points).band, four);
});

// ═══ THE CARD ═════════════════════════════════════════════════════════════

const { open, walk, send, Element, NASTY, COLOURS: OLD } = (() => {
  const src = read('tests', 'settings-page.test.js'), end = src.indexOf('// ═══ SAVING');
  return new Function('require', '__dirname', src.slice(0, end) + '\nreturn { open, walk, send, Element, NASTY, COLOURS };')(require, __dirname);
})();

const SYDNEY = flat('#0097d5', '#3f2a7d', '#23835a');
/** The card of Moncton: `airport` is its record, `art` its logo (an SVG), or none. */
async function card(airport = {}, { art = SYDNEY, name = 'syd.svg', ...how } = {}) {
  let url = '';
  const ui = await open({ ...how, more: (put, person) => {
    url = 'https://pub-e392224bda1a4096843ed05df504ca91.r2.dev/media-library/' + name;
    put('airport:YQM', { displayName: 'Moncton', ...(art !== null ? { logo: { url, library_id: 'syd' } } : {}), ...airport });
    if (how.more) how.more(put, person);
  }, arts: art ? { [url || 'https://pub-e392224bda1a4096843ed05df504ca91.r2.dev/media-library/' + name]: art } : {} });
  const all = (tag, part = 'card-colours') => [...walk(ui.$(part))].filter((n) => n instanceof Element && (!tag || n.tagName === tag));
  Object.assign(ui, {
    url, all, kept: () => ui.api.kept('airport:YQM'),
    card: () => ui.text('card-colours'),
    ways: () => all('button').filter((n) => /^way-/.test(n.id)).map((n) => n.id.slice(4)),
    options: () => all('button').filter((n) => /^option-/.test(n.id)).map((n) => n.id.slice(7)),
    pressed: () => all('button').filter((n) => n.getAttribute('aria-pressed') === 'true').map((n) => n.id),
    link: () => ui.$('open-board').getAttribute('href'),
    board: () => [...walk(ui.$('sample-side'))].find((n) => n instanceof Element && /^board /.test(n.className)).style.set,
    pick: (id, v, type = 'change') => { const n = ui.$(id); n.value = v; send(n, type); },
    save: async () => { ui.click('save-colours'); await ui.line('colours', /^Saved/); return ui.api.writes().pop().body; }
  });
  return ui;
}

test('five ways; one picked, the others go; "Other ways" brings them back, with the pick kept', async () => {
  const ui = await card();
  assert.match(ui.card(), /How should the rows get their colours\?/);
  assert.deepEqual(ui.ways(), ['match', 'complement', 'accent', 'one', 'own']);
  assert.ok(!ui.has('usual-colours'), 'it has the usual colours already');
  assert.ok(!ui.has('save-colours'));
  // what left the card
  assert.doesNotMatch(ui.card(), /Teal|Mist|Row colours|theme|wine|plum/);
  ui.click('way-complement');
  assert.deepEqual(ui.ways(), [], 'the other ways are gone');
  assert.equal(ui.doc.activeElement, ui.$('way-title'), 'the one that is open is said');
  assert.equal(ui.text('way-title'), 'Complement the logo');
  assert.match(ui.card(), /Opposites stand out the most\. One leads, the other is only a touch\./);
  assert.deepEqual(ui.options(), ['strong', 'soft', 'split']);
  assert.deepEqual(ui.pressed(), ['dot-0097d5', 'option-strong'], 'its first choice is on the sample at once');
  assert.match(ui.words(), /With your picks, not saved yet/);
  const wheel = ui.all('svg').find((n) => n.getAttribute('role') === 'img');
  assert.equal(wheel.getAttribute('aria-label'), 'Colour wheel: blue, orange');
  ui.click('option-soft');
  assert.deepEqual(ui.pressed(), ['dot-0097d5', 'option-soft']);
  const look = ui.link();
  ui.click('other-ways');
  assert.deepEqual(ui.ways(), ['match', 'complement', 'accent', 'one', 'own']);
  assert.equal(ui.doc.activeElement, ui.$('way-complement'), 'back where it was');
  assert.equal(ui.link(), look, 'the pick is still on the sample');
  ui.click('way-complement');
  assert.deepEqual(ui.pressed(), ['dot-0097d5', 'option-soft'], 'and still the one picked');
  // the accent has its bar, and says what is how much
  ui.click('other-ways'); ui.click('way-accent');
  const bar = ui.all('span').find((n) => n.className === 'parts');
  assert.equal(bar.getAttribute('aria-label'), '60% rows, 30% titles and band, 10% accent');
  assert.equal(bar.textContent, '603010');
  // nothing is sent before Save, and Put it back ends it
  assert.deepEqual(ui.api.writes(), []);
  ui.click('back-colours');
  assert.deepEqual(ui.ways(), ['match', 'complement', 'accent', 'one', 'own']);
  assert.ok(!ui.has('save-colours')); assert.match(ui.words(), /As it is now/);
});

test('the dots: the colours of the logo, when there is more than one', async () => {
  const ui = await card();
  ui.click('way-match');
  assert.match(ui.card(), /Which logo colour\?/);
  const dots = ui.all('button').filter((n) => n.className === 'dot');
  assert.deepEqual(dots.map((n) => n.getAttribute('aria-label')), ['Blue, #0097d5', 'Purple, #3f2a7d', 'Green, #23835a']);
  assert.deepEqual(dots.map((n) => n.style.set['--c']), ['#0097d5', '#3f2a7d', '#23835a']);
  ui.click('option-darker'); ui.click('dot-3f2a7d');
  assert.deepEqual(ui.pressed(), ['dot-3f2a7d', 'option-darker'], 'the same choice, from the other colour');
  const one = await card({}, { art: flat('#0c6eb3', '#0b6cb0') });
  one.click('way-match');
  assert.doesNotMatch(one.card(), /Which logo colour/, 'one colour: nothing to choose');
});

test('a save sends one finished set and empties the two older choices, for each way', async () => {
  for (const [way, option, says] of [['match', 'brighter', /^Match/], ['complement', 'split', /^Complement/], ['accent', 'light-rows', /^Accent/], ['one', 'strong', /^One/]]) {
    const ui = await card();
    ui.click('way-' + way); ui.click('option-' + option);
    const body = await ui.save();
    const made = C.ways(['#0097d5', '#3f2a7d', '#23835a'], {}).find((w) => w.id === way), set = C.record(made, made.options.find((o) => o.id === option), ui.url);
    assert.deepEqual(body, { rowColours: set, rowPalette: '' }, way);
    assert.equal('logo' in set, way !== 'one', 'the logo is named by the ways that start from it');
    assert.equal(set.logo, way === 'one' ? undefined : ui.url);
    assert.deepEqual(ui.kept().rowColours, set, 'the server keeps it as it is');
    assert.ok(!ui.has('save-colours'), 'nothing is left to save');
    assert.match(ui.text('way-title'), says); assert.ok(ui.pressed().includes('option-' + option), 'the page shows what is kept');
    assert.equal(ui.link(), 'https://fids.orionconnected.com/fids?ap=YQM', 'saved: the board shows it as it is');
  }
});

test('the board opens with a pick that is not saved yet, and the sample is painted from it by the boards\' code', async () => {
  const ui = await card();
  ui.click('way-complement');
  const made = C.ways(['#0097d5', '#3f2a7d', '#23835a'], {})[1], set = C.record(made, made.options[0], ui.url);
  assert.equal(ui.link(), 'https://fids.orionconnected.com/fids?ap=YQM&rowlook=' + C.lookAddress(set));
  const plan = Painted.painted(set), drawn = ui.board();
  assert.deepEqual([drawn['--odd'], drawn['--even'], drawn['--head'], drawn['--edge'], drawn['--ink-titles']], [plan.odd, plan.even, plan.head, plan.edge, plan.titles]);
  for (const [i, row] of ['odd', 'even'].entries()) assert.deepEqual([drawn['--ink-' + row], drawn['--code-' + row], drawn['--gate-' + row]], [plan.on[i].words, plan.on[i].code, plan.on[i].gate]);
  const band = C.bandEnds(C.fromSvg(SYDNEY).band);
  assert.deepEqual(['--b1', '--b2', '--b3', '--b4'].map((k) => drawn[k]), band, 'under the band of the logo');
  const thin = [...walk(ui.$('sample-side'))].find((n) => n.className === 'thin');
  assert.deepEqual(thin.childNodes.map((n) => n.style.set['--c']), set.line);
  // the logo and its name, the languages with it, and the two rows that never change
  assert.ok([...walk(ui.$('sample-side'))].some((n) => n.tagName === 'img' && n.attributes.get('src') === ui.url));
  ui.pick('langs-main', 'de');
  assert.match(ui.link(), /&rowlook=[0-9a-f._-]+&langs=de/);
  assert.match(ui.words(), /Made-up flights\. Orange and yellow rows say Final call and Delayed, so they never change\./);
});

test('one colour: any colour, the sample follows while it is looked for', async () => {
  const ui = await card();
  ui.click('way-one');
  assert.match(ui.card(), /Pick any colour, then how to match it\./);
  const field = ui.$('one-colour');
  ui.pick('one-colour', '#7a1fa2', 'input');
  assert.equal(ui.$('one-colour'), field, 'the field being used is not drawn again');
  assert.match(ui.link(), /rowlook=/);
  const purple = ui.board()['--odd'];
  ui.pick('one-colour', '#7a1fa2');
  assert.equal(ui.board()['--odd'], purple);
  assert.equal(ui.$('one-colour').value, '#7a1fa2');
  assert.ok(ui.options().length >= 2);
  // an orange never fills the rows: it says why
  ui.pick('one-colour', '#f58220');
  assert.match(ui.card(), /Red, orange and yellow rows would look like Cancelled, Final call or Delayed\. So this colour is a touch, and the rows stay quiet\./);
  const body = await ui.save();
  assert.equal(body.rowColours.from, '#f58220');
  assert.ok(!C.statusLike(body.rowColours.odd) && !C.statusLike(body.rowColours.even));
});

test('my own colours: four fields, by the wheel or by the code, and a word that cannot be read says so', async () => {
  const ui = await card({}, { art: null });
  assert.deepEqual(ui.ways(), ['one', 'own']);
  ui.click('way-own');
  assert.deepEqual(ui.all('input').filter((n) => n.getAttribute('type') === 'color').map((n) => n.id), ['colour-odd', 'colour-even', 'colour-words', 'colour-head']);
  for (const [k, v] of Object.entries({ odd: '004880', even: '#8ABCEA', words: '#e1e1f9' })) ui.pick('colour-' + k + '-code', v);
  ui.pick('colour-head', '#28364d', 'input'); ui.pick('colour-head', '#28364d');
  assert.match(ui.card(), /These words are hard to read on one of the rows, so they turn dark or white there\./);
  const drawn = ui.board();
  assert.equal(drawn['--ink-odd'], '#e1e1f9'); assert.notEqual(drawn['--ink-even'], '#e1e1f9', 'and the sample shows it');
  ui.pick('colour-odd-code', 'blue');
  assert.equal(ui.text('line-colours'), 'A colour is # and six letters or numbers, like #0d4d8b.');
  ui.pick('colour-odd', '#c8102e');
  assert.match(ui.card(), /A red, orange or yellow row looks like Cancelled, Final call or Delayed\./);
  ui.pick('colour-odd', '#004880');
  assert.deepEqual(await ui.save(), { rowColours: C.ownRecord(OWN), rowPalette: '' });
  // it opens on what is kept
  const again = await card({ rowColours: C.ownRecord(OWN) });
  assert.equal(again.text('way-title'), 'My own colours');
  assert.equal(again.$('colour-even-code').value, '#8abcea');
  assert.ok(!again.has('save-colours'));
});

test('an airport with older own colours opens on them, and a save leaves them stored', async () => {
  const ui = await card({ theme: 'custom', customColors: OLD, presets: [{ id: 'p_1', name: 'Night', colors: OLD }] });
  assert.equal(ui.text('way-title'), 'My own colours');
  assert.ok(!ui.has('save-colours'), 'nothing was picked');
  assert.deepEqual(['odd', 'even', 'words', 'head'].map((k) => ui.$('colour-' + k).value), [OLD.rowOdd, OLD.rowEven, OLD.text, OLD.bg]);
  ui.pick('colour-odd', '#123456');
  const body = await ui.save();
  assert.deepEqual(body, { rowColours: C.ownRecord({ odd: '#123456', even: OLD.rowEven, words: OLD.text, head: OLD.bg }), rowPalette: '', theme: '' });
  const kept = ui.kept();
  assert.equal(kept.theme, '', 'the older look does not show again behind it');
  assert.deepEqual(kept.customColors, OLD); assert.equal(kept.presets.length, 1);
});

test('back to the usual colours: asked for in the list, sent as nothing chosen', async () => {
  const made = C.ways(['#0097d5'], {})[0];
  for (const [airport, opens] of [[{ rowColours: C.record(made, made.options[0], LOGO) }, true], [{ theme: 'mist' }, false], [{ rowPalette: 'airport' }, true], [{ theme: 'custom', customColors: OLD }, true]]) {
    const ui = await card(airport);
    if (opens) ui.click('other-ways');
    ui.click('usual-colours');
    assert.equal(ui.doc.activeElement, ui.$('colours-said'));
    assert.equal(ui.text('colours-said'), 'The usual blue and teal, as at airports that picked nothing.');
    assert.ok(!ui.has('usual-colours'));
    assert.deepEqual([ui.board()['--odd'], ui.board()['--even']], [C.USUAL.odd, C.USUAL.even]);
    // the board can show it before it is saved, but for a look that is stored
    assert.match(ui.link(), /\?ap=YQM&rowpal=off$/);
    assert.equal(/The link below shows the usual colours once they are saved\./.test(ui.words()), !!airport.theme);
    assert.deepEqual(await ui.save(), { rowColours: null, rowPalette: '', theme: '' });
    assert.ok(!('rowColours' in ui.kept()) && !ui.has('save-colours'));
    assert.match(ui.words(), /As it is now/);
  }
});

test('an airport on the older choice: "Match the logo", with nothing pressed and one line that says so', async () => {
  const ui = await card({ rowPalette: 'airport' }, { art: flat('#0c6eb3', '#0b6cb0') });
  assert.equal(ui.text('way-title'), 'Match the logo');
  assert.match(ui.card(), /The rows follow the logo's colours now\. A pick here replaces that\./);
  assert.deepEqual(ui.pressed(), []);
  assert.ok(!ui.has('save-colours'));
  const older = Painted.rows(C.fromSvg(flat('#0c6eb3', '#0b6cb0')).band), drawn = ui.board();
  assert.deepEqual([drawn['--odd'], drawn['--even'], drawn['--head']], [older.odd, older.even, older.head], 'the sample has the rows the boards have');
  ui.click('option-darker');
  assert.doesNotMatch(ui.card(), /The rows follow the logo's colours now/);
  const body = await ui.save();
  assert.equal(body.rowPalette, ''); assert.equal(body.rowColours.option, 'darker');
  assert.equal(ui.kept().rowPalette, '');
});

test('a look that is no longer offered is named, and a pick replaces it', async () => {
  const ui = await card({ theme: 'mist' });
  assert.match(ui.card(), /The boards have the look "Mist \(light\)" now\. A pick here replaces it\./);
  ui.click('way-match');
  assert.deepEqual(Object.keys(await ui.save()).sort(), ['rowColours', 'rowPalette', 'theme']);
  assert.equal(ui.kept().theme, '');
});

test('the logo changed since: one line, and one press matches it again', async () => {
  const made = C.ways(['#c8102e', '#00843d'], {})[1], old = C.record(made, made.options[1], 'https://pub-e392224bda1a4096843ed05df504ca91.r2.dev/media-library/old.svg');
  const ui = await card({ rowColours: old });
  assert.equal(ui.text('way-title'), 'Complement the logo');
  assert.match(ui.card(), /The logo has changed since\./);
  assert.deepEqual(ui.pressed().filter((id) => /^option/.test(id)), [], 'none of these is what the boards have');
  assert.equal(ui.board()['--odd'], old.odd, 'the boards keep the set that is stored');
  ui.click('match-again');
  assert.doesNotMatch(ui.card(), /The logo has changed since/);
  assert.ok(ui.pressed().includes('option-' + made.options[1].id), 'the same choice, from the new logo');
  const body = await ui.save();
  assert.equal(body.rowColours.logo, ui.url);
  assert.ok(['#0097d5', '#3f2a7d', '#23835a'].includes(body.rowColours.from));
  // the same logo: nothing to say; one colour names no logo
  const one = C.ways([], { one: '#0097d5' })[0];
  for (const set of [body.rowColours, C.record(one, one.options[0], '')]) assert.doesNotMatch((await card({ rowColours: set })).card(), /The logo has changed/);
});

test('no logo: two ways, one line that says why, and the way to add one', async () => {
  const ui = await card({}, { art: null });
  assert.deepEqual(ui.ways(), ['one', 'own']);
  assert.match(ui.card(), /Three more ways take their colours from the airport's logo\. There is no logo yet\./);
  ui.click('add-logo'); await ui.settled();
  assert.ok(ui.has('logo-pick'), 'the Airport section, where the logo is');
  // the logo was taken off after a pick: the set stays, and there is nothing to match again
  const made = C.ways(['#0097d5'], {})[0];
  const off = await card({ rowColours: C.record(made, made.options[0], LOGO) }, { art: null });
  assert.deepEqual(off.ways(), ['one', 'own']); assert.ok(!off.has('match-again'));
  assert.equal(off.board()['--odd'], made.options[0].look.odd);
});

test('a logo that cannot be read: said plainly, two ways offered, and tried again on request', async () => {
  const ui = await card({}, { art: '' });
  assert.match(ui.card(), /The colours of the logo cannot be read, so only the ways without it can be used\./);
  assert.deepEqual(ui.ways(), ['one', 'own']);
  ui.api.logos.set(ui.url, SYDNEY);
  ui.click('read-again');
  assert.match(ui.card(), /Reading the logo's colours\.\.\./);
  await ui.until(() => ui.has('way-match'), 'the colours of the logo');
  assert.deepEqual(ui.ways(), ['match', 'complement', 'accent', 'one', 'own']);
  // a set is kept and shown whatever becomes of the logo
  const made = C.ways(['#0097d5'], {})[0], set = C.record(made, made.options[0], ui.url);
  const kept = await card({ rowColours: set }, { art: '' });
  assert.equal(kept.text('way-title'), 'Match the logo');
  assert.match(kept.card(), /cannot be read/);
  assert.equal(kept.board()['--odd'], set.odd);
});

test('someone who may only look sees what there is, and nothing to press', async () => {
  const made = C.ways(['#0097d5', '#3f2a7d', '#23835a'], {})[1], url = 'https://pub-e392224bda1a4096843ed05df504ca91.r2.dev/media-library/syd.svg';
  for (const [airport, says] of [
    [{ rowColours: C.record(made, made.options[0], url) }, 'Complement the logoBlue with orange'], [{ rowColours: C.ownRecord(OWN) }, 'My own colours'], [{ theme: 'custom', customColors: OLD }, 'My own colours'],
    [{ rowPalette: 'airport' }, 'Match the logoThe rows follow the logo\'s colours.'], [{}, 'The usual blue and teal'], [{ theme: 'mist' }, 'Mist (light)']]) {
    const ui = await card(airport, { who: 'lobby' });
    assert.equal(ui.text('colours-now'), says);
    assert.deepEqual(ui.all().filter((n) => /^(button|input|select|a)$/.test(n.tagName)).map((n) => n.id), [], says);
  }
});

test('kept sets: under My own colours only, used in one press, and kept with the seven colours they always had', async () => {
  const sets = [{ id: 'p_1', name: NASTY, colors: OLD }, { id: 'p_2', name: 'Night', colors: { ...OLD, rowOdd: '#101820' } }];
  const ui = await card({ presets: sets });
  assert.ok(!ui.has('set-0'), 'not among the ways');
  ui.click('way-complement'); assert.ok(!ui.has('set-0'));
  ui.click('other-ways'); ui.click('way-own');
  assert.match(ui.card(), /Your colour sets at Moncton/);
  ui.choose('set-1');
  assert.equal(ui.$('colour-odd').value, '#101820'); assert.equal(ui.$('set-1').checked, true);
  ui.pick('colour-head', '#222222');
  assert.equal(ui.$('set-1').checked, false, 'changed: no longer that set');
  ui.type('set-name', 'Evening'); ui.click('keep-set');
  await ui.line('sets', /^Kept as "Evening"/);
  const made = ui.api.writes().pop().body.presets;
  assert.deepEqual(made.slice(0, 2), sets);
  assert.deepEqual(Object.keys(made[2].colors).sort(), Object.keys(OLD).sort());
  const c = made[2].colors;
  assert.deepEqual([c.rowOdd, c.rowEven, c.bg, c.text], ['#101820', OLD.rowEven, '#222222', OLD.text]);
  assert.ok(C.contrast(c.hdrText, c.bg) >= 4.5, 'the words of its titles read too');
  assert.equal(ui.$('set-2').checked, true, 'it is the one in use');
  // closing the page asks only while the typed name can be seen
  ui.type('set-name', 'Again'); ui.click('other-ways');
  ui.click('way-own'); assert.equal(ui.$('set-name').value, 'Again');
});

test('another airport starts with its own card', async () => {
  const ui = await card({}, { more: (put) => put('airport:YHZ', {}) });
  ui.click('way-own'); ui.click('back-colours'); ui.click('way-one'); ui.click('back-colours'); ui.click('way-match'); ui.click('back-colours');
  send(ui.$('airport'), 'click'); ui.type('airport', 'YHZ'); ui.key('Enter', ui.$('airport'));
  await ui.until(() => /Halifax/.test(ui.words()) && ui.has('way-one'), 'the look of Halifax');
  assert.deepEqual(ui.ways(), ['one', 'own'], 'no logo there');
  assert.ok(!ui.has('save-colours'));
});

test('the night look says what it is about: the one in Colours, or older own colours', async () => {
  const none = await card();
  none.choose('night-on-1');
  assert.ok(!/Your own colours/.test(none.text('card-night')), 'no older own colours: not offered');
  const ui = await card({ theme: 'custom', customColors: OLD, dayNight: { enabled: true, day: '', night: 'custom', dayStart: '07:00', nightStart: '21:00' } });
  assert.match(ui.text('card-night'), /Your own colours here are the ones Moncton.* had before, not a pick made in Colours\./);
});

test('every word of the rules has its French', () => {
  const words = new Set(), add = (w) => { if (typeof w === 'string') { if (w) words.add(w); } else { words.add(w.text); Object.values(w.colours).forEach((c) => words.add(c)); } };
  for (const { logo, ways } of everyLook(300)) {
    for (const w of ways) { add(w.name); add(w.say); if (!w.options) continue; add(w.ask); add(w.which); add(w.note || ''); for (const o of w.options) { add(o.name); add(o.more); add(o.note); } }
    for (const c of logo) { add(C.name(c)); add(C.inside(c)); }
  }
  assert.ok(words.size > 50, String(words.size));
  assert.deepEqual([...words].filter((w) => !Object.hasOwn(FR, w)), []);
});
