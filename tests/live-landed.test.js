'use strict';

// WHY THIS EXISTS
//
// BD 61. Moncton's own list (cyqm.ca) said Arrived about nine minutes after
// AC1986 was down on 2026-12-03, and until then kept "Delayed until 12:01 AM"
// on a jet already on the ground. The FR24 fixes the screens already pay for
// saw the landing first. The worker now notes, once per leg, a fix that is on
// the ground at our field, slow, a few minutes after an airborne fix of the
// same leg near the field (liveMoveJudge, in acTrackAppend, the one place a
// new FR24 fix enters the worker), keeps the note per airport
// (live:v1:YQM:arr), and hands it to the matching cyqm.ca arrival row as
// liveDown (yqmLiveFold), on the live answer and on the last good copy alike.
// The board side is tests/live-landed-board.test.js.
//
// Fake KV, fake fetch, no network: nothing here reaches FR24 or a live route.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const workerPath = path.join(root, 'workers', 'fids-proxy.js');
const WORKER = fs.readFileSync(workerPath, 'utf8');
const load = () => import(workerPath);

function fakeKv(opts) {
  const o = opts || {};
  const m = new Map();
  const log = { gets: [], puts: [] };
  return {
    m, log,
    async get(k, t) {
      log.gets.push(k);
      if (o.getThrows && o.getThrows(k)) throw new Error('KV down');
      const v = m.has(k) ? m.get(k).v : null;
      return (v && t && t.type === 'json') ? JSON.parse(v) : v;
    },
    async put(k, v, p) { log.puts.push(k); m.set(k, { v, ttl: p && p.expirationTtl }); },
  };
}
const LIVE = 'live:v1:YQM:arr';
const doc = (kv) => (kv.m.has(LIVE) ? JSON.parse(kv.m.get(LIVE).v) : null);
const trk = (kv, id) => (kv.m.has('trk:v1:' + id) ? JSON.parse(kv.m.get('trk:v1:' + id).v) : null);
const livePuts = (kv) => kv.log.puts.filter((k) => k === LIVE).length;

// 2026-12-04 UTC; Moncton is on AST (UTC-4): 03:57Z is 23:57 on Dec 3.
const Z = (h, m, s) => Date.UTC(2026, 11, 4, h, m, s || 0);
const iso = (ms) => new Date(ms).toISOString().replace('.000Z', 'Z');
const sec = (ms) => Math.round(ms / 1000);
const ID = '3c1a2b4d';
// Rouge AC1986 from Toronto as FR24 files it.
const LEG = { fr24_id: ID, flight: 'RV1986', callsign: 'ROU1986', hex: 'c07c1a', reg: 'C-FFIQ', type: 'B38M',
  orig_iata: 'YYZ', dest_iata: 'YQM', track: 240 };
const fix = (o) => Object.assign({}, LEG, o);
const ASK = { kind: 'flight', subject: 'AC1986', match: true };
// About 1.7 nm east-northeast of the field, on the approach to runway 24.
const FINAL = { lat: 46.125, lon: -64.645 };
// On runway 24, at the field.
const ROLL = { lat: 46.112, lon: -64.69 };
const STAND_1A = [46.11611, -64.6868];
const A_TS = Z(3, 55, 30), G_TS = Z(3, 57, 10);
const airborne = (o) => fix(Object.assign({}, FINAL, { alt: 900, gspeed: 135, vspeed: -700, timestamp: iso(A_TS) }, o));
const ground = (o) => fix(Object.assign({}, ROLL, { alt: 0, gspeed: 40, timestamp: iso(G_TS) }, o));

// The approach, then one more fix; each received 10 s after FR24 stamped it.
async function land(W, second, opts) {
  const o = opts || {};
  const kv = fakeKv(o.kv);
  const env = { FIDS_LIVE_FLIGHTS: kv };
  const first = o.first || airborne();
  await W.acTrackAppend(env, first, (Date.parse(first.timestamp) || A_TS) + 10000, o.ask || ASK);
  const at = o.at || ((Date.parse(second.timestamp) || G_TS) + 10000);
  await W.acTrackAppend(env, second, at, o.ask || ASK);
  return { kv, env };
}

// ── the note ─────────────────────────────────────────────────────────────

