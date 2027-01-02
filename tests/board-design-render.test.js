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
// The machine of the checks runs three test files at once and has no screen of
// its own: there a page takes its time, and is not asked to give way as well.
// SLOW=6 does the same here, with a page that many times slower.
const PACE = Number(process.env.SLOW) > 1 ? Number(process.env.SLOW) : process.env.CI ? 3 : 1;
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

// ── what can be read ───────────────────────────────────────────────────────
const lumOf = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
const ratio = (a, b) => { const [x, y] = [lumOf(a), lumOf(b)]; return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
const rgbOf = (s) => (s[0] === '#' ? [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)) : s.match(/[\d.]+/g).slice(0, 3).map(Number));
// a text as it stands in a line of code: nothing in it can end that line or a tag
const asCode = (text) => JSON.stringify(text).replace(/[<>\u2028\u2029]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
// every piece of words inside `sel`, with its colour and the flat colour behind it
const INKS = (sel) => `(function(){var out=[],seen={};[].forEach.call(document.querySelectorAll(${asCode(sel)}),function(root){
var t=document.createTreeWalker(root,NodeFilter.SHOW_TEXT),n;while((n=t.nextNode())){if(!/[\\p{L}\\d]/u.test(n.data))continue;var e=n.parentElement,r=e.getBoundingClientRect(),c=getComputedStyle(e);if(!(r.width>1&&r.height>1)||c.visibility==='hidden')continue;
var g=null;for(var p=e;p&&!g;p=p.parentElement){var b=getComputedStyle(p).backgroundColor,m=b.match(/[\\d.]+/g).map(Number);if(m.length<4||m[3]===1)g=b;}
var k=c.color+g;if(g&&!seen[k]){seen[k]=1;out.push({words:n.data.trim().slice(0,30),on:e.className||e.tagName,ink:c.color,ground:g});}}});return out;})()`;
// how far what is drawn in a cell runs out of it (0: nothing does), and the
// smallest letters in it
// (a turn of the box at a gate lets the card before it fade away on top: that copy is not read)
const CELLS = `[].filter.call(document.querySelectorAll('.oc-d-cell'),function(c){return !c.closest('[data-ad-fading]');}).map(function(c){var b=c.getBoundingClientRect(),o={id:c.getAttribute('data-id'),x:b.left,y:b.top,r:b.right,b:b.bottom,out:0,small:999,way:''},w=c.querySelector('.oc-d-words,.oc-d-clock');
if(w){o.way=w.getAttribute('data-way');var g=document.createRange();g.selectNodeContents(w);[].forEach.call(g.getClientRects(),function(r){if(r.width>.5)o.out=Math.max(o.out,b.left-r.left,r.right-b.right,b.top-r.top,r.bottom-b.bottom);});[].concat([].slice.call(w.querySelectorAll('*'))).forEach(function(e){if(e.offsetHeight&&e.textContent.trim())o.small=Math.min(o.small,parseFloat(getComputedStyle(e).fontSize));});}return o;})`;

// ── the world around the boards ────────────────────────────────────────────
const PICS = { orange: '#c8641e', teal: '#148c8c' };
const CLIPS = {};   // the videos of the library, by name: made by the Chrome of the test itself (makeClip)
// ('gone' and 'away' are on the list of the library, and their pictures are not there)
const LIBRARY = { items: [...Object.keys(PICS), 'whitelogo', 'gone', 'away'].map((id) => ({ id, type: 'image', name: id, url: R2 + id + (id === 'whitelogo' ? '.svg' : '.png') })), updatedAt: 1 };
const WHITE_LOGO = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 80"><rect x="20" y="20" width="160" height="40" fill="#ffffff"/></svg>';
const RECORD = { iata: 'YQM', updatedAt: 1, floor: 'classic', langs: ['en'] };
const WX = {};   // what a test adds to the weather
// the flights of a TV, in the shape of the feed: Moncton is four hours behind
const FEED = (() => {
  const row = ([al, num, ap, off, gate, status]) => { const t = Math.round((NOW / 1000 - 4 * 3600 + off * 60) / 300) * 300, d = new Date(t * 1000), h = d.getUTCHours(), at = (h % 12 || 12) + ':' + String(d.getUTCMinutes()).padStart(2, '0') + (h >= 12 ? ' PM' : ' AM'); return { flightId: al + num, airlineCode: al, flightNumber: String(num), airportCode: ap, localTimestamp: t, scheduledTime: at, actualTime: at, status, gate, terminal: null }; };
  return { row, flights: [['AC', 649, 'YYZ', 115, '4', 'On Time'], ['PD', 2296, 'YTZ', 150, '3', 'On Time'], ['TS', 186, 'PUJ', 190, '2', 'On Time'], ['PB', 902, 'YDF', 225, '1', 'Cancelled'], ['PD', 2552, 'YHU', 270, '3', 'On Time'], ['AC', 8663, 'YUL', 330, '4', 'On Time']].map(row) };
})();
const HOST = `<!doctype html><body style="margin:0"><iframe id="f" style="position:fixed;left:0;top:0;border:0;width:${W}px;height:${H}px"></iframe><script>
window.log=[];var f=document.getElementById('f');addEventListener('message',function(e){if(e.source===f.contentWindow)log.push(e.data);});
function send(a){f.contentWindow.postMessage(Object.assign({type:'oc-board-design',v:1},a),location.origin);}
function ans(r){return log.filter(function(m){return (m.event==='applied'||m.event==='refused')&&m.rev===r;})[0]||null;}</script>`;
// The clock stands still, and what moves by itself stands still or is out of
// the picture: the falling snow of an icon, the clouds, the Earth.
// A test may move it: window.__ahead, in milliseconds.
const STILL = `(function(){var R=Date;function P(a,b,c,d,e,f,g){if(!(this instanceof P))return new R(${NOW}).toString();var n=arguments.length;if(!n)return new R(${NOW}+(window.__ahead||0));if(n===1)return new R(a);return new R(a,b,c===undefined?1:c,d||0,e||0,f||0,g||0);}P.prototype=R.prototype;P.now=function(){return ${NOW}+(window.__ahead||0);};P.parse=R.parse;P.UTC=R.UTC;window.Date=P;
var si=window.setInterval;window.setInterval=function(f,ms){var a=[].slice.call(arguments);if(ms===60000)a[1]=700;return si.apply(window,a);};
addEventListener('DOMContentLoaded',function(){var s=document.createElement('style');s.textContent='*,*::before,*::after{animation-duration:1ms !important;animation-delay:0s !important;animation-iteration-count:1 !important;transition:none !important}.b5-wxi,.v2-rc-shelf,.v2-rc-shelf *,#ocFloor canvas{visibility:hidden !important}';document.head.appendChild(s);});})();`;

async function open(t) {
  const chrome = findChrome();
  if (!chrome) { t.skip('no Chrome or Chromium installed'); return null; }
  const picture = (url) => {
    const m = /\/media-library\/([a-z0-9]+)\.(png|svg|jpg|webm)/.exec(url);
    if (!m) return null;
    if (m[2] === 'webm') return CLIPS[m[1]] ? { type: 'video/webm', body: CLIPS[m[1]] } : null;
    return m[2] === 'svg' ? { type: TYPES['.svg'], body: Buffer.from(WHITE_LOGO) } : PICS[m[1]] ? { type: TYPES['.png'], body: flat(PICS[m[1]], 480, 270) } : null;
  };
  const server = http.createServer((q, r) => {
    const u = new URL(q.url, 'http://x');
    const give = (type, body) => { r.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }); r.end(body); };
    if (u.pathname === '/frame.html') return give(TYPES['.html'], HOST);
    if (u.pathname === '/logoimg') { const p = picture(u.searchParams.get('u') || ''); // (the white one comes late, as over a slow line)
      if (p) return setTimeout(() => give(p.type, p.body), /whitelogo/.test(u.search) ? 500 : 0); r.writeHead(404); return r.end(); }
    if (u.pathname === '/wxcurrent') return give(TYPES['.json'], JSON.stringify({ current: { temperature_2m: -10, weather_code: 71, is_day: 1, relative_humidity_2m: 70, wind_speed_10m: 12, ...WX } }));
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
  const child = process.platform === 'win32' || process.env.CI ? spawn(chrome, args, { stdio: 'ignore' }) : spawn('nice', ['-n', '10', chrome, ...args], { stdio: 'ignore' });
  const w = { origin, design: null, down: false, held: null, asked: [], cdp: null, errors: [] };
  t.after(async () => {
    const gone = new Promise((r) => { if (child.exitCode !== null || child.signalCode !== null) r(); else child.once('exit', r); });
    try { w.cdp && w.cdp.close(); } catch (e) {}
    try { child.kill('SIGKILL'); } catch (e) {}
    await gone;
    server.closeAllConnections(); server.close();
    for (let i = 0; i < 10; i++) { try { fs.rmSync(prof, { recursive: true, force: true }); break; } catch (e) { await new Promise((r) => setTimeout(r, 200)); } }
  });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const till = async (what, ask, ms) => { const end = Date.now() + (ms || 45000) * PACE; for (;;) { let v = null; try { v = await ask(); } catch (e) {} if (v) return v; if (Date.now() > end) assert.fail('not in time: ' + what); await sleep(60); } };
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
      if (w.held) return w.held.push(((d) => () => json(200, d))(w.design));
      if (w.down) return json(503, { error: 'down' });
      if (!w.design) return json(404, { error: 'No published design here' });
      return json(200, u.searchParams.get('have') === String(w.design.version) ? { same: true, version: w.design.version } : w.design);
    }
    json(404, { error: 'not here' });
  });
  for (const [m, a] of [['Fetch.enable', { patterns: [{ urlPattern: '*' }] }], ['Page.enable'], ['Runtime.enable'], ['Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false }], ['Page.addScriptToEvaluateOnNewDocument', { source: STILL }]]) await cdp.send(m, a || {});
  if (Number(process.env.SLOW) > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.SLOW) });
  w.till = till; w.js = (e) => cdp.eval(e);
  w.grab = async () => { const png = Buffer.from((await cdp.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'); return Object.assign(decode(png), { png }); };
  // PICS=<folder> keeps the pictures of a run, to look at
  w.keep = (name, p) => { if (process.env.PICS) fs.writeFileSync(path.join(process.env.PICS, name + '.png'), p.png); return p; };
  // a picture that stays: two screenshots the same, all its pictures and letters in
  w.still = async (frame) => { const d = frame ? 'f.contentDocument' : 'document'; let last = null; return till('a still picture', async () => { if (!(await w.js(`${d}.fonts.status==='loaded'&&[].every.call(${d}.images,function(i){return i.complete;})`))) { last = null; return null; } const now = await w.grab(), same = last && last.px.equals(now.px); last = now; return same ? now : null; }); };
  return w;
}

const words = (en, fr) => Object.fromEntries(NINE.map((l) => [l, l === 'en' ? en : l === 'fr' ? fr : en + ' ' + l]));
const WELCOME = { en: 'Welcome to Moncton', fr: 'Bienvenue à Moncton', es: 'Bienvenido a Moncton', de: 'Willkommen in Moncton', it: 'Benvenuti a Moncton', pt: 'Bem-vindo a Moncton', ja: 'モンクトンへようこそ', zh: '欢迎来到蒙克顿', ar: 'مرحبًا بكم في مونكتون' };
const say = (place, span, props, id) => ({ id: id || 'say', type: 'text', place, span, props: { text: WELCOME, ...props } });
const hour = (place, span, props, id) => ({ id: id || 'hour', type: 'clock', place, span, props: { ...props } });
const box = (place, span, fill, id) => ({ id: id || 'box', type: 'box', place, span, props: { fill } });
const photo = (place, span, name, id) => ({ id: id || 'pic', type: 'image', place, span, props: { src: R2 + name + '.png', fit: 'cover' } });
const design = (family, changes, modules) => ({ schema: 'orion.airport-display-studio', schemaVersion: 1, id: 'look', name: 'Look', family, base: 'board', changes: { v: 1, ...changes }, modules: modules || [] });
const OWN = { bg: '#0c2a26', rowOdd: '#0f3b34', rowEven: '#14493f', text: '#f3f7f2', hdrText: '#ffffff' };
const READY = { fids: "(function(){var c=[].slice.call(document.querySelectorAll('#fidsTable td.td-wx'));return c.length>3&&c.every(function(x){return x.textContent.indexOf('°')!==-1;});})()", gids: "document.querySelector('#gateView .g8-r1-gate')", bids: "document.querySelector('#baggageView .b5-row')" };

/** The board of a family in a frame, as the Studio holds it. */
async function studio(w, family, extra) {
  await w.cdp.send('Page.navigate', { url: w.origin + '/frame.html' });
  await w.till('the page of the Studio', () => w.js('typeof send==="function"&&location.pathname==="/frame.html"'));
  await w.js(`localStorage.clear();localStorage.setItem('fids_langs_manual','de,it');log.length=0;f.src='/${family}.html?ap=YQM&studio=1&holiday=none${extra || ''}'`);
  const ready = await w.till(family + ' ready', () => w.js("log.filter(function(m){return m.event==='ready';})[0]"));
  const inside = (e) => w.js(`f.contentWindow.eval(${asCode(e)})`);
  await w.till(family + ' drawn', () => inside('!!(' + READY[family] + ')'));
  let rev = 0;
  const s = { ready, inside,
    show: async (d) => { rev++; await w.js(`send({action:'show',rev:${rev},document:${JSON.stringify(d)}})`); return w.till('an answer', () => w.js(`ans(${rev})`), 10000); },
    parts: async () => { const p = await inside('({parts:boardDesign.parts(),places:boardDesign.places()})'); return { box: (n) => (p.parts.find((x) => x.part === n) || {}).rect, places: p.places, names: p.parts.map((x) => x.part) }; }
  };
  // letters fitted once more can leave a few faint pixels at their edges on a
  // gate, as two openings of the same gate do; what stays of a change is hundreds
  const faint = family === 'gids' ? 24 : 0;
  s.home = w.keep(family + '-home', await w.still(true));
  s.back = async (what, box) => {
    await s.show(null); let n = -1;
    await w.till(what + ' taken off leaves the board as it was', async () => { const p = await w.grab(); n = differ(s.home, p, box); return n <= faint; }, 20000).catch(async () => { w.keep(family + '-left', await w.grab()); assert.fail(what + ' taken off leaves ' + n + ' pixels changed'); });
  };
  return s;
}
const middle = (b) => [b.x + b.w / 2, b.y + b.h / 2];

test('the flight list: every change shows, reads back, and is gone again when it is taken off', { timeout: 280000 * PACE }, async (t) => {
  const w = await open(t); if (!w) return;
  const s = await studio(w, 'fids'), p0 = await s.parts();
  assert.deepEqual(s.ready.changes, ['langs', 'font', 'theme', 'customColors', 'rowSize', 'band', 'logo', 'floor', 'floorPics', 'floorVideo', 'floorWhen', 'hideWeather', 'hideGate', 'hideDate', 'hideTicker', 'tickerMessages', 'dayNight', 'foot', 'corners']);
  const rowAt = async (p, i) => { const r = await s.inside(`(function(){var r=[].filter.call(document.querySelectorAll('#fidsTable tbody tr'),function(x){return !/row-(?!click)[a-z]/.test(x.className.replace('fids-row-clickable',''));})[${i}].getBoundingClientRect();return {y:r.top+r.height/2,h:r.height};})()`); return p.at(p0.box('gate').x + p0.box('gate').w - 12, r.y); };
  const lum = (c) => (c[0] * 3 + c[1] * 6 + c[2]) / 2550;
  const homeRow = await rowAt(s.home, 0);
  assert.ok(lum(homeRow) < 0.5, 'the board of this record is a dark one: ' + hexOf(homeRow));
  // the light behind the logo follows the title at once, not at the next of the
  // board's two-second turns: the languages of an airport can come after "ready"
  const light = (list) => s.inside(`(function(){var at=function(){return document.body.style.getPropertyValue('--fids-band-s1');},was=at();setBoardLangs('${list}');return new Promise(function(r){setTimeout(function(){setTimeout(function(){var now=at();_fidsBannerBand();r([was,now,at()].join());},0);},0);});})()`);
  const two = (await light('en,fr')).split(','), one = (await light('en')).split(',');
  assert.notEqual(two[0], two[1], 'two languages take more room: the light is narrower'); assert.equal(two[1], two[2], 'and a new measure changes nothing'); assert.deepEqual(one.slice(1), [two[0], two[0]], 'back in one language it is as it was');
  await s.back('another language');
  const tried = {
    langs: [{ langs: ['fr', 'es'] }, null, async (p) => { const b = p0.box('title'); assert.ok(differ(s.home, p, b) > 300); assert.match(await s.inside("document.querySelector('.fids-banner-board').textContent"), /Départs[\s\S]*Salidas/); }],
    font: [{ font: 'cabinet-bold' }, null, async (p) => { assert.ok(differ(s.home, p, p0.box('destination')) > 500); assert.match(await s.inside("getComputedStyle(document.querySelector('#fidsTable td.td-dest')).fontFamily"), /cabinet/i); }],
    theme: [{ theme: 'mist' }, null, async (p) => assert.ok(lum(await rowAt(p, 0)) > 0.7, 'light rows')],
    customColors: [{ theme: 'custom', customColors: OWN }, null, async (p) => { const c = [await rowAt(p, 0), await rowAt(p, 1), await rowAt(p, 2)]; assert.ok(c.every((x) => near(x, OWN.rowOdd) || near(x, OWN.rowEven)), c.map(hexOf).join(' ')); }],
    rowSize: [{ rowSize: 'small' }, null, async () => { const r = "document.querySelector('#fidsTable tbody tr').offsetHeight", small = await s.inside(r); await s.show(design('fids', { rowSize: 'large' })); const big = await w.till('larger rows', async () => { const b = await s.inside(r); return b > small && b; }, 8000); assert.ok(big >= small * 1.2, small + ' then ' + big); }],
    band: [{ band: '#14665a' }, null, async (p) => { const c = p.at(8, 60); assert.ok(c[1] > c[0] + 20 && c[1] > c[2], hexOf(c) + ' is the green chosen'); assert.ok(lum(p.at(W / 2, 6)) > 0.75, 'the middle stays light for the logo'); }],
    logo: [{ logo: { url: R2 + 'teal.png', size: 'small' } }, null, async (p) => { const b = (await s.parts()).box('logo'); assert.ok(near(p.at(...middle(b)), PICS.teal, 6), hexOf(p.at(...middle(b)))); await w.till('the band takes the colours of the logo', () => s.inside('!!document.body.dataset.fidsBandPalette'), 10000); }],
    floor: [{ floor: 'pictures', floorPics: ['orange'] }, null, async (p) => { const b = (await s.parts()).box('bottom'); assert.ok(near(p.at(300, b.y + b.h - 8), PICS.orange, 6), hexOf(p.at(300, b.y + b.h - 8))); }],
    hideWeather: [{ hideWeather: true }, null, async () => assert.ok(p0.names.includes('weather') && !(await s.parts()).names.includes('weather'))],
    // the gate column goes on the departures only: on the arrivals the same cells hold the belt
    hideGate: [{ hideGate: true }, null, async () => {
      assert.ok(p0.names.includes('gate') && !(await s.parts()).names.includes('gate'), 'no gate column on the departures');
      await w.js("send({action:'dir',dir:'arr'})");
      await w.till('the belt column on the arrivals', async () => (await s.inside("/Arrivals/.test(document.querySelector('.fids-banner-board').textContent)")) && (await s.parts()).names.includes('gate'), 8000);
      await w.js("send({action:'dir',dir:'dep'})");
      await w.till('the departures again', () => s.inside("/Departures/.test(document.querySelector('.fids-banner-board').textContent)"), 8000);
    }],
    hideDate: [{ hideDate: true }, null, async () => {
      assert.equal(await s.inside("getComputedStyle(document.getElementById('clockDate')).display"), 'none');
      assert.ok((await s.parts()).names.includes('clock'), 'the clock stays');
    }],
    hideTicker: [{ hideTicker: true }, null, async () => {
      const bar = p0.box('messages'), q = await s.parts();
      assert.ok(bar && !q.names.includes('messages'), 'no message bar');
      const bottom = await s.inside("Math.round(document.querySelector('#fidsBoard > .content-area').getBoundingClientRect().bottom)");
      assert.ok(Math.abs(bottom - (bar.y + bar.h)) <= 1, 'the flights reach the bottom of the bar that was: ' + bottom + ' / ' + (bar.y + bar.h));
    }],
    tickerMessages: [{ tickerMessages: ['de-icing'] }, null, async (p) => { assert.match(await s.inside("document.querySelector('#fidsBoard > .ticker').textContent"), /de-?icing/i); assert.ok(differ(s.home, p, p0.box('messages')) > 100); }],
    dayNight: [{ dayNight: { enabled: true, day: 'mist', night: 'tus-teal', dayStart: '07:00', nightStart: '19:00' } }, null, async (p) => assert.ok(lum(await rowAt(p, 0)) > 0.7, 'the day look at ten in the morning')],
    foot: [{ foot: 'large' }, [{ id: 'a', type: 'image', place: 'left', span: 1, props: { src: R2 + 'orange.png', fit: 'cover' } }, { id: 'b', type: 'box', place: 'middle', span: 1, props: { fill: '#ffcc33' } }, { id: 'c', type: 'text', place: 'middle', span: 1, props: { text: words('Welcome', 'Bienvenue'), color: '#ffffff' } }, { id: 'd', type: 'clock', place: 'right', span: 1, props: { showDate: true } }], async (p, a) => {
      const q = await s.parts(), [l, m, r] = q.places.map((x) => x.rect);
      assert.equal(l.h, 160); assert.ok(near(p.at(...middle(l)), PICS.orange, 6)); assert.ok(near(p.at(m.x + 6, m.y + 8), '#ffcc33'));
      assert.deepEqual(a.notes, [{ part: 'c', why: 'contrast', shown: '#111111' }], 'white words on yellow are corrected, and said');
      assert.ok(differ(s.home, p, { x: r.x + 20, y: r.y + 10, w: r.w - 40, h: r.h - 20 }) > 500, 'the clock'); assert.match(await s.inside("document.querySelector('#ocDesignFoot .oc-d-clock').textContent"), /10:10/);
      assert.ok(q.box('rows').y + q.box('rows').h <= l.y, 'no row under the strip'); assert.equal(l.y + l.h, q.box('messages').y, 'it stands on the bar');
    }],
    corners: [{ corners: 'square' }, null, async () => {
      assert.equal(await s.inside("getComputedStyle(document.getElementById('fidsBanner')).borderTopLeftRadius"), '0px');
      const clips = await s.inside("[].map.call(document.querySelectorAll('#fidsTable thead th'),function(th){return getComputedStyle(th).clipPath;}).join(' | ')");
      assert.doesNotMatch(clips, /round/, 'the column titles end square: ' + clips);
    }]
  };
  // (the video at the bottom and its days have a test of their own: a video at the bottom of the flight list)
  assert.deepEqual(Object.keys(tried), s.ready.changes.filter((k) => !['floorPics', 'floorVideo', 'floorWhen'].includes(k)), 'every change is tried here');
  for (const [k, [changes, mods, read]] of Object.entries(tried)) {
    const a = await s.show(design('fids', changes, mods)); assert.equal(a.event, 'applied', k + ' ' + JSON.stringify(a));
    const p = w.keep('fids-' + k, await w.still(true)); await read(p, a); assert.ok(k === 'rowSize' || differ(s.home, p) > 0, k + ' shows');
    // the band of a logo goes with it, in the same moment: this airport has none of its own to wait for
    if (k === 'logo') { await s.show(null); assert.equal(await s.inside("document.body.dataset.fidsBandPalette||''"), '', 'the usual band is back at once'); }
    await s.back(k);
  }
  // Earth, kept at the bottom under what is added
  await s.show(design('fids', { floor: 'earth' })); await w.till('the Earth', () => s.inside("!!document.querySelector('#ocFloor canvas')&&document.documentElement.getAttribute('data-fids-floor-pref')!=='classic'"), 15000); await s.back('the Earth');

  // GUARD RAILS: a logo in white lettering on the light middle of the band
  const a = await s.show(design('fids', { logo: { url: R2 + 'whitelogo.svg' } }));
  const note = await w.till('the white logo is said', async () => (a.notes.concat(...(await w.js("log.filter(function(m){return m.event==='applied';}).map(function(m){return m.notes;})")))).find((n) => n.part === 'logo'), 10000);
  assert.equal(note.why, 'light'); assert.equal(await s.inside("!!document.querySelector('#fidsAirportPill img[src*=\"whitelogo\"]')"), false); await s.back('the white logo');
  // a design with one wrong value is refused whole, the board stays
  for (const bad of [design('fids', { nope: 1 }), design('fids', { rowSize: 'huge' }), design('fids', { theme: 'custom' }), design('fids', { hideTicker: true, tickerMessages: ['de-icing'] }), design('fids', { corners: 'oval' }), { ...design('fids', {}), family: 'bids' }, { ...design('fids', {}), base: undefined }, 'x']) assert.equal((await s.show(bad)).event, 'refused');
  assert.equal(differ(s.home, await w.still(true)), 0);
  // round corners and pieces shown, said all the same, are the board as it is
  for (const same of [{ corners: 'round' }, { hideGate: false, hideDate: false, hideTicker: false }]) {
    assert.equal((await s.show(design('fids', same))).event, 'applied', JSON.stringify(same));
    assert.equal(differ(s.home, await w.still(true)), 0, JSON.stringify(same));
  }
  await s.show(null);
  // a fault where the lettering of the rows is chosen costs the list nothing
  await s.inside("window.__art=boardDesign.rowArt;window.__asked=0;[].forEach.call(document.querySelectorAll('#fidsTable tbody tr'),function(r){r.dataset.before='1';});boardDesign.rowArt=function(){__asked++;throw new Error('x');};1");
  await s.show(design('fids', { theme: 'custom', customColors: OWN }));
  await w.till('the fault was met', () => s.inside('window.__asked>0'), 8000);
  await w.till('the list is drawn anew, and full, all the same', () => s.inside("!document.querySelector('#fidsTable tbody tr[data-before]')&&!!(" + READY.fids + ')'), 8000);
  await s.inside('boardDesign.rowArt=window.__art;1'); await s.back('the fault');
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

test('the gate: the order of the boxes, the map, the background and an added picture', { timeout: 200000 * PACE }, async (t) => {
  const w = await open(t); if (!w) return;
  const s = await studio(w, 'gids', '&gate=4&scene=ad'), p0 = await s.parts();
  assert.deepEqual(s.ready.changes, ['langs', 'font', 'blocks', 'hideClock', 'bg']);
  assert.ok(p0.box('aircraft').x < p0.box('media').x && p0.box('media').x < p0.box('map').x, 'the usual order');
  // the middle turns by itself: the comparison is of the boxes around it
  const rail = p0.box('aircraft');
  const band = p0.box('band');
  for (const [k, changes, read] of [
    ['langs', { langs: ['fr', 'es'] }, async (p) => { assert.ok(differ(s.home, p, rail) > 300); assert.match(await s.inside("document.querySelector('#gateView .g8-r1-right').textContent"), /Porte[\s\S]*Puerta/); }],
    ['font', { font: 'cabinet-bold' }, async (p) => assert.ok(differ(s.home, p, band) > 300)],
    ['the order', { blocks: { aircraft: true, media: true, map: true, order: ['media', 'map', 'aircraft'] } }, async () => w.till('picture, map, flight', async () => { const q = await s.parts(); return q.box('media').x < q.box('map').x && q.box('map').x < q.box('aircraft').x; }, 10000)],
    ['no map', { blocks: { map: false } }, async () => w.till('no map, and the picture box takes the room', async () => { const q = await s.parts(); return !q.box('map') && q.box('media').w > p0.box('media').w * 1.3; }, 10000)],
    // the clock and date left out: nothing else moves
    ['no clock', { hideClock: true }, async () => {
      const q = await s.parts();
      assert.ok(p0.box('clock') && !q.box('clock'), 'no clock and date');
      for (const n of ['band', 'gate', 'aircraft']) assert.deepEqual(q.box(n), p0.box(n), n + ' stays where it is');
      // boarding brings a simple clock back at the top with heavy rules: the choice still wins
      assert.equal(await s.inside("(() => { const t = document.querySelector('#gateView .g8-r1-timebox'), w = t && t.closest('.g8-wrap'); if (!w) return 'missing'; const had = w.classList.contains('g8-takeover'); w.classList.add('g8-takeover'); const d = getComputedStyle(t).display; if (!had) w.classList.remove('g8-takeover'); return d; })()"), 'none', 'the clock stays out during boarding too');
    }]
  ]) {
    assert.equal((await s.show(design('gids', changes))).event, 'applied', k); await read(await w.still(true));
    await s.back(k, rail); await s.back(k, band); assert.deepEqual(await s.parts().then((q) => q.names), p0.names);
  }
  // an added picture and words take a turn in the advert box, and leave it
  const a = await s.show(design('gids', {}, [{ id: 'pic', type: 'image', place: 'card', span: 1, props: { src: R2 + 'orange.png', fit: 'cover' } }, { id: 'say', type: 'text', place: 'card', span: 1, props: { text: words('Enjoy your flight', 'Bon voyage'), color: '#10233f' } }]));
  assert.equal(a.event, 'applied'); assert.deepEqual(a.notes.map((n) => n.part + ' ' + n.why), ['say contrast'], 'dark words on the dark card are corrected, and said'); const c = (await s.parts()).places[0].rect, p = await w.still(true);
  assert.ok(near(p.at(c.x + c.w / 2, c.y + c.h / 4), PICS.orange, 6)); assert.match(await s.inside("document.querySelector('.oc-d-card .oc-d-words').textContent"), /Enjoy your flight/);
  for (const n of ['aircraft', 'band', 'map']) assert.deepEqual((await s.parts()).box(n), p0.box(n), 'the flight, the gate and the map stay where they are');
  // shown whole, a photo touches two opposite sides of the card and a logo has air around it
  for (const [kind, air] of [['jpg', false], ['png', true]]) {
    assert.equal((await s.show(design('gids', {}, [{ id: 'pic', type: 'image', place: 'card', span: 1, props: { src: R2 + 'orange.' + kind, fit: 'contain' } }]))).event, 'applied', kind);
    await w.till('the ' + kind, () => s.inside(`(function(){var i=document.querySelector('.oc-d-card .oc-d-pic');return !!i&&i.src.indexOf('orange.${kind}')!==-1&&i.complete&&i.naturalWidth>0;})()`), 8000);
    const q = await w.still(true), sides = [2, c.w - 3].map((x) => near(q.at(c.x + x, c.y + c.h / 2), PICS.orange, 8));
    assert.deepEqual(sides, [!air, !air], kind + ' ' + hexOf(q.at(c.x + 2, c.y + c.h / 2))); w.keep('card-' + kind, q);
  }
  await s.show(null); await w.till('the card is gone', () => s.inside("!document.querySelector('.oc-d-card')&&document.getElementById('gateAdCarousel').children.length>0"), 8000);
  // the background is the one of a gate with no flight
  await w.js("send({action:'state',state:'empty'})"); await w.till('an empty gate', () => s.inside("!document.querySelector('#gateView .g8-r1-gate')"), 8000);
  // (with the photo of its city on it: that is read after the gate is drawn)
  const city = () => s.inside("(function(){var e=document.getElementById('gateBgEmpty');return !!e&&!e.classList.contains('no-photo')&&/cities/.test(e.style.backgroundImage);})()"); await w.till('the photo of the city', city); s.home = await w.still(true); assert.ok(await city(), 'and it stays');
  assert.equal((await s.show(design('gids', { bg: { mode: 'custom', pics: ['orange'] } }))).event, 'applied');
  let seen = null; await w.till('the picture behind the empty gate', async () => { seen = (await w.grab()).at(W / 2, H / 2); return seen[0] > seen[1] + 20 && seen[1] > seen[2]; }, 15000).catch(async () => { w.keep('gids-bg', await w.grab()); assert.fail('the picture behind the empty gate: ' + hexOf(seen) + ' ' + await s.inside("GATE_BG_MODE+' '+[].map.call(document.querySelectorAll('#gateBgEmpty,#gateBgArr'),function(e){return e.outerHTML.slice(0,300);}).join(' | ')")); }); await s.back('the background');
  for (const bad of [{ blocks: { media: false } }, { blocks: { order: ['map'] } }, { bg: { mode: 'custom', pics: [] } }, { bg: { mode: 'photo', pics: ['orange'] } }, { rowSize: 'small' }, { corners: 'square' }, { hideClock: 'yes' }]) assert.equal((await s.show(design('gids', bad))).event, 'refused', JSON.stringify(bad));
  assert.deepEqual(w.errors, []);
});

test('the baggage belt: the colours of the sign and the strip under its list', { timeout: 200000 * PACE }, async (t) => {
  const w = await open(t); if (!w) return;
  const s = await studio(w, 'bids'), p0 = await s.parts(), own = { ...OWN, hdr: '#0a5c4a' };
  assert.deepEqual(s.ready.changes, ['langs', 'font', 'customColors', 'foot', 'corners']);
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
    }],
    // square boxes; the discs of the plan stay round, and nothing moves
    ['corners', { corners: 'square' }, null, async () => {
      assert.equal(await s.inside("getComputedStyle(document.querySelector('#baggageView .b5-row')).borderTopLeftRadius"), '0px');
      const round = await s.inside("[].map.call(document.querySelectorAll('#baggageView .b5-disc'),function(e){return getComputedStyle(e).borderTopLeftRadius;})");
      assert.ok(round.length > 0 && round.every((r) => r === '50%'), 'the discs stay round: ' + round.join());
      const q = await s.parts(); for (const n of ['rows', 'map']) assert.deepEqual(q.box(n), p0.box(n), n + ' keeps its place');
    }]
  ]) {
    assert.equal((await s.show(design('bids', changes, mods))).event, 'applied', k); await read(await w.still(true)); await s.back(k);
  }
  assert.deepEqual(w.errors, []);
});

test('a picture sent to the library after the board read it is there at once: under the flights, and at an empty gate', { timeout: 160000 * PACE }, async (t) => {
  const w = await open(t); if (!w) return;
  const sent = (id, of) => LIBRARY.items.push({ id, type: 'image', name: id, url: R2 + of + '.png' }), were = LIBRARY.items.length;
  t.after(() => { LIBRARY.items.length = were; });
  const reads = () => w.asked.filter((x) => /media-library/.test(x)).length;
  let s = await studio(w, 'fids');
  const under = (hex) => w.till(hex + ' under the flights', async () => { const r = (await s.parts()).box('bottom'); return r && near((await w.grab()).at(...middle(r)), hex, 8); }, 15000);
  await s.show(design('fids', { floor: 'pictures', floorPics: ['orange'] })); await under(PICS.orange);
  sent('new1', 'teal');
  await s.show(design('fids', { floor: 'pictures', floorPics: ['new1'] })); await under(PICS.teal);
  // one that is nowhere does not make the board read the library over and over
  const n = reads();
  for (let i = 0; i < 3; i++) { await s.show(design('fids', { floor: 'pictures', floorPics: ['nowhere'], rowSize: ['small', 'medium', 'large'][i] })); await w.still(true); }
  assert.ok(reads() - n <= 1, (reads() - n) + ' more reads');
  s = await studio(w, 'gids', '&gate=4'); await w.js("send({action:'state',state:'empty'})");
  const behind = (name) => w.till(name + ' behind the empty gate', () => s.inside(`(function(){var e=document.getElementById('gateBgEmpty');return !!e&&getComputedStyle(e).backgroundImage.indexOf('${name}')!==-1;})()`), 15000);
  await s.show(design('gids', { bg: { mode: 'custom', pics: ['teal'] } })); await behind('teal.png');
  sent('new2', 'orange');
  await s.show(design('gids', { bg: { mode: 'custom', pics: ['new2'] } })); await behind('orange.png');
  assert.deepEqual(w.errors, []);
});

test('on a TV: a published design plays, follows a new version without a reload, outlives a silent server, and leaves the usual board', { timeout: 200000 * PACE }, async (t) => {
  const w = await open(t); if (!w) return;
  // the light behind the logo is measured at one of the board's own turns, every
  // two seconds, from what stands there at that moment: the picture the others
  // are held against is taken when a new measure changes nothing more
  const go = async (q) => { await w.cdp.send('Page.navigate', { url: w.origin + '/fids.html?ap=YQM&holiday=none' + q }); await w.till('the board', () => w.js(`document.readyState==='complete'&&location.search.indexOf(${JSON.stringify(q || 'holiday')})!==-1&&/AC649/.test(document.getElementById('fidsTable').textContent)&&${READY.fids}`)); };
  const measured = async () => { await w.js('_fidsBannerBand();1'); return w.still(); };
  const settled = () => w.till('the board at rest', async () => { const a = await measured(), b = await measured(); return differ(a, b) === 0 && b; }, 20000);
  const where = (a, b) => { const r = { l: a.w, t: -1, r: 0, b: 0 }; for (let y = 0; y < a.h; y++) if (differ(a, b, { x: 0, y, w: a.w, h: 1 })) { if (r.t < 0) r.t = y; r.b = y; for (let x = 0; x < a.w; x++) if (differ(a, b, { x, y, w: 1, h: 1 })) { r.l = Math.min(r.l, x); r.r = Math.max(r.r, x); } } return differ(a, b) + ' pixels changed, from ' + r.l + ',' + r.t + ' to ' + r.r + ',' + r.b; };
  // (an airline's logo is drawn by the browser anew each time the page opens, and a few
  // pixels at the edge of its letters can come out a shade apart, as on a gate (studio,
  // above); a part of a design that stays is hundreds)
  const asUsual = async (what) => { let now = null; await w.till(what, async () => { now = await w.grab(); return differ(usual, now) <= 24; }, 20000).catch(() => { w.keep('tv-after', now); assert.fail(what + ': ' + where(usual, now)); }); };
  const shown = () => w.js("JSON.stringify([getComputedStyle(document.body).getPropertyValue('--fids-band-1').trim(),document.querySelectorAll('#ocDesignFoot').length,document.body.getAttribute('data-fids-theme')])");
  await go(''); const usual = w.keep('tv-usual', await settled());
  // no design behind the id: the board of every day, pixel for pixel
  await go('&design=look'); await w.till('the server said there is none', async () => w.asked.includes('GET /api/studio/live/YQM/look')); await asUsual('the usual board');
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
  w.design = null; await asUsual('the usual board again'); assert.equal(await w.js("Object.keys(localStorage).filter(function(k){return /^oc_board_design:/.test(k);}).length"), 0);
  assert.deepEqual(w.errors, []);
});

// v24283 — THE BOARD OF THE AIRPORT ON THE WEBSITE: a board with no design in
// its address plays the one its airport record names (boardDesigns), read the
// way a TV reads its own; the record read again (every 10 s, fids-core.js)
// takes it off as soon as it no longer names it. Not on a phone.
test('the board of the airport: the flight list, the gate and the belt play the design the record names, and drop it when the record does; a phone never does', { timeout: 300000 * PACE }, async (t) => {
  const w = await open(t); if (!w) return;
  const was = JSON.stringify(RECORD);
  t.after(() => { for (const k of Object.keys(RECORD)) delete RECORD[k]; Object.assign(RECORD, JSON.parse(was)); });
  const lives = () => w.asked.filter((x) => x === 'GET /api/studio/live/YQM/look').length;
  const records = () => w.asked.filter((x) => x === 'GET /api/airport-config/YQM').length;
  const ON = {
    // (the Flight list of YQM, as kept on Dec 21: AC Nord, a red band, the large logo)
    fids: ["!!window.boardDesign.band()&&window.boardDesign.band()[1]==='#a52a2a'&&/AC Nord Display Bold/.test(getComputedStyle(document.querySelector('#fidsTable td.td-dest')).fontFamily)", READY.fids, ''],
    gids: ["window.boardDesign.cfg('YQM',{}).font==='cabinet-bold'", READY.gids, '&gate=4'],
    bids: ["window.boardDesign.cfg('YQM',{}).font==='cabinet-bold'", "!!document.getElementById('baggageView')&&document.getElementById('baggageView').textContent.trim()", '']
  };
  let at = 100;
  for (const family of ['fids', 'gids', 'bids']) {
    const [on, ready, q] = ON[family];
    RECORD.boardDesigns = { [family]: 'look' }; RECORD.updatedAt = ++at;
    w.design = { version: 1, document: design(family, family === 'fids' ? { font: 'ac-nord-display-bold', band: '#a52a2a', logo: { size: 'large' } } : { font: 'cabinet-bold' }) };
    w.asked.length = 0;
    await w.cdp.send('Page.navigate', { url: w.origin + '/' + family + '.html?ap=YQM&holiday=none' + q });
    await w.till(family + ' drawn', () => w.js(`location.pathname==='/${family}.html'&&document.readyState==='complete'&&!!(${ready})`));
    await w.till(family + ' plays the design of the airport', () => w.js(`window.boardDesign.main===true&&window.boardDesign.id==='look'&&(${on})`), 20000);
    assert.ok(lives() >= 1, family + ': read as a TV reads its own');
    if (family === 'fids' && process.env.PICS) w.keep('1-website-board-yqm', await w.still());
    // the record drops it: the usual board, at its next reading. The server of
    // the designs does not answer meanwhile (a design stays through that), so
    // it is the record alone that takes it off
    w.down = true; delete RECORD.boardDesigns; RECORD.updatedAt = ++at;
    const seen = records();
    await w.till(family + ' without it', () => w.js(`window.boardDesign.id===''&&!(${on})`), 30000);
    assert.ok(records() > seen, family + ': from the record read again');
    assert.equal(await w.js("localStorage.getItem('oc_board_main:YQM:" + family + "')"), null);
    // named again: back without a reload
    w.down = false; await w.js('window.__mark=1');
    RECORD.boardDesigns = { [family]: 'look' }; RECORD.updatedAt = ++at;
    await w.till(family + ' with it again', () => w.js(`window.boardDesign.id==='look'&&(${on})`), 30000);
    assert.equal(await w.js('window.__mark'), 1, 'without a reload');
  }
  // a phone: the record names a design, a copy of it is kept here, and the phone card stays as it is
  w.down = false; RECORD.boardDesigns = { fids: 'look' }; RECORD.updatedAt = ++at;
  w.design = { version: 1, document: design('fids', { theme: 'mist' }) };
  await w.cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  try {
    w.asked.length = 0;
    await w.cdp.send('Page.navigate', { url: w.origin + '/fids.html?ap=YQM&holiday=none&phone=1' });
    await w.till('the phone board, and its record read twice', () => w.js("location.search.indexOf('phone=1')!==-1&&document.readyState==='complete'").then((ok) => ok && records() >= 2), 60000);
    assert.equal(lives(), 0, 'nothing asked on a phone');
    assert.equal(await w.js("document.body.getAttribute('data-fids-theme')==='mist'"), false);
    assert.equal(await w.js("JSON.stringify(window.boardDesign.cfg('YQM',{theme:'x'}))"), '{"theme":"x"}');
  } finally {
    await w.cdp.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  }
  assert.deepEqual(w.errors, []);
});

// A tablet that is turned, or a window that is resized, goes over the width of a
// phone: the board is then the one a visitor would have who opens it at that
// width, whichever side it came from. A copy of the design is kept in the
// browser by then, as on a second visit.
test('the board of the airport over the width of a phone: turned narrow it is the phone board, turned wide it has the whole design', { timeout: 300000 * PACE }, async (t) => {
  const w = await open(t); if (!w) return;
  const was = JSON.stringify(RECORD);
  t.after(() => { for (const k of Object.keys(RECORD)) delete RECORD[k]; Object.assign(RECORD, JSON.parse(was)); });
  const size = (width, height) => w.cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  // colours, band, letters, languages and the strip: all that a design lays on a board
  const look = () => w.js(`(function(){var b=document.body,has=function(id){return !!document.getElementById(id);};
return JSON.stringify({theme:b.getAttribute('data-fids-theme'),ground:b.style.getPropertyValue('--fids-bg'),band:b.style.getPropertyValue('--fids-band-2'),strip:has('ocDesignFoot'),belt:has('ocDesignBelt'),letters:getComputedStyle(document.querySelector('#fidsTable tbody td.td-dest')||b).fontFamily,langs:langs.join()});})()`);
  const FONT = { font: 'ac-nord-display-bold', langs: ['en', 'fr'] };
  const drawn = (id) => `!!document.getElementById('${id}')&&document.getElementById('${id}').textContent.trim()`;   // (a phone has its own markup)
  const FAMILIES = {
    fids: [design('fids', { theme: 'custom', customColors: OWN, band: '#a52a2a', ...FONT }, [say('left', 3)]), [768, 1024], READY.fids, ''],
    gids: [design('gids', FONT), [600, 900], drawn('gateView'), '&gate=4'],
    bids: [design('bids', { customColors: { ...OWN, hdr: '#201018' }, ...FONT }), [600, 900], drawn('baggageView'), '']
  };
  let at = 200;
  for (const [family, [doc, narrow, ready, q]] of Object.entries(FAMILIES)) {
    RECORD.boardDesigns = { [family]: 'look' }; RECORD.updatedAt = ++at;
    w.design = { version: 1, document: doc };
    const go = async (what) => {
      await w.cdp.send('Page.navigate', { url: 'about:blank' });
      await w.cdp.send('Page.navigate', { url: w.origin + '/' + family + '.html?ap=YQM&holiday=none' + q });
      await w.till(family + ' ' + what, () => w.js(`location.pathname==='/${family}.html'&&document.readyState==='complete'&&window.boardDesign.id==='look'&&!!(${ready})`));
    };
    await size(1024, 768); await go('opened wide');
    await w.till(family + ' with the design', async () => /AC Nord Display Bold/.test(JSON.parse(await look()).letters));
    const wide = await w.till(family + ' stays', async () => { const a = await look(); await new Promise((r) => setTimeout(r, 1500)); return a === await look() && a; });
    await size(...narrow); await go('opened narrow, a copy kept');
    const phone = await w.till(family + ' stays', async () => { const a = await look(); await new Promise((r) => setTimeout(r, 1500)); return a === await look() && a; });
    assert.doesNotMatch(phone, /AC Nord|custom|"strip":true|"belt":true/, family + ': a phone has none of it: ' + phone);
    const turned = async (what, to, want) => { await size(...to); let last = ''; await w.till(what, async () => { last = await look(); return last === want; }, 15000).catch(() => assert.equal(last, want, what)); };
    await turned(family + ' opened narrow, then turned wide', [1024, 768], wide);
    await turned(family + ' turned narrow', narrow, phone);
    await turned(family + ' and wide again', [1024, 768], wide);
  }
  assert.deepEqual(w.errors, []);
});

// The ready set "Dark" of the Studio on the real flight list, in every state a
// flight can have: each piece of words against the row behind it, with what it
// is faded by.
const Board = require('../fids-current/js/studio-board.js');
test('the ready set Dark: every word reads on it, whatever the state of the flight', { timeout: 120000 * PACE }, async (t) => {
  const w = await open(t); if (!w) return;
  const s = await studio(w, 'fids', '&langs=en,fr');
  const answer = await s.show(design('fids', { theme: 'custom', customColors: Board.DARK.paint })); assert.deepEqual([answer.event, answer.notes], ['applied', []], 'the board takes it, and corrects nothing');
  const read = `(function(){var out=[];[].forEach.call(document.querySelectorAll('#fidsTable tr'),function(tr){var t=document.createTreeWalker(tr,NodeFilter.SHOW_TEXT),n;while((n=t.nextNode())){if(!/[\\p{L}\\d]/u.test(n.data))continue;var e=n.parentElement,b=e.getBoundingClientRect(),c=getComputedStyle(e);if(b.width<2||c.visibility==='hidden')continue;
var seen=1,g=null;for(var p=e;p;p=p.parentElement){var a=getComputedStyle(p);if(p!==tr&&!p.contains(tr))seen*=+a.opacity;if(!g&&p.tagName!=='TH'){var m=a.backgroundColor.match(/[\\d.]+/g).map(Number);if(m.length<4||m[3]===1)g=m.slice(0,3);}}if(tr.parentElement.tagName!=='THEAD')out.push({words:n.data.trim().slice(0,24),row:tr.className,ink:c.color,ground:g,seen:seen});}});return JSON.stringify(out);})()`;
  const STATES = { dep: ['departed', 'final', 'boarding', 'delayed', 'ontime', 'cancelled', 'diverted', 'early', 'expected', 'ontime'], arr: ['arrived', 'landed', 'delayed', 'cancelled', 'diverted', 'early', 'expected', 'ontime', 'ontime'] };
  for (const side of ['dep', 'arr']) {
    await w.js(`send({action:'dir',dir:'${side}'})`);
    await w.till('the list', () => s.inside(`mode==='${side}'&&document.querySelectorAll('#fidsTable tbody tr').length>5`));
    await s.inside(`(function(){var l=${JSON.stringify(STATES[side])};data.${side}.forEach(function(f,i){if(l[i])f.status=l[i];});render();})();1`);
    w.keep('dark-' + side, await w.still(true));
    const all = JSON.parse(await s.inside(read)); assert.ok(all.length > 50, side);
    assert.ok(new Set(all.map((x) => x.row)).size >= 4, 'rows of several states: ' + [...new Set(all.map((x) => x.row))]);
    for (const x of all) { const at = ratio(rgbOf(x.ink).map((v, i) => v * x.seen + x.ground[i] * (1 - x.seen)), x.ground); assert.ok(at >= 4.5, side + ' ' + at.toFixed(2) + ' ' + JSON.stringify(x)); }
  }
  assert.deepEqual(w.errors, []);
});

test('a sentence of eight words in two languages is big on a TV when it begins in all the room there is', { timeout: 120000 * PACE }, async (t) => {
  const w = await open(t); if (!w) return;
  for (const family of ['fids', 'bids']) {
    const s = await studio(w, family);
    const text = words('The parking lot is closed for snow removal', 'Le stationnement est fermé pour le déneigement ce soir');
    const size = async (place, span) => { await s.show(design(family, { langs: ['en', 'fr'] }, [say(place, span, { text })])); w.keep(family + '-sentence-' + span, await w.still(true)); const c = (await s.inside(CELLS)).find((x) => x.id === 'say'); assert.ok(c.out <= .5, family); return c.small; };
    // as the Studio lays it down on an empty strip
    const room = Board.roomFor({ family, modules: [] }, 'text', 'left'), all = await size(room.place, room.span), third = await size('left', 1);
    assert.ok(all >= { fids: 40, bids: 36 }[family], family + ': ' + all + ' px'); assert.ok(all >= third * 1.25, family + ': ' + all + ' px, in a third ' + third);
  }
  assert.deepEqual(w.errors, []);
});

test('what is added stays in its place and can be read: words on either side, dates, two clocks, a box behind', { timeout: 240000 * PACE }, async (t) => {
  const w = await open(t); if (!w) return;
  let s = await studio(w, 'fids');
  const cells = async (what, notes) => {
    const p = await w.still(true), c = await s.inside(CELLS);
    for (const x of c) assert.ok(x.out <= 0.5, what + ': ' + x.id + ' runs ' + x.out + ' px out of its place (' + x.way + ')');
    if (notes) assert.deepEqual((await w.js("log.filter(function(m){return m.event==='applied';}).pop()")).notes, notes, what);
    return { p, c };
  };
  for (const langs of [['en', 'fr'], ['de', 'pt'], ['ja', 'ar']]) for (const align of ['left', 'center', 'right']) {
    await s.show(design('fids', { langs }, [say('left', 1, { align }), say('middle', 2, { align }, 'wide')]));
    const { c } = await cells(langs + ' ' + align, []); assert.equal(c.length, 2);
  }
  // a board in languages the words do not have: the ones they have, each marked, inside their place
  await s.show(design('fids', { langs: ['ja', 'ar'] }, [{ id: 'other', type: 'text', place: 'left', span: 1, props: { text: { en: 'Keep left!', fr: 'Serrez à gauche!' } } }]));
  await cells('words in other languages', []);
  assert.deepEqual(JSON.parse(await s.inside("JSON.stringify([].map.call(document.querySelectorAll('#ocDesignFoot .bs-h'),function(n){return [n.lang,getComputedStyle(n).direction,n.textContent];}))")), [['en', 'ltr', 'Keep left!'], ['fr', 'ltr', 'Serrez à gauche!']]);
  // a date of two languages in one third of the strip, at each of its heights
  for (const foot of ['small', 'medium', 'large']) for (const align of ['left', 'right']) {
    await s.show(design('fids', { langs: ['de', 'pt'], foot }, [hour('left', 1, { align }), box('middle', 2, '#ffcc33'), hour('middle', 2, {}, 'wide')]));
    const { c } = await cells('date ' + foot + ' ' + align, []); assert.ok(c.filter((x) => /hour|wide/.test(x.id)).every((x) => x.small >= 18), foot + ' ' + JSON.stringify(c.map((x) => [x.id, x.way, x.small])));
  }
  // two clocks, one with no date: the next second is written to each by its own choice
  await s.show(design('fids', {}, [hour('left', 1, { showDate: false }, 'bare'), hour('right', 1, {}, 'dated')]));
  await w.js("(function(){var d=f.contentDocument;d.querySelectorAll('.oc-d-clock').forEach(function(c){c._h='';});})()");
  await w.till('the clocks are written again', () => s.inside("[].every.call(document.querySelectorAll('.oc-d-clock'),function(c){return c._h;})"), 5000);
  assert.deepEqual(await s.inside("[].map.call(document.querySelectorAll('.oc-d-cell'),function(c){return c.getAttribute('data-id')+' '+!!c.querySelector('.oc-d-date');}).filter(function(x){return !/^null/.test(x);})"), ['bare false', 'dated true']);
  // hidden marks that turn letters round are not drawn
  await s.show(design('fids', {}, [say('left', 3, { text: 'Gate \u202E12\u202C \u2066open\u2069' })]));
  assert.equal(await s.inside("document.querySelector('.oc-d-words').textContent"), 'Gate 12 open');

  // a gate: the colour behind, the picture and the clock together, each in its part of the card
  s = await studio(w, 'gids', '&gate=4&scene=ad');
  for (const langs of [['en', 'fr'], ['de', 'pt'], ['ja', 'ar']]) for (const mods of [
    [say('card', 1, { align: 'right' }), hour('card', 1, {})], [photo('card', 1, 'teal'), say('card', 1, { align: 'right' }), hour('card', 1, {}), box('card', 1, '#10233f')], [hour('card', 1, { align: 'right' })]
  ]) {
    assert.equal((await s.show(design('gids', { langs }, mods))).event, 'applied'); await w.till('the card', () => s.inside("document.querySelectorAll('#gateAdCarousel > .oc-d-card .oc-d-cell').length===" + mods.filter((m) => m.type !== 'box').length), 10000);
    // the box takes a turn just now, as it does every 22 seconds: the copy that fades away is not a second card
    await w.till('the copy that fades away', () => s.inside("!!document.querySelector('[data-ad-fading] .oc-d-card')||(_gateAdTurnNow(),!!document.querySelector('[data-ad-fading] .oc-d-card'))"), 20000);
    const { c } = await cells('gate card ' + langs), by = [...c].sort((a, b) => a.y - b.y), card = (await s.parts()).places[0].rect;
    for (let i = 1; i < by.length; i++) assert.ok(by[i].y >= by[i - 1].b - 1, by[i].id + ' is under ' + by[i - 1].id + ', not over it');
    assert.ok(by.every((x) => x.x >= card.x - 1 && x.r <= card.x + card.w + 1 && x.y >= card.y - 1 && x.b <= card.y + card.h + 1 && x.small >= 18), JSON.stringify(by));
  }
  // the strip of the belt sign has the narrowest thirds: the date is never the small print under the time
  s = await studio(w, 'bids');
  for (const foot of ['small', 'medium', 'large']) for (const align of ['left', 'center', 'right']) {
    await s.show(design('bids', { langs: ['de', 'pt'], foot }, [hour('left', 1, { align }), say('middle', 2, { align })]));
    const { c } = await cells('belt ' + foot + ' ' + align, []); assert.ok(c[0].id === 'hour' && c[0].small >= 18, foot + ' ' + JSON.stringify(c[0]));
  }
  // and a colour behind a clock on the strip fills the whole of its third
  s = await studio(w, 'fids'); await s.show(design('fids', {}, [box('left', 1, '#ffcc33'), hour('left', 1, {})]));
  const { p } = await cells('a clock on a colour'), third = (await s.parts()).places[0].rect;
  for (const [x, y] of [[4, 4], [third.w - 5, 4], [4, third.h - 5], [third.w - 5, third.h - 5]]) assert.ok(near(p.at(third.x + x, third.y + y), '#ffcc33'), x + ' ' + y);
  assert.deepEqual(w.errors, []);
});

test('own colours are read on the ground they stand on, and what was corrected is said', { timeout: 240000 * PACE }, async (t) => {
  const w = await open(t); if (!w) return;
  const worst = async (s, sel, what) => {
    const all = await s.inside(INKS(sel)); assert.ok(all.length, what + ': words to read');
    for (const x of all) assert.ok(ratio(rgbOf(x.ink), rgbOf(x.ground)) >= 4.5, what + ': ' + JSON.stringify(x) + ' ' + ratio(rgbOf(x.ink), rgbOf(x.ground)).toFixed(2));
  };
  let s = await studio(w, 'fids');
  const own = (c) => ({ theme: 'custom', customColors: { bg: '#14306b', rowOdd: '#14306b', rowEven: '#1c3d85', text: '#ffffff', hdrText: '#ffffff', ...c } });
  const ROWS = "[].filter.call(document.querySelectorAll('#fidsTable tbody tr'),function(r){return !/row-(?!click)[a-z]/.test(r.className.replace('fids-row-clickable',''));})";
  const dest = () => s.inside(`${ROWS}.map(function(r){return [getComputedStyle(r.querySelector('td.td-dest')).color,getComputedStyle(r).backgroundColor,(r.querySelector('td.td-airline img:not([src*="tile"])')||{}).src||''];})`);
  for (const [what, c, notes] of [
    ['white words on an orange', { bg: '#ff9900', rowOdd: '#ff9900', rowEven: '#f08c00' }, [{ part: 'customColors.text', why: 'contrast', shown: '#111111' }]],
    ['a middle grey takes black', { rowOdd: '#777777', rowEven: '#777777' }, [{ part: 'customColors.text', why: 'contrast', shown: '#000000' }]],
    ['a white row and a navy row', { rowOdd: '#ffffff', rowEven: '#14306b' }, [{ part: 'customColors.text', why: 'contrast', shown: '#111111' }]],
    ['colours that read are left alone', {}, []]
  ]) {
    const a = await s.show(design('fids', own(c))); assert.deepEqual(a.notes, notes, what); await w.still(true);
    for (const [ink, ground] of await dest()) assert.ok(ratio(rgbOf(ink), rgbOf(ground)) >= 4.5, what + ' ' + ink + ' on ' + ground);
    await worst(s, '#ocDesignFoot', what).catch((e) => { if (!/words to read/.test(e.message)) throw e; });
  }
  // the lettering of an airline goes by its own row, in one list
  for (const [odd, even] of [['#ffffff', '#14306b'], ['#14306b', '#ffffff']]) {
    await s.show(design('fids', own({ rowOdd: odd, rowEven: even }))); await w.still(true); let seen = 0;
    for (const [, ground, art] of await dest()) { const m = /wordmark-(light|dark)\./.exec(art); if (m) { seen++; assert.equal(m[1] === 'light', lumOf(rgbOf(ground)) < .5, art + ' on ' + ground); } }
    assert.ok(seen > 1, 'lettering on rows of both colours');
  }
  // the column names stand on the metal bar, not on the ground chosen
  for (const [hdrText, kept] of [['#ffffff', true], ['#ffe9a8', true], ['#333333', false], ['#6b737d', false]]) {
    const a = await s.show(design('fids', own({ bg: '#ffffff', hdrText }))), p = await w.still(true);
    const at = await s.inside("(function(){var e=document.querySelector('#fidsTable thead th:nth-child(4)'),r=e.getBoundingClientRect();return {ink:getComputedStyle(e).color,x:r.right-10,y:r.top+r.height/2};})()");
    assert.ok(ratio(rgbOf(at.ink), p.at(at.x, at.y)) >= 3, hdrText + ': ' + at.ink + ' on ' + hexOf(p.at(at.x, at.y)));
    assert.equal(hexOf(rgbOf(at.ink)), kept ? hdrText : '#ffffff'); assert.deepEqual(a.notes.filter((n) => n.part === 'customColors.hdrText'), kept ? [] : [{ part: 'customColors.hdrText', why: 'contrast', shown: '#ffffff' }]);
  }
  // the added words, on any colour: white, near black or black, never under 4.5 to 1
  const hard = await s.inside(`(function(){var on=boardDesign.inks().on,bad=[],h=function(v){return ('0'+v.toString(16)).slice(-2);},L=function(c){c=[1,3,5].map(function(i){var v=parseInt(c.slice(i,i+2),16)/255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4);});return .2126*c[0]+.7152*c[1]+.0722*c[2];};
    for(var r=0;r<256;r+=15)for(var g=0;g<256;g+=15)for(var b=0;b<256;b+=15){var c='#'+h(r)+h(g)+h(b);['#ffffff','#111111','#e2b04a'].forEach(function(f){var k=on(f,c),x=L(k),y=L(c);if((Math.max(x,y)+.05)/(Math.min(x,y)+.05)<4.5)bad.push(f+' on '+c+' '+k);});}return bad;})()`);
  assert.deepEqual(hard, []);
  assert.deepEqual((await s.show(design('fids', {}, [box('left', 3, '#ff9900'), say('left', 3, { color: '#ffffff' })]))).notes, [{ part: 'say', why: 'contrast', shown: '#111111' }]);

  // the belt sign: rows, cards beside the list, page bar, column names
  s = await studio(w, 'bids');
  for (const [what, c] of [
    ['light cards beside dark rows', { bg: '#0099cc', rowOdd: '#005580', rowEven: '#006699', text: '#ffffff', hdr: '#ff9900', hdrText: '#ffffff' }],
    ['a light row and a dark one', { bg: '#14306b', rowOdd: '#ffffff', rowEven: '#14306b', text: '#ffffff', hdr: '#ffffff', hdrText: '#ffffff' }],
    ['orange', { bg: '#ff9900', rowOdd: '#ff9900', rowEven: '#f08c00', text: '#ffffff', hdr: '#f08c00', hdrText: '#ffffff' }],
    ['middle greys', { bg: '#777777', rowOdd: '#7a7a7a', rowEven: '#6e6e6e', text: '#888888', hdr: '#777777', hdrText: '#888888' }],
    ['white', { bg: '#ffffff', rowOdd: '#ffffff', rowEven: '#f0f0f0', text: '#112233', hdr: '#dddddd', hdrText: '#112233' }]
  ]) {
    assert.equal((await s.show(design('bids', { customColors: c }))).event, 'applied', what); await w.still(true);
    // the row of belts of an airport whose hall is not drawn: Moncton has its plan
    await s.inside("(function(){var e=document.createElement('div');e.className='b5-schem';e.innerHTML='<span class=\"b5-tfn\">AC649</span>';document.querySelector('#baggageView .b5').appendChild(e);})()");
    for (const sel of ['.b5-cols', '.b5-page.b5-on .b5-row', '.b5-krow .b5-kbody', '.b5-strip', '.b5-schem']) await worst(s, sel.split(', ').map((x) => '#baggageView ' + x).join(', '), what + ' ' + sel);
  }
  assert.deepEqual(w.errors, []);
});

test('on a TV: a late answer changes nothing, a picture that is missing leaves no empty place and comes back', { timeout: 200000 * PACE }, async (t) => {
  const w = await open(t); if (!w) return;
  t.after(() => { delete PICS.gone; delete PICS.away; delete PICS.never; });
  // an answer is waited for 20 seconds, six tenths of one once __hurry is set; the questions given up are counted
  await w.cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: "(function(){var st=window.setTimeout,get=window.fetch;window.__gaveUp=0;window.__seen=[];window.setTimeout=function(f,ms){var a=[].slice.call(arguments);if(ms===20000&&window.__hurry)a[1]=600;return st.apply(window,a);};window.fetch=function(u,o){if(/studio\\/live/.test(u)&&o&&o.signal)o.signal.addEventListener('abort',function(){window.__gaveUp++;});return get.apply(window,arguments);};setInterval(function(){var e=document.querySelector('.oc-d-words'),v=e?e.textContent:'';if(window.__seen[window.__seen.length-1]!==v)window.__seen.push(v);},15);})();" });
  const go = async () => { await w.cdp.send('Page.navigate', { url: w.origin + '/frame.html' }); await w.till('a page between', () => w.js("location.pathname==='/frame.html'")); await w.js('localStorage.clear()'); await w.cdp.send('Page.navigate', { url: w.origin + '/fids.html?ap=YQM&holiday=none&design=look' }); await w.till('the board', () => w.js(`document.readyState==='complete'&&location.pathname==='/fids.html'&&/AC649/.test(document.getElementById('fidsTable').textContent)`)); };
  const v = (n) => design('fids', {}, [say('left', 3, { text: 'Version ' + n })]);
  // the first question is held, the next one answered, and then the first
  w.design = { version: 1, document: v(1) }; const held = w.held = []; await go(); await w.till('a question held', async () => held.length > 0);
  w.held = null; w.design = { version: 2, document: v(2) }; await w.till('version 2', () => w.js("(document.querySelector('.oc-d-words')||{}).textContent==='Version 2'"), 10000);
  held.forEach((f) => f()); const n = w.asked.length; await w.till('two questions later', async () => w.asked.slice(n).filter((x) => /studio\/live/.test(x)).length > 2, 10000);
  assert.deepEqual((await w.js('window.__seen')).filter(Boolean), ['Version 2'], 'the former version never came back');
  // a server that takes the question and says nothing
  const gave = await w.js('window.__hurry=1,window.__gaveUp'); w.held = []; await w.till('a question given up', () => w.js('window.__gaveUp>' + gave), 10000); assert.ok(await w.js("!!document.querySelector('.oc-d-words')"), 'the design stays'); w.held = null;

  const state = () => w.js("JSON.stringify({strip:!!document.getElementById('ocDesignFoot'),shown:[].map.call(document.querySelectorAll('#ocDesignFoot [data-id]'),function(c){return c.getAttribute('data-id');}),floor:document.querySelectorAll('#ocDesignFloor img').length,usual:document.documentElement.getAttribute('data-fids-floor-pref')})").then(JSON.parse);
  const noted = (part) => w.till(part + ' is missing', () => w.js(`boardDesign.notes().some(function(n){return n.part==='${part}'&&n.why==='missing';})`), 10000);
  w.design = { version: 3, document: design('fids', {}, [photo('left', 1, 'gone'), say('middle', 2, {})]) }; await noted('pic'); assert.deepEqual((await state()).shown, ['say'], 'the words alone');
  w.design = { version: 4, document: design('fids', {}, [photo('left', 1, 'gone'), box('left', 3, '#ffcc33')]) }; await w.till('no strip for a colour with nothing on it', async () => !(await state()).strip, 10000);
  PICS.gone = '#c8641e'; await w.till('the picture is there now', async () => (await state()).shown.includes('pic'), 10000); assert.deepEqual(await w.js('boardDesign.notes()'), []);
  // pictures at the bottom: none to be had is the bottom the airport has, and stays said when the board is laid again
  w.design = { version: 5, document: design('fids', { floor: 'pictures', floorPics: ['away'] }) }; await noted('floorPics');
  await w.js("applyAirportConfigToBoard('YQM')"); assert.deepEqual(await w.js('boardDesign.notes()'), [{ part: 'floorPics', why: 'missing' }]); assert.equal((await state()).usual, 'classic'); assert.equal((await state()).floor, 0);
  PICS.away = '#148c8c'; await w.till('the picture at the bottom', async () => (await state()).floor === 1, 10000);
  // a gate: no turn of the adverts for a picture that is not there, and its turn once it is
  w.design = { version: 6, document: design('gids', {}, [photo('card', 1, 'never'), box('card', 1, '#ffcc33')]) };
  await w.cdp.send('Page.navigate', { url: w.origin + '/gids.html?ap=YQM&gate=4&holiday=none&design=look' });
  await w.till('the gate', () => w.js("location.pathname==='/gids.html'&&document.readyState==='complete'&&!!document.querySelector('#gateView .g8-r1-gate')")); await noted('pic');
  const turns = () => w.js("_buildGateAdSlideList().filter(function(x){return x.type==='ocdesign';}).length");
  assert.equal(await turns(), 0); PICS.never = '#c8641e'; await w.till('the turn of the picture', async () => (await turns()) === 1, 10000);
  assert.deepEqual(w.errors, []);
});

