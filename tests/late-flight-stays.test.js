'use strict';
// A FLIGHT MORE THAN THREE HOURS LATE STAYS ON THE BOARD (v24312).
//
// Every row left every screen three hours past its schedule, whatever the
// airport said. Tried on the live Moncton page on 2027-01-01 with four made-up
// flights, all with a new time still ahead: the ones 2 h and 2 h 54 late were
// listed, the ones 3 h 06 and 5 h late were not, on either list. Now a row
// with a time of its own later than that stays until an hour past it. A delay
// of less than two hours ends exactly when it did.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const CORE = read('fids-current/js/fids-core.js');
const H = 3600000, M = 60000, NOW = Date.parse('2027-01-01T05:15:00Z');

function topFn(src, name) {
  const i = src.indexOf('\nfunction ' + name + '(');
  assert.ok(i >= 0, name);
  return src.slice(i + 1, src.indexOf('\n}', i + 1) + 2);
}
const E = new Function(['adbTs', '_adbNearestDayTs', '_adbLateStill'].map((n) => topFn(CORE, n)).join('\n')
  + '\nconst DEPART_TRAIL_HRS = ' + /const DEPART_TRAIL_HRS = (\d+);/.exec(CORE)[1] + ';'
  // the cut itself, as mapADB makes it
  + '\nfunction cut(f, mode, schedTs, nowTs, kept) {\n' + /\n( +if\(nowTs-schedTs>\(kept===true.*return null;)\n/.exec(CORE)[1] + "\nreturn 'kept';\n}"
  + '\nreturn { late: _adbLateStill, cut };')();

const iso = (t) => new Date(t).toISOString();
const row = (side, sched, t) => ({ [side]: Object.assign({ scheduledTime: { utc: iso(sched) } }, t) });

test('a row is kept three hours past its schedule, or an hour past the time of its own', () => {
  for (const [mode, side] of [['dep', 'departure'], ['arr', 'arrival']]) {
    const is = (behind, field, rev, kept) => E.cut(row(side, NOW - behind, field ? { [field]: { utc: iso(NOW + rev) } } : {}), mode, NOW - behind, NOW, kept);
    assert.equal(is(2.9 * H), 'kept');
    assert.equal(is(3.1 * H), null, 'no new time: as before');
    for (const field of ['revisedTime', 'predictedTime', 'runwayTime']) {
      assert.equal(is(5 * H, field, 30 * M), 'kept', mode + ' ' + field);
      assert.equal(is(5 * H, field, -59 * M), 'kept');
      assert.equal(is(5 * H, field, -61 * M), null);
    }
    // the other leg of the flight says nothing about this airport
    assert.equal(E.cut(row(side === 'arrival' ? 'departure' : 'arrival', NOW - 5 * H, { revisedTime: { utc: iso(NOW + H) } }), mode, NOW - 5 * H, NOW), null);
    // a row the worker remembers keeps its own 30 hours, and no more
    assert.equal(is(29 * H, null, 0, true), 'kept');
    assert.equal(is(31 * H, 'revisedTime', 30 * M, true), null);
  }
  // a new time past midnight written with the day of the schedule is read on its nearest day
  const sched = Date.parse('2026-12-31T22:00:00Z'), now = Date.parse('2027-01-01T01:30:00Z');
  assert.equal(E.cut(row('departure', sched, { revisedTime: { utc: '2026-12-31T02:00:00Z' } }), 'dep', sched, now), 'kept');
  assert.equal(E.late(null, 'dep', sched, now), false);
});

test('a delay under two hours ends exactly when it did', () => {
  for (let d = 0; d <= 120; d += 10) {
    for (let past = 0; past <= 400; past += 5) {
      const sched = NOW - past * M;
      assert.equal(E.cut(row('departure', sched, { revisedTime: { utc: iso(sched + d * M) } }), 'dep', sched, NOW), past <= 180 ? 'kept' : null, d + ' ' + past);
    }
  }
});

test('the phone, the belts and the Studio have the same hour', () => {
  const app = read('fids-current/app.html'), data = read('fids-current/js/studio-data.js'), flight = read('fids-current/js/studio-flight.js');
  assert.ok(app.includes('yqmBeltPass(all.filter(f=>!f._ts||((_nb-f._ts<=DEPART_TRAIL_HRS*3600000||(f._revTs&&_nb-f._revTs<=60*60000))'));
  assert.ok(data.includes('(now - r._sortTs <= trailHrs * 3600000 || (!!r._revTs && now - r._revTs <= 60 * 60000))'));
  assert.ok(flight.includes('(now - f._sortTs <= DEPART_TRAIL_HRS * 3600000 || (f._revTs && now - f._revTs <= 60 * 60000))'));
});
