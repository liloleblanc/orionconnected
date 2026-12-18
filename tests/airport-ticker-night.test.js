'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// v24234 — TWO SETTINGS OF THE WHOLE AIRPORT, CHOSEN ON THE SETTINGS PAGE.
//
// 1. MESSAGES ON THE SCROLLING BAR (tickerMessages). An airport ticks none,
//    one or several ready-made messages; the record keeps their ids, never
//    words. Every departures and arrivals board of the airport shows them in
//    its own languages, before the standard lines. The words of each are in
//    the store, all nine board languages (board-strings.js, tickerPick*). The
//    message typed into the old menu and kept in one browser
//    (fids_ticker_custom) is shown nowhere any more.
//
// 2. THE NIGHT LOOK AT A SET TIME (dayNight). On or off, a look by day and a
//    look by night, and the time each starts, in the local time of the
//    airport: the boards read its time zone, never the clock of the TV. The
//    schedule the old menu kept in one browser is read no more.
//
// This file runs the real server code over a store in memory, and the real
// board functions lifted out of fids-core.js with a clock pinned in a sandbox.
// Nothing reaches the network.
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
const STORE_SRC = read('fids-current', 'js', 'board-strings.js');
const UI_OPTIONS = read('fids-current', 'js', 'ui-options.js');
const MENU_JS = read('fids-current', 'js', 'menu.js');
const MENU_HTML = read('fids-current', 'menu.html');
const PAGE = read('settings-site', 'public', 'settings.js');
const BS = require('../fids-current/js/board-strings.js');

const LANGS = ['en', 'fr', 'es', 'de', 'it', 'pt', 'ja', 'zh', 'ar'];

// ── lifting code out of fids-core.js ─────────────────────────────────────
// A function or a table of fids-core.js, from its first line to the brace
// that closes it at the start of a line (a regular expression holding a quote,
// as tc has, would end a search that reads quotes).
const upTo = (start, end, what) => {
  assert.ok(start >= 0, what + ' must be in fids-core.js');
  const to = CORE.indexOf(end, start);
  assert.ok(to > start, 'the end of ' + what);
  return CORE.slice(start, to + end.length);
};
const at = (head, what) => { const i = CORE.indexOf('\n' + head); assert.ok(i >= 0, what + ' must be in fids-core.js'); return i + 1; };
const fn = (name) => {
  const plainAt = CORE.indexOf('\nfunction ' + name + '(');
  return upTo(plainAt >= 0 ? plainAt + 1 : at('async function ' + name + '(', name), '\n}\n', name);
};
const block = (prefix) => upTo(at(prefix, prefix), '\n};\n', prefix);
const line = (re, what) => { const m = CORE.match(re); assert.ok(m, what + ' must be in fids-core.js'); return m[0]; };
const AP = new Function(block('const AP = {').replace(/^const AP = /, 'return '))();
// a value made in the sandbox, as a plain one of this file (another realm)
const plain = (x) => JSON.parse(JSON.stringify(x));
// the text of some html, tags taken off until none is left (one pass may leave
// a tag made of the pieces of two)
const untag = (h) => { let s = String(h), was; do { was = s; s = s.replace(/<[^>]*>/g, ''); } while (s !== was); return s; };
const listIn = (src, re, what) => { const m = re.exec(src); assert.ok(m, 'cannot find ' + what); return new Function('return ' + m[1])(); };

// ═══ THE SERVER ══════════════════════════════════════════════════════════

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
  store.m.set('airport:YQM', JSON.stringify({ displayName: 'Moncton', logoSize: 'small', tickerMessage: 'stays', updatedAt: 1 }));
  const token = (sub) => sign(env.JWT_SECRET, { sub, role: people[sub].role, name: people[sub].displayName });
  const put = async (who, body, code = 'YQM') => {
    const headers = { 'Content-Type': 'application/json' };
    if (who) headers.Authorization = 'Bearer ' + (who === 'forged' ? sign(crypto.randomBytes(24).toString('hex'), { sub: 'boss', role: 'admin' }) : token(who));
    const res = await mod.default.fetch(new Request('https://fids-proxy.test/api/airport-config/' + code, { method: 'PUT', headers, body: JSON.stringify(body) }), env, { waitUntil() {}, passThroughOnException() {} });
    return { status: res.status, json: await res.json().catch(() => null) };
  };
  const kept = (code = 'YQM') => JSON.parse(store.m.get('airport:' + code) || 'null');
  return { put, kept };
}

const IDS = listIn(WORKER, /const TICKER_MESSAGE_IDS = (\[[^\]]*\])/, 'the ids of the server');

