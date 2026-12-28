'use strict';

// WHY THIS EXISTS
//
// BD 61, the screens' side (the worker's is tests/live-landed.test.js). When
// the worker hands a Moncton arrival row the touchdown its own FR24 fixes saw
// (liveDown), the board's adapter (feed-router.js yqmToAdbFlight) makes it the
// row cyqm.ca itself sends for "Landed at 11:57 PM": Landed, the touchdown as
// the revised time, _claimTimed. Board, phone and bags rows say Landed with
// that time until the airport's own Arrived replaces word and time; the
// touchdown stays on the row as the hidden _liveDown, which the gate reads for
// its caption time and, once the worker saw the aeroplane stopped on a stand,
// for At the gate. The page keeps every note it was given, so a later answer
// without one (the worker's last good copy, an isolate on an older copy) never
// steps a Landed row back to "Delayed until 12:01 AM".
//
// The case: AC1986 from Toronto, due 11:40 PM on 2026-12-03, cyqm.ca saying
// "Delayed until 12:01 AM"; FR24's first ground fix at 23:57; the airport's
// "Arrived at 12:05 AM" later.
//
// The code RUNS: functions lifted out of fids-core.js, feed-router.js and
// app.html by brace matching, as tests/status-evidence.test.js does.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
require('../fids-current/js/board-strings.js');

const root = path.resolve(__dirname, '..');
const CORE = fs.readFileSync(path.join(root, 'fids-current', 'js', 'fids-core.js'), 'utf8');
const ROUTER = fs.readFileSync(path.join(root, 'fids-current', 'js', 'feed-router.js'), 'utf8');
const APP = fs.readFileSync(path.join(root, 'fids-current', 'app.html'), 'utf8');
// the word's margins and its nearest day, which adbToCard and claimAheadMs
// read (app.html copies them from the boards: tests/phone-same-as-boards)
const APP_CLAIM = (APP.match(/\nconst CLAIM_AHEAD_TIMED_MS = [^\n]*\nconst CLAIM_AHEAD_UNTIMED_MS = [^\n]*\n/) || [''])[0];
const MIN = 60000;

