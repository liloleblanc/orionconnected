// ═══════════════════════════════════════════════════════════════════════════
// v24251 — LIBRARY UPLOADS ARE CHECKED PROPERLY.
//
// Every file the worker puts into the picture store (a media library upload,
// an airport logo, an airline logo of the old staff menu, a Vecteezy import)
// is a PNG, JPEG, WebP or GIF picture, an MP4 or WebM video (ads only), or a
// plain SVG drawing in UTF-8, 5 MB at most (logos only), kept as UTF-8. The
// kind is read from the first bytes of
// the file, never from the type the upload claims. Anything else is refused
// (415) with the reason, and nothing is kept. The size is checked from
// Content-Length before the body is read (413 at once), and again while it is
// read. Who may upload is as before.
//
// The worker runs as written against fakes: nothing leaves this process
// (fetch is refused, or answered here for the Vecteezy cases). Passwords and
// signing secrets are made at run time.
// ═══════════════════════════════════════════════════════════════════════════
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const workerPath = path.join(ROOT, 'workers', 'fids-proxy.js');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const PASS = crypto.randomBytes(12).toString('hex');
const MB = 1024 * 1024;

const realFetch = globalThis.fetch;
const noNetwork = async (u) => { throw new Error('no network in this test: ' + String(u).slice(0, 60)); };
test.before(() => { globalThis.fetch = noNetwork; });
test.after(() => { globalThis.fetch = realFetch; });

// ── FILES, WITH THEIR REAL FIRST BYTES ─────────────────────────────────────
const b64 = (s) => new Uint8Array(Buffer.from(s, 'base64'));
const bytes = (...parts) => new Uint8Array(Buffer.concat(parts.map((p) => (typeof p === 'string' ? Buffer.from(p, 'latin1') : Buffer.from(p)))));
const box = (type, body) => { const b = Buffer.from(body); const h = Buffer.alloc(8); h.writeUInt32BE(8 + b.length, 0); h.write(type, 4, 'latin1'); return Buffer.concat([h, b]); };
const ftyp = (major, ...compatible) => box('ftyp', Buffer.concat([Buffer.from(major, 'latin1'), Buffer.from([0, 0, 2, 0]), ...compatible.map((c) => Buffer.from(c, 'latin1'))]));
const EBML = (docType) => bytes([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01, 0x42, 0xf7, 0x81, 0x01, 0x42, 0xf2, 0x81, 0x04, 0x42, 0xf3, 0x81, 0x08, 0x42, 0x82, 0x80 | docType.length], docType, [0x42, 0x87, 0x81, 0x02, 0x42, 0x85, 0x81, 0x02, 0x18, 0x53, 0x80, 0x67, 0x01, 0, 0, 0, 0, 0, 0, 0]);

const PNG = b64('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==');
const JPEG = b64('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=');
const WEBP = b64('UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==');
const GIF = b64('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7');
const MP4 = bytes(ftyp('isom', 'isom', 'iso2', 'avc1', 'mp41'), box('free', Buffer.alloc(0)), box('mdat', Buffer.alloc(64, 7)));
const IPHONE_MP4 = bytes(ftyp('mp42', 'mp41', 'mp42', 'isom'), box('mdat', Buffer.alloc(32, 1)));
const WEBM = EBML('webm');
const SVG = '<?xml version="1.0" encoding="UTF-8"?>\n<!-- Generator: a drawing program -->\n'
  + '<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">\n'
  + '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 10 10">'
  + '<style>.a{fill:url(#g);font-family:Helvetica}</style><defs><linearGradient id="g"><stop offset="0" stop-color="#003"/></linearGradient></defs>'
  + '<rect id="r" class="a" width="10" height="10"/><use xlink:href="#r"/><use href="#r" x="1"/>'
  // an embedded picture whose letters hold "/on...=", which is no event handler
  + '<image width="1" height="1" xlink:href="data:image/png;base64,iVBORw0KGgo/onAAAANSUhEUg/onload=="/>'
  + '<text x="1" y="9">Moncton on time</text></svg>';
const SVG_BYTES = new TextEncoder().encode(SVG);

