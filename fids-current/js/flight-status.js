// js/flight-status.js - ONE SET OF STATUS RULES FOR EVERY SCREEN (v24291)
//
// The status word of a flight row (scheduled, on time, delayed, boarding,
// departed, landed and the rest) comes from one set of rules: those of the
// boards, adbStatus in js/fids-core.js and its helpers. This file holds a
// copy of them, token for token, so that every screen and later the server
// run the same rules. tests/flight-status.test.js holds each copy equal to
// the code of the boards, and runs both over the same grid of rows.
//
// Besides the rules, a row can carry a stamp (row._st): the codes of the row
// as a small timeline, worked out once (stamp, stampList) with no clock
// inside it, that any screen reads off for any moment (servedCode). A stamp
// is used only when these rules made it (MIN_V <= v <= V) for the row as the
// screen holds it (same direction, same word, same times); otherwise the
// screen runs the rules itself (code), or its own code as before.
//
// No words: only the 14 codes below, which every screen already turns into
// words in all nine languages (fids-core.js SS, app.html ST_WORD,
// studio-render.js STATUS_KEYS). Loaded by fids.html, gids.html, bids.html,
// traffic.html, app.html and studio/player.html. Since v24292 the worker
// bundles it too (workers/fids-proxy.js statusStampPayload) and stamps the
// rows of the lists it shares; the boards (fids-core.js fidsServedStatus),
// the phone (app.html adbToCard) and the Studio TV player (js/studio-data.js)
// print the stamp, read again on each redraw, and keep their own rules for a
// row without one. Tested in node (tests/flight-status.test.js,
// tests/one-status-per-row.test.js, tests/studio-on-tvs.test.js).
(function (root, factory) {
  var api = factory(root);
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  if (root) root.FidsStatus = api;
})(typeof window !== 'undefined' ? window : null, function (root) {
  'use strict';

  var V = 1;        // the version of these rules; raise it when a code or a step changes meaning
  var MIN_V = 1;    // the oldest version a screen still reads
  // every code judge can give, and nothing else
  var CODES = ['scheduled', 'ontime', 'expected', 'boarding', 'final', 'gateclosed', 'departed',
    'active', 'landed', 'arrived', 'delayed', 'early', 'cancelled', 'diverted'];
  var FX_MAX = 200;  // future step times a list hands on, at most (the earliest)

  // the word of the airport, folded as adbStatus folds it
  function fold(word) { return String(word || '').replace(/[\s_-]+/g, '').toLowerCase(); }
  function isCode(x) { return typeof x === 'string' && CODES.indexOf(x) !== -1; }

  // -- THE RULES OF THE BOARDS, TOKEN FOR TOKEN ------------------------------
  // adbTs, _adbNearestDayTs, _ADB_CLAIM_AHEAD_TIMED_MS and _UNTIMED_MS,
  // _adbLegUpdateTs, _adbHappenedWord, _adbClaimAheadMs, _adbClaimWithheld
  // and adbStatus of js/fids-core.js, under shorter names. The reasons for
  // each rule are written beside the original; a change there is a change
  // here, in the same commit (the token test fails until it is).
  function adbTs(str) { if(!str)return null; return new Date(str.replace(' ','T')).getTime(); }
  function nearestDayTs(ts, refTs) {
    if (!ts || !refTs) return ts;
    var d = ts - refTs;
    if (Math.abs(d) <= 12 * 3600000) return ts;
    return ts - Math.round(d / 86400000) * 86400000;
  }
  var TIMED_MS = 20 * 60000;
  var UNTIMED_MS = 90 * 60000;
  function legUpdateTs(leg, schedTs) {
    leg = leg || {};
    var l = (leg.runwayTime && (leg.runwayTime.local || leg.runwayTime.utc))
      || (leg.predictedTime && (leg.predictedTime.local || leg.predictedTime.utc))
      || (leg.revisedTime && (leg.revisedTime.local || leg.revisedTime.utc));
    return l ? nearestDayTs(adbTs(l), schedTs) : null;
  }
  function happenedWord(raw, mode) {
    return raw === 'arrived' || raw === 'landed'
      || (mode === 'dep' && (raw === 'departed' || raw === 'enroute' || raw === 'approaching' || raw === 'active'));
  }
  function claimAheadMs(list, mode) {
    var n = 0, timed = 0;
    for (var i = 0; i < (list || []).length; i++) {
      var f = list[i];
      if (!f || !happenedWord(String(f.status || '').replace(/[\s_-]+/g, '').toLowerCase(), mode)) continue;
      var leg = (mode === 'dep' ? f.departure : f.arrival) || {};
      var sL = leg.scheduledTime && (leg.scheduledTime.local || leg.scheduledTime.utc);
      var sTs = sL ? adbTs(sL) : 0;
      if (!sTs) continue;
      n++;
      var u = legUpdateTs(leg, sTs);
      if (u && Math.abs(u - sTs) >= 60000) timed++;
    }
    return (n >= 8 && timed >= 0.75 * n) ? TIMED_MS : UNTIMED_MS;
  }
  function withheld(f, mode, st) {
    var raw = String((f && f.status) || '').replace(/[\s_-]+/g, '').toLowerCase();
    if (!happenedWord(raw, mode)) return false;
    if (mode !== 'dep') return st !== 'arrived' && st !== 'landed';
    return st !== 'departed';
  }
  function judge(f, mode, schedTs, nowTs, aheadMs) {
    const raw=String(f.status||'').replace(/[\s_-]+/g,'').toLowerCase();
    if(raw==='cancelled'||raw==='canceled'||raw==='cancelleduncertain'||raw==='canceleduncertain')return 'cancelled';
    if(raw==='diverted')return 'diverted';
    const _evAhead=(leg,ms)=>!!nowTs&&(legUpdateTs(leg,schedTs)||schedTs)>nowTs+ms;
    const _aheadMs=(f&&f._claimTimed)?TIMED_MS:(aheadMs||UNTIMED_MS);
    if(raw==='arrived'||raw==='landed'){
      if(mode==='dep'){ if(!_evAhead(f.departure,-15*60000))return 'departed'; }
      else if(!_evAhead(f.arrival,_aheadMs))return raw;
    }
    if(raw==='enroute'||raw==='approaching'||raw==='active'||raw==='departed'){
      if(mode!=='dep')return 'active';
      if(!_evAhead(f.departure,_aheadMs))return 'departed';
    }
    if(raw==='boarding')return 'boarding';
    if(raw==='gateclosed')return 'gateclosed';
    if(raw==='final'||raw==='finalcall')return 'final';
    if(raw==='delayed')return 'delayed';
    if(raw==='early')return 'early';

    const leg=mode==='dep'?(f.departure||{}):(f.arrival||{});
    const _actL=(leg.runwayTime&&(leg.runwayTime.local||leg.runwayTime.utc))||null;
    const _actTs=_actL?nearestDayTs(adbTs(_actL),schedTs):null;
    if(_actTs&&_actTs<=nowTs)return mode==='dep'?'departed':'arrived';
    const update=_actL
      ||(leg.predictedTime&&(leg.predictedTime.local||leg.predictedTime.utc))
      ||(leg.revisedTime&&(leg.revisedTime.local||leg.revisedTime.utc));
    const updateTs=update?nearestDayTs(adbTs(update),schedTs):null;
    if(updateTs && updateTs > schedTs + 5*60000) return 'delayed';
    if(updateTs && updateTs < schedTs - 5*60000) return 'early';
    if(raw==='ontime')return 'ontime';
    if(raw==='expected')return 'expected';
    return 'scheduled';
  }

  // -- WHAT THE RULES READ OF A ROW ------------------------------------------
  // The scheduled time of the leg of this direction, as mapADB reads it
  // (local, else utc), with one guard: a local time with no offset, beside a
  // utc time, gives way to the utc time, so that a clock in another zone (a
  // server in UTC, a TV set wrong) never misreads it. Null when there is none.
  var OFFSET_RE = /[+-]\d\d:?\d\d$|Z$/;
  function schedTsOf(f, mode) {
    var leg = f && (mode === 'dep' ? f.departure : f.arrival);
    var t = leg && leg.scheduledTime;
    if (!t) return null;
    var sL = (t.local && t.utc && !OFFSET_RE.test(String(t.local))) ? t.utc : (t.local || t.utc);
    if (!sL) return null;
    var ts = adbTs(sL);
    return ts ? ts : null;
  }
  // the own time of a leg, as the hold back of judge reads it (_evAhead)
  function ownOf(leg, schedTs) { return legUpdateTs(leg, schedTs) || schedTs; }
  // the runway time of a leg, on the day nearest its schedule, or null
  function runwayOf(leg, schedTs) {
    var l = leg && leg.runwayTime && (leg.runwayTime.local || leg.runwayTime.utc);
    return l ? nearestDayTs(adbTs(l), schedTs) : null;
  }
  // the margin judge holds a word of this row to
  function marginOf(f, aheadMs) { return (f && f._claimTimed) ? TIMED_MS : (aheadMs || UNTIMED_MS); }
  // FNV-1a, 32 bits, as 8 hex characters
  function fnv(text) {
    var h = 0x811c9dc5;
    for (var i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return ('0000000' + h.toString(16)).slice(-8);
  }
  // Every input of judge for this row, as one key: it changes whenever any
  // of them changes (the word, the direction, the schedule, the own time of
  // each leg, the runway time of this leg, a timed claim).
  function inputsKey(f, mode) {
    var sched = schedTsOf(f, mode);
    var rw = runwayOf((mode === 'dep' ? f.departure : f.arrival) || {}, sched);
    return fnv(JSON.stringify([fold(f.status), mode, sched, ownOf(f.departure, sched), ownOf(f.arrival, sched),
      (typeof rw === 'number' && isFinite(rw) && rw) ? rw : 0, f._claimTimed ? 1 : 0]));
  }

  // -- THE TIMELINE OF A ROW -------------------------------------------------
  // judge reads the clock in exactly these places, and nowhere else:
  //   _evAhead(leg, ms), own(leg) > now + ms, which turns at own(leg) - ms,
  //     with ms = -15 minutes (an arrived word on a departure row) and with
  //     ms = the margin of the row (marginOf);
  //   _actTs <= nowTs, which turns at the runway time of the leg.
  // So the code of a row is the same between those moments. They are taken
  // for both legs, each with the moment before and after it (a strict and a
  // loose comparison both land on a sample), and the code is read at each:
  // a step wherever it changes. Exact to the millisecond.
  // A NEW COMPARISON WITH THE CLOCK IN adbStatus (and so in judge) MUST ADD
  // ITS MOMENT HERE: the timeline test of tests/flight-status.test.js fails
  // until it does.
  function timeline(f, mode, aheadMs) {
    var sched = schedTsOf(f, mode);
    if (!sched) return null;
    var a = marginOf(f, aheadMs);
    var theta = [];
    var legs = [f.departure, f.arrival];
    for (var i = 0; i < legs.length; i++) {
      var own = ownOf(legs[i], sched);
      theta.push(own - a, own + 15 * 60000, runwayOf(legs[i], sched));
    }
    var P = [];
    for (i = 0; i < theta.length; i++) {
      var x = theta[i];
      if (typeof x !== 'number' || !isFinite(x)) continue;
      P.push(x - 1, x, x + 1);
    }
    P.sort(function (p, q) { return p - q; });
    var points = [];
    for (i = 0; i < P.length; i++) if (!points.length || points[points.length - 1] !== P[i]) points.push(P[i]);
    var c = judge(f, mode, sched, (points.length ? points[0] : sched) - 1, aheadMs);
    var s = [], prev = c;
    for (i = 0; i < points.length; i++) {
      var k = judge(f, mode, sched, points[i], aheadMs);
      if (k !== prev) { s.push([points[i], k]); prev = k; }
    }
    return { c: c, s: s };
  }

  // -- THE STAMP -------------------------------------------------------------
  // { v, d, w, k, c, s?, m }: the version, the direction, the word folded,
  // the key of the inputs, the code before the first step, the steps
  // [[at, code], ...] (left out when there are none) and the margin of the
  // list in minutes. Null for a row these rules cannot read.
  function stamp(f, mode, listMarginMs) {
    if (mode !== 'dep' && mode !== 'arr') return null;
    if (!f || typeof f !== 'object' || !f.departure || typeof f.departure !== 'object'
      || !f.arrival || typeof f.arrival !== 'object') return null;
    var tl = timeline(f, mode, listMarginMs);
    if (!tl) return null;
    var st = { v: V, d: mode, w: fold(f.status), k: inputsKey(f, mode), c: tl.c };
    if (tl.s.length) st.s = tl.s;
    st.m = Math.round((listMarginMs || UNTIMED_MS) / 60000);
    return st;
  }
  // A whole list of one direction: its margin once (claimAheadMs, as mapADB
  // takes it), then a stamp on a shallow copy of each row. A row with no
  // stamp (or one that throws) is handed on as it was. fx: the step times
  // still to come after nowMs, sorted, each once, the earliest FX_MAX.
  function stampList(list, mode, nowMs) {
    var src = Array.isArray(list) ? list : [];
    var at = (typeof nowMs === 'number' && isFinite(nowMs)) ? nowMs : Date.now();
    var m;
    try { m = claimAheadMs(src, mode); } catch (e) { m = UNTIMED_MS; }
    var rows = [], fx = [], seen = {};
    for (var i = 0; i < src.length; i++) {
      var f = src[i], st = null;
      try { st = stamp(f, mode, m); } catch (e) { st = null; }
      if (!st) { rows.push(f); continue; }
      rows.push(Object.assign({}, f, { _st: st }));
      var s = st.s || [];
      for (var j = 0; j < s.length; j++) {
        var t = s[j][0];
        if (t > at && !seen[t]) { seen[t] = true; fx.push(t); }
      }
    }
    fx.sort(function (p, q) { return p - q; });
    if (fx.length > FX_MAX) fx = fx.slice(0, FX_MAX);
    return { rows: rows, fx: fx };
  }

  // -- READING A STAMP -------------------------------------------------------
  // The code of the row at the moment T, from its stamp: null when it has
  // none, or one these rules did not make (a version outside MIN_V..V, an
  // unknown code, steps out of order) or made for another row (the
  // direction, the word or any input changed since). Never throws.
  function servedCode(f, mode, T) {
    try {
      var st = f && f._st;
      if (!st || typeof st !== 'object' || Array.isArray(st)) return null;
      if (typeof st.v !== 'number' || !(st.v >= MIN_V && st.v <= V)) return null;
      if (st.d !== mode) return null;
      if (st.w !== fold(f.status)) return null;
      if (st.k !== inputsKey(f, mode)) return null;
      if (!isCode(st.c)) return null;
      var s = st.s === undefined ? [] : st.s;
      if (!Array.isArray(s)) return null;
      var prev = -Infinity;
      for (var i = 0; i < s.length; i++) {
        var p = s[i];
        if (!Array.isArray(p) || p.length !== 2 || typeof p[0] !== 'number' || !isFinite(p[0]) || p[0] <= prev || !isCode(p[1])) return null;
        prev = p[0];
      }
      if (typeof T !== 'number' || !isFinite(T)) return null;
      var c = st.c;
      for (i = 0; i < s.length && s[i][0] <= T; i++) c = s[i][1];
      return c;
    } catch (e) { return null; }
  }
  // The code of the row at T: from its stamp when it has a good one, else
  // from the rules here, at the margin of its list. Null for a row with no
  // scheduled time (the boards list none) or one the rules cannot read: the
  // screen then shows what it showed before. Never throws.
  function code(f, mode, T, listMarginMs) {
    var served = servedCode(f, mode, T);
    if (served) return served;
    try {
      if (!f || typeof f !== 'object' || typeof T !== 'number' || !isFinite(T)) return null;
      var sched = schedTsOf(f, mode);
      return sched ? judge(f, mode, sched, T, listMarginMs) : null;
    } catch (e) { return null; }
  }
  // the clock a screen reads a stamp at: the clock of the brain when the
  // page has one that says it (js/brain-ask.js), else its own
  function now() {
    try {
      if (root && root.ocBrain && typeof root.ocBrain.serverNow === 'function') {
        var t = root.ocBrain.serverNow();
        if (typeof t === 'number' && isFinite(t)) return t;
      }
    } catch (e) {}
    return Date.now();
  }

  return {
    V: V,
    MIN_V: MIN_V,
    CODES: CODES.slice(),
    TIMED_MS: TIMED_MS,
    UNTIMED_MS: UNTIMED_MS,
    FX_MAX: FX_MAX,
    fold: fold,
    adbTs: adbTs,
    nearestDayTs: nearestDayTs,
    legUpdateTs: legUpdateTs,
    happenedWord: happenedWord,
    claimAheadMs: claimAheadMs,
    judge: judge,
    withheld: withheld,
    schedTsOf: schedTsOf,
    ownOf: ownOf,
    inputsKey: inputsKey,
    timeline: timeline,
    stamp: stamp,
    stampList: stampList,
    servedCode: servedCode,
    code: code,
    now: now
  };
});