test('the server keeps the picked messages by id only: known ones, each once, in the order sent', async () => {
  const w = await world();
  let r = await w.put('boss', { tickerMessages: ['de-icing', 'welcome-city'] });
  assert.equal(r.status, 200);
  assert.deepEqual(w.kept().tickerMessages, ['de-icing', 'welcome-city']);
  assert.deepEqual(r.json.config.tickerMessages, ['de-icing', 'welcome-city'], 'the answer carries what was kept');
  r = await w.put('boss', { tickerMessages: IDS });
  assert.equal(r.status, 200, 'all of them at once');
  r = await w.put('boss', { tickerMessages: [] });
  assert.equal(r.status, 200);
  assert.deepEqual(w.kept().tickerMessages, [], 'none');
  await w.put('boss', { tickerMessages: ['thanks-patience'] });
  const before = JSON.stringify(w.kept());
  for (const bad of [
    ['Free upgrades at the desk'], ['de-icing', 'de-icing'], 'de-icing', [1], [null], [{ en: 'HELLO', fr: 'BONJOUR' }],
    null, { 'de-icing': true }, IDS.concat('de-icing'), ['DE-ICING'], [' de-icing']
  ]) {
    const x = await w.put('boss', { tickerMessages: bad, logoSize: 'large' });
    assert.equal(x.status, 400, JSON.stringify(bad));
    assert.match(x.json.error, /^tickerMessages must be a list of the ready-made messages, each once: /);
  }
  assert.equal(JSON.stringify(w.kept()), before, 'a refused request keeps nothing, not even the rest of it');
  // the free text slot: taken no more; one stored before stays as it was
  r = await w.put('boss', { tickerMessage: 'Typed in one language' });
  assert.equal(r.status, 200);
  assert.equal(w.kept().tickerMessage, 'stays');
  assert.deepEqual(w.kept().tickerMessages, ['thanks-patience']);
  assert.doesNotMatch(WORKER.slice(WORKER.indexOf('const fields = [', WORKER.indexOf('async function handlePutAirport(')), WORKER.indexOf('];', WORKER.indexOf('const fields = [', WORKER.indexOf('async function handlePutAirport(')))), /"tickerMessage"/);
});

test('the server keeps a night look it can follow, and null takes it away', async () => {
  const w = await world();
  const good = { enabled: true, day: '', night: 'tus-teal-deep', dayStart: '07:00', nightStart: '19:00' };
  let r = await w.put('boss', { dayNight: good });
  assert.equal(r.status, 200);
  assert.deepEqual(w.kept().dayNight, good);
  r = await w.put('boss', { dayNight: { enabled: false, dayStart: '06:30', nightStart: '23:45' } });
  assert.equal(r.status, 200);
  assert.deepEqual(w.kept().dayNight, { enabled: false, day: '', night: '', dayStart: '06:30', nightStart: '23:45' }, 'a look not sent is the look of the airport');
  // off, the two times may be the same: the settings page hides them then,
  // and the look can always be turned off; the boards follow no such schedule
  r = await w.put('boss', { dayNight: { enabled: false, day: 'mist', night: '', dayStart: '19:00', nightStart: '19:00' } });
  assert.equal(r.status, 200, 'off, with the two times the same');
  assert.deepEqual(w.kept().dayNight, { enabled: false, day: 'mist', night: '', dayStart: '19:00', nightStart: '19:00' });
  r = await w.put('boss', { dayNight: { enabled: true, day: 'mist', night: 'custom', dayStart: '00:00', nightStart: '23:59' } });
  assert.equal(r.status, 200, 'every look the boards draw, and both ends of the day');
  const before = JSON.stringify(w.kept());
  for (const [bad, why] of [
    [{ ...good, enabled: 'yes' }, /enabled must be true or false/],
    [{ ...good, enabled: undefined }, /enabled must be true or false/],
    [{ ...good, night: 'navy' }, /looks must be one of/],
    [{ ...good, day: 'Mist' }, /looks must be one of/],
    [{ ...good, dayStart: '7:00' }, /a time like 07:00/],
    [{ ...good, nightStart: '24:00' }, /a time like 07:00/],
    [{ ...good, nightStart: '19:00:00' }, /a time like 07:00/],
    [{ ...good, nightStart: 1900 }, /a time like 07:00/],
    [{ ...good, nightStart: '07:00' }, /cannot start at the same time/],
    [{ ...good, timeZone: 'America/Toronto' }, /dayNight has no timeZone/],
    [[good], /dayNight must be/],
    ['on', /dayNight must be/],
    [true, /dayNight must be/]
  ]) {
    const x = await w.put('boss', { dayNight: bad });
    assert.equal(x.status, 400, JSON.stringify(bad));
    assert.match(x.json.error, why);
  }
  assert.equal(JSON.stringify(w.kept()), before, 'nothing refused is kept');
  r = await w.put('boss', { dayNight: null });
  assert.equal(r.status, 200);
  assert.equal('dayNight' in w.kept(), false, 'null takes it away');
});

