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
const { page, CORE, topFn, TABLE, EN, FR, PORTER, T0, MIN, list, film, upload, picture, flight, assertClean } = require('./gate-video-page.js');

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
  const store = new Map([['fids_ad_video_at', JSON.stringify({ end: T0 - 1000, tried: T0 - 1000 })]]);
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
  for (const bad of ['x{', '[]', '7', '{"end":"soon","miss":"no","had":{"film1":1}}', 'null']) {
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
  P.paint(0).to(110);
  assert.equal(P.book().end, 0);
  P.to(4 * 60);
  const own = P.turns().filter((t) => t.name === 'film2');
  assert.equal(own.length, 1, 'the video of the new carrier has the break');
  assert.ok(own[0].at >= 120, 'two minutes after the one tried');
});

test('uploaded videos and YouTube count alike, and a picture never does', () => {
  const P = page({ every: '10', flight: abroad }).deck(upload('spot'), YT(1), picture('promo'), picture('second')).start().to(42 * 60);
  assert.deepEqual(P.turns().map((t) => t.name), ['spot', 'film1', 'spot', 'film1']);
  assert.ok(gaps(P).every((m) => m >= 10));
  assert.ok(P.shown().filter((x) => x === 'promo').length > 30);
});

test('a break is one video turn, and the next one is of the video tried longest ago: each has its turn over the day', () => {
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
  const store = new Map([['fids_ad_video_at', JSON.stringify({ end: T0 - 20 * MIN, tried: T0 - 20 * MIN, had: ['ac-fr', 'ac-en'] })]]);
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
  for (let i = 0; i < 90; i++) { P.setClock(P.now + 16 * MIN); P.ctx._gateAdTurnSeq = i; const it = upload('v' + i); assert.ok(P.ctx._gateVideoMay(it, [{ type: 'custom', item: it }])); P.ctx._gateVideoSeen(false); }
  const ids = P.book().had;
  assert.equal(ids.length, 60);
  assert.ok(ids[59] === 'v89' && !ids.includes('v0'), 'the ones that had their turn last');
});

test('the streams show no videos, whatever the airport chose: the deck of the board is built without them', () => {
  for (const every of ['always', '', 'off']) {
    const deck = [list('ac-en', EN), upload('spot'), picture('promo'), picture('second')];
    const P = page({ every, real: true, stream: true, flight: flight('AC1', 'YYZ') }).deck(...deck);
    assert.deepEqual([...P.ctx._buildGateAdSlideList()].map((x) => x.item.id), ['promo', 'second']);
    P.start().to(1800);
    assert.equal(P.frames.length, 0);
    assert.deepEqual([...new Set(P.shown())], ['promo', 'second']);
    // the same deck on a screen of an airport has them
    const Q = page({ every, real: true, flight: flight('AC1', 'YYZ') }).deck(...deck);
    assert.deepEqual([...Q.ctx._buildGateAdSlideList()].map((x) => x.item.id), ['ac-en', 'spot', 'promo', 'second']);
  }
});

// ── what the videos do to each other, and what cuts a break ──

test('a video that cannot play holds none of the others up: a film, a playlist, an uploaded file that is gone, first or last in the deck', () => {
  const dead = [
    [YT(1), { fails: ['1'.repeat(11)] }, 'film1'],
    [list('gone', 'PLgone0000000000000'), { gone: ['PLgone0000000000000'] }, 'PLgone0000000000000'],
    [upload('old'), { fails: ['https://x.test/old.mp4'] }, 'old']
  ];
  for (const [bad, o, name] of dead) {
    for (const last of [false, true]) {
      const good = [YT(2), upload('spot')];
      const P = page({ every: '15', flight: abroad, ...o }).deck(...(last ? good.concat(bad) : [bad].concat(good)), picture('promo'), 'hotel').start().to(6 * 3600);
      const t = P.turns(), seen = (x) => t.filter((y) => y.name === x && y.plays.some((z) => z.seen > 0)).length;
      assert.ok(seen('film2') >= 9 && seen('spot') >= 9, name + ': ' + seen('film2') + ' and ' + seen('spot') + ' of about 22');
      assert.equal(seen(name), 0);
      const tries = t.filter((y) => y.name === name).length;
      assert.ok(tries >= 5 && tries <= 13, 'tried once a round, and not at every chance: ' + tries);
      // the next one waits two minutes after it, and the breaks that were seen keep their distance
      const own = t.filter((y) => y.plays.some((z) => z.seen > 0));
      own.slice(1).forEach((y, i) => assert.ok((y.at - own[i].to) / 60 >= 15 && (y.at - own[i].to) / 60 < 19, 'gap ' + (y.at - own[i].to) / 60));
      t.slice(1).forEach((y, i) => assert.ok(y.at - t[i].at >= 120));
      assertClean(P);
    }
  }
});

