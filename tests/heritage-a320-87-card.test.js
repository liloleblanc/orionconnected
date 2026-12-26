'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// FROM THE ARCHIVE — an Airbus A320 of Air Canada, C-FDRH, in the 1987 livery.
//
// A supplied side drawing, nose left, in flight: the dual-stripe livery, Air
// Canada in mixed-case red titles, the white rondelle on a red fin, 203 at
// the top of the fin (its fleet number) and C-FDRH aft. Delivered in
// February 1990, when the dual stripe was the scheme Air Canada painted, so
// it wore this livery from new. The first Airbus of the archive set.
//
// A plain archive card, From the archive over it, with the mark of the other
// 1987 cards and a line in the shape of the Canadian 737 line: the type as
// the boards name it, the years of the type with Air Canada and the 1987
// livery, in nine languages. Air Canada still flies the A320, so the years
// are open: since 1990.
//
// THE DRAWING came 2.3% longer for its depth than the A320 and is squeezed
// to the true shape before the cut-out (scripts/heritage-sky/README.md).
//
// THE DECK. It comes between the 1993 DC-9 and the A350-1000, with no card
// moved: the pools become twenty-three and twenty, still no widebody pair;
// fin 305 comes 8, 8 and 7 and 7, 7 and 6 apart; every spacing the other
// cards record holds.
//
// tests/heritage-dream-card.test.js holds the set card for card (this card is
// in its frozen list); tests/heritage-747-305-card.test.js holds the fin 305
// spacing and the widebody pairs; this file holds this card.
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const ROOT = path.resolve(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'fids-current', 'js', 'fids-core.js'), 'utf8');
const STORE = require('../fids-current/js/board-strings.js');

