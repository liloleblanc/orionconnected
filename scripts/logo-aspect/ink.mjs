#!/usr/bin/env node
// ═══════════════════════════════════════════════════════════════════════════
// THE INK OF EVERY LETTERING FILE OF THE ROWS (v24199).
//
// The rows of the departures and arrivals boards draw every carrier's lettering
// at the size it LOOKS, not at the height of its box (MARK_SIZE and _markK in
// fids-current/js/fids-core.js). How big a mark looks depends on how long it is
// and how much ink it puts down: at one height, AIR CANADA (eleven times as wide
// as tall) reads far bigger than porter (three times), and solid capitals read
// bigger than thin lowercase. So the board carries, for each file, what its ink
// is, measured from the picture itself as a browser draws it:
//
//   ar  the width over the height of the ink (the drawn shapes, not the file box)
//   d   how much of that ink box the ink covers, 0 to 1
//   th  the height of the ink over the height of the file box (a file with room
//       above and below its letters is drawn taller, so its letters match)
//
// Which files: every lettering file the slot of the rows can draw: both cuts of
// the wordmark of every carrier with one (IATA_TO_WORDMARK, wordmarkSrc), and the
// lockups that are lettering alone (ROW_LOCKUP_WORDS). The belt bars draw the same
// files.
//
// It needs a Chrome (or Chromium) and Node 22 or later:
//   node scripts/logo-aspect/ink.mjs           rewrites the LOGO_INK table
//   node scripts/logo-aspect/ink.mjs --check   exits 1 when a value is off by more than 0.02
// CHROME_BIN picks the browser. Run it after adding or re-cutting a lettering file;
// tests/logos-one-height.test.js fails when a file the rows can draw has no entry.
// ═══════════════════════════════════════════════════════════════════════════

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const A = require('./aspect.js');

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const SITE = path.join(ROOT, 'fids-current');
const CORE = path.join(SITE, 'js', 'fids-core.js');
export const START = '// logo-ink-table:start';
export const END = '// logo-ink-table:end';

const plain = (v) => JSON.parse(JSON.stringify(v));
const bare = (u) => String(u || '').split('#')[0].split('?')[0];

