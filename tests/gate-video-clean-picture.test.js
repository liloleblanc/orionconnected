'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// A CLEAN PICTURE WHILE A YOUTUBE VIDEO PLAYS AT A GATE (v24277).
//
// The player of YouTube puts captions on a muted video, its title, its buttons
// and a "More videos" that is not what comes next for the first seconds of each
// video, and a poster at the end. A passenger sees none of it: the captions are
// taken off by the commands of the player, a turn plays one video by its own
// address (so there is no list to go on in), the frame comes in sight once the
// words have gone, and goes out of sight as the video ends. Nothing is laid over
// the player. The order of the videos, the place kept, the random order, the
// city first and "never about this airport" are what they were.
// ═══════════════════════════════════════════════════════════════════════════

const test = require('node:test');
const assert = require('node:assert/strict');
const { page, CORE, topFn, TABLE, EN, FR, PORTER, T0, WORDS_MS, list, film, picture, flight, assertClean } = require('./gate-video-page.js');

const DAY = 86400 * 1000;
const OTHER = 'PLsomeOtherAirline000000000000000';
const THREE = ['aaaaaaaaaa1', 'bbbbbbbbbb2', 'cccccccccc3'];
const others = { lists: { [OTHER]: THREE } };
const idOf = (f) => f.src.replace(/^.*\/embed\/|\?.*$/g, '');
const asked = (P, f, func) => P.sent.filter((x) => x.frame === f && x.m.func === func).map((x) => x.m.args);

test('a playlist turn plays one video by its own address: no list in the player, so nothing of YouTube can come next', () => {
  const P = page().deck(list('ac-en', EN), picture('promo')).start().to_turn(4);
  P.run(10);
  P.turns().slice(0, 4).forEach((t) => {
    const q = new URL(t.f.srcs[0]).searchParams;
    assert.equal(t.f.srcs.length, 1);
    assert.equal(q.get('list'), null, 'no list');
    assert.equal(q.get('loop'), null, 'and never again in the turn');
    assert.ok(Object.keys(TABLE[EN]).includes(idOf(t.f)), 'a video of the playlist');
    assert.deepEqual(t.ids, [idOf(t.f)], 'one video a turn');
    assert.equal(t.f.getAttribute('data-gad-end'), '1', 'whose end is the end of the turn');
  });
  assert.equal(new Set(P.turns().map((t) => idOf(t.f))).size, P.turns().length, 'another one each time');
});

test('a passenger never sees the words of YouTube, its captions, or its poster at the end: playlist, single video, city pair, time of its own', () => {
  const runs = [
    page({ flight: flight('AC1', 'YYZ') }).deck(list('ac-en', EN), list('ac-fr', FR), picture('promo')),
    page(others).deck(list('x', OTHER), picture('promo')),
    page().deck(film('one', 'ddddddddddd', { playback: { loop: false } }), picture('promo')),
    page().deck(film('one', 'ddddddddddd', { playback: { duration: 40 } }), picture('promo')),
    page(others).deck(list('x', OTHER, { playback: { duration: 60 } }), picture('promo')),
    page({ flight: flight('PD1', 'YOW'), airline: 'PD' }).deck(list('pd', PORTER), picture('promo')),
    page({ startMs: 2500 }).deck(list('ac-en', EN), picture('promo')),
    page({ len: 5 }).deck(list('ac-en', EN), picture('promo'))
  ];
  for (const P of runs) {
    P.start().to(400);
    assert.ok(P.turns().filter((t) => t.plays.some((x) => x.seen > 2)).length >= 3, 'videos were seen');
    assertClean(P);
  }
});

test('the page of the tests is not blind: shown from its first moment, as before, the same player shows the passenger all three', () => {
  const P = page().deck(film('one', 'ddddddddddd', { playback: { loop: false } }), picture('promo')).start();
  const f = P.frames[0];
  f.hear = ((hear) => (m) => { if (m.func !== 'unloadModule') hear(m); })(f.hear);
  f.style.opacity = '';
  P.to(8);
  assert.deepEqual(f.sights.map((s) => s.split(',')[0]).sort(), ['a video that has not begun', 'captions', 'the words of YouTube']);
});