test('down: a slow ground fix at the field after an airborne one near it is noted, at FR24\'s own times', async () => {
  const W = await load();
  const { kv } = await land(W, ground());
  const d = doc(kv);
  assert.ok(d && d.rows && d.rows[ID], 'the leg is noted under its fr24_id');
  const e = d.rows[ID];
  assert.equal(e.dn, sec(G_TS), 'down at the ground fix\'s own FR24 time');
  assert.equal(e.up, sec(A_TS), 'after the last airborne fix\'s own time');
  assert.notEqual(e.dn, sec(G_TS + 10000), 'never the worker\'s clock');
  assert.equal(e.st, 0, 'rolling at 40 kt is not on a stand');
  assert.equal(e.fl, 'RV1986'); assert.equal(e.cs, 'ROU1986');
  assert.equal(e.o, 'YYZ'); assert.equal(e.d, 'YQM');
  assert.equal(kv.m.get(LIVE).ttl, 31 * 3600, 'kept 31 hours');
  // The leg's own track carries the markers, and keeps every point.
  const r = trk(kv, ID);
  assert.deepEqual(r.mv, { ap: 'YQM', dn: sec(G_TS), up: sec(A_TS) });
  assert.equal(r.pts.length, 2);
});

test('refused: the wrong field, an old or far approach, a taxi out, a stale, unstamped, unnamed or unmatched fix', async () => {
  const W = await load();
  const none = (kv, why) => {
    assert.equal(doc(kv), null, why + ': no note');
    assert.equal(livePuts(kv), 0, why + ': nothing written');
    const r = kv.m.has('trk:v1:' + ID) ? trk(kv, ID) : null;
    assert.ok(!r || !r.mv, why + ': no marker');
  };
  // The inbound's first ground answer is the aeroplane still at Toronto.
  none((await land(W, ground({ lat: 43.6772, lon: -79.6306, gspeed: 12 }),
    { first: airborne({ lat: 43.70, lon: -79.60, alt: 1500 }) })).kv, 'on the ground at YYZ for a leg to YQM');
  // The last airborne fix 6 minutes before the ground one.
  none((await land(W, ground(), { first: airborne({ timestamp: iso(G_TS - 6 * 60000) }) })).kv, 'airborne 6 min before');
  // ... or 20 nm out.
  none((await land(W, ground(), { first: airborne({ lat: 46.11 + 37.04 / 111.2, lon: -64.68 }) })).kv, 'airborne 20 nm out');
  // A departure taxiing out: ground fixes at the field and nothing airborne
  // before them on the leg, with or without its origin.
  for (const org of ['YQM', undefined]) {
    const out = { fr24_id: ID, flight: 'RV1985', callsign: 'ROU1985', orig_iata: org, dest_iata: 'YYZ', alt: 0 };
    none((await land(W, Object.assign({}, out, ROLL, { gspeed: 15, timestamp: iso(G_TS) }),
      { first: Object.assign({}, out, { lat: 46.1155, lon: -64.6875, gspeed: 5, timestamp: iso(G_TS - 120000) }) })).kv,
    'taxi out from ' + org);
  }
  // A ground fix FR24 stamped 5 minutes before the worker got it.
  none((await land(W, ground(), { at: G_TS + 5 * 60000 })).kv, 'stale');
  // A fix stamped ahead of the worker's clock would print a landing still to come.
  none((await land(W, ground(), { at: G_TS - 2 * 60000 })).kv, 'stamped 2 min in the future');
  assert.ok(doc((await land(W, ground(), { at: G_TS - 30000 })).kv), 'stamped 30 s ahead (clock skew) is still taken');
  // No FR24 timestamp: the track stamps it with the worker's clock, never evidence.
  const unstamped = ground(); delete unstamped.timestamp;
  none((await land(W, unstamped, { at: G_TS })).kv, 'no timestamp');
  // No fr24_id: the track's fallback key is never a leg.
  const kvNoId = fakeKv(), envNoId = { FIDS_LIVE_FLIGHTS: kvNoId };
  const a0 = airborne(), g0 = ground(); delete a0.fr24_id; delete g0.fr24_id;
  await W.acTrackAppend(envNoId, a0, A_TS + 10000, ASK);
  await W.acTrackAppend(envNoId, g0, G_TS + 10000, ASK);
  assert.equal(doc(kvNoId), null, 'no fr24_id: no note');
  assert.ok(kvNoId.m.has('trk:v1:RV1986-2026-12-04'), 'the track is still kept, under its fallback key');
  // FR24's row is not the flight asked for (_pMatch false).
  none((await land(W, ground(), { ask: { kind: 'flight', subject: 'AC1986', match: false } })).kv, '_pMatch false');
  // A caller that says nothing of what was asked.
  const oldCaller = fakeKv();
  await W.acTrackAppend({ FIDS_LIVE_FLIGHTS: oldCaller }, airborne(), A_TS + 10000);
  await W.acTrackAppend({ FIDS_LIVE_FLIGHTS: oldCaller }, ground(), G_TS + 10000);
  none(oldCaller, 'a call with no ask');
  // Below zero is not exactly zero.
  none((await land(W, ground({ alt: -25 }))).kv, 'alt -25');
  // Zero feet at approach speed: short final on a high-pressure day.
  none((await land(W, ground({ gspeed: 120 }))).kv, 'alt 0 at 120 kt, no vspeed');
  none((await land(W, ground({ gspeed: 71 }))).kv, 'alt 0 at 71 kt');
  // Zero feet still descending.
  none((await land(W, ground({ gspeed: 60, vspeed: -700 }))).kv, 'alt 0 with vspeed -700');
  // No speed at all.
  const noSpeed = ground(); delete noSpeed.gspeed;
  none((await land(W, noSpeed)).kv, 'no gspeed');
  // FR24 says the position is estimated.
  none((await land(W, ground({ source: 'ESTIMATED' }))).kv, 'source estimated');
  none((await land(W, ground({ source: 'estimated' }))).kv, 'source estimated, lower case');
  // A source that is not an estimate, and the limits themselves, are evidence.
  assert.ok(doc((await land(W, ground({ source: 'ADSB' }))).kv), 'source ADSB');
  assert.ok(doc((await land(W, ground({ gspeed: 70, vspeed: -150 }))).kv), '70 kt, -150 ft/min');
  assert.ok(doc((await land(W, ground(), { first: airborne({ timestamp: iso(G_TS - 5 * 60000) }) })).kv), 'airborne exactly 5 min before');
});

