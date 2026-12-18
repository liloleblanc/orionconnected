'use strict';

// v24248 — THE CONSOLE LIGHT OR DARK SWITCH THEMES ONLY THE CONSOLE.
//
// The moon and sun of the old staff menu save their choice in this browser
// (localStorage fids_console_theme). The gate and baggage day and night
// (_gateDayNightTheme in fids-core.js, and the phone gate root in
// gids-mobile-nav.js) read that key first, so one press held the phone gate
// and baggage screens of that browser light or dark at every hour, for
// visitors too and after sign-out; the first-frame scripts of the boards, the
// opener and the picker read it too. Now only the console reads it: the gate
// and baggage screens follow the sun at the airport (fids-sun.js, the day or
// night it stamps on the page), and the night look of the airport (#1262,
// the airport record) never sees it.
//
// These run the real functions, lifted from the files, against stand-ins.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const FC = path.resolve(__dirname, '..', 'fids-current');
const read = (f) => fs.readFileSync(path.join(FC, f), 'utf8');
const CORE = read('js/fids-core.js');
const MENU = read('js/menu.js');
const NAV = read('js/gids-mobile-nav.js');

// From a head to the brace that closes the first brace after it, past strings,
// comments and regular expressions in the lifted functions.
function lift(src, name) {
  const m = new RegExp('(^|\\n)function ' + name + '\\(').exec(src);
  assert.ok(m, 'must define ' + name);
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
function store(init) {
  const m = new Map(Object.entries(init || {}));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), _m: m };
}
function el(id) {
  const attrs = new Map();
  return {
    id, attrs, style: { setProperty(k, v) { this[k] = v; } }, textContent: '', title: '',
    getAttribute: (n) => (attrs.has(n) ? attrs.get(n) : null),
    setAttribute: (n, v) => attrs.set(n, String(v)),
    removeAttribute: (n) => attrs.delete(n)
  };
}
// a clock fixed at an hour of the machine (the hour fallback reads getHours)
function fixedDate(hour) {
  const Real = Date;
  return class extends Real {
    constructor(...a) { if (a.length) super(...a); else { super(); this.setHours(hour, 0, 0, 0); } }
    static now() { return new Real().setHours(hour, 0, 0, 0); }
  };
}

// ── the gate and baggage day and night (fids-core.js) ──────────────────────
function gateTheme({ console: c, daynight, hour = 12, search = '' }) {
  const html = el('html');
  if (daynight) html.setAttribute('data-daynight', daynight);
  const ctx = vm.createContext({
    localStorage: store(c ? { fids_console_theme: c } : {}), document: { documentElement: html },
    window: { location: { search } }, URLSearchParams, Date: fixedDate(hour)
  });
  vm.runInContext(lift(CORE, '_gateDayNightTheme'), ctx);
  return vm.runInContext('_gateDayNightTheme()', ctx);
}

test('the console key no longer changes a gate or baggage screen: the sun at the airport decides', () => {
  for (const c of [null, 'light', 'dark']) {
    assert.equal(gateTheme({ console: c, daynight: 'night', hour: 12 }), 'dark', 'night at the airport, console ' + c + ': dark');
    assert.equal(gateTheme({ console: c, daynight: 'day', hour: 3 }), 'light', 'day at the airport, console ' + c + ': light');
    // before the sun has answered: the hour, still not the console
    assert.equal(gateTheme({ console: c, hour: 3 }), 'dark', 'console ' + c + ' at 03:00');
    assert.equal(gateTheme({ console: c, hour: 14 }), 'light', 'console ' + c + ' at 14:00');
    // a pinned light board keeps its light gate (kiosk and stream screens)
    assert.equal(gateTheme({ console: c, daynight: 'night', search: '?theme=mist' }), 'light');
  }
  const body = lift(CORE, '_gateDayNightTheme');
  assert.doesNotMatch(body, /fids_console_theme/, 'the function never reads the console key');
  // both phone surfaces still ask it
  assert.ok(lift(CORE, 'renderMobileGateHtml').includes('_gateDayNightTheme()'));
  assert.ok(lift(CORE, 'renderMobileBaggageHtml').includes('_gateDayNightTheme()'));
});