test('only an Admin, or a Manager of that airport, changes either; the rights come before the words', async () => {
  const w = await world();
  const body = { tickerMessages: ['welcome-city'], dayNight: { enabled: true, day: '', night: 'mist', dayStart: '07:00', nightStart: '19:00' } };
  assert.equal((await w.put('yqm', body)).status, 200, 'a Manager of Moncton');
  assert.deepEqual(w.kept().tickerMessages, ['welcome-city']);
  assert.equal(w.kept().updatedBy, 'yqm');
  const before = JSON.stringify(w.kept());
  for (const who of ['yhz', 'wall']) {
    assert.equal((await w.put(who, { tickerMessages: ['de-icing'] })).status, 403, who);
    assert.equal((await w.put(who, { dayNight: null })).status, 403, who);
    assert.equal((await w.put(who, { tickerMessages: ['words of their own'] })).status, 403, who + ': refused for who they are, before what they sent');
  }
  for (const who of [null, 'forged']) assert.equal((await w.put(who, { tickerMessages: [] })).status, 401, String(who));
  assert.equal(JSON.stringify(w.kept()), before, 'nothing refused is kept');
  assert.equal((await w.put('yhz', { tickerMessages: ['de-icing'] }, 'YHZ')).status, 200, 'a Manager of Halifax, at Halifax');
  assert.deepEqual(w.kept('YHZ').tickerMessages, ['de-icing']);
  assert.equal((await w.put('boss', { tickerMessages: [] })).status, 200, 'an Admin anywhere');
});

// ═══ THE BOARDS: THE TICKER ═══════════════════════════════════════════════

const TICKER_SRC = [
  block('var TICKER_PICK_KEYS = {'),
  fn('_fidsTickerPicks'), fn('_tickerPickCity'), fn('_tickerPickText'),
  fn('airportCityNameSafe_v21877'), fn('tc'),
  block('const CITY = {'), block('const CITY_FR = {'),
  line(/^const TICKER_DEADLINE_LINE = \d+;/m, 'the deadline line'),
  line(/^var FIDS_TICKER_SECONDS = \d+;/m, 'the pace of the strip'),
  fn('_tickerHtml'), fn('updateTicker'),
  'return { _fidsTickerPicks: _fidsTickerPicks, _tickerHtml: _tickerHtml, updateTicker: updateTicker, TICKER_PICK_KEYS: TICKER_PICK_KEYS };'
].join('\n');

// A board at `ap` in `langs`, with the airport record `cfg` as the worker sent
// it, and things a browser may hold that must change nothing.
function board(ap, langs, cfg) {
  const span = { html: '', style: { animationDuration: '' }, set innerHTML(v) { this.html = v; }, get innerHTML() { return this.html; } };
  const held = { fids_ticker_custom: 'FREE UPGRADES AT THE DESK', ['fids_airport_override_' + ap]: JSON.stringify({ tickerMessages: ['pleasant-journey'] }) };
  const ctx = {
    langs, lang: langs[0], BoardStrings: BS, AP,
    _airportConfigCache: cfg === undefined ? {} : { [ap]: cfg },
    document: { querySelector: (s) => (s === '.ticker span' ? span : null), getElementById: (id) => (id === 'apSel' ? { value: ap } : null) },
    localStorage: { getItem: (k) => (k in held ? held[k] : null) },
    _tickerCloseLine: () => '', window: {}
  };
  const T = vm.runInNewContext('(function () {\n' + TICKER_SRC + '\n})()', ctx);
  return { ...T, span, words: () => untag(span.html).replace(/&amp;/g, '&') };
}
const lines = (text) => text.split('✈').map((s) => s.trim().replace(/^·\s*|\s*·$/g, '').trim()).filter(Boolean);
const STANDARD = (lg) => BS.list('ticker', lg);