// ── lifting real code ───────────────────────────────────────────────────────
function braceFrom(SRC, start, what) {
  assert.ok(start >= 0, what + ' must exist');
  let i = SRC.indexOf('{', start);
  let depth = 0;
  for (; i < SRC.length; i++) {
    const c = SRC[i];
    if (c === '/' && SRC[i + 1] === '/') { i = SRC.indexOf('\n', i); if (i < 0) break; continue; }
    if (c === '/' && SRC[i + 1] === '*') { i = SRC.indexOf('*/', i) + 1; continue; }
    if (c === '"' || c === "'" || c === '`') {
      const q = c;
      for (i++; i < SRC.length; i++) {
        if (SRC[i] === '\\') { i++; continue; }
        if (SRC[i] === q) break;
      }
      continue;
    }
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) return SRC.slice(start, i + 1); }
  }
  throw new Error('could not find the end of ' + what);
}
function fnIn(SRC, name) {
  const m = SRC.match(new RegExp('(^|\\n)(async )?function ' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\('));
  assert.ok(m, name + ' must be declared');
  return braceFrom(SRC, m.index + (m[1] ? 1 : 0), name);
}
function varLine(SRC, name) {
  const m = SRC.match(new RegExp('^(?:var|const) ' + name + ' = [^;]+;', 'm'));
  assert.ok(m, name + ' must be declared');
  return m[0];
}
const fn = (name) => fnIn(CORE, name);

// One clock for every lifted piece: Date.now() is the test's moment.
const CLOCK = { now: 0 };
class FakeDate extends Date {
  constructor(...a) { if (a.length) super(...a); else super(CLOCK.now); }
  static now() { return CLOCK.now; }
}

// Moncton wall clock on AST (UTC-4) as an instant, and as cyqm.ca writes it.
const T = (d, hh, mm, ss) => Date.UTC(2026, 11, d, hh + 4, mm, ss || 0);
const WALL = (d, hh, mm, ss) => Date.UTC(2026, 11, d, hh, mm, ss || 0) / 1000;

// ── the adapter (feed-router.js) ────────────────────────────────────────────
function router() {
  return new Function('Date', [
    varLine(ROUTER, '_YQM_LIVE_KEPT'),
    fnIn(ROUTER, 'fidsNeutralWord'), fnIn(ROUTER, 'yqmMonctonOffsetMin'), fnIn(ROUTER, 'yqmTimeObj'), fnIn(ROUTER, 'yqmClockToMin'), fnIn(ROUTER, 'yqmStatus'),
    fnIn(ROUTER, 'yqmToAdbFlight'),
    'return { yqmToAdbFlight: yqmToAdbFlight, kept: function () { return _YQM_LIVE_KEPT; } };'].join('\n'))(FakeDate);
}
// cyqm.ca's AC1986 row; `liveDown` as the worker folds it in.
const DUE = WALL(3, 23, 40);
const DOWN = { w: WALL(3, 23, 57), t: T(3, 23, 57) / 1000, up: WALL(3, 23, 55, 30), st: 0, by: 'fr24' };
function ac1986(status, actual, extra) {
  return Object.assign({ flightId: 'AC1986', flightNumber: '1986', airlineName: 'Air Canada', airlineCode: 'AC',
    airportCity: 'Toronto', airportCode: 'YYZ', localTimestamp: DUE, displayDate: 'Dec 3', scheduledTime: '11:40 PM',
    terminal: '', gate: '4', status, actualTime: actual }, extra || {});
}
const DELAYED = () => ac1986('Delayed until 12:01 AM', '12:01 AM');
const ARRIVED = () => ac1986('Arrived at 12:05 AM', '12:05 AM');

// ── the board (fids-core.js) ────────────────────────────────────────────────
const CORE_FNS = ['adbTs', 'adbHHMM', '_adbNearestDayTs', '_adbLegUpdateTs', '_adbHappenedWord', '_adbClaimWithheld',
  'adbStatus', 'adbStatusInferred', '_fidsBoardRowPlace', 'fidsInboundHasArrived', 'fidsInboundOnStand',
  '_gateLegGone', '_gateRowKey', '_gateRawStatus', '_gateRawLanded', '_gateSeenLand', '_gateLandedInfo', '_gateSeenSlim',
  '_gateSeenKeepIdentity', '_gateSeenLoad', '_gateSeenSave', '_gateArrsSeen'];
// `store` is this screen's localStorage (the gate's memory of what it saw land).
function board(store) {
  const src = [
    varLine(CORE, 'DEPART_TRAIL_HRS'), varLine(CORE, 'BOARDING_HOLD_MIN'), varLine(CORE, 'BOARD_TRAIL_MIN'),
    varLine(CORE, '_ADB_EXPLICIT_STATUS'), varLine(CORE, '_ADB_CLAIM_AHEAD_TIMED_MS'), varLine(CORE, '_ADB_CLAIM_AHEAD_UNTIMED_MS'),
    varLine(CORE, '_GATE_DOWN_SEEN'), varLine(CORE, '_GATE_ARR_UP'), varLine(CORE, '_GATE_ARR_SEEN'),
    varLine(CORE, '_GATE_PARKED'), varLine(CORE, '_GATE_SEEN_FIELDS'), varLine(CORE, '_GATE_SEEN_IDENTITY'),
    varLine(CORE, '_GATE_SEEN_KEY'),
    ...CORE_FNS.map(fn),
    'return { ' + CORE_FNS.map((n) => n + ': ' + n).join(', ')
      + ', _GATE_PARKED: _GATE_PARKED, _GATE_ARR_UP: _GATE_ARR_UP, _GATE_DOWN_SEEN: _GATE_DOWN_SEEN, _GATE_SEEN_FIELDS: _GATE_SEEN_FIELDS,'
      + ' _ADB_EXPLICIT_STATUS: _ADB_EXPLICIT_STATUS };'
  ].join('\n');
  return new Function('localStorage', src)(store || fakeStore());
}
function fakeStore() {
  const m = new Map();
  return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); } };
}
// mapADB over the fields these rules read (as tests/status-evidence.test.js
// mapRows does: runway > predicted > revised, upd only past five minutes),
// with the line mapADB now carries (pinned below).
function mapRow(B, f, now) {
  const side = f.arrival || {};
  const pick = (t) => (t && (t.local || t.utc)) || null;
  const schedTs = B.adbTs(pick(side.scheduledTime));
  const revL = pick(side.runwayTime) || pick(side.predictedTime) || pick(side.revisedTime);
  const revTs = revL ? B._adbNearestDayTs(B.adbTs(revL), schedTs) : null;
  const st = B.adbStatus(f, 'arr', schedTs, now);
  const withheld = B._adbClaimWithheld(f, 'arr', st);
  const row = {
    flight: f.number, status: st, _stInferred: B.adbStatusInferred(f, st),
    _stExplicit: B._ADB_EXPLICIT_STATUS.test(String(f.status || '').replace(/[\s_-]+/g, '').toLowerCase()) && !withheld,
    _sortTs: schedTs, _revTs: revTs || null, time: B.adbHHMM(pick(side.scheduledTime)),
    upd: (revTs && Math.abs(revTs - schedTs) > 5 * MIN) ? B.adbHHMM(revL) : null,
    _locIata: 'YYZ', origin: 'TORONTO', _actualArrTime: pick(side.runwayTime), _withheld: withheld
  };
  if (f._liveDown) row._liveDown = f._liveDown;
  return row;
}

// ════════════════════════════════════════════════════════════════════════════

