'use strict';

// WHY THIS EXISTS
//
// v24216, the screens' side of "Departed from our own receiver" (the Worker's
// is tests/rx-takeoffs.test.js). Moncton's AC7995 on 2026-12-13, due 11:10:
// cyqm.ca said "Delayed until 11:18 AM" all day, the home receiver heard
// JZA7995 climb out at 11:36, and the departures board still said Delayed at
// 13:10, since the board keeps the airport's own Delayed until its three-hour
// stop and nothing the receiver hears reached it.
//
// The board now asks its own site for the takeoff notes
// (/traffic/YQM/takeoffs), yqmFoldTakeoffs hands each note to the one row it
// fits (liveUp), and yqmToAdbFlight makes that row exactly the row cyqm.ca
// sends for "Departed at 11:36 AM": Departed, the takeoff as the revised time,
// _claimTimed. The board then shows it in the recent group for 30 minutes and
// lets it go; the gate frees the door. The arrivals side (BD 61) is
// tests/live-landed-board.test.js.
//
// The feed is the worker's real answer of 2026-12-13 13:12 AST
// (tests/fixtures/yqm-worker-2026-12-13-1312-departures.json): three AC7995
// rows (Dec 13 Delayed, Dec 14 OnTime, Dec 12 remembered "Departed at 11:06
// AM"). The code RUNS: functions lifted out of feed-router.js, fids-core.js and
// app.html by brace matching, as tests/live-landed-board.test.js does.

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
const FEED = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'yqm-worker-2026-12-13-1312-departures.json'), 'utf8'));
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

const CLOCK = { now: 0 };
class FakeDate extends Date {
  constructor(...a) { if (a.length) super(...a); else super(CLOCK.now); }
  static now() { return CLOCK.now; }
}

// Moncton wall clock on AST (UTC-4) as an instant, and as cyqm.ca writes it.
const T = (d, hh, mm, ss) => Date.UTC(2026, 11, d, hh + 4, mm, ss || 0);
const WALL = (d, hh, mm, ss) => Date.UTC(2026, 11, d, hh, mm, ss || 0) / 1000;

// ── the router (feed-router.js) ─────────────────────────────────────────────
// `env` gives the page's location and fetch for yqmTakeoffNotes.
function router(env) {
  const e = env || {};
  return new Function('Date', 'location', 'fetch', 'setTimeout', 'clearTimeout', 'Intl', [
    varLine(ROUTER, '_YQM_LIVE_KEPT'), varLine(ROUTER, '_YQM_LIVE_UP_KEPT'), varLine(ROUTER, '_yqmTakeoffsAsked'),
    fnIn(ROUTER, 'fidsNeutralWord'), fnIn(ROUTER, 'yqmMonctonOffsetMin'), fnIn(ROUTER, 'yqmTimeObj'), fnIn(ROUTER, 'yqmClockToMin'), fnIn(ROUTER, 'yqmStatus'),
    fnIn(ROUTER, 'yqmToAdbFlight'), fnIn(ROUTER, 'yqmSplitRemembered'),
    fnIn(ROUTER, 'yqmWallS'), fnIn(ROUTER, 'yqmTakeoffNotes'), fnIn(ROUTER, 'yqmFoldTakeoffs'),
    'return { yqmToAdbFlight: yqmToAdbFlight, yqmSplitRemembered: yqmSplitRemembered, yqmWallS: yqmWallS,'
    + ' yqmTakeoffNotes: yqmTakeoffNotes, yqmFoldTakeoffs: yqmFoldTakeoffs,'
    + ' kept: function () { return _YQM_LIVE_KEPT; }, keptUp: function () { return _YQM_LIVE_UP_KEPT; } };'
  ].join('\n'))(FakeDate, e.location, e.fetch, e.setTimeout || setTimeout, e.clearTimeout || clearTimeout, e.Intl || Intl);
}