test('refused by the origin guard alone: the same approach and roll on a leg filed from Moncton', async () => {
  const W = await load();
  const none = (kv, why) => {
    assert.equal(doc(kv), null, why + ': no note');
    assert.equal(livePuts(kv), 0, why + ': nothing written');
    const r = kv.m.has('trk:v1:' + ID) ? trk(kv, ID) : null;
    assert.ok(r && r.pts.length === 2, why + ': both points still kept on the track');
    assert.ok(!r.mv, why + ': no marker');
  };
  // An airborne fix near the field 100 s before a slow ground fix on the
  // runway: every other rule takes it, as a leg filed from Toronto shows ...
  assert.ok(doc((await land(W, ground())).kv), 'filed from YYZ: a landing');
  // ... but on a leg filed from YQM it is an air return, or a departure whose
  // pressure altitude read above zero while it taxied: never our landing.
  const ret = { flight: 'RV1985', callsign: 'ROU1985', orig_iata: 'YQM', dest_iata: 'YYZ' };
  none((await land(W, ground(ret), { first: airborne(ret) })).kv, 'filed from YQM');
  // The origin the track already holds is enough when the ground fix names none.
  const bare = ground(ret); delete bare.orig_iata;
  none((await land(W, bare, { first: airborne(ret) })).kv, 'origin on the track only');
});

test('on its stand: two stopped fixes 180 s apart within 30 m (S1); one 0 kt fix by a stand (S2)', async () => {
  const W = await load();
  // S1: down on the roll, then two stopped fixes on the apron 180 s apart.
  const { kv, env } = await land(W, ground());
  const APRON = { lat: 46.1138, lon: -64.6858 };
  const S1a = Z(3, 59, 0), S1b = Z(4, 2, 0);
  await W.acTrackAppend(env, ground(Object.assign({}, APRON, { gspeed: 2, timestamp: iso(S1a) })), S1a + 10000, ASK);
  assert.ok(!(doc(kv).rows[ID].st > 0), 'one stopped fix is not parked (it may be holding short)');
  await W.acTrackAppend(env, ground({ lat: APRON.lat + 0.0001, lon: APRON.lon, gspeed: 1, timestamp: iso(S1b) }), S1b + 10000, ASK);
  const e = doc(kv).rows[ID];
  assert.equal(e.st, sec(S1b), 'stopped: on its stand');
  assert.equal(e.dn, sec(G_TS), 'the landing time is not moved');
  assert.equal(livePuts(kv), 2, 'two writes: down, then stop');
  assert.equal(trk(kv, ID).mv.st, sec(S1b));
  // ... and not when the two are more than 30 m apart.
  const far = await land(W, ground());
  await W.acTrackAppend(far.env, ground(Object.assign({}, APRON, { gspeed: 2, timestamp: iso(S1a) })), S1a + 10000, ASK);
  await W.acTrackAppend(far.env, ground({ lat: APRON.lat + 0.0005, lon: APRON.lon, gspeed: 1, timestamp: iso(S1b) }), S1b + 10000, ASK);
  assert.ok(!(doc(far.kv).rows[ID].st > 0), '55 m apart is still moving');

  // S2: the first ground fix is already the aeroplane at 0 kt, 20 m from 1A.
  const near = (m) => ({ lat: STAND_1A[0] - m / 111195, lon: STAND_1A[1] });
  const stands = Object.values(W._liveStands.YQM);
  const closest = (p) => Math.min(...stands.map((s) => W.liveKm(p.lat, p.lon, s[0], s[1]) * 1000));
  assert.ok(Math.abs(closest(near(20)) - 20) < 1, '20 m from 1A, the nearest stand');
  const s2 = await land(W, ground(Object.assign(near(20), { gspeed: 0, timestamp: iso(G_TS) })));
  const e2 = doc(s2.kv).rows[ID];
  assert.equal(e2.dn, sec(G_TS)); assert.equal(e2.st, sec(G_TS), 'down and stopped on one fix');
  assert.equal(livePuts(s2.kv), 1, 'one write for both');
  // 40 m from every stand: down, not stopped.
  const p40 = near(40);
  assert.ok(closest(p40) > 25, 'more than 25 m from every stand');
  const s40 = await land(W, ground(Object.assign(p40, { gspeed: 0 })));
  assert.equal(doc(s40.kv).rows[ID].dn, sec(G_TS));
  assert.equal(doc(s40.kv).rows[ID].st, 0, '40 m from 1A is the taxilane');
  // 20 m from 1A but still moving at 2 kt: down, not stopped.
  const s2kt = await land(W, ground(Object.assign(near(20), { gspeed: 2 })));
  assert.equal(doc(s2kt.kv).rows[ID].st, 0, '2 kt is not stopped');
});

