// ═══════════════════════════════════════════════════════════════════════════
// THE EDITOR OF THE REAL BOARDS, USED AS A PERSON USES IT
//
// The Studio (studio/index.html) in headless Chrome, with the real board page
// in its frame. Every change a design may hold (js/board-design.js KEYS) has a
// control here: it is pressed, and what it did is read in three places: the
// message the board got, the design this browser keeps, and the design the
// server took (the real worker over a store in memory). Then it is taken back.
//
//   the lists      the editor offers what the contract, the settings page and
//                  the server know, nothing else, with words for every refusal
//   the start      real boards on the cards; nothing is kept before a change
//   the changes    every key of the three boards, Back to the usual, Undo, Redo
//   the additions  a place, a width, a height, taken out again
//   what is said   notes next to the choice, a refused design never stays
//   the way back   Esc, the Back button of the browser, keys on the picture
//   the TV         the line of the TV says which board plays the design
//   older designs  open as before, and say what they are
//
// Nothing leaves this process: the pages come from a server of its own, every
// other request is answered here or refused. Passwords are made at run time.
// The second half is skipped with no Chrome.
// ═══════════════════════════════════════════════════════════════════════════
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');

const REPO = path.resolve(__dirname, '..');
const ROOT = path.join(REPO, 'fids-current');
const read = (...p) => fs.readFileSync(path.join(REPO, ...p), 'utf8');
const Board = require('../fids-current/js/studio-board.js');
const Schema = require('../fids-current/js/studio-schema.js');
const Strings = require('../fids-current/js/board-strings.js');
const CONTRACT = read('fids-current', 'js', 'board-design.js');
const SETTINGS = read('settings-site', 'public', 'settings.js');
const R2 = 'https://pub-e392224bda1a4096843ed05df504ca91.r2.dev/media-library/';
const NINE = ['en', 'fr', 'es', 'de', 'it', 'pt', 'ja', 'zh', 'ar'];
const plain = (value) => JSON.parse(JSON.stringify(value));
const AIR = { iata: 'YQM', name: 'Greater Moncton', timezone: 'America/Moncton', host: 'yqm.orionconnected.com', source: 'query' };
const listOf = (src, name) => { const m = new RegExp('\\b' + name + ' = ([\\[{][\\s\\S]*?[\\]}])(?:;|, [A-Z]+ = )').exec(src); assert.ok(m, 'there is ' + name); return new Function('return ' + m[1])(); };
const board = (family, changes, modules) => Board.normalize({ ...Board.newDocument(Schema, { airport: AIR, family, name: 'A' }), changes: { v: 1, ...changes }, modules: modules || [] }, Schema.normalizeDocument);
const part = (type, place, span, props) => ({ id: type + '-' + place, type, enabled: true, order: 0, place, span, props: props || (type === 'box' ? { fill: '#1668c4' } : type === 'text' ? { text: { en: 'Hello' } } : {}) });

// ═══ THE LISTS ════════════════════════════════════════════════════════════

test('the editor keeps the keys of the contract, and has a page for each one', () => {
  const keys = listOf(CONTRACT, 'KEYS');
  for (const family of Board.FAMILIES) assert.deepEqual(['v'].concat(Board.KEYS[family]).sort(), keys[family].slice().sort(), family);
  assert.deepEqual(plain(Board.COLOUR_KEYS), listOf(CONTRACT, 'COLOURS'));
  // every part the board can name is a part a person can read
  for (const [, part] of CONTRACT.matchAll(/\['([a-z]+)', '#[^']+', \[/g)) if (part !== 'foot') assert.ok(Board.FAMILIES.some((f) => Board.PARTS[f][part]), 'a name for ' + part);
});

test('looks, letters and messages are those of the settings page', () => {
  for (const { value, label, paint } of Board.LOOKS) {
    const line = SETTINGS.split('\n').find((x) => x.includes("{ value: '" + value + "'") && x.includes('paint: {')) || '';
    for (const key of Board.COLOUR_KEYS.fids) assert.ok(line.includes(key + ": '" + paint[key] + "'"), label + ' has the ' + key + ' of the settings page');
  }
  assert.deepEqual(Board.LOOKS.map((look) => look.value).concat('custom').sort(), listOf(CONTRACT, 'THEMES').sort());
  const fonts = Board.LETTERS.flatMap((group) => group.cuts.map((cut) => cut[0]));
  for (const font of fonts) assert.ok(SETTINGS.includes("'" + font + "'"), 'the settings page has the letters ' + font);
  assert.equal(new Set(fonts).size, fonts.length);
  for (const [id] of Board.MESSAGES) assert.ok(SETTINGS.includes("'" + id + "'"), 'the settings page has the message ' + id);
});

test('a refusal is said in words for every key, never as a code', () => {
  const reasons = ['design', 'version', 'unknown thing', 'customColors.text', 'module 2', 'modules', ...Object.values(listOf(CONTRACT, 'KEYS')).flat()];
  for (const reason of reasons) {
    const line = Board.refusedLine(reason);
    assert.match(line, /^The board cannot show that [a-z ]+, so nothing was changed\.$/);
    assert.doesNotMatch(line, /[A-Z][a-z]*[A-Z]|unknown|module/);
  }
  // each change has a word of its own; what nobody can name is a change
  for (const key of new Set(Object.values(listOf(CONTRACT, 'KEYS')).flat().filter((k) => k !== 'v'))) assert.doesNotMatch(Board.refusedLine(key), /that change,/, key);
  for (const other of ['design', 'version', 'unknown thing', '']) assert.match(Board.refusedLine(other), /that change,/, other);
});

test('the ready sets of the belt read without a correction, and own colours begin that way too', () => {
  for (const { label, paint } of Board.BELT_LOOKS) {
    for (const row of ['rowOdd', 'rowEven']) assert.ok(Board.apart(paint.text, paint[row]) >= 4.5, label + ' ' + row);
    assert.ok(Board.apart(paint.hdrText, paint.hdr) >= 4.5, label + ' titles');
  }
  for (const { label, paint } of Board.LOOKS) {
    const own = Board.readable(paint);
    for (const row of ['rowOdd', 'rowEven']) assert.ok(Board.apart(own.text, own[row]) >= 4.5, label + ' ' + row);
  }
  const dark = { bg: '#000000', rowOdd: '#101010', rowEven: '#202020', text: '#ffffff', hdrText: '#ffffff' };
  assert.deepEqual(Board.readable(dark), dark, 'what reads is left as it is');
});

test('the ready set Dark is darker than every other one and than the board of Moncton, and all of it reads', () => {
  const dark = Board.DARK.paint, light = (hex) => Board.apart(hex, '#000000');
  assert.equal(Board.DARK.label, 'Dark');
  assert.deepEqual(Object.keys(dark), plain(Board.COLOUR_KEYS.fids), 'whole colours, as a design keeps them');
  for (const { label, paint } of Board.LOOKS.concat({ label: 'Moncton', paint: RECORD.customColors })) for (const key of ['bg', 'rowOdd', 'rowEven']) assert.ok(light(dark[key]) < light(paint[key]), label + ' ' + key);
  for (const row of ['rowOdd', 'rowEven', 'bg']) assert.ok(Board.apart(dark.text, dark[row]) >= 4.5, row);
  assert.ok(Board.apart(dark.hdrText, dark.bg) >= 4.5);
  assert.deepEqual(Board.readable(dark), dark);
  // it is a look the boards have: the colours stand in their stylesheet
  const css = read('fids-current', 'css', 'flight-display.css');
  for (const [where, colour] of [['', dark.bg], [' #fidsTable tbody tr', dark.rowOdd], [' #fidsTable tbody tr:nth-child\\(even\\)', dark.rowEven]]) assert.match(css, new RegExp('body\\[data-fids-theme="midnight"\\]' + where + '\\s*\\{ background: ' + colour + ' !important'));
  // the belt has a dark one already
  assert.ok(Board.BELT_LOOKS.some((look) => look.label === 'Night' && light(look.paint.rowOdd) < 1.4));
});

// ═══ A DESIGN ═════════════════════════════════════════════════════════════

test('a change taken back leaves nothing behind: the key is out, and what hung on it', () => {
  const doc = board('fids');
  const before = plain(doc.changes);
  Board.setChange(doc, 'customColors', { bg: '#000000', rowOdd: '#101010', rowEven: '#202020', text: '#ffffff', hdrText: '#ffffff' });
  Board.setChange(doc, 'theme', 'custom');
  Board.setChange(doc, 'theme', undefined);
  assert.deepEqual(plain(doc.changes), before);
  Board.setChange(doc, 'floorPics', ['sea']); Board.setChange(doc, 'floor', 'pictures');
  Board.setChange(doc, 'floor', 'classic');
  assert.deepEqual(plain(doc.changes), { v: 1, floor: 'classic' }, 'pictures go with the bottom that shows them');
  Board.setChange(doc, 'floor', 'video'); Board.setChange(doc, 'floorVideo', 'clip'); Board.setChange(doc, 'floorWhen', { to: '01-02', from: '12-20' });
  assert.equal(JSON.stringify(doc.changes), JSON.stringify({ v: 1, floor: 'video', floorVideo: 'clip', floorWhen: { from: '12-20', to: '01-02' } }), 'the days in their order');
  Board.setChange(doc, 'floor', 'earth');
  assert.deepEqual(plain(doc.changes), { v: 1, floor: 'earth' }, 'the video and its days go with the bottom that shows them');
  Board.setChange(doc, 'foot', 'large');
  assert.equal(doc.changes.foot, undefined, 'a strip with nothing on it has no height');
});

test('two designs that are the same read the same, whatever the order they were made in', () => {
  const a = board('fids', { rowSize: 'large', font: 'cabinet' }), b = board('fids', { font: 'cabinet', rowSize: 'large' });
  assert.equal(JSON.stringify(a.changes), JSON.stringify(b.changes));
  assert.equal(Board.lookKey(a), Board.lookKey(b));
  assert.deepEqual([a.base, a.scenes.length, Board.isBoard(a), Board.isBoard(Schema.newDocument({ airport: AIR, family: 'fids', name: 'B' }))], ['board', 0, true, false]);
});

test('a photo starts by filling its place, a logo by being shown whole', () => {
  for (const photo of ['/logos/a.jpg', '/logos/a.JPEG?v=2', 'https://x/media-library/a.webp', 'https://x/media-library/a.avif']) assert.equal(Board.fitFor(photo), 'cover', photo);
  for (const logo of ['/logos/a.svg', 'https://x/media-library/a.png', '/logos/a.gif', '', null]) assert.equal(Board.fitFor(logo), 'contain', String(logo));
});

test('places: one thing in each, a colour under it, never over the edge; two of a size change places', () => {
  const doc = board('fids', {}, [part('text', 'left', 2), part('clock', 'right', 1)]);
  assert.deepEqual(Board.freePlaces(doc, 'image'), []);
  assert.deepEqual(Board.freePlaces(doc, 'box'), ['left', 'middle', 'right'], 'a colour lies under the rest');
  const [words, clock] = doc.modules;
  assert.equal(Board.startFor(doc, words, 3), -1, 'the clock is in the way');
  assert.equal(Board.moveTo(doc, words, 1), false);
  words.span = 1;
  assert.equal(Board.moveTo(doc, words, 2), true);
  assert.deepEqual([words.place, clock.place], ['right', 'left'], 'they changed places');
  assert.equal(Board.moveTo(doc, words, 1), true);
  assert.deepEqual([words.place, clock.place], ['middle', 'left']);
  const gate = board('gids', {}, [part('text', 'card', 1)]);
  assert.deepEqual([Board.freePlaces(gate, 'text'), Board.freePlaces(gate, 'image')], [[], ['card']], 'one of each on the card of a gate');
});

test('new words take all the free room around their place, and nothing that is there moves', () => {
  const room = (modules, place, type) => { const doc = board('fids', {}, modules), before = JSON.stringify(doc.modules), out = Board.roomFor(doc, type || 'text', place); assert.equal(JSON.stringify(doc.modules), before); return [out.place, out.span]; };
  for (const place of ['left', 'middle', 'right']) assert.deepEqual(room([], place), ['left', 3], 'an empty strip, from ' + place);
  assert.deepEqual(room([part('clock', 'right', 1)], 'middle'), ['left', 2], 'beside a clock');
  assert.deepEqual(room([part('image', 'left', 1)], 'right'), ['middle', 2]);
  assert.deepEqual(room([part('clock', 'middle', 1)], 'left'), ['left', 1], 'between two things: its own place');
  // a colour lies under words: all of them on it, or none of them
  assert.deepEqual(room([part('box', 'left', 3)], 'middle'), ['left', 3]);
  assert.deepEqual(room([part('box', 'left', 2)], 'left'), ['left', 2]);
  assert.deepEqual(room([part('box', 'left', 1)], 'right'), ['middle', 2]);
  assert.deepEqual(room([part('box', 'left', 1), part('box', 'middle', 1)], 'left'), ['left', 1]);
  // the rest begins in its one place, as before; a gate has one place
  for (const type of ['image', 'clock', 'box']) assert.deepEqual(room([], 'middle', type), ['middle', 1]);
  const card = Board.roomFor(board('gids'), 'text', 'card'); assert.deepEqual([card.place, card.span], ['card', 1]);
});

test('the older bottom is called what it shows: the city in Moncton, a map elsewhere', () => {
  const css = read('fids-current', 'css', 'display-overrides.css');
  assert.match(css, /The Moncton\s+skyline \(v23146, YQM\) and the world-network picture \(every themed board but\s+YQM and MCO\)/);
  assert.deepEqual([Board.oldFloor('YQM').name, Board.oldFloor('YHZ').name], ['The city', 'The map']);
});

test('the night look is laid on the picture as the look itself; the design keeps its hours', () => {
  const plan = { enabled: true, day: '', night: 'mist', dayStart: '07:00', nightStart: '19:00' };
  const doc = board('fids', { theme: 'tus-teal', dayNight: plan });
  assert.deepEqual(plain(Board.shownDocument(doc, true).changes), { v: 1, theme: 'mist' });
  assert.deepEqual(plain(Board.shownDocument(doc, false).changes), { v: 1, theme: 'tus-teal' });
  assert.deepEqual(plain(doc.changes.dayNight), plan);
});

test('the usual of an airport is read from its settings; in Quebec French comes first', () => {
  const usual = Board.usualOf('fids', 'YQM', { theme: 'mist', font: 'cabinet', logoSize: 'large', langs: ['en', 'fr', 'es'], hideWeather: true }, Strings);
  assert.deepEqual([usual.theme, usual.font, usual.rowSize, usual.langs, usual.hideWeather], ['mist', 'cabinet', 'large', ['en', 'fr'], true]);
  assert.equal(Board.usualOf('fids', 'YUL', { langs: ['en', 'fr'] }, Strings).langs[0], 'fr');
  assert.equal(Board.usualOf('fids', 'YQM', null, Strings).langs.length, 2, 'settings that cannot be read are no reason to stop');
  // an airport whose rows are in the colours of its logo: those are its usual,
  // and its ready look without them is a choice like the others
  const logo = { rowOdd: '#002742', rowEven: '#003a63', text: '#ffffff' }, list = Board.usualOf('fids', 'YQM', { theme: 'tus-teal' }, Strings, logo);
  assert.deepEqual(plain(list.paint), { bg: '#0d4d8b', rowOdd: '#002742', rowEven: '#003a63', text: '#ffffff', hdrText: '#ffffff' }); assert.equal(list.theme, '');
  assert.equal(Board.beltOfList(list.paint).rowOdd, '#002742', 'the belt as the flight list is as that one');
  const belt = Board.usualOf('bids', 'YQM', { theme: 'tus-teal' }, Strings, logo);
  assert.deepEqual(plain(belt.paint), plain(Board.usualOf('bids', 'YQM', { theme: 'tus-teal' }, Strings).paint), 'its own usual colours stay');
});

test('the colour sets of an airport: each look once, each with a name of its own', () => {
  const full = (colors) => ({ bg: colors.bg });
  const sets = [['Harbour', '#000001'], ['Custom 3', '#000002'], ['', '#000003'], ['harbour', '#000004'], ['Set 2', '#000005'], ['Harbour', '#000001'], [undefined, '#000006'], ['YQM', '#000007']].map(([name, bg]) => ({ name, colors: { bg } }));
  assert.deepEqual(Board.colourSets(sets, full).map((x) => x.name), ['Harbour', 'Set 1', 'Set 3', 'harbour 2', 'Set 2', 'Set 4', 'YQM']);
  assert.deepEqual(Board.colourSets([], full), []);
});

// ═══ THE PAGE ═════════════════════════════════════════════════════════════

// The machine of the checks runs three test files at once and has no screen of
// its own: there a page takes its time, and is not asked to give way as well.
// SLOW=6 does the same here, with a page that many times slower.
const PACE = Number(process.env.SLOW) > 1 ? Number(process.env.SLOW) : process.env.CI ? 3 : 1;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.json': 'application/json', '.mp4': 'video/mp4' };
const COLOURS = { sea: '#148c8c', hills: '#c8641e', mark: '#14315c' };
const flat = (id) => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 270"><rect width="480" height="270" fill="' + COLOURS[id] + '"/></svg>';
const LIBRARY = { items: [['sea', 'Sea'], ['hills', 'Hills'], ['mark', 'Mark']].map(([id, label]) => ({ id, type: 'image', category: 'background', source: 'upload', label, url: R2 + id + '.svg', uploadedAt: 1 }))
  .concat({ id: 'clip', type: 'video', category: 'ads', source: 'upload', label: 'Clip', url: R2 + 'clip.webm', uploadedAt: 1 }), updatedAt: 1 };
const RECORD = {
  iata: 'YQM', updatedAt: 1, langs: ['en', 'fr'], theme: 'custom', customColors: { bg: '#0054a3', rowOdd: '#0b0236', rowEven: '#00285c', text: '#f2f2f2', hdrText: '#ffffff' }, font: 'ac-nord-display-bold', logoSize: 'medium',
  presets: [{ id: 'a', name: 'Harbour', colors: { bg: '#0c2a26', rowOdd: '#0f3b34', rowEven: '#14493f', text: '#f3f7f2', hdrText: '#ffffff' } }]
    .concat(Array.from({ length: 17 }, (x, i) => ({ id: 'n' + i, name: i % 2 ? 'Custom ' + i : '', colors: { bg: '#0c2a' + (30 + i), rowOdd: '#0f3b34', rowEven: '#14493f', text: '#f3f7f2', hdrText: '#ffffff' } })))
};
const SCREENS = { HALL22: { name: 'Departures hall', airport: 'YQM', board: 'fids', gate: '' }, GATE44: { name: 'Gate 4', airport: 'YQM', board: 'gids', gate: '4' } };

function findChrome() {
  const known = [process.env.CHROME_BIN, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium'].filter(Boolean);
  for (const c of known) { try { if (fs.existsSync(c)) return c; } catch (e) {} }
  for (const n of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']) { try { const p = execFileSync('which', [n], { encoding: 'utf8' }).trim(); if (p) return p; } catch (e) {} }
  return null;
}

// Minimal CDP-over-WebSocket client (Node 20 has no global WebSocket).
function cdpConnect(wsUrl) {
  return new Promise((resolve, reject) => {
    const u = new URL(wsUrl), sock = net.createConnection(Number(u.port), u.hostname), key = crypto.randomBytes(16).toString('base64');
    let buf = Buffer.alloc(0), up = false, id = 0, frag = [];
    const pending = new Map(), handlers = [];
    const frame = (s) => {
      const body = Buffer.from(s), mask = crypto.randomBytes(4);
      let h;
      if (body.length < 126) h = Buffer.from([0x81, 0x80 | body.length]);
      else if (body.length < 65536) { h = Buffer.alloc(4); h[0] = 0x81; h[1] = 0x80 | 126; h.writeUInt16BE(body.length, 2); }
      else { h = Buffer.alloc(10); h[0] = 0x81; h[1] = 0x80 | 127; h.writeBigUInt64BE(BigInt(body.length), 2); }
      const m = Buffer.alloc(body.length);
      for (let i = 0; i < body.length; i++) m[i] = body[i] ^ mask[i % 4];
      return Buffer.concat([h, mask, m]);
    };
    sock.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      if (!up) {
        const end = buf.indexOf('\r\n\r\n');
        if (end < 0) return;
        if (!/^HTTP\/1\.1 101/.test(buf.slice(0, end).toString())) return reject(new Error('ws upgrade failed'));
        up = true; buf = buf.slice(end + 4); resolve(api);
      }
      for (;;) {
        if (buf.length < 2) return;
        const fin = buf[0] & 0x80, op = buf[0] & 0x0f;
        let len = buf[1] & 0x7f, off = 2;
        if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; } else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
        if (buf.length < off + len) return;
        const payload = buf.slice(off, off + len);
        buf = buf.slice(off + len);
        if (op === 8) { sock.end(); return; }
        if (op === 9) continue;
        frag.push(payload);
        if (!fin) continue;
        const msg = JSON.parse(Buffer.concat(frag).toString('utf8')); frag = [];
        if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); } else handlers.forEach((h) => { try { h(msg); } catch (e) {} });
      }
    });
    sock.on('error', reject);
    sock.on('connect', () => sock.write('GET ' + u.pathname + ' HTTP/1.1\r\nHost: ' + u.host + '\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ' + key + '\r\nSec-WebSocket-Version: 13\r\n\r\n'));
    const api = {
      send(method, params) { return new Promise((res) => { const i = ++id; pending.set(i, res); sock.write(frame(JSON.stringify({ id: i, method, params: params || {} }))); }); },
      on(h) { handlers.push(h); }, close() { try { sock.destroy(); } catch (e) {} }
    };
  });
}