test('captions are taken off by the commands of the player, when they come in and when the video begins, and again for the next video', () => {
  const P = page(others).deck(list('x', OTHER, { playback: { duration: 60 } }), picture('promo')).start().to(25);
  const f = P.frames[0];
  const off = P.sent.filter((x) => x.frame === f && x.m.func === 'unloadModule').map((x) => [x.t, x.m.args[0]]);
  assert.ok(off.length >= 8, 'both names, each time');
  assert.deepEqual([...new Set(off.map((x) => x[1]))], ['captions', 'cc']);
  assert.ok(P.sent.some((x) => x.frame === f && x.m.func === 'setOption' && JSON.stringify(x.m.args) === '["captions","track",{}]'));
  // the first time before the first picture of the video that began
  const began = f.plays.map((x) => x.at);
  assert.ok(began.length >= 2);
  began.forEach((t) => assert.ok(off.some((x) => x[0] >= t && x[0] <= t + 20), 'as the video begins'));
  assert.ok(P.sent.some((x) => x.m.func === 'addEventListener' && x.m.args[0] === 'onApiChange'), 'and the player is asked to say when its captions come in');
  // to the player alone
  assert.ok(P.sent.every((x) => x.to === 'https://www.youtube.com'));
});

test('the words of YouTube go by the clock, so the video waits at a quarter of its speed: about a second of it is not seen, and it is played to its end', () => {
  const P = page().deck(list('ac-en', EN), picture('promo')).start().to_turn(2);
  const [t] = P.turns(), play = t.plays[0];
  assert.ok(play.first > 0.9 && play.first < 1.6, 'in sight at ' + play.first + ' s');
  assert.ok(play.seen >= 13, 'of 15 s: ' + play.seen);
  assert.ok(play.ended, 'to the end');
  assert.ok(t.to * 1000 + T0 - play.ended < 300, 'and the turn ended there');
  assert.deepEqual(asked(P, t.f, 'setPlaybackRate'), [[0.25], [1]]);
  // what the harness knows of the player and what the page waits: the words are gone first
  const settle = Number(/\nvar FIDS_AD_SETTLE_MS = (\d+);/.exec(CORE)[1]) + Number(/\nvar FIDS_AD_WAKE_MS = (\d+);/.exec(CORE)[1]);
  assert.ok(settle > WORDS_MS, settle + ' ms');
});

test('the Welcome card of the airline is under the video until it is in sight, and nothing is ever laid over the player', () => {
  const P = page().deck(list('ac-en', EN), picture('promo')).start();
  assert.match(P.html[0], /^<div data-gad-under="1" style="position:absolute;inset:0;overflow:hidden;"><i>Welcome AC<\/i><\/div><iframe /, 'the card first, so under it');
  const f = P.frames[0];
  P.to(3);
  assert.equal(P.carousel.kids.indexOf(f), P.carousel.kids.length - 1, 'the player is the last of the panel');
  assert.equal(f.style.opacity, '0');
  P.to(8);
  assert.equal(f.style.opacity, '');
  assert.equal(P.carousel.kids.indexOf(f), P.carousel.kids.length - 1);
  // as the video ends the frame goes, and the card does not come back for the moment before the next page
  const out = [], endNow = P.ctx._gateAdEndNow;
  P.ctx._gateAdEndNow = () => { out.push([f.style.opacity, P.carousel.kids.some((x) => x.getAttribute('data-gad-under') !== null)]); return endNow(); };
  P.to(30);
  assert.deepEqual(out[0], ['0', false], 'both gone before the next page is painted');
  // a video that ends before it was ever in sight leaves the card up
  const E = page({ len: 1 }).deck(film('one', 'ddddddddddd', { playback: { loop: false } }), picture('promo')).start(), end2 = E.ctx._gateAdEndNow;
  let card = null;
  E.ctx._gateAdEndNow = () => { card = E.carousel.kids.some((x) => x.getAttribute('data-gad-under') !== null); return end2(); };
  E.to(10);
  assert.equal(card, true);
  // a card that cannot be drawn is none, and the video plays
  const Q = page().deck(list('ac-en', EN), picture('promo'));
  Q.ctx.buildGateAdHtml = () => { throw new Error('no card'); };
  Q.start().to(8);
  assert.equal(Q.frames[0].style.opacity, '');
});