// The kinds kept, each with a type it is not sent as.
const KEPT = [
  ['PNG', PNG, 'video/mp4', 'png', 'image/png', 'image'],
  ['JPEG', JPEG, 'image/png', 'jpg', 'image/jpeg', 'image'],
  ['WebP', WEBP, 'application/octet-stream', 'webp', 'image/webp', 'image'],
  ['GIF', GIF, 'text/html', 'gif', 'image/gif', 'image'],
  ['MP4', MP4, 'image/png', 'mp4', 'video/mp4', 'video'],
  ['MP4 from a phone', IPHONE_MP4, 'video/quicktime', 'mp4', 'video/mp4', 'video'],
  ['WebM', WEBM, '', 'webm', 'video/webm', 'video']
];
// What is refused, said in plain words, whatever it is sent as.
const REFUSED = [
  ['a PNG start and no more (a made-up picture)', bytes([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]), 'image/png', /this file is not one$/],
  ['a page sent as a PNG', bytes('<!DOCTYPE html><html><body><script>alert(1)</script></body></html>'), 'image/png', /this file is a web page$/],
  ['a page with no doctype', bytes('<html><img src=x onerror=alert(1)></html>'), 'image/jpeg', /this file is a web page$/],
  ['a ZIP package', bytes([0x50, 0x4b, 0x03, 0x04, 20, 0, 0, 0], 'vector.eps'), 'image/jpeg', /this file is a ZIP package$/],
  ['an EPS file', bytes('%!PS-Adobe-3.0 EPSF-3.0\n%%BoundingBox: 0 0 10 10\n'), 'image/png', /this file is an EPS \(PostScript\) file$/],
  ['an EPS file with a preview', bytes([0xc5, 0xd0, 0xd3, 0xc6, 30, 0, 0, 0]), 'image/png', /this file is an EPS \(PostScript\) file$/],
  ['an Illustrator file', bytes('%PDF-1.6\n%\xe2\xe3\xcf\xd3\n1 0 obj'), 'image/svg+xml', /this file is a PDF or Illustrator \(AI\) file$/],
  ['a Photoshop file', bytes('8BPS', [0, 1, 0, 0, 0, 0, 0, 0]), 'image/png', /this file is a Photoshop \(PSD\) file$/],
  ['a QuickTime video', bytes(ftyp('qt  ', 'qt  '), box('mdat', Buffer.alloc(16))), 'video/mp4', /this file is a QuickTime \(MOV\) video$/],
  ['a Matroska video', EBML('matroska'), 'video/webm', /this file is a Matroska \(MKV\) video$/],
  ['a HEIC picture', bytes(ftyp('heic', 'mif1', 'heic'), box('meta', Buffer.alloc(8))), 'image/jpeg', /this file is a HEIC or AVIF picture$/],
  ['a gzip file', bytes([0x1f, 0x8b, 8, 0, 0, 0, 0, 0]), 'image/svg+xml', /this file is a compressed \(gzip\) file$/],
  ['a TIFF picture', bytes([0x49, 0x49, 0x2a, 0x00, 8, 0, 0, 0]), 'image/png', /this file is a TIFF picture$/],
  ['plain words', bytes('picture'), 'image/png', /this file is not one$/]
];
// SVG logos that would run or fetch something when opened.
const svg = (inner, head = '') => head + '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">' + inner + '</svg>';
const BAD_SVG = [
  ['a script', svg('<script>alert(1)</script>'), /holds a script$/],
  ['a script with a prefix', '<svg:svg xmlns:svg="http://www.w3.org/2000/svg"><svg:script>alert(1)</svg:script></svg:svg>', /this file is not one$|holds a script$/],
  ['a script in capitals', svg('<SCRIPT>alert(1)</SCRIPT>'), /holds a script$/],
  ['onload', svg('<rect width="1" height="1"/>').replace('<svg ', '<svg onload="alert(1)" '), /holds an event handler/],
  ['onclick, spaced', svg('<rect\n  ONCLICK = "alert(1)" width="1"/>'), /holds an event handler/],
  ['a foreignObject', svg('<foreignObject width="9" height="9"><div xmlns="http://www.w3.org/1999/xhtml">x</div></foreignObject>'), /holds a foreignObject/],
  ['a link to a picture elsewhere', svg('<image href="https://tracker.example.invalid/p.png" width="1" height="1"/>'), /holds a link to another file$/],
  ['an xlink to another SVG', svg('<use xlink:href="other.svg#a"/>'), /holds a link to another file$/],
  ['an unquoted link', svg('<image href=//example.invalid/p.png />'), /holds a link to another file$/],
  ['javascript: in character references', svg('<a href="&#x6A;avascript&#58;alert(1)"><rect width="1" height="1"/></a>'), /holds a script$/],
  ['javascript: split by a tab', svg('<a xlink:href="java&#9;script:alert(1)"><rect width="1"/></a>'), /holds a script$/],
  ['an embedded SVG', svg('<image href="data:image/svg+xml;base64,PHN2Zy8+" width="1"/>'), /holds a link to another file$/],
  ['url() elsewhere', svg('<rect style="fill:url(https://example.invalid/x.svg#p)" width="1"/>'), /holds a link to another file$/],
  ['url() hidden by a CSS escape', svg('<style>rect{fill:u\\72l(https://example.invalid/x)}</style><rect width="1"/>'), /holds a link to another file$/],
  ['@import', svg('<style>@import "https://example.invalid/a.css";</style>'), /holds a link to another file$/],
  ['image-set()', svg('<style>rect{background:image-set("https://example.invalid/a.png" 1x)}</style>'), /holds a link to another file$/],
  ['a link set by an animation', svg('<a><animate attributeName="href" to="https://example.invalid/"/><rect width="1"/></a>'), /holds a link to another file$/],
  ['a style sheet elsewhere', svg('<rect width="1"/>', '<?xml-stylesheet type="text/css" href="https://example.invalid/a.css"?>'), /holds a link to another file$/],
  ['an entity', svg('<text>&x;</text>', '<!DOCTYPE svg [<!ENTITY x SYSTEM "file:///etc/passwd">]>'), /holds an entity declaration/],
  ['an iframe', svg('<iframe src="https://example.invalid/"/>'), /holds an embedded page or object$/],
  ['not UTF-8', bytes('<svg xmlns="http://www.w3.org/2000/svg"><text>\xff\xfe</text></svg>'), /must be plain text \(UTF-8\)/],
  // another character set: read as ISO-2022-JP a browser drops the escapes, and "scr<ESC>(Bipt" opens as a script
  ['another character set', bytes('<?xml version="1.0" encoding="ISO-2022-JP"?><svg xmlns="http://www.w3.org/2000/svg"><scr\x1b(Bipt>alert(1)</scr\x1b(Bipt></svg>'), /must be plain text \(UTF-8\)/],
  ['an event handler in another character set', bytes('<?xml version="1.0" encoding="iso-2022-jp"?><svg xmlns="http://www.w3.org/2000/svg" o\x1b(Bnload="alert(1)"/>'), /must be plain text \(UTF-8\)/],
  ['another character set, said with no escapes', svg('<rect width="1"/>', "<?xml version='1.0' encoding = 'Shift_JIS'?>"), /must be plain text \(UTF-8\)/],
  ['a control character', svg('<text>a\x1bb</text>'), /must be plain text \(UTF-8\)/],
  // an XHTML element fetches its own files when the SVG is opened
  ['an XHTML picture', svg('<h:img xmlns:h="http://www.w3.org/1999/xhtml" srcset="https://example.invalid/p.png 1x"/>'), /holds a piece of a web page \(XHTML\)$/],
  ['an XHTML video poster', svg('<g xmlns="http://www.w3.org/1999/xhtml"><video poster="https://example.invalid/p.png"/></g>'), /holds a piece of a web page \(XHTML\)$/],
  ['an XHTML name in character references', svg('<h:img xmlns:h="http&#58;//www.w3.org/1999/xhtml" srcset="https://example.invalid/p.png"/>'), /holds a piece of a web page \(XHTML\)$/]
];
const asBytes = (x) => (typeof x === 'string' ? new TextEncoder().encode(x) : x);

