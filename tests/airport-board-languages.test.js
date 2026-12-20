'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// v24242 — THE BOARD LANGUAGES OF THE WHOLE AIRPORT, CHOSEN ON THE SETTINGS
// PAGE (langs in the airport record).
//
// One or two of the nine board languages, the first the main one; or none,
// and the boards show the usual ones of the airport. At a Québec airport
// French is one of the two and comes first.
//
//   the server  (workers/fids-proxy.js, airportLangsOf) keeps only that, for
//               an Admin or a Manager of the airport; null or [] removes it
//   the boards  (board-strings.js resolveLangs, fids-core.js) read it under
//               the languages a board's address names and a TV's own ones
//               (its line in the Screens list), and over the usual ones;
//               French first in Québec whatever chose them
//   the page    (settings-site/) offers the same nine, the same Québec
//               airports and the same usual languages
//
// The settings page itself is run in tests/settings-page.test.js. Here: the
// lists held together, the real server over a store in memory, and the real
// board code lifted out of fids-core.js into a sandbox. Nothing reaches the
// network, and the signing secrets are made per run.
// ═══════════════════════════════════════════════════════════════════════════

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
const CORE = read('fids-current', 'js', 'fids-core.js');
const PAGE_SRC = read('settings-site', 'public', 'settings.js');
const BS = require('../fids-current/js/board-strings.js');

const realFetch = globalThis.fetch;
test.before(() => { globalThis.fetch = async (u) => { throw new Error('no network in this test: ' + String(u).slice(0, 60)); }; });
test.after(() => { globalThis.fetch = realFetch; });

const page = () => { const module = { exports: {} }; new Function('window', 'module', PAGE_SRC)({}, module); return module.exports; };
const listIn = (src, re, what) => { const m = re.exec(src); assert.ok(m, 'cannot find ' + what); return new Function('return ' + m[1])(); };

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
  return { getItem: (k) => (k in s ? s[k] : null), setItem: (k, v) => { s[k] = String(v); }, removeItem: (k) => { delete s[k]; } };
};

// ═══ ONE LIST EACH, ON THE PAGE, THE SERVER AND THE BOARDS ════════════════

test('the page, the server and the boards have the same nine languages, the same Québec airports and the same usual languages', () => {
  const { lists, words } = page();
  // the nine, in the order of the boards, each by its own name
  assert.deepEqual(lists.BOARD_LANGS.map((l) => l.value), BS.LANGS.slice());
  assert.deepEqual(lists.BOARD_LANGS.map((l) => l.label), BS.LANGS.map((l) => BS.META[l].name), 'each by the name the boards give it');
  for (const l of lists.BOARD_LANGS) assert.equal(l.dir || 'ltr', BS.META[l.value].dir || 'ltr', l.value);
  assert.deepEqual(listIn(WORKER, /const SCREEN_LANGS = (\[[^\]]*\])/, 'the languages of the server'), BS.LANGS.slice());
  // the airports of Québec
  assert.deepEqual(lists.QUEBEC, BS.FR_FIRST.slice());
  const fr = /const SCREEN_FR_FIRST = new Set\(\[([^\]]*)\]\);/.exec(WORKER);
  assert.ok(fr, 'SCREEN_FR_FIRST is in the worker');
  assert.deepEqual(JSON.parse('[' + fr[1].replace(/,\s*$/, '') + ']'), BS.FR_FIRST.slice());
  // the usual languages: the ones a board shows with none chosen, at every
  // airport the page offers and every one the boards know a pair for
  const known = new Set([...lists.AIRPORTS.map((a) => a[0]), ...BS.FR_FIRST, ...Object.keys(BS.LANG_DEFAULTS), ...BS.ES_AIRPORTS, 'OGG', 'LHR', 'SYD', 'KEF']);
  for (const code of known) assert.deepEqual(words.usualLangs(code), BS.defaultLangs(code), code);
  // the server reads them too, for the words of a Studio design: with a record
  // of the airport and without one, as the boards resolve their pair
  const served = vm.runInNewContext('const __name = () => {};\n' + /const SCREEN_LANGS = .*/.exec(WORKER)[0] + '\n' + fr[0] + '\n' +
    WORKER.slice(WORKER.indexOf('const BOARD_EN_ES = '), WORKER.indexOf('__name(boardLangsOf')) + '\nboardLangsOf', {});
  for (const code of known) for (const langs of [undefined, null, [], ['es'], ['en', 'fr'], ['de', 'it', 'ja'], ['EN', 'xx', 'en', 'ar'], 'fr']) {
    assert.deepEqual([...served(code, langs === undefined ? null : { langs })], BS.pairLangs(BS.resolveLangs({ iata: code, configured: langs }).langs, code), code + ' ' + JSON.stringify(langs));
  }
});

