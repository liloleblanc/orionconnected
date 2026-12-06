'use strict';

// v24140 — the Safari first-load test switch in fids.html is inert unless the
// address carries ?wk=, and each key takes away exactly one layer of the table.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const HTML = fs.readFileSync(path.join(__dirname, '..', 'fids-current', 'fids.html'), 'utf8');

function block() {
  const at = HTML.indexOf('SAFARI FIRST-LOAD TEST SWITCH');
  assert.ok(at > 0, 'the switch is in fids.html');
  const open = HTML.lastIndexOf('<script>', at);
  const close = HTML.indexOf('</script>', at);
  assert.ok(HTML.indexOf('</head>', close) - close < 20, 'it is the last thing in the head, after every stylesheet');
  assert.ok(HTML.lastIndexOf('<link rel="stylesheet"', open) > 0 && HTML.indexOf('<link rel="stylesheet"', close) < 0, 'no stylesheet after it');
  return HTML.slice(open + 8, close);
}

function run(search, vendor) {
  const added = [];
  const head = { children: [], appendChild(n) { added.push(n); this.children.push(n); n.parentNode = this; }, get lastElementChild() { return this.children[this.children.length - 1]; } };
  const ctx = {
    URLSearchParams,
    location: { search },
    navigator: vendor === undefined ? undefined : { vendor },
    setInterval: () => 0, setTimeout: () => 0,
    document: {
      head, documentElement: head, body: null,
      createElement: (t) => ({ tag: t, textContent: '', setAttribute() {} }),
      addEventListener() {}, getElementById: () => null,
    },
  };
  vm.createContext(ctx);
  vm.runInContext(block(), ctx);
  const st = added.find((n) => n.tag === 'style');
  return st ? st.textContent : null;
}

test('without ?wk= the switch does nothing at all', () => {
  assert.equal(run(''), null);
  assert.equal(run('?mode=live&ap=YQM'), null);
  assert.equal(run('?mode=live&ap=YQM&nomobile=1'), null);
});

test('none is the board as it is: an empty sheet, the tag only', () => {
  assert.equal(run('?wk=none'), '');
});