const rows = () => FEED.map((r) => Object.assign({}, r));
const isRow = (f, ts) => f.flightId === 'AC7995' && f.localTimestamp === ts;
const DUE13 = 1797160200, DUE14 = 1797246600, DUE12 = 1797073800;
assert.equal(DUE13, WALL(13, 11, 10));
// The note the Worker serves for the day's takeoff.
const UP = T(13, 11, 36, 27) / 1000;
const NOTE = { cs: 'JZA7995', to: 'YUL', up: UP };
const LIVEUP = { w: WALL(13, 11, 36, 27), t: UP, cs: 'JZA7995', by: 'rx' };
const ac7995 = (status, actual, extra) => Object.assign({}, FEED.find((f) => isRow(f, DUE13)), { status, actualTime: actual }, extra || {});
const DELAYED = () => ac7995('Delayed until 11:18 AM', '11:18 AM');

// ════════════════════════════════════════════════════════════════════════════

test('the fold: the day\'s note goes to the Dec 13 AC7995 only, never Dec 14 nor the remembered Dec 12', () => {
  const R = router();
  assert.equal(R.yqmWallS(UP), WALL(13, 11, 36, 27), 'the Moncton wall clock, as cyqm.ca writes it');
  const out = R.yqmFoldTakeoffs(rows(), [NOTE]);
  const with7995 = out.filter((f) => f.liveUp);
  assert.equal(with7995.length, 1);
  assert.ok(isRow(with7995[0], DUE13));
  assert.deepEqual(with7995[0].liveUp, LIVEUP);
  assert.equal(out.find((f) => isRow(f, DUE14)).liveUp, undefined, 'tomorrow');
  assert.equal(out.find((f) => isRow(f, DUE12)).liveUp, undefined, 'yesterday, remembered');
  assert.equal(rows()[0].liveUp, undefined, 'the rows given are not changed');
  // nothing to fold: the same list back
  const same = rows();
  assert.equal(R.yqmFoldTakeoffs(same, []), same);
  assert.equal(R.yqmFoldTakeoffs(same, null), same);
});

test('the fold refuses another destination, other digits, and a time out of the row\'s window; the Jazz short form and other carriers\' callsigns fit', () => {
  const R = router();
  const got = (notes, list) => R.yqmFoldTakeoffs(list || rows(), notes).filter((f) => f.liveUp).map((f) => f.flightId + '|' + f.localTimestamp);
  assert.deepEqual(got([Object.assign({}, NOTE, { to: 'YYZ' })]), [], 'to Toronto');
  assert.deepEqual(got([Object.assign({}, NOTE, { cs: 'JZA7996' })]), [], 'other digits');
  assert.deepEqual(got([Object.assign({}, NOTE, { cs: 'JZA79950' })]), [], 'not a callsign');
  assert.deepEqual(got([Object.assign({}, NOTE, { cs: 'JZA995' })]), ['AC7995|' + DUE13], 'JZA995 is AC7995');
  assert.deepEqual(got([Object.assign({}, NOTE, { cs: 'ACA7995' })]), ['AC7995|' + DUE13]);
  // PVL923 is PB923 (Dec 14 11:30 to Mont-Joli), POE2370 is PD2370 (Dec 13 "Delayed until 2:25 PM" to Ottawa)
  assert.deepEqual(got([{ cs: 'PVL923', to: 'YYY', up: T(14, 11, 41) / 1000 }]), ['PB923|1797247800']);
  assert.deepEqual(got([{ cs: 'POE2370', to: 'YOW', up: T(13, 14, 31) / 1000 }]), ['PD2370|1797170400']);
  // The window: from 30 minutes before the expected 11:18 (10:48) to 3 hours after it (14:18; v24312 - from the
  // later of the schedule and the expected time, so a flight hours late still has its takeoff).
  assert.deepEqual(got([Object.assign({}, NOTE, { up: T(13, 10, 47, 59) / 1000 })]), [], 'before 10:48');
  assert.deepEqual(got([Object.assign({}, NOTE, { up: T(13, 10, 48) / 1000 })]), ['AC7995|' + DUE13]);
  assert.deepEqual(got([Object.assign({}, NOTE, { up: T(13, 14, 18) / 1000 })]), ['AC7995|' + DUE13]);
  assert.deepEqual(got([Object.assign({}, NOTE, { up: T(13, 14, 18, 1) / 1000 })]), [], 'after 14:18');
  // Four hours late: delayed until 3:10 PM, up at 15:16.
  const late = rows().map((f) => (isRow(f, DUE13) ? Object.assign({}, f, { status: 'Delayed until 3:10 PM', actualTime: '3:10 PM' }) : f));
  assert.deepEqual(got([Object.assign({}, NOTE, { up: T(13, 15, 16) / 1000 })], late), ['AC7995|' + DUE13], 'a flight four hours late');
  // Cancelled and diverted rows take nothing.
  for (const s of ['Cancelled', 'Diverted']) {
    assert.deepEqual(got([NOTE], rows().map((f) => (isRow(f, DUE13) ? Object.assign({}, f, { status: s }) : f))), [], s);
  }
  // Two notes for the row: the one nearest the expected 11:18 wins, and each note goes to one row only.
  const two = R.yqmFoldTakeoffs(rows(), [{ cs: 'ACA7995', to: 'YUL', up: T(13, 11, 50) / 1000 }, { cs: 'JZA7995', to: 'YUL', up: T(13, 11, 20) / 1000 }]);
  const hit = two.filter((f) => f.liveUp);
  assert.equal(hit.length, 1);
  assert.equal(hit[0].liveUp.cs, 'JZA7995');
  assert.equal(hit[0].liveUp.w, WALL(13, 11, 20));
});

