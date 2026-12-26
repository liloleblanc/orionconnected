'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// FROM THE ARCHIVE — a Boeing 737-200 of Canadian Pacific Air Lines, in the
// 1986 livery.
//
// The supplied picture shows one aeroplane twice, on the ground on an apron:
// the right side on top (Canadien Pacifique, nose right) and the left side
// below (Canadian Pacific, nose left). On the ground, unlike the flying cards,
// and both sides because the titles are bilingual, as the boards are. So it is
// a POSTER card, as the 1987 Air Nova timetable is
// (tests/heritage-timetable-card.test.js): the picture is drawn whole in the
// window in place of the sky, and the frame takes the proportions of this
// picture (posterSize: [2272, 1524], written on the frame as
// --hcard-poster-ar), where the timetable keeps the default of the stylesheet.
//
// THE CAPTION is the line of the Canadian 737
// (tests/heritage-canadian-737-card.test.js) with its years and its livery
// year changed: Boeing 737-200 · 1968–1987 · 1986 livery, in nine languages.
// The years are those of the 737-200 with the airline, from the first delivery
// (CF-CPB, October 1968) to the move to Canadian in April 1987; the livery is
// named by the year it came in. The registration and fleet number painted on
// the picture (C-GMPW, 750) belong to a Pacific Western 737-275 that never
// wore these colours, so the caption prints neither.
//
// THE MARK is the 1986 Canadian Pacific Air Lines mark, supplied as its own
// drawing (2026-12-18). No free copy of it exists: the supplied file is the
// drawing of the non-free upload on the English Wikipedia
// (File:Canadian_Pacific_Air_Lines.svg) as a collection of logos republishes
// it, and the note of the card says so. Its shapes and its two colours are as
// supplied; only its frame is the drawing itself, and nothing is traced,
// typeset or invented. The card draws it on its light paper; a dark-ground
// form of the same shapes, the one recolouring, is kept beside it (white
// lettering, silver stripes, the red triangle as supplied, nothing behind it).
//
// THE DECK. The place first asked for, straight before the Canadian 737, is
// forbidden by the rule that no two cards of one type come side by side (two
// 737-200s). The nearest places that keep every rule are two places away on
// either side; the one before keeps the 1986 card ahead of the 1987 one: after
// the 1980 DC-9, before the Dream livery 747.
//
// tests/heritage-dream-card.test.js holds the set card for card (this card is
// in its frozen list); this file holds this card.
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'fids-current', 'js', 'fids-core.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'fids-current', 'css', 'display-overrides.css'), 'utf8');
const STORE = require('../fids-current/js/board-strings.js');

