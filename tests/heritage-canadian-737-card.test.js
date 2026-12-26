'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// FROM THE ARCHIVE — a Boeing 737-200 of Canadian Airlines, in the 1987 livery.
//
// A supplied side drawing, nose left: Canadian titles with the red goose,
// a navy belly and engines, a navy fin with light stripes and the red goose
// chevron, C-GMPW aft and 750 at the top of the fin. C-GMPW was a 737-275,
// c/n 22087, delivered to Pacific Western in June 1980, with Canadian from
// April 1987, and to Bahamasair as C6-BGL in December 1997. The drawing shows
// the scheme Canadian brought in in 1987, which no dated photograph found
// shows on this airframe (it is photographed in 1989 in the last Pacific
// Western scheme with Canadian titles), so the caption is the shape of the
// other aeroplane cards with the years of the TYPE with Canadian, 1987–2001,
// and prints no registration and no fleet number.
//
// THE PICTURE. The drawing came on a white page at 6848 x 2496, its outline
// smoothed over four to five of its pixels, and is cut at a depth of five.
// The counts of tests/heritage-727-87-card.test.js find, from five on, what
// is drawn (the white stripes of the fin at its outline, the mauve light
// along the navy belly, the grey tail cone), so this file holds their values
// at five and two counts of its own: no near-white page left on the outline
// beside dark paint, and no drawn light taken for page (see-through body).
//
// THE DECK. Straight after Air Nova, before the 1987 TriStar: it parts the
// Dream livery 747 and the 1987 TriStar at every other Canadian airport, so
// no pool has a widebody pair; four cards from the DC-10 at the Atlantic
// airports and three elsewhere.
// 2026-11-29 — then the Canadian Pacific 737 of 1986, the scheme this one was
// made from (tests/heritage-canadian-pacific-737-card.test.js), came in after
// the 1980 DC-9, three cards before this card at the Atlantic airports and two
// elsewhere (straight before it two 737-200s would meet): the pools are
// twenty-two and nineteen, and this card is five cards from the DC-10 at the
// Atlantic airports and four elsewhere. Where this card could go is asked of
// the deck as it was before that card came (LATER), and keeps its answer.
//
// tests/heritage-dream-card.test.js holds the set card for card (this card is
// in its frozen list); this file holds this card.
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const ROOT = path.resolve(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'fids-current', 'js', 'fids-core.js'), 'utf8');
const STORE = require('../fids-current/js/board-strings.js');

const KEY = 'canadian-airlines-737';
const PICTURE = '/aircraft/heritage/canadian-airlines-737.png';
const MARK = '/logos/past/canadian/canadian-airlines.svg';
const ENGLISH = 'Boeing 737-200 · 1987–2001 · 1987 livery';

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