// ── THE WORLD: THE REAL WORKER, A STORE IN MEMORY ──────────────────────────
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
  const r = { password: { alg: 'pbkdf2-sha256', salt: salt.toString('base64'), iterations: 1000, hash: crypto.pbkdf2Sync(PASS, salt, 1000, 32, 'sha256').toString('base64') }, role, displayName: role, createdAt: '2026-01-01T00:00:00.000Z' };
  if (airports) r.airports = airports;
  return r;
}
const OLD_ITEM = { id: 'old-mov', type: 'video', category: 'ads', source: 'upload', r2Key: 'media-library/old-mov.mov', url: 'https://pics.invalid/media-library/old-mov.mov', mimeType: 'video/quicktime', sizeBytes: 9, label: 'Kept as it is', uploadedAt: 1 };

async function world(extraEnv) {
  const mod = await import(workerPath);
  const kv = fakeKv();
  const files = new Map(), types = new Map();
  const env = {
    FIDS_USERS: kv, JWT_SECRET: crypto.randomBytes(24).toString('hex'),
    FIDS_ASSETS: { async put(k, b, o) { files.set(k, new Uint8Array(b.buffer ? b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) : b)); types.set(k, o && o.httpMetadata && o.httpMetadata.contentType); }, async delete(k) { files.delete(k); }, async get() { return null; } },
    ...(extraEnv || {})
  };
  kv.m.set('user:admin', JSON.stringify(account('admin')));
  kv.m.set('user:yqm', JSON.stringify(account('operator', ['YQM'])));
  kv.m.set('user:yhz', JSON.stringify(account('operator', ['YHZ'])));
  kv.m.set('user:wall', JSON.stringify(account('viewer')));
  kv.m.set('airport:YQM', JSON.stringify({ displayName: 'Moncton', logo: { url: 'https://pics.invalid/airports/yqm/logo.png?v=1', r2Key: 'airports/yqm/logo.png' } }));
  kv.m.set('media-library', JSON.stringify({ items: [OLD_ITEM] }));
  files.set('airports/yqm/logo.png', new Uint8Array([1]));
  files.set('media-library/old-mov.mov', new Uint8Array([2]));
  const start = new Set(files.keys());
  async function call(method, p, body, token, type, headers = {}) {
    const h = { 'CF-Connecting-IP': '203.0.113.7', ...headers };
    if (type !== undefined) { if (type) h['Content-Type'] = type; } else h['Content-Type'] = 'application/json';
    if (token) h.Authorization = 'Bearer ' + token;
    const init = { method, headers: h };
    if (body instanceof ReadableStream) { init.body = body; init.duplex = 'half'; }
    else if (body !== undefined) init.body = type !== undefined ? body : JSON.stringify(body);
    const res = await mod.default.fetch(new Request('https://fids-proxy.test' + p, init), env, { waitUntil() {}, passThroughOnException() {} });
    return { status: res.status, json: await res.json().catch(() => null) };
  }
  const token = async (username) => { const r = await call('POST', '/auth/login', { username, password: PASS }); assert.equal(r.status, 200, username + ' signs in'); return r.json.token; };
  const kept = (k) => JSON.parse(kv.m.get(k) || 'null');
  const added = () => [...files.keys()].filter((k) => !start.has(k));
  const items = () => kept('media-library').items;
  return { kv, env, files, types, call, token, kept, added, items };
}

// A body read a part at a time, counted: how much of it the worker took.
function counted(first, size, partBytes = 64 * 1024) {
  const seen = { read: 0 };
  let sent = 0;
  const stream = new ReadableStream({
    pull(c) {
      if (sent >= size) { c.close(); return; }
      const n = Math.min(partBytes, size - sent);
      const part = new Uint8Array(n);
      if (sent === 0) part.set(first.subarray(0, Math.min(first.length, n)));
      sent += n; seen.read = sent;
      c.enqueue(part);
    }
  }, { highWaterMark: 0 });
  return { stream, seen };
}

