// ═══════════════════════════════════════════════════════════════════════════
// v24231 — A TV'S OWN CHOICES, SET ON ITS LINE IN THE SCREENS LIST.
//
// Beside its airport, board and gate, a TV paired through the Screens list
// can have its own languages (one or two, the first the main one), show
// departures only or arrivals only, be turned (upright, turned right,
// turned left), leave a gate screen block out (aircraft, advertisement, map
// and weather), and show one belt on a baggage board.
//
//   the server   (workers/fids-proxy.js) keeps them with the screen, checks
//                every value, and gives them to the TV with its record;
//                who may change them is who may change the screen
//   the TV       (host-airport.js, board-strings.js, fids-core.js,
//                gids-layout.js, the head of each board) follows them from
//                its first frame, over what the browser keeps for the old
//                menu; an address with ?langs=, ?mode= or ?rot= still wins
//   the page     (settings-site/) shows them under each line, in plain
//                words, and saves them with the screen as it is
//
// Everything runs here as written: the real worker over a store in memory,
// the real board files in stubbed windows, the real settings page in a small
// stand-in for a browser. Nothing leaves this process (fetch is refused), and
// passwords and signing secrets are made at run time.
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
const MENU = read('fids-current', 'js', 'menu.js');
const BLOCKS = read('fids-current', 'js', 'gids-layout.js');
const SCREEN_PAGE = read('fids-current', 'screen.html');
const ROTATE = read('fids-current', 'rotate.html');
const PAGE = read('settings-site', 'public', 'settings.js');
const CSS = read('settings-site', 'public', 'settings.css');
const BS = require(path.join(ROOT, 'fids-current', 'js', 'board-strings.js'));
const PASS = crypto.randomBytes(12).toString('hex');

const realFetch = globalThis.fetch;
test.before(() => { globalThis.fetch = async (u) => { throw new Error('no network in this test: ' + String(u).slice(0, 60)); }; });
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
const mem = (init) => {
  const s = Object.assign({}, init || {});
  return { _s: s, getItem: (k) => (k in s ? s[k] : null), setItem: (k, v) => { s[k] = String(v); }, removeItem: (k) => { delete s[k]; } };
};

// ═══ THE SERVER ═══════════════════════════════════════════════════════════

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
const PEOPLE = { admin: ['admin'], yqm: ['operator', ['YQM']], yhz: ['operator', ['YHZ']], bare: ['operator'], wall: ['viewer'] };
const SCREENS = {
  GATE44: { name: 'Gate 4', airport: 'YQM', board: 'gids', gate: '4' },
  HALL22: { name: 'Hall', airport: 'YQM', board: 'fids', gate: '' },
  BAGS22: { name: 'Belts', airport: 'YQM', board: 'bids', gate: '' },
  HFX222: { name: 'Gate 2', airport: 'YHZ', board: 'gids', gate: '2' }
};

async function world() {
  const mod = await import(WORKER_PATH);
  const kv = fakeKv();
  const env = { FIDS_USERS: kv, JWT_SECRET: crypto.randomBytes(24).toString('hex') };
  for (const [n, [role, airports]] of Object.entries(PEOPLE)) kv.m.set('user:' + n, JSON.stringify(account(role, airports)));
  kv.m.set('screens', JSON.stringify({ v: 1, screens: SCREENS }));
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
  const screen = (id) => JSON.parse(kv.m.get('screens')).screens[id];
  return { kv, call, token, screen };
}
const line = (id, extra) => Object.assign({}, SCREENS[id], extra || {});

test('the server keeps a TV\'s own choices, and gives them to the TV with its record', async () => {
  const w = await world();
  const admin = await w.token('admin');
  const choices = { langs: ['de', 'en'], turned: '90', blocks: { aircraft: true, media: true, map: false } };
  const r = await w.call('PUT', '/api/screens/GATE44', line('GATE44', { choices }), admin);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual(w.screen('GATE44').choices, choices);
  assert.deepEqual(r.json.screen.choices, choices, 'the answer carries what was kept');
  // the TV asks without a sign-in, as it always has
  const tv = await w.call('GET', '/api/screens/GATE44');
  assert.equal(tv.status, 200);
  assert.deepEqual(tv.json, { claimed: true, id: 'GATE44', name: 'Gate 4', airport: 'YQM', board: 'gids', gate: '4', belt: '', choices });
  // a departures TV and a baggage TV
  assert.equal((await w.call('PUT', '/api/screens/HALL22', line('HALL22', { choices: { langs: ['de', 'en'], view: 'arr' } }), admin)).status, 200);
  assert.deepEqual((await w.call('GET', '/api/screens/HALL22')).json.choices, { langs: ['de', 'en'], view: 'arr' });
  assert.equal((await w.call('PUT', '/api/screens/BAGS22', line('BAGS22', { belt: '4a', choices: { langs: ['fr'] } }), admin)).status, 200);
  const bags = (await w.call('GET', '/api/screens/BAGS22')).json;
  assert.equal(bags.belt, '4A', 'kept in capitals, as the boards name belts');
  assert.deepEqual(bags.choices, { langs: ['fr'] }, 'one language is a choice too');
  // a TV with none gets an empty set, never a missing one
  assert.deepEqual((await w.call('GET', '/api/screens/HFX222')).json.choices, {});
});

test('each value is checked: anything else is a 400, and nothing is kept', async () => {
  const w = await world();
  const admin = await w.token('admin');
  const bad = [
    ['GATE44', { choices: 'all' }, /choices must be an object/],
    ['GATE44', { choices: ['de'] }, /choices must be an object/],
    ['GATE44', { choices: { font: 'x' } }, /choices can only be/],
    ['GATE44', { choices: { langs: 'de' } }, /one or two languages/],
    ['GATE44', { choices: { langs: ['de', 'en', 'fr'] } }, /one or two languages/],
    ['GATE44', { choices: { langs: ['xx'] } }, /langs can only be/],
    ['GATE44', { choices: { langs: ['DE'] } }, /langs can only be/],
    ['GATE44', { choices: { langs: [7] } }, /langs can only be/],
    ['GATE44', { choices: { langs: ['de', 'de'] } }, /same language twice/],
    ['GATE44', { choices: { view: 'dep' } }, /only a departures and arrivals board has a view/],
    ['HALL22', { choices: { view: 'both' } }, /view must be/],
    ['HALL22', { choices: { turned: 'sideways' } }, /turned must be/],
    ['HALL22', { choices: { turned: 90 } }, /turned must be/],
    ['HALL22', { choices: { blocks: { map: false } } }, /only a gate board has gate blocks/],
    ['GATE44', { choices: { blocks: { aircraft: false, media: false, map: false } } }, /at least one block on/],
    ['GATE44', { choices: { blocks: { map: 'off' } } }, /true or false/],
    ['GATE44', { choices: { blocks: { sky: false } } }, /blocks can only be/],
    ['GATE44', { choices: { blocks: [false] } }, /blocks must be an object/],
    ['GATE44', { belt: '2' }, /only a baggage board has a belt/],
    ['BAGS22', { belt: 'belt two' }, /belt should look like/],
    ['BAGS22', { belt: 5 }, /belt must be text/],
    ['BAGS22', { belt: '<b>' }, /belt should look like/]
  ];
  const before = w.kv.m.get('screens');
  for (const [id, extra, why] of bad) {
    const r = await w.call('PUT', '/api/screens/' + id, line(id, extra), admin);
    assert.equal(r.status, 400, JSON.stringify(extra));
    assert.match(r.json.error, why, JSON.stringify(extra));
    assert.equal(w.kv.m.get('screens'), before, 'nothing kept for ' + JSON.stringify(extra));
  }
  // the server has the same nine languages as the boards, and the page offers them
  const langs = JSON.parse(/const SCREEN_LANGS = (\[[^\]]*\]);/.exec(WORKER)[1]);
  assert.deepEqual(langs, BS.LANGS.slice());
  const page = settingsLists();
  assert.deepEqual(page.SCREEN_LANGS.map((l) => l.value), BS.LANGS.slice());
  assert.deepEqual(page.SCREEN_VIEWS.map((v) => v.value), ['', 'dep', 'arr']);
  assert.deepEqual(page.SCREEN_TURNS.map((v) => v.value), ['up', '90', '270'], 'no turn is the tick box left off');
  assert.deepEqual(page.SCREEN_BLOCKS.map((v) => v.value), ['aircraft', 'media', 'map']);
  assert.deepEqual(JSON.parse(/const SCREEN_TURNS = (\[[^\]]*\]);/.exec(WORKER)[1]), ['up', '90', '270']);
  assert.deepEqual(JSON.parse(/const SCREEN_BLOCKS = (\[[^\]]*\]);/.exec(WORKER)[1]), ['aircraft', 'media', 'map']);
  assert.equal(String(page.BELT), String(/const SCREEN_BELT_RE = (\/[^\n]*\/);/.exec(WORKER)[1]));
});