test('the note is written only when something changes, and the markers outlive acTrackAddPoint', async () => {
  const W = await load();
  const { kv, env } = await land(W, ground());
  assert.equal(livePuts(kv), 1);
  // Taxiing in: more ground fixes, nothing new to say.
  for (const [t, lon] of [[Z(3, 58, 10), -64.692], [Z(3, 59, 20), -64.690]]) {
    await W.acTrackAppend(env, ground({ lon, gspeed: 15, timestamp: iso(t) }), t + 10000, ASK);
  }
  assert.equal(livePuts(kv), 1, 'no write while taxiing');
  const r = trk(kv, ID);
  assert.equal(r.pts.length, 4, 'every fix still on the track');
  assert.deepEqual(r.mv, { ap: 'YQM', dn: sec(G_TS), up: sec(A_TS) }, 'the markers carried on every write');
  // acTrackAddPoint alone keeps only f, o, d, pts: the judge carries them.
  const bare = W.acTrackAddPoint(r, ground({ lon: -64.689, gspeed: 10, timestamp: iso(Z(4, 0, 30)) }), Z(4, 0, 40));
  assert.equal(bare.mv, undefined);
  W.liveMoveJudge(r, bare, ground({ lon: -64.689, gspeed: 10, timestamp: iso(Z(4, 0, 30)) }), ASK, Z(4, 0, 40));
  assert.deepEqual(bare.mv, r.mv);
  // A note that could not be read is never written over, and the leg is not
  // marked down, so a later fix can try again.
  const flaky = await land(W, ground(), { kv: { getThrows: (k) => k === LIVE } });
  assert.equal(flaky.kv.m.has(LIVE), false);
  assert.equal(trk(flaky.kv, ID).mv, undefined);
  // /fltrack serves the track's points, never its markers.
  const at = WORKER.indexOf('const _tm = path.match(/^\\/fltrack\\/');
  assert.ok(at > 0);
  assert.match(WORKER.slice(at, at + 2000), /out = \{ f, id, o: rec\.o \|\| null, d: rec\.d \|\| null, pts: rec\.pts \};/);
});