// A body sent a part at a time, as it is.
function inParts(body, partBytes) {
  let at = 0;
  return new ReadableStream({
    pull(c) {
      if (at >= body.length) { c.close(); return; }
      c.enqueue(body.slice(at, at + partBytes));
      at += partBytes;
    }
  }, { highWaterMark: 0 });
}
// A text body of `size` bytes: `first`, then blank space, counted as counted().
function countedText(first, size, partBytes = 64 * 1024) {
  const seen = { read: 0 };
  let sent = 0;
  const stream = new ReadableStream({
    pull(c) {
      if (sent >= size) { c.close(); return; }
      const n = Math.min(partBytes, size - sent);
      const part = new Uint8Array(n).fill(0x20);
      if (sent === 0) part.set(first.subarray(0, Math.min(first.length, n)));
      sent += n; seen.read = sent;
      c.enqueue(part);
    }
  }, { highWaterMark: 0 });
  return { stream, seen };
}

// ── EVERY KIND KEPT, AS WHAT IT IS ─────────────────────────────────────────
test('each kind is kept as what its first bytes say, never as the type the upload claims', async () => {
  const w = await world();
  const admin = await w.token('admin');
  for (const [name, body, claimed, ext, mime, type] of KEPT) {
    const r = await w.call('POST', '/api/media-library/upload?label=' + encodeURIComponent(name) + '&category=ads', body, admin, claimed);
    assert.equal(r.status, 200, name + ': ' + JSON.stringify(r.json));
    const item = r.json.item;
    assert.match(item.r2Key, new RegExp('^media-library/[0-9a-f-]{36}\\.' + ext + '$'), name);
    assert.deepEqual([item.type, item.mimeType, item.sizeBytes, item.category], [type, mime, body.length, 'ads'], name);
    assert.equal(w.types.get(item.r2Key), mime, name + ': kept with the type of its kind');
    assert.deepEqual(w.files.get(item.r2Key), body, name + ': the file as it was sent');
  }
  assert.equal(w.added().length, KEPT.length);
});

test('a picture is a picture for every use; a video only for an ad; an SVG only for a logo', async () => {
  const w = await world();
  const admin = await w.token('admin');
  const up = (category, body, type) => w.call('POST', '/api/media-library/upload?label=x&category=' + category, body, admin, type);
  for (const category of ['ads', 'airport-logo', 'airline-logo', 'background']) {
    for (const [name, body] of [['PNG', PNG], ['JPEG', JPEG], ['WebP', WEBP], ['GIF', GIF]]) assert.equal((await up(category, body, 'image/png')).status, 200, category + ': ' + name);
  }
  // videos: ads only
  for (const [category, noun] of [['airport-logo', 'A logo must be a PNG, JPEG, WebP, GIF or SVG picture'], ['airline-logo', 'A logo must be a PNG, JPEG, WebP, GIF or SVG picture'], ['background', 'A background must be a PNG, JPEG, WebP or GIF picture']]) {
    for (const body of [MP4, WEBM]) {
      const r = await up(category, body, 'video/mp4');
      assert.equal(r.status, 415, category);
      assert.equal(r.json.error, noun + ', and this file is a video');
    }
  }
  // SVG: the two logo kinds only, kept as an SVG
  for (const category of ['airport-logo', 'airline-logo']) {
    const r = await up(category, SVG_BYTES, 'application/octet-stream');
    assert.equal(r.status, 200, category + ': ' + JSON.stringify(r.json));
    assert.match(r.json.item.r2Key, /\.svg$/);
    // kept as UTF-8, so a browser reads it as it was checked; the item says what it is
    assert.equal(w.types.get(r.json.item.r2Key), 'image/svg+xml; charset=utf-8');
    assert.equal(r.json.item.mimeType, 'image/svg+xml');
  }
  const before = w.added().length;
  for (const [category, said] of [['ads', 'An ad must be a PNG, JPEG, WebP or GIF picture, or an MP4 or WebM video, and an SVG picture can only be a logo'], ['background', 'A background must be a PNG, JPEG, WebP or GIF picture, and an SVG picture can only be a logo']]) {
    const r = await up(category, SVG_BYTES, 'image/svg+xml');
    assert.equal(r.status, 415, category);
    assert.equal(r.json.error, said);
  }
  // an unknown category is an ad, as before
  assert.equal((await up('nonsense', SVG_BYTES, 'image/svg+xml')).status, 415);
  assert.equal(w.added().length, before, 'nothing refused was kept');
});

test('anything else is refused with what it is, in plain words, and nothing is kept', async () => {
  const w = await world();
  const admin = await w.token('admin');
  const yqm = await w.token('yqm');
  const lib = w.kv.m.get('media-library'), cfg = w.kv.m.get('airport:YQM');
  for (const [name, body, claimed, end] of REFUSED) {
    const r = await w.call('POST', '/api/media-library/upload?label=x', body, admin, claimed);
    assert.equal(r.status, 415, name + ': ' + JSON.stringify(r.json));
    assert.match(r.json.error, /^An ad must be a PNG, JPEG, WebP or GIF picture, or an MP4 or WebM video, and /, name);
    assert.match(r.json.error, end, name);
    // the same for a logo, by an Admin or a Manager of the airport, and an airline logo
    const logo = await w.call('POST', '/api/airport-config/YQM/logo', body, yqm, claimed);
    assert.equal(logo.status, 415, name + ' as a logo');
    assert.match(logo.json.error, /^A logo must be a PNG, JPEG, WebP, GIF or SVG picture, and /, name);
    assert.match(logo.json.error, end, name);
    const airline = await w.call('POST', '/api/airline-override/YQM/AC/logo', body, admin, claimed);
    assert.equal(airline.status, 415, name + ' as an airline logo');
  }
  // a video is no logo
  const v = await w.call('POST', '/api/airport-config/YQM/logo', MP4, admin, 'image/png');
  assert.deepEqual([v.status, v.json.error], [415, 'A logo must be a PNG, JPEG, WebP, GIF or SVG picture, and this file is a video']);
  assert.deepEqual(w.added(), [], 'no file kept');
  assert.equal(w.kv.m.get('media-library'), lib, 'the library as it was');
  assert.equal(w.kv.m.get('airport:YQM'), cfg, 'the airport as it was');
  assert.equal(w.kv.m.get('overrides:YQM'), undefined, 'no airline logo');
  // an empty file is still an empty file
  assert.equal((await w.call('POST', '/api/media-library/upload', new Uint8Array(0), admin, 'image/png')).status, 400);
});

