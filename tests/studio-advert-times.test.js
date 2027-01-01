// ═══════════════════════════════════════════════════════════════════════════
// WHEN A PICTURE OF AN ADVERT SHOWS (v24315): props.adTimes of the adverts of a
// Studio design, in js/studio-schema.js (advertTimes, advertState),
// js/studio-render.js (dayThere, adPicturesNow), js/studio.js (WHEN AN ADVERT
// SHOWS) and workers/fids-proxy.js (studioAdTimes).
//
//   the rules    the page and the server keep the same times; the server says in
//                plain words what is wrong with others
//   the clock    first and last day, days of the week, hours, nights that go on
//                after midnight, at the airport and in every language
//   on a TV      only what is on now takes its turn; nothing on shows nothing
//   by hand      the times of a picture are set in a browser, and the TV follows
//
// Nothing leaves this process. The last one is skipped with no Chrome.
// ═══════════════════════════════════════════════════════════════════════════
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { open } = require('./render/studio-browser.js');

const ROOT = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const WORKER = read('workers/fids-proxy.js');
const SHARED = {};
vm.runInNewContext(read('fids-current/js/shared-names.js'), { window: SHARED });
globalThis.BoardStrings = require('../fids-current/js/board-strings.js');
Object.assign(globalThis, SHARED);
const Schema = require('../fids-current/js/studio-schema.js');
const Render = require('../fids-current/js/studio-render.js');

const plain = (value) => JSON.parse(JSON.stringify(value));
const A = '/assets/a.png', B = '/assets/b.png', C = '/assets/c.png';
const MONCTON = { iata: 'YQM', timezone: 'America/Moncton' };

// the rule of the server as it stands in its source
const server = (() => {
  const from = WORKER.indexOf('const STUDIO_AD_TIMES_MOST'), to = WORKER.indexOf('__name(studioAdTimes, "studioAdTimes");');
  assert.ok(from > 0 && to > from, 'the worker has the rule of the times');
  return vm.runInNewContext('(function(){function studioRefuse(msg){throw new Error(msg);}function studioPicture(v){return typeof v==="string"?v:"";}' + WORKER.slice(from, to) + 'return studioAdTimes;})()');
})();
const take = (value) => plain(server(value, 'Module 1 adTimes'));