// v24283 — A VIDEO AT THE BOTTOM OF THE FLIGHT LIST, ON ITS DAYS. The clip is
// made here by this Chrome (a canvas recorded as WebM, two seconds of one
// colour with a white edge left and right), never a file of the site.
async function makeClip(w, hex) {
  await w.cdp.send('Page.navigate', { url: w.origin + '/frame.html' });
  await w.till('a page to make the clip in', () => w.js("location.pathname==='/frame.html'&&document.readyState==='complete'"));
  const made = await w.js(`(async function(){var c=document.createElement('canvas');c.width=320;c.height=180;var g=c.getContext('2d'),paint=function(){g.fillStyle='${hex}';g.fillRect(0,0,320,180);g.fillStyle='#ffffff';g.fillRect(0,0,14,180);g.fillRect(306,0,14,180);};paint();
var r=new MediaRecorder(c.captureStream(10),{mimeType:'video/webm;codecs=vp8',videoBitsPerSecond:600000}),parts=[];r.ondataavailable=function(e){if(e.data.size)parts.push(e.data);};
var t=setInterval(paint,50);r.start(250);await new Promise(function(ok){setTimeout(ok,2500);});var end=new Promise(function(ok){r.onstop=ok;});r.stop();await end;clearInterval(t);
var a=new Uint8Array(await new Blob(parts).arrayBuffer()),s='';for(var i=0;i<a.length;i+=8192)s+=String.fromCharCode.apply(null,a.subarray(i,i+8192));return btoa(s);})()`);
  return Buffer.from(made, 'base64');
}
test('a video at the bottom of the flight list: whole and as high as its place, dim at the sides, one video, only on its days, else the bottom of the airport', { timeout: 400000 * PACE }, async (t) => {
  const w = await open(t); if (!w) return;
  // this computer is far from the airport: Tokyo, and the days are those of Moncton
  await w.cdp.send('Emulation.setTimezoneOverride', { timezoneId: 'Asia/Tokyo' });
  CLIPS.clip = await makeClip(w, '#c81e96');
  assert.ok(CLIPS.clip.length > 500, 'a clip was made: ' + CLIPS.clip.length + ' bytes');
  const extra = [{ id: 'clip', type: 'video', name: 'clip', url: R2 + 'clip.webm' }, { id: 'late', type: 'video', name: 'late', url: R2 + 'late.webm' }];
  LIBRARY.items.push(...extra);
  t.after(() => { LIBRARY.items.splice(LIBRARY.items.length - extra.length); delete CLIPS.clip; delete CLIPS.late; });
  let version = 0;
  const film = (changes) => ({ version: ++version, document: design('fids', { floor: 'video', ...changes }) });
  const state = (d) => w.js(`(function(d){var f=d.getElementById('ocDesignFloor'),v=f&&f.querySelector('video'),t=d.getElementById('fidsTable').getBoundingClientRect(),r=f&&f.getBoundingClientRect(),h=d.documentElement;
return JSON.stringify({videos:d.querySelectorAll('video').length,sides:f?[].map.call(f.querySelectorAll('canvas'),function(c){return [c.width,c.height];}):[],playing:!!v&&!v.paused&&v.readyState>=2,size:v?[v.videoWidth,v.videoHeight]:[],quiet:!!v&&v.muted&&v.loop&&v.playsInline&&v.autoplay,
pref:h.getAttribute('data-fids-floor-pref'),earth:h.getAttribute('data-fids-floor'),box:r&&{x:r.left,y:r.top,w:r.width,h:r.height},rows:t.bottom,notes:d.defaultView.boardDesign.notes()});})(${d || 'document'})`).then(JSON.parse);
  const go = async () => { await w.cdp.send('Page.navigate', { url: w.origin + '/fids.html?ap=YQM&holiday=none&design=look' }); await w.till('the board', () => w.js(`document.readyState==='complete'&&location.pathname==='/fids.html'&&/AC649/.test(document.getElementById('fidsTable').textContent)&&${READY.fids}`)); };
  const playing = (what) => w.till(what, async () => { const s = await state(); return s.playing && s.pref === 'video' && !s.earth && s; }, 30000);
  const usual = (what) => w.till(what, async () => { const s = await state(); return s.videos === 0 && s.pref === 'classic' && s; }, 20000);
  const lum = (c) => (c[0] * 3 + c[1] * 6 + c[2]) / 2550;

  // 13:20 on Dec 20 in Moncton, the first of its days (over the new year)
  w.design = film({ floorVideo: 'clip', floorWhen: { from: '12-20', to: '01-02' } });
  await go();
  let s = await playing('the video plays');
  assert.equal(s.videos, 1, 'one video on the page'); assert.deepEqual(s.size, [320, 180]);
  assert.equal(s.sides.length, 1); assert.ok(s.sides[0][0] <= 64 && s.sides[0][1] <= 64, 'the sides are a small canvas, not a second video: ' + s.sides[0]);
  assert.equal(s.quiet, true, 'muted, again and again, in the page, by itself');
  // (the video goes along with the rows at the next frame of the page: a slow computer
  // can be asked between the two)
  const above = (n) => !!n.box && n.box.y >= n.rows - 1 && n.box.h >= 60;
  s = await w.till('the rows stop above it', async () => { const n = await state(); return above(n) && n; }, 10000);
  const sized = { '1920x1080': s.box };
  // the picture: whole, as high as the place, in the middle; dim at the sides
  const p = w.keep('video-bottom', await w.still()), b = s.box, wide = b.h * 16 / 9, left = b.x + (b.w - wide) / 2, mid = b.y + b.h / 2;
  assert.ok(near(p.at(b.x + b.w / 2, mid), '#c81e96', 40), 'the middle: ' + hexOf(p.at(b.x + b.w / 2, mid)));
  for (const y of [b.y + 3, b.y + b.h - 3]) assert.ok(near(p.at(b.x + b.w / 2, y), '#c81e96', 40), 'its top and its foot are there: ' + hexOf(p.at(b.x + b.w / 2, y)));
  for (const x of [left + 5, left + wide - 5]) assert.ok(p.at(x, mid).every((v) => v > 185), 'the white edge of the video, not cut: ' + hexOf(p.at(x, mid)));
  for (const x of [left - 12, b.x + 30, left + wide + 12, b.x + b.w - 30]) {
    const c = p.at(x, b.y + b.h - 12);
    assert.ok(lum(c) < lum(p.at(b.x + b.w / 2, mid)) * 0.8 && c[0] > c[1], 'beside it, its own picture, dim: ' + hexOf(c) + ' at ' + Math.round(x));
  }
  // a page nobody looks at plays nothing
  const hide = (on) => w.js(`Object.defineProperty(document,'hidden',{configurable:true,get:function(){return ${on};}});document.dispatchEvent(new Event('visibilitychange'));1`);
  await hide(true); await w.till('paused while hidden', async () => (await w.js("document.querySelector('#ocDesignFloor video').paused")), 10000);
  await hide(false); await playing('and again when seen');
  // the place at 1680 x 1050
  await w.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1680, height: 1050, deviceScaleFactor: 1, mobile: false });
  sized['1680x1050'] = (await w.till('the place at 1680 x 1050', async () => { const n = await state(); return n.box && n.box.w === 1680 && n; })).box;
  await w.cdp.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  t.diagnostic('the place under the rows, 6 flights: ' + JSON.stringify(sized));

  // its days by the clock of the airport: from the 21st, not yet on the 20th at 23:59 in Moncton (the 21st in Tokyo)
  w.design = film({ floorVideo: 'clip', floorWhen: { from: '12-21', to: '12-26' } });
  await usual('outside its days: the bottom of the airport, and no video at all');
  await w.js('window.__ahead=' + (10 * 60 + 39) * 60000); await new Promise((r) => setTimeout(r, 3000));
  assert.equal((await state()).videos, 0, 'still the 20th at the airport');
  await w.js('window.__ahead=' + (10 * 60 + 41) * 60000); await playing('at midnight at the airport, its first day');
  await w.js('window.__ahead=' + ((6 * 24 + 10) * 60 + 41) * 60000); await usual('the day after its last');
  await w.js('window.__ahead=0');

  // a video that cannot be had: the bottom of the airport, said, and tried again later
  w.design = film({ floorVideo: 'nowhere' });
  await w.till('not in the library: said', async () => { const n = await state(); return n.videos === 0 && n.pref === 'classic' && n.notes.some((x) => x.part === 'floorVideo' && x.why === 'missing'); }, 20000);
  w.design = film({ floorVideo: 'late' });
  await w.till('in the library, its file not there: said', async () => { const n = await state(); return n.videos === 0 && n.pref === 'classic' && n.notes.some((x) => x.part === 'floorVideo' && x.why === 'missing'); }, 30000);
  CLIPS.late = CLIPS.clip; await w.js('window.__ahead=' + 6 * 60000);
  await playing('there now: it plays at the next try');
  await w.js('window.__ahead=0');
  w.design = null; await usual('no design: the usual bottom');

  // THE PREVIEW of the Studio plays it on any day, and says when it shows
  const st = await studio(w, 'fids');
  const a = await st.show(design('fids', { floor: 'video', floorVideo: 'clip', floorWhen: { from: '01-10', to: '01-20' } }));
  assert.equal(a.event, 'applied');
  await w.till('the preview plays it', async () => { const n = await state('f.contentDocument'); return n.playing && n.videos === 1; }, 30000);
  await w.till('and says it is not one of its days', async () => (await w.js("log.filter(function(m){return m.event==='applied';}).map(function(m){return m.notes;})")).some((n) => n.some((x) => x.part === 'floorWhen' && x.why === 'outside')), 10000);
  const part = (await st.parts()).box('bottom'); t.diagnostic('the place under the rows in the preview, its example flights: ' + JSON.stringify(part));
  if (process.env.PICS) w.keep('video-preview', await w.still(true));
  await st.show(null); await w.till('taken off: no video', async () => (await state('f.contentDocument')).videos === 0, 10000);
  assert.deepEqual(w.errors, []);
});