test('a clock set back leaves the order of the videos as it was: each still has its turn', () => {
  const P = page({ every: '10', flight: abroad }).deck(YT(1), YT(2), YT(3), picture('promo')).start().to(25 * 60);
  assert.deepEqual(P.turns().map((t) => t.name), ['film1', 'film2', 'film3']);
  P.setClock(P.now - 5 * 3600 * 1000).run(45 * 60);
  assert.deepEqual(P.turns().map((t) => t.name).slice(0, 6), ['film1', 'film2', 'film3', 'film1', 'film2', 'film3']);
});

test('the page loads again in the middle of the city: the French follows the English at once, as the rest of the break; later, the next break has both again', () => {
  const open = (o) => page({ every: '15', flight: flight('AC1', 'YYZ'), ...o }).deck(list('ac-en', EN), list('ac-fr', FR), picture('promo'), 'hotel').start();
  for (const every of ['10', '15', '60']) {
    const store = new Map();
    const A = open({ store, every }).to(12);
    assert.ok(A.turns()[0].plays[0].seen > 3 && !A.turns()[0].plays[0].ended, 'cut in the middle of the English');
    const B = open({ store, every, at: T0 + 20000 }).to(3 * 3600);
    const t = B.turns();
    assert.equal(t[0].name, 'city FR');
    assert.ok(t[0].at < 1, 'at once: ' + t[0].at);
    assert.ok((t[1].at - t[0].to) / 60 >= Number(every), 'then nothing for the time chosen');
    t.slice(1).forEach((x, i) => { if (x.name === 'city FR') assert.equal(t[i].name, 'city EN', 'never the French alone after that'); });
  }
  // it comes back ten minutes later: no French by itself, and nothing early; the next break is the pair
  const store = new Map();
  open({ store }).to(12);
  const C = open({ store, at: T0 + 10 * MIN }).to(40 * 60), c = C.turns();
  assert.deepEqual(c.slice(0, 3).map((x) => x.name), ['city EN', 'city FR', 'EN']);
  assert.ok(c[0].at >= 5 * 60 - 5 && c[0].at < 7 * 60, 'fifteen minutes after the end of what was seen: ' + c[0].at);
  // loaded again before any of it was seen: nothing of it was had
  const early = new Map();
  open({ store: early }).to(3);
  assert.deepEqual(open({ store: early, at: T0 + 5000 }).to(5 * 60).turns().map((x) => x.name), ['city EN', 'city FR']);
});

test('the French that was cut off follows its own English only: not the video of another gate that was on this screen since', () => {
  const store = new Map(), o = { every: '10', store };
  page({ ...o, flight: flight('AC1', 'YYZ') }).deck(list('ac-en', EN), list('ac-fr', FR), picture('promo')).start().to(12);
  // another gate of this screen has the next break, then the first one comes back
  const B = page({ ...o, gate: '7', airline: 'PD', flight: flight('PD1', 'OOL'), at: T0 + 11 * MIN }).deck(list('pd', PORTER), picture('promo')).start().to(40);
  assert.ok(B.turns()[0].plays[0].seen > 10);
  const C = page({ ...o, flight: flight('AC1', 'YYZ'), at: T0 + 12 * MIN }).deck(list('ac-en', EN), list('ac-fr', FR), picture('promo')).start().to(8 * 60);
  assert.equal(C.frames.length, 0, 'nothing early');
  C.to(12 * 60);
  assert.deepEqual(C.turns().map((t) => t.name), ['city EN', 'city FR']);
  // the same in one page that goes from gate to gate
  const P = page({ every: '10', flight: flight('AC1', 'YYZ') }).deck(list('ac-en', EN), list('ac-fr', FR), picture('promo')).start().to(12);
  const go = (gate, airline, f, ...deck) => { P.deck(...deck); P.carousel.innerHTML = ''; P.carousel._lastKey = null; P.ctx.subScreenVal = gate; P.ctx._gateCurrentAirline = airline; P.ctx._gateCurrentFlight = f; P.ctx._gateAdTurnSeq++; P.paint(0); };
  go('7', 'PD', flight('PD1', 'OOL'), list('pd', PORTER), picture('promo')); P.run(11 * 60);
  assert.equal(P.turns()[1].name, 'PD');
  go('4', 'AC', flight('AC1', 'YYZ'), list('ac-en', EN), list('ac-fr', FR), picture('promo')); P.run(12 * 60);
  assert.deepEqual(P.turns().map((t) => t.name), ['city EN', 'PD', 'city EN', 'city FR']);
});

