// THE HOURS OF A TV (v24319): black outside them, with a small clock.
//
//   the rule     hours that end on the next day belong to the day they begin,
//                at the time of the airport, as those of an advert.
//   never black  while the TV has a flight to show, while the emergency screen
//                is on, before the flights were read, after a touch.
//   the server   one write for all the TVs of an airport; nothing else that is
//                saved on a TV takes its hours away.
//   by hand      set in the Studio, black on the wall, and back for a flight.
//
// Nothing leaves this process.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');
const { open } = require('./render/studio-browser.js');
// (a value of the test, as the page reads it: never as text in its code)
const asText = (value) => "new TextDecoder().decode(Uint8Array.from(atob('" + Buffer.from(String(value), 'utf8').toString('base64') + "'),function(c){return c.charCodeAt(0);}))";

const ROOT = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
globalThis.BoardStrings = require('../fids-current/js/board-strings.js');
const Schema = require('../fids-current/js/studio-schema.js');
globalThis.OrionStudioData = require('../fids-current/js/studio-data.js');
const Render = require('../fids-current/js/studio-render.js');
const Hours = require('../fids-current/js/screen-hours.js');
const MIN = 60000;

test('the rule is the one of the adverts, each quarter of an hour of two weeks', () => {
  const lists = [{ start: '05:00', end: '23:30' }, { start: '05:00', end: '01:00' }, { start: '22:00', end: '06:15', days: [5, 6] }, { start: '00:00', end: '12:00', days: [1] }, { start: '12:00', end: '00:00', days: [7] }, { start: '04:45', end: '00:15', days: [1, 2, 3, 4, 5] }];
  for (let at = Date.UTC(2027, 2, 8); at < Date.UTC(2027, 2, 22); at += 15 * MIN) {
    const day = new Date(at), now = { day: day.getUTCDay() || 7, minutes: day.getUTCHours() * 60 + day.getUTCMinutes() };
    for (const one of lists) assert.equal(Hours.isOn([one], now), Schema.advertState(Object.assign({ src: 'x' }, one), { day: day.toISOString().slice(0, 10), minutes: now.minutes }) === 'on', JSON.stringify(one) + ' ' + day.toISOString());
  }
  assert.equal(Hours.isOn([], { day: 1, minutes: 0 }), true, 'none: always on');
  const two = [{ start: '04:00', end: '09:00' }, { start: '16:00', end: '23:00', days: [6, 7] }];
  assert.deepEqual([[3, 300], [3, 1000], [6, 1000], [6, 700]].map(([day, minutes]) => Hours.isOn(two, { day, minutes })), [true, false, true, false]);
});

test('at the time of the airport: the day and the minutes the adverts go by, also the nights the clocks change', () => {
  for (const zone of ['America/Moncton', 'Asia/Tokyo', 'Pacific/Auckland', 'America/St_Johns'])
    for (const at of [Date.UTC(2027, 0, 2, 3, 59), Date.UTC(2027, 0, 2, 4, 0), Date.UTC(2027, 2, 14, 5, 59), Date.UTC(2027, 2, 14, 6, 1), Date.UTC(2026, 10, 1, 5, 30), Date.UTC(2027, 11, 31, 23, 59)]) {
      const adverts = Render.dayThere({ airport: { timezone: zone }, nowMs: at }), here = Hours.there(at, zone);
      assert.deepEqual(here, { day: new Date(adverts.day + 'T00:00:00Z').getUTCDay() || 7, minutes: adverts.minutes }, zone + ' ' + new Date(at).toISOString());
    }
  assert.equal(Hours.there(Date.now(), ''), null, 'with no zone nobody knows the time');
});

test('a flight to show: in the next 90 minutes, late, just landed, or with no time', () => {
  const now = 1e12, has = (...at) => Hours.hasFlight(at.map((minutes) => ({ at: now + minutes * MIN })), now);
  assert.deepEqual([has(), has(91), has(90), has(91, 300, 12), has(-30), has(-31), has(-31, 400), has(95, 400)], [false, false, true, true, true, false, false, false]);
  assert.deepEqual([NaN, 0, undefined, null].map((at) => Hours.hasFlight([{ at }], now)), [true, true, true, true], 'no time known');
  // [status, minutes past its time as known now, past its planned time, more] → shown
  for (const [status, past, since, more, shown] of [
    ['Arrived', 45, 45, {}, true], ['landed', 46, 46, {}, false], ['Departed', -5, -5, {}, false],
    ['Delayed', 170, 170, {}, true], ['Delayed', 181, 181, {}, false], ['Delayed', 45, 120, { revised: true }, false], ['Delayed', 45, 120, { revised: true, held: true }, true],
    ['En route', 100, 100, {}, true], ['active', 50, 400, { revised: true }, true], ['active', 61, 400, { revised: true }, false],
    ['Gate closed', 60, 60, {}, true], ['Boarding', 61, 61, {}, false], ['Cancelled', 25, 25, {}, true], ['cancelled', 31, 31, {}, false], ['Diverted', 40, 40, {}, false], ['ontime', 31, 31, {}, false]
  ]) assert.equal(Hours.due(Object.assign({ at: now - past * MIN, sched: now - since * MIN, status }, more), now), shown, [status, past, since, JSON.stringify(more)].join(' '));
  assert.deepEqual(['—', '', null, undefined, '-', 'TBA', ' tbd ', 'N/A', '4', 'B12', 'TB1'].map(Hours.noPlace), [true, true, true, true, true, true, true, true, false, false, false]);
});