test('the card: a Boeing 737-200 under the Canadian Airlines wordmark, in the Air Canada set', () => {
  const m = byKey[KEY];
  assert.ok(m, 'the card is in the deck');
  assert.equal(m.name, 'Canadian Airlines');
  assert.equal(m.file, MARK, 'the wordmark of Canadian Airlines');
  assert.equal(m.file, byKey['canadian-airlines'].file, 'the mark of the DC-10 card');
  assert.doesNotMatch(m.file, /partner/i, 'never the Partner lockup a feeder carried');
  assert.equal(m.aircraft, PICTURE);
  assert.equal(m.airports, '*CA', 'every Canadian airport, as the DC-10');
  for (const f of ['endorsement', 'endorsementName', 'heading', 'type', 'credit', 'gates', 'poster']) assert.equal(m[f], undefined, 'no ' + f);
  for (const f of [m.file, m.aircraft]) assert.ok(fs.existsSync(path.join(ROOT, 'fids-current', f.replace(/^\//, ''))), f + ' is on disk');
});

test('the note keeps to the checked facts, and says why the caption prints the years of the type', () => {
  const note = flat(NOTE);
  assert.match(note, /THE AEROPLANE DRAWN: C-GMPW, fleet 750, a Boeing 737-275/, 'the aeroplane drawn');
  assert.match(note, /c\/n 22087: the FAA type certificate data sheet A16WE, revision 64, lists 22087 under the 737-275/, 'its serial and where it is listed');
  assert.match(note, /Delivered new to Pacific Western in June 1980/, 'its delivery');
  assert.match(note, /to Canadian Airlines in April 1987/, 'to Canadian');
  assert.match(note, /to Bahamasair as C6-BGL in December 1997/, 'and its departure');
  assert.match(note, /THE LIVERY ON THIS AEROPLANE IS NOT DOCUMENTED/, 'the doubt, said');
  assert.match(note, /at Calgary on 8 May 1989 still in the last Pacific Western scheme with Canadian titles \(ABPic 1465958\)/, 'and the photograph it rests on');
  assert.match(note, /So the caption prints the years of the type with Canadian, not the 1987 to 1997 of this aeroplane, and no registration and no fleet number/, 'and what follows from it');
  assert.match(note, /it became an Air Canada subsidiary on 1 January 2001 with 43 737-200s still in its fleet/, 'the end of the years');
  assert.match(note, /IT FACES NOSE LEFT, as every picture of the set/, 'its facing, and nothing mirrored');
  assert.doesNotMatch(NOTE, /['"’`]/, 'no quote marks and no apostrophes in the note');
  assert.doesNotMatch(note, /\bCF-[A-Z]/, 'no CF- mark claimed');
});

// ── the words ──────────────────────────────────────────────────────────────

const CAPTION = {
  en: 'Boeing 737-200 · 1987–2001 · 1987 livery',
  fr: 'Boeing 737-200 · 1987–2001 · livrée de 1987',
  es: 'Boeing 737-200 · 1987–2001 · librea de 1987',
  de: 'Boeing 737-200 · 1987–2001 · Lackierung von 1987',
  it: 'Boeing 737-200 · 1987–2001 · livrea del 1987',
  pt: 'Boeing 737-200 · 1987–2001 · pintura de 1987',
  ja: 'ボーイング737-200 · 1987–2001 · 1987年塗装',
  zh: '波音737-200 · 1987–2001 · 1987年涂装',
  ar: 'بوينغ 737-200 · 1987–2001 · طلاء 1987'
};
const ARCHIVE_HEADING = { en: 'From the archive', fr: 'Depuis les archives', es: 'Del archivo', de: 'Aus dem Archiv', it: 'Dall’archivio',
                          pt: 'Do arquivo', ja: 'アーカイブより', zh: '档案回顾', ar: 'من الأرشيف' };

test('the caption: Boeing 737-200 · 1987–2001 · 1987 livery, the shape of the 727 lines in nine languages', () => {
  assert.deepEqual(Object.keys(CAPTION).sort(), STORE.LANGS.slice().sort(), 'all nine board languages');
  const e = STORE.entry('heritage:' + KEY), b727 = STORE.entry('heritage:air-canada-727-87'), cdn = STORE.entry('heritage:canadian-airlines');
  assert.ok(e, 'the caption is in the store');
  assert.equal(e.en, ENGLISH);
  assert.match(SRC, /'732':'Boeing 737-200'/, 'the type as the boards name it (IATA_AIRCRAFT, 732)');
  const seen = new Set();
  for (const l of STORE.LANGS) {
    const cap = e[l];
    assert.equal(cap, CAPTION[l], 'the line, in ' + l);
    const parts = cap.split(' · ');
    assert.equal(parts.length, 3, 'type · years · livery, in ' + l);
    assert.equal(cap, b727[l].replace('727-233', '737-200').replace('1974–1992', '1987–2001'), 'the 1987 727 line with the type and the years changed, in ' + l);
    assert.equal(parts[1], cdn[l].split(' · ')[1], 'the years of Canadian Airlines, as its DC-10 card prints them, in ' + l);
    assert.equal(parts[2], b727[l].split(' · ')[2], 'the 1987 livery in the words of the other cards, in ' + l);
    assert.deepEqual(cap.match(/\b(19|20)\d\d\b/g), ['1987', '2001', '1987'], 'the years of the type and the livery year, nothing else: not 1980, not 1997, in ' + l);
    assert.doesNotMatch(cap, /GMPW|C6-|\b750\b|22087|275|Bahamasair|Pacific|Canadian|カナディアン|加拿大|كنديان/, 'no registration, no fleet number, no model number and no airline in the line, in ' + l);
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

test('it runs on Air Canada pages at Canadian airports, within one turn of the deck, and nowhere else', () => {
  const b = board();
  for (const ia of ['YYZ', 'YUL', 'YVR', 'YHZ', 'YQM', 'YYT', 'YYC', 'YEG']) {
    for (const row of AC_ROWS) {
      b.at(ia, row);
      assert.ok(b.deck().includes('heritage'), `${row.flight} at ${ia}: the archive slot is there`);
      assert.ok(b.find(TURNS), `${row.flight} at ${ia}: and the 737 comes round`);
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

test('the card as drawn, in every language: From the archive, the caption, the wordmark and its picture over the sky', () => {
  const b = board();
  const html = b.at('YVR', AC_ROWS[0]).find(TURNS);
  assert.ok(html, 'an Air Canada gate at Vancouver comes to it');
  assert.match(html, /<div class="hcard-kicker"><span class="bs-h" lang="en">From the archive<\/span> &nbsp;\|&nbsp; <span class="bs-h" lang="fr">Depuis les archives<\/span><\/div>/, 'the archive heading');
  assert.match(html, /<img class="hcard-mark" src="\/logos\/past\/canadian\/canadian-airlines\.svg" alt="Canadian Airlines">/, 'the wordmark');
  assert.match(html, /<div class="hcard-sky" aria-hidden="true"/, 'the sky window');
  assert.match(html, /<img class="hcard-plane" src="\/aircraft\/heritage\/canadian-airlines-737\.png" alt=""/, 'the picture, over the sky');
  assert.match(html, /<div class="hcard-line"><span class="bs-h" lang="en">Boeing 737-200 · 1987⁠–⁠2001 · 1987 livery<\/span><\/div>/, 'the English line, the year range kept whole');
  assert.match(html, /<div class="hcard-line hcard-line-2"><span class="bs-h" lang="fr">Boeing 737-200 · 1987⁠–⁠2001 · livrée de 1987<\/span><\/div>/, 'and the French line');
  assert.doesNotMatch(html, /hcard-credit"|hcard-endorse|hcard-poster/, 'no credit line, no endorsement, no poster');
  assert.doesNotMatch(kicker(html) + ' ' + lineWords(html), /GMPW|\b750\b/, 'no registration and no fleet number in the words on the card');
  const yul = b.at('YUL', AC_ROWS[0]).find(TURNS);
  assert.match(yul, /<div class="hcard-kicker"><span class="bs-h" lang="fr">Depuis les archives<\/span>/, 'Montréal leads in French');
  assert.match(yul, /<div class="hcard-line"><span class="bs-h" lang="fr">Boeing 737-200 · 1987⁠–⁠2001 · livrée de 1987<\/span>/, 'the caption too');
  for (const l of STORE.LANGS) {
    const h = b.at('YEG', AC_ROWS[0], { langs: l === 'en' ? ['en', 'fr'] : [l, 'en'] }).find(TURNS);
    assert.ok(h, 'drawn in ' + l);
    const line = CAPTION[l].replace(/(\d)–(\d)/g, '$1⁠–⁠$2');
    assert.ok(h.includes('lang="' + l + '"' + (l === 'ar' ? ' dir="rtl"' : '') + '>' + line + '</span>'), 'the ' + l + ' line: ' + line);
    assert.ok(kicker(h).includes(ARCHIVE_HEADING[l]), 'under ' + ARCHIVE_HEADING[l]);
    assert.doesNotMatch(h.replace(/ onloadedmetadata="[^"]*"/, ''), /[{}]/, 'no placeholder left, in ' + l);
  }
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
  'air-canada-727-80': '727', 'air-canada-727-87': '727', [KEY]: '737', 'canadian-pacific-737': '737', 'air-canada-a320-87': 'A320'
};
// the cards that came after this one, on 2026-11-29 and (the 1987 A320) on 2026-12-26: the questions
// about where this card could go are asked of the deck as it was without them
const LATER = ['canadian-pacific-737', 'air-canada-a320-87'];
const FIN305 = ['air-canada-747-305-80', 'air-canada-747-305-2017', 'air-canada-747-305-93'];
const WIDE = new Set(['canadian-airlines', 'air-canada-767', 'air-canada-767-87', 'air-canada-l1011-87', 'air-canada-l1011-93', 'air-canada-a350-1000', ...FIN305]);
const DC9 = ['air-canada', 'air-canada-caps', 'air-canada-dc9-93'];
const poolOf = (order, ia) => order.filter((k) => { const mk = byKey[k]; return !mk.gates && (mk.airports === '*CA' || (Array.isArray(mk.airports) && mk.airports.includes(ia))); });
const ring = (pool) => pool.map((k, i) => [k, pool[(i + 1) % pool.length]]);
const dist = (pool, a, b) => { const gap = Math.abs(pool.indexOf(a) - pool.indexOf(b)); return Math.min(gap, pool.length - gap); };
const gaps = (pool) => { const at = FIN305.map((k) => pool.indexOf(k)).sort((x, y) => x - y); return [at[1] - at[0], at[2] - at[1], pool.length - at[2] + at[0]]; };
const widePairs = (pool) => ring(pool).filter(([a, b]) => WIDE.has(a) && WIDE.has(b)).map(([a, b]) => a + ' then ' + b);
// every spacing rule of the deck, in one pool, as tests/heritage-727-87-card.test.js holds them
const keepsRules = (pool) => {
  const n = pool.length, g = gaps(pool), w = pool.filter((k) => WIDE.has(k)).length, c = pool.indexOf('canadian-airlines');
  return ring(pool).every(([a, b]) => !(LIVERY[a] && LIVERY[a] === LIVERY[b]) && !(TYPE[a] && TYPE[a] === TYPE[b]))
    && Math.max(...g) - Math.min(...g) <= 1 && widePairs(pool).length === Math.max(0, 2 * w - n)
    && ![pool[(c + n - 1) % n], pool[(c + 1) % n]].some((k) => FIN305.includes(k))
    && DC9.every((k) => dist(pool, 'air-canada-dc9-2017', k) >= 3) && dist(pool, 'air-canada-dc8', 'air-canada-dc8-80') >= 7;
};

test('its place: straight after Air Nova, before the 1987 TriStar, where it parts the one widebody pair the deck had', () => {
  const keys = MARKS.map((k) => k.key);
  assert.equal(keys.indexOf(KEY), keys.indexOf('air-nova') + 1, 'straight after Air Nova');
  assert.equal(keys.indexOf(KEY) + 1, keys.indexOf('air-canada-l1011-87'), 'before the 1987 TriStar');
  // since the 1987 A320 (2026-12-26, LATER); twenty-two and nineteen before it, 8, 7 and 7 and 7, 6 and
  // 6, with the Canadian Pacific 737 (2026-11-29, LATER); twenty-one and eighteen before that, 7, 7 and 7
  // and 6, 6 and 6, four and three cards from the DC-10
  for (const [ia, n, spread, beside, dc10] of [
    ['YHZ', 23, [8, 8, 7], ['air-nova', 'air-canada-l1011-87'], 5],
    ['YVR', 20, [7, 7, 6], ['air-canada-747-305-2017', 'air-canada-l1011-87'], 4]
  ]) {
    const pool = poolOf(keys, ia);
    assert.equal(pool.length, n, ia + ': ' + n + ' cards');
    const at = pool.indexOf(KEY);
    assert.deepEqual([pool[(at + n - 1) % n], pool[(at + 1) % n]], beside, ia + ': its neighbours');
    assert.equal(pool.filter((k) => WIDE.has(k)).length, 9, ia + ': nine widebodies, the DC-10 counted (the 737 is not one)');
    assert.deepEqual(widePairs(pool), [], ia + ': no widebody pair');
    assert.deepEqual(gaps(pool), spread, ia + ': the three cards of fin 305, an even third of the pool');
    assert.equal(dist(pool, KEY, 'canadian-airlines'), dc10, ia + ': ' + dc10 + ' cards from the DC-10');
    assert.ok(keepsRules(pool), 'every rule of the deck at ' + ia);
  }
  // without it the pool of every other Canadian airport had its one pair: the Dream livery 747 then the 1987 TriStar
  // (the deck as it was before this card, so without the card that came after it, LATER)
  const without = keys.filter((k) => k !== KEY && !LATER.includes(k));
  assert.deepEqual(widePairs(poolOf(without, 'YVR')), ['air-canada-747-305-2017 then air-canada-l1011-87'], 'the pair it parts');
  // tried in every place, it keeps every rule in both pools only beside Air Nova: before it or after it
  const fits = new Set();
  for (let i = 0; i <= without.length; i++) {
    const order = without.slice(0, i).concat(KEY, without.slice(i));
    if (!keepsRules(poolOf(order, 'YHZ')) || !keepsRules(poolOf(order, 'YVR'))) continue;
    const yhz = poolOf(order, 'YHZ'), at = yhz.indexOf(KEY), n = yhz.length;
    fits.add(yhz[(at + n - 1) % n] + ' | ' + yhz[(at + 1) % n]);
  }
  assert.deepEqual([...fits].sort(), ['air-canada-747-305-2017 | air-nova', 'air-nova | air-canada-l1011-87'], 'beside Air Nova, on either side');
  // after it, the Dream livery 747 keeps its place straight before Air Nova, and the 737 is a card farther from the DC-10 at the Atlantic airports
  const before = without.slice(0, without.indexOf('air-nova')).concat(KEY, without.slice(without.indexOf('air-nova')));
  assert.equal(dist(poolOf(before, 'YHZ'), KEY, 'canadian-airlines'), 3, 'before Air Nova it would be three from the DC-10 at the Atlantic airports');
  assert.match(flat(NOTE), /Straight after Air Nova on purpose, before the 1987 TriStar: the one place that keeps every rule of the deck/, 'the note says where');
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

// The four counts of tests/heritage-727-87-card.test.js, as written there.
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
// Page left in the outline is near white; the drawn light of this drawing (the mauve reflection along
// the belly, the grey tail cone) is a mid tone. So: a pixel that shows (opacity 100 or more), on the
// outline (clear sky within one pixel), near white (every channel 170 or more), with solid dark paint
// (opacity 255, no channel over 110) within three pixels. The fin is left out: its white stripes run to
// its outline, drawn.
function nearPage({ w, h, px }) {
  let n = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (x > 0.84 * w && y < 0.62 * h) continue;
      const o = (y * w + x) * 4;
      if (px[o + 3] < 100 || px[o] < 170 || px[o + 1] < 170 || px[o + 2] < 170) continue;
      let sky = false, dark = false;
      for (let yy = Math.max(0, y - 1); yy <= Math.min(h - 1, y + 1) && !sky; yy++) {
        for (let xx = Math.max(0, x - 1); xx <= Math.min(w - 1, x + 1); xx++) if (px[(yy * w + xx) * 4 + 3] === 0) { sky = true; break; }
      }
      if (!sky) continue;
      for (let yy = Math.max(0, y - 3); yy <= Math.min(h - 1, y + 3) && !dark; yy++) {
        for (let xx = Math.max(0, x - 3); xx <= Math.min(w - 1, x + 3); xx++) {
          const k = (yy * w + xx) * 4;
          if (px[k + 3] === 255 && Math.max(px[k], px[k + 1], px[k + 2]) <= 110) { dark = true; break; }
        }
      }
      if (dark) n++;
    }
  }
  return n;
}
// Drawn light taken for page: body pixels (no clear sky within two) left partly see-through.
function seeThrough({ w, h, px }) {
  let n = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const a = px[(y * w + x) * 4 + 3];
      if (a <= 6 || a >= 250) continue;
      let sky = false;
      for (let yy = Math.max(0, y - 2); yy <= Math.min(h - 1, y + 2) && !sky; yy++) {
        for (let xx = Math.max(0, x - 2); xx <= Math.min(w - 1, x + 2); xx++) if (px[(yy * w + xx) * 4 + 3] === 0) { sky = true; break; }
      }
      if (!sky) n++;
    }
  }
  return n;
}

test('its picture: a cut-out at the working width, clear all round, the page out of its outline, nose left', () => {
  const file = path.join(ROOT, 'fids-current', PICTURE.replace(/^\//, ''));
  assert.ok(fs.existsSync(file), PICTURE + ' is on disk');
  const img = rgbaOf(file), { w, h, px } = img;
  assert.equal(w, 2272, 'scaled to the 2272 px of the other card pictures');
  assert.equal(h, 742, 'at the proportions of the drawing, cropped to its edges: 2272 x 742');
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
  // THE PAGE IS OUT. Near-white outline pixels beside dark paint: 19, 20 and 21 at depths two to four,
  // 3 at five. And no drawn light taken for page: see-through body pixels 184 at two, 316 at five, 742 at six.
  const page = nearPage(img), thru = seeThrough(img);
  assert.ok(page <= 5, 'near-white page left on the outline beside dark paint: ' + page);
  assert.ok(thru <= 400, 'body pixels left see-through, drawn light taken for page: ' + thru);
  // The counts of the 727 tests, at their values at five: from five on what they find is drawn.
  const dark = darkRim(img), pale = paleRim(img), bright = brightRim(img), under = underside(img);
  assert.ok(dark <= 40, 'light pixels on the outline of the dark paint: ' + dark + ' (103 at two)');
  assert.ok(pale <= 73, 'pale pixels on the outline, the white stripes of the fin at its edge: ' + pale + ' (98 at two)');
  assert.ok(bright <= 51, 'outline pixels much brighter than the paint inside them, the fin again: ' + bright + ' (489 at two)');
  assert.ok(under <= 332, 'belly columns brighter than the paint above, the mauve reflection and the tail cone: ' + under + ' (1403 at two)');
  const note = flat(NOTE);
  assert.match(note, /from the supplied drawing \(6848 x 2496, on a white page, every pixel opaque\)/, 'the note names the drawing');
  assert.match(note, /at the depth of five pixels of the drawing, the smallest depth that takes it out/, 'and the depth');
  assert.match(note, /at depths 2, 3, 4 and 5: light pixels on the outline of the dark paint 103, 12, 5 and 5; pale pixels on the outline of the grey and dark paint 98, 86, 75 and 73; pixels of the outline 40 or more brighter than the paint just inside them 489, 86, 72 and 51; columns whose lowest solid pixel is 12 or more brighter than the paint three pixels above it 1403, 806, 514 and 332/, 'and the four counts');
  assert.match(note, /\(2272 x 742\)/, 'and the size it comes out at');
  const readme = fs.readFileSync(path.join(ROOT, 'scripts', 'heritage-sky', 'README.md'), 'utf8');
  assert.match(readme, /card-cutout\.py Canadian-732\.png fids-current\/aircraft\/heritage\/canadian-airlines-737\.png 2272 10 5\n/, 'the README gives the command, depth and all');
  // NOSE LEFT: the top of the fin, the tallest part, is at the right-hand end
  let top = 0; while (top < h && ![...Array(w).keys()].some((x) => A(x, top) >= 128)) top++;
  const finX = [...Array(w).keys()].filter((x) => A(x, top) >= 128);
  assert.ok(finX[0] > 0.8 * w, 'the top of the fin is at the right, so the nose is at the left (' + finX[0] + ' of ' + w + ')');
  assert.doesNotMatch(SRC.slice(SRC.indexOf('var PLANE_FACING = {'), SRC.indexOf('function _planeFacingFromSrc')), /heritage\//, 'no table of facings lists the archive pictures');
});

test('its shape, as its note gives it: 7.81 long for its depth to the tip of the tailplane, 3.8% short of a 737-200', () => {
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
  assert.equal(depth, 291, 'the depth 14–26% behind the nose');
  assert.equal((w / depth).toFixed(2), '7.81', 'length over depth');
  // the furthest aft point (the last column) is the tip of the tailplane, mid height, not the fin
  const aft = [];
  for (let y = 0; y < h; y++) if (A(w - 1, y) > 0) aft.push(y);
  assert.ok(aft.length && aft[0] > 0.4 * h && aft[aft.length - 1] < 0.7 * h, 'the last column is the tailplane tip, at mid height');
  // against the 737-200: 30.53 m overall over the 3.76 m (148 in) fuselage width, taken as its depth
  const real = 30.53 / 3.76;
  assert.ok(Math.abs(w / depth / real - 1) < 0.04, 'within the 4% the boards allow (' + (100 * (1 - w / depth / real)).toFixed(1) + '% short)');
  assert.match(flat(NOTE), /is 7\.81 to the furthest aft point, the tip of the tailplane/, 'the note gives it');
  assert.match(flat(NOTE), /Against 8\.12 for the 737-200 \(30\.53 m overall over the 3\.76 m, 148 in, published width of the 737 fuselage, taken here as its depth, as on the 747 cards\) it is 3\.8% short, inside the 4% the boards allow, so it is used as drawn/, 'and what it is set against');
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