const KEY = 'canadian-pacific-737';
const POSTER = '/aircraft/heritage/canadian-pacific-737.jpg';
const MARK = '/logos/past/canadian-pacific/canadian-pacific-1986.svg';
const MARK_DARK = '/logos/past/canadian-pacific/canadian-pacific-1986-dark.svg';
// the drawing as supplied: everything after its opening <svg> tag, and the
// shapes alone (the d of its four paths, one per line)
const SUPPLIED_BODY_SHA256 = '83bb125610da8247dda28c5be4971af73a85c5c45e5f378c184519e39d714a4f';
const SUPPLIED_SHAPES_SHA256 = '1339b7adedc68a81ce72d7bf309ba7a3f33eae98f50d4dbd9ff1c2a678c31490';
const NAVY = '#1A2647', RED = '#E12916';
const sha256 = (t) => require('node:crypto').createHash('sha256').update(t).digest('hex');
const shapesOf = (svg) => [...svg.matchAll(/\sd="([^"]*)"/g)].map((m) => m[1]);
const SIZE = [2272, 1524];
const ENGLISH = 'Boeing 737-200 · 1968–1987 · 1986 livery';
const onDisk = (u) => path.join(ROOT, 'fids-current', u.replace(/^\//, ''));

function lift(name) {
  const at = SRC.indexOf('function ' + name + '(');
  assert.ok(at >= 0, `fids-core.js must define ${name}`);
  let d = 0;
  for (let k = SRC.indexOf('{', at); k < SRC.length; k++) {
    if (SRC[k] === '{') d++;
    else if (SRC[k] === '}') { d--; if (d === 0) return SRC.slice(at, k + 1); }
  }
  throw new Error('unterminated ' + name);
}
const MARKS_SRC = /var HERITAGE_MARKS = \[[\s\S]*?\n\];/.exec(SRC)[0];
const MARKS = new Function(MARKS_SRC + '\nreturn HERITAGE_MARKS;')();
const byKey = Object.fromEntries(MARKS.map((m) => [m.key, m]));
// the comment of a record, from the brace that opens it to its key
const noteOf = (key) => {
  const at = MARKS_SRC.indexOf("key: '" + key + "'");
  assert.ok(at > 0, 'the record is in the source');
  return MARKS_SRC.slice(MARKS_SRC.lastIndexOf('\n  {\n', at), at);
};
const NOTE = noteOf(KEY);
const flat = (s) => s.replace(/\s*\/\/\s*/g, ' ');

// One gate, re-aimed between questions: the shipping functions lifted out of
// fids-core.js, as the other card tests run them, over the set given (the
// shipping set unless a test gives its own). AP is empty, so a Canadian
// airport is one whose code starts with Y, as on the board.
function board(setSrc = MARKS_SRC) {
  const win = {};
  const langs = ['en', 'fr'];
  let heritage = '';
  const doc = { documentElement: { classList: { contains: () => false } } };
  const names = ['_heritageIsCanadian', '_heritageIsAirCanada', '_heritageOnAirCanadaGate',
                 '_heritagePick', '_renderHeritageCard', '_buildGateAdSlideList', 'frFirstAirport'];
  const fam = /var HERITAGE_AC_FAMILY = \{[^}]*\};/.exec(SRC)[0];
  const demo = /var HERITAGE_AC_DEMO = \{[^}]*\};/.exec(SRC)[0];
  const fns = new Function('AP', 'window', 'document', 'getGateAds', '_welcomeCardData', 'BoardStrings', 'langs', '_heritageCode',
    setSrc + '\n' + fam + '\n' + demo + '\n' + names.map(lift).join('\n')
      + '\nreturn { render: _renderHeritageCard,'
      + ' deck: function () { return _buildGateAdSlideList().map(function (s) { return s.type; }); } };')(
    {}, win, doc, () => [], (c) => ({ welcome: c }), STORE, langs, () => heritage);
  return {
    at(iata, flight, opts = {}) {
      for (const k of Object.keys(win)) delete win[k];
      win._gateIata = iata;
      if (flight) { win._gateCurrentFlight = flight; win._gateCurrentAirline = flight.airline || ''; }
      heritage = opts.heritage || '';
      langs.length = 0;
      (opts.langs || ['en', 'fr']).forEach((l) => langs.push(l));
      return this;
    },
    deck: () => fns.deck(),
    draw() { const el = { innerHTML: '' }; return fns.render(el) ? el.innerHTML : null; },
    // the first drawing of this card within `turns` visits
    find(turns) {
      for (let i = 0; i < turns; i++) {
        const html = this.draw();
        if (html && html.includes('src="' + POSTER + '"')) return html;
      }
      return null;
    },
    // how many times this card is drawn in `turns` visits
    count(turns) {
      let n = 0;
      for (let i = 0; i < turns; i++) { const html = this.draw(); if (html && html.includes('src="' + POSTER + '"')) n++; }
      return n;
    }
  };
}
const TURNS = MARKS.length + 2;
// the heading as the card prints it: tags out until none is left, spaces as spaces
const kicker = (html) => { let s = /<div class="hcard-kicker">([\s\S]*?)<\/div>/.exec(html)[1], was; do { was = s; s = s.replace(/<[^>]+>/g, ''); } while (s !== was); return s.replace(/&nbsp;/g, ' '); };
// the words of the caption lines as the card prints them, tags out the same way
const lineWords = (html) => [...html.matchAll(/<div class="hcard-line[^"]*">([\s\S]*?)<\/div>/g)].map((m) => { let t = m[1], was; do { was = t; t = t.replace(/<[^>]+>/g, ''); } while (t !== was); return t; }).join(' ');

// ── the record ─────────────────────────────────────────────────────────────

test('the card: a Boeing 737-200 of Canadian Pacific, a poster of its own proportions, in the Air Canada set', () => {
  const m = byKey[KEY];
  assert.ok(m, 'the card is in the deck');
  assert.equal(m.name, 'Canadian Pacific', 'named for anything that cannot draw the mark');
  assert.equal(m.file, MARK, 'the 1986 Canadian Pacific mark, filed with the past logos of its carrier');
  assert.equal(m.poster, POSTER, 'the supplied picture, filed with the heritage aeroplanes');
  assert.deepEqual(m.posterSize, SIZE, 'the size of the picture, so the frame takes its proportions');
  assert.equal(m.airports, '*CA', 'every Canadian airport, as the Canadian 737');
  assert.equal(m.airports, byKey['canadian-airlines-737'].airports, 'the scope of the Canadian 737');
  for (const f of ['aircraft', 'endorsement', 'endorsementName', 'heading', 'type', 'credit', 'gates']) assert.equal(m[f], undefined, 'no ' + f);
  assert.ok(fs.existsSync(onDisk(POSTER)), POSTER + ' is on disk');
  // a record the tests can read: literals only
  const rec = MARKS_SRC.slice(MARKS_SRC.indexOf("key: '" + KEY + "'"), MARKS_SRC.indexOf('\n  },', MARKS_SRC.indexOf("key: '" + KEY + "'")));
  assert.doesNotMatch(NOTE + rec, /\bfunction\b|=>/, 'pure literals');
});

test('the mark: the 1986 Canadian Pacific mark, supplied as its own drawing, is on disk', () => {
  // No free copy of the 1986 mark exists (the note of the card says where it was looked for, and that
  // the supplied file is the drawing of the non-free English Wikipedia upload as a collection of logos
  // republishes it), so it is supplied art. The check of the set in tests/heritage-card.test.js (every mark in the set is on
  // disk) and tests/static-references.test.js (every literal local path resolves) hold it too.
  const file = onDisk(MARK);
  assert.ok(fs.existsSync(file), MARK + ' is on disk: the 1986 Canadian Pacific mark, supplied as its own drawing');
  const svg = fs.readFileSync(file, 'utf8');
  assert.match(svg, /<svg\b[^>]*\b(?:viewBox="[^"]+"|width="[^"]+"[^>]*\bheight="[^"]+")/, 'an SVG with a frame of its own');
  assert.doesNotMatch(svg, /<script\b|<foreignObject\b/i, 'a drawing and nothing that runs');
  assert.doesNotMatch(svg, /<image\b|href\s*=\s*["']data:image\//, 'all shapes: no bitmap pasted into it');
  // an export from Illustrator carries an XMP packet and content credentials (a cai-manifests URL
  // that can name the account that exported it): stripped before the file goes in, as on the 1986
  // Air Nova mark (2026-11-29)
  assert.doesNotMatch(svg, /<metadata\b|x:xmpmeta|<\?xpacket|c2pa|cai-manifests/i, 'no Illustrator metadata or content credentials: stripped before it goes in');
  // 2026-12-18 — the drawing as supplied, byte for byte after its opening tag: the lettering and the
  // stripes in one navy, the triangle in one red, and nothing else drawn
  const open = /^<svg\b[^>]*>/.exec(svg);
  assert.ok(open, 'the file starts with its <svg> tag');
  assert.equal(sha256(svg.slice(open[0].length)), SUPPLIED_BODY_SHA256, 'the shapes and colours exactly as supplied');
  assert.equal(sha256(shapesOf(svg).join('\n')), SUPPLIED_SHAPES_SHA256, 'the four shapes as supplied');
  assert.deepEqual([...new Set([...svg.matchAll(/fill="([^"]*)"/g)].map((m) => m[1]))], [NAVY, RED], 'two colours: the navy and the red');
  // the frame is the drawing (150 x 28.2, a hair round it), not the 1200 x 800 box of the supplied
  // file: the card sizes the mark by its frame, and that box drew it at a third of its height
  assert.doesNotMatch(open[0], /\b(?:width|height)=/, 'no box of its own: the frame decides the shape');
  const vb = /viewBox="([^"]+)"/.exec(open[0])[1].split(/[\s,]+/).map(Number);
  assert.ok(Math.abs(vb[2] / vb[3] - 150 / 28.157) < 0.03, 'the frame has the shape of the drawing: ' + vb.join(' '));
  assert.ok(vb[0] <= 0 && vb[1] <= 0 && vb[0] + vb[2] >= 150.0004 && vb[1] + vb[3] >= 28.157, 'and holds all of it');
  assert.ok(vb[0] > -0.5 && vb[1] > -0.5 && vb[2] < 151 && vb[3] < 29, 'with no margin to speak of');
});

test('the mark on a dark ground: the same shapes, white lettering, silver stripes, the red triangle as supplied, never a light box', () => {
  // WHITE LETTERING, NEVER A WHITE BOX. The card draws the mark on its light paper, as every past
  // mark is drawn; for a dark ground the navy would vanish, so a form of the same shapes is kept
  // beside it: the lettering white, the five stripes silver as on the navy fin of the aeroplane, the
  // triangle in the red supplied, and nothing behind any of it.
  const light = fs.readFileSync(onDisk(MARK), 'utf8');
  const file = onDisk(MARK_DARK);
  assert.ok(fs.existsSync(file), MARK_DARK + ' is on disk');
  const svg = fs.readFileSync(file, 'utf8');
  assert.doesNotMatch(svg, /<script\b|<foreignObject\b|<image\b|<metadata\b|x:xmpmeta|c2pa|cai-manifests/i, 'shapes only, no metadata');
  assert.equal(/viewBox="([^"]+)"/.exec(svg)[1], /viewBox="([^"]+)"/.exec(light)[1], 'the frame of the mark it is made from');
  assert.equal(sha256(shapesOf(svg).join('\n')), SUPPLIED_SHAPES_SHA256, 'the four shapes as supplied, byte for byte');
  // the red triangle: the supplied path, in the supplied red
  const red = [...svg.matchAll(/<path\b[^>]*\bfill="([^"]*)"[^>]*>/g)];
  assert.equal(red.length, 1, 'one shape with a colour of its own');
  assert.equal(red[0][1], RED, 'the triangle keeps its red');
  assert.equal(shapesOf(red[0][0])[0], shapesOf(light)[3], 'and is the supplied triangle');
  // the navy shapes drawn twice through two windows: the lettering white, the fin mark silver
  const uses = [...svg.matchAll(/<use\b[^>]*>/g)].map((m) => m[0]);
  assert.equal(uses.length, 2, 'the navy shapes, drawn as lettering and as fin mark');
  // older WebKit and Chromium kiosk browsers read only xlink:href on a use: without it they would draw
  // the red triangle alone, so each use names the shapes both ways, and the name space is declared
  assert.match(/^<svg\b[^>]*>/.exec(svg)[0], /\sxmlns:xlink="http:\/\/www\.w3\.org\/1999\/xlink"/, 'the xlink name space is declared');
  for (const u of uses) {
    const plain = /\shref="([^"]*)"/.exec(u), old = /\sxlink:href="([^"]*)"/.exec(u);
    assert.ok(plain && old, 'each use carries href and xlink:href: ' + u);
    assert.equal(old[1], plain[1], 'both name the same shapes');
    assert.ok(new RegExp('<g id="' + plain[1].slice(1) + '">').test(svg), 'the shapes it names are in the file');
  }
  const fillOf = (t) => /\bfill="([^"]*)"/.exec(t)[1].toUpperCase();
  const clipOf = (t) => /clip-path="url\(#([^)]+)\)"/.exec(t)[1];
  const words = uses.find((u) => fillOf(u) === '#FFFFFF');
  const fin = uses.find((u) => fillOf(u) !== '#FFFFFF');
  assert.ok(words && fin, 'one white, one not');
  const [fr, fg, fb] = fillOf(fin).match(/[0-9A-F]{2}/g).map((h) => parseInt(h, 16));
  assert.ok(Math.min(fr, fg, fb) >= 0xA8 && Math.max(fr, fg, fb) - Math.min(fr, fg, fb) <= 0x18, 'the stripes a light, near-neutral silver: ' + fillOf(fin));
  const rectOf = (id) => {
    const c = new RegExp('<clipPath id="' + id + '">\\s*<rect ([^>]*)/>\\s*</clipPath>').exec(svg);
    assert.ok(c, 'window ' + id + ' is one rectangle');
    return Object.fromEntries([...c[1].matchAll(/(\w+)="([^"]*)"/g)].map((m) => [m[1], Number(m[2])]));
  };
  const w = rectOf(clipOf(words)), f = rectOf(clipOf(fin));
  // every letter of the wordmark ends by x 101.9 and every stripe starts at x 106.3 or later (the
  // supplied drawing): the two windows meet in that gap
  assert.ok(w.x + w.width > 101.9 && w.x + w.width < 106.3, 'the lettering window ends in the gap before the stripes');
  assert.equal(f.x, w.x + w.width, 'the fin window starts where it ends');
  assert.ok(w.x < 0 && w.y < 0 && f.y < 0 && w.y + w.height > 28.2 && f.y + f.height > 28.2 && f.x + f.width > 150.0004, 'together they hold the whole drawing');
  // never a light box: a rectangle exists only as the edge of a window, nothing fills the ground
  const rects = (svg.match(/<rect\b/g) || []).length;
  const clipRects = [...svg.matchAll(/<clipPath\b[^>]*>([\s\S]*?)<\/clipPath>/g)].reduce((n, m) => n + (m[1].match(/<rect\b/g) || []).length, 0);
  assert.equal(rects, clipRects, 'no rectangle is drawn: each one is a clip window');
  assert.doesNotMatch(svg, /<(?:circle|ellipse|polygon|line|polyline)\b|style=|background|<svg\b[^>]*\bfill=/i, 'nothing else drawn and no ground set');
});

test('the note keeps to the checked facts, and says why the caption prints no registration and no fleet number', () => {
  const note = flat(NOTE);
  // the picture, and why it is made so
  assert.match(note, /ON THE GROUND on an apron: the right side on top, Canadien Pacifique with the nose to the right, and the left side below, Canadian Pacific with the nose to the left/, 'what the picture shows');
  assert.match(note, /on the ground, unlike the flying cards, and both sides because the titles are bilingual, as the boards are/, 'and why');
  // the livery
  assert.match(note, /announced to its staff on 17 December 1985 and the name was in use from January 1986/, 'the rename');
  assert.match(note, /first appeared on DC-10-30 C-FCRE, rolled out on 12 January 1986, and was designed by West Graphika of Vancouver/, 'the first aeroplane in it, and its designer');
  assert.match(note, /a navy fin whose mark has five stripes, for the five continents the airline flew to/, 'the fin mark');
  assert.match(note, /English on the left side and French on the right/, 'the titles, side by side');
  // the years
  assert.match(note, /from its first delivery, CF-CPB, fleet 701, a 737-217, in October 1968/, 'the first year');
  assert.match(note, /to the move of the fleet to Canadian Airlines International in April 1987/, 'and the last');
  // the aeroplane painted
  assert.match(note, /They belong to a Boeing 737-275 Advanced, c\/n 22087, delivered new to Pacific Western Airlines on 20 June 1980 as its fleet 750/, 'whose registration and fleet number are painted');
  assert.match(note, /That aeroplane never wore these colours: Pacific Western was a separate airline, a rival, until it bought Canadian Pacific in 1987/, 'and why it never wore them');
  assert.match(note, /So the caption prints neither the registration nor the fleet number/, 'what follows from it');
  assert.match(note, /A documented pairing in this livery is C-GCPN, fleet 709, a 737-217 Advanced, photographed in the full scheme taxiing at Los Angeles on 12 October 1986/, 'and a documented pairing');
  // the mark
  assert.match(note, /THE MARK is the 1986 mark of Canadian Pacific Air Lines, supplied as its own drawing on 2026-12-18 \(taken from a collection of logos\) and filed at \/logos\/past\/canadian-pacific\/canadian-pacific-1986\.svg/, 'the mark, supplied');
  assert.match(note, /Its shapes and its two colours are as supplied, and it carried no metadata\. Only its frame changed/, 'as supplied, but for its frame');
  assert.match(note, /No free copy of the mark exists/, 'and why it had to be supplied');
  assert.match(note, /The supplied file is the drawing of the non-free upload on the English Wikipedia \(File:Canadian_Pacific_Air_Lines\.svg/, 'where the supplied drawing comes from');
  assert.match(note, /Nothing is traced, typeset or invented for it here; the dark form below is the one recolouring/, 'what is done here');
  // the note once said nothing was downloaded or recoloured for the mark, while the file is the
  // Wikipedia drawing and the dark form recolours it: that sentence must not come back
  assert.doesNotMatch(note, /nothing is downloaded|downloaded, traced|recoloured or invented/i, 'no claim that nothing was downloaded or recoloured');
  assert.match(note, /It is drawn on the paper of the card, a light ground, as every past mark is: its navy lettering would vanish on a dark one/, 'its ground');
  assert.match(note, /canadian-pacific-1986-dark\.svg: the lettering white, the stripes silver as on the navy fin of the aeroplane, the triangle red as supplied, and nothing behind them\. Nothing draws that one today/, 'and the dark-ground form');
  // the picture
  assert.match(note, /made into a JPEG of 2272 x 1524, the width most card pictures share, at quality 85 \(Pillow, LANCZOS\): 329,656 bytes, JFIF only, no metadata/, 'the picture as made');
  assert.match(note, /THE SHAPE, measured roughly on the JPEG by the house method[\s\S]*It is left as supplied: the picture is a whole scene/, 'the shape is measured and recorded, and left as supplied');
  assert.match(note, /Nothing is cropped or recoloured/, 'never cropped or recoloured');
  // the place
  assert.match(note, /AFTER THE 1980 DC-9 AND BEFORE THE DREAM LIVERY 747, ON PURPOSE/, 'where it sits');
  assert.match(note, /The deck rule that no two cards of one type come side by side forbids it/, 'and why not where it was first asked for');
  assert.doesNotMatch(NOTE, /['"’`]/, 'no quote marks and no apostrophes in the note');
});

// ── the words ──────────────────────────────────────────────────────────────

const CAPTION = {
  en: 'Boeing 737-200 · 1968–1987 · 1986 livery',
  fr: 'Boeing 737-200 · 1968–1987 · livrée de 1986',
  es: 'Boeing 737-200 · 1968–1987 · librea de 1986',
  de: 'Boeing 737-200 · 1968–1987 · Lackierung von 1986',
  it: 'Boeing 737-200 · 1968–1987 · livrea del 1986',
  pt: 'Boeing 737-200 · 1968–1987 · pintura de 1986',
  ja: 'ボーイング737-200 · 1968–1987 · 1986年塗装',
  zh: '波音737-200 · 1968–1987 · 1986年涂装',
  ar: 'بوينغ 737-200 · 1968–1987 · طلاء 1986'
};
const ARCHIVE_HEADING = { en: 'From the archive', fr: 'Depuis les archives', es: 'Del archivo', de: 'Aus dem Archiv', it: 'Dall’archivio',
                          pt: 'Do arquivo', ja: 'アーカイブより', zh: '档案回顾', ar: 'من الأرشيف' };

test('the caption: Boeing 737-200 · 1968–1987 · 1986 livery, the line of the Canadian 737 in nine languages', () => {
  assert.deepEqual(Object.keys(CAPTION).sort(), STORE.LANGS.slice().sort(), 'all nine board languages');
  const e = STORE.entry('heritage:' + KEY), cdn = STORE.entry('heritage:canadian-airlines-737');
  assert.ok(e, 'the caption is in the store');
  assert.equal(e.en, ENGLISH);
  assert.match(SRC, /'732':'Boeing 737-200'/, 'the type as the boards name it (IATA_AIRCRAFT, 732)');
  const seen = new Set();
  for (const l of STORE.LANGS) {
    const cap = e[l];
    assert.equal(cap, CAPTION[l], 'the line, in ' + l);
    assert.equal(STORE.bs('heritage:' + KEY, l), CAPTION[l], 'as the store gives it, in ' + l);
    const parts = cap.split(' · '), was = cdn[l].split(' · ');
    assert.equal(parts.length, 3, 'type · years · livery, in ' + l);
    // the same characters as the Canadian 737 line, the middle dots and the dash of the years included
    assert.equal(parts[0], was[0], 'the type as the Canadian 737 names it, in ' + l);
    assert.equal(parts[1], was[1].replace('1987–2001', '1968–1987'), 'the years of the type with the airline, in ' + l);
    assert.equal(parts[2], was[2].replace('1987', '1986'), 'the 1986 livery in the words of the Canadian 737, in ' + l);
    assert.deepEqual(cap.match(/\b(19|20)\d\d\b/g), ['1968', '1987', '1986'], 'the years of the type and the livery year, nothing else: not 1985, not 1980, in ' + l);
    assert.doesNotMatch(cap, /GMPW|GCPN|CF-CPB|\b750\b|\b709\b|22087|275|Pacific|Pacifique|Canadian|CP Air|カナディアン|加拿大|كنديان/, 'no registration, no fleet number, no model number and no airline in the line, in ' + l);
    assert.doesNotMatch(cap, /what-if|et si|y si|e se|Fiktion|もしも|假想|ماذا لو/i, 'nothing of the what-if, in ' + l);
    if (l !== 'en') assert.doesNotMatch(cap, /livery/, 'in its own words, not the English one, in ' + l);
    seen.add(cap);
  }
  assert.equal(seen.size, STORE.LANGS.length, 'nine different lines: none left in another language');
});

// ── where it runs, and how it is drawn ─────────────────────────────────────

const AC_ROWS = [
  { flight: 'AC870', airline: 'AC' },
  { flight: 'AC1983', airline: 'AC', _opCode: 'RV' },
  { flight: 'QK8790', airline: 'QK' },
  { flight: 'ACA659', airline: 'ACA' }
];

test('it runs on Air Canada pages at Canadian airports, once a turn of the deck, and nowhere else', () => {
  const b = board();
  for (const [ia, n] of [['YHZ', 22], ['YQM', 22], ['YYZ', 22], ['YUL', 22], ['YVR', 19], ['YYC', 19], ['YEG', 19]]) {
    for (const row of AC_ROWS) {
      b.at(ia, row);
      assert.ok(b.deck().includes('heritage'), `${row.flight} at ${ia}: the archive slot is there`);
      assert.equal(b.count(n), 1, `${row.flight} at ${ia}: once in a turn of the ${n} cards`);
    }
  }
  assert.ok(b.at('YYC', { flight: '500', airline: 'CDX' }, { heritage: 'CDX' }).find(TURNS), 'the Canadian Airlines demonstration gate is an Air Canada page too');
  for (const ia of ['YYZ', 'YVR']) {
    for (const row of [{ flight: 'UA1234', airline: 'UA' }, { flight: 'WS813', airline: 'WS' }, { flight: 'PD2382', airline: 'PD' }, { flight: '', airline: '' }]) {
      assert.equal(b.at(ia, row).find(TURNS * 2), null, `${row.flight || 'a blank row'} at ${ia} never draws it`);
    }
  }
  for (const ia of ['ZRH', 'LHR', 'NRT', 'LAX']) assert.equal(b.at(ia, AC_ROWS[0]).find(TURNS), null, `an Air Canada gate at ${ia} draws nothing of it`);
});

test('the card as drawn, in every language: the picture in a frame of its proportions in place of the sky, the 1986 mark, From the archive', () => {
  const b = board();
  const html = b.at('YVR', AC_ROWS[0]).find(TURNS);
  assert.ok(html, 'an Air Canada gate at Vancouver comes to it');
  assert.ok(html.startsWith('<div class="hcard-wrap"><div class="hcard-poster" aria-hidden="true" style="--hcard-poster-ar:2272 / 1524">'
    + '<img class="hcard-poster-img" src="/aircraft/heritage/canadian-pacific-737.jpg" alt=""'
    + ' onerror="this.closest(\'.hcard-wrap\').classList.add(\'hcard-noplane\');this.parentNode.remove();"></div><div class="hcard-kicker">'),
  'the picture first, in a frame that carries its proportions, with an empty alt and the fallback of the aeroplane');
  assert.doesNotMatch(html, /hcard-sky|hcard-plane|hcard-skyclip|hcard-stage|gate-sky-shelf|\/aircraft\/heritage\/canadian-pacific-737\.png/, 'no sky, no clip and no aeroplane picture asked for');
  assert.match(html, /<div class="hcard-kicker"><span class="bs-h" lang="en">From the archive<\/span> &nbsp;\|&nbsp; <span class="bs-h" lang="fr">Depuis les archives<\/span><\/div>/, 'the archive heading');
  assert.ok(html.includes('<div class="hcard-plate"><img class="hcard-mark" src="/logos/past/canadian-pacific/canadian-pacific-1986.svg" alt="Canadian Pacific"></div>'), 'the 1986 mark, named for anything that cannot draw it');
  assert.match(html, /<div class="hcard-line"><span class="bs-h" lang="en">Boeing 737-200 · 1968⁠–⁠1987 · 1986 livery<\/span><\/div>/, 'the English line, the year range kept whole');
  assert.match(html, /<div class="hcard-line hcard-line-2"><span class="bs-h" lang="fr">Boeing 737-200 · 1968⁠–⁠1987 · livrée de 1986<\/span><\/div>/, 'and the French line');
  assert.doesNotMatch(html, /hcard-credit"|hcard-credited|hcard-endorse/, 'no credit line and no endorsement');
  assert.doesNotMatch(kicker(html) + ' ' + lineWords(html), /GMPW|\b750\b/, 'no registration and no fleet number in the words on the card');
  const yul = b.at('YUL', AC_ROWS[0]).find(TURNS);
  assert.match(yul, /<div class="hcard-kicker"><span class="bs-h" lang="fr">Depuis les archives<\/span>/, 'Montréal leads in French');
  assert.match(yul, /<div class="hcard-line"><span class="bs-h" lang="fr">Boeing 737-200 · 1968⁠–⁠1987 · livrée de 1986<\/span>/, 'the caption too');
  for (const l of STORE.LANGS) {
    const h = b.at('YEG', AC_ROWS[0], { langs: l === 'en' ? ['en', 'fr'] : [l, 'en'] }).find(TURNS);
    assert.ok(h, 'drawn in ' + l);
    const line = CAPTION[l].replace(/(\d)–(\d)/g, '$1⁠–⁠$2');
    assert.ok(h.includes('lang="' + l + '"' + (l === 'ar' ? ' dir="rtl"' : '') + '>' + line + '</span>'), 'the ' + l + ' line: ' + line);
    assert.ok(kicker(h).includes(ARCHIVE_HEADING[l]), 'under ' + ARCHIVE_HEADING[l]);
    assert.doesNotMatch(h.replace(/ onerror="[^"]*"/, ''), /[{}]/, 'no placeholder left, in ' + l);
  }
});

// ── the frame takes the proportions of its picture ─────────────────────────

test('the frame carries the proportions the record gives, made numbers, and nothing for a size that is not one', () => {
  // A set of poster cards at one airport, each with its own posterSize as written in a record; the
  // gate draws them in turn, and the opening tag of each frame is read back. Each is filed under the
  // key of this card, whose caption the store has, and told apart by its picture.
  const CASES = [
    ['[2272, 1524]', ' style="--hcard-poster-ar:2272 / 1524"'],
    ["['2272', '1524']", ' style="--hcard-poster-ar:2272 / 1524"'],
    ['[1000.5, 200]', ' style="--hcard-poster-ar:1000.5 / 200"'],
    ['undefined', ''],
    ['null', ''],
    ['[]', ''],
    ['[2272]', ''],
    ['[0, 1524]', ''],
    ['[2272, 0]', ''],
    ['[-2272, 1524]', ''],
    ['[NaN, 1524]', ''],
    ['[Infinity, 1524]', ''],
    ["['wide', 1524]", ''],
    ["['1\" onload=\"x', 1524]", ''],
    ["'2272 / 1524'", ''],
    ['{ 0: 2272, 1: 1524 }', '']
  ];
  const set = 'var HERITAGE_MARKS = [\n' + CASES.map(([size], i) =>
    "  { key: '" + KEY + "', file: '/m.svg', name: 'M', poster: '/p" + i + ".jpg', posterSize: " + size + ", airports: ['YHZ'] }").join(',\n') + '\n];';
  const b = board(set).at('YHZ', AC_ROWS[0]);
  CASES.forEach(([size, want], i) => {
    const html = b.draw();
    assert.ok(html.includes('src="/p' + i + '.jpg"'), 'the cards come in turn (' + i + ')');
    const tag = /<div class="hcard-poster"[^>]*>/.exec(html)[0];
    assert.equal(tag, '<div class="hcard-poster" aria-hidden="true"' + want + '>', 'posterSize ' + size + ': ' + (want || 'nothing written'));
  });
  // a size on a card that names no poster draws the sky, as every other card
  const sky = board("var HERITAGE_MARKS = [{ key: '" + KEY + "', file: '/m.svg', name: 'M', posterSize: [2272, 1524], airports: ['YHZ'] }];").at('YHZ', AC_ROWS[0]).draw();
  assert.match(sky, /^<div class="hcard-wrap"><div class="hcard-sky" /, 'no poster, no frame: the sky');
  assert.doesNotMatch(sky, /hcard-poster/, 'and nothing of a frame');
  // the shipping set: this card carries its size, the timetable card keeps the default
  const sizes = MARKS.filter((m) => m.poster).map((m) => [m.key, m.posterSize]);
  assert.deepEqual(sizes, [['air-nova-timetable-1987', undefined], [KEY, SIZE]], 'the two poster cards: the timetable with the default, this card with its size');
  // the renderer is the only writer of the property, and the frame rule the only reader, with the cover as its default
  const code = SRC.split('\n').filter((l) => l.includes('--hcard-poster-ar') && !/^\s*\/\//.test(l));
  assert.deepEqual(code.map((l) => l.trim()), ["? ' style=\"--hcard-poster-ar:' + _pW + ' / ' + _pH + '\"'"], 'one line of fids-core.js writes it, outside the notes');
  assert.ok(lift('_renderHeritageCard').includes(code[0].trim()), 'and that line is in the renderer, writing W / H from the numbers it made');
  const frame = new RegExp('\\n(html body(?::not\\(#_\\))+) \\.hcard-wrap \\.hcard-poster \\{([^}]*)\\}').exec(CSS);
  assert.ok(frame, 'the frame rule');
  assert.ok(frame[2].includes('aspect-ratio: var(--hcard-poster-ar, 2272 / 1719) !important'), 'the frame reads it, the cover of the timetable its default');
  assert.doesNotMatch(CSS.replace(/\/\*[\s\S]*?\*\//g, ''), /--hcard-poster-ar\s*:/, 'no rule of the stylesheet sets it: only the frame of a card that gives its size');
});

// ── its place in the deck ──────────────────────────────────────────────────

// Every card of the Air Canada set by its Air Canada livery and its type, as tests/heritage-727-87-card.test.js has them.
const LIVERY = {
  'air-canada-747-305-80': 1980, 'air-canada-767': 1980, 'air-canada-caps': 1980, 'air-canada-dc8-80': 1980, 'air-canada-727-80': 1980,
  'air-canada': 1987, 'air-canada-l1011-87': 1987, 'air-canada-767-87': 1987, 'air-canada-727-87': 1987, 'air-canada-a320-87': 1987,
  'air-canada-dc9-93': 1993, 'air-canada-747-305-93': 1993, 'air-canada-l1011-93': 1993,
  'air-canada-747-305-2017': 2017, 'air-canada-dc9-2017': 2017, 'air-canada-a350-1000': 2017,
  'air-canada-dc8': 1965
};
const TYPE = {
  'air-canada': 'DC-9', 'air-canada-caps': 'DC-9', 'air-canada-dc9-93': 'DC-9', 'air-canada-dc9-2017': 'DC-9',
  'air-canada-747-305-80': '747', 'air-canada-747-305-2017': '747', 'air-canada-747-305-93': '747',
  'air-canada-dc8': 'DC-8', 'air-canada-dc8-80': 'DC-8', 'air-canada-767': '767', 'air-canada-767-87': '767',
  'air-canada-l1011-87': 'L-1011', 'air-canada-l1011-93': 'L-1011', 'air-canada-a350-1000': 'A350', 'canadian-airlines': 'DC-10',
  'air-canada-727-80': '727', 'air-canada-727-87': '727', 'canadian-airlines-737': '737', [KEY]: '737', 'air-canada-a320-87': 'A320'
};
// the card that came after this one, on 2026-12-26: the questions about where this card could go are
// asked of the deck as it was without it
const LATER = ['air-canada-a320-87'];
const FIN305 = ['air-canada-747-305-80', 'air-canada-747-305-2017', 'air-canada-747-305-93'];
const WIDE = new Set(['canadian-airlines', 'air-canada-767', 'air-canada-767-87', 'air-canada-l1011-87', 'air-canada-l1011-93', 'air-canada-a350-1000', ...FIN305]);
const DC9 = ['air-canada', 'air-canada-caps', 'air-canada-dc9-93'];
const poolOf = (order, ia) => order.filter((k) => { const mk = byKey[k]; return !mk.gates && (mk.airports === '*CA' || (Array.isArray(mk.airports) && mk.airports.includes(ia))); });
const ring = (pool) => pool.map((k, i) => [k, pool[(i + 1) % pool.length]]);
const dist = (pool, a, b) => { const gap = Math.abs(pool.indexOf(a) - pool.indexOf(b)); return Math.min(gap, pool.length - gap); };
// how many cards after a the board shows b, the wrap included
const ahead = (pool, a, b) => (pool.indexOf(b) - pool.indexOf(a) + pool.length) % pool.length;
const gaps = (pool) => { const at = FIN305.map((k) => pool.indexOf(k)).sort((x, y) => x - y); return [at[1] - at[0], at[2] - at[1], pool.length - at[2] + at[0]]; };
const widePairs = (pool) => ring(pool).filter(([a, b]) => WIDE.has(a) && WIDE.has(b)).map(([a, b]) => a + ' then ' + b);
const typePairs = (pool) => ring(pool).filter(([a, b]) => TYPE[a] && TYPE[a] === TYPE[b]).map(([a, b]) => a + ' then ' + b);
// every spacing rule of the deck, in one pool, as tests/heritage-727-87-card.test.js holds them
const keepsRules = (pool) => {
  const n = pool.length, g = gaps(pool), w = pool.filter((k) => WIDE.has(k)).length, c = pool.indexOf('canadian-airlines');
  return ring(pool).every(([a, b]) => !(LIVERY[a] && LIVERY[a] === LIVERY[b]) && !(TYPE[a] && TYPE[a] === TYPE[b]))
    && Math.max(...g) - Math.min(...g) <= 1 && widePairs(pool).length === Math.max(0, 2 * w - n)
    && ![pool[(c + n - 1) % n], pool[(c + 1) % n]].some((k) => FIN305.includes(k))
    && DC9.every((k) => dist(pool, 'air-canada-dc9-2017', k) >= 3) && dist(pool, 'air-canada-dc8', 'air-canada-dc8-80') >= 7;
};

test('its place: after the 1980 DC-9 and before the Dream livery 747, ahead of the Canadian 737, and the deck rules hold', () => {
  const keys = MARKS.map((k) => k.key);
  assert.equal(keys.indexOf(KEY), keys.indexOf('air-canada-caps') + 1, 'straight after the 1980 DC-9');
  assert.equal(keys.indexOf(KEY) + 1, keys.indexOf('air-canada-747-305-2017'), 'before the Dream livery 747');
  // since the 1987 A320 (2026-12-26, LATER); twenty-two and nineteen before it, 8, 7 and 7 and 7, 6 and 6
  for (const [ia, n, spread, beside, toCdn] of [
    ['YHZ', 23, [8, 8, 7], ['air-canada-caps', 'air-canada-747-305-2017'], 3],
    ['YVR', 20, [7, 7, 6], ['air-canada-caps', 'air-canada-747-305-2017'], 2]
  ]) {
    const pool = poolOf(keys, ia);
    assert.equal(pool.length, n, ia + ': ' + n + ' cards');
    const at = pool.indexOf(KEY);
    assert.deepEqual([pool[(at + n - 1) % n], pool[(at + 1) % n]], beside, ia + ': its neighbours');
    assert.equal(ahead(pool, KEY, 'canadian-airlines-737'), toCdn, ia + ': the 1986 card comes ' + toCdn + ' cards before the 1987 Canadian 737');
    assert.equal(pool.filter((k) => WIDE.has(k)).length, 9, ia + ': nine widebodies, the DC-10 counted (the 737s are not)');
    assert.deepEqual(widePairs(pool), [], ia + ': no widebody pair');
    assert.deepEqual(typePairs(pool), [], ia + ': no two cards of one type side by side, the two 737s included');
    assert.deepEqual(gaps(pool), spread, ia + ': the three cards of fin 305, as even as ' + n + ' cards allow');
    assert.ok(keepsRules(pool), 'every rule of the deck at ' + ia);
  }
});

test('why there: straight before the Canadian 737, the place first asked for, two 737s meet; the nearest places that keep the rules are two away', () => {
  // The deck as it was before this card (the card that came after it, LATER, not in it), with this card
  // tried in every place, both pools checked.
  const without = MARKS.map((k) => k.key).filter((k) => k !== KEY && !LATER.includes(k));
  const order = (i) => without.slice(0, i).concat(KEY, without.slice(i));
  const asked = without.indexOf('canadian-airlines-737');
  // straight before the Canadian 737: two 737-200s back to back in both pools
  for (const ia of ['YHZ', 'YVR']) assert.deepEqual(typePairs(poolOf(order(asked), ia)), [KEY + ' then canadian-airlines-737'], 'the place asked for, at ' + ia);
  // a place nearer: before Air Nova they meet where Air Nova is not in the pool; after the Canadian 737, in both
  assert.equal(without[asked - 1], 'air-nova', 'Air Nova comes straight before the Canadian 737');
  assert.ok(keepsRules(poolOf(order(asked - 1), 'YHZ')), 'before Air Nova the Atlantic pool keeps the rules');
  assert.deepEqual(typePairs(poolOf(order(asked - 1), 'YVR')), [KEY + ' then canadian-airlines-737'], 'but at every other Canadian airport the two 737s meet');
  for (const ia of ['YHZ', 'YVR']) assert.deepEqual(typePairs(poolOf(order(asked + 1), ia)), ['canadian-airlines-737 then ' + KEY], 'after the Canadian 737, at ' + ia);
  // the places that keep every rule in both pools, by how far each is from the place asked for
  const fits = [];
  for (let i = 0; i <= without.length; i++) {
    if (keepsRules(poolOf(order(i), 'YHZ')) && keepsRules(poolOf(order(i), 'YVR'))) fits.push(i);
  }
  const near = Math.min(...fits.map((i) => Math.abs(i - asked)));
  assert.equal(near, 2, 'the nearest places that keep every rule are two places from the one asked for');
  assert.deepEqual(fits.filter((i) => Math.abs(i - asked) === near).map((i) => without[i - 1] + ' | ' + without[i]),
    ['air-canada-caps | air-canada-747-305-2017', 'air-canada-l1011-87 | air-canada-dc9-93'], 'one on either side');
  // of the two, the one before keeps the 1986 card ahead of the 1987 one in both pools; the one after puts it behind
  for (const ia of ['YHZ', 'YVR']) {
    const here = poolOf(order(asked - 2), ia), there = poolOf(order(asked + 2), ia);
    assert.ok(ahead(here, KEY, 'canadian-airlines-737') < here.length / 2, 'here the 1986 card comes before the 1987 one at ' + ia);
    assert.equal(ahead(there, 'canadian-airlines-737', KEY), 2, 'after the 1987 TriStar it would come two cards after it at ' + ia);
  }
  assert.deepEqual(MARKS.map((k) => k.key).filter((k) => !LATER.includes(k)), order(asked - 2), 'and that is where it is');
  assert.match(flat(NOTE), /The nearest places that keep every rule are two places away on either side: here, and straight after the 1987 TriStar\. Here keeps the 1986 card ahead of the 1987 one/, 'the note says so');
});

// ── the picture ────────────────────────────────────────────────────────────

// The segments of a JPEG up to its first scan, with the frame header read.
function jpegOf(buf) {
  assert.equal(buf.readUInt16BE(0), 0xFFD8, 'a JPEG');
  const segs = [];
  let p = 2, frame = null;
  while (p < buf.length) {
    assert.equal(buf[p], 0xFF, 'a marker at ' + p);
    const m = buf[p + 1], len = buf.readUInt16BE(p + 2);
    segs.push({ m, data: buf.subarray(p + 4, p + 2 + len) });
    if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC) frame = { m, w: buf.readUInt16BE(p + 7), h: buf.readUInt16BE(p + 5), parts: buf[p + 9] };
    if (m === 0xDA) break;
    p += 2 + len;
  }
  return { segs, frame };
}

test('the picture: a JPEG of 2272 x 1524, JFIF and nothing else, at the proportions of the supplied picture, of card size', () => {
  const file = onDisk(POSTER);
  assert.ok(fs.existsSync(file), POSTER + ' is on disk');
  const buf = fs.readFileSync(file);
  const { segs, frame } = jpegOf(buf);
  assert.deepEqual([frame.w, frame.h], SIZE, 'the 2272 px of the other card pictures, and the size its record gives');
  assert.equal(frame.m, 0xC0, 'baseline');
  assert.equal(frame.parts, 3, 'colour, no alpha: the picture is opaque');
  assert.ok(Math.abs(frame.w / frame.h - 5056 / 3392) < 0.002, 'at the proportions of the supplied 5056 x 3392: never stretched or cropped');
  const app = segs.filter((s) => s.m >= 0xE0 && s.m <= 0xEF);
  assert.equal(app.length, 1, 'one application segment');
  assert.equal(app[0].m, 0xE0, 'APP0');
  assert.equal(app[0].data.toString('latin1', 0, 5), 'JFIF\0', 'JFIF');
  assert.ok(!segs.some((s) => s.m === 0xFE), 'no comment');
  for (const what of ['Exif', 'http://ns.adobe.com/xap', 'ICC_PROFILE', 'Photoshop']) assert.equal(buf.indexOf(what, 0, 'latin1'), -1, 'no ' + what + ': no metadata');
  assert.equal(buf.readUInt16BE(buf.length - 2), 0xFFD9, 'whole, to its end');
  assert.equal(buf.length, 329656, 'the bytes the note gives');
  assert.ok(buf.length > 100000 && buf.length < 2 * 1024 * 1024, 'a picture of card size (' + buf.length + ' bytes), not the 18.7 MB supplied');
});

test('the picture is in the build: under the folder the deploy serves, nothing keeping it out', () => {
  const wr = fs.readFileSync(path.join(ROOT, 'wrangler.jsonc'), 'utf8');
  assert.match(wr, /"assets":\s*\{[\s\S]*?"directory":\s*"fids-current"/, 'the deploy serves fids-current as its static assets');
  const ignore = path.join(ROOT, 'fids-current', '.assetsignore');
  if (fs.existsSync(ignore)) {
    const pats = fs.readFileSync(ignore, 'utf8').split('\n').map((s) => s.trim()).filter((s) => s && !s.startsWith('#'));
    assert.ok(!pats.some((p) => /aircraft|heritage|\*\.jpe?g/.test(p)), 'and nothing keeps it out of the deploy');
  }
});