test('each key takes away one layer, and b takes all six', () => {
  const clip = run('?wk=clip');
  assert.match(clip, /#fidsTable thead th:first-child,[\s\S]*th:last-child \{ clip-path: none !important; -webkit-clip-path: none !important; \}/);
  assert.doesNotMatch(clip, /position: static|filter: none/);
  assert.match(run('?wk=wm'), /fids-airline-wordmark\[data-code\] \{ transform: none !important; position: static !important; top: auto !important; \}/);
  assert.match(run('?wk=tile'), /\.full-logo \{ position: static !important; top: auto !important; \}/);
  assert.match(run('?wk=hover'), /tr:active \{ filter: none !important; transform: none !important; transition: none !important; \}/);
  // v24204 — the bar between city and code, and the dimmed first time of a
  // row with a new one, dim by colour, never by opacity
  const sep = run('?wk=sep');
  assert.match(sep, /\.dest-iata-sep \{ opacity: 1 !important; -webkit-text-fill-color: color-mix\(in srgb, currentColor 50%, transparent\) !important; \}/);
  assert.doesNotMatch(sep, /td-time-sched|clip-path|position: static/);
  const time = run('?wk=time');
  assert.match(time, /td\.td-time-sched\.is-revised \{ opacity: 1 !important; \}/);
  assert.match(time, /tr:not\(\.row-delayed\):not\(\.row-cancelled\):not\(\.row-diverted\):not\(\.row-final\):not\(\.row-departed\):not\(\.row-arrived\):not\(\.row-gate-closed\) td\.td-time-sched\.is-revised \{ -webkit-text-fill-color: color-mix\(in srgb, currentColor 75%, transparent\) !important; \}/);
  assert.doesNotMatch(time, /dest-iata-sep|clip-path/);
  const b = run('?ap=YQM&wk=b');
  for (const k of ['clip-path: none', 'transform: none !important; position: static', '.full-logo { position: static', 'filter: none', '.dest-iata-sep { opacity: 1', 'is-revised { opacity: 1']) assert.ok(b.includes(k), 'b carries ' + k);
  // At the specificity ceiling, so source order decides any tie and the sheet is kept last:
  // every selector of every rule carries the prefix (v24204: some rules have one selector).
  const sels = b.split('}').map((r) => r.split('{')[0]).filter((x) => x.trim()).flatMap((x) => x.split(',\n'));
  assert.equal(sels.length, 13, "clip 2, wm 2, tile 3, hover 3, sep 1, time 2");
  for (const x of sels) assert.ok((x.match(/:not\(#_\)/g) || []).length >= 260, 'prefixed: ' + x.slice(-60));
});

test('v24145: an Apple engine runs b by default, with no corner tag; other engines and ?wk=none are untouched', () => {
  const safari = run('?mode=live&ap=YQM', 'Apple Computer, Inc.');
  assert.equal(safari, run('?wk=b'), 'the default in Safari is exactly the tested b');
  assert.equal(run('', 'Google Inc.'), null);
  assert.equal(run('', ''), null);
  assert.equal(run('?wk=none', 'Apple Computer, Inc.'), '', 'none still gives the board as it was');
  assert.match(block(), /var tag = function \(\) \{\s*if \(auto\) return;/);
});

test('v24204: the keys run are kept for fids-core.js, and fids-core.js lays the +1 out only with the time key', () => {
  assert.match(block(), /head\.appendChild\(st\);\s*if \(typeof window !== 'undefined'\) window\.__fidsWk = \{ all: all, keys: keys \};/);
  const CORE = fs.readFileSync(path.join(__dirname, '..', 'fids-current', 'js', 'fids-core.js'), 'utf8');
  const fnAt = CORE.indexOf('function _fidsWkKey(k)');
  assert.ok(fnAt > 0, '_fidsWkKey is in fids-core.js');
  const fnSrc = CORE.slice(fnAt, CORE.indexOf('\n}', fnAt) + 2);
  const key = (w, k) => { const c = { window: w }; vm.createContext(c); vm.runInContext(fnSrc + '; this.r = _fidsWkKey(' + JSON.stringify(k) + ');', c); return c.r; };
  assert.equal(key({}, 'time'), false, 'no switch, no key (Chrome, the gate and belt pages)');
  assert.equal(key({ __fidsWk: { all: true, keys: ['b'] } }, 'time'), true, 'b runs every key');
  assert.equal(key({ __fidsWk: { all: false, keys: ['sep'] } }, 'time'), false);
  assert.equal(key({ __fidsWk: { all: false, keys: ['time'] } }, 'time'), true);
  assert.equal(key({ __fidsWk: { all: false, keys: ['none'] } }, 'sep'), false, 'none is the board as it was');
  const constAt = CORE.indexOf('const _FIDS_DAYPLUS_FLAT');
  const consts = CORE.slice(constAt, CORE.indexOf('function updateTicker', constAt));
  const styles = (flat) => { const c = { _fidsWkKey: () => flat }; vm.createContext(c); vm.runInContext(consts.replace(/const /g, 'var '), c); return c; };
  const hung = styles(false), laid = styles(true);
  assert.match(hung.FIDS_DAYPLUS_HOST, /position:relative !important/);
  assert.match(hung.FIDS_DAYPLUS_STYLE, /^position:absolute !important;left:100% !important/);
  assert.doesNotMatch(laid.FIDS_DAYPLUS_HOST, /position/, 'in Safari the host is not positioned');
  assert.match(laid.FIDS_DAYPLUS_STYLE, /^position:static !important;vertical-align:middle !important;/);
  assert.doesNotMatch(laid.FIDS_DAYPLUS_STYLE, /absolute|left:100%/);
  for (const s of [hung.FIDS_DAYPLUS_STYLE, laid.FIDS_DAYPLUS_STYLE]) assert.match(s, /font-size:0\.72em !important;[\s\S]*-webkit-text-fill-color:#ffffff !important;[\s\S]*border-radius:999px/, 'the same white pill either way');
  assert.match(CORE, /if \(_fidsWkKey\('sep'\)\) sep\.style\.removeProperty\('opacity'\);\s*else sep\.style\.setProperty\('opacity', '0\.45', 'important'\);/);
});