test('no Moncton offset (no time-zone data, or a browser without shortOffset): no wall clock, no note on any row, and yqmTimeObj keeps its AST guess', () => {
  // An old browser refuses shortOffset (RangeError); another answers with a
  // name and no offset. Either way the offset is unknown.
  const throwing = { DateTimeFormat: function () { throw new RangeError('timeZoneName must be short or long'); } };
  const named = { DateTimeFormat: function () { return { formatToParts: () => [{ type: 'timeZoneName', value: 'ADT' }] }; } };
  for (const [label, fake] of [['throws', throwing], ['a name only', named]]) {
    const R = router({ Intl: fake });
    assert.equal(R.yqmWallS(UP), null, label + ': no guess of the wall clock');
    // in daylight time too, where an AST guess would be an hour early
    assert.equal(R.yqmWallS(Date.UTC(2026, 6, 13, 14, 36) / 1000), null, label + ': July');
    const list = rows();
    const out = R.yqmFoldTakeoffs(list, [NOTE]);
    assert.equal(out.filter((f) => f.liveUp).length, 0, label + ': the note fits no row');
    assert.equal(out, list, label + ': the same list back');
    // the row stays the airport's own Delayed
    CLOCK.now = T(13, 11, 40);
    const f = R.yqmToAdbFlight(R.yqmFoldTakeoffs([DELAYED()], [NOTE])[0], 'Departure');
    assert.notEqual(f.status, 'departed', label);
    assert.equal(f._liveUp, undefined, label);
    // yqmTimeObj: unchanged, the -04:00 it always fell back to
    assert.equal(f.departure.scheduledTime.local, '2026-12-13 11:10:00-04:00', label);
  }
  // With the browser's own data, the same note is the 11:36 wall clock (and
  // daylight time is UTC-3).
  assert.equal(router().yqmWallS(Date.UTC(2026, 6, 13, 14, 36) / 1000), Date.UTC(2026, 6, 13, 11, 36) / 1000);
});

test('the adapter: Delayed until 11:18 AM with the note is Departed at the takeoff, timed; never a runway time', () => {
  CLOCK.now = T(13, 11, 40);
  const R = router();
  const f = R.yqmToAdbFlight(Object.assign(DELAYED(), { liveUp: LIVEUP }), 'Departure');
  assert.equal(f.status, 'departed');
  assert.equal(f.departure.revisedTime.local, '2026-12-13 11:36:27-04:00');
  assert.equal(f.departure.revisedTime.utc, '2026-12-13 15:36:27+00:00');
  assert.equal(f._claimTimed, true);
  assert.deepEqual(f._liveUp, { t: UP * 1000 });
  assert.equal(f.departure.runwayTime, undefined);
  assert.equal(f._liveDown, undefined);
  // without the note the row is the airport's
  const plain = router().yqmToAdbFlight(DELAYED(), 'Departure');
  assert.equal(plain.status, 'delayed');
  assert.equal(plain.departure.revisedTime.local, '2026-12-13 11:18:00-04:00');
  assert.equal(plain._liveUp, undefined);
  // On time, Boarding, Final call and Closed with the note: Departed too.
  for (const [s, want] of [['OnTime', 'ontime'], ['Boarding', 'boarding'], ['Final call', 'final'], ['Closed', 'gateclosed']]) {
    const x = router().yqmToAdbFlight(Object.assign(ac7995(s, '11:10 AM'), { liveUp: LIVEUP }), 'Departure');
    assert.equal(x.status, 'departed', s);
    assert.equal(x.departure.revisedTime.local, '2026-12-13 11:36:27-04:00', s);
    assert.equal(router().yqmToAdbFlight(ac7995(s, '11:10 AM'), 'Departure').status, want, s + ' without it');
  }
});

