'use strict';

// WHY THIS EXISTS
//
// v24191. A rotation that opened on a gate whose flight was boarding or on
// final call (rotate.html?ap=YQM&mode=demo&langs=en,fr&rotate=gids,fids&dwell=20)
// held that gate for the cap of the rotator, 140 s at a dwell of 20 s, instead
// of leaving after its dwell (about 34 s for a gate that runs its ads). The
// rotator leaves a gate only on a boundary the gate posts ({ocGateBoundary:
// true}), and the gate posted one only from the tick of its ad deck.
// startGateAds starts that deck only when it finds the centre panel
// (#gateAdCarousel), and the takeovers (NOW BOARDING, FINAL CALL, GATE CLOSED,
// the countdown before boarding) are drawn without it, as are the screens with
// no departure (the empty gate, an arrival at the door, a gate change notice).
// Measured headless on main v24187 on Nov 27 2026: WS3340 boarding at gate 1
// and AC8658 on final call at gate 2, in three runs. A gate that turned into a
// takeover after its deck had started was not affected: the deck keeps ticking
// and posts on every retry.
//
// Pinned here, on the shipped code (lifted out of fids-core.js by brace
// matching) and a virtual clock: the boot of the gate screen as gids.html runs
// it. Without its deck the gate posts a boundary every slide length (the 22 s
// floor of the deck) and the rotator leaves after its dwell. A gate that runs
// its deck posts exactly what it posted before, all from the deck. One source
// at a time, nothing on a wall display, nothing once the gate screen is left.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..', 'fids-current');
const CORE = fs.readFileSync(path.join(root, 'js', 'fids-core.js'), 'utf8');
const ROT = fs.readFileSync(path.join(root, 'rotate.html'), 'utf8');
const TOUR = fs.readFileSync(path.join(root, 'tour.html'), 'utf8');
const GIDS = fs.readFileSync(path.join(root, 'gids.html'), 'utf8');

// The end of the block that opens at the first brace after `start`, skipping
// comments and strings (the matcher of gate-centre-cards.test.js).
function braceFrom(src, start, what) {
  assert.ok(start >= 0, what + ' must exist');
  let i = src.indexOf('{', start);
  let depth = 0;
  for (; i < src.length; i++) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') { i = src.indexOf('\n', i); if (i < 0) break; continue; }
    if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i) + 1; continue; }
    if (c === '"' || c === "'" || c === '`') {
      const q = c;
      for (i++; i < src.length; i++) {
        if (src[i] === '\\') { i++; continue; }
        if (src[i] === q) break;
      }
      continue;
    }
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  throw new Error('could not find the end of ' + what);
}
function fnSource(name) {
  const at = CORE.indexOf('\nfunction ' + name + '(');
  assert.ok(at >= 0, name + ' must be declared at the top level of fids-core.js');
  return braceFrom(CORE, at + 1, name);
}
function lift(src, re, what) {
  const m = src.match(re);
  assert.ok(m, what + ': ' + String(re));
  return m[0];
}

// The deck as shipped: its state, then everything from its timer to stopGateAds
// (startGateAds, the first real ad, and whatever the gate posts without a deck).
const DECK_VARS = (() => {
  const a = CORE.indexOf('\nvar _gateAdTimer = null;');
  const b = CORE.indexOf('\nvar _gateAdTurnNow = null;', a);
  assert.ok(a > 0 && b > a, 'the state of the deck');
  return CORE.slice(a, b + '\nvar _gateAdTurnNow = null;'.length);
})();
const DECK = (() => {
  const a = CORE.indexOf('\nfunction _restartGateAdsTimer() {');
  const b = CORE.indexOf('\nfunction stopGateAds() {', a);
  assert.ok(a > 0 && b > a, 'the deck, from its timer to stopGateAds');
  return CORE.slice(a, b + 1) + braceFrom(CORE, b + 1, 'stopGateAds');
})();
// The two places the gate screen asks for its deck: the switch to the gate
// screen (the boot of gids.html, after its data lands, before any gate is
// drawn) and the paint of a gate that has a flight.
const BOOT_LINE = lift(fnSource('changeScreenType'),
  /if \(val !== 'gate'\) \{ if \(typeof stopGateAds==='function'\) stopGateAds\(\); \} else \{ if \(typeof startGateAds==='function' && !_gateAdTimer\) startGateAds\(\); \}/,
  'changeScreenType asks for the deck on the gate screen while none runs');
