'use strict';

// v23492 — the session token has a DURABLE copy (localStorage, added v23170) and
// a per-TAB mirror (sessionStorage). Reading only the mirror means a second tab
// is signed in for one part of the board and signed OUT for another. That is
// the state hit once: videos and pictures could not be added at all while
// signed in as an admin with a valid token.
//
// v24285 — the media writes of the boards went with the old menu to the
// settings page, and their token reader with them. Every reader left on a
// board still takes the durable copy first: fidsSession in fids-core.js and
// _acGetToken in menu.js (the one save the board menu still makes, the colour
// sets this browser holds).

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..', 'fids-current', 'js');
const core = fs.readFileSync(path.join(root, 'fids-core.js'), 'utf8');
const menu = fs.readFileSync(path.join(root, 'menu.js'), 'utf8');

const body = (src, head) => {
  const at = src.indexOf(head);
  assert.ok(at >= 0, head);
  return src.slice(at, src.indexOf('\n}\n', at) + 2);
};

test('every token reader of a board takes the durable copy first', () => {
  const fn = body(core, 'function fidsSession()');
  const l = fn.indexOf("localStorage.getItem('fids_token')"), s = fn.indexOf("sessionStorage.getItem('fids_token')");
  assert.ok(l >= 0 && l < s, 'fidsSession: the durable copy must be preferred over the per-tab mirror');
  assert.match(fn, /return _fidsTokenSession\(l, ended\) \|\| _fidsTokenSession\(s, ended\);/, 'and judged first');
  // the menu asks the same helper
  assert.match(body(menu, 'function _acGetToken()'), /var s = fidsSession\(\); return s \? s\.token : null;/);
  assert.doesNotMatch(core, /function _fidsAuthToken\(/, 'the token reader of the old media writes is gone with them');
});

test('no board path reads the per-tab mirror alone', () => {
  // A line that reads the mirror reads the durable copy on the same line, the
  // durable one first, or is the second half of a pair of reads whose first
  // half is the durable copy.
  for (const [name, src] of [['fids-core.js', core], ['menu.js', menu]]) {
    const offenders = src.split('\n')
      .map((line, i) => [i + 1, line])
      .filter(([, line]) => /sessionStorage\.getItem\('fids_token'\)/.test(line))
      .filter(([, line]) => !/localStorage\.getItem\('fids_token'\)/.test(line));
    assert.deepEqual(offenders, [], `${name} still reads the per-tab token alone at ${offenders.map(([n]) => n).join(', ')}`);
  }
});

test('the admin check of the board menu is durable too', () => {
  // v24200 — the role is the role of the session token (_menuIsAdmin ->
  // fidsSignedInRole -> fidsSession), and fidsSession reads the durable copy
  // first. v24285 — the admin tabs (Stock pictures, Media, Users) are gone.
  const from = menu.indexOf('function _menuIsAdmin()');
  assert.ok(from >= 0);
  assert.match(menu.slice(from, from + 300), /fidsSignedInRole\(\) === 'admin'/);
  assert.doesNotMatch(menu, /smTabMedia|smUsersMoved|smMediaMoved|smTabAirport/);
});