test('usual values are not kept; null clears; left out keeps (the old menu); a new board keeps what it has', async () => {
  const w = await world();
  const admin = await w.token('admin');
  // the usual: nothing kept at all
  await w.call('PUT', '/api/screens/GATE44', line('GATE44', { choices: { langs: [], view: '', turned: '', blocks: { aircraft: true, media: true, map: true } } }), admin);
  assert.ok(!('choices' in w.screen('GATE44')));
  await w.call('PUT', '/api/screens/HALL22', line('HALL22', { choices: { view: 'rotate' } }), admin);
  assert.ok(!('choices' in w.screen('HALL22')), 'both taking turns is the usual');
  // set, then the old menu's claim body (name, airport, board, gate): kept
  await w.call('PUT', '/api/screens/GATE44', line('GATE44', { choices: { langs: ['ja', 'en'], turned: '270', blocks: { aircraft: true, media: false, map: true } } }), admin);
  assert.equal((await w.call('PUT', '/api/screens/GATE44', { name: 'Gate 4 east', airport: 'YQM', board: 'gids', gate: '5' }, admin)).status, 200);
  assert.deepEqual(w.screen('GATE44').choices, { langs: ['ja', 'en'], turned: '270', blocks: { aircraft: true, media: false, map: true } });
  assert.equal(w.screen('GATE44').gate, '5');
  // given another board: the gate blocks go, the rest stays
  await w.call('PUT', '/api/screens/GATE44', { name: 'Hall east', airport: 'YQM', board: 'fids' }, admin);
  assert.deepEqual(w.screen('GATE44').choices, { langs: ['ja', 'en'], turned: '270' });
  // null clears
  await w.call('PUT', '/api/screens/GATE44', { name: 'Hall east', airport: 'YQM', board: 'fids', choices: null }, admin);
  assert.ok(!('choices' in w.screen('GATE44')));
  // a belt stays with a baggage board only
  await w.call('PUT', '/api/screens/BAGS22', line('BAGS22', { belt: '1-4' }), admin);
  await w.call('PUT', '/api/screens/BAGS22', { name: 'Belts', airport: 'YQM', board: 'bids' }, admin);
  assert.equal(w.screen('BAGS22').belt, '1-4', 'left out, the belt stays');
  await w.call('PUT', '/api/screens/BAGS22', line('BAGS22', { belt: '' }), admin);
  assert.ok(!('belt' in w.screen('BAGS22')), 'empty clears it: the TV picks a belt itself');
  await w.call('PUT', '/api/screens/BAGS22', line('BAGS22', { belt: '2' }), admin);
  await w.call('PUT', '/api/screens/BAGS22', { name: 'Belts', airport: 'YQM', board: 'fids' }, admin);
  assert.ok(!('belt' in w.screen('BAGS22')), 'a departures board has no belt');
});

test('a TV at a Québec airport keeps French: a choice without it is a 400; a line moved there drops languages without it', async () => {
  const w = await world();
  const admin = await w.token('admin');
  // the server knows the same Québec airports as the boards
  const body = /const SCREEN_FR_FIRST = new Set\(\[([^\]]*)\]\);/.exec(WORKER);
  assert.ok(body, 'SCREEN_FR_FIRST is in the worker');
  assert.deepEqual(JSON.parse('[' + body[1].replace(/,\s*$/, '') + ']'), BS.FR_FIRST.slice());
  const before = w.kv.m.get('screens');
  for (const langs of [['en'], ['en', 'es'], ['de']]) {
    const r = await w.call('PUT', '/api/screens/HALL22', { name: 'Hall', airport: 'YUL', board: 'fids', choices: { langs } }, admin);
    assert.equal(r.status, 400, JSON.stringify(langs));
    assert.match(r.json.error, /Québec airport keeps French/);
    assert.equal(w.kv.m.get('screens'), before, 'nothing kept for ' + JSON.stringify(langs));
  }
  // with French it is kept, in the order picked (the boards put French first)
  assert.equal((await w.call('PUT', '/api/screens/HALL22', { name: 'Hall', airport: 'YUL', board: 'fids', choices: { langs: ['en', 'fr'] } }, admin)).status, 200);
  assert.deepEqual(w.screen('HALL22').choices, { langs: ['en', 'fr'] });
  // English only is still fine outside Québec
  assert.equal((await w.call('PUT', '/api/screens/GATE44', line('GATE44', { choices: { langs: ['en'], turned: '90' } }), admin)).status, 200);
  assert.deepEqual(w.screen('GATE44').choices, { langs: ['en'], turned: '90' });
  // that line moved to a Québec airport by the old menu (no choices sent): its languages go, the rest stays
  assert.equal((await w.call('PUT', '/api/screens/GATE44', { name: 'Gate 4', airport: 'YQB', board: 'gids', gate: '4' }, admin)).status, 200);
  assert.deepEqual(w.screen('GATE44').choices, { turned: '90' });
});

test('who may change a TV\'s choices: an Admin, or a Manager of its airport and of the one it moves to; never a User or another Manager', async () => {
  const w = await world();
  const body = line('GATE44', { choices: { turned: 'up' } });
  const expect = { admin: 200, yqm: 200, yhz: 403, bare: 403, wall: 403 };
  for (const [who, status] of Object.entries(expect)) {
    await w.call('PUT', '/api/screens/GATE44', line('GATE44', { choices: null }), await w.token('admin'));
    const before = w.kv.m.get('screens');
    const r = await w.call('PUT', '/api/screens/GATE44', body, await w.token(who));
    assert.equal(r.status, status, who);
    if (status === 200) assert.deepEqual(w.screen('GATE44').choices, { turned: 'up' }, who);
    else assert.equal(w.kv.m.get('screens'), before, who + ' changed nothing');
  }
  assert.equal((await w.call('PUT', '/api/screens/GATE44', body)).status, 401, 'nobody signed in');
  // moved with its choices: a Manager of both airports only
  const move = line('HFX222', { airport: 'YQM', choices: { langs: ['fr', 'en'] } });
  const before = w.kv.m.get('screens');
  assert.equal((await w.call('PUT', '/api/screens/HFX222', move, await w.token('yqm'))).status, 403, 'not a Manager of Halifax');
  assert.equal((await w.call('PUT', '/api/screens/HFX222', move, await w.token('yhz'))).status, 403, 'not a Manager of Moncton');
  assert.equal(w.kv.m.get('screens'), before);
  assert.equal((await w.call('PUT', '/api/screens/HFX222', move, await w.token('admin'))).status, 200);
  assert.deepEqual(w.screen('HFX222').choices, { langs: ['fr', 'en'] });
  // the list still goes to an Admin and a Manager only, with the choices
  const list = await w.call('GET', '/api/screens', undefined, await w.token('yqm'));
  assert.deepEqual(list.json.screens.HFX222.choices, { langs: ['fr', 'en'] });
  assert.equal((await w.call('GET', '/api/screens', undefined, await w.token('wall'))).status, 403, 'a User is sent no list');
});

// ═══ THE TV ═══════════════════════════════════════════════════════════════

/** host-airport.js on a stubbed window: a TV at this address, with this browser storage. */
function tv(url, local, opts) {
  const o = opts || {};
  const u = new URL(url);
  const win = {
    location: { hostname: u.hostname, pathname: u.pathname, search: u.search, hash: u.hash, href: u.href, origin: u.origin, replace() {}, assign() {} },
    navigator: { userAgent: 'Mozilla/5.0 (Linux; Android 12; BRAVIA 4K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36' },
    localStorage: o.storage || mem(local), sessionStorage: mem()
  };
  win.self = win;
  win.top = o.framed ? {} : win;
  new Function('window', 'sessionStorage', HOST)(win, win.sessionStorage);
  return win;
}
const kept = (id, choices) => ({ oc_screen_choices: JSON.stringify({ id, choices, at: 1 }) });
const ALL = { langs: ['de', 'en'], view: 'arr', turned: '90', blocks: { aircraft: true, media: true, map: false } };

