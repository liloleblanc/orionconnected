'use strict';

// ══════════════════════════════════════════════════════════════════════════
// THINGS TO SEE AND PLACES TO EAT (the places part of
// fids-current/js/hotel-list-card.js, data/places/*.json), v24264
//
// The cards of the hotel lists for the things to see and places to eat of a
// city (Moncton first), by category: a name, a street address and a telephone
// a line, no logo, one scan code a card to the whole list in the phone app.
// Every fact was read on the site of the place or of its city, with the day.
// On since v24267: the gates of flights that go to Moncton, or stop there
// (PLACES_ON). The review link shows them on any gate.
// ══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const SITE = path.join(ROOT, 'fids-current');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const B = require(path.join(SITE, 'js/board-strings.js'));
const RT = require(path.join(ROOT, 'scripts/places/build-runtime.js'));
const SRC = read('fids-current/js/hotel-list-card.js');
const CORE = read('fids-current/js/fids-core.js');
const APP = read('fids-current/app.html');
const LANGS = ['en', 'fr', 'es', 'de', 'it', 'pt', 'ja', 'zh', 'ar'];
const DOC = JSON.parse(read('scripts/places/data/yqm.json'));
const RUN = JSON.parse(read('fids-current/data/places/yqm.json'));
const SWITCH = 'var PLACES_ON = true;';
const DEC = new Date(2026, 11, 18, 12), JUL = new Date(2026, 6, 20, 12), JAN = new Date(2027, 0, 20, 12);

// The module on a board of its own: its globals; off, the switch turned off.
function board(g, off) {
  const ctx = Object.assign({
    BoardStrings: B, URLSearchParams, Intl, Promise,
    location: { search: '', hostname: 'orionconnected.com', origin: 'https://orionconnected.com' },
    _gateIata: 'YYZ', _gateMapCity: (c) => ({ YQM: 'Moncton', YYZ: 'Toronto' })[c] || c,
    langs: ['en', 'fr'], _gateAccorPass: 0
  }, g || {});
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(off ? SRC.replace(SWITCH, SWITCH.replace('true', 'false')) : SRC, ctx);
  ctx.HotelListCard.placesPut('YQM', RUN);
  return ctx.HotelListCard;
}
const H = board();
const build = (L, o) => H.buildPlaces(RUN, L, Object.assign({ date: DEC, home: 'YYZ', all: true }, o || {}));
const views = (html) => html.split('<div class="axr-page hlc-view').slice(1);
const areas = (html) => views(html).map((v) => /data-area="([a-z]+)"/.exec(v)[1]);
const text = (html) => html.replace(/<[^>]*>/g, ' ').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ');