test('the adapter: a note makes Delayed into Landed at the touchdown, timed; a row on its stand is still only Landed', () => {
  CLOCK.now = T(3, 23, 59);
  const R = router();
  const f = R.yqmToAdbFlight(Object.assign(DELAYED(), { liveDown: DOWN }), 'Arrival');
  assert.equal(f.status, 'landed');
  assert.equal(f.arrival.revisedTime.local, '2026-12-03 23:57:00-04:00', 'the touchdown, Moncton time');
  assert.equal(f.arrival.revisedTime.utc, '2026-12-04 03:57:00+00:00');
  assert.equal(f._claimTimed, true);
  assert.deepEqual(f._liveDown, { t: T(3, 23, 57), st: false });
  assert.equal(f.arrival.runwayTime, undefined, 'never a runway time (older code reads that as a gate time)');
  // Without the note the row is the airport's, as before.
  const plain = router().yqmToAdbFlight(DELAYED(), 'Arrival');
  assert.equal(plain.status, 'delayed');
  assert.equal(plain.arrival.revisedTime.local, '2026-12-04 00:01:00-04:00');
  assert.equal(plain._liveDown, undefined);
  // Stopped on a stand: still Landed on the row (never Arrived from us).
  const st = router().yqmToAdbFlight(Object.assign(DELAYED(), { liveDown: Object.assign({}, DOWN, { st: 1 }) }), 'Arrival');
  assert.equal(st.status, 'landed');
  assert.deepEqual(st._liveDown, { t: T(3, 23, 57), st: true });
});

test('the adapter: the airport\'s Arrived keeps its word and time and carries the touchdown hidden; never Cancelled, Diverted, remembered or a departure (departures have their own note)', () => {
  CLOCK.now = T(4, 0, 6);
  const R = router();
  const a = R.yqmToAdbFlight(Object.assign(ARRIVED(), { liveDown: Object.assign({}, DOWN, { st: 1 }) }), 'Arrival');
  assert.equal(a.status, 'arrived', 'the airport\'s word');
  assert.equal(a.arrival.revisedTime.local, '2026-12-04 00:05:00-04:00', 'and its time');
  assert.deepEqual(a._liveDown, { t: T(3, 23, 57), st: true }, 'the touchdown rides along');
  const landedWord = R.yqmToAdbFlight(Object.assign(ac1986('Landed at 11:58 PM', '11:58 PM'), { liveDown: DOWN }), 'Arrival');
  assert.equal(landedWord.arrival.revisedTime.local, '2026-12-03 23:58:00-04:00', 'the airport\'s own Landed time stands');
  for (const s of ['Cancelled', 'Diverted']) {
    const x = router().yqmToAdbFlight(Object.assign(ac1986(s, '11:40 PM'), { liveDown: DOWN }), 'Arrival');
    assert.equal(x.status, s.toLowerCase()); assert.equal(x._liveDown, undefined, s);
  }
  const rem = router().yqmToAdbFlight(Object.assign(ARRIVED(), { remembered: true, liveDown: DOWN }), 'Arrival');
  assert.equal(rem._liveDown, undefined, 'remembered');
  // A departure never takes a touchdown: since v24216 it has its own note,
  // the takeoff (liveUp, its own page memory _YQM_LIVE_UP_KEPT), in
  // tests/live-departed-board.test.js.
  const R2 = router();
  const dep = R2.yqmToAdbFlight(Object.assign(ac1986('OnTime', '11:40 PM'), { liveDown: DOWN }), 'Departure');
  assert.equal(dep.status, 'ontime'); assert.equal(dep._liveDown, undefined, 'a departure');
  assert.deepEqual(Object.keys(R2.kept()), [], 'and none of them is kept');
});

test('the adapter keeps the note for the page: a later answer without it stays Landed (the last good copy, an older isolate)', () => {
  const R = router();
  CLOCK.now = T(3, 23, 59);
  assert.equal(R.yqmToAdbFlight(Object.assign(DELAYED(), { liveDown: DOWN }), 'Arrival').status, 'landed');
  assert.deepEqual(Object.keys(R.kept()), ['AC1986|' + DUE]);
  // 00:00: cyqm.ca refused three times, the third try got a copy with no note.
  CLOCK.now = T(4, 0, 0);
  const again = R.yqmToAdbFlight(DELAYED(), 'Arrival');
  assert.equal(again.status, 'landed', 'never back to Delayed until 12:01 AM');
  assert.equal(again.arrival.revisedTime.local, '2026-12-03 23:57:00-04:00');
  assert.deepEqual(again._liveDown, { t: T(3, 23, 57), st: false });
  // The airport's Arrived then takes the word and the time, the note stays hidden.
  const arr = R.yqmToAdbFlight(ARRIVED(), 'Arrival');
  assert.equal(arr.status, 'arrived'); assert.equal(arr._liveDown.t, T(3, 23, 57));
  // Another day's AC1986 (another scheduled time) is another row.
  assert.equal(R.yqmToAdbFlight(ac1986('OnTime', '11:40 PM', { localTimestamp: DUE + 86400 }), 'Arrival').status, 'ontime');
  // Kept 30 hours from the touchdown, no longer.
  CLOCK.now = T(5, 5, 58);
  assert.equal(R.yqmToAdbFlight(DELAYED(), 'Arrival').status, 'delayed');
});

