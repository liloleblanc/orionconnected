'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// ONE VIDEO EVERY SO OFTEN AT THE GATES (v24277).
//
// How often a video plays is a setting of the airport (videoEvery): every round
// of the ads as before, one every 10, 15 (usual), 30 or 60 minutes, or none. The
// deck keeps its slides; one that is not due is passed over, as the weather is.
// Counted on each screen from the end of the last video break that was seen.
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const { page, CORE, topFn, EN, FR, T0, MIN, list, film, upload, picture, flight, assertClean } = require('./gate-video-page.js');

const YT = (n) => film('film' + n, String(n).repeat(11));
const abroad = flight('AC9', 'OOL');
/** The video turns, as [item, minute it began]. */
const breaks = (P) => P.turns().map((t) => [t.name, Math.round(t.at / 6) / 10]);
const gaps = (P) => { const t = P.turns().filter((x) => x.to !== null); return t.slice(1).map((x, i) => (x.at - t[i].to) / 60); };
const inOrder = (P, n) => P.shown().slice(0, n);

test('the values of the setting: every round, 10, 15, 30, 60 minutes, none; nothing chosen or anything else is 15', () => {
  const P = page();
  const every = (v) => P.ctx.fidsVideoEvery(v);
  assert.deepEqual(['always', '10', '15', '30', '60', 'off', '', undefined, null, '5', 15, {}].map(every), [0, 10, 15, 30, 60, -1, 15, 15, 15, 15, 15, 15]);
  P.ctx._airportConfigCache.HBA = { videoEvery: '30' };
  assert.equal(P.ctx._gateVideoEveryNow(), 30, 'the airport of the gate');
  P.ctx._airportConfigCache.HBA = null;
  assert.equal(P.ctx._gateVideoEveryNow(), 15, 'an airport with no record of its own: the usual');
  delete P.ctx._airportConfigCache.HBA;
  assert.equal(P.ctx._gateVideoEveryNow(), -1, 'not read yet: none, as it may want none');
});

test('a break is due that many minutes after the end of the last one; in between the other pages play on, in their order', () => {
  for (const [every, min] of [['10', 10], ['15', 15], ['', 15], [undefined, 15], ['30', 30], ['60', 60]]) {
    const P = page({ every, flight: abroad }).deck(YT(1), picture('promo'), 'hotel', 'weather').start().to(5 * 3600);
    const g = gaps(P);
    assert.ok(g.length >= 3, every + ': ' + g.length);
    // the deck comes round in a minute or so: never early, and soon after
    g.forEach((m) => assert.ok(m >= min && m < min + 1.6, every + ' minutes: ' + m.toFixed(2)));
    const s = P.shown().filter((x) => x !== 'film1');
    assert.ok(s.length > 200 && s.every((x, i) => i === 0 || x !== s[i - 1]), 'no page is missed or doubled in between');
    assertClean(P);
  }
});

test('the first paint of a screen that has shown none for that long starts with its video, as before', () => {
  const P = page({ every: '15', flight: abroad }).deck(YT(1), picture('promo'), 'hotel').start().to(60);
  assert.deepEqual(inOrder(P, 3), ['film1', 'promo', 'hotel']);
});

test('every round: exactly as before, whatever was shown a moment ago', () => {
  const store = new Map([['fids_ad_video_at', JSON.stringify({ end: T0 - 1000, tried: T0 - 1000, shown: {} })]]);
  const P = page({ every: 'always', store, flight: abroad }).deck(YT(1), upload('spot'), picture('promo')).start().to(300);
  assert.deepEqual(inOrder(P, 7), ['film1', 'spot', 'promo', 'film1', 'spot', 'promo', 'film1']);
});

test('no videos: not one, uploaded or of YouTube; pictures and the other pages play on, and no video file is fetched', () => {
  const P = page({ every: 'off', flight: flight('AC1', 'YYZ') }).deck(list('ac-en', EN), upload('spot'), picture('promo'), 'hotel').start().to(7200);
  assert.equal(P.frames.length, 0);
  assert.deepEqual(inOrder(P, 5), ['promo', 'hotel', 'promo', 'hotel', 'promo']);
  const want = (every) => {
    const Q = page({ every }).deck(upload('spot'), picture('promo')), got = [];
    Q.ctx.document.createElement = (tag) => { got.push(tag); return { load() {} }; };
    Q.ctx._preloadGateAdMediaForSlide({ type: 'custom', item: upload('spot') });
    return got.length;
  };
  assert.deepEqual([want('off'), want('15')], [0, 1]);
});