// the real worker, over a store in memory, with one person who may change things
async function server() {
  const m = new Map();
  const kv = {
    async get(k, o) { if (!m.has(k)) return null; const v = m.get(k); return (o === 'json' || (o && o.type === 'json')) ? JSON.parse(v) : v; },
    async put(k, v) { m.set(k, String(v)); }, async delete(k) { m.delete(k); },
    async list(o) { const p = (o && o.prefix) || ''; return { keys: [...m.keys()].filter((k) => k.startsWith(p)).sort().map((name) => ({ name })), list_complete: true }; }
  };
  const mod = await import(path.join(REPO, 'workers', 'fids-proxy.js'));
  const env = { FIDS_USERS: kv, JWT_SECRET: crypto.randomBytes(24).toString('hex') };
  const pass = crypto.randomBytes(12).toString('hex'), salt = crypto.randomBytes(16);
  m.set('user:staff', JSON.stringify({ password: { alg: 'pbkdf2-sha256', salt: salt.toString('base64'), iterations: 1000, hash: crypto.pbkdf2Sync(pass, salt, 1000, 32, 'sha256').toString('base64') }, role: 'admin', displayName: 'Staff', createdAt: '2026-01-01T00:00:00.000Z' }));
  m.set('media-library', JSON.stringify(LIBRARY));
  m.set('screens', JSON.stringify({ v: 1, screens: SCREENS }));
  const call = async (method, p, body, token) => {
    const headers = { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.9' };
    if (token) headers.Authorization = token;
    const res = await mod.default.fetch(new Request('https://fids-proxy.test' + p, { method, headers, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) }), env, { waitUntil() {}, passThroughOnException() {} });
    return { status: res.status, json: await res.json().catch(() => null) };
  };
  const hello = await call('POST', '/auth/login', { username: 'staff', password: pass });
  assert.equal(hello.status, 200, 'the sign-in');
  return { call, token: hello.json.token, screen: (id) => JSON.parse(m.get('screens')).screens[id], designs: () => [...m.keys()].filter((k) => /studio/.test(k) && !/index/.test(k)) };
}