test('mapADB carries the note; adbStatus says Landed 2 minutes after the touchdown, not withheld; the row trails 30 minutes from it', () => {
  const map = fn('mapADB');
  assert.match(map, /if \(f\._liveDown\) _row\._liveDown = f\._liveDown;\n\s*return _row;/);
  const B = board();
  CLOCK.now = T(3, 23, 59);
  const f = router().yqmToAdbFlight(Object.assign(DELAYED(), { liveDown: DOWN }), 'Arrival');
  const r = mapRow(B, f, T(3, 23, 59));
  assert.equal(r.status, 'landed');
  assert.equal(r._stInferred, false);
  assert.equal(r._withheld, false, 'its time is past: the word is believed');
  assert.equal(r._revTs, T(3, 23, 57));
  assert.equal(r.upd, '23:57', 'the Revised column: the touchdown');
  assert.deepEqual(r._liveDown, { t: T(3, 23, 57), st: false });
  assert.equal(B.fidsInboundHasArrived(r, T(3, 23, 59)), true, 'down');
  // The board keeps it in the recent group 30 minutes from the touchdown.
  assert.equal(varLine(CORE, 'BOARD_TRAIL_MIN'), 'var BOARD_TRAIL_MIN = 30;');
  assert.equal(B._fidsBoardRowPlace(r, T(4, 0, 27)), 'past');
  assert.equal(B._fidsBoardRowPlace(r, T(4, 0, 28)), '');
  // (without the note the airport's own Delayed stays live)
  const plain = mapRow(B, router().yqmToAdbFlight(DELAYED(), 'Arrival'), T(3, 23, 59));
  assert.equal(plain.status, 'delayed');
  assert.equal(B._fidsBoardRowPlace(plain, T(4, 0, 28)), 'live');
});

test('the gate: At the gate only once the worker saw it on a stand; the caption keeps the touchdown after the airport\'s Arrived', () => {
  const B = board();
  const inb = { flight: 'AC1986', status: 'landed', _sortTs: T(3, 23, 40), _revTs: T(3, 23, 57), _liveDown: { t: T(3, 23, 57), st: false } };
  assert.equal(B.fidsInboundOnStand(inb), false, 'landed and taxiing');
  assert.equal(B.fidsInboundOnStand(Object.assign({}, inb, { _liveDown: { t: T(3, 23, 57), st: true } })), true, 'stopped on a stand');
  assert.equal(B.fidsInboundOnStand({ flight: 'AC1986', status: 'landed', _sortTs: T(3, 23, 40) }), false, 'unchanged without a note');
  // The gate first sees our Landed at 00:00 ...
  const at0 = B._gateLandedInfo(inb, T(4, 0, 0));
  assert.deepEqual(at0, { t: T(3, 23, 57), by: 'live' });
  // ... and at 00:06 the row says the airport's "Arrived at 12:05 AM".
  const arrived = { flight: 'AC1986', status: 'arrived', _sortTs: T(3, 23, 40), _revTs: T(4, 0, 5), _liveDown: { t: T(3, 23, 57), st: true } };
  assert.deepEqual(B._gateLandedInfo(arrived, T(4, 0, 6)), { t: T(3, 23, 57), by: 'live' }, 'the touchdown, not the poll minute');
  // Without the hidden note, the same rows printed the moment this screen
  // first saw Landed (00:00), a time that is neither the touchdown nor the
  // arrival: once the airport's 00:05 replaced our 23:57 on the row, the row's
  // own time was past the first sighting.
  const B2 = board();
  assert.equal(B2._gateLandedInfo({ flight: 'AC1986', status: 'landed', _sortTs: T(3, 23, 40), _revTs: T(3, 23, 57) }, T(4, 0, 0)).t, T(3, 23, 57));
  assert.deepEqual(B2._gateLandedInfo({ flight: 'AC1986', status: 'arrived', _sortTs: T(3, 23, 40), _revTs: T(4, 0, 5) }, T(4, 0, 6)),
    { t: T(4, 0, 0), by: 'cold' });
  // The note and a live fix this screen saw itself: the earlier is the landing.
  const B4 = board();
  B4._GATE_DOWN_SEEN[B4._gateRowKey(inb)] = T(3, 23, 58, 30);
  assert.deepEqual(B4._gateLandedInfo(inb, T(4, 0, 0)), { t: T(3, 23, 57), by: 'live' });
  const B5 = board();
  B5._GATE_DOWN_SEEN[B5._gateRowKey(inb)] = T(3, 23, 56, 40);
  assert.deepEqual(B5._gateLandedInfo(inb, T(4, 0, 0)), { t: T(3, 23, 56, 40), by: 'live' });
  // A reload keeps it with the remembered row.
  assert.ok(B._GATE_SEEN_FIELDS.indexOf('_liveDown') >= 0);
  assert.deepEqual(B._gateSeenSlim(arrived)._liveDown, { t: T(3, 23, 57), st: true });
});

