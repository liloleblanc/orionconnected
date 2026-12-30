'use strict';

// v24305 — THE LAST FIX RIGHT OVER THE RUNWAY END.
//
// Moncton gate 4, AC1986, 2026-12-30 00:30: the last position came within 93 m
// of the runway 24 threshold, at 550 ft. _runwayFinalPath answered "no runway"
// for any fix that close, so the glide and the dashed line fell back to the
// straight line to the airport pin, and the aeroplane was drawn over the trees
// and left in the grass while the real one touched down on 24. The same hole
// sat at 5,824 of the 6,004 runway ends in the table, and a second one within
// 0.3 nm of the airport's own reference point, which usually lies beside a
// runway. Both now go on down the runway and land.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, 'fids-current', 'js', f), 'utf8');
const CORE = read('fids-core.js');
function fnSource(name) {
  const at = CORE.indexOf('function ' + name + '(');
  assert.ok(at >= 0, name + ' must exist');
  let i = CORE.indexOf('{', at), depth = 0;
  for (; i < CORE.length; i++) {
    if (CORE[i] === '{') depth++;
    else if (CORE[i] === '}' && --depth === 0) return CORE.slice(at, i + 1);
  }
  throw new Error('no end for ' + name);
}
const RWCTX = {};
vm.runInNewContext(read('airport-runways.js').replace('var AIRPORT_RUNWAYS', 'this.AIRPORT_RUNWAYS'), RWCTX);
const RUNWAYS = RWCTX.AIRPORT_RUNWAYS;
const COORDS = (() => { const w = {}; vm.runInNewContext(read('airport-coords.js'), { window: w }); return w.AIRPORT_COORDS; })();
const NAMES = ['_gcNm', '_gcBrgDeg', '_gcDestPt', '_gcFullRoute', '_rwPlaneSpec', '_rwCommitted', '_runwayFinalPath', '_gateOnFinal', '_gateLands'];
const state = { trk: null };
const G = new Function('AIRPORT_RUNWAYS', '_gateHeading', 'window', NAMES.map(fnSource).join('\n') +
  '\nreturn {' + NAMES.map((n) => n.replace(/^_/, '') + ':' + n).join(',') + '};')(
  RUNWAYS, (b) => (state.trk === null ? b : state.trk), { _gateInbound: {} });
const M = 1852, turn = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
// a fix `m` metres along the landing direction from the threshold (minus: before it)
const along = (t, h, m) => G.gcDestPt(t, m < 0 ? (h + 180) % 360 : h, Math.abs(m) / M);
function ask(p, D, ap, trk, ft) {
  state.trk = trk;
  const r = G.runwayFinalPath(p, D, ap);
  if (!r) return { r: null, lands: false };
  const n = r.length;
  return { r, rw: r.rw, lands: G.gateLands(p, r.rw, n >= 3 ? r[n - 2] : null, n >= 3 ? r[n - 1] : null, ft === undefined ? 550 : ft) };
}

const YQM = COORDS.YQM, T24 = [46.1262, -64.66766], F24 = [46.10599, -64.6943];
const H24 = G.gcBrgDeg(T24, F24);

test('AC1986: a last fix within 93 m of the 24 threshold lands on 24, track known or not', () => {
  for (const trk of [H24, null]) {
    for (const m of [-150, -90, -60, -30, 0, 30, 60, 90, 150]) {
      const a = ask(along(T24, H24, m), YQM, 'YQM', trk);
      assert.ok(a.r, m + ' m: a runway, not the pin');
      assert.ok(G.gcNm(a.rw.t, T24) < 0.01, m + ' m: runway 24');
      assert.equal(a.lands, true, m + ' m: and it lands');
    }
  }
});

test('from over the threshold the line goes straight on to the touchdown point, on the centreline', () => {
  const p = along(T24, H24, -40), a = ask(p, YQM, 'YQM', H24);
  assert.equal(a.r.length, 2, 'the fix and the touchdown point: no way back to the threshold');
  const end = a.r[1], d = G.gcNm(T24, end) * M, off = (G.gcBrgDeg(T24, end) - H24) * Math.PI / 180;
  assert.ok(Math.abs(d * Math.sin(off)) < 2, 'on the centreline');
  assert.ok(d * Math.cos(off) > 200 && d * Math.cos(off) < 600, 'touchdown ' + Math.round(d) + ' m in');
  assert.ok(!a.rw.past, 'the roll-out starts from the touchdown point, as from any other final');
  assert.ok(G.gcNm(end, YQM) > 0.3, 'nowhere near the airport pin');
});

test('a go-around over the threshold, or another heading, does not land', () => {
  const p = along(T24, H24, 0);
  assert.equal(ask(p, YQM, 'YQM', (H24 + 90) % 360).lands, false, 'crossing the runway end');
  state.trk = H24;
  const climbing = new Function('AIRPORT_RUNWAYS', '_gateHeading', 'window', NAMES.map(fnSource).join('\n') + '\nreturn { path: _runwayFinalPath, lands: _gateLands };')(
    RUNWAYS, () => H24, { _gateInbound: { _liveVs: 1500 } });
  const r = climbing.path(p, YQM, 'YQM');
  assert.equal(climbing.lands(p, r.rw, null, null, 700), false, 'climbing away');
});

test('beside the reference point: down the runway it is on; no track, off the runway or high overhead, nothing new', () => {
  // a fix over a runway within 0.3 nm of the reference point, at every airport that has one
  let n = 0;
  for (const ap of Object.keys(RUNWAYS)) {
    const D = COORDS[ap];
    if (!D) continue;
    for (const r of RUNWAYS[ap]) {
      const t = [r[0], r[1]], f = [r[2], r[3]], len = G.gcNm(t, f) * M, h = G.gcBrgDeg(t, f);
      if (len < 1500) continue;
      const p = along(t, h, len * 0.45);
      if (!(G.gcNm(p, D) < 0.28)) continue;
      const a = ask(p, D, ap, h);
      if (!a.r) continue;   // two runways crossing at that very spot: no guess
      n++;
      assert.ok(turn(a.rw.hdg, h) < 25, ap + ': the way it is flying');
      assert.equal(ask(p, D, ap, h, 9000).lands, false, ap + ': overhead at 9,000 ft');
      assert.equal(ask(p, D, ap, null).r, null, ap + ': no track, no guess');
    }
  }
  assert.ok(n > 1000, 'airports where it holds: ' + n);
  const off = G.gcDestPt(YQM, 0, 0.05);
  assert.equal(ask(off, YQM, 'YQM', 10).r, null, 'over the grass at Moncton, across every runway: none');
});

test('across the table: over any runway end, flown its way, a fix is never sent to the airport pin', () => {
  let ends = 0, lost = 0, held = 0;
  for (const ap of Object.keys(RUNWAYS)) {
    const D = COORDS[ap];
    if (!D) continue;
    for (const r of RUNWAYS[ap]) {
      for (const [t, f] of [[[r[0], r[1]], [r[2], r[3]]], [[r[2], r[3]], [r[0], r[1]]]]) {
        if (G.gcNm(t, f) < 0.5) continue;
        const h = G.gcBrgDeg(t, f);
        for (const m of [-80, -40, 0, 40, 80]) {
          ends++;
          const a = ask(along(t, h, m), D, ap, h);
          if (!a.r) lost++;
          else if (!a.lands) held++;
        }
      }
    }
  }
  assert.ok(ends > 25000, 'fixes checked: ' + ends);
  assert.equal(lost, 0, 'sent to the pin');
  assert.ok(held / ends < 0.005, 'runway known but not landed: ' + held + ' of ' + ends);
});
