'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// FROM THE ARCHIVE — the Air Nova timetable in effect 26 April 1987.
//
// A retro item, like the past logos: a picture of the timetable cover, shown
// in the window of the archive card where the other cards fly an aeroplane
// through the gate sky. The cover sets the AirNova mark at its head and the
// AIR CANADA / LIAISON • CONNECTOR lockup at its foot, so the card carries
// that pair, From the archive over it, and a caption with the date the cover
// prints, in nine languages. The cover is a recreation of the period
// timetable made for this archive by its supplier.
//
// THE POSTER. A record that names a poster gets a framed picture in place of
// the sky (no aeroplane, no sky clip), with an empty alt, and an onerror that
// marks the card and takes the frame away, as the aeroplane does. Every other
// card is drawn as before: the sky markup is the same text.
//
// THE DECK. It runs at the twelve airports of Air Nova, on Air Canada pages,
// straight after the 1980 747, seven cards from the Air Nova card. With the
// Canadian 737 (tests/heritage-canadian-737-card.test.js) the Atlantic pool
// is twenty-one cards, fin 305 7, 7 and 7 apart, no widebody pair.
// 2026-11-29 — then the Canadian Pacific 737 of 1986, a second poster card
// (tests/heritage-canadian-pacific-737-card.test.js), came in between this
// card and Air Nova, after the 1980 DC-9: the Atlantic pool is twenty-two
// cards, this card eight from Air Nova, fin 305 8, 7 and 7 apart. Where this
// card could go is asked of the deck as it was before that card (LATER).
// 2026-12-26 — then the 1987 A320 (tests/heritage-a320-87-card.test.js) came
// in between the 1993 DC-9 and the A350-1000: the Atlantic pool is
// twenty-three cards, this card still eight from Air Nova, fin 305 8, 8 and 7
// apart. It is in LATER too.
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