test('a playlist that is not in the table: its first turn plays it as it is and hears its videos; from the next one on, one at a time, in its order', () => {
  const store = new Map();
  let P = page({ ...others, store }).deck(list('x', OTHER), picture('promo')).start().to_turn(5);
  P.run(8);
  const t = P.turns();
  assert.equal(new URL(t[0].f.srcs[0]).searchParams.get('list'), OTHER, 'the playlist itself, to hear them');
  assert.deepEqual(t[0].ids, [THREE[0], THREE[1]], 'as it played before, for the usual time on screen and to the end of the video under way');
  assert.deepEqual(t.slice(1).map((x) => new URL(x.f.srcs[0]).searchParams.get('list')), [null, null, null, null], 'and never again');
  assert.deepEqual(t.flatMap((x) => x.ids), [THREE[0], THREE[1], THREE[2], THREE[0], THREE[1], THREE[2]], '1, 2, 3, and back to 1');
  assertClean(P);
  // the place and the videos are kept: the page loads again, and goes on
  P = page({ ...others, store }).deck(list('x', OTHER), picture('promo')).start().to_turn(2);
  P.run(8);
  assert.deepEqual(P.turns().map((x) => [x.ids[0], new URL(x.f.srcs[0]).searchParams.get('list')]), [[THREE[0], null], [THREE[1], null]]);
});

test('what a player tells is heard again after a week, for the videos added since; one that tells nothing is asked an hour later, and the videos known go on', () => {
  const store = new Map();
  const open = (at, o = {}) => { const P = page({ ...others, store, at, ...o }).deck(list('x', OTHER), picture('promo')).start().to_turn(2); P.run(8); return P.turns().map((t) => !!new URL(t.f.srcs[0]).searchParams.get('list')); };
  assert.deepEqual(open(T0), [true, false], 'the first time');
  assert.deepEqual(open(T0 + 6 * DAY), [false, false], 'six days later: known');
  const more = { lists: { [OTHER]: THREE.concat('dddddddddd4') } };
  assert.deepEqual(open(T0 + 8 * DAY, more), [true, false], 'eight days later: heard again');
  assert.equal(JSON.parse(store.get('fids_ad_list_ids'))[OTHER].ids.length, 4, 'with the one added');
  // the playlist is gone from YouTube, or the player silent: one turn, and not again for an hour
  assert.deepEqual(open(T0 + 16 * DAY, { silent: true }), [true, false]);
  assert.deepEqual(open(T0 + 16 * DAY + 30 * 60000), [false, false]);
  assert.deepEqual(open(T0 + 16 * DAY + 70 * 60000), [true, false]);
  // a playlist of the table is known from the start, and heard after its first week
  const t2 = new Map(), ac = (at) => { const P = page({ store: t2, at }).deck(list('ac-en', EN), picture('promo')).start().to(8); return !!new URL(P.frames[0].srcs[0]).searchParams.get('list'); };
  assert.deepEqual([ac(T0), ac(T0 + 6 * DAY), ac(T0 + 8 * DAY), ac(T0 + 9 * DAY)], [false, false, true, false]);
});

test('a browser that still gives the videos it had and takes nothing new: learned for the page, so a list is heard once, not at every turn', () => {
  const store = new Map([['fids_ad_list_ids', JSON.stringify({ [OTHER]: { ids: THREE.slice(0, 2), t: T0 - 8 * DAY } })]]);
  const P = page({ ...others, storage: 'full', store }).deck(list('x', OTHER), picture('promo')).start().to_turn(4);
  P.run(8);
  assert.deepEqual(P.turns().map((t) => !!new URL(t.f.srcs[0]).searchParams.get('list')), [true, false, false, false]);
  assert.ok(P.turns().flatMap((t) => t.ids).includes(THREE[2]), 'with the one added');
});