test('whatever the boards and the screens of the Studio still list past its time keeps a TV on', () => {
  const core = read('fids-current/js/fids-core.js'), from = core.indexOf('function _fidsBoardRowPlace('), names = ['BOARDING_HOLD_MIN', 'BOARD_TRAIL_MIN', 'DEPART_TRAIL_HRS', 'BIDS_WINDOW_TRAIL_MS'];
  const values = names.map((name) => new RegExp('\\n(?:var|const) (' + name + ' = [^;]+);').exec(core)[1]);
  const place = new Function('var ' + values.join(', ') + ';' + core.slice(from, core.indexOf('\n}\n', from) + 2) + 'return _fidsBoardRowPlace;')(), now = 1e12;
  let seen = 0;
  for (const status of ['ontime', 'scheduled', 'boarding', 'final', 'finalcall', 'gateclosed', 'active', 'delayed', 'early', 'arrived', 'landed', ''])
    for (let since = -80; since <= 260; since += 5) for (const late of [null, 15, 60, 200]) for (const held of [false, true]) {
      const sched = now - since * MIN, rev = late == null ? null : sched + late * MIN;
      const flight = { at: rev || sched, sched, revised: !!rev, status, held };
      const board = place({ _sortTs: sched, _revTs: rev, status, _stExplicit: held }, now), words = { status: status === 'active' ? 'En route' : status === 'delayed' ? 'Delayed' : status, at: rev || sched, held, newTime: !!rev };
      const studio = flight.at < now && ['board', 'gate', 'belt'].some((kind) => globalThis.OrionStudioData.tvRows([words], kind, now).length > 0);
      if (flight.at - now > 90 * MIN || !board && !studio) continue;
      // (the belts of the Studio keep any row for 45 minutes; one that has not landed is not on the belt)
      if (!board && studio && !/arrived|landed/.test(status) && now - flight.at > 30 * MIN && !['board', 'gate'].some((kind) => globalThis.OrionStudioData.tvRows([words], kind, now).length)) continue;
      seen++; assert.equal(Hours.due(flight, now), true, [status, since, late, held, board, studio].join(' '));
    }
  assert.ok(seen > 900, String(seen));
  assert.match(values[3], /= 45 \* 60000$/, 'the bags of a flight are on the belt for 45 minutes, as in due');
});

// ── a page, with a clock of its own ───────────────────────────────────────
function page(options) {
  const given = Object.assign({ search: '?ap=YQM&screen=HALL22', store: {} }, options), kept = new Map(Object.entries(given.store)), heard = {}, timers = [];
  let now = given.now, cover = null, pressed = 0;
  const waits = [];
  class Clock extends Date { constructor(...a) { if (a.length) super(...a); else super(now); } static now() { return now; } }
  const node = (tag) => ({ tag, style: {}, children: [], setAttribute() {}, appendChild(child) { this.children.push(child); }, remove() { cover = null; } });
  const win = { BoardStrings, location: { search: given.search }, localStorage: { getItem: (k) => kept.has(k) ? kept.get(k) : null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) },
    document: { createElement: node, documentElement: { appendChild(child) { cover = child; } } }, addEventListener: (name, f) => { heard[name] = f; }, setInterval: (f) => timers.push(f), setTimeout: (f, ms) => waits.push({ f, at: now + ms }), FidsStatus: given.clock && { now: given.clock } };
  win.self = win; win.top = given.framed ? {} : win;
  vm.runInNewContext(read('fids-current/js/screen-hours.js'), { window: win, URLSearchParams, Date: Clock, JSON, Math, Number, String, Array, module: undefined });
  const api = win.OrionScreenHours;
  return { api, kept, black: () => !!cover, clock: () => cover && cover.children[0].textContent, spot: () => cover && cover.children[0].style, press: (type) => { let stopped = false, held = false; const event = { type, stopImmediatePropagation() { stopped = true; }, preventDefault() { held = true; } }; if (heard[type]) heard[type](event); if (!stopped) pressed++; return [stopped, held]; },
    reached: () => pressed, seen: () => !cover || cover.style.opacity === '0',
    start: (know) => api.start(Object.assign({ zone: () => 'America/Moncton', flights: () => [], turned: () => '' }, know)), line: (hours, more) => api.take(Object.assign({ claimed: true, hours }, more)),
    now: () => now, at(ms) { now = ms; waits.splice(0).forEach((wait) => { if (wait.at <= now) wait.f(); else waits.push(wait); }); timers.forEach((f) => f()); }, later(minutes) { this.at(now + minutes * MIN); } };
}
const NIGHT = Date.UTC(2027, 0, 5, 6, 10);                    // 2:10 on Tuesday in Moncton
const DAY = [{ start: '05:00', end: '01:00' }];
const wasBlack = (at) => ({ [Hours.KEY]: JSON.stringify({ id: 'HALL22', hours: DAY, zone: 'America/Moncton', darkAt: at }) });