test('an SVG logo that would run or fetch something is refused on every logo route; a plain one is kept', async () => {
  const w = await world();
  const admin = await w.token('admin');
  const routes = [
    ['the library, as an airport logo', '/api/media-library/upload?label=x&category=airport-logo'],
    ['the library, as an airline logo', '/api/media-library/upload?label=x&category=airline-logo'],
    ['the logo of YQM', '/api/airport-config/YQM/logo'],
    ['an airline logo of YQM', '/api/airline-override/YQM/AC/logo']
  ];
  for (const [name, body, said] of BAD_SVG) {
    for (const [where, p] of routes) {
      const r = await w.call('POST', p, asBytes(body), admin, 'image/svg+xml');
      assert.equal(r.status, 415, where + ', ' + name + ': ' + JSON.stringify(r.json));
      assert.match(r.json.error, /^(An SVG logo must be|A logo must be a PNG, JPEG, WebP, GIF or SVG picture, and this file is not one)/, where + ', ' + name);
      assert.match(r.json.error, said, where + ', ' + name);
    }
  }
  assert.deepEqual(w.added(), [], 'none was kept');
  // as an ad it is no logo at all
  const ad = await w.call('POST', '/api/media-library/upload?label=x', asBytes(BAD_SVG[0][1]), admin, 'image/svg+xml');
  assert.equal(ad.json.error, 'An ad must be a PNG, JPEG, WebP or GIF picture, or an MP4 or WebM video, and an SVG picture can only be a logo');
  // a plain drawing, with its own links (#name) and an embedded picture, is kept everywhere
  for (const [where, p] of routes) {
    const r = await w.call('POST', p, SVG_BYTES, admin, 'image/svg+xml');
    assert.equal(r.status, 200, where + ': ' + JSON.stringify(r.json));
  }
  assert.equal(w.added().filter((k) => k.endsWith('.svg')).length, 4);
  assert.ok([...w.types.values()].every((t) => t === 'image/svg+xml; charset=utf-8'), [...w.types.values()].join(' '));
});

