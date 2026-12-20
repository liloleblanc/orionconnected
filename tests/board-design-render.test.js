// ═══════════════════════════════════════════════════════════════════════════
// A DESIGN OF THE STUDIO ON THE REAL BOARD, SHOWN, READ BACK AND TAKEN OFF
//
// The real flight list, gate and baggage belt in headless Chrome, each in a
// frame as the Studio shows it (?studio=1). Every change of the contract
// (js/board-design.js KEYS) is sent by postMessage, its picture is read back
// (the pixels of the screenshot, and the boxes of the parts), and then it is
// taken off again: the picture must be the one there was before it. The last
// part plays a published design on a TV (?design=id): a new version without a
// reload, a server that does not answer, a design that is gone, a restart
// without the network.
//
// Nothing leaves this process: the pages come from a server of its own, every
// other request is answered here or refused. Skipped with no Chrome.
// The same lists in the worker: tests/board-design.test.js.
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
const zlib = require('node:zlib');
const { spawn, execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..', 'fids-current');
const W = 1920, H = 1080, NOW = Date.parse('2026-12-20T17:20:05Z');
const R2 = 'https://pub-e392224bda1a4096843ed05df504ca91.r2.dev/media-library/';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.json': 'application/json', '.mp4': 'video/mp4' };
const NINE = ['en', 'fr', 'es', 'de', 'it', 'pt', 'ja', 'zh', 'ar'];

// ── pictures ───────────────────────────────────────────────────────────────
function crc(b) { let c, r = 0xffffffff; for (const x of b) { c = (r ^ x) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; r = (r >>> 8) ^ c; } return (r ^ 0xffffffff) >>> 0; }
// one flat colour, as a picture of the library
function flat(hex, w, h) {
  const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)), line = Buffer.concat([Buffer.from([0]), Buffer.concat(Array.from({ length: w }, () => Buffer.from(rgb)))]);
  const part = (t, d) => { const l = Buffer.alloc(4), c = Buffer.alloc(4), b = Buffer.concat([Buffer.from(t), d]); l.writeUInt32BE(d.length); c.writeUInt32BE(crc(b)); return Buffer.concat([l, b, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part('IHDR', ih), part('IDAT', zlib.deflateSync(Buffer.concat(Array.from({ length: h }, () => line)))), part('IEND', Buffer.alloc(0))]);
}
// the pixels of a screenshot
function decode(png) {
  let at = 8, w = 0, h = 0, n = 0; const idat = [];
  while (at < png.length) { const len = png.readUInt32BE(at), t = png.toString('latin1', at + 4, at + 8), d = png.subarray(at + 8, at + 8 + len); if (t === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); n = d[9] === 6 ? 4 : 3; } if (t === 'IDAT') idat.push(d); at += 12 + len; }
  const raw = zlib.inflateSync(Buffer.concat(idat)), row = w * n, px = Buffer.alloc(row * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (row + 1)], from = y * (row + 1) + 1, to = y * row;
    for (let x = 0; x < row; x++) {
      const a = x >= n ? px[to + x - n] : 0, b = y ? px[to + x - row] : 0, c = x >= n && y ? px[to + x - row - n] : 0;
      let p = 0;
      if (f === 1) p = a; else if (f === 2) p = b; else if (f === 3) p = (a + b) >> 1;
      else if (f === 4) { const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c); p = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      px[to + x] = (raw[from + x] + p) & 0xff;
    }
  }
  return { w, h, at: (x, y) => { const i = (Math.round(y) * w + Math.round(x)) * n; return [px[i], px[i + 1], px[i + 2]]; }, px, n };
}
const hexOf = (c) => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
const near = (c, hex, by) => [1, 3, 5].every((i, k) => Math.abs(parseInt(hex.slice(i, i + 2), 16) - c[k]) <= (by || 3));
// how many pixels differ by more than the drawing noise of a texture
function differ(a, b, box) {
  const r = box || { x: 0, y: 0, w: a.w, h: a.h }; let n = 0;
  for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) { const i = (y * a.w + x) * a.n; if (Math.abs(a.px[i] - b.px[i]) > 12 || Math.abs(a.px[i + 1] - b.px[i + 1]) > 12 || Math.abs(a.px[i + 2] - b.px[i + 2]) > 12) n++; }
  return n;
}

