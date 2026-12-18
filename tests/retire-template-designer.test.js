// ═══════════════════════════════════════════════════════════════════════════
// v24233 — THE TEMPLATE DESIGNER IS RETIRED: THE DISPLAY STUDIO IS THE ONE
// DESIGNER.
//
//   the address  /designer (and /designer.html, /designer/) lands on the
//                Studio, with what it asked kept; the Studio opens for the
//                airport of the link (?ap=), of the address, or the one this
//                browser last showed on a board, never "FIDS"
//   the boards   no longer load the template renderer or the screen copy,
//                so a template kept in a browser covers no board and its top
//                bar; a TV whose Screens line names a Studio design still
//                goes to the player
//   the menus    the old staff menu (Customize) and the settings page
//                (Design) carry one link, "Open the Display Studio", for the
//                airport; the gate block controls beside it still work
//   the Studio   took over what the Designer had and it lacked, in its own
//                data-driven way (one renderer, the server rebuilding every
//                field): align buttons, a snap step and guides, a picture's
//                radius and opacity, a 24-hour clock, an ad's pictures in
//                turn, a canvas background, {flight.airline} and {gate}
//
// Nothing leaves this process: the worker runs over a store in memory, fetch
// is refused, and the password is made at run time.
// ═══════════════════════════════════════════════════════════════════════════
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');

const ROOT = path.resolve(__dirname, '..');
const FC = path.join(ROOT, 'fids-current');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const MENU_HTML = read('fids-current', 'menu.html');
// what the menu shows and runs (a comment may tell the history)
const MENU_SHOWN = MENU_HTML.replace(/<!--[\s\S]*?-->/g, '');
const MENU = read('fids-current', 'js', 'menu.js');
const CORE = read('fids-current', 'js', 'fids-core.js');
const STUDIO = read('fids-current', 'js', 'studio.js');
const STUDIO_PAGE = read('fids-current', 'studio', 'index.html');
const SETTINGS = read('settings-site', 'public', 'settings.js');
const Airports = require(path.join(FC, 'js', 'studio-airports.js'));
const Schema = require(path.join(FC, 'js', 'studio-schema.js'));
const Render = require(path.join(FC, 'js', 'studio-render.js'));
const PASS = crypto.randomBytes(12).toString('hex');
const NINE = ['en', 'fr', 'es', 'de', 'it', 'pt', 'ja', 'zh', 'ar'];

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
  return { getItem: (k) => (k in s ? s[k] : null), setItem: (k, v) => { s[k] = String(v); }, removeItem: (k) => { delete s[k]; } };
};

// ═══ THE ADDRESS ═════════════════════════════════════════════════════════

test('the Template Designer is gone, code and all', () => {
  for (const f of ['designer.html', 'js/designer.js', 'js/template-renderer.js', 'js/screen-capture.js', 'css/designer.css']) {
    assert.equal(fs.existsSync(path.join(FC, f)), false, f);
  }
  const policy = read('tests', 'i18n', 'policy.js');
  assert.doesNotMatch(policy, /designer\.(html|js|css)|template-renderer|screen-capture/, 'no exception is left for a file that is gone');
});

test('/designer, /designer.html and /designer/ land on the Studio, keeping the airport they asked for', async () => {
  const entry = (await import(pathToFileURL(path.join(ROOT, 'worker-entry.js')).href)).default;
  const asked = [];
  const env = { ASSETS: { fetch: async (req) => { asked.push(new URL(req.url).pathname); return new Response('Not Found', { status: 404 }); } } };
  for (const host of ['https://fids.orionconnected.com', 'https://yqm.orionconnected.com', 'https://www.orionconnected.com']) {
    for (const p of ['/designer', '/designer.html', '/designer/']) {
      for (const q of ['', '?ap=YHZ']) {
        asked.length = 0;
        const r = await entry.fetch(new Request(host + p + q), env, { waitUntil() {} });
        assert.equal(r.status, 302, host + p + q);
        assert.equal(r.headers.get('Location'), host + '/studio/' + q, host + p + q);
        assert.equal(r.headers.get('Cache-Control'), 'no-store');
        assert.deepEqual(asked, [], 'the asset server is not asked');
      }
    }
  }
  // nothing else moves: a page that only looks like it goes on to the site
  asked.length = 0;
  const other = await entry.fetch(new Request('https://fids.orionconnected.com/designers'), env, { waitUntil() {} });
  assert.equal(other.status, 404);
  assert.deepEqual(asked, ['/designers']);
});