test('a paired TV reads its own choices as it starts, and only its own', () => {
  const fids = tv('http://127.0.0.1:8080/fids?ap=YQM&screen=HALL22', kept('HALL22', ALL)).fidsScreenChoices;
  assert.equal(fids.langs(), 'de,en');
  assert.equal(fids.view(), 'arr');
  assert.equal(fids.turned(), '90');
  assert.equal(fids.blocks(), null, 'a departures board has no gate blocks');
  const gids = tv('http://127.0.0.1:8080/gids.html?ap=YQM&screen=HALL22&gate=4', kept('HALL22', ALL)).fidsScreenChoices;
  assert.equal(gids.view(), '', 'a gate board has no view');
  assert.deepEqual(gids.blocks(), { aircraft: true, media: true, map: false });
  assert.equal(gids.turned(), '90');
  // not this TV, not a paired TV, a sub-screen word, or in a frame: nothing
  for (const [url, local, opts] of [
    ['http://127.0.0.1:8080/fids?ap=YQM&screen=BAGS22', kept('HALL22', ALL)],
    ['http://127.0.0.1:8080/fids?ap=YQM', kept('HALL22', ALL)],
    ['http://127.0.0.1:8080/gids?ap=YQM&screen=gate&gate=4', kept('HALL22', ALL)],
    ['http://127.0.0.1:8080/fids?ap=YQM&screen=HALL22', kept('HALL22', ALL), { framed: true }],
    ['http://127.0.0.1:8080/fids?ap=YQM&screen=HALL22', { oc_screen_choices: '{not json' }]
  ]) {
    const c = tv(url, local, opts).fidsScreenChoices;
    assert.deepEqual([c.langs(), c.view(), c.turned(), c.blocks()], ['', '', '', null], url);
  }
  // whatever the browser holds is read as the boards read it
  const junk = tv('http://127.0.0.1:8080/gids?screen=HALL22', kept('HALL22', { langs: ['<b>', 'de', 'fr', 'en'], view: 'x', turned: '45', blocks: { aircraft: false, media: false, map: false }, font: 'x' })).fidsScreenChoices;
  assert.deepEqual(junk.stored(), { langs: ['de', 'fr'] });
});

test('the address still decides on its page: ?langs=, ?mode=, ?rot= and ?orient= win over the list', () => {
  const c = tv('http://127.0.0.1:8080/fids?ap=YQM&screen=HALL22&langs=fr,en&mode=dep&rot=0', kept('HALL22', ALL)).fidsScreenChoices;
  assert.deepEqual([c.langs(), c.view(), c.turned()], ['', '', '']);
  const lang = tv('http://127.0.0.1:8080/fids?screen=HALL22&lang=es', kept('HALL22', ALL)).fidsScreenChoices;
  assert.equal(lang.langs(), '');
  assert.equal(lang.view(), 'arr', 'only what the address says is left to it');
  // the language resolver: address, then the TV, then what this browser saved
  const r = (o) => BS.resolveLangs(Object.assign({ iata: 'YQM', saved: 'fr,en', configured: ['en', 'fr'] }, o));
  assert.deepEqual(r({ search: '?screen=HALL22', screen: 'de,en' }), { langs: ['de', 'en'], source: 'screen' });
  assert.deepEqual(r({ search: '?screen=HALL22&langs=es,en', screen: 'de,en' }), { langs: ['es', 'en'], source: 'url' });
  assert.deepEqual(r({ search: '?screen=HALL22', screen: '' }), { langs: ['fr', 'en'], source: 'saved' });
  assert.deepEqual(r({ search: '', screen: 'xx,<i>' }), { langs: ['fr', 'en'], source: 'saved' }, 'nothing it does not know');
  assert.deepEqual(BS.resolveLangs({ iata: 'YUL', search: '', screen: 'en,fr' }).langs, ['fr', 'en'], 'French first in Québec, as for every other source');
});

test('a paired TV speaks its own languages, over the ones this browser saved', () => {
  // the boot loader, the screen-type restore and the airport apply all hand them to the resolver
  assert.match(lift(read('fids-current', 'js', 'board-strings.js'), 'bootLangs'), /screen: screen,/);
  const apply = CORE.slice(CORE.indexOf('var _screenLangs ='), CORE.indexOf('}).langs;', CORE.indexOf('var _screenLangs =')));
  assert.match(apply, /fidsScreenChoices\.langs\(\)/);
  assert.match(apply, /screen: _screenLangs, saved: _savedSet/);
  // _restoreApLangs, run: the TV's pair replaces what is showing and what was saved
  const box = {
    langs: ['en', 'fr'], langIdx: 1, lang: 'fr', BoardStrings: BS, calls: [],
    document: { getElementById: () => ({ value: 'YQM' }) },
    localStorage: mem({ fids_langs_YQM: 'fr,en' }),
    window: { location: { search: '?ap=YQM&screen=HALL22' }, fidsScreenChoices: { langs: () => 'de,en' } },
    updateLangButtons() { box.calls.push('buttons'); }, updateTicker() { box.calls.push('ticker'); }
  };
  vm.createContext(box);
  vm.runInContext(lift(CORE, '_restoreApLangs') + '\nthis.run = _restoreApLangs;', box);
  box.run();
  assert.deepEqual(box.langs, ['de', 'en']);
  assert.equal(box.lang, 'de');
  assert.deepEqual(box.calls, ['buttons', 'ticker']);
});

test('a departures TV set to arrivals only starts on arrivals; the address still decides', () => {
  const decl = /let viewMode = ([^;]+);/.exec(CORE)[1];
  const mobile = /let mobileMode = ([^;]+);/.exec(CORE)[1];
  const view = (search, choice) => {
    const box = { URLSearchParams, window: { location: { search }, fidsScreenChoices: { view: () => choice } } };
    vm.createContext(box);
    vm.runInContext(lift(CORE, '_fidsUrlView') + lift(CORE, '_fidsScreenView') + '\nthis.v = ' + decl + '; this.m = ' + mobile + ';', box);
    return [box.v, box.m];
  };
  assert.deepEqual(view('?screen=HALL22', 'arr'), ['arr', 'arr']);
  assert.deepEqual(view('?screen=HALL22', 'dep'), ['dep', 'dep']);
  assert.deepEqual(view('?screen=HALL22', ''), ['rotate', 'dep'], 'none: the two take turns');
  assert.deepEqual(view('?screen=HALL22&mode=dep', 'arr'), ['dep', 'dep'], 'the address wins');
});

/** The rotation script in the head of a board, run on a viewport of w x h. */
function head(page, search, turned, w = 1680, h = 1050) {
  const src = read('fids-current', page);
  const at = src.indexOf('PORTRAIT / ROTATED KIOSK MODE');
  assert.ok(at > 0, page + ' turns');
  const start = src.lastIndexOf('<script>', at) + '<script>'.length;
  const code = src.slice(start, src.indexOf('</script>', at));
  const classes = [];
  const win = { innerWidth: w, innerHeight: h, fidsScreenChoices: turned === undefined ? undefined : { turned: () => turned } };
  const document = { documentElement: { classList: { add: (...c) => classes.push(...c) } } };
  new Function('window', 'location', 'document', 'URLSearchParams', code)(win, { search }, document, URLSearchParams);
  return { classes, w: win.innerWidth, h: win.innerHeight };
}