test('black outside the hours with the time in another place each minute, and on again by itself', () => {
  const p = page({ now: NIGHT });
  p.start(); assert.equal(p.black(), false, 'no hours: on');
  p.line(DAY); assert.equal(p.black(), true); assert.equal(p.clock(), '02:10');
  const across = new Set(), down = new Set();
  for (let i = 0; i < 40; i++) { across.add(p.spot().left); down.add(p.spot().top); assert.ok(parseFloat(p.spot().left) < 86 && parseFloat(p.spot().top) < 88); p.later(1); }
  assert.ok(across.size > 35 && down.size > 35);
  p.at(Date.UTC(2027, 0, 5, 9, 0)); assert.equal(p.black(), false, '5:00');
  p.at(Date.UTC(2027, 0, 6, 4, 59)); assert.equal(p.black(), false, '0:59'); p.at(Date.UTC(2027, 0, 6, 5, 0)); assert.equal(p.black(), true, '1:00');
  p.line([]); assert.equal(p.black(), false, 'always on again'); assert.equal(p.kept.size, 0);
  p.line(DAY); p.line(undefined, { emergency: true }); assert.equal(p.black(), false, 'the emergency screen');
});

test('never while there is a flight, never before the flights were read or the time is known', () => {
  let flights = null, zone = '';
  const p = page({ now: NIGHT });
  p.start({ flights: () => flights, zone: () => zone }); p.line(DAY);
  assert.equal(p.black(), false, 'neither is known'); flights = []; p.later(1); assert.equal(p.black(), false, 'the time is not');
  zone = 'America/Moncton'; p.later(1); assert.equal(p.black(), true);
  flights = [{ at: NIGHT + 92 * MIN }]; p.at(NIGHT + 1 * MIN); assert.equal(p.black(), true); p.at(NIGHT + 2 * MIN); assert.equal(p.black(), false, '90 minutes before it leaves');
  p.at(NIGHT + 120 * MIN); assert.equal(p.black(), false, 'late'); flights = []; p.later(1); assert.equal(p.black(), true, 'and it has left');
  // the feed is down: what it knew stands for twenty minutes, then it is on
  flights = null; p.later(19); assert.equal(p.black(), true); p.later(2); assert.equal(p.black(), false);
  flights = []; p.later(1); assert.equal(p.black(), true, 'read again');
  flights = [{ at: p.now() + 10 * MIN }]; p.later(1); flights = null; p.later(15); assert.equal(p.black(), false, 'and a flight it knew of stands too');
  const wrong = page({ now: NIGHT }); wrong.start({ flights() { throw new Error('broken'); } }); wrong.line(DAY); assert.equal(wrong.black(), false, 'a page that cannot say stays on');
});

test('a page that starts again at night is black from the start, two minutes at most without its flights', () => {
  const p = page({ now: NIGHT, store: wasBlack(NIGHT - 3 * MIN) });
  assert.equal(p.black(), true, 'before anything is read'); p.start({ flights: () => null }); assert.equal(p.black(), true);
  p.later(3); assert.equal(p.black(), false, 'no flights after two minutes: on');
  assert.equal(page({ now: NIGHT, store: wasBlack(NIGHT - 60 * MIN) }).black(), false, 'an hour ago is not a moment ago');
  assert.equal(page({ now: NIGHT, store: wasBlack(NIGHT - 3 * MIN), search: '?ap=YQM&screen=HALL22&design=emergency-screen&emergency=1' }).black(), false, 'red is never late');
  assert.equal(page({ now: NIGHT, store: wasBlack(NIGHT - 3 * MIN), search: '?ap=YQM&screen=GATE44' }).black(), false, 'another TV');
  assert.equal(page({ now: NIGHT, store: wasBlack(NIGHT - 3 * MIN), search: '?ap=YQM' }).black(), false, 'no TV of the list');
  assert.equal(page({ now: NIGHT, store: wasBlack(NIGHT - 3 * MIN), framed: true }).black(), false, 'a picture in another page');
});

test('a touch or a key shows the screen for five minutes', () => {
  const p = page({ now: NIGHT }); p.start(); p.line(DAY);
  for (const name of ['pointerdown', 'keydown']) { p.press(name); assert.equal(p.seen(), true); p.press('pointerup'); p.later(4); assert.equal(p.black(), false); p.later(2); assert.equal(p.black(), true); }
});

test('the touch that shows the screen presses nothing under the black; the next one does', () => {
  const p = page({ now: NIGHT }); p.start(); p.line(DAY);
  for (const name of ['pointerdown', 'touchstart', 'pointerup', 'touchend', 'mousedown', 'mouseup']) assert.deepEqual(p.press(name), [true, false], name);
  assert.deepEqual(p.press('click'), [true, true]); assert.equal(p.reached(), 0);
  p.later(1 / 60); assert.equal(p.black(), false, 'a second later the black is gone');
  assert.deepEqual([p.press('pointerdown'), p.press('click')], [[false, false], [false, false]]); assert.equal(p.reached(), 2);
  // a long press, and a finger that is never heard to leave
  p.later(6); assert.equal(p.black(), true); p.press('pointerdown'); p.later(4 / 60); assert.deepEqual([p.black(), p.seen()], [true, true], 'seen through, and still over the page');
  p.press('contextmenu'); p.later(7 / 60); assert.equal(p.black(), false); assert.equal(p.reached(), 2);
  p.later(6); assert.deepEqual(p.press('keydown'), [true, true]); assert.equal(p.black(), false); assert.equal(p.reached(), 2);
});

test('a TV whose own clock is wrong goes by the clock of the airport, when the page has it', () => {
  // it thinks it is 2:10 in the night, and it is 7:10 in the morning
  const p = page({ now: NIGHT, clock: () => NIGHT + 5 * 60 * MIN }); p.start(); p.line(DAY); assert.equal(p.black(), false);
  // and the other way: 2:10, on a TV that has 11:10 in the morning
  const q = page({ now: NIGHT + 9 * 60 * MIN, clock: () => q.now() - 9 * 60 * MIN }); q.start(); q.line(DAY); assert.equal(q.black(), true); assert.equal(q.clock(), '02:10');
  q.press('keydown'); assert.equal(q.black(), false); q.later(6); assert.equal(q.black(), true);
  const broken = page({ now: NIGHT, clock: () => { throw new Error('no'); } }); broken.start(); broken.line(DAY); assert.equal(broken.clock(), '02:10');
});