test('every picked message leads the ticker, in the pair of languages of the board, the city filled in', () => {
  const picks = { tickerMessages: ['welcome-city', 'winter-delays'], updatedAt: 2 };
  const en = board('YQM', ['en', 'fr'], picks);
  en.updateTicker();
  const l = lines(en.words());
  assert.equal(l.length, 2 + STANDARD('en').length, 'two picked lines, then the standard ones');
  assert.equal(l[0], 'WELCOME TO MONCTON  ·  BIENVENUE À MONCTON');
  assert.equal(l[1], 'WINTER WEATHER MAY CAUSE DELAYS — PLEASE CHECK YOUR FLIGHT STATUS  ·  LES CONDITIONS HIVERNALES PEUVENT CAUSER DES RETARDS — VEUILLEZ VÉRIFIER L’ÉTAT DE VOTRE VOL');
  assert.ok(l[2].startsWith(STANDARD('en')[0]), 'the standard lines follow, as before');
  assert.match(en.span.html, /<span class="bs-h tk-h tk-pick" lang="en">WELCOME TO MONCTON<\/span>/);
  assert.match(en.span.html, /<span class="bs-h tk-h tk-pick" lang="fr" data-i18n-src="careful">BIENVENUE À MONCTON<\/span>/);
  // French first in Quebec, the city as French writes it
  const qc = board('YUL', ['en', 'fr'], { tickerMessages: ['welcome-city'] });
  assert.equal(untag(lines(qc._tickerHtml('ticker', '✈', '  ·  '))[0]), 'BIENVENUE À MONTRÉAL  ·  WELCOME TO MONTRÉAL');
  // German, and Arabic right to left with the city in its letters
  const de = board('YQM', ['de', 'en'], { tickerMessages: ['welcome-city', 'de-icing'] });
  de.updateTicker();
  assert.deepEqual(lines(de.words()).slice(0, 2), ['WILLKOMMEN IN MONCTON  ·  WELCOME TO MONCTON', 'DIE ENTEISUNG DER FLUGZEUGE KANN ABFLÜGE VERZÖGERN  ·  AIRCRAFT DE-ICING MAY DELAY DEPARTURES']);
  const ar = board('YQM', ['ar', 'en'], { tickerMessages: ['welcome-city', 'thanks-patience'] });
  ar.updateTicker();
  assert.deepEqual(lines(ar.words()).slice(0, 2), ['أهلاً بكم في Moncton  ·  WELCOME TO MONCTON', 'شكراً لصبركم  ·  THANK YOU FOR YOUR PATIENCE']);
  assert.match(ar.span.html, /<span class="bs-h tk-h tk-pick" lang="ar" dir="rtl" data-i18n-src="careful">أهلاً بكم في Moncton<\/span>/);
  const ja = board('YQM', ['ja', 'zh'], { tickerMessages: ['welcome-city'] });
  assert.equal(lines(untag(ja._tickerHtml('ticker', '✈', '  ·  ')))[0], 'ようこそMonctonへ  ·  欢迎来到Moncton');
});

test('each message reads in all nine languages, at every airport the settings page offers', () => {
  const { lists } = (() => { const m = { exports: {} }; new Function('window', 'module', PAGE)({}, m); return m.exports; })();
  for (const [code] of lists.AIRPORTS) {
    for (const lg of LANGS) {
      const b = board(code, [lg], { tickerMessages: IDS });
      const got = lines(untag(b._tickerHtml('ticker', '✈', '  ·  ')));
      assert.equal(got.length, IDS.length + STANDARD(lg).length, code + ' ' + lg);
      for (const t of got.slice(0, IDS.length)) {
        assert.ok(t.length > 3, code + ' ' + lg + ': ' + t);
        assert.doesNotMatch(t, /\{|\}|undefined|null/, code + ' ' + lg + ': ' + t);
        if (/[A-Za-z]/.test(t) && ['en', 'fr', 'es', 'de', 'it', 'pt'].includes(lg)) assert.equal(t, t.toUpperCase(), code + ' ' + lg + ' in capitals like the rest: ' + t);
      }
      const welcome = got[IDS.indexOf('welcome-city')];
      for (const bare of [code, code.charAt(0) + code.slice(1).toLowerCase()]) assert.notEqual(welcome, BS.fill(BS.bs('tickerPickWelcome', lg), { CITY: bare }), code + ' ' + lg + ': a city, not a code: ' + welcome);
    }
  }
});

test('nothing picked, an id the board does not know, and words held in a browser: the ticker as it was', () => {
  for (const cfg of [undefined, null, {}, { tickerMessages: [] }, { tickerMessages: 'de-icing' }, { tickerMessages: ['Free upgrades', 7, null] }]) {
    const b = board('YQM', ['en', 'fr'], cfg);
    b.updateTicker();
    assert.deepEqual(lines(b.words()).map((t) => t.split('  ·  ')[0]), STANDARD('en'), JSON.stringify(cfg));
    assert.doesNotMatch(b.words(), /FREE UPGRADES|PLEASANT JOURNEY/, 'a typed message, or an override in the browser, is not shown');
    assert.equal(b.span.style.animationDuration, '', 'the pace of the stylesheet');
  }
  const b = board('YQM', ['en', 'fr'], { tickerMessages: ['de-icing', 'no-such-message', 'de-icing', 'thanks-patience'] });
  assert.deepEqual(plain(b._fidsTickerPicks('YQM')), ['de-icing', 'thanks-patience'], 'known ids, each once');
  assert.deepEqual(plain(b._fidsTickerPicks('yqm')), ['de-icing', 'thanks-patience'], 'the code as the boards hold it');
  assert.deepEqual(plain(b._fidsTickerPicks('YHZ')), [], 'another airport has its own');
  b.updateTicker();
  assert.equal(b.span.style.animationDuration, Math.round(240 * (STANDARD('en').length + 2) / STANDARD('en').length) + 's', 'two more lines, the same pace');
  assert.equal(b._tickerHtml('bagsTicker', '🧳', '  ·  ').split('🧳').length - 1, BS.list('bagsTicker', 'en').length, 'the baggage band stays its own');
  assert.doesNotMatch(b._tickerHtml('bagsTicker', '🧳', '  ·  '), /tk-pick/);
  // the record the worker sent, never a copy kept in a browser
  assert.doesNotMatch(fn('_fidsTickerPicks'), /localStorage|getAirportConfig|fidsDeviceValue/);
  // and the old wrap that put the typed words on the ticker is gone
  const calls = [];
  const win = { updateTicker: () => calls.push('drawn'), localStorage: { getItem: () => 'FREE UPGRADES AT THE DESK', setItem() { throw new Error('nothing is kept'); } } };
  const original = win.updateTicker;
  vm.runInNewContext(UI_OPTIONS, { window: win, localStorage: win.localStorage });
  assert.equal(win.updateTicker, original, 'updateTicker is not wrapped');
  assert.deepEqual(plain(Object.keys(win.UIOptions)), ['applyTicker']);
  win.UIOptions.applyTicker();
  assert.deepEqual(calls, ['drawn']);
  assert.doesNotMatch(UI_OPTIONS.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ''), /fids_ticker_custom|localStorage/);
});