test('the gate: the touchdown stays after cyqm.ca drops the row (the worker\'s kept copy has no note), and across a reload', () => {
  // The worker folds a note onto the rows cyqm.ca lists, never onto the copy
  // it keeps once the airport drops the row, and the gate then reads that
  // kept copy. Without the screen's own note on it the caption printed the
  // moment this screen first saw our Landed (00:00), a time that is neither
  // the touchdown nor the airport's 00:05, for as long as the inbound stayed.
  const R = router();
  const listed = (B, src, now) => { CLOCK.now = now; return mapRow(B, R.yqmToAdbFlight(src, 'Arrival'), now); };
  const keptCopy = (B, now) => {
    CLOCK.now = now;
    const r = mapRow(B, router().yqmToAdbFlight(Object.assign(ARRIVED(), { remembered: true }), 'Arrival'), now);
    assert.equal(r._liveDown, undefined, 'the kept copy carries no note');
    r._feedKept = true;                  // as _gateFeedKept marks it
    return r;
  };
  const seen = (B, list, now) => B._gateArrsSeen(list, 'YQM', now).find((f) => f.flight === 'AC1986');
  const stored = (store) => {
    const all = JSON.parse(store.getItem('fids_gate_seen_v1') || '{}');
    return ((all.YQM && all.YQM.arr) || {})['AC1986|' + T(3, 23, 40)] || null;
  };
  const LIVE = { t: T(3, 23, 57), by: 'live' };

  const store = fakeStore();
  const B = board(store);
  seen(B, [listed(B, DELAYED(), T(3, 23, 55))], T(3, 23, 55));                       // still to come
  const at0 = seen(B, [listed(B, Object.assign(DELAYED(), { liveDown: DOWN }), T(4, 0, 0))], T(4, 0, 0));
  assert.equal(at0.status, 'landed');
  assert.deepEqual(B._gateLandedInfo(at0, T(4, 0, 0)), LIVE);
  const at6 = seen(B, [listed(B, Object.assign(ARRIVED(), { liveDown: Object.assign({}, DOWN, { st: 1 }) }), T(4, 0, 6))], T(4, 0, 6));
  assert.equal(at6.status, 'arrived');
  assert.deepEqual(B._gateLandedInfo(at6, T(4, 0, 6)), LIVE);
  // 01:10: cyqm.ca no longer lists it; the worker's kept copy is the inbound.
  const gone = seen(B, [keptCopy(B, T(4, 1, 10))], T(4, 1, 10));
  assert.deepEqual(gone._liveDown, { t: T(3, 23, 57), st: true }, 'taken from the copy this screen held');
  assert.deepEqual(B._gateLandedInfo(gone, T(4, 1, 10)), LIVE, 'the touchdown, not 00:00');
  assert.deepEqual(stored(store)._liveDown, { t: T(3, 23, 57), st: true }, 'and saved with the row');
  // A reload: this screen's memory comes back from storage, the kept copy still has no note.
  const B2 = board(store);
  const back = seen(B2, [keptCopy(B2, T(4, 1, 12))], T(4, 1, 12));
  assert.deepEqual(B2._gateLandedInfo(back, T(4, 1, 12)), LIVE, 'after a reload');

  // A screen that met the airport's Arrived before the note reached it: the
  // note is saved when it comes, so a reload and the drop still print 23:57
  // (not the airport's 00:05).
  const store2 = fakeStore();
  const C = board(store2);
  const R2 = router();
  const listed2 = (src, now) => { CLOCK.now = now; return mapRow(C, R2.yqmToAdbFlight(src, 'Arrival'), now); };
  seen(C, [listed2(DELAYED(), T(3, 23, 55))], T(3, 23, 55));
  seen(C, [listed2(ARRIVED(), T(4, 0, 6))], T(4, 0, 6));
  assert.equal(stored(store2)._liveDown, undefined);
  seen(C, [listed2(Object.assign(ARRIVED(), { liveDown: DOWN }), T(4, 0, 8))], T(4, 0, 8));
  assert.deepEqual(stored(store2)._liveDown, { t: T(3, 23, 57), st: false }, 'saved when it came');
  // ... and saved again when it turns to on a stand.
  seen(C, [listed2(Object.assign(ARRIVED(), { liveDown: Object.assign({}, DOWN, { st: 1 }) }), T(4, 0, 9))], T(4, 0, 9));
  assert.deepEqual(stored(store2)._liveDown, { t: T(3, 23, 57), st: true });
  const C2 = board(store2);
  const back2 = seen(C2, [keptCopy(C2, T(4, 1, 10))], T(4, 1, 10));
  assert.deepEqual(C2._gateLandedInfo(back2, T(4, 1, 10)), LIVE, 'not the airport 00:05');

  // A screen started at 00:02 (it met the row already Landed: a cold sighting).
  const D = board(fakeStore());
  seen(D, [listed(D, Object.assign(DELAYED(), { liveDown: DOWN }), T(4, 0, 2))], T(4, 0, 2));
  const goneD = seen(D, [keptCopy(D, T(4, 1, 10))], T(4, 1, 10));
  assert.deepEqual(D._gateLandedInfo(goneD, T(4, 1, 10)), LIVE, 'not the cold 00:02');
});