test('a turned TV is laid out turned from its first frame, on the departures, baggage and gate pages', () => {
  for (const page of ['fids.html', 'bids.html', 'gids.html']) {
    assert.deepEqual(head(page, '?screen=HALL22', '90').classes, ['fids-rot90', 'fids-portrait'], page);
    const left = head(page, '?screen=HALL22', '270');
    assert.deepEqual(left.classes, ['fids-rot270', 'fids-portrait'], page);
    assert.deepEqual([left.w, left.h], [1050, 1680], page + ': the layout reads a tall screen');
    assert.deepEqual(head(page, '?screen=HALL22', 'up').classes, ['fids-portrait'], page);
    assert.deepEqual(head(page, '?screen=HALL22&rot=0', '90').classes, [], page + ': rot=0 in the address is Auto');
    assert.deepEqual(head(page, '?screen=HALL22&rot=270', '90').classes, ['fids-rot270', 'fids-portrait'], page + ': the address wins');
    assert.deepEqual(head(page, '?rot=90', undefined).classes, ['fids-rot90', 'fids-portrait'], page + ': ?rot= works as before');
  }
  // the gate page, which had no way to turn: it reads the choice after the
  // helper that holds it, and takes the turned layout of the gate (.g8-wrap)
  const gids = read('fids-current', 'gids.html');
  assert.ok(gids.indexOf('js/host-airport.js') < gids.indexOf('PORTRAIT / ROTATED KIOSK MODE'));
  assert.match(gids, /css\/display-overrides\.css\?v=\d+/);
  assert.match(read('fids-current', 'css', 'display-overrides.css'), /html\.fids-rot90\s+\.g8-wrap,\s+html\.fids-rot270 \.g8-wrap \{\s*width:\s+100vh !important;\s*height: 100vw !important;/);
  // a gate page is never made tall by itself, as before
  assert.deepEqual(head('gids.html', '', undefined, 1050, 1680).classes, []);
  assert.deepEqual(head('fids.html', '', undefined, 1050, 1680).classes, ['fids-portrait'], 'the departures page still is');
});

/** The gate page head on a wide 1680 x 1050 panel, turned by `search`, with
 *  boxes, stylesheets and media checks it can read back. */
function turnedGate(search) {
  const src = read('fids-current', 'gids.html');
  const at = src.indexOf('PORTRAIT / ROTATED KIOSK MODE');
  const code = src.slice(src.lastIndexOf('<script>', at) + '<script>'.length, src.indexOf('</script>', at));
  const shown = { left: 1630, right: 1680, top: 0, bottom: 100 };
  class Element { getBoundingClientRect() { return shown; } getClientRects() { return [shown, shown]; } }
  class Range { getBoundingClientRect() { return shown; } }
  const rule = (selectorText, cssText) => ({ selectorText, style: { cssText } });
  const media = (mediaText, rules) => ({ media: { mediaText }, cssRules: rules });
  const sheet = {
    cssRules: [
      rule('.g8-wrap .g8-r1-right .g8-bilbl', 'font-size: clamp(34px, min(5.4vh, 3.05vw), 62px) !important;'),
      rule('#gateView, #baggageView', 'display: none; height: 100vh; min-height: 0.5svh;'),
      rule('html.fids-rot90 body, html.fids-rot270 body', 'width: 100vh !important; height: 100vw !important;'),
      rule('.g8-plain', 'color: red;'),
      media('(max-width: 1200px)', [rule('.g8-r1', 'padding: 0 2vw;')]),
      media('(max-width: 700px), (orientation: portrait)', []),
      media('(max-aspect-ratio: 1/1)', [])
    ]
  };
  const foreign = { get cssRules() { throw new Error('SecurityError'); } };
  const on = {};
  const asked = [];
  const classes = [];
  const win = {
    innerWidth: 1680, innerHeight: 1050, fidsScreenChoices: undefined, Element, Range,
    addEventListener: (type, fn) => { on['win:' + type] = fn; },
    dispatchEvent: (e) => { asked.push('event:' + e.type); },
    matchMedia: (q) => { asked.push(q); return { matches: false }; }
  };
  const document = {
    documentElement: { classList: { add: (...c) => classes.push(...c) } },
    head: {},
    styleSheets: [sheet, foreign],
    addEventListener: (type, fn) => { on['doc:' + type] = fn; }
  };
  new Function('window', 'location', 'document', 'URLSearchParams', 'Element', 'Range', 'DOMRect', 'MutationObserver', 'Event', code)(
    win, { search }, document, URLSearchParams, Element, Range, undefined, undefined, Event);
  return { classes, win, sheet, on, asked, box: new Element(), range: new Range() };
}

test('a turned gate reads its boxes, stylesheets and media checks as on a tall screen', () => {
  // turned right: what shows at the top right of the wide panel is the top
  // left of the tall page
  const right = turnedGate('?rot=90');
  assert.deepEqual(right.classes, ['fids-rot90', 'fids-portrait']);
  const r = right.box.getBoundingClientRect();
  assert.deepEqual([r.left, r.top, r.width, r.height, r.right, r.bottom], [0, 0, 100, 50, 100, 50]);
  const rs = right.box.getClientRects();
  assert.equal(rs.length, 2);
  assert.deepEqual([rs[1].left, rs[1].top, rs[1].width, rs[1].height], [0, 0, 100, 50]);
  assert.deepEqual([right.range.getBoundingClientRect().width, right.range.getBoundingClientRect().height], [100, 50]);
  // turned left: the bottom left of the wide panel is the top left of the page
  const left = turnedGate('?rot=270');
  const l = left.box.getBoundingClientRect();
  assert.deepEqual([l.left, l.top, l.width, l.height], [1050 - 100, 1630, 100, 50], 'a box at the right of the panel lies low on the page');

  // the stylesheets, once the page has them: vw and vh trade places, and so
  // do width and height in the media rules; the rules for the turn stay
  const { sheet, on, asked, win } = right;
  on['doc:DOMContentLoaded']();
  const css = sheet.cssRules.map((x) => x.style ? x.style.cssText : x.media.mediaText);
  assert.deepEqual(css, [
    'font-size: clamp(34px, min(5.4vw, 3.05vh), 62px) !important;',
    'display: none; height: 100vw; min-height: 0.5svw;',
    'width: 100vh !important; height: 100vw !important;',
    'color: red;',
    '(max-height: 1200px)',
    '(max-height: 700px), (orientation: landscape)',
    '(min-aspect-ratio: 1/1)'
  ]);
  assert.equal(sheet.cssRules[4].cssRules[0].style.cssText, 'padding: 0 2vh;', 'inside a media rule too');
  assert.deepEqual(asked, ['event:resize'], 'the gate fits its words again');
  // once only: a second pass (the page load) leaves them as they are
  on['win:load']();
  assert.equal(sheet.cssRules[0].style.cssText, 'font-size: clamp(34px, min(5.4vw, 3.05vh), 62px) !important;');
  assert.deepEqual(asked, ['event:resize'], 'nothing new to read: no second fit');
  win.matchMedia('(max-width: 700px)');
  assert.equal(asked[1], '(max-height: 700px)', 'a media check from a script reads the same way');

  // a gate that is not turned by the page is left as the browser has it
  for (const search of ['?rot=0', '?orient=portrait', '']) {
    const up = turnedGate(search);
    assert.deepEqual(up.box.getBoundingClientRect(), { left: 1630, right: 1680, top: 0, bottom: 100 }, search);
    assert.equal(up.on['doc:DOMContentLoaded'], undefined, search);
    up.win.matchMedia('(max-width: 700px)');
    assert.deepEqual(up.asked, ['(max-width: 700px)'], search);
  }
  // the turned gate view takes the long side, with the feed strip or without
  const over = read('fids-current', 'css', 'display-overrides.css');
  assert.match(over, /html\.fids-rot90 #gateView, html\.fids-rot270 #gateView,\s*html\.fids-rot90 #baggageView, html\.fids-rot270 #baggageView \{\s*height: 100vw !important;/);
  assert.match(over, /html\.fids-rot270 body\.fids-feed-notice-fixed-on #baggageView \{\s*height: calc\(100vw - var\(--ffn-h, 46px\)\) !important;/);
});

/** gids-layout.js on a stubbed window. */
function blocks(choice, keptHere) {
  const win = {
    fidsScreenChoices: { blocks: () => choice },
    fidsDeviceValue: () => keptHere || null, fidsCanEdit: () => true, fidsDeviceMark() {},
    saved: null
  };
  const localStorage = { setItem: (k, v) => { win.saved = v; }, removeItem() {} };
  new Function('window', 'localStorage', BLOCKS)(win, localStorage);
  return win;
}

test('a gate TV leaves out the blocks its line leaves out, in the order this browser keeps', () => {
  const parts = { aircraft: 'A', media: 'M', map: 'P' };
  assert.equal(blocks(null).GIDSBlocks.assemble(parts), 'AMP');
  const off = blocks({ aircraft: true, media: true, map: false });
  assert.equal(off.GIDSBlocks.assemble(parts), 'AM');
  assert.equal(off.GIDSBlocks.fromScreen(), true);
  const order = JSON.stringify({ order: ['map', 'media', 'aircraft'], enabled: { aircraft: true, media: false, map: true } });
  assert.equal(blocks(null, order).GIDSBlocks.assemble(parts), 'PA', 'the old menu, as before');
  assert.equal(blocks({ aircraft: true, media: true, map: false }, order).GIDSBlocks.assemble(parts), 'MA', 'the line over the old menu, its order kept');
  assert.equal(blocks({ aircraft: false, media: false, map: false }).GIDSBlocks.assemble(parts), 'AMP', 'never an empty gate');
  // a save from the old menu keeps what this browser had, not the line's
  const w = blocks({ aircraft: false, media: true, map: true }, order);
  w.GIDSBlocks.set({ order: ['aircraft', 'media', 'map'] });
  assert.deepEqual(JSON.parse(w.saved).enabled, { aircraft: true, media: false, map: true });
  // and the old menu says where they are set, with its tick boxes switched off
  const from = MENU.indexOf('(function _cuGidsBlocksUI()');
  const ui = MENU.slice(from, MENU.indexOf('\n})();', from));
  assert.match(ui, /fromScreen\(\)[\s\S]*its gate blocks are set on its line there[\s\S]*listed \? ' disabled' : ''/);
  assert.match(ui, /cuToggleGidsBlock = function \(name\) \{\s*if \(!window\.GIDSBlocks\) return;\s*if \(typeof window\.GIDSBlocks\.fromScreen === 'function' && window\.GIDSBlocks\.fromScreen\(\)\) return;/);
});

/** _fidsScreenChoicesTake, run with the real helper of a TV that started with `start`. */
function taker(url, start, opts) {
  const o = opts || {};
  const storage = o.storage || mem(kept('HALL22', start));
  const win = tv(url, null, { storage });
  const box = {
    FIDS_SCREEN_CHOICE_STARTS: 3, FIDS_SCREEN_CHOICE_WINDOW_MS: 600000,
    sessionStorage: mem(), console: { info() {} }, JSON, Date, Array,
    reloads: 0, window: win
  };
  win.location.reload = () => { box.reloads++; };
  vm.createContext(box);
  vm.runInContext(lift(CORE, '_fidsScreenChoicesTake') + '\nthis.take = _fidsScreenChoicesTake;', box);
  return { box, win, storage };
}

test('a TV takes new choices within its usual check, and starts again with them', () => {
  const t = taker('http://127.0.0.1:8080/fids?ap=YQM&screen=HALL22', { langs: ['en', 'fr'] });
  assert.equal(t.box.take({ claimed: true, choices: { langs: ['en', 'fr'] } }), false, 'the same: nothing happens');
  assert.equal(t.box.reloads, 0);
  assert.equal(t.box.take({ claimed: true, choices: { langs: ['de', 'en'], view: 'arr' } }), true);
  assert.equal(t.box.reloads, 1, 'it starts again');
  assert.deepEqual(JSON.parse(t.storage._s.oc_screen_choices).choices, { langs: ['de', 'en'], view: 'arr' }, 'with them kept for the start');
  // three starts in ten minutes at most: a line changed again and again never spins a TV
  t.box.take({ claimed: true, choices: { turned: '90' } });
  t.box.take({ claimed: true, choices: { turned: '270' } });
  t.box.take({ claimed: true, choices: { turned: 'up' } });
  assert.equal(t.box.reloads, 3);
  assert.deepEqual(JSON.parse(t.storage._s.oc_screen_choices).choices, { turned: 'up' }, 'kept for the next start all the same');
  // the address decides: a change it overrules starts nothing
  const pinned = taker('http://127.0.0.1:8080/fids?ap=YQM&screen=HALL22&langs=en,fr&mode=dep', { langs: ['en', 'fr'] });
  assert.equal(pinned.box.take({ claimed: true, choices: { langs: ['ja', 'en'], view: 'arr' } }), false);
  assert.equal(pinned.box.reloads, 0);
  // a choice its board does not have starts nothing either
  const gate = taker('http://127.0.0.1:8080/fids?screen=HALL22', {});
  assert.equal(gate.box.take({ claimed: true, choices: { blocks: { aircraft: true, media: true, map: false } } }), false);
  // choices this browser cannot keep: no start (it would start with the old ones)
  const full = { getItem: () => null, setItem: () => { throw new Error('full'); }, removeItem() {} };
  const stuck = taker('http://127.0.0.1:8080/fids?screen=HALL22', {}, { storage: full });
  assert.equal(stuck.box.take({ claimed: true, choices: { langs: ['de', 'en'] } }), false);
  assert.equal(stuck.box.reloads, 0);
  // the record from the server is read as it comes: none taken away is none
  const cleared = taker('http://127.0.0.1:8080/fids?screen=HALL22', { turned: '90' });
  assert.equal(cleared.box.take({ claimed: true, id: 'HALL22' }), true, 'a line with its choices removed');
  // when: the 30-second check, and once as the board starts (never a move then)
  const follow = lift(CORE, '_fidsScreenFollow');
  assert.match(follow, /if \(to\) \{[^}]*_fidsScreenChoicesKeep\(doc\);\s*window\.location\.replace\(to\);\s*return;\s*\}\s*_fidsScreenChoicesTake\(doc\);/);
  assert.match(CORE, /setInterval\(_fidsScreenFollow, FIDS_SCREEN_FOLLOW_MS\);[\s\S]{0,400}setTimeout\(_fidsScreenChoicesBoot, 4000\);/);
  assert.doesNotMatch(lift(CORE, '_fidsScreenChoicesBoot'), /location\.replace|_fidsScreenDrift/, 'the start check never moves a TV');
});

test('the belt of a baggage TV rides in its address, from the pairing page, the board and the tour', () => {
  const box = { URLSearchParams, window: { location: { pathname: '/bids.html', search: '?ap=YQM&screen=BAGS22&belt=2' } } };
  vm.createContext(box);
  vm.runInContext(lift(CORE, '_fidsScreenBoardPage') + lift(CORE, '_fidsScreenDrift') + '\nthis.drift = _fidsScreenDrift;', box);
  const doc = { claimed: true, airport: 'YQM', board: 'bids', gate: '', belt: '2' };
  assert.equal(box.drift(doc, 'BAGS22'), '', 'the same belt: it stays');
  assert.equal(box.drift({ ...doc, belt: '3' }, 'BAGS22'), '/bids.html?ap=YQM&screen=BAGS22&belt=3');
  // a line with no belt leaves the belt the address names: before the list
  // had a belt, that address was the only lasting way to hold one
  assert.equal(box.drift({ ...doc, belt: '' }, 'BAGS22'), '', 'no belt on the line: the belt in the address stays');
  box.window.location.search = '?ap=YQM&screen=BAGS22';
  assert.equal(box.drift({ ...doc, belt: '' }, 'BAGS22'), '', 'no belt anywhere: the TV picks');
  assert.equal(box.drift(doc, 'BAGS22'), '/bids.html?ap=YQM&screen=BAGS22&belt=2', 'a belt on the line is taken');
  // a gate board used for one belt: the list never gives a gate board a belt, so it stays
  box.window.location.pathname = '/gids.html';
  box.window.location.search = '?ap=YQM&screen=GATE44&gate=4&belt=3';
  const gateDoc = { claimed: true, airport: 'YQM', board: 'gids', gate: '4', belt: '' };
  assert.equal(box.drift(gateDoc, 'GATE44'), '', 'a gate board keeps the belt its address names');
  assert.equal(box.drift({ ...gateDoc, belt: '9' }, 'GATE44'), '', 'even when a belt rides on a gate line');
  assert.equal(box.drift({ ...gateDoc, gate: '5' }, 'GATE44'), '/gids.html?ap=YQM&screen=GATE44&gate=5', 'a new gate still moves it');
  // the pairing page hands over with it, and keeps the choices for the first frame
  const pair = { ID: 'BAGS22', localStorage: mem(), JSON, Date, Array };
  vm.createContext(pair);
  vm.runInContext(lift(SCREEN_PAGE, 'boardUrl') + lift(SCREEN_PAGE, 'keepChoices') + '\nthis.url = boardUrl; this.keep = keepChoices;', pair);
  assert.equal(pair.url({ board: 'bids', airport: 'YQM', belt: '1-4' }), '/bids.html?ap=YQM&screen=BAGS22&belt=1-4');
  assert.equal(pair.url({ board: 'gids', airport: 'YQM', gate: '4', belt: '9' }), '/gids.html?ap=YQM&screen=BAGS22&gate=4');
  pair.keep({ choices: { langs: ['de', 'en'], turned: '90' } });
  const board = tv('http://127.0.0.1:8080/bids?ap=YQM&screen=BAGS22&belt=1-4', null, { storage: pair.localStorage }).fidsScreenChoices;
  assert.deepEqual([board.langs(), board.turned()], ['de,en', '90'], 'the board reads what the pairing page kept');
  assert.match(ROTATE, /if \(doc\.belt && doc\.board === 'bids'\) u \+= '&belt=' \+ encodeURIComponent\(doc\.belt\);/);
  // the pairing page still writes nothing to the server
  assert.doesNotMatch(SCREEN_PAGE, /method:\s*['"](POST|PUT|DELETE|PATCH)['"]/i);
});

test('a move to another board, gate or belt keeps the new choices first, so the next page starts with them', async () => {
  const run = async (url, doc) => {
    const storage = mem(kept('GATE44', { turned: '90' }));
    const win = tv(url, null, { storage });
    const seen = { to: '', keptThen: null, reloads: 0 };
    win.location.replace = (u) => { seen.to = u; seen.keptThen = JSON.parse(storage.getItem('oc_screen_choices')); };
    win.location.reload = () => { seen.reloads++; };
    const box = {
      window: win, URLSearchParams, JSON, Date, Array, console: { info() {} }, sessionStorage: mem(),
      FIDS_API_BASE: 'https://api.invalid', FIDS_SCREEN_CHOICE_STARTS: 3, FIDS_SCREEN_CHOICE_WINDOW_MS: 600000,
      fetch: async () => ({ ok: true, json: async () => doc })
    };
    vm.createContext(box);
    vm.runInContext(['_fidsScreenId', '_fidsScreenBoardPage', '_fidsScreenDrift', '_fidsScreenChoicesKeep', '_fidsScreenChoicesTake', '_fidsScreenFollow']
      .map((n) => lift(CORE, n)).join('\n') + '\nthis.follow = _fidsScreenFollow;', box);
    box.follow();
    for (let i = 0; i < 20 && !seen.to && !seen.reloads; i++) await new Promise((r) => setImmediate(r));
    return seen;
  };
  // a new gate with a new turn: the turn is kept before the move
  const choices = { turned: '270', blocks: { aircraft: true, media: true, map: false } };
  const g = await run('http://127.0.0.1:8080/gids?ap=YQM&screen=GATE44&gate=4', { claimed: true, airport: 'YQM', board: 'gids', gate: '5', choices });
  assert.equal(g.to, '/gids.html?ap=YQM&screen=GATE44&gate=5');
  assert.deepEqual([g.keptThen.id, g.keptThen.choices], ['GATE44', choices], 'kept before the move');
  assert.equal(g.reloads, 0, 'a move, not a start again on the old page');
  // a new board with the choices taken off its line: the old ones go too
  const b = await run('http://127.0.0.1:8080/gids?ap=YQM&screen=GATE44&gate=4', { claimed: true, airport: 'YQM', board: 'fids', gate: '' });
  assert.equal(b.to, '/fids.html?ap=YQM&screen=GATE44');
  assert.deepEqual(b.keptThen.choices, {}, 'none on the line is none kept');
  // and the tour, taking a TV back to its board once its airport is undocked
  const home = lift(ROTATE, 'checkHome');
  const store = mem(kept('BAGS22', { turned: '90' }));
  const back = { to: '', keptThen: null };
  const rot = {
    _homeScreen: 'BAGS22', SCREENS_URL: 'https://api.invalid/api/screens/', DOCK_URL: 'https://api.invalid/api/dry-dock',
    localStorage: store, JSON, Date, Array, Promise, console: { log() {} },
    location: { replace: (u) => { back.to = u; back.keptThen = JSON.parse(store.getItem('oc_screen_choices')); } },
    fetch: async (u) => ({ ok: true, json: async () => (u.indexOf('/api/screens/') !== -1
      ? { claimed: true, airport: 'YQM', board: 'bids', gate: '', belt: '3', choices: { langs: ['de', 'en'] } }
      : { docked: [], auto: [] }) })
  };
  rot.window = { self: rot, top: rot };
  vm.createContext(rot);
  vm.runInContext(home + '\nthis.home = checkHome;', rot);
  rot.home();
  for (let i = 0; i < 20 && !back.to; i++) await new Promise((r) => setImmediate(r));
  assert.equal(back.to, '/bids.html?ap=YQM&screen=BAGS22&belt=3');
  assert.deepEqual([back.keptThen.id, back.keptThen.choices], ['BAGS22', { langs: ['de', 'en'] }], 'kept before the board opens');
});

test('Copy Screen URL carries the languages, the view, the gate or belt and a turned screen; never a TV code', () => {
  const copy = (o) => {
    const box = {
      URL, URLSearchParams,
      window: { location: { href: o.href }, __ocFromHost: o.host || '', localStorage: mem(o.saved ? { fids_langs_YQM: o.saved } : {}),
        fidsScreenChoices: { turned: () => o.turned || '', langs: () => o.listLangs || '', stored: () => ({}) } },
      document: { getElementById: () => ({ value: 'YQM' }), body: { getAttribute: () => o.page } },
      filterTerminal: '', filterAirline: '', filterRegion: '',
      langs: o.langs, viewMode: o.view || 'rotate', screenType: o.type || 'main', subScreenVal: o.sub || '', BIDS_UNASSIGNED: '—'
    };
    vm.createContext(box);
    vm.runInContext(lift(MENU, '_menuScreenUrl') + lift(MENU, '_menuListedTurn') + lift(MENU, '_menuCopyAddress') +
      '\nthis.copy = function () { return _menuCopyAddress().toString(); }; this.bar = function () { return _menuScreenUrl().toString(); };', box);
    return box;
  };
  const g = copy({ href: 'https://yqm.orionconnected.com/gids?screen=GATE44', host: 'YQM', page: 'gids', langs: ['de', 'en'], listLangs: 'de,en', type: 'gate', sub: '4', turned: '90' });
  const gu = new URL(g.copy());
  assert.equal(gu.searchParams.get('langs'), 'de,en');
  assert.equal(gu.searchParams.get('gate'), '4');
  assert.equal(gu.searchParams.get('rot'), '90');
  assert.equal(gu.searchParams.get('screen'), null, 'the code of a TV in the list stays with that TV');
  assert.equal(new URL(g.bar()).searchParams.get('langs'), null, 'the address of the page itself is not held to them');
  const f = new URL(copy({ href: 'https://yqm.orionconnected.com/fids?mode=live', host: 'YQM', page: 'fids', langs: ['fr', 'en'], saved: 'fr,en', view: 'arr' }).copy());
  assert.equal(f.searchParams.get('mode'), 'arr');
  assert.equal(f.searchParams.get('langs'), 'fr,en', 'languages picked in this browser');
  const plain = new URL(copy({ href: 'https://yqm.orionconnected.com/fids?mode=live', host: 'YQM', page: 'fids', langs: ['en', 'fr'] }).copy());
  assert.equal(plain.searchParams.get('mode'), 'live', 'both taking turns: the mode stays as it was');
  assert.equal(plain.searchParams.get('langs'), null, 'the languages of the airport: left out, so the kiosk follows the airport');
  const typed = new URL(copy({ href: 'https://yqm.orionconnected.com/fids?lang=fr', host: 'YQM', page: 'fids', langs: ['fr', 'en'] }).copy());
  assert.equal(typed.searchParams.get('langs'), 'fr,en', 'languages the address names');
  assert.equal(typed.searchParams.get('lang'), null, 'in one spelling');
  const b = new URL(copy({ href: 'https://yqm.orionconnected.com/bids?carousel=1', host: 'YQM', page: 'bids', langs: ['en', 'fr'], type: 'baggage', sub: '3', turned: 'up' }).copy());
  assert.equal(b.searchParams.get('belt'), '3');
  assert.equal(b.searchParams.get('carousel'), null);
  assert.equal(b.searchParams.get('orient'), 'portrait');
  assert.equal(b.searchParams.get('langs'), null, 'no languages were chosen for it');
  assert.match(lift(MENU, 'menuCopyScreenUrl'), /var url = _menuCopyAddress\(\)\.toString\(\);/);
});

// ═══ THE SETTINGS PAGE ════════════════════════════════════════════════════
// The page itself in a small stand-in for a browser (as in
// settings-page.test.js), against the real server over a store in memory.

function settingsLists() {
  const module = { exports: {} };
  new Function('window', 'module', PAGE)({}, module);
  return module.exports.lists;
}
class Node {
  constructor(doc, tag) { this.ownerDocument = doc; this.tagName = tag; this.childNodes = []; this.parentNode = null; }
  get firstChild() { return this.childNodes[0] || null; }
  appendChild(n) { if (n.parentNode) n.parentNode.removeChild(n); n.parentNode = this; this.childNodes.push(n); return n; }
  removeChild(n) { const i = this.childNodes.indexOf(n); this.childNodes.splice(i, 1); n.parentNode = null; return n; }
  contains(n) { for (let x = n; x; x = x.parentNode) if (x === this) return true; return false; }
  get textContent() { return this.childNodes.map((c) => c.textContent).join(''); }
  set textContent(v) { this.childNodes.slice().forEach((c) => this.removeChild(c)); if (v !== '') this.appendChild(this.ownerDocument.createTextNode(v)); }
}
class Text extends Node {
  constructor(doc, text) { super(doc, '#text'); this.data = text; }
  get textContent() { return this.data; }
  set textContent(v) { this.data = String(v); }
}
class Element extends Node {
  constructor(doc, tag) {
    super(doc, String(tag).toLowerCase());
    this.attributes = new Map(); this.listeners = {}; this.hidden = false; this.disabled = false; this.checked = false;
    this.style = { set: {}, setProperty: (k, v) => { this.style.set[k] = v; } };
    this.classList = { toggle: () => {} };
    this._value = '';
  }
  get id() { return this.attributes.get('id') || ''; }
  get className() { return this.attributes.get('class') || ''; }
  set className(v) { this.attributes.set('class', String(v)); }
  get value() { return this._value; }
  set value(v) { this._value = String(v); }
  setAttribute(k, v) { this.attributes.set(k, String(v)); }
  getAttribute(k) { return this.attributes.has(k) ? this.attributes.get(k) : null; }
  removeAttribute(k) { this.attributes.delete(k); }
  addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); }
  focus() { this.ownerDocument.activeElement = this; }
  scrollIntoView() {}
  set innerHTML(v) { throw new Error('innerHTML was used: ' + v); }
}
function* walk(n) { yield n; for (const c of n.childNodes) yield* walk(c); }
function send(node, type, extra = {}) {
  const e = { type, target: node, defaultPrevented: false, stopped: false, preventDefault() { e.defaultPrevented = true; }, stopPropagation() { e.stopped = true; }, ...extra };
  for (let n = node; n; n = n.parentNode) {
    for (const f of (n.listeners && n.listeners[type]) || []) f(e);
    if (e.stopped) break;
  }
  return e;
}
const NASTY = '<img src=x onerror=alert(1)>';

async function settings(who, list) {
  const password = crypto.randomBytes(9).toString('hex');
  const { default: worker } = await import(WORKER_PATH);
  const module = { exports: {} };
  new Function('window', 'module', PAGE)({}, module);
  const API = module.exports.addresses.API;
  const kv = fakeKv();
  const person = (role, airports) => {
    const salt = crypto.randomBytes(16);
    const r = { password: { alg: 'pbkdf2-sha256', salt: salt.toString('base64'), iterations: 1000, hash: crypto.pbkdf2Sync(password, salt, 1000, 32, 'sha256').toString('base64') }, role, displayName: role, createdAt: '2026-01-01T00:00:00.000Z' };
    if (airports) r.airports = airports;
    return JSON.stringify(r);
  };
  kv.m.set('user:admin', person('admin'));
  kv.m.set('user:yqm.manager', person('operator', ['YQM']));
  kv.m.set('user:lobby', person('viewer'));
  kv.m.set('airport:YQM', JSON.stringify({ displayName: 'Moncton' }));
  kv.m.set('dry-dock', JSON.stringify({ v: 1, docked: [] }));
  kv.m.set('screens', JSON.stringify({ v: 1, screens: {
    GATE44: { name: NASTY, airport: 'YQM', board: 'gids', gate: '4' },
    HALL22: { name: 'Hall', airport: 'YQM', board: 'fids', gate: '', choices: { langs: ['fr', 'en'] } },
    BAGS22: { name: 'Belts', airport: 'YQM', board: 'bids', gate: '' },
    HFX222: { name: 'Halifax gate 2', airport: 'YHZ', board: 'gids', gate: '2', choices: { turned: '90' } }
  } }));
  const env = { FIDS_USERS: kv, FIDS_LIVE_FLIGHTS: fakeKv(), CITY_BG_CACHE: fakeKv(), JWT_SECRET: crypto.randomBytes(24).toString('hex') };
  const sent = [];
  const fetch = async (url, o = {}) => {
    assert.ok(url.startsWith(API + '/'), 'a request to another address: ' + url);
    const p = url.slice(API.length), method = o.method || 'GET';
    sent.push({ method, path: p, body: typeof o.body === 'string' ? JSON.parse(o.body) : o.body });
    if (list && method === 'GET' && p === '/api/screens') return new Response(JSON.stringify(list), { status: 200 });
    return worker.fetch(new Request(url, { method, headers: o.headers, body: method === 'GET' ? undefined : o.body }), env, { waitUntil() {}, passThroughOnException() {} });
  };
  // the browser
  const doc = new Node(null, '#document');
  doc.ownerDocument = doc; doc.listeners = {}; doc.hidden = false; doc.title = '';
  doc.addEventListener = (t, f) => { (doc.listeners[t] = doc.listeners[t] || []).push(f); };
  doc.createElement = (t) => new Element(doc, t);
  doc.createElementNS = (ns, t) => new Element(doc, t);
  doc.createTextNode = (t) => new Text(doc, String(t));
  doc.getElementById = (id) => { for (const n of walk(doc)) if (n instanceof Element && n.id === id) return n; return null; };
  const body = doc.createElement('body'); doc.body = body; doc.activeElement = body; doc.appendChild(body);
  for (const id of ['signin', 'app', 'layers', 'announcer']) { const d = doc.createElement('div'); d.setAttribute('id', id); body.appendChild(d); }
  const store = new Map();
  const steps = [{ state: null, hash: '#screens' }]; let at = 0;
  const win = {
    document: doc, setTimeout, clearTimeout, atob, scrollTo() {}, crypto: globalThis.crypto,
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); } },
    get location() { return { hash: steps[at].hash }; },
    history: { get state() { return steps[at].state; }, pushState(s) { steps.splice(at + 1); steps.push({ state: s, hash: steps[at].hash }); at++; }, replaceState(s, t, url) { steps[at] = { state: s, hash: url || steps[at].hash }; }, back() {} },
    addEventListener() {}, fetch
  };
  const pm = { exports: {} };
  new Function('window', 'module', PAGE)(win, pm);
  const page = pm.exports;
  page.tuning.writeGapMs = 0; page.tuning.againMs = 0;
  page.start();
  const $ = (id) => { const n = doc.getElementById(id); assert.ok(n, 'nothing on the page is called #' + id); return n; };
  const ui = {
    $, sent, kv,
    has: (id) => !!doc.getElementById(id),
    text: (id) => $(id).textContent,
    words: () => $('main').textContent,
    until: async (f, what) => { for (let i = 0; i < 300; i++) { if (f()) return; await new Promise((r) => setTimeout(r, 10)); } assert.fail('waited too long for ' + what); },
    click: (id) => { const n = $(id); assert.ok(!n.disabled, '#' + id + ' is switched off'); return send(n, 'click'); },
    choose: (id) => { const n = $(id); assert.ok(!n.disabled, '#' + id + ' is switched off'); n.checked = true; return send(n, 'change'); },
    pick: (id, value) => { const n = $(id); assert.ok(!n.disabled, '#' + id + ' is switched off'); n.value = value; return send(n, 'change'); },
    tick: (id, on) => { const n = $(id); assert.ok(!n.disabled, '#' + id + ' is switched off'); n.checked = on; return send(n, 'change'); },
    type: (id, text) => { const n = $(id); n.value = text; return send(n, 'input'); },
    line: async (id, start) => { await ui.until(() => ui.has('line-' + id) && start.test(ui.text('line-' + id)), 'line ' + id + ' to read ' + start); return ui.text('line-' + id); },
    writes: () => sent.filter((s) => s.method !== 'GET' && s.path !== '/auth/login'),
    screen: (id) => JSON.parse(kv.m.get('screens')).screens[id]
  };
  ui.type('signin-name', who); ui.type('signin-pass', password);
  send($('signin-go').parentNode, 'submit');
  await new Promise((r) => setTimeout(r, 60));
  await ui.until(() => ui.has('main') && !/Reading /.test(ui.words()), 'the section to load');
  return ui;
}