const DRAW_LINE = lift(fnSource('renderDedicatedScreen'),
  /if \(screenType === 'gate' && typeof startGateAds==='function'\) \{ startGateAds\(\); \}/,
  'the paint of a gate with a flight asks for the deck');

const SLIDE_MS = 22000;   // the shortest hold the deck gives a slide (pinned below)
const BOOT = 2500;        // the gate frame loads and its data lands, after the rotator showed it
const END = 140000;

// A gate page on a virtual clock. `rotator` false is a wall display (the page
// is the top window). The carousel exists only while `deck(true)` says so.
function gatePage(opts) {
  const o = Object.assign({ rotator: true }, opts);
  let now = 0, seq = 0;
  const timers = new Map();
  const setT = (fn, ms) => { const id = ++seq; timers.set(id, { id, fn, due: now + Math.max(0, Number(ms) || 0) }); return id; };
  const clearT = (id) => { timers.delete(id); };
  const posts = [];
  const win = { addEventListener() {}, parent: { postMessage(msg, origin) { posts.push({ t: now, msg, origin }); } } };
  win.self = win;
  win.top = o.rotator ? { name: 'rotate.html' } : win;
  const carousel = { firstChild: null, children: [], style: {}, offsetWidth: 0, querySelector: () => null };
  let hasCarousel = false;
  const paints = [];
  const ctx = vm.createContext({
    window: win,
    document: {
      getElementById: (id) => (id === 'gateAdCarousel' && hasCarousel ? carousel : null),
      querySelector: () => null
    },
    setTimeout: setT, clearTimeout: clearT, clearInterval: clearT,
    requestAnimationFrame: (fn) => setT(fn, 16),
    getComputedStyle: () => ({ position: 'relative' }),
    screenType: 'gate',
    renderGateAd: (i) => { paints.push({ t: now, i }); },
    _buildGateAdSlideList: () => [{ type: 'ad' }, { type: 'bigcraft' }, { type: 'ad' }],
    _getGateAdTotalSlots: () => 3,
    _getGateAdSlideAt: (i) => ({ type: 'ad', i }),
    _getGateAdDwellMs: () => 15000,
    _preloadGateAdMediaForSlide: () => {},
    getGateAds: () => [],
    startDestinationVideoScheduler: () => {},
    stopDestinationVideoScheduler: () => {},
    console
  });
  vm.runInContext(DECK_VARS + '\n' + DECK, ctx, { filename: 'fids-core.js (deck)' });
  const page = {
    ctx, posts, paints,
    get now() { return now; },
    runTo(T) {
      for (;;) {
        let next = null;
        for (const t of timers.values()) {
          if (t.due <= T && (!next || t.due < next.due || (t.due === next.due && t.id < next.id))) next = t;
        }
        if (!next) break;
        timers.delete(next.id);
        now = next.due;
        next.fn();
      }
      now = T;
      return page;
    },
    deck(on) { hasCarousel = !!on; return page; },
    screen(type) {
      ctx.screenType = type;
      vm.runInContext('(function (val) {\n' + BOOT_LINE + '\n})(' + JSON.stringify(type) + ');', ctx);
      return page;
    },
    draw() { vm.runInContext(DRAW_LINE, ctx); return page; },
    times() { return posts.map((p) => p.t); }
  };
  return page;
}

// rotate.html and tour.html: the gate leaves on the first boundary at or after
// its dwell, else at the cap. Both are read from the pages themselves.
function limits(src, dwell) {
  const at = src.indexOf("var GATE = 'gids.html';");
  assert.ok(at > 0, 'the gate timing block');
  const block = src.slice(at, at + 400);
  const min = lift(block, /var minMs = [^;]+;/, 'minMs');
  const max = lift(block, /var maxMs = [^;]+;/, 'maxMs');
  const r = vm.runInNewContext('var dwell = ' + dwell + ';\n' + min + '\n' + max + '\n[minMs, maxMs];');
  return { minMs: r[0], maxMs: r[1] };
}
function leavesAt(times, slotStart, lim) {
  const t = times.find((x) => x - slotStart >= lim.minMs);
  return (t === undefined || t - slotStart > lim.maxMs) ? slotStart + lim.maxMs : t;
}
const every = (from, step, until) => { const out = []; for (let t = from; t <= until; t += step) out.push(t); return out; };