// ── the browser ────────────────────────────────────────────────────────────
function findChrome() {
  const cands = [process.env.CHROME_BIN,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium'].filter(Boolean);
  for (const c of cands) { try { if (fs.existsSync(c)) return c; } catch (e) {} }
  for (const n of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']) {
    try { const p = execFileSync('which', [n], { encoding: 'utf8' }).trim(); if (p) return p; } catch (e) {}
  }
  return null;
}

// Minimal CDP-over-WebSocket client (Node 20 has no global WebSocket).
function cdpConnect(wsUrl) {
  return new Promise((resolve, reject) => {
    const u = new URL(wsUrl);
    const sock = net.createConnection(Number(u.port), u.hostname);
    const key = crypto.randomBytes(16).toString('base64');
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
    const onMsg = (txt) => {
      const msg = JSON.parse(txt);
      if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
      else handlers.forEach(h => { try { h(msg); } catch (e) {} });
    };
    sock.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      if (!up) {
        const end = buf.indexOf('\r\n\r\n');
        if (end < 0) return;
        if (!/^HTTP\/1\.1 101/.test(buf.slice(0, end).toString())) return reject(new Error('ws upgrade failed'));
        up = true; buf = buf.slice(end + 4);
        resolve(api);
      }
      for (;;) {
        if (buf.length < 2) return;
        const fin = buf[0] & 0x80, op = buf[0] & 0x0f;
        let len = buf[1] & 0x7f, off = 2;
        if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
        else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
        if (buf.length < off + len) return;
        const payload = buf.slice(off, off + len);
        buf = buf.slice(off + len);
        if (op === 8) { sock.end(); return; }
        if (op === 9) continue;
        frag.push(payload);
        if (fin) { const all = Buffer.concat(frag).toString('utf8'); frag = []; onMsg(all); }
      }
    });
    sock.on('error', reject);
    sock.on('connect', () => {
      sock.write('GET ' + u.pathname + ' HTTP/1.1\r\nHost: ' + u.host + '\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n'
        + 'Sec-WebSocket-Key: ' + key + '\r\nSec-WebSocket-Version: 13\r\n\r\n');
    });
    const api = {
      send(method, params = {}) {
        return new Promise((res) => { const i = ++id; pending.set(i, res); sock.write(frame(JSON.stringify({ id: i, method, params }))); });
      },
      on(h) { handlers.push(h); },
      async eval(expr) {
        const r = await api.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
        if (r.result && r.result.exceptionDetails) throw new Error('page threw: ' + JSON.stringify(r.result.exceptionDetails).slice(0, 500));
        return r.result && r.result.result ? r.result.result.value : undefined;
      },
      close() { try { sock.destroy(); } catch (e) {} },
    };
  });
}

// ── the world around the boards ────────────────────────────────────────────
const PICS = { orange: '#c8641e', teal: '#148c8c' };
const LIBRARY = { items: [...Object.keys(PICS), 'whitelogo'].map((id) => ({ id, type: 'image', name: id, url: R2 + id + (id === 'whitelogo' ? '.svg' : '.png') })), updatedAt: 1 };
const WHITE_LOGO = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 80"><rect x="20" y="20" width="160" height="40" fill="#ffffff"/></svg>';
const RECORD = { iata: 'YQM', updatedAt: 1, floor: 'classic', langs: ['en'] };
// the flights of a TV, in the shape of the feed: Moncton is four hours behind
const FEED = (() => {
  const row = ([al, num, ap, off, gate, status]) => { const t = Math.round((NOW / 1000 - 4 * 3600 + off * 60) / 300) * 300, d = new Date(t * 1000), h = d.getUTCHours(), at = (h % 12 || 12) + ':' + String(d.getUTCMinutes()).padStart(2, '0') + (h >= 12 ? ' PM' : ' AM'); return { flightId: al + num, airlineCode: al, flightNumber: String(num), airportCode: ap, localTimestamp: t, scheduledTime: at, actualTime: at, status, gate, terminal: null }; };
  return { flights: [['AC', 649, 'YYZ', 115, '4', 'On Time'], ['PD', 2296, 'YTZ', 150, '3', 'On Time'], ['TS', 186, 'PUJ', 190, '2', 'On Time'], ['PB', 902, 'YDF', 225, '1', 'Cancelled'], ['PD', 2552, 'YHU', 270, '3', 'On Time'], ['AC', 8663, 'YUL', 330, '4', 'On Time']].map(row) };
})();
const HOST = `<!doctype html><body style="margin:0"><iframe id="f" style="position:fixed;left:0;top:0;border:0;width:${W}px;height:${H}px"></iframe><script>
window.log=[];var f=document.getElementById('f');addEventListener('message',function(e){if(e.source===f.contentWindow)log.push(e.data);});
function send(a){f.contentWindow.postMessage(Object.assign({type:'oc-board-design',v:1},a),location.origin);}
function ans(r){return log.filter(function(m){return (m.event==='applied'||m.event==='refused')&&m.rev===r;})[0]||null;}</script>`;
// The clock stands still, and what moves by itself stands still or is out of
// the picture: the falling snow of an icon, the clouds, the Earth.
const STILL = `(function(){var R=Date;function P(a,b,c,d,e,f,g){if(!(this instanceof P))return new R(${NOW}).toString();var n=arguments.length;if(!n)return new R(${NOW});if(n===1)return new R(a);return new R(a,b,c===undefined?1:c,d||0,e||0,f||0,g||0);}P.prototype=R.prototype;P.now=function(){return ${NOW};};P.parse=R.parse;P.UTC=R.UTC;window.Date=P;
var si=window.setInterval;window.setInterval=function(f,ms){var a=[].slice.call(arguments);if(ms===60000)a[1]=700;return si.apply(window,a);};
addEventListener('DOMContentLoaded',function(){var s=document.createElement('style');s.textContent='*,*::before,*::after{animation-duration:1ms !important;animation-delay:0s !important;animation-iteration-count:1 !important;transition:none !important}.b5-wxi,.v2-rc-shelf,.v2-rc-shelf *,#ocFloor canvas{visibility:hidden !important}';document.head.appendChild(s);});})();`;