test('a browser that keeps nothing: learned for the page; a playlist told wrongly is not kept', () => {
  for (const storage of ['off', 'full']) {
    const P = page({ ...others, storage }).deck(list('x', OTHER), picture('promo')).start().to_turn(3);
    P.run(8);
    assert.deepEqual(P.turns().flatMap((t) => t.ids), [...THREE, THREE[0]], storage);
    assert.deepEqual(P.turns().map((t) => !!new URL(t.f.srcs[0]).searchParams.get('list')), [true, false, false], storage);
  }
  const P = page().deck(list('x', OTHER), picture('promo'));
  P.ctx.fidsAdIdsTold(OTHER, ['short', null, 'a/b?c=d&e=f', 'aaaaaaaaaa1', 'aaaaaaaaaa1']);
  assert.deepEqual([...P.ctx.fidsAdIdsKnown(OTHER)], ['aaaaaaaaaa1'], 'ids of YouTube, each once');
  assert.equal(P.ctx.fidsAdIdsTold(OTHER, ['short']), false);
  // at most 40 playlists, the ones told longest ago go first
  for (let i = 0; i < 45; i++) { P.setClock(P.now + 1000); P.ctx.fidsAdIdsTold('PL' + i, THREE); }
  const kept = Object.keys(JSON.parse(P.store.get('fids_ad_list_ids')));
  assert.equal(kept.length, 40);
  assert.ok(!kept.includes(OTHER) && !kept.includes('PL0') && kept.includes('PL44'));
});

test('at random as before: every video of the playlist once before any comes again, for Air Canada in English and in French and for Porter; the order is not the same on two screens', () => {
  for (const id of [EN, FR, PORTER]) {
    // a flight that ends at no city of the table, and a home that is in none of them
    const all = Object.keys(TABLE[id]), home = 'HBA';
    const P = page({ home, len: 5, flight: flight('X1', 'OOL') }).deck(list('p', id), picture('promo')).start().to_turn(all.length * 2);
    P.run(6);
    const ids = P.turns().map((t) => t.ids[0]);
    assert.equal(new Set(ids.slice(0, all.length)).size, all.length, 'a full round: ' + all.length);
    assert.equal(new Set(ids.slice(all.length, all.length * 2)).size, all.length, 'and another');
    assert.notEqual(ids[all.length - 1], ids[all.length], 'never the same twice in a row');
  }
  const order = (seed) => { const P = page({ seed, len: 5 }).deck(list('p', EN), picture('promo')).start().to_turn(6); P.run(6); return P.turns().map((t) => t.ids[0]).join(); };
  assert.notEqual(order(11), order(12));
});

test('never a video about the airport of the gate, never the city again in the ordinary turns, and where nothing else is left the playlist plays as before', () => {
  // Moncton: the film about Moncton is never played there; the other two of Porter are
  const own = Object.keys(TABLE[PORTER]).filter((v) => TABLE[PORTER][v].split(' ').includes('YQM'));
  assert.equal(own.length, 1);
  let P = page({ home: 'YQM', airline: 'PD', len: 5, flight: flight('PD1', 'OOL') }).deck(list('pd', PORTER), picture('promo')).start().to_turn(12);
  P.run(6);
  let ids = P.turns().map((t) => t.ids[0]);
  assert.ok(ids.length >= 12 && !ids.includes(own[0]));
  assert.equal(new Set(ids).size, 2);
  // a flight to Toronto: its video is the one of the city turns, so no ordinary turn has it
  P = page({ len: 5, flight: flight('AC1', 'YYZ') }).deck(list('ac-en', EN), list('ac-fr', FR), picture('promo')).start().to_turn(60);
  P.run(6);
  const city = P.turns().filter((t) => t.name.startsWith('city ')).map((t) => t.ids[0]);
  assert.ok(city.length >= 10 && new Set(city).size === 2, 'the city in English and in French');
  assert.ok(P.turns().filter((t) => !t.name.startsWith('city ')).every((t) => !city.includes(t.ids[0])));
});

