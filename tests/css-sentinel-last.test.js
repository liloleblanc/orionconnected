// The board checks its style sheets again while it runs (fids-core.js,
// GATE STYLESHEET GUARD), by measuring a sentinel rule of each sheet.
// gate-display.css keeps its sentinel as its very last rule, so a copy cut
// short anywhere fails the probe. display-overrides.css keeps its sentinel
// where it is: many tests read the end of that file as the last block
// written (weather-card-airline-look among them).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..', 'fids-current');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const lastRule = (css) => {
  const body = css.replace(/\/\*[\s\S]*?\*\//g, '').trim();
  const end = body.lastIndexOf('}');
  const start = body.lastIndexOf('}', end - 1);
  return body.slice(start + 1, end + 1).trim();
};

test('the gate sheet ends with its sentinel, and each guarded sheet holds its sentinel once', () => {
  const core = read('js/fids-core.js');
  const guards = [...core.matchAll(/\{ href: '([a-z-]+\.css)',\s*cls: '([a-z0-9-]+)',\s*h: (\d+)/g)];
  assert.ok(guards.length >= 2, 'the guard lists its sheets');
  for (const [, href, cls, h] of guards) {
    const css = read('css/' + href);
    assert.equal(css.split('.' + cls).length - 1, 1, href + ' holds its sentinel once');
    assert.match(css, new RegExp('\\.' + cls + '\\s*\\{\\s*height:\\s*' + h + 'px !important;\\s*\\}'), href + ': .' + cls + ' { height: ' + h + 'px }');
  }
  assert.match(lastRule(read('css/gate-display.css')), /^\.g8-css-sentinel\s*\{\s*height:\s*7px !important;\s*\}$/, 'gate-display.css ends with its sentinel');
});

test('the guard checks again while the page runs, not only in the first 12 s', () => {
  const core = read('js/fids-core.js');
  const at = core.indexOf('GATE STYLESHEET GUARD');
  const end = core.indexOf('MAP ENGINE GUARD', at);
  const guard = core.slice(at, end);
  assert.match(guard, /addEventListener\('fids-screen-type-change', function \(\) \{ setTimeout\(_check, 1500\); \}\)/);
  assert.match(guard, /addEventListener\('visibilitychange'/);
  assert.match(guard, /setInterval\(_check, 60000\)/);
  assert.match(guard, /if \(g\.tries >= 3\) return;/, 'still three new copies at most');
  assert.match(guard, /function _check\(\) \{\s*if \(!_canProbe\(\)\) return;/, 'no verdict from a page that is not being drawn');
});