test('merge: the earlier landing is kept, a stand once seen stays, old rows go, at most 200', async () => {
  const W = await load();
  const now = Z(4, 10);
  const t57 = sec(Z(3, 57)), t59 = sec(Z(3, 59)), t55 = sec(Z(3, 55));
  const base = { v: 1, rows: { [ID]: { fl: 'RV1986', cs: 'ROU1986', o: 'YYZ', d: 'YQM', up: t55, dn: t57, st: 0, at: t57 } } };
  let m = W.liveMoveMerge(base, ID, { fl: 'RV1986', cs: 'ROU1986', o: 'YYZ', d: 'YQM', up: t57, dn: t59, st: 0, at: t59 }, now);
  assert.equal(m.rows[ID].dn, t57, 'a later write never moves the landing later');
  assert.equal(m.rows[ID].up, t55, 'with its own airborne time');
  m = W.liveMoveMerge(m, ID, { fl: 'RV1986', cs: 'ROU1986', up: t55, dn: t57, st: t59, at: t59 }, now);
  assert.equal(m.rows[ID].st, t59);
  m = W.liveMoveMerge(m, ID, { fl: 'RV1986', cs: 'ROU1986', up: t55, dn: t57, st: 0, at: t59 }, now);
  assert.equal(m.rows[ID].st, t59, 'a stand once seen stays');
  // An earlier landing does replace a later one (a lost marker cannot move it later).
  m = W.liveMoveMerge(m, ID, { fl: 'RV1986', cs: 'ROU1986', up: t55 - 60, dn: t55 + 30, st: 0, at: t59 }, now);
  assert.equal(m.rows[ID].dn, t55 + 30);
  // Rows over 30 hours old are dropped; at most 200 kept, the latest landings.
  const many = { v: 1, rows: { old: { fl: 'PD2381', cs: 'POE2381', dn: sec(now) - 31 * 3600, st: 0 } } };
  for (let i = 0; i < 205; i++) many.rows['x' + i] = { fl: 'PD' + i, cs: 'POE' + i, dn: sec(now) - 3600 - i, st: 0 };
  const cut = W.liveMoveMerge(many, 'new', { fl: 'AC1', cs: 'ACA1', dn: sec(now) - 60, st: 0 }, now);
  assert.equal(Object.keys(cut.rows).length, 200);
  assert.ok(!cut.rows.old, 'over 30 hours old');
  assert.ok(cut.rows.new && cut.rows.x0 && !cut.rows.x204, 'the latest kept');
  // Through liveMoveRecord, with the note already in KV.
  const kv = fakeKv();
  kv.m.set(LIVE, { v: JSON.stringify(base) });
  const next = { f: 'RV1986', o: 'YYZ', d: 'YQM', pts: [], mv: { ap: 'YQM', dn: t59, up: t57 } };
  assert.equal(await W.liveMoveRecord({ FIDS_LIVE_FLIGHTS: kv }, ID, next, ground(), now), true);
  assert.equal(doc(kv).rows[ID].dn, t57);
});

// ── the fold ─────────────────────────────────────────────────────────────

// A cyqm.ca arrival row. `at` is Moncton's wall clock written as UTC (s).
const W12 = (s) => {
  const d = new Date(s * 1000); let h = d.getUTCHours(); const ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12;
  return h + ':' + String(d.getUTCMinutes()).padStart(2, '0') + ' ' + ap;
};
function row(flight, at, status, actual, extra) {
  const m = flight.match(/^([A-Z0-9]{2})(\d+)$/);
  return Object.assign({ flightId: flight, flightNumber: m[2], airlineName: 'Air Canada', airlineCode: m[1],
    airportCity: 'Toronto', airportCode: 'YYZ', localTimestamp: at, scheduledTime: W12(at), terminal: '', gate: '4',
    status, actualTime: actual != null ? W12(actual) : W12(at) }, extra || {});
}
// Moncton wall clock on Dec 3 (AST), as cyqm.ca writes it.
const WALL = (d, hh, mm) => Date.UTC(2026, 11, d, hh, mm) / 1000;
const NOTE = { fl: 'RV1986', cs: 'ROU1986', o: 'YYZ', d: 'YQM', up: sec(A_TS), dn: sec(G_TS), st: 0, at: sec(G_TS) };
const DOC = (rows) => ({ v: 1, rows });

test('fold: AC1986 "Delayed until 12:01 AM" takes the RV1986 / ROU1986 landing; Arrived rows take it as a hidden note', async () => {
  const W = await load();
  const due = WALL(3, 23, 40), exp = WALL(4, 0, 1);
  const rows = [
    row('AC1986', due, 'Delayed until 12:01 AM', exp),
    row('PD2381', WALL(3, 21, 30), 'Arrived at 9:47 PM', WALL(3, 21, 47), { airlineCode: 'PD', airlineName: 'Porter' }),
  ];
  const f = W.yqmLiveFold(rows, DOC({ [ID]: NOTE }), Z(3, 59));
  assert.equal(f.n, 1);
  assert.deepEqual(f.rows[0].liveDown, { w: WALL(3, 23, 57) + 10, t: sec(G_TS), up: WALL(3, 23, 55) + 30, st: 0, by: 'fr24' });
  assert.equal(f.rows[0].status, 'Delayed until 12:01 AM', 'the airport\'s own words are left as they are');
  assert.equal(f.rows[1].liveDown, undefined, 'another flight takes nothing');
  assert.equal(rows[0].liveDown, undefined, 'the list handed in is not changed');
  // On a stand: st 1.
  assert.equal(W.yqmLiveFold(rows, DOC({ [ID]: Object.assign({}, NOTE, { st: sec(Z(4, 0)) }) }), 0).rows[0].liveDown.st, 1);
  // The airport has said Arrived: the note still rides along (the gate's caption time).
  const arrived = W.yqmLiveFold([row('AC1986', due, 'Arrived at 12:05 AM', WALL(4, 0, 5))], DOC({ [ID]: NOTE }), 0);
  assert.equal(arrived.n, 1);
  assert.equal(arrived.rows[0].liveDown.t, sec(G_TS));
  // Filed under AC itself, with Air Canada's own callsign: the same.
  assert.equal(W.yqmLiveFold(rows, DOC({ x: Object.assign({}, NOTE, { fl: 'AC1986', cs: 'ACA1986' }) }), 0).n, 1);
  // A revision letter on either side is the same flight.
  assert.equal(W.yqmLiveFold([row('AC1986', due, 'Delayed until 12:01 AM', exp, { flightId: 'AC1986A' })], DOC({ x: NOTE }), 0).n, 1);
  assert.equal(W.yqmLiveFold(rows, DOC({ x: Object.assign({}, NOTE, { fl: 'RV1986B' }) }), 0).n, 1);
});