// v24285 — ONE WINDOW FOR A TV: Change opens its name, kind, gate or belt and
// every choice of its own, with one Save. Cancel, the X and Esc ask before
// picks not saved are thrown away.
test('Screens list: one Change window for a gate TV, and its one Save sends the choices with the screen as it is', async () => {
  const ui = await settings('admin');
  assert.ok(!ui.has('choices-GATE44') && !ui.has('langs-main-GATE44'), 'one button per TV: Change');
  ui.click('change-GATE44');
  assert.ok(!ui.has('view-GATE44-0'), 'a gate TV has no departures or arrivals choice');
  assert.ok(!ui.has('belt-GATE44') && !ui.has('flights-GATE44'), 'nor a belt, nor which flights');
  assert.ok(!ui.has('langs-second-GATE44'), 'no second language before a main one: a pick there would do nothing');
  assert.ok(!ui.has('turn-GATE44-0'), 'the turns open after a yes to "TV hung on its side?"');
  assert.match(ui.text('layers'), /Top of the list = left of the screen\./);
  assert.match(ui.text('layers'), /Shown when no flight is at the gate\./);
  ui.pick('langs-main-GATE44', 'de');
  assert.ok(ui.has('langs-second-GATE44'), 'a main language opens the second list');
  ui.pick('langs-second-GATE44', 'en');
  ui.choose('turned-GATE44');
  assert.ok(ui.has('turn-GATE44-2') && !ui.has('turn-GATE44-3'), 'three turns: upright, right and left');
  ui.choose('turn-GATE44-1');
  ui.tick('block-map-GATE44', false);
  assert.deepEqual(ui.writes(), [], 'nothing is sent before Save');
  ui.click('save-screen');
  assert.equal(await ui.line('screens', /^Saved/), 'Saved for screen ' + NASTY + ' (GATE44). The TV changes within 2 minutes.');
  assert.deepEqual(ui.writes().map((w) => [w.method, w.path, w.body]), [['PUT', '/api/screens/GATE44',
    { name: NASTY, airport: 'YQM', board: 'gids', gate: '4', belt: '', choices: { langs: ['de', 'en'], turned: '90', blocks: { aircraft: true, media: true, map: false } } }]]);
  const g = ui.screen('GATE44');
  assert.deepEqual([g.name, g.airport, g.board, g.gate], [NASTY, 'YQM', 'gids', '4'], 'name, airport and gate as they were');
  assert.deepEqual(ui.screen('GATE44').choices, { langs: ['de', 'en'], turned: '90', blocks: { aircraft: true, media: true, map: false } });
  assert.equal(ui.text('own-GATE44'), 'Own choices: In German and English. Turned right. Without the map and weather.');
  assert.ok(!ui.has('save-screen'), 'saved: the window closes');
  assert.equal(ui.screen('HALL22').choices.langs.join(), 'fr,en', 'the other TVs are untouched');
});