// ── REPAIRS OF THE BOARD ITSELF, seen on boards with no design at all ───────
test('the Earth comes back after the map and after the pictures, as often as it is asked for', { timeout: 160000 * PACE }, async (t) => {
  const w = await open(t); if (!w) return;
  const s = await studio(w, 'fids');
  // on the screen: the planet drawn, the floor said to be up, nothing see-through
  const up = "(function(){var l=document.getElementById('ocFloor');return !!l&&l.classList.contains('ready')&&!!l.querySelector(':scope > canvas')&&getComputedStyle(l).opacity==='1'&&document.documentElement.getAttribute('data-fids-floor')==='earth';})()";
  const gone = "(function(){var l=document.getElementById('ocFloor');return (!l||!l.classList.contains('ready'))&&!document.documentElement.hasAttribute('data-fids-floor');})()";
  const earth = async (what) => { await s.show(design('fids', { floor: 'earth' })); await w.till('the Earth ' + what, () => s.inside(up), 25000); };
  const instead = async (what, changes) => { await s.show(design('fids', changes)); await w.till(what, () => s.inside(gone), 15000); };
  await earth('the first time');
  await instead('the map', { floor: 'classic' }); await earth('after the map');
  await instead('the pictures', { floor: 'pictures', floorPics: ['orange'] }); await earth('after the pictures');
  await instead('the map again', { floor: 'classic' }); await earth('a third time');
  assert.deepEqual(w.errors, []);
});