test('the adapter: the airport\'s own Departed keeps its word and time; Cancelled, Diverted, remembered rows and arrivals ignore the note; a note out of the window is refused', () => {
  CLOCK.now = T(13, 11, 40);
  const R = router();
  const own = R.yqmToAdbFlight(Object.assign(ac7995('Departed at 11:12 AM', '11:12 AM'), { liveUp: LIVEUP }), 'Departure');
  assert.equal(own.status, 'departed');
  assert.equal(own.departure.revisedTime.local, '2026-12-13 11:12:00-04:00', 'the airport\'s time');
  assert.deepEqual(own._liveUp, { t: UP * 1000 }, 'the takeoff rides along hidden');
  for (const s of ['Cancelled', 'Diverted']) {
    const x = router().yqmToAdbFlight(Object.assign(ac7995(s, '11:10 AM'), { liveUp: LIVEUP }), 'Departure');
    assert.equal(x.status, s.toLowerCase()); assert.equal(x._liveUp, undefined, s);
  }
  const R2 = router();
  const rem = R2.yqmToAdbFlight(Object.assign(DELAYED(), { remembered: true, liveUp: LIVEUP }), 'Departure');
  assert.equal(rem.status, 'delayed'); assert.equal(rem._liveUp, undefined, 'remembered');
  const arr = R2.yqmToAdbFlight(Object.assign(DELAYED(), { liveUp: LIVEUP }), 'Arrival');
  assert.equal(arr.status, 'delayed'); assert.equal(arr._liveUp, undefined, 'an arrival');
  assert.deepEqual(Object.keys(R2.keptUp()), [], 'none of them is kept');
  // out of the window, even handed straight to the adapter
  const early = Object.assign({}, LIVEUP, { w: WALL(13, 10, 47, 59), t: T(13, 10, 47, 59) / 1000 });
  const late = Object.assign({}, LIVEUP, { w: WALL(13, 14, 18, 1), t: T(13, 14, 18, 1) / 1000 });
  assert.equal(router().yqmToAdbFlight(Object.assign(DELAYED(), { liveUp: early }), 'Departure').status, 'delayed');
  assert.equal(router().yqmToAdbFlight(Object.assign(DELAYED(), { liveUp: late }), 'Departure').status, 'delayed');
  // v24312 - four hours late: delayed until 3:10 PM, up at 15:16
  const four = router().yqmToAdbFlight(ac7995('Delayed until 3:10 PM', '3:10 PM', { liveUp: Object.assign({}, LIVEUP, { w: WALL(13, 15, 16), t: T(13, 15, 16) / 1000 }) }), 'Departure');
  assert.equal(four.status, 'departed'); assert.equal(four.departure.revisedTime.local, '2026-12-13 15:16:00-04:00');
  // A kept note is checked again: the airport re-times the flight to 13:00 (an air return).
  const R3 = router();
  assert.equal(R3.yqmToAdbFlight(Object.assign(DELAYED(), { liveUp: LIVEUP }), 'Departure').status, 'departed');
  CLOCK.now = T(13, 12, 20);
  const back = R3.yqmToAdbFlight(ac7995('Delayed until 1:00 PM', '1:00 PM'), 'Departure');
  assert.equal(back.status, 'delayed', 'the airport\'s word again');
  assert.equal(back.departure.revisedTime.local, '2026-12-13 13:00:00-04:00');
  assert.equal(back._liveUp, undefined);
});