test('the city of the flight first, in English and right after it in French; a new flight has its own city first', () => {
  const P = page({ flight: flight('AC1', 'YYZ') }).deck(list('ac-en', EN), list('ac-fr', FR), picture('promo')).start().to_turn(6);
  const names = () => P.turns().map((t) => t.name);
  assert.deepEqual(names(), ['city EN', 'city FR', 'EN', 'FR', 'city EN', 'city FR']);
  const before = P.frames.length;
  P.ctx._gateCurrentFlight = flight('AC2', 'YVR', [], T0 + 3600000);
  P.to_turn(before + 2); P.run(8);
  const own = P.turns().slice(before);
  assert.equal(own[0].name, 'city EN');
  assert.equal(TABLE[EN][own[0].ids[0]].split(' ').includes('YVR'), true, 'Vancouver');
});

test('a playlist with a time on screen of its own goes on to its next video, in the same frame and as clean, and the one under way when the time is up plays to its end', () => {
  const P = page({ ...others, len: 10, store: new Map([['fids_ad_list_ids', JSON.stringify({ [OTHER]: { ids: THREE, t: T0 } })]]) }).deck(list('x', OTHER, { playback: { duration: 55 } }), picture('promo')).start().to_turn(2);
  const [t] = P.turns(), f = t.f;
  assert.ok(t.to > 55 && t.to < 60 && t.to * 1000 + T0 - t.plays[t.plays.length - 1].ended < 300, 'its own time, then to the end of the video: ' + t.to);
  assert.deepEqual(t.ids, [THREE[0], THREE[1], THREE[2], THREE[0]], 'in its order, and back to the first (it repeats)');
  assert.ok(f.srcs.every((s) => !/list=/.test(s)), 'each by its own address');
  assert.equal(new URL(f.srcs[1]).search, new URL(f.srcs[0]).search, 'the same options');
  assertClean(P);
  P.run(9);
  assert.equal(P.turns()[1].ids[0], THREE[1], 'the next turn after the last video begun');
  // with loop off it ends at the last one left, and the turn with it
  const Q = page({ ...others, len: 10, store: new Map([['fids_ad_list_ids', JSON.stringify({ [OTHER]: { ids: THREE, t: T0 } })]]) }).deck(list('x', OTHER, { playback: { duration: 300, loop: false } }), picture('promo')).start().to_turn(2);
  assert.deepEqual(Q.turns()[0].ids, THREE);
  assert.ok(Q.turns()[0].to < 60, 'at its end: ' + Q.turns()[0].to);
});

test('a video taken down is passed over: the turn goes on to the next page, and the next one has another video', () => {
  const P = page({ ...others, fails: [THREE[1]], store: new Map([['fids_ad_list_ids', JSON.stringify({ [OTHER]: { ids: THREE, t: T0 } })]]) }).deck(list('x', OTHER), picture('promo')).start().to_turn(4);
  P.run(8);
  assert.deepEqual(P.turns().map((t) => idOf(t.f)), [THREE[0], THREE[1], THREE[2], THREE[0]], 'asked once, and not in place of the third');
  const bad = P.turns()[1];
  assert.ok(bad.to - bad.at < 15, 'not a turn of nothing: ' + (bad.to - bad.at));
  assert.equal(bad.f.style.opacity, '0', 'and its message was never in sight');
  assertClean(P);
});

test('a repaint inside the turn keeps the video up; the flight of the gate changing its city does not start it again', () => {
  const P = page({ flight: flight('AC1', 'OOL') }).deck(list('ac-en', EN), picture('promo')).start().to(8);
  P.repaint(); P.ctx.langs = ['fr', 'en']; P.repaint();
  P.ctx._gateCurrentFlight = flight('AC1', 'OOL', ['YYC']); P.repaint();
  assert.equal(P.frames.length, 1);
  P.to_turn(2);
  assert.equal(P.turns()[0].plays.length, 1);
});