test('a screen whose page never lasts long enough for the pair does not show the English of one flight for ever', () => {
  const store = new Map(), had = [];
  for (let k = 0; k < 8; k++) {
    const P = page({ every: '10', store, at: T0 + k * 14 * MIN, flight: flight('AC1', 'YYZ') }).deck(list('ac-en', EN), list('ac-fr', FR), upload('spot'), picture('promo')).start().to(15);
    had.push(...P.turns().map((t) => t.name));
  }
  assert.deepEqual(had.slice(0, 2), ['city EN', 'city EN'], 'cut, so once more from the start');
  assert.ok(had.includes('city FR') && had.includes('spot'), had.join());
});

test('the line to YouTube is dead at first: the flight has its city in the first break that comes to play, not half an hour later', () => {
  for (const back of [30, 60, 200]) {
    const P = page({ every: '15', dead: true, flight: flight('AC1', 'YYZ') }).deck(list('ac-en', EN), list('ac-fr', FR), picture('promo'), 'hotel').start().to(back);
    P.revive().to(40 * 60);
    const seen = P.turns().filter((t) => t.plays.some((x) => x.seen > 0));
    assert.deepEqual(seen.slice(0, 2).map((t) => t.name), ['city EN', 'city FR'], 'back after ' + back + ' s');
    assert.ok(seen[0].at < back + 4 * 60, 'at ' + seen[0].at);
    assert.ok(seen[1].at - seen[0].to < 0.1, 'and both');
    assert.ok((seen[2].at - seen[1].to) / 60 >= 15);
    assertClean(P);
  }
});

test('a screen that cannot reach YouTube at all still shows its uploaded video, with a city to show or not', () => {
  const P = page({ every: '15', flight: flight('AC1', 'YYZ'), gone: [EN, FR], fails: [...Object.keys(TABLE[EN]), ...Object.keys(TABLE[FR])] });
  P.deck(list('ac-en', EN), list('ac-fr', FR), upload('spot'), picture('promo')).start().to(6 * 3600);
  assert.ok(P.turns().filter((t) => t.name === 'spot' && t.plays.length).length >= 12, 'a player that says it cannot');
  // a player that loads for ever and says nothing of it
  const Q = page({ every: '15', flight: flight('AC1', 'YYZ'), startMs: 1e9 }).deck(list('ac-en', EN), list('ac-fr', FR), upload('spot'), picture('promo')).start().to(6 * 3600);
  const n = Q.turns().filter((t) => t.name === 'spot' && t.plays.length).length;
  assert.ok(n >= 12, 'one that only loads: ' + n);
  assert.ok(Q.turns().filter((t) => t.name.startsWith('city ')).length >= n, 'and the city is still tried');
});

test('a player that says nothing: its video is taken as seen after its 6 s, so it is counted, and the city with it', () => {
  const P = page({ every: '15', silent: true, flight: abroad }).deck(YT(1), picture('promo'), 'hotel').start().to(50 * 60);
  assert.ok(P.frames.length >= 3 && P.frames.length <= 4, String(P.frames.length));
  assert.ok(gaps(P).every((m) => m >= 14.7), String(gaps(P)));
  const Q = page({ every: '15', silent: true, flight: flight('AC1', 'YYZ') }).deck(list('ac-en', EN), list('ac-fr', FR), upload('spot'), picture('promo')).start().to(25 * 60);
  assert.deepEqual(Q.turns().map((t) => t.name), ['city EN', 'city FR', 'spot']);
});

test('a browser that still gives what it had and takes nothing new: counted in the page from then on', () => {
  const old = () => new Map([['fids_ad_video_at', JSON.stringify({ end: T0 - 60 * MIN, tried: T0 - 60 * MIN, miss: 0, had: ['film1'] })]]);
  for (const [every, most] of [['15', 4], ['10', 6], ['60', 1]]) {
    const P = page({ every, store: old(), storage: 'full', flight: abroad }).deck(YT(1), YT(2), picture('promo'), 'hotel').start().to(59 * 60);
    assert.ok(P.frames.length >= 1 && P.frames.length <= most, every + ': ' + P.frames.length);
    assert.ok(gaps(P).every((m) => m >= Number(every)));
    assert.deepEqual(P.turns().map((t) => t.name).slice(0, 3), ['film2', 'film1', 'film2'].slice(0, P.frames.length), 'in turn, after the one it had');
  }
});

