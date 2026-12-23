// ═══════════════════════════════════════════════════════════════════════════
// v24285 — WHAT MOVED FROM THE MENU OF A BOARD TO THE SETTINGS PAGE, END TO END
//
// Six things were set in the menu of one board, for that browser or with
// fields the server did not check. They are set on the settings page now,
// kept by the server, checked strictly (anything else is a 400 with the
// reason, and nothing is kept), and read by the boards; a record kept before
// still works:
//
//   which flights a TV shows   choices.flights on its line in the Screens list
//                              (one terminal, one airline or one kind), read
//                              by fidsScreenChoices.flights(); an address that
//                              names one wins
//   the air traffic TV         board "traffic" on a line, at an airport with
//                              an air traffic screen, with the way it stands
//   Fill / Show all, in view   fit and posY of an ad of the library (PATCH)
//   one list for every airline every in /api/media-assignments, played where
//                              an airline has no list of its own
//   Airline Logo Overrides     PUT /api/airline-override/<AP>/<AL> with
//                              { library_id }: a picture of the library
//   stock pictures             POST /api/vecteezy/import with what it is for
//
// The real worker runs over a store in memory; the boards run in a stand-in
// window; the settings page in the stand-in browser of settings-page.test.js.
// Nothing leaves this process: fetch is refused, and the one stock download
// is answered here. Passwords and signing secrets are made at run time.
// ═══════════════════════════════════════════════════════════════════════════
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const WORKER_PATH = path.join(ROOT, 'workers', 'fids-proxy.js');
const WORKER = read('workers', 'fids-proxy.js');
const HOST = read('fids-current', 'js', 'host-airport.js');
const CORE = read('fids-current', 'js', 'fids-core.js');
const PASS = crypto.randomBytes(12).toString('hex');

// what a test lets through; anything else is refused
let answers = null;
const asked = [];
const realFetch = globalThis.fetch;
test.before(() => {
  globalThis.fetch = async (u, o) => {
    const url = String(u && u.url ? u.url : u);
    asked.push(url);
    if (answers) { const a = answers(url, o); if (a) return a; }
    throw new Error('no network in this test: ' + url.slice(0, 60));
  };
});
test.after(() => { globalThis.fetch = realFetch; });

// A function, by name, matched brace for brace, past strings and comments.
function lift(src, name) {
  const m = new RegExp('(^|\\n)[ \\t]*(async )?function ' + name + '\\(').exec(src);
  assert.ok(m, 'the source must define ' + name);
  const start = m.index + m[1].length;
  let depth = 0;
  for (let i = src.indexOf('{', start); i < src.length; i++) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') { i = src.indexOf('\n', i); continue; }
    if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i) + 1; continue; }
    if (c === '"' || c === "'" || c === '`') {
      for (i++; i < src.length; i++) { if (src[i] === '\\') { i++; continue; } if (src[i] === c) break; }
      continue;
    }
    if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return src.slice(start, i + 1);
  }
  throw new Error('unterminated ' + name);
}
const workerList = (name) => JSON.parse(new RegExp('const ' + name + ' = (\\[[^\\]]*\\]);').exec(WORKER)[1]);

// ═══ THE SERVER ═══════════════════════════════════════════════════════════

const R2 = /const R2_PUBLIC_BASE = "([^"]+)";/.exec(WORKER)[1];
const LIBRARY = () => ({ items: [
  { id: 'pic-1111', type: 'image', category: 'ads', source: 'upload', url: R2 + '/media-library/pic-1111.jpg', mimeType: 'image/jpeg', label: 'Lobster supper' },
  { id: 'bg-2222', type: 'image', category: 'background', source: 'upload', url: R2 + '/media-library/bg-2222.jpg', mimeType: 'image/jpeg', label: 'Harbour' },
  { id: 'vid-3333', type: 'video', category: 'ads', source: 'upload', url: R2 + '/media-library/vid-3333.mp4', mimeType: 'video/mp4', label: 'A film' },
  { id: 'yt-4444', type: 'video', category: 'ads', source: 'youtube', ytType: 'video', ytId: 'abcDEF12345', label: 'A YouTube video' },
  { id: 'svg-5555', type: 'image', category: 'airline-logo', source: 'upload', url: R2 + '/media-library/svg-5555.svg', mimeType: 'image/svg+xml', label: 'Tail' },
  // kept before v24285: an ad with no fit, a logo with no fit
  { id: 'old-6666', type: 'image', category: 'airport-logo', source: 'upload', url: R2 + '/media-library/old-6666.png', mimeType: 'image/png', label: 'Old logo' }
] });