test('an SVG is read as UTF-8, past a long comment or DOCTYPE to its first element, and is 5 MB at most', async () => {
  const w = await world();
  const admin = await w.token('admin');
  const LIB_LOGO = '/api/media-library/upload?label=x&category=airport-logo';
  const enc = (t) => new TextEncoder().encode(t);
  // a character set that reads UTF-8 letters the same is kept, as old drawing programs write it
  for (const said of ['UTF-8', 'utf8', 'ISO-8859-1', 'us-ascii']) {
    const r = await w.call('POST', LIB_LOGO, enc(SVG.replace('encoding="UTF-8"', 'encoding="' + said + '"')), admin, 'image/svg+xml');
    assert.equal(r.status, 200, said + ': ' + JSON.stringify(r.json));
  }
  // its first element after a long licence comment (12 KB), sent in parts
  const LONG = '<?xml version="1.0" encoding="UTF-8"?>\n<!-- ' + 'Licence: free to use with credit. '.repeat(360) + '-->\n';
  assert.ok(LONG.length > 4096 * 2);
  let r = await w.call('POST', LIB_LOGO, inParts(enc(LONG + svg('<rect width="1" height="1"/>')), 1024), admin, 'image/svg+xml');
  assert.equal(r.status, 200, 'after a long comment: ' + JSON.stringify(r.json));
  r = await w.call('POST', '/api/airport-config/YQM/logo', inParts(enc(LONG + svg('<rect width="1" height="1"/>')), 1024), admin, 'image/svg+xml');
  assert.equal(r.status, 200, 'the logo of YQM, after a long comment: ' + JSON.stringify(r.json));
  // a part that ends inside the first tag: "<s" now, "vg ..." with the next part
  const cutAt = '<!-- ' + 'x'.repeat(4096 - 2 - 5 - 4) + ' -->';
  assert.equal(cutAt.length + 2, 4096);
  r = await w.call('POST', LIB_LOGO, inParts(enc(cutAt + svg('<rect width="1"/>')), 4096), admin, 'image/svg+xml');
  assert.equal(r.status, 200, 'its first tag across two parts: ' + JSON.stringify(r.json));
  // and what follows the long comment is checked as before
  r = await w.call('POST', LIB_LOGO, inParts(enc(LONG + svg('<script>alert(1)</script>')), 1024), admin, 'image/svg+xml');
  assert.deepEqual([r.status, r.json.error], [415, 'An SVG logo must be a plain drawing, and this one holds a script']);
  r = await w.call('POST', LIB_LOGO, inParts(enc(LONG + '<html><body>x</body></html>'), 1024), admin, 'image/svg+xml');
  assert.deepEqual([r.status, r.json.error], [415, 'A logo must be a PNG, JPEG, WebP, GIF or SVG picture, and this file is a web page']);
  r = await w.call('POST', '/api/media-library/upload?label=x', inParts(enc(LONG + svg('<rect width="1"/>')), 1024), admin, 'image/png');
  assert.deepEqual([r.status, r.json.error], [415, 'An ad must be a PNG, JPEG, WebP or GIF picture, or an MP4 or WebM video, and an SVG picture can only be a logo']);
  // no further than 64 KB of comment
  r = await w.call('POST', LIB_LOGO, inParts(enc('<!-- ' + 'x'.repeat(70 * 1024) + ' -->' + svg('<rect width="1"/>')), 8192), admin, 'image/svg+xml');
  assert.deepEqual([r.status, r.json.error], [415, 'A logo must be a PNG, JPEG, WebP, GIF or SVG picture, and this file is not one']);
  // 5 MB at most, also where a picture may be 25 MB: refused by its Content-Length once its start is read
  const head = enc('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><rect width="1" height="1"/>');
  let c = countedText(head, 6 * MB);
  r = await w.call('POST', LIB_LOGO, c.stream, admin, 'image/svg+xml', { 'Content-Length': String(6 * MB) });
  assert.deepEqual([r.status, r.json.error], [413, 'An SVG logo can be 5 MB at most']);
  assert.ok(c.seen.read <= 64 * 1024, 'only its start was read: ' + c.seen.read);
  // with no Content-Length: refused at 5 MB, read no further
  c = countedText(head, 8 * MB, MB);
  r = await w.call('POST', '/api/media-library/upload?label=x&category=airline-logo', c.stream, admin, 'image/svg+xml');
  assert.deepEqual([r.status, r.json.error], [413, 'An SVG logo can be 5 MB at most']);
  assert.ok(c.seen.read <= 6 * MB, 'read no further than the limit: ' + c.seen.read);
  // on a 5 MB logo route it is a logo of 5 MB, as before
  c = countedText(head, 6 * MB, MB);
  r = await w.call('POST', '/api/airport-config/YQM/logo', c.stream, admin, 'image/svg+xml');
  assert.deepEqual([r.status, r.json.error], [413, 'A logo can be 5 MB at most']);
  // a PNG logo in the library may still be 25 MB
  c = counted(PNG, 20 * MB, MB);
  r = await w.call('POST', LIB_LOGO, c.stream, admin, 'image/png');
  assert.equal(r.status, 200, JSON.stringify(r.json));
  // an SVG of 4 MB is kept
  c = countedText(head, 4 * MB, MB);
  r = await w.call('POST', LIB_LOGO, c.stream, admin, 'image/svg+xml');
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.item.sizeBytes, 4 * MB);
});

// ── THE SIZE ───────────────────────────────────────────────────────────────
test('too big by its Content-Length: 413 at once, before the body is read', async () => {
  const w = await world();
  const admin = await w.token('admin');
  const cases = [
    ['/api/media-library/upload?label=x', PNG, 200 * MB, 'A video can be 100 MB at most, and a picture 25 MB'],
    ['/api/media-library/upload?label=x&category=background', PNG, 30 * MB, 'A picture can be 25 MB at most'],
    ['/api/media-library/upload?label=x&category=airport-logo', PNG, 26 * MB, 'A logo can be 25 MB at most'],
    ['/api/airport-config/YQM/logo', PNG, 6 * MB, 'A logo can be 5 MB at most'],
    ['/api/airline-override/YQM/AC/logo', PNG, 6 * MB, 'A logo can be 5 MB at most']
  ];
  for (const [p, first, size, said] of cases) {
    const { stream, seen } = counted(first, size);
    const r = await w.call('POST', p, stream, admin, 'image/png', { 'Content-Length': String(size) });
    assert.deepEqual([r.status, r.json.error], [413, said], p);
    assert.equal(seen.read, 0, p + ': not one byte read');
  }
  // its start read, it is a picture: past 25 MB it is refused without reading the rest
  const { stream, seen } = counted(PNG, 40 * MB);
  const r = await w.call('POST', '/api/media-library/upload?label=x', stream, admin, 'image/png', { 'Content-Length': String(40 * MB) });
  assert.deepEqual([r.status, r.json.error], [413, 'A picture can be 25 MB at most']);
  assert.ok(seen.read <= 64 * 1024, 'only its start was read: ' + seen.read);
  // and a video may be bigger than a picture, as before
  const film = counted(MP4, 30 * MB, MB);
  const ok = await w.call('POST', '/api/media-library/upload?label=film', film.stream, admin, 'video/mp4', { 'Content-Length': String(30 * MB) });
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  assert.deepEqual([ok.json.item.type, ok.json.item.sizeBytes], ['video', 30 * MB]);
  assert.equal(w.added().length, 1);
});