// ── the phone gate root (gids-mobile-nav.js) ───────────────────────────────
function navTheme({ console: c, daynight, hour = 12, withCore = true }) {
  const html = el('html');
  if (daynight) html.setAttribute('data-daynight', daynight);
  const wrap = el('wrap');
  const document = {
    documentElement: html, readyState: 'complete', body: {},
    querySelector: (s) => (s === '.g8-wrap' ? wrap : null), getElementById: () => null,
    createElement: () => el('x'), addEventListener() {}
  };
  const win = {
    document, localStorage: store(c ? { fids_console_theme: c } : {}), location: { search: '' }, URLSearchParams,
    matchMedia: () => ({ matches: false }), addEventListener() {}, Date: fixedDate(hour),
    MutationObserver: class { observe() {} }
  };
  win.window = win;
  const ctx = vm.createContext(win);
  if (withCore) { vm.runInContext(lift(CORE, '_gateDayNightTheme'), ctx); }
  vm.runInContext(NAV, ctx);
  return wrap.getAttribute('data-theme');
}

test('the phone gate root follows the gate day and night, never the console key', () => {
  for (const c of [null, 'light', 'dark']) {
    for (const withCore of [true, false]) {
      assert.equal(navTheme({ console: c, daynight: 'night', withCore }), 'dark', 'console ' + c + ' at night' + (withCore ? '' : ' (no core)'));
      assert.equal(navTheme({ console: c, daynight: 'day', hour: 2, withCore }), 'light', 'console ' + c + ' by day');
      assert.equal(navTheme({ console: c, hour: 2, withCore }), 'dark', 'console ' + c + ', the hour');
    }
  }
  assert.doesNotMatch(NAV, /getItem\(['"]fids_console_theme['"]\)/);
});

// ── the first frame of every page that read it ─────────────────────────────
const PAGES = ['fids.html', 'gids.html', 'bids.html', 'traffic.html', 'index.html', 'picker.html'];
function headTheme(page, ls) {
  const html = read(page);
  const head = html.slice(0, html.indexOf('</head>'));
  const script = [...head.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script\b[^>]*>/gi)].map((m) => m[1]).find((s) => s.includes("getItem('fids_boot_ground')"));
  assert.ok(script, page + ': the first-frame theme script');
  const root = el('html');
  const ctx = vm.createContext({ localStorage: store(ls), sessionStorage: store(), document: { documentElement: root }, Date: fixedDate(12) });
  vm.runInContext(script, ctx);
  return JSON.stringify([...root.attrs.entries()].sort()) + JSON.stringify(root.style);
}

test('the first frame of the boards, the opener and the picker is the same whatever the console says', () => {
  for (const page of PAGES) {
    for (const ground of [null, 'rgb(13,77,139)', 'rgb(240,244,248)']) {
      const base = ground ? { fids_boot_ground: ground } : {};
      const none = headTheme(page, base);
      for (const c of ['light', 'dark']) {
        assert.equal(headTheme(page, Object.assign({ fids_console_theme: c }, base)), none, page + ', ground ' + ground + ', console ' + c);
      }
    }
    // the theme follows the ground a board recorded: dark ground, dark; light ground, light
    assert.match(headTheme(page, { fids_console_theme: 'light', fids_boot_ground: 'rgb(13,77,139)' }), /"data-theme","dark"/, page);
    assert.match(headTheme(page, { fids_console_theme: 'dark', fids_boot_ground: 'rgb(240,244,248)' }), /"data-theme","light"/, page);
    assert.match(headTheme(page, { fids_console_theme: 'light' }), /"data-theme","dark"/, page + ': nothing recorded, dark (never a white first frame)');
  }
});

test('only the console reads the key', () => {
  const files = [];
  const walk = (d) => {
    for (const f of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, f.name);
      if (f.isDirectory()) { if (!['logos', 'data', 'textures', 'node_modules'].includes(f.name)) walk(p); }
      else if (/\.(js|html)$/.test(f.name)) files.push(p);
    }
  };
  walk(FC);
  const readers = files.filter((f) => /getItem\(\s*['"]fids_console_theme['"]\s*\)/.test(fs.readFileSync(f, 'utf8'))).map((f) => path.relative(FC, f));
  assert.deepEqual(readers, ['js/menu.js'], 'the console is the one reader');
});

// ── the console still follows it ───────────────────────────────────────────
function consoleRun(saved, hour) {
  const ids = { overlayMenu: el('overlayMenu'), smThemeToggleIcon: el('smThemeToggleIcon'), smThemeToggle: el('smThemeToggle') };
  const html = el('html');
  const ls = store(saved ? { fids_console_theme: saved } : {});
  const ctx = vm.createContext({ localStorage: ls, document: { documentElement: html, getElementById: (id) => ids[id] || null }, Date: fixedDate(hour) });
  for (const n of ['_smGetSavedTheme', '_smTimeOfDayTheme', 'smApplyTheme', 'smToggleTheme', '_smInitTheme']) vm.runInContext(lift(MENU, n), ctx);
  vm.runInContext('_smInitTheme()', ctx);
  return { ids, html, ls, ctx };
}

test('the console still follows its own moon and sun', () => {
  const d = consoleRun('dark', 12);
  assert.equal(d.ids.overlayMenu.getAttribute('data-theme'), 'dark', 'a saved dark console opens dark at noon');
  assert.equal(d.html.getAttribute('data-console-theme'), 'dark', 'and what it opens outside itself (menu.css tokens)');
  vm.runInContext('smToggleTheme()', d.ctx);
  assert.equal(d.ids.overlayMenu.getAttribute('data-theme'), 'light');
  assert.equal(d.ls.getItem('fids_console_theme'), 'light', 'the switch keeps its choice');
  const l = consoleRun('light', 2);
  assert.equal(l.ids.overlayMenu.getAttribute('data-theme'), 'light', 'a saved light console opens light at 02:00');
  const n = consoleRun(null, 2);
  assert.equal(n.ids.overlayMenu.getAttribute('data-theme'), 'dark', 'nothing saved: the hour');
  // the console's own tokens reach no board element (menu.css, menu.html, menu.js only)
  for (const f of fs.readdirSync(path.join(FC, 'css'))) {
    if (f === 'menu.css') continue;
    assert.doesNotMatch(fs.readFileSync(path.join(FC, 'css', f), 'utf8'), /data-console-theme|var\(--console-/, 'css/' + f);
  }
});

// ── the airport night look (#1262) never sees the console key ──────────────
test('the console key never changes the airport night look', () => {
  const run = (c) => {
    const ctx = vm.createContext({
      localStorage: store(c ? { fids_console_theme: c } : {}), window: {},
      AP: { YQM: { tz: 'America/Moncton' } },
      _airportConfigCache: { YQM: { dayNight: { enabled: true, day: '', night: 'tus-teal-deep', dayStart: '00:00', nightStart: '00:01' } },
        YHZ: { dayNight: { enabled: true, day: 'mist', night: 'tus-teal-deep', dayStart: '00:01', nightStart: '00:00' } } }
    });
    vm.runInContext('var FIDS_DN_LOOKS = [\'\', \'tus-teal\', \'tus-teal-deep\', \'mist\', \'custom\'];\nvar FIDS_DN_TIME = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;', ctx);
    for (const n of ['_fidsDayNightOf', 'fidsDayNight', '_fidsDayNightPeriod', '_fidsDayNightTheme']) vm.runInContext(lift(CORE, n), ctx);
    return vm.runInContext('JSON.stringify([fidsDayNight("YQM"), _fidsDayNightTheme(fidsDayNight("YQM"), "YQM"), fidsDayNight("YHZ")])', ctx);
  };
  const none = run(null);
  assert.equal(run('light'), none);
  assert.equal(run('dark'), none);
  assert.match(none, /tus-teal-deep/, 'the schedule is read from the airport record');
  for (const n of ['_fidsDayNightOf', 'fidsDayNight', '_fidsDayNightPeriod', '_fidsDayNightTheme', 'applyAirportConfigToBoard']) {
    assert.doesNotMatch(lift(CORE, n), /fids_console_theme/, n);
  }
  // the constants the lift above repeats are the ones in the file
  assert.ok(CORE.includes("var FIDS_DN_LOOKS = ['', 'tus-teal', 'tus-teal-deep', 'mist', 'custom'];"));
  assert.ok(CORE.includes('var FIDS_DN_TIME = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;'));
});
