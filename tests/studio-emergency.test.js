// THE EMERGENCY SCREEN ON EVERY TV OF AN AIRPORT (v24318): one press in the
// Studio puts it on, one takes it off.
//
//   who          an Admin, or a Manager of that airport; nobody else.
//   the TVs      every TV of the airport and of no other, but the ones left out;
//                nothing is written on their lines, so each goes back by itself.
//   told at once the brain of the airport is one place every location asks: it is
//                believed over the other store, which may be a minute behind, and
//                a press that did not reach both is refused and says so.
//   on the wall  two languages at once, from words already on the page; a design
//                of the airport that cannot be played gives way to the red one.
//   by hand      pressed in the Studio, on a TV, and back.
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
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
globalThis.BoardStrings = require('../fids-current/js/board-strings.js');
const Schema = require('../fids-current/js/studio-schema.js');
globalThis.OrionStudioData = require('../fids-current/js/studio-data.js');
const Render = require('../fids-current/js/studio-render.js');
const AIR = { iata: 'YQM', name: 'Greater Moncton', timezone: 'America/Moncton' };
const TVS = { HALL22: { name: 'Hall', airport: 'YQM', board: 'fids', gate: '' }, GATE44: { name: 'Gate 4', airport: 'YQM', board: 'gids', gate: '4', boardDesign: 'ours' }, HALL77: { name: 'Halifax', airport: 'YHZ', board: 'fids', gate: '' } };