test('the rotators leave a gate only on its boundary at or after the dwell, or at the cap', () => {
  assert.match(ROT, /if \(seq\[idx\] === GATE && \(Date\.now\(\) - slotStart\) >= minMs\) advance\(\);/);
  assert.match(ROT, /if \(seq\[idx\] === GATE\) \{\s*if \(elapsed >= maxMs\) advance\(\);/);
  assert.match(TOUR, /if \(seq\[idx\] === GATE && \(Date\.now\(\) - slotStart\) >= minMs\) advanceScene\(\);/);
  assert.match(TOUR, /if \(seq\[idx\] === GATE\) \{\s*if \(elapsed >= maxMs\) advanceScene\(\);/);
  assert.deepEqual(limits(ROT, 20), { minMs: 20000, maxMs: 140000 }, 'a dwell of 20 s has a cap of 140 s');
  assert.deepEqual(limits(TOUR, 20), limits(ROT, 20));
  // gids.html asks for the gate screen once its data is in, before the pick
  assert.match(GIDS, /if \(typeof changeScreenType === 'function'\) changeScreenType\('gate'\);\s*setTimeout\(function\(\) \{\s*var sel = document\.getElementById\('subScreenSel'\);/);
});

test('a rotation that opens on a boarding or final call gate leaves after its dwell, not at the cap', () => {
  const lim = limits(ROT, 20);
  // the rotator shows the gate at once; the gate boots, then draws the takeover
  const g = gatePage().runTo(BOOT).screen('gate').runTo(BOOT + 300).deck(false).draw().runTo(END);
  const t = g.times();
  assert.ok(t.length > 0, 'the gate posted no boundary in 140 s: the rotator holds it to its cap');
  assert.deepEqual(t, every(BOOT + SLIDE_MS, SLIDE_MS, END), 'a boundary every slide length, from the switch to the gate screen');
  for (const p of g.posts) {
    assert.equal(JSON.stringify(p.msg), '{"ocGateBoundary":true}', 'the message the rotators read');
    assert.equal(p.origin, '*');
  }
  const left = leavesAt(t, 0, lim);
  assert.ok(left < lim.maxMs, 'left at ' + left + ' ms, the cap is ' + lim.maxMs);
  assert.ok(left <= BOOT + lim.minMs + SLIDE_MS, 'within one slide of its dwell: ' + left + ' ms');
  assert.equal(left, BOOT + SLIDE_MS);
  // the same at a longer dwell: the first boundary at or after it
  assert.equal(leavesAt(t, 0, limits(ROT, 60)), BOOT + 3 * SLIDE_MS);
  assert.equal(g.paints.length, 0, 'nothing is painted into a centre panel that is not there');
});

test('a gate with no departure at its door (the empty gate, an arrival, a gate change) posts the same way', () => {
  // those screens never ask for the deck: the switch to the gate screen did
  const g = gatePage().runTo(BOOT).screen('gate').runTo(END);
  assert.deepEqual(g.times(), every(BOOT + SLIDE_MS, SLIDE_MS, END));
  assert.equal(leavesAt(g.times(), 0, limits(ROT, 20)), BOOT + SLIDE_MS);
});

test('a gate that runs its ads posts exactly what it did before, all from the deck', () => {
  // the switch to the gate screen comes before the first gate is drawn, so it
  // finds no centre panel; the paint of the gate brings the deck 300 ms later
  const g = gatePage().runTo(BOOT).screen('gate').runTo(BOOT + 300).deck(true).draw().runTo(END);
  const start = BOOT + 300;
  // the deck ticks on its slide (22 s) and turns 10 ms after posting
  assert.deepEqual(g.times(), every(start + SLIDE_MS, SLIDE_MS + 10, END), 'only the ticks of the deck');
  assert.ok(g.paints.length >= 6, 'and the deck turns its slides');
  // a deck that runs from the first call (no switch first) posts the same
  const h = gatePage().deck(true).runTo(start).draw().runTo(END);
  assert.deepEqual(h.times(), g.times());
});

test('a gate that turns into a takeover after its deck started keeps the deck as its only source', () => {
  const g = gatePage().runTo(BOOT).screen('gate').runTo(BOOT + 300).deck(true).draw()
    .runTo(30000).deck(false).draw().runTo(END);
  const start = BOOT + 300;
  const first = start + SLIDE_MS, second = first + SLIDE_MS + 10;
  // as before: the tick that finds no centre panel posts and retries each second
  assert.deepEqual(g.times(), [first].concat(every(second, 1000, END)));
  assert.ok(!g.ctx._gateNoDeckTimer, 'no second clock beside the deck');
});

test('when the takeover ends and the deck starts, the deck takes over: one source at a time', () => {
  const g = gatePage().runTo(BOOT).screen('gate').runTo(BOOT + 300).deck(false).draw()
    .runTo(50000).deck(true).draw().runTo(END);
  const t = g.times();
  assert.deepEqual(t, [BOOT + SLIDE_MS, BOOT + 2 * SLIDE_MS].concat(every(50000 + SLIDE_MS, SLIDE_MS + 10, END)));
  for (let i = 1; i < t.length; i++) assert.ok(t[i] - t[i - 1] >= SLIDE_MS, 'never two sources at once: ' + t.join(', '));
  assert.ok(!g.ctx._gateNoDeckTimer, 'the clock has stopped');
});

test('a wall display posts nothing, with or without its deck', () => {
  const a = gatePage({ rotator: false }).runTo(BOOT).screen('gate').runTo(BOOT + 300).draw().runTo(END);
  assert.deepEqual(a.times(), []);
  assert.ok(!a.ctx._gateNoDeckTimer, 'no clock on a wall display');
  const b = gatePage({ rotator: false }).runTo(BOOT).screen('gate').runTo(BOOT + 300).deck(true).draw().runTo(END);
  assert.deepEqual(b.times(), []);
  assert.ok(b.paints.length >= 6, 'its deck runs as before');
});

test('leaving the gate screen stops the boundaries; coming back starts them again', () => {
  const g = gatePage().runTo(BOOT).screen('gate').runTo(BOOT + 300).draw()
    .runTo(30000).screen('main').runTo(60000);
  assert.deepEqual(g.times().filter((t) => t > 30000), [], 'nothing while the screen is not a gate');
  assert.ok(!g.ctx._gateNoDeckTimer, 'the clock ended at its next beat');
  g.screen('gate').runTo(END);
  assert.deepEqual(g.times(), [BOOT + SLIDE_MS].concat(every(60000 + SLIDE_MS, SLIDE_MS, END)));
});

test('the slide length is the floor the deck holds each slide, and the new comments carry no apostrophes or braces', () => {
  const tick = fnSource('_restartGateAdsTimer');
  assert.match(tick, /dwell = Math\.max\(22000, dwell\);/);
  assert.match(tick, /initDwell = Math\.max\(22000, initDwell\);/);
  const v = lift(CORE, /\nvar _GATE_NODECK_BOUNDARY_MS = [^;]+;/, 'the slide length of the clock');
  assert.equal(vm.runInNewContext(v + '\n_GATE_NODECK_BOUNDARY_MS;'), 22000);
  assert.equal(SLIDE_MS, 22000);
  // the clock starts where the deck would, on the path that finds no centre panel
  const start = fnSource('startGateAds');
  assert.match(start, /var el = document\.getElementById\('gateAdCarousel'\);\s*(\/\/[^\n]*\n\s*)*if \(!el\) \{ _gateBoundaryWithoutDeck\(\); return; \}/);
  // the brace and quote matchers of other tests read these comments
  const a = CORE.indexOf('// v24191');
  const b = CORE.indexOf('\nfunction startGateAds() {', a);
  assert.ok(a > 0 && b > a, 'the block sits before startGateAds');
  const notes = (CORE.slice(a, b) + '\n' + start).split('\n').filter((l) => /^\s*\/\//.test(l)).join('\n');
  assert.ok(notes.length > 200, 'the block says why');
  assert.doesNotMatch(notes, /['{}]/);
});