test('fold: never Cancelled, Diverted, remembered, yesterday\'s leg, another carrier\'s number, or a departure list', async () => {
  const W = await load();
  const due = WALL(3, 23, 40), exp = WALL(4, 0, 1);
  const d = DOC({ [ID]: NOTE });
  const one = (r, doc2) => W.yqmLiveFold([r], doc2 || d, 0);
  assert.equal(one(row('AC1986', due, 'Cancelled')).n, 0);
  assert.equal(one(row('AC1986', due, 'Diverted')).n, 0);
  assert.equal(one(row('AC1986', due, 'Arrived at 12:05 AM', WALL(4, 0, 5), { remembered: true })).n, 0);
  assert.equal(one(row('AC1986', due - 86400, 'Arrived at 12:05 AM', WALL(3, 0, 5))).n, 0, 'yesterday\'s AC1986');
  assert.equal(one(row('AC1986', due + 86400, 'OnTime')).n, 0, 'tomorrow\'s');
  // Window edges: 90 minutes before the earlier time, 3 hours after the later.
  assert.equal(one(row('AC1986', WALL(4, 1, 27), 'OnTime')).n, 1, '23:57 is 90 minutes before 01:27');
  assert.equal(one(row('AC1986', WALL(4, 1, 28), 'OnTime')).n, 0);
  assert.equal(one(row('AC1986', WALL(3, 20, 58), 'OnTime')).n, 1, 'within 3 h of 20:58');
  assert.equal(one(row('AC1986', WALL(3, 20, 56), 'OnTime')).n, 0);
  // PAL's own PB924 (Mont-Joli) is never Air Canada's AC924.
  const pal = DOC({ p: { fl: 'PB924', cs: 'PVL924', o: 'YYY', d: 'YQM', up: sec(A_TS), dn: sec(G_TS), st: 0 } });
  assert.equal(one(row('AC924', due, 'Delayed until 12:01 AM', exp), pal).n, 0);
  // The digits alone are never enough: a callsign of another carrier, or none.
  assert.equal(one(row('AC1986', due, 'Delayed until 12:01 AM', exp), DOC({ x: Object.assign({}, NOTE, { cs: 'WJA1986' }) })).n, 0);
  assert.equal(one(row('AC1986', due, 'Delayed until 12:01 AM', exp), DOC({ x: Object.assign({}, NOTE, { cs: null }) })).n, 0);
  assert.equal(one(row('WS1986', due, 'Delayed until 12:01 AM', exp, { airlineCode: 'WS' })).n, 0, 'another airline, same digits');
  // Of two notes, the one nearest the expected time.
  const two = DOC({ a: Object.assign({}, NOTE, { dn: sec(Z(2, 30)) }), b: NOTE });
  assert.equal(one(row('AC1986', due, 'Delayed until 12:01 AM', exp), two).rows[0].liveDown.t, sec(G_TS));
  // A departures list is never folded (yqmWithLive).
  W.liveMoveReset();
  const kv = fakeKv(); kv.m.set(LIVE, { v: JSON.stringify(d) });
  const text = JSON.stringify([row('AC1986', due, 'Delayed until 12:01 AM', exp)]);
  const dep = await W.yqmWithLive({ FIDS_LIVE_FLIGHTS: kv }, 'departures', text, Z(3, 59));
  assert.equal(dep.text, text); assert.equal(dep.n, 0);
  assert.equal(kv.log.gets.length, 0, 'not even read');
  // A note that cannot be read leaves the list exactly as it came.
  W.liveMoveReset();
  const down = fakeKv({ getThrows: () => true });
  assert.equal((await W.yqmWithLive({ FIDS_LIVE_FLIGHTS: down }, 'arrivals', text, Z(3, 59))).text, text);
  assert.equal((await W.yqmWithLive({ FIDS_LIVE_FLIGHTS: kv }, 'arrivals', '<html>blocked</html>', Z(3, 59))).text, '<html>blocked</html>');
});