// the real worker with the real brain over stores in memory; the store of the
// users can be held back (`late`), as it is for up to a minute elsewhere
// (a new one each time: it remembers the brain it asked for a few seconds)
let made = 0;
const fresh = () => import(pathToFileURL(path.join(ROOT, 'workers', 'fids-proxy.js')).href + '?emergency=' + (++made));
async function worker() {
  const mod = await fresh();
  const m = new Map(), held = new Map(), state = { late: null, down: false, full: false, lost: false, shut: 0 };
  const kv = {
    async get(k, o) { const from = state.late && state.late.has(k) ? state.late : m; if (!from.has(k) || from.get(k) === null) return null; const v = from.get(k); return o === 'json' || o && o.type === 'json' ? JSON.parse(v) : v; },
    async put(k, v) { if (state.shut && k.startsWith('emergency:')) { state.shut--; if (!state.shut && state.then) state.then(); throw new Error('500'); } m.set(k, String(v)); }, async delete(k) { m.delete(k); }, async list() { return { keys: [...m.keys()].map((name) => ({ name })), list_complete: true }; }
  };
  const brains = new Map();
  const wake = (name) => new mod.AirportBrain({ storage: { get: async (k) => { if (state.lost) throw new Error('not read'); return structuredClone(held.get(name + k)); }, put: async (k, v) => { if (state.full) throw new Error('not written'); held.set(name + k, structuredClone(v)); }, getAlarm: async () => 1, setAlarm: async () => {} } }, env);
  const env = { FIDS_USERS: kv, JWT_SECRET: crypto.randomBytes(24).toString('hex'), AIRPORT_BRAIN: { idFromName: (n) => n, get: (n) => ({ fetch: async (u, init) => { if (state.down) throw new Error('down'); if (!brains.has(n)) brains.set(n, wake(n)); return brains.get(n).fetch(new Request(u, init)); } }) } };
  const call = async (method, p, body, token) => {
    const res = await mod.default.fetch(new Request('https://fids-proxy.test' + p, { method, headers: Object.assign({ 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.9' }, token ? { Authorization: 'Bearer ' + token } : {}), body: body === undefined ? undefined : JSON.stringify(body) }), env, { waitUntil() {} });
    return { status: res.status, json: await res.json().catch(() => null) };
  };
  const signIn = async (name, role, airports) => {
    const pass = crypto.randomBytes(12).toString('hex'), salt = crypto.randomBytes(16);
    m.set('user:' + name, JSON.stringify({ role, airports, displayName: name, password: { alg: 'pbkdf2-sha256', salt: salt.toString('base64'), iterations: 1000, hash: crypto.pbkdf2Sync(pass, salt, 1000, 32, 'sha256').toString('base64') } }));
    return (await call('POST', '/auth/login', { username: name, password: pass })).json.token;
  };
  m.set('screens', JSON.stringify({ v: 1, screens: TVS }));
  const boss = await signIn('boss', 'admin');
  // a TV far away is answered by another worker, over the same stores and brain
  const elsewhere = async () => { const far = await fresh(); return async (id, v) => (await far.default.fetch(new Request('https://fids-proxy.test/api/screens/' + id + (v ? '?v=' + v : '')), env, { waitUntil() {} })).json(); };
  return { mod, m, held, state, brains, call, signIn, boss, elsewhere, press: (body, token) => call('PUT', '/api/emergency/YQM', body, token || boss), line: async (id, v) => (await call('GET', '/api/screens/' + id + (v ? '?v=' + v : ''))).json };
}
// another moment: nothing that this location keeps for five seconds stands
const later = async (ms, run) => { const real = Date.now; Date.now = () => real() + ms; try { return await run(); } finally { Date.now = real; } };

test('an Admin or a Manager of the airport presses it, and nobody else', async () => {
  const w = await worker();
  const ours = await w.signIn('marie', 'operator', ['YQM']), theirs = await w.signIn('paul', 'operator', ['YHZ']), looks = await w.signIn('lea', 'viewer', ['YQM']);
  for (const [name, token] of [['a Manager of another airport', theirs], ['somebody who only looks', looks]]) assert.equal((await w.press({ on: true }, token)).status, 403, name);
  assert.equal((await w.call('PUT', '/api/emergency/YQM', { on: true })).status, 401, 'nobody signed in');
  assert.equal((await w.line('HALL22')).emergency, undefined);
  for (const body of [{}, { on: 'yes' }, { on: true, design: 'nothing-here' }, { on: true, design: '../x' }, { on: true, skip: 'HALL22' }, { on: true, skip: ['no'] }]) assert.equal((await w.press(body)).status, 400, JSON.stringify(body));
  const said = await w.press({ on: true }, ours);
  assert.equal(said.status, 200); assert.deepEqual([said.json.on, said.json.tvs, said.json.by], [true, 2, undefined], 'on, on two TVs, and no names for a Manager');
  assert.equal((await w.call('GET', '/api/emergency/YQM', undefined, w.boss)).json.by, 'marie');
  assert.equal((await w.call('GET', '/api/emergency/YQM', undefined, looks)).json.on, true, 'whoever is signed in sees that it is on');
});

test('every TV of the airport has it, the ones left out and other airports do not, and each goes back to its own', async () => {
  const w = await worker(), kept = w.m.get('screens');
  const was = { hall: await w.line('HALL22'), gate: await w.line('GATE44'), away: await w.line('HALL77') };
  assert.equal(was.gate.boardDesign, 'ours');
  await w.press({ on: true });
  const now = Date.now();
  for (const id of ['HALL22', 'GATE44']) { const line = await w.line(id, now); assert.deepEqual([line.design, line.emergency, line.boardDesign], ['emergency-screen', true, undefined], id); }
  assert.deepEqual(await w.line('HALL77', now), was.away);
  assert.equal(w.m.get('screens'), kept, 'nothing is written on a TV');
  // a TV changed meanwhile keeps the red screen, and its new line for later
  assert.equal((await w.call('PUT', '/api/screens/GATE44', { name: 'Gate 5', airport: 'YQM', board: 'gids', gate: '5', design: null }, w.boss)).status, 200);
  assert.equal((await w.line('GATE44', Date.now())).emergency, true);
  await w.press({ on: false });
  assert.deepEqual(await w.line('HALL22', Date.now()), was.hall);
  const back = await w.line('GATE44', Date.now()); assert.deepEqual([back.gate, back.emergency, back.design], ['5', undefined, undefined]);
  // one left out
  assert.equal((await w.press({ on: true, skip: ['GATE44'] })).json.tvs, 1);
  assert.equal((await w.line('GATE44', Date.now())).emergency, undefined); assert.equal((await w.line('HALL22', Date.now())).emergency, true);
});

test('one of theirs can be it: a list that was on a TV, which every kind of TV draws', async () => {
  const w = await worker(), docs = {};
  for (const [id, more] of Object.entries({ good: {}, draft: { published: null }, gate: { family: 'gids' }, board: { base: 'board' } })) docs[id + '-one'] = Object.assign({ id: id + '-one', name: id, family: 'fids', published: { version: 1 } }, more);
  w.m.set('studio:index:YQM', JSON.stringify({ v: 1, docs }));
  for (const id of ['draft-one', 'gate-one', 'board-one']) assert.equal((await w.press({ on: true, design: id })).status, 400, id);
  assert.equal((await w.press({ on: true, design: 'good-one' })).status, 200);
  const line = await w.line('GATE44', Date.now()); assert.deepEqual([line.design, line.emergency], ['good-one', true]);
});

test('the brain is believed, the other store stands in for it, and a press that did not reach them is refused', async () => {
  const w = await worker();
  const far = await w.elsewhere();
  await far('HALL22');                                      // far away, the brain of a moment before is held
  const before = new Map(w.m); before.set('emergency:YQM', null);
  await w.press({ on: true });
  w.state.late = before;                                    // and the store still shows nothing there
  await later(1100, async () => assert.equal((await far('HALL22', Date.now())).emergency, true, 'a TV that was told is not answered from before'));
  await later(1200, async () => assert.equal((await w.line('HALL22', Date.now())).emergency, true));
  // it is not told to the screens of the public: it names the TVs left out
  await later(20000, async () => { const pub = await w.call('GET', '/brain/YQM'); assert.equal(pub.status, 200); assert.deepEqual(Object.keys(pub.json).sort(), ['ap', 'at', 't', 'v']); });
  // the brain starts again from what it kept
  w.brains.clear(); await later(40000, async () => assert.equal((await w.line('HALL22')).emergency, true));
  // no brain: the store
  w.state.late = null; w.state.down = true;
  await later(60000, async () => assert.equal((await w.line('HALL22')).emergency, true));
  // and where the store is behind, what the brain said here last
  w.state.late = before;
  await later(60500, async () => assert.equal((await w.line('HALL22')).emergency, true, 'not off and on again while the brain does not answer'));
  w.state.late = null;
  await later(61000, async () => { const r = await w.press({ on: false }); assert.equal(r.status, 503); assert.match(r.json.error, /were not told/); assert.equal((await w.line('HALL22')).emergency, true, 'and it is still on'); });
  // the brain is there and cannot write
  w.state.down = false; w.state.full = true;
  await later(90000, async () => { assert.equal((await w.press({ on: false })).status, 503); assert.equal((await w.line('HALL22', Date.now())).emergency, true); });
  w.state.full = false;
  await later(120000, async () => { assert.equal((await w.press({ on: false })).status, 200); assert.equal((await w.line('HALL22', Date.now())).emergency, undefined); assert.equal(JSON.parse(w.m.get('emergency:YQM')).on, false); });
  // with the brain down again, the store does not bring it back
  w.state.down = true; await later(180000, async () => assert.equal((await w.line('HALL22')).emergency, undefined));
});

test('no TV is answered from before the press, wherever it asks', async () => {
  const w = await worker();
  // the other store says what it said before the press, as it may for a minute
  const press = async (on) => { w.state.late = new Map(w.m); assert.equal((await w.press({ on })).status, 200); return (await w.call('GET', '/brain/YQM')).json.v.screens; };
  const held = async (id) => { const at = await w.elsewhere(); await at(id); return at; };
  await press(false);
  let far = await held('HALL22'), starts = await held('GATE44'), told = await press(true);
  await later(100, async () => {                             // within the same second
    assert.equal((await far('HALL22', told)).emergency, true, 'a TV told of it');
    assert.equal((await starts('GATE44', 'now')).emergency, true, 'a page that starts');
  });
  far = await held('HALL22'); starts = await held('GATE44'); const before = await held('GATE44'); told = await press(false);
  await later(100, async () => {
    assert.equal((await far('HALL22', told)).emergency, undefined, 'a TV told that it is over');
    assert.equal((await starts('GATE44', 'now')).emergency, undefined, 'and a page that starts');
  });
  await later(1300, async () => assert.equal((await before('GATE44')).emergency, undefined, 'a page of before, a second later'));
  const third = before;
  // a version nobody has given does not make it ask the brain each time
  let asks = 0; const get = w.brains.get('YQM'), was = get.fetch.bind(get); get.fetch = (r) => { asks++; return was(r); };
  await later(5000, async () => { for (let i = 0; i < 9; i++) await third('GATE44', 9e15); });
  assert.equal(asks, 1);
});

test('the brain and the store never say different things: a press that one of them refuses did not happen', async () => {
  const w = await worker();
  w.state.shut = 1; assert.equal((await w.press({ on: true })).status, 200, 'one miss is tried again');
  w.state.shut = 3; let r = await w.press({ on: false }); assert.equal(r.status, 503); assert.match(r.json.error, /were not told/);
  assert.equal((await w.line('HALL22', 'now')).emergency, true, 'off was refused: still on'); assert.equal(JSON.parse(w.m.get('emergency:YQM')).on, true);
  assert.equal((await w.press({ on: false })).status, 200);
  w.state.shut = 3; r = await w.press({ on: true, skip: ['GATE44'] }); assert.equal(r.status, 503);
  assert.equal((await w.line('HALL22', 'now')).emergency, undefined, 'on was refused: still off');
  assert.equal((await w.call('GET', '/api/emergency/YQM', undefined, w.boss)).json.on, false);
  // and where the brain cannot be told that either, nobody is told a story
  w.state.shut = 3; w.state.then = () => { w.state.full = true; };
  r = await w.press({ on: true }); assert.equal(r.status, 503); assert.match(r.json.error, /Look at the TVs/);
});

test('a brain that lost its memory, or cannot read it, does not end it', async () => {
  const w = await worker();
  await w.press({ on: true });
  w.brains.clear(); w.state.lost = true;
  await later(20000, async () => assert.equal((await w.line('HALL22', 'now')).emergency, true, 'the store stands in'));
  w.state.lost = false;
  await later(30000, async () => { assert.equal((await w.line('HALL22', 'now')).emergency, true); assert.ok([...w.held.values()].some((v) => v && v.em && v.em.on), 'and what it had kept is not written over'); });
  w.brains.clear(); w.held.clear();                          // all of it gone
  await later(60000, async () => assert.equal((await w.line('HALL22', 'now')).emergency, true));
});

test('an airport without a brain has it from the store alone', async () => {
  const w = await worker();
  w.m.set('screens', JSON.stringify({ v: 1, screens: { FARR22: { name: 'Far', airport: 'TNCA', board: 'fids', gate: '' } } }));
  assert.equal((await w.call('PUT', '/api/emergency/TNCA', { on: true }, w.boss)).status, 200);
  assert.equal((await w.line('FARR22')).emergency, true);
});

test('two languages stand on it at once, and every word of it is there in all nine', () => {
  const all = Schema.LANGUAGES.map((item) => item.code), words = (key, code) => BoardStrings.bs(key, code);
  const said = (doc, code) => doc.modules.map((module) => module.props.text[code].replace(/\u00a0/g, ' '));
  for (const first of all) for (const second of all) {
    if (first === second) continue;
    const doc = Render.emergencyDocument(AIR, [first, second], false);
    assert.ok(Schema.validateDocument(doc).valid); assert.equal(doc.modules.length, 5);
    for (const code of [first, second]) assert.deepEqual(said(doc, code).slice(0, 4), [words('emergencyTitle', first), words('followStaff', first), words('emergencyTitle', second), words('followStaff', second)], 'the pair stays where it is');
  }
  // more than two: each turn has two of them, and each language has its turn
  const many = Render.emergencyDocument(AIR, ['en', 'fr', 'es'], true), seen = new Set();
  for (const code of ['en', 'fr', 'es']) { const now = said(many, code); assert.notEqual(now[1], now[3]); seen.add(now[1]); }
  assert.equal(seen.size, 3); assert.deepEqual([many.canvas.width, many.canvas.height], [1080, 1920]);
  const one = Render.emergencyDocument(AIR, ['de'], false); assert.equal(one.modules.length, 3); assert.equal(said(one, 'de')[1], words('followStaff', 'de'));
  // drawn: every line of it, and nothing that looks for a flight
  const html = Render.canvasHTML(many, { airport: AIR, family: 'fids', canvas: many.canvas, language: 'fr', languages: ['fr'], turns: ['en', 'fr', 'es'], direction: 'ltr', scene: 'default', clock: { time: '12:00', minutes: 720 }, rows: { departures: [], arrivals: [] }, live: true });
  for (const line of said(many, 'fr').slice(0, 4)) assert.ok(html.replace(/\u00a0/g, ' ').includes(line), line);
  assert.match(html, /consignes du\u00a0personnel/i, 'no line ends on a small word');
  assert.ok(html.includes('Greater Moncton'));
});

test('a note that a design could not play a moment ago does not keep a TV on its board', () => {
  const core = read('fids-current/js/fids-core.js'), at = core.indexOf('function _fidsScreenDrift('), page = read('fids-current/screen.html'), from = page.indexOf('function boardUrl(a)');
  const note = JSON.stringify({ id: 'GATE44', design: 'evacuate', at: Date.now() - 60000 });
  const sandbox = { ID: 'GATE44', FIDS_SCREEN_DESIGN_OFF_MS: 600000, _fidsScreenBoardPage: () => 'gids.html', localStorage: { getItem: () => note }, window: { location: { pathname: '/gids.html', search: '?ap=YQM&screen=GATE44&gate=4' } }, URLSearchParams, encodeURIComponent, Date, JSON, Number, String };
  require('node:vm').runInNewContext(core.slice(at, core.indexOf('\n}', at) + 2) + '\n' + page.slice(from, page.indexOf('\n  }\n', from) + 4) + '\nthis.drift=_fidsScreenDrift;this.start=boardUrl;', sandbox);
  const line = { claimed: true, airport: 'YQM', board: 'gids', gate: '4', design: 'evacuate' }, red = Object.assign({ emergency: true }, line), to = '/studio/player.html?ap=YQM&screen=GATE44&design=evacuate&board=gids&gate=4&emergency=1';
  assert.equal(sandbox.drift(line, 'GATE44'), '', 'as it was for a design of the TV'); assert.match(sandbox.start(line), /^\/gids/);
  assert.equal(sandbox.drift(red, 'GATE44'), to); assert.equal(sandbox.start(red), to);
});

test('the tour gives back the TVs of a docked airport, and a TV with it on does not leave for the tour', async () => {
  // (checkHome, run) docked, or with no answer about the dock: home for the
  // emergency screen, and on with the tour without it
  const html = read('fids-current/rotate.html'), at = html.indexOf('function checkHome()'), src = html.slice(at, html.indexOf('if (_homeScreen) setInterval(checkHome', at));
  const goes = async (line, dock) => {
    let to = ''; const asked = [];
    const sandbox = { _homeScreen: 'GATE44', DOCK_URL: 'https://x.test/dock', SCREENS_URL: 'https://x.test/screens/', window: {}, localStorage: { setItem() {} }, location: { replace(u) { to = u; } }, console: { log() {} }, encodeURIComponent, Date, JSON, Promise, Array, String,
      fetch: async (u) => { asked.push(u); const a = /dock/.test(u) ? dock : line; return { ok: !!a, json: async () => a }; } };
    sandbox.window.self = sandbox.window.top = sandbox.window;
    require('node:vm').runInNewContext(src + ';checkHome();', sandbox);
    await new Promise((go) => setTimeout(go, 20));
    assert.ok(asked.some((u) => /screens\/GATE44\?v=now/.test(u)));
    return to;
  };
  const line = { claimed: true, airport: 'YQM', board: 'gids', gate: '4' }, red = Object.assign({ design: 'emergency-screen', emergency: true }, line), docked = { docked: ['YQM'] };
  assert.equal(await goes(line, docked), ''); assert.equal(await goes(line, null), ''); assert.match(await goes(line, { docked: [] }), /^\/gids\.html/);
  for (const dock of [docked, null, { docked: [] }]) assert.equal(await goes(red, dock), '/studio/player.html?ap=YQM&screen=GATE44&design=emergency-screen&board=gids&gate=4&emergency=1');
  const player = read('fids-current/js/studio-player.js');
  assert.match(player, /function checkDock\(\) \{\n {4}if \(!tvMode \|\| window\.self !== window\.top \|\| emergencyOn\(\)\) return;/);
});

test('by hand: pressed in the Studio, red on the TV, and back to its board', { timeout: 400000 }, async (t) => {
  const s = await open(t, { brain: true });
  if (!s) return;
  const p = s.studio, red = `(function(f){return location.pathname==='/studio/player.html'&&f.querySelectorAll('.canvas-module').length===5&&f.innerText.replace(/\\s+/g,' ');})(document.querySelector('#playerFrame'))`;
  await p.goto('/studio/?ap=YQM'); await p.start();
  const tv = await s.tv('HALL22', '12:00:00');
  await tv.until('its board', `location.pathname==='/fids.html'`, 40000);
  // what the window says, and a TV left out and taken in again
  await p.click('#easyAlarm'); await p.title('Put the emergency screen on the TVs?');
  await p.until('the TVs', `/all 3 TVs of YQM/.test(document.querySelector('#easyDialogBody').innerText)`);
  await p.click('#easyDialogBody summary', 'Leave some TVs out');
  await p.click('[data-alarm-tv="GATE44"]'); assert.match(await p.says('#easyDialogBody'), /on 2 TVs of YQM within.*Gate 4 Left out.*Put it on 2 TVs/);
  await p.click('#easyDialog .easy-foot .easy-bad'); await p.title('Done');
  assert.match(await p.says('#easyAlarmOn'), /^The emergency screen is on 2 TVs of YQM since \d+:\d\d[ap]m\. Bring the TVs back$/);
  assert.equal(await p.js(`document.querySelector('#easyAlarm').hidden`), true);
  await p.click('#easyDialog .easy-foot .easy-go');
  await tv.until('red', red, 60000);
  assert.match(await tv.js(red), /EMERGENCY FOLLOW STAFF INSTRUCTIONS URGENCE SUIVEZ LES CONSIGNES DU PERSONNEL/i);
  // it is as it was for whoever opens the Studio next, and after a TV is turned
  // off and on
  await p.reload(); await p.start(); await p.until('the band', `!document.querySelector('#easyAlarmOn').hidden`);
  await tv.goto('/screen.html'); await tv.until('red again', red, 40000);
  // one of theirs, and then it is thrown away: the red one is there instead,
  // not the board and not an empty screen
  const own = Object.assign(Render.emergencyDocument(AIR, ['en'], false), { id: 'evacuate', name: 'Evacuate', airportId: 'yqm' });
  own.modules = own.modules.slice(1, 2); own.modules[0].props.text = { en: 'Use the north doors', fr: 'Utilisez les portes nord' };
  assert.equal((await s.staff('PUT', '/api/studio/designs/YQM/evacuate', { document: own })).status, 200);
  assert.equal((await s.staff('POST', '/api/studio/designs/YQM/evacuate/publish', '')).status, 200);
  assert.equal((await s.staff('PUT', '/api/emergency/YQM', { on: true, design: 'evacuate' })).status, 200);
  await tv.until('theirs', `/north doors|portes nord/i.test(document.querySelector('#playerFrame').innerText)`, 60000);
  assert.equal((await s.staff('DELETE', '/api/studio/designs/YQM/evacuate')).status, 200);
  await tv.goto('/screen.html'); await tv.until('the red one', red, 40000);
  // a gate screen, and one that stands upright: every line of it is on the glass
  const stands = `(function(f){var box=f.getBoundingClientRect(),all=[].slice.call(f.querySelectorAll('.canvas-module'));return [all.length,all.every(function(m){var r=m.getBoundingClientRect(),in_=function(n){return n.scrollWidth<=n.clientWidth+2&&n.scrollHeight<=n.clientHeight+2;};return r.left>=0&&r.top>=0&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1&&in_(m);}),Math.round(box.width/innerWidth*100),Math.round(box.height/innerHeight*100),Math.round(all[1].getBoundingClientRect().left/innerWidth*100)];})(document.querySelector('#playerFrame'))`;
  for (const [code, size] of [['GATE44', [1920, 1080]], ['HALL22', [1080, 1920]]]) {
    const other = await s.tv(code, '12:00:00', size);
    await other.until('red on ' + code, red, 60000);
    // (its own layout: the lines of an upright one go nearly to its edges)
    assert.deepEqual(await other.js(stands), [5, true, 100, 100, size[0] > size[1] ? 11 : 5], code);
  }
  await p.click('#easyAlarmOff'); await p.title('Bring the TVs back?'); await p.click('#easyDialog .easy-foot .easy-go'); await p.title('Done');
  await tv.until('its board again', `location.pathname==='/fids.html'&&!/design/.test(location.search)`, 60000);
  assert.equal(await p.js(`document.querySelector('#easyAlarmOn').hidden&&!document.querySelector('#easyAlarm').hidden`), true);
  assert.deepEqual(s.errors, []);
});

test('by hand, on a bad day: a server that does not answer, a sign-in of yesterday, somebody else who presses', { timeout: 400000 }, async (t) => {
  const s = await open(t, { brain: true });
  if (!s) return;
  const p = s.studio;
  // (what is read every half minute, here every second and a half)
  await p.before(`try{if(!localStorage.getItem('made')){localStorage.setItem('made','1');localStorage.setItem('fids_token',${JSON.stringify(s.token)});localStorage.setItem('fids_user','{"username":"staff","role":"admin"}');}}catch(e){}
    (function(real){window.setInterval=function(f,ms){return real(f,ms===30000?1500:ms);};})(window.setInterval);
    (function(real){window.fetch=function(u,o){var no=window.__no&&window.__no[0]&&new RegExp(window.__no[0]).test(String(u))?window.__no[1]:'';if(no==='none')return Promise.reject(new TypeError('offline'));if(no)return Promise.resolve(new Response('{"error":"no"}',{status:Number(no),headers:{'Content-Type':'application/json'}}));return real.apply(window,arguments);};})(window.fetch);
    window.__no=JSON.parse(sessionStorage.getItem('no')||'null');`);
  const no = (what, how) => p.js(`window.__no=${what ? JSON.stringify([what, how]) : 'null'};sessionStorage.setItem('no',JSON.stringify(window.__no))`);
  const band = () => p.js(`(function(n){return n.hidden?'':n.innerText.replace(/\\s+/g,' ');})(document.querySelector('#easyAlarmOn'))`);
  // the list of the designs cannot be read: whoever may press it can
  await p.goto('/studio/?ap=YQM'); await p.start();
  await no('studio/designs/YQM$', '500'); await p.reload(); await p.until('the start page', `!!document.querySelector('#easyAlarm')&&!document.querySelector('#easyAccount').disabled`);
  await p.click('#easyAlarm'); await p.title('Put the emergency screen on the TVs?');
  await p.click('#easyDialog .easy-foot .easy-bad'); await p.title('Done'); await p.click('#easyDialog .easy-foot .easy-go');
  await p.until('the band', `!document.querySelector('#easyAlarmOn').hidden`); await no('');
  // at the time of the airport
  await p.reload(); await p.start(); await p.until('the band', `!document.querySelector('#easyAlarmOn').hidden`);
  // the internet is gone: the button that brings the TVs back stays
  await no('api/emergency', 'none');
  await p.click('#easyAlarmOff'); await p.title('Bring the TVs back?'); await p.click('#easyDialog .easy-foot .easy-go');
  await p.until('it says so', `/The TVs did not go back/.test(document.querySelector('#easyDialogBody').innerText)`);
  await new Promise((go) => setTimeout(go, 2500)); assert.match(await band(), /is on 3 TVs/);
  // the sign-in of yesterday
  await no('api/', '401'); await p.click('#easyDialog .easy-foot .easy-go');
  await p.title('Your sign-in has ended'); await no('');
  assert.equal(await p.js(`!!document.querySelector('#easyPass')`), true);
  await p.js(`document.querySelector('#easyDialog').close()`);
  assert.equal((await s.staff('GET', '/api/emergency/YQM')).json.on, true);
  await p.js(`localStorage.clear()`);   // (signed in again, as at the start)
  await p.reload(); await p.start(); await p.until('the band', `!document.querySelector('#easyAlarmOn').hidden`);
  // somebody else takes it off, and puts it on
  assert.equal((await s.staff('PUT', '/api/emergency/YQM', { on: false })).status, 200);
  await p.until('the band goes', `document.querySelector('#easyAlarmOn').hidden&&!document.querySelector('#easyAlarm').hidden`, 15000);
  assert.equal((await s.staff('PUT', '/api/emergency/YQM', { on: true, skip: ['DESK24'] })).status, 200);
  await p.until('and comes', `/is on 2 TVs/.test(document.querySelector('#easyAlarmOn').innerText)`, 15000);
  await s.staff('PUT', '/api/emergency/YQM', { on: false });
  // Halifax: its own clock
  assert.equal((await s.staff('PUT', '/api/emergency/YHZ', { on: true })).status, 200);
  const at = (await s.staff('GET', '/api/emergency/YHZ')).json.at;
  await p.goto('/studio/?ap=YHZ'); await p.until('the band', `!document.querySelector('#easyAlarmOn').hidden`, 30000);
  assert.ok((await band()).includes('since ' + BoardStrings.time(new Date(at), 'en', 'America/Halifax')), await band());
  // a screen hung on its side and set by its address: red the same way, and
  // back with all of it
  const own = '/gids.html?ap=YQM&screen=GATE44&gate=4&rot=90&lang=fr';
  const tv = await s.tv('GATE44', '12:00:00'); await tv.until('its board', `location.pathname==='/gids.html'`, 40000); await tv.goto(own);
  await s.staff('PUT', '/api/emergency/YQM', { on: true });
  await tv.until('red, on its side', `location.pathname==='/studio/player.html'&&document.querySelectorAll('#playerFrame .canvas-module').length===5&&/rotate\\(90deg\\)/.test(document.querySelector('#playerFrame').style.transform)`, 60000);
  await s.staff('PUT', '/api/emergency/YQM', { on: false });
  await tv.until('as it was', `location.pathname==='/gids.html'`, 60000);
  assert.deepEqual(await tv.js(`[].concat.apply([],Array.from(new URLSearchParams(location.search))).join(' ')`), 'ap YQM screen GATE44 gate 4 rot 90 lang fr');
  assert.equal(await tv.js(`localStorage.getItem('oc_screen_own')`), null);
});