test('the adapter merges the notes it is given: a weaker later one never steps the row back', () => {
  const R = router();
  const at = (note, now) => { CLOCK.now = now; return R.yqmToAdbFlight(Object.assign(DELAYED(), { liveDown: note }), 'Arrival'); };
  const B = board();
  // 00:03: the worker saw it stopped on its stand.
  const onStand = at(Object.assign({}, DOWN, { st: 1 }), T(4, 0, 3));
  assert.deepEqual(onStand._liveDown, { t: T(3, 23, 57), st: true });
  assert.equal(B.fidsInboundOnStand(mapRow(B, onStand, T(4, 0, 3))), true);
  // 00:05: a note that lost the stand (a KV write lost to another leg's, an
  // isolate's 45 s old copy): the same touchdown, so the stand stays.
  const weak = at(DOWN, T(4, 0, 5));
  assert.deepEqual(weak._liveDown, { t: T(3, 23, 57), st: true }, 'still on its stand');
  assert.equal(B.fidsInboundOnStand(mapRow(B, weak, T(4, 0, 5))), true, 'never back to Landed and taxiing');
  assert.equal(R.kept()['AC1986|' + DUE].st, 1, 'the page keeps the merged note');
  // A later touchdown for the same row: the earlier stays, time and all.
  const later = at(Object.assign({}, DOWN, { w: DOWN.w + 60, t: DOWN.t + 60, st: 0 }), T(4, 0, 7));
  assert.deepEqual(later._liveDown, { t: T(3, 23, 57), st: true });
  assert.equal(later.arrival.revisedTime.local, '2026-12-03 23:57:00-04:00');
  // An earlier one of the same landing gives its time, and the stand already
  // seen stays (v24302, as the worker keeps it: liveMoveMerge). Another
  // landing, an hour earlier, replaces it whole, with its own stand flag.
  const earlier = at(Object.assign({}, DOWN, { w: DOWN.w - 60, t: DOWN.t - 60, st: 0 }), T(4, 0, 9));
  assert.deepEqual(earlier._liveDown, { t: T(3, 23, 56), st: true });
  assert.equal(earlier.arrival.revisedTime.local, '2026-12-03 23:56:00-04:00');
  assert.equal(R.kept()['AC1986|' + DUE].t, DOWN.t - 60);
  const other = at(Object.assign({}, DOWN, { w: DOWN.w - 3600, t: DOWN.t - 3600, st: 0 }), T(4, 0, 10));
  assert.deepEqual(other._liveDown, { t: T(3, 22, 57), st: false });
});

test('Moncton belt pass: a frozen AC1986 stays frozen when the next list is the kept Landed row', () => {
  const PASS = [varLine(CORE, 'BIDS_WINDOW_TRAIL_MS'), varLine(CORE, 'YQM_BELT_MAIN'), varLine(CORE, 'YQM_BELT_OVERFLOW'),
    varLine(CORE, 'YQM_BELT_MEMO_HRS'), fn('adbTs'), fn('fidsLocalDateKey'), fn('_b5LandedTs'),
    fn('_yqmBagTs'), fn('_yqmLanded'), fn('_yqmFlightDay'), fn('_yqmAssignBelts')].join('\n');
  const assign = new Function(PASS + '\nreturn _yqmAssignBelts;')();
  const B = board();
  const R = router();
  const ws = { flight: 'WS812', _locIata: 'YYC', origin: 'CALGARY', _sortTs: T(3, 23, 30), _revTs: null, status: 'arrived', _belt: '2', _yqmBelt: 'dom' };
  const belts = (f, now) => Object.assign(mapRow(B, f, now), { _belt: '2', _yqmBelt: 'dom' });
  const memo = {};
  // 23:59: the list with our note: AC1986 Landed 23:57, its bags overlapping WS812's.
  CLOCK.now = T(3, 23, 59);
  let rows = assign([Object.assign({}, ws), belts(R.yqmToAdbFlight(Object.assign(DELAYED(), { liveDown: DOWN }), 'Arrival'), T(3, 23, 59))],
    { now: T(3, 23, 59), memo, tz: 'America/Moncton' });
  const ac = (list) => list.find((f) => f.flight === 'AC1986');
  assert.equal(ac(rows)._belt, '1');
  const key = Object.keys(memo).find((k) => k.indexOf('AC1986|') === 0);
  assert.ok(key, 'frozen');
  // 00:00: cyqm.ca refused; the copy the board got has no note. The kept
  // Landed row keeps the flight down, so the belt stays frozen.
  CLOCK.now = T(4, 0, 0);
  const kept = belts(R.yqmToAdbFlight(DELAYED(), 'Arrival'), T(4, 0, 0));
  assert.equal(kept.status, 'landed');
  rows = assign([Object.assign({}, ws), kept], { now: T(4, 0, 0), memo, tz: 'America/Moncton' });
  assert.equal(ac(rows)._belt, '1');
  assert.ok(memo[key], 'still frozen');
  // (the unfolded "Delayed until 12:01 AM" row would have thawed it)
  const memo2 = JSON.parse(JSON.stringify(memo));
  const old = belts(router().yqmToAdbFlight(DELAYED(), 'Arrival'), T(4, 0, 0));
  assign([Object.assign({}, ws), old], { now: T(4, 0, 0), memo: memo2, tz: 'America/Moncton' });
  assert.equal(memo2[key], undefined);
});

// ── the phone (app.html) ────────────────────────────────────────────────────
function appFn(name) {
  const at = APP.search(new RegExp('\\n(async )?function ' + name + '\\('));
  assert.ok(at >= 0, name + ' must exist');
  return braceFrom(APP, at + 1, name);
}
const appLine = (re) => { const m = APP.match(re); assert.ok(m); return m[0]; };

