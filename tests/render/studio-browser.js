// ═══════════════════════════════════════════════════════════════════════════
// THE STUDIO AND A TV IN A BROWSER, FOR THE TESTS
//
// Headless Chrome of its own (over a pipe: no port), with two tabs: the Studio,
// and a TV that is turned on with its code (screen.html) and goes where the
// server says. The server is the real worker (workers/fids-proxy.js) over a
// store in memory; every other request is answered here or refused, so nothing
// leaves this process. Pressing is a real mouse on the middle of what is seen,
// typing is real keys.
//
// open(t) gives null where no Chrome is installed (the test is skipped).
// ═══════════════════════════════════════════════════════════════════════════
'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');

const REPO = path.resolve(__dirname, '..', '..');
const ROOT = path.join(REPO, 'fids-current');
// A shared runner does what this Mac does in a moment several times slower;
// SLOW=6 does the same here, with pages that many times slower.
const PACE = Number(process.env.SLOW) > 1 ? Number(process.env.SLOW) : process.env.CI ? 3 : 1;
const ORIGIN = 'http://studio.test', API = 'https://fids-proxy.n-leblanc1984.workers.dev';
const R2 = 'https://pub-e392224bda1a4096843ed05df504ca91.r2.dev/media-library/';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.json': 'application/json', '.mp4': 'video/mp4' };
const RECORD = { iata: 'YQM', updatedAt: 1, langs: ['en', 'fr'], theme: 'midnight', logoSize: 'medium' };
const SCREENS = { HALL22: { name: 'Departures hall', airport: 'YQM', board: 'fids', gate: '' }, GATE44: { name: 'Gate 4', airport: 'YQM', board: 'gids', gate: '4' }, DESK24: { name: 'Porter desk', airport: 'YQM', board: 'checkin', gate: '' } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const picture = (colour) => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 270"><rect width="480" height="270" fill="' + colour + '"/><circle cx="360" cy="80" r="40" fill="#ffffff"/></svg>';

function findChrome() {
  const known = [process.env.CHROME_BIN, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium'].filter(Boolean);
  for (const c of known) { try { if (fs.existsSync(c)) return c; } catch (e) {} }
  for (const n of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']) { try { const p = execFileSync('which', [n], { encoding: 'utf8' }).trim(); if (p) return p; } catch (e) {} }
  return null;
}

// the real worker, over a store in memory, with one person who may change things
async function server(given) {
  const m = new Map();
  const kv = {
    async get(k, o) { if (!m.has(k)) return null; const v = m.get(k); return (o === 'json' || (o && o.type === 'json')) ? JSON.parse(v) : v; },
    async put(k, v) { m.set(k, String(v)); }, async delete(k) { m.delete(k); },
    async list(o) { const p = (o && o.prefix) || ''; return { keys: [...m.keys()].filter((k) => k.startsWith(p)).sort().map((name) => ({ name })), list_complete: true }; }
  };
  const mod = await import(path.join(REPO, 'workers', 'fids-proxy.js'));
  // the pictures staff bring, by their name in the library
  const files = new Map();
  const env = { FIDS_USERS: kv, JWT_SECRET: crypto.randomBytes(24).toString('hex'), FIDS_ASSETS: { async put(name, bytes) { files.set(name, Buffer.from(bytes)); }, async delete(name) { files.delete(name); } } };
  // open(t, { brain: true }): the brain of each airport too (workers/airport-brain.js)
  if (given && given.brain) {
    const brains = new Map();
    env.AIRPORT_BRAIN = { idFromName: (name) => name, get(name) {
      if (!brains.has(name)) { const held = new Map(); brains.set(name, new mod.AirportBrain({ storage: { get: async (k) => held.get(k), put: async (k, v) => { held.set(k, structuredClone(v)); }, getAlarm: async () => 1, setAlarm: async () => {} } }, env)); }
      return { fetch: (address, init) => brains.get(name).fetch(new Request(address, init)) };
    } };
  }
  const pass = crypto.randomBytes(12).toString('hex'), salt = crypto.randomBytes(16);
  m.set('user:staff', JSON.stringify({ password: { alg: 'pbkdf2-sha256', salt: salt.toString('base64'), iterations: 1000, hash: crypto.pbkdf2Sync(pass, salt, 1000, 32, 'sha256').toString('base64') }, role: 'admin', displayName: 'Staff', createdAt: '2026-01-01T00:00:00.000Z' }));
  m.set('media-library', JSON.stringify({ items: [['sea', 'Harbour'], ['hills', 'Hills']].map(([id, label]) => ({ id, type: 'image', category: 'background', source: 'upload', label, url: R2 + id + '.svg', uploadedAt: 1 })), updatedAt: 1 }));
  m.set('screens', JSON.stringify({ v: 1, screens: SCREENS }));
  m.set('airport:YQM', JSON.stringify(RECORD));
  const call = async (method, p, body, token, type) => {
    const headers = { 'Content-Type': type || 'application/json', 'CF-Connecting-IP': '203.0.113.9' };
    if (token) headers.Authorization = token;
    const res = await mod.default.fetch(new Request('https://fids-proxy.test' + p, { method, headers, body: body === undefined ? undefined : typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body) }), env, { waitUntil() {}, passThroughOnException() {} });
    return { status: res.status, json: await res.json().catch(() => null) };
  };
  const hello = await call('POST', '/auth/login', { username: 'staff', password: pass });
  assert.equal(hello.status, 200, 'the sign-in');
  const token = 'Bearer ' + hello.json.token;
  const read = async (p) => (await call('GET', p, undefined, token)).json;
  return { call, files, token: hello.json.token, pass, read, staff: (method, p, body) => call(method, p, body, token), screen: (id) => JSON.parse(m.get('screens')).screens[id], design: (id) => read('/api/studio/designs/YQM/' + id), live: (id) => read('/api/studio/live/YQM/' + id) };
}

// What a TV asks for its flights, and the clock on its wall: a time of day in
// Moncton from which it goes on. Flights are so many minutes from that moment.
// A value of the test written into code the page runs goes in as base64 and
// is read back there: JSON.stringify is no escape for code (CodeQL
// js/bad-code-sanitization), and base64 holds only letters, digits, + / and =
const pageText = (v) => "new TextDecoder().decode(Uint8Array.from(atob('" + Buffer.from(String(v), 'utf8').toString('base64') + "'),function(c){return c.charCodeAt(0);}))";
const pageNumber = (n) => { if (typeof n !== 'number' || !Number.isFinite(n)) throw new Error('not a number for page code: ' + n); return String(n); };
const FLIGHTS = [['AC 7995', 'Montréal', 'YUL', '4', 40], ['PD 2294', 'Toronto', 'YTZ', '3', 55], ['WS 813', 'Calgary', 'YYC', '1', 80]];
const FLIGHTS_JS = '[' + FLIGHTS.map((row) => '[' + row.map((x) => typeof x === 'number' ? pageNumber(x) : pageText(x)).join(',') + ']').join(',') + ']';
// (ahead, in the store of the page: its flights leave so many minutes later;
// nofeed: none can be read. feed-router.js puts its own reader in the place of
// this one as it loads: this one goes back before the next script runs;
// flights, or flights:GATE44 for one TV: others than those three, { dep, arr } of [number, city, code, gate,
// minutes from now, status, minutes of its new time, belt or terminal])
const onTheWall = (start) => `(function(){var Real=Date;window.__start=${start};window.__real=Real.now();
window.Date=class extends Real{constructor(){if(arguments.length)super(...arguments);else super(Date.now());}static now(){return window.__start+(Real.now()-window.__real);}};
// (the clock of the server is that of the wall too, not the one of this computer)
var brain;Object.defineProperty(window,'ocBrain',{configurable:true,get:function(){return brain;},set:function(v){if(v)v.serverNow=function(){return Date.now();};brain=v;}});
var mine=async function(iata,way){var own=localStorage.getItem('flights:'+new URLSearchParams(location.search).get('screen'))||localStorage.getItem('flights');if(own){var at=function(min){return new Date(Date.now()+min*60000-4*3600000).toISOString().slice(0,16).replace('T',' ')+'-04:00';},out={departures:[],arrivals:[]};own=JSON.parse(own);['dep','arr'].forEach(function(side){var dep=side==='dep';if(dep!==(way==='Departure'))return;(own[side]||[]).forEach(function(x){var air={iata:x[0].slice(0,2)},here={airport:{iata:'YQM'},scheduledTime:{local:at(x[4])},airline:air},there={airport:{iata:x[2],name:x[1]}};if(x[3])here.gate=x[3];if(x[6]!=null)here.revisedTime={local:at(x[6])};if(x[7])here[dep?'terminal':'baggageBelt']=x[7];out[dep?'departures':'arrivals'].push({number:x[0],status:x[5]||'OnTime',airline:air,departure:dep?here:there,arrival:dep?there:here});});});return out;}
var ahead=Number(localStorage.getItem('ahead')||0),near=function(min){return new Date(Date.now()+(min+ahead)*60000-4*3600000).toISOString().slice(0,16).replace('T',' ')+'-04:00';};
return {departures:${FLIGHTS_JS}.map(function(x){var air={iata:x[0].slice(0,2)};return {number:x[0],status:window.__status||'OnTime',airline:air,departure:{airport:{iata:'YQM'},scheduledTime:{local:near(x[4])},gate:x[3],airline:air},arrival:{airport:{iata:x[2],name:x[1]}}};}),arrivals:[]};};window.adbFetch=mine;
new MutationObserver(function(){if(window.adbFetch!==mine&&/_feedDirOf/.test(String(window.adbFetch))&&!localStorage.getItem('nofeed'))window.adbFetch=mine;}).observe(document,{childList:true,subtree:true});})();`;
// when it is so many hours and minutes in Moncton today
function moncton(clock) {
  const now = new Date(), parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Moncton', hourCycle: 'h23', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(now).map((p) => [p.type, Number(p.value)]));
  const [h, m, s] = clock.split(':').map(Number);
  return now.getTime() + ((h - parts.hour) * 3600 + (m - parts.minute) * 60 + ((s || 0) - parts.second)) * 1000;
}

async function open(t, options) {
  const given = options || {}, chrome = findChrome();
  if (!chrome) { t.skip('no Chrome or Chromium installed'); return null; }
  const w = await server(given);
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-one-'));
  const size = { width: given.width || 1440, height: given.height || 900 };
  const args = ['--headless=new', '--remote-debugging-pipe', '--use-mock-keychain', '--password-store=basic', '--disable-gpu', '--mute-audio', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', '--disable-dev-shm-usage', '--disable-extensions', '--disable-background-networking', '--disable-component-update', '--disable-sync',
    // the tab that is not in front keeps its clock
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--host-resolver-rules=MAP * ~NOTFOUND', '--lang=en-US', '--window-size=' + size.width + ',' + size.height, '--user-data-dir=' + prof, 'about:blank'];
  if (process.platform === 'linux') args.unshift('--no-sandbox');
  const stdio = ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'];
  const child = process.platform === 'win32' || process.env.CI ? spawn(chrome, args, { stdio }) : spawn('nice', ['-n', '10', chrome, ...args], { stdio });
  const s = Object.assign(w, { errors: [], refused: [], sleep, moncton });
  t.after(async () => {
    const gone = new Promise((r) => { if (child.exitCode !== null || child.signalCode !== null) r(); else child.once('exit', r); });
    try { child.kill('SIGKILL'); } catch (e) {}
    await gone;
    for (let i = 0; i < 10; i++) { try { fs.rmSync(prof, { recursive: true, force: true }); break; } catch (e) { await sleep(200); } }
  });
  const waits = new Map(), heard = [];
  let id = 0, rest = Buffer.alloc(0);
  child.stdio[3].on('error', () => {});
  child.stdio[4].on('data', (piece) => {
    rest = Buffer.concat([rest, piece]);
    for (let at; (at = rest.indexOf(0)) !== -1;) {
      const m = JSON.parse(rest.slice(0, at).toString('utf8')); rest = rest.slice(at + 1);
      if (m.id && waits.has(m.id)) { const one = waits.get(m.id); waits.delete(m.id); if (m.error) one.no(new Error(one.method + ': ' + m.error.message)); else one.yes(m.result); } else if (m.method) heard.forEach((f) => f(m));
    }
  });
  const send = (method, params, sessionId) => new Promise((yes, no) => { waits.set(++id, { yes, no, method }); child.stdio[3].write(JSON.stringify({ id, method, params: params || {}, sessionId }) + '\0'); });
  const till = async (what, ask, ms) => { const end = Date.now() + (ms || 20000) * PACE; let last; for (;;) { let v = null; try { v = await ask(); last = null; } catch (e) { last = e; } if (v) return v; if (Date.now() > end) assert.fail('not in time: ' + what + (last ? ' (' + last.message.slice(0, 300) + ')' : '')); await sleep(40); } };
  s.till = till;

  const answer = async (request) => {
    const u = new URL(request.url), p = u.pathname, json = (status, v) => [status, TYPES['.json'], JSON.stringify(v)];
    const pic = /\/media-library\/([a-z]+)\.svg$/.exec(p) || u.searchParams.get('u') && /\/media-library\/([a-z]+)\.svg/.exec(u.searchParams.get('u'));
    if (pic) return [200, TYPES['.svg'], picture(pic[1] === 'sea' ? '#148c8c' : '#c8641e')];
    const brought = w.files.get((/media-library\/[\w-]+\.\w+$/.exec(p) || [''])[0]);
    if (brought) return [200, TYPES[path.extname(p).toLowerCase()] || 'image/jpeg', brought];
    if (u.origin === ORIGIN) {
      if (p === '/wxcurrent') return json(200, { current: { temperature_2m: -10, weather_code: 3 } });
      let file = path.join(ROOT, path.normalize(decodeURIComponent(p)));
      if (p.endsWith('/')) file = path.join(file, 'index.html');
      if (!fs.existsSync(file) && fs.existsSync(file + '.html')) file += '.html';
      if (!file.startsWith(ROOT) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return [404, 'text/plain', 'not here'];
      return [200, TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', fs.readFileSync(file)];
    }
    if (u.origin === API) {
      if (request.method === 'OPTIONS') return json(200, {});
      if (/^\/(api\/(studio|screens|screen-hours|screen-wall|emergency|media-library|me)|auth)\b/.test(p) || given.brain && p.startsWith('/brain/')) { const upload = p === '/api/media-library/upload', a = await w.call(request.method, p + u.search, upload ? Buffer.concat((request.postDataEntries || []).map((part) => Buffer.from(part.bytes || '', 'base64'))) : request.postData, request.headers.Authorization || request.headers.authorization, upload ? request.headers['Content-Type'] || request.headers['content-type'] : ''); return json(a.status, a.json); }
      if (p === '/api/airport-config/YQM') return json(200, RECORD);
      if (p.startsWith('/api/dry-dock')) return json(200, { v: 1, docked: [] });
      if (p === '/api/media-assignments') return json(200, { airlines: {}, updatedAt: 1 });
    }
    s.refused.push(request.method + ' ' + u.host + p);
    return json(404, { error: 'not here' });
  };
  heard.push(async (m) => {
    if (m.method === 'Runtime.exceptionThrown') s.errors.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text).slice(0, 300));
    if (m.method !== 'Fetch.requestPaused') return;
    const { requestId, request } = m.params;
    if (/^(data|blob|about):/.test(request.url)) { send('Fetch.continueRequest', { requestId }, m.sessionId).catch(() => {}); return; }
    const [status, type, body] = await answer(request);
    send('Fetch.fulfillRequest', { requestId, responseCode: status, responseHeaders: ['Origin', 'Headers', 'Methods'].map((n) => ({ name: 'Access-Control-Allow-' + n, value: '*' })).concat([{ name: 'Content-Type', value: type }, { name: 'Cache-Control', value: 'no-store' }]), body: Buffer.from(body).toString('base64') }, m.sessionId).catch(() => {});
  });

  // one tab: what a person does in it and what stands on it
  const tab = async (targetId, width, height) => {
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const S = (method, params) => send(method, params, sessionId), one = { send: S };
    for (const [method, params] of [['Fetch.enable', { patterns: [{ urlPattern: '*' }] }], ['Page.enable'], ['Runtime.enable'], ['Emulation.setFocusEmulationEnabled', { enabled: true }], ['Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }]]) await S(method, params);
    if (PACE > 1 && Number(process.env.SLOW) > 1) await S('Emulation.setCPUThrottlingRate', { rate: PACE });
    let script = null;
    one.before = async (source) => { if (script) await S('Page.removeScriptToEvaluateOnNewDocument', { identifier: script }); script = (await S('Page.addScriptToEvaluateOnNewDocument', { source: `(function(){var L=window.__ev=[],say=function(n){return n&&n.tagName?n.tagName+'.'+String(n.className).slice(0,30)+(n.dataset&&(n.dataset.easy||n.dataset.moduleId||n.dataset.choice)||''):String(n)};['pointerdown','pointerup','pointercancel','click','scroll','blur','focus','change','toggle'].forEach(function(k){addEventListener(k,function(e){L.push(Math.round(performance.now())+' '+k+' '+say(e.target)+(k==='scroll'?' '+Math.round((e.target.scrollTop||0)):e.clientX===undefined?'':' '+Math.round(e.clientX)+','+Math.round(e.clientY)))},true)});document.addEventListener('DOMContentLoaded',function(){var p=document.querySelector('#easyPanel');if(p)new MutationObserver(function(){L.push(Math.round(performance.now())+' PANEL')}).observe(p,{childList:true});});})();` + source })).identifier; };
    one.js = async (expression) => {
      let late = null;
      const r = await Promise.race([S('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true }), new Promise((yes, no) => { late = setTimeout(() => no(new Error('no answer from the page: ' + expression.slice(0, 120))), 20000 * PACE); })]).finally(() => clearTimeout(late));
      if (r.exceptionDetails) throw new Error('the page threw: ' + String((r.exceptionDetails.exception || {}).description || r.exceptionDetails.text).slice(0, 300));
      return r.result.value;
    };
    one.until = (what, expression, ms) => till(what, () => one.js(expression), ms);
    one.says = (selector) => one.js(`(function(n){return n?n.innerText.replace(/\\s+/g,' ').trim():'';})(document.querySelector(${pageText(selector || 'body')}))`);
    one.value = (selector) => one.js(`(document.querySelector(${pageText(selector)})||{}).value`);
    one.size = (w2, h2) => S('Emulation.setDeviceMetricsOverride', { width: w2, height: h2, deviceScaleFactor: 1, mobile: false });
    // the middle of what is seen of it; what lies over it is said, never pressed through
    const spotOf = (selector, words) => one.js(`(function(){var t=${pageText(words || '')},say=function(n){return n.textContent.trim().replace(/\\s+/g,' ');};
var all=[].filter.call(document.querySelectorAll(${pageText(selector)}),function(n){return n.getClientRects().length&&!n.disabled;});
var n=!t?all[0]:all.filter(function(x){return say(x)===t;})[0]||all.filter(function(x){return x.getAttribute('aria-label')===t;})[0]||all.filter(function(x){return say(x).indexOf(t)!==-1;})[0];
if(!n)return 'not there';n.scrollIntoView({block:'nearest',inline:'nearest'});var r=n.getBoundingClientRect(),x=(Math.max(0,r.left)+Math.min(innerWidth,r.right))/2,y=(Math.max(0,r.top)+Math.min(innerHeight,r.bottom))/2,top=document.elementFromPoint(x,y);
return top&&(n===top||n.contains(top)||(top.closest('label')&&top.closest('label').contains(n)))?[x,y]:'under '+(top?top.tagName+'.'+top.className:'nothing');})()`);
    one.at = (selector, words) => { let last = null; return till((words ? '“' + words + '” in ' : '') + selector + ' can be pressed', async () => {
      const spot = await spotOf(selector, words);
      if (typeof spot === 'string') throw new Error(spot);
      // a list that is still being drawn moves under the mouse: pressed when it stands
      if (last && Math.abs(last[0] - spot[0]) + Math.abs(last[1] - spot[1]) < 1) return spot;
      last = spot; await sleep(150); throw new Error('still moving');
    }); };
    const mouse = (type, x, y, down) => S('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' && !down ? 'none' : 'left', buttons: down ? 1 : 0, clickCount: type === 'mouseMoved' ? 0 : 1 });
    one.press = async (x, y) => { one.last = [x, y]; await mouse('mouseMoved', x, y); await mouse('mousePressed', x, y, true); await mouse('mouseReleased', x, y); };
    // The mouse goes there, and the place is measured again before the button goes
    // down: a page behind another tab is drawn only when the mouse moves over it,
    // and a list that had become shorter scrolls back in that moment.
    const over = async (selector, words) => { let [x, y] = await one.at(selector, words); for (let turn = 0; turn < 5; turn++) { await mouse('mouseMoved', x, y); const now = await spotOf(selector, words); if (typeof now !== 'string' && Math.abs(now[0] - x) + Math.abs(now[1] - y) < 1) break; [x, y] = await one.at(selector, words); } return [x, y]; };
    one.click = async (selector, words) => { const [x, y] = await over(selector, words); await mouse('mousePressed', x, y, true); await mouse('mouseReleased', x, y); };
    one.drag = async (selector, dx, dy) => { const [x, y] = await over(selector); await mouse('mousePressed', x, y, true); for (let i = 1; i <= 8; i++) await mouse('mouseMoved', x + dx * i / 8, y + dy * i / 8, true); await mouse('mouseReleased', x + dx, y + dy); };
    const CODES = { Escape: 27, Enter: 13, Backspace: 8, Tab: 9, Delete: 46, ArrowLeft: 37, ArrowRight: 39, ArrowUp: 38, ArrowDown: 40 };
    // (modifiers: 1 Alt, 2 Control, 4 Command, 8 Shift)
    one.key = async (name, modifiers) => {
      const letter = name.length === 1, code = CODES[name] || name.toUpperCase().charCodeAt(0), event = { key: name, windowsVirtualKeyCode: code, modifiers: modifiers || 0 };
      if (letter) event.code = /\d/.test(name) ? 'Digit' + name : 'Key' + name.toUpperCase(); else event.code = name;
      await S('Input.dispatchKeyEvent', Object.assign({ type: 'keyDown' }, event, letter && !modifiers ? { text: name } : name === 'Enter' ? { text: '\r' } : {}));
      await S('Input.dispatchKeyEvent', Object.assign({ type: 'keyUp' }, event));
    };
    one.keys = async (text) => { for (const letter of text) await one.key(letter); };
    // all of a field replaced by what is typed
    one.type = async (selector, text) => { await one.click(selector); await one.js(`(function(n){if(n.select)n.select();})(document.activeElement)`); if (text) await S('Input.insertText', { text }); else await one.key('Backspace'); };
    one.goto = async (address) => { await S('Page.navigate', { url: ORIGIN + address }); await one.until('the page', `location.href!=='about:blank'&&document.readyState==='complete'`, 40000); };
    one.reload = async () => { await one.js('window.__old=1'); await S('Page.reload'); await one.until('the page again', `!window.__old&&document.readyState==='complete'`, 40000); };
    one.shot = async (file) => { const r = await S('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(file, Buffer.from(r.data, 'base64')); };
    return one;
  };
  const first = (await send('Target.getTargets')).targetInfos.find((x) => x.type === 'page').targetId;
  const studio = s.studio = await tab(first, size.width, size.height);
  await studio.before(`try{if(window===top&&!localStorage.getItem('made')){localStorage.setItem('made','1');localStorage.setItem('fids_token',${pageText(w.token)});localStorage.setItem('fids_user','{"username":"staff","role":"admin"}');${given.kept || ''}}}catch(e){}`);
  studio.start = () => studio.until('the start page', `!document.querySelector('#easyStart').hidden&&!!document.querySelector('#easyKinds button')&&!!document.querySelector('#easyEmergency strong')`);
  studio.editor = () => studio.until('the editor', `!document.querySelector('#studioApp').hidden&&!!document.querySelector('#easyPanel .easy-panel-main,#easyPanel .board-list')`);
  studio.home = async () => { await studio.click('#easyHome'); await studio.start(); };
  studio.title = (words) => studio.until('the window “' + words + '”', `(function(d){return d.open&&document.querySelector('#easyDialogTitle').textContent===${pageText(words)};})(document.querySelector('#easyDialog'))`);
  studio.closed = () => studio.until('no window', `!document.querySelector('#easyDialog').open&&!document.querySelector('#studioDialog').open&&!document.querySelector('.studio-preview-overlay')`);
  // the design on screen as this browser keeps it, once what was changed is kept
  // (the designs of the airport are kept by id; the open one is the draft too)
  // (what the page says is told with it, when it does not come in time)
  const now = async () => 'LAST '+JSON.stringify(studio.last)+' '+await studio.js(`JSON.stringify({t:Math.round(performance.now()),button:(function(n){if(!n)return 0;var r=n.getBoundingClientRect();return [r.left,r.top,r.right,r.bottom].map(Math.round)})(document.querySelector('#easyPanel [data-easy="pieces"]')),at:(function(n){return n&&(n.tagName+'.'+n.className+'.'+(n.dataset.easy||''))})(document.elementFromPoint(${studio.last[0]},${studio.last[1]})),ev:window.__ev.slice(-44)})`).catch((e) => String(e)) + await studio.js(`[document.querySelector('#studioToast'),document.querySelector('#easyPanel')].map(function(n){return n?n.innerText.replace(/\\s+/g,' ').slice(0,160):'';}).join(' | ')`).catch(() => '');
  studio.doc = async (ready) => till('the design is kept', async () => { const doc = await studio.js(`(function(){var id=new URLSearchParams(location.search).get('design'),all=JSON.parse(localStorage.getItem('orion_studio_documents:v1:yqm')||'{}')||{},open=JSON.parse(localStorage.getItem('orion_studio_active_draft:v1:yqm')||'null');return id&&all[id]||open||null;})()`); return doc && (!ready || ready(doc)) ? doc : null; }).catch(async (e) => assert.fail(e.message + ' — the page says: ' + await now() + (s.errors.length ? ' — ' + s.errors.join(' ; ').slice(0, 300) : '')));
  studio.saved = async () => { await studio.until('kept for the airport', `document.querySelector('#easySaved').textContent==='Saved'`); return studio.doc(); };
  // a TV that is turned on with its code, its clock at a time of day in Moncton
  // (one TV at a time, lying; with `size` another one beside it)
  s.tv = async (code, clock, size) => {
    if (size) s.wall = null;
    if (!s.wall) s.wall = await tab((await send('Target.createTarget', { url: 'about:blank' })).targetId, (size || [1920, 1080])[0], (size || [1920, 1080])[1]);
    await s.wall.before((clock ? onTheWall(moncton(clock)) : onTheWall('Date.now()')) + `try{localStorage.setItem('oc_screen_id','${code}');}catch(e){}`);
    await s.wall.goto('/screen.html');
    return s.wall;
  };
  // another TV beside it, that opens its pages itself
  s.beside = async (clock) => {
    const one = await tab((await send('Target.createTarget', { url: 'about:blank' })).targetId, 1920, 1080);
    await one.before(onTheWall(moncton(clock)));
    return one;
  };
  return s;
}

module.exports = { open, PACE, findChrome, moncton, pageText };