test('the day and night schedule of an airport: light by day, dark by night, and light again, rows and lettering', { timeout: 120000 * PACE }, async (t) => {
  const w = await open(t); if (!w) return;
  t.after(() => { delete RECORD.theme; delete RECORD.dayNight; });
  const ROWS = `(function(){var r=[].filter.call(document.querySelectorAll('#fidsTable tbody tr'),function(x){return !/row-(?!click)[a-z]/.test(x.className.replace('fids-row-clickable',''));}).slice(0,2);return JSON.stringify({theme:document.body.getAttribute('data-fids-theme'),light:document.body.classList.contains('fids-light-board'),rows:r.map(function(x){var d=x.querySelector('td.td-dest');return getComputedStyle(x).backgroundColor+' '+getComputedStyle(d).color;}),name:(document.querySelector('#fidsTable td.td-airline img[src*="wordmark"]').src.match(/-(light|dark)\\./)||[])[1]});})()`;
  const load = async (rec) => {
    delete RECORD.theme; delete RECORD.dayNight; Object.assign(RECORD, rec);
    await w.js('window.__old=1').catch(() => 0); await w.cdp.send('Page.navigate', { url: w.origin + '/fids.html?ap=YQM&holiday=none' });
    await w.till('the board', () => w.js(`!window.__old&&document.readyState==='complete'&&/AC649/.test(document.getElementById('fidsTable').textContent)&&${READY.fids}`)); await w.js('localStorage.clear()');
    await w.still(); return JSON.parse(await w.js(ROWS));
  };
  // what each of the two looks is on a board that never changes
  const teal = await load({ theme: 'tus-teal' }), mist = await load({ theme: 'mist' });
  assert.deepEqual([teal.light, teal.name, mist.light, mist.name], [false, 'light', true, 'dark'], JSON.stringify([teal, mist])); assert.notDeepEqual(teal.rows, mist.rows);
  // 13:20 in Moncton: mist. At 13:40 the schedule turns to teal, at 14:20 back to mist
  assert.deepEqual(await load({ theme: 'mist', dayNight: { enabled: true, day: 'mist', night: 'tus-teal', dayStart: '14:20', nightStart: '13:40' } }), mist, 'by day');
  for (const [what, minutes, look] of [['by night', 25, teal], ['the next day', 65, mist], ['the next night', 25, teal], ['and day again', 0, mist]]) {
    await w.js('window.__ahead=' + minutes * 60000); let now = null;
    await w.till(what + ' the rows and the names are those of the look', async () => { now = JSON.parse(await w.js(ROWS)); return JSON.stringify(now) === JSON.stringify(look); }, 8000).catch(() => assert.deepEqual(now, look, what));
  }
  assert.deepEqual(w.errors, []);
});