async function open(t) {
  const chrome = findChrome();
  if (!chrome) { t.skip('no Chrome or Chromium installed'); return null; }
  const w = await server();
  const site = http.createServer((q, r) => {
    const u = new URL(q.url, 'http://x');
    const give = (type, body) => { r.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }); r.end(body); };
    if (u.pathname === '/logoimg') { const m = /media-library\/([a-z]+)\.svg/.exec(u.searchParams.get('u') || ''); if (m && COLOURS[m[1]]) return give(TYPES['.svg'], flat(m[1])); r.writeHead(404); return r.end(); }
    if (u.pathname === '/wxcurrent') return give(TYPES['.json'], JSON.stringify({ current: { temperature_2m: -10, weather_code: 3 } }));
    let file = path.join(ROOT, path.normalize(decodeURIComponent(u.pathname)));
    if (u.pathname.endsWith('/')) file = path.join(file, 'index.html');
    if (!fs.existsSync(file) && fs.existsSync(file + '.html')) file += '.html';
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'content-type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
    fs.createReadStream(file).pipe(r);
  });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  const origin = 'http://127.0.0.1:' + site.address().port;
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-board-'));
  const args = ['--headless=new', '--use-mock-keychain', '--password-store=basic', '--disable-gpu', '--mute-audio', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', '--disable-dev-shm-usage', '--window-size=1200,760', '--remote-debugging-port=' + (process.env.CHROME_PORT || 0), '--user-data-dir=' + prof, 'about:blank'];
  if (process.platform === 'linux') args.unshift('--no-sandbox');
  const child = process.platform === 'win32' || process.env.CI ? spawn(chrome, args, { stdio: 'ignore' }) : spawn('nice', ['-n', '10', chrome, ...args], { stdio: 'ignore' });
  const s = Object.assign(w, { origin, errors: [], sent: [], asked: [], late: null });
  let cdp = null;
  t.after(async () => {
    const gone = new Promise((r) => { if (child.exitCode !== null || child.signalCode !== null) r(); else child.once('exit', r); });
    if (cdp) cdp.close();
    try { child.kill('SIGKILL'); } catch (e) {}
    await gone;
    site.closeAllConnections(); site.close();
    for (let i = 0; i < 10; i++) { try { fs.rmSync(prof, { recursive: true, force: true }); break; } catch (e) { await new Promise((r) => setTimeout(r, 200)); } }
  });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  s.till = async (what, ask, ms) => { const end = Date.now() + (ms || 20000) * PACE; let last; for (;;) { let v = null; try { v = await ask(); } catch (e) { last = e; } if (v) return v; if (Date.now() > end) assert.fail('not in time: ' + what + (last ? ' (' + last.message.slice(0, 200) + ')' : '')); await sleep(40); } };
  const port = process.env.CHROME_PORT || await s.till('the debugging port', async () => fs.readFileSync(path.join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0].trim());
  const page = await s.till('the page', async () => JSON.parse(await new Promise((r, j) => http.get('http://127.0.0.1:' + port + '/json/list', (x) => { let b = ''; x.on('data', (c) => { b += c; }); x.on('end', () => r(b)); }).on('error', j))).find((x) => x.type === 'page'));
  cdp = await cdpConnect(page.webSocketDebuggerUrl);
  cdp.on(async (m) => {
    if (m.method === 'Runtime.exceptionThrown') s.errors.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text).slice(0, 300));
    if (m.method !== 'Fetch.requestPaused') return;
    const { requestId, request } = m.params, u = new URL(request.url), p = u.pathname;
    if (!/^(data|blob|about):$/.test(u.protocol) && request.method !== 'OPTIONS') s.asked.push(request.method + ' ' + (u.origin === origin ? '' : u.host) + p);
    if (u.origin === origin || /^(data|blob|about):$/.test(u.protocol)) { cdp.send('Fetch.continueRequest', { requestId }); return; }
    const answer = (status, type, body) => cdp.send('Fetch.fulfillRequest', { requestId, responseCode: status, responseHeaders: ['Origin', 'Headers', 'Methods'].map((n) => ({ name: 'Access-Control-Allow-' + n, value: '*' })).concat([{ name: 'Content-Type', value: type }]), body: Buffer.from(body).toString('base64') });
    const json = (status, v) => answer(status, TYPES['.json'], JSON.stringify(v));
    const pic = /\/media-library\/([a-z]+)\.svg$/.exec(p);
    if (pic && COLOURS[pic[1]]) return answer(200, TYPES['.svg'], flat(pic[1]));
    if (request.method === 'OPTIONS') return json(200, {});
    if (/^\/(api\/(studio|screens|media-library|me)|auth)\b/.test(p)) {
      if (request.method !== 'GET') s.sent.push(request.method + ' ' + p);
      const a = await w.call(request.method, p + u.search, request.postData, request.headers.Authorization || request.headers.authorization);
      return json(a.status, a.json);
    }
    if (p === '/api/airport-config/YQM') { if (s.late) await s.late; return json(200, Object.assign({}, RECORD, s.record)); }
    if (p.startsWith('/api/dry-dock')) return json(200, { v: 1, docked: [] });
    if (p === '/api/media-assignments') return json(200, { airlines: {}, updatedAt: 1 });
    json(404, { error: 'not here' });
  });
  // what goes to the board on screen and what it answers (the frame that
  // makes the small pictures of the start page is not that one)
  const ears = `try{if(window===top){window.out=[];window.came=[];addEventListener('message',function(e){if(e.data&&e.data.type==='oc-board-design'&&!(e.source.frameElement&&e.source.frameElement.className==='board-worker'))came.push(e.data);});
localStorage.setItem('fids_token',${JSON.stringify(w.token)});localStorage.setItem('fids_user','{"username":"staff","role":"admin"}');}
else if(frameElement&&frameElement.className!=='board-worker')addEventListener('message',function(e){if(e.data&&e.data.type==='oc-board-design'&&e.data.action)top.out.push(e.data);});}catch(e){}`;
  for (const [method, a] of [['Fetch.enable', { patterns: [{ urlPattern: '*' }] }], ['Page.enable'], ['Runtime.enable'], ['Emulation.setDeviceMetricsOverride', { width: 1200, height: 760, deviceScaleFactor: 1, mobile: false }], ['Page.addScriptToEvaluateOnNewDocument', { source: ears }]]) await cdp.send(method, a);
  if (Number(process.env.SLOW) > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.SLOW) });

  s.js = async (expression) => {
    let late = null;
    const r = await Promise.race([cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }), new Promise((no, stop) => { late = setTimeout(() => stop(new Error('no answer from the page: ' + expression.slice(0, 120))), 20000 * PACE); })]).finally(() => clearTimeout(late));
    if (r.result.exceptionDetails) throw new Error('the page threw: ' + JSON.stringify(r.result.exceptionDetails).slice(0, 400));
    return r.result.result.value;
  };
  s.mouse = (type, x, y) => cdp.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: type === 'mouseMoved' ? 0 : 1 });
  s.size = (width, height) => cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  s.go = async (ap) => { await cdp.send('Page.navigate', { url: origin + '/studio/index.html?ap=' + (ap || 'YQM') }); await s.till('the Studio', () => s.js(`location.pathname==='/studio/index.html'&&document.readyState==='complete'&&!!document.querySelector('#easyKinds button,#boardStage iframe')`)); };
  s.fresh = async () => { await s.go(); await s.js(`localStorage.removeItem('orion_studio_documents:v1:yqm')`); };
  s.key = async (key, modifiers) => { const code = { Escape: 27, Delete: 46, z: 90 }[key]; for (const type of ['keyDown', 'keyUp']) await cdp.send('Input.dispatchKeyEvent', { type, key, code: key === 'z' ? 'KeyZ' : key, windowsVirtualKeyCode: code, modifiers: modifiers || 0 }); };
  // a press on what a person reads: the words of a button, or its spoken name
  s.press = async (words, where) => {
    const hit = await s.js(`(function(){var all=[].filter.call(document.querySelectorAll(${JSON.stringify((where || '#easyPanel') + ' button,' + (where || '#easyPanel') + ' a')}),function(n){return n.getClientRects().length;});var t=${JSON.stringify(words)};
var say=function(n){return n.textContent.trim().replace(/\\s+/g,' ');};var n=all.filter(function(x){return say(x)===t;})[0]||all.filter(function(x){var b=x.querySelector('strong');return b&&say(b)===t;})[0]||all.filter(function(x){return x.getAttribute('aria-label')===t;})[0];
if(!n)return 'nothing says it: '+all.map(say).join(' / ').slice(0,500);if(n.disabled)return 'it is greyed out';n.click();return '';})()`);
    assert.equal(hit, '', words);
  };
  s.lit = (n) => s.till(n + ' free places light up', () => s.js(`document.querySelectorAll('.board-places button').length===${n}`));
  s.part = async (name) => { if (await s.js(`!!document.querySelector('#easyPanel .board-up')`)) await s.press('← All parts'); await s.press(name, '#easyPanel .board-list'); };
  s.pick = (what, value) => s.js(`(function(){var n=document.querySelector('[data-pick="${what}"]');n.value=${JSON.stringify(value)};n.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  // a colour being looked for, then chosen
  s.colour = (sel, tries) => s.js(`(function(){var n=document.querySelector(${JSON.stringify(sel)});${JSON.stringify(tries)}.forEach(function(v){n.value=v;n.dispatchEvent(new Event('input',{bubbles:true}));});n.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  s.window = (words) => s.till('the window says ' + words, () => s.js(`[].some.call(document.querySelectorAll('dialog[open]'),function(d){return d.innerText.indexOf(${JSON.stringify(words)})!==-1;})`));
  s.state = () => s.js(`({page:(document.querySelector('#easyPanel h2,#easyPanel .easy-lead')||{}).textContent||'',panel:document.querySelector('#easyPanel').innerText,picked:(function(n){return n&&!n.hidden?n.textContent:'';})(document.querySelector('.board-line.is-picked')),hover:(function(n){return n&&!n.hidden?n.textContent:'';})(document.querySelector('.board-line.is-hover')),start:!document.querySelector('#easyStart').hidden,undo:!document.querySelector('#easyUndo').disabled,redo:!document.querySelector('#easyRedo').disabled,saved:document.querySelector('#easySaved').textContent,toast:(document.querySelector('.studio-toast')||{}).textContent||''})`);
  // the board has answered the last design it was sent (a message arrives a
  // moment after it is posted)
  s.answered = async () => { await s.js('new Promise(function(r){setTimeout(r,30);})'); return s.till('the board takes the design', () => s.js(`(function(){var m=out.filter(function(x){return x.action==='show';}).pop();return !!m&&came.some(function(c){return (c.event==='applied'||c.event==='refused')&&c.rev===m.rev;});})()`)); };
  s.opened = async () => { await s.till('the board in its frame', () => s.js(`(function(n){return !!n&&n.hidden;})(document.querySelector('.board-wait'))`), 30000); await s.answered(); };
  s.kept = () => s.js(`(function(){var d=JSON.parse(localStorage.getItem('orion_studio_documents:v1:yqm')||'[]');return (Array.isArray(d)?d:Object.keys(d).map(function(k){return d[k];}));})()`);
  // the design on screen, as this browser keeps it (designs of before come back
  // from the server in their own time, so it is found by its name in the store)
  s.mine = async () => { const last = await s.js(`(out.filter(function(x){return x.action==='show';}).pop()||{}).document||null`); return (await s.kept()).find((d) => last && d.id === last.id); };
  // the same design in the three places: sent, kept here, kept by the server
  s.now = async () => {
    const read = async () => { await s.answered(); return [await s.js(`out.filter(function(x){return x.action==='show';}).pop().document`), await s.mine()]; };
    let [last, kept] = await read();
    // a board that is opened again gets the design when it is there
    for (let i = 0; i < 100 && kept && JSON.stringify([last.modules, last.changes]) !== JSON.stringify([kept.modules, Board.shownDocument(kept, !!last.changes.theme && last.changes.theme === (kept.changes.dayNight || {}).night).changes]); i++) { await sleep(50); [last, kept] = await read(); }
    assert.ok(kept, 'it is kept in this browser');
    assert.deepEqual([last.base, kept.base, last.id], ['board', 'board', kept.id]);
    assert.deepEqual(kept.modules, last.modules);
    if (!kept.changes.dayNight) assert.deepEqual(kept.changes, last.changes);
    return kept;
  };
  s.served = async () => {
    const kept = await s.mine();
    await s.till('the server keeps the same', async () => { const a = await w.call('GET', '/api/studio/designs/YQM/' + kept.id, undefined, 'Bearer ' + w.token); const doc = a.json && (a.json.document || a.json.draft); return doc && JSON.stringify([doc.changes, doc.modules.length]) === JSON.stringify([kept.changes, kept.modules.length]); });
    return kept;
  };
  s.make = async (family) => { await s.till('the start page', async () => (await s.state()).start); await s.js(`out.length=0;came.length=0;document.querySelector('[data-make="${family}"]').click()`); await s.opened(); };
  // PICS=<folder> keeps a picture of the page, to look at
  s.pic = async (name) => { if (!process.env.PICS) return; const shot = await cdp.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(process.env.PICS, name + '.png'), Buffer.from(shot.result.data, 'base64')); };
  s.home = async () => { await s.press('← All screens', '.easy-bar'); await s.till('the start page', async () => (await s.state()).start); };
  return s;
}
const usual = { v: 1 };

// For a person who reads little: a sentence is short, and the line under a
// title does not say the title again.
test('what the board did to a logo or a colour is said for that one, and truly', () => {
  const source = /function noteWords[\s\S]*?\n  }/.exec(fs.readFileSync(path.join(ROOT, 'js/studio-board.js'), 'utf8'))[0];
  const say = new Function('shade', source + '; return noteWords;')((hex) => parseInt(hex.slice(1), 16));
  assert.match(say({ part: 'logo', why: 'missing' }), /could not be loaded/);
  assert.match(say({ part: 'logo', why: 'white' }), /nearly white/);
  const two = ['customColors.text', 'customColors.hdrText'].map((part) => say({ part, why: 'contrast', shown: '#ffffff' }, '#000000'));
  assert.deepEqual(two, ['The words in the rows are lighter so they can be read.', 'The column titles are lighter so they can be read.']);
});

test('the sentences of the editor are short, and none says its title again', () => {
  const easy = read('fids-current', 'js', 'studio.js'), boards = read('fids-current', 'js', 'studio-board.js');
  const plain = (words) => words.replace(/'\s*\+[\s\S]*?\+\s*'/g, 'X').replace(/<[^>]*>/g, ' ');
  const long = (words) => plain(words).split(/(?<=[.?!])\s+/).filter((one) => one.trim().split(/\s+/).length > 12);
  const said = [];
  for (const source of [boards, easy.slice(easy.indexOf('── THE EASY WAY'))]) for (const m of source.matchAll(/<p(?: class="[^"]*")?>([^<]*)<\/p>/g)) if (/[a-z]{3}/.test(plain(m[1]))) said.push(m[1]);
  for (const m of boards.matchAll(/line: '([^']+)'/g)) said.push(m[1]);
  for (const m of /function noteWords[\s\S]*?\n  }/.exec(boards)[0].matchAll(/return '([^']+)'/g)) said.push(m[1]);
  assert.ok(said.length > 35, 'it reads them: ' + said.length);
  assert.deepEqual(said.flatMap(long), [], 'too long');
  for (const m of easy.matchAll(/easyWindow\('([^']+)'(?: \+ count)?, '<p>([^<]*)<\/p>/g)) {
    const words = (x) => plain(x).toLowerCase().match(/[a-z]{4,}/g) || [];
    const title = words(m[1]), again = title.filter((w) => words(m[2].split('. ')[0]).includes(w));
    assert.ok(title.length < 2 || again.length < title.length, 'said twice: ' + m[1] + ' / ' + m[2]);
  }
});