test('Screens list: a departures TV shows arrivals only, a baggage TV one belt; Cancel and the checks send nothing', async () => {
  const ui = await settings('admin');
  assert.equal(ui.text('own-HALL22'), 'Own choices: In French and English.');
  ui.click('change-HALL22');
  assert.equal(ui.$('langs-main-HALL22').value, 'fr');
  ui.choose('view-HALL22-2');
  ui.click('save-screen');
  await ui.line('screens', /^Saved for screen Hall \(HALL22\)/);
  assert.deepEqual(ui.screen('HALL22').choices, { langs: ['fr', 'en'], view: 'arr' });
  // back to the airport's languages: the main one emptied takes the second with it
  ui.click('change-HALL22');
  ui.pick('langs-main-HALL22', '');
  assert.ok(!ui.has('langs-second-HALL22'));
  ui.click('save-screen');
  await ui.until(() => !(ui.screen('HALL22').choices || {}).langs, 'the languages cleared');
  assert.deepEqual(ui.screen('HALL22').choices, { view: 'arr' });
  // the baggage TV: a belt that is not one is refused here
  ui.click('change-BAGS22');
  assert.ok(!ui.has('block-map-BAGS22') && !ui.has('view-BAGS22-0'));
  assert.match(ui.text('layers'), /Like 2, 4A or 1-4\. Left empty, the TV picks one by itself\./);
  ui.type('belt-BAGS22', 'belt three');
  const before = ui.writes().length;
  ui.click('save-screen');
  assert.equal(ui.text('line-screen'), 'A belt looks like 2, 4A or 1-4.');
  assert.equal(ui.writes().length, before, 'nothing sent');
  ui.type('belt-BAGS22', '3');
  ui.click('save-screen');
  await ui.line('screens', /^Saved for screen Belts/);
  assert.equal(ui.screen('BAGS22').belt, '3');
  assert.match(ui.words(), /Baggage, belt 3\./);
  // Cancel asks first, then throws the picks away and sends nothing
  ui.click('change-GATE44');
  ui.choose('turned-GATE44'); ui.choose('turn-GATE44-0');
  const n = ui.writes().length;
  ui.click('cancel-screen');
  assert.match(ui.text('layers'), /Close without saving\?/);
  ui.click('answer-yes');
  assert.equal(ui.writes().length, n);
  assert.ok(!ui.has('save-screen') && !ui.has('answer-yes'));
  // all three gate blocks off is not a gate screen
  ui.click('change-GATE44');
  ui.tick('block-aircraft-GATE44', false); ui.tick('block-media-GATE44', false); ui.tick('block-map-GATE44', false);
  ui.click('save-screen');
  assert.match(ui.text('line-screen'), /^Keep at least one block on/);
  assert.equal(ui.writes().length, n);
});

