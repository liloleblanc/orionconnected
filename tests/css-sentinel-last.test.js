// Each guarded stylesheet ends with its sentinel rule, and the board checks
// the sheets again while it runs (fids-core.js, GATE STYLESHEET GUARD).
// A sentinel that is not the last rule passes for a copy cut short after it
// (display-overrides.css had 24,000 lines after its own until v24283).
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

test('every guarded sheet ends with its sentinel, at the height the guard asks for', () => {
  const core = read('js/fids-core.js');
  const guards = [...core.matchAll(/\{ href: '([a-z-]+\.css)',\s*cls: '([a-z0-9-]+)',\s*h: (\d+)/g)];
  assert.ok(guards.length >= 2, 'the guard lists its sheets');
  for (const [, href, cls, h] of guards) {
    const rule = lastRule(read('css/' + href));
    assert.match(rule, new RegExp('^\\.' + cls + '\\s*\\{\\s*height:\\s*' + h + 'px !important;\\s*\\}$'), href + ' must end with .' + cls + ' { height: ' + h + 'px }');
    assert.equal(read('css/' + href).split('.' + cls).length - 1, 1, href + ' holds its sentinel once');
  }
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