test('the editor of the real boards, in a browser', { timeout: 600000 * PACE }, async (t) => {
  // ONLY=<words> runs the parts whose names have them, and leaves out the rest
  if (process.env.ONLY) { const part = t.test.bind(t); t.test = (name, fn) => (name.includes(process.env.ONLY) ? part(name, fn) : part(name, { skip: 'ONLY=' + process.env.ONLY }, fn)); }
  const s = await open(t);
  if (!s) return;

  await t.test('the cards of the start page are the real boards, taken one after the other', async () => {
    await s.fresh();
    let most = 0;
    await s.till('three pictures', async () => { most = Math.max(most, await s.js(`document.querySelectorAll('.board-worker').length`)); return s.js(`document.querySelectorAll('#easyKinds .board-thumb iframe.is-there').length===3`); }, 40000);
    assert.equal(most, 1, 'one board at a time works for them');
    await s.till('the board that made them is gone', () => s.js(`!document.querySelector('.board-worker')`));
    const says = await s.js(`[].map.call(document.querySelectorAll('#easyKinds .board-thumb iframe'),function(f){return [f.contentDocument.querySelectorAll('script').length,f.contentDocument.body.textContent.length>200,f.inert,f.sandbox.value];})`);
    assert.deepEqual(says, [0, 1, 2].map(() => [0, true, true, 'allow-same-origin']), 'still copies: no script, no click');
    assert.equal(await s.js(`[].filter.call(document.querySelectorAll('#easyKinds .board-thumb iframe'),function(f){return f.contentDocument.querySelector('#fidsLoader');}).length`), 0, 'the loading screen of the board is not in its picture');
    // nothing in them moves: a page of still pictures must not keep a computer busy
    const moves = await s.js(`[].map.call(document.querySelectorAll('#easyKinds .board-thumb iframe'),function(f){var d=f.contentDocument;return [d.getAnimations().filter(function(a){return a.playState==='running';}).length,[].filter.call(d.images,function(i){return /\\/animated\\/|\\.gif/.test(i.src);}).length,d.querySelectorAll('canvas').length];})`);
    assert.deepEqual(moves, [0, 1, 2].map(() => [0, 0, 0]));
    assert.equal(await s.js(`(function(d){var f=d.querySelector('#ocFloor');return !!f.querySelector('img')&&!!f.querySelector('svg text');})(document.querySelector('#easyKinds .board-thumb iframe').contentDocument)`), true, 'the Earth, with the names on it');
    const words = await s.js(`[].map.call(document.querySelectorAll('#easyKinds .board-thumb iframe'),function(f){return f.contentDocument.body.innerText;})`);
    assert.match(words[0], /Departures/); assert.match(words[1], /Gate/); assert.match(words[2], /Baggage/);
  });

  await t.test('a screen left without a change is not kept: not here, not at the airport, not in the address', async () => {
    const before = s.designs().length;
    for (const family of ['fids', 'gids', 'bids']) {
      await s.make(family);
      const now = await s.state();
      assert.equal(now.saved, 'Nothing changed yet'); assert.equal(now.undo, false);
      assert.deepEqual((await s.js(`out.filter(function(x){return x.action==='show';}).pop().document.changes`)), usual, 'the board of the airport, as it is');
      assert.equal(await s.js('location.search'), '?ap=YQM');
      await s.home();
    }
    // the kinds the Studio draws itself follow the same rule
    for (const button of [['[data-make="checkin"]'], ['#easyBlank', '[data-purpose="fids"]'], ['#easyBlank', '[data-purpose="gids"]'], ['#easyBlank', '[data-purpose="bids"]'], ['#easyBlank', '[data-purpose="checkin"]']]) {
      for (const press of button) await s.js(`document.querySelector('${press}').click()`);
      await s.till('the editor', async () => !(await s.state()).start);
      await s.home();
    }
    assert.deepEqual(await s.kept(), []);
    assert.equal(s.designs().length, before);
    assert.deepEqual(s.sent.filter((x) => /designs/.test(x)), []);
    assert.match(await s.js(`document.querySelector('#easyDesigns').innerText`), /Nothing yet/);
  });

  // after each step: what is kept, for Undo and Redo
  const walk = async (steps, tried) => {
    const was = [[usual, []]];
    for (const [key, act, want] of steps) {
      await act();
      const doc = await s.now();
      if (typeof want === 'function') want(doc); else assert.deepEqual(doc.changes[key], want, key);
      tried.add(key);
      const look = [doc.changes, doc.modules];
      if (JSON.stringify(look) !== JSON.stringify(was[was.length - 1])) was.push(look);
    }
    return was;
  };
  const backAndForth = async (was) => {
    for (let i = was.length - 2; i >= 0; i--) { await s.js(`document.querySelector('#easyUndo').click()`); const d = await s.now(); assert.deepEqual([d.changes, d.modules], was[i], 'undo to step ' + i); }
    assert.equal((await s.state()).undo, false, 'back at the beginning');
    for (let i = 1; i < was.length; i++) { await s.js(`document.querySelector('#easyRedo').click()`); const d = await s.now(); assert.deepEqual([d.changes, d.modules], was[i], 'redo to step ' + i); }
    assert.equal((await s.state()).redo, false);
  };
  // the button of each page takes its keys out, and nothing else
  const backToUsual = async (name, keys) => {
    const before = (await s.now()).changes;
    await s.part(name); await s.press('Back to the usual');
    const after = (await s.now()).changes;
    for (const key of keys) assert.equal(after[key], undefined, name + ': ' + key);
    assert.deepEqual(Object.keys(after), Object.keys(before).filter((key) => !keys.includes(key)), name + ' leaves the rest');
  };
  // the switches of a page, by their words, and whether each is on
  const switches = () => s.js(`[].map.call(document.querySelectorAll('#easyPanel [role="switch"]'),function(n){return [n.textContent.trim(),n.getAttribute('aria-checked')];})`);
  const choosePictures = async (names) => { await s.window('Pick your pictures'); await s.window(names[0]); for (const name of names) await s.press(name, 'dialog[open]'); await s.press(names.length > 1 ? 'Use these ' + names.length : 'Use it', 'dialog[open]'); };

  await t.test('the flight list: every change has its control, is sent, kept, undone and redone', async () => {
    await s.make('fids');
    const tried = new Set();
    const fields = () => s.js(`[].map.call(document.querySelectorAll('#easyPanel .board-colours label'),function(n){return n.textContent;})`), lit = () => s.js(`[].map.call(document.querySelectorAll('#easyPanel .board-tile[aria-pressed="true"]'),function(n){return n.textContent;}).join()`);
    const was = await walk([
      ['theme', async () => { await s.part('Colours'); await s.press('Deep teal'); }, 'tus-teal-deep'],
      ['customColors', async () => { await s.press('Dark'); assert.deepEqual(await fields(), [], 'a ready set is one press'); assert.equal(await lit(), 'Dark'); }, (d) => assert.deepEqual([d.changes.theme, d.changes.customColors], ['custom', plain(Board.DARK.paint)])],
      ['customColors', async () => { await s.press('My own colours'); assert.deepEqual(await fields(), ['Rows 1, 3, 5', 'Rows 2, 4, 6', 'Words in the rows', 'Column titles', 'Behind the rows']); assert.equal(await lit(), 'My own colours'); }, (d) => { assert.equal(d.changes.theme, 'custom'); assert.deepEqual(Object.keys(d.changes.customColors), Board.COLOUR_KEYS.fids); }],
      ['customColors', () => s.colour('[data-colour="part"][data-key="rowOdd"]', ['#111111', '#102a43']), (d) => assert.equal(d.changes.customColors.rowOdd, '#102a43')],
      ['customColors', async () => { await s.press('Colour sets saved for YQM'); await s.press('Harbour', 'dialog[open]'); }, RECORD.presets[0].colors],
      ['font', async () => { await s.part('Letters'); await s.press('Cabinet'); }, 'cabinet'],
      ['font', () => s.press('Bold'), 'cabinet-bold'],
      ['langs', async () => { await s.part('Languages'); await s.pick('lang2', 'es'); }, ['en', 'es']],
      ['rowSize', async () => { await s.part('Size of the rows'); await s.press('Large'); }, 'large'],
      ['band', async () => { await s.part('Top band'); await s.press('Green'); }, '#1f7a4d'],
      ['band', () => s.colour('[data-colour="band"]', ['#222222', '#333366']), '#333366'],
      ['logo', async () => { await s.part('Airport logo'); assert.equal(await s.js(`document.querySelector('#easyPanel [data-act="logoSize"][aria-pressed="true"]').textContent.trim()`), 'Large', 'the size the board has'); await s.press('Medium'); }, { size: 'medium' }],
      ['logo', async () => { await s.press('Choose another logo'); await s.window('Mark'); await s.press('Mark', 'dialog[open]'); }, { url: R2 + 'mark.svg', size: 'medium' }],
      ['hideWeather', async () => { await s.part('Pieces'); assert.deepEqual(await switches(), [['Weather', 'true'], ['Gate', 'true'], ['Date', 'true'], ['Message bar', 'true']], 'all shown as usual'); await s.press('Weather'); }, true],
      ['hideGate', async () => { assert.doesNotMatch((await s.state()).panel, /belt column/); await s.press('Gate'); assert.match((await s.state()).panel, /Arrivals keep the belt column\./); }, true],
      ['hideDate', async () => { await s.press('Date'); assert.deepEqual(await switches(), [['Weather', 'false'], ['Gate', 'false'], ['Date', 'false'], ['Message bar', 'true']]); }, true],
      ['corners', async () => { await s.part('Corners'); await s.press('Square'); }, 'square'],
      ['floor', async () => { await s.part('Under the flights'); await s.press('The city'); }, 'classic'],
      ['floorPics', async () => { await s.press('My pictures'); await choosePictures(['Sea', 'Hills']); }, (d) => assert.deepEqual([d.changes.floor, d.changes.floorPics], ['pictures', ['sea', 'hills']])],
      ['floorVideo', async () => {
        await s.press('A video'); await s.window('Pick your video'); await s.window('Clip');
        assert.equal(await s.js(`document.querySelectorAll('dialog[open] [data-video]').length`), 1, 'the videos of the library, and no picture');
        await s.press('Clip', 'dialog[open]');
      }, (d) => assert.deepEqual([d.changes.floor, d.changes.floorVideo, d.changes.floorPics], ['video', 'clip', undefined])],
      ['floorWhen', async () => { assert.match((await s.state()).panel, /Shows every day/); await s.press('Only some days'); }, (d) => assert.deepEqual(d.changes.floorWhen, Board.firstDays(Date.now()))],
      ['floorWhen', async () => {
        for (const [what, value] of [['fromMonth', '12'], ['fromDay', '20'], ['toMonth', '1'], ['toDay', '2']]) { await s.pick(what, value); await s.answered(); }
        assert.match((await s.state()).panel, /Shows every year from Dec 20 to Jan 2\./);
      }, { from: '12-20', to: '01-02' }],
      ['tickerMessages', async () => { await s.part('Message bar'); await s.press('Have a pleasant journey'); await s.press('Welcome to the city'); }, ['welcome-city', 'pleasant-journey']],
      // the bar left out takes its messages with it; its page then leads back to the switch
      ['hideTicker', async () => { await s.part('Pieces'); await s.press('Message bar'); assert.equal((await switches())[3].join(), 'Message bar,false'); }, (d) => assert.deepEqual([d.changes.hideTicker, d.changes.tickerMessages], [true, undefined], 'a bar left out runs no messages')],
      ['hideTicker', async () => { await s.part('Message bar'); assert.match((await s.state()).panel, /The message bar is left out\./); await s.press('Pieces', '#easyPanel .board-list'); await s.press('Message bar'); }, undefined],
      ['tickerMessages', async () => { await s.part('Message bar'); await s.press('Have a pleasant journey'); }, ['pleasant-journey']],
      ['dayNight', async () => { await s.part('Night look'); await s.press('Other colours'); await s.press('Light'); await s.pick('nightStart', '20:30'); }, { enabled: true, day: '', night: 'mist', dayStart: '07:00', nightStart: '20:30' }],
      ['foot', async () => { await s.press('← All parts'); await s.press('Clock'); await s.lit(3); await s.press('Middle', '.board-places'); await s.press('High'); }, 'large']
    ], tried);
    assert.deepEqual([...tried].sort(), Board.KEYS.fids.slice().sort(), 'every change of the contract is tried');
    await s.served();
    // some steps press more than once: undo goes one press at a time
    for (let i = 0; i < 60 && (await s.state()).undo; i++) await s.js(`document.querySelector('#easyUndo').click()`);
    let d = await s.now();
    assert.deepEqual([d.changes, d.modules], [usual, []], 'all of it undone');
    for (let i = 0; i < 60 && (await s.state()).redo; i++) await s.js(`document.querySelector('#easyRedo').click()`);
    d = await s.now();
    assert.deepEqual([d.changes, d.modules], was[was.length - 1], 'all of it again');
    for (const [name, keys] of [['Letters', ['font']], ['Languages', ['langs']], ['Size of the rows', ['rowSize']], ['Airport logo', ['logo']], ['Top band', ['band']], ['Pieces', ['hideWeather', 'hideGate', 'hideDate', 'hideTicker']], ['Corners', ['corners']], ['Under the flights', ['floor', 'floorPics', 'floorVideo', 'floorWhen']], ['Message bar', ['tickerMessages']]]) await backToUsual(name, keys);
    // where "The usual" is one of the choices, it is the only way back
    for (const [name, key] of [['Night look', 'dayNight'], ['Colours', 'theme']]) {
      await s.part(name);
      assert.deepEqual(await s.js(`[].map.call(document.querySelectorAll('#easyPanel button'),function(n){return n.textContent.trim();}).filter(function(x){return /usual/i.test(x);})`), ['The usual'], name);
      await s.press('The usual'); d = await s.now(); assert.equal(d.changes[key], undefined, name);
    }
    assert.equal(d.changes.customColors, undefined);
    await s.press('Dark'); await s.press('← All parts'); assert.match((await s.state()).panel, /Colours\s+Dark/, 'the list calls it by its name');
    await s.press('Put everything back to the usual');
    d = await s.now();
    assert.deepEqual([d.changes, d.modules], [usual, []]);
    await s.served();
    await s.home();
    // as it was: no design any more, here nor at the airport
    await s.till('it is gone at the airport', () => !s.designs().some((k) => k.includes(d.id)));
    const card = () => s.js(`!!document.querySelector('[data-open="${d.id}"]')`);
    // the page has the answer of the server a moment after the server let it go
    await s.till('it is gone on this computer', async () => !(await s.kept()).some((x) => x.id === d.id));
    await s.till('its card is gone', async () => !(await card()));
    await s.go(); await s.till('the list of the airport', () => s.js(`!/Checking|Looking/.test(document.querySelector('#easyDesigns').innerText)`));
    assert.equal(await card(), false, 'nor at the next visit');
  });

  await t.test('the colour sets of the airport: the first ones without a long scroll, the rest behind Show all, the one in use in sight', async () => {
    await s.fresh(); await s.make('fids');
    await s.part('Colours'); await s.press('My own colours');
    const tiles = () => s.js(`[].map.call(document.querySelectorAll('dialog[open] .board-tile'),function(b){return [b.textContent,b.getAttribute('aria-pressed')==='true'];})`);
    await s.press('Colour sets saved for YQM'); await s.window('Harbour');
    let now = await tiles();
    assert.deepEqual(now.map((x) => x[0]), ['Harbour'].concat(Array.from({ length: 11 }, (x, i) => 'Set ' + (i + 1))));
    assert.ok(await s.js(`(function(b){return b.scrollHeight-b.clientHeight<2;})(document.querySelector('#easyDialogBody'))`), 'nothing to scroll');
    await s.press('Show all 18', 'dialog[open]'); now = await tiles();
    assert.equal(now.length, 18); assert.equal(now[17][0], 'Set 17'); assert.equal(await s.js(`[].some.call(document.querySelectorAll('dialog[open] button'),function(b){return /Show all/.test(b.textContent);})`), false);
    await s.press('Set 17', 'dialog[open]'); assert.equal((await s.now()).changes.customColors.bg, '#0c2a46');
    await s.press('Colour sets saved for YQM'); await s.window('Harbour');
    assert.deepEqual((await tiles()).filter((x) => x[1]), [['Set 17', true]], 'the one in use is shown first'); assert.equal((await tiles()).length, 12);
    await s.press('Cancel', 'dialog[open]'); await s.home();
  });

  await t.test('where the rows are in the colours of the logo, the usual is drawn so, and own colours begin so', async () => {
    const url = R2 + 'mark.svg';
    s.record = { rowPalette: 'airport', logo: { url } };
    try {
      // (the logo has been read before: the page finds its colours as it opens)
      await s.go(); await s.js(`localStorage.setItem('fids_logo_palette3_YQM',${JSON.stringify(JSON.stringify({ url, pal: ['#004473', '#1b75bc', '#1b9ad6', '#005580'] }))})`); await s.fresh();
      await s.make('fids'); await s.part('Colours');
      const drawn = (name) => s.js(`(function(b){return [].map.call(b.querySelectorAll('.board-paint>i'),function(i){return getComputedStyle(i).backgroundColor;}).slice(0,2);})([].find.call(document.querySelectorAll('#easyPanel .board-tile'),function(b){return b.textContent===${JSON.stringify(name)};}))`);
      const dark = ['rgb(0, 39, 66)', 'rgb(0, 58, 99)'];
      await s.till('the rows of the logo', async () => JSON.stringify(await drawn('The usual')) === JSON.stringify(dark));
      assert.deepEqual(await drawn('My own colours'), dark);
      await s.press('My own colours');
      const own = (await s.now()).changes.customColors;
      assert.deepEqual([own.rowOdd, own.rowEven], ['#002742', '#003a63'], 'nothing jumps on the picture');
      await s.home();
    } finally { s.record = null; await s.js(`localStorage.removeItem('fids_logo_palette3_YQM')`); }
  });

  await t.test('the Earth is back when the map or a picture is undone, on the picture and in the small ones', async () => {
    await s.fresh(); await s.make('fids');
    const earth = () => s.till('the Earth', () => s.js(`(function(){var all=document.querySelectorAll('.board-frame iframe');return all.length===1&&!!all[0].contentDocument.querySelector('#ocFloor.ready > canvas');})()`));
    await earth();
    await s.part('Under the flights'); await s.press('The city'); await s.now();
    await s.till('the map instead', () => s.js(`!document.querySelector('.board-frame iframe').contentDocument.querySelector('#ocFloor.ready > canvas')`));
    await s.js(`window.__same=document.querySelector('.board-frame iframe').contentWindow;1`);
    await s.js(`document.querySelector('#easyUndo').click()`);
    await earth();
    assert.equal(await s.js(`document.querySelector('.board-frame iframe').contentWindow===window.__same`), true, 'the same board shows it again: it is not opened anew');
    assert.deepEqual((await s.now()).changes, usual);
    await s.home();
    // three designs whose small pictures are made one after the other: the Earth,
    // the city, the Earth again (the newest is the first of the list)
    const three = [{ band: '#1f7a4d' }, { band: '#1f7a4d', floor: 'classic' }, { band: '#a52a2a' }].map((changes, i) => ({ ...board('fids', changes), id: 'one-' + i, name: 'One ' + i, updatedAt: '2099-01-0' + (9 - i) + 'T00:00:00.000Z' }));
    await s.js(`localStorage.setItem('orion_studio_documents:v1:yqm',${JSON.stringify(JSON.stringify(three))})`);
    await s.go();
    const small = (i) => `document.querySelector('[data-picture="one-${i}"] .board-thumb iframe.is-there')`;
    // (v24310: the templates stand above them, and a picture is made for a card that is seen)
    await s.js(`document.querySelector('#easyDesigns').scrollIntoView();1`);
    await s.till('their pictures', () => s.js(`!!${small(0)}&&!!${small(1)}&&!!${small(2)}`), 60000);
    assert.deepEqual(await s.js(`[].map.call(document.querySelectorAll('#easyDesigns [data-picture]'),function(n){return n.dataset.picture;}).slice(0,3)`), ['one-0', 'one-1', 'one-2']);
    const floors = await s.js(`[${small(0)},${small(1)},${small(2)}].map(function(f){return !!f.contentDocument.querySelector('#ocFloor.ready');})`);
    assert.deepEqual(floors, [true, false, true], 'the Earth, the city, the Earth');
    assert.deepEqual(await s.js(`[${small(0)},${small(2)}].map(function(f){return f.contentWindow.getComputedStyle(f.contentDocument.querySelector('#ocFloor')).opacity;})`), ['1', '1'], 'the Earth is whole, not half way in');
  });

  await t.test('the night look is seen while it is chosen, and the schedule is what is kept', async () => {
    await s.fresh(); await s.make('fids');
    await s.part('Night look'); await s.press('Other colours'); await s.answered();
    const shown = () => s.js(`out.filter(function(x){return x.action==='show';}).pop().document.changes`);
    assert.deepEqual(await shown(), { v: 1, theme: 'tus-teal-deep' });
    await s.press('By day', '.board-look'); await s.answered();
    assert.deepEqual(await shown(), usual);
    assert.equal((await s.mine()).changes.dayNight.night, 'tus-teal-deep');
    await s.pick('nightStart', '07:00');
    assert.equal((await s.mine()).changes.dayNight.nightStart, '19:00', 'night and day never begin together');
    assert.match((await s.state()).toast, /cannot begin at the same time/);
    // colours of one's own at night; Dark, tried by day, gives them back when another set is taken
    await s.press('← All parts'); await s.part('Colours'); await s.press('My own colours'); await s.colour('[data-colour="part"][data-key="rowOdd"]', ['#102a43']);
    await s.press('← All parts'); await s.part('Night look'); await s.press('My own colours', '.board-tiles'); await s.press('← All parts'); await s.part('Colours'); await s.press('Light');
    const own = (await s.mine()).changes; assert.deepEqual([own.theme, own.dayNight.night, own.customColors.rowOdd], ['mist', 'custom', '#102a43']);
    await s.press('Dark'); assert.deepEqual((await s.mine()).changes.customColors, plain(Board.DARK.paint));
    await s.press('My own colours'); assert.deepEqual((await s.mine()).changes.customColors, own.customColors);
    await s.press('Dark'); await s.press('Light'); assert.deepEqual((await s.mine()).changes, own);
    await s.home();
  });

  await t.test('the gate: boxes, the empty gate, letters, languages, and what is added to its card', async () => {
    await s.fresh(); await s.make('gids');
    const tried = new Set();
    const was = await walk([
      ['blocks', async () => { await s.part('The boxes'); await s.press('Move Pictures and boarding to the left'); }, { aircraft: true, media: true, map: true, order: ['media', 'aircraft', 'map'] }],
      ['blocks', () => s.press('Leave it out'), { aircraft: true, media: true, map: false, order: ['media', 'aircraft', 'map'] }],
      ['hideClock', async () => { await s.part('Pieces'); assert.deepEqual(await switches(), [['Clock and date', 'true']]); await s.press('Clock and date'); assert.deepEqual(await switches(), [['Clock and date', 'false']]); }, true],
      ['bg', async () => { await s.part('Gate with no flight'); await s.press('City photos'); }, { mode: 'photo' }],
      ['bg', () => s.press('Airline scenes'), { mode: 'airline' }],
      ['bg', async () => { await s.press('My pictures'); await choosePictures(['Hills']); }, { mode: 'custom', pics: ['hills'] }],
      ['font', async () => { await s.part('Letters'); await s.press('AC Nord Text'); }, 'ac-nord-text'],
      ['langs', async () => { await s.part('Languages'); await s.pick('lang2', ''); }, ['en']],
      ['langs', async () => { await s.press('← All parts'); await s.press('Picture'); await s.window('Sea'); await s.press('Sea', 'dialog[open]'); }, (d) => assert.deepEqual(d.modules.map((m) => [m.type, m.place, m.span, m.props]), [['image', 'card', 1, { src: R2 + 'sea.svg', fit: 'contain' }]])]
    ], tried);
    assert.deepEqual([...tried].sort(), Board.KEYS.gids.slice().sort());
    assert.match((await s.state()).panel, /It takes turns with the pictures in the middle\. It stays for 22 seconds\./);
    await s.served(); await backAndForth(was);
    // the picture goes to the empty gate while its background is chosen, and back
    const gate = () => s.js(`(out.filter(function(x){return x.action==='state';}).pop()||{}).state`);
    await s.part('Gate with no flight'); assert.equal(await gate(), 'empty');
    await s.press('← All parts'); assert.equal(await gate(), 'flight');
    await s.part('Gate with no flight'); assert.equal(await s.js(`document.querySelectorAll('#easyPanel [data-usual]').length`), 0); await s.press('The usual'); assert.equal((await s.now()).changes.bg, undefined);
    await s.press('← All parts');
    await s.js(`document.querySelector('[data-look="gate"][data-value="empty"]').click()`); await s.till('the empty gate', async () => await gate() === 'empty');
    await s.js(`document.querySelector('#easyPanel [data-go="boxes"]').click()`); assert.equal(await gate(), 'flight', 'the boxes are seen while they are changed');
    await s.press('Back to the usual');
    assert.equal((await s.now()).changes.blocks, undefined);
    // the page and the list say what was done, and nothing that was not
    const said = async () => { await s.press('← All parts'); const words = await s.js(`document.querySelector('#easyPanel [data-go="boxes"] span').textContent`); await s.part('The boxes'); return words; };
    assert.equal(await said(), 'The usual');
    await s.press('Leave it out'); assert.equal((await s.state()).page, 'The boxes'); assert.equal(await said(), 'No map');
    await s.press('Move Flight details to the right'); assert.equal(await said(), 'Another order');
    await s.press('Move Flight details to the left'); await s.press('Show it'); assert.equal(await said(), 'The usual');
    await s.home();
  });

  await t.test('the belt: ready sets, own colours and the rest', async () => {
    await s.fresh(); await s.make('bids');
    const tried = new Set();
    const was = await walk([
      ['customColors', async () => { await s.part('Colours'); assert.match((await s.state()).panel, /light by day and dark by night/); await s.press('As the flight list'); assert.doesNotMatch((await s.state()).panel, /dark by night/); }, (d) => assert.equal(d.changes.customColors.rowOdd, RECORD.customColors.rowOdd)],
      ['customColors', () => s.press('Night'), Board.BELT_LOOKS.find((x) => x.label === 'Night').paint],
      ['customColors', async () => { await s.press('My own colours'); await s.colour('[data-colour="part"][data-key="hdr"]', ['#222222']); }, (d) => { assert.equal(d.changes.customColors.hdr, '#222222'); assert.deepEqual(Object.keys(d.changes.customColors), Board.COLOUR_KEYS.bids); }],
      ['font', async () => { await s.part('Letters'); await s.press('Bricolage'); }, 'bricolage'],
      ['langs', async () => { await s.part('Languages'); await s.pick('lang1', 'fr'); }, ['fr', 'en']],
      ['corners', async () => { await s.part('Corners'); await s.press('Square'); }, 'square'],
      ['foot', async () => { await s.press('← All parts'); await s.press('Colour box'); await s.lit(3); await s.press('Right', '.board-places'); await s.press('Low'); }, 'small']
    ], tried);
    assert.deepEqual([...tried].sort(), Board.KEYS.bids.slice().sort());
    await s.served();
    assert.ok(was.length >= 6);
    await s.home();
  });

  await t.test('the welcome of the belt is never under its clock, not for one frame after a change', async () => {
    await s.fresh(); await s.size(1440, 900); await s.make('bids'); await s.part('Colours');
    await s.till('the weather beside the clock', () => s.js(`!!document.querySelector('#boardStage iframe').contentDocument.querySelector('.b5-clockwx .b5-wx')`));
    // read after each frame is painted: how far the words reach past the clock
    await s.js(`(function(){var w=document.querySelector('#boardStage iframe').contentWindow,d=w.document;window.reach=[];(function frame(){w.requestAnimationFrame(function(){w.setTimeout(function(){
var a=d.querySelector('.b5-welcome'),c=d.querySelector('.b5-clockwx');if(a&&c){var r=d.createRange();r.selectNodeContents(a);reach.push(Math.round(r.getBoundingClientRect().right-c.getBoundingClientRect().left));}frame();},0);});})();return 1;})()`);
    for (const set of ['Blue', 'The usual', 'Night', 'Blue']) {
      const seen = await s.js('reach.length');
      await s.press(set); await s.answered(); await s.till('frames after ' + set, () => s.js(`reach.length>${seen + 40}`));
    }
    const reach = await s.js('reach'); assert.ok(reach.length > 150);
    assert.equal(reach.filter((x) => x > 0).length, 0, 'frames with the welcome under the clock, of ' + reach.length);
    await s.size(1200, 760); await s.home();
  });

  await t.test('in Quebec French stays, and stays first', async () => {
    await s.go('YUL'); await s.make('fids');
    const sent = async () => { await s.answered(); return s.js(`out.filter(function(x){return x.action==='show';}).pop().document.changes.langs`); };
    await s.part('Languages');
    assert.match((await s.state()).panel, /In Quebec, French comes first\./);
    assert.deepEqual(await s.js(`(function(n){return [n.value,n.disabled];})(document.querySelector('[data-pick="lang1"]'))`), ['fr', true], 'it cannot be taken away');
    await s.pick('lang2', 'es'); assert.deepEqual(await sent(), ['fr', 'es']);
    await s.pick('lang2', 'fr'); assert.deepEqual(await sent(), ['fr']);
    await s.press('Back to the usual'); assert.equal(await sent(), undefined);
    await s.home();
  });

  await t.test('what is added: a lit place, words in two languages, moved, wider, under it a colour, taken out', async () => {
    await s.fresh(); await s.make('fids');
    // the strip is empty: the words have all of it, whichever place is picked, so nothing is asked
    await s.press('Add words'); assert.equal((await s.state()).page, 'Words');
    let d = await s.now();
    assert.deepEqual(d.modules.map((m) => [m.type, m.place, m.span]), [['text', 'left', 3]]);
    assert.deepEqual(await s.js(`[].map.call(document.querySelectorAll('#easyPanel .board-row > span'),function(n){return n.textContent;})`), ['Line up', 'Place', 'Width'], 'no row has the name of the page');
    await s.press('← All parts'); assert.match((await s.state()).panel, /Your words take all the room\. Make them narrower first\./);
    await s.part('Words');
    const ready = d.modules[0].props.text;
    assert.deepEqual(Object.keys(ready).sort(), NINE.slice().sort(), 'it begins in all nine languages');
    assert.deepEqual([ready.en, ready.fr], ['WELCOME TO MONCTON', 'BIENVENUE À MONCTON']);
    // typed over a ready message: no language goes on saying the old sentence
    const type = (lang, words) => s.js(`(function(){var n=document.querySelector('[data-word="${lang}"]');n.value=${JSON.stringify(words)};n.dispatchEvent(new Event('input',{bubbles:true}));n.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await type('en', 'Hello there');
    assert.deepEqual((await s.now()).modules[0].props.text, { en: 'Hello there' });
    assert.deepEqual(await s.js(`[].map.call(document.querySelectorAll('[data-word]'),function(n){return n.value;})`), ['Hello there', ''], 'and its field is empty');
    assert.match((await s.state()).panel, /This screen still needs Français\./);
    await type('fr', 'Bonjour');
    d = await s.now();
    assert.deepEqual(d.modules[0].props.text, { en: 'Hello there', fr: 'Bonjour' });
    // a long sentence is cut short in the list: it pushes nothing out of the panel
    await type('en', 'The parking lot is closed for snow removal until seven this evening'); await s.now(); await s.press('← All parts');
    assert.deepEqual(await s.js(`(function(){var end=document.querySelector('#easyPanel .board-list').getBoundingClientRect().right;return [].filter.call(document.querySelectorAll('#easyPanel .board-list span'),function(n){return n.getBoundingClientRect().right>end;}).map(function(n){return n.textContent;});})()`), []);
    // and too long for a third; made short again, it may be narrow at once
    const narrow = () => s.js(`document.querySelector('[data-act="span"][data-value="1"]').title`);
    await s.part('Words'); assert.equal(await narrow(), 'The words are too long for it');
    await type('en', 'Hello there'); await s.now(); assert.equal(await narrow(), '');
    assert.match((await s.state()).panel, /In every language of this screen\./, 'two languages are enough here');
    // the others, only if somebody likes
    await s.press('Other languages'); await s.window('The same words in other languages');
    assert.deepEqual(await s.js(`[].map.call(document.querySelectorAll('dialog[open] [data-nine]'),function(n){return n.dataset.nine;})`), NINE);
    await s.js(`(function(n){n.value='مرحبا';n.dispatchEvent(new Event('input',{bubbles:true}));})(document.querySelector('dialog[open] [data-nine="ar"]'))`);
    await s.press('Done', 'dialog[open]');
    assert.deepEqual((await s.now()).modules[0].props.text, { en: 'Hello there', fr: 'Bonjour', ar: 'مرحبا' });
    assert.equal(await s.js(`document.querySelector('[data-word="en"]').maxLength`), 180, 'as many letters as its place takes');
    await s.press('One third'); assert.equal(await s.js(`document.querySelector('[data-word="en"]').maxLength`), 60);
    await s.press('Two thirds'); assert.deepEqual([(await s.now()).modules[0].span, await s.js(`document.querySelector('[data-word="en"]').maxLength`)], [2, 120]);
    await s.press('One third'); await s.press('Right');
    assert.deepEqual((await s.now()).modules.map((m) => [m.place, m.span]), [['right', 1]]);
    await s.press('To the left'); await s.press('Yellow');
    d = await s.now();
    assert.deepEqual([d.modules[0].props.align, d.modules[0].props.color], ['left', '#f9c20b']);
    await s.press('The usual colour'); assert.equal((await s.now()).modules[0].props.color, undefined);
    await s.press('← All parts'); assert.doesNotMatch((await s.state()).panel, /all the room/); await s.press('Colour box'); await s.lit(3);
    assert.equal((await s.state()).page, 'Where do you want it?');
    assert.deepEqual(await s.js(`[].map.call(document.querySelectorAll('.board-places button'),function(b){return b.textContent;})`), ['Left', 'Middle', 'Right']);
    // the words that stand there do not run through the name of the place
    assert.match(await s.js(`getComputedStyle(document.querySelector('.board-places [data-place="right"]')).backgroundColor`), /^rgb\(/);
    await s.press('Right', '.board-places'); await s.press('All of it');
    d = await s.now();
    assert.deepEqual(d.modules.map((m) => [m.type, m.place, m.span]), [['text', 'right', 1], ['box', 'left', 3]], 'the colour lies under the words');
    await s.press('Red'); assert.equal((await s.now()).modules[1].props.fill, '#a52a2a');
    await s.press('← All parts'); await s.press('Picture'); await s.window('Hills');
    // the window: whole names, and no tile that is a black or a white square
    const find = (word) => s.js(`(function(n){n.value=${JSON.stringify(word)};n.dispatchEvent(new Event('input',{bubbles:true}));})(document.querySelector('#pickerSearch'))`);
    await find('skyteam'); await s.till('the square is left out', () => s.js(`[].some.call(document.querySelectorAll('.picker-item'),function(n){return n.hidden;})`));
    const tiles = await s.js(`[].filter.call(document.querySelectorAll('.picker-item'),function(n){return !n.hidden;}).map(function(n){var w=n.querySelector('small');return [w.textContent,w.scrollWidth<=w.clientWidth];})`);
    assert.ok(tiles.length > 3 && tiles.every((one) => one[1]), JSON.stringify(tiles));
    await find(''); await s.window('Hills');
    assert.deepEqual(await s.js(`[].map.call(document.querySelectorAll('.picker-heading'),function(n){return n.textContent;})`), ['Your pictures', 'Pictures and logos that come with it']);
    await s.press('Hills', 'dialog[open]'); await s.press('Left', '#easyPanel .easy-choices'); await s.press('Fill the place');
    d = await s.now();
    assert.deepEqual([d.modules[2].place, d.modules[2].props], ['left', { src: R2 + 'hills.svg', fit: 'cover' }]);
    await s.press('Take it out');
    assert.equal((await s.now()).modules.length, 2);
    await s.js(`document.querySelector('#easyUndo').click()`);
    assert.equal((await s.now()).modules.length, 3, 'Undo brings it back');
    // the Delete key does the same for the part that is picked
    await s.part('Picture'); await s.js(`document.activeElement.blur()`); await s.key('Delete');
    assert.equal((await s.now()).modules.length, 2);
    await s.part('Words'); await s.press('Take it out'); await s.part('Colour box'); await s.press('Take it out');
    d = await s.now();
    assert.deepEqual([d.changes, d.modules], [usual, []]);
    await s.home();
  });

  await t.test('a ready message reached with the keyboard is never behind the row of buttons', async () => {
    await s.fresh(); await s.make('gids'); await s.size(1200, 520);
    await s.js(`document.querySelector('#easyPanel [data-add="text"]').click()`);
    await s.till('the words', () => s.js(`!!document.querySelector('#easyPanel [data-act="ready"]')`));
    await s.js(`document.querySelector('#easyPanel [data-act="ready"]').click()`); await s.till('the window', () => s.js(`!!document.querySelector('dialog[open] .easy-foot')`));
    const hidden = await s.js(`(function(){var b=document.querySelector('#easyDialogBody'),all=[].filter.call(b.querySelectorAll('button'),function(n){return !n.closest('.easy-foot');});b.scrollTop=0;
return {scrolls:b.scrollHeight>b.clientHeight+40,count:all.length,under:all.filter(function(n){n.focus();return n.getBoundingClientRect().bottom>b.querySelector('.easy-foot').getBoundingClientRect().top+1;}).map(function(n){return n.textContent.trim();})};})()`);
    assert.ok(hidden.scrolls && hidden.count > 5, JSON.stringify(hidden)); assert.deepEqual(hidden.under, []);
    await s.key('Escape'); await s.size(1200, 760); await s.home();
  });

  await t.test('the message bar leads to words of your own, and the middle of a gate to a picture: one press each', async () => {
    await s.fresh(); await s.make('fids');
    await s.part('Message bar'); assert.match((await s.state()).panel, /Another sentence\? It goes above this bar\./);
    await s.press('Your own words'); assert.equal((await s.state()).page, 'Words');
    let d = await s.now(); assert.deepEqual(d.modules.map((m) => [m.type, m.span]), [['text', 3]]);
    // once there are some, the button goes to them
    await s.part('Message bar'); await s.press('Your own words'); assert.equal((await s.state()).page, 'Words'); assert.equal((await s.now()).modules.length, 1);
    await s.press('Take it out'); await s.press('Clock'); await s.lit(3); await s.press('Left', '.board-places'); await s.press('All of it'); await s.now();
    await s.part('Message bar'); assert.match((await s.state()).panel, /There is no free place for your own words\./); assert.equal(await s.js(`document.querySelector('.board-more button').disabled`), true);
    await s.home();
    await s.fresh(); await s.make('gids');
    const middle = () => s.till('the middle box', () => s.js(`(function(){var m=came.filter(function(x){return x.event==='parts';}).pop(),p=m&&m.parts.filter(function(x){return x.part==='media'&&x.shown!==false;})[0],o=document.querySelector('.board-over').getBoundingClientRect();return p?[o.left+(p.rect.x+p.rect.w/2)*o.width/1920,o.top+(p.rect.y+p.rect.h/2)*o.height/1080]:null;})()`));
    const [x, y] = await middle(); for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await s.mouse(type, x, y);
    await s.till('its page', async () => (await s.state()).page === 'The boxes');
    const first = () => s.js(`document.querySelector('#easyPanel h2').nextElementSibling.textContent`);
    assert.equal(await first(), 'Put a picture here', 'it stands first');
    await s.press('Put a picture here'); await s.window('Sea'); await s.press('Sea', 'dialog[open]');
    d = await s.now(); assert.deepEqual(d.modules.map((m) => [m.type, m.place, m.props.src]), [['image', 'card', R2 + 'sea.svg']]);
    assert.equal((await s.state()).page, 'Picture');
    await s.part('The boxes'); await s.press('Flight details', '#easyPanel .board-boxes'); assert.notEqual(await first(), 'Put a picture here', 'only for the box that takes one');
    await s.press('Pictures and boarding', '#easyPanel .board-boxes'); await s.press('Change the picture here'); assert.equal((await s.state()).page, 'Picture');
    await s.home();
  });

  await t.test('the waiting line stays until the loading screen of the board has gone, so the first click counts; one that never goes is taken away', async () => {
    // what is seen of the loading screen at the moment the waiting line goes
    const watch = () => s.js(`(function(){window.gone=null;window.readyAt=0;addEventListener('message',function(e){if(e.data&&e.data.event==='ready'&&!readyAt)readyAt=performance.now();});var box=document.querySelector('#boardStage');var eye=new MutationObserver(function(){var w=box.querySelector('.board-wait'),f=box.querySelector('.board-frame iframe');if(!w||!w.hidden||!f||!readyAt||gone)return;var n=f.contentDocument.getElementById('fidsLoader'),c=n&&f.contentWindow.getComputedStyle(n);gone={seen:c&&c.display!=='none'?Number(c.opacity):0,after:performance.now()-readyAt};eye.disconnect();});eye.observe(box,{subtree:true,childList:true,attributes:true});})()`);
    for (const family of ['fids', 'gids', 'bids']) {
      await s.fresh(); await watch(); await s.make(family);
      const now = await s.till('the waiting line goes', () => s.js('window.gone'), 30000);
      assert.ok(now.seen <= 0.01, family + ': ' + JSON.stringify(now));
      await s.home();
    }
    // one that stays: it is waited for a while, then it is not on the picture either
    await s.fresh(); await watch();
    await s.js(`(function(){var iv=setInterval(function(){var f=document.querySelector('.board-frame iframe'),n=null;try{n=f.contentDocument.getElementById('fidsLoader');}catch(e){}if(!n)return;clearInterval(iv);n.style.setProperty('display','flex','important');n.style.setProperty('opacity','1','important');},5);})()`);
    await s.make('gids');
    const now = await s.till('the waiting line goes all the same', () => s.js('window.gone'), 30000);
    assert.equal(now.seen, 0); assert.ok(now.after > 3000 && now.after < 4000 + 2500 * PACE, JSON.stringify(now));
    await s.home();
  });

  await t.test('the small picture of a gate has its map, on the first card and on the card of a design', async () => {
    const map = (card) => s.js(`(function(){var f=document.querySelector('${card} .board-thumb iframe.is-there');if(!f)return null;var d=f.contentDocument,b=d.getElementById('gateMapBox'),m=d.querySelector('img#ocDesignMap');if(!m)return {map:false};return m.decode().then(function(){var c=document.createElement('canvas');c.width=m.naturalWidth;c.height=m.naturalHeight;var g=c.getContext('2d');g.drawImage(m,0,0);var x=g.getImageData(0,0,c.width,c.height).data,n={},black=0,i;for(i=0;i<x.length;i+=4){n[(x[i]>>3)+','+(x[i+1]>>3)+','+(x[i+2]>>3)]=1;if(x[i]+x[i+1]+x[i+2]<12)black++;}return {map:true,wide:Math.abs(m.offsetWidth-b.offsetWidth)<2&&Math.abs(m.offsetHeight-b.offsetHeight)<2,colours:Object.keys(n).length,black:black/(x.length/4)};});})()`);
    const good = async (card) => { await s.js(`(function(){var n=document.querySelector('${card}');if(n)n.scrollIntoView();return 1;})()`); const now = await s.till('the picture of ' + card, () => map(card), 40000); assert.ok(now.map && now.wide && now.colours > 100 && now.black < 0.2, card + ' ' + JSON.stringify(now)); };
    await s.fresh(); await good('[data-make="gids"]');
    await s.make('gids'); await s.part('Letters'); await s.press('AC Nord Text'); const id = (await s.now()).id; await s.home();
    await good('[data-picture="' + id + '"]');
    await s.go(); await good('[data-picture="' + id + '"]');
  });

  await t.test('a place is given up with Esc or Cancel, and nothing was added', async () => {
    await s.fresh(); await s.make('bids');
    for (const way of [() => s.key('Escape'), () => s.press('Cancel')]) {
      await s.press('Clock'); await s.lit(3);
      await way();
      assert.equal(await s.js(`document.querySelectorAll('.board-places button').length`), 0);
      assert.match((await s.state()).page, /Click on the picture/);
    }
    assert.equal(await s.mine(), undefined);
    await s.home();
  });

  await t.test('a click on the picture picks the part under it; a pointer shows its name first', async () => {
    await s.fresh(); await s.make('fids');
    const spot = (name) => s.till('the part ' + name, () => s.js(`(function(){var m=came.filter(function(x){return x.event==='parts';}).pop(),p=m&&m.parts.filter(function(x){return x.part==='${name}';})[0],o=document.querySelector('.board-over').getBoundingClientRect();return p?[o.left+(p.rect.x+p.rect.w/2)*o.width/1920,o.top+(p.rect.y+p.rect.h/2)*o.height/1080]:null;})()`));
    const point = async (name, press) => { const [x, y] = await spot(name); for (const type of press ? ['mouseMoved', 'mousePressed', 'mouseReleased'] : ['mouseMoved']) await s.mouse(type, x, y); };
    for (const [name, says, page] of [['logo', 'Airport logo', 'Airport logo'], ['messages', 'Message bar', 'Message bar'], ['status', 'Flights', 'Flights'], ['bottom', 'Under the flights', 'Under the flights']]) {
      await point(name);
      await s.till('the name ' + says, async () => (await s.state()).hover === says);
      await point(name, true);
      await s.till(says + ' is picked', async () => (await s.state()).picked === says).catch(() => 0);
      const now = await s.state();
      assert.deepEqual([now.picked, now.page], [says, page], name);
      await s.press('← All parts');
    }
    // the row of a list shows its part on the picture, for a hand or a keyboard
    await s.js(`document.querySelector('[data-go="logo"]').dispatchEvent(new PointerEvent('pointerover',{bubbles:true}))`);
    await s.till('the name of the logo', async () => (await s.state()).hover === 'Airport logo');
    await s.home();
  });

  await t.test('Esc works with the board in hand, one step at a time; the Back button of the browser leads to the start', async () => {
    await s.fresh(); await s.make('fids');
    await s.part('Size of the rows'); await s.press('Small'); await s.now();
    // the window of the board has the keys: they come back to the Studio
    await s.js(`document.querySelector('.board-frame iframe').contentWindow.focus()`);
    await s.key('Escape'); await s.till('all the parts again', async () => /Click on the picture/.test((await s.state()).page));
    const id = (await s.mine()).id;
    await s.till('the address names it', () => s.js(`new URLSearchParams(location.search).get('design')===${JSON.stringify(id)}`));
    await s.key('Escape'); await s.till('the start page', async () => (await s.state()).start);
    await s.till('a clean address', () => s.js(`location.search==='?ap=YQM'`));
    const open = async () => { await s.js(`document.querySelector('#easyDesigns [data-open="' + ${JSON.stringify(id)} + '"]').click()`); await s.opened(); };
    await open(); await s.js('history.back()');
    await s.till('the start page', async () => (await s.state()).start);
    assert.equal(await s.js('location.search'), '?ap=YQM');
    await s.js('history.forward()'); await s.opened();
    assert.equal((await s.mine()).id, id); assert.equal((await s.state()).start, false, 'Forward opens it again');
    // a window on top goes first
    await s.press('Put it on the board', '.easy-bar'); await s.window('Just show it on this computer');
    await s.js('history.back()'); await s.till('the window is gone', () => s.js(`!document.querySelector('dialog[open]')`));
    assert.equal((await s.state()).start, false);
    // another screen opened before the browser has gone back: it stays open, and Back still leads to the start page
    await s.js(`new Promise(function(done){addEventListener('popstate',function(){setTimeout(done,0);},{once:true});document.querySelector('#easyHome').click();document.querySelector('[data-make="bids"]').click();})`);
    assert.equal((await s.state()).start, false, 'nobody is sent back to the start page'); await s.opened();
    await s.part('Letters'); assert.equal(await s.js('location.search'), '?ap=YQM', 'nothing changed yet: the address names no design');
    await s.js('history.back()'); await s.till('the start page', async () => (await s.state()).start);
    await open(); await s.till('the address names it again', () => s.js(`new URLSearchParams(location.search).get('design')===${JSON.stringify(id)}`));
    await s.home();
  });

  await t.test('Esc, undo and redo pressed in the board itself act here, once, and nothing else it says is a key', async () => {
    await s.fresh(); await s.make('fids');
    await s.part('Size of the rows'); await s.press('Small'); await s.now(); await s.press('Large'); await s.now();
    const size = async () => (await s.now()).changes.rowSize;
    // the key lands in the page of the board, which says which one it was
    const inside = async (key, more) => { const n = await s.js(`came.filter(function(m){return m.event==='key';}).length`); await s.js(`(function(w){w.document.body.dispatchEvent(new w.KeyboardEvent('keydown',Object.assign({key:${JSON.stringify(key)},bubbles:true,cancelable:true},${JSON.stringify(more || {})})));})(document.querySelector('.board-frame iframe').contentWindow)`); await s.till('the board says it', () => s.js(`came.filter(function(m){return m.event==='key';}).length===${n + 1}`), 5000); };
    await inside('z', { metaKey: true }); assert.equal(await size(), 'small', 'one step back, not two');
    await inside('z', { metaKey: true, shiftKey: true }); assert.equal(await size(), 'large');
    await inside('z', { ctrlKey: true }); assert.equal(await size(), 'small');
    await inside('y', { ctrlKey: true }); assert.equal(await size(), 'large');
    // the same words from anywhere else, or a key that is none of the three
    await s.js(`(function(){var m=function(key,v){return {type:'oc-board-design',v:v||1,event:'key',key:key};};window.postMessage(m('undo'),'*');window.postMessage(m('Escape'),'*');document.querySelector('.board-frame iframe').contentWindow.eval("parent.postMessage({type:'oc-board-design',v:1,event:'key',key:'Delete'},'*');parent.postMessage({type:'oc-board-design',v:2,event:'key',key:'undo'},'*')");return new Promise(function(r){setTimeout(r,120);});})()`);
    assert.equal(await size(), 'large'); assert.equal((await s.state()).page, 'Flights');
    // Esc: the part is left, then the screen, one press each
    await inside('Escape'); assert.match((await s.state()).page, /Click on the picture/); assert.equal((await s.state()).start, false);
    await inside('Escape').catch(() => {}); await s.till('the start page', async () => (await s.state()).start);
  });

  await t.test('what the board corrects is said beside the choice', async () => {
    await s.fresh(); await s.make('fids');
    await s.part('Colours'); await s.press('My own colours'); await s.answered();
    assert.doesNotMatch((await s.state()).panel, /so they can be read/, 'own colours begin without a word of blame');
    await s.colour('[data-colour="part"][data-key="text"]', ['#0c0c30']); await s.answered();
    await s.till('the note', async () => /The words in the rows are lighter so they can be read\./.test((await s.state()).panel));
    assert.equal((await s.mine()).changes.customColors.text, '#0c0c30', 'the choice itself is kept');
    await s.press('Teal'); await s.answered();
    assert.doesNotMatch((await s.state()).panel, /so they can be read/);
    await s.home();
  });

  await t.test('a refused design never stays: the last good one is back, said in words, and Undo does not bring it up', async () => {
    await s.fresh(); await s.make('fids');
    await s.part('Top band'); await s.press('Teal'); await s.now();
    await s.press('Red'); await s.now();
    const rev = await s.js(`out.filter(function(x){return x.action==='show';}).pop().rev`);
    // the next one is refused, as an older board would
    await s.js(`window.no=function(){document.querySelector('.board-frame iframe').contentWindow.eval("parent.postMessage({type:'oc-board-design',v:1,event:'refused',rev:${rev + 1},reason:'band'},location.origin)")}`);
    await s.js(`document.querySelector('.board-frame iframe').contentWindow.eval("addEventListener('message',function(e){if(e.data.action==='show'&&e.data.rev===${rev + 1}){e.stopImmediatePropagation();top.no();}},true)")`);
    await s.press('Purple');
    await s.till('the last good one', async () => (await s.mine()).changes.band === '#a52a2a');
    const now = await s.state();
    assert.equal(now.toast, 'The board cannot show that colour, so nothing was changed.');
    await s.js(`document.querySelector('#easyUndo').click()`);
    assert.equal((await s.now()).changes.band, '#0f7c86');
    await s.home();
  });

  await t.test('an upright TV is the board opened upright, and the design is the same', async () => {
    await s.fresh(); await s.make('gids');
    // the board chooses its layout when it opens: each shape is a board opened anew
    const mark = () => s.js(`document.querySelector('.board-frame iframe').contentWindow.before=true`), old = () => s.js(`!!document.querySelector('.board-frame iframe').contentWindow.before`);
    await mark(); await s.press('Upright TV', '.board-look'); await s.opened();
    assert.equal(await old(), false);
    assert.deepEqual(await s.js(`(function(w){return [w.innerWidth,w.innerHeight];})(document.querySelector('.board-frame iframe').contentWindow)`), [1080, 1920]);
    await mark(); await s.press('Wide TV', '.board-look'); await s.opened();
    assert.equal(await old(), false);
    assert.deepEqual(await s.js(`(function(w){return [w.innerWidth,w.innerHeight];})(document.querySelector('.board-frame iframe').contentWindow)`), [1920, 1080]);
    assert.equal(await s.mine(), undefined, 'a way of looking is no change');
    await s.home();
  });

  await t.test('a board that does not open says so, and what to do', async () => {
    await s.fresh();
    await s.js(`(function(){var go=window.setTimeout;window.setTimeout=function(f,ms){return go.call(window,f,ms===12000?300:ms);};var make=document.createElement.bind(document);document.createElement=function(n){var e=make(n);if(n==='iframe'&&!window.mended)Object.defineProperty(e,'src',{set:function(){},get:function(){return '';}});return e;};})()`);
    await s.js(`document.querySelector('[data-make="fids"]').click()`);
    await s.till('the reason', () => s.js(`/does not open just now\\. Your design is safe/.test(document.querySelector('.board-wait').textContent)`));
    await s.js('window.mended=true'); await s.press('Try again', '.board-wait'); await s.js(`out.length=0`); await s.opened();
    await s.home();
  });

  await t.test('no tool that does nothing: no second editor, and Full screen is the board itself', async () => {
    await s.fresh(); await s.make('bids');
    assert.equal(await s.js(`[].some.call(document.querySelectorAll('button'),function(b){return b.getClientRects().length&&/More tools/.test(b.textContent);})`), false);
    await s.press('Full screen', '.easy-bar');
    await s.till('the whole board', () => s.js(`document.querySelector('#boardStage').classList.contains('is-whole')`));
    await s.key('Escape');
    await s.till('closed', () => s.js(`!document.querySelector('#boardStage').classList.contains('is-whole')`));
    assert.equal((await s.state()).start, false, 'one thing at a time');
    await s.home();
  });

  await t.test('on a TV: an unchanged screen is kept when it is put on one, and its line says which board plays it', async () => {
    await s.fresh(); await s.make('gids');
    await s.press('Put it on the board', '.easy-bar'); await s.window('Gate 4');
    await s.press('Gate 4', 'dialog[open]'); await s.press('Put it on Gate 4', 'dialog[open]'); await s.window('Look at it');
    const doc = await s.mine(), line = s.screen('GATE44');
    assert.deepEqual([line.boardDesign, 'design' in line, line.board, line.gate], [doc.id, false, 'gids', '4']);
    assert.equal(await s.js(`[].filter.call(document.querySelectorAll('dialog[open] a'),function(a){return /Look at it/.test(a.textContent);})[0].getAttribute('href')`), '../gids?ap=YQM&design=' + doc.id + '&gate=4');
    await s.press('Close', 'dialog[open]');

    // changed since: the bar and the card say what the TV shows, and one
    // button sends the change; after it the words are gone
    const bar = () => s.js(`(function(n){return n.hidden?'':n.innerText.replace(/\\s+/g,' ').trim();})(document.querySelector('#easyBehind'))`);
    const card = () => s.js(`[].map.call(document.querySelectorAll('#easyDesigns .easy-about'),function(n){return n.innerText.replace(/\\s+/g,' ');}).filter(function(x){return /Gate/.test(x);}).join()`);
    const version = async () => (await s.call('GET', '/api/studio/live/YQM/' + doc.id)).json, earlier = 'The TV still shows the earlier version. Send the change to Gate 4';
    assert.equal(await bar(), '');
    const before = await version();
    const change = async (words) => { await s.part('The boxes'); await s.press(words); await s.served(); };
    await change('Move Pictures and boarding to the left');
    await s.till('the bar says it', async () => (await bar()) === earlier);
    assert.equal((await version()).version, before.version, 'the TV has the earlier one');
    await s.home(); await s.till('the card says it', async () => (await card()).includes('On TV: Gate 4') && (await card()).includes(earlier));
    await s.js(`document.querySelector('[data-send="${doc.id}"]').click()`); await s.window('Gate 4 shows the change within about a minute.');
    const now = await version();
    assert.deepEqual([now.version, now.document.changes], [before.version + 1, (await s.mine()).changes], 'the change is on the TV');
    await s.press('Close', 'dialog[open]');
    await s.till('the card says it no more', async () => (await card()).includes('On TV: Gate 4') && !/earlier version/.test(await card()));
    // taken back: the TV is right again, without sending
    await s.js(`document.querySelector('[data-open="${doc.id}"]').click()`); await s.opened(); assert.equal(await bar(), '');
    await change('Move Pictures and boarding to the right'); await s.till('the bar says it again', async () => (await bar()) === earlier);
    await s.press('Undo', '.easy-bar'); await s.till('nothing to send', async () => (await bar()) === '');
    await s.home();
    await s.till('its card says so', () => s.js(`/On TV/.test(document.querySelector('#easyDesigns').innerText)`));
  });

  // v24283 — the board of the airport on the website: the first choice for a
  // design made on the real board, kept in the record of the airport by the
  // server, said on its card, and behind after a change until it is updated
  await t.test('on the website: a flight list becomes the board of YQM, its card says so, a change says the website is behind, and one button sends it', async () => {
    await s.fresh(); await s.make('fids');
    await s.part('Size of the rows'); await s.press('Small'); await s.now();
    await s.press('Put it on the board', '.easy-bar'); await s.window('Where should it show?'); await s.window('The YQM board on the website');
    assert.equal(await s.js(`document.querySelector('dialog[open] [data-tv-site]').getAttribute('aria-pressed')`), 'true', 'the website is picked first');
    await s.pic('4-put-it-on-the-board');
    await s.press('Put it on the website', 'dialog[open]'); await s.window('The YQM board on the website shows it within about a minute.');
    const doc = await s.mine();
    const record = async () => (await s.call('GET', '/api/airport-config/YQM')).json.boardDesigns;
    assert.deepEqual(await record(), { fids: doc.id }, 'kept in the record of the airport');
    assert.ok((await s.call('GET', '/api/studio/live/YQM/' + doc.id)).json.version >= 1, 'published');
    assert.equal(await s.js(`[].filter.call(document.querySelectorAll('dialog[open] a'),function(a){return /Look at it/.test(a.textContent);})[0].getAttribute('href')`), '../fids?ap=YQM');
    await s.press('Close', 'dialog[open]');
    // a change: the line under the name says the website is behind, and sends it
    const bar = () => s.js(`(function(n){return n.hidden?'':n.innerText.replace(/\\s+/g,' ').trim();})(document.querySelector('#easyBehind'))`);
    const version = async () => (await s.call('GET', '/api/studio/live/YQM/' + doc.id)).json.version;
    assert.equal(await bar(), '');
    const before = await version();
    await s.part('Size of the rows'); await s.press('Large'); await s.served();
    await s.till('the line says it', async () => (await bar()) === 'The website shows the older version. Update the website').catch(async () => {
      const list = (await s.call('GET', '/api/studio/designs/YQM', undefined, 'Bearer ' + s.token)).json;
      assert.fail('the line under the name: ' + JSON.stringify([await bar(), await s.js(`document.querySelector('#easySaved').textContent`), list.boardDesigns, list.docs[doc.id]]));
    });
    await s.pic('6-website-shows-the-older-version');
    assert.equal(await version(), before, 'the website has the older one');
    await s.js(`document.querySelector('#easyBehindGo').click()`); await s.window('The website shows the change within about a minute.');
    assert.equal(await version(), before + 1);
    assert.deepEqual(await record(), { fids: doc.id }, 'still the board of the airport');
    await s.press('Close', 'dialog[open]'); await s.till('nothing to send', async () => (await bar()) === '');
    // another change, and the green button at once, before it is saved: its
    // window knows, and sends it as well
    await s.part('Size of the rows'); await s.press('Small');
    await s.press('Put it on the board', '.easy-bar'); await s.window('The website shows the older version.');
    assert.deepEqual(await s.js(`(function(n){return [n.disabled,n.getAttribute('aria-pressed')];})(document.querySelector('dialog[open] [data-tv-site]'))`), [false, 'true'], 'the website is picked again');
    await s.pic('4b-put-it-on-the-board-after-a-change');
    await s.press('Update the website', 'dialog[open]'); await s.window('The website shows the change within about a minute.');
    assert.equal(await version(), before + 2);
    assert.deepEqual(await record(), { fids: doc.id });
    await s.press('Close', 'dialog[open]'); await s.till('nothing to send again', async () => (await bar()) === '');
    // its card on the start page
    await s.home();
    await s.till('the card says On the website', () => s.js(`(function(n){return !!n&&/On the website/.test(n.closest('.easy-design').innerText);})(document.querySelector('#easyDesigns [data-open="${doc.id}"]'))`));
    assert.doesNotMatch(await s.js(`document.querySelector('#easyDesigns [data-open="${doc.id}"]').closest('.easy-design').innerText`), /not on a TV/, 'every TV with no design of its own shows it');
    await s.pic('6b-start-page');
    // taken off from the same window
    await s.js(`document.querySelector('[data-open="${doc.id}"]').click()`); await s.opened();
    await s.press('Put it on the board', '.easy-bar'); await s.window('On the website now');
    await s.press('Take it off the website', 'dialog[open]'); await s.window('goes back to its usual look. Your design is kept.');
    await s.press('Take it off the website', 'dialog[open]'); await s.window('shows its usual look within about a minute. Your design is kept.');
    assert.equal(await record(), undefined, 'the record names none');
    await s.press('Close', 'dialog[open]');
    await s.home();
  });

  await t.test('every link to a design made on a board opens that board, a gate at its gate; the player is for the other kinds', async () => {
    // the address of every link of the Studio comes from one place
    const easy = read('fids-current', 'js', 'studio.js'), play = new Function('airportContext', 'Boards', /function playAddress[\s\S]*?\n  }/.exec(easy)[0] + '\nreturn playAddress;')({ iata: 'YQM' }, Board);
    assert.deepEqual([play('look-1', 'gids', 'board', 'A4'), play('look-1', 'gids', 'board', ''), play('look-1', 'fids', 'board', '4'), play('look-1', 'bids', 'board'), play('look-1', 'checkin', undefined), play('look-1', 'gids', undefined, '4'), play('look-1', 'gids', undefined, ''), play('look-1', 'bids', undefined, '', '2')],
      ['../gids?ap=YQM&design=look-1&gate=A4', '../gids?ap=YQM&design=look-1', '../fids?ap=YQM&design=look-1', '../bids?ap=YQM&design=look-1', 'player.html?ap=YQM&design=look-1', 'player.html?ap=YQM&design=look-1&gate=4', 'player.html?ap=YQM&design=look-1', 'player.html?ap=YQM&design=look-1&belt=2']);
    assert.deepEqual([...easy.matchAll(/(?:player\.html|\.\.\/(?:fids|gids|bids)\b)/g)].length, 1, 'no other place writes one');
    await s.fresh();
    // on this computer, opened from a gate board: the new tab shows that gate
    await s.js(`history.replaceState(null,'','?ap=YQM&from=gids&gate=3')`); await s.make('gids');
    await s.js(`window.__tab={closed:false,close:function(){},location:{href:''}};window.open=function(){return window.__tab;};1`);
    await s.press('Put it on the board', '.easy-bar'); await s.window('Just show it on this computer'); await s.press('Just show it on this computer', 'dialog[open]'); await s.window('It is in the new tab');
    const went = new URL(await s.js('window.__tab.location.href'));
    assert.deepEqual([went.pathname, went.search], ['/gids', '?ap=YQM&design=' + (await s.mine()).id + '&gate=3']);
    await s.press('Close', 'dialog[open]'); await s.home();
  });

  await t.test('check-in: its card and its panel have the two languages and the look of the airport as soon as its record is in', async () => {
    let come = null;
    s.late = new Promise((r) => { come = r; }); s.record = { langs: ['en', 'es'] };
    try {
      await s.fresh();
      const card = () => s.js(`(document.querySelector('[data-make="checkin"] .scene-thumb')||{}).textContent||''`);
      await s.till('its picture', async () => /Enregistrement/.test(await card()));
      assert.equal(await s.js(`!!document.querySelector('[data-make="checkin"] .ck-ask')`), false, 'as on a TV: nothing is asked in a small picture');
      come();
      await s.till('the languages of the airport on the card', async () => /Facturación/.test(await card()));
      assert.doesNotMatch(await card(), /Enregistrement/);
      await s.js(`document.querySelector('[data-make="checkin"]').click()`);
      const pair = () => s.js(`[].map.call(document.querySelectorAll('#easyPanel [data-pair]'),function(n){return n.value;}).join()`);
      await s.till('its panel', async () => (await pair()) === 'en,es');
      assert.match(await s.js(`document.querySelector('#studioCanvas').textContent`), /Check-in[\s\S]*Facturación/);
      const pick = (at, code) => s.js(`(function(n){n.value='${code}';n.dispatchEvent(new Event('change',{bubbles:true}));})(document.querySelector('[data-pair="${at}"]'))`);
      await pick(1, 'de');
      assert.match(await s.js(`document.querySelector('#studioCanvas').textContent`), /Abflug|Flug/, 'the second language is on the picture at once');
      assert.deepEqual((await s.kept()).map((d) => d.languages.enabled.join()), ['en,de']);
      await s.press('Undo', '.easy-bar'); await s.till('the pair of the airport again', async () => (await pair()) === 'en,es');
      await pick(1, ''); assert.equal(await pair(), 'en,');
      await s.press('Back to the usual'); assert.equal(await pair(), 'en,es');
      await s.home();
    } finally { s.late = null; s.record = null; come(); }
  });

  await t.test('check-in on a TV: the airline and the counters are asked first, once, and the counters take the hand from field to field', async () => {
    await s.fresh(); await s.js(`localStorage.removeItem('orion_studio_all_airlines:v1')`);
    await s.js(`document.querySelector('[data-make="checkin"]').click()`);
    const list = () => s.js(`[].map.call(document.querySelectorAll('#easyPanel .easy-parts button'),function(n){return n.children[0].textContent+': '+n.children[1].textContent;})`);
    await s.till('its panel', async () => (await list()).length === 2);
    assert.deepEqual(await list(), ['Airline: All airlines', 'Counters: Which ones?']);
    assert.match(await s.js(`document.querySelector('#studioCanvas .ck-ask').textContent`), /Which counters\?/);
    const put = (sel, value) => s.js(`document.querySelector('${sel}').value='${value}';1`);
    await s.press('Put it on the board', '.easy-bar'); await s.window('Which airline checks in here?');
    await s.press('Next', 'dialog[open]'); await s.window('Pick an airline, or All airlines.');
    await put('#tvAirline', 'PD'); await s.press('Next', 'dialog[open]'); await s.window('Which counters?');
    await put('#tvFrom', '5'); await put('#tvTo', '8'); await s.press('Next', 'dialog[open]'); await s.window('Which TV?');
    assert.match(await s.js(`document.querySelector('#studioCanvas').textContent`), /PD2294[\s\S]*5[\s\S]*8/, 'it is on the picture behind the window');
    await s.window('Just show it on this computer');
    await s.js(`(function(b){if(b)b.click();})(document.querySelector('dialog[open] summary'))`); await s.press('Departures hall', 'dialog[open]'); await s.press('Put it on Departures hall', 'dialog[open]'); await s.window('Departures hall shows it within about a minute.');
    const line = s.screen('HALL22'); assert.deepEqual([line.board, line.boardDesign || '', !!line.design], ['checkin', '', true]);
    await s.press('Put the normal board back', 'dialog[open]'); await s.window('Your design is kept.'); assert.equal(s.screen('HALL22').board, 'fids');
    await s.press('Close', 'dialog[open]');
    assert.deepEqual(await list(), ['Airline: ' + await s.js('FIDS_SHARED_AIRLINE.PD'), 'Counters: 5 to 8']);
    await s.press('Put it on the board', '.easy-bar'); await s.window('Which TV?'); await s.key('Escape');
    // a number is typed, and the hand goes to the other field
    await s.press('Counters', '#easyPanel .easy-parts');
    await s.js(`(function(a,b){a.focus();a.value='3';b.focus();})(document.querySelector('[data-counter-from]'),document.querySelector('[data-counter-to]'));document.querySelector('[data-counter-from]').dispatchEvent(new Event('change',{bubbles:true}));1`);
    await s.till('counter 3', () => s.js(`!!document.querySelector('[data-counter="3"]')`));
    assert.equal(await s.js(`document.activeElement.matches('[data-counter-to]')`), true, 'the hand stays in the field it went to');
    await s.press('← All parts'); assert.deepEqual((await list())[1], 'Counters: 3 to 8');
    await s.home();
  });

  // EVERY ADDRESS THE STUDIO ASKS FOR, the boards in its frames with it: the
  // start page, each editor and its panels. A new one has to be put here, so
  // somebody says what it is. Files of the site itself are not listed, nor are
  // its tables of gates and taxiways (which city: that of the example flight).
  // (/api/emergency: whether the emergency screen is on the TVs, v24318)
  const MAY_ASK = ['/api/airport-config/YQM', '/api/emergency/YQM', '/api/screen-hours/YQM', '/api/airline-override/YQM', '/api/me', '/api/studio/designs/YQM', '/api/studio/kit/YQM', '/api/studio/sections/YQM', '/api/studio/templates/YQM', '/api/screens', '/api/media-library', '/api/media-assignments', '/api/dry-dock'].map((p) => 'fids-proxy.n-leblanc1984.workers.dev' + p)
    .concat(['fonts.googleapis.com/css2', 'fonts.gstatic.com', 'cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js', '/fids', '/gids', '/bids', '/studio/index.html', '/menu.html', '/assets/asset-manifest.json',
      // the weather of the example cities and the pictures of a city on the gate board
      '/wxcurrent', '/wxsun', '/wxdaily', 'api.openverse.org/v1/images/', 'images.unsplash.com']);
  const HOTELS = /\/accor\//;
  let addresses = [];
  await t.test('nothing is looked up: every address the Studio asks for, on the start page, in each editor and with every panel open', async () => {
    s.asked.length = 0; await s.fresh();
    await s.till('three pictures', () => s.js(`document.querySelectorAll('#easyKinds .board-thumb iframe.is-there').length===3`), 40000);
    for (const family of ['fids', 'gids', 'bids']) {
      await s.make(family);
      // the board has asked what it asks by itself when its settings and its pictures are in
      await s.till('the board at rest', async () => { const n = s.asked.length; await new Promise((r) => setTimeout(r, 700)); return s.asked.length === n; });
      // the adverts of a gate ask for the hotels of the city only after a while: asked for here at once
      if (family === 'gids') await s.js(`document.querySelector('#boardStage iframe').contentWindow.fetch('https://fids-proxy.n-leblanc1984.workers.dev/accor/catalog/v1/hotels?latLng=1,1').then(function(){return 1;},function(){return 0;})`);
      await s.home();
    }
    await s.js(`document.querySelector('[data-make="checkin"]').click()`);
    await s.till('its panel', () => s.js(`document.querySelectorAll('#easyPanel .easy-parts button').length===2`));
    for (const part of ['Airline', 'Counters']) { await s.press(part, '#easyPanel .easy-parts'); await s.press('← All parts'); }
    await s.js(`[].forEach.call(document.querySelectorAll('#easyPanel details'),function(n){n.open=true;})`);
    await s.till('the Studio at rest', async () => { const n = s.asked.length; await new Promise((r) => setTimeout(r, 700)); return s.asked.length === n; });
    await s.home();
    addresses = [...new Set(s.asked)].filter((x) => !/^GET \/[^?]+\.(js|css|svg|png|jpe?g|webp|gif|ico|woff2?|mp4)$/.test(x) && !/^GET \/data\/(gates|taxi)\/[A-Za-z]{3}\.json$/.test(x) && !/^(GET|PUT) [a-z0-9.-]+\/api\/studio\/designs\/YQM\/[a-z0-9_-]+$/.test(x));
    assert.ok(addresses.some((x) => /airport-config/.test(x)), 'it does hear what is asked');
    // of a design on a TV, the version the TV shows (our own store)
    assert.deepEqual(addresses.filter((x) => !HOTELS.test(x) && !/workers\.dev\/api\/studio\/live\/YQM\/[\w-]+$/.test(x) && !MAY_ASK.some((ok) => x === 'GET ' + ok || (/^[a-z]/.test(ok) && !/workers\.dev/.test(ok) && x.startsWith('GET ' + ok)))), []);
  });
  await t.test('no hotel catalogue either', () => { assert.deepEqual(addresses.filter((x) => HOTELS.test(x)), []); });

  await t.test('an older design says so in small letters, opens as before, and is never turned into the new kind', async () => {
    await s.fresh();
    const old = Schema.newDocument({ airport: AIR, family: 'fids', name: 'From before', id: 'from-before' });
    const desk = Schema.newDocument({ airport: AIR, family: 'checkin', name: 'Desk', id: 'desk' });
    assert.ok(old.modules.length > 1 && !old.base);
    await s.js(`localStorage.setItem('orion_studio_documents:v1:yqm',${JSON.stringify(JSON.stringify([old, desk]))})`);
    await s.go();
    const label = (id) => s.js(`(function(n){return n&&!n.hidden?n.textContent:'';})(document.querySelector('[data-older="${id}"]'))`);
    await s.till('the card', () => s.js(`!!document.querySelector('[data-older="from-before"]')`));
    assert.equal(await label('from-before'), 'Older kind'); assert.equal(await label('desk'), '', 'check-in is as it was');
    await s.js(`document.querySelector('[data-open="from-before"]').click()`);
    await s.till('the Studio draws it', () => s.js(`document.querySelector('#boardStage').hidden&&!document.querySelector('#studioCanvas').hidden&&document.querySelectorAll('#studioCanvas [data-module-id],#studioCanvas .canvas-module').length>0`));
    // every part is drawn, and one press on a part gives its panel in the one editor
    await s.till('its parts are drawn', () => s.js(`document.querySelectorAll('#studioCanvas .canvas-module').length===${old.modules.filter((m) => m.enabled).length}`));
    const [x, y] = await s.js(`(function(r){return [r.left+r.width/2,r.top+r.height/2];})(document.querySelector('#studioCanvas [data-module-type="flight-table"]').getBoundingClientRect())`);
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await s.mouse(type, x, y);
    await s.till('its panel', () => s.js(`(document.querySelector('#easyPanel h2')||{}).textContent==='Flight list'`));
    await s.home();
    assert.equal((await s.kept()).find((d) => d.id === 'from-before').base, undefined);
  });

  await t.test('from 360 px up: nothing is cut, and the picture stays in sight while a choice is made', async () => {
    await s.fresh(); await s.make('fids');
    for (const [w, h] of [[1200, 760], [1000, 760], [768, 1000], [390, 800], [360, 740]]) {
      await s.size(w, h);
      await s.till('the new size', () => s.js(`new Promise(function(r){requestAnimationFrame(function(){requestAnimationFrame(function(){r(innerWidth===${w});});});})`));
      for (const name of ['Colours', 'Letters', 'Night look', 'Message bar']) {
        await s.part(name);
        const cut = await s.js(`(function(){var out=[];if(document.documentElement.scrollWidth>innerWidth)out.push('the page '+document.documentElement.scrollWidth);[].forEach.call(document.querySelectorAll('#easyPanel button,#easyPanel h2,#easyPanel input,.easy-bar button,.board-look button'),function(n){var r=n.getBoundingClientRect();if(r.width&&(r.right>innerWidth+1||r.left<-1))out.push(n.textContent);});return out;})()`);
        assert.deepEqual(cut, [], name + ' at ' + w);
        const last = await s.js(`(function(){var all=document.querySelectorAll('#easyPanel button');all[all.length-1].scrollIntoView({block:'end'});var r=document.querySelector('.board-view').getBoundingClientRect(),b=document.querySelector('.easy-bar').getBoundingClientRect();return [r.top>=b.bottom-1,r.bottom<=innerHeight];})()`);
        assert.deepEqual(last, [true, true], 'the picture is in sight at ' + w + ' with ' + name);
      }
    }
    await s.size(1200, 760); await s.home();
  });

  await t.test('a small picture on its way is a light tile that moves; one that cannot be had stands still', async () => {
    await s.fresh();
    const tile = (kind) => s.js(`(function(){var n=document.querySelector('[data-make="${kind}"] .board-thumb'),g=getComputedStyle(n);return {there:!!n.querySelector('iframe'),none:n.dataset.none||'',moves:g.animationName,light:(g.backgroundImage+g.backgroundColor).match(/rgb\\((\\d+), (\\d+), (\\d+)\\)/g).every(function(c){return c.match(/\\d+/g).every(function(x){return x>200;});})};})()`);
    await s.till('a board at work', () => s.js(`!!document.querySelector('.board-worker')`));
    assert.deepEqual(await tile('bids'), { there: false, none: '', moves: 'board-coming', light: true }, 'the belt waits for its turn');
    await s.till('the turn of the gate', () => s.js(`(function(f){return !!f&&/gids/.test(f.src)&&!!f.contentWindow&&!!f.contentDocument.body&&/gids/.test(f.contentWindow.location.pathname);})(document.querySelector('.board-worker'))`), 20000);
    await s.js(`document.querySelector('.board-worker').contentWindow.eval("parent.postMessage({type:'oc-board-design',v:1,event:'refused'},'*')")`);
    await s.till('the belt, after the gate that said no', async () => (await tile('bids')).there, 30000);
    assert.deepEqual(await tile('gids'), { there: false, none: 'yes', moves: 'none', light: true });
    assert.equal((await tile('bids')).moves, 'none', 'nothing moves behind a picture');
  });

  await t.test('a screen opened while the small pictures are being made does not leave a card without one', async () => {
    await s.fresh();
    await s.till('a picture is being made', () => s.js(`!!document.querySelector('.board-worker')`));
    await s.js(`document.querySelector('[data-make="bids"]').click()`); await s.opened();
    assert.equal(await s.js(`document.querySelectorAll('.board-worker').length`), 0, 'only the board on screen is open');
    await s.home();
    await s.till('all three', () => s.js(`[].every.call(document.querySelectorAll('#easyKinds .board-thumb'),function(n){var f=n.querySelector('iframe.is-there');return !!f&&f.contentDocument.body.textContent.length>200;})`), 40000);
  });

  assert.deepEqual(s.errors, [], 'nothing went wrong on the page');
});