test('an upright belt sign: the weather stays in its card and no column name runs into the next, in every pair tried', { timeout: 160000 * PACE }, async (t) => {
  const w = await open(t); if (!w) return;
  const usual = RECORD.langs, flights = FEED.flights;
  t.after(() => { RECORD.langs = usual; FEED.flights = flights; delete WX.apparent_temperature; });
  WX.apparent_temperature = -18; FEED.flights = [['AC', 651, 'YYZ', -8, '4', 'On Time'], ['PD', 2298, 'YTZ', 25, '3', 'On Time']].map(FEED.row).concat(flights);
  await w.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1080, height: 1920, deviceScaleFactor: 1, mobile: false });
  // the longest words of the weather, and how far anything in the card is past it
  const LOOK = `(function(){var b=document.querySelector('#baggageView .b5'),ink=function(e){var r=document.createRange();r.selectNodeContents(e);return r.getBoundingClientRect();},c=b.querySelector('.b5-clockwx').getBoundingClientRect(),past=-999;
    [].forEach.call(b.querySelectorAll('.b5-clock,.b5-date,.b5-deg,.b5-wxc,.b5-feels'),function(e){var r=ink(e);past=Math.max(past,c.left-r.left,r.right-c.right,c.top-r.top,r.bottom-c.bottom);});
    var h=[].slice.call(b.querySelectorAll('.b5-cols .b5-h')),gaps=h.slice(1).map(function(e,i){return Math.round(ink(e).left-ink(h[i]).right);});
    return {past:Math.round(past),gaps:gaps,words:b.querySelector('.b5-wxc').textContent,small:Math.min.apply(0,[].map.call(b.querySelectorAll('.b5-wxc,.b5-feels,.b5-h'),function(e){return parseFloat(getComputedStyle(e).fontSize);})),dots:[].map.call(b.querySelectorAll('.b5-h-main > .b5-dot'),function(d){var a=ink(d.previousElementSibling),n=ink(d.nextElementSibling.querySelector('.fx-unit'));return [d.getClientRects().length>0,n.top<(a.top+a.bottom)/2];})};})()`;
  for (const pair of ['en,fr', 'de,pt', 'en,de']) {
    RECORD.langs = pair.split(',');
    await w.js('window.__old=1').catch(() => 0); await w.cdp.send('Page.navigate', { url: w.origin + '/bids.html?ap=YQM&holiday=none&langs=' + pair });
    await w.till('the belt in ' + pair, () => w.js("!window.__old&&document.readyState==='complete'&&document.fonts.status==='loaded'&&!!document.querySelector('#baggageView .b5-port .b5-row')&&!!document.querySelector('.b5-feels')"));
    await w.js('localStorage.clear()');
    const codes = await w.js(`Object.keys(TIO_KEY).sort(function(a,b){var n=function(c){return Math.max.apply(0,langs.map(function(l){return (BoardStrings.bs(TIO_KEY[c],l)||'').length;}));};return n(b)-n(a);}).slice(0,10)`);
    for (const code of codes) {
      await w.js(`TOMORROW_WX.YQM.current.code=${+code};dedicatedRenderKey='';renderDedicatedScreen();1`); let o = null;
      await w.till('fitted', async () => { o = await w.js(LOOK); return o.past <= -8 && Math.min(...o.gaps) >= 10; }, 3000).catch(() => assert.fail(pair + ' ' + JSON.stringify(o)));
      assert.ok(o.small >= 14, pair + ' is read from afar: ' + JSON.stringify(o));
    }
    // [is the dot drawn, are the pairs on its two sides on one line]: a dot between them, none beside the break
    // the words are fitted a moment after they are drawn: it is asked until it stands, then held to the same rule
    let dots = [];
    const twoLines = pair === 'en,fr' ? 0 : 1, stands = () => dots.length === 2 && dots.every(([drawn, oneLine]) => drawn === oneLine) && dots.filter(([, oneLine]) => !oneLine).length === twoLines;
    await w.till('the dots', async () => { ({ dots } = await w.js(LOOK)); return stands(); }, 3000).catch(() => assert.fail(pair + ' ' + JSON.stringify(dots)));
    if (process.env.PICS) w.keep('belt-' + pair, await w.grab());
  }
  assert.deepEqual(w.errors, []);
});