function fakeKv() {
  const m = new Map();
  return {
    m,
    async get(k, o) { if (!m.has(k)) return null; const v = m.get(k); return (o === 'json' || (o && o.type === 'json')) ? JSON.parse(v) : v; },
    async put(k, v) { m.set(k, String(v)); },
    async delete(k) { m.delete(k); },
    async list(o) { const p = (o && o.prefix) || ''; return { keys: [...m.keys()].filter((k) => k.startsWith(p)).sort().map((name) => ({ name })), list_complete: true }; }
  };
}
function account(role, airports) {
  const salt = crypto.randomBytes(16);
  const r = { password: { alg: 'pbkdf2-sha256', salt: salt.toString('base64'), iterations: 1000,
    hash: crypto.pbkdf2Sync(PASS, salt, 1000, 32, 'sha256').toString('base64') }, role, displayName: role, createdAt: '2026-01-01T00:00:00.000Z' };
  if (airports) r.airports = airports;
  return r;
}
const SCREENS = {
  HALL22: { name: 'Hall', airport: 'YQM', board: 'fids', gate: '' },
  GATE44: { name: 'Gate 4', airport: 'YQM', board: 'gids', gate: '4' },
  HFX222: { name: 'Hall', airport: 'YHZ', board: 'fids', gate: '' }
};
const line = (id, extra) => Object.assign({}, SCREENS[id], extra || {});

