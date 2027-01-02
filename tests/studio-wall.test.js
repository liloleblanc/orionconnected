// ONE LIST OVER SEVERAL TVS SIDE BY SIDE (v24321).
//
//   the list     the TVs of a row show all the flights between them, each one
//                time, at every moment or within one turn of the pages.
//   the server   the part of a TV is worked out from the lines as they are now:
//                take a TV away and the others close up. One write for the row.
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
const { open } = require('./render/studio-browser.js');

const ROOT = path.resolve(__dirname, '..');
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
    // it is drawn again when the row changes, and the pictures of an advert change together
    const turn = (part, own) => Render.turnOf(ready.modules[0], { family: 'fids', airport: AIRPORT, rows: { departures: [], arrivals: [] }, nowMs: 1e12 + own, flightNowMs: 1e12, part });
    assert.notEqual(turn({ at: 1, of: 2 }, 0), turn({ at: 1, of: 3 }, 0)); assert.equal(turn({ at: 1, of: 2 }, 0), turn({ at: 1, of: 2 }, 7300));
  }
});

// ── the server ────────────────────────────────────────────────────────────
let made = 0;
async function worker() {
  const mod = await import(pathToFileURL(path.join(ROOT, 'workers', 'fids-proxy.js')).href + '?wall=' + (++made)), m = new Map(), state = { writes: 0 };
  const kv = { async get(k, o) { const v = m.has(k) ? m.get(k) : null; return v !== null && (o === 'json' || o && o.type === 'json') ? JSON.parse(v) : v; }, async put(k, v) { if (k === 'screens') state.writes++; m.set(k, String(v)); }, async delete(k) { m.delete(k); }, async list() { return { keys: [...m.keys()].map((name) => ({ name })), list_complete: true }; } };
  const env = { FIDS_USERS: kv, JWT_SECRET: crypto.randomBytes(24).toString('hex') };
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
    GATE44: line('Gate 4', 'YQM', 'gids', { gate: '4' }), BELT22: line('Belt 1', 'YQM', 'bids', { belt: '1' }), BELT33: line('Belt 2', 'YQM', 'bids', { belt: '2' }), BELT44: line('Belt 2 too', 'YQM', 'bids', { belt: '2' }), HALL77: line('Halifax', 'YHZ', 'fids') } }));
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
  await w.call('PUT', '/api/screens/HALL55', { name: 'Four', airport: 'YQM', board: 'fids' }, w.boss); await w.put([...row, 'HALL55']); assert.deepEqual(await w.parts('HALL55'), ['4/4']);
  const less = await w.put(['HALL44', 'HALL22']); assert.deepEqual(Object.keys(less.json.screens).sort(), ['HALL22', 'HALL33', 'HALL44', 'HALL55'], 'the answer names all that changed'); assert.deepEqual(await w.parts(...row, 'HALL55'), ['2/2', '', '1/2', '']);
  const writes = w.state.writes; assert.equal((await w.call('PUT', '/api/screen-wall/YQM', { apart: ['HALL22', 'HALL44'] }, w.boss)).status, 200); assert.equal(w.state.writes, writes + 1); assert.deepEqual(await w.parts(...row), ['', '', '']); assert.equal((await w.tv('HALL22')).design, 'long-list', 'they keep the design');
  for (const bad of [[], ['HALL77'], 'HALL22', null]) assert.equal((await w.call('PUT', '/api/screen-wall/YQM', { apart: bad }, w.boss)).status, 400);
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
  await p.js(`localStorage.setItem('flights',${JSON.stringify(JSON.stringify({ dep, arr: [] }))})`);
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
  const two = [await on(tvs[0]), await on(tvs[2])]; assert.equal(new Set(two.flat()).size, two.flat().length); assert.ok(two.flat().length >= 10, JSON.stringify(two));
  await p.click('#easyDialogBody .easy-foot .easy-go'); await p.title('Done'); assert.match(await p.says('#easyDialogBody'), /^Done Hall, left and Hall, right each show all of it/);
  assert.deepEqual((await Promise.all(['HALL33', 'HALL55'].map(line))).map((one) => [one.part, one.design]), [0, 1].map(() => [undefined, lines[0].design]));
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
  await p.js(`localStorage.setItem('flights',${JSON.stringify(JSON.stringify({ dep, arr: [] }))})`);
  const tvs = await Promise.all(['HALL33', 'HALL22'].map(async (id) => { const tv = await s.beside('08:10:00'); await tv.goto('/studio/player.html?ap=YQM&screen=' + id + '&design=wide-look&board=fids'); return tv; }));
  for (let i = 0; i < 2; i++) {
    await tvs[i].until('flights on TV ' + (i + 1), `/${401 + i * 3}/.test(document.body.innerText)&&!!document.querySelector('.fx-image img')&&document.querySelector('.fx-image img').complete`, 60000);
    assert.deepEqual(await tvs[i].js(`(function(r){return [Math.round(r.left),Math.round(r.width),Math.round(r.height)];})(document.querySelector('.fx-image img').getBoundingClientRect())`), [i ? -1920 : 0, 3840, 1080]);
    assert.equal(await tvs[i].js(`document.documentElement.scrollWidth<=innerWidth`), true);
    if (process.env.SHOTS) await tvs[i].shot(process.env.SHOTS + '/wide-' + (i + 1) + '.png');
  }
});