test('a board follows a new pick within one refresh of the airport record', () => {
  // refreshAirportConfig reads the record every ten seconds and applies it when it changed
  assert.match(CORE, /window\._fidsCfgPoll = window\._fidsCfgPoll \|\| setInterval\(function \(\) \{[\s\S]{0,200}refreshAirportConfig\(_code\);[\s\S]{0,60}\}, 10000\);/);
  assert.match(fn('refreshAirportConfig'), /_airportConfigCache\[norm\] = cfg;[\s\S]*applyAirportConfigToBoard\(norm\)/);
  // and applying it draws the ticker again
  assert.match(fn('applyAirportConfigToBoard'), /try \{ if \(typeof updateTicker === 'function'\) updateTicker\(\); \} catch \(eTk\) \{\}/);
});

test('the four lists of messages are one: the server, the boards, the settings page and the old menu', () => {
  const B = vm.runInNewContext('(function () {\n' + TICKER_SRC + '\n})()', { BoardStrings: BS, langs: ['en'], document: {}, window: {} });
  const page = listIn(PAGE, /var TICKER_MESSAGES = (\[[\s\S]*?\n {2}\]);/, 'the messages of the settings page').map((m) => m.value);
  assert.deepEqual([...Object.keys(B.TICKER_PICK_KEYS)].sort(), [...IDS].sort(), 'the boards');
  assert.deepEqual([...page].sort(), [...IDS].sort(), 'the settings page');
  // the old menu names the picks of the airport (cuRenderTicker): an id it
  // did not know would show there as the bare id
  const menu = listIn(MENU_JS, /var _CU_TICKER_NAMES = (\{[\s\S]*?\n\});/, 'the names of the messages in the old menu');
  assert.deepEqual(Object.keys(menu).sort(), [...IDS].sort(), 'the old menu');
  for (const [id, name] of Object.entries(menu)) assert.ok(typeof name === 'string' && name.length > 3 && name !== id, 'the old menu names ' + id);
  assert.equal(new Set(IDS).size, IDS.length);
  assert.ok(IDS.length >= 6 && IDS.length <= 8, 'six to eight ready-made messages');
  for (const id of IDS) assert.match(id, /^[a-z]+(-[a-z]+)+$/, 'an id is a word of code, never words shown: ' + id);
});

test('THE LANGUAGE GUARD: every message is in all nine board languages, each in its own words', () => {
  const B = vm.runInNewContext('(function () {\n' + TICKER_SRC + '\n})()', { BoardStrings: BS, langs: ['en'], document: {}, window: {} });
  for (const [id, key] of Object.entries(B.TICKER_PICK_KEYS)) {
    const e = BS.entry(key);
    assert.ok(e, id + ': ' + key + ' is in the store');
    const holes = (s) => (String(s).match(/\{[A-Z]+\}/g) || []).sort().join(',');
    for (const lg of LANGS) {
      assert.equal(typeof e[lg], 'string', key + ' ' + lg);
      assert.ok(e[lg].trim().length > 2, key + ' ' + lg);
      assert.equal(holes(e[lg]), holes(e.en), key + ' ' + lg + ': the same places to fill');
      if (lg !== 'en') assert.notEqual(e[lg], e.en, key + ' ' + lg + ': not the English left in');
    }
    assert.equal(e.$src.en, 'house', key);
    assert.ok(e.$ctx, key + ' says what it is');
  }
  assert.equal(BS.entry('tickerPickWelcome').en, 'WELCOME TO {CITY}');
  // the words live in the store, nowhere else in the boards
  for (const id of IDS) assert.doesNotMatch(CORE, new RegExp(BS.entry(B.TICKER_PICK_KEYS[id]).en.split(' ').slice(0, 3).join(' ')), 'fids-core.js holds no English copy of ' + id);
  assert.ok(STORE_SRC.includes("tickerPickWinter: { $ctx: 'a ready-made ticker line an airport picks'"));
});