test('too big with no Content-Length, or a wrong one: refused while it is read, and read no further', async () => {
  const w = await world();
  const admin = await w.token('admin');
  // no Content-Length: a picture past 25 MB
  let c = counted(PNG, 60 * MB, MB);
  let r = await w.call('POST', '/api/media-library/upload?label=x', c.stream, admin, 'image/png');
  assert.deepEqual([r.status, r.json.error], [413, 'A picture can be 25 MB at most']);
  assert.ok(c.seen.read <= 26 * MB, 'read no further than the limit: ' + c.seen.read);
  // a Content-Length that says less than is sent: a logo past 5 MB
  c = counted(PNG, 20 * MB, MB);
  r = await w.call('POST', '/api/airport-config/YQM/logo', c.stream, admin, 'image/png', { 'Content-Length': '1000' });
  assert.deepEqual([r.status, r.json.error], [413, 'A logo can be 5 MB at most']);
  assert.ok(c.seen.read <= 6 * MB, 'read no further than the limit: ' + c.seen.read);
  // the start of a file that is no picture is enough to refuse it
  c = counted(bytes([0x50, 0x4b, 0x03, 0x04]), 50 * MB, 64 * 1024);
  r = await w.call('POST', '/api/media-library/upload?label=x', c.stream, admin, 'image/png');
  assert.equal(r.status, 415);
  assert.ok(c.seen.read <= 64 * 1024, 'only its start was read: ' + c.seen.read);
  // at the limit is kept
  c = counted(PNG, 5 * MB, MB);
  r = await w.call('POST', '/api/airport-config/YQM/logo', c.stream, admin, 'image/png');
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(w.added().length, 1);
  // a video with no Content-Length is kept whole, every byte as sent
  const film = bytes(MP4, Buffer.alloc(3 * MB - MP4.length, 9));
  r = await w.call('POST', '/api/media-library/upload?label=film', inParts(film, MB / 2), admin, 'video/mp4');
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual([r.json.item.type, r.json.item.sizeBytes], ['video', film.length]);
  assert.deepEqual(w.files.get(r.json.item.r2Key), film);
  // and one past 100 MB is refused while it is read
  c = counted(MP4, 101 * MB, 4 * MB);
  r = await w.call('POST', '/api/media-library/upload?label=x', c.stream, admin, 'video/mp4');
  assert.deepEqual([r.status, r.json.error], [413, 'A video can be 100 MB at most']);
  assert.ok(c.seen.read <= 101 * MB, 'read no further than the limit: ' + c.seen.read);
});