test('Screens list: a Manager changes the TVs of their airport; one that is not theirs is look only; a User has no list', async () => {
  const ui = await settings('yqm.manager');
  ui.click('change-GATE44');
  ui.choose('turned-GATE44'); ui.choose('turn-GATE44-0');
  ui.click('save-screen');
  await ui.line('screens', /^Saved/);
  assert.deepEqual(ui.screen('GATE44').choices, { turned: 'up' });
  // a list holding a TV of another airport (the server sends a Manager none):
  // its window is switched off, and says who can change it
  const all = JSON.parse(ui.kv.m.get('screens'));
  const ro = await settings('yqm.manager', all);
  assert.equal(ro.text('change-HFX222'), 'See');
  ro.click('change-HFX222');
  assert.ok(ro.$('langs-main-HFX222').disabled && ro.$('turned-HFX222').disabled);
  assert.ok(ro.$('turn-HFX222-1').checked && ro.$('turn-HFX222-1').disabled && ro.$('block-map-HFX222').disabled);
  assert.ok(!ro.has('save-screen') && !ro.has('remove-HFX222'));
  assert.match(ro.text('layers'), /Look only\. An Admin or a Manager of this airport can change this\./);
  assert.equal(ro.text('own-HFX222'), 'Own choices: Turned right.');
  // a User: the list is not theirs to see, is not in the side column, and is not asked for
  const user = await settings('lobby');
  assert.ok(!user.sent.some((s) => s.path === '/api/screens'));
  assert.ok(!user.has('nav-screens'));
  assert.match(user.words(), /Look only\. An Admin or a Manager of this airport can change this\./);
});