test('the page memory: a later answer without the note stays Departed; the earliest takeoff stays; kept 30 hours; tomorrow and the arrivals memory untouched', () => {
  const R = router();
  CLOCK.now = T(13, 11, 40);
  assert.equal(R.yqmToAdbFlight(Object.assign(DELAYED(), { liveUp: LIVEUP }), 'Departure').status, 'departed');
  assert.deepEqual(Object.keys(R.keptUp()), ['AC7995|' + DUE13]);
  assert.deepEqual(Object.keys(R.kept()), [], 'the arrivals memory (BD 61) is not used');
  // 11:45: the route did not answer, so no note came with the list.
  CLOCK.now = T(13, 11, 45);
  const again = R.yqmToAdbFlight(DELAYED(), 'Departure');
  assert.equal(again.status, 'departed', 'never back to Delayed until 11:18 AM');
  assert.equal(again.departure.revisedTime.local, '2026-12-13 11:36:27-04:00');
  // A later takeoff for the same row never replaces the earlier ...
  const later = Object.assign({}, LIVEUP, { w: LIVEUP.w + 240, t: LIVEUP.t + 240 });
  assert.equal(R.yqmToAdbFlight(Object.assign(DELAYED(), { liveUp: later }), 'Departure').departure.revisedTime.local, '2026-12-13 11:36:27-04:00');
  // ... an earlier one does.
  const earlier = Object.assign({}, LIVEUP, { w: LIVEUP.w - 360, t: LIVEUP.t - 360 });
  assert.equal(R.yqmToAdbFlight(Object.assign(DELAYED(), { liveUp: earlier }), 'Departure').departure.revisedTime.local, '2026-12-13 11:30:27-04:00');
  assert.equal(R.keptUp()['AC7995|' + DUE13].t, LIVEUP.t - 360);
  // Tomorrow's AC7995 is another row.
  const tomorrow = FEED.find((f) => isRow(f, DUE14));
  assert.equal(R.yqmToAdbFlight(tomorrow, 'Departure').status, 'ontime');
  // Kept 30 hours from the takeoff, no longer.
  CLOCK.now = T(14, 17, 29);
  assert.equal(R.yqmToAdbFlight(DELAYED(), 'Departure').status, 'departed');
  CLOCK.now = T(14, 17, 31);
  assert.equal(R.yqmToAdbFlight(DELAYED(), 'Departure').status, 'delayed');
  assert.deepEqual(Object.keys(R.keptUp()), [], 'pruned');
});

test('the whole list as the router maps it: the remembered rows still go to the gate maps only', () => {
  CLOCK.now = T(13, 11, 40);
  const R = router();
  const split = R.yqmSplitRemembered(R.yqmFoldTakeoffs(rows(), [NOTE]), 'Departure');
  const dep = split.list.filter((f) => f.number === 'AC7995');
  assert.deepEqual(dep.map((f) => f.status), ['departed', 'ontime']);
  assert.equal(split.kept.find((f) => f.number === 'AC7995').status, 'departed');
  assert.equal(split.kept.find((f) => f.number === 'AC7995').departure.revisedTime.local, '2026-12-12 11:06:00-04:00', 'yesterday keeps its own time');
});

// ── the board (fids-core.js) ────────────────────────────────────────────────
const CORE_FNS = ['adbTs', 'adbHHMM', '_adbNearestDayTs', '_adbLegUpdateTs', '_adbHappenedWord', '_adbClaimWithheld',
  'adbStatus', 'adbStatusInferred', '_fidsBoardRowPlace',
  '_gateOverrideWord', '_gateRawStatus', '_gateOutboundAtGate', '_gatePushLeft', '_gateRawAirborne', '_gateDepLeft', '_gateFlightLive'];