test('the page and the server keep the same times, and nothing of a picture that always shows', () => {
  const good = [
    { src: A, from: '2027-01-05', until: '2027-02-01', days: [5, 1, 2, 3, 4, 5], start: '06:00', end: '12:00', note: 'x' },
    { src: B, days: [1, 2, 3, 4, 5, 6, 7] },
    { src: C, from: '', until: null, days: '', start: '22:00', end: '02:00' }];
  const kept = [{ src: A, from: '2027-01-05', until: '2027-02-01', days: [1, 2, 3, 4, 5], start: '06:00', end: '12:00' }, { src: C, start: '22:00', end: '02:00' }];
  assert.deepEqual(take(good), kept);
  assert.deepEqual(plain(Schema.advertTimes(good)), kept);
  assert.deepEqual(take(kept), kept, 'and once more');
  assert.deepEqual(take([]), [], 'an empty list is kept: in a look it lets a picture always show');
  assert.match(WORKER, /if \(k === "adTimes"\) \{ if \(type === "advertisement" &&/, 'of an advert only');
  assert.match(WORKER, new RegExp('STUDIO_AD_TIMES_MOST = ' + 104 + ';'));
  assert.equal(Schema.advertTimes(Array.from({ length: 120 }, (x, i) => ({ src: '/assets/' + i + '.png', from: '2027-01-05' }))).length, 104);
});

test('the server says in plain words what is wrong; the page never takes it for a time', () => {
  const wrong = [
    [{ from: '2027-02-30' }, /first day of an advert must be a day like/], [{ until: 'tomorrow' }, /last day of an advert must be a day like/], [{ from: '0002-01-05' }, /first day of an advert must be a day like/],
    [{ from: '2027-02-01', until: '2027-01-31' }, /last day of an advert is before its first day/],
    [{ days: [0] }, /must be some of 1 \(Monday\) to 7 \(Sunday\)/], [{ days: [] }, /must be some of/], [{ days: 'Monday' }, /must be some of/],
    [{ start: '06:00' }, /hours of an advert must be from and to/], [{ start: '6am', end: '12:00' }, /hours of an advert must be from and to/], [{ start: '24:00', end: '12:00' }, /hours of an advert/],
    [{ start: '06:00', end: '06:00' }, /starts and ends at the same hour/]];
  for (const [time, said] of wrong) assert.throws(() => take([Object.assign({ src: A }, time)]), said, JSON.stringify(time));
  assert.throws(() => take('x'), /must be a list/);
  assert.throws(() => take([null]), /must hold the times of pictures/);
  assert.throws(() => take([{ from: '2027-01-05' }]), /a time without its picture/);
  assert.throws(() => take([{ src: A, from: '2027-01-05' }, { src: A, until: '2027-01-05' }]), /twice/);
  assert.throws(() => take(Array.from({ length: 105 }, (x, i) => ({ src: '/assets/' + i + '.png' }))), /104 at most/);
  for (const [time] of wrong.filter(([one]) => !(one.from && one.until))) assert.deepEqual(plain(Schema.advertTimes([Object.assign({ src: A }, time)])), [], JSON.stringify(time));
  for (const junk of [undefined, null, 'x', {}, [null, 3, {}, { src: 4 }]]) assert.deepEqual(plain(Schema.advertTimes(junk)), []);
});

test('its days and its hours: both days included, and a night belongs to the day it began', () => {
  const state = (time, day, hour) => Schema.advertState(Object.assign({ src: A }, time), { day, minutes: Number(hour.slice(0, 2)) * 60 + Number(hour.slice(3)) });
  const campaign = { from: '2027-01-05', until: '2027-02-01' };
  assert.deepEqual([['2027-01-04', '23:59'], ['2027-01-05', '00:00'], ['2027-02-01', '23:59'], ['2027-02-02', '00:00']].map((at) => state(campaign, ...at)), ['later', 'on', 'on', 'over']);
  // January 1 2027 is a Friday
  const week = { days: [1, 2, 3, 4, 5] };
  assert.deepEqual(['2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04'].map((day) => state(week, day, '10:00')), ['on', 'off', 'off', 'on']);
  const morning = { start: '06:00', end: '12:00' };
  assert.deepEqual(['05:59', '06:00', '11:59', '12:00'].map((hour) => state(morning, '2027-01-01', hour)), ['off', 'on', 'on', 'off']);
  const evening = { start: '18:00', end: '00:00' };
  assert.deepEqual(['17:59', '18:00', '23:59', '00:00'].map((hour) => state(evening, '2027-01-01', hour)), ['off', 'on', 'on', 'off']);
  // Friday night goes on into Saturday; the early hours of Friday are Thursday's
  const night = { days: [5], start: '22:00', end: '02:00', from: '2027-01-01', until: '2027-01-01' };
  assert.deepEqual([['2027-01-01', '01:00'], ['2027-01-01', '21:59'], ['2027-01-01', '22:00'], ['2027-01-02', '01:59'], ['2027-01-02', '02:00'], ['2027-01-02', '22:30']].map((at) => state(night, ...at)), ['later', 'off', 'on', 'on', 'over', 'over']);
  assert.equal(Schema.advertState(undefined, null), 'on', 'a picture with no times always shows');
  assert.equal(Schema.advertState({ src: A, from: '2027-01-01' }, null), 'off', 'one that has some waits for a clock');
});

test('the day is that of the airport, the same in every language', () => {
  const at = Date.UTC(2027, 0, 2, 2, 30);   // January 1, 10:30 at night in Moncton
  for (const language of ['en', 'fr', 'es', 'de', 'it', 'pt', 'ja', 'zh', 'ar']) {
    assert.deepEqual(plain(Render.dayThere({ airport: MONCTON, language, nowMs: at })), { day: '2027-01-01', minutes: 22 * 60 + 30 }, language);
    assert.deepEqual(plain(Render.dayThere({ airport: { timezone: 'Asia/Tokyo' }, language, nowMs: at })), { day: '2027-01-02', minutes: 11 * 60 + 30 }, language + ', Tokyo');
  }
});

const noon = Date.UTC(2027, 0, 1, 16, 0);   // January 1 2027, noon in Moncton
const advert = (props) => ({ id: 'ad', type: 'advertisement', enabled: true, order: 2, props, layout: { x: 2, y: 16, w: 60, h: 70 } });
const context = (more) => Object.assign({ family: 'fids', airport: MONCTON, language: 'en', direction: 'ltr', nowMs: noon, clock: { time: '12:00pm', time24: '12:00', date: '' }, rows: { departures: [], arrivals: [] } }, more);
const shown = (props, more) => (/<img src="([^"]+)"/.exec(Render.moduleContent(advert(props), context(more))) || ['', ''])[1];

test('on a TV only what is on now takes its turn, and the TV draws again when one begins or ends', () => {
  const props = { images: [A, B, C], seconds: 10, adTimes: [{ src: B, until: '2026-12-31' }, { src: C, start: '12:00', end: '13:00' }] };
  assert.deepEqual([0, 10, 20, 30].map((s) => shown(props, { nowMs: noon + s * 1000 })).sort(), [A, A, C, C], 'two in turn, the one that is over is gone');
  const turn = (ms) => Render.turnOf(advert(props), context({ nowMs: ms }));
  assert.notEqual(turn(noon - 60000), turn(noon), 'noon brings the third one');
  assert.equal(shown(props, { nowMs: noon - 60000 }), A);
  // what has no times is as it was
  assert.equal(Render.turnOf(advert({ images: [A, B], seconds: 10 }), context({ nowMs: 0 })), '0');
  assert.equal(Render.turnOf(advert({ images: [A] }), context()), '');
  // the editor holds the one whose times are set, on or not
  assert.equal(shown(props, { heldAd: { id: 'ad', src: B } }), B);
  assert.notEqual(shown(props, { heldAd: { id: 'other', src: B } }), B);
});

test('with none of them on now a TV shows what is behind, and the editor says so', () => {
  const over = [{ src: A, until: '2026-12-31' }];
  assert.equal(Render.moduleContent(advert({ images: [A], adTimes: over }), context()), '', 'no greeting, no old campaign');
  assert.match(Render.moduleContent(advert({ images: [A], adTimes: over }), context({ editing: true, pieceNames: { 'adverts-off': 'No advert right now' } })), /No advert right now/);
  // its words are those of its pictures, and go with them; an advert of words alone always shows
  assert.equal(Render.moduleContent(advert({ images: [A], adTimes: over, headline: { en: 'Until January 31' } }), context()), '');
  assert.match(Render.moduleContent(advert({ images: [A, B], adTimes: over, headline: { en: 'Until January 31' } }), context()), /Until January 31/);
  assert.match(Render.moduleContent(advert({ headline: { en: 'Good day' } }), context()), /Good day/);
  // the photo of the city under it is seen then, and not while it is on
  const photo = { id: 'photo', type: 'city-photo', enabled: true, order: 1, props: { here: true }, layout: { x: 2, y: 16, w: 60, h: 70 } };
  const doc = (adTimes) => ({ family: 'fids', airport: MONCTON, canvas: { width: 1920, height: 1080 }, brand: { fontFamily: 'Airport' }, scenes: [], modules: [photo, advert({ images: [A], adTimes })] });
  const both = (adTimes) => Render.canvasHTML(doc(adTimes), Object.assign(context(), { canvas: { width: 1920, height: 1080 }, scene: 'default', clock: { time: '12:00', time24: '12:00', date: '' }, since: {} }));
  assert.ok(both([]).includes(A));
  assert.ok(!both(over).includes(A));
});

// the editor's own functions, cut from its source, on a design of two looks
function editor(doc, look) {
  const STUDIO = read('fids-current/js/studio.js');
  const cut = (name) => { const at = STUDIO.indexOf('  function ' + name + '('); assert.ok(at > 0, name); return STUDIO.slice(at, STUDIO.indexOf('\n  }\n', at) + 5); };
  return vm.runInNewContext('(function(documentModel, Schema, Render, look){function overrideTargetScene(){return look;}function effectiveModuleById(id){return Render.effectiveModules(documentModel,look?look.id:"default").find(function(m){return m.id===id;});}' +
    ['overrideEntry', 'commitProp', 'selectedModuleBase', 'adPlaces', 'keepAdTime'].map(cut).join('') + STUDIO.match(/  function adTimeOf\(.*\n/)[0] + 'return {commitProp:commitProp,keepAdTime:keepAdTime,adPlaces:adPlaces,adTimeOf:adTimeOf};})')(doc, Schema, Render, look);
}

test('the times are the picture\'s own, in every look: no look goes on with a campaign that ended', () => {
  const night = { id: 'night', label: 'Night', priority: 60, rule: { kind: 'time', from: '22:00', to: '05:00' }, overrides: { ad: { props: { images: [A, B, C] } } } };
  const doc = { scenes: [night], modules: [advert({ images: [A, B], adTimes: [{ src: A, until: '2026-12-31' }] })] }, ad = doc.modules[0];
  const on = (look) => plain(Render.adPicturesNow(Render.effectiveModules(doc, look)[0], context()));
  assert.deepEqual([on('default'), on('night')], [[B], [B, C]]);
  // set while the night is being changed: for the picture, wherever it stands
  editor(doc, night).keepAdTime(ad, { src: C, until: '2026-12-30' });
  assert.deepEqual([on('default'), on('night')], [[B], [B]]);
  assert.equal(night.overrides.ad.props.adTimes, undefined, 'a look keeps no copy');
  // an end set later in the usual look ends it at night too
  editor(doc, null).keepAdTime(ad, { src: B, until: '2026-12-31' });
  assert.deepEqual([on('default'), on('night')], [[], []]);
  // taken out of the usual look, a picture the night still has keeps its end
  const edit = editor(doc, null);
  edit.commitProp(ad, 'images', [B]);
  assert.ok(edit.adPlaces(ad).includes(A));
  assert.deepEqual(on('night'), []);
  // and the times of a picture that stands nowhere go with the next change
  night.overrides.ad.props.images = [B, C];
  edit.keepAdTime(ad, { src: B });
  assert.deepEqual(plain(ad.props.adTimes), [{ src: C, until: '2026-12-30' }]);
  assert.match(WORKER, /times of an advert are the same in every state/);
  const kept = Schema.normalizeScene({ id: 'n', overrides: { ad: { props: { adTimes: [] } }, two: { props: { images: [A], adTimes: [{ src: A, from: '2027-01-01' }] } } } }, 0);
  assert.deepEqual(plain(kept.overrides), { two: { props: { images: [A] } } });
});

test('a screen that plays a design takes a new version of the site, once', async () => {
  const PLAYER = read('fids-current/js/studio-player.js'), at = PLAYER.indexOf('  function checkBuild() {');
  const check = PLAYER.slice(at, PLAYER.indexOf('\n  }\n', at) + 5), RE = PLAYER.match(/const BUILD_RE = (.*);\n/)[1];
  assert.match(read('fids-current/studio/player.html'), eval(RE), 'the page names the version of this file');
  const run = async (page, leaving) => {
    let loads = 0, asked = 0;
    vm.runInNewContext('let leaving=' + leaving + ';const BUILD_RE=' + RE + ',BUILD="24315";' + check + 'checkBuild();checkBuild();', { location: { pathname: '/studio/player.html', reload() { loads++; } }, fetch: async () => { asked++; if (page === null) throw new Error('offline'); return { ok: true, text: async () => page }; } });
    await new Promise((done) => setTimeout(done, 20));
    return [asked, loads];
  };
  assert.deepEqual(await run('<script src="../js/studio-player.js?v=24316"></script>', false), [2, 1]);
  assert.deepEqual(await run('<script src="../js/studio-player.js?v=24315"></script>', false), [2, 0]);
  assert.deepEqual(await run('<p>Sorry</p>', false), [2, 0]);
  assert.deepEqual(await run(null, false), [2, 0], 'offline, it goes on');
  assert.deepEqual(await run('<script src="../js/studio-player.js?v=24316"></script>', true), [0, 0], 'one that is leaving leaves');
  assert.match(PLAYER, /setInterval\(checkBuild, BUILD_MS\)/);
});

test('by hand: the times of a picture are set, said in words, kept by the server, and the TV follows', { timeout: 240000 }, async (t) => {
  const s = await open(t);
  if (!s) return;
  const p = s.studio, field = (name) => `document.querySelector('#easyPanel [data-ad-time="${name}"]')`;
  // as by the calendar of the field, and the hand goes on
  const set = (name, value) => p.js(`(function(n){n.focus();n.value='${value}';n.dispatchEvent(new Event('change',{bubbles:true}));n.blur();})(${field(name)})`);
  const values = () => p.js(`['from','until','start','end'].map(function(name){return document.querySelector('#easyPanel [data-ad-time="'+name+'"]').value;})`);
  // typed, a number at a time, in the order of this browser (an arrow moves its first part)
  const type = async (name, day) => {
    await p.js(`(function(n){n.id='probe';n.type='date';n.value='2001-02-03';document.body.appendChild(n);n.focus();})(document.createElement('input'))`);
    await p.key('ArrowUp');
    const first = await p.js(`(function(n){var v=n.value;n.remove();return v;})(document.querySelector('#probe'))`), [y, m, d] = day.split('-');
    const order = first === '2002-02-03' ? [y, m, d] : first === '2001-03-03' ? [m, d, y] : [d, m, y];
    await p.js(`${field(name)}.focus()`);
    for (const number of order.join('')) await p.key(number);
  };
  const adOf = (doc) => doc.modules.find((m) => m.type === 'advertisement');
  const says = () => p.js(`document.querySelector('#easyPanel [data-ad-says]').textContent`);
  const under = () => p.js(`[].map.call(document.querySelectorAll('#easyPanel .easy-ad small'),function(n){return n.textContent;})`);
  await p.goto('/studio/?ap=YQM'); await p.start();
  await p.click('[data-template="flight-list"]'); await p.editor();
  await p.click('#studioCanvas .canvas-module[data-module-id="list-flights"]');
  await p.click('#easyPanel [data-easy="delete"]');
  await p.until('the whole screen', `!!document.querySelector('#easyPanel [data-easy-add="advertisement"]')`);
  for (const name of ['sea', 'hills']) {
    await p.click(name === 'sea' ? '#easyPanel [data-easy-add="advertisement"]' : '#easyPanel [data-easy="ad-picture"]');
    await p.until('the pictures', `!!document.querySelector('#studioDialog[open] [data-pick-src*="${name}"]')`);
    await p.click(`[data-pick-src*="${name}"]`);
    await p.doc((doc) => adOf(doc) && adOf(doc).props.images.some((src) => src.includes(name)));
  }
  assert.deepEqual(await under(), ['Always', 'Always']);
  await p.click('#easyPanel [data-ad-pick="1"]');
  await p.until('its times', `!!document.querySelector('#easyPanel [data-ad-time="from"]')`);
  await p.until('it is the one on the picture', `/hills/.test((document.querySelector('#studioCanvas .fx-ad-picture img')||{}).src||'')`);
  await type('from', '2020-01-05'); await type('until', '2020-02-01');
  // the click is not lost, though the field is left by it
  await p.click('#easyPanel [data-ad-day="6"]'); await p.click('#easyPanel [data-ad-day="7"]');
  assert.deepEqual(await values(), ['2020-01-05', '2020-02-01', '', '']);
  // one hour alone is to midnight, and stays when the other is emptied
  await set('start', '06:00');
  assert.equal(await says(), 'January 5, 2020 to February 1, 2020, Monday to Friday, 6:00am to 12:00am');
  await p.js(`${field('end')}.focus()`); await p.key('1'); await p.key('0');
  await p.until('ten, and not one', `/6:00am to 10:00am$/.test(document.querySelector('#easyPanel [data-ad-says]').textContent)`);
  await set('end', '');
  assert.deepEqual((await values()).slice(2), ['06:00', '00:00']);
  // midnight first waits for the other hour
  await p.click('#easyPanel [data-ad-do="always"]');
  assert.deepEqual([await says(), await values()], ['Always', ['', '', '', '']]);
  await set('start', '00:00'); assert.equal(await says(), 'Always');
  await set('end', '06:00'); assert.equal(await says(), '12:00am to 6:00am');
  // a last day before the first one is the same day; the same hour twice is none
  await set('from', '2020-01-05'); await set('until', '2020-01-02');
  assert.deepEqual((await values()).slice(0, 2), ['2020-01-02', '2020-01-02']);
  await type('until', '2020-02-01'); await type('from', '2020-01-05'); await set('end', '12:00'); await set('start', '12:00');
  assert.deepEqual(await values(), ['2020-01-05', '2020-02-01', '00:00', '12:00']);
  await set('start', '06:00'); await p.click('#easyPanel [data-ad-day="6"]'); await p.click('#easyPanel [data-ad-day="7"]');
  const doc = await p.doc((d) => adOf(d).props.adTimes && adOf(d).props.adTimes[0].end === '12:00');
  const hills = adOf(doc).props.images.find((src) => src.includes('hills'));
  assert.deepEqual(plain(adOf(doc).props.adTimes), [{ src: hills, from: '2020-01-05', until: '2020-02-01', days: [1, 2, 3, 4, 5], start: '06:00', end: '12:00' }]);
  assert.deepEqual(await under(), ['Always', 'Ended']);
  // the seconds are kept, and the click that leaves them is not lost
  await p.js(`(function(n){n.focus();n.select();})(document.querySelector('#easyPanel [data-ad-seconds]'))`); await p.key('9');
  // done: the picture shows what a TV shows now
  await p.click('#easyPanel [data-ad-do="done"]');
  await p.until('it is put away', `!document.querySelector('#easyPanel [data-ad-time]')`);
  assert.equal(adOf(await p.doc((d) => adOf(d).props.seconds === 9)).props.seconds, 9);
  await p.until('the other one', `/sea/.test((document.querySelector('#studioCanvas .fx-ad-picture img')||{}).src||'')`);
  await p.saved();
  const id = await p.js(`new URLSearchParams(location.search).get('design')`), sent = await s.staff('GET', '/api/studio/designs/YQM/' + id);
  assert.deepEqual(plain(adOf(sent.json.document || sent.json).props.adTimes), plain(adOf(doc).props.adTimes), 'the server has them');
  await p.click('#easyPutOn');
  await p.until('the window of the TVs', `document.querySelector('#easyDialog').open&&!!document.querySelector('[data-tv-code]')`);
  await p.click('[data-tv-code]', 'Departures hall'); await p.click('#easyDialog .easy-go', 'Put it on Departures hall'); await p.title('Done');
  const wall = await s.tv('HALL22', '10:00:00');
  await wall.until('the advert that is on', `location.pathname==='/studio/player.html'&&/sea/.test((document.querySelector('#playerFrame .fx-ad-picture img')||{}).src||'')`, 40000);
  // taken out, its times go with it
  await p.js(`(function(d){if(d.open)d.close();})(document.querySelector('#easyDialog'))`);
  await p.click('#studioCanvas .canvas-module[data-module-type="advertisement"]');
  await p.click('#easyPanel [data-ad-out="1"]');
  await p.doc((d) => adOf(d).props.images.length === 1 && !adOf(d).props.adTimes);
  assert.deepEqual(s.errors, []);
});