test('the setting of the airport not read yet: no video plays on a guess; read, the next turn of the deck follows it', () => {
  const P = page({ every: null, flight: abroad }).deck(YT(1), picture('promo'), 'hotel').start().to(50);
  assert.equal(P.frames.length, 0);
  P.set('15').to(120);
  assert.equal(P.frames.length, 1);
});

test('a change of the setting reaches the screen with the airport record it reads: the next turn follows it', () => {
  const P = page({ every: '60', flight: abroad }).deck(YT(1), picture('promo'), 'hotel').start().to(12 * 60);
  assert.equal(P.frames.length, 1);
  P.set('10').to(14 * 60);
  assert.equal(P.frames.length, 2, 'eleven minutes after the last: due now');
  P.set('off').to(60 * 60);
  assert.equal(P.frames.length, 2);
  P.set('always').to(63 * 60);
  assert.ok(P.frames.length >= 4);
  // nothing new is asked of the server
  const a = CORE.indexOf('\n// v24277 — ONE VIDEO EVERY SO OFTEN.'), b = CORE.indexOf('\nfunction _preloadGateAdMediaForSlide', a);
  assert.ok(a > 0 && b > a);
  assert.doesNotMatch(CORE.slice(a, b), /fetch\(|XMLHttpRequest|setInterval|setTimeout/);
});

test('counted on the screen: a page that loads again, or shows another gate or airline, plays none early', () => {
  const store = new Map();
  const open = (minute, o = {}) => { const P = page({ every: '15', flight: abroad, store, at: T0 + minute * MIN, ...o }).deck(YT(1), picture('promo'), 'hotel').start().to(60); return P.frames.length; };
  assert.equal(open(0), 1);
  assert.equal(open(2), 0, 'loaded again two minutes later');
  assert.equal(open(5, { gate: '7' }), 0, 'another gate on the same screen');
  assert.equal(open(9, { gate: '2', airline: 'PD' }), 0, 'another airline');
  assert.equal(open(16), 1, 'due again');
  // another screen has a count of its own
  assert.equal(open(17, { store: new Map() }), 1);
});

test('a break counts from its END, and while it plays the screen writes it down, so a page that goes away in the middle has shown it', () => {
  const store = new Map();
  let P = page({ every: '10', flight: abroad, store, len: 300 }).deck(YT(1), picture('promo'), 'hotel').start().to(120);
  const b = P.book();
  assert.ok(b.end > T0 + 110 * 1000 && b.end <= T0 + 120 * 1000, 'as it plays');
  P = page({ every: '10', flight: abroad, store, at: T0 + 5 * MIN }).deck(YT(1), picture('promo'), 'hotel').start().to(300);
  assert.equal(P.frames.length, 0);
  P = page({ every: '10', flight: abroad, len: 300 }).deck(YT(1), picture('promo'), 'hotel').start().to(1200);
  const [one, two] = P.turns();
  assert.ok(one.to > 300, 'a film of five minutes, whole');
  assert.ok((two.at - one.to) / 60 >= 10, 'and ten minutes after it');
});

test('a browser that keeps nothing counts in the page, and the same', () => {
  for (const storage of ['off', 'full']) {
    const P = page({ every: '10', storage, flight: abroad }).deck(YT(1), picture('promo'), 'hotel').start().to(40 * 60);
    assert.ok(gaps(P).length >= 2 && gaps(P).every((m) => m >= 10 && m < 11.5), storage + ' ' + gaps(P));
  }
  // what it kept is not what it should be: read as nothing kept
  for (const bad of ['x{', '[]', '7', '{"end":"soon","shown":[1]}', 'null']) {
    const P = page({ every: '10', store: new Map([['fids_ad_video_at', bad]]), flight: abroad }).deck(YT(1), picture('promo')).start().to(60);
    assert.equal(P.frames.length, 1, bad);
  }
});

test('a clock set back never holds the videos longer than the time chosen', () => {
  const P = page({ every: '15', flight: abroad }).deck(YT(1), picture('promo'), 'hotel').start().to(60);
  P.setClock(P.now - 3 * 3600 * 1000);
  const from = P.sec;
  P.run(14 * 60);
  assert.equal(P.frames.length, 1, 'not sooner than it would have');
  P.run(3 * 60);
  assert.equal(P.frames.length, 2, 'and not three hours later');
  assert.ok(P.sec - from < 18 * 60);
  // set forward: at worst one sooner
  P.setClock(P.now + 6 * 3600 * 1000).run(120);
  assert.equal(P.frames.length, 3);
});

test('a break that never came to play is not counted as shown: tried again after two minutes, not at every page', () => {
  for (const o of [{ fails: ['1'.repeat(11)] }, { dead: true }]) {
    const P = page({ every: '30', flight: abroad, ...o }).deck(YT(1), picture('promo'), 'hotel').start().to(10 * 60);
    const at = P.turns().map((t) => t.at);
    assert.ok(at.length >= 4 && at.length <= 5, 'a try every two minutes or so in ten: ' + at.length);
    at.slice(1).forEach((t, i) => assert.ok(t - at[i] >= 120, 'not before two minutes: ' + (t - at[i])));
    assert.equal(P.book().end, 0, 'and none is counted as shown');
    assertClean(P);
  }
  // an uploaded video that does not load
  const P = page({ every: '30', dead: true }).deck(upload('spot'), picture('promo')).start().to(600);
  assert.ok(P.frames.length >= 3 && P.frames.length <= 5, String(P.frames.length));
  // the link is back: shown, counted, and then the time chosen again
  const Q = page({ every: '30', dead: true, flight: abroad }).deck(YT(1), picture('promo'), 'hotel').start().to(300), n = Q.frames.length;
  Q.revive().to(40 * 60);
  assert.equal(Q.turns().filter((t) => t.plays.length).length, 2, 'then one, and one half an hour later');
  assert.ok(Q.frames.length <= n + 2);
});

test('a break cut before it was seen is not counted: a new carrier at the gate, three seconds in', () => {
  const P = page({ every: '30', flight: abroad }).deck(YT(1), picture('promo'), 'hotel').start().to(3);
  P.deck(picture('other'), YT(2), 'hotel');
  P.ctx._gateCurrentAirline = 'PD'; P.ctx._gateAdTurnSeq = (P.ctx._gateAdTurnSeq || 0) + 1;
  P.paint(0).to(4 * 60);
  assert.equal(P.book().shown.film1, undefined);
  const own = P.turns().filter((t) => t.name === 'film2');
  assert.equal(own.length, 1, 'the video of the new carrier has the break');
  assert.ok(own[0].at >= 120, 'two minutes after the one tried');
});

test('a board the rotator has hidden shows nobody a break: it is not counted', () => {
  const P = page({ every: '30', flight: abroad }).deck(YT(1), picture('promo'));
  P.ctx._ocIdle = () => true;
  P.start().to(20);
  assert.equal(P.book().end, 0);
  P.ctx._ocIdle = () => false;
  P.to(200);
  assert.ok(P.book().end > 0, 'on screen again: the next one counts');
});

test('uploaded videos and YouTube count alike, and a picture never does', () => {
  const P = page({ every: '10', flight: abroad }).deck(upload('spot'), YT(1), picture('promo'), picture('second')).start().to(42 * 60);
  assert.deepEqual(P.turns().map((t) => t.name), ['spot', 'film1', 'spot', 'film1']);
  assert.ok(gaps(P).every((m) => m >= 10));
  assert.ok(P.shown().filter((x) => x === 'promo').length > 30);
});

test('a break is one video turn, and the next one is of the video shown longest ago: each has its turn over the day', () => {
  const P = page({ every: '10', flight: abroad, len: 30 }).deck(upload('spot'), YT(1), picture('promo'), YT(2), 'hotel', list('ac-en', EN)).start().to(9 * 3600);
  const names = P.turns().map((t) => t.name), n = names.length;
  assert.ok(n > 45, String(n));
  const count = {};
  names.forEach((x) => { count[x] = (count[x] || 0) + 1; });
  assert.deepEqual(Object.keys(count).sort(), ['EN', 'film1', 'film2', 'spot']);
  Object.keys(count).forEach((x) => assert.ok(Math.abs(count[x] - n / 4) <= 1, x + ': ' + count[x] + ' of ' + n));
  for (let i = 0; i + 4 <= n; i++) assert.equal(new Set(names.slice(i, i + 4)).size, 4, 'all four before any comes again');
  // and the playlist itself goes through all of its videos
  const films = P.turns().filter((t) => t.name === 'EN').map((t) => t.ids[0]);
  assert.equal(new Set(films).size, films.length);
  // a page that loads again takes the next one, not the first of the deck
  const store = P.store, Q = page({ every: '10', flight: abroad, store, at: P.now + 15 * MIN }).deck(upload('spot'), YT(1), picture('promo'), YT(2), 'hotel', list('ac-en', EN)).start().to(120);
  assert.equal(Q.turns()[0].name, names[n - 4]);
});

test('on a flight to a city with its video in two playlists the break is both, English then French, one right after the other; then nothing for the time chosen', () => {
  const P = page({ every: '15', flight: flight('AC1', 'YYZ') }).deck(list('ac-en', EN), picture('promo'), list('ac-fr', FR), 'hotel').start().to(3 * 3600);
  const t = P.turns();
  assert.deepEqual(t.slice(0, 2).map((x) => x.name), ['city EN', 'city FR']);
  assert.ok(t[1].at - t[0].to < 0.1, 'right after it');
  assert.ok((t[2].at - t[1].to) / 60 >= 15, 'then not before the time chosen: ' + (t[2].at - t[1].to) / 60);
  // never two breaks closer than that, but for the pair
  t.slice(1).forEach((x, i) => { if (x.name !== 'city FR') assert.ok((x.at - t[i].to) / 60 >= 15, x.name); else assert.equal(t[i].name, 'city EN'); });
  // and the ordinary turns keep their place between the rounds of the city, for both playlists
  const names = t.map((x) => x.name);
  assert.ok(names.filter((x) => x === 'EN').length >= 2 && names.filter((x) => x === 'FR').length >= 2, names.join());
  assertClean(P);
});

test('the city of the flight first: a flight that has not had its city yet has it in its first break, before any other video', () => {
  const store = new Map([['fids_ad_video_at', JSON.stringify({ end: T0 - 20 * MIN, tried: T0 - 20 * MIN, shown: { 'ac-en': T0 - 20 * MIN, 'ac-fr': T0 - 40 * MIN } })]]);
  const P = page({ every: '15', store, flight: flight('AC1', 'YYZ') }).deck(upload('spot'), list('ac-en', EN), list('ac-fr', FR), picture('promo')).start().to(100);
  assert.deepEqual(P.turns().map((t) => t.name), ['city EN', 'city FR'], 'though the uploaded one was never shown');
  // the next flight at the gate: its own city, at its own first break
  P.to(10 * 60);
  P.ctx._gateCurrentFlight = flight('AC2', 'YVR', [], T0 + 3600000);
  P.to(25 * 60);
  assert.deepEqual(P.turns().map((t) => t.name).slice(2, 4), ['city EN', 'city FR']);
  assert.ok((P.turns()[2].at - P.turns()[1].to) / 60 >= 15, 'when a break is due, not before');
  // then the others have their turn
  P.to(45 * 60);
  assert.equal(P.turns()[4].name, 'spot');
});

test('a deck of nothing but videos: the Welcome card of the airline between the breaks, still, never a blank panel and never a video early', () => {
  const P = page({ every: '15', flight: abroad }).deck(YT(1), YT(1)).start().to(40 * 60);
  assert.deepEqual(P.shown().filter((x, i, l) => x !== l[i - 1]), ['film1', 'Welcome AC', 'film1', 'Welcome AC', 'film1', 'Welcome AC']);
  assert.ok(gaps(P).every((m) => m >= 15 && m < 15.6), 'the next break comes when it is due: ' + gaps(P));
  assertClean(P);
  // an airport with no videos at all: the card is up at every moment, and a turn of the deck never dissolves it into itself
  const Q = page({ every: 'off' }).deck(YT(1), list('ac-en', EN)).start().to(2);
  for (let i = 0; i < 1200; i++) {
    Q.run(0.1);
    assert.ok(Q.carousel.firstChild, 'never blank');
    assert.equal(Q.column.kids.length, 1, 'no copy of the card over it at ' + Q.sec);
  }
  assert.deepEqual([...new Set(Q.shown())], ['Welcome AC']);
  // a new carrier at the gate has its own
  Q.ctx._gateCurrentAirline = 'PD'; Q.ctx._gateAdTurnSeq++;
  Q.paint(0);
  assert.equal(Q.shown().pop(), 'Welcome PD');
});

test('beside the videos only a page that draws itself: it takes turns with the Welcome card, and is not started again over itself', () => {
  const P = page({ every: '15', map: true, flight: abroad }).deck(YT(1), 'map', YT(1), 'map').start().to(5 * 60);
  const s = P.shown();
  assert.equal(s[0], 'film1');
  assert.deepEqual([...new Set(s.slice(1))].sort(), ['Welcome AC', 'map']);
  s.slice(1).forEach((x, i, l) => { if (i) assert.notEqual(x, l[i - 1], 'never twice in a row'); });
  // with a picture as well nothing stands in for the video
  const Q = page({ every: 'off', map: true }).deck(YT(1), 'map', picture('promo')).start().to(300);
  assert.ok(!Q.shown().includes('Welcome AC'));
  // the map has nothing to draw: passed over as well, never a blank panel
  const R = page({ every: 'off', map: false }).deck(YT(1), 'map', picture('promo')).start().to(120);
  assert.deepEqual([...new Set(R.shown())], ['promo']);
});

test('the pages between keep their own time on screen; the card in the place of a video has the usual one, not that of the video', () => {
  const P = page({ every: 'off' }).deck(film('one', 'ddddddddddd', { playback: { duration: 600 } })).start();
  const at = [];
  const paint = P.ctx.renderGateAd;
  P.ctx.renderGateAd = (i) => { at.push(P.sec); return paint(i); };
  P.to(120);
  const steps = at.slice(1).map((x, i) => x - at[i]);
  assert.ok(steps.length >= 3 && steps.every((x) => x > 21 && x < 23), steps.join());
});

test('a repaint inside the turn does not count as another break, and does not take the video away', () => {
  const P = page({ every: '15', flight: abroad }).deck(YT(1), picture('promo'), 'hotel').start().to(10);
  const tried = P.book().tried;
  P.repaint(); P.ctx.langs = ['fr', 'en']; P.repaint();
  assert.equal(P.up(), 'video');
  assert.equal(P.frames.length, 1);
  assert.equal(P.book().tried, tried);
  // set to none in the middle of it: the video under way is left to end
  P.set('off').repaint();
  assert.equal(P.up(), 'video');
  P.to(60);
  assert.equal(P.up() === 'video', false);
});

test('what a screen keeps stays small', () => {
  const P = page({ every: '15' });
  for (let i = 0; i < 90; i++) { const b = P.ctx._gateVideoBook(); b.shown['v' + i] = T0 + i; P.ctx._gateVideoKeep(b); }
  const ids = Object.keys(P.book().shown);
  assert.equal(ids.length, 60);
  assert.ok(ids.includes('v89') && !ids.includes('v0'), 'the ones shown last');
});

test('the streams show no videos, whatever the airport chose: they are left out where the deck is built', () => {
  const build = topFn('_buildGateAdSlideList');
  assert.match(build, /stream/i);
  // the setting only ever takes a video away (it is asked of a slide of the deck, never adds one)
  const painter = topFn('renderGateAd');
  assert.match(painter, /if \(_gateVideoMay\(slide\.item, slides\)\) break;/);
});