// ── VECTEEZY ───────────────────────────────────────────────────────────────
test('Vecteezy: a vector package (ZIP, EPS, AI) or a Photoshop file is refused with the reason; photos, PNGs and videos are kept', async () => {
  const w = await world({ VECTEEZY_TOKEN: crypto.randomBytes(8).toString('hex'), VECTEEZY_ACCOUNT_ID: '1234' });
  const admin = await w.token('admin');
  // Vecteezy answered here: the download address, then the file, served as
  // octet-stream with a name that says nothing true
  let file = null;
  globalThis.fetch = async (u) => {
    const url = String(u);
    if (url === 'https://api.vecteezy.com/v2/1234/resources/42/download') return new Response(JSON.stringify({ url: 'https://files.vecteezy.invalid/42/download.zip', requires_attribution: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    if (url === 'https://files.vecteezy.invalid/42/download.zip') return new Response(file, { status: 200, headers: { 'Content-Type': 'application/octet-stream' } });
    throw new Error('no network in this test: ' + url.slice(0, 60));
  };
  try {
    const add = (body, category) => { file = body; return w.call('POST', '/api/vecteezy/import', { id: '42', label: 'Stock', category }, admin); };
    for (const [name, body, what] of [
      ['a ZIP of vectors', bytes([0x50, 0x4b, 0x03, 0x04, 20, 0], 'eps/file.eps'), 'a ZIP package'],
      ['an EPS', bytes('%!PS-Adobe-3.1 EPSF-3.0\n'), 'an EPS (PostScript) file'],
      ['an AI', bytes('%PDF-1.5\n'), 'a PDF or Illustrator (AI) file'],
      ['a PSD', bytes('8BPS', [0, 1]), 'a Photoshop (PSD) file']
    ]) {
      const r = await add(body);
      assert.equal(r.status, 415, name + ': ' + JSON.stringify(r.json));
      assert.equal(r.json.error, 'An ad must be a PNG, JPEG, WebP or GIF picture, or an MP4 or WebM video, and this file is ' + what, name);
    }
    assert.deepEqual(w.added(), [], 'nothing kept');
    assert.deepEqual(w.items(), [OLD_ITEM], 'the library as it was');
    for (const [name, body, ext, type] of [['a photo', JPEG, 'jpg', 'image'], ['a PNG', PNG, 'png', 'image'], ['a video', MP4, 'mp4', 'video'], ['a WebM video', WEBM, 'webm', 'video']]) {
      const r = await add(body);
      assert.equal(r.status, 200, name + ': ' + JSON.stringify(r.json));
      assert.match(r.json.item.r2Key, new RegExp('\\.' + ext + '$'), name);
      assert.deepEqual([r.json.item.type, r.json.item.source, r.json.item.vecteezyId, r.json.item.attribution.required], [type, 'vecteezy', 42, true], name);
    }
    // a logo from Vecteezy may be an SVG, if it is a plain one
    assert.equal((await add(SVG_BYTES, 'airport-logo')).status, 200);
    assert.equal((await add(asBytes(BAD_SVG[0][1]), 'airport-logo')).status, 415);
    assert.equal((await add(SVG_BYTES)).status, 415, 'an SVG is no ad');
  } finally {
    globalThis.fetch = noNetwork;
  }
});

// ── WHO MAY UPLOAD, AS BEFORE ──────────────────────────────────────────────
test('who may upload is as before, and is decided before the file is looked at', async () => {
  const w = await world();
  const t = { admin: await w.token('admin'), yqm: await w.token('yqm'), yhz: await w.token('yhz'), wall: await w.token('wall') };
  const ZIP = bytes([0x50, 0x4b, 0x03, 0x04]);
  const routes = [
    ['/api/media-library/upload?label=x', ['admin']],
    ['/api/media-library/upload?label=x&category=airport-logo', ['admin']],
    ['/api/airport-config/YQM/logo', ['admin', 'yqm']],
    ['/api/airline-override/YQM/AC/logo', ['admin']]
  ];
  for (const [p, may] of routes) {
    for (const who of ['admin', 'yqm', 'yhz', 'wall']) {
      // a file that is refused: the person is refused first, when they may not upload
      const bad = await w.call('POST', p, ZIP, t[who], 'image/png');
      assert.equal(bad.status, may.includes(who) ? 415 : 403, who + ' ' + p);
      const good = await w.call('POST', p, PNG, t[who], 'image/png');
      assert.equal(good.status, may.includes(who) ? 200 : 403, who + ' ' + p + ': ' + JSON.stringify(good.json));
    }
    assert.equal((await w.call('POST', p, PNG, null, 'image/png')).status, 401, 'signed out: ' + p);
  }
  for (const who of ['yqm', 'yhz', 'wall']) assert.equal((await w.call('POST', '/api/vecteezy/import', { id: '1' }, t[who])).status, 403, who);
  // the library item an Admin kept before is as it was
  assert.deepEqual(w.items().find((i) => i.id === 'old-mov'), OLD_ITEM, 'nothing already stored is touched');
  assert.equal(w.files.has('media-library/old-mov.mov'), true);
});

// v24308 — a Manager brings a picture for an airport of theirs, and the file is
// looked at as closely as that of an Admin: what is refused above is refused
// here, for the same reasons, and so is every film.
test('a picture a Manager brings passes the same checks; never a film, and 10 MB at most', async () => {
  const w = await world(), yqm = await w.token('yqm');
  const at = (category) => '/api/media-library/upload?label=x&airport=YQM&category=' + category;
  for (const [name, body, said] of BAD_SVG) {
    const r = await w.call('POST', at('airport-logo'), asBytes(body), yqm, 'image/svg+xml');
    assert.equal(r.status, 415, name + ': ' + JSON.stringify(r.json)); assert.match(r.json.error, said, name);
  }
  // (one that is no logo is kept as a background, whatever it was called, and a drawing is a logo only)
  for (const category of ['background', 'ads', 'airline-logo', 'other']) assert.equal((await w.call('POST', at(category), SVG_BYTES, yqm, 'image/svg+xml')).status, 415, category);
  for (const [name, body, type] of REFUSED) assert.equal((await w.call('POST', at('background'), body, yqm, type)).status, 415, name);
  for (const film of [MP4, IPHONE_MP4, WEBM]) for (const category of ['background', 'ads']) assert.equal((await w.call('POST', at(category), film, yqm, 'video/mp4')).status, 415);
  assert.deepEqual(w.added(), [], 'none was kept');
  assert.equal((await w.call('POST', at('airport-logo'), SVG_BYTES, yqm, 'image/svg+xml')).status, 200);
  assert.equal((await w.call('POST', at('ads'), PNG, yqm, 'image/png')).json.item.category, 'background', 'never an ad for the boards');
  // too big: at once by its Content-Length, and while it is read
  for (const said of [{ 'Content-Length': String(11 * MB) }, {}]) {
    const { stream, seen } = counted(PNG, 11 * MB + 30 * MB * (said['Content-Length'] ? 0 : 1), MB);
    const r = await w.call('POST', at('background'), stream, yqm, 'image/png', said);
    assert.deepEqual([r.status, r.json.error], [413, 'A picture can be 10 MB at most']);
    assert.ok(seen.read <= (said['Content-Length'] ? 0 : 12 * MB), 'read no further: ' + seen.read);
  }
});

// ── THE WORDS ON THE OLD STAFF MENU ────────────────────────────────────────
// v24285 — the old staff menu kept the stock search (Stock pictures) and the
// library picker with its upload strip until they moved to the settings page
// with the rest of the library: none of it is left on a board.
test('the boards hold no library upload, picker or stock search; the settings page offers the stock kinds the worker takes', () => {
  const HTML = read('fids-current', 'menu.html');
  const MENU = read('fids-current', 'js', 'menu.js');
  assert.doesNotMatch(HTML, /mlUploadFile|mediaLibUpload|Search Vecteezy stock|mlVzResults/);
  assert.doesNotMatch(MENU, /FMP_UPLOAD_TYPES|FIDS_MEDIA_PICKER|vecteezy/i);
  const SETTINGS = read('settings-site', 'public', 'settings.js');
  const kinds = SETTINGS.slice(SETTINGS.indexOf('var STOCK_KINDS = ['), SETTINGS.indexOf('];', SETTINGS.indexOf('var STOCK_KINDS = [')));
  assert.deepEqual([...kinds.matchAll(/value: '(\w+)'/g)].map((m) => m[1]), ['photo', 'png', 'video'], 'photos, pictures without ground and videos: no vector packages');
  // and what the worker takes for an upload of each kind of the library
  const WORKER = read('workers', 'fids-proxy.js');
  assert.match(WORKER, /ads: \{ kinds: \["png", "jpg", "webp", "gif", "mp4", "webm"\]/);
  assert.match(WORKER, /background: \{ kinds: \["png", "jpg", "webp", "gif"\]/);
  assert.match(WORKER, /logo: \{ kinds: \["png", "jpg", "webp", "gif", "svg"\]/);
});