// ═══ THE SERVER ═══════════════════════════════════════════════════════════

function kv() {
  const m = new Map();
  return {
    m,
    async get(k) { return m.has(k) ? m.get(k) : null; },
    async put(k, v) { m.set(k, String(v)); },
    async delete(k) { m.delete(k); },
    async list(o) { const p = (o && o.prefix) || ''; return { keys: [...m.keys()].filter((k) => k.startsWith(p)).sort().map((name) => ({ name })), list_complete: true }; }
  };
}
function sign(secret, claims) {
  const now = Math.floor(Date.now() / 1000);
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const msg = b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ ...claims, iat: now, exp: now + 3600 });
  return msg + '.' + crypto.createHmac('sha256', secret).update(msg).digest('base64url');
}
async function world() {
  const mod = await import(WORKER_PATH);
  const store = kv();
  const env = { FIDS_USERS: store, JWT_SECRET: crypto.randomBytes(24).toString('hex') };
  const people = {
    boss: { role: 'admin', displayName: 'Boss' },
    yqm: { role: 'operator', displayName: 'Moncton desk', airports: ['YQM'] },
    yhz: { role: 'operator', displayName: 'Halifax desk', airports: ['YHZ'] },
    wall: { role: 'viewer', displayName: 'Wall' }
  };
  for (const [name, p] of Object.entries(people)) store.m.set('user:' + name, JSON.stringify(p));
  store.m.set('airport:YQM', JSON.stringify({ displayName: 'Moncton', logoSize: 'small', tickerMessages: ['de-icing'], updatedAt: 1 }));
  const token = (sub) => sign(env.JWT_SECRET, { sub, role: people[sub].role, name: people[sub].displayName });
  const put = async (who, body, code = 'YQM') => {
    const headers = { 'Content-Type': 'application/json' };
    if (who) headers.Authorization = 'Bearer ' + (who === 'forged' ? sign(crypto.randomBytes(24).toString('hex'), { sub: 'boss', role: 'admin' }) : token(who));
    const res = await mod.default.fetch(new Request('https://fids-proxy.test/api/airport-config/' + code, { method: 'PUT', headers, body: JSON.stringify(body) }), env, { waitUntil() {}, passThroughOnException() {} });
    return { status: res.status, json: await res.json().catch(() => null) };
  };
  const get = async (code = 'YQM') => {
    const res = await mod.default.fetch(new Request('https://fids-proxy.test/api/airport-config/' + code), env, { waitUntil() {}, passThroughOnException() {} });
    return { status: res.status, json: await res.json().catch(() => null) };
  };
  const kept = (code = 'YQM') => JSON.parse(store.m.get('airport:' + code) || 'null');
  return { put, get, kept, store };
}

test('the server keeps one or two known languages, in the order sent, and null or [] removes them', async () => {
  const w = await world();
  let r = await w.put('boss', { langs: ['fr', 'en'] });
  assert.equal(r.status, 200);
  assert.deepEqual(w.kept().langs, ['fr', 'en']);
  assert.deepEqual(r.json.config.langs, ['fr', 'en'], 'the answer carries what was kept');
  assert.deepEqual(w.kept().tickerMessages, ['de-icing'], 'the rest of the record stays');
  assert.equal(w.kept().logoSize, 'small');
  assert.ok(w.kept().updatedAt > 1, 'a change of the look: the boards take it at their next read');
  // every board reads it with the rest of the airport, signed in or not
  assert.deepEqual((await w.get()).json.langs, ['fr', 'en']);
  for (const one of BS.LANGS) {
    r = await w.put('boss', { langs: [one] });
    assert.equal(r.status, 200, one);
    assert.deepEqual(w.kept().langs, [one]);
  }
  r = await w.put('boss', { langs: ['ar', 'en'] });
  assert.deepEqual(w.kept().langs, ['ar', 'en'], 'any of the nine first, outside Québec');
  r = await w.put('boss', { langs: null });
  assert.equal(r.status, 200);
  assert.ok(!('langs' in w.kept()), 'null removes them: the boards show the usual ones');
  assert.ok(!('langs' in r.json.config));
  await w.put('boss', { langs: ['es'] });
  r = await w.put('boss', { langs: [] });
  assert.equal(r.status, 200);
  assert.ok(!('langs' in w.kept()), '[] removes them too');
  // a change of something else leaves them as they are
  await w.put('boss', { langs: ['de', 'en'] });
  await w.put('boss', { logoSize: 'large' });
  assert.deepEqual(w.kept().langs, ['de', 'en']);
});