// ═══ THE BOARDS: THE NIGHT LOOK ═══════════════════════════════════════════

const NIGHT_SRC = [
  line(/^var FIDS_DN_LOOKS = \[[^\]]*\];/m, 'the night looks'),
  line(/^var FIDS_DN_TIME = .*;$/m, 'the time of the night look'),
  fn('_fidsDayNightOf'), fn('fidsDayNight'), fn('_fidsDayNightPeriod'), fn('_fidsDayNightTheme'),
  'return { fidsDayNight: fidsDayNight, period: _fidsDayNightPeriod, theme: _fidsDayNightTheme, of: _fidsDayNightOf };'
].join('\n');

// The board's functions with the clock pinned at `iso`, and a TV in another
// zone holding a schedule of its own in the old places.
function night(iso, cache) {
  const at = Date.parse(iso);
  assert.ok(!Number.isNaN(at), iso);
  class Pinned extends Date { constructor(...a) { if (a.length) super(...a); else super(at); } static now() { return at; } }
  const ctx = {
    Date: Pinned, AP, window: {},
    _airportConfigCache: cache || {},
    localStorage: { getItem: (k) => (/^fids_(daynight|customize)_/.test(k) ? JSON.stringify({ enabled: true, day: 'tus-teal', night: 'tus-teal', dayStart: '00:00', nightStart: '00:01', dayNight: { enabled: true } }) : null) },
    fidsSignedIn: () => true, fidsDeviceLook: () => ({ dayNight: { enabled: true, day: 'tus-teal', night: 'tus-teal', dayStart: '00:00', nightStart: '00:01' } }), fidsDeviceValue: () => null
  };
  return vm.runInNewContext('(function () {\n' + NIGHT_SRC + '\n})()', ctx);
}
const SCHEDULE = { enabled: true, day: 'mist', night: 'tus-teal-deep', dayStart: '07:00', nightStart: '19:00' };
const periodAt = (code, iso, dn = SCHEDULE) => night(iso).period(dn, code);

test('the night look is the airport record, the same on every board, and nothing a browser holds', () => {
  const at = '2026-12-17T03:00:00Z';
  assert.deepEqual(plain(night(at, { YQM: { dayNight: SCHEDULE } }).fidsDayNight('YQM')), SCHEDULE);
  assert.deepEqual(plain(night(at, { YQM: { dayNight: SCHEDULE } }).fidsDayNight('yqm')), SCHEDULE);
  assert.equal(night(at, { YQM: { dayNight: SCHEDULE } }).fidsDayNight('YHZ'), null, 'another airport has its own');
  assert.equal(night(at, {}).fidsDayNight('YQM'), null, 'none chosen: none, whatever the browser holds');
  for (const dn of [null, 'on', { ...SCHEDULE, enabled: false }, { ...SCHEDULE, enabled: 'true' }, { ...SCHEDULE, night: 'navy' },
    { ...SCHEDULE, dayStart: '7:00' }, { ...SCHEDULE, nightStart: '07:00' }, { ...SCHEDULE, dayStart: undefined }]) {
    assert.equal(night(at, { YQM: { dayNight: dn } }).fidsDayNight('YQM'), null, JSON.stringify(dn) + ' is no schedule to follow');
  }
  assert.doesNotMatch(fn('fidsDayNight'), /localStorage|fidsDeviceLook|fidsDeviceValue|fidsSignedIn|getAirportConfig/);
  // the theme the board takes: the look of the period, '' for the one in Colours
  assert.equal(night('2026-12-17T03:00:00Z').theme(SCHEDULE, 'YQM'), 'tus-teal-deep');
  assert.equal(night('2026-12-17T15:00:00Z').theme(SCHEDULE, 'YQM'), 'mist');
  assert.equal(night('2026-12-17T15:00:00Z').theme({ ...SCHEDULE, day: '' }, 'YQM'), '', 'the look in Colours by day');
  // and it outranks a theme pinned on the address of a stream screen
  assert.match(fn('applyAirportConfigToBoard'), /if \(typeof _dnT !== 'undefined' && _dnT\) _savedThemeChoice = _savedThemeChoice \|\| _dnT;\n\s*if \(_urlTheme && _ALLOWED_THEMES\[_urlTheme\] && !_savedThemeChoice\) _theme = _urlTheme;/);
});