test('the Studio opens for the airport of the link, of the address, or of this browser, never for an airport called FIDS', () => {
  const at = (host, search, kept) => Airports.resolve(host, search, kept).iata;
  // the link names it (the menu, the settings page, the old /designer?ap=)
  assert.equal(at('fids.orionconnected.com', '?ap=YHZ'), 'YHZ');
  assert.equal(at('yqm.orionconnected.com', '?ap=yhz'), 'YHZ', '?ap= wins, as on the boards');
  assert.equal(Airports.resolve('fids.orionconnected.com', '?ap=YHZ').source, 'query');
  // the address names it
  assert.equal(at('yqm.orionconnected.com', ''), 'YQM');
  assert.equal(at('yhz.orionconnected.ca', ''), 'YHZ');
  // a site of ours that names none: the airport this browser last showed, else Moncton
  for (const host of ['fids.orionconnected.com', 'www.orionconnected.com', 'app.orionconnected.app', 'studio.orionconnected.com']) {
    assert.equal(at(host, ''), 'YQM', host);
    assert.equal(at(host, '', 'yhz'), 'YHZ', host);
  }
  // before, as it was: a local preview by ?airport=, never on a host of another
  assert.equal(at('127.0.0.1', '?airport=yhz'), 'YHZ');
  assert.equal(at('example.com', '?airport=yhz'), 'YQM');
  // our own labels are the boards' own list (js/host-airport.js RESERVED)
  const host = read('fids-current', 'js', 'host-airport.js');
  const list = new Function('return ' + /var RESERVED = (\[[\s\S]*?\]);/.exec(host)[1])();
  assert.deepEqual(Array.from(Airports.RESERVED), list);
  // the Studio page asks with the airport the boards keep in this browser
  assert.match(STUDIO, /Airports\.resolve\(location\.hostname, location\.search, rememberedAirport\(\)\)/);
  assert.match(lift(STUDIO, 'rememberedAirport'), /sessionStorage\.getItem\('fids_airport'\) \|\| localStorage\.getItem\('fids_airport'\)/);
});

// ═══ THE BOARDS ══════════════════════════════════════════════════════════

