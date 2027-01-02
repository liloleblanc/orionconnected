// ONE LIST OVER SEVERAL TVS SIDE BY SIDE (v24321).
//
//   the list     the TVs of a row show all the flights between them, each one
//                time, at every moment or within one turn of the pages.
//   the clock    whatever the clock of a TV says, and whenever its page began,
//                no flight is on none of them, not for a second.
//   the server   the part of a TV is worked out from the lines as they are now:
//                take a TV away and the others close up, also when it is only
//                switched off. One write for the row.
//   by hand      pressed in order in the Studio, and looked at on three TVs.
//
// Nothing leaves this process.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const vm = require('node:vm');
const { open } = require('./render/studio-browser.js');
// (a value of the test, as the page reads it: never as text in its code)
const asText = (value) => "new TextDecoder().decode(Uint8Array.from(atob('" + Buffer.from(String(value), 'utf8').toString('base64') + "'),function(c){return c.charCodeAt(0);}))";

const ROOT = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
globalThis.BoardStrings = require('../fids-current/js/board-strings.js');
const Schema = require('../fids-current/js/studio-schema.js');
globalThis.OrionStudioData = require('../fids-current/js/studio-data.js');
const Render = require('../fids-current/js/studio-render.js');
const AIRPORT = { iata: 'YQM', name: 'Greater Moncton', timezone: 'America/Moncton' };