test('day and night switch at the times of the airport, never of the TV, across midnight', () => {
  // Moncton in December is UTC-4: 07:00 there is 11:00Z, 19:00 is 23:00Z
  assert.equal(periodAt('YQM', '2026-12-17T10:59:00Z'), 'night');
  assert.equal(periodAt('YQM', '2026-12-17T11:00:00Z'), 'day');
  assert.equal(periodAt('YQM', '2026-12-17T22:59:00Z'), 'day');
  assert.equal(periodAt('YQM', '2026-12-17T23:00:00Z'), 'night');
  assert.equal(periodAt('YQM', '2026-12-18T03:59:00Z'), 'night', 'past midnight at the airport');
  assert.equal(periodAt('YQM', '2026-12-18T04:00:00Z'), 'night', 'midnight itself');
  // the same instant is day in Zurich and night in Moncton: each board reads its airport
  assert.equal(periodAt('ZRH', '2026-12-17T06:00:00Z'), 'day');
  assert.equal(periodAt('YQM', '2026-12-17T06:00:00Z'), 'night');
  assert.equal(periodAt('SYD', '2026-12-17T06:00:00Z'), 'day', '17:00 in Sydney');
  assert.equal(periodAt('SYD', '2026-12-17T08:00:00Z'), 'night', '19:00 in Sydney');
  // a night that starts after midnight, and a day that runs across it
  const late = { ...SCHEDULE, dayStart: '06:00', nightStart: '00:30' };
  assert.equal(periodAt('YQM', '2026-12-18T04:15:00Z', late), 'day', '00:15');
  assert.equal(periodAt('YQM', '2026-12-18T04:30:00Z', late), 'night', '00:30');
  assert.equal(periodAt('YQM', '2026-12-18T09:59:00Z', late), 'night', '05:59');
  assert.equal(periodAt('YQM', '2026-12-18T10:00:00Z', late), 'day', '06:00');
  const across = { ...SCHEDULE, dayStart: '20:00', nightStart: '04:00' };
  assert.equal(periodAt('YQM', '2026-12-18T03:59:00Z', across), 'day', '23:59');
  assert.equal(periodAt('YQM', '2026-12-18T04:00:00Z', across), 'day', '00:00');
  assert.equal(periodAt('YQM', '2026-12-18T07:59:00Z', across), 'day', '03:59');
  assert.equal(periodAt('YQM', '2026-12-18T08:00:00Z', across), 'night', '04:00');
  // an airport whose zone the board does not know is not switched by the TV clock
  assert.equal(periodAt('XXX', '2026-12-17T15:00:00Z'), '');
  assert.doesNotMatch(fn('_fidsDayNightPeriod'), /getHours|getMinutes/);
  // every airport of the settings page has its zone on the boards
  const m = { exports: {} }; new Function('window', 'module', PAGE)({}, m);
  for (const [code] of m.exports.lists.AIRPORTS) assert.ok(AP[code] && AP[code].tz, code + ' has a time zone in AP');
});

test('day and night keep the local times of the airport across the clock changes', () => {
  // Moncton springs forward on 8 March 2026 (02:00 AST becomes 03:00 ADT)
  assert.equal(periodAt('YQM', '2026-03-07T22:59:00Z'), 'day', '18:59 AST');
  assert.equal(periodAt('YQM', '2026-03-07T23:00:00Z'), 'night', '19:00 AST');
  assert.equal(periodAt('YQM', '2026-03-09T21:59:00Z'), 'day', '18:59 ADT');
  assert.equal(periodAt('YQM', '2026-03-09T22:00:00Z'), 'night', '19:00 ADT, an hour earlier in UTC');
  // a start inside the hour that is skipped happens at the first minute after it
  const skipped = { ...SCHEDULE, dayStart: '02:30', nightStart: '19:00' };
  assert.equal(periodAt('YQM', '2026-03-08T05:59:00Z', skipped), 'night', '01:59 AST');
  assert.equal(periodAt('YQM', '2026-03-08T06:00:00Z', skipped), 'day', '03:00 ADT');
  // and falls back on 1 November 2026 (02:00 ADT becomes 01:00 AST)
  assert.equal(periodAt('YQM', '2026-10-31T09:59:00Z'), 'night', '06:59 ADT');
  assert.equal(periodAt('YQM', '2026-10-31T10:00:00Z'), 'day', '07:00 ADT');
  assert.equal(periodAt('YQM', '2026-11-02T10:30:00Z'), 'night', '06:30 AST: an hour later in UTC than the day before');
  assert.equal(periodAt('YQM', '2026-11-02T11:00:00Z'), 'day', '07:00 AST');
  assert.equal(periodAt('YQM', '2026-11-01T22:59:00Z'), 'day', '18:59 AST, the day of the change');
  assert.equal(periodAt('YQM', '2026-11-01T23:00:00Z'), 'night', '19:00 AST');
  // the hour that comes twice is read as the clock of the airport reads it
  assert.equal(periodAt('YQM', '2026-11-01T04:30:00Z'), 'night', '01:30 ADT');
  assert.equal(periodAt('YQM', '2026-11-01T05:30:00Z'), 'night', '01:30 AST');
  // Zurich, the other side of the ocean: 29 March 2026 (02:00 CET becomes 03:00 CEST)
  assert.equal(periodAt('ZRH', '2026-03-28T17:59:00Z'), 'day', '18:59 CET');
  assert.equal(periodAt('ZRH', '2026-03-28T18:00:00Z'), 'night', '19:00 CET');
  assert.equal(periodAt('ZRH', '2026-03-30T16:59:00Z'), 'day', '18:59 CEST');
  assert.equal(periodAt('ZRH', '2026-03-30T17:00:00Z'), 'night', '19:00 CEST');
  // and Sydney, where the clocks go back in April: 5 April 2026 (03:00 AEDT becomes 02:00 AEST)
  assert.equal(periodAt('SYD', '2026-04-03T19:59:00Z'), 'night', '06:59 AEDT');
  assert.equal(periodAt('SYD', '2026-04-03T20:00:00Z'), 'day', '07:00 AEDT');
  assert.equal(periodAt('SYD', '2026-04-04T20:59:00Z'), 'night', '06:59 AEST');
  assert.equal(periodAt('SYD', '2026-04-04T21:00:00Z'), 'day', '07:00 AEST');
  // the watchdog crosses each boundary once: a new period, a new key
  const keys = new Set();
  for (let m = 0; m < 24 * 60; m += 15) {
    const t = new Date(Date.parse('2026-03-08T04:00:00Z') + m * 60000).toISOString();
    keys.add(periodAt('YQM', t));
  }
  assert.deepEqual([...keys].sort(), ['day', 'night']);
});