test('a board rebuilt around its video: out of sight as it loads again, then at the second it was, clean', () => {
  const P = page({ len: 40 }).deck(list('ac-en', EN), picture('promo')).start().to(20);
  const f = P.frames[0], was = f.plays[0].id;
  P.rebuild();
  assert.equal(f.style.opacity, '0');
  P.to(30);
  assert.equal(f.style.opacity, '');
  assert.equal(f.plays[1].id, was, 'the same video');
  assert.ok(f.plays[1].first > 12, 'where it was: ' + f.plays[1].first);
  assertClean(P);
  // with moveBefore it never stops
  const Q = page({ len: 40, moveBefore: true }).deck(list('ac-en', EN), picture('promo')).start().to(20);
  Q.rebuild();
  assert.equal(Q.frames[0].style.opacity, '');
  assert.equal(Q.frames[0].plays.length, 1);
});

test('a player that tells nothing is shown after its 6 s; one that says it is loading stays out of sight until it plays', () => {
  const P = page({ silent: true }).deck(film('one', 'ddddddddddd', { playback: { loop: false } }), picture('promo')).start().to(5.9);
  assert.equal(P.frames[0].style.opacity, '0');
  P.to(8);
  assert.equal(P.frames[0].style.opacity, '');
  const Q = page({ startMs: 9000 }).deck(film('one', 'ddddddddddd', { playback: { loop: false } }), picture('promo')).start().to(12);
  assert.equal(Q.frames[0].style.opacity, '0', 'still loading');
  Q.to(16);
  assert.equal(Q.frames[0].style.opacity, '');
  assertClean(Q);
});

test('a line that makes the video stop again and again: in sight 12 s after it began at the latest, at its own speed, never out of sight to its end', () => {
  for (const stall of [{ every: 3, wait: 1 }, { every: 2, wait: 1 }, { every: 3.5, wait: 3 }]) {
    const P = page({ len: 45, stall }).deck(list('ac-en', EN), picture('promo')).start().to_turn(2);
    const [t] = P.turns(), play = t.plays[0];
    assert.ok(play.seen > 25, JSON.stringify(stall) + ' seen: ' + play.seen);
    assert.ok(play.ended && t.to - t.at < 45 * (1 + stall.wait / stall.every) + 20, 'not at a quarter of its speed: ' + (t.to - t.at));
  }
  // a stop in its first seconds still waits for the words of YouTube to go
  const Q = page({ len: 30, stall: { every: 2, wait: 1, until: 2 } }).deck(list('ac-en', EN), picture('promo')).start().to_turn(3);
  assertClean(Q);
});

test('a live stream is never slowed, and is shown', () => {
  const P = page({ isLive: true }).deck(film('live', 'ddddddddddd', { playback: { duration: 60 } }), picture('promo')).start().to(10);
  assert.deepEqual(asked(P, P.frames[0], 'setPlaybackRate').filter((a) => a[0] !== 1), []);
  assert.equal(P.frames[0].style.opacity, '');
});

test('the copy that dissolves has no YouTube in it: its frame would load again and show its first picture', () => {
  const tick = topFn('_restartGateAdsTimer');
  const at = tick.indexOf("_old.querySelector('iframe[data-gad-video]')");
  assert.ok(at > 0, 'any YouTube frame');
  assert.match(tick.slice(at, at + 400), /_gateAdHideFrame\(_oy\);/);
});

test('the words of YouTube are only ever hidden with the whole player: no style, box or card of ours lies over it', () => {
  const a = CORE.indexOf('// v24277 — A CLEAN PICTURE WHILE A YOUTUBE VIDEO PLAYS.'), b = CORE.indexOf('\n/** The video of the slide up, if the deck watches one', a);
  assert.ok(a > 0 && b > a);
  const block = CORE.slice(a, b);
  assert.doesNotMatch(block, /z-index|clip-path|appendChild|insertBefore|insertAdjacent/);
  const painter = topFn('renderGateAd');
  assert.match(painter, /customHtml = _gateAdUnderHtml\(\) \+ '<iframe src="' \+ _ytSrc \+ '"'/, 'the card comes before the player, so it is under it');
  assert.doesNotMatch(block, /fetch\(|XMLHttpRequest/, 'and nothing is asked of any other address');
});