test('the server refuses anything else, in plain words, and keeps nothing of that request', async () => {
  const w = await world();
  await w.put('boss', { langs: ['en', 'fr'] });
  const before = w.store.m.get('airport:YQM');
  for (const [langs, why] of [
    ['en', 'langs must be a list of one or two languages, or null for the usual ones'],
    [{ 0: 'en' }, 'langs must be a list of one or two languages, or null for the usual ones'],
    [['en', 'fr', 'es'], 'langs must be a list of one or two languages, or null for the usual ones'],
    [BS.LANGS.slice(), 'langs must be a list of one or two languages, or null for the usual ones'],
    [['xx'], 'langs can only be en, fr, es, de, it, pt, ja, zh or ar'],
    [['EN'], 'langs can only be en, fr, es, de, it, pt, ja, zh or ar'],
    [['en', '<b>'], 'langs can only be en, fr, es, de, it, pt, ja, zh or ar'],
    [[1], 'langs can only be en, fr, es, de, it, pt, ja, zh or ar'],
    [[null], 'langs can only be en, fr, es, de, it, pt, ja, zh or ar'],
    [['fr', 'fr'], 'langs has the same language twice']]) {
    const r = await w.put('boss', { langs, logoSize: 'medium' });
    assert.equal(r.status, 400, JSON.stringify(langs));
    assert.equal(r.json.error, why, JSON.stringify(langs));
  }
  assert.equal(w.store.m.get('airport:YQM'), before, 'nothing of a refused request is kept, the other fields neither');
});

test('at a Québec airport French is one of the two, and the server keeps it first', async () => {
  const w = await world();
  for (const code of ['YUL', 'YQB', 'YHU', 'YGP']) {
    for (const langs of [['en'], ['en', 'es'], ['ja', 'zh']]) {
      const r = await w.put('boss', { langs }, code);
      assert.equal(r.status, 400, code + ' ' + langs);
      assert.equal(r.json.error, 'The boards of a Québec airport keep French: pick French as one of the two languages');
    }
    assert.equal(w.kept(code), null, code + ': nothing kept');
    let r = await w.put('boss', { langs: ['en', 'fr'] }, code);
    assert.equal(r.status, 200);
    assert.deepEqual(w.kept(code).langs, ['fr', 'en'], code + ': French first, as its boards show it');
    r = await w.put('boss', { langs: ['fr'] }, code);
    assert.deepEqual(w.kept(code).langs, ['fr']);
    r = await w.put('boss', { langs: ['fr', 'ar'] }, code);
    assert.deepEqual(w.kept(code).langs, ['fr', 'ar']);
    r = await w.put('boss', { langs: null }, code);
    assert.equal(r.status, 200);
    assert.ok(!('langs' in w.kept(code)), code + ': back to the usual ones, French then English');
  }
  // outside Québec French is a language like the others
  const r = await w.put('boss', { langs: ['en', 'es'] }, 'YQM');
  assert.equal(r.status, 200);
});

test('who may set them: an Admin, or a Manager of that airport; a User, another Manager and a stranger never', async () => {
  const w = await world();
  let r = await w.put('yqm', { langs: ['fr', 'en'] });
  assert.equal(r.status, 200);
  assert.deepEqual(w.kept().langs, ['fr', 'en']);
  assert.equal(r.json.config.updatedBy, undefined, 'a Manager is not told who changed the record');
  // a Manager is checked the same way
  r = await w.put('yqm', { langs: ['fr', 'xx'] });
  assert.equal(r.status, 400);
  const before = w.store.m.get('airport:YQM');
  for (const [who, status] of [['yhz', 403], ['wall', 403], [null, 401], ['forged', 401]]) {
    r = await w.put(who, { langs: ['de'] });
    assert.equal(r.status, status, String(who));
  }
  assert.equal(w.store.m.get('airport:YQM'), before, 'nothing kept for any of them');
  r = await w.put('yhz', { langs: ['en', 'fr'] }, 'YHZ');
  assert.equal(r.status, 200, 'a Manager at their own airport');
});

// ═══ THE BOARDS ═══════════════════════════════════════════════════════════
// The lines of applyAirportConfigToBoard that decide the languages, run as
// written: the record of the airport as the worker gave it (_adminCfg, read
// through _pref), what the address names, a TV's own languages (its line in
// the Screens list, fidsScreenChoices) and what this browser saved (the
// languages picked in the menu on this board, fids_langs_<IATA>).

const PREF = lift(CORE, '_pref');
const LANGS_AT = CORE.indexOf("    var _cfgLangs = _pref('langs');");
const LANGS_TO = CORE.indexOf('}).langs;', LANGS_AT) + '}).langs;'.length;
const DECIDE = CORE.slice(LANGS_AT, LANGS_TO);