async function world(more) {
  const mod = await import(WORKER_PATH);
  const kv = fakeKv(), files = new Map();
  const env = { FIDS_USERS: kv, JWT_SECRET: crypto.randomBytes(24).toString('hex'),
    FIDS_ASSETS: { async put(k, b) { files.set(k, b); }, async delete(k) { files.delete(k); } } };
  kv.m.set('user:admin', JSON.stringify(account('admin')));
  kv.m.set('user:yqm', JSON.stringify(account('operator', ['YQM'])));
  kv.m.set('screens', JSON.stringify({ v: 1, screens: SCREENS }));
  kv.m.set('media-library', JSON.stringify(LIBRARY()));
  if (more) more(kv, env);
  async function call(method, p, body, token) {
    const headers = { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.9' };
    if (token) headers.Authorization = 'Bearer ' + token;
    const res = await mod.default.fetch(new Request('https://fids-proxy.test' + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env, { waitUntil() {}, passThroughOnException() {} });
    return { status: res.status, json: await res.json().catch(() => null) };
  }
  const tokens = {};
  const token = async (name) => {
    if (tokens[name]) return tokens[name];
    const r = await call('POST', '/auth/login', { username: name, password: PASS });
    assert.equal(r.status, 200, name + ' signs in');
    return (tokens[name] = r.json.token);
  };
  const json = (k) => (kv.m.has(k) ? JSON.parse(kv.m.get(k)) : null);
  return { kv, files, call, token, json, screen: (id) => json('screens').screens[id], item: (id) => json('media-library').items.find((i) => i.id === id) };
}
/** A refusal: a 400 with the reason, and the record as it was. */
async function refused(w, key, send, why) {
  const before = w.kv.m.get(key);
  const r = await send();
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.match(r.json.error, why);
  assert.equal(w.kv.m.get(key), before, 'nothing kept');
}

test('which flights a TV shows: one terminal, one airline or one kind, on a departures and arrivals TV only', async () => {
  const w = await world();
  const admin = await w.token('admin');
  const put = (id, choices, extra) => w.call('PUT', '/api/screens/' + id, line(id, Object.assign({ choices }, extra || {})), admin);
  // accepted, kept tidy, and given to the TV with no sign-in
  for (const [sent, kept] of [[{ terminal: ' t3 ' }, { terminal: '3' }], [{ terminal: 'B' }, { terminal: 'B' }], [{ airline: 'pd' }, { airline: 'PD' }],
    [{ region: 'Dom, Trans' }, { region: 'dom,trans' }], [{ region: 'intl' }, { region: 'intl' }]]) {
    const r = await put('HALL22', { flights: sent });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.deepEqual(w.screen('HALL22').choices, { flights: kept }, JSON.stringify(sent));
    assert.deepEqual((await w.call('GET', '/api/screens/HALL22')).json.choices, { flights: kept });
  }
  // all of them again: {} or null keeps none
  for (const all of [{}, null]) {
    assert.equal((await put('HALL22', { flights: all })).status, 200);
    assert.equal('choices' in w.screen('HALL22'), false, JSON.stringify(all));
  }
  // refused, with the reason, and nothing kept
  for (const [id, choices, why] of [
    ['HALL22', { flights: 'T3' }, /flights must be an object/],
    ['HALL22', { flights: [] }, /flights must be an object/],
    ['HALL22', { flights: { gate: '4' } }, /flights can only be one terminal, one airline or one region/],
    ['HALL22', { flights: { terminal: '3', airline: 'AC' } }, /not two of them/],
    ['HALL22', { flights: { terminal: 'one two' } }, /a terminal should look like 1, 3 or B/],
    ['HALL22', { flights: { terminal: 3 } }, /flights\.terminal must be text/],
    ['HALL22', { flights: { airline: 'Air Canada' } }, /an airline is its two- or three-letter code/],
    ['HALL22', { flights: { region: 'abroad' } }, /region must be dom, trans, intl or dom,trans/],
    ['GATE44', { flights: { airline: 'AC' } }, /only a departures and arrivals board picks its flights/]
  ]) await refused(w, 'screens', () => put(id, choices), why);
  // a line kept before v24285 has none, and saves as before
  const old = await world((kv) => kv.m.set('screens', JSON.stringify({ v: 1, screens: { HALL22: { name: 'Hall', airport: 'YQM', board: 'fids', gate: '', choices: { view: 'dep', langs: ['fr', 'en'] } } } })));
  assert.deepEqual((await old.call('GET', '/api/screens/HALL22')).json.choices, { view: 'dep', langs: ['fr', 'en'] });
  assert.equal((await old.call('PUT', '/api/screens/HALL22', line('HALL22', { name: 'Main hall', choices: { view: 'dep', langs: ['fr', 'en'] } }), await old.token('admin'))).status, 200);
  assert.deepEqual(old.screen('HALL22').choices, { view: 'dep', langs: ['fr', 'en'] });
  // a Manager sets it at their airport, as the other choices
  const yqm = await w.token('yqm');
  assert.equal((await w.call('PUT', '/api/screens/HALL22', line('HALL22', { choices: { flights: { airline: 'AC' } } }), yqm)).status, 200);
  assert.equal((await w.call('PUT', '/api/screens/HFX222', line('HFX222', { choices: { flights: { airline: 'AC' } } }), yqm)).status, 403, 'not at another airport');
});

test('the air traffic TV: at an airport with one, with the way it stands and nothing else', async () => {
  const w = await world();
  const admin = await w.token('admin');
  assert.deepEqual(workerList('SCREEN_TRAFFIC_AIRPORTS'), ['YQM']);
  const r = await w.call('PUT', '/api/screens/HALL22', line('HALL22', { board: 'traffic', choices: { turned: '90' } }), admin);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual([w.screen('HALL22').board, w.screen('HALL22').choices], ['traffic', { turned: '90' }]);
  assert.equal((await w.call('GET', '/api/screens/HALL22')).json.board, 'traffic', 'the TV asks with no sign-in');
  await refused(w, 'screens', () => w.call('PUT', '/api/screens/HFX222', line('HFX222', { board: 'traffic' }), admin), /Only YQM has an air traffic screen/);
  for (const choices of [{ langs: ['fr'] }, { view: 'dep' }, { flights: { airline: 'AC' } }]) {
    await refused(w, 'screens', () => w.call('PUT', '/api/screens/HALL22', line('HALL22', { board: 'traffic', choices }), admin), /air traffic TV|only a departures and arrivals board/);
  }
  // back to the departures and arrivals: an ordinary line again
  assert.equal((await w.call('PUT', '/api/screens/HALL22', line('HALL22', { board: 'fids' }), admin)).status, 200);
  assert.equal(w.screen('HALL22').board, 'fids');
});

test('Fill / Show all and the part kept in view: an ad picture of the library only, checked, and dropped when it is no ad any more', async () => {
  const w = await world();
  const admin = await w.token('admin');
  const patch = (id, body) => w.call('PATCH', '/api/media-library/' + id, body, admin);
  let r = await patch('pic-1111', { fit: 'cover', posY: 0 });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual([w.item('pic-1111').fit, w.item('pic-1111').posY], ['cover', 0]);
  assert.deepEqual([r.json.item.fit, r.json.item.posY], ['cover', 0], 'the answer has what was kept');
  r = await patch('pic-1111', { posY: 50 });
  assert.equal(r.status, 200);
  assert.ok(!('posY' in w.item('pic-1111')), 'the middle is the usual: not kept');
  r = await patch('pic-1111', { fit: null });
  assert.ok(!('fit' in w.item('pic-1111')) && !('posY' in w.item('pic-1111')), 'Show all is the usual');
  // refused
  for (const [id, body, why] of [
    ['pic-1111', { fit: 'stretch' }, /fit must be contain or cover/],
    ['pic-1111', { fit: 'cover', posY: 30 }, /posY must be 0 \(top\), 50 \(middle\) or 100 \(bottom\)/],
    ['pic-1111', { posY: 100 }, /posY goes with fit cover only/],
    ['bg-2222', { fit: 'cover' }, /only an ad has a fit/],
    ['pic-1111', { category: 'background', fit: 'cover' }, /only an ad has a fit/],
    ['yt-4444', { fit: 'cover' }, /a YouTube video plays whole: it has no fit/],
    ['vid-3333', { category: 'background' }, /a video can only be an ad/],
    ['yt-4444', { category: 'airline-logo' }, /a video can only be an ad/],
    ['svg-5555', { category: 'ads' }, /an SVG can only be a logo/],
    ['svg-5555', { category: 'background' }, /an SVG can only be a logo/],
    ['pic-1111', { category: 'poster' }, /category must be ads, airport-logo, airline-logo or background/]
  ]) await refused(w, 'media-library', () => patch(id, body), why);
  // an ad that fills its place, made a background: the fit goes with it
  await patch('pic-1111', { fit: 'cover', posY: 100 });
  r = await patch('pic-1111', { category: 'background' });
  assert.equal(r.status, 200);
  assert.deepEqual([w.item('pic-1111').category, 'fit' in w.item('pic-1111'), 'posY' in w.item('pic-1111')], ['background', false, false]);
  // an SVG moves between the two logos; a kept item with neither field is read as before
  assert.equal((await patch('svg-5555', { category: 'airport-logo' })).status, 200);
  assert.equal((await patch('old-6666', { label: 'Older logo' })).status, 200);
  assert.deepEqual(Object.keys(w.item('old-6666')).filter((k) => k === 'fit' || k === 'posY'), []);
  // the boards read the two fields of an ad as the page offers them
  const page = settingsLists();
  assert.deepEqual(page.AD_FITS.map((f) => f.value), workerList('MEDIA_FITS'));
  assert.deepEqual(page.AD_PLACES.map((f) => f.value), workerList('MEDIA_POS_Y'));
});

test('one list for every airline: kept beside the airlines, checked, kept when not sent, and cleaned when an ad is deleted', async () => {
  const w = await world((kv) => {
    kv.m.set('screens', JSON.stringify({ v: 1, screens: { GATE44: { name: 'Gate 4', airport: 'YQM', board: 'gids', gate: '4', choices: { bg: { mode: 'custom', pics: ['pic-1111', 'bg-2222'] } } },
      GATE55: { name: 'Gate 5', airport: 'YQM', board: 'gids', gate: '5', choices: { bg: { mode: 'custom', pics: ['pic-1111'] }, turned: '90' } } } }));
  });
  const admin = await w.token('admin');
  const put = (body) => w.call('PUT', '/api/media-assignments', body, admin);
  const AC = { videos: { mode: 'rotate', itemIds: ['vid-3333'], primaryId: 'vid-3333' } };
  let r = await put({ airlines: { AC }, every: { images: { mode: 'single', itemIds: ['pic-1111', 'bg-2222'], primaryId: 'bg-2222' }, videos: { itemIds: [] } } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual(w.json('media-assignments').every, { images: { mode: 'single', itemIds: ['pic-1111', 'bg-2222'], primaryId: 'bg-2222' } }, 'an empty list is not kept');
  assert.deepEqual((await w.call('GET', '/api/media-assignments')).json.every, w.json('media-assignments').every, 'the boards read it with no sign-in');
  // a client that does not know the list (sends airlines only) keeps it
  assert.equal((await put({ airlines: { AC, PD: AC } })).status, 200);
  assert.deepEqual(w.json('media-assignments').every.images.itemIds, ['pic-1111', 'bg-2222']);
  // refused
  for (const [every, why] of [
    ['all', /every must be an object/],
    [{ films: { itemIds: [] } }, /every can only have videos and images/],
    [{ images: { itemIds: ['pic-1111'], loop: true } }, /every\.images can only have mode, itemIds and primaryId/],
    [{ images: { mode: 'shuffle', itemIds: ['pic-1111'] } }, /mode must be single or rotate/],
    [{ images: { itemIds: 'pic-1111' } }, /every\.images\.itemIds must be a list of library ids/],
    [{ images: { itemIds: ['pic-1111', 'pic-1111'] } }, /every\.images has the same ad twice/],
    [{ images: { itemIds: ['pic-1111'], primaryId: 'bg-2222' } }, /primaryId must be one of the ads of the list/],
    [{ images: { itemIds: ['gone-9999'] } }, /Not in the library: gone-9999/]
  ]) await refused(w, 'media-assignments', () => put({ airlines: { AC }, every }), why);
  // a picture deleted from the library leaves the list, and the backgrounds of the TVs
  r = await w.call('DELETE', '/api/media-library/pic-1111', undefined, admin);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual(w.json('media-assignments').every.images, { mode: 'single', itemIds: ['bg-2222'], primaryId: 'bg-2222' });
  assert.deepEqual(w.screen('GATE44').choices, { bg: { mode: 'custom', pics: ['bg-2222'] } });
  assert.deepEqual(w.screen('GATE55').choices, { turned: '90' }, 'none left: the city photo again');
  // null takes the list away; a record of before v24285 has none and is read as before
  assert.equal((await put({ airlines: { AC }, every: null })).status, 200);
  assert.equal('every' in w.json('media-assignments'), false);
  const old = await world((kv) => kv.m.set('media-assignments', JSON.stringify({ airlines: { AC } })));
  assert.deepEqual((await old.call('GET', '/api/media-assignments')).json.airlines, { AC });
  assert.equal((await old.call('PUT', '/api/media-assignments', { airlines: { AC } }, await old.token('admin'))).status, 200);
  assert.equal('every' in old.json('media-assignments'), false);
  // only an Admin
  assert.equal((await w.call('PUT', '/api/media-assignments', { airlines: {}, every: null }, await w.token('yqm'))).status, 403);
});

test('a logo of the library stands for an airline at one airport: a picture only, read by the boards, taken off again', async () => {
  const w = await world((kv) => kv.m.set('overrides:YQM', JSON.stringify({ WS: { url: R2 + '/airline-overrides/yqm/ws.png', r2Key: 'airline-overrides/yqm/ws.png', updatedAt: 1 } })));
  const admin = await w.token('admin');
  let r = await w.call('PUT', '/api/airline-override/yqm/pd', { library_id: 'svg-5555' }, admin);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual([r.json.override.library_id, r.json.override.url], ['svg-5555', R2 + '/media-library/svg-5555.svg']);
  const list = (await w.call('GET', '/api/airline-override/YQM')).json.overrides;
  assert.deepEqual(Object.keys(list).sort(), ['PD', 'WS'], 'the boards read both, with no sign-in');
  assert.equal(list.PD.url, R2 + '/media-library/svg-5555.svg');
  assert.equal(list.WS.url, R2 + '/airline-overrides/yqm/ws.png', 'one kept before v24285 (an upload of its own) still reads');
  // refused, with the reason
  for (const [p, body, why] of [
    ['/api/airline-override/YQM/PD', {}, /library_id must name a picture of the library/],
    ['/api/airline-override/YQM/PD', { library_id: 'vid-3333' }, /Not a picture in the library: vid-3333/],
    ['/api/airline-override/YQM/PD', { library_id: 'gone-9999' }, /Not a picture in the library: gone-9999/],
    ['/api/airline-override/YQM/PD', 'svg-5555', /Body must be an object/],
    ['/api/airline-override/YQM/PORTER', { library_id: 'svg-5555' }, /airline must be a two- or three-letter code/]
  ]) await refused(w, 'overrides:YQM', () => w.call('PUT', p, body, admin), why);
  assert.equal((await w.call('PUT', '/api/airline-override/YQM/AC', { library_id: 'svg-5555' }, await w.token('yqm'))).status, 403, 'an Admin only');
  // while it stands for an airline it stays an airline logo: the settings
  // page lists it, with Remove, in the window of an airline logo only
  const before = w.kv.m.get('media-library');
  r = await w.call('PATCH', '/api/media-library/svg-5555', { category: 'airport-logo' }, admin);
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assert.deepEqual(r.json.airlines, [{ airline: 'PD', airport: 'YQM' }]);
  assert.match(r.json.error, /^It is the airline logo of PD at YQM: take that off first$/);
  assert.equal(w.kv.m.get('media-library'), before, 'nothing kept');
  r = await w.call('PATCH', '/api/media-library/svg-5555', { label: 'Porter tail' }, admin);
  assert.equal(r.status, 200, 'its name still changes');
  // taken off: the airline shows its usual logo again
  r = await w.call('DELETE', '/api/airline-override/YQM/PD', undefined, admin);
  assert.equal(r.status, 200);
  assert.deepEqual(Object.keys((await w.call('GET', '/api/airline-override/YQM')).json.overrides), ['WS']);
  // and then it can be something else
  r = await w.call('PATCH', '/api/media-library/svg-5555', { category: 'airport-logo' }, admin);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.item.category, 'airport-logo');
});

test('a stock picture comes in as what it is for; one not known is refused before anything is asked', async () => {
  const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0]), Buffer.alloc(200, 7), Buffer.from([0xff, 0xd9])]);
  const w = await world((kv, env) => { env.VECTEEZY_TOKEN = 'made-up'; env.VECTEEZY_ACCOUNT_ID = 'acct'; });
  const admin = await w.token('admin');
  answers = (url) => {
    if (url === 'https://api.vecteezy.com/v2/acct/resources/123/download') return new Response(JSON.stringify({ url: 'https://stock.test/123.jpg' }), { status: 200 });
    if (url === 'https://stock.test/123.jpg') return new Response(JPEG, { status: 200 });
    return null;
  };
  try {
    asked.length = 0;
    for (const category of ['poster', 7, ['ads']]) {
      await refused(w, 'media-library', () => w.call('POST', '/api/vecteezy/import', { id: '123', label: 'Harbour', category }, admin), /category must be ads, airport-logo, airline-logo or background/);
    }
    assert.deepEqual(asked, [], 'nothing asked of the stock site for a refusal');
    let r = await w.call('POST', '/api/vecteezy/import', { id: '123', label: 'Harbour', category: 'background' }, admin);
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.deepEqual([r.json.item.category, r.json.item.source, r.json.item.label], ['background', 'vecteezy', 'Harbour']);
    // none sent: an ad, as before
    r = await w.call('POST', '/api/vecteezy/import', { id: '123', label: 'Harbour' }, admin);
    assert.equal(r.json.item.category, 'ads');
    assert.ok(asked.every((u) => /^https:\/\/(api\.vecteezy\.com|stock\.test)\//.test(u)), asked.join(' '));
  } finally { answers = null; }
  // the page shows only pictures of the stock site, and its kinds are the ones searched
  const page = settingsLists();
  assert.deepEqual(page.STOCK_KINDS.map((k) => k.value), ['photo', 'png', 'video']);
  assert.match(read('settings-site', 'public', '_headers'), /img-src [^;]*https:\/\/static\.vecteezy\.com;/);
});

// ═══ THE BOARDS ═══════════════════════════════════════════════════════════

const mem = (init) => {
  const s = Object.assign({}, init || {});
  return { getItem: (k) => (k in s ? s[k] : null), setItem: (k, v) => { s[k] = String(v); }, removeItem: (k) => { delete s[k]; }, key: () => null, length: 0, clear() {} };
};
const kept = (id, choices) => ({ oc_screen_choices: JSON.stringify({ id, choices, at: 1 }) });
function host(url, local) {
  const u = new URL(url);
  const win = { location: { hostname: u.hostname, pathname: u.pathname, search: u.search }, localStorage: mem(local), sessionStorage: mem() };
  win.self = win; win.top = win;
  new Function('window', 'sessionStorage', HOST)(win, win.sessionStorage);
  return win.fidsScreenChoices;
}

test('the TV reads the flights of its line, a departures and arrivals TV only; an address that names some wins', () => {
  const at = (url, choices) => host(url, kept('HALL22', choices)).flights();
  assert.deepEqual(at('http://127.0.0.1/fids.html?screen=HALL22', { flights: { terminal: '3' } }), { terminal: '3' });
  assert.deepEqual(at('http://127.0.0.1/fids.html?screen=HALL22', { flights: { airline: 'PD' } }), { airline: 'PD' });
  assert.deepEqual(at('http://127.0.0.1/fids.html?screen=HALL22', { flights: { region: 'dom,trans' } }), { region: 'dom,trans' });
  assert.equal(at('http://127.0.0.1/gids.html?screen=HALL22&gate=4', { flights: { airline: 'PD' } }), null, 'not on a gate screen');
  assert.equal(at('http://127.0.0.1/fids.html?screen=HALL22&airline=AC', { flights: { terminal: '3' } }), null, 'the address wins');
  assert.equal(at('http://127.0.0.1/fids.html?screen=HALL22&term=2', { flights: { terminal: '3' } }), null);
  assert.equal(at('http://127.0.0.1/fids.html?screen=HALL22', { flights: { region: 'abroad' } }), null, 'junk is no choice');
  assert.equal(at('http://127.0.0.1/fids.html?screen=HALL22', { view: 'dep' }), null, 'a line of before v24285');
  // and the board takes it as it takes the address
  const take = CORE.slice(CORE.indexOf('// v24285 - THE FLIGHTS A TV SHOWS'), CORE.indexOf('} catch(e) {}', CORE.indexOf('// v24285 - THE FLIGHTS A TV SHOWS')));
  assert.match(take, /if \(!_pTerm && !_pAir && !_pReg && window\.fidsScreenChoices/);
  assert.match(take, /filterTerminal = _lf\.terminal;[\s\S]*filterAirline = _lf\.airline;[\s\S]*filterRegion = String\(_lf\.region\)\.toUpperCase\(\);/);
});

test('airline scenes on a line are the city photo: they drew a plain dark background at a gate with no flight', () => {
  assert.deepEqual(host('http://127.0.0.1/gids.html?screen=GATE44&gate=4', kept('GATE44', { bg: { mode: 'airline' } })).bg(), { mode: 'photo' });
  assert.deepEqual(host('http://127.0.0.1/gids.html?screen=GATE44&gate=4', kept('GATE44', { bg: { mode: 'photo' } })).bg(), { mode: 'photo' });
  // the server still takes them, from a page of before
  assert.deepEqual(workerList('SCREEN_BG_MODES'), ['photo', 'airline', 'custom']);
  assert.deepEqual(settingsLists().SCREEN_BGS.map((b) => b.value), ['', 'photo', 'custom'], 'the page offers none');
});

test('a gate plays the list for every airline where the airline of its flight has none of its own, and when no flight is there', () => {
  const ctx = { console, String, Array, Object };
  vm.createContext(ctx);
  vm.runInContext('var _mediaAssignCache = null, _mediaLibCache = null;\n' + lift(CORE, '_resolveAssignedItems'), ctx);
  ctx._mediaLibCache = { items: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] };
  const ids = (code, slot) => Array.from(ctx._resolveAssignedItems(code, slot), (x) => x.item.id);
  ctx._mediaAssignCache = { airlines: { AC: { videos: { itemIds: ['a'] }, images: { itemIds: [] } }, PD: { videos: { itemIds: [] }, images: { itemIds: [] } } },
    every: { images: { mode: 'single', itemIds: ['b', 'c'], primaryId: 'c' } } };
  assert.deepEqual([ids('AC', 'videos'), ids('AC', 'images')], [['a'], []], 'an airline with a list of its own plays only it');
  assert.deepEqual([ids('PD', 'videos'), ids('PD', 'images')], [[], ['b', 'c']], 'empty lists are none');
  assert.deepEqual(ids('WS', 'images'), ['b', 'c'], 'an airline with no entry');
  assert.deepEqual(ids('', 'images'), ['b', 'c'], 'no flight at the gate');
  assert.equal(ctx._resolveAssignedItems('WS', 'images')[0].mode, 'single');
  // a record of before v24285: as before
  ctx._mediaAssignCache = { airlines: { AC: { videos: { itemIds: ['a'] } } } };
  assert.deepEqual([ids('AC', 'videos'), ids('WS', 'videos')], [['a'], []]);
});

test('one list of the airports with an air traffic screen: the page, the boards and the server', () => {
  const page = settingsLists();
  const core = vm.runInNewContext('var window = {};\n' + /var _TRAFFIC_AIRPORTS = [^\n]*\n/.exec(CORE)[0] + 'Object.keys(_TRAFFIC_AIRPORTS)');
  assert.deepEqual(Object.keys(page.TRAFFIC_AIRPORTS), Array.from(core));
  assert.deepEqual(Array.from(core), workerList('SCREEN_TRAFFIC_AIRPORTS'));
  // the page offers the kinds of flight and the board kinds the server takes
  assert.deepEqual(page.SCREEN_REGIONS.map((r) => r.value), workerList('SCREEN_FLIGHT_REGIONS'));
  assert.deepEqual(page.SCREEN_BOARDS.map((b) => b.value), workerList('SCREEN_BOARDS'));
  assert.deepEqual(page.SCREEN_FLIGHTS.map((f) => f.value), ['', 'terminal', 'airline', 'region']);
  // and a TV of each kind opens its own page
  const pageOf = vm.runInNewContext(lift(CORE, '_fidsScreenBoardPage') + '\n_fidsScreenBoardPage');
  assert.deepEqual(['fids', 'gids', 'bids', 'checkin', 'traffic'].map(pageOf), ['fids.html', 'gids.html', 'bids.html', 'fids.html', 'traffic.html']);
});

// ═══ THE SETTINGS PAGE ═════════════════════════════════════════════════════

// The browser, the server and the page opener of settings-page.test.js.
const { make, open } = (() => {
  const src = read('tests', 'settings-page.test.js'), end = src.indexOf('// ═══ SAVING');
  assert.ok(end > 0, 'the stand-in browser comes before the first test');
  return new Function('require', '__dirname', src.slice(0, end) + '\nreturn { make, open };')(require, __dirname);
})();
function settingsLists() { return make({}).lists; }

test('the settings page: the airline logos of an airport that could not be read can be read again, and a change that fails out of sight is said', async () => {
  const PICS = make({}).addresses.PICTURES + 'media-library/';
  const ui = await open({ section: 'media', signIn: false, more: (put) => {
    put('media-library', { items: [{ id: 'tail', type: 'image', category: 'airline-logo', source: 'upload', r2Key: 'media-library/tail.png', url: PICS + 'tail.png', sizeBytes: 5000, label: 'Tail', uploadedAt: 1 }] });
  } });
  // Media reads them as it opens (the other logos of the airport): that read fails
  ui.api.breaks((m, p) => (m === 'GET' && p.startsWith('/api/airline-override/') ? { status: 500, error: 'x' } : null));
  await ui.signIn();
  await ui.until(() => ui.has('kind-3'), 'the library');
  assert.ok(!ui.has('other-logos'), 'nothing is listed that was not read');
  ui.choose('kind-3');   // the airline logos
  ui.click('item-tail');
  await ui.until(() => ui.has('stands-again'), 'the read to fail');
  assert.match(ui.text('item-stands-for'), /^Cannot read the airline logos of .+: something went wrong on the server\.Try again$/);
  ui.api.breaks(null);
  ui.click('stands-again');
  await ui.until(() => ui.has('stands-find'), 'the logos read');
  assert.match(ui.text('item-stands-for'), /No airline yet: each shows its usual logo\./);
  // a save that fails after the window closed: said on the line of the library, with what it was
  ui.api.breaks((m, p) => (m === 'PUT' && p.startsWith('/api/airline-override/') ? { status: 500, error: 'x' } : null));
  ui.type('stands-find', 'PD');
  ui.key('Enter', ui.$('stands-find'));
  ui.key('Escape');
  assert.equal(ui.panels(), 0);
  await ui.line('library', /^The logo of /);
  assert.match(ui.text('line-library'), /^The logo of .+ at .+: not saved/i);
  ui.api.breaks(null);
});

test('the settings page: an airline logo at the gates that no window of the library has is listed with Remove, which asks first', async () => {
  const PICS = make({}).addresses.PICTURES;
  const pic = (id, category, label, at) => ({ id, type: 'image', category, source: 'upload', r2Key: 'media-library/' + id + '.png', url: PICS + 'media-library/' + id + '.png', sizeBytes: 5000, label, uploadedAt: at });
  const ui = await open({ section: 'media', more: (put) => {
    put('media-library', { items: [pic('tail', 'airline-logo', 'Tail', 2), pic('sale', 'ads', 'Sale', 1)] });
    put('overrides:YQM', {
      AC: { url: PICS + 'media-library/tail.png', r2Key: null, library_id: 'tail', updatedAt: 1 },                    // in the window of Tail
      PD: { url: PICS + 'airline-overrides/yqm/pd.png', r2Key: 'airline-overrides/yqm/pd.png', updatedAt: 1 },     // uploaded for Porter alone
      WS: { url: PICS + 'media-library/sale.png', r2Key: null, library_id: 'sale', updatedAt: 1 }                     // a picture that is an ad now
    });
  } });
  await ui.until(() => ui.has('other-logos'), 'the other logos of Moncton');
  const words = ui.text('other-logos');
  assert.match(words, /^Other airline logos at Moncton \(YQM\)Shown at the gates instead of the usual logo, and in no window of the library\./);
  assert.match(words, /\(PD\)Not in the library\./);
  assert.match(words, /\(WS\)From the library: "Sale"\./);
  assert.ok(ui.has('other-off-PD') && ui.has('other-off-WS'));
  assert.ok(!ui.has('other-off-AC'), 'the one of Tail is in the window of Tail');
  // Remove asks first; an upload of its own says that its file goes with it
  ui.click('other-off-PD');
  assert.match(ui.text('layers'), /Remove this logo of .*\(PD\)\?.*At the gates of Moncton \(YQM\), .*\(PD\) shows its usual logo again\.Its file is deleted\. It is not in the library, so it cannot be brought back\./);
  ui.click('answer-no');
  assert.deepEqual(ui.api.writes(), [], 'nothing sent on No');
  ui.click('other-off-PD'); ui.click('answer-yes');
  assert.match(await ui.line('library', /shows its usual logo/), /^.*\(PD\) shows its usual logo at the gates of Moncton \(YQM\) again\./);
  assert.deepEqual(ui.api.writes().map((x) => [x.method, x.path]), [['DELETE', '/api/airline-override/YQM/PD']]);
  assert.deepEqual(Object.keys(ui.api.kept('overrides:YQM')).sort(), ['AC', 'WS']);
  assert.ok(!ui.has('other-off-PD'));
  ui.click('other-off-WS');
  assert.doesNotMatch(ui.text('layers'), /Its file is deleted/, 'a picture of the library stays in the library');
  ui.click('answer-yes');
  await ui.until(() => !ui.has('other-logos'), 'nothing left to list');
  assert.deepEqual(Object.keys(ui.api.kept('overrides:YQM')), ['AC']);
  assert.ok(ui.api.kept('media-library').items.some((i) => i.id === 'sale'));

  // an airline logo that stands for an airline stays one until that is removed:
  // the server refuses, the window says why and keeps the airlines in view
  ui.choose('kind-3');   // the airline logos
  ui.click('item-tail');
  ui.choose('item-kind-3');
  await ui.until(() => ui.has('stands-off-AC'), 'Air Canada under it stands for, with another kind picked');
  ui.click('save-item');
  assert.equal(await ui.line('item', /^Not saved/), 'Not saved: at the gates, it stands for Air Canada (AC) at Moncton (YQM). Remove that first. Then it can be something else.');
  assert.equal(ui.api.kept('media-library').items.find((i) => i.id === 'tail').category, 'airline-logo');
  ui.click('stands-off-AC');
  await ui.until(() => !ui.has('stands-off-AC'), 'Air Canada taken off');
  ui.click('save-item');
  await ui.line('item', /^Saved/);
  assert.equal(ui.api.kept('media-library').items.find((i) => i.id === 'tail').category, 'background');
  assert.deepEqual(ui.api.kept('overrides:YQM'), {});
  ui.key('Escape');
  assert.equal(ui.panels(), 0);
});

test('the settings page: an ad in the list for every airline says so, not as one more airline', async () => {
  const PICS = make({}).addresses.PICTURES + 'media-library/';
  const ad = (id, label) => ({ id, type: 'image', category: 'ads', source: 'upload', r2Key: 'media-library/' + id + '.png', url: PICS + id + '.png', sizeBytes: 5000, label, uploadedAt: 1 });
  const ui = await open({ section: 'media', more: (put) => {
    put('media-library', { items: [ad('both', 'Both'), ad('every', 'Every'), ad('one', 'One')] });
    put('media-assignments', { airlines: { AC: { images: { mode: 'rotate', itemIds: ['both', 'one'], primaryId: 'both' } } }, every: { images: { mode: 'rotate', itemIds: ['both', 'every'], primaryId: 'both' } } });
  } });
  const said = async (id) => { ui.click('item-' + id); await ui.until(() => ui.has('item-used'), 'the window of ' + id); const t = ui.text('item-used'); ui.key('Escape'); return t; };
  assert.match(await said('both'), /^Plays on the gate screens of .*\(AC\), and where an airline has no ads of its own\.$/);
  assert.equal(await said('every'), 'Plays where an airline has no ads of its own.');
  assert.match(await said('one'), /^Plays on the gate screens of .*\(AC\)\.$/);
  assert.doesNotMatch(await said('every'), /Every airline/);
});