test('a first paint with a video that is not due beside the map: the first ad of the deck, not the map', () => {
  const store = new Map([['fids_ad_video_at', JSON.stringify({ end: T0 - MIN, tried: T0 - MIN })]]);
  const P = page({ every: '15', map: true, store, flight: abroad }).deck(YT(1), 'map', picture('promo')).start();
  assert.equal(P.shown()[0], 'promo');
  assert.equal(P.ctx._firstRealAdIndex(), 2);
  const Q = page({ every: '15', map: true, flight: abroad }).deck(YT(1), 'map', picture('promo')).start();
  assert.equal(Q.shown()[0], 'film1', 'due: the video');
});

test('a short YouTube film by itself is played once in its break, with no Welcome card between two plays of it', () => {
  for (const pb of [undefined, { loop: true }, { loop: false }]) {
    const P = page({ every: '15', len: 12, flight: abroad }).deck(film('film1', '1'.repeat(11), pb ? { playback: pb } : {}), picture('promo'), 'hotel').start().to(40 * 60);
    const t = P.turns();
    assert.equal(t.length, 3);
    t.forEach((x) => { assert.equal(x.plays.length, 1, 'once'); assert.ok(x.plays[0].ended && x.to - x.at < 18, 'and the break ends with it: ' + (x.to - x.at)); });
    assertClean(P);
  }
  // with a time on screen of its own, or every round, as before: again until its time is up
  const own = page({ every: '15', len: 12, flight: abroad }).deck(film('film1', '1'.repeat(11), { playback: { duration: 40 } }), picture('promo')).start().to(120);
  assert.ok(own.turns()[0].plays.length >= 3 && own.turns()[0].to >= 40);
  const round = page({ every: 'always', len: 12, flight: abroad }).deck(YT(1), picture('promo')).start().to(60);
  assert.equal(round.turns()[0].plays.length, 2);
});

// ── a screen that shows several boards in turn (rotate.html): the gate is on screen a part of the time ──

/** As rotate.html does it: the gate stays dwell seconds and then to the end of a page, the other boards dwell seconds each. What was seen, and when. */
function turns(P, dwell, boards, hours) {
  let ended = false;
  P.ctx.top = {}; P.ctx.parent = { postMessage: (m) => { if (m.ocGateBoundary) ended = true; } };
  P.start().to(dwell);
  const seen = [];
  while (P.sec < hours * 3600) {
    P.show(); ended = false;
    const from = P.sec, up = P.carousel.kids.find((x) => x.plays);
    assert.ok(!up || !up.plays.some((x) => x.seen === 0 && x.at < P.now), 'never a video that had gone on behind the other boards');
    do { ended = false; P.run(0.5); } while (!(ended && P.sec - from >= dwell) && P.sec - from < Math.max(dwell * 3, dwell + 120));
    P.hide().run((boards - 1) * dwell + 1);
  }
  P.turns().forEach((t) => t.plays.forEach((x) => { if (x.seen > 0) seen.push({ name: t.name, at: t.at, cut: !x.ended || x.seen < 5 }); }));
  return seen;
}

test('a board out of sight starts no break and counts no try; the one that is due starts as it comes back', () => {
  const P = page({ every: '15', hidden: true, flight: abroad }).deck(YT(1), picture('promo'), 'hotel').start().to(20 * 60);
  assert.equal(P.frames.length, 0);
  assert.equal(P.store.has('fids_ad_video_at'), false, 'nothing is written down');
  P.show().run(1);
  assert.equal(P.up(), 'video', 'at once, wherever the deck was');
  P.run(30).hide().run(14 * 60).show().run(60);
  assert.equal(P.frames.length, 1, 'not due yet');
  P.hide().run(60).show().run(2);
  assert.equal(P.frames.length, 2, 'due');
  // every round, and no videos: as they were, and the page that is up stays up as the board comes back
  for (const every of ['always', 'off']) {
    const Q = page({ every, flight: abroad }).deck(YT(1), picture('promo'), 'hotel', picture('second')).start();
    while (Q.up() !== 'promo') Q.run(1);
    const n = Q.paints.length;
    Q.hide().run(5).show().run(5);
    assert.equal(Q.paints.length, n, every);
  }
  assert.ok(page({ every: 'always', hidden: true, flight: abroad }).deck(YT(1), picture('promo')).start().to(300).frames.length > 3);
  assert.equal(page({ every: 'off', hidden: true, flight: abroad }).deck(YT(1), picture('promo')).start().to(300).show().run(60).frames.length, 0);
});

