// ═══════════════════════════════════════════════════════════════════════════
// A DESIGN OF THE STUDIO ON THE REAL BOARD: WHAT IS KEPT, AND WHO PLAYS IT
//
//   the design   base: 'board', changes: {...}, modules: [...]: the board of
//                every day plus a short list of changes
//   the server   (workers/fids-proxy.js) keeps only what is on its lists and
//                refuses the rest with the reason; the board (js/board-design.js
//                check) has the same lists, so what is kept can be drawn
//   the line     says boardDesign, and the TV, the pairing page and
//                the tour stay on the board with design=<id> in its address
//   the board    asks small hooks, and goes on as before without a design:
//                the own choice of the TV, then the design, then the airport
//
// The real worker over a store in memory, the real board functions in stubbed
// windows; nothing leaves this process, passwords are made at run time. What
// each change looks like on the boards: tests/board-design-render.test.js.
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
const CORE = read('fids-current', 'js', 'fids-core.js');
const BOARD = read('fids-current', 'js', 'board-design.js');
const PASS = crypto.randomBytes(12).toString('hex');
const NINE = ['en', 'fr', 'es', 'de', 'it', 'pt', 'ja', 'zh', 'ar'];
const R2 = 'https://pub-e392224bda1a4096843ed05df504ca91.r2.dev';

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
const settle = async (n) => { for (let i = 0; i < (n || 40); i++) await new Promise((r) => setImmediate(r)); };
// one word in all nine languages (each its own, so none is the English left in)
const nine = (en) => Object.fromEntries(NINE.map((l) => [l, l === 'en' ? en : en + ' ·' + l]));

// ═══ THE SERVER, OVER A STORE IN MEMORY ═══════════════════════════════════