function board() {
  const src = [
    varLine(CORE, 'DEPART_TRAIL_HRS'), varLine(CORE, 'BOARDING_HOLD_MIN'), varLine(CORE, 'BOARD_TRAIL_MIN'),
    varLine(CORE, 'GATE_GRACE_MIN'), varLine(CORE, 'DELAY_HOLD_MIN'),
    varLine(CORE, '_ADB_EXPLICIT_STATUS'), varLine(CORE, '_ADB_CLAIM_AHEAD_TIMED_MS'), varLine(CORE, '_ADB_CLAIM_AHEAD_UNTIMED_MS'),
    ...CORE_FNS.map(fn),
    'return { ' + CORE_FNS.map((n) => n + ': ' + n).join(', ') + ', _ADB_EXPLICIT_STATUS: _ADB_EXPLICIT_STATUS };'
  ].join('\n');
  return new Function(src)();
}
// mapADB over the fields these rules read (as tests/live-landed-board.test.js
// does), for a departure row.
function mapRow(B, f, now) {
  const side = f.departure || {};
  const pick = (t) => (t && (t.local || t.utc)) || null;
  const schedTs = B.adbTs(pick(side.scheduledTime));
  const revL = pick(side.runwayTime) || pick(side.predictedTime) || pick(side.revisedTime);
  const revTs = revL ? B._adbNearestDayTs(B.adbTs(revL), schedTs) : null;
  const st = B.adbStatus(f, 'dep', schedTs, now);
  const withheld = B._adbClaimWithheld(f, 'dep', st);
  return {
    flight: f.number, status: st, _stInferred: B.adbStatusInferred(f, st),
    _stExplicit: B._ADB_EXPLICIT_STATUS.test(String(f.status || '').replace(/[\s_-]+/g, '').toLowerCase()) && !withheld,
    _sortTs: schedTs, _revTs: revTs || null, time: B.adbHHMM(pick(side.scheduledTime)),
    upd: (revTs && Math.abs(revTs - schedTs) > 5 * MIN) ? B.adbHHMM(revL) : null,
    _locIata: 'YUL', _actualDepTime: pick(side.runwayTime), _withheld: withheld
  };
}

test('the board: Departed 11:36, believed and not withheld; in the recent group until 12:06, gone at 12:07 and at 13:10; without the note still on at 13:10', () => {
  const B = board();
  CLOCK.now = T(13, 11, 40);
  const f = router().yqmToAdbFlight(Object.assign(DELAYED(), { liveUp: LIVEUP }), 'Departure');
  const r = mapRow(B, f, T(13, 11, 40));
  assert.equal(r.status, 'departed');
  assert.equal(r._withheld, false);
  assert.equal(r._stExplicit, true);
  assert.equal(r._stInferred, false);
  assert.equal(r._revTs, T(13, 11, 36, 27));
  assert.equal(r.upd, '11:36', 'the Revised column: the takeoff');
  assert.equal(varLine(CORE, 'BOARD_TRAIL_MIN'), 'var BOARD_TRAIL_MIN = 30;');
  assert.equal(B._fidsBoardRowPlace(r, T(13, 12, 6)), 'past');
  assert.equal(B._fidsBoardRowPlace(r, T(13, 12, 7)), '');
  assert.equal(B._fidsBoardRowPlace(r, T(13, 13, 10)), '');
  // The day's bug: without the note the airport's Delayed stays on until the
  // three-hour stop past the 11:10 schedule.
  const plain = mapRow(B, router().yqmToAdbFlight(DELAYED(), 'Departure'), T(13, 13, 10));
  assert.equal(plain.status, 'delayed');
  assert.equal(B._fidsBoardRowPlace(plain, T(13, 13, 10)), 'live');
  assert.equal(B._fidsBoardRowPlace(plain, T(13, 14, 10, 1)), '');
  // The gate frees the door: Departed is gone, and in the feed's own words.
  assert.equal(B._gateFlightLive(r, T(13, 11, 40)), false);
  assert.equal(B._gateDepLeft(r, T(13, 11, 40)), true);
  assert.equal(B._gateRawAirborne(r), true);
});

test('the 3 hours of the takeoff window are the board\'s own DEPART_TRAIL_HRS', () => {
  assert.match(varLine(CORE, 'DEPART_TRAIL_HRS'), /^(?:var|const) DEPART_TRAIL_HRS = 3;$/);
  const fold = fnIn(ROUTER, 'yqmFoldTakeoffs');
  const adapter = fnIn(ROUTER, 'yqmToAdbFlight');
  assert.ok(fold.includes('w > Math.max(exp, f.localTimestamp) + 3 * 3600'), 'the fold');
  assert.ok(adapter.includes('Number(n.w) <= f.localTimestamp + Math.max(0, revDelta * 60) + 3 * 3600'), 'the adapter');
  assert.ok(fold.includes('w < exp - 1800') && adapter.includes('f.localTimestamp + revDelta * 60 - 1800'), '30 minutes before the expected time');
});