test('an upright flight list: the aeroplane is on the screen, every status ends on one line, and no bar is left at the end of the date', { timeout: 160000 * PACE }, async (t) => {
  const w = await open(t); if (!w) return;
  const usual = RECORD.langs; t.after(() => { RECORD.langs = usual; });
  await w.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1080, height: 1920, deviceScaleFactor: 1, mobile: false });
  // the words alone: a range over an element counts the padding inside it
  const LOOK = `(function(){var ink=function(e){var k=document.createTreeWalker(e,4),n,o={left:1e9,right:-1e9};while((n=k.nextNode())){var r=document.createRange();r.selectNodeContents(n);[].forEach.call(r.getClientRects(),function(b){if(b.width>0){o.left=Math.min(o.left,b.left);o.right=Math.max(o.right,b.right);}});}return o;},i=document.getElementById('fidsBoardIcon').getBoundingClientRect(),
    words=[].map.call(document.querySelectorAll('#hdrBoard > *'),ink),ends=[].map.call(document.querySelectorAll('#fidsTable tbody td.td-status'),function(e){return Math.round(ink(e).right);}),
    d=document.querySelector('.fids-banner-time-block .fids-banner-date'),u=[].map.call(d.querySelectorAll('.fx-unit'),function(e){return e.getBoundingClientRect();}),s=d.querySelector('.fx-brk');
    return {icon:i.left,clock:Math.round(ink(document.getElementById('clock')).right),date:Math.round(ink(d).right),gap:Math.min.apply(0,words.map(function(b){return b.left;}))-i.right,right:Math.max.apply(0,words.map(function(b){return b.right;})),ends:ends,head:Math.round(ink(document.querySelector('#fidsTable th.col-status')).right),twoLines:u.length>1&&u[1].top>u[0].bottom-4,bar:!!s&&s.getClientRects().length>0};})()`;
  for (const pair of ['en', 'en,fr', 'de,pt', 'ar,en']) {
    RECORD.langs = pair.split(',');
    await w.js('window.__old=1').catch(() => 0); await w.cdp.send('Page.navigate', { url: w.origin + '/fids.html?ap=YQM&holiday=none&langs=' + pair });
    await w.till('the list in ' + pair, () => w.js("!window.__old&&document.readyState==='complete'&&document.fonts.status==='loaded'&&" + READY.fids));
    await w.still();
    // the clock ticks: what it writes must not undo what the fitter settled
    await w.js('tick();tick();1');
    const o = await w.js(LOOK), say = pair + ' ' + JSON.stringify(o);
    assert.ok(o.icon >= 12 && o.gap >= 8 && o.right <= 400, say);
    assert.ok(o.ends.length > 3 && o.ends.every((x) => x === o.ends[0]) && Math.abs(o.ends[0] - o.head) <= 5, say);
    assert.ok([o.clock, o.date].every((x) => x >= 1062 && x <= 1070), say);
    if (pair.includes(',')) assert.equal(o.bar, !o.twoLines, say);
    if (pair === 'en,fr') assert.ok(o.twoLines, say);
    if (process.env.PICS) w.keep('upright-' + pair, await w.grab());
    await w.js('localStorage.clear()');
  }
  // the air traffic page has a band of its own, with the same clock
  RECORD.langs = ['en', 'fr'];
  await w.cdp.send('Page.navigate', { url: w.origin + '/traffic.html?ap=YQM&holiday=none' });
  const ENDS = `(function(){var t=document.querySelector('.trf-banner .fids-banner-time'),d=document.querySelector('.trf-banner .fids-banner-date');if(!t||!d||!/\\d/.test(d.textContent)||document.fonts.status!=='loaded')return null;return [t,d].map(function(e){var g=document.createRange();g.selectNodeContents(e);return Math.round(g.getBoundingClientRect().right);});})()`;
  let ends = null;
  await w.till('the clock and the date of the air traffic page at the right margin', async () => { ends = await w.js(ENDS); return ends && ends.every((x) => x >= 1062 && x <= 1070); }, 20000).catch(() => assert.fail('they end at ' + ends));
  assert.deepEqual(w.errors, []);
});