test('the phone says Landed for every airport, as the boards do: Moncton\'s note and a Sea-Tac row', () => {
  const card = new Function(['Date', 'REGIONAL_FAM', 'AIRLINE', 'BRAND', 'REGIONAL_OP', 'wmUrls'],
    appFn('adbHHMM') + appFn('inferOperator') + appFn('nearestDayTs') + APP_CLAIM + appFn('adbToCard') + '; return adbToCard;')(FakeDate, {}, {}, {}, {}, () => null);
  CLOCK.now = T(3, 23, 59);
  const yqm = card(router().yqmToAdbFlight(Object.assign(DELAYED(), { liveDown: DOWN }), 'Arrival'), 'arr');
  assert.equal(yqm.state, 'landed');
  assert.equal(yqm.estTime, '23:57'); assert.equal(yqm.schedTime, '23:40');
  // Sea-Tac writes Landed and never Arrived.
  const u = (ms) => new Date(ms).toISOString().replace('T', ' ').slice(0, 16) + 'Z';
  const sea = { number: 'AS385', airline: { iata: 'AS' }, status: 'Landed',
    arrival: { scheduledTime: { utc: u(CLOCK.now - 20 * MIN) }, revisedTime: { utc: u(CLOCK.now - 12 * MIN) } },
    departure: { airport: { iata: 'SFO' } } };
  assert.equal(card(sea, 'arr').state, 'landed', 'was Arrived');
  assert.equal(card(Object.assign({}, sea, { status: 'Arrived' }), 'arr').state, 'arrived', 'Arrived is unchanged');
  // Its word, in all nine languages, from the boards' store.
  const ST = new Function(appLine(/^const ST_WORD=\{[\s\S]*?\};/m) + '; return ST_WORD;')();
  assert.deepEqual(ST.landed, ['stLanded', 'ontime']);
  const KEY = new Function(appLine(/^const APP_KEY=\{[^\n]*\};/m) + '; return APP_KEY;')();
  assert.equal(KEY.stLanded, 'stLanded');
  for (const L of BoardStrings.LANGS) assert.ok(BoardStrings.bs('stLanded', L), 'stLanded in ' + L);
  assert.equal(BoardStrings.LANGS.length, 9);
  // Down, so in plain ink; its new time beside the struck schedule.
  const lift = new Function(appFn('isDone') + appFn('movedTime') + '; return { isDone: isDone, movedTime: movedTime };')();
  assert.equal(lift.isDone({ state: 'landed' }), true);
  assert.equal(lift.movedTime({ schedTime: '23:40', estTime: '23:57', state: 'landed' }), true);
  assert.equal(lift.movedTime({ schedTime: '23:40', estTime: '23:42', state: 'landed' }), false);
});

test('the phone\'s Moncton webhook overlay fills only the aircraft: the status, the times, the stamp and our touchdown stay the served row\'s, and the board\'s last good list is not changed', async () => {
  const now = Date.now();
  const iso = (ms) => new Date(ms).toISOString().replace('T', ' ').slice(0, 19) + '+00:00';
  const mk = (n, extra) => Object.assign({ number: n, status: 'Delayed', arrival: { scheduledTime: { utc: iso(now - 10 * MIN) } } }, extra || {});
  const STAMP = { v: 1, d: 'arr', w: 'landed', k: 'x', c: 'landed', m: 90 };
  const ours = mk('AC1986', { status: 'landed', _liveDown: { t: now - 2 * MIN, st: false }, _st: STAMP, aircraft: { reg: '', model: 'Boeing 737 MAX 8' } });
  const other = mk('PD2381');
  const lastGood = [ours, other];
  // a push writes its times with a space ("2026-09-04 08:30Z"), which Safari will not read without help
  const hookTime = (ms) => new Date(ms).toISOString().replace('T', ' ').slice(0, 16) + 'Z';
  const hook = (n, extra) => ({ received_at: new Date(now - MIN).toISOString(),
    flight: mk(n, Object.assign({ status: 9, _fromHook: true, arrival: { scheduledTime: { utc: hookTime(now - 10 * MIN) } },
      aircraft: { registration: 'C-FFIQ', hexIcao: 'c07c1a', typeName: 'Airbus A220' } }, extra || {})) });
  const old = { received_at: new Date(now - 91 * MIN).toISOString(), flight: mk('PD2381', { aircraft: { reg: 'C-OLDX' } }) };
  const fetchDir = new Function('adbFetch', 'CACHED_ICAO', 'APP_PROXY', 'fetch', 'claimAheadMs', 'adbToCard', 'cardList', 'TZ',
    'adbFmt', 'cityCodeOf', 'CURAP',
    appFn('adbTs') + appFn('_hookAircraft') + appFn('fetchDir') + '; return fetchDir;')(
    async () => ({ arrivals: lastGood }), { YQM: 'CYQM' }, 'https://proxy.invalid',
    async () => ({ ok: true, async json() { return { flights: [hook('AC1986'), old, hook('PD2381')] }; } }),
    () => 0, (x) => ({ flight: x.number, schedTime: '23:40', raw: x }), (all) => all, {}, () => '', () => '',
    'YQM');
  const got = await fetchDir('arr', 'YQM');
  const by = Object.fromEntries(got.map((c) => [c.flight, c.raw]));
  assert.equal(by.AC1986.status, 'landed', 'the word is the served row\'s');
  assert.equal(by.AC1986._liveDown, ours._liveDown, 'and our touchdown');
  assert.equal(by.AC1986._st, STAMP, 'and the stamp');
  assert.equal(by.AC1986.arrival, ours.arrival, 'and the times');
  assert.equal(by.AC1986.aircraft.reg, 'C-FFIQ', 'an empty field takes the push\'s');
  assert.equal(by.AC1986.aircraft.model, 'Boeing 737 MAX 8', 'a field the row has stays');
  assert.equal(by.AC1986.aircraft.modeS, 'C07C1A');
  assert.equal(by.PD2381.status, 'Delayed', 'no row takes the push record whole');
  assert.equal(by.PD2381._fromHook, undefined);
  assert.equal(by.PD2381.aircraft.reg, 'C-FFIQ', 'the newest record within 90 minutes, never the older one');
  assert.deepEqual(lastGood, [ours, other], 'the list adbFetch handed over is the same list');
  assert.equal(ours.aircraft.reg, '', 'and its rows are not changed');
  assert.equal(other.aircraft, undefined);
  // the same flight a day away, or another number, takes nothing
  const H = new Function(appFn('adbTs') + appFn('_hookAircraft') + '; return _hookAircraft;')();
  const far = H([mk('PD2381')], [hook('PD2381', { arrival: { scheduledTime: { utc: hookTime(now + 23 * 60 * MIN) } } })], now, 'arr');
  assert.equal(far[0].aircraft, undefined);
  assert.equal(H([mk('PD2382')], [hook('PD2381')], now, 'arr')[0].aircraft, undefined);
  assert.deepEqual(H(null, [hook('PD2381')], now, 'arr'), []);
});