test('Screens list: the window of a TV fits a phone 390 px wide', () => {
  // the list line wraps; in the window, the two language lists stack under
  // 560 px and every pair under 480 px
  const block = (q) => { const at = CSS.indexOf(q); assert.ok(at >= 0, q); return CSS.slice(at, CSS.indexOf('\n}', at)); };
  assert.match(CSS, /\.rows\.screens > li \{ flex-wrap: wrap; \}/);
  assert.doesNotMatch(CSS, /\.choices\b/, 'the area under a line is gone with it');
  assert.match(block('@media (max-width: 560px)'), /\.panel \.pair \{ grid-template-columns: minmax\(0, 1fr\); \}/);
  assert.match(block('@media (max-width: 480px)'), /\.pair \{ grid-template-columns: minmax\(0, 1fr\); \}/);
  // nothing in the window is wider than a phone leaves it: 390 less the shade
  // (12 + 12), the window (22 + 22) and its borders (2)
  const room = 390 - 24 - 44 - 2;
  assert.match(CSS, /\.ticks \{ display: grid; grid-template-columns: repeat\(auto-fill, minmax\(230px, 1fr\)\);/);
  assert.ok(230 <= room, 'a gate block tick box fits');
  const fixed = [...CSS.matchAll(/\.(?:panel|field\.short|ticks)[^{]*\{([^}]*)\}/g)].flatMap((m) => [...m[1].matchAll(/(?:^|;)\s*(?:min-width)\s*:\s*(\d+)px/g)].map((x) => +x[1]));
  assert.ok(fixed.every((px) => px <= room), 'fixed widths ' + fixed.join(', ') + ' within ' + room);
});

test('the first moment of a TV with a design is already in the languages of the design, when its kept copy has them', () => {
  const src = read('fids-current', 'js', 'board-strings.js');
  const boot = (path, search, keep, o) => {
    const box = {
      URLSearchParams, resolveLangs: BS.resolveLangs, cleanList: (x) => x, boardLangs: () => null, document: { documentElement: { clientWidth: 0 } }, sessionStorage: mem({}),
      location: { pathname: path, search }, localStorage: mem(keep), window: { innerWidth: (o && o.width) || 1920, fidsScreenChoices: { langs: () => (o && o.screen) || '' } }
    };
    vm.createContext(box);
    vm.runInContext(lift(src, 'keptDesignLangs') + lift(src, 'bootLangs') + '\nthis.l = bootLangs().join();', box);
    return box.l;
  };
  const copy = (d) => ({ 'oc_board_design:YQM:winter-look': JSON.stringify({ version: 3, document: { family: 'fids', base: 'board', changes: { v: 1, langs: ['de', 'it'] }, modules: [], ...d } }), fids_langs_YQM: 'es,en' });
  const at = '?ap=YQM&design=winter-look';
  assert.equal(boot('/fids.html', at, copy()), 'de,it');
  assert.equal(boot('/fids', at, copy()), 'de,it', 'the address with no .html');
  assert.equal(boot('/gids', at, copy({ family: 'gids' })), 'de,it'); assert.equal(boot('/bids.html', at, copy({ family: 'bids' })), 'de,it');
  // who wins: the address, the TV's own choice, the design
  assert.equal(boot('/fids.html', at + '&langs=fr,en', copy()), 'fr,en'); assert.equal(boot('/fids.html', at, copy(), { screen: 'pt,en' }), 'pt,en');
  // no copy, another kind of board, a design of the older Studio, no languages in it, a phone, the preview: as if there were no design
  const none = boot('/fids.html', '?ap=YQM', copy()); assert.equal(none, 'es,en');
  for (const [p, s, k, o] of [['/fids.html', '?ap=YQM&design=other-look', copy()], ['/gids.html', at, copy()], ['/fids.html', at, copy({ base: undefined })], ['/fids.html', at, copy({ changes: { v: 1 } })], ['/fids.html', at + '&studio=1', copy()],
    ['/fids.html', '?ap=YQM&design=../x', copy()], ['/fids.html', at, { ...copy(), 'oc_board_design:YQM:winter-look': '{' }], ['/fids.html', at, copy(), { width: 799 }]]) assert.equal(boot(p, s, k, o), none, p + s);
  // the copy is the one js/board-design.js keeps
  assert.match(read('fids-current', 'js', 'board-design.js'), /'oc_board_design:' \+ APT \+ ':' \+ ID/);
});