const ROW = { parts: [{ shows: 'flight', x: 0, y: 0, w: 30, h: 100 }, { shows: 'city', x: 32, y: 0, w: 66, h: 100 }] };
function design(props, id, family) {
  const doc = Object.assign(Render.emergencyDocument(AIRPORT, ['en'], false), { id: id || 'long-list', name: 'Long list', airportId: 'yqm', family: family || 'fids' });
  doc.modules = [Object.assign({}, doc.modules[0], { id: 'list', type: 'flight-table', label: 'Flight list', enabled: true, layout: { x: 2, y: 4, w: 96, h: 92 }, props: Object.assign({ direction: 'departures', maxRows: 5 }, props) })];
  return Schema.normalizeDocument(doc);
}
const flights = (count) => Array.from({ length: count }, (_, i) => ['AC' + (1001 + i), 'Toronto (YYZ)', '4', String(6 + Math.floor(i / 4)).padStart(2, '0') + ':' + String(i % 4 * 15).padStart(2, '0'), 'On time']);
function shown(doc, rows, part, nowMs, more) {
  const html = Render.canvasHTML(doc, Object.assign({ family: 'fids', airport: AIRPORT, rows: { departures: rows, arrivals: [] }, nowMs, live: true }, part ? { part } : {}, more));
  return { html, codes: html.match(/AC\d{4}/g) || [], rows: (html.match(/class="fx-row/g) || []).length };
}

test('between them the TVs of a row show every flight one time, whatever the number of flights, rows and TVs', () => {
  for (const props of [{}, { row: ROW }, { sort: 'manual' }]) for (const maxRows of [3, 5, 12]) {
    const doc = design(Object.assign({ maxRows, pageSeconds: 10 }, props));
    for (const count of [1, 4, 5, 6, 10, 11, 23, 40]) for (const of of [2, 3, 4]) {
      const all = flights(count), turns = Math.max(1, Math.ceil(count / maxRows / of)), seen = [];
      for (let turn = 0; turn < turns; turn++) {
        const now = (1e9 - 1e9 % turns + turn) * 10000, moment = [];
        for (let at = 1; at <= of; at++) {
          const one = shown(doc, all, { at, of }, now), codes = [...new Set(one.codes)];
          assert.ok(codes.length <= maxRows);
          // past the last flight a TV has empty rows, and never says that there are no flights
          if (!codes.length) { assert.doesNotMatch(one.html, /fx-empty/); assert.equal(one.rows, maxRows); }
          moment.push(...codes);
        }
        assert.equal(new Set(moment).size, moment.length, 'none on two TVs at once'); seen.push(...moment);
      }
      assert.deepEqual(seen, all.map((row) => row[0]), [JSON.stringify(props), maxRows, count, of].join(' '));
    }
  }
});

test('with no flight at all each TV says so; a TV of its own turns its pages as before', () => {
  const doc = design({ pageSeconds: 10 });
  for (const at of [1, 2]) assert.match(shown(doc, [], { at, of: 2 }, 1e12).html, /fx-empty/);
  for (let turn = 0; turn < 3; turn++) {
    const now = (999999999 + turn) * 10000, one = shown(doc, flights(12), null, now);
    assert.deepEqual([...new Set(one.codes)], flights(12).slice(turn * 5, turn * 5 + 5).map((row) => row[0])); assert.match(one.html, new RegExp((turn + 1) + ' / 3'));
  }
});

test('the TVs turn at the same moment by the clock they share, and a change of the part is drawn', () => {
  const doc = design({ pageSeconds: 10 }), table = doc.modules[0], rows = { departures: flights(40), arrivals: [] }, shared = 1e9 * 10000;
  const context = (at, own) => ({ family: 'fids', airport: AIRPORT, rows, nowMs: shared + own, flightNowMs: shared, part: { at, of: 2 } });
  // (40 flights, 5 rows, 2 TVs: 4 turns; the second TV runs 73 seconds ahead)
  assert.equal(shown(doc, rows.departures, { at: 1, of: 2 }, shared, { flightNowMs: shared }).codes[0], 'AC1001');
  assert.equal(shown(doc, rows.departures, { at: 2, of: 2 }, shared + 73000, { flightNowMs: shared }).codes[0], 'AC1006');
  assert.equal(Render.turnOf(table, context(1, 0)).split(' ')[1], Render.turnOf(table, context(2, 73000)).split(' ')[1]);
  const few = Object.assign(context(1, 0), { rows: { departures: flights(8), arrivals: [] } });
  assert.notEqual(Render.turnOf(table, few), Render.turnOf(table, Object.assign({}, few, { part: { at: 2, of: 2 } })));
  assert.notEqual(Render.turnOf(table, few), Render.turnOf(table, Object.assign({}, few, { part: null })));
});

test('one picture over the TVs of a row: its pieces stand edge to edge; on a TV of its own it is a whole picture', () => {
  const piece = (html) => { const found = /left:(-?\d+)%;width:(\d+)%/.exec(html); return found && [Number(found[1]), Number(found[2])]; };
  for (const type of ['image', 'advertisement']) {
    const doc = design(), props = type === 'image' ? { src: '/logos/cities/YHZ.jpg', fit: 'cover' } : { images: ['/logos/cities/YHZ.jpg', '/logos/cities/YUL.jpg'] };
    doc.modules = [Object.assign({}, doc.modules[0], { id: 'wide', type, layout: { x: 0, y: 0, w: 100, h: 100 }, props: Object.assign({ spread: true }, props) })];
    const ready = Schema.normalizeDocument(doc), show = (part) => shown(ready, [], part, 1e12, { flightNowMs: 1e12 }).html, plain = Schema.normalizeDocument(doc); delete plain.modules[0].props.spread;
    assert.equal(ready.modules[0].props.spread, true);
    for (const of of [2, 3, 8]) for (let at = 1; at <= of; at++) assert.deepEqual(piece(show({ at, of })), [(1 - at) * 100, of * 100], 'the picture begins on the first TV');
    assert.equal(piece(show(null)), null); assert.equal(piece(shown(plain, [], { at: 2, of: 3 }, 1e12).html), null, 'only where it is asked for');
    assert.equal(show(null), shown(plain, [], null, 1e12, { flightNowMs: 1e12 }).html);
    // one that was never told how to fit fills them all: whole, it would stand in the middle one
    if (type === 'image') { const usual = JSON.parse(JSON.stringify(ready)); delete usual.modules[0].props.fit; const how = (part) => /object-fit:(\w+)/.exec(shown(usual, [], part, 1e12).html)[1]; assert.deepEqual([how({ at: 1, of: 3 }), how(null)], ['cover', 'contain']); }
    // it is drawn again when the row changes, and the pictures of an advert change together
    const turn = (part, own) => Render.turnOf(ready.modules[0], { family: 'fids', airport: AIRPORT, rows: { departures: [], arrivals: [] }, nowMs: 1e12 + own, flightNowMs: 1e12, part });
    assert.notEqual(turn({ at: 1, of: 2 }, 0), turn({ at: 1, of: 3 }, 0)); assert.equal(turn({ at: 1, of: 2 }, 0), turn({ at: 1, of: 2 }, 7300));
  }
});

test('an advert with hours over two TVs: both show the same one, whatever their own clocks say; a TV of its own goes by its own', () => {
  const day = '/logos/cities/YHZ.jpg', night = '/logos/cities/YUL.jpg', noon = Date.UTC(2027, 0, 5, 16, 0, 30), doc = design();
  doc.modules = [Object.assign({}, doc.modules[0], { id: 'wide', type: 'advertisement', layout: { x: 0, y: 0, w: 100, h: 100 }, props: { spread: true, images: [day, night], adTimes: [{ src: day, start: '06:00', end: '12:00' }, { src: night, start: '12:00', end: '18:00' }] } })];
  const ready = Schema.normalizeDocument(doc), on = (part, skew) => /cities\/(Y\w\w)/.exec(shown(ready, [], part, noon + skew, { flightNowMs: noon }).html)[1];
  for (const skew of [0, -5 * 60000, 7 * 3600000]) for (const at of [1, 2]) assert.equal(on({ at, of: 2 }, skew), 'YUL', 'off by ' + skew);
  assert.equal(on(null, -5 * 60000), 'YHZ');
});

test('the ready Baggage screen in a row: the next TV has the next bags of the belt, and one TV alone is as before', () => {
  assert.match(read('fids-current/js/studio-templates.js'), /part\('bags-flights', 'claim-table', \{ maxRows: 3, big: true, oneBelt: true/, 'the ready one keeps to one belt');
  const doc = design({ direction: 'arrivals', maxRows: 3, oneBelt: true }, 'bags', 'bids'); doc.modules[0].type = 'claim-table';
  const rows = (down) => Array.from({ length: 8 }, (_, i) => ['AC' + (1001 + i), 'Toronto (YYZ)', '2', '10:' + (10 + i), i < down ? 'Landed' : 'Expected']);
  const on = (part, down) => [...new Set(Render.canvasHTML(Schema.normalizeDocument(doc), Object.assign({ family: 'bids', airport: AIRPORT, rows: { departures: [], arrivals: rows(down) }, nowMs: 1e12, flightNowMs: 1e12, live: true }, part ? { part } : {})).match(/AC\d{4}/g) || [])];
  assert.deepEqual(on(null, 2), ['AC1001', 'AC1002', 'AC1003']);
  for (const down of [0, 2, 3]) assert.deepEqual([1, 2].map((at) => on({ at, of: 2 }, down).length), [3, 3], down + ' landed');
  assert.deepEqual([1, 2, 3].flatMap((at) => on({ at, of: 3 }, 8)), rows(8).map((row) => row[0]), 'all eight have landed');
});

// ── three TVs, each with a clock and timers of its own ────────────────────
const PAGE = ['board-strings.js', 'studio-airports.js', 'studio-flight.js', 'studio-data.js', 'studio-schema.js', 'shared-names.js', 'airport-coords.js', 'studio-city.js', 'studio-render.js', 'flight-status.js', 'studio-player.js'];
const settle = async () => { for (let i = 0; i < 40; i++) await new Promise((go) => setImmediate(go)); };
async function wallTv(world, id, skew) {
  const nodes = {}, timers = [], kept = new Map(); let asker;
  const node = (name) => nodes[name] || (nodes[name] = { hidden: true, innerHTML: '', textContent: '', className: '', dataset: {}, style: {}, setAttribute() {}, removeAttribute() {} });
  class Clock extends Date { constructor(...a) { if (a.length) super(...a); else super(world.now + skew); } static now() { return world.now + skew; } }
  const win = { Date: Clock, URLSearchParams, URL, console, Intl, TextEncoder, location: { search: '?ap=YQM&screen=' + id + '&design=long-list&board=fids', hostname: 'yqm.orionconnected.com', pathname: '/studio/player.html', replace(to) { world.went.push(to); } },
    localStorage: { getItem: (k) => kept.has(k) ? kept.get(k) : null, setItem: (k, v) => kept.set(k, String(v)), removeItem: (k) => kept.delete(k) },
    document: { querySelector: (name) => node(name.replace(/^#/, '')), createElement: () => ({ addEventListener() {} }), head: { appendChild() {} }, title: '' },
    fetch: async (url) => {
      const body = url.includes('/api/screens/') ? { claimed: true, id, name: id, airport: 'YQM', board: 'fids', gate: '', belt: '', choices: { langs: ['en'] }, design: 'long-list', part: world.parts[id] } : url.includes('/api/studio/live/') ? url.includes('have=' + (world.version || 1)) ? { same: true, version: world.version || 1 } : { version: world.version || 1, document: world.doc } : url.includes('dry-dock') ? { docked: [], auto: [] } : null;
      if (!body) throw new Error('offline');
      return { ok: true, status: 200, json: async () => JSON.parse(JSON.stringify(body)) };
    },
    setInterval: (f, ms) => timers.push({ f, ms }), setTimeout: (f, ms) => timers.push({ f, ms, once: true }), clearTimeout() {}, clearInterval() {}, addEventListener() {},
    fidsFeedStatus: () => ({ state: 'live', quiet: !!(world.old && world.old(id)) }),
    adbFetch: async (code, direction) => { world.reads[id] = (world.reads[id] || 0) + 1; await (world.slow && world.slow(id)); return /^dep/i.test(direction) ? { departures: world.flights() } : { arrivals: [] }; }, ocBrain: { serverNow: () => world.now, createBrainAsker: (o) => { asker = o; return { start() { return this; }, state: () => ({ known: {} }) }; } } };
  win.window = win.self = win.top = win; vm.createContext(win);
  for (const file of PAGE) vm.runInContext(read('fids-current/js/' + file), win, { filename: file });
  await settle();
  return { kept, says: (part) => asker.onChange[part](), codes: () => [...new Set(nodes.playerFrame.innerHTML.match(/AC ?\d{3}/g) || [])].map((code) => code.replace(' ', '')), run: async (ms) => { timers.filter((one) => one.ms === ms && !one.ran).forEach((one) => { one.ran = one.once; one.f(); }); await settle(); } };
}
const leaves = (number, ms, more) => Object.assign({ number, status: 'Expected', airline: { iata: 'AC', name: 'Air Canada' }, departure: { gate: '4', scheduledTime: { utc: new Date(ms).toISOString().replace('T', ' ').slice(0, 16) + 'Z' } }, arrival: { airport: { name: 'Toronto', iata: 'YYZ' } } }, more);
const START = Date.UTC(2027, 0, 5, 14, 0, 0), IDS = ['HALL22', 'HALL33', 'HALL44'];
const three = (flights, doc) => ({ now: START, went: [], reads: {}, flights: () => flights, doc: doc || design(), parts: Object.fromEntries(IDS.map((id, i) => [id, { at: i + 1, of: 3 }])) });

test('a TV whose own clock is wrong has its part of the same list', async () => {
  const flights = Array.from({ length: 24 }, (_, i) => leaves('AC' + (101 + i), START + (-28 + i * 6) * 60000)), first = flights.slice(0, 15).map((one) => one.number);
  for (const skews of [[0, 0, 0], [0, 10, 10], [0, 60, 0], [-45, 0, 400]]) {
    const world = three(flights), tvs = await Promise.all(IDS.map((id, i) => wallTv(world, id, skews[i] * 60000)));
    assert.deepEqual(tvs.flatMap((tv) => tv.codes()), first, 'minutes off: ' + skews); assert.deepEqual(world.went, []);
  }
});

test('ten minutes, second by second: flights leave, one is late, a look comes on, and none is ever on no TV', { timeout: 120000 }, async () => {
  let flights = Array.from({ length: 13 }, (_, i) => leaves('AC' + (101 + i), START + (-28 + i * 6) * 60000));
  // from 10:05 in Moncton another look, with four rows and not five
  const doc = design(); doc.scenes = [{ id: 'late', label: 'Late', priority: 50, rule: { kind: 'time', from: '10:05', to: '11:00' }, overrides: { list: { props: { maxRows: 4 } } } }];
  const ready = Schema.normalizeDocument(doc); assert.ok(ready.scenes.some((one) => one.id === 'late'));
  const world = Object.assign(three(null, ready), { flights: () => flights }), tvs = []; for (let i = 0; i < 3; i++) tvs.push(await wallTv(world, IDS[i], [0, 200000, -430000][i]));
  // the TV in the middle gets no answer of the feed while the look comes on: it has it all the same
  let answer; const waits = new Promise((go) => { answer = go; }); world.slow = (id) => id === 'HALL33' && world.now >= START + 295000 && world.now < START + 325000 ? waits : null;
  const on20 = [17, 2, 9], on60 = [50, 3, 20], most = new Set();
  for (let s = 1; s <= 600; s++) {
    world.now = START + s * 1000; if (s === 330) answer();
    if (s === 30) flights = flights.map((one) => one.number === 'AC104' ? leaves('AC104', START + 68 * 60000, { status: 'Delayed' }) : one);
    for (let i = 0; i < 3; i++) { await tvs[i].run(1000); if (s % 20 === on20[i]) await tvs[i].run(20000); if (s % 60 === on60[i]) await tvs[i].run(60000); }
    const parts = tvs.map((tv) => tv.codes()), seen = parts.flat();
    const due = globalThis.OrionStudioData.tvRows(flights.map((one) => ({ n: one.number, at: Date.parse(one.departure.scheduledTime.utc.replace(' ', 'T')), status: one.status })), 'board', world.now).map((one) => one.n).slice(0, seen.length);
    if (s > 1) most.add((s < 300 ? 'before ' : 'after ') + parts[0].length);
    // (the new time of AC104 is read as the next minute begins, by all of them)
    if (s < 30 || s >= 60) { assert.deepEqual(seen, due, 'second ' + s); assert.ok(seen.length >= 11); }
    assert.equal(new Set(seen).size, seen.length);
  }
  assert.deepEqual([...most], ['before 5', 'after 4'], 'the look comes on at its minute, on all of them');
});

// one second for the three of them; each has its 20 and 60 second timers at a moment of its own
const second = async (world, tvs, s) => { world.now = START + s * 1000; for (let i = 0; i < 3; i++) { await tvs[i].run(1000); if (s % 20 === [17, 2, 9][i]) await tvs[i].run(20000); if (s % 60 === [50, 3, 20][i]) await tvs[i].run(60000); } };

test('the flights are read and a changed design is taken in the same second, never at the own moment of each TV', async () => {
  const flights = Array.from({ length: 15 }, (_, i) => leaves('AC' + (101 + i), START + (40 + i * 6) * 60000)), world = three(flights), tvs = await Promise.all(IDS.map((id) => wallTv(world, id, 0)));
  const before = { ...world.reads }; for (const tv of tvs) tv.says('flights'); await settle(); assert.deepEqual(world.reads, before, 'the word of the brain: not now');
  const sizes = [];
  for (let s = 1; s <= 130; s++) {
    if (s === 10) { world.doc = design({ maxRows: 8 }); world.version = 2; }
    await second(world, tvs, s); const now = tvs.map((tv) => tv.codes().length).join(); if (sizes[sizes.length - 1] !== now) sizes.push(now);
  }
  assert.deepEqual(sizes, ['5,5,5', '8,7,0']); for (const id of IDS) assert.equal(world.reads[id] - before[id], 2 * 2, 'both lists, one time a minute');
  // a TV of its own reads when the brain says so, and looks for its design by itself
  const alone = three(flights); alone.parts = {}; const tv = await wallTv(alone, 'HALL22', 0), was = alone.reads.HALL22; tv.says('flights'); await settle(); assert.ok(alone.reads.HALL22 > was);
  alone.doc = design({ maxRows: 8 }); alone.version = 2; await tv.run(60000); assert.equal(tv.codes().length, 8);
});

test('a TV the airport refused has the old list: it asks once more after eight seconds, and not all the time', async () => {
  const world = three(Array.from({ length: 30 }, (_, i) => leaves('AC' + (101 + i), START + (40 + i * 6) * 60000))), tvs = await Promise.all(IDS.map((id) => wallTv(world, id, 0)));
  world.old = (id) => id === 'HALL33'; const before = { ...world.reads }; for (let s = 1; s <= 60; s++) await second(world, tvs, s);
  for (const tv of tvs) { await tv.run(8000); await tv.run(8000); }
  assert.deepEqual(IDS.map((id) => world.reads[id] - before[id]), [2, 4, 2]);
});

test('when the brain does not say who is on, a TV keeps the part it had, for ten minutes', async () => {
  const world = three(Array.from({ length: 30 }, (_, i) => leaves('AC' + (101 + i), START + (40 + i * 6) * 60000))); world.parts.HALL33 = { at: 2, of: 2 };
  const tv = await wallTv(world, 'HALL33', 0), first = tv.codes(); assert.equal(first[0], 'AC106');
  world.parts.HALL33 = { at: 2, of: 3, unsure: true }; await tv.run(30000); await tv.run(20000); assert.deepEqual(tv.codes(), first); assert.equal(JSON.parse(tv.kept.get('oc_screen_part')).of, 2);
  // (alone on the whole list, it keeps that too)
  world.parts.HALL33 = undefined; await tv.run(30000); world.parts.HALL33 = { at: 2, of: 3, unsure: true }; await tv.run(30000); await tv.run(20000); assert.equal(tv.codes()[0], 'AC101');
  world.now += 9 * 60000; await tv.run(30000); assert.equal(tv.kept.has('oc_screen_part'), false, 'still the whole list');
  world.now += 2 * 60000; await tv.run(30000); assert.equal(JSON.parse(tv.kept.get('oc_screen_part')).of, 3, 'after ten minutes: what there is');
  world.parts.HALL33 = { at: 1, of: 3 }; await tv.run(30000); await tv.run(20000); assert.equal(JSON.parse(tv.kept.get('oc_screen_part')).at, 1);
});

// ── the server ────────────────────────────────────────────────────────────
let made = 0;
async function worker(brain) {
  const mod = await import(pathToFileURL(path.join(ROOT, 'workers', 'fids-proxy.js')).href + '?wall=' + (++made)), m = new Map(), state = { writes: 0 };
  const kv = { async get(k, o) { const v = m.has(k) ? m.get(k) : null; return v !== null && (o === 'json' || o && o.type === 'json') ? JSON.parse(v) : v; }, async put(k, v) { if (k === 'screens') state.writes++; m.set(k, String(v)); }, async delete(k) { m.delete(k); }, async list() { return { keys: [...m.keys()].map((name) => ({ name })), list_complete: true }; } };
  const env = { FIDS_USERS: kv, JWT_SECRET: crypto.randomBytes(24).toString('hex') };
  if (brain) env.AIRPORT_BRAIN = { idFromName: (name) => name, get: () => ({ fetch: (address, init) => brain.fetch(new Request(address, init)) }) };
  const call = async (method, p, body, token) => {
    const res = await mod.default.fetch(new Request('https://fids-proxy.test' + p, { method, headers: Object.assign({ 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.9' }, token ? { Authorization: 'Bearer ' + token } : {}), body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) }), env, { waitUntil() {} });
    return { status: res.status, json: await res.json().catch(() => null) };
  };
  const signIn = async (name, role, airports) => {
    const pass = crypto.randomBytes(12).toString('hex'), salt = crypto.randomBytes(16);
    m.set('user:' + name, JSON.stringify({ role, airports, displayName: name, password: { alg: 'pbkdf2-sha256', salt: salt.toString('base64'), iterations: 1000, hash: crypto.pbkdf2Sync(pass, salt, 1000, 32, 'sha256').toString('base64') } }));
    return (await call('POST', '/auth/login', { username: name, password: pass })).json.token;
  };
  const line = (name, airport, board, more) => Object.assign({ name, airport, board, gate: '' }, more);
  m.set('screens', JSON.stringify({ v: 1, screens: {
    HALL22: line('Left', 'YQM', 'fids', { hours: [{ start: '05:00', end: '01:00' }] }), HALL33: line('Middle', 'YQM', 'fids', { choices: { langs: ['fr', 'en'] } }), HALL44: line('Right', 'YQM', 'fids', { boardDesign: 'the-board' }),
    GATE44: line('Gate 4', 'YQM', 'gids', { gate: '4' }), BELT22: line('Belt 1', 'YQM', 'bids', { belt: '1' }), BELT33: line('Belt 2', 'YQM', 'bids', { belt: '2' }), BELT44: line('Belt 2 too', 'YQM', 'bids', { belt: '2' }), HALL55: line('Four', 'YQM', 'fids'), HALL66: line('Five', 'YQM', 'fids'), HALL77: line('Halifax', 'YHZ', 'fids') } }));
  const boss = await signIn('boss', 'admin');
  for (const [id, family] of [['long-list', 'fids'], ['other-list', 'fids'], ['bags', 'bids']]) {
    assert.equal((await call('PUT', '/api/studio/designs/YQM/' + id, { document: design({}, id, family) }, boss)).status, 200);
    const sent = await call('POST', '/api/studio/designs/YQM/' + id + '/publish', '', boss); assert.equal(sent.status, 200, JSON.stringify(sent.json));
  }
  state.writes = 0;
  const tv = async (id) => (await call('GET', '/api/screens/' + id)).json, save = (id, body) => call('PUT', '/api/screens/' + id, body, boss);
  return { m, state, call, signIn, boss, tv, save, put: (screens, token, design) => call('PUT', '/api/screen-wall/YQM', { design: design || 'long-list', screens }, token || boss),
    parts: async (...ids) => Promise.all(ids.map(async (id) => { const part = (await tv(id)).part; return part ? part.at + '/' + part.of : ''; })) };
}

test('one write for the row, from left to right, by a Manager of the airport or an Admin, all of them or none', async () => {
  const w = await worker(), manager = await w.signIn('manager', 'operator', ['YQM']), other = await w.signIn('other', 'operator', ['YHZ']);
  assert.equal((await w.put(['HALL22', 'HALL33'], other)).status, 403);
  assert.ok((await w.call('PUT', '/api/screen-wall/YQM', { design: 'long-list', screens: ['HALL22', 'HALL33'] })).status >= 401);
  for (const bad of [[], ['HALL22'], ['HALL22', 'HALL22'], ['HALL22', 'NOPE22'], ['HALL22', 'HALL77'], ['HALL22', 'GATE44'], ['HALL22', null], 'HALL22', Array(9).fill('HALL22')]) assert.equal((await w.put(bad)).status, 400, JSON.stringify(bad));
  assert.equal((await w.put(['HALL22', 'HALL33'], null, 'not-there')).status, 400);
  assert.equal((await w.put(['BELT22', 'BELT33'], null, 'bags')).status, 400, 'two belts have no list in common');
  assert.equal((await w.put(['BELT33', 'BELT44'])).status, 400, 'a flight list is not for the belts');
  assert.equal(w.state.writes, 0);
  const r = await w.put(['HALL44', 'HALL22', 'HALL33'], manager);
  assert.equal(r.status, 200); assert.deepEqual(Object.keys(r.json.screens), ['HALL44', 'HALL22', 'HALL33']); assert.doesNotMatch(JSON.stringify(r.json), /updatedBy/);
  assert.equal(w.state.writes, 1);
  assert.deepEqual(await w.parts('HALL44', 'HALL22', 'HALL33', 'GATE44', 'HALL77'), ['1/3', '2/3', '3/3', '', '']);
  const left = await w.tv('HALL44'); assert.equal(left.design, 'long-list'); assert.equal('boardDesign' in left, false, 'the design of the real board gave way');
  assert.deepEqual((await w.tv('HALL33')).choices.langs, ['fr', 'en'], 'each keeps its own choices');
  assert.equal((await w.put(['BELT33', 'BELT44'], null, 'bags')).status, 200); assert.deepEqual(await w.parts('BELT33', 'BELT44'), ['1/2', '2/2']);
});

test('whatever takes a TV out of the row, the others close up', async () => {
  const w = await worker(), row = ['HALL22', 'HALL33', 'HALL44'], again = async () => { await w.put(row); assert.deepEqual(await w.parts(...row), ['1/3', '2/3', '3/3']); };
  const line = (more) => Object.assign({ name: 'Middle', airport: 'YQM', board: 'fids' }, more);
  await again(); for (const more of [{ name: 'Middle one', choices: {} }, { design: 'long-list' }]) { await w.save('HALL33', line(more)); assert.deepEqual(await w.parts(...row), ['1/3', '2/3', '3/3'], 'a new name is no reason, nor the same design sent again'); }
  await w.save('HALL33', line({ design: 'other-list' })); await w.save('HALL33', line({ design: 'long-list' })); assert.deepEqual(await w.parts(...row), ['1/2', '', '2/2'], 'one that comes back later is on its own'); await again();
  // the row is made smaller: the one left out has the whole list, and so has each of a row that is taken apart
  await w.put([...row, 'HALL55']); assert.deepEqual(await w.parts('HALL55'), ['4/4']);
  const less = await w.call('PUT', '/api/screen-wall/YQM', { design: 'long-list', screens: ['HALL44', 'HALL22'], apart: ['HALL33', 'HALL55'] }, w.boss); assert.deepEqual(Object.keys(less.json.screens).sort(), ['HALL22', 'HALL33', 'HALL44', 'HALL55'], 'the answer names all that changed'); assert.deepEqual(await w.parts(...row, 'HALL55'), ['2/2', '', '1/2', '']);
  // a TV of another row: the rest of that row closes up, also with another design
  await w.put(['HALL33', 'HALL55', 'HALL66']); await w.put(['HALL44', 'HALL22', 'HALL55']); assert.deepEqual(await w.parts('HALL44', 'HALL22', 'HALL55', 'HALL33', 'HALL66'), ['1/3', '2/3', '3/3', '1/2', '2/2']);
  await w.put(['HALL44', 'HALL22', 'HALL55', 'HALL66']); await w.put(['HALL55', 'HALL66'], null, 'other-list'); assert.deepEqual(await w.parts('HALL44', 'HALL22', 'HALL55', 'HALL66'), ['1/2', '2/2', '1/2', '2/2']);
  const writes = w.state.writes; assert.equal((await w.call('PUT', '/api/screen-wall/YQM', { apart: ['HALL22', 'HALL44'] }, w.boss)).status, 200); assert.equal(w.state.writes, writes + 1); assert.deepEqual(await w.parts(...row), ['', '', '']); assert.equal((await w.tv('HALL22')).design, 'long-list', 'they keep the design');
  for (const bad of [[], ['HALL77'], 'HALL22', null]) assert.equal((await w.call('PUT', '/api/screen-wall/YQM', { apart: bad }, w.boss)).status, 400);
  assert.equal((await w.call('PUT', '/api/screen-wall/YQM', { design: 'long-list', screens: ['HALL22', 'HALL44'], apart: ['HALL22'] }, w.boss)).status, 400, 'in the row and out of it');
  assert.equal((await w.call('PUT', '/api/screen-wall/YQM', { design: 'other-list', apart: ['HALL22'] }, w.boss)).status, 400, 'it plays another design by now: somebody else put it there');
  for (const more of [{ design: null }, { airport: 'YHZ' }, { board: 'gids', gate: '4' }]) { await again(); assert.equal((await w.save('HALL33', line(more))).status, 200); assert.deepEqual(await w.parts(...row), ['1/2', '', '2/2'], JSON.stringify(more)); await w.save('HALL33', line({ design: null })); }
  await again(); assert.equal((await w.call('DELETE', '/api/screens/HALL22', undefined, w.boss)).status, 200); assert.deepEqual(await w.parts('HALL33', 'HALL44'), ['1/2', '2/2']);
  await w.save('HALL33', line({ design: null })); assert.deepEqual(await w.parts('HALL44'), [''], 'the last one has the whole list');
  // the belt is changed on the settings page: another list
  await w.put(['BELT33', 'BELT44'], null, 'bags'); await w.save('BELT44', { name: 'Belt', airport: 'YQM', board: 'bids', belt: '1' }); assert.deepEqual(await w.parts('BELT33', 'BELT44'), ['', '']);
});

test('the emergency screen has no part, and the TVs left out of it share the list; the row is black only together', async () => {
  const w = await worker(), row = ['HALL22', 'HALL33', 'HALL44'], night = [{ start: '05:00', end: '01:00' }];
  await w.put(row);
  assert.deepEqual(await Promise.all(row.map(async (id) => 'hours' in await w.tv(id))), [false, false, false], 'one of them alone has hours: none goes black');
  await w.call('PUT', '/api/screen-hours/YQM', { screens: { HALL33: night, HALL44: night } }, w.boss);
  assert.deepEqual(await Promise.all(row.map(async (id) => (await w.tv(id)).hours)), [night, night, night]);
  assert.deepEqual(await w.parts(...row), ['1/3', '2/3', '3/3'], 'their hours do not part them');
  await w.call('PUT', '/api/emergency/YQM', { on: true, skip: ['HALL22', 'HALL44'] }, w.boss);
  assert.deepEqual(await w.parts(...row), ['1/2', '', '2/2']);
});

test('a TV that is switched off does not count after two minutes, and does again when it is back; a brain that does not answer changes nothing', async () => {
  const { AirportBrainCore, BRAIN_TV_GONE_MS } = await import(pathToFileURL(path.join(ROOT, 'workers', 'airport-brain.js')).href);
  let now = 1.8e12; const store = new Map(), fresh = () => { const core = new AirportBrainCore({ storage: { async get(k) { return store.get(k); }, async put(k, v) { store.set(k, v); }, async getAlarm() { return 1; }, async setAlarm() {} } }, {}, async () => ({})); core.clock = () => now; return core; };
  let dead = false, live = fresh(); const brain = { fetch: (request) => dead ? Promise.reject(new Error('gone')) : live.fetch(request) };
  const w = await worker(brain), row = ['HALL22', 'HALL33', 'HALL44']; await w.put(row);
  // (each asks every half minute; the first answer comes before the others were ever heard)
  const minutes = async (n, ...ids) => { let parts; for (let i = 0; i < n * 2; i++) { now += 30000; parts = await w.parts(...ids); } return parts; };
  assert.deepEqual(await w.parts(...row), ['1/3', '2/3', '3/3']); assert.deepEqual(await minutes(5, ...row), ['1/3', '2/3', '3/3']);
  assert.deepEqual(await minutes(2, 'HALL22', 'HALL44'), ['1/3', '3/3'], 'two minutes of silence are nothing');
  assert.deepEqual(await minutes(0.5, 'HALL22', 'HALL44'), ['1/2', '2/2']); assert.deepEqual(await minutes(9, 'HALL22', 'HALL44'), ['1/2', '2/2']);
  assert.deepEqual(await minutes(9, 'HALL44'), [''], 'the last one that is on has the whole list');
  assert.deepEqual(await w.parts('HALL33'), ['1/2']); await w.parts('HALL22'); assert.deepEqual(await w.parts(...row), ['1/3', '2/3', '3/3'], 'they are back');
  // the whole airport was offline: nobody is taken for dead by the first one that is back
  now += 3600000; assert.deepEqual(await w.parts('HALL44'), ['3/3']);
  // the brain starts again (each update of the site): it knows who was off, and who comes back counts at once
  await w.parts(...row); assert.deepEqual(await minutes(4, 'HALL22', 'HALL44'), ['1/2', '2/2']); const saved = store.size && JSON.stringify([...store.values()][0].off); assert.equal(saved, '["HALL33"]');
  let writes = 0; const put = store.set.bind(store); store.set = (k, v) => { writes++; return put(k, v); }; await minutes(3, 'HALL22', 'HALL44'); assert.ok(writes <= 4, 'kept only when it changes: ' + writes);
  const again = fresh(); dead = false; live = again; assert.deepEqual(await w.parts('HALL22', 'HALL44'), ['1/2', '2/2'], 'started again'); assert.deepEqual(await w.parts('HALL33'), ['2/3']); assert.deepEqual(await w.parts(...row), ['1/3', '2/3', '3/3']); assert.deepEqual([...store.values()][0].off, [], 'nobody is off');
  // the emergency screen on the one in the middle of them only: it is on all the same, and has its place as soon as it is over
  assert.equal((await w.call('PUT', '/api/emergency/YQM', { on: true, skip: ['HALL22', 'HALL44'] }, w.boss)).status, 200); await minutes(5, ...row); assert.deepEqual(await w.parts(...row), ['1/2', '', '2/2']);
  assert.equal((await w.call('PUT', '/api/emergency/YQM', { on: false }, w.boss)).status, 200); assert.deepEqual(await w.parts(...row), ['1/3', '2/3', '3/3']);
  await minutes(5, 'HALL44'); dead = true; assert.deepEqual(await w.parts(...row), ['1/3', '2/3', '3/3']); assert.equal((await w.call('GET', '/api/screens/HALL22')).json.part.unsure, true, 'and it says that it does not know');
  assert.equal(BRAIN_TV_GONE_MS, 120000);
});

test('by hand: three TVs pressed in order share the list; one is taken away and the others close up', { timeout: 300000 }, async (t) => {
  const s = await open(t, { brain: true });
  if (!s) return;
  const p = s.studio, go = () => p.js(`document.querySelector('#easyDialogBody .easy-foot .easy-go').textContent`), places = () => p.js(`[].map.call(document.querySelectorAll('[data-wall-tv]'),function(n){return n.dataset.wallTv+n.querySelector('.easy-place').textContent;}).sort().join(' ')`);
  for (const [id, name] of [['HALL33', 'Hall, left'], ['HALL55', 'Hall, right']]) assert.equal((await s.staff('PUT', '/api/screens/' + id, { name, airport: 'YQM', board: 'fids', gate: '' })).status, 200);
  await p.goto('/studio/?ap=YQM'); await p.start(); await p.click('[data-template="flight-list"]'); await p.editor();
  await p.click('#easyPutOn'); await p.until('the button for a row', `!!document.querySelector('#easyDialogBody [data-tv="wall"]')`);
  await p.click('[data-tv="wall"]'); await p.title('TVs side by side'); assert.equal(await go(), 'Pick 2 TVs or more');
  assert.equal(await p.js(`document.querySelector('#easyDialogBody .easy-foot .easy-go').disabled`), true);
  for (const id of ['HALL55', 'HALL33', 'HALL22']) await p.click(`[data-wall-tv="${id}"]`);
  assert.equal(await places(), 'HALL223 HALL332 HALL551');
  await p.click('[data-wall-tv="HALL55"]'); assert.equal(await places(), 'HALL222 HALL331 HALL55'); await p.click('[data-wall-tv="HALL55"]');
  assert.equal(await go(), 'Put it on these 3 TVs');
  if (process.env.SHOTS) await p.shot(process.env.SHOTS + '/wall-window.png');
  await p.click('#easyDialogBody .easy-foot .easy-go'); await p.title('Done'); assert.match(await p.says('#easyDialogBody'), /^Done Hall, left, Departures hall and Hall, right show it together/);
  const line = async (id) => (await s.call('GET', '/api/screens/' + id)).json, row = ['HALL33', 'HALL22', 'HALL55'];
  const lines = await Promise.all(row.map(line)); assert.deepEqual(lines.map((one) => one.part), [1, 2, 3].map((at) => ({ at, of: 3 })));
  // the window says it, and has them in their order again
  await p.click('#easyDialogBody .easy-foot .easy-go'); await p.closed(); await p.click('#easyPutOn'); await p.until('the TVs', `!!document.querySelector('[data-tv-code="HALL22"]')`);
  assert.match(await p.says('[data-tv-code="HALL22"]'), /Shows this design now, TV 2 of 3/);
  await p.click('[data-tv="wall"]'); await p.title('TVs side by side'); assert.equal(await places(), 'HALL222 HALL331 HALL553');
  // on the wall: 16 flights, 6 on each
  const cities = [['Toronto', 'YYZ', 'AC'], ['Montreal', 'YUL', 'AC'], ['Ottawa', 'YOW', 'PD'], ['Calgary', 'YYC', 'WS'], ['Halifax', 'YHZ', 'AC'], ['Toronto City', 'YTZ', 'PD']];
  const dep = Array.from({ length: 16 }, (_, i) => [cities[i % 6][2] + (401 + i), cities[i % 6][0], cities[i % 6][1], String(1 + i % 4), 25 + i * 37, 'OnTime']);
  await p.js(`localStorage.setItem('flights',${asText(JSON.stringify({ dep, arr: [] }))})`);
  const tvs = await Promise.all(row.map(async (id) => { const tv = await s.beside('08:10:00'); await tv.goto('/studio/player.html?ap=YQM&screen=' + id + '&design=' + lines[0].design + '&board=fids'); return tv; }));
  const on = (tv) => tv.js(`[].map.call(document.querySelectorAll('.fx-row'),function(n){return (/(AC|PD|WS) ?(4\\d\\d)/.exec(n.innerText)||['','',''])[2];}).filter(Boolean)`);
  const all = dep.map((one) => one[0].slice(2));
  for (let i = 0; i < 3; i++) await tvs[i].until('flights on TV ' + (i + 1), `/${all[i * 6]}/.test(document.body.innerText)`, 60000);
  assert.deepEqual((await Promise.all(tvs.map(on))).flat(), all);
  if (process.env.SHOTS) for (let i = 0; i < 3; i++) await tvs[i].shot(process.env.SHOTS + '/wall-' + (i + 1) + '.png');
  // the one in the middle is given something else
  assert.equal((await s.staff('PUT', '/api/screens/HALL22', { name: 'Hall', airport: 'YQM', board: 'fids', gate: '', design: null })).status, 200);
  await tvs[2].until('the last one goes on where the first one ends', `/${all[6]}/.test(document.body.innerText)`, 60000);
  // the list is changed and put on one of the two again: the row stays; then each is on its own
  await p.reload(); await p.editor(); await p.click('#easyPutOn'); await p.until('the TVs', `!!document.querySelector('[data-tv-code="HALL33"]')`);
  await p.click('[data-tv-code="HALL33"]'); await p.click('#easyDialogBody .easy-foot .easy-go'); await p.title('Done'); assert.deepEqual((await Promise.all(['HALL33', 'HALL55'].map(line))).map((one) => one.part), [1, 2].map((at) => ({ at, of: 2 })));
  // (the hours of the two are picked together)
  await p.click('#easyDialogBody .easy-foot .easy-go'); await p.closed(); await p.home(); await p.click('#easyHours'); await p.until('the hours', `document.querySelectorAll('[data-hours-tv][aria-pressed="true"]').length===5`);
  await p.click('[data-hours-tv="HALL33"]'); assert.equal(await go(), 'Save for 3 TVs', 'the two of the row go together'); await p.click('[data-hours-tv="HALL55"]'); assert.equal(await go(), 'Save for 5 TVs');
  await p.click('#easyDialogBody .easy-foot button'); await p.closed(); await p.click('[data-open="'+lines[0].design+'"]'); await p.editor(); await p.click('#easyPutOn'); await p.until('the button for a row', `!!document.querySelector('[data-tv="wall"]')`); await p.click('[data-tv="wall"]'); await p.title('TVs side by side');
  for (const id of ['HALL33', 'HALL55']) await p.click(`[data-wall-tv="${id}"]`);
  assert.equal(await go(), 'Each TV on its own');
  // (the last page of a list has what is left of it, and may have nothing for the second TV)
  let two = []; await s.till('a full page on the two', async () => { two = [await on(tvs[0]), await on(tvs[2])]; return two.flat().length >= 10; }, 60000); assert.equal(new Set(two.flat()).size, two.flat().length, JSON.stringify(two));
  await p.click('#easyDialogBody .easy-foot .easy-go'); await p.title('Done'); assert.match(await p.says('#easyDialogBody'), /^Done Hall, left and Hall, right each show all of it/);
  assert.deepEqual((await Promise.all(['HALL33', 'HALL55'].map(line))).map((one) => [one.part, one.design]), [0, 1].map(() => [undefined, lines[0].design]));
});

test('two rows with one design: the window takes apart only the one that is pressed, and says what becomes of the other TVs', { timeout: 300000 }, async (t) => {
  const s = await open(t, { brain: true });
  if (!s) return;
  const p = s.studio, go = () => p.js(`document.querySelector('#easyDialogBody .easy-foot .easy-go').textContent`), more = () => p.says('#easyWallMore');
  const picked = () => p.js(`[].map.call(document.querySelectorAll('[data-wall-tv][aria-pressed="true"]'),function(n){return n.querySelector('.easy-place').textContent+n.dataset.wallTv;}).sort().join(' ')`);
  const press = async (...ids) => { for (const id of ids) await p.click(`[data-wall-tv="${id}"]`); };
  const window = async () => { await p.click('#easyPutOn'); await p.until('the button for a row', `!!document.querySelector('#easyDialogBody [data-tv="wall"]')`); await p.click('[data-tv="wall"]'); await p.title('TVs side by side'); };
  const send = async () => { await p.click('#easyDialogBody .easy-foot .easy-go'); await p.title('Done'); const said = await p.says('#easyDialogBody'); await p.click('#easyDialogBody .easy-foot .easy-go'); await p.closed(); return said; };
  const ids = ['WEST22', 'WEST33', 'EAST22', 'EAST33', 'EAST44', 'EAST55', 'EAST66', 'EAST77'], names = { WEST22: 'West 1', WEST33: 'West 2', EAST22: 'East 1', EAST33: 'East 2', EAST44: 'East 3', EAST55: 'East 4', EAST66: 'East 5', EAST77: 'East 6' };
  for (const id of ids) assert.equal((await s.staff('PUT', '/api/screens/' + id, { name: names[id], airport: 'YQM', board: 'fids', gate: '' })).status, 200);
  const parts = async (...of) => (await Promise.all(of.map((id) => s.call('GET', '/api/screens/' + id)))).map((one) => one.json.part ? one.json.part.at + '/' + one.json.part.of : '');
  await p.goto('/studio/?ap=YQM'); await p.start(); await p.click('[data-template="flight-list"]'); await p.editor();
  await window(); await press('WEST22', 'WEST33'); await send();
  // another row: the first one is pressed out of the window and stays as it is
  await window(); assert.equal(await picked(), '1WEST22 2WEST33'); await press('WEST22', 'WEST33', 'EAST22', 'EAST33', 'EAST44');
  assert.match(await more(), /West 1, West 2 show this design too, and change with it\./);
  assert.match(await send(), /East 1, East 2 and East 3 show it together/); assert.deepEqual(await parts('WEST22', 'WEST33', 'EAST22', 'EAST33', 'EAST44'), ['1/2', '2/2', '1/3', '2/3', '3/3']);
  // two rows: none is taken for the other, and a press brings the whole row
  await window(); assert.equal(await picked(), ''); assert.equal(await go(), 'Pick 2 TVs or more');
  await press('EAST33'); assert.equal(await picked(), '1EAST22 2EAST33 3EAST44');
  assert.equal(await p.js(`document.querySelector('[data-wall-tv="EAST33"] .easy-place').getAttribute('aria-label')`), 'TV 2 from the left.');
  await press('EAST33'); assert.equal(await more(), 'East 2 shows all of it then. West 1, West 2 show this design too, and change with it.');
  assert.match(await send(), /East 1 and East 3 show it together.*East 2 shows all of it\./); assert.deepEqual(await parts('WEST22', 'WEST33', 'EAST22', 'EAST33', 'EAST44'), ['1/2', '2/2', '1/2', '', '2/2']);
  // the other row on its own again: the first stays
  await window(); await press('WEST33', 'WEST33'); assert.equal(await go(), 'Each TV on its own'); assert.equal(await more(), 'West 1 and West 2 each show all of it then.');
  assert.match(await send(), /West 1 and West 2 each show all of it/); assert.deepEqual(await parts('WEST22', 'WEST33', 'EAST22', 'EAST44'), ['', '', '1/2', '2/2']);
  // hours that are not the same are said where the TVs are picked, and where the hours are
  assert.equal((await s.staff('PUT', '/api/screen-hours/YQM', { screens: { EAST22: [{ start: '05:00', end: '23:00' }] } })).status, 200);
  await p.reload(); await p.editor(); await window(); assert.equal(await picked(), '1EAST22 2EAST44'); assert.match(await more(), /Their hours are different, so all of them stay on\./);
  // eight are the most, and a ninth is not taken
  await press('WEST22', 'WEST33', 'EAST33', 'EAST55', 'EAST66', 'EAST77'); assert.match(await more(), /8 TVs are the most\./); await press('HALL22'); assert.equal((await picked()).split(' ').length, 8); assert.equal(await go(), 'Put it on these 8 TVs');
  await p.click('#easyDialogBody .easy-foot button'); await p.until('the TVs', `!!document.querySelector('[data-tv-code="HALL22"]')`); await p.click('#easyDialogBody .easy-foot button'); await p.closed();
  await p.home(); await p.click('#easyHours'); await p.until('the hours', `!!document.querySelector('[data-hours-tv="EAST22"]')`);
  for (const id of ['EAST22', 'EAST44']) assert.match(await p.says(`[data-hours-tv="${id}"]`), /Always on: the TVs beside it have other hours/);
  assert.match(await p.says('#easyDialogBody'), /TVs side by side are set together\./);
  // the sign-in ended while it was sent: signed in again, what was pressed is there
  await p.click('#easyDialogBody .easy-foot button'); await p.closed(); await p.click('[data-open]'); await p.editor(); await window(); await press('EAST55', 'EAST77'); const had = await picked();
  await p.js(`(function(real){window.fetch=function(u,o){if(window.__over&&/screen-wall|admin\\/verify|\\/me$/.test(String(u))){return Promise.resolve(new Response('{"error":"Unauthorized"}',{status:401,headers:{'Content-Type':'application/json'}}));}return real.apply(window,arguments);};})(window.fetch);window.__over=1`);
  await p.click('#easyDialogBody .easy-foot .easy-go'); await p.title('Your sign-in has ended'); await p.js('window.__over=0');
  await p.type('#easyUser', 'staff'); await p.type('#easyPass', s.pass); await p.click('#easySignInGo'); await p.until('the window again', `!!document.querySelector('[data-wall-tv="EAST55"]')`); assert.equal(await picked(), had);
  // somebody else gave one of the row to another screen: it is not taken out of that one
  const other = Schema.normalizeDocument(design({}, 'other-hall')); assert.equal((await s.staff('PUT', '/api/studio/designs/YQM/other-hall', { document: other })).status, 200); assert.equal((await s.staff('POST', '/api/studio/designs/YQM/other-hall/publish', '')).status, 200);
  assert.equal((await s.staff('PUT', '/api/screen-wall/YQM', { design: 'other-hall', screens: ['EAST44', 'HALL22'] })).status, 200);
  await press('EAST44'); await p.click('#easyDialogBody .easy-foot .easy-go'); await p.until('why not', `/A TV shows something else by now/.test(document.querySelector('#easyDialogBody').innerText)`);
  assert.deepEqual(await parts('EAST44', 'HALL22'), ['1/2', '2/2']);
  assert.deepEqual(s.errors, []);
});

test('by hand: one picture over two TVs, switched on in the Studio, its two halves edge to edge behind the list', { timeout: 300000 }, async (t) => {
  const s = await open(t, { brain: true });
  if (!s) return;
  const p = s.studio, doc = design({ maxRows: 3 }, 'wide-look'), list = doc.modules[0], src = process.env.WIDE || '/logos/cities/YHZ.jpg';
  doc.modules = [Object.assign({}, list, { id: 'wide', type: 'image', label: 'Picture', layout: { x: 0, y: 0, w: 100, h: 100 }, props: { src, fit: 'cover', keepSafe: false } }), Object.assign({}, list, { layout: { x: 3, y: 62, w: 94, h: 34 } })];
  assert.equal((await s.staff('PUT', '/api/studio/designs/YQM/wide-look', { document: Schema.normalizeDocument(doc) })).status, 200);
  assert.equal((await s.staff('PUT', '/api/screens/HALL33', { name: 'Hall, left', airport: 'YQM', board: 'fids', gate: '' })).status, 200);
  await p.goto('/studio/?ap=YQM&design=wide-look'); await p.editor();
  await p.click('#studioCanvas .canvas-module[data-module-id="wide"]'); await p.until('the switch', `!!document.querySelector('[data-onoff="spread"]')`);
  await p.click('[data-onoff="spread"]'); await p.until('what it does', `/Each TV shows its piece/.test(document.querySelector('#easyPanel').innerText)`);
  await p.doc((one) => one.modules[0].props.spread === true);
  await p.click('#easyPutOn'); await p.until('the button for a row', `!!document.querySelector('#easyDialogBody [data-tv="wall"]')`); await p.click('[data-tv="wall"]'); await p.title('TVs side by side');
  for (const id of ['HALL33', 'HALL22']) await p.click(`[data-wall-tv="${id}"]`);
  await p.click('#easyDialogBody .easy-foot .easy-go'); await p.title('Done');
  const dep = Array.from({ length: 6 }, (_, i) => ['AC' + (401 + i), ['Toronto', 'Ottawa', 'Halifax'][i % 3], ['YYZ', 'YOW', 'YHZ'][i % 3], String(1 + i % 4), 25 + i * 37, 'OnTime']);
  await p.js(`localStorage.setItem('flights',${asText(JSON.stringify({ dep, arr: [] }))})`);
  const tvs = await Promise.all(['HALL33', 'HALL22'].map(async (id) => { const tv = await s.beside('08:10:00'); await tv.goto('/studio/player.html?ap=YQM&screen=' + id + '&design=wide-look&board=fids'); return tv; }));
  for (let i = 0; i < 2; i++) {
    await tvs[i].until('flights on TV ' + (i + 1), `/${401 + i * 3}/.test(document.body.innerText)&&!!document.querySelector('.fx-image img')&&document.querySelector('.fx-image img').complete`, 60000);
    assert.deepEqual(await tvs[i].js(`(function(r){return [Math.round(r.left),Math.round(r.width),Math.round(r.height)];})(document.querySelector('.fx-image img').getBoundingClientRect())`), [i ? -1920 : 0, 3840, 1080]);
    assert.equal(await tvs[i].js(`document.documentElement.scrollWidth<=innerWidth`), true);
    if (process.env.SHOTS) await tvs[i].shot(process.env.SHOTS + '/wide-' + (i + 1) + '.png');
  }
  // (a list that is hidden is not spoken of, and a picture that goes over them in another look only is offered too)
  for (const [id, change, said] of [['list-hidden', (one) => { one.modules = [Object.assign({}, doc.modules[0], { props: { src, spread: true } }), Object.assign({}, doc.modules[1], { enabled: false })]; }, /Each TV shows its piece of the picture\./],
    ['in-a-look', (one) => { one.modules = [Object.assign({}, doc.modules[0], { props: { src } })]; one.scenes = [{ id: 'evening', label: 'Evening', priority: 50, rule: { kind: 'time', from: '18:00', to: '23:00' }, overrides: { wide: { props: { spread: true } } } }]; }, /Each TV shows its piece of the picture\./]]) {
    const one = design({}, id); change(one); assert.equal((await s.staff('PUT', '/api/studio/designs/YQM/' + id, { document: Schema.normalizeDocument(one) })).status, 200);
    await p.goto('/studio/?ap=YQM&design=' + id); await p.editor(); await p.click('#easyPutOn'); await p.until('the button for a row', `!!document.querySelector('#easyDialogBody [data-tv="wall"]')`); await p.click('[data-tv="wall"]'); await p.title('TVs side by side');
    const text = await p.says('#easyDialogBody'); assert.match(text, said); assert.doesNotMatch(text, /first flights/);
  }
  // a picture alone: several TVs are offered only when it goes over them
  for (const spread of [true, false]) {
    const id = 'picture-' + spread, one = design({}, id); one.modules = [Object.assign({}, doc.modules[0], { props: { src, fit: 'cover', keepSafe: false, spread } })];
    assert.equal((await s.staff('PUT', '/api/studio/designs/YQM/' + id, { document: Schema.normalizeDocument(one) })).status, 200);
    await p.goto('/studio/?ap=YQM&design=' + id); await p.editor(); await p.click('#easyPutOn'); await p.until('the TVs', `!!document.querySelector('[data-tv-code="HALL22"]')`);
    assert.equal(await p.js(`!!document.querySelector('#easyDialogBody [data-tv="wall"]')`), spread);
    if (spread) { await p.click('[data-tv="wall"]'); await p.title('TVs side by side'); assert.match(await p.says('#easyDialogBody'), /Each TV shows its piece of the picture\./); }
  }
  assert.deepEqual(s.errors, []);
});