// ── the request (feed-router.js) ────────────────────────────────────────────
test('the notes come from the page\'s own site, for departures only, once a minute at most; any failure is no notes', async () => {
  const asked = [];
  const ok = (body) => async (url, init) => { asked.push({ url, init }); return { ok: true, async json() { return body; } }; };
  const loc = { protocol: 'https:', hostname: 'fids.orionconnected.com' };
  CLOCK.now = T(13, 11, 40);
  let R = router({ location: loc, fetch: ok({ ap: 'YQM', now: UP + 200, takeoffs: [NOTE] }) });
  assert.deepEqual(await R.yqmTakeoffNotes(), [NOTE]);
  assert.equal(asked.length, 1);
  assert.equal(asked[0].url, '/traffic/YQM/takeoffs', 'same origin, a path only');
  assert.equal(asked[0].init.credentials, 'same-origin');
  CLOCK.now = T(13, 11, 40, 59);
  assert.deepEqual(await R.yqmTakeoffNotes(), [NOTE]);
  assert.equal(asked.length, 1, 'kept a minute');
  CLOCK.now = T(13, 11, 41, 1);
  await R.yqmTakeoffNotes();
  assert.equal(asked.length, 2, 'asked again after a minute');
  // failures: a 404, a throw, a wrong airport, a file page, no fetch
  const fails = [
    router({ location: loc, fetch: async () => ({ ok: false, status: 404 }) }),
    router({ location: loc, fetch: async () => { throw new TypeError('Failed to fetch'); } }),
    router({ location: loc, fetch: async () => ({ ok: true, async json() { throw new SyntaxError('html'); } }) }),
    router({ location: loc, fetch: ok({ ap: 'YHZ', takeoffs: [NOTE] }) }),
    router({ location: { protocol: 'file:' }, fetch: ok({ ap: 'YQM', takeoffs: [NOTE] }) }),
    router({ location: loc }),
    router({}),
  ];
  for (const F of fails) assert.deepEqual(await F.yqmTakeoffNotes(), []);
  // 3 s at most: a request that never answers is no notes.
  const timers = [];
  R = router({ location: loc, fetch: () => new Promise(() => {}), setTimeout: (f, ms) => { timers.push(ms); return setTimeout(f, 0); } });
  assert.deepEqual(await R.yqmTakeoffNotes(), []);
  assert.deepEqual(timers, [3000]);
});

test('the router asks for the notes for the departures list only, and only when the worker did not fold them (X-Feed-Up), never from the proxy or the receiver map', () => {
  const at = ROUTER.indexOf("if (iata === 'YQM') {\n    const seg = direction === 'Departure' ? 'departures' : 'arrivals';");
  assert.ok(at > 0);
  const block = ROUTER.slice(at, ROUTER.indexOf('    console.warn(`[FIDS] YQM cyqm.ca feed ${direction}: ${_lastWhy} after 3 attempts`);', at));
  // v24294 — the worker folds them itself and says so; the page folds only without that word
  assert.doesNotMatch(block, /_yqmUpNotes/, 'no longer asked before the answer is in');
  assert.match(block, /_upDone = direction === 'Departure' && String\(\(r\.headers && r\.headers\.get\('X-Feed-Up'\)\) \|\| ''\) === 'rx';/);
  assert.match(block, /const rowsAll = \(direction === 'Departure' && !_upDone\) \? yqmFoldTakeoffs\(rowsFeed, await yqmTakeoffNotes\(\)\) : rowsFeed;[\s\S]*const _split = yqmSplitRemembered\(rowsAll, direction\);/);
  // never from the browser's own cache (a load the brain starts must find the fold)
  assert.match(block, /await fetch\(attempt === 3 \? yqmUrl \+ '\?lastgood=1' : yqmUrl, \{ cache: 'no-store', headers: \{ 'Accept': 'application\/json' \}, signal: _stop \? _stop\.signal : undefined \}\);/);
  const notes = fnIn(ROUTER, 'yqmTakeoffNotes');
  assert.ok(!/fids-proxy|workers\.dev|\/adsb\/|acadiecentre|adsb\.orionconnected|now\.json/.test(notes), 'the board site itself');
  assert.equal((ROUTER.match(/\/traffic\/YQM\/takeoffs/g) || []).length, 2, 'one request (and its comment)');
});