// every lettering file the slot of the rows can draw, in path order
export function files(board) {
  const B = board || A.loadBoard(SITE);
  const the = (n) => B.__the(n);
  const want = new Set();
  const wordmarkSrc = the('wordmarkSrc');
  for (const base of new Set(Object.values(plain(the('IATA_TO_WORDMARK'))))) for (const v of ['light', 'dark']) want.add(bare(wordmarkSrc(base, v)));
  for (const p of plain(the('ROW_LOCKUP_WORDS'))) want.add(bare(p));
  return [...want]
    .filter((u) => /^\/logos\//.test(u) && /\.(svg|png|webp)$/i.test(u) && fs.existsSync(path.join(SITE, u)))
    .sort((x, y) => (x < y ? -1 : x > y ? 1 : 0));
}

export function render(table) {
  const lines = Object.keys(table).map((k) => {
    if (/['\\\n]/.test(k)) throw new Error('a logo path the table cannot hold: ' + k);
    const v = table[k];
    return "  '" + k + "': [" + v.join(', ') + '],';
  });
  if (lines.length) lines[lines.length - 1] = lines[lines.length - 1].replace(/,$/, '');
  return START + ' (written by scripts/logo-aspect/ink.mjs from the files, never by hand)\n'
    + 'const LOGO_INK = {\n' + lines.join('\n') + '\n};\n' + END;
}

export function embedded(src) {
  const a = src.indexOf(START), b = src.indexOf(END);
  if (a < 0 || b < a) return null;
  const out = {};
  for (const m of src.slice(a, b).matchAll(/^\s*'([^']+)':\s*\[([^\]]*)\],?$/gm)) out[m[1]] = m[2].split(',').map(Number);
  return out;
}

function findChrome() {
  const cands = [process.env.CHROME_BIN,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium'].filter(Boolean);
  for (const c of cands) if (fs.existsSync(c)) return c;
  for (const n of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']) {
    try { const p = execFileSync('which', [n], { encoding: 'utf8' }).trim(); if (p) return p; } catch (e) {}
  }
  return null;
}

const TYPES = { '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.html': 'text/html' };

// a server for the logo files only, on 127.0.0.1
function serve() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const u = decodeURIComponent(bare(req.url));
      if (u === '/') { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><title>ink</title>'); return; }
      const f = path.join(SITE, path.normalize(u));
      if (!/^\/logos\//.test(u) || !f.startsWith(SITE + path.sep) || !fs.existsSync(f)) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'content-type': TYPES[path.extname(f).toLowerCase()] || 'application/octet-stream' });
      fs.createReadStream(f).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => resolve(srv));
  });
}

// measured in the page: the picture drawn 240px tall, its alpha read back
const MEASURE = `async (paths) => {
  const out = {};
  for (const p of paths) {
    try {
      const img = new Image(); img.src = p; await img.decode();
      const r = img.naturalWidth / img.naturalHeight;
      const H = 240, W = Math.max(1, Math.round(H * r));
      const c = new OffscreenCanvas(W, H), x = c.getContext('2d');
      x.drawImage(img, 0, 0, W, H);
      const d = x.getImageData(0, 0, W, H).data;
      let minX = W, maxX = -1, minY = H, maxY = -1, ink = 0;
      for (let y = 0; y < H; y++) for (let q = 0; q < W; q++) {
        const al = d[(y * W + q) * 4 + 3] / 255;
        if (al > 0.03) { ink += al; if (q < minX) minX = q; if (q > maxX) maxX = q; if (y < minY) minY = y; if (y > maxY) maxY = y; }
      }
      if (maxX < 0) { out[p] = { err: 'no ink' }; continue; }
      const bw = maxX - minX + 1, bh = maxY - minY + 1;
      out[p] = { r, tw: bw / W, th: bh / H, d: ink / (bw * bh) };
    } catch (e) { out[p] = { err: String((e && e.message) || e) }; }
  }
  return JSON.stringify(out);
}`;

async function measure(list) {
  if (typeof WebSocket !== 'function') throw new Error('Node 22 or later is needed (a global WebSocket)');
  const chrome = findChrome();
  if (!chrome) throw new Error('no Chrome found: set CHROME_BIN');
  const srv = await serve();
  const port = 9400 + Math.floor(Math.random() * 400);
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'logo-ink-'));
  const proc = spawn(chrome, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=' + port, '--user-data-dir=' + prof, 'about:blank'], { stdio: 'ignore' });
  try {
    let page = null;
    for (let i = 0; i < 80 && !page; i++) {
      try { page = (await (await fetch('http://127.0.0.1:' + port + '/json/list')).json()).find((t) => t.type === 'page'); } catch (e) {}
      if (!page) await new Promise((r) => setTimeout(r, 250));
    }
    if (!page) throw new Error('Chrome did not open its debugging port');
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    let id = 0; const pend = new Map();
    ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } };
    const send = (method, params = {}) => new Promise((res) => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
    await send('Page.enable');
    await send('Page.navigate', { url: 'http://127.0.0.1:' + srv.address().port + '/' });
    await new Promise((r) => setTimeout(r, 800));
    const res = await send('Runtime.evaluate', { expression: '(' + MEASURE + ')(' + JSON.stringify(list) + ')', awaitPromise: true, returnByValue: true });
    ws.close();
    const v = res && res.result && res.result.result && res.result.result.value;
    if (!v) throw new Error('the page did not measure: ' + JSON.stringify(res).slice(0, 300));
    return JSON.parse(v);
  } finally {
    proc.kill();
    srv.close();
    try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) {}
  }
}

const r3 = (n) => Math.round(n * 1000) / 1000;

async function main() {
  const src = fs.readFileSync(CORE, 'utf8');
  const a = src.indexOf(START), b = src.indexOf(END);
  if (a < 0 || b < a) { console.error('fids-core.js has no ' + START + ' ... ' + END + ' block'); process.exit(2); }
  const aspect = A.embedded(src) || {};
  const list = files();
  const got = await measure(list);
  const table = {};
  const skipped = [];
  for (const p of list) {
    const m = got[p];
    if (!m || m.err) { skipped.push(p + (m && m.err ? ' (' + m.err + ')' : '')); continue; }
    // the ink box in the shape of the file itself (LOGO_ASPECT), not of the size rounded to whole
    // pixels a browser reports for an svg; a file that table does not hold, as the browser has it
    const r = aspect[p] > 0 ? aspect[p] : m.r;
    table[p] = [r3(r * m.tw / m.th), r3(m.d), r3(m.th)];
  }
  if (skipped.length) console.warn('not measured:\n  ' + skipped.join('\n  '));
  if (process.argv.includes('--check')) {
    const have = embedded(src) || {};
    const off = Object.keys(table).filter((k) => !have[k] || have[k].some((x, i) => Math.abs(x - table[k][i]) > 0.02))
      .concat(Object.keys(have).filter((k) => !table[k]));
    if (off.length) { console.error('LOGO_INK is stale for:\n  ' + off.join('\n  ') + '\nrun node scripts/logo-aspect/ink.mjs'); process.exit(1); }
    console.log('LOGO_INK matches the files (' + Object.keys(table).length + ')');
    return;
  }
  const next = src.slice(0, a) + render(table) + src.slice(b + END.length);
  if (next !== src) { fs.writeFileSync(CORE, next); console.log('LOGO_INK rewritten: ' + Object.keys(table).length + ' files'); }
  else console.log('LOGO_INK already matches the files (' + Object.keys(table).length + ')');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e && e.stack || e); process.exit(1); });
}
