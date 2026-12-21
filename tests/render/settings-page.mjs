// The settings page in a real browser, for tests that must see it drawn: the
// files of settings-site/public by the page's own address and under its own
// rules (_headers), over the real server code and a store in memory. Every
// request is stopped here: the page, the server, our logos and the pictures of
// the airlines are answered from this checkout, and anything else is refused
// and listed (refused). Chrome is driven over a pipe, so it opens no port.
// `board` opens a departures board beside it, with the record the same server
// hands out and the flights of board-flights.mjs: what is saved on the page is
// what that board reads.
import fs from 'node:fs';
// A value goes into page code only as plain text this checks (letters,
// digits and a few marks, never a quote or a slash), not through
// JSON.stringify: nothing the test is handed is spliced into code unchecked.
export const lit = (s) => {
  s = String(s);
  if (!/^[\w#.,%() -]*$/.test(s)) throw new Error('not plain text for page code: ' + s);
  return "'" + s + "'";
};
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { flights, clockAt } from './board-flights.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const PUBLIC = path.join(ROOT, 'settings-site', 'public'), BOARD = path.join(ROOT, 'fids-current');
const read = (...p) => fs.readFileSync(path.join(...p));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.json': 'application/json' };
const PAGE = read(PUBLIC, 'settings.js').toString();
const at = (name) => new RegExp('var ' + name + " = '(https://[^']+)'").exec(PAGE)[1];
const API = at('API'), PICTURES = at('PICTURES'), BOARDS = at('BOARDS'), SITE = 'https://settings.orionconnected.com';
const POLICY = /Content-Security-Policy: (.+)/.exec(read(PUBLIC, '_headers').toString())[1];
// logos of our own, by the address they would have in the store
const LOGOS = { [PICTURES + 'media-library/syd.svg']: 'mark-YSSY-colour.svg', [PICTURES + 'media-library/yqm.svg']: 'mark-CYQM-colour.svg' };

export const CHROME = [process.env.CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((f) => f && fs.existsSync(f));
export const logo = (name) => ({ url: PICTURES + 'media-library/' + name + '.svg', library_id: name });

async function server(airports) {
  const { default: worker } = await import(path.join(ROOT, 'workers', 'fids-proxy.js'));
  const kv = () => { const m = new Map(); return { m,
    async get(k, o) { if (!m.has(k)) return null; const v = m.get(k); return o === 'json' || (o && o.type === 'json') ? JSON.parse(v) : v; },
    async put(k, v) { m.set(k, String(v)); }, async delete(k) { m.delete(k); },
    async list(o) { const p = (o && o.prefix) || ''; return { keys: [...m.keys()].filter((k) => k.startsWith(p)).map((name) => ({ name })), list_complete: true }; } }; };
  const env = { FIDS_USERS: kv(), FIDS_LIVE_FLIGHTS: kv(), CITY_BG_CACHE: kv(), JWT_SECRET: crypto.randomBytes(24).toString('hex') };
  const password = crypto.randomBytes(9).toString('hex'), salt = crypto.randomBytes(16), hash = crypto.pbkdf2Sync(password, salt, 1000, 32, 'sha256');
  env.FIDS_USERS.m.set('user:staff', JSON.stringify({ password: { alg: 'pbkdf2-sha256', salt: salt.toString('base64'), iterations: 1000, hash: hash.toString('base64') }, role: 'admin', displayName: 'Staff', createdAt: '2026-01-01T00:00:00.000Z' }));
  for (const [code, record] of Object.entries(airports)) env.FIDS_USERS.m.set('airport:' + code, JSON.stringify(record));
  return { password, kept: (code) => JSON.parse(env.FIDS_USERS.m.get('airport:' + code) || '{}'),
    put: (code, record) => env.FIDS_USERS.m.set('airport:' + code, JSON.stringify(record)),
    ask: (url, o) => worker.fetch(new Request(url, o), env, { waitUntil() {}, passThroughOnException() {} }) };
}

/** The page of one airport, signed in, on Look. `close` ends the browser.
 *  `drawn`: more logos, as SVG text by their name (logo(name) is the record). */
export async function open({ airports, airport = 'SYD', language = 'en', width = 1440, height = 900, scale = 1, dark = false, alarm = 300, drawn = {} }) {
  const logoFile = (url) => { const f = LOGOS[url], own = /media-library\/([a-z-]+)\.svg$/.exec(url || ''); return f ? read(BOARD, 'logos', 'airports', f) : (own && drawn[own[1]]) || null; };
  const api = await server(airports);
  const prof = fs.mkdtempSync(path.join(process.env.PROFILE_DIR || process.env.RUNNER_TEMP || os.tmpdir(), 'prof-settings-'));
  const args = ['--headless=new', '--use-mock-keychain', '--password-store=basic', '--disable-gpu', '--hide-scrollbars', '--mute-audio', '--no-first-run', '--no-default-browser-check',
    '--host-resolver-rules=MAP * ~NOTFOUND', '--user-data-dir=' + prof, '--remote-debugging-pipe', 'about:blank'];
  if (process.env.CI) args.unshift('--no-sandbox', '--disable-dev-shm-usage');
  // an alarm ends the browser even if this process dies before it can
  const chrome = spawn('nice', ['-n', '10', 'perl', '-e', 'alarm ' + alarm + '; exec @ARGV', CHROME, ...args], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
  const pending = new Map(), refused = [], errors = [];
  const boards = new Map();   // the boards that are open, by the session of their tab
  let id = 0, buf = '', session, gone = false, arrived = () => {};
  const sendTo = (to, method, params = {}) => new Promise((ok, no) => {
    if (gone) return no(new Error(method + ': the browser went away'));
    const i = ++id; pending.set(i, (m) => (m.error ? no(new Error(method + ': ' + m.error.message)) : ok(m.result)));
    chrome.stdio[3].write(JSON.stringify({ id: i, method, params, ...(to ? { sessionId: to } : {}) }) + '\0');
  });
  const send = (method, params) => sendTo(session, method, params);
  // what a board asks for: its own files, the record of its airport from the
  // real server, flights and weather made up here; nothing else has an answer
  const answerBoard = async (to, { requestId, request }) => {
    const u = new URL(request.url), at = boards.get(to);
    const give = (status, type, body) => sendTo(to, 'Fetch.fulfillRequest', { requestId, responseCode: status, body: Buffer.from(body || '').toString('base64'),
      responseHeaders: [['Content-Type', type], ['Access-Control-Allow-Origin', '*'], ['Cache-Control', 'no-store']].map(([name, value]) => ({ name, value })) });
    const json = (o) => give(200, 'application/json', JSON.stringify(o));
    if (/^(data|blob|about):$/.test(u.protocol)) return sendTo(to, 'Fetch.continueRequest', { requestId });
    const feed = /\/flights\/airports\/iata\/([A-Z]{3})\//.exec(u.pathname);
    if (feed) return json(flights(feed[1], u.searchParams.get('direction'), at.now));
    if (request.url.startsWith(API) && /^\/api\/airport-config\/[A-Z]{3}$/.test(u.pathname) && request.method === 'GET') {
      const r = await api.ask(request.url, { method: 'GET' });
      return give(r.status, 'application/json', await r.text());
    }
    // (a board goes to the address of its own airport, yqm.…, with the same files)
    const board = /^https:\/\/(fids|[a-z]{3})\.orionconnected\.com$/.test(u.origin);
    if (board && u.pathname === '/wxcurrent') return json({ current: { temperature_2m: 4.2, apparent_temperature: 2.1, relative_humidity_2m: 75, wind_speed_10m: 11, wind_direction_10m: 184, weather_code: 3, cloud_cover: 80, surface_pressure: 1003 }, hourly: { time: [], temperature_2m: [], weather_code: [] }, _src: 'met-norway' });
    const art = logoFile(board && u.pathname === '/logoimg' ? u.searchParams.get('u') : request.url);
    if (art) return give(200, TYPES['.svg'], art);
    let file = board ? path.join(BOARD, decodeURIComponent(u.pathname)) : '';
    if (file && !fs.existsSync(file) && fs.existsSync(file + '.html')) file += '.html';
    if (file.startsWith(BOARD + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) return give(200, TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', fs.readFileSync(file));
    return give(404, 'text/plain', '');
  };
  const answer = async ({ requestId, request }) => {
    const u = new URL(request.url), give = (status, type, body) => send('Fetch.fulfillRequest', { requestId, responseCode: status, body: Buffer.from(body || '').toString('base64'),
      responseHeaders: [['Content-Type', type], ['Access-Control-Allow-Origin', '*'], ['Access-Control-Allow-Headers', '*'], ['Access-Control-Allow-Methods', '*'], ...(u.origin === SITE ? [['Content-Security-Policy', POLICY]] : [])].map(([name, value]) => ({ name, value })) });
    if (/^(data|blob|about):$/.test(u.protocol)) return send('Fetch.continueRequest', { requestId });
    if (request.url.startsWith(API)) {
      if (request.method === 'OPTIONS') return give(200, 'text/plain', '');
      const r = await api.ask(request.url, { method: request.method, headers: request.headers, body: request.method === 'GET' ? undefined : request.postData });
      return give(r.status, 'application/json', await r.text());
    }
    const board = request.url.startsWith(BOARDS), asked = board && u.pathname === '/logoimg' ? u.searchParams.get('u') : request.url;
    const art = logoFile(asked);
    if (art) return give(200, TYPES['.svg'], art);
    const file = u.origin === SITE ? path.join(PUBLIC, u.pathname === '/' ? 'index.html' : u.pathname) : board && u.pathname.startsWith('/logos/') ? path.join(BOARD, u.pathname) : '';
    if (file && file.startsWith(ROOT) && fs.existsSync(file)) return give(200, TYPES[path.extname(file)] || 'application/octet-stream', fs.readFileSync(file));
    refused.push(u.host + u.pathname);
    return give(404, 'text/plain', '');
  };
  chrome.stdio[4].on('data', (d) => {
    buf += d.toString('utf8');
    for (let k; (k = buf.indexOf('\0')) >= 0;) {
      const m = JSON.parse(buf.slice(0, k)); buf = buf.slice(k + 1);
      if (m.id) { const f = pending.get(m.id); pending.delete(m.id); if (f) f(m); }
      else if (boards.has(m.sessionId)) {
        if (m.method === 'Fetch.requestPaused') answerBoard(m.sessionId, m.params).catch((e) => { if (boards.has(m.sessionId) && !/Invalid InterceptionId/.test(e)) errors.push(String(e)); });   // (a request the board itself gave up, as when it moves to the address of its airport)
        else if (m.method === 'Runtime.exceptionThrown') boards.get(m.sessionId).errors.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
      }
      else if (m.method === 'Fetch.requestPaused') answer(m.params).catch((e) => errors.push(String(e)));
      else if (m.method === 'Page.loadEventFired') arrived();
      else if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
      else if (m.method === 'Log.entryAdded' && /Content Security|Trusted/i.test(m.params.entry.text)) errors.push(m.params.entry.text);
    }
  });
  chrome.stdio[3].on('error', () => { gone = true; });
  chrome.stdio[4].on('close', () => { gone = true; for (const f of pending.values()) f({ error: { message: 'the browser went away' } }); pending.clear(); });
  const close = () => { gone = true; try { chrome.kill('SIGKILL'); } catch (e) {} for (let i = 0; i < 5; i++) { try { fs.rmSync(prof, { recursive: true, force: true }); break; } catch (e) {} } };
  const runIn = async (to, expression) => {
    const r = await sendTo(to, 'Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error('the page threw: ' + JSON.stringify(r.exceptionDetails).slice(0, 500));
    return r.result.value;
  };
  const picture = async (to, file, clip) => { const r = await sendTo(to, 'Page.captureScreenshot', { format: 'png', captureBeyondViewport: !!clip, ...(clip ? { clip: { scale: 1, ...clip } } : {}) }); fs.writeFileSync(file, Buffer.from(r.data, 'base64')); };
  /** A departures board in a tab and a store of its own, with every flight,
   *  the weather and the colours in, and its pages held still. `address` is
   *  what it is opened with, like 'fids?ap=YQM'; `clock` the time of day there. */
  const board = async (address, { width: w = 1680, height: h = 1050, clock = '10:10', ready = '' } = {}) => {
    const code = /[?&]ap=([A-Z]{3})/.exec(address)[1], now = clockAt(code, clock);
    const { browserContextId } = await sendTo(null, 'Target.createBrowserContext', {});
    const { targetId } = await sendTo(null, 'Target.createTarget', { url: 'about:blank', browserContextId });
    const { sessionId: to } = await sendTo(null, 'Target.attachToTarget', { targetId, flatten: true });
    const tab = { now, errors: [] };
    boards.set(to, tab);
    for (const m of ['Page.enable', 'Runtime.enable']) await sendTo(to, m);
    await sendTo(to, 'Fetch.enable', { patterns: [{ urlPattern: '*' }] });
    await sendTo(to, 'Emulation.setFocusEmulationEnabled', { enabled: true });
    await sendTo(to, 'Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 800 });
    // its clock, and a gate that was another one a moment ago
    await sendTo(to, 'Page.addScriptToEvaluateOnNewDocument', { source: `(() => { const D = Date, off = ${now} - D.now(); const F = function (...a) { return new.target ? Reflect.construct(D, a.length ? a : [D.now() + off], new.target) : new D(D.now() + off).toString(); }; F.prototype = D.prototype; F.now = () => D.now() + off; F.parse = D.parse; F.UTC = D.UTC; window.Date = F;
      try { localStorage.setItem('fids_gate_history', JSON.stringify({ AC9011: { currentGate: '9', changedAt: 0 } })); } catch (e) {} })()` });
    await sendTo(to, 'Page.navigate', { url: BOARDS + address });
    const js = (x) => runIn(to, x);
    const until = async (x, what, ms = 60000) => { for (const end = Date.now() + ms; Date.now() < end;) { if (await js(x).catch(() => false)) return; await new Promise((r) => setTimeout(r, 100)); } throw new Error('the board waited too long for ' + what + ' ' + tab.errors.slice(0, 3).join('\n')); };
    await until(ready || `typeof data !== 'undefined' && data.dep.length >= 15 && data.arr.length >= 8 && typeof TOMORROW_WX !== 'undefined' && Object.keys(TOMORROW_WX).length >= 6 && document.querySelectorAll('#fidsTable tbody tr').length >= 8 && document.getElementById('fidsLoader').classList.contains('is-gone')`, 'its flights');
    if (!ready) {
      await js(`clearInterval(pageTimer); mode = 'dep'; currentPage = 0; _slideIdx = 0; lang = langs[0]; tempUnit = 'C'; render(); 1`);
      // every place has its weather: an empty cell is drawn again until it is in
      await until(`(() => { if (![...document.querySelectorAll('#fidsTable td.td-wx')].some((n) => n.textContent.trim() === '\u2014')) return true; render(); return false; })()`, 'the weather of every place');
    }
    return { js, until, errors: tab.errors, shot: (file, clip) => picture(to, file, clip),
      still: () => js(`(async () => { await document.fonts.ready; await Promise.all([...document.images].filter((g) => g.getClientRects().length).map((g) => g.complete ? 1 : new Promise((ok) => { g.onload = g.onerror = ok; setTimeout(ok, 6000); }))); await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))); return 1; })()`),
      close: async () => { boards.delete(to); await sendTo(null, 'Target.disposeBrowserContext', { browserContextId }).catch(() => {}); } };
  };
  const page = {
    api, refused, errors, send, close, board,
    js: (expression) => runIn(session, expression),
    async until(expression, what = expression) { for (let i = 0; i < 400; i++) { if (await page.js(expression).catch(() => false)) return; await new Promise((r) => setTimeout(r, 25)); } throw new Error('waited too long for ' + what + '\n' + errors.join('\n')); },
    /** Two frames, every font that is used and every picture in. */
    still: () => page.js(`(async () => { await document.fonts.ready; await Promise.all([...document.images].map((g) => g.complete ? 1 : new Promise((ok) => { g.onload = g.onerror = ok; setTimeout(ok, 4000); }))); await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))); await document.fonts.ready; return 1; })()`),
    size: (w, h, s = scale) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: s, mobile: w < 800 }),
    press: (what) => page.js(`(() => { const n = document.getElementById(${lit(what)}); if (!n) throw new Error('no #' + ${lit(what)}); n.click(); return 1; })()`),
    async load(code, lang) {
      await page.js(`localStorage.setItem('settings_airport', ${lit(code)}); localStorage.setItem('settings_language', ${lit(lang)}); 1`);
      const there = new Promise((ok) => { arrived = ok; });
      await send('Page.navigate', { url: SITE + '/?x=' + (++id) + '#look' }); await there;
      await page.until(`document.getElementById('signin-name') || document.getElementById('card-colours')`, 'the page');
      if (await page.js(`!!document.getElementById('signin-name') && !document.getElementById('signin').hidden`)) {
        await page.js(`(() => { const set = (n, v) => { n = document.getElementById(n); n.value = v; n.dispatchEvent(new Event('input', { bubbles: true })); }; set('signin-name', 'staff'); set('signin-pass', ${lit(api.password)}); document.getElementById('signin-go').click(); return 1; })()`);
      }
      await page.until(`document.getElementById('card-colours') && !document.querySelector('#card-colours .why.quiet')`, 'the Colours card');
      await page.still();
    },
    shot: (file, clip) => picture(session, file, clip)
  };
  try {
    const { targetInfos } = await send('Target.getTargets');
    const { sessionId } = await send('Target.attachToTarget', { targetId: targetInfos.find((t) => t.type === 'page').targetId, flatten: true });
    session = sessionId;
    for (const m of ['Page.enable', 'Runtime.enable', 'Log.enable']) await send(m);
    await send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }, { name: 'prefers-reduced-motion', value: 'reduce' }] });
    await page.size(width, height);
    const there = new Promise((ok) => { arrived = ok; });
    await send('Page.navigate', { url: SITE + '/' }); await there;
    await page.load(airport, language);
  } catch (e) { close(); throw e; }
  return page;
}