// ── the phone (app.html) ────────────────────────────────────────────────────
function appFn(name) {
  const at = APP.search(new RegExp('\\n(async )?function ' + name + '\\('));
  assert.ok(at >= 0, name + ' must exist');
  return braceFrom(APP, at + 1, name);
}
const appLine = (re) => { const m = APP.match(re); assert.ok(m); return m[0]; };

test('the phone says Departed at 11:36, the boards\' word in all nine languages; its webhook overlay fills only the aircraft', async () => {
  const card = new Function(['Date', 'REGIONAL_FAM', 'AIRLINE', 'BRAND', 'REGIONAL_OP', 'wmUrls'],
    appFn('adbHHMM') + appFn('inferOperator') + appFn('nearestDayTs') + APP_CLAIM + appFn('adbToCard') + '; return adbToCard;')(FakeDate, {}, {}, {}, {}, () => null);
  CLOCK.now = T(13, 11, 40);
  const c = card(router().yqmToAdbFlight(Object.assign(DELAYED(), { liveUp: LIVEUP }), 'Departure'), 'dep');
  assert.equal(c.state, 'departed');
  assert.equal(c.estTime, '11:36'); assert.equal(c.schedTime, '11:10');
  const ST = new Function(appLine(/^const ST_WORD=\{[\s\S]*?\};/m) + '; return ST_WORD;')();
  assert.deepEqual(ST.departed, ['stDeparted', 'ontime']);
  for (const L of BoardStrings.LANGS) assert.ok(BoardStrings.bs('stDeparted', L), 'stDeparted in ' + L);
  assert.equal(BoardStrings.LANGS.length, 9);

  // v24294 — the webhook overlay (fetchDir) fills in the aircraft only: the
  // row keeps its status, its times, its stamp and our takeoff.
  const now = Date.now();
  const iso = (ms) => new Date(ms).toISOString().replace('T', ' ').slice(0, 19) + '+00:00';
  const mk = (n, extra) => Object.assign({ number: n, status: 'Delayed', departure: { scheduledTime: { utc: iso(now - 30 * MIN) } } }, extra || {});
  const STAMP = { v: 1, d: 'dep', w: 'departed', k: 'x', c: 'departed', m: 90 };
  const ours = mk('AC7995', { status: 'departed', _liveUp: { t: now - 4 * MIN }, _st: STAMP });
  const other = mk('PD2370');
  const list = [ours, other];
  const hook = (n) => ({ received_at: new Date(now - MIN).toISOString(), flight: mk(n, { status: 7, _fromHook: true, aircraft: { reg: 'C-GKQE', model: 'De Havilland Canada Dash 8-400' } }) });
  const fetchDir = new Function('adbFetch', 'CACHED_ICAO', 'APP_PROXY', 'fetch', 'claimAheadMs', 'adbToCard', 'cardList', 'TZ',
    'adbFmt', 'cityCodeOf', 'CURAP',
    appFn('adbTs') + appFn('_hookAircraft') + appFn('fetchDir') + '; return fetchDir;')(
    async () => ({ departures: list }), { YQM: 'CYQM' }, 'https://proxy.invalid',
    async () => ({ ok: true, async json() { return { flights: [hook('AC7995'), hook('PD2370')] }; } }),
    () => 0, (x) => ({ flight: x.number, schedTime: '11:10', raw: x }), (all) => all, {}, () => '', () => '',
    'YQM');
  const got = await fetchDir('dep', 'YQM');
  const by = Object.fromEntries(got.map((x) => [x.flight, x.raw]));
  assert.equal(by.AC7995.status, 'departed', 'the row keeps its word');
  assert.equal(by.AC7995._liveUp, ours._liveUp, 'and our takeoff');
  assert.equal(by.AC7995._st, STAMP, 'and its stamp');
  assert.equal(by.AC7995.aircraft.reg, 'C-GKQE', 'the push gives the tail');
  assert.equal(by.PD2370.status, 'Delayed', 'no row takes the push record whole');
  assert.equal(by.PD2370._fromHook, undefined);
  assert.equal(by.PD2370.aircraft.reg, 'C-GKQE');
  assert.equal(list[0], ours, 'the list adbFetch handed over is not changed');
  assert.equal(ours.aircraft, undefined);
});