const KEY = 'air-nova-timetable-1987';
const POSTER = '/logos/advertisements/retro-airlines/air-nova-timetable-1987.jpg';
const MARK = '/logos/past/air-nova/air-nova-1986.svg';
const LOCKUP = '/logos/past/air-canada/air-canada-connector.svg';
const ATLANTIC = ['YHZ', 'YYT', 'YQM', 'YSJ', 'YFC', 'YYG', 'YQY', 'YQX', 'YDF', 'YUL', 'YOW', 'YYZ'];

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
// fids-core.js, as the other card tests run them. AP is empty, so a Canadian
// airport is one whose code starts with Y, as on the board.
function board() {
  const win = {};
  const langs = ['en', 'fr'];
  let heritage = '';
  const doc = { documentElement: { classList: { contains: () => false } } };
  const names = ['_heritageIsCanadian', '_heritageIsAirCanada', '_heritageOnAirCanadaGate',
                 '_heritagePick', '_renderHeritageCard', '_buildGateAdSlideList', 'frFirstAirport'];
  const fam = /var HERITAGE_AC_FAMILY = \{[^}]*\};/.exec(SRC)[0];
  const demo = /var HERITAGE_AC_DEMO = \{[^}]*\};/.exec(SRC)[0];
  const fns = new Function('AP', 'window', 'document', 'getGateAds', '_welcomeCardData', 'BoardStrings', 'langs', '_heritageCode',
    MARKS_SRC + '\n' + fam + '\n' + demo + '\n' + names.map(lift).join('\n')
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

// ── the record ─────────────────────────────────────────────────────────────

test('the card: the Air Nova timetable of 1987, a poster under the pair the cover sets', () => {
  const m = byKey[KEY];
  assert.ok(m, 'the card is in the deck');
  assert.equal(m.name, 'Air Nova');
  assert.equal(m.file, MARK, 'the 1986 AirNova mark, the head of the cover');
  assert.equal(m.endorsement, LOCKUP, 'the Connector lockup, the foot of the cover');
  assert.equal(m.endorsementName, 'Air Canada Connector', 'named for anything that cannot draw it');
  assert.equal(m.poster, POSTER, 'the picture of the cover, from the retro folder');
  assert.deepEqual(m.airports, ATLANTIC, 'the twelve airports of Air Nova, written out');
  assert.deepEqual(m.airports, byKey['air-nova'].airports, 'the list of the Air Nova card');
  for (const f of ['aircraft', 'heading', 'type', 'credit', 'gates']) assert.equal(m[f], undefined, 'no ' + f);
  assert.equal(m.posterSize, undefined, 'no posterSize: the frame keeps the default of the stylesheet, the proportions of this cover');
  assert.deepEqual([m.file, m.endorsement], [byKey['air-nova'].file, byKey['air-nova'].endorsement], 'the pair of the Air Nova card');
  for (const f of [m.file, m.endorsement, m.poster]) assert.ok(fs.existsSync(path.join(ROOT, 'fids-current', f.replace(/^\//, ''))), f + ' is on disk');
  // a record the tests can read: literals only
  assert.doesNotMatch(NOTE + MARKS_SRC.slice(MARKS_SRC.indexOf("key: '" + KEY + "'"), MARKS_SRC.indexOf('\n  },', MARKS_SRC.indexOf("key: '" + KEY + "'"))), /\bfunction\b|=>/, 'pure literals');
});

test('the note: a recreation made for this archive by its supplier, and the date printed on the cover', () => {
  const note = flat(NOTE);
  assert.match(note, /The cover is a recreation of the period timetable, made for this archive by its supplier/, 'what the cover is');
  assert.match(note, /The date in the caption is the one printed on the cover \(EFFECTIVE \/ EN VIGUEUR LE 26 APRIL \/ AVRIL 1987\)/, 'where the date comes from');
  assert.match(note, /Straight after the 1980 747 on purpose, the farthest it can sit from the Air Nova card/, 'where it sits, and why');
  assert.doesNotMatch(NOTE, /['"’`]/, 'no quote marks and no apostrophes in the note');
});

// ── the words ──────────────────────────────────────────────────────────────

const CAPTION = {
  en: 'Timetable · in effect 26 April 1987',
  fr: 'Horaire · en vigueur le 26 avril 1987',
  es: 'Horario · vigente desde el 26 de abril de 1987',
  de: 'Flugplan · gültig ab 26. April 1987',
  it: 'Orario · in vigore dal 26 aprile 1987',
  pt: 'Horário · em vigor a partir de 26 de abril de 1987',
  ja: '時刻表 · 1987年4月26日発効',
  zh: '时刻表 · 1987年4月26日起生效',
  ar: 'جدول الرحلات · ساري المفعول من 26 أبريل 1987'
};
const ARCHIVE_HEADING = { en: 'From the archive', fr: 'Depuis les archives', es: 'Del archivo', de: 'Aus dem Archiv', it: 'Dall’archivio',
                          pt: 'Do arquivo', ja: 'アーカイブより', zh: '档案回顾', ar: 'من الأرشيف' };

test('the caption: the timetable and the date it was in effect, in nine languages', () => {
  assert.deepEqual(Object.keys(CAPTION).sort(), STORE.LANGS.slice().sort(), 'all nine board languages');
  const e = STORE.entry('heritage:' + KEY);
  assert.ok(e, 'the caption is in the store');
  const seen = new Set();
  for (const l of STORE.LANGS) {
    assert.equal(e[l], CAPTION[l], 'the line, in ' + l);
    assert.equal(STORE.bs('heritage:' + KEY, l), CAPTION[l], 'as the store gives it, in ' + l);
    assert.equal(e[l].split(' · ').length, 2, 'what it is · when it was in effect, in ' + l);
    assert.deepEqual(e[l].match(/\d+/g).filter((d) => d.length === 4), ['1987'], 'the year on the cover and no other, in ' + l);
    assert.ok(e[l].includes('26'), 'the day on the cover, in ' + l);
    assert.doesNotMatch(e[l], /\d–\d|Dash|Boeing|Air Nova|Air Canada|エア|加航|إير/, 'no years of service, no aeroplane and no airline, in ' + l);
    if (l !== 'en') assert.doesNotMatch(e[l], /Timetable|effect/, 'in its own words, not the English ones, in ' + l);
    seen.add(e[l]);
  }
  assert.equal(seen.size, STORE.LANGS.length, 'nine different lines: none left in another language');
  assert.equal(CAPTION.fr.split(' · ')[0], 'Horaire', 'the French is the cover: TIMETABLE • HORAIRE');
  assert.notEqual(CAPTION.ja, CAPTION.zh, 'the Japanese and the Chinese are their own');
  assert.equal(new Set([CAPTION.es, CAPTION.it, CAPTION.pt]).size, 3, 'and the Spanish, Italian and Portuguese');
});

// ── how it is drawn ────────────────────────────────────────────────────────

const AC_ROWS = [
  { flight: 'AC870', airline: 'AC' },
  { flight: 'AC1983', airline: 'AC', _opCode: 'RV' },
  { flight: 'QK8790', airline: 'QK' },
  { flight: 'ACA659', airline: 'ACA' }
];

test('the card as drawn: the cover in a frame of its own in place of the sky, the mark over the lockup, From the archive', () => {
  const b = board();
  const html = b.at('YHZ', AC_ROWS[0]).find(TURNS);
  assert.ok(html, 'an Air Canada gate at Halifax comes to it');
  assert.match(html, /^<div class="hcard-wrap"><div class="hcard-poster" aria-hidden="true"><img class="hcard-poster-img" src="\/logos\/advertisements\/retro-airlines\/air-nova-timetable-1987\.jpg" alt="" onerror="this\.closest\('\.hcard-wrap'\)\.classList\.add\('hcard-noplane'\);this\.parentNode\.remove\(\);"><\/div><div class="hcard-kicker">/,
    'the cover first, in its frame, with an empty alt and the fallback of the aeroplane');
  assert.doesNotMatch(html, /hcard-sky|hcard-plane|hcard-skyclip|hcard-stage|\/aircraft\/heritage\/|gate-sky-shelf/, 'no sky, no clip and no aeroplane picture asked for');
  assert.match(html, /<div class="hcard-kicker"><span class="bs-h" lang="en">From the archive<\/span> &nbsp;\|&nbsp; <span class="bs-h" lang="fr">Depuis les archives<\/span><\/div>/, 'the archive heading');
  assert.match(html, /<div class="hcard-plate"><img class="hcard-mark" src="\/logos\/past\/air-nova\/air-nova-1986\.svg" alt="Air Nova"><\/div>/, 'the 1986 mark');
  assert.match(html, /<div class="hcard-endorse"><img src="\/logos\/past\/air-canada\/air-canada-connector\.svg" alt="Air Canada Connector"><\/div>/, 'over the Connector lockup, named as itself');
  assert.match(html, /<div class="hcard-line"><span class="bs-h" lang="en">Timetable · in effect 26 April 1987<\/span><\/div>/, 'the English line');
  assert.match(html, /<div class="hcard-line hcard-line-2"><span class="bs-h" lang="fr">Horaire · en vigueur le 26 avril 1987<\/span><\/div>/, 'and the French line');
  assert.doesNotMatch(html, /hcard-credit"|hcard-credited/, 'no credit line');
  // French first where the board puts French first
  const yul = b.at('YUL', AC_ROWS[0]).find(TURNS);
  assert.match(yul, /<div class="hcard-kicker"><span class="bs-h" lang="fr">Depuis les archives<\/span>/, 'Montréal leads in French');
  assert.match(yul, /<div class="hcard-line"><span class="bs-h" lang="fr">Horaire · en vigueur le 26 avril 1987<\/span>/, 'the caption too');
  for (const l of STORE.LANGS) {
    const h = b.at('YYZ', AC_ROWS[0], { langs: l === 'en' ? ['en', 'fr'] : [l, 'en'] }).find(TURNS);
    assert.ok(h, 'drawn in ' + l);
    assert.ok(h.includes('lang="' + l + '"' + (l === 'ar' ? ' dir="rtl"' : '') + '>' + CAPTION[l] + '</span>'), 'the ' + l + ' line');
    assert.ok(kicker(h).includes(ARCHIVE_HEADING[l]), 'under ' + ARCHIVE_HEADING[l]);
  }
});

test('every other card is drawn as it was: the sky, its clip and its aeroplane, from the same text', () => {
  const body = lift('_renderHeritageCard');
  // the poster branch lives inside the renderer, which the tests lift alone
  // 2026-11-29 — the frame carries the proportions of its picture when the record gives them
  // (posterSize, tests/heritage-canadian-pacific-737-card.test.js); this cover gives none
  assert.match(body, /var scene = mark\.poster\n\s+\? '<div class="hcard-poster" aria-hidden="true"' \+ _pAr \+ '><img class="hcard-poster-img" src="' \+ esc\(mark\.poster\) \+ '" alt=""'/, 'the poster, when the record names one');
  assert.match(body, /\+ scene\n\s+\+ {3}'<div class="hcard-kicker">'/, 'the scene before the kicker');
  assert.match(body, /<div class="hcard-sky" aria-hidden="true" style="--g8-pace:' \+ \(typeof _skyPace === 'function' \? _skyPace\(\) : 1\) \+ '">/, 'the sky opening, as before');
  const b = board();
  b.at('YHZ', AC_ROWS[0]);
  let sky = 0, poster = 0;
  for (let i = 0; i < 23; i++) {
    const html = b.draw();
    if (html.includes('class="hcard-poster"')) { poster++; assert.doesNotMatch(html, /hcard-sky/); }
    else { sky++; assert.match(html, /^<div class="hcard-wrap(?: hcard-credited)?"><div class="hcard-sky" aria-hidden="true" style="--g8-pace:1"><video class="hcard-skyclip" /, 'the sky first, as it always was'); assert.match(html, /<img class="hcard-plane" src="[^"]+" alt=""/, 'and its aeroplane'); }
  }
  // 2026-11-29 — two poster cards since the Canadian Pacific 737 came in: this one and that one
  // 2026-12-26 — and twenty-one with the sky since the 1987 A320
  assert.deepEqual([poster, sky], [2, 21], 'one turn of the Atlantic pool: the two poster cards once each, twenty-one cards with the sky');
});

test('the cover has its own place in the stylesheet: the frame of the sky window, the paper round it, gone with the picture', () => {
  const at = CSS.indexOf('2026-11-29 — A RETRO ITEM IN THE WINDOW OF THE ARCHIVE CARD');
  assert.ok(at > 0, 'the poster block is in the stylesheet');
  assert.ok(at > CSS.indexOf('v23888 — THE ARCHIVE CARD PLAYS A DEPTH RENDER') && at < CSS.indexOf('v23889 — THE BORDERS GO PLAIN ON EVERY AIRLINE'),
    'after the v23888 block and before the v23889 one: inserted where it belongs, never appended at the end');
  const rule = (sel) => {
    const m = new RegExp('\\n(html body(?::not\\(#_\\))+) ' + sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' \\{([^}]*)\\}').exec(CSS);
    assert.ok(m, sel + ' is styled');
    return { ids: (m[1].match(/:not\(#_\)/g) || []).length, body: m[2] };
  };
  const sky = rule('.hcard-wrap .hcard-sky');
  const frame = rule('.hcard-wrap .hcard-poster');
  assert.equal(frame.ids, sky.ids, 'at the weight of the sky rules (' + sky.ids + ' ids)');
  // 2026-11-29 — the proportions are the picture of the card, written on the frame (--hcard-poster-ar),
  // with this cover as the default: a record that gives no size, as this one, keeps 2272 / 1719
  for (const decl of ['display: block !important', 'flex: 0 0 auto !important', 'height: 42% !important', 'aspect-ratio: var(--hcard-poster-ar, 2272 / 1719) !important',
    'width: auto !important', 'max-width: 100% !important', 'margin: 0 auto clamp(10px, min(2vh, 2.2vw), 30px) !important',
    'border-radius: clamp(10px, min(1.6vh, 1.7vw), 22px) !important', 'overflow: hidden !important', 'background: transparent !important']) {
    assert.ok(frame.body.includes(decl), 'the frame: ' + decl);
  }
  for (const decl of ['height: 42% !important', 'margin: 0 auto clamp(10px, min(2vh, 2.2vw), 30px) !important', 'border-radius: clamp(10px, min(1.6vh, 1.7vw), 22px) !important']) {
    assert.ok(sky.body.includes(decl), 'the same as the sky window: ' + decl);
  }
  assert.doesNotMatch(frame.body, /background:\s*#|background:\s*(?:white|rgb)/i, 'no ground of its own: never a white box');
  const img = rule('.hcard-wrap .hcard-poster > .hcard-poster-img');
  assert.equal(img.ids, sky.ids);
  for (const decl of ['width: 100% !important', 'height: 100% !important', 'object-fit: contain !important', 'filter: none !important']) {
    assert.ok(img.body.includes(decl), 'the cover: ' + decl);
  }
  const gone = rule('.hcard-wrap.hcard-noplane .hcard-poster');
  assert.equal(gone.ids, sky.ids);
  assert.match(gone.body, /display: none !important/, 'a cover that fails takes its frame with it');
  for (const r of [frame.body, img.body]) {
    for (const c of r.match(/clamp\([^()]*(?:\([^()]*\)[^()]*)*\)/g) || []) assert.ok(!c.includes('vh') || c.includes('vw'), c + ' carries a width term');
  }
});

test('the card fits its paper: a smaller mark under the cover, and a shorter cover in the shorter window', () => {
  // Measured at 1680x1050 (2026-11-29): with the 16vh mark of a sky card the
  // content ran 793 px in a 765 px box, and on a heritage gate the second
  // caption line went under the DEMONSTRATION stamp. With Later at this gate
  // up the cover held 42% and the mark fell to 51 px, under the 57 px lockup.
  const weight = (sel) => {
    const m = new RegExp('\\n(html body(?::not\\(#_\\))+(?::not\\(\\._\\))*) ' + sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' \\{([^}]*)\\}').exec(CSS);
    assert.ok(m, sel + ' is styled');
    return { ids: (m[1].match(/:not\(#_\)/g) || []).length, cls: (m[1].match(/:not\(\._\)/g) || []).length + (sel.match(/\.[a-z]/g) || []).length, body: m[2] };
  };
  const mark = weight('.hcard-wrap .hcard-poster ~ .hcard-plate .hcard-mark');
  assert.match(mark.body, /max-height: clamp\(40px, min\(11vh, 12vw\), 140px\) !important/, 'the mark under a cover: 11vh, with a width term');
  const base = weight('.hcard-wrap .hcard-mark');
  const glMark = weight('.g8-wrap .gad-media-col.gl-on .hcard-wrap .hcard-plate .hcard-mark');
  // Blink counts at most 255 ids (measured 2026-11-29: in the shorter window
  // the mark is its plate, 398x119, not the 11vh cap). So the cap outweighs the
  // sky card mark, and the window rule, with as many ids once counted and more
  // classes, still holds the mark there.
  const blink = (w) => Math.min(w.ids, 255) * 1e4 + w.cls;
  assert.ok(blink(mark) > blink(base), 'the cap outweighs the sky card mark (' + mark.ids + ' ids against ' + base.ids + ')');
  assert.ok(blink(glMark) > blink(mark), 'in the shorter window the window rule holds the mark (' + glMark.ids + ' ids and ' + glMark.cls + ' classes against ' + Math.min(mark.ids, 255) + ' and ' + mark.cls + ')');
  assert.match(glMark.body, /max-height: min\(clamp\(52px, min\(16vh, 17vw\), 200px\), 100%\) !important/, 'there the mark is its plate');
  const frame = weight('.hcard-wrap .hcard-poster');
  const short = weight('.g8-wrap .gad-media-col.gl-on .hcard-wrap .hcard-poster');
  assert.match(short.body, /^\s*height: 31% !important;\s*$/, 'the shorter window: the cover at 31% of the card, set and not flexed');
  assert.ok(short.ids === frame.ids && short.cls > frame.cls, 'at the weight of the frame, with the window classes on top');
  // the two rules sit in the poster block, not at the end of the file
  const at = CSS.indexOf('2026-11-29 — A RETRO ITEM IN THE WINDOW OF THE ARCHIVE CARD');
  const end = CSS.indexOf('v23889 — THE BORDERS GO PLAIN ON EVERY AIRLINE');
  for (const s of ['.hcard-poster ~ .hcard-plate .hcard-mark {', '.gad-media-col.gl-on .hcard-wrap .hcard-poster {']) {
    const i = CSS.indexOf(s);
    assert.ok(i > at && i < end, s + ' is in the poster block');
  }
});

// ── where it runs ──────────────────────────────────────────────────────────

test('it runs on Air Canada pages at the twelve airports of Air Nova, once a turn of the deck', () => {
  const b = board();
  for (const ia of ATLANTIC) {
    for (const row of AC_ROWS) {
      b.at(ia, row);
      assert.ok(b.deck().includes('heritage'), `${row.flight} at ${ia}: the archive slot is there`);
      assert.equal(b.count(23), 1, `${row.flight} at ${ia}: once in a turn of the twenty-three cards`);
    }
  }
  assert.ok(b.at('YHZ', { flight: '500', airline: 'ANV' }, { heritage: 'ANV' }).find(TURNS), 'the Air Nova demonstration gate is an Air Canada page too');
});

test('and nowhere else: no other Canadian airport, no other airline, no gate abroad', () => {
  const b = board();
  for (const ia of ['YVR', 'YYC', 'YEG', 'YWG', 'YQB', 'YXU']) {
    b.at(ia, AC_ROWS[0]);
    assert.equal(b.count(TURNS * 2), 0, `an Air Canada gate at ${ia}, outside the network of Air Nova, never draws it`);
  }
  for (const ia of ['YHZ', 'YYZ', 'YUL']) {
    for (const row of [{ flight: 'UA1234', airline: 'UA' }, { flight: 'WS813', airline: 'WS' }, { flight: 'PD2382', airline: 'PD' }, { flight: '', airline: '' }]) {
      assert.equal(b.at(ia, row).count(TURNS * 2), 0, `${row.flight || 'a blank row'} at ${ia} never draws it`);
    }
  }
  for (const ia of ['BOS', 'LHR', 'ZRH']) assert.equal(b.at(ia, AC_ROWS[0]).count(TURNS), 0, `an Air Canada gate at ${ia} draws nothing of it`);
});

// ── its place in the deck ──────────────────────────────────────────────────

test('its place: straight after the 1980 747, the farthest it can sit from the Air Nova card, and the deck rules hold', () => {
  const keys = MARKS.map((k) => k.key);
  assert.equal(keys.indexOf(KEY), keys.indexOf('air-canada-747-305-80') + 1, 'straight after the 1980 747');
  assert.equal(keys.indexOf(KEY) + 1, keys.indexOf('air-canada'), 'before the 1987 DC-9');
  assert.deepEqual(keys.slice(0, 2), ['air-atlantic', 'air-canada-747-305-80'], 'Air Atlantic and the 1980 747 still first');
  const FIN305 = ['air-canada-747-305-80', 'air-canada-747-305-2017', 'air-canada-747-305-93'];
  const WIDE = new Set(['canadian-airlines', 'air-canada-767', 'air-canada-767-87', 'air-canada-l1011-87', 'air-canada-l1011-93', 'air-canada-a350-1000', ...FIN305]);
  const pool = MARKS.filter((m) => !m.gates && (m.airports === '*CA' || (Array.isArray(m.airports) && m.airports.includes('YHZ')))).map((m) => m.key);
  const dist = (a, c) => { const g = Math.abs(pool.indexOf(a) - pool.indexOf(c)); return Math.min(g, pool.length - g); };
  // since the Canadian Pacific 737 came in between this card and Air Nova (2026-11-29, LATER): twenty-one
  // cards before it, seven from Air Nova, fin 305 7, 7 and 7; since the 1987 A320 (2026-12-26, LATER)
  // twenty-three, still eight from Air Nova, fin 305 8, 8 and 7 (twenty-two and 8, 7 and 7 before it)
  assert.equal(pool.length, 23, 'the Atlantic pool: twenty-three cards');
  assert.equal(dist(KEY, 'air-nova'), 8, 'eight cards from the Air Nova card, the wrap included');
  const at = FIN305.map((k) => pool.indexOf(k)).sort((x, y) => x - y);
  assert.deepEqual([at[1] - at[0], at[2] - at[1], pool.length - at[2] + at[0]], [8, 8, 7], 'fin 305: as even as twenty-three cards allow');
  assert.deepEqual(pool.map((k, i) => [k, pool[(i + 1) % pool.length]]).filter(([a, c]) => WIDE.has(a) && WIDE.has(c)), [], 'no widebody pair');
  // between the 1980 747 and the Dream livery 747 every place keeps the fin 305 spacing; this one is the farthest from Air Nova
  // (the deck as it was when this card came, without the card that came after it)
  const LATER = ['canadian-pacific-737', 'air-canada-a320-87'];
  const without = keys.filter((k) => k !== KEY && !LATER.includes(k));
  const far = [];
  for (let i = without.indexOf('air-canada-747-305-80') + 1; i <= without.indexOf('air-canada-747-305-2017'); i++) {
    const order = without.slice(0, i).concat(KEY, without.slice(i));
    const p = order.filter((k) => { const m = byKey[k]; return !m.gates && (m.airports === '*CA' || m.airports.includes('YHZ')); });
    const f = FIN305.map((k) => p.indexOf(k)).sort((x, y) => x - y);
    assert.deepEqual([f[1] - f[0], f[2] - f[1], p.length - f[2] + f[0]], [7, 7, 7], 'after ' + order[i - 1] + ' the fin 305 spacing holds too');
    const g = Math.abs(p.indexOf(KEY) - p.indexOf('air-nova'));
    far.push([order[i - 1], Math.min(g, p.length - g)]);
  }
  const best = Math.max(...far.map((f) => f[1]));
  assert.deepEqual(far.filter((f) => f[1] === best).map((f) => f[0]), ['air-canada-747-305-80'], 'the farthest place from Air Nova is straight after the 1980 747 (' + best + ')');
});

// ── the picture ────────────────────────────────────────────────────────────

// The width and height of a JPEG, from its first frame header.
function jpegSize(buf) {
  assert.equal(buf.readUInt16BE(0), 0xFFD8, 'a JPEG');
  let p = 2;
  while (p < buf.length) {
    assert.equal(buf[p], 0xFF, 'a marker at ' + p);
    const m = buf[p + 1], len = buf.readUInt16BE(p + 2);
    if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC) return { w: buf.readUInt16BE(p + 7), h: buf.readUInt16BE(p + 5), progressive: m === 0xC2 };
    p += 2 + len;
  }
  throw new Error('no frame header');
}

test('the cover: a JPEG at the working width, at the proportions of the supplied cover, of card size', () => {
  const file = path.join(ROOT, 'fids-current', POSTER.replace(/^\//, ''));
  assert.ok(fs.existsSync(file), POSTER + ' is on disk');
  const buf = fs.readFileSync(file);
  const { w, h } = jpegSize(buf);
  assert.deepEqual([w, h], [2272, 1719], 'the 2272 px of the other card pictures, at the 4736 x 3584 of the cover');
  assert.ok(Math.abs(w / h - 4736 / 3584) < 0.002, 'never stretched');
  assert.ok(buf.length > 100000 && buf.length < 2 * 1024 * 1024, 'a picture of card size (' + buf.length + ' bytes), not the 16.6 MB supplied');
  assert.ok(fs.existsSync(path.join(ROOT, 'fids-current', MARK.replace(/^\//, ''))) && fs.existsSync(path.join(ROOT, 'fids-current', LOCKUP.replace(/^\//, ''))), 'the pair on disk');
});

test('the cover is in the build and in the asset catalogue, with the retro items', () => {
  const wr = fs.readFileSync(path.join(ROOT, 'wrangler.jsonc'), 'utf8');
  assert.match(wr, /"assets":\s*\{[\s\S]*?"directory":\s*"fids-current"/, 'the deploy serves fids-current as its static assets');
  const ignore = path.join(ROOT, 'fids-current', '.assetsignore');
  if (fs.existsSync(ignore)) {
    const pats = fs.readFileSync(ignore, 'utf8').split('\n').map((s) => s.trim()).filter((s) => s && !s.startsWith('#'));
    assert.ok(!pats.some((p) => /advertisements|retro|\*\.jpe?g/.test(p)), 'and nothing keeps it out of the deploy');
  }
  const man = JSON.parse(fs.readFileSync(path.join(ROOT, 'fids-current', 'assets', 'asset-manifest.json'), 'utf8'));
  const item = man.items.find((i) => i.path === POSTER);
  assert.ok(item, 'catalogued (npm run assets:build)');
  assert.equal(item.category, 'ad', 'with the retro items of the advertisements folder, not with the logos');
  for (const f of [MARK, LOCKUP]) {
    const it = man.items.find((i) => i.path === f);
    assert.ok(it && it.category === 'airline' && it.subcategory === 'past', f + ' is catalogued with the past logos');
  }
});