test('a break that had just begun as the board left was no failed try: it starts again, from its start, as the board comes back', () => {
  const P = page({ every: '15', len: 40, flight: abroad }).deck(YT(1), picture('promo'), 'hotel').start().to(2).hide().to(30);
  assert.equal(P.book().end, 0);
  P.show().run(1);
  assert.equal(P.frames.length, 2, 'half a minute later, not two');
  P.run(44);
  assert.ok(P.turns()[1].plays[0].seen > 35 && P.turns()[1].plays[0].ended, 'whole');
  // the French that was to follow as the board left
  const Q = page({ every: '15', flight: flight('AC1', 'YYZ') }).deck(list('ac-en', EN), list('ac-fr', FR), picture('promo'), 'hotel').start();
  Q.to_turn(2).hide().run(60).show().run(30);
  assert.deepEqual(Q.turns().filter((t) => t.plays.some((x) => x.seen > 3)).map((t) => t.name), ['city EN', 'city FR']);
  // one that is being seen is not started again
  const R = page({ every: '15', len: 120, flight: abroad }).deck(YT(1), picture('promo'), 'hotel').start().to(30).hide().run(20).show().run(80);
  assert.equal(R.frames.length, 1);
  // nor does the French take its place before its end
  const E = page({ every: '15', len: 60, flight: flight('AC1', 'YYZ') }).deck(list('ac-en', EN), list('ac-fr', FR), picture('promo'), 'hotel').start().to(20).hide().run(10).show().run(20);
  assert.deepEqual(E.turns().map((t) => t.name), ['city EN']);
  E.run(90);
  assert.deepEqual(E.turns().map((t) => [t.name, t.plays.length, !!t.plays[0].ended]), [['city EN', 1, true], ['city FR', 1, true]]);
  // a player that cannot play is a failed try, on screen or not: no sooner than two minutes
  const D = page({ every: '15', dead: true, flight: abroad }).deck(YT(1), picture('promo'), 'hotel').start().to(30).hide().run(30).show().run(5);
  assert.equal(D.frames.length, 1);
  D.run(60).hide().run(30).show().run(5);
  assert.equal(D.frames.length, 2);
});

test('a day of a screen with three boards: the videos come as often as was chosen, whole, whatever the deck and the time of each board', () => {
  const decks = {
    westjet: [{ airline: 'WS', map: true, flight: flight('WS1', 'YYC') }, [YT(1), 'map', picture('promo'), 'weather']],
    porter: [{ airline: 'PD', home: 'YQM', flight: flight('PD1', 'YOW') }, [list('pd', PORTER), 'PD house', 'hotel']],
    uploaded: [{ airline: 'XX', flight: abroad }, [upload('spot'), picture('promo')]]
  };
  for (const [name, [o, deck]] of Object.entries(decks)) {
    for (const [dwell, boards] of [[60, 3], [60, 2], [30, 3], [120, 3]]) {
      const P = page({ every: '15', len: 20, ...o }).deck(...deck), seen = turns(P, dwell, boards, 12), what = name + ', ' + dwell + ' s, ' + boards + ' boards: ';
      assert.ok(seen.length >= 28, what + seen.length + ' in twelve hours');
      seen.slice(1).forEach((x, i) => assert.ok((x.at - seen[i].at) / 60 >= 15 && (x.at - seen[i].at) / 60 < 15.5 + 2 * dwell * boards / 60, what + (x.at - seen[i].at) / 60));
      assert.ok(seen.filter((x) => x.cut).length === 0, what + 'cut ' + seen.filter((x) => x.cut).length);
    }
  }
});

test('three boards and a flight to a city: the pair comes whole, the French never without the English before it', () => {
  for (const [dwell, boards] of [[60, 3], [30, 3], [20, 2], [60, 2]]) {
    const P = page({ every: '15', flight: flight('AC1', 'YYZ') }).deck(list('ac-en', EN), list('ac-fr', FR), picture('promo'), 'hotel');
    const seen = turns(P, dwell, boards, 8), names = seen.map((x) => x.name);
    assert.ok(names.filter((x) => x === 'city EN').length >= 6, names.join());
    names.forEach((x, i) => { if (x === 'city FR') assert.equal(names[i - 1], 'city EN', dwell + ' s: ' + names.join()); if (x === 'city EN' && i < names.length - 1) assert.equal(names[i + 1], 'city FR', dwell + ' s: ' + names.join()); });
    seen.forEach((x, i) => { if (x.name === 'city FR') assert.ok(x.at - seen[i - 1].at < 200); });
  }
});