test('the weather icons of the belt sign have an edge on the white card of the day, and none on the dark one', () => {
  const css = fs.readFileSync(path.join(ROOT, 'css', 'baggage-display.css'), 'utf8');
  assert.match(css, /#baggageView \.b5 \.b5-wxi > \.b5-wxi-d img \{ filter: drop-shadow\(0 0 1px rgba\(22, 58, 104, \.75\)\)/);
  assert.doesNotMatch(css, /b5-wxi-n[^{}]*\{[^}]*drop-shadow/);
});

// ── THE PREVIEW ────────────────────────────────────────────────────────────
// what a board asks about a flight, an aircraft or a position
const LOOKUP = /^\w+ \/(flights|proxy|adsb|fararr|acinfo|opinfo|oskypos|oskywant|fltrack|aircrafts|yqm|wxmap)\b/;
test('the preview: ten past ten with flights to match, nothing looked up, and the two languages alike', { timeout: 200000 * PACE }, async (t) => {
  const w = await open(t); if (!w) return;
  // the list: one gone, one at its final call, one boarding, then the rest of the day
  let s = await studio(w, 'fids');
  const read = () => s.inside("JSON.stringify([].map.call(document.querySelectorAll('#fidsTable tbody tr'),function(r){return [r.querySelector('td.td-time').textContent.replace(/\\s+/g,' ').trim(),(r.querySelector('td.td-status')||{}).textContent.trim()];}))").then(JSON.parse);
  const ten = (rows, where) => {
    assert.deepEqual(rows.slice(0, 3), [['9:55 AM', 'Departed'], ['10:20 AM', 'Final call'], ['10:35 AM', 'Boarding']], where + ' ' + JSON.stringify(rows.slice(0, 5)));
    const at = (x) => { const m = /(\d+):(\d+) ([AP])M/.exec(x); return (m[1] % 12 + (m[3] === 'P' ? 12 : 0)) * 60 + +m[2]; };
    assert.deepEqual(rows[3], ['10:50 AM', 'Delayed'], where);
    for (const [time, status] of rows.slice(4, 12)) { assert.equal(status, 'On time', where + ' ' + time); assert.ok(at(time) >= 670, where + ' ' + time); assert.doesNotMatch(status, /Departed|Boarding|Final call/, where + ' ' + time + ' ' + status); }
    assert.ok(rows.length > 8, where);
  };
  ten(await read(), 'Moncton'); assert.match(await s.inside("document.querySelector('.fids-banner-time').textContent"), /10:10/);
  // the hours pass while a design is being made, and the flights are laid again
  await w.js('f.contentWindow.__ahead=9*3600000'); await s.inside('loadDemo();1'); ten(await read(), 'nine hours on');
  // the words that are added: the second language as heavy as the first
  await s.show(design('fids', { langs: ['en', 'fr'] }, [say('left', 2, {}), hour('right', 1, { showDate: true })]));
  const heavy = await s.inside("JSON.stringify([].map.call(document.querySelectorAll('.oc-d-words [lang]'),function(e){return [e.lang,getComputedStyle(e).fontWeight];}))").then(JSON.parse);
  assert.deepEqual(heavy.map((x) => x[0]), ['en', 'fr']); assert.equal(heavy[0][1], heavy[1][1], 'one weight for the two languages: ' + JSON.stringify(heavy));
  // the belt: what has landed is before ten past ten, what is on its way is after it
  s = await studio(w, 'bids');
  const belt = JSON.parse(await s.inside("JSON.stringify([].map.call(document.querySelectorAll('#baggageView .b5-row'),function(r){return [r.querySelector('.b5-tm').textContent.trim(),r.querySelector('.b5-st').textContent.trim()];}))"));
  assert.ok(belt.length > 1 && belt.every(([time]) => /^(9|10|11):\d\d ?am$/i.test(time)), JSON.stringify(belt));
  // another airport, five hours behind, at the hour of its own place
  await w.js("log.length=0;f.src='/fids.html?ap=YYZ&studio=1&holiday=none'"); await w.till('Toronto', () => w.js("log.some(function(m){return m.event==='ready'&&m.airport==='YYZ';})"));
  s = { inside: s.inside }; await w.till('its flights', async () => (await read()).length > 3); ten(await read(), 'Toronto');
  assert.deepEqual(w.asked.filter((x) => LOOKUP.test(x)), [], 'nothing is looked up'); assert.deepEqual(w.errors, []);
});

test('the preview of a gate: a still picture stands where the map is until its streets are there, and nothing is looked up', { timeout: 120000 * PACE }, async (t) => {
  const w = await open(t); if (!w) return;
  const s = await studio(w, 'gids', '&gate=4&scene=ad');
  assert.match(await s.inside("document.querySelector('#gateView').textContent"), /11:10 ?am/i, 'the flight of the gate is of this morning');
  // the picture: over the whole box, the ground in it, the line and the two places
  const look = `(function(){var c=document.getElementById('ocDesignMap'),b=document.getElementById('gateMapBox');if(!c||c.getAttribute('data-ready')!=='1')return null;var a=c.getBoundingClientRect(),d=b.getBoundingClientRect(),x=c.getContext('2d').getImageData(0,0,c.width,c.height).data,n={},black=0,i,k,white=0;for(i=0;i<x.length;i+=4){k=(x[i]>>3)+','+(x[i+1]>>3)+','+(x[i+2]>>3);n[k]=1;if(x[i]+x[i+1]+x[i+2]<12)black++;if(x[i]>250&&x[i+1]>250&&x[i+2]>250)white++;}return {off:Math.max(Math.abs(a.left-d.left),Math.abs(a.top-d.top),Math.abs(a.width-d.width),Math.abs(a.height-d.height)),colours:Object.keys(n).length,black:black/(x.length/4),white:white};})()`;
  const pic = await w.till('the still picture', () => s.inside(look), 15000);
  assert.ok(pic.off <= 1, 'it covers the box: ' + JSON.stringify(pic)); assert.ok(pic.colours > 200 && pic.black < 0.2 && pic.white > 200, 'the ground, the line and the names: ' + JSON.stringify(pic));
  // the board draws its gate again: the picture is still there; the streets come in: it goes; they are lost: it is back
  // (at once, and already drawn: a black box is not seen for a moment)
  const again = await s.inside("(function(){var was=document.getElementById('ocDesignMap'),box=document.getElementById('gateMapBox');window._lastGateKey='';dedicatedRenderKey='';renderDedicatedScreen();return Promise.resolve().then(function(){var now=document.getElementById('ocDesignMap'),b=document.getElementById('gateMapBox');return {other:b!==box,same:now===was,there:!!now&&now.parentNode===b.parentNode,ready:!!now&&now.getAttribute('data-ready')};});})()");
  assert.deepEqual(again, { other: true, same: true, there: true, ready: '1' });
  await w.till('after the gate is drawn again', () => s.inside("!!document.getElementById('ocDesignMap')&&document.getElementById('ocDesignMap').parentNode===document.getElementById('gateMapBox').parentNode"), 8000);
  await s.inside("(function(){var b=document.getElementById('gateMapBox');for(var i=0;i<4;i++){var m=document.createElement('img');m.className='leaflet-tile'+(i<2?' leaflet-tile-loaded':'');m.alt='';b.appendChild(m);}})()"); await w.till('the streets', () => s.inside("!document.getElementById('ocDesignMap')"), 5000);
  await s.inside("[].forEach.call(document.querySelectorAll('#gateMapBox .leaflet-tile'),function(e){e.remove();});1"); await w.till('back', () => s.inside("!!document.getElementById('ocDesignMap')"), 5000);
  // nothing goes out for a flight, an aircraft or a position, even when the board asks
  const said = await s.inside("Promise.all(['/flights/number/AC1960/2026-12-20?withLocation=true','/adsb?x=1','/oskypos?a=1','/fltrack/1','/acinfo?f=AC1960'].map(function(p){return fetch('https://fids-proxy.n-leblanc1984.workers.dev'+p).then(function(r){return r.status;});}).concat([fetch('https://fids-proxy.n-leblanc1984.workers.dev/api/screens/HALL',{method:'PUT',body:'{}'}).then(function(r){return r.status;}),fetch('/logos/none.json').then(function(r){return r.status;})])).then(function(r){return r.join();})");
  assert.equal(said, '404,404,404,404,404,404,404'); assert.deepEqual(w.asked.filter((x) => LOOKUP.test(x) || /^(PUT|POST|DELETE)/.test(x)), []);
  assert.ok(w.asked.includes('GET /api/airport-config/YQM'), 'the settings of the airport are still read'); assert.deepEqual(w.errors, []);
});

test('the preview of a gate with no map to be had, no streets and no ground: the box is made, never black', { timeout: 120000 * PACE }, async (t) => {
  const w = await open(t); if (!w) return;
  await w.cdp.send('Network.enable'); await w.cdp.send('Network.setBlockedURLs', { urls: ['*/earth/v1/*', '*/tiles/*'] });
  const s = await studio(w, 'gids', '&gate=4&scene=ad');
  const now = await w.till('the picture', () => s.inside(`(function(){var c=document.getElementById('ocDesignMap');if(!c||c.getAttribute('data-ready')!=='1')return null;var x=c.getContext('2d').getImageData(0,0,c.width,c.height).data,black=0,white=0,blue=0,i;for(i=0;i<x.length;i+=4){if(x[i]+x[i+1]+x[i+2]<40)black++;if(x[i]>250&&x[i+1]>250&&x[i+2]>250)white++;if(x[i]===18&&x[i+1]===48&&x[i+2]===74)blue++;}return {black:black/(x.length/4),blue:blue/(x.length/4),white:white};})()`), 15000);
  await s.inside("(function(){var s=document.createElement('style');s.textContent='.v2-rc-shelf,.v2-rc-shelf *{visibility:visible !important}';document.head.appendChild(s);})();1"); w.keep('gids-no-map', await w.grab());
  assert.ok(now.black < .05 && now.blue > .6 && now.white > 200, 'a ground of one colour, the line and the two places: ' + JSON.stringify(now));
  assert.deepEqual(w.errors, []);
});

// ── THE EXAMPLE FLIGHTS ────────────────────────────────────────────────────
// (js/studio-examples.js; what they are made of is in tests/studio-examples.test.js)
const Examples = require('../fids-current/js/studio-examples.js');
const squeeze = (v) => String(v || '').replace(/\s+/g, ' ').trim();
// every address the page asks, from the first on: 'GET /js/x.js' for the files
// of the site, 'GET host/path' for another host
async function listen(w) {
  const out = [];
  w.cdp.on((m) => { if (m.method !== 'Network.requestWillBeSent') return; const u = new URL(m.params.request.url); if (!/^https?:$/.test(u.protocol)) return; out.push(m.params.request.method + ' ' + (u.origin === w.origin ? '' : u.hostname) + u.pathname); });
  await w.cdp.send('Network.enable');
  return out;
}
// all a preview may ask, by its exact address: the files of the site, the
// settings of the airport, the pictures. The weather and the flights are made in
// the page. Anything else fails here, so nothing new is asked unseen.
const PREVIEW_ASKS = [
  /^GET \/(js|css|fonts|logos|textures|aircraft|img|images|media|ads|earth|data\/(gates|taxi)|tiles\/osm)\/[^?]*\.(js|css|svg|png|webp|jpe?g|gif|avif|woff2?|mp4|json)$/,
  /^GET \/data\/(ad-city-videos|airline-colors)\.js$/, /^GET \/mapcdn\/leaflet(-arc)?\.js$/, /^GET cdnjs\.cloudflare\.com\/ajax\/libs\/qrcodejs\/1\.0\.0\/qrcode\.min\.js$/,
  /^GET \/(frame|menu|fids|gids|bids)\.html$/, /^GET \/favicon\.ico$/, /^GET \/logoimg$/, /^GET \/wxsun$/,
  /^GET fids-proxy\.n-leblanc1984\.workers\.dev\/api\/(airport-config\/[A-Z]{3}|airline-override\/[A-Z]{3}|media-library|media-assignments|dry-dock)$/,
  /^GET (fonts\.googleapis\.com\/css2|images\.unsplash\.com\/photo-[\w-]+|api\.openverse\.org\/v1\/images\/)$/
];
async function preview(w, family, ap, extra) {
  await w.cdp.send('Page.navigate', { url: w.origin + '/frame.html' });
  await w.till('the page of the Studio', () => w.js('typeof send==="function"&&location.pathname==="/frame.html"'));
  await w.js(`localStorage.clear();log.length=0;f.src='/${family}.html?ap=${ap}&studio=1&holiday=none${extra || ''}'`);
  await w.till(ap + ' ready', () => w.js("log.some(function(m){return m.event==='ready';})"));
  return (e) => w.js(`f.contentWindow.eval(${asCode(e)})`);
}
test('the examples of a preview are the flights of its airport, every row with its weather, and every address it asks is known', { timeout: 150000 * PACE }, async (t) => {
  const w = await open(t); if (!w) return;
  const asked = await listen(w);
  const LIST = "JSON.stringify([].map.call(document.querySelectorAll('#fidsTable tbody tr'),function(r){var c=function(k){return (r.querySelector('td.td-'+k)||{}).textContent||'';};return [r.textContent,c('wx'),c('gate'),c('status')];}))";
  const shown = {};
  for (const ap of ['YQM', 'YHZ', 'NBO']) {
    const inside = await preview(w, 'fids', ap), want = Examples.of(ap).dep;
    // (no row waits for its turn: all of the weather is there with the flights)
    const rows = await w.till(ap + ' with its weather', async () => { const r = JSON.parse(await inside(LIST)).map((x) => x.map(squeeze)); return r.length > 4 && r.every((x) => /^.*-?\d+°/.test(x[1])) && r; }, 5000);
    shown[ap] = rows;
    const fit = want.slice(0, rows.length);
    assert.ok(rows.length >= Math.min(want.length, 10), ap + ' shows ' + rows.length);
    rows.forEach((r, i) => { const f = fit[i]; assert.ok(r[0].includes(f.flight) || r[0].includes(f.number), ap + ' row ' + i + ' is ' + f.flight + ': ' + r[0]); assert.equal(r[2], f.gate, ap + ' ' + f.flight); });
    assert.equal(await inside('window._fidsBoardIsDemo===true&&LIVE_MODE===false'), true);
    w.keep('example-list-' + ap, await w.still(true));
  }
  assert.doesNotMatch(shown.YQM.map((r) => r[0]).join('\n'), /\b(UA|AF|DL|LH|EK)\d/, 'no airline that does not fly from Moncton');
  // the gate: whichever gate the Studio names first, the flight of the first airline at the gate it leaves from
  // (the column of the aircraft, which the pictures of this file leave out, is read here)
  let inside = await preview(w, 'gids', 'YQM', '&gate=1');
  await inside("(function(){var s=document.createElement('style');s.textContent='.v2-rc-shelf,.v2-rc-shelf *{visibility:visible !important}';document.head.appendChild(s);})();1");
  const GATE = "(function(){var g=document.getElementById('gateView');return g.innerText;})()";
  const seen = await w.till('the gate', async () => { const x = squeeze(await inside(GATE)); return /AC647/.test(x) && /AC644/.test(x) && x; }, 15000).catch(async () => assert.fail('the gate says: ' + squeeze(await inside(GATE))));
  assert.match(seen, /Gate 4\b/); assert.match(seen, /Toronto/); assert.match(seen, /10:40 ?am/i); assert.match(seen, /11:10 ?am/i); assert.match(seen, /12:00 ?pm/i, 'the hour it arrives, at the place');
  assert.doesNotMatch(seen, /pending|unavailable|to be confirmed|—|–:/i, 'nothing waits for a detail');
  assert.match(seen, /Airbus A320/);
  await w.till('the picture of its aircraft', () => inside("[].some.call(document.querySelectorAll('#gateView img'),function(i){return /\\/aircraft\\/AC\\/320\\.png/.test(i.src)&&i.complete&&i.naturalWidth>0;})"));
  w.keep('example-gate-YQM', await w.grab());
  // the belt: the arrivals of the same list
  inside = await preview(w, 'bids', 'YQM');
  const belt = await w.till('the belt', async () => { const r = JSON.parse(await inside("JSON.stringify([].map.call(document.querySelectorAll('#baggageView .b5-row'),function(r){return [r.textContent,r.querySelector('.b5-tm').textContent,r.querySelector('.b5-st').textContent];}))")).map((x) => x.map(squeeze)); return r.length > 3 && r; });
  const arr = Examples.of('YQM').arr;
  belt.forEach((r, i) => { assert.ok(r[0].includes(arr[i].flight), r[0]); assert.match(r[0], new RegExp(arr[i].belt + '$')); assert.equal(r[1], arr[i].time.replace(/^0/, '') + 'am'); });
  assert.deepEqual(belt.slice(0, 5).map((r) => r[2]), ['Arrived', 'Landed', 'On time', 'Delayed', 'On time']);
  // every address, of all five previews: no flight, no position, no aircraft, nobody's weather
  const all = [...new Set(asked)].sort();
  assert.ok(all.includes('GET /js/studio-examples.js') && all.includes('GET fids-proxy.n-leblanc1984.workers.dev/api/airport-config/YQM'), 'the list is the list: ' + all.length);
  assert.deepEqual(all.filter((x) => !PREVIEW_ASKS.some((r) => r.test(x))), [], 'an address nobody has looked at');
  assert.deepEqual(all.filter((x) => LOOKUP.test(x.replace(/^GET [\w.-]+\.[a-z]+\//, 'GET /')) || /wxcurrent|wxdaily/.test(x)), []);
  assert.deepEqual(w.errors, []);
});

test('a TV never shows an example: the file is not asked for, with a design or without, and its own flights are what it shows', { timeout: 120000 * PACE }, async (t) => {
  const w = await open(t); if (!w) return;
  const asked = await listen(w);
  w.design = { version: 1, document: design('fids', { theme: 'mist' }) };
  const only = all_examples('YQM').filter((x) => !FEED.flights.some((f) => f.flightId === x));
  assert.ok(only.includes('AC647') && only.includes('TS626'));
  for (const [page, q, ready] of [['fids', '', READY.fids], ['fids', '&design=look', "document.body.getAttribute('data-fids-theme')==='mist'&&" + READY.fids], ['fids', '&studio=0', READY.fids], ['gids', '&gate=4', READY.gids], ['bids', '', "!!document.getElementById('baggageView')&&document.getElementById('baggageView').textContent.trim()"]]) {
    const where = page + q;
    await w.cdp.send('Page.navigate', { url: w.origin + '/' + page + '.html?ap=YQM&holiday=none' + q });
    await w.till(where, () => w.js(`location.pathname==='/${page}.html'&&location.search.indexOf(${JSON.stringify(q || 'holiday')})!==-1&&document.readyState==='complete'&&!!(${ready})`));
    const said = squeeze(await w.js('document.body.textContent'));
    if (page !== 'bids') assert.match(said, /AC649/, where + ': the flights of the feed');
    for (const x of only) assert.ok(!said.includes(x), where + ' shows the example ' + x);
    assert.equal(await w.js("typeof window.OrionStudioExamples==='undefined'&&window.boardDesign.studio===false"), true, where);
  }
  assert.deepEqual(asked.filter((x) => /studio-examples/.test(x)), []);
  assert.ok(asked.some((x) => /board-design\.js/.test(x)), 'and the list is the list'); assert.deepEqual(w.errors, []);
});
function all_examples(ap) { const o = Examples.of(ap); return [...new Set([...o.dep, ...o.arr].map((f) => f.flight))]; }

test('Esc, undo and redo pressed while the picture has the focus reach the Studio, and no other key does', { timeout: 90000 * PACE }, async (t) => {
  const w = await open(t); if (!w) return;
  const s = await studio(w, 'fids'); await w.js('f.focus();log.length=0');
  const press = async (key, modifiers, more) => { const v = { Escape: 27 }[key] || key.toUpperCase().charCodeAt(0); for (const type of ['rawKeyDown', 'keyUp']) await w.cdp.send('Input.dispatchKeyEvent', { type, key, code: key.length === 1 ? 'Key' + key.toUpperCase() : key, windowsVirtualKeyCode: v, modifiers: modifiers || 0, ...more }); };
  const ALT = 1, CTRL = 2, META = 4, SHIFT = 8;
  await s.inside("window.__heard=0;document.addEventListener('keydown',function(){window.__heard++;});1");
  for (const [k, m, more] of [['Escape', 0], ['Escape', 0, { autoRepeat: true }], ['z', META], ['Z', META | SHIFT], ['z', CTRL], ['Z', CTRL | SHIFT], ['y', CTRL], ['z', 0], ['a', META], ['y', 0], ['z', CTRL | ALT], ['b', 0]]) await press(k, m, more);
  await w.till('the last of them', () => w.js("log.filter(function(m){return m.event==='key';}).length>=6"), 5000);
  assert.deepEqual(await w.js("log.filter(function(m){return m.event==='key';})"), ['Escape', 'undo', 'redo', 'undo', 'redo', 'redo'].map((key) => ({ type: 'oc-board-design', v: 1, event: 'key', key })));
  assert.equal(await s.inside('window.__heard'), 0, 'no key reaches the board'); assert.equal(differ(s.home, await w.still(true)), 0);
  // a board on a TV says nothing to a page around it
  await w.js("log.length=0;f.src='/fids.html?ap=YQM&holiday=none'"); await w.till('a board', () => w.js(`f.contentWindow.location.search.indexOf('studio')<0&&f.contentDocument.readyState==='complete'`)); await w.js('f.focus()'); await press('Escape');
  await w.still(true); assert.equal(await w.js("log.filter(function(m){return m&&m.type==='oc-board-design';}).length"), 0);
  assert.deepEqual(w.errors, []);
});