test('the note is read at most once per 45 s per isolate', async () => {
  const W = await load();
  W.liveMoveReset();
  const kv = fakeKv(); kv.m.set(LIVE, { v: JSON.stringify(DOC({ [ID]: NOTE })) });
  const text = JSON.stringify([row('AC1986', WALL(3, 23, 40), 'Delayed until 12:01 AM', WALL(4, 0, 1))]);
  const env = { FIDS_LIVE_FLIGHTS: kv };
  const a = await W.yqmWithLive(env, 'arrivals', text, Z(3, 59));
  assert.equal(a.n, 1);
  await W.yqmWithLive(env, 'arrivals', text, Z(3, 59) + 44000);
  assert.equal(kv.log.gets.length, 1);
  await W.yqmWithLive(env, 'arrivals', text, Z(3, 59) + 46000);
  assert.equal(kv.log.gets.length, 2);
});

test('the /yqm/flights route folds the live answer and the ?lastgood=1 copy, then stamps it; the memory, the sweep and the stored copy never see liveDown or a stamp', async () => {
  const mod = await load();
  mod.liveMoveReset();
  mod.yqmServeReset();
  mod._yqmSeenMem.arrivals = null; mod._yqmSeenMem.departures = null;
  const now = Date.now();
  const wall = mod.yqmMonctonWallS(now);
  const due = wall - 600 - (wall % 60);
  const rows = [
    row('AC1986', due, 'Delayed until ' + W12(due + 300), due + 300),
    row('AC2040', due - 3600, 'Arrived at ' + W12(due - 3500), due - 3500),
    row('AC646', due + 7200, 'OnTime'),
  ];
  const note = { fl: 'RV1986', cs: 'ROU1986', o: 'YYZ', d: 'YQM', up: sec(now - 4 * 60000), dn: sec(now - 2 * 60000), st: 0 };
  const note2 = { fl: 'AC2040', cs: 'ACA2040', o: 'YUL', d: 'YQM', up: sec(now - 66 * 60000), dn: sec(now - 64 * 60000), st: sec(now - 60 * 60000) };
  const edge = new Map();
  globalThis.caches = { default: {
    async match(req) { return edge.has(req.url) ? new Response(edge.get(req.url)) : undefined; },
    async put(req, res) { edge.set(req.url, await res.text()); },
  } };
  const realFetch = globalThis.fetch;
  let ok = true;
  const asked = [];
  globalThis.fetch = async (u) => {
    asked.push(String(u));
    // v24294 — the departures ask the board site for our takeoff notes too
    if (String(u) === mod.YQM_TAKEOFFS_URL) return new Response(JSON.stringify({ ap: 'YQM', now: 0, takeoffs: [] }), { status: 200 });
    assert.match(String(u), /^https:\/\/www\.cyqm\.ca\/wp-json\/ch-flight-data\/v1\/flights\/(arrivals|departures)$/, 'only cyqm.ca, faked');
    return ok ? new Response(JSON.stringify(rows), { status: 200 }) : new Response('blocked', { status: 403 });
  };
  try {
    const kv = fakeKv();
    kv.m.set(LIVE, { v: JSON.stringify(DOC({ a: note, b: note2 })) });
    // no FR24_KEY: the arrival sweep returns at once
    const env = { FIDS_USERS: { async get() { return JSON.stringify({ username: 'admin' }); }, async put() {} }, FIDS_LIVE_FLIGHTS: kv };
    const waits = [];
    const call = (p) => mod.default.fetch(new Request('https://fids-proxy.example' + p), env, { waitUntil(x) { waits.push(x); } });
    const r1 = await call('/yqm/flights/arrivals');
    assert.equal(r1.status, 200);
    assert.equal(r1.headers.get('X-Feed-Live'), '2');
    const got = await r1.json();
    assert.equal(got[0].liveDown.t, note.dn, 'AC1986 carries the touchdown');
    assert.equal(got[0].status, rows[0].status);
    assert.equal(got[1].liveDown.st, 1, 'AC2040 Arrived carries it hidden');
    assert.equal(got[2].liveDown, undefined, 'AC646 is still to come');
    // v24294 — every row stamped after the fold: AC1986 reads Landed off its stamp
    assert.equal(r1.headers.get('X-Feed-Stamped'), '3');
    for (const g of got) assert.equal(g._st && g._st.d, 'arr');
    assert.equal(got[0]._st.w, 'landed', 'the stamp is of the row as the boards map it, our touchdown in');
    assert.equal(got[0].status, rows[0].status, 'the airport\'s own word is never rewritten');
    await Promise.all(waits);
    // The airport's remembered words and the stored last good copy are cyqm.ca's own.
    for (const [k, v] of kv.m) if (k !== LIVE) assert.ok(!String(v.v).includes('liveDown') && !String(v.v).includes('"_st"'), k + ' never holds liveDown or a stamp');
    // The departures list is never folded with a touchdown.
    edge.clear();
    const rd = await call('/yqm/flights/departures');
    assert.equal(rd.headers.get('X-Feed-Live'), '0');
    assert.ok(!(await rd.text()).includes('liveDown'));
    // cyqm.ca refuses; the board's last try gets the worker's copy, folded too.
    edge.clear();
    mod.yqmServeReset();
    ok = false;
    const r2 = await call('/yqm/flights/arrivals');
    assert.equal(r2.status, 503);
    edge.clear();
    const r3 = await call('/yqm/flights/arrivals?lastgood=1');
    assert.equal(r3.status, 200);
    assert.equal(r3.headers.get('X-Feed-State'), 'stale');
    assert.equal(r3.headers.get('X-Feed-Live'), '2');
    const lg = await r3.json();
    assert.equal(lg[0].liveDown.t, note.dn, 'the last good copy says Landed too');
    assert.equal(r3.headers.get('X-Feed-Stamped'), '3');
    assert.equal(lg[0]._st.w, 'landed', 'and its stamp');
    await Promise.all(waits);
    for (const [k, v] of kv.m) if (k !== LIVE) assert.ok(!String(v.v).includes('liveDown') && !String(v.v).includes('"_st"'), k + ' never holds liveDown or a stamp');
    assert.ok(asked.every((u) => u.startsWith('https://www.cyqm.ca/') || u === mod.YQM_TAKEOFFS_URL), 'nothing but cyqm.ca and the board site\'s notes were asked');
  } finally {
    globalThis.fetch = realFetch;
    delete globalThis.caches;
  }
  // The arrival sweep reads cyqm.ca's own text, never the folded answer.
  assert.match(WORKER, /_live = await yqmWithLive\(env, _seg, _mem\.text, Date\.now\(\)\);/);
  assert.match(WORKER, /ctx\.waitUntil\(yqmArrSweep\(env, ctx, _txt, Date\.now\(\)\)\.catch/);
  assert.ok(WORKER.indexOf('_mem = await yqmWithMemory(env, ctx, _seg, _txt') < WORKER.indexOf('_live = await yqmWithLive('),
    'after the memory, so a note is never remembered as the airport\'s word');
});

// ── the tables and the cost ──────────────────────────────────────────────

test('LIVE_STANDS.YQM is the stand list of fids-current/data/gates/YQM.json', async () => {
  const W = await load();
  const file = JSON.parse(fs.readFileSync(path.join(root, 'fids-current', 'data', 'gates', 'YQM.json'), 'utf8'));
  const mine = W._liveStands.YQM;
  assert.deepEqual(Object.keys(mine).sort(), Object.keys(file.stands).sort());
  for (const k of Object.keys(file.stands)) assert.deepEqual(mine[k], file.stands[k].slice(0, 2), k);
  assert.deepEqual(W._liveMoveAirports, { YQM: true }, 'Moncton only');
  assert.deepEqual(W._farArrCoords.YQM, [46.11, -64.68]);
});

test('no FR24 call is added: three FR24 URLs in the worker, no fetch in the new functions', () => {
  assert.equal(WORKER.split('https://fr24api.flightradar24.com').length - 1, 3);
  const body = (name) => {
    const at = WORKER.search(new RegExp('\\n(async )?function ' + name + '\\('));
    assert.ok(at > 0, name);
    return WORKER.slice(at, WORKER.indexOf('\n__name(' + name + ',', at));
  };
  for (const name of ['liveKm', 'liveMoveJudge', 'liveMoveMerge', 'liveMoveRecord', 'acTrackAppend', 'liveBaseFlight',
    'yqmLiveFold', 'liveMoveLoad', 'yqmWithLive', 'yqmRowExpS']) {
    const src = body(name);
    assert.ok(src.length > 40, name);
    assert.ok(!src.includes('fetch('), name + ' calls nothing');
    assert.ok(!src.includes('adsbAnswer('), name + ' asks no position');
  }
  // The sweep reads its expected time from the same helper, unchanged.
  assert.match(body('yqmArrSweepLegs'), /const exp = yqmRowExpS\(f\);/);
  // The one hook: the FR24 answer's own fix, with what was asked.
  assert.match(WORKER, /ctx\.waitUntil\(acTrackAppend\(env, _p, Date\.now\(\), \{ kind, subject, match: _pMatch \}\)\)/);
});