test('a board ignores a template kept in its browser: nothing reads it, so the board and its top bar stay', () => {
  for (const page of ['fids.html', 'gids.html', 'bids.html', 'traffic.html', 'index.html', 'rotate.html', 'screen.html', 'tour.html']) {
    const html = read('fids-current', page);
    assert.doesNotMatch(html, /template-renderer|screen-capture|designer\.(js|html)/, page);
  }
  for (const f of fs.readdirSync(path.join(FC, 'js')).filter((n) => n.endsWith('.js'))) {
    const src = fs.readFileSync(path.join(FC, 'js', f), 'utf8');
    // a key of the Designer named in code (a comment may tell the history)
    assert.doesNotMatch(src, /['"]fids_template_assigned|['"]fids_templates['"]|['"]fids_display_gate:/, f);
    assert.doesNotMatch(src, /fidsTemplateRoot|captureScreenToTemplate/, f);
  }
  // the row a template read went with it; the board reads its own
  assert.doesNotMatch(CORE, /window\.fidsShownRow =/);
  // the menu bar is built whatever the browser holds (menubar.js reads no template)
  assert.doesNotMatch(read('fids-current', 'js', 'menubar.js'), /template/i);
  // a TV whose line names a Studio design still goes to the player
  assert.match(lift(CORE, '_fidsScreenDrift'), /studio\/player\.html/);
});

// ═══ THE MENUS ═══════════════════════════════════════════════════════════

test('the old staff menu carries one link, Open the Display Studio, for the airport of the board', () => {
  assert.doesNotMatch(MENU_SHOWN, /designer\.html|Template Designer|dgnCaptureBtn|Copy this screen/);
  const links = MENU_HTML.match(/<a [^>]*id="cuStudioLink"[^>]*>/g) || [];
  assert.equal(links.length, 1);
  assert.match(links[0], /href="studio\/"/);
  assert.match(links[0], /target="_blank"/);
  assert.match(links[0], /rel="noopener"/);
  assert.match(links[0], /data-sec="look-adv"/, 'for editors, as the Designer was');
  assert.match(MENU_HTML, /<span class="studio-menu-card-title">Open the Display Studio<\/span>/);
  assert.match(read('fids-current', 'css', 'menu.css'), /\.studio-menu-card \{/);
  assert.doesNotMatch(read('fids-current', 'css', 'menu.css'), /dgn-/);
  // its address, made when it is pressed
  const ctx = { document: { getElementById: () => null }, sessionStorage: mem(), localStorage: mem() };
  vm.createContext(ctx);
  vm.runInContext(lift(MENU, 'cuStudioAddress') + '\n' + lift(MENU, '_cuWireStudioLink'), ctx);
  assert.equal(ctx.cuStudioAddress(), 'studio/', 'no airport known: the Studio decides');
  ctx.localStorage.setItem('fids_airport', 'yhz');
  assert.equal(ctx.cuStudioAddress(), 'studio/?ap=YHZ');
  ctx.document.getElementById = (id) => (id === 'apSel' ? { value: 'yqm' } : null);
  assert.equal(ctx.cuStudioAddress(), 'studio/?ap=YQM', 'the board shown wins');
  ctx.document.getElementById = (id) => (id === 'apSel' ? { value: 'Y"><x' } : null);
  assert.equal(ctx.cuStudioAddress(), 'studio/', 'nothing but letters and digits reaches the address');
  // wired on the link, before the browser follows it
  ctx.document.getElementById = (id) => (id === 'apSel' ? { value: 'YHZ' } : null);
  const heard = {};
  const a = { href: 'studio/', setAttribute(k, v) { this[k] = v; }, addEventListener(e, f) { heard[e] = f; } };
  ctx._cuWireStudioLink({ querySelector: (s) => (s === '#cuStudioLink' ? a : null) });
  assert.equal(a.href, 'studio/?ap=YHZ');
  ctx.document.getElementById = (id) => (id === 'apSel' ? { value: 'YUL' } : null);
  heard.pointerdown();
  assert.equal(a.href, 'studio/?ap=YUL', 'a board that changed airport opens that one');
  assert.ok(heard.click && heard.focus);
  assert.match(MENU, /_cuWireStudioLink\(container\);/, 'wired when the menu is put in the page');
});

test('the settings page Design section is one link to the Studio, for the airport chosen there', () => {
  assert.doesNotMatch(SETTINGS, /open-designer|BOARDS \+ 'designer'/);
  assert.match(SETTINGS, /sub: 'Display Studio', view: designView/);
  assert.match(lift(SETTINGS, 'studioAddress'), /return BOARDS \+ 'studio\/\?ap=' \+ encodeURIComponent\(code\);/);
  const view = lift(SETTINGS, 'designView');
  assert.match(view, /el\('a', \{ id: 'open-studio', href: studioAddress\(code\), target: '_blank', rel: 'noopener noreferrer' \}, 'Open the Display Studio in a new tab'\)/);
  assert.equal((view.match(/el\('a', /g) || []).length, 1, 'one link');
});

test('the gate block controls beside it still work: on and off, up and down, reset', () => {
  assert.match(MENU_HTML, /<div id="cuGidsBlocks"/);
  assert.match(MENU_HTML, /onclick="cuResetGidsBlocks\(\)">Reset blocks</);
  const from = MENU.indexOf('(function _cuGidsBlocksUI()');
  const to = MENU.indexOf('})();', from) + 5;
  assert.ok(from > 0 && to > from);
  const DEFAULT = () => ({ order: ['aircraft', 'media', 'map'], enabled: { aircraft: true, media: true, map: true } });
  let saved = DEFAULT();
  let rebuilds = 0;
  const host = { innerHTML: '' };
  const ctx = {
    document: { getElementById: (id) => (id === 'cuGidsBlocks' ? host : null) },
    requestGateRebuild: () => { rebuilds++; },
    GIDSBlocks: {
      get: () => JSON.parse(JSON.stringify(saved)),
      set: (c) => { saved = JSON.parse(JSON.stringify(c)); },
      reset: () => { saved = DEFAULT(); },
      fromScreen: () => false
    }
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(MENU.slice(from, to), ctx);
  ctx.cuRenderGidsBlocks();
  assert.equal((host.innerHTML.match(/type="checkbox"/g) || []).length, 3);
  assert.match(host.innerHTML, /Aircraft info[\s\S]*Advertisement[\s\S]*Map &amp; weather|Aircraft info[\s\S]*Advertisement[\s\S]*Map & weather/);
  ctx.cuToggleGidsBlock('media');
  assert.equal(saved.enabled.media, false, 'off');
  ctx.cuMoveGidsBlock('map', -1);
  assert.deepEqual(saved.order, ['aircraft', 'map', 'media'], 'up');
  ctx.cuMoveGidsBlock('aircraft', 1);
  assert.deepEqual(saved.order, ['map', 'aircraft', 'media'], 'down');
  ctx.cuMoveGidsBlock('map', -1);
  assert.deepEqual(saved.order, ['map', 'aircraft', 'media'], 'the first stays first');
  ctx.cuResetGidsBlocks();
  assert.deepEqual(saved, DEFAULT(), 'reset');
  assert.equal(rebuilds, 4, 'the gate is rebuilt after each change');
});

// ═══ WHAT THE STUDIO TOOK OVER ═══════════════════════════════════════════

function context(extra) {
  return Object.assign({
    airport: { iata: 'YQM', name: 'Moncton' }, family: 'fids', language: 'en',
    clock: { time: '5:35 PM', time24: '17:35', date: 'Thursday, December 17', minutes: 1055 },
    rows: { departures: [['AC 7995', 'Toronto (YYZ)', '4', '5:50 PM', 'Boarding']], arrivals: [['PD 2293', 'Ottawa', '2', '6:10 PM', 'Landed']] },
    weather: {}, nowMs: 0, strictWords: true, editing: false
  }, extra || {});
}
const mod = (type, props) => ({ id: 'm1', type, enabled: true, order: 1, props: props || {}, layout: { x: 10, y: 10, w: 30, h: 20 } });

test('the six align buttons, the snap step and the guides of the editor', () => {
  const box = {};
  vm.createContext(box);
  vm.runInContext(lift(STUDIO, 'alignedLayout') + '\nthis.alignedLayout = alignedLayout;', box);
  const L = { x: 10, y: 20, w: 30, h: 40 };
  const where = (w) => JSON.parse(JSON.stringify(box.alignedLayout(L, w)));
  assert.deepEqual(where('left'), { x: 0, y: 20, w: 30, h: 40 });
  assert.deepEqual(where('center'), { x: 35, y: 20, w: 30, h: 40 });
  assert.deepEqual(where('right'), { x: 70, y: 20, w: 30, h: 40 });
  assert.deepEqual(where('top'), { x: 10, y: 0, w: 30, h: 40 });
  assert.deepEqual(where('middle'), { x: 10, y: 30, w: 30, h: 40 });
  assert.deepEqual(where('bottom'), { x: 10, y: 60, w: 30, h: 40 });
  assert.match(STUDIO, /\['left', '⇤ Left'\], \['center', '↔ Centre'\], \['right', 'Right ⇥'\], \['top', '⤒ Top'\], \['middle', '↕ Middle'\], \['bottom', 'Bottom ⤓'\]/);
  assert.match(STUDIO, /commitLayout\(module, clampLayout\(alignedLayout\(effective\.layout, button\.dataset\.align\), moduleKeepsSafe\(module\)\)\);/, 'the safe area still holds');
  // the snap step: 0.5 % as before, off, or 5 to 50 pixels of the canvas
  const snapBox = { documentModel: { canvas: { width: 1920, height: 1080 } }, snapStep: '0.5%' };
  vm.createContext(snapBox);
  vm.runInContext(lift(STUDIO, 'snap') + '\nthis.snap = snap;', snapBox);
  assert.equal(snapBox.snap(10.3, 'x'), 10.5);
  snapBox.snapStep = 'off';
  assert.equal(snapBox.snap(10.337, 'x'), 10.34);
  snapBox.snapStep = '50';
  assert.equal(snapBox.snap(10, 'x'), 10.42, '200 px is 4 steps of 50 px');
  assert.equal(snapBox.snap(10, 'y'), 9.26, 'the height is its own: 100 px, 2 steps of 50');
  assert.match(STUDIO_PAGE, /<select id="studioSnap"[^>]*><option value="0\.5%">0\.5 %<\/option><option value="off">Off<\/option><option value="5">5 px<\/option><option value="10">10 px<\/option><option value="20">20 px<\/option><option value="50">50 px<\/option><\/select>/);
  assert.match(STUDIO, /const SNAP_STEPS = \['0\.5%', 'off', '5', '10', '20', '50'\];/);
  // the guides: an edge or a centre near another one, or the canvas centre, goes there
  const guideBox = { GUIDE_PULL: 0.6, guideLines: () => [0, 50, 100, 20, 35, 50] };
  vm.createContext(guideBox);
  vm.runInContext(lift(STUDIO, 'pullToGuide') + '\nthis.pullToGuide = pullToGuide;', guideBox);
  const centre = guideBox.pullToGuide(34.6, 30, 'x', 'm1');
  assert.equal(centre.start, 35, 'its centre on the canvas centre');
  assert.equal(centre.line, 50);
  assert.ok(Math.abs(centre.distance - 0.4) < 1e-9);
  assert.equal(guideBox.pullToGuide(41, 30, 'x', 'm1'), null, 'nothing near: no guide');
  const left = guideBox.pullToGuide(19.7, 8, 'x', 'm1');
  assert.equal(left.start, 20, 'its left edge on the other module\'s left');
  assert.match(lift(STUDIO, 'pointerLayout'), /if \(guideX\) layout\.x = guideX\.start;/);
  assert.match(lift(STUDIO, 'onCanvasPointerMove'), /showGuides\(pointerState\.guides\);/);
});

test('a picture: corner radius and opacity, as the box has them', () => {
  const html = Render.moduleContent(mod('image', { src: '/assets/x.png', radius: 2, opacity: 60 }), context());
  assert.match(html, /border-radius:2cqw/);
  assert.match(html, /opacity:0\.6/);
  const plain = Render.moduleContent(mod('image', { src: '/assets/x.png' }), context());
  assert.doesNotMatch(plain, /border-radius|opacity/, 'nothing added when none is set');
  assert.match(Render.moduleContent(mod('image', { src: '/assets/x.png', radius: 99, opacity: 1 }), context()), /border-radius:20cqw;opacity:0\.05/, 'held in range');
});

test('a clock: 24 hours in every language when chosen, the language on screen otherwise', () => {
  assert.match(Render.moduleContent(mod('clock', {}), context()), />5:35 PM</);
  assert.match(Render.moduleContent(mod('clock', { clock24: true }), context()), />17:35</);
  assert.match(Render.moduleContent(mod('clock', { clock24: true }), context({ clock: { time: '5:35 PM', date: '' } })), />5:35 PM</, 'an older player without the form keeps its time');
  const player = read('fids-current', 'js', 'studio-player.js');
  assert.match(player, /time24 = BoardStrings\.time\(shown, lang, timezone, \{ clock24: true \}\);/);
  assert.match(player, /return \{ time: time, time24: time24, date: date, minutes: minutes \};/);
});

test('an ad: its pictures in turn, by the clock, with the words typed for them', () => {
  const pictures = ['/assets/a.png', '/assets/b.png', 'https://pub-e392224bda1a4096843ed05df504ca91.r2.dev/media-library/c.webp'];
  const shown = (ms, props) => /<img src="([^"]+)"/.exec(Render.moduleContent(mod('advertisement', Object.assign({ images: pictures, seconds: 10 }, props)), context({ nowMs: ms })))[1];
  assert.equal(shown(0), pictures[0]);
  assert.equal(shown(10000), pictures[1]);
  assert.equal(shown(25000), pictures[2]);
  assert.equal(shown(30000), pictures[0], 'and round again');
  // no greeting over a picture nobody captioned; typed words sit on it, in the language on screen
  const bare = Render.moduleContent(mod('advertisement', { images: pictures }), context());
  assert.doesNotMatch(bare, /mod-band/);
  const fr = Render.moduleContent(mod('advertisement', { images: pictures, headline: Object.fromEntries(NINE.map((l) => [l, 'H-' + l])) }), context({ language: 'fr' }));
  assert.match(fr, /<b>H-fr<\/b>/);
  // a picture the server would not keep is never drawn
  assert.deepEqual(Render.adPictures({ images: ['data:image/png;base64,AAAA', 'javascript:alert(1)', '/assets/a".png', '/assets/../x.png', '/assets/ok.png'] }), ['/assets/ok.png']);
  // none: the ad as it was
  assert.match(Render.moduleContent(mod('advertisement', {}), context()), /preview-ad/);
  // the player and the editor turn it
  assert.match(read('fids-current', 'js', 'studio-player.js'), /if \(module\.type === 'advertisement'\) return Render\.adPictures\(module\.props \|\| \{\}\)\.length > 1;/);
  assert.match(STUDIO, /if \(module\.type === 'advertisement'\) return Render\.adPictures\(module\.props \|\| \{\}\)\.length > 1;/);
});

test('the canvas background: a colour and a picture under every module, nothing when unset', () => {
  const doc = Schema.newDocument({ family: 'fids' });
  assert.doesNotMatch(Render.canvasHTML(doc, context({ scene: 'default' })), /cm-backdrop/, 'a design made before keeps its look');
  doc.canvas.background = '#123456';
  doc.canvas.backgroundImage = '/assets/sky.jpg';
  doc.canvas.backgroundFit = 'tile';
  const html = Render.canvasHTML(doc, context({ scene: 'default' }));
  assert.ok(html.indexOf('cm-backdrop') < html.indexOf('canvas-module'), 'under the modules');
  assert.match(html, /background-color:#123456;/);
  assert.match(html, /background-image:url\(&quot;\/assets\/sky\.jpg&quot;\)/);
  assert.match(html, /background-repeat:repeat/);
  for (const [fit, css] of [['cover', 'background-size:cover'], ['contain', 'background-size:contain'], ['center', 'background-size:auto;background-repeat:no-repeat'], ['bogus', 'background-size:cover']]) {
    assert.match(Render.backdropHTML({ backgroundImage: '/assets/sky.jpg', backgroundFit: fit }), new RegExp(css.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), fit);
  }
  assert.equal(Render.backdropHTML({ backgroundImage: '/assets/x.jpg");background:url(https://e.example/' }), '', 'nothing that could leave the url()');
  assert.equal(Render.backdropHTML({ background: 'red;position:fixed' }), '');
});

test('{flight.airline} and {gate}: two of the Designer placeholders, kept', () => {
  const page = globalThis;
  const before = page.FIDS_SHARED_AIRLINE;
  page.FIDS_SHARED_AIRLINE = { AC: 'Air Canada' };
  try {
    assert.equal(Render.resolveTokens('{flight.airline} · {gate}', context()), 'Air Canada · 4');
    assert.equal(Render.resolveTokens('{gate}', context({ gate: '7' })), '7', 'the gate of a gate TV');
    assert.equal(Render.resolveTokens('{flight.airline}', context({ rows: { departures: [['ZZ 1', 'X', '—', '', 'On time']], arrivals: [] } })), '', 'no name, never the bare code');
  } finally { page.FIDS_SHARED_AIRLINE = before; }
  assert.ok(Render.tokenReference().includes('flight.airline') && Render.tokenReference().includes('gate'));
});

// ── the server keeps them, and nothing else ───────────────────────────────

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

test('the server keeps an ad\'s pictures, a 24-hour clock and the canvas background, and refuses what it must', async () => {
  const worker = await import(pathToFileURL(path.join(ROOT, 'workers', 'fids-proxy.js')).href);
  const kv = fakeKv();
  const salt = crypto.randomBytes(16);
  kv.m.set('user:admin', JSON.stringify({ password: { alg: 'pbkdf2-sha256', salt: salt.toString('base64'), iterations: 1000,
    hash: crypto.pbkdf2Sync(PASS, salt, 1000, 32, 'sha256').toString('base64') }, role: 'admin', displayName: 'admin', createdAt: '2026-01-01T00:00:00.000Z' }));
  const env = { FIDS_USERS: kv, JWT_SECRET: crypto.randomBytes(24).toString('hex') };
  const call = async (method, p, body, token) => {
    const headers = { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.9' };
    if (token) headers.Authorization = 'Bearer ' + token;
    const res = await worker.default.fetch(new Request('https://fids-proxy.test' + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env, { waitUntil() {}, passThroughOnException() {} });
    return { status: res.status, json: await res.json().catch(() => null) };
  };
  const token = (await call('POST', '/auth/login', { username: 'admin', password: PASS })).json.token;
  assert.ok(token);
  let n = 0;
  const save = async (edit) => {
    const doc = Schema.newDocument({ id: 'took-over-' + (++n), family: 'fids', name: 'Took over ' + n });
    edit(doc);
    // one write a second per key on the real store: each design is its own
    return call('PUT', '/api/studio/designs/YQM/' + doc.id, { document: doc }, token);
  };
  const ad = (doc) => doc.modules.find((m) => m.type === 'advertisement');
  const ok = await save((doc) => {
    ad(doc).props = { images: ['/assets/a.png', '/logos/b.svg'], seconds: 500, surface: 'glass' };
    doc.modules.push({ id: 'clock-1', type: 'clock', enabled: true, order: 9, props: { clock24: true }, layout: { x: 1, y: 1, w: 10, h: 10 } });
    doc.modules.push({ id: 'pic-1', type: 'image', enabled: true, order: 10, props: { src: '/assets/a.png', radius: 3, opacity: 40 }, layout: { x: 1, y: 1, w: 10, h: 10 } });
    Object.assign(doc.canvas, { background: '#102030', backgroundImage: '/assets/sky.jpg', backgroundFit: 'tile' });
  });
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  const kept = ok.json.document;
  assert.deepEqual(ad(kept).props, { images: ['/assets/a.png', '/logos/b.svg'], seconds: 120, surface: 'glass' }, 'the seconds held in range');
  assert.deepEqual(kept.modules.find((m) => m.id === 'clock-1').props, { clock24: true });
  assert.deepEqual(kept.modules.find((m) => m.id === 'pic-1').props, { src: '/assets/a.png', radius: 3, opacity: 40 });
  assert.equal(kept.canvas.background, '#102030');
  assert.equal(kept.canvas.backgroundImage, '/assets/sky.jpg');
  assert.equal(kept.canvas.backgroundFit, 'tile');
  // unset stays unset; a fit that is not one of the four is cover
  const none = await save(() => {});
  assert.equal(none.status, 200);
  assert.equal('background' in none.json.document.canvas || 'backgroundImage' in none.json.document.canvas, false);
  const fit = await save((doc) => { doc.canvas.backgroundImage = '/assets/sky.jpg'; doc.canvas.backgroundFit = 'stretch'; });
  assert.equal(fit.json.document.canvas.backgroundFit, 'cover');
  // refused, with the reason
  for (const [edit, why] of [
    [(doc) => { ad(doc).props = { images: ['data:image/png;base64,AAAA'] }; }, /pasted into the design/],
    [(doc) => { ad(doc).props = { images: Array.from({ length: 9 }, (_, i) => '/assets/' + i + '.png') }; }, /8 pictures at most/],
    [(doc) => { ad(doc).props = { images: '/assets/a.png' }; }, /a list of pictures/],
    [(doc) => { ad(doc).props = { images: ['https://e.example/x.png'] }; }, /asset library or the media library/],
    [(doc) => { doc.canvas.backgroundImage = 'data:image/png;base64,AAAA'; }, /pasted into the design/],
    [(doc) => { doc.canvas.background = 'red'; }, /colour written like/],
    [(doc) => { doc.modules.push({ id: 'clock-2', type: 'clock', props: { clock24: 'yes' }, layout: {} }); }, /true or false/]
  ]) {
    const r = await save(edit);
    assert.equal(r.status, 400, String(edit));
    assert.match(JSON.stringify(r.json), why);
  }
});

// ── and what was dropped on purpose stays out ─────────────────────────────

test('what was dropped on purpose stays out: no map, no per-element font, no renamed statuses, no screen copy', () => {
  const RENDER = read('fids-current', 'js', 'studio-render.js');
  assert.doesNotMatch(RENDER, /L\.map\(|tileLayer/, 'no map in a design (the gate board draws its own)');
  assert.doesNotMatch(RENDER, /fontFamily|font-family/, 'the boards\' own fonts, so every language has its letters');
  assert.doesNotMatch(RENDER, /remarksMap|statusColors/, 'statuses keep the boards\' nine-language words and colours');
  assert.doesNotMatch(read('workers', 'fids-proxy.js'), /remarksMap|statusColors|fontFamily: \{/);
  assert.doesNotMatch(MENU_SHOWN, /captureScreenToTemplate|Copy this screen/);
  assert.doesNotMatch(MENU, /captureScreenToTemplate|dgnCaptureBtn/);
});