const KEY = 'air-canada-a320-87';
const PICTURE = '/aircraft/heritage/air-canada-a320-ac87.png';
const MARK_1987 = '/logos/past/air-canada/AC-1987-LOGO.svg';
const ENGLISH = 'Airbus A320 · since 1990 · 1987 livery';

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
// fids-core.js, as tests/heritage-747-305-card.test.js runs them. AP is empty,
// so a Canadian airport is one whose code starts with Y, as on the board.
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
    // the pictures one gate shows, in order, for `turns` visits of the slide (null where it draws nothing)
    pictures(turns) {
      const out = [];
      for (let i = 0; i < turns; i++) {
        const html = this.draw();
        const pic = html && /class="hcard-plane" src="([^"]+)"/.exec(html);
        out.push(html == null ? null : (pic ? pic[1] : 'none'));
      }
      return out;
    },
    // the first drawing of this card within `turns` visits
    find(turns) {
      for (let i = 0; i < turns; i++) {
        const html = this.draw();
        if (html && html.includes('src="' + PICTURE + '"')) return html;
      }
      return null;
    }
  };
}
const TURNS = MARKS.length + 2;
// the heading as the card prints it: tags out until none is left, spaces as spaces
const kicker = (html) => { let s = /<div class="hcard-kicker">([\s\S]*?)<\/div>/.exec(html)[1], was; do { was = s; s = s.replace(/<[^>]+>/g, ''); } while (s !== was); return s.replace(/&nbsp;/g, ' '); };
// the words of the caption lines as the card prints them, tags out the same way
const lineWords = (html) => [...html.matchAll(/<div class="hcard-line[^"]*">([\s\S]*?)<\/div>/g)].map((m) => { let t = m[1], was; do { was = t; t = t.replace(/<[^>]+>/g, ''); } while (t !== was); return t; }).join(' ');

// ── the record ─────────────────────────────────────────────────────────────

test('the card: the Airbus A320 in the Air Canada set, with the mark of the 1987 cards and the default heading', () => {
  const m = byKey[KEY];
  assert.ok(m, 'the card is in the deck');
  assert.equal(m.name, 'Air Canada');
  assert.equal(m.aircraft, PICTURE);
  assert.equal(m.heading, undefined, 'no heading of its own: From the archive');
  assert.equal(m.gates, undefined, 'no gates: the Air Canada set, Air Canada pages only');
  assert.equal(m.airports, '*CA', 'every Canadian airport, where the rest of the set runs');
  assert.ok(!m.credit && !m.endorsement && !m.poster, 'a supplied drawing over the sky: no credit line, no second mark, no poster');
  assert.equal(m.file, MARK_1987, 'the 1987 lockup of the supplied family');
  for (const k of ['air-canada', 'air-canada-767-87', 'air-canada-l1011-87', 'air-canada-727-87']) assert.equal(m.file, byKey[k].file, 'the mark of ' + k);
  for (const f of [m.file, m.aircraft]) assert.ok(fs.existsSync(path.join(ROOT, 'fids-current', f.replace(/^\//, ''))), f + ' is on disk');
  assert.equal(m.type, undefined, 'no type on the record: the line spells it, as the Canadian 737 line does');
  assert.match(PICTURE, /\/air-canada-a320-ac87\.png$/, 'named as air-canada-727-ac87.png and air-canada-767-ac87.png are');
});

test('the note keeps to the checked facts: the aeroplane, its dates, the livery by its dates, and the sources', () => {
  const note = flat(NOTE);
  assert.match(note, /FROM THE ARCHIVE: AN AIRBUS A320 OF AIR CANADA, C-FDRH, IN THE 1987 LIVERY/, 'the aeroplane drawn');
  assert.match(note, /203 at the top of the fin and C-FDRH under the windows aft/, 'as drawn');
  assert.match(note, /C-FDRH, an Airbus A320-211, msn 073, two CFM56-5A1 engines \(flyings\.net\), fleet number 203/, 'its identity');
  assert.match(note, /Cargo Facts \(11 May 2011, 30 years of Cargo Facts: a new narrowbody arrives\) names msn 59, C-FDQQ, and msn 73, C-FDRH, as the first A320s of Air Canada, which arrived in a three-week period in January and February 1990/, 'its delivery, sourced');
  assert.match(note, /Its last flight for Air Canada was in September 2019/, 'its withdrawal');
  assert.match(note, /seen only as a search result/, 'and what was only seen as a search result says so');
  assert.match(note, /it was delivered in February 1990 \(16, 17 or 20 February by source\), when the dual-stripe scheme was the one Air Canada painted \(1987 to 1994, Norebbo/, 'the livery on this aeroplane, by its dates');
  assert.match(note, /so the livery rests on the dates, not on a picture seen/, 'and how far that goes');
  assert.match(note, /THE LIVERY YEAR stays 1987, as on the 1987 DC-9, 767, TriStar and 727 cards, the recorded decision/, 'the year of the livery, as the other 1987 cards have it');
  assert.match(note, /IT FACES NOSE LEFT, as every picture of the set/, 'its facing, and nothing mirrored');
  assert.doesNotMatch(NOTE, /['"’]/, 'no quote marks and no apostrophes in the note');
});

// ── the words ──────────────────────────────────────────────────────────────

const LIVERY_1987 = { en: '1987 livery', fr: 'livrée de 1987', es: 'librea de 1987', de: 'Lackierung von 1987', it: 'livrea del 1987',
                      pt: 'pintura de 1987', ja: '1987年塗装', zh: '1987年涂装', ar: 'طلاء 1987' };
const SINCE_1990 = { en: 'since 1990', fr: 'depuis 1990', es: 'desde 1990', de: 'seit 1990', it: 'dal 1990',
                     pt: 'desde 1990', ja: '1990年から', zh: '1990年起', ar: 'منذ 1990' };
// the maker in each language, as the 727 and 767 lines spell Boeing in it
const AIRBUS = { en: 'Airbus A320', fr: 'Airbus A320', es: 'Airbus A320', de: 'Airbus A320', it: 'Airbus A320', pt: 'Airbus A320',
                 ja: 'エアバスA320', zh: '空客A320', ar: 'إيرباص A320' };
const ARCHIVE_HEADING = { en: 'From the archive', fr: 'Depuis les archives', es: 'Del archivo', de: 'Aus dem Archiv', it: 'Dall’archivio',
                          pt: 'Do arquivo', ja: 'アーカイブより', zh: '档案回顾', ar: 'من الأرشيف' };
const LANG_NAME = { en: 'English', fr: 'French', es: 'Spanish', de: 'German', it: 'Italian', pt: 'Portuguese', ja: 'Japanese', zh: 'Chinese', ar: 'Arabic' };

test('the caption: Airbus A320 · since 1990 · 1987 livery, the shape of the Canadian 737 line, in nine languages', () => {
  assert.deepEqual(Object.keys(LIVERY_1987).sort(), STORE.LANGS.slice().sort(), 'all nine board languages');
  const e = STORE.entry('heritage:' + KEY), cdn = STORE.entry('heritage:canadian-airlines-737'), b727 = STORE.entry('heritage:air-canada-727-87');
  assert.ok(e, 'the caption is in the store');
  assert.equal(e.en, ENGLISH);
  const seen = new Set();
  for (const l of STORE.LANGS) {
    const cap = e[l];
    assert.ok(cap, 'a caption in ' + l);
    const parts = cap.split(' · ');
    assert.equal(parts.length, 3, 'type · years · livery, the shape of the Canadian 737 line, in ' + l);
    assert.equal(parts.length, cdn[l].split(' · ').length);
    assert.equal(parts[0], AIRBUS[l], 'the type as the boards name it, the maker in its own language, in ' + l);
    assert.equal(parts[0].replace(/A320/, '727-233'), b727[l].split(' · ')[0].replace(/ボーイング|波音|بوينغ|Boeing/, { ja: 'エアバス', zh: '空客', ar: 'إيرباص' }[l] || 'Airbus'),
      'spelled as the 1987 727 line spells its maker, in ' + l);
    assert.equal(parts[1], SINCE_1990[l], 'the years of the type with Air Canada, open, in ' + l);
    assert.equal(parts[2], LIVERY_1987[l], 'the 1987 livery, in ' + l);
    assert.equal(parts[2], b727[l].split(' · ')[2], 'in the words of the other 1987 lines, in ' + l);
    assert.deepEqual(cap.match(/\b(19|20)\d\d\b/g), ['1990', '1987'], 'the first year of the type and the livery year, nothing else: not the 1990 to 2019 of the aeroplane drawn, in ' + l);
    assert.doesNotMatch(cap, /FDRH|C-F|\b203\b|211|Air Canada|エア・カナダ|加航|إير كندا/, 'no registration, no fleet number, no model suffix and no airline in the line, in ' + l);
    assert.doesNotMatch(cap, /what-if|et si|y si|e se|Fiktion|もしも|假想|ماذا لو|2019|Rouge/i, 'nothing of the what-if, the withdrawal or Rouge, in ' + l);
    if (l !== 'en') assert.doesNotMatch(cap, /livery|since/, 'in its own words, not the English ones, in ' + l);
    seen.add(cap);
  }
  assert.equal(seen.size, STORE.LANGS.length, 'nine different lines: none left in another language');
  // the note says why the years are open
  const note = flat(NOTE);
  assert.match(note, /THE YEARS are those of the A320 with Air Canada: the first, C-FDQQ, came in January 1990 \(AeroTime/, 'the first year, sourced');
  assert.match(note, /Air Canada still flies the type/, 'and why it is open');
  assert.match(note, /Not the 1990 to 2019 of this aeroplane/, 'and why not the years of the aeroplane drawn');
});

// The measured widths recorded in the record note: every language one row, the longest named first.
test('every line is one row at 1680 x 1050, the widths recorded with the card and beside the line', () => {
  const note = flat(NOTE);
  assert.match(note, /Measured at 1680 x 1050[^.]*after document\.fonts\.ready, every language is one row/, 'measured after the fonts load, one row each');
  const pct = {};
  for (const l of STORE.LANGS) {
    const m = new RegExp('the ' + LANG_NAME[l] + ',? (?:[0-9.]+ of [0-9.]+ px )?\\(?([0-9.]+)%').exec(note);
    assert.ok(m, 'the ' + LANG_NAME[l] + ' line is measured');
    pct[l] = parseFloat(m[1]);
    assert.ok(pct[l] > 40 && pct[l] <= 92, 'the ' + LANG_NAME[l] + ' line takes ' + pct[l] + '% of the line');
  }
  const longest = Object.keys(pct).sort((a, b) => pct[b] - pct[a])[0];
  assert.equal(longest, 'de');
  assert.match(note, /The longest line is the German, 430\.2 of 636\.7 px \(67\.6%\)/, 'the longest is named first, as measured');
  assert.match(note, /where the German line of the 1987 727 measures the 473\.5 px its card records/, 'measured where the 1987 727 measures as its card says');
  assert.match(fs.readFileSync(path.join(ROOT, 'fids-current', 'js', 'board-strings.js'), 'utf8'),
    /every language is one row at\s*\/\/ 1680 x 1050; the longest line is the German, at 67\.6% of it\.\s*'heritage:air-canada-a320-87'/, 'and the store says so beside the line');
});

// ── where it runs, and how it is drawn ─────────────────────────────────────

const AC_ROWS = [
  { flight: 'AC870', airline: 'AC' },
  { flight: 'AC1983', airline: 'AC', _opCode: 'RV' },
  { flight: 'QK8790', airline: 'QK' },
  { flight: 'ACA659', airline: 'ACA' }
];

test('it runs on Air Canada pages at Canadian airports, within one turn of the deck', () => {
  const b = board();
  for (const ia of ['YYZ', 'YUL', 'YVR', 'YHZ', 'YQM', 'YYT', 'YYC']) {
    for (const row of AC_ROWS) {
      b.at(ia, row);
      assert.ok(b.deck().includes('heritage'), `${row.flight} at ${ia}: the archive slot is there`);
      assert.ok(b.pictures(TURNS).includes(PICTURE), `${row.flight} at ${ia}: and the 1987 A320 comes round`);
    }
  }
  const anv = b.at('YHZ', { flight: '500', airline: 'ANV' }, { heritage: 'ANV' }).pictures(TURNS);
  assert.ok(anv.includes(PICTURE), 'the Air Nova demonstration gate is an Air Canada page too');
});

test('and never on a United gate, another airline, an Air Canada gate abroad or a board with no gate flight', () => {
  const b = board();
  for (const ia of ['YYZ', 'YUL', 'YVR', 'ORD', 'EWR', 'FRA']) {
    for (const row of [{ flight: 'UA1234', airline: 'UA' }, { flight: 'UAL951', airline: 'UAL' }, { flight: 'UA4321', airline: 'UA', _opCode: 'OO' }]) {
      assert.ok(!b.at(ia, row).pictures(TURNS * 2).includes(PICTURE), `${row.flight} at ${ia} never draws the 1987 A320`);
    }
    for (const row of [{ flight: 'WS813', airline: 'WS' }, { flight: 'PD2382', airline: 'PD' }, { flight: 'F8100', airline: 'F8' }, { flight: '', airline: '' }]) {
      b.at(ia, row);
      assert.ok(!b.deck().includes('heritage'), `${row.flight || 'a blank row'} at ${ia}: no archive slot`);
      assert.equal(b.draw(), null, 'and nothing drawn');
    }
    b.at(ia, null);
    assert.equal(b.draw(), null, `no gate flight at ${ia}: nothing`);
  }
  for (const ia of ['ZRH', 'LHR', 'CDG', 'LAX', 'NRT']) {
    b.at(ia, { flight: 'AC870', airline: 'AC' });
    assert.ok(!b.deck().includes('heritage'), `an Air Canada gate at ${ia} carries no archive slot`);
    assert.equal(b.draw(), null, `and draws nothing at ${ia}`);
  }
});

test('the card as drawn, in every language: From the archive, the caption, the 1987 mark and its picture', () => {
  const b = board();
  const html = b.at('YYZ', AC_ROWS[0]).find(TURNS);
  assert.ok(html, 'an Air Canada gate at Toronto comes to it');
  assert.match(html, /<div class="hcard-kicker"><span class="bs-h" lang="en">From the archive<\/span> &nbsp;\|&nbsp; <span class="bs-h" lang="fr">Depuis les archives<\/span><\/div>/, 'the archive heading, English then French');
  assert.match(html, /<img class="hcard-mark" src="\/logos\/past\/air-canada\/AC-1987-LOGO\.svg" alt="Air Canada">/, 'the 1987 lockup');
  assert.match(html, /<img class="hcard-plane" src="\/aircraft\/heritage\/air-canada-a320-ac87\.png" alt=""/, 'the picture, over the sky');
  assert.match(html, /<div class="hcard-line"><span class="bs-h" lang="en">Airbus A320 · since 1990 · 1987 livery<\/span><\/div>/, 'the English line');
  assert.match(html, /<div class="hcard-line hcard-line-2"><span class="bs-h" lang="fr">Airbus A320 · depuis 1990 · livrée de 1987<\/span><\/div>/, 'and the French line');
  assert.doesNotMatch(html, /Dream livery|Livrée de rêve|Coming to the fleet|hcard-poster/, 'neither the Dream livery heading, the coming one, nor a poster');
  assert.doesNotMatch(html, /hcard-credit"|hcard-endorse/, 'no credit line and no endorsement');
  assert.doesNotMatch(kicker(html) + ' ' + lineWords(html), /FDRH|\b203\b/, 'no registration and no fleet number in the words on the card');
  const yul = b.at('YUL', AC_ROWS[0]).find(TURNS);
  assert.match(yul, /<div class="hcard-kicker"><span class="bs-h" lang="fr">Depuis les archives<\/span>/, 'Montréal leads in French');
  assert.match(yul, /<div class="hcard-line"><span class="bs-h" lang="fr">Airbus A320 · depuis 1990 · livrée de 1987<\/span>/, 'the caption too');
  for (const l of STORE.LANGS) {
    const h = b.at('YVR', AC_ROWS[0], { langs: l === 'en' ? ['en', 'fr'] : [l, 'en'] }).find(TURNS);
    assert.ok(h, 'drawn in ' + l);
    const line = STORE.bs('heritage:' + KEY, l);
    assert.ok(h.includes('lang="' + l + '"' + (l === 'ar' ? ' dir="rtl"' : '') + '>' + line + '</span>'), 'the ' + l + ' line: ' + line);
    assert.ok(line.includes('1990') && line.includes(LIVERY_1987[l]), 'it says 1990 and the 1987 livery, in ' + l);
    assert.ok(kicker(h).includes(ARCHIVE_HEADING[l]), 'under ' + ARCHIVE_HEADING[l]);
    assert.doesNotMatch(h.replace(/ onloadedmetadata="[^"]*"/, ''), /[{}]/, 'no placeholder left, in ' + l);
  }
});

// ── its place in the deck ──────────────────────────────────────────────────

// Every card of the Air Canada set by its livery and its type, as tests/heritage-727-87-card.test.js has them.
const LIVERY = {
  'air-canada-747-305-80': 1980, 'air-canada-767': 1980, 'air-canada-caps': 1980, 'air-canada-dc8-80': 1980, 'air-canada-727-80': 1980,
  'air-canada': 1987, 'air-canada-l1011-87': 1987, 'air-canada-767-87': 1987, 'air-canada-727-87': 1987, [KEY]: 1987,
  'air-canada-dc9-93': 1993, 'air-canada-747-305-93': 1993, 'air-canada-l1011-93': 1993,
  'air-canada-747-305-2017': 2017, 'air-canada-dc9-2017': 2017, 'air-canada-a350-1000': 2017,
  'air-canada-dc8': 1965
};
const TYPE = {
  'air-canada': 'DC-9', 'air-canada-caps': 'DC-9', 'air-canada-dc9-93': 'DC-9', 'air-canada-dc9-2017': 'DC-9',
  'air-canada-747-305-80': '747', 'air-canada-747-305-2017': '747', 'air-canada-747-305-93': '747',
  'air-canada-dc8': 'DC-8', 'air-canada-dc8-80': 'DC-8', 'air-canada-767': '767', 'air-canada-767-87': '767',
  'air-canada-l1011-87': 'L-1011', 'air-canada-l1011-93': 'L-1011', 'air-canada-a350-1000': 'A350', 'canadian-airlines': 'DC-10',
  'air-canada-727-80': '727', 'air-canada-727-87': '727', 'canadian-airlines-737': '737', 'canadian-pacific-737': '737', [KEY]: 'A320'
};
const FIN305 = ['air-canada-747-305-80', 'air-canada-747-305-2017', 'air-canada-747-305-93'];
const WIDE = new Set(['canadian-airlines', 'air-canada-767', 'air-canada-767-87', 'air-canada-l1011-87', 'air-canada-l1011-93', 'air-canada-a350-1000', ...FIN305]);
const DC9 = ['air-canada', 'air-canada-caps', 'air-canada-dc9-93'];
const poolOf = (order, ia) => order.filter((k) => { const mk = byKey[k]; return !mk.gates && (mk.airports === '*CA' || (Array.isArray(mk.airports) && mk.airports.includes(ia))); });
const ring = (pool) => pool.map((k, i) => [k, pool[(i + 1) % pool.length]]);
const dist = (pool, a, b) => { const gap = Math.abs(pool.indexOf(a) - pool.indexOf(b)); return Math.min(gap, pool.length - gap); };
const gaps = (pool) => { const at = FIN305.map((k) => pool.indexOf(k)).sort((x, y) => x - y); return [at[1] - at[0], at[2] - at[1], pool.length - at[2] + at[0]]; };
const widePairs = (pool) => ring(pool).filter(([a, b]) => WIDE.has(a) && WIDE.has(b)).map(([a, b]) => a + ' then ' + b);
// every spacing rule of the deck, in one pool, as tests/heritage-727-87-card.test.js holds them, with
// the 1980 cards two or more apart (tests/heritage-727-card.test.js) and the 767 and TriStar pairs apart
const keepsRules = (pool) => {
  const n = pool.length, g = gaps(pool), w = pool.filter((k) => WIDE.has(k)).length, c = pool.indexOf('canadian-airlines');
  const r80 = Object.keys(LIVERY).filter((k) => LIVERY[k] === 1980);
  return ring(pool).every(([a, b]) => !(LIVERY[a] && LIVERY[a] === LIVERY[b]) && !(TYPE[a] && TYPE[a] === TYPE[b]))
    && Math.max(...g) - Math.min(...g) <= 1 && widePairs(pool).length === Math.max(0, 2 * w - n)
    && ![pool[(c + n - 1) % n], pool[(c + 1) % n]].some((k) => FIN305.includes(k))
    && DC9.every((k) => dist(pool, 'air-canada-dc9-2017', k) >= 3) && dist(pool, 'air-canada-dc8', 'air-canada-dc8-80') >= 7
    && r80.every((a) => r80.every((b) => a >= b || dist(pool, a, b) >= 2))
    && dist(pool, 'air-canada-767', 'air-canada-767-87') > 1 && dist(pool, 'air-canada-l1011-87', 'air-canada-l1011-93') > 1;
};
// the spacings the other cards record: the two 727s six apart, the 1987 727 three from the nearest other
// 1987 card at the Atlantic airports and two elsewhere, the Canadian 737 five and four from the DC-10
const keepsSpacing = (order) => [['YHZ', 3, 5], ['YVR', 2, 4]].every(([ia, near87, dc10]) => {
  const p = poolOf(order, ia);
  const r87 = Object.keys(LIVERY).filter((k) => LIVERY[k] === 1987 && k !== 'air-canada-727-87' && p.includes(k));
  return dist(p, 'air-canada-727-80', 'air-canada-727-87') === 6
    && Math.min(...r87.map((k) => dist(p, 'air-canada-727-87', k))) === near87
    && dist(p, 'canadian-airlines-737', 'canadian-airlines') === dc10;
});

test('its place: between the 1993 DC-9 and the A350-1000, with no card moved, and every rule of the deck holds', () => {
  const keys = MARKS.map((k) => k.key);
  assert.equal(keys.indexOf(KEY), keys.indexOf('air-canada-dc9-93') + 1, 'straight after the 1993 DC-9');
  assert.equal(keys.indexOf(KEY) + 1, keys.indexOf('air-canada-a350-1000'), 'before the A350-1000');
  assert.deepEqual(keys.slice(-2), ['air-canada-l1011-93', 'air-canada-727-87'], 'the 1987 727 still last');
  for (const [ia, n, spread, near87] of [['YHZ', 23, [8, 8, 7], 2], ['YVR', 20, [7, 7, 6], 2]]) {
    const pool = poolOf(keys, ia);
    assert.equal(pool.length, n, ia + ': ' + n + ' cards');
    const at = pool.indexOf(KEY);
    assert.deepEqual([pool[(at + n - 1) % n], pool[(at + 1) % n]], ['air-canada-dc9-93', 'air-canada-a350-1000'], ia + ': its neighbours');
    for (const [a, b] of ring(pool)) {
      assert.ok(!(LIVERY[a] && LIVERY[a] === LIVERY[b]), a + ' and ' + b + ' share the ' + LIVERY[a] + ' livery side by side at ' + ia);
      assert.ok(!(TYPE[a] && TYPE[a] === TYPE[b]), a + ' and ' + b + ' are both ' + TYPE[a] + ' side by side at ' + ia);
    }
    assert.deepEqual(gaps(pool), spread, ia + ': the three cards of fin 305, as even as ' + n + ' cards allow');
    assert.equal(pool.filter((k) => WIDE.has(k)).length, 9, ia + ': nine widebodies, the DC-10 counted (the A320 is not one)');
    assert.deepEqual(widePairs(pool), [], ia + ': no widebody pair');
    assert.ok(keepsRules(pool), 'every rule of the deck at ' + ia);
    const r87 = Object.keys(LIVERY).filter((k) => LIVERY[k] === 1987 && k !== KEY);
    assert.equal(Math.min(...r87.map((k) => dist(pool, KEY, k))), near87, ia + ': the nearest other 1987 card');
    assert.equal(dist(pool, KEY, 'air-canada-l1011-87'), near87, ia + ': it is the 1987 TriStar');
  }
  assert.ok(keepsSpacing(keys), 'and every spacing the other cards record');
});

test('why there: of the eight places that keep every rule, two keep every spacing too, and this one parts the fewest named neighbours', () => {
  const without = MARKS.map((k) => k.key).filter((k) => k !== KEY);
  const order = (i) => without.slice(0, i).concat(KEY, without.slice(i));
  const fits = [];
  for (let i = 0; i <= without.length; i++) if (keepsRules(poolOf(order(i), 'YHZ')) && keepsRules(poolOf(order(i), 'YVR'))) fits.push(i);
  const name = (i) => without[i - 1] + ' | ' + without[i];
  assert.deepEqual(fits.map(name), [
    'air-canada-747-305-2017 | air-nova', 'air-nova | canadian-airlines-737',
    'air-canada-dc9-93 | air-canada-a350-1000', 'air-canada-a350-1000 | air-canada-727-80',
    'air-canada-727-80 | air-canada-747-305-93', 'air-canada-747-305-93 | air-canada-dc8-80',
    'air-canada-dc9-2017 | united-787-dream', 'united-787-dream | air-canada-l1011-93'
  ], 'eight places keep every rule of the deck in both pools');
  const both = fits.filter((i) => keepsSpacing(order(i)));
  assert.deepEqual(both.map(name), ['air-canada-dc9-93 | air-canada-a350-1000', 'air-canada-a350-1000 | air-canada-727-80'], 'two keep every recorded spacing too');
  // straight after the A350-1000 it would part the A350-1000 and the 1980 727, which both notes name as neighbours
  assert.match(flat(noteOf('air-canada-a350-1000')), /Between the 1993 DC-9 and the 727 on purpose/, 'the A350-1000 names both its neighbours');
  assert.match(flat(noteOf('air-canada-727-80')), /Between the A350-1000 and the 1993 747 on purpose/, 'the 1980 727 names the A350-1000');
  assert.doesNotMatch(flat(noteOf('air-canada-dc9-93')), /A350/, 'the 1993 DC-9 does not name the A350-1000');
  assert.deepEqual(MARKS.map((k) => k.key), order(both[0]), 'and it is in the first of the two');
  const note = flat(NOTE);
  assert.match(note, /Between the 1993 DC-9 and the A350-1000 on purpose\. Eight places in the set keep every rule of the deck; this one also keeps every spacing the other cards record, and parts the fewest cards whose notes name each other as neighbours/, 'the note says why');
  assert.match(note, /straight after the A350-1000, which keeps every spacing too, it would part the A350-1000 and the 1980 727, which both notes name as neighbours/, 'and why not the other');
});

// ── the picture ────────────────────────────────────────────────────────────

// A PNG as RGBA bytes: 8-bit RGBA, not interlaced, which is what the card tool writes.
function rgbaOf(file) {
  const buf = fs.readFileSync(file);
  assert.equal(buf.toString('latin1', 1, 4), 'PNG');
  let p = 8, w = 0, h = 0;
  const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), type = buf.toString('latin1', p + 4, p + 8), d = buf.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') {
      w = d.readUInt32BE(0); h = d.readUInt32BE(4);
      assert.equal(d[8], 8, 'eight bits a channel');
      assert.equal(d[9], 6, 'RGBA: the sky shows round the aeroplane');
      assert.equal(d[12], 0, 'not interlaced');
    } else if (type === 'IDAT') idat.push(d);
    else if (type === 'IEND') break;
    p += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat)), stride = w * 4, px = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], inp = y * (stride + 1) + 1, o = y * stride;
    for (let i = 0; i < stride; i++) {
      const a = i >= 4 ? px[o + i - 4] : 0, b = y ? px[o - stride + i] : 0, c = (i >= 4 && y) ? px[o - stride + i - 4] : 0;
      let v = raw[inp + i];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c); v += (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c); }
      px[o + i] = v & 255;
    }
  }
  return { w, h, px };
}

// Light pixels on the outline of the dark paint, counted as on the 1980 747 and the A350-1000.
function darkRim({ w, h, px }) {
  let rim = 0;
  const at = (x, y) => (y * w + x) * 4;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = at(x, y);
      if (px[o + 3] < 100 || px[o] < 60 || px[o + 1] < 60 || px[o + 2] < 60) continue;
      let sky = false, dark = false, light = false;
      for (let yy = Math.max(0, y - 3); yy <= Math.min(h - 1, y + 3); yy++) {
        for (let xx = Math.max(0, x - 3); xx <= Math.min(w - 1, x + 3); xx++) {
          const k = at(xx, yy);
          if (px[k + 3] === 0 && Math.abs(xx - x) <= 1 && Math.abs(yy - y) <= 1) sky = true;
          if (px[k + 3] >= 250 && Math.max(px[k], px[k + 1], px[k + 2]) <= 40) dark = true;
          if (px[k + 3] >= 250 && Math.min(px[k], px[k + 1], px[k + 2]) >= 150) light = true;
        }
      }
      if (sky && dark && !light) rim++;
    }
  }
  return rim;
}

// Pale pixels on the outline of any paint of 150 or less, counted as in tests/heritage-dream-card.test.js.
function paleRim({ w, h, px }) {
  const near = (x, y, r, hit) => {
    for (let yy = Math.max(0, y - r); yy <= Math.min(h - 1, y + r); yy++) {
      for (let xx = Math.max(0, x - r); xx <= Math.min(w - 1, x + r); xx++) if (hit((yy * w + xx) * 4)) return true;
    }
    return false;
  };
  let rim = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      if (px[o + 3] < 100 || px[o] < 205 || px[o + 1] < 205 || px[o + 2] < 205) continue;
      if (!near(x, y, 2, (k) => px[k + 3] === 0)) continue;
      if (near(x, y, 3, (k) => px[k + 3] >= 200 && px[k] <= 150 && px[k + 1] <= 150 && px[k + 2] <= 150)) rim++;
    }
  }
  return rim;
}