function fakeKv() {
  const m = new Map();
  const kv = {
    m, reads: 0,
    async get(k, o) { kv.reads++; if (!m.has(k)) return null; const v = m.get(k); return (o === 'json' || (o && o.type === 'json')) ? JSON.parse(v) : v; },
    async put(k, v) { m.set(k, String(v)); },
    async delete(k) { m.delete(k); },
    async list(o) { const p = (o && o.prefix) || ''; return { keys: [...m.keys()].filter((k) => k.startsWith(p)).sort().map((name) => ({ name })), list_complete: true }; }
  };
  return kv;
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

async function world(makeKv) {
  const mod = await import(WORKER_PATH);
  const kv = (makeKv || fakeKv)();
  const env = { FIDS_USERS: kv, JWT_SECRET: crypto.randomBytes(24).toString('hex') };
  for (const [n, [role, airports]] of Object.entries(PEOPLE)) kv.m.set('user:' + n, JSON.stringify(account(role, airports)));
  kv.m.set('screens', JSON.stringify({ v: 1, screens: SCREENS }));
  // body: an object (sent as JSON) or a string (sent as it is)
  async function call(method, p, body, token) {
    const headers = { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.9' };
    if (token) headers.Authorization = 'Bearer ' + token;
    const sent = body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body);
    const res = await mod.default.fetch(new Request('https://fids-proxy.test' + p, { method, headers, body: sent }), env, { waitUntil() {}, passThroughOnException() {} });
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
  const stored = (key) => (kv.m.has(key) ? JSON.parse(kv.m.get(key)) : null);
  return { kv, call, token, screen, stored };
}

// the lists of the two, read from their sources
const listOf = (src, name) => { const m = new RegExp('\\b' + name + ' = ([\\[{][\\s\\S]*?[\\]}])(?:;|, [A-Z]+ = )').exec(src); assert.ok(m, 'there is ' + name); return new Function('return ' + m[1])(); };

// the board's own reading of a design, in a window with no page
function boardDesign(search, page) {
  const win = { location: { search: search || '', pathname: page || '/fids.html' }, addEventListener() {}, setTimeout() {}, clearTimeout() {} };
  win.window = win; win.URLSearchParams = URLSearchParams;
  vm.createContext(win);
  vm.runInContext(read('fids-current', 'js', 'board-strings.js'), win);
  vm.runInContext(BOARD, win);
  return win.boardDesign;
}

const COLOURS = { bg: '#0c2a26', rowOdd: '#0f3b34', rowEven: '#14493f', text: '#f3f7f2', hdrText: '#ffffff' };
const LIBRARY = { items: [{ id: 'sea', type: 'image', name: 'Sea', url: R2 + '/media-library/sea.jpg' }, { id: 'hills', type: 'image', name: 'Hills', url: R2 + '/media-library/hills.jpg' }, { id: 'clip', type: 'video', name: 'Clip', url: R2 + '/media-library/clip.mp4' }], updatedAt: 1 };
const design = (family, changes, modules, extra) => ({ schema: 'orion.airport-display-studio', schemaVersion: 1, id: family + '-look', name: 'Look', family, base: 'board', changes: { v: 1, ...changes }, modules: modules || [], ...extra });
const at = (id, ap) => '/api/studio/designs/' + (ap || 'YQM') + '/' + id;
const text = (o, m) => ({ id: 'say', type: 'text', place: 'left', span: 1, props: { text: nine('Welcome'), ...o }, ...m });

// every change of the contract, as the Studio sends it and as it is kept
const NIGHT = { enabled: true, day: 'mist', night: 'custom', dayStart: '07:00', nightStart: '19:30' };
const GOOD = {
  fids: {
    langs: ['fr', 'es'], font: 'cabinet-bold', theme: 'mist', customColors: COLOURS, rowSize: 'large', band: '#14665a', logo: { url: R2 + '/media-library/mark.svg', size: 'large' },
    floor: 'pictures', floorPics: ['sea', 'hills'], hideWeather: true, hideGate: true, hideDate: true, tickerMessages: ['de-icing'], dayNight: NIGHT, foot: 'large', corners: 'square'
  },
  gids: { langs: ['ja'], font: 'cabinet-bold', blocks: { aircraft: true, media: true, map: false, order: ['media', 'aircraft', 'map'] }, hideClock: true, bg: { mode: 'custom', pics: ['hills'] } },
  bids: { langs: ['en', 'fr'], font: 'cabinet-bold', customColors: { ...COLOURS, hdr: '#0a5c4a' }, foot: 'small', corners: 'square' }
};
// the video at the bottom of the flight list, and its days (over the new year):
// with the pictures it cannot be, so it is tried on its own
const VIDEO = { floor: 'video', floorVideo: 'clip', floorWhen: { from: '12-20', to: '01-02' } };
// the message bar left out: with messages for it, it cannot be, so it is tried on its own too
const QUIET = { hideTicker: true };
const ADDED = {
  fids: [{ id: 'sky', type: 'box', place: 'left', span: 2, props: { fill: '#102a43' } }, text({ color: '#ffffff', align: 'left' }, { span: 2 }), { id: 'now', type: 'clock', place: 'right', span: 1, props: { showDate: false } }, { id: 'off', type: 'text', enabled: false, place: 'left', span: 3, props: { text: nine('Later') } }],
  gids: [{ id: 'pic', type: 'image', place: 'card', props: { src: R2 + '/media-library/sea.jpg', fit: 'cover' } }, text({}, { place: 'card' })],
  bids: [{ id: 'pic', type: 'image', place: 'middle', span: 2, props: { src: '/logos/airports/yqm.svg' } }]
};

async function studio() {
  const w = await world();
  w.kv.m.set('media-library', JSON.stringify(LIBRARY));
  const admin = await w.token('admin');
  return Object.assign(w, {
    admin,
    put: (doc, ap) => w.call('PUT', at(doc.id, ap), { document: doc }, admin),
    publish: (doc, ap) => w.call('POST', at(doc.id, ap) + '/publish', undefined, admin),
    line: (id, extra) => w.call('PUT', '/api/screens/' + id, { ...SCREENS[id], ...extra }, admin)
  });
}

// ═══ WHAT IS KEPT ═════════════════════════════════════════════════════════

test('the server and the board have the same lists: kinds of board, changes, colours, looks, sizes, places', () => {
  assert.deepEqual(listOf(WORKER, 'STUDIO_CHANGE_KEYS'), listOf(BOARD, 'KEYS'));
  assert.deepEqual(listOf(WORKER, 'STUDIO_CHANGE_COLOURS'), listOf(BOARD, 'COLOURS'));
  assert.deepEqual(listOf(WORKER, 'STUDIO_CHANGE_THEMES'), listOf(BOARD, 'THEMES'));
  assert.deepEqual(listOf(WORKER, 'STUDIO_CHANGE_FLOORS'), listOf(BOARD, 'FLOORS'));
  assert.deepEqual(listOf(WORKER, 'STUDIO_CHANGE_SIZES'), listOf(BOARD, 'SIZES'));
  assert.deepEqual(listOf(WORKER, 'STUDIO_PLACES'), listOf(BOARD, 'PLACES'));
  // the lists here try every change there is
  for (const f of ['fids', 'gids', 'bids']) assert.deepEqual([...new Set(Object.keys(GOOD[f]).concat(f === 'fids' ? Object.keys(VIDEO).concat(Object.keys(QUIET)) : []))].sort(), Array.from(boardDesign().changes(f)).sort(), f);
});

for (const f of ['fids', 'gids', 'bids']) {
  test(f + ': every change is kept as it was sent, each alone and all together, and the board can read what is kept', async () => {
    const w = await studio(), board = boardDesign();
    const keep = async (changes, modules) => {
      const r = await w.put(design(f, changes, modules));
      assert.equal(r.status, 200, JSON.stringify(changes) + ' ' + JSON.stringify(r.json));
      const d = r.json.document;
      assert.equal(d.base, 'board');
      assert.deepEqual(d.changes, { v: 1, ...changes });
      const c = board.check(f, d);
      assert.ok(c.design, 'the board reads it: ' + c.error);
      assert.equal(JSON.stringify(c.design.changes), JSON.stringify(d.changes));
      return d;
    };
    await keep({});
    // some changes go together
    const pairs = { floor: ['floorPics'], floorPics: ['floor'], dayNight: ['customColors'] };
    for (const k of Object.keys(GOOD[f])) await keep(Object.fromEntries(Object.keys(GOOD[f]).filter((x) => x === k || (pairs[k] || []).includes(x)).map((x) => [x, GOOD[f][x]])));
    if (f === 'fids') { await keep({ floor: 'video', floorVideo: 'clip' }); await keep(VIDEO); const { floorPics, ...rest } = GOOD.fids; await keep({ ...rest, ...VIDEO }); }
    if (f === 'fids') { await keep(QUIET); const { tickerMessages, ...rest } = GOOD.fids; await keep({ ...rest, ...QUIET }); }
    const d = await keep(GOOD[f], ADDED[f]);
    // kept in the order of the list, as the Studio keeps them (the clock of a gate stands between its boxes and its background)
    assert.deepEqual(Object.keys(d.changes), listOf(BOARD, 'KEYS')[f].filter((k) => k in d.changes), 'in the order of the list');
    assert.deepEqual(d.modules.map((m) => [m.id, m.type, m.enabled, m.order, m.place, m.span]), ADDED[f].map((m, i) => [m.id, m.type, m.enabled !== false, i, m.place, m.span || 1]));
    const kept = board.check(f, d).design.modules;
    assert.equal(kept.length, ADDED[f].filter((m) => m.enabled !== false).length, 'what is off is not drawn');
    // published and read by a TV: the same changes
    assert.equal((await w.publish(d)).status, 200);
    const tv = (await w.call('GET', '/api/studio/live/YQM/' + d.id)).json;
    assert.deepEqual(tv.document.changes, d.changes); assert.ok(board.check(f, tv.document).design);
  });

  test(f + ': a change, a value or an added thing the board does not have is refused by the server and by the board', async () => {
    const w = await studio(), board = boardDesign();
    const own = f === 'bids' ? { ...COLOURS, hdr: '#0a5c4a' } : COLOURS;
    const other = { fids: ['blocks', 'bg', 'wxIcons', 'rowPalette', 'css', 'hideClock'], gids: ['rowSize', 'foot', 'customColors', 'logo', 'hideWeather', 'hideGate', 'corners'], bids: ['theme', 'rowSize', 'band', 'logo', 'dayNight', 'hideGate', 'hideClock'] }[f];
    const bad = [...other.map((k) => ({ [k]: GOOD.fids[k] || GOOD.gids[k] || 'x' })), { v: 2 }, { langs: ['en', 'fr', 'es'] }, { langs: ['nl'] }, { langs: ['en', 'en'] }, { font: 'comic sans' }];
    if (f !== 'gids') bad.push({ customColors: { ...own, text: 'red' } }, { customColors: { ...own, text: undefined } }, { customColors: { ...own, extra: '#000000' } }, { customColors: { ...own, bg: '#000;}' } }, { foot: 'huge' }, { corners: 'oval' }, { corners: 'rounded' }, { corners: true });
    if (f === 'fids') bad.push({ theme: 'navy' }, { theme: 'custom' }, { rowSize: 3 }, { band: 'url(x)' }, { logo: { url: 'https://example.com/a.png' } }, { logo: { url: R2 + '/media-library/a.mp4' } }, { logo: { size: 'xxl' } }, { logo: { link: 1 } }, { floor: 'pictures' }, { floor: 'earth', floorPics: ['sea'] }, { floorPics: ['sea'] }, { hideWeather: 'yes' },
      { hideGate: 'yes' }, { hideDate: 1 }, { hideTicker: 'true' }, { hideTicker: true, tickerMessages: ['de-icing'] }, { hideTicker: true, tickerMessages: [] },
      { dayNight: { ...NIGHT, enabled: false } }, { dayNight: { ...NIGHT } }, { dayNight: { ...NIGHT, night: 'mist', nightStart: '07:00' } }, { dayNight: { ...NIGHT, night: 'mist', dayStart: '7' } }, { dayNight: { ...NIGHT, night: 'mist', more: 1 } });
    // a video needs its video, and days go with a video only, each a day of the year
    const days = (from, to, more) => ({ ...VIDEO, floorWhen: { from, to, ...more } });
    if (f === 'fids') bad.push({ floor: 'video' }, { floorVideo: 'clip' }, { floor: 'earth', floorVideo: 'clip' }, { floor: 'pictures', floorPics: ['sea'], floorVideo: 'clip' }, { floor: 'video', floorVideo: '../clip' }, { floor: 'video', floorVideo: ['clip'] },
      { floor: 'pictures', floorPics: ['sea'], floorWhen: VIDEO.floorWhen }, { floorWhen: VIDEO.floorWhen }, days('13-01', '01-02'), days('12-20', '02-30'), days('00-10', '01-02'), days('12-1', '01-02'), days('12-20', '01-32'), days(1220, '01-02'),
      days('12-20', undefined), days('12-20', '01-02', { every: 'year' }), { ...VIDEO, floorWhen: ['12-20', '01-02'] }, { ...VIDEO, floorWhen: '12-20' });
    if (f === 'gids') bad.push({ hideClock: 'no' }, { blocks: { aircraft: false } }, { blocks: { media: false } }, { blocks: { map: 'no' } }, { blocks: { order: ['map', 'map', 'media'] } }, { blocks: { clock: true } }, { bg: { mode: 'video' } }, { bg: { mode: 'custom', pics: [] } }, { bg: { mode: 'custom' } });
    for (const c of bad) {
      const r = await w.put(design(f, c));
      assert.equal(r.status, 400, f + ' ' + JSON.stringify(c)); assert.ok(r.json.error.length > 5, 'with the reason');
      assert.ok(board.check(f, design(f, c)).error, 'the board too: ' + JSON.stringify(c));
    }
    const place = f === 'gids' ? 'card' : 'left';
    const mods = [
      [{ id: 'a', type: 'flights', place, props: {} }], [{ id: 'a', type: 'text', place: 'top', props: { text: 'x' } }], [{ id: 'a', type: 'text', place: f === 'gids' ? 'left' : 'card', props: { text: 'x' } }],
      [{ id: 'a', type: 'clock', place, props: {} }, { id: 'b', type: 'clock', place, props: {} }], [{ id: 'a', type: 'box', place, props: { fill: 'teal' } }], [{ id: 'a', type: 'clock', place, props: { color: 'expression(1)' } }],
      [{ id: 'a', type: 'image', place, props: { src: 'https://example.com/x.png' } }], [{ id: 'a', type: 'image', place, props: { src: 'data:image/png;base64,AAAA' } }], [{ id: 'a', type: 'image', place, props: { src: '/logos/../x.png' } }],
      Array.from({ length: 13 }, (_, i) => ({ id: 'm' + i, type: 'text', enabled: false, place, props: { text: 'x' } }))
    ];
    if (f !== 'gids') mods.push([{ id: 'a', type: 'text', place: 'middle', span: 3, props: { text: 'x' } }], [{ id: 'a', type: 'text', place: 'left', span: 2, props: { text: 'x' } }, { id: 'b', type: 'clock', place: 'middle', props: {} }]);
    for (const m of mods) {
      assert.equal((await w.put(design(f, {}, m))).status, 400, f + ' ' + JSON.stringify(m).slice(0, 160));
      assert.ok(board.check(f, design(f, {}, m)).error, 'the board too: ' + JSON.stringify(m).slice(0, 160));
    }
    // the server alone knows what the Studio may say and how long it may be
    const card = f === 'gids', long = (n) => 'W'.repeat(n);
    for (const m of [text({ size: 3 }, { place }), text({}, { place, z: 1 }), text({ align: 'justify' }, { place }), text({ text: nine(long(card ? 161 : 61)) }, { place }), { id: 'a', type: 'clock', place, props: { showDate: 'yes' } }, { id: 'a', type: 'image', place, props: { src: '/logos/a.svg', fit: 'fill' } }]) assert.equal((await w.put(design(f, {}, [m]))).status, 400, JSON.stringify(m).slice(0, 120));
    const fits = await w.put(design(f, {}, [text({ text: long(card ? 160 : 180) }, { place, ...(card ? {} : { span: 3 }) })])); assert.equal(fits.status, 200, JSON.stringify(fits.json));
    assert.equal((await w.put(design(f, {}, [text({ text: '<img src=x onerror=1>' }, { place })]))).status, 400, 'words are plain words');
  });
}

test('a piece shown and round corners, said all the same, are kept and read as the board as it is; the corners are the words of the check-in screens', async () => {
  const w = await studio(), board = boardDesign();
  const Schema = require('../fids-current/js/studio-schema.js');
  for (const [f, changes] of [['fids', { corners: 'round' }], ['fids', { hideGate: false }], ['fids', { hideDate: false, hideTicker: false, tickerMessages: ['de-icing'] }], ['gids', { hideClock: false }], ['bids', { corners: 'round' }]]) {
    const r = await w.put(design(f, changes));
    assert.equal(r.status, 200, f + ' ' + JSON.stringify(changes) + ' ' + JSON.stringify(r.json));
    assert.deepEqual(r.json.document.changes, { v: 1, ...changes });
    const c = board.check(f, r.json.document);
    assert.ok(c.design, 'the board reads it: ' + c.error);
    assert.equal(JSON.stringify(c.design.changes), JSON.stringify(r.json.document.changes));
  }
  // one list of corners for the check-in screens, the boards and the server
  assert.deepEqual(listOf(BOARD, 'CORNERS'), listOf(WORKER, 'STUDIO_CHECKIN_LOOK').corners);
  assert.deepEqual(listOf(BOARD, 'CORNERS'), [...Schema.CHECKIN_LOOK.corners]);
  // refused with the reason: the words of the check-in screens, and the bar
  const oval = await w.put(design('bids', { corners: 'oval' }));
  assert.equal(oval.status, 400); assert.match(oval.json.error, /corners can only be round or square/);
  const quiet = await w.put(design('fids', { hideTicker: true, tickerMessages: ['de-icing'] }));
  assert.equal(quiet.status, 400); assert.match(quiet.json.error, /message bar shown/);
  assert.equal(board.check('fids', design('fids', { hideTicker: true, tickerMessages: ['de-icing'] })).error, 'tickerMessages');
  assert.equal(board.check('fids', design('fids', { hideGate: 'yes' })).error, 'hideGate');
  assert.equal(board.check('bids', design('bids', { corners: 'oval' })).error, 'corners');
});

test('a picture named by its id is one of the library, when the design is saved and again when it is published', async () => {
  const w = await studio(), doc = design('fids', { floor: 'pictures', floorPics: ['sea'] });
  for (const pics of [['gone'], ['clip'], ['sea', 'gone']]) { const r = await w.put({ ...doc, changes: { v: 1, floor: 'pictures', floorPics: pics } }); assert.equal(r.status, 400); assert.match(r.json.error, /library/); }
  assert.match((await w.put(design('gids', { bg: { mode: 'custom', pics: ['gone'] } }))).json.error, /library/);
  assert.equal((await w.put(doc)).status, 200);
  w.kv.m.set('media-library', JSON.stringify({ items: [], updatedAt: 2 }));
  const p = await w.publish(doc); assert.equal(p.status, 400, 'taken out of the library since'); assert.match(p.json.error, /sea/);
});

test('a video at the bottom is a video of the library (MP4 or WebM), when the design is saved and again when it is published', async () => {
  const w = await studio(), film = (id) => design('fids', { floor: 'video', floorVideo: id }), more = { id: 'gif', type: 'video', name: 'Not a film', url: R2 + '/media-library/gif.gif' };
  w.kv.m.set('media-library', JSON.stringify({ ...LIBRARY, items: LIBRARY.items.concat(more, { id: 'web', type: 'video', name: 'W', url: R2 + '/media-library/web.webm' }) }));
  for (const id of ['gone', 'sea', 'gif']) { const r = await w.put(film(id)); assert.equal(r.status, 400, id); assert.match(r.json.error, /video in the library/); }
  for (const id of ['clip', 'web']) assert.equal((await w.put(film(id))).status, 200, id);
  assert.equal((await w.publish(film('clip'))).status, 200);
  w.kv.m.set('media-library', JSON.stringify(LIBRARY));
  assert.equal((await w.publish(film('web'))).status, 400, 'taken out of the library since');
  // a library that cannot be read changes nothing
  w.kv.m.set('media-library', '{');
  assert.equal((await w.put(film('clip'))).status, 500);
});

test('the days of a video: the first and the last are in, over the new year too, by the clock of the airport', () => {
  const board = boardDesign(), within = board.within;
  const wrap = { from: '12-20', to: '01-02' }, xmas = { from: '12-01', to: '12-26' }, one = { from: '02-29', to: '02-29' };
  for (const d of ['12-20', '12-25', '12-31', '01-01', '01-02']) assert.equal(within(wrap, d), true, 'in ' + d);
  for (const d of ['12-19', '01-03', '06-15', '11-30']) assert.equal(within(wrap, d), false, 'out ' + d);
  for (const d of ['12-01', '12-21', '12-26']) assert.equal(within(xmas, d), true, d);
  for (const d of ['11-30', '12-27', '01-01']) assert.equal(within(xmas, d), false, d);
  assert.deepEqual(['02-28', '02-29', '03-01'].map((d) => within(one, d)), [false, true, false], 'one day');
  assert.equal(within(undefined, '07-04'), true, 'no days given: every day');
  // the day at the airport, not where the screen or the server is: 03:59 UTC on
  // the 21st is still the 20th in Moncton, and the 21st in Tokyo
  const at = Date.parse('2026-12-21T03:59:00Z');
  assert.equal(board.dayIn('America/Moncton', at), '12-20'); assert.equal(board.dayIn('Asia/Tokyo', at), '12-21'); assert.equal(board.dayIn('America/Moncton', at + 60000), '12-21');
  assert.equal(within({ from: '12-21', to: '12-26' }, board.dayIn('America/Moncton', at)), false, 'so a video from the 21st is not on yet in Moncton');
  assert.equal(board.dayIn('Pacific/Kiritimati', Date.parse('2026-12-31T10:30:00Z')), '01-01', 'a new year first there');
  assert.match(board.dayIn('', at), /^\d\d-\d\d$/, 'no zone known: the day of this computer');
  // the Studio says the days as people say them, and keeps a day in its month
  const Studio = require('../fids-current/js/studio-board.js');
  assert.equal(Studio.daysLine(xmas), 'Shows every year from Dec 1 to Dec 26.'); assert.equal(Studio.daysLine(wrap), 'Shows every year from Dec 20 to Jan 2.'); assert.equal(Studio.daysLine(undefined), 'Shows every day.');
  assert.deepEqual([Studio.dayMoved('01-31', 2, 0), Studio.dayMoved('03-31', 4, 0), Studio.dayMoved('12-20', 0, 5), Studio.dayMoved('02-10', 0, 29)], ['02-29', '04-30', '12-05', '02-29']);
  const start = Studio.firstDays(new Date(2026, 11, 21, 12).getTime()); assert.deepEqual(start, { from: '12-21', to: '01-03' }, 'today and the 13 days after it');
  for (const d of [start.from, start.to]) assert.ok(board.check('fids', design('fids', { ...VIDEO, floorWhen: start })).design, d);
});

test('a board in languages the added words do not have shows them in the ones they have, marked as such, never an empty place', () => {
  const src = read('fids-current', 'js', 'board-design.js'), BS = require('../fids-current/js/board-strings.js');
  const words = (AP, langs, said) => new Function('BoardStrings', 'APT', 'langs', src.slice(src.indexOf('  function clean(v)'), src.indexOf('  function clockHtml(m)')) + 'return wordsHtml;')(BS, AP, langs)({ text: said });
  const shown = (...given) => [...words(...given).matchAll(/lang="(\w+)"( dir="rtl")?>([^<]*)</g)].map((m) => [m[1], m[2] ? 'rtl' : '', m[3]]);
  const both = { en: 'Welcome', fr: 'Bienvenue' };
  assert.deepEqual(shown('YQM', ['en', 'fr'], both), [['en', '', 'Welcome'], ['fr', '', 'Bienvenue']]);
  assert.deepEqual(shown('YQM', ['en', 'es'], both), [['en', '', 'Welcome']]);
  assert.deepEqual(shown('YQM', ['ja', 'ar'], both), [['en', '', 'Welcome'], ['fr', '', 'Bienvenue']]);
  assert.deepEqual(shown('YUL', ['es', 'de'], both), [['fr', '', 'Bienvenue'], ['en', '', 'Welcome']], 'French first in Quebec');
  assert.deepEqual(shown('YQM', ['en', 'fr'], { es: 'Hola', ar: 'مرحبا' }), [['es', '', 'Hola'], ['ar', 'rtl', 'مرحبا']], 'each in its own direction');
  assert.deepEqual(shown('YQM', ['en', 'fr'], {}), []);
  const same = { en: 'Information', fr: 'Information' };
  assert.deepEqual(shown('YQM', ['en', 'fr'], same), [['en', '', 'Information']]);
  assert.deepEqual(shown('YQM', ['es', 'pt'], same), [['en', '', 'Information']], 'the same word stands once here too');
});

test('a second reading of the picture library that fails takes away none of the pictures the board has', async () => {
  const src = read('fids-current', 'js', 'board-design.js'), a = { id: 'a' }, b = { id: 'b' }, c = { id: 'c' };
  const library = (again) => { const asked = []; const libraryFor = new Function('loadMediaLibrary', src.slice(src.indexOf('  var freshAt = {};'), src.indexOf('  function libraryUrls(')) + 'return libraryFor;')((force) => { asked.push(!!force); return force ? again() : Promise.resolve({ items: [a, b] }); }); return { asked, ids: (l) => libraryFor(l).then((x) => x.items.map((i) => i.id)) }; };
  // (the loader answers with an empty list when the server does not answer)
  for (const fails of [() => Promise.resolve({ items: [] }), () => Promise.resolve(null), () => Promise.reject(new Error('no'))]) {
    const l = library(fails); assert.deepEqual(await l.ids(['a', 'b', 'c']), ['a', 'b']); assert.deepEqual(l.asked, [false, true]);
  }
  const l = library(() => Promise.resolve({ items: [a, b, c] })); assert.deepEqual(await l.ids(['a', 'c']), ['a', 'b', 'c']);
  assert.deepEqual(await library(() => assert.fail('not asked')).ids(['a']), ['a', 'b'], 'nothing is missing: read once');
});

test('a design is published with its added words in the languages of its board, its own or the airport\'s, and with words', async () => {
  const w = await studio();
  // YQM shows English and French; a design can name others
  for (const [words, langs, lacks] of [['Welcome', null, ['en', 'fr']], [{ en: 'Welcome' }, null, ['fr']], [{ es: 'Hola' }, null, ['en', 'fr']], ['', null, ['en', 'fr']], [{ en: 'Welcome', fr: 'Bienvenue' }, ['en', 'es'], ['es']], [nine('Welcome'), null, []], [{ en: 'Welcome', fr: 'Bienvenue' }, null, []], [{ en: 'Welcome', es: 'Hola' }, ['en', 'es'], []]]) {
    const doc = design('fids', langs ? { langs } : {}, [text({ text: words })]);
    if (!lacks.length) { assert.equal((await w.put(doc)).status, 200); assert.equal((await w.publish(doc)).status, 200, JSON.stringify([words, langs])); w.kv.m.delete('studio:live:YQM:' + doc.id); continue; }
    assert.equal((await w.put(doc)).status, 200, 'a draft may wait for its words');
    const p = await w.publish(doc); assert.equal(p.status, 422, JSON.stringify(p.json)); assert.equal((await w.call('GET', '/api/studio/live/YQM/' + doc.id)).status, 404);
    assert.deepEqual(p.json.missing.map((m) => m.missing), [lacks], JSON.stringify([words, langs]));
  }
});

test('added words with nothing typed yet: saved, opened again in the Studio and shown on the board; only a TV asks for them', async () => {
  const w = await studio(), Studio = require('../fids-current/js/studio-board.js'), Schema = require('../fids-current/js/studio-schema.js');
  for (const family of ['fids', 'gids', 'bids']) {
    const r = await w.put(design(family, {}, [text({ text: {} }, { place: family === 'gids' ? 'card' : 'left' })])); assert.equal(r.status, 200, JSON.stringify(r.json));
    const opened = Studio.normalize(r.json.document, Schema.normalizeDocument);
    assert.deepEqual(opened.modules[0].props.text, {}, family);
    assert.ok(boardDesign().check(family, opened).design, family + ': the board shows it: ' + JSON.stringify(boardDesign().check(family, opened)));
    assert.equal((await w.put(opened)).status, 200, 'and it can be saved again');
    assert.equal((await w.publish(opened)).status, 422, 'a TV needs the words');
  }
  // a copy this computer kept without any
  const bare = Studio.normalize(design('fids', {}, [{ id: 'say', type: 'text', place: 'left', span: 1, props: {} }]), Schema.normalizeDocument);
  assert.ok(boardDesign().check('fids', bare).design);
});

test('hidden marks that turn the order of letters round are taken out of what is typed; the words stay', async () => {
  const w = await studio(), turn = String.fromCharCode(0x202e), end = String.fromCharCode(0x202c), one = String.fromCharCode(0x2066), off = String.fromCharCode(0x2069), join = String.fromCharCode(0x200f);
  const r = await w.put(design('fids', {}, [text({ text: { ...nine('Gate'), en: 'Gate ' + turn + '12' + end + ' open', ar: one + 'باب' + off + join + ' 12' } })]));
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const kept = r.json.document.modules[0].props.text;
  assert.equal(kept.en, 'Gate 12 open'); assert.equal(kept.ar, 'باب' + join + ' 12', 'the mark Arabic is typed with stays');
});

test('the added card of a gate is held as long as every slide of its deck: 22 seconds', () => {
  const floors = CORE.match(/Math\.max\((\d+), (?:_getGateAdDwellMs\(|dwell\)|initDwell\))/g) || [];
  assert.ok(floors.length >= 3 && floors.every((f) => /^Math\.max\(22000,/.test(f)), floors.join(' '));
  assert.match(BOARD, /CARD_MS = 22000\b/);
});

test('a picture block may wait for its picture in a draft, and is not published without one', async () => {
  const w = await studio(), board = boardDesign();
  for (const f of ['fids', 'gids', 'bids']) {
    const pic = { id: 'pic', type: 'image', place: f === 'gids' ? 'card' : 'left', span: 1, props: {} }, doc = design(f, {}, [pic]);
    const r = await w.put(doc); assert.equal(r.status, 200, 'a draft');
    assert.ok(board.check(f, r.json.document).error, 'a TV would go back to its usual board');
    const p = await w.publish(doc); assert.equal(p.status, 422, f + ' ' + JSON.stringify(p.json)); assert.deepEqual(p.json.missing.map((m) => [m.module, m.prop]), [['pic', 'src']]);
    assert.equal((await w.put(design(f, {}, [{ ...pic, enabled: false }]))).status, 200); assert.equal((await w.publish(doc)).status, 200, 'one that is off is not on the board');
  }
});

test('a board design is a flight list, a gate or a belt, without states of its own; what it is made on never changes once it is published', async () => {
  const w = await studio();
  assert.equal((await w.put(design('fids', {}, [], { base: 'player' }))).status, 400);
  assert.equal((await w.put({ ...design('fids', { font: 'cabinet-bold' }), base: undefined })).status, 400, 'changes need the board under them');
  assert.equal((await w.put({ ...design('fids', {}), family: 'checkin' })).status, 400);
  assert.equal((await w.put(design('fids', {}, [], { scenes: [{ id: 'empty' }] }))).status, 400);
  const doc = design('fids', { theme: 'mist' });
  assert.equal((await w.put(doc)).status, 200); assert.equal((await w.publish(doc)).status, 200);
  const turned = { ...doc, base: undefined, changes: undefined };
  const r = await w.put(turned); assert.equal(r.status, 409, JSON.stringify(r.json)); assert.match(r.json.error, /new design/);
  assert.equal((await w.put(design('fids', { theme: 'tus-teal' }))).status, 200, 'its changes do');
  // the list of designs says what each is made on
  assert.equal((await w.call('GET', '/api/studio/designs/YQM', undefined, w.admin)).json.docs[doc.id].base, 'board');
});

// ═══ WHO PLAYS IT ═════════════════════════════════════════════════════════

test('the line of a TV says the design is played on the board, for as long as it names it', async () => {
  const w = await studio(), doc = design('fids', { theme: 'mist' });
  await w.put(doc); await w.publish(doc);
  assert.equal((await w.line('HALL22', { design: doc.id })).status, 200);
  const line = async () => (await w.call('GET', '/api/screens/HALL22')).json;
  // under a name of its own, kept and sent: what is older than it plays what
  // `design` names in the Studio player, and nothing of this one would show
  const only = (l, how) => { assert.equal(l.boardDesign, doc.id, how); for (const key of ['design', 'designBase']) assert.equal(key in l, false, how + ': ' + key); };
  only(await line(), 'sent'); only(w.screen('HALL22'), 'kept');
  assert.equal((await w.line('HALL22', { name: 'Hall by the door' })).status, 200);
  only(await line(), 'another save of the line keeps it'); only(w.screen('HALL22'), 'kept again');
  // the signed-in pages read and write it as any design
  const listed = (await w.call('GET', '/api/screens', undefined, w.admin)).json.screens.HALL22;
  assert.deepEqual([listed.design, listed.designBase, 'boardDesign' in listed], [doc.id, 'board', false]);
  const saved = (await w.line('HALL22', { name: 'Hall' })).json.screen; assert.deepEqual([saved.design, saved.designBase, 'boardDesign' in saved], [doc.id, 'board', false]);
  // another TV is saved, or forgotten: this line keeps it
  assert.equal((await w.line('HALL33', { name: 'Hall three', airport: 'YQM', board: 'fids', gate: '' })).status, 200); only(w.screen('HALL22'), 'another TV is saved');
  assert.equal((await w.call('DELETE', '/api/screens/HALL33', undefined, w.admin)).status, 200); only(w.screen('HALL22'), 'another TV is forgotten');
  assert.equal((await w.line('HALL22', { design: '' })).status, 200); assert.equal((await line()).boardDesign, undefined); assert.equal(w.screen('HALL22').boardDesign, undefined);
  await w.line('HALL22', { design: doc.id });
  assert.equal((await w.call('DELETE', at(doc.id), undefined, w.admin)).status, 200);
  assert.equal((await line()).boardDesign, undefined); assert.equal(w.screen('HALL22').boardDesign, undefined, 'deleted: the usual board');
});

test('the TV, the pairing page and the tour stay on the board with the design in the address, and never go to the Studio player for it', () => {
  const line = { claimed: true, airport: 'YQM', board: 'fids', gate: '', belt: '', boardDesign: 'sea-look' };
  const drift = (search, doc) => {
    const box = { URLSearchParams, Date, JSON, Number, localStorage: mem({ oc_screen_design_off: JSON.stringify({ id: 'HALL22', design: 'sea-look', at: Date.now() }) }), window: { location: { pathname: '/fids.html', search } } };
    vm.createContext(box);
    vm.runInContext(lift(CORE, '_fidsScreenBoardPage') + lift(CORE, '_fidsScreenDrift') + '\nvar FIDS_SCREEN_DESIGN_OFF_MS = 600000;\nthis.drift = _fidsScreenDrift;', box);
    return box.drift(doc, 'HALL22');
  };
  const here = '/fids.html?ap=YQM&screen=HALL22';
  assert.equal(drift('?ap=YQM&screen=HALL22', line), here + '&design=sea-look', 'a note of the player does not keep it off');
  assert.equal(drift('?ap=YQM&screen=HALL22&design=sea-look', line), '', 'it is there');
  assert.equal(drift('?ap=YQM&screen=HALL22&design=sea-look', { ...line, boardDesign: 'hill-look' }), here + '&design=hill-look');
  assert.equal(drift('?ap=YQM&screen=HALL22&design=sea-look', { ...line, boardDesign: undefined }), here, 'taken off the line: the usual board');
  assert.equal(drift('?ap=YQM&screen=HALL22', { ...line, boardDesign: '<x>' }), '', 'not a design id');
  const pair = { ID: 'HALL22', localStorage: mem(), JSON, Date, Number };
  vm.createContext(pair); vm.runInContext(lift(read('fids-current', 'screen.html'), 'boardUrl') + '\nthis.url = boardUrl;', pair);
  assert.equal(pair.url(line), here + '&design=sea-look');
  assert.match(pair.url({ ...line, boardDesign: undefined, design: 'sea-look' }), /^\/studio\/player\.html/, 'a design of the player still goes there');
  assert.match(lift(read('fids-current', 'rotate.html'), 'checkHome'), /if \(typeof doc\.boardDesign === 'string' && \/\^\[A-Za-z0-9_-\]\{3,64\}\$\/\.test\(doc\.boardDesign\)\) u \+= '&design=' \+ encodeURIComponent\(doc\.boardDesign\);\s*else if \(typeof doc\.design/);
});

test('the band colour of a design stays when the search for the colours of the airport logo ends after it', () => {
  const start = (logo) => {
    const s = { logo, design: null, timers: [], reads: [], did: [] };
    const box = { window: { boardDesign: { band: () => s.design } }, setTimeout: (f) => { s.timers.push(f); },
      _fidsAirportLogoUrl: () => s.logo, _fidsLogoPaletteCached: () => null, _fidsLogoPaletteRead: (ap, url, cb) => { s.reads.push(cb); },
      _applyBandPalette: (p) => s.did.push(p), _clearBandPalette: () => s.did.push('usual'), _bandPaletteBusy: {} };
    vm.createContext(box);
    vm.runInContext(lift(CORE, '_fidsDesignBand') + lift(CORE, '_autoBandPalette') + '\nthis.go = _autoBandPalette;', box);
    s.go = () => box.go('YQM'); s.run = () => { while (s.timers.length) s.timers.shift()(); };
    return s;
  };
  const green = ['#0d423a', '#14665a', '#14665a', '#0d423a'], own = ['#111111', '#222222', '#333333', '#444444'];
  // an airport with no logo: the search ends by giving the usual band back
  let s = start(''); s.go(); s.run(); assert.deepEqual(s.did, ['usual']);
  s = start(''); s.go(); s.timers.shift()(); s.design = green; s.run(); assert.deepEqual(s.did, [], 'a design came meanwhile');
  // an airport with a logo: its colours are read on their own time
  s = start('https://x.test/logo.png'); s.go(); s.reads[0](own); assert.deepEqual(s.did, [own]);
  for (const read of [own, null]) { s = start('https://x.test/logo.png'); s.go(); s.design = green; s.reads[0](read); assert.deepEqual(s.did, [], 'read after the design: ' + read); }
});

test('who wins: the address, the own choice of the TV, the design, the airport, the usual', () => {
  const win = { location: { search: '' }, URLSearchParams }; win.window = win;
  vm.createContext(win); vm.runInContext(read('fids-current', 'js', 'board-strings.js'), win);
  const langs = (o) => { const r = win.BoardStrings.resolveLangs({ iata: 'YQM', search: '', ...o }); return r.source + ' ' + Array.from(r.langs).join(); };
  assert.equal(langs({ search: '?lang=de', screen: 'it', design: ['es'], saved: ['fr'] }), 'url de');
  assert.equal(langs({ screen: 'it', design: ['es'], saved: ['fr'] }), 'screen it');
  assert.equal(langs({ design: ['es', 'ja'], saved: ['fr'] }), 'design es,ja');
  assert.equal(langs({ saved: ['fr'] }), 'saved fr');
  // the background of an empty gate
  const bg = (own, des) => { const b = { window: { fidsScreenChoices: { bg: () => own }, boardDesign: { bg: () => des } } }; vm.createContext(b); vm.runInContext(lift(CORE, '_fidsTvBg') + '\nthis.f = _fidsTvBg;', b); const r = b.f(); return r && r.mode; };
  assert.equal(bg({ mode: 'photo' }, { mode: 'custom', pics: ['a'] }), 'photo'); assert.equal(bg(null, { mode: 'custom', pics: ['a'] }), 'custom'); assert.equal(bg(null, null), null);
  // the boxes of a gate
  const boxes = (own, des) => { const b = { window: { fidsScreenChoices: { blocks: () => own }, boardDesign: { blocks: () => des } }, localStorage: mem() }; vm.createContext(b); vm.runInContext(read('fids-current', 'js', 'gids-layout.js'), b); const g = b.window.GIDSBlocks.get(); return Array.from(g.order).filter((k) => g.enabled[k]).join(); };
  const turned = { map: false, order: ['media', 'map', 'aircraft'] };
  assert.equal(boxes(null, null), 'aircraft,media,map'); assert.equal(boxes(null, turned), 'media,aircraft');
  assert.equal(boxes({ aircraft: true, media: false, map: true, order: ['map', 'aircraft', 'media'] }, turned), 'map,aircraft', 'its own line first');
});

test('with no design in the address the hooks change nothing: the same record, no question asked', () => {
  for (const s of ['', '?ap=YQM', '?ap=YQM&design=../x', '?ap=YQM&design=ab']) {
    const b = boardDesign(s), rec = Object.freeze({ iata: 'YQM', theme: 'mist' });
    assert.equal(b.on, false, s); assert.equal(b.id, ''); assert.equal(b.cfg('YQM', rec), rec, 'the very same record'); assert.equal(b.cfg('YQM', null), null);
    for (const f of ['langs', 'blocks', 'bg', 'band', 'footEl']) assert.ok(!b[f](), f);
  }
  assert.equal(boardDesign('?ap=YQM&design=sea-look').id, 'sea-look');
  // without the file, or when it fails, the record goes through as it is
  const box = { window: {} }; vm.createContext(box); vm.runInContext(lift(CORE, '_fidsDesignCfg') + '\nthis.f = _fidsDesignCfg;', box);
  const rec = {}; assert.equal(box.f('YQM', rec), rec); box.window.boardDesign = { cfg() { throw new Error('x'); } }; assert.equal(box.f('YQM', rec), rec);
});

test('a design with colours of its own, or a night look, takes the row colours picked for the airport off its boards', () => {
  const src = read('fids-current', 'js', 'board-design.js'), at = src.indexOf('  function cfg(norm, base) {');
  assert.ok(at > 0);
  const cfg = (changes, base, family = 'fids') => new Function('D', 'STUDIO', 'FAMILY', 'live', 'copy', 'logoReads', 'plain', 'kept', src.slice(at, src.indexOf('\n  }\n', at) + 4) + '\nreturn cfg;')(
    { changes }, false, family, () => true, (x) => JSON.parse(JSON.stringify(x)), () => true, (x) => !!x && typeof x === 'object' && !Array.isArray(x), () => null)('YQM', base);
  const picked = Object.freeze({ way: 'own', option: 'own' }), rec = Object.freeze({ theme: '', rowPalette: '', rowColours: picked, font: 'bricolage' });
  const paint = { bg: '#101010', rowOdd: '#202020', rowEven: '#303030', text: '#ffffff', hdrText: '#ffffff' };
  for (const [what, changes] of Object.entries({ 'a ready look': { theme: 'mist' }, 'the usual look by name': { theme: 'tus-teal' }, 'own colours': { theme: 'custom', customColors: paint }, 'colours alone': { customColors: paint }, 'day and night': { dayNight: NIGHT } })) {
    const out = cfg(changes, rec);
    assert.equal(out.rowColours, null, what);
    assert.equal(rec.rowColours, picked, 'the record of the airport itself stays');
  }
  // a design that says nothing of the colours has those of the airport
  for (const changes of [{}, { font: 'inter' }, { rowSize: 'large', hideWeather: true }, { floor: 'classic' }]) assert.equal(cfg(changes, rec).rowColours, picked, JSON.stringify(changes));
});

test('the three boards load the file before the engine, with the same stamp, and the preview never asks for live flights', () => {
  for (const p of ['fids.html', 'gids.html', 'bids.html']) {
    const html = read('fids-current', p), a = /<script[^>]*src="js\/board-design\.js\?v=(\d+)"/.exec(html), b = /<script[^>]*src="js\/fids-core\.js\?v=(\d+)"/.exec(html);
    assert.ok(a && b && a.index < b.index, p); assert.equal(a[1], b[1], p + ': one stamp');
  }
  const body = CORE.slice(CORE.indexOf('async function fetchLive('), CORE.indexOf('async function fetchLive(') + 900);
  assert.match(body, /if \(window\.boardDesign && window\.boardDesign\.studio\) \{ LIVE_MODE = false; window\._fidsBoardIsDemo = true; return; \}/);
});

test('a preview reads the files of its own site wherever the site stands, and looks up no flight, aircraft or hotel', () => {
  const at = BOARD.indexOf('function mayAsk(u, how) {'), rule = BOARD.slice(at, BOARD.indexOf('\n  }\n', at) + 4);
  // the address of every day, and that of the try-out of a change
  for (const site of ['https://fids.orionconnected.com', 'https://a-change-fids.n-leblanc1984.workers.dev']) {
    const may = new Function('root', 'URL', rule + '; return mayAsk;')({ location: { origin: site, href: site + '/fids.html?ap=YQM&studio=1' } }, URL);
    for (const own of ['menu.html', '/earth/v1/earth.js', '/logos/a.svg', '/logoimg?u=x', '/data/gates/YQM.json']) assert.equal(may(own), true, site + ' ' + own);
    for (const no of ['/flights/YQM', '/proxy/x', '/adsb/x', '/miafids', '/data/hotels/yqm.json']) assert.equal(may(no), false, site + ' ' + no);
    const server = 'https://' + 'fids-proxy.n-leblanc1984.workers.dev';
    assert.equal(may(server + '/api/airport-config/YQM'), true);
    for (const no of ['/yqm/flights/departures', '/adsb/x', '/fr24/x', '/wx', '/']) assert.equal(may(server + no), false, no);
    assert.equal(may(server + '/api/airport-config/YQM', { method: 'PUT' }), false, 'it writes nothing');
  }
});
