'use strict';

// v24270 — THE FIRST CARD OF THE STREAM TOUR (tour.html) speaks the languages of
// the airport it announces from its first second. The card asked a board in one
// of its frames; after a restart no board had loaded yet, so the first card
// spoke English alone, at a Québec airport too. It asks the store now, the rule
// boardLangsFor() in fids-core.js gives out.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const TOUR = fs.readFileSync(path.join(ROOT, 'fids-current/tour.html'), 'utf8');
const CORE = fs.readFileSync(path.join(ROOT, 'fids-current/js/fids-core.js'), 'utf8');
const STORE = require('../fids-current/js/board-strings.js');

const at = TOUR.indexOf('function langsFor(code) {');
const SRC = TOUR.slice(at, TOUR.indexOf('\n      }\n', at) + 8);
const langsFor = (cardLangs) => new Function('BoardStrings', 'cardLangs', SRC + '; return langsFor;')(STORE, cardLangs);

test('the first card speaks the languages of its airport, with no board loaded', () => {
  assert.ok(at > 0);
  const first = langsFor(null);
  assert.deepEqual(first('YUL'), ['fr', 'en'], 'French leads in Québec');
  assert.deepEqual(first('YQM'), ['en', 'fr']);
  assert.deepEqual(first('SJU'), ['en', 'es'], 'never French in San Juan');
  for (const c of ['YUL', 'YQM', 'SJU', 'HND', 'FRA', 'GRU']) assert.deepEqual(first(c), STORE.pairLangs(STORE.defaultLangs(c), c), c);
  // the boards behind the card ask the same rule
  assert.match(CORE, /function boardLangsFor\(iata\) \{\s*return BoardStrings\.defaultLangs\(iata\);\s*\}/);
  // and the card has every language the rule can give
  const from = TOUR.indexOf('var CARD_LABELS = {');
  const labels = new Function(TOUR.slice(from, TOUR.indexOf('};', from) + 2) + '; return CARD_LABELS;')();
  assert.deepEqual(Object.keys(labels).sort(), Array.from(STORE.LANGS).sort());
});

test('languages named in the address still come first, French leading in Québec', () => {
  assert.deepEqual(langsFor(['en', 'es'])('YQM'), ['en', 'es']);
  assert.deepEqual(langsFor(['en', 'fr'])('YUL'), ['fr', 'en']);
});