function board({ iata = 'YQM', record = {}, search = '', screen = '', saved = null, width = 1680 } = {}) {
  const box = {
    BoardStrings: BS, iata, _adminCfg: record, _userCfg: null, langs: ['en'], langIdx: 0,
    window: { location: { search }, innerWidth: width, fidsScreenChoices: { langs: () => screen } },
    document: { documentElement: { clientWidth: width } },
    localStorage: mem(saved ? { ['fids_langs_' + iata]: saved } : {})
  };
  vm.createContext(box);
  vm.runInContext(PREF + '\n' + DECIDE, box);
  return JSON.parse(JSON.stringify(box.langs));
}

test('the boards read the airport languages: under the address and a TV\'s own, over the usual ones', () => {
  assert.ok(LANGS_AT > 0 && LANGS_TO > LANGS_AT, 'the lines are in applyAirportConfigToBoard');
  assert.match(DECIDE, /configured: Array\.isArray\(_cfgLangs\) \? _cfgLangs : null/);
  const at = { record: { langs: ['fr', 'en'] } };
  // none chosen anywhere: the usual ones
  assert.deepEqual(board(), ['en', 'fr']);
  assert.deepEqual(board({ iata: 'MIA' }), ['en', 'es']);
  // the airport's own
  assert.deepEqual(board(at), ['fr', 'en'], 'the airport picked French first');
  assert.deepEqual(board({ iata: 'MIA', record: { langs: ['es'] } }), ['es']);
  assert.deepEqual(board({ record: { langs: ['ja', 'en'] } }), ['ja', 'en']);
  // a TV's own languages win over the airport's
  assert.deepEqual(board({ ...at, search: '?ap=YQM&screen=HALL22', screen: 'de,en' }), ['de', 'en']);
  // the address wins over both
  assert.deepEqual(board({ ...at, search: '?ap=YQM&screen=HALL22&langs=es,en', screen: 'de,en' }), ['es', 'en']);
  assert.deepEqual(board({ ...at, search: '?ap=YQM&lang=it' }), ['it']);
  // the languages picked in the menu on this board stay on this board, under the TV's and the address's
  assert.deepEqual(board({ ...at, saved: 'pt,en' }), ['pt', 'en']);
  assert.deepEqual(board({ ...at, saved: 'pt,en', screen: 'de,en' }), ['de', 'en']);
  // what the boards cannot read is not taken
  assert.deepEqual(board({ record: { langs: ['xx', '<b>'] } }), ['en', 'fr'], 'nothing it knows: the usual ones');
  assert.deepEqual(board({ record: { langs: 'fr,en' } }), ['en', 'fr'], 'a list only');
  // a phone shows one language, its own, whatever the airport picked
  assert.deepEqual(board({ ...at, width: 390 }).length, 1);
});

test('French first at every Québec airport, whatever chose the languages', () => {
  for (const iata of ['YUL', 'YQB', 'YHU']) {
    const cases = [
      ['the usual ones', {}],
      ['the airport', { record: { langs: ['en', 'fr'] } }],
      ['a TV of its own', { screen: 'en,fr' }],
      ['the address', { search: '?ap=' + iata + '&langs=en,fr' }],
      ['this browser', { saved: 'en,fr' }]];
    for (const [what, o] of cases) {
      const l = board({ iata, ...o });
      assert.equal(l[0], 'fr', iata + ', ' + what + ': ' + l.join(','));
      assert.deepEqual([...l].sort(), ['en', 'fr'], iata + ', ' + what);
    }
  }
  // the boards never add French where nothing chose it; the server and the
  // page keep it among the airport's and a TV's own (above, and in
  // tests/screen-own-choices.test.js)
  assert.deepEqual(board({ iata: 'YUL', search: '?langs=en,es' }), ['en', 'es']);
});

test('a board takes new airport languages within one read of the record (every 10 seconds)', () => {
  const refresh = lift(CORE, 'refreshAirportConfig');
  // a new record (its updatedAt moved, as every saved change moves it) is applied again
  assert.match(refresh, /if \(prev && cfg && prev\.updatedAt === cfg\.updatedAt\)/);
  assert.match(refresh, /applyAirportConfigToBoard\(norm\)/);
  assert.match(CORE, /\}, 10000\);/);
  // and the record is read by the boards from the worker as kept: GET answers every field
  assert.match(WORKER, /async function handleGetAirport\(env, origin, code\) \{[\s\S]{0,400}withoutNames\(JSON\.parse\(data\)\)/);
});