// ── the server ────────────────────────────────────────────────────────────
let made = 0;
async function worker() {
  const mod = await import(pathToFileURL(path.join(ROOT, 'workers', 'fids-proxy.js')).href + '?hours=' + (++made)), m = new Map(), state = { writes: 0 };
  const kv = { async get(k, o) { const v = m.has(k) ? m.get(k) : null; return v !== null && (o === 'json' || o && o.type === 'json') ? JSON.parse(v) : v; }, async put(k, v) { if (k === 'screens') state.writes++; m.set(k, String(v)); }, async delete(k) { m.delete(k); }, async list() { return { keys: [...m.keys()].map((name) => ({ name })), list_complete: true }; } };
  const env = { FIDS_USERS: kv, JWT_SECRET: crypto.randomBytes(24).toString('hex') };
  const call = async (method, p, body, token) => {
    const res = await mod.default.fetch(new Request('https://fids-proxy.test' + p, { method, headers: Object.assign({ 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.9' }, token ? { Authorization: 'Bearer ' + token } : {}), body: body === undefined ? undefined : JSON.stringify(body) }), env, { waitUntil() {} });
    return { status: res.status, json: await res.json().catch(() => null) };
  };
  const signIn = async (name, role, airports) => {
    const pass = crypto.randomBytes(12).toString('hex'), salt = crypto.randomBytes(16);
    m.set('user:' + name, JSON.stringify({ role, airports, displayName: name, password: { alg: 'pbkdf2-sha256', salt: salt.toString('base64'), iterations: 1000, hash: crypto.pbkdf2Sync(pass, salt, 1000, 32, 'sha256').toString('base64') } }));
    return (await call('POST', '/auth/login', { username: name, password: pass })).json.token;
  };
  const line = (name, airport, board, gate) => ({ name, airport, board, gate: gate || '' });
  m.set('screens', JSON.stringify({ v: 1, screens: { HALL22: line('Hall', 'YQM', 'fids'), GATE44: Object.assign(line('Gate 4', 'YQM', 'gids', '4'), { boardDesign: 'ours' }), HALL77: line('Halifax', 'YHZ', 'fids') } }));
  const boss = await signIn('boss', 'admin');
  return { m, state, call, signIn, boss, put: (screens, token, ap) => call('PUT', '/api/screen-hours/' + (ap || 'YQM'), { screens }, token || boss), tv: async (id) => (await call('GET', '/api/screens/' + id)).json };
}

test('one write for the TVs of an airport, by its Manager or an Admin, all of them or none', async () => {
  const w = await worker(), manager = await w.signIn('manager', 'operator', ['YQM']), other = await w.signIn('other', 'operator', ['YHZ']), viewer = await w.signIn('viewer', 'viewer', ['YQM']);
  for (const token of [other, viewer]) assert.equal((await w.put({ HALL22: DAY }, token)).status, 403);
  assert.ok((await w.call('PUT', '/api/screen-hours/YQM', { screens: { HALL22: DAY } })).status >= 401);
  assert.equal(w.state.writes, 0);
  const r = await w.put({ HALL22: DAY, GATE44: [{ start: '04:30', end: '23:45', days: [7, 1, 2, 3, 4, 5, 6] }] }, manager);
  assert.deepEqual([r.status, r.json], [200, { airport: 'YQM', hours: { HALL22: DAY, GATE44: [{ start: '04:30', end: '23:45' }] } }]);
  assert.equal(w.state.writes, 1);
  assert.deepEqual((await w.tv('HALL22')).hours, DAY); assert.equal((await w.tv('GATE44')).boardDesign, 'ours', 'its design stands'); assert.equal('hours' in await w.tv('HALL77'), false);
  for (const bad of [{ HALL77: DAY }, { HALL22: null, NOPE22: DAY }, { HALL22: [{ start: '5:00', end: '01:00' }] }, { HALL22: [{ start: '05:00', end: '05:00' }] }, { HALL22: [{ start: '05:00', end: '24:00' }] }, { HALL22: [{ start: '05:00', end: '06:00', days: [] }] }, { HALL22: [{ start: '05:00', end: '06:00', days: [0] }] }, { HALL22: [{ start: '05:00', end: '06:00', days: [1, 1] }] }, { HALL22: [{ start: '05:00', end: '06:00', from: 'x' }] }, { HALL22: 'always' }, { HALL22: Array(8).fill(DAY[0]) }, {}]) assert.equal((await w.put(bad)).status, 400, JSON.stringify(bad));
  assert.equal(w.state.writes, 1); assert.deepEqual((await w.tv('HALL22')).hours, DAY);
  // what the server keeps is what a TV reads, unchanged
  for (const hours of [DAY, [{ start: '22:00', end: '06:00', days: [5, 6] }, { start: '08:00', end: '09:00' }]]) { await w.put({ HALL22: hours }); assert.deepEqual(Hours.clean((await w.tv('HALL22')).hours), hours); }
  await w.put({ HALL22: null }); assert.equal('hours' in await w.tv('HALL22'), false);
});

test('its hours stay when anything else of the TV is saved, and the emergency screen has none', async () => {
  const w = await worker(); await w.put({ HALL22: DAY, GATE44: DAY });
  const save = (id, body) => w.call('PUT', '/api/screens/' + id, body, w.boss);
  assert.equal((await save('HALL22', { name: 'Big hall', airport: 'YQM', board: 'fids', choices: { langs: ['fr'] } })).status, 200); assert.deepEqual((await w.tv('HALL22')).hours, DAY);
  assert.equal((await save('GATE44', { name: 'Belt', airport: 'YHZ', board: 'bids', belt: '2', design: '' })).status, 200); assert.deepEqual((await w.tv('GATE44')).hours, DAY);
  assert.equal((await save('HALL22', { name: 'Hall', airport: 'YQM', board: 'fids', hours: [{ start: '9', end: '10' }] })).status, 400);
  assert.equal((await save('HALL22', { name: 'Hall', airport: 'YQM', board: 'fids', hours: null })).status, 200); assert.equal('hours' in await w.tv('HALL22'), false);
  await w.put({ HALL22: DAY });
  await w.call('PUT', '/api/emergency/YQM', { on: true }, w.boss); const red = await w.tv('HALL22'); assert.equal(red.emergency, true); assert.equal('hours' in red, false);
  await w.call('PUT', '/api/emergency/YQM', { on: false }, w.boss); await new Promise((go) => setTimeout(go, 1100)); assert.deepEqual((await w.tv('HALL22')).hours, DAY);
});

test('every page a TV of the list can open loads it before it draws', () => {
  for (const file of ['fids', 'gids', 'bids', 'traffic', 'studio/player']) {
    const html = read('fids-current/' + file + '.html'), at = (name) => html.search(new RegExp('<script src="(\\.\\./)?js/' + name + '\\.js\\?v=\\d+"')), before = file === 'studio/player' ? at('studio-player') : html.search(/^\s*<body/m);
    assert.ok(at('board-strings') > 0 && at('board-strings') < at('screen-hours') && at('screen-hours') < before, file);
  }
});

test('by hand, in the Studio: for all the TVs, for one, and what is typed is never lost, nor anything undone unseen', { timeout: 400000 }, async (t) => {
  const s = await open(t, { brain: true });
  if (!s) return;
  const p = s.studio, line = async (id) => (await s.call('GET', '/api/screens/' + id)).json;
  const go = () => p.js(`document.querySelector('#easyDialogBody .easy-foot .easy-go').textContent`);
  const time = (name, value) => p.js(`(function(n){n.value='${value}';n.dispatchEvent(new Event('input',{bubbles:true}));})(document.querySelector('[data-hours-time="${name}"]'))`);
  // (an answer of the server that does not come, or is a no: no(which address, 'none' or the number))
  const no = (what, how) => p.js(`if(!window.__no){window.__no=[];(function(real){window.fetch=function(u,o){var no=window.__no&&window.__no[0]&&new RegExp(window.__no[0]).test(String(u))?window.__no[1]:'';if(no==='none')return Promise.reject(new TypeError('offline'));if(no)return Promise.resolve(new Response('{"error":"no"}',{status:Number(no),headers:{'Content-Type':'application/json'}}));return real.apply(window,arguments);};})(window.fetch);}1`).then(() => p.js(`window.__no=[${asText(what)},${asText(how || '')}];1`));
  await p.goto('/studio/?ap=YQM'); await p.start();
  await p.click('#easyHours'); await p.until('the TVs', `document.querySelectorAll('[data-hours-tv][aria-pressed="true"]').length===3`);
  assert.equal(await go(), 'Save for 3 TVs'); assert.equal(await p.js(`document.querySelector('#easyHoursSome').hidden`), true);
  await p.click('[data-hours-some="yes"]');
  await time('start', '05:00'); await time('end', '05:00'); await p.click('#easyDialogBody .easy-foot .easy-go');
  await p.until('why not', `/The two times are the same/.test(document.querySelector('#easyDialogBody').innerText)`);
  await time('end', '01:00');
  if (process.env.SHOTS) await p.shot(process.env.SHOTS + '/hours-window.png');
  await p.click('#easyDialogBody .easy-foot .easy-go'); await p.title('Saved');
  assert.match(await p.says('#easyDialogBody'), /On 5:?0?0? ?am to 1:?0?0? ?am\. The TVs follow/i);
  assert.deepEqual([(await line('HALL22')).hours, (await line('GATE44')).hours], [DAY, DAY]);
  // the gate alone, on other days: what it has is in the window
  await p.click('#easyDialogBody .easy-foot .easy-go'); await p.closed(); await p.click('#easyHours'); await p.until('the same hours', `document.querySelectorAll('[data-hours-tv][aria-pressed="true"]').length===3&&document.querySelector('[data-hours-time="end"]').value==='01:00'`);
  await p.click('[data-hours-tv="HALL22"]'); await p.click('[data-hours-tv="DESK24"]'); assert.equal(await go(), 'Save for 1 TV');
  await p.click('[data-hours-day="7"]'); await p.click('#easyDialogBody .easy-foot .easy-go'); await p.title('Saved');
  assert.deepEqual([(await line('HALL22')).hours, (await line('GATE44')).hours], [DAY, [{ start: '05:00', end: '01:00', days: [1, 2, 3, 4, 5, 6] }]]);
  await p.click('#easyDialogBody .easy-foot .easy-go'); await p.closed();
  // on a phone the whole bar is on the screen
  for (const width of [360, 390]) { await p.size(width, 800); assert.equal(await p.js(`document.documentElement.scrollWidth<=innerWidth&&document.querySelector('#easyAccount').getBoundingClientRect().right<=innerWidth`), true, 'wide as a phone: ' + width); }
  await p.size(1440, 900);
  // different hours: nobody is picked. What is typed first stays, whoever is picked then
  const some = `!document.querySelector('#easyHoursSome').hidden`, at = (name) => p.js(`document.querySelector('[data-hours-time="${name}"]').value`);
  const openIt = () => p.click('#easyHours').then(() => p.until('the window', `document.querySelectorAll('[data-hours-tv]').length>0`));
  assert.equal((await s.staff('PUT', '/api/screen-hours/YQM', { screens: { HALL22: null, DESK24: [{ start: '04:00', end: '09:00' }, { start: '16:00', end: '23:00' }] } })).status, 200);
  await openIt(); assert.equal(await go(), 'Pick a TV first');
  await p.click('[data-hours-tv="HALL22"]'); await p.click('[data-hours-tv="GATE44"]'); await p.click('[data-hours-tv="HALL22"]');
  assert.deepEqual([await go(), await p.js(some), await at('end')], ['Save for 1 TV', true, '01:00'], 'the hours of the one that is left');
  await p.click('[data-hours-tv="GATE44"]'); await p.click('[data-hours-some="yes"]'); await time('start', '06:00'); await time('end', '22:00');
  await p.click('[data-hours-tv="HALL22"]'); assert.deepEqual([await p.js(some), await at('start'), await at('end')], [true, '06:00', '22:00']);
  // more hours than the window shows: saved as they are, unless they are changed
  await p.js(`document.querySelector('#easyDialog').close()`); await openIt(); await p.click('[data-hours-tv="DESK24"]');
  assert.equal(await p.js(`document.querySelector('#easyHoursMore').hidden`), false);
  await p.click('#easyDialogBody .easy-foot .easy-go'); await p.title('Saved'); assert.equal((await line('DESK24')).hours.length, 2);
  await p.click('#easyDialogBody .easy-foot .easy-go'); await p.closed();
  // somebody else saves while the window is open: shown, and not undone unseen
  await openIt(); await p.click('[data-hours-tv="HALL22"]'); await p.click('[data-hours-some="yes"]');
  assert.equal((await s.staff('PUT', '/api/screen-hours/YQM', { screens: { HALL22: [{ start: '03:00', end: '04:00' }] } })).status, 200);
  await p.click('#easyDialogBody .easy-foot .easy-go'); await p.until('told', `/Somebody else just changed these hours/.test(document.querySelector('#easyDialogBody').innerText)`);
  assert.equal((await line('HALL22')).hours[0].start, '03:00'); assert.equal(await at('start'), '05:00');
  // a TV that left the list meanwhile is not picked any more
  await p.click('[data-hours-tv="DESK24"]'); const desk = { name: 'Porter desk', airport: 'YQM', board: 'checkin', gate: '' };
  assert.equal((await s.staff('DELETE', '/api/screens/DESK24')).status, 200);
  await p.click('#easyDialogBody .easy-foot .easy-go'); await p.until('gone', `/A TV was taken off the list/.test(document.querySelector('#easyDialogBody').innerText)`);
  assert.equal(await go(), 'Save for 1 TV'); await p.click('#easyDialogBody .easy-foot .easy-go'); await p.title('Saved');
  assert.deepEqual((await line('HALL22')).hours, DAY); await p.click('#easyDialogBody .easy-foot .easy-go'); await p.closed();
  // all the same again
  assert.equal((await s.staff('PUT', '/api/screens/DESK24', desk)).status, 200);
  assert.equal((await s.staff('PUT', '/api/screen-hours/YQM', { screens: { HALL22: DAY, GATE44: DAY, DESK24: DAY } })).status, 200);
  await openIt(); await p.click('[data-hours-some=""]'); await p.click('#easyDialogBody .easy-foot .easy-go'); await p.title('Saved');
  assert.match(await p.says('#easyDialogBody'), /3 TVs always on/); assert.equal('hours' in await line('GATE44'), false);
  // the sign-in of yesterday is asked for again, when it opens and when it saves; no internet is said as that
  await p.click('#easyDialogBody .easy-foot .easy-go'); await p.closed();
  await openIt(); await no('api/', 'none'); await p.click('#easyDialogBody .easy-foot .easy-go'); await p.title('The server did not answer');
  await no(''); await p.click('#easyDialogBody .easy-foot .easy-go'); await p.until('the window again', `document.querySelectorAll('[data-hours-tv][aria-pressed="true"]').length===3`);
  await no('api/', '401'); await p.click('#easyDialogBody .easy-foot .easy-go'); await p.title('Your sign-in has ended');
  await no(''); await p.js(`document.querySelector('#easyDialog').close();localStorage.clear()`); await p.reload(); await p.start();
  await no('api/', '401'); await p.click('#easyHours'); await p.title('Your sign-in has ended');
  assert.equal(await p.js(`!!document.querySelector('#easyPass')`), true);
});

test('by hand, on the wall: black at night, on for its own flight, in an emergency and when nobody knows', { timeout: 400000 }, async (t) => {
  const s = await open(t, { brain: true });
  if (!s) return;
  const line = async (id) => (await s.call('GET', '/api/screens/' + id)).json;
  assert.equal((await s.staff('PUT', '/api/screen-hours/YQM', { screens: { HALL22: DAY, GATE44: DAY, DESK24: DAY } })).status, 200);
  // on the wall at 2:10 in the night, its flights hours away
  const read = `typeof data!=='undefined'&&data.dep.length===3`, black = `!!document.querySelector('#ocScreenHours')`, clock = `(document.querySelector('#ocScreenHours')||{}).textContent`;
  let tv = await s.tv('GATE44', '02:10:00'); await tv.js(`localStorage.setItem('ahead','300')`); await tv.reload();
  await tv.until('its board', `location.pathname==='/gids.html'`, 40000); await tv.until('black with its flights read', read + '&&' + black, 60000); assert.match(await tv.js(clock), /^02:1\d$/);
  if (process.env.SHOTS) await tv.shot(process.env.SHOTS + '/hours-tv.png');
  // it starts again: black from the first moment
  await tv.goto('/gids.html?ap=YQM&screen=GATE44&gate=4'); assert.equal(await tv.js(black), true);
  await tv.press(600, 400); await tv.until('on for a touch', `!${black}`, 5000);
  // its flight leaves in 75 minutes (40 and 35 more)
  await tv.js(`localStorage.setItem('ahead','35')`); await tv.goto('/gids.html?ap=YQM&screen=GATE44&gate=4'); await tv.until('on for its flight', read + `&&!${black}`, 60000);
  // (gate 1: its own leaves in 110 minutes, those of gates 3 and 4 in 85 and 70)
  const gate1 = { name: 'Gate 4', airport: 'YQM', board: 'gids', gate: '1' };
  assert.equal((await s.staff('PUT', '/api/screens/GATE44', gate1)).status, 200);
  await tv.js(`localStorage.setItem('ahead','30')`); await tv.goto('/gids.html?ap=YQM&screen=GATE44&gate=1'); await tv.until('black: the flights near are of other gates', read + '&&' + black, 60000);
  // the hall is on for the same flights
  await tv.goto('/fids.html?ap=YQM&screen=HALL22'); await tv.until('the hall is on, by its own hours', read + `&&!${black}&&JSON.parse(localStorage.getItem('oc_screen_hours')||'{}').id==='HALL22'`, 60000);
  assert.equal((await s.staff('PUT', '/api/screens/GATE44', Object.assign(gate1, { gate: '4' }))).status, 200);
  // the feed is down as it starts: an empty list says nothing then
  await tv.js(`localStorage.setItem('nofeed','1')`); await tv.goto('/gids.html?ap=YQM&screen=GATE44&gate=4');
  await tv.until('nobody knows its flights', `_fidsListReadAt>0&&data.dep.length===0&&_fidsHoursFlights(Date.now())===null`, 60000); assert.equal(await tv.js(black), false);
  await tv.js(`localStorage.removeItem('nofeed')`);
  // the emergency screen comes at once, and the night comes back after it
  await tv.js(`localStorage.setItem('ahead','300')`); await tv.goto('/gids.html?ap=YQM&screen=GATE44&gate=4'); await tv.until('black', black, 60000);
  await s.staff('PUT', '/api/emergency/YQM', { on: true });
  await tv.until('red', `location.pathname==='/studio/player.html'&&!${black}&&document.querySelectorAll('#playerFrame .canvas-module').length===5`, 60000);
  await s.staff('PUT', '/api/emergency/YQM', { on: false });
  await tv.until('its board, black', `location.pathname==='/gids.html'&&${black}`, 90000);
  // always on again, while it is black
  assert.equal((await s.staff('PUT', '/api/screen-hours/YQM', { screens: { GATE44: null } })).status, 200);
  await tv.until('on', `!${black}`, 60000); assert.equal('hours' in await line('GATE44'), false);
  // a design of the Studio on a TV goes by them too: the same clock, its own flights
  const look = Object.assign(Render.emergencyDocument({ iata: 'YQM', name: 'Greater Moncton', timezone: 'America/Moncton' }, ['en'], false), { id: 'hall-look', name: 'Hall', airportId: 'yqm' });
  assert.equal((await s.staff('PUT', '/api/studio/designs/YQM/hall-look', { document: look })).status, 200);
  assert.equal((await s.staff('POST', '/api/studio/designs/YQM/hall-look/publish', '')).status, 200);
  assert.equal((await s.staff('PUT', '/api/screens/HALL22', { name: 'Hall', airport: 'YQM', board: 'fids', design: 'hall-look', hours: DAY })).status, 200);
  const played = `location.pathname==='/studio/player.html'&&document.querySelectorAll('#playerFrame .canvas-module').length>0`;
  await tv.js(`localStorage.setItem('ahead','300')`); tv = await s.tv('HALL22', '02:10:00');
  await tv.until('its design, black', played + '&&' + black, 60000); assert.match(await tv.js(clock), /^02:1\d$/);
  await tv.js(`localStorage.setItem('ahead','35')`); await tv.reload(); await tv.until('on for a flight', played + `&&!${black}`, 60000);
  assert.deepEqual(s.errors, []);
});

// the nights that are hard: each case is a list of flights at 2:10 and whether
// the TV is black with it, on a board and on a design of the Studio
test('by hand, hard nights: a flight with no gate yet, one that is late with no new time, bags on the belt, a cancelled one', { timeout: 400000 }, async (t) => {
  const s = await open(t, { brain: true });
  if (!s) return;
  const far = { dep: [['AC7995', 'Montreal', 'YUL', '4', 400]], arr: [['AC7996', 'Montreal', 'YUL', '4', 400, 'OnTime', null, '2']] };
  const night = (more) => ({ dep: far.dep.concat(more.dep || []), arr: far.arr.concat(more.arr || []) });
  const gate = [
    ['nothing near', {}, true],
    ['its gate is not known yet', { dep: [['AC8001', 'Toronto', 'YYZ', '', 40]] }, false],
    ['nor its gate, and it has a terminal', { dep: [['AC8001', 'Toronto', 'YYZ', '', 40, 'OnTime', null, '1']] }, false],
    ['of another gate', { dep: [['AC8001', 'Toronto', 'YYZ', '1', 40]] }, true],
    ['cancelled in the evening', { dep: [['AC8001', 'Toronto', 'YYZ', '4', -150, 'Canceled']] }, true],
    ['late, and nobody says until when', { dep: [['AC8001', 'Toronto', 'YYZ', '4', -65, 'Delayed']] }, false]
  ], belt = [
    ['nothing near', {}, true],
    ['its bags are on the belt', { arr: [['AC8002', 'Toronto', 'YYZ', '4', -70, 'Arrived', -35, '2']] }, false],
    ['and they are not any more', { arr: [['AC8002', 'Toronto', 'YYZ', '4', -90, 'Arrived', -50, '2']] }, true],
    ['lands in 75 minutes', { arr: [['AC8002', 'Toronto', 'YYZ', '4', 75, 'OnTime', null, '2']] }, false],
    ['in the air, past its time', { arr: [['AC8002', 'Toronto', 'YYZ', '4', -35, 'EnRoute', null, '2']] }, false]
  ];
  const look = (id, family) => Object.assign(Render.emergencyDocument({ iata: 'YQM', name: 'Greater Moncton', timezone: 'America/Moncton' }, ['en'], false), { id, name: id, airportId: 'yqm', family });
  for (const [id, family] of [['own-gate', 'gids'], ['own-belt', 'bids']]) {
    assert.equal((await s.staff('PUT', '/api/studio/designs/YQM/' + id, { document: look(id, family) })).status, 200);
    assert.equal((await s.staff('POST', '/api/studio/designs/YQM/' + id + '/publish', '')).status, 200);
  }
  // four TVs side by side, each with its own flights
  const tvs = [
    ['GATE44', 'a gate', '/gids.html?ap=YQM&gate=4', { board: 'gids', gate: '4' }, gate],
    ['GATE55', 'a gate of the Studio', '/studio/player.html?ap=YQM&design=own-gate&gate=4', { board: 'gids', gate: '4', design: 'own-gate' }, gate],
    ['BELT22', 'a belt', '/bids.html?ap=YQM&belt=2', { board: 'bids', gate: '', belt: '2' }, belt],
    ['BELT33', 'a belt of the Studio', '/studio/player.html?ap=YQM&design=own-belt&belt=2', { board: 'bids', gate: '', belt: '2', design: 'own-belt' }, belt]
  ];
  await Promise.all(tvs.map(async ([id, place, address, line, cases], turn) => {
    assert.equal((await s.staff('PUT', '/api/screens/' + id, Object.assign({ name: id, airport: 'YQM', hours: DAY }, line))).status, 200);
    await s.sleep(turn * 400);
    const tv = await s.beside('02:10:00');
    await tv.goto('/credits.html');
    for (const [name, more, dark] of cases) {
      await tv.js(`localStorage.setItem('flights:${id}',${asText(JSON.stringify(night(more)))})`);
      await tv.goto(address + '&screen=' + id);
      await tv.until(place + ': ' + name + ' (read)', `window.OrionScreenHours&&OrionScreenHours.says&&OrionScreenHours.says().hours===1&&OrionScreenHours.says().flights!==null`, 40000);
      const says = await tv.js(`JSON.stringify(OrionScreenHours.says())`);
      assert.equal(JSON.parse(says).flights.length, dark ? 0 : 1, place + ': ' + name + ' ' + says);
    }
    // (as many flights as that: black at the next look, or not at all)
    await tv.js(`localStorage.setItem('flights:${id}',${asText(JSON.stringify(far))})`);
    await tv.goto(address + '&screen=' + id); await tv.until(place + ' is black', `!!document.querySelector('#ocScreenHours')`, 60000);
  }));
  // a finger on the black hall, over a row of the list: the list, and not the
  // board of that flight, which would be no TV of the list any more
  const hall = await s.beside('02:10:00'), black = `!!document.querySelector('#ocScreenHours')`;
  assert.equal((await s.staff('PUT', '/api/screens/HALL22', { name: 'Hall', airport: 'YQM', board: 'fids', gate: '', hours: DAY })).status, 200);
  await hall.goto('/credits.html'); await hall.js(`localStorage.setItem('flights:HALL22',${asText(JSON.stringify(far))})`);
  await hall.goto('/fids.html?ap=YQM&screen=HALL22'); await hall.until('the hall is black, its rows under it', black + `&&document.querySelectorAll('tr.fids-row-clickable').length>0`, 60000);
  const [x, y] = await hall.js(`(function(r){return [r.left+r.width/2,r.top+r.height/2];})(document.querySelector('tr.fids-row-clickable').getBoundingClientRect())`);
  await hall.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await hall.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await s.sleep(80); await hall.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await hall.until('the list', `!${black}`, 5000); await s.sleep(1500);
  assert.equal(await hall.js(`location.pathname+location.search`), '/fids.html?ap=YQM&screen=HALL22');
});