// Page left in the outline whatever the paint behind it: a pixel of the outline (opacity 100 or more, clear
// sky within one pixel) 40 or more brighter than the paint just inside it (the median brightness of the
// solid pixels within four, each two or more from the sky, five of them at least). The two counts above
// look for page beside dark paint and beside paint of 150 or less; this one reaches the mid grey of a belly.
function brightRim({ w, h, px }) {
  const A = (x, y) => px[(y * w + x) * 4 + 3];
  const lum = (x, y) => { const o = (y * w + x) * 4; return 0.299 * px[o] + 0.587 * px[o + 1] + 0.114 * px[o + 2]; };
  const skyWithin = (x, y, r) => {
    for (let yy = Math.max(0, y - r); yy <= Math.min(h - 1, y + r); yy++) for (let xx = Math.max(0, x - r); xx <= Math.min(w - 1, x + r); xx++) if (A(xx, yy) === 0) return true;
    return false;
  };
  let rim = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (A(x, y) < 100 || !skyWithin(x, y, 1)) continue;
      const inner = [];
      for (let yy = Math.max(0, y - 4); yy <= Math.min(h - 1, y + 4); yy++) {
        for (let xx = Math.max(0, x - 4); xx <= Math.min(w - 1, x + 4); xx++) if (A(xx, yy) === 255 && !skyWithin(xx, yy, 2)) inner.push(lum(xx, yy));
      }
      if (inner.length < 5) continue;
      inner.sort((a, b) => a - b);
      if (lum(x, y) - inner[inner.length >> 1] >= 40) rim++;
    }
  }
  return rim;
}