async function open(t) {
  const chrome = findChrome();
  if (!chrome) { t.skip('no Chrome or Chromium installed'); return null; }
  const picture = (url) => {
    const m = /\/media-library\/([a-z0-9]+)\.(png|svg)/.exec(url);
    if (!m) return null;
    return m[2] === 'svg' ? { type: TYPES['.svg'], body: Buffer.from(WHITE_LOGO) } : PICS[m[1]] ? { type: TYPES['.png'], body: flat(PICS[m[1]], 480, 270) } : null;
  };
  const server = http.createServer((q, r) => {
    const u = new URL(q.url, 'http://x');
    const give = (type, body) => { r.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }); r.end(body); };
    if (u.pathname === '/frame.html') return give(TYPES['.html'], HOST);
    if (u.pathname === '/logoimg') { const p = picture(u.searchParams.get('u') || ''); if (p) return give(p.type, p.body); r.writeHead(404); return r.end(); }
    if (u.pathname === '/wxcurrent') return give(TYPES['.json'], JSON.stringify({ current: { temperature_2m: -10, weather_code: 71, is_day: 1, relative_humidity_2m: 70, wind_speed_10m: 12 } }));
    let file = path.join(ROOT, path.normalize(decodeURIComponent(u.pathname)));
    if (!fs.existsSync(file) && fs.existsSync(file + '.html')) file += '.html';
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'content-type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
    fs.createReadStream(file).pipe(r);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'board-design-'));
  const args = ['--headless=new', '--use-mock-keychain', '--password-store=basic', '--disable-gpu', '--mute-audio', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', '--disable-dev-shm-usage',
    '--window-size=' + W + ',' + H, '--remote-debugging-port=' + (process.env.CHROME_PORT || 0), '--user-data-dir=' + prof, 'about:blank'];
  if (process.platform === 'linux') args.unshift('--no-sandbox');
  const child = process.platform === 'win32' ? spawn(chrome, args, { stdio: 'ignore' }) : spawn('nice', ['-n', '10', chrome, ...args], { stdio: 'ignore' });
  const w = { origin, design: null, down: false, asked: [], cdp: null, errors: [] };
  t.after(async () => {
    const gone = new Promise((r) => { if (child.exitCode !== null || child.signalCode !== null) r(); else child.once('exit', r); });
    try { w.cdp && w.cdp.close(); } catch (e) {}
    try { child.kill('SIGKILL'); } catch (e) {}
    await gone;
    server.closeAllConnections(); server.close();
    for (let i = 0; i < 10; i++) { try { fs.rmSync(prof, { recursive: true, force: true }); break; } catch (e) { await new Promise((r) => setTimeout(r, 200)); } }
  });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const till = async (what, ask, ms) => { const end = Date.now() + (ms || 45000); for (;;) { let v = null; try { v = await ask(); } catch (e) {} if (v) return v; if (Date.now() > end) assert.fail('not in time: ' + what); await sleep(60); } };
  const port = process.env.CHROME_PORT || await till('the debugging port', async () => fs.readFileSync(path.join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0].trim());
  const page = await till('the page', async () => JSON.parse(await new Promise((r, j) => http.get('http://127.0.0.1:' + port + '/json/list', (x) => { let b = ''; x.on('data', (c) => { b += c; }); x.on('end', () => r(b)); }).on('error', j))).find((x) => x.type === 'page'));
  const cdp = w.cdp = await cdpConnect(page.webSocketDebuggerUrl);
  cdp.on((m) => {
    if (m.method === 'Runtime.exceptionThrown') w.errors.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text).slice(0, 300));
    if (m.method !== 'Fetch.requestPaused') return;
    const { requestId, request } = m.params, u = new URL(request.url);
    if (u.origin === origin || /^(data|blob):$/.test(u.protocol)) { cdp.send('Fetch.continueRequest', { requestId }); return; }
    const p = u.pathname, answer = (status, type, body) => cdp.send('Fetch.fulfillRequest', { requestId, responseCode: status, responseHeaders: [{ name: 'Content-Type', value: type }, { name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Access-Control-Allow-Headers', value: '*' }], body: Buffer.from(body).toString('base64') });
    const pic = picture(request.url), json = (status, v) => answer(status, TYPES['.json'], JSON.stringify(v));
    if (pic) return answer(200, pic.type, pic.body);
    w.asked.push(request.method + ' ' + p);
    if (/^\/api\/airport-config\/YQM$/.test(p)) return json(200, RECORD);
    if (p === '/api/media-library') return json(200, LIBRARY);
    if (/^\/yqm\/flights\//.test(p)) return json(200, FEED);
    if (p === '/api/media-assignments') return json(200, { airlines: {}, updatedAt: 1 });
    if (p.startsWith('/api/dry-dock')) return json(200, { v: 1, docked: [] });
    if (p === '/api/studio/live/YQM/look') {
      if (w.down) return json(503, { error: 'down' });
      if (!w.design) return json(404, { error: 'No published design here' });
      return json(200, u.searchParams.get('have') === String(w.design.version) ? { same: true, version: w.design.version } : w.design);
    }
    json(404, { error: 'not here' });
  });
  for (const [m, a] of [['Fetch.enable', { patterns: [{ urlPattern: '*' }] }], ['Page.enable'], ['Runtime.enable'], ['Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false }], ['Page.addScriptToEvaluateOnNewDocument', { source: STILL }]]) await cdp.send(m, a || {});
  w.till = till; w.js = (e) => cdp.eval(e);
  w.grab = async () => { const png = Buffer.from((await cdp.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'); return Object.assign(decode(png), { png }); };
  // PICS=<folder> keeps the pictures of a run, to look at
  w.keep = (name, p) => { if (process.env.PICS) fs.writeFileSync(path.join(process.env.PICS, name + '.png'), p.png); return p; };
  // a picture that stays: two screenshots the same, all its pictures and letters in
  w.still = async (frame) => { const d = frame ? 'f.contentDocument' : 'document'; let last = null; return till('a still picture', async () => { if (!(await w.js(`${d}.fonts.status==='loaded'&&[].every.call(${d}.images,function(i){return i.complete;})`))) { last = null; return null; } const now = await w.grab(), same = last && last.px.equals(now.px); last = now; return same ? now : null; }); };
  return w;
}

const words = (en, fr) => Object.fromEntries(NINE.map((l) => [l, l === 'en' ? en : l === 'fr' ? fr : en + ' ' + l]));
const design = (family, changes, modules) => ({ schema: 'orion.airport-display-studio', schemaVersion: 1, id: 'look', name: 'Look', family, base: 'board', changes: { v: 1, ...changes }, modules: modules || [] });
const OWN = { bg: '#0c2a26', rowOdd: '#0f3b34', rowEven: '#14493f', text: '#f3f7f2', hdrText: '#ffffff' };
const READY = { fids: "(function(){var c=[].slice.call(document.querySelectorAll('#fidsTable td.td-wx'));return c.length>3&&c.every(function(x){return x.textContent.indexOf('°')!==-1;});})()", gids: "document.querySelector('#gateView .g8-r1-gate')", bids: "document.querySelector('#baggageView .b5-row')" };

/** The board of a family in a frame, as the Studio holds it. */
async function studio(w, family, extra) {
  await w.cdp.send('Page.navigate', { url: w.origin + '/frame.html' });
  await w.till('the page of the Studio', () => w.js('typeof send==="function"&&location.pathname==="/frame.html"'));
  await w.js(`localStorage.clear();localStorage.setItem('fids_langs_manual','de,it');log.length=0;f.src='/${family}.html?ap=YQM&studio=1&holiday=none${extra || ''}'`);
  const ready = await w.till(family + ' ready', () => w.js("log.filter(function(m){return m.event==='ready';})[0]"));
  const inside = (e) => w.js(`f.contentWindow.eval(${JSON.stringify(e)})`);
  await w.till(family + ' drawn', () => inside('!!(' + READY[family] + ')'));
  let rev = 0;
  const s = { ready, inside,
    show: async (d) => { rev++; await w.js(`send({action:'show',rev:${rev},document:${JSON.stringify(d)}})`); return w.till('an answer', () => w.js(`ans(${rev})`), 10000); },
    parts: async () => { const p = await inside('({parts:boardDesign.parts(),places:boardDesign.places()})'); return { box: (n) => (p.parts.find((x) => x.part === n) || {}).rect, places: p.places, names: p.parts.map((x) => x.part) }; }
  };
  s.home = w.keep(family + '-home', await w.still(true));
  s.back = async (what, box) => {
    await s.show(null); let n = -1;
    await w.till(what + ' taken off leaves the board as it was', async () => { const p = await w.grab(); n = differ(s.home, p, box); return n === 0; }, 20000).catch(async () => { w.keep(family + '-left', await w.grab()); assert.fail(what + ' taken off leaves ' + n + ' pixels changed'); });
  };
  return s;
}
const middle = (b) => [b.x + b.w / 2, b.y + b.h / 2];

test('the flight list: every change shows, reads back, and is gone again when it is taken off', { timeout: 280000 }, async (t) => {
  const w = await open(t); if (!w) return;
  const s = await studio(w, 'fids'), p0 = await s.parts();
  assert.deepEqual(s.ready.changes, ['langs', 'font', 'theme', 'customColors', 'rowSize', 'band', 'logo', 'floor', 'floorPics', 'hideWeather', 'tickerMessages', 'dayNight', 'foot']);
  const rowAt = async (p, i) => { const r = await s.inside(`(function(){var r=[].filter.call(document.querySelectorAll('#fidsTable tbody tr'),function(x){return !/row-(?!click)[a-z]/.test(x.className.replace('fids-row-clickable',''));})[${i}].getBoundingClientRect();return {y:r.top+r.height/2,h:r.height};})()`); return p.at(p0.box('gate').x + p0.box('gate').w - 12, r.y); };
  const lum = (c) => (c[0] * 3 + c[1] * 6 + c[2]) / 2550;
  const homeRow = await rowAt(s.home, 0);
  assert.ok(lum(homeRow) < 0.5, 'the board of this record is a dark one: ' + hexOf(homeRow));
  const tried = {
    langs: [{ langs: ['fr', 'es'] }, null, async (p) => { const b = p0.box('title'); assert.ok(differ(s.home, p, b) > 300); assert.match(await s.inside("document.querySelector('.fids-banner-board').textContent"), /Départs[\s\S]*Salidas/); }],
    font: [{ font: 'cabinet-bold' }, null, async (p) => { assert.ok(differ(s.home, p, p0.box('destination')) > 500); assert.match(await s.inside("getComputedStyle(document.querySelector('#fidsTable td.td-dest')).fontFamily"), /cabinet/i); }],
    theme: [{ theme: 'mist' }, null, async (p) => assert.ok(lum(await rowAt(p, 0)) > 0.7, 'light rows')],
    customColors: [{ theme: 'custom', customColors: OWN }, null, async (p) => { const c = [await rowAt(p, 0), await rowAt(p, 1), await rowAt(p, 2)]; assert.ok(c.every((x) => near(x, OWN.rowOdd) || near(x, OWN.rowEven)), c.map(hexOf).join(' ')); }],
    rowSize: [{ rowSize: 'small' }, null, async () => { const r = "document.querySelector('#fidsTable tbody tr').offsetHeight", small = await s.inside(r); await s.show(design('fids', { rowSize: 'large' })); const big = await w.till('larger rows', async () => { const b = await s.inside(r); return b > small && b; }, 8000); assert.ok(big >= small * 1.2, small + ' then ' + big); }],
    band: [{ band: '#14665a' }, null, async (p) => { const c = p.at(8, 60); assert.ok(c[1] > c[0] + 20 && c[1] > c[2], hexOf(c) + ' is the green chosen'); assert.ok(lum(p.at(W / 2, 6)) > 0.75, 'the middle stays light for the logo'); }],
    logo: [{ logo: { url: R2 + 'teal.png', size: 'small' } }, null, async (p) => { const b = (await s.parts()).box('logo'); assert.ok(near(p.at(...middle(b)), PICS.teal, 6), hexOf(p.at(...middle(b)))); }],
    floor: [{ floor: 'pictures', floorPics: ['orange'] }, null, async (p) => { const b = (await s.parts()).box('bottom'); assert.ok(near(p.at(300, b.y + b.h - 8), PICS.orange, 6), hexOf(p.at(300, b.y + b.h - 8))); }],
    hideWeather: [{ hideWeather: true }, null, async () => assert.ok(p0.names.includes('weather') && !(await s.parts()).names.includes('weather'))],
    tickerMessages: [{ tickerMessages: ['de-icing'] }, null, async (p) => { assert.match(await s.inside("document.querySelector('#fidsBoard > .ticker').textContent"), /de-?icing/i); assert.ok(differ(s.home, p, p0.box('messages')) > 100); }],
    dayNight: [{ dayNight: { enabled: true, day: 'mist', night: 'tus-teal', dayStart: '07:00', nightStart: '19:00' } }, null, async (p) => assert.ok(lum(await rowAt(p, 0)) > 0.7, 'the day look at ten in the morning')],
    foot: [{ foot: 'large' }, [{ id: 'a', type: 'image', place: 'left', span: 1, props: { src: R2 + 'orange.png', fit: 'cover' } }, { id: 'b', type: 'box', place: 'middle', span: 1, props: { fill: '#ffcc33' } }, { id: 'c', type: 'text', place: 'middle', span: 1, props: { text: words('Welcome', 'Bienvenue'), color: '#ffffff' } }, { id: 'd', type: 'clock', place: 'right', span: 1, props: { showDate: true } }], async (p, a) => {
      const q = await s.parts(), [l, m, r] = q.places.map((x) => x.rect);
      assert.equal(l.h, 160); assert.ok(near(p.at(...middle(l)), PICS.orange, 6)); assert.ok(near(p.at(m.x + 6, m.y + 8), '#ffcc33'));
      assert.deepEqual(a.notes, [{ part: 'c', why: 'contrast', shown: '#111111' }], 'white words on yellow are corrected, and said');
      assert.ok(differ(s.home, p, { x: r.x + 20, y: r.y + 10, w: r.w - 40, h: r.h - 20 }) > 500, 'the clock'); assert.match(await s.inside("document.querySelector('#ocDesignFoot .oc-d-clock').textContent"), /10:10/);
      assert.ok(q.box('rows').y + q.box('rows').h <= l.y, 'no row under the strip'); assert.equal(l.y + l.h, q.box('messages').y, 'it stands on the bar');
    }]
  };
  assert.deepEqual(Object.keys(tried), s.ready.changes.filter((k) => k !== 'floorPics'), 'every change is tried here');
  for (const [k, [changes, mods, read]] of Object.entries(tried)) {
    const a = await s.show(design('fids', changes, mods)); assert.equal(a.event, 'applied', k + ' ' + JSON.stringify(a));
    const p = w.keep('fids-' + k, await w.still(true)); await read(p, a); assert.ok(k === 'rowSize' || differ(s.home, p) > 0, k + ' shows');
    await s.back(k);
  }
  // Earth, kept at the bottom under what is added
  await s.show(design('fids', { floor: 'earth' })); await w.till('the Earth', () => s.inside("!!document.querySelector('#ocFloor canvas')&&document.documentElement.getAttribute('data-fids-floor-pref')!=='classic'"), 15000); await s.back('the Earth');

  // GUARD RAILS: a logo in white lettering on the light middle of the band
  const a = await s.show(design('fids', { logo: { url: R2 + 'whitelogo.svg' } }));
  const note = await w.till('the white logo is said', async () => (a.notes.concat(...(await w.js("log.filter(function(m){return m.event==='applied';}).map(function(m){return m.notes;})")))).find((n) => n.part === 'logo'), 10000);
  assert.equal(note.why, 'light'); assert.equal(await s.inside("!!document.querySelector('#fidsAirportPill img[src*=\"whitelogo\"]')"), false); await s.back('the white logo');
  // a design with one wrong value is refused whole, the board stays
  for (const bad of [design('fids', { nope: 1 }), design('fids', { rowSize: 'huge' }), design('fids', { theme: 'custom' }), { ...design('fids', {}), family: 'bids' }, { ...design('fids', {}), base: undefined }, 'x']) assert.equal((await s.show(bad)).event, 'refused');
  assert.equal(differ(s.home, await w.still(true)), 0);
  // the dir, and a click on a part that never reaches the board
  await w.js("send({action:'dir',dir:'arr'})"); await w.till('the arrivals', () => s.inside("/Arrivals/.test(document.querySelector('.fids-banner-board').textContent)"), 8000);
  const b = p0.box('status'); for (const type of ['mousePressed', 'mouseReleased']) await w.cdp.send('Input.dispatchMouseEvent', { type, x: b.x + 20, y: b.y + 20, button: 'left', clickCount: 1 });
  assert.equal((await w.till('the click', () => w.js("log.filter(function(m){return m.event==='click';})[0]"), 5000)).part, 'status');
  // a message from anywhere but the page around it is not heard
  await s.inside("window.postMessage({type:'oc-board-design',v:1,action:'show',rev:999,document:null},location.origin);1"); assert.equal((await s.show(null)).event, 'applied'); assert.equal(await w.js('ans(999)'), null);
  // a preview keeps nothing, follows nothing, and never asks for live flights
  assert.equal(await w.js("Object.keys(localStorage).join()"), 'fids_langs_manual'); assert.deepEqual(w.asked.filter((x) => /flights\/(departures|arrivals)|\/api\/screens|^(PUT|POST|DELETE)/.test(x)), []);
  assert.deepEqual(w.errors, []);
});

test('the gate: the order of the boxes, the map, the background and an added picture', { timeout: 200000 }, async (t) => {
  const w = await open(t); if (!w) return;
  const s = await studio(w, 'gids', '&gate=4&scene=ad'), p0 = await s.parts();
  assert.deepEqual(s.ready.changes, ['langs', 'font', 'blocks', 'bg']);
  assert.ok(p0.box('aircraft').x < p0.box('media').x && p0.box('media').x < p0.box('map').x, 'the usual order');
  // the middle turns by itself: the comparison is of the boxes around it
  const rail = p0.box('aircraft');
  const band = p0.box('band');
  for (const [k, changes, read] of [
    ['langs', { langs: ['fr', 'es'] }, async (p) => { assert.ok(differ(s.home, p, rail) > 300); assert.match(await s.inside("document.querySelector('#gateView .g8-r1-right').textContent"), /Porte[\s\S]*Puerta/); }],
    ['font', { font: 'cabinet-bold' }, async (p) => assert.ok(differ(s.home, p, band) > 300)],
    ['the order', { blocks: { aircraft: true, media: true, map: true, order: ['media', 'map', 'aircraft'] } }, async () => w.till('picture, map, flight', async () => { const q = await s.parts(); return q.box('media').x < q.box('map').x && q.box('map').x < q.box('aircraft').x; }, 10000)],
    ['no map', { blocks: { map: false } }, async () => w.till('no map, and the picture box takes the room', async () => { const q = await s.parts(); return !q.box('map') && q.box('media').w > p0.box('media').w * 1.3; }, 10000)]
  ]) {
    assert.equal((await s.show(design('gids', changes))).event, 'applied', k); await read(await w.still(true));
    await s.back(k, rail); await s.back(k, band); assert.deepEqual(await s.parts().then((q) => q.names), p0.names);
  }
  // an added picture and words take a turn in the advert box, and leave it
  const a = await s.show(design('gids', {}, [{ id: 'pic', type: 'image', place: 'card', span: 1, props: { src: R2 + 'orange.png', fit: 'cover' } }, { id: 'say', type: 'text', place: 'card', span: 1, props: { text: words('Enjoy your flight', 'Bon voyage'), color: '#10233f' } }]));
  assert.equal(a.event, 'applied'); assert.deepEqual(a.notes.map((n) => n.part + ' ' + n.why), ['say contrast'], 'dark words on the dark card are corrected, and said'); const c = (await s.parts()).places[0].rect, p = await w.still(true);
  assert.ok(near(p.at(c.x + c.w / 2, c.y + c.h / 4), PICS.orange, 6)); assert.match(await s.inside("document.querySelector('.oc-d-card .oc-d-words').textContent"), /Enjoy your flight/);
  for (const n of ['aircraft', 'band', 'map']) assert.deepEqual((await s.parts()).box(n), p0.box(n), 'the flight, the gate and the map stay where they are');
  await s.show(null); await w.till('the card is gone', () => s.inside("!document.querySelector('.oc-d-card')&&document.getElementById('gateAdCarousel').children.length>0"), 8000);
  // the background is the one of a gate with no flight
  await w.js("send({action:'state',state:'empty'})"); await w.till('an empty gate', () => s.inside("!document.querySelector('#gateView .g8-r1-gate')"), 8000); s.home = await w.still(true);
  assert.equal((await s.show(design('gids', { bg: { mode: 'custom', pics: ['orange'] } }))).event, 'applied');
  let seen = null; await w.till('the picture behind the empty gate', async () => { seen = (await w.grab()).at(W / 2, H / 2); return seen[0] > seen[1] + 20 && seen[1] > seen[2]; }, 15000).catch(async () => { w.keep('gids-bg', await w.grab()); assert.fail('the picture behind the empty gate: ' + hexOf(seen) + ' ' + await s.inside("GATE_BG_MODE+' '+[].map.call(document.querySelectorAll('#gateBgEmpty,#gateBgArr'),function(e){return e.outerHTML.slice(0,300);}).join(' | ')")); }); await s.back('the background');
  for (const bad of [{ blocks: { media: false } }, { blocks: { order: ['map'] } }, { bg: { mode: 'custom', pics: [] } }, { bg: { mode: 'photo', pics: ['orange'] } }, { rowSize: 'small' }]) assert.equal((await s.show(design('gids', bad))).event, 'refused', JSON.stringify(bad));
  assert.deepEqual(w.errors, []);
});

test('the baggage belt: the colours of the sign and the strip under its list', { timeout: 200000 }, async (t) => {
  const w = await open(t); if (!w) return;
  const s = await studio(w, 'bids'), p0 = await s.parts(), own = { ...OWN, hdr: '#0a5c4a' };
  assert.deepEqual(s.ready.changes, ['langs', 'font', 'customColors', 'foot']);
  for (const [k, changes, mods, read] of [
    ['langs', { langs: ['fr', 'es'] }, null, async () => assert.match(await s.inside("document.querySelector('#baggageView .b5-cols').textContent"), /Carrousel[\s\S]*Carrusel/)],
    ['font', { font: 'cabinet-bold' }, null, async (p) => assert.ok(differ(s.home, p, p0.box('rows')) > 500)],
    ['customColors', { customColors: own }, null, async (p) => {
      const r = await s.inside("[].map.call(document.querySelectorAll('#baggageView .b5-page.b5-on .b5-row'),function(e){var b=e.getBoundingClientRect();return [b.right-8,b.top+b.height/2];})");
      assert.ok(r.length > 1); assert.ok(near(p.at(...r[0]), own.rowOdd)); assert.ok(near(p.at(...r[1]), own.rowEven)); assert.ok(near(p.at(8, 600), own.bg)); assert.ok(near(p.at(p0.box('columns').x + 8, p0.box('columns').y + 23), own.hdr));
      const belt = p0.box('belt'); assert.equal(differ(s.home, p, { x: belt.x + 24, y: belt.y + 14, w: belt.w - 48, h: 40 }), 0, 'the belt number keeps its own colour');
    }],
    ['foot', { foot: 'large' }, [{ id: 'say', type: 'text', place: 'left', span: 2, props: { text: words('Welcome', 'Bienvenue') } }, { id: 'pic', type: 'image', place: 'right', span: 1, props: { src: R2 + 'orange.png', fit: 'cover' } }], async (p) => {
      const q = await s.parts(); assert.equal(q.box('foot').h, 120); assert.ok(near(p.at(...middle(q.places[2].rect)), PICS.orange, 6));
      for (const n of ['rows', 'pager']) assert.ok(q.box(n).y + q.box(n).h <= q.box('foot').y, n + ' is clear of the strip'); assert.deepEqual(q.box('map'), p0.box('map'), 'the plan of the hall keeps its size');
    }]
  ]) {
    assert.equal((await s.show(design('bids', changes, mods))).event, 'applied', k); await read(await w.still(true)); await s.back(k);
  }
  assert.deepEqual(w.errors, []);
});

test('on a TV: a published design plays, follows a new version without a reload, outlives a silent server, and leaves the usual board', { timeout: 200000 }, async (t) => {
  const w = await open(t); if (!w) return;
  const go = async (q) => { await w.cdp.send('Page.navigate', { url: w.origin + '/fids.html?ap=YQM&holiday=none' + q }); await w.till('the board', () => w.js(`document.readyState==='complete'&&location.search.indexOf(${JSON.stringify(q || 'holiday')})!==-1&&/AC649/.test(document.getElementById('fidsTable').textContent)&&${READY.fids}`)); };
  const shown = () => w.js("JSON.stringify([getComputedStyle(document.body).getPropertyValue('--fids-band-1').trim(),document.querySelectorAll('#ocDesignFoot').length,document.body.getAttribute('data-fids-theme')])");
  await go(''); const usual = w.keep('tv-usual', await w.still());
  // no design behind the id: the board of every day, pixel for pixel
  await go('&design=look'); await w.till('the server said there is none', async () => w.asked.includes('GET /api/studio/live/YQM/look')); await w.till('the usual board', async () => differ(usual, await w.grab()) === 0, 20000);
  // published: it plays; a new version, and no reload (the mark on the page stays)
  w.design = { version: 1, document: design('fids', { theme: 'mist' }) }; await w.js('window.__mark=1');
  await w.till('version 1', () => w.js("document.body.getAttribute('data-fids-theme')==='mist'"), 10000);
  w.design = { version: 2, document: design('fids', { theme: 'mist', foot: 'small' }, [{ id: 'say', type: 'text', place: 'left', span: 3, props: { text: words('Welcome', 'Bienvenue') } }]) };
  await w.till('version 2', () => w.js("!!document.getElementById('ocDesignFoot')"), 10000); assert.equal(await w.js('window.__mark'), 1, 'without a reload');
  // the server does not answer, even through a restart: the design stays
  w.down = true; const before = await shown(); w.asked.length = 0; await w.till('asked again', async () => w.asked.filter((x) => /studio\/live/.test(x)).length > 1); assert.equal(await shown(), before);
  await go('&design=look'); await w.till('the kept copy', () => w.js("!!document.getElementById('ocDesignFoot')&&document.body.getAttribute('data-fids-theme')==='mist'"), 10000);
  // a document that cannot be read: the usual board, not half a design
  w.down = false; w.design = { version: 3, document: design('fids', { theme: 'mist', rowSize: 'huge' }) }; await w.till('an unreadable design is none', () => w.js("!document.getElementById('ocDesignFoot')&&document.body.getAttribute('data-fids-theme')!=='mist'"), 10000);
  w.design = { version: 4, document: design('fids', { theme: 'mist' }) }; await w.till('version 4', () => w.js("document.body.getAttribute('data-fids-theme')==='mist'"), 10000);
  // gone: the usual board again, pixel for pixel, and nothing kept
  w.design = null; let end = null; await w.till('the usual board again', async () => { end = await w.grab(); return differ(usual, end) === 0; }, 20000).catch(() => { w.keep('tv-after', end); assert.fail('gone leaves ' + differ(usual, end) + ' pixels changed'); }); assert.equal(await w.js("Object.keys(localStorage).filter(function(k){return /^oc_board_design:/.test(k);}).length"), 0);
  assert.deepEqual(w.errors, []);
});