// The pictures found the card did not repaint: the stop note came, the
// aeroplane stood on its stand, and the side panel still read "Landed at
// 11:57pm and taxiing" three minutes later. A gate rebuilds only when asked
// (render does not rebuild a gate on its own), and the note arrives on a new
// row of the next list while the screen holds the row it painted. The
// once-a-second pass now looks the painted inbound up in the current list and
// asks for one rebuild when its on-stand answer changes.
test('the gate asks for one rebuild when its own inbound comes to a stand: the stop note on a new row, the finished taxi', () => {
  const at = CORE.indexOf('// BD 61 - AT THE GATE COMES WHEN THE AEROPLANE STOPS.');
  assert.ok(at >= 0, 'the once-a-second stand check must exist');
  const fnAt = CORE.lastIndexOf('function updateDedicatedTimeOnly()', at);
  assert.ok(fnAt >= 0 && CORE.indexOf('\nfunction ', fnAt + 10) > at, 'it runs in the once-a-second pass');
  const end = CORE.indexOf('} catch (ePs) {}', at);
  assert.ok(end > at);
  const block = CORE.slice(at, end + '} catch (ePs) {}'.length);

  const PARKED = {};
  const taxi = { on: false };
  const rowKey = (r) => String(r.flight) + '|' + String(r._sortTs);
  const onStand = new Function('_GATE_PARKED', '_gateRowKey', '_gateTaxi',
    fnIn(CORE, 'fidsInboundOnStand') + '\nreturn fidsInboundOnStand;')(PARKED, rowKey, taxi);
  const win = {};
  let asked = 0;
  const tick = new Function('window', 'data', '_gateRowKey', 'fidsInboundOnStand', 'requestGateRebuild', block);
  const run = (data) => tick(win, data, rowKey, onStand, () => { asked++; });

  const painted = { flight: 'AC1986', status: 'landed', _sortTs: 1, _liveDown: { t: 1, st: 0 } };
  win._gateInbound = painted;
  run({ arr: [painted] });
  run({ arr: [painted] });
  assert.equal(asked, 0, 'Landed and taxiing, nothing new: no rebuild');

  // the next list: a new row for the same leg, now with the stop note
  const next = { flight: 'AC1986', status: 'landed', _sortTs: 1, _liveDown: { t: 1, st: 1 } };
  run({ arr: [{ flight: 'PD2293', status: 'landed', _sortTs: 2 }, next] });
  assert.equal(asked, 1, 'the stop note asks for one rebuild');
  run({ arr: [next] });
  assert.equal(asked, 1, 'and only one');

  // the rebuild paints the new row; nothing more is asked
  win._gateInbound = next;
  run({ arr: [next] });
  assert.equal(asked, 1);

  // another leg painted, no note: the finished taxi of the own aeroplane asks once
  const other = { flight: 'AC7994', status: 'landed', _sortTs: 3 };
  win._gateInbound = other;
  run({ arr: [other] });
  assert.equal(asked, 1);
  taxi.on = true; taxi.done = true; taxi.fl = 'AC7994';
  run({ arr: [other] });
  run({ arr: [other] });
  assert.equal(asked, 2, 'the finished taxi asks for one rebuild');
});