// Page left along the underside: in every column, the lowest pixel of opacity 200 or more against the
// solid paint three pixels above it, counted when it is 12 or more brighter. A pale dashed line of page
// along a grey belly is only 15 to 25 brighter than the paint above it, under the 40 of the count above,
// and the first two counts look for paler pixels still; this one finds it.
function underside({ w, h, px }) {
  const A = (x, y) => px[(y * w + x) * 4 + 3];
  const lum = (x, y) => { const o = (y * w + x) * 4; return 0.299 * px[o] + 0.587 * px[o + 1] + 0.114 * px[o + 2]; };
  let n = 0;
  for (let x = 0; x < w; x++) {
    let y = h - 1;
    while (y >= 0 && A(x, y) < 200) y--;
    if (y < 4 || A(x, y - 3) < 255) continue;
    if (lum(x, y) - lum(x, y - 3) >= 12) n++;
  }
  return n;
}

test('its picture: a cut-out at the working width, clear all round, no page left in the outline, nose left', () => {
  const file = path.join(ROOT, 'fids-current', PICTURE.replace(/^\//, ''));
  assert.ok(fs.existsSync(file), PICTURE + ' is on disk');
  const img = rgbaOf(file), { w, h, px } = img;
  assert.equal(w, 2272, 'scaled to the 2272 px of the other card pictures');
  assert.equal(h, 689, 'at the proportions of the squeezed drawing, cropped to its edges: 2272 x 689');
  const A = (x, y) => px[(y * w + x) * 4 + 3];
  for (const [x, y] of [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]]) assert.equal(A(x, y), 0, 'the corner at ' + x + ',' + y + ' is clear');
  const touches = { left: false, right: false, top: false, bottom: false };
  for (let y = 0; y < h; y++) { if (A(0, y) || A(1, y)) touches.left = true; if (A(w - 1, y) || A(w - 2, y)) touches.right = true; }
  for (let x = 0; x < w; x++) { if (A(x, 0) || A(x, 1)) touches.top = true; if (A(x, h - 1) || A(x, h - 2)) touches.bottom = true; }
  assert.deepEqual(touches, { left: true, right: true, top: true, bottom: true }, 'cropped to the drawing: no margin of page round it');
  let clear = 0, solid = 0, haze = 0;
  for (let i = 3; i < px.length; i += 4) { if (px[i] === 0) clear++; else if (px[i] === 255) solid++; else if (px[i] <= 6) haze++; }
  assert.ok(clear / (w * h) > 0.5, 'more than half the picture is sky (' + (100 * clear / (w * h)).toFixed(1) + '%)');
  assert.ok(solid / (w * h) > 0.3, 'and the aeroplane is solid (' + (100 * solid / (w * h)).toFixed(1) + '%)');
  assert.equal(haze, 0, 'no haze left off the outline');
  // NO PAGE LEFT IN THE OUTLINE. At a depth of three, the four counts of the 1987 727 come to 0, 19, 40
  // and 154. The first two are inside the limits of that card; the last two find drawn light (the top of
  // the fin fillet, the tip of the tailplane, the highlight on the nose, the light grey edge of the belly),
  // which stays at five and six (32 and 155, 31 and 152), so they are held at the numbers the note gives.
  // The one dot of page at two, 112 brighter than the paint above it, is gone: nothing along the
  // underside is 100 brighter than the paint three pixels above it.
  const dark = darkRim(img), pale = paleRim(img), bright = brightRim(img), under = underside(img);
  assert.ok(dark <= 5, 'light pixels on the outline of the dark paint: ' + dark);
  assert.ok(pale <= 25, 'pale pixels on the outline of the grey and dark paint: ' + pale);
  assert.ok(bright <= 45, 'outline pixels much brighter than the paint inside them: ' + bright + ' (54 at a depth of two)');
  assert.ok(under <= 160, 'columns brighter along the underside: ' + under + ' (184 at a depth of two)');
  const lum = (x, y) => { const o = (y * w + x) * 4; return 0.299 * px[o] + 0.587 * px[o + 1] + 0.114 * px[o + 2]; };
  let step = 0;
  for (let x = 0; x < w; x++) {
    let y = h - 1;
    while (y >= 0 && A(x, y) < 200) y--;
    if (y < 4 || A(x, y - 3) < 255) continue;
    step = Math.max(step, lum(x, y) - lum(x, y - 3));
  }
  assert.ok(step < 100, 'no dot of page along the underside: the largest step is ' + step.toFixed(1));
  const note = flat(NOTE);
  assert.match(note, /from the supplied drawing \(11479 x 3675, already cut out\), squeezed \(10797 x 3308/, 'the note names the drawing and the squeeze');
  assert.match(note, /at the depth of three pixels of the drawing/, 'and the depth');
  assert.match(note, /at depths 2, 3, 4 and 5: light pixels on the outline of the dark paint 2, 0, 0 and 0; pale pixels on the outline of the grey and dark paint 21, 19, 16 and 18; pixels of the outline 40 or more brighter than the paint just inside them 54, 40, 36 and 32; columns whose lowest solid pixel is 12 or more brighter than the paint three pixels above it 184, 154, 158 and 155/, 'and the four counts');
  assert.match(note, /\(2272 x 689\)/, 'and the size it comes out at');
  const readme = fs.readFileSync(path.join(ROOT, 'scripts', 'heritage-sky', 'README.md'), 'utf8');
  assert.match(readme, /card-cutout\.py 320RetroAC-squeezed\.png fids-current\/aircraft\/heritage\/air-canada-a320-ac87\.png 2272 10 3\n/, 'the README gives the command, depth and all');
  assert.match(readme, /scaled to 0\.97682 of its width with its height\s+kept, in premultiplied colour \(Pillow, LANCZOS\)/, 'and the squeeze before it');
  // NOSE LEFT, as every picture of the set: the fin, the tallest part, is at the right-hand end
  let top = 0; while (top < h && ![...Array(w).keys()].some((x) => A(x, top) >= 128)) top++;
  const finX = [...Array(w).keys()].filter((x) => A(x, top) >= 128);
  assert.ok(finX[0] > 0.8 * w, 'the top of the fin is at the right, so the nose is at the left (' + finX[0] + ' of ' + w + ')');
  assert.doesNotMatch(SRC.slice(SRC.indexOf('var PLANE_FACING = {'), SRC.indexOf('function _planeFacingFromSrc')), /heritage\//, 'no table of facings lists the archive pictures: the card sky is laid out for nose left');
});

test('its shape, as its note gives it: 9.09 long for its depth, the A320 at 9.07 after the squeeze', () => {
  const { w, h, px } = rgbaOf(path.join(ROOT, 'fids-current', PICTURE.replace(/^\//, '')));
  const A = (x, y) => px[(y * w + x) * 4 + 3];
  const depths = [];
  for (let x = Math.floor(0.14 * w); x <= Math.floor(0.26 * w); x++) {
    let y = 0;
    while (y < h && A(x, y) < 128) y++;
    const t = y;
    while (y < h && A(x, y) >= 128) y++;
    depths.push(y - t);
  }
  depths.sort((a, b) => a - b);
  const depth = depths[depths.length >> 1];
  assert.equal(depth, 250, 'the depth 14–26% behind the nose');
  assert.equal((w / depth).toFixed(2), '9.09', 'length over depth');
  assert.ok(Math.abs(w / depth - 37.57 / 4.14) / (37.57 / 4.14) < 0.01, 'within 1% of the A320, 37.57 m over 4.14 m');
  // the furthest aft point (the last column) is the tail cone, low on the picture, not the fin
  const aft = [];
  for (let y = 0; y < h; y++) if (A(w - 1, y) > 0) aft.push(y);
  assert.ok(aft.length && aft[0] > 0.5 * h, 'the last column is low: the tail cone (' + aft[0] + ' of ' + h + ')');
  assert.match(flat(NOTE), /\(the median of the columns, 250 px deep\), is 9\.09 to the tail cone, against 9\.07 for the A320/, 'the note gives it');
  assert.match(flat(NOTE), /THE SQUEEZE: as supplied the drawing is 9\.28 long for its depth/, 'and why it was squeezed');
});

test('the picture is in the build: under the folder the deploy serves, in the size it allows', () => {
  const wr = fs.readFileSync(path.join(ROOT, 'wrangler.jsonc'), 'utf8');
  assert.match(wr, /"assets":\s*\{[\s\S]*?"directory":\s*"fids-current"/, 'the deploy serves fids-current as its static assets');
  const size = fs.statSync(path.join(ROOT, 'fids-current', PICTURE.replace(/^\//, ''))).size;
  assert.ok(size > 100000 && size < 2 * 1024 * 1024, PICTURE + ' is a picture of card size (' + size + ' bytes)');
  const ignore = path.join(ROOT, 'fids-current', '.assetsignore');
  if (fs.existsSync(ignore)) {
    const pats = fs.readFileSync(ignore, 'utf8').split('\n').map((s) => s.trim()).filter((s) => s && !s.startsWith('#'));
    assert.ok(!pats.some((p) => /aircraft|heritage|\*\.png/.test(p)), 'and nothing keeps it out of the deploy');
  }
});