// The minute watchdog of fids-core.js, run with the board functions above,
// the clock pinned and movable, and applyAirportConfigToBoard counted (it
// stamps the period as the real one does, through _fidsDayNightTheme).
const WATCHDOG = upTo(CORE.indexOf("\nsetInterval(function () {\n  try {\n    var iata = String(((document.getElementById('apSel') || {}).value || '')).toUpperCase();\n    if (!iata) return;\n    var dn = fidsDayNight(iata);") + 1, '\n}, 60000);', 'the minute watchdog of the night look');
function watchdog(code, cache, iso) {
  let at = Date.parse(iso);
  class Pinned extends Date { constructor(...a) { if (a.length) super(...a); else super(at); } static now() { return at; } }
  const timers = [], repaints = [];
  let T = null;
  const ctx = {
    Date: Pinned, AP, window: {}, _airportConfigCache: cache,
    document: { getElementById: (id) => (id === 'apSel' ? { value: code } : null) },
    setInterval: (f, ms) => { timers.push({ f, ms }); return timers.length; },
    applyAirportConfigToBoard: (iata) => { repaints.push(iata); T.theme(T.fidsDayNight(iata), iata); }
  };
  T = vm.runInNewContext('(function () {\n' + NIGHT_SRC.replace(/\nreturn \{[^\n]*$/, '') + '\n' + WATCHDOG + '\nreturn { fidsDayNight: fidsDayNight, theme: _fidsDayNightTheme };\n})()', ctx);
  assert.equal(timers.length, 1);
  assert.equal(timers[0].ms, 60000, 'once a minute');
  return { repaints, tick: (n = 1) => { for (let i = 0; i < n; i++) timers[0].f(); }, to: (t) => { at = Date.parse(t); } };
}

test('the minute watchdog repaints once at each boundary, and never for an airport whose zone the board does not know', () => {
  // Moncton: the first minute paints the period, then only a crossing does
  const yqm = watchdog('YQM', { YQM: { dayNight: SCHEDULE } }, '2026-12-17T15:00:00Z');
  yqm.tick(5);
  assert.deepEqual(yqm.repaints, ['YQM'], 'day: painted once, not every minute');
  yqm.to('2026-12-17T23:00:00Z');
  yqm.tick(5);
  assert.deepEqual(yqm.repaints, ['YQM', 'YQM'], 'night: once more at 19:00, then quiet');
  // an airport with no time zone on the boards has no period: nothing to
  // switch, and nothing repainted every minute
  assert.ok(!(AP.XXX && AP.XXX.tz), 'XXX has no time zone');
  const none = watchdog('XXX', { XXX: { dayNight: SCHEDULE } }, '2026-12-17T15:00:00Z');
  assert.ok(none.repaints.length === 0);
  none.tick(10);
  assert.deepEqual(none.repaints, [], 'no repaint without a period');
  // no schedule, or one turned off: nothing either
  for (const cache of [{}, { YQM: { dayNight: { ...SCHEDULE, enabled: false } } }]) {
    const off = watchdog('YQM', cache, '2026-12-17T15:00:00Z');
    off.tick(3);
    assert.deepEqual(off.repaints, [], JSON.stringify(cache));
  }
});