test('every listed place has its facts, the page each was read on, and the day', () => {
  assert.deepEqual([DOC.schema, DOC.iata], [1, 'YQM']);
  assert.deepEqual(Array.from(H.PLACES), ['YQM'], 'Moncton only');
  assert.deepEqual(RT.CITIES, ['yqm']);
  assert.deepEqual(RT.problems(DOC), []);
  const ids = new Set();
  for (const p of DOC.places) {
    assert.ok(/^[a-z0-9-]+$/.test(p.id) && !ids.has(p.id), p.id + ': a unique id');
    ids.add(p.id);
    assert.ok(H.PLACE_AREAS[p.group].includes(p.area), p.id + ': its category is in its group');
    assert.ok(p.name && p.address.street && DOC.towns.includes(p.address.town), p.id + ': name and address');
    assert.equal(p.address.display, p.address.street + ', ' + p.address.town);
    assert.match(p.phone, /^\(\d{3}\) \d{3}-\d{4}$/, p.id);
    assert.match(p.website, /^https:\/\/[^\s"'<>]+$/, p.id);
    if (p.names) assert.ok(p.names.en === p.name && p.names.fr && p.names.fr !== p.names.en, p.id + ': a pair is two names');
    for (const f of Object.values(p.verified)) {
      assert.match(f.source, /^https:\/\//, p.id);
      // never a map service, a review site or a directory
      assert.doesNotMatch(f.source, /google|tripadvisor|yelp|facebook|yellowpages|wikipedia/i, p.id);
    }
  }
  // ten to fifteen of each on the cards today, one line for a name
  const on = (g, d) => H.placeCards(RUN, d).filter((c) => c.group === g).flatMap((c) => c.hotels);
  for (const g of ['see', 'eat']) assert.ok(on(g, DEC).length >= 10 && on(g, DEC).length <= 15, g + ': ' + on(g, DEC).length);
  const names = DOC.places.map((p) => p.name);
  assert.equal(new Set(names).size, names.length, 'no name twice');
  // what was left out says why
  assert.ok(DOC.excluded.length > 10);
  for (const e of DOC.excluded) { assert.ok(e.name && e.reason && e.kind, e.name); assert.ok(!names.includes(e.name), e.name + ' is not listed'); }
  // an address shown with a town its page does not print says where the town was read
  const fundy = DOC.places.find((p) => p.id === 'fundy-national-park').verified;
  assert.ok(/8642 Route 114/.test(fundy.street.note) && fundy.town.verified === true && /Alma/.test(fundy.town.note));
  // a French name comes from the place or from its city, never from a menu or a page about something else
  assert.match(DOC.places.find((p) => p.id === 'avenir-centre').verified.name_fr.source, /\/centre-avenir$/);
  // a site that refused an automated reader is the source of nothing
  for (const r of DOC.refused) for (const p of DOC.places) for (const f of Object.values(p.verified)) assert.ok(!f.source.startsWith(r.site), p.id + ' rests on ' + r.site);
});

test('nobody is first by choice: by town, then by name', () => {
  const key = (p) => p.name.replace(/^The /, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  for (const a of Object.keys(H.PLACE_HEAD)) {
    const list = DOC.places.filter((p) => p.area === a);
    assert.ok(list.length, a);
    for (let i = 1; i < list.length; i++) {
      const t = [list[i - 1], list[i]].map((p) => DOC.towns.indexOf(p.address.town));
      assert.ok(t[0] < t[1] || (t[0] === t[1] && key(list[i - 1]) < key(list[i])), a + ': ' + list[i - 1].name + ' before ' + list[i].name);
    }
  }
});

test('guest information, not advertising: no price, offer, rating or hours, and no bar, alcohol, oil or gas', () => {
  const slim = read('fids-current/data/places/yqm.json');
  assert.doesNotMatch(slim, /\$|%|\bfree\b|\bsale\b|\boffer|\bstars?\b|rating|\bhours\b|\bpub\b|brew|tavern|\bwine\b|refiner|\boil\b|petrol/i);
  // the one word allowed is inside a trade name
  for (const p of DOC.places) assert.ok(!/\bbar\b/i.test(p.name) || p.name === 'The Keg Steakhouse + Bar', p.name);
  for (const k of Object.values(H.PLACE_HEAD)) assert.doesNotMatch(B.STR[k].en, /bar|pub|beer|wine/i, k);
});

test('the site serves the slim copy the build step makes, with no source in it', () => {
  assert.equal(read('fids-current/data/places/yqm.json'), RT.render(DOC), 'run node scripts/places/build-runtime.js');
  assert.doesNotMatch(read('fids-current/data/places/yqm.json'), /"(source|verified|excluded|refused|checked|note|other_addresses)"/);
  // the same cards from both, on every day of a year
  for (let d = 0; d < 366; d++) {
    const when = new Date(2028, 0, 1 + d, 12);
    const ids = (doc) => H.placeCards(doc, when).map((c) => c.area + ':' + c.hotels.map((h) => h.id).join(','));
    assert.deepEqual(ids(RUN), ids(DOC), when.toDateString());
  }
});

test('nothing closed for the season, nothing held back, nothing unverified', () => {
  const ids = (d, doc) => H.placeCards(doc || RUN, d).flatMap((c) => Array.from(c.hotels, (h) => h.id));
  for (const shut of ['magnetic-hill-illusion', 'parlee-beach', 'thomas-williams-house']) {
    assert.ok(!ids(DEC).includes(shut), shut + ' is closed in December');
    assert.ok(ids(JUL).includes(shut), shut + ' is open on 20 July');
  }
  // a season over the new year
  assert.ok(ids(DEC).includes('magnetic-hill-zoo') && !ids(JAN).includes('magnetic-hill-zoo'));
  const seasonal = DOC.places.filter((p) => !p.season.year_round);
  assert.ok(seasonal.length >= 4 && seasonal.every((p) => p.season.year === 2026), 'the year its days were printed for');
  // a place held back, or with a fact not verified, never reaches the site
  const held = JSON.parse(JSON.stringify(DOC));
  held.places[0].listed = false; held.places[0].not_listed_reason = 'a check';
  assert.ok(!RT.slim(held).places.some((p) => p.id === held.places[0].id));
  assert.ok(!ids(DEC, held).includes(held.places[0].id));
  for (const f of ['name', 'street', 'phone', 'status']) {
    const bad = JSON.parse(JSON.stringify(DOC));
    bad.places[1].verified[f].verified = false;
    assert.equal(RT.problems(bad).length, 1, f + ' not verified stops the build step');
  }
});

test('a category with one place open has no card on a gate, and the phone still lists it', () => {
  assert.equal(H.PLACES_MIN, 2);
  // in January the zoo is closed, so Sky Zone is alone under Family outings
  const alone = H.placeCards(RUN, JAN).find((c) => c.area === 'outings');
  assert.deepEqual(Array.from(alone.hotels, (h) => h.id), ['sky-zone'], 'the phone lists it');
  assert.ok(!areas(build(['en', 'fr'], { date: JAN })).includes('outings'), 'not under the review link');
  assert.deepEqual(areas(H.buildPlaces(RUN, ['en', 'fr'], { date: JAN, pass: 0 })), ['museums', 'nature', 'shows'], 'not on a gate');
  assert.ok(areas(build(['en', 'fr'])).includes('outings'), 'two places in December: the card is there');
  // no day of the year leaves a card of one line, or a pass with no card
  for (let d = 0; d < 366; d++) for (const pass of [0, 1]) {
    const v = views(H.buildPlaces(RUN, ['en'], { date: new Date(2028, 0, 1 + d, 12), pass }));
    assert.ok(v.length >= 2 && v.every((x) => x.split('<li ').length > 2), 'day ' + d + ', pass ' + pass);
  }
  // a group with no card of its own gives its pass to the other; nothing at all is an empty slot
  const few = (keep) => Object.assign({}, RUN, { places: RUN.places.filter(keep) });
  const eatOnly = few((p) => H.PLACE_AREAS.eat.includes(p.area) || p.id === 'sky-zone');
  assert.deepEqual(areas(H.buildPlaces(eatOnly, ['en'], { date: JAN, pass: 0 })), Array.from(H.PLACE_AREAS.eat));
  assert.equal(H.buildPlaces(few((p) => p.id === 'sky-zone'), ['en'], { date: JAN, all: true }), '');
});

test('on by default: the gates of flights to Moncton show the cards, no other gate; the review link shows them on any', () => {
  // a change of the switch updates SWITCH, above, and this test with it
  assert.equal(SRC.split(SWITCH).length, 2, 'the switch is one line');
  assert.equal(H.PLACES_ON, true);
  const flight = { _gateCurrentFlight: { _locIata: 'YQM' } }, other = { _gateCurrentFlight: { _locIata: 'YOW' } };
  // a flight that goes to Moncton, or stops there as for the hotels; a hub, another city with a
  // hotel list, a city with none, no flight, and a departure from Moncton show none
  assert.equal(board(flight).placesDue(), true, 'a flight to Moncton');
  assert.equal(board({ _gateCurrentFlight: { _locIata: 'YVR' }, _flightLegs: () => ['YQM', 'YVR'] }).placesDue(), true, 'a stop in Moncton counts, as for the hotels');
  for (const cf of [null, {}, { _locIata: 'YHZ' }, { _locIata: 'YYZ' }, { _locIata: 'YOW' }]) assert.equal(board({ _gateCurrentFlight: cf }).placesDue(), false, JSON.stringify(cf));
  assert.equal(board({ _gateIata: 'YQM', _gateCurrentFlight: { _locIata: 'YUL' } }).placesDue(), false, 'not on a departure from Moncton');
  const at = (q, g) => Object.assign({ location: { search: q, hostname: 'orionconnected.com', origin: 'https://orionconnected.com' } }, g || {});
  assert.equal(board(at('?placelist=YQM')).placesDue(), true, 'the review link, on any gate');
  for (const q of ['?placelist=YHZ', '?placelist=', '?placelist=toolong', '?hotellist=YQM']) assert.equal(board(at(q, other)).placesDue(), false, q + ' is no link to them');
  // the line turned off: the review link alone
  assert.equal(board(flight, true).placesDue(), false);
  assert.equal(board(at('?placelist=YQM'), true).placesDue(), true);
  // the list is asked for only where it is due, once, from this site: a gate to another city asks
  // for nothing, and until it is in the slot is passed over
  const asked = [];
  const net = { fetch: (u) => { asked.push(u); return new Promise(() => {}); } };
  const bare = (g) => {
    const ctx = Object.assign({ BoardStrings: B, URLSearchParams, Intl, Promise, location: { search: '' } }, net, g);
    ctx.window = ctx; vm.createContext(ctx); vm.runInContext(SRC, ctx);
    return ctx.HotelListCard;
  };
  bare(other).placesDue();
  assert.deepEqual(asked, []);
  const wait = bare(flight);
  assert.deepEqual([wait.placesDue(), wait.placesDue()], [false, false], 'not before its list is in');
  assert.deepEqual(asked, ['/data/places/yqm.json']);
});

test('one group a pass of the deck, things to see then places to eat; the review link shows every card', () => {
  const see = Array.from(H.PLACE_AREAS.see), eat = Array.from(H.PLACE_AREAS.eat);
  const on = (pass) => areas(H.buildPlaces(RUN, ['en', 'fr'], { date: JUL, pass }));
  assert.deepEqual([on(0), on(1), on(2)], [see, eat, see]);
  assert.deepEqual(areas(build(['en', 'fr'], { date: JUL })), see.concat(eat));
  // as long as its cards at the ten seconds of the pager: never longer than the hotel lists
  const g = { _gateCurrentFlight: { _locIata: 'YQM' } };
  for (const pass of [0, 1]) assert.equal(board(Object.assign({ _gateAccorPass: pass }, g)).placesDwellMs(), 44000);
  // five lines a card; the sixth of the parks comes when the group comes round again
  const nature = (pass) => views(H.buildPlaces(RUN, ['en'], { date: JUL, pass })).find((v) => v.includes('data-area="nature"'));
  for (const pass of [0, 2]) assert.equal((nature(pass).match(/<li /g) || []).length, 5);
  assert.ok(!nature(0).includes('fundy-national-park') && nature(2).includes('fundy-national-park'));
});

test('a screen that loads the gate afresh each visit gets both groups in turn, and a wall gate still alternates', () => {
  const at = (r, pass) => {
    const M = Object.create(Math); M.random = () => r;
    return board({ Math: M, _gateAccorPass: pass }).placesPass();
  };
  const group = (pass) => areas(H.buildPlaces(RUN, ['en'], { date: JUL, pass }))[0];
  const see = H.PLACE_AREAS.see[0], eat = H.PLACE_AREAS.eat[0];
  // pass 0 on two loads: the start of each load picks the group
  assert.deepEqual([group(at(0, 0)), group(at(0.001, 0))], [see, eat]);
  // one load, pass after pass: never the same group twice running
  for (const r of [0, 0.001, 0.5, 0.999]) assert.notEqual(group(at(r, 0)), group(at(r, 1)), 'start ' + r);
  // in the frame of a rotating screen, half the starts have the places before the hotel lists, and
  // each group gets both; a wall gate, which is the top window, never does
  const start = (n, frame) => {
    const M = Object.create(Math); M.random = () => (n + 0.5) / 1000;
    const r = board(Object.assign({ Math: M, _gateAccorPass: 0 }, frame)); return [r.placesFirst(), group(r.placesPass())];
  };
  assert.deepEqual([0, 1, 2, 3].map((n) => start(n, { self: {}, top: {} })), [[false, see], [false, eat], [true, see], [true, eat]]);
  assert.deepEqual([0, 1, 2, 3].map((n) => start(n)[0]), [false, false, false, false]);
  // the length of the slot and the cards drawn use the same turn
  assert.match(SRC, /placesShown\(placesGet\(c\), \{ pass: placesPass\(\)/);
  assert.match(SRC, /buildPlaces\(placesGet\(c\), boardPair\(\), \{ pass: placesPass\(\)/);
});

test('a card: the city, the category in each language, the names, the scan code, no logo cell, no advertising', () => {
  const html = build(['en', 'fr']);
  const v = views(html);
  assert.equal(v.length, 8);
  assert.equal((html.match(/hlc-list--bare/g) || []).length, 8, 'no logo cell on any card');
  assert.doesNotMatch(html, /hlc-img|hlc-mark|hlc-drive|<img/, 'no logo, no mark');
  const m = v[0];
  assert.ok(m.indexOf('Museums and galleries') < m.indexOf('Musées et galeries'), 'English first on an English-first board');
  assert.match(m, /data-qr-url="https:\/\/orionconnected\.app\/app\?ap=YYZ&amp;places=YQM&amp;area=museums"/);
  // the official names, both, in the order of the board; one name where there is one
  const row = (x, id) => x.split('<li ').find((r) => r.includes('data-hotel="' + id + '"'));
  assert.match(text(row(m, 'resurgo-place')), /Resurgo Place Place Resurgo 20 Mountain Road, Moncton \(506\) 856-4383/);
  assert.match(text(row(views(build(['fr', 'en']))[0], 'resurgo-place')), /Place Resurgo Resurgo Place/, 'French first');
  assert.ok(!row(m, 'galerie-cohen').includes('hlc-also'));
  for (const L of [['fr'], ['ja'], ['de', 'ja']]) assert.ok(!build(L).includes('hlc-also'), L + ': one name');
  assert.ok(row(views(build(['fr']))[0], 'resurgo-place').includes('Place Resurgo') && !build(['fr']).includes('Resurgo Place<'));
  assert.ok(build(['ja']).includes('Resurgo Place'), 'the English name where the board speaks neither');
  // the foot says what the list is, in each language
  for (const lg of ['en', 'fr']) assert.ok(text(m).includes(B.bs('hotelsNoEndorse', lg)), lg);
  // every name and address is marked as written, by the lines approved for the hotels: none of its own
  assert.equal((SRC.match(/translate="no"/g) || []).length, 2, 'the two approved lines of the module, and no other');
  for (const p of RUN.places) assert.ok(!p.name.includes('<'));
});

test('no type under 18 px at 1680x1050, whatever the number of lines, and fewer lines are larger', () => {
  const CSS = read('fids-current/css/hotel-list-card.css');
  const m = /\.hlc--places \.hlc-list\{ --hlc-name:calc\(\(([\d.]+) - ([\d.]+) \* var\(--hlc-rows\)\) \* var\(--hlc-px\)\); --hlc-info:calc\(\(([\d.]+) - ([\d.]+) \* var\(--hlc-rows\)\) \* var\(--hlc-px\)\); \}/.exec(CSS);
  assert.ok(m);
  // the lines share the whole height of the list, two of them half each: no empty half
  assert.match(CSS, /\.hlc--places \.hlc-row\{ flex:1 1 0; max-height:50%; \}/);
  const size = (rows) => [m[1] - m[2] * rows, m[3] - m[4] * rows];
  assert.deepEqual(size(H.PER_CARD), [28, 20], 'a full card reads as a hotel card');
  for (let rows = 1; rows < H.PER_CARD; rows++) { assert.ok(size(rows)[0] > size(rows + 1)[0] && size(rows)[1] > size(rows + 1)[1]); assert.ok(size(rows)[1] >= 18); }
  // the fitter never takes a name under seven tenths of itself, nor anything under the floor
  assert.ok(0.7 * size(H.PER_CARD)[0] >= 18 && H.FLOOR === 18);
  for (const v of views(build(['en', 'fr']))) assert.equal(Number(/--hlc-rows:(\d)/.exec(v)[1]), (v.match(/<li /g) || []).length);
});

test('every word is in the store in nine languages, and each language reads its own', () => {
  const keys = Object.values(H.PLACE_HEAD).concat(Object.values(H.PLACE_TITLE), ['hotelsNoEndorse', 'hotelListScan', 'hotelCall']);
  assert.equal(keys.length, 13);
  for (const k of keys) for (const l of LANGS) assert.ok(B.STR[k] && typeof B.STR[k][l] === 'string' && B.STR[k][l].trim(), k + ' ' + l);
  for (const k of Object.values(H.PLACE_TITLE)) for (const l of LANGS) assert.ok(B.STR[k][l].includes('{CITY}'), k + ' ' + l);
  for (const l of LANGS) {
    const html = build([l]), t = text(html);
    for (const k of Object.values(H.PLACE_HEAD)) assert.ok(t.includes(B.bs(k, l)), k + ' ' + l);
    assert.ok(html.includes('lang="' + l + '"'));
    assert.equal(/dir="rtl"/.test(html), l === 'ar', l + ': right to left only in Arabic');
  }
  // the list goes out to Shediac, Memramcook and Alma, so a title never says the city alone
  for (const k of Object.values(H.PLACE_TITLE)) assert.deepEqual([B.STR[k].en.includes('in and around {CITY}'), B.STR[k].fr.includes('à {CITY} et aux environs'), B.STR[k].de.includes('im Raum {CITY}')], [true, true, true], k);
  // a heading that is the same word in both languages is said once
  const r = views(build(['en', 'fr'])).find((v) => v.includes('data-area="restaurants"'));
  assert.equal(text(r).split(/\bRestaurants\b/).length - 1, 1);
});

test('the deck: a slot of its own right after the hotel lists, absent when not due, every other slide as it was', () => {
  const i = CORE.indexOf('function _buildGateAdSlideList(');
  let d = 0, end = -1;
  for (let k = CORE.indexOf('{', i); k < CORE.length; k++) { if (CORE[k] === '{') d++; else if (CORE[k] === '}' && !--d) { end = k + 1; break; } }
  const deck = (places, hotels, first) => {
    const ctx = {
      window: { _gateCurrentAirline: 'AC', _gateCurrentFlight: null, _gateAccorPass: 0 },
      document: { documentElement: { classList: { contains: () => false } } }, location: { search: '' }, URLSearchParams,
      getGateAds: () => [{ headline: 'airline 1' }, { isAccorHotel: true, hotelId: 'A' }, { isAccorHotel: true, hotelId: 'B' }],
      HotelListCard: { due: () => hotels, placesDue: () => places, placesFirst: () => !!first }
    };
    vm.createContext(ctx);
    vm.runInContext(CORE.slice(i, end) + '\nthis.deck = _buildGateAdSlideList();', ctx);
    return Array.from(ctx.deck, (s) => s.type);
  };
  const both = deck(true, true), none = deck(false, true);
  assert.ok(!none.includes('placelist'));
  assert.equal(both.indexOf('placelist'), both.indexOf('hotellist') + 1);
  assert.deepEqual(both.filter((t) => t !== 'placelist'), none);
  // a rotating screen leaves as the hotel lists end: there, every second load has the places first
  const first = deck(true, true, true);
  assert.equal(first.indexOf('placelist'), first.indexOf('hotellist') - 1);
  assert.deepEqual(first.filter((t) => t !== 'placelist'), none);
  const alone = deck(true, false);
  assert.equal(alone.filter((t) => t === 'placelist').length, 1, 'without the hotel lists, still there once');
  assert.match(CORE, /slide\.type === 'placelist'\) \{\n[^\n]*\n[^\n]*\n\s*if \(typeof HotelListCard !== 'undefined' && HotelListCard\.renderPlaces\(el\)\) return;/);
  assert.match(CORE, /if \(slide\.type === 'placelist'\) return \(typeof HotelListCard !== 'undefined' && HotelListCard\.placesDwellMs\(\)\) \|\| 44000;/);
});

test('the phone app: the whole list by group and category, a button to call and one for the website, hotels untouched', () => {
  const cut = (name) => {
    const a = APP.indexOf('function ' + name + '(');
    let n = 0;
    for (let k = APP.indexOf('{', a); k < APP.length; k++) { if (APP[k] === '{') n++; else if (APP[k] === '}' && !--n) return APP.slice(a, k + 1); }
    throw new Error(name);
  };
  const run = async (L, openIt) => {
    const el = {};
    const shown = new Set();
    for (const id of ['hlBody', 'hlTtl']) el[id] = { innerHTML: '', textContent: '' };
    el.hotels = { classList: { contains: (k) => shown.has(k), add: (k) => shown.add(k), remove: (k) => shown.delete(k) }, setAttribute() {} };
    const ctx = {
      HotelListCard: H, BoardStrings: B, URL, AIRPORTS: { YQM: { tz: 'America/Moncton' } }, AIRPORT_COORDS: {},
      langRes: () => L, esc: B.esc, placeOf: (c) => ({ c: c === 'YQM' ? 'Moncton' : c }), HL_GLOBE: '',
      document: { getElementById: (id) => el[id] || null }, history: { pushState() {}, back() {}, state: null }, _coords: () => Promise.resolve()
    };
    ctx.window = ctx;
    vm.createContext(ctx);
    vm.runInContext("let HL_CITY='',HL_AREA='',HL_FIND=false,HL_WHERE='',HL_PLACES=false;\n"
      + ['hlIco', 'hlTel', 'hlHost', 'hlWeb', 'renderHotels', 'openHotelSearch', 'openHotels', 'openPlaces', 'closeHotels'].map(cut).join('\n')
      + '\nthis.state = () => [HL_CITY, HL_AREA, HL_PLACES];', ctx);
    openIt(ctx);
    await new Promise((r) => setImmediate(r));
    return { ctx, el, shown };
  };
  return (async () => {
    for (const L of ['en', 'fr', 'ja', 'ar']) {
      const { ctx, el } = await run(L, (c) => c.openPlaces('yqm', 'seafood'));
      assert.deepEqual(Array.from(ctx.state()), ['YQM', 'seafood', true]);
      const html = el.hlBody.innerHTML, t = text(html);
      assert.equal(el.hlTtl.textContent, 'Moncton');
      for (const k of Object.values(H.PLACE_TITLE)) assert.ok(t.includes(B.fmt(k, L, { CITY: 'Moncton' }, true)), k + ' ' + L);
      for (const k of ['placesMuseums', 'placesSeafood', 'placesRestaurants', 'hotelsNoEndorse']) assert.ok(t.includes(B.bs(k, L)), k + ' ' + L);
      assert.ok(html.includes('id="hl-seafood"') && html.includes('href="tel:+15063893474"') && html.includes('href="https://www.skipperjacks.ca/"'));
      assert.ok(t.includes(L === 'fr' ? 'Parc national Fundy' : 'Fundy National Park'), 'the name in the language of the phone');
      ctx.closeHotels();
      assert.equal(ctx.state()[2], false);
    }
    // a city with no list of places opens nothing; the hotels open as before
    const none = await run('en', (c) => c.openPlaces('YHZ', ''));
    assert.ok(!none.shown.has('show'));
    const hot = await run('en', (c) => c.openHotels('YQM', 'downtown', ''));
    assert.deepEqual(Array.from(hot.ctx.state()), ['YQM', 'downtown', false]);
    assert.equal(hot.el.hlTtl.textContent, B.fmt('hotelsInCity', 'en', { CITY: 'Moncton' }, true));
    assert.match(APP, /else if\(q\.get\('places'\)\)openPlaces\(q\.get\('places'\),q\.get\('area'\)\|\|''\);/);
  })();
});

test('the rendered language check reads every card under the review pin, in every language', () => {
  const W = read('tests/render/words.mjs');
  assert.match(W, /searchParams\.set\('placelist', 'YQM'\)/);
  assert.match(W, /for \(let pg = 0; pg < n; pg\+\+\) \{\s*await evalv\(PLACES_PAGE\(pg\)\);/);
});

test('a scan opens the phone list clear of the top bar, and the place is set again once the type is in', () => {
  const APP = read('fids-current/app.html');
  assert.match(APP, /\.hl-sec\{[^}]*scroll-margin-top:72px;/);
  assert.match(APP, /\.hl-g\{text-wrap:balance;\}/, 'a title of two lines is not left with one word on the second');
  assert.match(APP, /\.hl-g\{scroll-margin-top:72px;\}/, 'the title of a group stands clear of the bar as a category does');
  const open = APP.slice(APP.indexOf('function openPlaces('), APP.indexOf('function closeHotels('));
  assert.match(open, /document\.fonts\.ready\.then\(function\(\)\{if\(!moved&&HL_PLACES&&HL_AREA===area\)go\(\);\}\)/);
});
